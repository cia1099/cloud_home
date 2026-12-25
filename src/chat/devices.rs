//! 新设备登录提醒与审批（R-094）：经成员已绑定的私聊发出，按钮由本人点。
//!
//! - **提醒**（默认）：从没见过的设备登录后，聊天收到「是你吗？」+ **是我 / 不是我，登出**；
//!   「不是我」立刻撤销该会话、让设备令牌作废，并提供一键发送重置链接（R-092）；
//! - **审批**（账户设置 *新设备需批准*）：新设备的登录先停在 `pending`，聊天里点 **批准**
//!   后聊天显示一个 4 位数字码，新设备必须提交这个码才算登录完成（像 Apple 那样）；
//!   5 分钟内没批准、点了拒绝、登录方取消或错码超过 3 次都作废。提醒 / 审批对每一种登录方式一视同仁；
//! - 按钮令牌是不透明随机串（只存哈希、单次、过期），且只有该账户已绑定的那个聊天发送者能用，
//!   与管理员权限完全无关（管理员授权仍只查 `admin_chat_identities`）；
//! - 提醒与审批请求按账户限流（15 分钟 5 次）；全部写审计；
//! - 所有查询都按 `user_id` / 令牌 / 轮询凭证限定，没有跨账户读写。

use axum::http::StatusCode;
use chrono::{Duration, Utc};

use super::copies::Owner;
use super::provider::{Button, Message, Sender};
use super::recipients::MemberLink;
use super::{ChatService, digest};
use crate::error::{AppError, AppResult};
use crate::models::chat::ChatApp;
use crate::models::user::User;
use crate::services::session_service::{self, DeviceInfo, NewSession};
use crate::services::user_service;
use crate::util::now_rfc3339;

/// 批准请求的有效期（分钟）。
pub const APPROVAL_TTL_MINUTES: i64 = 5;
/// 批准后新设备输入数字码的最多错误次数；用完请求作废。
pub const MAX_CODE_ATTEMPTS: i64 = 3;
/// 「重发」要等距上一条至少这么多秒。
const RESEND_AFTER_SECS: i64 = 30;
/// 每个批准请求最多重发几次。
const MAX_RESENDS: i64 = 3;
/// 同一账户在窗口内最多触发几条提醒 / 审批消息。
const MAX_MESSAGES_PER_WINDOW: usize = 5;

/// 新设备登录被拦下、等聊天批准。
pub struct PendingApproval {
    pub session_id: String,
    pub request_id: String,
    pub expires_at: String,
    pub chat_name: Option<String>,
}

/// 数字码对了：该会话已转为 active，等调用方领取令牌。
pub struct CodeAccepted {
    pub session_id: String,
    pub user_id: String,
}

/// 数字码的存储形式：按会话加盐的哈希，库里没有明文。
fn code_hash(session_id: &str, code: &str) -> String {
    digest(&format!("{session_id}:{code}"))
}

/// 批准请求的当前状态。
pub enum ApprovalState {
    /// 还没人在聊天里点批准。
    Pending {
        expires_at: String,
    },
    /// 已在聊天里批准，等新设备提交聊天里显示的数字码。
    CodeRequired {
        expires_at: String,
        attempts_left: i64,
    },
    Declined,
    Expired,
    Cancelled,
}

impl ChatService {
    /// 该账户在某个已启用的应用里绑定了聊天？（决定「新设备需批准」能不能生效）
    pub async fn has_member_chat(&self, user_id: &str) -> AppResult<bool> {
        Ok(!self.member_links(user_id).await?.is_empty())
    }

    /// `PUT /me/settings`：开关「新设备需批准」。只有已绑定聊天才能打开（否则会把自己锁在门外）。
    pub async fn set_approve_new_devices(&self, user_id: &str, on: bool) -> AppResult<()> {
        if on && !self.has_member_chat(user_id).await? {
            return Err(AppError::CodedConflict(
                "CHAT_NOT_LINKED",
                "需要先绑定聊天，才能开启「新设备需批准」".into(),
            ));
        }
        sqlx::query("UPDATE users SET approve_new_devices = ? WHERE id = ?")
            .bind(on)
            .bind(user_id)
            .execute(&self.inner.db)
            .await?;
        crate::audit!(
            info,
            "session.setting",
            if on { "approve_on" } else { "approve_off" },
            user_id = %user_id,
            "{}", crate::log_text!(SessionSettingChanged)
        );
        Ok(())
    }

    /// 新设备登录（未开审批）：登录照常放行，聊天收到提醒。后台发送，不拖慢登录响应。
    pub fn alert_new_sign_in(&self, user_id: String, session_id: String, device: DeviceInfo) {
        let svc = self.clone();
        tokio::spawn(async move {
            if let Err(e) = svc.send_alert(&user_id, &session_id, &device).await {
                tracing::warn!(error = %e, "{}", crate::log_text!(SessionAlertFailed));
            }
        });
    }

    async fn send_alert(
        &self,
        user_id: &str,
        session_id: &str,
        device: &DeviceInfo,
    ) -> AppResult<()> {
        // 额度用到预留线的应用不再发新登录提醒，留给批准请求与重设链接（登录本身照常放行）；别的应用照发。
        let mut to = Vec::new();
        for link in self.member_recipients(user_id).await? {
            if self.optional_allowed(link.app).await {
                to.push(link);
            } else {
                crate::audit!(
                    info,
                    "chat.quota",
                    "paused",
                    provider = link.app.as_str(),
                    kind = "sign_in_alert",
                    "{}",
                    crate::log_text!(ChatQuotaPaused)
                );
            }
        }
        if to.is_empty() {
            return Ok(());
        }
        if !self.take_message_slot(user_id) {
            crate::audit!(
                warn,
                "session.alert",
                "rate_limited",
                user_id = %user_id,
                "{}", crate::log_text!(SessionAlert)
            );
            return Ok(());
        }
        let text = self.inner.texts.signin_alert(
            &device.label,
            &device.ip,
            &super::text::fmt_time(&now_rfc3339()),
        );
        let texts = self.inner.texts;
        let sent = self
            .send_with_actions(
                session_id,
                &to,
                text,
                &[("yes", texts.yes_button()), ("no", texts.no_button())],
                24 * 60,
            )
            .await?;
        crate::audit!(
            info,
            "session.alert",
            if sent { "sent" } else { "failed" },
            user_id = %user_id,
            session_id = %session_id,
            "{}", crate::log_text!(SessionAlert)
        );
        Ok(())
    }

    /// 新设备登录且账户开了审批：建一条 `pending` 会话并把批准请求发到聊天。
    ///
    /// 没有可用的聊天返回 `None`（调用方按普通新设备放行，不把人锁在门外）。
    pub async fn request_approval(
        &self,
        user: &User,
        session: &NewSession<'_>,
    ) -> AppResult<Option<PendingApproval>> {
        // 账户在已启用的应用里没有任何绑定：按普通新设备放行（聊天没开就不把人锁在门外）。
        if self.member_links(&user.id).await?.is_empty() {
            return Ok(None);
        }
        let to = self.member_recipients(&user.id).await?;
        if !self.take_message_slot(&user.id) {
            crate::audit!(
                warn,
                "session.approval",
                "rate_limited",
                user_id = %user.id,
                "{}", crate::log_text!(SessionApproval)
            );
            return Err(AppError::TooManyRequests(
                "新设备登录请求过于频繁，请稍后再试".into(),
            ));
        }
        let request_id = hex::encode(rand::random::<[u8; 32]>());
        let expires_at = (Utc::now() + Duration::minutes(APPROVAL_TTL_MINUTES)).to_rfc3339();
        let session_id = session_service::start_pending(
            &self.inner.db,
            session,
            &digest(&request_id),
            &expires_at,
        )
        .await?;
        if !self
            .send_approval_message(&session_id, &to, session.device)
            .await?
        {
            sqlx::query("DELETE FROM sessions WHERE id = ?")
                .bind(&session_id)
                .execute(&self.inner.db)
                .await?;
            crate::audit!(
                warn,
                "session.approval",
                "failed",
                user_id = %user.id,
                "{}", crate::log_text!(SessionApproval)
            );
            return Err(AppError::CodedConflict(
                "CHAT_UNAVAILABLE",
                "暂时无法把批准请求发到你的聊天，请稍后再试".into(),
            ));
        }
        crate::audit!(
            info,
            "session.approval",
            "requested",
            user_id = %user.id,
            session_id = %session_id,
            "{}", crate::log_text!(SessionApproval)
        );
        Ok(Some(PendingApproval {
            session_id,
            request_id,
            expires_at,
            chat_name: self.chat_names(&user.id).await?,
        }))
    }

    /// 向聊天发（或重发）批准请求，按钮有效期到批准截止时间为止。
    async fn send_approval_message(
        &self,
        session_id: &str,
        to: &[MemberLink],
        device: &DeviceInfo,
    ) -> AppResult<bool> {
        let texts = self.inner.texts;
        let text = texts.approval_request(
            &device.label,
            &device.ip,
            &super::text::fmt_time(&now_rfc3339()),
            APPROVAL_TTL_MINUTES,
        );
        self.send_with_actions(
            session_id,
            to,
            text,
            &[
                ("approve", texts.approve_button()),
                ("decline", texts.decline_button()),
            ],
            APPROVAL_TTL_MINUTES,
        )
        .await
    }

    /// 轮询批准请求：到期则就地作废（并把聊天里的请求改成「已过期」）。
    pub async fn approval_state(&self, request_id: &str) -> AppResult<ApprovalState> {
        let row = self.approval_row(request_id).await?;
        match row.status.as_str() {
            "pending" if row.expires_at > now_rfc3339() && row.has_code => {
                Ok(ApprovalState::CodeRequired {
                    expires_at: row.expires_at,
                    attempts_left: MAX_CODE_ATTEMPTS - row.code_attempts,
                })
            }
            "pending" if row.expires_at > now_rfc3339() => Ok(ApprovalState::Pending {
                expires_at: row.expires_at,
            }),
            "pending" => {
                self.end_pending(&row, "expired").await?;
                Ok(ApprovalState::Expired)
            }
            _ => Ok(match row.end_reason.as_deref() {
                Some("declined") => ApprovalState::Declined,
                Some("expired" | "code_failed") => ApprovalState::Expired,
                _ => ApprovalState::Cancelled,
            }),
        }
    }

    /// 登录方取消等待。
    pub async fn cancel_approval(&self, request_id: &str) -> AppResult<()> {
        let row = self.approval_row(request_id).await?;
        if row.status == "pending" {
            self.end_pending(&row, "cancelled").await?;
        }
        Ok(())
    }

    /// 重发批准请求：距上一条至少 30 秒，最多 3 次，并计入账户限流。
    pub async fn resend_approval(&self, request_id: &str) -> AppResult<()> {
        let row = self.approval_row(request_id).await?;
        if row.status != "pending" || row.expires_at <= now_rfc3339() || row.has_code {
            return Err(AppError::CodedConflict(
                "APPROVAL_NOT_PENDING",
                "该批准请求已结束，或已批准、正在等待输入数字码".into(),
            ));
        }
        let too_soon = row.alert_sent_at.as_deref().is_some_and(|t| {
            t > (Utc::now() - Duration::seconds(RESEND_AFTER_SECS))
                .to_rfc3339()
                .as_str()
        });
        if too_soon || row.resend_count >= MAX_RESENDS || !self.take_message_slot(&row.user_id) {
            return Err(AppError::TooManyRequests("重发过于频繁，请稍后再试".into()));
        }
        let to = self.member_recipients(&row.user_id).await?;
        if to.is_empty() {
            return Err(AppError::CodedConflict(
                "CHAT_UNAVAILABLE",
                "暂时无法把批准请求发到你的聊天".into(),
            ));
        }
        let device = DeviceInfo {
            label: row.device_label.clone(),
            kind: "computer",
            ip: row.ip.clone(),
        };
        // 旧消息上的按钮令牌随之作废；点旧按钮得到「已失效」。
        if !self.send_approval_message(&row.id, &to, &device).await? {
            return Err(AppError::CodedConflict(
                "CHAT_UNAVAILABLE",
                "暂时无法把批准请求发到你的聊天".into(),
            ));
        }
        sqlx::query("UPDATE sessions SET resend_count = resend_count + 1 WHERE id = ?")
            .bind(&row.id)
            .execute(&self.inner.db)
            .await?;
        crate::audit!(
            info,
            "session.approval",
            "resent",
            user_id = %row.user_id,
            session_id = %row.id,
            "{}", crate::log_text!(SessionApproval)
        );
        Ok(())
    }

    /// 新设备提交聊天里显示的数字码：对了就把会话转为 active（并记住这台设备），
    /// 错了累计次数，用完请求作废。次数在比较之前就原子地加一，并发猜码占不到便宜。
    pub async fn submit_approval_code(
        &self,
        request_id: &str,
        code: &str,
    ) -> AppResult<CodeAccepted> {
        let row = self.approval_row(request_id).await?;
        if row.status != "pending" || row.expires_at <= now_rfc3339() {
            if row.status == "pending" {
                self.end_pending(&row, "expired").await?;
            }
            return Err(AppError::CodedConflict(
                "APPROVAL_NOT_PENDING",
                "该批准请求已结束".into(),
            ));
        }
        if !row.has_code {
            return Err(AppError::CodedConflict(
                "APPROVAL_NOT_APPROVED",
                "还没有在聊天里批准".into(),
            ));
        }
        let counted: Option<(i64, String)> = sqlx::query_as(
            "UPDATE sessions SET code_attempts = code_attempts + 1 \
             WHERE id = ? AND status = 'pending' AND approval_code_hash IS NOT NULL \
             AND code_attempts < ? AND expires_at > ? \
             RETURNING code_attempts, approval_code_hash",
        )
        .bind(&row.id)
        .bind(MAX_CODE_ATTEMPTS)
        .bind(now_rfc3339())
        .fetch_optional(&self.inner.db)
        .await?;
        let Some((attempts, expected)) = counted else {
            return Err(AppError::CodedConflict(
                "APPROVAL_CODE_LOCKED",
                "错误次数过多，该批准请求已作废".into(),
            ));
        };
        if code_hash(&row.id, code.trim()) != expected {
            crate::audit!(
                warn,
                "session.approval",
                "code_wrong",
                user_id = %row.user_id,
                session_id = %row.id,
                attempts = attempts,
                "{}", crate::log_text!(SessionApproval)
            );
            if attempts >= MAX_CODE_ATTEMPTS {
                self.end_pending(&row, "code_failed").await?;
                return Err(AppError::CodedConflict(
                    "APPROVAL_CODE_LOCKED",
                    "错误次数过多，该批准请求已作废".into(),
                ));
            }
            return Err(AppError::Coded(
                StatusCode::BAD_REQUEST,
                "APPROVAL_CODE_WRONG",
                format!("数字码不对，还可以试 {} 次", MAX_CODE_ATTEMPTS - attempts),
            ));
        }
        let activated: Option<(String,)> = sqlx::query_as(
            "UPDATE sessions SET status = 'active', approval_code_hash = NULL \
             WHERE id = ? AND status = 'pending' RETURNING device_hash",
        )
        .bind(&row.id)
        .fetch_optional(&self.inner.db)
        .await?;
        let Some((device_hash,)) = activated else {
            return Err(AppError::CodedConflict(
                "APPROVAL_NOT_PENDING",
                "该批准请求已结束".into(),
            ));
        };
        session_service::remember_device(&self.inner.db, &row.user_id, &device_hash).await?;
        // 把每个聊天里的数字码抹掉。
        self.edit_copies(
            Owner::Session,
            &row.id,
            self.inner.texts.approval_approved(),
            Vec::new(),
        )
        .await;
        crate::audit!(
            info,
            "session.approval",
            "code_accepted",
            user_id = %row.user_id,
            session_id = %row.id,
            "{}", crate::log_text!(SessionApproval)
        );
        Ok(CodeAccepted {
            session_id: row.id,
            user_id: row.user_id,
        })
    }

    async fn approval_row(&self, request_id: &str) -> AppResult<ApprovalRow> {
        sqlx::query_as(
            "SELECT id, user_id, status, end_reason, expires_at, device_label, ip, alert_sent_at, \
             resend_count, code_attempts, \
             approval_code_hash IS NOT NULL AS has_code FROM sessions WHERE approval_hash = ?",
        )
        .bind(digest(request_id))
        .fetch_optional(&self.inner.db)
        .await?
        .ok_or(AppError::NotFound)
    }

    /// 把一条 pending 会话作废（过期 / 取消），并把聊天里的请求改成「已失效」。
    async fn end_pending(&self, row: &ApprovalRow, reason: &str) -> AppResult<()> {
        let ended = sqlx::query(
            "UPDATE sessions SET status = 'ended', end_reason = ?, ended_at = ? \
             WHERE id = ? AND status = 'pending'",
        )
        .bind(reason)
        .bind(now_rfc3339())
        .bind(&row.id)
        .execute(&self.inner.db)
        .await?;
        if ended.rows_affected() == 0 {
            return Ok(());
        }
        sqlx::query("DELETE FROM session_chat_tokens WHERE session_id = ?")
            .bind(&row.id)
            .execute(&self.inner.db)
            .await?;
        let text = if reason == "code_failed" {
            self.inner.texts.approval_code_failed()
        } else {
            self.inner.texts.approval_expired()
        };
        self.edit_copies(Owner::Session, &row.id, text, Vec::new())
            .await;
        crate::audit!(
            info,
            "session.approval",
            reason,
            user_id = %row.user_id,
            session_id = %row.id,
            "{}", crate::log_text!(SessionApproval)
        );
        Ok(())
    }

    /// 账户限流：窗口内还有名额就占一个。
    pub(super) fn take_message_slot(&self, user_id: &str) -> bool {
        let mut rl = self.inner.device_messages.lock().unwrap();
        if !rl.allow(user_id, MAX_MESSAGES_PER_WINDOW) {
            return false;
        }
        rl.record(user_id);
        true
    }

    /// 发一条带按钮的消息到每个聊天：为每个动作签发一组一次性令牌（会话上旧的未用令牌先作废，
    /// 各副本共用这一组：任何一处回答，令牌即被消费），记下每个副本的位置以便事后编辑；
    /// 一个都没送达则撤回刚签的令牌。返回是否至少送达一个聊天。
    async fn send_with_actions(
        &self,
        session_id: &str,
        to: &[MemberLink],
        text: String,
        actions: &[(&str, String)],
        ttl_minutes: i64,
    ) -> AppResult<bool> {
        if to.is_empty() {
            return Ok(false);
        }
        let db = &self.inner.db;
        sqlx::query("DELETE FROM session_chat_tokens WHERE session_id = ? AND used_at IS NULL")
            .bind(session_id)
            .execute(db)
            .await?;
        let expires_at = (Utc::now() + Duration::minutes(ttl_minutes)).to_rfc3339();
        let mut buttons = Vec::new();
        for (action, label) in actions {
            let token = hex::encode(rand::random::<[u8; 16]>());
            sqlx::query(
                "INSERT INTO session_chat_tokens (token_hash, session_id, action, expires_at) \
                 VALUES (?, ?, ?, ?)",
            )
            .bind(digest(&token))
            .bind(session_id)
            .bind(action)
            .bind(&expires_at)
            .execute(db)
            .await?;
            buttons.push(Button {
                label: label.clone(),
                token,
            });
        }
        let sent = self.send_all(to, &Message { text, buttons }).await;
        if sent.is_empty() {
            sqlx::query("DELETE FROM session_chat_tokens WHERE session_id = ?")
                .bind(session_id)
                .execute(db)
                .await?;
            return Ok(false);
        }
        self.replace_copies(Owner::Session, session_id, &sent)
            .await?;
        sqlx::query("UPDATE sessions SET alert_sent_at = ? WHERE id = ?")
            .bind(now_rfc3339())
            .bind(session_id)
            .execute(db)
            .await?;
        Ok(true)
    }

    /// 账户已绑定聊天的脱敏名称，逗号分隔（批准等待页显示「已发到哪些聊天」）；没有绑定为 None。
    pub(super) async fn chat_names(&self, user_id: &str) -> AppResult<Option<String>> {
        let status = self.member_status(user_id).await?;
        let names: Vec<String> = status
            .apps
            .into_iter()
            .filter(|a| a.enabled)
            .filter_map(|a| a.chat_name)
            .collect();
        Ok((!names.is_empty()).then(|| names.join(", ")))
    }

    /// 私聊里的按钮点击：若是会话按钮（提醒 / 审批 / 重置提议）就在这里处理并返回 `true`；
    /// 不是会话按钮返回 `false`，交给管理员按钮逻辑。
    ///
    /// 令牌只有在发送者正是该账户绑定的聊天时才被消费；别人点（或令牌已用 / 过期）只会得到「已失效」。
    pub(super) async fn on_session_button(
        &self,
        app: ChatApp,
        from: &Sender,
        token: &str,
        ack: &str,
    ) -> AppResult<bool> {
        let hash = digest(token);
        let now = now_rfc3339();
        let claimed: Option<(String, String)> = sqlx::query_as(
            "UPDATE session_chat_tokens SET used_at = ? \
             WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? \
             AND session_id IN (SELECT s.id FROM sessions s \
                 JOIN member_app_links m ON m.user_id = s.user_id \
                 WHERE m.app = ? AND m.sender_id = ?) \
             RETURNING session_id, action",
        )
        .bind(&now)
        .bind(&hash)
        .bind(&now)
        .bind(app)
        .bind(&from.id)
        .fetch_optional(&self.inner.db)
        .await?;
        let Some((session_id, action)) = claimed else {
            let known: Option<(i64,)> =
                sqlx::query_as("SELECT 1 FROM session_chat_tokens WHERE token_hash = ?")
                    .bind(&hash)
                    .fetch_optional(&self.inner.db)
                    .await?;
            if known.is_none() {
                return Ok(false);
            }
            self.ack(app, ack).await;
            crate::audit!(
                warn,
                "session.alert",
                "invalid_token",
                sender_id = %from.id,
                "{}", crate::log_text!(ChatButtonTokenInvalid)
            );
            self.reply(app, &from.chat, self.inner.texts.session_button_invalid())
                .await;
            return Ok(true);
        };
        self.ack(app, ack).await;
        self.answer_session_button(app, &session_id, &action)
            .await?;
        Ok(true)
    }

    pub(super) async fn ack(&self, app: ChatApp, ack: &str) {
        if let Some(rt) = self.rt(app) {
            let _ = rt.provider.ack_button(ack).await;
        }
    }

    /// 处理一次有效的回答；结果写回这个请求在每个聊天里的副本（并注明在哪个应用里回答）。
    async fn answer_session_button(
        &self,
        app: ChatApp,
        session_id: &str,
        action: &str,
    ) -> AppResult<()> {
        let db = &self.inner.db;
        let (user_id, device_hash): (String, String) =
            sqlx::query_as("SELECT user_id, device_hash FROM sessions WHERE id = ?")
                .bind(session_id)
                .fetch_one(db)
                .await?;
        // 同一条消息（各个聊天里的副本）上的其它按钮随这次回答作废：标成已用而不是删掉，
        // 之后有人点到旧按钮会得到「按钮已失效」的回复，而不是石沉大海（重置提议的令牌在下面重新签发）。
        sqlx::query(
            "UPDATE session_chat_tokens SET used_at = ? WHERE session_id = ? AND used_at IS NULL",
        )
        .bind(now_rfc3339())
        .bind(session_id)
        .execute(db)
        .await?;
        let texts = self.inner.texts;
        let (outcome, text, offer_reset) = match action {
            "yes" => {
                sqlx::query("UPDATE sessions SET acknowledged_at = ? WHERE id = ? AND user_id = ?")
                    .bind(now_rfc3339())
                    .bind(session_id)
                    .bind(&user_id)
                    .execute(db)
                    .await?;
                ("confirmed", texts.signin_confirmed(), false)
            }
            "no" | "decline" => {
                let reason = if action == "no" { "denied" } else { "declined" };
                session_service::end(
                    db,
                    &self.inner.env.events,
                    &user_id,
                    Some(session_id),
                    None,
                    reason,
                )
                .await?;
                // 这台设备不再被信任：再登录又是新设备。
                session_service::forget_device(db, &user_id, &device_hash).await?;
                let text = if action == "no" {
                    texts.signin_denied()
                } else {
                    texts.approval_declined()
                };
                (reason, text, true)
            }
            "approve" => {
                // 批准只是第一步：签发 4 位数字码并显示在聊天里，新设备提交正确的码才登录。
                // 码的有效期从批准起算 5 分钟，免得最后一秒批准后来不及输入。
                let code = format!("{:04}", rand::random::<u16>() % 10_000);
                let deadline = (Utc::now() + Duration::minutes(APPROVAL_TTL_MINUTES)).to_rfc3339();
                let issued = sqlx::query(
                    "UPDATE sessions SET approval_code_hash = ?, code_attempts = 0, expires_at = ? \
                     WHERE id = ? AND status = 'pending' AND approval_code_hash IS NULL \
                     AND expires_at > ?",
                )
                .bind(code_hash(session_id, &code))
                .bind(&deadline)
                .bind(session_id)
                .bind(now_rfc3339())
                .execute(db)
                .await?;
                if issued.rows_affected() == 0 {
                    ("stale", texts.approval_expired(), false)
                } else {
                    (
                        "approved",
                        texts.approval_code(&code, APPROVAL_TTL_MINUTES),
                        false,
                    )
                }
            }
            _ => {
                // "reset"：把重置链接发到这个聊天。
                let user = user_service::get(db, &user_id).await?;
                let sent = self.send_reset_link(&user).await?.is_ok();
                let text = if sent {
                    texts.reset_offer_sent()
                } else {
                    texts.reset_not_available()
                };
                self.edit_copies(Owner::Session, session_id, text, Vec::new())
                    .await;
                crate::audit!(
                    info,
                    "session.alert",
                    if sent { "reset_sent" } else { "reset_refused" },
                    user_id = %user_id,
                    "{}", crate::log_text!(SessionAlert)
                );
                return Ok(());
            }
        };
        let buttons = if offer_reset {
            let token = hex::encode(rand::random::<[u8; 16]>());
            sqlx::query(
                "INSERT INTO session_chat_tokens (token_hash, session_id, action, expires_at) \
                 VALUES (?, ?, 'reset', ?)",
            )
            .bind(digest(&token))
            .bind(session_id)
            .bind((Utc::now() + Duration::hours(24)).to_rfc3339())
            .execute(db)
            .await?;
            vec![Button {
                label: texts.send_reset_button(),
                token,
            }]
        } else {
            Vec::new()
        };
        let text = format!(
            "{text}\n{}",
            texts.answered_in(
                outcome,
                super::text::app_label(app),
                &super::text::fmt_time(&now_rfc3339())
            )
        );
        self.edit_copies(Owner::Session, session_id, text, buttons)
            .await;
        crate::audit!(
            info,
            "session.alert",
            outcome,
            user_id = %user_id,
            session_id = %session_id,
            "{}", crate::log_text!(SessionAlert)
        );
        Ok(())
    }
}

#[derive(sqlx::FromRow)]
struct ApprovalRow {
    id: String,
    user_id: String,
    status: String,
    end_reason: Option<String>,
    expires_at: String,
    device_label: String,
    ip: String,
    alert_sent_at: Option<String>,
    resend_count: i64,
    code_attempts: i64,
    /// 已在聊天里批准、数字码已签发。
    has_code: bool,
}

//! 登录方式变更的聊天环节（R-103）：
//!
//! - **绑定通知**：绑定一种登录方式（Google 等）不需要额外验证，但本人已绑定的聊天会收到通知，
//!   带 **不是我，移除** 按钮：点了就解除这种方式并登出执行绑定的那条会话；
//! - **解除要批准**：已绑定聊天的账户解除登录方式，先在聊天里收到 **批准 / 拒绝**，批准才真正解除
//!   （5 分钟内有效）；没有聊天的账户走「最近重新验证」（见 `handlers::methods`）；
//! - 最后一种登录方式永远不能解除（`oauth_service::unlink` 在同一条 DELETE 里保证）；
//! - **第一个密码**（R-129）：没有密码的账户设第一个密码时，验证码只发到「比当前会话更早绑定」的聊天
//!   （拿着一个打开的会话的人换绑自己的聊天，收不到）；设好后同样发「不是我，移除」通知，
//!   点了移除密码、登出设置它的会话和所有用密码登录的会话；
//! - 按钮令牌是不透明随机串（只存哈希、单次、过期），且只有该账户已绑定的那个聊天发送者能用；
//! - 所有查询都按 `user_id` / 令牌限定，没有跨账户读写；全部写审计。

use chrono::{Duration, Utc};

use super::copies::Owner;
use super::provider::{Button, Message, Sender};
use super::recipients::MemberLink;
use super::{ChatService, digest};
use crate::error::{AppError, AppResult};
use crate::models::chat::ChatApp;
use crate::models::user::PROVIDER_PASSWORD;
use crate::services::oauth_service::{self, CODE_LAST_METHOD};
use crate::services::{otp_service, session_service};
use crate::util::now_rfc3339;

/// 解除请求在聊天里等批准的有效期（分钟）。
pub const UNLINK_TTL_MINUTES: i64 = 5;
/// 「不是我，移除」按钮的有效期（小时）。
const ADDED_BUTTON_TTL_HOURS: i64 = 24;

/// 已发到聊天、等批准的解除请求。
pub struct UnlinkRequest {
    pub id: String,
    pub expires_at: String,
    pub chat_name: Option<String>,
}

#[derive(sqlx::FromRow)]
struct Change {
    id: String,
    user_id: String,
    kind: String,
    provider: String,
    session_id: String,
    status: String,
    expires_at: String,
}

impl ChatService {
    /// 登录方式刚被绑定：后台向本人的聊天发通知（没绑聊天就什么也不做）。
    /// `session_id` 是执行绑定的那条会话——「不是我，移除」会把它登出。
    pub fn notify_method_added(&self, user_id: String, session_id: String, provider: String) {
        let svc = self.clone();
        tokio::spawn(async move {
            if let Err(e) = svc
                .send_method_added(&user_id, &session_id, &provider)
                .await
            {
                tracing::warn!(error = %e, "{}", crate::log_text!(MethodNoticeFailed));
            }
        });
    }

    async fn send_method_added(
        &self,
        user_id: &str,
        session_id: &str,
        provider: &str,
    ) -> AppResult<()> {
        let to = self.member_recipients(user_id).await?;
        if to.is_empty() {
            return Ok(());
        }
        let (device, ip) = self.session_device(session_id).await?;
        let id = self
            .new_change(
                user_id,
                "added",
                provider,
                session_id,
                "open",
                Duration::hours(ADDED_BUTTON_TTL_HOURS),
            )
            .await?;
        let texts = self.inner.texts;
        let text = texts.method_added(
            &texts.provider_label(provider),
            &device,
            &ip,
            &super::text::fmt_time(&now_rfc3339()),
        );
        let sent = self
            .send_change_message(
                &id,
                &to,
                text,
                &[("remove", texts.remove_method_button())],
                Duration::hours(ADDED_BUTTON_TTL_HOURS),
            )
            .await?;
        crate::audit!(
            info,
            "method.notice",
            if sent { "added_sent" } else { "added_failed" },
            user_id = %user_id,
            provider = %provider,
            session_id = %session_id,
            "{}", crate::log_text!(MethodNotice)
        );
        Ok(())
    }

    /// 把设置第一个密码的验证码发到本人聊天。只发给在本会话开始（`session_started`）之前就已绑定的聊天：
    /// 只凭一个打开的会话换绑聊天，拿不到验证码。
    pub async fn send_first_password_code(
        &self,
        user_id: &str,
        session_started: &str,
    ) -> AppResult<()> {
        if self.member_links(user_id).await?.is_empty() {
            return Err(AppError::CodedConflict(
                "CHAT_NOT_LINKED",
                "账户没有绑定聊天".into(),
            ));
        }
        let older: Vec<(ChatApp,)> =
            sqlx::query_as("SELECT app FROM member_app_links WHERE user_id = ? AND linked_at < ?")
                .bind(user_id)
                .bind(session_started)
                .fetch_all(&self.inner.db)
                .await?;
        let older_than_session = |l: &MemberLink| older.iter().any(|(app,)| *app == l.app);
        if !self
            .member_links(user_id)
            .await?
            .iter()
            .any(older_than_session)
        {
            return Err(AppError::CodedConflict(
                "CHAT_LINK_TOO_NEW",
                "聊天是在本次登录之后绑定的：请退出后重新登录，或改用 Google 验证".into(),
            ));
        }
        let mut to = self.member_recipients(user_id).await?;
        to.retain(older_than_session);
        let unavailable = || {
            AppError::CodedConflict(
                "CHAT_UNAVAILABLE",
                "暂时无法把验证码发到你的聊天，请稍后再试".into(),
            )
        };
        if to.is_empty() {
            return Err(unavailable());
        }
        let code = otp_service::create(
            &self.inner.db,
            Some(user_id),
            otp_service::PURPOSE_FIRST_PASSWORD,
            user_id,
        )
        .await?;
        let text = self
            .inner
            .texts
            .first_password_code(&code, otp_service::TTL_MINUTES);
        if self.send_all(&to, &Message::text(text)).await.is_empty() {
            return Err(unavailable());
        }
        Ok(())
    }

    /// 解除登录方式要在聊天里批准：账户绑定了聊天就发批准请求并返回它；没绑聊天返回 `None`
    /// （由调用方走「最近重新验证」）。聊天发不出去是错误，**不会**退回到重新验证——
    /// 有聊天的账户，解除只能由聊天里的人批准。
    pub async fn request_unlink(
        &self,
        user_id: &str,
        session_id: &str,
        provider: &str,
    ) -> AppResult<Option<UnlinkRequest>> {
        // 没有绑定任何（已启用应用里的）聊天：走「最近重新验证」。
        if self.member_links(user_id).await?.is_empty() {
            return Ok(None);
        }
        let to = self.member_recipients(user_id).await?;
        if !self.take_message_slot(user_id) {
            return Err(AppError::TooManyRequests("请求过于频繁，请稍后再试".into()));
        }
        // 同一账户同时只留一个待批准的解除请求；旧的作废，旧按钮随之失效。
        let old: Vec<(String,)> = sqlx::query_as(
            "UPDATE method_changes SET status = 'expired' \
             WHERE user_id = ? AND kind = 'unlink' AND status = 'pending' RETURNING id",
        )
        .bind(user_id)
        .fetch_all(&self.inner.db)
        .await?;
        for (id,) in old {
            sqlx::query("DELETE FROM method_change_tokens WHERE change_id = ?")
                .bind(id)
                .execute(&self.inner.db)
                .await?;
        }
        let ttl = Duration::minutes(UNLINK_TTL_MINUTES);
        let id = self
            .new_change(user_id, "unlink", provider, session_id, "pending", ttl)
            .await?;
        let (device, ip) = self.session_device(session_id).await?;
        let texts = self.inner.texts;
        let text = texts.unlink_request(
            &texts.provider_label(provider),
            &device,
            &ip,
            &super::text::fmt_time(&now_rfc3339()),
            UNLINK_TTL_MINUTES,
        );
        let sent = self
            .send_change_message(
                &id,
                &to,
                text,
                &[
                    ("approve", texts.approve_button()),
                    ("decline", texts.decline_button()),
                ],
                ttl,
            )
            .await?;
        if !sent {
            sqlx::query("DELETE FROM method_changes WHERE id = ?")
                .bind(&id)
                .execute(&self.inner.db)
                .await?;
            return Err(AppError::CodedConflict(
                "CHAT_UNAVAILABLE",
                "暂时无法把批准请求发到你的聊天，请稍后再试".into(),
            ));
        }
        crate::audit!(
            info,
            "method.notice",
            "unlink_requested",
            user_id = %user_id,
            provider = %provider,
            session_id = %session_id,
            "{}", crate::log_text!(MethodNotice)
        );
        let change = self.change_for(user_id, &id).await?;
        Ok(Some(UnlinkRequest {
            id,
            expires_at: change.expires_at,
            chat_name: self.chat_names(user_id).await?,
        }))
    }

    /// 解除请求的状态：`pending` | `done` | `declined` | `expired` | `failed`。
    /// 到期未批准的就地作废（并把聊天里的请求改成「已失效」）。只能查自己的请求。
    pub async fn unlink_request_status(
        &self,
        user_id: &str,
        id: &str,
    ) -> AppResult<(String, String)> {
        let change = self.change_for(user_id, id).await?;
        if change.kind == "unlink"
            && change.status == "pending"
            && change.expires_at <= now_rfc3339()
        {
            let ended = sqlx::query(
                "UPDATE method_changes SET status = 'expired' WHERE id = ? AND status = 'pending'",
            )
            .bind(&change.id)
            .execute(&self.inner.db)
            .await?;
            if ended.rows_affected() == 1 {
                self.edit_copies(
                    Owner::MethodChange,
                    &change.id,
                    self.inner.texts.approval_expired(),
                    Vec::new(),
                )
                .await;
            }
            return Ok(("expired".into(), change.expires_at));
        }
        Ok((change.status, change.expires_at))
    }

    /// 私聊里的按钮点击：若是登录方式按钮就在这里处理并返回 `true`；不是返回 `false`，交给后面的逻辑。
    /// 令牌只有在发送者正是该账户绑定的聊天时才被消费；别人点（或令牌已用 / 过期）只会得到「已失效」。
    pub(super) async fn on_method_button(
        &self,
        app: ChatApp,
        from: &Sender,
        token: &str,
        ack: &str,
    ) -> AppResult<bool> {
        let db = &self.inner.db;
        let hash = digest(token);
        let now = now_rfc3339();
        let claimed: Option<(String, String)> = sqlx::query_as(
            "UPDATE method_change_tokens SET used_at = ? \
             WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? \
             AND change_id IN (SELECT c.id FROM method_changes c \
                 JOIN member_app_links m ON m.user_id = c.user_id \
                 WHERE m.app = ? AND m.sender_id = ?) \
             RETURNING change_id, action",
        )
        .bind(&now)
        .bind(&hash)
        .bind(&now)
        .bind(app)
        .bind(&from.id)
        .fetch_optional(db)
        .await?;
        let Some((change_id, action)) = claimed else {
            let known: Option<(i64,)> =
                sqlx::query_as("SELECT 1 FROM method_change_tokens WHERE token_hash = ?")
                    .bind(&hash)
                    .fetch_optional(db)
                    .await?;
            if known.is_none() {
                return Ok(false);
            }
            self.ack(app, ack).await;
            crate::audit!(
                warn,
                "method.notice",
                "invalid_token",
                sender_id = %from.id,
                "{}", crate::log_text!(ChatButtonTokenInvalid)
            );
            self.reply(app, &from.chat, self.inner.texts.session_button_invalid())
                .await;
            return Ok(true);
        };
        self.ack(app, ack).await;
        // 同一条消息（各个聊天里的副本）上的其它按钮随这次回答作废：标成已用，之后点到旧按钮会得到「已失效」的回复。
        sqlx::query(
            "UPDATE method_change_tokens SET used_at = ? WHERE change_id = ? AND used_at IS NULL",
        )
        .bind(now_rfc3339())
        .bind(&change_id)
        .execute(db)
        .await?;
        let change: Change = sqlx::query_as(
            "SELECT id, user_id, kind, provider, session_id, status, expires_at \
             FROM method_changes WHERE id = ?",
        )
        .bind(&change_id)
        .fetch_one(db)
        .await?;
        let texts = self.inner.texts;
        let (outcome, text) = match (change.kind.as_str(), action.as_str()) {
            ("added", "remove") => self.remove_added_method(&change).await?,
            ("unlink", "approve") => self.approve_unlink(&change).await?,
            ("unlink", _) => {
                set_status(db, &change.id, "pending", "declined").await?;
                ("declined", texts.approval_declined())
            }
            _ => ("stale", texts.approval_expired()),
        };
        let text = format!(
            "{text}\n{}",
            texts.answered_in(
                outcome,
                super::text::app_label(app),
                &super::text::fmt_time(&now_rfc3339())
            )
        );
        self.edit_copies(Owner::MethodChange, &change.id, text, Vec::new())
            .await;
        crate::audit!(
            info,
            "method.notice",
            outcome,
            user_id = %change.user_id,
            provider = %change.provider,
            "{}", crate::log_text!(MethodNotice)
        );
        Ok(true)
    }

    /// 「不是我，移除」：解除刚绑定的方式，并登出执行绑定的会话（连同它所在的设备）。
    async fn remove_added_method(&self, change: &Change) -> AppResult<(&'static str, String)> {
        let db = &self.inner.db;
        let texts = self.inner.texts;
        if !set_status(db, &change.id, "open", "removed").await? {
            return Ok(("stale", texts.approval_expired()));
        }
        let label = texts.provider_label(&change.provider);
        let password = change.provider == PROVIDER_PASSWORD;
        let outcome = if password {
            oauth_service::remove_password(db, &change.user_id).await
        } else {
            oauth_service::unlink(db, &change.user_id, &change.provider).await
        };
        // 无论能不能移除，做这件事的会话都不再可信：登出，并忘掉这台设备。
        let device: Option<(String,)> =
            sqlx::query_as("SELECT device_hash FROM sessions WHERE id = ? AND user_id = ?")
                .bind(&change.session_id)
                .bind(&change.user_id)
                .fetch_optional(db)
                .await?;
        session_service::end(
            db,
            &self.inner.env.events,
            &change.user_id,
            Some(&change.session_id),
            None,
            "revoked",
        )
        .await?;
        if let Some((hash,)) = device {
            session_service::forget_device(db, &change.user_id, &hash).await?;
        }
        // 账户原本没有密码，所以凡是用密码登录的会话都来自这个被否认的密码。
        if password && outcome.is_ok() {
            let others: Vec<(String, String)> = sqlx::query_as(
                "SELECT id, device_hash FROM sessions WHERE user_id = ? AND auth_method = ? \
                 AND status IN ('active', 'pending')",
            )
            .bind(&change.user_id)
            .bind(PROVIDER_PASSWORD)
            .fetch_all(db)
            .await?;
            for (id, hash) in others {
                session_service::end(
                    db,
                    &self.inner.env.events,
                    &change.user_id,
                    Some(&id),
                    None,
                    "revoked",
                )
                .await?;
                session_service::forget_device(db, &change.user_id, &hash).await?;
            }
        }
        let removed_text = || {
            if password {
                texts.password_removed()
            } else {
                texts.method_removed(&label)
            }
        };
        match outcome {
            Ok(()) => {
                crate::audit!(
                    info,
                    "method.unlinked",
                    "not_me",
                    user_id = %change.user_id,
                    provider = %change.provider,
                    "{}", crate::log_text!(MethodUnlinked)
                );
                Ok(("removed", removed_text()))
            }
            // 已经不在了：同样的结果。
            Err(AppError::NotFound) => Ok(("removed", removed_text())),
            Err(AppError::CodedConflict(CODE_LAST_METHOD, _)) => {
                Ok(("kept_last", texts.method_kept_last(&label)))
            }
            Err(e) => Err(e),
        }
    }

    /// 批准解除：请求仍有效才真正解除；解除不了（比如这时已是最后一种）就说明原因。
    async fn approve_unlink(&self, change: &Change) -> AppResult<(&'static str, String)> {
        let db = &self.inner.db;
        let texts = self.inner.texts;
        let claimed = sqlx::query(
            "UPDATE method_changes SET status = 'done' \
             WHERE id = ? AND status = 'pending' AND expires_at > ?",
        )
        .bind(&change.id)
        .bind(now_rfc3339())
        .execute(db)
        .await?;
        if claimed.rows_affected() == 0 {
            return Ok(("stale", texts.approval_expired()));
        }
        let label = texts.provider_label(&change.provider);
        match oauth_service::unlink(db, &change.user_id, &change.provider).await {
            Ok(()) => {
                crate::audit!(
                    info,
                    "method.unlinked",
                    "approved",
                    user_id = %change.user_id,
                    provider = %change.provider,
                    session_id = %change.session_id,
                    "{}", crate::log_text!(MethodUnlinked)
                );
                Ok(("approved", texts.unlink_done(&label)))
            }
            Err(AppError::NotFound | AppError::CodedConflict(..)) => {
                sqlx::query("UPDATE method_changes SET status = 'failed' WHERE id = ?")
                    .bind(&change.id)
                    .execute(db)
                    .await?;
                Ok(("failed", texts.unlink_failed(&label)))
            }
            Err(e) => Err(e),
        }
    }

    // ---- 小工具 ----

    async fn new_change(
        &self,
        user_id: &str,
        kind: &str,
        provider: &str,
        session_id: &str,
        status: &str,
        ttl: Duration,
    ) -> AppResult<String> {
        let id = uuid::Uuid::new_v4().to_string();
        let now = Utc::now();
        // 顺手清掉早已结束的记录，表不会无限长。
        sqlx::query("DELETE FROM method_changes WHERE expires_at < ?")
            .bind((now - Duration::days(7)).to_rfc3339())
            .execute(&self.inner.db)
            .await?;
        sqlx::query(
            "INSERT INTO method_changes (id, user_id, kind, provider, session_id, status, \
             created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&id)
        .bind(user_id)
        .bind(kind)
        .bind(provider)
        .bind(session_id)
        .bind(status)
        .bind(now.to_rfc3339())
        .bind((now + ttl).to_rfc3339())
        .execute(&self.inner.db)
        .await?;
        Ok(id)
    }

    async fn change_for(&self, user_id: &str, id: &str) -> AppResult<Change> {
        sqlx::query_as(
            "SELECT id, user_id, kind, provider, session_id, status, expires_at \
             FROM method_changes WHERE id = ? AND user_id = ?",
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(&self.inner.db)
        .await?
        .ok_or(AppError::NotFound)
    }

    /// 会话的设备标签与 IP（会话已被清理时给占位）。
    async fn session_device(&self, session_id: &str) -> AppResult<(String, String)> {
        let row: Option<(String, String)> =
            sqlx::query_as("SELECT device_label, ip FROM sessions WHERE id = ?")
                .bind(session_id)
                .fetch_optional(&self.inner.db)
                .await?;
        Ok(row.unwrap_or_else(|| ("Unknown device".into(), "unknown".into())))
    }

    /// 发一条带按钮的消息到每个聊天：每个动作签发一组一次性令牌（各副本共用）；记下每个副本的位置以便事后编辑，
    /// 一个都没送达则撤回刚签的令牌。返回是否至少送达一个聊天。
    async fn send_change_message(
        &self,
        change_id: &str,
        to: &[MemberLink],
        text: String,
        actions: &[(&str, String)],
        ttl: Duration,
    ) -> AppResult<bool> {
        if to.is_empty() {
            return Ok(false);
        }
        let db = &self.inner.db;
        let expires_at = (Utc::now() + ttl).to_rfc3339();
        let mut buttons = Vec::new();
        for (action, label) in actions {
            let token = hex::encode(rand::random::<[u8; 16]>());
            sqlx::query(
                "INSERT INTO method_change_tokens (token_hash, change_id, action, expires_at) \
                 VALUES (?, ?, ?, ?)",
            )
            .bind(digest(&token))
            .bind(change_id)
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
            sqlx::query("DELETE FROM method_change_tokens WHERE change_id = ?")
                .bind(change_id)
                .execute(db)
                .await?;
            return Ok(false);
        }
        self.replace_copies(Owner::MethodChange, change_id, &sent)
            .await?;
        Ok(true)
    }
}

/// 条件改状态：当前是 `from` 才改成 `to`；返回是否真的改了。
async fn set_status(db: &crate::db::Db, id: &str, from: &str, to: &str) -> AppResult<bool> {
    let r = sqlx::query("UPDATE method_changes SET status = ? WHERE id = ? AND status = ?")
        .bind(to)
        .bind(id)
        .bind(from)
        .execute(db)
        .await?;
    Ok(r.rows_affected() == 1)
}

//! 登录方式变更的聊天环节（R-103）：
//!
//! - **绑定通知**：绑定一种登录方式（Google 等）不需要额外验证，但本人已绑定的聊天会收到通知，
//!   带 **不是我，移除** 按钮：点了就解除这种方式并登出执行绑定的那条会话；
//! - **解除要批准**：已绑定聊天的账户解除登录方式，先在聊天里收到 **批准 / 拒绝**，批准才真正解除
//!   （5 分钟内有效）；没有聊天的账户走「最近重新验证」（见 `handlers::methods`）；
//! - 最后一种登录方式永远不能解除（`oauth_service::unlink` 在同一条 DELETE 里保证）；
//! - 按钮令牌是不透明随机串（只存哈希、单次、过期），且只有该账户已绑定的那个聊天发送者能用；
//! - 所有查询都按 `user_id` / 令牌限定，没有跨账户读写；全部写审计。

use chrono::{Duration, Utc};

use super::provider::{Button, Message, MessageRef, Sender};
use super::{ChatService, digest};
use crate::error::{AppError, AppResult};
use crate::services::oauth_service::{self, CODE_LAST_METHOD};
use crate::services::session_service;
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
    alert_chat: Option<String>,
    alert_msg: Option<String>,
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
        let Some(chat_id) = self.member_chat_id(user_id).await? else {
            return Ok(());
        };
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
            &super::text::provider_label(provider),
            &device,
            &ip,
            &super::text::fmt_time(&now_rfc3339()),
        );
        let sent = self
            .send_change_message(
                &id,
                &chat_id,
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

    /// 解除登录方式要在聊天里批准：账户绑定了聊天就发批准请求并返回它；没绑聊天返回 `None`
    /// （由调用方走「最近重新验证」）。聊天发不出去是错误，**不会**退回到重新验证——
    /// 有聊天的账户，解除只能由聊天里的人批准。
    pub async fn request_unlink(
        &self,
        user_id: &str,
        session_id: &str,
        provider: &str,
    ) -> AppResult<Option<UnlinkRequest>> {
        let Some(chat_id) = self.member_chat_id(user_id).await? else {
            return Ok(None);
        };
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
            &super::text::provider_label(provider),
            &device,
            &ip,
            &super::text::fmt_time(&now_rfc3339()),
            UNLINK_TTL_MINUTES,
        );
        let sent = self
            .send_change_message(
                &id,
                &chat_id,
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
            chat_name: self.member_status(user_id).await?.chat_name,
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
                self.edit_change_message(&change, self.inner.texts.approval_expired())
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
        from: &Sender,
        message: &MessageRef,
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
                 JOIN member_chat_links m ON m.user_id = c.user_id \
                 WHERE m.provider = ? AND m.sender_id = ?) \
             RETURNING change_id, action",
        )
        .bind(&now)
        .bind(&hash)
        .bind(&now)
        .bind(self.inner.kind.as_str())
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
            self.ack(ack).await;
            crate::audit!(
                warn,
                "method.notice",
                "invalid_token",
                sender_id = %from.id,
                "{}", crate::log_text!(ChatButtonTokenInvalid)
            );
            self.reply(&from.chat, self.inner.texts.session_button_invalid())
                .await;
            return Ok(true);
        };
        self.ack(ack).await;
        // 同一条消息上的其它按钮随这次回答作废。
        sqlx::query("DELETE FROM method_change_tokens WHERE change_id = ? AND used_at IS NULL")
            .bind(&change_id)
            .execute(db)
            .await?;
        let change: Change = sqlx::query_as(
            "SELECT id, user_id, kind, provider, session_id, status, expires_at, alert_chat, \
             alert_msg FROM method_changes WHERE id = ?",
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
        self.edit_message(message, text, Vec::new()).await;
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
        let label = super::text::provider_label(&change.provider);
        let outcome = oauth_service::unlink(db, &change.user_id, &change.provider).await;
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
                Ok(("removed", texts.method_removed(&label)))
            }
            // 已经不在了：同样的结果。
            Err(AppError::NotFound) => Ok(("removed", texts.method_removed(&label))),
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
        let label = super::text::provider_label(&change.provider);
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
            "SELECT id, user_id, kind, provider, session_id, status, expires_at, alert_chat, \
             alert_msg FROM method_changes WHERE id = ? AND user_id = ?",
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

    async fn edit_change_message(&self, change: &Change, text: String) {
        if let (Some(chat), Some(id)) = (&change.alert_chat, &change.alert_msg) {
            self.edit_message(
                &MessageRef {
                    chat: chat.clone(),
                    id: id.clone(),
                },
                text,
                Vec::new(),
            )
            .await;
        }
    }

    /// 发一条带按钮的消息：每个动作签发一次性令牌；发送成功后记下消息位置以便事后编辑，
    /// 发送失败则撤回刚签的令牌。返回是否送达。
    async fn send_change_message(
        &self,
        change_id: &str,
        chat_id: &str,
        text: String,
        actions: &[(&str, String)],
        ttl: Duration,
    ) -> AppResult<bool> {
        if !self.is_enabled() {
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
        match self
            .provider_send(chat_id, &Message { text, buttons })
            .await
        {
            Ok(sent) => {
                sqlx::query("UPDATE method_changes SET alert_chat = ?, alert_msg = ? WHERE id = ?")
                    .bind(&sent.chat)
                    .bind(&sent.id)
                    .bind(change_id)
                    .execute(db)
                    .await?;
                Ok(true)
            }
            Err(e) => {
                tracing::warn!(error = %e, "{}", crate::log_text!(ChatReplyFailed));
                sqlx::query("DELETE FROM method_change_tokens WHERE change_id = ?")
                    .bind(change_id)
                    .execute(db)
                    .await?;
                Ok(false)
            }
        }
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

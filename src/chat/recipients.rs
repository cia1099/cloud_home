//! 提供方调用的统一出口与失败反应（与具体提供方无关，只看 `ErrorKind`；按应用分别记账）：
//!
//! - 凭据被拒 → 这个应用进入「凭据被拒」状态（`health`），其它应用不受影响；
//! - 收件人不可达 → 给该管理员 / 成员的聊天打 `unreachable_at` 标记并不再向其发送；
//!   对方再给机器人发消息时清除。绑定、「新设备需批准」都不动：审批仍然 fail-closed；
//! - 暂时性故障 → 这里不处理（轮询循环与发送队列各有自己的重试节奏）。
//!
//! 也在这里：账户的收件人（每个已启用应用里的每个绑定聊天）与扇出发送。

use std::sync::atomic::Ordering;
use std::time::Duration;

use chrono::Utc;

use super::ChatService;
use super::health::{Event, State};
use super::provider::{ChatError, ErrorKind, Message, MessageRef};
use crate::error::AppResult;
use crate::models::chat::ChatApp;
use crate::util::now_rfc3339;

/// 账户在某个应用里绑定的聊天。
#[derive(Debug, Clone, sqlx::FromRow)]
pub(super) struct MemberLink {
    pub app: ChatApp,
    pub chat_id: String,
    pub unreachable: bool,
}

impl ChatService {
    /// 发消息。已被标记为不可达的收件人直接返回 `RecipientUnreachable`，不打扰提供方。
    pub(super) async fn provider_send(
        &self,
        app: ChatApp,
        chat: &str,
        msg: &Message,
    ) -> Result<MessageRef, ChatError> {
        let rt = self.rt_or_err(app)?;
        if self.is_unreachable(app, chat).await {
            return Err(ChatError::new(
                ErrorKind::RecipientUnreachable,
                "recipient is marked unreachable",
            ));
        }
        let sent = rt.provider.send(chat, msg).await;
        match &sent {
            Ok(_) => self.count_push(app).await,
            Err(e) => self.react(app, chat, e).await,
        }
        sent
    }

    /// 编辑已发出的消息；失败反应同 `provider_send`。
    pub(super) async fn provider_edit(
        &self,
        app: ChatApp,
        target: &MessageRef,
        msg: &Message,
    ) -> Result<(), ChatError> {
        let rt = self.rt_or_err(app)?;
        let edited = rt.provider.edit(target, msg).await;
        match &edited {
            // 不能编辑消息的提供方（LINE）改发一条跟进消息，同样计入额度；Telegram 没有额度，计数无处可记。
            Ok(()) => self.count_push(app).await,
            Err(e) => self.react(app, &target.chat, e).await,
        }
        edited
    }

    fn rt_or_err(&self, app: ChatApp) -> Result<&super::Runtime, ChatError> {
        self.rt(app)
            .ok_or_else(|| ChatError::temporary("chat app is not enabled"))
    }

    /// 针对某个会话的调用失败后的统一反应。
    async fn react(&self, app: ChatApp, chat: &str, e: &ChatError) {
        match e.kind {
            ErrorKind::CredentialsRejected => {
                self.note_failure(app, e);
            }
            ErrorKind::RecipientUnreachable => {
                if let Err(db_err) = self.mark_unreachable(app, chat).await {
                    tracing::warn!(error = %db_err, "{}", crate::log_text!(ChatUpdateFailed));
                }
            }
            ErrorKind::Temporary { .. } => {}
        }
    }

    /// 调用方不是针对某个会话时（如取机器人用户名）：只关心凭据被拒。
    pub(super) fn note_credentials_rejected(&self, app: ChatApp, e: &ChatError) {
        if e.kind == ErrorKind::CredentialsRejected {
            self.note_failure(app, e);
        }
    }

    /// 把一次失败记入这个应用的健康状态机并打对应日志；返回下一次尝试前该等多久。
    pub(super) fn note_failure(&self, app: ChatApp, e: &ChatError) -> Duration {
        let Some(rt) = self.rt(app) else {
            return Duration::from_secs(60);
        };
        *rt.checked_at.lock().unwrap() = Some(Utc::now());
        let (event, delay) = rt.health.lock().unwrap().on_failure(e.kind, Utc::now());
        rt.connected.store(false, Ordering::Relaxed);
        let app = app.as_str();
        match event {
            Event::TemporaryFailed => {
                tracing::warn!(app, error = %e, "{}", crate::log_text!(ChatTemporaryFailure))
            }
            Event::StillFailing => {
                tracing::warn!(app, error = %e, "{}", crate::log_text!(ChatStillFailing))
            }
            Event::CredentialsRejected => {
                tracing::error!(app, error = %e, "{}", crate::log_text!(ChatCredentialsRejected))
            }
            Event::None | Event::Recovered | Event::CredentialsRecovered => {}
        }
        delay.to_std().unwrap_or(Duration::from_secs(5))
    }

    /// 一次成功的轮询 / 凭据核对：从故障中恢复时记一行。
    pub(super) fn note_success(&self, app: ChatApp) {
        let Some(rt) = self.rt(app) else {
            return;
        };
        *rt.checked_at.lock().unwrap() = Some(Utc::now());
        let app = app.as_str();
        match rt.health.lock().unwrap().on_success() {
            Event::Recovered => tracing::info!(app, "{}", crate::log_text!(ChatRecovered)),
            Event::CredentialsRecovered => {
                tracing::info!(app, "{}", crate::log_text!(ChatCredentialsRecovered));
                // 暂停期间攒下的消息现在可以投递了。
                self.inner.wake.notify_one();
            }
            Event::None
            | Event::TemporaryFailed
            | Event::StillFailing
            | Event::CredentialsRejected => {}
        }
    }

    pub(super) fn credentials_rejected(&self, app: ChatApp) -> bool {
        self.rt(app)
            .is_some_and(|rt| rt.health.lock().unwrap().state() == State::CredentialsRejected)
    }

    async fn is_unreachable(&self, app: ChatApp, chat: &str) -> bool {
        sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM admin_chat_identities \
                           WHERE provider = ?1 AND chat_id = ?2 AND unreachable_at IS NOT NULL) \
                 OR EXISTS(SELECT 1 FROM member_app_links \
                           WHERE app = ?1 AND chat_id = ?2 AND unreachable_at IS NOT NULL)",
        )
        .bind(app)
        .bind(chat)
        .fetch_one(&self.inner.db)
        .await
        .unwrap_or(false)
    }

    /// 标记该应用里该会话的管理员 / 成员不可达（只在新标记时记一条审计）。
    pub(super) async fn mark_unreachable(&self, app: ChatApp, chat: &str) -> AppResult<()> {
        let now = now_rfc3339();
        let mut marked = Vec::new();
        for (sql, who) in [
            (
                "UPDATE admin_chat_identities SET unreachable_at = ? \
                 WHERE provider = ? AND chat_id = ? AND unreachable_at IS NULL",
                "admin",
            ),
            (
                "UPDATE member_app_links SET unreachable_at = ? \
                 WHERE app = ? AND chat_id = ? AND unreachable_at IS NULL",
                "member",
            ),
        ] {
            let n = sqlx::query(sql)
                .bind(&now)
                .bind(app)
                .bind(chat)
                .execute(&self.inner.db)
                .await?
                .rows_affected();
            if n > 0 {
                marked.push(who);
            }
        }
        for who in marked {
            crate::audit!(
                warn,
                "chat.recipient",
                "unreachable",
                provider = app.as_str(),
                recipient = who,
                "{}",
                crate::log_text!(ChatRecipientUnreachable)
            );
        }
        Ok(())
    }

    /// 这位发送者刚给这个应用的机器人发了消息：清除其不可达标记。
    pub(super) async fn clear_unreachable(&self, app: ChatApp, sender_id: &str) -> AppResult<()> {
        let mut cleared = false;
        for sql in [
            "UPDATE admin_chat_identities SET unreachable_at = NULL \
             WHERE provider = ? AND sender_id = ? AND unreachable_at IS NOT NULL",
            "UPDATE member_app_links SET unreachable_at = NULL \
             WHERE app = ? AND sender_id = ? AND unreachable_at IS NOT NULL",
        ] {
            let n = sqlx::query(sql)
                .bind(app)
                .bind(sender_id)
                .execute(&self.inner.db)
                .await?
                .rows_affected();
            cleared |= n > 0;
        }
        if cleared {
            crate::audit!(
                info,
                "chat.recipient",
                "reachable",
                provider = app.as_str(),
                "{}",
                crate::log_text!(ChatRecipientReachable)
            );
            // 攒着的消息现在可以投递了。
            self.inner.wake.notify_one();
        }
        Ok(())
    }

    /// 该账户在**已启用**应用里的绑定（含被标记为不可达的）。关掉的应用里的绑定留在库里，
    /// 但不在这里：对它们什么也发不出去。只读这个账户自己的行。
    pub(super) async fn member_links(&self, user_id: &str) -> AppResult<Vec<MemberLink>> {
        let all: Vec<MemberLink> = sqlx::query_as(
            "SELECT app, chat_id, unreachable_at IS NOT NULL AS unreachable \
             FROM member_app_links WHERE user_id = ? ORDER BY linked_at, app",
        )
        .bind(user_id)
        .fetch_all(&self.inner.db)
        .await?;
        Ok(all
            .into_iter()
            .filter(|l| self.app_enabled(l.app))
            .collect())
    }

    /// 该账户现在发得出去的聊天：已启用应用里没被标记为不可达的绑定。
    pub(super) async fn member_recipients(&self, user_id: &str) -> AppResult<Vec<MemberLink>> {
        Ok(self
            .member_links(user_id)
            .await?
            .into_iter()
            .filter(|l| !l.unreachable)
            .collect())
    }

    /// 把同一条消息发给一组聊天（扇出）。返回送达的副本（应用 + 消息位置）；
    /// 某个聊天发不出去只记日志，不影响其它聊天。
    pub(super) async fn send_all(
        &self,
        to: &[MemberLink],
        msg: &Message,
    ) -> Vec<(ChatApp, MessageRef)> {
        let mut sent = Vec::new();
        for link in to {
            match self.provider_send(link.app, &link.chat_id, msg).await {
                Ok(r) => sent.push((link.app, r)),
                Err(e) => tracing::warn!(error = %e, "{}", crate::log_text!(ChatReplyFailed)),
            }
        }
        sent
    }

    /// 直接发一条文本给账户的每个可达聊天，不进队列（链接 15 分钟就过期，排队重试没有意义）；
    /// 返回是否至少送达一个。
    pub(super) async fn send_text_to_member(&self, user_id: &str, text: String) -> AppResult<bool> {
        let to = self.member_recipients(user_id).await?;
        Ok(!self.send_all(&to, &Message::text(text)).await.is_empty())
    }
}

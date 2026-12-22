//! 提供方调用的统一出口与失败反应（与具体提供方无关，只看 `ErrorKind`）：
//!
//! - 凭据被拒 → 进入「凭据被拒」状态（`health`）；
//! - 收件人不可达 → 给该管理员 / 成员的聊天打 `unreachable_at` 标记并不再向其发送；
//!   对方再给机器人发消息时清除。绑定、「新设备需批准」都不动：审批仍然 fail-closed；
//! - 暂时性故障 → 这里不处理（轮询循环与发送队列各有自己的重试节奏）。

use std::sync::atomic::Ordering;
use std::time::Duration;

use chrono::Utc;

use super::ChatService;
use super::health::{Event, State};
use super::provider::{ChatError, ErrorKind, Message, MessageRef};
use crate::error::AppResult;
use crate::util::now_rfc3339;

impl ChatService {
    /// 发消息。已被标记为不可达的收件人直接返回 `RecipientUnreachable`，不打扰提供方。
    pub(super) async fn provider_send(
        &self,
        chat: &str,
        msg: &Message,
    ) -> Result<MessageRef, ChatError> {
        let provider = self.provider_or_err()?;
        if self.is_unreachable(chat).await {
            return Err(ChatError::new(
                ErrorKind::RecipientUnreachable,
                "recipient is marked unreachable",
            ));
        }
        let sent = provider.send(chat, msg).await;
        match &sent {
            Ok(_) => self.count_push().await,
            Err(e) => self.react(chat, e).await,
        }
        sent
    }

    /// 编辑已发出的消息；失败反应同 `provider_send`。
    pub(super) async fn provider_edit(
        &self,
        target: &MessageRef,
        msg: &Message,
    ) -> Result<(), ChatError> {
        let provider = self.provider_or_err()?;
        let edited = provider.edit(target, msg).await;
        match &edited {
            // 不能编辑消息的提供方（LINE）改发一条跟进消息，同样计入额度；Telegram 没有额度，计数无处可记。
            Ok(()) => self.count_push().await,
            Err(e) => self.react(&target.chat, e).await,
        }
        edited
    }

    fn provider_or_err(&self) -> Result<&dyn super::provider::ChatProvider, ChatError> {
        self.inner
            .provider
            .as_deref()
            .ok_or_else(|| ChatError::temporary("chat provider is not configured"))
    }

    /// 针对某个会话的调用失败后的统一反应。
    async fn react(&self, chat: &str, e: &ChatError) {
        match e.kind {
            ErrorKind::CredentialsRejected => {
                self.note_failure(e);
            }
            ErrorKind::RecipientUnreachable => {
                if let Err(db_err) = self.mark_unreachable(chat).await {
                    tracing::warn!(error = %db_err, "{}", crate::log_text!(ChatUpdateFailed));
                }
            }
            ErrorKind::Temporary { .. } => {}
        }
    }

    /// 调用方不是针对某个会话时（如取机器人用户名）：只关心凭据被拒。
    pub(super) fn note_credentials_rejected(&self, e: &ChatError) {
        if e.kind == ErrorKind::CredentialsRejected {
            self.note_failure(e);
        }
    }

    /// 把一次失败记入健康状态机并打对应日志；返回下一次尝试前该等多久。
    pub(super) fn note_failure(&self, e: &ChatError) -> Duration {
        *self.inner.checked_at.lock().unwrap() = Some(Utc::now());
        let (event, delay) = self
            .inner
            .health
            .lock()
            .unwrap()
            .on_failure(e.kind, Utc::now());
        self.inner.connected.store(false, Ordering::Relaxed);
        match event {
            Event::TemporaryFailed => {
                tracing::warn!(error = %e, "{}", crate::log_text!(ChatTemporaryFailure))
            }
            Event::StillFailing => {
                tracing::warn!(error = %e, "{}", crate::log_text!(ChatStillFailing))
            }
            Event::CredentialsRejected => {
                tracing::error!(error = %e, "{}", crate::log_text!(ChatCredentialsRejected))
            }
            Event::None | Event::Recovered | Event::CredentialsRecovered => {}
        }
        delay.to_std().unwrap_or(Duration::from_secs(5))
    }

    /// 一次成功的轮询 / 凭据核对：从故障中恢复时记一行。
    pub(super) fn note_success(&self) {
        *self.inner.checked_at.lock().unwrap() = Some(Utc::now());
        match self.inner.health.lock().unwrap().on_success() {
            Event::Recovered => tracing::info!("{}", crate::log_text!(ChatRecovered)),
            Event::CredentialsRecovered => {
                tracing::info!("{}", crate::log_text!(ChatCredentialsRecovered));
                // 暂停期间攒下的消息现在可以投递了。
                self.inner.wake.notify_one();
            }
            Event::None
            | Event::TemporaryFailed
            | Event::StillFailing
            | Event::CredentialsRejected => {}
        }
    }

    pub(super) fn credentials_rejected(&self) -> bool {
        self.inner.health.lock().unwrap().state() == State::CredentialsRejected
    }

    async fn is_unreachable(&self, chat: &str) -> bool {
        sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM admin_chat_identities \
                           WHERE provider = ?1 AND chat_id = ?2 AND unreachable_at IS NOT NULL) \
                 OR EXISTS(SELECT 1 FROM member_chat_links \
                           WHERE provider = ?1 AND chat_id = ?2 AND unreachable_at IS NOT NULL)",
        )
        .bind(self.inner.kind.as_str())
        .bind(chat)
        .fetch_one(&self.inner.db)
        .await
        .unwrap_or(false)
    }

    /// 标记该会话的管理员 / 成员不可达（只在新标记时记一条审计）。
    pub(super) async fn mark_unreachable(&self, chat: &str) -> AppResult<()> {
        let provider = self.inner.kind.as_str();
        let now = now_rfc3339();
        let mut marked = Vec::new();
        for (sql, who) in [
            (
                "UPDATE admin_chat_identities SET unreachable_at = ? \
                 WHERE provider = ? AND chat_id = ? AND unreachable_at IS NULL",
                "admin",
            ),
            (
                "UPDATE member_chat_links SET unreachable_at = ? \
                 WHERE provider = ? AND chat_id = ? AND unreachable_at IS NULL",
                "member",
            ),
        ] {
            let n = sqlx::query(sql)
                .bind(&now)
                .bind(provider)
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
                provider = provider,
                recipient = who,
                "{}",
                crate::log_text!(ChatRecipientUnreachable)
            );
        }
        Ok(())
    }

    /// 这位发送者刚给机器人发了消息：清除其不可达标记。
    pub(super) async fn clear_unreachable(&self, sender_id: &str) -> AppResult<()> {
        let provider = self.inner.kind.as_str();
        let mut cleared = false;
        for sql in [
            "UPDATE admin_chat_identities SET unreachable_at = NULL \
             WHERE provider = ? AND sender_id = ? AND unreachable_at IS NOT NULL",
            "UPDATE member_chat_links SET unreachable_at = NULL \
             WHERE provider = ? AND sender_id = ? AND unreachable_at IS NOT NULL",
        ] {
            let n = sqlx::query(sql)
                .bind(provider)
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
                provider = provider,
                "{}",
                crate::log_text!(ChatRecipientReachable)
            );
            // 攒着的消息现在可以投递了。
            self.inner.wake.notify_one();
        }
        Ok(())
    }
}

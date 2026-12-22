//! 成员聊天绑定（R-091）：已登录的普通成员签发一次性绑定码，在与机器人的私聊里发
//! `/start <code>`（Telegram 深链自动带上），其聊天会话即与该账户关联。
//!
//! - 绑定**不授予任何管理权限**：授权只查 `admin_chat_identities`，绑定表不参与；
//! - 一个账户最多一个绑定，一个聊天最多绑定一个账户；
//! - 码只存哈希、10 分钟、单次有效；错码限流与管理员配对共用同一组计数；
//! - 所有查询都按 `user_id` 限定，账户只能看到 / 解除自己的绑定。

use chrono::{Duration, Utc};

use super::pairing::{
    CODE_TTL_MINUTES, MAX_FAILS_GLOBAL, MAX_FAILS_PER_SENDER, new_code, normalize,
};
use super::provider::Sender;
use super::text::clean_name;
use super::{ChatService, digest};
use crate::error::{AppError, AppResult};
use crate::models::chat::{MemberChatStatus, MemberLinkResponse};
use crate::util::now_rfc3339;

/// 绑定被拒的原因（只影响给用户的回复）。
enum Refusal {
    /// 码错 / 过期 / 已用 / 账户已不可用。
    InvalidCode,
    /// 该聊天已绑定到某个账户，或该账户已绑定了别的聊天。
    ChatTaken,
}

/// 名称脱敏：只留第一个字符，其余用 `***` 代替。
fn mask_name(name: &str) -> String {
    match name.chars().next() {
        Some(c) => format!("{c}***"),
        None => "***".into(),
    }
}

impl ChatService {
    /// `GET /me/chat`。
    pub async fn member_status(&self, user_id: &str) -> AppResult<MemberChatStatus> {
        let link: Option<(String, String, bool)> = sqlx::query_as(
            "SELECT label, linked_at, unreachable_at IS NOT NULL FROM member_chat_links \
             WHERE user_id = ? AND provider = ?",
        )
        .bind(user_id)
        .bind(self.inner.kind.as_str())
        .fetch_optional(&self.inner.db)
        .await?;
        Ok(MemberChatStatus {
            provider: self.inner.kind.as_str().into(),
            configured: self.is_enabled(),
            linked: link.is_some(),
            chat_name: link.as_ref().map(|(label, _, _)| mask_name(label)),
            unreachable: link.as_ref().is_some_and(|(_, _, u)| *u),
            linked_at: link.map(|(_, at, _)| at),
        })
    }

    /// `POST /me/chat/link`：为该账户签发绑定码（旧的未用码同时作废）。
    pub async fn create_member_link(&self, user_id: &str) -> AppResult<MemberLinkResponse> {
        let Some(provider) = &self.inner.provider else {
            return Err(AppError::CodedConflict(
                "CHAT_NOT_CONFIGURED",
                "聊天集成未启用（CHAT_PROVIDER=none）".into(),
            ));
        };
        if self.member_status(user_id).await?.linked {
            return Err(AppError::CodedConflict(
                "CHAT_ALREADY_LINKED",
                "该账户已绑定聊天，请先解除绑定".into(),
            ));
        }
        let code = new_code(8);
        let links = provider.member_links(&code).await.map_err(|e| {
            tracing::warn!(error = %e, "{}", crate::log_text!(ChatPollFailed));
            self.note_credentials_rejected(&e);
            AppError::CodedConflict("CHAT_UNAVAILABLE", "暂时无法连接聊天服务".into())
        })?;
        let now = now_rfc3339();
        let expires_at = (Utc::now() + Duration::minutes(CODE_TTL_MINUTES)).to_rfc3339();
        let mut tx = self.inner.db.begin().await?;
        sqlx::query(
            "DELETE FROM member_link_codes WHERE user_id = ? OR expires_at < ? OR used_at IS NOT NULL",
        )
        .bind(user_id)
        .bind(&now)
        .execute(&mut *tx)
        .await?;
        sqlx::query(
            "INSERT INTO member_link_codes (code_hash, user_id, expires_at) VALUES (?, ?, ?)",
        )
        .bind(digest(&code))
        .bind(user_id)
        .bind(&expires_at)
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
        crate::audit!(
            info,
            "chat.link",
            "code_issued",
            user_id = %user_id,
            provider = self.inner.kind.as_str(),
            expires_at = %expires_at,
            "{}", crate::log_text!(ChatLinkCodeIssued)
        );
        Ok(MemberLinkResponse {
            provider: self.inner.kind.as_str().into(),
            link: links.link,
            friend_link: links.friend_link,
            bot_username: links.bot_username,
            code,
            expires_at,
        })
    }

    /// 解除绑定并作废未用的码；没有绑定也成功（幂等）。返回这次是否真的解除了一个绑定。
    /// 成员自己的 `DELETE /me/chat` 与管理员代为解除（`admin_disconnect_member`）是同一个断开。
    pub async fn disconnect_member(&self, user_id: &str) -> AppResult<bool> {
        sqlx::query("DELETE FROM member_link_codes WHERE user_id = ?")
            .bind(user_id)
            .execute(&self.inner.db)
            .await?;
        let removed = sqlx::query("DELETE FROM member_chat_links WHERE user_id = ?")
            .bind(user_id)
            .execute(&self.inner.db)
            .await?;
        // 没有聊天就没法批准：「新设备需批准」随之关闭，免得把自己锁在门外。
        sqlx::query("UPDATE users SET approve_new_devices = 0 WHERE id = ?")
            .bind(user_id)
            .execute(&self.inner.db)
            .await?;
        let removed = removed.rows_affected() > 0;
        if removed {
            crate::audit!(
                info,
                "chat.link",
                "removed",
                user_id = %user_id,
                provider = self.inner.kind.as_str(),
                "{}", crate::log_text!(ChatLinkRemoved)
            );
        }
        Ok(removed)
    }

    /// 管理员解除某成员的聊天绑定（`DELETE /admin/users/{id}/chat` 与聊天指令 `/unlink`）：
    /// 与成员自己的断开完全一样（含关闭「新设备需批准」），另外记下管理员操作，
    /// 并留一个标记让该成员下次登录时看到提示。返回这次是否真的解除了一个绑定。
    pub async fn admin_disconnect_member(&self, user_id: &str, actor: &str) -> AppResult<bool> {
        let removed = self.disconnect_member(user_id).await?;
        if removed {
            sqlx::query("UPDATE users SET chat_unlinked_by_admin_at = ? WHERE id = ?")
                .bind(now_rfc3339())
                .bind(user_id)
                .execute(&self.inner.db)
                .await?;
            crate::audit!(
                info,
                "chat.link",
                "removed_by_admin",
                user_id = %user_id,
                actor = %actor,
                provider = self.inner.kind.as_str(),
                "{}", crate::log_text!(ChatLinkRemovedByAdmin)
            );
        }
        Ok(removed)
    }

    /// 成员点「知道了」：清除管理员解除绑定的提示标记。
    pub async fn dismiss_unlinked_notice(&self, user_id: &str) -> AppResult<()> {
        sqlx::query("UPDATE users SET chat_unlinked_by_admin_at = NULL WHERE id = ?")
            .bind(user_id)
            .execute(&self.inner.db)
            .await?;
        Ok(())
    }

    /// 当前绑定着聊天的账户 → 该聊天是否被标记为不可达（管理页账户列表用）。
    pub async fn chat_links(&self) -> AppResult<std::collections::HashMap<String, bool>> {
        let rows: Vec<(String, bool)> = sqlx::query_as(
            "SELECT user_id, unreachable_at IS NOT NULL FROM member_chat_links WHERE provider = ?",
        )
        .bind(self.inner.kind.as_str())
        .fetch_all(&self.inner.db)
        .await?;
        Ok(rows.into_iter().collect())
    }

    /// 私聊里的 `/start <code>`：绑定成功或被拒都给一句简短回复；被限流时保持沉默。
    pub(super) async fn on_member_start(&self, from: &Sender, code: &str) -> AppResult<()> {
        {
            let mut rl = self.inner.pair_failures.lock().unwrap();
            if !rl.allow(&from.id, MAX_FAILS_PER_SENDER) || !rl.allow("*", MAX_FAILS_GLOBAL) {
                return Ok(());
            }
        }
        match self.redeem_member_link(from, code).await? {
            Ok(()) => {
                self.reply(&from.chat, self.inner.texts.member_linked())
                    .await
            }
            Err(refusal) => {
                {
                    let mut rl = self.inner.pair_failures.lock().unwrap();
                    rl.record(&from.id);
                    rl.record("*");
                }
                crate::audit!(
                    warn,
                    "chat.link",
                    "refused",
                    provider = self.inner.kind.as_str(),
                    sender_id = %from.id,
                    "{}", crate::log_text!(ChatLinkRefused)
                );
                let text = match refusal {
                    Refusal::InvalidCode => self.inner.texts.member_link_invalid(),
                    Refusal::ChatTaken => self.inner.texts.member_chat_taken(),
                };
                self.reply(&from.chat, text).await;
            }
        }
        Ok(())
    }

    /// 消费码并写入绑定（同一事务；被拒时回滚，码保持未用）。
    async fn redeem_member_link(
        &self,
        from: &Sender,
        code: &str,
    ) -> AppResult<Result<(), Refusal>> {
        let now = now_rfc3339();
        let provider = self.inner.kind.as_str();
        let mut tx = self.inner.db.begin().await?;
        let claimed: Option<(String,)> = sqlx::query_as(
            "UPDATE member_link_codes SET used_at = ? \
             WHERE code_hash = ? AND used_at IS NULL AND expires_at > ? \
             AND user_id IN (SELECT id FROM users WHERE is_active = 1 AND deleted_at IS NULL) \
             RETURNING user_id",
        )
        .bind(&now)
        .bind(digest(&normalize(code)))
        .bind(&now)
        .fetch_optional(&mut *tx)
        .await?;
        let Some((user_id,)) = claimed else {
            tx.rollback().await?;
            return Ok(Err(Refusal::InvalidCode));
        };

        let taken: Option<(String,)> = sqlx::query_as(
            "SELECT user_id FROM member_chat_links \
             WHERE user_id = ? OR (provider = ? AND sender_id = ?)",
        )
        .bind(&user_id)
        .bind(provider)
        .bind(&from.id)
        .fetch_optional(&mut *tx)
        .await?;
        if taken.is_some() {
            tx.rollback().await?;
            return Ok(Err(Refusal::ChatTaken));
        }

        let label = match clean_name(&from.label) {
            l if l.is_empty() => from.id.clone(),
            l => l,
        };
        sqlx::query(
            "INSERT INTO member_chat_links (user_id, provider, sender_id, chat_id, label, linked_at) \
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(&user_id)
        .bind(provider)
        .bind(&from.id)
        .bind(&from.chat)
        .bind(&label)
        .bind(&now)
        .execute(&mut *tx)
        .await?;
        // 绑定即默认打开「新设备需批准」（R-106）：有聊天就能批准，陌生设备要先输入聊天里的码。
        sqlx::query(
            "UPDATE users SET chat_unlinked_by_admin_at = NULL, approve_new_devices = 1 WHERE id = ?",
        )
            .bind(&user_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        crate::audit!(
            info,
            "chat.link",
            "linked",
            user_id = %user_id,
            provider = provider,
            sender_id = %from.id,
            "{}", crate::log_text!(ChatLinked)
        );
        Ok(Ok(()))
    }
}

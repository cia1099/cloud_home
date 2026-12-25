//! 成员聊天绑定（R-091）：已登录的普通成员为某个应用签发一次性绑定码，在与该应用机器人的私聊里发
//! `/start <code>`（Telegram 深链自动带上），其聊天会话即与该账户关联。
//!
//! - 绑定**不授予任何管理权限**：授权只查 `admin_chat_identities`，绑定表不参与；
//! - 一个账户在每个应用里最多一个绑定（可以同时绑 Telegram 和 LINE），一个应用里的一个聊天最多绑定一个账户；
//! - 码属于签发它的应用：在别的应用里发它不会绑定；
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
use crate::models::chat::{
    AdminUserChatLink, ChatApp, LinkStage, MemberAppStatus, MemberChatStatus, MemberLinkResponse,
};
use crate::util::now_rfc3339;

/// 绑定被拒的原因（只影响给用户的回复）。
enum Refusal {
    /// 码错 / 过期 / 已用 / 账户已不可用。
    InvalidCode,
    /// 该聊天已绑定到某个账户，或该账户已绑定了别的聊天。
    ChatTaken,
}

/// 名称脱敏：只留第一个字符，其余用 `***` 代替。
pub(super) fn mask_name(name: &str) -> String {
    match name.chars().next() {
        Some(c) => format!("{c}***"),
        None => "***".into(),
    }
}

impl ChatService {
    /// `GET /me/chat`：每个已知应用一项（含已关闭、但留着绑定的应用）。
    pub async fn member_status(&self, user_id: &str) -> AppResult<MemberChatStatus> {
        let links: Vec<(ChatApp, String, String, bool)> = sqlx::query_as(
            "SELECT app, label, linked_at, unreachable_at IS NOT NULL FROM member_app_links \
             WHERE user_id = ?",
        )
        .bind(user_id)
        .fetch_all(&self.inner.db)
        .await?;
        let mut apps = Vec::new();
        for app in ChatApp::ALL {
            let link = links.iter().find(|(a, ..)| *a == app);
            let enabled = self.app_enabled(app);
            let stage = if link.is_some() || !enabled {
                None
            } else {
                self.link_stage(user_id, app).await?
            };
            let agent = self.agent_cached(app);
            let quota_warning = self.member_quota_warning(app, link.is_some()).await?;
            apps.push(MemberAppStatus {
                app,
                enabled,
                linked: link.is_some(),
                chat_name: link.map(|(_, label, ..)| mask_name(label)),
                unreachable: link.is_some_and(|(.., u)| *u),
                linked_at: link.map(|(_, _, at, _)| at.clone()),
                bot_username: agent.as_ref().map(|a| a.username.clone()),
                agent_name: agent.map(|a| a.name),
                state: self.health_state(app).0,
                stage,
                quota_warning,
            });
        }
        let usable: Vec<&MemberAppStatus> = apps.iter().filter(|a| a.enabled && a.linked).collect();
        let all_unreachable = !usable.is_empty() && usable.iter().all(|a| a.unreachable);
        Ok(MemberChatStatus {
            apps,
            all_unreachable,
        })
    }

    /// 这个账户在某个应用里手上有未用的绑定码时处于哪一步；没有码为 None。只读自己的码（按 `user_id` 限定）。
    async fn link_stage(&self, user_id: &str, app: ChatApp) -> AppResult<Option<LinkStage>> {
        let code: Option<(Option<String>, Option<String>)> = sqlx::query_as(
            "SELECT friend_at, refused_at FROM member_link_codes \
             WHERE user_id = ? AND app = ? AND used_at IS NULL AND expires_at > ?",
        )
        .bind(user_id)
        .bind(app)
        .bind(now_rfc3339())
        .fetch_optional(&self.inner.db)
        .await?;
        Ok(code.map(|(friend_at, refused_at)| {
            let needs_friend = self
                .agent_cached(app)
                .is_some_and(|a| a.friend_link.is_some());
            if refused_at.is_some() {
                LinkStage::ChatInUse
            } else if needs_friend && friend_at.is_none() {
                LinkStage::AwaitingFriend
            } else {
                LinkStage::AwaitingCode
            }
        }))
    }

    /// `POST /me/chat/link`：为该账户在某个应用里签发绑定码（该应用旧的未用码同时作废，别的应用的码不动）。
    pub async fn create_member_link(
        &self,
        user_id: &str,
        app: ChatApp,
    ) -> AppResult<MemberLinkResponse> {
        let Some(rt) = self.rt(app) else {
            return Err(AppError::CodedConflict(
                "CHAT_NOT_CONFIGURED",
                format!("聊天应用 {} 未启用（没有配置它的密钥）", app.as_str()),
            ));
        };
        let (already,): (bool,) = sqlx::query_as(
            "SELECT EXISTS(SELECT 1 FROM member_app_links WHERE user_id = ? AND app = ?)",
        )
        .bind(user_id)
        .bind(app)
        .fetch_one(&self.inner.db)
        .await?;
        if already {
            return Err(AppError::CodedConflict(
                "CHAT_ALREADY_LINKED",
                "该账户已在这个应用里绑定聊天，请先解除绑定".into(),
            ));
        }
        let code = new_code(8);
        self.agent(app).await;
        let links = rt.provider.member_links(&code).await.map_err(|e| {
            tracing::warn!(error = %e, "{}", crate::log_text!(ChatPollFailed));
            self.note_credentials_rejected(app, &e);
            AppError::CodedConflict("CHAT_UNAVAILABLE", "暂时无法连接聊天服务".into())
        })?;
        let now = now_rfc3339();
        let expires_at = (Utc::now() + Duration::minutes(CODE_TTL_MINUTES)).to_rfc3339();
        let mut tx = self.inner.db.begin().await?;
        sqlx::query(
            "DELETE FROM member_link_codes \
             WHERE (user_id = ? AND app = ?) OR expires_at < ? OR used_at IS NOT NULL",
        )
        .bind(user_id)
        .bind(app)
        .bind(&now)
        .execute(&mut *tx)
        .await?;
        sqlx::query(
            "INSERT INTO member_link_codes (code_hash, user_id, app, expires_at) VALUES (?, ?, ?, ?)",
        )
        .bind(digest(&code))
        .bind(user_id)
        .bind(app)
        .bind(&expires_at)
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
        crate::audit!(
            info,
            "chat.link",
            "code_issued",
            user_id = %user_id,
            provider = app.as_str(),
            expires_at = %expires_at,
            "{}", crate::log_text!(ChatLinkCodeIssued)
        );
        Ok(MemberLinkResponse {
            app,
            link: links.link,
            friend_link: links.friend_link,
            bot_username: links.bot_username,
            code,
            expires_at,
        })
    }

    /// 解除该账户在某个应用里的绑定并作废该应用未用的码；没有绑定也成功（幂等）。
    /// 返回这次是否真的解除了一个绑定。别的应用里的绑定不受影响。
    /// 成员自己的 `DELETE /me/chat/{app}` 与管理员代为解除（`admin_disconnect_member`）是同一个断开。
    pub async fn disconnect_member(&self, user_id: &str, app: ChatApp) -> AppResult<bool> {
        sqlx::query("DELETE FROM member_link_codes WHERE user_id = ? AND app = ?")
            .bind(user_id)
            .bind(app)
            .execute(&self.inner.db)
            .await?;
        let removed = sqlx::query("DELETE FROM member_app_links WHERE user_id = ? AND app = ?")
            .bind(user_id)
            .bind(app)
            .execute(&self.inner.db)
            .await?;
        // 最后一个聊天也没了就没法批准：「新设备需批准」随之关闭，免得把自己锁在门外。
        // 只要还有任何绑定（即使在已关闭的应用里），审批就保持开着（fail-closed）。
        sqlx::query(
            "UPDATE users SET approve_new_devices = 0 WHERE id = ? \
             AND NOT EXISTS(SELECT 1 FROM member_app_links WHERE user_id = ?)",
        )
        .bind(user_id)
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
                provider = app.as_str(),
                "{}", crate::log_text!(ChatLinkRemoved)
            );
        }
        Ok(removed)
    }

    /// 管理员解除某成员在某个应用里的聊天绑定（`DELETE /admin/users/{id}/chat/{app}` 与聊天指令 `/unlink`）：
    /// 与成员自己的断开完全一样（最后一个绑定没了才关闭「新设备需批准」），另外记下管理员操作，
    /// 并留一个标记让该成员下次登录时看到提示。返回这次是否真的解除了一个绑定。
    pub async fn admin_disconnect_member(
        &self,
        user_id: &str,
        app: ChatApp,
        actor: &str,
    ) -> AppResult<bool> {
        let removed = self.disconnect_member(user_id, app).await?;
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
                provider = app.as_str(),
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

    /// 每个绑定着聊天的账户 → 它在各应用里的绑定（管理页账户列表用）。
    pub async fn chat_links(
        &self,
    ) -> AppResult<std::collections::HashMap<String, Vec<AdminUserChatLink>>> {
        let rows: Vec<(String, ChatApp, bool)> = sqlx::query_as(
            "SELECT user_id, app, unreachable_at IS NOT NULL FROM member_app_links ORDER BY app",
        )
        .fetch_all(&self.inner.db)
        .await?;
        let mut map: std::collections::HashMap<String, Vec<AdminUserChatLink>> =
            std::collections::HashMap::new();
        for (user_id, app, unreachable) in rows {
            map.entry(user_id)
                .or_default()
                .push(AdminUserChatLink { app, unreachable });
        }
        Ok(map)
    }

    /// 私聊里的 `/start <code>`：绑定成功或被拒都给一句简短回复；被限流时保持沉默。
    pub(super) async fn on_member_start(
        &self,
        app: ChatApp,
        from: &Sender,
        code: &str,
    ) -> AppResult<()> {
        let sender_key = format!("{}:{}", app.as_str(), from.id);
        {
            let mut rl = self.inner.pair_failures.lock().unwrap();
            if !rl.allow(&sender_key, MAX_FAILS_PER_SENDER) || !rl.allow("*", MAX_FAILS_GLOBAL) {
                return Ok(());
            }
        }
        match self.redeem_member_link(app, from, code).await? {
            Ok(()) => {
                self.reply(app, &from.chat, self.inner.texts.member_linked())
                    .await
            }
            Err(refusal) => {
                {
                    let mut rl = self.inner.pair_failures.lock().unwrap();
                    rl.record(&sender_key);
                    rl.record("*");
                }
                crate::audit!(
                    warn,
                    "chat.link",
                    "refused",
                    provider = app.as_str(),
                    sender_id = %from.id,
                    "{}", crate::log_text!(ChatLinkRefused)
                );
                let text = match refusal {
                    Refusal::InvalidCode => self.inner.texts.member_link_invalid(),
                    Refusal::ChatTaken => self.inner.texts.member_chat_taken(),
                };
                self.reply(app, &from.chat, text).await;
            }
        }
        Ok(())
    }

    /// 消费码并写入绑定（同一事务；被拒时回滚，码保持未用）。码必须是给这个应用的。
    async fn redeem_member_link(
        &self,
        app: ChatApp,
        from: &Sender,
        code: &str,
    ) -> AppResult<Result<(), Refusal>> {
        let now = now_rfc3339();
        let mut tx = self.inner.db.begin().await?;
        let claimed: Option<(String,)> = sqlx::query_as(
            "UPDATE member_link_codes SET used_at = ? \
             WHERE code_hash = ? AND app = ? AND used_at IS NULL AND expires_at > ? \
             AND user_id IN (SELECT id FROM users WHERE is_active = 1 AND deleted_at IS NULL) \
             RETURNING user_id",
        )
        .bind(&now)
        .bind(digest(&normalize(code)))
        .bind(app)
        .bind(&now)
        .fetch_optional(&mut *tx)
        .await?;
        let Some((user_id,)) = claimed else {
            tx.rollback().await?;
            return Ok(Err(Refusal::InvalidCode));
        };

        let taken: Option<(String,)> = sqlx::query_as(
            "SELECT user_id FROM member_app_links \
             WHERE (user_id = ? AND app = ?) OR (app = ? AND sender_id = ?)",
        )
        .bind(&user_id)
        .bind(app)
        .bind(app)
        .bind(&from.id)
        .fetch_optional(&mut *tx)
        .await?;
        if taken.is_some() {
            // 码保持可用（换一个聊天账号再发即可），只记下「被拒过」让页面显示「聊天已被占用」。
            sqlx::query(
                "UPDATE member_link_codes SET used_at = NULL, refused_at = ? WHERE code_hash = ?",
            )
            .bind(&now)
            .bind(digest(&normalize(code)))
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            return Ok(Err(Refusal::ChatTaken));
        }

        let label = match clean_name(&from.label) {
            l if l.is_empty() => from.id.clone(),
            l => l,
        };
        sqlx::query(
            "INSERT INTO member_app_links (user_id, app, sender_id, chat_id, label, linked_at) \
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(&user_id)
        .bind(app)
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
            provider = app.as_str(),
            sender_id = %from.id,
            "{}", crate::log_text!(ChatLinked)
        );
        Ok(Ok(()))
    }

    /// LINE 的加好友 / 取消好友事件（私聊）。
    ///
    /// - 取消好友（含屏蔽）：这位收件人从此收不到消息，按 R-119 标记为不可达（不解绑、不关审批）；
    /// - 加好友：对方回来了，清除「收不到」标记；并把它记到「此刻唯一一个等待中的该应用绑定码」上，
    ///   页面据此显示「好友已加」。加好友事件里没有任何能认出是哪位成员的信息，
    ///   所以同时有多个等待中的码时宁可不记（只是页面上的一个提示，不影响绑定本身）。
    pub(super) async fn on_friend(
        &self,
        app: ChatApp,
        from: &Sender,
        following: bool,
    ) -> AppResult<()> {
        if !from.private {
            return Ok(());
        }
        if !following {
            return self.mark_unreachable(app, &from.chat).await;
        }
        self.clear_unreachable(app, &from.id).await?;
        let now = now_rfc3339();
        let marked = sqlx::query(
            "UPDATE member_link_codes SET friend_at = ? \
             WHERE app = ? AND used_at IS NULL AND expires_at > ? AND friend_at IS NULL \
             AND (SELECT COUNT(*) FROM member_link_codes \
                  WHERE app = ? AND used_at IS NULL AND expires_at > ?) = 1",
        )
        .bind(&now)
        .bind(app)
        .bind(&now)
        .bind(app)
        .bind(&now)
        .execute(&self.inner.db)
        .await?
        .rows_affected();
        if marked > 0 {
            crate::audit!(
                info,
                "chat.link",
                "friend_added",
                provider = app.as_str(),
                "{}",
                crate::log_text!(ChatLinkFriendAdded)
            );
        }
        Ok(())
    }
}

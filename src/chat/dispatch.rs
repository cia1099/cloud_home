//! 处理入站更新：指令（`/start /help /pair /pending /whoami`，运维指令见 `admin_ops`）与审批按钮。
//!
//! 授权在**每条**更新上现查（`admin_chat_identities`），不是连接时一次性判定：
//! 取消配对立即生效。陌生发送者一律沉默（只审计，限流），机器人不向陌生人暴露自己。

use super::ChatService;
use super::admin_ops::Action;
use super::outbox::PENDING_LIST_MAX;
use super::pairing::Identity;
use super::provider::{Message, Sender, Update};
use crate::error::{AppError, AppResult};
use crate::models::chat::ChatApp;
use crate::models::user::APPROVAL_PENDING;
use crate::services::approval_service::{self, Decision};
use crate::services::user_service;
use crate::util::now_rfc3339;

/// 未授权发送者每分钟最多写这么多条审计。
const UNAUTHORIZED_AUDIT_PER_MIN: usize = 3;

/// 审计里只记录已知的指令名，绝不记任意用户输入。
fn known_command(name: &str) -> &'static str {
    match name {
        "start" => "start",
        "help" => "help",
        "pair" => "pair",
        "pending" => "pending",
        "whoami" => "whoami",
        "users" => "users",
        "status" => "status",
        "restore" => "restore",
        "delete" => "delete",
        "purge" => "purge",
        "reset" => "reset",
        "unlink" => "unlink",
        "confirm" => "confirm",
        "cancel" => "cancel",
        _ => "other",
    }
}

impl ChatService {
    /// 处理某个应用收到的一条更新；出错只记日志，不影响轮询循环。
    pub(super) async fn handle_update(&self, app: ChatApp, update: Update) {
        if let Err(e) = self.try_handle(app, update).await {
            tracing::warn!(error = %e, "{}", crate::log_text!(ChatUpdateFailed));
        }
    }

    async fn try_handle(&self, app: ChatApp, update: Update) -> AppResult<()> {
        // 加好友 / 取消好友事件自成一路（不是对方发来的消息，不清除「收不到」标记），下面的指令 / 按钮流程不会见到它。
        if let Update::Friend { from, following } = &update {
            return self.on_friend(app, from, *following).await;
        }
        let from = match &update {
            Update::Command { from, .. }
            | Update::ButtonPress { from, .. }
            | Update::Friend { from, .. } => from,
        };
        // 对方又给机器人发了消息：之前的「收不到」标记作废。
        if from.private {
            self.clear_unreachable(app, &from.id).await?;
        }
        let command = match &update {
            Update::Command { name, .. } => known_command(name),
            Update::ButtonPress { .. } | Update::Friend { .. } => "button",
        };

        // 成员绑定：`/start <code>`（深链带来），只认私聊；群聊里的绑定码一律忽略。
        if from.private
            && let Update::Command { name, args, .. } = &update
            && name == "start"
            && !args.trim().is_empty()
        {
            return self.on_member_start(app, from, args).await;
        }

        if let Update::ButtonPress { token, ack, .. } = &update {
            // 每次点击都应答（Telegram 的按钮否则一直转圈）；应答不带任何内容。
            self.ack(app, ack).await;
            // 会话按钮（新设备提醒 / 审批 / 重置提议）与登录方式按钮（绑定后的「不是我，移除」/
            // 解除的批准）：令牌认主，发送者必须是该账户绑定的聊天。
            if from.private
                && (self.on_session_button(app, from, token).await?
                    || self.on_method_button(app, from, token).await?)
            {
                return Ok(());
            }
            // 成员自己聊天里的旧按钮（已被取代、过期或用过）：回一句「已失效」。
            if from.private && self.is_stale_member_button(app, from, token).await? {
                crate::audit!(
                    warn,
                    "chat.command",
                    "invalid_token",
                    provider = app.as_str(),
                    sender_id = %from.id,
                    "{}", crate::log_text!(ChatButtonTokenInvalid)
                );
                self.reply(app, &from.chat, self.inner.texts.session_button_invalid())
                    .await;
                return Ok(());
            }
        }

        // 只处理与机器人的私聊；群聊里的一切都当陌生人。
        let admin = if from.private {
            self.identity_for(app, &from.id).await?
        } else {
            None
        };
        let Some(admin) = admin else {
            // 陌生人唯一可能成功的动作是带正确配对码的 /pair，其余（含失败的 /pair）沉默。
            if from.private
                && let Update::Command { name, args, .. } = &update
                && name == "pair"
                && let Some(new_admin) = self.redeem_pairing(app, from, args).await?
            {
                self.reply(app, &from.chat, self.inner.texts.paired(&new_admin.label))
                    .await;
                return Ok(());
            }
            self.audit_unauthorized(app, from, command);
            return Ok(());
        };

        crate::audit!(
            info,
            "chat.command",
            "authorized",
            provider = app.as_str(),
            sender_id = %from.id,
            command = command,
            "{}", crate::log_text!(ChatCommandAuthorized)
        );

        match &update {
            Update::Command { name, args, .. } => match name.as_str() {
                "pair" => {
                    self.reply(app, &from.chat, self.inner.texts.already_paired())
                        .await
                }
                "pending" => self.on_pending(&admin).await?,
                "users" => self.on_users(&admin, args).await?,
                "status" => self.on_status(&admin).await?,
                "restore" => self.on_restore(&admin, from, args).await?,
                "delete" => {
                    self.on_request_destructive(&admin, args, Action::Delete)
                        .await?
                }
                "purge" => {
                    self.on_request_destructive(&admin, args, Action::Purge)
                        .await?
                }
                "reset" => self.on_reset(&admin, from, args).await?,
                "unlink" => self.on_unlink(&admin, from, args).await?,
                "confirm" => self.on_confirm(&admin, from, args).await?,
                "cancel" => self.on_cancel(&admin).await,
                "whoami" => {
                    let text =
                        self.inner
                            .texts
                            .whoami(&admin.label, app.as_str(), &admin.sender_id);
                    self.reply(app, &from.chat, text).await;
                }
                // /start、/help 与任何未知指令都回帮助。
                _ => self.reply(app, &from.chat, self.inner.texts.help()).await,
            },
            Update::ButtonPress { token, .. } => {
                self.on_button(&admin, from, token).await?;
            }
            Update::Friend { .. } => {}
        }
        Ok(())
    }

    /// 没被认领的点击：发送者是这个应用里绑定着账户的成员，且令牌不是管理员按钮的。
    /// 成员的旧令牌大多已删除（重发、过期、会话清理），所以不按令牌是否还在库里判断；
    /// 回复里没有任何账户信息。没绑定的聊天仍按陌生人处理。
    async fn is_stale_member_button(
        &self,
        app: ChatApp,
        from: &Sender,
        token: &str,
    ) -> AppResult<bool> {
        Ok(sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM member_app_links WHERE app = ?1 AND sender_id = ?2) \
             AND NOT EXISTS(SELECT 1 FROM chat_action_tokens WHERE token_hash = ?3) \
             AND NOT EXISTS(SELECT 1 FROM chat_update_tokens WHERE token_hash = ?3)",
        )
        .bind(app)
        .bind(&from.id)
        .bind(super::digest(token))
        .fetch_one(&self.inner.db)
        .await?)
    }

    fn audit_unauthorized(&self, app: ChatApp, from: &Sender, command: &str) {
        let allowed = {
            let key = format!("{}:{}", app.as_str(), from.id);
            let mut rl = self.inner.unauthorized_audit.lock().unwrap();
            let ok = rl.allow(&key, UNAUTHORIZED_AUDIT_PER_MIN);
            if ok {
                rl.record(&key);
            }
            ok
        };
        if allowed {
            crate::audit!(
                warn,
                "chat.command",
                "unauthorized",
                provider = app.as_str(),
                sender_id = %from.id,
                private_chat = from.private,
                command = command,
                "{}", crate::log_text!(ChatSenderUnauthorized)
            );
        }
    }

    /// 直接回复（指令回应不进队列；失败只记日志）。
    pub(super) async fn reply(&self, app: ChatApp, chat: &str, text: String) {
        if let Err(e) = self.provider_send(app, chat, &Message::text(text)).await {
            tracing::warn!(error = %e, "{}", crate::log_text!(ChatReplyFailed));
        }
    }

    /// `/pending`：给这位管理员重发每个待批准申请（带新的按钮令牌，旧消息过期也不怕）。
    async fn on_pending(&self, admin: &Identity) -> AppResult<()> {
        let pending = user_service::list_all(&self.inner.db, Some(APPROVAL_PENDING)).await?;
        if pending.is_empty() {
            self.reply(admin.app, &admin.chat_id, self.inner.texts.no_pending())
                .await;
            return Ok(());
        }
        let shown = pending.len().min(PENDING_LIST_MAX);
        self.reply(
            admin.app,
            &admin.chat_id,
            self.inner.texts.pending_header(shown, pending.len()),
        )
        .await;
        for (user, _) in pending.iter().take(PENDING_LIST_MAX) {
            self.enqueue_notify(admin, user, false).await?;
        }
        self.deliver_due().await;
        Ok(())
    }

    /// 审批按钮。校验顺序：授权（调用方已过）→ 令牌（存在、属于本管理员、未过期、未用，
    /// 一条 UPDATE 原子消费）→ 账户仍 pending → 走与管理端点相同的 `decide`。
    async fn on_button(&self, admin: &Identity, from: &Sender, token: &str) -> AppResult<()> {
        // 告警里的「安装更新」按钮与审批按钮共用同一条回调通道，先认前者。
        if let Some(version) = self.claim_update_token(admin, token).await? {
            self.install_from_chat(admin, &from.id, &version).await;
            return Ok(());
        }

        let now = now_rfc3339();
        let claimed: Option<(String, String)> = sqlx::query_as(
            "UPDATE chat_action_tokens SET used_at = ? \
             WHERE token_hash = ? AND identity_id = ? AND used_at IS NULL AND expires_at > ? \
             RETURNING user_id, action",
        )
        .bind(&now)
        .bind(super::digest(token))
        .bind(&admin.id)
        .bind(&now)
        .fetch_optional(&self.inner.db)
        .await?;
        let Some((user_id, action)) = claimed else {
            crate::audit!(
                warn,
                "chat.command",
                "invalid_token",
                provider = admin.app.as_str(),
                sender_id = %from.id,
                "{}", crate::log_text!(ChatButtonTokenInvalid)
            );
            self.reply(admin.app, &from.chat, self.inner.texts.button_invalid())
                .await;
            return Ok(());
        };

        let user = user_service::get(&self.inner.db, &user_id).await?;
        let mut won = false;
        if user.approval_status == APPROVAL_PENDING {
            let decision = if action == "approve" {
                Decision::Approve
            } else {
                Decision::Reject
            };
            let decided_by = format!("chat:{}:{}", admin.app.as_str(), from.id);
            // 聊天按钮不得推翻拒绝：改判只能走管理端点。
            match approval_service::decide(
                &self.inner.db,
                &user_id,
                decision,
                &decided_by,
                None,
                false,
            )
            .await
            {
                Ok(d) => won = d.changed,
                // 并发的另一位管理员先到了：当作已被决定。
                Err(AppError::Conflict(_)) => {}
                Err(e) => return Err(e),
            }
        }

        let user = user_service::get(&self.inner.db, &user_id).await?;
        self.refresh_notifications(&user).await;
        if !won && let Some(line) = self.decided_line(&user).await {
            self.reply(
                admin.app,
                &from.chat,
                self.inner.texts.already_decided(&line),
            )
            .await;
        }
        Ok(())
    }
}

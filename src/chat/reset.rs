//! 找回密码（R-092）：重置链接经成员已绑定的私聊发出；管理员可代发一次性链接。
//!
//! - 令牌是 32 字节随机数（64 位十六进制），库里只存 SHA-256 哈希；自助申请 15 分钟、
//!   管理员代发 1 小时，单次有效（一条 `UPDATE ... RETURNING` 原子消费）；每个账户同时只有一个有效令牌；
//! - 申请接口对「账户不存在 / 未启用 / 没绑定聊天 / 被账户限流」给出完全相同的回答，
//!   且真正的查库与发送放在后台任务里，响应时间不随账户状态变化；只有按来源 IP 的限流会改变回答；
//! - 重置成功后该账户的全部会话（R-094）立即结束，SSE 流也被切断；聊天收到确认；不自动登录；
//! - 待批准、已拒绝、已删除的账户拿不到链接；管理员永远不选择、也看不到密码；
//! - 查询一律按令牌或 `user_id` 限定，没有任何跨账户的读写。

use chrono::{Duration, Utc};

use super::provider::Message;
use super::{ChatService, digest};
use crate::auth::password;
use crate::error::{AppError, AppResult};
use crate::models::chat::AdminResetLinkResponse;
use crate::models::user::{PROVIDER_PASSWORD, User};
use crate::services::{otp_service, session_service, user_service};
use crate::util::now_rfc3339;

/// 自助申请的链接有效期（分钟）。
pub const SELF_TTL_MINUTES: i64 = 15;
/// 管理员代发的链接有效期（分钟）：当面或转交需要更长。
pub const ADMIN_TTL_MINUTES: i64 = 60;
/// 同一来源 IP 在窗口内最多申请次数（会改变回答：429）。
const MAX_REQUESTS_PER_IP: usize = 10;
/// 同一账户在窗口内最多处理的申请次数（静默：回答不变，只是不再发）。
const MAX_REQUESTS_PER_ACCOUNT: usize = 3;

fn invalid_link() -> AppError {
    AppError::CodedConflict(
        "RESET_LINK_INVALID",
        "重置链接无效：已过期、已使用或不存在".into(),
    )
}

/// 申请被静默忽略的原因（只写审计，绝不进响应）。
#[derive(Clone, Copy)]
pub(super) enum Skipped {
    UnknownAccount,
    NotActive,
    AccountRateLimited,
    NoPassword,
    NoChat,
}

impl Skipped {
    fn as_str(self) -> &'static str {
        match self {
            Skipped::UnknownAccount => "unknown_account",
            Skipped::NotActive => "not_active",
            Skipped::AccountRateLimited => "account_rate_limited",
            Skipped::NoPassword => "no_password",
            Skipped::NoChat => "no_chat",
        }
    }
}

impl ChatService {
    /// `POST /auth/forgot`：先按 IP 限流（唯一会改变回答的因素），其余交给后台任务，立即返回。
    pub fn request_reset(&self, identifier: String, ip: String) -> AppResult<()> {
        {
            let mut rl = self.inner.reset_ip.lock().unwrap();
            if !rl.allow(&ip, MAX_REQUESTS_PER_IP) {
                crate::audit!(
                    warn,
                    "auth.reset",
                    "rate_limited",
                    client_ip = %ip,
                    "{}", crate::log_text!(ResetRequested)
                );
                return Err(AppError::TooManyRequests("尝试次数过多，请稍后再试".into()));
            }
            rl.record(&ip);
        }
        let svc = self.clone();
        tokio::spawn(async move {
            if let Err(e) = svc.process_reset_request(&identifier).await {
                tracing::warn!(error = %e, "{}", crate::log_text!(ResetRequestFailed));
            }
        });
        Ok(())
    }

    async fn process_reset_request(&self, identifier: &str) -> AppResult<()> {
        match self.try_send_reset_link(identifier).await? {
            Ok(user_id) => crate::audit!(
                info,
                "auth.reset",
                "link_sent",
                user_id = %user_id,
                "{}", crate::log_text!(ResetRequested)
            ),
            Err(skipped) => crate::audit!(
                info,
                "auth.reset",
                "ignored",
                reason = skipped.as_str(),
                identifier = %otp_service::mask(identifier),
                "{}", crate::log_text!(ResetRequested)
            ),
        }
        Ok(())
    }

    /// 成功返回账户 id；被静默忽略返回原因。
    async fn try_send_reset_link(&self, identifier: &str) -> AppResult<Result<String, Skipped>> {
        let Some(user) = user_service::find_for_login(&self.inner.db, identifier).await? else {
            return Ok(Err(Skipped::UnknownAccount));
        };
        if !is_usable(&user) {
            return Ok(Err(Skipped::NotActive));
        }
        Ok(self.send_reset_link(&user).await?.map(|()| user.id))
    }

    /// 给一个已启用的账户发重置链接：账户限流（静默）、需有密码与已绑定聊天。
    /// 「申请重置」与聊天里「不是我」之后的「发送重置链接」按钮共用。
    pub(super) async fn send_reset_link(&self, user: &User) -> AppResult<Result<(), Skipped>> {
        {
            let mut rl = self.inner.reset_account.lock().unwrap();
            if !rl.allow(&user.id, MAX_REQUESTS_PER_ACCOUNT) {
                return Ok(Err(Skipped::AccountRateLimited));
            }
            rl.record(&user.id);
        }
        if user_service::password_credential(&self.inner.db, &user.id)
            .await?
            .is_none()
        {
            return Ok(Err(Skipped::NoPassword));
        }
        let Some(chat_id) = self.member_chat_id(&user.id).await? else {
            return Ok(Err(Skipped::NoChat));
        };
        let (token, _) = self
            .create_reset_token(&user.id, "self", SELF_TTL_MINUTES)
            .await?;
        let text = self
            .inner
            .texts
            .reset_link(&self.reset_url(&token), SELF_TTL_MINUTES);
        self.send_direct(&chat_id, text).await;
        Ok(Ok(()))
    }

    /// `GET /auth/reset/{token}/check`：令牌仍可用则返回到期时间，不消费。
    pub async fn check_reset(&self, token: &str) -> AppResult<String> {
        let row: Option<(String,)> = sqlx::query_as(
            "SELECT expires_at FROM password_reset_tokens \
             WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? \
             AND user_id IN (SELECT id FROM users WHERE is_active = 1 AND deleted_at IS NULL)",
        )
        .bind(digest(token))
        .bind(now_rfc3339())
        .fetch_optional(&self.inner.db)
        .await?;
        row.map(|(e,)| e).ok_or_else(|| {
            crate::audit!(
                warn,
                "auth.reset",
                "invalid_link",
                "{}",
                crate::log_text!(ResetLinkInvalid)
            );
            invalid_link()
        })
    }

    /// `POST /auth/reset`：消费令牌、写入新密码、作废此前签发的全部会话、通知聊天。
    pub async fn complete_reset(&self, token: &str, new_password: &str) -> AppResult<()> {
        if new_password.len() < 8 {
            return Err(AppError::BadRequest("密码至少 8 个字符".into()));
        }
        // 先用便宜的查询挡掉无效令牌，再做昂贵的哈希（匿名请求不能被拿来烧 CPU / 内存）。
        self.check_reset(token).await?;
        let hash = password::hash(new_password)?;

        let now = now_rfc3339();
        let mut tx = self.inner.db.begin().await?;
        let claimed: Option<(String,)> = sqlx::query_as(
            "UPDATE password_reset_tokens SET used_at = ? \
             WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? \
             AND user_id IN (SELECT id FROM users WHERE is_active = 1 AND deleted_at IS NULL) \
             RETURNING user_id",
        )
        .bind(&now)
        .bind(digest(token))
        .bind(&now)
        .fetch_optional(&mut *tx)
        .await?;
        let Some((user_id,)) = claimed else {
            tx.rollback().await?;
            return Err(invalid_link());
        };
        let changed = sqlx::query(
            "UPDATE user_identities SET secret = ?, updated_at = ? WHERE user_id = ? AND provider = ?",
        )
        .bind(&hash)
        .bind(&now)
        .bind(&user_id)
        .bind(PROVIDER_PASSWORD)
        .execute(&mut *tx)
        .await?;
        if changed.rows_affected() != 1 {
            tx.rollback().await?;
            return Err(invalid_link());
        }
        sqlx::query("DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL")
            .bind(&user_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        // 旧密码签发的会话一律结束，已建立的 SSE 流同时被切断。
        session_service::end(
            &self.inner.db,
            &self.inner.env.events,
            &user_id,
            None,
            None,
            "reset",
        )
        .await?;

        crate::audit!(
            info,
            "auth.reset",
            "success",
            user_id = %user_id,
            "{}", crate::log_text!(ResetDone)
        );
        if let Some(chat_id) = self.member_chat_id(&user_id).await? {
            self.send_direct(&chat_id, self.inner.texts.reset_done())
                .await;
        }
        Ok(())
    }

    /// 管理员代发一次性链接（`POST /admin/users/{id}/reset-link` 与聊天指令 `/reset` 共用）。
    /// 链接只在这次返回里出现；若本人绑定了聊天，聊天里只收到「管理员创建了链接」的提示，不含链接。
    pub async fn issue_admin_reset(
        &self,
        user: &User,
        actor: &str,
    ) -> AppResult<AdminResetLinkResponse> {
        if !is_usable(user) {
            return Err(AppError::CodedConflict(
                "ACCOUNT_NOT_ACTIVE",
                "账户未启用（待批准、已拒绝或已删除），不能创建重置链接".into(),
            ));
        }
        if user_service::password_credential(&self.inner.db, &user.id)
            .await?
            .is_none()
        {
            return Err(AppError::CodedConflict(
                "NO_PASSWORD",
                "该账户没有本地密码（只用第三方登录），无需重置".into(),
            ));
        }
        let (token, expires_at) = self
            .create_reset_token(&user.id, "admin", ADMIN_TTL_MINUTES)
            .await?;
        let mut chat_notified = false;
        if let Some(chat_id) = self.member_chat_id(&user.id).await? {
            chat_notified = self
                .send_direct(&chat_id, self.inner.texts.reset_admin_notice())
                .await;
        }
        crate::audit!(
            info,
            "auth.reset",
            "admin_issued",
            user_id = %user.id,
            actor = %actor,
            chat_notified = chat_notified,
            "{}", crate::log_text!(ResetLinkIssued)
        );
        Ok(AdminResetLinkResponse {
            url: self.reset_url(&token),
            expires_at,
            chat_notified,
        })
    }

    fn reset_url(&self, token: &str) -> String {
        format!(
            "{}/reset/{token}",
            self.inner.env.public_base_url.trim_end_matches('/')
        )
    }

    /// 签发新令牌；该账户此前未用的令牌同时作废，并顺手清理已过期 / 已用的。
    async fn create_reset_token(
        &self,
        user_id: &str,
        issued_by: &str,
        ttl_minutes: i64,
    ) -> AppResult<(String, String)> {
        let token = hex::encode(rand::random::<[u8; 32]>());
        let now = now_rfc3339();
        let expires_at = (Utc::now() + Duration::minutes(ttl_minutes)).to_rfc3339();
        let mut tx = self.inner.db.begin().await?;
        sqlx::query(
            "DELETE FROM password_reset_tokens \
             WHERE user_id = ? OR expires_at < ? OR used_at IS NOT NULL",
        )
        .bind(user_id)
        .bind(&now)
        .execute(&mut *tx)
        .await?;
        sqlx::query(
            "INSERT INTO password_reset_tokens (token_hash, user_id, issued_by, created_at, expires_at) \
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(digest(&token))
        .bind(user_id)
        .bind(issued_by)
        .bind(&now)
        .bind(&expires_at)
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
        Ok((token, expires_at))
    }

    /// 该账户已绑定的私聊会话 id。
    pub(super) async fn member_chat_id(&self, user_id: &str) -> AppResult<Option<String>> {
        if !self.is_enabled() {
            return Ok(None);
        }
        let row: Option<(String,)> = sqlx::query_as(
            "SELECT chat_id FROM member_chat_links WHERE user_id = ? AND provider = ?",
        )
        .bind(user_id)
        .bind(self.inner.kind.as_str())
        .fetch_optional(&self.inner.db)
        .await?;
        Ok(row.map(|(c,)| c))
    }

    /// 直接发送一条文本，不进队列（链接 15 分钟就过期，排队重试没有意义）；返回是否送达。
    async fn send_direct(&self, chat: &str, text: String) -> bool {
        let Some(provider) = &self.inner.provider else {
            return false;
        };
        match provider.send(chat, &Message::text(text)).await {
            Ok(_) => true,
            Err(e) => {
                tracing::warn!(error = %e, "{}", crate::log_text!(ChatReplyFailed));
                false
            }
        }
    }
}

fn is_usable(user: &User) -> bool {
    user.is_active == 1 && user.deleted_at.is_none()
}

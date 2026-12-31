//! 配对：运维调私有端点拿到一次性配对码（属于某个应用），管理员在那个应用的聊天里发 `/pair <code>`，
//! 其提供方 id 才进入 `admin_chat_identities`。没有别的途径成为管理员。
//! 同一位管理员可以在每个应用里各配一次（每个 (应用, 发送者) 一行）；在 Telegram 里发 LINE 的码不会配对。

use chrono::{Duration, Utc};

use super::provider::Sender;
use super::text::clean_name;
use super::{ChatService, digest};
use crate::error::{AppError, AppResult};
use crate::models::chat::{ChatApp, ChatUnpairResponse, PairingResponse};
use crate::util::now_rfc3339;

/// 配对码有效期（分钟）。
pub(super) const CODE_TTL_MINUTES: i64 = 10;
/// 配对码字母表：去掉易混的 0/O/1/I，32 个字符，8 位约 40 bit。
const ALPHABET: &[u8; 32] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/// 同一发送者 10 分钟内最多试错次数。
pub(super) const MAX_FAILS_PER_SENDER: usize = 5;
/// 全部发送者合计 10 分钟内最多试错次数（防用大量账号分散猜码）。
pub(super) const MAX_FAILS_GLOBAL: usize = 20;

/// 已配对的管理员。
#[derive(Debug, Clone, sqlx::FromRow)]
pub(super) struct Identity {
    pub id: String,
    pub app: ChatApp,
    pub sender_id: String,
    pub chat_id: String,
    pub label: String,
    pub paired_at: String,
}

/// 生成 `len` 位随机码（配对码 8 位；破坏性操作的确认码 6 位）。
pub(super) fn new_code(len: usize) -> String {
    (0..len)
        .map(|_| ALPHABET[(rand::random::<u8>() & 31) as usize] as char)
        .collect()
}

/// 用户输入的配对码规整：去空白与连字符、转大写。
pub(super) fn normalize(code: &str) -> String {
    code.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_uppercase()
}

impl ChatService {
    /// 已启用应用里的全部已配对管理员（扇出的收件人）。关掉的应用里的配对留在库里，但不在这里。
    pub(super) async fn identities(&self) -> AppResult<Vec<Identity>> {
        let all: Vec<Identity> = sqlx::query_as(
            "SELECT id, provider AS app, sender_id, chat_id, label, paired_at \
             FROM admin_chat_identities ORDER BY paired_at, id",
        )
        .fetch_all(&self.inner.db)
        .await?;
        Ok(all
            .into_iter()
            .filter(|i| self.app_enabled(i.app))
            .collect())
    }

    /// 授权检查：每条更新都现查表，取消配对立即生效。身份属于某个应用：Telegram 里的管理员在 LINE 里是陌生人。
    pub(super) async fn identity_for(
        &self,
        app: ChatApp,
        sender_id: &str,
    ) -> AppResult<Option<Identity>> {
        Ok(sqlx::query_as::<_, Identity>(
            "SELECT id, provider AS app, sender_id, chat_id, label, paired_at \
             FROM admin_chat_identities WHERE provider = ? AND sender_id = ?",
        )
        .bind(app)
        .bind(sender_id)
        .fetch_optional(&self.inner.db)
        .await?)
    }

    /// `POST /admin/chat/pairing`：为某个应用签发一次性配对码（只存哈希）。
    pub async fn create_pairing_code(&self, app: ChatApp) -> AppResult<PairingResponse> {
        let Some(rt) = self.rt(app) else {
            return Err(AppError::Conflict(format!(
                "聊天应用 {} 未启用（没有配置它的密钥）",
                app.as_str()
            )));
        };
        let code = new_code(8);
        let now = now_rfc3339();
        let expires_at = (Utc::now() + Duration::minutes(CODE_TTL_MINUTES)).to_rfc3339();
        sqlx::query("DELETE FROM chat_pairing_codes WHERE expires_at < ? OR used_at IS NOT NULL")
            .bind(&now)
            .execute(&self.inner.db)
            .await?;
        sqlx::query("INSERT INTO chat_pairing_codes (code_hash, app, expires_at) VALUES (?, ?, ?)")
            .bind(digest(&code))
            .bind(app)
            .bind(&expires_at)
            .execute(&self.inner.db)
            .await?;
        crate::audit!(
            info,
            "chat.pair",
            "code_issued",
            provider = app.as_str(),
            expires_at = %expires_at,
            "{}", crate::log_text!(ChatPairCodeIssued)
        );
        // 链接是锦上添花：查不到机器人资料也照样签发配对码（管理员手动发 `/pair <code>` 就行）。
        let agent = self.agent(app).await;
        let link = rt.provider.pairing_link(&code).await.ok().flatten();
        Ok(PairingResponse {
            app,
            code,
            expires_at,
            bot_username: agent.as_ref().map(|a| a.username.clone()),
            friend_link: agent.and_then(|a| a.friend_link),
            link,
        })
    }

    /// 处理 `/pair <code>`：成功返回新身份；码错 / 过期 / 已用 / 是给别的应用的 / 被限流都返回 `None`，
    /// 调用方对陌生人一律保持沉默，不暴露机器人存在。
    pub(super) async fn redeem_pairing(
        &self,
        app: ChatApp,
        from: &Sender,
        code: &str,
    ) -> AppResult<Option<Identity>> {
        let sender_key = format!("{}:{}", app.as_str(), from.id);
        {
            let mut rl = self.inner.pair_failures.lock().unwrap();
            if !rl.allow(&sender_key, MAX_FAILS_PER_SENDER) || !rl.allow("*", MAX_FAILS_GLOBAL) {
                return Ok(None);
            }
        }

        let now = now_rfc3339();
        let mut tx = self.inner.db.begin().await?;
        let used = sqlx::query(
            "UPDATE chat_pairing_codes SET used_at = ? \
             WHERE code_hash = ? AND app = ? AND used_at IS NULL AND expires_at > ?",
        )
        .bind(&now)
        .bind(digest(&normalize(code)))
        .bind(app)
        .bind(&now)
        .execute(&mut *tx)
        .await?;
        if used.rows_affected() != 1 {
            tx.rollback().await?;
            let mut rl = self.inner.pair_failures.lock().unwrap();
            rl.record(&sender_key);
            rl.record("*");
            return Ok(None);
        }

        let label = match clean_name(&from.label) {
            l if l.is_empty() => from.id.clone(),
            l => l,
        };
        let identity = Identity {
            id: uuid::Uuid::new_v4().to_string(),
            app,
            sender_id: from.id.clone(),
            chat_id: from.chat.clone(),
            label,
            paired_at: now,
        };
        sqlx::query(
            "INSERT INTO admin_chat_identities (id, provider, sender_id, chat_id, label, paired_at) \
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(&identity.id)
        .bind(app)
        .bind(&identity.sender_id)
        .bind(&identity.chat_id)
        .bind(&identity.label)
        .bind(&identity.paired_at)
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;

        crate::audit!(
            info,
            "chat.pair",
            "paired",
            provider = app.as_str(),
            sender_id = %identity.sender_id,
            "{}", crate::log_text!(ChatPaired)
        );
        Ok(Some(identity))
    }

    /// `DELETE /admin/chat/admins/{id}`：取消配对。授权每次现查表，所以立即生效；
    /// 该管理员尚未使用的按钮令牌与待发消息随外键级联删除。
    pub async fn unpair(&self, id: &str) -> AppResult<ChatUnpairResponse> {
        let removed: Option<(String, String, ChatApp)> = sqlx::query_as(
            "DELETE FROM admin_chat_identities WHERE id = ? RETURNING label, sender_id, provider",
        )
        .bind(id)
        .fetch_optional(&self.inner.db)
        .await?;
        let Some((label, sender_id, app)) = removed else {
            return Err(AppError::NotFound);
        };
        // 告警在库读不到时用缓存的名单：取消配对的人也要从里面拿掉。
        self.forget_alert_recipient(id);
        crate::audit!(
            info,
            "chat.unpair",
            "success",
            provider = app.as_str(),
            sender_id = %sender_id,
            "{}", crate::log_text!(ChatUnpaired)
        );
        Ok(ChatUnpairResponse {
            id: id.to_string(),
            app,
            label,
        })
    }
}

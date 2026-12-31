//! 服务端会话与已知设备（R-094）。
//!
//! - 每次登录开一条会话，JWT 带会话 id（`sid`）；会话被登出 / 撤销 / 过期后，下一次请求即 401
//!   （SSE 流另有 `ChangeEvent::SessionEnded` 立即断开）；
//! - 设备由长期 HttpOnly Cookie 里的随机设备令牌识别，库里只存哈希，且按账户记录，
//!   不做任何指纹；清除 Cookie 就是一台新设备；
//! - 账户隔离：所有读写都带 `user_id`，账户只能看到、撤销自己的会话。

use std::net::IpAddr;

use chrono::{Duration, Utc};
use sqlx::FromRow;

use crate::auth::jwt;
use crate::chat::digest;
use crate::config::Config;
use crate::db::Db;
use crate::error::AppResult;
use crate::events::ChangeNotifier;
use crate::models::session::SessionItem;
use crate::util::now_rfc3339;

/// 设备令牌 Cookie 的名字。
pub const DEVICE_COOKIE: &str = "device_token";
/// 设备令牌 Cookie 的有效期（秒）：约 400 天，浏览器允许的上限。
pub const DEVICE_COOKIE_MAX_AGE: i64 = 400 * 24 * 3600;
/// 「刚刚登录 / 重新验证过」的时间窗口（分钟）：敏感操作（没有聊天可批准时解除登录方式）要求在窗口内。
const RECENT_AUTH_MINUTES: i64 = 10;
/// 「新登录」标记最长保留的天数；用户看过设备页（`mark_seen`）或在聊天里点「是我」就更早清除。
const NEW_FLAG_DAYS: i64 = 7;
/// `last_seen_at` 至多每隔这么多秒写一次，避免每个请求都写库。
const TOUCH_INTERVAL_SECS: i64 = 60;

/// 从请求里得出的设备描述。
#[derive(Debug, Clone)]
pub struct DeviceInfo {
    pub label: String,
    pub kind: &'static str,
    pub ip: String,
}

impl DeviceInfo {
    pub fn new(user_agent: Option<&str>, ip: Option<IpAddr>) -> Self {
        let (label, kind) = describe_user_agent(user_agent.unwrap_or(""));
        Self {
            label,
            kind,
            ip: ip.map_or_else(|| "unknown".into(), |i| i.to_string()),
        }
    }
}

/// 由 User-Agent 得出「浏览器 on 系统」标签与设备类型。只做粗识别，不求精确。
fn describe_user_agent(ua: &str) -> (String, &'static str) {
    let os = if ua.contains("iPhone") || ua.contains("iPod") || ua.contains("iPad") {
        "iOS"
    } else if ua.contains("Android") {
        "Android"
    } else if ua.contains("Windows") {
        "Windows"
    } else if ua.contains("CrOS") {
        "ChromeOS"
    } else if ua.contains("Macintosh") || ua.contains("Mac OS X") {
        "macOS"
    } else if ua.contains("Linux") || ua.contains("X11") {
        "Linux"
    } else {
        ""
    };
    // 顺序有讲究：Edge / Opera / Chrome iOS 的 UA 里也带 Chrome 或 Safari 字样。
    let browser = if ua.contains("Edg/") || ua.contains("EdgA/") || ua.contains("EdgiOS/") {
        "Edge"
    } else if ua.contains("OPR/") || ua.contains("Opera") {
        "Opera"
    } else if ua.contains("Firefox/") || ua.contains("FxiOS/") {
        "Firefox"
    } else if ua.contains("Chrome/") || ua.contains("CriOS/") {
        "Chrome"
    } else if ua.contains("Safari/") {
        "Safari"
    } else {
        ""
    };
    let label = match (browser, os) {
        ("", "") => "Unknown device".to_string(),
        ("", os) => format!("Unknown browser on {os}"),
        (browser, "") => browser.to_string(),
        (browser, os) => format!("{browser} on {os}"),
    };
    let kind = if ua.contains("iPhone")
        || ua.contains("iPod")
        || (ua.contains("Android") && ua.contains("Mobile"))
    {
        "phone"
    } else if ua.contains("iPad") || ua.contains("Android") {
        "tablet"
    } else {
        "computer"
    };
    (label, kind)
}

/// 新会话的描述。
pub struct NewSession<'a> {
    pub user_id: &'a str,
    pub device_hash: &'a str,
    pub device: &'a DeviceInfo,
    pub auth_method: &'a str,
    /// 来自此前没见过的设备（用于「新登录」标记）。
    pub new_device: bool,
}

/// 已开通的会话与它的登录令牌。
pub struct Started {
    pub id: String,
    pub token: String,
    pub expires_at: String,
}

/// 开一条 active 会话并签发带 `sid` 的 JWT。
pub async fn start(db: &Db, cfg: &Config, s: &NewSession<'_>) -> AppResult<Started> {
    let id = uuid::Uuid::new_v4().to_string();
    let (token, expires_at) =
        jwt::issue(&cfg.jwt_secret, s.user_id, &id, cfg.jwt_expires_in_hours)?;
    insert(db, &id, "active", s, &expires_at, None).await?;
    cleanup(db).await?;
    Ok(Started {
        id,
        token,
        expires_at,
    })
}

/// 开一条等待聊天批准的会话：`deadline` 前没批准就作废；`approval_hash` 是轮询凭证的哈希。
pub async fn start_pending(
    db: &Db,
    s: &NewSession<'_>,
    approval_hash: &str,
    deadline: &str,
) -> AppResult<String> {
    let id = uuid::Uuid::new_v4().to_string();
    insert(db, &id, "pending", s, deadline, Some(approval_hash)).await?;
    cleanup(db).await?;
    Ok(id)
}

/// 领取已批准的会话：签发带 `sid` 的 JWT，会话改用 JWT 的过期时间，轮询凭证随即作废（只能领一次）。
/// 已被领过或会话已不是 active 返回 `None`。
pub async fn claim_approved(
    db: &Db,
    cfg: &Config,
    request_id: &str,
    session_id: &str,
    user_id: &str,
) -> AppResult<Option<Started>> {
    let (token, expires_at) = jwt::issue(
        &cfg.jwt_secret,
        user_id,
        session_id,
        cfg.jwt_expires_in_hours,
    )?;
    let claimed = sqlx::query(
        "UPDATE sessions SET approval_hash = NULL, expires_at = ?, last_seen_at = ?, reauth_at = ? \
         WHERE id = ? AND user_id = ? AND status = 'active' AND approval_hash = ?",
    )
    .bind(&expires_at)
    .bind(now_rfc3339())
    .bind(now_rfc3339())
    .bind(session_id)
    .bind(user_id)
    .bind(digest(request_id))
    .execute(db)
    .await?;
    Ok((claimed.rows_affected() == 1).then(|| Started {
        id: session_id.to_string(),
        token,
        expires_at,
    }))
}

async fn insert(
    db: &Db,
    id: &str,
    status: &str,
    s: &NewSession<'_>,
    expires_at: &str,
    approval_hash: Option<&str>,
) -> AppResult<()> {
    let now = now_rfc3339();
    sqlx::query(
        "INSERT INTO sessions (id, user_id, status, device_hash, device_label, device_kind, ip, \
         auth_method, new_device, created_at, last_seen_at, expires_at, approval_hash) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id)
    .bind(s.user_id)
    .bind(status)
    .bind(s.device_hash)
    .bind(&s.device.label)
    .bind(s.device.kind)
    .bind(&s.device.ip)
    .bind(s.auth_method)
    .bind(s.new_device)
    .bind(&now)
    .bind(&now)
    .bind(expires_at)
    .bind(approval_hash)
    .execute(db)
    .await?;
    Ok(())
}

/// 清掉早已结束 / 过期的会话与久未使用的设备（顺带在登录时做，不需要后台任务）。
async fn cleanup(db: &Db) -> AppResult<()> {
    let now = Utc::now();
    sqlx::query(
        "DELETE FROM sessions WHERE expires_at < ? OR (ended_at IS NOT NULL AND ended_at < ?)",
    )
    .bind((now - Duration::days(1)).to_rfc3339())
    .bind((now - Duration::days(7)).to_rfc3339())
    .execute(db)
    .await?;
    sqlx::query("DELETE FROM user_devices WHERE last_seen_at < ?")
        .bind((now - Duration::seconds(DEVICE_COOKIE_MAX_AGE)).to_rfc3339())
        .execute(db)
        .await?;
    Ok(())
}

/// 会话仍有效（active、未过期、账户仍启用）则返回 `(用户名, last_seen_at)`。
pub async fn find_live(
    db: &Db,
    session_id: &str,
    user_id: &str,
) -> AppResult<Option<(String, String)>> {
    Ok(sqlx::query_as(
        "SELECT u.username, s.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id \
         WHERE s.id = ? AND s.user_id = ? AND s.status = 'active' AND s.expires_at > ? \
         AND u.is_active = 1",
    )
    .bind(session_id)
    .bind(user_id)
    .bind(now_rfc3339())
    .fetch_optional(db)
    .await?)
}

/// 鉴权用：会话有效则返回用户名，并（节流地）刷新 `last_seen_at`。
pub async fn authenticate(db: &Db, session_id: &str, user_id: &str) -> AppResult<Option<String>> {
    let Some((username, last_seen)) = find_live(db, session_id, user_id).await? else {
        return Ok(None);
    };
    let stale_before = (Utc::now() - Duration::seconds(TOUCH_INTERVAL_SECS)).to_rfc3339();
    if last_seen < stale_before {
        sqlx::query("UPDATE sessions SET last_seen_at = ? WHERE id = ? AND user_id = ?")
            .bind(now_rfc3339())
            .bind(session_id)
            .bind(user_id)
            .execute(db)
            .await?;
    }
    Ok(Some(username))
}

#[derive(FromRow)]
struct Row {
    id: String,
    device_label: String,
    device_kind: String,
    ip: String,
    auth_method: String,
    created_at: String,
    last_seen_at: String,
    new_device: i64,
    acknowledged_at: Option<String>,
}

/// 本账户当前有效的会话，最近活跃的在前。
pub async fn list(db: &Db, user_id: &str, current: &str) -> AppResult<Vec<SessionItem>> {
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT id, device_label, device_kind, ip, auth_method, created_at, last_seen_at, \
         new_device, acknowledged_at FROM sessions \
         WHERE user_id = ? AND status = 'active' AND approval_hash IS NULL AND expires_at > ? \
         ORDER BY last_seen_at DESC",
    )
    .bind(user_id)
    .bind(now_rfc3339())
    .fetch_all(db)
    .await?;
    let new_since = (Utc::now() - Duration::days(NEW_FLAG_DAYS)).to_rfc3339();
    Ok(rows
        .into_iter()
        .map(|r| SessionItem {
            is_current: r.id == current,
            is_new: r.id != current
                && r.new_device == 1
                && r.acknowledged_at.is_none()
                && r.created_at > new_since,
            id: r.id,
            device_label: r.device_label,
            device_kind: r.device_kind,
            ip: r.ip,
            auth_method: r.auth_method,
            created_at: r.created_at,
            last_seen_at: r.last_seen_at,
        })
        .collect())
}

/// 本会话是不是刚刚登录、或刚刚重新验证过（`RECENT_AUTH_MINUTES` 分钟内）？
pub async fn recently_authenticated(db: &Db, user_id: &str, session_id: &str) -> AppResult<bool> {
    let row: Option<(String, Option<String>)> = sqlx::query_as(
        "SELECT created_at, reauth_at FROM sessions \
         WHERE id = ? AND user_id = ? AND status = 'active'",
    )
    .bind(session_id)
    .bind(user_id)
    .fetch_optional(db)
    .await?;
    let cutoff = (Utc::now() - Duration::minutes(RECENT_AUTH_MINUTES)).to_rfc3339();
    Ok(row.is_some_and(|(created, reauth)| created > cutoff || reauth.is_some_and(|r| r > cutoff)))
}

/// 本会话开始的时刻（RFC 3339）。
pub async fn started_at(db: &Db, user_id: &str, session_id: &str) -> AppResult<String> {
    Ok(
        sqlx::query_scalar("SELECT created_at FROM sessions WHERE id = ? AND user_id = ?")
            .bind(session_id)
            .bind(user_id)
            .fetch_one(db)
            .await?,
    )
}

/// 记下本会话刚刚用现有登录方式重新验证过身份。
pub async fn mark_reauthenticated(db: &Db, user_id: &str, session_id: &str) -> AppResult<()> {
    sqlx::query("UPDATE sessions SET reauth_at = ? WHERE id = ? AND user_id = ?")
        .bind(now_rfc3339())
        .bind(session_id)
        .bind(user_id)
        .execute(db)
        .await?;
    Ok(())
}

/// 用户已看过设备页：除当前会话外，所有「新登录」标记就此清除（不再提示「不是你？」）。
/// 当前会话不清：持有一个新会话的人不能靠自己打开设备页来抹掉别人对它的提示。
pub async fn mark_seen(db: &Db, user_id: &str, current: &str) -> AppResult<()> {
    sqlx::query(
        "UPDATE sessions SET acknowledged_at = ? \
         WHERE user_id = ? AND id != ? AND status = 'active' AND new_device = 1 \
         AND acknowledged_at IS NULL",
    )
    .bind(now_rfc3339())
    .bind(user_id)
    .bind(current)
    .execute(db)
    .await?;
    Ok(())
}

/// 结束本账户的会话（含等待批准的），并让它们上面的 SSE 流断开；返回被结束的会话 id。
///
/// `only` 只结束这一条；`except` 保留这一条（「登出其它设备」）；都不给就是全部。
/// `reason`：`signed_out` | `revoked` | `denied` | `declined` | `reset`。
pub async fn end(
    db: &Db,
    events: &ChangeNotifier,
    user_id: &str,
    only: Option<&str>,
    except: Option<&str>,
    reason: &str,
) -> AppResult<Vec<String>> {
    let ended: Vec<(String,)> = sqlx::query_as(
        "UPDATE sessions SET status = 'ended', end_reason = ?, ended_at = ? \
         WHERE user_id = ? AND status IN ('active', 'pending') \
         AND (? IS NULL OR id = ?) AND (? IS NULL OR id != ?) RETURNING id",
    )
    .bind(reason)
    .bind(now_rfc3339())
    .bind(user_id)
    .bind(only)
    .bind(only)
    .bind(except)
    .bind(except)
    .fetch_all(db)
    .await?;
    let ids: Vec<String> = ended.into_iter().map(|(id,)| id).collect();
    for id in &ids {
        sqlx::query("DELETE FROM session_chat_tokens WHERE session_id = ?")
            .bind(id)
            .execute(db)
            .await?;
        events.notify_session_ended(id);
    }
    Ok(ids)
}

/// 这台设备（设备令牌哈希）此前登录过该账户吗？是则顺手刷新 `last_seen_at`。
pub async fn device_known(db: &Db, user_id: &str, device_hash: &str) -> AppResult<bool> {
    let touched = sqlx::query(
        "UPDATE user_devices SET last_seen_at = ? WHERE user_id = ? AND token_hash = ?",
    )
    .bind(now_rfc3339())
    .bind(user_id)
    .bind(device_hash)
    .execute(db)
    .await?;
    Ok(touched.rows_affected() > 0)
}

/// 记住这台设备（已记住则只刷新时间）。
pub async fn remember_device(db: &Db, user_id: &str, device_hash: &str) -> AppResult<()> {
    let now = now_rfc3339();
    sqlx::query(
        "INSERT INTO user_devices (user_id, token_hash, created_at, last_seen_at) \
         VALUES (?, ?, ?, ?) ON CONFLICT (user_id, token_hash) DO UPDATE SET last_seen_at = ?",
    )
    .bind(user_id)
    .bind(device_hash)
    .bind(&now)
    .bind(&now)
    .bind(&now)
    .execute(db)
    .await?;
    Ok(())
}

/// 忘掉这台设备：下次从它登录又是一台新设备（用户在聊天里点「不是我」时用）。
pub async fn forget_device(db: &Db, user_id: &str, device_hash: &str) -> AppResult<()> {
    sqlx::query("DELETE FROM user_devices WHERE user_id = ? AND token_hash = ?")
        .bind(user_id)
        .bind(device_hash)
        .execute(db)
        .await?;
    Ok(())
}

/// 生成一个新的设备令牌，返回 (明文, 哈希)。
pub fn new_device_token() -> (String, String) {
    let token = hex::encode(rand::random::<[u8; 32]>());
    let hash = digest(&token);
    (token, hash)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_agent_is_described_as_browser_on_os() {
        let cases = [
            (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15",
                "Safari on macOS",
                "computer",
            ),
            (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0",
                "Edge on Windows",
                "computer",
            ),
            (
                "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1",
                "Chrome on iOS",
                "phone",
            ),
            (
                "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
                "Firefox on Linux",
                "computer",
            ),
            ("curl/8.4.0", "Unknown device", "computer"),
            ("", "Unknown device", "computer"),
        ];
        for (ua, label, kind) in cases {
            assert_eq!(describe_user_agent(ua), (label.to_string(), kind), "{ua}");
        }
    }
}

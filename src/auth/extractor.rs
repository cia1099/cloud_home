//! `AuthUser` extractor：Cookie `auth_token` 优先，回退 `Authorization: Bearer`。

use axum::extract::FromRequestParts;
use axum::http::header::{AUTHORIZATION, COOKIE};
use axum::http::request::Parts;

use crate::auth::jwt;
use crate::error::AppError;
use crate::state::AppState;

/// 已认证用户，携带用户 id。
///
/// 用户名只在下方提取时写入当前请求 span（`span.record`），
/// 让本次请求的所有日志行自动带上可读用户名，不随结构体传递。
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: String,
}

/// 校验签名之后必须再查一次库：token 有效不代表账户仍然可用。
/// 账户被停用（管理端删除）后，其旧 token 在过期前仍能通过签名校验，
/// 若不查库，被删用户可继续操作、甚至把自己的文件从回收站里还原出来。
/// 顺带取回当前用户名，让改名立刻反映到日志里。
///
/// 重置密码后，签发时间不晚于 `tokens_valid_after`（Unix 秒）的令牌一律作废：
/// JWT 无状态，这是不引入会话表（R-094）时能做到的最接近「登出所有设备」的办法。
async fn active_user(state: &AppState, user_id: &str, issued_at: i64) -> Result<String, AppError> {
    let row: Option<(String, i64, i64)> =
        sqlx::query_as("SELECT username, is_active, tokens_valid_after FROM users WHERE id = ?")
            .bind(user_id)
            .fetch_optional(&state.db)
            .await?;

    match row {
        Some((username, 1, valid_after)) if issued_at > valid_after => Ok(username),
        Some((_, 1, _)) => {
            crate::audit!(
                warn,
                "auth.token_rejected",
                "failure",
                reason = "token_revoked",
                user_id = %user_id,
                "{}", crate::log_text!(AuthTokenRevoked)
            );
            Err(AppError::Unauthorized)
        }
        _ => {
            crate::audit!(
                warn,
                "auth.token_rejected",
                "failure",
                reason = "user_inactive",
                user_id = %user_id,
                "{}", crate::log_text!(AuthTokenInactive)
            );
            Err(AppError::Unauthorized)
        }
    }
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = match extract_token(parts) {
            Some(t) => t,
            None => {
                crate::audit!(
                    warn,
                    "auth.token_rejected",
                    "failure",
                    reason = "token_missing",
                    "{}",
                    crate::log_text!(AuthTokenMissing)
                );
                return Err(AppError::Unauthorized);
            }
        };
        let claims = jwt::verify(&state.config.jwt_secret, &token)?;
        let username = active_user(state, &claims.sub, claims.iat).await?;

        // 回填当前请求 span 的 user_id / username，使本次请求的所有日志行
        // （含 error.rs 中无上下文的那条）都带上可读身份。
        let span = tracing::Span::current();
        span.record("user_id", claims.sub.as_str());
        span.record("username", username.as_str());

        Ok(AuthUser {
            user_id: claims.sub,
        })
    }
}

/// 从请求中取出 JWT：先找 Cookie `auth_token`，再找 `Authorization: Bearer`。
fn extract_token(parts: &Parts) -> Option<String> {
    if let Some(cookie_header) = parts.headers.get(COOKIE).and_then(|v| v.to_str().ok())
        && let Some(token) = parse_cookie(cookie_header, "auth_token")
    {
        return Some(token);
    }

    parts
        .headers
        .get(AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(|s| s.trim().to_string())
}

/// 从 Cookie 头中解析指定名称的值。
fn parse_cookie(header: &str, name: &str) -> Option<String> {
    header.split(';').find_map(|pair| {
        let mut parts = pair.trim().splitn(2, '=');
        let key = parts.next()?.trim();
        let value = parts.next()?.trim();
        (key == name).then(|| value.to_string())
    })
}

//! `AuthUser` extractor：Cookie `auth_token` 优先，回退 `Authorization: Bearer`。

use axum::extract::FromRequestParts;
use axum::http::HeaderMap;
use axum::http::header::{AUTHORIZATION, COOKIE};
use axum::http::request::Parts;

use crate::auth::jwt;
use crate::error::AppError;
use crate::services::session_service;
use crate::state::AppState;

/// 已认证用户，携带用户 id 与所属会话 id。
///
/// 用户名只在下方提取时写入当前请求 span（`span.record`），
/// 让本次请求的所有日志行自动带上可读用户名，不随结构体传递。
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: String,
    pub session_id: String,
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
        // 签名有效不代表仍可用：会话可能已被登出 / 撤销 / 过期，账户也可能已被停用
        // （被删用户的旧 token 在过期前仍能通过签名校验，不查库就能继续操作、甚至还原回收站）。
        // 顺带取回当前用户名，让改名立刻反映到日志里。
        let Some(username) =
            session_service::authenticate(&state.db, &claims.sid, &claims.sub).await?
        else {
            crate::audit!(
                warn,
                "auth.token_rejected",
                "failure",
                reason = "session_ended",
                user_id = %claims.sub,
                "{}", crate::log_text!(AuthSessionEnded)
            );
            return Err(AppError::Unauthorized);
        };

        // 回填当前请求 span 的 user_id / username，使本次请求的所有日志行
        // （含 error.rs 中无上下文的那条）都带上可读身份。
        let span = tracing::Span::current();
        span.record("user_id", claims.sub.as_str());
        span.record("username", username.as_str());

        Ok(AuthUser {
            user_id: claims.sub,
            session_id: claims.sid,
        })
    }
}

/// 从请求中取出 JWT：先找 Cookie `auth_token`，再找 `Authorization: Bearer`。
fn extract_token(parts: &Parts) -> Option<String> {
    if let Some(token) = cookie_value(&parts.headers, "auth_token") {
        return Some(token);
    }

    parts
        .headers
        .get(AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(|s| s.trim().to_string())
}

/// 从请求头的 Cookie 里取指定名称的值。
pub fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    let header = headers.get(COOKIE).and_then(|v| v.to_str().ok())?;
    header.split(';').find_map(|pair| {
        let mut parts = pair.trim().splitn(2, '=');
        let key = parts.next()?.trim();
        let value = parts.next()?.trim();
        (key == name).then(|| value.to_string())
    })
}

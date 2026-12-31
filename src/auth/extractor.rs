//! `AuthUser` extractor：Cookie `auth_token` 优先，回退 `Authorization: Bearer`。
//!
//! 请求可带 [`ACCOUNT_ID_HEADER`] 说明「我以为自己是哪个账户」：同一浏览器的标签页共用 Cookie，
//! 别的标签页换了账户后，旧页面发出的请求靠它拦下（`409 ACCOUNT_CHANGED`）。

use axum::body::Body;
use axum::extract::{FromRequest, FromRequestParts, Request};
use axum::http::header::{AUTHORIZATION, COOKIE};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderName};
use axum::response::{IntoResponse, Response};
use futures_lite::StreamExt;

use crate::auth::jwt;
use crate::error::AppError;
use crate::services::session_service;
use crate::state::AppState;

/// 客户端声明自己所属账户 id 的可选请求头。
pub const ACCOUNT_ID_HEADER: HeaderName = HeaderName::from_static("x-account-id");

/// 上面的请求头与当前会话的账户不一致时的错误码。
const ACCOUNT_CHANGED: &str = "ACCOUNT_CHANGED";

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

        // 可以不带（`<img>` / `<video>` / EventSource 带不了）；带了就每一个值都必须正好是本账户 id，
        // 读不懂的值同样算不一致。日志不记请求头里的值：它未经任何校验。
        if parts
            .headers
            .get_all(ACCOUNT_ID_HEADER)
            .iter()
            .any(|v| v.as_bytes() != claims.sub.as_bytes())
        {
            crate::audit!(
                warn,
                "auth.account_mismatch",
                "failure",
                reason = "account_changed",
                user_id = %claims.sub,
                "{}", crate::log_text!(AuthAccountChanged)
            );
            return Err(AppError::CodedConflict(
                ACCOUNT_CHANGED,
                "当前登录的账户已经改变".into(),
            ));
        }

        Ok(AuthUser {
            user_id: claims.sub,
            session_id: claims.sid,
        })
    }
}

/// 请求体可能很大的端点用（上传、覆盖保存）：先认证，通过后才按 `B` 提取请求体。
///
/// 账户不符（[`ACCOUNT_CHANGED`]）时调用方是已登录的：把请求体读完丢掉再答复，否则连接被断，
/// 客户端读不到这个 409。其他认证失败照旧立即答复（不替匿名调用方读请求体）。
pub struct AuthBody<B>(pub AuthUser, pub B);

impl<B> FromRequest<AppState> for AuthBody<B>
where
    B: FromRequest<AppState>,
{
    type Rejection = Response;

    async fn from_request(req: Request, state: &AppState) -> Result<Self, Self::Rejection> {
        let (mut parts, body) = req.into_parts();
        match AuthUser::from_request_parts(&mut parts, state).await {
            Ok(user) => {
                let body = B::from_request(Request::from_parts(parts, body), state)
                    .await
                    .map_err(IntoResponse::into_response)?;
                Ok(Self(user, body))
            }
            Err(e) => {
                if matches!(e, AppError::CodedConflict(ACCOUNT_CHANGED, _)) {
                    discard(body).await;
                }
                Err(e.into_response())
            }
        }
    }
}

/// 读完并丢弃请求体（仍受请求体大小上限约束）。
pub(crate) async fn discard(body: Body) {
    let mut chunks = body.into_data_stream();
    while let Some(Ok(_)) = chunks.next().await {}
}

/// 从请求中取出 JWT：先找 Cookie `auth_token`，再找 `Authorization: Bearer`。
pub(crate) fn extract_token(parts: &Parts) -> Option<String> {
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

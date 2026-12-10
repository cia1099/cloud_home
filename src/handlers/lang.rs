//! 请求语言：`Accept-Language` 头 → [`Lang`]（R-104 d）。
//!
//! 服务端没有「用户界面语言」设置：界面语言只存在浏览器里，所以 UI 在请求上带 `Accept-Language`
//! 说明它当前用哪种语言；没有这个头（或不认识）就是英文。

use std::convert::Infallible;

use axum::extract::FromRequestParts;
use axum::http::header::ACCEPT_LANGUAGE;
use axum::http::request::Parts;

use crate::places::Lang;

impl<S: Send + Sync> FromRequestParts<S> for Lang {
    type Rejection = Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        Ok(parts
            .headers
            .get(ACCEPT_LANGUAGE)
            .and_then(|v| v.to_str().ok())
            .map(Lang::from_accept_language)
            .unwrap_or_default())
    }
}

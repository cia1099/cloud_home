//! 本机地址端点：让已批准的成员知道「在家里怎么连到这台盒子」。

use axum::extract::State;

use crate::auth::AuthUser;
use crate::error::{AppResult, ErrorResponse};
use crate::models::system::AddressResponse;
use crate::openapi::ApiResponse;
use crate::services::address_service;
use crate::state::AppState;

/// GET /system/address  这台盒子在家庭网络里的地址（任意已登录成员可见）。
///
/// 只返回本机的主机名、`.local` 名和私网 IPv4；不会返回 `PUBLIC_BASE_URL` 或任何公网域名。
/// 不涉及任何账户数据，因此无需按所有者过滤；未登录或待批准的调用者拿不到会话，被 401 拒绝。
#[utoipa::path(
    get,
    path = "/system/address",
    tag = "system",
    responses(
        (status = 200, description = "本机在家庭网络里的地址", body = ApiResponse<AddressResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn address(
    State(state): State<AppState>,
    _user: AuthUser,
) -> AppResult<ApiResponse<AddressResponse>> {
    Ok(ApiResponse::new(address_service::local_addresses(
        state.config.server_port,
    )))
}

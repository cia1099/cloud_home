//! Google 登录端点（经 Firebase）：能力报告、Web SDK 公开配置、ID token 登录 / 绑定。
//!
//! 网页端用 Firebase Web SDK 登录后，把 ID token 交给这里；服务端离线验签
//! （见 `auth::firebase`）。未配置 Firebase 时，除 `GET /auth/providers`（报告 `off`）外
//! 一律 404。公钥取不到时 `providers` 报告 `unavailable`，登录 / 绑定回 503；
//! 密码登录等其他功能不受影响。

use axum::extract::State;
use axum::http::StatusCode;
use axum::http::request::Parts;
use axum::Json;
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::auth::AuthUser;
use crate::auth::firebase::{PROVIDER, Status};
use crate::error::{ApiJson, AppResult, ErrorResponse};
use crate::handlers::auth::sign_in;
use crate::models::user::{AuthResponse, RegisterPendingResponse, UserResponse};
use crate::openapi::ApiResponse;
use crate::services::oauth_service::{self, CODE_EMAIL_UNVERIFIED_LINK, LinkProof, LoginOutcome, OAuthLogin};
use crate::services::user_service::{self, RegisterSource};
use crate::state::AppState;

/// `GET /auth/providers` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct ProvidersResponse {
    /// `off`：未配置，隐藏按钮；`available`：可登录；`unavailable`：已配置但 Google 公钥暂时取不到，
    /// 按钮显示「暂时不可用」或隐藏。
    pub status: &'static str,
    /// 可用的 provider（目前只有 `google`）；仅 `available` 时非空。
    pub providers: Vec<&'static str>,
}

/// `GET /auth/firebase/config` 响应体：Firebase Web SDK 的公开配置（都不是密钥）。
#[derive(Debug, Serialize, ToSchema)]
pub struct FirebaseWebConfig {
    pub project_id: String,
    pub api_key: String,
    pub auth_domain: String,
    pub app_id: String,
}

/// ID token 登录 / 绑定请求体。
#[derive(Debug, Deserialize, ToSchema)]
pub struct IdTokenDto {
    /// Firebase Web SDK 登录成功后取得的 ID token（`user.getIdToken()`）。
    pub id_token: String,
}

/// `POST /auth/firebase/link-confirm` 请求体。
#[derive(Debug, Deserialize, ToSchema)]
pub struct LinkConfirmDto {
    /// 登录时 409 `OAUTH_EMAIL_UNVERIFIED_LINK` 响应里的 `link_token`。
    pub link_token: String,
    /// 那个已有账户的密码。
    pub password: String,
}

/// 409 `OAUTH_EMAIL_UNVERIFIED_LINK` 的响应体：沿用 `{error:{code,message}}` 信封，多带并入凭证。
#[derive(Debug, Serialize, ToSchema)]
pub struct LinkRequiredResponse {
    pub error: LinkRequiredDetail,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct LinkRequiredDetail {
    /// 恒为 `OAUTH_EMAIL_UNVERIFIED_LINK`。
    pub code: &'static str,
    pub message: &'static str,
    /// 把这次已验证的 Google 身份与那个账户绑在一起的凭证：10 分钟、单次、最多 5 次密码尝试。
    pub link_token: String,
    pub expires_at: String,
    /// Google 已验证的邮箱，也就是那个账户的邮箱，供界面提示「请输入该账户的密码」。
    pub email: String,
}

impl LinkRequiredResponse {
    fn new(proof: LinkProof) -> Self {
        Self {
            error: LinkRequiredDetail {
                code: CODE_EMAIL_UNVERIFIED_LINK,
                message: "该邮箱已有一个尚未验证的账户；输入那个账户的密码即可绑定 Google 登录",
                link_token: proof.token,
                expires_at: proof.expires_at,
                email: proof.email,
            },
        }
    }
}

/// GET /auth/providers
#[utoipa::path(
    get,
    path = "/auth/providers",
    tag = "auth",
    responses((status = 200, description = "第三方登录能力", body = ApiResponse<ProvidersResponse>))
)]
pub async fn providers(State(state): State<AppState>) -> ApiResponse<ProvidersResponse> {
    let (status, providers) = match state.firebase.status() {
        Status::Off => ("off", vec![]),
        Status::Available => ("available", vec![PROVIDER]),
        Status::Unavailable => ("unavailable", vec![]),
    };
    ApiResponse::new(ProvidersResponse { status, providers })
}

/// GET /auth/firebase/config
#[utoipa::path(
    get,
    path = "/auth/firebase/config",
    tag = "auth",
    responses(
        (status = 200, description = "Firebase Web SDK 的公开配置", body = ApiResponse<FirebaseWebConfig>),
        (status = 404, description = "未配置 Firebase", body = ErrorResponse),
    )
)]
pub async fn web_config(
    State(state): State<AppState>,
) -> AppResult<ApiResponse<FirebaseWebConfig>> {
    let c = state.firebase.web_config()?;
    Ok(ApiResponse::new(FirebaseWebConfig {
        project_id: c.project_id.clone(),
        api_key: c.api_key.clone(),
        auth_domain: c.auth_domain.clone(),
        app_id: c.app_id.clone(),
    }))
}

/// POST /auth/firebase/login
#[utoipa::path(
    post,
    path = "/auth/firebase/login",
    tag = "auth",
    request_body = IdTokenDto,
    responses(
        (status = 200, description = "登录成功（既有账户，或按注册模式新建并启用），设置 auth_token 与 device_token Cookie；新设备且账户绑定了聊天时聊天里同时收到「是你吗」提醒", body = ApiResponse<AuthResponse>),
        (status = 202, description = "两种情形共用 202：新账户已创建、等待管理员批准（`{status:\"pending_approval\"}`，`REGISTRATION_MODE=approval`）；或新设备需在聊天里批准（`ApprovalPendingResponse`，轮询 `GET /auth/approval/{request_id}`）。都不签发 token、不设 auth_token", body = ApiResponse<RegisterPendingResponse>),
        (status = 400, description = "第三方未提供已验证的邮箱", body = ErrorResponse),
        (status = 401, description = "ID token 无效（签名 / aud / iss / 过期等），或账户已被运维删除", body = ErrorResponse),
        (status = 403, description = "REGISTRATION_CLOSED；或账户 ACCOUNT_PENDING / ACCOUNT_REJECTED", body = ErrorResponse),
        (status = 404, description = "未配置 Firebase", body = ErrorResponse),
        (status = 503, description = "SIGNIN_UNAVAILABLE：Google 公钥暂时不可用", body = ErrorResponse),
        (status = 409, description = "OAUTH_EMAIL_UNVERIFIED_LINK：Google 已验证的邮箱属于一个本地邮箱尚未验证的账户，未并入；响应带 `link_token`，再用 `POST /auth/firebase/link-confirm` 提交该账户的密码才会并入", body = LinkRequiredResponse),
        (status = 429, description = "REGISTRATION_BUSY：待批准队列已满或同一来源注册过于频繁", body = ErrorResponse),
    )
)]
pub async fn login(
    State(state): State<AppState>,
    parts: Parts,
    ApiJson(dto): ApiJson<IdTokenDto>,
) -> AppResult<Response> {
    let profile = state
        .firebase
        .verify(&dto.id_token)
        .await
        .inspect_err(|_| {
            crate::audit!(
                warn,
                "auth.oauth_login",
                "failure",
                reason = "verify_failed",
                provider = PROVIDER,
                "{}",
                crate::log_text!(OauthExchangeFailed)
            );
        })?;
    let ip = crate::logging::client_ip(
        &parts.headers,
        &parts.extensions,
        state.config.trust_proxy_headers,
    );
    let source = RegisterSource {
        ip: ip.map(|i| i.to_string()),
        is_local: ip.is_some_and(super::admin::is_local),
    };
    let outcome = oauth_service::login(
        &state.db,
        &state.config.registration,
        PROVIDER,
        &profile,
        source,
    )
    .await?;
    let OAuthLogin {
        user,
        created,
        linked,
    } = match outcome {
        LoginOutcome::SignedIn(login) => login,
        LoginOutcome::PasswordRequired(proof) => {
            return Ok((
                StatusCode::CONFLICT,
                Json(LinkRequiredResponse::new(proof)),
            )
                .into_response());
        }
    };
    crate::audit!(
        info,
        "auth.oauth_login",
        if created { "created" } else { "success" },
        provider = PROVIDER,
        user_id = %user.id,
        username = %user.username,
        "{}", crate::log_text!(OauthLoginSucceeded)
    );

    if user.is_active == 0 {
        // 只有「刚新建且待批准」会走到这里（既有未批准账户已在 service 里 403）。
        state.chat.notify_registration(&user).await;
        let body = ApiResponse::new(RegisterPendingResponse {
            status: "pending_approval",
        });
        return Ok((StatusCode::ACCEPTED, body).into_response());
    }
    // 刚用 Google 新建的账户：这台设备就是第一台，不提醒也不审批。
    sign_in(
        &state,
        &parts,
        user,
        PROVIDER,
        StatusCode::OK,
        created,
        linked.then_some(PROVIDER),
    )
    .await
}

/// POST /auth/firebase/link-confirm — 用并入凭证 + 账户密码完成并入，然后登录。
///
/// 密码对：绑定 Google、本地邮箱标记为已验证，按常规登录流程出会话（新设备 / 审批规则不变，
/// 聊天收到「新增了 Google 登录方式」）；账户待批准则仍是 403 `ACCOUNT_PENDING`。
/// 密码错：401，不并入，凭证每次消耗一次尝试（共 5 次）。
#[utoipa::path(
    post,
    path = "/auth/firebase/link-confirm",
    tag = "auth",
    request_body = LinkConfirmDto,
    responses(
        (status = 200, description = "已并入并登录，设置 auth_token 与 device_token Cookie", body = ApiResponse<AuthResponse>),
        (status = 202, description = "新设备需在聊天里批准（`ApprovalPendingResponse`）；不签发 token", body = ApiResponse<crate::models::session::ApprovalPendingResponse>),
        (status = 401, description = "密码错误：未并入，消耗一次尝试", body = ErrorResponse),
        (status = 403, description = "ACCOUNT_PENDING / ACCOUNT_REJECTED：已并入，但账户未获批准", body = ErrorResponse),
        (status = 404, description = "未配置 Firebase", body = ErrorResponse),
        (status = 409, description = "LINK_PROOF_INVALID：凭证已过期、已使用、尝试次数用完或不存在；OAUTH_ACCOUNT_ALREADY_LINKED / OAUTH_PROVIDER_ALREADY_LINKED", body = ErrorResponse),
    )
)]
pub async fn link_confirm(
    State(state): State<AppState>,
    parts: Parts,
    ApiJson(dto): ApiJson<LinkConfirmDto>,
) -> AppResult<Response> {
    state.firebase.web_config()?;
    let OAuthLogin { user, .. } =
        oauth_service::confirm_link(&state.db, &dto.link_token, &dto.password).await?;
    sign_in(
        &state,
        &parts,
        user,
        PROVIDER,
        StatusCode::OK,
        false,
        Some(PROVIDER),
    )
    .await
}

/// POST /auth/firebase/link
#[utoipa::path(
    post,
    path = "/auth/firebase/link",
    tag = "auth",
    request_body = IdTokenDto,
    responses(
        (status = 200, description = "已绑定，返回最新的当前用户信息", body = ApiResponse<UserResponse>),
        (status = 401, description = "认证失败，或 ID token 无效", body = ErrorResponse),
        (status = 404, description = "未配置 Firebase", body = ErrorResponse),
        (status = 503, description = "SIGNIN_UNAVAILABLE：Google 公钥暂时不可用", body = ErrorResponse),
        (status = 409, description = "OAUTH_ACCOUNT_ALREADY_LINKED：该第三方账号已绑定到别的账户；OAUTH_PROVIDER_ALREADY_LINKED：当前账户已绑了同一家的另一个账号", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn link(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<IdTokenDto>,
) -> AppResult<ApiResponse<UserResponse>> {
    let profile = state.firebase.verify(&dto.id_token).await?;
    let added = oauth_service::link(&state.db, &user.user_id, PROVIDER, &profile).await?;
    crate::audit!(
        info,
        "auth.oauth_link",
        "success",
        provider = PROVIDER,
        user_id = %user.user_id,
        "{}", crate::log_text!(OauthLinked)
    );
    if added {
        // 绑定不需要额外验证，但本人的聊天会收到通知，并可一键移除（同时登出这条会话）。
        state.chat.notify_method_added(
            user.user_id.clone(),
            user.session_id.clone(),
            PROVIDER.to_string(),
        );
    }
    let u = user_service::get(&state.db, &user.user_id).await?;
    let ids = user_service::identities(&state.db, &user.user_id).await?;
    Ok(ApiResponse::new(UserResponse::build(&u, &ids)))
}

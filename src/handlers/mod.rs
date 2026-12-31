//! Router 组装与中间件注册。

pub mod admin;
pub mod admin_chat;
#[cfg(test)]
mod admin_chat_tests;

pub mod albums;
pub mod auth;
pub mod drives;
pub mod events;
pub mod files;
pub mod firebase;
#[cfg(test)]
mod firebase_tests;
#[cfg(test)]
mod first_password_tests;
pub mod folders;
mod lang;
pub mod maps;
pub mod me;
pub mod me_chat;
pub mod media;
pub mod methods;
pub mod photos;
pub mod public;
#[cfg(test)]
mod register_chat_tests;
#[cfg(test)]
mod reset_tests;
pub mod search;
#[cfg(test)]
mod security_tests;
pub mod sessions;
#[cfg(test)]
mod sessions_tests;
pub mod shares;
pub mod subtitles;
pub mod system;
pub mod trash;
pub mod update;
pub mod usage;
pub mod users;

use axum::Router;
use axum::extract::{DefaultBodyLimit, Request, State};
use axum::http::header::{AUTHORIZATION, CONTENT_TYPE};
use axum::http::{HeaderValue, Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use tower::ServiceBuilder;
use tower_http::catch_panic::CatchPanicLayer;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::map_response_body::MapResponseBodyLayer;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::trace::TraceLayer;
use utoipa::OpenApi;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::auth::extractor::{ACCOUNT_ID_HEADER, discard, extract_token};
use crate::auth::jwt;
use crate::error::AppError;
use crate::logging;
use crate::openapi::{ApiDoc, docs_router};
use crate::services::user_service;
use crate::state::AppState;

/// 请求体上限比 `MAX_UPLOAD_SIZE_MB` 多出的部分。
const MULTIPART_OVERHEAD: usize = 64 * 1024;

/// 构造完整的应用 Router（含 `/api/v1` 前缀、`/docs` 文档与中间件）。
pub fn build_router(state: AppState) -> Router {
    let cors = build_cors(&state);
    // 上限针对文件本身（上传 handler 按文件字节数判定）；请求体另留 multipart 边界与文本字段的余量。
    let body_limit =
        RequestBodyLimitLayer::new(state.config.max_upload_size_bytes() + MULTIPART_OVERHEAD);
    let trust_proxy = state.config.trust_proxy_headers;

    let api: OpenApiRouter<AppState> = OpenApiRouter::new()
        .routes(routes!(health))
        // 认证
        .routes(routes!(auth::register))
        .routes(routes!(auth::login))
        .routes(routes!(auth::logout))
        .routes(routes!(auth::me))
        .routes(routes!(auth::forgot_password))
        .routes(routes!(auth::reset_check))
        .routes(routes!(auth::reset_password))
        // 新设备等待批准（登录方轮询 / 重发 / 取消）
        .routes(routes!(sessions::approval_status))
        .routes(routes!(sessions::approval_code))
        .routes(routes!(sessions::approval_resend))
        .routes(routes!(sessions::approval_cancel))
        // 第三方登录（Google，经 Firebase；未配置时 providers 报告 off，其余 404）
        .routes(routes!(firebase::providers))
        .routes(routes!(firebase::web_config))
        .routes(routes!(firebase::login))
        .routes(routes!(firebase::link))
        .routes(routes!(firebase::link_confirm))
        // 个人资料
        .routes(routes!(me::update_profile))
        .routes(routes!(me::change_password))
        .routes(routes!(methods::first_password))
        .routes(routes!(methods::first_password_code))
        .routes(routes!(me::challenge))
        .routes(routes!(me::change_identifier, me::remove_identifier))
        .routes(routes!(me::verify_request))
        .routes(routes!(me::verify_identifier))
        .routes(routes!(me_chat::create_link))
        .routes(routes!(me_chat::status, me_chat::disconnect))
        .routes(routes!(me_chat::dismiss_unlinked_notice))
        // 登录方式：解除（聊天批准 / 重新验证）与重新验证
        .routes(routes!(methods::unlink))
        .routes(routes!(methods::unlink_status))
        .routes(routes!(methods::reauth))
        // 设备与会话
        .routes(routes!(sessions::list))
        .routes(routes!(sessions::mark_seen))
        .routes(routes!(sessions::sign_out))
        .routes(routes!(sessions::sign_out_others))
        .routes(routes!(sessions::update_settings))
        // 运维（共享口令 + 内网限制保护）
        .routes(routes!(admin::list_users))
        .routes(routes!(admin::get_registration))
        .routes(routes!(admin::put_registration))
        .routes(routes!(admin::approve_user))
        .routes(routes!(admin::reject_user))
        .routes(routes!(admin::delete_user))
        .routes(routes!(admin::restore_user))
        .routes(routes!(admin::purge_trash))
        .routes(routes!(admin::create_reset_link))
        .routes(routes!(admin::unlink_chat))
        .routes(routes!(admin_chat::create_pairing))
        .routes(routes!(admin_chat::status))
        .routes(routes!(admin_chat::check))
        .routes(routes!(admin_chat::unpair))
        .routes(routes!(media::install_ffmpeg))
        // 本机地址（成员可见）
        .routes(routes!(system::address))
        // 在线更新：状态 / 检查 / 安装走成员会话，改设置与 force 要运维口令
        .routes(routes!(update::status))
        .routes(routes!(update::check))
        .routes(routes!(update::install))
        .routes(routes!(update::put_settings))
        // 硬盘
        .routes(routes!(drives::list))
        // 文件
        .routes(routes!(files::list))
        .routes(routes!(files::upload))
        .routes(routes!(files::download_archive))
        .routes(routes!(files::batch_delete))
        .routes(routes!(files::get_metadata, files::rename, files::delete))
        .routes(routes!(files::download))
        .routes(routes!(files::raw))
        .routes(routes!(files::save_content))
        .routes(routes!(files::thumbnail))
        .routes(routes!(subtitles::list))
        .routes(routes!(subtitles::get))
        .routes(routes!(media::info))
        .routes(routes!(media::poster))
        .routes(routes!(media::capabilities))
        .routes(routes!(media::transcode_status, media::transcode_start))
        .routes(routes!(media::transcode_stream))
        .routes(routes!(files::move_file))
        // 资料夹
        .routes(routes!(folders::create))
        // 空间占用
        .routes(routes!(usage::current))
        .routes(routes!(usage::breakdown))
        // 实时事件（SSE）
        .routes(routes!(events::stream))
        // 照片流
        .routes(routes!(photos::list))
        .routes(routes!(photos::timeline))
        .routes(routes!(photos::count))
        .routes(routes!(photos::get_settings, photos::update_settings))
        .routes(routes!(photos::explore))
        .routes(routes!(photos::duplicates))
        .routes(routes!(photos::largest))
        .routes(routes!(photos::places))
        .routes(routes!(photos::map))
        .routes(routes!(maps::config))
        .routes(routes!(maps::amap_service))
        .routes(routes!(albums::list, albums::create))
        .routes(routes!(albums::get, albums::update, albums::delete))
        .routes(routes!(albums::add_items, albums::remove_items))
        .routes(routes!(albums::reorder))
        .routes(routes!(albums::set_cover))
        .routes(routes!(albums::favorite, albums::unfavorite))
        .routes(routes!(albums::hide, albums::unhide))
        .routes(routes!(albums::hide_folder))
        .routes(routes!(folders::set_color))
        // 搜索
        .routes(routes!(search::search))
        // 回收站
        .routes(routes!(trash::list, trash::empty))
        .routes(routes!(trash::restore))
        .routes(routes!(trash::delete_one))
        // 分享
        .routes(routes!(shares::create, shares::list))
        .routes(routes!(shares::update, shares::revoke))
        .routes(routes!(shares::received_list))
        .routes(routes!(shares::seen))
        .routes(routes!(shares::received_children))
        .routes(routes!(shares::received_metadata))
        .routes(routes!(shares::received_raw))
        .routes(routes!(shares::received_thumbnail))
        .routes(routes!(shares::received_media))
        .routes(routes!(shares::received_poster))
        .routes(routes!(
            shares::received_transcode_status,
            shares::received_transcode_start
        ))
        .routes(routes!(shares::received_transcode_stream))
        .routes(routes!(shares::received_subtitles))
        .routes(routes!(shares::received_subtitle))
        .routes(routes!(shares::received_download))
        // 人员目录
        .routes(routes!(users::directory))
        // 公开访问（无 auth）
        .routes(routes!(public::info))
        .routes(routes!(public::children))
        .routes(routes!(public::download))
        .routes(routes!(public::media_info))
        .routes(routes!(public::media_poster))
        .routes(routes!(public::transcode_status, public::transcode_start))
        .routes(routes!(public::transcode_stream))
        .routes(routes!(public::subtitle_list))
        .routes(routes!(public::subtitle))
        .routes(routes!(public::file_download))
        .routes(routes!(public::file_thumbnail))
        .routes(routes!(public::file_media_info))
        .routes(routes!(public::file_media_poster))
        .routes(routes!(
            public::file_transcode_status,
            public::file_transcode_start
        ))
        .routes(routes!(public::file_transcode_stream))
        .routes(routes!(public::file_subtitle_list))
        .routes(routes!(public::file_subtitle));

    let (api_router, openapi) = OpenApiRouter::with_openapi(ApiDoc::openapi())
        .nest("/api/v1", api)
        .split_for_parts();
    let api_router = api_router.route_layer(axum::middleware::from_fn_with_state(
        state.clone(),
        require_drive,
    ));

    // 中间件栈（自外向内）：
    //   请求 id 生成 → 传播到响应 → 捕获 panic（转 500，服务不中断）
    //   → 访问日志 span（含 request_id/method/route/client_ip）
    //   → CORS → 413 信封 → 请求体大小限制 → 路由
    let middleware = ServiceBuilder::new()
        .layer(SetRequestIdLayer::x_request_id(MakeRequestUuid))
        .layer(PropagateRequestIdLayer::x_request_id())
        .layer(CatchPanicLayer::new())
        .layer(
            TraceLayer::new_for_http()
                .make_span_with(move |req: &axum::http::Request<axum::body::Body>| {
                    logging::make_span(req, trust_proxy)
                })
                .on_request(())
                .on_response(logging::on_response)
                .on_failure(()),
        )
        .layer(cors)
        // 请求体大小以 MAX_UPLOAD_SIZE_MB 为唯一上限：关掉 axum 默认的 2 MB 限制
        // （否则大文件 multipart 解析会失败），并把限制层产生的空 413 转成统一错误信封。
        .layer(axum::middleware::map_response(payload_too_large_envelope))
        .layer(MapResponseBodyLayer::new(axum::body::Body::new))
        .layer(DefaultBodyLimit::disable())
        .layer(body_limit);

    // 其余路径交给内嵌 UI：静态文件 + SPA 回退；API / 文档路由优先匹配，不会被遮蔽。
    api_router
        .merge(docs_router(openapi))
        .fallback(crate::ui::fallback)
        .layer(axum::middleware::map_response(crate::ui::noindex))
        .layer(middleware)
        .with_state(state)
}

/// `RequestBodyLimitLayer` 在 Content-Length 超限时直接返回空 body 的 413；
/// 这里补成统一的 JSON 错误信封（handler 自己产生的 413 已是 JSON，原样放行）。
async fn payload_too_large_envelope(res: Response) -> Response {
    let is_json = res
        .headers()
        .get(CONTENT_TYPE)
        .is_some_and(|v| v.as_bytes().starts_with(b"application/json"));
    if res.status() == StatusCode::PAYLOAD_TOO_LARGE && !is_json {
        return AppError::PayloadTooLarge.into_response();
    }
    res
}

/// 数据库在数据盘上：盘不在时除健康检查外的接口一律答 `503 DRIVE_UNAVAILABLE`。
/// 带有效签名令牌的请求先把请求体读完（此时查不了会话）：否则大上传的连接被断，客户端读不到这个 503。
async fn require_drive(State(state): State<AppState>, req: Request, next: Next) -> Response {
    if req.uri().path() == "/api/v1/health" {
        return next.run(req).await;
    }
    if let Ok(data_root) = state.drive_manager.require_data_root().await {
        let res = next.run(req).await;
        // 盘刚拔掉、监控还没发现（每 5 秒一次）的请求在数据库或文件上出 500：盘确实不在就照实回 503。
        if res.status() == StatusCode::INTERNAL_SERVER_ERROR
            && matches!(tokio::fs::try_exists(&data_root).await, Ok(false) | Err(_))
        {
            return AppError::DriveUnavailable.into_response();
        }
        return res;
    }
    let (parts, body) = req.into_parts();
    if extract_token(&parts).is_some_and(|t| jwt::verify(&state.config.jwt_secret, &t).is_ok()) {
        discard(body).await;
    }
    AppError::DriveUnavailable.into_response()
}

/// GET /health 响应体。
#[derive(serde::Serialize, utoipa::ToSchema)]
pub struct HealthResponse {
    pub status: &'static str,
    /// 当前运行的版本（Cargo.toml `version`）。
    pub version: &'static str,
    /// 编译目标三元组，用于在线更新挑选对应的发布包。
    pub target: &'static str,
    /// 盒子上还没有任何账户（网页首屏据此打开「创建第一个账户」）。读不到数据库或硬盘不在时为
    /// `false`：宁可显示登录页，也不能在无法确认时说「还没有账户」。
    pub needs_first_account: bool,
}

#[utoipa::path(get, path = "/health", tag = "health", responses(
    (status = 200, description = "服务健康，附带版本信息", body = HealthResponse)
))]
async fn health(State(state): State<AppState>) -> axum::Json<HealthResponse> {
    let needs_first_account = state.drive_manager.is_available().await
        && user_service::none_exists(&state.db).await.unwrap_or(false);
    axum::Json(HealthResponse {
        status: "ok",
        version: crate::version::VERSION,
        target: crate::version::TARGET,
        needs_first_account,
    })
}

fn build_cors(state: &AppState) -> CorsLayer {
    let origins: Vec<HeaderValue> = state
        .config
        .cors_allowed_origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();

    CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([CONTENT_TYPE, AUTHORIZATION, ACCOUNT_ID_HEADER])
}

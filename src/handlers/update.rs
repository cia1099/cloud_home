//! 在线更新端点：查看状态、立即检查、触发安装（任何已批准成员）；修改更新设置（运维口令）。
//!
//! 状态 / 检查 / 安装走成员会话（`AuthUser`：待批准、已拒绝、已停用或未登录的调用方一律 401），
//! 并按用户 id 记审计。`force`（有传输在跑时仍安装）与修改设置会影响所有成员，仍由
//! `AdminGuard`（共享口令 + 内网来源）把守。这些端点不碰用户数据，只读写进程级的更新器状态与
//! `update/settings.json`，因此不涉及账户隔离；成员只看得到「有几个传输在跑」，看不到是谁的。
//! 一个产品版本同时覆盖后端与内嵌 UI（见 `spec/update.md`），`current_version` 即二者共同的版本。

use axum::extract::{FromRequestParts, State};
use axum::http::StatusCode;
use axum::http::request::Parts;

use crate::auth::extractor::AuthUser;
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::handlers::admin::AdminGuard;
use crate::models::update::{InstallUpdateDto, UpdateSettingsDto, UpdateStatusResponse};
use crate::openapi::ApiResponse;
use crate::services::user_service;
use crate::state::AppState;
use crate::update::UpdateError;

fn status_response(state: &AppState) -> UpdateStatusResponse {
    let last = state.updater.last_installed();
    UpdateStatusResponse {
        enabled: state.updater.enabled(),
        target: crate::version::TARGET,
        snapshot: state.updater.snapshot(),
        settings: state.updater.settings(),
        last_installed_by: last.as_ref().and_then(|r| r.by.clone()),
        last_installed_at: last.map(|r| r.at),
        busy_transfers: state.activity.active(),
    }
}

/// 把更新器的前置条件失败映射为带稳定错误码的 409；其余是内部错误。
fn map_update_error(e: UpdateError) -> AppError {
    match e {
        UpdateError::Disabled => AppError::CodedConflict("UPDATE_DISABLED", e.to_string()),
        UpdateError::NoUpdate => AppError::CodedConflict("UPDATE_NOT_AVAILABLE", e.to_string()),
        UpdateError::Busy(_) => AppError::CodedConflict("UPDATE_TRANSFERS_ACTIVE", e.to_string()),
        UpdateError::InProgress => AppError::CodedConflict("UPDATE_IN_PROGRESS", e.to_string()),
        UpdateError::Other(e) => AppError::Other(e),
    }
}

/// GET /update — 当前版本、可用新版本、更新阶段、设置（只读）、最近一次错误，
/// 以及谁装的上一版、谁在装、有几个传输在跑。任何已批准成员可读。
#[utoipa::path(
    get,
    path = "/update",
    tag = "update",
    responses(
        (status = 200, description = "更新器状态（`phase`：idle|checking|downloading|installing|restarting|failed）", body = ApiResponse<UpdateStatusResponse>),
        (status = 401, description = "未登录，或账户待批准 / 已拒绝 / 已停用", body = ErrorResponse),
    )
)]
pub async fn status(
    State(state): State<AppState>,
    _auth: AuthUser,
) -> AppResult<ApiResponse<UpdateStatusResponse>> {
    Ok(ApiResponse::new(status_response(&state)))
}

/// POST /update/check — 立即检查一次更新（同步，最长约一分钟）。任何已批准成员可用。
///
/// 检查本身失败（网络、验签等）不是请求错误：返回 200，原因在 `last_error`。
#[utoipa::path(
    post,
    path = "/update/check",
    tag = "update",
    responses(
        (status = 200, description = "检查完成；结果见 `available` / `last_error`", body = ApiResponse<UpdateStatusResponse>),
        (status = 401, description = "未登录，或账户待批准 / 已拒绝 / 已停用", body = ErrorResponse),
        (status = 409, description = "`UPDATE_DISABLED`（非安装目录运行）或 `UPDATE_IN_PROGRESS`（正在检查 / 安装）", body = ErrorResponse),
    )
)]
pub async fn check(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<ApiResponse<UpdateStatusResponse>> {
    // 放进独立任务：客户端断开不会取消检查，否则阶段会永远停在 checking。
    let updater = state.updater.clone();
    let result = tokio::spawn(async move { updater.check().await })
        .await
        .map_err(|e| AppError::Other(e.into()))?;
    match result {
        Ok(avail) => {
            crate::audit!(
                info,
                "update.manual_check",
                "success",
                user_id = %auth.user_id,
                available = avail.as_ref().map(|a| a.version.as_str()).unwrap_or("none"),
                "{}",
                crate::log_text!(UpdateManualCheck)
            );
        }
        Err(UpdateError::Other(e)) => {
            crate::audit!(warn, "update.manual_check", "failure", user_id = %auth.user_id, error = %format!("{e:#}"), "{}", crate::log_text!(UpdateManualCheckFailed));
        }
        Err(e) => return Err(map_update_error(e)),
    }
    Ok(ApiResponse::new(status_response(&state)))
}

/// POST /update/install — 安装已发现的新版本；成功后进程重启。任何已批准成员可用。
///
/// 立即返回 202，安装在后台进行，用 `GET /update` 观察 `phase`
/// （downloading → installing → restarting，失败为 failed 并带 `last_error`）。
/// 有上传 / 下载在进行时 409 `UPDATE_TRANSFERS_ACTIVE`；`force: true` 会中断它们，
/// 因此额外要求运维口令（`X-Admin-Password`）与内网来源，缺失 / 错误是 403（不是 401，
/// 免得被当成成员会话失效）。
#[utoipa::path(
    post,
    path = "/update/install",
    tag = "update",
    request_body = Option<InstallUpdateDto>,
    params(("X-Admin-Password" = Option<String>, Header, description = "共享运维口令；仅 `force: true` 时需要")),
    responses(
        (status = 202, description = "已受理，安装在后台进行", body = ApiResponse<UpdateStatusResponse>),
        (status = 401, description = "未登录，或账户待批准 / 已拒绝 / 已停用", body = ErrorResponse),
        (status = 403, description = "`force: true` 但口令缺失（`ADMIN_PASSWORD_REQUIRED`）/ 错误（`ADMIN_PASSWORD_INVALID`）/ 非内网来源（`ADMIN_NOT_LOCAL`）", body = ErrorResponse),
        (status = 404, description = "`force: true` 但未配置 ADMIN_PASSWORD（`ADMIN_DISABLED`）", body = ErrorResponse),
        (status = 409, description = "`UPDATE_DISABLED` / `UPDATE_NOT_AVAILABLE`（没有已发现的新版本）/ `UPDATE_IN_PROGRESS` / `UPDATE_TRANSFERS_ACTIVE`（有上传下载在进行）", body = ErrorResponse),
    )
)]
pub async fn install(
    State(state): State<AppState>,
    auth: AuthUser,
    mut parts: Parts,
    dto: Option<ApiJson<InstallUpdateDto>>,
) -> AppResult<(StatusCode, ApiResponse<UpdateStatusResponse>)> {
    let force = dto.map(|ApiJson(d)| d.force).unwrap_or(false);
    if force {
        AdminGuard::from_request_parts(&mut parts, &state)
            .await
            .map_err(|e| match e {
                AppError::Coded(StatusCode::UNAUTHORIZED, code, msg) => {
                    AppError::Coded(StatusCode::FORBIDDEN, code, msg)
                }
                other => other,
            })?;
    }
    let by = user_service::get(&state.db, &auth.user_id).await?.username;
    let version = state
        .updater
        .snapshot()
        .available
        .map(|a| a.version)
        .unwrap_or_default();
    state
        .updater
        .install_in_background(force, &by)
        .map_err(map_update_error)?;
    crate::audit!(
        info,
        "update.install_requested",
        "accepted",
        user_id = %auth.user_id,
        version = %version,
        force,
        "{}", crate::log_text!(UpdateInstallRequested)
    );
    Ok((
        StatusCode::ACCEPTED,
        ApiResponse::new(status_response(&state)),
    ))
}

/// PUT /update/settings — 修改更新设置并持久化到 `update/settings.json`（立即生效）。
/// 运维口令 + 内网来源（`AdminGuard`）：设置对所有成员生效，成员会话不够。
///
/// 只改请求里给出的字段。`window` 须为 `HH:MM-HH:MM`（可跨午夜、起止不同），
/// `check_interval_hours` 须在 1..=720。
#[utoipa::path(
    put,
    path = "/update/settings",
    tag = "update",
    request_body = UpdateSettingsDto,
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "已保存；返回最新状态", body = ApiResponse<UpdateStatusResponse>),
        (status = 400, description = "取值无效", body = ErrorResponse),
        (status = 401, description = "口令缺失（`ADMIN_PASSWORD_REQUIRED`）或错误（`ADMIN_PASSWORD_INVALID`）", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用（`ADMIN_NOT_LOCAL`，details.client_ip）", body = ErrorResponse),
        (status = 404, description = "未配置 ADMIN_PASSWORD（`ADMIN_DISABLED`）", body = ErrorResponse),
        (status = 409, description = "`UPDATE_DISABLED`：非安装目录运行，设置无处持久化", body = ErrorResponse),
    )
)]
pub async fn put_settings(
    State(state): State<AppState>,
    _guard: AdminGuard,
    ApiJson(dto): ApiJson<UpdateSettingsDto>,
) -> AppResult<ApiResponse<UpdateStatusResponse>> {
    if !state.updater.enabled() {
        return Err(map_update_error(UpdateError::Disabled));
    }
    let new = dto.apply(state.updater.settings());
    new.validate()
        .map_err(|e| AppError::BadRequest(format!("{e:#}")))?;
    state.updater.set_settings(new.clone())?;
    crate::audit!(
        info,
        "update.settings",
        "success",
        mode = ?new.mode,
        window = %new.window,
        channel = ?new.channel,
        check_interval_hours = new.check_interval_hours,
        "{}", crate::log_text!(UpdateSettingsChanged)
    );
    Ok(ApiResponse::new(status_response(&state)))
}

#[cfg(test)]
mod tests {
    use std::net::SocketAddr;
    use std::path::PathBuf;
    use std::sync::Arc;

    use axum::Router;
    use axum::body::Body;
    use axum::extract::ConnectInfo;
    use axum::http::{Request, header};
    use serde_json::{Value, json};
    use tokio_util::sync::CancellationToken;
    use tower::ServiceExt;

    use super::*;
    use crate::config::{Config, RegistrationPolicy};
    use crate::update::settings::{Channel, Mode};

    const PW: &str = "test-admin-pw";

    const MEMBER_PW: &str = "correct-horse-battery";

    struct Harness {
        app: Router,
        state: AppState,
        root: PathBuf,
        /// 第一个注册的成员（本机引导，直接启用）的令牌。
        alice: String,
    }

    /// `managed = true` 时在临时安装根里造一个 `current` 符号链接，让更新器认为自己受管。
    async fn harness(managed: bool, base_url: Option<&str>) -> Harness {
        let root = std::env::temp_dir().join(format!("ch-admin-update-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join("versions/0.0.0")).unwrap();
        if managed {
            std::os::unix::fs::symlink(root.join("versions/0.0.0"), root.join("current")).unwrap();
        }
        let config = Arc::new(Config {
            server_host: "127.0.0.1".into(),
            server_port: 0,
            volumes_watch_path: PathBuf::from("/nonexistent"),
            drive_data_dir: "d".into(),
            jwt_secret: "s".into(),
            jwt_expires_in_hours: 1,
            max_upload_size_mb: 1,
            trash_retention_days: 7,
            trash_cleanup_interval_hours: 1,
            cors_allowed_origins: vec![],
            public_base_url: "http://localhost".into(),
            log_dir: root.clone(),
            log_format: "pretty".into(),
            log_language: crate::config::LogLanguage::En,
            log_file_enabled: false,
            log_max_size_mb: 1,
            trust_proxy_headers: false,
            admin_password: Some(PW.into()),
            firebase: None,
            update_mode: Mode::Manual,
            update_window: "03:00-05:00".into(),
            update_channel: Channel::Stable,
            update_check_interval_hours: 6,
            update_root: root.clone(),
            update_base_url: base_url.map(str::to_string),
            ffmpeg_path: None,
            transcode_enabled: false,
            transcode_max_jobs: 1,
            maps: Default::default(),
            registration: RegistrationPolicy {
                rate_per_ip_per_hour: 5,
                pending_max: 20,
                pending_expire_days: 14,
            },
            chat: crate::config::ChatConfig {
                telegram_bot_token: None,
                line: None,
                language: crate::config::ChatLanguage::En,
                mask_identifiers: true,
                alerts: crate::config::AlertConfig::default(),
            },
        });
        let db = crate::db::test_pool().await;
        let drive_manager = crate::drive::DriveManager::new("d");
        drive_manager
            .set_active(Some(config.update_root.clone()))
            .await;
        let activity = crate::lifecycle::ActivityTracker::new();
        let shutdown = CancellationToken::new();
        let events = crate::events::ChangeNotifier::new();
        let updater = crate::update::Updater::new(
            config.clone(),
            db.clone(),
            drive_manager.clone(),
            activity.clone(),
            shutdown.clone(),
            events.clone(),
        )
        .unwrap();
        let chat = crate::chat::ChatService::from_config(
            db.clone(),
            &config.chat,
            crate::chat::AdminEnv {
                drive_manager: drive_manager.clone(),
                events: events.clone(),
                trash_retention_days: config.trash_retention_days,
                public_base_url: config.public_base_url.clone(),
                updater: updater.clone(),
            },
        )
        .unwrap();
        let state = AppState {
            db,
            config,
            drive_manager,
            drive_id: "d".into(),
            events,
            activity,
            public_archives: std::sync::Arc::new(tokio::sync::Semaphore::new(
                crate::services::archive_service::MAX_PUBLIC_ARCHIVES,
            )),
            public_thumbnails: Default::default(),
            shutdown,
            firebase: crate::auth::firebase::FirebaseAuth::off(),
            updater,
            media: crate::services::media_service::MediaService::for_tests(Default::default()),
            chat,
        };
        let mut h = Harness {
            app: crate::handlers::build_router(state.clone()),
            state,
            root,
            alice: String::new(),
        };
        let (s, v) = call(
            &h,
            "POST",
            "/auth/register",
            Some(json!({"username": "Alice", "email": "alice@example.com", "password": MEMBER_PW})),
            None,
            None,
            "127.0.0.1",
        )
        .await;
        assert_eq!(s, 201, "{v}");
        h.alice = v["data"]["token"].as_str().unwrap().to_string();
        h
    }

    /// 注册第二个成员（待批准）；`approve` 为真则经管理端点批准并返回其令牌，否则返回 `None`。
    async fn register_bob(h: &Harness, approve: bool) -> Option<String> {
        let (s, _) = call(
            h,
            "POST",
            "/auth/register",
            Some(json!({"username": "Bob", "email": "bob@example.com", "password": MEMBER_PW})),
            None,
            None,
            "127.0.0.1",
        )
        .await;
        assert_eq!(s, 202);
        if !approve {
            return None;
        }
        let (s, v) = admin(
            h,
            "POST",
            "/admin/users/approve",
            Some(json!({"identifier": "bob@example.com"})),
        )
        .await;
        assert_eq!(s, 200, "{v}");
        Some(login_bob(h).await)
    }

    async fn login_bob(h: &Harness) -> String {
        let (s, v) = call(
            h,
            "POST",
            "/auth/login",
            Some(json!({"identifier": "bob@example.com", "password": MEMBER_PW})),
            None,
            None,
            "127.0.0.1",
        )
        .await;
        assert_eq!(s, 200, "{v}");
        v["data"]["token"].as_str().unwrap().to_string()
    }

    async fn call(
        h: &Harness,
        method: &str,
        path: &str,
        body: Option<Value>,
        token: Option<&str>,
        password: Option<&str>,
        peer: &str,
    ) -> (u16, Value) {
        let mut req = Request::builder()
            .method(method)
            .uri(format!("/api/v1{path}"));
        if let Some(t) = token {
            req = req.header(header::AUTHORIZATION, format!("Bearer {t}"));
        }
        if let Some(p) = password {
            req = req.header("x-admin-password", p);
        }
        let body = match body {
            Some(v) => {
                req = req.header(header::CONTENT_TYPE, "application/json");
                Body::from(v.to_string())
            }
            None => Body::empty(),
        };
        let mut req = req.body(body).unwrap();
        let peer: SocketAddr = format!("{peer}:50000").parse().unwrap();
        req.extensions_mut().insert(ConnectInfo(peer));
        let resp = h.app.clone().oneshot(req).await.unwrap();
        let status = resp.status().as_u16();
        let bytes = axum::body::to_bytes(resp.into_body(), 1 << 20)
            .await
            .unwrap();
        let json = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        (status, json)
    }

    /// 只带运维口令（本机）。
    async fn admin(h: &Harness, method: &str, path: &str, body: Option<Value>) -> (u16, Value) {
        call(h, method, path, body, None, Some(PW), "127.0.0.1").await
    }

    /// 只带成员会话（Alice）。
    async fn member(h: &Harness, method: &str, path: &str, body: Option<Value>) -> (u16, Value) {
        call(h, method, path, body, Some(&h.alice), None, "127.0.0.1").await
    }

    /// 成员会话 + 运维口令（本机）。
    async fn member_admin(
        h: &Harness,
        method: &str,
        path: &str,
        body: Option<Value>,
    ) -> (u16, Value) {
        call(h, method, path, body, Some(&h.alice), Some(PW), "127.0.0.1").await
    }

    fn code(v: &Value) -> &str {
        v["error"]["code"].as_str().unwrap()
    }

    #[tokio::test]
    async fn member_endpoints_need_a_member_session_not_the_admin_password() {
        let h = harness(true, None).await;
        for (m, p) in [
            ("GET", "/update"),
            ("POST", "/update/check"),
            ("POST", "/update/install"),
        ] {
            // 没有会话：即使带着正确的运维口令也是 401。
            let (s, v) = admin(&h, m, p, None).await;
            assert_eq!((s, code(&v)), (401, "UNAUTHORIZED"), "{m} {p}");
            let (s, _) = call(&h, m, p, None, Some("garbage"), None, "127.0.0.1").await;
            assert_eq!(s, 401, "{m} {p}");
            // 旧路径已不存在。
            let (s, _) = member_admin(&h, m, &format!("/admin{p}"), None).await;
            assert_eq!(s, 404, "/admin{p}");
        }
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn pending_rejected_and_deleted_accounts_are_refused() {
        let h = harness(true, None).await;
        h.state.updater.seed_available_for_test("99.0.0");

        // 待批准：登录被拒，拿不到令牌。
        register_bob(&h, false).await;
        let login = json!({"identifier": "bob@example.com", "password": MEMBER_PW});
        let (s, v) = call(
            &h,
            "POST",
            "/auth/login",
            Some(login.clone()),
            None,
            None,
            "127.0.0.1",
        )
        .await;
        assert_eq!((s, code(&v)), (403, "ACCOUNT_PENDING"));
        // 待批准账户的任何令牌（这里用伪造的）都进不了更新端点。
        let (s, _) = call(
            &h,
            "GET",
            "/update",
            None,
            Some("not-a-token"),
            None,
            "127.0.0.1",
        )
        .await;
        assert_eq!(s, 401);

        // 已拒绝：同样登录被拒。
        let (s, _) = admin(
            &h,
            "POST",
            "/admin/users/reject",
            Some(json!({"identifier": "bob@example.com"})),
        )
        .await;
        assert_eq!(s, 200);
        let (s, v) = call(
            &h,
            "POST",
            "/auth/login",
            Some(login),
            None,
            None,
            "127.0.0.1",
        )
        .await;
        assert_eq!((s, code(&v)), (403, "ACCOUNT_REJECTED"));

        // 已批准的成员可用；被删除后他手上的令牌立刻失效。
        let (s, _) = admin(
            &h,
            "POST",
            "/admin/users/approve",
            Some(json!({"identifier": "bob@example.com"})),
        )
        .await;
        assert_eq!(s, 200);
        let bob = login_bob(&h).await;
        let (s, _) = call(&h, "GET", "/update", None, Some(&bob), None, "127.0.0.1").await;
        assert_eq!(s, 200);
        let (s, _) = admin(
            &h,
            "POST",
            "/admin/users/delete",
            Some(json!({"identifier": "bob@example.com"})),
        )
        .await;
        assert_eq!(s, 200);
        for (m, p) in [
            ("GET", "/update"),
            ("POST", "/update/check"),
            ("POST", "/update/install"),
        ] {
            let (s, _) = call(&h, m, p, None, Some(&bob), None, "127.0.0.1").await;
            assert_eq!(s, 401, "{m} {p}");
        }
        // 被拒的调用没有触发安装。
        assert_eq!(h.state.updater.snapshot().phase, crate::update::Phase::Idle);
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn settings_need_the_admin_password_and_local_origin_with_coded_refusals() {
        let h = harness(true, None).await;
        let body = Some(json!({"mode": "auto"}));

        // 只有成员会话不够：口令缺失 401 ADMIN_PASSWORD_REQUIRED。
        let (s, v) = member(&h, "PUT", "/update/settings", body.clone()).await;
        assert_eq!((s, code(&v)), (401, "ADMIN_PASSWORD_REQUIRED"));
        let (s, v) = call(
            &h,
            "PUT",
            "/update/settings",
            body.clone(),
            Some(&h.alice),
            Some("wrong"),
            "127.0.0.1",
        )
        .await;
        assert_eq!((s, code(&v)), (401, "ADMIN_PASSWORD_INVALID"));
        // 非内网来源：403 ADMIN_NOT_LOCAL，details 带上服务端看到的地址。
        let (s, v) = call(
            &h,
            "PUT",
            "/update/settings",
            body.clone(),
            Some(&h.alice),
            Some(PW),
            "8.8.8.8",
        )
        .await;
        assert_eq!((s, code(&v)), (403, "ADMIN_NOT_LOCAL"));
        assert_eq!(v["error"]["details"]["client_ip"], "8.8.8.8");
        assert_eq!(h.state.updater.settings().mode, Mode::Manual);

        // 口令 + 本机：通过。
        let (s, _) = admin(&h, "PUT", "/update/settings", body).await;
        assert_eq!(s, 200);
        assert_eq!(h.state.updater.settings().mode, Mode::Auto);
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn admin_disabled_is_a_coded_404() {
        let mut h = harness(true, None).await;
        let mut cfg = (*h.state.config).clone();
        cfg.admin_password = None;
        h.state.config = Arc::new(cfg);
        h.app = crate::handlers::build_router(h.state.clone());
        let (s, v) = member(&h, "PUT", "/update/settings", Some(json!({}))).await;
        assert_eq!((s, code(&v)), (404, "ADMIN_DISABLED"));
        // 成员端点不受影响。
        let (s, _) = member(&h, "GET", "/update", None).await;
        assert_eq!(s, 200);
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn status_reports_version_phase_and_settings_to_a_member() {
        let h = harness(true, None).await;
        let (s, v) = member(&h, "GET", "/update", None).await;
        assert_eq!(s, 200);
        let d = &v["data"];
        assert_eq!(d["enabled"], true);
        assert_eq!(d["current_version"], crate::version::VERSION);
        assert_eq!(d["phase"], "idle");
        assert_eq!(d["available"], Value::Null);
        assert_eq!(d["last_error"], Value::Null);
        assert_eq!(d["settings"]["mode"], "manual");
        assert_eq!(d["settings"]["window"], "03:00-05:00");
        assert_eq!(d["settings"]["channel"], "stable");
        assert_eq!(d["settings"]["check_interval_hours"], 6);
        assert_eq!(d["started_by"], Value::Null);
        assert_eq!(d["last_installed_by"], Value::Null);
        assert_eq!(d["last_installed_at"], Value::Null);
        assert_eq!(d["busy_transfers"], 0);

        h.state.updater.seed_available_for_test("99.0.0");
        let _transfers = (h.state.activity.begin(), h.state.activity.begin());
        let (_, v) = member(&h, "GET", "/update", None).await;
        assert_eq!(v["data"]["available"]["version"], "99.0.0");
        assert!(v["data"]["available"]["notes_url"].is_string());
        assert_eq!(v["data"]["busy_transfers"], 2);
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn last_installed_comes_from_the_committed_install_record() {
        let h = harness(true, None).await;
        let state = crate::update::boot_guard::UpdateState {
            last_installed: Some(crate::update::boot_guard::InstallRecord {
                by: Some("Ming".into()),
                at: "2026-12-01T03:00:00+00:00".into(),
            }),
            ..Default::default()
        };
        state.save(&h.root).unwrap();
        let (_, v) = member(&h, "GET", "/update", None).await;
        assert_eq!(v["data"]["last_installed_by"], "Ming");
        assert_eq!(v["data"]["last_installed_at"], "2026-12-01T03:00:00+00:00");
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn unmanaged_install_reports_disabled() {
        let h = harness(false, None).await;
        let (_, v) = member(&h, "GET", "/update", None).await;
        assert_eq!(v["data"]["enabled"], false);
        for (m, p, b) in [
            ("POST", "/update/check", None),
            ("POST", "/update/install", None),
        ] {
            let (s, v) = member(&h, m, p, b).await;
            assert_eq!((s, code(&v)), (409, "UPDATE_DISABLED"), "{p}");
        }
        let (s, v) = admin(&h, "PUT", "/update/settings", Some(json!({"mode": "auto"}))).await;
        assert_eq!((s, code(&v)), (409, "UPDATE_DISABLED"));
        // 没有写出任何设置文件。
        assert!(!h.root.join("update").exists());
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn member_check_failure_is_recorded_not_an_http_error() {
        // 端口 1 无人监听：连接被拒，检查失败。
        let h = harness(true, Some("http://127.0.0.1:1")).await;
        let (s, v) = member(&h, "POST", "/update/check", None).await;
        assert_eq!(s, 200);
        assert_eq!(v["data"]["phase"], "idle");
        assert!(v["data"]["last_error"].is_string());
        assert!(v["data"]["last_checked_at"].is_string());
        assert_eq!(v["data"]["available"], Value::Null);
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn install_without_available_update_is_409() {
        let h = harness(true, None).await;
        let (s, v) = member(&h, "POST", "/update/install", None).await;
        assert_eq!((s, code(&v)), (409, "UPDATE_NOT_AVAILABLE"));
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn member_installs_but_force_over_transfers_needs_the_admin_password() {
        let h = harness(true, None).await;
        h.state.updater.seed_available_for_test("99.0.0");
        let transfer = h.state.activity.begin();

        // 有传输在跑：成员不强制时 409。
        let (s, v) = member(&h, "POST", "/update/install", None).await;
        assert_eq!((s, code(&v)), (409, "UPDATE_TRANSFERS_ACTIVE"));
        let (s, v) = member(&h, "POST", "/update/install", Some(json!({"force": false}))).await;
        assert_eq!((s, code(&v)), (409, "UPDATE_TRANSFERS_ACTIVE"));

        // force 没有口令 / 口令错 / 非内网：403，且什么也没开始。
        let force = Some(json!({"force": true}));
        let (s, v) = member(&h, "POST", "/update/install", force.clone()).await;
        assert_eq!((s, code(&v)), (403, "ADMIN_PASSWORD_REQUIRED"));
        let (s, v) = call(
            &h,
            "POST",
            "/update/install",
            force.clone(),
            Some(&h.alice),
            Some("wrong"),
            "127.0.0.1",
        )
        .await;
        assert_eq!((s, code(&v)), (403, "ADMIN_PASSWORD_INVALID"));
        let (s, v) = call(
            &h,
            "POST",
            "/update/install",
            force.clone(),
            Some(&h.alice),
            Some(PW),
            "8.8.8.8",
        )
        .await;
        assert_eq!((s, code(&v)), (403, "ADMIN_NOT_LOCAL"));
        // 只有口令、没有会话：401（先认成员）。
        let (s, _) = admin(&h, "POST", "/update/install", force.clone()).await;
        assert_eq!(s, 401);
        assert_eq!(h.state.updater.snapshot().phase, crate::update::Phase::Idle);

        // 会话 + 口令：受理（202）。种子清单没有安装包，后台安装在下载前失败，
        // 状态落到 failed 且带原因；进程不会被关停。
        let (s, v) = member_admin(&h, "POST", "/update/install", force).await;
        assert_eq!(s, 202);
        assert_eq!(v["data"]["current_version"], crate::version::VERSION);
        let mut phase = Value::Null;
        for _ in 0..50 {
            let (_, v) = member(&h, "GET", "/update", None).await;
            phase = v["data"]["phase"].clone();
            if phase == "failed" {
                assert!(v["data"]["last_error"].is_string());
                // 失败后不再显示「谁在装」。
                assert_eq!(v["data"]["started_by"], Value::Null);
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        assert_eq!(phase, "failed");
        assert!(!h.state.shutdown.is_cancelled());
        drop(transfer);

        // 无传输时成员无需 force 也受理。
        let (s, _) = member(&h, "POST", "/update/install", Some(json!({}))).await;
        assert_eq!(s, 202);
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn settings_are_validated_merged_and_persisted() {
        let h = harness(true, None).await;

        let (s, v) = admin(
            &h,
            "PUT",
            "/update/settings",
            Some(json!({"mode": "auto", "window": "23:00-02:00", "channel": "beta", "check_interval_hours": 12})),
        )
        .await;
        assert_eq!(s, 200);
        assert_eq!(v["data"]["settings"]["mode"], "auto");
        assert_eq!(v["data"]["settings"]["window"], "23:00-02:00");
        assert_eq!(v["data"]["settings"]["channel"], "beta");
        assert_eq!(v["data"]["settings"]["check_interval_hours"], 12);

        // 部分更新：只改 mode，其余保持。
        let (s, v) = admin(
            &h,
            "PUT",
            "/update/settings",
            Some(json!({"mode": "manual"})),
        )
        .await;
        assert_eq!(s, 200);
        assert_eq!(v["data"]["settings"]["mode"], "manual");
        assert_eq!(v["data"]["settings"]["window"], "23:00-02:00");

        // 已落盘：用同一设置文件重新加载得到相同结果。
        let reloaded = crate::update::settings::Settings::load(
            &h.root,
            crate::update::settings::Settings {
                mode: Mode::Auto,
                window: "00:00-01:00".into(),
                channel: Channel::Stable,
                check_interval_hours: 1,
            },
        );
        assert_eq!(reloaded, h.state.updater.settings());
        assert_eq!(reloaded.channel, Channel::Beta);

        // 无效取值：400，且不改动现有设置。
        for bad in [
            json!({"window": "25:00-01:00"}),
            json!({"window": "03:00-03:00"}),
            json!({"window": "nonsense"}),
            json!({"check_interval_hours": 0}),
            json!({"check_interval_hours": 721}),
        ] {
            let (s, v) = admin(&h, "PUT", "/update/settings", Some(bad.clone())).await;
            assert_eq!((s, code(&v)), (400, "BAD_REQUEST"), "{bad}");
        }
        for bad in [
            json!({"mode": "sometimes"}),
            json!({"channel": "nightly"}),
            json!({"extra": 1}),
        ] {
            let (s, _) = admin(&h, "PUT", "/update/settings", Some(bad.clone())).await;
            assert!(s == 400 || s == 422, "{bad} -> {s}");
        }
        assert_eq!(h.state.updater.settings(), reloaded);
        let _ = std::fs::remove_dir_all(&h.root);
    }

    #[tokio::test]
    async fn openapi_lists_update_endpoints_only_at_the_new_paths() {
        let h = harness(true, None).await;
        let req = Request::builder()
            .uri("/openapi.json")
            .body(Body::empty())
            .unwrap();
        let resp = h.app.clone().oneshot(req).await.unwrap();
        let bytes = axum::body::to_bytes(resp.into_body(), 1 << 22)
            .await
            .unwrap();
        let spec: Value = serde_json::from_slice(&bytes).unwrap();
        let paths = &spec["paths"];
        assert!(paths["/api/v1/update"]["get"].is_object());
        assert!(paths["/api/v1/update/check"]["post"].is_object());
        assert!(paths["/api/v1/update/install"]["post"].is_object());
        assert!(paths["/api/v1/update/settings"]["put"].is_object());
        assert!(paths["/api/v1/admin/update"].is_null());
        let _ = std::fs::remove_dir_all(&h.root);
    }
}

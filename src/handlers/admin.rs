//! 运维端点：列出账户、软删除账户、还原账户。
//!
//! 这不是权限系统——没有管理员角色，只有一个共享口令（`ADMIN_PASSWORD`）
//! 外加「调用方必须来自本机 / 内网」的限制。两道关卡都由 `AdminGuard` 把守，
//! 且在读取请求体之前就完成。
//!
//! 注意反向代理场景下的局限：网关在前、未开 `TRUST_PROXY_HEADERS` 时，对端 IP 就是
//! 网关自己的回环地址，内网判定形同虚设（任何公网来访者看上去都是本机）。
//! 开启 `TRUST_PROXY_HEADERS` 后取 `X-Forwarded-For` 的**最后一跳**（受信代理追加的那一个，
//! 客户端自带的前缀不可信），再退到 `X-Real-IP`；此时公网用户来自公网地址，
//! 管理端点与「首个账户自动批准」都会按公网来源拒绝 / 不放行，须从内网或经 SSH 隧道访问。
//! 它是给局域网机器加的一层防护，不能替代口令本身。

use std::collections::HashMap;
use std::net::IpAddr;

use axum::extract::{FromRequestParts, Path, Query, State};
use axum::http::StatusCode;
use axum::http::request::Parts;

use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::models::chat::{AdminChatUnlinkResponse, AdminResetLinkResponse, ChatApp};
use crate::models::registration::RegistrationSettings;
use crate::models::user::{
    APPROVAL_APPROVED, APPROVAL_PENDING, APPROVAL_REJECTED, AdminActionResponse, AdminApproveDto,
    AdminDecisionResponse, AdminPurgeResponse, AdminRejectDto, AdminTargetDto, AdminUserItem,
    AdminUserListQuery, AdminUserListResponse, IdentityResponse, PROVIDER_PASSWORD,
};
use crate::openapi::ApiResponse;
use crate::services::approval_service::{self, Decision};
use crate::services::{admin_service, registration_service, usage_service, user_service};
use crate::state::AppState;

/// 管理端点守卫：功能开关 → 来源网段 → 共享口令，任一不过即拒。
pub struct AdminGuard;

impl FromRequestParts<AppState> for AdminGuard {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        // 未配置口令即视为功能未启用。仍返回 404（没开就当这条路由不存在，与既有行为一致），
        // 但带稳定错误码 `ADMIN_DISABLED`，前端据此与「路由不存在」区分。
        let Some(expected) = state
            .config
            .admin_password
            .as_deref()
            .filter(|s| !s.is_empty())
        else {
            return Err(AppError::Coded(
                StatusCode::NOT_FOUND,
                "ADMIN_DISABLED",
                "管理功能未启用（未配置 ADMIN_PASSWORD）".into(),
            ));
        };

        let ip = crate::logging::client_ip(
            &parts.headers,
            &parts.extensions,
            state.config.trust_proxy_headers,
        );
        let client = ip
            .map(|i| i.to_string())
            .unwrap_or_else(|| "unknown".into());
        if !ip.map(is_local).unwrap_or(false) {
            crate::audit!(
                warn,
                "admin.auth",
                "failure",
                reason = "remote_caller",
                client_ip = %client,
                "{}", crate::log_text!(AdminRemoteCaller)
            );
            state.chat.note_admin_auth_failure(&client).await;
            return Err(AppError::AdminNotLocal { client_ip: client });
        }

        let supplied = parts
            .headers
            .get("x-admin-password")
            .and_then(|v| v.to_str().ok());
        let Some(supplied) = supplied else {
            crate::audit!(
                warn,
                "admin.auth",
                "failure",
                reason = "missing_admin_password",
                "{}",
                crate::log_text!(AdminPasswordMissing)
            );
            state.chat.note_admin_auth_failure(&client).await;
            return Err(AppError::Coded(
                StatusCode::UNAUTHORIZED,
                "ADMIN_PASSWORD_REQUIRED",
                "需要管理口令".into(),
            ));
        };
        if !constant_time_eq(supplied.as_bytes(), expected.as_bytes()) {
            crate::audit!(
                warn,
                "admin.auth",
                "failure",
                reason = "bad_admin_password",
                "{}",
                crate::log_text!(AdminPasswordWrong)
            );
            state.chat.note_admin_auth_failure(&client).await;
            return Err(AppError::Coded(
                StatusCode::UNAUTHORIZED,
                "ADMIN_PASSWORD_INVALID",
                "管理口令错误".into(),
            ));
        }

        Ok(AdminGuard)
    }
}

/// 回环或 RFC1918 / ULA 私有地址。
pub(crate) fn is_local(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_loopback() || v4.is_private() || v4.is_link_local(),
        IpAddr::V6(v6) => {
            v6.is_loopback()
                // fc00::/7 唯一本地地址；std 的 is_unique_local 尚未稳定，自行判定。
                || (v6.segments()[0] & 0xfe00) == 0xfc00
                // fe80::/10 链路本地。
                || (v6.segments()[0] & 0xffc0) == 0xfe80
        }
    }
}

/// 定长比较，避免按字节提前返回而泄露口令前缀。
fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b) {
        diff |= x ^ y;
    }
    diff == 0
}

/// GET /admin/users — 列出账户（含已停用），用于定位要删除 / 还原 / 审批的对象。
/// `?status=pending|approved|rejected|all` 按审批状态过滤，默认 `all`。
#[utoipa::path(
    get,
    path = "/admin/users",
    tag = "admin",
    params(
        AdminUserListQuery,
        ("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）"),
    ),
    responses(
        (status = 200, description = "账户列表（含 approval_status、registered_ip、每账户的占用 bytes_files / bytes_trash / file_count / trash_file_count、已删除账户的 trash_expires_at），外加整盘 drive_total_bytes / drive_free_bytes", body = ApiResponse<AdminUserListResponse>),
        (status = 400, description = "status 取值无效", body = ErrorResponse),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "未配置 ADMIN_PASSWORD，功能未启用", body = ErrorResponse),
    )
)]
pub async fn list_users(
    State(state): State<AppState>,
    _guard: AdminGuard,
    Query(q): Query<AdminUserListQuery>,
) -> AppResult<ApiResponse<AdminUserListResponse>> {
    let status = match q.status.as_deref() {
        None | Some("all") => None,
        Some(s @ (APPROVAL_PENDING | APPROVAL_APPROVED | APPROVAL_REJECTED)) => Some(s),
        Some(_) => {
            return Err(AppError::BadRequest(
                "status 只能是 pending|approved|rejected|all".into(),
            ));
        }
    };
    let rows = user_service::list_all(&state.db, status).await?;
    let mut links = state.chat.chat_links().await?;
    // 一次 GROUP BY 聚合出全部账户的占用，再按 id 对号入座（没有逐账户扫描）。
    let usage = usage_service::breakdown(&state.db, &state.drive_manager).await?;
    let mut per_user: HashMap<String, (i64, i64, i64, i64)> = usage
        .items
        .into_iter()
        .map(|i| {
            (
                i.user_id,
                (
                    i.used_bytes,
                    i.trashed_bytes,
                    i.file_count,
                    i.trash_file_count,
                ),
            )
        })
        .collect();
    let items = rows
        .into_iter()
        .map(|(u, ids)| {
            let (bytes_files, bytes_trash, file_count, trash_file_count) =
                per_user.remove(&u.id).unwrap_or_default();
            AdminUserItem {
                chat_links: links.remove(&u.id).unwrap_or_default(),
                bytes_files,
                bytes_trash,
                file_count,
                trash_file_count,
                trash_expires_at: trash_expires_at(
                    u.deleted_at.as_deref(),
                    bytes_trash,
                    state.config.trash_retention_days,
                ),
                id: u.id,
                username: u.username,
                is_active: u.is_active != 0,
                deleted_at: u.deleted_at,
                created_at: u.created_at,
                approval_status: u.approval_status,
                approval_decided_at: u.approval_decided_at,
                approval_decided_by: u.approval_decided_by,
                approval_note: u.approval_note,
                registered_ip: u.registered_ip,
                identities: ids
                    .iter()
                    .filter(|i| i.provider != PROVIDER_PASSWORD)
                    .map(IdentityResponse::from)
                    .collect(),
            }
        })
        .collect();
    Ok(ApiResponse::new(AdminUserListResponse {
        items,
        drive_total_bytes: usage.volume_total_bytes,
        drive_free_bytes: usage.volume_available_bytes,
    }))
}

/// GET /admin/registration — 当前生效的注册模式（open / approval / closed）。
#[utoipa::path(
    get,
    path = "/admin/registration",
    tag = "admin",
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "当前生效的注册模式；库里没有存储值时，空盒子为 open、已有账户为 approval", body = ApiResponse<RegistrationSettings>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "未配置 ADMIN_PASSWORD，功能未启用", body = ErrorResponse),
    )
)]
pub async fn get_registration(
    State(state): State<AppState>,
    _guard: AdminGuard,
) -> AppResult<ApiResponse<RegistrationSettings>> {
    Ok(ApiResponse::new(RegistrationSettings {
        mode: registration_service::get(&state.db).await?,
    }))
}

/// PUT /admin/registration — 修改注册模式：立即生效，记审计，已配对的聊天管理员收到通知。
#[utoipa::path(
    put,
    path = "/admin/registration",
    tag = "admin",
    request_body = RegistrationSettings,
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "已保存的模式", body = ApiResponse<RegistrationSettings>),
        (status = 422, description = "mode 缺失或不是 open | approval | closed（`INVALID_BODY`）", body = ErrorResponse),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "未配置 ADMIN_PASSWORD，功能未启用", body = ErrorResponse),
    )
)]
pub async fn put_registration(
    State(state): State<AppState>,
    _guard: AdminGuard,
    ApiJson(dto): ApiJson<RegistrationSettings>,
) -> AppResult<ApiResponse<RegistrationSettings>> {
    let old = registration_service::set(&state.db, dto.mode).await?;
    crate::audit!(
        info,
        "admin.registration_mode",
        "success",
        actor = ADMIN_ENDPOINT,
        old = old.as_str(),
        new = dto.mode.as_str(),
        "{}",
        crate::log_text!(RegistrationModeChanged)
    );
    if old != dto.mode {
        state
            .chat
            .notify_registration_mode(old.as_str(), dto.mode.as_str())
            .await;
    }
    Ok(ApiResponse::new(dto))
}

/// 已删除账户随删除进回收站的文件何时被清理：`deleted_at` + 保留天数（与软删除时写入
/// `trash.expires_at` 的算法一致）。账户没被删除，或回收站已空，则没有「保留到」的日期。
fn trash_expires_at(
    deleted_at: Option<&str>,
    bytes_trash: i64,
    retention_days: i64,
) -> Option<String> {
    if bytes_trash == 0 {
        return None;
    }
    let at = chrono::DateTime::parse_from_rfc3339(deleted_at?).ok()?;
    Some((at + chrono::Duration::days(retention_days)).to_rfc3339())
}

/// 运维端点作为操作发起者记入审计的名字。
const ADMIN_ENDPOINT: &str = "admin-endpoint";

/// 管理端点调用审批服务时记在 `approval_decided_by` 里的决定者。
const DECIDED_BY: &str = ADMIN_ENDPOINT;

/// POST /admin/users/approve — 批准待批准（或改判已拒绝）的账户；已批准则幂等返回。
#[utoipa::path(
    post,
    path = "/admin/users/approve",
    tag = "admin",
    request_body = AdminApproveDto,
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "已批准（`changed=false` 表示本来就是已批准）", body = ApiResponse<AdminDecisionResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "账户不存在，或未配置 ADMIN_PASSWORD", body = ErrorResponse),
        (status = 409, description = "标识命中多个账户，请用 provider 指定；或账户状态不允许批准（含先前决定者）", body = ErrorResponse),
    )
)]
pub async fn approve_user(
    State(state): State<AppState>,
    _guard: AdminGuard,
    ApiJson(dto): ApiJson<AdminApproveDto>,
) -> AppResult<ApiResponse<AdminDecisionResponse>> {
    decide(
        &state,
        &dto.identifier,
        dto.provider.as_deref(),
        Decision::Approve,
        dto.note.as_deref(),
    )
    .await
}

/// POST /admin/users/reject — 拒绝待批准的账户；已拒绝则幂等返回，已批准则 409。
#[utoipa::path(
    post,
    path = "/admin/users/reject",
    tag = "admin",
    request_body = AdminRejectDto,
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "已拒绝（`changed=false` 表示本来就是已拒绝）", body = ApiResponse<AdminDecisionResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "账户不存在，或未配置 ADMIN_PASSWORD", body = ErrorResponse),
        (status = 409, description = "标识命中多个账户，请用 provider 指定；或账户已被批准（含先前决定者）", body = ErrorResponse),
    )
)]
pub async fn reject_user(
    State(state): State<AppState>,
    _guard: AdminGuard,
    ApiJson(dto): ApiJson<AdminRejectDto>,
) -> AppResult<ApiResponse<AdminDecisionResponse>> {
    decide(
        &state,
        &dto.identifier,
        dto.provider.as_deref(),
        Decision::Reject,
        dto.reason.as_deref(),
    )
    .await
}

async fn decide(
    state: &AppState,
    identifier: &str,
    provider: Option<&str>,
    decision: Decision,
    note: Option<&str>,
) -> AppResult<ApiResponse<AdminDecisionResponse>> {
    let target = user_service::find_any(&state.db, identifier.trim(), provider).await?;
    let decided =
        approval_service::decide(&state.db, &target.id, decision, DECIDED_BY, note, true).await?;
    let u = decided.user;
    Ok(ApiResponse::new(AdminDecisionResponse {
        user_id: u.id,
        username: u.username,
        approval_status: u.approval_status,
        changed: decided.changed,
        decided_at: u.approval_decided_at,
        decided_by: u.approval_decided_by,
    }))
}

/// POST /admin/users/{id}/reset-link — 为账户创建一次性密码重置链接（15 分钟，单次）。
///
/// 管理员既不选择也看不到密码：链接交给本人，由本人设置新密码。链接只在这次响应里出现。
#[utoipa::path(
    post,
    path = "/admin/users/{id}/reset-link",
    tag = "admin",
    params(
        ("id" = String, Path, description = "账户 id（来自 GET /admin/users）"),
        ("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）"),
    ),
    responses(
        (status = 200, description = "一次性链接；若本人绑定了聊天，聊天里会收到提示（不含链接）", body = ApiResponse<AdminResetLinkResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "账户不存在，或未配置 ADMIN_PASSWORD", body = ErrorResponse),
        (status = 409, description = "ACCOUNT_NOT_ACTIVE（待批准 / 已拒绝 / 已删除）或 NO_PASSWORD（只用第三方登录）", body = ErrorResponse),
    )
)]
pub async fn create_reset_link(
    State(state): State<AppState>,
    _guard: AdminGuard,
    Path(id): Path<String>,
) -> AppResult<ApiResponse<AdminResetLinkResponse>> {
    let user = user_service::get(&state.db, &id).await?;
    Ok(ApiResponse::new(
        state.chat.issue_admin_reset(&user, ADMIN_ENDPOINT).await?,
    ))
}

/// DELETE /admin/users/{id}/chat/{app} — 解除某成员在一个应用里的聊天绑定（与成员自己的「断开」是同一个断开）。
///
/// 别的应用里的绑定不受影响；最后一个绑定没了，该账户的「新设备需批准」才随之关闭（没有聊天就没法批准）；
/// 写审计；成员下次登录时在 `UserResponse.chat_unlinked_by_admin` 里看到提示。幂等：本来就没有绑定也成功。
#[utoipa::path(
    delete,
    path = "/admin/users/{id}/chat/{app}",
    tag = "admin",
    params(
        ("id" = String, Path, description = "账户 id（来自 GET /admin/users）"),
        ("app" = ChatApp, Path, description = "聊天应用：`telegram` | `line`"),
        ("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）"),
    ),
    responses(
        (status = 200, description = "已解除（`was_linked` 说明这次是否真的有绑定）", body = ApiResponse<AdminChatUnlinkResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "账户不存在，或未配置 ADMIN_PASSWORD", body = ErrorResponse),
    )
)]
pub async fn unlink_chat(
    State(state): State<AppState>,
    _guard: AdminGuard,
    Path((id, app)): Path<(String, String)>,
) -> AppResult<ApiResponse<AdminChatUnlinkResponse>> {
    let app: ChatApp = app
        .parse()
        .map_err(|_| AppError::BadRequest("app 只能是 telegram|line".into()))?;
    let user = user_service::get(&state.db, &id).await?;
    let was_linked = state
        .chat
        .admin_disconnect_member(&user.id, app, ADMIN_ENDPOINT)
        .await?;
    Ok(ApiResponse::new(AdminChatUnlinkResponse {
        user_id: user.id,
        app,
        was_linked,
    }))
}

/// POST /admin/users/delete — 软删除账户：文件全部进回收站，账户停用。
///
/// 用户行不会被物理删除，回收站清理任务到期后只清文件。
#[utoipa::path(
    post,
    path = "/admin/users/delete",
    tag = "admin",
    request_body = AdminTargetDto,
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "已删除", body = ApiResponse<AdminActionResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "账户不存在，或未配置 ADMIN_PASSWORD", body = ErrorResponse),
        (status = 409, description = "标识命中多个账户，请用 provider 指定；或账户已停用", body = ErrorResponse),
    )
)]
pub async fn delete_user(
    State(state): State<AppState>,
    _guard: AdminGuard,
    ApiJson(dto): ApiJson<AdminTargetDto>,
) -> AppResult<ApiResponse<AdminActionResponse>> {
    let target =
        user_service::find_any(&state.db, dto.identifier.trim(), dto.provider.as_deref()).await?;
    let (user, affected) = admin_service::delete_account(
        &state.db,
        state.config.trash_retention_days,
        &target,
        ADMIN_ENDPOINT,
    )
    .await?;

    Ok(ApiResponse::new(AdminActionResponse {
        user_id: user.id,
        username: user.username,
        affected_items: affected,
    }))
}

/// POST /admin/users/restore — 还原账户。
///
/// 只还原当初随删除一起进回收站的项目；用户自己先前删掉的东西保持原样。
/// 若保留期已过、文件被清理任务清走，则账户恢复为可用但内容为空。
#[utoipa::path(
    post,
    path = "/admin/users/restore",
    tag = "admin",
    request_body = AdminTargetDto,
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "已还原", body = ApiResponse<AdminActionResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "账户不存在，或未配置 ADMIN_PASSWORD", body = ErrorResponse),
        (status = 409, description = "标识命中多个账户，请用 provider 指定；或账户未被停用", body = ErrorResponse),
    )
)]
pub async fn restore_user(
    State(state): State<AppState>,
    _guard: AdminGuard,
    ApiJson(dto): ApiJson<AdminTargetDto>,
) -> AppResult<ApiResponse<AdminActionResponse>> {
    let target =
        user_service::find_any(&state.db, dto.identifier.trim(), dto.provider.as_deref()).await?;
    let (user, affected) =
        admin_service::restore_account(&state.db, &target, ADMIN_ENDPOINT).await?;

    Ok(ApiResponse::new(AdminActionResponse {
        user_id: user.id,
        username: user.username,
        affected_items: affected,
    }))
}

/// POST /admin/trash/purge — 立即清空某账户的回收站（物理删除，不等保留期）。
///
/// 为什么必须有这个端点：账户被 `/admin/users/delete` 停用后，它的令牌会被拒绝，
/// 于是它自己的 `DELETE /trash` 再也调不动——那批文件只能在盘上躺满保留期，
/// 等清理任务来收。确认不再需要该账户时，这里可以立刻把空间要回来。
///
/// 对未停用的账户同样可用，纯粹当作「腾空间」使用；只动回收站，不碰在用文件。
#[utoipa::path(
    post,
    path = "/admin/trash/purge",
    tag = "admin",
    request_body = AdminTargetDto,
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "已清空；返回删除项目数与释放字节数", body = ApiResponse<AdminPurgeResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "账户不存在，或未配置 ADMIN_PASSWORD", body = ErrorResponse),
        (status = 409, description = "标识命中多个账户，请用 provider 指定", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用，无法物理删除", body = ErrorResponse),
    )
)]
pub async fn purge_trash(
    State(state): State<AppState>,
    _guard: AdminGuard,
    ApiJson(dto): ApiJson<AdminTargetDto>,
) -> AppResult<ApiResponse<AdminPurgeResponse>> {
    let target =
        user_service::find_any(&state.db, dto.identifier.trim(), dto.provider.as_deref()).await?;

    let (count, bytes) = admin_service::purge_trash(
        &state.db,
        &state.drive_manager,
        &state.events,
        &target,
        ADMIN_ENDPOINT,
    )
    .await?;

    Ok(ApiResponse::new(AdminPurgeResponse {
        user_id: target.id,
        username: target.username,
        deleted_count: count as i64,
        freed_bytes: bytes as i64,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loopback_and_private_are_local() {
        for ip in [
            "127.0.0.1",
            "10.1.2.3",
            "192.168.1.5",
            "172.16.0.1",
            "172.31.255.254",
            "::1",
            "fd00::1",
        ] {
            assert!(is_local(ip.parse().unwrap()), "{ip} should be local");
        }
    }

    #[test]
    fn public_addresses_are_not_local() {
        for ip in ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2001:4860:4860::8888"] {
            assert!(!is_local(ip.parse().unwrap()), "{ip} should not be local");
        }
    }

    #[test]
    fn constant_time_eq_matches_only_identical() {
        assert!(constant_time_eq(b"secret", b"secret"));
        assert!(!constant_time_eq(b"secret", b"secreT"));
        assert!(!constant_time_eq(b"secret", b"secre"));
        assert!(!constant_time_eq(b"", b"x"));
    }
}

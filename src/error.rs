use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{FromRequest, FromRequestParts, OptionalFromRequest, Query, Request};
use axum::http::StatusCode;
use axum::http::request::Parts;
use axum::response::{IntoResponse, Response};
use serde::Serialize;
use serde::de::DeserializeOwned;
use utoipa::ToSchema;

/// 全局错误类型，统一映射为 HTTP 响应。
///
/// 线上响应格式：`{ "error": { "code": "...", "message": "..." } }`。
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("认证失败")]
    Unauthorized,

    /// 403，带可读原因（例如标识由 Google/Apple 托管、本地不可编辑）。
    #[error("{0}")]
    ForbiddenReason(String),

    /// 密码正确但账户尚待管理员批准。
    #[error("账户正在等待管理员批准")]
    AccountPending,

    /// 密码正确但账户申请已被拒绝。
    #[error("账户申请已被拒绝")]
    AccountRejected,

    #[error("当前不开放注册")]
    RegistrationClosed,

    /// 429：待批准队列已满，或同一来源注册过于频繁。
    #[error("{0}")]
    RegistrationBusy(String),

    /// 429：同一来源请求过于频繁（目前用于找回密码的 IP 限流）。
    #[error("{0}")]
    TooManyRequests(String),

    /// 429：公开链接的打包下载名额已满（见 `archive_service::MAX_PUBLIC_ARCHIVES`）。
    #[error("正在打包的下载太多，请稍后再试")]
    ArchiveBusy,

    /// 429：公开链接等着生成缩略图的请求已满（见 `thumbnail_service::PublicGate`）。
    #[error("正在生成的缩略图太多，请稍后再试")]
    ThumbnailBusy,

    #[error("资源不存在")]
    NotFound,

    /// 413：请求体超过 `MAX_UPLOAD_SIZE_MB`。
    #[error("请求体超过大小限制")]
    PayloadTooLarge,

    #[error("{0}")]
    BadRequest(String),

    /// 412：`If-Match` 与资源当前版本不一致（别处已改过）。
    #[error("文件已被修改，请刷新后再保存")]
    PreconditionFailed,

    /// 428：该端点必须带 `If-Match`。
    #[error("缺少 If-Match 请求头")]
    PreconditionRequired,

    /// 507：硬盘剩余空间不足以写入。写文件或写库时系统报「空间不足」也归到这里（见下面的 `From`）。
    #[error("硬盘剩余空间不足")]
    InsufficientStorage,

    /// 任意状态码 + 稳定错误码 + 可读原因：请求体 JSON 提取失败（`ApiJson`）、
    /// 管理口令缺失 / 错误等，前端据 `code` 区分。
    #[error("{2}")]
    Coded(StatusCode, &'static str, String),

    /// 403：管理端点只允许本机 / 内网调用。携带 Cloud Home 看到的调用方地址，
    /// 放进响应 `error.details.client_ip`（那是调用方自己的地址，便于排查反向代理）。
    #[error("管理端点仅允许本机或内网调用")]
    AdminNotLocal { client_ip: String },

    #[error("资源冲突: {0}")]
    Conflict(String),

    /// 409，带稳定的机器可读错误码（前端据此区分「有传输进行中，可强制」等情形）。
    #[error("{1}")]
    CodedConflict(&'static str, String),

    #[error("分享链接已过期")]
    Gone,

    #[error("外接硬盘不可用")]
    DriveUnavailable,

    /// 502：代理的上游服务（如高德）不可用。
    #[error("上游服务不可用")]
    BadGateway,

    #[error(transparent)]
    Database(sqlx::Error),

    #[error(transparent)]
    Io(std::io::Error),

    #[error(transparent)]
    Other(#[from] anyhow::Error),
}

/// SQLite 的主结果码 `SQLITE_FULL`：数据库写不下了。
const SQLITE_FULL: &str = "13";

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        let code = e.as_database_error().and_then(|d| d.code());
        if code.is_some_and(|c| c == SQLITE_FULL) {
            AppError::InsufficientStorage
        } else {
            AppError::Database(e)
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        use std::io::ErrorKind::{QuotaExceeded, StorageFull};
        match e.kind() {
            // ENOSPC 与 EDQUOT。
            StorageFull | QuotaExceeded => AppError::InsufficientStorage,
            _ => AppError::Io(e),
        }
    }
}

impl AppError {
    /// 按变体分级记录日志。
    ///
    /// `Unauthorized`/`ForbiddenReason` 刻意不在此记录——这里没有 `AuthUser`，
    /// 记下来也是匿名、无上下文的一行；它们已在真正产生处（`auth/extractor.rs`、
    /// `auth/jwt.rs`）带着真实身份记录过了，
    /// 此处再记一遍只会造成重复。
    fn log(&self) {
        match self {
            AppError::Database(_) | AppError::Io(_) | AppError::Other(_) => {
                // Debug（`?`）而非 Display（`%`）：Other(anyhow::Error) 的 Debug
                // 会打印完整 "Caused by:" 链，Display 只有最外层一句。
                tracing::error!(error = ?self, "{}", crate::log_text!(ErrInternal));
            }
            AppError::DriveUnavailable => {
                tracing::warn!(
                    reason = "drive_unavailable",
                    "{}",
                    crate::log_text!(ErrDriveUnavailable)
                );
            }
            AppError::InsufficientStorage => {
                tracing::warn!(reason = "drive_full", "{}", crate::log_text!(ErrRejected));
            }
            AppError::Conflict(_)
            | AppError::CodedConflict(..)
            | AppError::Gone
            | AppError::AccountPending
            | AppError::AccountRejected
            | AppError::RegistrationClosed
            | AppError::RegistrationBusy(_)
            | AppError::TooManyRequests(_)
            | AppError::ArchiveBusy
            | AppError::ThumbnailBusy => {
                tracing::debug!(error = %self, "{}", crate::log_text!(ErrConflict));
            }
            AppError::NotFound
            | AppError::PayloadTooLarge
            | AppError::BadRequest(_)
            | AppError::PreconditionFailed
            | AppError::PreconditionRequired
            | AppError::BadGateway
            | AppError::Coded(..) => {
                tracing::debug!(error = %self, "{}", crate::log_text!(ErrRejected));
            }
            AppError::Unauthorized
            | AppError::ForbiddenReason(_)
            | AppError::AdminNotLocal { .. } => {}
        }
    }

    fn parts(&self) -> (StatusCode, &'static str) {
        match self {
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "UNAUTHORIZED"),
            AppError::ForbiddenReason(_) => (StatusCode::FORBIDDEN, "FORBIDDEN"),
            AppError::AccountPending => (StatusCode::FORBIDDEN, "ACCOUNT_PENDING"),
            AppError::AccountRejected => (StatusCode::FORBIDDEN, "ACCOUNT_REJECTED"),
            AppError::RegistrationClosed => (StatusCode::FORBIDDEN, "REGISTRATION_CLOSED"),
            AppError::RegistrationBusy(_) => (StatusCode::TOO_MANY_REQUESTS, "REGISTRATION_BUSY"),
            AppError::TooManyRequests(_) => (StatusCode::TOO_MANY_REQUESTS, "RATE_LIMITED"),
            AppError::ArchiveBusy => (StatusCode::TOO_MANY_REQUESTS, "ARCHIVE_BUSY"),
            AppError::ThumbnailBusy => (StatusCode::TOO_MANY_REQUESTS, "THUMBNAIL_BUSY"),
            AppError::NotFound => (StatusCode::NOT_FOUND, "NOT_FOUND"),
            AppError::PayloadTooLarge => (StatusCode::PAYLOAD_TOO_LARGE, "PAYLOAD_TOO_LARGE"),
            AppError::BadRequest(_) => (StatusCode::BAD_REQUEST, "BAD_REQUEST"),
            AppError::PreconditionFailed => {
                (StatusCode::PRECONDITION_FAILED, "PRECONDITION_FAILED")
            }
            AppError::PreconditionRequired => {
                (StatusCode::PRECONDITION_REQUIRED, "PRECONDITION_REQUIRED")
            }
            AppError::InsufficientStorage => {
                (StatusCode::INSUFFICIENT_STORAGE, "INSUFFICIENT_STORAGE")
            }
            AppError::Coded(status, code, _) => (*status, code),
            AppError::AdminNotLocal { .. } => (StatusCode::FORBIDDEN, "ADMIN_NOT_LOCAL"),
            AppError::Conflict(_) => (StatusCode::CONFLICT, "CONFLICT"),
            AppError::CodedConflict(code, _) => (StatusCode::CONFLICT, code),
            AppError::Gone => (StatusCode::GONE, "GONE"),
            AppError::BadGateway => (StatusCode::BAD_GATEWAY, "BAD_GATEWAY"),
            AppError::DriveUnavailable => (StatusCode::SERVICE_UNAVAILABLE, "DRIVE_UNAVAILABLE"),
            AppError::Database(_) | AppError::Io(_) | AppError::Other(_) => {
                (StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL_ERROR")
            }
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code) = self.parts();
        self.log();

        let message = match &self {
            AppError::Database(_) | AppError::Io(_) | AppError::Other(_) => {
                "服务器内部错误".to_string()
            }
            other => other.to_string(),
        };

        let details = match &self {
            AppError::AdminNotLocal { client_ip } => {
                Some(serde_json::json!({ "client_ip": client_ip }))
            }
            _ => None,
        };
        let body = Json(ErrorResponse {
            error: ErrorDetail {
                code: code.to_string(),
                message,
                details,
            },
        });

        let mut response = (status, body).into_response();
        let retry_after = match self {
            AppError::ArchiveBusy => Some("30"),
            AppError::ThumbnailBusy => Some("5"),
            _ => None,
        };
        if let Some(seconds) = retry_after {
            response.headers_mut().insert(
                axum::http::header::RETRY_AFTER,
                axum::http::HeaderValue::from_static(seconds),
            );
        }
        response
    }
}

/// 请求体 JSON 提取器：替换 `axum::Json` 作为入参，
/// 所有提取失败都走统一错误信封，而不是 axum 默认的 `text/plain`。
///
/// 错误码：语法错 `INVALID_JSON`(400)、类型/字段错 `INVALID_BODY`(422)、
/// 缺少或错误的 Content-Type `UNSUPPORTED_MEDIA_TYPE`(415)、过大 `PAYLOAD_TOO_LARGE`(413)。
pub struct ApiJson<T>(pub T);

/// 查询参数提取器：和 [`ApiJson`] 一样，解析失败走统一错误信封。
pub struct ApiQuery<T>(pub T);

impl<S, T> FromRequestParts<S> for ApiQuery<T>
where
    T: DeserializeOwned,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, AppError> {
        Query::<T>::from_request_parts(parts, state)
            .await
            .map(|Query(q)| Self(q))
            .map_err(|_| AppError::BadRequest("查询参数不合法".into()))
    }
}

impl From<JsonRejection> for AppError {
    fn from(rej: JsonRejection) -> Self {
        let (code, message) = match &rej {
            JsonRejection::JsonSyntaxError(_) => ("INVALID_JSON", "请求体不是合法的 JSON"),
            JsonRejection::JsonDataError(_) => ("INVALID_BODY", "请求体字段缺失或类型不正确"),
            JsonRejection::MissingJsonContentType(_) => (
                "UNSUPPORTED_MEDIA_TYPE",
                "Content-Type 必须是 application/json",
            ),
            _ if rej.status() == StatusCode::PAYLOAD_TOO_LARGE => {
                return AppError::PayloadTooLarge;
            }
            _ => ("INVALID_BODY", "无法读取请求体"),
        };
        AppError::Coded(rej.status(), code, message.to_string())
    }
}

impl<S, T> FromRequest<S> for ApiJson<T>
where
    Json<T>: FromRequest<S, Rejection = JsonRejection>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request(req: Request, state: &S) -> Result<Self, AppError> {
        Ok(Self(Json::<T>::from_request(req, state).await?.0))
    }
}

/// 请求体可选的端点用：没有 Content-Type 视为未提供，其余失败同样走信封。
impl<S, T> OptionalFromRequest<S> for ApiJson<T>
where
    Json<T>: OptionalFromRequest<S, Rejection = JsonRejection>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request(req: Request, state: &S) -> Result<Option<Self>, AppError> {
        Ok(
            <Json<T> as OptionalFromRequest<S>>::from_request(req, state)
                .await?
                .map(|j| Self(j.0)),
        )
    }
}

pub type AppResult<T> = Result<T, AppError>;

#[cfg(test)]
mod tests {
    #[test]
    fn running_out_of_space_is_insufficient_storage() {
        // ENOSPC 在 macOS 与 Linux 上都是 28；EDQUOT 两边不同。
        let quota = if cfg!(target_os = "macos") { 69 } else { 122 };
        for errno in [28, quota] {
            let e = AppError::from(std::io::Error::from_raw_os_error(errno));
            assert!(matches!(e, AppError::InsufficientStorage), "{errno}: {e:?}");
        }
        let other = AppError::from(std::io::Error::from(std::io::ErrorKind::PermissionDenied));
        assert!(matches!(other, AppError::Io(_)), "{other:?}");
    }

    /// 用页数上限让 SQLite 真的报 `SQLITE_FULL`。
    #[tokio::test]
    async fn a_full_database_is_insufficient_storage() {
        let db = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        for sql in ["CREATE TABLE t (b BLOB)", "PRAGMA max_page_count = 4"] {
            sqlx::query(sql).execute(&db).await.unwrap();
        }
        let e = sqlx::query("INSERT INTO t VALUES (zeroblob(100000))")
            .execute(&db)
            .await
            .unwrap_err();
        let e = AppError::from(e);
        assert!(matches!(e, AppError::InsufficientStorage), "{e:?}");

        let e = sqlx::query("SELECT nothing")
            .execute(&db)
            .await
            .unwrap_err();
        let e = AppError::from(e);
        assert!(matches!(e, AppError::Database(_)), "{e:?}");
    }

    use super::*;

    #[test]
    fn approval_errors_have_stable_codes() {
        for (err, status, code) in [
            (AppError::AccountPending, 403, "ACCOUNT_PENDING"),
            (AppError::AccountRejected, 403, "ACCOUNT_REJECTED"),
            (AppError::RegistrationClosed, 403, "REGISTRATION_CLOSED"),
            (
                AppError::RegistrationBusy("x".into()),
                429,
                "REGISTRATION_BUSY",
            ),
            (
                AppError::CodedConflict("UPDATE_X", "x".into()),
                409,
                "UPDATE_X",
            ),
            (AppError::TooManyRequests("x".into()), 429, "RATE_LIMITED"),
            (AppError::ArchiveBusy, 429, "ARCHIVE_BUSY"),
            (AppError::ThumbnailBusy, 429, "THUMBNAIL_BUSY"),
            (AppError::PayloadTooLarge, 413, "PAYLOAD_TOO_LARGE"),
            (
                AppError::Coded(StatusCode::BAD_REQUEST, "INVALID_JSON", "x".into()),
                400,
                "INVALID_JSON",
            ),
        ] {
            let (s, c) = err.parts();
            assert_eq!((s.as_u16(), c), (status, code));
        }
    }
}

/// 错误响应体中 `error` 字段的内容。
#[derive(Debug, Serialize, ToSchema)]
pub struct ErrorDetail {
    pub code: String,
    pub message: String,
    /// 个别错误码附带的结构化信息（如 `ADMIN_NOT_LOCAL` 的 `client_ip`）；多数错误没有。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<serde_json::Value>,
}

/// 统一错误响应体：`{ "error": { "code": "...", "message": "..." } }`。
#[derive(Debug, Serialize, ToSchema)]
pub struct ErrorResponse {
    pub error: ErrorDetail,
}

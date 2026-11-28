//! 照片流端点：当前账户所有资料夹里的图片，按拍摄时间倒序、游标分页。

use axum::extract::{Query, State};
use chrono::NaiveDate;
use serde::Deserialize;
use utoipa::IntoParams;

use crate::auth::AuthUser;
use crate::error::{AppError, AppResult, ErrorResponse};
use crate::openapi::ApiResponse;
use crate::services::photo_service::{self, PhotoFilter, PhotoPage, Timeline};
use crate::state::AppState;

#[derive(Debug, Deserialize, IntoParams)]
pub struct PhotosQuery {
    /// 上一页响应里的 `next_cursor`；缺省为从最新一张开始。
    pub cursor: Option<String>,
    /// 每页条数，缺省 100，最大 500。
    pub limit: Option<i64>,
    /// 起始日期（含），`YYYY-MM-DD`。
    pub from: Option<String>,
    /// 截止日期（含），`YYYY-MM-DD`。
    pub to: Option<String>,
    /// 只看某个资料夹（含其子资料夹）。
    pub folder: Option<String>,
}

fn build_filter(
    from: Option<&str>,
    to: Option<&str>,
    folder: Option<String>,
) -> AppResult<PhotoFilter> {
    Ok(PhotoFilter {
        from: parse_date("from", from)?,
        to: parse_date("to", to)?,
        folder: folder.filter(|f| !f.is_empty()),
    })
}

fn parse_date(name: &str, v: Option<&str>) -> AppResult<Option<NaiveDate>> {
    v.map(|s| {
        NaiveDate::parse_from_str(s, "%Y-%m-%d")
            .map_err(|_| AppError::BadRequest(format!("{name} 必须是 YYYY-MM-DD")))
    })
    .transpose()
}

/// GET /photos
#[utoipa::path(
    get,
    path = "/photos",
    tag = "photos",
    params(PhotosQuery),
    responses(
        (status = 200, description = "照片流（最新在前）", body = ApiResponse<PhotoPage>),
        (status = 400, description = "参数无效（cursor、日期、folder 不是资料夹）", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "folder 不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<PhotosQuery>,
) -> AppResult<ApiResponse<PhotoPage>> {
    let filter = build_filter(q.from.as_deref(), q.to.as_deref(), q.folder)?;
    let page = photo_service::list(
        &state.db,
        &user.user_id,
        &filter,
        q.cursor.as_deref(),
        q.limit.unwrap_or(photo_service::DEFAULT_LIMIT),
    )
    .await?;
    Ok(ApiResponse::new(page))
}

/// `GET /photos/timeline` 的查询参数：与 `GET /photos` 的筛选一致，没有分页。
#[derive(Debug, Deserialize, IntoParams)]
pub struct TimelineQuery {
    /// 起始日期（含），`YYYY-MM-DD`。
    pub from: Option<String>,
    /// 截止日期（含），`YYYY-MM-DD`。
    pub to: Option<String>,
    /// 只看某个资料夹（含其子资料夹）。
    pub folder: Option<String>,
}

/// GET /photos/timeline
#[utoipa::path(
    get,
    path = "/photos/timeline",
    tag = "photos",
    params(TimelineQuery),
    responses(
        (status = 200, description = "按日期统计的照片数（最新在前）", body = ApiResponse<Timeline>),
        (status = 400, description = "参数无效（日期、folder 不是资料夹）", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "folder 不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn timeline(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<TimelineQuery>,
) -> AppResult<ApiResponse<Timeline>> {
    let filter = build_filter(q.from.as_deref(), q.to.as_deref(), q.folder)?;
    Ok(ApiResponse::new(
        photo_service::timeline(&state.db, &user.user_id, &filter).await?,
    ))
}

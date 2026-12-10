//! 照片流端点：当前账户所有资料夹里的图片，按拍摄时间倒序、游标分页。

use axum::extract::{Query, State};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

use crate::auth::AuthUser;
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::openapi::ApiResponse;
use crate::places::Lang;
use crate::services::collection_service;
use crate::services::explore_service::{self, Duplicates, Explore};
use crate::services::photo_service::{
    self, Bbox, Category, HiddenMode, MapsChoice, PhotoFilter, PhotoItem, PhotoPage,
    PhotosSettings, Timeline,
};
use crate::services::place_service::{self, MapPoints, PlaceGroups};
use crate::state::AppState;

/// `GET /photos` 与 `GET /photos/timeline` 共用的查询参数（时间线忽略 `cursor` 与 `limit`）。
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
    /// 机型，取 `GET /photos/explore` 里 `cameras` 的名称。
    pub camera: Option<String>,
    /// 地点，取 `GET /photos/explore` 里 `places` 的名称。
    pub place: Option<String>,
    /// 国家代码（两位大写字母，取 `GET /photos/places` 里的 `country`），匹配该国所有城市。
    pub country: Option<String>,
    /// 为 true 时只看没有地点的照片（`GET /photos/places` 里的 `no_location` 分组）。
    pub no_place: Option<bool>,
    /// 自动分类：`on_this_day`、`screenshots`、`panoramas`、`animated`、`large`。
    pub category: Option<String>,
    /// 为 true 时只看收藏。
    pub favorite: Option<bool>,
    /// 为 `only` 时只看被隐藏的照片（「已隐藏」视图）；缺省不含它们。
    pub hidden: Option<String>,
    /// 相册 id：手动相册按相册内顺序列出成员，智能相册按保存的条件；
    /// 给出时其余筛选参数（日期、机型等）不再生效。
    pub album: Option<String>,
    /// 地图视口 `west,south,east,north`（WGS-84 度）：只要 GPS 落在框内的照片；
    /// `west > east` 表示框跨过 180° 经线。
    pub bbox: Option<String>,
}

async fn build_filter(state: &AppState, owner_id: &str, q: &PhotosQuery) -> AppResult<PhotoFilter> {
    if let Some(album) = q.album.as_deref().filter(|a| !a.is_empty()) {
        return collection_service::album_filter(&state.db, owner_id, album).await;
    }
    Ok(PhotoFilter {
        from: parse_date("from", q.from.as_deref())?,
        to: parse_date("to", q.to.as_deref())?,
        folder: q.folder.clone().filter(|f| !f.is_empty()),
        camera: q.camera.clone().filter(|c| !c.is_empty()),
        place: q.place.clone().filter(|p| !p.is_empty()),
        country: q
            .country
            .clone()
            .filter(|c| !c.is_empty())
            .map(|c| {
                if c.len() == 2 && c.bytes().all(|b| b.is_ascii_uppercase()) {
                    Ok(c)
                } else {
                    Err(AppError::BadRequest(
                        "country 必须是两位大写国家代码".into(),
                    ))
                }
            })
            .transpose()?,
        no_place: q.no_place.unwrap_or(false),
        category: q
            .category
            .as_deref()
            .filter(|c| !c.is_empty())
            .map(Category::parse)
            .transpose()?,
        bbox: q
            .bbox
            .as_deref()
            .filter(|b| !b.is_empty())
            .map(Bbox::parse)
            .transpose()?,
        favorite: q.favorite.unwrap_or(false),
        hidden: match q.hidden.as_deref() {
            None | Some("") => HiddenMode::Exclude,
            Some("only") => HiddenMode::Only,
            Some(_) => return Err(AppError::BadRequest("hidden 只能是 only".into())),
        },
        ..PhotoFilter::default()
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
        (status = 400, description = "参数无效（cursor、日期、category、hidden、bbox、folder 不是资料夹）", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "folder 或 album 不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<PhotosQuery>,
    lang: Lang,
) -> AppResult<ApiResponse<PhotoPage>> {
    let filter = build_filter(&state, &user.user_id, &q).await?;
    let page = photo_service::list(
        &state.db,
        &user.user_id,
        &filter,
        q.cursor.as_deref(),
        q.limit.unwrap_or(photo_service::DEFAULT_LIMIT),
        lang,
    )
    .await?;
    Ok(ApiResponse::new(page))
}

/// GET /photos/timeline
#[utoipa::path(
    get,
    path = "/photos/timeline",
    tag = "photos",
    params(PhotosQuery),
    responses(
        (status = 200, description = "按日期统计的照片数（最新在前）", body = ApiResponse<Timeline>),
        (status = 400, description = "参数无效（日期、bbox、folder 不是资料夹）", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "folder 或 album 不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn timeline(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<PhotosQuery>,
) -> AppResult<ApiResponse<Timeline>> {
    let filter = build_filter(&state, &user.user_id, &q).await?;
    Ok(ApiResponse::new(
        photo_service::timeline(&state.db, &user.user_id, &filter).await?,
    ))
}

/// `GET /photos/count` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct PhotoCount {
    pub total: i64,
}

/// GET /photos/count
#[utoipa::path(
    get,
    path = "/photos/count",
    tag = "photos",
    params(PhotosQuery),
    responses(
        (status = 200, description = "满足同样筛选条件的照片总数（忽略 cursor 与 limit）", body = ApiResponse<PhotoCount>),
        (status = 400, description = "参数无效（日期、category、hidden、bbox、folder 不是资料夹）", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "folder 或 album 不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn count(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<PhotosQuery>,
) -> AppResult<ApiResponse<PhotoCount>> {
    let filter = build_filter(&state, &user.user_id, &q).await?;
    Ok(ApiResponse::new(PhotoCount {
        total: photo_service::count(&state.db, &user.user_id, &filter).await?,
    }))
}

/// `PATCH /me/photos-settings` 请求体。
#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdatePhotosSettingsDto {
    /// 新上传是否按 `YYYY/MM` 归档到 Photos 文件夹的子资料夹；缺省不改。
    pub organize_by_month: Option<bool>,
    /// 地图服务商：`google`、`amap` 或 `unset`（清除选择，回到按语言的默认值）；缺省不改。
    /// 选了一个当前没配置的服务商也会存下，`GET /maps/config` 的 `effective_provider` 会忽略它。
    pub maps_provider: Option<MapsChoice>,
}

/// GET /me/photos-settings
#[utoipa::path(
    get,
    path = "/me/photos-settings",
    tag = "photos",
    responses(
        (status = 200, description = "当前账户的 Photos 上传设置", body = ApiResponse<PhotosSettings>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn get_settings(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<PhotosSettings>> {
    Ok(ApiResponse::new(
        photo_service::get_settings(&state.db, &user.user_id).await?,
    ))
}

/// PATCH /me/photos-settings
#[utoipa::path(
    patch,
    path = "/me/photos-settings",
    tag = "photos",
    request_body = UpdatePhotosSettingsDto,
    responses(
        (status = 200, description = "已保存，返回最新设置", body = ApiResponse<PhotosSettings>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn update_settings(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<UpdatePhotosSettingsDto>,
) -> AppResult<ApiResponse<PhotosSettings>> {
    let mut settings = None;
    if let Some(on) = dto.organize_by_month {
        settings = Some(photo_service::set_organize_by_month(&state.db, &user.user_id, on).await?);
        crate::audit!(
            info,
            "photos.settings",
            "success",
            organize_by_month = on,
            "{}",
            crate::log_text!(PhotosSettingsChanged)
        );
    }
    if let Some(choice) = dto.maps_provider {
        settings = Some(photo_service::set_maps_choice(&state.db, &user.user_id, choice).await?);
        crate::audit!(
            info,
            "photos.settings",
            "success",
            maps_provider = choice.as_str(),
            "{}",
            crate::log_text!(PhotosSettingsChanged)
        );
    }
    let settings = match settings {
        Some(s) => s,
        None => photo_service::get_settings(&state.db, &user.user_id).await?,
    };
    Ok(ApiResponse::new(settings))
}

/// GET /photos/explore
#[utoipa::path(
    get,
    path = "/photos/explore",
    tag = "photos",
    responses(
        (status = 200, description = "自动分类、机型、地点、资料夹的计数与封面（只含有照片的项）", body = ApiResponse<Explore>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn explore(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<Explore>> {
    Ok(ApiResponse::new(
        explore_service::explore(&state.db, &user.user_id).await?,
    ))
}

/// GET /photos/duplicates
#[utoipa::path(
    get,
    path = "/photos/duplicates",
    tag = "photos",
    responses(
        (status = 200, description = "内容完全相同的照片分组（只读：服务端从不自动删除，用户确认后用 DELETE /files/{id} 移入回收站）", body = ApiResponse<Duplicates>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn duplicates(
    State(state): State<AppState>,
    user: AuthUser,
    lang: Lang,
) -> AppResult<ApiResponse<Duplicates>> {
    Ok(ApiResponse::new(
        explore_service::duplicates(&state.db, &user.user_id, lang).await?,
    ))
}

/// `GET /photos/largest` 的查询参数。
#[derive(Debug, Deserialize, IntoParams)]
pub struct LargestQuery {
    /// 条数，缺省 50，最大 200。
    pub limit: Option<i64>,
}

/// GET /photos/largest
#[utoipa::path(
    get,
    path = "/photos/largest",
    tag = "photos",
    params(LargestQuery),
    responses(
        (status = 200, description = "占空间最大的照片，大的在前", body = ApiResponse<Vec<PhotoItem>>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn largest(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<LargestQuery>,
    lang: Lang,
) -> AppResult<ApiResponse<Vec<PhotoItem>>> {
    Ok(ApiResponse::new(
        explore_service::largest(
            &state.db,
            &user.user_id,
            q.limit.unwrap_or(explore_service::DEFAULT_LARGEST),
            lang,
        )
        .await?,
    ))
}

/// GET /photos/places
#[utoipa::path(
    get,
    path = "/photos/places",
    tag = "photos",
    params(PhotosQuery),
    responses(
        (status = 200, description = "按国家 → 城市分组的照片数与封面：国家与城市都按照片数从多到少；没有地点的照片在 `no_location`。组内照片用 `GET /photos?country=` / `?place=` / `?no_place=true` 取（最新在前）", body = ApiResponse<PlaceGroups>),
        (status = 400, description = "参数无效（日期、category、hidden、country、folder 不是资料夹）", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "folder 或 album 不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn places(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<PhotosQuery>,
    lang: Lang,
) -> AppResult<ApiResponse<PlaceGroups>> {
    let filter = build_filter(&state, &user.user_id, &q).await?;
    Ok(ApiResponse::new(
        place_service::groups(&state.db, &user.user_id, &filter, lang).await?,
    ))
}

/// GET /photos/map
#[utoipa::path(
    get,
    path = "/photos/map",
    tag = "photos",
    params(PhotosQuery),
    responses(
        (status = 200, description = "有 GPS 的照片坐标（最新在前，最多 20000 个，超出 `truncated` 为 true）。只返回当前账户自己的照片；忽略 cursor 与 limit", body = ApiResponse<MapPoints>),
        (status = 400, description = "参数无效（日期、category、hidden、country、folder 不是资料夹）", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "folder 或 album 不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn map(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<PhotosQuery>,
) -> AppResult<ApiResponse<MapPoints>> {
    let filter = build_filter(&state, &user.user_id, &q).await?;
    Ok(ApiResponse::new(
        place_service::map_points(&state.db, &user.user_id, &filter).await?,
    ))
}

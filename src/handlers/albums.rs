//! 照片合集端点：相册、智能相册、收藏、隐藏，以及资料夹「不在照片中显示」开关。
//!
//! 相册是虚拟的：加入不移动文件，删除相册不删照片。所有操作限定当前账户，
//! 别人的相册或照片 id 一律 404。每次变更写审计日志并推 SSE `photos.changed`。

use axum::extract::{Path, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::auth::AuthUser;
use crate::error::{ApiJson, AppResult, ErrorResponse};
use crate::models::event::{ChangeKind, FileChangeEvent};
use crate::models::file::FileResponse;
use crate::openapi::ApiResponse;
use crate::services::collection_service::{self, Album, Mark, SmartFilter};
use crate::state::AppState;

/// 新建相册。带 `filter` 为智能相册（保存的筛选条件，内容自动更新），否则为空的手动相册。
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateAlbumDto {
    pub name: String,
    pub filter: Option<SmartFilter>,
}

/// 改名；智能相册还可以换筛选条件。
#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateAlbumDto {
    pub name: Option<String>,
    pub filter: Option<SmartFilter>,
}

/// 一批照片 id（1 到 1000 个）。
#[derive(Debug, Deserialize, ToSchema)]
pub struct FileIdsDto {
    pub file_ids: Vec<String>,
}

/// 指定封面；`file_id` 为 null 恢复为「第一张」。
#[derive(Debug, Deserialize, ToSchema)]
pub struct CoverDto {
    pub file_id: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct HideFolderDto {
    pub hidden: bool,
}

/// 实际发生变化的条数（已存在的加入、不存在的移除不计）。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChangedCount {
    pub changed: u64,
}

/// GET /photos/albums
#[utoipa::path(
    get,
    path = "/photos/albums",
    tag = "photos",
    responses(
        (status = 200, description = "当前账户的全部相册（含智能相册），最近创建的在前", body = ApiResponse<Vec<Album>>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<Vec<Album>>> {
    Ok(ApiResponse::new(
        collection_service::list_albums(&state.db, &user.user_id).await?,
    ))
}

/// POST /photos/albums
#[utoipa::path(
    post,
    path = "/photos/albums",
    tag = "photos",
    request_body = CreateAlbumDto,
    responses(
        (status = 201, description = "相册已创建", body = ApiResponse<Album>),
        (status = 400, description = "名称或筛选条件无效", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "筛选条件里的资料夹不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<CreateAlbumDto>,
) -> AppResult<(StatusCode, ApiResponse<Album>)> {
    let album =
        collection_service::create_album(&state.db, &user.user_id, &dto.name, dto.filter.as_ref())
            .await?;
    crate::audit!(info, "album.create", "success", album_id = %album.id, kind = %album.kind, "{}", crate::log_text!(AlbumCreated));
    state.events.notify_photos(&user.user_id, "albums", None);
    Ok((StatusCode::CREATED, ApiResponse::new(album)))
}

/// GET /photos/albums/{id}
#[utoipa::path(
    get,
    path = "/photos/albums/{id}",
    tag = "photos",
    params(("id" = String, Path, description = "相册 id")),
    responses(
        (status = 200, description = "相册信息（数量与封面按当前可见照片计算）", body = ApiResponse<Album>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "相册不存在或不属于当前账户", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> AppResult<ApiResponse<Album>> {
    Ok(ApiResponse::new(
        collection_service::get_album(&state.db, &user.user_id, &id).await?,
    ))
}

/// PATCH /photos/albums/{id}
#[utoipa::path(
    patch,
    path = "/photos/albums/{id}",
    tag = "photos",
    params(("id" = String, Path, description = "相册 id")),
    request_body = UpdateAlbumDto,
    responses(
        (status = 200, description = "已更新", body = ApiResponse<Album>),
        (status = 400, description = "名称或筛选条件无效；手动相册不能带 filter", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "相册不存在或不属于当前账户", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn update(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    ApiJson(dto): ApiJson<UpdateAlbumDto>,
) -> AppResult<ApiResponse<Album>> {
    let album = collection_service::update_album(
        &state.db,
        &user.user_id,
        &id,
        dto.name.as_deref(),
        dto.filter.as_ref(),
    )
    .await?;
    crate::audit!(info, "album.update", "success", album_id = %album.id, "{}", crate::log_text!(AlbumUpdated));
    state.events.notify_photos(&user.user_id, "albums", None);
    Ok(ApiResponse::new(album))
}

/// DELETE /photos/albums/{id}
#[utoipa::path(
    delete,
    path = "/photos/albums/{id}",
    tag = "photos",
    params(("id" = String, Path, description = "相册 id")),
    responses(
        (status = 204, description = "相册已删除；其中的照片原样保留"),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "相册不存在或不属于当前账户", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    collection_service::delete_album(&state.db, &user.user_id, &id).await?;
    crate::audit!(info, "album.delete", "success", album_id = %id, "{}", crate::log_text!(AlbumDeleted));
    state.events.notify_photos(&user.user_id, "albums", None);
    Ok(StatusCode::NO_CONTENT)
}

/// POST /photos/albums/{id}/items
#[utoipa::path(
    post,
    path = "/photos/albums/{id}/items",
    tag = "photos",
    params(("id" = String, Path, description = "手动相册 id")),
    request_body = FileIdsDto,
    responses(
        (status = 200, description = "已加入（不移动、不复制文件；已在相册里的忽略，新成员排在最后）", body = ApiResponse<ChangedCount>),
        (status = 400, description = "id 数量不在 1 到 1000，或相册是智能相册", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "相册不存在，或有 id 不是当前账户的图片", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn add_items(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    ApiJson(dto): ApiJson<FileIdsDto>,
) -> AppResult<ApiResponse<ChangedCount>> {
    let changed =
        collection_service::add_items(&state.db, &user.user_id, &id, &dto.file_ids).await?;
    crate::audit!(info, "album.add", "success", album_id = %id, count = changed, "{}", crate::log_text!(AlbumPhotosAdded));
    state
        .events
        .notify_photos(&user.user_id, "album", Some(&id));
    Ok(ApiResponse::new(ChangedCount { changed }))
}

/// DELETE /photos/albums/{id}/items
#[utoipa::path(
    delete,
    path = "/photos/albums/{id}/items",
    tag = "photos",
    params(("id" = String, Path, description = "手动相册 id")),
    request_body = FileIdsDto,
    responses(
        (status = 200, description = "已从相册移除（只删成员关系，文件不动）", body = ApiResponse<ChangedCount>),
        (status = 400, description = "id 数量不在 1 到 1000，或相册是智能相册", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "相册不存在或不属于当前账户", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn remove_items(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    ApiJson(dto): ApiJson<FileIdsDto>,
) -> AppResult<ApiResponse<ChangedCount>> {
    let changed =
        collection_service::remove_items(&state.db, &user.user_id, &id, &dto.file_ids).await?;
    crate::audit!(info, "album.remove", "success", album_id = %id, count = changed, "{}", crate::log_text!(AlbumPhotosRemoved));
    state
        .events
        .notify_photos(&user.user_id, "album", Some(&id));
    Ok(ApiResponse::new(ChangedCount { changed }))
}

/// PUT /photos/albums/{id}/order
#[utoipa::path(
    put,
    path = "/photos/albums/{id}/order",
    tag = "photos",
    params(("id" = String, Path, description = "手动相册 id")),
    request_body = FileIdsDto,
    responses(
        (status = 204, description = "已重排：给出的 id 按顺序排最前，其余成员保持原有相对顺序跟在后面"),
        (status = 400, description = "id 不是相册成员或有重复，或相册是智能相册", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "相册不存在或不属于当前账户", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn reorder(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    ApiJson(dto): ApiJson<FileIdsDto>,
) -> AppResult<StatusCode> {
    collection_service::reorder(&state.db, &user.user_id, &id, &dto.file_ids).await?;
    crate::audit!(info, "album.reorder", "success", album_id = %id, "{}", crate::log_text!(AlbumReordered));
    state
        .events
        .notify_photos(&user.user_id, "album", Some(&id));
    Ok(StatusCode::NO_CONTENT)
}

/// PUT /photos/albums/{id}/cover
#[utoipa::path(
    put,
    path = "/photos/albums/{id}/cover",
    tag = "photos",
    params(("id" = String, Path, description = "相册 id")),
    request_body = CoverDto,
    responses(
        (status = 200, description = "封面已设置", body = ApiResponse<Album>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "相册不存在，或照片不在该相册里", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn set_cover(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    ApiJson(dto): ApiJson<CoverDto>,
) -> AppResult<ApiResponse<Album>> {
    let album =
        collection_service::set_cover(&state.db, &user.user_id, &id, dto.file_id.as_deref())
            .await?;
    crate::audit!(info, "album.cover", "success", album_id = %id, "{}", crate::log_text!(AlbumCoverSet));
    state.events.notify_photos(&user.user_id, "albums", None);
    Ok(ApiResponse::new(album))
}

/// POST /photos/favorites
#[utoipa::path(
    post,
    path = "/photos/favorites",
    tag = "photos",
    request_body = FileIdsDto,
    responses(
        (status = 200, description = "已收藏（已收藏的忽略）", body = ApiResponse<ChangedCount>),
        (status = 400, description = "id 数量不在 1 到 1000", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "有 id 不是当前账户的图片", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn favorite(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<FileIdsDto>,
) -> AppResult<ApiResponse<ChangedCount>> {
    mark(
        &state,
        &user,
        Mark::Favorite,
        "photo.favorite",
        "favorites",
        &dto,
        true,
    )
    .await
}

/// DELETE /photos/favorites
#[utoipa::path(
    delete,
    path = "/photos/favorites",
    tag = "photos",
    request_body = FileIdsDto,
    responses(
        (status = 200, description = "已取消收藏", body = ApiResponse<ChangedCount>),
        (status = 400, description = "id 数量不在 1 到 1000", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn unfavorite(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<FileIdsDto>,
) -> AppResult<ApiResponse<ChangedCount>> {
    mark(
        &state,
        &user,
        Mark::Favorite,
        "photo.unfavorite",
        "favorites",
        &dto,
        false,
    )
    .await
}

/// POST /photos/hidden
#[utoipa::path(
    post,
    path = "/photos/hidden",
    tag = "photos",
    request_body = FileIdsDto,
    responses(
        (status = 200, description = "已隐藏：不再出现在时间线、分类、收藏与探索里，只在「已隐藏」视图与手动相册里", body = ApiResponse<ChangedCount>),
        (status = 400, description = "id 数量不在 1 到 1000", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "有 id 不是当前账户的图片", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn hide(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<FileIdsDto>,
) -> AppResult<ApiResponse<ChangedCount>> {
    mark(
        &state,
        &user,
        Mark::Hidden,
        "photo.hide",
        "hidden",
        &dto,
        true,
    )
    .await
}

/// DELETE /photos/hidden
#[utoipa::path(
    delete,
    path = "/photos/hidden",
    tag = "photos",
    request_body = FileIdsDto,
    responses(
        (status = 200, description = "已取消隐藏", body = ApiResponse<ChangedCount>),
        (status = 400, description = "id 数量不在 1 到 1000", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn unhide(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<FileIdsDto>,
) -> AppResult<ApiResponse<ChangedCount>> {
    mark(
        &state,
        &user,
        Mark::Hidden,
        "photo.unhide",
        "hidden",
        &dto,
        false,
    )
    .await
}

async fn mark(
    state: &AppState,
    user: &AuthUser,
    kind: Mark,
    event: &'static str,
    scope: &'static str,
    dto: &FileIdsDto,
    set: bool,
) -> AppResult<ApiResponse<ChangedCount>> {
    let changed = if set {
        collection_service::mark(&state.db, &user.user_id, kind, &dto.file_ids).await?
    } else {
        collection_service::unmark(&state.db, &user.user_id, kind, &dto.file_ids).await?
    };
    crate::audit!(
        info,
        event,
        "success",
        count = changed,
        "{}",
        crate::log_text!(PhotoMarkChanged)
    );
    state.events.notify_photos(&user.user_id, scope, None);
    Ok(ApiResponse::new(ChangedCount { changed }))
}

/// PUT /folders/{id}/hide-from-photos
#[utoipa::path(
    put,
    path = "/folders/{id}/hide-from-photos",
    tag = "folders",
    params(("id" = String, Path, description = "资料夹 id")),
    request_body = HideFolderDto,
    responses(
        (status = 200, description = "已设置：隐藏后其下（含子资料夹）的图片不出现在任何照片视图，文件视图不受影响", body = ApiResponse<FileResponse>),
        (status = 400, description = "不是资料夹", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "资料夹不存在或不属于当前账户", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn hide_folder(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    ApiJson(dto): ApiJson<HideFolderDto>,
) -> AppResult<ApiResponse<FileResponse>> {
    let entry =
        collection_service::set_folder_hidden(&state.db, &user.user_id, &id, dto.hidden).await?;
    let response = FileResponse::from(entry);
    crate::audit!(
        info,
        "folder.hide_from_photos",
        "success",
        file_id = %response.id,
        hidden = dto.hidden,
        "{}", crate::log_text!(FolderPhotosVisibility)
    );
    state.events.notify(
        &user.user_id,
        FileChangeEvent {
            kind: ChangeKind::Updated,
            parent_ids: vec![response.parent_id.clone()],
            file: Some(response.clone()),
        },
    );
    // 整个照片流的范围都变了（不是单张照片），让 Photos 重新拉取。
    state.events.notify_photos(&user.user_id, "hidden", None);
    Ok(ApiResponse::new(response))
}

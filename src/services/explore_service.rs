//! 探索页与清理：自动分类的计数与封面、机型、地点、资料夹，以及重复照片与最大照片。
//!
//! 全部走 [`photo_service::photo_query`]，因此与时间线遵守同一套规则：本人、未进回收站、
//! 不含隐藏资料夹与个别隐藏的照片。重复照片只「找出来」，从不自动删除：
//! 用户确认后由前端对每张要丢的照片调用已有的删除接口（进回收站，可还原）。

use serde::Serialize;
use utoipa::ToSchema;

use crate::db::Db;
use crate::error::AppResult;
use crate::models::file::{FILE_TYPE_FILE, IMAGE_MIME_PREFIX};
use crate::places::Lang;
use crate::services::file_service;
use crate::services::photo_service::{
    self, Category, PHOTO_COLUMNS, PhotoFilter, PhotoItem, PhotoRow, camera_expr,
};

/// 探索页里一项（分类、机型或地点）。
#[derive(Debug, Serialize, ToSchema)]
pub struct ExploreEntry {
    /// 分类为 `on_this_day` 等固定标识，机型与地点为其名称（直接用作 `GET /photos` 的筛选值）。
    pub name: String,
    pub count: i64,
    /// 最新一张照片的 id，作封面。
    pub cover_file_id: String,
}

/// 按资料夹分组的一项（只算直接放在该资料夹里的照片）。
#[derive(Debug, Serialize, ToSchema)]
pub struct ExploreFolder {
    /// 资料夹 id，根目录为 null。
    pub folder_id: Option<String>,
    /// 可读路径，根目录为空字符串。
    pub path: String,
    pub count: i64,
    pub cover_file_id: String,
}

/// `GET /photos/explore` 响应体：只含有照片的项。
#[derive(Debug, Serialize, ToSchema)]
pub struct Explore {
    pub categories: Vec<ExploreEntry>,
    pub cameras: Vec<ExploreEntry>,
    pub places: Vec<ExploreEntry>,
    pub folders: Vec<ExploreFolder>,
    /// 还没读扩展元数据的图片张数；大于 0 说明机型与地点还在陆续补全。
    pub pending: i64,
}

/// 一组内容完全相同的照片。
#[derive(Debug, Serialize, ToSchema)]
pub struct DuplicateGroup {
    /// 单张的大小（字节）。
    pub size_bytes: i64,
    /// 删掉多余的几张能省下的空间（字节）。
    pub wasted_bytes: i64,
    /// 组内照片，拍摄时间最早的在前（通常是原件）。
    pub items: Vec<PhotoItem>,
}

/// `GET /photos/duplicates` 响应体：最浪费空间的组在前。
#[derive(Debug, Serialize, ToSchema)]
pub struct Duplicates {
    pub groups: Vec<DuplicateGroup>,
}

/// 重复组数上限。
const MAX_GROUPS: i64 = 200;
/// 最大照片列表条数：缺省与上限。
pub const DEFAULT_LARGEST: i64 = 50;
pub const MAX_LARGEST: i64 = 200;

/// 取 (名称, 数量, 封面) 三元组：`group_expr` 是分组表达式，封面用 SQLite 的
/// 「MAX 所在行」规则取该组最新的一张。
async fn grouped(
    db: &Db,
    owner_id: &str,
    group_expr: &str,
    extra_where: &str,
) -> AppResult<Vec<(Option<String>, i64, String)>> {
    let mut q = photo_service::photo_query(
        db,
        owner_id,
        &PhotoFilter::default(),
        &format!("SELECT {group_expr}, COUNT(*), id, MAX(photo_at)"),
    )
    .await?;
    q.push(format!(
        " {extra_where} GROUP BY 1 ORDER BY COUNT(*) DESC, 1 ASC"
    ));
    let rows: Vec<(Option<String>, i64, String, String)> = q.build_query_as().fetch_all(db).await?;
    Ok(rows.into_iter().map(|(n, c, id, _)| (n, c, id)).collect())
}

fn entries(rows: Vec<(Option<String>, i64, String)>) -> Vec<ExploreEntry> {
    rows.into_iter()
        .filter_map(|(name, count, cover_file_id)| {
            Some(ExploreEntry {
                name: name?,
                count,
                cover_file_id,
            })
        })
        .collect()
}

pub async fn explore(db: &Db, owner_id: &str) -> AppResult<Explore> {
    let today = chrono::Utc::now().date_naive();
    let mut categories = Vec::new();
    for category in Category::ALL {
        let filter = PhotoFilter {
            category: Some(category),
            today: Some(today),
            ..PhotoFilter::default()
        };
        let mut q =
            photo_service::photo_query(db, owner_id, &filter, "SELECT COUNT(*), id, MAX(photo_at)")
                .await?;
        let row: (i64, Option<String>, Option<String>) = q.build_query_as().fetch_one(db).await?;
        if let (count, Some(cover_file_id), _) = row
            && count > 0
        {
            categories.push(ExploreEntry {
                name: category.as_str().to_string(),
                count,
                cover_file_id,
            });
        }
    }

    let cameras = entries(
        grouped(
            db,
            owner_id,
            camera_expr!(),
            "AND (camera_make IS NOT NULL OR camera_model IS NOT NULL)",
        )
        .await?,
    );
    let places = entries(grouped(db, owner_id, "place", "AND place IS NOT NULL").await?);

    let mut folders = Vec::new();
    for (parent, count, cover_file_id) in grouped(db, owner_id, "parent_id", "").await? {
        let path = file_service::parent_path(db, owner_id, parent.as_deref()).await?;
        folders.push(ExploreFolder {
            folder_id: parent,
            path,
            count,
            cover_file_id,
        });
    }

    // 含回收站里的图片：后台回填也会读它们，所以「还在读」以回填队列为准。
    let (pending,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM files WHERE owner_id = ? AND extra_scanned = 0 \
         AND file_type = ? AND mime_type LIKE ?",
    )
    .bind(owner_id)
    .bind(FILE_TYPE_FILE)
    .bind(format!("{IMAGE_MIME_PREFIX}%"))
    .fetch_one(db)
    .await?;

    Ok(Explore {
        categories,
        cameras,
        places,
        folders,
        pending,
    })
}

/// 内容哈希相同的照片分组（已有哈希的才参与；哈希由后台惰性补全）。
pub async fn duplicates(db: &Db, owner_id: &str, lang: Lang) -> AppResult<Duplicates> {
    let mut q = photo_service::photo_query(
        db,
        owner_id,
        &PhotoFilter::default(),
        "SELECT content_hash, COUNT(*), MAX(size_bytes)",
    )
    .await?;
    q.push(
        " AND content_hash IS NOT NULL GROUP BY content_hash HAVING COUNT(*) > 1 \
         ORDER BY (COUNT(*) - 1) * MAX(size_bytes) DESC, content_hash LIMIT ",
    );
    q.push_bind(MAX_GROUPS);
    let hashes: Vec<(String, i64, i64)> = q.build_query_as().fetch_all(db).await?;

    let mut groups = Vec::with_capacity(hashes.len());
    for (hash, count, size_bytes) in hashes {
        let mut q = photo_service::photo_query(
            db,
            owner_id,
            &PhotoFilter::default(),
            &format!("SELECT {PHOTO_COLUMNS}"),
        )
        .await?;
        q.push(" AND content_hash = ");
        q.push_bind(hash);
        q.push(" ORDER BY photo_at ASC, id ASC");
        let rows: Vec<PhotoRow> = q.build_query_as().fetch_all(db).await?;
        groups.push(DuplicateGroup {
            size_bytes,
            wasted_bytes: size_bytes * (count - 1),
            items: photo_service::into_items(db, owner_id, rows, lang).await?,
        });
    }
    Ok(Duplicates { groups })
}

/// 占空间最大的照片，大的在前。
pub async fn largest(
    db: &Db,
    owner_id: &str,
    limit: i64,
    lang: Lang,
) -> AppResult<Vec<PhotoItem>> {
    let mut q = photo_service::photo_query(
        db,
        owner_id,
        &PhotoFilter::default(),
        &format!("SELECT {PHOTO_COLUMNS}"),
    )
    .await?;
    q.push(" ORDER BY size_bytes DESC, id DESC LIMIT ");
    q.push_bind(limit.clamp(1, MAX_LARGEST));
    let rows: Vec<PhotoRow> = q.build_query_as().fetch_all(db).await?;
    photo_service::into_items(db, owner_id, rows, lang).await
}

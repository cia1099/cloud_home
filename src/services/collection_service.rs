//! 照片合集：相册（手动与智能）、收藏、隐藏、资料夹「不在照片中显示」开关。
//!
//! 相册是虚拟的：加入相册不移动也不复制文件，删除相册不删照片。成员关系只是
//! `album_items` 里的行；照片进回收站时行保留、只是查询里被 `is_deleted = 0` 滤掉，
//! 还原后自然回到原相册，永久删除时由外键级联清掉。
//! 每个查询都带 `owner_id`，相册 id 与文件 id 都先按当前账户校验。

use std::collections::HashSet;

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use utoipa::ToSchema;

use crate::db::Db;
use crate::error::{AppError, AppResult};
use crate::models::file::{FILE_TYPE_FILE, FILE_TYPE_FOLDER, FileEntry, IMAGE_MIME_PREFIX};
use crate::services::file_service;
use crate::services::photo_service::{self, Category, HiddenMode, PhotoFilter};
use crate::util::now_rfc3339;

pub const KIND_ALBUM: &str = "album";
pub const KIND_SMART: &str = "smart";

/// 一次请求最多处理的照片数。
pub const MAX_IDS: usize = 1000;
const MAX_NAME_CHARS: usize = 100;

/// 智能相册保存的筛选条件；相册内容随照片变化自动更新。
#[derive(Debug, Clone, Default, Serialize, Deserialize, ToSchema)]
pub struct SmartFilter {
    /// 起始日期（含），`YYYY-MM-DD`。
    #[serde(default)]
    pub from: Option<String>,
    /// 截止日期（含），`YYYY-MM-DD`。
    #[serde(default)]
    pub to: Option<String>,
    /// 机型（`GET /photos/explore` 里的名称）。
    #[serde(default)]
    pub camera: Option<String>,
    /// 地点（`GET /photos/explore` 里的名称）。
    #[serde(default)]
    pub place: Option<String>,
    #[serde(default)]
    pub category: Option<Category>,
    /// 资料夹 id（含子资料夹）。
    #[serde(default)]
    pub folder: Option<String>,
    /// 只含收藏。
    #[serde(default)]
    pub favorite: bool,
}

fn parse_date(name: &str, v: Option<&str>) -> AppResult<Option<NaiveDate>> {
    v.map(|s| {
        NaiveDate::parse_from_str(s, "%Y-%m-%d")
            .map_err(|_| AppError::BadRequest(format!("{name} 必须是 YYYY-MM-DD")))
    })
    .transpose()
}

impl SmartFilter {
    fn to_photo_filter(&self) -> AppResult<PhotoFilter> {
        Ok(PhotoFilter {
            from: parse_date("from", self.from.as_deref())?,
            to: parse_date("to", self.to.as_deref())?,
            folder: self.folder.clone(),
            camera: self.camera.clone(),
            place: self.place.clone(),
            category: self.category,
            favorite: self.favorite,
            ..PhotoFilter::default()
        })
    }

    /// 至少有一个条件、日期合法、资料夹属于当前账户。
    async fn validate(&self, db: &Db, owner_id: &str) -> AppResult<()> {
        let empty = |s: &Option<String>| s.as_deref().is_none_or(|v| v.trim().is_empty());
        if empty(&self.from)
            && empty(&self.to)
            && empty(&self.camera)
            && empty(&self.place)
            && empty(&self.folder)
            && self.category.is_none()
            && !self.favorite
        {
            return Err(AppError::BadRequest("智能相册至少需要一个筛选条件".into()));
        }
        self.to_photo_filter()?;
        if let Some(folder) = &self.folder {
            let entry = file_service::get_owned(db, owner_id, folder).await?;
            if !entry.is_folder() {
                return Err(AppError::BadRequest("folder 必须是资料夹".into()));
            }
        }
        Ok(())
    }
}

#[derive(FromRow)]
struct AlbumRow {
    id: String,
    name: String,
    kind: String,
    filter_json: Option<String>,
    cover_file_id: Option<String>,
    created_at: String,
    updated_at: String,
}

/// 相册对外信息。
#[derive(Debug, Serialize, ToSchema)]
pub struct Album {
    pub id: String,
    pub name: String,
    /// `album`（手动）或 `smart`（智能）。
    pub kind: String,
    /// 当前可见的照片数（不含回收站与隐藏资料夹里的）。
    pub item_count: i64,
    /// 封面照片 id：用户指定的，否则是第一张可见照片；相册为空时为 null。
    pub cover_file_id: Option<String>,
    /// 智能相册的筛选条件；手动相册为 null。
    pub filter: Option<SmartFilter>,
    pub created_at: String,
    pub updated_at: String,
}

fn clean_name(name: &str) -> AppResult<String> {
    let n = name.trim();
    if n.is_empty() || n.chars().count() > MAX_NAME_CHARS {
        return Err(AppError::BadRequest(format!(
            "相册名称不能为空且不超过 {MAX_NAME_CHARS} 个字符"
        )));
    }
    Ok(n.to_string())
}

async fn fetch_row(db: &Db, owner_id: &str, id: &str) -> AppResult<AlbumRow> {
    sqlx::query_as::<_, AlbumRow>(
        "SELECT id, name, kind, filter_json, cover_file_id, created_at, updated_at \
         FROM albums WHERE id = ? AND owner_id = ?",
    )
    .bind(id)
    .bind(owner_id)
    .fetch_optional(db)
    .await?
    .ok_or(AppError::NotFound)
}

/// 手动相册：按成员关系列出，个别隐藏的照片仍算（那是用户亲手放进去的）；
/// 智能相册：按保存的条件，走与时间线相同的规则。
fn filter_for(row: &AlbumRow) -> AppResult<PhotoFilter> {
    if row.kind == KIND_SMART {
        let saved: SmartFilter =
            serde_json::from_str(row.filter_json.as_deref().unwrap_or("{}"))
                .map_err(|e| AppError::Other(anyhow::anyhow!("智能相册筛选条件损坏: {e}")))?;
        saved.to_photo_filter()
    } else {
        Ok(PhotoFilter {
            album: Some(row.id.clone()),
            hidden: HiddenMode::Any,
            ..PhotoFilter::default()
        })
    }
}

/// 解出某相册对应的照片筛选条件（校验归属）：供 `GET /photos?album=`。
pub async fn album_filter(db: &Db, owner_id: &str, album_id: &str) -> AppResult<PhotoFilter> {
    filter_for(&fetch_row(db, owner_id, album_id).await?)
}

async fn summarize(db: &Db, owner_id: &str, row: AlbumRow) -> AppResult<Album> {
    let filter = filter_for(&row)?;
    let mut q = photo_service::photo_query(db, owner_id, &filter, "SELECT COUNT(*)").await?;
    let (item_count,): (i64,) = q.build_query_as().fetch_one(db).await?;

    // 指定的封面仍可见才用，否则取第一张可见照片。
    let mut cover = None;
    if let Some(c) = &row.cover_file_id {
        let mut q = photo_service::photo_query(db, owner_id, &filter, "SELECT id").await?;
        q.push(" AND id = ");
        q.push_bind(c.clone());
        cover = q
            .build_query_as::<(String,)>()
            .fetch_optional(db)
            .await?
            .map(|r| r.0);
    }
    if cover.is_none() && item_count > 0 {
        let mut q = photo_service::photo_query(db, owner_id, &filter, "SELECT id").await?;
        q.push(if filter.album.is_some() {
            " ORDER BY ai.position ASC, id ASC LIMIT 1"
        } else {
            " ORDER BY photo_at DESC, id DESC LIMIT 1"
        });
        cover = q
            .build_query_as::<(String,)>()
            .fetch_optional(db)
            .await?
            .map(|r| r.0);
    }

    let smart = row
        .filter_json
        .as_deref()
        .and_then(|j| serde_json::from_str(j).ok());
    Ok(Album {
        id: row.id,
        name: row.name,
        kind: row.kind,
        item_count,
        cover_file_id: cover,
        filter: smart,
        created_at: row.created_at,
        updated_at: row.updated_at,
    })
}

/// 新建相册：带 `filter` 为智能相册，否则为空的手动相册。
pub async fn create_album(
    db: &Db,
    owner_id: &str,
    name: &str,
    filter: Option<&SmartFilter>,
) -> AppResult<Album> {
    let name = clean_name(name)?;
    if let Some(f) = filter {
        f.validate(db, owner_id).await?;
    }
    let id = uuid::Uuid::new_v4().to_string();
    let now = now_rfc3339();
    let filter_json = filter
        .map(serde_json::to_string)
        .transpose()
        .map_err(|e| AppError::Other(e.into()))?;
    sqlx::query(
        "INSERT INTO albums (id, owner_id, name, kind, filter_json, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(owner_id)
    .bind(&name)
    .bind(if filter.is_some() {
        KIND_SMART
    } else {
        KIND_ALBUM
    })
    .bind(filter_json)
    .bind(&now)
    .bind(&now)
    .execute(db)
    .await?;
    get_album(db, owner_id, &id).await
}

pub async fn get_album(db: &Db, owner_id: &str, id: &str) -> AppResult<Album> {
    let row = fetch_row(db, owner_id, id).await?;
    summarize(db, owner_id, row).await
}

/// 当前账户的全部相册，最近创建的在前。
pub async fn list_albums(db: &Db, owner_id: &str) -> AppResult<Vec<Album>> {
    let rows = sqlx::query_as::<_, AlbumRow>(
        "SELECT id, name, kind, filter_json, cover_file_id, created_at, updated_at \
         FROM albums WHERE owner_id = ? ORDER BY created_at DESC, id DESC",
    )
    .bind(owner_id)
    .fetch_all(db)
    .await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        out.push(summarize(db, owner_id, row).await?);
    }
    Ok(out)
}

/// 改名；智能相册还可以换筛选条件。手动相册带 `filter` 为 400。
pub async fn update_album(
    db: &Db,
    owner_id: &str,
    id: &str,
    name: Option<&str>,
    filter: Option<&SmartFilter>,
) -> AppResult<Album> {
    let row = fetch_row(db, owner_id, id).await?;
    let name = match name {
        Some(n) => clean_name(n)?,
        None => row.name.clone(),
    };
    let filter_json = match filter {
        Some(f) => {
            if row.kind != KIND_SMART {
                return Err(AppError::BadRequest("只有智能相册有筛选条件".into()));
            }
            f.validate(db, owner_id).await?;
            Some(serde_json::to_string(f).map_err(|e| AppError::Other(e.into()))?)
        }
        None => row.filter_json.clone(),
    };
    sqlx::query(
        "UPDATE albums SET name = ?, filter_json = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
    )
    .bind(&name)
    .bind(filter_json)
    .bind(now_rfc3339())
    .bind(id)
    .bind(owner_id)
    .execute(db)
    .await?;
    get_album(db, owner_id, id).await
}

/// 删除相册本身；成员照片原样保留（`album_items` 级联删除，`files` 不动）。
pub async fn delete_album(db: &Db, owner_id: &str, id: &str) -> AppResult<()> {
    let n = sqlx::query("DELETE FROM albums WHERE id = ? AND owner_id = ?")
        .bind(id)
        .bind(owner_id)
        .execute(db)
        .await?
        .rows_affected();
    if n == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

/// 去重并校验：每个 id 都必须是当前账户未删除的图片文件，否则整批 404。
async fn own_images(db: &Db, owner_id: &str, ids: &[String]) -> AppResult<Vec<String>> {
    if ids.is_empty() || ids.len() > MAX_IDS {
        return Err(AppError::BadRequest(format!(
            "file_ids 需要 1 到 {MAX_IDS} 个 id"
        )));
    }
    let mut seen = HashSet::new();
    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        if !seen.insert(id.as_str()) {
            continue;
        }
        let ok: Option<(i64,)> = sqlx::query_as(
            "SELECT 1 FROM files WHERE id = ? AND owner_id = ? AND is_deleted = 0 \
             AND file_type = ? AND mime_type LIKE ?",
        )
        .bind(id)
        .bind(owner_id)
        .bind(FILE_TYPE_FILE)
        .bind(format!("{IMAGE_MIME_PREFIX}%"))
        .fetch_optional(db)
        .await?;
        if ok.is_none() {
            return Err(AppError::NotFound);
        }
        out.push(id.clone());
    }
    Ok(out)
}

async fn manual_album(db: &Db, owner_id: &str, id: &str) -> AppResult<AlbumRow> {
    let row = fetch_row(db, owner_id, id).await?;
    if row.kind != KIND_ALBUM {
        return Err(AppError::BadRequest(
            "智能相册的内容由筛选条件决定，不能手动增删".into(),
        ));
    }
    Ok(row)
}

/// 加入相册（已在相册里的忽略），新成员排在最后。返回新加入的数量。
pub async fn add_items(
    db: &Db,
    owner_id: &str,
    album_id: &str,
    file_ids: &[String],
) -> AppResult<u64> {
    manual_album(db, owner_id, album_id).await?;
    let ids = own_images(db, owner_id, file_ids).await?;
    let now = now_rfc3339();
    let mut tx = db.begin().await?;
    let (mut pos,): (i64,) = sqlx::query_as(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM album_items WHERE album_id = ?",
    )
    .bind(album_id)
    .fetch_one(&mut *tx)
    .await?;
    let mut added = 0;
    for id in &ids {
        let n = sqlx::query(
            "INSERT OR IGNORE INTO album_items (album_id, file_id, position, added_at) \
             VALUES (?, ?, ?, ?)",
        )
        .bind(album_id)
        .bind(id)
        .bind(pos)
        .bind(&now)
        .execute(&mut *tx)
        .await?
        .rows_affected();
        if n > 0 {
            pos += 1;
            added += n;
        }
    }
    touch(&mut tx, owner_id, album_id, &now).await?;
    tx.commit().await?;
    Ok(added)
}

async fn touch(
    tx: &mut sqlx::SqliteConnection,
    owner_id: &str,
    album_id: &str,
    now: &str,
) -> AppResult<()> {
    sqlx::query("UPDATE albums SET updated_at = ? WHERE id = ? AND owner_id = ?")
        .bind(now)
        .bind(album_id)
        .bind(owner_id)
        .execute(tx)
        .await?;
    Ok(())
}

/// 从相册移除（只删成员关系，文件不动）。返回实际移除的数量。
pub async fn remove_items(
    db: &Db,
    owner_id: &str,
    album_id: &str,
    file_ids: &[String],
) -> AppResult<u64> {
    let row = manual_album(db, owner_id, album_id).await?;
    if file_ids.is_empty() || file_ids.len() > MAX_IDS {
        return Err(AppError::BadRequest(format!(
            "file_ids 需要 1 到 {MAX_IDS} 个 id"
        )));
    }
    let now = now_rfc3339();
    let mut tx = db.begin().await?;
    let mut removed = 0;
    for id in file_ids {
        removed += sqlx::query("DELETE FROM album_items WHERE album_id = ? AND file_id = ?")
            .bind(album_id)
            .bind(id)
            .execute(&mut *tx)
            .await?
            .rows_affected();
    }
    // 封面被移出相册后回到「第一张」。
    if row
        .cover_file_id
        .as_ref()
        .is_some_and(|c| file_ids.contains(c))
    {
        sqlx::query("UPDATE albums SET cover_file_id = NULL WHERE id = ? AND owner_id = ?")
            .bind(album_id)
            .bind(owner_id)
            .execute(&mut *tx)
            .await?;
    }
    touch(&mut tx, owner_id, album_id, &now).await?;
    tx.commit().await?;
    Ok(removed)
}

/// 重排：`file_ids` 按给定顺序排到最前，没提到的成员保持原有相对顺序跟在后面。
/// 给出的每个 id 必须已在相册里且不重复。
pub async fn reorder(
    db: &Db,
    owner_id: &str,
    album_id: &str,
    file_ids: &[String],
) -> AppResult<()> {
    manual_album(db, owner_id, album_id).await?;
    let mut tx = db.begin().await?;
    let current: Vec<(String,)> = sqlx::query_as(
        "SELECT file_id FROM album_items WHERE album_id = ? ORDER BY position, file_id",
    )
    .bind(album_id)
    .fetch_all(&mut *tx)
    .await?;
    let members: HashSet<&str> = current.iter().map(|r| r.0.as_str()).collect();
    let mut seen = HashSet::new();
    for id in file_ids {
        if !members.contains(id.as_str()) || !seen.insert(id.as_str()) {
            return Err(AppError::BadRequest(
                "file_ids 必须是相册成员且不能重复".into(),
            ));
        }
    }
    let order = file_ids.iter().cloned().chain(
        current
            .into_iter()
            .map(|r| r.0)
            .filter(|id| !seen.contains(id.as_str())),
    );
    for (pos, id) in order.enumerate() {
        sqlx::query("UPDATE album_items SET position = ? WHERE album_id = ? AND file_id = ?")
            .bind(pos as i64)
            .bind(album_id)
            .bind(id)
            .execute(&mut *tx)
            .await?;
    }
    touch(&mut tx, owner_id, album_id, &now_rfc3339()).await?;
    tx.commit().await?;
    Ok(())
}

/// 指定封面（必须是该相册里当前可见的照片）；`None` 恢复为「第一张」。
pub async fn set_cover(
    db: &Db,
    owner_id: &str,
    album_id: &str,
    file_id: Option<&str>,
) -> AppResult<Album> {
    let row = fetch_row(db, owner_id, album_id).await?;
    if let Some(f) = file_id {
        let filter = filter_for(&row)?;
        let mut q = photo_service::photo_query(db, owner_id, &filter, "SELECT id").await?;
        q.push(" AND id = ");
        q.push_bind(f.to_string());
        if q.build_query_as::<(String,)>()
            .fetch_optional(db)
            .await?
            .is_none()
        {
            return Err(AppError::NotFound);
        }
    }
    sqlx::query(
        "UPDATE albums SET cover_file_id = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
    )
    .bind(file_id)
    .bind(now_rfc3339())
    .bind(album_id)
    .bind(owner_id)
    .execute(db)
    .await?;
    get_album(db, owner_id, album_id).await
}

/// 收藏或隐藏所用的两张关系表。
#[derive(Debug, Clone, Copy)]
pub enum Mark {
    Favorite,
    Hidden,
}

impl Mark {
    fn insert_sql(self) -> &'static str {
        match self {
            Mark::Favorite => {
                "INSERT OR IGNORE INTO photo_favorites (owner_id, file_id, created_at) VALUES (?, ?, ?)"
            }
            Mark::Hidden => {
                "INSERT OR IGNORE INTO photo_hidden (owner_id, file_id, created_at) VALUES (?, ?, ?)"
            }
        }
    }

    fn delete_sql(self) -> &'static str {
        match self {
            Mark::Favorite => "DELETE FROM photo_favorites WHERE owner_id = ? AND file_id = ?",
            Mark::Hidden => "DELETE FROM photo_hidden WHERE owner_id = ? AND file_id = ?",
        }
    }
}

/// 加上标记（已有的忽略），返回新增数量。
pub async fn mark(db: &Db, owner_id: &str, kind: Mark, file_ids: &[String]) -> AppResult<u64> {
    let ids = own_images(db, owner_id, file_ids).await?;
    let now = now_rfc3339();
    let sql = kind.insert_sql();
    let mut tx = db.begin().await?;
    let mut n = 0;
    for id in &ids {
        n += sqlx::query(sql)
            .bind(owner_id)
            .bind(id)
            .bind(&now)
            .execute(&mut *tx)
            .await?
            .rows_affected();
    }
    tx.commit().await?;
    Ok(n)
}

/// 去掉标记，返回实际去掉的数量。不要求照片还在（回收站里的也能取消）。
pub async fn unmark(db: &Db, owner_id: &str, kind: Mark, file_ids: &[String]) -> AppResult<u64> {
    if file_ids.is_empty() || file_ids.len() > MAX_IDS {
        return Err(AppError::BadRequest(format!(
            "file_ids 需要 1 到 {MAX_IDS} 个 id"
        )));
    }
    let sql = kind.delete_sql();
    let mut tx = db.begin().await?;
    let mut n = 0;
    for id in file_ids {
        n += sqlx::query(sql)
            .bind(owner_id)
            .bind(id)
            .execute(&mut *tx)
            .await?
            .rows_affected();
    }
    tx.commit().await?;
    Ok(n)
}

/// 资料夹开关：隐藏后其下（含子资料夹）所有图片不出现在任何照片视图，文件视图不受影响。
pub async fn set_folder_hidden(
    db: &Db,
    owner_id: &str,
    folder_id: &str,
    hidden: bool,
) -> AppResult<FileEntry> {
    let entry = file_service::get_owned(db, owner_id, folder_id).await?;
    if entry.file_type != FILE_TYPE_FOLDER {
        return Err(AppError::BadRequest("只有资料夹可以设置".into()));
    }
    sqlx::query("UPDATE files SET hide_from_photos = ? WHERE id = ? AND owner_id = ?")
        .bind(hidden)
        .bind(folder_id)
        .bind(owner_id)
        .execute(db)
        .await?;
    file_service::get_owned(db, owner_id, folder_id).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn smart_filter_needs_a_criterion_and_valid_dates() {
        let f = SmartFilter {
            from: Some("2024-13-01".into()),
            ..SmartFilter::default()
        };
        assert!(f.to_photo_filter().is_err());
        let ok = SmartFilter {
            from: Some("2024-01-01".into()),
            category: Some(Category::Panoramas),
            favorite: true,
            ..SmartFilter::default()
        };
        let pf = ok.to_photo_filter().unwrap();
        assert_eq!(pf.category, Some(Category::Panoramas));
        assert!(pf.favorite);
        assert_eq!(pf.hidden, HiddenMode::Exclude);
    }

    #[test]
    fn album_names_are_trimmed_and_bounded() {
        assert_eq!(clean_name("  Trip ").unwrap(), "Trip");
        assert!(clean_name("   ").is_err());
        assert!(clean_name(&"x".repeat(101)).is_err());
    }
}

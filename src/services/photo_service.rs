//! 照片流：图片元数据（尺寸、拍摄时间）的一次性读取与存储，以及 `GET /photos` 的查询。
//!
//! 元数据只在上传时（或启动回填时）读一次并写进 `files`，查询只读数据库，
//! 请求路径上永远不打开图片文件。所有查询按 `owner_id` 限定，且排除回收站。

use std::collections::HashMap;
use std::io::BufReader;
use std::path::Path;

use base64::Engine;
use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, SecondsFormat, Utc};
use image::ImageReader;
use serde::Serialize;
use sqlx::{QueryBuilder, Sqlite};
use utoipa::ToSchema;

use crate::db::Db;
use crate::drive::path_resolver;
use crate::error::{AppError, AppResult};
use crate::models::file::{FILE_TYPE_FILE, FILE_TYPE_FOLDER, IMAGE_MIME_PREFIX};
use crate::services::{file_service, thumbnail_service};

/// 单页条数：缺省值与上限。
pub const DEFAULT_LIMIT: i64 = 100;
pub const MAX_LIMIT: i64 = 500;

/// 固定的时间格式（UTC、秒精度），因此可直接按字符串比较与排序。
const TIME_FORMAT: &str = "%Y-%m-%dT%H:%M:%SZ";

/// `photo_source` 的取值。
const SOURCE_EXIF: &str = "exif";
const SOURCE_MTIME: &str = "mtime";
const SOURCE_UPLOAD: &str = "upload";

/// 一张图片读到的元数据。
#[derive(Debug, PartialEq)]
pub struct PhotoMeta {
    pub width: Option<i64>,
    pub height: Option<i64>,
    /// 排序时间，固定格式 UTC 字符串。
    pub photo_at: String,
    /// 排序时间的来源：`exif` / `mtime` / `upload`。
    pub source: &'static str,
}

/// `GET /photos` 中的一张照片。
#[derive(Debug, Serialize, ToSchema)]
pub struct PhotoItem {
    pub id: String,
    pub name: String,
    pub mime_type: Option<String>,
    pub size_bytes: i64,
    /// 所在资料夹 id，根目录为 null（供「在资料夹中显示」）。
    pub folder_id: Option<String>,
    /// 所在资料夹的可读路径，如 `Trips/2025`；根目录为空字符串。
    pub folder_path: String,
    /// 像素宽高；无法解码的格式（如 HEIC）为 null，前端应显示占位。
    pub width: Option<i64>,
    pub height: Option<i64>,
    /// 拍摄时间（EXIF DateTimeOriginal，其次文件修改时间，最后上传时间），UTC。
    /// EXIF 不带时区，按 UTC 原样解读。
    pub taken_at: String,
    /// `taken_at` 的来源：`exif`（EXIF DateTimeOriginal）、`mtime`（文件修改时间）、`upload`（上传时间）。
    pub taken_source: String,
}

/// `GET /photos/timeline` 的一个日期桶。
#[derive(Debug, Serialize, ToSchema)]
pub struct TimelineDay {
    /// `taken_at` 的 UTC 日期，`YYYY-MM-DD`。
    pub date: String,
    pub count: i64,
}

/// `GET /photos/timeline` 响应体：最新的日期在前。
#[derive(Debug, Serialize, ToSchema)]
pub struct Timeline {
    pub days: Vec<TimelineDay>,
}

/// `GET /photos` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct PhotoPage {
    pub items: Vec<PhotoItem>,
    /// 下一页的不透明游标；为 null 表示没有更多。
    pub next_cursor: Option<String>,
}

/// `GET /photos` 的筛选条件（已解析）。
#[derive(Debug, Default)]
pub struct PhotoFilter {
    /// 含当天起。
    pub from: Option<NaiveDate>,
    /// 含当天止。
    pub to: Option<NaiveDate>,
    /// 资料夹 id，含其所有子资料夹。
    pub folder: Option<String>,
}

fn format_utc(t: DateTime<Utc>) -> String {
    t.to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn day_start(d: NaiveDate) -> String {
    format_utc(d.and_time(NaiveTime::MIN).and_utc())
}

/// 阻塞式读取元数据：头部尺寸（按 EXIF 方向转正）+ EXIF 拍摄时间；读不出来的部分按回退链补齐。
/// 解码失败（HEIC、损坏文件）不是错误：照片仍进入照片流，尺寸为空。
pub fn read_meta(path: &Path, created_at: &str) -> PhotoMeta {
    let exif = read_exif(path);

    // 只解析文件头，不解码像素。
    let (width, height) = ImageReader::open(path)
        .ok()
        .and_then(|r| r.with_guessed_format().ok())
        .and_then(|r| r.into_dimensions().ok())
        .map_or((None, None), |(w, h)| {
            // EXIF 方向 5–8 是转 90°/270° 的：显示出来的宽高与文件头里的互换。
            if exif
                .as_ref()
                .and_then(exif_orientation)
                .is_some_and(|o| (5..=8).contains(&o))
            {
                (Some(i64::from(h)), Some(i64::from(w)))
            } else {
                (Some(i64::from(w)), Some(i64::from(h)))
            }
        });

    let (photo_at, source) = exif
        .as_ref()
        .and_then(exif_taken_at)
        .map(|t| (t, SOURCE_EXIF))
        .or_else(|| {
            std::fs::metadata(path)
                .and_then(|m| m.modified())
                .ok()
                .map(|t| (format_utc(DateTime::<Utc>::from(t)), SOURCE_MTIME))
        })
        .unwrap_or_else(|| {
            let t = DateTime::parse_from_rfc3339(created_at)
                .map_or_else(|_| created_at.to_string(), |t| format_utc(t.to_utc()));
            (t, SOURCE_UPLOAD)
        });

    PhotoMeta {
        width,
        height,
        photo_at,
        source,
    }
}

fn read_exif(path: &Path) -> Option<exif::Exif> {
    let file = std::fs::File::open(path).ok()?;
    exif::Reader::new()
        .read_from_container(&mut BufReader::new(file))
        .ok()
}

/// EXIF `Orientation`（1–8）。
fn exif_orientation(exif: &exif::Exif) -> Option<u32> {
    exif.get_field(exif::Tag::Orientation, exif::In::PRIMARY)?
        .value
        .get_uint(0)
}

/// EXIF `DateTimeOriginal`（如 `2024:07:01 12:30:45`）→ 固定格式 UTC 字符串。
fn exif_taken_at(exif: &exif::Exif) -> Option<String> {
    let field = exif.get_field(exif::Tag::DateTimeOriginal, exif::In::PRIMARY)?;
    let exif::Value::Ascii(parts) = &field.value else {
        return None;
    };
    let dt = exif::DateTime::from_ascii(parts.first()?).ok()?;
    let naive = NaiveDate::from_ymd_opt(dt.year.into(), dt.month.into(), dt.day.into())?
        .and_hms_opt(dt.hour.into(), dt.minute.into(), dt.second.into())?;
    Some(format_utc(naive.and_utc()))
}

/// 读取并存下一张图片的元数据；只写该账户名下的这一行。
pub async fn scan_and_store(
    db: &Db,
    data_root: &Path,
    owner_id: &str,
    file_id: &str,
    created_at: &str,
) -> AppResult<()> {
    let path = path_resolver::file_path(data_root, owner_id, file_id);
    let created_at = created_at.to_string();
    let meta = tokio::task::spawn_blocking(move || read_meta(&path, &created_at))
        .await
        .map_err(|e| AppError::Other(anyhow::anyhow!("照片元数据任务失败: {e}")))?;
    sqlx::query(
        "UPDATE files SET width = ?, height = ?, photo_at = ?, photo_source = ? \
         WHERE id = ? AND owner_id = ?",
    )
    .bind(meta.width)
    .bind(meta.height)
    .bind(&meta.photo_at)
    .bind(meta.source)
    .bind(file_id)
    .bind(owner_id)
    .execute(db)
    .await?;
    Ok(())
}

/// 回填一批尚未扫描的图片（含回收站里的，还原后才能立刻出现在照片流），返回本批处理数量。
pub async fn backfill_batch(db: &Db, data_root: &Path, batch: i64) -> AppResult<usize> {
    let rows: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT id, owner_id, created_at FROM files \
         WHERE file_type = ? AND photo_source IS NULL AND mime_type LIKE ? LIMIT ?",
    )
    .bind(FILE_TYPE_FILE)
    .bind(format!("{IMAGE_MIME_PREFIX}%"))
    .bind(batch)
    .fetch_all(db)
    .await?;
    for (id, owner_id, created_at) in &rows {
        // 物理文件缺失时 read_meta 回退到上传时间，行照样被标记为已扫描，不会反复重试。
        scan_and_store(db, data_root, owner_id, id, created_at).await?;
        // 旧缩略图缓存没有按 EXIF 方向转正，丢掉让它们按新规则重新生成。
        for &size in thumbnail_service::ALLOWED_SIZES {
            let _ =
                std::fs::remove_file(path_resolver::thumbnail_path(data_root, owner_id, id, size));
        }
    }
    Ok(rows.len())
}

fn encode_cursor(photo_at: &str, id: &str) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(format!("{photo_at}|{id}"))
}

fn decode_cursor(cursor: &str) -> AppResult<(String, String)> {
    let bad = || AppError::BadRequest("cursor 无效".into());
    let raw = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(cursor)
        .map_err(|_| bad())?;
    let text = String::from_utf8(raw).map_err(|_| bad())?;
    let (at, id) = text.split_once('|').ok_or_else(bad)?;
    // 游标里的时间必须是我们自己生成的固定格式。
    NaiveDateTime::parse_from_str(at, TIME_FORMAT).map_err(|_| bad())?;
    Ok((at.to_string(), id.to_string()))
}

type PhotoRow = (
    String,
    String,
    Option<String>,
    i64,
    Option<String>,
    Option<i64>,
    Option<i64>,
    String,
    String,
);

/// 以 `select` 开头拼出「当前账户的照片」查询：只含本人、未进回收站、已扫描的图片，
/// 并套用 from/to/folder 筛选。`GET /photos` 与 `GET /photos/timeline` 共用，
/// 保证两者看到的是同一批照片。调用方可继续追加条件、排序与分页。
async fn photo_query(
    db: &Db,
    owner_id: &str,
    filter: &PhotoFilter,
    select: &str,
) -> AppResult<QueryBuilder<Sqlite>> {
    let mut q: QueryBuilder<Sqlite> = QueryBuilder::new("");
    if let Some(folder) = &filter.folder {
        // 校验资料夹归属当前账户且确为资料夹，再递归展开其子资料夹（同样限定 owner）。
        let entry = file_service::get_owned(db, owner_id, folder).await?;
        if !entry.is_folder() {
            return Err(AppError::BadRequest("folder 必须是资料夹".into()));
        }
        q.push("WITH RECURSIVE sub(id) AS (SELECT ");
        q.push_bind(entry.id);
        q.push(
            " UNION ALL SELECT f.id FROM files f JOIN sub ON f.parent_id = sub.id \
             WHERE f.owner_id = ",
        );
        q.push_bind(owner_id);
        q.push(" AND f.file_type = ");
        q.push_bind(FILE_TYPE_FOLDER);
        q.push(" AND f.is_deleted = 0) ");
    }
    q.push(select);
    q.push(" FROM files WHERE owner_id = ");
    q.push_bind(owner_id);
    q.push(
        " AND is_deleted = 0 AND photo_at IS NOT NULL AND photo_source IS NOT NULL \
         AND mime_type LIKE ",
    );
    q.push_bind(format!("{IMAGE_MIME_PREFIX}%"));
    if filter.folder.is_some() {
        q.push(" AND parent_id IN (SELECT id FROM sub)");
    }
    if let Some(from) = filter.from {
        q.push(" AND photo_at >= ");
        q.push_bind(day_start(from));
    }
    if let Some(to) = filter.to {
        // 含 `to` 当天：上界取次日零点（不含）。
        q.push(" AND photo_at < ");
        q.push_bind(day_start(to.succ_opt().unwrap_or(to)));
    }
    Ok(q)
}

/// 查询当前账户的照片流：按 (photo_at, id) 倒序的键集分页。
/// 新增照片只会出现在最前面，已翻过的页不会错位或重复。
pub async fn list(
    db: &Db,
    owner_id: &str,
    filter: &PhotoFilter,
    cursor: Option<&str>,
    limit: i64,
) -> AppResult<PhotoPage> {
    let limit = limit.clamp(1, MAX_LIMIT);

    let mut q = photo_query(
        db,
        owner_id,
        filter,
        "SELECT id, name, mime_type, size_bytes, parent_id, width, height, photo_at, photo_source",
    )
    .await?;
    if let Some(cursor) = cursor {
        let (at, id) = decode_cursor(cursor)?;
        q.push(" AND (photo_at, id) < (");
        q.push_bind(at);
        q.push(", ");
        q.push_bind(id);
        q.push(")");
    }
    q.push(" ORDER BY photo_at DESC, id DESC LIMIT ");
    q.push_bind(limit + 1);

    let mut rows: Vec<PhotoRow> = q.build_query_as().fetch_all(db).await?;

    let next_cursor = if rows.len() as i64 > limit {
        rows.truncate(limit as usize);
        rows.last().map(|r| encode_cursor(&r.7, &r.0))
    } else {
        None
    };

    // 同一页里许多照片共享资料夹：每个资料夹只解析一次路径。
    let mut paths: HashMap<Option<String>, String> = HashMap::new();
    let mut items = Vec::with_capacity(rows.len());
    for (id, name, mime_type, size_bytes, folder_id, width, height, photo_at, source) in rows {
        if !paths.contains_key(&folder_id) {
            let p = file_service::parent_path(db, owner_id, folder_id.as_deref()).await?;
            paths.insert(folder_id.clone(), p);
        }
        items.push(PhotoItem {
            id,
            name,
            mime_type,
            size_bytes,
            folder_path: paths[&folder_id].clone(),
            folder_id,
            width,
            height,
            taken_at: photo_at,
            taken_source: source,
        });
    }
    Ok(PhotoPage { items, next_cursor })
}

/// 按 UTC 日期统计照片数，最新的日期在前；筛选条件与 [`list`] 相同。
/// 走 `idx_files_photos(owner_id, photo_at DESC, …)`，一年只有几百行。
pub async fn timeline(db: &Db, owner_id: &str, filter: &PhotoFilter) -> AppResult<Timeline> {
    let mut q = photo_query(
        db,
        owner_id,
        filter,
        "SELECT substr(photo_at, 1, 10) AS day, COUNT(*)",
    )
    .await?;
    q.push(" GROUP BY day ORDER BY day DESC");
    let rows: Vec<(String, i64)> = q.build_query_as().fetch_all(db).await?;
    Ok(Timeline {
        days: rows
            .into_iter()
            .map(|(date, count)| TimelineDay { date, count })
            .collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("ch-photo-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir.join(name)
    }

    fn png(w: u32, h: u32) -> Vec<u8> {
        let img = image::RgbImage::from_pixel(w, h, image::Rgb([1, 2, 3]));
        let mut buf = std::io::Cursor::new(Vec::new());
        img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
        buf.into_inner()
    }

    /// 在 JPEG 的 SOI 之后插入一个只含 DateTimeOriginal 的 EXIF APP1 段。
    fn jpeg_with_exif(date: &str) -> Vec<u8> {
        let img = image::RgbImage::from_pixel(8, 4, image::Rgb([9, 9, 9]));
        let mut jpg = std::io::Cursor::new(Vec::new());
        img.write_to(&mut jpg, image::ImageFormat::Jpeg).unwrap();
        let jpg = jpg.into_inner();
        // 大端 TIFF：IFD0 含一个指向 Exif IFD 的指针(0x8769)，
        // Exif IFD 含 DateTimeOriginal(0x9003)，字符串紧随其后。
        let mut tiff: Vec<u8> = b"MM\0\x2A\0\0\0\x08".to_vec();
        tiff.extend([
            0, 1, 0x87, 0x69, 0, 4, 0, 0, 0, 1, 0, 0, 0, 0x1A, 0, 0, 0, 0,
        ]);
        tiff.extend([
            0, 1, 0x90, 0x03, 0, 2, 0, 0, 0, 20, 0, 0, 0, 0x2C, 0, 0, 0, 0,
        ]);
        tiff.extend(date.as_bytes());
        tiff.push(0);
        let mut app1 = b"Exif\0\0".to_vec();
        app1.extend(tiff);
        let len = (app1.len() + 2) as u16;
        let mut out = vec![0xFF, 0xD8, 0xFF, 0xE1];
        out.extend(len.to_be_bytes());
        out.extend(app1);
        out.extend(&jpg[2..]);
        out
    }

    #[test]
    fn exif_date_wins_and_dimensions_come_from_the_header() {
        let p = tmp("a.jpg");
        std::fs::write(&p, jpeg_with_exif("2019:07:01 12:30:45")).unwrap();
        let m = read_meta(&p, "2026-01-01T00:00:00+00:00");
        assert_eq!(m.photo_at, "2019-07-01T12:30:45Z");
        assert_eq!((m.width, m.height), (Some(8), Some(4)));
    }

    #[test]
    fn without_exif_falls_back_to_file_mtime_then_upload_time() {
        let p = tmp("b.png");
        std::fs::write(&p, png(5, 3)).unwrap();
        let m = read_meta(&p, "2001-01-01T00:00:00+00:00");
        assert_eq!((m.width, m.height), (Some(5), Some(3)));
        // 回退到文件修改时间（刚写入，必然晚于上传时间占位值）。
        assert!(m.photo_at.as_str() > "2020-01-01T00:00:00Z");
        assert!(m.photo_at.ends_with('Z'));

        // 文件不存在：回退到上传时间，格式被规范化。
        let m = read_meta(&tmp("missing.png"), "2001-02-03T04:05:06.789+00:00");
        assert_eq!(m.photo_at, "2001-02-03T04:05:06Z");
        assert_eq!((m.width, m.height), (None, None));
    }

    #[test]
    fn undecodable_and_zero_dates_do_not_fail() {
        let p = tmp("c.heic");
        std::fs::write(&p, b"ftypheic not decodable").unwrap();
        let m = read_meta(&p, "2001-01-01T00:00:00+00:00");
        assert_eq!((m.width, m.height), (None, None));

        let z = tmp("z.jpg");
        std::fs::write(&z, jpeg_with_exif("0000:00:00 00:00:00")).unwrap();
        let m = read_meta(&z, "2001-01-01T00:00:00+00:00");
        assert!(
            m.photo_at.as_str() > "2020-01-01T00:00:00Z",
            "零日期回退到 mtime"
        );
    }

    #[test]
    fn cursor_round_trips_and_rejects_garbage() {
        let c = encode_cursor("2024-01-02T03:04:05Z", "abc");
        assert_eq!(
            decode_cursor(&c).unwrap(),
            ("2024-01-02T03:04:05Z".into(), "abc".into())
        );
        let enc = |s: &str| base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(s);
        assert!(decode_cursor("!!!").is_err());
        assert!(decode_cursor(&enc("nope")).is_err());
        assert!(decode_cursor(&enc("x|y")).is_err());
    }
}

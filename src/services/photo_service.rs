//! 照片流：图片元数据（尺寸、拍摄时间）的一次性读取与存储，以及 `GET /photos` 的查询。
//!
//! 元数据只在上传时（或启动回填时）读一次并写进 `files`，查询只读数据库，
//! 请求路径上永远不打开图片文件。所有查询按 `owner_id` 限定，且排除回收站。

use std::collections::HashMap;
use std::io::{BufReader, Read};
use std::path::Path;

use base64::Engine;
use chrono::{DateTime, Datelike, NaiveDate, NaiveDateTime, NaiveTime, SecondsFormat, Utc};
use image::ImageReader;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::{FromRow, QueryBuilder, Sqlite};
use utoipa::ToSchema;

use crate::db::Db;
use crate::drive::path_resolver;
use crate::error::{AppError, AppResult};
use crate::models::file::{FILE_TYPE_FILE, FILE_TYPE_FOLDER, IMAGE_MIME_PREFIX};
use crate::places::Lang;
use crate::services::{file_service, heif_image, thumbnail_service};

/// 「大图」分类的下限：10 MiB。
pub const LARGE_BYTES: i64 = 10 * 1024 * 1024;

/// 在 Photos 里上传的图片所在的根目录资料夹名。
const PHOTOS_FOLDER_NAME: &str = "Photos";

/// 单页条数：缺省值与上限。
pub const DEFAULT_LIMIT: i64 = 100;
pub const MAX_LIMIT: i64 = 500;

/// 固定的时间格式（UTC、秒精度），因此可直接按字符串比较与排序。
const TIME_FORMAT: &str = "%Y-%m-%dT%H:%M:%SZ";

/// `photo_source` 的取值。
const SOURCE_EXIF: &str = "exif";
const SOURCE_MTIME: &str = "mtime";
const SOURCE_UPLOAD: &str = "upload";
const SOURCE_IMPORT: &str = "import";

/// 上传时给出的拍摄时间最早可以是哪一年（相机发明之前的值一定是错的）。
const EARLIEST_GIVEN_YEAR: i32 = 1800;

/// 给出的拍摄时间与 EXIF 相差不超过这么多时仍用 EXIF：两者只差时区（如旅行时拍的）；
/// 差得更多说明主人在来源处改过日期。
const CAMERA_DATE_TOLERANCE_SECS: i64 = 24 * 60 * 60;

/// 上传时给出的拍摄时间与地点（R-121），存在 `files.given_*`。地点优先于 EXIF；时间见
/// [`CAMERA_DATE_TOLERANCE_SECS`]。
#[derive(Debug, Default, PartialEq)]
pub struct GivenMeta {
    /// 固定格式 UTC 字符串。
    pub taken_at: Option<String>,
    /// (纬度, 经度)。
    pub gps: Option<(f64, f64)>,
}

impl GivenMeta {
    /// 解析上传字段；不合理的值当作没给。时间为 RFC 3339，须在 1800 年与现在之间；
    /// 经纬度须两个都给且在范围内，`(0, 0)` 是 Google 对「没有地点」的写法。
    pub fn parse(taken_at: Option<&str>, latitude: Option<&str>, longitude: Option<&str>) -> Self {
        let taken_at = taken_at
            .and_then(|v| DateTime::parse_from_rfc3339(v.trim()).ok())
            .map(|t| t.to_utc())
            .filter(|t| {
                t.year() >= EARLIEST_GIVEN_YEAR && *t <= Utc::now() + file_service::CLOCK_SKEW
            })
            .map(format_utc);
        let number = |v: Option<&str>, limit: f64| {
            v?.trim()
                .parse::<f64>()
                .ok()
                .filter(|n| (-limit..=limit).contains(n))
        };
        let gps = number(latitude, 90.0)
            .zip(number(longitude, 180.0))
            .filter(|&p| p != (0.0, 0.0));
        Self { taken_at, gps }
    }
}

/// 记下上传时给出的值；之后的扫描（上传时、后台、回填）都以它为准。
pub async fn store_given(
    db: &Db,
    owner_id: &str,
    file_id: &str,
    given: &GivenMeta,
) -> AppResult<()> {
    sqlx::query(
        "UPDATE files SET given_taken_at = ?, given_lat = ?, given_lon = ? \
         WHERE id = ? AND owner_id = ?",
    )
    .bind(&given.taken_at)
    .bind(given.gps.map(|g| g.0))
    .bind(given.gps.map(|g| g.1))
    .bind(file_id)
    .bind(owner_id)
    .execute(db)
    .await?;
    Ok(())
}

/// 一张图片读到的元数据。
#[derive(Debug, PartialEq)]
pub struct PhotoMeta {
    pub width: Option<i64>,
    pub height: Option<i64>,
    /// 排序时间，固定格式 UTC 字符串。
    pub photo_at: String,
    /// 排序时间的来源：`exif` / `mtime` / `upload`（上传时给出的值可在写库时覆盖它）。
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
    /// 像素宽高；无法解码的文件（损坏、格式不支持）为 null，前端应显示占位。
    pub width: Option<i64>,
    pub height: Option<i64>,
    /// 拍摄时间（上传时给出的值、EXIF DateTimeOriginal、文件修改时间、上传时间，依次回退；
    /// 但与给出的值相差 24 小时以内的 EXIF 时间优先于它），UTC。
    /// EXIF 不带时区，按 UTC 原样解读。
    pub taken_at: String,
    /// `taken_at` 的来源：`exif`（EXIF DateTimeOriginal）、`mtime`（文件修改时间）、`upload`（上传时间）、`import`（上传时随文件给出，如 Google 导入）。
    pub taken_source: String,
    /// 是否已收藏。
    pub favorite: bool,
    /// 是否被个别隐藏（只会在「已隐藏」视图与手动相册里出现 true）。
    pub hidden: bool,
    /// 机型（EXIF 厂商 + 型号），未知为 null。后台惰性读取，刚上传时可能暂为 null。
    pub camera: Option<String>,
    /// 离线城市数据集推出的地点，如 `Paris, FR`；无 GPS 或附近无城市为 null。
    pub place: Option<String>,
    /// `place` 里的城市名，按请求的 `Accept-Language` 本地化（简体 / 繁體中文），没有对应名称时是英文名；
    /// 无地点为 null。国家只有代码，由前端本地化。
    pub place_name: Option<String>,
    /// EXIF GPS 坐标（十进制度）；只返回给照片的主人。
    pub gps: Option<Gps>,
    /// 动图（多帧 GIF、动画 WebP）。
    pub animated: bool,
}

/// EXIF GPS 坐标，十进制度，南纬西经为负（WGS-84）。
#[derive(Debug, Clone, Copy, Serialize, ToSchema)]
pub struct Gps {
    pub latitude: f64,
    pub longitude: f64,
    /// GCJ-02 纬度：只有中国大陆境内的点才有，此时高德 / 谷歌的**道路**底图要用它与
    /// `gcj02_longitude` 打点；为 null 表示 GCJ-02 与 WGS-84 相同，直接用 `latitude`。
    /// 卫星图始终用 WGS-84。
    pub gcj02_latitude: Option<f64>,
    pub gcj02_longitude: Option<f64>,
}

impl Gps {
    /// `place` 是该点的离线地点（用来排除大陆以外落在粗矩形里的地区）。
    pub fn new(latitude: f64, longitude: f64, place: Option<&str>) -> Self {
        let gcj = crate::places::gcj02::from_wgs84(latitude, longitude, place);
        Self {
            latitude,
            longitude,
            gcj02_latitude: gcj.map(|g| g.0),
            gcj02_longitude: gcj.map(|g| g.1),
        }
    }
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

/// 自动分类（无 AI，全部由元数据算出）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Category {
    /// 往年的今天拍的。
    OnThisDay,
    /// 截图：文件名像截图，或没有机型信息的屏幕尺寸 PNG。
    Screenshots,
    /// 全景：长边与短边之比不小于 2.5。
    Panoramas,
    /// 动图。
    Animated,
    /// 大图：不小于 [`LARGE_BYTES`]。
    Large,
}

impl Category {
    pub const ALL: [Category; 5] = [
        Category::OnThisDay,
        Category::Screenshots,
        Category::Panoramas,
        Category::Animated,
        Category::Large,
    ];

    pub fn parse(s: &str) -> AppResult<Self> {
        Self::ALL
            .into_iter()
            .find(|c| c.as_str() == s)
            .ok_or_else(|| AppError::BadRequest(format!("未知的 category: {s}")))
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Category::OnThisDay => "on_this_day",
            Category::Screenshots => "screenshots",
            Category::Panoramas => "panoramas",
            Category::Animated => "animated",
            Category::Large => "large",
        }
    }
}

/// 个别被隐藏的照片（`photo_hidden`）在某个视图里怎么处理。
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum HiddenMode {
    /// 排除（默认：时间线、分类、收藏、探索）。
    #[default]
    Exclude,
    /// 只要被隐藏的（「已隐藏」视图）。
    Only,
    /// 不管（手动相册里的照片是用户亲手放进去的）。
    Any,
}

/// `GET /photos` 的筛选条件（已解析）。
#[derive(Debug, Default, Clone)]
pub struct PhotoFilter {
    /// 含当天起。
    pub from: Option<NaiveDate>,
    /// 含当天止。
    pub to: Option<NaiveDate>,
    /// 资料夹 id，含其所有子资料夹。
    pub folder: Option<String>,
    /// 机型，`厂商 型号`。
    pub camera: Option<String>,
    /// 地点，`城市, 国家代码`。
    pub place: Option<String>,
    /// 国家代码（两位大写字母），匹配该国所有城市。
    pub country: Option<String>,
    /// 只看没有地点的照片（无 GPS，或附近没有城市，或尚未读取）。
    pub no_place: bool,
    pub category: Option<Category>,
    /// 只看收藏。
    pub favorite: bool,
    pub hidden: HiddenMode,
    /// 手动相册 id（调用方已校验归属）：按相册内顺序列出成员。
    pub album: Option<String>,
    /// 「今天」（UTC），`on_this_day` 用；缺省取当前日期。
    pub today: Option<NaiveDate>,
    /// 地图视口：只要 GPS 落在框内的照片（没有 GPS 的不在其中）。
    pub bbox: Option<Bbox>,
}

/// 地图视口，WGS-84 度。`west > east` 表示框跨过 180° 经线。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bbox {
    pub west: f64,
    pub south: f64,
    pub east: f64,
    pub north: f64,
}

impl Bbox {
    /// 解析 `west,south,east,north`；不是四个有限数、纬度越界或 south > north 都是 400。
    pub fn parse(s: &str) -> AppResult<Self> {
        let bad = || AppError::BadRequest("bbox 必须是 west,south,east,north（WGS-84 度）".into());
        let v: Vec<f64> = s
            .split(',')
            .map(|p| p.trim().parse::<f64>().ok().filter(|n| n.is_finite()))
            .collect::<Option<_>>()
            .ok_or_else(bad)?;
        let [west, south, east, north] = v[..] else {
            return Err(bad());
        };
        let lon_ok = |x: f64| (-180.0..=180.0).contains(&x);
        let lat_ok = |x: f64| (-90.0..=90.0).contains(&x);
        if !(lon_ok(west) && lon_ok(east) && lat_ok(south) && lat_ok(north) && south <= north) {
            return Err(bad());
        }
        Ok(Self {
            west,
            south,
            east,
            north,
        })
    }
}

fn format_utc(t: DateTime<Utc>) -> String {
    t.to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn day_start(d: NaiveDate) -> String {
    format_utc(d.and_time(NaiveTime::MIN).and_utc())
}

/// 阻塞式读取元数据：头部尺寸（按 EXIF 方向转正）+ EXIF 拍摄时间；读不出来的部分按回退链补齐。
/// 解码失败（损坏文件）不是错误：照片仍进入照片流，尺寸为空。
pub fn read_meta(path: &Path, created_at: &str) -> PhotoMeta {
    let exif = read_exif(path);

    // 只解析文件头，不解码像素。HEIC/AVIF 的宽高已含 irot 旋转，不再按 EXIF 方向互换。
    let (width, height) = match heif_image::sniff_file(path) {
        Some(format) => heif_image::dimensions(path, format).map_or((None, None), |(w, h)| {
            (Some(i64::from(w)), Some(i64::from(h)))
        }),
        None => ImageReader::open(path)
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
            }),
    };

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
    // 只有 EXIF 时间能胜过给出的时间；绑 NULL 时比较结果也是 NULL，落到给出的值上。
    let camera = (meta.source == SOURCE_EXIF).then_some(&meta.photo_at);
    sqlx::query(
        "UPDATE files SET width = ?1, height = ?2, \
         photo_at = CASE WHEN given_taken_at IS NULL \
             OR abs(unixepoch(given_taken_at) - unixepoch(?3)) <= ?4 \
             THEN ?5 ELSE given_taken_at END, \
         photo_source = CASE WHEN given_taken_at IS NULL \
             OR abs(unixepoch(given_taken_at) - unixepoch(?3)) <= ?4 \
             THEN ?6 ELSE ?7 END \
         WHERE id = ?8 AND owner_id = ?9",
    )
    .bind(meta.width)
    .bind(meta.height)
    .bind(camera)
    .bind(CAMERA_DATE_TOLERANCE_SECS)
    .bind(&meta.photo_at)
    .bind(meta.source)
    .bind(SOURCE_IMPORT)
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

/// 扩展元数据（机型、GPS、地点、动图、内容哈希）的惰性读取：同一时刻最多读一张，
/// 且在阻塞线程里做，不抢请求路径的 CPU。
static EXTRA_SCAN: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);

/// 一张图片的扩展元数据。
#[derive(Debug, Default)]
pub struct ExtraMeta {
    pub camera_make: Option<String>,
    pub camera_model: Option<String>,
    pub gps: Option<(f64, f64)>,
    pub place: Option<String>,
    pub animated: bool,
    /// 文件内容的 SHA-256（十六进制）；文件读不出来为 `None`。
    pub content_hash: Option<String>,
}

/// EXIF 的 ASCII 字段，去掉首尾空白与 NUL；空串视为没有。
fn exif_text(exif: &exif::Exif, tag: exif::Tag) -> Option<String> {
    let field = exif.get_field(tag, exif::In::PRIMARY)?;
    let exif::Value::Ascii(parts) = &field.value else {
        return None;
    };
    let s = String::from_utf8_lossy(parts.first()?)
        .trim_matches(|c: char| c == ' ' || c == '\0')
        .to_string();
    (!s.is_empty()).then_some(s)
}

/// 度分秒 → 十进制度；南纬（S）与西经（W）为负。
fn gps_degrees(dms: &[exif::Rational], reference: &[u8]) -> Option<f64> {
    if dms.len() < 3 {
        return None;
    }
    let d = dms[0].to_f64() + dms[1].to_f64() / 60.0 + dms[2].to_f64() / 3600.0;
    Some(if matches!(reference.first(), Some(b'S' | b'W')) {
        -d
    } else {
        d
    })
}

fn exif_gps(exif: &exif::Exif) -> Option<(f64, f64)> {
    let coord = |tag, ref_tag| {
        let exif::Value::Rational(dms) = &exif.get_field(tag, exif::In::PRIMARY)?.value else {
            return None;
        };
        let exif::Value::Ascii(r) = &exif.get_field(ref_tag, exif::In::PRIMARY)?.value else {
            return None;
        };
        gps_degrees(dms, r.first()?)
    };
    Some((
        coord(exif::Tag::GPSLatitude, exif::Tag::GPSLatitudeRef)?,
        coord(exif::Tag::GPSLongitude, exif::Tag::GPSLongitudeRef)?,
    ))
}

/// 动画 WebP：`RIFF….WEBPVP8X` 之后紧跟的头部里有 `ANIM` 块。
fn webp_is_animated(head: &[u8]) -> bool {
    head.len() > 16
        && &head[..4] == b"RIFF"
        && &head[8..12] == b"WEBP"
        && &head[12..16] == b"VP8X"
        && head[16..].windows(4).any(|w| w == b"ANIM")
}

/// 动图：多帧 GIF（只解前两帧，有界）或动画 WebP（只读文件头）。
fn read_animated(path: &Path, mime: Option<&str>) -> bool {
    use image::AnimationDecoder;
    let Ok(file) = std::fs::File::open(path) else {
        return false;
    };
    match mime {
        Some("image/gif") => image::codecs::gif::GifDecoder::new(BufReader::new(file))
            .map(|d| d.into_frames().take(2).filter(Result::is_ok).count() >= 2)
            .unwrap_or(false),
        Some("image/webp") => {
            let mut head = Vec::with_capacity(64);
            let _ = file.take(64).read_to_end(&mut head);
            webp_is_animated(&head)
        }
        _ => false,
    }
}

fn hash_file(path: &Path) -> Option<String> {
    let mut file = std::fs::File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            return Some(hex::encode(hasher.finalize()));
        }
        hasher.update(&buf[..n]);
    }
}

/// 阻塞式读取扩展元数据。读不出来的部分留空，不是错误。`given_gps` 优先于 EXIF。
pub fn read_extra(path: &Path, mime: Option<&str>, given_gps: Option<(f64, f64)>) -> ExtraMeta {
    let exif = read_exif(path);
    let gps = given_gps.or_else(|| exif.as_ref().and_then(exif_gps));
    ExtraMeta {
        camera_make: exif.as_ref().and_then(|e| exif_text(e, exif::Tag::Make)),
        camera_model: exif.as_ref().and_then(|e| exif_text(e, exif::Tag::Model)),
        // 坐标只在本机与内置城市表比较，不经过网络。
        place: gps.and_then(|(lat, lon)| crate::places::lookup(lat, lon)),
        gps,
        animated: read_animated(path, mime),
        content_hash: hash_file(path),
    }
}

/// 读取并存下一张图片的扩展元数据；只写该账户名下的这一行。
/// 文件读不出来时照样标记为已读，避免反复重试。
pub async fn scan_extra_and_store(
    db: &Db,
    data_root: &Path,
    owner_id: &str,
    file_id: &str,
    mime: Option<String>,
) -> AppResult<()> {
    let _permit = EXTRA_SCAN
        .acquire()
        .await
        .map_err(|e| AppError::Other(anyhow::anyhow!("扩展元数据信号量关闭: {e}")))?;
    let path = path_resolver::file_path(data_root, owner_id, file_id);
    let given: Option<(Option<f64>, Option<f64>)> =
        sqlx::query_as("SELECT given_lat, given_lon FROM files WHERE id = ? AND owner_id = ?")
            .bind(file_id)
            .bind(owner_id)
            .fetch_optional(db)
            .await?;
    let given = given.and_then(|(lat, lon)| lat.zip(lon));
    let meta = tokio::task::spawn_blocking(move || read_extra(&path, mime.as_deref(), given))
        .await
        .map_err(|e| AppError::Other(anyhow::anyhow!("照片扩展元数据任务失败: {e}")))?;
    sqlx::query(
        "UPDATE files SET camera_make = ?, camera_model = ?, gps_lat = ?, gps_lon = ?, \
         place = ?, is_animated = ?, content_hash = ?, extra_scanned = 1 \
         WHERE id = ? AND owner_id = ?",
    )
    .bind(&meta.camera_make)
    .bind(&meta.camera_model)
    .bind(meta.gps.map(|g| g.0))
    .bind(meta.gps.map(|g| g.1))
    .bind(&meta.place)
    .bind(meta.animated)
    .bind(&meta.content_hash)
    .bind(file_id)
    .bind(owner_id)
    .execute(db)
    .await?;
    Ok(())
}

/// 上传后在后台读取扩展元数据：不阻塞上传响应；失败只告警，启动回填会补上。
pub fn spawn_extra_scan(
    db: Db,
    data_root: std::path::PathBuf,
    owner_id: String,
    file_id: String,
    mime: Option<String>,
) {
    tokio::spawn(async move {
        if let Err(e) = scan_extra_and_store(&db, &data_root, &owner_id, &file_id, mime).await {
            tracing::warn!(error = %e, file_id = %file_id, "{}", crate::log_text!(PhotoExtMetaFailed));
        }
    });
}

/// 回填一批还没读扩展元数据的图片（含回收站里的），返回本批处理数量。
pub async fn backfill_extra_batch(db: &Db, data_root: &Path, batch: i64) -> AppResult<usize> {
    let rows: Vec<(String, String, Option<String>)> = sqlx::query_as(
        "SELECT id, owner_id, mime_type FROM files \
         WHERE extra_scanned = 0 AND file_type = ? AND mime_type LIKE ? LIMIT ?",
    )
    .bind(FILE_TYPE_FILE)
    .bind(format!("{IMAGE_MIME_PREFIX}%"))
    .bind(batch)
    .fetch_all(db)
    .await?;
    for (id, owner_id, mime) in &rows {
        scan_extra_and_store(db, data_root, owner_id, id, mime.clone()).await?;
    }
    Ok(rows.len())
}

/// 游标 = 排序键 + id。时间线的键是 `photo_at`，相册的键是相册内位置。
fn encode_cursor(key: &str, id: &str) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(format!("{key}|{id}"))
}

/// 解出游标；`album_order` 时键必须是整数位置，否则必须是我们自己生成的固定格式时间。
fn decode_cursor(cursor: &str, album_order: bool) -> AppResult<(String, String)> {
    let bad = || AppError::BadRequest("cursor 无效".into());
    let raw = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(cursor)
        .map_err(|_| bad())?;
    let text = String::from_utf8(raw).map_err(|_| bad())?;
    let (key, id) = text.split_once('|').ok_or_else(bad)?;
    if album_order {
        key.parse::<i64>().map_err(|_| bad())?;
    } else {
        NaiveDateTime::parse_from_str(key, TIME_FORMAT).map_err(|_| bad())?;
    }
    Ok((key.to_string(), id.to_string()))
}

/// 机型显示名：型号已含厂商名时（如 `Canon EOS 5D`）只用型号，否则 `厂商 型号`；全空为 NULL。
macro_rules! camera_expr {
    () => {
        "NULLIF(CASE WHEN camera_model LIKE camera_make || '%' THEN camera_model \
         ELSE TRIM(COALESCE(camera_make, '') || ' ' || COALESCE(camera_model, '')) END, '')"
    };
}
pub(crate) use camera_expr;

/// 一张照片的列表列（与 [`PhotoRow`] 一一对应，不含排序键）。
pub(crate) const PHOTO_COLUMNS: &str = concat!(
    "id, name, mime_type, size_bytes, parent_id, width, height, \
     photo_at, photo_source, gps_lat, gps_lon, place, is_animated, \
     EXISTS (SELECT 1 FROM photo_favorites pf \
             WHERE pf.file_id = files.id AND pf.owner_id = files.owner_id) AS favorite, \
     EXISTS (SELECT 1 FROM photo_hidden ph \
             WHERE ph.file_id = files.id AND ph.owner_id = files.owner_id) AS hidden, ",
    camera_expr!(),
    " AS camera"
);

#[derive(FromRow)]
pub(crate) struct PhotoRow {
    id: String,
    name: String,
    mime_type: Option<String>,
    size_bytes: i64,
    parent_id: Option<String>,
    width: Option<i64>,
    height: Option<i64>,
    photo_at: String,
    photo_source: String,
    gps_lat: Option<f64>,
    gps_lon: Option<f64>,
    place: Option<String>,
    is_animated: bool,
    favorite: bool,
    hidden: bool,
    camera: Option<String>,
}

/// 把查询行变成 [`PhotoItem`]；同一批里许多照片共享资料夹，每个资料夹只解析一次路径。
pub(crate) async fn into_items(
    db: &Db,
    owner_id: &str,
    rows: Vec<PhotoRow>,
    lang: Lang,
) -> AppResult<Vec<PhotoItem>> {
    let mut paths: HashMap<Option<String>, String> = HashMap::new();
    let mut items = Vec::with_capacity(rows.len());
    for r in rows {
        if !paths.contains_key(&r.parent_id) {
            let p = file_service::parent_path(db, owner_id, r.parent_id.as_deref()).await?;
            paths.insert(r.parent_id.clone(), p);
        }
        let gps = r
            .gps_lat
            .zip(r.gps_lon)
            .map(|(lat, lon)| Gps::new(lat, lon, r.place.as_deref()));
        items.push(PhotoItem {
            id: r.id,
            name: r.name,
            mime_type: r.mime_type,
            size_bytes: r.size_bytes,
            folder_path: paths[&r.parent_id].clone(),
            folder_id: r.parent_id,
            width: r.width,
            height: r.height,
            taken_at: r.photo_at,
            taken_source: r.photo_source,
            favorite: r.favorite,
            hidden: r.hidden,
            camera: r.camera,
            place_name: r
                .place
                .as_deref()
                .map(|p| crate::places::city_name(p, lang)),
            place: r.place,
            gps,
            animated: r.is_animated,
        });
    }
    Ok(items)
}

/// 分类条件。屏幕尺寸 PNG：短边不小于 600 且长宽比在 1.3–2.5 之间（手机、平板、桌面截图）。
fn push_category(q: &mut QueryBuilder<Sqlite>, category: Category, today: NaiveDate) {
    match category {
        Category::OnThisDay => {
            q.push(" AND substr(photo_at, 6, 5) = ");
            q.push_bind(today.format("%m-%d").to_string());
            q.push(" AND substr(photo_at, 1, 4) < ");
            q.push_bind(today.format("%Y").to_string());
        }
        Category::Screenshots => {
            q.push(
                " AND (lower(name) LIKE '%screenshot%' OR lower(name) LIKE '%screen shot%' \
                 OR name LIKE '屏幕截图%' OR name LIKE '截屏%' OR name LIKE '截图%' \
                 OR (mime_type = 'image/png' AND camera_make IS NULL AND width IS NOT NULL \
                     AND height IS NOT NULL AND MIN(width, height) >= 600 \
                     AND MAX(width, height) * 10 >= MIN(width, height) * 13 \
                     AND MAX(width, height) * 10 <= MIN(width, height) * 25))",
            );
        }
        Category::Panoramas => {
            q.push(
                " AND width IS NOT NULL AND height IS NOT NULL AND MIN(width, height) > 0 \
                 AND MAX(width, height) * 10 >= MIN(width, height) * 25",
            );
        }
        Category::Animated => {
            q.push(" AND is_animated = 1");
        }
        Category::Large => {
            q.push(" AND size_bytes >= ");
            q.push_bind(LARGE_BYTES);
        }
    }
}

/// 以 `select` 开头拼出「当前账户的照片」查询：只含本人、未进回收站、已扫描的图片，
/// 并套用 from/to/folder 筛选。`GET /photos` 与 `GET /photos/timeline` 共用，
/// 保证两者看到的是同一批照片。调用方可继续追加条件、排序与分页。
///
/// 所有照片视图都经过这里，因此这些规则只写一份：
/// - 隐藏资料夹（`hide_from_photos`，含其子资料夹）里的图片在任何视图都不出现；
/// - 个别被隐藏的照片按 `filter.hidden` 处理；
/// - 相册成员关系、收藏、分类、机型、地点都在这里变成 SQL 条件，且始终带 `owner_id`。
pub(crate) async fn photo_query(
    db: &Db,
    owner_id: &str,
    filter: &PhotoFilter,
    select: &str,
) -> AppResult<QueryBuilder<Sqlite>> {
    let mut q: QueryBuilder<Sqlite> =
        QueryBuilder::new("WITH RECURSIVE hid(id) AS (SELECT id FROM files WHERE owner_id = ");
    // hid：被隐藏的资料夹及其所有子资料夹（限定 owner）。
    q.push_bind(owner_id);
    q.push(" AND file_type = ");
    q.push_bind(FILE_TYPE_FOLDER);
    q.push(
        " AND hide_from_photos = 1 UNION SELECT f.id FROM files f JOIN hid ON f.parent_id = hid.id \
         WHERE f.owner_id = ",
    );
    q.push_bind(owner_id);
    q.push(" AND f.file_type = ");
    q.push_bind(FILE_TYPE_FOLDER);
    q.push(")");
    if let Some(folder) = &filter.folder {
        // 校验资料夹归属当前账户且确为资料夹，再递归展开其子资料夹（同样限定 owner）。
        let entry = file_service::get_owned(db, owner_id, folder).await?;
        if !entry.is_folder() {
            return Err(AppError::BadRequest("folder 必须是资料夹".into()));
        }
        q.push(", sub(id) AS (SELECT ");
        q.push_bind(entry.id);
        q.push(
            " UNION ALL SELECT f.id FROM files f JOIN sub ON f.parent_id = sub.id \
             WHERE f.owner_id = ",
        );
        q.push_bind(owner_id);
        q.push(" AND f.file_type = ");
        q.push_bind(FILE_TYPE_FOLDER);
        q.push(" AND f.is_deleted = 0)");
    }
    q.push(" ");
    q.push(select);
    q.push(" FROM files");
    if let Some(album) = &filter.album {
        q.push(" JOIN album_items ai ON ai.file_id = files.id AND ai.album_id = ");
        q.push_bind(album.clone());
    }
    q.push(" WHERE owner_id = ");
    q.push_bind(owner_id);
    q.push(
        " AND is_deleted = 0 AND photo_at IS NOT NULL AND photo_source IS NOT NULL \
         AND (parent_id IS NULL OR parent_id NOT IN (SELECT id FROM hid)) AND mime_type LIKE ",
    );
    q.push_bind(format!("{IMAGE_MIME_PREFIX}%"));
    if filter.folder.is_some() {
        q.push(" AND parent_id IN (SELECT id FROM sub)");
    }
    match filter.hidden {
        HiddenMode::Exclude => {
            q.push(
                " AND NOT EXISTS (SELECT 1 FROM photo_hidden ph \
                 WHERE ph.file_id = files.id AND ph.owner_id = files.owner_id)",
            );
        }
        HiddenMode::Only => {
            q.push(
                " AND EXISTS (SELECT 1 FROM photo_hidden ph \
                 WHERE ph.file_id = files.id AND ph.owner_id = files.owner_id)",
            );
        }
        HiddenMode::Any => {}
    }
    if filter.favorite {
        q.push(
            " AND EXISTS (SELECT 1 FROM photo_favorites pf \
             WHERE pf.file_id = files.id AND pf.owner_id = files.owner_id)",
        );
    }
    if let Some(camera) = &filter.camera {
        q.push(concat!(" AND ", camera_expr!(), " = "));
        q.push_bind(camera.clone());
    }
    if let Some(place) = &filter.place {
        q.push(" AND place = ");
        q.push_bind(place.clone());
    }
    if let Some(b) = filter.bbox {
        q.push(" AND gps_lat BETWEEN ");
        q.push_bind(b.south);
        q.push(" AND ");
        q.push_bind(b.north);
        if b.west <= b.east {
            q.push(" AND gps_lon BETWEEN ");
            q.push_bind(b.west);
            q.push(" AND ");
            q.push_bind(b.east);
        } else {
            // 跨 180° 经线：经度在 [west, 180] 或 [-180, east]。
            q.push(" AND (gps_lon >= ");
            q.push_bind(b.west);
            q.push(" OR gps_lon <= ");
            q.push_bind(b.east);
            q.push(")");
        }
    }
    if let Some(country) = &filter.country {
        q.push(" AND place LIKE ");
        q.push_bind(format!("%, {country}"));
    }
    if filter.no_place {
        q.push(" AND place IS NULL");
    }
    if let Some(category) = filter.category {
        push_category(
            &mut q,
            category,
            filter.today.unwrap_or_else(|| Utc::now().date_naive()),
        );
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
    lang: Lang,
) -> AppResult<PhotoPage> {
    let limit = limit.clamp(1, MAX_LIMIT);

    // 相册按相册内位置升序，其余按拍摄时间倒序。
    let album_order = filter.album.is_some();
    let key = if album_order {
        "CAST(ai.position AS TEXT)"
    } else {
        "photo_at"
    };
    let mut q = photo_query(
        db,
        owner_id,
        filter,
        &format!("SELECT {PHOTO_COLUMNS}, {key} AS sort_key"),
    )
    .await?;
    if let Some(cursor) = cursor {
        let (k, id) = decode_cursor(cursor, album_order)?;
        if album_order {
            q.push(" AND (ai.position, id) > (");
            q.push_bind(k.parse::<i64>().unwrap_or(0));
        } else {
            q.push(" AND (photo_at, id) < (");
            q.push_bind(k);
        }
        q.push(", ");
        q.push_bind(id);
        q.push(")");
    }
    q.push(if album_order {
        " ORDER BY ai.position ASC, id ASC LIMIT "
    } else {
        " ORDER BY photo_at DESC, id DESC LIMIT "
    });
    q.push_bind(limit + 1);

    let mut rows: Vec<(PhotoRow, String)> = q
        .build()
        .try_map(|r: sqlx::sqlite::SqliteRow| {
            Ok((PhotoRow::from_row(&r)?, sqlx::Row::try_get(&r, "sort_key")?))
        })
        .fetch_all(db)
        .await?;

    let next_cursor = if rows.len() as i64 > limit {
        rows.truncate(limit as usize);
        rows.last().map(|(r, k)| encode_cursor(k, &r.id))
    } else {
        None
    };
    let items = into_items(
        db,
        owner_id,
        rows.into_iter().map(|(r, _)| r).collect(),
        lang,
    )
    .await?;
    Ok(PhotoPage { items, next_cursor })
}

/// 满足筛选条件的照片总数（与 [`list`] 同一套规则，不含游标与分页）。
pub async fn count(db: &Db, owner_id: &str, filter: &PhotoFilter) -> AppResult<i64> {
    let mut q = photo_query(db, owner_id, filter, "SELECT COUNT(*)").await?;
    let (total,): (i64,) = q.build_query_as().fetch_one(db).await?;
    Ok(total)
}

/// 账户选的地图服务商（R-104 e）；`unset` = 没选过，由 `GET /maps/config` 按语言给默认值。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum MapsChoice {
    Google,
    Amap,
    Unset,
}

impl MapsChoice {
    /// 与 JSON 里的写法一致。
    pub fn as_str(self) -> &'static str {
        match self {
            MapsChoice::Google => "google",
            MapsChoice::Amap => "amap",
            MapsChoice::Unset => "unset",
        }
    }

    /// 库里的值：`unset` 存 NULL。
    fn to_db(self) -> Option<&'static str> {
        (self != MapsChoice::Unset).then(|| self.as_str())
    }

    fn from_db(v: Option<&str>) -> Self {
        match v {
            Some("google") => MapsChoice::Google,
            Some("amap") => MapsChoice::Amap,
            _ => MapsChoice::Unset,
        }
    }
}

/// Photos 设置。
#[derive(Debug, Serialize, ToSchema)]
pub struct PhotosSettings {
    /// 新上传是否放进 `Photos/YYYY/MM` 子资料夹。
    pub organize_by_month: bool,
    /// 云盘根目录下 `Photos` 资料夹的 id；还没创建（第一次上传时才建）为 null。
    pub folder_id: Option<String>,
    /// 账户选的地图服务商：`google` / `amap` / `unset`（没选过）。
    pub maps_provider: MapsChoice,
}

/// 读取账户选的地图服务商（只看本人这一行）。
pub async fn get_maps_choice(db: &Db, owner_id: &str) -> AppResult<MapsChoice> {
    let (v,): (Option<String>,) = sqlx::query_as("SELECT maps_provider FROM users WHERE id = ?")
        .bind(owner_id)
        .fetch_one(db)
        .await?;
    Ok(MapsChoice::from_db(v.as_deref()))
}

/// 保存地图服务商选择，返回最新设置。
pub async fn set_maps_choice(
    db: &Db,
    owner_id: &str,
    choice: MapsChoice,
) -> AppResult<PhotosSettings> {
    sqlx::query("UPDATE users SET maps_provider = ? WHERE id = ?")
        .bind(choice.to_db())
        .bind(owner_id)
        .execute(db)
        .await?;
    get_settings(db, owner_id).await
}

/// 读取当前账户的 Photos 设置；`Photos` 资料夹按名字在根目录里找（只看本人、未删除）。
pub async fn get_settings(db: &Db, owner_id: &str) -> AppResult<PhotosSettings> {
    let (organize_by_month,): (bool,) =
        sqlx::query_as("SELECT photos_organize_by_month FROM users WHERE id = ?")
            .bind(owner_id)
            .fetch_one(db)
            .await?;
    let folder: Option<(String,)> = sqlx::query_as(
        "SELECT id FROM files WHERE owner_id = ? AND parent_id IS NULL AND file_type = ? \
         AND is_deleted = 0 AND name = ? ORDER BY created_at, id LIMIT 1",
    )
    .bind(owner_id)
    .bind(FILE_TYPE_FOLDER)
    .bind(PHOTOS_FOLDER_NAME)
    .fetch_optional(db)
    .await?;
    Ok(PhotosSettings {
        organize_by_month,
        folder_id: folder.map(|f| f.0),
        maps_provider: get_maps_choice(db, owner_id).await?,
    })
}

/// 保存「按年月归档」开关，返回最新设置。
pub async fn set_organize_by_month(db: &Db, owner_id: &str, on: bool) -> AppResult<PhotosSettings> {
    sqlx::query("UPDATE users SET photos_organize_by_month = ? WHERE id = ?")
        .bind(on)
        .bind(owner_id)
        .execute(db)
        .await?;
    get_settings(db, owner_id).await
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
    fn heic_and_avif_get_dimensions_and_heic_gets_its_exif_date() {
        let p = tmp("d.heic");
        std::fs::write(&p, include_bytes!("../../tests/fixtures/sample.heic")).unwrap();
        let m = read_meta(&p, "2026-01-01T00:00:00+00:00");
        assert_eq!((m.width, m.height), (Some(64), Some(48)));
        assert_eq!(m.photo_at, "2019-07-01T12:30:45Z");
        assert_eq!(m.source, SOURCE_EXIF);

        let p = tmp("d.avif");
        std::fs::write(&p, include_bytes!("../../tests/fixtures/sample.avif")).unwrap();
        let m = read_meta(&p, "2026-01-01T00:00:00+00:00");
        assert_eq!((m.width, m.height), (Some(64), Some(48)));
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
    fn given_values_are_checked_and_null_island_means_no_place() {
        let m = GivenMeta::parse(
            Some("1965-05-05T10:00:00+02:00"),
            Some(" 48.85 "),
            Some("2.35"),
        );
        assert_eq!(m.taken_at.as_deref(), Some("1965-05-05T08:00:00Z"));
        assert_eq!(m.gps, Some((48.85, 2.35)));
        assert_eq!(
            GivenMeta::parse(None, Some("0"), Some("10")).gps,
            Some((0.0, 10.0))
        );
        for t in [
            "",
            "1500000000",
            "1799-12-31T23:59:59Z",
            "2999-01-01T00:00:00Z",
        ] {
            assert_eq!(GivenMeta::parse(Some(t), None, None).taken_at, None, "{t}");
        }
        for (lat, lon) in [
            ("0", "0"),
            ("0.0", "-0.0"),
            ("91", "0"),
            ("0", "181"),
            ("NaN", "1"),
            ("inf", "1"),
            ("x", "1"),
        ] {
            assert_eq!(
                GivenMeta::parse(None, Some(lat), Some(lon)).gps,
                None,
                "{lat},{lon}"
            );
        }
        assert_eq!(GivenMeta::parse(None, Some("1"), None).gps, None);
    }

    #[test]
    fn cursor_round_trips_and_rejects_garbage() {
        let c = encode_cursor("2024-01-02T03:04:05Z", "abc");
        assert_eq!(
            decode_cursor(&c, false).unwrap(),
            ("2024-01-02T03:04:05Z".into(), "abc".into())
        );
        let enc = |s: &str| base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(s);
        assert!(decode_cursor("!!!", false).is_err());
        assert!(decode_cursor(&enc("nope"), false).is_err());
        assert!(decode_cursor(&enc("x|y"), false).is_err());
        // 相册游标的键是整数位置，时间格式的游标在相册里无效，反之亦然。
        assert_eq!(
            decode_cursor(&encode_cursor("7", "abc"), true).unwrap(),
            ("7".into(), "abc".into())
        );
        assert!(decode_cursor(&c, true).is_err());
        assert!(decode_cursor(&encode_cursor("7", "abc"), false).is_err());
    }

    #[test]
    fn bbox_parses_valid_boxes_and_rejects_the_rest() {
        let b = Bbox::parse("-10.5, 20,30,40.25").unwrap();
        assert_eq!(
            (b.west, b.south, b.east, b.north),
            (-10.5, 20.0, 30.0, 40.25)
        );
        // west > east 是跨 180° 经线的框，合法。
        assert!(Bbox::parse("170,-10,-170,10").is_ok());
        for bad in [
            "",
            "1,2,3",
            "1,2,3,4,5",
            "a,2,3,4",
            "1,2,3,NaN",
            "1,2,inf,4",
            "-181,0,0,1",
            "0,0,181,1",
            "0,-91,1,0",
            "0,0,1,91",
            "0,10,1,5",
        ] {
            assert!(Bbox::parse(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn gps_rationals_become_signed_decimal_degrees() {
        let r = |n, d| exif::Rational { num: n, denom: d };
        let v = [r(48, 1), r(51, 1), r(2400, 100)];
        let north = gps_degrees(&v, b"N").unwrap();
        assert!((north - 48.8567).abs() < 1e-3);
        assert!(gps_degrees(&v, b"S").unwrap() < 0.0);
        assert!(gps_degrees(&v, b"W").unwrap() < 0.0);
        assert_eq!(gps_degrees(&v[..2], b"N"), None);
    }

    #[test]
    fn webp_animation_flag_comes_from_the_anim_chunk() {
        assert!(webp_is_animated(
            b"RIFF\x20\0\0\0WEBPVP8X\x0a\0\0\0\x02\0\0\0\0\0\0\0ANIM"
        ));
        assert!(!webp_is_animated(
            b"RIFF\x20\0\0\0WEBPVP8 \x0a\0\0\0\0\0\0\0\0\0\0\0"
        ));
    }
}

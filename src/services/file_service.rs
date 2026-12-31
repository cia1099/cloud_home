//! 文件与资料夹业务逻辑。

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use chrono::{DateTime, TimeDelta, Utc};

use crate::db::Db;
use crate::drive::path_resolver;
use crate::error::{AppError, AppResult};
use crate::models::file::{FILE_TYPE_FOLDER, FileEntry};
use crate::services::photo_service::GivenMeta;
use crate::util::now_rfc3339;

/// 浏览器时钟可以比盒子快多少，客户端给的时间仍算数。
pub const CLOCK_SKEW: TimeDelta = TimeDelta::minutes(5);

/// 资料夹允许的颜色（`files.color` 只会是其中之一或 NULL）。
pub const FOLDER_COLORS: [&str; 7] = ["red", "orange", "yellow", "green", "blue", "purple", "gray"];

/// 「查名称是否空闲 → 写入」必须一气呵成：新建、改名、移动、还原都要持有这把锁（B-017）。
/// 唯一索引顶不了这件事：它从不比较根目录的 NULL `parent_id`。
pub static NAME_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// 设置或清除（`None`）资料夹颜色；只能是本人的资料夹，颜色不在白名单返回 400 `INVALID_FOLDER_COLOR`。
pub async fn set_folder_color(
    db: &Db,
    owner_id: &str,
    id: &str,
    color: Option<&str>,
) -> AppResult<FileEntry> {
    if let Some(c) = color
        && !FOLDER_COLORS.contains(&c)
    {
        return Err(AppError::Coded(
            axum::http::StatusCode::BAD_REQUEST,
            "INVALID_FOLDER_COLOR",
            format!("颜色必须是 {} 之一", FOLDER_COLORS.join("/")),
        ));
    }
    let entry = get_owned(db, owner_id, id).await?;
    if !entry.is_folder() {
        return Err(AppError::BadRequest("只有资料夹可以设置颜色".into()));
    }
    sqlx::query("UPDATE files SET color = ? WHERE id = ? AND owner_id = ?")
        .bind(color)
        .bind(id)
        .bind(owner_id)
        .execute(db)
        .await?;
    get_owned(db, owner_id, id).await
}

/// 获取单个文件（强制账户隔离），不存在或非本人所有返回 404。
pub async fn get_owned(db: &Db, owner_id: &str, id: &str) -> AppResult<FileEntry> {
    let entry = sqlx::query_as::<_, FileEntry>(
        "SELECT * FROM files WHERE id = ? AND owner_id = ? AND is_deleted = 0",
    )
    .bind(id)
    .bind(owner_id)
    .fetch_optional(db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(entry)
}

/// 列出某目录（`parent_id` 为 None 表示根目录）下未删除的内容。
pub async fn list_dir(
    db: &Db,
    owner_id: &str,
    parent_id: Option<&str>,
) -> AppResult<Vec<FileEntry>> {
    let rows =
        match parent_id {
            Some(pid) => {
                // 校验父目录存在且属于本人。
                let parent = get_owned(db, owner_id, pid).await?;
                if !parent.is_folder() {
                    return Err(AppError::BadRequest("parent_id 不是资料夹".into()));
                }
                sqlx::query_as::<_, FileEntry>(
                    "SELECT * FROM files WHERE owner_id = ? AND parent_id = ? AND is_deleted = 0 \
                 ORDER BY file_type DESC, name ASC",
                )
                .bind(owner_id)
                .bind(pid)
                .fetch_all(db)
                .await?
            }
            None => sqlx::query_as::<_, FileEntry>(
                "SELECT * FROM files WHERE owner_id = ? AND parent_id IS NULL AND is_deleted = 0 \
                 ORDER BY file_type DESC, name ASC",
            )
            .bind(owner_id)
            .fetch_all(db)
            .await?,
        };
    Ok(rows)
}

/// 校验父目录合法（存在、属于本人、且为资料夹）。`None` 表示根目录，直接放行。
pub async fn validate_parent(db: &Db, owner_id: &str, parent_id: Option<&str>) -> AppResult<()> {
    if let Some(pid) = parent_id {
        let parent = get_owned(db, owner_id, pid).await?;
        if !parent.is_folder() {
            return Err(AppError::BadRequest("target_parent_id 不是资料夹".into()));
        }
    }
    Ok(())
}

/// 某目录下是否已存在同名（未删除）项目。
pub async fn name_taken(
    db: &Db,
    owner_id: &str,
    parent_id: Option<&str>,
    name: &str,
) -> AppResult<bool> {
    let exists: Option<(String,)> = match parent_id {
        Some(pid) => sqlx::query_as(
            "SELECT id FROM files WHERE owner_id = ? AND parent_id = ? AND name = ? AND is_deleted = 0",
        )
        .bind(owner_id)
        .bind(pid)
        .bind(name)
        .fetch_optional(db)
        .await?,
        None => sqlx::query_as(
            "SELECT id FROM files WHERE owner_id = ? AND parent_id IS NULL AND name = ? AND is_deleted = 0",
        )
        .bind(owner_id)
        .bind(name)
        .fetch_optional(db)
        .await?,
    };
    Ok(exists.is_some())
}

/// 确认同目录下没有重名（未删除）项目，否则返回 409。
pub async fn ensure_name_available(
    db: &Db,
    owner_id: &str,
    parent_id: Option<&str>,
    name: &str,
) -> AppResult<()> {
    if name_taken(db, owner_id, parent_id, name).await? {
        return Err(AppError::Conflict(format!("已存在同名项目: {name}")));
    }
    Ok(())
}

/// 将文件名拆分为主干与扩展名（含前导点）；资料夹或无扩展名时后者为空串。
/// 首字符为 `.` 的隐藏文件（如 `.gitignore`）不视为有扩展名。
fn split_stem_ext(name: &str, is_folder: bool) -> (&str, &str) {
    if is_folder {
        return (name, "");
    }
    match name.rfind('.') {
        Some(pos) if pos > 0 => (&name[..pos], &name[pos..]),
        _ => (name, ""),
    }
}

/// 若 `desired` 在目标目录下已被占用，仿照操作系统复制文件的做法，
/// 依次尝试 `stem(1)ext`、`stem(2)ext`……直到找到可用名称；否则原样返回。
pub async fn dedupe_name(
    db: &Db,
    owner_id: &str,
    parent_id: Option<&str>,
    desired: &str,
    is_folder: bool,
) -> AppResult<String> {
    if !name_taken(db, owner_id, parent_id, desired).await? {
        return Ok(desired.to_string());
    }
    let (stem, ext) = split_stem_ext(desired, is_folder);
    for n in 1..10_000 {
        let candidate = format!("{stem}({n}){ext}");
        if !name_taken(db, owner_id, parent_id, &candidate).await? {
            return Ok(candidate);
        }
    }
    Err(AppError::Conflict(format!("无法为 {desired} 生成可用名称")))
}

/// 解析上传时带来的「原文件修改时间」（RFC 3339）。解析不了、早于 1970 年、或比现在晚
/// [`CLOCK_SKEW`] 以上的值视为没有（调用方回退到上传时间），从不让上传失败。
pub fn client_modified_time(value: &str) -> Option<DateTime<Utc>> {
    let t = DateTime::parse_from_rfc3339(value.trim()).ok()?.to_utc();
    (t >= DateTime::UNIX_EPOCH && t <= Utc::now() + CLOCK_SKEW).then_some(t)
}

/// 插入一条文件/资料夹行。同名已存在时不拒绝，实际名称见返回值（[`dedupe_name`]）。
/// `updated_at` 是内容的修改时间：`modified_at` 给了就用它，否则同 `created_at`（现在）。
/// `given`（随上传给出的拍摄时间与地点）同一条语句写入：之后的每次扫描都看得到它。
#[allow(clippy::too_many_arguments)]
pub async fn insert_entry(
    db: &Db,
    id: &str,
    owner_id: &str,
    parent_id: Option<&str>,
    drive_id: &str,
    name: &str,
    file_type: &str,
    size_bytes: i64,
    mime_type: Option<&str>,
    physical_path: Option<&str>,
    modified_at: Option<DateTime<Utc>>,
    given: &GivenMeta,
) -> AppResult<FileEntry> {
    let _names = NAME_LOCK.lock().await;
    let name = dedupe_name(db, owner_id, parent_id, name, file_type == FILE_TYPE_FOLDER).await?;
    let now = now_rfc3339();
    sqlx::query(
        "INSERT INTO files \
         (id, owner_id, parent_id, drive_id, name, file_type, size_bytes, mime_type, physical_path, created_at, updated_at, is_deleted, \
          given_taken_at, given_lat, given_lon) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)",
    )
    .bind(id)
    .bind(owner_id)
    .bind(parent_id)
    .bind(drive_id)
    .bind(&name)
    .bind(file_type)
    .bind(size_bytes)
    .bind(mime_type)
    .bind(physical_path)
    .bind(&now)
    .bind(modified_at.map_or_else(|| now.clone(), |t| t.to_rfc3339()))
    .bind(&given.taken_at)
    .bind(given.gps.map(|g| g.0))
    .bind(given.gps.map(|g| g.1))
    .execute(db)
    .await?;

    get_owned(db, owner_id, id).await
}

/// 重命名文件/资料夹。
pub async fn rename(db: &Db, owner_id: &str, id: &str, new_name: &str) -> AppResult<FileEntry> {
    let _names = NAME_LOCK.lock().await;
    let entry = get_owned(db, owner_id, id).await?;
    validate_name(new_name)?;
    ensure_name_available(db, owner_id, entry.parent_id.as_deref(), new_name).await?;

    sqlx::query("UPDATE files SET name = ? WHERE id = ? AND owner_id = ?")
        .bind(new_name)
        .bind(id)
        .bind(owner_id)
        .execute(db)
        .await?;

    get_owned(db, owner_id, id).await
}

/// 移动文件/资料夹到新的父目录。
pub async fn move_entry(
    db: &Db,
    owner_id: &str,
    id: &str,
    target_parent_id: Option<&str>,
) -> AppResult<FileEntry> {
    let _names = NAME_LOCK.lock().await;
    let entry = get_owned(db, owner_id, id).await?;
    validate_parent(db, owner_id, target_parent_id).await?;

    // 禁止移动到自身或自身子孙下，避免形成环。
    if let Some(target) = target_parent_id
        && (target == id || is_descendant(db, owner_id, id, target).await?)
    {
        return Err(AppError::BadRequest(
            "不能将资料夹移动到自身或其子目录".into(),
        ));
    }

    ensure_name_available(db, owner_id, target_parent_id, &entry.name).await?;

    sqlx::query("UPDATE files SET parent_id = ? WHERE id = ? AND owner_id = ?")
        .bind(target_parent_id)
        .bind(id)
        .bind(owner_id)
        .execute(db)
        .await?;

    get_owned(db, owner_id, id).await
}

/// `candidate` 是否为 `ancestor` 的子孙。
async fn is_descendant(
    db: &Db,
    owner_id: &str,
    ancestor: &str,
    candidate: &str,
) -> AppResult<bool> {
    let mut current = Some(candidate.to_string());
    while let Some(id) = current {
        let row: Option<(Option<String>,)> =
            sqlx::query_as("SELECT parent_id FROM files WHERE id = ? AND owner_id = ?")
                .bind(&id)
                .bind(owner_id)
                .fetch_optional(db)
                .await?;
        match row {
            Some((parent,)) => {
                if parent.as_deref() == Some(ancestor) {
                    return Ok(true);
                }
                current = parent;
            }
            None => break,
        }
    }
    Ok(false)
}

/// 收集归某个节点所有的子树 id（含自身），供软删除、还原与永久删除共用。
/// 有自己回收站记录的子孙只属于那条记录，连同其下的一切都不收集。
pub async fn collect_subtree_ids(db: &Db, owner_id: &str, root_id: &str) -> AppResult<Vec<String>> {
    let mut result = vec![root_id.to_string()];
    let mut queue = vec![root_id.to_string()];

    while let Some(current) = queue.pop() {
        let children: Vec<(String,)> = sqlx::query_as(
            "SELECT id FROM files WHERE parent_id = ? AND owner_id = ? \
                 AND NOT EXISTS (SELECT 1 FROM trash WHERE trash.file_id = files.id)",
        )
        .bind(&current)
        .bind(owner_id)
        .fetch_all(db)
        .await?;
        for (child_id,) in children {
            result.push(child_id.clone());
            queue.push(child_id);
        }
    }
    Ok(result)
}

/// 资料夹下（递归、不含回收站）的文件数与总字节数。
pub async fn folder_totals(db: &Db, owner_id: &str, folder_id: &str) -> AppResult<(i64, i64)> {
    let totals = sqlx::query_as(
        "WITH RECURSIVE sub(id, file_type, size_bytes) AS ( \
             SELECT id, file_type, size_bytes FROM files \
             WHERE id = ?1 AND owner_id = ?2 AND is_deleted = 0 \
             UNION ALL \
             SELECT f.id, f.file_type, f.size_bytes FROM files f JOIN sub s ON f.parent_id = s.id \
             WHERE f.owner_id = ?2 AND f.is_deleted = 0 \
         ) SELECT COUNT(*), COALESCE(SUM(size_bytes), 0) FROM sub WHERE file_type = 'file'",
    )
    .bind(folder_id)
    .bind(owner_id)
    .fetch_one(db)
    .await?;
    Ok(totals)
}

/// 覆盖保存文件内容的大小上限（5 MiB）：只给网页编辑器存文本用，不是通用上传。
pub const MAX_CONTENT_BYTES: usize = 5 * 1024 * 1024;

/// 能在网页里当文本编辑的文件：`text/*`、JSON，或没有可识别扩展名（如 `README`）。
fn is_editable_text(mime: Option<&str>) -> bool {
    mime.is_none_or(|m| m.starts_with("text/") || m == "application/json")
}

/// 写入会多占 `delta` 字节时，硬盘剩余空间 `available` 是否够用（缩小或持平恒通过）。
fn ensure_space(delta: i64, available: i64) -> AppResult<()> {
    if delta > available {
        return Err(AppError::InsufficientStorage);
    }
    Ok(())
}

/// 整体替换一个文本文件的内容（乐观并发）。
///
/// `expected_version` 是客户端最后一次看到的 `updated_at`，与当前不一致返回 412。
/// 写入是原子的：先写同目录临时文件并 fsync，再在持有 SQLite 写锁的事务里以
/// `WHERE updated_at = ?` 条件更新 size/updated_at（两个标签页同时保存只有一个能成），
/// 最后 rename 覆盖；rename 失败则回滚事务，库与盘保持一致。
/// 所有查询都带 `owner_id`，别人的文件与回收站里的文件一律 404。
pub async fn replace_content(
    db: &Db,
    data_root: &Path,
    owner_id: &str,
    id: &str,
    expected_version: &str,
    content: &[u8],
) -> AppResult<FileEntry> {
    let entry = get_owned(db, owner_id, id).await?;
    if entry.is_folder() {
        return Err(AppError::BadRequest("资料夹没有内容可保存".into()));
    }
    if !is_editable_text(entry.mime_type.as_deref()) {
        return Err(AppError::BadRequest("只能覆盖保存文本文件".into()));
    }
    if entry.updated_at != expected_version {
        return Err(AppError::PreconditionFailed);
    }
    if content.len() > MAX_CONTENT_BYTES {
        return Err(AppError::PayloadTooLarge);
    }
    let new_size = content.len() as i64;
    let (_, available) = crate::services::usage_service::statvfs_bytes(data_root).await?;
    ensure_space(new_size - entry.size_bytes, available)?;

    let path = path_resolver::file_path(data_root, owner_id, id);
    let tmp = path.with_file_name(format!("{id}.tmp-{}", uuid::Uuid::new_v4()));
    if let Err(e) = write_synced(&tmp, content).await {
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(e.into());
    }

    let swap = async {
        let mut tx = db.begin().await?;
        let changed = sqlx::query(
            "UPDATE files SET size_bytes = ?, updated_at = ? \
             WHERE id = ? AND owner_id = ? AND is_deleted = 0 AND updated_at = ?",
        )
        .bind(new_size)
        .bind(now_rfc3339())
        .bind(id)
        .bind(owner_id)
        .bind(expected_version)
        .execute(&mut *tx)
        .await?
        .rows_affected();
        if changed == 0 {
            return Err(AppError::PreconditionFailed);
        }
        tokio::fs::rename(&tmp, &path).await?;
        tx.commit().await?;
        Ok::<(), AppError>(())
    }
    .await;
    if let Err(e) = swap {
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(e);
    }
    get_owned(db, owner_id, id).await
}

async fn write_synced(path: &Path, content: &[u8]) -> std::io::Result<()> {
    use tokio::io::AsyncWriteExt;
    let mut f = tokio::fs::File::create(path).await?;
    f.write_all(content).await?;
    f.sync_all().await
}

/// `.` 与 `..` 在路径里指当前 / 上级目录，不能当名称，也不能进归档路径。
fn is_dot_name(name: &str) -> bool {
    matches!(name.trim(), "." | "..")
}

/// 归档路径里的一段：旧数据里叫 `.` / `..` 的项目写成 `_`。
fn archive_segment(name: &str) -> &str {
    if is_dot_name(name) { "_" } else { name }
}

/// 名称合法性校验（非空、不是 `.` / `..`、无路径分隔符）。
pub fn validate_name(name: &str) -> AppResult<()> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::BadRequest("名称不能为空".into()));
    }
    if trimmed.len() > 255 {
        return Err(AppError::BadRequest("名称过长".into()));
    }
    if is_dot_name(trimmed) || trimmed.contains(['/', '\\', '\0']) {
        return Err(AppError::BadRequest("名称含有非法字符".into()));
    }
    Ok(())
}

/// 按文件名推断 MIME；将 mime_guess 的非标准媒体类型纠正为浏览器认可的标准值
/// （Safari 播放音视频时会严格依据 `Content-Type`）。
pub fn guess_mime(name: &str) -> Option<String> {
    let mime = mime_guess::from_path(name).first_raw()?;
    let normalized = match mime {
        "audio/m4a" => "audio/mp4",
        "video/x-m4v" => "video/mp4",
        other => other,
    };
    Some(normalized.to_string())
}

/// 供搜索使用：判断类型字符串是否合法。
pub fn is_valid_type_filter(t: &str) -> bool {
    t == crate::models::file::FILE_TYPE_FILE || t == FILE_TYPE_FOLDER
}

/// 一条待打包进 ZIP 的文件条目。
pub struct DownloadEntry {
    /// 在 ZIP 归档内的相对路径（含资料夹层级前缀）。
    pub zip_path: String,
    /// 磁盘上的物理路径。
    pub physical_path: PathBuf,
}

/// 展开一批 id（文件或资料夹，资料夹递归展开）为待打包的文件条目列表，
/// 并计算各自在 ZIP 内的相对路径。任一 id 不存在或非本人所有则返回 404。
///
/// 同一物理文件若因多个所选 id 重叠而被多次收集（如同时选中某资料夹及其子文件），
/// 仅保留第一次出现的路径，避免归档内重复。
pub async fn collect_download_entries(
    db: &Db,
    data_root: &Path,
    owner_id: &str,
    ids: &[String],
) -> AppResult<Vec<DownloadEntry>> {
    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    // (节点, 该节点在 ZIP 内的路径前缀)。用栈做迭代式深度优先展开，避免异步递归。
    let mut stack: Vec<(FileEntry, String)> = Vec::new();

    for root_id in ids {
        let root = get_owned(db, owner_id, root_id).await?;
        stack.push((root, String::new()));
    }

    while let Some((node, prefix)) = stack.pop() {
        // 归档路径只在这里拼。
        let path = format!("{prefix}{}", archive_segment(&node.name));
        if node.is_folder() {
            let children = sqlx::query_as::<_, FileEntry>(
                "SELECT * FROM files WHERE owner_id = ? AND parent_id = ? AND is_deleted = 0 \
                 ORDER BY file_type DESC, name ASC",
            )
            .bind(owner_id)
            .bind(&node.id)
            .fetch_all(db)
            .await?;
            let child_prefix = format!("{path}/");
            for child in children {
                stack.push((child, child_prefix.clone()));
            }
        } else {
            if !seen.insert(node.id.clone()) {
                continue;
            }
            entries.push(DownloadEntry {
                zip_path: path,
                physical_path: path_resolver::file_path(data_root, owner_id, &node.id),
            });
        }
    }

    Ok(entries)
}

/// 由 parent_id 向上拼出可读路径，如 `Documents/2025`。根目录返回空字符串。
///
/// 供 `handlers/search.rs`（展示 `parent_path`）与审计日志（拼 `file_path`）共用。
pub async fn parent_path(db: &Db, owner_id: &str, parent_id: Option<&str>) -> AppResult<String> {
    let mut segments: Vec<String> = Vec::new();
    let mut current = parent_id.map(|s| s.to_string());
    // 限制深度，防御异常数据形成的环。
    let mut guard = 0;
    while let Some(id) = current {
        guard += 1;
        if guard > 256 {
            break;
        }
        let row: Option<(String, Option<String>)> =
            sqlx::query_as("SELECT name, parent_id FROM files WHERE id = ? AND owner_id = ?")
                .bind(&id)
                .bind(owner_id)
                .fetch_optional(db)
                .await?;
        match row {
            Some((name, parent)) => {
                segments.push(name);
                current = parent;
            }
            None => break,
        }
    }
    segments.reverse();
    Ok(segments.join("/"))
}

/// `parent_path` 加上叶子名，拼出完整逻辑路径，如 `Documents/2025/photo.jpg`。
/// 供审计日志使用；日志调用方应以 `.unwrap_or_else(|_| "?".into())` 兜底，
/// 绝不能让拼路径失败连累一个本已成功的操作返回 500。
pub async fn full_path(
    db: &Db,
    owner_id: &str,
    parent_id: Option<&str>,
    name: &str,
) -> AppResult<String> {
    let parent = parent_path(db, owner_id, parent_id).await?;
    if parent.is_empty() {
        Ok(name.to_string())
    } else {
        Ok(format!("{parent}/{name}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_stem_ext_simple_file() {
        assert_eq!(split_stem_ext("photo.jpg", false), ("photo", ".jpg"));
    }

    #[test]
    fn split_stem_ext_multi_dot() {
        assert_eq!(
            split_stem_ext("archive.tar.gz", false),
            ("archive.tar", ".gz")
        );
    }

    #[test]
    fn split_stem_ext_dotfile_has_no_extension() {
        assert_eq!(split_stem_ext(".gitignore", false), (".gitignore", ""));
    }

    #[test]
    fn split_stem_ext_no_extension() {
        assert_eq!(split_stem_ext("Makefile", false), ("Makefile", ""));
    }

    #[test]
    fn split_stem_ext_folder_never_split() {
        assert_eq!(split_stem_ext("Documents.old", true), ("Documents.old", ""));
    }

    #[test]
    fn dedupe_suffix_has_no_space() {
        let (stem, ext) = split_stem_ext("photo.jpg", false);
        assert_eq!(format!("{stem}(1){ext}"), "photo(1).jpg");
    }

    #[test]
    fn editable_text_mimes() {
        assert!(is_editable_text(Some("text/markdown")));
        assert!(is_editable_text(Some("application/json")));
        assert!(is_editable_text(None));
        assert!(!is_editable_text(Some("image/png")));
        assert!(!is_editable_text(Some("application/pdf")));
    }

    #[test]
    fn ensure_space_only_counts_growth() {
        assert!(ensure_space(100, 100).is_ok());
        assert!(matches!(
            ensure_space(101, 100),
            Err(AppError::InsufficientStorage)
        ));
        assert!(ensure_space(-50, 0).is_ok());
        assert!(ensure_space(0, 0).is_ok());
    }
}

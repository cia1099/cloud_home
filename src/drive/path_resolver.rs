//! 逻辑 file_id → 硬盘物理路径解析。
//!
//! 物理路径完全由服务端基于 UUID 生成，用户提供的 `name` 永不参与路径构造，
//! 以防路径遍历攻击。

use std::path::{Path, PathBuf};

/// SQLite 数据库文件名（存放在数据根目录下）。
pub const DB_FILE_NAME: &str = "cloud_home.db";

/// 数据根目录：`{mount_path}/{data_dir}`。
pub fn data_root(mount_path: &Path, data_dir: &str) -> PathBuf {
    mount_path.join(data_dir)
}

/// 数据库文件路径：`{data_root}/cloud_home.db`。
pub fn db_path(data_root: &Path) -> PathBuf {
    data_root.join(DB_FILE_NAME)
}

/// 某个文件的物理存储目录：`{data_root}/users/{user_id}/{uuid[0..2]}`。
pub fn file_dir(data_root: &Path, user_id: &str, file_id: &str) -> PathBuf {
    let shard = &file_id[..file_id.len().min(2)];
    data_root.join("users").join(user_id).join(shard)
}

/// 某个文件的完整物理路径：`{file_dir}/{file_id}`。
pub fn file_path(data_root: &Path, user_id: &str, file_id: &str) -> PathBuf {
    file_dir(data_root, user_id, file_id).join(file_id)
}

/// 上传中标记的目录：`{data_root}/users/{user_id}/.uploading`（见 `upload_service`）。
pub fn upload_marker_dir(data_root: &Path, user_id: &str) -> PathBuf {
    data_root.join("users").join(user_id).join(".uploading")
}

/// 某次上传的标记文件路径。
pub fn upload_marker_path(data_root: &Path, user_id: &str, file_id: &str) -> PathBuf {
    upload_marker_dir(data_root, user_id).join(file_id)
}

/// 媒体信息缓存目录：`{data_root}/users/{user_id}/.media`，放 `{file_id}.json`（时长、标签）与
/// `{file_id}.jpg`（视频封面帧 / 音频封面）。随账户目录存放，天然按账户隔离。
pub fn media_cache_dir(data_root: &Path, user_id: &str) -> PathBuf {
    data_root.join("users").join(user_id).join(".media")
}

/// 媒体信息缓存文件路径（`ext` 为 `json` 或 `jpg`）。
pub fn media_cache_path(data_root: &Path, user_id: &str, file_id: &str, ext: &str) -> PathBuf {
    media_cache_dir(data_root, user_id).join(format!("{file_id}.{ext}"))
}

/// 缩略图缓存路径：`{data_root}/users/{user_id}/.thumbnails/{file_id}_{size}.jpg`。
pub fn thumbnail_path(data_root: &Path, user_id: &str, file_id: &str, size: u32) -> PathBuf {
    data_root
        .join("users")
        .join(user_id)
        .join(".thumbnails")
        .join(format!("{file_id}_{size}.jpg"))
}

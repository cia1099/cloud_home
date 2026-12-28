//! 图片缩略图生成与磁盘缓存。

use std::path::Path;
use std::sync::Arc;

use image::imageops::FilterType;
use image::metadata::Orientation;
use image::{DynamicImage, ImageDecoder, ImageReader};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::drive::path_resolver;
use crate::error::{AppError, AppResult};
use crate::models::file::FileEntry;
use crate::services::heif_image;

/// 允许的缩略图尺寸（最长边像素），限制枚举值以防止任意 size 参数导致缓存膨胀。
pub const ALLOWED_SIZES: &[u32] = &[64, 128, 256, 512, 1024, 2048];

/// 公开链接只给小图（分享页的缩略图条）。
pub const PUBLIC_SIZES: &[u32] = &[64, 128, 256];

/// 全机同时为公开链接生成缩略图的上限（不用登录就能触发解码）。
const PUBLIC_GENERATIONS: usize = 2;

/// 公开链接未命中缓存的请求上限（正在生成 + 排队）：一条缩略图条最多 25 张，容得下 8 个访客同时打开。
const PUBLIC_PENDING: usize = 200;

/// 公开链接生成缩略图的闸门，全机一个。命中缓存的请求不经过它。
pub struct PublicGate {
    pending: Arc<Semaphore>,
    running: Arc<Semaphore>,
}

impl Default for PublicGate {
    fn default() -> Self {
        Self {
            pending: Arc::new(Semaphore::new(PUBLIC_PENDING)),
            running: Arc::new(Semaphore::new(PUBLIC_GENERATIONS)),
        }
    }
}

impl PublicGate {
    /// 排队等一个生成名额；排队已满直接 [`AppError::ThumbnailBusy`]。
    async fn enter(&self) -> AppResult<(OwnedSemaphorePermit, OwnedSemaphorePermit)> {
        let pending = self
            .pending
            .clone()
            .try_acquire_owned()
            .map_err(|_| AppError::ThumbnailBusy)?;
        let running = self
            .running
            .clone()
            .acquire_owned()
            .await
            .map_err(|e| AppError::Other(anyhow::anyhow!("缩略图名额已关闭: {e}")))?;
        Ok((pending, running))
    }
}

/// 生成（或读取磁盘缓存的）缩略图，返回 JPEG 字节。`public` 是公开链接的请求：
/// 尺寸只限 [`PUBLIC_SIZES`]，生成要过 [`PublicGate`]。
pub async fn get_or_create(
    data_root: &Path,
    owner_id: &str,
    entry: &FileEntry,
    size: u32,
    public: Option<&PublicGate>,
) -> AppResult<Vec<u8>> {
    if !entry.is_image() {
        return Err(AppError::BadRequest("仅支持图片文件生成缩略图".into()));
    }
    let allowed = if public.is_some() {
        PUBLIC_SIZES
    } else {
        ALLOWED_SIZES
    };
    if !allowed.contains(&size) {
        return Err(AppError::BadRequest(format!(
            "size 必须是以下之一: {allowed:?}"
        )));
    }

    let cache_path = path_resolver::thumbnail_path(data_root, owner_id, &entry.id, size);
    if let Ok(bytes) = tokio::fs::read(&cache_path).await {
        return Ok(bytes);
    }

    let permits = match public {
        Some(gate) => Some(gate.enter().await?),
        None => None,
    };
    // 排队期间别的请求可能已经生成好了。
    if permits.is_some()
        && let Ok(bytes) = tokio::fs::read(&cache_path).await
    {
        return Ok(bytes);
    }

    let source_path = path_resolver::file_path(data_root, owner_id, &entry.id);

    // 名额跟着阻塞任务走：客户端中途断开，解码没结束就不归还。
    tokio::task::spawn_blocking(move || {
        let _permits = permits;
        generate(&source_path, &cache_path, size)
    })
    .await
    .map_err(|e| AppError::Other(anyhow::anyhow!("缩略图任务失败: {e}")))?
}

/// 阻塞式解码 + 缩放 + 编码 + 写入缓存，供 `spawn_blocking` 调用。
fn generate(source_path: &Path, cache_path: &Path, size: u32) -> AppResult<Vec<u8>> {
    let (img, orientation) = if let Some(format) = heif_image::sniff_file(source_path) {
        // HEIC/AVIF 由解码器按文件内的 irot/imir 转正，不再套 EXIF 方向。
        let img = heif_image::decode(source_path, format)
            .map_err(|e| AppError::BadRequest(format!("无法解码图片: {e}")))?;
        (img, Orientation::NoTransforms)
    } else {
        // 物理文件名为不带扩展名的 UUID，需按内容猜测格式而非按扩展名。
        let mut decoder = ImageReader::open(source_path)
            .map_err(|_| AppError::NotFound)?
            .with_guessed_format()
            .map_err(|e| AppError::Other(anyhow::anyhow!("读取图片失败: {e}")))?
            .into_decoder()
            .map_err(|e| AppError::BadRequest(format!("无法解码图片: {e}")))?;
        let (width, height) = decoder.dimensions();
        if u64::from(width) * u64::from(height) > heif_image::MAX_PIXELS {
            return Err(AppError::BadRequest("图片尺寸过大".into()));
        }
        // EXIF 方向：手机竖拍的照片像素是横的，缩略图要转正（读不到按不旋转处理）。
        let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
        let img = DynamicImage::from_decoder(decoder)
            .map_err(|e| AppError::BadRequest(format!("无法解码图片: {e}")))?;
        (img, orientation)
    };

    // 先缩小再旋转，旋转的像素量小得多。
    let mut thumb = img.resize(size, size, FilterType::Lanczos3);
    thumb.apply_orientation(orientation);

    let mut buf = Vec::new();
    thumb
        .write_to(
            &mut std::io::Cursor::new(&mut buf),
            image::ImageFormat::Jpeg,
        )
        .map_err(|e| AppError::Other(anyhow::anyhow!("缩略图编码失败: {e}")))?;

    if let Some(parent) = cache_path.parent() {
        // 缓存目录创建失败不影响本次响应，仅跳过缓存写入。
        let _ = std::fs::create_dir_all(parent);
    }
    // 写完再改名：同时来的请求不会读到写了一半的缓存。
    let partial = cache_path.with_extension(uuid::Uuid::new_v4().to_string());
    if std::fs::write(&partial, &buf)
        .and_then(|()| std::fs::rename(&partial, cache_path))
        .is_err()
    {
        let _ = std::fs::remove_file(&partial);
    }

    Ok(buf)
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    fn image_entry(data_root: &Path, id: &str) -> FileEntry {
        let entry = FileEntry {
            id: id.into(),
            parent_id: None,
            name: format!("{id}.png"),
            file_type: "file".into(),
            size_bytes: 0,
            mime_type: Some("image/png".into()),
            created_at: String::new(),
            updated_at: String::new(),
            hide_from_photos: false,
            color: None,
        };
        let path = path_resolver::file_path(data_root, "o", id);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        image::RgbImage::new(300, 200)
            .save_with_format(path, image::ImageFormat::Png)
            .unwrap();
        entry
    }

    #[tokio::test]
    async fn public_generation_waits_for_a_slot_refuses_a_full_queue_and_skips_both_on_a_hit() {
        let root = std::env::temp_dir().join(format!("ch-thumb-{}", uuid::Uuid::new_v4()));
        let cached = image_entry(&root, "cached");
        let fresh = image_entry(&root, "fresh");
        let gate = PublicGate::default();
        let get = |entry| get_or_create(&root, "o", entry, 64, Some(&gate));
        get(&cached).await.unwrap();

        let running = gate.running.clone().try_acquire_many_owned(2).unwrap();
        // 两个名额都占着：未缓存的要等，缓存命中照常。
        let waited = tokio::time::timeout(Duration::from_millis(300), get(&fresh)).await;
        assert!(waited.is_err(), "超过 2 个同时生成");
        get(&cached).await.unwrap();

        let all = PUBLIC_PENDING as u32;
        let queue = gate.pending.clone().try_acquire_many_owned(all).unwrap();
        assert!(matches!(get(&fresh).await, Err(AppError::ThumbnailBusy)));
        get(&cached).await.unwrap();
        // 本人与收件人的请求不过闸门。
        get_or_create(&root, "o", &fresh, 128, None).await.unwrap();

        drop((running, queue));
        get(&fresh).await.unwrap();
        assert_eq!(gate.pending.available_permits(), PUBLIC_PENDING);
        assert_eq!(gate.running.available_permits(), PUBLIC_GENERATIONS);
        std::fs::remove_dir_all(root).unwrap();
    }
}

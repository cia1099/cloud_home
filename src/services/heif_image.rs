//! HEIC / AVIF 解码（纯 Rust，无系统库依赖）。
//!
//! `image` crate 不带这两种格式；缩略图（`thumbnail_service`）与照片元数据（`photo_service`）
//! 都先用 [`sniff_file`] 按文件头判断，是 HEIC/AVIF 就走这里，否则走 `image`。
//! HEIC 用 `zune-heic`（自带 HEVC 帧内解码器），AVIF 用 `avif-rust`（自带 AV1 解码器）。
//! 两者都会按文件里的 `irot`/`imir` 把方向转正，调用方不要再按 EXIF 方向旋转。

use std::io::Read;
use std::path::Path;

use image::{DynamicImage, GrayAlphaImage, GrayImage, RgbImage, RgbaImage};
use zune_heic::HeifDecoder;
use zune_heic::zune_core::bytestream::ZCursor;
use zune_heic::zune_core::colorspace::ColorSpace;
use zune_heic::zune_core::options::DecoderOptions;

/// 解码前允许的最大像素数（宽×高），防止恶意文件头声明超大尺寸耗尽内存。
pub const MAX_PIXELS: u64 = 200_000_000;

/// 文件头只需读这么多字节就能看完 `ftyp` 盒。
const SNIFF_BYTES: usize = 256;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Heic,
    Avif,
}

/// 按 ISO BMFF `ftyp` 盒的品牌判断格式；不是 HEIC/AVIF 返回 None。
fn sniff(head: &[u8]) -> Option<Format> {
    if head.len() < 16 || &head[4..8] != b"ftyp" {
        return None;
    }
    let box_len = u32::from_be_bytes(head[..4].try_into().ok()?) as usize;
    let end = box_len.clamp(16, head.len());
    // 主品牌（8..12）加上后面的兼容品牌（12..16 是 minor_version，兼容品牌从 16 起每 4 字节一个）。
    let brands = head[8..12].chunks(4).chain(head[16..end].chunks(4));
    let mut heic = false;
    for b in brands {
        match b {
            b"avif" | b"avis" => return Some(Format::Avif),
            b"heic" | b"heix" | b"hevc" | b"hevx" | b"heim" | b"heis" | b"mif1" | b"msf1" => {
                heic = true;
            }
            _ => {}
        }
    }
    heic.then_some(Format::Heic)
}

/// 读文件头判断是否 HEIC/AVIF（物理文件名没有扩展名，只能看内容）。
pub fn sniff_file(path: &Path) -> Option<Format> {
    let mut head = Vec::with_capacity(SNIFF_BYTES);
    std::fs::File::open(path)
        .ok()?
        .take(SNIFF_BYTES as u64)
        .read_to_end(&mut head)
        .ok()?;
    sniff(&head)
}

/// 关掉 macOS 的 VideoToolbox 硬解：各平台走同一条纯软件路径，结果一致。
fn heic_options() -> DecoderOptions {
    DecoderOptions::default().hvec_set_use_videotoolbox(false)
}

/// 只解析文件结构取显示尺寸（已含旋转），不解码像素。
pub fn dimensions(path: &Path, format: Format) -> Option<(u32, u32)> {
    let data = std::fs::read(path).ok()?;
    match format {
        Format::Heic => {
            let mut dec = HeifDecoder::new_with_options(ZCursor::new(&data), heic_options());
            dec.decode_headers().ok()?;
            Some((
                u32::try_from(dec.width()?).ok()?,
                u32::try_from(dec.height()?).ok()?,
            ))
        }
        Format::Avif => {
            let info = avif_rust::container::parse_avif(&data).ok()?;
            let (w, h) = (info.width?, info.height?);
            // irot 的 angle 以 90° 为单位，奇数时显示宽高互换。
            if info.rotation.is_some_and(|r| r.angle % 2 == 1) {
                Some((h, w))
            } else {
                Some((w, h))
            }
        }
    }
}

/// 解码成 8 位图像（方向已转正）。错误信息只给 400 响应与日志用。
pub fn decode(path: &Path, format: Format) -> Result<DynamicImage, String> {
    let (w, h) = dimensions(path, format).ok_or("无法读取图片头")?;
    if u64::from(w) * u64::from(h) > MAX_PIXELS {
        return Err(format!("图片尺寸过大: {w}x{h}"));
    }
    let data = std::fs::read(path).map_err(|e| e.to_string())?;
    let mismatch = || "像素缓冲大小与尺寸不符".to_string();
    match format {
        Format::Heic => {
            let mut dec = HeifDecoder::new_with_options(ZCursor::new(&data), heic_options());
            let pixels = dec.decode().map_err(|e| format!("{e:?}"))?;
            let (w, h) = (
                u32::try_from(dec.width().ok_or("缺少宽度")?).map_err(|e| e.to_string())?,
                u32::try_from(dec.height().ok_or("缺少高度")?).map_err(|e| e.to_string())?,
            );
            match dec.colorspace().ok_or("缺少色彩空间")? {
                ColorSpace::RGB => RgbImage::from_raw(w, h, pixels).map(DynamicImage::ImageRgb8),
                ColorSpace::RGBA => RgbaImage::from_raw(w, h, pixels).map(DynamicImage::ImageRgba8),
                ColorSpace::Luma => GrayImage::from_raw(w, h, pixels).map(DynamicImage::ImageLuma8),
                ColorSpace::LumaA => {
                    GrayAlphaImage::from_raw(w, h, pixels).map(DynamicImage::ImageLumaA8)
                }
                other => return Err(format!("不支持的色彩空间: {other:?}")),
            }
            .ok_or_else(mismatch)
        }
        Format::Avif => {
            let buf = avif_rust::image_from_bytes(&data).map_err(|e| format!("{e:?}"))?;
            let (w, h) = (
                u32::try_from(buf.width).map_err(|e| e.to_string())?,
                u32::try_from(buf.height).map_err(|e| e.to_string())?,
            );
            RgbaImage::from_raw(w, h, buf.rgba)
                .map(DynamicImage::ImageRgba8)
                .ok_or_else(mismatch)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // 64x48 彩色测试图，由 macOS `sips` 从同一张带 EXIF 拍摄时间（2019:07:01 12:30:45）的 JPEG 转出。
    const HEIC: &[u8] = include_bytes!("../../tests/fixtures/sample.heic");
    const AVIF: &[u8] = include_bytes!("../../tests/fixtures/sample.avif");

    fn write(name: &str, data: &[u8]) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("ch-heif-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join(name);
        std::fs::write(&p, data).unwrap();
        p
    }

    #[test]
    fn sniffs_brands_and_rejects_other_files() {
        assert_eq!(sniff(HEIC), Some(Format::Heic));
        assert_eq!(sniff(AVIF), Some(Format::Avif));
        assert_eq!(sniff(b"\x89PNG\r\n\x1a\n and more bytes"), None);
        assert_eq!(sniff(b"ftypheic not decodable"), None);
        assert_eq!(sniff(b"\0\0\0\x14ftypmp42\0\0\0\0isom"), None);
        assert_eq!(sniff(b""), None);
    }

    #[test]
    fn heic_and_avif_report_dimensions_and_decode_to_pixels() {
        for (name, data, format) in [
            ("a.heic", HEIC, Format::Heic),
            ("a.avif", AVIF, Format::Avif),
        ] {
            let p = write(name, data);
            assert_eq!(sniff_file(&p), Some(format));
            assert_eq!(dimensions(&p, format), Some((64, 48)), "{name}");
            let img = decode(&p, format).unwrap().to_rgb8();
            assert_eq!(img.dimensions(), (64, 48), "{name}");
            // 测试图是彩条，不会是全黑或单色。
            let distinct: std::collections::HashSet<_> = img.pixels().map(|p| p.0).collect();
            assert!(distinct.len() > 8, "{name} 应有丰富的色彩");
        }
    }

    #[test]
    fn truncated_files_fail_cleanly_instead_of_panicking() {
        for (name, data, format) in [
            ("t.heic", &HEIC[..HEIC.len() / 2], Format::Heic),
            ("t.avif", &AVIF[..AVIF.len() / 2], Format::Avif),
        ] {
            let p = write(name, data);
            assert!(decode(&p, format).is_err(), "{name}");
        }
    }
}

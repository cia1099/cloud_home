//! 字幕：列出视频同资料夹、同主名的 `.srt` / `.vtt` 文件，并把 SRT 即时转成 WebVTT。
//!
//! 字幕就是普通文件，不入库、不转存；所有查询按 `owner_id` 限定，且排除回收站。

use std::path::Path;

use serde::Serialize;
use utoipa::ToSchema;

use crate::db::Db;
use crate::drive::path_resolver;
use crate::error::{AppError, AppResult};
use crate::models::file::{FILE_TYPE_FILE, FileEntry};

/// 单个字幕文件大小上限，防止把巨大文件读进内存。
const MAX_SUBTITLE_BYTES: u64 = 5 * 1024 * 1024;

/// `GET /files/:id/subtitles` 中的一条字幕。
#[derive(Debug, PartialEq, Serialize, ToSchema)]
pub struct Subtitle {
    /// 字幕文件 id，用于 `GET /files/:id/subtitles/:sid`。
    pub id: String,
    pub name: String,
    /// 文件名里主名与扩展名之间的语言标记（`movie.zh-CN.srt` → `zh-CN`，`_` 视同 `-`）；没有则为 null。
    pub lang: Option<String>,
    /// 原始格式：`srt` 或 `vtt`（服务端始终以 WebVTT 输出）。
    pub format: String,
}

/// 字幕名 `sub_name` 是否属于视频 `video_name`：主名相同（忽略大小写），
/// 可选一段语言标记，扩展名为 srt / vtt。返回 (语言标记, 格式)。
fn match_subtitle(video_name: &str, sub_name: &str) -> Option<(Option<String>, String)> {
    let (stem, ext) = sub_name.rsplit_once('.')?;
    let format = ext.to_ascii_lowercase();
    if format != "srt" && format != "vtt" {
        return None;
    }
    let base = video_name.rsplit_once('.').map_or(video_name, |(b, _)| b);
    if stem.to_lowercase() == base.to_lowercase() {
        return Some((None, format));
    }
    // 语言标记取原名里主名之后的那一段，保留大小写（`zh-CN`）。
    let (head, tag) = stem.rsplit_once('.')?;
    let plausible = !tag.is_empty()
        && tag.len() <= 16
        && tag
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    (plausible && head.to_lowercase() == base.to_lowercase())
        .then(|| (Some(tag.replace('_', "-")), format))
}

/// 列出与 `video` 同资料夹、同主名的字幕，按文件名排序。
pub async fn list_for(db: &Db, owner_id: &str, video: &FileEntry) -> AppResult<Vec<Subtitle>> {
    let siblings: Vec<(String, String)> = sqlx::query_as(
        "SELECT id, name FROM files \
         WHERE owner_id = ? AND parent_id IS ? AND is_deleted = 0 AND file_type = ? \
           AND (lower(name) LIKE '%.srt' OR lower(name) LIKE '%.vtt') \
         ORDER BY name",
    )
    .bind(owner_id)
    .bind(video.parent_id.as_deref())
    .bind(FILE_TYPE_FILE)
    .fetch_all(db)
    .await?;
    Ok(siblings
        .into_iter()
        .filter_map(|(id, name)| {
            let (lang, format) = match_subtitle(&video.name, &name)?;
            Some(Subtitle {
                id,
                name,
                lang,
                format,
            })
        })
        .collect())
}

/// 读取字幕文件并以 WebVTT 文本返回（SRT 即时转换，VTT 原样）。
pub async fn read_vtt(data_root: &Path, owner_id: &str, subtitle: &Subtitle) -> AppResult<String> {
    let path = path_resolver::file_path(data_root, owner_id, &subtitle.id);
    let len = tokio::fs::metadata(&path)
        .await
        .map_err(|_| AppError::NotFound)?
        .len();
    if len > MAX_SUBTITLE_BYTES {
        return Err(AppError::PayloadTooLarge);
    }
    let bytes = tokio::fs::read(&path).await?;
    // 非 UTF-8（如 GBK）的字幕按有损方式读取，不报错。
    Ok(srt_to_vtt(&String::from_utf8_lossy(&bytes)))
}

/// SRT → WebVTT：补 `WEBVTT` 头，时间戳里的逗号改成点，统一换行；已经是 WebVTT 则只统一换行。
pub fn srt_to_vtt(text: &str) -> String {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    if text.trim_start().starts_with("WEBVTT") {
        return text;
    }
    let mut out = String::with_capacity(text.len() + 16);
    out.push_str("WEBVTT\n\n");
    for line in text.lines() {
        if line.contains("-->") {
            out.push_str(&line.replace(',', "."));
        } else {
            out.push_str(line);
        }
        out.push('\n');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_same_base_name_with_optional_language_tag() {
        let m = match_subtitle;
        assert_eq!(m("Movie.mp4", "Movie.srt"), Some((None, "srt".into())));
        assert_eq!(m("Movie.mp4", "movie.VTT"), Some((None, "vtt".into())));
        assert_eq!(
            m("Movie.mp4", "Movie.zh-CN.srt"),
            Some((Some("zh-CN".into()), "srt".into()))
        );
        assert_eq!(
            m("Movie.mp4", "Movie.pt_BR.vtt"),
            Some((Some("pt-BR".into()), "vtt".into()))
        );
        assert_eq!(
            m("My.Movie.mkv", "My.Movie.en.srt").unwrap().0.as_deref(),
            Some("en")
        );
        assert_eq!(m("Movie.mp4", "Other.srt"), None);
        assert_eq!(m("Movie.mp4", "Movie2.srt"), None);
        assert_eq!(m("Movie.mp4", "Movie.txt"), None);
        assert_eq!(m("Movie.mp4", "Movie.not a tag.srt"), None);
        assert_eq!(m("Movie.mp4", "Other.en.srt"), None);
        assert_eq!(m("Movie.mp4", "srt"), None);
    }

    #[test]
    fn srt_becomes_webvtt() {
        let srt = "\u{feff}1\r\n00:00:01,000 --> 00:00:02,500\r\nHello, world\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nBye\r\n";
        assert_eq!(
            srt_to_vtt(srt),
            "WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nHello, world\n\n2\n00:00:03.000 --> 00:00:04.000\nBye\n"
        );
    }

    #[test]
    fn webvtt_passes_through() {
        let vtt = "WEBVTT\r\n\r\n00:01.000 --> 00:02.000\r\nHi, there\r\n";
        assert_eq!(
            srt_to_vtt(vtt),
            "WEBVTT\n\n00:01.000 --> 00:02.000\nHi, there\n"
        );
    }
}

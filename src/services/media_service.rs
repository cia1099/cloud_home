//! 媒体信息（R-076）：视频的封面帧与时长、音频的标签与封面。
//!
//! - 惰性生成：第一次有人要才算；结果缓存在账户目录 `users/{owner}/.media/` 下，**永不重算**
//!   （成功与「确实读不出来」都缓存；只有 ffmpeg 暂时缺席、子进程起不来这类可恢复情形才不缓存）。
//! - 有界 CPU：全局同时最多 [`MAX_JOBS`] 个任务，ffmpeg 单线程、30 秒超时。
//! - 音频标签与封面用纯 Rust 的 `lofty`（MIT/Apache-2.0）读，不需要 ffmpeg；视频才需要 ffmpeg，
//!   没有 ffmpeg 时视频只是没有封面，不报错。
//! - 账户隔离：缓存路径、源文件路径都由 `owner_id` 决定；调用方负责先证明请求者能看这个文件
//!   （自己的文件、分享给他的文件、公开分享），`owner_id` 永远是文件所有者。

use std::ffi::OsString;
use std::path::Path;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use image::imageops::FilterType;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::PictureType;
use lofty::prelude::Accessor;
use lofty::probe::Probe;
use serde::{Deserialize, Serialize};
use tokio::process::Command;
use tokio::sync::Semaphore;
use utoipa::ToSchema;

use crate::drive::path_resolver;
use crate::error::{AppError, AppResult};
use crate::models::file::FileEntry;
use crate::services::ffmpeg_install::Installer;
use crate::services::ffmpeg_service::{CapabilitiesReport, Ffmpeg, Tools};
use crate::services::transcode_service::Transcoder;

/// 同时进行的封面 / 标签任务上限。
const MAX_JOBS: usize = 2;
/// 单次 ffmpeg 调用的超时。
const FFMPEG_TIMEOUT: Duration = Duration::from_secs(30);
/// 封面最长边（像素）。
const POSTER_SIZE: u32 = 640;
/// 接受的封面字节上限，防止异常输出撑爆内存。
const MAX_POSTER_BYTES: usize = 8 * 1024 * 1024;

/// 允许 ffmpeg 探测的输入封装格式。故意不含 `hls`、`concat`、`sdp` 之类会按文件内容去打开
/// 别的路径或网址的「播放列表」格式：用户上传的任意文件不能借 ffmpeg 读服务器上的别的文件。
const INPUT_FORMATS: &str = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,mpegps,flv,ogg,asf,\
wav,mp3,flac,aac,ac3,eac3,dts,ape,wv,amr,aiff,caf,h264,hevc,rm,mxf,nut,gif";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum MediaKind {
    Video,
    Audio,
}

/// 一个媒体文件的缓存信息（同时是 `GET …/media` 的响应体）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct MediaInfo {
    pub kind: MediaKind,
    /// 时长（秒）；读不出来为 null。
    pub duration_seconds: Option<f64>,
    /// 视频画面宽（像素）；音频或读不出来为 null。
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// 音频标签；没有为 null。
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    /// 是否有封面可取（`GET …/poster`）。没有 ffmpeg、读不出画面或音频没有内嵌封面时为 false。
    pub has_poster: bool,
}

impl MediaInfo {
    fn empty(kind: MediaKind) -> Self {
        Self {
            kind,
            duration_seconds: None,
            width: None,
            height: None,
            title: None,
            artist: None,
            album: None,
            has_poster: false,
        }
    }
}

/// 按 MIME 判断媒体种类；不是音视频返回 `None`。
pub(crate) fn kind_of(entry: &FileEntry) -> Option<MediaKind> {
    let mime = entry.mime_type.as_deref()?;
    if mime.starts_with("video/") {
        Some(MediaKind::Video)
    } else if mime.starts_with("audio/") {
        Some(MediaKind::Audio)
    } else {
        None
    }
}

/// 媒体服务：持有（可选的）ffmpeg、封面并发上限、安装器与转码器。便宜可克隆，放进 `AppState`。
#[derive(Clone)]
pub struct MediaService {
    tools: Tools,
    jobs: Arc<Semaphore>,
    installer: Installer,
    transcoder: Transcoder,
}

impl MediaService {
    pub fn new(tools: Tools, installer: Installer, transcoder: Transcoder) -> Self {
        Self {
            tools,
            jobs: Arc::new(Semaphore::new(MAX_JOBS)),
            installer,
            transcoder,
        }
    }

    /// 测试用：只有给定的 ffmpeg，转码关闭，没有可安装的构建。
    #[cfg(test)]
    pub fn for_tests(tools: Tools) -> Self {
        let installer = Installer::new(None, std::env::temp_dir(), tools.clone()).unwrap();
        let transcoder = Transcoder::new(false, 1, tools.clone());
        Self::new(tools, installer, transcoder)
    }

    pub fn installer(&self) -> &Installer {
        &self.installer
    }

    pub fn transcoder(&self) -> &Transcoder {
        &self.transcoder
    }

    /// 能力报告（`GET /media/capabilities`）。
    pub fn capabilities(&self) -> CapabilitiesReport {
        self.tools
            .report(self.installer.info(), self.transcoder.enabled())
    }

    /// 取（必要时生成并缓存）媒体信息。`owner_id` 是文件所有者。
    pub async fn info(
        &self,
        data_root: &Path,
        owner_id: &str,
        entry: &FileEntry,
    ) -> AppResult<MediaInfo> {
        let kind =
            kind_of(entry).ok_or_else(|| AppError::BadRequest("仅支持音频和视频文件".into()))?;
        if let Some(cached) = read_cached(data_root, owner_id, &entry.id).await {
            return Ok(cached);
        }
        // 没有 ffmpeg 的视频：不缓存，装上 ffmpeg 后就能补上。
        let ffmpeg = self.tools.primary();
        if kind == MediaKind::Video && ffmpeg.is_none() {
            return Ok(MediaInfo::empty(kind));
        }
        let source = path_resolver::file_path(data_root, owner_id, &entry.id);
        if !source.is_file() {
            return Err(AppError::NotFound);
        }

        let _permit = self
            .jobs
            .acquire()
            .await
            .map_err(|e| AppError::Other(anyhow::anyhow!("媒体任务队列已关闭: {e}")))?;
        // 排队期间同一个文件可能已被别的请求算好。
        if let Some(cached) = read_cached(data_root, owner_id, &entry.id).await {
            return Ok(cached);
        }

        let generated = match kind {
            MediaKind::Audio => {
                let src = source.clone();
                tokio::task::spawn_blocking(move || read_audio(&src))
                    .await
                    .map_err(|e| AppError::Other(anyhow::anyhow!("音频标签任务失败: {e}")))?
            }
            MediaKind::Video => match &ffmpeg {
                Some(f) => match read_video(f, &source).await {
                    Some(g) => g,
                    None => return Ok(MediaInfo::empty(kind)),
                },
                None => return Ok(MediaInfo::empty(kind)),
            },
        };
        store_cache(data_root, owner_id, &entry.id, &generated).await;
        Ok(generated.info)
    }

    /// 取封面 JPEG；没有封面返回 404。
    pub async fn poster(
        &self,
        data_root: &Path,
        owner_id: &str,
        entry: &FileEntry,
    ) -> AppResult<Vec<u8>> {
        let info = self.info(data_root, owner_id, entry).await?;
        if !info.has_poster {
            return Err(AppError::NotFound);
        }
        tokio::fs::read(path_resolver::media_cache_path(
            data_root, owner_id, &entry.id, "jpg",
        ))
        .await
        .map_err(|_| AppError::NotFound)
    }
}

/// 一次生成的结果：信息 + 可选封面 JPEG。
struct Generated {
    info: MediaInfo,
    poster: Option<Vec<u8>>,
}

async fn read_cached(data_root: &Path, owner_id: &str, file_id: &str) -> Option<MediaInfo> {
    let bytes = tokio::fs::read(path_resolver::media_cache_path(
        data_root, owner_id, file_id, "json",
    ))
    .await
    .ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// 写缓存：先封面后 JSON（JSON 是「已完成」的标记）；都经临时文件改名，崩溃不留半截。
/// 写失败只丢缓存，不影响本次响应。
async fn store_cache(data_root: &Path, owner_id: &str, file_id: &str, g: &Generated) {
    let dir = path_resolver::media_cache_dir(data_root, owner_id);
    if tokio::fs::create_dir_all(&dir).await.is_err() {
        return;
    }
    if let Some(poster) = &g.poster
        && write_atomic(&dir, &format!("{file_id}.jpg"), poster)
            .await
            .is_err()
    {
        return;
    }
    if let Ok(json) = serde_json::to_vec(&g.info) {
        let _ = write_atomic(&dir, &format!("{file_id}.json"), &json).await;
    }
}

async fn write_atomic(dir: &Path, name: &str, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = dir.join(format!("{name}.tmp"));
    tokio::fs::write(&tmp, bytes).await?;
    tokio::fs::rename(&tmp, dir.join(name)).await
}

/// 文件被彻底删除时清掉它的媒体缓存。
pub async fn remove_cache(data_root: &Path, owner_id: &str, file_id: &str) {
    for ext in ["json", "jpg", "mp4"] {
        let _ = tokio::fs::remove_file(path_resolver::media_cache_path(
            data_root, owner_id, file_id, ext,
        ))
        .await;
    }
}

// ───────────────────────────── 音频（lofty） ─────────────────────────────

/// 阻塞式读音频标签、时长与内嵌封面。物理文件没有扩展名，按内容猜格式。
/// 读不出来（不是音频、损坏）也返回一份空信息，让「读不出来」被缓存。
fn read_audio(path: &Path) -> Generated {
    let mut info = MediaInfo::empty(MediaKind::Audio);
    let Some(tagged) = Probe::open(path)
        .ok()
        .and_then(|p| p.guess_file_type().ok())
        .and_then(|p| p.read().ok())
    else {
        return Generated { info, poster: None };
    };
    let duration = tagged.properties().duration();
    if !duration.is_zero() {
        info.duration_seconds = Some(duration.as_secs_f64());
    }
    let mut poster = None;
    if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
        let text = |v: Option<std::borrow::Cow<'_, str>>| {
            v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
        };
        info.title = text(tag.title());
        info.artist = text(tag.artist());
        info.album = text(tag.album());
        let picture = tag
            .pictures()
            .iter()
            .find(|p| p.pic_type() == PictureType::CoverFront)
            .or_else(|| tag.pictures().first());
        poster = picture.and_then(|p| to_poster_jpeg(p.data()));
    }
    info.has_poster = poster.is_some();
    Generated { info, poster }
}

/// 把内嵌封面（JPEG / PNG / GIF / WebP）缩到 [`POSTER_SIZE`] 并统一成 JPEG。
fn to_poster_jpeg(data: &[u8]) -> Option<Vec<u8>> {
    let img = image::load_from_memory(data).ok()?;
    // 只缩小，不放大小图。
    let img = if img.width().max(img.height()) > POSTER_SIZE {
        img.resize(POSTER_SIZE, POSTER_SIZE, FilterType::Triangle)
    } else {
        img
    };
    let mut buf = Vec::new();
    // JPEG 不带透明通道，先转成 RGB8。
    image::DynamicImage::ImageRgb8(img.to_rgb8())
        .write_to(
            &mut std::io::Cursor::new(&mut buf),
            image::ImageFormat::Jpeg,
        )
        .ok()?;
    Some(buf)
}

// ───────────────────────────── 视频（ffmpeg） ─────────────────────────────

/// ffmpeg 一次调用的结果。
pub(crate) struct Ran {
    pub stdout: Vec<u8>,
    pub stderr: String,
}

/// 所有 ffmpeg 输入共用的安全参数：不读 stdin、只允许 `file` 协议、只允许普通媒体封装，
/// 并限制线程数（封面 1 个，转码由调用方放宽）。
pub(crate) fn input_guard(threads: u32) -> Vec<OsString> {
    [
        "-nostdin",
        "-hide_banner",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        INPUT_FORMATS,
        "-threads",
        &threads.to_string(),
    ]
    .map(OsString::from)
    .to_vec()
}

/// 运行 ffmpeg；起不来返回 `None`，超时当作「读不出来」返回空输出。
pub(crate) async fn run_ffmpeg(ffmpeg: &Ffmpeg, args: Vec<OsString>) -> Option<Ran> {
    let child = Command::new(&ffmpeg.path)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| tracing::warn!(error = %e, "{}", crate::log_text!(FfmpegSpawnFailed)))
        .ok()?;
    match tokio::time::timeout(FFMPEG_TIMEOUT, child.wait_with_output()).await {
        Ok(Ok(out)) => Some(Ran {
            stdout: out.stdout,
            stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
        }),
        Ok(Err(e)) => {
            tracing::warn!(error = %e, "{}", crate::log_text!(FfmpegWaitFailed));
            None
        }
        Err(_) => {
            tracing::warn!("{}", crate::log_text!(FfmpegTimeout));
            Some(Ran {
                stdout: Vec::new(),
                stderr: String::new(),
            })
        }
    }
}

/// 读视频：先 `ffmpeg -i` 取时长与画面尺寸，再抽一帧做封面。ffmpeg 起不来返回 `None`（不缓存）。
async fn read_video(ffmpeg: &Ffmpeg, source: &Path) -> Option<Generated> {
    let mut args = input_guard(1);
    args.extend(["-i".into(), source.as_os_str().to_owned()]);
    let probe = run_ffmpeg(ffmpeg, args).await?;
    let (duration, dims) = parse_stream_info(&probe.stderr);

    let mut info = MediaInfo::empty(MediaKind::Video);
    info.duration_seconds = duration;
    info.width = dims.map(|d| d.0);
    info.height = dims.map(|d| d.1);

    let mut poster = None;
    if dims.is_some() {
        // 取 10% 处（最多 10 秒），避开常见的黑场片头；`-ss` 放在 `-i` 前是快速跳转，不解码前面的内容。
        let at = duration.map_or(0.0, |d| (d * 0.1).min(10.0));
        let mut args = input_guard(1);
        args.extend(["-ss".into(), format!("{at:.3}").into()]);
        args.extend(["-i".into(), source.as_os_str().to_owned()]);
        args.extend(
            [
                "-an",
                "-sn",
                "-frames:v",
                "1",
                "-vf",
                &format!("scale='min({POSTER_SIZE},iw)':-2"),
                "-q:v",
                "5",
                "-f",
                "mjpeg",
                "pipe:1",
            ]
            .map(OsString::from),
        );
        let shot = run_ffmpeg(ffmpeg, args).await?;
        if shot.stdout.starts_with(&[0xFF, 0xD8]) && shot.stdout.len() <= MAX_POSTER_BYTES {
            poster = Some(shot.stdout);
        }
    }
    info.has_poster = poster.is_some();
    Some(Generated { info, poster })
}

/// 从 `ffmpeg -i` 的 stderr 里取时长（秒）与第一条视频流的画面尺寸。
pub(crate) fn parse_stream_info(stderr: &str) -> (Option<f64>, Option<(u32, u32)>) {
    let duration = stderr.lines().find_map(|l| {
        let rest = l.trim().strip_prefix("Duration: ")?;
        let clock = rest.split(',').next()?.trim();
        let mut parts = clock.split(':');
        let h: f64 = parts.next()?.parse().ok()?;
        let m: f64 = parts.next()?.parse().ok()?;
        let s: f64 = parts.next()?.parse().ok()?;
        Some(h * 3600.0 + m * 60.0 + s)
    });
    let dims = stderr
        .lines()
        .filter(|l| l.contains(" Video: ") && !l.contains("attached pic"))
        .find_map(|l| {
            let after = l.split(" Video: ").nth(1)?;
            after.split(',').find_map(|part| {
                let (w, h) = part.split_whitespace().next()?.split_once('x')?;
                let (w, h): (u32, u32) = (w.parse().ok()?, h.parse().ok()?);
                (w > 0 && h > 0).then_some((w, h))
            })
        });
    (duration, dims)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::ffmpeg_service::{
        self,
        tests::{temp_dir, write_script},
    };

    fn entry(id: &str, mime: &str) -> FileEntry {
        FileEntry {
            id: id.into(),
            parent_id: None,
            name: "x".into(),
            file_type: "file".into(),
            size_bytes: 1,
            mime_type: Some(mime.into()),
            created_at: String::new(),
            updated_at: String::new(),
            hide_from_photos: false,
            color: None,
        }
    }

    #[test]
    fn parses_duration_and_dimensions() {
        let stderr = "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'x':\n  Duration: 00:01:23.45, start: 0.000000, bitrate: 800 kb/s\n  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1280x720 [SAR 1:1 DAR 16:9], 700 kb/s, 25 fps\n  Stream #0:1: Audio: aac, 44100 Hz, stereo\n";
        let (d, dims) = parse_stream_info(stderr);
        assert!((d.unwrap() - 83.45).abs() < 1e-9);
        assert_eq!(dims, Some((1280, 720)));
        // 内嵌封面图不算视频画面；N/A 时长读不出来。
        let audio_with_art = "  Duration: N/A, start: 0\n  Stream #0:1: Video: mjpeg (Baseline), yuvj420p, 600x600, 90k tbr (attached pic)\n";
        assert_eq!(parse_stream_info(audio_with_art), (None, None));
        assert_eq!(parse_stream_info(""), (None, None));
    }

    #[test]
    fn kind_follows_mime() {
        assert_eq!(
            kind_of(&entry("a", "video/x-matroska")),
            Some(MediaKind::Video)
        );
        assert_eq!(kind_of(&entry("a", "audio/mpeg")), Some(MediaKind::Audio));
        assert_eq!(kind_of(&entry("a", "image/png")), None);
    }

    /// 假 ffmpeg：探测命令给最小输出；抽帧（有 `-frames:v`）输出一个最小的 JPEG 头；
    /// 其余 `-i` 调用只在 stderr 给时长与画面信息。后两种每次调用在 `calls` 文件里记一行。
    fn fake_video_ffmpeg(dir: &Path) -> std::path::PathBuf {
        let counter = dir.join("calls");
        let body = format!(
            "#!/bin/sh\ncase \"$*\" in\n\
             *-version*) printf 'ffmpeg version 7.0 Copyright\\nconfiguration: --enable-shared\\n';;\n\
             *-decoders*|*-encoders*|*-muxers*) printf 'x:\\n ---\\n';;\n\
             *-frames:v*) echo x >> '{c}'; printf '\\377\\330\\377\\340fakejpeg';;\n\
             *) echo x >> '{c}'; echo '  Duration: 00:00:20.00, start: 0' >&2; echo '  Stream #0:0: Video: h264, yuv420p, 640x360, 25 fps' >&2; exit 1;;\n\
             esac\n",
            c = counter.display()
        );
        write_script(dir, "ffmpeg", &body)
    }

    async fn service_with(script: &Path) -> MediaService {
        let found = ffmpeg_service::tests::only(script).await;
        assert!(found.is_some());
        MediaService::for_tests(ffmpeg_service::tests::tools_with(found, None))
    }

    fn put_source(root: &Path, owner: &str, id: &str, bytes: &[u8]) {
        let p = path_resolver::file_path(root, owner, id);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, bytes).unwrap();
    }

    #[tokio::test]
    async fn video_poster_is_generated_once_and_cached() {
        let dir = temp_dir();
        let root = dir.join("data");
        let svc = service_with(&fake_video_ffmpeg(&dir.join("bin"))).await;
        put_source(&root, "alice", "ab-1", b"not really a video");
        let e = entry("ab-1", "video/mp4");

        let info = svc.info(&root, "alice", &e).await.unwrap();
        assert_eq!(info.kind, MediaKind::Video);
        assert_eq!(info.duration_seconds, Some(20.0));
        assert_eq!((info.width, info.height), (Some(640), Some(360)));
        assert!(info.has_poster);
        let jpg = svc.poster(&root, "alice", &e).await.unwrap();
        assert!(jpg.starts_with(&[0xFF, 0xD8]));

        // 第二次与第三次都走缓存：假 ffmpeg 一共只被调用 2 次（探测 + 抽帧）。
        svc.info(&root, "alice", &e).await.unwrap();
        svc.poster(&root, "alice", &e).await.unwrap();
        let calls = std::fs::read_to_string(dir.join("bin/calls")).unwrap();
        assert_eq!(calls.lines().count(), 2, "{calls}");

        // 另一个账户拿同一个 id 什么也读不到：缓存与源文件都按 owner 定位。
        assert!(matches!(
            svc.info(&root, "bob", &e).await,
            Err(AppError::NotFound)
        ));
        assert!(matches!(
            svc.poster(&root, "bob", &e).await,
            Err(AppError::NotFound)
        ));

        remove_cache(&root, "alice", "ab-1").await;
        assert!(read_cached(&root, "alice", "ab-1").await.is_none());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn video_without_ffmpeg_is_graceful_and_not_cached() {
        let dir = temp_dir();
        let root = dir.join("data");
        put_source(&root, "alice", "cd-1", b"video bytes");
        let svc = MediaService::for_tests(Tools::default());
        let e = entry("cd-1", "video/mp4");
        let info = svc.info(&root, "alice", &e).await.unwrap();
        assert_eq!(info, MediaInfo::empty(MediaKind::Video));
        assert!(matches!(
            svc.poster(&root, "alice", &e).await,
            Err(AppError::NotFound)
        ));
        assert!(read_cached(&root, "alice", "cd-1").await.is_none());
        assert!(!svc.capabilities().features[0].available);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn non_media_is_rejected_and_unreadable_audio_is_cached_empty() {
        let dir = temp_dir();
        let root = dir.join("data");
        let svc = MediaService::for_tests(Tools::default());
        assert!(matches!(
            svc.info(&root, "alice", &entry("ef-1", "image/png")).await,
            Err(AppError::BadRequest(_))
        ));
        put_source(&root, "alice", "ef-2", b"definitely not audio");
        let e = entry("ef-2", "audio/mpeg");
        let info = svc.info(&root, "alice", &e).await.unwrap();
        assert_eq!(info, MediaInfo::empty(MediaKind::Audio));
        assert_eq!(read_cached(&root, "alice", "ef-2").await, Some(info));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}

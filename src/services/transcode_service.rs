//! 按需转码（R-076d）：把浏览器放不了的视频（MKV、AVI、HEVC……）转成 H.264/AAC 的分段 MP4。
//!
//! - **默认关闭**（`TRANSCODE_ENABLED=true` 才开）；没有 ffmpeg、没有合适的解码器 / 编码器、
//!   队列满了，都用稳定的错误码说清楚（`TRANSCODE_*`），不会静默失败。
//! - 只在有人请求时才转（`POST …/transcode`），同时最多 `TRANSCODE_MAX_JOBS` 个任务，排队的也有上限。
//! - 兼容的流直接复制（H.264 8 位 → 不重编码，AAC → 不重编码），MKV 里装着 H.264/AAC 的常见情形
//!   只是秒级的换封装；其余才真正转码。
//! - 结果缓存在账户目录 `users/{owner}/.media/{file_id}.mp4`，**永不重算**；转的过程中写 `.mp4.part`，
//!   完成才改名，崩溃不留半截。随文件彻底删除一起清掉（`media_service::remove_cache`）。
//! - 每个文件挑哪份 ffmpeg：用户自己装的（system）能做就用它，缺解码器 / 编码器才用程序下载的那份
//!   （[`Tools::pick`]）；能处理的文件永远不会跑下载的那份。
//! - 账户隔离：源文件、缓存、任务表的键都由 `owner_id` 决定；调用方先证明请求者能看这个文件
//!   （自己的、分享给他的、公开分享），`owner_id` 永远是文件所有者。

use std::collections::HashMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Semaphore;
use utoipa::ToSchema;

use crate::drive::path_resolver;
use crate::error::{AppError, AppResult};
use crate::models::file::FileEntry;
use crate::services::ffmpeg_service::{
    self, AAC_ENCODERS, Caps, H264_ENCODERS, Tools, pick_encoder,
};
use crate::services::media_service::{self, MediaKind};

/// 排在运行中的任务后面最多再等几个；再多就回 `TRANSCODE_BUSY`。
const MAX_QUEUED: usize = 8;
/// ffmpeg 超过这么久没有任何进度输出就当卡死，终止。
const STALL_TIMEOUT: Duration = Duration::from_secs(180);
/// 转码用的线程数（封面是 1）。
const THREADS: u32 = 2;
/// 输出画面最高 1080 行，更大的缩小；更小的不放大。
const MAX_HEIGHT: u32 = 1080;

/// 任务在内存里的状态；成功的任务不留记录（以缓存文件存在为准）。
#[derive(Debug, Clone)]
enum Job {
    Queued,
    Running(f64),
    Failed(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// 现在做不了，原因在 `code`（`TRANSCODE_DISABLED` / `TRANSCODE_NO_FFMPEG`）。
    Unavailable,
    /// 可以转，还没开始（`POST` 开始）。
    Idle,
    Queued,
    Running,
    /// 转好了，用 `GET …/transcode/stream` 播放。
    Ready,
    /// 上次转码失败，原因在 `message`；`POST` 可重试。
    Failed,
}

/// 转码状态（`GET` 与 `POST …/transcode` 的响应体）。
#[derive(Debug, Serialize, ToSchema)]
pub struct TranscodeStatus {
    pub state: State,
    /// 进度 0..1；只在 `running` 时有，时长未知时为 null。
    pub progress: Option<f64>,
    /// 机器可读的原因：`TRANSCODE_DISABLED`、`TRANSCODE_NO_FFMPEG`、`TRANSCODE_FAILED`；其余状态为 null。
    pub code: Option<&'static str>,
    /// 一句大白话，可直接显示。
    pub message: String,
}

impl TranscodeStatus {
    fn of(state: State, message: &str) -> Self {
        Self {
            state,
            progress: None,
            code: None,
            message: message.into(),
        }
    }
}

/// 转码器：持有开关、并发许可与任务表。便宜可克隆。
#[derive(Clone)]
pub struct Transcoder {
    enabled: bool,
    max_jobs: usize,
    tools: Tools,
    permits: Arc<Semaphore>,
    jobs: Arc<Mutex<HashMap<(String, String), Job>>>,
}

impl Transcoder {
    pub fn new(enabled: bool, max_jobs: usize, tools: Tools) -> Self {
        Self {
            enabled,
            max_jobs,
            tools,
            permits: Arc::new(Semaphore::new(max_jobs)),
            jobs: Arc::default(),
        }
    }

    pub fn enabled(&self) -> bool {
        self.enabled
    }

    fn key(owner_id: &str, entry: &FileEntry) -> (String, String) {
        (owner_id.to_owned(), entry.id.clone())
    }

    fn cache_path(data_root: &Path, owner_id: &str, entry: &FileEntry) -> PathBuf {
        path_resolver::media_cache_path(data_root, owner_id, &entry.id, "mp4")
    }

    fn require_video(entry: &FileEntry) -> AppResult<()> {
        match media_service::kind_of(entry) {
            Some(MediaKind::Video) => Ok(()),
            _ => Err(AppError::BadRequest("仅支持视频文件".into())),
        }
    }

    /// 当前状态。便宜：不运行 ffmpeg。
    pub fn status(
        &self,
        data_root: &Path,
        owner_id: &str,
        entry: &FileEntry,
    ) -> AppResult<TranscodeStatus> {
        Self::require_video(entry)?;
        if Self::cache_path(data_root, owner_id, entry).is_file() {
            return Ok(TranscodeStatus::of(State::Ready, "Ready to play."));
        }
        if !self.enabled {
            return Ok(self.unavailable("TRANSCODE_DISABLED", DISABLED_MSG));
        }
        let job = self
            .jobs
            .lock()
            .expect("转码任务表锁")
            .get(&Self::key(owner_id, entry))
            .cloned();
        Ok(match job {
            Some(Job::Queued) => {
                TranscodeStatus::of(State::Queued, "Waiting for other conversions to finish.")
            }
            Some(Job::Running(p)) => TranscodeStatus {
                progress: (p > 0.0).then_some(p),
                ..TranscodeStatus::of(State::Running, "Converting for playback…")
            },
            Some(Job::Failed(msg)) => TranscodeStatus {
                code: Some("TRANSCODE_FAILED"),
                ..TranscodeStatus::of(State::Failed, &msg)
            },
            None if self.tools.primary().is_none() => {
                self.unavailable("TRANSCODE_NO_FFMPEG", NO_FFMPEG_MSG)
            }
            None => TranscodeStatus::of(State::Idle, "This video can be converted for playback."),
        })
    }

    fn unavailable(&self, code: &'static str, msg: &str) -> TranscodeStatus {
        TranscodeStatus {
            code: Some(code),
            ..TranscodeStatus::of(State::Unavailable, msg)
        }
    }

    /// 缓存好的 MP4 路径；还没好返回 409 `TRANSCODE_NOT_READY`。
    pub fn ready_path(
        &self,
        data_root: &Path,
        owner_id: &str,
        entry: &FileEntry,
    ) -> AppResult<PathBuf> {
        Self::require_video(entry)?;
        let path = Self::cache_path(data_root, owner_id, entry);
        if path.is_file() {
            Ok(path)
        } else {
            Err(AppError::CodedConflict(
                "TRANSCODE_NOT_READY",
                "The converted video is not ready yet.".into(),
            ))
        }
    }

    /// 开始转码（幂等：已经好了、排队中或运行中都直接返回当前状态）。
    ///
    /// 失败原因都是 409 带稳定错误码：`TRANSCODE_DISABLED`、`TRANSCODE_NO_FFMPEG`、
    /// `TRANSCODE_CODEC_MISSING`（所有 ffmpeg 都缺这个文件需要的解码器 / 编码器）、`TRANSCODE_BUSY`。
    pub async fn start(
        &self,
        data_root: &Path,
        owner_id: &str,
        entry: &FileEntry,
    ) -> AppResult<TranscodeStatus> {
        let current = self.status(data_root, owner_id, entry)?;
        match current.state {
            State::Ready | State::Queued | State::Running => return Ok(current),
            State::Unavailable => {
                return Err(AppError::CodedConflict(
                    current.code.unwrap_or("TRANSCODE_DISABLED"),
                    current.message,
                ));
            }
            State::Idle | State::Failed => {}
        }

        let source = path_resolver::file_path(data_root, owner_id, &entry.id);
        if !source.is_file() {
            return Err(AppError::NotFound);
        }
        let plan = self.plan(&source).await?;

        {
            let mut jobs = self.jobs.lock().expect("转码任务表锁");
            let active = jobs
                .values()
                .filter(|j| matches!(j, Job::Queued | Job::Running(_)))
                .count();
            if active >= self.max_jobs + MAX_QUEUED {
                return Err(AppError::CodedConflict(
                    "TRANSCODE_BUSY",
                    "Too many videos are being converted right now. Try again in a few minutes."
                        .into(),
                ));
            }
            jobs.insert(Self::key(owner_id, entry), Job::Queued);
        }

        let dir = path_resolver::media_cache_dir(data_root, owner_id);
        let this = self.clone();
        let key = Self::key(owner_id, entry);
        let out = Self::cache_path(data_root, owner_id, entry);
        let part = path_resolver::media_cache_path(data_root, owner_id, &entry.id, "mp4.part");
        let file_id = entry.id.clone();
        let owner = owner_id.to_owned();
        tokio::spawn(async move {
            let result = this.run(&key, &plan, &dir, &part, &out).await;
            let _ = tokio::fs::remove_file(&part).await;
            let mut jobs = this.jobs.lock().expect("转码任务表锁");
            match result {
                Ok(()) => {
                    jobs.remove(&key);
                    tracing::info!(owner_id = %owner, file_id = %file_id, "{}", crate::log_text!(TranscodeDone));
                }
                Err(msg) => {
                    tracing::warn!(owner_id = %owner, file_id = %file_id, error = %msg, "{}", crate::log_text!(TranscodeFailed));
                    jobs.insert(key, Job::Failed(msg));
                }
            }
        });
        Ok(TranscodeStatus::of(
            State::Queued,
            "Waiting for other conversions to finish.",
        ))
    }

    /// 读文件的流信息并定计划：挑哪份 ffmpeg、哪些流复制、哪些重编码。
    async fn plan(&self, source: &Path) -> AppResult<Plan> {
        let reader = self
            .tools
            .primary()
            .ok_or_else(|| AppError::CodedConflict("TRANSCODE_NO_FFMPEG", NO_FFMPEG_MSG.into()))?;
        let mut args = media_service::input_guard(1);
        args.extend(["-i".into(), source.as_os_str().to_owned()]);
        let ran = media_service::run_ffmpeg(&reader, args)
            .await
            .ok_or_else(|| AppError::Other(anyhow::anyhow!("无法运行 ffmpeg")))?;
        let streams = parse_streams(&ran.stderr);
        let (duration, _) = media_service::parse_stream_info(&ran.stderr);
        let Some(video) = streams.video.clone() else {
            return Err(AppError::BadRequest(
                "This file has no video picture.".into(),
            ));
        };
        let video_copy = video.codec == "h264" && video.pix_fmt == "yuv420p";
        let audio_copy = streams.audio.as_deref().is_none_or(|a| a == "aac");

        let needs = |c: &Caps| {
            c.can_mux("mp4")
                && (video_copy
                    || (c.can_decode(&decoders_for(&video.codec)) && c.can_encode(H264_ENCODERS)))
                && streams.audio.as_deref().is_none_or(|a| {
                    audio_copy || (c.can_decode(&decoders_for(a)) && c.can_encode(AAC_ENCODERS))
                })
        };
        let Some(ffmpeg) = self.tools.pick(needs) else {
            let what = match streams.audio.as_deref() {
                Some(a) if !audio_copy => format!("{} video and {a} audio", video.codec),
                _ => format!("{} video", video.codec),
            };
            let hint = if self.tools.has_downloaded() {
                "Even the downloaded ffmpeg cannot handle it."
            } else {
                "The owner can install the full ffmpeg in Settings, which handles more formats."
            };
            return Err(AppError::CodedConflict(
                "TRANSCODE_CODEC_MISSING",
                format!("The installed ffmpeg cannot convert this file ({what}). {hint}"),
            ));
        };
        let h264 = pick_encoder(&ffmpeg.caps, H264_ENCODERS);
        let aac = pick_encoder(&ffmpeg.caps, AAC_ENCODERS);
        Ok(Plan {
            source: source.to_owned(),
            ffmpeg,
            video: if video_copy { None } else { h264 },
            audio: streams.audio.map(|_| if audio_copy { None } else { aac }),
            duration,
        })
    }

    /// 排队、转码、改名。返回 `Err(给人看的原因)`。
    async fn run(
        &self,
        key: &(String, String),
        plan: &Plan,
        dir: &Path,
        part: &Path,
        out: &Path,
    ) -> Result<(), String> {
        let _permit = self
            .permits
            .acquire()
            .await
            .map_err(|_| "The conversion queue is closed.".to_string())?;
        self.set(key, Job::Running(0.0));
        tokio::fs::create_dir_all(dir)
            .await
            .map_err(|_| "Cannot write to the drive.".to_string())?;
        tracing::info!("{}", crate::log_text!(TranscodeStarted));

        let mut child = Command::new(&plan.ffmpeg.path)
            .args(plan.args(part))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|_| "ffmpeg could not be started.".to_string())?;
        let stdout = child.stdout.take().expect("piped");
        let mut stderr = child.stderr.take().expect("piped");
        // 错误输出另起任务读，只留最后一段，避免管道写满卡住 ffmpeg。
        let tail = tokio::spawn(async move {
            let mut buf = Vec::new();
            let _ = (&mut stderr).take(64 * 1024).read_to_end(&mut buf).await;
            String::from_utf8_lossy(&buf).into_owned()
        });

        let mut lines = BufReader::new(stdout).lines();
        loop {
            match tokio::time::timeout(STALL_TIMEOUT, lines.next_line()).await {
                Err(_) => {
                    let _ = child.kill().await;
                    tracing::warn!("{}", crate::log_text!(TranscodeStalled));
                    return Err("The conversion stopped making progress and was cancelled.".into());
                }
                Ok(Ok(Some(line))) => {
                    if let (Some(us), Some(total)) = (progress_micros(&line), plan.duration)
                        && total > 0.0
                    {
                        self.set(
                            key,
                            Job::Running((us as f64 / 1e6 / total).clamp(0.0, 0.99)),
                        );
                    }
                }
                Ok(_) => break,
            }
        }
        let status = child
            .wait()
            .await
            .map_err(|_| "ffmpeg did not finish cleanly.".to_string())?;
        if !status.success() {
            let tail = tail.await.unwrap_or_default();
            tracing::debug!(stderr = %tail.trim(), "{}", crate::log_text!(TranscodeFfmpegOutput));
            return Err("ffmpeg could not convert this file.".into());
        }
        tokio::fs::rename(part, out)
            .await
            .map_err(|_| "Cannot write to the drive.".to_string())
    }

    fn set(&self, key: &(String, String), job: Job) {
        self.jobs
            .lock()
            .expect("转码任务表锁")
            .insert(key.clone(), job);
    }
}

const DISABLED_MSG: &str =
    "Converting videos is turned off. The owner can turn it on with TRANSCODE_ENABLED=true.";
const NO_FFMPEG_MSG: &str = "ffmpeg is not installed, so this video cannot be converted. The owner can install it in Settings.";

/// 一次转码的计划。`video` / `audio` 为 `None` 表示复制原流，`Some(编码器)` 表示重编码。
struct Plan {
    source: PathBuf,
    ffmpeg: Arc<ffmpeg_service::Ffmpeg>,
    video: Option<&'static str>,
    /// 外层 `None`：没有音轨；`Some(None)`：复制；`Some(Some(编码器))`：重编码。
    audio: Option<Option<&'static str>>,
    duration: Option<f64>,
}

impl Plan {
    fn args(&self, part: &Path) -> Vec<OsString> {
        let mut a = media_service::input_guard(THREADS);
        a.extend(["-i".into(), self.source.as_os_str().to_owned()]);
        let mut push = |xs: &[&str]| a.extend(xs.iter().map(OsString::from));
        push(&["-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn", "-y"]);
        match self.video {
            None => push(&["-c:v", "copy"]),
            Some("libx264") => push(&[
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "23",
                "-pix_fmt",
                "yuv420p",
                "-vf",
                &format!("scale=-2:'min({MAX_HEIGHT},ih)'"),
            ]),
            Some(enc) => push(&[
                "-c:v",
                enc,
                "-b:v",
                "5M",
                "-pix_fmt",
                "yuv420p",
                "-vf",
                &format!("scale=-2:'min({MAX_HEIGHT},ih)'"),
            ]),
        }
        match self.audio {
            None => push(&["-an"]),
            Some(None) => push(&["-c:a", "copy"]),
            Some(Some(enc)) => push(&["-c:a", enc, "-b:a", "160k", "-ac", "2"]),
        }
        push(&[
            "-movflags",
            "+frag_keyframe+empty_moov+default_base_moof",
            "-f",
            "mp4",
            "-nostats",
            "-loglevel",
            "error",
            "-progress",
            "pipe:1",
        ]);
        a.push(part.as_os_str().to_owned());
        a
    }
}

/// 一条视频 / 音频流的编码信息。
#[derive(Debug, Clone, PartialEq, Eq)]
struct VideoStream {
    codec: String,
    pix_fmt: String,
}

#[derive(Debug, Default, PartialEq, Eq)]
struct Streams {
    video: Option<VideoStream>,
    audio: Option<String>,
}

/// 从 `ffmpeg -i` 的 stderr 取第一条视频流（不含内嵌封面）与第一条音频流的编码名。
fn parse_streams(stderr: &str) -> Streams {
    let mut out = Streams::default();
    for line in stderr.lines() {
        if out.video.is_none()
            && let Some(rest) = line.split(" Video: ").nth(1)
            && !line.contains("attached pic")
        {
            let codec = rest
                .split([' ', ',', '('])
                .next()
                .unwrap_or_default()
                .to_string();
            let pix_fmt = rest
                .split(',')
                .nth(1)
                .and_then(|p| p.trim().split(['(', ' ']).next())
                .unwrap_or_default()
                .to_string();
            out.video = Some(VideoStream { codec, pix_fmt });
        } else if out.audio.is_none()
            && let Some(rest) = line.split(" Audio: ").nth(1)
        {
            out.audio = rest.split([' ', ',', '(']).next().map(str::to_string);
        }
    }
    out
}

/// 编码名对应的 ffmpeg 解码器名（大多相同；MP3 有定点 / 浮点两种）。
fn decoders_for(codec: &str) -> [&str; 2] {
    match codec {
        "mp3" => ["mp3", "mp3float"],
        other => [other, other],
    }
}

/// `-progress` 输出里的 `out_time_us=123456`；`N/A` 或别的行返回 `None`。
fn progress_micros(line: &str) -> Option<u64> {
    line.strip_prefix("out_time_us=")?.trim().parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::ffmpeg_service::tests::{only, temp_dir, tools_with, write_script};

    fn video_entry(id: &str) -> FileEntry {
        FileEntry {
            id: id.into(),
            parent_id: None,
            name: "movie.mkv".into(),
            file_type: "file".into(),
            size_bytes: 1,
            mime_type: Some("video/x-matroska".into()),
            created_at: String::new(),
            updated_at: String::new(),
            hide_from_photos: false,
            color: None,
        }
    }

    /// 假 ffmpeg：`-i <file>` 且没有输出时回放流信息；转码时写出文件、打印进度。
    /// `video`/`audio` 是它「看到」的编码名；`fail` 为真时转码以失败结束。
    fn fake(dir: &Path, video: &str, audio: &str, encoders: bool, fail: bool) -> PathBuf {
        let enc = if encoders {
            " V....D libx264 H.264\\n A....D aac AAC"
        } else {
            " V....D mjpeg MJPEG"
        };
        let body = format!(
            "#!/bin/sh\nfor a in \"$@\"; do last=\"$a\"; done\n\
             case \"$*\" in\n\
             *-version*) printf 'ffmpeg version 7.1-fake\\nconfiguration: --enable-gpl\\n';;\n\
             *-decoders*) printf 'D:\\n ------\\n V....D h264 H\\n V....D hevc H\\n V....D mpeg4 M\\n A....D aac A\\n A....D ac3 A\\n';;\n\
             *-encoders*) printf 'E:\\n ------\\n{enc}\\n';;\n\
             *-muxers*) printf 'F:\\n ---\\n E mp4 MP4\\n';;\n\
             *-progress*) printf 'out_time_us=500000\\nout_time_us=N/A\\nprogress=end\\n'; {finish};;\n\
             *) printf '  Duration: 00:00:01.00, start: 0\\n  Stream #0:0: Video: {video} (Main), yuv420p(tv), 640x360\\n  Stream #0:1: Audio: {audio}, 48000 Hz\\n' >&2;;\n\
             esac\n",
            finish = if fail {
                "exit 1".to_string()
            } else {
                "printf 'mp4data' > \"$last\"".to_string()
            },
        );
        write_script(dir, "ffmpeg", &body)
    }

    #[test]
    fn parses_stream_codecs() {
        let s = parse_streams(
            "  Stream #0:0: Video: hevc (Main 10), yuv420p10le(tv), 3840x2160\n  Stream #0:1: Audio: ac3, 48000 Hz, 5.1\n  Stream #0:2: Video: mjpeg, yuvj420p, 600x600 (attached pic)\n",
        );
        assert_eq!(
            s.video.unwrap(),
            VideoStream {
                codec: "hevc".into(),
                pix_fmt: "yuv420p10le".into()
            }
        );
        assert_eq!(s.audio.as_deref(), Some("ac3"));
        let s = parse_streams(
            "Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1280x720\n",
        );
        assert_eq!(
            s.video.unwrap(),
            VideoStream {
                codec: "h264".into(),
                pix_fmt: "yuv420p".into()
            }
        );
        assert_eq!(s.audio, None);
        assert_eq!(progress_micros("out_time_us=42"), Some(42));
        assert_eq!(progress_micros("out_time_us=N/A"), None);
        assert_eq!(progress_micros("frame=3"), None);
    }

    fn drive_with_source(id: &str) -> PathBuf {
        let root = temp_dir();
        let src = path_resolver::file_path(&root, "alice", id);
        std::fs::create_dir_all(src.parent().unwrap()).unwrap();
        std::fs::write(&src, b"not really a video").unwrap();
        root
    }

    async fn wait_for(
        t: &Transcoder,
        root: &Path,
        owner: &str,
        e: &FileEntry,
        want: State,
    ) -> TranscodeStatus {
        for _ in 0..200 {
            let s = t.status(root, owner, e).unwrap();
            if s.state == want {
                return s;
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        panic!(
            "never reached {want:?}: {:?}",
            t.status(root, owner, e).unwrap()
        );
    }

    #[tokio::test]
    async fn converts_once_then_serves_the_cache_per_owner() {
        let tools_dir = temp_dir();
        let ff = only(&fake(&tools_dir, "hevc", "ac3", true, false))
            .await
            .unwrap();
        let t = Transcoder::new(true, 1, tools_with(Some(ff), None));
        let root = drive_with_source("f1");
        let e = video_entry("f1");

        assert_eq!(t.status(&root, "alice", &e).unwrap().state, State::Idle);
        assert_eq!(
            t.start(&root, "alice", &e).await.unwrap().state,
            State::Queued
        );
        // 幂等：运行中再请求不会起第二个任务。
        let again = t.start(&root, "alice", &e).await.unwrap();
        assert!(matches!(
            again.state,
            State::Queued | State::Running | State::Ready
        ));
        wait_for(&t, &root, "alice", &e, State::Ready).await;
        let path = t.ready_path(&root, "alice", &e).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"mp4data");
        assert!(path.starts_with(root.join("users").join("alice")));
        assert!(!path_resolver::media_cache_path(&root, "alice", "f1", "mp4.part").exists());

        // 别的账户看不到这份结果：缓存与任务都按 owner 区分。
        assert_eq!(t.status(&root, "bob", &e).unwrap().state, State::Idle);
        assert!(matches!(
            t.ready_path(&root, "bob", &e),
            Err(AppError::CodedConflict("TRANSCODE_NOT_READY", _))
        ));
        std::fs::remove_dir_all(&root).unwrap();
        std::fs::remove_dir_all(&tools_dir).unwrap();
    }

    #[tokio::test]
    async fn disabled_by_default_and_without_ffmpeg() {
        let root = drive_with_source("f1");
        let e = video_entry("f1");
        let off = Transcoder::new(false, 1, Tools::default());
        let s = off.status(&root, "alice", &e).unwrap();
        assert_eq!(
            (s.state, s.code),
            (State::Unavailable, Some("TRANSCODE_DISABLED"))
        );
        assert!(matches!(
            off.start(&root, "alice", &e).await,
            Err(AppError::CodedConflict("TRANSCODE_DISABLED", _))
        ));
        let none = Transcoder::new(true, 1, Tools::default());
        assert_eq!(
            none.status(&root, "alice", &e).unwrap().code,
            Some("TRANSCODE_NO_FFMPEG")
        );
        assert!(matches!(
            none.start(&root, "alice", &e).await,
            Err(AppError::CodedConflict("TRANSCODE_NO_FFMPEG", _))
        ));
        // 不是视频：400。
        let mut audio = video_entry("f1");
        audio.mime_type = Some("audio/mpeg".into());
        assert!(matches!(
            none.status(&root, "alice", &audio),
            Err(AppError::BadRequest(_))
        ));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[tokio::test]
    async fn missing_codec_is_reported_unless_another_ffmpeg_has_it() {
        let dir = temp_dir();
        // 没有 H.264 / AAC 编码器的 ffmpeg 转不了 HEVC。
        let weak = only(&fake(&dir.join("weak"), "hevc", "ac3", false, false))
            .await
            .unwrap();
        let root = drive_with_source("f1");
        let e = video_entry("f1");
        let t = Transcoder::new(true, 1, tools_with(Some(weak.clone()), None));
        match t.start(&root, "alice", &e).await {
            Err(AppError::CodedConflict("TRANSCODE_CODEC_MISSING", msg)) => {
                assert!(msg.contains("hevc") && msg.contains("install"), "{msg}");
            }
            other => panic!("{other:?}"),
        }
        // 下载的完整版能做：转码成功，并且用的是下载的那份。
        let full = only(&fake(&dir.join("full"), "hevc", "ac3", true, false))
            .await
            .unwrap();
        let mut downloaded = full.clone();
        downloaded.source = ffmpeg_service::Source::Downloaded;
        let t = Transcoder::new(true, 1, tools_with(Some(weak), Some(downloaded)));
        t.start(&root, "alice", &e).await.unwrap();
        wait_for(&t, &root, "alice", &e, State::Ready).await;
        std::fs::remove_dir_all(&root).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn failure_is_reported_and_can_be_retried() {
        let dir = temp_dir();
        let bad = only(&fake(&dir, "hevc", "aac", true, true)).await.unwrap();
        let t = Transcoder::new(true, 1, tools_with(Some(bad), None));
        let root = drive_with_source("f1");
        let e = video_entry("f1");
        t.start(&root, "alice", &e).await.unwrap();
        let s = wait_for(&t, &root, "alice", &e, State::Failed).await;
        assert_eq!(s.code, Some("TRANSCODE_FAILED"));
        assert!(!path_resolver::media_cache_path(&root, "alice", "f1", "mp4").exists());
        assert!(!path_resolver::media_cache_path(&root, "alice", "f1", "mp4.part").exists());
        // 重试：回到排队。
        assert_eq!(
            t.start(&root, "alice", &e).await.unwrap().state,
            State::Queued
        );
        std::fs::remove_dir_all(&root).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn queue_has_a_limit() {
        let dir = temp_dir();
        // 转码时睡 30 秒，任务一直占着。
        let body = std::fs::read_to_string(fake(&dir, "hevc", "aac", true, false))
            .unwrap()
            .replace("*-progress*) ", "*-progress*) exec sleep 30; ");
        let slow = only(&write_script(&dir.join("slow"), "ffmpeg", &body))
            .await
            .unwrap();
        let t = Transcoder::new(true, 1, tools_with(Some(slow), None));
        let root = temp_dir();
        for i in 0..(1 + MAX_QUEUED) {
            let id = format!("f{i}");
            let src = path_resolver::file_path(&root, "alice", &id);
            std::fs::create_dir_all(src.parent().unwrap()).unwrap();
            std::fs::write(&src, b"x").unwrap();
            t.start(&root, "alice", &video_entry(&id)).await.unwrap();
        }
        let id = "overflow";
        let src = path_resolver::file_path(&root, "alice", id);
        std::fs::create_dir_all(src.parent().unwrap()).unwrap();
        std::fs::write(&src, b"x").unwrap();
        assert!(matches!(
            t.start(&root, "alice", &video_entry(id)).await,
            Err(AppError::CodedConflict("TRANSCODE_BUSY", _))
        ));
        std::fs::remove_dir_all(&root).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn plan_copies_compatible_streams() {
        let ff = Arc::new(ffmpeg_service::Ffmpeg {
            path: "ffmpeg".into(),
            source: ffmpeg_service::Source::System,
            version: "1".into(),
            license: ffmpeg_service::License::Gpl,
            caps: Caps::default(),
        });
        let p = Plan {
            source: "in".into(),
            ffmpeg: ff,
            video: None,
            audio: Some(None),
            duration: None,
        };
        let args: Vec<String> = p
            .args(Path::new("out.part"))
            .iter()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        let joined = args.join(" ");
        assert!(
            joined.contains("-c:v copy") && joined.contains("-c:a copy"),
            "{joined}"
        );
        assert!(
            joined.contains("frag_keyframe") && joined.ends_with("out.part"),
            "{joined}"
        );
        assert!(joined.contains("-protocol_whitelist file"), "{joined}");
    }
}

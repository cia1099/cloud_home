//! 外部程序 ffmpeg 的侦测与能力探测（R-076）。
//!
//! ffmpeg 只作为**子进程**调用，从不链接进 `cloud_home`：它有自己的许可证（LGPL / GPL，
//! 取决于构建）和 CPU 成本，用户没装就当它不存在，所有依赖它的功能静默缺席、不报错。
//!
//! 启动时侦测一次，两份各自独立探测（[`Tools`]）：
//! - 用户自己装的（system）：`FFMPEG_PATH` → `PATH` → `/opt/homebrew/bin`、`/usr/local/bin`、`/usr/bin`；
//! - 程序自己下载的（downloaded）：安装目录下的 `ffmpeg/ffmpeg`（见 `ffmpeg_install`）。
//!
//! 找到后用 `-version`、`-decoders`、`-encoders`、`-muxers` 探测它到底会什么，结果给能力端点
//! （`GET /media/capabilities`）用。system 优先；downloaded 只在没有 system、或 system 缺某个
//! 文件需要的解码器 / 编码器时才用（[`Tools::pick`]，按文件挑）。

use std::collections::HashSet;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, RwLock};
use std::time::Duration;

use serde::Serialize;
use tokio::process::Command;
use utoipa::ToSchema;

use crate::services::ffmpeg_install::InstallInfo;

/// 在 `PATH` 之外再找的固定目录（服务常常没有登录 shell 的 PATH，Homebrew 的目录尤其容易漏）。
const SYSTEM_DIRS: [&str; 3] = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];

/// 单次探测命令的超时。
const PROBE_TIMEOUT: Duration = Duration::from_secs(10);

/// 程序自己下载的 ffmpeg 的位置：`{update_root}/ffmpeg/ffmpeg`（在 `versions/` 之外，更新不会冲掉它）。
pub fn downloaded_path(update_root: &Path) -> PathBuf {
    update_root.join("ffmpeg").join("ffmpeg")
}

/// 正在使用的 ffmpeg 来自哪里。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    /// 用户自己装的（`FFMPEG_PATH`、`PATH` 或常见目录）。
    System,
    /// 程序自己下载并校验过的那份。
    Downloaded,
    /// 没有可用的 ffmpeg（只出现在能力报告里，`Ffmpeg` 本身不会是这个值）。
    None,
}

/// 这份 ffmpeg 构建的许可证类别（取自 `-version` 的 configuration 行）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum License {
    Lgpl,
    Gpl,
    /// `--enable-nonfree`：不可再分发的构建，只能用户自用。
    Nonfree,
}

impl License {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Lgpl => "LGPL",
            Self::Gpl => "GPL",
            Self::Nonfree => "non-free",
        }
    }
}

/// 探测到的编解码器与封装器名字集合。
#[derive(Debug, Clone, Default)]
pub struct Caps {
    pub decoders: HashSet<String>,
    pub encoders: HashSet<String>,
    pub muxers: HashSet<String>,
}

impl Caps {
    pub fn can_decode(&self, names: &[&str]) -> bool {
        names.iter().any(|n| self.decoders.contains(*n))
    }

    pub fn can_encode(&self, names: &[&str]) -> bool {
        names.iter().any(|n| self.encoders.contains(*n))
    }

    pub fn can_mux(&self, name: &str) -> bool {
        self.muxers.contains(name)
    }
}

/// 一份可用的 ffmpeg。
#[derive(Debug, Clone)]
pub struct Ffmpeg {
    pub path: PathBuf,
    pub source: Source,
    pub version: String,
    pub license: License,
    pub caps: Caps,
}

/// 按优先级列出用户自己装的候选路径（只含确实是文件的）。纯函数，便于测试。
fn candidates(
    configured: Option<&Path>,
    path_env: Option<&OsStr>,
    system_dirs: &[&str],
) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    let mut push = |p: PathBuf| {
        if p.is_file() && !out.contains(&p) {
            out.push(p);
        }
    };
    if let Some(p) = configured {
        push(p.to_path_buf());
    }
    if let Some(env) = path_env {
        for dir in std::env::split_paths(env) {
            push(dir.join("ffmpeg"));
        }
    }
    for dir in system_dirs {
        push(Path::new(dir).join("ffmpeg"));
    }
    out
}

/// 本机上的 ffmpeg：用户自己装的与程序下载的各探测一份，便宜可克隆，安装完成后原地刷新。
#[derive(Clone, Default)]
pub struct Tools {
    inner: Arc<RwLock<Found>>,
}

#[derive(Default)]
struct Found {
    system: Option<Arc<Ffmpeg>>,
    downloaded: Option<Arc<Ffmpeg>>,
}

impl Tools {
    /// 启动时侦测。
    pub async fn detect(configured: Option<&Path>, update_root: &Path) -> Self {
        if let Some(p) = configured
            && !p.is_file()
        {
            tracing::warn!(path = %p.display(), "{}", crate::log_text!(FfmpegPathMissing));
        }
        let path_env = std::env::var_os("PATH");
        let system = first_working(candidates(configured, path_env.as_deref(), &SYSTEM_DIRS)).await;
        let tools = Self::default();
        tools.set_system(system);
        tools.reload_downloaded(update_root).await;
        tools
    }

    fn set_system(&self, system: Option<Ffmpeg>) {
        self.inner.write().expect("ffmpeg 锁").system = system.map(Arc::new);
    }

    /// 重新探测程序自己下载的那份（安装完成后调用）。
    pub async fn reload_downloaded(&self, update_root: &Path) {
        let path = downloaded_path(update_root);
        let found = if path.is_file() {
            probe(path.clone(), Source::Downloaded).await
        } else {
            None
        };
        if found.is_none() && path.is_file() {
            tracing::warn!(path = %path.display(), "{}", crate::log_text!(FfmpegUnusable));
        }
        self.inner.write().expect("ffmpeg 锁").downloaded = found.map(Arc::new);
    }

    /// 通用场景（封面、时长、能力报告）用的那份：system 优先，否则 downloaded。
    pub fn primary(&self) -> Option<Arc<Ffmpeg>> {
        let f = self.inner.read().expect("ffmpeg 锁");
        f.system.clone().or_else(|| f.downloaded.clone())
    }

    /// 是否已有程序自己下载的那份。
    pub fn has_downloaded(&self) -> bool {
        self.inner.read().expect("ffmpeg 锁").downloaded.is_some()
    }

    /// 按文件挑：system 能满足就用 system，否则用 downloaded 里能满足的；都不行返回 `None`。
    /// 能处理这个文件的 system 永远不会被 downloaded 顶替。
    pub fn pick(&self, ok: impl Fn(&Caps) -> bool) -> Option<Arc<Ffmpeg>> {
        let f = self.inner.read().expect("ffmpeg 锁");
        [&f.system, &f.downloaded]
            .into_iter()
            .flatten()
            .find(|t| ok(&t.caps))
            .cloned()
    }

    /// 能力报告：格式表取 [`Tools::primary`]；「转成 H.264/AAC」只要任意一份能做就算可用。
    pub fn report(&self, install: InstallInfo, transcode_enabled: bool) -> CapabilitiesReport {
        let capable = self.pick(|c| transcode_missing(c).is_empty()).is_some();
        report(
            self.primary().as_deref(),
            capable,
            install,
            transcode_enabled,
        )
    }
}

/// 按顺序探测候选，返回第一份能运行并自报为 ffmpeg 的。
async fn first_working(list: Vec<PathBuf>) -> Option<Ffmpeg> {
    for path in list {
        if let Some(found) = probe(path.clone(), Source::System).await {
            return Some(found);
        }
        tracing::warn!(path = %path.display(), "{}", crate::log_text!(FfmpegUnusable));
    }
    None
}

/// 运行 `path args…`，成功（退出码 0）返回 stdout 文本；失败、超时或无法启动返回 `None`。
async fn run_text(path: &Path, args: &[&str]) -> Option<String> {
    let child = Command::new(path)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .ok()?;
    let out = tokio::time::timeout(PROBE_TIMEOUT, child.wait_with_output())
        .await
        .ok()?
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// 探测刚下载的那份（自检用）：能运行并自报为 ffmpeg 才返回。
pub async fn probe_binary(path: &Path) -> Option<Ffmpeg> {
    probe(path.to_path_buf(), Source::Downloaded).await
}

/// 候选编码器里这份 ffmpeg 会的第一个（候选按偏好排序：软件编码器在前）。
pub fn pick_encoder(caps: &Caps, candidates: &[&'static str]) -> Option<&'static str> {
    candidates
        .iter()
        .copied()
        .find(|n| caps.encoders.contains(*n))
}

/// 探测一份 ffmpeg 的版本、许可证与能力。
async fn probe(path: PathBuf, source: Source) -> Option<Ffmpeg> {
    let banner = run_text(&path, &["-hide_banner", "-version"]).await?;
    let version = parse_version(&banner)?;
    let license = parse_license(&banner);
    let list = |flag: &'static str| {
        let path = path.clone();
        async move {
            run_text(&path, &["-hide_banner", flag])
                .await
                .map(|t| parse_names(&t))
                .unwrap_or_default()
        }
    };
    let caps = Caps {
        decoders: list("-decoders").await,
        encoders: list("-encoders").await,
        muxers: list("-muxers").await,
    };
    Some(Ffmpeg {
        path,
        source,
        version,
        license,
        caps,
    })
}

/// `-version` 第一行 `ffmpeg version 7.1 Copyright …` → `7.1`；不是 ffmpeg 则 `None`。
fn parse_version(banner: &str) -> Option<String> {
    let first = banner.lines().next()?;
    let rest = first.strip_prefix("ffmpeg version ")?;
    rest.split_whitespace().next().map(str::to_string)
}

/// 从 configuration 行判断许可证类别。
fn parse_license(banner: &str) -> License {
    let config = banner
        .lines()
        .find(|l| l.starts_with("configuration:"))
        .unwrap_or_default();
    if config.contains("--enable-nonfree") {
        License::Nonfree
    } else if config.contains("--enable-gpl") {
        License::Gpl
    } else {
        License::Lgpl
    }
}

/// 解析 `-decoders` / `-encoders` / `-muxers` 的输出：分隔线 `------` 之后，每行是
/// `标志位 名字 说明`（`V....D h264 H.264 …`、` E mp4 MP4 …`）；名字可能是逗号分隔的别名列表。
fn parse_names(listing: &str) -> HashSet<String> {
    listing
        .lines()
        .skip_while(|l| !l.trim_start().starts_with("--"))
        .skip(1)
        .filter_map(|l| {
            let mut parts = l.split_whitespace();
            parts.next()?; // 标志位
            parts.find(|p| *p != "=")
        })
        .flat_map(|names| names.split(',').map(str::to_string))
        .collect()
}

/// 一种格式在这份 ffmpeg 里的支持情况。
#[derive(Debug, Serialize, ToSchema)]
pub struct FormatSupport {
    /// 稳定的机器可读 id：`h264`、`hevc`、`aac`、`mp3`、`mjpeg`、`hls`、`fmp4`。
    pub id: &'static str,
    /// 给人看的名字。
    pub name: &'static str,
    /// 能读（解码）；对不适用的格式（如 HLS 是纯输出）为 null。
    pub can_read: Option<bool>,
    /// 能写（编码 / 封装）；对不适用的格式为 null。
    pub can_write: Option<bool>,
    /// 一句大白话：哪些能用、缺什么。
    pub note: String,
}

/// 一项依赖 ffmpeg 的功能是否可用。
#[derive(Debug, Serialize, ToSchema)]
pub struct Feature {
    /// `video_posters`（视频封面与时长）、`audio_covers`（音频标签与封面）、`transcode_h264`（转成 H.264/AAC）。
    pub id: &'static str,
    pub available: bool,
    /// 一句大白话：可用，或缺什么、怎么办。
    pub message: String,
}

/// ffmpeg 本身的状态。
#[derive(Debug, Serialize, ToSchema)]
pub struct FfmpegInfo {
    pub source: Source,
    /// 版本号，没有 ffmpeg 时为 null。
    pub version: Option<String>,
    /// 许可证类别：`LGPL`、`GPL` 或 `non-free`，没有 ffmpeg 时为 null。
    pub license: Option<&'static str>,
    pub message: String,
}

/// `GET /media/capabilities` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct CapabilitiesReport {
    pub ffmpeg: FfmpegInfo,
    pub formats: Vec<FormatSupport>,
    pub features: Vec<Feature>,
    /// 转码总开关（`TRANSCODE_ENABLED`）是否打开；关闭时 `transcode_h264` 一定不可用。
    pub transcode_enabled: bool,
    /// 「安装完整版 ffmpeg」的状态；非所有者只读它来显示「请联系所有者」。
    pub install: InstallInfo,
}

/// 格式定义：id、名字、解码器候选、编码器候选（有一个即算会）。
struct Codec {
    id: &'static str,
    name: &'static str,
    decoders: &'static [&'static str],
    encoders: &'static [&'static str],
}

const CODECS: [Codec; 5] = [
    Codec {
        id: "h264",
        name: "H.264 video",
        decoders: &["h264"],
        encoders: H264_ENCODERS,
    },
    Codec {
        id: "hevc",
        name: "HEVC (H.265) video",
        decoders: &["hevc"],
        encoders: &[
            "libx265",
            "hevc_videotoolbox",
            "hevc_nvenc",
            "hevc_vaapi",
            "hevc_qsv",
        ],
    },
    Codec {
        id: "aac",
        name: "AAC audio",
        decoders: &["aac"],
        encoders: AAC_ENCODERS,
    },
    Codec {
        id: "mp3",
        name: "MP3 audio",
        decoders: &["mp3", "mp3float"],
        encoders: &["libmp3lame"],
    },
    Codec {
        id: "mjpeg",
        name: "JPEG (poster images)",
        decoders: &["mjpeg"],
        encoders: &["mjpeg"],
    },
];

pub const H264_ENCODERS: &[&str] = &[
    "libx264",
    "h264_videotoolbox",
    "h264_nvenc",
    "h264_vaapi",
    "h264_qsv",
    "h264_v4l2m2m",
    "libopenh264",
    "h264_amf",
    "h264_mf",
];
pub const AAC_ENCODERS: &[&str] = &["aac", "aac_at", "libfdk_aac"];

/// 「能读 / 能写」翻成一句话。
fn codec_note(name: &str, read: bool, write: bool) -> String {
    match (read, write) {
        (true, true) => format!("ffmpeg can read and write {name}."),
        (true, false) => format!("ffmpeg can read {name}, but this build cannot write it."),
        (false, true) => format!("ffmpeg can write {name}, but this build cannot read it."),
        (false, false) => format!("This ffmpeg build cannot read or write {name}."),
    }
}

/// 转成 H.264/AAC 还缺什么（空表示这份 ffmpeg 能做）：H.264 与 AAC 编码器、分段 MP4 输出。
pub fn transcode_missing(caps: &Caps) -> Vec<&'static str> {
    let mut missing = Vec::new();
    if !caps.can_encode(H264_ENCODERS) {
        missing.push("an H.264 encoder");
    }
    if !caps.can_encode(AAC_ENCODERS) {
        missing.push("an AAC encoder");
    }
    if !caps.can_mux("mp4") {
        missing.push("fragmented MP4 output");
    }
    missing
}

fn report(
    ffmpeg: Option<&Ffmpeg>,
    transcode_capable: bool,
    install: InstallInfo,
    transcode_enabled: bool,
) -> CapabilitiesReport {
    let caps = ffmpeg.map(|f| &f.caps);
    let read = |c: &Codec| caps.is_some_and(|k| k.can_decode(c.decoders));
    let write = |c: &Codec| caps.is_some_and(|k| k.can_encode(c.encoders));

    let mut formats: Vec<FormatSupport> = CODECS
        .iter()
        .map(|c| FormatSupport {
            id: c.id,
            name: c.name,
            can_read: Some(read(c)),
            can_write: Some(write(c)),
            note: if ffmpeg.is_some() {
                codec_note(c.name, read(c), write(c))
            } else {
                format!("ffmpeg is not installed, so {} is not handled.", c.name)
            },
        })
        .collect();
    // 容器：HLS 与分段 MP4 都是转码的输出格式，只有「能写」一栏有意义。
    for (id, name, muxer) in [
        ("hls", "HLS streaming", "hls"),
        ("fmp4", "fragmented MP4", "mp4"),
    ] {
        let write = caps.is_some_and(|k| k.can_mux(muxer));
        formats.push(FormatSupport {
            id,
            name,
            can_read: None,
            can_write: Some(write),
            note: match (ffmpeg.is_some(), write) {
                (false, _) => {
                    format!("ffmpeg is not installed, so {name} output is not available.")
                }
                (true, true) => format!("ffmpeg can write {name}."),
                (true, false) => format!("This ffmpeg build cannot write {name}."),
            },
        });
    }

    let by_id = |id: &str| formats.iter().find(|f| f.id == id).expect("内置格式");
    let can = |id: &str, write: bool| {
        let f = by_id(id);
        (if write { f.can_write } else { f.can_read }) == Some(true)
    };

    let posters = can("mjpeg", true) && caps.is_some_and(|k| k.can_mux("mjpeg"));
    let mut poster_msg = if ffmpeg.is_none() {
        "Install ffmpeg to get poster frames and durations for videos.".to_string()
    } else if posters {
        "Videos get a poster frame and a duration.".to_string()
    } else {
        "This ffmpeg build cannot write JPEG images, so videos get no poster frame.".to_string()
    };
    if posters && !can("h264", false) {
        poster_msg.push_str(" It cannot read H.264, so most videos will have no poster.");
    }
    if posters && !can("hevc", false) {
        poster_msg.push_str(" It cannot read HEVC, so HEVC videos will have no poster.");
    }

    let missing = ffmpeg.map_or_else(Vec::new, |f| transcode_missing(&f.caps));
    let transcode = transcode_enabled && transcode_capable;
    let transcode_msg = if !transcode_enabled {
        "Conversion is off. The owner can turn it on with TRANSCODE_ENABLED=true.".to_string()
    } else if ffmpeg.is_none() {
        "Install ffmpeg to play formats the browser cannot (MKV, AVI, HEVC).".to_string()
    } else if transcode_capable && missing.is_empty() {
        "ffmpeg can convert videos to H.264/AAC for the browser.".to_string()
    } else if transcode_capable {
        "Conversion uses the downloaded ffmpeg, because the one on this computer is missing \
         something it needs."
            .to_string()
    } else {
        format!("This ffmpeg build is missing {}.", missing.join(", "))
    };

    let features = vec![
        Feature {
            id: "video_posters",
            available: posters,
            message: poster_msg,
        },
        Feature {
            id: "audio_covers",
            available: true,
            message: "Audio titles, artists, albums and cover art are read without ffmpeg.".into(),
        },
        Feature {
            id: "transcode_h264",
            available: transcode,
            message: transcode_msg,
        },
    ];

    let info = match ffmpeg {
        Some(f) => FfmpegInfo {
            source: f.source,
            version: Some(f.version.clone()),
            license: Some(f.license.as_str()),
            message: match f.source {
                Source::Downloaded => "Using the ffmpeg that Cloud Home downloaded.".into(),
                _ => "Using the ffmpeg installed on this computer.".into(),
            },
        },
        None => FfmpegInfo {
            source: Source::None,
            version: None,
            license: None,
            message:
                "ffmpeg was not found. Video posters and conversion are off; everything else works."
                    .into(),
        },
    };
    CapabilitiesReport {
        ffmpeg: info,
        formats,
        features,
        transcode_enabled,
        install,
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    /// 测试用假 ffmpeg：按参数回放预置输出。`full` 为真时带 H.264/AAC 编码器与 HLS，否则只有 JPEG。
    pub fn fake_script(dir: &Path, full: bool) -> PathBuf {
        let encoders = if full {
            " V....D libx264 H.264\n A....D aac AAC\n V....D mjpeg MJPEG"
        } else {
            " V....D mjpeg MJPEG"
        };
        let muxers = if full {
            " E hls HLS\n E mp4 MP4\n E mjpeg raw MJPEG"
        } else {
            " E mjpeg raw MJPEG"
        };
        let body = format!(
            "#!/bin/sh\ncase \"$*\" in\n\
             *-version*) printf 'ffmpeg version 7.1.2-fake Copyright (c) the FFmpeg developers\\nconfiguration: --enable-gpl --enable-libx264\\n';;\n\
             *-decoders*) printf 'Decoders:\\n ------\\n V....D h264 H.264\\n V....D hevc HEVC\\n A....D aac AAC\\n A....D mp3 MP3\\n V....D mjpeg MJPEG\\n';;\n\
             *-encoders*) printf 'Encoders:\\n ------\\n{}\\n';;\n\
             *-muxers*) printf 'File formats:\\n D. = Demuxing supported\\n ---\\n{}\\n';;\n\
             esac\n",
            encoders.replace('\n', "\\n"),
            muxers.replace('\n', "\\n"),
        );
        write_script(dir, "ffmpeg", &body)
    }

    pub fn write_script(dir: &Path, name: &str, body: &str) -> PathBuf {
        std::fs::create_dir_all(dir).unwrap();
        let path = dir.join(name);
        std::fs::write(&path, body).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        path
    }

    /// 只探测这一个程序（不看真实的 PATH，测试不依赖本机装没装 ffmpeg）。
    pub async fn only(path: &Path) -> Option<Ffmpeg> {
        first_working(candidates(Some(path), None, &[])).await
    }

    /// 测试用：直接指定 system 与 downloaded 两份。
    pub fn tools_with(system: Option<Ffmpeg>, downloaded: Option<Ffmpeg>) -> Tools {
        let tools = Tools::default();
        {
            let mut f = tools.inner.write().unwrap();
            f.system = system.map(Arc::new);
            f.downloaded = downloaded.map(Arc::new);
        }
        tools
    }

    /// 测试用：没有安装信息的能力报告。
    pub fn report_of(tools: &Tools, transcode_enabled: bool) -> CapabilitiesReport {
        tools.report(
            InstallInfo {
                available: false,
                phase: crate::services::ffmpeg_install::Phase::Idle,
                version: None,
                license: None,
                publisher: None,
                size_bytes: None,
                last_error: None,
                message: String::new(),
            },
            transcode_enabled,
        )
    }

    pub fn temp_dir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("ch-ffmpeg-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn parses_version_and_license() {
        let banner = "ffmpeg version 7.1.2-static https://x Copyright (c) 2000\nbuilt with gcc\nconfiguration: --enable-gpl --enable-version3\n";
        assert_eq!(parse_version(banner).as_deref(), Some("7.1.2-static"));
        assert_eq!(parse_license(banner), License::Gpl);
        assert_eq!(
            parse_license("configuration: --enable-gpl --enable-nonfree"),
            License::Nonfree
        );
        assert_eq!(
            parse_license("configuration: --enable-shared"),
            License::Lgpl
        );
        assert_eq!(parse_version("not ffmpeg at all"), None);
        assert_eq!(parse_version(""), None);
    }

    #[test]
    fn parses_codec_and_muxer_listings() {
        let decoders = "Decoders:\n V..... = Video\n ------\n V....D h264   H.264 / AVC\n VFS..D hevc   HEVC\n A....D aac    AAC\n";
        let set = parse_names(decoders);
        assert!(set.contains("h264") && set.contains("hevc") && set.contains("aac"));
        assert_eq!(set.len(), 3);
        let muxers = "File formats:\n D. = Demuxing supported\n .E = Muxing supported\n --\n  E hls   Apple HTTP Live Streaming\n  E mov,mp4,m4a   QuickTime\n";
        let set = parse_names(muxers);
        assert!(set.contains("hls") && set.contains("mp4") && set.contains("mov"));
        assert!(parse_names("garbage without a divider").is_empty());
    }

    #[tokio::test]
    async fn detects_and_probes_a_fake_ffmpeg() {
        let dir = temp_dir();
        let script = fake_script(&dir, true);
        let found = only(&script).await.unwrap();
        assert_eq!(found.source, Source::System);
        assert_eq!(found.version, "7.1.2-fake");
        assert_eq!(found.license, License::Gpl);
        assert!(found.caps.can_decode(&["h264"]));
        assert!(found.caps.can_encode(H264_ENCODERS));
        assert!(found.caps.can_mux("hls"));
        let report = report_of(&tools_with(Some(found), None), true);
        assert_eq!(report.ffmpeg.source, Source::System);
        assert!(report.features.iter().all(|f| f.available), "{report:?}");
        let h264 = report.formats.iter().find(|f| f.id == "h264").unwrap();
        assert_eq!((h264.can_read, h264.can_write), (Some(true), Some(true)));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn limited_build_reports_what_is_missing() {
        let dir = temp_dir();
        let script = fake_script(&dir, false);
        let found = only(&script).await.unwrap();
        let report = report_of(&tools_with(Some(found), None), true);
        let feature = |id: &str| report.features.iter().find(|f| f.id == id).unwrap();
        assert!(feature("video_posters").available);
        assert!(feature("audio_covers").available);
        let t = feature("transcode_h264");
        assert!(!t.available);
        assert!(
            t.message.contains("H.264 encoder") && t.message.contains("AAC encoder"),
            "{}",
            t.message
        );
        let h264 = report.formats.iter().find(|f| f.id == "h264").unwrap();
        assert_eq!((h264.can_read, h264.can_write), (Some(true), Some(false)));
        assert!(h264.note.contains("cannot write"), "{}", h264.note);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn skips_programs_that_are_not_ffmpeg() {
        let dir = temp_dir();
        let liar = write_script(&dir.join("a"), "ffmpeg", "#!/bin/sh\necho hello\n");
        let broken = write_script(&dir.join("b"), "ffmpeg", "#!/bin/sh\nexit 1\n");
        assert!(only(&liar).await.is_none());
        assert!(only(&broken).await.is_none());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn candidate_order_is_configured_then_path_then_system() {
        let dir = temp_dir();
        let configured = write_script(&dir.join("cfg"), "ffmpeg", "");
        let on_path = write_script(&dir.join("onpath"), "ffmpeg", "");
        let system = write_script(&dir.join("sys"), "ffmpeg", "");
        let path_env = std::env::join_paths([dir.join("missing"), dir.join("onpath")]).unwrap();
        let got = candidates(
            Some(&configured),
            Some(&path_env),
            &[dir.join("sys").to_str().unwrap()],
        );
        assert_eq!(got, vec![configured, on_path, system]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// system 能处理的文件永远不交给 downloaded；system 缺东西才换 downloaded。
    #[tokio::test]
    async fn pick_prefers_system_and_falls_back_per_need() {
        let dir = temp_dir();
        let full = only(&fake_script(&dir.join("full"), true)).await.unwrap();
        let weak = only(&fake_script(&dir.join("weak"), false)).await.unwrap();
        let mut downloaded = full.clone();
        downloaded.source = Source::Downloaded;
        let can_transcode = |c: &Caps| transcode_missing(c).is_empty();

        let both = tools_with(Some(full.clone()), Some(downloaded.clone()));
        assert_eq!(both.pick(can_transcode).unwrap().source, Source::System);
        let weak_system = tools_with(Some(weak.clone()), Some(downloaded.clone()));
        assert_eq!(
            weak_system.pick(can_transcode).unwrap().source,
            Source::Downloaded
        );
        // 报告：system 缺编码器但下载的那份行，转码算可用，并说明用的是下载的那份。
        let report = report_of(&weak_system, true);
        let t = report
            .features
            .iter()
            .find(|f| f.id == "transcode_h264")
            .unwrap();
        assert!(
            t.available && t.message.contains("downloaded"),
            "{}",
            t.message
        );
        // 总开关关着：一律不可用。
        let off = report_of(&both, false);
        let t = off
            .features
            .iter()
            .find(|f| f.id == "transcode_h264")
            .unwrap();
        assert!(!t.available && !off.transcode_enabled);
        assert!(tools_with(Some(weak), None).pick(can_transcode).is_none());
        assert!(Tools::default().pick(can_transcode).is_none());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// `packaging/ffmpeg-pins.json` 的结构：每个发布目标至多一条，哈希是 64 位十六进制，下载地址是 https。
    #[test]
    fn pins_file_is_well_formed() {
        let pins: serde_json::Value =
            serde_json::from_str(include_str!("../../packaging/ffmpeg-pins.json")).unwrap();
        assert_eq!(pins["schema"], 1);
        let shipped = [
            "aarch64-apple-darwin",
            "aarch64-unknown-linux-musl",
            "x86_64-unknown-linux-musl",
        ];
        let is_sha256 = |v: &serde_json::Value| {
            v.as_str()
                .is_some_and(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        };
        let mut seen = Vec::new();
        for e in pins["entries"].as_array().unwrap() {
            let target = e["target"].as_str().unwrap();
            assert!(shipped.contains(&target), "未知目标 {target}");
            assert!(!seen.contains(&target), "目标 {target} 重复");
            seen.push(target);
            assert!(e["url"].as_str().unwrap().starts_with("https://"));
            for m in e["mirrors"].as_array().unwrap() {
                assert!(m.as_str().unwrap().starts_with("https://"), "{target}");
            }
            assert!(
                is_sha256(&e["sha256"]) && is_sha256(&e["member_sha256"]),
                "{target}"
            );
            for key in [
                "version",
                "license",
                "min_os",
                "member",
                "format",
                "publisher",
            ] {
                assert!(
                    e[key].as_str().is_some_and(|s| !s.is_empty()),
                    "{target}.{key}"
                );
            }
            assert_eq!(e["verified"]["downloaded_and_hashed"], true, "{target}");
        }
        // 没有可信构建的目标必须写进 unpinned（并给原因），不能悄悄缺席。
        for t in shipped {
            let listed = seen.contains(&t)
                || pins["unpinned"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|u| u["target"] == t && u["reason"].as_str().is_some());
            assert!(listed, "目标 {t} 既没有条目也没有说明");
        }
    }

    #[test]
    fn report_without_ffmpeg_is_graceful() {
        let report = report_of(&Tools::default(), true);
        assert_eq!(report.ffmpeg.source, Source::None);
        assert!(report.ffmpeg.version.is_none());
        assert!(
            report
                .formats
                .iter()
                .all(|f| f.can_read != Some(true) && f.can_write != Some(true))
        );
        let ids: Vec<_> = report
            .features
            .iter()
            .map(|f| (f.id, f.available))
            .collect();
        assert_eq!(
            ids,
            [
                ("video_posters", false),
                ("audio_covers", true),
                ("transcode_h264", false)
            ]
        );
    }
}

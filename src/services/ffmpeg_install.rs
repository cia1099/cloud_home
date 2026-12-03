//! 安装完整版 ffmpeg（R-076d，批准 A-007）：所有者在设置里点一下，程序下载一份固定版本的静态构建。
//!
//! - ffmpeg 始终是子进程，不链接、不随程序打包；这份是用户**自己选择**装的，放在安装根目录下
//!   `ffmpeg/ffmpeg`（`versions/` 之外，更新不会冲掉它），不需要 root。
//! - 下载地址、哈希、版本、许可证都来自 `packaging/ffmpeg-pins.json`（编进程序，随程序一起签名发布）。
//!   依次尝试 `url` 与 `mirrors`，整包 sha256 对不上就换下一个；解出的那个文件再核对一次 `member_sha256`。
//! - 装完先自检（`-version`、一秒钟转码、能力探测），任何一步失败都把下载的文件删掉，不留半成品。
//! - 没有可信构建的发布目标没有安装按钮（`InstallInfo::available == false`）。

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, bail};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use utoipa::ToSchema;

use crate::services::ffmpeg_service::{self, Tools};
use crate::update::installer;

/// 钉住的构建清单（编进程序）。
const PINS: &str = include_str!("../../packaging/ffmpeg-pins.json");
/// 解出的 ffmpeg 可执行文件大小上限（静态构建约 200 MB），防止压缩炸弹。
const MAX_MEMBER_BYTES: u64 = 1024 * 1024 * 1024;
/// 每个下载地址的尝试次数，以及两次之间的等待（测试里不等）。
const ATTEMPTS: u32 = 2;
const RETRY_DELAY: Duration = if cfg!(test) {
    Duration::ZERO
} else {
    Duration::from_secs(3)
};
/// 自检里「一秒钟转码」的超时。
const SELF_TEST_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub enum ArchiveFormat {
    #[serde(rename = "zip")]
    Zip,
    #[serde(rename = "tar.xz")]
    TarXz,
}

/// 一个发布目标钉住的构建。
#[derive(Debug, Clone, Deserialize)]
pub struct Pin {
    pub version: String,
    pub license: String,
    pub publisher: String,
    pub url: String,
    /// 备用下载地址（同一个文件，哈希相同）；主地址失败时依次尝试。
    #[serde(default)]
    pub mirrors: Vec<String>,
    pub format: ArchiveFormat,
    pub size_bytes: u64,
    pub sha256: String,
    /// 压缩包里 ffmpeg 可执行文件的路径；只解这一个文件。
    pub member: String,
    pub member_sha256: String,
}

/// 这个发布目标钉住的构建；没有则 `None`（该目标没有安装按钮）。
pub fn pin_for(target: &str) -> Option<Pin> {
    let pins: serde_json::Value = serde_json::from_str(PINS).ok()?;
    pins["entries"]
        .as_array()?
        .iter()
        .find(|e| e["target"] == target)
        .and_then(|e| serde_json::from_value(e.clone()).ok())
}

/// 安装进度。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Idle,
    Downloading,
    /// 解包并核对文件哈希。
    Verifying,
    /// 自检。
    Testing,
    Failed,
}

/// 能力报告里的「安装」一栏。
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct InstallInfo {
    /// 这个发布目标有可信的固定构建，可以安装。没有则前端不显示安装按钮。
    pub available: bool,
    pub phase: Phase,
    /// 将要安装的版本；`available` 为 false 时为 null。
    pub version: Option<String>,
    /// 将要安装的构建的许可证说明。
    pub license: Option<String>,
    /// 构建的发布者（来源）。
    pub publisher: Option<String>,
    /// 下载大小（字节）。
    pub size_bytes: Option<u64>,
    /// 最近一次失败的原因（英文，可直接显示）；没有失败为 null。
    pub last_error: Option<String>,
    /// 一句大白话。
    pub message: String,
}

#[derive(Debug, PartialEq, Eq)]
pub enum InstallError {
    /// 这个发布目标没有固定构建。
    Unavailable,
    InProgress,
    /// 程序下载的那份已经装好了。
    AlreadyInstalled,
}

struct State {
    phase: Phase,
    last_error: Option<String>,
}

/// 安装器：持有进度，后台执行安装。便宜可克隆。
#[derive(Clone)]
pub struct Installer {
    pin: Option<Arc<Pin>>,
    update_root: PathBuf,
    http: reqwest::Client,
    tools: Tools,
    state: Arc<Mutex<State>>,
}

impl Installer {
    pub fn new(pin: Option<Pin>, update_root: PathBuf, tools: Tools) -> anyhow::Result<Self> {
        // 与更新器相同：进程里只装一次 ring，重复安装返回 Err，忽略即可。
        let _ = rustls::crypto::ring::default_provider().install_default();
        let http = reqwest::Client::builder()
            .user_agent(format!("cloud_home-ffmpeg/{}", crate::version::VERSION))
            .connect_timeout(Duration::from_secs(15))
            .build()
            .context("创建 HTTP 客户端失败")?;
        Ok(Self {
            pin: pin.map(Arc::new),
            update_root,
            http,
            tools,
            state: Arc::new(Mutex::new(State {
                phase: Phase::Idle,
                last_error: None,
            })),
        })
    }

    pub fn info(&self) -> InstallInfo {
        let st = self.state.lock().expect("安装状态锁");
        let message = match (&self.pin, st.phase) {
            (None, _) => "There is no trusted ffmpeg build for this computer, so it cannot be installed from here.".to_string(),
            (Some(_), Phase::Idle) if self.tools.has_downloaded() => {
                "The full ffmpeg is installed.".to_string()
            }
            (Some(_), Phase::Idle) => "A full ffmpeg can be installed. It is used only for videos the ffmpeg on this computer cannot handle.".to_string(),
            (Some(_), Phase::Downloading) => "Downloading ffmpeg…".to_string(),
            (Some(_), Phase::Verifying) => "Checking the download…".to_string(),
            (Some(_), Phase::Testing) => "Testing ffmpeg…".to_string(),
            (Some(_), Phase::Failed) => "The install failed and nothing was kept. You can try again.".to_string(),
        };
        InstallInfo {
            available: self.pin.is_some(),
            phase: st.phase,
            version: self.pin.as_ref().map(|p| p.version.clone()),
            license: self.pin.as_ref().map(|p| p.license.clone()),
            publisher: self.pin.as_ref().map(|p| p.publisher.clone()),
            size_bytes: self.pin.as_ref().map(|p| p.size_bytes),
            last_error: st.last_error.clone(),
            message,
        }
    }

    /// 受理一次安装并在后台执行；进度看 [`Installer::info`]。
    pub fn start(&self) -> Result<(), InstallError> {
        let pin = self.pin.clone().ok_or(InstallError::Unavailable)?;
        {
            let mut st = self.state.lock().expect("安装状态锁");
            if matches!(
                st.phase,
                Phase::Downloading | Phase::Verifying | Phase::Testing
            ) {
                return Err(InstallError::InProgress);
            }
            if self.tools.has_downloaded() {
                return Err(InstallError::AlreadyInstalled);
            }
            st.phase = Phase::Downloading;
            st.last_error = None;
        }
        let this = self.clone();
        tokio::spawn(async move {
            let result = this.run(&pin).await;
            let mut st = this.state.lock().expect("安装状态锁");
            match result {
                Ok(()) => {
                    st.phase = Phase::Idle;
                    crate::audit!(info, "admin.media.ffmpeg_install", "success", version = %pin.version, "{}", crate::log_text!(FfmpegInstalled));
                }
                Err(e) => {
                    st.phase = Phase::Failed;
                    st.last_error = Some(format!("{e:#}"));
                    crate::audit!(warn, "admin.media.ffmpeg_install", "failure", version = %pin.version, error = %format!("{e:#}"), "{}", crate::log_text!(FfmpegInstallFailed));
                }
            }
        });
        Ok(())
    }

    fn set_phase(&self, phase: Phase) {
        self.state.lock().expect("安装状态锁").phase = phase;
    }

    async fn run(&self, pin: &Pin) -> anyhow::Result<()> {
        let dir = self.update_root.join("ffmpeg");
        let work = dir.join(format!(".install-{}", uuid::Uuid::new_v4()));
        let result = self.fetch_and_test(pin, &dir, &work).await;
        let _ = tokio::fs::remove_dir_all(&work).await;
        result?;
        self.tools.reload_downloaded(&self.update_root).await;
        if !self.tools.has_downloaded() {
            let _ =
                tokio::fs::remove_file(ffmpeg_service::downloaded_path(&self.update_root)).await;
            bail!("the installed ffmpeg cannot be started");
        }
        Ok(())
    }

    /// 下载 → 解包核对 → 自检 → 放到最终位置。任何一步失败，调用方清掉工作目录。
    async fn fetch_and_test(&self, pin: &Pin, dir: &Path, work: &Path) -> anyhow::Result<()> {
        tokio::fs::create_dir_all(work).await?;
        let archive = work.join("archive");
        let mut errors = Vec::new();
        let mut downloaded = false;
        // 每个地址试 ATTEMPTS 次（个人搭的下载服务偶尔会断连），都失败才换下一个。
        'urls: for url in std::iter::once(&pin.url).chain(&pin.mirrors) {
            for attempt in 0..ATTEMPTS {
                if attempt > 0 {
                    tokio::time::sleep(RETRY_DELAY).await;
                }
                match installer::download(&self.http, url, &archive, pin.size_bytes, &pin.sha256)
                    .await
                {
                    Ok(()) => {
                        downloaded = true;
                        break 'urls;
                    }
                    Err(e) if attempt + 1 == ATTEMPTS => errors.push(format!("{url}: {e:#}")),
                    Err(_) => {}
                }
            }
        }
        if !downloaded {
            bail!("download failed ({})", errors.join("; "));
        }

        self.set_phase(Phase::Verifying);
        let binary = work.join("ffmpeg");
        extract_member(&archive, pin, &binary).await?;
        set_executable(&binary)?;

        self.set_phase(Phase::Testing);
        self_test(&binary, work).await?;

        let dest = dir.join("ffmpeg");
        tokio::fs::rename(&binary, &dest)
            .await
            .context("cannot move ffmpeg into place")?;
        Ok(())
    }
}

#[cfg(unix)]
fn set_executable(path: &Path) -> anyhow::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755))?;
    Ok(())
}

/// 只把压缩包里的 `pin.member` 解到 `dest`，并核对 `member_sha256`；其余条目一律忽略
/// （不信任归档里的路径，没有路径穿越面）。
async fn extract_member(archive: &Path, pin: &Pin, dest: &Path) -> anyhow::Result<()> {
    let hash = match pin.format {
        ArchiveFormat::TarXz => {
            let (archive, member, dest) = (archive.to_owned(), pin.member.clone(), dest.to_owned());
            tokio::task::spawn_blocking(move || extract_tar_xz(&archive, &member, &dest))
                .await
                .context("extract task failed")??
        }
        ArchiveFormat::Zip => extract_zip(archive, &pin.member, dest).await?,
    };
    if !hash.eq_ignore_ascii_case(&pin.member_sha256) {
        bail!("the extracted ffmpeg does not match the pinned sha256");
    }
    Ok(())
}

fn extract_tar_xz(archive: &Path, member: &str, dest: &Path) -> anyhow::Result<String> {
    let file = std::io::BufReader::new(std::fs::File::open(archive)?);
    let mut tar = tar::Archive::new(liblzma::read::XzDecoder::new(file));
    for entry in tar.entries()? {
        let mut entry = entry?;
        if !entry.header().entry_type().is_file() || entry.path()?.as_ref() != Path::new(member) {
            continue;
        }
        let mut out = std::fs::File::create(dest)?;
        return copy_hashed(
            &mut std::io::Read::take(&mut entry, MAX_MEMBER_BYTES + 1),
            &mut out,
        );
    }
    bail!("the archive does not contain {member}")
}

/// 复制并返回 sha256 十六进制；超过上限报错。
fn copy_hashed(
    src: &mut impl std::io::Read,
    dst: &mut impl std::io::Write,
) -> anyhow::Result<String> {
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 256 * 1024];
    let mut total: u64 = 0;
    loop {
        let n = src.read(&mut buf)?;
        if n == 0 {
            break;
        }
        total += n as u64;
        if total > MAX_MEMBER_BYTES {
            bail!("the extracted file is larger than {MAX_MEMBER_BYTES} bytes");
        }
        hasher.update(&buf[..n]);
        dst.write_all(&buf[..n])?;
    }
    Ok(hex::encode(hasher.finalize()))
}

async fn extract_zip(archive: &Path, member: &str, dest: &Path) -> anyhow::Result<String> {
    use async_zip::base::read::stream::ZipFileReader;
    use futures_lite::AsyncReadExt;

    // 流式读取：不依赖中央目录，也不把整个压缩包读进内存。
    let file = tokio::io::BufReader::new(tokio::fs::File::open(archive).await?);
    let mut zip = ZipFileReader::with_tokio(file);
    while let Some(mut entry) = zip.next_with_entry().await? {
        let wanted = entry
            .reader()
            .entry()
            .filename()
            .as_str()
            .is_ok_and(|n| n == member);
        if !wanted {
            zip = entry.skip().await?;
            continue;
        }
        let mut out = tokio::fs::File::create(dest).await?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 256 * 1024];
        let mut total: u64 = 0;
        loop {
            let n = entry.reader_mut().read(&mut buf).await?;
            if n == 0 {
                break;
            }
            total += n as u64;
            if total > MAX_MEMBER_BYTES {
                bail!("the extracted file is larger than {MAX_MEMBER_BYTES} bytes");
            }
            hasher.update(&buf[..n]);
            out.write_all(&buf[..n]).await?;
        }
        out.flush().await?;
        return Ok(hex::encode(hasher.finalize()));
    }
    bail!("the archive does not contain {member}")
}

/// 自检：`-version`、一秒钟转码、能力探测。通过才算装好。
async fn self_test(binary: &Path, work: &Path) -> anyhow::Result<()> {
    let found = ffmpeg_service::probe_binary(binary)
        .await
        .context("the downloaded ffmpeg does not run (-version failed)")?;
    let missing = ffmpeg_service::transcode_missing(&found.caps);
    if !missing.is_empty() {
        bail!("the downloaded ffmpeg is missing {}", missing.join(", "));
    }
    let h264 = ffmpeg_service::pick_encoder(&found.caps, ffmpeg_service::H264_ENCODERS)
        .context("no H.264 encoder")?;
    let aac = ffmpeg_service::pick_encoder(&found.caps, ffmpeg_service::AAC_ENCODERS)
        .context("no AAC encoder")?;
    let out = work.join("selftest.mp4");
    let child = Command::new(binary)
        .args(["-nostdin", "-hide_banner", "-loglevel", "error", "-y"])
        .args([
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=1:size=320x240:rate=25",
        ])
        .args(["-f", "lavfi", "-i", "sine=duration=1"])
        .args(["-t", "1", "-pix_fmt", "yuv420p", "-c:v", h264, "-c:a", aac])
        .args(["-f", "mp4"])
        .arg(&out)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .context("cannot start the one-second test conversion")?;
    let result = tokio::time::timeout(SELF_TEST_TIMEOUT, child.wait_with_output())
        .await
        .context("the one-second test conversion timed out")??;
    if !result.status.success() {
        bail!(
            "the one-second test conversion failed: {}",
            String::from_utf8_lossy(&result.stderr).trim()
        );
    }
    if tokio::fs::metadata(&out).await.map_or(0, |m| m.len()) == 0 {
        bail!("the one-second test conversion produced no output");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::ffmpeg_service::tests::temp_dir;
    use axum::Router;
    use axum::routing::get;
    use std::io::Write;

    /// 能通过自检的假 ffmpeg 脚本内容：认得 `-version` 与各列表，转码时在最后一个参数写出文件。
    pub fn fake_ffmpeg_body(full: bool) -> String {
        let dir = temp_dir();
        let path = ffmpeg_service::tests::fake_script(&dir, full);
        let body = std::fs::read_to_string(path).unwrap();
        std::fs::remove_dir_all(dir).unwrap();
        // 转码调用：最后一个参数是输出文件。
        body.replacen(
            "case \"$*\" in\n",
            "for a in \"$@\"; do last=\"$a\"; done\ncase \"$*\" in\n*testsrc*) printf 'fake-mp4' > \"$last\";;\n",
            1,
        )
    }

    fn sha(bytes: &[u8]) -> String {
        hex::encode(Sha256::digest(bytes))
    }

    fn tar_xz(member: &str, content: &[u8]) -> Vec<u8> {
        let mut tar_bytes = Vec::new();
        {
            let mut b = tar::Builder::new(&mut tar_bytes);
            let mut h = tar::Header::new_gnu();
            h.set_size(7);
            h.set_mode(0o644);
            h.set_cksum();
            b.append_data(&mut h, "pkg/LICENSE.txt", &b"license"[..])
                .unwrap();
            let mut h = tar::Header::new_gnu();
            h.set_size(content.len() as u64);
            h.set_mode(0o755);
            h.set_cksum();
            b.append_data(&mut h, member, content).unwrap();
            b.finish().unwrap();
        }
        let mut enc = liblzma::write::XzEncoder::new(Vec::new(), 1);
        enc.write_all(&tar_bytes).unwrap();
        enc.finish().unwrap()
    }

    async fn zip_of(member: &str, content: &[u8]) -> Vec<u8> {
        use async_zip::base::write::ZipFileWriter;
        use async_zip::{Compression, ZipEntryBuilder};
        let mut buf = Vec::new();
        let mut w = ZipFileWriter::with_tokio(&mut buf);
        w.write_entry_whole(
            ZipEntryBuilder::new(member.into(), Compression::Deflate),
            content,
        )
        .await
        .unwrap();
        w.close().await.unwrap();
        buf
    }

    /// 起一个本地下载服务：`/ok` 给 `body`，`/bad` 给 500。
    async fn serve(body: Vec<u8>) -> String {
        let app = Router::new()
            .route(
                "/ok",
                get(move || {
                    let body = body.clone();
                    async move { body }
                }),
            )
            .route(
                "/bad",
                get(|| async { axum::http::StatusCode::INTERNAL_SERVER_ERROR }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        format!("http://{addr}")
    }

    fn pin_for_archive(base: &str, archive: &[u8], member: &[u8], format: ArchiveFormat) -> Pin {
        Pin {
            version: "9.9".into(),
            license: "GPL".into(),
            publisher: "test".into(),
            url: format!("{base}/ok"),
            mirrors: vec![],
            format,
            size_bytes: archive.len() as u64,
            sha256: sha(archive),
            member: "pkg/bin/ffmpeg".into(),
            member_sha256: sha(member),
        }
    }

    async fn wait_idle(inst: &Installer) -> InstallInfo {
        for _ in 0..200 {
            let info = inst.info();
            if matches!(info.phase, Phase::Idle | Phase::Failed) {
                return info;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        panic!("install did not finish");
    }

    fn installer(pin: Option<Pin>, root: &Path) -> Installer {
        Installer::new(pin, root.to_owned(), Tools::default()).unwrap()
    }

    #[test]
    fn embedded_pins_resolve_per_target() {
        let pin = pin_for("aarch64-apple-darwin").unwrap();
        assert_eq!(pin.format, ArchiveFormat::Zip);
        assert!(pin.url.starts_with("https://"));
        let pin = pin_for("x86_64-unknown-linux-musl").unwrap();
        assert_eq!(pin.format, ArchiveFormat::TarXz);
        assert!(pin_for("riscv64-unknown-none").is_none());
    }

    #[tokio::test]
    async fn installs_from_tar_xz_and_zip_and_switches_tools() {
        for format in [ArchiveFormat::TarXz, ArchiveFormat::Zip] {
            let member = fake_ffmpeg_body(true);
            let archive = match format {
                ArchiveFormat::TarXz => tar_xz("pkg/bin/ffmpeg", member.as_bytes()),
                ArchiveFormat::Zip => zip_of("pkg/bin/ffmpeg", member.as_bytes()).await,
            };
            let base = serve(archive.clone()).await;
            let root = temp_dir();
            let inst = installer(
                Some(pin_for_archive(&base, &archive, member.as_bytes(), format)),
                &root,
            );
            assert!(inst.info().available);
            inst.start().unwrap();
            let info = wait_idle(&inst).await;
            assert_eq!(info.phase, Phase::Idle, "{:?}", info.last_error);
            assert!(inst.tools.has_downloaded());
            assert!(ffmpeg_service::downloaded_path(&root).is_file());
            // 没有残留工作目录。
            let leftovers: Vec<_> = std::fs::read_dir(root.join("ffmpeg")).unwrap().collect();
            assert_eq!(leftovers.len(), 1);
            // 已经装好：不能重复安装。
            assert_eq!(inst.start(), Err(InstallError::AlreadyInstalled));
            std::fs::remove_dir_all(&root).unwrap();
        }
    }

    #[tokio::test]
    async fn wrong_hash_or_failed_self_test_leaves_nothing() {
        let member = fake_ffmpeg_body(true);
        let archive = tar_xz("pkg/bin/ffmpeg", member.as_bytes());
        let base = serve(archive.clone()).await;

        // 整包哈希不对。
        let root = temp_dir();
        let mut pin = pin_for_archive(&base, &archive, member.as_bytes(), ArchiveFormat::TarXz);
        pin.sha256 = sha(b"something else");
        let inst = installer(Some(pin), &root);
        inst.start().unwrap();
        let info = wait_idle(&inst).await;
        assert_eq!(info.phase, Phase::Failed);
        assert!(info.last_error.unwrap().contains("download failed"));
        assert!(!ffmpeg_service::downloaded_path(&root).exists());

        // 解出的文件哈希不对。
        let mut pin = pin_for_archive(&base, &archive, member.as_bytes(), ArchiveFormat::TarXz);
        pin.member_sha256 = sha(b"nope");
        let inst = installer(Some(pin), &root);
        inst.start().unwrap();
        let info = wait_idle(&inst).await;
        assert!(info.last_error.unwrap().contains("pinned sha256"));

        // 自检不过（缺 H.264 / AAC 编码器）：不留文件，并报缺什么。
        let weak = fake_ffmpeg_body(false);
        let archive = tar_xz("pkg/bin/ffmpeg", weak.as_bytes());
        let base = serve(archive.clone()).await;
        let inst = installer(
            Some(pin_for_archive(
                &base,
                &archive,
                weak.as_bytes(),
                ArchiveFormat::TarXz,
            )),
            &root,
        );
        inst.start().unwrap();
        let info = wait_idle(&inst).await;
        assert_eq!(info.phase, Phase::Failed);
        assert!(info.last_error.unwrap().contains("H.264 encoder"));
        assert!(!ffmpeg_service::downloaded_path(&root).exists());
        assert!(!inst.tools.has_downloaded());
        let leftovers: Vec<_> = std::fs::read_dir(root.join("ffmpeg")).unwrap().collect();
        assert!(leftovers.is_empty(), "{leftovers:?}");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[tokio::test]
    async fn falls_back_to_a_mirror() {
        let member = fake_ffmpeg_body(true);
        let archive = zip_of("pkg/bin/ffmpeg", member.as_bytes()).await;
        let base = serve(archive.clone()).await;
        let root = temp_dir();
        let mut pin = pin_for_archive(&base, &archive, member.as_bytes(), ArchiveFormat::Zip);
        pin.mirrors = vec![pin.url.clone()];
        pin.url = format!("{base}/bad");
        let inst = installer(Some(pin), &root);
        inst.start().unwrap();
        assert_eq!(wait_idle(&inst).await.phase, Phase::Idle);
        assert!(inst.tools.has_downloaded());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[tokio::test]
    async fn no_pin_means_no_install() {
        let root = temp_dir();
        let inst = installer(None, &root);
        let info = inst.info();
        assert!(!info.available && info.version.is_none());
        assert_eq!(inst.start(), Err(InstallError::Unavailable));
        std::fs::remove_dir_all(&root).unwrap();
    }
}

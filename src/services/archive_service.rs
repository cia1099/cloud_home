//! 流式打包多个文件为归档（ZIP 或 tar.gz），用于批量下载与分享资料夹的「全部下载」。

use std::future::Future;
use std::io;
use std::pin::Pin;
use std::task::{Context, Poll, ready};
use std::time::Duration;

use async_zip::tokio::write::ZipFileWriter;
use async_zip::{Compression as ZipCompression, ZipEntryBuilder};
use axum::body::Bytes;
use flate2::Compression as GzCompression;
use flate2::write::GzEncoder;
use futures_lite::{Stream, StreamExt};
use tokio::io::AsyncWrite;
use tokio::sync::OwnedSemaphorePermit;
use tokio::time::Sleep;
use tokio_util::compat::TokioAsyncReadCompatExt;
use tokio_util::io::{ReaderStream, SyncIoBridge};

use crate::models::file::DownloadFormat;
use crate::services::file_service::DownloadEntry;

/// 全机同时进行的公开链接打包下载上限（公开链接不用登录，打包又占磁盘与 CPU）。
pub const MAX_PUBLIC_ARCHIVES: usize = 2;

/// 公开链接的打包下载这么久一个字节都写不出去（客户端不再读）就中止，让出名额。
const STALL_TIMEOUT: Duration = Duration::from_secs(60);

/// 在独立 task 里打包 `entries`，返回归档的字节流（经 `tokio::io::duplex`，不落盘、不整包进内存）。
///
/// 打包中途失败（磁盘上缺文件、I/O 错误、超时中止）时流以错误结束，响应体因此不完整，
/// 浏览器会报下载失败，而不是存下一个看似完整的坏归档。
///
/// `slot` 是公开链接占用的名额：随打包 task 结束（完成、失败、客户端断开）归还，
/// 并启用 [`STALL_TIMEOUT`]；已登录账户的下载传 `None`。
pub fn stream_archive(
    format: DownloadFormat,
    entries: Vec<DownloadEntry>,
    slot: Option<OwnedSemaphorePermit>,
) -> Pin<Box<dyn Stream<Item = io::Result<Bytes>> + Send>> {
    let (reader, writer) = tokio::io::duplex(64 * 1024);
    let task = tokio::spawn(async move {
        match slot {
            Some(_slot) => {
                let writer = StallGuard::new(writer, STALL_TIMEOUT);
                write_archive(format, writer, entries).await
            }
            None => write_archive(format, writer, entries).await,
        }
    });
    Box::pin(async_stream::stream! {
        let mut chunks = ReaderStream::new(reader);
        while let Some(chunk) = chunks.next().await {
            yield chunk;
        }
        if !matches!(task.await, Ok(true)) {
            yield Err(io::Error::other("归档打包失败"));
        }
    })
}

/// 依序打包写入 `writer`；失败记录日志并返回 `false`。
async fn write_archive<W>(format: DownloadFormat, writer: W, entries: Vec<DownloadEntry>) -> bool
where
    W: AsyncWrite + Unpin + Send + 'static,
{
    let result = match format {
        DownloadFormat::Zip => write_zip(writer, entries).await,
        DownloadFormat::TarGz => write_tar_gz(writer, entries).await,
    };
    if let Err(e) = &result {
        tracing::warn!(error = %e, "{}", crate::log_text!(ArchiveFailed));
    }
    result.is_ok()
}

/// 写端连续 `limit` 没有进展就报超时错误。
struct StallGuard<W> {
    inner: W,
    limit: Duration,
    /// 只在写端阻塞期间存在。
    stalled: Option<Pin<Box<Sleep>>>,
}

impl<W> StallGuard<W> {
    fn new(inner: W, limit: Duration) -> Self {
        Self {
            inner,
            limit,
            stalled: None,
        }
    }

    fn watch<T>(&mut self, cx: &mut Context<'_>, poll: Poll<io::Result<T>>) -> Poll<io::Result<T>> {
        if poll.is_ready() {
            self.stalled = None;
            return poll;
        }
        let limit = self.limit;
        let sleep = self
            .stalled
            .get_or_insert_with(|| Box::pin(tokio::time::sleep(limit)));
        ready!(sleep.as_mut().poll(cx));
        Poll::Ready(Err(io::ErrorKind::TimedOut.into()))
    }
}

impl<W: AsyncWrite + Unpin> AsyncWrite for StallGuard<W> {
    fn poll_write(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<io::Result<usize>> {
        let poll = Pin::new(&mut self.inner).poll_write(cx, buf);
        self.watch(cx, poll)
    }

    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        let poll = Pin::new(&mut self.inner).poll_flush(cx);
        self.watch(cx, poll)
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        let poll = Pin::new(&mut self.inner).poll_shutdown(cx);
        self.watch(cx, poll)
    }
}

async fn write_zip<W: AsyncWrite + Unpin>(
    writer: W,
    entries: Vec<DownloadEntry>,
) -> anyhow::Result<()> {
    let mut sizes = Vec::with_capacity(entries.len());
    for entry in &entries {
        let size = tokio::fs::metadata(&entry.physical_path).await?.len();
        sizes.push((size, entry.zip_path.len()));
    }
    let classic = fits_classic_zip(&sizes);
    let mut zip = ZipFileWriter::with_tokio(writer);
    if classic {
        zip = zip.force_no_zip64();
    }

    for entry in entries {
        // 经典格式下一律 `Stored`：`async_zip` 0.0.19 在 `force_no_zip64` 时把压缩前后的大小写反，
        // 只有两者相等时归档才是对的。
        let compression = if classic || is_precompressed(&entry.zip_path) {
            ZipCompression::Stored
        } else {
            ZipCompression::Deflate
        };
        // 显式设置 Unix 权限 0o644——不设置时默认落地为 0（extract 出来的文件不可读）。
        let builder = ZipEntryBuilder::new(entry.zip_path.clone().into(), compression)
            .unix_permissions(0o644);

        let file = tokio::fs::File::open(&entry.physical_path).await?;
        let mut entry_writer = zip.write_entry_stream(builder).await?;
        futures_lite::io::copy(file.compat(), &mut entry_writer).await?;
        entry_writer.close().await?;
    }

    zip.close().await?;
    Ok(())
}

/// 能否写成不带 zip64 的 ZIP（`files` 是各文件的 (字节数, 路径长度)）。
///
/// 能就不用 zip64：`async_zip` 流式写 zip64 条目时，数据描述符里只有 32 位占位值，
/// macOS 的解压引擎（`ditto`）读不了。超过经典格式的上限时只能用 zip64（`unzip`、`bsdtar` 能解）。
/// 经典格式不压缩（见 `write_zip`）：照片、音视频本来就压不小。
fn fits_classic_zip(files: &[(u64, usize)]) -> bool {
    // 每个条目的头部与目录开销按宽松的上界算。
    let worst: u64 = files
        .iter()
        .map(|&(size, name_len)| size + 4 * name_len as u64 + 256)
        .sum();
    files.len() < usize::from(u16::MAX) && worst < u64::from(u32::MAX)
}

/// tar.gz 打包：`tar`/`flate2` 均为同步 API，整体放入 `spawn_blocking`，
/// 通过 `SyncIoBridge` 把异步 `duplex` 一端桥接为同步 `Write`。
async fn write_tar_gz<W>(writer: W, entries: Vec<DownloadEntry>) -> anyhow::Result<()>
where
    W: AsyncWrite + Unpin + Send + 'static,
{
    // 必须在异步上下文中构造（内部捕获当前 runtime 句柄），再整体移入 spawn_blocking。
    let sync_writer = SyncIoBridge::new(writer);

    tokio::task::spawn_blocking(move || -> anyhow::Result<()> {
        // 最快一档：家里存的多是照片、音视频，本来就压不小，高压缩级别只是白占盒子的 CPU。
        let gz = GzEncoder::new(sync_writer, GzCompression::fast());
        let mut builder = tar::Builder::new(gz);

        for entry in &entries {
            let mut file = std::fs::File::open(&entry.physical_path)?;
            let metadata = file.metadata()?;

            let mut header = tar::Header::new_gnu();
            header.set_size(metadata.len());
            header.set_mode(0o644);
            let mtime = metadata
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            header.set_mtime(mtime);

            builder.append_data(&mut header, &entry.zip_path, &mut file)?;
        }

        // `into_inner()` 会自动补齐 tar 结尾块；随后 `finish()` 落地 gzip trailer。
        let gz = builder.into_inner()?;
        gz.finish()?;
        Ok(())
    })
    .await??;

    Ok(())
}

/// 已是压缩格式的常见扩展名，ZIP 打包时用 `Stored`（不再压缩）以节省 CPU。
fn is_precompressed(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    const EXTS: &[&str] = &[
        ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".mp4", ".mov", ".m4a", ".mp3", ".zip",
        ".rar", ".7z",
    ];
    EXTS.iter().any(|ext| lower.ends_with(ext))
}

#[cfg(test)]
mod tests {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    use super::*;

    #[test]
    fn zip64_only_when_the_classic_format_cannot_hold_it() {
        const GIB: u64 = 1 << 30;
        assert!(fits_classic_zip(&[(3 * GIB, 20), (900 << 20, 20)]));
        assert!(!fits_classic_zip(&[(5 * GIB, 20)]));
        assert!(!fits_classic_zip(&[(2 * GIB, 20), (2 * GIB, 20)]));
        assert!(!fits_classic_zip(&vec![(1, 8); 65_535]));
    }

    #[tokio::test]
    async fn tar_gz_holds_the_public_slot_until_the_packing_ends() {
        // 伪随机内容压不小，远大于通道缓冲：不读响应时打包一定停在半路。
        let file = std::env::temp_dir().join(format!("ch-arch-{}", uuid::Uuid::new_v4()));
        let noise: Vec<u8> = (0..4 << 20)
            .scan(0x9E37_79B9_u32, |x, _| {
                *x ^= *x << 13;
                *x ^= *x >> 17;
                *x ^= *x << 5;
                Some(*x as u8)
            })
            .collect();
        std::fs::write(&file, noise).unwrap();
        let slots = std::sync::Arc::new(tokio::sync::Semaphore::new(1));
        let entries = vec![DownloadEntry {
            zip_path: "noise.bin".into(),
            physical_path: file.clone(),
        }];
        let slot = slots.clone().try_acquire_owned().unwrap();
        let mut stream = stream_archive(DownloadFormat::TarGz, entries, Some(slot));
        assert!(stream.next().await.unwrap().is_ok());
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(slots.available_permits(), 0, "打包没结束，名额不能归还");
        drop(stream);
        tokio::time::timeout(Duration::from_secs(10), slots.acquire())
            .await
            .expect("客户端断开后名额没有归还")
            .unwrap()
            .forget();
        std::fs::remove_file(file).unwrap();
    }

    #[tokio::test]
    async fn stall_guard_aborts_only_when_the_reader_stops() {
        let limit = Duration::from_millis(200);
        let (mut reader, writer) = tokio::io::duplex(8);
        let mut guarded = StallGuard::new(writer, limit);
        // 读得慢但一直在读：总耗时超过 limit 也不中止。
        let slow = tokio::spawn(async move {
            let mut buf = [0u8; 8];
            for _ in 0..8 {
                tokio::time::sleep(Duration::from_millis(50)).await;
                reader.read_exact(&mut buf).await.unwrap();
            }
            reader
        });
        guarded.write_all(&[1; 64]).await.unwrap();
        let _reader = slow.await.unwrap();
        // 不再读：写满缓冲后超时。
        let err = guarded.write_all(&[2; 64]).await.unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::TimedOut);
    }
}

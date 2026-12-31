//! 上传中的物理文件：进程被杀或断电也不在盘上留下半截文件（B-020）。
//!
//! 文件直接写在它最终的位置，写第一个字节之前先在账户目录放一个空标记
//! `users/{user_id}/.uploading/{file_id}`，数据库条目提交后才删掉标记。启动时
//! [`sweep_leftovers`] 只看标记：没有对应条目的删掉文件，有条目的只删标记。没有标记的文件
//! （含旧版本留下的）一概不碰。
//!
//! 上传期间持有标记的独占文件锁：同一块盘上的另一个进程（例如误开的第二个服务）做清理时
//! 拿不到锁就跳过，不会删掉正在写的文件。有些文件系统（部分 FUSE、网络挂载等）不支持文件锁：
//! 上传照常进行，只是不加锁；清理在这种盘上拿不到锁，半截文件就和以前一样留着。

use std::fs::File;
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

use crate::db::Db;
use crate::drive::path_resolver;

/// 一次上传的物理文件。[`commit`](Self::commit) 之前被丢弃（解析 / 写盘 / 校验失败，或客户端
/// 中途断线让 handler future 被丢弃）就删掉已写入的内容；用同步 IO，取消时也会执行。
pub struct PendingUpload {
    data: PathBuf,
    marker: PathBuf,
    /// `Some` 即标记已建立。锁（文件系统支持时）加在这个句柄上，随它释放。
    marker_file: Option<File>,
}

impl PendingUpload {
    pub fn new(data_root: &Path, user_id: &str, file_id: &str) -> Self {
        Self {
            data: path_resolver::file_path(data_root, user_id, file_id),
            marker: path_resolver::upload_marker_path(data_root, user_id, file_id),
            marker_file: None,
        }
    }

    /// 文件内容要写到的位置。
    pub fn path(&self) -> &Path {
        &self.data
    }

    /// 建立并锁住标记，须在写入内容之前调用；重复调用无事发生。
    pub fn begin(&mut self) -> io::Result<()> {
        self.begin_with(File::lock)
    }

    /// `lock` 失败不算上传失败（见模块说明）。
    fn begin_with(&mut self, lock: fn(&File) -> io::Result<()>) -> io::Result<()> {
        if self.marker_file.is_some() {
            return Ok(());
        }
        if let Some(dir) = self.marker.parent() {
            std::fs::create_dir_all(dir)?;
        }
        loop {
            let file = File::create(&self.marker)?;
            let _ = lock(&file);
            // 建立与加锁之间可能被另一个进程的清理删掉，删掉了就重建。
            if self.marker.try_exists()? {
                self.marker_file = Some(file);
                return Ok(());
            }
        }
    }

    /// 条目已提交：文件从此归它所有，只删标记。
    pub fn commit(mut self) {
        if self.marker_file.take().is_some() {
            let _ = std::fs::remove_file(&self.marker);
        }
    }
}

impl Drop for PendingUpload {
    fn drop(&mut self) {
        // 删不掉（例如盘刚被拔出）就保留标记，下次启动再清。
        if self.marker_file.is_some() && remove_if_present(&self.data).is_ok() {
            let _ = std::fs::remove_file(&self.marker);
        }
    }
}

/// 删除文件；本来就不在也算成功。返回是否真的删掉了一个文件。
fn remove_if_present(path: &Path) -> io::Result<bool> {
    match std::fs::remove_file(path) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e),
    }
}

/// 清掉上次进程被杀 / 断电时传到一半的文件。任何一步不确定（锁被占、查库失败、删除失败）
/// 都原样保留，留给下一次启动；清理失败不阻止服务启动。
pub async fn sweep_leftovers(db: &Db, data_root: &Path) {
    let Ok(accounts) = std::fs::read_dir(data_root.join("users")) else {
        return;
    };
    for account in accounts.flatten() {
        let Ok(user_id) = account.file_name().into_string() else {
            continue;
        };
        let Ok(markers) = std::fs::read_dir(path_resolver::upload_marker_dir(data_root, &user_id))
        else {
            continue;
        };
        for marker in markers.flatten() {
            let Ok(file_id) = marker.file_name().into_string() else {
                continue;
            };
            // 只认我们自己建的名字（exFAT 盘上 macOS 还会放 `._…` 之类的附属文件）。
            if uuid::Uuid::parse_str(&file_id).is_err() {
                continue;
            }
            let Ok(lock) = File::open(marker.path()) else {
                continue;
            };
            if lock.try_lock().is_err() {
                continue;
            }
            let Ok(row) = sqlx::query_scalar::<_, i64>(
                "SELECT COUNT(*) FROM files WHERE id = ? AND owner_id = ?",
            )
            .bind(&file_id)
            .bind(&user_id)
            .fetch_one(db)
            .await
            else {
                continue;
            };
            if row == 0 {
                match remove_if_present(&path_resolver::file_path(data_root, &user_id, &file_id)) {
                    Ok(true) => crate::audit!(
                        info,
                        "file.upload_leftover_removed",
                        "success",
                        user_id = %user_id,
                        file_id = %file_id,
                        "{}", crate::log_text!(UploadLeftoverRemoved)
                    ),
                    Ok(false) => {}
                    Err(_) => continue,
                }
            }
            let _ = std::fs::remove_file(marker.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 只有 `files` 里清理要查的两列。
    async fn db_with(rows: &[(&str, &str)]) -> Db {
        let db = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::query("CREATE TABLE files (id TEXT, owner_id TEXT)")
            .execute(&db)
            .await
            .unwrap();
        for (id, owner) in rows {
            sqlx::query("INSERT INTO files VALUES (?, ?)")
                .bind(id)
                .bind(owner)
                .execute(&db)
                .await
                .unwrap();
        }
        db
    }

    fn root() -> PathBuf {
        std::env::temp_dir().join(format!("ch-upload-{}", uuid::Uuid::new_v4()))
    }

    fn id() -> String {
        uuid::Uuid::new_v4().to_string()
    }

    fn write_half(upload: &mut PendingUpload) {
        upload.begin().unwrap();
        std::fs::create_dir_all(upload.path().parent().unwrap()).unwrap();
        std::fs::write(upload.path(), b"half").unwrap();
    }

    /// 进程被杀：锁随进程释放，但没有任何析构执行，标记与文件都还在。
    fn kill(mut upload: PendingUpload) {
        upload.marker_file = None;
    }

    #[tokio::test]
    async fn sweep_removes_only_marked_files_without_a_row() {
        let root = root();
        let (half, done, old) = (id(), id(), id());
        let mut killed = PendingUpload::new(&root, "alice", &half);
        write_half(&mut killed);
        let half_path = killed.path().to_path_buf();
        kill(killed);
        // 条目已提交、标记还没来得及删就被杀。
        let mut finished = PendingUpload::new(&root, "alice", &done);
        write_half(&mut finished);
        let done_path = finished.path().to_path_buf();
        kill(finished);
        // 旧版本留下的文件：没有标记，没有条目。
        let old_path = path_resolver::file_path(&root, "alice", &old);
        std::fs::create_dir_all(old_path.parent().unwrap()).unwrap();
        std::fs::write(&old_path, b"unknown").unwrap();

        let db = db_with(&[(&done, "alice")]).await;
        sweep_leftovers(&db, &root).await;

        assert!(!half_path.exists());
        assert!(done_path.exists());
        assert!(old_path.exists());
        let markers = path_resolver::upload_marker_dir(&root, "alice");
        assert_eq!(std::fs::read_dir(markers).unwrap().count(), 0);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[tokio::test]
    async fn sweep_leaves_a_running_upload_alone() {
        let root = root();
        let mut running = PendingUpload::new(&root, "alice", &id());
        write_half(&mut running);
        let db = db_with(&[]).await;
        sweep_leftovers(&db, &root).await;
        assert!(running.path().exists());
        assert!(running.marker.exists());
        running.commit();
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[tokio::test]
    async fn sweep_keeps_everything_when_the_database_cannot_answer() {
        let root = root();
        let mut upload = PendingUpload::new(&root, "alice", &id());
        write_half(&mut upload);
        let (data, marker) = (upload.data.clone(), upload.marker.clone());
        kill(upload);
        let db = db_with(&[]).await;
        db.close().await;
        sweep_leftovers(&db, &root).await;
        assert!(data.exists() && marker.exists());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_drive_without_file_locks_still_takes_uploads() {
        let root = root();
        let no_locks = |_: &File| Err(io::Error::from(ErrorKind::Unsupported));
        let begin = || {
            let mut upload = PendingUpload::new(&root, "alice", &id());
            upload.begin_with(no_locks).unwrap();
            std::fs::create_dir_all(upload.path().parent().unwrap()).unwrap();
            std::fs::write(upload.path(), b"half").unwrap();
            assert!(upload.marker.exists());
            upload
        };

        let failed = begin();
        let (data, marker) = (failed.data.clone(), failed.marker.clone());
        drop(failed);
        assert!(!data.exists() && !marker.exists());

        let done = begin();
        let (data, marker) = (done.data.clone(), done.marker.clone());
        done.commit();
        assert!(data.exists() && !marker.exists());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn dropping_removes_the_file_and_committing_keeps_it() {
        let root = root();
        let mut dropped = PendingUpload::new(&root, "alice", &id());
        write_half(&mut dropped);
        let (data, marker) = (dropped.data.clone(), dropped.marker.clone());
        drop(dropped);
        assert!(!data.exists() && !marker.exists());

        let mut kept = PendingUpload::new(&root, "alice", &id());
        write_half(&mut kept);
        let (data, marker) = (kept.data.clone(), kept.marker.clone());
        kept.commit();
        assert!(data.exists() && !marker.exists());
        std::fs::remove_dir_all(&root).unwrap();
    }
}

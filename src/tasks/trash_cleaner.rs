//! 回收站定时清理任务：每 `interval_hours` 小时清理一次过期文件。

use std::time::Duration;

use crate::db::Db;
use crate::drive::DriveManager;
use crate::events::ChangeNotifier;
use crate::services::trash_service;

/// 启动清理循环（在 `main` 中 `tokio::spawn`）。
pub fn spawn(db: Db, drive_manager: DriveManager, interval_hours: u64, events: ChangeNotifier) {
    let interval = Duration::from_secs(interval_hours.max(1) * 3600);

    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(interval);
        loop {
            ticker.tick().await;

            let data_root = match drive_manager.require_data_root().await {
                Ok(root) => root,
                Err(_) => {
                    tracing::debug!("{}", crate::log_text!(TrashDriveDown));
                    continue;
                }
            };

            match trash_service::cleanup_expired(&db, &data_root).await {
                Ok(0) => {}
                Ok(n) => {
                    crate::audit!(
                        info,
                        "task.trash_cleanup",
                        "success",
                        count = n,
                        "{}",
                        crate::log_text!(TrashCleanupDone)
                    );
                    // 跨账户批量删除，范围未知，通知所有订阅者刷新。
                    events.notify_all();
                }
                Err(e) => tracing::warn!(error = %e, "{}", crate::log_text!(TrashCleanupFailed)),
            }
        }
    });
}

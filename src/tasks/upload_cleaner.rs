//! 拔盘时中断的上传：盘回来后删掉半截文件（B-026）。
//!
//! 按固定间隔查，不依赖挂载监控的事件：插回得比监控发现得快时没有任何事件。

use std::time::Duration;

use crate::db::Db;
use crate::drive::DriveManager;
use crate::services::upload_service;

const INTERVAL: Duration = Duration::from_secs(5);

/// 启动清理循环。
pub fn spawn(db: Db, drive_manager: DriveManager) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(INTERVAL);
        loop {
            ticker.tick().await;
            if let Ok(data_root) = drive_manager.require_data_root().await {
                upload_service::remove_abandoned(&db, &data_root).await;
            }
        }
    });
}

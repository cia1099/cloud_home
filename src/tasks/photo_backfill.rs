//! 照片元数据回填：启动后为尚未扫描的旧图片（本功能上线前上传的）补读一次尺寸与拍摄时间。
//! 只跑一轮：新上传的图片在上传时就已扫描。逐张串行处理，不抢占请求的 CPU。

use std::time::Duration;

use crate::db::Db;
use crate::drive::DriveManager;
use crate::services::photo_service;

const BATCH: i64 = 50;

/// 启动回填任务（在 `main` 中调用）。硬盘未挂载或出错时每 30 秒重试，跑完即退出。
pub fn spawn(db: Db, drive_manager: DriveManager) {
    tokio::spawn(async move {
        loop {
            if let Ok(root) = drive_manager.require_data_root().await {
                loop {
                    match photo_service::backfill_batch(&db, &root, BATCH).await {
                        Ok(0) => return,
                        Ok(_) => tokio::task::yield_now().await,
                        Err(e) => {
                            tracing::warn!(error = %e, "照片元数据回填出错");
                            break;
                        }
                    }
                }
            }
            tokio::time::sleep(Duration::from_secs(30)).await;
        }
    });
}

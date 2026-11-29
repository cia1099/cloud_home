//! 照片元数据回填：启动后为尚未扫描的旧图片（本功能上线前上传的）补读一次尺寸与拍摄时间。
//! 只跑一轮：新上传的图片在上传时就已扫描。逐张串行处理，不抢占请求的 CPU。

use std::time::Duration;

use crate::db::Db;
use crate::drive::DriveManager;
use crate::services::photo_service;

const BATCH: i64 = 50;
/// 扩展元数据（要哈希整个文件）每批更小，批间让出 CPU。
const EXTRA_BATCH: i64 = 5;
const EXTRA_PAUSE: Duration = Duration::from_millis(200);

/// 跑完两轮回填：先是尺寸与拍摄时间，再是机型、GPS、动图与内容哈希。全部做完返回 true，出错返回 false。
async fn run_pass(db: &Db, root: &std::path::Path) -> bool {
    loop {
        match photo_service::backfill_batch(db, root, BATCH).await {
            Ok(0) => break,
            Ok(_) => tokio::task::yield_now().await,
            Err(e) => {
                tracing::warn!(error = %e, "{}", crate::log_text!(PhotoBackfillFailed));
                return false;
            }
        }
    }
    loop {
        match photo_service::backfill_extra_batch(db, root, EXTRA_BATCH).await {
            Ok(0) => return true,
            Ok(_) => tokio::time::sleep(EXTRA_PAUSE).await,
            Err(e) => {
                tracing::warn!(error = %e, "{}", crate::log_text!(PhotoExtBackfillFailed));
                return false;
            }
        }
    }
}

/// 启动回填任务（在 `main` 中调用）。硬盘未挂载或出错时每 30 秒重试，跑完即退出。
pub fn spawn(db: Db, drive_manager: DriveManager) {
    tokio::spawn(async move {
        loop {
            if let Ok(root) = drive_manager.require_data_root().await
                && run_pass(&db, &root).await
            {
                return;
            }
            tokio::time::sleep(Duration::from_secs(30)).await;
        }
    });
}

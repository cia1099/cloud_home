use std::sync::Arc;

use crate::config::Config;
use crate::db::Db;
use crate::drive::DriveManager;
use crate::events::ChangeNotifier;
use crate::lifecycle::ActivityTracker;
use tokio_util::sync::CancellationToken;

/// 各 handler 共享的应用状态。
#[derive(Clone)]
pub struct AppState {
    pub db: Db,
    pub config: Arc<Config>,
    pub drive_manager: DriveManager,
    /// 当前数据盘在 drives 表中的行 id。
    pub drive_id: String,
    /// 存储变更广播通知器，供 SSE 端点订阅。
    pub events: ChangeNotifier,
    /// 在途传输计数（上传/下载/打包），供在线更新判断是否空闲。
    pub activity: ActivityTracker,
    /// 公开链接打包下载的名额（全机共享，见 `archive_service::MAX_PUBLIC_ARCHIVES`）。
    pub public_archives: Arc<tokio::sync::Semaphore>,
    /// 公开链接生成缩略图的闸门（全机共享）。
    pub public_thumbnails: Arc<crate::services::thumbnail_service::PublicGate>,
    /// 关停令牌：取消即触发优雅关停（SIGTERM、更新重启都走它），SSE 流也监听它。
    pub shutdown: CancellationToken,
    /// Google 登录（Firebase ID token 离线校验）；未配置时为 off。
    pub firebase: crate::auth::firebase::FirebaseAuth,
    /// 在线更新器。
    pub updater: crate::update::Updater,
    /// 媒体封面 / 标签 / 能力报告（ffmpeg 可选）。
    pub media: crate::services::media_service::MediaService,
    /// 聊天集成（所有配好密钥的应用同时运行；一个都没配时为空操作）。
    pub chat: crate::chat::ChatService,
}

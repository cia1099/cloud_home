//! 日志消息目录：每条日志的人类可读 `message` 都在这里，一个稳定 id 对应英文与简体中文两份文本，
//! 由 `LOG_LANGUAGE`（`en` 默认 | `zh-CN`）选择。
//!
//! 只有 `message` 随语言变化；`event`、`target`、`level`、`result` 与其余结构化字段
//! 恒为英文且两种语言完全一致，查询与看板不受影响。
//!
//! 调用点写 `tracing::warn!(error = %e, "{}", log_text!(ChatReplyFailed))`；
//! 新增日志先在下面的 `catalog!` 里加一行（id、英文、中文），不要在调用点直接写自然语言文本——
//! 本模块的测试会扫描全部日志宏，发现中文字面量即失败。

use std::sync::atomic::{AtomicBool, Ordering};

use crate::config::LogLanguage;

/// 进程级日志语言：启动时由 `logging::init` 设置一次，之后只读。
static ZH_CN: AtomicBool = AtomicBool::new(false);

pub fn set_language(lang: LogLanguage) {
    ZH_CN.store(lang == LogLanguage::ZhCn, Ordering::Relaxed);
}

/// 当前语言下的消息文本。
pub fn text(msg: Msg) -> &'static str {
    if ZH_CN.load(Ordering::Relaxed) {
        msg.zh()
    } else {
        msg.en()
    }
}

/// 日志宏里取消息文本：`"{}", log_text!(Variant)`。
#[macro_export]
macro_rules! log_text {
    ($variant:ident) => {
        $crate::logmsg::text($crate::logmsg::Msg::$variant)
    };
}

macro_rules! catalog {
    ($($variant:ident, $id:literal, $en:literal, $zh:literal;)*) => {
        /// 日志消息 id（枚举保证调用点引用的 id 一定存在且两种语言齐全）。
        #[derive(Clone, Copy)]
        pub enum Msg {
            $($variant),*
        }

        impl Msg {
            fn en(self) -> &'static str {
                match self { $(Self::$variant => $en),* }
            }

            fn zh(self) -> &'static str {
                match self { $(Self::$variant => $zh),* }
            }

            /// 稳定的点分 id，仅测试用于校验唯一性与格式。
            #[cfg(test)]
            fn id(self) -> &'static str {
                match self { $(Self::$variant => $id),* }
            }

            #[cfg(test)]
            const ALL: &'static [Msg] = &[$(Self::$variant),*];
        }
    };
}

catalog! {
    // 认证与令牌
    AuthSessionEnded, "auth.session.ended", "Session was signed out, expired, or its account is deactivated", "会话已登出、已过期，或对应账户已停用";
    UploadLeftoverRemoved, "upload.leftover.removed", "Removed the half-written file of an upload that was cut off", "已删除上次没传完的半截文件";
    AuthAccountChanged, "auth.account.changed", "Request was sent for another account than the signed-in one", "请求所指的账户与当前登录的账户不一致";
    AuthTokenMissing, "auth.token.missing", "Authentication token missing", "缺少认证令牌";
    AuthTokenInvalid, "auth.token.invalid", "Token verification failed", "令牌验证失败";

    // 聊天
    ChatConfirmWrong, "chat.confirm.wrong", "Chat: wrong confirmation code, pending operation cancelled", "聊天：确认码错误，待确认操作已取消";
    ChatAdminListFailed, "chat.alert.admin_list_failed", "Chat alert: failed to read the admin list, using the cache", "聊天告警：读取管理员名单失败，改用缓存";
    ChatInstallTokenFailed, "chat.alert.install_token_failed", "Chat alert: failed to issue the install button token", "聊天告警：签发安装按钮令牌失败";
    ChatAlertSendFailed, "chat.alert.send_failed", "Chat alert: send failed", "聊天告警：发送失败";
    ChatInstallClicked, "chat.update.install_clicked", "Update install clicked in chat", "聊天里点击安装更新";
    ChatUpdateFailed, "chat.dispatch.update_failed", "Chat: failed to handle an update", "聊天：处理更新出错";
    ChatCommandAuthorized, "chat.command.authorized", "Chat command (authorized)", "聊天指令（已授权）";
    ChatSenderUnauthorized, "chat.command.unauthorized", "Chat: unauthorized sender ignored", "聊天：未授权发送者被忽略";
    ChatReplyFailed, "chat.reply.failed", "Chat: reply failed", "聊天：回复失败";
    ChatButtonTokenInvalid, "chat.button.token_invalid", "Chat: button token invalid (used, expired or not for this admin)", "聊天：按钮令牌无效（已用 / 过期 / 不属于该管理员）";
    ChatPollFailed, "chat.poll.failed", "Chat: could not reach the chat provider", "聊天：连不上聊天服务";
    ChatTemporaryFailure, "chat.health.temporary", "Chat provider unreachable, retrying with backoff", "聊天服务暂时不可用，按退避间隔重试";
    ChatStillFailing, "chat.health.still_failing", "Chat provider still failing", "聊天服务仍然不可用";
    ChatRecovered, "chat.health.recovered", "Chat provider recovered", "聊天服务已恢复";
    ChatCredentialsRejected, "chat.health.credentials_rejected", "Chat provider rejected the bot credentials: polling and delivery paused, re-checking every 15 minutes", "聊天服务拒绝了机器人凭据：已暂停轮询与发送，每 15 分钟重新核对";
    ChatCredentialsRecovered, "chat.health.credentials_recovered", "Chat bot credentials accepted again, resuming", "聊天机器人凭据重新通过，已恢复";
    ChatRecipientUnreachable, "chat.recipient.unreachable", "Chat recipient unreachable: no longer sending to them until they message the bot again", "聊天收件人不可达：不再向其发送，直到对方再次给机器人发消息";
    ChatRecipientReachable, "chat.recipient.reachable", "Chat recipient messaged the bot again: reachable", "聊天收件人再次给机器人发了消息：已恢复可达";
    ChatEnqueueFailed, "chat.outbox.enqueue_failed", "Chat: failed to queue the new-application notification", "聊天：新申请通知入队失败";
    ChatOutboxFailed, "chat.outbox.error", "Chat: delivery queue error", "聊天：投递队列出错";
    ChatDeliveryGaveUp, "chat.outbox.gave_up", "Chat message still undelivered after repeated retries, giving up", "聊天消息多次重试后仍未送达，已放弃";
    ChatDeliveryRetry, "chat.outbox.retry", "Chat: delivery failed, retrying later", "聊天：投递失败，稍后重试";
    ChatReminderFailed, "chat.outbox.reminder_failed", "Chat: daily reminder failed", "聊天：每日提醒出错";
    ChatReadSentFailed, "chat.outbox.read_sent_failed", "Chat: failed to read sent notifications", "聊天：读取已发通知失败";
    ChatEditFailed, "chat.outbox.edit_failed", "Chat: failed to edit the original message", "聊天：编辑原消息失败";
    ChatPairCodeIssued, "chat.pair.code_issued", "Chat pairing code issued", "已签发聊天配对码";
    ChatPaired, "chat.pair.paired", "Admin paired", "管理员已配对";
    ChatUnpaired, "chat.pair.unpaired", "Admin unpaired", "管理员已取消配对";
    ChatLinkCodeIssued, "chat.link.code_issued", "Member chat link code issued", "已签发成员聊天绑定码";
    ChatLinked, "chat.link.linked", "Member chat linked", "成员聊天已绑定";
    ChatLinkRefused, "chat.link.refused", "Member chat link refused", "成员聊天绑定被拒绝";
    ChatLinkRemoved, "chat.link.removed", "Member chat unlinked", "成员聊天已解除绑定";
    ChatLinkRemovedByAdmin, "chat.link.removed_by_admin", "Member chat unlinked by an administrator", "管理员已解除成员的聊天绑定";
    ChatLinkFriendAdded, "chat.link.friend_added", "Chat friend added while a member link code was waiting", "成员绑定码等待期间有人加了好友";
    ChatQuotaReadFailed, "chat.quota.read_failed", "Chat: could not read the monthly message quota", "聊天：读取每月消息额度失败";
    ChatQuotaWarned, "chat.quota.warned", "Chat: monthly message quota heads-up sent to members and unlinked administrators", "聊天：已向成员与未绑定成员的管理员发送每月消息额度提醒";
    ChatQuotaPaused, "chat.quota.paused", "Chat: optional message skipped to keep the monthly quota reserve", "聊天：为保留每月额度，已跳过一条非必需消息";
    ChatCheckNow, "chat.check.now", "Chat: administrator asked to check the chat provider now", "聊天：管理员要求立即核对聊天服务";

    SessionAlert, "session.alert", "New-device sign-in alert", "新设备登录提醒";
    SessionAlertFailed, "session.alert_failed", "New-device sign-in alert failed in the background", "新设备登录提醒在后台发送失败";
    SessionApproval, "session.approval", "New-device sign-in approval", "新设备登录审批";
    MethodNotice, "method.notice", "Sign-in method change notice or request in the chat", "登录方式变更的聊天通知 / 请求";
    MethodNoticeFailed, "method.notice_failed", "Sign-in method notice failed in the background", "登录方式通知在后台发送失败";
    MethodUnlinked, "method.unlinked", "Sign-in method unlinked", "已解除登录方式";
    MethodReauth, "auth.reauth", "Re-authentication for a sensitive action", "为敏感操作重新验证身份";
    SessionSettingChanged, "session.setting", "Device approval setting changed", "「新设备需批准」设置已修改";
    SessionSignedOut, "session.signed_out", "Session signed out", "会话已登出";

    ResetRequested, "auth.reset.requested", "Password reset requested", "已收到找回密码申请";
    ResetRequestFailed, "auth.reset.request_failed", "Password reset request failed in the background", "找回密码申请在后台处理失败";
    ResetLinkIssued, "auth.reset.link_issued", "Password reset link issued", "已签发密码重置链接";
    ResetLinkInvalid, "auth.reset.link_invalid", "Password reset link refused (expired, used or unknown)", "密码重置链接被拒绝（过期、已用或不存在）";
    ResetDone, "auth.reset.done", "Password reset completed", "密码已重置";

    // 错误响应（error.rs）
    ErrInternal, "error.internal", "Internal error", "内部错误";
    ErrDriveUnavailable, "error.drive_unavailable", "External drive unavailable", "外接硬盘不可用";
    ErrConflict, "error.conflict", "Request conflict or expired", "请求冲突/已过期";
    ErrRejected, "error.rejected", "Request rejected", "请求被拒绝";

    // 运维端点
    AdminRemoteCaller, "admin.auth.remote_caller", "Admin endpoint refused a non-local caller", "管理端点拒绝非本地调用";
    AdminPasswordMissing, "admin.auth.password_missing", "Admin endpoint called without the password", "管理端点缺少口令";
    AdminPasswordWrong, "admin.auth.password_wrong", "Admin endpoint password incorrect", "管理端点口令错误";
    UpdateManualCheck, "update.manual_check", "A member checked for updates manually", "成员手动检查更新";
    UpdateManualCheckFailed, "update.manual_check_failed", "A member's manual update check failed", "成员手动检查更新失败";
    UpdateInstallRequested, "update.install_requested", "A member triggered an update install", "成员触发安装更新";
    UpdateSettingsChanged, "update.settings_changed", "Operator changed the update settings", "运维修改更新设置";
    AdminUserDeleted, "admin.user.deleted", "Operator deleted an account", "运维删除账户";
    AdminUserRestored, "admin.user.restored", "Operator restored an account", "运维还原账户";
    AdminTrashPurged, "admin.trash.purged", "Operator emptied an account's trash", "运维清空账户回收站";

    // 相册
    AlbumCreated, "album.created", "Album created", "创建相册";
    AlbumUpdated, "album.updated", "Album updated", "更新相册";
    AlbumDeleted, "album.deleted", "Album deleted (photos kept)", "删除相册（照片保留）";
    AlbumPhotosAdded, "album.photos_added", "Photos added to album", "照片加入相册";
    AlbumPhotosRemoved, "album.photos_removed", "Photos removed from album", "照片移出相册";
    AlbumReordered, "album.reordered", "Album reordered", "相册重排";
    AlbumCoverSet, "album.cover_set", "Album cover set", "设置相册封面";
    PhotoMarkChanged, "photo.mark_changed", "Photo mark changed", "照片标记变更";
    FolderPhotosVisibility, "folder.photos_visibility", "Folder visibility in Photos changed", "资料夹在照片中的可见性变更";
    PhotosSettingsChanged, "photos.settings_changed", "Photos upload setting changed", "Photos 上传设置变更";

    // 登录注册
    RegisterDuplicate, "user.register.duplicate", "Registration failed: email or phone already in use", "注册失败：邮箱或手机号已被使用";
    RegisterSucceeded, "user.register.succeeded", "Registration succeeded", "注册成功";
    LoginUnknownUser, "auth.login.unknown_user", "Login failed: user does not exist", "登录失败：用户不存在";
    LoginNoPassword, "auth.login.no_password", "Login failed: account has no password (third-party sign-in only)", "登录失败：该账户未设置密码（仅限第三方登录）";
    LoginBadPassword, "auth.login.bad_password", "Login failed: wrong password", "登录失败：密码错误";
    LoginNotApproved, "auth.login.not_approved", "Login failed: account not approved", "登录失败：账户未获批准";
    LoginSucceeded, "auth.login.succeeded", "Login succeeded", "登录成功";
    Logout, "auth.logout", "Logged out", "登出";

    // 文件
    PhotoMetaFailed, "photo.meta.read_failed", "Failed to read photo metadata, left for backfill", "读取照片元数据失败，留待回填";
    PhotoExtMetaFailed, "photo.meta.ext_read_failed", "Failed to read extended photo metadata, left for backfill", "读取照片扩展元数据失败，留待回填";
    FileUploaded, "file.uploaded", "File uploaded", "上传文件";
    FileContentSaved, "file.content_saved", "File content replaced", "覆盖保存文件内容";
    FileDownloaded, "file.downloaded", "File downloaded", "下载文件";
    FileViewed, "file.viewed", "File previewed or played", "预览/播放文件";
    FileRenamed, "file.renamed", "File renamed", "重命名文件";
    FileMoved, "file.moved", "File moved", "移动文件";
    FileTrashed, "file.trashed", "File moved to trash", "移入回收站";
    FilesBatchTrashed, "file.batch_trashed", "Files moved to trash in a batch", "批量移入回收站";
    ArchiveStarted, "file.archive_started", "Batch archive download", "批量打包下载";
    FolderCreated, "folder.created", "Folder created", "创建资料夹";
    FolderColorChanged, "folder.color_changed", "Folder color changed", "资料夹颜色变更";

    // 个人资料
    ProfileUpdated, "user.profile.updated", "Display name changed", "修改显示名";
    PasswordChanged, "user.password.changed", "Password changed", "修改密码";
    IdentifierChanged, "user.identifier.changed", "Sign-in identifier changed", "修改登录标识";
    IdentifierRemoved, "user.identifier.removed", "Sign-in identifier removed", "删除登录标识";
    IdentifierVerified, "user.identifier.verified", "Identifier verified", "标识验证通过";
    ReauthBadPassword, "user.reauth.bad_password", "Profile change: current password wrong", "个人资料变更：当前密码错误";
    GoogleProofRefused, "user.reauth.google_refused", "Google sign-in not accepted as proof", "Google 登录证明未通过";

    // 第三方登录
    OauthExchangeFailed, "auth.oauth.exchange_failed", "Third-party sign-in failed: the ID token could not be verified", "第三方登录失败：ID token 校验未通过";
    FirebaseKeysRefreshFailed, "auth.firebase.keys_refresh_failed", "Could not refresh Google's signing keys; Google sign-in may be unavailable until it works", "刷新 Google 签名公钥失败；恢复前 Google 登录可能不可用";
    OauthLoginSucceeded, "auth.oauth.login_succeeded", "Third-party sign-in succeeded", "第三方登录成功";
    OauthLinked, "auth.oauth.linked", "Third-party account linked", "已绑定第三方账号";
    OauthLinkPasswordRequired, "auth.oauth.link_password_required", "Third-party email matches an unverified local account: password confirmation required to link", "第三方邮箱对应一个未验证的本地账户：需密码确认才能并入";
    OauthLinkBadPassword, "auth.oauth.link_bad_password", "Link by password refused: wrong password", "密码确认并入被拒：密码错误";
    OauthLinkProofInvalid, "auth.oauth.link_proof_invalid", "Link by password refused: proof invalid, expired, used or out of attempts", "密码确认并入被拒：凭证无效、过期、已用或次数用完";
    OauthInactive, "auth.oauth.inactive", "Third-party sign-in failed: account not enabled", "第三方登录失败：账户未启用";
    OauthEmailTaken, "auth.oauth.email_taken", "Third-party email belongs to another account, skipping email sync", "第三方邮箱已属于另一个账户，跳过邮箱同步";

    // 分享
    PublicShareViewed, "public.share.viewed", "Share info viewed", "查看分享信息";
    PublicShareDownloaded, "public.share.downloaded", "Shared file downloaded", "下载分享文件";
    ShareCreated, "share.created", "Share created", "创建分享";
    ShareRecipientsUpdated, "share.recipients_updated", "Share recipients changed", "修改分享收件人";
    ShareRevoked, "share.revoked", "Share revoked", "撤销分享";
    ShareReceivedViewed, "share.received.viewed", "Recipient viewed shared content", "收件人查看分享内容";
    ShareReceivedDownloaded, "share.received.downloaded", "Recipient downloaded shared file", "收件人下载分享文件";

    // 回收站
    TrashRestored, "trash.restored", "File restored", "恢复文件";
    TrashDeleted, "trash.deleted", "File permanently deleted", "永久删除文件";
    TrashEmptied, "trash.emptied", "Trash emptied", "清空回收站";
    TrashCleanupExpiredFailed, "trash.cleanup.expired_failed", "Failed to purge an expired file, skipping", "清理过期文件失败，跳过";
    TrashRemovePhysicalFailed, "trash.cleanup.remove_failed", "Failed to delete the physical file", "删除物理文件失败";
    TrashDriveDown, "trash.cleanup.drive_down", "Drive unavailable, skipping this trash cleanup round", "硬盘不可用，跳过本轮回收站清理";
    TrashCleanupDone, "trash.cleanup.done", "Scheduled trash cleanup finished", "回收站定时清理完成";
    TrashCleanupFailed, "trash.cleanup.failed", "Scheduled trash cleanup failed", "回收站定时清理出错";

    // 进程生命周期
    ShutdownCtrlC, "lifecycle.shutdown.ctrl_c", "Ctrl-C received, shutting down gracefully", "收到 Ctrl-C，开始优雅关停";
    ShutdownSigterm, "lifecycle.shutdown.sigterm", "SIGTERM received, shutting down gracefully", "收到 SIGTERM，开始优雅关停";
    ShutdownInternal, "lifecycle.shutdown.internal", "Internal shutdown request (update/restart), shutting down gracefully", "收到内部关停请求（更新/重启），开始优雅关停";
    ProcessPanic, "process.panic", "Process panic", "进程 panic";
    RequestDone, "http.request_done", "Request completed", "请求完成";
    DriveInUse, "main.drive_in_use", "Using data drive", "使用数据盘";
    ServerStarted, "main.started", "Cloud Home backend started", "Cloud Home 后端已启动";
    ShutdownTimeout, "main.shutdown_timeout", "Graceful shutdown timed out, forcing exit", "优雅关停超时，强制退出";
    ServerStopped, "main.stopped", "Cloud Home backend stopped", "Cloud Home 后端已停止";
    DriveFallbackEnv, "main.drive_fallback_env", "No external drive detected, using DEV_DRIVE_PATH", "未侦测到外接硬盘，使用 DEV_DRIVE_PATH";
    DriveFallbackDev, "main.drive_fallback_dev", "No external drive detected, falling back to ./dev_drive (development only)", "未侦测到外接硬盘，使用 ./dev_drive 兜底（仅供开发）";
    DriveUnusable, "main.drive_unusable", "A drive is visible but the service user cannot use it (needs read, write and access); see the wiki Installation page, section 'Prepare the external drive': https://github.com/cia1099/cloud_home/wiki/Installation", "看得到硬盘但服务用户无法使用（需要可读、可写、可进入）；见 wiki Installation 页的 'Prepare the external drive' 一节：https://github.com/cia1099/cloud_home/wiki/Installation";
    DriveWaiting, "main.drive_waiting", "No usable external drive yet: waiting for one (installed appliance never falls back to ./dev_drive); API requests answer 503 DRIVE_UNAVAILABLE meanwhile", "还没有可用的外接硬盘：等待中（已安装的一体机绝不回退到 ./dev_drive）；期间 API 请求返回 503 DRIVE_UNAVAILABLE";

    // 账户审批
    AccountApproved, "user.approval.approved", "Account approval: approved", "账户审批：approved";
    AccountRejected, "user.approval.rejected", "Account approval: rejected", "账户审批：rejected";
    PendingExpired, "user.approval.expired", "Pending application expired, rejected automatically", "待批准申请超期，自动拒绝";
    PendingExpireFailed, "user.approval.expire_failed", "Failed to expire pending applications", "待批准申请过期处理出错";
    RegisterPendingMax, "user.register.pending_max", "Registration refused: too many pending accounts", "注册被拒：待批准账户已达上限";
    RegisterRateLimited, "user.register.rate_limited", "Registration refused: too many registrations from the same source", "注册被拒：同一来源注册过于频繁";
    RegisterReapply, "user.register.reapply", "Rejected applicant re-applied, account set back to pending", "被拒绝的申请人重新提交申请，账户改回待批准";
    RestoreItemFailed, "user.restore.item_failed", "Failed to restore an account item, skipping", "还原账户项目失败，跳过";
    ArchiveFailed, "archive.failed", "Archive packing failed", "归档打包失败";

    // 验证码
    OtpNoActiveCode, "otp.no_active_code", "Verification code missing or expired", "验证码不存在或已过期";
    OtpTooManyAttempts, "otp.too_many_attempts", "Too many verification code attempts", "验证码尝试次数过多";
    OtpBadCode, "otp.bad_code", "Verification code wrong", "验证码错误";
    OtpIssued, "otp.issued", "Verification code issued (development: logged only, not actually sent)", "验证码已签发（开发期：仅写入日志，未真实发送）";

    // 硬盘与后台任务
    DriveWatchRootFailed, "drive.watch_root_failed", "Failed to watch the mount root", "watch 挂载根目录失败";
    DriveWatcherFailed, "drive.watcher_failed", "Could not create the drive watcher, polling only", "无法创建硬盘监控 watcher，改用纯轮询";
    DriveAttached, "drive.attached", "Data drive mounted again", "数据盘重新挂载";
    DriveDetached, "drive.detached", "Data drive unmounted, writes will return 503", "数据盘已卸载，写操作将返回 503";
    PhotoBackfillFailed, "photo.backfill.failed", "Photo metadata backfill failed", "照片元数据回填出错";
    PhotoExtBackfillFailed, "photo.backfill.ext_failed", "Extended photo metadata backfill failed", "照片扩展元数据回填出错";

    // 在线更新
    UpdateTrial, "update.trial", "New version on trial, waiting to stabilise before committing", "新版本试运行中，等待稳定后提交";
    UpdateRollbackStarted, "update.rollback.started", "New version failed to start stably several times, rolling back", "新版本多次启动未能稳定，回滚";
    UpdateRollbackDone, "update.rollback.done", "Rolled back, exiting so the supervisor starts the old version", "已回滚，退出以便守护进程拉起旧版本";
    UpdateRollbackFailed, "update.rollback.failed", "Rollback failed, trying to start the current version anyway", "回滚失败，继续尝试启动当前版本";
    UpdateCommitted, "update.committed", "Update committed", "更新已提交";
    UpdateCommitFailed, "update.commit_failed", "Failed to commit the update state", "提交更新状态失败";
    UpdateAvailable, "update.available", "Update available", "有可用更新";
    UpdateUpToDate, "update.up_to_date", "Already up to date", "已是最新版本";
    UpdateCheckFailed, "update.check_failed", "Update check failed", "检查更新失败";
    UpdateAutoInstallFailed, "update.auto_install_failed", "Automatic update install failed", "自动安装更新失败";
    UpdateSkippedRolledBack, "update.skipped_rolled_back", "This version was rolled back before, skipping", "该版本曾回滚，跳过";
    UpdateNewVersionFound, "update.new_version_found", "New version found", "发现新版本";
    UpdateBackgroundInstallSkipped, "update.background_install_skipped", "Background install did not run or failed", "后台安装未执行或失败";
    UpdateInstallStarted, "update.install.started", "Update install started", "开始安装更新";
    UpdateInstallReady, "update.install.ready", "Update in place, restarting", "更新已就位，重启中";
    UpdateInstallFailed, "update.install.failed", "Update install failed", "安装更新失败";
    UpdateDisabled, "update.disabled", "Online update disabled (not running from an install directory)", "在线更新未启用（非安装目录运行）";
    UpdateSettingsUnparsable, "update.settings_unparsable", "update/settings.json cannot be parsed, using the .env defaults", "update/settings.json 无法解析，改用 .env 默认值";
    RegistrationModeEffective, "config.registration_mode", "Registration mode in effect", "当前生效的注册模式";
    RegistrationModeChanged, "admin.registration_mode_changed", "The owner changed the registration mode", "所有者修改了注册模式";
    FfmpegFound, "media.ffmpeg.found", "ffmpeg found, video posters available", "已找到 ffmpeg，视频封面可用";
    FfmpegMissing, "media.ffmpeg.missing", "ffmpeg not found, video posters and transcoding are off (everything else works)", "未找到 ffmpeg，视频封面与转码关闭（其余功能不受影响）";
    FfmpegSpawnFailed, "media.ffmpeg.spawn_failed", "Could not start ffmpeg", "启动 ffmpeg 失败";
    FfmpegWaitFailed, "media.ffmpeg.wait_failed", "Waiting for ffmpeg failed", "等待 ffmpeg 失败";
    FfmpegTimeout, "media.ffmpeg.timeout", "ffmpeg timed out and was stopped", "ffmpeg 超时，已终止";
    FfmpegPathMissing, "media.ffmpeg.path_missing", "The file FFMPEG_PATH points to does not exist, using auto-detection", "FFMPEG_PATH 指向的文件不存在，改用自动侦测";
    FfmpegInstalled, "media.ffmpeg.installed", "The owner installed the pinned ffmpeg build", "所有者安装了固定版本的 ffmpeg";
    FfmpegInstallFailed, "media.ffmpeg.install_failed", "Installing the pinned ffmpeg build failed, nothing was kept", "安装固定版本的 ffmpeg 失败，未保留任何文件";
    FfmpegInstallRequested, "media.ffmpeg.install_requested", "The owner asked to install ffmpeg", "所有者请求安装 ffmpeg";
    TranscodeRequested, "media.transcode.requested", "A video conversion for playback was requested", "收到视频转换请求";
    TranscodeStarted, "media.transcode.started", "Started converting a video for playback", "开始为播放转换视频";
    TranscodeDone, "media.transcode.done", "Finished converting a video for playback", "视频转换完成";
    TranscodeFailed, "media.transcode.failed", "Converting a video for playback failed", "视频转换失败";
    TranscodeStalled, "media.transcode.stalled", "A conversion stopped making progress and was cancelled", "转换停滞，已取消";
    TranscodeFfmpegOutput, "media.transcode.ffmpeg_output", "ffmpeg output of the failed conversion", "转换失败时 ffmpeg 的输出";
    FfmpegUnusable, "media.ffmpeg.unusable", "The ffmpeg found cannot run, skipped", "找到的 ffmpeg 无法运行，已跳过";
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;
    use std::path::Path;

    use super::*;

    fn has_cjk(s: &str) -> bool {
        s.chars()
            .any(|c| matches!(c, '\u{3000}'..='\u{303f}' | '\u{4e00}'..='\u{9fff}' | '\u{ff00}'..='\u{ffef}'))
    }

    #[test]
    fn every_id_exists_in_both_languages() {
        let mut ids = HashSet::new();
        for m in Msg::ALL {
            assert!(ids.insert(m.id()), "重复的消息 id：{}", m.id());
            assert!(
                m.id().split('.').all(|p| !p.is_empty()
                    && p.chars().all(|c| c.is_ascii_lowercase() || c == '_')),
                "id 格式应为小写点分：{}",
                m.id()
            );
            assert!(
                !m.en().is_empty() && !m.zh().is_empty(),
                "{} 缺少文本",
                m.id()
            );
            assert!(!has_cjk(m.en()), "{} 的英文含中文", m.id());
            assert!(has_cjk(m.zh()), "{} 的中文文本不含中文", m.id());
            assert_eq!(
                m.en().matches("{}").count(),
                m.zh().matches("{}").count(),
                "{} 两种语言的占位符数量不一致",
                m.id()
            );
        }
    }

    /// 取出 `src/` 下每个日志宏调用（`tracing::*!` / `info!` 等 / `audit!`）的完整文本。
    fn log_macro_calls(src: &str) -> Vec<String> {
        const NAMES: [&str; 6] = [
            "info!(", "warn!(", "error!(", "debug!(", "trace!(", "audit!(",
        ];
        let bytes = src.as_bytes();
        let mut out = Vec::new();
        for name in NAMES {
            for (start, _) in src.match_indices(name) {
                let mut depth = 1;
                let mut in_str = false;
                let mut i = start + name.len();
                while depth > 0 && i < bytes.len() {
                    match bytes[i] {
                        b'\\' if in_str => i += 1,
                        b'"' => in_str = !in_str,
                        b'(' if !in_str => depth += 1,
                        b')' if !in_str => depth -= 1,
                        _ => {}
                    }
                    i += 1;
                }
                out.push(src[start..i.min(src.len())].to_string());
            }
        }
        out
    }

    fn rust_files(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                rust_files(&path, out);
            } else if path.extension().is_some_and(|e| e == "rs") {
                out.push(path);
            }
        }
    }

    #[test]
    fn no_chinese_left_in_log_macros() {
        let mut files = Vec::new();
        rust_files(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
            &mut files,
        );
        let mut offenders = Vec::new();
        let mut calls = 0;
        for f in files {
            let src = std::fs::read_to_string(&f).unwrap();
            // 目录文件自己含中文文本与宏名常量，不在扫描范围内。
            if f.ends_with("logmsg.rs") {
                continue;
            }
            for call in log_macro_calls(&src) {
                calls += 1;
                if has_cjk(&call) {
                    offenders.push(format!("{}: {call}", f.display()));
                }
            }
        }
        assert!(calls > 100, "扫描器没找到日志宏，测试失效");
        assert!(
            offenders.is_empty(),
            "日志宏里仍有中文：\n{}",
            offenders.join("\n")
        );
    }

    /// 两种语言下同一次调用发出相同的 event / target / level / result，只有 message 不同。
    #[test]
    fn language_changes_only_the_message() {
        use std::io::Write;
        use std::sync::{Arc, Mutex};

        #[derive(Clone, Default)]
        struct Buf(Arc<Mutex<Vec<u8>>>);
        impl Write for Buf {
            fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
                self.0.lock().unwrap().extend_from_slice(b);
                Ok(b.len())
            }
            fn flush(&mut self) -> std::io::Result<()> {
                Ok(())
            }
        }
        impl<'a> tracing_subscriber::fmt::MakeWriter<'a> for Buf {
            type Writer = Buf;
            fn make_writer(&'a self) -> Buf {
                self.clone()
            }
        }

        let run = |lang: LogLanguage| -> serde_json::Value {
            set_language(lang);
            let buf = Buf::default();
            let sub = tracing_subscriber::fmt()
                .json()
                .flatten_event(true)
                .with_writer(buf.clone())
                .finish();
            tracing::subscriber::with_default(sub, || {
                crate::audit!(
                    info,
                    "auth.login",
                    "success",
                    user_id = "u1",
                    "{}",
                    log_text!(LoginSucceeded)
                );
            });
            let bytes = buf.0.lock().unwrap().clone();
            serde_json::from_slice(&bytes).unwrap()
        };

        let en = run(LogLanguage::En);
        let zh = run(LogLanguage::ZhCn);
        set_language(LogLanguage::En);

        assert_eq!(en["message"], "Login succeeded");
        assert_eq!(zh["message"], "登录成功");
        for key in ["event", "target", "level", "result", "user_id"] {
            assert_eq!(en[key], zh[key], "字段 {key} 不应随语言变化");
        }
        assert_eq!(en["event"], "auth.login");
    }
}

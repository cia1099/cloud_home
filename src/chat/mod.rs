//! 管理员聊天集成（R-063）：把待批准的注册申请推给已配对的管理员，
//! 管理员在聊天里一键批准 / 拒绝。
//!
//! - `provider`：提供方 trait 与归一化类型；`telegram` / `line`：长轮询实现（只出站；LINE 经 `relay/line/` 中继收事件，直接调 Messaging API 发消息）；
//! - `pairing`：一次性配对码与管理员身份；
//! - `member_link`：普通成员用一次性绑定码把自己的聊天会话与账户关联（R-091，不授予管理权限）；
//! - `devices`：新设备登录提醒与审批（R-094）：聊天里点「是我 / 不是我」或「批准 / 拒绝」；
//! - `methods`：登录方式变更（R-103）：绑定后聊天通知 +「不是我，移除」，解除要在聊天里批准；
//! - `reset`：找回密码（R-092）：经绑定的私聊发一次性重置链接，管理员可代发；
//! - `quota`：LINE 每月消息额度（读用量、自己数发出的条数、接近上限时保留最后一段给批准与重设链接）；
//! - `outbox`：待发送队列（指数退避重试）、突发合并、每日提醒、决定后编辑原消息；
//! - `dispatch`：处理指令与按钮点击；
//! - `admin_ops`：运维指令（`/users /status /delete /restore /purge`）与破坏性操作的确认；
//! - `alerts`：系统告警（新版本 + 安装按钮、数据盘插拔、空间不足、管理口令反复失败），带开关与限流。
//!
//! 审批本身永远走 `approval_service::decide`，与 `/admin/*` 端点权限、审计一致。
//! 聊天不可用不影响注册与审批：申请照常 pending，消息留在队列里等恢复。

mod admin_ops;
mod alerts;
mod devices;
mod dispatch;
#[cfg(test)]
mod error_tests;
#[cfg(test)]
mod flow_tests;
mod health;
pub mod line;
mod member_link;
mod methods;
mod outbox;
mod pairing;
pub mod provider;
mod quota;
mod recipients;
pub mod reset;
pub mod telegram;
mod text;

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use sha2::{Digest, Sha256};
use tokio::sync::Notify;
use tokio_util::sync::CancellationToken;

use crate::config::{AlertConfig, ChatConfig, ChatProviderKind};
use crate::db::Db;
use crate::drive::DriveManager;
use crate::error::AppResult;
use crate::events::ChangeNotifier;
use crate::models::chat::{ChatAdminItem, ChatState, ChatStatusResponse};
use crate::models::user::APPROVAL_APPROVED;
pub use devices::ApprovalState;
use provider::{Agent, ChatProvider};
use text::Texts;

/// 按钮令牌有效期。
const TOKEN_TTL_HOURS: i64 = 24;
/// 发送队列轮询间隔（有新消息时会被唤醒提前处理）。
const OUTBOX_TICK: Duration = Duration::from_secs(15);
/// 找回密码与新设备消息限流的窗口。
const RESET_WINDOW: Duration = Duration::from_secs(15 * 60);

/// 聊天指令执行运维操作所需的依赖（与 `/admin/*` 端点用的是同一批）。
#[derive(Clone)]
pub struct AdminEnv {
    pub drive_manager: DriveManager,
    pub events: ChangeNotifier,
    pub trash_retention_days: i64,
    /// 告警里「安装」按钮走的更新器（与 `POST /update/install` 是同一个）。
    pub updater: crate::update::Updater,
    /// 对外基地址（`PUBLIC_BASE_URL`），用来拼重置链接。
    pub public_base_url: String,
}

/// 聊天服务句柄，可廉价克隆；`CHAT_PROVIDER=none` 时所有操作都是空操作。
#[derive(Clone)]
pub struct ChatService {
    inner: Arc<Inner>,
}

struct Inner {
    db: Db,
    env: AdminEnv,
    /// 待确认的破坏性操作，按管理员身份 id 索引（内存；重启即作废，更安全）。
    confirmations: Mutex<HashMap<String, admin_ops::Confirmation>>,
    kind: ChatProviderKind,
    provider: Option<Arc<dyn ChatProvider>>,
    texts: Texts,
    mask_identifiers: bool,
    alerts: AlertConfig,
    alert_state: Mutex<alerts::AlertState>,
    /// 最近一次拉取更新是否成功。
    connected: AtomicBool,
    /// 提供方健康状态机（内存；重启后重新判定）。
    health: Mutex<health::Health>,
    /// 机器人 / 官方账号资料（取到一次就缓存；状态端点只读缓存，不为展示去调提供方）。
    agent: Mutex<Option<Agent>>,
    /// 最近一次与提供方通信（轮询、核对凭据，成功或失败）的时间。
    checked_at: Mutex<Option<chrono::DateTime<chrono::Utc>>>,
    /// 每月消息额度（仅 LINE 有读数）。
    quota: Mutex<quota::Tracker>,
    /// 有新消息入队时唤醒发送循环。
    wake: Notify,
    /// 配对码错误次数的限流（内存；重启即清零）。
    pair_failures: Mutex<RateLimiter>,
    /// 未授权发送者的审计限流，防日志被灌满。
    unauthorized_audit: Mutex<RateLimiter>,
    /// 找回密码申请按来源 IP 的限流（内存；重启即清零）。
    reset_ip: Mutex<RateLimiter>,
    /// 找回密码申请按账户的限流（内存；静默，不改变回答）。
    reset_account: Mutex<RateLimiter>,
    /// 新设备提醒 / 审批消息按账户的限流（内存；重启即清零）。
    device_messages: Mutex<RateLimiter>,
}

impl ChatService {
    /// 按配置建立服务：`telegram` / `line` 时创建长轮询提供方，`none` 时为空操作。
    pub fn from_config(db: Db, cfg: &ChatConfig, env: AdminEnv) -> anyhow::Result<Self> {
        let provider: Option<Arc<dyn ChatProvider>> =
            match (cfg.provider, &cfg.bot_token, &cfg.relay) {
                (ChatProviderKind::Telegram, Some(token), _) => {
                    Some(Arc::new(telegram::TelegramProvider::new(token)?))
                }
                (ChatProviderKind::Line, Some(token), Some(relay)) => {
                    Some(Arc::new(line::LineProvider::new(line::API, token, relay)?))
                }
                _ => None,
            };
        Ok(Self::new(db, cfg, provider, env))
    }

    pub fn new(
        db: Db,
        cfg: &ChatConfig,
        provider: Option<Arc<dyn ChatProvider>>,
        env: AdminEnv,
    ) -> Self {
        Self {
            inner: Arc::new(Inner {
                db,
                env,
                confirmations: Mutex::new(HashMap::new()),
                kind: cfg.provider,
                provider,
                texts: Texts(cfg.language),
                mask_identifiers: cfg.mask_identifiers,
                alerts: cfg.alerts,
                alert_state: Mutex::new(alerts::AlertState::new()),
                connected: AtomicBool::new(false),
                health: Mutex::new(health::Health::new()),
                agent: Mutex::new(None),
                checked_at: Mutex::new(None),
                quota: Mutex::new(quota::Tracker::default()),
                wake: Notify::new(),
                pair_failures: Mutex::new(RateLimiter::new(Duration::from_secs(600))),
                unauthorized_audit: Mutex::new(RateLimiter::new(Duration::from_secs(60))),
                reset_ip: Mutex::new(RateLimiter::new(RESET_WINDOW)),
                reset_account: Mutex::new(RateLimiter::new(RESET_WINDOW)),
                device_messages: Mutex::new(RateLimiter::new(RESET_WINDOW)),
            }),
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.inner.provider.is_some()
    }

    /// `GET /admin/chat` 的内容。
    pub async fn status(&self) -> AppResult<ChatStatusResponse> {
        let unreachable: std::collections::HashSet<String> = sqlx::query_scalar(
            "SELECT id FROM admin_chat_identities WHERE provider = ? AND unreachable_at IS NOT NULL",
        )
        .bind(self.inner.kind.as_str())
        .fetch_all(&self.inner.db)
        .await?
        .into_iter()
        .collect();
        let admins = self
            .identities()
            .await?
            .into_iter()
            .map(|i| ChatAdminItem {
                unreachable: unreachable.contains(&i.id),
                masked_name: member_link::mask_name(&i.label),
                id: i.id,
                label: i.label,
                paired_at: i.paired_at,
            })
            .collect();
        let (members_total,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM users WHERE is_active = 1 AND deleted_at IS NULL AND approval_status = ?",
        )
        .bind(APPROVAL_APPROVED)
        .fetch_one(&self.inner.db)
        .await?;
        // 只数仍然可用的账户（与上面的总数同一口径），账户被停用 / 删除后它的绑定不再算。
        let linked: Vec<(String, bool)> = sqlx::query_as(
            "SELECT u.username, l.unreachable_at IS NOT NULL FROM member_chat_links l \
             JOIN users u ON u.id = l.user_id \
             WHERE l.provider = ? AND u.is_active = 1 AND u.deleted_at IS NULL AND u.approval_status = ? \
             ORDER BY u.username",
        )
        .bind(self.inner.kind.as_str())
        .bind(APPROVAL_APPROVED)
        .fetch_all(&self.inner.db)
        .await?;
        let (state, state_since) = self.health_state();
        let agent = self.agent_cached();
        Ok(ChatStatusResponse {
            provider: self.inner.kind.as_str().into(),
            bot_username: agent.as_ref().map(|a| a.username.clone()),
            agent_name: agent.map(|a| a.name),
            last_checked_at: self
                .inner
                .checked_at
                .lock()
                .unwrap()
                .map(|t| t.to_rfc3339()),
            members_connected: linked.len() as i64,
            members_total,
            unreachable_members: linked
                .into_iter()
                .filter(|(_, unreachable)| *unreachable)
                .map(|(name, _)| name)
                .collect(),
            quota: self.quota_status(),
            connected: self.is_enabled() && self.inner.connected.load(Ordering::Relaxed),
            state,
            state_since,
            admins,
        })
    }

    /// 聊天服务的健康状态与该状态的开始时间（未启用为 `off`）。
    fn health_state(&self) -> (ChatState, Option<String>) {
        if !self.is_enabled() {
            return (ChatState::Off, None);
        }
        let h = self.inner.health.lock().unwrap();
        let state = match h.state() {
            health::State::Ok => ChatState::Ok,
            health::State::CredentialsRejected => ChatState::CredentialsRejected,
            health::State::TemporaryFailure => ChatState::TemporaryFailure,
        };
        (state, h.since().map(|t| t.to_rfc3339()))
    }

    fn agent_cached(&self) -> Option<Agent> {
        self.inner.agent.lock().unwrap().clone()
    }

    /// 机器人 / 官方账号资料：第一次向提供方取，之后用缓存；取不到返回 None（凭据被拒会进入暂停状态）。
    pub(super) async fn agent(&self) -> Option<Agent> {
        if let Some(agent) = self.agent_cached() {
            return Some(agent);
        }
        let provider = self.inner.provider.as_ref()?;
        match provider.agent().await {
            Ok(agent) => {
                *self.inner.agent.lock().unwrap() = Some(agent.clone());
                Some(agent)
            }
            Err(e) => {
                self.note_credentials_rejected(&e);
                None
            }
        }
    }

    /// 启动后台任务：长轮询收更新 + 发送队列循环。未启用时什么也不做。
    pub fn spawn(&self, shutdown: CancellationToken) {
        if !self.is_enabled() {
            return;
        }
        let svc = self.clone();
        let stop = shutdown.clone();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    _ = stop.cancelled() => break,
                    wait = svc.poll_step() => {
                        if !wait.is_zero() {
                            tokio::select! {
                                _ = stop.cancelled() => break,
                                _ = tokio::time::sleep(wait) => {}
                            }
                        }
                    }
                }
            }
        });

        alerts::spawn_watchers(self, shutdown.clone());
        self.spawn_quota_reader(shutdown.clone());

        let svc = self.clone();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    _ = shutdown.cancelled() => break,
                    _ = svc.inner.wake.notified() => {}
                    _ = tokio::time::sleep(OUTBOX_TICK) => {}
                }
                svc.deliver_due().await;
                svc.remind_if_due().await;
            }
        });
    }

    /// 轮询循环的一步，返回下一步之前要等多久（成功为零：长轮询本身就是节奏）。
    ///
    /// 凭据被拒时不再拉取更新，只每 15 分钟核对一次凭据；暂时性故障按退避等待
    /// （5 秒起、上限 5 分钟，提供方给了 retry-after 就以它为准）。
    async fn poll_step(&self) -> Duration {
        let Some(provider) = &self.inner.provider else {
            return Duration::from_secs(60);
        };
        if self.credentials_rejected() {
            return match provider.check_credentials().await {
                Ok(()) => {
                    self.note_success();
                    Duration::ZERO
                }
                Err(e) => self.note_failure(&e),
            };
        }
        match provider.next_updates().await {
            Ok(updates) => {
                self.note_success();
                self.inner.connected.store(true, Ordering::Relaxed);
                self.agent().await;
                for u in updates {
                    self.handle_update(u).await;
                }
                Duration::ZERO
            }
            Err(e) => self.note_failure(&e),
        }
    }
}

/// 提供方共用的出站 HTTP 客户端。
fn http_client() -> anyhow::Result<reqwest::Client> {
    // reqwest 用 rustls-no-provider：这里显式装 ring。已装过则忽略。
    let _ = rustls::crypto::ring::default_provider().install_default();
    Ok(reqwest::Client::builder()
        .user_agent(format!("cloud_home/{}", crate::version::VERSION))
        .connect_timeout(Duration::from_secs(15))
        .build()?)
}

/// 令牌 / 配对码在库里只存 SHA-256 十六进制摘要。
pub(crate) fn digest(secret: &str) -> String {
    hex::encode(Sha256::digest(secret.as_bytes()))
}

/// 滑动窗口限流（内存）。
struct RateLimiter {
    window: Duration,
    hits: HashMap<String, Vec<Instant>>,
}

impl RateLimiter {
    fn new(window: Duration) -> Self {
        Self {
            window,
            hits: HashMap::new(),
        }
    }

    /// 窗口内已记录次数少于 `max` 才返回 true。
    fn allow(&mut self, key: &str, max: usize) -> bool {
        let now = Instant::now();
        let window = self.window;
        let v = self.hits.entry(key.to_string()).or_default();
        v.retain(|t| now.duration_since(*t) < window);
        v.len() < max
    }

    /// 窗口内已记录的次数。
    fn count(&mut self, key: &str) -> usize {
        let now = Instant::now();
        let window = self.window;
        let v = self.hits.entry(key.to_string()).or_default();
        v.retain(|t| now.duration_since(*t) < window);
        v.len()
    }

    fn record(&mut self, key: &str) {
        self.hits
            .entry(key.to_string())
            .or_default()
            .push(Instant::now());
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::RateLimiter;

    #[test]
    fn rate_limiter_blocks_after_max_and_is_per_key() {
        let mut rl = RateLimiter::new(Duration::from_secs(60));
        for _ in 0..3 {
            assert!(rl.allow("a", 3));
            rl.record("a");
        }
        assert!(!rl.allow("a", 3));
        assert!(rl.allow("b", 3));
    }
}

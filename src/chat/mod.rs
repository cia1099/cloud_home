//! 管理员聊天集成（R-063）：把待批准的注册申请推给已配对的管理员，
//! 管理员在聊天里一键批准 / 拒绝。
//!
//! 所有配置了密钥的聊天应用（Telegram、LINE）**同时运行**（R-068）：每个应用有自己的轮询循环、
//! 健康状态、凭据状态与额度；一个应用凭据被拒或在退避，不影响另一个应用的轮询与发送。
//! 发给账户 / 管理员的每条消息都发到他在每个应用里的每个聊天（扇出）。
//!
//! - `provider`：提供方 trait 与归一化类型；`telegram` / `line`：长轮询实现（只出站；LINE 经 `relay/line/` 中继收事件，直接调 Messaging API 发消息）；
//! - `pairing`：一次性配对码（属于某个应用）与管理员身份；
//! - `member_link`：普通成员用一次性绑定码（属于某个应用）把自己的聊天会话与账户关联（R-091，不授予管理权限）；
//! - `devices`：新设备登录提醒与审批（R-094）：聊天里点「是我 / 不是我」或「批准 / 拒绝」；
//! - `methods`：登录方式变更（R-103）：绑定后聊天通知 +「不是我，移除」，解除要在聊天里批准；
//! - `reset`：找回密码（R-092）：经绑定的私聊发一次性重置链接，管理员可代发；
//! - `copies`：同一条带按钮的消息在多个聊天里的副本：一处回答后逐个改成结果；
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
mod copies;
mod devices;
mod dispatch;
#[cfg(test)]
mod error_tests;
#[cfg(test)]
pub(crate) mod flow_tests;
mod health;
pub mod line;
mod member_link;
mod methods;
#[cfg(test)]
mod multi_app_tests;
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

use crate::config::{AlertConfig, ChatConfig};
use crate::db::Db;
use crate::drive::DriveManager;
use crate::error::AppResult;
use crate::events::ChangeNotifier;
use crate::models::chat::{ChatAdminItem, ChatApp, ChatAppStatus, ChatState, ChatStatusResponse};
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

/// 聊天服务句柄，可廉价克隆；没有任何应用启用时所有操作都是空操作。
#[derive(Clone)]
pub struct ChatService {
    inner: Arc<Inner>,
}

/// 一个已启用的聊天应用的运行状态：自己的提供方、健康、凭据状态与额度，互不牵连。
struct Runtime {
    kind: ChatApp,
    provider: Arc<dyn ChatProvider>,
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
}

impl Runtime {
    fn new(kind: ChatApp, provider: Arc<dyn ChatProvider>) -> Self {
        Self {
            kind,
            provider,
            connected: AtomicBool::new(false),
            health: Mutex::new(health::Health::new()),
            agent: Mutex::new(None),
            checked_at: Mutex::new(None),
            quota: Mutex::new(quota::Tracker::default()),
        }
    }
}

struct Inner {
    db: Db,
    env: AdminEnv,
    /// 待确认的破坏性操作，按管理员身份 id 索引（内存；重启即作废，更安全）。
    confirmations: Mutex<HashMap<String, admin_ops::Confirmation>>,
    /// 已启用的应用（按 `ChatApp::ALL` 的顺序）；没配密钥的应用不在里面。
    apps: Vec<Runtime>,
    texts: Texts,
    mask_identifiers: bool,
    alerts: AlertConfig,
    alert_state: Mutex<alerts::AlertState>,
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
    /// 按配置建立服务：每个配好密钥的应用创建自己的长轮询提供方，全部同时运行；一个都没配则为空操作。
    pub fn from_config(db: Db, cfg: &ChatConfig, env: AdminEnv) -> anyhow::Result<Self> {
        let mut providers: Vec<(ChatApp, Arc<dyn ChatProvider>)> = Vec::new();
        for app in cfg.enabled_apps() {
            let provider: Arc<dyn ChatProvider> = match (app, &cfg.telegram_bot_token, &cfg.line) {
                (ChatApp::Telegram, Some(token), _) => {
                    Arc::new(telegram::TelegramProvider::new(token)?)
                }
                (ChatApp::Line, _, Some(line)) => Arc::new(line::LineProvider::new(
                    line::API,
                    &line.access_token,
                    &line.relay,
                )?),
                _ => continue,
            };
            providers.push((app, provider));
        }
        Ok(Self::new(db, cfg, providers, env))
    }

    /// `providers` 里每个条目是一个已启用的应用（同一个应用只能出现一次）。
    pub fn new(
        db: Db,
        cfg: &ChatConfig,
        providers: Vec<(ChatApp, Arc<dyn ChatProvider>)>,
        env: AdminEnv,
    ) -> Self {
        let mut apps: Vec<Runtime> = providers
            .into_iter()
            .map(|(kind, provider)| Runtime::new(kind, provider))
            .collect();
        apps.sort_by_key(|r| r.kind);
        Self {
            inner: Arc::new(Inner {
                db,
                env,
                confirmations: Mutex::new(HashMap::new()),
                apps,
                texts: Texts(cfg.language),
                mask_identifiers: cfg.mask_identifiers,
                alerts: cfg.alerts,
                alert_state: Mutex::new(alerts::AlertState::new()),
                wake: Notify::new(),
                pair_failures: Mutex::new(RateLimiter::new(Duration::from_secs(600))),
                unauthorized_audit: Mutex::new(RateLimiter::new(Duration::from_secs(60))),
                reset_ip: Mutex::new(RateLimiter::new(RESET_WINDOW)),
                reset_account: Mutex::new(RateLimiter::new(RESET_WINDOW)),
                device_messages: Mutex::new(RateLimiter::new(RESET_WINDOW)),
            }),
        }
    }

    /// 至少有一个应用启用。
    pub fn is_enabled(&self) -> bool {
        !self.inner.apps.is_empty()
    }

    /// 这个应用是否启用（密钥已配）。
    pub fn app_enabled(&self, app: ChatApp) -> bool {
        self.rt(app).is_some()
    }

    fn rt(&self, app: ChatApp) -> Option<&Runtime> {
        self.inner.apps.iter().find(|r| r.kind == app)
    }

    /// 已启用的应用。
    fn enabled_apps(&self) -> impl Iterator<Item = ChatApp> + '_ {
        self.inner.apps.iter().map(|r| r.kind)
    }

    /// `GET /admin/chat` 的内容：每个已知应用一项，未启用的也在里面。
    pub async fn status(&self) -> AppResult<ChatStatusResponse> {
        let db = &self.inner.db;
        let admins: Vec<(String, ChatApp, String, String, bool)> = sqlx::query_as(
            "SELECT id, provider, label, paired_at, unreachable_at IS NOT NULL \
             FROM admin_chat_identities ORDER BY paired_at, id",
        )
        .fetch_all(db)
        .await?;
        let (members_total,): (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM users WHERE is_active = 1 AND deleted_at IS NULL AND approval_status = ?",
        )
        .bind(APPROVAL_APPROVED)
        .fetch_one(db)
        .await?;
        // 只数仍然可用的账户（与上面的总数同一口径），账户被停用 / 删除后它的绑定不再算。
        let linked: Vec<(ChatApp, String, bool)> = sqlx::query_as(
            "SELECT l.app, u.username, l.unreachable_at IS NOT NULL FROM member_app_links l \
             JOIN users u ON u.id = l.user_id \
             WHERE u.is_active = 1 AND u.deleted_at IS NULL AND u.approval_status = ? \
             ORDER BY u.username",
        )
        .bind(APPROVAL_APPROVED)
        .fetch_all(db)
        .await?;

        let line_members = self.line_members().await?;
        let apps = ChatApp::ALL
            .into_iter()
            .map(|app| {
                let (state, state_since) = self.health_state(app);
                let agent = self.agent_cached(app);
                let rt = self.rt(app);
                let links: Vec<&(ChatApp, String, bool)> =
                    linked.iter().filter(|(a, _, _)| *a == app).collect();
                ChatAppStatus {
                    app,
                    enabled: rt.is_some(),
                    state,
                    state_since,
                    connected: rt.is_some_and(|r| r.connected.load(Ordering::Relaxed)),
                    bot_username: agent.as_ref().map(|a| a.username.clone()),
                    agent_name: agent.map(|a| a.name),
                    last_checked_at: rt
                        .and_then(|r| *r.checked_at.lock().unwrap())
                        .map(|t| t.to_rfc3339()),
                    quota: self.quota_status(app, line_members),
                    members_connected: links.len() as i64,
                    unreachable_members: links
                        .iter()
                        .filter(|(_, _, unreachable)| *unreachable)
                        .map(|(_, name, _)| name.clone())
                        .collect(),
                    admins: admins
                        .iter()
                        .filter(|(_, a, ..)| *a == app)
                        .map(|(id, _, label, paired_at, unreachable)| ChatAdminItem {
                            id: id.clone(),
                            label: label.clone(),
                            masked_name: member_link::mask_name(label),
                            paired_at: paired_at.clone(),
                            unreachable: *unreachable,
                        })
                        .collect(),
                }
            })
            .collect();
        Ok(ChatStatusResponse {
            members_total,
            apps,
        })
    }

    /// 这个应用的健康状态与该状态的开始时间（未启用为 `off`）。
    fn health_state(&self, app: ChatApp) -> (ChatState, Option<String>) {
        let Some(rt) = self.rt(app) else {
            return (ChatState::Off, None);
        };
        let h = rt.health.lock().unwrap();
        let state = match h.state() {
            health::State::Ok => ChatState::Ok,
            health::State::CredentialsRejected => ChatState::CredentialsRejected,
            health::State::TemporaryFailure => ChatState::TemporaryFailure,
        };
        (state, h.since().map(|t| t.to_rfc3339()))
    }

    fn agent_cached(&self, app: ChatApp) -> Option<Agent> {
        self.rt(app)?.agent.lock().unwrap().clone()
    }

    /// 机器人 / 官方账号资料：第一次向提供方取，之后用缓存；取不到返回 None（凭据被拒会进入暂停状态）。
    pub(super) async fn agent(&self, app: ChatApp) -> Option<Agent> {
        if let Some(agent) = self.agent_cached(app) {
            return Some(agent);
        }
        let rt = self.rt(app)?;
        match rt.provider.agent().await {
            Ok(agent) => {
                *rt.agent.lock().unwrap() = Some(agent.clone());
                Some(agent)
            }
            Err(e) => {
                self.note_credentials_rejected(app, &e);
                None
            }
        }
    }

    /// 启动后台任务：每个应用各一个长轮询循环 + 一个共用的发送队列循环。没有启用的应用时什么也不做。
    pub fn spawn(&self, shutdown: CancellationToken) {
        if !self.is_enabled() {
            return;
        }
        for app in self.enabled_apps() {
            let svc = self.clone();
            let stop = shutdown.clone();
            tokio::spawn(async move {
                loop {
                    tokio::select! {
                        _ = stop.cancelled() => break,
                        wait = svc.poll_step(app) => {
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
            self.spawn_quota_reader(app, shutdown.clone());
        }

        alerts::spawn_watchers(self, shutdown.clone());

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

    /// 某个应用轮询循环的一步，返回下一步之前要等多久（成功为零：长轮询本身就是节奏）。
    ///
    /// 凭据被拒时不再拉取更新，只每 15 分钟核对一次凭据；暂时性故障按退避等待
    /// （5 秒起、上限 5 分钟，提供方给了 retry-after 就以它为准）。只影响这个应用。
    async fn poll_step(&self, app: ChatApp) -> Duration {
        let Some(rt) = self.rt(app) else {
            return Duration::from_secs(60);
        };
        if self.credentials_rejected(app) {
            return match rt.provider.check_credentials().await {
                Ok(()) => {
                    self.note_success(app);
                    Duration::ZERO
                }
                Err(e) => self.note_failure(app, &e),
            };
        }
        match rt.provider.next_updates().await {
            Ok(updates) => {
                self.note_success(app);
                rt.connected.store(true, Ordering::Relaxed);
                self.agent(app).await;
                for u in updates {
                    self.handle_update(app, u).await;
                }
                Duration::ZERO
            }
            Err(e) => self.note_failure(app, &e),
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

//! 注册审批的整条 HTTP 流程（R-090）：真实路由 + 真实聊天服务（后台轮询与发送队列都在跑），
//! 只把聊天提供方换成 `FakeProvider`。

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::body::Body;
use axum::extract::ConnectInfo;
use axum::http::{Request, header};
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use tower::ServiceExt;

use crate::chat::flow_tests::app_status;
use crate::chat::provider::{FakeProvider, MessageRef, Sender, Update};
use crate::chat::{AdminEnv, ChatService};
use crate::config::{AlertConfig, ChatConfig, ChatLanguage, Config, RegistrationPolicy};
use crate::models::chat::ChatApp;
use crate::state::AppState;
use crate::update::settings::{Channel, Mode};

pub(super) const PW: &str = "correct-horse-battery";

pub(super) struct Harness {
    pub(super) app: Router,
    pub(super) chat: ChatService,
    pub(super) fake: Arc<FakeProvider>,
    pub(super) shutdown: CancellationToken,
    pub(super) db: crate::db::Db,
}

/// 夹具里 Google 校验器认的两个 token：`g-alice`（邮箱同 alice）与 `g-mallory`。
fn google_profile(subject: &str, email: &str) -> crate::auth::firebase::ExternalProfile {
    crate::auth::firebase::ExternalProfile {
        subject: subject.into(),
        email: Some(email.into()),
        email_verified: true,
        name: Some("Google Name".into()),
        auth_time: 0,
    }
}

/// 同一个 Google 身份、登录时刻相对夹具启动偏移 `offset` 秒的 token。
/// 偏移为正：晚于测试里随后开始的会话（模拟「刚重新登录过」）。
fn signed_in_at(subject: &str, offset: i64) -> crate::auth::firebase::ExternalProfile {
    crate::auth::firebase::ExternalProfile {
        auth_time: (chrono::Utc::now().timestamp() + offset) as u64,
        ..google_profile(subject, "alice@home.test")
    }
}

pub(super) async fn harness() -> Harness {
    let root = std::env::temp_dir().join(format!("ch-reg-chat-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    let chat_cfg = ChatConfig {
        telegram_bot_token: None,
        line: None,
        language: ChatLanguage::En,
        mask_identifiers: true,
        alerts: AlertConfig::default(),
    };
    let config = Arc::new(Config {
        server_host: "127.0.0.1".into(),
        server_port: 0,
        volumes_watch_path: PathBuf::from("/nonexistent"),
        drive_data_dir: "d".into(),
        jwt_secret: "s".into(),
        jwt_expires_in_hours: 1,
        max_upload_size_mb: 1,
        trash_retention_days: 7,
        trash_cleanup_interval_hours: 1,
        cors_allowed_origins: vec![],
        public_base_url: "http://localhost".into(),
        log_dir: root.clone(),
        log_format: "pretty".into(),
        log_language: crate::config::LogLanguage::En,
        log_file_enabled: false,
        log_max_size_mb: 1,
        trust_proxy_headers: false,
        admin_password: Some("admin-pass".into()),
        firebase: None,
        maps: Default::default(),
        update_mode: Mode::Manual,
        update_window: "03:00-05:00".into(),
        update_channel: Channel::Stable,
        update_check_interval_hours: 6,
        update_root: root,
        update_base_url: None,
        ffmpeg_path: None,
        transcode_enabled: false,
        transcode_max_jobs: 1,
        registration: RegistrationPolicy {
            rate_per_ip_per_hour: 100,
            pending_max: 100,
            pending_expire_days: 14,
        },
        chat: chat_cfg.clone(),
    });
    // 后台任务会同时用多条连接，而 `test_pool` 的内存库每条连接各是一份空库；这里用临时文件库。
    let options = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(config.log_dir.join("test.db"))
        .create_if_missing(true)
        .foreign_keys(true);
    let db = sqlx::sqlite::SqlitePoolOptions::new()
        .connect_with(options)
        .await
        .unwrap();
    crate::db::run_migrations(&db).await.unwrap();
    let drive_manager = crate::drive::DriveManager::new("d");
    drive_manager
        .set_active(Some(config.update_root.clone()))
        .await;
    let activity = crate::lifecycle::ActivityTracker::new();
    let shutdown = CancellationToken::new();
    let events = crate::events::ChangeNotifier::new();
    let updater = crate::update::Updater::new(
        config.clone(),
        db.clone(),
        drive_manager.clone(),
        activity.clone(),
        shutdown.clone(),
        events.clone(),
    )
    .unwrap();
    let fake = Arc::new(FakeProvider::default());
    let chat = ChatService::new(
        db.clone(),
        &chat_cfg,
        vec![(
            ChatApp::Telegram,
            fake.clone() as Arc<dyn crate::chat::provider::ChatProvider>,
        )],
        AdminEnv {
            drive_manager: drive_manager.clone(),
            events: events.clone(),
            trash_retention_days: 7,
            public_base_url: "http://localhost".into(),
            updater: updater.clone(),
        },
    );
    chat.spawn(shutdown.clone());
    let db_for_tests = db.clone();
    let state = AppState {
        db,
        config,
        drive_manager,
        drive_id: "d".into(),
        events,
        activity,
        public_archives: std::sync::Arc::new(tokio::sync::Semaphore::new(
            crate::services::archive_service::MAX_PUBLIC_ARCHIVES,
        )),
        public_thumbnails: Default::default(),
        shutdown: shutdown.clone(),
        firebase: crate::auth::firebase::FirebaseAuth::new(
            crate::config::FirebaseConfig {
                project_id: "demo-proj".into(),
                api_key: "api-key".into(),
                auth_domain: "demo-proj.firebaseapp.com".into(),
                app_id: "1:123:web:abc".into(),
                keys_url: "http://127.0.0.1:1/unused".into(),
            },
            Arc::new(
                crate::auth::firebase::FakeVerifier::new(true)
                    .token("g-alice", google_profile("g-alice", "alice@home.test"))
                    .token("g-alice-fresh", signed_in_at("g-alice", 60))
                    // 在 5 分钟内，但早于随后开始的会话。
                    .token("g-alice-before", signed_in_at("g-alice", -60))
                    .token("g-alice-old", signed_in_at("g-alice", -3600))
                    .token("g-mallory-recent", signed_in_at("g-mallory", -30))
                    .token("g-mallory-old", signed_in_at("g-mallory", -3600))
                    .token("g-other-fresh", signed_in_at("g-mallory", 60))
                    .token(
                        "g-mallory",
                        google_profile("g-mallory", "mallory@evil.test"),
                    ),
            ),
        ),
        updater,
        media: crate::services::media_service::MediaService::for_tests(Default::default()),
        chat: chat.clone(),
    };
    Harness {
        app: crate::handlers::build_router(state),
        chat,
        fake,
        shutdown,
        db: db_for_tests,
    }
}

/// 以回环地址（最容易被误判成「本机」的来源）调用。
async fn call(app: &Router, path: &str, body: Value) -> (u16, Value, Option<String>) {
    let mut req = Request::builder()
        .method("POST")
        .uri(format!("/api/v1{path}"))
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    let peer: SocketAddr = "127.0.0.1:50000".parse().unwrap();
    req.extensions_mut().insert(ConnectInfo(peer));
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status().as_u16();
    let cookie = resp
        .headers()
        .get(header::SET_COOKIE)
        .map(|v| v.to_str().unwrap().to_string());
    let bytes = axum::body::to_bytes(resp.into_body(), 1 << 20)
        .await
        .unwrap();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        cookie,
    )
}

fn register(email: &str) -> Value {
    json!({ "username": "Guest", "email": email, "password": PW })
}

fn login(email: &str) -> Value {
    json!({ "identifier": email, "password": PW })
}

pub(super) fn owner() -> Sender {
    Sender {
        id: "42".into(),
        label: "Owner".into(),
        chat: "42".into(),
        private: true,
    }
}

pub(super) async fn wait_for<F, Fut>(mut cond: F)
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = bool>,
{
    for _ in 0..1200 {
        if cond().await {
            return;
        }
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    panic!("等待超时");
}

/// 配对聊天管理员：走真实的配对码与后台轮询。
pub(super) async fn pair_owner(h: &Harness) {
    let code = h
        .chat
        .create_pairing_code(ChatApp::Telegram)
        .await
        .unwrap()
        .code;
    h.fake.push_update(Update::Command {
        from: owner(),
        name: "pair".into(),
        args: code,
    });
    wait_for(|| async { app_status(&h.chat, ChatApp::Telegram).await.admins.len() == 1 }).await;
}

/// 管理员收到的、带按钮的那条申请通知：(批准令牌, 拒绝令牌)。
async fn wait_for_buttons(h: &Harness) -> (String, String) {
    wait_for(|| async { h.fake.sent().iter().any(|(_, m, _)| m.buttons.len() == 2) }).await;
    let sent = h.fake.sent();
    let (chat, m, _) = sent.iter().find(|(_, m, _)| m.buttons.len() == 2).unwrap();
    assert_eq!(chat, "42", "通知发给已配对的管理员");
    assert!(m.text.contains("Guest"));
    (m.buttons[0].token.clone(), m.buttons[1].token.clone())
}

fn press(token: &str) -> Update {
    Update::ButtonPress {
        from: owner(),
        message: MessageRef {
            chat: "42".into(),
            id: "1".into(),
        },
        token: token.into(),
        ack: "ack".into(),
    }
}

#[tokio::test]
async fn paired_admin_gets_buttons_and_approve_lets_the_applicant_in() {
    let h = harness().await;
    pair_owner(&h).await;

    // users 表为空且来自回环：已配对聊天管理员时也不得引导批准（根因）。
    let (s, b, cookie) = call(&h.app, "/auth/register", register("guest@home.test")).await;
    assert_eq!(
        (s, b["data"]["status"].as_str()),
        (202, Some("pending_approval"))
    );
    assert!(cookie.is_none());
    assert!(!b.to_string().contains("token"));
    let (s, b, _) = call(&h.app, "/auth/login", login("guest@home.test")).await;
    assert_eq!(
        (s, b["error"]["code"].as_str()),
        (403, Some("ACCOUNT_PENDING"))
    );

    let (approve, _) = wait_for_buttons(&h).await;
    h.fake.push_update(press(&approve));
    wait_for(|| async {
        call(&h.app, "/auth/login", login("guest@home.test"))
            .await
            .0
            == 200
    })
    .await;
    h.shutdown.cancel();
}

#[tokio::test]
async fn reject_button_makes_login_say_account_rejected() {
    let h = harness().await;
    pair_owner(&h).await;
    let (s, ..) = call(&h.app, "/auth/register", register("guest@home.test")).await;
    assert_eq!(s, 202);

    let (_, reject) = wait_for_buttons(&h).await;
    h.fake.push_update(press(&reject));
    wait_for(|| async {
        let (s, b, c) = call(&h.app, "/auth/login", login("guest@home.test")).await;
        assert!(c.is_none());
        s == 403 && b["error"]["code"] == "ACCOUNT_REJECTED"
    })
    .await;
    h.shutdown.cancel();
}

#[tokio::test]
async fn without_a_paired_admin_the_first_local_account_still_bootstraps() {
    let h = harness().await;
    let (s, b, cookie) = call(&h.app, "/auth/register", register("owner@home.test")).await;
    assert_eq!(s, 201);
    assert!(b["data"]["token"].is_string());
    assert!(cookie.is_some());
    h.shutdown.cancel();
}

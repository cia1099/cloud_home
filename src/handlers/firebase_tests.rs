//! Google 登录端点的 HTTP 层测试（校验器用 `FakeVerifier`，不碰网络）。

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::extract::ConnectInfo;
use axum::http::{Request, header};
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use tower::ServiceExt;

use crate::auth::firebase::{ExternalProfile, FakeVerifier, FirebaseAuth};
use crate::config::{
    ChatConfig, ChatLanguage, ChatProviderKind, Config, FirebaseConfig, RegistrationMode,
    RegistrationPolicy,
};
use crate::state::AppState;
use crate::update::settings::{Channel, Mode};

fn profile(subject: &str, email: &str) -> ExternalProfile {
    ExternalProfile {
        subject: subject.into(),
        email: Some(email.into()),
        email_verified: true,
        name: Some("Dad".into()),
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Fb {
    /// 未配置 Firebase。
    Off,
    /// 已配置，公钥可用。
    Up,
    /// 已配置，公钥取不到。
    Down,
}

fn fb_config() -> FirebaseConfig {
    FirebaseConfig {
        project_id: "demo-proj".into(),
        api_key: "api-key".into(),
        auth_domain: "demo-proj.firebaseapp.com".into(),
        app_id: "1:123:web:abc".into(),
        keys_url: "http://127.0.0.1:1/unused".into(),
    }
}

/// `fb` 控制 Firebase 状态，`mode` 控制注册模式；校验器认 `alice` / `bob` 两个预置 token。
async fn app(fb: Fb, mode: RegistrationMode) -> Router {
    let root = std::env::temp_dir().join(format!("ch-oauth-http-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    let chat = ChatConfig {
        provider: ChatProviderKind::None,
        bot_token: None,
        language: ChatLanguage::En,
        mask_identifiers: true,
        alerts: crate::config::AlertConfig::default(),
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
        admin_password: None,
        firebase: (fb != Fb::Off).then(fb_config),
        update_mode: Mode::Manual,
        update_window: "03:00-05:00".into(),
        update_channel: Channel::Stable,
        update_check_interval_hours: 6,
        update_root: root,
        update_base_url: None,
        ffmpeg_path: None,
        transcode_enabled: false,
        transcode_max_jobs: 1,
        maps: Default::default(),
        registration: RegistrationPolicy {
            mode,
            rate_per_ip_per_hour: 100,
            pending_max: 100,
            pending_expire_days: 14,
        },
        chat,
    });
    let db = crate::db::test_pool().await;
    let drive_manager = crate::drive::DriveManager::new("d");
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
    let chat = crate::chat::ChatService::from_config(
        db.clone(),
        &config.chat,
        crate::chat::AdminEnv {
            drive_manager: drive_manager.clone(),
            events: events.clone(),
            trash_retention_days: config.trash_retention_days,
            public_base_url: config.public_base_url.clone(),
            updater: updater.clone(),
        },
    )
    .unwrap();
    let firebase = match fb {
        Fb::Off => FirebaseAuth::off(),
        Fb::Up | Fb::Down => FirebaseAuth::new(
            fb_config(),
            Arc::new(
                FakeVerifier::new(fb == Fb::Up)
                    .token("alice", profile("g-alice", "alice@gmail.com"))
                    .token("bob", profile("g-bob", "bob@gmail.com"))
                    .token(
                        "unverified",
                        ExternalProfile {
                            email_verified: false,
                            ..profile("g-eve", "eve@gmail.com")
                        },
                    ),
            ),
        ),
    };
    let state = AppState {
        db,
        config,
        drive_manager,
        drive_id: "d".into(),
        events,
        activity,
        shutdown,
        firebase,
        updater,
        media: crate::services::media_service::MediaService::for_tests(Default::default()),
        chat,
    };
    crate::handlers::build_router(state)
}

async fn call(
    app: &Router,
    method: &str,
    path: &str,
    body: Option<Value>,
    bearer: Option<&str>,
) -> (u16, Value, Option<String>) {
    let mut req = Request::builder()
        .method(method)
        .uri(format!("/api/v1{path}"));
    if let Some(t) = bearer {
        req = req.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    let body = match body {
        Some(v) => {
            req = req.header(header::CONTENT_TYPE, "application/json");
            Body::from(v.to_string())
        }
        None => Body::empty(),
    };
    let mut req = req.body(body).unwrap();
    // 公网来源：不触发「本机首个账户」引导规则。
    let peer: SocketAddr = "8.8.8.8:50000".parse().unwrap();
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

fn tok(token: &str) -> Option<Value> {
    Some(json!({ "id_token": token }))
}

const LOGIN: &str = "/auth/firebase/login";
const LINK: &str = "/auth/firebase/link";

#[tokio::test]
async fn providers_reports_off_available_and_unavailable() {
    for (fb, status, list) in [
        (Fb::Off, "off", json!([])),
        (Fb::Up, "available", json!(["google"])),
        (Fb::Down, "unavailable", json!([])),
    ] {
        let a = app(fb, RegistrationMode::Open).await;
        let (s, b, _) = call(&a, "GET", "/auth/providers", None, None).await;
        assert_eq!(s, 200);
        assert_eq!(b["data"], json!({ "status": status, "providers": list }));
    }
}

#[tokio::test]
async fn web_config_is_public_and_only_when_configured() {
    let on = app(Fb::Up, RegistrationMode::Open).await;
    let (s, b, _) = call(&on, "GET", "/auth/firebase/config", None, None).await;
    assert_eq!(s, 200);
    assert_eq!(
        b["data"],
        json!({
            "project_id": "demo-proj",
            "api_key": "api-key",
            "auth_domain": "demo-proj.firebaseapp.com",
            "app_id": "1:123:web:abc",
        })
    );
    // 公钥暂时取不到时仍给出配置（SDK 初始化不依赖它）。
    let down = app(Fb::Down, RegistrationMode::Open).await;
    assert_eq!(
        call(&down, "GET", "/auth/firebase/config", None, None)
            .await
            .0,
        200
    );

    let off = app(Fb::Off, RegistrationMode::Open).await;
    let (s, b, _) = call(&off, "GET", "/auth/firebase/config", None, None).await;
    assert_eq!((s, b["error"]["code"].as_str()), (404, Some("NOT_FOUND")));
}

#[tokio::test]
async fn unconfigured_makes_login_404() {
    let off = app(Fb::Off, RegistrationMode::Open).await;
    let (s, ..) = call(&off, "POST", LOGIN, tok("alice"), None).await;
    assert_eq!(s, 404);
}

#[tokio::test]
async fn bad_token_is_401_and_unreachable_keys_are_503() {
    let on = app(Fb::Up, RegistrationMode::Open).await;
    let (s, ..) = call(&on, "POST", LOGIN, tok("nope"), None).await;
    assert_eq!(s, 401);

    let down = app(Fb::Down, RegistrationMode::Open).await;
    let (s, b, cookie) = call(&down, "POST", LOGIN, tok("alice"), None).await;
    assert_eq!(
        (s, b["error"]["code"].as_str()),
        (503, Some("SIGNIN_UNAVAILABLE"))
    );
    assert!(cookie.is_none());
}

#[tokio::test]
async fn unverified_email_cannot_create_an_account() {
    let on = app(Fb::Up, RegistrationMode::Open).await;
    let (s, b, cookie) = call(&on, "POST", LOGIN, tok("unverified"), None).await;
    assert_eq!((s, b["error"]["code"].as_str()), (400, Some("BAD_REQUEST")));
    assert!(cookie.is_none());
}

#[tokio::test]
async fn open_mode_login_issues_token_and_repeat_is_same_user() {
    let on = app(Fb::Up, RegistrationMode::Open).await;
    let (s, b, cookie) = call(&on, "POST", LOGIN, tok("alice"), None).await;
    assert_eq!(s, 200);
    assert!(cookie.unwrap().starts_with("auth_token="));
    let token = b["data"]["token"].as_str().unwrap().to_string();
    let id = b["data"]["user"]["id"].clone();
    assert_eq!(b["data"]["user"]["has_password"], false);

    let (s, b, _) = call(&on, "POST", LOGIN, tok("alice"), None).await;
    assert_eq!((s, &b["data"]["user"]["id"]), (200, &id));

    let (s, b, _) = call(&on, "GET", "/auth/me", None, Some(&token)).await;
    assert_eq!((s, &b["data"]["id"]), (200, &id));
}

#[tokio::test]
async fn approval_mode_returns_202_without_token_then_403_until_approved() {
    let on = app(Fb::Up, RegistrationMode::Approval).await;
    let (s, b, cookie) = call(&on, "POST", LOGIN, tok("alice"), None).await;
    assert_eq!(s, 202);
    assert_eq!(b["data"]["status"], "pending_approval");
    assert!(b["data"].get("token").is_none());
    assert!(cookie.is_none());

    let (s, b, cookie) = call(&on, "POST", LOGIN, tok("alice"), None).await;
    assert_eq!(
        (s, b["error"]["code"].as_str()),
        (403, Some("ACCOUNT_PENDING"))
    );
    assert!(cookie.is_none());
}

#[tokio::test]
async fn closed_mode_refuses_new_accounts() {
    let on = app(Fb::Up, RegistrationMode::Closed).await;
    let (s, b, _) = call(&on, "POST", LOGIN, tok("alice"), None).await;
    assert_eq!(
        (s, b["error"]["code"].as_str()),
        (403, Some("REGISTRATION_CLOSED"))
    );
}

#[tokio::test]
async fn link_requires_auth_and_cannot_steal_another_accounts_identity() {
    let on = app(Fb::Up, RegistrationMode::Open).await;
    let (s, ..) = call(&on, "POST", LINK, tok("alice"), None).await;
    assert_eq!(s, 401);

    let (_, a, _) = call(&on, "POST", LOGIN, tok("alice"), None).await;
    let (_, b, _) = call(&on, "POST", LOGIN, tok("bob"), None).await;
    let a_token = a["data"]["token"].as_str().unwrap();
    let b_token = b["data"]["token"].as_str().unwrap();

    // bob 试图把 alice 的 Google 账号绑到自己名下：专用 409。
    let (s, e, _) = call(&on, "POST", LINK, tok("alice"), Some(b_token)).await;
    assert_eq!(
        (s, e["error"]["code"].as_str()),
        (409, Some("OAUTH_ACCOUNT_ALREADY_LINKED"))
    );
    // 对自己的绑定幂等。
    let (s, ..) = call(&on, "POST", LINK, tok("bob"), Some(b_token)).await;
    assert_eq!(s, 200);
    // alice 的账户没变。
    let (_, me, _) = call(&on, "GET", "/auth/me", None, Some(a_token)).await;
    assert_eq!(me["data"]["id"], a["data"]["user"]["id"]);
}

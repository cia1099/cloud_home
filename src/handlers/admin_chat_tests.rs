//! `/admin/chat/*` 端点与「注册触发通知」的 HTTP 层测试（聊天提供方用 `FakeProvider`，不碰网络）。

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

use crate::chat::ChatService;
use crate::chat::provider::{ChatProvider, FakeProvider};
use crate::config::{ChatConfig, ChatLanguage, ChatProviderKind, Config, RegistrationPolicy};
use crate::db::Db;
use crate::state::AppState;
use crate::update::settings::{Channel, Mode};

const PW: &str = "test-admin-pw";

struct Harness {
    app: Router,
    db: Db,
}

async fn harness(kind: ChatProviderKind) -> Harness {
    let root = std::env::temp_dir().join(format!("ch-admin-chat-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    let chat_cfg = ChatConfig {
        provider: kind,
        bot_token: None,
        relay: None,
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
        admin_password: Some(PW.into()),
        firebase: None,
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
            rate_per_ip_per_hour: 100,
            pending_max: 100,
            pending_expire_days: 14,
        },
        chat: chat_cfg.clone(),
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
    let provider: Option<Arc<dyn ChatProvider>> = (kind != ChatProviderKind::None)
        .then(|| Arc::new(FakeProvider::default()) as Arc<dyn ChatProvider>);
    let chat = ChatService::new(
        db.clone(),
        &chat_cfg,
        provider,
        crate::chat::AdminEnv {
            drive_manager: drive_manager.clone(),
            events: events.clone(),
            trash_retention_days: 7,
            public_base_url: "http://localhost".into(),
            updater: updater.clone(),
        },
    );
    let state = AppState {
        db: db.clone(),
        config,
        drive_manager,
        drive_id: "d".into(),
        events,
        activity,
        shutdown,
        firebase: crate::auth::firebase::FirebaseAuth::off(),
        updater,
        media: crate::services::media_service::MediaService::for_tests(Default::default()),
        chat,
    };
    Harness {
        app: crate::handlers::build_router(state),
        db,
    }
}

async fn call(
    h: &Harness,
    method: &str,
    path: &str,
    body: Option<Value>,
    password: Option<&str>,
    peer: &str,
) -> (u16, Value) {
    let mut req = Request::builder()
        .method(method)
        .uri(format!("/api/v1{path}"));
    if let Some(p) = password {
        req = req.header("x-admin-password", p);
    }
    let body = match body {
        Some(v) => {
            req = req.header(header::CONTENT_TYPE, "application/json");
            Body::from(v.to_string())
        }
        None => Body::empty(),
    };
    let mut req = req.body(body).unwrap();
    let peer: SocketAddr = format!("{peer}:50000").parse().unwrap();
    req.extensions_mut().insert(ConnectInfo(peer));
    let resp = h.app.clone().oneshot(req).await.unwrap();
    let status = resp.status().as_u16();
    let bytes = axum::body::to_bytes(resp.into_body(), 1 << 20)
        .await
        .unwrap();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

async fn admin(h: &Harness, method: &str, path: &str) -> (u16, Value) {
    call(h, method, path, None, Some(PW), "127.0.0.1").await
}

async fn insert_admin(db: &Db) {
    sqlx::query(
        "INSERT INTO admin_chat_identities (id, provider, sender_id, chat_id, label, paired_at) \
         VALUES ('a1', 'telegram', '42', '42', 'Ann', '2026-01-01T00:00:00+00:00')",
    )
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
async fn chat_endpoints_are_guarded() {
    let h = harness(ChatProviderKind::Telegram).await;
    for (m, p) in [
        ("POST", "/admin/chat/pairing"),
        ("GET", "/admin/chat"),
        ("POST", "/admin/chat/check"),
        ("DELETE", "/admin/chat/admins/x"),
    ] {
        assert_eq!(call(&h, m, p, None, None, "127.0.0.1").await.0, 401);
        assert_eq!(
            call(&h, m, p, None, Some("wrong"), "127.0.0.1").await.0,
            401
        );
        assert_eq!(call(&h, m, p, None, Some(PW), "8.8.8.8").await.0, 403);
    }
}

#[tokio::test]
async fn pairing_status_and_unpair_over_http() {
    let h = harness(ChatProviderKind::Telegram).await;

    let (s, body) = admin(&h, "POST", "/admin/chat/pairing").await;
    assert_eq!(s, 200);
    assert_eq!(body["data"]["code"].as_str().unwrap().len(), 8);
    assert!(body["data"]["expires_at"].is_string());
    // Telegram：没有加好友链接，也没有预填 `/pair` 的链接；管理员手动发 `/pair <code>`。
    assert_eq!(body["data"]["bot_username"], "fake_bot");
    assert_eq!(body["data"]["friend_link"], json!(null));
    assert_eq!(body["data"]["link"], json!(null));

    let (s, body) = admin(&h, "GET", "/admin/chat").await;
    assert_eq!(s, 200);
    assert_eq!(body["data"]["provider"], "telegram");
    assert_eq!(body["data"]["admins"], json!([]));
    assert_eq!(body["data"]["state"], "ok");
    assert_eq!(body["data"]["state_since"], json!(null));
    // Telegram 没有额度；其余新字段都有确定的值。
    let d = &body["data"];
    assert_eq!(d["quota"], json!(null));
    assert_eq!(
        (d["members_connected"].as_i64(), d["members_total"].as_i64()),
        (Some(0), Some(0))
    );
    assert_eq!(d["unreachable_members"], json!([]));
    assert!(d["last_checked_at"].is_null());
    // 机器人资料在签发配对码时取到并缓存。
    assert_eq!(
        (d["bot_username"].as_str(), d["agent_name"].as_str()),
        (Some("fake_bot"), Some("Fake Bot"))
    );

    insert_admin(&h.db).await;
    let (_, body) = admin(&h, "GET", "/admin/chat").await;
    assert_eq!(body["data"]["admins"][0]["label"], "Ann");
    assert_eq!(body["data"]["admins"][0]["masked_name"], "A***");
    assert_eq!(body["data"]["admins"][0]["unreachable"], false);
    sqlx::query("UPDATE admin_chat_identities SET unreachable_at = 'now' WHERE id = 'a1'")
        .execute(&h.db)
        .await
        .unwrap();
    let (_, body) = admin(&h, "GET", "/admin/chat").await;
    assert_eq!(body["data"]["admins"][0]["unreachable"], true);
    // 响应里不暴露提供方的 sender id。
    assert!(body["data"]["admins"][0].get("sender_id").is_none());

    assert_eq!(admin(&h, "DELETE", "/admin/chat/admins/nope").await.0, 404);
    let (s, body) = admin(&h, "DELETE", "/admin/chat/admins/a1").await;
    assert_eq!((s, body["data"]["label"].as_str()), (200, Some("Ann")));
    let (_, body) = admin(&h, "GET", "/admin/chat").await;
    assert_eq!(body["data"]["admins"], json!([]));
}

#[tokio::test]
async fn check_now_returns_the_status_and_is_refused_when_chat_is_disabled() {
    let h = harness(ChatProviderKind::Telegram).await;
    let (s, body) = admin(&h, "POST", "/admin/chat/check").await;
    assert_eq!(s, 200);
    assert_eq!(body["data"]["state"], "ok");
    assert!(
        body["data"]["last_checked_at"].is_string(),
        "核对过就有时间"
    );
    assert_eq!(body["data"]["quota"], json!(null));

    let h = harness(ChatProviderKind::None).await;
    assert_eq!(admin(&h, "POST", "/admin/chat/check").await.0, 409);
}

#[tokio::test]
async fn pairing_is_refused_when_chat_is_disabled() {
    let h = harness(ChatProviderKind::None).await;
    assert_eq!(admin(&h, "POST", "/admin/chat/pairing").await.0, 409);
    let (s, body) = admin(&h, "GET", "/admin/chat").await;
    assert_eq!(s, 200);
    assert_eq!(body["data"]["provider"], "none");
    assert_eq!(body["data"]["connected"], false);
    assert_eq!(body["data"]["state"], "off");
    assert_eq!(body["data"]["state_since"], json!(null));
}

#[tokio::test]
async fn registration_queues_a_masked_notification_for_paired_admins() {
    let h = harness(ChatProviderKind::Telegram).await;
    insert_admin(&h.db).await;

    // 已有配对管理员时不再引导批准（R-090）：两个申请都是 pending，都通知。
    for (name, email, want) in [
        ("first", "first@x.org", 202),
        ("second", "second@x.org", 202),
    ] {
        let (s, _) = call(
            &h,
            "POST",
            "/auth/register",
            Some(json!({"username": name, "password": "password123", "email": email})),
            None,
            "127.0.0.1",
        )
        .await;
        assert_eq!(s, want);
    }
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT state, text FROM chat_outbox WHERE kind = 'notify'")
            .fetch_all(&h.db)
            .await
            .unwrap();
    assert_eq!(rows.len(), 2);
    for (state, text) in &rows {
        assert_eq!(state, "queued");
        assert!(
            !text.contains("first@") && !text.contains("second@"),
            "{text}"
        );
    }
    assert!(rows.iter().any(|(_, t)| t.contains("s***@x.org")));
}

#[tokio::test]
async fn registration_mode_endpoints_are_guarded_validated_and_notify_admins() {
    let h = harness(ChatProviderKind::Telegram).await;
    insert_admin(&h.db).await;
    let put = |body: Value, pw: Option<&'static str>, peer: &'static str| {
        let h = &h;
        async move { call(h, "PUT", "/admin/registration", Some(body), pw, peer).await }
    };

    // 与其余 /admin/* 同一道守卫：缺口令 401、错口令 401、非内网 403。
    let body = json!({"mode": "closed"});
    assert_eq!(put(body.clone(), None, "127.0.0.1").await.0, 401);
    assert_eq!(put(body.clone(), Some("wrong"), "127.0.0.1").await.0, 401);
    assert_eq!(put(body.clone(), Some(PW), "8.8.8.8").await.0, 403);
    assert_eq!(
        call(&h, "GET", "/admin/registration", None, None, "127.0.0.1")
            .await
            .0,
        401
    );
    let notices = || async {
        sqlx::query_as::<_, (String,)>("SELECT text FROM chat_outbox WHERE kind = 'notice'")
            .fetch_all(&h.db)
            .await
            .unwrap()
    };
    assert!(notices().await.is_empty(), "被拒绝的请求不改模式也不发消息");

    // 取值校验。
    assert_eq!(
        put(json!({"mode": "everyone"}), Some(PW), "127.0.0.1")
            .await
            .0,
        422
    );

    // 未存储且已配对聊天管理员：所有者要审批，生效的是 approval（不是 open）。
    let (s, v) = admin(&h, "GET", "/admin/registration").await;
    assert_eq!((s, v["data"]["mode"].as_str()), (200, Some("approval")));

    let (s, v) = put(body, Some(PW), "127.0.0.1").await;
    assert_eq!((s, v["data"]["mode"].as_str()), (200, Some("closed")));
    let (_, v) = admin(&h, "GET", "/admin/registration").await;
    assert_eq!(v["data"]["mode"], "closed");
    assert_eq!(
        notices().await,
        vec![("Registration mode changed: approval -> closed".to_string(),)]
    );

    // 没有变化就不再打扰管理员。
    put(json!({"mode": "closed"}), Some(PW), "127.0.0.1").await;
    assert_eq!(notices().await.len(), 1);
}

// ---- 成员聊天绑定端点（R-091） ----

/// 以某个成员的 Bearer token 调用 `/me/chat*`。
async fn as_member(h: &Harness, method: &str, path: &str, token: Option<&str>) -> (u16, Value) {
    let mut req = Request::builder()
        .method(method)
        .uri(format!("/api/v1{path}"));
    if let Some(t) = token {
        req = req.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    let mut req = req.body(Body::empty()).unwrap();
    req.extensions_mut().insert(ConnectInfo(
        "127.0.0.1:50000".parse::<SocketAddr>().unwrap(),
    ));
    let resp = h.app.clone().oneshot(req).await.unwrap();
    let status = resp.status().as_u16();
    let bytes = axum::body::to_bytes(resp.into_body(), 1 << 20)
        .await
        .unwrap();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

/// 注册并拿到 token 与用户 id：首个账户按引导规则直接批准。
async fn first_member(h: &Harness) -> (String, String) {
    let (s, body) = call(
        h,
        "POST",
        "/auth/register",
        Some(json!({"username": "member1", "password": "password123", "email": "m1@x.org"})),
        None,
        "127.0.0.1",
    )
    .await;
    assert_eq!(s, 201);
    (
        body["data"]["token"].as_str().unwrap().to_string(),
        body["data"]["user"]["id"].as_str().unwrap().to_string(),
    )
}

#[tokio::test]
async fn member_chat_endpoints_require_login() {
    let h = harness(ChatProviderKind::Telegram).await;
    for (m, p) in [
        ("POST", "/me/chat/link"),
        ("GET", "/me/chat"),
        ("DELETE", "/me/chat"),
    ] {
        assert_eq!(as_member(&h, m, p, None).await.0, 401, "{m} {p}");
    }
}

#[tokio::test]
async fn member_chat_link_status_disconnect_over_http() {
    let h = harness(ChatProviderKind::Telegram).await;
    let (token, user_id) = first_member(&h).await;

    let (s, body) = as_member(&h, "GET", "/me/chat", Some(&token)).await;
    assert_eq!(s, 200);
    assert_eq!(
        body["data"],
        json!({"provider": "telegram", "configured": true, "linked": false, "chat_name": null, "linked_at": null, "unreachable": false,
               "bot_username": null, "agent_name": null, "state": "ok", "stage": null})
    );

    let (s, body) = as_member(&h, "POST", "/me/chat/link", Some(&token)).await;
    assert_eq!(s, 200);
    let d = &body["data"];
    assert_eq!(d["provider"], "telegram");
    assert_eq!(d["friend_link"], Value::Null);
    assert_eq!(d["bot_username"], "fake_bot");
    let code = d["code"].as_str().unwrap();
    // 有未用的码：Telegram 没有「加好友」这一步，直接是等码；机器人资料此时已缓存。
    let (_, st) = as_member(&h, "GET", "/me/chat", Some(&token)).await;
    assert_eq!(st["data"]["stage"], "awaiting_code");
    assert_eq!(
        (
            st["data"]["bot_username"].as_str(),
            st["data"]["agent_name"].as_str()
        ),
        (Some("fake_bot"), Some("Fake Bot"))
    );
    assert_eq!(code.len(), 8);
    assert_eq!(d["link"], format!("https://t.me/fake_bot?start={code}"));
    assert!(d["expires_at"].is_string());

    // 模拟机器人收到 /start：直接写绑定（聊天侧流程在 chat::flow_tests 覆盖）。
    sqlx::query(
        "INSERT INTO member_chat_links (user_id, provider, sender_id, chat_id, label, linked_at) \
         VALUES (?, 'telegram', '77', '77', 'Mia', '2026-01-01T00:00:00+00:00')",
    )
    .bind(&user_id)
    .execute(&h.db)
    .await
    .unwrap();
    let (_, body) = as_member(&h, "GET", "/me/chat", Some(&token)).await;
    assert_eq!(body["data"]["linked"], true);
    assert_eq!(body["data"]["chat_name"], "M***");
    assert!(body["data"].get("sender_id").is_none());

    let (s, body) = as_member(&h, "POST", "/me/chat/link", Some(&token)).await;
    assert_eq!(
        (s, body["error"]["code"].as_str()),
        (409, Some("CHAT_ALREADY_LINKED"))
    );

    let (s, body) = as_member(&h, "DELETE", "/me/chat", Some(&token)).await;
    assert_eq!((s, body["data"]["ok"].as_bool()), (200, Some(true)));
    let (_, body) = as_member(&h, "GET", "/me/chat", Some(&token)).await;
    assert_eq!(body["data"]["linked"], false);
}

#[tokio::test]
async fn member_chat_link_is_refused_when_chat_is_disabled() {
    let h = harness(ChatProviderKind::None).await;
    let (token, _) = first_member(&h).await;
    let (s, body) = as_member(&h, "GET", "/me/chat", Some(&token)).await;
    assert_eq!(
        (s, body["data"]["configured"].as_bool()),
        (200, Some(false))
    );
    let (s, body) = as_member(&h, "POST", "/me/chat/link", Some(&token)).await;
    assert_eq!(
        (s, body["error"]["code"].as_str()),
        (409, Some("CHAT_NOT_CONFIGURED"))
    );
}

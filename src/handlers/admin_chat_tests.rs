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
use crate::config::{ChatConfig, ChatLanguage, Config, RegistrationPolicy};
use crate::db::Db;
use crate::models::chat::ChatApp;
use crate::state::AppState;
use crate::update::settings::{Channel, Mode};

const PW: &str = "test-admin-pw";

struct Harness {
    app: Router,
    db: Db,
}

async fn harness(apps: &[ChatApp]) -> Harness {
    let root = std::env::temp_dir().join(format!("ch-admin-chat-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    let chat_cfg = ChatConfig {
        telegram_bot_token: None,
        line: None,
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
    let providers: Vec<(ChatApp, Arc<dyn ChatProvider>)> = apps
        .iter()
        .map(|app| {
            (
                *app,
                Arc::new(FakeProvider::default()) as Arc<dyn ChatProvider>,
            )
        })
        .collect();
    let chat = ChatService::new(
        db.clone(),
        &chat_cfg,
        providers,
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
        public_archives: std::sync::Arc::new(tokio::sync::Semaphore::new(
            crate::services::archive_service::MAX_PUBLIC_ARCHIVES,
        )),
        public_thumbnails: Default::default(),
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

/// 为某个应用签发配对码。
async fn pairing(h: &Harness, app: &str) -> (u16, Value) {
    call(
        h,
        "POST",
        "/admin/chat/pairing",
        Some(json!({"app": app})),
        Some(PW),
        "127.0.0.1",
    )
    .await
}

/// 某个应用在 `GET /admin/chat` 里的那一项。
async fn app_status(h: &Harness, app: &str) -> Value {
    let (s, body) = admin(h, "GET", "/admin/chat").await;
    assert_eq!(s, 200);
    body["data"]["apps"]
        .as_array()
        .unwrap()
        .iter()
        .find(|a| a["app"] == app)
        .cloned()
        .unwrap()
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
    let h = harness(&[ChatApp::Telegram]).await;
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
    let h = harness(&[ChatApp::Telegram]).await;

    let (s, body) = pairing(&h, "telegram").await;
    assert_eq!(s, 200);
    assert_eq!(body["data"]["app"], "telegram");
    assert_eq!(body["data"]["code"].as_str().unwrap().len(), 8);
    assert!(body["data"]["expires_at"].is_string());
    // Telegram：没有加好友链接，也没有预填 `/pair` 的链接；管理员手动发 `/pair <code>`。
    assert_eq!(body["data"]["bot_username"], "fake_bot");
    assert_eq!(body["data"]["friend_link"], json!(null));
    assert_eq!(body["data"]["link"], json!(null));
    // 没启用的 LINE：不能签发配对码。
    assert_eq!(pairing(&h, "line").await.0, 409);

    // 每个已知应用一项，固定顺序；没配密钥的 LINE 是 off。
    let (_, body) = admin(&h, "GET", "/admin/chat").await;
    let apps: Vec<&str> = body["data"]["apps"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["app"].as_str().unwrap())
        .collect();
    assert_eq!(apps, ["telegram", "line"]);
    assert_eq!(body["data"]["members_total"], 0);
    let line = app_status(&h, "line").await;
    assert_eq!(
        (line["enabled"].as_bool(), line["state"].as_str()),
        (Some(false), Some("off"))
    );
    assert_eq!(line["quota"], json!(null));

    let d = app_status(&h, "telegram").await;
    assert_eq!(d["enabled"], true);
    assert_eq!(d["admins"], json!([]));
    assert_eq!(d["state"], "ok");
    assert_eq!(d["state_since"], json!(null));
    // Telegram 没有额度；其余新字段都有确定的值。
    assert_eq!(d["quota"], json!(null));
    assert_eq!(d["members_connected"], 0);
    assert_eq!(d["unreachable_members"], json!([]));
    assert!(d["last_checked_at"].is_null());
    // 机器人资料在签发配对码时取到并缓存。
    assert_eq!(
        (d["bot_username"].as_str(), d["agent_name"].as_str()),
        (Some("fake_bot"), Some("Fake Bot"))
    );

    insert_admin(&h.db).await;
    let d = app_status(&h, "telegram").await;
    assert_eq!(d["admins"][0]["label"], "Ann");
    assert_eq!(d["admins"][0]["masked_name"], "A***");
    assert_eq!(d["admins"][0]["unreachable"], false);
    sqlx::query("UPDATE admin_chat_identities SET unreachable_at = 'now' WHERE id = 'a1'")
        .execute(&h.db)
        .await
        .unwrap();
    let d = app_status(&h, "telegram").await;
    assert_eq!(d["admins"][0]["unreachable"], true);
    // 响应里不暴露提供方的 sender id。
    assert!(d["admins"][0].get("sender_id").is_none());

    assert_eq!(admin(&h, "DELETE", "/admin/chat/admins/nope").await.0, 404);
    let (s, body) = admin(&h, "DELETE", "/admin/chat/admins/a1").await;
    assert_eq!(
        (
            s,
            body["data"]["label"].as_str(),
            body["data"]["app"].as_str()
        ),
        (200, Some("Ann"), Some("telegram"))
    );
    assert_eq!(app_status(&h, "telegram").await["admins"], json!([]));
}

#[tokio::test]
async fn an_app_without_keys_is_off_but_keeps_its_pairings() {
    // LINE 的配对留在库里，但这个盒子没配 LINE 的密钥：状态说 off，管理员仍然列出，不会往里发任何东西。
    let h = harness(&[ChatApp::Telegram]).await;
    sqlx::query(
        "INSERT INTO admin_chat_identities (id, provider, sender_id, chat_id, label, paired_at) \
         VALUES ('l1', 'line', 'U1', 'U1', 'Lin', '2026-01-01T00:00:00+00:00')",
    )
    .execute(&h.db)
    .await
    .unwrap();
    let line = app_status(&h, "line").await;
    assert_eq!(line["enabled"], false);
    assert_eq!(line["state"], "off");
    assert_eq!(line["admins"][0]["label"], "Lin");
    assert_eq!(app_status(&h, "telegram").await["admins"], json!([]));
}

#[tokio::test]
async fn check_now_returns_the_status_and_is_refused_when_the_app_is_disabled() {
    let h = harness(&[ChatApp::Telegram]).await;
    let (s, body) = admin(&h, "POST", "/admin/chat/check").await;
    assert_eq!(s, 200);
    assert!(app_status(&h, "telegram").await["last_checked_at"].is_string());
    assert_eq!(body["data"]["apps"][0]["state"], "ok");
    // 指定应用：启用的可以，没启用的 409。
    assert_eq!(
        admin(&h, "POST", "/admin/chat/check?app=telegram").await.0,
        200
    );
    assert_eq!(admin(&h, "POST", "/admin/chat/check?app=line").await.0, 409);

    let h = harness(&[]).await;
    assert_eq!(admin(&h, "POST", "/admin/chat/check").await.0, 409);
}

#[tokio::test]
async fn pairing_is_refused_when_no_app_is_enabled() {
    let h = harness(&[]).await;
    assert_eq!(pairing(&h, "telegram").await.0, 409);
    let (s, body) = admin(&h, "GET", "/admin/chat").await;
    assert_eq!(s, 200);
    for app in body["data"]["apps"].as_array().unwrap() {
        assert_eq!(
            (
                app["enabled"].as_bool(),
                app["state"].as_str(),
                app["connected"].as_bool()
            ),
            (Some(false), Some("off"), Some(false))
        );
        assert_eq!(app["state_since"], json!(null));
    }
}

#[tokio::test]
async fn registration_queues_a_masked_notification_for_paired_admins() {
    let h = harness(&[ChatApp::Telegram]).await;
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
    let h = harness(&[ChatApp::Telegram]).await;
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
async fn as_member(
    h: &Harness,
    method: &str,
    path: &str,
    token: Option<&str>,
    body: Option<Value>,
) -> (u16, Value) {
    let mut req = Request::builder()
        .method(method)
        .uri(format!("/api/v1{path}"));
    if let Some(t) = token {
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
    let h = harness(&[ChatApp::Telegram]).await;
    for (m, p) in [
        ("POST", "/me/chat/link"),
        ("GET", "/me/chat"),
        ("DELETE", "/me/chat/telegram"),
    ] {
        assert_eq!(as_member(&h, m, p, None, None).await.0, 401, "{m} {p}");
    }
}

/// `GET /me/chat` 里某个应用的那一项。
fn member_app<'a>(body: &'a Value, app: &str) -> &'a Value {
    body["data"]["apps"]
        .as_array()
        .unwrap()
        .iter()
        .find(|a| a["app"] == app)
        .unwrap()
}

#[tokio::test]
async fn member_chat_link_status_disconnect_over_http() {
    let h = harness(&[ChatApp::Telegram]).await;
    let (token, user_id) = first_member(&h).await;
    let link = |app: &'static str| {
        let (h, token) = (&h, token.clone());
        async move {
            as_member(
                h,
                "POST",
                "/me/chat/link",
                Some(&token),
                Some(json!({"app": app})),
            )
            .await
        }
    };

    let (s, body) = as_member(&h, "GET", "/me/chat", Some(&token), None).await;
    assert_eq!(s, 200);
    assert_eq!(body["data"]["all_unreachable"], false);
    assert_eq!(
        member_app(&body, "telegram"),
        &json!({"app": "telegram", "enabled": true, "linked": false, "chat_name": null, "linked_at": null,
                "unreachable": false, "bot_username": null, "agent_name": null, "state": "ok", "stage": null,
                "quota_warning": null})
    );
    let line = member_app(&body, "line");
    assert_eq!(
        (line["enabled"].as_bool(), line["state"].as_str()),
        (Some(false), Some("off"))
    );

    let (s, body) = link("telegram").await;
    assert_eq!(s, 200);
    let d = &body["data"];
    assert_eq!(d["app"], "telegram");
    assert_eq!(d["friend_link"], Value::Null);
    assert_eq!(d["bot_username"], "fake_bot");
    let code = d["code"].as_str().unwrap();
    // 有未用的码：Telegram 没有「加好友」这一步，直接是等码；机器人资料此时已缓存。
    let (_, st) = as_member(&h, "GET", "/me/chat", Some(&token), None).await;
    let tg = member_app(&st, "telegram");
    assert_eq!(tg["stage"], "awaiting_code");
    assert_eq!(
        (tg["bot_username"].as_str(), tg["agent_name"].as_str()),
        (Some("fake_bot"), Some("Fake Bot"))
    );
    assert_eq!(code.len(), 8);
    assert_eq!(d["link"], format!("https://t.me/fake_bot?start={code}"));
    assert!(d["expires_at"].is_string());

    // 没启用的 LINE 不能签发绑定码。
    let (s, body) = link("line").await;
    assert_eq!(
        (s, body["error"]["code"].as_str()),
        (409, Some("CHAT_NOT_CONFIGURED"))
    );

    // 模拟机器人收到 /start：直接写绑定（聊天侧流程在 chat::flow_tests 覆盖）。
    sqlx::query(
        "INSERT INTO member_app_links (user_id, app, sender_id, chat_id, label, linked_at) \
         VALUES (?, 'telegram', '77', '77', 'Mia', '2026-01-01T00:00:00+00:00')",
    )
    .bind(&user_id)
    .execute(&h.db)
    .await
    .unwrap();
    let (_, body) = as_member(&h, "GET", "/me/chat", Some(&token), None).await;
    let tg = member_app(&body, "telegram");
    assert_eq!(
        (tg["linked"].as_bool(), tg["chat_name"].as_str()),
        (Some(true), Some("M***"))
    );
    assert!(tg.get("sender_id").is_none());

    let (s, body) = link("telegram").await;
    assert_eq!(
        (s, body["error"]["code"].as_str()),
        (409, Some("CHAT_ALREADY_LINKED"))
    );

    // 不认识的应用名：400；解除是幂等的。
    assert_eq!(
        as_member(&h, "DELETE", "/me/chat/signal", Some(&token), None)
            .await
            .0,
        400
    );
    let (s, body) = as_member(&h, "DELETE", "/me/chat/telegram", Some(&token), None).await;
    assert_eq!((s, body["data"]["ok"].as_bool()), (200, Some(true)));
    let (_, body) = as_member(&h, "GET", "/me/chat", Some(&token), None).await;
    assert_eq!(member_app(&body, "telegram")["linked"], false);
    assert_eq!(
        as_member(&h, "DELETE", "/me/chat/telegram", Some(&token), None)
            .await
            .0,
        200
    );
}

#[tokio::test]
async fn member_chat_link_is_refused_when_the_app_is_disabled() {
    let h = harness(&[]).await;
    let (token, _) = first_member(&h).await;
    let (s, body) = as_member(&h, "GET", "/me/chat", Some(&token), None).await;
    assert_eq!(s, 200);
    assert!(
        body["data"]["apps"]
            .as_array()
            .unwrap()
            .iter()
            .all(|a| a["enabled"] == false)
    );
    let (s, body) = as_member(
        &h,
        "POST",
        "/me/chat/link",
        Some(&token),
        Some(json!({"app": "telegram"})),
    )
    .await;
    assert_eq!(
        (s, body["error"]["code"].as_str()),
        (409, Some("CHAT_NOT_CONFIGURED"))
    );
}

#[tokio::test]
async fn admin_removes_one_apps_link_and_the_account_list_shows_each() {
    let h = harness(&[ChatApp::Telegram]).await;
    let (_, user_id) = first_member(&h).await;
    for (app, sender) in [("telegram", "77"), ("line", "U77")] {
        sqlx::query(
            "INSERT INTO member_app_links (user_id, app, sender_id, chat_id, label, linked_at) \
             VALUES (?, ?, ?, ?, 'Mia', '2026-01-01T00:00:00+00:00')",
        )
        .bind(&user_id)
        .bind(app)
        .bind(sender)
        .bind(sender)
        .execute(&h.db)
        .await
        .unwrap();
    }
    let (_, body) = admin(&h, "GET", "/admin/users").await;
    let user = &body["data"]["items"][0];
    assert_eq!(
        user["chat_links"],
        json!([{"app": "line", "unreachable": false}, {"app": "telegram", "unreachable": false}])
    );

    let path = format!("/admin/users/{user_id}/chat");
    assert_eq!(admin(&h, "DELETE", &format!("{path}/signal")).await.0, 400);
    let (s, body) = admin(&h, "DELETE", &format!("{path}/telegram")).await;
    assert_eq!(
        (
            s,
            body["data"]["app"].as_str(),
            body["data"]["was_linked"].as_bool()
        ),
        (200, Some("telegram"), Some(true))
    );
    let (_, body) = admin(&h, "GET", "/admin/users").await;
    assert_eq!(
        body["data"]["items"][0]["chat_links"],
        json!([{"app": "line", "unreachable": false}]),
        "只解除了 Telegram"
    );
    let (_, body) = admin(&h, "DELETE", &format!("{path}/telegram")).await;
    assert_eq!(body["data"]["was_linked"], false, "幂等");
}

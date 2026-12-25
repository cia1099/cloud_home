//! LINE 提供方的测试：本地假 LINE API + 假中继（axum 监听 127.0.0.1 随机端口），不碰外网。
//! 提供方无关的故障场景直接复用 `chat::error_tests`（同一套 R-119 断言）。

use std::collections::{HashSet, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::{Value, json};

use super::*;
use crate::chat::ChatService;
use crate::chat::error_tests::*;
use crate::chat::flow_tests::{admin_env, app_status, member_app, pending_user};
use crate::chat::provider::{ChatProvider, FaultInjector};
use crate::config::{AlertConfig, ChatConfig, ChatLanguage};
use crate::db::{Db, test_pool};
use crate::models::chat::ChatApp;
use crate::services::user_service;

const TOKEN: &str = "line-token-SECRET";
const RELAY_KEY: &str = "relay-key-SECRET";

#[derive(Default)]
struct Inner {
    fault: Option<ErrorKind>,
    blocked: HashSet<String>,
    calls: usize,
    /// 推送的消息：(收件人, 消息对象)。
    pushes: Vec<(String, Value)>,
    /// 中继里待取的事件：(游标, 事件)。
    events: VecDeque<(u64, Value)>,
    next_cursor: u64,
    /// 最近一次轮询带来的 `after`（即确认）。
    last_after: Option<String>,
    /// 假的每月额度：(上限，None 为无上限；本月已用)。
    quota: (Option<i64>, i64),
}

#[derive(Clone, Default)]
struct Fake(Arc<Mutex<Inner>>);

impl Fake {
    /// 往中继里放一条事件。
    fn event(&self, mut ev: Value) {
        let mut g = self.0.lock().unwrap();
        g.next_cursor += 1;
        ev["id"] = json!(format!("ev{}", g.next_cursor));
        let c = g.next_cursor;
        g.events.push_back((c, ev));
    }

    fn text(&self, user: &str, text: &str) {
        self.event(
            json!({"type":"message","user_id":user,"chat_type":"user","chat_id":user,"text":text}),
        );
    }

    fn set_quota(&self, limit: Option<i64>, used: i64) {
        self.0.lock().unwrap().quota = (limit, used);
    }

    fn pushes(&self) -> Vec<(String, Value)> {
        self.0.lock().unwrap().pushes.clone()
    }
}

impl FaultInjector for Fake {
    fn fail_all(&self, kind: Option<ErrorKind>) {
        self.0.lock().unwrap().fault = kind;
    }

    fn block_chat(&self, chat: &str, blocked: bool) {
        let mut g = self.0.lock().unwrap();
        if blocked {
            g.blocked.insert(chat.into());
        } else {
            g.blocked.remove(chat);
        }
    }

    fn calls(&self) -> usize {
        self.0.lock().unwrap().calls
    }
}

/// 记一次调用并按注入的故障返回 LINE / 中继风格的失败响应。
fn enter(f: &Fake, headers: &HeaderMap, relay: bool) -> Option<Response> {
    let want = if relay { RELAY_KEY } else { TOKEN };
    let ok = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v == format!("Bearer {want}"));
    let mut g = f.0.lock().unwrap();
    g.calls += 1;
    if !ok {
        return Some(
            (
                StatusCode::UNAUTHORIZED,
                Json(json!({"message":"Authentication failed"})),
            )
                .into_response(),
        );
    }
    match g.fault {
        Some(ErrorKind::CredentialsRejected) => Some((
            StatusCode::UNAUTHORIZED,
            Json(json!({"message":"Authentication failed due to the following reason: invalid token"})),
        )
            .into_response()),
        Some(ErrorKind::Temporary { retry_after: Some(d) }) => Some((
            StatusCode::TOO_MANY_REQUESTS,
            [("retry-after", d.as_secs().to_string())],
            Json(json!({"message":"rate limit"})),
        )
            .into_response()),
        Some(_) => Some((StatusCode::SERVICE_UNAVAILABLE, Json(json!({"message":"down"}))).into_response()),
        None => None,
    }
}

async fn info(State(f): State<Fake>, h: HeaderMap) -> Response {
    if let Some(r) = enter(&f, &h, false) {
        return r;
    }
    Json(json!({"userId":"Ubot","basicId":"@cloudhome","displayName":"Cloud Home"})).into_response()
}

async fn quota(State(f): State<Fake>, h: HeaderMap) -> Response {
    if let Some(r) = enter(&f, &h, false) {
        return r;
    }
    match f.0.lock().unwrap().quota.0 {
        Some(n) => Json(json!({"type":"limited","value":n})),
        None => Json(json!({"type":"none"})),
    }
    .into_response()
}

async fn consumption(State(f): State<Fake>, h: HeaderMap) -> Response {
    if let Some(r) = enter(&f, &h, false) {
        return r;
    }
    Json(json!({"totalUsage": f.0.lock().unwrap().quota.1})).into_response()
}

async fn profile(State(f): State<Fake>, h: HeaderMap, Path(id): Path<String>) -> Response {
    if let Some(r) = enter(&f, &h, false) {
        return r;
    }
    Json(json!({"displayName": format!("Name-{id}")})).into_response()
}

async fn push(State(f): State<Fake>, h: HeaderMap, Json(body): Json<Value>) -> Response {
    if let Some(r) = enter(&f, &h, false) {
        return r;
    }
    let to = body["to"].as_str().unwrap_or_default().to_string();
    let mut g = f.0.lock().unwrap();
    if g.blocked.contains(&to) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({"message":"Failed to send messages"})),
        )
            .into_response();
    }
    let n = g.pushes.len() + 1;
    g.pushes.push((to, body["messages"][0].clone()));
    Json(json!({"sentMessages":[{"id": n.to_string()}]})).into_response()
}

async fn updates(
    State(f): State<Fake>,
    h: HeaderMap,
    Query(q): Query<std::collections::HashMap<String, String>>,
) -> Response {
    if let Some(r) = enter(&f, &h, true) {
        return r;
    }
    let after: u64 = q["after"].parse().unwrap_or(0);
    let batch = {
        let mut g = f.0.lock().unwrap();
        g.last_after = Some(q["after"].clone());
        g.events.retain(|(c, _)| *c > after); // 游标即确认
        let evs: Vec<Value> = g.events.iter().map(|(_, e)| e.clone()).collect();
        let cursor = g.events.back().map_or(after, |(c, _)| *c);
        (evs, cursor)
    };
    if batch.0.is_empty() {
        // 像真实的长轮询一样让出执行权。
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    Json(json!({"cursor": batch.1.to_string(), "events": batch.0})).into_response()
}

async fn serve(f: &Fake) -> String {
    let app = Router::new()
        .route("/v2/bot/info", get(info))
        .route("/v2/bot/profile/{id}", get(profile))
        .route("/v2/bot/message/push", post(push))
        .route("/v2/bot/message/quota", get(quota))
        .route("/v2/bot/message/quota/consumption", get(consumption))
        .route("/updates", get(updates))
        .with_state(f.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    base
}

struct H {
    svc: ChatService,
    fake: Fake,
    db: Db,
    provider: Arc<LineProvider>,
}

async fn harness() -> H {
    let fake = Fake::default();
    let base = serve(&fake).await;
    let db = test_pool().await;
    let relay = RelayConfig {
        url: base.clone(),
        key: RELAY_KEY.into(),
    };
    let provider = Arc::new(LineProvider::new(&base, TOKEN, &relay).unwrap());
    let cfg = ChatConfig {
        telegram_bot_token: None,
        line: None,
        language: ChatLanguage::En,
        mask_identifiers: true,
        alerts: AlertConfig::default(),
    };
    let (env, _mount) = admin_env(&db, false).await;
    let svc = ChatService::new(
        db.clone(),
        &cfg,
        vec![(ChatApp::Line, provider.clone() as Arc<dyn ChatProvider>)],
        env,
    );
    H {
        svc,
        fake,
        db,
        provider,
    }
}

// ---- R-119 的提供方无关场景（与 Telegram 的假提供方共用同一套断言） ----

#[tokio::test]
async fn line_credentials_rejected() {
    let h = harness().await;
    scenario_credentials_rejected(&h.svc, ChatApp::Line, &h.db, &h.fake).await;
}

#[tokio::test]
async fn line_credentials_rejected_on_send_pauses_outbox() {
    let h = harness().await;
    scenario_credentials_rejected_on_send_pauses_outbox(&h.svc, ChatApp::Line, &h.db, &h.fake)
        .await;
}

#[tokio::test]
async fn line_temporary_backs_off_and_logs_once() {
    let h = harness().await;
    scenario_temporary_backs_off_and_logs_once(&h.svc, ChatApp::Line, &h.fake).await;
}

#[tokio::test]
async fn line_unreachable_admin_is_flagged_and_cleared() {
    let h = harness().await;
    scenario_unreachable_admin_is_flagged_and_cleared(&h.svc, ChatApp::Line, &h.db, &h.fake).await;
}

#[tokio::test]
async fn line_unreachable_member_keeps_link_and_approval() {
    let h = harness().await;
    scenario_unreachable_member_keeps_link_and_approval(&h.svc, ChatApp::Line, &h.db, &h.fake)
        .await;
}

// ---- classify ----

#[test]
fn classify_maps_line_errors_to_kinds() {
    let temp = ErrorKind::Temporary { retry_after: None };
    assert_eq!(
        classify(401, "", false, None),
        ErrorKind::CredentialsRejected
    );
    assert_eq!(
        classify(401, "", true, None),
        ErrorKind::CredentialsRejected
    );
    // 403：针对收件人的调用才是「对方屏蔽 / 未加好友」；非收件人调用（info、额度）是暂时性故障。
    assert_eq!(
        classify(403, "", true, None),
        ErrorKind::RecipientUnreachable
    );
    assert_eq!(classify(403, "", false, None), temp);
    assert_eq!(
        classify(
            400,
            "The property, 'to', in the request body is invalid",
            true,
            None
        ),
        ErrorKind::RecipientUnreachable
    );
    assert_eq!(classify(400, "other", true, None), temp);
    assert_eq!(
        classify(429, "", true, Some(Duration::from_secs(7))),
        ErrorKind::Temporary {
            retry_after: Some(Duration::from_secs(7))
        }
    );
    assert_eq!(classify(500, "", true, None), temp);
    assert_eq!(
        classify_relay(401, "", None),
        ErrorKind::CredentialsRejected
    );
    assert_eq!(classify_relay(502, "", None), temp);
}

// ---- 文本解析 ----

#[test]
fn parses_commands_and_bare_link_codes() {
    assert_eq!(
        parse_text("/pair ab12"),
        Some(("pair".into(), "ab12".into()))
    );
    assert_eq!(
        parse_text("/Pending"),
        Some(("pending".into(), String::new()))
    );
    // 成员把绑定码当普通消息发来：大小写、空格、连字符都忽略。
    assert_eq!(
        parse_text("abcd-2345"),
        Some(("start".into(), "ABCD2345".into()))
    );
    assert_eq!(
        parse_text(" ABCD 2345 "),
        Some(("start".into(), "ABCD2345".into()))
    );
    // 普通聊天文字一律丢弃。
    assert_eq!(parse_text("hello"), None);
    assert_eq!(parse_text("hello there!"), None);
    assert_eq!(parse_text("thanks a lot"), None);
}

#[test]
fn line_message_is_text_without_buttons_and_flex_with_postbacks() {
    let plain = line_message(&Message::text("hi"));
    assert_eq!(plain, json!({"type":"text","text":"hi"}));
    let m = Message {
        text: "Alice asked".into(),
        buttons: vec![
            crate::chat::provider::Button {
                label: "Approve".into(),
                token: "t1".into(),
            },
            crate::chat::provider::Button {
                label: "Reject".into(),
                token: "t2".into(),
            },
        ],
    };
    let v = line_message(&m);
    assert_eq!(v["type"], "flex");
    assert_eq!(v["altText"], "Alice asked");
    let btns = &v["contents"]["footer"]["contents"];
    assert_eq!(
        btns[0]["action"],
        json!({"type":"postback","label":"Approve","data":"t1"})
    );
    assert_eq!(btns[1]["action"]["data"], "t2");
    let long = "x".repeat(6000);
    assert_eq!(
        line_message(&Message::text(&long))["text"]
            .as_str()
            .unwrap()
            .chars()
            .count(),
        TEXT_MAX
    );
}

// ---- 提供方的 HTTP 映射 ----

#[tokio::test]
async fn send_and_edit_push_and_edit_degrades_to_follow_up() {
    let h = harness().await;
    let r = h.provider.send("U1", &Message::text("one")).await.unwrap();
    assert_eq!(
        r,
        MessageRef {
            chat: "U1".into(),
            id: "1".into()
        }
    );
    // LINE 不能编辑：edit 在同一会话里发一条跟进消息。
    h.provider.edit(&r, &Message::text("two")).await.unwrap();
    let pushes = h.fake.pushes();
    assert_eq!(pushes.len(), 2);
    assert_eq!(
        pushes[1],
        ("U1".into(), json!({"type":"text","text":"two"}))
    );
    h.provider.ack_button("").await.unwrap();
}

#[tokio::test]
async fn blocked_recipient_maps_to_unreachable_and_bad_token_to_rejected() {
    let h = harness().await;
    h.fake.block_chat("U9", true);
    let e = h
        .provider
        .send("U9", &Message::text("x"))
        .await
        .unwrap_err();
    assert_eq!(e.kind, ErrorKind::RecipientUnreachable);
    h.fake.fail_all(Some(ErrorKind::CredentialsRejected));
    let e = h.provider.check_credentials().await.unwrap_err();
    assert_eq!(e.kind, ErrorKind::CredentialsRejected);
    // 令牌与中继密钥不出现在错误文本里。
    assert!(!e.message.contains("SECRET"));
}

#[tokio::test]
async fn relay_key_rejected_is_credentials_rejected() {
    let h = harness().await;
    let base = h.provider.relay_url.clone();
    let wrong = RelayConfig {
        url: base.clone(),
        key: "wrong".into(),
    };
    let p = LineProvider::new(&base, TOKEN, &wrong).unwrap();
    assert_eq!(
        p.next_updates().await.unwrap_err().kind,
        ErrorKind::CredentialsRejected
    );
    assert_eq!(
        p.check_credentials().await.unwrap_err().kind,
        ErrorKind::CredentialsRejected
    );
}

#[tokio::test]
async fn member_links_use_basic_id_and_prefill_the_code() {
    let h = harness().await;
    let l = h.provider.member_links("ABCD2345").await.unwrap();
    assert_eq!(l.bot_username, "cloudhome");
    assert_eq!(l.link, "https://line.me/R/oaMessage/@cloudhome/?ABCD2345");
    assert_eq!(
        l.friend_link.as_deref(),
        Some("https://line.me/R/ti/p/@cloudhome")
    );
    // basic id 只取一次。
    let calls = h.fake.calls();
    h.provider.member_links("ZZZZ2222").await.unwrap();
    assert_eq!(h.fake.calls(), calls);
}

#[tokio::test]
async fn polling_normalizes_events_and_the_cursor_acknowledges() {
    let h = harness().await;
    h.fake.text("U1", "/pending");
    h.fake.event(
        json!({"type":"postback","user_id":"U1","chat_type":"user","chat_id":"U1","data":"tok"}),
    );
    h.fake.event(
        json!({"type":"message","user_id":"U2","chat_type":"group","chat_id":"C9","text":"/help"}),
    );
    h.fake
        .event(json!({"type":"follow","user_id":"U3","chat_type":"user","chat_id":"U3"}));
    h.fake.text("U4", "just chatting");
    let got = h.provider.next_updates().await.unwrap();
    assert_eq!(got.len(), 4, "普通文字被丢弃，follow 成为 Friend 更新");
    assert!(
        matches!(&got[0], Update::Command { from, name, .. } if from.id == "U1" && from.private && name == "pending")
    );
    assert!(
        matches!(&got[1], Update::ButtonPress { token, message, .. } if token == "tok" && message.chat == "U1")
    );
    assert!(matches!(&got[2], Update::Command { from, .. } if !from.private && from.chat == "C9"));
    assert!(
        matches!(&got[3], Update::Friend { from, following: true } if from.id == "U3" && from.private)
    );
    // 下一次轮询带回游标 = 确认，中继随即清掉这些事件。
    assert!(h.provider.next_updates().await.unwrap().is_empty());
    assert_eq!(h.fake.0.lock().unwrap().last_after.as_deref(), Some("5"));
    assert!(h.fake.0.lock().unwrap().events.is_empty());
}

// ---- 端到端：配对、审批按钮、成员绑定 ----

/// 取最近一次推给某会话的 flex 消息上的 (批准, 拒绝) postback data。
fn flex_tokens(h: &H, chat: &str) -> (String, String) {
    let pushes = h.fake.pushes();
    let (_, m) = pushes
        .iter()
        .rev()
        .find(|(c, m)| c == chat && m["type"] == "flex")
        .expect("应收到带按钮的 flex 消息");
    let b = &m["contents"]["footer"]["contents"];
    (
        b[0]["action"]["data"].as_str().unwrap().to_string(),
        b[1]["action"]["data"].as_str().unwrap().to_string(),
    )
}

#[tokio::test]
async fn pair_text_then_postback_approves_a_registration() {
    let h = harness().await;
    let code = h.svc.create_pairing_code(ChatApp::Line).await.unwrap().code;
    h.fake.text("U1", &format!("/pair {code}"));
    h.svc.poll_step(ChatApp::Line).await;
    let status = app_status(&h.svc, ChatApp::Line).await;
    assert_eq!(status.admins.len(), 1);
    assert_eq!(status.admins[0].label, "Name-U1", "显示名来自 LINE profile");
    assert!(
        h.fake
            .pushes()
            .iter()
            .any(|(c, m)| c == "U1" && m["type"] == "text")
    );

    let u = pending_user(&h.db, "Alice", "alice@gmail.com").await;
    h.svc.notify_registration(&u).await;
    h.svc.deliver_due().await;
    let (approve, _reject) = flex_tokens(&h, "U1");

    h.fake.event(
        json!({"type":"postback","user_id":"U1","chat_type":"user","chat_id":"U1","data":approve}),
    );
    h.svc.poll_step(ChatApp::Line).await;
    let after = user_service::get(&h.db, &u.id).await.unwrap();
    assert_eq!(after.approval_status, "approved");
    let last = h.fake.pushes().pop().unwrap();
    assert!(
        last.1["text"].as_str().unwrap().contains("✅ Approved by"),
        "决定后的「编辑」降级成跟进消息：{last:?}"
    );
}

#[tokio::test]
async fn postback_from_a_stranger_does_nothing() {
    let h = harness().await;
    let code = h.svc.create_pairing_code(ChatApp::Line).await.unwrap().code;
    h.fake.text("U1", &format!("/pair {code}"));
    h.svc.poll_step(ChatApp::Line).await;
    let u = pending_user(&h.db, "Alice", "alice@gmail.com").await;
    h.svc.notify_registration(&u).await;
    h.svc.deliver_due().await;
    let (approve, _) = flex_tokens(&h, "U1");
    h.fake.event(json!({"type":"postback","user_id":"U666","chat_type":"user","chat_id":"U666","data":approve}));
    h.svc.poll_step(ChatApp::Line).await;
    let after = user_service::get(&h.db, &u.id).await.unwrap();
    assert_eq!(after.approval_status, "pending");
}

#[tokio::test]
async fn member_links_by_sending_the_code_as_a_plain_message() {
    let h = harness().await;
    let user = crate::chat::flow_tests::active_user(&h.db, "Bob", "bob@gmail.com").await;
    let link = h
        .svc
        .create_member_link(&user.id, ChatApp::Line)
        .await
        .unwrap();
    assert_eq!(link.app, ChatApp::Line);
    assert_eq!(
        link.friend_link.as_deref(),
        Some("https://line.me/R/ti/p/@cloudhome")
    );
    assert_eq!(
        link.link,
        format!("https://line.me/R/oaMessage/@cloudhome/?{}", link.code)
    );
    h.fake.text("U7", &link.code.to_ascii_lowercase());
    h.svc.poll_step(ChatApp::Line).await;
    let st = member_app(&h.svc, &user.id, ChatApp::Line).await;
    assert!(st.linked);
    assert!(st.enabled);
}

// ---- 与中继共用的事件夹具 ----

/// `relay/line/fixtures/events.json` 同时被中继的测试（webhook 归一成 `event`）和这里读取：
/// 这里把同样的 `event` 当作中继的响应交给提供方，核对它认得每个字段、转成的 `Update` 与夹具一致，
/// 所以中继改了事件形状而盒子没跟上（或反过来）时两边的测试会一起失败。
#[tokio::test]
async fn relay_fixture_events_parse_into_the_expected_updates() {
    let fixture: Value =
        serde_json::from_str(include_str!("../../../relay/line/fixtures/events.json")).unwrap();
    let h = harness().await;
    let mut checked = 0;
    for case in fixture["cases"].as_array().unwrap() {
        for item in case["expected"].as_array().unwrap() {
            let ev: RelayEvent = serde_json::from_value(item["event"].clone()).unwrap();
            let got = h.provider.normalize_event(ev).await;
            let want = &item["update"];
            match (got, want.is_null()) {
                (None, true) => {}
                (Some(Update::Command { from, name, args }), false) => {
                    assert_eq!(want["kind"], "command", "{}", case["name"]);
                    assert_eq!(want["name"], name.as_str());
                    assert_eq!(want["args"], args.as_str());
                    assert_eq!(want["private"], from.private);
                    assert_eq!(want["label"], from.label.as_str());
                }
                (Some(Update::ButtonPress { from, token, .. }), false) => {
                    assert_eq!(want["kind"], "button", "{}", case["name"]);
                    assert_eq!(want["token"], token.as_str());
                    assert_eq!(want["private"], from.private);
                }
                (Some(Update::Friend { from, following }), false) => {
                    assert_eq!(want["kind"], "friend", "{}", case["name"]);
                    assert_eq!(want["following"], following);
                    assert_eq!(want["private"], from.private);
                }
                (got, _) => panic!("{}: got {got:?}, fixture says {want}", case["name"]),
            }
            checked += 1;
        }
    }
    assert!(checked >= 7, "the fixture lost its cases");
}

// ---- R-068 slice 3：额度、好友阶段、状态字段 ----

async fn pair_admin(h: &H, user: &str) {
    let code = h.svc.create_pairing_code(ChatApp::Line).await.unwrap().code;
    h.fake.text(user, &format!("/pair {code}"));
    h.svc.poll_step(ChatApp::Line).await;
}

/// 建一个账户并让 LINE 用户 `line_user` 发码绑定。
async fn link_member(h: &H, name: &str, line_user: &str) -> crate::models::user::User {
    let user =
        crate::chat::flow_tests::active_user(&h.db, name, &format!("{name}@gmail.com")).await;
    let code = h
        .svc
        .create_member_link(&user.id, ChatApp::Line)
        .await
        .unwrap()
        .code;
    h.fake.text(line_user, &code);
    h.svc.poll_step(ChatApp::Line).await;
    assert!(member_app(&h.svc, &user.id, ChatApp::Line).await.linked);
    user
}

fn follow(h: &H, user: &str, kind: &str) {
    h.fake
        .event(json!({"type":kind,"user_id":user,"chat_type":"user","chat_id":user}));
}

async fn quota_rows(db: &Db) -> Vec<String> {
    sqlx::query_scalar("SELECT text FROM chat_outbox WHERE kind = 'quota' ORDER BY id")
        .fetch_all(db)
        .await
        .unwrap()
}

#[tokio::test]
async fn provider_reads_the_quota_limit_and_consumption() {
    let h = harness().await;
    h.fake.set_quota(Some(200), 164);
    let r = h.provider.quota().await.unwrap().unwrap();
    assert_eq!((r.limit, r.used), (Some(200), 164));
    h.fake.set_quota(None, 4321);
    let r = h.provider.quota().await.unwrap().unwrap();
    assert_eq!((r.limit, r.used), (None, 4321), "type none = 没有每月上限");
}

#[tokio::test]
async fn admin_status_reports_the_line_quota_and_agent() {
    let h = harness().await;
    // 还没读到：unavailable，不影响其余字段。
    let st = app_status(&h.svc, ChatApp::Line).await;
    let q = st.quota.expect("LINE 有 quota 对象");
    assert_eq!(q.state, crate::models::chat::QuotaState::Unavailable);
    assert_eq!((q.used, q.limit), (None, None));
    assert!(st.bot_username.is_none() && st.last_checked_at.is_none());

    h.fake.set_quota(Some(200), 164);
    h.svc.poll_step(ChatApp::Line).await; // 轮询成功时顺手取机器人资料
    h.svc.refresh_quota(ChatApp::Line).await;
    let st = app_status(&h.svc, ChatApp::Line).await;
    assert!(st.enabled);
    assert_eq!(st.bot_username.as_deref(), Some("cloudhome"));
    assert_eq!(st.agent_name.as_deref(), Some("Cloud Home"));
    assert!(st.last_checked_at.is_some());
    let q = st.quota.unwrap();
    assert_eq!(q.state, crate::models::chat::QuotaState::Known);
    assert_eq!(
        (q.limit, q.used, q.remaining, q.warn_at, q.reserve_at),
        (Some(200), Some(164), Some(36), Some(160), Some(195))
    );
    assert_eq!(q.reserve, Some(5), "没有绑定成员：取下限 5 条");
    assert!(q.updated_at.is_some());
    assert!(q.resets_at.ends_with("-01") && q.resets_at.len() == 10);

    h.fake.set_quota(None, 7);
    h.svc.refresh_quota(ChatApp::Line).await;
    let q = app_status(&h.svc, ChatApp::Line).await.quota.unwrap();
    assert_eq!(q.state, crate::models::chat::QuotaState::Unlimited);
    assert_eq!((q.used, q.limit, q.reserve_at), (Some(7), None, None));
}

#[tokio::test]
async fn own_pushes_are_counted_and_the_warning_goes_out_once_a_month() {
    let h = harness().await;
    pair_admin(&h, "U1").await;
    h.fake.set_quota(Some(200), 157);
    h.svc.refresh_quota(ChatApp::Line).await;
    assert!(quota_rows(&h.db).await.is_empty(), "157 还没到提醒线");

    // 三条推送把用量从 157 推到 160。
    for i in 0..3 {
        h.svc
            .provider_send(ChatApp::Line, "U1", &Message::text(format!("m{i}")))
            .await
            .unwrap();
    }
    let q = app_status(&h.svc, ChatApp::Line).await.quota.unwrap();
    assert_eq!(q.used, Some(160), "两次读取之间自己数");
    let rows = quota_rows(&h.db).await;
    assert_eq!(rows.len(), 1, "没有成员绑定的管理员收一条");
    assert!(
        rows[0].contains("most of this month's LINE messages") && rows[0].contains("wait until"),
        "{rows:?}"
    );

    // 继续发、再读一次：本月不再提醒。
    h.svc
        .provider_send(ChatApp::Line, "U1", &Message::text("x"))
        .await
        .unwrap();
    h.svc.refresh_quota(ChatApp::Line).await;
    assert_eq!(quota_rows(&h.db).await.len(), 1);
    // 「重启」：同一个库上的新服务也不会重复提醒。
    let again = ChatService::new(
        h.db.clone(),
        &ChatConfig {
            telegram_bot_token: None,
            line: None,
            language: ChatLanguage::En,
            mask_identifiers: true,
            alerts: AlertConfig::default(),
        },
        vec![(ChatApp::Line, h.provider.clone() as Arc<dyn ChatProvider>)],
        admin_env(&h.db, false).await.0,
    );
    again.refresh_quota(ChatApp::Line).await;
    assert_eq!(quota_rows(&h.db).await.len(), 1);

    // 提醒走发送队列，真的送到管理员聊天。
    h.svc.deliver_due().await;
    assert!(h.fake.pushes().iter().any(|(c, m)| {
        c == "U1"
            && m["text"]
                .as_str()
                .is_some_and(|t| t.contains("most of this month"))
    }));
}

#[tokio::test]
async fn the_warning_is_not_marked_sent_while_nobody_is_paired() {
    let h = harness().await;
    h.fake.set_quota(Some(200), 170);
    h.svc.refresh_quota(ChatApp::Line).await;
    assert!(quota_rows(&h.db).await.is_empty());
    pair_admin(&h, "U1").await;
    h.svc.refresh_quota(ChatApp::Line).await;
    assert_eq!(quota_rows(&h.db).await.len(), 1, "配对后的下一次读取补发");
}

fn notice_pushes(h: &H) -> Vec<String> {
    h.fake
        .pushes()
        .into_iter()
        .filter(|(_, m)| {
            m["text"]
                .as_str()
                .is_some_and(|t| t.contains("most of this month"))
        })
        .map(|(c, _)| c)
        .collect()
}

#[tokio::test]
async fn the_notice_goes_once_a_month_to_linked_members_and_unlinked_admins_only() {
    let h = harness().await;
    pair_admin(&h, "U1").await; // 没有成员绑定的管理员
    pair_admin(&h, "U2").await; // 同时是成员（下面绑定同一个聊天）
    link_member(&h, "Ann", "U2").await;
    link_member(&h, "Bob", "U3").await;
    h.fake.set_quota(Some(200), 159);
    h.svc.refresh_quota(ChatApp::Line).await;
    assert!(notice_pushes(&h).is_empty(), "159 还没到 80%");

    h.fake.set_quota(Some(200), 160);
    h.svc.refresh_quota(ChatApp::Line).await;
    h.svc.deliver_due().await;
    let mut got = notice_pushes(&h);
    got.sort();
    assert_eq!(got, ["U1", "U2", "U3"], "同一个聊天的管理员只收成员那一条");

    // 本月不再提醒；换到下个月（清掉标记模拟月份翻转）再来一条。
    h.svc.refresh_quota(ChatApp::Line).await;
    h.svc.deliver_due().await;
    assert_eq!(notice_pushes(&h).len(), 3);
    sqlx::query("UPDATE app_settings SET value = '2000-01' WHERE key = 'chat_quota_notice_month'")
        .execute(&h.db)
        .await
        .unwrap();
    h.svc.refresh_quota(ChatApp::Line).await;
    h.svc.deliver_due().await;
    assert_eq!(notice_pushes(&h).len(), 6, "新的一个月再发一次");
}

#[tokio::test]
async fn an_unreachable_member_is_skipped_by_the_notice() {
    let h = harness().await;
    link_member(&h, "Ann", "U2").await;
    link_member(&h, "Bob", "U3").await;
    h.svc.mark_unreachable(ChatApp::Line, "U3").await.unwrap();
    h.fake.set_quota(Some(200), 170);
    h.svc.refresh_quota(ChatApp::Line).await;
    assert_eq!(notice_pushes(&h), ["U2"]);
}

#[tokio::test]
async fn the_reserve_grows_with_linked_members_and_pauses_at_the_new_line() {
    let h = harness().await;
    pair_admin(&h, "U1").await;
    h.fake.set_quota(Some(200), 194);
    h.svc.refresh_quota(ChatApp::Line).await;
    assert!(
        h.svc.optional_allowed(ChatApp::Line).await,
        "预留 5 条：194 还没到 195"
    );
    h.fake.set_quota(Some(200), 195);
    h.svc.refresh_quota(ChatApp::Line).await;
    assert!(!h.svc.optional_allowed(ChatApp::Line).await);

    // 绑定 3 位成员：预留 6 条，预留线前移到 194。
    for (i, name) in ["A", "B", "C"].iter().enumerate() {
        link_member(&h, name, &format!("M{i}")).await;
    }
    h.fake.set_quota(Some(200), 193);
    h.svc.refresh_quota(ChatApp::Line).await;
    assert!(h.svc.optional_allowed(ChatApp::Line).await);
    let q = app_status(&h.svc, ChatApp::Line).await.quota.unwrap();
    assert_eq!((q.reserve, q.reserve_at), (Some(6), Some(194)));
    h.fake.set_quota(Some(200), 194);
    h.svc.refresh_quota(ChatApp::Line).await;
    assert!(!h.svc.optional_allowed(ChatApp::Line).await);
}

#[tokio::test]
async fn me_chat_quota_warning_levels_for_a_linked_member_and_null_for_others() {
    let h = harness().await;
    let linked = link_member(&h, "Ann", "U2").await;
    let other = crate::chat::flow_tests::active_user(&h.db, "Cy", "cy@gmail.com").await;
    let warning = |user: &str| {
        let user = user.to_string();
        let svc = h.svc.clone();
        async move {
            let st = svc.member_status(&user).await.unwrap();
            let line = st
                .apps
                .into_iter()
                .find(|a| a.app == ChatApp::Line)
                .unwrap();
            line.quota_warning.map(|w| (w.level, w.resets_at.len()))
        }
    };
    use crate::models::chat::QuotaWarningLevel::{Low, ReserveOnly, UsedUp};
    for (used, want) in [
        (159, None),
        (160, Some(Low)),
        (194, Some(Low)),
        (195, Some(ReserveOnly)),
        (199, Some(ReserveOnly)),
        (200, Some(UsedUp)),
    ] {
        h.fake.set_quota(Some(200), used);
        h.svc.refresh_quota(ChatApp::Line).await;
        assert_eq!(
            warning(&linked.id).await,
            want.map(|l| (l, 10)),
            "used {used}"
        );
        assert_eq!(warning(&other.id).await, None, "没绑定 LINE：{used}");
    }
}

#[tokio::test]
async fn at_the_reserve_line_reminders_and_sign_in_alerts_pause_but_approvals_go_on() {
    let h = harness().await;
    pair_admin(&h, "U1").await;
    let member = link_member(&h, "Bob", "U7").await;
    let u = pending_user(&h.db, "Old", "old@x.org").await;
    let old = (chrono::Utc::now() - chrono::Duration::hours(30)).to_rfc3339();
    sqlx::query("UPDATE users SET created_at = ? WHERE id = ?")
        .bind(&old)
        .bind(&u.id)
        .execute(&h.db)
        .await
        .unwrap();
    h.svc.deliver_due().await;

    // 越过提醒线时额度提醒本身照发（它在预留线之下的那段额度里）。
    h.fake.set_quota(Some(200), 195);
    h.svc.refresh_quota(ChatApp::Line).await;
    h.svc.deliver_due().await;
    for chat in ["U1", "U7"] {
        assert!(
            h.fake.pushes().iter().any(|(c, m)| c == chat
                && m["text"]
                    .as_str()
                    .is_some_and(|t| t.contains("most of this month"))),
            "{chat} 收到额度提示"
        );
    }
    let before = h.fake.pushes().len();
    let reminders = || async {
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM chat_outbox WHERE kind = 'reminder'")
            .fetch_one(&h.db)
            .await
            .unwrap()
    };

    // 每日提醒：不入队。
    h.svc.remind_if_due().await;
    assert_eq!(reminders().await, 0);
    // 已经在队里的提醒：投递时作废。
    sqlx::query(
        "INSERT INTO chat_outbox (identity_id, kind, text, state, next_attempt_at, created_at) \
         SELECT id, 'reminder', 'old reminder', 'queued', '2000-01-01T00:00:00+00:00', '2000-01-01T00:00:00+00:00' \
         FROM admin_chat_identities",
    )
    .execute(&h.db)
    .await
    .unwrap();
    h.svc.deliver_due().await;
    let state: String = sqlx::query_scalar("SELECT state FROM chat_outbox WHERE kind = 'reminder'")
        .fetch_one(&h.db)
        .await
        .unwrap();
    assert_eq!(state, "suppressed");

    // 新登录提醒：不发。
    let device = crate::services::session_service::DeviceInfo {
        label: "Mac".into(),
        kind: "computer",
        ip: "10.0.0.2".into(),
    };
    let ns = crate::services::session_service::NewSession {
        user_id: &member.id,
        device_hash: "h1",
        device: &device,
        auth_method: "password",
        new_device: true,
    };
    let sid = crate::services::session_service::start_pending(
        &h.db,
        &ns,
        "request-hash",
        &(chrono::Utc::now() + chrono::Duration::minutes(5)).to_rfc3339(),
    )
    .await
    .unwrap();
    h.svc
        .alert_new_sign_in(member.id.clone(), sid, device.clone());
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert_eq!(h.fake.pushes().len(), before, "提醒与新登录提醒都没有发出");

    // 批准请求（登录审批）与新注册通知照常发送。
    let ns2 = crate::services::session_service::NewSession {
        device_hash: "h2",
        ..ns
    };
    let user_row = crate::services::user_service::get(&h.db, &member.id)
        .await
        .unwrap();
    h.svc
        .request_approval(&user_row, &ns2)
        .await
        .unwrap()
        .unwrap();
    h.svc.notify_registration(&u).await;
    h.svc.deliver_due().await;
    let pushes = h.fake.pushes();
    assert!(
        pushes[before..]
            .iter()
            .any(|(c, m)| c == "U7" && m["type"] == "flex"),
        "登录批准请求照发"
    );
    assert!(
        pushes[before..]
            .iter()
            .any(|(c, m)| c == "U1" && m["type"] == "flex"),
        "新注册的批准通知照发"
    );

    // 下个月（读数回到低位）一切恢复。
    h.fake.set_quota(Some(200), 3);
    h.svc.refresh_quota(ChatApp::Line).await;
    h.svc.remind_if_due().await;
    assert_eq!(reminders().await, 2, "旧的作废行 + 新入队的一条");
}

#[tokio::test]
async fn reading_the_quota_with_a_rejected_token_pauses_chat_and_leaves_the_quota_unavailable() {
    let h = harness().await;
    h.fake.fail_all(Some(ErrorKind::CredentialsRejected));
    h.svc.refresh_quota(ChatApp::Line).await;
    let st = app_status(&h.svc, ChatApp::Line).await;
    assert_eq!(
        st.state,
        crate::models::chat::ChatState::CredentialsRejected
    );
    assert_eq!(
        st.quota.unwrap().state,
        crate::models::chat::QuotaState::Unavailable
    );
    // 暂停期间不再读用量（不空转）。
    let calls = h.fake.calls();
    h.svc.refresh_quota(ChatApp::Line).await;
    assert_eq!(h.fake.calls(), calls);
    // 暂时性故障：读不到只是 unavailable，不改变聊天状态。
    let h = harness().await;
    h.fake
        .fail_all(Some(ErrorKind::Temporary { retry_after: None }));
    h.svc.refresh_quota(ChatApp::Line).await;
    let st = app_status(&h.svc, ChatApp::Line).await;
    assert_eq!(st.state, crate::models::chat::ChatState::Ok);
}

#[tokio::test]
async fn check_now_rechecks_credentials_and_recovers_at_once() {
    let h = harness().await;
    h.fake.fail_all(Some(ErrorKind::CredentialsRejected));
    h.svc.poll_step(ChatApp::Line).await;
    assert_eq!(
        app_status(&h.svc, ChatApp::Line).await.state,
        crate::models::chat::ChatState::CredentialsRejected
    );

    // 还是被拒：状态不变，最近核对时间更新。
    h.svc.check_now(Some(ChatApp::Line)).await.unwrap();
    let st = app_status(&h.svc, ChatApp::Line).await;
    assert_eq!(
        st.state,
        crate::models::chat::ChatState::CredentialsRejected
    );
    assert!(st.last_checked_at.is_some());

    // 换了新令牌（假 API 恢复）：立即核对通过，状态回到 ok，用量也读到。
    h.fake.fail_all(None);
    h.fake.set_quota(Some(200), 10);
    h.svc.check_now(Some(ChatApp::Line)).await.unwrap();
    let st = app_status(&h.svc, ChatApp::Line).await;
    assert_eq!(st.state, crate::models::chat::ChatState::Ok);
    assert_eq!(st.quota.unwrap().used, Some(10));
}

#[tokio::test]
async fn pairing_response_carries_the_friend_and_prefilled_pair_links() {
    let h = harness().await;
    let p = h.svc.create_pairing_code(ChatApp::Line).await.unwrap();
    assert_eq!(p.bot_username.as_deref(), Some("cloudhome"));
    assert_eq!(
        p.friend_link.as_deref(),
        Some("https://line.me/R/ti/p/@cloudhome")
    );
    assert_eq!(
        p.link.as_deref(),
        Some(
            format!(
                "https://line.me/R/oaMessage/@cloudhome/?%2Fpair%20{}",
                p.code
            )
            .as_str()
        )
    );
}

#[tokio::test]
async fn admin_status_counts_members_masks_admin_names_and_lists_unreachable_members() {
    let h = harness().await;
    pair_admin(&h, "U1").await;
    let bob = link_member(&h, "Bob", "U7").await;
    let _carol = crate::chat::flow_tests::active_user(&h.db, "Carol", "carol@gmail.com").await;
    let st = app_status(&h.svc, ChatApp::Line).await;
    assert_eq!(
        (
            st.members_connected,
            h.svc.status().await.unwrap().members_total
        ),
        (1, 2)
    );
    assert_eq!(st.admins[0].label, "Name-U1");
    assert_eq!(st.admins[0].masked_name, "N***");
    assert!(st.unreachable_members.is_empty());

    follow(&h, "U7", "unfollow");
    h.svc.poll_step(ChatApp::Line).await;
    let st = app_status(&h.svc, ChatApp::Line).await;
    assert_eq!(st.unreachable_members, ["Bob"]);
    // 停用的账户不再计入。
    sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
        .bind(&bob.id)
        .execute(&h.db)
        .await
        .unwrap();
    let st = app_status(&h.svc, ChatApp::Line).await;
    assert_eq!(
        (
            st.members_connected,
            h.svc.status().await.unwrap().members_total
        ),
        (0, 1)
    );
    assert!(st.unreachable_members.is_empty());
}

#[tokio::test]
async fn unfollow_marks_the_linked_chat_unreachable_and_follow_clears_it() {
    let h = harness().await;
    pair_admin(&h, "U1").await;
    let bob = link_member(&h, "Bob", "U7").await;

    follow(&h, "U7", "unfollow");
    follow(&h, "U1", "unfollow");
    follow(&h, "Ustranger", "unfollow");
    h.svc.poll_step(ChatApp::Line).await;
    let st = member_app(&h.svc, &bob.id, ChatApp::Line).await;
    assert!(st.linked, "不解绑");
    assert!(st.unreachable);
    assert!(
        app_status(&h.svc, ChatApp::Line).await.admins[0].unreachable,
        "管理员同理"
    );
    // 不再向收不到的人发送（直接失败，不打扰 LINE）。
    let calls = h.fake.calls();
    let e = h
        .svc
        .provider_send(ChatApp::Line, "U7", &Message::text("x"))
        .await
        .unwrap_err();
    assert_eq!(e.kind, ErrorKind::RecipientUnreachable);
    assert_eq!(h.fake.calls(), calls);

    // 对方重新加好友：标记清除。
    follow(&h, "U7", "follow");
    h.svc.poll_step(ChatApp::Line).await;
    assert!(!member_app(&h.svc, &bob.id, ChatApp::Line).await.unreachable);
    assert!(app_status(&h.svc, ChatApp::Line).await.admins[0].unreachable);
}

#[tokio::test]
async fn the_link_stage_goes_from_awaiting_friend_to_awaiting_code() {
    use crate::models::chat::LinkStage;
    let h = harness().await;
    let user = crate::chat::flow_tests::active_user(&h.db, "Bob", "bob@gmail.com").await;
    assert_eq!(
        member_app(&h.svc, &user.id, ChatApp::Line).await.stage,
        None
    );

    h.svc
        .create_member_link(&user.id, ChatApp::Line)
        .await
        .unwrap();
    assert_eq!(
        member_app(&h.svc, &user.id, ChatApp::Line).await.stage,
        Some(LinkStage::AwaitingFriend)
    );
    follow(&h, "U7", "follow");
    h.svc.poll_step(ChatApp::Line).await;
    assert_eq!(
        member_app(&h.svc, &user.id, ChatApp::Line).await.stage,
        Some(LinkStage::AwaitingCode)
    );

    // 绑定后没有阶段。
    let code: String = {
        // 重新签发（旧码作废）后直接发码。
        let c = h
            .svc
            .create_member_link(&user.id, ChatApp::Line)
            .await
            .unwrap()
            .code;
        assert_eq!(
            member_app(&h.svc, &user.id, ChatApp::Line).await.stage,
            Some(LinkStage::AwaitingFriend),
            "新码从头开始"
        );
        c
    };
    h.fake.text("U7", &code);
    h.svc.poll_step(ChatApp::Line).await;
    let st = member_app(&h.svc, &user.id, ChatApp::Line).await;
    assert!(st.linked && st.stage.is_none());
}

#[tokio::test]
async fn a_follow_with_two_waiting_codes_is_not_attributed_to_either() {
    use crate::models::chat::LinkStage;
    let h = harness().await;
    let a = crate::chat::flow_tests::active_user(&h.db, "Ann", "ann@gmail.com").await;
    let b = crate::chat::flow_tests::active_user(&h.db, "Bob", "bob@gmail.com").await;
    h.svc
        .create_member_link(&a.id, ChatApp::Line)
        .await
        .unwrap();
    h.svc
        .create_member_link(&b.id, ChatApp::Line)
        .await
        .unwrap();
    follow(&h, "U7", "follow");
    h.svc.poll_step(ChatApp::Line).await;
    for u in [&a, &b] {
        assert_eq!(
            member_app(&h.svc, &u.id, ChatApp::Line).await.stage,
            Some(LinkStage::AwaitingFriend)
        );
    }
}

#[tokio::test]
async fn a_chat_that_belongs_to_another_account_shows_chat_in_use_and_the_code_stays_valid() {
    use crate::models::chat::LinkStage;
    let h = harness().await;
    let _bob = link_member(&h, "Bob", "U7").await;
    let carol = crate::chat::flow_tests::active_user(&h.db, "Carol", "carol@gmail.com").await;
    let code = h
        .svc
        .create_member_link(&carol.id, ChatApp::Line)
        .await
        .unwrap()
        .code;

    h.fake.text("U7", &code); // Bob 的 LINE 账号发 Carol 的码
    h.svc.poll_step(ChatApp::Line).await;
    let st = member_app(&h.svc, &carol.id, ChatApp::Line).await;
    assert!(!st.linked);
    assert_eq!(st.stage, Some(LinkStage::ChatInUse));

    // 码没被消耗：换一个 LINE 账号发就成功。
    h.fake.text("U8", &code);
    h.svc.poll_step(ChatApp::Line).await;
    let st = member_app(&h.svc, &carol.id, ChatApp::Line).await;
    assert!(st.linked && st.stage.is_none());
}

#[tokio::test]
async fn member_status_carries_the_agent_and_the_service_health() {
    use crate::models::chat::ChatState;
    let h = harness().await;
    let user = crate::chat::flow_tests::active_user(&h.db, "Bob", "bob@gmail.com").await;
    let st = member_app(&h.svc, &user.id, ChatApp::Line).await;
    assert_eq!((st.bot_username, st.agent_name), (None, None));
    assert_eq!(st.state, ChatState::Ok);

    h.svc
        .create_member_link(&user.id, ChatApp::Line)
        .await
        .unwrap();
    let st = member_app(&h.svc, &user.id, ChatApp::Line).await;
    assert_eq!(st.bot_username.as_deref(), Some("cloudhome"));
    assert_eq!(st.agent_name.as_deref(), Some("Cloud Home"));

    h.fake.fail_all(Some(ErrorKind::CredentialsRejected));
    h.svc.poll_step(ChatApp::Line).await;
    let st = member_app(&h.svc, &user.id, ChatApp::Line).await;
    assert_eq!(
        st.state,
        ChatState::CredentialsRejected,
        "页面据此显示「聊天已暂停」"
    );
    assert!(!st.unreachable, "与这位成员自己收不到是两回事");
}

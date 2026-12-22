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
use crate::chat::flow_tests::{admin_env, pending_user};
use crate::chat::provider::FaultInjector;
use crate::config::{AlertConfig, ChatConfig, ChatLanguage, ChatProviderKind};
use crate::db::{Db, test_pool};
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
        return Some((
            StatusCode::UNAUTHORIZED,
            Json(json!({"message":"Authentication failed"})),
        )
            .into_response());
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
        provider: ChatProviderKind::Line,
        bot_token: Some(TOKEN.into()),
        relay: Some(relay),
        language: ChatLanguage::En,
        mask_identifiers: true,
        alerts: AlertConfig::default(),
    };
    let (env, _mount) = admin_env(&db, false).await;
    let svc = ChatService::new(db.clone(), &cfg, Some(provider.clone()), env);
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
    scenario_credentials_rejected(&h.svc, &h.db, &h.fake).await;
}

#[tokio::test]
async fn line_credentials_rejected_on_send_pauses_outbox() {
    let h = harness().await;
    scenario_credentials_rejected_on_send_pauses_outbox(&h.svc, &h.db, &h.fake).await;
}

#[tokio::test]
async fn line_temporary_backs_off_and_logs_once() {
    let h = harness().await;
    scenario_temporary_backs_off_and_logs_once(&h.svc, &h.fake).await;
}

#[tokio::test]
async fn line_unreachable_admin_is_flagged_and_cleared() {
    let h = harness().await;
    scenario_unreachable_admin_is_flagged_and_cleared(&h.svc, &h.db, &h.fake).await;
}

#[tokio::test]
async fn line_unreachable_member_keeps_link_and_approval() {
    let h = harness().await;
    scenario_unreachable_member_keeps_link_and_approval(&h.svc, &h.db, &h.fake).await;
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
    assert_eq!(got.len(), 3, "follow 与普通文字被丢弃");
    assert!(
        matches!(&got[0], Update::Command { from, name, .. } if from.id == "U1" && from.private && name == "pending")
    );
    assert!(
        matches!(&got[1], Update::ButtonPress { token, message, .. } if token == "tok" && message.chat == "U1")
    );
    assert!(matches!(&got[2], Update::Command { from, .. } if !from.private && from.chat == "C9"));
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
    let code = h.svc.create_pairing_code().await.unwrap().code;
    h.fake.text("U1", &format!("/pair {code}"));
    h.svc.poll_step().await;
    let status = h.svc.status().await.unwrap();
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
    h.svc.poll_step().await;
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
    let code = h.svc.create_pairing_code().await.unwrap().code;
    h.fake.text("U1", &format!("/pair {code}"));
    h.svc.poll_step().await;
    let u = pending_user(&h.db, "Alice", "alice@gmail.com").await;
    h.svc.notify_registration(&u).await;
    h.svc.deliver_due().await;
    let (approve, _) = flex_tokens(&h, "U1");
    h.fake.event(json!({"type":"postback","user_id":"U666","chat_type":"user","chat_id":"U666","data":approve}));
    h.svc.poll_step().await;
    let after = user_service::get(&h.db, &u.id).await.unwrap();
    assert_eq!(after.approval_status, "pending");
}

#[tokio::test]
async fn member_links_by_sending_the_code_as_a_plain_message() {
    let h = harness().await;
    let user = crate::chat::flow_tests::active_user(&h.db, "Bob", "bob@gmail.com").await;
    let link = h.svc.create_member_link(&user.id).await.unwrap();
    assert_eq!(link.provider, "line");
    assert_eq!(
        link.friend_link.as_deref(),
        Some("https://line.me/R/ti/p/@cloudhome")
    );
    assert_eq!(
        link.link,
        format!("https://line.me/R/oaMessage/@cloudhome/?{}", link.code)
    );
    h.fake.text("U7", &link.code.to_ascii_lowercase());
    h.svc.poll_step().await;
    let st = h.svc.member_status(&user.id).await.unwrap();
    assert!(st.linked);
    assert_eq!(st.provider, "line");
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
                (got, _) => panic!("{}: got {got:?}, fixture says {want}", case["name"]),
            }
            checked += 1;
        }
    }
    assert!(checked >= 7, "the fixture lost its cases");
}

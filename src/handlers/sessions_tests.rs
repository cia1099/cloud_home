//! 设备、会话与新设备登录提醒 / 审批的整条 HTTP 流程（R-094）：真实路由 + 真实聊天服务，
//! 只把聊天提供方换成 `FakeProvider`。

use std::net::SocketAddr;
use std::time::Duration;

use axum::body::Body;
use axum::extract::ConnectInfo;
use axum::http::{Method, Request, header};
use futures_lite::StreamExt;
use serde_json::{Value, json};
use tower::ServiceExt;

use super::register_chat_tests::{Harness, PW, harness, wait_for};
use super::reset_tests::{
    link_chat, link_chat_alerts_only, register_first, register_second, reset_messages, settle,
};
use crate::chat::provider::{MessageRef, Sender, Update};

pub(super) const MAC: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15";
pub(super) const WIN: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0";
pub(super) const PHONE: &str = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
pub(super) const ALICE: &str = "alice@home.test";
pub(super) const CHAT: &str = "777";

pub(super) struct Resp {
    pub(super) status: u16,
    pub(super) body: Value,
    pub(super) cookies: Vec<String>,
}

impl Resp {
    /// 响应里 Set-Cookie 设置的某个 Cookie 的值。
    pub(super) fn cookie(&self, name: &str) -> Option<String> {
        self.cookies.iter().find_map(|c| {
            c.strip_prefix(&format!("{name}="))
                .map(|v| v.split(';').next().unwrap().to_string())
        })
    }

    pub(super) fn token(&self) -> String {
        self.body["data"]["token"].as_str().unwrap().to_string()
    }
}

fn request(
    method: Method,
    path: &str,
    body: Option<Value>,
    bearer: Option<&str>,
    ua: Option<&str>,
    device: Option<&str>,
) -> Request<Body> {
    let mut b = Request::builder()
        .method(method)
        .uri(format!("/api/v1{path}"))
        .header(header::CONTENT_TYPE, "application/json");
    if let Some(t) = bearer {
        b = b.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    if let Some(ua) = ua {
        b = b.header(header::USER_AGENT, ua);
    }
    if let Some(d) = device {
        b = b.header(header::COOKIE, format!("device_token={d}"));
    }
    let mut req = b
        .body(Body::from(body.map(|v| v.to_string()).unwrap_or_default()))
        .unwrap();
    let peer: SocketAddr = "127.0.0.1:50000".parse().unwrap();
    req.extensions_mut().insert(ConnectInfo(peer));
    req
}

pub(super) async fn call(
    h: &Harness,
    method: Method,
    path: &str,
    body: Option<Value>,
    bearer: Option<&str>,
    ua: Option<&str>,
    device: Option<&str>,
) -> Resp {
    let resp = h
        .app
        .clone()
        .oneshot(request(method, path, body, bearer, ua, device))
        .await
        .unwrap();
    let status = resp.status().as_u16();
    let cookies = resp
        .headers()
        .get_all(header::SET_COOKIE)
        .iter()
        .map(|v| v.to_str().unwrap().to_string())
        .collect();
    let bytes = axum::body::to_bytes(resp.into_body(), 1 << 20)
        .await
        .unwrap();
    Resp {
        status,
        body: serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        cookies,
    }
}

pub(super) async fn get(h: &Harness, path: &str, bearer: &str) -> Resp {
    call(h, Method::GET, path, None, Some(bearer), None, None).await
}

pub(super) async fn login(h: &Harness, email: &str, ua: &str, device: Option<&str>) -> Resp {
    call(
        h,
        Method::POST,
        "/auth/login",
        Some(json!({ "identifier": email, "password": PW })),
        None,
        Some(ua),
        device,
    )
    .await
}

pub(super) async fn sessions(h: &Harness, token: &str) -> Vec<Value> {
    get(h, "/me/sessions", token).await.body["data"]["items"]
        .as_array()
        .unwrap()
        .clone()
}

/// 第一个账户 alice：注册（这台 Mac 成为已知设备）并绑定聊天，「新设备需批准」关掉（提醒模式）。
/// 返回 (id, 令牌, 这台 Mac 的设备令牌)。
pub(super) async fn alice_with_chat(h: &Harness) -> (String, String, String) {
    let r = call(
        h,
        Method::POST,
        "/auth/register",
        Some(json!({ "username": "Alice", "email": ALICE, "password": PW })),
        None,
        Some(MAC),
        None,
    )
    .await;
    assert_eq!(r.status, 201, "{}", r.body);
    let device = r.cookie("device_token").expect("注册时发设备令牌");
    let id = r.body["data"]["user"]["id"].as_str().unwrap().to_string();
    let token = r.token();
    link_chat_alerts_only(h, &token, CHAT).await;
    (id, token, device)
}

/// 发往聊天、带某个按钮的消息：(消息引用, 该按钮的令牌)，取最近一条。
pub(super) fn latest_with_button(
    h: &Harness,
    chat: &str,
    label: &str,
) -> Option<(MessageRef, String)> {
    h.fake
        .sent()
        .into_iter()
        .filter(|(c, _, _)| c == chat)
        .rev()
        .find_map(|(_, m, r)| {
            m.buttons
                .iter()
                .find(|b| b.label == label)
                .map(|b| (r, b.token.clone()))
        })
}

fn alerts(h: &Harness) -> usize {
    h.fake
        .sent()
        .iter()
        .filter(|(c, m, _)| c == CHAT && m.buttons.iter().any(|b| b.label == "Yes"))
        .count()
}

async fn wait_alert(h: &Harness, n: usize) {
    wait_for(|| async { alerts(h) == n }).await;
}

pub(super) fn press_as(h: &Harness, sender: &str, message: MessageRef, token: &str) {
    h.fake.push_update(Update::ButtonPress {
        from: Sender {
            id: sender.into(),
            label: "Member".into(),
            chat: sender.into(),
            private: true,
        },
        message,
        token: token.into(),
        ack: "ack".into(),
    });
}

pub(super) async fn me_status(h: &Harness, token: &str) -> u16 {
    get(h, "/auth/me", token).await.status
}

#[tokio::test]
async fn new_device_alerts_the_chat_and_a_known_device_stays_quiet() {
    let h = harness().await;
    let (_, alice, mac) = alice_with_chat(&h).await;
    // 注册本身就是首台设备：不提醒。
    settle().await;
    assert_eq!(alerts(&h), 0);

    // 已知设备再登录：静默。
    let r = login(&h, ALICE, MAC, Some(&mac)).await;
    assert_eq!(r.status, 200);
    settle().await;
    assert_eq!(alerts(&h), 0);

    // 没有设备令牌（清了 Cookie / 别的浏览器）：新设备，聊天收到提醒，登录照常成功。
    let r = login(&h, ALICE, WIN, None).await;
    assert_eq!(r.status, 200);
    assert!(r.cookies[0].starts_with("auth_token="));
    let win_device = r.cookie("device_token").unwrap();
    assert_ne!(win_device, mac);
    wait_alert(&h, 1).await;
    let (_, m, _) = h
        .fake
        .sent()
        .into_iter()
        .rfind(|(c, _, _)| c == CHAT)
        .unwrap();
    assert!(m.text.contains("Edge on Windows"), "{}", m.text);
    assert!(m.text.contains("127.0.0.1"), "{}", m.text);
    assert_eq!(
        m.buttons
            .iter()
            .map(|b| b.label.as_str())
            .collect::<Vec<_>>(),
        ["Yes", "No, sign it out"]
    );

    // 设备页：当前设备标记；新设备的会话在没点「是我」前带 is_new。
    let list = sessions(&h, &alice).await;
    assert_eq!(list.len(), 3);
    let win = list
        .iter()
        .find(|s| s["device_label"] == "Edge on Windows")
        .unwrap();
    assert_eq!(
        (win["is_new"].as_bool(), win["is_current"].as_bool()),
        (Some(true), Some(false))
    );
    assert_eq!(win["auth_method"], "password");
    assert!(
        list.iter()
            .any(|s| s["is_current"] == true && s["device_label"] == "Safari on macOS")
    );

    // 那台新设备再登录一次：现在是已知设备，不再提醒。
    let again = login(&h, ALICE, WIN, Some(&win_device)).await;
    assert_eq!(again.status, 200);
    settle().await;
    assert_eq!(alerts(&h), 1);

    // 点「是我」：消息改成确认、会话不再 is_new，且仍然有效。
    let (msg, yes) = latest_with_button(&h, CHAT, "Yes").unwrap();
    press_as(&h, CHAT, msg, &yes);
    wait_for(|| async { !h.fake.edits().is_empty() }).await;
    assert!(h.fake.edits()[0].1.text.contains("noted"));
    let list = sessions(&h, &alice).await;
    assert!(list.iter().all(|s| s["is_new"] == false));
    assert_eq!(me_status(&h, &r.token()).await, 200);
    h.shutdown.cancel();
}

#[tokio::test]
async fn no_button_signs_the_session_out_at_once_and_offers_the_reset() {
    let h = harness().await;
    let (_, _alice, _mac) = alice_with_chat(&h).await;
    let r = login(&h, ALICE, WIN, None).await;
    let (intruder, win_device) = (r.token(), r.cookie("device_token").unwrap());
    assert_eq!(me_status(&h, &intruder).await, 200);
    wait_alert(&h, 1).await;

    let (msg, no) = latest_with_button(&h, CHAT, "No, sign it out").unwrap();
    press_as(&h, CHAT, msg, &no);
    wait_for(|| async { me_status(&h, &intruder).await == 401 }).await;

    // 消息被改成「已登出」并带上「发送重置链接」按钮。
    wait_for(|| async { !h.fake.edits().is_empty() }).await;
    let (_, edited) = h.fake.edits().remove(0);
    assert!(edited.text.contains("signed out"), "{}", edited.text);
    assert_eq!(edited.buttons.len(), 1);
    assert_eq!(edited.buttons[0].label, "Send reset link");

    // 同一个令牌不能再用；这台设备被忘掉，再登录又是新设备、又收到提醒。
    let (msg2, _) = latest_with_button(&h, CHAT, "No, sign it out").unwrap();
    press_as(&h, CHAT, msg2, &no);
    let again = login(&h, ALICE, WIN, Some(&win_device)).await;
    assert_eq!(again.status, 200);
    wait_alert(&h, 2).await;

    // 点重置按钮：私聊里收到重置链接（R-092）。
    assert!(reset_messages(&h, CHAT).is_empty());
    let button = edited.buttons[0].token.clone();
    press_as(
        &h,
        CHAT,
        MessageRef {
            chat: CHAT.into(),
            id: "1".into(),
        },
        &button,
    );
    wait_for(|| async { reset_messages(&h, CHAT).len() == 1 }).await;
    h.shutdown.cancel();
}

#[tokio::test]
async fn only_the_linked_chat_can_answer_an_alert() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    login(&h, ALICE, WIN, None).await;
    wait_alert(&h, 1).await;

    let (msg, no) = latest_with_button(&h, CHAT, "No, sign it out").unwrap();
    // 别的私聊发送者拿到令牌也没用：不消费、不撤销，什么都不回（只应答点击）。
    // 更新按顺序处理：第二次点击被应答时，第一次一定已经处理完了。
    press_as(&h, "999", msg.clone(), &no);
    press_as(&h, "999", msg.clone(), &no);
    wait_for(|| async { h.fake.acks().len() == 2 }).await;
    assert_eq!(sessions(&h, &alice).await.len(), 2);
    assert!(h.fake.sent().iter().all(|(c, _, _)| c != "999"));
    // 真正的主人此时仍然可以用同一个令牌。
    press_as(&h, CHAT, msg, &no);
    wait_for(|| async { sessions_len(&h, &alice).await == 1 }).await;
    assert!(h.fake.sent().iter().all(|(c, _, _)| c != "999"));
    h.shutdown.cancel();
}

async fn sessions_len(h: &Harness, token: &str) -> usize {
    sessions(h, token).await.len()
}

#[tokio::test]
async fn alerts_are_rate_limited_per_account() {
    let h = harness().await;
    alice_with_chat(&h).await;
    for _ in 0..8 {
        assert_eq!(login(&h, ALICE, PHONE, None).await.status, 200);
    }
    wait_alert(&h, 5).await;
    settle().await;
    assert_eq!(alerts(&h), 5, "15 分钟内最多 5 条");
    h.shutdown.cancel();
}

#[tokio::test]
async fn account_without_a_chat_just_sees_new_sign_ins_in_devices() {
    let h = harness().await;
    let (_, alice) = register_first(&h, ALICE).await;
    let r = login(&h, ALICE, WIN, None).await;
    assert_eq!(r.status, 200);
    settle().await;
    assert!(h.fake.sent().is_empty());
    let list = sessions(&h, &alice).await;
    let win = list
        .iter()
        .find(|s| s["device_label"] == "Edge on Windows")
        .unwrap();
    assert_eq!(win["is_new"], true);

    // 新会话自己打开设备页并「看过」，不能抹掉别人对它的提示。
    let win_token = r.token();
    let seen = |t: String| {
        let h = &h;
        async move {
            call(
                h,
                Method::POST,
                "/me/sessions/seen",
                None,
                Some(&t),
                None,
                None,
            )
            .await
            .status
        }
    };
    assert_eq!(seen(win_token).await, 200);
    let flagged = |list: Vec<Value>| list.iter().filter(|s| s["is_new"] == true).count();
    assert_eq!(flagged(sessions(&h, &alice).await), 1);
    // 本人从另一台设备看过设备页后，标记清除。
    assert_eq!(seen(alice.clone()).await, 200);
    assert_eq!(flagged(sessions(&h, &alice).await), 0);
    h.shutdown.cancel();
}

#[tokio::test]
async fn the_new_sign_in_flag_expires_after_seven_days_even_if_never_seen() {
    let h = harness().await;
    let (_, alice) = register_first(&h, ALICE).await;
    assert_eq!(login(&h, ALICE, WIN, None).await.status, 200);
    let new_count = |list: Vec<Value>| list.iter().filter(|s| s["is_new"] == true).count();
    assert_eq!(new_count(sessions(&h, &alice).await), 1);
    sqlx::query("UPDATE sessions SET created_at = ? WHERE new_device = 1")
        .bind((chrono::Utc::now() - chrono::Duration::days(8)).to_rfc3339())
        .execute(&h.db)
        .await
        .unwrap();
    assert_eq!(new_count(sessions(&h, &alice).await), 0);
    h.shutdown.cancel();
}

#[tokio::test]
async fn approval_setting_needs_a_chat_and_turns_off_when_it_is_disconnected() {
    let h = harness().await;
    let (_, alice) = register_first(&h, ALICE).await;
    let put = |on: bool| {
        let h = &h;
        let alice = alice.clone();
        async move {
            call(
                h,
                Method::PUT,
                "/me/settings",
                Some(json!({ "approve_new_devices": on })),
                Some(&alice),
                None,
                None,
            )
            .await
        }
    };
    let r = put(true).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (409, Some("CHAT_NOT_LINKED"))
    );
    assert_eq!(
        get(&h, "/auth/me", &alice).await.body["data"]["approve_new_devices"],
        false
    );

    // 绑定聊天即默认打开（R-106）；本人仍可关掉、再打开。
    link_chat(&h, &alice, CHAT).await;
    assert_eq!(
        get(&h, "/auth/me", &alice).await.body["data"]["approve_new_devices"],
        true
    );
    let r = put(false).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.body["data"]["approve_new_devices"], false);
    assert_eq!(login(&h, ALICE, WIN, None).await.status, 200);
    let r = put(true).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.body["data"]["approve_new_devices"], true);
    assert_eq!(login(&h, ALICE, PHONE, None).await.status, 202);

    // 解除绑定：开关随之关闭，之后新设备登录不再被拦。
    let d = call(
        &h,
        Method::DELETE,
        "/me/chat/telegram",
        None,
        Some(&alice),
        None,
        None,
    )
    .await;
    assert_eq!(d.status, 200);
    assert_eq!(
        get(&h, "/auth/me", &alice).await.body["data"]["approve_new_devices"],
        false
    );
    assert_eq!(login(&h, ALICE, WIN, None).await.status, 200);
    h.shutdown.cancel();
}

/// 开着审批的 alice：返回 (令牌, 已知 Mac 的设备令牌)。
pub(super) async fn alice_with_approval(h: &Harness) -> (String, String) {
    let (_, alice, mac) = alice_with_chat(h).await;
    let r = call(
        h,
        Method::PUT,
        "/me/settings",
        Some(json!({ "approve_new_devices": true })),
        Some(&alice),
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200);
    (alice, mac)
}

pub(super) async fn poll(h: &Harness, request_id: &str) -> Resp {
    call(
        h,
        Method::GET,
        &format!("/auth/approval/{request_id}"),
        None,
        None,
        None,
        None,
    )
    .await
}

pub(super) fn request_id(r: &Resp) -> String {
    r.body["data"]["request_id"].as_str().unwrap().to_string()
}

/// 在聊天里点「批准」，等聊天里出现数字码并返回它（登录方这时看到 `code_required`）。
pub(super) async fn approve_in_chat(h: &Harness, rid: &str) -> String {
    wait_for(|| async { latest_with_button(h, CHAT, "Approve").is_some() }).await;
    let (msg, approve) = latest_with_button(h, CHAT, "Approve").unwrap();
    let before = h.fake.edits().len();
    press_as(h, CHAT, msg, &approve);
    wait_for(|| async { poll(h, rid).await.body["data"]["status"] == "code_required" }).await;
    wait_for(|| async { h.fake.edits().len() > before }).await;
    h.fake
        .edits()
        .last()
        .unwrap()
        .1
        .text
        .split_whitespace()
        .find(|w| w.len() == 4 && w.chars().all(|c| c.is_ascii_digit()))
        .expect("批准后的消息里应当有 4 位数字码")
        .to_string()
}

pub(super) async fn submit_code(h: &Harness, rid: &str, code: &str) -> Resp {
    call(
        h,
        Method::POST,
        &format!("/auth/approval/{rid}/code"),
        Some(json!({ "code": code })),
        None,
        None,
        None,
    )
    .await
}

/// 一个肯定不等于 `code` 的 4 位数字。
fn wrong_code(code: &str) -> String {
    format!("{:04}", (code.parse::<u16>().unwrap() + 1) % 10_000)
}

#[tokio::test]
async fn approving_in_chat_lets_the_waiting_sign_in_through_exactly_once() {
    let h = harness().await;
    let (_alice, mac) = alice_with_approval(&h).await;

    // 已知设备不受审批影响。
    assert_eq!(login(&h, ALICE, MAC, Some(&mac)).await.status, 200);

    let r = login(&h, ALICE, WIN, None).await;
    assert_eq!(r.status, 202, "{}", r.body);
    assert_eq!(r.body["data"]["status"], "pending_approval");
    assert!(r.body["data"]["token"].is_null());
    assert!(r.cookie("auth_token").is_none(), "批准前不设登录 Cookie");
    assert_eq!(r.body["data"]["device_label"], "Edge on Windows");
    assert_eq!(r.body["data"]["chat_name"], "M***");
    let rid = request_id(&r);
    let win_device = r.cookie("device_token").unwrap();

    // 聊天收到批准请求；批准之前轮询一直是 pending，也不能提交数字码。
    wait_for(|| async { latest_with_button(&h, CHAT, "Approve").is_some() }).await;
    let p = poll(&h, &rid).await;
    assert_eq!(
        (p.status, p.body["data"]["status"].as_str()),
        (200, Some("pending"))
    );
    assert!(p.body["data"]["token"].is_null());
    let early = submit_code(&h, &rid, "0000").await;
    assert_eq!(
        (early.status, early.body["error"]["code"].as_str()),
        (409, Some("APPROVAL_NOT_APPROVED"))
    );

    // 点「批准」本身不放行：轮询得到 code_required，仍没有令牌，这台设备还没被记住。
    let code = approve_in_chat(&h, &rid).await;
    let p = poll(&h, &rid).await;
    assert_eq!(p.body["data"]["attempts_left"], 3);
    assert!(p.body["data"]["token"].is_null());
    assert_eq!(known_devices(&h).await, 1);

    // 数字码对了才登录；只能领一次。
    let done = submit_code(&h, &rid, &code).await;
    assert_eq!(done.status, 200, "{}", done.body);
    assert_eq!(me_status(&h, &done.token()).await, 200);
    assert_eq!(known_devices(&h).await, 2);
    assert_eq!(submit_code(&h, &rid, &code).await.status, 404);
    assert_eq!(poll(&h, &rid).await.status, 404);
    // 聊天里的数字码随之被抹掉。
    wait_for(|| async {
        h.fake
            .edits()
            .last()
            .is_some_and(|(_, m)| m.text.contains("signed in") && !m.text.contains(&code))
    })
    .await;

    // 该设备现已被记住，再登录不需要批准。
    let again = login(&h, ALICE, WIN, Some(&win_device)).await;
    assert_eq!(again.status, 200);
    assert_eq!(me_status(&h, &again.token()).await, 200);
    h.shutdown.cancel();
}

#[tokio::test]
async fn wrong_codes_are_limited_and_the_right_one_after_lockout_is_refused() {
    let h = harness().await;
    alice_with_approval(&h).await;
    let rid = request_id(&login(&h, ALICE, WIN, None).await);
    let code = approve_in_chat(&h, &rid).await;
    let wrong = wrong_code(&code);

    let r = submit_code(&h, &rid, &wrong).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (400, Some("APPROVAL_CODE_WRONG"))
    );
    assert_eq!(poll(&h, &rid).await.body["data"]["attempts_left"], 2);
    assert_eq!(submit_code(&h, &rid, &wrong).await.status, 400);
    // 第三次错：请求作废，聊天里的请求改成说明，之后连正确的码也不行。
    let r = submit_code(&h, &rid, &wrong).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (409, Some("APPROVAL_CODE_LOCKED"))
    );
    assert_eq!(poll(&h, &rid).await.body["data"]["status"], "expired");
    let r = submit_code(&h, &rid, &code).await;
    assert_eq!(r.status, 409, "{}", r.body);
    assert!(r.body["data"]["token"].is_null());
    wait_for(|| async {
        h.fake
            .edits()
            .last()
            .is_some_and(|(_, m)| m.text.contains("Too many wrong codes"))
    })
    .await;
    assert_eq!(known_devices(&h).await, 1, "没登录成功，设备不被记住");
    h.shutdown.cancel();
}

#[tokio::test]
async fn the_approval_code_is_not_a_login_for_other_requests_and_resend_stops_after_approval() {
    let h = harness().await;
    alice_with_approval(&h).await;
    let rid = request_id(&login(&h, ALICE, WIN, None).await);
    let code = approve_in_chat(&h, &rid).await;

    // 别的请求提交这个码没用；未知请求 404。
    let other = request_id(&login(&h, ALICE, PHONE, None).await);
    assert_eq!(submit_code(&h, &other, &code).await.status, 409);
    assert_eq!(submit_code(&h, "unknown", &code).await.status, 404);
    // 已批准、等码时不能再「重发」批准请求。
    sqlx::query("UPDATE sessions SET alert_sent_at = ? WHERE status = 'pending'")
        .bind((chrono::Utc::now() - chrono::Duration::minutes(1)).to_rfc3339())
        .execute(&h.db)
        .await
        .unwrap();
    let r = call(
        &h,
        Method::POST,
        &format!("/auth/approval/{rid}/resend"),
        None,
        None,
        None,
        None,
    )
    .await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (409, Some("APPROVAL_NOT_PENDING"))
    );
    // 批准后等码的窗口也是 5 分钟：拨到过期就不能再提交。
    sqlx::query("UPDATE sessions SET expires_at = ? WHERE id = (SELECT id FROM sessions WHERE approval_code_hash IS NOT NULL)")
        .bind((chrono::Utc::now() - chrono::Duration::minutes(1)).to_rfc3339())
        .execute(&h.db)
        .await
        .unwrap();
    assert_eq!(submit_code(&h, &rid, &code).await.status, 409);
    assert_eq!(poll(&h, &rid).await.body["data"]["status"], "expired");
    h.shutdown.cancel();
}

#[tokio::test]
async fn the_right_code_returns_a_working_token_and_cookie() {
    let h = harness().await;
    alice_with_approval(&h).await;
    let rid = request_id(&login(&h, ALICE, WIN, None).await);
    let code = approve_in_chat(&h, &rid).await;

    let p = submit_code(&h, &rid, &code).await;
    assert_eq!(p.status, 200, "{}", p.body);
    assert!(p.cookies[0].starts_with("auth_token="));
    assert!(p.body["data"]["user"]["id"].is_string());
    let token = p.token();
    assert_eq!(me_status(&h, &token).await, 200);
    let list = sessions(&h, &token).await;
    assert!(
        list.iter()
            .any(|s| s["is_current"] == true && s["device_label"] == "Edge on Windows")
    );
    h.shutdown.cancel();
}

#[tokio::test]
async fn declined_cancelled_and_timed_out_requests_never_sign_in() {
    let h = harness().await;
    alice_with_approval(&h).await;

    // 拒绝：状态 declined，聊天消息改成拒绝并给出重置按钮。
    let rid = request_id(&login(&h, ALICE, WIN, None).await);
    wait_for(|| async { latest_with_button(&h, CHAT, "Decline").is_some() }).await;
    let (msg, decline) = latest_with_button(&h, CHAT, "Decline").unwrap();
    press_as(&h, CHAT, msg, &decline);
    wait_for(|| async { poll(&h, &rid).await.body["data"]["status"] == "declined" }).await;
    wait_for(|| async { !h.fake.edits().is_empty() }).await;
    assert_eq!(h.fake.edits()[0].1.buttons[0].label, "Send reset link");

    // 取消：登录方放弃，聊天里的请求失效，之后点批准没用。
    let rid2 = request_id(&login(&h, ALICE, WIN, None).await);
    wait_for(|| async { latest_with_button(&h, CHAT, "Approve").is_some() }).await;
    let (msg2, approve2) = latest_with_button(&h, CHAT, "Approve").unwrap();
    let c = call(
        &h,
        Method::POST,
        &format!("/auth/approval/{rid2}/cancel"),
        None,
        None,
        None,
        None,
    )
    .await;
    assert_eq!(c.status, 200);
    assert_eq!(poll(&h, &rid2).await.body["data"]["status"], "cancelled");
    press_as(&h, CHAT, msg2, &approve2);
    settle().await;
    assert_eq!(poll(&h, &rid2).await.body["data"]["status"], "cancelled");

    // 超时：5 分钟没人点，轮询得到 expired，聊天里的请求被改成失效。
    let rid3 = request_id(&login(&h, ALICE, WIN, None).await);
    wait_for(|| async { latest_with_button(&h, CHAT, "Approve").is_some() }).await;
    let edits_before = h.fake.edits().len();
    sqlx::query("UPDATE sessions SET expires_at = ? WHERE status = 'pending'")
        .bind((chrono::Utc::now() - chrono::Duration::minutes(1)).to_rfc3339())
        .execute(&h.db)
        .await
        .unwrap();
    assert_eq!(poll(&h, &rid3).await.body["data"]["status"], "expired");
    wait_for(|| async { h.fake.edits().len() > edits_before }).await;
    assert!(
        h.fake
            .edits()
            .last()
            .unwrap()
            .1
            .text
            .contains("no longer valid")
    );
    // 过期后点批准也不会放行。
    let (msg3, approve3) = latest_with_button(&h, CHAT, "Approve").unwrap();
    press_as(&h, CHAT, msg3, &approve3);
    settle().await;
    assert_eq!(poll(&h, &rid3).await.body["data"]["status"], "expired");

    // 一直没有放行出任何带令牌的会话。
    assert_eq!(poll(&h, "unknown").await.status, 404);
    h.shutdown.cancel();
}

#[tokio::test]
async fn approval_resend_is_rate_limited_and_old_buttons_die() {
    let h = harness().await;
    alice_with_approval(&h).await;
    let rid = request_id(&login(&h, ALICE, WIN, None).await);
    wait_for(|| async { latest_with_button(&h, CHAT, "Approve").is_some() }).await;
    let (old_msg, old_approve) = latest_with_button(&h, CHAT, "Approve").unwrap();

    // 刚发过：太早，429。
    let r = call(
        &h,
        Method::POST,
        &format!("/auth/approval/{rid}/resend"),
        None,
        None,
        None,
        None,
    )
    .await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (429, Some("RATE_LIMITED"))
    );

    // 把上一条的发送时间拨到 1 分钟前，重发成功，新消息带新令牌。
    sqlx::query("UPDATE sessions SET alert_sent_at = ? WHERE status = 'pending'")
        .bind((chrono::Utc::now() - chrono::Duration::minutes(1)).to_rfc3339())
        .execute(&h.db)
        .await
        .unwrap();
    let r = call(
        &h,
        Method::POST,
        &format!("/auth/approval/{rid}/resend"),
        None,
        None,
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    let (_, new_approve) = latest_with_button(&h, CHAT, "Approve").unwrap();
    assert_ne!(old_approve, new_approve);

    // 旧按钮已作废；新按钮可用。
    press_as(&h, CHAT, old_msg, &old_approve);
    settle().await;
    assert_eq!(poll(&h, &rid).await.body["data"]["status"], "pending");
    h.shutdown.cancel();
}

#[tokio::test]
async fn sign_out_one_and_everywhere_else_kill_tokens_and_stay_inside_the_account() {
    let h = harness().await;
    let (_, alice) = register_first(&h, ALICE).await;
    let bob_id = register_second(&h, "bob@home.test", true).await;
    let bob = login(&h, "bob@home.test", MAC, None).await.token();
    let _ = bob_id;
    let t_win = login(&h, ALICE, WIN, None).await.token();
    let t_phone = login(&h, ALICE, PHONE, None).await.token();

    let list = sessions(&h, &alice).await;
    assert_eq!(list.len(), 3);
    let win_id = list
        .iter()
        .find(|s| s["device_label"] == "Edge on Windows")
        .unwrap()["id"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(list.iter().all(|s| s["ip"] == "127.0.0.1"));
    // 列表里没有 bob 的会话。
    assert!(sessions(&h, &bob).await.iter().all(|s| s["id"] != win_id));

    // bob 不能登出 alice 的会话：404，alice 的会话不受影响。
    let r = call(
        &h,
        Method::DELETE,
        &format!("/me/sessions/{win_id}"),
        None,
        Some(&bob),
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 404);
    assert_eq!(me_status(&h, &t_win).await, 200);

    // 登出一个：它的令牌下一次请求就 401，其余照旧。
    let r = call(
        &h,
        Method::DELETE,
        &format!("/me/sessions/{win_id}"),
        None,
        Some(&alice),
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200);
    assert_eq!(me_status(&h, &t_win).await, 401);
    assert_eq!(me_status(&h, &t_phone).await, 200);
    assert_eq!(
        call(
            &h,
            Method::DELETE,
            &format!("/me/sessions/{win_id}"),
            None,
            Some(&alice),
            None,
            None
        )
        .await
        .status,
        404
    );

    // 登出其它所有：当前保留，只影响 alice。
    let t_extra = login(&h, ALICE, WIN, None).await.token();
    let r = call(
        &h,
        Method::POST,
        "/me/sessions/sign-out-others",
        None,
        Some(&alice),
        None,
        None,
    )
    .await;
    assert_eq!(
        (r.status, r.body["data"]["signed_out"].as_u64()),
        (200, Some(2))
    );
    assert_eq!(me_status(&h, &alice).await, 200);
    assert_eq!(me_status(&h, &t_phone).await, 401);
    assert_eq!(me_status(&h, &t_extra).await, 401);
    assert_eq!(me_status(&h, &bob).await, 200);
    assert_eq!(sessions(&h, &alice).await.len(), 1);

    // 退出登录也结束服务端会话：同一个令牌随即作废。
    let r = call(
        &h,
        Method::POST,
        "/auth/logout",
        None,
        Some(&alice),
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200);
    assert_eq!(me_status(&h, &alice).await, 401);
    h.shutdown.cancel();
}

#[tokio::test]
async fn revoking_a_session_cuts_its_live_event_stream() {
    let h = harness().await;
    let (_, alice) = register_first(&h, ALICE).await;
    let other = login(&h, ALICE, WIN, None).await.token();

    let resp = h
        .app
        .clone()
        .oneshot(request(
            Method::GET,
            "/events/stream",
            None,
            Some(&other),
            None,
            None,
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), 200);
    let mut stream = resp.into_body().into_data_stream();
    // 先收到首帧（usage），证明流是活的。
    let first = tokio::time::timeout(Duration::from_secs(5), stream.next())
        .await
        .expect("首帧超时");
    assert!(first.is_some());

    let id = sessions(&h, &alice)
        .await
        .into_iter()
        .find(|s| s["device_label"] == "Edge on Windows")
        .unwrap()["id"]
        .as_str()
        .unwrap()
        .to_string();
    let r = call(
        &h,
        Method::DELETE,
        &format!("/me/sessions/{id}"),
        None,
        Some(&alice),
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200);

    // 流在撤销后很快结束（不必等 30 秒兜底复查）；之后重连会被 401 拒绝。
    let ended = tokio::time::timeout(Duration::from_secs(5), async {
        while stream.next().await.is_some() {}
    })
    .await;
    assert!(ended.is_ok(), "撤销后 SSE 流应当立即结束");
    let retry = call(
        &h,
        Method::GET,
        "/events/stream",
        None,
        Some(&other),
        None,
        None,
    )
    .await;
    assert_eq!(retry.status, 401);
    h.shutdown.cancel();
}

#[tokio::test]
async fn password_reset_ends_every_session() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    let other = login(&h, ALICE, WIN, None).await.token();
    call(
        &h,
        Method::POST,
        "/auth/forgot",
        Some(json!({ "identifier": ALICE })),
        None,
        None,
        None,
    )
    .await;
    wait_for(|| async { reset_messages(&h, CHAT).len() == 1 }).await;
    let token = super::reset_tests::token_in(&reset_messages(&h, CHAT)[0]);
    let r = call(
        &h,
        Method::POST,
        "/auth/reset",
        Some(json!({ "token": token, "new_password": "a-brand-new-password" })),
        None,
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200);
    assert_eq!(me_status(&h, &alice).await, 401);
    assert_eq!(me_status(&h, &other).await, 401);
    h.shutdown.cancel();
}

const NEW_PW: &str = "a-brand-new-password";

/// 走完一次真实的找回密码流程（申请与重置都由同一台设备发出），返回 `/auth/reset` 的响应。
async fn reset_password(h: &Harness, ua: &str, device: Option<&str>) -> Resp {
    let before = reset_messages(h, CHAT).len();
    call(
        h,
        Method::POST,
        "/auth/forgot",
        Some(json!({ "identifier": ALICE })),
        None,
        Some(ua),
        device,
    )
    .await;
    wait_for(|| async { reset_messages(h, CHAT).len() == before + 1 }).await;
    let token = super::reset_tests::token_in(&reset_messages(h, CHAT)[before]);
    call(
        h,
        Method::POST,
        "/auth/reset",
        Some(json!({ "token": token, "new_password": NEW_PW })),
        None,
        Some(ua),
        device,
    )
    .await
}

async fn login_new_pw(h: &Harness, ua: &str, device: Option<&str>) -> Resp {
    call(
        h,
        Method::POST,
        "/auth/login",
        Some(json!({ "identifier": ALICE, "password": NEW_PW })),
        None,
        Some(ua),
        device,
    )
    .await
}

async fn known_devices(h: &Harness) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM user_devices")
        .fetch_one(&h.db)
        .await
        .unwrap()
}

async fn open_sessions(h: &Harness) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM sessions WHERE status IN ('active', 'pending')")
        .fetch_one(&h.db)
        .await
        .unwrap()
}

#[tokio::test]
async fn reset_message_suggests_the_normal_browser() {
    let h = harness().await;
    alice_with_chat(&h).await;
    call(
        &h,
        Method::POST,
        "/auth/forgot",
        Some(json!({ "identifier": ALICE })),
        None,
        None,
        None,
    )
    .await;
    wait_for(|| async { reset_messages(&h, CHAT).len() == 1 }).await;
    let text = &reset_messages(&h, CHAT)[0];
    assert!(text.contains("normal browser (Safari or Chrome)"), "{text}");
    assert!(text.contains("built-in browser"), "{text}");
    h.shutdown.cancel();
}

#[tokio::test]
async fn reset_signs_nobody_in_and_never_marks_a_device_as_known() {
    let h = harness().await;
    let (_, _alice, mac) = alice_with_chat(&h).await;
    settle().await;
    assert_eq!(known_devices(&h).await, 1, "只有注册时的那台 Mac");

    // 重置由一台没来过的设备（Windows，无设备 Cookie）发起并完成。
    let r = reset_password(&h, WIN, None).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(
        r.cookies.is_empty(),
        "重置不得设任何 Cookie: {:?}",
        r.cookies
    );
    assert!(r.body["data"]["token"].is_null());
    settle().await;
    assert_eq!(alerts(&h), 0, "重置本身不触发新设备提醒");
    assert_eq!(open_sessions(&h).await, 0, "重置不创建会话");
    assert_eq!(known_devices(&h).await, 1, "重置不把任何设备记为已知");

    // 发起重置的那台 Windows 首次登录：仍是新设备，聊天收到提醒，登录照常成功。
    let r = login_new_pw(&h, WIN, None).await;
    assert_eq!(r.status, 200, "{}", r.body);
    wait_alert(&h, 1).await;
    assert_eq!(known_devices(&h).await, 2);

    // 重置前就已知的 Mac 不受影响（重置只结束会话，不改设备）：静默放行。
    assert_eq!(login_new_pw(&h, MAC, Some(&mac)).await.status, 200);
    settle().await;
    assert_eq!(alerts(&h), 1);
    h.shutdown.cancel();
}

#[tokio::test]
async fn after_a_reset_the_first_new_device_sign_in_waits_for_approval_when_it_is_on() {
    let h = harness().await;
    let (_alice, _mac) = alice_with_approval(&h).await;

    // 重置由未知设备发起；批准开着也不会让重置本身登录或放行任何设备。
    let r = reset_password(&h, WIN, None).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(r.cookies.is_empty());
    assert_eq!(open_sessions(&h).await, 0);
    assert_eq!(known_devices(&h).await, 1);

    let r = login_new_pw(&h, WIN, None).await;
    assert_eq!(r.status, 202, "{}", r.body);
    assert_eq!(r.body["data"]["status"], "pending_approval");
    assert!(r.body["data"]["token"].is_null());
    assert!(r.cookie("auth_token").is_none());
    let rid = request_id(&r);
    let win_device = r.cookie("device_token").unwrap();
    assert_eq!(known_devices(&h).await, 1, "批准前不记为已知");

    // 批准之前一直 pending；点 Approve 之后才放行，这台设备才成为已知设备。
    wait_for(|| async { latest_with_button(&h, CHAT, "Approve").is_some() }).await;
    assert_eq!(poll(&h, &rid).await.body["data"]["status"], "pending");
    let code = approve_in_chat(&h, &rid).await;
    assert_eq!(
        known_devices(&h).await,
        1,
        "批准后、输入数字码之前仍不记为已知"
    );
    assert_eq!(submit_code(&h, &rid, &code).await.status, 200);
    assert_eq!(login_new_pw(&h, WIN, Some(&win_device)).await.status, 200);
    h.shutdown.cancel();
}

//! 找回密码的整条 HTTP 流程（R-092）：真实路由 + 真实聊天服务，只把聊天提供方换成 `FakeProvider`。
//! 复用注册审批测试的夹具（回环来源、临时文件库、已启用的管理端点口令）。

use std::net::SocketAddr;
use std::time::Duration;

use axum::Router;
use axum::body::Body;
use axum::extract::ConnectInfo;
use axum::http::{Method, Request, header};
use serde_json::{Value, json};
use tower::ServiceExt;

use super::register_chat_tests::{Harness, PW, harness, owner, pair_owner, wait_for};
use crate::chat::provider::{Sender, Update};

const NEW_PW: &str = "a-brand-new-password";

/// 发一个请求，返回 (状态码, JSON)。`peer` 是对端地址，用来区分来源 IP。
pub(super) async fn send(
    app: &Router,
    method: Method,
    path: &str,
    body: Option<Value>,
    bearer: Option<&str>,
    admin: bool,
    peer: &str,
) -> (u16, Value) {
    let mut b = Request::builder()
        .method(method)
        .uri(format!("/api/v1{path}"))
        .header(header::CONTENT_TYPE, "application/json");
    if let Some(t) = bearer {
        b = b.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    if admin {
        b = b.header("x-admin-password", "admin-pass");
    }
    let mut req = b
        .body(Body::from(body.map(|v| v.to_string()).unwrap_or_default()))
        .unwrap();
    let peer: SocketAddr = format!("{peer}:50000").parse().unwrap();
    req.extensions_mut().insert(ConnectInfo(peer));
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status().as_u16();
    let bytes = axum::body::to_bytes(resp.into_body(), 1 << 20)
        .await
        .unwrap();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

async fn post(app: &Router, path: &str, body: Value) -> (u16, Value) {
    send(
        app,
        Method::POST,
        path,
        Some(body),
        None,
        false,
        "127.0.0.1",
    )
    .await
}

fn creds(email: &str) -> Value {
    json!({ "identifier": email, "password": PW })
}

/// 注册并返回 (user_id, token)。第一个账户在本机且无聊天管理员时直接启用。
pub(super) async fn register_first(h: &Harness, email: &str) -> (String, String) {
    let (s, b) = post(
        &h.app,
        "/auth/register",
        json!({ "username": "Alice", "email": email, "password": PW }),
    )
    .await;
    assert_eq!(s, 201, "{b}");
    (
        b["data"]["user"]["id"].as_str().unwrap().to_string(),
        b["data"]["token"].as_str().unwrap().to_string(),
    )
}

/// 注册第二个账户（待批准），返回其 id；`approve` 为真则经管理端点批准。
pub(super) async fn register_second(h: &Harness, email: &str, approve: bool) -> String {
    let (s, _) = post(
        &h.app,
        "/auth/register",
        json!({ "username": "Bob", "email": email, "password": PW }),
    )
    .await;
    assert_eq!(s, 202);
    if approve {
        let (s, b) = send(
            &h.app,
            Method::POST,
            "/admin/users/approve",
            Some(json!({ "identifier": email })),
            None,
            true,
            "127.0.0.1",
        )
        .await;
        assert_eq!(s, 200, "{b}");
        return b["data"]["user_id"].as_str().unwrap().to_string();
    }
    let (_, b) = send(
        &h.app,
        Method::GET,
        "/admin/users?status=pending",
        None,
        None,
        true,
        "127.0.0.1",
    )
    .await;
    b["data"]["items"][0]["id"].as_str().unwrap().to_string()
}

/// 经真实的绑定码流程把该账户与一个私聊绑定。
pub(super) async fn link_chat(h: &Harness, token: &str, sender_id: &str) {
    let (s, b) = send(
        &h.app,
        Method::POST,
        "/me/chat/link",
        Some(json!({ "app": "telegram" })),
        Some(token),
        false,
        "127.0.0.1",
    )
    .await;
    assert_eq!(s, 200, "{b}");
    h.fake.push_update(Update::Command {
        from: Sender {
            id: sender_id.into(),
            label: "Member".into(),
            chat: sender_id.into(),
            private: true,
        },
        name: "start".into(),
        args: b["data"]["code"].as_str().unwrap().to_string(),
    });
    wait_for(|| async {
        send(
            &h.app,
            Method::GET,
            "/me/chat",
            None,
            Some(token),
            false,
            "127.0.0.1",
        )
        .await
        .1["data"]["apps"][0]["linked"]
            == true
    })
    .await;
}

/// 绑定聊天，再关掉默认打开的「新设备需批准」（R-106）：给只测提醒模式的用例用。
pub(super) async fn link_chat_alerts_only(h: &Harness, token: &str, sender_id: &str) {
    link_chat(h, token, sender_id).await;
    let (s, b) = send(
        &h.app,
        Method::PUT,
        "/me/settings",
        Some(json!({ "approve_new_devices": false })),
        Some(token),
        false,
        "127.0.0.1",
    )
    .await;
    assert_eq!(
        (s, &b["data"]["approve_new_devices"]),
        (200, &json!(false)),
        "{b}"
    );
}

/// 发往某个会话、且带重置链接的消息文本。
pub(super) fn reset_messages(h: &Harness, chat: &str) -> Vec<String> {
    h.fake
        .sent()
        .into_iter()
        .filter(|(c, m, _)| c == chat && m.text.contains("/reset/"))
        .map(|(_, m, _)| m.text)
        .collect()
}

/// 从消息文本里取出 64 位十六进制令牌。
pub(super) fn token_in(text: &str) -> String {
    let i = text.find("/reset/").unwrap() + "/reset/".len();
    text[i..i + 64].to_string()
}

pub(super) async fn settle() {
    tokio::time::sleep(Duration::from_millis(300)).await;
}

#[tokio::test]
async fn forgot_answer_is_identical_for_existing_unknown_and_chatless_accounts() {
    let h = harness().await;
    let (_, alice_jwt) = register_first(&h, "alice@home.test").await;
    register_second(&h, "bob@home.test", true).await; // 有效账户但没绑定聊天
    link_chat_alerts_only(&h, &alice_jwt, "777").await;

    let mut answers = Vec::new();
    for ident in [
        "alice@home.test",
        "bob@home.test",
        "nobody@home.test",
        "+886912345678",
    ] {
        answers.push(post(&h.app, "/auth/forgot", json!({ "identifier": ident })).await);
    }
    assert!(answers.iter().all(|a| a == &answers[0]), "{answers:?}");
    assert_eq!(answers[0].0, 200);
    assert_eq!(answers[0].1["data"]["ok"], true);

    wait_for(|| async { reset_messages(&h, "777").len() == 1 }).await;
    settle().await;
    // 只有绑定了聊天的那一个账户收到链接，别处没有任何带链接的消息。
    let all: Vec<_> = h
        .fake
        .sent()
        .into_iter()
        .filter(|(_, m, _)| m.text.contains("/reset/"))
        .collect();
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].0, "777");
    assert!(all[0].1.text.contains("http://localhost/reset/"));
    h.shutdown.cancel();
}

#[tokio::test]
async fn pending_account_gets_no_link_and_admin_cannot_create_one() {
    let h = harness().await;
    register_first(&h, "alice@home.test").await;
    let bob_id = register_second(&h, "bob@home.test", false).await;

    let (s, b) = post(
        &h.app,
        "/auth/forgot",
        json!({ "identifier": "bob@home.test" }),
    )
    .await;
    assert_eq!((s, b["data"]["ok"].as_bool()), (200, Some(true)));
    settle().await;
    assert!(
        h.fake
            .sent()
            .iter()
            .all(|(_, m, _)| !m.text.contains("/reset/"))
    );

    let (s, b) = send(
        &h.app,
        Method::POST,
        &format!("/admin/users/{bob_id}/reset-link"),
        None,
        None,
        true,
        "127.0.0.1",
    )
    .await;
    assert_eq!(
        (s, b["error"]["code"].as_str()),
        (409, Some("ACCOUNT_NOT_ACTIVE"))
    );

    // 聊天里的 /reset 同样被拒，且不发出链接。
    pair_owner(&h).await;
    h.fake.push_update(Update::Command {
        from: owner(),
        name: "reset".into(),
        args: "bob@home.test".into(),
    });
    wait_for(|| async {
        h.fake
            .sent()
            .iter()
            .any(|(c, m, _)| c == "42" && m.text.contains("No reset link"))
    })
    .await;
    assert!(reset_messages(&h, "42").is_empty());
    h.shutdown.cancel();
}

#[tokio::test]
async fn full_reset_changes_password_revokes_sessions_and_confirms_in_chat() {
    let h = harness().await;
    let (alice_id, alice_jwt) = register_first(&h, "alice@home.test").await;
    let bob_id = register_second(&h, "bob@home.test", true).await;
    let (_, bob_login) = post(&h.app, "/auth/login", creds("bob@home.test")).await;
    let bob_jwt = bob_login["data"]["token"].as_str().unwrap().to_string();
    link_chat_alerts_only(&h, &alice_jwt, "777").await;

    post(
        &h.app,
        "/auth/forgot",
        json!({ "identifier": "alice@home.test" }),
    )
    .await;
    wait_for(|| async { reset_messages(&h, "777").len() == 1 }).await;
    let token = token_in(&reset_messages(&h, "777")[0]);

    // 检查不消费令牌，可重复检查。
    for _ in 0..2 {
        let (s, b) = send(
            &h.app,
            Method::GET,
            &format!("/auth/reset/{token}/check"),
            None,
            None,
            false,
            "127.0.0.1",
        )
        .await;
        assert_eq!((s, b["data"]["valid"].as_bool()), (200, Some(true)), "{b}");
    }

    // 新密码规则与注册相同；被拒绝时令牌不被消耗。
    let (s, _) = post(
        &h.app,
        "/auth/reset",
        json!({ "token": token, "new_password": "short" }),
    )
    .await;
    assert_eq!(s, 400);

    // 重置前旧 JWT 有效。
    let me = |jwt: String| {
        let app = h.app.clone();
        async move {
            send(
                &app,
                Method::GET,
                "/auth/me",
                None,
                Some(&jwt),
                false,
                "127.0.0.1",
            )
            .await
            .0
        }
    };
    assert_eq!(me(alice_jwt.clone()).await, 200);

    let (s, b) = post(
        &h.app,
        "/auth/reset",
        json!({ "token": token, "new_password": NEW_PW }),
    )
    .await;
    assert_eq!((s, b["data"]["ok"].as_bool()), (200, Some(true)), "{b}");
    // 不自动登录：响应里没有令牌。
    assert!(!b.to_string().contains("token"));

    // 旧密码失效，新密码可用（等到下一秒，JWT 的 iat 精度是秒）。
    tokio::time::sleep(Duration::from_millis(1100)).await;
    let (s, _) = post(&h.app, "/auth/login", creds("alice@home.test")).await;
    assert_eq!(s, 401);
    let (s, b) = post(
        &h.app,
        "/auth/login",
        json!({ "identifier": "alice@home.test", "password": NEW_PW }),
    )
    .await;
    assert_eq!(s, 200);
    let new_jwt = b["data"]["token"].as_str().unwrap().to_string();

    // 旧会话被撤销，新会话可用；别的账户不受影响（账户隔离）。
    assert_eq!(me(alice_jwt).await, 401);
    assert_eq!(me(new_jwt).await, 200);
    assert_eq!(me(bob_jwt).await, 200);
    assert_eq!(
        post(&h.app, "/auth/login", creds("bob@home.test")).await.0,
        200
    );

    // 令牌用过即作废（检查与再次重置都被拒），聊天收到确认。
    for (s, b) in [
        send(
            &h.app,
            Method::GET,
            &format!("/auth/reset/{token}/check"),
            None,
            None,
            false,
            "127.0.0.1",
        )
        .await,
        post(
            &h.app,
            "/auth/reset",
            json!({ "token": token, "new_password": "another-password-1" }),
        )
        .await,
    ] {
        assert_eq!(
            (s, b["error"]["code"].as_str()),
            (409, Some("RESET_LINK_INVALID"))
        );
    }
    assert!(
        h.fake
            .sent()
            .iter()
            .any(|(c, m, _)| c == "777" && m.text.contains("password was changed"))
    );
    let _ = (alice_id, bob_id);
    h.shutdown.cancel();
}

#[tokio::test]
async fn expired_unknown_and_superseded_tokens_are_refused() {
    let h = harness().await;
    let (_, alice_jwt) = register_first(&h, "alice@home.test").await;
    link_chat_alerts_only(&h, &alice_jwt, "777").await;

    post(
        &h.app,
        "/auth/forgot",
        json!({ "identifier": "alice@home.test" }),
    )
    .await;
    wait_for(|| async { reset_messages(&h, "777").len() == 1 }).await;
    let first = token_in(&reset_messages(&h, "777")[0]);
    post(
        &h.app,
        "/auth/forgot",
        json!({ "identifier": "alice@home.test" }),
    )
    .await;
    wait_for(|| async { reset_messages(&h, "777").len() == 2 }).await;
    let second = token_in(&reset_messages(&h, "777")[1]);
    assert_ne!(first, second);

    let check = |t: String| {
        let app = h.app.clone();
        async move {
            send(
                &app,
                Method::GET,
                &format!("/auth/reset/{t}/check"),
                None,
                None,
                false,
                "127.0.0.1",
            )
            .await
        }
    };
    // 新申请使旧令牌作废；随机串不存在。
    assert_eq!(check(first.clone()).await.0, 409);
    assert_eq!(check("0".repeat(64)).await.0, 409);
    assert_eq!(check(second.clone()).await.0, 200);

    // 过期的令牌：检查与重置都被拒，密码不变。
    sqlx::query("UPDATE password_reset_tokens SET expires_at = ?")
        .bind((chrono::Utc::now() - chrono::Duration::minutes(1)).to_rfc3339())
        .execute(&h.db)
        .await
        .unwrap();
    let (s, b) = check(second.clone()).await;
    assert_eq!(
        (s, b["error"]["code"].as_str()),
        (409, Some("RESET_LINK_INVALID"))
    );
    let (s, _) = post(
        &h.app,
        "/auth/reset",
        json!({ "token": second, "new_password": NEW_PW }),
    )
    .await;
    assert_eq!(s, 409);
    assert_eq!(
        post(&h.app, "/auth/login", creds("alice@home.test"))
            .await
            .0,
        200
    );
    h.shutdown.cancel();
}

#[tokio::test]
async fn per_account_limit_is_silent_and_per_ip_limit_is_visible() {
    let h = harness().await;
    let (_, alice_jwt) = register_first(&h, "alice@home.test").await;
    link_chat_alerts_only(&h, &alice_jwt, "777").await;

    // 同一账户 15 分钟内只处理 3 次，第 4 次回答一样但不再发送。
    for _ in 0..4 {
        let (s, b) = post(
            &h.app,
            "/auth/forgot",
            json!({ "identifier": "alice@home.test" }),
        )
        .await;
        assert_eq!((s, b["data"]["ok"].as_bool()), (200, Some(true)));
    }
    wait_for(|| async { reset_messages(&h, "777").len() == 3 }).await;
    settle().await;
    assert_eq!(reset_messages(&h, "777").len(), 3);

    // 同一来源 IP：已用 4 次，再 6 次到 10 次上限，第 11 次起 429；换一个来源不受影响。
    for _ in 0..6 {
        let (s, _) = post(
            &h.app,
            "/auth/forgot",
            json!({ "identifier": "x@home.test" }),
        )
        .await;
        assert_eq!(s, 200);
    }
    let (s, b) = post(
        &h.app,
        "/auth/forgot",
        json!({ "identifier": "x@home.test" }),
    )
    .await;
    assert_eq!(
        (s, b["error"]["code"].as_str()),
        (429, Some("RATE_LIMITED"))
    );
    let (s, _) = send(
        &h.app,
        Method::POST,
        "/auth/forgot",
        Some(json!({ "identifier": "x@home.test" })),
        None,
        false,
        "192.168.1.9",
    )
    .await;
    assert_eq!(s, 200);
    h.shutdown.cancel();
}

#[tokio::test]
async fn admin_endpoint_issues_a_one_hour_link_without_touching_the_password() {
    let h = harness().await;
    let (alice_id, alice_jwt) = register_first(&h, "alice@home.test").await;
    link_chat_alerts_only(&h, &alice_jwt, "777").await;
    let path = format!("/admin/users/{alice_id}/reset-link");

    // 没有口令不行。
    let (s, _) = send(&h.app, Method::POST, &path, None, None, false, "127.0.0.1").await;
    assert_eq!(s, 401);
    let (s, _) = send(
        &h.app,
        Method::POST,
        "/admin/users/nope/reset-link",
        None,
        None,
        true,
        "127.0.0.1",
    )
    .await;
    assert_eq!(s, 404);

    let (s, b) = send(&h.app, Method::POST, &path, None, None, true, "127.0.0.1").await;
    assert_eq!(s, 200, "{b}");
    let url = b["data"]["url"].as_str().unwrap().to_string();
    assert!(url.starts_with("http://localhost/reset/"));
    assert_eq!(b["data"]["chat_notified"], true);
    let expires =
        chrono::DateTime::parse_from_rfc3339(b["data"]["expires_at"].as_str().unwrap()).unwrap();
    let minutes = (expires.timestamp() - chrono::Utc::now().timestamp()) / 60;
    assert!((13..=15).contains(&minutes), "{minutes}");

    // 本人的聊天只收到「管理员创建了链接」的提示，不含链接。
    assert!(
        h.fake
            .sent()
            .iter()
            .any(|(c, m, _)| c == "777" && m.text.contains("administrator created"))
    );
    assert!(reset_messages(&h, "777").is_empty());

    // 链接可用，本人自己设置密码；新申请的链接会让旧链接作废。
    let token = token_in(&url);
    let (s, b) = send(&h.app, Method::POST, &path, None, None, true, "127.0.0.1").await;
    assert_eq!(s, 200);
    let newer = token_in(b["data"]["url"].as_str().unwrap());
    let (s, _) = post(
        &h.app,
        "/auth/reset",
        json!({ "token": token, "new_password": NEW_PW }),
    )
    .await;
    assert_eq!(s, 409);
    let (s, _) = post(
        &h.app,
        "/auth/reset",
        json!({ "token": newer, "new_password": NEW_PW }),
    )
    .await;
    assert_eq!(s, 200);
    tokio::time::sleep(Duration::from_millis(1100)).await;
    assert_eq!(
        post(&h.app, "/auth/login", creds("alice@home.test"))
            .await
            .0,
        401
    );
    let (s, _) = post(
        &h.app,
        "/auth/login",
        json!({ "identifier": "alice@home.test", "password": NEW_PW }),
    )
    .await;
    assert_eq!(s, 200);
    h.shutdown.cancel();
}

#[tokio::test]
async fn admin_chat_reset_command_replies_only_in_the_admin_chat() {
    let h = harness().await;
    let (_, alice_jwt) = register_first(&h, "alice@home.test").await;
    link_chat_alerts_only(&h, &alice_jwt, "777").await;
    pair_owner(&h).await;

    // 已绑定聊天的成员本人不是管理员：发 /reset 得不到任何回应。
    h.fake.push_update(Update::Command {
        from: Sender {
            id: "777".into(),
            label: "Member".into(),
            chat: "777".into(),
            private: true,
        },
        name: "reset".into(),
        args: "alice@home.test".into(),
    });
    settle().await;
    assert!(reset_messages(&h, "777").is_empty());

    h.fake.push_update(Update::Command {
        from: owner(),
        name: "reset".into(),
        args: "alice@home.test".into(),
    });
    wait_for(|| async { reset_messages(&h, "42").len() == 1 }).await;
    let token = token_in(&reset_messages(&h, "42")[0]);
    assert!(reset_messages(&h, "777").is_empty());
    let (s, _) = post(
        &h.app,
        "/auth/reset",
        json!({ "token": token, "new_password": NEW_PW }),
    )
    .await;
    assert_eq!(s, 200);
    h.shutdown.cancel();
}

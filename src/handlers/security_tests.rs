//! R-103 的 HTTP 流程测试：管理员解除成员的聊天绑定、绑定登录方式后的聊天通知与「不是我，移除」、
//! 解除登录方式要在聊天里批准（没有聊天则要求最近重新验证）、最后一种方式不能解除、
//! 以及每一种登录方式的新设备批准都要数字码。真实路由 + 真实聊天服务，只把聊天提供方换成 `FakeProvider`。

use axum::http::Method;
use serde_json::{Value, json};

use super::register_chat_tests::{Harness, PW, harness, owner, pair_owner, wait_for};
use super::reset_tests::{link_chat, register_first, register_second, send, settle};
use super::sessions_tests::{
    ALICE, CHAT, Resp, WIN, alice_with_approval, alice_with_chat, approve_in_chat, call, get,
    latest_with_button, login, me_status, poll, press_as, request_id, submit_code,
};
use crate::chat::provider::Update;

/// 以管理员口令（回环来源）调用管理端点。
async fn admin(h: &Harness, method: Method, path: &str) -> (u16, Value) {
    send(&h.app, method, path, None, None, true, "127.0.0.1").await
}

async fn authed(h: &Harness, method: Method, path: &str, token: &str, body: Option<Value>) -> Resp {
    call(h, method, path, body, Some(token), None, None).await
}

/// 当前用户已绑定的登录方式（`/auth/me` 的 identities 里的 provider）。
async fn providers(h: &Harness, token: &str) -> Vec<String> {
    get(h, "/auth/me", token).await.body["data"]["identities"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["provider"].as_str().unwrap().to_string())
        .collect()
}

async fn link_google(h: &Harness, token: &str, id_token: &str) -> Resp {
    authed(
        h,
        Method::POST,
        "/auth/firebase/link",
        token,
        Some(json!({ "id_token": id_token })),
    )
    .await
}

fn has_google(list: &[String]) -> bool {
    list.iter().any(|p| p == "google")
}

/// 管理员对某个账户的聊天指令。
fn admin_says(h: &Harness, name: &str, args: &str) {
    h.fake.push_update(Update::Command {
        from: owner(),
        name: name.into(),
        args: args.into(),
    });
}

fn replies_to_owner(h: &Harness) -> Vec<String> {
    h.fake
        .sent()
        .into_iter()
        .filter(|(c, _, _)| c == "42")
        .map(|(_, m, _)| m.text)
        .collect()
}

// ---- (b) 管理员解除成员的聊天绑定 ----

#[tokio::test]
async fn admin_endpoint_disconnects_the_chat_turns_approval_off_and_flags_the_member() {
    let h = harness().await;
    let (alice, _) = alice_with_approval(&h).await;
    let id = get(&h, "/auth/me", &alice).await.body["data"]["id"]
        .as_str()
        .unwrap()
        .to_string();

    let (_, list) = admin(&h, Method::GET, "/admin/users").await;
    assert_eq!(
        list["data"]["items"][0]["chat_links"],
        json!([{"app": "telegram", "unreachable": false}])
    );
    sqlx::query("UPDATE member_app_links SET unreachable_at = 'now'")
        .execute(&h.db)
        .await
        .unwrap();
    let (_, list) = admin(&h, Method::GET, "/admin/users").await;
    assert_eq!(
        list["data"]["items"][0]["chat_links"],
        json!([{"app": "telegram", "unreachable": true}])
    );
    assert_eq!(
        authed(&h, Method::GET, "/me/chat", &alice, None).await.body["data"]["apps"][0]["unreachable"],
        true
    );

    // 没有管理员口令：401，什么也没变。
    let denied = call(
        &h,
        Method::DELETE,
        &format!("/admin/users/{id}/chat/telegram"),
        None,
        None,
        None,
        None,
    )
    .await;
    assert_eq!(denied.status, 401);
    assert_eq!(
        authed(&h, Method::GET, "/me/chat", &alice, None).await.body["data"]["apps"][0]["linked"],
        true
    );

    let (s, b) = admin(
        &h,
        Method::DELETE,
        &format!("/admin/users/{id}/chat/telegram"),
    )
    .await;
    assert_eq!((s, &b["data"]["was_linked"]), (200, &json!(true)), "{b}");

    // 与成员自己的断开一样：绑定没了、「新设备需批准」关了；另外成员下次看到提示。
    assert_eq!(
        authed(&h, Method::GET, "/me/chat", &alice, None).await.body["data"]["apps"][0]["linked"],
        false
    );
    let me = get(&h, "/auth/me", &alice).await;
    assert_eq!(me.body["data"]["approve_new_devices"], false);
    assert_eq!(me.body["data"]["chat_unlinked_by_admin"], true);
    let (_, list) = admin(&h, Method::GET, "/admin/users").await;
    assert_eq!(list["data"]["items"][0]["chat_links"], json!([]));

    // 新设备现在直接放行（没有批准、没有聊天提醒）；登录响应里的用户信息带着提示标记。
    let r = login(&h, ALICE, WIN, None).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.body["data"]["user"]["chat_unlinked_by_admin"], true);

    // 幂等：再来一次没有绑定可解除，也不改标记。
    let (s, b) = admin(
        &h,
        Method::DELETE,
        &format!("/admin/users/{id}/chat/telegram"),
    )
    .await;
    assert_eq!((s, &b["data"]["was_linked"]), (200, &json!(false)));
    // 不存在的账户 404。
    assert_eq!(
        admin(&h, Method::DELETE, "/admin/users/nope/chat").await.0,
        404
    );

    // 点「知道了」清除标记。
    let ok = authed(
        &h,
        Method::POST,
        "/me/chat/unlinked-notice/dismiss",
        &alice,
        None,
    )
    .await;
    assert_eq!(ok.status, 200);
    assert_eq!(
        get(&h, "/auth/me", &alice).await.body["data"]["chat_unlinked_by_admin"],
        false
    );
    h.shutdown.cancel();
}

#[tokio::test]
async fn linking_the_chat_again_clears_the_admin_unlink_notice() {
    let h = harness().await;
    let (id, alice, _) = alice_with_chat(&h).await;
    admin(
        &h,
        Method::DELETE,
        &format!("/admin/users/{id}/chat/telegram"),
    )
    .await;
    assert_eq!(
        get(&h, "/auth/me", &alice).await.body["data"]["chat_unlinked_by_admin"],
        true
    );
    link_chat(&h, &alice, CHAT).await;
    let me = get(&h, "/auth/me", &alice).await;
    assert_eq!(me.body["data"]["chat_unlinked_by_admin"], false);
    // 解除时关掉的审批，重新绑定后又默认打开（R-106）。
    assert_eq!(me.body["data"]["approve_new_devices"], true);
    h.shutdown.cancel();
}

#[tokio::test]
async fn unlink_command_is_for_admins_and_matches_the_endpoint() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    pair_owner(&h).await;

    // 成员自己的聊天不是管理员：发 /unlink 什么也不会发生。
    h.fake.push_update(Update::Command {
        from: crate::chat::provider::Sender {
            id: CHAT.into(),
            label: "Member".into(),
            chat: CHAT.into(),
            private: true,
        },
        name: "unlink".into(),
        args: ALICE.into(),
    });
    settle().await;
    assert_eq!(
        authed(&h, Method::GET, "/me/chat", &alice, None).await.body["data"]["apps"][0]["linked"],
        true
    );

    admin_says(&h, "unlink", ALICE);
    wait_for(|| async {
        replies_to_owner(&h)
            .iter()
            .any(|t| t.contains("Disconnected"))
    })
    .await;
    let me = get(&h, "/auth/me", &alice).await;
    assert_eq!(
        authed(&h, Method::GET, "/me/chat", &alice, None).await.body["data"]["apps"][0]["linked"],
        false
    );
    assert_eq!(me.body["data"]["chat_unlinked_by_admin"], true);

    admin_says(&h, "unlink", ALICE);
    wait_for(|| async {
        replies_to_owner(&h)
            .iter()
            .any(|t| t.contains("no chat connected"))
    })
    .await;
    admin_says(&h, "unlink", "nobody@home.test");
    wait_for(|| async {
        replies_to_owner(&h)
            .iter()
            .any(|t| t.contains("No such account"))
    })
    .await;
    h.shutdown.cancel();
}

// ---- (c) 绑定登录方式后的通知与「不是我，移除」 ----

#[tokio::test]
async fn not_me_removes_the_new_method_and_signs_out_the_session_that_added_it() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    // 另一台设备（攻击者）用密码登录，然后绑定了自己的 Google。
    let intruder = login(&h, ALICE, WIN, None).await;
    assert_eq!(intruder.status, 200);
    let intruder_token = intruder.token();
    assert_eq!(
        link_google(&h, &intruder_token, "g-mallory").await.status,
        200
    );

    wait_for(|| async { latest_with_button(&h, CHAT, "Not me, remove it").is_some() }).await;
    let (msg, remove) = latest_with_button(&h, CHAT, "Not me, remove it").unwrap();
    assert!(has_google(&providers(&h, &alice).await));

    // 别人的聊天点不动它。
    press_as(&h, "999", msg.clone(), &remove);
    settle().await;
    assert!(has_google(&providers(&h, &alice).await));
    assert_eq!(me_status(&h, &intruder_token).await, 200);

    // 本人聊天点：Google 被移除、绑定它的会话被登出、那台设备不再被信任；本人这台不受影响。
    press_as(&h, CHAT, msg.clone(), &remove);
    wait_for(|| async { !has_google(&providers(&h, &alice).await) }).await;
    assert_eq!(me_status(&h, &intruder_token).await, 401);
    assert_eq!(me_status(&h, &alice).await, 200);
    let again = login(&h, ALICE, WIN, intruder.cookie("device_token").as_deref()).await;
    assert_eq!(again.status, 200);
    wait_for(|| async {
        h.fake
            .edits()
            .last()
            .is_some_and(|(_, m)| m.text.contains("was removed") && m.buttons.is_empty())
    })
    .await;
    // 按钮只能用一次。
    let before = h.fake.sent().len();
    press_as(&h, CHAT, msg, &remove);
    wait_for(|| async { h.fake.sent().len() > before }).await;
    assert!(!has_google(&providers(&h, &alice).await));
    h.shutdown.cancel();
}

#[tokio::test]
async fn google_sign_in_that_joins_an_existing_account_also_gets_the_not_me_notice() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    // 本地邮箱已验证：Google 用同一个已验证邮箱登录会并入这个账户。
    sqlx::query(
        "UPDATE user_identities SET verified_at = '2026-01-01T00:00:00Z' WHERE provider = 'email'",
    )
    .execute(&h.db)
    .await
    .unwrap();
    let r = call(
        &h,
        Method::POST,
        "/auth/firebase/login",
        Some(json!({ "id_token": "g-alice" })),
        None,
        Some(WIN),
        None,
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(has_google(&providers(&h, &alice).await));

    wait_for(|| async { latest_with_button(&h, CHAT, "Not me, remove it").is_some() }).await;
    let (msg, remove) = latest_with_button(&h, CHAT, "Not me, remove it").unwrap();
    press_as(&h, CHAT, msg, &remove);
    wait_for(|| async { !has_google(&providers(&h, &alice).await) }).await;
    // 刚才用 Google 登录的那条会话被登出。
    assert_eq!(me_status(&h, &r.token()).await, 401);
    h.shutdown.cancel();
}

/// 本地邮箱未验证时，用同邮箱的 Google 登录 → 409 并入凭证；返回凭证。
async fn google_link_proof(h: &Harness) -> String {
    let r = call(
        h,
        Method::POST,
        "/auth/firebase/login",
        Some(json!({ "id_token": "g-alice" })),
        None,
        Some(WIN),
        None,
    )
    .await;
    assert_eq!(r.status, 409, "{}", r.body);
    r.body["error"]["link_token"].as_str().unwrap().to_string()
}

async fn link_confirm(h: &Harness, proof: &str, password: &str) -> Resp {
    call(
        h,
        Method::POST,
        "/auth/firebase/link-confirm",
        Some(json!({ "link_token": proof, "password": password })),
        None,
        Some(WIN),
        None,
    )
    .await
}

#[tokio::test]
async fn link_confirm_sends_the_method_added_message_and_not_me_undoes_it() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    let proof = google_link_proof(&h).await;
    // 没有并入就没有通知。
    let wrong = link_confirm(&h, &proof, "wrong-password").await;
    assert_eq!(wrong.status, 401);
    settle().await;
    assert!(latest_with_button(&h, CHAT, "Not me, remove it").is_none());
    assert!(!has_google(&providers(&h, &alice).await));

    let r = link_confirm(&h, &proof, PW).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(has_google(&providers(&h, &alice).await));

    wait_for(|| async { latest_with_button(&h, CHAT, "Not me, remove it").is_some() }).await;
    let (msg, remove) = latest_with_button(&h, CHAT, "Not me, remove it").unwrap();
    // 「不是我」移除 Google，并登出刚并入时签发的那条会话。
    press_as(&h, CHAT, msg, &remove);
    wait_for(|| async { !has_google(&providers(&h, &alice).await) }).await;
    assert_eq!(me_status(&h, &r.token()).await, 401);
    assert_eq!(me_status(&h, &alice).await, 200);
    h.shutdown.cancel();
}

#[tokio::test]
async fn link_confirm_for_a_rejected_account_is_403_account_rejected() {
    let h = harness().await;
    alice_with_chat(&h).await;
    let proof = google_link_proof(&h).await;
    sqlx::query("UPDATE users SET approval_status = 'rejected', is_active = 0")
        .execute(&h.db)
        .await
        .unwrap();
    let r = link_confirm(&h, &proof, PW).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (403, Some("ACCOUNT_REJECTED"))
    );
    assert!(r.cookie("auth_token").is_none());
    h.shutdown.cancel();
}

#[tokio::test]
async fn unlink_rules_hold_after_a_link_confirm() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    let proof = google_link_proof(&h).await;
    assert_eq!(link_confirm(&h, &proof, PW).await.status, 200);
    // 没绑的 provider 是 404。
    assert_eq!(
        authed(&h, Method::DELETE, "/me/identities/apple", &alice, None)
            .await
            .status,
        404
    );
    // Google 成为最后一种方式时不能解除。
    sqlx::query("DELETE FROM user_identities WHERE provider = 'password'")
        .execute(&h.db)
        .await
        .unwrap();
    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (409, Some("LAST_SIGN_IN_METHOD"))
    );
    assert!(has_google(&providers(&h, &alice).await));
    h.shutdown.cancel();
}

#[tokio::test]
async fn not_me_never_removes_the_last_method_but_still_signs_the_session_out() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    let intruder = login(&h, ALICE, WIN, None).await;
    let intruder_token = intruder.token();
    assert_eq!(
        link_google(&h, &intruder_token, "g-mallory").await.status,
        200
    );
    // 假设密码已不在（例如只剩 Google）：这时 Google 是最后一种方式。
    sqlx::query("DELETE FROM user_identities WHERE provider = 'password'")
        .execute(&h.db)
        .await
        .unwrap();

    wait_for(|| async { latest_with_button(&h, CHAT, "Not me, remove it").is_some() }).await;
    let (msg, remove) = latest_with_button(&h, CHAT, "Not me, remove it").unwrap();
    press_as(&h, CHAT, msg, &remove);
    wait_for(|| async {
        h.fake
            .edits()
            .last()
            .is_some_and(|(_, m)| m.text.contains("only way to sign in"))
    })
    .await;
    assert!(has_google(&providers(&h, &alice).await));
    assert_eq!(me_status(&h, &intruder_token).await, 401);
    h.shutdown.cancel();
}

// ---- (c) 解除登录方式 ----

#[tokio::test]
async fn unlinking_with_a_chat_waits_for_approval_in_that_chat() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    assert_eq!(link_google(&h, &alice, "g-mallory").await.status, 200);

    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    assert_eq!(r.status, 202, "{}", r.body);
    assert_eq!(r.body["data"]["status"], "pending_approval");
    assert_eq!(r.body["data"]["chat_name"], "M***");
    let rid = r.body["data"]["request_id"].as_str().unwrap().to_string();
    // 什么都还没改。
    assert!(has_google(&providers(&h, &alice).await));
    let status_path = format!("/me/identities/unlink-requests/{rid}");
    let s = get(&h, &status_path, &alice).await;
    assert_eq!(s.body["data"]["status"], "pending");

    // 别的账户查不到这个请求。
    register_second(&h, "bob@home.test", true).await;
    let bob = login(&h, "bob@home.test", WIN, None).await.token();
    assert_eq!(get(&h, &status_path, &bob).await.status, 404);

    // 别人的聊天点批准没用；本人聊天点拒绝：不解除。
    wait_for(|| async { latest_with_button(&h, CHAT, "Approve").is_some() }).await;
    let (msg, approve) = latest_with_button(&h, CHAT, "Approve").unwrap();
    press_as(&h, "999", msg.clone(), &approve);
    settle().await;
    assert_eq!(
        get(&h, &status_path, &alice).await.body["data"]["status"],
        "pending"
    );
    let (_, decline) = latest_with_button(&h, CHAT, "Decline").unwrap();
    press_as(&h, CHAT, msg, &decline);
    wait_for(|| async { get(&h, &status_path, &alice).await.body["data"]["status"] == "declined" })
        .await;
    assert!(has_google(&providers(&h, &alice).await));

    // 再请求一次并批准：真正解除。
    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    let rid2 = r.body["data"]["request_id"].as_str().unwrap().to_string();
    wait_for(|| async {
        latest_with_button(&h, CHAT, "Approve")
            .is_some_and(|(m, _)| !h.fake.edits().iter().any(|(e, _)| e.id == m.id))
    })
    .await;
    let (msg, approve) = latest_with_button(&h, CHAT, "Approve").unwrap();
    press_as(&h, CHAT, msg, &approve);
    let status2 = format!("/me/identities/unlink-requests/{rid2}");
    wait_for(|| async { get(&h, &status2, &alice).await.body["data"]["status"] == "done" }).await;
    assert!(!has_google(&providers(&h, &alice).await));
    h.shutdown.cancel();
}

#[tokio::test]
async fn an_unlink_request_that_expires_does_nothing_and_a_chat_that_is_down_is_an_error() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    assert_eq!(link_google(&h, &alice, "g-mallory").await.status, 200);

    // 聊天发不出去：409，不会退回到别的验证，也没有解除。
    h.fake.set_down(true);
    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (409, Some("CHAT_UNAVAILABLE"))
    );
    h.fake.set_down(false);
    assert!(has_google(&providers(&h, &alice).await));

    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    let rid = r.body["data"]["request_id"].as_str().unwrap().to_string();
    wait_for(|| async { latest_with_button(&h, CHAT, "Approve").is_some() }).await;
    let (msg, approve) = latest_with_button(&h, CHAT, "Approve").unwrap();
    sqlx::query("UPDATE method_changes SET expires_at = ? WHERE kind = 'unlink'")
        .bind((chrono::Utc::now() - chrono::Duration::minutes(1)).to_rfc3339())
        .execute(&h.db)
        .await
        .unwrap();
    let path = format!("/me/identities/unlink-requests/{rid}");
    assert_eq!(
        get(&h, &path, &alice).await.body["data"]["status"],
        "expired"
    );
    press_as(&h, CHAT, msg, &approve);
    settle().await;
    assert!(has_google(&providers(&h, &alice).await));
    h.shutdown.cancel();
}

#[tokio::test]
async fn the_last_sign_in_method_can_never_be_unlinked() {
    let h = harness().await;
    let (_, alice, _) = alice_with_chat(&h).await;
    assert_eq!(link_google(&h, &alice, "g-mallory").await.status, 200);
    sqlx::query("DELETE FROM user_identities WHERE provider = 'password'")
        .execute(&h.db)
        .await
        .unwrap();
    let before = h.fake.sent().len();
    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (409, Some("LAST_SIGN_IN_METHOD"))
    );
    // 做不到的事不打扰聊天（也不留下待批准的请求）。
    settle().await;
    assert!(
        h.fake.sent()[before..]
            .iter()
            .all(|(_, m, _)| m.buttons.iter().all(|b| b.label != "Approve"))
    );
    assert!(has_google(&providers(&h, &alice).await));

    // 邮箱、手机号、密码不是可解除的第三方方式；没绑的 provider 是 404。
    assert_eq!(
        authed(&h, Method::DELETE, "/me/identities/email", &alice, None)
            .await
            .status,
        404
    );
    assert_eq!(
        authed(&h, Method::DELETE, "/me/identities/apple", &alice, None)
            .await
            .status,
        404
    );
    h.shutdown.cancel();
}

#[tokio::test]
async fn without_a_chat_unlinking_needs_a_fresh_sign_in_or_reauth() {
    let h = harness().await;
    let (_, alice) = register_first(&h, ALICE).await;
    assert_eq!(link_google(&h, &alice, "g-mallory").await.status, 200);

    // 刚登录：本会话够新，直接解除；再绑回去。
    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(!has_google(&providers(&h, &alice).await));
    assert_eq!(link_google(&h, &alice, "g-mallory").await.status, 200);

    // 早于本会话的 Google 登录（比如登录用的那个 token）不能拿来续期。
    let r = authed(
        &h,
        Method::POST,
        "/me/reauth",
        &alice,
        Some(json!({ "id_token": "g-mallory-recent" })),
    )
    .await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (403, Some("REAUTH_REQUIRED"))
    );

    // 会话变旧了：403 REAUTH_REQUIRED，什么也没变。
    let aged = (chrono::Utc::now() - chrono::Duration::hours(2)).to_rfc3339();
    sqlx::query("UPDATE sessions SET created_at = ?")
        .bind(&aged)
        .execute(&h.db)
        .await
        .unwrap();
    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (403, Some("REAUTH_REQUIRED"))
    );
    assert!(has_google(&providers(&h, &alice).await));

    // 重新验证：密码错 401，两样都不给 / 都给 400，对了才行。
    let reauth = |body: Value| authed(&h, Method::POST, "/me/reauth", &alice, Some(body));
    assert_eq!(
        reauth(json!({ "password": "wrong-password" })).await.status,
        401
    );
    assert_eq!(reauth(json!({})).await.status, 400);
    assert_eq!(
        reauth(json!({ "password": PW, "id_token": "g-mallory" }))
            .await
            .status,
        400
    );
    assert_eq!(
        authed(&h, Method::DELETE, "/me/identities/google", &alice, None)
            .await
            .status,
        403
    );
    assert_eq!(reauth(json!({ "password": PW })).await.status, 200);
    let r = authed(&h, Method::DELETE, "/me/identities/google", &alice, None).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(!has_google(&providers(&h, &alice).await));

    // 用 Google 重新验证：只认本账户已绑定的 Google 身份。
    assert_eq!(link_google(&h, &alice, "g-mallory").await.status, 200);
    sqlx::query("UPDATE sessions SET created_at = ?, reauth_at = NULL")
        .bind(&aged)
        .execute(&h.db)
        .await
        .unwrap();
    // 刷新出来的 token（登录是一小时前的，虽然晚于本会话开始）与不带登录时刻的都不算。
    for id_token in ["g-mallory-old", "g-mallory"] {
        let r = reauth(json!({ "id_token": id_token })).await;
        assert_eq!(
            (r.status, r.body["error"]["code"].as_str()),
            (403, Some("REAUTH_REQUIRED")),
            "{id_token}"
        );
    }
    let r = reauth(json!({ "id_token": "g-alice-fresh" })).await;
    assert_eq!(
        (r.status, r.body["error"]["code"].as_str()),
        (403, Some("GOOGLE_ACCOUNT_MISMATCH"))
    );
    assert_eq!(reauth(json!({ "id_token": "forged" })).await.status, 401);
    assert_eq!(
        authed(&h, Method::DELETE, "/me/identities/google", &alice, None)
            .await
            .status,
        403
    );
    assert_eq!(
        reauth(json!({ "id_token": "g-mallory-recent" }))
            .await
            .status,
        200
    );
    assert_eq!(
        authed(&h, Method::DELETE, "/me/identities/google", &alice, None)
            .await
            .status,
        200
    );
    h.shutdown.cancel();
}

// ---- (a) 每一种登录方式的新设备批准都要数字码 ----

#[tokio::test]
async fn google_sign_in_on_a_new_device_also_waits_for_approval_and_the_code() {
    let h = harness().await;
    let (alice, _) = alice_with_approval(&h).await;
    assert_eq!(link_google(&h, &alice, "g-mallory").await.status, 200);

    let r = call(
        &h,
        Method::POST,
        "/auth/firebase/login",
        Some(json!({ "id_token": "g-mallory" })),
        None,
        Some(WIN),
        None,
    )
    .await;
    assert_eq!(r.status, 202, "{}", r.body);
    assert!(r.cookie("auth_token").is_none());
    let rid = request_id(&r);
    let code = approve_in_chat(&h, &rid).await;
    assert_eq!(poll(&h, &rid).await.body["data"]["status"], "code_required");

    let wrong = format!("{:04}", (code.parse::<u16>().unwrap() + 1) % 10_000);
    assert_eq!(submit_code(&h, &rid, &wrong).await.status, 400);
    let done = submit_code(&h, &rid, &code).await;
    assert_eq!(done.status, 200, "{}", done.body);
    assert_eq!(me_status(&h, &done.token()).await, 200);
    h.shutdown.cancel();
}

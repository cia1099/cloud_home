//! 没有密码的账户设第一个密码（R-129）的 HTTP 流程测试：两种新鲜证明（Google 重新登录、聊天验证码）、
//! 各种拒绝、账户隔离、「不是我，移除」。真实路由 + 真实聊天服务，只换掉聊天提供方与 token 校验器。

use axum::http::Method;
use serde_json::{Value, json};

use super::register_chat_tests::{Harness, PW, harness, wait_for};
use super::reset_tests::{link_chat_alerts_only, register_first, register_second, settle};
use super::sessions_tests::{
    ALICE, CHAT, Resp, WIN, call, latest_with_button, me_status, press_as,
};

const NEW_PW: &str = "a-first-password";
const CODE: &str = "/me/password/first/code";
const FIRST: &str = "/me/password/first";
const NOT_ME: &str = "Not me, remove it";

async fn post(h: &Harness, path: &str, body: Option<Value>, token: &str) -> Resp {
    call(h, Method::POST, path, body, Some(token), None, None).await
}

fn err(r: &Resp) -> (u16, &str) {
    (r.status, r.body["error"]["code"].as_str().unwrap_or(""))
}

async fn set_with_google(h: &Harness, token: &str, id_token: &str) -> Resp {
    let body = json!({ "new_password": NEW_PW, "id_token": id_token });
    post(h, FIRST, Some(body), token).await
}

async fn set_with_code(h: &Harness, token: &str, code: &str) -> Resp {
    let body = json!({ "new_password": NEW_PW, "code": code });
    post(h, FIRST, Some(body), token).await
}

async fn password_login(h: &Harness, email: &str, password: &str) -> Resp {
    let body = json!({ "identifier": email, "password": password });
    call(
        h,
        Method::POST,
        "/auth/login",
        Some(body),
        None,
        Some(WIN),
        None,
    )
    .await
}

async fn google_login(h: &Harness) -> String {
    let body = json!({ "id_token": "g-alice" });
    let r = call(
        h,
        Method::POST,
        "/auth/firebase/login",
        Some(body),
        None,
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    r.token()
}

/// 只有 Google 登录方式的账户 alice：注册、绑定 Google、拿掉密码。返回 (id, 会话令牌)。
async fn google_only(h: &Harness) -> (String, String) {
    let (id, token) = register_first(h, ALICE).await;
    let r = post(
        h,
        "/auth/firebase/link",
        Some(json!({ "id_token": "g-alice" })),
        &token,
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    sqlx::query("DELETE FROM user_identities WHERE provider = 'password'")
        .execute(&h.db)
        .await
        .unwrap();
    // 真正只用 Google 的账户不会有密码登录的会话。
    sqlx::query("UPDATE sessions SET auth_method = 'google'")
        .execute(&h.db)
        .await
        .unwrap();
    (id, token)
}

async fn has_password(h: &Harness, user_id: &str) -> bool {
    let (n,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM user_identities WHERE user_id = ? AND provider = 'password'",
    )
    .bind(user_id)
    .fetch_one(&h.db)
    .await
    .unwrap();
    n == 1
}

/// 发到某个聊天的验证码消息里的 6 位数字。
fn codes(h: &Harness, chat: &str) -> Vec<String> {
    h.fake
        .sent()
        .into_iter()
        .filter(|(c, m, _)| c == chat && m.text.starts_with("Your code to set"))
        .map(|(_, m, _)| {
            m.text
                .split(|c: char| !c.is_ascii_digit())
                .find(|s| s.len() == 6)
                .unwrap()
                .to_string()
        })
        .collect()
}

/// 账户先绑定聊天，再用 Google 登录出一条新会话（聊天比会话早）。
async fn google_only_with_chat(h: &Harness) -> (String, String, String) {
    let (id, old) = google_only(h).await;
    link_chat_alerts_only(h, &old, CHAT).await;
    let fresh = google_login(h).await;
    (id, old, fresh)
}

#[tokio::test]
async fn fresh_google_sign_in_sets_the_first_password_once() {
    let h = harness().await;
    let (id, token) = google_only(&h).await;
    let other = google_login(&h).await;

    let r = set_with_google(&h, &token, "g-alice-fresh").await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.body["data"]["has_password"], true);
    assert_eq!(password_login(&h, ALICE, NEW_PW).await.status, 200);
    // 与修改密码一致：其他会话保持登录。
    assert_eq!(me_status(&h, &other).await, 200);
    assert_eq!(me_status(&h, &token).await, 200);

    // 同一个证明、任何别的证明，都不能再设一次。
    for id_token in ["g-alice-fresh", "g-other-fresh"] {
        let r = set_with_google(&h, &token, id_token).await;
        assert_eq!(err(&r), (409, "PASSWORD_ALREADY_SET"), "{}", r.body);
    }
    assert_eq!(
        err(&post(&h, CODE, None, &token).await),
        (409, "PASSWORD_ALREADY_SET")
    );
    assert!(has_password(&h, &id).await);
    h.shutdown.cancel();
}

#[tokio::test]
async fn an_open_session_without_a_fresh_proof_is_refused() {
    let h = harness().await;
    let (id, token) = google_only(&h).await;

    let both = json!({ "new_password": NEW_PW, "id_token": "g-alice-fresh", "code": "000000" });
    for body in [json!({ "new_password": NEW_PW }), both] {
        assert_eq!(post(&h, FIRST, Some(body), &token).await.status, 400);
    }
    // 太旧、早于本会话（含登录用过的 token）：要求重新登录。
    for id_token in ["g-alice-old", "g-alice-before", "g-alice"] {
        let r = set_with_google(&h, &token, id_token).await;
        assert_eq!(err(&r), (403, "REAUTH_REQUIRED"), "{id_token}");
    }
    let r = set_with_google(&h, &token, "g-other-fresh").await;
    assert_eq!(err(&r), (403, "GOOGLE_ACCOUNT_MISMATCH"));
    assert_eq!(set_with_google(&h, &token, "forged").await.status, 401);
    assert_eq!(set_with_code(&h, &token, "000000").await.status, 400);
    // 密码规则与注册一致。
    let short = json!({ "new_password": "short", "id_token": "g-alice-fresh" });
    assert_eq!(post(&h, FIRST, Some(short), &token).await.status, 400);
    // 没有会话就什么都做不了。
    let body = json!({ "new_password": NEW_PW, "id_token": "g-alice-fresh" });
    let r = call(&h, Method::POST, FIRST, Some(body), None, None, None).await;
    assert_eq!(r.status, 401);
    assert!(!has_password(&h, &id).await);
    h.shutdown.cancel();
}

#[tokio::test]
async fn chat_code_sets_the_first_password_and_is_bound_and_single_use() {
    let h = harness().await;
    let (id, old, token) = google_only_with_chat(&h).await;
    assert_eq!(
        err(&post(&h, CODE, None, &old).await),
        (409, "CHAT_LINK_TOO_NEW")
    );

    assert_eq!(post(&h, CODE, None, &token).await.status, 204);
    let first = codes(&h, CHAT).pop().unwrap();
    // 重新申请后旧码作废。
    assert_eq!(post(&h, CODE, None, &token).await.status, 204);
    let code = codes(&h, CHAT).pop().unwrap();
    if first != code {
        assert_eq!(set_with_code(&h, &token, &first).await.status, 400);
    }

    // 另一个账户拿着这个码没有用，也不影响原主人。
    register_second(&h, "bob@home.test", true).await;
    let bob = password_login(&h, "bob@home.test", PW).await.token();
    sqlx::query("DELETE FROM user_identities WHERE provider = 'password' AND user_id != ?")
        .bind(&id)
        .execute(&h.db)
        .await
        .unwrap();
    assert_eq!(set_with_code(&h, &bob, &code).await.status, 400);
    let r = set_with_google(&h, &bob, "g-alice-fresh").await;
    assert_eq!(err(&r), (403, "GOOGLE_ACCOUNT_MISMATCH"));
    assert_eq!(
        err(&post(&h, CODE, None, &bob).await),
        (409, "CHAT_NOT_LINKED")
    );

    let r = set_with_code(&h, &token, &code).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(password_login(&h, ALICE, NEW_PW).await.status, 200);
    let r = set_with_code(&h, &token, &code).await;
    assert_eq!(err(&r), (409, "PASSWORD_ALREADY_SET"));
    // 就算密码又没了，用过的码也不能再用。
    sqlx::query("DELETE FROM user_identities WHERE provider = 'password'")
        .execute(&h.db)
        .await
        .unwrap();
    assert_eq!(set_with_code(&h, &token, &code).await.status, 400);
    h.shutdown.cancel();
}

#[tokio::test]
async fn chat_code_expires_and_is_limited_in_attempts_and_requests() {
    let h = harness().await;
    let (id, _, token) = google_only_with_chat(&h).await;

    assert_eq!(post(&h, CODE, None, &token).await.status, 204);
    let code = codes(&h, CHAT).pop().unwrap();
    sqlx::query("UPDATE otp_codes SET expires_at = '2000-01-01T00:00:00Z'")
        .execute(&h.db)
        .await
        .unwrap();
    assert_eq!(set_with_code(&h, &token, &code).await.status, 400);

    assert_eq!(post(&h, CODE, None, &token).await.status, 204);
    let code = codes(&h, CHAT).pop().unwrap();
    let wrong = if code == "000000" { "000001" } else { "000000" };
    for _ in 0..5 {
        assert_eq!(set_with_code(&h, &token, wrong).await.status, 400);
    }
    // 次数用完后正确的码也不行。
    assert_eq!(set_with_code(&h, &token, &code).await.status, 400);

    assert_eq!(post(&h, CODE, None, &token).await.status, 204);
    assert_eq!(post(&h, CODE, None, &token).await.status, 400);
    assert!(!has_password(&h, &id).await);
    h.shutdown.cancel();
}

#[tokio::test]
async fn a_chat_swapped_in_from_an_open_session_gets_no_code() {
    let h = harness().await;
    let (id, _, token) = google_only_with_chat(&h).await;
    let r = call(
        &h,
        Method::DELETE,
        "/me/chat/telegram",
        None,
        Some(&token),
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200);
    link_chat_alerts_only(&h, &token, "999").await;

    assert_eq!(
        err(&post(&h, CODE, None, &token).await),
        (409, "CHAT_LINK_TOO_NEW")
    );
    assert!(codes(&h, "999").is_empty());
    assert!(!has_password(&h, &id).await);
    h.shutdown.cancel();
}

#[tokio::test]
async fn forgot_password_and_admin_links_never_set_a_first_password() {
    let h = harness().await;
    let (id, _, _) = google_only_with_chat(&h).await;
    let body = json!({ "identifier": ALICE });
    let r = call(
        &h,
        Method::POST,
        "/auth/forgot",
        Some(body),
        None,
        None,
        None,
    )
    .await;
    assert_eq!(r.status, 200);
    settle().await;
    assert!(super::reset_tests::reset_messages(&h, CHAT).is_empty());
    let user = crate::services::user_service::get(&h.db, &id)
        .await
        .unwrap();
    assert!(h.chat.issue_admin_reset(&user, "test").await.is_err());
    assert!(!has_password(&h, &id).await);
    h.shutdown.cancel();
}

#[tokio::test]
async fn the_notice_can_take_the_password_back() {
    let h = harness().await;
    let (id, old, token) = google_only_with_chat(&h).await;
    assert_eq!(
        set_with_google(&h, &token, "g-alice-fresh").await.status,
        200
    );
    let intruder = password_login(&h, ALICE, NEW_PW).await.token();

    wait_for(|| async { latest_with_button(&h, CHAT, NOT_ME).is_some() }).await;
    let (msg, remove) = latest_with_button(&h, CHAT, NOT_ME).unwrap();
    assert!(
        h.fake
            .sent()
            .iter()
            .any(|(_, m, _)| m.text.starts_with("Password sign-in was added"))
    );
    press_as(&h, CHAT, msg, &remove);
    wait_for(|| async { me_status(&h, &intruder).await == 401 }).await;
    assert!(!has_password(&h, &id).await);
    assert_eq!(me_status(&h, &token).await, 401);
    assert_eq!(me_status(&h, &old).await, 200);
    assert_eq!(password_login(&h, ALICE, NEW_PW).await.status, 401);
    wait_for(|| async {
        h.fake
            .edits()
            .last()
            .is_some_and(|(_, m)| m.text.contains("new password was removed"))
    })
    .await;
    h.shutdown.cancel();
}

//! 多应用（R-068）：Telegram 与 LINE 同时运行。两个 `FakeProvider`（不同应用）注册在同一个 `ChatService` 里，
//! 覆盖扇出、先答者胜、单应用解绑、单应用凭据被拒、不可达聊天被跳过、应用关闭后绑定保留。

use std::sync::Arc;
use std::time::Duration;

use super::flow_tests::{active_user, admin_env, app_status, cmd, member_app, pending_user};
use super::provider::{
    ChatProvider, ErrorKind, FakeProvider, FaultInjector, MessageRef, Sender, Update,
};
use super::{AdminEnv, ChatService};
use crate::config::{AlertConfig, ChatConfig, ChatLanguage};
use crate::db::{Db, test_pool};
use crate::models::chat::{ChatApp, ChatState};
use crate::models::user::User;
use crate::services::session_service::{self, DeviceInfo, NewSession};

const TG: ChatApp = ChatApp::Telegram;
const LN: ChatApp = ChatApp::Line;

struct H2 {
    svc: ChatService,
    tg: Arc<FakeProvider>,
    line: Arc<FakeProvider>,
    db: Db,
}

fn cfg() -> ChatConfig {
    ChatConfig {
        telegram_bot_token: None,
        line: None,
        language: ChatLanguage::En,
        mask_identifiers: true,
        alerts: AlertConfig::default(),
    }
}

async fn harness2() -> H2 {
    let db = test_pool().await;
    let tg = Arc::new(FakeProvider::named("tg_bot"));
    let line = Arc::new(FakeProvider::named("line_bot"));
    let (env, _) = admin_env(&db, false).await;
    let svc = service(&db, env, true, true, &tg, &line);
    H2 { svc, tg, line, db }
}

fn service(
    db: &Db,
    env: AdminEnv,
    with_tg: bool,
    with_line: bool,
    tg: &Arc<FakeProvider>,
    line: &Arc<FakeProvider>,
) -> ChatService {
    let mut providers: Vec<(ChatApp, Arc<dyn ChatProvider>)> = Vec::new();
    if with_tg {
        providers.push((TG, tg.clone()));
    }
    if with_line {
        providers.push((LN, line.clone()));
    }
    ChatService::new(db.clone(), &cfg(), providers, env)
}

fn from(id: &str) -> Sender {
    Sender {
        id: id.into(),
        label: format!("Person{id}"),
        chat: id.into(),
        private: true,
    }
}

fn press(sender: &str, token: &str) -> Update {
    Update::ButtonPress {
        from: from(sender),
        message: MessageRef {
            chat: sender.into(),
            id: "1".into(),
        },
        token: token.into(),
        ack: format!("ack-{sender}"),
    }
}

/// 经真实的绑定码流程把账户在某个应用里绑到一个私聊。
async fn link(h: &H2, user: &User, app: ChatApp, sender: &str) {
    let code = h.svc.create_member_link(&user.id, app).await.unwrap().code;
    h.svc.handle_update(app, cmd(sender, "start", &code)).await;
    assert!(member_app(&h.svc, &user.id, app).await.linked);
}

/// 经真实的配对码流程把一位管理员在某个应用里配对。
async fn pair(h: &H2, app: ChatApp, sender: &str) {
    let code = h.svc.create_pairing_code(app).await.unwrap().code;
    h.svc.handle_update(app, cmd(sender, "pair", &code)).await;
}

fn fake_of(h: &H2, app: ChatApp) -> &Arc<FakeProvider> {
    match app {
        ChatApp::Telegram => &h.tg,
        ChatApp::Line => &h.line,
    }
}

/// 某个应用的假提供方里，发给某个会话、带按钮的最后一条消息的按钮令牌。
fn tokens_in(h: &H2, app: ChatApp, chat: &str) -> Vec<String> {
    fake_of(h, app)
        .sent()
        .iter()
        .rev()
        .find(|(c, m, _)| c == chat && !m.buttons.is_empty())
        .map(|(_, m, _)| m.buttons.iter().map(|b| b.token.clone()).collect())
        .expect("该聊天应收到带按钮的消息")
}

fn texts_to(h: &H2, app: ChatApp, chat: &str) -> Vec<String> {
    fake_of(h, app)
        .sent()
        .into_iter()
        .filter(|(c, ..)| c == chat)
        .map(|(_, m, _)| m.text)
        .collect()
}

fn new_session<'a>(user: &'a User, device: &'a DeviceInfo) -> NewSession<'a> {
    NewSession {
        user_id: &user.id,
        device_hash: "dev-hash",
        device,
        auth_method: "password",
        new_device: true,
    }
}

fn device() -> DeviceInfo {
    DeviceInfo {
        label: "Firefox on Windows".into(),
        kind: "computer",
        ip: "203.0.113.9".into(),
    }
}

/// 账户在两个应用里各绑一个聊天（Telegram `T1`，LINE `L1`），并开着「新设备需批准」。
async fn linked_everywhere(h: &H2) -> User {
    let alice = active_user(&h.db, "Alice", "alice@gmail.com").await;
    link(h, &alice, TG, "T1").await;
    link(h, &alice, LN, "L1").await;
    h.svc
        .set_approve_new_devices(&alice.id, true)
        .await
        .unwrap();
    alice
}

// ---- 码属于它的应用 ----

#[tokio::test]
async fn a_pairing_or_link_code_only_works_in_the_app_it_was_issued_for() {
    let h = harness2().await;
    let alice = active_user(&h.db, "Alice", "alice@gmail.com").await;

    // 配对码：LINE 的码在 Telegram 里发，什么也不会发生（对陌生人沉默）。
    let code = h.svc.create_pairing_code(LN).await.unwrap().code;
    h.svc.handle_update(TG, cmd("9", "pair", &code)).await;
    assert!(app_status(&h.svc, TG).await.admins.is_empty());
    assert!(h.tg.sent().is_empty());
    h.svc.handle_update(LN, cmd("9", "pair", &code)).await;
    assert_eq!(app_status(&h.svc, LN).await.admins.len(), 1);

    // 绑定码：同理，被拒并回一句「无效」，码仍可在对的应用里使用。
    let code = h.svc.create_member_link(&alice.id, LN).await.unwrap().code;
    h.svc.handle_update(TG, cmd("T1", "start", &code)).await;
    assert!(!member_app(&h.svc, &alice.id, TG).await.linked);
    assert_eq!(texts_to(&h, TG, "T1").len(), 1, "回了一句无效");
    h.svc.handle_update(LN, cmd("L1", "start", &code)).await;
    assert!(member_app(&h.svc, &alice.id, LN).await.linked);
    assert!(!member_app(&h.svc, &alice.id, TG).await.linked);
}

#[tokio::test]
async fn an_admin_can_pair_from_each_app_and_a_chat_is_one_account_per_app() {
    let h = harness2().await;
    pair(&h, TG, "1").await;
    pair(&h, LN, "1").await; // 同一个 id 字符串在另一个应用里是另一个人
    assert_eq!(app_status(&h.svc, TG).await.admins.len(), 1);
    assert_eq!(app_status(&h.svc, LN).await.admins.len(), 1);
    assert_eq!(h.svc.identities().await.unwrap().len(), 2);

    // 一个聊天在同一个应用里只能绑一个账户；另一个应用里同一个 id 是另一个聊天，互不占用。
    let (a, b) = (
        active_user(&h.db, "Alice", "alice@gmail.com").await,
        active_user(&h.db, "Bob", "bob@gmail.com").await,
    );
    link(&h, &a, TG, "5").await;
    link(&h, &b, LN, "5").await;
    let code = h.svc.create_member_link(&b.id, TG).await.unwrap().code;
    h.svc.handle_update(TG, cmd("5", "start", &code)).await;
    assert!(
        !member_app(&h.svc, &b.id, TG).await.linked,
        "Telegram 的 5 已被 Alice 占用"
    );
}

// ---- 扇出 ----

#[tokio::test]
async fn a_sign_in_alert_goes_to_every_linked_chat_and_the_first_answer_edits_the_others() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    let dev = device();
    let sid = session_service::start_pending(
        &h.db,
        &new_session(&alice, &dev),
        "hash-1",
        "2999-01-01T00:00:00+00:00",
    )
    .await
    .unwrap();
    h.svc
        .alert_new_sign_in(alice.id.clone(), sid.clone(), dev.clone());
    super::flow_tests::wait_until(|| h.tg.sent().len() == 2 && h.line.sent().len() == 2).await;

    // 两个聊天各收到一条（链接时各有一条「已绑定」回复，所以是 2 条里的最后一条）。
    let tg_tokens = tokens_in(&h, TG, "T1");
    let line_tokens = tokens_in(&h, LN, "L1");
    assert_eq!(tg_tokens, line_tokens, "各副本共用同一组一次性令牌");

    // 在 LINE 里点「是我」：令牌被消费，Telegram 与 LINE 的副本都改成结果，并注明在哪里回答的。
    h.svc.handle_update(LN, press("L1", &tg_tokens[0])).await;
    let edits_tg = h.tg.edits();
    let edits_line = h.line.edits();
    assert_eq!((edits_tg.len(), edits_line.len()), (1, 1));
    for (_, msg) in edits_tg.iter().chain(edits_line.iter()) {
        assert!(msg.text.contains("Confirmed in LINE"), "{}", msg.text);
        assert!(msg.buttons.is_empty());
    }
    assert_eq!(edits_tg[0].0.chat, "T1");

    // 另一个聊天里再点同一个按钮（令牌已用）：什么也没改，只收到「按钮已失效」。
    let before = h.tg.edits().len();
    h.svc.handle_update(TG, press("T1", &tg_tokens[1])).await;
    assert_eq!(h.tg.edits().len(), before, "不再编辑");
    let last = texts_to(&h, TG, "T1").pop().unwrap();
    assert!(last.contains("no longer valid"), "{last}");
}

#[tokio::test]
async fn an_approval_request_fans_out_with_one_code_and_one_winner() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    let dev = device();
    let pending = h
        .svc
        .request_approval(&alice, &new_session(&alice, &dev))
        .await
        .unwrap()
        .expect("有聊天，登录要等批准");
    assert!(pending.chat_name.is_some());

    let tokens = tokens_in(&h, TG, "T1");
    assert_eq!(tokens.len(), 2, "批准 / 拒绝");
    assert_eq!(tokens, tokens_in(&h, LN, "L1"));

    // 在 Telegram 里批准：4 位数字码出现在两个聊天的副本里；再去 LINE 点「拒绝」没有任何效果。
    h.svc.handle_update(TG, press("T1", &tokens[0])).await;
    h.svc.handle_update(LN, press("L1", &tokens[1])).await;
    let state = h.svc.approval_state(&pending.request_id).await.unwrap();
    assert!(
        matches!(state, super::ApprovalState::CodeRequired { .. }),
        "先答者胜：批准仍然有效"
    );
    for (app, edits) in [(TG, h.tg.edits()), (LN, h.line.edits())] {
        assert_eq!(edits.len(), 1, "{app:?} 的副本被编辑一次");
        assert!(edits[0].1.text.contains("Approved in Telegram"));
    }
}

#[tokio::test]
async fn method_notices_and_unlink_requests_reach_every_chat() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    let dev = device();
    let sid = session_service::start_pending(
        &h.db,
        &new_session(&alice, &dev),
        "hash-2",
        "2999-01-01T00:00:00+00:00",
    )
    .await
    .unwrap();

    h.svc
        .notify_method_added(alice.id.clone(), sid.clone(), "google".into());
    super::flow_tests::wait_until(|| h.tg.sent().len() == 2 && h.line.sent().len() == 2).await;
    assert_eq!(tokens_in(&h, TG, "T1"), tokens_in(&h, LN, "L1"));

    // 解除请求：同样发到两处，在 LINE 批准后 Telegram 的副本被改掉。
    let req = h
        .svc
        .request_unlink(&alice.id, &sid, "google")
        .await
        .unwrap()
        .expect("有聊天，要在聊天里批准");
    let tokens = tokens_in(&h, LN, "L1");
    assert_eq!(tokens, tokens_in(&h, TG, "T1"));
    let before = h.tg.edits().len();
    h.svc.handle_update(LN, press("L1", &tokens[1])).await; // 拒绝
    let (status, _) = h
        .svc
        .unlink_request_status(&alice.id, &req.id)
        .await
        .unwrap();
    assert_eq!(status, "declined");
    assert_eq!(h.tg.edits().len(), before + 1, "Telegram 的副本被改成结果");
}

#[tokio::test]
async fn reset_links_and_admin_notices_reach_every_chat() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;

    // 找回密码链接：发到每个聊天。
    let user = crate::services::user_service::get(&h.db, &alice.id)
        .await
        .unwrap();
    assert!(h.svc.send_reset_link(&user).await.unwrap().is_ok());
    for (app, chat) in [(TG, "T1"), (LN, "L1")] {
        assert!(
            texts_to(&h, app, chat)
                .iter()
                .any(|t| t.contains("/reset/")),
            "{app:?}"
        );
    }
    // 管理员代发：聊天里只收到提示（不含链接），两处都有。
    let r = h.svc.issue_admin_reset(&user, "test").await.unwrap();
    assert!(r.chat_notified);
    for (app, chat) in [(TG, "T1"), (LN, "L1")] {
        let last = texts_to(&h, app, chat).pop().unwrap();
        assert!(!last.contains("/reset/"), "{last}");
    }

    // 管理员通知（注册模式变更、告警）：每个应用里的每位管理员。
    pair(&h, TG, "A1").await;
    pair(&h, LN, "A2").await;
    h.svc.notify_registration_mode("approval", "closed").await;
    h.svc.deliver_due().await;
    h.svc.alert_drive(false).await;
    for (app, chat) in [(TG, "A1"), (LN, "A2")] {
        let texts = texts_to(&h, app, chat);
        assert!(
            texts
                .iter()
                .any(|t| t.contains("Registration mode changed")),
            "{app:?}"
        );
        assert!(
            texts.iter().any(|t| t.to_lowercase().contains("drive")),
            "{app:?}: {texts:?}"
        );
    }
}

#[tokio::test]
async fn registration_requests_go_to_every_admin_chat_and_the_first_decision_wins() {
    let h = harness2().await;
    pair(&h, TG, "A1").await;
    pair(&h, LN, "A2").await;
    let applicant = pending_user(&h.db, "Zed", "zed@gmail.com").await;
    h.svc.notify_registration(&applicant).await;
    h.svc.deliver_due().await;
    let tg_tokens = tokens_in(&h, TG, "A1");
    let line_tokens = tokens_in(&h, LN, "A2");

    // LINE 里的管理员先批准：Telegram 里那条被改成结果、按钮没了。
    h.svc.handle_update(LN, press("A2", &line_tokens[0])).await;
    let status = crate::services::user_service::get(&h.db, &applicant.id)
        .await
        .unwrap();
    assert_eq!(status.approval_status, "approved");
    assert!(
        h.tg.edits()
            .iter()
            .any(|(r, m)| r.chat == "A1" && m.text.contains("Approved") && m.buttons.is_empty())
    );

    // Telegram 里再点「拒绝」：不会推翻，只回一句「已被处理」。
    h.svc.handle_update(TG, press("A1", &tg_tokens[1])).await;
    let status = crate::services::user_service::get(&h.db, &applicant.id)
        .await
        .unwrap();
    assert_eq!(status.approval_status, "approved");
    assert!(
        texts_to(&h, TG, "A1")
            .pop()
            .unwrap()
            .contains("Already decided")
    );
}

#[tokio::test]
async fn every_line_push_of_a_fan_out_counts_against_the_line_quota_only() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    h.svc.rt(LN).unwrap().quota.lock().unwrap().record_reading(
        super::provider::QuotaReading {
            limit: Some(200),
            used: 10,
        },
        chrono::Utc::now(),
    );
    assert_eq!(app_status(&h.svc, LN).await.quota.unwrap().used, Some(10));

    let user = crate::services::user_service::get(&h.db, &alice.id)
        .await
        .unwrap();
    assert!(h.svc.send_reset_link(&user).await.unwrap().is_ok());
    assert_eq!(app_status(&h.svc, LN).await.quota.unwrap().used, Some(11));
    assert!(
        app_status(&h.svc, TG).await.quota.is_none(),
        "Telegram 没有额度"
    );
}

// ---- 解绑 ----

#[tokio::test]
async fn unlinking_one_app_keeps_the_other_and_approval_until_the_last_link_goes() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    let approve = |h: &H2| {
        let (db, id) = (h.db.clone(), alice.id.clone());
        async move {
            sqlx::query_scalar::<_, i64>("SELECT approve_new_devices FROM users WHERE id = ?")
                .bind(id)
                .fetch_one(&db)
                .await
                .unwrap()
        }
    };

    assert!(h.svc.disconnect_member(&alice.id, TG).await.unwrap());
    assert!(!member_app(&h.svc, &alice.id, TG).await.linked);
    assert!(
        member_app(&h.svc, &alice.id, LN).await.linked,
        "LINE 的绑定还在"
    );
    assert_eq!(approve(&h).await, 1, "还有绑定：审批保持开启");
    assert!(h.svc.has_member_chat(&alice.id).await.unwrap());

    // 之后的消息只发到剩下的那个聊天。
    let (tg_before, line_before) = (h.tg.sent().len(), h.line.sent().len());
    let user = crate::services::user_service::get(&h.db, &alice.id)
        .await
        .unwrap();
    assert!(h.svc.send_reset_link(&user).await.unwrap().is_ok());
    assert_eq!(
        (h.tg.sent().len(), h.line.sent().len()),
        (tg_before, line_before + 1)
    );

    // 管理员按应用解除；最后一个没了才关审批，并留下提示。
    assert!(
        !h.svc
            .admin_disconnect_member(&alice.id, TG, "admin")
            .await
            .unwrap()
    );
    assert!(
        h.svc
            .admin_disconnect_member(&alice.id, LN, "admin")
            .await
            .unwrap()
    );
    assert_eq!(approve(&h).await, 0);
    assert!(!h.svc.has_member_chat(&alice.id).await.unwrap());
}

/// 解除绑定的三条路：本人、管理员端点、管理员在聊天里 `/unlink`。
#[derive(Clone, Copy, Debug)]
enum Unlink {
    Member,
    Admin,
    Command,
}

async fn unlink_line(h: &H2, user: &User, how: Unlink) {
    match how {
        Unlink::Member => assert!(h.svc.disconnect_member(&user.id, LN).await.unwrap()),
        Unlink::Admin => assert!(
            h.svc
                .admin_disconnect_member(&user.id, LN, "admin")
                .await
                .unwrap()
        ),
        Unlink::Command => {
            pair(h, TG, "1").await;
            h.svc
                .handle_update(TG, cmd("1", "unlink", "alice@gmail.com line"))
                .await;
        }
    }
    assert!(!member_app(&h.svc, &user.id, LN).await.linked);
}

#[tokio::test]
async fn an_unlinked_chat_never_gets_the_approval_code_or_any_follow_up() {
    for how in [Unlink::Member, Unlink::Admin, Unlink::Command] {
        let h = harness2().await;
        let alice = linked_everywhere(&h).await;
        let device = device();
        let pending = h
            .svc
            .request_approval(&alice, &new_session(&alice, &device))
            .await
            .unwrap()
            .unwrap();
        let tokens = tokens_in(&h, TG, "T1");
        unlink_line(&h, &alice, how).await;
        let (sent, edits) = (texts_to(&h, LN, "L1").len(), h.line.edits().len());

        h.svc.handle_update(TG, press("T1", &tokens[0])).await; // 批准
        let shown = h.tg.edits().pop().unwrap().1.text;
        let code: String = shown
            .split(|c: char| !c.is_ascii_digit())
            .find(|w| w.len() == 4)
            .expect("Telegram 显示数字码")
            .into();
        h.svc
            .submit_approval_code(&pending.request_id, &code)
            .await
            .unwrap();

        assert_eq!(texts_to(&h, LN, "L1").len(), sent, "{how:?}");
        assert_eq!(h.line.edits().len(), edits, "{how:?}");
    }
}

#[tokio::test]
async fn an_unlinked_chat_gets_nothing_from_notices_reset_links_or_expiry() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    let device = device();
    let sid = session_service::start_pending(
        &h.db,
        &new_session(&alice, &device),
        "hash-2",
        "2999-01-01T00:00:00+00:00",
    )
    .await
    .unwrap();
    h.svc
        .notify_method_added(alice.id.clone(), sid.clone(), "google".into());
    super::flow_tests::wait_until(|| h.tg.sent().len() == 2 && h.line.sent().len() == 2).await;
    let unlink = h
        .svc
        .request_unlink(&alice.id, &sid, "google")
        .await
        .unwrap()
        .unwrap();
    let unlink_tokens = tokens_in(&h, TG, "T1");
    let pending = h
        .svc
        .request_approval(&alice, &new_session(&alice, &device))
        .await
        .unwrap()
        .unwrap();

    unlink_line(&h, &alice, Unlink::Member).await;
    let (sent, edits) = (h.line.sent().len(), h.line.edits().len());

    h.svc
        .handle_update(TG, press("T1", &unlink_tokens[1]))
        .await; // 拒绝解除
    assert_eq!(
        h.svc
            .unlink_request_status(&alice.id, &unlink.id)
            .await
            .unwrap()
            .0,
        "declined"
    );
    h.svc.cancel_approval(&pending.request_id).await.unwrap();
    h.svc
        .complete_reset(&reset_token(&h).await, "new-password-1")
        .await
        .unwrap();

    assert_eq!(h.line.sent().len(), sent);
    assert_eq!(h.line.edits().len(), edits);
}

/// 经自助申请拿到发到 Telegram 的重置链接里的令牌。
async fn reset_token(h: &H2) -> String {
    h.svc
        .request_reset("alice@gmail.com".into(), "198.51.100.1".into())
        .unwrap();
    super::flow_tests::wait_until(|| texts_to(h, TG, "T1").iter().any(|t| t.contains("/reset/")))
        .await;
    let text = texts_to(h, TG, "T1")
        .into_iter()
        .find(|t| t.contains("/reset/"))
        .unwrap();
    text.split("/reset/")
        .nth(1)
        .unwrap()
        .chars()
        .take_while(char::is_ascii_hexdigit)
        .collect()
}

#[tokio::test]
async fn unpairing_an_admin_stops_queued_messages_and_cached_alerts() {
    let h = harness2().await;
    pair(&h, TG, "1").await;
    let admin = app_status(&h.svc, TG).await.admins[0].id.clone();
    let welcome = texts_to(&h, TG, "1").len();

    // 发到一半取消配对：已经取出、还没发的那条不再发。
    for name in ["Bob", "Carol"] {
        let user = pending_user(&h.db, name, &format!("{name}@gmail.com")).await;
        h.svc.notify_registration(&user).await;
    }
    let gate = h.tg.hold_sends();
    let calls = h.tg.calls();
    let svc = h.svc.clone();
    let delivery = tokio::spawn(async move { svc.deliver_due().await });
    super::flow_tests::wait_until(|| h.tg.calls() > calls).await;
    h.svc.unpair(&admin).await.unwrap();
    gate.add_permits(10);
    delivery.await.unwrap();
    assert_eq!(
        texts_to(&h, TG, "1").len(),
        welcome + 1,
        "只有取消时正在发的那条"
    );

    // 库读不到时（盘被拔掉）告警用缓存的名单：取消配对的人不在里面。
    pair(&h, TG, "2").await;
    let admin = app_status(&h.svc, TG).await.admins[0].id.clone();
    h.svc.alert_drive(true).await;
    h.svc.unpair(&admin).await.unwrap();
    let before = texts_to(&h, TG, "2").len();
    h.db.close().await;
    h.svc.alert_drive(false).await;
    assert_eq!(texts_to(&h, TG, "2").len(), before);
}

// ---- 失效的按钮 ----

const INVALID: &str = "This button is no longer valid (used, expired or not yours).";

/// 某个应用里的一次点击：发给它的聊天里新增的消息，以及是否应答了这次点击。
async fn tap(h: &H2, app: ChatApp, sender: &str, token: &str) -> (Vec<String>, bool) {
    let before = texts_to(h, app, sender).len();
    let acks = fake_of(h, app).acks().len();
    h.svc.handle_update(app, press(sender, token)).await;
    (
        texts_to(h, app, sender).split_off(before),
        fake_of(h, app).acks().len() == acks + 1,
    )
}

/// 把新设备批准请求换掉 / 拖到过期，返回第一条消息上的按钮令牌。
async fn dead_approval_buttons(h: &H2, alice: &User, superseded: bool) -> Vec<String> {
    let device = device();
    let pending = h
        .svc
        .request_approval(alice, &new_session(alice, &device))
        .await
        .unwrap()
        .unwrap();
    let tokens = tokens_in(h, LN, "L1");
    if superseded {
        sqlx::query("UPDATE sessions SET alert_sent_at = '2000-01-01T00:00:00+00:00'")
            .execute(&h.db)
            .await
            .unwrap();
        h.svc.resend_approval(&pending.request_id).await.unwrap();
    } else {
        sqlx::query("UPDATE sessions SET expires_at = '2000-01-01T00:00:00+00:00'")
            .execute(&h.db)
            .await
            .unwrap();
        h.svc.approval_state(&pending.request_id).await.unwrap();
    }
    tokens
}

#[tokio::test]
async fn a_superseded_or_expired_sign_in_button_is_answered_and_acknowledged() {
    for superseded in [true, false] {
        let h = harness2().await;
        let alice = linked_everywhere(&h).await;
        let tokens = dead_approval_buttons(&h, &alice, superseded).await;
        for (app, chat) in [(TG, "T1"), (LN, "L1")] {
            let (said, acked) = tap(&h, app, chat, &tokens[0]).await;
            assert_eq!(said, [INVALID], "{app:?} superseded={superseded}");
            assert!(acked, "{app:?} superseded={superseded}");
        }
        // 会话记录被清理之后（令牌随之消失）也一样。
        sqlx::query("DELETE FROM sessions")
            .execute(&h.db)
            .await
            .unwrap();
        assert_eq!(tap(&h, LN, "L1", &tokens[0]).await.0, [INVALID]);
    }
}

#[tokio::test]
async fn a_dead_button_says_nothing_to_a_stranger_or_an_unlinked_chat() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    let tokens = dead_approval_buttons(&h, &alice, true).await;
    let live = tokens_in(&h, TG, "T1");
    for (how, chat) in [(None, "stranger"), (Some(Unlink::Member), "L1")] {
        if let Some(how) = how {
            unlink_line(&h, &alice, how).await;
        }
        for token in [&tokens[0], &live[0]] {
            let (said, acked) = tap(&h, LN, chat, token).await;
            assert!(said.is_empty(), "{chat}: {said:?}");
            assert!(acked, "点击总是应答");
        }
    }
    // 别人的点击没有消费掉还有效的按钮。
    h.svc.handle_update(TG, press("T1", &live[0])).await;
    assert!(h.tg.edits().pop().unwrap().1.text.contains("Approved"));
}

#[tokio::test]
async fn an_admin_who_is_also_a_member_is_answered_for_each_kind_of_button() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    pair(&h, TG, "T1").await;
    let tokens = dead_approval_buttons(&h, &alice, true).await;
    assert_eq!(tap(&h, TG, "T1", &tokens[0]).await.0, [INVALID]);

    // 过期的注册审批按钮仍是管理员的话术（指向 /pending）。
    let bob = pending_user(&h.db, "Bob", "bob@gmail.com").await;
    h.svc.notify_registration(&bob).await;
    h.svc.deliver_due().await;
    let admin_tokens = tokens_in(&h, TG, "T1");
    sqlx::query("UPDATE chat_action_tokens SET expires_at = '2000-01-01T00:00:00+00:00'")
        .execute(&h.db)
        .await
        .unwrap();
    let (said, acked) = tap(&h, TG, "T1", &admin_tokens[0]).await;
    assert!(acked);
    assert_eq!(said.len(), 1);
    assert!(said[0].contains("/pending"), "{said:?}");
}

// ---- 每个应用各自的错误 ----

#[tokio::test]
async fn rejected_credentials_in_one_app_never_pause_the_other() {
    let h = harness2().await;
    pair(&h, TG, "A1").await;
    pair(&h, LN, "A2").await;
    let applicant = pending_user(&h.db, "Zed", "zed@gmail.com").await;
    h.svc.notify_registration(&applicant).await;

    h.tg.fail_all(Some(ErrorKind::CredentialsRejected));
    // Telegram 的轮询进入「凭据被拒」，LINE 的轮询照常。
    assert_eq!(h.svc.poll_step(TG).await, Duration::from_secs(15 * 60));
    assert_eq!(h.svc.poll_step(LN).await, Duration::ZERO);
    assert_eq!(
        app_status(&h.svc, TG).await.state,
        ChatState::CredentialsRejected
    );
    assert_eq!(app_status(&h.svc, LN).await.state, ChatState::Ok);

    // 发送队列：LINE 的管理员照常收到，Telegram 的那条原样留在队列里（不耗重试次数）。
    h.svc.deliver_due().await;
    assert_eq!(texts_to(&h, LN, "A2").len(), 2, "配对回复 + 申请通知");
    let rows: Vec<(String, String, i64)> = sqlx::query_as(
        "SELECT i.provider, o.state, o.attempts FROM chat_outbox o \
         JOIN admin_chat_identities i ON i.id = o.identity_id ORDER BY i.provider",
    )
    .fetch_all(&h.db)
    .await
    .unwrap();
    assert_eq!(
        rows,
        [
            ("line".to_string(), "sent".to_string(), 0),
            ("telegram".to_string(), "queued".to_string(), 0)
        ]
    );
    // 账户的批准请求：只送达 LINE，登录仍然被拦下等批准（至少一个聊天收到）。
    let alice = linked_everywhere_after_recovery(&h).await;
    let dev = device();
    let pending = h
        .svc
        .request_approval(&alice, &new_session(&alice, &dev))
        .await;
    assert!(pending.unwrap().is_some());

    // Telegram 恢复：队列里攒着的那条送出去。
    h.tg.fail_all(None);
    assert_eq!(h.svc.poll_step(TG).await, Duration::ZERO);
    h.svc.deliver_due().await;
    assert!(texts_to(&h, TG, "A1").len() >= 2);
}

/// Telegram 凭据被拒的期间，账户在 LINE 里照常能绑定（绑定码对 Telegram 签发不了，对 LINE 可以）。
async fn linked_everywhere_after_recovery(h: &H2) -> User {
    let alice = active_user(&h.db, "Alice", "alice@gmail.com").await;
    link(h, &alice, LN, "L1").await;
    sqlx::query(
        "INSERT INTO member_app_links (user_id, app, sender_id, chat_id, label, linked_at) \
         VALUES (?, 'telegram', 'T1', 'T1', 'Alice', '2026-01-01T00:00:00+00:00')",
    )
    .bind(&alice.id)
    .execute(&h.db)
    .await
    .unwrap();
    alice
}

#[tokio::test]
async fn a_temporary_failure_in_one_app_does_not_hold_back_the_other() {
    let h = harness2().await;
    pair(&h, TG, "A1").await;
    pair(&h, LN, "A2").await;
    let applicant = pending_user(&h.db, "Zed", "zed@gmail.com").await;
    h.svc.notify_registration(&applicant).await;
    h.tg.fail_all(Some(ErrorKind::Temporary { retry_after: None }));
    h.svc.deliver_due().await;
    let rows: Vec<(String, String, i64)> = sqlx::query_as(
        "SELECT i.provider, o.state, o.attempts FROM chat_outbox o \
         JOIN admin_chat_identities i ON i.id = o.identity_id ORDER BY i.provider",
    )
    .fetch_all(&h.db)
    .await
    .unwrap();
    assert_eq!(
        rows,
        [
            ("line".to_string(), "sent".to_string(), 0),
            ("telegram".to_string(), "queued".to_string(), 1)
        ],
        "Telegram 退避重试，LINE 不受影响"
    );
}

#[tokio::test]
async fn an_unreachable_chat_is_skipped_while_the_others_still_get_the_message() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    h.tg.block_chat("T1", true);
    let user = crate::services::user_service::get(&h.db, &alice.id)
        .await
        .unwrap();

    // 第一次：Telegram 报告收不到，标记为不可达；LINE 照常送达。
    assert!(h.svc.send_reset_link(&user).await.unwrap().is_ok());
    assert!(member_app(&h.svc, &alice.id, TG).await.unreachable);
    assert!(!member_app(&h.svc, &alice.id, LN).await.unreachable);
    assert_eq!(texts_to(&h, LN, "L1").len(), 2);

    // 之后的扇出不再碰这个聊天（提供方的调用数不变）。
    let calls = h.tg.calls();
    assert!(h.svc.send_reset_link(&user).await.unwrap().is_ok());
    assert_eq!(h.tg.calls(), calls, "已标记不可达的聊天被跳过");
    assert_eq!(texts_to(&h, LN, "L1").len(), 3);

    // 还有可达的聊天：整体不算「全部不可达」；两个都收不到才算，此时审批仍开着、登录请求发不出去（fail-closed）。
    let status = h.svc.member_status(&alice.id).await.unwrap();
    assert!(!status.all_unreachable);
    h.line.block_chat("L1", true);
    assert!(h.svc.send_reset_link(&user).await.unwrap().is_ok());
    let status = h.svc.member_status(&alice.id).await.unwrap();
    assert!(status.all_unreachable);
    let dev = device();
    let err = h
        .svc
        .request_approval(&alice, &new_session(&alice, &dev))
        .await
        .err()
        .expect("全部不可达：批准请求发不出去");
    assert!(format!("{err:?}").contains("CHAT_UNAVAILABLE"), "{err:?}");
    assert!(h.svc.has_member_chat(&alice.id).await.unwrap());
}

// ---- 应用关闭 ----

#[tokio::test]
async fn turning_an_app_off_keeps_its_links_and_sends_nothing_to_them() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    pair(&h, LN, "A2").await;

    // 同一个库、同一份绑定，但盒子只剩 Telegram 的密钥。
    let (env, _) = admin_env(&h.db, false).await;
    let only_tg = service(&h.db, env, true, false, &h.tg, &h.line);
    let line_before = h.line.sent().len();

    let line = app_status(&only_tg, LN).await;
    assert!(!line.enabled);
    assert_eq!(line.state, ChatState::Off);
    assert_eq!(line.members_connected, 1, "绑定还在库里");
    assert_eq!(line.admins.len(), 1, "配对还在库里");
    let ms = only_tg.member_status(&alice.id).await.unwrap();
    let ln = ms.apps.iter().find(|a| a.app == LN).unwrap();
    assert!((ln.linked, ln.enabled) == (true, false));

    // 消息只发给 Telegram；LINE 的管理员和成员聊天什么也收不到。
    let user = crate::services::user_service::get(&h.db, &alice.id)
        .await
        .unwrap();
    assert!(only_tg.send_reset_link(&user).await.unwrap().is_ok());
    only_tg.notify_registration_mode("approval", "closed").await;
    only_tg.deliver_due().await;
    assert_eq!(h.line.sent().len(), line_before);
    assert!(only_tg.create_pairing_code(LN).await.is_err());
    assert!(only_tg.create_member_link(&alice.id, LN).await.is_err());
    assert!(
        only_tg.has_member_chat(&alice.id).await.unwrap(),
        "Telegram 的绑定还在"
    );
}

// ---- 真实场景（R-068 最后一看）：重启、长时间离线、两处同时点、屏蔽后回来、额度与换月 ----

/// 盒子重启：同一个库、全新的服务（内存里的状态全部丢失）。
async fn restarted(h: &H2) -> ChatService {
    let (env, _) = admin_env(&h.db, false).await;
    service(&h.db, env, true, true, &h.tg, &h.line)
}

/// 把排队消息的退避时间拨到现在，等于「时间过去了」。
async fn make_due(db: &Db) {
    sqlx::query("UPDATE chat_outbox SET next_attempt_at = '2000-01-01T00:00:00+00:00'")
        .execute(db)
        .await
        .unwrap();
}

fn registration_messages(h: &H2, app: ChatApp, chat: &str, name: &str) -> usize {
    texts_to(h, app, chat)
        .iter()
        .filter(|t| t.contains(name))
        .count()
}

#[tokio::test]
async fn a_waiting_device_approval_survives_a_restart() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    let dev = device();
    let pending = h
        .svc
        .request_approval(&alice, &new_session(&alice, &dev))
        .await
        .unwrap()
        .unwrap();
    let tokens = tokens_in(&h, LN, "L1");

    let after = restarted(&h).await;
    after.handle_update(LN, press("L1", &tokens[0])).await;
    let shown = h.tg.edits().pop().expect("两处的副本都能在重启后改写").1;
    assert_eq!(h.line.edits().pop().unwrap().1.text, shown.text);
    let code: String = shown
        .text
        .split(|c: char| !c.is_ascii_digit())
        .find(|w| w.len() == 4)
        .unwrap()
        .into();
    let accepted = after
        .submit_approval_code(&pending.request_id, &code)
        .await
        .unwrap();
    assert_eq!(accepted.user_id, alice.id);
}

#[tokio::test]
async fn messages_waiting_through_an_outage_and_a_restart_arrive_once_each() {
    let h = harness2().await;
    pair(&h, TG, "A1").await;
    pair(&h, LN, "A2").await;
    h.tg.set_down(true);
    h.line.set_down(true);
    let names = ["Yan", "Zed", "Wes"];
    for name in names {
        let u = pending_user(&h.db, name, &format!("{name}@gmail.com")).await;
        h.svc.notify_registration(&u).await;
        h.svc.deliver_due().await;
    }

    let after = restarted(&h).await;
    h.tg.set_down(false);
    h.line.set_down(false);
    make_due(&h.db).await;
    after.deliver_due().await;
    after.deliver_due().await;
    restarted(&h).await.deliver_due().await;

    for name in names {
        assert_eq!(registration_messages(&h, TG, "A1", name), 1, "{name}");
        assert_eq!(registration_messages(&h, LN, "A2", name), 1, "{name}");
    }
}

#[tokio::test]
async fn an_admin_who_blocked_the_bot_gets_the_waiting_request_once_after_coming_back() {
    let h = harness2().await;
    pair(&h, LN, "A2").await;
    let friend = |following| Update::Friend {
        from: from("A2"),
        following,
    };
    h.svc.handle_update(LN, friend(false)).await;
    let u = pending_user(&h.db, "Zed", "zed@gmail.com").await;
    h.svc.notify_registration(&u).await;
    h.svc.deliver_due().await;
    assert_eq!(registration_messages(&h, LN, "A2", "Zed"), 0);

    h.svc.handle_update(LN, friend(true)).await;
    h.svc.deliver_due().await;
    h.svc.deliver_due().await;
    assert_eq!(registration_messages(&h, LN, "A2", "Zed"), 1);
}

#[tokio::test]
async fn the_same_button_tapped_in_both_apps_at_once_acts_once() {
    for round in 0..20 {
        let h = harness2().await;
        let alice = linked_everywhere(&h).await;
        let dev = device();
        h.svc
            .request_approval(&alice, &new_session(&alice, &dev))
            .await
            .unwrap()
            .unwrap();
        let tokens = tokens_in(&h, TG, "T1");
        tokio::join!(
            h.svc.handle_update(TG, press("T1", &tokens[0])),
            h.svc.handle_update(LN, press("L1", &tokens[0])),
        );
        assert_eq!(h.tg.edits().len(), 1, "round {round}: 只生效一次");
        assert_eq!(h.line.edits().len(), 1, "round {round}");
        let refused = [(TG, "T1"), (LN, "L1")]
            .into_iter()
            .flat_map(|(app, chat)| texts_to(&h, app, chat))
            .filter(|t| t.contains("no longer valid"))
            .count();
        assert_eq!(refused, 1, "round {round}: 另一处得到「已失效」");
    }
}

#[tokio::test]
async fn approve_in_one_app_and_decline_in_the_other_at_once_never_lets_the_device_in() {
    for round in 0..50 {
        let h = harness2().await;
        let alice = linked_everywhere(&h).await;
        let dev = device();
        let pending = h
            .svc
            .request_approval(&alice, &new_session(&alice, &dev))
            .await
            .unwrap()
            .unwrap();
        let tokens = tokens_in(&h, TG, "T1");
        tokio::join!(
            h.svc.handle_update(TG, press("T1", &tokens[0])),
            h.svc.handle_update(LN, press("L1", &tokens[1])),
        );
        let state = h.svc.approval_state(&pending.request_id).await.unwrap();
        let (status,): (String,) = sqlx::query_as("SELECT status FROM sessions WHERE user_id = ?")
            .bind(&alice.id)
            .fetch_one(&h.db)
            .await
            .unwrap();
        assert_ne!(status, "active", "round {round}");
        // 要么拒绝生效（请求结束），要么批准先到、点「拒绝」的那一处被告知按钮已失效（还在等数字码）。
        let decline_refused = texts_to(&h, LN, "L1")
            .iter()
            .any(|t| t.contains("no longer valid"));
        match state {
            super::ApprovalState::Declined => {}
            super::ApprovalState::CodeRequired { .. } => {
                assert!(decline_refused, "round {round}: 「拒绝」被悄悄忽略")
            }
            _ => panic!("round {round}: 意外的状态"),
        }
    }
}

#[tokio::test]
async fn a_device_approval_still_works_in_the_other_app_while_one_token_is_rejected() {
    let h = harness2().await;
    let alice = linked_everywhere(&h).await;
    h.line.fail_all(Some(ErrorKind::CredentialsRejected));
    let dev = device();
    let pending = h
        .svc
        .request_approval(&alice, &new_session(&alice, &dev))
        .await
        .unwrap()
        .expect("Telegram 还能发");
    h.svc
        .handle_update(TG, press("T1", &tokens_in(&h, TG, "T1")[0]))
        .await;
    assert!(matches!(
        h.svc.approval_state(&pending.request_id).await.unwrap(),
        super::ApprovalState::CodeRequired { .. }
    ));
    assert_eq!(
        app_status(&h.svc, LN).await.state,
        ChatState::CredentialsRejected
    );
    assert_eq!(app_status(&h.svc, TG).await.state, ChatState::Ok);
}

#[tokio::test]
async fn at_the_line_reserve_approvals_still_go_and_the_reminder_returns_next_month() {
    let h = harness2().await;
    pair(&h, TG, "A1").await;
    pair(&h, LN, "A2").await;
    let alice = linked_everywhere(&h).await;
    let used = |used| super::provider::QuotaReading {
        limit: Some(200),
        used,
    };
    let read = |n| {
        h.svc
            .rt(LN)
            .unwrap()
            .quota
            .lock()
            .unwrap()
            .record_reading(used(n), chrono::Utc::now())
    };
    read(198);
    let stale = pending_user(&h.db, "Zed", "zed@gmail.com").await;
    sqlx::query("UPDATE users SET created_at = '2000-01-01T00:00:00+00:00' WHERE id = ?")
        .bind(&stale.id)
        .execute(&h.db)
        .await
        .unwrap();
    let reminders = |app, chat| {
        texts_to(&h, app, chat)
            .iter()
            .filter(|t| t.contains("waiting"))
            .count()
    };

    h.svc.remind_if_due().await;
    h.svc.deliver_due().await;
    assert_eq!((reminders(TG, "A1"), reminders(LN, "A2")), (1, 0));
    let dev = device();
    h.svc
        .request_approval(&alice, &new_session(&alice, &dev))
        .await
        .unwrap()
        .expect("批准请求用得到预留额度");
    assert_eq!(tokens_in(&h, LN, "L1").len(), 2);

    // 换月：新读数归零，LINE 的提醒补发一次；Telegram 24 小时内不重复。
    read(0);
    h.svc.remind_if_due().await;
    h.svc.remind_if_due().await;
    h.svc.deliver_due().await;
    assert_eq!((reminders(TG, "A1"), reminders(LN, "A2")), (1, 1));
}

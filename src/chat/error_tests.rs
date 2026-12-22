//! 聊天失败种类的行为测试（R-119）。
//!
//! 场景只依赖 `ChatService` 与 `FaultInjector`（trait），不认识任何具体提供方：
//! 新增提供方（如 LINE）只需给它的测试替身实现 `FaultInjector`，再对每个 `scenario_*`
//! 各写一个 `#[tokio::test]` 把它的替身传进来，就复用同一套断言。

use std::time::Duration;

use super::ChatService;
use super::flow_tests::{
    active_user, app_status, capture_logs, cmd, harness, make_due, member_app, pending_user,
};
use super::provider::{ErrorKind, FaultInjector, Message};
use crate::db::Db;
use crate::models::chat::ChatApp;
use crate::models::chat::ChatState;

const TEMP: ErrorKind = ErrorKind::Temporary { retry_after: None };

fn count(logs: &str, line: &str) -> usize {
    logs.matches(line).count()
}

async fn pair_admin(svc: &ChatService, app: ChatApp, id: &str) {
    let code = svc.create_pairing_code(app).await.unwrap().code;
    svc.handle_update(app, cmd(id, "pair", &code)).await;
}

/// 给每位已配对管理员入队一条新申请通知。
async fn queue_notification(svc: &ChatService, db: &Db, who: &str) {
    let u = pending_user(db, who, &format!("{who}@gmail.com")).await;
    svc.notify_registration(&u).await;
}

async fn outbox(db: &Db) -> Vec<(String, i64)> {
    sqlx::query_as("SELECT state, attempts FROM chat_outbox WHERE kind = 'notify' ORDER BY id")
        .fetch_all(db)
        .await
        .unwrap()
}

/// 凭据被拒：一条 error、停止正常轮询（只做 15 分钟一次的核对）、发送队列暂停且不耗重试次数，
/// 恢复后一条日志并继续投递。
pub(super) async fn scenario_credentials_rejected(
    svc: &ChatService,
    app: ChatApp,
    db: &Db,
    faults: &dyn FaultInjector,
) {
    pair_admin(svc, app, "1").await;
    queue_notification(svc, db, "Alice").await;
    let logs = capture_logs();

    faults.fail_all(Some(ErrorKind::CredentialsRejected));
    let wait = svc.poll_step(app).await;
    assert_eq!(wait, Duration::from_secs(15 * 60), "不是 5 秒一次的循环");
    let status = app_status(svc, app).await;
    assert_eq!(status.state, ChatState::CredentialsRejected);
    assert!(status.state_since.is_some() && !status.connected);

    // 之后每一步只做一次凭据核对（不再 getUpdates 之类的正常轮询），日志不再增加。
    let calls = faults.calls();
    for _ in 0..5 {
        assert_eq!(svc.poll_step(app).await, Duration::from_secs(15 * 60));
    }
    assert_eq!(faults.calls(), calls + 5, "每步恰好一次凭据核对");

    // 发送队列暂停：不碰提供方、不记重试次数。
    let calls = faults.calls();
    for _ in 0..3 {
        make_due(db).await;
        svc.deliver_due().await;
    }
    assert_eq!(faults.calls(), calls, "暂停期间不向提供方发任何请求");
    assert_eq!(outbox(db).await, [("queued".to_string(), 0)]);

    let text = logs.text();
    assert_eq!(count(&text, crate::log_text!(ChatCredentialsRejected)), 1);
    assert_eq!(count(&text, crate::log_text!(ChatTemporaryFailure)), 0);
    assert_eq!(count(&text, crate::log_text!(ChatPollFailed)), 0);

    // 凭据恢复：下一步立刻继续轮询，记一条恢复日志，排队的消息送出。
    faults.fail_all(None);
    assert_eq!(svc.poll_step(app).await, Duration::ZERO);
    assert_eq!(app_status(svc, app).await.state, ChatState::Ok);
    svc.deliver_due().await;
    assert_eq!(outbox(db).await, [("sent".to_string(), 0)]);
    let text = logs.text();
    assert_eq!(count(&text, crate::log_text!(ChatCredentialsRecovered)), 1);
    assert_eq!(count(&text, crate::log_text!(ChatCredentialsRejected)), 1);
}

/// 一次发送就收到凭据被拒（不经过轮询）同样让队列暂停。
pub(super) async fn scenario_credentials_rejected_on_send_pauses_outbox(
    svc: &ChatService,
    app: ChatApp,
    db: &Db,
    faults: &dyn FaultInjector,
) {
    pair_admin(svc, app, "1").await;
    queue_notification(svc, db, "Alice").await;
    faults.fail_all(Some(ErrorKind::CredentialsRejected));
    svc.deliver_due().await;
    assert_eq!(
        app_status(svc, app).await.state,
        ChatState::CredentialsRejected
    );
    assert_eq!(
        outbox(db).await,
        [("queued".to_string(), 0)],
        "没有耗掉重试次数"
    );
}

/// 暂时性故障：退避 5 秒起翻倍到 5 分钟（不是固定间隔），只记一条首次失败与一条恢复；
/// 提供方的 retry-after 被遵守。
pub(super) async fn scenario_temporary_backs_off_and_logs_once(
    svc: &ChatService,
    app: ChatApp,
    faults: &dyn FaultInjector,
) {
    let logs = capture_logs();
    faults.fail_all(Some(TEMP));
    let mut waits = Vec::new();
    for _ in 0..9 {
        waits.push(svc.poll_step(app).await.as_secs());
    }
    assert_eq!(waits, [5, 10, 20, 40, 80, 160, 300, 300, 300]);
    let status = app_status(svc, app).await;
    assert_eq!(status.state, ChatState::TemporaryFailure);
    assert!(status.state_since.is_some() && !status.connected);
    assert_eq!(
        count(&logs.text(), crate::log_text!(ChatTemporaryFailure)),
        1
    );
    assert_eq!(count(&logs.text(), crate::log_text!(ChatStillFailing)), 0);

    faults.fail_all(None);
    assert_eq!(svc.poll_step(app).await, Duration::ZERO);
    let status = app_status(svc, app).await;
    assert_eq!((status.state, status.state_since), (ChatState::Ok, None));
    assert!(status.connected);
    assert_eq!(count(&logs.text(), crate::log_text!(ChatRecovered)), 1);

    // 限流：遵守提供方给的等待时间，且退避被重置（恢复后重新从 5 秒起）。
    faults.fail_all(Some(ErrorKind::Temporary {
        retry_after: Some(Duration::from_secs(42)),
    }));
    assert_eq!(svc.poll_step(app).await.as_secs(), 42);
    faults.fail_all(None);
    svc.poll_step(app).await;
    faults.fail_all(Some(TEMP));
    assert_eq!(svc.poll_step(app).await.as_secs(), 5);
    faults.fail_all(None);
}

/// 收件人不可达：只标记这一位（不解绑、不关闭审批），不再向其发送且不耗重试次数；
/// 对方再发消息即清除；别的收件人不受影响。
pub(super) async fn scenario_unreachable_admin_is_flagged_and_cleared(
    svc: &ChatService,
    app: ChatApp,
    db: &Db,
    faults: &dyn FaultInjector,
) {
    pair_admin(svc, app, "1").await;
    pair_admin(svc, app, "2").await;
    faults.block_chat("1", true);
    queue_notification(svc, db, "Alice").await;
    svc.deliver_due().await;

    let status = app_status(svc, app).await;
    assert_eq!(status.admins.len(), 2, "不解除配对");
    let flags: Vec<(String, bool)> = status
        .admins
        .iter()
        .map(|a| (a.label.clone(), a.unreachable))
        .collect();
    assert_eq!(flags, [("Admin1".into(), true), ("Admin2".into(), false)]);
    assert_eq!(status.state, ChatState::Ok, "单个收件人不可达不是服务故障");
    assert_eq!(
        outbox(db).await,
        [("queued".to_string(), 0), ("sent".to_string(), 0)],
        "不可达的那条不耗次数，另一位照常收到"
    );

    // 之后不再向它发送。
    let calls = faults.calls();
    make_due(db).await;
    svc.deliver_due().await;
    assert_eq!(faults.calls(), calls, "已标记的收件人不再被尝试");

    // 对方再给机器人发消息：标记自动清除，积压的消息得以送出。
    faults.block_chat("1", false);
    svc.handle_update(app, cmd("1", "help", "")).await;
    assert!(!app_status(svc, app).await.admins[0].unreachable);
    svc.deliver_due().await;
    assert_eq!(
        outbox(db).await,
        [("sent".to_string(), 0), ("sent".to_string(), 0)]
    );
}

/// 成员的聊天不可达：只出现标记，绑定与「新设备需批准」原样保留（审批仍然 fail-closed）。
pub(super) async fn scenario_unreachable_member_keeps_link_and_approval(
    svc: &ChatService,
    app: ChatApp,
    db: &Db,
    faults: &dyn FaultInjector,
) {
    let alice = active_user(db, "Alice", "alice@gmail.com").await;
    let bob = active_user(db, "Bob", "bob@gmail.com").await;
    for (user, chat) in [(&alice, "55"), (&bob, "66")] {
        let code = svc.create_member_link(&user.id, app).await.unwrap().code;
        svc.handle_update(app, cmd(chat, "start", &code)).await;
        svc.set_approve_new_devices(&user.id, true).await.unwrap();
    }
    faults.block_chat("55", true);

    let err = svc
        .provider_send(app, "55", &Message::text("hello"))
        .await
        .unwrap_err();
    assert_eq!(err.kind, ErrorKind::RecipientUnreachable);
    // 标记后再发不会打到提供方。
    let calls = faults.calls();
    assert!(
        svc.provider_send(app, "55", &Message::text("again"))
            .await
            .is_err()
    );
    assert_eq!(faults.calls(), calls);

    let a = member_app(svc, &alice.id, app).await;
    assert!(a.linked && a.unreachable);
    let b = member_app(svc, &bob.id, app).await;
    assert!(b.linked && !b.unreachable, "别的账户不受影响");
    let links = svc.chat_links().await.unwrap();
    assert!(links[&alice.id][0].unreachable);
    assert!(!links[&bob.id][0].unreachable);
    let (approve,): (i64,) = sqlx::query_as("SELECT approve_new_devices FROM users WHERE id = ?")
        .bind(&alice.id)
        .fetch_one(db)
        .await
        .unwrap();
    assert_eq!(approve, 1, "审批不被关闭");
    assert!(svc.has_member_chat(&alice.id).await.unwrap());

    // 她再给机器人发消息：恢复。
    faults.block_chat("55", false);
    svc.handle_update(app, cmd("55", "help", "")).await;
    assert!(!member_app(svc, &alice.id, app).await.unreachable);
    assert!(
        svc.provider_send(app, "55", &Message::text("back"))
            .await
            .is_ok()
    );
}

#[tokio::test]
async fn fake_credentials_rejected() {
    let h = harness().await;
    scenario_credentials_rejected(&h.svc, ChatApp::Telegram, &h.db, &*h.fake).await;
}

#[tokio::test]
async fn fake_credentials_rejected_on_send_pauses_outbox() {
    let h = harness().await;
    scenario_credentials_rejected_on_send_pauses_outbox(&h.svc, ChatApp::Telegram, &h.db, &*h.fake)
        .await;
}

#[tokio::test]
async fn fake_temporary_backs_off_and_logs_once() {
    let h = harness().await;
    scenario_temporary_backs_off_and_logs_once(&h.svc, ChatApp::Telegram, &*h.fake).await;
}

#[tokio::test]
async fn fake_unreachable_admin_is_flagged_and_cleared() {
    let h = harness().await;
    scenario_unreachable_admin_is_flagged_and_cleared(&h.svc, ChatApp::Telegram, &h.db, &*h.fake)
        .await;
}

#[tokio::test]
async fn fake_unreachable_member_keeps_link_and_approval() {
    let h = harness().await;
    scenario_unreachable_member_keeps_link_and_approval(&h.svc, ChatApp::Telegram, &h.db, &*h.fake)
        .await;
}

//! 每月消息额度（R-068，仅 LINE）：免费方案每月 200 条，盒子主动发出的消息（提醒、提示、批准请求、
//! 重设链接……）都计入。盒子定期向 LINE 读用量，并在两次读取之间自己数发出的条数，
//! 用量接近上限时先停掉不要紧的消息，把最后一段额度留给批准请求与重设链接。
//!
//! 规则（所有者 2026-12-25 的答复）：
//! - 预留量按家庭大小定：每位绑定了 LINE 的成员 2 条，至少 5 条，最多不超过上限的 10%（[`reserve`]）；
//!   更大的方案不会把预留量放大。用到「上限 - 预留量」就暂停每日提醒与新登录提醒，批准请求与重设链接照常发送；
//! - 用到 [`WARN_PERCENT`]：每个月给每位绑定了 LINE 的成员发一条消息（成员不能关）；没有成员绑定的已配对管理员
//!   收到同一条，与成员是同一个聊天的管理员只收成员那一条；
//! - 用满：LINE 自己拒绝发送，盒子照常按暂时性故障重试，到下个月额度重置后自然送出。
//!
//! 额度只在内存里记（重启后立刻重新读取）；「本月已提醒过」的标记存在 `app_settings`，重启不会重复提醒。
//! 状态机（`Tracker`）不读时钟：调用方传入 `now`，所以月份翻转、过期读数都能用合成时间精确测试。

use std::time::Duration;

use chrono::{DateTime, Datelike, FixedOffset, NaiveDate, Utc};
use tokio_util::sync::CancellationToken;

use super::ChatService;
use super::provider::{Message, QuotaReading};
use crate::error::{AppError, AppResult};
use crate::models::chat::{ChatApp, QuotaState, QuotaStatus, QuotaWarning, QuotaWarningLevel};
use crate::util::now_rfc3339;

/// 已用到上限的这个百分比：给成员发一次提醒，页面变「快用完」（80%，即 200 条里的 160）。
const WARN_PERCENT: i64 = 80;
/// 每位绑定了 LINE 的成员预留的条数。
const RESERVE_PER_MEMBER: i64 = 2;
/// 预留量的下限（再小的家庭也留这么多）。
const RESERVE_MIN: i64 = 5;
/// 预留量不超过上限的这个比例的倒数（10%）；上限小于 50 条时它压过下限。
const RESERVE_CAP_DIVISOR: i64 = 10;
/// 向 LINE 读用量的间隔。
const READ_EVERY: Duration = Duration::from_secs(3600);
/// 读数超过这么久没刷新就当「读不到」（页面显示 unavailable，不再据此暂停任何消息）。
const STALE_AFTER: chrono::Duration = chrono::Duration::hours(3);
/// LINE 按日本标准时间（UTC+9）划分月份。
const BILLING_OFFSET_SECS: i32 = 9 * 3600;
/// `app_settings` 里记录「本月已发过额度提醒」的键，值是月份（`YYYY-MM`）。
const NOTICE_KEY: &str = "chat_quota_notice_month";

fn billing_tz() -> FixedOffset {
    FixedOffset::east_opt(BILLING_OFFSET_SECS).expect("固定偏移量在范围内")
}

/// `now` 所在计费月的第一天。
fn month_start(now: DateTime<Utc>) -> NaiveDate {
    let d = now.with_timezone(&billing_tz()).date_naive();
    d.with_day(1).expect("每月都有 1 日")
}

/// 下个计费月的第一天（额度重置日）。
fn next_reset(now: DateTime<Utc>) -> NaiveDate {
    let start = month_start(now);
    let (year, month) = if start.month() == 12 {
        (start.year() + 1, 1)
    } else {
        (start.year(), start.month() + 1)
    };
    NaiveDate::from_ymd_opt(year, month, 1).expect("每月都有 1 日")
}

/// 提醒线：上限的 80%，向上取整（200 → 160）。
fn warn_at(limit: i64) -> i64 {
    (limit * WARN_PERCENT + 99) / 100
}

/// 留给批准请求与重设链接的条数：`min(max(2 × 成员数, 5), 上限 / 10)`（整数向下取整）。
fn reserve(limit: i64, linked: i64) -> i64 {
    (RESERVE_PER_MEMBER * linked)
        .max(RESERVE_MIN)
        .min(limit / RESERVE_CAP_DIVISOR)
}

struct Reading {
    limit: Option<i64>,
    used: i64,
    /// 读数所属的计费月；月份翻转后旧读数的已用数作废。
    month: NaiveDate,
    read_at: DateTime<Utc>,
}

/// 额度跟踪：最近一次读数 + 之后自己数的发出条数。
#[derive(Default)]
pub(super) struct Tracker {
    reading: Option<Reading>,
}

/// 带上翻月 / 过期判断后的当前用量。
struct Current {
    limit: Option<i64>,
    used: i64,
    read_at: DateTime<Utc>,
}

impl Tracker {
    pub(super) fn record_reading(&mut self, r: QuotaReading, now: DateTime<Utc>) {
        self.reading = Some(Reading {
            limit: r.limit,
            used: r.used,
            month: month_start(now),
            read_at: now,
        });
    }

    /// 发出了一条消息：读数之后自己数，直到下一次读取校正。
    pub(super) fn record_push(&mut self, now: DateTime<Utc>) {
        if let Some(r) = &mut self.reading {
            if r.month != month_start(now) {
                r.month = month_start(now);
                r.used = 0;
            }
            r.used += 1;
        }
    }

    fn current(&self, now: DateTime<Utc>) -> Option<Current> {
        let r = self.reading.as_ref()?;
        if now - r.read_at > STALE_AFTER {
            return None;
        }
        Some(Current {
            limit: r.limit,
            used: if r.month == month_start(now) {
                r.used
            } else {
                0
            },
            read_at: r.read_at,
        })
    }

    pub(super) fn status(&self, now: DateTime<Utc>, linked: i64) -> QuotaStatus {
        let resets_at = next_reset(now).to_string();
        let Some(c) = self.current(now) else {
            return QuotaStatus {
                state: QuotaState::Unavailable,
                limit: None,
                used: None,
                remaining: None,
                warn_at: None,
                reserve_at: None,
                reserve: None,
                resets_at,
                updated_at: self.reading.as_ref().map(|r| r.read_at.to_rfc3339()),
            };
        };
        let updated_at = Some(c.read_at.to_rfc3339());
        match c.limit {
            None => QuotaStatus {
                state: QuotaState::Unlimited,
                limit: None,
                used: Some(c.used),
                remaining: None,
                warn_at: None,
                reserve_at: None,
                reserve: None,
                resets_at,
                updated_at,
            },
            Some(limit) => QuotaStatus {
                state: QuotaState::Known,
                limit: Some(limit),
                used: Some(c.used),
                remaining: Some((limit - c.used).max(0)),
                warn_at: Some(warn_at(limit)),
                reserve_at: Some(limit - reserve(limit, linked)),
                reserve: Some(reserve(limit, linked)),
                resets_at,
                updated_at,
            },
        }
    }

    /// 已用到预留线：不要紧的消息（每日提醒、新登录提醒）该停了。读不到用量时不停。
    pub(super) fn optional_paused(&self, now: DateTime<Utc>, linked: i64) -> bool {
        self.current(now)
            .is_some_and(|c| c.limit.is_some_and(|l| c.used >= l - reserve(l, linked)))
    }

    /// 已用到提醒线时返回 (已用, 上限)。
    fn warning(&self, now: DateTime<Utc>) -> Option<(i64, i64)> {
        let c = self.current(now)?;
        let limit = c.limit?;
        (c.used >= warn_at(limit)).then_some((c.used, limit))
    }

    /// 成员页的额度提示：用到提醒线才有。
    fn member_warning(&self, now: DateTime<Utc>, linked: i64) -> Option<QuotaWarning> {
        let (used, limit) = self.warning(now)?;
        let level = if used >= limit {
            QuotaWarningLevel::UsedUp
        } else if used >= limit - reserve(limit, linked) {
            QuotaWarningLevel::ReserveOnly
        } else {
            QuotaWarningLevel::Low
        };
        Some(QuotaWarning {
            level,
            resets_at: next_reset(now).to_string(),
        })
    }
}

impl ChatService {
    /// 绑定了 LINE 的成员数（只数仍然可用的账户），预留量按它定。
    pub(super) async fn line_members(&self) -> AppResult<i64> {
        Ok(sqlx::query_scalar(
            "SELECT COUNT(*) FROM member_app_links l JOIN users u ON u.id = l.user_id \
             WHERE l.app = ? AND u.is_active = 1 AND u.deleted_at IS NULL AND u.approval_status = ?",
        )
        .bind(ChatApp::Line)
        .bind(crate::models::user::APPROVAL_APPROVED)
        .fetch_one(&self.inner.db)
        .await?)
    }

    /// `GET /admin/chat` 里这个应用的 `quota`：只有启用的 LINE 有。
    pub(super) fn quota_status(&self, app: ChatApp, linked: i64) -> Option<QuotaStatus> {
        (app == ChatApp::Line)
            .then(|| self.rt(app))
            .flatten()
            .map(|rt| rt.quota.lock().unwrap().status(Utc::now(), linked))
    }

    /// `GET /me/chat` 里 LINE 一项的 `quota_warning`：调用方已绑定 LINE 且用量到了提醒线才有。
    pub(super) async fn member_quota_warning(
        &self,
        app: ChatApp,
        linked_here: bool,
    ) -> AppResult<Option<QuotaWarning>> {
        let Some(rt) = self.rt(app).filter(|_| app == ChatApp::Line && linked_here) else {
            return Ok(None);
        };
        let linked = self.line_members().await?;
        Ok(rt.quota.lock().unwrap().member_warning(Utc::now(), linked))
    }

    /// 不要紧的消息（每日提醒、新登录提醒）现在能往这个应用发吗？
    pub(super) async fn optional_allowed(&self, app: ChatApp) -> bool {
        let Some(rt) = self.rt(app).filter(|_| app == ChatApp::Line) else {
            return true;
        };
        // 数不出成员数时按最小家庭算：预留量不会比实际小太多，也不会因此多停消息。
        let linked = self.line_members().await.unwrap_or(0);
        !rt.quota.lock().unwrap().optional_paused(Utc::now(), linked)
    }

    /// 一条消息成功发出：计入这个应用本月的用量，并在越过提醒线时发一次额度提醒。
    pub(super) async fn count_push(&self, app: ChatApp) {
        let Some(rt) = self.rt(app) else {
            return;
        };
        rt.quota.lock().unwrap().record_push(Utc::now());
        // 提醒本身也是推送，会回到这里；本月标记已认领，第二层什么也不发。
        Box::pin(self.warn_if_due(app)).await;
    }

    /// 向提供方读一次用量。读不到只记日志；凭据被拒照常进入「凭据被拒」状态。
    pub(super) async fn refresh_quota(&self, app: ChatApp) {
        let Some(rt) = self.rt(app) else {
            return;
        };
        if self.credentials_rejected(app) {
            return;
        }
        match rt.provider.quota().await {
            Ok(Some(reading)) => {
                rt.quota.lock().unwrap().record_reading(reading, Utc::now());
                self.warn_if_due(app).await;
            }
            Ok(None) => {}
            Err(e) => {
                tracing::warn!(error = %e, "{}", crate::log_text!(ChatQuotaReadFailed));
                self.note_credentials_rejected(app, &e);
            }
        }
    }

    /// 后台：启动时读一次，之后每小时读一次。没有额度概念的应用不启动。
    pub(super) fn spawn_quota_reader(&self, app: ChatApp, shutdown: CancellationToken) {
        if app != ChatApp::Line {
            return;
        }
        let svc = self.clone();
        tokio::spawn(async move {
            loop {
                svc.refresh_quota(app).await;
                tokio::select! {
                    _ = shutdown.cancelled() => break,
                    _ = tokio::time::sleep(READ_EVERY) => {}
                }
            }
        });
    }

    /// 本月第一次越过提醒线：给每位绑定了 LINE 的成员发一条消息，没有成员绑定的已配对管理员也收到同一条。
    /// 先用一条带条件的 UPSERT 认领「本月已提醒」标记，并发调用时只有一个能认领成功。
    async fn warn_if_due(&self, app: ChatApp) {
        let now = Utc::now();
        let warning = self
            .rt(app)
            .and_then(|rt| rt.quota.lock().unwrap().warning(now));
        let Some((used, limit)) = warning else {
            return;
        };
        if let Err(e) = self.send_warning(app, now, used, limit).await {
            tracing::warn!(error = %e, "{}", crate::log_text!(ChatEnqueueFailed));
        }
    }

    async fn send_warning(
        &self,
        app: ChatApp,
        now: DateTime<Utc>,
        used: i64,
        limit: i64,
    ) -> AppResult<()> {
        let db = &self.inner.db;
        // 收件人：LINE 里可达的成员聊天；管理员聊天里「与某位 LINE 成员是同一个人」的不再另发
        // （同一应用同一聊天，且该账户绑定了 LINE），其余已配对管理员各收一条。
        let members: Vec<(String,)> = sqlx::query_as(
            "SELECT l.chat_id FROM member_app_links l JOIN users u ON u.id = l.user_id \
             WHERE l.app = ? AND l.unreachable_at IS NULL \
               AND u.is_active = 1 AND u.deleted_at IS NULL AND u.approval_status = ? \
             ORDER BY l.linked_at, l.user_id",
        )
        .bind(app)
        .bind(crate::models::user::APPROVAL_APPROVED)
        .fetch_all(db)
        .await?;
        let mut admins = Vec::new();
        for admin in self.identities().await? {
            let is_member: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM member_app_links m \
                   WHERE m.app = ?1 AND m.chat_id = ?2 \
                     AND EXISTS(SELECT 1 FROM member_app_links l WHERE l.user_id = m.user_id AND l.app = ?3))",
            )
            .bind(admin.app)
            .bind(&admin.chat_id)
            .bind(app)
            .fetch_one(db)
            .await?;
            if !is_member {
                admins.push(admin);
            }
        }
        if members.is_empty() && admins.is_empty() {
            return Ok(());
        }
        let month = month_start(now).format("%Y-%m").to_string();
        let claimed = sqlx::query(
            "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) \
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at \
             WHERE app_settings.value != excluded.value",
        )
        .bind(NOTICE_KEY)
        .bind(&month)
        .bind(now_rfc3339())
        .execute(db)
        .await?
        .rows_affected();
        if claimed == 0 {
            return Ok(());
        }
        let text = self.inner.texts.quota_warning(next_reset(now));
        // 管理员走发送队列（聊天暂时不可用时不丢）；成员没有队列身份，和重设链接一样直接发，
        // 发不出去的（不可达）已在上面略过。
        for admin in &admins {
            self.insert_row(&admin.id, "quota", None, &text, None, "queued")
                .await?;
        }
        for (chat,) in &members {
            if let Err(e) = self.provider_send(app, chat, &Message::text(&text)).await {
                tracing::warn!(error = %e, "{}", crate::log_text!(ChatReplyFailed));
            }
        }
        self.inner.wake.notify_one();
        crate::audit!(
            info,
            "chat.quota",
            "warned",
            provider = app.as_str(),
            used = used,
            limit = limit,
            members = members.len(),
            admins = admins.len(),
            "{}",
            crate::log_text!(ChatQuotaWarned)
        );
        Ok(())
    }

    /// `POST /admin/chat/check`：立刻核对凭据并重读用量（页面上的「立即检查」）。
    /// 指定应用就只查它，不指定就查全部已启用的应用；对应的应用没启用是错误。
    pub async fn check_now(&self, app: Option<ChatApp>) -> AppResult<()> {
        let targets: Vec<ChatApp> = match app {
            Some(app) if !self.app_enabled(app) => {
                return Err(AppError::Conflict(format!(
                    "聊天应用 {} 未启用（没有配置它的密钥）",
                    app.as_str()
                )));
            }
            Some(app) => vec![app],
            None if !self.is_enabled() => {
                return Err(AppError::Conflict(
                    "聊天集成未启用（没有任何应用配置了密钥）".into(),
                ));
            }
            None => self.enabled_apps().collect(),
        };
        for app in targets {
            let Some(rt) = self.rt(app) else {
                continue;
            };
            crate::audit!(
                info,
                "chat.check",
                "now",
                provider = app.as_str(),
                "{}",
                crate::log_text!(ChatCheckNow)
            );
            match rt.provider.check_credentials().await {
                Ok(()) => self.note_success(app),
                Err(e) => {
                    self.note_failure(app, &e);
                }
            }
            self.refresh_quota(app).await;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().to_utc()
    }

    fn reading(limit: Option<i64>, used: i64) -> QuotaReading {
        QuotaReading { limit, used }
    }

    #[test]
    fn warn_line_is_eighty_percent_rounded_up() {
        assert_eq!(warn_at(200), 160);
        assert_eq!(warn_at(1000), 800);
        assert_eq!(warn_at(15), 12);
    }

    #[test]
    fn reserve_is_two_per_member_at_least_five_at_most_a_tenth_of_the_limit() {
        // 1 位成员：2 条不够 5 条，取 5。
        assert_eq!(reserve(200, 1), 5);
        // 3 位成员：6 条。
        assert_eq!(reserve(200, 3), 6);
        // 10 位成员：20 条，正好是 200 的 10%。
        assert_eq!(reserve(200, 10), 20);
        // 更多成员也不超过上限的 10%。
        assert_eq!(reserve(200, 40), 20);
        // 更大的方案不放大预留量：5000 条上限下仍是 2n / 5。
        assert_eq!(reserve(5000, 1), 5);
        assert_eq!(reserve(5000, 3), 6);
        assert_eq!(reserve(5000, 10), 20);
        // 上限小于 50：10% 压过下限。
        assert_eq!(reserve(30, 1), 3);
        assert_eq!(reserve(30, 10), 3);
        assert_eq!(reserve(5, 1), 0);
    }

    #[test]
    fn the_month_follows_japan_time_not_utc() {
        // UTC 12 月 31 日 16:00 已是日本 1 月 1 日 01:00：新的一个月。
        assert_eq!(
            month_start(at("2026-12-31T16:00:00Z")).to_string(),
            "2027-01-01"
        );
        assert_eq!(
            month_start(at("2026-12-31T14:59:00Z")).to_string(),
            "2026-12-01"
        );
        assert_eq!(
            next_reset(at("2026-12-22T00:00:00Z")).to_string(),
            "2027-01-01"
        );
        assert_eq!(
            next_reset(at("2026-03-05T00:00:00Z")).to_string(),
            "2026-04-01"
        );
    }

    #[test]
    fn no_reading_is_unavailable_and_pauses_nothing() {
        let t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        let s = t.status(now, 1);
        assert_eq!(s.state, QuotaState::Unavailable);
        assert_eq!((s.used, s.limit, s.updated_at), (None, None, None));
        assert_eq!(s.resets_at, "2027-01-01");
        assert!(!t.optional_paused(now, 1));
        assert!(t.warning(now).is_none());
    }

    #[test]
    fn known_reading_reports_thresholds_and_remaining() {
        let mut t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        t.record_reading(reading(Some(200), 164), now);
        let s = t.status(now, 1);
        assert_eq!(s.state, QuotaState::Known);
        assert_eq!(
            (s.limit, s.used, s.remaining, s.warn_at, s.reserve_at),
            (Some(200), Some(164), Some(36), Some(160), Some(195))
        );
        assert_eq!(s.reserve, Some(5));
        assert_eq!(s.updated_at.as_deref(), Some(now.to_rfc3339().as_str()));
        // 家庭变大，预留线随之前移。
        let s = t.status(now, 10);
        assert_eq!((s.reserve, s.reserve_at), (Some(20), Some(180)));
    }

    #[test]
    fn pushes_between_readings_are_counted_and_the_next_reading_corrects() {
        let mut t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        t.record_push(now); // 还没读数：无处可记，不 panic
        t.record_reading(reading(Some(200), 193), now);
        assert!(!t.optional_paused(now, 1));
        t.record_push(now);
        t.record_push(now);
        assert_eq!(t.status(now, 1).used, Some(195));
        assert!(t.optional_paused(now, 1), "195 即预留线：不要紧的消息暂停");
        t.record_reading(reading(Some(200), 100), now);
        assert!(!t.optional_paused(now, 1), "下一次读数校正");
    }

    #[test]
    fn warning_starts_at_the_warn_line_and_carries_the_numbers() {
        let mut t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        t.record_reading(reading(Some(200), 159), now);
        assert!(t.warning(now).is_none());
        t.record_push(now);
        assert_eq!(t.warning(now), Some((160, 200)));
    }

    #[test]
    fn unlimited_plans_have_no_thresholds_and_never_pause() {
        let mut t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        t.record_reading(reading(None, 5000), now);
        let s = t.status(now, 1);
        assert_eq!(s.state, QuotaState::Unlimited);
        assert_eq!((s.used, s.limit, s.reserve_at), (Some(5000), None, None));
        assert!(!t.optional_paused(now, 1));
        assert!(t.warning(now).is_none());
    }

    #[test]
    fn a_new_month_starts_from_zero_even_before_the_next_reading() {
        let mut t = Tracker::default();
        t.record_reading(reading(Some(200), 196), at("2026-12-31T13:30:00Z"));
        assert!(t.optional_paused(at("2026-12-31T14:00:00Z"), 1));
        let later = at("2026-12-31T15:30:00Z"); // 日本时间 1 月 1 日 00:30
        assert_eq!(t.status(later, 1).used, Some(0));
        assert!(!t.optional_paused(later, 1));
        t.record_push(later);
        assert_eq!(t.status(later, 1).used, Some(1));
    }

    #[test]
    fn an_old_reading_is_unavailable_but_keeps_its_time() {
        let mut t = Tracker::default();
        let read = at("2026-12-22T00:00:00Z");
        t.record_reading(reading(Some(200), 196), read);
        let later = read + chrono::Duration::hours(4);
        let s = t.status(later, 1);
        assert_eq!(s.state, QuotaState::Unavailable);
        assert_eq!(s.updated_at.as_deref(), Some(read.to_rfc3339().as_str()));
        assert!(!t.optional_paused(later, 1), "读不到用量就不据此暂停");
    }

    #[test]
    fn member_warning_levels_follow_the_warn_reserve_and_limit_lines() {
        let now = at("2026-12-22T00:00:00Z");
        let level = |used: i64| {
            let mut t = Tracker::default();
            t.record_reading(reading(Some(200), used), now);
            t.member_warning(now, 1).map(|w| (w.level, w.resets_at))
        };
        assert_eq!(level(159), None);
        let low = (QuotaWarningLevel::Low, "2027-01-01".to_string());
        assert_eq!(level(160), Some(low.clone()));
        assert_eq!(level(194), Some(low));
        let reserve_only = (QuotaWarningLevel::ReserveOnly, "2027-01-01".to_string());
        assert_eq!(level(195), Some(reserve_only.clone()));
        assert_eq!(level(199), Some(reserve_only));
        assert_eq!(
            level(200),
            Some((QuotaWarningLevel::UsedUp, "2027-01-01".to_string()))
        );
        let mut t = Tracker::default();
        t.record_reading(reading(None, 9999), now);
        assert!(t.member_warning(now, 1).is_none(), "不限额的方案没有提示");
    }
}

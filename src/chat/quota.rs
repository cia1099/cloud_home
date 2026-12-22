//! 每月消息额度（R-068，仅 LINE）：免费方案每月 200 条，盒子主动发出的消息（提醒、提示、批准请求、
//! 重设链接……）都计入。盒子定期向 LINE 读用量，并在两次读取之间自己数发出的条数，
//! 用量接近上限时先停掉不要紧的消息，把最后一段额度留给批准请求与重设链接。
//!
//! 规则（设计默认值，待所有者回答 Q-R068-designer-1 / 2；改规则只改下面两个常量）：
//! - 用到 [`WARN_PERCENT`]：每个月给每位已配对管理员发一条提醒，页面变「快用完」；
//! - 用到 [`RESERVE_PERCENT`]：暂停每日提醒与新登录提醒，批准请求与重设链接照常发送；
//! - 用满：LINE 自己拒绝发送，盒子照常按暂时性故障重试，到下个月额度重置后自然送出。
//!
//! 额度只在内存里记（重启后立刻重新读取）；「本月已提醒过」的标记存在 `app_settings`，重启不会重复提醒。
//! 状态机（`Tracker`）不读时钟：调用方传入 `now`，所以月份翻转、过期读数都能用合成时间精确测试。

use std::time::Duration;

use chrono::{DateTime, Datelike, FixedOffset, NaiveDate, Utc};
use tokio_util::sync::CancellationToken;

use super::ChatService;
use super::provider::QuotaReading;
use crate::error::{AppError, AppResult};
use crate::models::chat::{ChatApp, QuotaState, QuotaStatus};
use crate::util::now_rfc3339;

/// 已用到上限的这个百分比：给管理员发一次提醒，页面变「快用完」（默认 80%，即 200 条里的 160）。
pub(super) const WARN_PERCENT: i64 = 80;
/// 已用到上限的这个百分比：暂停提醒与新登录提醒（默认 90%，即 180），最后 10% 留给批准请求与重设链接。
pub(super) const RESERVE_PERCENT: i64 = 90;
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

/// 上限的 `percent`%，向上取整（200 的 80% = 160）。
fn threshold(limit: i64, percent: i64) -> i64 {
    (limit * percent + 99) / 100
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

    pub(super) fn status(&self, now: DateTime<Utc>) -> QuotaStatus {
        let resets_at = next_reset(now).to_string();
        let Some(c) = self.current(now) else {
            return QuotaStatus {
                state: QuotaState::Unavailable,
                limit: None,
                used: None,
                remaining: None,
                warn_at: None,
                reserve_at: None,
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
                resets_at,
                updated_at,
            },
            Some(limit) => QuotaStatus {
                state: QuotaState::Known,
                limit: Some(limit),
                used: Some(c.used),
                remaining: Some((limit - c.used).max(0)),
                warn_at: Some(threshold(limit, WARN_PERCENT)),
                reserve_at: Some(threshold(limit, RESERVE_PERCENT)),
                resets_at,
                updated_at,
            },
        }
    }

    /// 已用到预留线：不要紧的消息（每日提醒、新登录提醒）该停了。读不到用量时不停。
    pub(super) fn optional_paused(&self, now: DateTime<Utc>) -> bool {
        self.current(now).is_some_and(|c| {
            c.limit
                .is_some_and(|l| c.used >= threshold(l, RESERVE_PERCENT))
        })
    }

    /// 已用到提醒线时返回 (已用, 上限, 预留线)。
    fn warning(&self, now: DateTime<Utc>) -> Option<(i64, i64, i64)> {
        let c = self.current(now)?;
        let limit = c.limit?;
        (c.used >= threshold(limit, WARN_PERCENT))
            .then(|| (c.used, limit, threshold(limit, RESERVE_PERCENT)))
    }
}

impl ChatService {
    /// `GET /admin/chat` 里这个应用的 `quota`：只有启用的 LINE 有。
    pub(super) fn quota_status(&self, app: ChatApp) -> Option<QuotaStatus> {
        (app == ChatApp::Line)
            .then(|| self.rt(app))
            .flatten()
            .map(|rt| rt.quota.lock().unwrap().status(Utc::now()))
    }

    /// 不要紧的消息（每日提醒、新登录提醒）现在能往这个应用发吗？
    pub(super) fn optional_allowed(&self, app: ChatApp) -> bool {
        self.rt(app)
            .is_none_or(|rt| !rt.quota.lock().unwrap().optional_paused(Utc::now()))
    }

    /// 一条消息成功发出：计入这个应用本月的用量，并在越过提醒线时给管理员发一次提醒。
    pub(super) async fn count_push(&self, app: ChatApp) {
        let Some(rt) = self.rt(app) else {
            return;
        };
        rt.quota.lock().unwrap().record_push(Utc::now());
        self.warn_if_due(app).await;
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

    /// 本月第一次越过提醒线：给每位已配对管理员（每个应用里的）入队一条提醒（走发送队列，凭据被拒时也不丢）。
    /// 先用一条带条件的 UPSERT 认领「本月已提醒」标记，并发调用时只有一个能认领成功。
    async fn warn_if_due(&self, app: ChatApp) {
        let now = Utc::now();
        let warning = self
            .rt(app)
            .and_then(|rt| rt.quota.lock().unwrap().warning(now));
        let Some((used, limit, reserve_at)) = warning else {
            return;
        };
        if let Err(e) = self.send_warning(app, now, used, limit, reserve_at).await {
            tracing::warn!(error = %e, "{}", crate::log_text!(ChatEnqueueFailed));
        }
    }

    async fn send_warning(
        &self,
        app: ChatApp,
        now: DateTime<Utc>,
        used: i64,
        limit: i64,
        reserve_at: i64,
    ) -> AppResult<()> {
        let admins = self.identities().await?;
        if admins.is_empty() {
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
        .execute(&self.inner.db)
        .await?
        .rows_affected();
        if claimed == 0 {
            return Ok(());
        }
        let text = self
            .inner
            .texts
            .quota_warning(used, limit, reserve_at, next_reset(now));
        for admin in &admins {
            self.insert_row(&admin.id, "quota", None, &text, None, "queued")
                .await?;
        }
        self.inner.wake.notify_one();
        crate::audit!(
            info,
            "chat.quota",
            "warned",
            provider = app.as_str(),
            used = used,
            limit = limit,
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
    fn thresholds_are_percentages_of_the_limit_rounded_up() {
        assert_eq!(threshold(200, WARN_PERCENT), 160);
        assert_eq!(threshold(200, RESERVE_PERCENT), 180);
        assert_eq!(threshold(1000, WARN_PERCENT), 800);
        assert_eq!(threshold(15, RESERVE_PERCENT), 14);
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
        let s = t.status(now);
        assert_eq!(s.state, QuotaState::Unavailable);
        assert_eq!((s.used, s.limit, s.updated_at), (None, None, None));
        assert_eq!(s.resets_at, "2027-01-01");
        assert!(!t.optional_paused(now));
        assert!(t.warning(now).is_none());
    }

    #[test]
    fn known_reading_reports_thresholds_and_remaining() {
        let mut t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        t.record_reading(reading(Some(200), 164), now);
        let s = t.status(now);
        assert_eq!(s.state, QuotaState::Known);
        assert_eq!(
            (s.limit, s.used, s.remaining, s.warn_at, s.reserve_at),
            (Some(200), Some(164), Some(36), Some(160), Some(180))
        );
        assert_eq!(s.updated_at.as_deref(), Some(now.to_rfc3339().as_str()));
    }

    #[test]
    fn pushes_between_readings_are_counted_and_the_next_reading_corrects() {
        let mut t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        t.record_push(now); // 还没读数：无处可记，不 panic
        t.record_reading(reading(Some(200), 178), now);
        assert!(!t.optional_paused(now));
        t.record_push(now);
        t.record_push(now);
        assert_eq!(t.status(now).used, Some(180));
        assert!(t.optional_paused(now), "180 即预留线：不要紧的消息暂停");
        t.record_reading(reading(Some(200), 100), now);
        assert!(!t.optional_paused(now), "下一次读数校正");
    }

    #[test]
    fn warning_starts_at_the_warn_line_and_carries_the_numbers() {
        let mut t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        t.record_reading(reading(Some(200), 159), now);
        assert!(t.warning(now).is_none());
        t.record_push(now);
        assert_eq!(t.warning(now), Some((160, 200, 180)));
    }

    #[test]
    fn unlimited_plans_have_no_thresholds_and_never_pause() {
        let mut t = Tracker::default();
        let now = at("2026-12-22T00:00:00Z");
        t.record_reading(reading(None, 5000), now);
        let s = t.status(now);
        assert_eq!(s.state, QuotaState::Unlimited);
        assert_eq!((s.used, s.limit, s.reserve_at), (Some(5000), None, None));
        assert!(!t.optional_paused(now));
        assert!(t.warning(now).is_none());
    }

    #[test]
    fn a_new_month_starts_from_zero_even_before_the_next_reading() {
        let mut t = Tracker::default();
        t.record_reading(reading(Some(200), 190), at("2026-12-31T13:30:00Z"));
        assert!(t.optional_paused(at("2026-12-31T14:00:00Z")));
        let later = at("2026-12-31T15:30:00Z"); // 日本时间 1 月 1 日 00:30
        assert_eq!(t.status(later).used, Some(0));
        assert!(!t.optional_paused(later));
        t.record_push(later);
        assert_eq!(t.status(later).used, Some(1));
    }

    #[test]
    fn an_old_reading_is_unavailable_but_keeps_its_time() {
        let mut t = Tracker::default();
        let read = at("2026-12-22T00:00:00Z");
        t.record_reading(reading(Some(200), 190), read);
        let later = read + chrono::Duration::hours(4);
        let s = t.status(later);
        assert_eq!(s.state, QuotaState::Unavailable);
        assert_eq!(s.updated_at.as_deref(), Some(read.to_rfc3339().as_str()));
        assert!(!t.optional_paused(later), "读不到用量就不据此暂停");
    }
}

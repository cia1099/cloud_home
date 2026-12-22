//! 聊天服务的健康状态机：把提供方的失败种类（`ErrorKind`）折算成「安静、会自愈」的行为。
//!
//! 与具体提供方无关：这里只认 `ErrorKind`，不认任何提供方的错误码。
//!
//! - 凭据被拒：记一条 error，停止正常轮询，每 15 分钟重新核对一次凭据，恢复时记一条；
//! - 暂时性故障：退避 5 秒 → 5 分钟（提供方给了 retry-after 就以它为准），
//!   只记首次失败、10 分钟后至多一条「仍在失败」、恢复时一条；
//! - 收件人不可达不属于服务健康问题，由 `unreachable` 模块处理。
//!
//! 状态机本身不读时钟、不打日志：调用方传入 `now`，拿回要记的 `Event` 与下一次尝试前的等待，
//! 因此行为可以用合成时间精确测试。

use chrono::{DateTime, Duration, Utc};

use super::provider::ErrorKind;

/// 暂时性故障的初始 / 最大退避。
const BACKOFF_MIN: Duration = Duration::seconds(5);
const BACKOFF_MAX: Duration = Duration::minutes(5);
/// 提供方要求的等待最多听多久（防止异常大的 retry-after 让轮询睡死）。
const RETRY_AFTER_MAX: Duration = Duration::hours(1);
/// 凭据被拒后重新核对的间隔。
pub(super) const CREDENTIALS_RECHECK: Duration = Duration::minutes(15);
/// 持续故障时「仍在失败」提示的间隔。
const STILL_FAILING_EVERY: Duration = Duration::minutes(10);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum State {
    Ok,
    CredentialsRejected,
    TemporaryFailure,
}

/// 需要记一行日志的事件（一次失败 / 恢复周期里每种至多出现规定的次数）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Event {
    /// 没有值得记的。
    None,
    /// 暂时性故障的第一次失败。
    TemporaryFailed,
    /// 故障持续超过 10 分钟后的那一条提示。
    StillFailing,
    /// 暂时性故障恢复。
    Recovered,
    /// 凭据被拒（只在进入该状态时一次）。
    CredentialsRejected,
    /// 凭据重新核对通过。
    CredentialsRecovered,
}

pub(super) struct Health {
    state: State,
    /// 当前非 ok 状态开始的时间。
    since: Option<DateTime<Utc>>,
    /// 上一次为这一轮故障记日志的时间（首条或「仍在失败」）。
    last_logged: Option<DateTime<Utc>>,
    /// 下一次暂时性失败的退避。
    backoff: Duration,
}

impl Health {
    pub(super) fn new() -> Self {
        Self {
            state: State::Ok,
            since: None,
            last_logged: None,
            backoff: BACKOFF_MIN,
        }
    }

    pub(super) fn state(&self) -> State {
        self.state
    }

    pub(super) fn since(&self) -> Option<DateTime<Utc>> {
        self.since
    }

    /// 一次调用成功（轮询、投递、凭据核对）。
    pub(super) fn on_success(&mut self) -> Event {
        let event = match self.state {
            State::Ok => Event::None,
            State::CredentialsRejected => Event::CredentialsRecovered,
            State::TemporaryFailure => Event::Recovered,
        };
        *self = Self::new();
        event
    }

    /// 一次调用失败：返回要记的事件与下一次尝试前该等多久。
    /// 收件人不可达与服务健康无关，调用方不应传进来；传进来时按暂时性处理。
    pub(super) fn on_failure(&mut self, kind: ErrorKind, now: DateTime<Utc>) -> (Event, Duration) {
        match kind {
            ErrorKind::CredentialsRejected => {
                let first = self.state != State::CredentialsRejected;
                if first {
                    self.state = State::CredentialsRejected;
                    self.since = Some(now);
                }
                let event = if first {
                    Event::CredentialsRejected
                } else {
                    Event::None
                };
                (event, CREDENTIALS_RECHECK)
            }
            ErrorKind::Temporary { .. } | ErrorKind::RecipientUnreachable => {
                let retry_after = match kind {
                    ErrorKind::Temporary {
                        retry_after: Some(d),
                    } => Duration::from_std(d).unwrap_or(RETRY_AFTER_MAX),
                    _ => Duration::zero(),
                };
                // 凭据被拒期间的暂时性失败（核对时网络抖动）不改变状态，照常 15 分钟后再核对。
                if self.state == State::CredentialsRejected {
                    return (Event::None, CREDENTIALS_RECHECK);
                }
                let delay = self.backoff.max(retry_after.min(RETRY_AFTER_MAX));
                self.backoff = (self.backoff * 2).min(BACKOFF_MAX);
                let event = if self.state == State::Ok {
                    self.state = State::TemporaryFailure;
                    self.since = Some(now);
                    self.last_logged = Some(now);
                    Event::TemporaryFailed
                } else if self
                    .last_logged
                    .is_some_and(|t| now - t >= STILL_FAILING_EVERY)
                {
                    self.last_logged = Some(now);
                    Event::StillFailing
                } else {
                    Event::None
                };
                (event, delay)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> ErrorKind {
        ErrorKind::Temporary { retry_after: None }
    }

    fn t0() -> DateTime<Utc> {
        DateTime::parse_from_rfc3339("2026-01-01T00:00:00Z")
            .unwrap()
            .to_utc()
    }

    #[test]
    fn backoff_doubles_from_five_seconds_to_five_minutes_and_resets() {
        let mut h = Health::new();
        let mut delays = Vec::new();
        for _ in 0..9 {
            delays.push(h.on_failure(temp(), t0()).1.num_seconds());
        }
        assert_eq!(delays, [5, 10, 20, 40, 80, 160, 300, 300, 300]);
        h.on_success();
        assert_eq!(h.on_failure(temp(), t0()).1.num_seconds(), 5);
    }

    #[test]
    fn provider_retry_after_is_honoured_and_capped() {
        let mut h = Health::new();
        let ra = |s| ErrorKind::Temporary {
            retry_after: Some(std::time::Duration::from_secs(s)),
        };
        assert_eq!(h.on_failure(ra(42), t0()).1.num_seconds(), 42);
        assert_eq!(h.on_failure(ra(1), t0()).1.num_seconds(), 10, "不短于退避");
        assert_eq!(h.on_failure(ra(1_000_000), t0()).1, RETRY_AFTER_MAX);
    }

    #[test]
    fn temporary_outage_logs_first_failure_one_reminder_and_one_recovery() {
        let mut h = Health::new();
        let mut events = Vec::new();
        // 持续 25 分钟、每 30 秒失败一次。
        for i in 0..50 {
            let (e, _) = h.on_failure(temp(), t0() + Duration::seconds(30 * i));
            if e != Event::None {
                events.push(e);
            }
        }
        assert_eq!(
            events,
            [
                Event::TemporaryFailed,
                Event::StillFailing,
                Event::StillFailing
            ],
            "25 分钟里：首条 + 10 分钟一条 + 20 分钟一条"
        );
        assert_eq!(h.state(), State::TemporaryFailure);
        assert_eq!(h.since(), Some(t0()));
        assert_eq!(h.on_success(), Event::Recovered);
        assert_eq!(h.state(), State::Ok);
        assert_eq!(h.on_success(), Event::None, "健康时的成功不记日志");
    }

    #[test]
    fn short_outage_is_one_failure_line_and_one_recovery_line() {
        let mut h = Health::new();
        let mut events = Vec::new();
        for i in 0..5 {
            events.push(h.on_failure(temp(), t0() + Duration::seconds(5 * i)).0);
        }
        events.push(h.on_success());
        let logged: Vec<Event> = events.into_iter().filter(|e| *e != Event::None).collect();
        assert_eq!(logged, [Event::TemporaryFailed, Event::Recovered]);
    }

    #[test]
    fn rejected_credentials_log_once_recheck_every_fifteen_minutes_and_recover() {
        let mut h = Health::new();
        let (e, d) = h.on_failure(ErrorKind::CredentialsRejected, t0());
        assert_eq!((e, d), (Event::CredentialsRejected, CREDENTIALS_RECHECK));
        assert_eq!(h.state(), State::CredentialsRejected);
        for i in 1..10 {
            let (e, d) = h.on_failure(
                ErrorKind::CredentialsRejected,
                t0() + CREDENTIALS_RECHECK * i,
            );
            assert_eq!((e, d), (Event::None, CREDENTIALS_RECHECK));
        }
        // 核对时碰上网络抖动：状态不变，也不多记日志。
        assert_eq!(
            h.on_failure(temp(), t0() + Duration::hours(3)),
            (Event::None, CREDENTIALS_RECHECK)
        );
        assert_eq!(h.state(), State::CredentialsRejected);
        assert_eq!(h.since(), Some(t0()));
        assert_eq!(h.on_success(), Event::CredentialsRecovered);
        assert_eq!(h.state(), State::Ok);
        assert_eq!(h.since(), None);
    }
}

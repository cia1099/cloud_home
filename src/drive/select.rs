//! 启动时选择数据盘挂载点。
//!
//! 开发环境（没有 `UPDATE_ROOT/current` 符号链接）：侦测不到硬盘时用 `DEV_DRIVE_PATH`，
//! 再不行用 `./dev_drive`。
//! 一体机（已安装、受更新管理）：绝不回退到上述目录——否则服务会悄悄跑在系统卡上。
//! 它等硬盘出现：周期性重扫，每 30 秒最多一条警告；等待期间由一个极小的监听器
//! 对 `/api` 请求回 `503 DRIVE_UNAVAILABLE`（沿用统一错误信封），页面与静态资源照常给内嵌 Web UI
//! （与正式服务同一个处理函数），由网页自己显示「硬盘缺失」。
//! 数据库在硬盘上，所以正常路由必须等硬盘到位后才能起来。

use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use anyhow::Context;
use axum::Router;
use axum::http::{HeaderValue, Method, Uri, header};
use axum::response::{IntoResponse, Response};

use super::detector::{self, DriveProblem};
use crate::config::Config;
use crate::error::AppError;

/// 等待硬盘时的重扫间隔。
const RESCAN_INTERVAL: Duration = Duration::from_secs(5);
/// 等待期间同一条警告的最短间隔。
const LOG_INTERVAL: Duration = Duration::from_secs(30);

/// 选择结果。
#[derive(Debug, PartialEq, Eq)]
pub enum Decision {
    /// 侦测到的外接硬盘（已按 marker 优先排序，取第一块）。
    Detected(PathBuf),
    /// 开发：`DEV_DRIVE_PATH`。
    DevEnv(PathBuf),
    /// 开发：`./dev_drive`。
    DevDefault,
    /// 一体机：继续等硬盘。
    Wait,
}

/// 纯决策：已侦测列表、是否一体机、`DEV_DRIVE_PATH` 值 → 下一步。
pub fn decide(detected: &[PathBuf], managed: bool, dev_env: Option<&str>) -> Decision {
    if let Some(first) = detected.first() {
        return Decision::Detected(first.clone());
    }
    if managed {
        return Decision::Wait;
    }
    match dev_env {
        Some(p) => Decision::DevEnv(PathBuf::from(p)),
        None => Decision::DevDefault,
    }
}

/// 距上次输出警告过了多久（`None` = 还没输出过）→ 本轮是否该输出。
pub fn log_due(since_last: Option<Duration>) -> bool {
    since_last.is_none_or(|d| d >= LOG_INTERVAL)
}

fn log_problems(problems: &[DriveProblem]) {
    for p in problems {
        tracing::error!(
            path = %p.path.display(),
            error = %p.error,
            "{}", crate::log_text!(DriveUnusable)
        );
    }
}

/// 等待期间的监听器：`/api` 下所有路径、所有方法回 `DRIVE_UNAVAILABLE`，其余交给内嵌 Web UI。
/// `Connection: close` 保证浏览器的长连接不会黏在这个临时监听器上，换成正式服务后能立刻连到新的。
async fn wait_responder(method: Method, uri: Uri) -> Response {
    let resp = if crate::ui::is_api_path(uri.path()) {
        AppError::DriveUnavailable.into_response()
    } else {
        crate::ui::fallback(method, uri).await
    };
    let mut resp = crate::ui::noindex(resp).await;
    resp.headers_mut()
        .insert(header::CONNECTION, HeaderValue::from_static("close"));
    resp
}

async fn start_wait_server(config: &Config) -> anyhow::Result<tokio::task::JoinHandle<()>> {
    let addr = format!("{}:{}", config.server_host, config.server_port);
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .with_context(|| format!("绑定 {addr} 失败"))?;
    let app = Router::new().fallback(wait_responder);
    Ok(tokio::spawn(async move {
        let _ = axum::serve(
            listener,
            app.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await;
    }))
}

/// 选出数据盘挂载点；一体机上会一直等到有硬盘为止。
pub async fn acquire_mount(config: &Config, managed: bool) -> anyhow::Result<PathBuf> {
    let dev_env = std::env::var("DEV_DRIVE_PATH").ok();
    let mut waiter: Option<tokio::task::JoinHandle<()>> = None;
    let mut last_log: Option<Instant> = None;

    loop {
        let scan = detector::scan(&config.volumes_watch_path, &config.drive_data_dir);
        let decision = decide(&scan.drives, managed, dev_env.as_deref());

        if decision == Decision::Wait {
            if waiter.is_none() {
                waiter = Some(start_wait_server(config).await?);
            }
            if log_due(last_log.map(|t| t.elapsed())) {
                log_problems(&scan.problems);
                tracing::warn!("{}", crate::log_text!(DriveWaiting));
                last_log = Some(Instant::now());
            }
            tokio::time::sleep(RESCAN_INTERVAL).await;
            continue;
        }

        // 要离开了：先让出端口，再交给正式服务。
        if let Some(w) = waiter.take() {
            w.abort();
            let _ = w.await;
        }
        log_problems(&scan.problems);
        return match decision {
            Decision::Detected(p) => Ok(p),
            Decision::DevEnv(p) => {
                std::fs::create_dir_all(&p).context("创建 DEV_DRIVE_PATH 失败")?;
                tracing::warn!(path = %p.display(), "{}", crate::log_text!(DriveFallbackEnv));
                Ok(p)
            }
            Decision::DevDefault => {
                let p = std::env::current_dir()?.join("dev_drive");
                std::fs::create_dir_all(&p).context("创建 dev_drive 兜底目录失败")?;
                tracing::warn!(path = %p.display(), "{}", crate::log_text!(DriveFallbackDev));
                Ok(p)
            }
            Decision::Wait => unreachable!("Wait 已在上面 continue"),
        };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(s: &str) -> PathBuf {
        PathBuf::from(s)
    }

    #[test]
    fn detected_drive_always_wins() {
        let d = [p("/media/a/x"), p("/media/a/y")];
        assert_eq!(
            decide(&d, true, Some("/tmp/dev")),
            Decision::Detected(p("/media/a/x"))
        );
        assert_eq!(decide(&d, false, None), Decision::Detected(p("/media/a/x")));
    }

    #[test]
    fn appliance_waits_and_never_falls_back() {
        assert_eq!(decide(&[], true, None), Decision::Wait);
        // 一体机上即便设了 DEV_DRIVE_PATH 也不回退。
        assert_eq!(decide(&[], true, Some("/tmp/dev")), Decision::Wait);
    }

    #[test]
    fn development_keeps_fallbacks() {
        assert_eq!(
            decide(&[], false, Some("/tmp/dev")),
            Decision::DevEnv(p("/tmp/dev"))
        );
        assert_eq!(decide(&[], false, None), Decision::DevDefault);
    }

    #[test]
    fn warning_is_throttled_to_thirty_seconds() {
        assert!(log_due(None));
        assert!(!log_due(Some(Duration::from_secs(5))));
        assert!(!log_due(Some(Duration::from_secs(29))));
        assert!(log_due(Some(Duration::from_secs(30))));
    }

    #[tokio::test]
    async fn wait_responder_answers_503_for_the_api_only() {
        for path in ["/api", "/api/v1/health", "/api/v1/nope?x=1"] {
            let resp = wait_responder(Method::GET, path.parse().unwrap()).await;
            assert_eq!(resp.status(), axum::http::StatusCode::SERVICE_UNAVAILABLE);
            assert_eq!(resp.headers()[header::CONNECTION], "close");
            let body = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
            let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
            assert_eq!(v["error"]["code"], "DRIVE_UNAVAILABLE", "{path}");
        }
        // 页面请求走 Web UI（未构建 UI 时是它的 404），不是 503。
        for path in ["/", "/files", "/apiary"] {
            let resp = wait_responder(Method::GET, path.parse().unwrap()).await;
            assert_ne!(resp.status(), axum::http::StatusCode::SERVICE_UNAVAILABLE);
            assert_eq!(resp.headers()[header::CONNECTION], "close");
            assert_eq!(resp.headers()["x-robots-tag"], "noindex, nofollow");
        }
    }
}

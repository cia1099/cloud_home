//! 账户审批的端到端测试（R-066，spec/admin_chat.md §8 第 1–6、10 条）：
//! 启动真实的 `cloud_home` 二进制（临时数据盘、一次性 JWT 密钥、空闲端口、临时日志目录），
//! 只通过 HTTP 驱动。聊天侧（FakeProvider）的验收见 `tests/chat_fake.rs`。

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

const ADMIN_PW: &str = "adm1n-secret-pw";
const JWT_SECRET: &str = "jwt-secret-for-approval-tests";
const PASSWORD: &str = "correct-horse-battery";
/// 公网地址：经 `X-Forwarded-For` 冒充远程调用者（服务端以 `TRUST_PROXY_HEADERS=true` 启动）。
const REMOTE: &str = "8.8.8.8";

struct Resp {
    status: u16,
    headers: Vec<(String, String)>,
    body: Value,
}

impl Resp {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.as_str())
    }

    /// 错误响应里的机器可读错误码。
    fn code(&self) -> &str {
        self.body["error"]["code"].as_str().unwrap_or("")
    }
}

struct Server {
    child: Child,
    port: u16,
    dir: PathBuf,
}

impl Server {
    fn start(env: &[(&str, &str)]) -> Self {
        let dir = std::env::temp_dir().join(format!("ch-approval-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let srv = Self::start_in(dir, env);
        // 注册模式只存数据库：全新的盒子默认 open，这些测试要的是 approval。
        srv.set_registration("approval");
        srv
    }

    /// 全新的盒子，不动注册模式（验证「新装默认 open」）。
    fn start_fresh() -> Self {
        let dir = std::env::temp_dir().join(format!("ch-approval-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        Self::start_in(dir, &[])
    }

    fn set_registration(&self, mode: &str) {
        let r = self.admin("PUT", "/admin/registration", Some(&json!({"mode": mode})));
        assert_eq!(r.status, 200, "{}", r.body);
    }

    /// 在已有目录上（重新）启动：数据库随目录保留。
    fn start_in(dir: PathBuf, env: &[(&str, &str)]) -> Self {
        for _ in 0..5 {
            if let Some(srv) = Self::try_start(&dir, env) {
                return srv;
            }
        }
        panic!(
            "服务连续 5 次启动失败（端口被占用？）：\n{}",
            Self::read_log(&dir)
        );
    }

    fn try_start(dir: &Path, env: &[(&str, &str)]) -> Option<Self> {
        let port = free_port();
        let log_start = std::fs::metadata(dir.join("stdout.log")).map_or(0, |m| m.len());
        let stdout = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("stdout.log"))
            .unwrap();
        let mut cmd = Command::new(env!("CARGO_BIN_EXE_cloud_home"));
        cmd.current_dir(dir) // 避免读到仓库里的 .env
            .env_clear()
            .env("PATH", std::env::var("PATH").unwrap_or_default())
            .env("SERVER_HOST", "127.0.0.1")
            .env("SERVER_PORT", port.to_string())
            .env("JWT_SECRET", JWT_SECRET)
            .env("ADMIN_PASSWORD", ADMIN_PW)
            .env("DEV_DRIVE_PATH", dir.join("drive"))
            .env("VOLUMES_WATCH_PATH", dir.join("no-volumes"))
            .env("LOG_DIR", dir.join("logs"))
            .env("UPDATE_ROOT", dir.join("update"))
            .env("TRUST_PROXY_HEADERS", "true")
            .env("REGISTER_RATE_PER_IP_PER_HOUR", "1000")
            .env("PENDING_MAX", "1000")
            .env("CHAT_PROVIDER", "none")
            .stdout(Stdio::from(stdout.try_clone().unwrap()))
            .stderr(Stdio::from(stdout));
        for (k, v) in env {
            cmd.env(k, v);
        }
        let child = cmd.spawn().unwrap();
        let mut srv = Self {
            child,
            port,
            dir: dir.to_path_buf(),
        };
        if srv.wait_ready(log_start) {
            return Some(srv);
        }
        let _ = srv.child.kill();
        let _ = srv.child.wait();
        srv.dir = PathBuf::new(); // 目录属于调用者，重试时继续使用
        None
    }

    /// 以服务自己写出的“backend started”日志为准（只看本次启动之后追加的部分）：
    /// 光是端口能连并不能证明是自己的进程，可能连上了别的服务。
    /// 子进程提前退出（如绑定失败）返回 false。
    fn wait_ready(&mut self, log_start: u64) -> bool {
        let deadline = Instant::now() + Duration::from_secs(30);
        while Instant::now() < deadline {
            let log = std::fs::read(self.dir.join("stdout.log")).unwrap_or_default();
            if String::from_utf8_lossy(&log[(log_start as usize).min(log.len())..])
                .contains("Cloud Home backend started")
            {
                return true;
            }
            if self.child.try_wait().unwrap().is_some() {
                return false;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        panic!("服务未在 30 秒内就绪：\n{}", self.log_text());
    }

    /// 停掉进程但保留目录，供重启或检查数据库。
    fn stop(mut self) -> PathBuf {
        let _ = self.child.kill();
        let _ = self.child.wait();
        std::mem::take(&mut self.dir)
    }

    fn call(
        &self,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
        body: Option<&Value>,
    ) -> Resp {
        let mut s = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
        let payload = body.map(Value::to_string).unwrap_or_default();
        let mut req =
            format!("{method} /api/v1{path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n");
        for (k, v) in headers {
            req.push_str(&format!("{k}: {v}\r\n"));
        }
        if body.is_some() {
            req.push_str("Content-Type: application/json\r\n");
        }
        req.push_str(&format!(
            "Content-Length: {}\r\n\r\n{payload}",
            payload.len()
        ));
        s.write_all(req.as_bytes()).unwrap();
        let mut raw = Vec::new();
        if let Err(e) = s.read_to_end(&mut raw) {
            panic!(
                "{method} {path}: {e}; got {} bytes\n{}",
                raw.len(),
                self.log_text()
            );
        }
        let text = String::from_utf8_lossy(&raw).into_owned();
        let (head, body) = text.split_once("\r\n\r\n").unwrap();
        let mut lines = head.lines();
        let status = lines
            .next()
            .unwrap()
            .split_whitespace()
            .nth(1)
            .unwrap()
            .parse()
            .unwrap();
        let headers = lines
            .filter_map(|l| l.split_once(':'))
            .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string()))
            .collect();
        Resp {
            status,
            headers,
            body: serde_json::from_str(body).unwrap_or(Value::Null),
        }
    }

    fn register(&self, name: &str, email: &str, from: Option<&str>) -> Resp {
        let xff: Vec<(&str, &str)> = from.map(|ip| ("X-Forwarded-For", ip)).into_iter().collect();
        self.call(
            "POST",
            "/auth/register",
            &xff,
            Some(&json!({"username": name, "password": PASSWORD, "email": email})),
        )
    }

    fn login(&self, email: &str, password: &str) -> Resp {
        self.call(
            "POST",
            "/auth/login",
            &[],
            Some(&json!({"identifier": email, "password": password})),
        )
    }

    fn admin(&self, method: &str, path: &str, body: Option<&Value>) -> Resp {
        self.call(method, path, &[("X-Admin-Password", ADMIN_PW)], body)
    }

    fn admin_post(&self, action: &str, email: &str) -> Resp {
        self.admin(
            "POST",
            &format!("/admin/users/{action}"),
            Some(&json!({"identifier": email})),
        )
    }

    /// 管理端列表里该邮箱对应账户的整行。
    fn user(&self, email: &str) -> Value {
        let list = self.admin("GET", "/admin/users", None);
        list.body["data"]["items"]
            .as_array()
            .unwrap()
            .iter()
            .find(|u| {
                u["identities"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|i| i["identifier"] == email)
            })
            .unwrap_or_else(|| panic!("找不到 {email}：{}", list.body))
            .clone()
    }

    fn me(&self, token: &str) -> Resp {
        self.call(
            "GET",
            "/auth/me",
            &[("Authorization", &format!("Bearer {token}"))],
            None,
        )
    }

    /// 连上这台服务正在用的 SQLite 文件，供测试直接改数据 / 造「不可能经 API 产生」的状态。
    async fn db(&self) -> sqlx::SqlitePool {
        sqlx::SqlitePool::connect(&format!("sqlite://{}", self.db_file().display()))
            .await
            .unwrap()
    }

    fn db_file(&self) -> PathBuf {
        db_file(&self.dir)
    }

    /// 标准输出与日志目录里的全部文本。
    fn log_text(&self) -> String {
        Self::read_log(&self.dir)
    }

    fn read_log(dir: &Path) -> String {
        let mut text = std::fs::read_to_string(dir.join("stdout.log")).unwrap_or_default();
        collect_files(&dir.join("logs"), &mut text);
        text
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        if !self.dir.as_os_str().is_empty() {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }
}

/// 取一个当前空闲的端口。释放到服务绑定之间有空窗，别的进程（或并行的测试）可能抢走，
/// 所以调用者必须用 `Server::wait_ready` 确认服务确实绑定成功，失败则换端口重试。
fn free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port()
}

fn db_file(dir: &Path) -> PathBuf {
    dir.join("drive/cloud_home_data/cloud_home.db")
}

fn collect_files(dir: &Path, out: &mut String) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            collect_files(&p, out);
        } else if let Ok(t) = std::fs::read_to_string(&p) {
            out.push_str(&t);
        }
    }
}

/// 用服务端的 JWT 密钥给任意用户 id 签一个**有效**令牌：模拟「令牌是合法的，但账户不该被放行」。
fn forged_token(user_id: &str) -> String {
    let now = chrono::Utc::now().timestamp();
    jsonwebtoken::encode(
        &jsonwebtoken::Header::new(jsonwebtoken::Algorithm::HS256),
        &json!({"sub": user_id, "iat": now, "exp": now + 3600}),
        &jsonwebtoken::EncodingKey::from_secret(JWT_SECRET.as_bytes()),
    )
    .unwrap()
}

/// 首个本机账户（引导批准），之后的申请都是 pending。
fn server_with_owner() -> Server {
    let srv = Server::start(&[]);
    assert_eq!(srv.register("Owner", "owner@home.test", None).status, 201);
    srv
}

// ---- 验收 1、2：引导规则 ----

#[test]
fn first_local_registration_is_approved_and_second_is_pending_without_token() {
    let srv = Server::start(&[]);

    let first = srv.register("Owner", "owner@home.test", None);
    assert_eq!(first.status, 201);
    assert!(first.body["data"]["token"].is_string());
    assert!(
        first
            .header("set-cookie")
            .is_some_and(|c| c.starts_with("auth_token="))
    );
    assert_eq!(srv.login("owner@home.test", PASSWORD).status, 200);
    assert_eq!(
        srv.user("owner@home.test")["approval_decided_by"],
        "bootstrap"
    );

    let second = srv.register("Guest", "guest@home.test", None);
    assert_eq!(second.status, 202);
    assert_eq!(second.body["data"]["status"], "pending_approval");
    assert!(
        second.header("set-cookie").is_none(),
        "pending 注册不得设 Cookie"
    );
    assert!(
        !second.body.to_string().contains("token"),
        "pending 注册不得返回令牌"
    );
}

#[test]
fn remote_first_registration_is_pending_and_does_not_bootstrap() {
    let srv = Server::start(&[]);

    let r = srv.register("Remote", "remote@far.test", Some(REMOTE));
    assert_eq!(r.status, 202);
    assert!(r.header("set-cookie").is_none());
    assert_eq!(srv.user("remote@far.test")["approval_status"], "pending");

    // 表非空后，本机来的下一个也不再享受引导。
    assert_eq!(srv.register("Local", "local@home.test", None).status, 202);
    assert_eq!(srv.user("local@home.test")["approval_status"], "pending");
}

#[test]
fn soft_deleted_rows_keep_the_table_non_empty_for_bootstrap() {
    let srv = Server::start(&[]);
    assert_eq!(srv.register("Owner", "owner@home.test", None).status, 201);
    assert_eq!(srv.admin_post("delete", "owner@home.test").status, 200);

    let again = srv.register("Intruder", "intruder@home.test", None);
    assert_eq!(again.status, 202, "只剩软删除行时也不是空表，不得再引导");
}

// ---- R-117：注册模式只存数据库 ----

fn mode_of(srv: &Server) -> String {
    let r = srv.admin("GET", "/admin/registration", None);
    assert_eq!(r.status, 200, "{}", r.body);
    r.body["data"]["mode"].as_str().unwrap().to_string()
}

#[test]
fn fresh_box_is_open_and_the_first_account_pins_approval() {
    let srv = Server::start_fresh();
    assert_eq!(mode_of(&srv), "open");

    // 首个账户（甚至来自公网）在空盒子上直接启用并拿到令牌，且同一事务把模式固化为 approval。
    let first = srv.register("Owner", "owner@home.test", Some(REMOTE));
    assert_eq!(first.status, 201);
    assert!(first.body["data"]["token"].is_string());
    assert_eq!(srv.user("owner@home.test")["approval_decided_by"], "open");
    assert_eq!(mode_of(&srv), "approval");

    let second = srv.register("Guest", "guest@home.test", None);
    assert_eq!(second.status, 202);
    assert!(!second.body.to_string().contains("token"));
}

#[test]
fn box_with_accounts_and_no_stored_mode_is_approval_after_an_update() {
    let srv = Server::start_fresh();
    assert_eq!(srv.register("Owner", "owner@home.test", None).status, 201);
    // 造出「升级前的旧盒子」：账户在、库里没有注册模式。
    let dir = srv.stop();
    let rt = tokio::runtime::Runtime::new().unwrap();
    rt.block_on(async {
        let db = sqlx::SqlitePool::connect(&format!("sqlite://{}", db_file(&dir).display()))
            .await
            .unwrap();
        sqlx::query("DELETE FROM app_settings")
            .execute(&db)
            .await
            .unwrap();
        db.close().await;
    });
    let srv = Server::start_in(dir, &[]);
    assert_eq!(mode_of(&srv), "approval", "已有账户的盒子不能被意外放开");
    let r = srv.register("Late", "late@home.test", None);
    assert_eq!(r.status, 202);
}

#[test]
fn registration_endpoint_needs_the_admin_guard_and_audits_each_change() {
    let srv = server_with_owner();
    let put = |headers: &[(&str, &str)], mode: &str| {
        srv.call(
            "PUT",
            "/admin/registration",
            headers,
            Some(&json!({"mode": mode})),
        )
    };
    assert_eq!(put(&[], "closed").status, 401);
    assert_eq!(put(&[("X-Admin-Password", "wrong")], "closed").status, 401);
    let remote = put(
        &[("X-Admin-Password", ADMIN_PW), ("X-Forwarded-For", REMOTE)],
        "closed",
    );
    assert_eq!(remote.status, 403);
    assert_eq!(mode_of(&srv), "approval", "被拒绝的请求不得改模式");
    assert_eq!(
        srv.admin("PUT", "/admin/registration", Some(&json!({"mode": "x"})))
            .status,
        422
    );

    assert_eq!(
        srv.admin("PUT", "/admin/registration", Some(&json!({"mode": "open"})))
            .status,
        200
    );
    assert_eq!(mode_of(&srv), "open");
    assert_eq!(srv.register("Guest", "guest@home.test", None).status, 201);
    assert_eq!(
        srv.admin(
            "PUT",
            "/admin/registration",
            Some(&json!({"mode": "closed"}))
        )
        .status,
        200
    );
    assert_eq!(srv.register("Late", "late@home.test", None).status, 403);

    std::thread::sleep(Duration::from_millis(300));
    let changes: Vec<Value> = srv
        .log_text()
        .lines()
        .filter(|l| l.contains("\"event\":\"admin.registration_mode\""))
        .map(|l| serde_json::from_str(l).unwrap())
        .collect();
    let pairs: Vec<(String, String)> = changes
        .iter()
        .map(|c| {
            let f = c;
            (
                f["old"].as_str().unwrap().to_string(),
                f["new"].as_str().unwrap().to_string(),
            )
        })
        .collect();
    // approval（测试设定）→ open → closed；被拒绝的请求不产生审计。
    assert!(
        pairs.contains(&("approval".into(), "open".into())),
        "{pairs:?}"
    );
    assert!(
        pairs.contains(&("open".into(), "closed".into())),
        "{pairs:?}"
    );
}

// ---- 验收 3：pending / rejected 拿不到也用不了令牌 ----

#[test]
fn pending_and_rejected_can_neither_obtain_nor_use_a_token() {
    let srv = server_with_owner();
    srv.register("Guest", "guest@home.test", None);
    let id = srv.user("guest@home.test")["id"]
        .as_str()
        .unwrap()
        .to_string();

    // 密码对 → 403 ACCOUNT_PENDING，且没有令牌 / Cookie；密码错 → 401，不泄露状态。
    let pending = srv.login("guest@home.test", PASSWORD);
    assert_eq!((pending.status, pending.code()), (403, "ACCOUNT_PENDING"));
    assert!(pending.header("set-cookie").is_none());
    assert!(!pending.body.to_string().contains("token"));
    assert_eq!(srv.login("guest@home.test", "wrong-password").status, 401);

    // 令牌本身合法（签名与有效期都对），账户仍然被拒：每次请求都要查库。
    let token = forged_token(&id);
    assert_eq!(srv.me(&token).status, 401);
    let cookie = format!("auth_token={token}");
    assert_eq!(
        srv.call("GET", "/files", &[("Cookie", &cookie)], None)
            .status,
        401
    );

    assert_eq!(srv.admin_post("reject", "guest@home.test").status, 200);
    let rejected = srv.login("guest@home.test", PASSWORD);
    assert_eq!(
        (rejected.status, rejected.code()),
        (403, "ACCOUNT_REJECTED")
    );
    assert!(rejected.header("set-cookie").is_none());
    assert_eq!(srv.login("guest@home.test", "wrong-password").status, 401);
    assert_eq!(srv.me(&token).status, 401);
}

#[test]
fn a_token_stops_working_at_the_next_request_after_the_account_is_deactivated() {
    let srv = server_with_owner();
    let owner = srv.login("owner@home.test", PASSWORD);
    let token = owner.body["data"]["token"].as_str().unwrap().to_string();
    assert_eq!(srv.me(&token).status, 200);

    assert_eq!(srv.admin_post("delete", "owner@home.test").status, 200);
    assert_eq!(srv.me(&token).status, 401);
    assert_eq!(srv.login("owner@home.test", PASSWORD).status, 401);
}

// ---- 验收 4：批准 ----

#[test]
fn approve_is_idempotent_and_reject_then_approve_is_allowed_and_audited() {
    let srv = server_with_owner();
    srv.register("Guest", "guest@home.test", None);

    // 管理端点受保护：无口令 401，远程调用 403。
    let body = json!({"identifier": "guest@home.test"});
    assert_eq!(
        srv.call("POST", "/admin/users/approve", &[], Some(&body))
            .status,
        401
    );
    let remote = srv.call(
        "POST",
        "/admin/users/approve",
        &[("X-Admin-Password", ADMIN_PW), ("X-Forwarded-For", REMOTE)],
        Some(&body),
    );
    assert_eq!(remote.status, 403);
    assert_eq!(srv.user("guest@home.test")["approval_status"], "pending");

    assert_eq!(srv.admin_post("reject", "guest@home.test").status, 200);
    assert_eq!(
        srv.admin_post("reject", "guest@home.test").status,
        200,
        "拒绝幂等"
    );
    assert_eq!(
        srv.admin_post("approve", "guest@home.test").status,
        200,
        "允许改判"
    );
    assert_eq!(
        srv.admin_post("approve", "guest@home.test").status,
        200,
        "批准幂等"
    );
    assert_eq!(
        srv.admin_post("reject", "guest@home.test").status,
        409,
        "已批准不能再拒绝"
    );

    let ok = srv.login("guest@home.test", PASSWORD);
    assert_eq!(ok.status, 200);
    let token = ok.body["data"]["token"].as_str().unwrap();
    assert_eq!(srv.me(token).status, 200);
    let row = srv.user("guest@home.test");
    assert_eq!(
        (
            row["approval_status"].as_str(),
            row["approval_decided_by"].as_str(),
            row["is_active"].as_bool()
        ),
        (Some("approved"), Some("admin-endpoint"), Some(true))
    );

    // 审计：每次真正的决定恰好一条，重复调用不再产生。
    std::thread::sleep(Duration::from_millis(300));
    let log = srv.log_text();
    // 文件日志是 JSON，一行一个事件；控制台是 pretty 格式，不会重复命中。
    let count = |ev: &str| {
        log.lines()
            .filter(|l| {
                l.contains(&format!("\"event\":\"{ev}\""))
                    && l.contains("\"target_username\":\"Guest\"")
            })
            .count()
    };
    assert_eq!((count("user.reject"), count("user.approve")), (1, 1));
}

// ---- 验收 5：还原不会放行未通过审批的账户 ----

#[tokio::test]
async fn restore_never_reactivates_a_pending_or_rejected_account() {
    let srv = server_with_owner();
    srv.register("Pending", "pending@home.test", None);
    srv.register("Rejected", "rejected@home.test", None);
    srv.admin_post("reject", "rejected@home.test");
    let db = srv.db().await;

    for email in ["pending@home.test", "rejected@home.test"] {
        let id = srv.user(email)["id"].as_str().unwrap().to_string();
        // 账户没被软删除时，还原是 409，状态不变；本来就停用的账户也不能被「删除」。
        assert_eq!(srv.admin_post("restore", email).status, 409);
        assert_eq!(srv.admin_post("delete", email).status, 409);

        // 即便行上被打了软删除标记（其他路径 / 手工改库），还原也只撤销删除、绝不放行。
        sqlx::query("UPDATE users SET deleted_at = ? WHERE id = ?")
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(&id)
            .execute(&db)
            .await
            .unwrap();
        assert_eq!(srv.admin_post("restore", email).status, 409, "{email}");
        let row = srv.user(email);
        assert_eq!(row["is_active"], false, "{email}");
        assert_ne!(row["approval_status"], "approved", "{email}");
        assert!(row["deleted_at"].is_string(), "{email}");
        assert_eq!(srv.me(&forged_token(&id)).status, 401);
        assert_ne!(srv.login(email, PASSWORD).status, 200);
    }

    // 对照：已批准账户删除后还原是可以的。
    srv.register("Fine", "fine@home.test", None);
    srv.admin_post("approve", "fine@home.test");
    assert_eq!(srv.admin_post("delete", "fine@home.test").status, 200);
    assert_eq!(srv.login("fine@home.test", PASSWORD).status, 401);
    assert_eq!(srv.admin_post("restore", "fine@home.test").status, 200);
    assert_eq!(srv.login("fine@home.test", PASSWORD).status, 200);
    db.close().await;
}

// ---- 验收 6：注册模式、限流、重新申请、过期 ----

#[test]
fn closed_mode_refuses_every_registration() {
    let srv = Server::start(&[]);
    srv.set_registration("closed");
    let r = srv.register("Owner", "owner@home.test", None);
    assert_eq!((r.status, r.code()), (403, "REGISTRATION_CLOSED"));
    assert_eq!(
        srv.admin("GET", "/admin/users", None).body["data"]["items"],
        json!([])
    );
}

#[test]
fn pending_max_and_the_per_ip_rate_limit_return_429() {
    let srv = Server::start(&[
        ("PENDING_MAX", "2"),
        ("REGISTER_RATE_PER_IP_PER_HOUR", "1000"),
    ]);
    assert_eq!(srv.register("Owner", "owner@home.test", None).status, 201);
    assert_eq!(srv.register("Alice", "a@home.test", None).status, 202);
    assert_eq!(srv.register("Bobby", "b@home.test", None).status, 202);
    let full = srv.register("Carol", "c@home.test", None);
    assert_eq!((full.status, full.code()), (429, "REGISTRATION_BUSY"));
    // 批准一个，队列腾出位置。
    srv.admin_post("approve", "a@home.test");
    assert_eq!(srv.register("Carol", "c@home.test", None).status, 202);

    let limited = Server::start(&[("REGISTER_RATE_PER_IP_PER_HOUR", "2")]);
    assert_eq!(
        limited
            .register("Olive", "o@home.test", Some("1.1.1.1"))
            .status,
        202
    );
    assert_eq!(
        limited
            .register("Peter", "p@home.test", Some("1.1.1.1"))
            .status,
        202
    );
    let over = limited.register("Quinn", "q@home.test", Some("1.1.1.1"));
    assert_eq!((over.status, over.code()), (429, "REGISTRATION_BUSY"));
    // 限流按来源 IP：另一个来源不受影响。
    assert_eq!(
        limited
            .register("Ruth!", "r@home.test", Some("2.2.2.2"))
            .status,
        202
    );
}

#[test]
fn rejected_applicant_registers_again_at_once_and_gets_no_token() {
    let srv = server_with_owner();
    srv.register("Guest", "guest@home.test", None);
    srv.admin_post("reject", "guest@home.test");
    assert_eq!(
        srv.login("guest@home.test", PASSWORD).code(),
        "ACCOUNT_REJECTED"
    );

    let again = srv.register("Guest", "guest@home.test", None);
    assert_eq!(again.status, 202);
    assert!(again.header("set-cookie").is_none());
    assert!(!again.body.to_string().contains("token"));
    assert_eq!(srv.user("guest@home.test")["approval_status"], "pending");
    assert_eq!(
        srv.login("guest@home.test", PASSWORD).code(),
        "ACCOUNT_PENDING"
    );
}

#[tokio::test]
async fn expiry_task_rejects_stale_pending_accounts_and_leaves_fresh_ones() {
    let srv = server_with_owner();
    srv.register("Old", "old@home.test", None);
    srv.register("New", "new@home.test", None);
    let dir = srv.stop();

    // 把 Old 的申请时间改到 30 天前，然后带着 PENDING_EXPIRE_DAYS=14 重启：过期任务启动即跑一轮。
    let db = sqlx::SqlitePool::connect(&format!("sqlite://{}", db_file(&dir).display()))
        .await
        .unwrap();
    let old = (chrono::Utc::now() - chrono::Duration::days(30)).to_rfc3339();
    sqlx::query(
        "UPDATE users SET created_at = ? WHERE id IN (SELECT user_id FROM user_identities WHERE identifier = 'old@home.test')",
    )
    .bind(&old)
    .execute(&db)
    .await
    .unwrap();
    db.close().await;

    let srv = Server::start_in(dir, &[("PENDING_EXPIRE_DAYS", "14")]);
    let deadline = Instant::now() + Duration::from_secs(10);
    while srv.user("old@home.test")["approval_status"] != "rejected" && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(100));
    }
    let old = srv.user("old@home.test");
    assert_eq!(old["approval_status"], "rejected");
    assert_eq!(old["approval_decided_by"], "expiry");
    assert_eq!(srv.user("new@home.test")["approval_status"], "pending");
    assert_eq!(
        srv.login("old@home.test", PASSWORD).code(),
        "ACCOUNT_REJECTED"
    );
}

// ---- 验收 10：日志里没有密钥，也没有未打码的标识 ----

#[test]
fn logs_hold_no_secret_and_no_unmasked_identifier() {
    let srv = server_with_owner();
    srv.register("Guest", "guest.private@home.test", Some(REMOTE));
    let owner = srv.login("owner@home.test", PASSWORD);
    let token = owner.body["data"]["token"].as_str().unwrap().to_string();
    srv.login("guest.private@home.test", PASSWORD); // 403 pending
    srv.login("nobody.here@home.test", "wrong-password-1"); // 401 未知账户
    srv.login("owner@home.test", "wrong-password-2"); // 401 密码错
    srv.admin_post("approve", "guest.private@home.test");
    srv.call(
        "GET",
        "/admin/users",
        &[("X-Admin-Password", "bad-admin-guess")],
        None,
    );
    srv.me(&token);
    std::thread::sleep(Duration::from_millis(500));

    let log = srv.log_text();
    assert!(log.contains("user.approve"), "审计行应当存在：{log}");
    for secret in [
        PASSWORD,
        "wrong-password-1",
        "wrong-password-2",
        ADMIN_PW,
        "bad-admin-guess",
        JWT_SECRET,
        token.as_str(),
    ] {
        assert!(!log.contains(secret), "日志含有机密 {secret:?}");
    }
    for ident in [
        "guest.private@home.test",
        "nobody.here@home.test",
        "owner@home.test",
    ] {
        assert!(!log.contains(ident), "日志含有未打码标识 {ident:?}");
    }
}

// ---- R-110：反向代理在前时的首次运行 ----
// 测试客户端从 127.0.0.1 连进来，扮演「本机上的 nginx」；公网用户的地址由它写进 X-Forwarded-For。

/// 复现车主的卡住场景：经代理从公网注册 → pending，而批准动作也来自公网 → 被拒，
/// 只有直接在本机（或内网 / SSH 隧道）调用才能批准。
#[test]
fn behind_trusted_proxy_a_public_first_user_stays_pending_and_cannot_be_approved_remotely() {
    let srv = Server::start(&[]); // TRUST_PROXY_HEADERS=true
    let r = srv.register("Owner", "owner@far.test", Some(REMOTE));
    assert_eq!(r.status, 202, "公网来源的首个账户不引导批准");
    assert_eq!(srv.user("owner@far.test")["approval_status"], "pending");

    let remote_admin = srv.call(
        "POST",
        "/admin/users/approve",
        &[("X-Admin-Password", ADMIN_PW), ("X-Forwarded-For", REMOTE)],
        Some(&json!({"identifier": "owner@far.test"})),
    );
    assert_eq!(remote_admin.status, 403, "管理端点只认本机 / 内网来源");
    assert_eq!(srv.user("owner@far.test")["approval_status"], "pending");

    // 从本机（不经代理 / SSH 隧道到 127.0.0.1）批准才行。
    assert_eq!(srv.admin_post("approve", "owner@far.test").status, 200);
    assert_eq!(srv.user("owner@far.test")["approval_status"], "approved");
}

/// 未开 TRUST_PROXY_HEADERS：对端永远是代理的回环地址，公网首个用户被当成「本机」自动批准，
/// 公网请求也能通过管理端点的来源检查（只剩口令一道关）。这就是必须开启该开关的原因。
#[test]
fn behind_untrusted_proxy_every_public_caller_looks_local() {
    let srv = Server::start(&[("TRUST_PROXY_HEADERS", "false")]);
    let r = srv.register("Owner", "owner@far.test", Some(REMOTE));
    assert_eq!(r.status, 201, "对端是回环地址，公网首个用户被引导批准");

    let remote_admin = srv.call(
        "GET",
        "/admin/users",
        &[("X-Admin-Password", ADMIN_PW), ("X-Forwarded-For", REMOTE)],
        None,
    );
    assert_eq!(remote_admin.status, 200, "来源检查被代理的回环地址架空");
}

/// 客户端自带 `X-Forwarded-For: 127.0.0.1`，nginx 在后面追加真实地址：只认最后一跳，
/// 伪造的前缀既不能引导批准，也不能通过管理端点的来源检查。
#[test]
fn forged_leading_forwarded_for_entry_does_not_pass_the_local_check() {
    let srv = Server::start(&[]);
    let forged = format!("127.0.0.1, {REMOTE}");
    let r = srv.register("Intruder", "intruder@far.test", Some(&forged));
    assert_eq!(r.status, 202);

    let admin = srv.call(
        "GET",
        "/admin/users",
        &[("X-Admin-Password", ADMIN_PW), ("X-Forwarded-For", &forged)],
        None,
    );
    assert_eq!(admin.status, 403);
}

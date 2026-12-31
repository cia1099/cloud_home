//! 后端 HTTP 集成测试（R-030）：启动真实的 `cloud_home` 二进制（临时数据盘、一次性 JWT 密钥、
//! 空闲端口、临时日志目录），只通过 HTTP 驱动。
//!
//! 第一优先级是账户隔离：账户 A 永远不能列出、读取、下载、缩略图、改名、移动、删除、分享、
//! 搜索、还原账户 B 的文件 / 资料夹 / 回收站 / 分享，哪怕拿到了对方的 id。
//! 站内定向分享的收件人访问与审批流程另见 `share_recipients_http.rs`、`approval_http.rs`。

use std::io::{BufRead, BufReader, Cursor, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

const ADMIN_PW: &str = "adm1n-secret-pw";
const PASSWORD: &str = "correct-horse-battery";
const BOUNDARY: &str = "XBOUNDARYX";
/// 公网地址：经 `X-Forwarded-For` 冒充远程调用者。
const REMOTE: &str = "8.8.8.8";

struct Resp {
    status: u16,
    headers: Vec<(String, String)>,
    raw: Vec<u8>,
    body: Value,
}

impl Resp {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.as_str())
    }

    /// 响应里所有 Set-Cookie 行。
    fn set_cookies(&self) -> Vec<&str> {
        self.headers
            .iter()
            .filter(|(k, _)| k == "set-cookie")
            .map(|(_, v)| v.as_str())
            .collect()
    }

    fn data(&self) -> &Value {
        &self.body["data"]
    }

    fn code(&self) -> &str {
        self.body["error"]["code"].as_str().unwrap_or("")
    }

    fn items(&self) -> &Vec<Value> {
        self.body["data"]["items"]
            .as_array()
            .unwrap_or_else(|| panic!("无 items：{}", self.body))
    }

    fn names(&self) -> Vec<&str> {
        self.items()
            .iter()
            .map(|i| i["name"].as_str().unwrap())
            .collect()
    }
}

/// 一个已登录的测试账户。
struct Acct {
    id: String,
    token: String,
    email: String,
}

struct Server {
    child: Child,
    port: u16,
    dir: PathBuf,
}

impl Server {
    fn start() -> Self {
        Self::start_with(&[])
    }

    fn start_with(env: &[(&str, &str)]) -> Self {
        let dir = std::env::temp_dir().join(format!("ch-api-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let srv = Self::start_in(dir, env);
        // 注册模式只存数据库：全新的盒子只有首个账户是 open，这里统一设成 open（走和所有者一样的管理端点）。
        if !env.iter().any(|(k, _)| *k == "ADMIN_PASSWORD") {
            srv.set_registration("open");
        }
        srv
    }

    fn set_registration(&self, mode: &str) {
        let r = self.call_h(
            None,
            "PUT",
            "/admin/registration",
            Some(&json!({"mode": mode})),
            &[("X-Admin-Password", ADMIN_PW)],
        );
        assert_eq!(r.status, 200, "{}", r.body);
    }

    /// 在已有目录上（重新）启动：数据库与文件随目录保留。
    /// 空闲端口是「先探测、后绑定」选出来的，并行的测试进程可能抢先占用；
    /// 服务没能在自己的端口上起来（进程退出）就换一个端口重试，绝不把请求发给别人的服务。
    fn start_in(dir: PathBuf, env: &[(&str, &str)]) -> Self {
        for _ in 0..5 {
            if let Some(srv) = Self::try_start(&dir, env) {
                return srv;
            }
        }
        panic!(
            "连续 5 次都没能启动服务：\n{}",
            std::fs::read_to_string(dir.join("stdout.log")).unwrap_or_default()
        );
    }

    fn try_start(dir: &Path, env: &[(&str, &str)]) -> Option<Self> {
        let port = TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        let child = Self::spawn(dir, port, env);
        let mut srv = Self {
            child,
            port,
            dir: dir.to_path_buf(),
        };
        let deadline = Instant::now() + Duration::from_secs(30);
        // 就绪 = 这个子进程自己打印了 “backend started”且监听着我们选的端口（而不是别人的服务）。
        let started = format!(":{port}");
        loop {
            if srv.child.try_wait().unwrap().is_some() {
                srv.dir = PathBuf::new(); // 保留目录，供下一次尝试
                return None;
            }
            let log = std::fs::read_to_string(dir.join("stdout.log")).unwrap_or_default();
            if log
                .lines()
                .any(|l| l.contains("backend started") && l.contains(&started))
            {
                return Some(srv);
            }
            assert!(
                Instant::now() < deadline,
                "服务未在 30 秒内就绪：\n{}",
                srv.log_text()
            );
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    /// 启动二进制子进程（输出追加到 `dir/stdout.log`），不等它就绪。
    fn spawn(dir: &Path, port: u16, env: &[(&str, &str)]) -> Child {
        let out = std::fs::OpenOptions::new()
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
            .env("JWT_SECRET", "jwt-secret-for-api-tests")
            .env("ADMIN_PASSWORD", ADMIN_PW)
            .env("DEV_DRIVE_PATH", dir.join("drive"))
            .env("VOLUMES_WATCH_PATH", dir.join("no-volumes"))
            .env("LOG_DIR", dir.join("logs"))
            .env("UPDATE_ROOT", dir.join("update"))
            .env("TRUST_PROXY_HEADERS", "true")
            .stdout(Stdio::from(out.try_clone().unwrap()))
            .stderr(Stdio::from(out));
        for (k, v) in env {
            cmd.env(k, v);
        }
        cmd.spawn().unwrap()
    }

    /// 停掉进程但保留目录，供重启。
    fn stop(mut self) -> PathBuf {
        let _ = self.child.kill();
        let _ = self.child.wait();
        std::mem::take(&mut self.dir)
    }

    fn connect(&self) -> TcpStream {
        let s = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(30))).unwrap();
        s
    }

    fn send(&self, method: &str, path: &str, headers: &[(String, String)], body: &[u8]) -> Resp {
        self.send_at(method, &format!("/api/v1{path}"), headers, body)
    }

    /// 同 [`Server::send`]，但路径从根开始（页面与静态资源不在 `/api/v1` 下）。
    fn send_at(&self, method: &str, path: &str, headers: &[(String, String)], body: &[u8]) -> Resp {
        let mut s = self.connect();
        let mut req =
            format!("{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n");
        for (k, v) in headers {
            req.push_str(&format!("{k}: {v}\r\n"));
        }
        req.push_str(&format!("Content-Length: {}\r\n\r\n", body.len()));
        s.write_all(req.as_bytes()).unwrap();
        s.write_all(body).unwrap();
        let mut raw = Vec::new();
        s.read_to_end(&mut raw)
            .unwrap_or_else(|e| panic!("{method} {path}: {e}"));
        parse_response(&raw)
    }

    fn call_h(
        &self,
        who: Option<&Acct>,
        method: &str,
        path: &str,
        body: Option<&Value>,
        extra: &[(&str, &str)],
    ) -> Resp {
        let mut h: Vec<(String, String)> = extra
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        if let Some(a) = who {
            h.push(("Authorization".into(), format!("Bearer {}", a.token)));
        }
        if body.is_some() {
            h.push(("Content-Type".into(), "application/json".into()));
        }
        let payload = body.map(Value::to_string).unwrap_or_default();
        self.send(method, path, &h, payload.as_bytes())
    }

    fn call(&self, who: Option<&Acct>, method: &str, path: &str, body: Option<&Value>) -> Resp {
        self.call_h(who, method, path, body, &[])
    }

    fn get(&self, who: &Acct, path: &str) -> Resp {
        self.call(Some(who), "GET", path, None)
    }

    fn admin(&self, path: &str, body: &Value) -> Resp {
        self.call_h(
            None,
            "POST",
            path,
            Some(body),
            &[("X-Admin-Password", ADMIN_PW)],
        )
    }

    /// 注册（open 模式，201 + 令牌）。
    fn signup(&self, name: &str) -> Acct {
        let email = format!("{name}@home.test");
        let r = self.call(
            None,
            "POST",
            "/auth/register",
            Some(&json!({"username": name, "password": PASSWORD, "email": email})),
        );
        assert_eq!(r.status, 201, "register {name}: {}", r.body);
        Acct {
            id: r.data()["user"]["id"].as_str().unwrap().to_string(),
            token: r.data()["token"].as_str().unwrap().to_string(),
            email,
        }
    }

    fn upload_raw(&self, who: &Acct, parent: Option<&str>, name: &str, content: &[u8]) -> Resp {
        self.upload_with(who, parent, name, content, &[], &[])
    }

    /// 上传并带上可选文本字段：`before` 放在文件部分之前，`after` 放在之后。
    fn upload_with(
        &self,
        who: &Acct,
        parent: Option<&str>,
        name: &str,
        content: &[u8],
        before: &[(&str, &str)],
        after: &[(&str, &str)],
    ) -> Resp {
        let field = |(n, v): &(&str, &str)| {
            format!("--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"{n}\"\r\n\r\n{v}\r\n")
        };
        let mut body = Vec::new();
        if let Some(p) = parent {
            body.extend(field(&("parent_id", p)).into_bytes());
        }
        for f in before {
            body.extend(field(f).into_bytes());
        }
        body.extend(
            format!(
                "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\nContent-Type: application/octet-stream\r\n\r\n"
            )
            .as_bytes(),
        );
        body.extend(content);
        body.extend(b"\r\n");
        for f in after {
            body.extend(field(f).into_bytes());
        }
        body.extend(format!("--{BOUNDARY}--\r\n").as_bytes());
        self.send(
            "POST",
            "/files/upload",
            &[
                ("Authorization".into(), format!("Bearer {}", who.token)),
                (
                    "Content-Type".into(),
                    format!("multipart/form-data; boundary={BOUNDARY}"),
                ),
            ],
            &body,
        )
    }

    /// 上传并返回文件 id。
    fn upload(&self, who: &Acct, parent: Option<&str>, name: &str, content: &[u8]) -> String {
        let r = self.upload_raw(who, parent, name, content);
        assert_eq!(r.status, 201, "upload {name}: {}", r.body);
        r.data()["id"].as_str().unwrap().to_string()
    }

    fn folder(&self, who: &Acct, parent: Option<&str>, name: &str) -> String {
        let r = self.call(
            Some(who),
            "POST",
            "/folders",
            Some(&json!({"name": name, "parent_id": parent})),
        );
        assert_eq!(r.status, 201, "folder {name}: {}", r.body);
        r.data()["id"].as_str().unwrap().to_string()
    }

    fn delete_file(&self, who: &Acct, id: &str) {
        let r = self.call(Some(who), "DELETE", &format!("/files/{id}"), None);
        assert_eq!(r.status, 200, "delete: {}", r.body);
    }

    /// 回收站记录 id（按文件 id 查）。
    fn trash_id(&self, who: &Acct, file_id: &str) -> String {
        let r = self.get(who, "/trash");
        r.items()
            .iter()
            .find(|i| i["file_id"] == file_id)
            .unwrap_or_else(|| panic!("回收站里没有 {file_id}：{}", r.body))["id"]
            .as_str()
            .unwrap()
            .to_string()
    }

    fn share(&self, who: &Acct, file_id: &str, extra: Value) -> Value {
        let mut body = json!({"file_id": file_id});
        body.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        let r = self.call(Some(who), "POST", "/shares", Some(&body));
        assert_eq!(r.status, 201, "share: {}", r.body);
        r.data().clone()
    }

    fn usage(&self, who: &Acct) -> Value {
        self.get(who, "/usage").data().clone()
    }

    fn list(&self, who: &Acct, parent: Option<&str>) -> Resp {
        let path = parent.map_or("/files".to_string(), |p| format!("/files?parent_id={p}"));
        self.get(who, &path)
    }

    /// 服务端日志里该邮箱最近一次签发的验证码（开发期投递写在 `otp.issued` 审计行里）。
    fn otp_code(&self, email: &str) -> String {
        let masked = format!("{}***@{}", &email[..2], email.split_once('@').unwrap().1);
        let text = self.log_text();
        let line = text
            .lines()
            .rfind(|l| l.contains("otp.issued") && l.contains(&masked))
            .unwrap_or_else(|| panic!("日志里没有 {masked} 的验证码"));
        let v: Value = serde_json::from_str(line).unwrap();
        let fields = v.get("fields").unwrap_or(&v);
        fields["code"].as_str().unwrap().to_string()
    }

    /// 磁盘上全部用户文件（不含缩略图缓存）。
    fn disk_files(&self) -> Vec<PathBuf> {
        let mut out = Vec::new();
        walk(&self.dir.join("drive/cloud_home_data/users"), &mut out);
        out.retain(|p| !p.components().any(|c| c.as_os_str() == ".thumbnails"));
        out
    }

    async fn db(&self) -> sqlx::SqlitePool {
        sqlx::SqlitePool::connect(&format!(
            "sqlite://{}",
            self.dir
                .join("drive/cloud_home_data/cloud_home.db")
                .display()
        ))
        .await
        .unwrap()
    }

    /// 直接改库：造「不可能在测试时间内经 API 产生」的状态（如已过期的回收站条目）。
    fn expire_trash(&self, trash_id: &str) {
        tokio::runtime::Runtime::new().unwrap().block_on(async {
            let pool = self.db().await;
            sqlx::query("UPDATE trash SET expires_at = '2000-01-01T00:00:00+00:00' WHERE id = ?")
                .bind(trash_id)
                .execute(&pool)
                .await
                .unwrap();
        });
    }

    /// 直接改库：清掉照片元数据，模拟照片流上线前上传的旧行。
    fn clear_photo_meta(&self) {
        tokio::runtime::Runtime::new().unwrap().block_on(async {
            let pool = self.db().await;
            sqlx::query("UPDATE files SET width = NULL, height = NULL, photo_at = NULL, photo_source = NULL")
                .execute(&pool)
                .await
                .unwrap();
        });
    }

    fn log_text(&self) -> String {
        let mut text = std::fs::read_to_string(self.dir.join("stdout.log")).unwrap_or_default();
        let mut files = Vec::new();
        walk(&self.dir.join("logs"), &mut files);
        for f in files {
            text.push_str(&std::fs::read_to_string(f).unwrap_or_default());
        }
        text
    }

    /// 以 Bearer 令牌订阅 SSE。
    fn events(&self, who: &Acct) -> Sse {
        let mut s = self.connect();
        let req = format!(
            "GET /api/v1/events/stream HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {}\r\nAccept: text/event-stream\r\n\r\n",
            who.token
        );
        s.write_all(req.as_bytes()).unwrap();
        let mut reader = BufReader::new(s);
        let mut status = String::new();
        reader.read_line(&mut status).unwrap();
        assert!(status.contains("200"), "SSE 状态：{status}");
        loop {
            let mut l = String::new();
            reader.read_line(&mut l).unwrap();
            if l == "\r\n" {
                break;
            }
        }
        Sse {
            reader,
            line: String::new(),
            event: None,
            data: String::new(),
        }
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

fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            walk(&p, out);
        } else {
            out.push(p);
        }
    }
}

fn parse_response(raw: &[u8]) -> Resp {
    let split = raw
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .expect("响应没有头部结束符");
    let head = String::from_utf8_lossy(&raw[..split]).into_owned();
    let mut body = raw[split + 4..].to_vec();
    let mut lines = head.lines();
    let status = lines
        .next()
        .unwrap()
        .split_whitespace()
        .nth(1)
        .unwrap()
        .parse()
        .unwrap();
    let headers: Vec<(String, String)> = lines
        .filter_map(|l| l.split_once(':'))
        .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string()))
        .collect();
    if !body.is_empty()
        && headers
            .iter()
            .any(|(k, v)| k == "transfer-encoding" && v == "chunked")
    {
        body = dechunk(&body);
    }
    Resp {
        status,
        headers,
        body: serde_json::from_slice(&body).unwrap_or(Value::Null),
        raw: body,
    }
}

fn dechunk(mut rest: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    loop {
        let eol = rest
            .windows(2)
            .position(|w| w == b"\r\n")
            .expect("chunk 头不完整");
        let size =
            usize::from_str_radix(std::str::from_utf8(&rest[..eol]).unwrap().trim(), 16).unwrap();
        if size == 0 {
            return out;
        }
        out.extend_from_slice(&rest[eol + 2..eol + 2 + size]);
        rest = &rest[eol + 2 + size + 2..];
    }
}

/// 已建立的 SSE 连接。
struct Sse {
    reader: BufReader<TcpStream>,
    line: String,
    event: Option<String>,
    data: String,
}

impl Sse {
    /// 在 `wait` 内读下一条事件；超时返回 None。
    fn next(&mut self, wait: Duration) -> Option<(String, Value)> {
        self.reader.get_ref().set_read_timeout(Some(wait)).unwrap();
        loop {
            match self.reader.read_line(&mut self.line) {
                Ok(0) => return None,
                Ok(_) if !self.line.ends_with('\n') => continue,
                Ok(_) => {}
                Err(_) => return None,
            }
            let l = std::mem::take(&mut self.line);
            let l = l.trim_end_matches(['\r', '\n']);
            if let Some(e) = l.strip_prefix("event:") {
                self.event = Some(e.trim().to_string());
            } else if let Some(d) = l.strip_prefix("data:") {
                self.data.push_str(d.trim());
            } else if l.is_empty()
                && let Some(e) = self.event.take()
            {
                let data =
                    serde_json::from_str(&std::mem::take(&mut self.data)).unwrap_or(Value::Null);
                return Some((e, data));
            }
        }
    }

    /// 读事件直到遇到指定类型（并满足条件），期间忽略其它事件。
    fn wait_for(&mut self, name: &str, ok: impl Fn(&Value) -> bool) -> Option<Value> {
        let deadline = Instant::now() + Duration::from_secs(8);
        while Instant::now() < deadline {
            if let Some((e, d)) = self.next(Duration::from_secs(2))
                && e == name
                && ok(&d)
            {
                return Some(d);
            }
        }
        None
    }

    /// 在 `wait` 内是否出现过指定类型的事件。
    fn sees(&mut self, name: &str, wait: Duration) -> bool {
        let deadline = Instant::now() + wait;
        while Instant::now() < deadline {
            if let Some((e, _)) = self.next(Duration::from_millis(300))
                && e == name
            {
                return true;
            }
        }
        false
    }
}

fn png_bytes() -> Vec<u8> {
    let img = image::RgbImage::from_pixel(300, 200, image::Rgb([200, 30, 30]));
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
    buf.into_inner()
}

fn two() -> (Server, Acct, Acct) {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    (srv, alice, bob)
}

// =====================================================================
// 优先级 1：账户隔离
// =====================================================================

/// 两个账户各有文件、资料夹（含子文件）、回收站条目、公开分享。B 拿 A 的 id 访问每一个
/// 文件 / 资料夹端点：一律 404，且与「根本不存在的 id」的响应完全一致（不泄露存在性）。
#[test]
fn user_b_cannot_touch_user_a_files_and_folders_even_with_guessed_ids() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "AlbumA");
    let inside = srv.upload(&alice, Some(&folder), "inside.txt", b"inside-secret");
    let file = srv.upload(&alice, None, "secret.txt", b"alice-secret");
    let image = srv.upload(&alice, None, "pic.png", &png_bytes());
    let mine = srv.upload(&bob, None, "mine.txt", b"bob-data");
    let mine_folder = srv.folder(&bob, None, "BobDir");
    let ghost = uuid::Uuid::new_v4().to_string();

    for id in [&file, &folder, &inside, &image] {
        for (method, tail, body) in [
            ("GET", "", None),
            ("GET", "/download", None),
            ("GET", "/raw", None),
            ("GET", "/thumbnail", None),
            ("GET", "/thumbnail?size=64", None),
            ("PATCH", "", Some(json!({"name": "hijacked"}))),
            (
                "POST",
                "/move",
                Some(json!({"target_parent_id": mine_folder})),
            ),
            ("DELETE", "", None),
        ] {
            let path = format!("/files/{id}{tail}");
            let r = srv.call(Some(&bob), method, &path, body.as_ref());
            let g = srv.call(
                Some(&bob),
                method,
                &format!("/files/{ghost}{tail}"),
                body.as_ref(),
            );
            assert_eq!(r.status, 404, "{method} {path}: {}", r.body);
            assert_eq!(
                r.body, g.body,
                "{method} {path}：A 的 id 与不存在的 id 响应不同，泄露存在性"
            );
        }
    }

    // 目录列表：B 不能列 A 的资料夹，也看不到 A 的根目录内容。
    assert_eq!(srv.list(&bob, Some(&folder)).status, 404);
    assert_eq!(srv.list(&bob, None).names(), ["BobDir", "mine.txt"]);

    // 往 A 的资料夹里建东西、传东西、把自己的东西移进去：全部 404，A 的资料夹保持原样。
    assert_eq!(
        srv.call(
            Some(&bob),
            "POST",
            "/folders",
            Some(&json!({"name": "x", "parent_id": folder}))
        )
        .status,
        404
    );
    assert_eq!(
        srv.upload_raw(&bob, Some(&folder), "plant.txt", b"x")
            .status,
        404
    );
    assert_eq!(
        srv.call(
            Some(&bob),
            "POST",
            &format!("/files/{mine}/move"),
            Some(&json!({"target_parent_id": folder}))
        )
        .status,
        404
    );
    assert_eq!(srv.list(&alice, Some(&folder)).names(), ["inside.txt"]);
    assert_eq!(
        srv.disk_files().len(),
        4,
        "B 的失败上传不应在磁盘上留下文件"
    );

    // 批量下载：任一 id 不属于自己就整体 404，不泄露任何内容；混入自己的 id 也一样。
    for ids in [
        json!([file]),
        json!([folder]),
        json!([mine, file]),
        json!([ghost]),
    ] {
        for format in ["zip", "tar.gz"] {
            let r = srv.call(
                Some(&bob),
                "POST",
                "/files/download",
                Some(&json!({"ids": ids, "format": format})),
            );
            assert_eq!(r.status, 404, "批量下载 {ids} {format}");
            assert!(!String::from_utf8_lossy(&r.raw).contains("alice-secret"));
        }
    }

    // A 的数据完好无损。
    let r = srv.get(&alice, &format!("/files/{file}/download"));
    assert_eq!(
        (r.status, r.raw.as_slice()),
        (200, b"alice-secret".as_slice())
    );
    assert_eq!(
        srv.get(&alice, &format!("/files/{inside}")).data()["name"],
        "inside.txt"
    );
}

#[test]
fn search_never_returns_other_accounts_files_or_trash() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "invoice-folder");
    srv.upload(&alice, Some(&folder), "invoice-2026.pdf", b"a");
    let trashed = srv.upload(&alice, None, "invoice-old.pdf", b"a");
    srv.delete_file(&alice, &trashed);
    srv.upload(&bob, None, "invoice-bob.pdf", b"b");

    let r = srv.get(&bob, "/search?q=invoice");
    assert_eq!(r.status, 200);
    assert_eq!(r.names(), ["invoice-bob.pdf"]);
    assert_eq!(r.data()["pagination"]["total"], 1);
    // LIKE 通配符不能拿来越过账户边界；类型过滤同理。
    for q in ["%25", "_", "%25invoice%25", "pdf", "folder"] {
        let r = srv.get(&bob, &format!("/search?q={q}"));
        assert_eq!(r.status, 200, "q={q}");
        assert!(
            r.names().iter().all(|n| *n == "invoice-bob.pdf"),
            "q={q} 泄露：{}",
            r.body
        );
    }
    assert!(
        srv.get(&bob, "/search?q=invoice&type=folder")
            .items()
            .is_empty()
    );
    // `_` 与 `%` 按字面匹配，不是 LIKE 通配符（B-011）。
    srv.upload(&bob, None, "Hideme.txt", b"b");
    srv.upload(&bob, None, "HIDE_me.txt", b"b");
    srv.upload(&bob, None, "50%off.txt", b"b");
    assert_eq!(srv.get(&bob, "/search?q=HIDE_").names(), ["HIDE_me.txt"]);
    assert_eq!(srv.get(&bob, "/search?q=50%25").names(), ["50%off.txt"]);
    assert!(srv.get(&bob, "/search?q=HIDE%25me").items().is_empty());
    // A 自己能搜到文件与资料夹，但搜不到回收站里的。
    let own = srv.get(&alice, "/search?q=invoice");
    let mut names = own.names();
    names.sort();
    assert_eq!(names, ["invoice-2026.pdf", "invoice-folder"]);
    assert_eq!(
        own.items()
            .iter()
            .find(|i| i["name"] == "invoice-2026.pdf")
            .unwrap()["parent_path"],
        "invoice-folder"
    );
    // 参数校验。
    assert_eq!(srv.get(&alice, "/search?q=").status, 400);
    assert_eq!(
        srv.get(&alice, &format!("/search?q={}", "a".repeat(101)))
            .status,
        400
    );
    assert_eq!(srv.get(&alice, "/search?q=a&type=bogus").status, 400);
    assert_eq!(srv.call(None, "GET", "/search?q=invoice", None).status, 401);
}

#[test]
fn user_b_cannot_see_restore_or_purge_user_a_trash() {
    let (srv, alice, bob) = two();
    let a1 = srv.upload(&alice, None, "a1.txt", b"first-secret");
    let a2 = srv.upload(&alice, None, "a2.txt", b"second-secret");
    srv.delete_file(&alice, &a1);
    srv.delete_file(&alice, &a2);
    let t1 = srv.trash_id(&alice, &a1);
    let b1 = srv.upload(&bob, None, "b1.txt", b"bob");
    srv.delete_file(&bob, &b1);

    // B 的回收站只有 B 自己的。
    assert_eq!(srv.get(&bob, "/trash").names(), ["b1.txt"]);
    // 用 trash id 或文件 id 去还原 / 永久删除 A 的条目：404。
    for id in [&t1, &a1] {
        assert_eq!(
            srv.call(Some(&bob), "POST", &format!("/trash/{id}/restore"), None)
                .status,
            404
        );
        assert_eq!(
            srv.call(Some(&bob), "DELETE", &format!("/trash/{id}"), None)
                .status,
            404
        );
    }
    // 回收站里的文件也不能通过文件端点读取（对 A 自己也一样：已在回收站就是不存在）。
    assert_eq!(srv.get(&bob, &format!("/files/{a1}/download")).status, 404);
    assert_eq!(srv.get(&alice, &format!("/files/{a1}")).status, 404);

    // B 清空回收站只清自己的。
    let r = srv.call(Some(&bob), "DELETE", "/trash", None);
    assert_eq!(r.status, 200);
    assert_eq!(r.data()["deleted_count"], 1);
    assert_eq!(srv.get(&alice, "/trash").items().len(), 2);
    assert_eq!(srv.disk_files().len(), 2, "A 的两个文件仍在磁盘上");

    // A 的条目完好，还原后内容不变。
    let r = srv.call(Some(&alice), "POST", &format!("/trash/{t1}/restore"), None);
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(
        srv.get(&alice, &format!("/files/{a1}/download")).raw,
        b"first-secret"
    );
}

#[test]
fn user_b_cannot_see_use_or_revoke_user_a_shares() {
    let (srv, alice, bob) = two();
    let file = srv.upload(&alice, None, "shared.txt", b"share-me");
    let other = srv.upload(&bob, None, "bobs.txt", b"bobs");
    let share = srv.share(&alice, &file, json!({}));
    let sid = share["id"].as_str().unwrap();
    let token = share["token"].as_str().unwrap();

    // B 不能给 A 的文件建分享（含定向分享给自己），列表里也看不到 A 的分享。
    for extra in [json!({}), json!({"recipient_ids": [bob.id]})] {
        let mut body = json!({"file_id": file});
        body.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        assert_eq!(
            srv.call(Some(&bob), "POST", "/shares", Some(&body)).status,
            404
        );
    }
    assert!(srv.get(&bob, "/shares").items().is_empty());
    assert_eq!(srv.get(&alice, "/shares").items().len(), 1);
    // B 不能撤销、改收件人、标记已读 A 的分享，分享仍然有效。
    assert_eq!(
        srv.call(Some(&bob), "DELETE", &format!("/shares/{sid}"), None)
            .status,
        404
    );
    assert_eq!(
        srv.call(
            Some(&bob),
            "PATCH",
            &format!("/shares/{sid}"),
            Some(&json!({"recipient_ids": [bob.id]}))
        )
        .status,
        404
    );
    assert_eq!(
        srv.call(Some(&bob), "POST", &format!("/shares/{sid}/seen"), None)
            .status,
        404
    );
    // B 不能以收件人身份读 A 的公开分享（B 不是收件人）。
    assert_eq!(
        srv.get(&bob, &format!("/shares/received/{sid}/files/{file}"))
            .status,
        404
    );
    assert!(srv.get(&bob, "/shares/received").items().is_empty());
    assert_eq!(
        srv.call(
            None,
            "GET",
            &format!("/public/shares/{token}/download"),
            None
        )
        .raw,
        b"share-me"
    );

    // B 自己的分享不会暴露 A 的文件：公开 token 只指向 B 的文件。
    let bshare = srv.share(&bob, &other, json!({}));
    let r = srv.call(
        None,
        "GET",
        &format!("/public/shares/{}", bshare["token"].as_str().unwrap()),
        None,
    );
    assert_eq!(r.data()["name"], "bobs.txt");
    // 猜 token：不存在 / 截断 / 篡改一律 404。
    for bad in [&token[..token.len() - 1], "AAAA", &format!("{token}x")] {
        assert_eq!(
            srv.call(None, "GET", &format!("/public/shares/{bad}"), None)
                .status,
            404
        );
        assert_eq!(
            srv.call(None, "GET", &format!("/public/shares/{bad}/download"), None)
                .status,
            404
        );
    }
}

#[test]
fn usage_numbers_are_per_account_and_sse_never_crosses_accounts() {
    let (srv, alice, bob) = two();
    let mut bob_stream = srv.events(&bob);
    let mut alice_stream = srv.events(&alice);
    // 首帧：各自的 usage。
    assert_eq!(bob_stream.next(Duration::from_secs(5)).unwrap().0, "usage");
    assert_eq!(
        alice_stream.next(Duration::from_secs(5)).unwrap().0,
        "usage"
    );

    let file = srv.upload(&alice, None, "big.bin", &[7u8; 5000]);
    // A 看到 files:created 与新的 usage；B 什么都收不到。
    let created = alice_stream
        .wait_for("files", |d| d["kind"] == "created")
        .expect("A 没收到 created");
    assert_eq!(created["file"]["id"], file);
    let usage = alice_stream
        .wait_for("usage", |d| d["used_bytes"] == 5000)
        .expect("A 没收到新的 usage");
    assert_eq!(usage["file_count"], 1);
    assert!(
        !bob_stream.sees("files", Duration::from_secs(2)),
        "A 的文件事件泄露给了 B"
    );
    assert!(
        !bob_stream.sees("usage", Duration::from_millis(500)),
        "A 的占用泄露给了 B"
    );

    // /usage 只统计本人：A 5000 字节，B 为 0；删除后转入回收站字节数。
    assert_eq!(srv.usage(&alice)["used_bytes"], 5000);
    assert_eq!(srv.usage(&bob)["used_bytes"], 0);
    assert_eq!(srv.usage(&bob)["file_count"], 0);
    srv.delete_file(&alice, &file);
    assert!(
        alice_stream
            .wait_for("files", |d| d["kind"] == "deleted")
            .is_some()
    );
    let u = srv.usage(&alice);
    assert_eq!(
        (
            u["used_bytes"].as_i64(),
            u["trashed_bytes"].as_i64(),
            u["file_count"].as_i64()
        ),
        (Some(0), Some(5000), Some(0))
    );
    assert_eq!(srv.usage(&bob)["trashed_bytes"], 0);
    // 整盘占比列表按设计对所有登录用户可见（spec：任意已登录用户），但只含聚合数字。
    let r = srv.get(&bob, "/usage/breakdown");
    assert_eq!(r.status, 200);
    let a_row = r.items().iter().find(|i| i["user_id"] == alice.id).unwrap();
    assert_eq!(a_row["trashed_bytes"], 5000);
    assert!(
        !r.body.to_string().contains("big.bin"),
        "占比列表不得含文件名"
    );
    assert_eq!(srv.call(None, "GET", "/usage", None).status, 401);
    assert_eq!(srv.call(None, "GET", "/events/stream", None).status, 401);
}

#[test]
fn every_protected_endpoint_rejects_anonymous_and_garbage_tokens() {
    let (srv, alice, _bob) = two();
    let file = srv.upload(&alice, None, "f.txt", b"x");
    let bad = Acct {
        id: String::new(),
        token: "not-a-jwt".into(),
        email: String::new(),
    };
    let id = &file;
    let probes: Vec<(&str, String, Option<Value>)> = vec![
        ("GET", "/auth/me".into(), None),
        ("POST", "/auth/logout".into(), None),
        ("GET", "/files".into(), None),
        ("POST", "/files/upload".into(), None),
        ("POST", "/files/download".into(), Some(json!({"ids": [id]}))),
        ("GET", format!("/files/{id}"), None),
        ("GET", format!("/files/{id}/download"), None),
        ("GET", format!("/files/{id}/raw"), None),
        ("GET", format!("/files/{id}/thumbnail"), None),
        ("PATCH", format!("/files/{id}"), Some(json!({"name": "n"}))),
        (
            "POST",
            format!("/files/{id}/move"),
            Some(json!({"target_parent_id": null})),
        ),
        ("DELETE", format!("/files/{id}"), None),
        ("POST", "/folders".into(), Some(json!({"name": "x"}))),
        ("GET", "/search?q=f".into(), None),
        ("GET", "/trash".into(), None),
        ("POST", format!("/trash/{id}/restore"), None),
        ("DELETE", format!("/trash/{id}"), None),
        ("DELETE", "/trash".into(), None),
        ("GET", "/shares".into(), None),
        ("POST", "/shares".into(), Some(json!({"file_id": id}))),
        ("DELETE", format!("/shares/{id}"), None),
        ("GET", "/shares/received".into(), None),
        ("GET", "/users/directory".into(), None),
        ("GET", "/usage".into(), None),
        ("GET", "/usage/breakdown".into(), None),
        ("GET", "/system/address".into(), None),
        ("GET", "/events/stream".into(), None),
        ("GET", "/drives".into(), None),
        ("PATCH", "/me".into(), Some(json!({"username": "abcdef"}))),
        (
            "POST",
            "/me/password".into(),
            Some(json!({"current_password": "a", "new_password": "bbbbbbbbb"})),
        ),
    ];
    for (method, path, body) in &probes {
        let anon = srv.call(None, method, path, body.as_ref());
        assert_eq!(anon.status, 401, "匿名 {method} {path}");
        let garbage = srv.call(Some(&bad), method, path, body.as_ref());
        assert_eq!(garbage.status, 401, "垃圾令牌 {method} {path}");
    }
    // 用另一把密钥签的、看上去合法的令牌也不行。
    let now = chrono::Utc::now().timestamp();
    let forged = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({"sub": alice.id, "iat": now, "exp": now + 3600}),
        &jsonwebtoken::EncodingKey::from_secret(b"some-other-secret"),
    )
    .unwrap();
    let forged = Acct {
        id: alice.id.clone(),
        token: forged,
        email: String::new(),
    };
    assert_eq!(srv.get(&forged, "/files").status, 401);
}

#[test]
fn deactivated_account_is_rejected_on_the_next_request_and_restores_cleanly() {
    let (srv, alice, bob) = two();
    let file = srv.upload(&alice, None, "keep.txt", b"keep-me");
    let trashed = srv.upload(&alice, None, "gone.txt", b"gone");
    srv.delete_file(&alice, &trashed);
    let t = srv.trash_id(&alice, &trashed);
    assert_eq!(srv.get(&alice, "/auth/me").status, 200);

    let r = srv.admin("/admin/users/delete", &json!({"identifier": alice.email}));
    assert_eq!(r.status, 200, "{}", r.body);
    // 同一个令牌，下一个请求就被拒（含文件、回收站还原、SSE）。
    for (method, path) in [
        ("GET", "/auth/me".to_string()),
        ("GET", "/files".to_string()),
        ("GET", format!("/files/{file}/download")),
        ("POST", format!("/trash/{t}/restore")),
        ("GET", "/events/stream".to_string()),
    ] {
        assert_eq!(
            srv.call(Some(&alice), method, &path, None).status,
            401,
            "{method} {path}"
        );
    }
    let login = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": alice.email, "password": PASSWORD})),
    );
    assert_eq!(login.status, 401, "已停用账户不能登录");
    // B 仍然看不到、也读不到 A 的任何东西；A 的邮箱可见性不变。
    assert_eq!(srv.get(&bob, &format!("/files/{file}")).status, 404);
    assert!(
        !srv.get(&bob, "/users/directory")
            .body
            .to_string()
            .contains("alice")
    );
    // 已停用账户的公开分享不再可用的情况见 admin 测试；这里还原账户。
    let r = srv.admin("/admin/users/restore", &json!({"identifier": alice.email}));
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(
        srv.get(&alice, "/auth/me").status,
        200,
        "还原后旧令牌恢复可用"
    );
    assert_eq!(
        srv.get(&alice, &format!("/files/{file}/download")).raw,
        b"keep-me"
    );
    assert_eq!(
        srv.get(&alice, "/trash").items().len(),
        1,
        "还原账户后回收站仍在"
    );
    // 重复还原：409。
    assert_eq!(
        srv.admin("/admin/users/restore", &json!({"identifier": alice.email}))
            .status,
        409
    );
}

#[test]
fn cookie_and_bearer_both_authenticate_and_cookie_takes_priority() {
    let (srv, alice, bob) = two();
    srv.upload(&alice, None, "a.txt", b"a");
    srv.upload(&bob, None, "b.txt", b"b");
    let cookie = format!("auth_token={}", alice.token);
    // 仅 Cookie。
    let r = srv.call_h(None, "GET", "/files", None, &[("Cookie", &cookie)]);
    assert_eq!(r.names(), ["a.txt"]);
    // 两者并存：Cookie 优先（spec）。
    let r = srv.call_h(Some(&bob), "GET", "/files", None, &[("Cookie", &cookie)]);
    assert_eq!(r.names(), ["a.txt"]);
    // 仅 Bearer。
    assert_eq!(srv.get(&bob, "/files").names(), ["b.txt"]);
}

// =====================================================================
// 优先级 2：回收站与数据安全
// =====================================================================

#[test]
fn trash_keeps_items_for_seven_days_and_restores_to_the_original_place() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "Docs");
    let file = srv.upload(&alice, Some(&folder), "report.pdf", b"report-body");
    srv.delete_file(&alice, &file);

    assert!(srv.list(&alice, Some(&folder)).items().is_empty());
    let trash = srv.get(&alice, "/trash");
    let item = &trash.items()[0];
    assert_eq!(item["name"], "report.pdf");
    let deleted =
        chrono::DateTime::parse_from_rfc3339(item["deleted_at"].as_str().unwrap()).unwrap();
    let expires =
        chrono::DateTime::parse_from_rfc3339(item["expires_at"].as_str().unwrap()).unwrap();
    assert_eq!((expires - deleted).num_days(), 7, "保留期默认 7 天");

    let tid = srv.trash_id(&alice, &file);
    let r = srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(r.status, 200);
    assert_eq!(
        (r.data()["name"].as_str(), r.data()["parent_id"].as_str()),
        (Some("report.pdf"), Some(folder.as_str()))
    );
    assert_eq!(
        srv.get(&alice, &format!("/files/{file}/download")).raw,
        b"report-body"
    );
    assert!(srv.get(&alice, "/trash").items().is_empty());
    // 同一个回收站记录不能再还原一次。
    assert_eq!(
        srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None)
            .status,
        404
    );
}

#[test]
fn restore_with_name_collision_never_overwrites_and_gets_a_suffix() {
    let (srv, alice, _bob) = two();
    let old = srv.upload(&alice, None, "plan.txt", b"old");
    srv.delete_file(&alice, &old);
    let newer = srv.upload(&alice, None, "plan.txt", b"new");
    let tid = srv.trash_id(&alice, &old);

    let r = srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(r.status, 200, "{}", r.body);
    let restored = r.data()["name"].as_str().unwrap();
    assert!(
        restored.starts_with("plan.txt (已还原 ") && restored.ends_with(')'),
        "实际：{restored}"
    );
    // 两份内容都在，互不覆盖。
    assert_eq!(
        srv.get(&alice, &format!("/files/{old}/download")).raw,
        b"old"
    );
    assert_eq!(
        srv.get(&alice, &format!("/files/{newer}/download")).raw,
        b"new"
    );
    assert_eq!(srv.list(&alice, None).items().len(), 2);
}

/// 同时发出 `n` 个请求（B-017），按序号返回各自的响应。
fn at_once(n: usize, request: impl Fn(usize) -> Resp + Sync) -> Vec<Resp> {
    let barrier = std::sync::Barrier::new(n);
    std::thread::scope(|s| {
        let handles: Vec<_> = (0..n)
            .map(|i| {
                let (barrier, request) = (&barrier, &request);
                s.spawn(move || {
                    barrier.wait();
                    request(i)
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    })
}

/// 断言 `parent` 下的名称两两不同，返回项目数。
fn assert_distinct_names(srv: &Server, who: &Acct, parent: Option<&str>) -> usize {
    let listing = srv.list(who, parent);
    let mut names = listing.names();
    let total = names.len();
    names.sort_unstable();
    names.dedup();
    assert_eq!(names.len(), total, "出现重名：{}", listing.body);
    total
}

const PARALLEL: usize = 16;

#[test]
fn parallel_uploads_of_one_name_all_succeed_under_their_own_names() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "Phone");
    let mut expected_files = 0;
    for parent in [Some(folder.as_str()), None] {
        // 第一轮名称还空着，第二轮名称已被占用。
        for (round, name) in ["image.jpg", "image.jpg", "notes"].into_iter().enumerate() {
            let content = |i: usize| format!("{parent:?} {round} {i}").into_bytes();
            let responses = at_once(PARALLEL, |i| {
                srv.upload_raw(&alice, parent, name, &content(i))
            });
            for (i, r) in responses.iter().enumerate() {
                assert_eq!(r.status, 201, "{parent:?} 第 {round} 轮：{}", r.body);
                let id = r.data()["id"].as_str().unwrap();
                let got = srv.get(&alice, &format!("/files/{id}/download"));
                assert_eq!(got.raw, content(i), "内容串了：{}", r.body);
            }
            expected_files += PARALLEL;
        }
        // 根目录还多出上面那个资料夹。
        let extra = usize::from(parent.is_none());
        assert_eq!(
            assert_distinct_names(&srv, &alice, parent),
            3 * PARALLEL + extra
        );
    }
    // 没有残留的临时文件或无主内容。
    assert_eq!(srv.disk_files().len(), expected_files);
}

#[test]
fn parallel_folder_creation_rename_move_and_restore_never_share_a_name() {
    let (srv, alice, _bob) = two();
    let parent = srv.folder(&alice, None, "Parent");
    for parent in [Some(parent.as_str()), None] {
        let responses = at_once(PARALLEL, |_| {
            srv.call(
                Some(&alice),
                "POST",
                "/folders",
                Some(&json!({"name": "New", "parent_id": parent})),
            )
        });
        for r in &responses {
            assert_eq!(r.status, 201, "create folder {parent:?}: {}", r.body);
        }
        assert_distinct_names(&srv, &alice, parent);

        // 改名撞同一个新名：只有一个成功，其余仍是 409。
        let ids: Vec<String> = (0..PARALLEL)
            .map(|i| srv.upload(&alice, parent, &format!("r{i}.txt"), b"r"))
            .collect();
        let responses = at_once(PARALLEL, |i| {
            srv.call(
                Some(&alice),
                "PATCH",
                &format!("/files/{}", ids[i]),
                Some(&json!({"name": "same.txt"})),
            )
        });
        assert_one_wins(&responses);
        assert_distinct_names(&srv, &alice, parent);

        // 移动：各自资料夹里的同名文件一起移进来，只有一个成功。
        let ids: Vec<String> = (0..PARALLEL)
            .map(|i| {
                let from = srv.folder(&alice, None, &format!("from-{}-{i}", parent.is_some()));
                srv.upload(&alice, Some(&from), "moved.txt", b"m")
            })
            .collect();
        let responses = at_once(PARALLEL, |i| {
            srv.call(
                Some(&alice),
                "POST",
                &format!("/files/{}/move", ids[i]),
                Some(&json!({"target_parent_id": parent})),
            )
        });
        assert_one_wins(&responses);
        assert_distinct_names(&srv, &alice, parent);

        // 还原：同名的项目一起从回收站回到原处，全部成功。
        let trash_ids: Vec<String> = (0..PARALLEL)
            .map(|_| {
                let id = srv.upload(&alice, parent, "back.txt", b"b");
                srv.delete_file(&alice, &id);
                srv.trash_id(&alice, &id)
            })
            .collect();
        srv.upload(&alice, parent, "back.txt", b"kept");
        let responses = at_once(PARALLEL, |i| {
            srv.call(
                Some(&alice),
                "POST",
                &format!("/trash/{}/restore", trash_ids[i]),
                None,
            )
        });
        for r in &responses {
            assert_eq!(r.status, 200, "restore {parent:?}: {}", r.body);
        }
        assert_distinct_names(&srv, &alice, parent);
    }
}

fn assert_one_wins(responses: &[Resp]) {
    let ok = responses.iter().filter(|r| r.status == 200).count();
    assert_eq!(ok, 1, "应只有一个成功");
    for r in responses.iter().filter(|r| r.status != 200) {
        assert_eq!((r.status, r.code()), (409, "CONFLICT"), "{}", r.body);
    }
}

#[test]
fn deleting_a_folder_trashes_the_subtree_and_restore_falls_back_to_root_when_parent_is_gone() {
    let (srv, alice, _bob) = two();
    let outer = srv.folder(&alice, None, "Outer");
    let inner = srv.folder(&alice, Some(&outer), "Inner");
    let leaf = srv.upload(&alice, Some(&inner), "leaf.txt", b"leaf");
    let sib = srv.upload(&alice, Some(&outer), "sib.txt", b"sib");

    // 先删子文件夹，再删外层文件夹；还原 Inner 时它的原父目录已在回收站 → 回到根目录。
    srv.delete_file(&alice, &inner);
    assert_eq!(
        srv.get(&alice, &format!("/files/{leaf}")).status,
        404,
        "子孙随资料夹一起入回收站"
    );
    srv.delete_file(&alice, &outer);
    assert_eq!(srv.get(&alice, &format!("/files/{sib}")).status, 404);
    let tid = srv.trash_id(&alice, &inner);
    let r = srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(
        r.data()["parent_id"].is_null(),
        "原目录已删，应还原到根目录"
    );
    assert_eq!(srv.list(&alice, Some(&inner)).names(), ["leaf.txt"]);
    assert_eq!(
        srv.get(&alice, &format!("/files/{leaf}/download")).raw,
        b"leaf"
    );
    // Outer 还原后里面的兄弟文件回来，但 Inner 已不在其中。
    let tid = srv.trash_id(&alice, &outer);
    srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(srv.list(&alice, Some(&outer)).names(), ["sib.txt"]);
}

#[test]
fn permanent_delete_and_empty_trash_remove_the_bytes_from_disk() {
    let (srv, alice, _bob) = two();
    let f1 = srv.upload(&alice, None, "one.bin", &[1u8; 1000]);
    let f2 = srv.upload(&alice, None, "two.bin", &[2u8; 2000]);
    let folder = srv.folder(&alice, None, "F");
    srv.upload(&alice, Some(&folder), "three.bin", &[3u8; 300]);
    assert_eq!(srv.disk_files().len(), 3);

    srv.delete_file(&alice, &f1);
    srv.delete_file(&alice, &f2);
    srv.delete_file(&alice, &folder);
    assert_eq!(srv.disk_files().len(), 3, "进回收站不删磁盘文件");
    assert_eq!(srv.usage(&alice)["trashed_bytes"], 3300);

    let r = srv.call(
        Some(&alice),
        "DELETE",
        &format!("/trash/{}", srv.trash_id(&alice, &f1)),
        None,
    );
    assert_eq!(
        (r.status, r.data()["freed_bytes"].as_i64()),
        (200, Some(1000))
    );
    assert_eq!(srv.disk_files().len(), 2);
    assert_eq!(
        srv.call(
            Some(&alice),
            "DELETE",
            &format!("/trash/{}", srv.trash_id(&alice, &f2)),
            None
        )
        .status,
        200
    );

    let r = srv.call(Some(&alice), "DELETE", "/trash", None);
    assert_eq!(
        (
            r.data()["deleted_count"].as_i64(),
            r.data()["freed_bytes"].as_i64()
        ),
        (Some(1), Some(300))
    );
    assert!(srv.disk_files().is_empty());
    assert!(srv.get(&alice, "/trash").items().is_empty());
    assert_eq!(srv.usage(&alice)["trashed_bytes"], 0);
    assert_eq!(
        srv.call(Some(&alice), "DELETE", "/trash", None).data()["deleted_count"],
        0
    );
}

#[test]
fn expired_trash_is_purged_by_the_cleaner_and_unexpired_is_kept() {
    let (srv, alice, bob) = two();
    let old = srv.upload(&alice, None, "old.txt", b"old");
    let fresh = srv.upload(&alice, None, "fresh.txt", b"fresh");
    let bobs = srv.upload(&bob, None, "bobs.txt", b"bobs");
    for id in [&old, &fresh] {
        srv.delete_file(&alice, id);
    }
    srv.delete_file(&bob, &bobs);
    let tid = srv.trash_id(&alice, &old);
    srv.expire_trash(&tid);

    // 清理任务在进程启动时先跑一轮：重启后过期项被物理删除，未过期的原样保留。
    let dir = srv.stop();
    let srv = Server::start_in(dir, &[]);
    let alice = relogin(&srv, "alice");
    let deadline = Instant::now() + Duration::from_secs(10);
    while srv.get(&alice, "/trash").items().len() != 1 && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(100));
    }
    assert_eq!(srv.get(&alice, "/trash").names(), ["fresh.txt"]);
    assert_eq!(
        srv.disk_files().len(),
        2,
        "过期文件的字节应被删除，另两份保留"
    );
    assert_eq!(
        srv.get(&relogin(&srv, "bob"), "/trash").names(),
        ["bobs.txt"]
    );
}

fn relogin(srv: &Server, name: &str) -> Acct {
    let email = format!("{name}@home.test");
    let r = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": email, "password": PASSWORD})),
    );
    assert_eq!(r.status, 200, "login {name}: {}", r.body);
    Acct {
        id: r.data()["user"]["id"].as_str().unwrap().to_string(),
        token: r.data()["token"].as_str().unwrap().to_string(),
        email,
    }
}

#[test]
fn admin_purge_deletes_the_trash_of_one_account_only() {
    let (srv, alice, bob) = two();
    for (who, name) in [(&alice, "a.txt"), (&bob, "b.txt")] {
        let id = srv.upload(who, None, name, b"data");
        srv.delete_file(who, &id);
    }
    let r = srv.admin("/admin/trash/purge", &json!({"identifier": alice.email}));
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(srv.get(&alice, "/trash").items().is_empty());
    assert_eq!(srv.get(&bob, "/trash").names(), ["b.txt"]);
    assert_eq!(srv.disk_files().len(), 1);
}

#[test]
fn rejected_uploads_leave_no_entry_and_no_file() {
    let (srv, alice, _bob) = two();
    // 缺 file 字段、非法名称：400，什么都不留。
    let body = format!(
        "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"name\"\r\n\r\nx.txt\r\n--{BOUNDARY}--\r\n"
    );
    let r = srv.send(
        "POST",
        "/files/upload",
        &[
            ("Authorization".into(), format!("Bearer {}", alice.token)),
            (
                "Content-Type".into(),
                format!("multipart/form-data; boundary={BOUNDARY}"),
            ),
        ],
        body.as_bytes(),
    );
    assert_eq!(r.status, 400);
    assert_eq!(srv.upload_raw(&alice, None, "a/b.txt", b"x").status, 400);
    assert_eq!(
        srv.upload_raw(
            &alice,
            Some(&uuid::Uuid::new_v4().to_string()),
            "x.txt",
            b"x"
        )
        .status,
        404
    );
    assert!(srv.list(&alice, None).items().is_empty());
    assert_eq!(srv.usage(&alice)["used_bytes"], 0);
    assert!(srv.disk_files().is_empty(), "被拒的上传在磁盘上留下了文件");
}

/// 已知缺陷 B-002（plan/BUGS.md）：客户端传到一半断开，已写入的字节留在磁盘上，没有任何条目指向它们。
#[test]
fn upload_interrupted_midway_leaves_no_orphan_file_on_disk() {
    let (srv, alice, _bob) = two();
    let mut s = srv.connect();
    let head = format!(
        "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"half.bin\"\r\nContent-Type: application/octet-stream\r\n\r\n"
    );
    let declared = head.len() + 1_000_000 + 100;
    s.write_all(
        format!(
            "POST /api/v1/files/upload HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {}\r\nContent-Type: multipart/form-data; boundary={BOUNDARY}\r\nContent-Length: {declared}\r\n\r\n{head}",
            alice.token
        )
        .as_bytes(),
    )
    .unwrap();
    s.write_all(&vec![9u8; 100_000]).unwrap();
    std::thread::sleep(Duration::from_millis(300));
    drop(s);
    std::thread::sleep(Duration::from_secs(1));

    assert!(
        srv.list(&alice, None).items().is_empty(),
        "失败的上传不应产生条目"
    );
    assert_eq!(srv.usage(&alice)["used_bytes"], 0);
    assert!(
        srv.disk_files().is_empty(),
        "失败的上传在磁盘上留下了孤儿文件：{:?}",
        srv.disk_files()
    );
}

#[test]
fn upload_over_2mb_succeeds_and_over_limit_gets_json_413() {
    let srv = Server::start_with(&[("MAX_UPLOAD_SIZE_MB", "3")]);
    let alice = srv.signup("alice");

    // 超过 axum 默认 2 MB 限制、但在配置上限内：必须成功，且内容逐字节一致。
    let big: Vec<u8> = (0..2_500_000u32).map(|i| (i % 251) as u8).collect();
    let id = srv.upload(&alice, None, "big.bin", &big);
    assert_eq!(srv.get(&alice, &format!("/files/{id}/download")).raw, big);

    // 超过配置上限（Content-Length 已知）：服务端看到头部就拒绝，不读请求体——
    // 413 + 统一 JSON 错误信封，且不留条目。
    let mut s = srv.connect();
    s.write_all(
        format!(
            "POST /api/v1/files/upload HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nAuthorization: Bearer {}\r\nContent-Type: multipart/form-data; boundary={BOUNDARY}\r\nContent-Length: {}\r\n\r\n",
            alice.token,
            4 * 1024 * 1024
        )
        .as_bytes(),
    )
    .unwrap();
    let mut raw = Vec::new();
    let _ = s.read_to_end(&mut raw);
    let r = parse_response(&raw);
    assert_eq!(r.status, 413, "{}", String::from_utf8_lossy(&raw));
    assert_eq!(r.code(), "PAYLOAD_TOO_LARGE");
    assert_eq!(srv.list(&alice, None).items().len(), 1);

    // 分块传输（无 Content-Length）在流中途超限：同样是 JSON 413，不留孤儿文件。
    let mut s = srv.connect();
    let head = format!(
        "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"chunked.bin\"\r\nContent-Type: application/octet-stream\r\n\r\n"
    );
    let _ = s.write_all(
        format!(
            "POST /api/v1/files/upload HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nAuthorization: Bearer {}\r\nContent-Type: multipart/form-data; boundary={BOUNDARY}\r\nTransfer-Encoding: chunked\r\n\r\n",
            alice.token
        )
        .as_bytes(),
    );
    let mut first = head.into_bytes();
    first.extend(vec![7u8; 1 << 20]);
    let chunks = [
        first,
        vec![7u8; 1 << 20],
        vec![7u8; 1 << 20],
        vec![7u8; 4096],
    ];
    for c in &chunks {
        if s.write_all(format!("{:x}\r\n", c.len()).as_bytes())
            .is_err()
            || s.write_all(c).is_err()
            || s.write_all(b"\r\n").is_err()
        {
            break; // 服务端已提前回应并关闭
        }
    }
    let _ = s.write_all(b"0\r\n\r\n");
    let mut raw = Vec::new();
    let _ = s.read_to_end(&mut raw);
    let r = parse_response(&raw);
    assert_eq!(r.status, 413, "{}", String::from_utf8_lossy(&raw));
    assert_eq!(r.code(), "PAYLOAD_TOO_LARGE");
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(srv.list(&alice, None).items().len(), 1);
    assert_eq!(srv.disk_files().len(), 1, "超限上传在磁盘上留下了孤儿文件");
}

// =====================================================================
// 优先级 3：认证与一次性验证码
// =====================================================================

#[test]
fn register_and_login_by_email_or_phone_with_cookie_and_bearer() {
    let srv = Server::start();
    let r = srv.call(
        None,
        "POST",
        "/auth/register",
        Some(&json!({"username": "Dad", "password": PASSWORD, "email": " Dad@Home.TEST ", "phone": "+886 912-345-678"})),
    );
    assert_eq!(r.status, 201, "{}", r.body);
    let cookie = r.header("set-cookie").unwrap();
    assert!(
        cookie.starts_with("auth_token=")
            && cookie.contains("HttpOnly")
            && cookie.contains("SameSite=Lax")
            && cookie.contains("Max-Age=604800"),
        "{cookie}"
    );
    assert_eq!(r.data()["user"]["email"], "dad@home.test");
    assert_eq!(r.data()["user"]["phone"], "+886912345678");
    assert!(
        r.data()["user"].get("password").is_none() && !r.body.to_string().contains("argon2"),
        "响应不得带密码哈希"
    );

    for ident in [
        "dad@home.test",
        "DAD@home.test",
        "+886912345678",
        "+886 912 345 678",
    ] {
        let l = srv.call(
            None,
            "POST",
            "/auth/login",
            Some(&json!({"identifier": ident, "password": PASSWORD})),
        );
        assert_eq!(l.status, 200, "{ident}: {}", l.body);
        let token = l.data()["token"].as_str().unwrap();
        let me = srv.call_h(
            None,
            "GET",
            "/auth/me",
            None,
            &[("Authorization", &format!("Bearer {token}"))],
        );
        assert_eq!(me.data()["username"], "Dad");
        let me = srv.call_h(
            None,
            "GET",
            "/auth/me",
            None,
            &[("Cookie", &format!("auth_token={token}"))],
        );
        assert_eq!(me.status, 200);
    }
    // 错误凭证与不存在的账户：同样的 401 与同样的响应体（不泄露账户是否存在）。
    let wrong = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": "dad@home.test", "password": "wrong-password"})),
    );
    let ghost = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": "nobody@home.test", "password": "wrong-password"})),
    );
    assert_eq!((wrong.status, ghost.status), (401, 401));
    assert_eq!(wrong.body, ghost.body);

    // 注册校验与重复。
    for (body, status) in [
        (
            json!({"username": "x", "password": PASSWORD, "email": "a@b.test"}),
            400,
        ),
        (
            json!({"username": "Mum", "password": "short", "email": "a@b.test"}),
            400,
        ),
        (json!({"username": "Mum", "password": PASSWORD}), 400),
        (
            json!({"username": "Mum", "password": PASSWORD, "email": "not-an-email"}),
            400,
        ),
        (
            json!({"username": "Mum", "password": PASSWORD, "phone": "0912345678"}),
            400,
        ),
        (
            json!({"username": "Mum", "password": PASSWORD, "email": "dad@home.test"}),
            409,
        ),
        (
            json!({"username": "Mum", "password": PASSWORD, "phone": "+886912345678"}),
            409,
        ),
    ] {
        assert_eq!(
            srv.call(None, "POST", "/auth/register", Some(&body)).status,
            status,
            "{body}"
        );
    }

    // 登出清除 Cookie。
    let me = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": "dad@home.test", "password": PASSWORD})),
    );
    let acct = Acct {
        id: String::new(),
        token: me.data()["token"].as_str().unwrap().into(),
        email: String::new(),
    };
    let out = srv.call(Some(&acct), "POST", "/auth/logout", None);
    assert_eq!(out.status, 200);
    assert!(out.header("set-cookie").unwrap().contains("Max-Age=0"));
}

#[test]
fn closed_registration_and_admin_endpoints_are_gated() {
    let srv = Server::start();
    srv.set_registration("closed");
    let r = srv.call(
        None,
        "POST",
        "/auth/register",
        Some(&json!({"username": "Dad", "password": PASSWORD, "email": "d@h.test"})),
    );
    assert_eq!((r.status, r.code()), (403, "REGISTRATION_CLOSED"));
    drop(srv);

    let off = Server::start_with(&[("ADMIN_PASSWORD", "")]);
    assert_eq!(
        off.admin("/admin/users/delete", &json!({"identifier": "x@y.test"}))
            .status,
        404,
        "未配置口令 = 路由不存在"
    );
    let r = off.admin("/admin/users/delete", &json!({"identifier": "x@y.test"}));
    assert_eq!(
        r.code(),
        "ADMIN_DISABLED",
        "带稳定错误码，前端据此与「路由不存在」区分"
    );
    drop(off);

    let (srv, alice, _bob) = two();
    let body = json!({"identifier": alice.email});
    let r = srv.call(None, "POST", "/admin/users/delete", Some(&body));
    assert_eq!(
        (r.status, r.code()),
        (401, "ADMIN_PASSWORD_REQUIRED"),
        "缺口令"
    );
    assert_eq!(
        srv.call_h(
            None,
            "POST",
            "/admin/users/delete",
            Some(&body),
            &[("X-Admin-Password", "wrong")]
        )
        .code(),
        "ADMIN_PASSWORD_INVALID"
    );
    let remote = [("X-Admin-Password", ADMIN_PW), ("X-Forwarded-For", REMOTE)];
    let r = srv.call_h(None, "GET", "/admin/users", None, &remote);
    assert_eq!((r.status, r.code()), (403, "ADMIN_NOT_LOCAL"));
    assert_eq!(
        r.body["error"]["details"]["client_ip"], REMOTE,
        "带上服务端看到的调用方地址"
    );
    assert_eq!(
        srv.call_h(None, "POST", "/admin/users/delete", Some(&body), &remote)
            .status,
        403,
        "公网来源"
    );
    assert_eq!(
        srv.call_h(None, "GET", "/admin/users", None, &remote)
            .status,
        403
    );
    assert_eq!(
        srv.call_h(None, "POST", "/admin/trash/purge", Some(&body), &remote)
            .status,
        403
    );
    // 普通账户令牌不是管理员凭证。
    assert_eq!(
        srv.call(Some(&alice), "GET", "/admin/users", None).status,
        401
    );
    assert_eq!(
        srv.get(&alice, "/auth/me").status,
        200,
        "被拒的管理调用不能影响账户"
    );
    // 本机 + 正确口令：列表含两个账户。
    let list = srv.call_h(
        None,
        "GET",
        "/admin/users",
        None,
        &[("X-Admin-Password", ADMIN_PW)],
    );
    assert_eq!((list.status, list.items().len()), (200, 2));
    assert_eq!(
        srv.admin(
            "/admin/users/delete",
            &json!({"identifier": "ghost@home.test"})
        )
        .status,
        404
    );
}

#[test]
fn otp_allows_five_attempts_and_three_codes_per_hour_and_purposes_are_isolated() {
    let (srv, alice, _bob) = two();
    let challenge = |who: &Acct| {
        srv.call(
            Some(who),
            "POST",
            "/me/identifier/challenge",
            Some(&json!({"provider": "email"})),
        )
    };

    // 5 次错码之后，即便第 6 次给对码也被拒（码作废，需重新获取）。
    assert_eq!(challenge(&alice).status, 204);
    let code = srv.otp_code(&alice.email);
    let change = |who: &Acct, code: &str, new: &str| {
        srv.call(
            Some(who),
            "PUT",
            "/me/identifier",
            Some(&json!({"provider": "email", "new_value": new, "current_password": PASSWORD, "old_code": code})),
        )
    };
    let wrong = if code == "000000" { "111111" } else { "000000" };
    for i in 0..5 {
        let r = change(&alice, wrong, "new@home.test");
        assert_eq!(r.status, 400, "第 {} 次错码", i + 1);
    }
    let r = change(&alice, &code, "new@home.test");
    assert_eq!(r.status, 400, "第 6 次即使码正确也必须被拒：{}", r.body);
    assert_eq!(
        srv.get(&alice, "/auth/me").data()["email"],
        alice.email,
        "标识不得被改"
    );

    // 同一目标每小时最多 3 条：已发 1 条，再发 2 条成功，第 4 条被拒。
    assert_eq!(challenge(&alice).status, 204);
    assert_eq!(challenge(&alice).status, 204);
    assert_eq!(
        challenge(&alice).status,
        400,
        "同一目标 1 小时内第 4 条验证码必须被拒"
    );
    // 限流按目标计，不按账户：另一账户对它自己的邮箱不受影响。
    let carol = srv.signup("carol");
    assert_eq!(challenge(&carol).status, 204);

    // 用途隔离：identifier_old 的码不能拿去做 identifier_verify。
    let code = srv.otp_code(&carol.email);
    let r = srv.call(
        Some(&carol),
        "POST",
        "/me/identifier/verify",
        Some(&json!({"provider": "email", "code": code})),
    );
    assert_eq!(r.status, 400, "challenge 的码不能用于验证标识：{}", r.body);
}

#[test]
fn identifier_change_needs_password_and_a_code_from_the_old_channel() {
    let (srv, alice, _bob) = two();
    let put = |body: Value| srv.call(Some(&alice), "PUT", "/me/identifier", Some(&body));

    // 没有验证码：被拒（只有密码不足以改标识）。
    let r = put(
        json!({"provider": "email", "new_value": "evil@home.test", "current_password": PASSWORD, "old_code": "123456"}),
    );
    assert_eq!(r.status, 400);
    srv.call(
        Some(&alice),
        "POST",
        "/me/identifier/challenge",
        Some(&json!({"provider": "email"})),
    );
    let code = srv.otp_code(&alice.email);
    // 有码但密码错：被拒，且码不应因此被消耗。
    let r = put(
        json!({"provider": "email", "new_value": "new@home.test", "current_password": "wrong-password", "old_code": code}),
    );
    assert!(
        r.status == 401 || r.status == 403 || r.status == 400,
        "密码错必须被拒：{} {}",
        r.status,
        r.body
    );
    assert_eq!(srv.get(&alice, "/auth/me").data()["email"], alice.email);
    // 新值格式不对：400。
    let r = put(
        json!({"provider": "email", "new_value": "nope", "current_password": PASSWORD, "old_code": code}),
    );
    assert_eq!(r.status, 400);
    // 删除唯一的标识：被拒（至少保留一个）；这次校验已消耗该码，之后需重新获取。
    let r = srv.call(
        Some(&alice),
        "DELETE",
        "/me/identifier",
        Some(&json!({"provider": "email", "current_password": PASSWORD, "old_code": code})),
    );
    assert!(r.status >= 400, "不能删除最后一个标识：{}", r.body);
    assert_eq!(srv.get(&alice, "/auth/me").data()["email"], alice.email);
    srv.call(
        Some(&alice),
        "POST",
        "/me/identifier/challenge",
        Some(&json!({"provider": "email"})),
    );
    let code = srv.otp_code(&alice.email);

    // 两个因素齐全：成功；新标识未验证；旧标识不能再登录；新标识可登录。
    let r = put(
        json!({"provider": "email", "new_value": "New@Home.test", "current_password": PASSWORD, "old_code": code}),
    );
    assert_eq!(r.status, 200, "{}", r.body);
    let ident = r.data()["identities"]
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["provider"] == "email")
        .unwrap()
        .clone();
    assert_eq!(
        (ident["identifier"].as_str(), ident["verified"].as_bool()),
        (Some("new@home.test"), Some(false))
    );
    let old = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": alice.email, "password": PASSWORD})),
    );
    assert_eq!(old.status, 401);
    let new = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": "new@home.test", "password": PASSWORD})),
    );
    assert_eq!(new.status, 200);
    // 码是一次性的：同一个码不能再用第二次。
    let r = put(
        json!({"provider": "email", "new_value": "again@home.test", "current_password": PASSWORD, "old_code": code}),
    );
    assert_eq!(r.status, 400);

    // 验证新标识：request → verify 置 verified。
    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            "/me/identifier/verify/request",
            Some(&json!({"provider": "email"}))
        )
        .status,
        204
    );
    let vcode = srv.otp_code("new@home.test");
    let r = srv.call(
        Some(&alice),
        "POST",
        "/me/identifier/verify",
        Some(&json!({"provider": "email", "code": vcode})),
    );
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(
        r.data()["identities"]
            .as_array()
            .unwrap()
            .iter()
            .any(|i| i["provider"] == "email" && i["verified"] == true)
    );
    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            "/me/identifier/verify/request",
            Some(&json!({"provider": "email"}))
        )
        .status,
        409,
        "已验证的不能再请求"
    );

    // 新标识若已被他人占用：冲突。
    srv.call(
        Some(&alice),
        "POST",
        "/me/identifier/challenge",
        Some(&json!({"provider": "email"})),
    );
    let code = srv.otp_code("new@home.test");
    let r = put(
        json!({"provider": "email", "new_value": "bob@home.test", "current_password": PASSWORD, "old_code": code}),
    );
    assert_eq!(r.status, 409, "{}", r.body);
}

#[test]
fn profile_name_and_password_changes_apply_immediately() {
    let (srv, alice, _bob) = two();
    let r = srv.call(
        Some(&alice),
        "PATCH",
        "/me",
        Some(&json!({"username": "Alice Zhang"})),
    );
    assert_eq!(
        (r.status, r.data()["username"].as_str()),
        (200, Some("Alice Zhang"))
    );
    assert_eq!(
        srv.call(
            Some(&alice),
            "PATCH",
            "/me",
            Some(&json!({"username": "ab"}))
        )
        .status,
        400
    );

    let bad = srv.call(
        Some(&alice),
        "POST",
        "/me/password",
        Some(&json!({"current_password": "wrong-password", "new_password": "brand-new-password"})),
    );
    assert!(bad.status == 401 || bad.status == 403 || bad.status == 400);
    let short = srv.call(
        Some(&alice),
        "POST",
        "/me/password",
        Some(&json!({"current_password": PASSWORD, "new_password": "short"})),
    );
    assert_eq!(short.status, 400);
    let ok = srv.call(
        Some(&alice),
        "POST",
        "/me/password",
        Some(&json!({"current_password": PASSWORD, "new_password": "brand-new-password"})),
    );
    assert_eq!(ok.status, 200);
    let old = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": alice.email, "password": PASSWORD})),
    );
    assert_eq!(old.status, 401);
    let new = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": alice.email, "password": "brand-new-password"})),
    );
    assert_eq!(new.status, 200);
}

// =====================================================================
// 优先级 4：传输
// =====================================================================

#[test]
fn upload_dedupes_names_and_rename_move_conflicts_are_rejected() {
    let (srv, alice, bob) = two();
    srv.upload(&alice, None, "photo.jpg", b"1");
    let second = srv.upload_raw(&alice, None, "photo.jpg", b"2");
    assert_eq!(second.data()["name"], "photo(1).jpg");
    assert_eq!(
        srv.upload_raw(&alice, None, "photo.jpg", b"3").data()["name"],
        "photo(2).jpg"
    );
    srv.folder(&alice, None, "Docs");
    let d = srv.call(
        Some(&alice),
        "POST",
        "/folders",
        Some(&json!({"name": "Docs"})),
    );
    assert_eq!(d.data()["name"], "Docs(1)");
    // 别的账户的同名不算冲突。
    assert_eq!(
        srv.upload_raw(&bob, None, "photo.jpg", b"b").data()["name"],
        "photo.jpg"
    );

    let id = second.data()["id"].as_str().unwrap();
    let r = srv.call(
        Some(&alice),
        "PATCH",
        &format!("/files/{id}"),
        Some(&json!({"name": "photo.jpg"})),
    );
    assert_eq!(r.status, 409);
    let r = srv.call(
        Some(&alice),
        "PATCH",
        &format!("/files/{id}"),
        Some(&json!({"name": "renamed.jpg"})),
    );
    assert_eq!(
        (r.status, r.data()["name"].as_str()),
        (200, Some("renamed.jpg"))
    );
    for bad in ["", "  ", "a/b", "a\\b"] {
        assert_eq!(
            srv.call(
                Some(&alice),
                "PATCH",
                &format!("/files/{id}"),
                Some(&json!({"name": bad}))
            )
            .status,
            400,
            "{bad:?}"
        );
    }

    // 移动：同名冲突 409；移到自己的子孙 400；成功后位置变化。
    let outer = srv.folder(&alice, None, "Outer");
    let inner = srv.folder(&alice, Some(&outer), "Inner");
    srv.upload(&alice, Some(&outer), "renamed.jpg", b"clash");
    let mv = |id: &str, target: Option<&str>| {
        srv.call(
            Some(&alice),
            "POST",
            &format!("/files/{id}/move"),
            Some(&json!({"target_parent_id": target})),
        )
    };
    assert_eq!(mv(id, Some(&outer)).status, 409);
    assert_eq!(
        mv(&outer, Some(&inner)).status,
        400,
        "资料夹不能移进自己的子孙"
    );
    assert_eq!(mv(&outer, Some(&outer)).status, 400);
    assert_eq!(mv(id, Some(&inner)).status, 200);
    assert_eq!(srv.list(&alice, Some(&inner)).names(), ["renamed.jpg"]);
    assert_eq!(mv(id, Some(&uuid::Uuid::new_v4().to_string())).status, 404);
    assert_eq!(mv(id, None).status, 200);
}

#[test]
fn range_requests_return_206_with_exact_bytes_on_download_and_raw() {
    let (srv, alice, _bob) = two();
    let content: Vec<u8> = (0u8..=99).collect();
    let id = srv.upload(&alice, None, "bytes.bin", &content);

    for tail in ["download", "raw"] {
        let path = format!("/files/{id}/{tail}");
        let range = |h: &str| srv.call_h(Some(&alice), "GET", &path, None, &[("Range", h)]);

        let full = srv.get(&alice, &path);
        assert_eq!(
            (full.status, full.raw.as_slice()),
            (200, content.as_slice())
        );
        assert_eq!(full.header("accept-ranges"), Some("bytes"));
        assert_eq!(full.header("content-length"), Some("100"));
        let disposition = full.header("content-disposition").unwrap_or("");
        assert!(
            disposition.starts_with(if tail == "raw" {
                "inline"
            } else {
                "attachment"
            }),
            "{tail}: {disposition}"
        );

        let r = range("bytes=10-19");
        assert_eq!(
            (r.status, r.raw.as_slice()),
            (206, &content[10..20]),
            "{tail}"
        );
        assert_eq!(r.header("content-range"), Some("bytes 10-19/100"));
        assert_eq!(r.header("content-length"), Some("10"));
        let r = range("bytes=90-");
        assert_eq!((r.status, r.raw.as_slice()), (206, &content[90..]));
        assert_eq!(r.header("content-range"), Some("bytes 90-99/100"));
        let r = range("bytes=-5");
        assert_eq!(
            (r.status, r.raw.as_slice()),
            (206, &content[95..]),
            "后缀 Range"
        );
        assert_eq!(r.header("content-range"), Some("bytes 95-99/100"));
        let r = range("bytes=0-0");
        assert_eq!((r.status, r.raw.as_slice()), (206, &content[..1]));
        // 终点越界被截断到文件末尾。
        let r = range("bytes=95-5000");
        assert_eq!((r.status, r.raw.as_slice()), (206, &content[95..]));
        // 起点越界：416。
        let r = range("bytes=100-");
        assert_eq!(r.status, 416);
        assert_eq!(range("bytes=500-600").status, 416);
    }
    // 文件夹不能下载 / 预览。
    let folder = srv.folder(&alice, None, "D");
    assert_eq!(
        srv.get(&alice, &format!("/files/{folder}/download")).status,
        400
    );
    assert_eq!(srv.get(&alice, &format!("/files/{folder}/raw")).status, 400);
}

#[test]
fn batch_download_streams_zip_and_tar_gz_with_nested_folders() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Trip");
    let sub = srv.folder(&alice, Some(&folder), "Day1");
    srv.upload(&alice, Some(&sub), "a.txt", b"alpha-content-alpha-content");
    srv.upload(&alice, Some(&folder), "b.txt", b"bravo");
    let top = srv.upload(&alice, None, "top.txt", b"top-level");
    let gone = srv.upload(&alice, None, "deleted.txt", b"in-trash");
    srv.delete_file(&alice, &gone);
    srv.upload(&bob, None, "bob.txt", b"bobs");

    let ids = json!([folder, top]);
    let zip = srv.call(
        Some(&alice),
        "POST",
        "/files/download",
        Some(&json!({"ids": ids})),
    );
    assert_eq!(zip.status, 200);
    assert_eq!(zip.header("content-type"), Some("application/zip"));
    assert!(
        zip.header("content-disposition")
            .unwrap()
            .contains("cloud_home_download.zip")
    );
    let mut entries = read_zip(&zip.raw);
    entries.sort();
    let names: Vec<&str> = entries.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(names, ["Trip/Day1/a.txt", "Trip/b.txt", "top.txt"]);
    assert_eq!(entries[0].1, b"alpha-content-alpha-content");
    assert_eq!(entries[2].1, b"top-level");

    let tgz = srv.call(
        Some(&alice),
        "POST",
        "/files/download",
        Some(&json!({"ids": ids, "format": "tar.gz"})),
    );
    assert_eq!(tgz.status, 200);
    assert!(
        tgz.header("content-disposition")
            .unwrap()
            .contains("cloud_home_download.tar.gz")
    );
    let mut archive = tar::Archive::new(flate2::read::GzDecoder::new(tgz.raw.as_slice()));
    let mut got: Vec<(String, Vec<u8>)> = archive
        .entries()
        .unwrap()
        .map(|e| {
            let mut e = e.unwrap();
            let name = e
                .path()
                .unwrap()
                .to_string_lossy()
                .trim_end_matches('/')
                .to_string();
            let mut buf = Vec::new();
            e.read_to_end(&mut buf).unwrap();
            (name, buf)
        })
        .filter(|(_, b)| !b.is_empty())
        .collect();
    got.sort();
    assert_eq!(
        got.iter().map(|(n, _)| n.as_str()).collect::<Vec<_>>(),
        ["Trip/Day1/a.txt", "Trip/b.txt", "top.txt"]
    );
    assert_eq!(got[1].1, b"bravo");

    // 校验：空 ids、只选了回收站里的、未知格式。
    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            "/files/download",
            Some(&json!({"ids": []}))
        )
        .status,
        400
    );
    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            "/files/download",
            Some(&json!({"ids": [gone]}))
        )
        .status,
        404
    );
    assert!(
        srv.call(
            Some(&alice),
            "POST",
            "/files/download",
            Some(&json!({"ids": [top], "format": "rar"}))
        )
        .status
            >= 400
    );
}

/// 读取 ZIP（用中央目录，兼容流式写入的 data descriptor 与 zip64 扩展），返回 (名称, 解压后内容)。
fn read_zip(zip: &[u8]) -> Vec<(String, Vec<u8>)> {
    let u16le = |o: usize| u16::from_le_bytes([zip[o], zip[o + 1]]) as usize;
    let u32le = |o: usize| u32::from_le_bytes(zip[o..o + 4].try_into().unwrap()) as usize;
    let u64le = |o: usize| u64::from_le_bytes(zip[o..o + 8].try_into().unwrap()) as usize;
    let eocd = zip
        .windows(4)
        .rposition(|w| w == b"PK\x05\x06")
        .expect("缺少 ZIP 结尾记录");
    let (mut count, mut pos) = (u16le(eocd + 10), u32le(eocd + 16));
    if let Some(z64) = zip.windows(4).rposition(|w| w == b"PK\x06\x06") {
        (count, pos) = (u64le(z64 + 32), u64le(z64 + 48));
    }
    let mut out = Vec::new();
    for _ in 0..count {
        assert_eq!(&zip[pos..pos + 4], b"PK\x01\x02");
        let method = u16le(pos + 10);
        let (mut comp, nlen, elen, clen, mut local) = (
            u32le(pos + 20),
            u16le(pos + 28),
            u16le(pos + 30),
            u16le(pos + 32),
            u32le(pos + 42),
        );
        let name = String::from_utf8(zip[pos + 46..pos + 46 + nlen].to_vec()).unwrap();
        // zip64 扩展（id 0x0001）：按顺序给出被标成 0xFFFFFFFF 的 原始大小 / 压缩大小 / 偏移。
        let mut extra = pos + 46 + nlen;
        let extra_end = extra + elen;
        let (uncomp_max, comp_max) = (u32le(pos + 24) == 0xFFFF_FFFF, comp == 0xFFFF_FFFF);
        while extra + 4 <= extra_end {
            let (id, len) = (u16le(extra), u16le(extra + 2));
            if id == 1 {
                let mut at = extra + 4;
                if uncomp_max {
                    at += 8;
                }
                if comp_max {
                    comp = u64le(at);
                    at += 8;
                }
                if local == 0xFFFF_FFFF {
                    local = u64le(at);
                }
            }
            extra += 4 + len;
        }
        let data_at = local + 30 + u16le(local + 26) + u16le(local + 28);
        let stored = &zip[data_at..data_at + comp];
        let data = match method {
            0 => stored.to_vec(),
            8 => {
                let mut v = Vec::new();
                flate2::read::DeflateDecoder::new(stored)
                    .read_to_end(&mut v)
                    .unwrap();
                v
            }
            m => panic!("未知压缩方式 {m}"),
        };
        if !name.ends_with('/') {
            out.push((name, data));
        }
        pos += 46 + nlen + elen + clen;
    }
    out
}

#[test]
fn thumbnails_are_jpeg_in_allowed_sizes_and_reject_non_images() {
    let (srv, alice, _bob) = two();
    let img = srv.upload(&alice, None, "pic.png", &png_bytes());
    let txt = srv.upload(&alice, None, "note.txt", b"text");
    let broken = srv.upload(&alice, None, "broken.png", b"not really a png");

    for size in [64, 256, 1024] {
        let r = srv.get(&alice, &format!("/files/{img}/thumbnail?size={size}"));
        assert_eq!(r.status, 200, "size {size}");
        assert_eq!(r.header("content-type"), Some("image/jpeg"));
        assert_eq!(&r.raw[..3], [0xFF, 0xD8, 0xFF], "JPEG 魔数");
        let decoded = image::load_from_memory(&r.raw).unwrap();
        assert!(decoded.width().max(decoded.height()) <= size);
    }
    let default = srv.get(&alice, &format!("/files/{img}/thumbnail"));
    assert_eq!(default.status, 200, "缺省尺寸 256");
    assert_eq!(image::load_from_memory(&default.raw).unwrap().width(), 256);
    // 缓存命中：第二次拿到同样的字节。
    assert_eq!(
        srv.get(&alice, &format!("/files/{img}/thumbnail")).raw,
        default.raw
    );

    for bad in ["size=100", "size=0", "size=99999", "size=abc"] {
        assert_eq!(
            srv.get(&alice, &format!("/files/{img}/thumbnail?{bad}"))
                .status,
            400,
            "{bad}"
        );
    }
    assert_eq!(
        srv.get(&alice, &format!("/files/{txt}/thumbnail")).status,
        400,
        "非图片"
    );
    assert_eq!(
        srv.get(&alice, &format!("/files/{broken}/thumbnail"))
            .status,
        400,
        "解不开的图片"
    );
    // 文件进了回收站后缩略图也不可取。
    srv.delete_file(&alice, &img);
    assert_eq!(
        srv.get(&alice, &format!("/files/{img}/thumbnail")).status,
        404
    );
}

// =====================================================================
// 分享链接
// =====================================================================

#[test]
fn public_share_lifecycle_view_download_range_count_expiry_and_revoke() {
    let (srv, alice, _bob) = two();
    let file = srv.upload(&alice, None, "photo.txt", b"0123456789");
    let share = srv.share(&alice, &file, json!({}));
    let token = share["token"].as_str().unwrap();
    assert!(
        share["url"]
            .as_str()
            .unwrap()
            .ends_with(&format!("/api/v1/public/shares/{token}"))
    );
    assert!(share["recipients"].as_array().unwrap().is_empty());

    // 匿名可看信息（含分享者名）并下载，支持 Range，且每次下载 +1 访问数。
    let info = srv.call(None, "GET", &format!("/public/shares/{token}"), None);
    assert_eq!(
        (
            info.data()["name"].as_str(),
            info.data()["shared_by"].as_str()
        ),
        (Some("photo.txt"), Some("alice"))
    );
    let dl = srv.call(
        None,
        "GET",
        &format!("/public/shares/{token}/download"),
        None,
    );
    assert_eq!(
        (dl.status, dl.raw.as_slice()),
        (200, b"0123456789".as_slice())
    );
    let part = srv.call_h(
        None,
        "GET",
        &format!("/public/shares/{token}/download"),
        None,
        &[("Range", "bytes=2-4")],
    );
    assert_eq!((part.status, part.raw.as_slice()), (206, b"234".as_slice()));
    assert_eq!(part.header("content-range"), Some("bytes 2-4/10"));
    assert_eq!(srv.get(&alice, "/shares").items()[0]["access_count"], 2);

    // 公开链接不暴露账户内其它端点：用 token 当文件 id 没有任何意义。
    assert_eq!(
        srv.call(None, "GET", &format!("/files/{token}"), None)
            .status,
        401
    );

    // 撤销：立即 404。
    let sid = share["id"].as_str().unwrap();
    assert_eq!(
        srv.call(Some(&alice), "DELETE", &format!("/shares/{sid}"), None)
            .status,
        200
    );
    assert_eq!(
        srv.call(None, "GET", &format!("/public/shares/{token}"), None)
            .status,
        404
    );
    assert_eq!(
        srv.call(
            None,
            "GET",
            &format!("/public/shares/{token}/download"),
            None
        )
        .status,
        404
    );
    assert_eq!(
        srv.call(Some(&alice), "DELETE", &format!("/shares/{sid}"), None)
            .status,
        200,
        "重复撤销不应出错"
    );
}

#[test]
fn share_expiry_gives_410() {
    let (srv, alice, _bob) = two();
    let file = srv.upload(&alice, None, "doc.txt", b"doc");

    let expired = srv.share(&alice, &file, json!({"expires_at": "2000-01-01T00:00:00Z"}));
    let t = expired["token"].as_str().unwrap();
    assert_eq!(
        srv.call(None, "GET", &format!("/public/shares/{t}"), None)
            .status,
        410
    );
    assert_eq!(
        srv.call(None, "GET", &format!("/public/shares/{t}/download"), None)
            .status,
        410
    );

    let future = (chrono::Utc::now() + chrono::Duration::days(1)).to_rfc3339();
    let valid = srv.share(&alice, &file, json!({"expires_at": future}));
    assert_eq!(
        srv.call(
            None,
            "GET",
            &format!(
                "/public/shares/{}/download",
                valid["token"].as_str().unwrap()
            ),
            None
        )
        .status,
        200
    );

    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            "/shares",
            Some(&json!({"file_id": file, "expires_at": "tomorrow"}))
        )
        .status,
        400
    );
    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            "/shares",
            Some(&json!({"file_id": uuid::Uuid::new_v4().to_string()}))
        )
        .status,
        404
    );
}

#[test]
fn public_share_stops_working_when_the_file_is_trashed_or_the_owner_is_deactivated() {
    let (srv, alice, _bob) = two();
    let file = srv.upload(&alice, None, "doc.txt", b"doc");
    let t = srv.share(&alice, &file, json!({}))["token"]
        .as_str()
        .unwrap()
        .to_string();
    let url = format!("/public/shares/{t}/download");
    assert_eq!(srv.call(None, "GET", &url, None).status, 200);

    srv.delete_file(&alice, &file);
    assert_eq!(
        srv.call(None, "GET", &url, None).status,
        404,
        "文件在回收站里，分享不应再可下载"
    );
    let tid = srv.trash_id(&alice, &file);
    srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(
        srv.call(None, "GET", &url, None).status,
        200,
        "还原后分享恢复"
    );

    srv.admin("/admin/users/delete", &json!({"identifier": alice.email}));
    let r = srv.call(None, "GET", &url, None);
    assert_eq!(r.status, 404, "账户被停用后其公开分享不应继续提供文件");
}

#[test]
fn share_notifications_reach_only_the_recipient_over_sse() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    let carol = srv.signup("carol");
    let mut bob_stream = srv.events(&bob);
    let mut carol_stream = srv.events(&carol);
    let file = srv.upload(&alice, None, "f.txt", b"x");

    let share = srv.share(&alice, &file, json!({"recipient_ids": [bob.id]}));
    let sid = share["id"].as_str().unwrap();
    let got = bob_stream.wait_for("share.received", |d| d["share_id"] == sid);
    assert!(got.is_some(), "收件人没收到 share.received");
    assert!(
        !carol_stream.sees("share.received", Duration::from_secs(1)),
        "无关账户收到了分享通知"
    );

    srv.call(Some(&alice), "DELETE", &format!("/shares/{sid}"), None);
    assert!(
        bob_stream
            .wait_for("share.revoked", |d| d["share_id"] == sid)
            .is_some()
    );
    assert!(!carol_stream.sees("share.revoked", Duration::from_secs(1)));
}

// =====================================================================
// 补充（R-030 第二轮）：收件人越权、回收站可达性、恶意文件名、令牌伪造、Range 边界、
// 批量下载入参、管理员列表泄露、SSE 变更种类
// =====================================================================

/// 站内定向分享只给「通过分享路径读取」的权利：收件人拿到文件 / 资料夹 id 后，
/// 不能用属主端点读、改、移、删、再分享、批量下载或搜索到它们。
#[test]
fn a_share_recipient_gets_no_owner_level_access_to_the_shared_items() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Shared");
    let inside = srv.upload(&alice, Some(&folder), "inside.txt", b"inside-secret");
    let image = srv.upload(&alice, None, "pic.png", &png_bytes());
    srv.share(&alice, &folder, json!({"recipient_ids": [bob.id]}));
    srv.share(&alice, &image, json!({"recipient_ids": [bob.id]}));

    // 前提：收件人确实能经分享路径读到（否则下面的 404 什么也证明不了）。
    assert_eq!(srv.get(&bob, "/shares/received").items().len(), 2);

    let ghost = uuid::Uuid::new_v4().to_string();
    for id in [&folder, &inside, &image] {
        for (method, tail, body) in [
            ("GET", "", None),
            ("GET", "/download", None),
            ("GET", "/raw", None),
            ("GET", "/thumbnail", None),
            ("PATCH", "", Some(json!({"name": "hijacked"}))),
            ("POST", "/move", Some(json!({"target_parent_id": null}))),
            ("DELETE", "", None),
        ] {
            let r = srv.call(
                Some(&bob),
                method,
                &format!("/files/{id}{tail}"),
                body.as_ref(),
            );
            let g = srv.call(
                Some(&bob),
                method,
                &format!("/files/{ghost}{tail}"),
                body.as_ref(),
            );
            assert_eq!(
                r.status, 404,
                "收件人 {method} /files/{id}{tail}: {}",
                r.body
            );
            assert_eq!(
                r.body, g.body,
                "收件人 {method} {tail}：与不存在的 id 响应不同"
            );
        }
        // 不能把别人的东西再分享出去（含公开链接）。
        let r = srv.call(Some(&bob), "POST", "/shares", Some(&json!({"file_id": id})));
        assert_eq!(r.status, 404, "收件人转分享 {id}: {}", r.body);
    }
    assert_eq!(srv.list(&bob, Some(&folder)).status, 404);
    let r = srv.call(
        Some(&bob),
        "POST",
        "/files/download",
        Some(&json!({"ids": [inside], "format": "zip"})),
    );
    assert_eq!(r.status, 404);
    assert!(srv.get(&bob, "/search?q=inside").items().is_empty());
    assert!(srv.get(&bob, "/search?q=pic").items().is_empty());
    assert!(srv.list(&bob, None).items().is_empty());

    // 属主的东西原封未动。
    assert_eq!(srv.list(&alice, Some(&folder)).names(), ["inside.txt"]);
    assert_eq!(
        srv.get(&alice, &format!("/files/{inside}/download")).raw,
        b"inside-secret"
    );
    assert_eq!(srv.get(&alice, "/shares").items().len(), 2);
}

/// 进了回收站的东西：本人和外人都读不到、下不了、搜不到、建不了分享；还原后一切恢复。
#[test]
fn trashed_items_are_unreachable_unshareable_and_unsearchable_until_restored() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Box");
    let inside = srv.upload(&alice, Some(&folder), "needle.txt", b"in-the-box");
    let image = srv.upload(&alice, None, "needle.png", &png_bytes());
    srv.delete_file(&alice, &folder);
    srv.delete_file(&alice, &image);

    for who in [&alice, &bob] {
        for id in [&folder, &inside, &image] {
            for tail in ["", "/download", "/raw", "/thumbnail"] {
                let r = srv.get(who, &format!("/files/{id}{tail}"));
                assert_eq!(r.status, 404, "{} 读回收站里的 {id}{tail}", who.email);
            }
        }
        assert!(
            srv.get(who, "/search?q=needle").items().is_empty(),
            "{}",
            who.email
        );
    }
    assert_eq!(srv.list(&alice, Some(&folder)).status, 404);
    for id in [&folder, &inside, &image] {
        let r = srv.call(
            Some(&alice),
            "POST",
            "/shares",
            Some(&json!({"file_id": id})),
        );
        assert_eq!(r.status, 404, "给回收站里的 {id} 建分享：{}", r.body);
    }
    let r = srv.call(
        Some(&alice),
        "POST",
        "/files/download",
        Some(&json!({"ids": [image], "format": "zip"})),
    );
    assert_eq!(r.status, 404, "批量下载回收站里的东西");
    // 二次删除同一个东西：404，回收站不重复。
    assert_eq!(
        srv.call(Some(&alice), "DELETE", &format!("/files/{image}"), None)
            .status,
        404
    );
    assert_eq!(srv.get(&alice, "/trash").items().len(), 2);

    // 还原：整棵子树回来，内容完好。
    let t = srv.trash_id(&alice, &folder);
    let r = srv.call(Some(&alice), "POST", &format!("/trash/{t}/restore"), None);
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(
        srv.get(&alice, &format!("/files/{inside}/download")).raw,
        b"in-the-box"
    );
    assert_eq!(srv.get(&alice, "/search?q=needle").items().len(), 1);
    // 已还原的条目再还原：404。
    assert_eq!(
        srv.call(Some(&alice), "POST", &format!("/trash/{t}/restore"), None)
            .status,
        404
    );
}

/// 恶意或古怪的文件名：绝不能写出账户目录；点文件与无扩展名文件的重名也要得到 `(1)`。
#[test]
fn hostile_upload_names_stay_inside_the_account_and_odd_names_still_dedupe() {
    let (srv, alice, _bob) = two();
    for name in [
        "../../escape.txt",
        "..\\..\\escape2.txt",
        "/etc/escape3.txt",
        "..",
        ".",
    ] {
        let r = srv.upload_raw(&alice, None, name, b"payload");
        assert!(
            r.status == 400
                || (r.status == 201 && !r.data()["name"].as_str().unwrap().contains(['/', '\\'])),
            "{name:?} -> {} {}",
            r.status,
            r.body
        );
    }
    let user_root = srv.dir.join("drive/cloud_home_data/users").join(&alice.id);
    for f in srv.disk_files() {
        assert!(
            f.starts_with(&user_root),
            "文件写到了账户目录之外：{}",
            f.display()
        );
    }
    let mut everything = Vec::new();
    walk(&srv.dir.join("drive"), &mut everything);
    assert!(
        everything
            .iter()
            .all(|p| !p.to_string_lossy().contains("escape")),
        "目录穿越：{everything:?}"
    );

    for name in ["README", ".env", "archive.tar.gz", "名字 with spaces.txt"] {
        assert_eq!(
            srv.upload_raw(&alice, None, name, b"1").data()["name"],
            name
        );
        let again = srv.upload_raw(&alice, None, name, b"2");
        let second = again.data()["name"].as_str().unwrap();
        assert!(
            second.contains("(1)") && second != name,
            "{name} -> {second}"
        );
    }
    // 空文件可以上传、下载回来仍是空的。
    let empty = srv.upload(&alice, None, "empty.bin", b"");
    let r = srv.get(&alice, &format!("/files/{empty}/download"));
    assert_eq!((r.status, r.raw.len()), (200, 0));
    // 没有 file 字段：400，不留任何条目。
    let before = srv.list(&alice, None).items().len();
    let r = srv.send(
        "POST",
        "/files/upload",
        &[
            ("Authorization".into(), format!("Bearer {}", alice.token)),
            ("Content-Type".into(), format!("multipart/form-data; boundary={BOUNDARY}")),
        ],
        format!("--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"other\"\r\n\r\nx\r\n--{BOUNDARY}--\r\n").as_bytes(),
    );
    assert_eq!(r.status, 400, "{}", r.body);
    assert_eq!(srv.list(&alice, None).items().len(), before);
}

/// 令牌伪造：过期、别的密钥、alg=none、指向不存在账户的令牌一律 401；
/// 同一个密钥签出的有效令牌则可用（证明测试能区分）。
#[test]
fn expired_foreign_keyed_none_alg_and_unknown_subject_tokens_are_rejected() {
    let (srv, alice, _bob) = two();
    let now = chrono::Utc::now().timestamp();
    let sid = srv.get(&alice, "/me/sessions").items()[0]["id"]
        .as_str()
        .unwrap()
        .to_string();
    let sign_with = |sub: &str, sid: &str, exp: i64, secret: &str| {
        jsonwebtoken::encode(
            &jsonwebtoken::Header::new(jsonwebtoken::Algorithm::HS256),
            &json!({"sub": sub, "sid": sid, "exp": exp}),
            &jsonwebtoken::EncodingKey::from_secret(secret.as_bytes()),
        )
        .unwrap()
    };
    let sign = |sub: &str, exp: i64, secret: &str| sign_with(sub, &sid, exp, secret);
    let as_acct = |token: String| Acct {
        id: String::new(),
        token,
        email: String::new(),
    };
    let status = |token: String| srv.get(&as_acct(token), "/auth/me").status;

    assert_eq!(
        status(sign(&alice.id, now + 3600, "jwt-secret-for-api-tests")),
        200
    );
    assert_eq!(
        status(sign(&alice.id, now - 3600, "jwt-secret-for-api-tests")),
        401,
        "过期"
    );
    assert_eq!(
        status(sign(&alice.id, now + 3600, "some-other-secret")),
        401,
        "别的密钥"
    );
    assert_eq!(
        status(sign(
            &uuid::Uuid::new_v4().to_string(),
            now + 3600,
            "jwt-secret-for-api-tests"
        )),
        401,
        "不存在的账户"
    );
    assert_eq!(
        status(sign_with(
            &alice.id,
            &uuid::Uuid::new_v4().to_string(),
            now + 3600,
            "jwt-secret-for-api-tests"
        )),
        401,
        "签名有效但会话不存在"
    );
    let b64 = |s: &str| {
        use base64::Engine;
        base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(s)
    };
    let none = format!(
        "{}.{}.",
        b64(r#"{"alg":"none","typ":"JWT"}"#),
        b64(&json!({"sub": alice.id, "sid": sid, "exp": now + 3600}).to_string())
    );
    assert_eq!(status(none), 401, "alg=none");
    // 登录失败对「账户不存在」与「密码错误」给出同样的回答，不泄露账户是否存在。
    let wrong = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": alice.email, "password": "nope-nope-nope"})),
    );
    let ghost = srv.call(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": "ghost@home.test", "password": "nope-nope-nope"})),
    );
    assert_eq!((wrong.status, ghost.status), (401, 401));
    assert_eq!(wrong.body, ghost.body);
}

/// Range 边界：无法解析的头与反向区间给出完整内容或 416，绝不是错误的字节；
/// 空文件、收件人通道、公开分享也遵守。
#[test]
fn malformed_ranges_never_return_wrong_bytes() {
    let (srv, alice, bob) = two();
    let content: Vec<u8> = (0u8..50).collect();
    let id = srv.upload(&alice, None, "r.bin", &content);
    let path = format!("/files/{id}/raw");
    for header in [
        "bytes=abc",
        "bytes=5-2",
        "items=0-5",
        "bytes=",
        "bytes=0-5,10-15",
        "bytes=-0",
    ] {
        let r = srv.call_h(Some(&alice), "GET", &path, None, &[("Range", header)]);
        assert!(
            (r.status == 200 && r.raw == content) || r.status == 416,
            "Range {header:?} -> {} {} 字节",
            r.status,
            r.raw.len()
        );
    }
    // 后缀比文件长：整个文件（206 或 200 均可，但字节必须是全部）。
    let r = srv.call_h(
        Some(&alice),
        "GET",
        &path,
        None,
        &[("Range", "bytes=-9999")],
    );
    assert!(
        matches!(r.status, 200 | 206) && r.raw == content,
        "{}",
        r.status
    );

    // 收件人通道也支持 Range，且给出的是对的字节。
    srv.share(&alice, &id, json!({"recipient_ids": [bob.id]}));
    let sid = srv.get(&bob, "/shares/received").items()[0]["id"]
        .as_str()
        .unwrap()
        .to_string();
    let r = srv.call_h(
        Some(&bob),
        "GET",
        &format!("/shares/received/{sid}/files/{id}/raw"),
        None,
        &[("Range", "bytes=10-19")],
    );
    assert_eq!((r.status, r.raw.as_slice()), (206, &content[10..20]));

    // 空文件：任何 Range 都不会得到字节。
    let empty = srv.upload(&alice, None, "empty.bin", b"");
    let r = srv.call_h(
        Some(&alice),
        "GET",
        &format!("/files/{empty}/raw"),
        None,
        &[("Range", "bytes=0-0")],
    );
    assert!(r.raw.is_empty(), "空文件返回了 {} 字节", r.raw.len());
}

/// 批量下载的入参校验：空列表、非法格式、重复 id、回收站里的 id 都要得到干净的 4xx，
/// 且不会产生半截压缩包。（JSON 解析类错误不是 JSON 信封，见 plan/BUGS.md B-002。）
#[test]
fn batch_download_rejects_bad_input_cleanly() {
    let (srv, alice, _bob) = two();
    let a = srv.upload(&alice, None, "a.txt", b"aaa");
    let gone = srv.upload(&alice, None, "gone.txt", b"ggg");
    srv.delete_file(&alice, &gone);
    let post = |body: Value| srv.call(Some(&alice), "POST", "/files/download", Some(&body));

    for body in [
        json!({"ids": [], "format": "zip"}),
        json!({"ids": [a], "format": "rar"}),
        json!({"ids": ["not-a-uuid"], "format": "zip"}),
        json!({"format": "zip"}),
    ] {
        let r = post(body.clone());
        assert!(
            (400..500).contains(&r.status),
            "{body} -> {} {}",
            r.status,
            r.body
        );
    }
    assert_eq!(post(json!({"ids": [gone], "format": "zip"})).status, 404);
    assert_eq!(
        post(json!({"ids": [a, gone], "format": "tar.gz"})).status,
        404
    );
    // 重复 id 不会让同一文件在压缩包里出现两次。
    let r = post(json!({"ids": [a, a], "format": "zip"}));
    assert_eq!(r.status, 200);
    let entries = read_zip(&r.raw);
    assert_eq!(entries, [("a.txt".to_string(), b"aaa".to_vec())]);
}

/// 管理员列表不泄露密码哈希、令牌或验证码；软删除只是停用：磁盘上的字节原样保留。
#[test]
fn admin_listing_leaks_no_secrets_and_soft_delete_keeps_the_bytes() {
    let (srv, alice, _bob) = two();
    srv.upload(&alice, None, "keep.txt", b"keep-me");
    let list = srv.call_h(
        None,
        "GET",
        "/admin/users",
        None,
        &[("X-Admin-Password", ADMIN_PW)],
    );
    assert_eq!(list.status, 200);
    let text = list.body.to_string();
    for forbidden in ["argon2", "password_hash", &alice.token, "jwt-secret"] {
        assert!(!text.contains(forbidden), "管理员列表含 {forbidden}");
    }
    let before = srv.disk_files();
    assert_eq!(before.len(), 1);
    assert_eq!(
        srv.admin("/admin/users/delete", &json!({"identifier": alice.email}))
            .status,
        200
    );
    assert_eq!(srv.disk_files(), before, "软删除不得动磁盘上的文件");
    // 已停用账户的邮箱不能被别人重新注册去「接管」。
    let r = srv.call(
        None,
        "POST",
        "/auth/register",
        Some(&json!({"username": "alice2", "password": PASSWORD, "email": alice.email})),
    );
    assert_eq!(r.status, 409, "{}", r.body);
    assert_eq!(
        srv.admin("/admin/users/restore", &json!({"identifier": alice.email}))
            .status,
        200
    );
    assert_eq!(srv.get(&alice, "/files").names(), ["keep.txt"]);
}

/// SSE 覆盖每一种变更：重命名、移动、还原、永久删除都只通知所有者，并附带 usage。
#[test]
fn sse_reports_rename_move_restore_and_purge_to_the_owner_only() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Dir");
    let file = srv.upload(&alice, None, "one.txt", b"12345");
    let mut a = srv.events(&alice);
    let mut b = srv.events(&bob);
    assert_eq!(a.next(Duration::from_secs(5)).unwrap().0, "usage");
    assert_eq!(b.next(Duration::from_secs(5)).unwrap().0, "usage");

    srv.call(
        Some(&alice),
        "PATCH",
        &format!("/files/{file}"),
        Some(&json!({"name": "two.txt"})),
    );
    let ev = a.wait_for("files", |d| {
        d["kind"] == "updated" || d["kind"] == "renamed"
    });
    assert!(ev.is_some(), "没收到重命名事件");
    srv.call(
        Some(&alice),
        "POST",
        &format!("/files/{file}/move"),
        Some(&json!({"target_parent_id": folder})),
    );
    assert!(
        a.wait_for("files", |d| d["file"]["id"] == file).is_some(),
        "没收到移动事件"
    );
    srv.delete_file(&alice, &file);
    let t = srv.trash_id(&alice, &file);
    assert!(a.wait_for("files", |d| d["kind"] == "deleted").is_some());
    srv.call(Some(&alice), "POST", &format!("/trash/{t}/restore"), None);
    assert!(
        a.wait_for("files", |d| d["kind"] == "created"
            || d["kind"] == "restored")
            .is_some(),
        "没收到还原事件"
    );
    assert!(
        a.wait_for("usage", |d| d["used_bytes"] == 5).is_some(),
        "还原后 usage 应回到 5"
    );
    srv.delete_file(&alice, &file);
    let t = srv.trash_id(&alice, &file);
    srv.call(Some(&alice), "DELETE", &format!("/trash/{t}"), None);
    assert!(
        a.wait_for("usage", |d| d["trashed_bytes"] == 0 && d["used_bytes"] == 0)
            .is_some(),
        "永久删除后 usage 应清零"
    );

    assert!(
        !b.sees("files", Duration::from_secs(2)),
        "事件泄露给了别的账户"
    );
}

/// 探针（B-002 的取证）：各端点遇到坏 JSON 时的响应。只断言「不是 5xx、不改状态」，
/// 响应格式的缺陷记在 plan/BUGS.md。
#[test]
fn malformed_json_bodies_are_client_errors_and_change_nothing() {
    let (srv, alice, _bob) = two();
    for (method, path) in [
        ("POST", "/folders"),
        ("POST", "/shares"),
        ("POST", "/files/download"),
        ("PATCH", "/me"),
        ("POST", "/me/password"),
    ] {
        for payload in ["{not json", "[]", "{\"name\": 5}"] {
            let r = srv.send(
                method,
                path,
                &[
                    ("Authorization".into(), format!("Bearer {}", alice.token)),
                    ("Content-Type".into(), "application/json".into()),
                ],
                payload.as_bytes(),
            );
            let want = if payload == "{not json" {
                ("INVALID_JSON", 400)
            } else {
                ("INVALID_BODY", 422)
            };
            assert_eq!(
                (r.code(), r.status),
                want,
                "{method} {path} {payload}: {}",
                r.status
            );
            assert!(
                r.header("content-type")
                    .is_some_and(|c| c.starts_with("application/json")),
                "{method} {path} {payload}: {:?}",
                r.header("content-type")
            );
            assert!(r.body["error"]["message"].is_string());
        }
        // 缺少 Content-Type：415 信封
        let r = srv.send(
            method,
            path,
            &[("Authorization".into(), format!("Bearer {}", alice.token))],
            b"{}",
        );
        assert_eq!((r.code(), r.status), ("UNSUPPORTED_MEDIA_TYPE", 415));
    }
    assert!(srv.list(&alice, None).items().is_empty());
    assert!(srv.get(&alice, "/shares").items().is_empty());
    assert_eq!(srv.get(&alice, "/auth/me").data()["username"], "alice");
}

/// 注册不做归属校验，但登记的标识一律以未验证落库；验证码只能由持有该标识的账户确认，
/// 他人拿到码也无法替别人的账户置 verified。
#[test]
fn registered_identifier_is_unverified_until_the_owner_confirms_the_code() {
    let (srv, alice, bob) = two();
    let verified = |who: &Acct| {
        srv.get(who, "/auth/me").data()["identities"]
            .as_array()
            .unwrap()
            .iter()
            .any(|i| i["provider"] == "email" && i["verified"] == true)
    };
    assert!(!verified(&alice), "新注册的邮箱必须是未验证");

    let r = srv.call(
        Some(&alice),
        "POST",
        "/me/identifier/verify/request",
        Some(&json!({"provider": "email"})),
    );
    assert_eq!(r.status, 204);
    let code = srv.otp_code(&alice.email);

    // bob 拿到 alice 的码也只会作用于 bob 自己的邮箱：校验失败，alice 仍未验证。
    let r = srv.call(
        Some(&bob),
        "POST",
        "/me/identifier/verify",
        Some(&json!({"provider": "email", "code": code})),
    );
    assert_eq!(r.status, 400);
    assert!(!verified(&alice) && !verified(&bob));

    let r = srv.call(
        Some(&alice),
        "POST",
        "/me/identifier/verify",
        Some(&json!({"provider": "email", "code": code})),
    );
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(verified(&alice) && !verified(&bob));
}

// =====================================================================
// 照片流（R-077）
// =====================================================================

/// 带 EXIF DateTimeOriginal 的最小 JPEG（`date` 形如 `2019:07:01 12:30:45`）。
fn jpeg_with_exif(date: &str) -> Vec<u8> {
    let img = image::RgbImage::from_pixel(40, 20, image::Rgb([9, 9, 9]));
    let mut jpg = Cursor::new(Vec::new());
    img.write_to(&mut jpg, image::ImageFormat::Jpeg).unwrap();
    let jpg = jpg.into_inner();
    let mut tiff: Vec<u8> = b"MM\0\x2A\0\0\0\x08".to_vec();
    tiff.extend([
        0, 1, 0x87, 0x69, 0, 4, 0, 0, 0, 1, 0, 0, 0, 0x1A, 0, 0, 0, 0,
    ]);
    tiff.extend([
        0, 1, 0x90, 0x03, 0, 2, 0, 0, 0, 20, 0, 0, 0, 0x2C, 0, 0, 0, 0,
    ]);
    tiff.extend(date.as_bytes());
    tiff.push(0);
    let mut app1 = b"Exif\0\0".to_vec();
    app1.extend(tiff);
    let mut out = vec![0xFF, 0xD8, 0xFF, 0xE1];
    out.extend(((app1.len() + 2) as u16).to_be_bytes());
    out.extend(app1);
    out.extend(&jpg[2..]);
    out
}

fn photo_names(r: &Resp) -> Vec<String> {
    r.items()
        .iter()
        .map(|i| i["name"].as_str().unwrap().to_string())
        .collect()
}

/// 沿 `next_cursor` 翻完整个照片流，返回按顺序的文件名。
fn all_photo_names(srv: &Server, who: &Acct, query: &str, limit: usize) -> Vec<String> {
    let mut names = Vec::new();
    let mut cursor: Option<String> = None;
    loop {
        let mut path = format!("/photos?limit={limit}{query}");
        if let Some(c) = &cursor {
            path.push_str(&format!("&cursor={c}"));
        }
        let r = srv.get(who, &path);
        assert_eq!(r.status, 200, "{path}: {}", r.body);
        names.extend(photo_names(&r));
        match r.data()["next_cursor"].as_str() {
            Some(c) => cursor = Some(c.to_string()),
            None => return names,
        }
    }
}

#[test]
fn photos_list_only_own_non_trashed_images_and_never_leak_across_accounts() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Trips");
    let sub = srv.folder(&alice, Some(&folder), "2025");
    srv.upload(&alice, None, "root.png", &png_bytes());
    srv.upload(&alice, Some(&sub), "deep.png", &png_bytes());
    srv.upload(&alice, None, "note.txt", b"text");
    srv.upload(&alice, None, "clip.mp4", b"not a real video");
    let gone = srv.upload(&alice, None, "gone.png", &png_bytes());
    srv.upload(&bob, None, "bobs-secret.png", &png_bytes());

    let r = srv.get(&alice, "/photos");
    assert_eq!(r.status, 200);
    let mut names = photo_names(&r);
    names.sort();
    assert_eq!(
        names,
        ["deep.png", "gone.png", "root.png"],
        "只含图片，无文件夹/文本/视频"
    );
    let deep = r.items().iter().find(|i| i["name"] == "deep.png").unwrap();
    assert_eq!(deep["folder_path"], "Trips/2025");
    assert_eq!(deep["folder_id"], sub);
    assert!(
        deep.get("parent_id").is_none(),
        "parent_id 已改名为 folder_id"
    );
    assert_eq!(deep["taken_source"], "mtime");
    assert_eq!(
        (deep["width"].as_i64(), deep["height"].as_i64()),
        (Some(300), Some(200))
    );
    assert!(deep["taken_at"].as_str().unwrap().ends_with('Z'));
    assert!(deep["size_bytes"].as_i64().unwrap() > 0);
    let root = r.items().iter().find(|i| i["name"] == "root.png").unwrap();
    assert_eq!(root["folder_path"], "");

    // 回收站里的照片消失，还原后回来。
    srv.delete_file(&alice, &gone);
    assert!(!photo_names(&srv.get(&alice, "/photos")).contains(&"gone.png".to_string()));
    let tid = srv.trash_id(&alice, &gone);
    assert_eq!(
        srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None)
            .status,
        200
    );
    assert!(photo_names(&srv.get(&alice, "/photos")).contains(&"gone.png".to_string()));

    // 整个资料夹进回收站：其子树里的照片一并消失。
    srv.delete_file(&alice, &folder);
    let mut names = photo_names(&srv.get(&alice, "/photos"));
    names.sort();
    assert_eq!(names, ["gone.png", "root.png"]);

    // 隔离：Bob 只看到自己的；Alice 的资料夹 id 对 Bob 是 404；Alice 的游标拿给 Bob 也不泄露。
    assert_eq!(photo_names(&srv.get(&bob, "/photos")), ["bobs-secret.png"]);
    assert_eq!(srv.get(&bob, &format!("/photos?folder={sub}")).status, 404);
    let page = srv.get(&alice, "/photos?limit=1");
    let cursor = page.data()["next_cursor"].as_str().unwrap();
    let r = srv.get(&bob, &format!("/photos?cursor={cursor}"));
    assert!(photo_names(&r).iter().all(|n| n == "bobs-secret.png"));
    assert_eq!(srv.call(None, "GET", "/photos", None).status, 401);
}

#[test]
fn photos_are_ordered_by_exif_then_mtime_and_pagination_stays_stable_while_adding() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    srv.upload(
        &alice,
        None,
        "d2020.jpg",
        &jpeg_with_exif("2020:01:01 10:00:00"),
    );
    srv.upload(
        &alice,
        None,
        "d2099.jpg",
        &jpeg_with_exif("2099:12:31 23:59:59"),
    );
    srv.upload(
        &alice,
        None,
        "d2001.jpg",
        &jpeg_with_exif("2001:02:03 04:05:06"),
    );
    // 没有 EXIF：用文件修改时间（刚上传 = 现在），介于 2020 与 2099 之间。
    srv.upload(&alice, None, "plain.png", &png_bytes());
    srv.upload(
        &alice,
        None,
        "d2010.jpg",
        &jpeg_with_exif("2010:05:05 05:05:05"),
    );

    let expected = [
        "d2099.jpg",
        "plain.png",
        "d2020.jpg",
        "d2010.jpg",
        "d2001.jpg",
    ];
    assert_eq!(all_photo_names(&srv, &alice, "", 100), expected);
    assert_eq!(
        all_photo_names(&srv, &alice, "", 2),
        expected,
        "分页与整页顺序一致"
    );

    let r = srv.get(&alice, "/photos");
    assert_eq!(r.items()[0]["taken_at"], "2099-12-31T23:59:59Z");
    assert!(r.data()["next_cursor"].is_null(), "最后一页无游标");

    // 翻到第二页前先新增一张最新的：已有的页不错位、不重复、不漏。
    let p1 = srv.get(&alice, "/photos?limit=2");
    assert_eq!(photo_names(&p1), ["d2099.jpg", "plain.png"]);
    srv.upload(
        &alice,
        None,
        "newest.jpg",
        &jpeg_with_exif("2100:01:01 00:00:00"),
    );
    let cur = p1.data()["next_cursor"].as_str().unwrap();
    let p2 = srv.get(&alice, &format!("/photos?limit=2&cursor={cur}"));
    assert_eq!(photo_names(&p2), ["d2020.jpg", "d2010.jpg"]);
    assert_eq!(
        photo_names(&srv.get(&alice, "/photos?limit=1")),
        ["newest.jpg"]
    );

    assert_eq!(srv.get(&alice, "/photos?cursor=garbage").status, 400);
    assert_eq!(
        srv.get(&alice, "/photos?limit=0").items().len(),
        1,
        "limit 被夹到 1"
    );
}

#[test]
fn photos_filters_by_date_and_folder_and_rejects_bad_input() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let trips = srv.folder(&alice, None, "Trips");
    let sub = srv.folder(&alice, Some(&trips), "2025");
    let other = srv.folder(&alice, None, "Other");
    srv.upload(
        &alice,
        Some(&trips),
        "a.jpg",
        &jpeg_with_exif("2024:03:10 08:00:00"),
    );
    srv.upload(
        &alice,
        Some(&sub),
        "b.jpg",
        &jpeg_with_exif("2024:03:11 23:59:59"),
    );
    srv.upload(
        &alice,
        Some(&other),
        "c.jpg",
        &jpeg_with_exif("2024:03:12 00:00:00"),
    );
    srv.upload(
        &alice,
        None,
        "d.jpg",
        &jpeg_with_exif("2023:01:01 00:00:00"),
    );
    let note = srv.upload(&alice, None, "n.txt", b"x");

    let q = |s: &str| all_photo_names(&srv, &alice, s, 100);
    assert_eq!(
        q("&from=2024-03-11&to=2024-03-11"),
        ["b.jpg"],
        "from/to 含当天整天"
    );
    assert_eq!(q("&from=2024-03-11"), ["c.jpg", "b.jpg"]);
    assert_eq!(q("&to=2024-03-10"), ["a.jpg", "d.jpg"]);
    assert_eq!(
        q(&format!("&folder={trips}")),
        ["b.jpg", "a.jpg"],
        "含子资料夹"
    );
    assert_eq!(q(&format!("&folder={sub}")), ["b.jpg"]);
    assert_eq!(
        q(&format!("&folder={trips}&from=2024-03-11")),
        ["b.jpg"],
        "筛选可组合"
    );

    for bad in ["from=yesterday", "to=2024-13-01", &format!("folder={note}")] {
        assert_eq!(
            srv.get(&alice, &format!("/photos?{bad}")).status,
            400,
            "{bad}"
        );
    }
    assert_eq!(srv.get(&alice, "/photos?folder=nope").status, 404);
}

#[test]
fn undecodable_images_stay_in_the_stream_as_placeholders_and_old_rows_are_backfilled() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    srv.upload(&alice, None, "shot.heic", b"ftypheic not decodable");
    srv.upload(&alice, None, "ok.png", &png_bytes());
    let r = srv.get(&alice, "/photos");
    let heic = r.items().iter().find(|i| i["name"] == "shot.heic").unwrap();
    assert_eq!(heic["mime_type"], "image/heic");
    assert!(heic["width"].is_null() && heic["height"].is_null());
    assert!(heic["taken_at"].as_str().is_some());

    // 模拟「功能上线前上传的旧行」：清掉扫描结果并重启，启动回填会补上，尺寸恢复。
    srv.clear_photo_meta();
    let dir = srv.stop();
    let srv = Server::start_in(dir, &[]);
    let alice = relogin(&srv, "alice");
    let deadline = Instant::now() + Duration::from_secs(10);
    while srv.get(&alice, "/photos").items().len() != 2 && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(100));
    }
    let r = srv.get(&alice, "/photos");
    assert_eq!(r.items().len(), 2, "回填后旧图片回到照片流");
    let ok = r.items().iter().find(|i| i["name"] == "ok.png").unwrap();
    assert_eq!(ok["width"], 300);
}

#[test]
fn heic_and_avif_photos_get_dimensions_taken_date_and_thumbnails() {
    let (srv, alice, bob) = two();
    let heic = srv.upload(
        &alice,
        None,
        "IMG_0001.HEIC",
        include_bytes!("fixtures/sample.heic"),
    );
    let avif = srv.upload(
        &alice,
        None,
        "pic.avif",
        include_bytes!("fixtures/sample.avif"),
    );
    // 文件头合法但内容损坏：仍在照片流里（尺寸可能为空），缩略图返回 400 而不是 500。
    let mut broken_bytes = include_bytes!("fixtures/sample.heic").to_vec();
    broken_bytes.truncate(broken_bytes.len() / 2);
    let broken = srv.upload(&alice, None, "broken.heic", &broken_bytes);

    let r = srv.get(&alice, "/photos");
    let items = r.items();
    assert_eq!(items.len(), 3);
    let h = items.iter().find(|i| i["id"] == heic).unwrap();
    assert_eq!(
        (h["width"].as_i64(), h["height"].as_i64()),
        (Some(64), Some(48))
    );
    assert_eq!(
        h["taken_at"], "2019-07-01T12:30:45Z",
        "HEIC 的 EXIF 拍摄时间"
    );
    let a = items.iter().find(|i| i["id"] == avif).unwrap();
    assert_eq!(
        (a["width"].as_i64(), a["height"].as_i64()),
        (Some(64), Some(48))
    );

    for id in [&heic, &avif] {
        let t = srv.get(&alice, &format!("/files/{id}/thumbnail?size=2048"));
        assert_eq!(t.status, 200);
        assert_eq!(&t.raw[..3], [0xFF, 0xD8, 0xFF]);
        let img = image::load_from_memory(&t.raw).unwrap();
        assert_eq!((img.width(), img.height()), (2048, 1536));
    }
    assert_eq!(
        srv.get(&alice, &format!("/files/{broken}/thumbnail"))
            .status,
        400
    );

    // 账户隔离：别人看不到、也拿不到缩略图。
    assert!(srv.get(&bob, "/photos").items().is_empty());
    assert_eq!(
        srv.get(&bob, &format!("/files/{heic}/thumbnail")).status,
        404
    );
}

#[test]
fn photo_uploads_and_deletes_emit_file_events_and_lightbox_thumbnail_size_works() {
    let (srv, alice, _bob) = two();
    let mut stream = srv.events(&alice);
    assert_eq!(stream.next(Duration::from_secs(5)).unwrap().0, "usage");
    let id = srv.upload(&alice, None, "new.png", &png_bytes());
    let created = stream
        .wait_for("files", |d| d["kind"] == "created")
        .expect("上传图片应发出 created 事件");
    assert_eq!(created["file"]["id"], id);
    assert_eq!(
        created["file"]["mime_type"], "image/png",
        "前端凭 mime 判断是否进照片流"
    );

    // 灯箱用的大尺寸缩略图复用现有缩略图服务。
    let t = srv.get(&alice, &format!("/files/{id}/thumbnail?size=2048"));
    assert_eq!(t.status, 200);
    assert_eq!(&t.raw[..3], [0xFF, 0xD8, 0xFF]);

    srv.delete_file(&alice, &id);
    let deleted = stream
        .wait_for("files", |d| d["kind"] == "deleted")
        .expect("删除图片应发出 deleted 事件");
    assert_eq!(deleted["file"]["id"], id);
}

#[test]
fn photo_lightbox_size_and_photo_ids_do_not_cross_accounts() {
    let (srv, alice, bob) = two();
    let id = srv.upload(&alice, None, "pic.png", &png_bytes());
    assert_eq!(
        srv.get(&alice, &format!("/files/{id}/thumbnail?size=2048"))
            .status,
        200
    );
    let ghost = uuid::Uuid::new_v4();
    let theirs = srv.get(&bob, &format!("/files/{id}/thumbnail?size=2048"));
    let nothing = srv.get(&bob, &format!("/files/{ghost}/thumbnail?size=2048"));
    assert_eq!(theirs.status, 404);
    assert_eq!(theirs.body, nothing.body, "不泄露存在性");
    assert!(srv.get(&bob, "/photos").items().is_empty());
    assert!(
        srv.get(&bob, "/photos/timeline").data()["days"]
            .as_array()
            .unwrap()
            .is_empty()
    );
}

#[test]
fn photo_pages_with_identical_timestamps_have_no_gaps_or_duplicates_even_when_photos_leave_midway()
{
    let srv = Server::start();
    let alice = srv.signup("alice");
    // 12 张拍摄时间完全相同：只能靠 id 决定次序，翻页不能漏也不能重。
    let mut ids = Vec::new();
    for n in 0..12 {
        ids.push(srv.upload(
            &alice,
            None,
            &format!("tie{n:02}.jpg"),
            &jpeg_with_exif("2022:02:02 02:02:02"),
        ));
    }
    let whole = all_photo_names(&srv, &alice, "", 100);
    assert_eq!(whole.len(), 12);
    assert_eq!(all_photo_names(&srv, &alice, "", 5), whole);
    assert_eq!(all_photo_names(&srv, &alice, "", 1), whole);

    // 翻页途中把已翻过的一张和还没翻到的一张放进回收站：剩下的不重复、不漏。
    let p1 = srv.get(&alice, "/photos?limit=4");
    let seen = photo_names(&p1);
    let by_name = |name: &str| ids[name[3..5].parse::<usize>().unwrap()].clone();
    srv.delete_file(&alice, &by_name(&seen[0]));
    srv.delete_file(&alice, &by_name(&whole[8]));
    let mut rest = Vec::new();
    let mut cursor = p1.data()["next_cursor"].as_str().map(str::to_string);
    while let Some(c) = cursor {
        let r = srv.get(&alice, &format!("/photos?limit=4&cursor={c}"));
        rest.extend(photo_names(&r));
        cursor = r.data()["next_cursor"].as_str().map(str::to_string);
    }
    let expected: Vec<_> = whole[4..]
        .iter()
        .filter(|n| **n != whole[8])
        .cloned()
        .collect();
    assert_eq!(rest, expected);

    // 时间线与照片流数量一致。
    let days = srv.get(&alice, "/photos/timeline");
    assert_eq!(days.data()["days"][0]["count"], 10);
}

/// 只带 EXIF Orientation 的 40x20 JPEG（没有拍摄时间）。
fn jpeg_with_orientation(orientation: u8) -> Vec<u8> {
    let img = image::RgbImage::from_pixel(40, 20, image::Rgb([9, 9, 9]));
    let mut jpg = Cursor::new(Vec::new());
    img.write_to(&mut jpg, image::ImageFormat::Jpeg).unwrap();
    let jpg = jpg.into_inner();
    // 大端 TIFF：IFD0 只有一项 Orientation(0x0112, SHORT)。
    let mut tiff: Vec<u8> = b"MM\0\x2A\0\0\0\x08".to_vec();
    tiff.extend([
        0,
        1,
        0x01,
        0x12,
        0,
        3,
        0,
        0,
        0,
        1,
        0,
        orientation,
        0,
        0,
        0,
        0,
        0,
        0,
    ]);
    let mut app1 = b"Exif\0\0".to_vec();
    app1.extend(tiff);
    let mut out = vec![0xFF, 0xD8, 0xFF, 0xE1];
    out.extend(((app1.len() + 2) as u16).to_be_bytes());
    out.extend(app1);
    out.extend(&jpg[2..]);
    out
}

#[test]
fn photo_items_report_taken_source_and_folder_id() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let dir = srv.folder(&alice, None, "Trips");
    srv.upload(
        &alice,
        Some(&dir),
        "e.jpg",
        &jpeg_with_exif("2020:01:01 10:00:00"),
    );
    srv.upload(&alice, None, "m.png", &png_bytes());
    let r = srv.get(&alice, "/photos");
    let by = |n: &str| r.items().iter().find(|i| i["name"] == n).unwrap().clone();
    assert_eq!(by("e.jpg")["taken_source"], "exif");
    assert_eq!(by("e.jpg")["folder_id"], dir);
    assert_eq!(by("m.png")["taken_source"], "mtime");
    assert!(by("m.png")["folder_id"].is_null());
}

#[test]
fn photo_dimensions_follow_exif_orientation_and_thumbnails_are_upright() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let flat = srv.upload(&alice, None, "o1.jpg", &jpeg_with_orientation(1));
    let rotated = srv.upload(&alice, None, "o6.jpg", &jpeg_with_orientation(6));
    let other = srv.upload(&alice, None, "o8.jpg", &jpeg_with_orientation(8));
    let r = srv.get(&alice, "/photos");
    let dims = |n: &str| {
        let i = r.items().iter().find(|i| i["name"] == n).unwrap();
        (i["width"].as_i64().unwrap(), i["height"].as_i64().unwrap())
    };
    assert_eq!(dims("o1.jpg"), (40, 20));
    assert_eq!(dims("o6.jpg"), (20, 40), "方向 6 宽高互换");
    assert_eq!(dims("o8.jpg"), (20, 40), "方向 8 宽高互换");

    let thumb_dims = |id: &str| {
        let t = srv.get(&alice, &format!("/files/{id}/thumbnail?size=64"));
        assert_eq!(t.status, 200);
        let img = image::load_from_memory(&t.raw).unwrap();
        (img.width(), img.height())
    };
    assert_eq!(thumb_dims(&flat), (64, 32));
    assert_eq!(thumb_dims(&rotated), (32, 64), "缩略图已转正");
    assert_eq!(thumb_dims(&other), (32, 64));
}

#[test]
fn photo_timeline_counts_days_newest_first_with_same_filters_and_isolation() {
    let (srv, alice, bob) = two();
    let trips = srv.folder(&alice, None, "Trips");
    let other = srv.folder(&alice, None, "Other");
    srv.upload(
        &alice,
        Some(&trips),
        "a.jpg",
        &jpeg_with_exif("2024:03:10 08:00:00"),
    );
    srv.upload(
        &alice,
        Some(&trips),
        "b.jpg",
        &jpeg_with_exif("2024:03:10 23:59:59"),
    );
    srv.upload(
        &alice,
        Some(&other),
        "c.jpg",
        &jpeg_with_exif("2024:03:12 00:00:00"),
    );
    let gone = srv.upload(
        &alice,
        None,
        "d.jpg",
        &jpeg_with_exif("2023:01:01 00:00:00"),
    );
    srv.upload(&alice, None, "n.txt", b"x");
    srv.upload(
        &bob,
        None,
        "bob.jpg",
        &jpeg_with_exif("2024:03:10 01:00:00"),
    );

    let days = |q: &str| -> Vec<(String, i64)> {
        let r = srv.get(&alice, &format!("/photos/timeline{q}"));
        assert_eq!(r.status, 200, "{}", r.body);
        r.data()["days"]
            .as_array()
            .unwrap()
            .iter()
            .map(|d| {
                (
                    d["date"].as_str().unwrap().to_string(),
                    d["count"].as_i64().unwrap(),
                )
            })
            .collect()
    };
    let day = |d: &str, n: i64| (d.to_string(), n);
    assert_eq!(
        days(""),
        [
            day("2024-03-12", 1),
            day("2024-03-10", 2),
            day("2023-01-01", 1)
        ],
        "最新在前；只算本人的图片"
    );
    assert_eq!(days(&format!("?folder={trips}")), [day("2024-03-10", 2)]);
    assert_eq!(
        days("?from=2024-03-11"),
        [day("2024-03-12", 1)],
        "from/to 与照片流一致"
    );
    assert_eq!(days("?to=2023-12-31"), [day("2023-01-01", 1)]);

    // 回收站里的照片不计。
    srv.delete_file(&alice, &gone);
    assert_eq!(days("").len(), 2);

    // 响应形状与另一个账户的隔离。
    let r = srv.get(&bob, "/photos/timeline");
    assert_eq!(
        r.data()["days"],
        json!([{"date": "2024-03-10", "count": 1}])
    );
    assert_eq!(
        srv.get(&bob, &format!("/photos/timeline?folder={trips}"))
            .status,
        404
    );
    assert_eq!(srv.get(&alice, "/photos/timeline?from=bad").status, 400);
    assert_eq!(srv.get(&alice, "/photos/timeline?folder=nope").status, 404);
    assert_eq!(srv.call(None, "GET", "/photos/timeline", None).status, 401);
}

// =====================================================================
// 字幕（R-076）
// =====================================================================

#[test]
fn subtitles_list_siblings_of_a_video_and_serve_srt_as_webvtt() {
    let (srv, alice, bob) = two();
    let dir = srv.folder(&alice, None, "Movies");
    let video = srv.upload(&alice, Some(&dir), "Trip.mp4", b"not a real video");
    let srt = srv.upload(
        &alice,
        Some(&dir),
        "Trip.zh-CN.srt",
        "1\r\n00:00:01,000 --> 00:00:02,000\r\n你好\r\n".as_bytes(),
    );
    let vtt = srv.upload(
        &alice,
        Some(&dir),
        "trip.vtt",
        b"WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n",
    );
    srv.upload(&alice, Some(&dir), "Other.srt", b"1\n");
    srv.upload(&alice, Some(&dir), "Trip.txt", b"x");
    // 同名字幕在别的资料夹里不算。
    srv.upload(&alice, None, "Trip.srt", b"1\n");
    srv.upload(&bob, None, "Trip.mp4", b"bobs");
    let bobs_srt = srv.upload(&bob, None, "Trip.srt", b"secret");

    let r = srv.get(&alice, &format!("/files/{video}/subtitles"));
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(
        r.data()["items"],
        json!([
            {"id": srt, "name": "Trip.zh-CN.srt", "lang": "zh-CN", "format": "srt"},
            {"id": vtt, "name": "trip.vtt", "lang": null, "format": "vtt"},
        ])
    );

    let r = srv.get(&alice, &format!("/files/{video}/subtitles/{srt}"));
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(r.header("content-type").unwrap().starts_with("text/vtt"));
    assert_eq!(
        String::from_utf8(r.raw.clone()).unwrap(),
        "WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\n你好\n"
    );
    let r = srv.get(&alice, &format!("/files/{video}/subtitles/{vtt}"));
    assert!(String::from_utf8(r.raw).unwrap().starts_with("WEBVTT"));

    // sid 必须是这个视频旁边的字幕；别人的文件、不相干的文件都是 404。
    assert_eq!(
        srv.get(&alice, &format!("/files/{video}/subtitles/{video}"))
            .status,
        404
    );
    assert_eq!(
        srv.get(&alice, &format!("/files/{video}/subtitles/{bobs_srt}"))
            .status,
        404
    );
    assert_eq!(
        srv.get(&bob, &format!("/files/{video}/subtitles")).status,
        404
    );
    assert_eq!(
        srv.get(&bob, &format!("/files/{video}/subtitles/{srt}"))
            .status,
        404
    );
    assert_eq!(
        srv.get(&alice, &format!("/files/{dir}/subtitles")).status,
        400
    );
    assert_eq!(
        srv.call(None, "GET", &format!("/files/{video}/subtitles"), None)
            .status,
        401
    );

    // 回收站里的字幕不再列出。
    srv.delete_file(&alice, &srt);
    assert_eq!(
        srv.get(&alice, &format!("/files/{video}/subtitles")).data()["items"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
}

// =====================================================================
// 媒体：能力报告、封面与标签、分享页（R-076）
// =====================================================================

/// 假 ffmpeg：探测命令给出带 H.264/AAC/JPEG 的能力；`-i` 调用在 stderr 报 20 秒、640x360；
/// 抽帧（`-frames:v`）输出 JPEG 头。每次 `-i` / 抽帧在 `calls` 里记一行，用来证明结果只算一次。
fn fake_ffmpeg() -> (PathBuf, PathBuf) {
    use std::os::unix::fs::PermissionsExt;
    let dir = std::env::temp_dir().join(format!("ch-fakeffmpeg-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let calls = dir.join("calls");
    let script = dir.join("ffmpeg");
    let body = format!(
        "#!/bin/sh\ncase \"$*\" in\n\
         *-version*) printf 'ffmpeg version 9.9-fake Copyright\\nconfiguration: --enable-gpl\\n';;\n\
         *-decoders*) printf 'D:\\n ------\\n V....D h264 H.264\\n V....D mjpeg MJPEG\\n';;\n\
         *-encoders*) printf 'E:\\n ------\\n V....D libx264 H.264\\n A....D aac AAC\\n V....D mjpeg MJPEG\\n';;\n\
         *-muxers*) printf 'M:\\n --\\n E hls HLS\\n E mp4 MP4\\n E mjpeg MJPEG\\n';;\n\
         *-frames:v*) echo x >> '{c}'; printf '\\377\\330\\377\\340fakejpeg';;\n\
         *) echo x >> '{c}'; echo '  Duration: 00:00:20.00, start: 0' >&2; echo '  Stream #0:0: Video: h264, yuv420p, 640x360, 25 fps' >&2; exit 1;;\n\
         esac\n",
        c = calls.display()
    );
    std::fs::write(&script, body).unwrap();
    std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
    (script, calls)
}

/// 带 ID3v2.3 标签（标题、艺人、专辑、PNG 封面）和几帧静音 MPEG 的最小 MP3。
fn tagged_mp3() -> Vec<u8> {
    fn frame(id: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut f = id.to_vec();
        f.extend((data.len() as u32).to_be_bytes());
        f.extend([0, 0]);
        f.extend(data);
        f
    }
    fn text(id: &[u8; 4], s: &str) -> Vec<u8> {
        let mut d = vec![0u8]; // ISO-8859-1
        d.extend(s.as_bytes());
        frame(id, &d)
    }
    let mut apic = vec![0u8];
    apic.extend(b"image/png\0");
    apic.push(3); // 封面（正面）
    apic.push(0); // 空描述
    apic.extend(png_bytes());
    let mut frames = text(b"TIT2", "Harbor Lights");
    frames.extend(text(b"TPE1", "The Quiet Band"));
    frames.extend(text(b"TALB", "Evenings"));
    frames.extend(frame(b"APIC", &apic));
    let n = frames.len() as u32;
    let syncsafe = [
        ((n >> 21) & 0x7f) as u8,
        ((n >> 14) & 0x7f) as u8,
        ((n >> 7) & 0x7f) as u8,
        (n & 0x7f) as u8,
    ];
    let mut mp3 = b"ID3\x03\x00\x00".to_vec();
    mp3.extend(syncsafe);
    mp3.extend(frames);
    for _ in 0..12 {
        // MPEG-1 Layer III，128 kbps，44.1 kHz，立体声：每帧 417 字节。
        let mut f = vec![0xFF, 0xFB, 0x90, 0x00];
        f.resize(417, 0);
        mp3.extend(f);
    }
    mp3
}

#[test]
fn media_capabilities_report_the_ffmpeg_in_use_to_any_signed_in_user() {
    let (script, _calls) = fake_ffmpeg();
    let srv = Server::start_with(&[("FFMPEG_PATH", script.to_str().unwrap())]);
    let alice = srv.signup("alice");
    assert_eq!(
        srv.call(None, "GET", "/media/capabilities", None).status,
        401
    );
    let r = srv.get(&alice, "/media/capabilities");
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["ffmpeg"]["source"], "system");
    assert_eq!(r.data()["ffmpeg"]["version"], "9.9-fake");
    assert_eq!(r.data()["ffmpeg"]["license"], "GPL");
    let feature = |id: &str| {
        r.data()["features"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["id"] == id)
            .unwrap_or_else(|| panic!("缺少功能 {id}"))
            .clone()
    };
    assert_eq!(feature("video_posters")["available"], true);
    assert_eq!(feature("audio_covers")["available"], true);
    // 转码默认关闭：即使 ffmpeg 能做，功能也报告为不可用，并说明怎么打开。
    assert_eq!(r.data()["transcode_enabled"], false);
    assert_eq!(feature("transcode_h264")["available"], false);
    assert!(
        feature("transcode_h264")["message"]
            .as_str()
            .unwrap()
            .contains("TRANSCODE_ENABLED")
    );
    // 安装信息：任何已登录用户都能读（非所有者据此显示「请联系所有者」）。
    assert_eq!(r.data()["install"]["phase"], "idle");
    assert!(r.data()["install"]["available"].is_boolean());
    let formats = r.data()["formats"].as_array().unwrap();
    let hevc = formats.iter().find(|f| f["id"] == "hevc").unwrap();
    assert_eq!(hevc["can_read"], false);
    assert!(hevc["note"].as_str().unwrap().contains("cannot"));
    std::fs::remove_dir_all(script.parent().unwrap()).unwrap();
}

#[test]
fn video_poster_is_cached_isolated_per_account_and_removed_on_purge() {
    let (script, calls) = fake_ffmpeg();
    let srv = Server::start_with(&[("FFMPEG_PATH", script.to_str().unwrap())]);
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    let video = srv.upload(&alice, None, "clip.mp4", b"pretend this is a video");
    let note = srv.upload(&alice, None, "note.txt", b"text");

    let r = srv.get(&alice, &format!("/files/{video}/media"));
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["kind"], "video");
    assert_eq!(r.data()["duration_seconds"], 20.0);
    assert_eq!(
        (r.data()["width"].as_u64(), r.data()["height"].as_u64()),
        (Some(640), Some(360))
    );
    assert_eq!(r.data()["has_poster"], true);
    let p = srv.get(&alice, &format!("/files/{video}/poster"));
    assert_eq!(p.status, 200);
    assert_eq!(p.header("content-type"), Some("image/jpeg"));
    assert!(p.raw.starts_with(&[0xFF, 0xD8]));
    // 再请求几次：都走缓存，假 ffmpeg 一共只被调用 2 次（读信息 + 抽帧）。
    srv.get(&alice, &format!("/files/{video}/media"));
    srv.get(&alice, &format!("/files/{video}/poster"));
    assert_eq!(std::fs::read_to_string(&calls).unwrap().lines().count(), 2);

    // 别的账户、匿名、非媒体文件。
    for path in [
        format!("/files/{video}/media"),
        format!("/files/{video}/poster"),
    ] {
        assert_eq!(srv.get(&bob, &path).status, 404, "{path}");
        assert_eq!(srv.call(None, "GET", &path, None).status, 401, "{path}");
    }
    assert_eq!(srv.get(&alice, &format!("/files/{note}/media")).status, 400);
    assert_eq!(
        srv.get(&alice, &format!("/files/{note}/poster")).status,
        400
    );

    // 缓存在账户目录下；彻底删除文件时一并清掉。
    let cache = srv
        .dir
        .join("drive/cloud_home_data/users")
        .join(&alice.id)
        .join(".media");
    assert!(cache.join(format!("{video}.json")).exists());
    assert!(cache.join(format!("{video}.jpg")).exists());
    srv.delete_file(&alice, &video);
    let tid = srv.trash_id(&alice, &video);
    assert_eq!(
        srv.call(Some(&alice), "DELETE", &format!("/trash/{tid}"), None)
            .status,
        200
    );
    assert!(!cache.join(format!("{video}.json")).exists());
    assert!(!cache.join(format!("{video}.jpg")).exists());
    std::fs::remove_dir_all(script.parent().unwrap()).unwrap();
}

/// 能转码的假 ffmpeg：`-i` 调用按文件内容报 H.264 或 HEVC（内容含 HEVC 即 HEVC），
/// 没有 HEVC 解码器；转码（带 `-progress`）时写出最后一个参数指定的文件。
fn fake_transcoding_ffmpeg() -> PathBuf {
    use std::os::unix::fs::PermissionsExt;
    let dir = std::env::temp_dir().join(format!("ch-faketrans-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let script = dir.join("ffmpeg");
    let body = "#!/bin/sh\n\
         for a in \"$@\"; do case \"$prev\" in -i) input=\"$a\";; esac; prev=\"$a\"; last=\"$a\"; done\n\
         case \"$*\" in\n\
         *-version*) printf 'ffmpeg version 9.9-fake Copyright\\nconfiguration: --enable-gpl\\n';;\n\
         *-decoders*) printf 'D:\\n ------\\n V....D h264 H.264\\n A....D aac AAC\\n';;\n\
         *-encoders*) printf 'E:\\n ------\\n V....D libx264 H.264\\n A....D aac AAC\\n';;\n\
         *-muxers*) printf 'M:\\n --\\n E mp4 MP4\\n';;\n\
         *-progress*) printf 'out_time_us=1000000\\nprogress=end\\n'; printf 'FRAGMENTED-MP4-BYTES' > \"$last\";;\n\
         *) if grep -q HEVC \"$input\"; then c=hevc; else c=h264; fi\n\
            echo '  Duration: 00:00:02.00, start: 0' >&2\n\
            echo \"  Stream #0:0: Video: $c, yuv420p, 640x360\" >&2\n\
            echo '  Stream #0:1: Audio: aac, 48000 Hz, stereo' >&2; exit 1;;\n\
         esac\n";
    std::fs::write(&script, body).unwrap();
    std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
    script
}

#[test]
fn transcoding_is_off_by_default_with_a_clear_error_code() {
    let script = fake_transcoding_ffmpeg();
    let srv = Server::start_with(&[("FFMPEG_PATH", script.to_str().unwrap())]);
    let alice = srv.signup("alice");
    let video = srv.upload(&alice, None, "movie.mkv", b"matroska bytes");
    let r = srv.get(&alice, &format!("/files/{video}/transcode"));
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["state"], "unavailable");
    assert_eq!(r.data()["code"], "TRANSCODE_DISABLED");
    let r = srv.call(
        Some(&alice),
        "POST",
        &format!("/files/{video}/transcode"),
        None,
    );
    assert_eq!(r.status, 409, "{}", r.body);
    assert_eq!(r.code(), "TRANSCODE_DISABLED");
    let r = srv.get(&alice, &format!("/files/{video}/transcode/stream"));
    assert_eq!((r.status, r.code()), (409, "TRANSCODE_NOT_READY"));
    std::fs::remove_dir_all(script.parent().unwrap()).unwrap();
}

#[test]
fn transcoding_converts_once_streams_ranges_and_stays_per_account() {
    let script = fake_transcoding_ffmpeg();
    let srv = Server::start_with(&[
        ("FFMPEG_PATH", script.to_str().unwrap()),
        ("TRANSCODE_ENABLED", "true"),
    ]);
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    let video = srv.upload(&alice, None, "movie.mkv", b"matroska bytes");
    let hevc = srv.upload(&alice, None, "phone.mkv", b"HEVC bytes");
    let note = srv.upload(&alice, None, "note.txt", b"text");
    let status = format!("/files/{video}/transcode");

    let r = srv.get(&alice, "/media/capabilities");
    assert_eq!(r.data()["transcode_enabled"], true);

    assert_eq!(srv.get(&alice, &status).data()["state"], "idle");
    let r = srv.call(Some(&alice), "POST", &status, None);
    assert_eq!(r.status, 202, "{}", r.body);
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        let state = srv.get(&alice, &status).data()["state"].clone();
        if state == "ready" {
            break;
        }
        assert!(
            state != "failed" && Instant::now() < deadline,
            "{}",
            srv.get(&alice, &status).body
        );
        std::thread::sleep(Duration::from_millis(50));
    }
    // 再 POST 是幂等的：直接 ready。
    let r = srv.call(Some(&alice), "POST", &status, None);
    assert_eq!((r.status, r.data()["state"].as_str()), (202, Some("ready")));

    // 播放：整段与 Range（拖动进度条）。
    let stream = format!("{status}/stream");
    let r = srv.get(&alice, &stream);
    assert_eq!(r.status, 200);
    assert_eq!(r.header("content-type"), Some("video/mp4"));
    assert_eq!(r.raw, b"FRAGMENTED-MP4-BYTES");
    let r = srv.call_h(
        Some(&alice),
        "GET",
        &stream,
        None,
        &[("Range", "bytes=5-9")],
    );
    assert_eq!(r.status, 206);
    assert_eq!(r.raw, b"ENTED");
    assert_eq!(r.header("content-range"), Some("bytes 5-9/20"));

    // 结果缓存在账户目录下，永不重算；彻底删除文件时一并清掉。
    let cache = srv
        .dir
        .join("drive/cloud_home_data/users")
        .join(&alice.id)
        .join(".media");
    assert!(cache.join(format!("{video}.mp4")).is_file());
    assert!(!cache.join(format!("{video}.mp4.part")).exists());

    // 别的账户与匿名：拿到 id 也一概 404 / 401，也读不到别人的结果。
    for (method, path) in [
        ("GET", status.clone()),
        ("POST", status.clone()),
        ("GET", stream.clone()),
    ] {
        assert_eq!(
            srv.call(Some(&bob), method, &path, None).status,
            404,
            "{path}"
        );
        assert_eq!(srv.call(None, method, &path, None).status, 401, "{path}");
    }
    // 不是视频：400。
    assert_eq!(
        srv.get(&alice, &format!("/files/{note}/transcode")).status,
        400
    );

    // 现有 ffmpeg 没有 HEVC 解码器：明确的错误码，并提示怎么办。
    let r = srv.call(
        Some(&alice),
        "POST",
        &format!("/files/{hevc}/transcode"),
        None,
    );
    assert_eq!((r.status, r.code()), (409, "TRANSCODE_CODEC_MISSING"));
    assert!(
        r.body["error"]["message"]
            .as_str()
            .unwrap()
            .contains("hevc")
    );

    srv.delete_file(&alice, &video);
    let tid = srv.trash_id(&alice, &video);
    srv.call(Some(&alice), "DELETE", &format!("/trash/{tid}"), None);
    assert!(!cache.join(format!("{video}.mp4")).exists());
    std::fs::remove_dir_all(script.parent().unwrap()).unwrap();
}

#[test]
fn transcoding_works_on_received_and_public_shares_only_for_the_shared_file() {
    let script = fake_transcoding_ffmpeg();
    let srv = Server::start_with(&[
        ("FFMPEG_PATH", script.to_str().unwrap()),
        ("TRANSCODE_ENABLED", "true"),
    ]);
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    let carol = srv.signup("carol");
    let video = srv.upload(&alice, None, "movie.mkv", b"matroska bytes");
    let r = srv.call(
        Some(&alice),
        "POST",
        "/shares",
        Some(&json!({"file_id": video, "recipient_ids": [bob.id]})),
    );
    assert_eq!(r.status, 201, "{}", r.body);
    let share_id = r.data()["id"].as_str().unwrap().to_string();
    let base = format!("/shares/received/{share_id}/files/{video}/transcode");

    assert_eq!(srv.call(Some(&bob), "POST", &base, None).status, 202);
    let deadline = Instant::now() + Duration::from_secs(20);
    while srv.get(&bob, &base).data()["state"] != "ready" {
        assert!(Instant::now() < deadline, "{}", srv.get(&bob, &base).body);
        std::thread::sleep(Duration::from_millis(50));
    }
    let r = srv.get(&bob, &format!("{base}/stream"));
    assert_eq!(
        (r.status, r.raw.as_slice()),
        (200, &b"FRAGMENTED-MP4-BYTES"[..])
    );
    // 没有被分享的人看不到。
    assert_eq!(srv.get(&carol, &base).status, 404);
    assert_eq!(srv.call(Some(&carol), "POST", &base, None).status, 404);
    assert_eq!(srv.get(&carol, &format!("{base}/stream")).status, 404);

    // 公开链接：同一份缓存（在所有者名下），禁止下载的分享连预览都不给。
    let r = srv.call(
        Some(&alice),
        "POST",
        "/shares",
        Some(&json!({"file_id": video})),
    );
    assert_eq!(r.status, 201, "{}", r.body);
    let token = r.data()["token"].as_str().unwrap().to_string();
    let public = format!("/public/shares/{token}/transcode");
    assert_eq!(
        srv.call(None, "GET", &public, None).data()["state"],
        "ready"
    );
    let r = srv.call(None, "GET", &format!("{public}/stream"), None);
    assert_eq!(
        (r.status, r.raw.as_slice()),
        (200, &b"FRAGMENTED-MP4-BYTES"[..])
    );
    std::fs::remove_dir_all(script.parent().unwrap()).unwrap();
}

#[test]
fn ffmpeg_install_is_owner_only_and_local_only() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let path = "/admin/media/ffmpeg/install";
    // 只有登录令牌不够：需要共享口令。
    assert_eq!(srv.call(Some(&alice), "POST", path, None).status, 401);
    let wrong = srv.call_h(None, "POST", path, None, &[("X-Admin-Password", "nope")]);
    assert_eq!(wrong.status, 401);
    // 口令对但来自公网：403。
    let remote = srv.call_h(
        None,
        "POST",
        path,
        None,
        &[("X-Admin-Password", ADMIN_PW), ("X-Forwarded-For", REMOTE)],
    );
    assert_eq!(remote.status, 403);
    // 没有真的触发下载：这些请求都在守卫处被拒绝，能力报告仍是空闲。
    let r = srv.get(&alice, "/media/capabilities");
    assert_eq!(r.data()["install"]["phase"], "idle");
}

#[test]
fn audio_tags_and_cover_art_are_read_without_ffmpeg() {
    // FFMPEG_PATH 指向不存在的文件也不影响音频：标签与封面由纯 Rust 读取。
    let srv = Server::start_with(&[("FFMPEG_PATH", "/nonexistent/ffmpeg")]);
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    let song = srv.upload(&alice, None, "song.mp3", &tagged_mp3());
    let r = srv.get(&alice, &format!("/files/{song}/media"));
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["kind"], "audio");
    assert_eq!(r.data()["title"], "Harbor Lights");
    assert_eq!(r.data()["artist"], "The Quiet Band");
    assert_eq!(r.data()["album"], "Evenings");
    assert!(r.data()["duration_seconds"].as_f64().unwrap() > 0.0);
    assert_eq!(r.data()["has_poster"], true);
    let p = srv.get(&alice, &format!("/files/{song}/poster"));
    assert_eq!(p.status, 200);
    let img = image::load_from_memory(&p.raw).unwrap();
    assert_eq!((img.width(), img.height()), (300, 200));
    assert_eq!(srv.get(&bob, &format!("/files/{song}/poster")).status, 404);

    // 读不出标签的「音频」不报错，只是什么也没有。
    let junk = srv.upload(&alice, None, "junk.mp3", b"not really audio");
    let r = srv.get(&alice, &format!("/files/{junk}/media"));
    assert_eq!(r.status, 200);
    assert!(r.data()["title"].is_null());
    assert_eq!(r.data()["has_poster"], false);
    assert_eq!(
        srv.get(&alice, &format!("/files/{junk}/poster")).status,
        404
    );
}

#[test]
fn shared_with_me_and_public_pages_get_posters_and_subtitles_only_for_the_shared_video() {
    let (script, _calls) = fake_ffmpeg();
    let srv = Server::start_with(&[("FFMPEG_PATH", script.to_str().unwrap())]);
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    let carol = srv.signup("carol");
    let dir = srv.folder(&alice, None, "Movies");
    let video = srv.upload(&alice, Some(&dir), "Trip.mp4", b"video");
    let other = srv.upload(&alice, Some(&dir), "Private.mp4", b"video2");
    let srt = srv.upload(
        &alice,
        Some(&dir),
        "Trip.en.srt",
        "1\r\n00:00:01,000 --> 00:00:02,000\r\nHi\r\n".as_bytes(),
    );
    let other_srt = srv.upload(&alice, Some(&dir), "Private.srt", b"1\n");

    // 站内定向分享：只分享 Trip.mp4。
    let sid = srv.share(&alice, &video, json!({"recipient_ids": [bob.id]}))["id"]
        .as_str()
        .unwrap()
        .to_string();
    let base = format!("/shares/received/{sid}/files");
    let r = srv.get(&bob, &format!("{base}/{video}/media"));
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["has_poster"], true);
    let p = srv.get(&bob, &format!("{base}/{video}/poster"));
    assert_eq!(
        (p.status, p.header("content-type")),
        (200, Some("image/jpeg"))
    );
    let r = srv.get(&bob, &format!("{base}/{video}/subtitles"));
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(
        r.data()["items"],
        json!([{"id": srt, "name": "Trip.en.srt", "lang": "en", "format": "srt"}])
    );
    let v = srv.get(&bob, &format!("{base}/{video}/subtitles/{srt}"));
    assert_eq!(v.status, 200);
    assert!(
        String::from_utf8(v.raw)
            .unwrap()
            .starts_with("WEBVTT\n\n1\n00:00:01.000")
    );
    // 分享范围之外：同资料夹别的视频与字幕，一律 404；非收件人 404，匿名 401。
    for path in [
        format!("{base}/{other}/media"),
        format!("{base}/{other}/poster"),
        format!("{base}/{other}/subtitles"),
        format!("{base}/{video}/subtitles/{other_srt}"),
    ] {
        assert_eq!(srv.get(&bob, &path).status, 404, "{path}");
    }
    for path in [
        format!("{base}/{video}/media"),
        format!("{base}/{video}/poster"),
        format!("{base}/{video}/subtitles"),
        format!("{base}/{video}/subtitles/{srt}"),
    ] {
        assert_eq!(srv.get(&carol, &path).status, 404, "carol {path}");
        assert_eq!(
            srv.call(None, "GET", &path, None).status,
            401,
            "anon {path}"
        );
    }

    // 公开链接：匿名可取媒体信息、封面与字幕。
    let share = srv.share(&alice, &video, json!({}));
    let token = share["token"].as_str().unwrap();
    let pub_base = format!("/public/shares/{token}");
    let r = srv.call(None, "GET", &format!("{pub_base}/media"), None);
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["duration_seconds"], 20.0);
    let p = srv.call(None, "GET", &format!("{pub_base}/poster"), None);
    assert_eq!(p.status, 200);
    assert!(p.raw.starts_with(&[0xFF, 0xD8]));
    let r = srv.call(None, "GET", &format!("{pub_base}/subtitles"), None);
    assert_eq!(r.data()["items"].as_array().unwrap().len(), 1, "{}", r.body);
    let v = srv.call(None, "GET", &format!("{pub_base}/subtitles/{srt}"), None);
    assert_eq!(v.status, 200);
    assert!(v.header("content-type").unwrap().starts_with("text/vtt"));
    // 公开链接拿不到同资料夹别的字幕，也读不了不是字幕的文件。
    for sid in [&other_srt, &video] {
        assert_eq!(
            srv.call(None, "GET", &format!("{pub_base}/subtitles/{sid}"), None)
                .status,
            404
        );
    }
    // 被分享项目本身的 id 走 `files/{file_id}` 路径同样有效；旁边的文件（即使是它的字幕）不行。
    for tail in ["media", "poster", "subtitles", &format!("subtitles/{srt}")] {
        let path = format!("{pub_base}/files/{video}/{tail}");
        assert_eq!(srv.call(None, "GET", &path, None).status, 200, "{path}");
    }
    for id in [&srt, &other, &dir] {
        let path = format!("{pub_base}/files/{id}/download");
        assert_eq!(srv.call(None, "GET", &path, None).status, 404, "{path}");
    }
    // 令牌不存在：不给任何预览内容。
    assert_eq!(
        srv.call(None, "GET", "/public/shares/nope/poster", None)
            .status,
        404
    );
    // 撤销后一并失效。
    let id = share["id"].as_str().unwrap();
    assert_eq!(
        srv.call(Some(&alice), "DELETE", &format!("/shares/{id}"), None)
            .status,
        200
    );
    assert_eq!(
        srv.call(None, "GET", &format!("{pub_base}/poster"), None)
            .status,
        404
    );
    std::fs::remove_dir_all(script.parent().unwrap()).unwrap();
}

// =====================================================================
// 照片合集与分类（R-078）
// =====================================================================

/// 大端 TIFF 里的一个 IFD 条目：(tag, 类型, 个数, 值字节)。类型 2 = ASCII，4 = LONG，5 = RATIONAL。
type IfdEntry = (u16, u16, u32, Vec<u8>);

fn ifd_bytes(entries: &[IfdEntry], data: &mut Vec<u8>, data_start: u32) -> Vec<u8> {
    let mut out = (entries.len() as u16).to_be_bytes().to_vec();
    for (tag, typ, count, value) in entries {
        out.extend(tag.to_be_bytes());
        out.extend(typ.to_be_bytes());
        out.extend(count.to_be_bytes());
        if value.len() <= 4 {
            let mut v = value.clone();
            v.resize(4, 0);
            out.extend(v);
        } else {
            out.extend((data_start + data.len() as u32).to_be_bytes());
            data.extend(value);
            if data.len() % 2 == 1 {
                data.push(0);
            }
        }
    }
    out.extend([0, 0, 0, 0]);
    out
}

fn ascii(s: &str) -> (u32, Vec<u8>) {
    let mut v = s.as_bytes().to_vec();
    v.push(0);
    (v.len() as u32, v)
}

/// 十进制度 → 度分秒三个有理数。
fn dms(x: f64) -> Vec<u8> {
    let x = x.abs();
    let d = x.floor();
    let m = ((x - d) * 60.0).floor();
    let s = ((x - d) * 60.0 - m) * 60.0;
    let mut v = Vec::new();
    for (num, den) in [
        (d as u32, 1u32),
        (m as u32, 1),
        ((s * 10000.0) as u32, 10000),
    ] {
        v.extend(num.to_be_bytes());
        v.extend(den.to_be_bytes());
    }
    v
}

/// 带机型、拍摄时间和可选 GPS 的 JPEG（40x20）。
fn exif_jpeg(make: &str, model: &str, date: &str, gps: Option<(f64, f64)>) -> Vec<u8> {
    let img = image::RgbImage::from_pixel(40, 20, image::Rgb([9, 9, 9]));
    let mut jpg = Cursor::new(Vec::new());
    img.write_to(&mut jpg, image::ImageFormat::Jpeg).unwrap();
    let jpg = jpg.into_inner();

    let n0 = if gps.is_some() { 4 } else { 3 };
    let size = |n: usize| (2 + n * 12 + 4) as u32;
    let exif_off = 8 + size(n0);
    let gps_off = exif_off + size(1);
    let data_start = gps_off + if gps.is_some() { size(4) } else { 0 };
    let mut data = Vec::new();

    let (mc, mv) = ascii(make);
    let (oc, ov) = ascii(model);
    let (dc, dv) = ascii(date);
    let mut ifd0: Vec<IfdEntry> = vec![
        (0x010F, 2, mc, mv),
        (0x0110, 2, oc, ov),
        (0x8769, 4, 1, exif_off.to_be_bytes().to_vec()),
    ];
    if gps.is_some() {
        ifd0.push((0x8825, 4, 1, gps_off.to_be_bytes().to_vec()));
    }
    // IFD 的数据区按写入顺序累加偏移。
    let mut body = ifd_bytes(&ifd0, &mut data, data_start);
    body.extend(ifd_bytes(&[(0x9003, 2, dc, dv)], &mut data, data_start));
    if let Some((lat, lon)) = gps {
        let g: Vec<IfdEntry> = vec![
            (
                1,
                2,
                2,
                if lat < 0.0 {
                    b"S\0".to_vec()
                } else {
                    b"N\0".to_vec()
                },
            ),
            (2, 5, 3, dms(lat)),
            (
                3,
                2,
                2,
                if lon < 0.0 {
                    b"W\0".to_vec()
                } else {
                    b"E\0".to_vec()
                },
            ),
            (4, 5, 3, dms(lon)),
        ];
        body.extend(ifd_bytes(&g, &mut data, data_start));
    }
    let mut tiff = b"MM\0\x2A\0\0\0\x08".to_vec();
    tiff.extend(body);
    tiff.extend(data);
    let mut app1 = b"Exif\0\0".to_vec();
    app1.extend(tiff);
    let mut out = vec![0xFF, 0xD8, 0xFF, 0xE1];
    out.extend(((app1.len() + 2) as u16).to_be_bytes());
    out.extend(app1);
    out.extend(&jpg[2..]);
    out
}

fn png_sized(w: u32, h: u32) -> Vec<u8> {
    let img = image::RgbImage::from_pixel(w, h, image::Rgb([20, 120, 220]));
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
    buf.into_inner()
}

fn gif_frames(frames: u8) -> Vec<u8> {
    let mut buf = Vec::new();
    {
        let mut enc = image::codecs::gif::GifEncoder::new(&mut buf);
        for i in 0..frames {
            let img = image::RgbaImage::from_pixel(8, 8, image::Rgba([i * 60, 10, 10, 255]));
            enc.encode_frame(image::Frame::new(img)).unwrap();
        }
    }
    buf
}

fn enc(s: &str) -> String {
    s.replace(' ', "%20").replace(',', "%2C")
}

/// 轮询直到条件成立（后台读取扩展元数据是异步的）。
fn eventually(what: &str, f: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(20);
    while !f() {
        assert!(Instant::now() < deadline, "等待超时：{what}");
        std::thread::sleep(Duration::from_millis(100));
    }
}

fn trash_is_empty(srv: &Server, who: &Acct) -> bool {
    srv.get(who, "/trash").items().is_empty()
}

fn album_ids(srv: &Server, who: &Acct, album: &str) -> Vec<String> {
    let r = srv.get(who, &format!("/photos?album={album}"));
    assert_eq!(r.status, 200, "{}", r.body);
    r.items()
        .iter()
        .map(|i| i["id"].as_str().unwrap().to_string())
        .collect()
}

fn new_album(srv: &Server, who: &Acct, name: &str) -> String {
    let r = srv.call(
        Some(who),
        "POST",
        "/photos/albums",
        Some(&json!({"name": name})),
    );
    assert_eq!(r.status, 201, "{}", r.body);
    r.data()["id"].as_str().unwrap().to_string()
}

fn ids(v: &[&str]) -> Value {
    json!({"file_ids": v})
}

#[test]
fn collections_never_cross_accounts() {
    let (srv, alice, bob) = two();
    let a_photo = srv.upload(&alice, None, "a.png", &png_bytes());
    let b_photo = srv.upload(&bob, None, "b.png", &png_bytes());
    let a_folder = srv.folder(&alice, None, "Private");
    let a_album = new_album(&srv, &alice, "Mine");
    srv.call(
        Some(&alice),
        "POST",
        &format!("/photos/albums/{a_album}/items"),
        Some(&ids(&[&a_photo])),
    );
    srv.call(
        Some(&alice),
        "POST",
        "/photos/favorites",
        Some(&ids(&[&a_photo])),
    );
    let b_album = new_album(&srv, &bob, "Bobs");

    // Bob 看不到、也动不了 Alice 的相册：全是 404，与不存在的 id 一致。
    let missing = srv.get(&bob, "/photos/albums/nope");
    assert_eq!(missing.status, 404);
    for (m, p, body) in [
        ("GET", format!("/photos/albums/{a_album}"), None),
        (
            "PATCH",
            format!("/photos/albums/{a_album}"),
            Some(json!({"name": "x"})),
        ),
        ("DELETE", format!("/photos/albums/{a_album}"), None),
        (
            "POST",
            format!("/photos/albums/{a_album}/items"),
            Some(ids(&[&b_photo])),
        ),
        (
            "DELETE",
            format!("/photos/albums/{a_album}/items"),
            Some(ids(&[&a_photo])),
        ),
        (
            "PUT",
            format!("/photos/albums/{a_album}/order"),
            Some(ids(&[&a_photo])),
        ),
        (
            "PUT",
            format!("/photos/albums/{a_album}/cover"),
            Some(json!({"file_id": a_photo})),
        ),
        ("GET", format!("/photos?album={a_album}"), None),
        ("GET", format!("/photos/timeline?album={a_album}"), None),
        (
            "PUT",
            format!("/folders/{a_folder}/hide-from-photos"),
            Some(json!({"hidden": true})),
        ),
    ] {
        let r = srv.call(Some(&bob), m, &p, body.as_ref());
        assert_eq!(r.status, 404, "{m} {p}: {}", r.body);
        assert_eq!(r.code(), missing.code(), "{m} {p} 与不存在的 id 应无差别");
    }
    // Bob 不能把 Alice 的照片放进自己的相册、收藏或隐藏，也不能用 Alice 的资料夹做筛选。
    for p in [
        format!("/photos/albums/{b_album}/items"),
        "/photos/favorites".to_string(),
        "/photos/hidden".to_string(),
    ] {
        let r = srv.call(Some(&bob), "POST", &p, Some(&ids(&[&a_photo])));
        assert_eq!(r.status, 404, "{p}: {}", r.body);
    }
    assert_eq!(
        srv.get(&bob, &format!("/photos?folder={a_folder}")).status,
        404
    );
    // 把 Alice 的照片 id 混进批量请求里，整批失败，自己的那张也不生效。
    let r = srv.call(
        Some(&bob),
        "POST",
        "/photos/favorites",
        Some(&ids(&[&b_photo, &a_photo])),
    );
    assert_eq!(r.status, 404);
    assert!(srv.get(&bob, "/photos?favorite=true").items().is_empty());

    // 列表、探索、重复、最大：Bob 只有自己的。
    let albums = srv.get(&bob, "/photos/albums");
    assert_eq!(albums.data().as_array().unwrap().len(), 1);
    assert_eq!(albums.data()[0]["id"], b_album);
    let r = srv.get(&bob, "/photos/largest");
    assert_eq!(r.data().as_array().unwrap().len(), 1);
    assert_eq!(r.data()[0]["id"], b_photo);
    assert!(
        srv.get(&bob, "/photos/duplicates").data()["groups"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    assert!(srv.get(&bob, "/photos?favorite=true").items().is_empty());
    // Alice 的数据没被动过。
    assert_eq!(album_ids(&srv, &alice, &a_album), [a_photo.as_str()]);
    assert_eq!(srv.get(&alice, "/photos?favorite=true").items().len(), 1);

    for p in [
        "/photos/albums",
        "/photos/explore",
        "/photos/duplicates",
        "/photos/largest",
    ] {
        assert_eq!(srv.call(None, "GET", p, None).status, 401, "{p}");
    }
    assert_eq!(
        srv.call(None, "POST", "/photos/favorites", Some(&ids(&[&a_photo])))
            .status,
        401
    );
}

#[test]
fn albums_are_virtual_trash_and_restore_follow_the_photo_and_deleting_an_album_keeps_photos() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let folder = srv.folder(&alice, None, "Trips");
    let p1 = srv.upload(&alice, Some(&folder), "one.png", &png_bytes());
    let p2 = srv.upload(&alice, None, "two.png", &png_bytes());
    let p3 = srv.upload(&alice, None, "three.png", &png_bytes());
    let txt = srv.upload(&alice, None, "note.txt", b"hello");
    let album = new_album(&srv, &alice, "  Summer  ");
    let path = format!("/photos/albums/{album}");
    let items_path = format!("{path}/items");

    let r = srv.call(
        Some(&alice),
        "POST",
        &items_path,
        Some(&ids(&[&p2, &p1, &p3])),
    );
    assert_eq!((r.status, r.data()["changed"].as_u64()), (200, Some(3)));
    // 再加一次：已在里面的忽略；加入不移动也不复制文件。
    let r = srv.call(Some(&alice), "POST", &items_path, Some(&ids(&[&p2])));
    assert_eq!(r.data()["changed"], 0);
    assert_eq!(srv.get(&alice, &path).data()["name"], "Summer");
    assert_eq!(
        album_ids(&srv, &alice, &album),
        [p2.clone(), p1.clone(), p3.clone()]
    );
    assert_eq!(srv.disk_files().len(), 4, "没有复制文件");
    let still = srv.list(&alice, Some(&folder));
    assert_eq!(still.items()[0]["id"], p1, "文件仍在原资料夹");
    // 不是图片 / 数量不对：404 / 400。
    assert_eq!(
        srv.call(Some(&alice), "POST", &items_path, Some(&ids(&[&txt])))
            .status,
        404
    );
    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            &items_path,
            Some(&json!({"file_ids": []}))
        )
        .status,
        400
    );

    // 相册内分页按位置，翻页顺序与整页一致。
    let mut seen = Vec::new();
    let mut cursor: Option<String> = None;
    loop {
        let mut q = format!("/photos?album={album}&limit=1");
        if let Some(c) = &cursor {
            q.push_str(&format!("&cursor={c}"));
        }
        let r = srv.get(&alice, &q);
        seen.extend(
            r.items()
                .iter()
                .map(|i| i["id"].as_str().unwrap().to_string()),
        );
        match r.data()["next_cursor"].as_str() {
            Some(c) => cursor = Some(c.to_string()),
            None => break,
        }
    }
    assert_eq!(seen, [p2.clone(), p1.clone(), p3.clone()]);

    // 重排：给出的排最前，其余保持相对顺序；非成员或重复为 400。
    let order = format!("{path}/order");
    let r = srv.call(Some(&alice), "PUT", &order, Some(&ids(&[&p3])));
    assert_eq!(r.status, 204);
    assert_eq!(
        album_ids(&srv, &alice, &album),
        [p3.clone(), p2.clone(), p1.clone()]
    );
    for bad in [ids(&[&p3, &p3]), ids(&[&txt])] {
        assert_eq!(
            srv.call(Some(&alice), "PUT", &order, Some(&bad)).status,
            400
        );
    }

    // 封面：缺省是第一张；可指定相册里的；不在相册里的 404。
    let cover = format!("{path}/cover");
    assert_eq!(srv.get(&alice, &path).data()["cover_file_id"], p3);
    let r = srv.call(Some(&alice), "PUT", &cover, Some(&json!({"file_id": p1})));
    assert_eq!(r.data()["cover_file_id"], p1);
    let stray = srv.upload(&alice, None, "stray.png", &png_bytes());
    assert_eq!(
        srv.call(
            Some(&alice),
            "PUT",
            &cover,
            Some(&json!({"file_id": stray}))
        )
        .status,
        404
    );

    // 进回收站：离开相册（数量与封面随之变化），还原后回到原来的位置。
    srv.delete_file(&alice, &p1);
    assert_eq!(album_ids(&srv, &alice, &album), [p3.clone(), p2.clone()]);
    let a = srv.get(&alice, &path);
    assert_eq!(a.data()["item_count"], 2);
    assert_eq!(
        a.data()["cover_file_id"],
        p3,
        "封面被丢进回收站，回到第一张"
    );
    let tid = srv.trash_id(&alice, &p1);
    srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(
        album_ids(&srv, &alice, &album),
        [p3.clone(), p2.clone(), p1.clone()]
    );
    assert_eq!(
        srv.get(&alice, &path).data()["cover_file_id"],
        p1,
        "还原后指定的封面回来"
    );

    // 移出相册只删成员关系。
    let r = srv.call(Some(&alice), "DELETE", &items_path, Some(&ids(&[&p2])));
    assert_eq!(r.data()["changed"], 1);
    assert_eq!(album_ids(&srv, &alice, &album), [p3.clone(), p1.clone()]);
    assert_eq!(
        srv.get(&alice, "/photos").items().len(),
        4,
        "照片仍在照片流里"
    );

    // 删除相册：204，照片与文件原样保留。
    let before = srv.disk_files().len();
    assert_eq!(srv.call(Some(&alice), "DELETE", &path, None).status, 204);
    assert_eq!(srv.get(&alice, &path).status, 404);
    assert!(
        srv.get(&alice, "/photos/albums")
            .data()
            .as_array()
            .unwrap()
            .is_empty()
    );
    assert_eq!(srv.get(&alice, "/photos").items().len(), 4);
    assert_eq!(srv.disk_files().len(), before);
    assert!(trash_is_empty(&srv, &alice), "删相册不会把照片送进回收站");

    // 收藏同理：进回收站不丢，还原后回来。
    srv.call(
        Some(&alice),
        "POST",
        "/photos/favorites",
        Some(&ids(&[&p2])),
    );
    srv.delete_file(&alice, &p2);
    assert!(srv.get(&alice, "/photos?favorite=true").items().is_empty());
    let tid = srv.trash_id(&alice, &p2);
    srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(srv.get(&alice, "/photos?favorite=true").items().len(), 1);
    let r = srv.call(
        Some(&alice),
        "DELETE",
        "/photos/favorites",
        Some(&ids(&[&p2])),
    );
    assert_eq!(r.data()["changed"], 1);
    assert!(srv.get(&alice, "/photos?favorite=true").items().is_empty());
    // 名称校验。
    for bad in ["", "   "] {
        assert_eq!(
            srv.call(
                Some(&alice),
                "POST",
                "/photos/albums",
                Some(&json!({"name": bad}))
            )
            .status,
            400
        );
    }
}

#[test]
fn hidden_folders_and_hidden_photos_are_excluded_everywhere_but_stay_in_drive() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let secret = srv.folder(&alice, None, "Secret");
    let inner = srv.folder(&alice, Some(&secret), "Inner");
    let open = srv.upload(&alice, None, "open.png", &png_bytes());
    let s1 = srv.upload(&alice, Some(&secret), "s1.png", &png_bytes());
    let s2 = srv.upload(&alice, Some(&inner), "s2.png", &png_bytes());
    let album = new_album(&srv, &alice, "Mixed");
    let album_items = format!("/photos/albums/{album}/items");
    srv.call(
        Some(&alice),
        "POST",
        &album_items,
        Some(&ids(&[&open, &s1])),
    );
    srv.call(
        Some(&alice),
        "POST",
        "/photos/favorites",
        Some(&ids(&[&s1, &open])),
    );
    let smart = srv
        .call(
            Some(&alice),
            "POST",
            "/photos/albums",
            Some(&json!({"name": "Faves", "filter": {"favorite": true}})),
        )
        .data()["id"]
        .as_str()
        .unwrap()
        .to_string();
    assert_eq!(
        srv.get(&alice, &format!("/photos/albums/{smart}")).data()["item_count"],
        2
    );

    let hide = |folder: &str, hidden: bool| {
        srv.call(
            Some(&alice),
            "PUT",
            &format!("/folders/{folder}/hide-from-photos"),
            Some(&json!({"hidden": hidden})),
        )
    };
    let r = hide(&secret, true);
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["hide_from_photos"], true);
    let listed = srv.list(&alice, None);
    let f = listed.items().iter().find(|i| i["id"] == secret).unwrap();
    assert_eq!(f["hide_from_photos"], true, "文件列表里能看到开关");
    assert_eq!(hide(&open, true).status, 400, "只有资料夹可以设置");

    // 每个照片视图都不含隐藏资料夹（含子资料夹）里的图片。
    let only_open = ["open.png"];
    let none: Vec<String> = Vec::new();
    assert_eq!(photo_names(&srv.get(&alice, "/photos")), only_open);
    assert_eq!(
        photo_names(&srv.get(&alice, "/photos?favorite=true")),
        only_open
    );
    assert_eq!(
        photo_names(&srv.get(&alice, &format!("/photos?album={album}"))),
        only_open
    );
    assert_eq!(
        photo_names(&srv.get(&alice, &format!("/photos?album={smart}"))),
        only_open
    );
    assert_eq!(photo_names(&srv.get(&alice, "/photos?hidden=only")), none);
    assert_eq!(
        photo_names(&srv.get(&alice, &format!("/photos?folder={secret}"))),
        none
    );
    assert_eq!(
        srv.get(&alice, &format!("/photos/albums/{album}")).data()["item_count"],
        1
    );
    assert_eq!(
        srv.get(&alice, &format!("/photos/albums/{smart}")).data()["item_count"],
        1
    );
    let days = srv.get(&alice, "/photos/timeline");
    let total: i64 = days.data()["days"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| d["count"].as_i64().unwrap())
        .sum();
    assert_eq!(total, 1);
    let ex = srv.get(&alice, "/photos/explore");
    let folders = ex.data()["folders"].as_array().unwrap();
    assert!(
        folders.iter().all(|f| f["folder_id"].is_null()),
        "探索里没有隐藏资料夹：{}",
        ex.body
    );
    assert_eq!(
        srv.get(&alice, "/photos/largest")
            .data()
            .as_array()
            .unwrap()
            .len(),
        1
    );
    // 在文件视图里它们原样都在。
    assert_eq!(
        srv.list(&alice, Some(&secret))
            .items()
            .iter()
            .filter(|i| i["id"] == s1)
            .count(),
        1
    );
    assert_eq!(srv.list(&alice, Some(&inner)).items().len(), 1);
    // 隐藏资料夹里的照片也不能被选作封面。
    let cover = srv.call(
        Some(&alice),
        "PUT",
        &format!("/photos/albums/{album}/cover"),
        Some(&json!({"file_id": s1})),
    );
    assert_eq!(cover.status, 404);

    // 关掉开关：全部回来。
    hide(&secret, false);
    assert_eq!(srv.get(&alice, "/photos").items().len(), 3);
    assert_eq!(
        srv.get(&alice, &format!("/photos/albums/{album}")).data()["item_count"],
        2
    );

    // 个别隐藏：离开时间线与收藏；仍在「已隐藏」视图与手动相册里；可取消。
    let r = srv.call(Some(&alice), "POST", "/photos/hidden", Some(&ids(&[&s2])));
    assert_eq!(r.data()["changed"], 1);
    assert!(!photo_names(&srv.get(&alice, "/photos")).contains(&"s2.png".to_string()));
    assert_eq!(
        photo_names(&srv.get(&alice, "/photos?hidden=only")),
        ["s2.png"]
    );
    srv.call(Some(&alice), "POST", &album_items, Some(&ids(&[&s2])));
    assert!(
        photo_names(&srv.get(&alice, &format!("/photos?album={album}")))
            .contains(&"s2.png".to_string())
    );
    assert_eq!(srv.get(&alice, "/photos?hidden=maybe").status, 400);
    srv.call(Some(&alice), "DELETE", "/photos/hidden", Some(&ids(&[&s2])));
    assert_eq!(srv.get(&alice, "/photos").items().len(), 3);
}

#[test]
fn automatic_categories_places_and_cameras_on_sample_files() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let md = chrono::Utc::now().format("%m:%d").to_string();
    srv.upload(
        &alice,
        None,
        "paris.jpg",
        &exif_jpeg(
            "Canon",
            "Canon EOS R5",
            "2019:07:01 12:30:45",
            Some((48.853, 2.349)),
        ),
    );
    srv.upload(
        &alice,
        None,
        "otd.jpg",
        &exif_jpeg("Apple", "iPhone 15", &format!("2020:{md} 10:00:00"), None),
    );
    srv.upload(
        &alice,
        None,
        "Screenshot 2024-01-01.png",
        &png_sized(300, 200),
    );
    srv.upload(&alice, None, "IMG_9.png", &png_sized(1170, 2532));
    srv.upload(&alice, None, "wide.png", &png_sized(2600, 1000));
    srv.upload(&alice, None, "anim.gif", &gif_frames(3));
    srv.upload(&alice, None, "still.gif", &gif_frames(1));
    srv.upload(&alice, None, "big.png", &vec![0u8; 10 * 1024 * 1024]);
    srv.upload(&alice, None, "plain.png", &png_sized(640, 480));

    eventually("扩展元数据读完", || {
        let r = srv.get(&alice, "/photos/explore");
        let cats = r.data()["categories"].as_array().unwrap();
        r.data()["places"].as_array().is_some_and(|p| !p.is_empty())
            && cats.iter().any(|c| c["name"] == "animated")
            && r.data()["cameras"].as_array().is_some_and(|c| c.len() == 2)
    });

    let names = |q: &str| {
        let mut n = photo_names(&srv.get(&alice, &format!("/photos?{q}")));
        n.sort();
        n
    };
    assert_eq!(
        names("category=screenshots"),
        ["IMG_9.png", "Screenshot 2024-01-01.png"]
    );
    assert_eq!(names("category=panoramas"), ["wide.png"]);
    assert_eq!(names("category=animated"), ["anim.gif"]);
    assert_eq!(names("category=large"), ["big.png"]);
    assert_eq!(names("category=on_this_day"), ["otd.jpg"]);
    assert_eq!(
        names(&format!("camera={}", enc("Canon EOS R5"))),
        ["paris.jpg"]
    );
    assert_eq!(
        names(&format!("camera={}", enc("Apple iPhone 15"))),
        ["otd.jpg"]
    );
    assert_eq!(names(&format!("place={}", enc("Paris, FR"))), ["paris.jpg"]);
    assert_eq!(srv.get(&alice, "/photos?category=bogus").status, 400);

    let r = srv.get(&alice, "/photos");
    let find = |n: &str| r.items().iter().find(|i| i["name"] == n).unwrap().clone();
    let paris = find("paris.jpg");
    assert_eq!(paris["camera"], "Canon EOS R5");
    assert_eq!(paris["place"], "Paris, FR");
    assert!((paris["gps"]["latitude"].as_f64().unwrap() - 48.853).abs() < 0.001);
    assert!((paris["gps"]["longitude"].as_f64().unwrap() - 2.349).abs() < 0.001);
    assert_eq!(find("still.gif")["animated"], false);
    assert_eq!(find("anim.gif")["animated"], true);

    // 探索页：每个分类的计数与封面，机型、地点、资料夹。
    let ex = srv.get(&alice, "/photos/explore");
    let count = |c: &str| {
        ex.data()["categories"]
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["name"] == c)
            .map(|e| e["count"].as_i64().unwrap())
    };
    assert_eq!(count("screenshots"), Some(2));
    assert_eq!(count("panoramas"), Some(1));
    assert_eq!(count("animated"), Some(1));
    assert_eq!(count("large"), Some(1));
    assert_eq!(count("on_this_day"), Some(1));
    let cameras: Vec<&str> = ex.data()["cameras"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["name"].as_str().unwrap())
        .collect();
    assert_eq!(cameras, ["Apple iPhone 15", "Canon EOS R5"]);
    assert_eq!(ex.data()["places"][0]["name"], "Paris, FR");
    assert!(ex.data()["places"][0]["cover_file_id"].as_str().is_some());
    assert_eq!(ex.data()["folders"][0]["count"], 9);

    // 最大照片：大的在前。
    let big = srv.get(&alice, "/photos/largest?limit=2");
    assert_eq!(big.data().as_array().unwrap().len(), 2);
    assert_eq!(big.data()[0]["name"], "big.png");

    // 智能相册：保存的筛选条件，自动更新、可编辑；成员不能手动增删。
    let r = srv.call(
        Some(&alice),
        "POST",
        "/photos/albums",
        Some(&json!({"name": "Wide", "filter": {"category": "panoramas"}})),
    );
    assert_eq!(r.status, 201, "{}", r.body);
    assert_eq!(r.data()["kind"], "smart");
    let sid = r.data()["id"].as_str().unwrap().to_string();
    assert_eq!(r.data()["item_count"], 1);
    srv.upload(&alice, None, "wide2.png", &png_sized(3000, 1000));
    assert_eq!(
        srv.get(&alice, &format!("/photos/albums/{sid}")).data()["item_count"],
        2,
        "新照片自动进入"
    );
    assert_eq!(album_ids(&srv, &alice, &sid).len(), 2);
    let r = srv.call(
        Some(&alice),
        "PATCH",
        &format!("/photos/albums/{sid}"),
        Some(&json!({"name": "Cameras", "filter": {"camera": "Canon EOS R5"}})),
    );
    assert_eq!((r.status, r.data()["item_count"].as_i64()), (200, Some(1)));
    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            &format!("/photos/albums/{sid}/items"),
            Some(&ids(&["x"]))
        )
        .status,
        400
    );
    assert_eq!(
        srv.call(
            Some(&alice),
            "POST",
            "/photos/albums",
            Some(&json!({"name": "Empty", "filter": {}}))
        )
        .status,
        400
    );
    let manual = new_album(&srv, &alice, "Manual");
    assert_eq!(
        srv.call(
            Some(&alice),
            "PATCH",
            &format!("/photos/albums/{manual}"),
            Some(&json!({"filter": {"favorite": true}}))
        )
        .status,
        400
    );
}

#[test]
fn duplicates_are_found_by_content_and_never_deleted_automatically() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Backup");
    let same = exif_jpeg("Nikon", "D850", "2018:03:03 03:03:03", None);
    let a1 = srv.upload(&alice, None, "orig.jpg", &same);
    let a2 = srv.upload(&alice, Some(&folder), "copy.jpg", &same);
    let a3 = srv.upload(&alice, Some(&folder), "copy2.jpg", &same);
    srv.upload(&alice, None, "other.png", &png_bytes());
    srv.upload(&bob, None, "bobs.jpg", &same);

    let groups = || {
        srv.get(&alice, "/photos/duplicates").data()["groups"]
            .as_array()
            .unwrap()
            .clone()
    };
    eventually("哈希读完", || !groups().is_empty());
    let g = groups();
    assert_eq!(g.len(), 1, "只有一组，且不含 Bob 的同内容文件：{g:?}");
    let items = g[0]["items"].as_array().unwrap();
    assert_eq!(items.len(), 3);
    let size = g[0]["size_bytes"].as_i64().unwrap();
    assert_eq!(g[0]["wasted_bytes"].as_i64().unwrap(), size * 2);
    let mut got: Vec<&str> = items.iter().map(|i| i["id"].as_str().unwrap()).collect();
    got.sort();
    let mut want = vec![a1.as_str(), a2.as_str(), a3.as_str()];
    want.sort();
    assert_eq!(got, want);

    // 找出来而已：什么都没删，回收站是空的，文件仍在盘上；再查一遍结果不变。
    std::thread::sleep(Duration::from_millis(500));
    assert_eq!(groups().len(), 1);
    assert_eq!(srv.get(&alice, "/photos").items().len(), 4);
    assert!(trash_is_empty(&srv, &alice));
    assert_eq!(srv.disk_files().len(), 5);

    // 用户确认后「留一张，其余进回收站」：走已有的删除接口，可还原；组随之消失。
    srv.delete_file(&alice, &a2);
    srv.delete_file(&alice, &a3);
    assert!(groups().is_empty());
    assert_eq!(srv.get(&bob, "/photos").items().len(), 1, "Bob 的不受影响");
    let tid = srv.trash_id(&alice, &a2);
    srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(groups().len(), 1);
}

#[test]
fn photo_collection_changes_are_audited_and_pushed_over_sse_to_the_owner_only() {
    let (srv, alice, bob) = two();
    let p = srv.upload(&alice, None, "a.png", &png_bytes());
    let mut a = srv.events(&alice);
    let mut b = srv.events(&bob);
    assert_eq!(a.next(Duration::from_secs(5)).unwrap().0, "usage");
    assert_eq!(b.next(Duration::from_secs(5)).unwrap().0, "usage");

    let album = new_album(&srv, &alice, "Live");
    assert!(
        a.wait_for("photos.changed", |d| d["scope"] == "albums")
            .is_some()
    );
    srv.call(
        Some(&alice),
        "POST",
        &format!("/photos/albums/{album}/items"),
        Some(&ids(&[&p])),
    );
    assert!(
        a.wait_for("photos.changed", |d| d["scope"] == "album"
            && d["album_id"] == album.as_str())
            .is_some()
    );
    srv.call(Some(&alice), "POST", "/photos/favorites", Some(&ids(&[&p])));
    assert!(
        a.wait_for("photos.changed", |d| d["scope"] == "favorites")
            .is_some()
    );
    srv.call(Some(&alice), "POST", "/photos/hidden", Some(&ids(&[&p])));
    assert!(
        a.wait_for("photos.changed", |d| d["scope"] == "hidden")
            .is_some()
    );
    assert!(
        !b.sees("photos.changed", Duration::from_secs(1)),
        "别的账户收到了合集事件"
    );

    let folder = srv.folder(&alice, None, "F");
    srv.call(
        Some(&alice),
        "PUT",
        &format!("/folders/{folder}/hide-from-photos"),
        Some(&json!({"hidden": true})),
    );
    assert!(
        a.wait_for("files", |d| d["kind"] == "updated"
            && d["file"]["hide_from_photos"] == true)
            .is_some()
    );
    srv.call(
        Some(&alice),
        "DELETE",
        &format!("/photos/albums/{album}"),
        None,
    );

    eventually("审计日志落盘", || {
        let log = srv.log_text();
        [
            "album.create",
            "album.add",
            "photo.favorite",
            "photo.hide",
            "folder.hide_from_photos",
            "album.delete",
        ]
        .iter()
        .all(|e| log.contains(e))
    });
}

/// 一个把收到的所有字节都记下来的「代理」：服务进程的出站请求经 `HTTP(S)_PROXY` 进来。
struct Capture {
    port: u16,
    seen: std::sync::Arc<std::sync::Mutex<Vec<u8>>>,
}

fn capture_proxy() -> Capture {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
    let sink = seen.clone();
    std::thread::spawn(move || {
        for conn in listener.incoming().flatten() {
            let sink = sink.clone();
            std::thread::spawn(move || {
                let mut conn = conn;
                let mut buf = [0u8; 4096];
                while let Ok(n) = conn.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    sink.lock().unwrap().extend(&buf[..n]);
                }
            });
        }
    });
    Capture { port, seen }
}

#[test]
fn no_network_request_carries_photo_coordinates() {
    let proxy = capture_proxy();
    let url = format!("http://127.0.0.1:{}", proxy.port);
    let srv = Server::start_with(&[
        ("HTTP_PROXY", &url),
        ("HTTPS_PROXY", &url),
        ("ALL_PROXY", &url),
        ("http_proxy", &url),
        ("https_proxy", &url),
    ]);
    let alice = srv.signup("alice");
    // 东京的坐标；地点完全在本机由内置城市表算出。
    srv.upload(
        &alice,
        None,
        "tokyo.jpg",
        &exif_jpeg("Sony", "A7", "2023:04:05 06:07:08", Some((35.690, 139.692))),
    );
    eventually("地点算出", || {
        srv.get(&alice, "/photos")
            .items()
            .first()
            .is_some_and(|i| i["place"] == "Tokyo, JP")
    });
    // 给后台任务一点时间发出任何可能的请求，然后检查代理看到的全部字节。
    // （「根本不联网」是最强的保证；源码层面的保证见 `places` 模块的单元测试。）
    std::thread::sleep(Duration::from_secs(2));
    let seen = String::from_utf8_lossy(&proxy.seen.lock().unwrap()).to_string();
    for needle in [
        "35.69",
        "139.69",
        "35.690",
        "139.692",
        "Tokyo",
        "tokyo.jpg",
        "latitude",
    ] {
        assert!(!seen.contains(needle), "出站请求里出现了 {needle}：{seen}");
    }
}

#[test]
fn photos_settings_are_per_account_and_find_the_photos_folder() {
    let (srv, alice, bob) = two();
    let r = srv.get(&alice, "/me/photos-settings");
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["organize_by_month"], false);
    assert!(
        r.data()["folder_id"].is_null(),
        "第一次上传前还没有 Photos 文件夹"
    );

    // 空 PATCH 不改任何东西。
    let r = srv.call(
        Some(&alice),
        "PATCH",
        "/me/photos-settings",
        Some(&json!({})),
    );
    assert_eq!(r.status, 200);
    assert_eq!(r.data()["organize_by_month"], false);

    // Bob 有一个同名文件夹、Alice 的子目录里也有一个：都不是 Alice 的根 Photos。
    let bobs_photos = srv.folder(&bob, None, "Photos");
    let other = srv.folder(&alice, None, "Other");
    srv.folder(&alice, Some(&other), "Photos");
    assert!(srv.get(&alice, "/me/photos-settings").data()["folder_id"].is_null());
    let photos = srv.folder(&alice, None, "Photos");
    assert_eq!(
        srv.get(&alice, "/me/photos-settings").data()["folder_id"],
        photos.as_str()
    );

    let r = srv.call(
        Some(&alice),
        "PATCH",
        "/me/photos-settings",
        Some(&json!({"organize_by_month": true})),
    );
    assert_eq!(r.data()["organize_by_month"], true);
    assert_eq!(r.data()["folder_id"], photos.as_str());
    assert_eq!(
        srv.get(&alice, "/me/photos-settings").data()["organize_by_month"],
        true
    );
    let b = srv.get(&bob, "/me/photos-settings");
    assert_eq!(b.data()["organize_by_month"], false, "设置按账户隔离");
    assert_eq!(b.data()["folder_id"], bobs_photos.as_str());

    // 放进回收站后不再算「已有」。
    srv.delete_file(&alice, &photos);
    assert!(srv.get(&alice, "/me/photos-settings").data()["folder_id"].is_null());
    assert_eq!(
        srv.call(None, "GET", "/me/photos-settings", None).status,
        401
    );
    assert_eq!(
        srv.call(None, "PATCH", "/me/photos-settings", Some(&json!({})))
            .status,
        401
    );
}

#[test]
fn photo_count_matches_the_list_filters_and_is_per_account() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Trips");
    let a = srv.upload(&alice, None, "a.png", &png_bytes());
    let b = srv.upload(&alice, Some(&folder), "b.png", &png_bytes());
    srv.upload(&alice, Some(&folder), "c.png", &png_bytes());
    srv.upload(&bob, None, "bobs.png", &png_bytes());
    let total = |q: &str| {
        let r = srv.get(&alice, &format!("/photos/count{q}"));
        assert_eq!(r.status, 200, "{}", r.body);
        r.data()["total"].as_i64().unwrap()
    };
    assert_eq!(total(""), 3, "不含 Bob 的");
    assert_eq!(total(&format!("?folder={folder}")), 2);
    assert_eq!(total("?limit=1&cursor=ignored"), 3, "忽略 cursor 与 limit");
    srv.call(Some(&alice), "POST", "/photos/favorites", Some(&ids(&[&a])));
    assert_eq!(total("?favorite=true"), 1);
    assert_eq!(
        total("?favorite=true") as usize,
        srv.get(&alice, "/photos?favorite=true").items().len()
    );
    srv.call(Some(&alice), "POST", "/photos/hidden", Some(&ids(&[&b])));
    assert_eq!(total(""), 2);
    assert_eq!(total("?hidden=only"), 1);
    let album = new_album(&srv, &alice, "Mine");
    srv.call(
        Some(&alice),
        "POST",
        &format!("/photos/albums/{album}/items"),
        Some(&ids(&[&a, &b])),
    );
    assert_eq!(total(&format!("?album={album}")), 2, "手动相册含个别隐藏的");
    srv.delete_file(&alice, &a);
    assert_eq!(total(""), 1, "回收站里的不计");
    assert_eq!(srv.get(&alice, "/photos/count?from=bad").status, 400);
    assert_eq!(srv.get(&alice, "/photos/count?folder=nope").status, 404);
    assert_eq!(
        srv.get(&bob, &format!("/photos/count?album={album}"))
            .status,
        404
    );
    assert_eq!(
        srv.get(&bob, &format!("/photos/count?folder={folder}"))
            .status,
        404
    );
    assert_eq!(srv.call(None, "GET", "/photos/count", None).status, 401);
}

#[test]
fn photos_carry_hidden_and_explore_reports_pending_scans() {
    let (srv, alice, bob) = two();
    let p = srv.upload(&alice, None, "a.png", &png_bytes());
    srv.upload(&alice, None, "b.png", &png_bytes());
    srv.upload(&bob, None, "bobs.png", &png_bytes());
    let album = new_album(&srv, &alice, "Mine");
    srv.call(Some(&alice), "POST", "/photos/hidden", Some(&ids(&[&p])));
    srv.call(
        Some(&alice),
        "POST",
        &format!("/photos/albums/{album}/items"),
        Some(&ids(&[&p])),
    );
    let marks = |r: &Resp| -> Vec<(String, bool)> {
        r.items()
            .iter()
            .map(|i| {
                (
                    i["name"].as_str().unwrap().to_string(),
                    i["hidden"].as_bool().unwrap(),
                )
            })
            .collect()
    };
    assert_eq!(
        marks(&srv.get(&alice, "/photos")),
        [("b.png".to_string(), false)]
    );
    assert_eq!(
        marks(&srv.get(&alice, "/photos?hidden=only")),
        [("a.png".to_string(), true)]
    );
    assert_eq!(
        marks(&srv.get(&alice, &format!("/photos?album={album}"))),
        [("a.png".to_string(), true)]
    );

    // 后台读完扩展元数据后 pending 归零。
    eventually("扩展元数据读完", || {
        srv.get(&alice, "/photos/explore").data()["pending"] == 0
            && srv.get(&bob, "/photos/explore").data()["pending"] == 0
    });
    assert_eq!(srv.call(None, "GET", "/photos/explore", None).status, 401);
}

#[test]
fn batch_delete_is_atomic_isolated_and_undoable() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Dir");
    let a = srv.upload(&alice, None, "a.png", &png_bytes());
    let b = srv.upload(&alice, Some(&folder), "b.png", &png_bytes());
    srv.upload(&alice, None, "c.png", &png_bytes());
    let bobs = srv.upload(&bob, None, "bobs.png", &png_bytes());

    // 别人的 id 或不存在的 id：整批 404，什么都不动。
    for bad in [bobs.as_str(), "nope"] {
        let r = srv.call(
            Some(&alice),
            "POST",
            "/files/batch-delete",
            Some(&json!({"ids": [a, bad]})),
        );
        assert_eq!(r.status, 404, "{}", r.body);
    }
    assert_eq!(srv.get(&alice, "/photos").items().len(), 3);
    assert!(trash_is_empty(&srv, &alice));
    assert_eq!(srv.get(&bob, "/photos").items().len(), 1);
    for body in [json!({"ids": []}), json!({"ids": vec!["x"; 1001]})] {
        let r = srv.call(Some(&alice), "POST", "/files/batch-delete", Some(&body));
        assert_eq!(r.status, 400, "{}", r.body);
    }
    let anon = srv.call(
        None,
        "POST",
        "/files/batch-delete",
        Some(&json!({"ids": [a]})),
    );
    assert_eq!(anon.status, 401);

    // 重复 id 只算一次；资料夹与其子孙同时给出时，子孙随资料夹走、不另建记录。
    let r = srv.call(
        Some(&alice),
        "POST",
        "/files/batch-delete",
        Some(&json!({"ids": [a, a, folder, b]})),
    );
    assert_eq!(r.status, 200, "{}", r.body);
    let items = r.data()["items"].as_array().unwrap();
    assert_eq!(items.len(), 2, "{items:?}");
    assert_eq!(srv.get(&alice, "/trash").items().len(), 2);
    assert_eq!(srv.get(&alice, "/photos").items().len(), 1);
    assert_eq!(srv.get(&bob, "/photos").items().len(), 1);

    // Bob 不能用 Alice 的 trash_id 还原；Alice 用返回的 trash_id 撤销。
    let trash_of = |id: &str| {
        items.iter().find(|i| i["id"] == id).unwrap()["trash_id"]
            .as_str()
            .unwrap()
            .to_string()
    };
    let restore = format!("/trash/{}/restore", trash_of(&a));
    assert_eq!(srv.call(Some(&bob), "POST", &restore, None).status, 404);
    assert_eq!(srv.call(Some(&alice), "POST", &restore, None).status, 200);
    let names = photo_names(&srv.get(&alice, "/photos"));
    assert!(
        names.contains(&"a.png".to_string()) && names.contains(&"c.png".to_string()),
        "{names:?}"
    );
}

#[test]
fn folder_color_set_clear_validate_and_stay_owner_only() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Colorful");
    let file = srv.upload(&alice, None, "a.txt", b"a");
    let put = |who: &Acct, id: &str, color: Value| {
        srv.call(
            Some(who),
            "PUT",
            &format!("/folders/{id}/color"),
            Some(&json!({"color": color})),
        )
    };
    let color_of = |who: &Acct, id: &str| {
        srv.list(who, None)
            .items()
            .iter()
            .find(|i| i["id"] == id)
            .unwrap()["color"]
            .clone()
    };

    assert_eq!(color_of(&alice, &folder), Value::Null, "默认无颜色");
    for c in ["red", "orange", "yellow", "green", "blue", "purple", "gray"] {
        let r = put(&alice, &folder, json!(c));
        assert_eq!(r.status, 200, "{}", r.body);
        assert_eq!(r.data()["color"], c);
        assert_eq!(color_of(&alice, &folder), c, "列表里能看到颜色");
    }
    // 重命名不丢颜色；搜索也带颜色。
    let r = srv.call(
        Some(&alice),
        "PATCH",
        &format!("/files/{folder}"),
        Some(&json!({"name": "Renamed"})),
    );
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(
        srv.get(&alice, "/search?q=Renamed").items()[0]["color"],
        "gray"
    );

    // 非法值：400 + 稳定错误码，且不改动原值。
    for bad in ["pink", "RED", "", " red"] {
        let r = put(&alice, &folder, json!(bad));
        assert_eq!(r.status, 400, "{bad}: {}", r.body);
        assert_eq!(r.body["error"]["code"], "INVALID_FOLDER_COLOR");
    }
    assert_eq!(color_of(&alice, &folder), "gray");
    // 文件不能着色；他人的资料夹一律 404 且不改动。
    assert_eq!(put(&alice, &file, json!("red")).status, 400);
    assert_eq!(put(&bob, &folder, json!("red")).status, 404);
    assert_eq!(put(&bob, &folder, json!(null)).status, 404);
    assert_eq!(color_of(&alice, &folder), "gray");
    assert_eq!(
        srv.call(
            None,
            "PUT",
            &format!("/folders/{folder}/color"),
            Some(&json!({"color": "red"}))
        )
        .status,
        401
    );

    // 分享绝不外露所有者的颜色：公开页、「与我共享」、共享夹内的子项与元数据都是 color: null（字段仍在）。
    let sub = srv.folder(&alice, Some(&folder), "Sub");
    assert_eq!(put(&alice, &sub, json!("red")).status, 200);
    let link = srv.share(&alice, &folder, json!({}));
    let token = link["token"].as_str().unwrap();
    let public = srv.call(None, "GET", &format!("/public/shares/{token}"), None);
    assert_eq!(public.data().get("color"), Some(&Value::Null));
    let share = srv.share(&alice, &folder, json!({"recipient_ids": [bob.id]}));
    let sid = share["id"].as_str().unwrap();
    let received = srv.get(&bob, "/shares/received");
    assert_eq!(received.items()[0].get("color"), Some(&Value::Null));
    let kids = srv.get(&bob, &format!("/shares/received/{sid}/files"));
    assert_eq!(kids.items()[0]["name"], "Sub");
    assert_eq!(kids.items()[0].get("color"), Some(&Value::Null));
    let meta = srv.get(&bob, &format!("/shares/received/{sid}/files/{sub}"));
    assert_eq!(meta.data().get("color"), Some(&Value::Null));
    // 所有者自己看到的颜色不受影响。
    assert_eq!(srv.list(&alice, Some(&folder)).items()[0]["color"], "red");

    // 回收站列表保留颜色，恢复后不变。
    srv.delete_file(&alice, &folder);
    let trash = srv.get(&alice, "/trash");
    let item = trash
        .items()
        .iter()
        .find(|i| i["file_id"] == folder.as_str())
        .unwrap();
    assert_eq!(item["color"], "gray");
    let tid = srv.trash_id(&alice, &folder);
    assert_eq!(
        srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None)
            .status,
        200
    );
    assert_eq!(color_of(&alice, &folder), "gray");

    // 清除。
    let r = put(&alice, &folder, Value::Null);
    assert_eq!(r.status, 200);
    assert_eq!(r.data()["color"], Value::Null);
    assert_eq!(color_of(&alice, &folder), Value::Null);
}

// =====================================================================
// 覆盖保存文本内容（R-083）
// =====================================================================

impl Server {
    /// `PUT /files/{id}/content`；`if_match` 为 None 时不带请求头。
    fn save_content(&self, who: &Acct, id: &str, if_match: Option<&str>, body: &[u8]) -> Resp {
        let mut h = vec![("Authorization".to_string(), format!("Bearer {}", who.token))];
        if let Some(v) = if_match {
            h.push(("If-Match".into(), v.into()));
        }
        self.send("PUT", &format!("/files/{id}/content"), &h, body)
    }

    fn updated_at(&self, who: &Acct, id: &str) -> String {
        let r = self.get(who, &format!("/files/{id}"));
        r.data()["updated_at"].as_str().unwrap().to_string()
    }
}

#[test]
fn save_content_replaces_the_file_atomically_and_bumps_the_version() {
    let (srv, alice, _bob) = two();
    let id = srv.upload(&alice, None, "note.md", b"# old");
    let v0 = srv.updated_at(&alice, &id);

    let r = srv.save_content(
        &alice,
        &id,
        Some(&format!("\"{v0}\"")),
        "# 新内容\n".as_bytes(),
    );
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["size_bytes"], "# 新内容\n".len());
    let v1 = r.data()["updated_at"].as_str().unwrap().to_string();
    assert_ne!(v0, v1);
    assert_eq!(srv.updated_at(&alice, &id), v1);
    assert_eq!(
        srv.get(&alice, &format!("/files/{id}/raw")).raw,
        "# 新内容\n".as_bytes()
    );

    // 不带引号的版本号也接受；用新版本可继续保存，磁盘上不留临时文件。
    let r = srv.save_content(&alice, &id, Some(&v1), b"third");
    assert_eq!(r.status, 200, "{}", r.body);
    let mut files = Vec::new();
    walk(&srv.dir.join("drive"), &mut files);
    assert!(
        files.iter().all(|p| !p.to_string_lossy().contains(".tmp-")),
        "{files:?}"
    );

    // 空内容也是合法内容。
    let v2 = srv.updated_at(&alice, &id);
    let r = srv.save_content(&alice, &id, Some(&v2), b"");
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["size_bytes"], 0);
}

#[test]
fn save_content_needs_a_current_if_match() {
    let (srv, alice, _bob) = two();
    let id = srv.upload(&alice, None, "a.md", b"one");
    let v0 = srv.updated_at(&alice, &id);

    let r = srv.save_content(&alice, &id, None, b"x");
    assert_eq!((r.status, r.code()), (428, "PRECONDITION_REQUIRED"));

    // 标签页 A 保存成功后，标签页 B 仍拿旧版本：412，内容不被覆盖。
    assert_eq!(
        srv.save_content(&alice, &id, Some(&v0), b"tab A").status,
        200
    );
    let r = srv.save_content(&alice, &id, Some(&v0), b"tab B");
    assert_eq!((r.status, r.code()), (412, "PRECONDITION_FAILED"));
    assert_eq!(srv.get(&alice, &format!("/files/{id}/raw")).raw, b"tab A");
}

#[test]
fn save_content_is_owner_only_and_rejects_folders_trash_and_non_text() {
    let (srv, alice, bob) = two();
    let id = srv.upload(&alice, None, "a.md", b"mine");
    let v = srv.updated_at(&alice, &id);

    // 别人拿到 id 也只是 404，且内容不变。
    let r = srv.save_content(&bob, &id, Some(&v), b"hacked");
    assert_eq!((r.status, r.code()), (404, "NOT_FOUND"));
    let ghost = srv.save_content(&bob, "no-such-id", Some(&v), b"x");
    assert_eq!(ghost.body, r.body);
    assert_eq!(srv.get(&alice, &format!("/files/{id}/raw")).raw, b"mine");
    // 匿名 401。
    let anon = srv.send("PUT", &format!("/files/{id}/content"), &[], b"x");
    assert_eq!(anon.status, 401);

    // 资料夹、非文本、非 UTF-8。
    let folder = srv.folder(&alice, None, "Docs");
    let fv = srv.updated_at(&alice, &folder);
    assert_eq!(
        srv.save_content(&alice, &folder, Some(&fv), b"x").status,
        400
    );
    let img = srv.upload(&alice, None, "p.png", &png_bytes());
    let iv = srv.updated_at(&alice, &img);
    assert_eq!(srv.save_content(&alice, &img, Some(&iv), b"x").status, 400);
    assert_eq!(
        srv.save_content(&alice, &id, Some(&v), &[0xff, 0xfe, 0x00])
            .status,
        400
    );

    // 回收站里的文件不能保存，还原后又可以。
    srv.delete_file(&alice, &id);
    let r = srv.save_content(&alice, &id, Some(&v), b"late");
    assert_eq!((r.status, r.code()), (404, "NOT_FOUND"));
    let tid = srv.trash_id(&alice, &id);
    let r = srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(r.status, 200, "{}", r.body);
    let v = srv.updated_at(&alice, &id);
    assert_eq!(srv.save_content(&alice, &id, Some(&v), b"back").status, 200);
}

#[test]
fn save_content_enforces_the_5_mib_cap_and_failures_change_nothing() {
    let (srv, alice, _bob) = two();
    let id = srv.upload(&alice, None, "big.md", b"small");
    let v = srv.updated_at(&alice, &id);

    let at_cap = vec![b'a'; 5 * 1024 * 1024];
    let r = srv.save_content(&alice, &id, Some(&v), &at_cap);
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["size_bytes"], 5 * 1024 * 1024);

    let v = srv.updated_at(&alice, &id);
    let over = vec![b'a'; 5 * 1024 * 1024 + 1];
    let r = srv.save_content(&alice, &id, Some(&v), &over);
    assert_eq!((r.status, r.code()), (413, "PAYLOAD_TOO_LARGE"));
    // 失败后版本与内容都没动。
    assert_eq!(srv.updated_at(&alice, &id), v);
    assert_eq!(
        srv.get(&alice, &format!("/files/{id}/raw")).raw.len(),
        5 * 1024 * 1024
    );
}

#[test]
fn photos_bbox_filters_own_gps_photos_across_the_antimeridian_and_pages() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    let up = |who: &Acct, name: &str, date: &str, gps: Option<(f64, f64)>| {
        srv.upload(who, None, name, &exif_jpeg("Canon", "R5", date, gps));
    };
    up(
        &alice,
        "paris1.jpg",
        "2020:01:01 10:00:00",
        Some((48.85, 2.35)),
    );
    up(
        &alice,
        "paris2.jpg",
        "2020:01:02 10:00:00",
        Some((48.86, 2.34)),
    );
    up(
        &alice,
        "paris3.jpg",
        "2020:01:03 10:00:00",
        Some((48.84, 2.36)),
    );
    up(
        &alice,
        "nyc.jpg",
        "2020:01:04 10:00:00",
        Some((40.71, -74.0)),
    );
    up(
        &alice,
        "fiji.jpg",
        "2020:01:05 10:00:00",
        Some((-17.7, 178.0)),
    );
    up(
        &alice,
        "samoa.jpg",
        "2020:01:06 10:00:00",
        Some((-13.8, -172.0)),
    );
    up(&alice, "nogps.jpg", "2020:01:07 10:00:00", None);
    up(
        &bob,
        "bob-paris.jpg",
        "2020:01:08 10:00:00",
        Some((48.85, 2.35)),
    );
    eventually("GPS 读完", || {
        srv.get(&alice, "/photos")
            .items()
            .iter()
            .filter(|i| !i["gps"].is_null())
            .count()
            == 6
            && !srv.get(&bob, "/photos").items()[0]["gps"].is_null()
    });

    let q = |s: &str| all_photo_names(&srv, &alice, &format!("&bbox={s}"), 100);
    assert_eq!(
        q("2,48,3,49"),
        ["paris3.jpg", "paris2.jpg", "paris1.jpg"],
        "框内、最新在前，别人的与无 GPS 的不出现"
    );
    assert_eq!(q("-75,40,-73,41"), ["nyc.jpg"]);
    assert!(q("10,10,20,20").is_empty(), "框外");
    assert_eq!(
        q("170,-20,-170,-10"),
        ["samoa.jpg", "fiji.jpg"],
        "west > east 跨 180° 经线"
    );
    assert_eq!(q("-180,-90,180,90").len(), 6, "全球框不含无 GPS 的照片");
    assert_eq!(
        all_photo_names(&srv, &alice, "&bbox=2,48,3,49", 1),
        ["paris3.jpg", "paris2.jpg", "paris1.jpg"],
        "每页 1 条翻完与一次取完一致"
    );
    assert_eq!(
        all_photo_names(&srv, &bob, "&bbox=2,48,3,49", 100),
        ["bob-paris.jpg"]
    );
    let n = srv.get(&alice, "/photos/count?bbox=2,48,3,49");
    assert_eq!(n.data()["total"], 3);
    for bad in ["1,2,3", "a,b,c,d", "0,10,1,5", "0,0,200,1", "0,-95,1,0"] {
        assert_eq!(
            srv.get(&alice, &format!("/photos?bbox={bad}")).status,
            400,
            "{bad}"
        );
    }
}

/// Google 登录（Firebase）的公钥取不到时，只有登录按钮受影响：
/// 密码登录、上传、分享、公开下载照常工作。服务指向一个无人监听的本机端口，
/// 不会访问真实的 Google。
#[test]
fn google_sign_in_down_leaves_password_login_uploads_and_shares_working() {
    let dead = TcpListener::bind("127.0.0.1:0").unwrap();
    let keys_url = format!("http://{}/keys", dead.local_addr().unwrap());
    drop(dead); // 端口不再监听：连接立即被拒绝。
    let srv = Server::start_with(&[
        ("FIREBASE_PROJECT_ID", "demo-proj"),
        ("FIREBASE_API_KEY", "api-key"),
        ("FIREBASE_AUTH_DOMAIN", "demo-proj.firebaseapp.com"),
        ("FIREBASE_APP_ID", "1:123:web:abc"),
        ("FIREBASE_KEYS_URL", &keys_url),
    ]);

    // 能力报告：已配置但不可用；公开配置仍可取；登录入口 503。
    let r = srv.call(None, "GET", "/auth/providers", None);
    assert_eq!(r.status, 200);
    assert_eq!(r.data()["status"], "unavailable");
    assert_eq!(r.data()["providers"], json!([]));
    let r = srv.call(None, "GET", "/auth/firebase/config", None);
    assert_eq!(
        (r.status, r.data()["project_id"].as_str()),
        (200, Some("demo-proj"))
    );
    let r = srv.call(
        None,
        "POST",
        "/auth/firebase/login",
        Some(&json!({"id_token": "a.b.c"})),
    );
    assert_eq!((r.status, r.code()), (503, "SIGNIN_UNAVAILABLE"));

    // 其余功能不受影响：注册、密码登录、上传、分享、公开下载。
    srv.signup("alice");
    let alice = relogin(&srv, "alice");
    let id = srv.upload(&alice, None, "hello.txt", b"hello");
    let share = srv.share(&alice, &id, json!({}));
    let token = share["token"].as_str().unwrap();
    let r = srv.call(
        None,
        "GET",
        &format!("/public/shares/{token}/download"),
        None,
    );
    assert_eq!((r.status, r.raw.ends_with(b"hello")), (200, true));
}

/// 未配置 Firebase：能力为 off，公开配置与登录都是 404。
#[test]
fn google_sign_in_is_off_when_firebase_is_not_configured() {
    let srv = Server::start();
    let r = srv.call(None, "GET", "/auth/providers", None);
    assert_eq!(r.data()["status"], "off");
    assert_eq!(
        srv.call(None, "GET", "/auth/firebase/config", None).status,
        404
    );
    let r = srv.call(
        None,
        "POST",
        "/auth/firebase/login",
        Some(&json!({"id_token": "x"})),
    );
    assert_eq!(r.status, 404);
}

#[test]
fn places_group_by_country_and_city_and_map_points_are_owner_only() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");
    let jpg = |date: &str, gps: Option<(f64, f64)>| exif_jpeg("Canon", "R5", date, gps);
    srv.upload(
        &alice,
        None,
        "paris1.jpg",
        &jpg("2019:07:01 12:00:00", Some((48.853, 2.349))),
    );
    let paris2 = srv.upload(
        &alice,
        None,
        "paris2.jpg",
        &jpg("2021:05:01 12:00:00", Some((48.853, 2.349))),
    );
    srv.upload(
        &alice,
        None,
        "lyon.jpg",
        &jpg("2020:01:01 12:00:00", Some((45.749, 4.848))),
    );
    srv.upload(
        &alice,
        None,
        "tokyo.jpg",
        &jpg("2022:01:01 12:00:00", Some((35.69, 139.69))),
    );
    srv.upload(
        &alice,
        None,
        "beijing.jpg",
        &jpg("2023:01:01 12:00:00", Some((39.9087, 116.3975))),
    );
    srv.upload(
        &alice,
        None,
        "sea.jpg",
        &jpg("2018:01:01 12:00:00", Some((0.0, -30.0))),
    );
    srv.upload(&alice, None, "nogps.jpg", &jpg("2017:01:01 12:00:00", None));
    srv.upload(
        &bob,
        None,
        "bob-rome.jpg",
        &jpg("2024:01:01 12:00:00", Some((41.9, 12.5))),
    );

    eventually("地点读完", || {
        srv.get(&alice, "/photos/places").data()["pending"] == 0
            && srv.get(&bob, "/photos/places").data()["pending"] == 0
    });

    // 国家按照片数，同数按代码；城市按照片数。
    let r = srv.get(&alice, "/photos/places");
    assert_eq!(r.status, 200, "{}", r.body);
    let countries = r.data()["countries"].as_array().unwrap();
    let codes: Vec<&str> = countries
        .iter()
        .map(|c| c["country"].as_str().unwrap())
        .collect();
    assert_eq!(codes, ["FR", "CN", "JP"]);
    assert_eq!(countries[0]["count"], 3);
    let cities: Vec<&str> = countries[0]["cities"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["place"].as_str().unwrap())
        .collect();
    assert_eq!(cities, ["Paris, FR", "Lyon, FR"]);
    assert_eq!(countries[0]["cities"][0]["name"], "Paris");
    assert_eq!(countries[0]["cities"][0]["count"], 2);
    // 封面与 newest_taken_at 是组内最新一张。
    assert_eq!(countries[0]["cover_file_id"], paris2);
    assert_eq!(countries[0]["newest_taken_at"], "2021-05-01T12:00:00Z");
    // 无 GPS 的与海上（有 GPS 但附近没有城市）都在「无地点」组。
    assert_eq!(r.data()["no_location"]["count"], 2);
    assert_eq!(srv.get(&alice, "/photos/places?country=XX1").status, 400);
    assert_eq!(srv.get(&alice, "/photos/places?country=fr").status, 400);

    // 组内照片：最新在前；与分组的数量一致。
    assert_eq!(
        photo_names(&srv.get(&alice, "/photos?country=FR")),
        ["paris2.jpg", "lyon.jpg", "paris1.jpg"]
    );
    assert_eq!(
        photo_names(&srv.get(&alice, "/photos?country=CN")),
        ["beijing.jpg"]
    );
    assert_eq!(
        photo_names(&srv.get(&alice, "/photos?no_place=true")),
        ["sea.jpg", "nogps.jpg"]
    );
    assert_eq!(
        srv.get(&alice, "/photos/count?country=FR").data()["total"],
        3
    );

    // 地图：只有带 GPS 的（含海上那张），最新在前；大陆的点带 GCJ-02，其余为 null。
    let m = srv.get(&alice, "/photos/map");
    assert_eq!(m.status, 200, "{}", m.body);
    let pts = m.data()["points"].as_array().unwrap();
    assert_eq!(pts.len(), 6);
    assert_eq!(m.data()["truncated"], false);
    assert_eq!(pts[0]["taken_at"], "2023-01-01T12:00:00Z");
    let beijing = &pts[0]["gps"];
    assert!((beijing["latitude"].as_f64().unwrap() - 39.9087).abs() < 0.001);
    let dlat = beijing["gcj02_latitude"].as_f64().unwrap() - 39.9087;
    let dlon = beijing["gcj02_longitude"].as_f64().unwrap() - 116.3975;
    assert!((0.0008..0.0020).contains(&dlat), "{dlat}");
    assert!((0.0050..0.0070).contains(&dlon), "{dlon}");
    let paris = pts.iter().find(|p| p["id"] == paris2).unwrap();
    assert!(paris["gps"]["gcj02_latitude"].is_null() && paris["gps"]["gcj02_longitude"].is_null());
    // 筛选与 /photos 一致。
    assert_eq!(
        srv.get(&alice, "/photos/map?country=FR").data()["points"]
            .as_array()
            .unwrap()
            .len(),
        3
    );

    // 隔离：鲍勃只看得到自己的；爱丽丝的坐标不会出现在鲍勃的响应里。
    let b = srv.get(&bob, "/photos/map");
    assert_eq!(b.data()["points"].as_array().unwrap().len(), 1);
    assert!(!b.body.to_string().contains("2.349") && !b.body.to_string().contains(&paris2));
    let bp = srv.get(&bob, "/photos/places");
    assert_eq!(bp.data()["countries"].as_array().unwrap().len(), 1);
    assert_eq!(bp.data()["countries"][0]["country"], "IT");
    assert!(bp.data()["no_location"].is_null());
    assert_eq!(srv.call(None, "GET", "/photos/map", None).status, 401);
    assert_eq!(srv.call(None, "GET", "/photos/places", None).status, 401);

    // 进回收站的照片从分组与地图里消失。
    srv.delete_file(&alice, &paris2);
    let after = srv.get(&alice, "/photos/places");
    assert_eq!(after.data()["countries"][0]["count"], 2);
    assert_eq!(
        srv.get(&alice, "/photos/map").data()["points"]
            .as_array()
            .unwrap()
            .len(),
        5
    );
}

#[test]
fn place_names_are_localized_by_accept_language_with_english_fallback() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let jpg = |date: &str, gps: (f64, f64)| exif_jpeg("Canon", "R5", date, Some(gps));
    srv.upload(
        &alice,
        None,
        "tokyo.jpg",
        &jpg("2022:01:01 12:00:00", (35.69, 139.69)),
    );
    srv.upload(
        &alice,
        None,
        "nyc.jpg",
        &jpg("2021:01:01 12:00:00", (40.714, -74.006)),
    );
    // 数据里没有中文名的城市：退回英文名。
    srv.upload(
        &alice,
        None,
        "paris-us.jpg",
        &jpg("2020:01:01 12:00:00", (33.661, -95.556)),
    );
    eventually("地点读完", || {
        srv.get(&alice, "/photos/places").data()["pending"] == 0
    });

    let city_names = |lang: Option<&str>| -> Vec<(String, String)> {
        let h: Vec<(&str, &str)> = lang.map(|l| ("Accept-Language", l)).into_iter().collect();
        let r = srv.call_h(Some(&alice), "GET", "/photos/places", None, &h);
        assert_eq!(r.status, 200, "{}", r.body);
        let mut v = Vec::new();
        for country in r.data()["countries"].as_array().unwrap() {
            for c in country["cities"].as_array().unwrap() {
                v.push((
                    c["place"].as_str().unwrap().to_string(),
                    c["name"].as_str().unwrap().to_string(),
                ));
            }
        }
        v.sort();
        v
    };
    let pair = |a: &str, b: &str| (a.to_string(), b.to_string());
    // `place` 是不变的筛选键；`name` 随语言变。
    assert_eq!(
        city_names(None),
        [
            pair("New York City, US", "New York City"),
            pair("Paris, US", "Paris"),
            pair("Tokyo, JP", "Tokyo")
        ]
    );
    assert_eq!(city_names(Some("en-US,en;q=0.9")), city_names(None));
    assert_eq!(
        city_names(Some("zh-CN,zh;q=0.9,en;q=0.8")),
        [
            pair("New York City, US", "纽约市"),
            pair("Paris, US", "Paris"),
            pair("Tokyo, JP", "东京")
        ]
    );
    assert_eq!(
        city_names(Some("zh-Hant-TW")),
        [
            pair("New York City, US", "紐約市"),
            pair("Paris, US", "Paris"),
            pair("Tokyo, JP", "東京")
        ]
    );

    // 照片条目里的 `place_name` 同样本地化，`place` 保持英文键。
    let r = srv.call_h(
        Some(&alice),
        "GET",
        "/photos",
        None,
        &[("Accept-Language", "zh-TW")],
    );
    let items = r.data()["items"].as_array().unwrap().clone();
    let tokyo = items.iter().find(|i| i["name"] == "tokyo.jpg").unwrap();
    assert_eq!(tokyo["place"], "Tokyo, JP");
    assert_eq!(tokyo["place_name"], "東京");
    let r = srv.get(&alice, "/photos");
    let tokyo = r.data()["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["name"] == "tokyo.jpg")
        .unwrap()
        .clone();
    assert_eq!(tokyo["place_name"], "Tokyo");
}

#[test]
fn maps_provider_choice_is_per_account_and_config_reports_the_effective_provider() {
    let srv = Server::start_with(&[
        ("MAPS_GOOGLE_API_KEY", "g-key"),
        ("MAPS_AMAP_KEY", "a-key"),
        ("MAPS_AMAP_SECURITY_CODE", "SECRET-CODE"),
    ]);
    let alice = srv.signup("alice");
    let bob = srv.signup("bob");

    let cfg_for = |who: &Acct, lang: &str| {
        let r = srv.call_h(
            Some(who),
            "GET",
            "/maps/config",
            None,
            &[("Accept-Language", lang)],
        );
        assert_eq!(r.status, 200, "{}", r.body);
        (
            r.data()["choice"].as_str().unwrap().to_string(),
            r.data()["effective_provider"].as_str().unwrap().to_string(),
        )
    };
    let pair = |a: &str, b: &str| (a.to_string(), b.to_string());

    // 没选过：谷歌，简体中文界面是高德，繁體仍是谷歌。
    assert_eq!(
        srv.get(&alice, "/me/photos-settings").data()["maps_provider"],
        "unset"
    );
    assert_eq!(cfg_for(&alice, "en"), pair("unset", "google"));
    assert_eq!(cfg_for(&alice, "zh-CN"), pair("unset", "amap"));
    assert_eq!(cfg_for(&alice, "zh-TW"), pair("unset", "google"));
    // 没有 Accept-Language 头：英文。
    let r = srv.get(&alice, "/maps/config");
    assert_eq!(r.data()["effective_provider"], "google");

    // 选了就按选的，不看语言；选择存在账户上（换设备 / 换语言都一样）。
    let patch = |who: &Acct, v: &str| {
        srv.call(
            Some(who),
            "PATCH",
            "/me/photos-settings",
            Some(&json!({"maps_provider": v})),
        )
    };
    let r = patch(&alice, "google");
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["maps_provider"], "google");
    assert_eq!(cfg_for(&alice, "zh-CN"), pair("google", "google"));
    patch(&alice, "amap");
    assert_eq!(cfg_for(&alice, "en"), pair("amap", "amap"));
    assert_eq!(
        srv.get(&alice, "/me/photos-settings").data()["maps_provider"],
        "amap"
    );

    // 隔离：鲍勃不受影响；也不能替别人改（接口只作用于调用者本人）。
    assert_eq!(cfg_for(&bob, "en"), pair("unset", "google"));
    assert_eq!(
        srv.get(&bob, "/me/photos-settings").data()["maps_provider"],
        "unset"
    );

    // 改别的设置不动地图选择；unset 清除选择回到默认。
    let r = srv.call(
        Some(&alice),
        "PATCH",
        "/me/photos-settings",
        Some(&json!({"organize_by_month": true})),
    );
    assert_eq!(r.data()["maps_provider"], "amap");
    assert_eq!(patch(&alice, "unset").data()["maps_provider"], "unset");
    assert_eq!(cfg_for(&alice, "zh-Hans"), pair("unset", "amap"));

    // 非法值被拒绝，且不改变已存的选择。
    patch(&alice, "google");
    assert!(patch(&alice, "apple").status >= 400);
    assert_eq!(cfg_for(&alice, "en"), pair("google", "google"));
}

#[test]
fn maps_config_lists_only_configured_providers_and_never_the_security_code() {
    let make = |env: &[(&str, &str)]| {
        let srv = Server::start_with(env);
        let who = srv.signup("alice");
        (srv, who)
    };
    let providers = |srv: &Server, who: &Acct| {
        let r = srv.get(who, "/maps/config");
        assert_eq!(r.status, 200, "{}", r.body);
        assert!(!r.body.to_string().contains("SECRET-CODE"), "{}", r.body);
        r.data()["providers"].as_array().unwrap().clone()
    };

    // 没有文件：正常启动，没有服务商，代理 404。
    let (srv, who) = make(&[]);
    assert!(providers(&srv, &who).is_empty());
    assert!(srv.get(&who, "/maps/config").data()["effective_provider"].is_null());
    assert_eq!(
        srv.get(&who, "/maps/amap/service/v3/geocode/regeo").status,
        404
    );
    assert_eq!(srv.call(None, "GET", "/maps/config", None).status, 401);

    // 环境变量里（`.env`）配置：两家都配置好。
    let (srv, who) = make(&[
        ("MAPS_GOOGLE_API_KEY", "g-key"),
        ("MAPS_GOOGLE_MAP_ID", "g-map"),
        ("MAPS_AMAP_KEY", "a-key"),
        ("MAPS_AMAP_SECURITY_CODE", "SECRET-CODE"),
    ]);
    let p = providers(&srv, &who);
    assert_eq!(p.len(), 2);
    assert_eq!(p[0]["id"], "google");
    assert_eq!(p[0]["api_key"], "g-key");
    assert_eq!(p[0]["map_id"], "g-map");
    assert_eq!(p[1]["id"], "amap");
    assert_eq!(p[1]["api_key"], "a-key");
    assert_eq!(p[1]["service_path"], "/api/v1/maps/amap/service");
    // 代理：未登录 401；路径不安全 400（在发出任何上游请求之前）。
    assert_eq!(
        srv.call(None, "GET", "/maps/amap/service/v3/x", None)
            .status,
        401
    );
    assert_eq!(srv.get(&who, "/maps/amap/service/v3/a%20b").status, 400);

    // 没有安全密钥的高德 Key 不算配置好；只剩谷歌。
    let (srv, who) = make(&[("MAPS_GOOGLE_API_KEY", "g-key"), ("MAPS_AMAP_KEY", "a-key")]);
    let p = providers(&srv, &who);
    assert_eq!(p.len(), 1);
    assert_eq!(p[0]["id"], "google");
    assert!(p[0]["map_id"].is_null());
    // 只配置一家：即使语言是简体中文或账户选了另一家，生效的也是这一家。
    srv.call(
        Some(&who),
        "PATCH",
        "/me/photos-settings",
        Some(&json!({"maps_provider": "amap"})),
    );
    let r = srv.call_h(
        Some(&who),
        "GET",
        "/maps/config",
        None,
        &[("Accept-Language", "zh-CN")],
    );
    assert_eq!(r.data()["choice"], "amap");
    assert_eq!(r.data()["effective_provider"], "google");

    // 空值等同没配置。
    let (srv, who) = make(&[("MAPS_GOOGLE_API_KEY", "  "), ("MAPS_AMAP_KEY", "")]);
    assert!(providers(&srv, &who).is_empty());
}

/// 高德安全密钥只在服务端：不在任何响应、不在任何日志行（含请求路径与代理失败的日志）。
#[test]
fn amap_security_code_never_reaches_a_response_or_a_log() {
    let srv = Server::start_with(&[
        ("MAPS_AMAP_KEY", "a-key"),
        ("MAPS_AMAP_SECURITY_CODE", "SECRET-CODE"),
    ]);
    let who = srv.signup("alice");
    let cfg = srv.get(&who, "/maps/config");
    assert!(!cfg.body.to_string().contains("SECRET-CODE"));
    // 代理请求（上游可能不可达，状态不重要）：响应与日志都不得带出密钥。
    let r = srv.get(
        &who,
        "/maps/amap/service/v3/geocode/regeo?jscode=SECRET-CODE&key=a-key",
    );
    assert!(!r.body.to_string().contains("SECRET-CODE"), "{}", r.body);
    assert!(!srv.log_text().contains("SECRET-CODE"));
}

/// `GET /admin/users` 的占用数字（R-112）：每个账户的文件 / 回收站字节数与文件个数各算各的、
/// 绝不串账户；删除账户后文件整体进回收站并给出保留期限；整盘总量 / 可用量一并返回。
#[test]
fn admin_users_list_reports_per_account_bytes_and_never_mixes_accounts() {
    let (srv, alice, bob) = two();
    srv.upload(&alice, None, "a1.bin", &[1u8; 1000]);
    srv.upload(&alice, None, "a2.bin", &[2u8; 2000]);
    let gone = srv.upload(&alice, None, "a3.bin", &[3u8; 400]);
    srv.delete_file(&alice, &gone);
    srv.upload(&bob, None, "b1.bin", &[4u8; 7000]);

    let list = |srv: &Server| {
        srv.call_h(
            None,
            "GET",
            "/admin/users",
            None,
            &[("X-Admin-Password", ADMIN_PW)],
        )
    };
    let find = |r: &Resp, id: &str| r.items().iter().find(|u| u["id"] == id).unwrap().clone();

    let r = list(&srv);
    assert_eq!(r.status, 200, "{}", r.body);
    let (a, b) = (find(&r, &alice.id), find(&r, &bob.id));
    assert_eq!(
        (
            a["bytes_files"].as_i64(),
            a["bytes_trash"].as_i64(),
            a["file_count"].as_i64()
        ),
        (Some(3000), Some(400), Some(2))
    );
    assert_eq!(
        (
            b["bytes_files"].as_i64(),
            b["bytes_trash"].as_i64(),
            b["file_count"].as_i64()
        ),
        (Some(7000), Some(0), Some(1))
    );
    assert_eq!(
        (
            a["trash_file_count"].as_i64(),
            b["trash_file_count"].as_i64()
        ),
        (Some(1), Some(0))
    );
    assert!(a["trash_expires_at"].is_null(), "未删除的账户没有保留期限");
    let total = r.body["data"]["drive_total_bytes"].as_i64().unwrap();
    let free = r.body["data"]["drive_free_bytes"].as_i64().unwrap();
    assert!(total > 0 && free > 0 && free <= total, "{total} {free}");
    // 与「存储」页同源。
    let usage = srv.get(&alice, "/usage");
    assert_eq!(usage.data()["volume_total_bytes"].as_i64().unwrap(), total);

    // 删除 Bob：他的文件全部进回收站；Alice 的数字不变。
    let d = srv.admin("/admin/users/delete", &json!({"identifier": bob.email}));
    assert_eq!(d.status, 200, "{}", d.body);
    let r = list(&srv);
    let (a2, b2) = (find(&r, &alice.id), find(&r, &bob.id));
    assert_eq!(
        (
            b2["bytes_files"].as_i64(),
            b2["bytes_trash"].as_i64(),
            b2["file_count"].as_i64()
        ),
        (Some(0), Some(7000), Some(0))
    );
    assert_eq!(
        (
            b2["trash_file_count"].as_i64(),
            a2["trash_file_count"].as_i64()
        ),
        (Some(1), Some(1))
    );
    let deleted_at =
        chrono::DateTime::parse_from_rfc3339(b2["deleted_at"].as_str().unwrap()).unwrap();
    let expires =
        chrono::DateTime::parse_from_rfc3339(b2["trash_expires_at"].as_str().unwrap()).unwrap();
    assert_eq!((expires - deleted_at).num_days(), 7);
    assert_eq!(
        (
            a2["bytes_files"].as_i64(),
            a2["bytes_trash"].as_i64(),
            a2["file_count"].as_i64()
        ),
        (Some(3000), Some(400), Some(2))
    );

    // 清空 Bob 的回收站：他的占用归零，期限消失；Alice 仍不变。
    srv.admin("/admin/trash/purge", &json!({"identifier": bob.email}));
    let r = list(&srv);
    let (a3, b3) = (find(&r, &alice.id), find(&r, &bob.id));
    assert_eq!(b3["bytes_trash"].as_i64(), Some(0));
    assert_eq!(b3["trash_file_count"].as_i64(), Some(0));
    assert_eq!(a3["trash_file_count"].as_i64(), Some(1));
    assert!(b3["trash_expires_at"].is_null());
    assert_eq!(a3["bytes_trash"].as_i64(), Some(400));
}

/// 登录并返回响应（账户已存在）。
fn login_with(srv: &Server, email: &str, extra: &[(&str, &str)]) -> Resp {
    srv.call_h(
        None,
        "POST",
        "/auth/login",
        Some(&json!({"identifier": email, "password": PASSWORD})),
        extra,
    )
}

/// 所有 Set-Cookie 是否都带 `Secure`（None 表示没有 Cookie）。
fn all_secure(r: &Resp) -> bool {
    let c = r.set_cookies();
    assert!(!c.is_empty(), "没有 Set-Cookie：{}", r.body);
    c.iter().all(|l| l.contains("; Secure"))
}

fn none_secure(r: &Resp) -> bool {
    let c = r.set_cookies();
    assert!(!c.is_empty(), "没有 Set-Cookie：{}", r.body);
    c.iter().all(|l| !l.contains("Secure"))
}

#[test]
fn cookie_secure_follows_the_request_not_the_public_url() {
    // PUBLIC_BASE_URL 是 https 也不决定 Cookie 标志：局域网明文访问必须能登录。
    let srv = Server::start_with(&[("PUBLIC_BASE_URL", "https://home.example.org")]);
    let a = srv.signup("carol");

    // 局域网明文：不带 Secure（登录 Cookie 与设备 Cookie 都是）。
    let plain = login_with(&srv, &a.email, &[]);
    assert_eq!(plain.status, 200, "{}", plain.body);
    assert!(plain.set_cookies().len() >= 2, "{:?}", plain.set_cookies());
    assert!(none_secure(&plain), "{:?}", plain.set_cookies());

    // 受信代理声明 https：全部带 Secure。
    let proxied = login_with(&srv, &a.email, &[("X-Forwarded-Proto", "https")]);
    assert_eq!(proxied.status, 200, "{}", proxied.body);
    assert!(all_secure(&proxied), "{:?}", proxied.set_cookies());

    // 代理声明 http：不带。
    let http = login_with(&srv, &a.email, &[("X-Forwarded-Proto", "http")]);
    assert!(none_secure(&http), "{:?}", http.set_cookies());

    // 登出的清除 Cookie 与登录时保持一致。
    let out_plain = srv.call(Some(&a), "POST", "/auth/logout", None);
    assert_eq!(out_plain.status, 200);
    assert!(none_secure(&out_plain), "{:?}", out_plain.set_cookies());
    let b = srv.signup("dave");
    let out_https = srv.call_h(
        Some(&b),
        "POST",
        "/auth/logout",
        None,
        &[("X-Forwarded-Proto", "https")],
    );
    assert_eq!(out_https.status, 200);
    assert!(all_secure(&out_https), "{:?}", out_https.set_cookies());
}

#[test]
fn forged_forwarded_proto_is_ignored_when_proxy_trust_is_off() {
    let srv = Server::start_with(&[
        ("TRUST_PROXY_HEADERS", "false"),
        ("PUBLIC_BASE_URL", "https://home.example.org"),
    ]);
    let a = srv.signup("erin");
    let r = login_with(&srv, &a.email, &[("X-Forwarded-Proto", "https")]);
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(none_secure(&r), "{:?}", r.set_cookies());
}

#[test]
fn system_address_is_for_signed_in_members_and_shows_only_lan_addresses() {
    let srv = Server::start_with(&[("PUBLIC_BASE_URL", "https://home.example.org")]);
    let a = srv.signup("frank");
    let r = srv.get(&a, "/system/address");
    assert_eq!(r.status, 200, "{}", r.body);
    let d = r.data();
    assert_eq!(d["port"].as_u64(), Some(u64::from(srv.port)));
    let host = d["hostname"].as_str().unwrap();
    assert!(!host.is_empty() && !host.contains('.'), "{host}");
    assert_eq!(d["mdns_name"], format!("{host}.local"));
    for ip in d["lan_ips"].as_array().unwrap() {
        let ip: std::net::Ipv4Addr = ip.as_str().unwrap().parse().unwrap();
        assert!(ip.is_private(), "{ip}");
    }
    // 绝不出现公网域名。
    assert!(!r.body.to_string().contains("example.org"));
    // 未登录与垃圾令牌被拒。
    assert_eq!(srv.call(None, "GET", "/system/address", None).status, 401);
    let bad = Acct {
        id: String::new(),
        token: "garbage".into(),
        email: String::new(),
    };
    assert_eq!(srv.get(&bad, "/system/address").status, 401);
}

#[test]
fn system_address_refuses_pending_members() {
    let srv = Server::start();
    // 第一个账户直接启用；之后切到需批准，第二个进入待批准。
    let _first = srv.signup("gina");
    srv.set_registration("approval");
    let r = srv.call(
        None,
        "POST",
        "/auth/register",
        Some(&json!({"username": "hank", "password": PASSWORD, "email": "hank@home.test"})),
    );
    assert_eq!(r.status, 202, "{}", r.body);
    assert!(r.data().get("token").is_none());
    let login = login_with(&srv, "hank@home.test", &[]);
    assert_ne!(login.status, 200);
    assert!(login.data().get("token").is_none());
    assert_eq!(srv.call(None, "GET", "/system/address", None).status, 401);
}

// =====================================================================
// 共享资料夹：浏览、预览、全部下载（R-123）
// =====================================================================

/// 分享者的目录：`Home/旅行/{Day1/a.txt, b.txt, clip.mp4, clip.en.srt, old.txt（回收站）}`，
/// 旁边是 `Home/sibling.txt`、根目录的 `secret.srt` 与另一账户的文件；`旅行` 既有公开链接，也定向分享给 bob。
struct Shared {
    srv: Server,
    alice: Acct,
    bob: Acct,
    home: String,
    trip: String,
    day1: String,
    a: String,
    clip: String,
    srt: String,
    /// 分享范围之外的 id：父资料夹、同级文件、别处的文件、别的账户的文件、回收站里的文件、不存在的。
    outside: Vec<String>,
    public: Value,
    direct: Value,
}

const CLIP: &[u8] = b"0123456789";

impl Shared {
    fn new(srv: Server, extra: Value) -> Self {
        let alice = srv.signup("alice");
        let bob = srv.signup("bob");
        let home = srv.folder(&alice, None, "Home");
        let trip = srv.folder(&alice, Some(&home), "旅行");
        let day1 = srv.folder(&alice, Some(&trip), "Day1");
        let a = srv.upload(&alice, Some(&day1), "a.txt", b"alpha");
        srv.upload(&alice, Some(&trip), "b.txt", b"bravo");
        let clip = srv.upload(&alice, Some(&trip), "clip.mp4", CLIP);
        let srt = srv.upload(
            &alice,
            Some(&trip),
            "clip.en.srt",
            b"1\n00:00:01,000 --> 00:00:02,000\nHi\n",
        );
        let old = srv.upload(&alice, Some(&trip), "old.txt", b"trashed");
        srv.delete_file(&alice, &old);
        let r = srv.call(
            Some(&alice),
            "PUT",
            &format!("/folders/{day1}/color"),
            Some(&json!({"color": "red"})),
        );
        assert_eq!(r.status, 200, "{}", r.body);
        let outside = vec![
            home.clone(),
            srv.upload(&alice, Some(&home), "sibling.txt", b"sibling"),
            srv.upload(&alice, None, "secret.srt", b"secret"),
            srv.upload(&bob, None, "bobs.txt", b"bobs"),
            old,
            "no-such-id".to_string(),
        ];
        let public = srv.share(&alice, &trip, extra.clone());
        let mut direct_body = extra;
        direct_body["recipient_ids"] = json!([bob.id]);
        let direct = srv.share(&alice, &trip, direct_body);
        Self {
            srv,
            alice,
            bob,
            home,
            trip,
            day1,
            a,
            clip,
            srt,
            outside,
            public,
            direct,
        }
    }

    fn token(&self) -> &str {
        self.public["token"].as_str().unwrap()
    }

    fn public_base(&self) -> String {
        format!("/public/shares/{}", self.token())
    }

    fn direct_base(&self) -> String {
        format!("/shares/received/{}", self.direct["id"].as_str().unwrap())
    }

    /// 两类访问者：(身份, 分享的路径前缀)。
    fn audiences(&self) -> [(Option<&Acct>, String); 2] {
        [
            (None, self.public_base()),
            (Some(&self.bob), self.direct_base()),
        ]
    }

    /// 某个访问者对 `id` 可用的全部按文件端点。
    fn file_endpoints(&self, who: Option<&Acct>, id: &str) -> Vec<(&'static str, String)> {
        let mut tails = vec![
            ("GET", "download".to_string()),
            ("HEAD", "download".to_string()),
            ("GET", "media".to_string()),
            ("GET", "poster".to_string()),
            ("GET", "transcode".to_string()),
            ("POST", "transcode".to_string()),
            ("GET", "transcode/stream".to_string()),
            ("GET", "subtitles".to_string()),
            ("GET", format!("subtitles/{}", self.srt)),
        ];
        if who.is_some() {
            tails.push(("GET", "raw".to_string()));
        }
        tails.push(("GET", "thumbnail".to_string()));
        let mut all: Vec<(&'static str, String)> = tails
            .into_iter()
            .map(|(m, t)| (m, format!("/files/{id}/{t}")))
            .collect();
        if who.is_some() {
            all.push(("GET", format!("/files/{id}")));
        }
        all
    }

    fn physical(&self, id: &str) -> PathBuf {
        self.srv
            .disk_files()
            .into_iter()
            .find(|p| p.file_name().is_some_and(|n| n == id))
            .unwrap()
    }
}

fn zip_names(raw: &[u8]) -> Vec<String> {
    let mut names: Vec<String> = read_zip(raw).into_iter().map(|(n, _)| n).collect();
    names.sort();
    names
}

/// 解开 tar.gz（gzip 的 CRC 一起校验），返回按名称排序的 (名称, 内容)。
fn read_tar_gz(raw: &[u8]) -> Vec<(String, Vec<u8>)> {
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(raw));
    let mut out: Vec<(String, Vec<u8>)> = tar
        .entries()
        .unwrap()
        .map(|entry| {
            let mut entry = entry.unwrap();
            let name = entry.path().unwrap().to_string_lossy().into_owned();
            let mut data = Vec::new();
            entry.read_to_end(&mut data).unwrap();
            (name, data)
        })
        .collect();
    out.sort();
    out
}

#[test]
fn shared_folder_downloads_as_zip_or_tar_gz() {
    let s = Shared::new(Server::start(), json!({}));
    let srv = &s.srv;
    let root: [(&str, &[u8]); 4] = [
        ("旅行/Day1/a.txt", b"alpha"),
        ("旅行/b.txt", b"bravo"),
        (
            "旅行/clip.en.srt",
            b"1\n00:00:01,000 --> 00:00:02,000\nHi\n",
        ),
        ("旅行/clip.mp4", CLIP),
    ];
    let root: Vec<(String, Vec<u8>)> = root
        .iter()
        .map(|(n, d)| (n.to_string(), d.to_vec()))
        .collect();
    let sub = vec![("Day1/a.txt".to_string(), b"alpha".to_vec())];

    for (who, base) in s.audiences() {
        let mut targets = vec![
            (
                format!("{base}/files/{}/download", s.trip),
                &root,
                "%E6%97%85%E8%A1%8C",
            ),
            (format!("{base}/files/{}/download", s.day1), &sub, "Day1"),
        ];
        // 公开链接还有指向被分享项目本身的路径。
        if who.is_none() {
            targets.push((format!("{base}/download"), &root, "%E6%97%85%E8%A1%8C"));
        }
        for (path, expected, name) in targets {
            let get =
                |method: &str, query: &str| srv.call(who, method, &format!("{path}{query}"), None);
            let tar = get("GET", "?format=tar.gz");
            assert_eq!(tar.status, 200, "{path}");
            assert_eq!(&read_tar_gz(&tar.raw), expected, "{path}");

            for (query, ext, mime) in [
                ("", "zip", "application/zip"),
                ("?format=zip", "zip", "application/zip"),
                ("?format=tar.gz", "tar.gz", "application/gzip"),
            ] {
                let disposition = format!("attachment; filename*=UTF-8''{name}.{ext}");
                for method in ["GET", "HEAD"] {
                    let r = get(method, query);
                    assert_eq!(r.status, 200, "{method} {path}{query}");
                    assert_eq!(r.header("content-type"), Some(mime), "{method} {query}");
                    assert_eq!(r.header("content-disposition"), Some(&*disposition));
                    if method == "HEAD" {
                        assert_eq!((r.raw.len(), r.header("content-length")), (0, None));
                    } else if ext == "zip" {
                        assert_eq!(read_zip(&r.raw).len(), expected.len(), "{path}{query}");
                    }
                }
            }
            for query in ["?format=rar", "?format=", "?format=TAR.GZ"] {
                let r = get("GET", query);
                assert_eq!((r.status, r.code()), (400, "BAD_REQUEST"), "{path}{query}");
                assert_eq!(get("HEAD", query).status, 400, "{path}{query}");
            }
        }
        // 单个文件：format 不起作用。
        let single = format!("{base}/files/{}/download?format=tar.gz", s.a);
        let r = srv.call(who, "GET", &single, None);
        assert_eq!((r.status, r.raw.as_slice()), (200, b"alpha".as_slice()));
    }
}

#[test]
fn shared_folder_can_be_browsed_previewed_and_downloaded_by_link_and_by_recipient() {
    let (script, _calls) = fake_ffmpeg();
    let s = Shared::new(
        Server::start_with(&[("FFMPEG_PATH", script.to_str().unwrap())]),
        json!({}),
    );
    let srv = &s.srv;

    let info = srv.call(None, "GET", &s.public_base(), None);
    assert_eq!(info.data()["file_id"], s.trip.as_str());
    assert!(info.data().get("parent_id").is_none());

    for (who, base) in s.audiences() {
        let get = |tail: &str| srv.call(who, "GET", &format!("{base}{tail}"), None);

        let root = get("/files");
        assert_eq!(root.status, 200, "{}", root.body);
        assert_eq!(root.names(), ["Day1", "b.txt", "clip.en.srt", "clip.mp4"]);
        assert_eq!(root.data()["path"], json!([{"id": s.trip, "name": "旅行"}]));
        let sizes: i64 = root
            .items()
            .iter()
            .map(|i| i["size_bytes"].as_i64().unwrap())
            .sum();
        assert_eq!(root.data()["file_count"], 4);
        assert_eq!(root.data()["total_bytes"], sizes + 5);
        assert!(root.items().iter().all(|i| i["color"].is_null()));
        assert!(!root.body.to_string().contains(&s.home));

        let sub = get(&format!("/files?parent_id={}", s.day1));
        assert_eq!(sub.names(), ["a.txt"]);
        assert_eq!(
            sub.data()["path"],
            json!([{"id": s.trip, "name": "旅行"}, {"id": s.day1, "name": "Day1"}])
        );
        assert_eq!(
            (&sub.data()["file_count"], &sub.data()["total_bytes"]),
            (&json!(1), &json!(5))
        );
        assert_eq!(get(&format!("/files?parent_id={}", s.a)).status, 400);

        // 里面的文件：下载与 Range、媒体信息、封面、字幕、转码状态。
        let clip = format!("/files/{}", s.clip);
        let dl = get(&format!("{clip}/download"));
        assert_eq!((dl.status, dl.raw.as_slice()), (200, CLIP));
        let tail = if who.is_some() { "raw" } else { "download" };
        let part = srv.call_h(
            who,
            "GET",
            &format!("{base}{clip}/{tail}"),
            None,
            &[("Range", "bytes=2-4")],
        );
        assert_eq!((part.status, part.raw.as_slice()), (206, b"234".as_slice()));
        assert_eq!(get(&format!("{clip}/media")).data()["has_poster"], true);
        assert_eq!(get(&format!("{clip}/poster")).status, 200);
        assert_eq!(
            get(&format!("{clip}/subtitles")).items()[0]["id"],
            s.srt.as_str()
        );
        assert_eq!(get(&format!("{clip}/subtitles/{}", s.srt)).status, 200);
        assert_eq!(get(&format!("{clip}/transcode")).status, 200);
        let start = srv.call(who, "POST", &format!("{base}{clip}/transcode"), None);
        assert_eq!(
            (start.status, start.code()),
            (409, "TRANSCODE_DISABLED"),
            "{base}"
        );
        assert_eq!(
            get(&format!("{clip}/transcode/stream")).code(),
            "TRANSCODE_NOT_READY"
        );

        // 全部下载：资料夹打包成 zip，中文名按 RFC 5987 编码，不含回收站里的文件。
        let whole = get(&format!("/files/{}/download", s.trip));
        assert_eq!(whole.status, 200);
        assert_eq!(whole.header("content-type"), Some("application/zip"));
        assert_eq!(
            whole.header("content-disposition"),
            Some("attachment; filename*=UTF-8''%E6%97%85%E8%A1%8C.zip")
        );
        assert_eq!(
            zip_names(&whole.raw),
            [
                "旅行/Day1/a.txt",
                "旅行/b.txt",
                "旅行/clip.en.srt",
                "旅行/clip.mp4"
            ]
        );
        let contents = read_zip(&whole.raw);
        assert!(
            contents.contains(&("旅行/Day1/a.txt".to_string(), b"alpha".to_vec())),
            "{base}"
        );
        // 不需要 zip64 时不写 zip64 结构（macOS 的解压引擎读不了流式的 zip64 条目）。
        assert!(!whole.raw.windows(4).any(|w| w == b"PK\x06\x06"));
        let nested = get(&format!("/files/{}/download", s.day1));
        assert_eq!(zip_names(&nested.raw), ["Day1/a.txt"]);

        // HEAD：同样的检查与响应头，没有响应体。
        let head = srv.call(
            who,
            "HEAD",
            &format!("{base}/files/{}/download", s.trip),
            None,
        );
        assert_eq!((head.status, head.raw.len()), (200, 0));
        assert_eq!(head.header("content-type"), Some("application/zip"));
        assert_eq!(head.header("content-length"), None);
        assert!(head.header("content-disposition").is_some());
        let head = srv.call(who, "HEAD", &format!("{base}{clip}/download"), None);
        assert_eq!(
            (head.status, head.header("content-length")),
            (200, Some("10"))
        );
    }

    // 元数据：被分享项目本身不带所有者那边的父资料夹 id。
    let meta = srv.get(&s.bob, &format!("{}/files/{}", s.direct_base(), s.trip));
    assert!(meta.data()["parent_id"].is_null(), "{}", meta.body);
    let meta = srv.get(&s.bob, &format!("{}/files/{}", s.direct_base(), s.day1));
    assert_eq!(meta.data()["parent_id"], s.trip.as_str());

    // 公开链接本身的下载也是整个资料夹；下载计访问数，HEAD 不计。
    let count = || {
        srv.get(&s.alice, "/shares")
            .items()
            .iter()
            .find(|i| i["id"] == s.public["id"])
            .unwrap()["access_count"]
            .as_i64()
            .unwrap()
    };
    let before = count();
    let download = format!("{}/download", s.public_base());
    assert_eq!(srv.call(None, "HEAD", &download, None).status, 200);
    assert_eq!(count(), before);
    let whole = srv.call(None, "GET", &download, None);
    assert_eq!(zip_names(&whole.raw).len(), 4);
    assert_eq!(count(), before + 1);

    // 之后加进来的文件自动出现。
    srv.upload(&s.alice, Some(&s.day1), "later.txt", b"later");
    for (who, base) in s.audiences() {
        let root = srv.call(who, "GET", &format!("{base}/files"), None);
        assert_eq!(root.data()["file_count"], 5);
        let whole = srv.call(
            who,
            "GET",
            &format!("{base}/files/{}/download", s.trip),
            None,
        );
        assert!(zip_names(&whole.raw).contains(&"旅行/Day1/later.txt".to_string()));
    }

    // 没有文件的资料夹不能打包。
    let empty = srv.folder(&s.alice, Some(&s.trip), "Empty");
    for (who, base) in s.audiences() {
        for method in ["GET", "HEAD"] {
            let path = format!("{base}/files/{empty}/download");
            assert_eq!(
                srv.call(who, method, &path, None).status,
                400,
                "{method} {path}"
            );
        }
    }
    std::fs::remove_dir_all(script.parent().unwrap()).unwrap();
}

#[test]
fn shared_folder_never_reaches_outside_and_dies_with_the_share() {
    let s = Shared::new(Server::start(), json!({}));
    let srv = &s.srv;
    let other_srt = srv.upload(&s.alice, Some(&s.day1), "other.srt", b"1\n");

    for (who, base) in s.audiences() {
        for id in &s.outside {
            for (method, tail) in s.file_endpoints(who, id) {
                let path = format!("{base}{tail}");
                assert_eq!(
                    srv.call(who, method, &path, None).status,
                    404,
                    "{method} {path}"
                );
            }
            let path = format!("{base}/files?parent_id={id}");
            assert_eq!(srv.call(who, "GET", &path, None).status, 404, "{path}");
        }
        // 字幕只能是这个视频自己的：别处的 srt 拼不进来。
        for sid in s.outside.iter().chain([&other_srt, &s.a]) {
            let path = format!("{base}/files/{}/subtitles/{sid}", s.clip);
            assert_eq!(srv.call(who, "GET", &path, None).status, 404, "{path}");
        }
    }
    // 非收件人什么都拿不到。
    let eve = srv.signup("eve");
    for (method, tail) in s.file_endpoints(Some(&eve), &s.clip) {
        let path = format!("{}{tail}", s.direct_base());
        assert_eq!(
            srv.call(Some(&eve), method, &path, None).status,
            404,
            "{path}"
        );
    }

    // 停止分享：每个端点立即 404。
    for share in [&s.public, &s.direct] {
        let path = format!("/shares/{}", share["id"].as_str().unwrap());
        assert_eq!(srv.call(Some(&s.alice), "DELETE", &path, None).status, 200);
    }
    assert_refused(&s, 404);

    // 过期：公开链接 410，收件人 404。
    let expired = Shared::new(
        Server::start(),
        json!({"expires_at": "2000-01-01T00:00:00Z"}),
    );
    assert_refused(&expired, 410);
}

/// 分享失效后，两类访问者的每个端点都拒绝；`public_status` 是公开链接应回的状态码。
fn assert_refused(s: &Shared, public_status: u16) {
    for (who, base) in s.audiences() {
        let expected = if who.is_some() { 404 } else { public_status };
        let mut all = s.file_endpoints(who, &s.clip);
        all.extend(s.file_endpoints(who, &s.trip));
        all.push(("GET", "/files".to_string()));
        all.push(("GET", format!("/files?parent_id={}", s.day1)));
        if who.is_none() {
            // 指向被分享项目本身的旧路径。
            for tail in [
                "",
                "/download",
                "/media",
                "/poster",
                "/transcode",
                "/transcode/stream",
                "/subtitles",
            ] {
                all.push(("GET", tail.to_string()));
            }
        }
        for (method, tail) in all {
            let path = format!("{base}{tail}");
            assert_eq!(
                s.srv.call(who, method, &path, None).status,
                expected,
                "{method} {path}"
            );
        }
    }
}

#[test]
fn shared_tar_gz_and_small_pictures_stop_at_the_share_boundary() {
    let s = Shared::new(Server::start(), json!({}));
    let srv = &s.srv;
    let eve = srv.signup("eve");
    let pic = srv.upload(&s.alice, Some(&s.day1), "pic.png", &png_bytes());
    let tar = |base: &str, id: &str| format!("{base}/files/{id}/download?format=tar.gz");
    let thumb = format!("{}/files/{pic}/thumbnail?size=64", s.public_base());
    let status = |who: Option<&Acct>, path: &str| srv.call(who, "GET", path, None).status;

    for (who, base) in s.audiences() {
        for id in &s.outside {
            assert_eq!(status(who, &tar(&base, id)), 404, "{base} {id}");
        }
        assert_eq!(status(who, &tar(&base, &s.trip)), 200, "{base}");
    }
    assert_eq!(status(Some(&eve), &tar(&s.direct_base(), &s.trip)), 404);
    assert_eq!(status(None, &thumb), 200);

    // 分享里面的子资料夹进回收站：它的文件不进 tar.gz，小图也拿不到；还原后回来。
    srv.delete_file(&s.alice, &s.day1);
    for (who, base) in s.audiences() {
        let whole = srv.call(who, "GET", &tar(&base, &s.trip), None);
        let names: Vec<String> = read_tar_gz(&whole.raw)
            .into_iter()
            .map(|(n, _)| n)
            .collect();
        assert_eq!(names, ["旅行/b.txt", "旅行/clip.en.srt", "旅行/clip.mp4"]);
        assert_eq!(status(who, &tar(&base, &s.day1)), 404, "{base}");
    }
    assert_eq!(status(None, &thumb), 404);
    let restore = format!("/trash/{}/restore", srv.trash_id(&s.alice, &s.day1));
    assert_eq!(srv.call(Some(&s.alice), "POST", &restore, None).status, 200);
    assert_eq!(status(None, &thumb), 200);

    // 分享资料夹上面的资料夹进回收站：两类访问者都被拒。
    srv.delete_file(&s.alice, &s.home);
    for (who, base) in s.audiences() {
        assert_eq!(status(who, &tar(&base, &s.trip)), 404, "{base}");
    }
    assert_eq!(status(None, &thumb), 404);
    let restore = format!("/trash/{}/restore", srv.trash_id(&s.alice, &s.home));
    assert_eq!(srv.call(Some(&s.alice), "POST", &restore, None).status, 200);
    assert_eq!(status(None, &thumb), 200);

    // 停止分享与过期，带 ?format=tar.gz 也一样拒绝。
    for share in [&s.public, &s.direct] {
        let path = format!("/shares/{}", share["id"].as_str().unwrap());
        assert_eq!(srv.call(Some(&s.alice), "DELETE", &path, None).status, 200);
    }
    for (who, base) in s.audiences() {
        assert_eq!(status(who, &tar(&base, &s.trip)), 404, "{base}");
    }
    let expired = Shared::new(
        Server::start(),
        json!({"expires_at": "2000-01-01T00:00:00Z"}),
    );
    for (who, base) in expired.audiences() {
        let answer = expired
            .srv
            .call(who, "GET", &tar(&base, &expired.trip), None);
        assert_eq!(
            answer.status,
            if who.is_some() { 404 } else { 410 },
            "{base}"
        );
    }
}

#[test]
fn public_folder_link_serves_small_pictures_of_images_inside_only() {
    let s = Shared::new(Server::start(), json!({}));
    let srv = &s.srv;
    let png = png_bytes();
    let root_pic = srv.upload(&s.alice, Some(&s.trip), "pic.png", &png);
    let nested_pic = srv.upload(&s.alice, Some(&s.day1), "nested.png", &png);
    let broken = srv.upload(&s.alice, Some(&s.trip), "broken.png", b"not really a png");
    let gone = srv.upload(&s.alice, Some(&s.trip), "gone.png", &png);
    srv.delete_file(&s.alice, &gone);
    let outside = [
        srv.upload(&s.alice, Some(&s.home), "sibling.png", &png),
        srv.upload(&s.alice, None, "secret.png", &png),
        srv.upload(&s.bob, None, "bobs.png", &png),
        s.home.clone(),
        gone,
    ];
    let thumb = |id: &str, query: &str| {
        let path = format!("{}/files/{id}/thumbnail{query}", s.public_base());
        srv.call(None, "GET", &path, None)
    };
    let count = || {
        srv.get(&s.alice, "/shares")
            .items()
            .iter()
            .find(|i| i["id"] == s.public["id"])
            .unwrap()["access_count"]
            .as_i64()
            .unwrap()
    };
    // 只数日志文件里的行（标准输出是同一批行的另一份）。
    let views = || {
        let mut files = Vec::new();
        walk(&srv.dir.join("logs"), &mut files);
        files
            .iter()
            .map(|f| std::fs::read_to_string(f).unwrap_or_default())
            .map(|text| text.matches("public.share_view").count())
            .sum::<usize>()
    };
    let (count_before, views_before) = (count(), views());

    for id in [&root_pic, &nested_pic] {
        for (query, size) in [
            ("?size=64", 64),
            ("?size=128", 128),
            ("?size=256", 256),
            ("", 256),
        ] {
            let r = thumb(id, query);
            assert_eq!(r.status, 200, "{query}");
            assert_eq!(r.header("content-type"), Some("image/jpeg"));
            assert_eq!(r.header("cache-control"), Some("private, max-age=3600"));
            let picture = image::load_from_memory(&r.raw).unwrap();
            assert_eq!(picture.width().max(picture.height()), size, "{query}");
        }
    }
    for query in ["?size=512", "?size=2048", "?size=100", "?size=abc"] {
        let r = thumb(&root_pic, query);
        assert_eq!((r.status, r.code()), (400, "BAD_REQUEST"), "{query}");
    }
    for id in [&s.a, &s.clip, &s.trip, &broken] {
        assert_eq!(thumb(id, "?size=64").status, 400, "{id}");
    }
    // 本人已缓存过的图也一样拒绝：缓存不能绕过边界。
    for id in &outside[..3] {
        let owner = if id == &outside[2] { &s.bob } else { &s.alice };
        let own = format!("/files/{id}/thumbnail?size=64");
        assert_eq!(srv.get(owner, &own).status, 200);
    }
    for id in &outside {
        assert_eq!(thumb(id, "?size=64").status, 404, "{id}");
    }
    // 没有不带 file_id 的端点。
    let bare = format!("{}/thumbnail", s.public_base());
    assert_eq!(srv.call(None, "GET", &bare, None).status, 404);

    assert_eq!(count(), count_before, "缩略图不计访问次数");
    // 日志是异步写的：等随后一次列目录的审计行落盘，它之前不能多出别的行。
    let list = format!("{}/files", s.public_base());
    assert_eq!(srv.call(None, "GET", &list, None).status, 200);
    let deadline = Instant::now() + Duration::from_secs(5);
    while views() == views_before {
        assert!(Instant::now() < deadline, "审计行没有落盘");
        std::thread::sleep(Duration::from_millis(50));
    }
    assert_eq!(views(), views_before + 1, "缩略图不逐张记审计");
    assert!(!srv.log_text().contains(s.token()), "令牌进了日志");

    // 生成过缓存之后，停止分享与过期照样拒绝。
    let share = format!("/shares/{}", s.public["id"].as_str().unwrap());
    assert_eq!(srv.call(Some(&s.alice), "DELETE", &share, None).status, 200);
    assert_eq!(thumb(&root_pic, "?size=64").status, 404);
    let expired = srv.share(
        &s.alice,
        &s.trip,
        json!({"expires_at": "2000-01-01T00:00:00Z"}),
    );
    let token = expired["token"].as_str().unwrap();
    let path = format!("/public/shares/{token}/files/{root_pic}/thumbnail?size=64");
    assert_eq!(srv.call(None, "GET", &path, None).status, 410);
}

#[test]
fn public_small_pictures_refuse_a_queue_that_is_too_long() {
    let s = Shared::new(Server::start(), json!({}));
    let srv = &s.srv;
    // 大图解码要几秒，够所有请求排上队。
    let upload = |name: &str| {
        let mut png = std::io::Cursor::new(Vec::new());
        image::RgbImage::new(5000, 5000)
            .write_to(&mut png, image::ImageFormat::Png)
            .unwrap();
        srv.upload(&s.alice, Some(&s.trip), name, png.get_ref())
    };
    let small = srv.upload(&s.alice, Some(&s.trip), "small.png", &png_bytes());
    let big = upload("big.png");
    let path = |id: &str| format!("{}/files/{id}/thumbnail?size=64", s.public_base());
    assert_eq!(srv.call(None, "GET", &path(&small), None).status, 200);

    let request = format!(
        "GET /api/v1{} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
        path(&big)
    );
    let streams: Vec<TcpStream> = (0..240)
        .map(|_| {
            let mut stream = srv.connect();
            stream.write_all(request.as_bytes()).unwrap();
            stream
        })
        .collect();
    // 队列满着的时候，缓存命中照常。
    let hit = srv.call(None, "GET", &path(&small), None);
    assert_eq!(hit.status, 200, "{}", hit.body);
    let answers: Vec<Resp> = streams
        .into_iter()
        .map(|mut stream| {
            let mut raw = Vec::new();
            stream.read_to_end(&mut raw).unwrap();
            parse_response(&raw)
        })
        .collect();
    let (ok, busy): (Vec<&Resp>, Vec<&Resp>) = answers.iter().partition(|r| r.status == 200);
    assert_eq!((ok.len(), busy.len()), (200, 40));
    for r in busy {
        assert_eq!((r.status, r.code()), (429, "THUMBNAIL_BUSY"));
        assert_eq!(r.header("retry-after"), Some("5"));
    }
    // 排队的都走完之后照常受理。
    assert_eq!(srv.call(None, "GET", &path(&big), None).status, 200);
}

/// 发出一个匿名 GET，只读到响应头的开头就停住，连接留着。
fn stalled_get(srv: &Server, path: &str) -> TcpStream {
    let mut s = srv.connect();
    let req = format!("GET /api/v1{path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
    s.write_all(req.as_bytes()).unwrap();
    let mut status = [0u8; 12];
    s.read_exact(&mut status).unwrap();
    assert_eq!(&status, b"HTTP/1.1 200");
    s
}

#[test]
fn public_archives_are_limited_and_the_slot_returns_on_disconnect() {
    let s = Shared::new(Server::start(), json!({}));
    let srv = &s.srv;
    // 磁盘上放大成稀疏文件（`.mp4` 在 zip 里不压缩），让打包停在客户端不读的地方。
    std::fs::File::options()
        .write(true)
        .open(s.physical(&s.clip))
        .unwrap()
        .set_len(64 * 1024 * 1024)
        .unwrap();
    let path = format!("{}/download", s.public_base());

    let held = [stalled_get(srv, &path), stalled_get(srv, &path)];
    let busy = srv.call(None, "GET", &path, None);
    assert_eq!((busy.status, busy.code()), (429, "ARCHIVE_BUSY"));
    assert_eq!(busy.header("retry-after"), Some("30"));
    assert_eq!(srv.call(None, "HEAD", &path, None).status, 429);
    // 名额只管公开的打包：单个文件与收件人下载照常。
    let single = format!("{}/files/{}/download", s.public_base(), s.a);
    assert_eq!(srv.call(None, "GET", &single, None).status, 200);
    let recipient = format!("{}/files/{}/download", s.direct_base(), s.day1);
    assert_eq!(srv.get(&s.bob, &recipient).status, 200);

    drop(held);
    let deadline = Instant::now() + Duration::from_secs(10);
    while srv.call(None, "HEAD", &path, None).status != 200 {
        assert!(Instant::now() < deadline, "断开后名额没有归还");
        std::thread::sleep(Duration::from_millis(100));
    }
    // 完成的下载也归还名额：连续多次都成功。
    let small = format!("{}/files/{}/download", s.public_base(), s.day1);
    for _ in 0..4 {
        assert_eq!(srv.call(None, "GET", &small, None).status, 200);
    }

    // tar.gz 用同一批名额，打包没结束就一直占着。内容改成压不小的，打包才会停在半路。
    let mut x = 0x9E37_79B9_u32;
    let noise: Vec<u8> = (0..16 << 20)
        .map(|_| {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            x as u8
        })
        .collect();
    std::fs::write(s.physical(&s.clip), noise).unwrap();
    let tar = format!("{path}?format=tar.gz");
    let held = [stalled_get(srv, &tar), stalled_get(srv, &tar)];
    std::thread::sleep(Duration::from_millis(500));
    for url in [&tar, &path] {
        let busy = srv.call(None, "GET", url, None);
        assert_eq!((busy.status, busy.code()), (429, "ARCHIVE_BUSY"), "{url}");
        assert_eq!(srv.call(None, "HEAD", url, None).status, 429, "{url}");
    }
    drop(held);
    let deadline = Instant::now() + Duration::from_secs(10);
    while srv.call(None, "HEAD", &tar, None).status != 200 {
        assert!(Instant::now() < deadline, "断开后名额没有归还");
        std::thread::sleep(Duration::from_millis(100));
    }
}

#[test]
fn archive_that_fails_midway_does_not_look_complete() {
    let s = Shared::new(Server::start(), json!({}));
    let srv = &s.srv;
    std::fs::remove_file(s.physical(&s.a)).unwrap();
    let read_all = |request: String, body: &str| {
        let mut c = srv.connect();
        c.write_all(request.as_bytes()).unwrap();
        c.write_all(body.as_bytes()).unwrap();
        let mut raw = Vec::new();
        // 服务端直接断开连接也算不完整。
        let _ = c.read_to_end(&mut raw);
        raw
    };
    let public = read_all(
        format!(
            "GET /api/v1{}/download HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
            s.public_base()
        ),
        "",
    );
    let body = json!({"ids": [s.trip]}).to_string();
    let own = read_all(
        format!(
            "POST /api/v1/files/download HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nAuthorization: Bearer {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n",
            s.alice.token,
            body.len()
        ),
        &body,
    );
    for raw in [public, own] {
        // 分块传输的结束标记缺失，浏览器据此报下载失败。
        assert!(!raw.ends_with(b"0\r\n\r\n"), "{}", raw.len());
    }
}

#[test]
fn dot_names_are_refused_and_never_reach_an_archive_path() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "Trip");
    let sub = srv.folder(&alice, Some(&folder), "Day1");
    let file = srv.upload(&alice, Some(&sub), "a.txt", b"alpha");
    for name in [".", "..", " .. "] {
        assert_eq!(
            srv.upload_raw(&alice, None, name, b"x").status,
            400,
            "upload {name:?}"
        );
        for (method, path, body) in [
            ("POST", "/folders".to_string(), json!({"name": name})),
            ("PATCH", format!("/files/{file}"), json!({"name": name})),
            ("PATCH", format!("/files/{sub}"), json!({"name": name})),
        ] {
            let r = srv.call(Some(&alice), method, &path, Some(&body));
            assert_eq!(r.status, 400, "{method} {path} {name:?}: {}", r.body);
        }
    }

    // 旧数据里可能已经有这样的名称。
    tokio::runtime::Runtime::new().unwrap().block_on(async {
        let pool = srv.db().await;
        for (id, name) in [(&sub, ".."), (&file, ".")] {
            sqlx::query("UPDATE files SET name = ? WHERE id = ?")
                .bind(name)
                .bind(id)
                .execute(&pool)
                .await
                .unwrap();
        }
    });
    let zip = srv.call(
        Some(&alice),
        "POST",
        "/files/download",
        Some(&json!({"ids": [folder]})),
    );
    assert_eq!(zip.status, 200);
    assert_eq!(zip_names(&zip.raw), ["Trip/_/_"]);
}

#[test]
fn trash_names_the_folder_an_item_came_from() {
    let (srv, alice, bob) = two();
    let trips = srv.folder(&alice, None, "Trips");
    let gone = srv.folder(&alice, None, "Gone");
    let bobs = srv.folder(&bob, None, "Bob's Secret");
    let in_trips = srv.upload(&alice, Some(&trips), "in-trips.txt", b"a");
    let at_top = srv.upload(&alice, None, "at-top.txt", b"b");
    let orphan = srv.upload(&alice, Some(&gone), "orphan.txt", b"c");
    let foreign = srv.upload(&alice, None, "foreign.txt", b"d");
    for id in [&in_trips, &at_top, &orphan, &foreign] {
        srv.delete_file(&alice, id);
    }
    // API 造不出「原资料夹属于别人」的记录：直接改库，确认查询按账户限定。
    tokio::runtime::Runtime::new().unwrap().block_on(async {
        let pool = srv.db().await;
        sqlx::query("UPDATE trash SET original_parent_id = ? WHERE file_id = ?")
            .bind(&bobs)
            .bind(&foreign)
            .execute(&pool)
            .await
            .unwrap();
    });

    let origin = |file_id: &str| -> Value {
        let r = srv.get(&alice, "/trash");
        r.items()
            .iter()
            .find(|i| i["file_id"] == file_id)
            .and_then(|i| i.get("original_folder").cloned())
            .unwrap_or_else(|| panic!("无 original_folder：{}", r.body))
    };
    assert_eq!(origin(&in_trips), "Trips");
    assert_eq!(origin(&at_top), Value::Null);
    assert_eq!(origin(&orphan), "Gone");
    assert_eq!(origin(&foreign), Value::Null);

    // 资料夹自己也进了回收站：视为不存在。
    srv.delete_file(&alice, &gone);
    assert_eq!(origin(&orphan), Value::Null);
    assert_eq!(origin(&gone), Value::Null);
}

/// 一体机（`UPDATE_ROOT/current` 是符号链接）没插硬盘：页面给 Web UI、API 给 503，插上后照常服务。
/// 「插上」用 `VOLUMES_WATCH_PATH` 下新建目录模拟，只有 macOS 的侦测认这个变量。
#[cfg(target_os = "macos")]
#[test]
fn waiting_for_the_drive_serves_the_web_app_and_503_for_the_api() {
    let dir = std::env::temp_dir().join(format!("ch-wait-{}", uuid::Uuid::new_v4()));
    let volumes = dir.join("volumes");
    std::fs::create_dir_all(dir.join("update")).unwrap();
    std::fs::create_dir_all(&volumes).unwrap();
    std::os::unix::fs::symlink("versions/none", dir.join("update/current")).unwrap();
    let port = TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    let env = [
        ("VOLUMES_WATCH_PATH", volumes.to_str().unwrap()),
        ("UPDATE_BASE_URL", "http://127.0.0.1:1"),
    ];
    let srv = Server {
        child: Server::spawn(&dir, port, &env),
        port,
        dir: dir.clone(),
    };
    let wait_log = |needle: &str| {
        let deadline = Instant::now() + Duration::from_secs(30);
        while !srv.log_text().contains(needle) {
            assert!(
                Instant::now() < deadline,
                "没等到 {needle}：{}",
                srv.log_text()
            );
            std::thread::sleep(Duration::from_millis(50));
        }
    };
    wait_log("waiting for one");

    // 已构建 UI 时再多验一个真实的哈希资源。
    let index = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/ui/dist/index.html"));
    let mut pages = vec![
        "/".to_string(),
        "/files".to_string(),
        "/assets/missing-0.js".to_string(),
    ];
    if let Ok(html) = &index {
        let rest = &html[html.find("/assets/").expect("index.html 引用资源")..];
        pages.push(rest[..rest.find('"').unwrap()].to_string());
    }
    let page = |path: &str| {
        let r = srv.send_at("GET", path, &[], b"");
        let h = |name: &str| r.header(name).map(str::to_string);
        let meta = [h("content-type"), h("cache-control"), h("x-robots-tag")];
        (r.status, meta, r.raw)
    };
    let waiting: Vec<_> = pages.iter().map(|p| page(p)).collect();
    for (path, (status, _, _)) in pages.iter().zip(&waiting) {
        assert_ne!(*status, 503, "{path}");
    }
    assert_eq!(waiting[2].0, 404, "缺失资源不回退成 index.html");
    if index.is_ok() {
        assert_eq!((waiting[0].0, waiting[1].0, waiting[3].0), (200, 200, 200));
    }
    for (method, path) in [
        ("GET", "/health"),
        ("GET", "/auth/me"),
        ("POST", "/auth/login"),
        ("GET", "/no-such-endpoint"),
    ] {
        let r = srv.send(method, path, &[], b"");
        assert_eq!((r.status, r.code()), (503, "DRIVE_UNAVAILABLE"), "{path}");
        assert!(
            r.body.get("needs_first_account").is_none(),
            "没有硬盘时不能说还没有账户：{}",
            r.body
        );
    }

    // 插上硬盘：端口交给正式服务，页面应答与等待时一致。
    std::fs::create_dir(volumes.join("usb")).unwrap();
    wait_log("backend started");
    assert_eq!(srv.send("GET", "/health", &[], b"").status, 200);
    assert_eq!(srv.send("GET", "/auth/me", &[], b"").status, 401);
    for (path, before) in pages.iter().zip(&waiting) {
        assert_eq!(&page(path), before, "{path}");
    }

    // 空盒子说需要首个账户；运行中拔盘后不能再这么说。
    let needs = || srv.send("GET", "/health", &[], b"").body["needs_first_account"].clone();
    assert_eq!(needs(), true);
    std::fs::remove_dir_all(volumes.join("usb")).unwrap();
    wait_log("drive.detached");
    assert_eq!(needs(), false);
}

/// R-128：`/health` 只在一个账户都没有时说需要首个账户；被软删除的账户仍然算有。
#[test]
fn health_asks_for_the_first_account_only_while_there_is_none() {
    let srv = Server::start();
    let needs = || {
        let r = srv.send("GET", "/health", &[], b"");
        assert_eq!(r.status, 200, "{}", r.body);
        r.body["needs_first_account"].clone()
    };
    assert_eq!(needs(), true);
    let alice = srv.signup("alice");
    assert_eq!(needs(), false);
    let r = srv.admin("/admin/users/delete", &json!({"identifier": alice.email}));
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(needs(), false);
}

// =====================================================================
// 回收站：有自己记录的项目只属于那条记录（B-016）
// =====================================================================

/// 按文件 id 列出回收站记录的 `(file_id, expires_at)`，方便整体比较。
fn trash_rows(srv: &Server, who: &Acct) -> std::collections::BTreeMap<String, String> {
    srv.get(who, "/trash")
        .items()
        .iter()
        .map(|i| {
            (
                i["file_id"].as_str().unwrap().to_string(),
                i["expires_at"].as_str().unwrap().to_string(),
            )
        })
        .collect()
}

fn restore_item(srv: &Server, who: &Acct, file_id: &str) -> Resp {
    let tid = srv.trash_id(who, file_id);
    let r = srv.call(Some(who), "POST", &format!("/trash/{tid}/restore"), None);
    assert_eq!(r.status, 200, "restore: {}", r.body);
    r
}

fn content(srv: &Server, who: &Acct, id: &str) -> Vec<u8> {
    let r = srv.get(who, &format!("/files/{id}/download"));
    assert_eq!(r.status, 200, "download: {}", r.body);
    r.raw
}

#[test]
fn deleting_a_folder_forever_keeps_what_was_trashed_before_it() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "F");
    let inner = srv.upload(&alice, Some(&folder), "inner.txt", b"inner");
    let other = srv.upload(&alice, Some(&folder), "other.txt", b"other-bytes");
    srv.delete_file(&alice, &inner);
    let before = trash_rows(&srv, &alice)[&inner].clone();
    srv.delete_file(&alice, &folder);

    let tid = srv.trash_id(&alice, &folder);
    let r = srv.call(Some(&alice), "DELETE", &format!("/trash/{tid}"), None);
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.data()["freed_bytes"], 11, "只释放 other.txt：{other}");

    let rows = trash_rows(&srv, &alice);
    assert_eq!(rows.len(), 1, "inner 保留自己的记录");
    assert_eq!(rows[&inner], before, "到期时间不变");
    assert_eq!(srv.disk_files().len(), 1);
    assert_eq!(srv.usage(&alice)["trashed_bytes"], 5);

    // 原资料夹已经没了：还原到根目录。
    let r = restore_item(&srv, &alice, &inner);
    assert!(r.data()["parent_id"].is_null(), "{}", r.body);
    assert_eq!(content(&srv, &alice, &inner), b"inner");
}

#[test]
fn restoring_a_folder_leaves_earlier_trashed_items_in_the_trash() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "F");
    let inner = srv.upload(&alice, Some(&folder), "inner.txt", b"inner");
    let kept = srv.upload(&alice, Some(&folder), "kept.txt", b"kept");
    let link = srv.share(&alice, &inner, json!({}));
    let public = format!("/public/shares/{}", link["token"].as_str().unwrap());
    srv.delete_file(&alice, &inner);
    let before = trash_rows(&srv, &alice)[&inner].clone();
    srv.delete_file(&alice, &folder);
    restore_item(&srv, &alice, &folder);

    assert_eq!(srv.list(&alice, Some(&folder)).names(), ["kept.txt"]);
    assert_eq!(trash_rows(&srv, &alice)[&inner], before);
    assert_eq!(srv.get(&alice, &format!("/files/{inner}")).status, 404);
    assert_eq!(srv.call(None, "GET", &public, None).status, 404);
    assert_eq!(srv.usage(&alice)["trashed_bytes"], 5);

    // 清空回收站只删 inner，资料夹里活着的文件一个不动。
    let r = srv.call(Some(&alice), "DELETE", "/trash", None);
    assert_eq!((r.status, r.data()["freed_bytes"].as_i64()), (200, Some(5)));
    assert_eq!(content(&srv, &alice, &kept), b"kept");
    assert_eq!(srv.disk_files().len(), 1);
}

#[test]
fn nested_trash_rows_each_keep_their_own_items() {
    let (srv, alice, _bob) = two();
    let f = srv.folder(&alice, None, "F");
    let g = srv.folder(&alice, Some(&f), "G");
    let h = srv.folder(&alice, Some(&g), "H");
    let x = srv.upload(&alice, Some(&h), "x.txt", b"x");
    let y = srv.upload(&alice, Some(&h), "y.txt", b"yy");
    srv.delete_file(&alice, &x);
    srv.delete_file(&alice, &h);
    srv.delete_file(&alice, &f);
    let before = trash_rows(&srv, &alice);
    assert_eq!(before.len(), 3);

    // 还原最外层：G 回来，H 和 x 仍各在自己的记录里。
    restore_item(&srv, &alice, &f);
    assert_eq!(srv.list(&alice, Some(&f)).names(), ["G"]);
    assert!(srv.list(&alice, Some(&g)).items().is_empty());
    assert_eq!(trash_rows(&srv, &alice)[&x], before[&x]);
    assert_eq!(trash_rows(&srv, &alice)[&h], before[&h]);

    // 再删 F，永久删除 F：H 和 x 都还在。
    srv.delete_file(&alice, &f);
    let tid = srv.trash_id(&alice, &f);
    let r = srv.call(Some(&alice), "DELETE", &format!("/trash/{tid}"), None);
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(trash_rows(&srv, &alice).len(), 2);

    // 还原 H（原父已删，回根目录）：只带回 y，x 仍在回收站。
    let r = restore_item(&srv, &alice, &h);
    assert!(r.data()["parent_id"].is_null(), "{}", r.body);
    assert_eq!(srv.list(&alice, Some(&h)).names(), ["y.txt"]);
    assert_eq!(content(&srv, &alice, &y), b"yy");
    assert_eq!(trash_rows(&srv, &alice)[&x], before[&x]);
    let r = restore_item(&srv, &alice, &x);
    assert_eq!(r.data()["parent_id"].as_str(), Some(h.as_str()));
    assert_eq!(content(&srv, &alice, &x), b"x");
}

#[test]
fn restoring_into_a_folder_that_has_the_name_again_gets_a_suffix() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "F");
    let old = srv.upload(&alice, Some(&folder), "a.txt", b"old");
    srv.delete_file(&alice, &old);
    let newer = srv.upload(&alice, Some(&folder), "a.txt", b"new");

    let r = restore_item(&srv, &alice, &old);
    assert_ne!(r.data()["name"], "a.txt", "{}", r.body);
    assert_eq!(content(&srv, &alice, &old), b"old");
    assert_eq!(content(&srv, &alice, &newer), b"new");
}

#[test]
fn batch_delete_and_undo_leave_earlier_trashed_items_alone() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "F");
    let inner = srv.upload(&alice, Some(&folder), "inner.txt", b"inner");
    let loose = srv.upload(&alice, None, "loose.txt", b"loose");
    srv.delete_file(&alice, &inner);
    let r = srv.call(
        Some(&alice),
        "POST",
        "/files/batch-delete",
        Some(&json!({"ids": [folder, loose]})),
    );
    assert_eq!(r.status, 200, "{}", r.body);
    for item in r.items() {
        let tid = item["trash_id"].as_str().unwrap();
        let r = srv.call(Some(&alice), "POST", &format!("/trash/{tid}/restore"), None);
        assert_eq!(r.status, 200, "{}", r.body);
    }
    assert!(srv.list(&alice, Some(&folder)).items().is_empty());
    assert_eq!(
        trash_rows(&srv, &alice).into_keys().collect::<Vec<_>>(),
        [inner]
    );
}

#[test]
fn account_delete_and_restore_keep_the_members_own_trash() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "F");
    let inner = srv.upload(&alice, Some(&folder), "inner.txt", b"inner");
    let kept = srv.upload(&alice, Some(&folder), "kept.txt", b"kept");
    srv.delete_file(&alice, &inner);
    let before = trash_rows(&srv, &alice)[&inner].clone();

    for action in ["delete", "restore"] {
        let r = srv.admin(
            &format!("/admin/users/{action}"),
            &json!({"identifier": alice.email}),
        );
        assert_eq!(r.status, 200, "{action}: {}", r.body);
    }
    assert_eq!(srv.list(&alice, Some(&folder)).names(), ["kept.txt"]);
    assert_eq!(content(&srv, &alice, &kept), b"kept");
    let rows = trash_rows(&srv, &alice);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[&inner], before);
}

/// 旧版本留下的盘：回收站记录指着活着的文件。升级启动时迁移先清掉记录，
/// 启动时的第一轮过期清理才不会删掉它。
#[test]
fn upgrading_a_drive_with_stale_trash_rows_erases_nothing_live() {
    let (srv, alice, _bob) = two();
    let folder = srv.folder(&alice, None, "F");
    let inner = srv.upload(&alice, Some(&folder), "inner.txt", b"inner");
    srv.delete_file(&alice, &inner);
    // 哨兵：一条正常的过期记录，它消失就说明启动清理跑过了。
    let sentinel = srv.upload(&alice, None, "old.txt", b"old");
    srv.delete_file(&alice, &sentinel);
    tokio::runtime::Runtime::new().unwrap().block_on(async {
        let pool = srv.db().await;
        for sql in [
            "UPDATE files SET is_deleted = 0 WHERE name = 'inner.txt'",
            "UPDATE trash SET expires_at = '2000-01-01T00:00:00+00:00'",
            "DELETE FROM _sqlx_migrations WHERE version = 20240101000030",
        ] {
            sqlx::query(sql).execute(&pool).await.unwrap();
        }
        pool.close().await;
    });

    let srv = Server::start_in(srv.stop(), &[]);
    let deadline = Instant::now() + Duration::from_secs(20);
    while srv.disk_files().len() > 1 && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(50));
    }
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(content(&srv, &alice, &inner), b"inner");
    assert!(srv.get(&alice, "/trash").items().is_empty());
}

// =====================================================================
// R-120：文件夹搬家 —— 原修改时间与上传上限
// =====================================================================

/// 时间字符串 → 时刻，比较时不在意写法（`Z` 与 `+00:00`、小数位）。
fn instant(v: &Value) -> chrono::DateTime<chrono::Utc> {
    chrono::DateTime::parse_from_rfc3339(v.as_str().unwrap())
        .unwrap()
        .to_utc()
}

#[test]
fn upload_keeps_the_original_modified_time_and_ignores_senseless_ones() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let up = |name: &str, before: &[(&str, &str)], after: &[(&str, &str)]| {
        let r = srv.upload_with(&alice, None, name, b"x", before, after);
        assert_eq!(r.status, 201, "{name}: {}", r.body);
        r.data().clone()
    };
    let kept = up(
        "old.txt",
        &[("modified_at", "2015-03-04T05:06:07+02:00")],
        &[],
    );
    assert_eq!(kept["updated_at"], "2015-03-04T03:06:07+00:00");
    assert!(instant(&kept["created_at"]) > chrono::Utc::now() - chrono::TimeDelta::minutes(5));
    // 字段放在文件之后一样有效。
    let after = up("after.txt", &[], &[("modified_at", "2016-01-01T00:00:00Z")]);
    assert_eq!(after["updated_at"], "2016-01-01T00:00:00+00:00");
    // 时钟略快的浏览器仍算数。
    let soon = (chrono::Utc::now() + chrono::TimeDelta::minutes(2)).to_rfc3339();
    let r = up("soon.txt", &[("modified_at", &soon)], &[]);
    assert_eq!(instant(&r["updated_at"]), instant(&json!(soon)));
    let far = (chrono::Utc::now() + chrono::TimeDelta::hours(1)).to_rfc3339();
    let mut bad = vec![up("none.txt", &[], &[])];
    for (i, v) in [
        "",
        "yesterday",
        "1425445567000",
        "1969-12-31T23:59:59Z",
        "2999-01-01T00:00:00Z",
        "+275760-09-13T00:00:00.000Z",
        &far,
    ]
    .iter()
    .enumerate()
    {
        bad.push(up(&format!("bad{i}.txt"), &[("modified_at", v)], &[]));
    }
    for r in bad {
        assert_eq!(r["updated_at"], r["created_at"], "{r}");
    }
    // 列表给出同样的时间。
    let listed = srv.list(&alice, None);
    let old = listed
        .items()
        .iter()
        .find(|i| i["name"] == "old.txt")
        .unwrap();
    assert_eq!(old["updated_at"], kept["updated_at"]);
}

/// 改名、移动、进出回收站、删除又还原账户都不改内容的修改时间；覆盖保存才改。
/// 别的账户即使带着时间字段也写不进我的资料夹。
#[test]
fn modified_time_survives_rename_move_trash_and_account_restore() {
    let (srv, alice, bob) = two();
    let folder = srv.folder(&alice, None, "Old");
    let other = srv.folder(&alice, None, "Other");
    let when = "2012-12-12T12:00:00+00:00";
    let r = srv.upload_with(
        &alice,
        Some(&folder),
        "a.txt",
        b"a",
        &[("modified_at", when)],
        &[],
    );
    let id = r.data()["id"].as_str().unwrap().to_string();
    let stamp = || srv.get(&alice, &format!("/files/{id}")).data()["updated_at"].clone();

    let r = srv.upload_with(
        &bob,
        Some(&folder),
        "intruder.txt",
        b"b",
        &[("modified_at", when)],
        &[],
    );
    assert_eq!((r.status, r.code()), (404, "NOT_FOUND"));
    assert_eq!(srv.list(&alice, Some(&folder)).names(), ["a.txt"]);

    let call = |method: &str, path: String, body: Option<Value>| {
        let r = srv.call(Some(&alice), method, &path, body.as_ref());
        assert_eq!(r.status, 200, "{path}: {}", r.body);
    };
    call(
        "PATCH",
        format!("/files/{id}"),
        Some(json!({"name": "b.txt"})),
    );
    call(
        "POST",
        format!("/files/{id}/move"),
        Some(json!({"target_parent_id": other})),
    );
    assert_eq!(stamp(), when);
    srv.delete_file(&alice, &other);
    let trash = srv.trash_id(&alice, &other);
    call("POST", format!("/trash/{trash}/restore"), None);
    assert_eq!(stamp(), when);
    for path in ["/admin/users/delete", "/admin/users/restore"] {
        let r = srv.admin(path, &json!({"identifier": alice.email}));
        assert_eq!(r.status, 200, "{path}: {}", r.body);
    }
    let alice = relogin(&srv, "alice");
    let r = srv.get(&alice, &format!("/files/{id}"));
    assert_eq!(r.data()["updated_at"], when, "{}", r.body);

    let r = srv.call_h(
        Some(&alice),
        "PUT",
        &format!("/files/{id}/content"),
        Some(&json!("new")),
        &[("If-Match", when)],
    );
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(instant(&r.data()["updated_at"]) > instant(&json!("2026-01-01T00:00:00Z")));
}

/// 没有 EXIF 的照片按原修改时间排，重扫（清掉照片元数据后重启回填）也一样。
#[test]
fn a_photo_without_exif_is_dated_by_its_original_modified_time() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let r = srv.upload_with(
        &alice,
        None,
        "m.png",
        &png_bytes(),
        &[("modified_at", "2014-05-06T07:08:09Z")],
        &[],
    );
    assert_eq!(r.status, 201, "{}", r.body);
    let check = |srv: &Server| {
        let r = srv.get(&alice, "/photos");
        assert_eq!(
            r.items()[0]["taken_at"],
            "2014-05-06T07:08:09Z",
            "{}",
            r.body
        );
        assert_eq!(r.items()[0]["taken_source"], "mtime");
    };
    check(&srv);
    srv.clear_photo_meta();
    let srv = Server::start_in(srv.stop(), &[]);
    let deadline = Instant::now() + Duration::from_secs(20);
    while srv.get(&alice, "/photos").items().is_empty() {
        assert!(
            Instant::now() < deadline,
            "回填没有完成：{}",
            srv.log_text()
        );
        std::thread::sleep(Duration::from_millis(100));
    }
    check(&srv);
}

/// `max_upload_bytes` 就是能传上去的最大文件；多一个字节是 413，且不留条目与文件。
#[test]
fn usage_names_the_largest_file_that_can_be_uploaded() {
    let srv = Server::start_with(&[("MAX_UPLOAD_SIZE_MB", "3")]);
    let alice = srv.signup("alice");
    let max = srv.usage(&alice)["max_upload_bytes"].as_u64().unwrap() as usize;
    assert_eq!(max, 3 * 1024 * 1024);
    srv.upload(&alice, None, "max.bin", &vec![1u8; max]);
    let r = srv.upload_raw(&alice, None, "over.bin", &vec![1u8; max + 1]);
    assert_eq!(
        (r.status, r.code()),
        (413, "PAYLOAD_TOO_LARGE"),
        "{}",
        r.body
    );
    assert_eq!(srv.list(&alice, None).names(), ["max.bin"]);
    assert_eq!(srv.disk_files().len(), 1);
}

/// 网页靠列目录判断「已经有了」：一次给出全部子项（没有分页上限），带名字、大小与类型。
#[test]
fn listing_returns_every_child_with_name_size_and_type() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let dir = srv.folder(&alice, None, "Big");
    srv.folder(&alice, Some(&dir), "sub");
    let responses = at_once(8, |t| {
        for i in 0..75 {
            let name = format!("f{t}-{i}.txt");
            srv.upload(&alice, Some(&dir), &name, b"abc");
        }
        srv.get(&alice, "/usage")
    });
    assert!(responses.iter().all(|r| r.status == 200));
    let r = srv.list(&alice, Some(&dir));
    assert_eq!(r.items().len(), 601);
    assert_eq!(r.items()[0]["file_type"], "folder");
    assert!(
        r.items()[1..]
            .iter()
            .all(|i| i["file_type"] == "file" && i["size_bytes"] == 3)
    );
}

// =====================================================================
// R-121：照片导入带来的拍摄时间与地点
// =====================================================================

/// 等后台扩展元数据（地点由它推出）读完。
fn wait_photo(srv: &Server, who: &Acct, name: &str, ok: impl Fn(&Value) -> bool) -> Value {
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        let r = srv.get(who, "/photos");
        if let Some(p) = r.items().iter().find(|i| i["name"] == name && ok(i)) {
            return p.clone();
        }
        assert!(Instant::now() < deadline, "{name} 没有等到：{}", r.body);
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// 给出的值优先于 EXIF，地点照常命名、进地图，清掉扫描标记后的回填得出同样的结果；别人看不到。
#[test]
fn imported_date_and_place_beat_exif_and_survive_a_rescan() {
    let (srv, alice, bob) = two();
    let r = srv.upload_with(
        &alice,
        None,
        "p.jpg",
        &jpeg_with_exif("2020:01:01 10:00:00"),
        &[
            ("taken_at", "2011-02-03T04:05:06Z"),
            ("latitude", "48.8566"),
        ],
        &[("longitude", "2.3522")],
    );
    assert_eq!(r.status, 201, "{}", r.body);
    let id = r.data()["id"].clone();
    let check = |srv: &Server| {
        let p = wait_photo(srv, &alice, "p.jpg", |p| !p["place"].is_null());
        assert_eq!(p["taken_at"], "2011-02-03T04:05:06Z", "{p}");
        assert_eq!(p["taken_source"], "import");
        assert_eq!(p["gps"]["latitude"], 48.8566);
        assert_eq!(p["gps"]["longitude"], 2.3522);
        let place = p["place"].as_str().unwrap();
        assert!(place.starts_with("Paris") && place.ends_with(", FR"), "{p}");
        let places = srv.get(&alice, "/photos/places");
        assert!(places.body.to_string().contains("Paris"), "{}", places.body);
        let map = srv.get(&alice, "/photos/map?zoom=3&bbox=-10,40,10,60");
        assert_eq!(map.status, 200, "{}", map.body);
        assert!(
            map.body.to_string().contains(id.as_str().unwrap()),
            "{}",
            map.body
        );
    };
    check(&srv);
    assert!(srv.get(&bob, "/photos").items().is_empty());
    assert!(
        !srv.get(&bob, "/photos/places")
            .body
            .to_string()
            .contains("Paris")
    );

    // 像以后的重扫迁移那样清掉扫描标记与结果，重启让回填重读。
    tokio::runtime::Runtime::new().unwrap().block_on(async {
        let pool = srv.db().await;
        sqlx::query(
            "UPDATE files SET width = NULL, photo_at = NULL, photo_source = NULL, gps_lat = NULL, \
             gps_lon = NULL, place = NULL, extra_scanned = 0",
        )
        .execute(&pool)
        .await
        .unwrap();
    });
    let srv = Server::start_in(srv.stop(), &[]);
    check(&srv);
}

/// 给出的时间与 EXIF 相差 24 小时以内（只差时区）用 EXIF，超过一秒就用给出的值；
/// 没有 EXIF 时总用给出的值。回填重扫得出同样的结果。
#[test]
fn a_camera_date_within_a_day_of_the_given_one_is_kept() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let camera = "2020-01-01T10:00:00Z";
    let jpg = jpeg_with_exif("2020:01:01 10:00:00");
    // (文件名, 给出的时间, 应得的时间, 来源)
    let cases = [
        ("same.jpg", camera, camera, "exif"),
        ("later.jpg", "2020-01-02T10:00:00Z", camera, "exif"),
        ("earlier.jpg", "2019-12-31T10:00:00Z", camera, "exif"),
        (
            "too-late.jpg",
            "2020-01-02T10:00:01Z",
            "2020-01-02T10:00:01Z",
            "import",
        ),
        (
            "too-early.jpg",
            "2019-12-31T09:59:59Z",
            "2019-12-31T09:59:59Z",
            "import",
        ),
        // PNG 没有 EXIF，回退到的修改时间即使紧挨着给出的时间也不算数。
        (
            "bare.png",
            "2020-01-01T11:00:00Z",
            "2020-01-01T11:00:00Z",
            "import",
        ),
    ];
    for (name, given, _, _) in cases {
        let content = if name.ends_with("png") {
            png_bytes()
        } else {
            jpg.clone()
        };
        let fields = [("taken_at", given), ("modified_at", given)];
        let r = srv.upload_with(&alice, None, name, &content, &fields, &[]);
        assert_eq!(r.status, 201, "{name}: {}", r.body);
    }
    let check = |srv: &Server| {
        for (name, _, taken_at, source) in cases {
            let p = wait_photo(srv, &alice, name, |_| true);
            assert_eq!(p["taken_at"], taken_at, "{p}");
            assert_eq!(p["taken_source"], source, "{p}");
        }
    };
    check(&srv);
    srv.clear_photo_meta();
    let srv = Server::start_in(srv.stop(), &[]);
    let deadline = Instant::now() + Duration::from_secs(20);
    while srv.get(&alice, "/photos").items().len() < cases.len() {
        assert!(
            Instant::now() < deadline,
            "回填没有完成：{}",
            srv.log_text()
        );
        std::thread::sleep(Duration::from_millis(100));
    }
    check(&srv);
}

/// 无效值、`(0,0)`、只给一半经纬度：上传照常成功，按 EXIF / 修改时间处理；视频等非图片不受影响。
#[test]
fn senseless_import_values_are_ignored() {
    let srv = Server::start();
    let alice = srv.signup("alice");
    let jpg = jpeg_with_exif("2020:01:01 10:00:00");
    for (name, fields) in [
        ("null.jpg", [("latitude", "0"), ("longitude", "0.0")]),
        ("range.jpg", [("latitude", "91"), ("longitude", "2")]),
        ("half.jpg", [("latitude", "48"), ("taken_at", "1300000000")]),
        (
            "future.jpg",
            [("taken_at", "2999-01-01T00:00:00Z"), ("longitude", "2")],
        ),
    ] {
        let r = srv.upload_with(&alice, None, name, &jpg, &fields, &[]);
        assert_eq!(r.status, 201, "{name}: {}", r.body);
        let p = wait_photo(&srv, &alice, name, |_| true);
        assert_eq!(p["taken_source"], "exif", "{name}: {p}");
        assert!(p["gps"].is_null(), "{name}: {p}");
    }
    let r = srv.upload_with(
        &alice,
        None,
        "clip.mp4",
        b"not really",
        &[("taken_at", "2011-01-01T00:00:00Z")],
        &[],
    );
    assert_eq!(r.status, 201, "{}", r.body);
    assert_eq!(srv.get(&alice, "/photos").items().len(), 4);
}

/// 再导入一次不会重复：加入相册与收藏都是幂等的；相册按名字在列表里找（创建本身不去重）。
#[test]
fn adding_to_albums_and_favourites_twice_adds_nothing() {
    let (srv, alice, bob) = two();
    let id = srv.upload(&alice, None, "a.png", &png_bytes());
    let create = || {
        let r = srv.call(
            Some(&alice),
            "POST",
            "/photos/albums",
            Some(&json!({"name": "  Trip  "})),
        );
        assert_eq!(r.status, 201, "{}", r.body);
        r.data().clone()
    };
    let album = create();
    assert_eq!(album["name"], "Trip");
    let items = format!("/photos/albums/{}/items", album["id"].as_str().unwrap());
    let ids = json!({"file_ids": [id, id]});
    for (path, first) in [(items.as_str(), 1), ("/photos/favorites", 1)] {
        for changed in [first, 0] {
            let r = srv.call(Some(&alice), "POST", path, Some(&ids));
            assert_eq!(r.status, 200, "{path}: {}", r.body);
            assert_eq!(r.data()["changed"], changed, "{path}");
        }
        let r = srv.call(Some(&bob), "POST", path, Some(&ids));
        assert_eq!(r.status, 404, "{path}: {}", r.body);
    }
    let albums = srv.get(&alice, "/photos/albums");
    assert_eq!(albums.data().as_array().unwrap().len(), 1);
    assert_eq!(albums.data()[0]["name"], "Trip");
    assert_eq!(albums.data()[0]["item_count"], 1);
    assert!(
        srv.get(&bob, "/photos/albums")
            .data()
            .as_array()
            .unwrap()
            .is_empty()
    );
    create();
    assert_eq!(
        srv.get(&alice, "/photos/albums")
            .data()
            .as_array()
            .unwrap()
            .len(),
        2
    );
}

// =====================================================================
// R-120：硬盘写满
// =====================================================================

/// 挂在测试目录 `drive/` 上的一块很小的真实硬盘（磁盘映像），drop 时卸载。
#[cfg(target_os = "macos")]
struct SmallDrive(PathBuf);

#[cfg(target_os = "macos")]
impl SmallDrive {
    fn attach(dir: &Path) -> Self {
        let image = dir.join("small.dmg");
        let mount = dir.join("drive");
        std::fs::create_dir_all(&mount).unwrap();
        let (image, at) = (image.to_str().unwrap(), mount.to_str().unwrap());
        hdiutil(&[
            "create", "-size", "24m", "-fs", "HFS+", "-volname", "ch-full", image,
        ]);
        hdiutil(&["attach", image, "-mountpoint", at, "-nobrowse"]);
        Self(mount)
    }
}

#[cfg(target_os = "macos")]
impl Drop for SmallDrive {
    fn drop(&mut self) {
        hdiutil(&["detach", self.0.to_str().unwrap(), "-force"]);
    }
}

#[cfg(target_os = "macos")]
fn hdiutil(args: &[&str]) {
    let out = Command::new("hdiutil").args(args).output().unwrap();
    assert!(
        out.status.success(),
        "hdiutil {args:?}: {}",
        String::from_utf8_lossy(&out.stderr)
    );
}

/// 硬盘写满时上传与建资料夹答 507，不留半截文件也不留条目；腾出空间后照常。
#[cfg(target_os = "macos")]
#[test]
fn a_full_drive_answers_507_and_leaves_nothing_behind() {
    let dir = std::env::temp_dir().join(format!("ch-api-{}", uuid::Uuid::new_v4()));
    let disk = SmallDrive::attach(&dir);
    let srv = Server::start_in(dir, &[]);
    srv.set_registration("open");
    let alice = srv.signup("alice");
    srv.upload(&alice, None, "small.bin", &vec![1u8; 1 << 20]);
    let full = |r: Resp| {
        assert_eq!(
            (r.status, r.code()),
            (507, "INSUFFICIENT_STORAGE"),
            "{}",
            r.body
        );
    };

    // 写到一半满了：请求体远大于剩余空间，客户端仍要读得到答复。
    full(srv.upload_with(
        &alice,
        None,
        "big.jpg",
        &vec![2u8; 48 << 20],
        &[("taken_at", "2011-01-01T00:00:00Z")],
        &[("latitude", "1")],
    ));
    assert_eq!(srv.list(&alice, None).names(), ["small.bin"]);
    assert_eq!(srv.disk_files().len(), 1);

    // 塞满整块盘，让数据库也写不下。
    let filler = disk.0.join("filler");
    let mut f = std::fs::File::create(&filler).unwrap();
    for chunk in [1 << 16, 1 << 9] {
        while f.write_all(&vec![0u8; chunk]).is_ok() {}
    }
    drop(f);
    full(srv.upload_raw(&alice, None, "one-more.bin", &vec![3u8; 1 << 16]));
    assert_eq!(srv.disk_files().len(), 1);

    // 数据库还有些空页与可重用的日志文件，建到写不下为止。
    let mut made = 0;
    let r = loop {
        let name = format!("{made:0>250}");
        let r = srv.call(
            Some(&alice),
            "POST",
            "/folders",
            Some(&json!({"name": name})),
        );
        if r.status != 201 {
            break r;
        }
        made += 1;
        assert!(made < 20_000, "数据库一直没有写满");
    };
    full(r);
    assert_eq!(srv.list(&alice, None).items().len(), made + 1);

    std::fs::remove_file(filler).unwrap();
    srv.upload(&alice, None, "after.bin", b"ok");

    let dir = srv.stop();
    drop(disk);
    std::fs::remove_dir_all(dir).unwrap();
}

// =====================================================================
// B-018：请求头 X-Account-Id（同一浏览器换了账户后，旧页面的请求要被拦下）
// =====================================================================

/// 同一账户名下的一次请求：带 `X-Account-Id` 与否由 `claimed` 决定。
fn call_as(
    srv: &Server,
    session: &Acct,
    claimed: &str,
    method: &str,
    path: &str,
    body: Option<&Value>,
) -> Resp {
    srv.call_h(
        Some(session),
        method,
        path,
        body,
        &[("X-Account-Id", claimed)],
    )
}

/// 带 `X-Account-Id` 的上传；`send` 先把请求体整个写完才读答复。
fn upload_as(srv: &Server, session: &Acct, claimed: &str, content: &[u8]) -> Resp {
    let mut body = format!(
        "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"private.bin\"\r\n\r\n"
    )
    .into_bytes();
    body.extend(content);
    body.extend(format!("\r\n--{BOUNDARY}--\r\n").into_bytes());
    srv.send(
        "POST",
        "/files/upload",
        &[
            // 浏览器的实际情形：两个标签页共用 Cookie。
            ("Cookie".into(), format!("auth_token={}", session.token)),
            ("X-Account-Id".into(), claimed.to_string()),
            (
                "Content-Type".into(),
                format!("multipart/form-data; boundary={BOUNDARY}"),
            ),
        ],
        &body,
    )
}

#[test]
fn a_matching_account_header_changes_nothing() {
    let (srv, alice, _bob) = two();
    let r = call_as(&srv, &alice, &alice.id, "GET", "/files", None);
    assert_eq!(r.status, 200, "{}", r.body);
    let folder = json!({"name": "Docs", "parent_id": null});
    let r = call_as(&srv, &alice, &alice.id, "POST", "/folders", Some(&folder));
    assert_eq!(r.status, 201, "{}", r.body);
    let r = upload_as(&srv, &alice, &alice.id, b"mine");
    assert_eq!(r.status, 201, "{}", r.body);
    assert_eq!(srv.list(&alice, None).items().len(), 2);
}

#[test]
fn a_different_account_header_is_409_and_stores_nothing_for_either_account() {
    let (srv, alice, bob) = two();
    let note = srv.upload(&bob, None, "note.txt", b"bob's note");
    let version = srv.get(&bob, &format!("/files/{note}")).data()["updated_at"]
        .as_str()
        .unwrap()
        .to_string();

    // 页面以为自己是 alice，Cookie 已经是 bob。
    let r = call_as(&srv, &bob, &alice.id, "GET", "/files", None);
    assert_eq!((r.status, r.code()), (409, "ACCOUNT_CHANGED"), "{}", r.body);
    assert!(r.body.get("data").is_none());
    let folder = json!({"name": "Docs", "parent_id": null});
    let r = call_as(&srv, &bob, &alice.id, "POST", "/folders", Some(&folder));
    assert_eq!((r.status, r.code()), (409, "ACCOUNT_CHANGED"), "{}", r.body);
    // 大到发不进套接字缓冲区：服务端不读完请求体，客户端就读不到这个 409。
    let r = upload_as(&srv, &bob, &alice.id, &vec![7u8; 16 << 20]);
    assert_eq!((r.status, r.code()), (409, "ACCOUNT_CHANGED"), "{}", r.body);
    let r = srv.send(
        "PUT",
        &format!("/files/{note}/content"),
        &[
            ("Authorization".into(), format!("Bearer {}", bob.token)),
            ("X-Account-Id".into(), alice.id.clone()),
            ("If-Match".into(), version),
        ],
        &vec![b'x'; 4 << 20],
    );
    assert_eq!((r.status, r.code()), (409, "ACCOUNT_CHANGED"), "{}", r.body);
    // 旧页面点「登出」也不能结束 bob 的会话。
    let r = call_as(&srv, &bob, &alice.id, "POST", "/auth/logout", None);
    assert_eq!(r.status, 409, "{}", r.body);

    assert!(srv.list(&alice, None).items().is_empty());
    assert_eq!(srv.list(&bob, None).names(), ["note.txt"]);
    assert_eq!(
        srv.get(&bob, &format!("/files/{note}/download")).raw,
        b"bob's note"
    );
    assert_eq!(srv.disk_files().len(), 1, "{:?}", srv.disk_files());

    let log = srv.log_text();
    let line = log
        .lines()
        .find(|l| l.contains("auth.account_mismatch"))
        .expect("没有审计记录");
    assert!(line.contains(&bob.id), "{line}");
    assert!(!line.contains(&alice.id), "日志记了请求头里的 id：{line}");
}

#[test]
fn a_malformed_account_header_counts_as_different() {
    let (srv, alice, _bob) = two();
    let doubled = format!("{0},{0}", alice.id);
    let upper = alice.id.to_uppercase();
    for claimed in ["", "null", "not-an-id", "é", &doubled, &upper] {
        let r = call_as(&srv, &alice, claimed, "GET", "/files", None);
        assert_eq!(
            (r.status, r.code()),
            (409, "ACCOUNT_CHANGED"),
            "{claimed:?}"
        );
    }
    // 两个同名请求头，只要有一个不对。
    let r = srv.call_h(
        Some(&alice),
        "GET",
        "/files",
        None,
        &[("X-Account-Id", &alice.id), ("X-Account-Id", "other")],
    );
    assert_eq!(r.status, 409, "{}", r.body);
    // 没登录的请求仍是 401，与请求头无关。
    let r = srv.call_h(None, "GET", "/files", None, &[("X-Account-Id", &alice.id)]);
    assert_eq!(r.status, 401, "{}", r.body);
}

#[test]
fn cors_preflight_allows_the_account_header() {
    let srv = Server::start_with(&[("CORS_ALLOWED_ORIGINS", "http://dev.test")]);
    let r = srv.send(
        "OPTIONS",
        "/files",
        &[
            ("Origin".into(), "http://dev.test".into()),
            ("Access-Control-Request-Method".into(), "GET".into()),
            (
                "Access-Control-Request-Headers".into(),
                "x-account-id".into(),
            ),
        ],
        b"",
    );
    let allowed = r.header("access-control-allow-headers").unwrap_or("");
    assert!(allowed.contains("x-account-id"), "{allowed}");
}

// =====================================================================
// B-020：上传中途进程被杀，重启后既没有条目也没有文件
// =====================================================================

/// 发出上传请求头与文件的前 `sent` 字节，停在半路；返回还开着的连接。
fn upload_halfway(srv: &Server, who: &Acct, sent: usize) -> TcpStream {
    let mut s = srv.connect();
    let head = format!(
        "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"half.bin\"\r\n\r\n"
    );
    s.write_all(
        format!(
            "POST /api/v1/files/upload HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nAuthorization: Bearer {}\r\nContent-Type: multipart/form-data; boundary={BOUNDARY}\r\nContent-Length: {}\r\n\r\n{head}",
            who.token,
            head.len() + 2 * sent + format!("\r\n--{BOUNDARY}--\r\n").len()
        )
        .as_bytes(),
    )
    .unwrap();
    s.write_all(&vec![9u8; sent]).unwrap();
    s
}

/// 账户目录里的半截文件（内容全是 9）。
fn half_written(srv: &Server) -> Vec<PathBuf> {
    srv.disk_files()
        .into_iter()
        .filter(|p| std::fs::read(p).unwrap_or_default().first() == Some(&9))
        .collect()
}

fn wait_for_half_written(srv: &Server) -> PathBuf {
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        if let Some(p) = half_written(srv).pop() {
            return p;
        }
        assert!(Instant::now() < deadline, "上传没有写到盘上");
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn an_upload_cut_off_by_a_killed_server_leaves_nothing_after_restart() {
    let (srv, alice, _bob) = two();
    let kept = srv.upload(&alice, None, "kept.txt", b"finished");
    let _upload = upload_halfway(&srv, &alice, 1 << 20);
    let half = wait_for_half_written(&srv);
    let dir = srv.stop(); // SIGKILL
    assert!(half.exists(), "前提：被杀后半截文件还在盘上");

    let srv = Server::start_in(dir, &[]);
    assert!(!half.exists(), "重启后半截文件还在");
    assert_eq!(srv.list(&alice, None).names(), ["kept.txt"]);
    assert_eq!(
        srv.get(&alice, &format!("/files/{kept}/download")).raw,
        b"finished"
    );
    // 只剩那一个完成的文件，连标记也不留。
    assert_eq!(srv.disk_files().len(), 1, "{:?}", srv.disk_files());
}

#[test]
fn a_second_server_on_the_same_drive_leaves_a_running_upload_alone() {
    let (srv, alice, _bob) = two();
    let sent = 1 << 20;
    let mut upload = upload_halfway(&srv, &alice, sent);
    let half = wait_for_half_written(&srv);

    // 第二个进程打开同一块盘，会做一遍启动清理。
    let second = Server::start_in(srv.dir.clone(), &[]);
    second.stop();
    assert!(half.exists(), "正在写的文件被另一个进程删掉了");

    upload.write_all(&vec![9u8; sent]).unwrap();
    upload
        .write_all(format!("\r\n--{BOUNDARY}--\r\n").as_bytes())
        .unwrap();
    let mut raw = Vec::new();
    upload.read_to_end(&mut raw).unwrap();
    let r = parse_response(&raw);
    assert_eq!(r.status, 201, "{}", r.body);
    let id = r.data()["id"].as_str().unwrap();
    assert_eq!(
        srv.get(&alice, &format!("/files/{id}/download")).raw.len(),
        2 * sent
    );
}

/// B-026：上传到一半数据目录没了、请求也断了，目录回来后半截文件和标记很快删掉，不用重启；
/// 这时另一个正在传的上传不受影响。
#[test]
fn an_upload_cut_off_while_the_drive_was_away_is_cleaned_up_when_it_is_back() {
    let (srv, alice, _bob) = two();
    let root = srv.dir.join("drive/cloud_home_data");
    let away = srv.dir.join("drive/pulled");
    let sent = 1 << 20;
    let mut cut = upload_halfway(&srv, &alice, sent);
    wait_for_half_written(&srv);

    std::fs::rename(&root, &away).unwrap();
    // 只关发送方向：读到应答说明服务端已经放弃了这次上传。
    cut.shutdown(std::net::Shutdown::Write).unwrap();
    cut.read_to_end(&mut Vec::new()).unwrap();
    std::fs::rename(&away, &root).unwrap();
    let leftover = half_written(&srv).pop().expect("前提：半截文件还在盘上");

    // 监控可能刚好看见盘不在过；等它认回来。
    let deadline = Instant::now() + Duration::from_secs(30);
    while srv.get(&alice, "/files").status != 200 {
        assert!(Instant::now() < deadline, "{}", srv.log_text());
        std::thread::sleep(Duration::from_millis(200));
    }
    let mut running = upload_halfway(&srv, &alice, sent);
    while leftover.exists() || srv.disk_files().len() != 2 {
        assert!(
            Instant::now() < deadline,
            "半截文件还在：{:?}",
            srv.disk_files()
        );
        std::thread::sleep(Duration::from_millis(200));
    }

    running.write_all(&vec![9u8; sent]).unwrap();
    running
        .write_all(format!("\r\n--{BOUNDARY}--\r\n").as_bytes())
        .unwrap();
    let mut raw = Vec::new();
    running.read_to_end(&mut raw).unwrap();
    let r = parse_response(&raw);
    assert_eq!(r.status, 201, "{}", r.body);
    let id = r.data()["id"].as_str().unwrap();
    assert_eq!(
        srv.get(&alice, &format!("/files/{id}/download")).raw.len(),
        2 * sent
    );
    // 只剩那一个完成的文件，连标记也不留。
    assert_eq!(srv.disk_files().len(), 1, "{:?}", srv.disk_files());
}

/// B-024：数据库没有可被内存映射的 `-shm`；数据目录运行中消失时进程不退出，接口干净地答 503，
/// 回来后不用重启。（真的强制拔盘需要磁盘映像，见 `plan/BUGS.md`。）
#[test]
fn data_drive_that_goes_away_answers_503_and_comes_back_without_a_restart() {
    let srv = Server::start();
    let me = srv.signup("alice");
    srv.upload(&me, None, "before.txt", b"hello");
    let root = srv.dir.join("drive/cloud_home_data");
    for name in ["cloud_home.db-shm", "cloud_home.db-wal"] {
        assert!(!root.join(name).exists(), "{name}");
    }

    let wait_for = |status: u16| {
        let deadline = Instant::now() + Duration::from_secs(30);
        while srv.get(&me, "/files").status != status {
            assert!(
                Instant::now() < deadline,
                "no {status}:\n{}",
                srv.log_text()
            );
            std::thread::sleep(Duration::from_millis(200));
        }
    };
    let away = srv.dir.join("drive/pulled");
    std::fs::rename(&root, &away).unwrap();
    wait_for(503);
    assert_eq!(srv.get(&me, "/files").code(), "DRIVE_UNAVAILABLE");
    let upload = srv.upload_raw(&me, None, "while-away.bin", &vec![0u8; 8 << 20]);
    assert_eq!((upload.status, upload.code()), (503, "DRIVE_UNAVAILABLE"));
    assert_eq!(srv.call(None, "GET", "/health", None).status, 200);

    std::fs::rename(&away, &root).unwrap();
    wait_for(200);
    srv.upload(&me, None, "after.txt", b"again");
    assert_eq!(srv.list(&me, None).names(), ["after.txt", "before.txt"]);
}

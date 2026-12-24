//! 文档守卫：把 `wiki/*.md` 里每一条指向盒子 API 的 curl 命令原样发给真实的 `cloud_home` 二进制
//! （临时数据盘、一次性 JWT 密钥、空闲端口、临时日志目录），确认文档与 API 一致：
//! 方法、请求头、请求体、路径都对得上。API 一改而文档没跟上（例如配对命令缺了 JSON 请求体），这里就失败。

use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

const ADMIN_PW: &str = "adm1n-secret-pw";
const JWT_SECRET: &str = "jwt-secret-for-setup-guide-tests";
/// 文档里登录示例用的账户（`API-overview.md`），先注册好，示例才能原样跑通。
const DOC_EMAIL: &str = "you@example.com";
const DOC_PASSWORD: &str = "your password";
/// 文档里 `<id>` 的替身：格式正确但不存在。
const DUMMY_ID: &str = "00000000-0000-0000-0000-000000000000";

/// 指向盒子 API 的地址写法。`:8080` 必须写出来，少了它的写法不在此列，会被当作未知目标而失败。
const API_PREFIXES: [&str; 3] = [
    "http://<box-address>:8080/api/v1",
    "http://127.0.0.1:8080/api/v1",
    "$BASE",
];

/// 明确跳过的非 API curl，每条带理由；没有匹配到任何命令的规则也算失败（防止规则悄悄变成摆设）。
const SKIPS: [(&str, &str); 2] = [
    (
        "https://github.com/cia1099/cloud_home/releases/",
        "安装脚本下载（GitHub），不是盒子 API",
    ),
    (
        "https://line.<your-domain>/updates",
        "Cloudflare 上的 LINE 中继，不是盒子 API",
    ),
];

/// 这些命令必须被找到，否则解析器漂移后测试会空转通过：(方法, 路径, 请求体需包含的片段)。
const REQUIRED: [(&str, &str, &str); 4] = [
    ("POST", "/admin/chat/pairing", r#""app":"line""#),
    ("POST", "/admin/chat/pairing", r#""app":"telegram""#),
    ("GET", "/admin/chat", ""),
    ("DELETE", "/admin/chat/admins/<id>", ""),
];
/// 当前能找到的 API 命令数下限；新增命令只会让它变多。
const MIN_API_COMMANDS: usize = 17;

// ---- 真实服务 ----

struct Resp {
    status: u16,
    headers: Vec<(String, String)>,
    text: String,
}

impl Resp {
    /// 错误响应里的机器可读错误码。
    fn code(&self) -> String {
        serde_json::from_str::<Value>(&self.text)
            .ok()
            .and_then(|v| v["error"]["code"].as_str().map(str::to_string))
            .unwrap_or_default()
    }

    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.as_str())
    }
}

struct Server {
    child: Child,
    port: u16,
    dir: PathBuf,
}

impl Server {
    fn start() -> Self {
        let dir = std::env::temp_dir().join(format!("ch-guides-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        for _ in 0..5 {
            if let Some(srv) = Self::try_start(&dir) {
                return srv;
            }
        }
        let log = std::fs::read_to_string(dir.join("stdout.log")).unwrap_or_default();
        let _ = std::fs::remove_dir_all(&dir);
        panic!("服务连续 5 次启动失败（端口被占用？）：\n{log}");
    }

    fn try_start(dir: &Path) -> Option<Self> {
        let port = free_port();
        let log_file = dir.join("stdout.log");
        let stdout = std::fs::File::create(&log_file).unwrap();
        let child = Command::new(env!("CARGO_BIN_EXE_cloud_home"))
            .current_dir(dir) // 避免读到仓库里的 .env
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
            .stdout(Stdio::from(stdout.try_clone().unwrap()))
            .stderr(Stdio::from(stdout))
            .spawn()
            .unwrap();
        let mut srv = Self {
            child,
            port,
            dir: dir.to_path_buf(),
        };
        // 以服务自己写出的“backend started”日志为准：光是端口能连不能证明是自己的进程。
        let deadline = Instant::now() + Duration::from_secs(30);
        while Instant::now() < deadline {
            let log = std::fs::read_to_string(&log_file).unwrap_or_default();
            if log.contains("Cloud Home backend started") {
                return Some(srv);
            }
            if srv.child.try_wait().unwrap().is_some() {
                srv.dir = PathBuf::new(); // 目录属于调用者，重试时继续使用
                return None;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        panic!("服务未在 30 秒内就绪：\n{log_file:?}");
    }

    /// 发一个原始 HTTP/1.1 请求，路径是 `/api/v1` 之后的部分（可带查询串）。
    fn send(
        &self,
        method: &str,
        path: &str,
        headers: &[(String, String)],
        body: Option<&str>,
    ) -> Resp {
        let mut s = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
        let payload = body.unwrap_or_default();
        let mut req =
            format!("{method} /api/v1{path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n");
        for (k, v) in headers {
            req.push_str(&format!("{k}: {v}\r\n"));
        }
        req.push_str(&format!(
            "Content-Length: {}\r\n\r\n{payload}",
            payload.len()
        ));
        s.write_all(req.as_bytes()).unwrap();
        let mut raw = Vec::new();
        s.read_to_end(&mut raw)
            .unwrap_or_else(|e| panic!("{method} {path}: {e}"));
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
        Resp {
            status,
            headers: lines
                .filter_map(|l| l.split_once(':'))
                .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string()))
                .collect(),
            text: body.to_string(),
        }
    }

    /// 注册文档示例里的账户（本机首个账户直接获批），返回它的 Bearer 令牌。
    fn register_doc_user(&self) -> String {
        let body = json!({"username": "you", "password": DOC_PASSWORD, "email": DOC_EMAIL});
        let json_header = [("Content-Type".to_string(), "application/json".to_string())];
        let r = self.send(
            "POST",
            "/auth/register",
            &json_header,
            Some(&body.to_string()),
        );
        assert_eq!(r.status, 201, "{}", r.text);
        let v: Value = serde_json::from_str(&r.text).unwrap();
        v["data"]["token"].as_str().unwrap().to_string()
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

/// 取一个当前空闲的端口；释放到服务绑定之间有空窗，所以 `Server::start` 会重试。
fn free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port()
}

// ---- 从 Markdown 里取出 curl 命令 ----

#[derive(Debug)]
struct Curl {
    /// 来源，如 `Setup-LINE.md:215`，出错时指给人看。
    origin: String,
    method: String,
    /// 原始 URL（占位符未替换）。
    url: String,
    headers: Vec<String>,
    body: Option<String>,
    write_jar: Option<String>,
    read_jar: Option<String>,
}

impl Curl {
    /// 去掉地址前缀后的 API 路径（占位符未替换，含查询串）；不是 API 地址返回 None。
    fn api_path(&self) -> Option<&str> {
        API_PREFIXES.iter().find_map(|p| self.url.strip_prefix(p))
    }
}

/// 围栏代码块里每条以 `curl` 开头的命令（`\` 续行合并为一条）。
fn extract(origin: &str, md: &str) -> Vec<Curl> {
    let mut found = Vec::new();
    let mut in_fence = false;
    let mut pending: Option<(usize, String)> = None;
    for (i, line) in md.lines().enumerate() {
        if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
            continue;
        }
        if !in_fence {
            continue;
        }
        let (start, mut cmd) = pending.take().unwrap_or((i + 1, String::new()));
        if cmd.is_empty() && !line.trim_start().starts_with("curl ") {
            continue;
        }
        cmd.push(' ');
        match line.trim_end().strip_suffix('\\') {
            Some(head) => {
                cmd.push_str(head);
                pending = Some((start, cmd));
            }
            None => {
                cmd.push_str(line);
                found.push(parse_curl(&format!("{origin}:{start}"), &cmd));
            }
        }
    }
    assert!(pending.is_none(), "{origin}: 以 \\ 结尾的命令没有下一行");
    found
}

/// 像 shell 一样切词：支持单引号、双引号。
fn shell_split(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut started = false;
    let mut quote: Option<char> = None;
    for c in s.chars() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), c) => cur.push(c),
            (None, '\'' | '"') => {
                quote = Some(c);
                started = true;
            }
            (None, c) if c.is_whitespace() => {
                if started {
                    out.push(std::mem::take(&mut cur));
                    started = false;
                }
            }
            (None, c) => {
                cur.push(c);
                started = true;
            }
        }
    }
    assert!(quote.is_none(), "引号没有闭合：{s}");
    if started {
        out.push(cur);
    }
    out
}

fn parse_curl(origin: &str, cmd: &str) -> Curl {
    let mut args = shell_split(cmd).into_iter();
    assert_eq!(args.next().as_deref(), Some("curl"), "{origin}");
    let (mut method, mut url, mut headers) = (None, None, Vec::new());
    let (mut body, mut write_jar, mut read_jar) = (None, None, None);
    while let Some(a) = args.next() {
        let mut value = |flag: &str| {
            args.next()
                .unwrap_or_else(|| panic!("{origin}: {flag} 后面缺参数"))
        };
        match a.as_str() {
            "|" => break, // 管道之后是别的命令
            "-X" => method = Some(value("-X")),
            "-H" => headers.push(value("-H")),
            "-d" => body = Some(value("-d")),
            "-c" => write_jar = Some(value("-c")),
            "-b" => read_jar = Some(value("-b")),
            flag if flag.starts_with('-') => {} // -s -f -S -L -O 等不带参数的开关
            _ => {
                assert!(url.is_none(), "{origin}: 出现第二个 URL {a}");
                url = Some(a);
            }
        }
    }
    let method = method.unwrap_or_else(|| if body.is_some() { "POST" } else { "GET" }.to_string());
    Curl {
        origin: origin.to_string(),
        method,
        url: url.unwrap_or_else(|| panic!("{origin}: 命令里没有 URL")),
        headers,
        body,
        write_jar,
        read_jar,
    }
}

// ---- 发送并判定 ----

fn substitute(s: &str, token: &str) -> String {
    let s = s
        .replace("<admin-password>", ADMIN_PW)
        .replace("$ADMIN_PASSWORD", ADMIN_PW)
        .replace("<id>", DUMMY_ID)
        .replace("<token>", token);
    assert!(!s.contains('<') && !s.contains('$'), "未知的占位符：{s}");
    s
}

/// 发送一条命令并判定文档是否与 API 一致；返回响应，或不一致的原因。
fn check(
    srv: &Server,
    c: &Curl,
    token: &str,
    jars: &mut HashMap<String, String>,
) -> Result<Resp, String> {
    let path = substitute(c.api_path().unwrap(), token);
    let mut headers: Vec<(String, String)> = c
        .headers
        .iter()
        .map(|h| {
            let (k, v) = h
                .split_once(':')
                .unwrap_or_else(|| panic!("{}: 请求头 {h}", c.origin));
            (k.trim().to_string(), substitute(v.trim(), token))
        })
        .collect();
    if let Some(jar) = &c.read_jar {
        let cookie = jars
            .get(jar)
            .unwrap_or_else(|| panic!("{}: 先要有 -c {jar} 的命令", c.origin));
        headers.push(("Cookie".into(), cookie.clone()));
    }
    let body = c.body.as_deref().map(|b| substitute(b, token));
    let resp = srv.send(&c.method, &path, &headers, body.as_deref());
    if let (Some(jar), Some(set)) = (&c.write_jar, resp.header("set-cookie")) {
        jars.insert(jar.clone(), set.split(';').next().unwrap().to_string());
    }

    let code = resp.code();
    let fail = |why: &str| {
        Err(format!(
            "{}: {} {path} -> {} {code}: {why}\n{}",
            c.origin, c.method, resp.status, resp.text
        ))
    };
    if matches!(
        code.as_str(),
        "INVALID_BODY" | "INVALID_JSON" | "UNSUPPORTED_MEDIA_TYPE"
    ) {
        return fail("请求体/Content-Type 与 API 不符");
    }
    match resp.status {
        405 => return fail("方法不对（该路径存在，但不接受这个方法）"),
        415 | 422 => return fail("请求体/Content-Type 与 API 不符"),
        401 | 403 => return fail("文档里的认证方式被拒绝"),
        500.. => return fail("服务器错误"),
        404 => {
            // 路由不存在和业务上的 404（如假 id）响应体一模一样；
            // 存在的路由对不支持的方法答 405，不存在的答 404，借此区分。
            let probe = srv.send("PROPFIND", path.split('?').next().unwrap(), &[], None);
            if probe.status != 405 {
                return fail("没有这个路由");
            }
        }
        _ => {}
    }
    Ok(resp)
}

fn wiki_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("wiki")
}

#[test]
fn every_curl_in_the_wiki_matches_the_api() {
    let mut files: Vec<_> = std::fs::read_dir(wiki_dir())
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "md"))
        .collect();
    files.sort();

    let mut api = Vec::new();
    let mut skipped_by_rule = [0usize; SKIPS.len()];
    for f in &files {
        let name = f.file_name().unwrap().to_string_lossy().into_owned();
        let md = std::fs::read_to_string(f).unwrap();
        for c in extract(&name, &md) {
            if c.api_path().is_some() {
                api.push(c);
            } else if let Some(i) = SKIPS.iter().position(|(p, _)| c.url.starts_with(p)) {
                skipped_by_rule[i] += 1;
            } else {
                panic!(
                    "{}: 未知的 curl 目标 {}（API 地址必须写成 {API_PREFIXES:?} 之一，其他的要列进 SKIPS）",
                    c.origin, c.url
                );
            }
        }
    }

    assert!(
        api.len() >= MIN_API_COMMANDS,
        "只找到 {} 条 API curl 命令，少于 {MIN_API_COMMANDS}：解析器漂移了？",
        api.len()
    );
    for (method, path, body_part) in REQUIRED {
        assert!(
            api.iter().any(|c| c.method == method
                && c.api_path() == Some(path)
                && c.body.as_deref().unwrap_or("").contains(body_part)),
            "缺少必须存在的文档命令 {method} {path} {body_part}"
        );
    }
    for ((prefix, reason), n) in SKIPS.iter().zip(skipped_by_rule) {
        assert!(n > 0, "跳过规则 {prefix}（{reason}）没有匹配到任何命令");
    }

    let srv = Server::start();
    let token = srv.register_doc_user();
    let mut jars = HashMap::new();
    let mut errors = Vec::new();
    for c in &api {
        match check(&srv, c, &token, &mut jars) {
            Ok(r) => println!(
                "OK   {:<28} {:<6} {:<45} -> {} {}",
                c.origin,
                c.method,
                c.api_path().unwrap(),
                r.status,
                r.code()
            ),
            Err(e) => errors.push(e),
        }
    }
    assert!(
        errors.is_empty(),
        "文档与 API 不一致：\n{}",
        errors.join("\n")
    );
}

/// 判定器自己得会失败：这些写法都曾经或可能出现在文档里，必须被挡下。
#[test]
fn checker_rejects_commands_that_do_not_match_the_api() {
    let srv = Server::start();
    let token = srv.register_doc_user();
    let cases = [
        // 2026-12-24 的真实事故：配对命令没有请求体和 Content-Type
        (
            r#"curl -X POST -H "X-Admin-Password: <admin-password>" http://<box-address>:8080/api/v1/admin/chat/pairing"#,
            "UNSUPPORTED_MEDIA_TYPE",
        ),
        // 有 Content-Type 但没有请求体
        (
            r#"curl -X POST -H "X-Admin-Password: <admin-password>" -H "Content-Type: application/json" http://<box-address>:8080/api/v1/admin/chat/pairing"#,
            "INVALID_JSON",
        ),
        // 请求体里 app 写错
        (
            r#"curl -X POST -H "X-Admin-Password: <admin-password>" -H "Content-Type: application/json" -d '{"application":"line"}' http://<box-address>:8080/api/v1/admin/chat/pairing"#,
            "INVALID_BODY",
        ),
        // 方法写错：路径存在，但只收 POST
        (
            r#"curl -H "X-Admin-Password: <admin-password>" http://<box-address>:8080/api/v1/admin/chat/pairing"#,
            "方法不对",
        ),
        // 路径写错：整条路由不存在
        (
            r#"curl -H "X-Admin-Password: <admin-password>" http://<box-address>:8080/api/v1/admin/chats"#,
            "没有这个路由",
        ),
        // 忘了带管理员密码
        (
            r#"curl http://<box-address>:8080/api/v1/admin/chat"#,
            "认证方式被拒绝",
        ),
    ];
    for (cmd, expect) in cases {
        let c = parse_curl("case", cmd);
        let err = check(&srv, &c, &token, &mut HashMap::new())
            .err()
            .unwrap_or_else(|| panic!("本应被判为与 API 不一致：{cmd}"));
        assert!(err.contains(expect), "{cmd}\n期望含 {expect}，实际：{err}");
    }

    // 对照：写对的同一条命令必须通过，说明上面的失败来自文档写法而不是判定器乱报。
    let good = parse_curl(
        "case",
        r#"curl -X POST -H "X-Admin-Password: <admin-password>" -H "Content-Type: application/json" -d '{"app":"line"}' http://<box-address>:8080/api/v1/admin/chat/pairing"#,
    );
    let r = check(&srv, &good, &token, &mut HashMap::new()).unwrap();
    assert_eq!(
        (r.status, r.code().as_str()),
        (409, "CONFLICT"),
        "{}",
        r.text
    );
}

#[test]
fn extractor_handles_continuations_quotes_and_pipes() {
    let md = "text curl not a command\n```bash\nBASE=x\ncurl -s -X POST \"$BASE/a?x=1\" -H 'K: v w' \\\n  -d '{\"k\":\"v\"}'\ncurl -fsSL https://h/i.sh | sudo bash -s -- --x\n```\ncurl outside fence\n";
    let cmds = extract("t.md", md);
    assert_eq!(cmds.len(), 2);
    assert_eq!(cmds[0].method, "POST");
    assert_eq!(cmds[0].api_path(), Some("/a?x=1"));
    assert_eq!(cmds[0].headers, ["K: v w"]);
    assert_eq!(cmds[0].body.as_deref(), Some(r#"{"k":"v"}"#));
    assert_eq!(cmds[0].origin, "t.md:4");
    assert_eq!(cmds[1].url, "https://h/i.sh");
    assert_eq!(cmds[1].method, "GET");
}

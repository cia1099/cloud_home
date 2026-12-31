//! 第三方登录（Google）：离线校验 Firebase ID token。
//!
//! 设备上**没有任何 provider 密钥**：网页端用 Firebase Web SDK 登录，把 ID token 交给服务端；
//! 服务端只用 Google 公开的签名公钥验签（RS256），再核对 `aud` / `iss` / `exp` / `sub`。
//! 公钥（securetoken 的 JWK，与 x509 证书同一批密钥）缓存在内存与磁盘，
//! 按响应的 `Cache-Control: max-age` 在后台刷新。公钥取不到、缓存过期时，登录按钮报告
//! `unavailable`，其余功能（密码登录、上传、分享）完全不受影响。
//!
//! 一个有效 token 本身不会带来访问权限：之后仍由 `oauth_service` 按 `user_identities`
//! 与注册模式决定账户（与过去授权码登录的规则一致）。

use std::collections::HashMap;
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::{Arc, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::http::StatusCode;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde::{Deserialize, Serialize};
use tokio_util::sync::CancellationToken;

use crate::config::FirebaseConfig;
use crate::error::{AppError, AppResult};

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// 写入 `user_identities.provider` / `managed_by` 的取值。
pub const PROVIDER: &str = "google";
/// Firebase token 里 `firebase.sign_in_provider` 必须是它（排除邮箱密码、匿名等登录方式）。
const SIGN_IN_PROVIDER: &str = "google.com";

/// 公钥缓存的有效期夹在这个范围内，防止异常的 `max-age`。
const MIN_TTL: Duration = Duration::from_secs(60);
const MAX_TTL: Duration = Duration::from_secs(24 * 3600);
/// 响应没带 `max-age` 时的默认有效期。
const DEFAULT_TTL: Duration = Duration::from_secs(3600);
/// 刷新失败后的重试间隔（逐步翻倍，封顶 10 分钟）。
const RETRY_MIN: Duration = Duration::from_secs(60);
const RETRY_MAX: Duration = Duration::from_secs(600);
/// 允许的时钟偏差。
const LEEWAY_SECS: u64 = 60;

/// token 校验通过后得到的第三方资料。
#[derive(Debug, Clone)]
pub struct ExternalProfile {
    /// Firebase 用户 uid（token 的 `sub`），稳定且不透明，存进 `user_identities.identifier`。
    pub subject: String,
    pub email: Option<String>,
    /// token 是否声明该邮箱已验证。未验证的邮箱绝不用于账户关联。
    pub email_verified: bool,
    pub name: Option<String>,
    /// 用户最近一次真正完成 Google 登录的时刻（Unix 秒，token 的 `auth_time`）；刷新 token 不会更新它。
    /// token 没带时为 0（按「不新鲜」处理）。
    pub auth_time: u64,
}

/// 校验器的当前状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    /// 未配置 Firebase：功能不存在。
    Off,
    /// 公钥可用，可以登录。
    Available,
    /// 已配置，但公钥取不到 / 已过期。
    Unavailable,
}

/// 校验 Firebase ID token。
pub trait TokenVerifier: Send + Sync {
    /// 当前能否校验（公钥是否可用）。
    fn ready(&self) -> bool;

    /// 校验 token。无效 → `Unauthorized`；公钥不可用 → 503 `SIGNIN_UNAVAILABLE`。
    fn verify<'a>(&'a self, id_token: &'a str) -> BoxFuture<'a, AppResult<ExternalProfile>>;
}

/// 装进 `AppState` 的入口：未配置时为空。
#[derive(Clone)]
pub struct FirebaseAuth(Option<Arc<Active>>);

struct Active {
    config: FirebaseConfig,
    verifier: Arc<dyn TokenVerifier>,
}

impl FirebaseAuth {
    pub fn off() -> Self {
        Self(None)
    }

    pub fn new(config: FirebaseConfig, verifier: Arc<dyn TokenVerifier>) -> Self {
        Self(Some(Arc::new(Active { config, verifier })))
    }

    pub fn status(&self) -> Status {
        match &self.0 {
            None => Status::Off,
            Some(a) if a.verifier.ready() => Status::Available,
            Some(_) => Status::Unavailable,
        }
    }

    /// 前端初始化 Firebase Web SDK 用的公开配置；未配置为 404。
    pub fn web_config(&self) -> AppResult<&FirebaseConfig> {
        self.0.as_ref().map(|a| &a.config).ok_or(AppError::NotFound)
    }

    /// 校验 ID token；未配置为 404（功能不存在，而非客户端的错）。
    pub async fn verify(&self, id_token: &str) -> AppResult<ExternalProfile> {
        let active = self.0.as_ref().ok_or(AppError::NotFound)?;
        active.verifier.verify(id_token).await
    }
}

fn unavailable() -> AppError {
    AppError::Coded(
        StatusCode::SERVICE_UNAVAILABLE,
        "SIGNIN_UNAVAILABLE",
        "Google 登录暂时不可用，请改用密码登录".into(),
    )
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

// ---------------------------------------------------------------- 公钥

/// 一把 RSA 公钥（JWK 的 `kid` / `n` / `e`；Google 响应里的其他字段忽略）。
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Jwk {
    kid: String,
    n: String,
    e: String,
}

#[derive(Deserialize)]
struct JwkSet {
    keys: Vec<Jwk>,
}

/// 一次取回的公钥与其有效期，或失败原因。
type Fetched = Result<(Vec<Jwk>, Duration), String>;

/// 取一批公钥与其有效期。生产走 HTTPS，测试用假实现。
trait KeyFetcher: Send + Sync {
    fn fetch(&self) -> BoxFuture<'_, Fetched>;
}

struct HttpKeyFetcher {
    http: reqwest::Client,
    url: String,
}

impl KeyFetcher for HttpKeyFetcher {
    fn fetch(&self) -> BoxFuture<'_, Fetched> {
        Box::pin(async move {
            let resp = self
                .http
                .get(&self.url)
                .send()
                .await
                .map_err(|e| e.without_url().to_string())?;
            if !resp.status().is_success() {
                return Err(format!("HTTP {}", resp.status()));
            }
            let ttl = resp
                .headers()
                .get(reqwest::header::CACHE_CONTROL)
                .and_then(|v| v.to_str().ok())
                .and_then(parse_max_age)
                .unwrap_or(DEFAULT_TTL);
            let bytes = resp
                .bytes()
                .await
                .map_err(|e| e.without_url().to_string())?;
            let set: JwkSet = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
            Ok((set.keys, ttl))
        })
    }
}

/// 取 `Cache-Control` 里的 `max-age=<秒>`。
fn parse_max_age(header: &str) -> Option<Duration> {
    header
        .split(',')
        .filter_map(|d| d.trim().strip_prefix("max-age="))
        .find_map(|v| v.trim().parse::<u64>().ok())
        .map(Duration::from_secs)
}

/// 磁盘缓存的内容。
#[derive(Serialize, Deserialize)]
struct CacheFile {
    /// 过期时刻（Unix 秒）。
    expires_at: u64,
    keys: Vec<Jwk>,
}

struct KeySet {
    keys: HashMap<String, DecodingKey>,
    expires_at: u64,
}

impl KeySet {
    fn build(jwks: &[Jwk], expires_at: u64) -> Option<Self> {
        let keys: HashMap<_, _> = jwks
            .iter()
            .filter_map(|k| {
                DecodingKey::from_rsa_components(&k.n, &k.e)
                    .ok()
                    .map(|d| (k.kid.clone(), d))
            })
            .collect();
        (!keys.is_empty()).then_some(Self { keys, expires_at })
    }
}

/// 内存里的当前公钥，外加磁盘缓存（尽力而为：写不了不影响登录）。
struct KeyStore {
    current: RwLock<Option<KeySet>>,
    cache_path: PathBuf,
}

impl KeyStore {
    /// 启动时读磁盘缓存：设备离线重启后，缓存未过期前登录仍可用。
    fn load(cache_path: PathBuf) -> Self {
        let cached = std::fs::read(&cache_path)
            .ok()
            .and_then(|b| serde_json::from_slice::<CacheFile>(&b).ok())
            .and_then(|c| KeySet::build(&c.keys, c.expires_at));
        Self {
            current: RwLock::new(cached),
            cache_path,
        }
    }

    fn store(&self, jwks: Vec<Jwk>, ttl: Duration) -> bool {
        let ttl = ttl.clamp(MIN_TTL, MAX_TTL);
        let expires_at = now_secs() + ttl.as_secs();
        let Some(set) = KeySet::build(&jwks, expires_at) else {
            return false;
        };
        *self.current.write().unwrap() = Some(set);
        let file = CacheFile {
            expires_at,
            keys: jwks,
        };
        if let Some(dir) = self.cache_path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(bytes) = serde_json::to_vec(&file) {
            let _ = std::fs::write(&self.cache_path, bytes);
        }
        true
    }

    /// 缓存是否还没过期。
    fn fresh(&self, now: u64) -> bool {
        self.current
            .read()
            .unwrap()
            .as_ref()
            .is_some_and(|s| s.expires_at > now)
    }

    /// 距过期还剩多久；没有缓存或已过期为 0。
    fn remaining(&self, now: u64) -> Duration {
        let exp = self
            .current
            .read()
            .unwrap()
            .as_ref()
            .map_or(0, |s| s.expires_at);
        Duration::from_secs(exp.saturating_sub(now))
    }

    /// 取 `kid` 对应的公钥（缓存过期或没有这把钥匙都是 `None`）。
    fn key(&self, kid: &str, now: u64) -> Option<DecodingKey> {
        let guard = self.current.read().unwrap();
        guard
            .as_ref()
            .filter(|s| s.expires_at > now)
            .and_then(|s| s.keys.get(kid).cloned())
    }
}

/// 刷新一次公钥，返回下次刷新前的等待时间。
async fn refresh_once(
    store: &KeyStore,
    fetcher: &dyn KeyFetcher,
    retry: &mut Duration,
) -> Duration {
    let outcome = match fetcher.fetch().await {
        Ok((jwks, ttl)) => store
            .store(jwks, ttl)
            .then_some(())
            .ok_or_else(|| "no usable key in response".to_string()),
        Err(e) => Err(e),
    };
    match outcome {
        Ok(()) => {
            *retry = RETRY_MIN;
            // 走到 3/4 有效期就刷新，留出重试的余地。
            store.remaining(now_secs()).mul_f32(0.75).max(MIN_TTL / 2)
        }
        Err(reason) => {
            crate::audit!(
                warn,
                "auth.firebase_keys",
                "failure",
                reason = %reason,
                "{}", crate::log_text!(FirebaseKeysRefreshFailed)
            );
            let wait = *retry;
            *retry = (*retry * 2).min(RETRY_MAX);
            wait
        }
    }
}

// ---------------------------------------------------------------- 校验器

#[derive(Deserialize)]
struct Claims {
    sub: String,
    iat: Option<u64>,
    auth_time: Option<u64>,
    email: Option<String>,
    email_verified: Option<bool>,
    name: Option<String>,
    firebase: Option<FirebaseClaim>,
}

#[derive(Deserialize)]
struct FirebaseClaim {
    sign_in_provider: Option<String>,
}

struct FirebaseVerifier {
    project_id: String,
    store: Arc<KeyStore>,
}

impl FirebaseVerifier {
    fn verify_at(&self, token: &str, now: u64) -> AppResult<ExternalProfile> {
        // 公钥不可用时先报 503，而不是把一个没法判断的 token 当成无效。
        if !self.store.fresh(now) {
            return Err(unavailable());
        }
        let header = decode_header(token).map_err(|_| AppError::Unauthorized)?;
        if header.alg != Algorithm::RS256 {
            return Err(AppError::Unauthorized);
        }
        let kid = header.kid.ok_or(AppError::Unauthorized)?;
        let key = self.store.key(&kid, now).ok_or(AppError::Unauthorized)?;

        let mut v = Validation::new(Algorithm::RS256);
        v.leeway = LEEWAY_SECS;
        v.set_audience(&[&self.project_id]);
        v.set_issuer(&[format!(
            "https://securetoken.google.com/{}",
            self.project_id
        )]);
        v.set_required_spec_claims(&["exp", "aud", "iss", "sub"]);
        let claims = decode::<Claims>(token, &key, &v)
            .map_err(|_| AppError::Unauthorized)?
            .claims;

        if claims.sub.trim().is_empty() || claims.iat.is_some_and(|i| i > now + LEEWAY_SECS) {
            return Err(AppError::Unauthorized);
        }
        let provider = claims.firebase.and_then(|f| f.sign_in_provider);
        if provider.as_deref() != Some(SIGN_IN_PROVIDER) {
            return Err(AppError::Unauthorized);
        }
        Ok(ExternalProfile {
            subject: claims.sub,
            email: claims.email,
            email_verified: claims.email_verified.unwrap_or(false),
            name: claims.name,
            auth_time: claims.auth_time.unwrap_or(0),
        })
    }
}

impl TokenVerifier for FirebaseVerifier {
    fn ready(&self) -> bool {
        self.store.fresh(now_secs())
    }

    fn verify<'a>(&'a self, id_token: &'a str) -> BoxFuture<'a, AppResult<ExternalProfile>> {
        Box::pin(async move { self.verify_at(id_token, now_secs()) })
    }
}

/// 按配置装配生产校验器，并启动后台刷新公钥的任务。
pub fn start(
    config: &FirebaseConfig,
    cache_path: PathBuf,
    shutdown: CancellationToken,
) -> anyhow::Result<FirebaseAuth> {
    // reqwest 用 rustls-no-provider：TLS 后端（ring）由 `Updater::new` 在启动时已装好，
    // main 保证它先于本函数调用。
    let http = reqwest::Client::builder()
        .user_agent(format!("cloud_home/{}", crate::version::VERSION))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()?;
    let fetcher = HttpKeyFetcher {
        http,
        url: config.keys_url.clone(),
    };
    let store = Arc::new(KeyStore::load(cache_path));
    let verifier = FirebaseVerifier {
        project_id: config.project_id.clone(),
        store: store.clone(),
    };
    tokio::spawn(async move {
        let mut retry = RETRY_MIN;
        loop {
            let wait = refresh_once(&store, &fetcher, &mut retry).await;
            tokio::select! {
                _ = tokio::time::sleep(wait) => {}
                _ = shutdown.cancelled() => return,
            }
        }
    });
    Ok(FirebaseAuth::new(config.clone(), Arc::new(verifier)))
}

/// 测试用：把「校验是否成功」写死的校验器，不联网。
#[cfg(test)]
pub struct FakeVerifier {
    profiles: std::collections::HashMap<String, ExternalProfile>,
    ready: bool,
}

#[cfg(test)]
impl FakeVerifier {
    /// 预置「token → 资料」；`ready = false` 模拟公钥取不到。
    pub fn new(ready: bool) -> Self {
        Self {
            profiles: Default::default(),
            ready,
        }
    }

    pub fn token(mut self, token: &str, profile: ExternalProfile) -> Self {
        self.profiles.insert(token.to_string(), profile);
        self
    }
}

#[cfg(test)]
impl TokenVerifier for FakeVerifier {
    fn ready(&self) -> bool {
        self.ready
    }

    fn verify<'a>(&'a self, id_token: &'a str) -> BoxFuture<'a, AppResult<ExternalProfile>> {
        Box::pin(async move {
            if !self.ready {
                return Err(unavailable());
            }
            self.profiles
                .get(id_token)
                .cloned()
                .ok_or(AppError::Unauthorized)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use jsonwebtoken::{EncodingKey, Header, encode};
    use serde_json::{Value, json};
    use std::sync::Mutex;

    const PROJECT: &str = "demo-proj";
    const KID: &str = "kid-1";
    /// 测试专用的 2048 位 RSA 私钥（PKCS#1 DER），只用来在测试里给假 token 签名，不对应任何真实服务。
    const PRIVATE_DER: &[u8] = include_bytes!("testdata/test_rsa_private.der");
    const N: &str = include_str!("testdata/test_rsa_n.txt");

    fn jwk(kid: &str) -> Jwk {
        Jwk {
            kid: kid.into(),
            n: N.into(),
            e: "AQAB".into(),
        }
    }

    fn verifier_with(jwks: Vec<Jwk>, ttl: Duration) -> FirebaseVerifier {
        let path = std::env::temp_dir()
            .join(format!("ch-fb-{}", uuid::Uuid::new_v4()))
            .join("keys.json");
        let store = Arc::new(KeyStore::load(path));
        assert!(store.store(jwks, ttl));
        FirebaseVerifier {
            project_id: PROJECT.into(),
            store,
        }
    }

    fn verifier() -> FirebaseVerifier {
        verifier_with(vec![jwk(KID)], DEFAULT_TTL)
    }

    fn claims() -> Value {
        let now = now_secs();
        json!({
            "iss": format!("https://securetoken.google.com/{PROJECT}"),
            "aud": PROJECT,
            "sub": "uid-1",
            "iat": now - 10,
            "exp": now + 3600,
            "email": "alice@gmail.com",
            "email_verified": true,
            "name": "Alice",
            "firebase": { "sign_in_provider": "google.com" },
        })
    }

    fn sign_with(kid: &str, claims: &Value) -> String {
        let mut h = Header::new(Algorithm::RS256);
        h.kid = Some(kid.into());
        encode(&h, claims, &EncodingKey::from_rsa_der(PRIVATE_DER)).unwrap()
    }

    fn sign(claims: &Value) -> String {
        sign_with(KID, claims)
    }

    fn with(mut c: Value, key: &str, val: Value) -> Value {
        c[key] = val;
        c
    }

    #[test]
    fn valid_token_yields_profile() {
        let p = verifier().verify_at(&sign(&claims()), now_secs()).unwrap();
        assert_eq!(p.subject, "uid-1");
        assert_eq!(p.email.as_deref(), Some("alice@gmail.com"));
        assert!(p.email_verified);
        assert_eq!(p.name.as_deref(), Some("Alice"));
    }

    #[test]
    fn expired_token_is_rejected() {
        let now = now_secs();
        let t = sign(&with(claims(), "exp", json!(now - 3600)));
        assert!(matches!(
            verifier().verify_at(&t, now),
            Err(AppError::Unauthorized)
        ));
    }

    #[test]
    fn wrong_audience_and_issuer_are_rejected() {
        let v = verifier();
        for (k, val) in [
            ("aud", json!("other-proj")),
            ("iss", json!("https://securetoken.google.com/other-proj")),
            ("iss", json!("https://accounts.google.com")),
        ] {
            let t = sign(&with(claims(), k, val));
            assert!(
                matches!(v.verify_at(&t, now_secs()), Err(AppError::Unauthorized)),
                "{k}"
            );
        }
    }

    #[test]
    fn missing_or_empty_subject_is_rejected() {
        let v = verifier();
        let mut no_sub = claims();
        no_sub.as_object_mut().unwrap().remove("sub");
        for c in [no_sub, with(claims(), "sub", json!(" "))] {
            assert!(matches!(
                v.verify_at(&sign(&c), now_secs()),
                Err(AppError::Unauthorized)
            ));
        }
    }

    #[test]
    fn unverified_email_is_reported_unverified() {
        let t = sign(&with(claims(), "email_verified", json!(false)));
        let p = verifier().verify_at(&t, now_secs()).unwrap();
        assert!(!p.email_verified);
        let mut c = claims();
        c.as_object_mut().unwrap().remove("email_verified");
        let p = verifier().verify_at(&sign(&c), now_secs()).unwrap();
        assert!(!p.email_verified);
    }

    #[test]
    fn non_google_sign_in_provider_is_rejected() {
        let c = with(
            claims(),
            "firebase",
            json!({ "sign_in_provider": "password" }),
        );
        assert!(matches!(
            verifier().verify_at(&sign(&c), now_secs()),
            Err(AppError::Unauthorized)
        ));
    }

    #[test]
    fn future_iat_is_rejected() {
        let c = with(claims(), "iat", json!(now_secs() + 3600));
        assert!(matches!(
            verifier().verify_at(&sign(&c), now_secs()),
            Err(AppError::Unauthorized)
        ));
    }

    #[test]
    fn bad_signature_unknown_kid_and_wrong_alg_are_rejected() {
        let v = verifier();
        // 内容被改：签名不再匹配。
        let t = sign(&claims());
        let mut parts: Vec<&str> = t.split('.').collect();
        let forged = base64_url(json!(with(claims(), "sub", json!("uid-2"))).to_string());
        parts[1] = &forged;
        assert!(matches!(
            v.verify_at(&parts.join("."), now_secs()),
            Err(AppError::Unauthorized)
        ));
        // 未知 kid。
        assert!(matches!(
            v.verify_at(&sign_with("nope", &claims()), now_secs()),
            Err(AppError::Unauthorized)
        ));
        // HS256 冒充（用公钥做 HMAC 密钥的经典攻击）。
        let mut h = Header::new(Algorithm::HS256);
        h.kid = Some(KID.into());
        let hs = encode(&h, &claims(), &EncodingKey::from_secret(N.as_bytes())).unwrap();
        assert!(matches!(
            v.verify_at(&hs, now_secs()),
            Err(AppError::Unauthorized)
        ));
        // 不是 JWT。
        assert!(matches!(
            v.verify_at("garbage", now_secs()),
            Err(AppError::Unauthorized)
        ));
    }

    fn base64_url(s: String) -> String {
        use base64::Engine;
        base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(s)
    }

    #[test]
    fn expired_key_cache_makes_sign_in_unavailable() {
        let v = verifier();
        let far = now_secs() + 2 * MAX_TTL.as_secs();
        assert!(!v.store.fresh(far));
        match v.verify_at(&sign(&claims()), far) {
            Err(AppError::Coded(StatusCode::SERVICE_UNAVAILABLE, "SIGNIN_UNAVAILABLE", _)) => {}
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn max_age_is_parsed() {
        assert_eq!(
            parse_max_age("public, max-age=19845, must-revalidate"),
            Some(Duration::from_secs(19845))
        );
        assert_eq!(parse_max_age("no-store"), None);
    }

    struct FakeFetcher {
        responses: Mutex<Vec<Fetched>>,
    }

    impl KeyFetcher for FakeFetcher {
        fn fetch(&self) -> BoxFuture<'_, Fetched> {
            Box::pin(async move { self.responses.lock().unwrap().remove(0) })
        }
    }

    #[tokio::test]
    async fn refresh_caches_to_disk_and_failure_backs_off() {
        let path = std::env::temp_dir()
            .join(format!("ch-fb-{}", uuid::Uuid::new_v4()))
            .join("keys.json");
        let store = KeyStore::load(path.clone());
        assert!(!store.fresh(now_secs()), "no cache yet");
        let fetcher = FakeFetcher {
            responses: Mutex::new(vec![
                Err("offline".into()),
                Err("offline".into()),
                Ok((vec![jwk(KID)], Duration::from_secs(3600))),
            ]),
        };
        let mut retry = RETRY_MIN;
        assert_eq!(refresh_once(&store, &fetcher, &mut retry).await, RETRY_MIN);
        assert_eq!(
            refresh_once(&store, &fetcher, &mut retry).await,
            RETRY_MIN * 2
        );
        assert!(!store.fresh(now_secs()));

        let wait = refresh_once(&store, &fetcher, &mut retry).await;
        assert!(store.fresh(now_secs()));
        assert!(wait > Duration::from_secs(2000) && wait <= Duration::from_secs(2700));
        assert_eq!(retry, RETRY_MIN, "success resets the back-off");

        // 重启（新进程）：不联网也能从磁盘缓存恢复。
        let restarted = KeyStore::load(path);
        assert!(restarted.fresh(now_secs()));
        assert!(restarted.key(KID, now_secs()).is_some());
    }

    #[tokio::test]
    async fn response_without_usable_keys_is_a_failure() {
        let store =
            KeyStore::load(std::env::temp_dir().join(format!("ch-fb-{}", uuid::Uuid::new_v4())));
        let bad = Jwk {
            kid: "x".into(),
            n: "!!".into(),
            e: "AQAB".into(),
        };
        let fetcher = FakeFetcher {
            responses: Mutex::new(vec![Ok((vec![bad], DEFAULT_TTL))]),
        };
        let mut retry = RETRY_MIN;
        refresh_once(&store, &fetcher, &mut retry).await;
        assert!(!store.fresh(now_secs()));
    }

    #[test]
    fn auth_status_follows_configuration_and_keys() {
        assert_eq!(FirebaseAuth::off().status(), Status::Off);
        assert!(matches!(
            FirebaseAuth::off().web_config(),
            Err(AppError::NotFound)
        ));
        let cfg = FirebaseConfig {
            project_id: PROJECT.into(),
            api_key: "k".into(),
            auth_domain: "d".into(),
            app_id: "a".into(),
            keys_url: "http://unused".into(),
        };
        let down = FirebaseAuth::new(cfg.clone(), Arc::new(FakeVerifier::new(false)));
        assert_eq!(down.status(), Status::Unavailable);
        let up = FirebaseAuth::new(cfg, Arc::new(FakeVerifier::new(true)));
        assert_eq!(up.status(), Status::Available);
        assert_eq!(up.web_config().unwrap().project_id, PROJECT);
    }
}

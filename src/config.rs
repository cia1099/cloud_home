use std::path::PathBuf;

/// 注册的滥用限制（注册模式本身存数据库，见 `registration_service`）。
#[derive(Debug, Clone, Copy)]
pub struct RegistrationPolicy {
    /// 同一来源 IP 每小时最多提交的注册数（仅 approval 模式）。
    pub rate_per_ip_per_hour: i64,
    /// pending 账户总数上限，超出返回 429（仅 approval 模式）。
    pub pending_max: i64,
    /// 被拒绝的标识在此天数内不得重新注册。
    /// pending 超过此天数自动拒绝。
    pub pending_expire_days: i64,
}

/// 聊天提供方（`CHAT_PROVIDER`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChatProviderKind {
    /// 不接聊天：审批只走 `/admin/*` 端点。
    None,
    Telegram,
    /// LINE 官方账号：经本仓库的长轮询中继收事件（`relay/line/`），直接调 LINE Messaging API 发消息。
    Line,
}

impl ChatProviderKind {
    /// 配对身份与审计里使用的提供方名。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::None => "none",
            Self::Telegram => "telegram",
            Self::Line => "line",
        }
    }
}

impl std::str::FromStr for ChatProviderKind {
    type Err = anyhow::Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_ascii_lowercase().as_str() {
            "none" => Ok(Self::None),
            "telegram" => Ok(Self::Telegram),
            "line" => Ok(Self::Line),
            other => anyhow::bail!("CHAT_PROVIDER 只能是 none|telegram|line，收到 {other:?}"),
        }
    }
}

/// 机器人消息语言（`CHAT_LANGUAGE`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChatLanguage {
    En,
    ZhHans,
    ZhHant,
}

impl std::str::FromStr for ChatLanguage {
    type Err = anyhow::Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_ascii_lowercase().as_str() {
            "en" => Ok(Self::En),
            "zh-hans" => Ok(Self::ZhHans),
            "zh-hant" => Ok(Self::ZhHant),
            other => anyhow::bail!("CHAT_LANGUAGE 只能是 en|zh-Hans|zh-Hant，收到 {other:?}"),
        }
    }
}

/// 日志消息语言（`LOG_LANGUAGE`）：只影响人类可读的 `message`，
/// `event` / `target` / `level` / `result` 与其余字段恒为英文。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogLanguage {
    En,
    ZhCn,
}

impl std::str::FromStr for LogLanguage {
    type Err = anyhow::Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_ascii_lowercase().as_str() {
            "en" => Ok(Self::En),
            "zh-cn" => Ok(Self::ZhCn),
            other => anyhow::bail!("LOG_LANGUAGE 只能是 en|zh-CN，收到 {other:?}"),
        }
    }
}

/// 聊天告警开关与阈值（R-065）。四类告警各有独立开关，默认全开。
#[derive(Debug, Clone, Copy)]
pub struct AlertConfig {
    /// 发现新版本（带「安装」按钮）。
    pub update: bool,
    /// 数据盘被拔出 / 重新接上。
    pub drive: bool,
    /// 数据盘剩余空间过低。
    pub disk: bool,
    /// 管理端点口令反复验证失败。
    pub admin_auth: bool,
    /// 剩余空间低于该百分比即告警。
    pub disk_free_percent: u64,
}

impl Default for AlertConfig {
    fn default() -> Self {
        Self {
            update: true,
            drive: true,
            disk: true,
            admin_auth: true,
            disk_free_percent: 10,
        }
    }
}

impl AlertConfig {
    fn from_env() -> anyhow::Result<Self> {
        let d = Self::default();
        let disk_free_percent = env_parse("CHAT_ALERT_DISK_FREE_PERCENT", d.disk_free_percent)?;
        if !(1..=99).contains(&disk_free_percent) {
            anyhow::bail!("CHAT_ALERT_DISK_FREE_PERCENT 必须在 1..=99 之间");
        }
        Ok(Self {
            update: env_parse("CHAT_ALERT_UPDATE", d.update)?,
            drive: env_parse("CHAT_ALERT_DRIVE", d.drive)?,
            disk: env_parse("CHAT_ALERT_DISK", d.disk)?,
            admin_auth: env_parse("CHAT_ALERT_ADMIN_AUTH", d.admin_auth)?,
            disk_free_percent,
        })
    }
}

/// Firebase 项目的公开配置（都不是密钥；设备上不存放任何 provider 密钥）。
#[derive(Clone, Debug)]
pub struct FirebaseConfig {
    pub project_id: String,
    pub api_key: String,
    pub auth_domain: String,
    pub app_id: String,
    /// Google 签名公钥（JWK）的地址；默认是 Google 官方地址，可指向镜像。
    pub keys_url: String,
}

const DEFAULT_FIREBASE_KEYS_URL: &str =
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

impl FirebaseConfig {
    /// 四个值都没设 → `None`；只设了一部分 → 启动报错（避免静默地没开启）。
    fn from_env() -> anyhow::Result<Option<Self>> {
        const KEYS: [&str; 4] = [
            "FIREBASE_PROJECT_ID",
            "FIREBASE_API_KEY",
            "FIREBASE_AUTH_DOMAIN",
            "FIREBASE_APP_ID",
        ];
        let get = |k: &str| {
            std::env::var(k)
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        let vals: Vec<Option<String>> = KEYS.iter().map(|k| get(k)).collect();
        if vals.iter().all(Option::is_none) {
            return Ok(None);
        }
        if let Some(i) = vals.iter().position(Option::is_none) {
            anyhow::bail!(
                "Firebase 配置不完整：缺少 {}（四个 FIREBASE_* 要么全设、要么全不设）",
                KEYS[i]
            );
        }
        let mut it = vals.into_iter().flatten();
        Ok(Some(Self {
            project_id: it.next().unwrap(),
            api_key: it.next().unwrap(),
            auth_domain: it.next().unwrap(),
            app_id: it.next().unwrap(),
            keys_url: get("FIREBASE_KEYS_URL").unwrap_or_else(|| DEFAULT_FIREBASE_KEYS_URL.into()),
        }))
    }
}

/// LINE 长轮询中继（`relay/line/`）的地址与盒子密钥。密钥是机密：`Debug` 脱敏，且绝不写日志。
#[derive(Clone)]
pub struct RelayConfig {
    pub url: String,
    pub key: String,
}

impl std::fmt::Debug for RelayConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("RelayConfig")
            .field("url", &self.url)
            .field("key", &"<redacted>")
            .finish()
    }
}

/// 聊天集成配置。机器人令牌是密钥：`Debug` 脱敏，且绝不写日志。
#[derive(Clone)]
pub struct ChatConfig {
    pub provider: ChatProviderKind,
    /// Telegram 机器人令牌 / LINE channel access token（`CHAT_BOT_TOKEN`，按 `provider` 解释）。
    pub bot_token: Option<String>,
    /// 仅 `line`：中继地址与盒子密钥。
    pub relay: Option<RelayConfig>,
    pub language: ChatLanguage,
    /// 发给聊天提供方的邮箱 / 手机号是否打码（默认是）。
    pub mask_identifiers: bool,
    pub alerts: AlertConfig,
}

impl std::fmt::Debug for ChatConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ChatConfig")
            .field("provider", &self.provider)
            .field("bot_token", &self.bot_token.as_ref().map(|_| "<redacted>"))
            .field("relay", &self.relay)
            .field("language", &self.language)
            .field("mask_identifiers", &self.mask_identifiers)
            .field("alerts", &self.alerts)
            .finish()
    }
}

impl ChatConfig {
    fn from_env() -> anyhow::Result<Self> {
        let provider: ChatProviderKind = env_or("CHAT_PROVIDER", "none").parse()?;
        let bot_token = std::env::var("CHAT_BOT_TOKEN")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        if provider == ChatProviderKind::Telegram && bot_token.is_none() {
            anyhow::bail!("CHAT_PROVIDER=telegram 需要设置 CHAT_BOT_TOKEN");
        }
        let relay = if provider == ChatProviderKind::Line {
            let get = |k: &str| {
                std::env::var(k)
                    .ok()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
            };
            let (Some(_), Some(url), Some(key)) = (
                bot_token.as_ref(),
                get("CHAT_LINE_RELAY_URL"),
                get("CHAT_LINE_RELAY_KEY"),
            ) else {
                anyhow::bail!(
                    "CHAT_PROVIDER=line 需要设置 CHAT_BOT_TOKEN（LINE channel access token）、\
                     CHAT_LINE_RELAY_URL 与 CHAT_LINE_RELAY_KEY"
                );
            };
            Some(RelayConfig {
                url: url.trim_end_matches('/').to_string(),
                key,
            })
        } else {
            None
        };
        Ok(Self {
            provider,
            bot_token,
            relay,
            language: env_or("CHAT_LANGUAGE", "en").parse()?,
            mask_identifiers: env_parse("CHAT_MASK_IDENTIFIERS", true)?,
            alerts: AlertConfig::from_env()?,
        })
    }
}

/// 全局配置，从 .env / 环境变量加载。
///
/// 注意：`DATABASE_URL` 不在此处，它由程序在运行时根据侦测到的硬盘路径构造。
///
/// 刻意不 `#[derive(Debug)]`——`jwt_secret` 是明文密钥，手写 Debug 将其脱敏，
/// 杜绝整体 `{:?}` 打印时泄露。
#[derive(Clone)]
pub struct Config {
    pub server_host: String,
    pub server_port: u16,
    /// macOS 专用的挂载扫描根目录（Linux 自动扫描 /media 与 /run/media）。
    pub volumes_watch_path: PathBuf,
    /// 硬盘上存放数据的目录名。
    pub drive_data_dir: String,
    pub jwt_secret: String,
    pub jwt_expires_in_hours: i64,
    pub max_upload_size_mb: u64,
    pub trash_retention_days: i64,
    pub trash_cleanup_interval_hours: u64,
    pub cors_allowed_origins: Vec<String>,
    pub public_base_url: String,
    /// 日志文件目录（本地磁盘，非外接硬盘——硬盘卸载正是最需要记录的时刻）。
    pub log_dir: PathBuf,
    /// 控制台日志格式：`pretty`（默认，人类可读）或 `json`。文件恒为 JSON。
    pub log_format: String,
    /// 日志消息语言：`en`（默认）或 `zh-CN`。
    pub log_language: LogLanguage,
    /// 是否写日志文件。
    pub log_file_enabled: bool,
    /// 单个日志文件大小上限（MB），超过即滚动。
    pub log_max_size_mb: u64,
    /// 是否信任反向代理的 `X-Forwarded-For` / `X-Real-IP`（默认 false，防伪造）。
    pub trust_proxy_headers: bool,
    /// 运维端点（删除 / 还原账户）的共享口令。未设置即关闭这些端点。
    pub admin_password: Option<String>,
    /// Google 登录（Firebase）。四个公开值都设置才启用；`None` 即功能关闭。
    pub firebase: Option<FirebaseConfig>,
    /// 在线更新：manual（人点安装）| auto（时间窗内空闲时自动装）。
    pub update_mode: crate::update::settings::Mode,
    /// 自动安装的时间窗（本地时间）`HH:MM-HH:MM`。
    pub update_window: String,
    /// stable（仅正式版）| beta（含 rc 预发布）。
    pub update_channel: crate::update::settings::Channel,
    pub update_check_interval_hours: u64,
    /// 安装根目录（含 versions/、current 符号链接）。`current` 不是符号链接时更新器禁用。
    pub update_root: PathBuf,
    /// 覆盖清单所在 URL 前缀——仅供测试用本地镜像，生产不要设置。
    pub update_base_url: Option<String>,
    /// 手动指定的 ffmpeg 路径（`FFMPEG_PATH`）；未设置则自动侦测。
    pub ffmpeg_path: Option<PathBuf>,
    /// 按需把浏览器放不了的视频转成 H.264/AAC（`TRANSCODE_ENABLED`，默认关）。
    pub transcode_enabled: bool,
    /// 同时转码的任务数上限（`TRANSCODE_MAX_JOBS`，默认 1，范围 1–4）。
    pub transcode_max_jobs: usize,
    /// 注册模式与限流。
    pub registration: RegistrationPolicy,
    /// 管理员聊天集成。
    pub chat: ChatConfig,
    /// 地图服务商（`MAPS_*`，可选）。
    pub maps: crate::maps::MapsConfig,
}

impl std::fmt::Debug for Config {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Config")
            .field("server_host", &self.server_host)
            .field("server_port", &self.server_port)
            .field("volumes_watch_path", &self.volumes_watch_path)
            .field("drive_data_dir", &self.drive_data_dir)
            .field("jwt_secret", &"<redacted>")
            .field("jwt_expires_in_hours", &self.jwt_expires_in_hours)
            .field("max_upload_size_mb", &self.max_upload_size_mb)
            .field("trash_retention_days", &self.trash_retention_days)
            .field(
                "trash_cleanup_interval_hours",
                &self.trash_cleanup_interval_hours,
            )
            .field("cors_allowed_origins", &self.cors_allowed_origins)
            .field("public_base_url", &self.public_base_url)
            .field("log_dir", &self.log_dir)
            .field("log_format", &self.log_format)
            .field("log_language", &self.log_language)
            .field("log_file_enabled", &self.log_file_enabled)
            .field("log_max_size_mb", &self.log_max_size_mb)
            .field("trust_proxy_headers", &self.trust_proxy_headers)
            .field(
                "admin_password",
                &self.admin_password.as_ref().map(|_| "<redacted>"),
            )
            .field(
                "firebase_project",
                &self.firebase.as_ref().map(|f| &f.project_id),
            )
            .field("update_mode", &self.update_mode)
            .field("update_window", &self.update_window)
            .field("update_channel", &self.update_channel)
            .field(
                "update_check_interval_hours",
                &self.update_check_interval_hours,
            )
            .field("update_root", &self.update_root)
            .field("update_base_url", &self.update_base_url)
            .field("ffmpeg_path", &self.ffmpeg_path)
            .field("transcode_enabled", &self.transcode_enabled)
            .field("transcode_max_jobs", &self.transcode_max_jobs)
            .field("registration", &self.registration)
            .field("chat", &self.chat)
            .finish()
    }
}

impl Config {
    /// 从环境变量加载配置，缺省值与 spec/backend.md 保持一致。
    pub fn from_env() -> anyhow::Result<Self> {
        // .env 缺失不视为错误（生产可用真实环境变量）。
        let _ = dotenvy::dotenv();

        Ok(Self {
            server_host: env_or("SERVER_HOST", "127.0.0.1"),
            server_port: env_parse("SERVER_PORT", 8080)?,
            volumes_watch_path: PathBuf::from(env_or("VOLUMES_WATCH_PATH", "/Volumes")),
            drive_data_dir: env_or("DRIVE_DATA_DIR", "cloud_home_data"),
            jwt_secret: std::env::var("JWT_SECRET")
                .map_err(|_| anyhow::anyhow!("JWT_SECRET 必须设置"))?,
            jwt_expires_in_hours: env_parse("JWT_EXPIRES_IN_HOURS", 168)?,
            max_upload_size_mb: env_parse("MAX_UPLOAD_SIZE_MB", 4096)?,
            trash_retention_days: env_parse("TRASH_RETENTION_DAYS", 7)?,
            trash_cleanup_interval_hours: env_parse("TRASH_CLEANUP_INTERVAL_HOURS", 1)?,
            cors_allowed_origins: env_or("CORS_ALLOWED_ORIGINS", "http://localhost:3000")
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect(),
            public_base_url: env_or("PUBLIC_BASE_URL", "http://localhost:8080"),
            log_dir: PathBuf::from(env_or("LOG_DIR", "./logs")),
            log_format: env_or("LOG_FORMAT", "pretty"),
            log_language: env_or("LOG_LANGUAGE", "en").parse()?,
            log_file_enabled: env_parse("LOG_FILE_ENABLED", true)?,
            log_max_size_mb: env_parse("LOG_MAX_SIZE_MB", 1)?,
            trust_proxy_headers: env_parse("TRUST_PROXY_HEADERS", false)?,
            admin_password: std::env::var("ADMIN_PASSWORD")
                .ok()
                .filter(|s| !s.trim().is_empty()),
            firebase: FirebaseConfig::from_env()?,
            update_mode: env_or("UPDATE_MODE", "manual").parse()?,
            update_window: {
                let w = env_or("UPDATE_WINDOW", "03:00-05:00");
                crate::update::settings::Window::parse(&w)
                    .map_err(|e| anyhow::anyhow!("UPDATE_WINDOW 无效: {e}"))?;
                w
            },
            update_channel: env_or("UPDATE_CHANNEL", "stable").parse()?,
            update_check_interval_hours: env_parse("UPDATE_CHECK_INTERVAL_HOURS", 6)?,
            update_root: PathBuf::from(env_or("UPDATE_ROOT", "/opt/cloud_home")),
            update_base_url: std::env::var("UPDATE_BASE_URL")
                .ok()
                .filter(|s| !s.trim().is_empty()),
            ffmpeg_path: std::env::var_os("FFMPEG_PATH")
                .filter(|s| !s.is_empty())
                .map(PathBuf::from),
            transcode_enabled: env_parse("TRANSCODE_ENABLED", false)?,
            transcode_max_jobs: env_parse::<usize>("TRANSCODE_MAX_JOBS", 1)?.clamp(1, 4),
            registration: RegistrationPolicy {
                rate_per_ip_per_hour: env_parse("REGISTER_RATE_PER_IP_PER_HOUR", 5)?,
                pending_max: env_parse("PENDING_MAX", 20)?,
                pending_expire_days: env_parse("PENDING_EXPIRE_DAYS", 14)?,
            },
            chat: ChatConfig::from_env()?,
            maps: crate::maps::MapsConfig::from_env(),
        })
    }

    /// 上传大小上限（字节）。
    pub fn max_upload_size_bytes(&self) -> usize {
        (self.max_upload_size_mb * 1024 * 1024) as usize
    }
}

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

fn env_parse<T>(key: &str, default: T) -> anyhow::Result<T>
where
    T: std::str::FromStr,
    T::Err: std::fmt::Display,
{
    match std::env::var(key) {
        Ok(v) => v
            .parse::<T>()
            .map_err(|e| anyhow::anyhow!("环境变量 {key} 解析失败: {e}")),
        Err(_) => Ok(default),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chat_config_debug_redacts_the_bot_token() {
        let cfg = ChatConfig {
            provider: ChatProviderKind::Telegram,
            bot_token: Some("123456:SECRET-TOKEN".into()),
            relay: Some(RelayConfig {
                url: "https://relay.example".into(),
                key: "RELAY-SECRET".into(),
            }),
            language: ChatLanguage::En,
            mask_identifiers: true,
            alerts: AlertConfig::default(),
        };
        let shown = format!("{cfg:?}");
        assert!(!shown.contains("SECRET-TOKEN"), "{shown}");
        assert!(!shown.contains("RELAY-SECRET"), "{shown}");
        assert!(shown.contains("<redacted>"));
    }

    #[test]
    fn chat_enums_parse() {
        assert_eq!(
            "telegram".parse::<ChatProviderKind>().unwrap(),
            ChatProviderKind::Telegram
        );
        assert_eq!(
            "LINE".parse::<ChatProviderKind>().unwrap(),
            ChatProviderKind::Line
        );
        assert!("signal".parse::<ChatProviderKind>().is_err());
        assert_eq!(
            "zh-Hant".parse::<ChatLanguage>().unwrap(),
            ChatLanguage::ZhHant
        );
        assert!("fr".parse::<ChatLanguage>().is_err());
    }

    #[test]
    fn log_language_parses() {
        assert_eq!("en".parse::<LogLanguage>().unwrap(), LogLanguage::En);
        assert_eq!("zh-CN".parse::<LogLanguage>().unwrap(), LogLanguage::ZhCn);
        assert!("zh-TW".parse::<LogLanguage>().is_err());
    }
}

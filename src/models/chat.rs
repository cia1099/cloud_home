//! 管理员聊天集成的 API 数据结构。
//!
//! 所有聊天应用（Telegram、LINE）同时运行：状态、配对、绑定与解除都按应用（`app`）区分。

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// 聊天应用。每个应用在自己的密钥配好时启用，互不影响。
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    Hash,
    PartialOrd,
    Ord,
    Serialize,
    Deserialize,
    ToSchema,
    sqlx::Type,
)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum ChatApp {
    Telegram,
    /// LINE 官方账号：经本仓库的长轮询中继收事件（`relay/line/`），直接调 LINE Messaging API 发消息。
    Line,
}

impl ChatApp {
    /// 全部已知的应用（状态端点按这个顺序列出）。
    pub const ALL: [ChatApp; 2] = [ChatApp::Telegram, ChatApp::Line];

    /// 数据库、审计与 API 里使用的应用名。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Telegram => "telegram",
            Self::Line => "line",
        }
    }
}

impl std::str::FromStr for ChatApp {
    type Err = anyhow::Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_ascii_lowercase().as_str() {
            "telegram" => Ok(Self::Telegram),
            "line" => Ok(Self::Line),
            other => anyhow::bail!("聊天应用只能是 telegram|line，收到 {other:?}"),
        }
    }
}

/// 请求体：指明是哪个聊天应用。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChatAppRequest {
    pub app: ChatApp,
}

/// 新签发的一次性配对码。
#[derive(Debug, Serialize, ToSchema)]
pub struct PairingResponse {
    /// 这个码是给哪个应用的：在别的应用里发 `/pair <code>` 不会配对。
    pub app: ChatApp,
    /// 8 位配对码；管理员在该应用的聊天里发 `/pair <code>`。只显示这一次，库里只存哈希。
    pub code: String,
    pub expires_at: String,
    /// 机器人 / 官方账号的用户名（不含 `@`）；暂时查不到时为 null。
    pub bot_username: Option<String>,
    /// 仅 LINE：加好友链接（二维码用）；Telegram 为 null。
    pub friend_link: Option<String>,
    /// 仅 LINE：预填 `/pair <code>` 的发消息链接（手机上的一键按钮）；Telegram 为 null（手动发 `/pair <code>`）。
    pub link: Option<String>,
}

/// 一位已配对的管理员。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatAdminItem {
    pub id: String,
    pub label: String,
    /// 脱敏名称（只留第一个字符，如 `M***`）。
    pub masked_name: String,
    pub paired_at: String,
    /// 提供方告知这位管理员收不到消息（机器人被屏蔽等）：已停止向其发送，对方再给机器人发消息即自动清除。
    pub unreachable: bool,
}

/// 聊天服务当前的健康状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ChatState {
    /// 这个应用没有启用（它的密钥没配）：不收不发，已有的绑定保留在库里。
    Off,
    Ok,
    /// 提供方拒绝了机器人凭据（令牌被撤销等）：已停止正常轮询并暂停发送队列，每 15 分钟重新核对一次。
    CredentialsRejected,
    /// 网络 / 超时 / 5xx / 限流等暂时性故障，正在退避重试。
    TemporaryFailure,
}

/// 每月消息额度的状态（仅 LINE）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum QuotaState {
    /// 读到了上限与已用数。
    Known,
    /// 还没读到、或读数太旧（盒子读不到 LINE）：不影响发送。
    Unavailable,
    /// 没有每月上限（付费方案）。
    Unlimited,
}

/// 每月消息额度（`GET /admin/chat` 的 `quota`；Telegram 没有额度，整个字段为 null）。
/// 阈值由服务器按家庭大小算出（见 `chat/quota.rs`），页面只显示这里给出的数。
#[derive(Debug, Serialize, ToSchema)]
pub struct QuotaStatus {
    pub state: QuotaState,
    /// 每月上限；`unlimited` / `unavailable` 时为 null。
    pub limit: Option<i64>,
    /// 本月已用（含盒子自己两次读取之间发出的）；`unavailable` 时为 null。
    pub used: Option<i64>,
    /// 剩余条数（上限减已用，不小于 0）；仅 `known`。
    pub remaining: Option<i64>,
    /// 已用到这个数时给成员发一次提醒、页面变「快用完」（上限的 80%）；仅 `known`。
    pub warn_at: Option<i64>,
    /// 已用到这个数（上限减 `reserve`）时暂停提醒与新登录提醒，只给批准请求和重设链接留着；仅 `known`。
    pub reserve_at: Option<i64>,
    /// 留给批准请求和重设链接的条数：每位绑定了 LINE 的成员 2 条，至少 5 条，最多上限的 10%；仅 `known`。
    pub reserve: Option<i64>,
    /// 额度重置日（下个月 1 日，LINE 按日本标准时间划分月份），`YYYY-MM-DD`。
    pub resets_at: String,
    /// 最近一次成功读取的时间（RFC3339）；还没读到为 null。
    pub updated_at: Option<String>,
}

/// 成员页额度提示的程度（`GET /me/chat` 的 `quota_warning.level`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum QuotaWarningLevel {
    /// 用到提醒线、还没到预留线：提醒和登录提醒快要暂停。
    Low,
    /// 用到预留线、还没用满：提醒和登录提醒已暂停，只剩批准请求和重设链接。
    ReserveOnly,
    /// 本月额度用完：LINE 上批准新设备和重设密码要等到重置日。
    UsedUp,
}

/// 成员页的额度提示（`GET /me/chat` 里 LINE 一项的 `quota_warning`）。
#[derive(Debug, Serialize, ToSchema)]
pub struct QuotaWarning {
    pub level: QuotaWarningLevel,
    /// 额度重置日，`YYYY-MM-DD`。
    pub resets_at: String,
}

/// 一个聊天应用的状态（`GET /admin/chat` 的 `apps` 里每个应用一项）。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatAppStatus {
    pub app: ChatApp,
    /// 这个应用的密钥是否配好（启用）。关掉的应用 `state` 为 `off`，不收不发，但已配对 / 已绑定的聊天仍然列出。
    pub enabled: bool,
    pub state: ChatState,
    /// 当前非 `ok` 状态开始的时间（RFC3339）；`off` / `ok` 时为 null。
    pub state_since: Option<String>,
    /// 最近一次拉取更新是否成功（未启用恒为 false）。
    pub connected: bool,
    /// 机器人 / 官方账号的用户名（不含 `@`）；还没取到或未启用为 null。
    pub bot_username: Option<String>,
    /// 机器人 / 官方账号的展示名；还没取到或未启用为 null。
    pub agent_name: Option<String>,
    /// 盒子最近一次与这个应用通信（轮询、核对凭据）的时间（RFC3339）；还没通信过为 null。
    pub last_checked_at: Option<String>,
    /// 每月消息额度；只有 LINE 有，其余为 null。
    pub quota: Option<QuotaStatus>,
    /// 在这个应用里已绑定聊天的成员数。
    pub members_connected: i64,
    /// 在这个应用里聊天被标记为收不到消息的成员（账户显示名，管理员在账户列表里本来就看得到）。
    pub unreachable_members: Vec<String>,
    /// 在这个应用里已配对的管理员。
    pub admins: Vec<ChatAdminItem>,
}

/// 聊天集成状态：每个已知应用一项，同时运行。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatStatusResponse {
    /// 可用成员总数（已批准、启用、未删除的账户）；各应用的 `members_connected` 都与它比。
    pub members_total: i64,
    /// 固定按 `telegram`、`line` 的顺序，未启用的应用也在里面（`enabled: false`）。
    pub apps: Vec<ChatAppStatus>,
}

/// 取消配对的结果。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatUnpairResponse {
    pub id: String,
    pub app: ChatApp,
    pub label: String,
}

/// 成员聊天绑定码（`POST /me/chat/link`）。
#[derive(Debug, Serialize, ToSchema)]
pub struct MemberLinkResponse {
    /// 这个码是给哪个应用的：在别的应用里发它不会绑定。
    pub app: ChatApp,
    /// 机器人 / 官方账号的用户名（不含 `@`；LINE 是 basic id）。
    pub bot_username: String,
    /// 8 位一次性绑定码，只显示这一次。
    pub code: String,
    /// 主深链，UI 渲染为按钮：Telegram 是 `https://t.me/<bot>?start=<code>`（一步完成）；
    /// LINE 是 `https://line.me/R/oaMessage/@<id>/?<code>`（预填绑定码的发消息链接，第二步）。
    pub link: String,
    /// 仅 LINE：加好友链接 `https://line.me/R/ti/p/@<id>`（第一步，二维码）；Telegram 为 null。
    pub friend_link: Option<String>,
    pub expires_at: String,
}

/// 绑定码发出后、绑定完成前所处的阶段（`GET /me/chat` 的 `stage`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum LinkStage {
    /// 要先加好友（仅 LINE），还没收到加好友事件。
    AwaitingFriend,
    /// 等对方在聊天里发出绑定码（LINE：好友已加；Telegram：直接是这一步）。
    AwaitingCode,
    /// 码被发出过，但那个聊天已绑定到别的账户：码仍有效，换一个聊天账号再发。
    ChatInUse,
}

/// 成员在一个聊天应用里的绑定状态（`GET /me/chat` 的 `apps` 里每个应用一项）。
#[derive(Debug, Serialize, ToSchema)]
pub struct MemberAppStatus {
    pub app: ChatApp,
    /// 服务端是否启用了这个应用（密钥已配）。关掉的应用不能新绑定，已有的绑定保留但收不到任何消息。
    pub enabled: bool,
    pub linked: bool,
    /// 已绑定会话的脱敏名称（如 `A***`）；未绑定为 null。
    pub chat_name: Option<String>,
    pub linked_at: Option<String>,
    /// 提供方告知该聊天收不到消息（机器人被屏蔽等）；你再给机器人发一条消息即自动恢复。未绑定为 false。
    pub unreachable: bool,
    /// 机器人 / 官方账号的用户名（不含 `@`）；还没取到或未启用为 null。
    pub bot_username: Option<String>,
    /// 机器人 / 官方账号的展示名；还没取到或未启用为 null。
    pub agent_name: Option<String>,
    /// 这个应用本身的健康：`credentials_rejected` 时页面显示「聊天已暂停」。与上面的 `unreachable`（只有这位成员收不到）互相独立。
    pub state: ChatState,
    /// 有未用的绑定码时所处的阶段；已绑定、没有码或未启用为 null。
    pub stage: Option<LinkStage>,
    /// 只有 LINE：这位成员已绑定 LINE 且本月用量到了提醒线时才有，其余为 null。
    pub quota_warning: Option<QuotaWarning>,
}

/// 成员聊天绑定状态（`GET /me/chat`）：每个已知应用一项。
#[derive(Debug, Serialize, ToSchema)]
pub struct MemberChatStatus {
    /// 固定按 `telegram`、`line` 的顺序，未启用的应用也在里面（`enabled: false`）。
    pub apps: Vec<MemberAppStatus>,
    /// 在已启用的应用里至少绑定了一个聊天，且这些聊天全都收不到消息：页面应提示「聊天收不到」，
    /// 「新设备需批准」仍然开着（批准请求发不出去，登录会被拦住）。
    pub all_unreachable: bool,
}

/// 管理员代发的一次性密码重置链接（`POST /admin/users/{id}/reset-link`）。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminResetLinkResponse {
    /// 完整链接 `<PUBLIC_BASE_URL>/reset/<token>`，只在这次响应里出现，库里只存哈希。
    pub url: String,
    pub expires_at: String,
    /// 该账户已绑定聊天且「管理员创建了链接」的提示已送达（提示里不含链接）。
    pub chat_notified: bool,
}

/// 管理员解除成员在某个聊天应用里的绑定的结果（`DELETE /admin/users/{id}/chat/{app}`）。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminChatUnlinkResponse {
    pub user_id: String,
    pub app: ChatApp,
    /// 这次真的解除了一个绑定；该账户在这个应用里本来就没有绑定时为 false（幂等）。
    pub was_linked: bool,
}

/// 账户在某个聊天应用里的绑定（管理页账户列表用）。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminUserChatLink {
    pub app: ChatApp,
    /// 该聊天被标记为不可达（对方屏蔽了机器人等）。
    pub unreachable: bool,
}

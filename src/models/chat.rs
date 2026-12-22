//! 管理员聊天集成的 API 数据结构。

use serde::Serialize;
use utoipa::ToSchema;

/// 新签发的一次性配对码。
#[derive(Debug, Serialize, ToSchema)]
pub struct PairingResponse {
    /// 8 位配对码；管理员在聊天里发 `/pair <code>`。只显示这一次，库里只存哈希。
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
    /// 未启用聊天（`CHAT_PROVIDER=none`）。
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
/// 阈值是服务器端的常量（见 `chat/quota.rs`），页面只显示这里给出的数。
#[derive(Debug, Serialize, ToSchema)]
pub struct QuotaStatus {
    pub state: QuotaState,
    /// 每月上限；`unlimited` / `unavailable` 时为 null。
    pub limit: Option<i64>,
    /// 本月已用（含盒子自己两次读取之间发出的）；`unavailable` 时为 null。
    pub used: Option<i64>,
    /// 剩余条数（上限减已用，不小于 0）；仅 `known`。
    pub remaining: Option<i64>,
    /// 已用到这个数时给管理员发一次提醒、页面变「快用完」；仅 `known`。
    pub warn_at: Option<i64>,
    /// 已用到这个数时暂停提醒与新登录提醒，只给批准请求和重设链接留着；仅 `known`。
    pub reserve_at: Option<i64>,
    /// 额度重置日（下个月 1 日，LINE 按日本标准时间划分月份），`YYYY-MM-DD`。
    pub resets_at: String,
    /// 最近一次成功读取的时间（RFC3339）；还没读到为 null。
    pub updated_at: Option<String>,
}

/// 聊天集成状态。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatStatusResponse {
    /// `none` | `telegram` | `line`。
    pub provider: String,
    /// 机器人 / 官方账号的用户名（不含 `@`）；还没取到或未启用为 null。
    pub bot_username: Option<String>,
    /// 机器人 / 官方账号的展示名；还没取到或未启用为 null。
    pub agent_name: Option<String>,
    /// 盒子最近一次与聊天服务通信（轮询、核对凭据）的时间（RFC3339）；还没通信过为 null。
    pub last_checked_at: Option<String>,
    /// 已绑定聊天的成员数 / 可用成员总数（已批准、启用、未删除的账户）。
    pub members_connected: i64,
    pub members_total: i64,
    /// 聊天被标记为收不到消息的成员（账户显示名，管理员在账户列表里本来就看得到）。
    pub unreachable_members: Vec<String>,
    /// 每月消息额度；只有 LINE 有，其余为 null。
    pub quota: Option<QuotaStatus>,
    /// 最近一次拉取更新是否成功（`provider = none` 时恒为 false）。
    pub connected: bool,
    pub state: ChatState,
    /// 当前非 `ok` 状态开始的时间（RFC3339）；`off` / `ok` 时为 null。
    pub state_since: Option<String>,
    pub admins: Vec<ChatAdminItem>,
}

/// 取消配对的结果。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatUnpairResponse {
    pub id: String,
    pub label: String,
}

/// 成员聊天绑定码（`POST /me/chat/link`）。
#[derive(Debug, Serialize, ToSchema)]
pub struct MemberLinkResponse {
    /// `telegram` | `line`。
    pub provider: String,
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

/// 成员聊天绑定状态（`GET /me/chat`）。
#[derive(Debug, Serialize, ToSchema)]
pub struct MemberChatStatus {
    /// `none` | `telegram` | `line`。
    pub provider: String,
    /// 服务端是否配置了聊天提供方（`CHAT_PROVIDER` 不是 `none`）。
    pub configured: bool,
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
    /// 聊天服务本身的健康：`credentials_rejected` 时页面显示「聊天已暂停」。与上面的 `unreachable`（只有这位成员收不到）互相独立。
    pub state: ChatState,
    /// 有未用的绑定码时所处的阶段；已绑定、没有码或未启用为 null。
    pub stage: Option<LinkStage>,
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

/// 管理员解除成员聊天绑定的结果（`DELETE /admin/users/{id}/chat`）。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminChatUnlinkResponse {
    pub user_id: String,
    /// 这次真的解除了一个绑定；该账户本来就没有绑定聊天时为 false（幂等）。
    pub was_linked: bool,
}

//! 管理员聊天集成的 API 数据结构。

use serde::Serialize;
use utoipa::ToSchema;

/// 新签发的一次性配对码。
#[derive(Debug, Serialize, ToSchema)]
pub struct PairingResponse {
    /// 8 位配对码；管理员在聊天里发 `/pair <code>`。只显示这一次，库里只存哈希。
    pub code: String,
    pub expires_at: String,
}

/// 一位已配对的管理员。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatAdminItem {
    pub id: String,
    pub label: String,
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

/// 聊天集成状态。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatStatusResponse {
    /// `none` | `telegram`。
    pub provider: String,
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

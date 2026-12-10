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
}

/// 聊天集成状态。
#[derive(Debug, Serialize, ToSchema)]
pub struct ChatStatusResponse {
    /// `none` | `telegram`。
    pub provider: String,
    /// 最近一次拉取更新是否成功（`provider = none` 时恒为 false）。
    pub connected: bool,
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
    /// 机器人的用户名（不含 `@`）。
    pub bot_username: String,
    /// 8 位一次性绑定码，只显示这一次。
    pub code: String,
    /// 深链 `https://t.me/<bot>?start=<code>`，UI 渲染为二维码 / 按钮。
    pub link: String,
    pub expires_at: String,
}

/// 成员聊天绑定状态（`GET /me/chat`）。
#[derive(Debug, Serialize, ToSchema)]
pub struct MemberChatStatus {
    /// 服务端是否配置了聊天提供方（`CHAT_PROVIDER` 不是 `none`）。
    pub configured: bool,
    pub linked: bool,
    /// 已绑定会话的脱敏名称（如 `A***`）；未绑定为 null。
    pub chat_name: Option<String>,
    pub linked_at: Option<String>,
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

//! 会话与设备（R-094）的 API 数据结构。

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// 设置 → 设备里的一行会话。
#[derive(Debug, Serialize, ToSchema)]
pub struct SessionItem {
    pub id: String,
    /// 由 User-Agent 得出的标签，如 `Safari on macOS`。
    pub device_label: String,
    /// `computer` | `phone` | `tablet`，供界面选图标。
    pub device_kind: String,
    pub ip: String,
    /// `password` | `google` | `apple`。
    pub auth_method: String,
    pub created_at: String,
    pub last_seen_at: String,
    /// 发出本次请求的就是这个会话。
    pub is_current: bool,
    /// 来自此前没见过的设备，且 7 天内、尚未在聊天里点「是我」。
    pub is_new: bool,
}

/// `GET /me/sessions`。
#[derive(Debug, Serialize, ToSchema)]
pub struct SessionListResponse {
    pub items: Vec<SessionItem>,
}

/// `POST /me/sessions/sign-out-others`。
#[derive(Debug, Serialize, ToSchema)]
pub struct SignOutOthersResponse {
    /// 被登出的其它会话数。
    pub signed_out: usize,
}

/// `PUT /me/settings`。
#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateSettingsDto {
    pub approve_new_devices: bool,
}

/// 登录遇到「新设备需批准」时的响应（HTTP 202）：不含令牌，等聊天里点批准。
#[derive(Debug, Serialize, ToSchema)]
pub struct ApprovalPendingResponse {
    /// 恒为 `pending_approval`。
    pub status: &'static str,
    /// 轮询 / 重发 / 取消用的随机凭证，只出现在这条响应里。
    pub request_id: String,
    /// 批准截止时间（RFC3339）。
    pub expires_at: String,
    /// 收到请求的聊天的脱敏名称。
    pub chat_name: Option<String>,
    pub device_label: String,
    pub ip: String,
}

/// `GET /auth/approval/{request_id}`：批准请求的当前状态。
#[derive(Debug, Serialize, ToSchema)]
pub struct ApprovalStatusResponse {
    /// `pending`（等聊天里点批准）| `code_required`（已批准，等提交聊天里显示的数字码）
    /// | `declined` | `expired`（超时或数字码错误次数用完）| `cancelled`。
    pub status: &'static str,
    /// `pending` / `code_required` 时的截止时间；其余为 null。
    pub expires_at: Option<String>,
    /// 仅 `code_required`：数字码还能试几次。
    pub attempts_left: Option<i64>,
}

/// `POST /auth/approval/{request_id}/code` 的请求体。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ApprovalCodeDto {
    /// 聊天里点「批准」后显示的 4 位数字码。
    pub code: String,
}

/// 解除登录方式遇到「要在聊天里批准」时的响应（HTTP 202）：什么都还没改，等聊天里点批准。
#[derive(Debug, Serialize, ToSchema)]
pub struct UnlinkPendingResponse {
    /// 恒为 `pending_approval`。
    pub status: &'static str,
    /// 轮询 `GET /me/identities/unlink-requests/{request_id}` 用。
    pub request_id: String,
    /// 批准截止时间（RFC3339）。
    pub expires_at: String,
    /// 收到请求的聊天的脱敏名称。
    pub chat_name: Option<String>,
}

/// `GET /me/identities/unlink-requests/{request_id}`：解除请求的状态。
#[derive(Debug, Serialize, ToSchema)]
pub struct UnlinkStatusResponse {
    /// `pending`（等聊天里点批准）| `done`（已批准并解除）| `declined` | `expired`
    /// | `failed`（批准了，但这时已解除不了：不在了，或成了最后一种方式）。
    pub status: String,
    pub expires_at: String,
}

/// `POST /me/reauth`：用一种现有登录方式再确认一次身份。`password` 与 `id_token` 恰好给一个。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReauthDto {
    /// 当前密码。
    pub password: Option<String>,
    /// Google 的 Firebase ID token；必须属于本账户已绑定的 Google 身份。
    pub id_token: Option<String>,
}

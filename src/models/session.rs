//! 会话与设备（R-094）的 API 数据结构。

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use super::user::UserResponse;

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
    /// `pending` | `approved` | `declined` | `expired` | `cancelled`。
    pub status: &'static str,
    /// pending 时是批准截止时间；approved 时是令牌过期时间；其余为 null。
    pub expires_at: Option<String>,
    /// 仅 `approved` 且是第一次领取：登录令牌（同时设置 `auth_token` Cookie）。
    pub token: Option<String>,
    pub user: Option<UserResponse>,
}

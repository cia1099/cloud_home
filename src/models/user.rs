use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use utoipa::ToSchema;

/// 身份提供方。`password` 是凭证（存哈希），其余是可用于识别账户的标识。
/// 第三方 provider（`google` / `apple`）不在此列举：代码一律通过
/// `managed_by` 是否为空来判断归属，不关心具体是哪一家。
pub const PROVIDER_PASSWORD: &str = "password";
pub const PROVIDER_EMAIL: &str = "email";
pub const PROVIDER_PHONE: &str = "phone";

/// 用户可自行增删改的标识（与第三方托管的相对）。
pub const USER_OWNED_PROVIDERS: [&str; 2] = [PROVIDER_EMAIL, PROVIDER_PHONE];

/// 账户审批状态（`users.approval_status`）。与软删除（`deleted_at`）是两回事。
pub const APPROVAL_PENDING: &str = "pending";
pub const APPROVAL_APPROVED: &str = "approved";
pub const APPROVAL_REJECTED: &str = "rejected";

/// 数据库中的用户行——仅剩个人资料，凭证与标识都在 `user_identities`。
#[derive(Debug, Clone, FromRow)]
pub struct User {
    pub id: String,
    pub username: String,
    pub created_at: String,
    pub is_active: i64,
    pub deleted_at: Option<String>,
    /// `pending` | `approved` | `rejected`；非 approved 时 `is_active` 必为 0。
    pub approval_status: String,
    pub approval_decided_at: Option<String>,
    pub approval_decided_by: Option<String>,
    pub approval_note: Option<String>,
    pub registered_ip: Option<String>,
    /// 1 = 新设备登录需在已绑定的聊天里批准（R-094）。
    pub approve_new_devices: i64,
    /// 管理员解除了该成员聊天绑定的时间；成员下次登录时据此提示，重新绑定或点「知道了」后清除。
    pub chat_unlinked_by_admin_at: Option<String>,
}

/// 一条身份记录：凭证（password）或标识（email/phone/google/apple）。
#[derive(Debug, Clone, FromRow)]
pub struct UserIdentity {
    pub user_id: String,
    pub provider: String,
    pub identifier: String,
    pub secret: Option<String>,
    pub verified_at: Option<String>,
    /// `None` 表示用户自有、可编辑；`Some("google")` 等表示第三方托管、本地只读。
    pub managed_by: Option<String>,
}

impl UserIdentity {
    pub fn is_user_owned(&self) -> bool {
        self.managed_by.is_none()
    }
}

/// 注册请求体：email 与 phone 至少提供一个。
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateUserDto {
    pub username: String,
    pub password: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
}

/// 审批模式下注册成功（待批准）的响应体：不含令牌。
#[derive(Debug, Serialize, ToSchema)]
pub struct RegisterPendingResponse {
    /// 恒为 `pending_approval`。
    pub status: &'static str,
}

/// 登录请求体：`identifier` 可为 email 或手机号。
#[derive(Debug, Deserialize, ToSchema)]
pub struct LoginDto {
    pub identifier: String,
    pub password: String,
}

/// 修改显示名。
#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateProfileDto {
    pub username: String,
}

/// 修改密码。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChangePasswordDto {
    pub current_password: String,
    pub new_password: String,
}

/// 没有密码的账户设第一个密码：`id_token` 与 `code` 恰好给一个作为新鲜证明。
#[derive(Debug, Deserialize, ToSchema)]
pub struct FirstPasswordDto {
    /// 至少 8 个字符。
    pub new_password: String,
    /// 刚用本账户绑定的 Google 账号重新登录得到的 Firebase ID token。
    pub id_token: Option<String>,
    /// `POST /me/password/first/code` 发到聊天的 6 位验证码。
    pub code: Option<String>,
}

/// 找回密码申请：登录用的邮箱或手机号。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ForgotPasswordDto {
    pub identifier: String,
}

/// 用重置链接里的令牌设置新密码（规则与注册相同：至少 8 个字符）。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ResetPasswordDto {
    pub token: String,
    pub new_password: String,
}

/// 重置令牌仍可用（未消费）。
#[derive(Debug, Serialize, ToSchema)]
pub struct ResetCheckResponse {
    pub valid: bool,
    pub expires_at: String,
}

/// 请求「旧标识」验证码，用于随后的增改删。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChallengeDto {
    /// `email` 或 `phone`。
    pub provider: String,
}

/// 新增或修改标识。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChangeIdentifierDto {
    pub provider: String,
    pub new_value: String,
    pub current_password: String,
    pub old_code: String,
}

/// 删除标识。
#[derive(Debug, Deserialize, ToSchema)]
pub struct RemoveIdentifierDto {
    pub provider: String,
    pub current_password: String,
    pub old_code: String,
}

/// 请求「验证本标识」的验证码。
#[derive(Debug, Deserialize, ToSchema)]
pub struct VerifyRequestDto {
    pub provider: String,
}

/// 提交验证码以将标识标记为已验证。
#[derive(Debug, Deserialize, ToSchema)]
pub struct VerifyIdentifierDto {
    pub provider: String,
    pub code: String,
}

/// 管理端定位账户：标识 + 可选的 provider 消歧。
#[derive(Debug, Deserialize, ToSchema)]
pub struct AdminTargetDto {
    pub identifier: String,
    #[serde(default)]
    pub provider: Option<String>,
}

/// 管理端批准账户：标识 + 可选 provider 消歧 + 可选备注。
#[derive(Debug, Deserialize, ToSchema)]
pub struct AdminApproveDto {
    pub identifier: String,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
}

/// 管理端拒绝账户：标识 + 可选 provider 消歧 + 可选原因。
#[derive(Debug, Deserialize, ToSchema)]
pub struct AdminRejectDto {
    pub identifier: String,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
}

/// `GET /admin/users` 的查询参数。
#[derive(Debug, Deserialize, utoipa::IntoParams)]
pub struct AdminUserListQuery {
    /// `pending` | `approved` | `rejected` | `all`（默认 `all`）。
    pub status: Option<String>,
}

/// 对外返回的单条标识信息。
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct IdentityResponse {
    pub provider: String,
    pub identifier: String,
    pub verified: bool,
    /// 非 null 表示由该第三方托管，本地不可编辑。
    pub managed_by: Option<String>,
}

impl From<&UserIdentity> for IdentityResponse {
    fn from(i: &UserIdentity) -> Self {
        Self {
            provider: i.provider.clone(),
            identifier: i.identifier.clone(),
            verified: i.verified_at.is_some(),
            managed_by: i.managed_by.clone(),
        }
    }
}

/// 对外返回的用户信息（不含任何凭证）。
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct UserResponse {
    pub id: String,
    pub username: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    /// 是否已设置密码；纯第三方登录账户为 false。
    pub has_password: bool,
    pub identities: Vec<IdentityResponse>,
    pub created_at: String,
    /// 新设备登录是否需要在已绑定的聊天里批准。
    pub approve_new_devices: bool,
    /// 管理员解除了你的聊天绑定（「新设备需批准」随之关闭）：界面在登录后据此提示，
    /// 用 `POST /me/chat/unlinked-notice/dismiss` 关掉；重新绑定聊天也会清除。
    pub chat_unlinked_by_admin: bool,
}

impl UserResponse {
    pub fn build(user: &User, identities: &[UserIdentity]) -> Self {
        let pick = |p: &str| {
            identities
                .iter()
                .find(|i| i.provider == p)
                .map(|i| i.identifier.clone())
        };
        Self {
            id: user.id.clone(),
            username: user.username.clone(),
            email: pick(PROVIDER_EMAIL),
            phone: pick(PROVIDER_PHONE),
            has_password: identities.iter().any(|i| i.provider == PROVIDER_PASSWORD),
            identities: identities
                .iter()
                .filter(|i| i.provider != PROVIDER_PASSWORD)
                .map(IdentityResponse::from)
                .collect(),
            created_at: user.created_at.clone(),
            approve_new_devices: user.approve_new_devices == 1,
            chat_unlinked_by_admin: user.chat_unlinked_by_admin_at.is_some(),
        }
    }
}

/// 注册 / 登录成功后返回的凭证信息。
#[derive(Debug, Serialize, ToSchema)]
pub struct AuthResponse {
    pub token: String,
    pub expires_at: String,
    pub user: UserResponse,
}

/// 管理端账户列表中的一项。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminUserItem {
    pub id: String,
    pub username: String,
    pub is_active: bool,
    pub deleted_at: Option<String>,
    pub created_at: String,
    /// `pending` | `approved` | `rejected`。
    pub approval_status: String,
    pub approval_decided_at: Option<String>,
    pub approval_decided_by: Option<String>,
    pub approval_note: Option<String>,
    pub registered_ip: Option<String>,
    /// 该账户已绑定的聊天，每个应用最多一项（管理页据此显示「已绑定聊天」与每个应用的「解除聊天」按钮）；
    /// 含已关闭应用里的绑定（它们仍在库里，只是收不到消息）。
    pub chat_links: Vec<crate::models::chat::AdminUserChatLink>,
    /// 该账户未进回收站的文件占用字节数（已删除账户为 0，全部在 `bytes_trash`）。
    pub bytes_files: i64,
    /// 该账户回收站占用字节数。
    pub bytes_trash: i64,
    /// 该账户未进回收站的文件个数（不含文件夹）。
    pub file_count: i64,
    /// 该账户回收站里的文件个数（不含文件夹；清除确认时显示「将清除 N 个文件」）。
    pub trash_file_count: i64,
    /// 仅已删除账户且回收站里还有东西时给出：随删除一起进回收站的文件保留到何时（RFC 3339）。
    pub trash_expires_at: Option<String>,
    pub identities: Vec<IdentityResponse>,
}

/// `GET /admin/users` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminUserListResponse {
    pub items: Vec<AdminUserItem>,
    /// 整盘容量（字节）；与「存储」页同源（`GET /usage/breakdown`）。硬盘不可用时为 0。
    pub drive_total_bytes: i64,
    /// 整盘可用空间（字节）。
    pub drive_free_bytes: i64,
}

/// 管理端删除 / 还原的结果。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminActionResponse {
    pub user_id: String,
    pub username: String,
    /// 删除时为移入回收站的顶层项目数；还原时为还原的项目数。
    pub affected_items: u64,
}

/// 管理端清空某账户回收站的结果。带上账户信息，运维才看得出到底清了谁。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminPurgeResponse {
    pub user_id: String,
    pub username: String,
    pub deleted_count: i64,
    pub freed_bytes: i64,
}

/// 管理端批准 / 拒绝的结果。
#[derive(Debug, Serialize, ToSchema)]
pub struct AdminDecisionResponse {
    pub user_id: String,
    pub username: String,
    pub approval_status: String,
    /// false 表示账户本来就是该状态（幂等重复调用），未做任何改动。
    pub changed: bool,
    pub decided_at: Option<String>,
    /// 做出当前决定的人（`bootstrap` | `admin-endpoint` | `expiry` | …）。
    pub decided_by: Option<String>,
}

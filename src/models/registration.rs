//! 注册模式的 API 数据结构。

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// 注册模式。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum RegistrationMode {
    /// 注册即启用，签发令牌。
    Open,
    /// 注册后处于 pending，须管理员批准；不签发令牌。
    Approval,
    /// 关闭注册。
    Closed,
}

impl RegistrationMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Approval => "approval",
            Self::Closed => "closed",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "open" => Some(Self::Open),
            "approval" => Some(Self::Approval),
            "closed" => Some(Self::Closed),
            _ => None,
        }
    }
}

/// `GET / PUT /admin/registration` 的请求 / 响应体。
#[derive(Debug, Serialize, Deserialize, ToSchema)]
pub struct RegistrationSettings {
    pub mode: RegistrationMode,
}

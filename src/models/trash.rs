use serde::Serialize;
use sqlx::FromRow;
use utoipa::ToSchema;

/// 数据库中的回收站行（只含被读取的列；查询用 `SELECT *`，多余列由 sqlx 忽略）。
#[derive(Debug, Clone, FromRow)]
pub struct TrashEntry {
    pub file_id: String,
    pub original_parent_id: Option<String>,
    pub original_name: String,
}

/// 回收站列表项（联接 files 取得类型与大小）。
#[derive(Debug, Clone, FromRow, Serialize, ToSchema)]
pub struct TrashItem {
    pub id: String,
    pub file_id: String,
    pub name: String,
    pub file_type: String,
    pub size_bytes: i64,
    /// 资料夹颜色（回收站里保留，恢复后不变）；文件与未着色的资料夹为 null。
    pub color: Option<String>,
    /// 原所在资料夹的名称；原在根目录，或该资料夹已不存在（含它自己也进了回收站）时为 null。
    pub original_folder: Option<String>,
    pub deleted_at: String,
    pub expires_at: String,
}

/// GET /trash 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct TrashListResponse {
    pub items: Vec<TrashItem>,
}

/// DELETE /trash/:id 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct FreedBytesResponse {
    pub freed_bytes: i64,
}

/// DELETE /trash 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct TrashEmptyResponse {
    pub deleted_count: i64,
    pub freed_bytes: i64,
}

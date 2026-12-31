use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use utoipa::{IntoParams, ToSchema};

/// 文件类型。
pub const FILE_TYPE_FILE: &str = "file";
pub const FILE_TYPE_FOLDER: &str = "folder";

/// 「图片」的唯一定义：MIME 类型以此前缀开头（jpeg、png、gif、webp、heic 等）。
/// 缩略图、照片流（`GET /photos`）与回填都从这里取判断，不另写第二份。
pub const IMAGE_MIME_PREFIX: &str = "image/";

/// 数据库中的文件/资料夹行。
#[derive(Debug, Clone, FromRow)]
pub struct FileEntry {
    pub id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub file_type: String,
    pub size_bytes: i64,
    pub mime_type: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// 资料夹开关：为真时其下所有图片不出现在任何照片视图（文件恒为假）。
    pub hide_from_photos: bool,
    /// 资料夹颜色（见 `file_service::FOLDER_COLORS`），NULL 为默认；文件恒为 NULL。
    pub color: Option<String>,
}

impl FileEntry {
    pub fn is_folder(&self) -> bool {
        self.file_type == FILE_TYPE_FOLDER
    }

    /// 是否为图片文件（按 MIME 类型，见 [`IMAGE_MIME_PREFIX`]）。
    pub fn is_image(&self) -> bool {
        self.mime_type
            .as_deref()
            .is_some_and(|m| m.starts_with(IMAGE_MIME_PREFIX))
    }
}

/// 列目录查询参数。
#[derive(Debug, Deserialize, IntoParams)]
pub struct ListQuery {
    pub parent_id: Option<String>,
}

/// 建立资料夹请求体。
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateFolderDto {
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
}

/// 重命名请求体。
#[derive(Debug, Deserialize, ToSchema)]
pub struct RenameDto {
    pub name: String,
}

/// 设置资料夹颜色请求体；`color` 为 null 表示恢复默认。
#[derive(Debug, Deserialize, ToSchema)]
pub struct FolderColorDto {
    pub color: Option<String>,
}

/// 移动请求体。
#[derive(Debug, Deserialize, ToSchema)]
pub struct MoveDto {
    pub target_parent_id: Option<String>,
}

/// 对外返回的文件信息。
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct FileResponse {
    pub id: String,
    pub name: String,
    pub file_type: String,
    pub size_bytes: i64,
    pub mime_type: Option<String>,
    pub parent_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// 资料夹是否已从「照片」中隐藏（文件恒为 false）。
    pub hide_from_photos: bool,
    /// 资料夹颜色：red/orange/yellow/green/blue/purple/gray，null 为默认（文件恒为 null）。
    pub color: Option<String>,
}

impl From<FileEntry> for FileResponse {
    fn from(f: FileEntry) -> Self {
        Self {
            id: f.id,
            name: f.name,
            file_type: f.file_type,
            size_bytes: f.size_bytes,
            mime_type: f.mime_type,
            parent_id: f.parent_id,
            created_at: f.created_at,
            updated_at: f.updated_at,
            hide_from_photos: f.hide_from_photos,
            color: f.color,
        }
    }
}

impl FileResponse {
    /// 分享收件人看到的视图：不外露所有者的资料夹颜色（`color` 恒为 null）。
    pub fn for_recipient(f: FileEntry) -> Self {
        Self {
            color: None,
            ..Self::from(f)
        }
    }
}

/// GET /files 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct FileListResponse {
    pub items: Vec<FileResponse>,
}

/// 缩略图查询参数。
#[derive(Debug, Deserialize, IntoParams)]
pub struct ThumbnailQuery {
    #[serde(default = "default_thumbnail_size")]
    pub size: u32,
}

fn default_thumbnail_size() -> u32 {
    256
}

/// 批量下载归档格式。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, ToSchema)]
pub enum DownloadFormat {
    #[default]
    #[serde(rename = "zip")]
    Zip,
    #[serde(rename = "tar.gz")]
    TarGz,
}

impl DownloadFormat {
    /// 归档文件扩展名（含前导点）。
    pub fn extension(self) -> &'static str {
        match self {
            DownloadFormat::Zip => ".zip",
            DownloadFormat::TarGz => ".tar.gz",
        }
    }

    /// 归档的 `Content-Type`。
    pub fn content_type(self) -> &'static str {
        match self {
            DownloadFormat::Zip => "application/zip",
            DownloadFormat::TarGz => "application/gzip",
        }
    }
}

/// 分享下载的查询参数。
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ArchiveQuery {
    /// 资料夹的打包格式；对单个文件没有作用。
    #[serde(default)]
    #[param(inline)]
    pub format: DownloadFormat,
}

/// 批量下载请求体：文件与资料夹 id 列表（资料夹会递归展开），可选归档格式（默认 ZIP）。
#[derive(Debug, Deserialize, ToSchema)]
pub struct DownloadRequest {
    pub ids: Vec<String>,
    #[serde(default)]
    pub format: DownloadFormat,
}

/// 文档专用：描述 `POST /files/upload` 的 multipart/form-data 请求体形状。
///
/// handler 实际使用 axum 的 `Multipart` 提取器手动解析字段，没有对应的数据结构，
/// 所以这里是不带字段的标记类型，schema 手写——
/// 若日后修改 `files::upload` 手动匹配的字段名，需同步更新此处。
pub struct UploadForm;

impl utoipa::PartialSchema for UploadForm {
    fn schema() -> utoipa::openapi::RefOr<utoipa::openapi::Schema> {
        use utoipa::openapi::schema::{KnownFormat, ObjectBuilder, SchemaFormat, Type};
        let text = || ObjectBuilder::new().schema_type(Type::String);
        ObjectBuilder::new()
            .property(
                "file",
                text().format(Some(SchemaFormat::KnownFormat(KnownFormat::Binary))),
            )
            .required("file")
            .property("name", text())
            .property("parent_id", text())
            .property(
                "modified_at",
                text().description(Some(
                    "原文件的修改时间（RFC 3339）。解析不了、早于 1970 年或在未来的值被忽略，不使上传失败",
                )),
            )
            .property(
                "taken_at",
                text().description(Some(
                    "图片的拍摄时间（RFC 3339，1800 年至今）；EXIF 拍摄时间与它相差 24 小时以内时仍用 EXIF；无效值忽略；非图片忽略",
                )),
            )
            .property(
                "latitude",
                text().description(Some(
                    "图片的纬度（十进制度），须与 longitude 同给；(0,0) 与越界值忽略",
                )),
            )
            .property("longitude", text().description(Some("图片的经度，见 latitude")))
            .into()
    }
}

impl ToSchema for UploadForm {}

#[cfg(test)]
mod tests {
    use super::*;
    use utoipa::PartialSchema;

    #[test]
    fn upload_form_schema_documents_multipart_fields() {
        let json = serde_json::to_value(UploadForm::schema()).unwrap();
        assert_eq!(json["properties"]["file"]["format"], "binary");
        assert_eq!(json["required"][0], "file");
        assert!(json["properties"]["name"].is_object());
        assert!(json["properties"]["parent_id"].is_object());
        for name in ["modified_at", "taken_at", "latitude", "longitude"] {
            assert!(json["properties"][name].is_object(), "{name}");
        }
    }
}

//! 地图服务商配置（R-099、R-115）：`MAPS_*` 键与其它设置一样来自进程环境（`.env`）。
//!
//! 全部可选：一个都不配只是照片里不出现地图。空白值等同没配置。
//!
//! 键：
//! - `MAPS_GOOGLE_API_KEY`：Google Maps JavaScript API 的浏览器密钥（会交给浏览器，须在 Google 控制台里限制来源）。
//! - `MAPS_GOOGLE_MAP_ID`：Google 地图 ID（高级标记需要）。
//! - `MAPS_AMAP_KEY`：高德 JS API 2.0 的浏览器 Key（同样会交给浏览器）。
//! - `MAPS_AMAP_SECURITY_CODE`：高德的安全密钥（jscode）。**只留在服务端**，由代理端点代为附加。
//!
//! 密钥永远不写日志；本类型刻意不实现 `Debug`。

#[derive(Clone, Default)]
pub struct MapsConfig {
    pub google_api_key: Option<String>,
    pub google_map_id: Option<String>,
    pub amap_key: Option<String>,
    pub amap_security_code: Option<String>,
}

impl MapsConfig {
    /// 读进程环境（`Config::from_env` 已先加载 `.env`）。
    pub fn from_env() -> Self {
        let get = |key: &str| {
            std::env::var(key)
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        Self {
            google_api_key: get("MAPS_GOOGLE_API_KEY"),
            google_map_id: get("MAPS_GOOGLE_MAP_ID"),
            amap_key: get("MAPS_AMAP_KEY"),
            amap_security_code: get("MAPS_AMAP_SECURITY_CODE"),
        }
    }
}

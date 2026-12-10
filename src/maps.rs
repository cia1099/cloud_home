//! 地图服务商配置（R-099）：从 `~/.config/cloud_home/maps.env` 读取，不进仓库、不进 `.env`。
//!
//! 文件是可选的：不存在或不安全都不影响启动，只是照片里不出现地图。
//! 文件必须只有所有者可读写（权限 600），否则整份忽略并在日志里提示，
//! 以免一把别人读得到的密钥被悄悄用起来。
//!
//! 键（全部可选）：
//! - `MAPS_GOOGLE_API_KEY`：Google Maps JavaScript API 的浏览器密钥（会交给浏览器，须在 Google 控制台里限制来源）。
//! - `MAPS_GOOGLE_MAP_ID`：Google 地图 ID（高级标记需要）。
//! - `MAPS_AMAP_KEY`：高德 JS API 2.0 的浏览器 Key（同样会交给浏览器）。
//! - `MAPS_AMAP_SECURITY_CODE`：高德的安全密钥（jscode）。**只留在服务端**，由代理端点代为附加。
//!
//! 密钥永远不写日志；本类型刻意不实现 `Debug`。

use std::path::{Path, PathBuf};

/// 读取结果，供启动时记一条日志。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MapsStatus {
    /// 没有文件（默认情况）。
    Missing,
    /// 已读取。
    Loaded,
    /// 文件权限不是仅所有者可读写，已忽略。
    UnsafeMode,
    /// 文件读不出来或格式有误，已忽略。
    Unreadable,
}

#[derive(Clone)]
pub struct MapsConfig {
    pub status: MapsStatus,
    pub google_api_key: Option<String>,
    pub google_map_id: Option<String>,
    pub amap_key: Option<String>,
    pub amap_security_code: Option<String>,
}

impl Default for MapsConfig {
    fn default() -> Self {
        Self::empty(MapsStatus::Missing)
    }
}

impl MapsConfig {
    fn empty(status: MapsStatus) -> Self {
        Self {
            status,
            google_api_key: None,
            google_map_id: None,
            amap_key: None,
            amap_security_code: None,
        }
    }

    /// 读 `$HOME/.config/cloud_home/maps.env`；没有 `HOME` 当作没有文件。
    pub fn load() -> Self {
        match std::env::var_os("HOME").filter(|h| !h.is_empty()) {
            Some(home) => Self::load_from(
                &PathBuf::from(home)
                    .join(".config")
                    .join("cloud_home")
                    .join("maps.env"),
            ),
            None => Self::default(),
        }
    }

    fn load_from(path: &Path) -> Self {
        let Ok(meta) = std::fs::metadata(path) else {
            return Self::default();
        };
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if meta.permissions().mode() & 0o077 != 0 {
                return Self::empty(MapsStatus::UnsafeMode);
            }
        }
        #[cfg(not(unix))]
        let _ = meta;
        let Ok(iter) = dotenvy::from_path_iter(path) else {
            return Self::empty(MapsStatus::Unreadable);
        };
        let mut cfg = Self::empty(MapsStatus::Loaded);
        for item in iter {
            let Ok((key, value)) = item else {
                return Self::empty(MapsStatus::Unreadable);
            };
            let value = Some(value.trim().to_string()).filter(|v| !v.is_empty());
            match key.as_str() {
                "MAPS_GOOGLE_API_KEY" => cfg.google_api_key = value,
                "MAPS_GOOGLE_MAP_ID" => cfg.google_map_id = value,
                "MAPS_AMAP_KEY" => cfg.amap_key = value,
                "MAPS_AMAP_SECURITY_CODE" => cfg.amap_security_code = value,
                _ => {}
            }
        }
        cfg
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn write(dir: &Path, mode: u32, text: &str) -> PathBuf {
        let p = dir.join("maps.env");
        std::fs::write(&p, text).unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(mode)).unwrap();
        p
    }

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("ch-maps-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn missing_file_is_fine() {
        let d = tmp();
        let c = MapsConfig::load_from(&d.join("nope.env"));
        assert_eq!(c.status, MapsStatus::Missing);
        assert!(c.google_api_key.is_none() && c.amap_key.is_none());
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn mode_600_file_is_read_and_blank_values_are_ignored() {
        let d = tmp();
        let p = write(
            &d,
            0o600,
            "MAPS_GOOGLE_API_KEY=g-key\nMAPS_AMAP_KEY=a-key\nMAPS_AMAP_SECURITY_CODE=\nOTHER=x\n",
        );
        let c = MapsConfig::load_from(&p);
        assert_eq!(c.status, MapsStatus::Loaded);
        assert_eq!(c.google_api_key.as_deref(), Some("g-key"));
        assert_eq!(c.amap_key.as_deref(), Some("a-key"));
        assert!(c.amap_security_code.is_none() && c.google_map_id.is_none());
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn group_or_world_readable_file_is_ignored_entirely() {
        let d = tmp();
        for mode in [0o640, 0o604, 0o644] {
            let p = write(&d, mode, "MAPS_GOOGLE_API_KEY=g-key\n");
            let c = MapsConfig::load_from(&p);
            assert_eq!(c.status, MapsStatus::UnsafeMode, "{mode:o}");
            assert!(c.google_api_key.is_none());
        }
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn malformed_file_is_ignored() {
        let d = tmp();
        let p = write(
            &d,
            0o600,
            "MAPS_GOOGLE_API_KEY=ok\n=broken line\n\"unterminated\n",
        );
        let c = MapsConfig::load_from(&p);
        assert_eq!(c.status, MapsStatus::Unreadable);
        assert!(c.google_api_key.is_none());
        std::fs::remove_dir_all(d).ok();
    }
}

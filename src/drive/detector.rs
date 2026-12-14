//! 跨平台外接硬盘侦测。
//!
//! macOS 扫描 `/Volumes/`，Linux 扫描 `/media/` 与 `/run/media/`。
//! 对外暴露统一接口 [`scan`] 和 [`watch_roots`]。
//!
//! Linux 的挂载表解析与文件系统判定在 `linux_mounts`；服务用户读不了或写不了的硬盘
//! 不会被静默忽略，而是作为 [`DriveProblem`] 随扫描结果返回，由调用方记录。

use std::path::{Path, PathBuf};

#[cfg(target_os = "linux")]
use super::linux_mounts;

/// 硬盘上用于标记 Cloud Home 数据盘的文件名。
pub const DRIVE_MARKER: &str = ".cloud_home_marker";

/// 看得见、但服务用户用不了的硬盘或目录（权限不足等）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DriveProblem {
    pub path: PathBuf,
    /// 系统返回的错误文本（含 os error 码）。
    pub error: String,
}

/// 一次扫描的结果：可用的挂载点与不可用的问题。
#[derive(Debug, Default)]
pub struct Scan {
    pub drives: Vec<PathBuf>,
    pub problems: Vec<DriveProblem>,
}

/// 扫描当前系统上所有可用的外接硬盘挂载点。
///
/// 若多个硬盘同时挂载，含有 [`DRIVE_MARKER`] 的硬盘会排在最前。
pub fn scan(volumes_watch_path: &Path, data_dir: &str) -> Scan {
    let mut scan = scan_platform(volumes_watch_path);
    let drives = &mut scan.drives;

    // 优先使用已初始化过（含 marker 或数据目录）的硬盘。
    drives.sort_by_key(|p| {
        let has_marker =
            p.join(data_dir).join(DRIVE_MARKER).exists() || p.join(DRIVE_MARKER).exists();
        // false(0) 排在 true(1) 前，因此对 has_marker 取反。
        !has_marker
    });

    scan
}

/// 需要实时监控（挂载/卸载）的根目录列表。
pub fn watch_roots(volumes_watch_path: &Path) -> Vec<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        vec![volumes_watch_path.to_path_buf()]
    }
    #[cfg(target_os = "linux")]
    {
        let _ = volumes_watch_path;
        [PathBuf::from("/media"), PathBuf::from("/run/media")]
            .into_iter()
            .filter(|p| p.exists())
            .collect()
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = volumes_watch_path;
        Vec::new()
    }
}

#[cfg(target_os = "macos")]
fn scan_platform(volumes_watch_path: &Path) -> Scan {
    const EXCLUDED: [&str; 5] = ["Macintosh HD", "Recovery", "Preboot", "VM", "Update"];

    let Ok(entries) = std::fs::read_dir(volumes_watch_path) else {
        return Scan::default();
    };

    let drives = entries
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .filter(|p| {
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
            !EXCLUDED.iter().any(|ex| name.contains(ex))
        })
        .filter(|p| is_local_mount(p))
        .collect();
    Scan {
        drives,
        problems: Vec::new(),
    }
}

#[cfg(target_os = "macos")]
fn is_local_mount(path: &Path) -> bool {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;

    let Ok(c_path) = CString::new(path.as_os_str().as_bytes()) else {
        return false;
    };
    // SAFETY: 传入合法的 C 字符串指针与已初始化的 statfs 结构。
    unsafe {
        let mut stat: libc::statfs = std::mem::zeroed();
        if libc::statfs(c_path.as_ptr(), &mut stat) != 0 {
            return false;
        }
        (stat.f_flags & libc::MNT_LOCAL as u32) != 0
    }
}

#[cfg(target_os = "linux")]
fn scan_platform(_volumes_watch_path: &Path) -> Scan {
    let roots: Vec<PathBuf> = ["/media", "/run/media"].map(PathBuf::from).to_vec();
    // /proc/mounts 读不了几乎不可能；真读不了就当没有挂载，由上层按「没有硬盘」处理并报警。
    let mounts = std::fs::read_to_string("/proc/mounts").unwrap_or_default();
    linux_mounts::scan_with(&roots, &mounts, linux_mounts::confirm_real)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn scan_platform(_volumes_watch_path: &Path) -> Scan {
    Scan::default()
}

//! Linux 外接硬盘判定：`/proc/mounts` 解析、FUSE 文件系统确认、可读写校验。
//!
//! 解析与判定都是纯函数（喂文本即可测试）；读块设备、读 udev 数据、`access(2)` 是薄 IO 层。
//! 本模块在 Linux 上编译，测试在任意平台上编译，便于在开发机（macOS）上跑单元测试。

use std::collections::HashSet;
use std::io::Read;
use std::path::{Path, PathBuf};

use super::detector::{DriveProblem, Scan};

/// `/proc/mounts` 的一行：设备、挂载点（已反转义）、文件系统类型。
#[derive(Debug, PartialEq, Eq)]
pub struct MountEntry {
    pub device: String,
    pub mount_point: PathBuf,
    pub fs_type: String,
}

/// 文件系统类型的处置：直接接受 / 需确认底层确为 NTFS 或 exFAT / 拒绝。
#[derive(Debug, PartialEq, Eq)]
pub enum FsClass {
    Accept,
    NeedsConfirm,
    Reject,
}

/// 内核原生驱动的外部存储文件系统（`ntfs3` 为 Linux 5.15+ 的内核 NTFS 驱动）。
const ALLOWED_FS: [&str; 7] = ["vfat", "ntfs", "ntfs3", "exfat", "ext4", "btrfs", "xfs"];

/// FUSE 下的 NTFS / exFAT：挂载表里 `fuseblk` 不区分具体文件系统，必须读设备确认；
/// 其余 FUSE（sshfs、rclone、gvfs 等）一律拒绝。
const CONFIRM_FS: [&str; 3] = ["fuseblk", "fuse.exfat", "exfat-fuse"];

pub fn classify(fs_type: &str) -> FsClass {
    if ALLOWED_FS.contains(&fs_type) {
        FsClass::Accept
    } else if CONFIRM_FS.contains(&fs_type) {
        FsClass::NeedsConfirm
    } else {
        FsClass::Reject
    }
}

/// 反转义 `/proc/mounts` 的八进制序列（`\040` 空格、`\011` 制表、`\012` 换行、`\134` 反斜杠）。
fn unescape(field: &str) -> String {
    let bytes = field.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\\'
            && i + 3 < bytes.len()
            && bytes[i + 1..=i + 3]
                .iter()
                .all(|b| (b'0'..=b'7').contains(b))
        {
            let v = (bytes[i + 1] - b'0') as u32 * 64
                + (bytes[i + 2] - b'0') as u32 * 8
                + (bytes[i + 3] - b'0') as u32;
            if let Ok(b) = u8::try_from(v) {
                out.push(b);
                i += 4;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn parse_proc_mounts(text: &str) -> Vec<MountEntry> {
    text.lines()
        .filter_map(|line| {
            let mut cols = line.split_whitespace();
            let device = cols.next()?;
            let mount_point = cols.next()?;
            let fs_type = cols.next()?;
            Some(MountEntry {
                device: unescape(device),
                mount_point: PathBuf::from(unescape(mount_point)),
                fs_type: fs_type.to_string(),
            })
        })
        .collect()
}

/// 挂载点是否在某个根目录之下 1 到 2 层（`/media/<user>/<label>` 或 `/media/<label>`）。
fn under_roots(path: &Path, roots: &[PathBuf]) -> bool {
    roots.iter().any(|root| {
        path.strip_prefix(root)
            .map(|rel| (1..=2).contains(&rel.components().count()))
            .unwrap_or(false)
    })
}

/// 由首扇区识别：偏移 3 处的 OEM 标识 `NTFS    ` / `EXFAT   `。
fn is_ntfs_or_exfat_sector(sector: &[u8]) -> bool {
    matches!(sector.get(3..11), Some(b"NTFS    " | b"EXFAT   "))
}

/// 由 udev 数据库文本识别：`E:ID_FS_TYPE=ntfs|exfat`。
fn is_ntfs_or_exfat_udev(text: &str) -> bool {
    text.lines()
        .find_map(|l| l.strip_prefix("E:ID_FS_TYPE="))
        .is_some_and(|v| matches!(v.trim(), "ntfs" | "exfat"))
}

/// 确认 FUSE 挂载底层确为 NTFS / exFAT。
///
/// 读得到块设备首扇区就以它为准（读到但不是这两种 → 拒绝）；
/// 服务用户读不了设备时（通常属 `disk` 组）改看 udev 数据；两者都无法确认 → 拒绝。
fn confirm_fuse(
    sector: std::io::Result<Vec<u8>>,
    udev_text: impl FnOnce() -> Option<String>,
) -> bool {
    match sector {
        Ok(s) => is_ntfs_or_exfat_sector(&s),
        Err(_) => udev_text().is_some_and(|t| is_ntfs_or_exfat_udev(&t)),
    }
}

/// glibc 的 `dev_t` 拆出主、次设备号（`major()` / `minor()` 的纯算术版本）。
fn dev_major_minor(rdev: u64) -> (u64, u64) {
    let major = ((rdev >> 8) & 0xfff) | ((rdev >> 32) & !0xfff);
    let minor = (rdev & 0xff) | ((rdev >> 12) & !0xff);
    (major, minor)
}

/// 薄 IO 层：读设备首扇区；读不了就查 `udev_dir/b<maj>:<min>`。
fn confirm_device(device: &Path, udev_dir: &Path) -> bool {
    let sector = std::fs::File::open(device).and_then(|mut f| {
        let mut buf = vec![0u8; 512];
        f.read_exact(&mut buf)?;
        Ok(buf)
    });
    confirm_fuse(sector, || {
        use std::os::unix::fs::MetadataExt;
        let rdev = std::fs::metadata(device).ok()?.rdev();
        let (maj, min) = dev_major_minor(rdev);
        std::fs::read_to_string(udev_dir.join(format!("b{maj}:{min}"))).ok()
    })
}

/// 真实环境下对需确认条目的判定：设备字段必须是 `/dev/` 下的块设备。
pub fn confirm_real(entry: &MountEntry) -> bool {
    entry.device.starts_with("/dev/")
        && confirm_device(Path::new(&entry.device), Path::new("/run/udev/data"))
}

/// 挂载点对服务用户是否可读、可写、可进入（`access(2)`，按真实 uid 判定）。
fn check_usable(path: &Path) -> std::io::Result<()> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(path.as_os_str().as_bytes())
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidInput, e))?;
    // SAFETY: c 是合法的 NUL 结尾 C 字符串。
    let rc = unsafe { libc::access(c.as_ptr(), libc::R_OK | libc::W_OK | libc::X_OK) };
    if rc == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

/// 扫描：`mounts_text` 为 `/proc/mounts` 内容；`confirm` 对需确认的条目给出结论。
pub fn scan_with(
    roots: &[PathBuf],
    mounts_text: &str,
    confirm: impl Fn(&MountEntry) -> bool,
) -> Scan {
    let mut drives = Vec::new();
    let mut problems: Vec<DriveProblem> = Vec::new();
    let mut mounted: HashSet<PathBuf> = HashSet::new();

    for entry in parse_proc_mounts(mounts_text) {
        if !under_roots(&entry.mount_point, roots) {
            continue;
        }
        let ok = match classify(&entry.fs_type) {
            FsClass::Accept => true,
            FsClass::NeedsConfirm => confirm(&entry),
            FsClass::Reject => false,
        };
        if !ok {
            continue;
        }
        mounted.insert(entry.mount_point.clone());
        match check_usable(&entry.mount_point) {
            Ok(()) => drives.push(entry.mount_point),
            Err(e) => problems.push(DriveProblem {
                path: entry.mount_point,
                error: e.to_string(),
            }),
        }
    }

    // 目录层面的可见性：根目录或其下一层（如 `/media/<user>`）读不了，服务用户就看不到里面的盘。
    for root in roots {
        report_unreadable(root, 2, &mounted, &mut problems);
    }
    // 同一原因不重复报：已报告目录之下的条目省略。
    let mut kept: Vec<DriveProblem> = Vec::new();
    for p in problems {
        if !kept.iter().any(|k| p.path.starts_with(&k.path)) {
            kept.push(p);
        }
    }
    Scan {
        drives,
        problems: kept,
    }
}

fn report_unreadable(
    dir: &Path,
    depth: usize,
    mounted: &HashSet<PathBuf>,
    out: &mut Vec<DriveProblem>,
) {
    if depth == 0 || mounted.contains(dir) {
        return;
    }
    match std::fs::read_dir(dir) {
        Ok(entries) => {
            for e in entries.filter_map(|e| e.ok()) {
                let p = e.path();
                if p.is_dir() {
                    report_unreadable(&p, depth - 1, mounted, out);
                }
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => out.push(DriveProblem {
            path: dir.to_path_buf(),
            error: e.to_string(),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "\
/dev/mmcblk0p2 / ext4 rw,relatime 0 0
/dev/sda1 /media/otto/My\\040Disk ntfs3 rw,nosuid 0 0
/dev/sdb1 /media/otto/NTFSFUSE fuseblk rw,nosuid 0 0
user@host:/srv /media/otto/remote fuse.sshfs rw 0 0
gvfsd-fuse /run/user/1000/gvfs fuse.gvfsd-fuse rw 0 0
";

    /// 每个测试一个独立临时目录（不引入 tempfile 依赖）。
    struct Tmp(PathBuf);
    impl Tmp {
        fn new() -> Self {
            let p = std::env::temp_dir().join(format!("ch_detect_{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&p).unwrap();
            Tmp(p)
        }
    }
    impl Drop for Tmp {
        fn drop(&mut self) {
            use std::os::unix::fs::PermissionsExt;
            // 测试里可能留下 000 权限的目录，先放开再删。
            if let Ok(rd) = std::fs::read_dir(self.0.join("media")) {
                for e in rd.flatten() {
                    let _ =
                        std::fs::set_permissions(e.path(), std::fs::Permissions::from_mode(0o700));
                }
            }
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn parses_and_unescapes() {
        let m = parse_proc_mounts(SAMPLE);
        assert_eq!(m.len(), 5);
        assert_eq!(m[1].mount_point, PathBuf::from("/media/otto/My Disk"));
        assert_eq!(m[1].fs_type, "ntfs3");
        assert_eq!(m[2].device, "/dev/sdb1");
        assert_eq!(unescape("a\\134b\\011c"), "a\\b\tc");
        assert_eq!(unescape("trailing\\04"), "trailing\\04");
    }

    #[test]
    fn classifies_filesystems() {
        for fs in ["vfat", "ntfs", "ntfs3", "exfat", "ext4", "btrfs", "xfs"] {
            assert_eq!(classify(fs), FsClass::Accept, "{fs}");
        }
        for fs in ["fuseblk", "fuse.exfat", "exfat-fuse"] {
            assert_eq!(classify(fs), FsClass::NeedsConfirm, "{fs}");
        }
        for fs in [
            "fuse.sshfs",
            "fuse.rclone",
            "fuse.gvfsd-fuse",
            "tmpfs",
            "nfs",
        ] {
            assert_eq!(classify(fs), FsClass::Reject, "{fs}");
        }
    }

    #[test]
    fn boot_sector_signatures() {
        let mut s = vec![0u8; 512];
        s[3..11].copy_from_slice(b"NTFS    ");
        assert!(is_ntfs_or_exfat_sector(&s));
        s[3..11].copy_from_slice(b"EXFAT   ");
        assert!(is_ntfs_or_exfat_sector(&s));
        s[3..11].copy_from_slice(b"MSDOS5.0");
        assert!(!is_ntfs_or_exfat_sector(&s));
        assert!(!is_ntfs_or_exfat_sector(&[0u8; 5]));
    }

    #[test]
    fn udev_text() {
        let t = "S:disk/by-uuid/X\nE:ID_FS_TYPE=ntfs\nE:ID_FS_LABEL=A\n";
        assert!(is_ntfs_or_exfat_udev(t));
        assert!(is_ntfs_or_exfat_udev("E:ID_FS_TYPE=exfat\n"));
        assert!(!is_ntfs_or_exfat_udev("E:ID_FS_TYPE=ext4\n"));
        assert!(!is_ntfs_or_exfat_udev("E:ID_BUS=usb\n"));
    }

    #[test]
    fn confirm_prefers_sector_then_udev_then_rejects() {
        let mut ntfs = vec![0u8; 512];
        ntfs[3..11].copy_from_slice(b"NTFS    ");
        // 读得到扇区：以扇区为准，不再看 udev。
        assert!(confirm_fuse(Ok(ntfs), || None));
        assert!(!confirm_fuse(Ok(vec![0u8; 512]), || Some(
            "E:ID_FS_TYPE=ntfs\n".into()
        )));
        let denied = || Err(std::io::Error::from(std::io::ErrorKind::PermissionDenied));
        // 读不了设备：udev 说是 NTFS → 通过。
        assert!(confirm_fuse(denied(), || Some(
            "E:ID_FS_TYPE=ntfs\n".into()
        )));
        // 读不了且 udev 无结论或不是这两种 → 拒绝。
        assert!(!confirm_fuse(denied(), || None));
        assert!(!confirm_fuse(denied(), || Some(
            "E:ID_FS_TYPE=ext4\n".into()
        )));
    }

    #[test]
    fn confirm_real_requires_a_dev_block_device() {
        let sshfs = MountEntry {
            device: "user@host:/srv".into(),
            mount_point: PathBuf::from("/media/a/b"),
            fs_type: "fuseblk".into(),
        };
        assert!(!confirm_real(&sshfs));
    }

    #[test]
    fn device_numbers() {
        // /dev/sda1 = 8:1，/dev/nvme0n1p1 = 259:1。
        assert_eq!(dev_major_minor((8 << 8) | 1), (8, 1));
        assert_eq!(dev_major_minor((259 << 8) | 1), (259, 1));
    }

    #[test]
    fn confirm_device_reads_signature_or_rejects() {
        let tmp = Tmp::new();
        let dev = tmp.0.join("fake");
        let udev = tmp.0.join("udev");
        // 设备不存在、udev 也没有 → 拒绝。
        assert!(!confirm_device(&dev, &udev));
        let mut s = vec![0u8; 512];
        s[3..11].copy_from_slice(b"EXFAT   ");
        std::fs::write(&dev, &s).unwrap();
        assert!(confirm_device(&dev, &udev));
        std::fs::write(&dev, vec![0u8; 512]).unwrap();
        assert!(!confirm_device(&dev, &udev));
    }

    #[test]
    fn scan_accepts_only_allowed_mounts_under_roots() {
        let tmp = Tmp::new();
        let media = tmp.0.join("media");
        let run_media = tmp.0.join("run_media");
        let m = |p: &str| media.join("otto").join(p);
        for p in ["My Disk", "NTFSFUSE", "EXF", "WEIRD", "remote"] {
            std::fs::create_dir_all(m(p)).unwrap();
        }
        std::fs::create_dir_all(&run_media).unwrap();
        let d = media.display();
        let text = format!(
            "/dev/mmcblk0p2 / ext4 rw 0 0\n\
             /dev/sda1 {d}/otto/My\\040Disk ntfs3 rw 0 0\n\
             /dev/sdb1 {d}/otto/NTFSFUSE fuseblk rw 0 0\n\
             /dev/sdc1 {d}/otto/EXF fuse.exfat rw 0 0\n\
             /dev/sdd1 {d}/otto/WEIRD fuseblk rw 0 0\n\
             user@h:/s {d}/otto/remote fuse.sshfs rw 0 0\n\
             /dev/sde1 /mnt/x ext4 rw 0 0\n"
        );
        let scan = scan_with(&[media.clone(), run_media], &text, |e| {
            e.device == "/dev/sdb1" || e.device == "/dev/sdc1"
        });
        let mut got = scan.drives.clone();
        got.sort();
        let mut want = vec![m("My Disk"), m("NTFSFUSE"), m("EXF")];
        want.sort();
        assert_eq!(got, want);
        assert!(scan.problems.is_empty());
    }

    #[test]
    fn scan_reports_unusable_mount_with_os_error() {
        let tmp = Tmp::new();
        let media = tmp.0.join("media");
        // 挂载点不存在：access 失败，必须报告而不是静默跳过。
        let text = format!("/dev/sda1 {}/otto/gone ext4 rw 0 0\n", media.display());
        let scan = scan_with(std::slice::from_ref(&media), &text, |_| false);
        assert!(scan.drives.is_empty());
        assert_eq!(scan.problems.len(), 1);
        assert_eq!(scan.problems[0].path, media.join("otto/gone"));
        assert!(scan.problems[0].error.contains("os error 2"));
    }

    #[test]
    fn scan_reports_unreadable_user_dir() {
        use std::os::unix::fs::PermissionsExt;
        let tmp = Tmp::new();
        let media = tmp.0.join("media");
        let user = media.join("otto");
        std::fs::create_dir_all(&user).unwrap();
        std::fs::set_permissions(&user, std::fs::Permissions::from_mode(0o000)).unwrap();
        let root_user = std::fs::read_dir(&user).is_ok(); // root 读得进去，则跳过断言
        let scan = scan_with(std::slice::from_ref(&media), "", |_| false);
        if !root_user {
            assert_eq!(scan.problems.len(), 1);
            assert_eq!(scan.problems[0].path, user);
            assert!(scan.problems[0].error.contains("os error 13"));
        }
    }
}

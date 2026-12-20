//! 本机在家庭网络里的地址：主机名、`.local` 名和私网 IPv4。
//!
//! 只读系统接口（`gethostname` / `getifaddrs`，复用已有的 `libc`），不依赖配置里的
//! `PUBLIC_BASE_URL`：这里给出的永远是「在家里怎么连到这台盒子」，不涉及公网域名。

use std::net::Ipv4Addr;

use crate::models::system::AddressResponse;

/// 汇总本机地址。`port` 取自配置的监听端口。
pub fn local_addresses(port: u16) -> AddressResponse {
    let hostname = hostname();
    AddressResponse {
        mdns_name: format!("{hostname}.local"),
        hostname,
        port,
        lan_ips: lan_ips(),
    }
}

/// 主机名的第一段（去掉域名和已有的 `.local` 后缀）。取不到时退回 `cloud-home`。
fn hostname() -> String {
    let mut buf = [0u8; 256];
    // SAFETY: buf 可写且长度正确；gethostname 最多写入 len 字节。
    let rc = unsafe { libc::gethostname(buf.as_mut_ptr().cast(), buf.len()) };
    if rc != 0 {
        return "cloud-home".into();
    }
    let end = buf.iter().position(|b| *b == 0).unwrap_or(buf.len());
    short_name(&String::from_utf8_lossy(&buf[..end]))
}

fn short_name(raw: &str) -> String {
    let first = raw.split('.').next().unwrap_or("").trim();
    if first.is_empty() {
        "cloud-home".into()
    } else {
        first.to_string()
    }
}

/// 处于工作状态的非回环网卡上的私网 IPv4（10/8、172.16/12、192.168/16），去重排序。
fn lan_ips() -> Vec<Ipv4Addr> {
    let mut ips = Vec::new();
    let mut list: *mut libc::ifaddrs = std::ptr::null_mut();
    // SAFETY: getifaddrs 成功时返回需要 freeifaddrs 释放的链表；只在释放前读取。
    unsafe {
        if libc::getifaddrs(&mut list) != 0 {
            return ips;
        }
        let mut cur = list;
        while !cur.is_null() {
            let ifa = &*cur;
            let up = ifa.ifa_flags & libc::IFF_UP as u32 != 0;
            let loopback = ifa.ifa_flags & libc::IFF_LOOPBACK as u32 != 0;
            if up
                && !loopback
                && !ifa.ifa_addr.is_null()
                && i32::from((*ifa.ifa_addr).sa_family) == libc::AF_INET
            {
                let sin = &*(ifa.ifa_addr as *const libc::sockaddr_in);
                let ip = Ipv4Addr::from(u32::from_be(sin.sin_addr.s_addr));
                if ip.is_private() {
                    ips.push(ip);
                }
            }
            cur = ifa.ifa_next;
        }
        libc::freeifaddrs(list);
    }
    ips.sort();
    ips.dedup();
    ips
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_name_drops_domain_and_local_suffix() {
        assert_eq!(short_name("box.local"), "box");
        assert_eq!(short_name("box.example.net"), "box");
        assert_eq!(short_name("box"), "box");
        assert_eq!(short_name(""), "cloud-home");
        assert_eq!(short_name(".local"), "cloud-home");
    }

    #[test]
    fn addresses_are_private_only_and_consistent() {
        let a = local_addresses(8080);
        assert_eq!(a.port, 8080);
        assert_eq!(a.mdns_name, format!("{}.local", a.hostname));
        assert!(
            a.lan_ips
                .iter()
                .all(|ip| ip.is_private() && !ip.is_loopback())
        );
    }
}

//! 本机地址响应模型。

use std::net::Ipv4Addr;

use serde::Serialize;
use utoipa::ToSchema;

/// 这台盒子在家庭网络里的地址（只有本机地址，不含公网域名）。
#[derive(Debug, Serialize, ToSchema)]
pub struct AddressResponse {
    /// 主机名（不含域名后缀），例如 `home-box`。
    pub hostname: String,
    /// 服务监听端口。
    pub port: u16,
    /// 本机私网 IPv4 地址（10/8、172.16/12、192.168/16）；没有联网时为空数组。
    #[schema(value_type = Vec<String>)]
    pub lan_ips: Vec<Ipv4Addr>,
    /// `<hostname>.local`：同一局域网内通过 mDNS 解析的名字。
    pub mdns_name: String,
}

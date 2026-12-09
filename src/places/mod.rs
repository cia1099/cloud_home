//! 离线「地点」：把照片的 GPS 坐标换成最近的城市，完全在本机完成。
//!
//! 城市表 `cities.tsv` 编译进程序（GeoNames `cities15000`，CC BY 4.0，署名见 `NOTICE.md`）。
//! 坐标只在这里与内存里的表比较，本模块不依赖任何网络库，也永远不会把坐标发出去。

pub mod gcj02;

use std::sync::LazyLock;

/// 超过这个距离（公里）就认为附近没有城市（海上、荒野），不给出地点。
const MAX_DISTANCE_KM: f64 = 80.0;

struct City {
    name: &'static str,
    country: &'static str,
    lat: f64,
    lon: f64,
}

static CITIES: LazyLock<Vec<City>> = LazyLock::new(|| {
    include_str!("cities.tsv")
        .lines()
        .filter_map(|line| {
            let mut f = line.split('\t');
            Some(City {
                name: f.next()?,
                country: f.next()?,
                lat: f.next()?.parse().ok()?,
                lon: f.next()?.parse().ok()?,
            })
        })
        .collect()
});

/// 两点间的大圆距离（公里，haversine）。
fn distance_km(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let (p1, p2) = (lat1.to_radians(), lat2.to_radians());
    let dlat = p2 - p1;
    let dlon = (lon2 - lon1).to_radians();
    let a = (dlat / 2.0).sin().powi(2) + p1.cos() * p2.cos() * (dlon / 2.0).sin().powi(2);
    12_742.0 * a.sqrt().asin()
}

/// 最近的城市，形如 `Paris, FR`；坐标无效或附近没有城市时为 `None`。
pub fn lookup(lat: f64, lon: f64) -> Option<String> {
    if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
        return None;
    }
    CITIES
        .iter()
        .map(|c| (distance_km(lat, lon, c.lat, c.lon), c))
        .filter(|(d, _)| *d <= MAX_DISTANCE_KM)
        .min_by(|a, b| a.0.total_cmp(&b.0))
        .map(|(_, c)| format!("{}, {}", c.name, c.country))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nearby_coordinates_resolve_to_the_city_and_country_code() {
        assert_eq!(lookup(48.853, 2.349).as_deref(), Some("Paris, FR"));
        assert_eq!(lookup(35.690, 139.692).as_deref(), Some("Tokyo, JP"));
        assert_eq!(lookup(-33.868, 151.207).as_deref(), Some("Sydney, AU"));
    }

    /// 坐标的两个出口——地点查询与读取 EXIF 的照片服务——的源码里没有任何网络代码。
    #[test]
    fn the_modules_that_handle_coordinates_contain_no_network_code() {
        let banned = [
            ["req", "west"].concat(),
            ["hy", "per"].concat(),
            ["Tcp", "Stream"].concat(),
            ["Udp", "Socket"].concat(),
            ["std::", "net"].concat(),
            ["tokio::", "net"].concat(),
        ];
        for (name, src) in [
            ("places/mod.rs", include_str!("mod.rs")),
            (
                "photo_service.rs",
                include_str!("../services/photo_service.rs"),
            ),
        ] {
            for word in &banned {
                assert!(!src.contains(word.as_str()), "{name} 里出现了 {word}");
            }
        }
    }

    #[test]
    fn open_sea_and_invalid_coordinates_give_no_place() {
        assert_eq!(lookup(0.0, -30.0), None);
        assert_eq!(lookup(95.0, 10.0), None);
        assert_eq!(lookup(10.0, 200.0), None);
    }
}

//! 离线「地点」：把照片的 GPS 坐标换成最近的城市，完全在本机完成。
//!
//! 城市表 `cities.tsv` 编译进程序（GeoNames `cities15000`，CC BY 4.0，署名见 `NOTICE.md`），
//! 带简体 / 繁體中文城市名（R-104 d），按请求语言给出，缺失时退回英文。
//! 坐标只在这里与内存里的表比较，本模块不依赖任何网络库，也永远不会把坐标发出去。

pub mod gcj02;

use std::collections::HashMap;
use std::sync::LazyLock;

/// 地点名的语言：与 UI 的三种语言一一对应。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Lang {
    #[default]
    En,
    ZhHans,
    ZhHant,
}

impl Lang {
    /// 从 `Accept-Language` 头取语言：按 q 值从高到低（同值按出现顺序）取第一个认识的标签。
    /// 与 UI 的 `detectLocale` 同一规则：`zh-TW/HK/MO/Hant` 为繁體，其余 `zh` 为简体，`en` 与其他为英文。
    pub fn from_accept_language(header: &str) -> Self {
        let mut tags: Vec<(f32, &str)> = header
            .split(',')
            .filter_map(|part| {
                let mut it = part.split(';');
                let tag = it.next()?.trim();
                let q = it
                    .find_map(|p| p.trim().strip_prefix("q=")?.trim().parse::<f32>().ok())
                    .unwrap_or(1.0);
                (!tag.is_empty() && q > 0.0).then_some((q, tag))
            })
            .collect();
        tags.sort_by(|a, b| b.0.total_cmp(&a.0));
        for (_, tag) in tags {
            let lower = tag.to_ascii_lowercase();
            let mut parts = lower.split('-');
            match parts.next() {
                Some("zh") => {
                    return if parts.any(|p| matches!(p, "hant" | "tw" | "hk" | "mo")) {
                        Lang::ZhHant
                    } else {
                        Lang::ZhHans
                    };
                }
                Some("en") => return Lang::En,
                _ => {}
            }
        }
        Lang::En
    }
}

/// 超过这个距离（公里）就认为附近没有城市（海上、荒野），不给出地点。
const MAX_DISTANCE_KM: f64 = 80.0;

struct City {
    name: &'static str,
    country: &'static str,
    lat: f64,
    lon: f64,
    /// 简体 / 繁體中文名；数据里没有就是空串。
    zh_hans: &'static str,
    zh_hant: &'static str,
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
                zh_hans: f.next()?,
                zh_hant: f.next()?,
            })
        })
        .collect()
});

/// `名称, 国家代码` → 城市（同名同国取表里第一个）。
static BY_KEY: LazyLock<HashMap<(&'static str, &'static str), &'static City>> =
    LazyLock::new(|| {
        let mut map = HashMap::new();
        for c in CITIES.iter() {
            map.entry((c.name, c.country)).or_insert(c);
        }
        map
    });

/// 地点键（`Paris, FR`）里城市部分按 `lang` 的名称，不含国家；没有该语言的名称时退回英文名。
/// 键不在城市表里（不应发生）时原样给出逗号前的部分。
pub fn city_name(place: &str, lang: Lang) -> String {
    let (name, country) = place.rsplit_once(", ").unwrap_or((place, ""));
    let localized = BY_KEY.get(&(name, country)).map(|c| match lang {
        Lang::En => "",
        Lang::ZhHans => c.zh_hans,
        Lang::ZhHant => c.zh_hant,
    });
    match localized {
        Some(l) if !l.is_empty() => l.to_string(),
        _ => name.to_string(),
    }
}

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
    fn city_names_follow_the_language_and_fall_back_to_english() {
        assert_eq!(city_name("Paris, FR", Lang::En), "Paris");
        assert_eq!(city_name("Tokyo, JP", Lang::ZhHans), "东京");
        assert_eq!(city_name("Tokyo, JP", Lang::ZhHant), "東京");
        assert_eq!(city_name("New York City, US", Lang::ZhHans), "纽约市");
        assert_eq!(city_name("New York City, US", Lang::ZhHant), "紐約市");
        // 数据里没有中文名的城市退回英文名；未知键不 panic。
        assert_eq!(city_name("Paris, US", Lang::ZhHans), "Paris");
        assert_eq!(city_name("Nowhere, ZZ", Lang::ZhHant), "Nowhere");
    }

    #[test]
    fn accept_language_maps_to_the_three_languages() {
        let l = Lang::from_accept_language;
        assert_eq!(l("zh-Hant-TW,zh;q=0.8"), Lang::ZhHant);
        assert_eq!(l("zh-HK"), Lang::ZhHant);
        assert_eq!(l("zh-CN,zh;q=0.9,en;q=0.8"), Lang::ZhHans);
        assert_eq!(l("zh"), Lang::ZhHans);
        assert_eq!(l("en-US,en;q=0.9"), Lang::En);
        assert_eq!(l("fr-FR, zh-TW;q=0.5"), Lang::ZhHant);
        assert_eq!(l("en;q=0.3, zh-CN;q=0.9"), Lang::ZhHans);
        assert_eq!(l("fr"), Lang::En);
        assert_eq!(l(""), Lang::En);
    }

    #[test]
    fn open_sea_and_invalid_coordinates_give_no_place() {
        assert_eq!(lookup(0.0, -30.0), None);
        assert_eq!(lookup(95.0, 10.0), None);
        assert_eq!(lookup(10.0, 200.0), None);
    }
}

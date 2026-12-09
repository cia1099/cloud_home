//! WGS-84 → GCJ-02（火星坐标）。
//!
//! EXIF GPS 是 WGS-84。中国大陆的高德地图、谷歌地图的道路底图使用 GCJ-02（带偏移，
//! 约 300–700 米），直接把 WGS-84 坐标打到上面会错位；卫星图与大陆以外的地图不偏移。
//! 公式是公开的标准近似（克拉索夫斯基椭球参数 + 经验多项式），纯计算，不联网。

use std::f64::consts::PI;

const A: f64 = 6_378_245.0;
const EE: f64 = 0.006_693_421_622_965_943;

/// 偏移公式只在这个粗略的矩形里有意义（矩形外保证不偏移）。
fn in_china_box(lat: f64, lon: f64) -> bool {
    (0.8293..=55.8271).contains(&lat) && (72.004..=137.8347).contains(&lon)
}

fn transform_lat(x: f64, y: f64) -> f64 {
    let mut r = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * x.abs().sqrt();
    r += (20.0 * (6.0 * x * PI).sin() + 20.0 * (2.0 * x * PI).sin()) * 2.0 / 3.0;
    r += (20.0 * (y * PI).sin() + 40.0 * (y / 3.0 * PI).sin()) * 2.0 / 3.0;
    r + (160.0 * (y / 12.0 * PI).sin() + 320.0 * (y * PI / 30.0).sin()) * 2.0 / 3.0
}

fn transform_lon(x: f64, y: f64) -> f64 {
    let mut r = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * x.abs().sqrt();
    r += (20.0 * (6.0 * x * PI).sin() + 20.0 * (2.0 * x * PI).sin()) * 2.0 / 3.0;
    r += (20.0 * (x * PI).sin() + 40.0 * (x / 3.0 * PI).sin()) * 2.0 / 3.0;
    r + (150.0 * (x / 12.0 * PI).sin() + 300.0 * (x / 30.0 * PI).sin()) * 2.0 / 3.0
}

/// 中国大陆的 WGS-84 点对应的 GCJ-02 坐标；不在大陆（或无需偏移）为 `None`，
/// 此时 GCJ-02 与 WGS-84 相同。
///
/// 粗矩形也盖住日本西部、台湾、港澳、蒙古等，所以再用离线地点（`place`，形如 `Beijing, CN`）
/// 排除：已知附近城市属于别的国家 / 地区就不偏移。香港、澳门、台湾在谷歌与高德上不偏移。
pub fn from_wgs84(lat: f64, lon: f64, place: Option<&str>) -> Option<(f64, f64)> {
    if !in_china_box(lat, lon) || place.is_some_and(|p| !p.ends_with(", CN")) {
        return None;
    }
    let (x, y) = (lon - 105.0, lat - 35.0);
    let rad = lat.to_radians();
    let magic = 1.0 - EE * rad.sin().powi(2);
    let sqrt_magic = magic.sqrt();
    let d_lat = transform_lat(x, y) * 180.0 / (A * (1.0 - EE) / (magic * sqrt_magic) * PI);
    let d_lon = transform_lon(x, y) * 180.0 / (A / sqrt_magic * rad.cos() * PI);
    Some((lat + d_lat, lon + d_lon))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn beijing_is_shifted_by_a_few_hundred_metres() {
        // 天安门（WGS-84）：GCJ-02 约向东北偏 ~0.0013° 纬度、~0.0060° 经度。
        let (lat, lon) = from_wgs84(39.9087, 116.3975, Some("Beijing, CN")).unwrap();
        assert!((lat - 39.9087 - 0.0013).abs() < 0.0005, "lat {lat}");
        assert!((lon - 116.3975 - 0.0061).abs() < 0.0005, "lon {lon}");
    }

    #[test]
    fn points_outside_mainland_china_are_not_shifted() {
        assert_eq!(from_wgs84(48.853, 2.349, Some("Paris, FR")), None);
        assert_eq!(from_wgs84(35.690, 139.692, Some("Tokyo, JP")), None);
        // 粗矩形之内、但属于别的国家 / 地区
        assert_eq!(from_wgs84(34.69, 135.50, Some("Osaka, JP")), None);
        assert_eq!(from_wgs84(25.03, 121.56, Some("Taipei, TW")), None);
        assert_eq!(from_wgs84(22.32, 114.17, Some("Hong Kong, HK")), None);
    }

    #[test]
    fn unnamed_point_inside_the_box_is_shifted() {
        assert!(from_wgs84(31.2304, 121.4737, None).is_some());
    }
}

//! 按地点分组与地图坐标（R-099）。
//!
//! 与时间线、探索页共用 [`photo_service::photo_query`]，因此同样只含本人、未进回收站、
//! 不在隐藏资料夹、未被个别隐藏的图片；坐标只出现在对本人的响应里。

use serde::Serialize;
use utoipa::ToSchema;

use crate::db::Db;
use crate::error::AppResult;
use crate::models::file::{FILE_TYPE_FILE, IMAGE_MIME_PREFIX};
use crate::places::{self, Lang};
use crate::services::photo_service::{self, Gps, PhotoFilter};

/// 地图一次最多返回的点数（最新的在前）；超出时 `truncated` 为 true。
pub const MAX_MAP_POINTS: i64 = 20_000;

/// 一个地点分组（国家或城市）的汇总。
#[derive(Debug, Serialize, ToSchema)]
pub struct PlaceSummary {
    pub count: i64,
    /// 组内最新一张照片的 id，作封面。
    pub cover_file_id: String,
    /// 组内最新一张的拍摄时间（UTC）。
    pub newest_taken_at: String,
}

/// 一个城市。
#[derive(Debug, Serialize, ToSchema)]
pub struct PlaceCity {
    /// 城市名，按请求的 `Accept-Language` 本地化（如 `巴黎`），没有对应名称时是英文名 `Paris`。
    pub name: String,
    /// 直接用作 `GET /photos?place=` 的值，如 `Paris, FR`。
    pub place: String,
    #[serde(flatten)]
    pub summary: PlaceSummary,
}

/// 一个国家及其城市。
#[derive(Debug, Serialize, ToSchema)]
pub struct PlaceCountry {
    /// 两位国家代码（GeoNames，大写），如 `FR`；直接用作 `GET /photos?country=` 的值。
    /// 本地化名称由前端用 `Intl.DisplayNames` 生成。
    pub country: String,
    #[serde(flatten)]
    pub summary: PlaceSummary,
    /// 照片多的城市在前。
    pub cities: Vec<PlaceCity>,
}

/// `GET /photos/places` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct PlaceGroups {
    /// 照片多的国家在前（同数按代码）。
    pub countries: Vec<PlaceCountry>,
    /// 没有地点的照片（`GET /photos?no_place=true`）；没有这样的照片时为 null。
    pub no_location: Option<PlaceSummary>,
    /// 还没读扩展元数据的图片张数；大于 0 说明地点还在陆续补全。
    pub pending: i64,
}

/// 地图上的一个点。
#[derive(Debug, Serialize, ToSchema)]
pub struct MapPoint {
    pub id: String,
    pub gps: Gps,
    pub taken_at: String,
}

/// `GET /photos/map` 响应体：最新的在前。
#[derive(Debug, Serialize, ToSchema)]
pub struct MapPoints {
    pub points: Vec<MapPoint>,
    /// 为 true 表示照片多于 [`MAX_MAP_POINTS`]，只给了最新的那些。
    pub truncated: bool,
}

pub async fn groups(
    db: &Db,
    owner_id: &str,
    filter: &PhotoFilter,
    lang: Lang,
) -> AppResult<PlaceGroups> {
    let mut q = photo_service::photo_query(
        db,
        owner_id,
        filter,
        "SELECT place, COUNT(*), id, MAX(photo_at)",
    )
    .await?;
    q.push(" GROUP BY place ORDER BY COUNT(*) DESC, place ASC");
    let rows: Vec<(Option<String>, i64, String, String)> = q.build_query_as().fetch_all(db).await?;

    let mut countries: Vec<PlaceCountry> = Vec::new();
    let mut no_location = None;
    for (place, count, cover_file_id, newest_taken_at) in rows {
        let summary = PlaceSummary {
            count,
            cover_file_id,
            newest_taken_at,
        };
        let Some(place) = place else {
            no_location = Some(summary);
            continue;
        };
        // `城市, 国家代码`：城市名里本身可能有逗号，所以从最后一个 ", " 拆。
        let country = place.rsplit_once(", ").map_or("", |(_, c)| c).to_string();
        let name = places::city_name(&place, lang);
        match countries.iter_mut().find(|c| c.country == country) {
            Some(c) => {
                c.summary.count += summary.count;
                if summary.newest_taken_at > c.summary.newest_taken_at {
                    c.summary.newest_taken_at = summary.newest_taken_at.clone();
                    c.summary.cover_file_id = summary.cover_file_id.clone();
                }
                c.cities.push(PlaceCity {
                    name,
                    place,
                    summary,
                });
            }
            None => countries.push(PlaceCountry {
                country,
                summary: PlaceSummary {
                    count: summary.count,
                    cover_file_id: summary.cover_file_id.clone(),
                    newest_taken_at: summary.newest_taken_at.clone(),
                },
                cities: vec![PlaceCity {
                    name,
                    place,
                    summary,
                }],
            }),
        }
    }
    // 行已按城市照片数排序；国家按合计重新排。
    countries.sort_by(|a, b| {
        b.summary
            .count
            .cmp(&a.summary.count)
            .then_with(|| a.country.cmp(&b.country))
    });

    // 含回收站里的图片：后台回填也会读它们，所以「还在读」以回填队列为准。
    let (pending,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM files WHERE owner_id = ? AND extra_scanned = 0 \
         AND file_type = ? AND mime_type LIKE ?",
    )
    .bind(owner_id)
    .bind(FILE_TYPE_FILE)
    .bind(format!("{IMAGE_MIME_PREFIX}%"))
    .fetch_one(db)
    .await?;

    Ok(PlaceGroups {
        countries,
        no_location,
        pending,
    })
}

pub async fn map_points(db: &Db, owner_id: &str, filter: &PhotoFilter) -> AppResult<MapPoints> {
    let mut q = photo_service::photo_query(
        db,
        owner_id,
        filter,
        "SELECT id, gps_lat, gps_lon, place, photo_at",
    )
    .await?;
    q.push(
        " AND gps_lat IS NOT NULL AND gps_lon IS NOT NULL \
         ORDER BY photo_at DESC, id DESC LIMIT ",
    );
    q.push_bind(MAX_MAP_POINTS + 1);
    let mut rows: Vec<(String, f64, f64, Option<String>, String)> =
        q.build_query_as().fetch_all(db).await?;
    let truncated = rows.len() as i64 > MAX_MAP_POINTS;
    rows.truncate(MAX_MAP_POINTS as usize);
    Ok(MapPoints {
        points: rows
            .into_iter()
            .map(|(id, lat, lon, place, taken_at)| MapPoint {
                id,
                gps: Gps::new(lat, lon, place.as_deref()),
                taken_at,
            })
            .collect(),
        truncated,
    })
}

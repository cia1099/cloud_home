//! 地图配置与高德安全代理（R-099）。
//!
//! 服务端从不向任何第三方发送照片坐标：浏览器自己向服务商加载底图并在本地打点。
//! 这里只做两件事：告诉浏览器配置了哪些服务商（含它们本来就要给浏览器的公开 Key），
//! 以及替高德的 JS API 附加只留在服务端的安全密钥（jscode）。

use std::sync::LazyLock;
use std::time::Duration;

use axum::extract::{Path as AxumPath, RawQuery, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use axum::http::{HeaderValue, StatusCode};
use axum::response::Response;
use serde::Serialize;
use utoipa::ToSchema;

use crate::auth::AuthUser;
use crate::error::{AppError, AppResult, ErrorResponse};
use crate::openapi::ApiResponse;
use crate::places::Lang;
use crate::services::photo_service::{self, MapsChoice};
use crate::state::AppState;

/// 高德 Web 服务的固定上游；代理只会访问它。
const AMAP_UPSTREAM: &str = "https://restapi.amap.com";
/// 前端把高德 `serviceHost` 设成此路径（再加 `/`）。
const AMAP_SERVICE_PATH: &str = "/api/v1/maps/amap/service";
/// 上游响应体上限（定位 / 搜索等 JSON 很小）。
const MAX_UPSTREAM_BYTES: usize = 2 * 1024 * 1024;

/// 一个已配置的地图服务商。
#[derive(Debug, Serialize, ToSchema)]
pub struct MapProvider {
    /// `google` 或 `amap`。
    pub id: &'static str,
    /// 浏览器 API Key。它本来就会出现在页面里，属于公开信息，须在服务商控制台限制来源；
    /// 安全密钥永远不在这里。
    pub api_key: String,
    /// 仅 `google`：地图 ID（可能为 null）。
    pub map_id: Option<String>,
    /// 仅 `amap`：把高德 `_AMapSecurityConfig.serviceHost` 设为「站点来源 + 此路径」（路径已含 `/api/v1`），
    /// 安全密钥由服务端在代理时附加。
    pub service_path: Option<&'static str>,
}

/// `GET /maps/config` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct MapsConfigResponse {
    /// 已配置的服务商（google 在前）；空数组表示没有配置，UI 不应显示地图。
    pub providers: Vec<MapProvider>,
    /// 账户自己选的服务商（`PATCH /me/photos-settings` 的 `maps_provider`）：`google` / `amap` / `unset`。
    pub choice: MapsChoice,
    /// UI 实际该用的服务商 id：账户的选择（须已配置）优先；否则两家都配置时默认谷歌，
    /// 但请求的 `Accept-Language` 是简体中文时默认高德；只配置一家就是那一家；都没配置为 null。
    pub effective_provider: Option<&'static str>,
}

/// 见 [`MapsConfigResponse::effective_provider`]。`providers` 里 google 在前。
fn effective_provider(
    providers: &[MapProvider],
    choice: MapsChoice,
    lang: Lang,
) -> Option<&'static str> {
    let has = |id: &str| providers.iter().any(|p| p.id == id);
    match choice {
        MapsChoice::Google | MapsChoice::Amap if has(choice.as_str()) => Some(choice.as_str()),
        _ if has("google") && has("amap") => Some(if lang == Lang::ZhHans {
            "amap"
        } else {
            "google"
        }),
        _ => providers.first().map(|p| p.id),
    }
}

/// GET /maps/config
#[utoipa::path(
    get,
    path = "/maps/config",
    tag = "maps",
    responses(
        (status = 200, description = "已配置的地图服务商与其浏览器 Key（不含任何安全密钥）", body = ApiResponse<MapsConfigResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn config(
    State(state): State<AppState>,
    user: AuthUser,
    lang: Lang,
) -> AppResult<ApiResponse<MapsConfigResponse>> {
    let maps = &state.config.maps;
    let mut providers = Vec::new();
    if let Some(key) = &maps.google_api_key {
        providers.push(MapProvider {
            id: "google",
            api_key: key.clone(),
            map_id: maps.google_map_id.clone(),
            service_path: None,
        });
    }
    // 没有安全密钥的高德 Key 在 JS API 2.0 里不能用，所以两者齐全才算配置好。
    if let (Some(key), Some(_)) = (&maps.amap_key, &maps.amap_security_code) {
        providers.push(MapProvider {
            id: "amap",
            api_key: key.clone(),
            map_id: None,
            service_path: Some(AMAP_SERVICE_PATH),
        });
    }
    let choice = photo_service::get_maps_choice(&state.db, &user.user_id).await?;
    Ok(ApiResponse::new(MapsConfigResponse {
        effective_provider: effective_provider(&providers, choice, lang),
        providers,
        choice,
    }))
}

static HTTP: LazyLock<reqwest::Client> = LazyLock::new(|| {
    // reqwest 用 rustls-no-provider：TLS 提供者由启动时创建的 `Updater` 装好（见 update/mod.rs），
    // 这里只在第一个请求到来时才构造客户端，因此一定已就绪。
    reqwest::Client::builder()
        .user_agent(format!("cloud_home-maps/{}", crate::version::VERSION))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .expect("创建 HTTP 客户端")
});

/// 路径只允许普通字符的段，挡住 `..`、编码与空段，上游固定所以不会变成开放代理。
fn safe_path(path: &str) -> bool {
    !path.is_empty()
        && path.split('/').all(|seg| {
            !seg.is_empty()
                && seg != "."
                && seg != ".."
                && seg
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-')
        })
}

/// 去掉浏览器自带的 `jscode`（只信服务端的），再附加真正的安全密钥。
fn upstream_url(path: &str, query: Option<&str>, code: &str) -> String {
    let mut url = format!("{AMAP_UPSTREAM}/{path}?");
    for pair in query.unwrap_or("").split('&').filter(|p| !p.is_empty()) {
        if pair.split('=').next() != Some("jscode") {
            url.push_str(pair);
            url.push('&');
        }
    }
    url.push_str("jscode=");
    url.push_str(code);
    url
}

/// GET /maps/amap/service/{path}
#[utoipa::path(
    get,
    path = "/maps/amap/service/{*path}",
    tag = "maps",
    params(("path" = String, Path, description = "高德 Web 服务路径，如 v3/geocode/regeo")),
    responses(
        (status = 200, description = "高德 restapi.amap.com 的原样响应（服务端已附加安全密钥）"),
        (status = 400, description = "路径无效", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "未配置高德", body = ErrorResponse),
        (status = 502, description = "上游不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn amap_service(
    State(state): State<AppState>,
    _user: AuthUser,
    AxumPath(path): AxumPath<String>,
    RawQuery(query): RawQuery,
) -> AppResult<Response> {
    let maps = &state.config.maps;
    let (Some(_), Some(code)) = (&maps.amap_key, &maps.amap_security_code) else {
        return Err(AppError::NotFound);
    };
    if !safe_path(&path) {
        return Err(AppError::BadRequest("路径无效".into()));
    }
    let upstream = HTTP
        .get(upstream_url(&path, query.as_deref(), code))
        .send()
        .await
        .map_err(|_| AppError::BadGateway)?;
    let status =
        StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let content_type = upstream.headers().get(CONTENT_TYPE).cloned();
    let body = upstream.bytes().await.map_err(|_| AppError::BadGateway)?;
    if body.len() > MAX_UPSTREAM_BYTES {
        return Err(AppError::BadGateway);
    }
    let mut res = Response::new(axum::body::Body::from(body));
    *res.status_mut() = status;
    res.headers_mut().insert(
        CONTENT_TYPE,
        content_type.unwrap_or(HeaderValue::from_static("application/json")),
    );
    res.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn provider(id: &'static str) -> MapProvider {
        MapProvider {
            id,
            api_key: String::new(),
            map_id: None,
            service_path: None,
        }
    }

    #[test]
    fn effective_provider_follows_choice_then_language_then_what_is_configured() {
        let both = [provider("google"), provider("amap")];
        let only_google = [provider("google")];
        let only_amap = [provider("amap")];
        let eff = effective_provider;
        // 没选过：谷歌，简体中文界面是高德（繁體与英文仍是谷歌）。
        assert_eq!(eff(&both, MapsChoice::Unset, Lang::En), Some("google"));
        assert_eq!(eff(&both, MapsChoice::Unset, Lang::ZhHant), Some("google"));
        assert_eq!(eff(&both, MapsChoice::Unset, Lang::ZhHans), Some("amap"));
        // 选了就按选的，不看语言。
        assert_eq!(eff(&both, MapsChoice::Google, Lang::ZhHans), Some("google"));
        assert_eq!(eff(&both, MapsChoice::Amap, Lang::En), Some("amap"));
        // 只配置一家：就是那一家，选了没配置的那家也忽略。
        assert_eq!(
            eff(&only_google, MapsChoice::Unset, Lang::ZhHans),
            Some("google")
        );
        assert_eq!(
            eff(&only_google, MapsChoice::Amap, Lang::En),
            Some("google")
        );
        assert_eq!(eff(&only_amap, MapsChoice::Google, Lang::En), Some("amap"));
        assert_eq!(eff(&[], MapsChoice::Amap, Lang::ZhHans), None);
    }

    #[test]
    fn path_check_blocks_traversal_and_odd_segments() {
        assert!(safe_path("v3/geocode/regeo"));
        assert!(safe_path("v4/map/styles"));
        for bad in [
            "",
            "../x",
            "v3/../x",
            "v3//x",
            "/v3",
            "v3/%2e%2e/x",
            "v3/a?b",
            "v3/a b",
            ".",
        ] {
            assert!(!safe_path(bad), "{bad:?}");
        }
    }

    #[test]
    fn upstream_url_replaces_a_client_supplied_jscode() {
        let u = upstream_url("v3/x", Some("key=K&jscode=EVIL&a=1"), "SECRET");
        assert_eq!(u, "https://restapi.amap.com/v3/x?key=K&a=1&jscode=SECRET");
        assert_eq!(
            upstream_url("v3/x", None, "S"),
            "https://restapi.amap.com/v3/x?jscode=S"
        );
    }
}

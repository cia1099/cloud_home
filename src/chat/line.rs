//! LINE 提供方（R-068）：LINE 只会把事件 POST 到公网 webhook，盒子不开入站端口，所以事件由
//! 本仓库的长轮询中继（`relay/line/`，契约见 `spec/admin_chat.md`）接住，盒子**出站**长轮询取走；
//! 发消息则由盒子直接调 LINE Messaging API（channel access token 只在盒子上）。
//!
//! 令牌只出现在 `Authorization` 头里；reqwest 的错误一律先 `without_url()` 再转成文本，
//! 任何日志、错误信息都不含令牌和中继密钥。

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, RETRY_AFTER};
use reqwest::{Method, RequestBuilder};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use super::pairing::normalize;
use super::provider::{
    Agent, BoxFut, ChatError, ChatProvider, ErrorKind, MemberLinks, Message, MessageRef,
    QuotaReading, Sender, Update,
};
use super::telegram::parse_command;
use crate::config::RelayConfig;

pub const API: &str = "https://api.line.me";
/// 中继长轮询等待秒数（与 Telegram 长轮询同一契约）；客户端超时要比它长。
const POLL_SECS: u64 = 25;
const CALL_TIMEOUT: Duration = Duration::from_secs(15);
/// 文本消息上限 5000 字符；带按钮的 flex 消息 altText 上限 400 字符。
const TEXT_MAX: usize = 5000;
const ALT_TEXT_MAX: usize = 400;
/// 按钮标签上限 20 字符；postback data 上限 300 字符。
const LABEL_MAX: usize = 20;

pub struct LineProvider {
    http: reqwest::Client,
    api: String,
    /// Channel access token——密钥，永不输出。
    token: String,
    relay_url: String,
    /// 中继盒子密钥——密钥，永不输出。
    relay_key: String,
    /// 已确认的中继游标（下一次轮询带回去，即对此前事件的确认）。
    cursor: Mutex<String>,
    /// `GET /v2/bot/info` 的结果（basic id 与名称基本不变，只取一次）。
    agent: Mutex<Option<Agent>>,
    /// 发送者显示名缓存（只在配对 / 绑定时查询）。
    names: Mutex<HashMap<String, String>>,
}

impl LineProvider {
    pub fn new(api: &str, token: &str, relay: &RelayConfig) -> anyhow::Result<Self> {
        Ok(Self {
            http: super::http_client()?,
            api: api.trim_end_matches('/').to_string(),
            token: token.to_string(),
            relay_url: relay.url.clone(),
            relay_key: relay.key.clone(),
            cursor: Mutex::new("0".into()),
            agent: Mutex::new(None),
            names: Mutex::new(HashMap::new()),
        })
    }

    /// 调 LINE Messaging API；`recipient` 为真表示这次调用针对某位收件人（403 才算对方不可达）。
    async fn call<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
        recipient: bool,
    ) -> Result<T, ChatError> {
        let mut req = self
            .http
            .request(method, format!("{}{path}", self.api))
            .header(AUTHORIZATION, format!("Bearer {}", self.token))
            .timeout(CALL_TIMEOUT);
        if let Some(body) = body {
            req = req
                .header(CONTENT_TYPE, "application/json")
                .body(body.to_string());
        }
        send(req, "line", |status, text, retry| {
            classify(status, text, recipient, retry)
        })
        .await
    }

    /// 向中继取事件；`after` 同时是对此前事件的确认。
    async fn relay_poll(&self, after: &str, timeout: u64) -> Result<RelayBatch, ChatError> {
        let mut url = reqwest::Url::parse(&format!("{}/updates", self.relay_url))
            .map_err(|_| ChatError::temporary("line relay: CHAT_LINE_RELAY_URL 不是有效的 URL"))?;
        url.query_pairs_mut()
            .append_pair("after", after)
            .append_pair("timeout", &timeout.to_string());
        let req = self
            .http
            .get(url)
            .header(AUTHORIZATION, format!("Bearer {}", self.relay_key))
            .timeout(Duration::from_secs(timeout) + CALL_TIMEOUT);
        send(req, "line relay", classify_relay).await
    }

    async fn agent_info(&self) -> Result<Agent, ChatError> {
        let cached = self.agent.lock().unwrap().clone();
        if let Some(agent) = cached {
            return Ok(agent);
        }
        let info: RawInfo = self.call(Method::GET, "/v2/bot/info", None, false).await?;
        let basic_id = info
            .basic_id
            .ok_or_else(|| ChatError::temporary("line /v2/bot/info: 官方账号没有 basic id"))?;
        let agent = Agent {
            name: info.display_name.unwrap_or_else(|| basic_id.clone()),
            friend_link: Some(format!("https://line.me/R/ti/p/{basic_id}")),
            username: basic_id.trim_start_matches('@').to_string(),
        };
        *self.agent.lock().unwrap() = Some(agent.clone());
        Ok(agent)
    }

    /// 发送者显示名（仅配对 / 绑定时用）；查不到（未加好友等）就用通用名。
    async fn display_name(&self, user_id: &str) -> String {
        let cached = self.names.lock().unwrap().get(user_id).cloned();
        if let Some(name) = cached {
            return name;
        }
        let profile: Result<RawProfile, _> = self
            .call(
                Method::GET,
                &format!("/v2/bot/profile/{user_id}"),
                None,
                true,
            )
            .await;
        let name = profile
            .map(|p| p.display_name)
            .unwrap_or_else(|_| "LINE".into());
        self.names
            .lock()
            .unwrap()
            .insert(user_id.to_string(), name.clone());
        name
    }

    async fn push(&self, chat: &str, msg: &Message) -> Result<MessageRef, ChatError> {
        let body = json!({ "to": chat, "messages": [line_message(msg)] });
        let sent: RawPushResponse = self
            .call(Method::POST, "/v2/bot/message/push", Some(body), true)
            .await?;
        Ok(MessageRef {
            chat: chat.to_string(),
            id: sent
                .sent_messages
                .first()
                .map(|m| m.id.clone())
                .unwrap_or_default(),
        })
    }

    /// 把一条中继事件归一化；只认文本指令 / 绑定码与按钮点击，其余一律丢弃。
    async fn normalize_event(&self, ev: RelayEvent) -> Option<Update> {
        let private = ev.chat_type == "user";
        let user_id = ev.user_id?;
        let chat = ev.chat_id.unwrap_or_else(|| user_id.clone());
        let sender = |label: String| Sender {
            id: user_id.clone(),
            label,
            chat: chat.clone(),
            private,
        };
        match ev.kind.as_str() {
            "message" => {
                let (name, args) = parse_text(ev.text.as_deref()?)?;
                // 只有可能建立配对 / 绑定的指令才查显示名，陌生人刷消息不会触发额外调用。
                let label = if private && matches!(name.as_str(), "pair" | "start") {
                    self.display_name(&user_id).await
                } else {
                    "LINE".into()
                };
                Some(Update::Command {
                    from: sender(label),
                    name,
                    args,
                })
            }
            "postback" => Some(Update::ButtonPress {
                from: sender("LINE".into()),
                message: MessageRef {
                    chat: chat.clone(),
                    id: ev.id,
                },
                token: ev.data?,
                // LINE 的按钮点击不需要应答。
                ack: String::new(),
            }),
            // 加好友 / 取消好友（含屏蔽）：只关心一对一聊天。
            "follow" | "unfollow" if private => Some(Update::Friend {
                from: sender("LINE".into()),
                following: ev.kind == "follow",
            }),
            _ => None,
        }
    }
}

/// 发请求并解析 JSON；失败按 `classify` 归类。错误文本里不含 URL（令牌 / 密钥不会出现）。
async fn send<T: DeserializeOwned>(
    req: RequestBuilder,
    what: &str,
    classify: impl Fn(u16, &str, Option<Duration>) -> ErrorKind,
) -> Result<T, ChatError> {
    let resp = req
        .send()
        .await
        .map_err(|e| ChatError::temporary(format!("{what}: {}", e.without_url())))?;
    let status = resp.status();
    let retry = resp
        .headers()
        .get(RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.trim().parse::<u64>().ok())
        .map(Duration::from_secs);
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| ChatError::temporary(format!("{what}: {}", e.without_url())))?;
    if status.is_success() {
        return serde_json::from_slice(&bytes)
            .map_err(|_| ChatError::temporary(format!("{what}: HTTP {status}, 响应无法解析")));
    }
    let text = serde_json::from_slice::<RawError>(&bytes)
        .map(|e| e.message)
        .unwrap_or_default();
    Err(ChatError::new(
        classify(status.as_u16(), &text, retry),
        format!("{what}: HTTP {status} {text}"),
    ))
}

/// LINE Messaging API 的 HTTP 状态码 + 错误 `message` → 失败种类。
/// 这是整个提供方里唯一认识 LINE 错误码的地方（来源见 `spec/admin_chat.md` 的 LINE 一节）。
///
/// - 401（channel access token 无效 / 过期 / 被撤销）→ 凭据被拒；
/// - 针对收件人的调用：403（对方屏蔽或未加好友）与 400 的 `to` 无效 → 该收件人不可达；
/// - 429（限流、当月额度用尽）与 5xx、其余一切未知情形 → 暂时性故障（带上 `Retry-After`）。
fn classify(status: u16, message: &str, recipient: bool, retry: Option<Duration>) -> ErrorKind {
    match status {
        401 => ErrorKind::CredentialsRejected,
        403 if recipient => ErrorKind::RecipientUnreachable,
        400 if recipient && message.contains("'to'") => ErrorKind::RecipientUnreachable,
        _ => ErrorKind::Temporary { retry_after: retry },
    }
}

/// 中继的 HTTP 状态码 → 失败种类：盒子密钥被拒（401 / 403）等同凭据被拒，其余都是暂时性故障。
fn classify_relay(status: u16, _message: &str, retry: Option<Duration>) -> ErrorKind {
    match status {
        401 | 403 => ErrorKind::CredentialsRejected,
        _ => ErrorKind::Temporary { retry_after: retry },
    }
}

/// 文本 → 指令。`/pair ABCD` 这类斜杠指令照 Telegram 解析；
/// 不带斜杠且规整后正好是一个绑定码形状（8 位字母数字，允许空格 / 连字符）的文本就是成员绑定码
/// （LINE 没有 `start` 参数，成员把码当普通消息发过来），归一成 `start <code>`；其余文字丢弃。
fn parse_text(text: &str) -> Option<(String, String)> {
    if let Some(cmd) = parse_command(text) {
        return Some(cmd);
    }
    let t = text.trim();
    let shaped = !t.is_empty()
        && t.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == ' ' || c == '-');
    let code = normalize(t);
    (shaped && code.len() == 8).then(|| ("start".to_string(), code))
}

/// 一条 LINE 消息对象：无按钮是纯文本；有按钮是 flex 气泡（正文 + 每个按钮一行 postback）。
/// 不用 template buttons，因为它的正文只有 160 字符，审批通知放不下。
fn line_message(msg: &Message) -> Value {
    if msg.buttons.is_empty() {
        return json!({ "type": "text", "text": truncate(&msg.text, TEXT_MAX) });
    }
    let buttons: Vec<Value> = msg
        .buttons
        .iter()
        .map(|b| {
            json!({
                "type": "button",
                "style": "primary",
                "action": {
                    "type": "postback",
                    "label": truncate(&b.label, LABEL_MAX),
                    "data": b.token,
                },
            })
        })
        .collect();
    json!({
        "type": "flex",
        "altText": truncate(&msg.text, ALT_TEXT_MAX),
        "contents": {
            "type": "bubble",
            "body": {
                "type": "box",
                "layout": "vertical",
                "contents": [{ "type": "text", "text": truncate(&msg.text, TEXT_MAX), "wrap": true }],
            },
            "footer": { "type": "box", "layout": "vertical", "spacing": "sm", "contents": buttons },
        },
    })
}

fn truncate(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let mut out: String = s.chars().take(max - 1).collect();
    out.push('…');
    out
}

impl ChatProvider for LineProvider {
    fn send<'a>(&'a self, chat: &'a str, msg: &'a Message) -> BoxFut<'a, MessageRef> {
        Box::pin(async move { self.push(chat, msg).await })
    }

    /// LINE 不能编辑已发出的消息：决定之后的「已批准 / 已拒绝」改发一条跟进消息，
    /// 原消息保留（令牌单次有效，再点按钮只会得到「已处理」）。
    fn edit<'a>(&'a self, target: &'a MessageRef, msg: &'a Message) -> BoxFut<'a, ()> {
        Box::pin(async move { self.push(&target.chat, msg).await.map(|_| ()) })
    }

    fn ack_button<'a>(&'a self, _ack: &'a str) -> BoxFut<'a, ()> {
        Box::pin(async move { Ok(()) })
    }

    fn member_links<'a>(&'a self, code: &'a str) -> BoxFut<'a, MemberLinks> {
        Box::pin(async move {
            let agent = self.agent_info().await?;
            Ok(MemberLinks {
                // 绑定码只含大写字母与数字，不需要百分号编码。
                link: format!("https://line.me/R/oaMessage/@{}/?{code}", agent.username),
                bot_username: agent.username,
                friend_link: agent.friend_link,
            })
        })
    }

    fn agent(&self) -> BoxFut<'_, Agent> {
        Box::pin(async move { self.agent_info().await })
    }

    /// 预填 `/pair <code>`（`/` 与空格要百分号编码；配对码只含大写字母与数字）。
    fn pairing_link<'a>(&'a self, code: &'a str) -> BoxFut<'a, Option<String>> {
        Box::pin(async move {
            let agent = self.agent_info().await?;
            Ok(Some(format!(
                "https://line.me/R/oaMessage/@{}/?%2Fpair%20{code}",
                agent.username
            )))
        })
    }

    /// 额度上限（`/v2/bot/message/quota`）+ 本月已用（`/v2/bot/message/quota/consumption`）。
    fn quota(&self) -> BoxFut<'_, Option<QuotaReading>> {
        Box::pin(async move {
            let quota: RawQuota = self
                .call(Method::GET, "/v2/bot/message/quota", None, false)
                .await?;
            let used: RawConsumption = self
                .call(
                    Method::GET,
                    "/v2/bot/message/quota/consumption",
                    None,
                    false,
                )
                .await?;
            Ok(Some(QuotaReading {
                limit: if quota.kind == "limited" {
                    quota.value
                } else {
                    None
                },
                used: used.total_usage,
            }))
        })
    }

    /// 核对两样东西：channel access token（`/v2/bot/info`）与中继盒子密钥（`timeout=0` 的即时轮询，
    /// 不推进游标，所以不会吞事件）。
    fn check_credentials(&self) -> BoxFut<'_, ()> {
        Box::pin(async move {
            let _: RawInfo = self.call(Method::GET, "/v2/bot/info", None, false).await?;
            let after = self.cursor.lock().unwrap().clone();
            self.relay_poll(&after, 0).await?;
            Ok(())
        })
    }

    fn next_updates(&self) -> BoxFut<'_, Vec<Update>> {
        Box::pin(async move {
            let after = self.cursor.lock().unwrap().clone();
            let batch = self.relay_poll(&after, POLL_SECS).await?;
            *self.cursor.lock().unwrap() = batch.cursor;
            let mut out = Vec::new();
            for ev in batch.events {
                out.extend(self.normalize_event(ev).await);
            }
            Ok(out)
        })
    }
}

#[derive(Deserialize)]
struct RawError {
    #[serde(default)]
    message: String,
}

#[derive(Deserialize)]
struct RawInfo {
    #[serde(rename = "basicId")]
    basic_id: Option<String>,
    #[serde(rename = "displayName")]
    display_name: Option<String>,
}

#[derive(Deserialize)]
struct RawQuota {
    /// `limited`（有上限）或 `none`（无上限）。
    #[serde(rename = "type")]
    kind: String,
    value: Option<i64>,
}

#[derive(Deserialize)]
struct RawConsumption {
    #[serde(rename = "totalUsage")]
    total_usage: i64,
}

#[derive(Deserialize)]
struct RawProfile {
    #[serde(rename = "displayName")]
    display_name: String,
}

#[derive(Deserialize)]
struct RawPushResponse {
    #[serde(rename = "sentMessages", default)]
    sent_messages: Vec<RawSent>,
}

#[derive(Deserialize)]
struct RawSent {
    id: String,
}

/// 中继 `GET /updates` 的响应（契约见 `spec/admin_chat.md`）。
#[derive(Deserialize)]
struct RelayBatch {
    cursor: String,
    events: Vec<RelayEvent>,
}

#[derive(Deserialize)]
struct RelayEvent {
    /// LINE 的 `webhookEventId`。
    id: String,
    #[serde(rename = "type")]
    kind: String,
    user_id: Option<String>,
    /// `user` | `group` | `room`。
    chat_type: String,
    /// 回复要发往的会话：私聊是 userId，群 / 多人聊天是 groupId / roomId。
    chat_id: Option<String>,
    text: Option<String>,
    data: Option<String>,
}

#[cfg(test)]
mod tests;

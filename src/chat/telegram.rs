//! Telegram Bot API 提供方：HTTPS 长轮询，只发起出站连接（不开入站端口、不用 webhook）。
//!
//! 令牌在 URL 里，所以：不 `derive(Debug)`；reqwest 的错误一律先 `without_url()`
//! 再转成文本；任何日志、错误信息都不含令牌。

use std::sync::Mutex;
use std::time::Duration;

use reqwest::header::CONTENT_TYPE;
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use super::provider::{
    Agent, BoxFut, ChatError, ChatProvider, ErrorKind, MemberLinks, Message, MessageRef,
    QuotaReading, Sender, Update,
};

const API: &str = "https://api.telegram.org";
/// 服务端长轮询等待秒数；客户端超时要比它长。
const POLL_SECS: u64 = 30;

pub struct TelegramProvider {
    http: reqwest::Client,
    /// `https://api.telegram.org/bot<token>`——含密钥，永不输出。
    base: String,
    /// 下一次 getUpdates 的 offset（已确认的最大 update_id + 1）。
    offset: Mutex<i64>,
    /// `getMe` 的结果（用户名不会变，只取一次）。
    agent: Mutex<Option<Agent>>,
}

impl TelegramProvider {
    pub fn new(token: &str) -> anyhow::Result<Self> {
        Ok(Self {
            http: super::http_client()?,
            base: format!("{API}/bot{token}"),
            offset: Mutex::new(0),
            agent: Mutex::new(None),
        })
    }

    /// 机器人资料：第一次 `getMe`，之后用缓存。
    async fn agent_info(&self) -> Result<Agent, ChatError> {
        let cached = self.agent.lock().unwrap().clone();
        if let Some(agent) = cached {
            return Ok(agent);
        }
        let me: RawMe = self.call("getMe", json!({}), CALL_TIMEOUT).await?;
        let username = me
            .username
            .ok_or_else(|| ChatError::temporary("telegram getMe: 机器人没有用户名"))?;
        let agent = Agent {
            name: me.first_name.unwrap_or_else(|| username.clone()),
            username,
            friend_link: None,
        };
        *self.agent.lock().unwrap() = Some(agent.clone());
        Ok(agent)
    }

    async fn call<T: DeserializeOwned>(
        &self,
        method: &str,
        body: Value,
        timeout: Duration,
    ) -> Result<T, ChatError> {
        let resp = self
            .http
            .post(format!("{}/{method}", self.base))
            .header(CONTENT_TYPE, "application/json")
            .body(body.to_string())
            .timeout(timeout)
            .send()
            .await
            .map_err(|e| ChatError::temporary(format!("telegram {method}: {}", e.without_url())))?;
        let status = resp.status();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| ChatError::temporary(format!("telegram {method}: {}", e.without_url())))?;
        // 解析失败（比如网关返回的 HTML）时仍按 HTTP 状态码归类。
        let env: Envelope<T> = serde_json::from_slice(&bytes).unwrap_or(Envelope {
            ok: false,
            result: None,
            description: None,
            parameters: None,
        });
        match (env.ok, env.result) {
            (true, Some(r)) => Ok(r),
            _ => {
                let retry_after = env.parameters.and_then(|p| p.retry_after);
                let kind = classify(status.as_u16(), env.description.as_deref(), retry_after);
                Err(ChatError::new(
                    kind,
                    format!(
                        "telegram {method}: HTTP {status} {}",
                        env.description.as_deref().unwrap_or("响应无法解析")
                    ),
                ))
            }
        }
    }
}

/// Telegram 的 HTTP 状态码 + `description` + `parameters.retry_after` → 失败种类。
/// 这是整个提供方里唯一认识 Telegram 错误码的地方。
///
/// - 401（令牌被撤销）与 404（令牌格式无效时 Bot API 的回答）→ 凭据被拒；
/// - 403（机器人被屏蔽 / 用户已停用 / 被踢出）与 400 "chat not found" → 该收件人不可达；
/// - 429 与 5xx、其余一切未知情形 → 暂时性故障（429 带上 `retry_after`）。
fn classify(status: u16, description: Option<&str>, retry_after: Option<u64>) -> ErrorKind {
    let desc = description.unwrap_or("").to_ascii_lowercase();
    match status {
        401 | 404 => ErrorKind::CredentialsRejected,
        403 => ErrorKind::RecipientUnreachable,
        400 if desc.contains("chat not found") => ErrorKind::RecipientUnreachable,
        _ => ErrorKind::Temporary {
            retry_after: retry_after.map(Duration::from_secs),
        },
    }
}

/// Telegram 深链自带绑定码：点开即在聊天里发出 `/start <code>`，没有「先加好友」这一步。
fn start_links(bot_username: String, code: &str) -> MemberLinks {
    MemberLinks {
        link: format!("https://t.me/{bot_username}?start={code}"),
        bot_username,
        friend_link: None,
    }
}

const CALL_TIMEOUT: Duration = Duration::from_secs(15);

/// inline keyboard：一行按钮；空列表即移除键盘。
fn markup(msg: &Message) -> Value {
    let row: Vec<Value> = msg
        .buttons
        .iter()
        .map(|b| json!({ "text": b.label, "callback_data": b.token }))
        .collect();
    if row.is_empty() {
        json!({ "inline_keyboard": [] })
    } else {
        json!({ "inline_keyboard": [row] })
    }
}

impl ChatProvider for TelegramProvider {
    fn send<'a>(&'a self, chat: &'a str, msg: &'a Message) -> BoxFut<'a, MessageRef> {
        Box::pin(async move {
            let body = json!({
                "chat_id": chat,
                "text": msg.text,
                "reply_markup": markup(msg),
            });
            let sent: RawMessage = self.call("sendMessage", body, CALL_TIMEOUT).await?;
            Ok(MessageRef {
                chat: chat.to_string(),
                id: sent.message_id.to_string(),
            })
        })
    }

    fn edit<'a>(&'a self, target: &'a MessageRef, msg: &'a Message) -> BoxFut<'a, ()> {
        Box::pin(async move {
            let body = json!({
                "chat_id": target.chat,
                "message_id": target.id.parse::<i64>().unwrap_or_default(),
                "text": msg.text,
                "reply_markup": markup(msg),
            });
            let _: Value = self.call("editMessageText", body, CALL_TIMEOUT).await?;
            Ok(())
        })
    }

    fn ack_button<'a>(&'a self, ack: &'a str) -> BoxFut<'a, ()> {
        Box::pin(async move {
            let body = json!({ "callback_query_id": ack });
            let _: Value = self.call("answerCallbackQuery", body, CALL_TIMEOUT).await?;
            Ok(())
        })
    }

    fn member_links<'a>(&'a self, code: &'a str) -> BoxFut<'a, MemberLinks> {
        Box::pin(async move {
            let agent = self.agent_info().await?;
            Ok(start_links(agent.username, code))
        })
    }

    fn agent(&self) -> BoxFut<'_, Agent> {
        Box::pin(async move { self.agent_info().await })
    }

    /// Telegram 配对是在聊天里手动发 `/pair <code>`，没有预填链接。
    fn pairing_link<'a>(&'a self, _code: &'a str) -> BoxFut<'a, Option<String>> {
        Box::pin(async move { Ok(None) })
    }

    /// Telegram 没有每月消息额度。
    fn quota(&self) -> BoxFut<'_, Option<QuotaReading>> {
        Box::pin(async move { Ok(None) })
    }

    fn check_credentials(&self) -> BoxFut<'_, ()> {
        Box::pin(async move {
            let _: RawMe = self.call("getMe", json!({}), CALL_TIMEOUT).await?;
            Ok(())
        })
    }

    fn next_updates(&self) -> BoxFut<'_, Vec<Update>> {
        Box::pin(async move {
            let offset = *self.offset.lock().unwrap();
            let body = json!({
                "offset": offset,
                "timeout": POLL_SECS,
                "allowed_updates": ["message", "callback_query"],
            });
            let raw: Vec<RawUpdate> = self
                .call("getUpdates", body, Duration::from_secs(POLL_SECS + 10))
                .await?;
            if let Some(max) = raw.iter().map(|u| u.update_id).max() {
                *self.offset.lock().unwrap() = max + 1;
            }
            Ok(raw.into_iter().filter_map(RawUpdate::into_update).collect())
        })
    }
}

#[derive(Deserialize)]
struct Envelope<T> {
    ok: bool,
    result: Option<T>,
    description: Option<String>,
    parameters: Option<Parameters>,
}

#[derive(Deserialize)]
struct Parameters {
    retry_after: Option<u64>,
}

#[derive(Deserialize)]
struct RawMe {
    username: Option<String>,
    first_name: Option<String>,
}

#[derive(Deserialize)]
struct RawUpdate {
    update_id: i64,
    message: Option<RawMessage>,
    callback_query: Option<RawCallback>,
}

#[derive(Deserialize)]
struct RawMessage {
    message_id: i64,
    from: Option<RawUser>,
    chat: Option<RawChat>,
    text: Option<String>,
}

#[derive(Deserialize)]
struct RawUser {
    id: i64,
    first_name: Option<String>,
    username: Option<String>,
}

#[derive(Deserialize)]
struct RawChat {
    id: i64,
    #[serde(rename = "type")]
    kind: String,
}

#[derive(Deserialize)]
struct RawCallback {
    id: String,
    from: RawUser,
    message: Option<RawMessage>,
    data: Option<String>,
}

impl RawUser {
    fn label(&self) -> String {
        self.first_name
            .clone()
            .or_else(|| self.username.clone())
            .unwrap_or_else(|| self.id.to_string())
    }
}

impl RawUpdate {
    /// 只认文本指令与按钮点击；其余（贴图、普通文字、群事件……）一律丢弃。
    fn into_update(self) -> Option<Update> {
        if let Some(cb) = self.callback_query {
            let msg = cb.message?;
            let chat = msg.chat?;
            return Some(Update::ButtonPress {
                from: Sender {
                    id: cb.from.id.to_string(),
                    label: cb.from.label(),
                    chat: chat.id.to_string(),
                    private: chat.kind == "private",
                },
                message: MessageRef {
                    chat: chat.id.to_string(),
                    id: msg.message_id.to_string(),
                },
                token: cb.data?,
                ack: cb.id,
            });
        }
        let msg = self.message?;
        let (name, args) = parse_command(msg.text.as_deref()?)?;
        let from = msg.from?;
        let chat = msg.chat?;
        Some(Update::Command {
            from: Sender {
                id: from.id.to_string(),
                label: from.label(),
                chat: chat.id.to_string(),
                private: chat.kind == "private",
            },
            name,
            args,
        })
    }
}

/// `/pair@MyBot  ABCD` → `("pair", "ABCD")`；不是指令返回 None。
pub(super) fn parse_command(text: &str) -> Option<(String, String)> {
    let rest = text.trim().strip_prefix('/')?;
    let (head, args) = rest.split_once(char::is_whitespace).unwrap_or((rest, ""));
    let name = head.split('@').next().unwrap_or("").to_ascii_lowercase();
    if name.is_empty() {
        return None;
    }
    Some((name, args.trim().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::provider::Button;

    #[test]
    fn parses_commands_with_bot_suffix_and_args() {
        assert_eq!(
            parse_command("/pair@MyBot  ab12 "),
            Some(("pair".into(), "ab12".into()))
        );
        assert_eq!(
            parse_command("/Start"),
            Some(("start".into(), String::new()))
        );
        assert_eq!(parse_command("hello"), None);
        assert_eq!(parse_command("/"), None);
    }

    fn updates(json: &str) -> Vec<Update> {
        let raw: Vec<RawUpdate> = serde_json::from_str(json).unwrap();
        raw.into_iter().filter_map(RawUpdate::into_update).collect()
    }

    #[test]
    fn normalizes_message_and_callback_updates() {
        let got = updates(
            r#"[
              {"update_id":1,"message":{"message_id":5,"from":{"id":42,"first_name":"Ann"},
               "chat":{"id":42,"type":"private"},"text":"/pending"}},
              {"update_id":2,"callback_query":{"id":"cb1","from":{"id":42,"first_name":"Ann"},
               "message":{"message_id":9,"chat":{"id":42,"type":"private"}},"data":"tok"}},
              {"update_id":3,"message":{"message_id":6,"from":{"id":7},"chat":{"id":-100,"type":"group"},"text":"/help"}},
              {"update_id":4,"message":{"message_id":7,"from":{"id":7},"chat":{"id":7,"type":"private"},"text":"plain text"}}
            ]"#,
        );
        assert_eq!(got.len(), 3, "普通文字被丢弃");
        assert!(matches!(&got[0], Update::Command { from, name, .. }
            if from.id == "42" && from.private && name == "pending"));
        assert!(
            matches!(&got[1], Update::ButtonPress { token, ack, message, .. }
            if token == "tok" && ack == "cb1" && message.id == "9")
        );
        assert!(matches!(&got[2], Update::Command { from, .. } if !from.private));
    }

    #[test]
    fn classifies_http_status_and_description_into_kinds() {
        use ErrorKind::*;
        let temp = |s: Option<u64>| Temporary {
            retry_after: s.map(Duration::from_secs),
        };
        assert_eq!(
            classify(401, Some("Unauthorized"), None),
            CredentialsRejected
        );
        assert_eq!(classify(404, Some("Not Found"), None), CredentialsRejected);
        assert_eq!(
            classify(403, Some("Forbidden: bot was blocked by the user"), None),
            RecipientUnreachable
        );
        assert_eq!(
            classify(403, Some("Forbidden: user is deactivated"), None),
            RecipientUnreachable
        );
        assert_eq!(
            classify(400, Some("Bad Request: chat not found"), None),
            RecipientUnreachable
        );
        assert_eq!(
            classify(400, Some("Bad Request: message is not modified"), None),
            temp(None)
        );
        assert_eq!(
            classify(429, Some("Too Many Requests: retry after 7"), Some(7)),
            temp(Some(7))
        );
        assert_eq!(classify(502, None, None), temp(None));
        assert_eq!(
            classify(500, Some("Internal Server Error"), None),
            temp(None)
        );
        assert_eq!(classify(418, None, None), temp(None), "未知一律当暂时性");
    }

    #[test]
    fn markup_is_empty_without_buttons() {
        assert_eq!(markup(&Message::text("x")), json!({"inline_keyboard": []}));
        let m = Message {
            text: "x".into(),
            buttons: vec![Button {
                label: "Go".into(),
                token: "t".into(),
            }],
        };
        assert_eq!(
            markup(&m),
            json!({"inline_keyboard": [[{"text": "Go", "callback_data": "t"}]]})
        );
    }
}

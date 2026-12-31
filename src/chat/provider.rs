//! 聊天提供方抽象：归一化的消息 / 更新类型与 `ChatProvider` trait。
//!
//! 核心逻辑（配对、通知、按钮审批）只依赖这里的类型，不认识具体的聊天应用；
//! 换一个提供方只需再实现一次 trait。

use std::future::Future;
use std::pin::Pin;
use std::time::Duration;

use serde::{Deserialize, Serialize};

/// 失败的种类：聊天核心只按种类反应，不认识任何提供方的错误码（每个提供方自己负责映射）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorKind {
    /// 令牌 / 凭据被拒（Telegram 401）：重试没有意义，要人换凭据。
    CredentialsRejected,
    /// 暂时性故障（网络、超时、5xx、限流）；`retry_after` 是提供方要求的等待。
    /// 未知的错误也算这一类。
    Temporary { retry_after: Option<Duration> },
    /// 只有这一位收件人收不到（被屏蔽、账号停用、会话不存在）。
    RecipientUnreachable,
}

/// 提供方调用失败。文本里不得出现机器人令牌（实现者负责脱敏）。
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct ChatError {
    pub kind: ErrorKind,
    pub message: String,
}

impl ChatError {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }

    pub fn temporary(message: impl Into<String>) -> Self {
        Self::new(ErrorKind::Temporary { retry_after: None }, message)
    }
}

/// trait 要 dyn 兼容（`Arc<dyn ChatProvider>`），所以异步方法手写成装箱 future。
pub type BoxFut<'a, T> = Pin<Box<dyn Future<Output = Result<T, ChatError>> + Send + 'a>>;

/// 消息上的一个按钮。`token` 是服务器端映射表里的不透明随机串，不含任何业务信息。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Button {
    pub label: String,
    pub token: String,
}

/// 发给聊天的消息：纯文本 + 可选按钮（一行）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Message {
    pub text: String,
    pub buttons: Vec<Button>,
}

impl Message {
    pub fn text(text: impl Into<String>) -> Self {
        Self {
            text: text.into(),
            buttons: Vec::new(),
        }
    }
}

/// 已发出的消息的引用，用于事后编辑。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MessageRef {
    pub chat: String,
    pub id: String,
}

/// 更新的发送者。`id` 是提供方的不可变数字 id（不是用户名）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sender {
    pub id: String,
    /// 展示用名称（仅用于配对时给管理员起标签）。
    pub label: String,
    /// 回复要发往的会话。
    pub chat: String,
    /// 是否与机器人的私聊（群聊里的指令与按钮一律不处理）。
    pub private: bool,
}

/// 归一化的入站更新。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Update {
    Command {
        from: Sender,
        /// 小写、不含 `/` 与 `@bot` 后缀。
        name: String,
        args: String,
    },
    ButtonPress {
        from: Sender,
        message: MessageRef,
        token: String,
        /// 提供方要求应答按钮点击时用的句柄（Telegram 的 callback_query id）。
        ack: String,
    },
    /// 私聊里加了好友（`following`）或取消了好友 / 屏蔽（LINE 的 follow / unfollow；Telegram 不产生）。
    Friend { from: Sender, following: bool },
}

/// 提供方给成员绑定页的链接。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MemberLinks {
    /// 机器人 / 官方账号的用户名（不含 `@`）。
    pub bot_username: String,
    /// 主按钮 / 二维码用的链接：Telegram 是带码的 `start` 深链；LINE 是预填绑定码的发消息链接。
    pub link: String,
    /// 需要先加好友的提供方（LINE）给出加好友链接；Telegram 没有这一步，为 None。
    pub friend_link: Option<String>,
}

/// 机器人 / 官方账号本身的资料（取一次，之后缓存）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Agent {
    /// 展示名（官方账号名 / 机器人名）。
    pub name: String,
    /// 用户名（不含 `@`；LINE 是 basic id）。
    pub username: String,
    /// 需要先加好友的提供方（LINE）的加好友链接；Telegram 为 None。
    pub friend_link: Option<String>,
}

/// 提供方报告的每月消息额度读数。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct QuotaReading {
    /// 每月上限；`None` 表示没有上限（付费方案）。
    pub limit: Option<i64>,
    /// 本月已计入额度的消息数。
    pub used: i64,
}

pub trait ChatProvider: Send + Sync {
    fn send<'a>(&'a self, chat: &'a str, msg: &'a Message) -> BoxFut<'a, MessageRef>;
    /// 编辑已发出的消息；`msg.buttons` 为空即移除按钮。
    /// 不能编辑消息的提供方（LINE）改为在同一会话里发一条跟进消息，核心不需要知道区别。
    fn edit<'a>(&'a self, target: &'a MessageRef, msg: &'a Message) -> BoxFut<'a, ()>;
    /// 应答一次按钮点击（让客户端结束「加载中」状态）。
    fn ack_button<'a>(&'a self, ack: &'a str) -> BoxFut<'a, ()>;
    /// 成员绑定用的深链（见 `MemberLinks`）；`code` 是刚签发的一次性绑定码。
    fn member_links<'a>(&'a self, code: &'a str) -> BoxFut<'a, MemberLinks>;
    /// 机器人 / 官方账号的资料（管理员配对与成员页展示用）。
    fn agent(&self) -> BoxFut<'_, Agent>;
    /// 管理员配对用的「预填 `/pair <code>` 的发消息链接」；没有这种链接的提供方（Telegram）返回 None。
    fn pairing_link<'a>(&'a self, code: &'a str) -> BoxFut<'a, Option<String>>;
    /// 每月消息额度读数；没有额度概念的提供方（Telegram）返回 None。
    fn quota(&self) -> BoxFut<'_, Option<QuotaReading>>;
    /// 向提供方核对凭据（不走缓存）；凭据被拒时返回 `ErrorKind::CredentialsRejected`。
    fn check_credentials(&self) -> BoxFut<'_, ()>;
    /// 拉取新的更新（长轮询实现会阻塞到有更新或超时，超时返回空列表）。
    fn next_updates(&self) -> BoxFut<'_, Vec<Update>>;
}

/// 内存里的假提供方：整条聊天流程无需网络即可测试。
#[cfg(test)]
pub use fake::FakeProvider;

/// 测试用的故障注入口：任何提供方的测试替身实现它，就能复用 `chat::error_tests` 里
/// 与提供方无关的那一整套故障场景（凭据被拒 / 暂时故障 / 收件人不可达）。
#[cfg(test)]
pub trait FaultInjector {
    /// 让之后所有 API 调用都以该种类失败；`None` 恢复正常。
    fn fail_all(&self, kind: Option<ErrorKind>);
    /// 让发往 / 编辑该会话的调用以 `RecipientUnreachable` 失败；`false` 解除。
    fn block_chat(&self, chat: &str, blocked: bool);
    /// 已发起的 API 调用次数（含失败的），用来证明没有空转。
    fn calls(&self) -> usize;
}

#[cfg(test)]
mod fake {
    use std::collections::{HashSet, VecDeque};
    use std::sync::{Arc, Mutex};

    use tokio::sync::Semaphore;

    use super::*;

    #[derive(Default)]
    struct Inner {
        sent: Vec<(String, Message, MessageRef)>,
        edits: Vec<(MessageRef, Message)>,
        acks: Vec<String>,
        updates: VecDeque<Update>,
        fault: Option<ErrorKind>,
        blocked: HashSet<String>,
        calls: usize,
        /// 有值时每条发送都要等它放行一张许可（用来在投递中途插入操作）。
        gate: Option<Arc<Semaphore>>,
        next_id: u64,
        /// 机器人用户名；空串表示默认的 `fake_bot`（两个假提供方同时注册时用来区分）。
        name: String,
    }

    impl Inner {
        /// 记一次调用，并按注入的全局故障决定是否失败。
        fn enter(&mut self) -> Result<(), ChatError> {
            self.calls += 1;
            match self.fault {
                Some(kind) => Err(ChatError::new(kind, "fake provider fault")),
                None => Ok(()),
            }
        }

        fn bot_name(&self) -> String {
            if self.name.is_empty() {
                "fake_bot".into()
            } else {
                self.name.clone()
            }
        }

        fn enter_chat(&mut self, chat: &str) -> Result<(), ChatError> {
            self.enter()?;
            if self.blocked.contains(chat) {
                return Err(ChatError::new(
                    ErrorKind::RecipientUnreachable,
                    "fake recipient unreachable",
                ));
            }
            Ok(())
        }
    }

    #[derive(Default)]
    pub struct FakeProvider(Mutex<Inner>);

    impl FakeProvider {
        /// 带名字的假提供方：机器人用户名是 `name`，同时注册两个时能分清谁是谁。
        pub fn named(name: &str) -> Self {
            Self(Mutex::new(Inner {
                name: name.into(),
                ..Inner::default()
            }))
        }

        pub fn push_update(&self, u: Update) {
            self.0.lock().unwrap().updates.push_back(u);
        }

        /// 之后的发送先停住，往返回的信号量里每加一张许可放行一条。
        pub fn hold_sends(&self) -> Arc<Semaphore> {
            let gate = Arc::new(Semaphore::new(0));
            self.0.lock().unwrap().gate = Some(gate.clone());
            gate
        }

        /// 模拟聊天服务不可达：所有调用以暂时性故障失败。
        pub fn set_down(&self, down: bool) {
            self.fail_all(down.then_some(ErrorKind::Temporary { retry_after: None }));
        }

        /// 已发出的 (会话, 消息, 引用)。
        pub fn sent(&self) -> Vec<(String, Message, MessageRef)> {
            self.0.lock().unwrap().sent.clone()
        }

        pub fn edits(&self) -> Vec<(MessageRef, Message)> {
            self.0.lock().unwrap().edits.clone()
        }

        pub fn acks(&self) -> Vec<String> {
            self.0.lock().unwrap().acks.clone()
        }
    }

    impl FaultInjector for FakeProvider {
        fn fail_all(&self, kind: Option<ErrorKind>) {
            self.0.lock().unwrap().fault = kind;
        }

        fn block_chat(&self, chat: &str, blocked: bool) {
            let mut g = self.0.lock().unwrap();
            if blocked {
                g.blocked.insert(chat.into());
            } else {
                g.blocked.remove(chat);
            }
        }

        fn calls(&self) -> usize {
            self.0.lock().unwrap().calls
        }
    }

    impl ChatProvider for FakeProvider {
        fn send<'a>(&'a self, chat: &'a str, msg: &'a Message) -> BoxFut<'a, MessageRef> {
            Box::pin(async move {
                let gate = {
                    let mut g = self.0.lock().unwrap();
                    g.enter_chat(chat)?;
                    g.gate.clone()
                };
                if let Some(gate) = gate {
                    gate.acquire().await.expect("gate stays open").forget();
                }
                let mut g = self.0.lock().unwrap();
                g.next_id += 1;
                let r = MessageRef {
                    chat: chat.into(),
                    id: g.next_id.to_string(),
                };
                g.sent.push((chat.into(), msg.clone(), r.clone()));
                Ok(r)
            })
        }

        fn edit<'a>(&'a self, target: &'a MessageRef, msg: &'a Message) -> BoxFut<'a, ()> {
            Box::pin(async move {
                let mut g = self.0.lock().unwrap();
                g.enter_chat(&target.chat)?;
                g.edits.push((target.clone(), msg.clone()));
                Ok(())
            })
        }

        fn ack_button<'a>(&'a self, ack: &'a str) -> BoxFut<'a, ()> {
            Box::pin(async move {
                self.0.lock().unwrap().acks.push(ack.into());
                Ok(())
            })
        }

        fn member_links<'a>(&'a self, code: &'a str) -> BoxFut<'a, MemberLinks> {
            Box::pin(async move {
                let mut g = self.0.lock().unwrap();
                g.enter()?;
                let name = g.bot_name();
                Ok(MemberLinks {
                    link: format!("https://t.me/{name}?start={code}"),
                    bot_username: name,
                    friend_link: None,
                })
            })
        }

        fn agent(&self) -> BoxFut<'_, Agent> {
            Box::pin(async move {
                let mut g = self.0.lock().unwrap();
                g.enter()?;
                Ok(Agent {
                    name: "Fake Bot".into(),
                    username: g.bot_name(),
                    friend_link: None,
                })
            })
        }

        fn pairing_link<'a>(&'a self, _code: &'a str) -> BoxFut<'a, Option<String>> {
            Box::pin(async move { Ok(None) })
        }

        fn quota(&self) -> BoxFut<'_, Option<QuotaReading>> {
            Box::pin(async move {
                self.0.lock().unwrap().enter()?;
                Ok(None)
            })
        }

        fn check_credentials(&self) -> BoxFut<'_, ()> {
            Box::pin(async move { self.0.lock().unwrap().enter() })
        }

        fn next_updates(&self) -> BoxFut<'_, Vec<Update>> {
            Box::pin(async move {
                let batch: Vec<Update> = {
                    let mut g = self.0.lock().unwrap();
                    g.enter()?;
                    g.updates.drain(..).collect()
                };
                if batch.is_empty() {
                    // 像真实的长轮询一样让出执行权，否则后台轮询循环会饿死同一线程上的其它任务。
                    tokio::time::sleep(std::time::Duration::from_millis(10)).await;
                }
                Ok(batch)
            })
        }
    }
}

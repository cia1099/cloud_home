//! 同一条带按钮的消息在多个聊天里的副本（R-068 扇出）。
//!
//! 新设备提醒 / 审批请求、登录方式通知发到账户的每个聊天；每个副本的位置记一行。
//! 按钮令牌对各副本是同一组（单次有效）：在任何一处回答，令牌被原子消费，其余副本的按钮随之失效，
//! 并且回答的结果会写回**每个**副本（提供方不能编辑消息时由提供方改发跟进消息）。

use sqlx::AssertSqlSafe;

use super::ChatService;
use super::provider::{Button, Message, MessageRef};
use crate::error::AppResult;
use crate::models::chat::ChatApp;

/// 这些副本属于哪一类请求（决定用哪张表；表名与列名是下面的常量，不含任何输入，所以拼 SQL 是安全的）。
#[derive(Clone, Copy)]
pub(super) enum Owner {
    /// 新设备提醒 / 审批请求（`sessions`）。
    Session,
    /// 登录方式变更通知 / 解除请求（`method_changes`）。
    MethodChange,
}

impl Owner {
    fn table(self) -> &'static str {
        match self {
            Self::Session => "session_chat_messages",
            Self::MethodChange => "method_change_messages",
        }
    }

    fn id_column(self) -> &'static str {
        match self {
            Self::Session => "session_id",
            Self::MethodChange => "change_id",
        }
    }
}

impl ChatService {
    /// 用这批副本取代该请求原有的副本（重发时旧消息不再编辑）。
    pub(super) async fn replace_copies(
        &self,
        owner: Owner,
        id: &str,
        copies: &[(ChatApp, MessageRef)],
    ) -> AppResult<()> {
        let (table, col) = (owner.table(), owner.id_column());
        let mut tx = self.inner.db.begin().await?;
        sqlx::query(AssertSqlSafe(format!(
            "DELETE FROM {table} WHERE {col} = ?"
        )))
        .bind(id)
        .execute(&mut *tx)
        .await?;
        for (app, r) in copies {
            sqlx::query(AssertSqlSafe(format!(
                "INSERT OR REPLACE INTO {table} ({col}, app, chat, msg) VALUES (?, ?, ?, ?)"
            )))
            .bind(id)
            .bind(app)
            .bind(&r.chat)
            .bind(&r.id)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
        Ok(())
    }

    pub(super) async fn copies(
        &self,
        owner: Owner,
        id: &str,
    ) -> AppResult<Vec<(ChatApp, MessageRef)>> {
        let (table, col) = (owner.table(), owner.id_column());
        let rows: Vec<(ChatApp, String, String)> = sqlx::query_as(AssertSqlSafe(format!(
            "SELECT app, chat, msg FROM {table} WHERE {col} = ? ORDER BY app, chat"
        )))
        .bind(id)
        .fetch_all(&self.inner.db)
        .await?;
        Ok(rows
            .into_iter()
            .map(|(app, chat, id)| (app, MessageRef { chat, id }))
            .collect())
    }

    /// 把这个请求在每个聊天里的副本都改成 `text`（`buttons` 为空即移除按钮）。
    /// 已关闭的应用里的副本编辑不了，跳过；失败只记日志。
    pub(super) async fn edit_copies(
        &self,
        owner: Owner,
        id: &str,
        text: String,
        buttons: Vec<Button>,
    ) {
        let copies = match self.copies(owner, id).await {
            Ok(c) => c,
            Err(e) => {
                tracing::warn!(error = %e, "{}", crate::log_text!(ChatReadSentFailed));
                return;
            }
        };
        let msg = Message { text, buttons };
        for (app, target) in copies {
            if !self.app_enabled(app) {
                continue;
            }
            if let Err(e) = self.provider_edit(app, &target, &msg).await {
                tracing::warn!(error = %e, "{}", crate::log_text!(ChatEditFailed));
            }
        }
    }
}

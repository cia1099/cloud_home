//! SQLite 连接池初始化与迁移执行。

use std::path::Path;
use std::str::FromStr;

use sqlx::SqlitePool;
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

pub type Db = SqlitePool;

/// 根据数据库文件路径建立连接池，自动创建文件并开启外键约束。
pub async fn init_pool(db_path: &Path) -> anyhow::Result<Db> {
    let url = format!("sqlite://{}", db_path.display());
    let options = SqliteConnectOptions::from_str(&url)?
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal);

    let pool = SqlitePoolOptions::new()
        .max_connections(8)
        .connect_with(options)
        .await?;

    Ok(pool)
}

/// 运行 `migrations/` 下的所有迁移。
pub async fn run_migrations(pool: &Db) -> anyhow::Result<()> {
    sqlx::migrate!("./migrations").run(pool).await?;
    Ok(())
}

/// 测试用：独立的内存数据库，已跑完全部迁移。
#[cfg(test)]
pub async fn test_pool() -> Db {
    let options = SqliteConnectOptions::from_str("sqlite::memory:")
        .unwrap()
        .foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(4)
        .connect_with(options)
        .await
        .unwrap();
    run_migrations(&pool).await.unwrap();
    pool
}

#[cfg(test)]
mod tests {
    use std::borrow::Cow;

    use super::*;

    /// 迁移 `..028`（多应用聊天）：旧表里的绑定带着它的应用搬进新表，发给聊天的消息位置搬进副本表，旧表与旧列消失。
    #[tokio::test]
    async fn multi_app_migration_keeps_existing_links_and_message_copies() {
        let options = SqliteConnectOptions::from_str("sqlite::memory:")
            .unwrap()
            .foreign_keys(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options)
            .await
            .unwrap();

        // 先只跑到 027（升级前设备上的状态）。
        let mut before = sqlx::migrate!("./migrations");
        before.migrations = Cow::Owned(
            before
                .migrations
                .iter()
                .filter(|m| m.version <= 20240101000027)
                .cloned()
                .collect(),
        );
        before.run(&pool).await.unwrap();

        for id in ["u1", "u2"] {
            sqlx::query(
                "INSERT INTO users (id, username, created_at, updated_at) VALUES (?, ?, 'x', 'x')",
            )
            .bind(id)
            .bind(id)
            .execute(&pool)
            .await
            .unwrap();
        }
        for (user, provider, sender, unreachable) in [
            ("u1", "telegram", "77", None),
            ("u2", "line", "U2", Some("2026-01-01T00:00:00+00:00")),
        ] {
            sqlx::query(
                "INSERT INTO member_chat_links \
                 (user_id, provider, sender_id, chat_id, label, linked_at, unreachable_at) \
                 VALUES (?, ?, ?, ?, 'Mia', '2026-01-01T00:00:00+00:00', ?)",
            )
            .bind(user)
            .bind(provider)
            .bind(sender)
            .bind(sender)
            .bind(unreachable)
            .execute(&pool)
            .await
            .unwrap();
        }
        // u1 有一条等批准的会话，提醒消息已发到它的 Telegram 聊天。
        sqlx::query(
            "INSERT INTO sessions (id, user_id, status, device_hash, device_label, device_kind, ip, \
             auth_method, created_at, last_seen_at, expires_at, alert_chat, alert_msg) \
             VALUES ('s1', 'u1', 'pending', 'h', 'Firefox', 'computer', '1.2.3.4', 'password', \
             'x', 'x', 'x', '77', '9001')",
        )
        .execute(&pool)
        .await
        .unwrap();

        run_migrations(&pool).await.unwrap();

        let links: Vec<(String, String, String, String, Option<String>)> = sqlx::query_as(
            "SELECT user_id, app, sender_id, chat_id, unreachable_at FROM member_app_links ORDER BY user_id",
        )
        .fetch_all(&pool)
        .await
        .unwrap();
        assert_eq!(
            links,
            [
                (
                    "u1".into(),
                    "telegram".into(),
                    "77".into(),
                    "77".into(),
                    None
                ),
                (
                    "u2".into(),
                    "line".into(),
                    "U2".into(),
                    "U2".into(),
                    Some("2026-01-01T00:00:00+00:00".into())
                ),
            ],
            "现有的 Telegram 绑定原样保留，LINE 的也带着应用过来"
        );
        let copies: Vec<(String, String, String, String)> =
            sqlx::query_as("SELECT session_id, app, chat, msg FROM session_chat_messages")
                .fetch_all(&pool)
                .await
                .unwrap();
        assert_eq!(
            copies,
            [("s1".into(), "telegram".into(), "77".into(), "9001".into())]
        );
        // 旧表没了；同一个人可以再绑第二个应用，同一应用里的同一个聊天仍然只能绑一个账户。
        assert!(
            sqlx::query("SELECT 1 FROM member_chat_links")
                .fetch_optional(&pool)
                .await
                .is_err()
        );
        sqlx::query(
            "INSERT INTO member_app_links (user_id, app, sender_id, chat_id, label, linked_at) \
             VALUES ('u1', 'line', 'U1', 'U1', 'Mia', 'x')",
        )
        .execute(&pool)
        .await
        .unwrap();
        assert!(
            sqlx::query(
                "INSERT INTO member_app_links (user_id, app, sender_id, chat_id, label, linked_at) \
                 VALUES ('u2', 'telegram', '77', '77', 'Eve', 'x')",
            )
            .execute(&pool)
            .await
            .is_err()
        );
    }

    /// 迁移 `..029`：原先禁止下载的分享（公开与定向）被停止，其余照常有效，`can_download` 列消失。
    #[tokio::test]
    async fn dropping_the_download_switch_stops_the_shares_that_had_it_off() {
        let options = SqliteConnectOptions::from_str("sqlite::memory:")
            .unwrap()
            .foreign_keys(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options)
            .await
            .unwrap();
        let mut before = sqlx::migrate!("./migrations");
        before.migrations = Cow::Owned(
            before
                .migrations
                .iter()
                .filter(|m| m.version <= 20240101000028)
                .cloned()
                .collect(),
        );
        before.run(&pool).await.unwrap();

        for sql in [
            "INSERT INTO users (id, username, created_at, updated_at) VALUES ('o', 'o', 'x', 'x')",
            "INSERT INTO users (id, username, created_at, updated_at) VALUES ('r', 'r', 'x', 'x')",
            "INSERT INTO drives (id, mount_path, detected_at, last_seen_at) \
             VALUES ('d', '/x', 'x', 'x')",
            "INSERT INTO files (id, owner_id, drive_id, name, file_type, created_at, updated_at) \
             VALUES ('f', 'o', 'd', 'a.txt', 'file', 'x', 'x')",
            "INSERT INTO shares (id, file_id, owner_id, token, can_download, created_at) VALUES \
             ('public-on', 'f', 'o', 't1', 1, 'x'), ('public-off', 'f', 'o', 't2', 0, 'x'), \
             ('direct-on', 'f', 'o', 't3', 1, 'x'), ('direct-off', 'f', 'o', 't4', 0, 'x')",
            "INSERT INTO share_recipients (share_id, user_id, created_at) VALUES \
             ('direct-on', 'r', 'x'), ('direct-off', 'r', 'x')",
        ] {
            sqlx::query(sql).execute(&pool).await.unwrap();
        }

        run_migrations(&pool).await.unwrap();

        use crate::services::share_service::{resolve_public, resolve_received};
        assert!(resolve_public(&pool, "t1", None).await.is_ok());
        assert!(resolve_public(&pool, "t2", None).await.is_err());
        assert!(
            resolve_received(&pool, "r", "direct-on", None)
                .await
                .is_ok()
        );
        assert!(
            resolve_received(&pool, "r", "direct-off", None)
                .await
                .is_err()
        );
        let columns: Vec<(String,)> =
            sqlx::query_as("SELECT name FROM pragma_table_info('shares')")
                .fetch_all(&pool)
                .await
                .unwrap();
        assert!(columns.iter().all(|(c,)| c != "can_download"));
    }
}

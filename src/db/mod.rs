//! SQLite 连接池初始化与迁移执行。

use std::path::Path;
use std::str::FromStr;

use sqlx::SqlitePool;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};

pub type Db = SqlitePool;

/// 根据数据库文件路径建立连接池，自动创建文件并开启外键约束。
///
/// 日志模式是回滚日志（`PERSIST`），不是 WAL：WAL 的 `-shm` 文件要内存映射，运行中拔掉数据盘时
/// 读到映射页会让进程收到 SIGBUS 直接退出（B-024）。回滚日志只用普通读写，拔盘只是一个 I/O 错误。
/// 选 `PERSIST` 是因为日志文件一直留着：盘写满时仍有地方写日志，删文件腾空间不受影响；提交时也不删
/// 文件，`synchronous=FULL` 下已提交的事务断电后不丢。以前的版本把库设成了 WAL，打开时就地转换；
/// 回滚到旧版本时它再转回去。
pub async fn init_pool(db_path: &Path) -> anyhow::Result<Db> {
    let url = format!("sqlite://{}", db_path.display());
    let options = SqliteConnectOptions::from_str(&url)?
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Persist)
        .synchronous(SqliteSynchronous::Full);

    let pool = SqlitePoolOptions::new()
        .max_connections(8)
        // 拔盘再插上之后，旧连接手里的文件句柄已经失效（每条查询都报库损坏或 I/O 错误）。
        // 取用前读一次库文件，读不了的连接丢掉、另开新的，不用重启；
        // 这取代了默认的 ping（ping 不碰文件）。
        .test_before_acquire(false)
        .before_acquire(|conn, _| {
            Box::pin(async move {
                sqlx::query("PRAGMA schema_version").execute(conn).await?;
                Ok(true)
            })
        })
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

    async fn pragma(pool: &Db, sql: &'static str) -> String {
        sqlx::query_scalar(sql).fetch_one(pool).await.unwrap()
    }

    /// 旧版本留下的 WAL 库打开后转成回滚日志、数据都在，运行中没有可映射的 `-shm`（B-024）；
    /// 旧版本（更新回滚）还能按 WAL 打开它。
    #[tokio::test]
    async fn wal_database_converts_keeps_its_rows_and_stays_openable_in_wal() {
        let dir = std::env::temp_dir().join(format!("ch-db-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("cloud_home.db");
        let old = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Wal);
        // 旧进程被杀时的样子：数据还只在 -wal 里，没有正常关闭过。
        let writer = SqlitePoolOptions::new()
            .connect_with(old.clone())
            .await
            .unwrap();
        sqlx::raw_sql("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('kept')")
            .execute(&writer)
            .await
            .unwrap();
        let killed = dir.join("killed");
        std::fs::create_dir_all(&killed).unwrap();
        for name in ["cloud_home.db", "cloud_home.db-wal"] {
            std::fs::copy(dir.join(name), killed.join(name)).unwrap();
        }
        writer.close().await;
        let path = killed.join("cloud_home.db");

        let pool = init_pool(&path).await.unwrap();
        assert_eq!(pragma(&pool, "PRAGMA journal_mode").await, "persist");
        assert_eq!(pragma(&pool, "SELECT v FROM t").await, "kept");
        let mut tx = pool.begin().await.unwrap();
        sqlx::query("INSERT INTO t VALUES ('new')")
            .execute(&mut *tx)
            .await
            .unwrap();
        tx.commit().await.unwrap();
        for suffix in ["-shm", "-wal"] {
            assert!(!killed.join(format!("cloud_home.db{suffix}")).exists());
        }
        pool.close().await;

        let again = SqlitePoolOptions::new()
            .connect_with(old.filename(&path))
            .await
            .unwrap();
        assert_eq!(pragma(&again, "PRAGMA journal_mode").await, "wal");
        assert_eq!(
            pragma(&again, "SELECT group_concat(v) FROM t").await,
            "kept,new"
        );
        again.close().await;
        std::fs::remove_dir_all(&dir).unwrap();
    }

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

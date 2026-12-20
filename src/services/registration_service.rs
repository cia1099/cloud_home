//! 注册模式（open / approval / closed）：只存数据库，不读环境变量，唯一来源。
//!
//! 没有存储值时按账户情况推出：空盒子（没有任何账户，也没配对聊天管理员）视为 `open`，
//! 让新装的盒子直接能建第一个账户；已有账户（升级上来的旧盒子）视为 `approval`，不会被意外放开。
//! 创建第一个账户的同一个事务里写入 `approval`（见 `user_service::insert_user`）。

use sqlx::SqliteConnection;

use crate::db::Db;
use crate::error::AppResult;
use crate::models::registration::RegistrationMode;
use crate::util::now_rfc3339;

const KEY: &str = "registration_mode";

/// 库里存的模式；没有（或值不认识）返回 `None`。
async fn stored(conn: &mut SqliteConnection) -> AppResult<Option<RegistrationMode>> {
    let row: Option<(String,)> = sqlx::query_as("SELECT value FROM app_settings WHERE key = ?")
        .bind(KEY)
        .fetch_optional(&mut *conn)
        .await?;
    Ok(row.and_then(|(v,)| RegistrationMode::parse(&v)))
}

/// 当前生效的模式。`own_rows` 是本事务刚插入、应从「已有账户」里扣掉的 users 行数
/// （插入前判断传 0，插入后传 1）。无存储值时：没有其它账户、也没配对聊天管理员 ⇒ open，
/// 否则 approval（已配对管理员说明所有者要审批，见 R-090）。
pub(super) async fn effective(
    conn: &mut SqliteConnection,
    own_rows: i64,
) -> AppResult<RegistrationMode> {
    if let Some(mode) = stored(conn).await? {
        return Ok(mode);
    }
    let (others,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM users")
        .fetch_one(&mut *conn)
        .await?;
    let (admins,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM admin_chat_identities")
        .fetch_one(&mut *conn)
        .await?;
    Ok(if others - own_rows == 0 && admins == 0 {
        RegistrationMode::Open
    } else {
        RegistrationMode::Approval
    })
}

/// 当前生效的模式（连接池版本）。
pub async fn get(db: &Db) -> AppResult<RegistrationMode> {
    let mut conn = db.acquire().await?;
    effective(&mut conn, 0).await
}

/// 首个账户建好后把「隐含的 open」固化成 `approval`；已有存储值时不动。须在建号事务里调用。
pub(super) async fn pin_approval_if_unset(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)")
        .bind(KEY)
        .bind(RegistrationMode::Approval.as_str())
        .bind(now_rfc3339())
        .execute(&mut *conn)
        .await?;
    Ok(())
}

/// 设置模式，返回改动前生效的模式（供审计与通知）。
pub async fn set(db: &Db, mode: RegistrationMode) -> AppResult<RegistrationMode> {
    let mut tx = db.begin().await?;
    let old = effective(&mut tx, 0).await?;
    sqlx::query(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) \
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(KEY)
    .bind(mode.as_str())
    .bind(now_rfc3339())
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(old)
}

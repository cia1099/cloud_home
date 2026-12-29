//! 回收站业务逻辑：软删除、恢复、永久删除、清理。
//!
//! 归属规则：有自己回收站记录的项目，连同其下的一切，只属于那条记录。对上层资料夹的
//! 删除、还原、永久删除都不碰它（见 [`file_service::collect_subtree_ids`]）。
//! 永久删除另有兜底：只动 `is_deleted = 1` 的行，活着的文件绝不物理删除。

use std::collections::HashSet;
use std::path::Path;

use chrono::{Duration, Utc};
use serde::Serialize;
use utoipa::ToSchema;

use crate::db::Db;
use crate::drive::path_resolver;
use crate::error::{AppError, AppResult};
use crate::models::file::FileEntry;
use crate::models::trash::TrashItem;
use crate::services::file_service;
use crate::util::now_rfc3339;

/// 一批软删除里，每个顶层项目对应的回收站记录。
#[derive(Debug, Serialize, ToSchema)]
pub struct Trashed {
    /// 被删除的文件/资料夹 id。
    pub id: String,
    /// 原所在资料夹 id，根目录为 null。
    pub parent_id: Option<String>,
    /// 回收站记录 id（`POST /trash/{id}/restore` 用它还原）。
    pub trash_id: String,
}

/// 一次最多删除的项目数。
pub const MAX_BATCH: usize = 1000;

/// 软删除：把每个目标及归它所有的子孙标记为已删除（早已在回收站里的子孙原样不动），并为顶层项目各建一条回收站记录。
/// 先逐个校验归属（任何一个不存在或不属于该账户，整批 404、什么都不改），
/// 再在同一个事务里写入，所以要么全部进回收站，要么一个都没进。
/// 列表里若同时有资料夹和它的子孙，子孙随资料夹进回收站，不另建记录。
pub async fn soft_delete_many(
    db: &Db,
    retention_days: i64,
    owner_id: &str,
    ids: &[String],
) -> AppResult<Vec<Trashed>> {
    if ids.is_empty() || ids.len() > MAX_BATCH {
        return Err(AppError::BadRequest(format!(
            "ids 需要 1 到 {MAX_BATCH} 个 id"
        )));
    }
    let mut seen = HashSet::new();
    let mut targets = Vec::with_capacity(ids.len());
    for id in ids.iter().filter(|id| seen.insert(id.as_str())) {
        let entry = file_service::get_owned(db, owner_id, id).await?;
        let subtree = file_service::collect_subtree_ids(db, owner_id, id).await?;
        targets.push((entry, subtree));
    }
    let tops: Vec<usize> = (0..targets.len())
        .filter(|&i| {
            !targets
                .iter()
                .enumerate()
                .any(|(j, (_, sub))| j != i && sub.contains(&targets[i].0.id))
        })
        .collect();

    let now = Utc::now();
    let now_str = now.to_rfc3339();
    let expires = (now + Duration::days(retention_days)).to_rfc3339();

    let mut tx = db.begin().await?;
    let mut out = Vec::with_capacity(tops.len());
    for i in tops {
        let (entry, subtree) = &targets[i];
        for fid in subtree {
            sqlx::query(
                "UPDATE files SET is_deleted = 1, updated_at = ? WHERE id = ? AND owner_id = ?",
            )
            .bind(&now_str)
            .bind(fid)
            .bind(owner_id)
            .execute(&mut *tx)
            .await?;
        }
        let trash_id = uuid::Uuid::new_v4().to_string();
        sqlx::query(
            "INSERT INTO trash (id, file_id, owner_id, original_parent_id, original_name, deleted_at, expires_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&trash_id)
        .bind(&entry.id)
        .bind(owner_id)
        .bind(entry.parent_id.as_deref())
        .bind(&entry.name)
        .bind(&now_str)
        .bind(&expires)
        .execute(&mut *tx)
        .await?;
        out.push(Trashed {
            id: entry.id.clone(),
            parent_id: entry.parent_id.clone(),
            trash_id,
        });
    }
    tx.commit().await?;
    Ok(out)
}

/// 删除账户时使用：把该用户所有未删除文件一次性标记删除，并为每个顶层项目
/// 建立回收站记录。所有记录共用调用方传入的 `at`，这个时间戳就是批次标记——
/// 还原账户时据此只还原「随删除一起进来的」项目，用户先前自己删掉的保持原样。
/// 返回移入回收站的顶层项目数。
pub async fn soft_delete_all_for_user(
    db: &Db,
    retention_days: i64,
    owner_id: &str,
    at: &str,
) -> AppResult<u64> {
    let at_dt = chrono::DateTime::parse_from_rfc3339(at)
        .map_err(|e| AppError::Other(anyhow::anyhow!("删除时间戳解析失败: {e}")))?
        .with_timezone(&Utc);
    let expires = (at_dt + Duration::days(retention_days)).to_rfc3339();

    let roots: Vec<(String, String)> = sqlx::query_as(
        "SELECT id, name FROM files \
         WHERE owner_id = ? AND is_deleted = 0 AND parent_id IS NULL",
    )
    .bind(owner_id)
    .fetch_all(db)
    .await?;

    let mut tx = db.begin().await?;

    // 整棵树一次更新即可，无需逐个子树遍历。
    sqlx::query(
        "UPDATE files SET is_deleted = 1, updated_at = ? WHERE owner_id = ? AND is_deleted = 0",
    )
    .bind(at)
    .bind(owner_id)
    .execute(&mut *tx)
    .await?;

    for (id, name) in &roots {
        sqlx::query(
            "INSERT INTO trash (id, file_id, owner_id, original_parent_id, original_name, deleted_at, expires_at) \
             VALUES (?, ?, ?, NULL, ?, ?, ?)",
        )
        .bind(uuid::Uuid::new_v4().to_string())
        .bind(id)
        .bind(owner_id)
        .bind(name)
        .bind(at)
        .bind(&expires)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(roots.len() as u64)
}

/// 列出用户回收站内容。
pub async fn list(db: &Db, owner_id: &str) -> AppResult<Vec<TrashItem>> {
    let items = sqlx::query_as::<_, TrashItem>(
        "SELECT t.id AS id, t.file_id AS file_id, f.name AS name, f.file_type AS file_type, \
                f.size_bytes AS size_bytes, f.color AS color, p.name AS original_folder, \
                t.deleted_at AS deleted_at, t.expires_at AS expires_at \
         FROM trash t JOIN files f ON f.id = t.file_id \
         LEFT JOIN files p ON p.id = t.original_parent_id AND p.owner_id = t.owner_id AND p.is_deleted = 0 \
         WHERE t.owner_id = ? ORDER BY t.deleted_at DESC",
    )
    .bind(owner_id)
    .fetch_all(db)
    .await?;
    Ok(items)
}

/// 恢复回收站中的项目。原目录已删则恢复到根目录。
pub async fn restore(db: &Db, owner_id: &str, trash_id: &str) -> AppResult<FileEntry> {
    let trash = fetch_trash(db, owner_id, trash_id).await?;

    // 决定恢复目标父目录：原父目录仍存在且未删除才使用，否则回到根目录。
    let restore_parent: Option<String> = match &trash.original_parent_id {
        Some(pid) => {
            let alive: Option<(String,)> = sqlx::query_as(
                "SELECT id FROM files WHERE id = ? AND owner_id = ? AND is_deleted = 0",
            )
            .bind(pid)
            .bind(owner_id)
            .fetch_optional(db)
            .await?;
            alive.map(|(id,)| id)
        }
        None => None,
    };

    // 处理目标目录下的重名冲突。
    let mut name = trash.original_name.clone();
    if name_taken(db, owner_id, restore_parent.as_deref(), &name).await? {
        name = format!("{name} (已还原 {})", Utc::now().format("%Y%m%d%H%M%S"));
    }

    let subtree = file_service::collect_subtree_ids(db, owner_id, &trash.file_id).await?;
    let now = now_rfc3339();

    let mut tx = db.begin().await?;
    // 顶层项目先更新父目录与（可能调整后的）名称，再解除删除标记：
    // 顺序反过来，原名会在原目录里撞上唯一索引。
    sqlx::query(
        "UPDATE files SET parent_id = ?, name = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
    )
    .bind(restore_parent.as_deref())
    .bind(&name)
    .bind(&now)
    .bind(&trash.file_id)
    .bind(owner_id)
    .execute(&mut *tx)
    .await?;
    for fid in &subtree {
        sqlx::query(
            "UPDATE files SET is_deleted = 0, updated_at = ? WHERE id = ? AND owner_id = ?",
        )
        .bind(&now)
        .bind(fid)
        .bind(owner_id)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query("DELETE FROM trash WHERE id = ? AND owner_id = ?")
        .bind(trash_id)
        .bind(owner_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;

    file_service::get_owned(db, owner_id, &trash.file_id).await
}

/// 立即永久删除单个回收站项目，返回释放的字节数。
pub async fn delete_permanent(
    db: &Db,
    data_root: &Path,
    owner_id: &str,
    trash_id: &str,
) -> AppResult<u64> {
    let trash = fetch_trash(db, owner_id, trash_id).await?;
    let (_, bytes) = purge_subtree(db, data_root, owner_id, &trash.file_id).await?;
    Ok(bytes)
}

/// 清空回收站，返回 (删除项目数, 释放字节数)。
pub async fn empty(db: &Db, data_root: &Path, owner_id: &str) -> AppResult<(u64, u64)> {
    let rows: Vec<(String,)> = sqlx::query_as("SELECT file_id FROM trash WHERE owner_id = ?")
        .bind(owner_id)
        .fetch_all(db)
        .await?;

    let mut total_bytes = 0u64;
    let count = rows.len() as u64;
    for (file_id,) in rows {
        let (_, bytes) = purge_subtree(db, data_root, owner_id, &file_id).await?;
        total_bytes += bytes;
    }
    Ok((count, total_bytes))
}

/// 全局清理所有已过期的回收站项目（供定时任务调用）。返回清理的项目数。
pub async fn cleanup_expired(db: &Db, data_root: &Path) -> AppResult<u64> {
    let now = now_rfc3339();
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT file_id, owner_id FROM trash WHERE expires_at <= ?")
            .bind(&now)
            .fetch_all(db)
            .await?;

    let count = rows.len() as u64;
    for (file_id, owner_id) in rows {
        if let Err(e) = purge_subtree(db, data_root, &owner_id, &file_id).await {
            tracing::warn!(file_id = %file_id, error = %e, "{}", crate::log_text!(TrashCleanupExpiredFailed));
        }
    }
    Ok(count)
}

/// 永久删除归某个回收站项目所有的子树：先在一个事务里删行（CASCADE 删除回收站记录），
/// 提交后再删这些行对应的物理文件。里面有自己记录的项目保留，它指向本子树的 `parent_id`
/// 由外键置空，之后还原到根目录。返回 (删除文件数, 释放字节数)。物理删除失败仅告警，不中断。
async fn purge_subtree(
    db: &Db,
    data_root: &Path,
    owner_id: &str,
    root_id: &str,
) -> AppResult<(u64, u64)> {
    let subtree = file_service::collect_subtree_ids(db, owner_id, root_id).await?;

    let mut tx = db.begin().await?;
    let mut purged = Vec::new();
    for fid in &subtree {
        // `is_deleted = 1`：活着的行删不掉，它的物理文件也就不会进下面的清单。
        let row: Option<(String, i64)> = sqlx::query_as(
            "DELETE FROM files WHERE id = ? AND owner_id = ? AND is_deleted = 1 \
             RETURNING file_type, size_bytes",
        )
        .bind(fid)
        .bind(owner_id)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some((file_type, size)) = row
            && file_type == crate::models::file::FILE_TYPE_FILE
        {
            purged.push((fid, size));
        }
    }
    tx.commit().await?;

    let mut deleted_files = 0u64;
    let mut released = 0u64;
    for (fid, size) in purged {
        super::media_service::remove_cache(data_root, owner_id, fid).await;
        let path = path_resolver::file_path(data_root, owner_id, fid);
        match tokio::fs::remove_file(&path).await {
            Ok(_) => {
                deleted_files += 1;
                released += size.max(0) as u64;
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => {
                tracing::warn!(path = %path.display(), error = %e, "{}", crate::log_text!(TrashRemovePhysicalFailed));
            }
        }
    }

    Ok((deleted_files, released))
}

async fn fetch_trash(
    db: &Db,
    owner_id: &str,
    trash_id: &str,
) -> AppResult<crate::models::trash::TrashEntry> {
    sqlx::query_as::<_, crate::models::trash::TrashEntry>(
        "SELECT * FROM trash WHERE id = ? AND owner_id = ?",
    )
    .bind(trash_id)
    .bind(owner_id)
    .fetch_optional(db)
    .await?
    .ok_or(AppError::NotFound)
}

async fn name_taken(
    db: &Db,
    owner_id: &str,
    parent_id: Option<&str>,
    name: &str,
) -> AppResult<bool> {
    let row: Option<(String,)> = match parent_id {
        Some(pid) => sqlx::query_as(
            "SELECT id FROM files WHERE owner_id = ? AND parent_id = ? AND name = ? AND is_deleted = 0",
        )
        .bind(owner_id)
        .bind(pid)
        .bind(name)
        .fetch_optional(db)
        .await?,
        None => sqlx::query_as(
            "SELECT id FROM files WHERE owner_id = ? AND parent_id IS NULL AND name = ? AND is_deleted = 0",
        )
        .bind(owner_id)
        .bind(name)
        .fetch_optional(db)
        .await?,
    };
    Ok(row.is_some())
}

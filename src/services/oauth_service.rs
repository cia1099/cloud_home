//! 第三方登录的账户逻辑：按第三方资料找到、关联或新建账户。
//!
//! 规则见 spec/backend.md「第三方登录」。要点：
//! - 账户只由 `(provider, subject)` 这条 `managed_by = provider` 的标识行认定；
//! - 邮箱必须是第三方声明「已验证」的，才用来关联或建号；
//! - 关联到既有账户时，该账户的本地邮箱也必须已验证，否则任何人都能先抢注
//!   他人邮箱、等本人用 Google 登录时被「并入」攻击者持有密码的账户；
//!   邮箱未验证时不并入，而是发一个短时、单次、限次的凭证（`link_proofs`），
//!   凭证 + 该账户的密码才能并入（R-093），密码不对就绝不并入；
//! - 所有查询都落在具体 `user_id` 或 `(provider, identifier)` 上，不会跨账户读写。

use crate::auth::firebase::ExternalProfile;
use crate::auth::password;
use crate::config::RegistrationPolicy;
use crate::db::Db;
use crate::error::{AppError, AppResult};
use crate::models::user::{
    APPROVAL_PENDING, APPROVAL_REJECTED, PROVIDER_EMAIL, User, UserIdentity,
};
use crate::services::user_service::{self, NewIdentity, RegisterSource, insert_identity};
use crate::util::now_rfc3339;
use chrono::{Duration, Utc};

/// 409：邮箱已属于一个「本地邮箱尚未验证」的账户；响应带并入凭证，需再提交该账户的密码。
pub const CODE_EMAIL_UNVERIFIED_LINK: &str = "OAUTH_EMAIL_UNVERIFIED_LINK";
/// 409：该第三方账号已绑定到另一个账户。
pub const CODE_ACCOUNT_ALREADY_LINKED: &str = "OAUTH_ACCOUNT_ALREADY_LINKED";
/// 409：当前账户已绑定同一 provider 的另一个第三方账号。
pub const CODE_PROVIDER_ALREADY_LINKED: &str = "OAUTH_PROVIDER_ALREADY_LINKED";
/// 409：并入凭证无效（已过期、已使用、试错次数用完或不存在，同一回答）。
pub const CODE_LINK_PROOF_INVALID: &str = "LINK_PROOF_INVALID";
/// 409：这是账户仅剩的登录方式，不能解除。
pub const CODE_LAST_METHOD: &str = "LAST_SIGN_IN_METHOD";

/// 并入凭证的有效期（分钟）。
const PROOF_TTL_MINUTES: i64 = 10;
/// 一个凭证最多允许的密码尝试次数（含正确的那次）；用完即作废，要重新用 Google 登录取新的。
const PROOF_MAX_ATTEMPTS: i64 = 5;

/// 「需要密码确认并入」：把已验证的第三方身份与某个账户绑在一起的凭证。
pub struct LinkProof {
    /// 明文凭证（只在此处出现一次，库里只存哈希）。
    pub token: String,
    pub expires_at: String,
    /// 第三方已验证的邮箱（即被撞上的账户的邮箱）。
    pub email: String,
}

/// `login` 的两种结局。
pub enum LoginOutcome {
    SignedIn(OAuthLogin),
    /// 邮箱撞上本地邮箱未验证的账户：不并入，等凭证 + 密码。
    PasswordRequired(LinkProof),
}

/// 登录结果。
pub struct OAuthLogin {
    pub user: User,
    /// 本次是否新建了账户；`user.is_active == 0` 且为新建 ⇒ 等待管理员批准（handler 回 202）。
    pub created: bool,
    /// 既有账户经已验证的邮箱并入、刚刚多了这种登录方式（要通知本人的聊天）。
    pub linked: bool,
}

/// 登录：已绑定则同步资料后返回该账户；否则按已验证邮箱关联既有账户或新建。
///
/// 新建账户与 `/auth/register` 走同一条注册闸门与审批规则
/// （`user_service::admission_gate` / `insert_user`）：closed 拒绝、approval 待批准、
/// open 直接启用、引导规则同样适用。已存在但未获批准的账户登录一律 403。
/// 邮箱撞上本地邮箱未验证的账户 ⇒ `PasswordRequired`（什么都没写进账户，只留一个凭证）。
pub async fn login(
    db: &Db,
    policy: &RegistrationPolicy,
    provider: &str,
    profile: &ExternalProfile,
    source: RegisterSource,
) -> AppResult<LoginOutcome> {
    let subject = subject_of(profile)?;

    if let Some(identity) = find_identity(db, provider, subject).await? {
        let user = user_service::get(db, &identity.user_id).await?;
        ensure_usable(provider, &user)?;
        sync_profile(db, provider, &user, profile).await?;
        let user = user_service::get(db, &user.id).await?;
        return Ok(LoginOutcome::SignedIn(OAuthLogin {
            user,
            created: false,
            linked: false,
        }));
    }

    let email = verified_email(profile)?;
    // 先过注册闸门再进事务：已有账户并入不算注册，但无法事先区分，所以只对「会新建」的分支把关。
    let existing = find_identity(db, PROVIDER_EMAIL, &email).await?;
    let mut outcome = None;
    if existing.is_none() {
        user_service::admission_gate(db, policy, &source).await?;
    }

    if let Some(local) = &existing
        && local.verified_at.is_none()
    {
        let proof = issue_proof(db, &local.user_id, provider, subject, email).await?;
        return Ok(LoginOutcome::PasswordRequired(proof));
    }

    let now = now_rfc3339();
    let mut tx = db.begin().await?;
    let user_id = match existing {
        Some(local) => local.user_id,
        None => {
            let id = uuid::Uuid::new_v4().to_string();
            let name = display_name(profile, &email);
            outcome = Some(user_service::insert_user(&mut tx, &id, &name, &source, &now).await?);
            let managed_email = NewIdentity {
                verified_at: Some(&now),
                managed_by: Some(provider),
                ..NewIdentity::new(&id, PROVIDER_EMAIL, &email)
            };
            insert_identity(&mut tx, &managed_email, &now).await?;
            id
        }
    };

    let identity = NewIdentity {
        verified_at: Some(&now),
        managed_by: Some(provider),
        ..NewIdentity::new(&user_id, provider, subject)
    };
    insert_identity(&mut tx, &identity, &now).await?;
    tx.commit().await?;

    let user = user_service::get(db, &user_id).await?;
    let created = outcome.is_some();
    if !created {
        ensure_usable(provider, &user)?;
    }
    Ok(LoginOutcome::SignedIn(OAuthLogin {
        user,
        created,
        linked: !created,
    }))
}

/// 为「邮箱撞上未验证账户」发凭证：同一（账户, provider, subject）只留最新一个，顺手清掉过期的。
async fn issue_proof(
    db: &Db,
    user_id: &str,
    provider: &str,
    subject: &str,
    email: String,
) -> AppResult<LinkProof> {
    let token = hex::encode(rand::random::<[u8; 32]>());
    let now = now_rfc3339();
    let expires_at = (Utc::now() + Duration::minutes(PROOF_TTL_MINUTES)).to_rfc3339();
    let mut tx = db.begin().await?;
    sqlx::query(
        "DELETE FROM oauth_link_proofs WHERE expires_at <= ? \
         OR (user_id = ? AND provider = ? AND subject = ?)",
    )
    .bind(&now)
    .bind(user_id)
    .bind(provider)
    .bind(subject)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO oauth_link_proofs (token_hash, user_id, provider, subject, created_at, expires_at) \
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(crate::chat::digest(&token))
    .bind(user_id)
    .bind(provider)
    .bind(subject)
    .bind(&now)
    .bind(&expires_at)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    crate::audit!(
        info,
        "auth.oauth_link",
        "password_required",
        provider = %provider,
        user_id = %user_id,
        "{}", crate::log_text!(OauthLinkPasswordRequired)
    );
    Ok(LinkProof {
        token,
        expires_at,
        email,
    })
}

fn invalid_proof() -> AppError {
    AppError::CodedConflict(
        CODE_LINK_PROOF_INVALID,
        "并入凭证无效：已过期、已使用、试错次数用完或不存在；请重新用第三方登录".into(),
    )
}

/// 用凭证 + 账户密码完成并入：绑定第三方身份、把本地邮箱标记为已验证（第三方已证明）。
///
/// 每次调用先原子地消耗一次尝试（上限 `PROOF_MAX_ATTEMPTS`，并发也不会超），密码错误就此
/// 记审计、回 401，绝不并入；密码对才原子地把凭证标记为已用（只有一个请求能赢）。
/// 账户是否已获批准不影响并入本身，但待批准 / 已拒绝的账户随后得到与密码登录一致的 403。
/// 所有查询按凭证哈希或其中的 `user_id` 限定。
pub async fn confirm_link(db: &Db, token: &str, password_input: &str) -> AppResult<OAuthLogin> {
    let hash = crate::chat::digest(token);
    let now = now_rfc3339();
    let claimed: Option<(String, String, String)> = sqlx::query_as(
        "UPDATE oauth_link_proofs SET attempts = attempts + 1 \
         WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? AND attempts < ? \
         RETURNING user_id, provider, subject",
    )
    .bind(&hash)
    .bind(&now)
    .bind(PROOF_MAX_ATTEMPTS)
    .fetch_optional(db)
    .await?;
    let Some((user_id, provider, subject)) = claimed else {
        crate::audit!(
            warn,
            "auth.oauth_link",
            "failure",
            reason = "proof_invalid",
            "{}",
            crate::log_text!(OauthLinkProofInvalid)
        );
        return Err(invalid_proof());
    };

    let credential = user_service::password_credential(db, &user_id).await?;
    let ok = credential
        .as_ref()
        .is_some_and(|c| password::verify(password_input, c.secret.as_deref().unwrap_or("")));
    if !ok {
        crate::audit!(
            warn,
            "auth.oauth_link",
            "failure",
            reason = "bad_password",
            provider = %provider,
            user_id = %user_id,
            "{}", crate::log_text!(OauthLinkBadPassword)
        );
        return Err(AppError::Unauthorized);
    }

    let used = sqlx::query(
        "UPDATE oauth_link_proofs SET used_at = ? WHERE token_hash = ? AND used_at IS NULL",
    )
    .bind(&now)
    .bind(&hash)
    .execute(db)
    .await?;
    if used.rows_affected() == 0 {
        return Err(invalid_proof());
    }

    // 凭证里的第三方身份本身已被服务端验过签；绑定仍走 `link`，别人的身份绝不转移。
    link_subject(db, &user_id, &provider, &subject).await?;
    user_service::mark_verified(db, &user_id, PROVIDER_EMAIL).await?;
    crate::audit!(
        info,
        "auth.oauth_link",
        "success",
        provider = %provider,
        user_id = %user_id,
        via = "password",
        "{}", crate::log_text!(OauthLinked)
    );

    let user = user_service::get(db, &user_id).await?;
    ensure_usable(&provider, &user)?;
    Ok(OAuthLogin {
        user,
        created: false,
        linked: true,
    })
}

/// 账户必须已获批准且启用：pending / rejected 给出与密码登录一致的 403，其余（被运维删除）401。
fn ensure_usable(provider: &str, user: &User) -> AppResult<()> {
    if user.is_active == 1 {
        return Ok(());
    }
    let (reason, err) = match user.approval_status.as_str() {
        APPROVAL_PENDING => ("pending_approval", AppError::AccountPending),
        APPROVAL_REJECTED => ("rejected", AppError::AccountRejected),
        _ => ("user_inactive", AppError::Unauthorized),
    };
    crate::audit!(
        warn,
        "auth.oauth_login",
        "failure",
        reason = reason,
        provider = %provider,
        user_id = %user.id,
        "{}", crate::log_text!(OauthInactive)
    );
    Err(err)
}

/// 为已登录账户绑定第三方账号。幂等（返回这次是否真的新增了登录方式）；
/// 该第三方账号属于别人、或本账户已绑了同一家的另一个账号，都是 409，绝不转移归属。
pub async fn link(
    db: &Db,
    user_id: &str,
    provider: &str,
    profile: &ExternalProfile,
) -> AppResult<bool> {
    link_subject(db, user_id, provider, subject_of(profile)?).await
}

async fn link_subject(db: &Db, user_id: &str, provider: &str, subject: &str) -> AppResult<bool> {
    if let Some(found) = find_identity(db, provider, subject).await? {
        return if found.user_id == user_id {
            Ok(false)
        } else {
            Err(AppError::CodedConflict(
                CODE_ACCOUNT_ALREADY_LINKED,
                "该第三方账号已绑定到另一个账户".into(),
            ))
        };
    }

    let mine = sqlx::query_as::<_, UserIdentity>(
        "SELECT * FROM user_identities WHERE user_id = ? AND provider = ?",
    )
    .bind(user_id)
    .bind(provider)
    .fetch_optional(db)
    .await?;
    if mine.is_some() {
        return Err(AppError::CodedConflict(
            CODE_PROVIDER_ALREADY_LINKED,
            format!("当前账户已绑定另一个 {provider} 账号"),
        ));
    }

    let now = now_rfc3339();
    let identity = NewIdentity {
        verified_at: Some(&now),
        managed_by: Some(provider),
        ..NewIdentity::new(user_id, provider, subject)
    };
    let mut conn = db.acquire().await?;
    insert_identity(&mut conn, &identity, &now).await?;
    Ok(true)
}

/// 账户当前的登录方式数：密码，加上每一种第三方登录（`managed_by` 等于 provider 的那行）。
/// 邮箱 / 手机号是登录标识，不算一种方式。
pub async fn method_count(db: &Db, user_id: &str) -> AppResult<i64> {
    Ok(sqlx::query_scalar(
        "SELECT COUNT(*) FROM user_identities \
         WHERE user_id = ? AND (provider = 'password' OR provider = managed_by)",
    )
    .bind(user_id)
    .fetch_one(db)
    .await?)
}

/// 这种第三方登录方式现在能解除吗？没绑 → 404；是最后一种方式 → 409 `LAST_SIGN_IN_METHOD`。
pub async fn ensure_unlinkable(db: &Db, user_id: &str, provider: &str) -> AppResult<()> {
    let bound: Option<(i64,)> = sqlx::query_as(
        "SELECT 1 FROM user_identities WHERE user_id = ? AND provider = ? AND managed_by = provider",
    )
    .bind(user_id)
    .bind(provider)
    .fetch_optional(db)
    .await?;
    if bound.is_none() {
        return Err(AppError::NotFound);
    }
    if method_count(db, user_id).await? < 2 {
        return Err(AppError::CodedConflict(
            CODE_LAST_METHOD,
            "这是你仅剩的登录方式，不能解除；请先绑定另一种方式".into(),
        ));
    }
    Ok(())
}

/// 解除一种第三方登录方式。「至少保留一种」写在同一条 DELETE 里（并发解除两种也留得下一种）。
/// 平台上的第三方账号不受影响；若该账户的邮箱由这家托管，它不会因此丢失——
/// 账户只有第三方方式时这就是最后一种，本来就解除不了。
pub async fn unlink(db: &Db, user_id: &str, provider: &str) -> AppResult<()> {
    ensure_unlinkable(db, user_id, provider).await?;
    let removed = sqlx::query(
        "DELETE FROM user_identities WHERE user_id = ? AND provider = ? AND managed_by = provider \
         AND (SELECT COUNT(*) FROM user_identities \
              WHERE user_id = ? AND (provider = 'password' OR provider = managed_by)) > 1",
    )
    .bind(user_id)
    .bind(provider)
    .bind(user_id)
    .execute(db)
    .await?;
    if removed.rows_affected() == 0 {
        return Err(AppError::CodedConflict(
            CODE_LAST_METHOD,
            "这是你仅剩的登录方式，不能解除；请先绑定另一种方式".into(),
        ));
    }
    Ok(())
}

/// 移除刚设的第一个密码（只给聊天里的「不是我，移除」用；`DELETE /me/identities/*` 解除不了密码）。
/// 同样至少保留一种登录方式。
pub async fn remove_password(db: &Db, user_id: &str) -> AppResult<()> {
    let removed = sqlx::query(
        "DELETE FROM user_identities WHERE user_id = ? AND provider = 'password' \
         AND (SELECT COUNT(*) FROM user_identities \
              WHERE user_id = ? AND (provider = 'password' OR provider = managed_by)) > 1",
    )
    .bind(user_id)
    .bind(user_id)
    .execute(db)
    .await?;
    if removed.rows_affected() == 0
        && user_service::password_credential(db, user_id)
            .await?
            .is_some()
    {
        return Err(AppError::CodedConflict(
            CODE_LAST_METHOD,
            "这是你仅剩的登录方式，不能解除；请先绑定另一种方式".into(),
        ));
    }
    Ok(())
}

async fn find_identity(db: &Db, provider: &str, subject: &str) -> AppResult<Option<UserIdentity>> {
    let row = sqlx::query_as::<_, UserIdentity>(
        "SELECT * FROM user_identities WHERE provider = ? AND identifier = ?",
    )
    .bind(provider)
    .bind(subject)
    .fetch_optional(db)
    .await?;
    Ok(row)
}

fn subject_of(profile: &ExternalProfile) -> AppResult<&str> {
    let s = profile.subject.trim();
    if s.is_empty() {
        return Err(AppError::Unauthorized);
    }
    Ok(s)
}

/// 第三方必须声明邮箱已验证；否则明确拒绝并说明原因，不静默降级。
fn verified_email(profile: &ExternalProfile) -> AppResult<String> {
    match profile.email.as_deref() {
        Some(raw) if profile.email_verified => user_service::normalize_email(raw),
        _ => Err(AppError::BadRequest(
            "第三方未提供已验证的邮箱（或使用了私密转发地址），无法登录".into(),
        )),
    }
}

fn display_name(profile: &ExternalProfile, email: &str) -> String {
    profile
        .name
        .as_deref()
        .map(str::trim)
        .filter(|n| !n.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| email.split('@').next().unwrap_or(email).to_string())
}

/// 每次第三方登录按其响应同步资料：覆盖 `username`，并更新本 provider 托管的邮箱行。
/// `managed_by IS NULL` 的行绝不碰；邮箱撞上别的账户则跳过并告警，不挡登录。
async fn sync_profile(
    db: &Db,
    provider: &str,
    user: &User,
    profile: &ExternalProfile,
) -> AppResult<()> {
    if let Some(name) = profile
        .name
        .as_deref()
        .map(str::trim)
        .filter(|n| !n.is_empty())
        && name != user.username
    {
        user_service::update_username(db, &user.id, name).await?;
    }

    let Ok(email) = verified_email(profile) else {
        return Ok(());
    };
    let res = sqlx::query(
        "UPDATE user_identities SET identifier = ?, updated_at = ? \
         WHERE user_id = ? AND provider = ? AND managed_by = ? AND identifier <> ?",
    )
    .bind(&email)
    .bind(now_rfc3339())
    .bind(&user.id)
    .bind(PROVIDER_EMAIL)
    .bind(provider)
    .bind(&email)
    .execute(db)
    .await;
    if let Err(sqlx::Error::Database(e)) = &res
        && e.is_unique_violation()
    {
        crate::audit!(
            warn,
            "auth.oauth_sync",
            "skipped",
            reason = "email_taken",
            provider = %provider,
            user_id = %user.id,
            "{}", crate::log_text!(OauthEmailTaken)
        );
        return Ok(());
    }
    res?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_pool;
    use crate::models::registration::RegistrationMode;
    use crate::services::registration_service;

    /// 新库并把注册模式存成 `mode`（库里没有存储值时，空库默认 open、已有账户默认 approval）。
    async fn pool_with(mode: RegistrationMode) -> Db {
        let db = test_pool().await;
        registration_service::set(&db, mode).await.unwrap();
        db
    }
    use crate::services::user_service::NewAccount;

    fn policy() -> RegistrationPolicy {
        RegistrationPolicy {
            rate_per_ip_per_hour: 100,
            pending_max: 100,
            pending_expire_days: 14,
        }
    }

    fn src(is_local: bool) -> RegisterSource {
        RegisterSource {
            ip: Some("8.8.8.8".into()),
            is_local,
        }
    }

    fn profile(subject: &str, email: &str) -> ExternalProfile {
        ExternalProfile {
            subject: subject.into(),
            email: Some(email.into()),
            email_verified: true,
            name: Some("Dad".into()),
            auth_time: 0,
        }
    }

    /// 把 `PasswordRequired` 折成 `OAUTH_EMAIL_UNVERIFIED_LINK` 错误，便于沿用 matches。
    fn signed_in(o: AppResult<LoginOutcome>) -> AppResult<OAuthLogin> {
        match o? {
            LoginOutcome::SignedIn(l) => Ok(l),
            LoginOutcome::PasswordRequired(_) => Err(AppError::CodedConflict(
                CODE_EMAIL_UNVERIFIED_LINK,
                String::new(),
            )),
        }
    }

    async fn sign_in(
        db: &Db,
        p: &RegistrationPolicy,
        subject: &str,
        email: &str,
    ) -> AppResult<OAuthLogin> {
        signed_in(login(db, p, "google", &profile(subject, email), src(false)).await)
    }

    async fn proof_with(db: &Db, p: &RegistrationPolicy, subject: &str, email: &str) -> LinkProof {
        match login(db, p, "google", &profile(subject, email), src(false))
            .await
            .unwrap()
        {
            LoginOutcome::PasswordRequired(x) => x,
            LoginOutcome::SignedIn(_) => panic!("expected a password-required outcome"),
        }
    }

    async fn proof_for(db: &Db, subject: &str, email: &str) -> LinkProof {
        proof_with(db, &policy(), subject, email).await
    }

    fn is_proof_invalid(r: &AppResult<OAuthLogin>) -> bool {
        matches!(r, Err(AppError::CodedConflict(CODE_LINK_PROOF_INVALID, _)))
    }

    /// 以 open 模式注册一个密码账户（已启用）。
    async fn password_user(db: &Db, name: &str, email: &str) -> User {
        user_service::register(
            db,
            &policy(),
            NewAccount {
                username: name,
                password: "password123",
                email: Some(email),
                phone: None,
            },
            src(false),
        )
        .await
        .unwrap()
        .0
    }

    async fn user_count(db: &Db) -> i64 {
        let n: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM users")
            .fetch_one(db)
            .await
            .unwrap();
        n.0
    }

    #[tokio::test]
    async fn first_login_creates_account_and_identities() {
        let db = pool_with(RegistrationMode::Open).await;
        let r = sign_in(&db, &policy(), "g-1", "Dad@Gmail.com")
            .await
            .unwrap();
        assert!(r.created);
        assert_eq!(r.user.is_active, 1);
        assert_eq!(r.user.username, "Dad");
        let ids = user_service::identities(&db, &r.user.id).await.unwrap();
        let google = ids.iter().find(|i| i.provider == "google").unwrap();
        assert_eq!(google.identifier, "g-1");
        assert_eq!(google.managed_by.as_deref(), Some("google"));
        assert!(google.verified_at.is_some());
        let email = ids.iter().find(|i| i.provider == "email").unwrap();
        assert_eq!(email.identifier, "dad@gmail.com");
        assert_eq!(email.managed_by.as_deref(), Some("google"));
        assert!(ids.iter().all(|i| i.provider != "password"));
    }

    #[tokio::test]
    async fn repeat_login_is_same_user_and_syncs_name() {
        let db = pool_with(RegistrationMode::Open).await;
        let a = sign_in(&db, &policy(), "g-1", "dad@gmail.com")
            .await
            .unwrap();
        let mut p = profile("g-1", "dad@gmail.com");
        p.name = Some("Father".into());
        let b = signed_in(login(&db, &policy(), "google", &p, src(false)).await).unwrap();
        assert!(!b.created);
        assert_eq!(a.user.id, b.user.id);
        assert_eq!(b.user.username, "Father");
        assert_eq!(user_count(&db).await, 1);
    }

    #[tokio::test]
    async fn different_subjects_are_isolated_accounts() {
        let db = pool_with(RegistrationMode::Open).await;
        let a = sign_in(&db, &policy(), "g-1", "a@gmail.com").await.unwrap();
        let b = sign_in(&db, &policy(), "g-2", "b@gmail.com").await.unwrap();
        assert_ne!(a.user.id, b.user.id);
        // 同一 subject 在另一家 provider 下是另一个身份，不会落到别人账户。
        let c = signed_in(
            login(
                &db,
                &policy(),
                "apple",
                &profile("g-1", "c@icloud.com"),
                src(false),
            )
            .await,
        )
        .unwrap();
        assert_ne!(c.user.id, a.user.id);
    }

    #[tokio::test]
    async fn unverified_or_missing_email_is_rejected_with_reason() {
        let db = pool_with(RegistrationMode::Open).await;
        let mut p = profile("g-1", "a@gmail.com");
        p.email_verified = false;
        let r = signed_in(login(&db, &policy(), "google", &p, src(false)).await);
        assert!(matches!(r, Err(AppError::BadRequest(_))));
        p.email = None;
        p.email_verified = true;
        let r = signed_in(login(&db, &policy(), "google", &p, src(false)).await);
        assert!(matches!(r, Err(AppError::BadRequest(_))));
    }

    #[tokio::test]
    async fn approval_mode_creates_pending_account_without_session() {
        let db = pool_with(RegistrationMode::Approval).await;
        let p = policy();
        let r = sign_in(&db, &p, "g-1", "a@gmail.com").await.unwrap();
        assert!(r.created);
        assert_eq!(r.user.is_active, 0);
        assert_eq!(r.user.approval_status, "pending");
        // 再次登录：仍待批准，403，不会再建号。
        let again = sign_in(&db, &p, "g-1", "a@gmail.com").await;
        assert!(matches!(again, Err(AppError::AccountPending)));
        assert_eq!(user_count(&db).await, 1);
    }

    #[tokio::test]
    async fn approval_mode_bootstraps_first_local_account_only() {
        let db = pool_with(RegistrationMode::Approval).await;
        let p = policy();
        let first =
            signed_in(login(&db, &p, "google", &profile("g-1", "a@gmail.com"), src(true)).await)
                .unwrap();
        assert_eq!(first.user.is_active, 1);
        assert_eq!(first.user.approval_decided_by.as_deref(), Some("bootstrap"));
        let second =
            signed_in(login(&db, &p, "google", &profile("g-2", "b@gmail.com"), src(true)).await)
                .unwrap();
        assert_eq!(second.user.is_active, 0);
    }

    #[tokio::test]
    async fn approved_pending_account_can_then_login() {
        let db = pool_with(RegistrationMode::Approval).await;
        let p = policy();
        let r = sign_in(&db, &p, "g-1", "a@gmail.com").await.unwrap();
        sqlx::query("UPDATE users SET approval_status = 'approved', is_active = 1 WHERE id = ?")
            .bind(&r.user.id)
            .execute(&db)
            .await
            .unwrap();
        let again = sign_in(&db, &p, "g-1", "a@gmail.com").await.unwrap();
        assert!(!again.created);
        assert_eq!(again.user.id, r.user.id);
    }

    #[tokio::test]
    async fn rejected_account_gets_account_rejected() {
        let db = pool_with(RegistrationMode::Approval).await;
        let p = policy();
        let r = sign_in(&db, &p, "g-1", "a@gmail.com").await.unwrap();
        sqlx::query("UPDATE users SET approval_status = 'rejected' WHERE id = ?")
            .bind(&r.user.id)
            .execute(&db)
            .await
            .unwrap();
        let again = sign_in(&db, &p, "g-1", "a@gmail.com").await;
        assert!(matches!(again, Err(AppError::AccountRejected)));
    }

    #[tokio::test]
    async fn closed_mode_refuses_new_accounts_but_not_existing_ones() {
        let db = pool_with(RegistrationMode::Open).await;
        let existing = sign_in(&db, &policy(), "g-1", "a@gmail.com").await.unwrap();
        registration_service::set(&db, RegistrationMode::Closed)
            .await
            .unwrap();
        let closed = policy();
        let new = sign_in(&db, &closed, "g-2", "b@gmail.com").await;
        assert!(matches!(new, Err(AppError::RegistrationClosed)));
        let back = sign_in(&db, &closed, "g-1", "a@gmail.com").await.unwrap();
        assert_eq!(back.user.id, existing.user.id);
    }

    #[tokio::test]
    async fn pending_queue_limit_applies_to_oauth_signups() {
        let db = pool_with(RegistrationMode::Approval).await;
        let p = RegistrationPolicy {
            pending_max: 1,
            ..policy()
        };
        sign_in(&db, &p, "g-1", "a@gmail.com").await.unwrap();
        let r = sign_in(&db, &p, "g-2", "b@gmail.com").await;
        assert!(matches!(r, Err(AppError::RegistrationBusy(_))));
    }

    #[tokio::test]
    async fn links_onto_account_with_verified_local_email_only() {
        let db = pool_with(RegistrationMode::Open).await;
        let owner = password_user(&db, "owner", "dad@gmail.com").await;

        // 本地邮箱未验证：拒绝并入，带专用错误码。
        let r = sign_in(&db, &policy(), "g-1", "dad@gmail.com").await;
        assert!(matches!(
            r,
            Err(AppError::CodedConflict(CODE_EMAIL_UNVERIFIED_LINK, _))
        ));

        user_service::mark_verified(&db, &owner.id, "email")
            .await
            .unwrap();
        let u = sign_in(&db, &policy(), "g-1", "dad@gmail.com")
            .await
            .unwrap();
        assert!(!u.created);
        assert_eq!(u.user.id, owner.id);
        // 本地自有的邮箱行不被第三方改写。
        let ids = user_service::identities(&db, &owner.id).await.unwrap();
        let email = ids.iter().find(|i| i.provider == "email").unwrap();
        assert!(email.managed_by.is_none());
    }

    #[tokio::test]
    async fn deactivated_account_cannot_login() {
        let db = pool_with(RegistrationMode::Open).await;
        let u = sign_in(&db, &policy(), "g-1", "a@gmail.com").await.unwrap();
        sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
            .bind(&u.user.id)
            .execute(&db)
            .await
            .unwrap();
        let r = sign_in(&db, &policy(), "g-1", "a@gmail.com").await;
        assert!(matches!(r, Err(AppError::Unauthorized)));
    }

    #[tokio::test]
    async fn sync_skips_email_owned_by_another_account() {
        let db = pool_with(RegistrationMode::Open).await;
        let a = sign_in(&db, &policy(), "g-1", "a@gmail.com").await.unwrap();
        sign_in(&db, &policy(), "g-2", "b@gmail.com").await.unwrap();
        // a 在 Google 改了邮箱，撞上 b：登录放行，邮箱保持原样。
        let again = sign_in(&db, &policy(), "g-1", "b@gmail.com").await.unwrap();
        assert_eq!(again.user.id, a.user.id);
        let ids = user_service::identities(&db, &a.user.id).await.unwrap();
        let email = ids.iter().find(|i| i.provider == "email").unwrap();
        assert_eq!(email.identifier, "a@gmail.com");
    }

    #[tokio::test]
    async fn link_is_idempotent_and_never_steals() {
        let db = pool_with(RegistrationMode::Open).await;
        let a = password_user(&db, "alice", "a@x.com").await;
        let b = password_user(&db, "bob", "b@x.com").await;

        link(&db, &a.id, "google", &profile("g-1", "w@gmail.com"))
            .await
            .unwrap();
        link(&db, &a.id, "google", &profile("g-1", "w@gmail.com"))
            .await
            .unwrap();

        // bob 拿同一个第三方账号来绑：专用 409，且归属不变。
        let r = link(&db, &b.id, "google", &profile("g-1", "w@gmail.com")).await;
        assert!(matches!(
            r,
            Err(AppError::CodedConflict(CODE_ACCOUNT_ALREADY_LINKED, _))
        ));
        // alice 再绑同家的另一个账号：另一个专用 409。
        let r = link(&db, &a.id, "google", &profile("g-2", "x@gmail.com")).await;
        assert!(matches!(
            r,
            Err(AppError::CodedConflict(CODE_PROVIDER_ALREADY_LINKED, _))
        ));

        // 绑定后用 Google 登录进的就是 alice，bob 身上没有 google 标识。
        let u = sign_in(&db, &policy(), "g-1", "w@gmail.com").await.unwrap();
        assert_eq!(u.user.id, a.id);
        let bob_ids = user_service::identities(&db, &b.id).await.unwrap();
        assert!(bob_ids.iter().all(|i| i.provider != "google"));
    }

    #[tokio::test]
    async fn unverified_match_issues_proof_and_changes_nothing() {
        let db = pool_with(RegistrationMode::Open).await;
        let owner = password_user(&db, "owner", "dad@gmail.com").await;
        let proof = proof_for(&db, "g-1", "dad@gmail.com").await;
        assert_eq!(proof.email, "dad@gmail.com");
        let ids = user_service::identities(&db, &owner.id).await.unwrap();
        assert!(ids.iter().all(|i| i.provider != "google"));
        let email = ids.iter().find(|i| i.provider == "email").unwrap();
        assert!(email.verified_at.is_none());
        // 库里只存哈希。
        let stored: (String,) = sqlx::query_as("SELECT token_hash FROM oauth_link_proofs")
            .fetch_one(&db)
            .await
            .unwrap();
        assert_ne!(stored.0, proof.token);
    }

    #[tokio::test]
    async fn correct_password_links_and_marks_email_verified() {
        let db = pool_with(RegistrationMode::Open).await;
        let owner = password_user(&db, "owner", "dad@gmail.com").await;
        let proof = proof_for(&db, "g-1", "dad@gmail.com").await;
        let r = confirm_link(&db, &proof.token, "password123")
            .await
            .unwrap();
        assert!(r.linked && !r.created);
        assert_eq!(r.user.id, owner.id);
        let ids = user_service::identities(&db, &owner.id).await.unwrap();
        assert!(
            ids.iter()
                .any(|i| i.provider == "google" && i.identifier == "g-1")
        );
        let email = ids.iter().find(|i| i.provider == "email").unwrap();
        assert!(email.verified_at.is_some());
        // 之后直接用 Google 登录就进这个账户。
        let again = sign_in(&db, &policy(), "g-1", "dad@gmail.com")
            .await
            .unwrap();
        assert_eq!(again.user.id, owner.id);
    }

    #[tokio::test]
    async fn takeover_wrong_password_never_links() {
        let db = pool_with(RegistrationMode::Open).await;
        // 攻击者抢注了受害者的邮箱；受害者用 Google 登录拿到凭证，但不知道攻击者的密码。
        let attacker = password_user(&db, "attacker", "victim@gmail.com").await;
        let proof = proof_for(&db, "g-victim", "victim@gmail.com").await;
        let r = confirm_link(&db, &proof.token, "guess-wrong").await;
        assert!(matches!(r, Err(AppError::Unauthorized)));
        let ids = user_service::identities(&db, &attacker.id).await.unwrap();
        assert!(ids.iter().all(|i| i.provider != "google"));
        let email = ids.iter().find(|i| i.provider == "email").unwrap();
        assert!(email.verified_at.is_none());
        // 登录仍然只会得到凭证，不会进攻击者的账户。
        let r = sign_in(&db, &policy(), "g-victim", "victim@gmail.com").await;
        assert!(matches!(
            r,
            Err(AppError::CodedConflict(CODE_EMAIL_UNVERIFIED_LINK, _))
        ));
    }

    #[tokio::test]
    async fn proof_is_single_use() {
        let db = pool_with(RegistrationMode::Open).await;
        password_user(&db, "owner", "dad@gmail.com").await;
        let proof = proof_for(&db, "g-1", "dad@gmail.com").await;
        confirm_link(&db, &proof.token, "password123")
            .await
            .unwrap();
        let r = confirm_link(&db, &proof.token, "password123").await;
        assert!(is_proof_invalid(&r));
    }

    #[tokio::test]
    async fn proof_expires() {
        let db = pool_with(RegistrationMode::Open).await;
        password_user(&db, "owner", "dad@gmail.com").await;
        let proof = proof_for(&db, "g-1", "dad@gmail.com").await;
        sqlx::query("UPDATE oauth_link_proofs SET expires_at = '2000-01-01T00:00:00+00:00'")
            .execute(&db)
            .await
            .unwrap();
        let r = confirm_link(&db, &proof.token, "password123").await;
        assert!(is_proof_invalid(&r));
    }

    #[tokio::test]
    async fn proof_dies_after_max_wrong_attempts() {
        let db = pool_with(RegistrationMode::Open).await;
        password_user(&db, "owner", "dad@gmail.com").await;
        let proof = proof_for(&db, "g-1", "dad@gmail.com").await;
        for _ in 0..PROOF_MAX_ATTEMPTS {
            let r = confirm_link(&db, &proof.token, "nope-nope").await;
            assert!(matches!(r, Err(AppError::Unauthorized)));
        }
        // 次数用完后，即使密码对也不行。
        let r = confirm_link(&db, &proof.token, "password123").await;
        assert!(is_proof_invalid(&r));
    }

    #[tokio::test]
    async fn unknown_proof_is_invalid() {
        let db = pool_with(RegistrationMode::Open).await;
        let r = confirm_link(&db, "not-a-token", "password123").await;
        assert!(is_proof_invalid(&r));
    }

    #[tokio::test]
    async fn new_proof_replaces_the_previous_one() {
        let db = pool_with(RegistrationMode::Open).await;
        password_user(&db, "owner", "dad@gmail.com").await;
        let first = proof_for(&db, "g-1", "dad@gmail.com").await;
        let second = proof_for(&db, "g-1", "dad@gmail.com").await;
        let r = confirm_link(&db, &first.token, "password123").await;
        assert!(is_proof_invalid(&r));
        confirm_link(&db, &second.token, "password123")
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn pending_account_links_but_stays_pending() {
        let db = pool_with(RegistrationMode::Approval).await;
        let p = policy();
        let (pending, _) = user_service::register(
            &db,
            &p,
            NewAccount {
                username: "pend",
                password: "password123",
                email: Some("dad@gmail.com"),
                phone: None,
            },
            src(false),
        )
        .await
        .unwrap();
        assert_eq!(pending.is_active, 0);
        let proof = proof_with(&db, &p, "g-1", "dad@gmail.com").await;
        let r = confirm_link(&db, &proof.token, "password123").await;
        assert!(matches!(r, Err(AppError::AccountPending)));
        let u = user_service::get(&db, &pending.id).await.unwrap();
        assert_eq!((u.is_active, u.approval_status.as_str()), (0, "pending"));
    }

    #[tokio::test]
    async fn proof_cannot_take_an_identity_linked_elsewhere() {
        let db = pool_with(RegistrationMode::Open).await;
        let owner = password_user(&db, "owner", "dad@gmail.com").await;
        let proof = proof_for(&db, "g-1", "dad@gmail.com").await;
        // 凭证发出后，这个 Google 账号被别的账户绑走。
        let other = password_user(&db, "other", "o@x.com").await;
        link(&db, &other.id, "google", &profile("g-1", "o@x.com"))
            .await
            .unwrap();
        let r = confirm_link(&db, &proof.token, "password123").await;
        assert!(matches!(
            r,
            Err(AppError::CodedConflict(CODE_ACCOUNT_ALREADY_LINKED, _))
        ));
        let ids = user_service::identities(&db, &owner.id).await.unwrap();
        assert!(ids.iter().all(|i| i.provider != "google"));
    }
}

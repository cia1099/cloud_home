-- 密码确认并入（R-093）：第三方登录的已验证邮箱撞上「本地邮箱尚未验证」的账户时，
-- 发一个短时、单次、限次的凭证，把「已验证的第三方身份」与那个账户绑在一起；
-- 凭证 + 该账户的密码才能完成并入。只追加：新表。
-- token_hash：凭证只存 SHA-256 哈希；账户删除时级联删除。
CREATE TABLE oauth_link_proofs (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider   TEXT NOT NULL,
    subject    TEXT NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at    TEXT
);
CREATE INDEX idx_oauth_link_proofs_user ON oauth_link_proofs(user_id);

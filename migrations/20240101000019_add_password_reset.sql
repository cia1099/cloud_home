-- 找回密码（R-092）：一次性重置令牌 + 每账户「此前签发的会话一律作废」时间点。
-- 只追加：新表与新列，不改动已有数据。

-- 重置令牌：只存哈希；自助申请 15 分钟、管理员代发 1 小时，用过即作废；账户删除时级联删除。
CREATE TABLE password_reset_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- 'self'（本人经聊天申请）| 'admin'（管理员代发）
    issued_by  TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at    TEXT
);
CREATE INDEX idx_password_reset_tokens_user ON password_reset_tokens(user_id);

-- JWT 无状态，无法逐个撤销；重置密码后把该时间点（Unix 秒）写到这里，
-- iat 不晚于它的令牌一律视为无效。0 = 从未撤销。服务端会话（R-094）上线后由会话表取代。
ALTER TABLE users ADD COLUMN tokens_valid_after INTEGER NOT NULL DEFAULT 0;

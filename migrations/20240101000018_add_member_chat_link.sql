-- 成员聊天绑定（R-091）：普通账户把自己的聊天会话与账户关联。
-- 只追加，不改动任何已有表。绑定不授予任何管理权限（管理员身份只在 admin_chat_identities）。

-- 每个账户最多一个绑定；同一提供方的同一发送者最多绑定一个账户。
CREATE TABLE member_chat_links (
    user_id   TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    provider  TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    chat_id   TEXT NOT NULL,
    label     TEXT NOT NULL,
    linked_at TEXT NOT NULL,
    UNIQUE (provider, sender_id)
);

-- 一次性绑定码：只存哈希，10 分钟有效，用过即作废；账户删除时级联删除。
CREATE TABLE member_link_codes (
    code_hash  TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    used_at    TEXT
);
CREATE INDEX idx_member_link_codes_user ON member_link_codes(user_id);

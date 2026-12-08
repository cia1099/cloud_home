-- 服务端会话与设备（R-094）：JWT 带会话 id，会话可逐个撤销；新设备提醒 / 审批。
-- 只追加：新表与新列。同时取代 R-092 临时的 users.tokens_valid_after（删列用新迁移，不改旧迁移）。

-- 已知设备：随机设备令牌（长期 HttpOnly Cookie）只存哈希，按账户记录；清除 Cookie 即视为新设备。
CREATE TABLE user_devices (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash   TEXT NOT NULL,
    created_at   TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    PRIMARY KEY (user_id, token_hash)
);

-- 会话。status：'pending'（等聊天里批准）| 'active' | 'ended'。
-- end_reason：signed_out | revoked | denied | declined | cancelled | expired | reset。
-- expires_at：pending 时是批准截止时间，active 时是 JWT 过期时间。
CREATE TABLE sessions (
    id             TEXT PRIMARY KEY,
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status         TEXT NOT NULL,
    end_reason     TEXT,
    device_hash    TEXT NOT NULL,
    device_label   TEXT NOT NULL,
    device_kind    TEXT NOT NULL,
    ip             TEXT NOT NULL,
    auth_method    TEXT NOT NULL,
    new_device     INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT NOT NULL,
    last_seen_at   TEXT NOT NULL,
    expires_at     TEXT NOT NULL,
    ended_at       TEXT,
    -- 用户在聊天里点了「是我」。
    acknowledged_at TEXT,
    -- 待批准登录的轮询凭证（只存哈希）；领取令牌后清空，只能领一次。
    approval_hash  TEXT UNIQUE,
    -- 提醒 / 审批消息所在的聊天与消息 id，用来事后编辑。
    alert_chat     TEXT,
    alert_msg      TEXT,
    alert_sent_at  TEXT,
    resend_count   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_sessions_user ON sessions(user_id, status);

-- 聊天按钮的一次性令牌（不透明随机串，只存哈希）。action：yes | no | approve | decline | reset。
CREATE TABLE session_chat_tokens (
    token_hash TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    action     TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at    TEXT
);
CREATE INDEX idx_session_chat_tokens_session ON session_chat_tokens(session_id);

-- 「新设备需批准」：只有绑定了聊天的账户才能打开（服务端校验）。
ALTER TABLE users ADD COLUMN approve_new_devices INTEGER NOT NULL DEFAULT 0;

-- 会话取代按时间点作废。
ALTER TABLE users DROP COLUMN tokens_valid_after;

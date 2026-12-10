-- 安全跟进（R-103）：新设备批准后的短码、管理员解除聊天绑定的提示、登录方式变更与重新验证。
-- 只追加：新列与新表，不改动已有数据。

-- 新设备批准码：聊天里点「批准」后签发 4 位数字，新设备提交正确的码才算登录完成。
-- 只存哈希；错码次数有上限，用完请求即作废。
ALTER TABLE sessions ADD COLUMN approval_code_hash TEXT;
ALTER TABLE sessions ADD COLUMN code_attempts INTEGER NOT NULL DEFAULT 0;

-- 最近一次「重新验证」（用现有登录方式再确认一次身份）的时间；
-- 没有绑定聊天的账户解除登录方式时，要求本会话在 10 分钟内登录或重新验证过。
ALTER TABLE sessions ADD COLUMN reauth_at TEXT;

-- 管理员解除了该成员的聊天绑定：成员下次登录时界面据此提示；本人重新绑定或点「知道了」后清除。
ALTER TABLE users ADD COLUMN chat_unlinked_by_admin_at TEXT;

-- 登录方式变更记录。kind：
--   'added'  ：某个登录方式刚被绑定，聊天收到带「不是我，移除」的通知；
--   'unlink' ：某个登录方式的解除请求，需要在已绑定的聊天里批准。
-- status：open（'added' 等待回应）| pending（'unlink' 等待批准）| done | declined | expired | removed。
-- session_id：执行绑定 / 发起解除的会话（不建外键：会话会被清理，记录要能留到按钮过期）。
CREATE TABLE method_changes (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,
    provider   TEXT NOT NULL,
    session_id TEXT NOT NULL,
    status     TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    alert_chat TEXT,
    alert_msg  TEXT
);
CREATE INDEX idx_method_changes_user ON method_changes(user_id, status);

-- 聊天按钮的一次性令牌（不透明随机串，只存哈希）。action：remove | approve | decline。
CREATE TABLE method_change_tokens (
    token_hash TEXT PRIMARY KEY,
    change_id  TEXT NOT NULL REFERENCES method_changes(id) ON DELETE CASCADE,
    action     TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at    TEXT
);
CREATE INDEX idx_method_change_tokens_change ON method_change_tokens(change_id);

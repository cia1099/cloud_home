-- 聊天收件人不可达标记（R-119）：提供方明确告知「这位收件人收不到」（被屏蔽 / 账号停用 / 会话不存在）时记下时间，
-- 之后不再向其发送；对方再次给机器人发消息时清除。NULL = 可达。
-- 只追加，不改动任何已有列。绑定本身保持不变（不解绑、不关闭「新设备需批准」）。
ALTER TABLE admin_chat_identities ADD COLUMN unreachable_at TEXT;
ALTER TABLE member_chat_links ADD COLUMN unreachable_at TEXT;

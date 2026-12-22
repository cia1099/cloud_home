-- 成员绑定码的进度（R-068）：LINE 要先加好友再发码，页面要能显示「好友已加」与「聊天已被占用」。
-- friend_at：该码签发后盒子收到了一次加好友事件（尽力而为的提示，无法精确归属时不写）；
-- refused_at：这个码被发出过，但发送者的聊天已绑定到别的账户而被拒（码仍可用）。
-- 只追加，不改动任何已有列。
ALTER TABLE member_link_codes ADD COLUMN friend_at TEXT;
ALTER TABLE member_link_codes ADD COLUMN refused_at TEXT;

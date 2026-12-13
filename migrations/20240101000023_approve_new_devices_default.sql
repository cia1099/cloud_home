-- 「新设备需批准」默认开启（R-106）：绑定聊天时由应用打开；已绑定聊天的现有账户在此一次性打开。
-- 没有聊天的账户保持关闭（没有聊天就无法批准）。
UPDATE users SET approve_new_devices = 1
WHERE id IN (SELECT user_id FROM member_chat_links);

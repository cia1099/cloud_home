-- 多应用聊天（R-068）：所有已配置的聊天应用同时运行，一个账户在每个应用里各有一个绑定，
-- 配对码 / 绑定码属于某个应用，一条消息发到账户的每个聊天，按钮在一处回答后其余副本一并更新。
-- 只追加：新表与新列；旧表 member_chat_links 的数据搬进新表后删除（代码不再读它）。

-- 成员聊天绑定：每个 (账户, 应用) 一个；同一应用里同一个聊天最多绑定一个账户。
CREATE TABLE member_app_links (
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    app            TEXT NOT NULL,
    sender_id      TEXT NOT NULL,
    chat_id        TEXT NOT NULL,
    label          TEXT NOT NULL,
    linked_at      TEXT NOT NULL,
    -- 提供方告知这个聊天收不到消息（R-119）；NULL = 可达。
    unreachable_at TEXT,
    PRIMARY KEY (user_id, app),
    UNIQUE (app, sender_id)
);

-- 已有的绑定带着它的应用原样搬过来（现有的 Telegram 绑定不变）。
INSERT INTO member_app_links (user_id, app, sender_id, chat_id, label, linked_at, unreachable_at)
SELECT user_id, provider, sender_id, chat_id, label, linked_at, unreachable_at FROM member_chat_links;
DROP TABLE member_chat_links;

-- 配对码与绑定码要知道自己是给哪个应用的（在 Telegram 里发的码只会绑定 Telegram）。
-- 它们只有 10 分钟有效，升级时清掉未用的即可，不需要给旧码补应用。
DELETE FROM chat_pairing_codes;
ALTER TABLE chat_pairing_codes ADD COLUMN app TEXT NOT NULL DEFAULT '';
DELETE FROM member_link_codes;
ALTER TABLE member_link_codes ADD COLUMN app TEXT NOT NULL DEFAULT '';

-- 新设备提醒 / 审批消息、登录方式通知发到账户的每个聊天：每个副本记一行，回答后逐个编辑。
-- 取代 sessions / method_changes 上只能放一条的 alert_chat、alert_msg。
CREATE TABLE session_chat_messages (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    app        TEXT NOT NULL,
    chat       TEXT NOT NULL,
    msg        TEXT NOT NULL,
    PRIMARY KEY (session_id, app, chat)
);
INSERT INTO session_chat_messages (session_id, app, chat, msg)
SELECT s.id, l.app, s.alert_chat, s.alert_msg
FROM sessions s JOIN member_app_links l ON l.user_id = s.user_id AND l.chat_id = s.alert_chat
WHERE s.alert_chat IS NOT NULL AND s.alert_msg IS NOT NULL;
ALTER TABLE sessions DROP COLUMN alert_chat;
ALTER TABLE sessions DROP COLUMN alert_msg;

CREATE TABLE method_change_messages (
    change_id TEXT NOT NULL REFERENCES method_changes(id) ON DELETE CASCADE,
    app       TEXT NOT NULL,
    chat      TEXT NOT NULL,
    msg       TEXT NOT NULL,
    PRIMARY KEY (change_id, app, chat)
);
INSERT INTO method_change_messages (change_id, app, chat, msg)
SELECT c.id, l.app, c.alert_chat, c.alert_msg
FROM method_changes c JOIN member_app_links l ON l.user_id = c.user_id AND l.chat_id = c.alert_chat
WHERE c.alert_chat IS NOT NULL AND c.alert_msg IS NOT NULL;
ALTER TABLE method_changes DROP COLUMN alert_chat;
ALTER TABLE method_changes DROP COLUMN alert_msg;

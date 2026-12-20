-- 通用的「盒子级」设置（键值）。目前只存注册模式 `registration_mode`（open|approval|closed）：
-- 没有这一行时由代码按「是否已有账户」推出（见 registration_service）。
CREATE TABLE app_settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

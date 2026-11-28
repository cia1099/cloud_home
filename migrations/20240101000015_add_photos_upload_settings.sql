-- Photos 上传设置（R-078）：每个账户一个开关，新上传是否按 YYYY/MM 子资料夹归档。
-- 默认关闭；只影响之后的上传，已有文件不移动。
ALTER TABLE users ADD COLUMN photos_organize_by_month INTEGER NOT NULL DEFAULT 0;

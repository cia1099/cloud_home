-- R-123：取消「允许下载」开关，有效的分享一律可下载。
-- 原先禁止下载的分享在删列之前先停止（不能因为升级就变得可下载）。
UPDATE shares SET is_active = 0 WHERE can_download = 0;
ALTER TABLE shares DROP COLUMN can_download;

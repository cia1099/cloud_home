-- R-121：上传时一并给出的拍摄时间与地点（Google Takeout 的 JSON 里含主人改过的值）。
-- 它们优先于 EXIF；单独存一份，任何重扫 / 回填（含以后清掉扫描标记的迁移）都据此重新得出同样的结果。
--   given_taken_at       : UTC，固定格式 YYYY-MM-DDTHH:MM:SSZ（同 photo_at）
--   given_lat / given_lon: 十进制度（WGS-84），两个要么都有、要么都没有
ALTER TABLE files ADD COLUMN given_taken_at TEXT;
ALTER TABLE files ADD COLUMN given_lat REAL;
ALTER TABLE files ADD COLUMN given_lon REAL;

-- 照片流：记录排序时间 photo_at 的来源，供「信息」面板显示。
--   photo_source : 'exif'（EXIF DateTimeOriginal）| 'mtime'（文件修改时间）| 'upload'（上传时间）；
--                  NULL 表示尚未按新规则扫描（旧行由启动回填重新读取：同时补上 EXIF 方向后的宽高）
ALTER TABLE files ADD COLUMN photo_source TEXT;

-- 照片流（GET /photos）：图片的尺寸与排序时间在上传（或启动回填）时读取一次并存下，
-- 请求时不再打开图片文件。
--   width / height : 像素尺寸，未能解码（如 HEIC）时为 NULL
--   photo_at       : 排序时间（UTC，固定格式 YYYY-MM-DDTHH:MM:SSZ，可按字符串比较）：
--                    EXIF DateTimeOriginal，其次文件修改时间，最后上传时间；
--                    NULL 表示尚未扫描（非图片永远为 NULL）
ALTER TABLE files ADD COLUMN width INTEGER;
ALTER TABLE files ADD COLUMN height INTEGER;
ALTER TABLE files ADD COLUMN photo_at TEXT;

CREATE INDEX idx_files_photos
    ON files(owner_id, photo_at DESC, id DESC)
    WHERE is_deleted = 0 AND photo_at IS NOT NULL;

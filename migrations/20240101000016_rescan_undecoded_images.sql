-- HEIC/AVIF 解码上线：此前读不出尺寸的图片（width 为 NULL，主要是 iPhone 的 HEIC）
-- 清掉扫描标记，由启动回填重新读取尺寸与 EXIF 拍摄时间。只改数据，不改表结构。
UPDATE files
SET photo_source = NULL
WHERE file_type = 'file'
  AND width IS NULL
  AND photo_source IS NOT NULL
  AND mime_type LIKE 'image/%';

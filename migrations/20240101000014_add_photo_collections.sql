-- 照片合集与分类（R-078）。全部追加式：新列与新表，不改旧结构。
--
-- 1. 资料夹开关：hide_from_photos = 1 的资料夹（含其所有子资料夹）里的图片
--    不出现在任何照片视图里，但仍在文件视图中。只对资料夹有意义，文件恒为 0。
ALTER TABLE files ADD COLUMN hide_from_photos INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_files_hidden_folders ON files(owner_id) WHERE hide_from_photos = 1;

-- 2. 扩展元数据：上传后在后台惰性读取（有界 CPU），extra_scanned = 0 表示还没读。
--    camera_make / camera_model : EXIF 机型
--    gps_lat / gps_lon          : EXIF GPS（十进制度，南纬西经为负）
--    place                      : 由离线城市数据集推出的 "城市, 国家代码"，只在本机计算
--    is_animated                : 动图（多帧 GIF、动画 WebP）
--    content_hash               : 文件内容的 SHA-256（十六进制），用于找出完全相同的重复照片
ALTER TABLE files ADD COLUMN camera_make TEXT;
ALTER TABLE files ADD COLUMN camera_model TEXT;
ALTER TABLE files ADD COLUMN gps_lat REAL;
ALTER TABLE files ADD COLUMN gps_lon REAL;
ALTER TABLE files ADD COLUMN place TEXT;
ALTER TABLE files ADD COLUMN is_animated INTEGER NOT NULL DEFAULT 0;
ALTER TABLE files ADD COLUMN content_hash TEXT;
ALTER TABLE files ADD COLUMN extra_scanned INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_files_extra_pending ON files(id) WHERE extra_scanned = 0 AND file_type = 'file';
CREATE INDEX idx_files_content_hash ON files(owner_id, content_hash) WHERE content_hash IS NOT NULL;

-- 3. 收藏与隐藏：只记录关系，文件本身不动。文件被永久删除时级联清掉；
--    进回收站只是 is_deleted = 1，行保留，还原后自然回来。
CREATE TABLE photo_favorites (
    owner_id   TEXT NOT NULL,
    file_id    TEXT NOT NULL,
    created_at TEXT NOT NULL,

    PRIMARY KEY (owner_id, file_id),
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (file_id)  REFERENCES files(id) ON DELETE CASCADE
);

CREATE TABLE photo_hidden (
    owner_id   TEXT NOT NULL,
    file_id    TEXT NOT NULL,
    created_at TEXT NOT NULL,

    PRIMARY KEY (owner_id, file_id),
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (file_id)  REFERENCES files(id) ON DELETE CASCADE
);

-- 4. 相册：虚拟的，添加不移动也不复制文件，删除相册不删照片。
--    kind = 'album'（手动相册，成员在 album_items）| 'smart'（智能相册，filter_json 是保存的筛选条件）。
--    cover_file_id 为 NULL 表示用第一张可见照片；封面照片被永久删除时回到 NULL。
CREATE TABLE albums (
    id            TEXT PRIMARY KEY,
    owner_id      TEXT NOT NULL,
    name          TEXT NOT NULL,
    kind          TEXT NOT NULL,
    filter_json   TEXT,
    cover_file_id TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,

    FOREIGN KEY (owner_id)      REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (cover_file_id) REFERENCES files(id) ON DELETE SET NULL
);
CREATE INDEX idx_albums_owner ON albums(owner_id, created_at);

CREATE TABLE album_items (
    album_id TEXT NOT NULL,
    file_id  TEXT NOT NULL,
    -- 相册内的顺序（升序）；新加入的排在最后。
    position INTEGER NOT NULL,
    added_at TEXT NOT NULL,

    PRIMARY KEY (album_id, file_id),
    FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE,
    FOREIGN KEY (file_id)  REFERENCES files(id)  ON DELETE CASCADE
);
CREATE INDEX idx_album_items_order ON album_items(album_id, position, file_id);
CREATE INDEX idx_album_items_file ON album_items(file_id);

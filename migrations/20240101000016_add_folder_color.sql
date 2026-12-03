-- 资料夹颜色：NULL 表示默认（无颜色）；允许值由服务端校验（见 file_service::FOLDER_COLORS）。
ALTER TABLE files ADD COLUMN color TEXT;

-- B-016：旧版本还原资料夹时，会把里面早先单独删除的项目一起还原，却留下它的回收站记录；
-- 之后清空回收站或到期清理会按这条记录抹掉活着的文件。删掉指向活着项目的记录。
DELETE FROM trash WHERE file_id IN (SELECT id FROM files WHERE is_deleted = 0);

-- 活着的项目若挂在回收站里的资料夹下（界面上到不了，资料夹永久删除时也无从归属），移到根目录。
UPDATE files SET parent_id = NULL
WHERE is_deleted = 0 AND parent_id IN (SELECT id FROM files WHERE is_deleted = 1);

-- 中继只暂存「还没被盒子确认」的事件；游标即自增主键，event_id 唯一用于丢弃 LINE 的重投。
CREATE TABLE events (
  cursor      INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id    TEXT    NOT NULL UNIQUE,
  received_at INTEGER NOT NULL,
  payload     TEXT    NOT NULL
);
CREATE INDEX events_received_at ON events (received_at);

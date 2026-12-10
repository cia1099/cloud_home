-- 地图服务商选择（R-104 e）：每个账户自己的选择，跟着人走、不分设备。
-- NULL = 没选过（unset）；否则为 'google' 或 'amap'（由应用校验）。
ALTER TABLE users ADD COLUMN maps_provider TEXT;

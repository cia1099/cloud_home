/* Photos by place and map (R-099): strings in English, 简体中文, 繁體中文.
   Format: key: [en, zh-Hans, zh-Hant]. Same keys as design/glossary.md table J. Plural keys end in _one / _other (Chinese has one form).
   Traditional is written as Taiwan wording (地圖, 地點, 供應商, 金鑰, 瀏覽器, 網路), not converted from Simplified. */
(function () {
  var D = {
    'view': ['View', '视图', '檢視'],
    'by_date': ['By Date', '按日期', '依日期'],
    'by_place': ['By Place', '按地点', '依地點'],
    'map': ['Map', '地图', '地圖'],
    'zoom': ['Zoom', '缩放', '縮放'],
    'days': ['Days', '日', '日'],
    'months': ['Months', '月', '月'],
    'years': ['Years', '年', '年'],
    'photos': ['Photos', '照片', '照片'],
    'photos_one': ['{n} photo', '{n} 张照片', '{n} 張照片'],
    'photos_other': ['{n} photos', '{n} 张照片', '{n} 張照片'],
    'no_location': ['No Location', '无位置信息', '沒有位置資訊'],
    'no_location_hint': ['These photos have no GPS data.', '这些照片没有 GPS 数据。', '這些照片沒有 GPS 資料。'],
    'elsewhere': ['Elsewhere in {country}', '{country}的其他地点', '{country}的其他地點'],
    'close': ['Close', '关闭', '關閉'],
    'back': ['Back', '返回', '返回'],
    'info': ['Info', '信息', '資訊'],
    'share': ['Share', '分享', '分享'],
    'download': ['Download', '下载', '下載'],
    'trash': ['Move to Trash', '移到回收站', '移至垃圾桶'],
    'select': ['Select', '选择', '選取'],

    'map.intro_title': ['See where your photos were taken', '查看照片的拍摄地点', '查看照片的拍攝地點'],
    'map.privacy': [
      'Your browser loads the map from {provider}, which can see the area you look at and any spot you click for its name or directions; Cloud Home never sends the locations of your photos to anyone.',
      '地图由你的浏览器从 {provider} 载入，{provider} 能看到你查看的区域，以及你点按以获取名称或路线的位置；Cloud Home 绝不会把照片的位置发送给任何人。',
      '地圖由你的瀏覽器從 {provider} 載入，{provider} 能看到你查看的區域，以及你點按以取得名稱或路線的位置；Cloud Home 絕不會把照片的位置傳送給任何人。'],
    'map.turn_on': ['Turn On Map', '开启地图', '開啟地圖'],
    'map.not_now': ['Not Now', '暂不', '暫時不要'],
    'map.intro_alt': ['By Place keeps working without the map.', '没有地图时，“按地点”仍可使用。', '沒有地圖時，「依地點」仍可使用。'],
    'map.zoom_in': ['Zoom In', '放大', '放大'],
    'map.zoom_out': ['Zoom Out', '缩小', '縮小'],
    'map.fit': ['Show All Photos', '显示全部照片', '顯示全部照片'],
    'map.show_n_one': ['Show {n} Photo', '显示 {n} 张照片', '顯示 {n} 張照片'],
    'map.show_n_other': ['Show {n} Photos', '显示 {n} 张照片', '顯示 {n} 張照片'],
    'map.pin_one': ['{place}, {n} photo', '{place}，{n} 张照片', '{place}，{n} 張照片'],
    'map.pin_other': ['{place}, {n} photos', '{place}，{n} 张照片', '{place}，{n} 張照片'],
    'map.in_view_one': ['{n} place in view', '当前显示 {n} 处', '目前顯示 {n} 處'],
    'map.in_view_other': ['{n} places in view', '当前显示 {n} 处', '目前顯示 {n} 處'],
    'map.region': ['Map of your photos', '照片地图', '照片地圖'],
    'map.loading': ['Loading map…', '正在载入地图…', '載入地圖中…'],
    'map.err_title': ['The map can’t be shown', '无法显示地图', '無法顯示地圖'],
    'map.err_text': [
      'Your photos are fine. Check your connection, or ask an administrator to check the map key. You can still browse by place.',
      '你的照片不受影响。请检查网络连接，或请管理员检查地图密钥。你仍可按地点浏览。',
      '你的照片不受影響。請檢查網路連線，或請管理員檢查地圖金鑰。你仍可依地點瀏覽。'],
    'map.err_place': ['Browse by Place', '按地点浏览', '依地點瀏覽'],
    'map.retry': ['Try Again', '重试', '重試'],
    'map.offline': [
      'You’re offline. The map background can’t load, but your photos are still here.',
      '你已离线。无法载入地图底图，但照片仍然可用。',
      '你已離線。無法載入地圖底圖，但照片仍然可用。'],
    'map.empty_title': ['No photo has a location yet', '还没有带位置的照片', '還沒有帶位置資訊的照片'],
    'map.empty_text': ['Photos taken with location turned on appear here.', '开启定位拍摄的照片会显示在这里。', '開啟定位拍攝的照片會顯示在這裡。'],
    'map.noloc_chip_one': ['{n} photo has no location', '{n} 张照片没有位置信息', '{n} 張照片沒有位置資訊'],
    'map.noloc_chip_other': ['{n} photos have no location', '{n} 张照片没有位置信息', '{n} 張照片沒有位置資訊'],
    'map.attrib': ['Map data by {provider}', '地图数据由 {provider} 提供', '地圖資料由 {provider} 提供'],

    'lb.place': ['Place', '地点', '地點'],
    'lb.coords': ['Coordinates', '坐标', '座標'],
    'lb.open_map': ['Open in Map', '在地图中打开', '在地圖中開啟'],
    'lb.show_on_map': ['Show on Map', '在地图上显示', '在地圖上顯示'],
    'lb.map_aria': ['Map of where this photo was taken', '此照片拍摄位置的地图', '此照片拍攝位置的地圖'],
    'lb.camera': ['Camera', '相机', '相機'],
    'lb.size': ['Size', '大小', '大小'],

    'set.title': ['Settings', '设置', '設定'],
    'set.photos': ['Photos', '照片', '照片'],
    'set.map_toggle': ['Show photos on a map', '在地图上显示照片', '在地圖上顯示照片'],
    'set.provider': ['Map provider', '地图提供方', '地圖供應商'],
    'set.provider_fixed': ['This Cloud Home uses {provider}.', '此 Cloud Home 使用 {provider}。', '此 Cloud Home 使用 {provider}。'],
    'set.google': ['Google Maps', 'Google 地图', 'Google 地圖'],
    'set.amap': ['AMap', '高德地图', '高德地圖'],
    'set.group_note': ['By Place works without maps.', '“按地点”无需地图。', '「依地點」不需要地圖。'],
    'set.none_title': ['No map provider is set up', '尚未设置地图提供方', '尚未設定地圖供應商'],
    'set.none_member': ['Ask an administrator to add one. Your photos can still be grouped by place.', '请管理员添加一个。照片仍可按地点分组。', '請管理員新增一個。照片仍可依地點分組。'],
    'set.none_admin': ['Add a map key on your Cloud Home. The setup guide lists the steps. Your photos can still be grouped by place.', '在你的 Cloud Home 上添加地图密钥，设置指南列出了步骤。照片仍可按地点分组。', '在你的 Cloud Home 上新增地圖金鑰，設定指南列出了步驟。照片仍可依地點分組。'],
    'set.guide': ['Open Setup Guide', '打开设置指南', '開啟設定指南'],
    'card.label': ['Place details', '地点详情', '地點詳細資料'],
    'card.here_one': ['{n} photo here', '此处有 {n} 张照片', '此處有 {n} 張照片'],
    'card.here_other': ['{n} photos here', '此处有 {n} 张照片', '此處有 {n} 張照片'],
    'card.nearby_one': ['{n} photo nearby', '附近有 {n} 张照片', '附近有 {n} 張照片'],
    'card.nearby_other': ['{n} photos nearby', '附近有 {n} 张照片', '附近有 {n} 張照片'],
    'card.see_all': ['See All', '查看全部', '查看全部'],
    'card.directions': ['Directions', '路线', '路線'],
    'card.dir_provider': ['Opens {provider} with your location as the start.', '在 {provider} 中打开，以你的当前位置为起点。', '在 {provider} 中開啟，以你的目前位置為起點。'],
    'card.dir_geo': ['Opens your maps app.', '打开你的地图 App。', '開啟你的地圖 App。'],
    'card.empty_title': ['No photos here', '这里没有照片', '這裡沒有照片'],
    'card.empty_text': ['None of your photos were taken near this spot.', '附近没有你拍摄的照片。', '附近沒有你拍攝的照片。'],
    'card.looking_up': ['Looking up the address…', '正在查找地址…', '正在查詢地址…'],
    'card.lookup_failed': ['The address couldn’t be found.', '无法获取地址。', '無法取得地址。'],
    'card.lookup_offline': ['The address needs a connection.', '查看地址需要网络连接。', '查看地址需要網路連線。'],
    'card.near': ['Near {place}', '{place}附近', '{place}附近'],
    'card.spot': ['Selected Spot', '所选位置', '所選位置'],
    'card.spot_aria': ['Selected spot on the map', '地图上所选的位置', '地圖上所選的位置'],
    'card.photo_of': ['Photo {i} of {n}', '第 {i} 张，共 {n} 张', '第 {i} 張，共 {n} 張'],
    'card.crosshair': ['Press Enter to see details for the centre of the map.', '按 Enter 键查看地图中心的详情。', '按下 Return 鍵查看地圖中央的詳細資料。'],
    'card.opened': ['Place details for {place}', '{place}的地点详情', '{place}的地點詳細資料'],
    /* mockup only (the link readout), not in the glossary */
    'card.dir_url': ['Would open', '将打开', '將開啟'],
    'nav.albums': ['Albums', '相簿', '相簿'],
    'nav.explore': ['Explore', '探索', '探索'],
    'nav.library': ['Library', '资料库', '資料庫'],
    'nav.settings': ['Settings', '设置', '設定']
  };
  var IDX = { 'en': 0, 'zh-Hans': 1, 'zh-Hant': 2 };
  function fill(s, v) { return s.replace(/\{(\w+)\}/g, function (m, k) { return v && v[k] != null ? v[k] : m; }); }
  window.MI = {
    D: D,
    t: function (lang, k, v) { var e = D[k]; if (!e) return '⟦' + k + '⟧'; return fill(e[IDX[lang]], v); },
    plural: function (lang, k, n, v) {
      var loc = lang === 'en' ? 'en' : lang === 'zh-Hans' ? 'zh-Hans-CN' : 'zh-Hant-TW';
      var form = new Intl.PluralRules(loc).select(n) === 'one' ? '_one' : '_other';
      var vars = Object.assign({ n: n.toLocaleString(loc) }, v || {});
      return fill(D[k + form][IDX[lang]], vars);
    }
  };
})();

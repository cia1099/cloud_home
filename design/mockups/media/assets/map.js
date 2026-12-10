/* Photos by place and map (R-099): throw-away mockup renderer. Port the numbers in design/photos-map-spec.md, the tokens in map.css and the strings in map-i18n.js. */
(function () {
  var q = new URLSearchParams(location.search);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var LI = { 'en': 0, 'zh-Hans': 1, 'zh-Hant': 2 };
  var S = {
    lang: /^(en|zh-Hans|zh-Hant)$/.test(q.get('lang')) ? q.get('lang') : (localStorage.getItem('lang') || 'en'),
    theme: q.get('theme') || 'auto', dev: q.get('dev') || 'desktop', state: q.get('state') || 'map', rm: q.get('rm') === '1',
    view: 'date', providers: 2, mapOn: true, admin: false, path: [], leaf: null, lb: false, info: true, net: 'on', map: 'ok', noGps: false, page: 'photos', prov: 'google', pick: null, spot: null, lookup: 'ok', lbcard: false, sel: [], manual: false, snap: 'half', area0: false, anchor: null, trashed: [], gw: 420
  };
  if (!/^(en|zh-Hans|zh-Hant)$/.test(S.lang)) S.lang = 'en';
  var t = function (k, v) { return MI.t(S.lang, k, v); };
  var p = function (k, n, v) { return MI.plural(S.lang, k, n, v); };
  var loc = S.lang === 'en' ? 'en' : S.lang === 'zh-Hans' ? 'zh-Hans-CN' : 'zh-Hant-TW';
  var nm = function (o) { return o.n[LI[S.lang]]; };

  /* ---- icons (original 24 px line glyphs, 1.75 stroke) ---- */
  var P = {
    photo: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17.5l5-4.8 3.5 3.3 3-2.8 4.5 4.3"/>',
    albums: '<rect x="3" y="8.5" width="18" height="11.5" rx="3"/><path d="M6.5 5.5h11"/>',
    explore: '<circle cx="12" cy="12" r="9"/><path d="M15.7 8.3l-2.1 5.3-5.3 2.1 2.1-5.3z"/>',
    library: '<rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M9 4v5.5"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    map: '<path d="M9 5L3.5 7v12L9 17l6 2 5.5-2V5L15 7z"/><path d="M9 5v12M15 7v12"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    pinoff: '<path d="M3 3l18 18M9.2 4.3A6.5 6.5 0 0 1 18.5 10c0 2.2-1.2 4.4-2.7 6.2M12 21s-6.5-5.6-6.5-11c0-1 .2-1.900.6-2.700"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
    fit: '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.500 4H9M15 4h3.500A1.500 1.500 0 0 1 20 5.500V9M20 15v3.500a1.500 1.500 0 0 1-1.500 1.500H15M9 20H5.500A1.500 1.500 0 0 1 4 18.500V15"/><circle cx="12" cy="12" r="2.2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.2"/>',
    share: '<path d="M12 15V4.5M8 8.2l4-3.7 4 3.7M5 12v6.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V12"/>',
    download: '<path d="M12 4v11M8 11.500l4 4 4-4M5 19.500h14"/>',
    trash: '<path d="M4.500 7h15M9 7V4.500h6V7M6.500 7l.8 12.500h9.400L17.500 7"/>',
    wifi: '<path d="M3 3l18 18M2.500 9a14 14 0 0 1 4.500-2.700M21.500 9a14 14 0 0 0-8-3.900M6 12.500a9 9 0 0 1 3-1.900M18 12.500a9 9 0 0 0-3.500-2M9.500 16a4.500 4.500 0 0 1 5 0M12 19.500v.1"/>',
    warn: '<path d="M12 4l9 15.500H3z"/><path d="M12 10v4.500M12 17.200v.1"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', addalbum: '<rect x="3" y="8.5" width="18" height="11.5" rx="3"/><path d="M6.5 5.5h11M12 11.5v6M9 14.5h6"/>', more: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
    chev: '<path d="M9 5l7 7-7 7"/>', route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H14a3.5 3.5 0 0 0 0-7h-4a3.5 3.5 0 0 1 0-7h5.800"/>', cal: '<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v3M15.500 3.500v3"/>', ext: '<path d="M9 5.500H6.500A2 2 0 0 0 4.500 7.500v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V15M13 4.500h6.500V11M19.500 4.500L11 13"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'
  };
  var ic = function (n, s) { s = s || 20; return '<svg class="ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + P[n] + '</svg>'; };

  /* ---- original artwork: photo = deterministic landscape ---- */
  var artCache = {};
  function art(seed) {
    if (artCache[seed]) return artCache[seed];
    var h = (seed * 47) % 360, x = 30 + (seed * 29) % 100;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(' + h + ',70%,70%)"/><stop offset="1" stop-color="hsl(' + (h + 30) + ',80%,88%)"/></linearGradient></defs><rect width="160" height="120" fill="url(#g)"/><circle cx="' + x + '" cy="34" r="12" fill="hsl(' + (h + 60) + ',95%,93%)"/><path d="M0 120V84Q40 ' + (58 + (seed % 4) * 6) + ' 80 84T160 78V120z" fill="hsl(' + (h + 200) + ',35%,40%)"/><path d="M0 120V102Q50 84 100 102T160 96V120z" fill="hsl(' + (h + 210) + ',40%,27%)"/></svg>';
    return artCache[seed] = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '")';
  }
  var ASP = [1.5, 1, 1.33, .75, 1.78, 1.5, 1.2, 1.5, .8, 1.33, 1.6, 1];
  function tiles(n, seed, h, pre) {
    var o = '';
    for (var i = 0; i < n; i++) { var a = ASP[(seed + i) % ASP.length]; o += '<button class="ph" data-open="1" aria-label="' + esc(t('photos')) + ' ' + (i + 1) + '" style="--rh:' + h + 'px;flex-basis:' + Math.round(a * h) + 'px;flex-grow:' + Math.round(a * 100) + ';background-image:' + art(seed + i * 3) + '"><span class="tick"></span></button>'; }
    return '<div class="rows">' + o + '</div>';
  }

  /* ---- data: places (server gives country/city from its offline data, names in the UI language) ---- */
  var C = {
    pt: { n: ['Portugal', '葡萄牙', '葡萄牙'], cities: [{ n: ['Lisbon', '里斯本', '里斯本'], c: 120, s: 3 }, { n: ['Porto', '波尔图', '波爾圖'], c: 38, s: 9 }, { n: null, c: 6, s: 14 }] },
    jp: { n: ['Japan', '日本', '日本'], cities: [{ n: ['Tokyo', '东京', '東京'], c: 96, s: 5 }, { n: ['Kyoto', '京都', '京都'], c: 54, s: 11 }] },
    tw: { n: ['Taiwan', '台湾', '臺灣'], cities: [{ n: ['Taipei', '台北', '臺北'], c: 64, s: 7 }] },
    is: { n: ['Iceland', '冰岛', '冰島'], cities: [{ n: ['Reykjavik', '雷克雅未克', '雷克雅維克'], c: 22, s: 2 }] }
  };
  var NOLOC = 18, TOTAL_GPS = 186 + 214;
  /* map tree: nodes with children zoom in, leaves open the photo panel */
  var TREE = { id: 'world', seed: 1, kids: [
    { id: 'eu', n: ['Europe', '欧洲', '歐洲'], c: 186, x: 47, y: 34, seed: 2, kids: [
      { id: 'lis', n: ['Lisbon', '里斯本', '里斯本'], c: 120, x: 30, y: 62, seed: 3, kids: [
        { id: 'alf', n: ['Alfama', '阿尔法玛', '阿爾法瑪'], c: 44, x: 58, y: 56, seed: 21 },
        { id: 'bel', n: ['Belém', '贝伦', '貝倫'], c: 31, x: 27, y: 66, seed: 22 },
        { id: 'chi', n: ['Chiado', '希亚多', '希亞多'], c: 29, x: 44, y: 38, seed: 23 },
        { id: 'pdn', n: ['Parque das Nações', 'Parque das Nações', 'Parque das Nações'], c: 16, x: 78, y: 28, seed: 24 }] },
      { id: 'por', n: ['Porto', '波尔图', '波爾圖'], c: 38, x: 27, y: 38, seed: 9 },
      { id: 'ptx', n: ['Elsewhere in Portugal', '葡萄牙的其他地点', '葡萄牙的其他地點'], c: 6, x: 44, y: 78, seed: 14 },
      { id: 'rey', n: ['Reykjavik', '雷克雅未克', '雷克雅維克'], c: 22, x: 22, y: 10, seed: 2 }] },
    { id: 'as', n: ['Asia', '亚洲', '亞洲'], c: 214, x: 80, y: 42, seed: 4, kids: [
      { id: 'jp', n: ['Japan', '日本', '日本'], c: 150, x: 66, y: 28, seed: 5, kids: [
        { id: 'tok', n: ['Tokyo', '东京', '東京'], c: 96, x: 62, y: 56, seed: 5 },
        { id: 'kyo', n: ['Kyoto', '京都', '京都'], c: 54, x: 32, y: 66, seed: 11 }] },
      { id: 'tpe', n: ['Taipei', '台北', '臺北'], c: 64, x: 40, y: 74, seed: 7 }] }
  ] };
  function find(path) { var n = TREE; path.forEach(function (id) { n = n.kids.filter(function (k) { return k.id === id; })[0]; }); return n; }
  function findAny(id, n) { n = n || TREE; if (n.id === id) return n; for (var i = 0; n.kids && i < n.kids.length; i++) { var r = findAny(id, n.kids[i]); if (r) return r; } return null; }

  /* ---- abstract map art (stand-in for provider tiles) ---- */
  function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  function blob(r, cx, cy, rx, ry, k) {
    var pts = [], n = 9; for (var i = 0; i < n; i++) { var a = i / n * 6.283, m = 1 + (r() - .5) * k; pts.push([cx + Math.cos(a) * rx * m, cy + Math.sin(a) * ry * m]); }
    var d = ''; for (i = 0; i < n; i++) { var a1 = pts[i], b = pts[(i + 1) % n], mx = (a1[0] + b[0]) / 2, my = (a1[1] + b[1]) / 2; d += (i ? 'Q' : 'M' + mx + ' ' + my + 'Q') + a1[0].toFixed(1) + ' ' + a1[1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' '; }
    return d.replace(/^M[\d. ]+Q[\d. ]+Q/, function (m) { return m.replace(/Q[\d. ]+$/, ''); }) + 'Z';
  }
  function mapSVG(seed, world) {
    var r = rng(seed * 977 + 13), o = '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">';
    if (world) {
      o += '<rect width="100" height="100" class="m-water"/>';
      [[30, 38, 22, 20], [56, 30, 16, 14], [78, 44, 20, 22], [40, 72, 14, 12], [86, 78, 9, 8]].forEach(function (b) { o += '<path class="m-land" d="' + blob(r, b[0], b[1], b[2], b[3], .5) + '"/>'; });
    } else {
      o += '<rect width="100" height="100" class="m-land"/>';
      o += '<path class="m-water" d="' + blob(r, 8 + r() * 10, 90 - r() * 8, 38, 24, .35) + '"/>';
      for (var i = 0; i < 3; i++) o += '<path class="m-park" d="' + blob(r, 20 + r() * 60, 15 + r() * 60, 8 + r() * 6, 6 + r() * 5, .4) + '"/>';
      for (i = 0; i < 11; i++) { var x1 = r() * 100, y1 = r() * 100, x2 = r() * 100, y2 = r() * 100, c = 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'Q' + (r() * 100).toFixed(1) + ' ' + (r() * 100).toFixed(1) + ' ' + x2.toFixed(1) + ' ' + y2.toFixed(1); o += '<path class="m-case" vector-effect="non-scaling-stroke" stroke-width="' + (i % 4 ? 5 : 8) + '" d="' + c + '"/><path class="m-road" vector-effect="non-scaling-stroke" stroke-width="' + (i % 4 ? 3 : 6) + '" d="' + c + '"/>'; }
    }
    return o + '</svg>';
  }

  /* ---- view fragments ---- */
  function seg(label, items, cur, attr) {
    return '<div class="seg" role="radiogroup" aria-label="' + esc(label) + '">' + items.map(function (i) { return '<button role="radio" aria-checked="' + (i[0] === cur) + '" data-' + attr + '="' + i[0] + '">' + (i[2] ? ic(i[2], 16) : '') + esc(i[1]) + '</button>'; }).join('') + '</div>';
  }
  function viewSeg() {
    var it = [['date', t('by_date')], ['place', t('by_place')]];
    if (S.providers > 0) it.push(['map', t('map'), null]);
    return seg(t('view'), it, S.view, 'view');
  }
  function sections(kind) {
    var h = S.dev === 'phone' ? 118 : 150, o = '';
    if (kind === 'date') {
      var d = new Date(2026, 10, 28);
      [[8, 3], [11, 8], [6, 15]].forEach(function (g, i) {
        var dt = new Date(d.getTime() - i * 86400000 * 3);
        o += '<div class="sech"><h3>' + esc(new Intl.DateTimeFormat(loc, { weekday: 'short', month: 'long', day: 'numeric' }).format(dt)) + '</h3><span class="small num">' + p('photos', g[0] * 3) + '</span></div>' + tiles(g[0], g[1], h);
      });
      return o;
    }
    var keys = Object.keys(C).sort(function (a, b) { var f = function (k) { return C[k].cities.reduce(function (s, c) { return s + c.c; }, 0); }; return f(b) - f(a); });
    keys.forEach(function (k) {
      var ct = C[k], tot = ct.cities.reduce(function (s, c) { return s + c.c; }, 0);
      o += '<div class="country"><h2>' + esc(ct.n[LI[S.lang]]) + '</h2><span class="small num">' + p('photos', tot) + '</span></div>';
      ct.cities.slice().sort(function (a, b) { return b.c - a.c; }).forEach(function (c) {
        var title = c.n ? c.n[LI[S.lang]] : t('elsewhere', { country: ct.n[LI[S.lang]] });
        o += '<div class="sech"><h3>' + esc(title) + '</h3><span class="small num">' + p('photos', c.c) + '</span></div>' + tiles(Math.min(c.c, 9), c.s, h);
      });
    });
    o += '<div class="nl"><div class="country"><h2>&nbsp;</h2></div><div class="sech"><h3>' + esc(t('no_location')) + '</h3><span class="small num">' + p('photos', NOLOC) + '</span></div><p class="nlhint">' + esc(t('no_location_hint')) + '</p>' + tiles(7, 17, h) + '</div>';
    return o;
  }
  var provName = function () { return t(S.prov === 'google' ? 'set.google' : 'set.amap'); };

  /* ---- place card data (mockup only): offline place (server data, UI language) and what the provider's address lookup would return ---- */
  var CITY = { alf: 'lis', bel: 'lis', chi: 'lis', pdn: 'lis', lis: 'lis', por: 'por', ptx: 'pt', tok: 'tok', kyo: 'kyo', tpe: 'tpe', rey: 'rey' };
  var CTRY = { lis: 'pt', por: 'pt', pt: 'pt', tok: 'jp', kyo: 'jp', tpe: 'tw', rey: 'is' };
  var CN = { pt: ['Portugal', '葡萄牙', '葡萄牙'], jp: ['Japan', '日本', '日本'], tw: ['Taiwan', '台湾', '臺灣'], is: ['Iceland', '冰岛', '冰島'] };
  var ADDR = { alf: ['Rua de São Tomé 12, 1100-001 Lisbon, Portugal', '葡萄牙里斯本 Rua de São Tomé 12 号，1100-001', '葡萄牙里斯本 Rua de São Tomé 12 號，1100-001'] };
  var SPOT_ADDR = ['Rua dos Remédios 31, Lisbon, Portugal', '葡萄牙里斯本 Rua dos Remédios 31 号', '葡萄牙里斯本 Rua dos Remédios 31 號'];
  var SPOT_NAME = ['Rua dos Remédios', 'Rua dos Remédios', 'Rua dos Remédios'];
  function cityCountry(id) { var c = CITY[id] && findAny(CITY[id]) || null, k = CTRY[CITY[id]] || CTRY[id]; var cn = k && CN[k] ? CN[k][LI[S.lang]] : ''; return { city: c ? nm(c) : '', country: cn }; }
  function coordsOf(x, y, id) { var lat = 38.7139 + (50 - y) * 0.0006, lng = -9.1394 + (x - 58) * 0.0008; if (id && id !== 'spot') { var n = findAny(id); lat = 38.7139 + (50 - n.y) * 0.0006; lng = -9.1394 + (n.x - 58) * 0.0008; } return { lat: lat, lng: lng }; }
  function fmtCoord(c) { var f = function (v, p, m) { return Math.abs(v).toLocaleString(loc, { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + '° ' + (v >= 0 ? p : m); }; return f(c.lat, 'N', 'S') + ', ' + f(c.lng, 'E', 'W'); }
  function dates(seed, n) { var end = new Date(2026, 9, 12 - (seed % 5)), span = n < 2 ? 0 : Math.min(40, n) * 3; var st = new Date(end.getTime() - span * 86400000); var F = new Intl.DateTimeFormat(loc, { dateStyle: 'medium' }); return span ? F.formatRange(st, end) : F.format(end); }
  /* what the Directions link would be (the real one is built by the provider adapter from WGS-84 through toProviderCoords) */
  function dirUrl(c, name) {
    var ll = c.lat.toFixed(5) + ',' + c.lng.toFixed(5);
    if (S.providers === 0) return 'geo:' + ll + '?q=' + ll + '(' + encodeURIComponent(name) + ')';
    if (S.prov === 'amap') return 'https://uri.amap.com/navigation?to=' + c.lng.toFixed(5) + ',' + c.lat.toFixed(5) + ',' + encodeURIComponent(name) + '&coordinate=gaode&callnative=1';
    return 'https://www.google.com/maps/dir/?api=1&destination=' + ll;
  }
  function canDirect() { return S.providers > 0 || S.dev === 'phone'; }
  function dirBlock(c, name, cls) {
    if (!canDirect()) return '';
    var geo = S.providers === 0;
    return '<a class="btn pri dir ' + (cls || '') + '" role="link" tabindex="0" href="' + esc(dirUrl(c, name)) + '" target="_blank" rel="noopener noreferrer" data-dir="1" aria-describedby="dnote">' + ic('route', 18) + esc(t('card.directions')) + ic('ext', 14) + '</a>';
  }
  function dirNote(cls) { if (!canDirect()) return ''; return '<p class="dirnote ' + (cls || '') + '" id="dnote">' + esc(S.providers === 0 ? t('card.dir_geo') : t('card.dir_provider', { provider: provName() })) + '</p>'; }

  /* ---- split view data (mockup): the grid shows the photos of the visible map area, newest first. The map tree stands in for the viewport: the area of a path is all leaves under its node. ---- */
  function leaves(n) { return n.kids ? n.kids.reduce(function (a, k) { return a.concat(leaves(k)); }, []) : [n]; }
  function total(n) { return n.c || (n.kids || []).reduce(function (a, k) { return a + total(k); }, 0); }
  function areaPhotos(node) {
    var out = [];
    if (S.area0) return out;
    (node.kids || []).forEach(function (k) { leaves(k).forEach(function (l) { var m = Math.min(l.c, 6); for (var i = 0; i < m; i++) { var id = l.id + '.' + i; if (S.trashed.indexOf(id) < 0) out.push({ id: id, leaf: l.id, pin: k.id, seed: l.seed * 3 + i, day: (l.seed * 7 + i * 5) % 40 }); } }); });
    out.sort(function (a, b) { return a.day - b.day; });
    return out;
  }
  function selCounts(ph) { var c = {}; ph.forEach(function (x) { if (S.sel.indexOf(x.id) >= 0) c[x.pin] = (c[x.pin] || 0) + 1; }); return c; }
  function nearestKid(node) { var best = null, bd = 1e9; (node.kids || []).forEach(function (k) { var d = Math.hypot(k.x - S.spot.x, k.y - S.spot.y); if (d < bd) { bd = d; best = k.id; } }); return best; }
  function hlPin(node) { return S.leaf || (S.spot && S.spot.n > 0 ? nearestKid(node) : null); }

  function pins(node, ph) {
    var sc = selCounts(ph), hl = hlPin(node);
    return '<div class="pins" role="group" aria-label="' + esc(t('map.region')) + '">' + node.kids.map(function (k) {
      var s = k.c < 10 ? 48 : k.c < 100 ? 56 : 64, name = nm(k), sk = sc[k.id] || 0;
      var label = sk ? t('split.pin_sel', { place: name, n: k.c, k: sk }) : p('map.pin', k.c, { place: name });
      var badge = sk ? '<span class="bdg sel num">' + ic('check', 12) + sk + '</span>' : (k.c > 1 ? '<span class="bdg num">' + k.c + '</span>' : '');
      return '<button class="pin' + (sk ? ' sel' : '') + '" data-pin="' + k.id + '" style="left:' + k.x + '%;top:' + k.y + '%;--ps:' + s + 'px" aria-label="' + esc(label) + '" aria-pressed="' + (hl === k.id) + '"><span class="th' + (k.c > 1 ? ' stack' : '') + '" style="background-image:' + art(k.seed * 5) + '"></span>' + badge + '</button>';
    }).join('') + '</div>';
  }
  function mapView(node, ph) {
    var world = S.path.length === 0, o = '<div class="mapwrap" role="region" aria-label="' + esc(t('map.region')) + '">';
    if (S.map === 'loading') o += '<div class="mapskel"></div><div class="chip" role="status"><span class="small">' + esc(t('map.loading')) + '</span></div>';
    else {
      o += S.map === 'offline' ? '<div class="mapskel" style="animation:none"></div>' : '<div class="mapart" id="mapart">' + mapSVG(node.seed + S.path.length * 7, world) + '</div>';
      if (!S.noGps && S.map !== 'error' && !S.area0) o += pins(node, ph);
      var pn = S.path.length ? '<button class="chip" data-up="1">' + ic('chev', 14).replace('<svg ', '<svg style="transform:scaleX(-1)" ') + esc(nm(find(S.path.slice(0, -1)).id === 'world' ? { n: [t('map'), t('map'), t('map')] } : find(S.path.slice(0, -1)))) + ' ' + '</button>' : '';
      o += pn;
      o += '<div class="ctl"><div class="zgrp"><button class="cbtn" data-zin="1" aria-label="' + esc(t('map.zoom_in')) + '">' + ic('plus', 18) + '</button><button class="cbtn" data-zout="1" aria-label="' + esc(t('map.zoom_out')) + '">' + ic('minus', 18) + '</button></div><button class="cbtn" data-fit="1" aria-label="' + esc(t('map.fit')) + '">' + ic('fit', 18) + '</button></div>';
      o += '<div class="attr">' + esc(t('map.attrib', { provider: provName() })) + '</div>';
      if (!S.noGps) o += '<button class="chip noloc" data-noloc="1">' + ic('pinoff', 16) + esc(p('map.noloc_chip', NOLOC)) + '</button>';
      o += '<div class="sr" role="status">' + esc(p('map.in_view', S.area0 ? 0 : node.kids.length)) + '</div>';
    }
    if (S.map === 'error') o += '<div class="card-c"><div class="cc" role="alert"><div class="tile warn">' + ic('warn', 30) + '</div><h2>' + esc(t('map.err_title')) + '</h2><p>' + esc(t('map.err_text')) + '</p><div class="btns"><button class="btn" data-view="place">' + esc(t('map.err_place')) + '</button><button class="btn pri" data-retry="1">' + esc(t('map.retry')) + '</button></div></div></div>';
    if (S.noGps) o += '<div class="card-c"><div class="cc"><div class="tile">' + ic('pin', 30) + '</div><h2>' + esc(t('map.empty_title')) + '</h2><p>' + esc(t('map.empty_text')) + '</p></div></div>';
    if (S.spot) o += '<span class="spot" style="left:' + S.spot.x + '%;top:' + S.spot.y + '%" role="img" aria-label="' + esc(t('card.spot_aria')) + '"></span>';
    return o + '</div>';
  }

  /* ---- the photo grid pane (desktop: end side; phone: draggable sheet) ---- */
  function tile(x, i, hl) {
    var sel = S.sel.indexOf(x.id) >= 0;
    return '<button class="gt' + (sel ? ' sel' : '') + (hl === x.pin ? ' hl' : '') + '" data-ph="' + x.id + '" data-pin="' + x.pin + '" role="option" aria-selected="' + sel + '" aria-label="' + esc(t('split.photo_n', { i: i + 1 })) + '" style="background-image:' + art(x.seed) + '"><span class="tick" data-tick="1">' + ic('check', 14) + '</span>' + (hl === x.pin ? '<span class="pch">' + ic('pin', 12) + '</span>' : '') + '</button>';
  }
  function gridHead(n, ph) {
    var phone = S.dev === 'phone', ids = ph.map(function (x) { return x.id; });
    var outside = S.sel.filter(function (id) { return ids.indexOf(id) < 0; }).length, inside = S.sel.length - outside;
    if (S.sel.length || S.manual) {
      var all = ids.length > 0 && inside === ids.length;
      var acts = '<button class="ibtn" data-act="album" aria-label="' + esc(t('split.add_album')) + '"' + (S.sel.length ? '' : ' disabled') + '>' + ic('addalbum', 20) + '</button><button class="ibtn" data-act="dl" aria-label="' + esc(t('download')) + '"' + (S.sel.length ? '' : ' disabled') + '>' + ic('download', 20) + '</button><button class="ibtn" data-act="share" aria-label="' + esc(t('share')) + '"' + (S.sel.length ? '' : ' disabled') + '>' + ic('share', 20) + '</button><button class="ibtn danger" data-trash="1" aria-label="' + esc(t('trash')) + '"' + (S.sel.length ? '' : ' disabled') + '>' + ic('trash', 20) + '</button><button class="ibtn" data-act="more" aria-haspopup="menu" aria-label="' + esc(t('split.more')) + '">' + ic('more', 20) + '</button>';
      return '<div class="gh sel" role="toolbar" aria-label="' + esc(t('split.selected', { n: S.sel.length })) + '"><div class="r1">' + (phone ? '' : '<button class="ibtn" data-desel="1" aria-label="' + esc(t('split.deselect')) + '">' + ic('close', 18) + '</button>') + '<b class="grow num" role="status">' + esc(t('split.selected', { n: S.sel.length })) + '</b>' + (phone ? '<button class="lnk" data-desel="1">' + esc(t('split.deselect')) + '</button>' : acts) + '</div>' + (phone ? '<div class="r1 acts">' + acts + '</div>' : '') + '<div class="r2">' + (outside ? '<span class="small">' + esc(p('split.outside', outside)) + '</span>' : '') + (!all && ids.length ? '<button class="lnk" data-selarea="1">' + esc(t('split.select_area')) + '</button>' : '') + '</div></div>';
    }
    return '<div class="gh"><b class="grow num" role="status" aria-live="polite">' + esc(S.map === 'loading' ? t('split.loading') : S.map === 'error' ? p('photos', n) : p('split.in_area', n)) + '</b>' + (ids.length && S.map !== 'loading' ? '<button class="lnk" data-selarea="1">' + esc(phone ? t('split.select_all') : t('split.select_area')) + '</button>' : '') + (phone ? '<button class="lnk" data-manual="1">' + esc(t('select')) + '</button>' : '') + '</div>';
  }
  function gridPane(node, ph, n) {
    var phone = S.dev === 'phone', o = '', hl = hlPin(node), i = 0;
    if (S.map === 'error') o += '<div class="banner warn" role="status">' + ic('warn', 16) + esc(t('split.err_banner')) + '</div>';
    if (S.net === 'off') { /* strip is global */ }
    var dock = S.leaf ? card({ kind: 'pin', id: S.leaf, dock: true }) : (S.spot ? card({ kind: 'spot', dock: true }) : '');
    var body;
    if (S.map === 'loading') body = '<div class="gg">' + Array.apply(null, Array(24)).map(function () { return '<span class="gt sk"></span>'; }).join('') + '</div>';
    else if (S.noGps) body = '<div class="gempty"><div class="tile">' + ic('pin', 28) + '</div><h3>' + esc(t('map.empty_title')) + '</h3><p>' + esc(t('map.empty_text')) + '</p><button class="btn" data-view="place">' + esc(t('map.err_place')) + '</button></div>';
    else if (!ph.length) body = '<div class="gempty"><div class="tile">' + ic('photo', 28) + '</div><h3>' + esc(t('split.empty_title')) + '</h3><p>' + esc(t('split.empty_text')) + '</p><button class="btn" data-fit="1">' + esc(t('map.fit')) + '</button></div>';
    else {
      var days = {}, order = [];
      ph.forEach(function (x) { if (!days[x.day]) { days[x.day] = []; order.push(x.day); } days[x.day].push(x); });
      var F = new Intl.DateTimeFormat(loc, { weekday: 'short', month: 'long', day: 'numeric' });
      body = order.map(function (d) { var g = days[d]; return '<div class="gsec"><div class="sech"><h3>' + esc(F.format(new Date(2026, 10, 28 - d))) + '</h3><span class="small num">' + p('photos', g.length) + '</span></div><div class="gg">' + g.map(function (x) { return tile(x, i++, hl); }).join('') + '</div></div>'; }).join('');
    }
    var grab = phone ? '<div class="grabhit" data-snap="1" role="slider" tabindex="0" aria-label="' + esc(t('split.grabber')) + '" aria-valuemin="0" aria-valuemax="2" aria-valuenow="' + ['collapsed', 'half', 'full'].indexOf(S.snap) + '" aria-valuetext="' + esc(t('split.snap_' + S.snap)) + '"><span class="grab"></span></div>' : '';
    return '<section class="gpane' + (phone ? ' sheet ' + S.snap + (S.sel.length || S.manual ? ' hassel' : '') : '') + '" aria-label="' + esc(t('split.grid_label')) + '">' + grab + gridHead(n, ph) + dock + '<div class="gscroll' + (S.mqDemo ? '' : '') + '" id="gs" role="listbox" aria-multiselectable="true" aria-label="' + esc(t('split.grid_label')) + '">' + body + (S.mqDemo ? '<div class="mq" style="left:14%;top:64px;width:62%;height:158px"></div>' : '') + '</div>' + (S.toast ? '<div class="toastbar" role="status">' + esc(p('split.trashed', S.toast)) + '<button data-undo="1">' + esc(t('split.undo')) + '</button></div>' : '') + '</section>';
  }
  function split() {
    var node = S.map === 'error' ? TREE : find(S.path), ph = areaPhotos(node), n = S.area0 ? 0 : total(node);
    S._ph = ph;
    var phone = S.dev === 'phone';
    return '<div class="split' + (phone ? ' col' : '') + '" style="--gw:' + S.gw + 'px"><div class="mappane">' + mapView(node, ph) + '</div>' + (phone ? '' : '<div class="sep" data-sep="1" role="separator" tabindex="0" aria-orientation="vertical" aria-label="' + esc(t('split.divider')) + '" aria-valuenow="' + S.gw + '" aria-valuemin="320" aria-valuemax="640"></div>') + gridPane(node, ph, n) + '</div>';
  }

  /* the place card: opened by a pin, a cluster, an empty point (spot) or the lightbox place block */
  function card(opt) {
    var phone = S.dev === 'phone', lbMode = opt.lb, spot = opt.kind === 'spot';
    var node = spot ? null : findAny(opt.id);
    var c = spot ? coordsOf(S.spot.x, S.spot.y, 'spot') : coordsOf(0, 0, opt.id);
    var near = spot ? (S.spot.n || 0) : node.c, seed = spot ? 5 : node.seed;
    var cc = spot ? cityCountry('alf') : cityCountry(opt.id);
    var offlineName = spot ? '' : nm(node);
    var lookupOn = S.providers > 0 && S.mapOn && !lbMode || (lbMode && S.providers > 0 && S.mapOn);
    var title, addr = '';
    var lk = lookupOn ? S.lookup : 'none';
    if (spot) {
      if (lk === 'ok') { title = SPOT_NAME[LI[S.lang]]; addr = '<p class="addr">' + esc(SPOT_ADDR[LI[S.lang]]) + '</p>'; }
      else { title = t('card.spot'); }
    } else {
      title = offlineName;
      if (lk === 'ok') addr = '<p class="addr">' + esc(ADDR[opt.id] ? ADDR[opt.id][LI[S.lang]] : [cc.city && cc.city !== offlineName ? cc.city : '', cc.country].filter(Boolean).join(', ')) + '</p>';
    }
    if (lk === 'loading') addr = '<p class="addr"><span class="addr skel" role="status" aria-label="' + esc(t('card.looking_up')) + '"></span></p>';
    if (lk === 'fail' || lk === 'offline') {
      var fb = spot ? t('card.near', { place: cc.city }) : [cc.city && cc.city !== offlineName ? cc.city : '', cc.country].filter(Boolean).join(', ');
      addr = (fb ? '<p class="addr">' + esc(fb) + '</p>' : '') + '<p class="addr note" role="status">' + (lk === 'offline' ? ic('wifi', 14) + esc(t('card.lookup_offline')) : esc(t('card.lookup_failed')) + ' <button data-lookup="1">' + esc(t('map.retry')) + '</button>') + '</p>';
    }
    if (lk === 'none') { var fb2 = [cc.city && cc.city !== offlineName ? cc.city : '', cc.country].filter(Boolean).join(', '); if (spot) title = t('card.spot'); addr = fb2 ? '<p class="addr">' + esc(fb2) + '</p>' : ''; }
    var meta = '<div class="meta"><div>' + ic('pin', 14) + '<span class="num" aria-label="' + esc(t('lb.coords')) + '">' + esc(fmtCoord(c)) + '</span></div>' + (near ? '<div>' + ic('cal', 14) + '<span>' + esc(dates(seed, near)) + '</span></div>' : '') + '</div>';
    var zin = !spot && node.kids && !lbMode ? '<button class="zbtn" data-cardzoom="' + node.id + '" aria-label="' + esc(t('map.zoom_in')) + '">' + ic('plus', 18) + '</button>' : '';
    var acts = (canDirect() || zin) ? '<div class="acts">' + dirBlock(c, title) + zin + '</div>' + dirNote() : '';
    var body;
    if (opt.dock && near > 0) body = '';
    else if (near === 0) body = '<div class="none"><b>' + esc(t('card.empty_title')) + '</b>' + esc(t('card.empty_text')) + '</div>';
    else {
      var n = Math.min(near, 12), th = '';
      for (var i = 0; i < n; i++) th += (lk === 'loading' && i > 3) ? '<span class="sp sk"></span>' : '<button class="sp" data-open="1" aria-label="' + esc(t('card.photo_of', { i: i + 1, n: near })) + '" style="background-image:' + art(seed * 3 + i) + '"></button>';
      if (near > 12) th += '<button class="sp more" data-view="map" data-closelb="1" data-leaf="alf" aria-label="' + esc(t('lb.open_map')) + '">+' + (near - 12) + '</button>';
      body = '<div class="sh"><span>' + esc(p(spot ? 'card.nearby' : 'card.here', near)) + '</span>' + (near > 12 ? '<button data-view="map" data-closelb="1" data-leaf="alf">' + esc(t('lb.open_map')) + '</button>' : '') + '</div><div class="strip" role="list" aria-label="' + esc(p(spot ? 'card.nearby' : 'card.here', near)) + '">' + th + '</div>';
    }
    return '<div class="pcard ' + (opt.dock ? 'dock' : phone ? 'sheet' : 'desk') + (lbMode ? ' lbcard' : '') + '" role="dialog" aria-labelledby="ctitle" aria-label="' + esc(t('card.label')) + '"><div class="hd">' + (phone ? '' : '') + '<div class="grow" style="min-width:0;flex:1">' + (phone ? '<div class="grab" style="margin-bottom:8px"></div>' : '') + '<h2 id="ctitle" tabindex="-1">' + esc(title) + '</h2>' + addr + '</div><button class="xbtn" data-closecard="1" aria-label="' + esc(t('close')) + '">' + ic('close', 16) + '</button></div>' + meta + acts + body + '</div>';
  }
  function intro() {
    return '<div class="mapwrap"><div class="mapart">' + mapSVG(4, true) + '</div><div class="card-c"><div class="cc"><div class="tile">' + ic('map', 30) + '</div><h2>' + esc(t('map.intro_title')) + '</h2><p class="pv">' + esc(t('map.privacy', { provider: provName() })) + '</p><p class="alt">' + esc(t('map.intro_alt')) + '</p><div class="btns"><button class="btn" data-view="date">' + esc(t('map.not_now')) + '</button><button class="btn pri" data-mapon="1">' + esc(t('map.turn_on')) + '</button></div></div></div></div>';
  }
  function content() {
    if (S.page === 'settings') return settings();
    if (S.view === 'map') return S.mapOn ? split() : intro();
    var sc = '<div class="scroll" id="sc">' + sections(S.view) + '</div><div class="scrub" aria-hidden="true">' + (S.view === 'place' ? '<b>PT</b><i></i><b>JP</b><i></i><b>TW</b><i></i><b>IS</b>' : '<b>2026</b><i></i><i></i><b>2025</b><i></i><b>2024</b>') + '</div>';
    return sc;
  }

  function settings() {
    var o = '<div class="scroll"><div class="set"><h1>' + esc(t('set.title')) + '</h1><h2>' + esc(t('set.photos')) + '</h2>';
    if (S.providers === 0) {
      o += '<div class="sc none"><div class="tile">' + ic('map', 28) + '</div><h3>' + esc(t('set.none_title')) + '</h3><p>' + esc(t(S.admin ? 'set.none_admin' : 'set.none_member')) + '</p>' + (S.admin ? '<button class="btn pri">' + esc(t('set.guide')) + '</button>' : '') + '</div><p class="foot">' + esc(t('set.group_note')) + '</p>';
    } else {
      o += '<div class="sc"><div class="sr2"><span class="l">' + esc(t('set.map_toggle')) + '</span><button class="sw" role="switch" aria-checked="' + S.mapOn + '" data-sw="1" aria-label="' + esc(t('set.map_toggle')) + '"></button></div>';
      o += '<div class="sr2"><span class="l">' + esc(t('set.provider')) + '</span>' + (S.providers === 2 ? seg(t('set.provider'), [['google', t('set.google')], ['amap', t('set.amap')]], S.prov, 'prov') : '<span class="small">' + esc(t('set.provider_fixed', { provider: provName() })) + '</span>') + '</div></div>';
      o += '<p class="foot">' + esc(t('map.privacy', { provider: provName() })) + ' ' + esc(t('set.group_note')) + '</p>';
    }
    return o + '</div></div>';
  }

  function lightbox() {
    var phone = S.dev === 'phone', place = findAny('alf');
    var mapOK = S.providers > 0, mini;
    if (!mapOK) mini = '';
    else if (!S.mapOn) mini = '<div class="mini off"><span style="font-size:13px;color:rgba(255,255,255,.72)">' + esc(t('map.intro_title')) + '</span><button class="btn" data-view="map" data-closelb="1">' + esc(t('lb.show_on_map')) + '</button></div>';
    else mini = '<button class="mini map-dark" data-view="map" data-closelb="1" data-leaf="alf" aria-label="' + esc(t('lb.map_aria') + ': ' + nm(place) + '. ' + t('lb.open_map')) + '"><div class="mapart" style="position:absolute;inset:0">' + mapSVG(31, false) + '</div><span class="pin"><span class="th" style="background-image:' + art(21 * 5) + '"></span></span></button>';
    var info = '<aside class="lbinfo" aria-label="' + esc(t('info')) + '">' + (phone ? '<div class="grab" style="background:rgba(255,255,255,.3)"></div><div style="height:12px"></div>' : '') + '<h3>IMG_2041.jpg</h3>' +
      '<div class="irow"><span>' + esc(S.lang === 'en' ? 'Date' : '日期') + '</span><span>' + esc(new Intl.DateTimeFormat(loc, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(2026, 9, 12, 17, 42))) + '</span></div>' +
      '<div class="irow"><span>' + esc(t('lb.camera')) + '</span><span>24 mm f/1.8</span></div><div class="irow"><span>' + esc(t('lb.size')) + '</span><span class="num">4032 × 3024 · 3.1 MB</span></div>' +
      '<div class="iplace"><div class="lab">' + esc(t('lb.place')) + '</div><button class="nm nmb" data-lbcard="1" aria-haspopup="dialog" aria-expanded="' + S.lbcard + '">' + esc(nm(place)) + '<small>' + esc(C.pt.cities[0].n[LI[S.lang]] + ', ' + C.pt.n[LI[S.lang]]) + '</small></button>' + mini +
      '<div class="coords"><span class="num" aria-label="' + esc(t('lb.coords')) + '">38.7139° N, 9.1394° W</span>' + (mapOK && S.mapOn ? '<a role="button" tabindex="0" data-view="map" data-closelb="1" data-leaf="alf">' + esc(t('lb.open_map')) + '</a>' : '') + '</div>' + dirBlock(coordsOf(0, 0, 'alf'), nm(place), 'dirbtn') + dirNote('') + '</div></aside>';
    return '<div class="lbw" data-backdrop="1"><div class="lb" role="dialog" aria-modal="true" aria-label="IMG_2041.jpg"><div class="lbtop"><button class="gb" data-closelb="1" aria-label="' + esc(t('close')) + '">' + ic('close', 18) + '</button><div class="t trunc"><b class="trunc">IMG_2041.jpg</b><span>' + esc(new Intl.DateTimeFormat(loc, { dateStyle: 'medium' }).format(new Date(2026, 9, 12))) + '</span></div><button class="gb" aria-label="' + esc(t('share')) + '">' + ic('share', 18) + '</button><button class="gb" aria-label="' + esc(t('download')) + '">' + ic('download', 18) + '</button><button class="gb" data-info="1" aria-pressed="' + S.info + '" aria-label="' + esc(t('info')) + '">' + ic('info', 18) + '</button><button class="gb" aria-label="' + esc(t('trash')) + '">' + ic('trash', 18) + '</button></div><div class="lbstage"><div class="lbimg" style="background-image:' + art(66) + '"></div></div>' + (S.info ? info : '') + (S.lbcard ? card({ kind: 'pin', id: 'alf', lb: true }) : '') + '</div></div>';
  }

  function shell() {
    var phone = S.dev === 'phone', title = S.page === 'settings' ? t('set.title') : t('photos');
    var toolbar = S.page === 'settings' ? '' : (phone ? '' : '<div class="bar"><h1 class="grow">' + esc(t('photos')) + '</h1>' + (S.view === 'date' ? seg(t('zoom'), [['d', t('days')], ['m', t('months')], ['y', t('years')]], 'd', 'zoomx') : '') + viewSeg() + '</div>');
    var off = S.net === 'off' ? '<div class="stat" role="status">' + ic('wifi', 16) + esc(t('map.offline')) + '</div>' : '';
    var main = '<div class="main">' + toolbar + off + '<div style="flex:1;min-height:0;position:relative;display:flex;flex-direction:column">' + content() + '</div></div>';
    if (!phone) {
      var nv = function (k, i, cur) { return '<a class="nav"' + (cur ? ' aria-current="page"' : '') + '>' + ic(i, 20) + esc(t(k)) + '</a>'; };
      return '<div class="app desk"><nav class="side"><div class="mode"><button aria-pressed="false">' + (S.lang === 'en' ? 'Drive' : S.lang === 'zh-Hans' ? '云盘' : '雲端硬碟') + '</button><button aria-pressed="true">' + esc(t('photos')) + '</button></div>' + nv('photos', 'photo', S.page === 'photos') + nv('nav.albums', 'albums') + nv('nav.explore', 'explore') + nv('nav.library', 'library') + '<div class="grow"></div>' + '<a class="nav" data-settings="1"' + (S.page === 'settings' ? ' aria-current="page"' : '') + '>' + ic('settings', 20) + esc(t('nav.settings')) + '</a></nav>' + main + (S.lb ? lightbox() : '') + '</div>';
    }
    var head = '<div class="phbar' + (S.view === 'map' && S.mapOn && S.page === 'photos' ? ' compact' : '') + '"><h1>' + esc(title) + '</h1>' + (S.page === 'photos' ? viewSeg() : '') + '</div>';
    var tab = function (k, i, cur) { return '<button' + (cur ? ' aria-current="page"' : '') + '>' + ic(i, 24) + esc(t(k)) + '</button>'; };
    return '<div class="app phone coarse">' + head + main + (S.view === 'date' && S.page === 'photos' && !S.lb ? '<div class="zoompill" role="radiogroup" aria-label="' + esc(t('zoom')) + '"><button role="radio" aria-checked="true">' + esc(t('days')) + '</button><button role="radio" aria-checked="false">' + esc(t('months')) + '</button><button role="radio" aria-checked="false">' + esc(t('years')) + '</button></div>' : '') + '<nav class="tabs">' + tab('photos', 'photo', S.page === 'photos') + tab('nav.albums', 'albums') + tab('nav.explore', 'explore') + '<button data-settings="1"' + (S.page === 'settings' ? ' aria-current="page"' : '') + '>' + ic('settings', 24) + esc(t('nav.settings')) + '</button></nav>' + (S.lb ? lightbox() : '') + '</div>';
  }

  /* ---- states (dock) ---- */
  var STATES = {
    date: { view: 'date' }, place: { view: 'place' }, 'place-end': { view: 'place', end: 1 },
    map: { view: 'map' }, 'map-zoom': { view: 'map', path: ['eu'] },
    'map-pin': { view: 'map', path: ['eu', 'lis'], leaf: 'alf' }, 'map-cluster': { view: 'map', path: ['eu'], leaf: 'lis' }, 'map-hover': { view: 'map', path: ['eu', 'lis'], hot: 'chi' },
    'map-select': { view: 'map', path: ['eu', 'lis'], selRange: [2, 7] }, 'map-select-outside': { view: 'map', path: ['eu', 'lis'], sel: ['tok.0', 'tok.1', 'kyo.2'], selRange: [1, 3] }, 'map-marquee': { view: 'map', path: ['eu', 'lis'], selRange: [4, 11], mqDemo: true },
    'map-trashed': { view: 'map', path: ['eu', 'lis'], trashed: ['alf.0', 'alf.1', 'alf.2'], toast: 3 },
    'map-area-empty': { view: 'map', path: ['eu', 'lis'], area0: true }, 'map-sheet-collapsed': { view: 'map', path: ['eu', 'lis'], snap: 'collapsed' }, 'map-sheet-half': { view: 'map', path: ['eu', 'lis'], leaf: 'alf', snap: 'half' }, 'map-sheet-full': { view: 'map', path: ['eu', 'lis'], snap: 'full' }, 'map-sheet-selection': { view: 'map', path: ['eu', 'lis'], snap: 'collapsed', selRange: [0, 4] },
    'map-intro': { view: 'map', mapOn: false }, 'map-loading': { view: 'map', map: 'loading' }, 'map-error': { view: 'map', map: 'error' }, 'map-offline': { view: 'map', map: 'offline', net: 'off' }, 'map-empty': { view: 'map', noGps: true },
    'card-spot': { view: 'map', path: ['eu', 'lis'], spot: { x: 40, y: 47, n: 7 } }, 'card-spot-empty': { view: 'map', path: ['eu', 'lis'], spot: { x: 9, y: 84, n: 0 } },
    'card-loading': { view: 'map', path: ['eu', 'lis'], leaf: 'alf', lookup: 'loading' }, 'card-fail': { view: 'map', path: ['eu', 'lis'], leaf: 'alf', lookup: 'fail' }, 'card-offline': { view: 'map', path: ['eu', 'lis'], leaf: 'alf', lookup: 'offline', map: 'offline', net: 'off' },
    'card-lightbox': { view: 'place', lb: true, lbcard: true }, 'card-lightbox-map-off': { view: 'place', lb: true, lbcard: true, mapOn: false }, 'card-lightbox-no-provider': { view: 'place', lb: true, lbcard: true, providers: 0 },
    lightbox: { view: 'place', lb: true }, 'lightbox-map-off': { view: 'place', lb: true, mapOn: false }, 'lightbox-no-provider': { view: 'place', lb: true, providers: 0 },
    'no-provider': { view: 'date', providers: 0 },
    settings: { page: 'settings' }, 'settings-one': { page: 'settings', providers: 1 }, 'settings-off': { page: 'settings', mapOn: false }, 'settings-none-admin': { page: 'settings', providers: 0, admin: true }, 'settings-none-member': { page: 'settings', providers: 0 }
  };
  function apply(st) {
    var d = { view: 'date', providers: 2, mapOn: true, admin: false, path: [], leaf: null, lb: false, info: true, net: 'on', map: 'ok', noGps: false, page: 'photos', end: 0, spot: null, lookup: 'ok', lbcard: false, sel: [], manual: false, snap: 'half', area0: false, trashed: [], toast: 0, mqDemo: false, hot: null };
    var s = STATES[st] || {}; Object.keys(d).forEach(function (k) { S[k] = s[k] !== undefined ? s[k] : d[k]; }); S.state = st;
    if (s.selRange) { var ph = areaPhotos(S.map === 'error' ? TREE : find(S.path)); S.sel = S.sel.concat(ph.slice(s.selRange[0], s.selRange[1] + 1).map(function (x) { return x.id; })); }
  }

  function dock() {
    var o = function (id, label, opts, cur) { return '<label>' + label + '<select id="' + id + '">' + opts.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === cur ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>'; };
    return '<b>R-099 Photos by place and map</b>' + o('d-dev', 'Device', [['desktop', 'Desktop'], ['phone', 'Phone 390']], S.dev) + o('d-theme', 'Theme', [['light', 'Light'], ['dark', 'Dark']], document.documentElement.getAttribute('data-theme')) + o('d-lang', 'Language', [['en', 'English'], ['zh-Hans', '简体中文'], ['zh-Hant', '繁體中文']], S.lang) + o('d-state', 'State', Object.keys(STATES).map(function (k) { return [k, k]; }), S.state) + '<label><input type="checkbox" id="d-rm"' + (S.rm ? ' checked' : '') + '> Reduced motion</label>';
  }

  function render() {
    var h = document.documentElement; h.lang = S.lang;
    var dark = S.theme === 'dark' || (S.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); h.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.body.classList.toggle('rm', S.rm);
    loc = S.lang === 'en' ? 'en' : S.lang === 'zh-Hans' ? 'zh-Hans-CN' : 'zh-Hant-TW';
    $('#dock').innerHTML = dock(); $('#stage').className = S.dev === 'phone' ? 'phone' : ''; $('#stage').innerHTML = shell();
    var sc = $('#sc'); if (sc && S.end) sc.scrollTop = sc.scrollHeight;
    if (S.hot) setHot(S.hot); else setHot(null);
    var u = new URLSearchParams({ state: S.state, lang: S.lang, theme: S.theme === 'auto' ? (dark ? 'dark' : 'light') : S.theme, dev: S.dev }); if (S.rm) u.set('rm', '1'); history.replaceState(null, '', '?' + u);
  }
  function zoomTo(id, kids) {
    var n = find(S.path), el = $('#mapart'), pin = $('[data-pin="' + id + '"]');
    var go = function () { if (kids) S.path = S.path.concat(id); else S.leaf = id; render(); };
    if (el && pin && kids && !S.rm) { el.style.transformOrigin = pin.style.left + ' ' + pin.style.top; el.classList.add('zin'); $('.pins').classList.add('fade-out'); setTimeout(go, 300); } else go();
  }
  var SEL = '[data-view],[data-pin],[data-open],[data-ph],[data-closelb],[data-info],[data-mapon],[data-sw],[data-prov],[data-up],[data-zin],[data-zout],[data-fit],[data-noloc],[data-retry],[data-settings],[data-backdrop],[data-lbcard],[data-closecard],[data-cardzoom],[data-lookup],[data-dir],[data-selarea],[data-desel],[data-manual],[data-trash],[data-undo],[data-act],[data-snap]';
  var SNAPS = ['collapsed', 'half', 'full'], mqSwallow = false, dragMoved = false;
  function ids() { return (S._ph || []).map(function (x) { return x.id; }); }
  function toggle(id) { var i = S.sel.indexOf(id); if (i < 0) S.sel.push(id); else S.sel.splice(i, 1); S.anchor = id; }
  function scrollToHl() { var el = $('.gt.hl'); if (el) el.scrollIntoView({ block: 'center', behavior: S.rm ? 'auto' : 'smooth' }); }
  function setHot(pin) { document.querySelectorAll('.hot').forEach(function (n) { n.classList.remove('hot'); }); if (!pin) return; document.querySelectorAll('[data-pin="' + pin + '"]').forEach(function (n) { n.classList.add('hot'); }); }
  document.addEventListener('click', function (e) {
    if (mqSwallow) { mqSwallow = false; return; }
    if (dragMoved) { dragMoved = false; return; }
    var b = e.target.closest(SEL), d;
    if (!b) {
      var w = e.target.closest('.mapwrap');
      if (w && S.view === 'map' && S.mapOn && S.map === 'ok' && !e.target.closest('.ctl,.chip,.card-c')) {
        /* click on empty map: marker and place card move to that point; the grid selection is NOT cleared (Q-R099-designer-8) */
        var r = w.getBoundingClientRect(), x = Math.round((e.clientX - r.left) / r.width * 100), y = Math.round((e.clientY - r.top) / r.height * 100);
        var nr = find(S.path).kids.some(function (k) { return Math.hypot((k.x - x) * r.width / 100, (k.y - y) * r.height / 100) < 110; });
        S.spot = { x: x, y: y, n: nr ? 7 : 0 }; S.leaf = null; lookupLater(); render();
      } else if (e.target.closest('.gscroll') && (S.sel.length || S.manual)) { S.sel = []; S.manual = false; render(); }
      else if (S.lbcard && !e.target.closest('.lbcard')) { S.lbcard = false; render(); }
      return;
    }
    d = b.dataset;
    if (d.dir) { e.preventDefault(); showLink(b.getAttribute('href')); return; }
    if (d.lbcard) { S.lbcard = !S.lbcard; if (S.lbcard) lookupLater(); render(); return; }
    if (d.closecard) { if (S.lbcard) S.lbcard = false; else { S.leaf = null; S.spot = null; } render(); return; }
    if (d.cardzoom) { S.path = S.path.concat(d.cardzoom); S.leaf = null; render(); return; }
    if (d.lookup) { lookupLater(); render(); return; }
    if (d.backdrop && e.target !== b) return;
    if (d.ph) {
      var inTick = !!e.target.closest('[data-tick]'), mod = e.metaKey || e.ctrlKey;
      if (inTick || mod || e.shiftKey || S.sel.length || S.manual) {
        if (e.shiftKey && S.anchor) { var all = ids(), i1 = all.indexOf(S.anchor), i2 = all.indexOf(d.ph); if (i1 >= 0 && i2 >= 0) all.slice(Math.min(i1, i2), Math.max(i1, i2) + 1).forEach(function (id) { if (S.sel.indexOf(id) < 0) S.sel.push(id); }); }
        else toggle(d.ph);
      } else S.lb = true;
      render(); return;
    }
    if (d.selarea) { ids().forEach(function (id) { if (S.sel.indexOf(id) < 0) S.sel.push(id); }); render(); return; }
    if (d.desel) { S.sel = []; S.manual = false; render(); return; }
    if (d.manual) { S.manual = true; render(); return; }
    if (d.trash) { S.trashed = S.trashed.concat(S.sel); S.toast = S.sel.length; S.sel = []; S.manual = false; S.lastTrash = S.trashed.slice(-S.toast); render(); return; }
    if (d.undo) { S.trashed = S.trashed.filter(function (id) { return S.lastTrash.indexOf(id) < 0; }); S.sel = S.lastTrash.slice(); S.toast = 0; render(); return; }
    if (d.act) { showLink(b.getAttribute('aria-label')); return; }
    if (d.snap) { S.snap = SNAPS[(SNAPS.indexOf(S.snap) + 1) % 3]; render(); return; }
    if (d.closelb || d.backdrop) S.lb = false;
    if (d.view) { S.view = d.view; S.page = 'photos'; S.leaf = d.leaf || (d.view === 'map' && d.closelb ? S.leaf : null); if (d.leaf) { S.path = ['eu', 'lis']; } if (d.view !== 'map') { S.path = []; } S.map = 'ok'; S.area0 = false; if (d.view === 'place' && d.noloc) S.end = 1; }
    else if (d.pin) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) { /* same gesture as the grid: Cmd/Ctrl or Shift toggles the pin's photos */
        var mine = (S._ph || []).filter(function (x) { return x.pin === d.pin; }).map(function (x) { return x.id; }), allIn = mine.every(function (id) { return S.sel.indexOf(id) >= 0; });
        mine.forEach(function (id) { var i = S.sel.indexOf(id); if (allIn) { if (i >= 0) S.sel.splice(i, 1); } else if (i < 0) S.sel.push(id); });
      } else { S.leaf = S.leaf === d.pin ? null : d.pin; S.spot = null; if (S.leaf) { lookupLater(); if (S.dev === 'phone' && S.snap === 'collapsed') S.snap = 'half'; } }
      render(); if (S.leaf && !e.metaKey && !e.ctrlKey && !e.shiftKey) scrollToHl(); return;
    }
    else if (d.open) { S.lb = true; }
    else if (d.info) S.info = !S.info;
    else if (d.mapon) S.mapOn = true;
    else if (d.sw) S.mapOn = !S.mapOn;
    else if (d.prov) S.prov = d.prov;
    else if (d.up) { S.path = S.path.slice(0, -1); S.leaf = null; S.spot = null; S.area0 = false; }
    else if (d.zin) { var f = find(S.path).kids[0]; if (f && f.kids) { S.path = S.path.concat(f.id); S.leaf = null; S.spot = null; } }
    else if (d.zout) { S.path = S.path.slice(0, -1); S.leaf = null; S.spot = null; S.area0 = false; }
    else if (d.fit) { S.path = []; S.leaf = null; S.spot = null; S.area0 = false; }
    else if (d.noloc) { S.view = 'place'; S.end = 1; S.path = []; S.leaf = null; }
    else if (d.retry) S.map = 'loading';
    else if (d.settings) S.page = 'settings';
    render();
  });
  /* pins and photos light each other up (no re-render; pure hover and focus) */
  document.addEventListener('mouseover', function (e) { var n = e.target.closest('.gt[data-pin],.pin[data-pin]'); if (n) setHot(n.dataset.pin); });
  document.addEventListener('mouseout', function (e) { if (e.target.closest('.gt[data-pin],.pin[data-pin]')) setHot(S.hot); });
  document.addEventListener('focusin', function (e) { var n = e.target.closest('.gt[data-pin],.pin[data-pin]'); if (n) setHot(n.dataset.pin); });
  document.addEventListener('focusout', function () { setHot(S.hot); });
  /* marquee in the grid (R-098): starts on a tile or a gap after 4 px, selects what the rectangle touches */
  var mq = null;
  document.addEventListener('pointerdown', function (e) {
    var gs = e.target.closest('.gscroll'); if (e.pointerType === 'touch' || e.button !== 0 || !gs || e.target.closest('[data-tick]')) return;
    var r = gs.getBoundingClientRect(); mq = { gs: gs, x: e.clientX, y: e.clientY, sx: gs.scrollLeft, sy: gs.scrollTop, on: false, base: e.shiftKey || e.metaKey || e.ctrlKey ? S.sel.slice() : [], box: null };
  });
  document.addEventListener('pointermove', function (e) {
    if (!mq) return;
    if (!mq.on) { if (Math.hypot(e.clientX - mq.x, e.clientY - mq.y) < 4) return; mq.on = true; mq.box = document.createElement('div'); mq.box.className = 'mq'; mq.gs.appendChild(mq.box); }
    var r = mq.gs.getBoundingClientRect(), x0 = Math.min(mq.x, e.clientX), x1 = Math.max(mq.x, e.clientX), y0 = Math.min(mq.y - (mq.gs.scrollTop - mq.sy), e.clientY), y1 = Math.max(mq.y - (mq.gs.scrollTop - mq.sy), e.clientY);
    mq.box.style.left = (x0 - r.left + mq.gs.scrollLeft) + 'px'; mq.box.style.top = (y0 - r.top + mq.gs.scrollTop) + 'px'; mq.box.style.width = (x1 - x0) + 'px'; mq.box.style.height = (y1 - y0) + 'px';
    var hit = []; mq.gs.querySelectorAll('.gt[data-ph]').forEach(function (g) { var b = g.getBoundingClientRect(), on = b.right > x0 && b.left < x1 && b.bottom > y0 && b.top < y1; g.classList.toggle('sel', on || mq.base.indexOf(g.dataset.ph) >= 0); if (on) hit.push(g.dataset.ph); });
    mq.hit = hit; document.querySelectorAll('.pin').forEach(function (pn) { pn.classList.toggle('hot', !!mq.gs.querySelector('.gt.sel[data-pin="' + pn.dataset.pin + '"]')); });
  });
  document.addEventListener('pointerup', function () { if (!mq) return; var m = mq; mq = null; if (!m.on) return; mqSwallow = true; S.sel = m.base.concat((m.hit || []).filter(function (id) { return m.base.indexOf(id) < 0; })); render(); setTimeout(function () { mqSwallow = false; }, 0); });
  /* phone sheet: drag the grabber or header to snap between collapsed, half and full */
  document.addEventListener('pointerdown', function (e) {
    var h = e.target.closest('.sheet .grabhit,.sheet .gh'); if (!h || e.target.closest('button:not(.grabhit)')) return;
    var sh = h.closest('.sheet'), sp = sh.parentNode, H = sp.getBoundingClientRect().height, y0 = e.clientY, h0 = sh.getBoundingClientRect().height, moved = false;
    var mv = function (ev) { var dy = y0 - ev.clientY; if (Math.abs(dy) > 4) moved = true; if (moved) { sh.style.transition = 'none'; sh.style.height = Math.max(96, Math.min(H, h0 + dy)) + 'px'; } };
    var up = function (ev) { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); if (!moved) return; dragMoved = true; setTimeout(function () { dragMoved = false; }, 0); var cur = sh.getBoundingClientRect().height, vs = [112, H * .52, H], best = 0; vs.forEach(function (v, i) { if (Math.abs(v - cur) < Math.abs(vs[best] - cur)) best = i; }); S.snap = SNAPS[best]; render(); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
  });
  /* resizable divider (desktop) */
  document.addEventListener('pointerdown', function (e) {
    var sp = e.target.closest('[data-sep]'); if (!sp) return; e.preventDefault();
    var W = $('.split').getBoundingClientRect(), mv = function (ev) { S.gw = Math.round(Math.max(320, Math.min(640, W.right - ev.clientX))); $('.split').style.setProperty('--gw', S.gw + 'px'); };
    var up = function () { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); render(); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
  });
  var lkT; function lookupLater() { S.lookup = S.net === 'off' ? 'offline' : 'loading'; clearTimeout(lkT); if (S.net !== 'off') lkT = setTimeout(function () { S.lookup = 'ok'; render(); }, 900); }
  function showLink(u) { var old = $('.toastlink'); if (old) old.remove(); var el = document.createElement('div'); el.className = 'toastlink'; el.setAttribute('role', 'status'); el.innerHTML = esc(t('card.dir_url')) + ': <code>' + esc(u) + '</code>'; document.body.appendChild(el); setTimeout(function () { el.remove(); }, 6000); }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-dir]')) { e.preventDefault(); showLink(e.target.getAttribute('href')); return; }
    var sep = e.target.closest && e.target.closest('[data-sep]');
    if (sep && /^Arrow(Left|Right)$|^Home$|^End$/.test(e.key)) { e.preventDefault(); S.gw = e.key === 'Home' ? 640 : e.key === 'End' ? 320 : Math.max(320, Math.min(640, S.gw + (e.key === 'ArrowLeft' ? 16 : -16))); render(); return; }
    var gb = e.target.closest && e.target.closest('[data-snap]');
    if (gb && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); var i = SNAPS.indexOf(S.snap) + (e.key === 'ArrowUp' ? 1 : -1); S.snap = SNAPS[Math.max(0, Math.min(2, i))]; render(); var g2 = $('[data-snap]'); if (g2) g2.focus(); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && S.view === 'map' && S.mapOn) { e.preventDefault(); ids().forEach(function (id) { if (S.sel.indexOf(id) < 0) S.sel.push(id); }); render(); return; }
    if (e.key === ' ' && e.target.matches && e.target.matches('.gt')) { e.preventDefault(); toggle(e.target.dataset.ph); var f = e.target.dataset.ph; render(); var n = $('[data-ph="' + f + '"]'); if (n) n.focus(); return; }
    if (e.key !== 'Escape') return;
    if (S.lbcard) S.lbcard = false; else if (S.lb) S.lb = false; else if (S.sel.length || S.manual) { S.sel = []; S.manual = false; } else if (S.leaf || S.spot) { S.leaf = null; S.spot = null; } else return; render(); });
  document.addEventListener('change', function (e) {
    var id = e.target.id; if (!id) return;
    if (id === 'd-dev') S.dev = e.target.value; if (id === 'd-lang') { S.lang = e.target.value; localStorage.setItem('lang', S.lang); }
    if (id === 'd-theme') S.theme = e.target.value; if (id === 'd-state') apply(e.target.value); if (id === 'd-rm') S.rm = e.target.checked;
    render();
  });
  apply(STATES[S.state] ? S.state : 'map'); render();
})();

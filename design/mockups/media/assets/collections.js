/* Photo collections mockup (R-078). Throw-away renderer: the numbers, tokens (media.css + collections.css) and strings (i18n.js) are the spec (design/collections-spec.md). */
(function () {
  var $ = C.$, esc = C.esc, t = C.t, pl = C.p;
  var NOW = new Date(2026, 10, 28, 18, 30).getTime();
  var X = {
    plus: '<path d="M12 5v14M5 12h14"/>', pencil: '<path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19z"/><path d="M14 6.5l3.5 3.5"/>',
    grip: '<path d="M5 8h14M5 12h14M5 16h14"/>', sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    camera: '<path d="M4 8.5a2 2 0 0 1 2-2h2l1.3-2h5.4l1.3 2h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.5"/>',
    pin: '<path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0C5.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>', heartf: '<path d="M12 19.5s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.4-7.5 10-7.5 10z" fill="currentColor"/>',
    drive: '<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
  };
  function ic(n, s, cls) { if (X[n]) { s = s || 22; return '<svg class="ic ' + (cls || '') + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + X[n] + '</svg>'; } return C.ic(n, s, cls); }
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  var fmtDate = function (ts) { return new Intl.DateTimeFormat(C.loc, { dateStyle: 'medium' }).format(new Date(ts)); };
  var mb = function (b) { return (b / 1e6).toLocaleString(C.loc, { maximumFractionDigits: 1 }) + ' MB'; };

  /* ---------- sample data ---------- */
  var R = rng(21), ASP = [1.5, 1.5, 1.5, .6667, .75, 1, 1.7778, 1.3333, 2.4, .5625];
  var FOLDERS = ['Photos/2026/11', 'Family/Trips/Kyoto', 'Phone uploads', 'Photos/2026/10', 'School/Events'];
  var POOL = [];
  for (var i = 0; i < 160; i++) POOL.push({ id: 'p' + i, a: ASP[Math.floor(R() * ASP.length)], art: Math.floor(R() * 8), name: 'IMG_' + (2000 + i) + '.jpg', folder: FOLDERS[i % 5], size: Math.round((1.5 + R() * 6) * 1e6), ts: NOW - i * 86400e3 * 2.3, fav: i % 7 === 0, hid: i % 23 === 5 });
  POOL[1].name = 'Autumn walk with a very long descriptive file name that keeps going (edited, final).jpg';
  var ALBUMS = [
    { id: 'a1', name: 'Kyoto, Autumn 2026', n: 86, art: 1, off: 0 }, { id: 'a2', name: 'Family Dinners', n: 42, art: 3, off: 20 },
    { id: 'a3', name: 'Emma’s Birthday Party at the Lake House with the Whole Family and Friends', n: 128, art: 2, off: 40 },
    { id: 'a4', name: '京都之旅', n: 31, art: 6, off: 60 }, { id: 'a5', name: 'School Events', n: 57, art: 4, off: 80 },
    { id: 'a6', name: 'Garden', n: 0, art: 0, off: 0 }, { id: 'a7', name: 'Road Trip 2025', n: 214, art: 5, off: 100 }, { id: 'a8', name: 'Pets', n: 66, art: 7, off: 120 },
    { id: 's1', name: 'Canon EOS R5 in Paris', n: 58, art: 2, off: 10, smart: true, f: { camera: 'Canon EOS R5', place: 'Paris, FR' } },
    { id: 's2', name: 'Favorites of 2025', n: 112, art: 3, off: 30, smart: true, f: { from: '2025-01-01', to: '2025-12-31', fav: true } }
  ];
  var CATS = [['on_this_day', 14, 3], ['screenshots', 212, 4], ['panoramas', 9, 6], ['animated', 5, 7], ['large', 38, 5]];
  var PLACES = [['Paris, FR', 58, 2], ['Kyoto, JP', 86, 1], ['Taipei, TW', 73, 6], ['Shanghai, CN', 41, 4], ['Berlin, DE', 24, 0], ['Lisbon, PT', 12, 3], ['Tokyo, JP', 9, 7]];
  var CAMS = [['iPhone 15 Pro', 1204, 1], ['Canon EOS R5', 340, 2], ['Sony ILCE-7M4', 92, 5], ['Pixel 8', 31, 6]];
  var FOLD = [['Photos/2026/11', 212, 1], ['Family/Trips/Kyoto', 86, 3], ['Phone uploads', 540, 0], ['', 9, 7], ['School/Events', 57, 4]];
  var DRIVE = [{ id: 'f1', name: 'Documents', items: 214, hidden: true }, { id: 'f2', name: 'Scans', parent: 'Documents', items: 64, hidden: false, inh: 'Documents' }, { id: 'f3', name: 'Family', items: 412 }, { id: 'f4', name: 'Phone uploads', items: 540 }, { id: 'f5', name: 'Photos', items: 212 }, { id: 'f6', name: 'School', items: 57 }];
  var DUPS = [
    { size: 4.2e6, items: [[3, 'IMG_2041.jpg', 'Phone uploads', 0], [9, 'IMG_2041 (1).jpg', 'Photos/2026/11', 4], [12, 'IMG_2041-copy.jpg', 'Family/Trips/Kyoto', 11]] },
    { size: 6.8e6, items: [[14, 'Beach day.jpg', 'Family', 2], [22, 'Beach day (1).jpg', 'Photos/2026/10', 6]] },
    { size: 2.9e6, items: [[30, 'Emma birthday cake with a very long name that wraps onto two lines.jpg', 'School/Events', 3], [44, 'IMG_2077.jpg', 'Phone uploads', 9]] },
    { size: 3.4e6, items: [[51, 'Screenshot 2026-09-02.png', 'Phone uploads', 5], [52, 'Screenshot 2026-09-02 (1).png', 'Phone uploads', 5]] }
  ];
  function slice(off, n) { var a = []; for (var k = 0; k < n; k++) a.push(POOL[(off + k) % POOL.length]); return a; }
  function byId(id) { return POOL.filter(function (p) { return p.id === id; })[0]; }
  function artUrl(n) { return C.art(n); }
  function thumb(n) { return 'background-image:' + artUrl(n); }

  /* ---------- state ---------- */
  var S = {
    view: C.q.get('view') || 'albums', state: C.q.get('state') || 'populated', ov: C.q.get('ov') || '',
    mode: 'photos', album: 'a1', cat: { kind: 'category', name: 'screenshots' }, sel: new Set(), manual: false, arr: false, order: null, lift: null,
    menu: null, lb: null, toast: null, fav: {}, keep: {}, fold: 'f1', insp: false, picked: 'none', pickerSel: 3, newName: '', more: 12, expand: {}, smart: null, hid: {}
  };
  var VIEWS = ['albums', 'album', 'album-smart', 'explore', 'cat', 'favorites', 'hidden', 'library', 'duplicates', 'largest', 'folder', 'settings'];
  if (S.view === 'album-smart') { S.view = 'album'; S.album = 's1'; }
  if (S.view === 'folder' || S.view === 'settings') S.mode = 'drive';
  var bp = 'desktop', stage, root, walls = {};
  function album(id) { return ALBUMS.filter(function (a) { return a.id === id; })[0]; }
  function curAlbum() { return album(S.album); }
  function isFav(p) { return S.fav[p.id] === undefined ? p.fav : S.fav[p.id]; }
  function isHid(p) { return S.hid[p.id] === undefined ? p.hid : S.hid[p.id]; }

  /* ---------- shell ---------- */
  function href(file, extra) { var q = new URLSearchParams(location.search); q.delete('view'); q.delete('ov'); q.delete('state'); (extra || '') && extra.split('&').forEach(function (kv) { var p = kv.split('='); q.set(p[0], p[1]); }); return file + '?' + q.toString(); }
  function sidebar() {
    var drive = S.mode === 'drive', v = S.view, h = '<div class="brand"><span class="logo">' + ic('folder', 18) + '</span><span>Cloud Home</span></div>';
    h += '<div class="mode" role="group" aria-label="' + t('mode.label') + '"><button data-go="drive" aria-pressed="' + drive + '">' + ic('folder', 16) + '<span>' + t('mode.drive') + '</span></button><button data-go="photos-mode" aria-pressed="' + !drive + '">' + ic('photo', 16) + '<span>' + t('mode.photos') + '</span></button></div><nav aria-label="' + t('nav.main') + '" style="display:grid;gap:2px">';
    function it(k, i, l, cur) { return '<button class="navi" data-go="' + k + '"' + (cur ? ' aria-current="page"' : '') + '>' + ic(i, 22) + '<span>' + l + '</span></button>'; }
    if (drive) h += it('folder', 'folder', t('nav.files'), v === 'folder') + it('x', 'shared', t('nav.shared')) + it('x', 'trash', t('nav.trash')) + it('settings', 'settings', t('nav.settings'), v === 'settings');
    else h += it('photos', 'photo', t('nav.photos')) + it('albums', 'albums', t('nav.albums'), v === 'albums' || v === 'album') + it('explore', 'explore', t('nav.explore'), v === 'explore' || v === 'cat') + '<div class="navi-h">' + t('nav.library') + '</div>' +
      it('favorites', 'heart', t('nav.favorites'), v === 'favorites') + it('hidden', 'hidden', t('nav.hidden'), v === 'hidden') + it('duplicates', 'copy', t('nav.duplicates'), v === 'duplicates') + it('largest', 'expand', t('nav.largest'), v === 'largest') + '<div class="navi-h"></div>' + it('settings-photos', 'settings', t('nav.photo_settings'), false);
    return h + '</nav><div class="side-sp"></div><div class="side-card"><div class="small">38.2 GB / 1 TB</div><div class="meter"><i></i></div></div>';
  }
  function tabs() {
    var drive = S.mode === 'drive', v = S.view;
    var d = drive ? [['folder', 'folder', t('nav.files'), v === 'folder'], ['photos-mode', 'photo', t('nav.photos')], ['x', 'shared', t('nav.shared')], ['x', 'trash', t('nav.trash')], ['settings', 'settings', t('nav.settings'), v === 'settings']]
      : [['photos', 'photo', t('nav.photos')], ['albums', 'albums', t('nav.albums'), v === 'albums' || v === 'album'], ['explore', 'explore', t('nav.explore'), v === 'explore' || v === 'cat'], ['library', 'library', t('nav.library'), /library|favorites|hidden|duplicates|largest/.test(v)], ['drive', 'folder', t('mode.drive')]];
    return d.map(function (x) { return '<button data-go="' + x[0] + '"' + (x[3] ? ' aria-current="page"' : '') + '>' + ic(x[1], 24) + '<span class="lbl">' + x[2] + '</span></button>'; }).join('');
  }

  /* ---------- toolbars ---------- */
  var off = function () { return S.state === 'offline'; };
  function abtn(act, icon, label, o) { o = o || {}; return '<button class="abtn' + (o.danger ? ' danger' : '') + '" data-act="' + act + '"' + (o.dis ? ' disabled' : '') + ' aria-label="' + esc(label) + '" title="' + esc(label) + '">' + ic(icon, 18) + '<span>' + label + '</span></button>'; }
  function selActions() {
    var v = S.view, n = S.sel.size, dis = !n || off(), a = '';
    a += abtn('addto', 'albums', t('al.add_to'), { dis: dis });
    if (v !== 'hidden') a += abtn('fav', 'heart', t(v === 'favorites' ? 'fav.remove' : 'fav.add'), { dis: dis });
    a += abtn('hide', v === 'hidden' ? 'eye' : 'hidden', t(v === 'hidden' ? 'hid.unhide' : 'hid.hide'), { dis: dis });
    if (v === 'album' && !curAlbum().smart) a += abtn('removefrom', 'minus', t('al.remove'), { dis: dis });
    return a + abtn('trash', 'trash', t('ph.trash'), { danger: true, dis: dis });
  }
  function selBar() {
    var n = S.sel.size;
    if (bp === 'phone') return '<div class="bar sel"><h1 aria-live="polite" style="font-size:17px">' + (n ? t('ph.selected', { n: n }) : t('ph.select')) + '</h1><span class="gap"></span><button class="btn plain" data-act="done">' + t('ph.done') + '</button></div>';
    return '<div class="bar sel"><button class="ibtn" data-act="done" aria-label="' + t('ph.deselect') + '">' + ic('x', 20) + '</button><h1 aria-live="polite">' + (n ? t('ph.selected', { n: n }) : t('ph.select')) + '</h1><span class="gap"></span>' + selActions() + '</div>';
  }
  function floatbar() {
    var on = S.sel.size > 0 || S.manual, v = S.view, n = S.sel.size, dis = (!n || off()) ? ' disabled' : '';
    function fb(act, icon, label, cls) { return '<button data-act="' + act + '"' + dis + (cls ? ' class="' + cls + '"' : '') + '>' + ic(icon, 22) + '<span>' + label + '</span></button>'; }
    return '<div class="floatbar' + (on ? ' on' : '') + '" role="toolbar" aria-label="' + t('ph.selected', { n: n }) + '">' + fb('addto', 'albums', t('al.add_to')) + (v !== 'hidden' ? fb('fav', 'heart', t(v === 'favorites' ? 'fav.remove' : 'fav.add')) : '') + fb('hide', v === 'hidden' ? 'eye' : 'hidden', t(v === 'hidden' ? 'hid.unhide' : 'hid.hide')) + (v === 'album' && !curAlbum().smart ? fb('removefrom', 'minus', t('al.remove')) : '') + fb('trash', 'trash', t('ph.trash'), 'danger') + '</div>';
  }
  function crumb(label, go) { return '<button class="crumb" data-go="' + go + '">' + ic('chevL', 20) + '<span>' + label + '</span></button>'; }
  function bar() {
    var v = S.view, sel = S.sel.size > 0 || S.manual, ph = bp === 'phone', o = off();
    if (S.mode === 'photos' && sel && /album|cat|favorites|hidden/.test(v) && !S.arr) return selBar();
    var title = function (k) { return '<h1>' + k + '</h1>'; }, selBtn = '<button class="btn plain" data-act="select"' + (o && 0 ? ' disabled' : '') + '>' + t('ph.select') + '</button>';
    if (v === 'albums') return '<div class="bar">' + title(t('nav.albums')) + '<span class="sp"></span>' + (ph ? '<button class="ibtn" data-act="newmenu" aria-label="' + t('co.new') + '" aria-haspopup="menu"' + (o ? ' disabled' : '') + '>' + ic('plus', 22) + '</button>' : '<button class="btn primary" data-act="newmenu" aria-haspopup="menu"' + (o ? ' disabled' : '') + '>' + ic('plus', 16) + '<span>' + t('co.new') + '</span>' + ic('chevD', 14) + '</button>') + '</div>';
    if (v === 'album') {
      var a = curAlbum();
      if (S.arr) return '<div class="bar">' + crumb(t('nav.albums'), 'albums') + '<span class="sp"></span><button class="btn primary" data-act="arrdone">' + t('ph.done') + '</button></div>';
      if (ph) return '<div class="bar">' + crumb(t('nav.albums'), 'albums') + '<span class="sp"></span>' + (a.smart ? '' : '<button class="ibtn" data-act="pickphotos" aria-label="' + t('al.add_photos') + '"' + (o ? ' disabled' : '') + '>' + ic('plus', 22) + '</button>') + '<button class="ibtn" data-act="albummenu" aria-label="' + t('lb.more') + '" aria-haspopup="menu">' + ic('more', 22) + '</button></div>';
      return '<div class="bar">' + crumb(t('nav.albums'), 'albums') + '<span class="sp"></span>' + (a.smart ? '' : '<button class="btn tint" data-act="pickphotos"' + (o ? ' disabled' : '') + '>' + ic('plus', 16) + '<span>' + t('al.add_photos') + '</span></button>' + (a.n > 1 ? '<button class="btn plain" data-act="arrange"' + (o ? ' disabled' : '') + '>' + t('al.arrange') + '</button>' : '')) + (a.n ? selBtn : '') + '<button class="ibtn" data-act="albummenu" aria-label="' + t('lb.more') + '" aria-haspopup="menu">' + ic('more', 22) + '</button></div>';
    }
    if (v === 'explore') return '<div class="bar">' + title(t('nav.explore')) + '</div>';
    if (v === 'cat') return '<div class="bar">' + crumb(t('nav.explore'), 'explore') + '<span class="sp"></span>' + (S.state === 'populated' ? selBtn : '') + '</div>';
    if (v === 'favorites' || v === 'hidden') return '<div class="bar">' + (ph ? crumb(t('nav.library'), 'library') : title(t('nav.' + v))) + '<span class="sp"></span>' + (S.state === 'populated' || o ? selBtn : '') + '</div>';
    if (v === 'duplicates' || v === 'largest') return '<div class="bar">' + (ph ? crumb(t('nav.library'), 'library') : title(t('nav.' + v))) + '<span class="sp"></span>' + (v === 'duplicates' && S.state === 'populated' ? '<button class="btn tint" data-act="cleanall"' + (o ? ' disabled' : '') + '>' + t('du.clean_all') + '</button>' : '') + '</div>';
    if (v === 'library') return '<div class="bar">' + title(t('nav.library')) + '</div>';
    if (v === 'folder') return '<div class="bar">' + title(t('nav.files')) + '</div>';
    if (v === 'settings') return '<div class="bar">' + title(t('nav.settings')) + '</div>';
    return '<div class="bar"></div>';
  }

  /* ---------- states ---------- */
  function stateBlock(icon, title, text, btn, warn) {
    return '<div class="state" role="' + (warn ? 'alert' : 'status') + '"><div class="tile' + (warn ? ' warn' : '') + '">' + ic(icon, 44) + '</div><h2>' + title + '</h2><p>' + text + '</p>' + (btn || '') + '</div>';
  }
  function retryBtn() { return '<button class="btn primary" data-act="retry">' + ic('refresh', 16) + '<span>' + t('retry') + '</span></button>'; }
  function skWall() { var h = '<div class="skgrid" aria-hidden="true">'; for (var k = 0; k < 18; k++) h += '<div class="sk-tile"></div>'; return h + '</div>'; }
  function head(titleHtml, sub, rowHtml) { return '<div class="dhead"><h1>' + titleHtml + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + (rowHtml ? '<div class="row">' + rowHtml + '</div>' : '') + '</div>'; }
  function strip() { return off() ? '<div class="strip" role="status">' + ic('wifioff', 16) + '<span>' + (S.view === 'albums' || S.view === 'album' ? t('al.offline') : t('ph.offline')) + '</span></div>' : ''; }

  /* ---------- album grid ---------- */
  function card(a) {
    var cover = a.n ? thumb(a.art) : '';
    return '<div class="acard-w" style="position:relative"><button class="acard" data-album="' + a.id + '"><div class="stk"><div class="cv" style="' + cover + '">' + (a.n ? '' : ic('photo', 40)) + (a.smart ? '<span class="badge">' + ic('sliders', 14) + t('al.smart_badge') + '</span>' : '') + '</div></div><div class="nm">' + esc(a.name) + '</div><div class="ct">' + pl('ph.count', a.n) + '</div></button><button class="more" data-act="cardmenu" data-id="' + a.id + '" aria-label="' + esc(t('lb.more') + ': ' + a.name) + '" aria-haspopup="menu"' + (off() ? ' disabled' : '') + '>' + ic('more', 18) + '</button></div>';
  }
  function albumsView() {
    var st = S.state;
    if (st === 'loading') { var k = '<div class="agrid" aria-hidden="true">'; for (var i = 0; i < 8; i++) k += '<div class="sk-card"><div class="a"></div><div class="l"></div><div class="l s"></div></div>'; return '<div class="cwrap"><div class="dhead"><div class="sk-title" style="height:34px;width:200px"></div></div>' + k + '</div></div><span class="sr" role="status">' + t('al.loading') + '</span>'; }
    if (st === 'error') return '<div class="cwrap">' + stateBlock('alert', t('al.error_title'), t('al.error_text'), retryBtn(), true) + '</div>';
    if (st === 'empty') return '<div class="cwrap">' + stateBlock('albums', t('al.empty_title'), t('al.empty_text'), '<button class="btn primary" data-act="newalbum">' + ic('plus', 16) + '<span>' + t('al.new') + '</span></button>') + '</div>';
    var man = ALBUMS.filter(function (a) { return !a.smart; }), sm = ALBUMS.filter(function (a) { return a.smart; });
    return '<div class="cwrap">' + (bp === 'phone' ? head(t('nav.albums')) : '') + '<section class="sec" style="margin-top:' + (bp === 'phone' ? 8 : 24) + 'px" aria-labelledby="h-my"><div class="sec-h"><h2 id="h-my">' + t('al.mine') + '</h2></div><div class="agrid">' + man.map(card).join('') + '</div></section>' +
      '<section class="sec" aria-labelledby="h-sm"><div class="sec-h"><h2 id="h-sm">' + t('al.smart') + '</h2></div><div class="agrid">' + sm.map(card).join('') + '</div></section></div>';
  }

  /* ---------- gallery wall (album / category / favorites / hidden) ---------- */
  function wallItems() {
    var v = S.view;
    if (v === 'album') { var a = curAlbum(); var l = slice(a.off, Math.min(a.n, 60)); if (S.order) l = S.order.map(byId); return l; }
    if (v === 'favorites') return POOL.filter(isFav).slice(0, 40);
    if (v === 'hidden') return POOL.filter(isHid).slice(0, 14);
    return slice({ screenshots: 30, on_this_day: 5, panoramas: 70, animated: 12, large: 90 }[S.cat.name] || 0, 40);
  }
  function wallHtml(items) {
    var key = S.view; walls[key] = items; return '<div class="gwall' + (S.arr ? ' arr' : '') + ((S.sel.size || S.manual) ? ' sel-mode' : '') + '" data-wall="' + key + '" role="listbox" aria-multiselectable="true" aria-label="' + esc(wallTitle()) + '"></div>';
  }
  function wallTitle() { var v = S.view; return v === 'album' ? curAlbum().name : v === 'cat' ? catName() : t('nav.' + v); }
  function layoutWall(el) {
    var items = walls[el.dataset.wall], W = el.clientWidth, ph = bp === 'phone', x0 = ph ? 0 : 20, gap = ph ? 2 : 4, th = ph ? 120 : bp === 'tablet' ? 176 : 200, iw = W - 2 * x0, y = 0, pos = [], row = [], sum = 0;
    if (S.arr) {
      var cols = ph ? 3 : bp === 'tablet' ? 5 : 6, s = (iw - gap * 2 * (cols - 1)) / cols; items.forEach(function (p, i) { pos.push({ x: x0 + (i % cols) * (s + gap * 2), y: Math.floor(i / cols) * (s + gap * 2), w: s, h: s }); }); y = Math.ceil(items.length / cols) * (s + gap * 2);
    } else {
      var flush = function (last) { if (!row.length) return; var g = gap * (row.length - 1), sc = (iw - g) / (sum * th), h = th * sc; if (last && sc > 1.35) h = th; var x = x0; row.forEach(function (p) { pos.push({ x: x, y: y, w: p.a * h, h: h }); x += p.a * h + gap; }); y += h + gap; row = []; sum = 0; };
      items.forEach(function (p) { row.push(p); sum += p.a; if (sum * th + gap * (row.length - 1) >= iw) flush(false); }); flush(true);
    }
    el.style.height = (y + 8) + 'px'; var h = '', v = S.view, cov = v === 'album' ? curAlbum().cover : null;
    items.forEach(function (p, i) {
      var q = pos[i], on = S.sel.has(p.id), fv = isFav(p) && v !== 'favorites', hd = isHid(p) && v !== 'hidden';
      h += '<div class="ph' + (on ? ' on' : '') + (S.lift === p.id ? ' lift' : '') + '" role="option" aria-selected="' + on + '" tabindex="' + (i === 0 ? 0 : -1) + '" data-id="' + p.id + '" data-i="' + i + '"' + (S.arr ? ' draggable="true"' : '') + ' aria-label="' + esc(p.name + ', ' + fmtDate(p.ts) + (fv ? ', ' + t('nav.favorites') : '') + (hd ? ', ' + t('nav.hidden') : '')) + '" style="' + thumb(p.art + 3) + ';left:' + q.x + 'px;top:' + q.y + 'px;width:' + q.w + 'px;height:' + q.h + 'px;border-radius:' + (ph ? 0 : 4) + 'px">' +
        '<button class="tk" tabindex="-1" aria-label="' + esc(t('ph.select_photo', { name: p.name })) + '">' + ic('check', 14) + '</button>' + (fv ? '<span class="fv">' + ic('heartf', 16) + '</span>' : '') + (hd ? '<span class="hd" aria-hidden="true">' + ic('hidden', 16) + '</span>' : '') + (cov === p.id ? '<span class="cvr">' + t('al.cover') + '</span>' : '') +
        (S.arr ? '<div class="gr" aria-hidden="true"><span>' + ic('grip', 14) + '</span><em>' + (i + 1) + '</em></div>' : '') + '</div>';
    });
    el.innerHTML = h;
  }
  function galleryPage(headHtml, empty) {
    if (S.state === 'loading') return '<div class="cwrap">' + headHtml.skel + skWall() + '</div></div><span class="sr" role="status">' + t('ph.loading_grid') + '</span>';
    if (S.state === 'error') return '<div class="cwrap">' + headHtml.h + stateBlock('alert', t('coll.error_title'), t('coll.error_text'), retryBtn(), true) + '</div>';
    if (S.state === 'empty') return '<div class="cwrap">' + headHtml.h + empty + '</div>';
    var items = wallItems();
    return '<div class="cwrap">' + headHtml.h + (S.arr ? '<div class="hint-bar" role="note">' + ic('info', 18) + '<span>' + t('al.arrange_hint') + '</span></div>' : '') + '</div>' + wallHtml(items) + '<div class="srv" id="live" aria-live="assertive"></div>';
  }
  function dateRange(a) { return a.n ? fmtDate(NOW - (a.off + a.n * 0.9) * 86400e3) + t('ph.range_sep') + fmtDate(NOW - a.off * 86400e3) : ''; }
  function albumView() {
    var a = curAlbum(), sub = pl('ph.count', a.n) + (a.n ? ' · ' + dateRange(a) : '') + (a.smart ? ' · ' + t('sm.updates') : '');
    var h = head(esc(a.name), a.smart ? t('sm.cant_edit') : '', ''), sk = '<div class="dhead"><div class="sk-title" style="height:34px;width:240px"></div></div>';
    var h2 = '<div class="dhead"><h1>' + esc(a.name) + '</h1><p>' + sub + '</p>' + (a.smart ? '<div class="row"><button class="btn tint" data-act="editsmart"' + (off() ? ' disabled' : '') + '>' + ic('sliders', 16) + '<span>' + t('sm.edit') + '</span></button></div>' : '') + '</div>';
    var empty = stateBlock('photo', a.smart ? t('sm.matches_none') : t('al.empty_album_title'), a.smart ? '' : t('al.empty_album_text'), a.smart ? '' : '<button class="btn primary" data-act="pickphotos">' + ic('plus', 16) + '<span>' + t('al.add_photos') + '</span></button>');
    if (S.state === 'populated' && !a.n) return '<div class="cwrap">' + h2 + empty + '</div>';
    return galleryPage({ h: h2, skel: sk }, empty);
  }
  function catName() { var c = S.cat; return c.kind === 'category' ? t('cat.' + c.name) : c.name || t('ex.top_level'); }
  function catView() {
    var c = S.cat, sub = c.kind === 'category' ? t('cat.hint.' + c.name) : '';
    var cnt = pl('ph.count', 40), h = '<div class="dhead"><h1>' + esc(catName()) + '</h1><p>' + (sub ? sub + ' · ' : '') + cnt + '</p><div class="row"><button class="btn tint" data-act="savesmart"' + (off() ? ' disabled' : '') + '>' + ic('sliders', 16) + '<span>' + t('ex.save_smart') + '</span></button></div></div>';
    return galleryPage({ h: h, skel: '<div class="dhead"><div class="sk-title" style="height:34px;width:220px"></div></div>' }, stateBlock('photo', t('coll.empty_title'), '', ''));
  }
  function favView() {
    var h = head(t('nav.favorites'), pl('ph.count', POOL.filter(isFav).length)), sk = '<div class="dhead"><div class="sk-title" style="height:34px;width:200px"></div></div>';
    return galleryPage({ h: bp === 'phone' ? h : '', skel: bp === 'phone' ? sk : '' }, stateBlock('heart', t('fav.empty_title'), t('fav.empty_text'), ''));
  }
  function hidView() {
    var note = '<div class="hint-bar warn" role="note">' + ic('hidden', 18) + '<span>' + t('hid.note') + '</span></div>';
    var h = (bp === 'phone' ? head(t('nav.hidden'), '') : '<div style="height:16px"></div>') + note;
    return galleryPage({ h: h, skel: '' }, stateBlock('hidden', t('hid.empty_title'), t('hid.empty_text'), ''));
  }

  /* ---------- explore ---------- */
  function xtile(label, count, art, data) { return '<button class="xt" data-x="' + esc(data) + '" style="' + thumb(art + 2) + '"><span class="tx"><b>' + esc(label) + '</b><span>' + pl('ph.count', count) + '</span></span></button>'; }
  function exploreView() {
    var st = S.state, ph = bp === 'phone';
    if (st === 'loading') { var sk = ''; ['cat', '', ''].forEach(function (c) { sk += '<div class="sec"><div class="sk-title"></div><div class="xgrid ' + c + '">'; for (var i = 0; i < (c ? 4 : 6); i++) sk += '<div class="sk-tile"></div>'; sk += '</div></div>'; }); return '<div class="cwrap" aria-hidden="true">' + sk + '</div></div><span class="sr" role="status">' + t('ex.loading') + '</span>'; }
    if (st === 'error') return '<div class="cwrap">' + stateBlock('alert', t('ex.error_title'), t('coll.error_text'), retryBtn(), true) + '</div>';
    if (st === 'empty') return '<div class="cwrap">' + stateBlock('explore', t('ex.empty_title'), t('ex.empty_text'), '') + '</div>';
    function sec(id, title, list, tile, cls, cap, rowMode) {
      var all = S.expand[id], limit = ph ? 99 : (cls === 'cat' ? 99 : 6), shown = all ? list : list.slice(0, limit);
      return '<section class="sec" aria-labelledby="h-' + id + '"><div class="sec-h"><h2 id="h-' + id + '">' + title + '</h2><span class="gap"></span>' + (!ph && list.length > limit ? '<button class="btn plain" data-act="expand" data-id="' + id + '">' + t(all ? 'ex.show_less' : 'ex.see_all') + '</button>' : '') + '</div>' +
        (rowMode ? '<div class="xlist">' + shown.map(tile).join('') + '</div>' : '<div class="xgrid ' + cls + '">' + shown.map(tile).join('') + '</div>') + (cap ? '<p class="note">' + cap + '</p>' : '') + '</section>';
    }
    return '<div class="cwrap">' + (ph ? head(t('nav.explore')) : '<div style="height:8px"></div>') + (S.ov === 'scanning' ? '<div class="hint-bar" role="status" style="margin-top:16px">' + ic('info', 18) + '<span>' + t('ex.scanning') + '</span></div>' : '') +
      sec('cat', t('ex.categories'), CATS, function (c) { return xtile(t('cat.' + c[0]), c[1], c[2], 'category|' + c[0]); }, 'cat') +
      sec('pl', t('ex.places'), PLACES, function (c) { return xtile(c[0], c[1], c[2], 'place|' + c[0]); }, '', t('ex.places_note')) +
      sec('cm', t('ex.cameras'), CAMS, function (c) { return xtile(c[0], c[1], c[2], 'camera|' + c[0]); }, '') +
      sec('fd', t('ex.folders'), FOLD, function (c) { var nm = c[0] ? c[0].split('/').pop() : t('ex.top_level'); return '<button class="xrow" data-x="folder|' + esc(c[0]) + '"><span class="th" style="' + thumb(c[2] + 2) + '"></span><span class="nm">' + esc(nm) + (c[0].indexOf('/') > 0 ? '<small>' + esc(c[0]) + '</small>' : '') + '</span><span class="c num">' + c[1].toLocaleString(C.loc) + '</span>' + ic('chevR', 16, 'chev') + '</button>'; }, '', '', true) + '</div>';
  }

  /* ---------- library ---------- */
  function libraryView() {
    function row(go, icon, label, v) { return '<button class="lrow" data-go="' + go + '"><span class="gi">' + ic(icon, 18) + '</span><span class="nm">' + label + '</span><span class="v num">' + (v || '') + '</span>' + ic('chevR', 16, 'chev') + '</button>'; }
    return '<div class="cwrap">' + head(t('nav.library')) + '<div class="lgroup">' + row('favorites', 'heart', t('nav.favorites'), POOL.filter(isFav).length) + row('hidden', 'hidden', t('nav.hidden'), POOL.filter(isHid).length) + '</div><div class="flabel" style="margin:22px 0 0 4px">' + t('lib.cleanup') + '</div><div class="lgroup" style="margin-top:6px">' + row('duplicates', 'copy', t('nav.duplicates'), 4) + row('largest', 'expand', t('nav.largest')) + '</div><div class="lgroup">' + row('settings-photos', 'settings', t('nav.photo_settings')) + '</div></div>';
  }

  /* ---------- duplicates, largest ---------- */
  function skRows() { var h = '<div class="lrows" aria-hidden="true">'; for (var i = 0; i < 7; i++) h += '<div class="sk-row"><i></i><u><b></b><s></s></u></div>'; return h + '</div>'; }
  function dupTotals() { var g = DUPS.length, n = 0, w = 0; DUPS.forEach(function (d) { n += d.items.length - 1; w += d.size * (d.items.length - 1); }); return { g: g, n: n, w: w }; }
  function dupView() {
    var st = S.state, tt = dupTotals();
    var h = '<div class="dhead">' + (bp === 'phone' ? '<h1>' + t('nav.duplicates') + '</h1>' : '') + '<p>' + t('du.intro') + '</p></div>';
    if (st === 'loading') return '<div class="cwrap">' + h + skRows() + '</div></div><span class="sr" role="status">' + t('du.loading') + '</span>';
    if (st === 'error') return '<div class="cwrap">' + stateBlock('alert', t('du.error_title'), t('coll.error_text'), retryBtn(), true) + '</div>';
    if (st === 'empty') return '<div class="cwrap">' + stateBlock('copy', t('du.empty_title'), t('du.empty_text'), '') + '</div>';
    var out = '<div class="cwrap">' + h + '<div class="chip-ok" style="color:var(--text);font-size:15px;font-weight:600" aria-live="polite">' + pl('du.summary', tt.g, { size: mb(tt.w) }) + '</div>';
    DUPS.forEach(function (d, gi) {
      var keep = S.keep[gi] === undefined ? 0 : S.keep[gi], others = d.items.length - 1;
      out += '<section class="dgroup" aria-label="' + esc(t('du.group', { n: d.items.length, size: mb(d.size) })) + '"><div class="gh"><b>' + t('du.group', { n: d.items.length, size: mb(d.size) }) + '</b><button class="btn tint" data-act="cleangroup" data-g="' + gi + '"' + (off() ? ' disabled' : '') + '>' + pl('du.clean_group', others) + '</button></div><div class="dopts" role="radiogroup" aria-label="' + t('du.keep') + '">';
      d.items.forEach(function (it, k) { out += '<button class="dopt" role="radio" aria-checked="' + (keep === k) + '" aria-label="' + esc(t('du.keep_pick', { name: it[1] })) + '" data-keep="' + gi + '|' + k + '"><div class="im" style="' + thumb(it[0]) + '">' + (k === 0 ? '<span class="tag">' + t('du.oldest') + '</span>' : '') + '<span class="rd">' + ic('check', 14) + '</span></div><div class="nm">' + esc(it[1]) + '</div><div class="sub">' + esc(it[2]) + '<br>' + fmtDate(NOW - it[3] * 86400e3 * 30) + '</div></button>'; });
      out += '</div></section>';
    });
    return out + '<p class="note" style="margin-top:20px">' + t('du.cap') + '</p></div>';
  }
  function largestView() {
    var st = S.state, h = '<div class="dhead">' + (bp === 'phone' ? '<h1>' + t('nav.largest') + '</h1>' : '') + '<p>' + t('lg.intro') + '</p></div>';
    if (st === 'loading') return '<div class="cwrap">' + h + skRows() + '</div></div><span class="sr" role="status">' + t('lg.loading') + '</span>';
    if (st === 'error') return '<div class="cwrap">' + stateBlock('alert', t('coll.error_title'), t('coll.error_text'), retryBtn(), true) + '</div>';
    if (st === 'empty') return '<div class="cwrap">' + stateBlock('photo', t('ph.empty_title'), t('ph.empty_text'), '') + '</div>';
    var rows = '', max = 48e6;
    for (var k = 0; k < S.more; k++) { var p = POOL[(k * 3 + 2) % POOL.length], sz = max * Math.pow(.93, k); rows += '<div class="lr"><span class="th" style="' + thumb(p.art + 3) + '"></span><div class="mid"><b class="trunc">' + esc(p.name) + '</b><span class="trunc">' + esc(p.folder) + ' · ' + fmtDate(p.ts) + '</span><div class="bar2"><i style="width:' + Math.round(sz / max * 100) + '%"></i></div></div><span class="sz">' + mb(sz) + '</span><button class="ibtn" data-act="rowmenu" data-id="' + p.id + '" aria-label="' + esc(t('lb.more') + ': ' + p.name) + '" aria-haspopup="menu">' + ic('more', 20) + '</button></div>'; }
    return '<div class="cwrap">' + h + '<div class="lrows">' + rows + '</div>' + (S.more < 50 ? '<div style="margin-top:12px"><button class="btn tint" data-act="showmore">' + t('lg.show_more') + '</button></div>' : '') + '</div>';
  }

  /* ---------- Drive: folder inspector, settings ---------- */
  function sw(on, act, label, extra) { return '<button class="sw" role="switch" aria-checked="' + on + '" aria-label="' + esc(label) + '" data-act="' + act + '"' + (extra || '') + '></button>'; }
  function folderView() {
    var f = DRIVE.filter(function (x) { return x.id === S.fold; })[0], inspOpen = bp === 'desktop' || S.insp;
    var list = '<div class="flist" role="listbox" aria-label="' + t('nav.files') + '"><div class="dhead"><p style="font-size:13px">' + t('mode.drive') + ' / ' + (f.parent ? esc(f.parent) : '') + '</p></div>' + DRIVE.map(function (d) {
      var hid = d.hidden || d.inh; return '<div style="position:relative"><button class="frow" role="option" data-fold="' + d.id + '" aria-selected="' + (S.fold === d.id) + '" style="' + (d.parent ? 'padding-left:38px' : '') + '"><svg class="fi" viewBox="0 0 30 24" aria-hidden="true"><path d="M1 4a3 3 0 0 1 3-3h6l3 3h13a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3z" fill="currentColor"/></svg><span class="nm">' + esc(d.name) + '<small>' + (d.parent ? esc(d.parent) + ' · ' : '') + d.items + '</small></span>' + (hid ? '<span class="eb" title="' + esc(t('fh.title')) + '">' + ic('hidden', 16) + (bp === 'desktop' ? '<span>' + t('fh.title') + '</span>' : '<span class="sr">' + t('fh.title') + '</span>') + '</span>' : '') + '<span style="width:34px"></span></button><button class="ibtn" style="position:absolute;right:6px;top:8px" data-act="foldmenu" data-id="' + d.id + '" aria-label="' + esc(t('lb.more') + ': ' + d.name) + '" aria-haspopup="menu">' + ic('more', 20) + '</button></div>';
    }).join('') + '</div>';
    function insp() {
      var hid = f.hidden, err = S.ov === 'foldererr';
      return '<aside class="insp' + (bp !== 'desktop' ? ' sheet-like' : '') + '" aria-label="' + t('fh.info') + '"><div class="tools"><button class="btn primary done-btn" data-act="closeinsp">' + t('ph.done') + '</button></div><div class="big"><svg class="fi" viewBox="0 0 30 24" aria-hidden="true"><path d="M1 4a3 3 0 0 1 3-3h6l3 3h13a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3z" fill="currentColor"/></svg><b>' + esc(f.name) + '</b><span>' + f.items + '</span></div>' +
        '<div><h3>' + t('nav.photos') + '</h3><div class="scard"><div class="srow"><div class="lb" id="fhl">' + t('fh.title') + '</div>' + sw(hid, 'foldsw', t('fh.title'), ' aria-describedby="fhc"') + '</div></div><p class="cap" id="fhc">' + t('fh.caption') + '</p>' +
        (f.inh && !hid ? '<p class="cap" style="display:flex;gap:6px;align-items:center;color:var(--text)">' + ic('hidden', 14) + t('fh.inherited', { name: f.inh }) + '</p>' : '') + (err ? '<div class="ferr" role="alert">' + ic('alert', 14) + t('fh.fail') + '</div>' : '') + '</div></aside>';
    }
    return '<div class="dsplit">' + list + (inspOpen ? insp() : '') + '</div>';
  }
  function settingsView() {
    var by = S.ov === 'bymonth' || S.byMonth, path = by ? 'Photos/2026/11' : 'Photos';
    return '<div class="cpage"><div class="cwrap"><div class="dhead"><h1>' + t('st.photos') + '</h1></div><div class="sp-wrap"><div class="flabel">' + t('st.upload_sec') + '</div><div class="scard"><div class="srow"><div class="lb">' + t('st.upload_folder') + '</div><span style="color:var(--text-2)">' + t('st.upload_folder_val') + '</span></div>' +
      '<div class="srow"><div class="lb" id="bml">' + t('st.by_month') + '<small>' + t('st.by_month_hint', { path: '<b>' + path + '/IMG_2041.jpg</b>' }).replace(/<b>(.*?)<\/b>/, function (m, p) { return '<span class="num" style="color:var(--text)">' + esc(p) + '</span>'; }) + '</small></div>' + sw(!!by, 'bymonth', t('st.by_month')) + '</div></div>' +
      '<p class="cap" style="margin:8px 6px 0">' + t('st.upload_folder_hint') + '</p><div style="margin:12px 4px;display:flex;gap:12px;align-items:center"><button class="btn tint" data-go="folder">' + ic('folder', 16) + '<span>' + t('st.show_in_drive') + '</span></button>' + (S.saved ? '<span class="chip-ok" role="status">' + ic('check', 14) + t('st.saved') + '</span>' : '') + (S.ov === 'seterr' ? '<span class="ferr" role="alert" style="margin:0">' + ic('alert', 14) + t('st.fail') + '</span>' : '') + '</div></div></div></div>';
  }

  /* ---------- overlays ---------- */
  function dlg(inner, acts, cls) { return '<div class="scrim" data-act="scrim"><div class="dlg ' + (cls || '') + '" role="alertdialog" aria-modal="true" aria-labelledby="dt">' + inner + '<div class="acts' + (acts.col ? ' col' : '') + '">' + acts.html + '</div></div></div>'; }
  function overlay() {
    var k = S.ov, ph = bp === 'phone', a = curAlbum();
    if (k === 'newalbum' || k === 'newalbum_err') {
      var err = k === 'newalbum_err';
      return dlg('<div class="bd"><h2 id="dt">' + t('al.new') + '</h2>' + (S.pickerFromSel ? '<p>' + pl('al.create_with_sel', S.pickerFromSel) + '</p>' : '') + '<div class="fld"><input class="inp" id="nm" placeholder="' + esc(t('al.name_ph')) + '" aria-label="' + t('al.name') + '" value="' + esc(S.newName) + '"' + (err ? ' aria-invalid="true" aria-describedby="nme"' : '') + ' autocomplete="off">' + (err ? '<div class="ferr" id="nme" role="alert">' + ic('alert', 14) + t('al.name_required') + '</div>' : '') + '</div></div>', { html: '<button data-act="closeov">' + t('cancel') + '</button><button class="def" data-act="docreate" id="okb"' + (S.newName.trim() ? '' : ' disabled') + '>' + t('al.create') + '</button>' });
    }
    if (k === 'rename') return dlg('<div class="bd"><h2 id="dt">' + t('al.rename_title') + '</h2><div class="fld"><input class="inp" id="nm" aria-label="' + t('al.name') + '" value="' + esc(a.name) + '" autocomplete="off"></div></div>', { html: '<button data-act="closeov">' + t('cancel') + '</button><button class="def" data-act="dorename" id="okb">' + t('al.rename') + '</button>' });
    if (k === 'delete') return dlg('<div class="bd"><h2 id="dt">' + t('al.delete_title', { name: esc(a.name) }) + '</h2><p>' + t('al.delete_text') + '</p></div>', { html: '<button class="def" data-act="closeov" autofocus>' + t('cancel') + '</button><button class="dng" data-act="dodelete">' + t('al.delete_btn') + '</button>' });
    if (k === 'dupconfirm' || k === 'dupall') {
      var tt = dupTotals(), all = k === 'dupall', d = DUPS[S.g || 0], n = all ? tt.n : d.items.length - 1, keepName = d.items[S.keep[S.g || 0] || 0][1];
      return dlg('<div class="bd"><h2 id="dt">' + pl('du.confirm_title', n) + '</h2><p>' + (all ? t('du.confirm_all_text', { g: tt.g, n: n }) : t('du.confirm_text', { keep: esc(keepName) })) + '</p></div>', { col: bp === 'phone', html: '<button class="def" data-act="closeov">' + t('cancel') + '</button><button class="dng" data-act="dodup">' + t('ph.trash') + '</button>' });
    }
    if (k === 'picker' || k === 'picker_err') {
      var list = ALBUMS.filter(function (x) { return !x.smart; }), n = S.pickerSel;
      var rows = '<button class="xrow" data-act="newfromsel"><span class="th" style="display:grid;place-items:center;background:var(--accent-tint-2);color:var(--accent)">' + ic('plus', 20) + '</span><span class="nm">' + t('al.new_menu') + '</span></button>' +
        list.map(function (x, i) { var inn = i === 1; return '<button class="xrow" data-pick="' + x.id + '"' + (inn ? ' aria-disabled="true"' : '') + '><span class="th" style="' + (x.n ? thumb(x.art) : 'background:var(--surface-2)') + '"></span><span class="nm trunc">' + esc(x.name) + '<small>' + pl('ph.count', x.n) + (inn ? ' · ' + t('al.picker_in') : '') + '</small></span>' + (inn ? ic('check', 18, 'ok') : '') + '</button>'; }).join('');
      var foot = (k === 'picker_err' ? '<div class="ferr" role="alert" style="padding:8px 18px 0;margin:0">' + ic('alert', 14) + t('al.picker_fail') + '</div>' : '') + '<div class="pop-f">' + t('al.picker_smart_note') + '</div>';
      var head2 = '<div class="pop-h"><span id="dt">' + t('al.picker_title') + '</span><span class="sp"></span><button class="ibtn" data-act="closeov" aria-label="' + t('close') + '">' + ic('x', 18) + '</button></div>';
      return ph ? '<div class="scrim" data-act="scrim" style="place-items:end stretch;padding:0"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="dt"><div class="grab"></div>' + head2 + '<div class="scroll pop-l">' + rows + '</div>' + foot + '</div></div>' : '<div class="pop" role="dialog" aria-labelledby="dt">' + head2 + '<div class="pop-l">' + rows + '</div>' + foot + '</div>';
    }
    if (k === 'addphotos') { var tl = ''; slice(60, 30).forEach(function (p) { tl += '<button class="apt' + (S.apSel && S.apSel.has(p.id) ? ' on' : '') + '" role="checkbox" aria-checked="' + !!(S.apSel && S.apSel.has(p.id)) + '" data-act="aptoggle" data-id="' + p.id + '" aria-label="' + esc(p.name) + '" style="' + thumb(p.art + 3) + '"><span class="tk2">' + ic('check', 14) + '</span></button>'; }); var n7 = S.apSel ? S.apSel.size : 0; return '<div class="scrim" data-act="scrim"' + (ph ? ' style="place-items:end stretch;padding:0"' : '') + '><div class="form-dlg' + (ph ? ' sheet tall' : '') + '" style="' + (ph ? '' : 'width:min(720px,100%);height:min(640px,calc(100% - 32px))') + '" role="dialog" aria-modal="true" aria-labelledby="dt"><div class="fh"><button class="btn plain" data-act="closeov">' + t('cancel') + '</button><h2 id="dt" class="trunc">' + t('al.pick_title', { name: esc(a.name) }) + '</h2><button class="btn plain" style="font-weight:600" id="apadd" data-act="doaddphotos"' + (n7 ? '' : ' disabled') + '>' + (n7 ? pl('al.add_n', n7) : t('al.add_photos')) + '</button></div><p class="lead" style="padding:12px 20px 0;color:var(--text-2);font-size:14px">' + t('al.pick_hint') + '</p><div class="apgrid" role="group">' + tl + '</div></div></div>'; }
    if (k === 'smart_new' || k === 'smart_edit' || k === 'smart_empty') return smartForm(k);
    return '';
  }
  var CAMN = CAMS.map(function (c) { return c[0]; }), PLN = PLACES.map(function (c) { return c[0]; });
  function sel(id, opts, cur, label) { return '<select id="' + id + '" aria-label="' + esc(label) + '"><option value="">' + t('sm.any') + '</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (cur === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }
  function smartCount(f) { var c = 1240; if (f.camera) c = Math.round(c * .27); if (f.place) c = Math.round(c * .09); if (f.category) c = Math.round(c * .12); if (f.folder) c = Math.round(c * .3); if (f.fav) c = Math.round(c * .1); if (f.from || f.to) c = Math.round(c * .35); return c; }
  function smartForm(k) {
    var f = S.smart || (S.smart = (k === 'smart_edit' ? JSON.parse(JSON.stringify(album('s1').f)) : k === 'smart_empty' ? {} : (S.view === 'cat' ? (function () { var o = {}, c = S.cat; if (c.kind === 'category') o.category = c.name; else if (c.kind === 'folder') o.folder = c.name; else o[c.kind] = c.name; return o; })() : { fav: true })));
    var name = S.smartName === undefined ? (k === 'smart_edit' ? album('s1').name : '') : S.smartName, any = !!(f.from || f.to || f.camera || f.place || f.category || f.folder || f.fav), bad = f.from && f.to && f.to < f.from, ph = bp === 'phone';
    var body = '<div class="fh"><button class="btn plain" data-act="closeov">' + t('cancel') + '</button><h2 id="dt">' + t(k === 'smart_edit' ? 'sm.edit_title' : 'sm.new_title') + '</h2><button class="btn plain" style="font-weight:600" data-act="savesm" id="smsave"' + (any && name.trim() && !bad ? '' : ' disabled') + '>' + t('sm.save') + '</button></div><div class="fbody">' +
      '<p class="lead">' + t('sm.intro') + '</p><div><div class="flabel">' + t('al.name') + '</div><input class="inp" id="smname" placeholder="' + esc(t('al.name_ph')) + '" aria-label="' + t('al.name') + '" value="' + esc(name) + '" autocomplete="off"></div>' +
      '<div><div class="flabel">' + t('sm.conditions') + '</div><div class="scard">' +
      '<div class="srow"><label for="smfrom">' + t('sm.date') + '</label><div class="dates"><input type="date" id="smfrom" value="' + (f.from || '') + '" aria-label="' + t('sm.from') + '"><input type="date" id="smto" value="' + (f.to || '') + '" aria-label="' + t('sm.to') + '"></div></div>' +
      '<div class="srow"><label for="smcamera">' + t('sm.camera') + '</label>' + sel('smcamera', CAMN.map(function (x) { return [x, x]; }), f.camera, t('sm.camera')) + '</div>' +
      '<div class="srow"><label for="smplace">' + t('sm.place') + '</label>' + sel('smplace', PLN.map(function (x) { return [x, x]; }), f.place, t('sm.place')) + '</div>' +
      '<div class="srow"><label for="smcategory">' + t('sm.category') + '</label>' + sel('smcategory', CATS.map(function (x) { return [x[0], t('cat.' + x[0])]; }), f.category, t('sm.category')) + '</div>' +
      '<div class="srow"><label for="smfolder">' + t('sm.folder') + '<small>' + t('sm.folder_hint') + '</small></label>' + sel('smfolder', FOLD.map(function (x) { return [x[0], x[0] || t('ex.top_level')]; }), f.folder, t('sm.folder')) + '</div>' +
      '<div class="srow"><div class="lb">' + t('sm.favorites') + '</div>' + sw(!!f.fav, 'smfav', t('sm.favorites')) + '</div></div>' +
      '<div class="ferr" id="smerr" role="alert" style="' + ((!any && k !== 'smart_new') || bad ? '' : 'display:none') + '">' + ic('alert', 14) + '<span>' + (bad ? t('sm.date_bad') : t('sm.need_one')) + '</span></div></div>' +
      '<div class="prev" id="smprev" aria-live="polite">' + smartPrev(f, any, bad) + '</div></div>';
    return '<div class="scrim" data-act="scrim"' + (ph ? ' style="place-items:end stretch;padding:0"' : '') + '><div class="form-dlg' + (ph ? ' sheet tall' : '') + '" role="dialog" aria-modal="true" aria-labelledby="dt">' + body + '</div></div>';
  }
  function smartPrev(f, any, bad) { if (!any || bad) return ''; var n = smartCount(f); var th = ''; for (var i = 0; i < Math.min(6, n); i++) th += '<i style="' + thumb(i * 3 + 1) + '"></i>'; return '<div class="t">' + (n ? pl('sm.matches', n) : t('sm.matches_none')) + '</div>' + (n ? '<div class="strip" aria-hidden="true">' + th + '</div>' : ''); }

  function menuHtml() {
    var m = S.menu; if (!m) return '';
    function it(act, icon, label, o) { o = o || {}; return '<button role="menuitem" data-act="' + act + '"' + (o.dis ? ' aria-disabled="true"' : '') + (o.cls ? ' class="' + o.cls + '"' : '') + '>' + ic(icon, 18) + '<span>' + label + '</span>' + (o.ck ? ic('check', 16, 'ck') : '') + '</button>'; }
    var h = '';
    if (m.k === 'new') h = it('newalbum', 'albums', t('al.new_menu')) + it('newsmart', 'sliders', t('al.new_smart'));
    else if (m.k === 'album' || m.k === 'card') { var a = album(m.id || S.album); S.mid = a.id; h = (bp === 'phone' && m.k === 'album' ? (a.n ? it('select', 'check', t('ph.select')) : '') + (!a.smart && a.n > 1 ? it('arrange', 'grip', t('al.arrange')) : '') + '<hr>' : '') + it('rename', 'pencil', t('al.rename')) + (a.smart ? it('editsmart', 'sliders', t('sm.edit')) : '') + '<hr>' + it('delete', 'trash', t('al.delete'), { cls: 'dng' }); }
    else if (m.k === 'fold') { var f = DRIVE.filter(function (x) { return x.id === m.id; })[0]; h = it('x', 'folder', t('fh.info')) + '<hr>' + it('foldmenuhide', f.hidden ? 'eye' : 'hidden', f.hidden ? t('fh.menu_show') : t('fh.title')); }
    else if (m.k === 'row') h = it('x', 'showfolder', t('ph.show_in_folder')) + it('x', 'download', t('download')) + '<hr>' + it('x', 'trash', t('ph.trash'), { cls: 'dng' });
    else if (m.k === 'lb') { var inA = S.view === 'album' && !curAlbum().smart; h = it('lbhide', 'hidden', t('hid.hide')) + (inA ? it('makecover', 'photo', t('al.make_cover')) + it('lbremove', 'minus', t('al.remove')) : '') + it('x', 'showfolder', t('ph.show_in_folder')) + '<hr>' + it('lbtrash', 'trash', t('ph.trash'), { cls: 'dng' }); }
    return '<div class="menu cm" role="menu" style="' + (m.k === 'fold' && bp === 'desktop' ? 'top:' + (150 + 52 * DRIVE.indexOf(DRIVE.filter(function (x) { return x.id === m.id; })[0])) + 'px;right:340px' : m.k === 'card' ? 'top:' + (m.y || 200) + 'px;right:auto;left:' + (m.x || 300) + 'px' : '') + '">' + h + '</div>';
  }
  function lightbox() {
    if (!S.lb) return ''; var p = byId(S.lb), f = isFav(p), ph = bp === 'phone';
    return '<div class="lb" role="dialog" aria-modal="true" aria-label="' + esc(p.name) + '"><div class="lb-top"><button class="ibtn" data-act="lbclose" aria-label="' + t('close') + '">' + ic('x', 22) + '</button><div class="meta" style="flex:1;min-width:0;padding-left:6px"><div style="font-weight:600;font-size:15px">' + fmtDate(p.ts) + '</div><div class="trunc" style="font-size:12.5px;opacity:.75">' + esc(p.name) + '</div></div>' +
      '<button class="ibtn fv" data-act="lbfav" aria-pressed="' + f + '" aria-label="' + t(f ? 'fav.remove' : 'fav.add') + '" title="' + t(f ? 'fav.remove' : 'fav.add') + '">' + ic('heart', 22) + '</button><button class="ibtn" data-act="addto1" aria-label="' + t('al.add_to') + '" title="' + t('al.add_to') + '">' + ic('albums', 22) + '</button>' + (ph ? '' : '<button class="ibtn" aria-label="' + t('lb.info') + '">' + ic('info', 22) + '</button>') + '<button class="ibtn" data-act="lbmore" aria-label="' + t('lb.more') + '" aria-haspopup="menu">' + ic('more', 22) + '</button></div>' +
      '<div class="lb-stage"><div class="lb-img" style="' + thumb(p.art + 3) + ';width:min(92%, ' + Math.round(Math.min(760, p.a * 480)) + 'px);height:auto;aspect-ratio:' + p.a + '"></div></div></div>';
  }

  /* ---------- page assembly ---------- */
  function body() {
    var v = S.view;
    if (v === 'folder') return '<div class="pwrap">' + folderView() + '</div>';
    if (v === 'settings') return '<div class="pwrap">' + settingsView() + '</div>';
    var inner = v === 'albums' ? albumsView() : v === 'album' ? albumView() : v === 'explore' ? exploreView() : v === 'cat' ? catView() : v === 'favorites' ? favView() : v === 'hidden' ? hidView() : v === 'library' ? libraryView() : v === 'duplicates' ? dupView() : largestView();
    return '<div class="pwrap"><div class="cpage' + ((S.sel.size || S.manual) ? ' sel-mode' : '') + '" id="page" tabindex="-1">' + inner + '</div></div>';
  }
  function render() {
    var keep = $('#page') ? $('#page').scrollTop : 0;
    root.innerHTML = '<div class="app"><aside class="side">' + sidebar() + '</aside><main class="main" id="main">' + bar() + strip() + body() + (bp === 'phone' && S.mode === 'photos' && /album|cat|favorites|hidden/.test(S.view) ? floatbar() : '') + overlay() + menuHtml() + lightbox() + '</main></div><nav class="tabs" aria-label="' + t('nav.main') + '">' + tabs() + '</nav>';
    C.$$('.gwall', root).forEach(layoutWall);
    var pg = $('#page'); if (pg) pg.scrollTop = keep;
    var f = $('#nm') || $('#smname'); if (f && S.ovFresh) { f.focus(); S.ovFresh = false; }
    if (S.toast) toast(S.toast, true);
  }

  /* ---------- actions ---------- */
  function toast(o, again) {
    var old = $('.toast', root); if (old) old.remove(); S.toast = o;
    var el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.innerHTML = '<span>' + o.text + '</span>' + (o.act ? '<button class="btn" data-act="' + o.act + '">' + o.label + '</button>' : '');
    ($('.main', root) || root).appendChild(el); clearTimeout(toast.t); toast.t = setTimeout(function () { el.remove(); S.toast = null; }, 5200);
  }
  function setOv(k) { S.ov = k; S.menu = null; S.ovFresh = !!k; S.smart = k.indexOf('smart') === 0 ? S.smart : null; if (!k) { S.smart = null; S.smartName = undefined; S.newName = ''; S.pickerFromSel = 0; } render(); }
  function go(k) {
    S.sel.clear(); S.manual = false; S.arr = false; S.menu = null; S.ov = ''; S.lb = null; S.insp = false;
    if (k === 'photos') { location.href = href('photos.html', 'tab=photos'); return; }
    if (k === 'photos-mode') { localStorage.setItem('mode', 'photos'); location.href = href('photos.html'); return; }
    if (k === 'x') return;
    if (k === 'drive' || k === 'folder') { S.mode = 'drive'; S.view = 'folder'; }
    else if (k === 'settings') { S.mode = 'drive'; S.view = 'settings'; }
    else if (k === 'settings-photos') { S.mode = 'drive'; S.view = 'settings'; }
    else { S.mode = 'photos'; S.view = k; }
    C.setq('view', S.view); render();
  }
  function toggleSel(id) { if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); render(); }
  function ids() { return Array.from(S.sel); }
  function done(text, act, label) { S.sel.clear(); S.manual = false; render(); toast({ text: text, act: act, label: label }); }
  function doDup() {
    var all = S.ov === 'dupall', n = all ? dupTotals().n : DUPS[S.g || 0].items.length - 1, w = 0;
    if (all) { DUPS.splice(0); } else DUPS.splice(S.g || 0, 1);
    setOv(''); toast({ text: pl('ph.trashed', n) + '. ' + t('du.freed', { size: mb(n * 4e6) }), act: 'undo', label: t('undo') });
  }
  function click(e) {
    var b = e.target.closest('[data-act],[data-go],[data-album],[data-x],[data-keep],[data-pick],[data-fold],.ph,.scrim'); if (!b) { if (S.menu) { S.menu = null; render(); } return; }
    if (b.classList.contains('scrim') && e.target === b) return setOv('');
    if (b.dataset.go) return go(b.dataset.go);
    if (b.dataset.album) { S.album = b.dataset.album; S.view = 'album'; S.order = null; S.arr = false; C.setq('view', 'album'); render(); return; }
    if (b.dataset.x) { var p = b.dataset.x.split('|'); S.cat = { kind: p[0], name: p[1] }; S.view = 'cat'; S.sel.clear(); render(); return; }
    if (b.dataset.keep) { var q = b.dataset.keep.split('|'); S.keep[q[0]] = +q[1]; render(); return; }
    if (b.dataset.fold) { S.fold = b.dataset.fold; if (bp !== 'desktop') S.insp = true; S.menu = null; render(); return; }
    if (b.dataset.pick) { if (b.getAttribute('aria-disabled')) return toast({ text: t('al.already', { name: esc(album(b.dataset.pick).name) }) }); var al = album(b.dataset.pick), n = S.sel.size || 1; setOv(''); S.sel.clear(); S.manual = false; render(); return toast({ text: pl('al.added', n, { name: esc(al.name) }), act: 'showalbum', label: t('al.show_album') }); }
    if (b.classList.contains('ph')) {
      var id = b.dataset.id; if (S.arr) return;
      if (e.target.closest('.tk') || S.sel.size || S.manual) return toggleSel(id);
      S.lb = id; return render();
    }
    var a = b.dataset.act, ar = b.getBoundingClientRect(), mr = $('.main', root).getBoundingClientRect();
    var menuWas = S.menu; if (S.menu && !/^(newmenu|albummenu|cardmenu|foldmenu|rowmenu|lbmore)$/.test(a)) S.menu = null;
    switch (a) {
      case 'newmenu': S.menu = S.menu && S.menu.k === 'new' ? null : { k: 'new' }; return render();
      case 'albummenu': S.menu = { k: 'album' }; return render();
      case 'cardmenu': S.menu = { k: 'card', id: b.dataset.id, x: Math.min(ar.left - mr.left, mr.width - 240), y: ar.bottom - mr.top + 4 }; return render();
      case 'foldmenu': S.menu = { k: 'fold', id: b.dataset.id }; return render();
      case 'rowmenu': S.menu = { k: 'row' }; return render();
      case 'lbmore': S.menu = { k: 'lb' }; return render();
      case 'newalbum': S.newName = ''; return setOv('newalbum');
      case 'newsmart': S.smart = null; return setOv('smart_new');
      case 'savesmart': S.smart = null; S.smartName = ''; return setOv('smart_new');
      case 'editsmart': S.smart = null; S.smartName = undefined; return setOv('smart_edit');
      case 'rename': return setOv('rename');
      case 'delete': return setOv('delete');
      case 'closeov': return setOv('');
      case 'docreate': { var nm = ($('#nm').value || '').trim(); if (!nm) return setOv('newalbum_err'); var na = { id: 'n' + Date.now(), name: nm, n: S.pickerFromSel || 0, art: 4, off: 0 }; ALBUMS.unshift(na); S.album = na.id; var fromSel = S.pickerFromSel; setOv(''); S.view = 'album'; S.sel.clear(); render(); return toast({ text: nm }); }
      case 'dorename': { var v = ($('#nm').value || '').trim(); if (v) album(S.mid || S.album).name = v; setOv(''); return toast({ text: esc(v) }); }
      case 'dodelete': { var del = album(S.mid || S.album); ALBUMS.splice(ALBUMS.indexOf(del), 1); S.view = 'albums'; setOv(''); return toast({ text: t('al.deleted', { name: esc(del.name) }) }); }
      case 'savesm': { var sa = S.ov === 'smart_edit' ? album('s1') : { id: 's' + Date.now(), name: '', n: smartCount(S.smart), art: 5, off: 0, smart: true }; sa.name = ($('#smname').value || '').trim(); sa.f = S.smart; if (S.ov !== 'smart_edit') ALBUMS.push(sa); setOv(''); S.view = 'albums'; C.setq('view', 'albums'); render(); return toast({ text: esc(sa.name) }); }
      case 'smfav': S.smart.fav = !S.smart.fav; b.setAttribute('aria-checked', !!S.smart.fav); return updSmart();
      case 'pickphotos': S.apSel = new Set(); return setOv('addphotos');
      case 'addto': S.pickerSel = S.sel.size || 3; return setOv('picker');
      case 'aptoggle': { var k = b.dataset.id; S.apSel.has(k) ? S.apSel.delete(k) : S.apSel.add(k); b.setAttribute('aria-checked', S.apSel.has(k)); b.classList.toggle('on', S.apSel.has(k)); var n5 = S.apSel.size, ab = $('#apadd'); ab.disabled = !n5; ab.textContent = n5 ? pl('al.add_n', n5) : t('al.add_photos'); return; }
      case 'doaddphotos': { var n6 = S.apSel.size, al2 = curAlbum(); al2.n += n6; setOv(''); return toast({ text: pl('al.added', n6, { name: esc(al2.name) }) }); }
      case 'addto1': S.sel = new Set([S.lb]); S.pickerSel = 1; S.lb = S.lb; return setOv('picker');
      case 'newfromsel': S.pickerFromSel = S.sel.size || 1; S.newName = ''; return setOv('newalbum');
      case 'select': S.manual = true; return render();
      case 'done': S.sel.clear(); S.manual = false; return render();
      case 'fav': { var n1 = S.sel.size, un = S.view === 'favorites'; ids().forEach(function (i) { S.fav[i] = !un; }); return done(pl(un ? 'fav.removed' : 'fav.added', n1), 'undo', t('undo')); }
      case 'hide': { var n2 = S.sel.size, uh = S.view === 'hidden'; ids().forEach(function (i) { S.hid[i] = !uh; }); return done(pl(uh ? 'hid.unhidden' : 'hid.hidden', n2), 'undo', t('undo')); }
      case 'removefrom': { var n3 = S.sel.size, aa = curAlbum(); aa.n = Math.max(0, aa.n - n3); return done(pl('al.removed', n3, { name: esc(aa.name) }), 'undo', t('undo')); }
      case 'trash': { var n4 = S.sel.size; return done(pl('ph.trashed', n4), 'undo', t('undo')); }
      case 'arrange': S.arr = true; S.order = wallItems().map(function (p) { return p.id; }); return render();
      case 'arrdone': S.arr = false; S.lift = null; render(); return toast({ text: t('st.saved') });
      case 'expand': S.expand[b.dataset.id] = !S.expand[b.dataset.id]; return render();
      case 'showmore': S.more = Math.min(50, S.more + 12); return render();
      case 'cleangroup': S.g = +b.dataset.g; return setOv('dupconfirm');
      case 'cleanall': return setOv('dupall');
      case 'dodup': return doDup();
      case 'retry': S.state = 'loading'; render(); return setTimeout(function () { S.state = 'populated'; C.dockRender && C.dockRender(); render(); }, 900);
      case 'foldsw': { var f = DRIVE.filter(function (x) { return x.id === S.fold; })[0]; f.hidden = !f.hidden; render(); return toast({ text: t(f.hidden ? 'fh.toast_on' : 'fh.toast_off', { name: esc(f.name) }) }); }
      case 'foldmenuhide': { var f2 = DRIVE.filter(function (x) { return x.id === menuWas.id; })[0]; f2.hidden = !f2.hidden; render(); return toast({ text: t(f2.hidden ? 'fh.toast_on' : 'fh.toast_off', { name: esc(f2.name) }) }); }
      case 'closeinsp': S.insp = false; return render();
      case 'bymonth': S.byMonth = !S.byMonth; S.saved = true; render(); return;
      case 'lbclose': S.lb = null; return render();
      case 'lbfav': { var lp = byId(S.lb); S.fav[lp.id] = !isFav(lp); render(); var fb = $('.fv', root); fb && fb.focus(); return toast({ text: pl(isFav(lp) ? 'fav.added' : 'fav.removed', 1), act: 'undo', label: t('undo') }); }
      case 'lbhide': S.hid[S.lb] = true; S.lb = null; S.menu = null; render(); return toast({ text: pl('hid.hidden', 1), act: 'undo', label: t('undo') });
      case 'makecover': curAlbum().cover = S.lb; S.menu = null; render(); return toast({ text: t('al.cover_set') });
      case 'lbremove': S.lb = null; S.menu = null; render(); return toast({ text: pl('al.removed', 1, { name: esc(curAlbum().name) }), act: 'undo', label: t('undo') });
      case 'lbtrash': S.lb = null; S.menu = null; render(); return toast({ text: pl('ph.trashed', 1), act: 'undo', label: t('undo') });
      case 'showalbum': S.view = 'album'; S.album = 'a2'; render(); return;
      case 'undo': { var tt = $('.toast', root); tt && tt.remove(); return; }
    }
  }
  function updSmart() {
    var f = S.smart, any = !!(f.from || f.to || f.camera || f.place || f.category || f.folder || f.fav), bad = f.from && f.to && f.to < f.from, nm = ($('#smname') || {}).value || '';
    var pv = $('#smprev'); if (pv) pv.innerHTML = smartPrev(f, any, bad);
    var sv = $('#smsave'); if (sv) sv.disabled = !(any && nm.trim() && !bad);
    var er = $('#smerr'); if (er) { er.style.display = bad || (!any && S.ov !== 'smart_new') ? '' : 'none'; er.lastChild.textContent = bad ? t('sm.date_bad') : t('sm.need_one'); }
  }
  function onInput(e) {
    var i = e.target;
    if (i.id === 'nm' && S.ov.indexOf('newalbum') === 0) { S.newName = i.value; var ok = $('#okb'); ok && (ok.disabled = !i.value.trim()); if (i.value.trim() && i.getAttribute('aria-invalid')) { i.removeAttribute('aria-invalid'); var er = $('#nme'); er && er.remove(); } }
    if (i.id === 'smname') { S.smartName = i.value; updSmart(); }
    if (/^sm(from|to|camera|place|category|folder)$/.test(i.id)) { var k = i.id.slice(2); S.smart[k] = i.value || undefined; updSmart(); }
  }
  /* arrange: drag and keyboard */
  function moveItem(from, to) { var o = S.order, x = o.splice(from, 1)[0]; o.splice(to, 0, x); }
  function onDrag(e) {
    var el = e.target.closest && e.target.closest('.ph'); if (!S.arr || !el) return;
    if (e.type === 'dragstart') { S.dragI = +el.dataset.i; el.classList.add('lift'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', el.dataset.id); } catch (x) {} }
    if (e.type === 'dragover') { e.preventDefault(); C.$$('.ph.ins,.ph.ins-r', root).forEach(function (n) { n.classList.remove('ins', 'ins-r'); }); el.classList.add(+el.dataset.i > S.dragI ? 'ins-r' : 'ins'); }
    if (e.type === 'drop') { e.preventDefault(); var to = +el.dataset.i; moveItem(S.dragI, to); render(); var lv = $('#live'); lv && (lv.textContent = t('al.dropped', { n: to + 1 })); }
    if (e.type === 'dragend') render();
  }
  function onKey(e) {
    var el = e.target.closest && e.target.closest('.ph'); if (e.key === 'Escape') { if (S.lb) { S.lb = null; return render(); } if (S.ov) return setOv(''); if (S.menu) { S.menu = null; return render(); } }
    if (!el) return; var i = +el.dataset.i, items = walls[S.view], cols = bp === 'phone' ? 3 : bp === 'tablet' ? 5 : 6;
    if (S.arr) {
      if (e.key === ' ') { e.preventDefault(); S.lift = S.lift ? null : el.dataset.id; render(); var lv = $('#live'); lv && (lv.textContent = S.lift ? t('al.picked', { name: byId(el.dataset.id).name, n: i + 1, total: items.length }) : t('al.dropped', { n: i + 1 })); var n = $('.ph[data-i="' + i + '"]', root); n && n.focus(); return; }
      var d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key]; if (d) { e.preventDefault(); var to = Math.max(0, Math.min(items.length - 1, i + d)); if (S.lift) { moveItem(i, to); render(); var lv2 = $('#live'); lv2 && (lv2.textContent = t('al.moved', { n: to + 1, total: items.length })); } else render(); var nn = $('.ph[data-i="' + to + '"]', root); nn && nn.focus(); }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (S.sel.size || S.manual) toggleSel(el.dataset.id); else { S.lb = el.dataset.id; render(); } }
  }

  /* ---------- boot ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    C.applyEnv(); var wrap = $('#stage-wrap'); wrap.setAttribute('data-dev', C.dev); stage = $('#stage'); root = $('#root');
    var ovq = S.ov;
    if (ovq === 'arrange') { S.arr = true; S.ov = ''; S.order = slice(0, 18).map(function (p) { return p.id; }); S.album = 'a2'; S.view = 'album'; }
    if (ovq === 'selecting') { S.ov = ''; S.sel = new Set(['p2', 'p3', 'p5']); }
    if (ovq === 'lightbox' || ovq === 'lightbox_album') { S.lb = 'p3'; S.ov = ''; if (ovq === 'lightbox_album') { S.view = 'album'; S.album = 'a1'; } }
    if (ovq === 'menu_new') { S.menu = { k: 'new' }; S.ov = ''; }
    if (ovq === 'menu_album') { S.menu = { k: 'album' }; S.ov = ''; }
    if (ovq === 'dupconfirm') { S.g = 0; }
    if (ovq === 'inherit') { S.fold = 'f2'; S.ov = ''; } if (ovq === 'foldersheet') { S.insp = true; S.ov = ''; }
    if (ovq === 'bymonth') S.byMonth = true;
    if (/^(picker|picker_err)$/.test(ovq)) { S.sel = new Set(['p2', 'p3', 'p5']); }
    if (ovq === 'newalbum_sel') { S.pickerFromSel = 3; S.ov = 'newalbum'; }
    if (ovq === 'newalbum') S.newName = ''; if (ovq === 'rename') S.mid = S.album; if (ovq === 'addphotos') { S.view = 'album'; S.album = 'a2'; S.apSel = new Set(['p62', 'p64']); }
    if (ovq === 'delete') S.mid = S.album;
    if (S.view === 'cat') { var cn = C.q.get('cat'); if (cn) S.cat = { kind: cn.split('|')[0], name: cn.split('|')[1] }; }
    C.observe(stage, function (b, w, ch) { bp = b; render(); });
    root.addEventListener('click', click); root.addEventListener('input', onInput); root.addEventListener('change', onInput);
    ['dragstart', 'dragover', 'drop', 'dragend'].forEach(function (n) { root.addEventListener(n, onDrag); });
    document.addEventListener('keydown', onKey);
    var views = VIEWS.map(function (v) { return [v, { albums: 'Albums', album: 'Album detail', 'album-smart': 'Smart album', explore: 'Explore', cat: 'Explore: category', favorites: 'Favorites', hidden: 'Hidden', library: 'Library (phone list)', duplicates: 'Duplicates', largest: 'Largest photos', folder: 'Drive: folder switch', settings: 'Settings: Photos' }[v]]; });
    var ovs = [['', 'None'], ['newalbum', 'New album'], ['newalbum_err', 'New album, error'], ['newalbum_sel', 'New album from selection'], ['rename', 'Rename'], ['delete', 'Delete'], ['addphotos', 'Add photos to album'], ['picker', 'Add to album'], ['picker_err', 'Add to album, error'], ['selecting', 'Selection'], ['arrange', 'Arrange'], ['menu_new', 'New menu'], ['smart_new', 'Smart album, new'], ['smart_edit', 'Smart album, edit'], ['smart_empty', 'Smart album, none chosen'], ['lightbox', 'Lightbox'], ['lightbox_album', 'Lightbox, in album'], ['dupconfirm', 'Duplicates, confirm'], ['dupall', 'Duplicates, confirm all'], ['scanning', 'Explore: still scanning'], ['inherit', 'Folder: inherited'], ['foldersheet', 'Folder: sheet (phone/tablet)'], ['foldererr', 'Folder: error'], ['bymonth', 'Settings: by month on'], ['seterr', 'Settings: error']];
    var cfg = [{ title: 'Screen', key: 'view', cur: function () { return S.view === 'album' && S.album === 's1' ? 'album-smart' : S.view; }, opts: views, set: function (v) { C.setq('view', v); C.setq('ov', ''); location.reload(); } },
      { title: 'State', key: 'state', cur: function () { return S.state; }, opts: [['populated', 'Populated'], ['loading', 'Loading'], ['empty', 'Empty'], ['error', 'Error'], ['offline', 'Offline']], set: function (v) { C.setq('state', v); S.state = v; render(); } },
      { title: 'Overlay', key: 'ov', cur: function () { return C.q.get('ov') || ''; }, opts: ovs, set: function (v) { C.setq('ov', v); location.reload(); } }].concat(C.envGroups(function () { render(); }));
    C.dock(cfg, [{ title: 'Other mockups', html: '<a href="photos.html">Photos mode</a> · <a href="player.html">Media player</a>' }]);
  });
})();

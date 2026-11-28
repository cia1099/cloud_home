/* Photos mode mockup (R-077, navigation of R-078). Throw-away renderer: layout numbers are the spec (design/photos-spec.md). */
(function () {
  var $ = C.$, ic = C.ic, esc = C.esc, t = C.t;
  var NOW = new Date(2026, 10, 28, 18, 30).getTime();            // mock "today": 28 Nov 2026
  var S = {                                                     // view state
    state: C.q.get('state') || 'populated',                     // populated | loading | empty | error | offline
    zoom: C.q.get('zoom') || 'days',
    mode: localStorage.getItem('mode') || 'photos',
    tab: 'photos', sel: new Set(), manual: false, last: -1, lb: -1, info: false, drop: false, drag: null, fi: 0, menu: null, pending: 0, toast: null, driveAt: ''
  };
  if (C.q.get('mode')) S.mode = C.q.get('mode');
  var ZOOMS = ['days', 'months', 'years'];

  /* ---------- sample data: 700 photos over 4 years, deterministic ---------- */
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  var R = rng(7), ASP = [1.5, 1.5, 1.5, .6667, .75, 1, 1.7778, 1.3333, 1.3333, 2.4, .5625];
  var FOLDERS = ['Photos/2026/11', 'Family/Trips/Kyoto', 'Phone uploads', 'Photos/2026/10', 'Documents/Scans', 'School/Events'];
  var photos = [];
  (function () {
    var day = 0, id = 1;
    while (photos.length < 700) {
      var p = R();
      var n = day < 2 ? [5, 3][day] : p < .78 ? 0 : p < .9 ? 1 + Math.floor(R() * 3) : p < .97 ? 4 + Math.floor(R() * 5) : 10 + Math.floor(R() * 9);
      var d = new Date(2026, 10, 28 - day);
      for (var k = 0; k < n; k++) {
        var a = ASP[Math.floor(R() * ASP.length)], w = a >= 1 ? 4000 : Math.round(4000 * a), h = a >= 1 ? Math.round(4000 / a) : 4000;
        var ts = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 8 + Math.floor(R() * 12), Math.floor(R() * 60)).getTime();
        if (ts > NOW) ts = NOW - 3600e3 * (k + 1);
        photos.push({ id: id++, a: a, w: w, h: h, ts: ts, art: Math.floor(R() * 8), heic: id % 53 === 0, name: (id % 53 === 0 ? 'IMG_' : (R() < .15 ? 'Screenshot ' : 'IMG_')) + (1000 + id) + (id % 53 === 0 ? '.heic' : '.jpg'), folder: FOLDERS[Math.floor(R() * FOLDERS.length)], size: Math.round((1.2 + R() * 7) * 1e6), src: R() < .8 ? 'exif' : R() < .7 ? 'modified' : 'uploaded' });
      }
      day++;
    }
    photos.sort(function (x, y) { return y.ts - x.ts; });
  })();
  photos[0].name = 'Autumn walk with a very long descriptive file name that keeps going and going (edited, final, shared with the whole family).jpg';

  /* ---------- formatting ---------- */
  var DAYFMT = function () { return new Intl.DateTimeFormat(C.loc, { weekday: 'short', month: 'short', day: 'numeric' }); };
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function labelFor(ts, zoom) {
    var d = new Date(ts), now = new Date(NOW), sameYear = d.getFullYear() === now.getFullYear();
    if (zoom === 'years') return String(d.getFullYear());
    if (zoom === 'months') return new Intl.DateTimeFormat(C.loc, { month: 'long', year: 'numeric' }).format(d);
    var dd = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    if (dd <= 1) return cap(new Intl.RelativeTimeFormat(C.loc, { numeric: 'auto' }).format(-dd, 'day'));
    return new Intl.DateTimeFormat(C.loc, { weekday: 'short', month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' }).format(d);
  }
  function monthYear(ts) { return new Intl.DateTimeFormat(C.loc, { month: 'long', year: 'numeric' }).format(new Date(ts)); }
  function keyFor(ts, zoom) { var d = new Date(ts); return zoom === 'years' ? d.getFullYear() : zoom === 'months' ? d.getFullYear() * 12 + d.getMonth() : d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); }
  function fmtSize(b) { return (b / 1e6).toLocaleString(C.loc, { maximumFractionDigits: 1 }) + ' MB'; }

  /* ---------- layout: justified rows ---------- */
  var CFG = {
    days:   { h: { desktop: 208, tablet: 176, phone: 120 }, gap: { desktop: 4, tablet: 4, phone: 2 }, hdr: { desktop: 48, tablet: 48, phone: 44 }, rad: 4, gg: 12 },
    months: { h: { desktop: 128, tablet: 112, phone: 80 },  gap: { desktop: 2, tablet: 2, phone: 2 }, hdr: { desktop: 44, tablet: 44, phone: 40 }, rad: 2, gg: 8 },
    years:  { h: { desktop: 72, tablet: 64, phone: 48 },    gap: { desktop: 1, tablet: 1, phone: 1 }, hdr: { desktop: 44, tablet: 44, phone: 40 }, rad: 0, gg: 8 }
  };
  var PADX = { desktop: 20, tablet: 16, phone: 0 }, PADR = { desktop: 48, tablet: 44, phone: 0 };
  var L = null, stage, scroller, canvas, stickEl, bp = 'desktop', W = 0, ticking = false, scrubT = 0;

  function layout() {
    var c = CFG[S.zoom], gap = c.gap[bp], th = c.h[bp], hh = c.hdr[bp], x0 = PADX[bp], iw = W - x0 - PADR[bp], y = 6, groups = [], rows = [], pos = {};
    var cur = null;
    photos.forEach(function (p, i) {
      var k = keyFor(p.ts, S.zoom);
      if (!cur || cur.k !== k) { cur = { k: k, ts: p.ts, label: labelFor(p.ts, S.zoom), items: [], y: 0 }; groups.push(cur); }
      cur.items.push(i);
    });
    groups.forEach(function (g) {
      g.y = y; y += hh;
      var row = [], sum = 0;
      function flush(last) {
        if (!row.length) return;
        var gaps = gap * (row.length - 1), scale = (iw - gaps) / (sum * th), h = th * scale;
        if (last && (h > th * 1.35 || scale > 1.35)) h = th;                 // short last row is left-aligned at target height
        if (h > th * 1.6) h = th * 1.6;
        var x = x0, r = { y: y, h: h, items: [] };
        row.forEach(function (i) { var w = photos[i].a * h; if (!(last && h === th) ) { w = photos[i].a * h; } pos[i] = { x: x, y: y, w: w, h: h }; r.items.push(i); x += w + gap; });
        rows.push(r); y += h + gap; row = []; sum = 0;
      }
      g.items.forEach(function (i) {
        row.push(i); sum += photos[i].a;
        if (sum * th + gap * (row.length - 1) >= iw) flush(false);
      });
      flush(true);
      g.end = y; y += c.gg - gap + (S.zoom === 'days' ? 6 : 0);
    });
    y += bp === 'phone' ? 150 : 28;
    L = { groups: groups, rows: rows, pos: pos, total: y, hh: hh, c: c, gap: gap };
    canvas.style.height = y + 'px';
  }

  /* ---------- render visible window ---------- */
  var els = {}, hels = {};
  function groupAt(top) { var lo = 0, hi = L.groups.length - 1, r = 0; while (lo <= hi) { var m = (lo + hi) >> 1; if (L.groups[m].y <= top + 1) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
  function render() {
    if (!L || S.state === 'loading' || S.state === 'empty' || S.state === 'error') return;
    var top = scroller.scrollTop, vh = scroller.clientHeight, a = top - vh * .75, b = top + vh * 1.75, want = {}, wantH = {};
    var lo = 0, hi = L.rows.length - 1, s = 0;
    while (lo <= hi) { var m = (lo + hi) >> 1; if (L.rows[m].y + L.rows[m].h < a) lo = m + 1; else { s = m; hi = m - 1; } }
    for (var r = s; r < L.rows.length && L.rows[r].y <= b; r++) L.rows[r].items.forEach(function (i) { want[i] = 1; });
    if (S.fi >= 0 && L.pos[S.fi] && Math.abs(L.pos[S.fi].y - top) < vh * 3) want[S.fi] = 1;
    Object.keys(els).forEach(function (i) { if (!want[i]) { els[i].remove(); delete els[i]; } });
    Object.keys(want).forEach(function (i) {
      i = +i; var p = photos[i], q = L.pos[i], el = els[i];
      if (!el) {
        el = document.createElement('div'); el.className = 'ph' + (p.heic ? ' heic' : '') + (p.fresh ? ' new' : ''); el.setAttribute('role', 'option'); el.dataset.i = i;
        if (p.heic) el.innerHTML = ic('photo', 22) + '<span>' + t('ph.heic') + '</span>'; else el.style.backgroundImage = C.art(p.art + p.id);
        el.insertAdjacentHTML('beforeend', '<button class="tk" tabindex="-1" aria-label="' + esc(t('ph.select_photo', { name: p.name })) + '">' + ic('check', 14) + '</button>');
        el.setAttribute('aria-label', p.name + ', ' + new Intl.DateTimeFormat(C.loc, { dateStyle: 'long' }).format(new Date(p.ts)));
        canvas.appendChild(el); els[i] = el;
      }
      el.style.cssText = el.style.cssText.replace(/(left|top|width|height|border-radius):[^;]*;?/g, '') + ';left:' + q.x + 'px;top:' + q.y + 'px;width:' + q.w + 'px;height:' + q.h + 'px;border-radius:' + L.c.rad + 'px;';
      el.classList.toggle('on', S.sel.has(i)); el.setAttribute('aria-selected', S.sel.has(i)); el.tabIndex = i === S.fi ? 0 : -1;
    });
    /* in-flow headers (only those in range) */
    L.groups.forEach(function (g, gi) {
      if (g.y > b || g.end < a) { if (hels[gi]) { hels[gi].remove(); delete hels[gi]; } return; }
      wantH[gi] = 1;
      if (!hels[gi]) { var h = document.createElement('div'); h.className = 'ph-hdr'; h.style.cssText = 'top:' + g.y + 'px;height:' + L.hh + 'px;--px:' + (bp === 'phone' ? 16 : PADX[bp]) + 'px'; h.innerHTML = hdrHtml(g, gi); canvas.appendChild(h); hels[gi] = h; }
    });
    var cg = groupAt(top);
    Object.keys(hels).forEach(function (k) { hels[k].classList.toggle('hidden-real', +k === cg && top > L.groups[cg].y); });
    stick(cg, top); updateRange(cg);
  }
  function groupState(g) { var n = g.items.filter(function (i) { return S.sel.has(i); }).length; return n === 0 ? 'false' : n === g.items.length ? 'true' : 'mixed'; }
  function hdrHtml(g, gi) {
    var st = groupState(g), nm = C.p('ph.count', g.items.length);
    return '<button class="dtick" data-g="' + gi + '" role="checkbox" aria-checked="' + st + '" aria-label="' + esc(t('ph.select_day', { label: g.label })) + '">' + (st === 'true' ? ic('check', 14) : st === 'mixed' ? ic('minus', 14) : '') + '</button><span class="hl"><span class="t">' + esc(g.label) + '</span><span class="c">' + nm + '</span></span>';
  }
  function stick(cg, top) {
    var g = L.groups[cg], ng = L.groups[cg + 1], off = 0;
    if (ng && ng.y - top < L.hh) off = ng.y - top - L.hh;
    stickEl.style.height = L.hh + 'px'; stickEl.style.display = top > 0 ? '' : 'none';
    stickEl.classList.toggle('sel-mode', S.sel.size > 0 || S.manual);
    stickEl.innerHTML = '<div class="ph-hdr" style="position:relative;transform:translateY(' + off + 'px);height:' + L.hh + 'px;--px:' + (bp === 'phone' ? 16 : PADX[bp]) + 'px">' + hdrHtml(g, cg) + '</div>';
    stickEl.setAttribute('aria-hidden', 'true');
  }
  function updateRange(cg) { var r = $('.range'); if (r) r.textContent = monthYear(L.groups[cg].ts); }

  /* ---------- scrubber ---------- */
  var scrub;
  function scrubBuild() {
    if (!scrub || !L) return; var th = scrub.clientHeight, max = Math.max(1, L.total - scroller.clientHeight), h = '', lastY = -99, lastYear = null;
    function f(y) { return Math.min(1, y / max) * (th - 8) + 4; }
    L.groups.forEach(function (g) {
      var d = new Date(g.ts), y = f(g.y), yr = d.getFullYear(), mo = yr * 12 + d.getMonth();
      if (yr !== lastYear) { lastYear = yr; if (y - lastY > 22) { h += '<span class="lab" style="top:' + y + 'px">' + yr + '</span>'; lastY = y; } }
      else if (S.zoom !== 'years' && g.mo !== mo) { }
    });
    var lastMo = null, lastDot = -99;
    L.groups.forEach(function (g) { var d = new Date(g.ts), mo = d.getFullYear() * 12 + d.getMonth(), y = f(g.y); if (mo !== lastMo) { lastMo = mo; if (y - lastDot > 9 && S.zoom !== 'years') { h += '<span class="dot" style="top:' + y + 'px"></span>'; lastDot = y; } } });
    scrub.innerHTML = h + '<span class="thumb"></span><span class="bubble"></span>'; scrubMove();
  }
  function scrubMove() {
    if (!scrub || !L) return; var th = scrub.clientHeight, max = Math.max(1, L.total - scroller.clientHeight), y = Math.min(1, scroller.scrollTop / max) * (th - 8) + 4;
    var tb = $('.thumb', scrub), bb = $('.bubble', scrub); if (!tb) return; tb.style.top = y + 'px'; bb.style.top = y + 'px';
    bb.textContent = monthYear(L.groups[groupAt(scroller.scrollTop)].ts);
    scrub.setAttribute('aria-valuenow', Math.round(scroller.scrollTop / max * 100)); scrub.setAttribute('aria-valuetext', bb.textContent);
  }
  function scrubTo(ev) { var r = scrub.getBoundingClientRect(), max = Math.max(1, L.total - scroller.clientHeight), f = Math.max(0, Math.min(1, (ev.clientY - r.top - 4) / (r.height - 8))); scroller.scrollTop = f * max; }
  function flashScrub() { scrub.classList.add('show'); clearTimeout(scrubT); scrubT = setTimeout(function () { scrub.classList.remove('show'); }, 1400); }

  /* ---------- skeleton ---------- */
  function skeleton() {
    var c = CFG[S.zoom], th = c.h[bp], gap = c.gap[bp], iw = W - PADX[bp] - PADR[bp], y = 6, h = '', r2 = rng(3);
    for (var g = 0; g < 4 && y < 1400; g++) {
      h += '<div class="sk-h" style="left:' + (bp === 'phone' ? 16 : PADX[bp]) + 'px;top:' + (y + 14) + 'px;width:' + (g % 2 ? 120 : 180) + 'px"></div>'; y += c.hdr[bp];
      for (var r = 0; r < (g % 2 ? 1 : 2); r++) { var x = PADX[bp], sum = 0, ws = []; while (true) { var a = ASP[Math.floor(r2() * 8)]; if ((sum + a) * th + gap * ws.length > iw) break; ws.push(a); sum += a; } var sc = (iw - gap * (ws.length - 1)) / (sum * th); ws.forEach(function (a) { h += '<div class="sk-ph" style="left:' + x + 'px;top:' + y + 'px;width:' + (a * th * sc) + 'px;height:' + (th * sc) + 'px"></div>'; x += a * th * sc + gap; }); y += th * sc + gap; }
      y += c.gg;
    }
    return h;
  }

  /* ---------- shell ---------- */
  var root;
  function sidebar() {
    var drive = S.mode === 'drive', h = '<div class="brand"><span class="logo">' + ic('folder', 18) + '</span><span>Cloud Home</span></div>';
    h += '<div class="mode" role="group" aria-label="' + t('mode.label') + '"><button data-mode="drive" aria-pressed="' + drive + '">' + ic('folder', 16) + '<span>' + t('mode.drive') + '</span></button><button data-mode="photos" aria-pressed="' + !drive + '">' + ic('photo', 16) + '<span>' + t('mode.photos') + '</span></button></div>';
    h += '<nav aria-label="' + t('nav.main') + '" style="display:grid;gap:2px">';
    function it(k, i, l, cur) { return '<button class="navi" data-nav="' + k + '"' + (cur ? ' aria-current="page"' : '') + '>' + ic(i, 22) + '<span>' + l + '</span></button>'; }
    if (drive) { h += it('files', 'folder', t('nav.files'), true) + it('shared', 'shared', t('nav.shared')) + it('trash', 'trash', t('nav.trash')) + it('settings', 'settings', t('nav.settings')); }
    else { h += it('photos', 'photo', t('nav.photos'), S.tab === 'photos') + it('albums', 'albums', t('nav.albums'), S.tab === 'albums') + it('explore', 'explore', t('nav.explore'), S.tab === 'explore') + '<div class="navi-h">' + t('nav.library') + '</div>' + it('favorites', 'heart', t('nav.favorites'), S.tab === 'favorites') + it('hidden', 'hidden', t('nav.hidden'), S.tab === 'hidden') + it('duplicates', 'copy', t('nav.duplicates')) + it('largest', 'expand', t('nav.largest')); }
    h += '</nav><div class="side-sp"></div><div class="side-card"><div class="small">38.2 GB / 1 TB</div><div class="meter"><i></i></div></div>';
    return h;
  }
  function tabs() {
    var drive = S.mode === 'drive';
    var d = drive ? [['files', 'folder', t('nav.files')], ['photos', 'photo', t('nav.photos')], ['shared', 'shared', t('nav.shared')], ['trash', 'trash', t('nav.trash')], ['settings', 'settings', t('nav.settings')]]
      : [['photos', 'photo', t('nav.photos')], ['albums', 'albums', t('nav.albums')], ['explore', 'explore', t('nav.explore')], ['library', 'library', t('nav.library')], ['drive', 'folder', t('mode.drive')]];
    return d.map(function (x) { return '<button data-tab="' + x[0] + '"' + ((drive ? x[0] === 'files' : S.tab === x[0] || (x[0] === 'library' && (S.tab === 'favorites' || S.tab === 'hidden'))) ? ' aria-current="page"' : '') + '>' + ic(x[1], 24) + '<span class="lbl">' + x[2] + '</span></button>'; }).join('');
  }
  function zoomSeg() {
    return '<div class="seg" role="radiogroup" aria-label="' + t('zoom.label') + '">' + ZOOMS.map(function (z) { return '<button role="radio" data-zoom="' + z + '" aria-checked="' + (S.zoom === z) + '">' + t('zoom.' + z) + '</button>'; }).join('') + '</div>';
  }
  function toolbar() {
    var n = S.sel.size, sel = n > 0 || S.manual;
    if (sel) {
      var one = n === 1;
      if (bp === 'phone') return '<div class="bar sel"><h1 aria-live="polite" style="font-size:17px">' + (n ? t('ph.selected', { n: n }) : t('ph.select')) + '</h1><span class="gap"></span><button class="btn plain" data-act="done">' + t('ph.done') + '</button></div>';
      return '<div class="bar sel"><button class="ibtn" data-act="done" aria-label="' + t('ph.deselect') + '">' + ic('x', 20) + '</button><h1 aria-live="polite">' + (n ? t('ph.selected', { n: n }) : t('ph.select')) + '</h1><span class="gap"></span>' +
        '<button class="abtn" data-act="dl"' + (n ? '' : ' disabled') + '>' + ic('download', 18) + '<span>' + t('download') + '</span></button>' +
        '<button class="abtn" data-act="share"' + (one ? '' : ' disabled') + '>' + ic('share', 18) + '<span>' + t('share') + '</span></button>' +
        '<button class="abtn" data-act="folder"' + (one ? '' : ' disabled') + '>' + ic('showfolder', 18) + '<span>' + t('ph.show_in_folder') + '</span></button>' +
        '<button class="abtn danger" data-act="trash"' + (n ? '' : ' disabled') + '>' + ic('trash', 18) + '<span>' + t('ph.trash') + '</span></button></div>';
    }
    if (bp === 'phone') return '<div class="bar"><h1>' + t('ph.title') + '</h1><span class="gap"></span><button class="btn plain" data-act="select">' + t('ph.select') + '</button><button class="ibtn" data-act="upload" aria-label="' + t('ph.upload') + '">' + ic('upload', 22) + '</button></div>';
    return '<div class="bar"><h1>' + t('ph.title') + '</h1><span class="range" aria-hidden="true"></span><span class="gap"></span>' + zoomSeg() + '<button class="btn plain" data-act="select">' + t('ph.select') + '</button><button class="btn primary" data-act="upload">' + ic('upload', 16) + '<span>' + t('ph.upload') + '</span></button></div>';
  }
  function floatbar() {
    var n = S.sel.size, one = n === 1, on = n > 0 || S.manual;
    return '<div class="floatbar' + (on ? ' on' : '') + '" role="toolbar" aria-label="' + t('ph.selected', { n: n }) + '">' +
      '<button data-act="share"' + (one ? '' : ' disabled') + '>' + ic('share', 22) + '<span>' + t('share') + '</span></button>' +
      '<button data-act="dl"' + (n ? '' : ' disabled') + '>' + ic('download', 22) + '<span>' + t('download') + '</span></button>' +
      '<button data-act="folder"' + (one ? '' : ' disabled') + '>' + ic('showfolder', 22) + '<span>' + t('ph.show_in_folder') + '</span></button>' +
      '<button class="danger" data-act="trash"' + (n ? '' : ' disabled') + '>' + ic('trash', 22) + '<span>' + t('ph.trash') + '</span></button></div>';
  }
  function content() {
    var st = S.state;
    if (S.mode === 'drive' || S.tab !== 'photos') {
      var drive = S.mode === 'drive';
      return '<div class="bar"><h1>' + (drive ? t('nav.files') : t('nav.' + (S.tab === 'library' ? 'library' : S.tab))) + '</h1></div><div class="pwrap" style="overflow:auto"><div class="stub"><div class="tile" style="width:96px;height:96px;border-radius:28px;display:grid;place-items:center;background:var(--accent-tint-2);color:var(--accent)">' + ic(drive ? 'folder' : S.tab === 'albums' ? 'albums' : S.tab === 'explore' ? 'explore' : 'library', 40) + '</div><h2>' + (drive ? t('nav.files') : t('nav.' + (S.tab === 'library' ? 'library' : S.tab))) + '</h2><p>' + (drive ? t('ph.drive_stub') + (S.driveAt ? '<br><b style="color:var(--text)">' + esc(S.driveAt) + '</b>' : '') : t('ph.stub')) + '</p>' + (drive ? '<a href="../app/index.html#/files">' + t('ph.drive_stub_link') + '</a>' : '') + '</div></div>';
    }
    var h = toolbar();
    if (st === 'offline') h += '<div class="strip" role="status">' + ic('wifioff', 16) + '<span>' + t('ph.offline') + '</span></div>';
    h += '<div class="pwrap"><div class="pscroll' + ((S.sel.size || S.manual) ? ' sel-mode' : '') + '" role="listbox" aria-multiselectable="true" aria-label="' + t('ph.title') + '" tabindex="-1"' + (st === 'loading' ? ' aria-busy="true"' : '') + '><div class="pcanvas"></div></div><div class="stick"></div>';
    if (st === 'populated' || st === 'offline') h += '<div class="scrub" role="slider" tabindex="0" aria-orientation="vertical" aria-label="' + t('ph.timeline') + '" aria-valuemin="0" aria-valuemax="100" title="' + t('ph.timeline_hint') + '"></div>';
    if (st === 'empty') h += '<div class="state"><div class="tile">' + ic('photo', 44) + '</div><h2>' + t('ph.empty_title') + '</h2><p>' + t('ph.empty_text') + '</p><button class="btn primary" data-act="upload">' + ic('upload', 16) + '<span>' + t('ph.upload') + '</span></button></div>';
    if (st === 'error') h += '<div class="state"><div class="tile warn">' + ic('alert', 44) + '</div><h2>' + t('ph.error_title') + '</h2><p>' + t('ph.error_text') + '</p><button class="btn primary" data-act="retry">' + ic('refresh', 16) + '<span>' + t('retry') + '</span></button></div>';
    if (st === 'loading') h += '<span class="sr" role="status">' + t('ph.loading_grid') + '</span>';
    h += '<div class="pillhost"></div>';
    if (S.drop) h += '<div class="drop" role="status">' + ic('upload', 44) + '<h2>' + t('ph.drop_title') + '</h2><p>' + t('ph.drop_text') + '</p>' + (S.drop === 'reject' ? '<div class="rej">' + t('ph.drop_reject') + '</div>' : '') + '</div>';
    h += '</div>';
    if (bp === 'phone') h += '<div class="zoompill" style="' + ((S.sel.size || S.manual) ? 'display:none' : '') + '">' + zoomSeg() + '</div>' + floatbar();
    return h;
  }
  function build() {
    var keepTop = scroller ? scroller.scrollTop : 0;
    root.innerHTML = '<div class="app"><aside class="side">' + sidebar() + '</aside><main class="main" id="main">' + content() + '</main></div><nav class="tabs" aria-label="' + t('nav.main') + '">' + tabs() + '</nav>';
    var photosView = S.mode === 'photos' && S.tab === 'photos';
    scroller = photosView ? $('.pscroll', root) : null; canvas = photosView ? $('.pcanvas', root) : null; stickEl = photosView ? $('.stick', root) : null; scrub = photosView ? $('.scrub', root) : null;
    els = {}; hels = {};
    if (photosView) {
      W = scroller.clientWidth;
      if (S.state === 'loading') { canvas.style.height = '900px'; canvas.innerHTML = skeleton(); stickEl.style.display = 'none'; }
      else if (S.state === 'populated' || S.state === 'offline') { layout(); scroller.scrollTop = keepTop; render(); scrubBuild(); }
      scroller.addEventListener('scroll', onScroll, { passive: true });
      if (S.pending) pill();
    }
    if (S.toast) showToast(S.toast);
    if (S.lb >= 0) openLb(S.lb, true);
  }
  function toCollections(v) { var q = new URLSearchParams(location.search); q.delete('state'); q.set('view', v); location.href = 'collections.html?' + q.toString(); }
  function onScroll() { if (ticking) return; ticking = true; requestAnimationFrame(function () { ticking = false; render(); scrubMove(); flashScrub(); }); }

  /* ---------- actions ---------- */
  function setSel() {
    var n = S.sel.size;
    Object.keys(els).forEach(function (i) { els[i].classList.toggle('on', S.sel.has(+i)); els[i].setAttribute('aria-selected', S.sel.has(+i)); });
    Object.keys(hels).forEach(function (k) { hels[k].innerHTML = hdrHtml(L.groups[k], +k); });
    scroller.classList.toggle('sel-mode', n > 0 || S.manual);
    var bar = $('.bar', root), tmp = document.createElement('div'); tmp.innerHTML = toolbar(); bar.replaceWith(tmp.firstChild);
    if (bp === 'phone') { var fb = $('.floatbar', root), t2 = document.createElement('div'); t2.innerHTML = floatbar(); fb.replaceWith(t2.firstChild); $('.zoompill', root).style.display = (n || S.manual) ? 'none' : ''; }
    render();
  }
  function toggle(i, shift) {
    if (shift && S.last >= 0) { var a = Math.min(S.last, i), b = Math.max(S.last, i); for (var k = a; k <= b; k++) S.sel.add(k); }
    else { if (S.sel.has(i)) S.sel.delete(i); else S.sel.add(i); S.last = i; }
    setSel();
  }
  function showToast(o) {
    S.toast = o; var old = $('.toast', root); if (old) old.remove();
    var el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.innerHTML = '<span>' + o.text + '</span>' + (o.undo ? '<button class="btn plain" data-act="undo">' + t('undo') + '</button>' : '');
    ($('.main', root) || root).appendChild(el); clearTimeout(showToast.t); showToast.t = setTimeout(function () { el.remove(); S.toast = null; }, 4500);
  }
  var trashed = [];
  function trashIdx(list) {
    var items = list.map(function (i) { return photos[i]; });
    items.forEach(function (p) { photos.splice(photos.indexOf(p), 1); });
    trashed = items; S.sel.clear(); S.manual = false; S.last = -1;
    rebuildKeep(); showToast({ text: C.p('ph.trashed', items.length), undo: true });
  }
  function rebuildKeep() { var top = scroller ? scroller.scrollTop : 0; build(); if (scroller) { scroller.scrollTop = top; render(); } }
  function pill() { var h = $('.pillhost', root); if (!h) return; h.innerHTML = S.pending ? '<button class="pillnote" data-act="newpill">' + ic('chevD', 16).replace('<svg ', '<svg style="transform:rotate(180deg)" ') + C.p('ph.new', S.pending) + '</button>' : ''; }
  function simulateUpload() {
    var p = { id: 9000 + photos.length, a: 1.5, w: 4000, h: 2667, ts: NOW, art: 3, name: 'IMG_9' + photos.length + '.jpg', folder: 'Photos/2026/11', size: 4.2e6, src: 'exif', fresh: true };
    if (scroller && scroller.scrollTop < 40) { photos.unshift(p); rebuildKeep(); }
    else { S.pendingList = (S.pendingList || []).concat(p); S.pending = S.pendingList.length; pill(); }
  }
  function showInFolder(i) { S.mode = 'drive'; S.lb = -1; S.driveAt = photos[i].folder + ' / ' + photos[i].name; S.sel.clear(); build(); }

  /* ---------- lightbox ---------- */
  var lb, lbDrag = null;
  function fit(p, w, h) { var r = Math.min(w / p.w, h / p.h, 1.0); var s = Math.min(w / p.a, h) ; var ww = Math.min(w, h * p.a), hh = ww / p.a; return [Math.round(ww), Math.round(hh)]; }
  function slideHtml(i, w, h) {
    if (i < 0 || i >= photos.length) return '<div class="lb-slide"></div>';
    var p = photos[i];
    if (p.heic) return '<div class="lb-slide"><div class="lb-card"><div class="tile">' + ic('photo', 34) + '</div><h2>' + t('lb.heic_title') + '</h2><p>' + esc(t('lb.heic_text', { name: p.name })) + '</p><button class="btn primary" data-act="dl1">' + ic('download', 16) + '<span>' + t('download') + ' (' + fmtSize(p.size) + ')</span></button></div></div>';
    var s = fit(p, w, h);
    return '<div class="lb-slide"><div class="lb-img" role="img" aria-label="' + esc(p.name) + '" style="width:' + s[0] + 'px;height:' + s[1] + 'px;background-image:' + C.art(p.art + p.id) + '"></div></div>';
  }
  function openLb(i, keep) {
    S.lb = i; if (!lb || !keep) { var o = $('.lb'); if (o) o.remove(); }
    lb = $('.lb');
    var st = $('#stage'), infoW = (S.info && bp !== 'phone') ? 320 : 0;
    var w = st.clientWidth - infoW - (bp === 'phone' ? 0 : 160), h = st.clientHeight - (bp === 'phone' ? 190 : 130);
    var p = photos[i], d = new Date(p.ts);
    var html = '<div class="lb"' + (keep ? ' style="animation:none"' : '') + ' role="dialog" aria-modal="true" aria-label="' + esc(p.name) + '">' +
      '<div class="lb-track" style="width:100%;transform:translateX(0)">' + '<div style="display:flex;flex:none;width:300%;margin-left:-100%;height:100%">' + [i - 1, i, i + 1].map(function (k) { return '<div style="flex:0 0 33.3334%;min-width:0;height:100%;padding-right:' + infoW + 'px">' + slideHtml(k, w, h).replace('lb-slide', 'lb-slide') + '</div>'; }).join('') + '</div></div>' +
      '<div class="lb-top" style="right:' + infoW + 'px"><button class="ibtn" data-act="lbclose" aria-label="' + t('close') + '">' + ic(bp === 'phone' ? 'chevL' : 'x', 22) + '</button><div class="meta"><div class="d trunc">' + new Intl.DateTimeFormat(C.loc, { dateStyle: 'full' }).format(d) + '</div><div class="n trunc">' + esc(p.name) + '</div></div>' +
      (bp === 'phone' ? '<button class="ibtn" data-act="lbmore" aria-label="' + t('lb.more') + '" aria-haspopup="menu">' + ic('more', 22) + '</button>' :
        '<button class="ibtn" data-act="lbinfo" aria-label="' + t('lb.info') + '" aria-pressed="' + S.info + '">' + ic('info', 22) + '</button><button class="ibtn" data-act="lbshare" aria-label="' + t('share') + '">' + ic('share', 22) + '</button><button class="ibtn" data-act="lbdl" aria-label="' + t('download') + '">' + ic('download', 22) + '</button><button class="ibtn" data-act="lbfolder" aria-label="' + t('ph.show_in_folder') + '" title="' + t('ph.show_in_folder') + '">' + ic('showfolder', 22) + '</button><button class="ibtn danger" data-act="lbtrash" aria-label="' + t('ph.trash') + '">' + ic('trash', 22) + '</button>') + '</div>' +
      (bp === 'phone' ? '<div class="lb-bottom"><button data-act="lbshare" aria-label="' + t('share') + '">' + ic('share', 24) + '</button><button data-act="lbdl" aria-label="' + t('download') + '">' + ic('download', 24) + '</button><button data-act="lbinfo" aria-label="' + t('lb.info') + '" aria-pressed="' + S.info + '">' + ic('info', 24) + '</button><button data-act="lbtrash" aria-label="' + t('ph.trash') + '" style="color:#ff8a7a">' + ic('trash', 24) + '</button></div>' : '') +
      (i > 0 && bp !== 'phone' ? '<button class="lb-arrow prev" data-act="lbprev" aria-label="' + t('lb.prev') + '">' + ic('chevL', 24) + '</button>' : '') + (i < photos.length - 1 && bp !== 'phone' ? '<button class="lb-arrow next" style="right:' + (16 + infoW) + 'px" data-act="lbnext" aria-label="' + t('lb.next') + '">' + ic('chevR', 24) + '</button>' : '') +
      (S.state === 'offline' ? '<div class="lb-status" role="status">' + t('lb.offline') + '</div>' : '') +
      (S.info ? '<aside class="lb-info"' + (S.infoNew ? '' : ' style="animation:none"') + ' aria-label="' + t('lb.info') + '"><div class="grab"></div><dl><div><dt>' + t('lb.taken') + '</dt><dd>' + new Intl.DateTimeFormat(C.loc, { dateStyle: 'full', timeStyle: 'short' }).format(d) + '<div class="src">' + t('lb.src_' + (p.src === 'exif' ? 'exif' : p.src)) + '</div></dd></div><div><dt>' + t('lb.name') + '</dt><dd>' + esc(p.name) + '</dd></div><div><dt>' + t('lb.folder') + '</dt><dd>' + esc(p.folder) + '</dd></div><div><dt>' + t('lb.dims') + '</dt><dd class="num">' + p.w + ' × ' + p.h + ' · ' + (p.w * p.h / 1e6).toFixed(1) + ' MP</dd></div><div><dt>' + t('lb.size') + '</dt><dd class="num">' + fmtSize(p.size) + '</dd></div></dl></aside>' : '') +
      '</div>';
    var tmp = document.createElement('div'); tmp.innerHTML = html;
    if (lb) lb.replaceWith(tmp.firstChild); else ($('#stage')).appendChild(tmp.firstChild);
    lb = $('.lb'); lb.tabIndex = -1; lb.focus({ preventScroll: true });
    lb.addEventListener('pointerdown', lbDown);
    if (!keep) S.fi = i;
    S.infoNew = false;
  }
  function closeLb() { S.lb = -1; S.info = false; var o = $('.lb'); if (o) o.remove(); if (scroller && L && L.pos[S.fi]) { var q = L.pos[S.fi]; if (q.y < scroller.scrollTop || q.y + q.h > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = q.y - scroller.clientHeight / 2; render(); var e = els[S.fi]; if (e) e.focus({ preventScroll: true }); } }
  function lbGo(d) {
    var n = S.lb + d; if (n < 0 || n >= photos.length) return;
    var tr = $('.lb-track > div'), reduce = C.rm || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { S.fi = n; return openLb(n, true); }
    tr.style.transition = 'transform .35s cubic-bezier(.22,.61,.36,1)'; tr.style.transform = 'translateX(' + (-d * 33.3334) + '%)';
    setTimeout(function () { S.fi = n; openLb(n, true); }, 340);
  }
  function lbDown(e) {
    if (e.target.closest('button,a,.lb-info')) return;
    lbDrag = { x: e.clientX, y: e.clientY, t: performance.now(), ax: null, dx: 0, dy: 0 }; lb.setPointerCapture(e.pointerId);
    lb.addEventListener('pointermove', lbMove); lb.addEventListener('pointerup', lbUp); lb.addEventListener('pointercancel', lbUp);
  }
  function lbMove(e) {
    var g = lbDrag; g.dx = e.clientX - g.x; g.dy = e.clientY - g.y;
    if (!g.ax && (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8)) g.ax = Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y';
    var tr = $('.lb-track > div'); tr.style.transition = 'none';
    if (g.ax === 'x') { var edge = (S.lb === 0 && g.dx > 0) || (S.lb === photos.length - 1 && g.dx < 0); tr.style.transform = 'translateX(' + (g.dx * (edge ? .25 : 1)) + 'px)'; }
    if (g.ax === 'y' && g.dy > 0) { tr.style.transform = 'translateY(' + g.dy + 'px) scale(' + (1 - Math.min(.25, g.dy / 1600)) + ')'; lb.style.background = 'rgba(0,0,0,' + (1 - Math.min(1, g.dy / 400)) + ')'; }
  }
  function lbUp() {
    var g = lbDrag, w = lb.clientWidth, v = Math.abs(g.dx) / Math.max(1, performance.now() - g.t); lbDrag = null;
    lb.removeEventListener('pointermove', lbMove); lb.removeEventListener('pointerup', lbUp); lb.removeEventListener('pointercancel', lbUp);
    var tr = $('.lb-track > div');
    if (g.ax === 'x' && (Math.abs(g.dx) > w * .25 || v > .5)) { var d = g.dx < 0 ? 1 : -1; if (S.lb + d >= 0 && S.lb + d < photos.length) { tr.style.transition = 'transform .35s cubic-bezier(.22,.61,.36,1)'; tr.style.transform = 'translateX(' + (-d * w) + 'px)'; setTimeout(function () { S.fi = S.lb + d; openLb(S.lb + d, true); }, 340); return; } }
    if (g.ax === 'y' && g.dy > 120) return closeLb();
    tr.style.transition = 'transform .35s cubic-bezier(.34,1.35,.64,1)'; tr.style.transform = 'translateX(0)'; lb.style.background = '';
  }

  /* ---------- events ---------- */
  function bind() {
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode],[data-nav],[data-tab],[data-zoom],[data-act],.dtick,.ph');
      if (!b) { if (S.menu) { S.menu.remove(); S.menu = null; } return; }
      if (b.dataset.mode) { S.mode = b.dataset.mode; localStorage.setItem('mode', S.mode); S.tab = 'photos'; S.driveAt = ''; S.sel.clear(); S.manual = false; return build(); }
      if (b.dataset.nav) { if (S.mode === 'photos') { if (b.dataset.nav !== 'photos') return toCollections(b.dataset.nav); S.tab = b.dataset.nav; build(); } return; }
      if (b.dataset.tab) { var k = b.dataset.tab; if (k === 'drive') { S.mode = 'drive'; localStorage.setItem('mode', 'drive'); } else if (k === 'photos' && S.mode === 'drive') { S.mode = 'photos'; localStorage.setItem('mode', 'photos'); S.tab = 'photos'; } else if (S.mode === 'photos') { if (k !== 'photos') return toCollections(k); S.tab = k; } S.sel.clear(); S.manual = false; return build(); }
      if (b.dataset.zoom) return zoomTo(b.dataset.zoom);
      if (b.classList.contains('dtick')) { var g = L.groups[b.dataset.g], all = g.items.every(function (i) { return S.sel.has(i); }); g.items.forEach(function (i) { all ? S.sel.delete(i) : S.sel.add(i); }); return setSel(); }
      if (b.classList.contains('ph')) { var i = +b.dataset.i; S.fi = i; if (e.target.closest('.tk')) return toggle(i, e.shiftKey); if (S.sel.size || S.manual) return toggle(i, e.shiftKey); return openLb(i); }
      var a = b.dataset.act;
      if (a === 'select') { S.manual = true; return setSel(); }
      if (a === 'done') { S.sel.clear(); S.manual = false; return setSel(); }
      if (a === 'trash') return trashIdx(Array.from(S.sel));
      if (a === 'dl') return showToast({ text: C.lang === 'en' ? 'Preparing a ZIP of ' + C.p('ph.count', S.sel.size) : C.p('ph.count', S.sel.size) });
      if (a === 'share') return showToast({ text: t('share') });
      if (a === 'folder') return showInFolder(Array.from(S.sel)[0]);
      if (a === 'upload') return showToast({ text: t('ph.drop_text') });
      if (a === 'retry') { S.state = 'loading'; build(); setTimeout(function () { S.state = 'populated'; build(); }, 900); return; }
      if (a === 'newpill') { photos.unshift.apply(photos, S.pendingList.reverse()); S.pendingList = []; S.pending = 0; scroller.scrollTop = 0; return rebuildKeep(); }
      if (a === 'undo') { trashed.forEach(function (p) { photos.push(p); }); photos.sort(function (x, y) { return y.ts - x.ts; }); trashed = []; var t0 = $('.toast', root); if (t0) t0.remove(); return rebuildKeep(); }
      if (a === 'lbclose') return closeLb();
      if (a === 'lbprev') return lbGo(-1);
      if (a === 'lbnext') return lbGo(1);
      if (a === 'lbinfo') { S.info = !S.info; S.infoNew = true; return openLb(S.lb, true); }
      if (a === 'lbtrash') { var ix = S.lb; var p0 = photos[ix]; photos.splice(ix, 1); trashed = [p0]; S.lb = Math.min(ix, photos.length - 1); rebuildKeep(); if (photos.length) openLb(S.lb, true); else S.lb = -1; return showToast({ text: C.p('ph.trashed', 1), undo: true }); }
      if (a === 'lbfolder') return showInFolder(S.lb);
      if (a === 'lbdl' || a === 'dl1' || a === 'lbshare') return showToast({ text: a === 'lbshare' ? t('share') : t('download') });
      if (a === 'lbmore') { var mnu = document.createElement('div'); mnu.className = 'menu'; mnu.style.cssText = 'top:56px;right:12px;background:var(--pv-glass);color:#fff'; mnu.innerHTML = '<button data-act="lbfolder">' + ic('showfolder', 18) + t('ph.show_in_folder') + '</button>'; $('.lb').appendChild(mnu); S.menu = mnu; e.stopPropagation(); return; }
    });
    /* long press = start selection (touch) */
    var lp = null;
    root.addEventListener('pointerdown', function (e) { var el = e.target.closest('.ph'); if (!el || e.pointerType === 'mouse') return; lp = setTimeout(function () { lp = null; S.manual = true; toggle(+el.dataset.i); S.suppress = 1; }, 450); });
    ['pointerup', 'pointermove', 'pointercancel'].forEach(function (n) { root.addEventListener(n, function (e) { if (n === 'pointermove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 2) return; if (lp) { clearTimeout(lp); lp = null; } }); });
    document.addEventListener('keydown', onKey);
    /* scrubber drag */
    root.addEventListener('pointerdown', function (e) { var s = e.target.closest('.scrub'); if (!s) return; s.classList.add('drag'); s.setPointerCapture(e.pointerId); scrubTo(e); var mv = function (ev) { scrubTo(ev); }, up = function () { s.classList.remove('drag'); s.removeEventListener('pointermove', mv); s.removeEventListener('pointerup', up); }; s.addEventListener('pointermove', mv); s.addEventListener('pointerup', up); });
    root.addEventListener('keydown', function (e) { if (e.target.classList && e.target.classList.contains('scrub')) { var d = { ArrowUp: -.04, ArrowDown: .04, PageUp: -.12, PageDown: .12 }[e.key]; if (d) { scroller.scrollTop += d * L.total; e.preventDefault(); } if (e.key === 'Home') scroller.scrollTop = 0; if (e.key === 'End') scroller.scrollTop = 1e9; } });
    /* drag and drop */
    var depth = 0;
    root.addEventListener('dragenter', function (e) { if (S.mode !== 'photos' || S.tab !== 'photos') return; e.preventDefault(); depth++; if (!S.drop) { S.drop = true; build(); } });
    root.addEventListener('dragover', function (e) { e.preventDefault(); });
    root.addEventListener('dragleave', function () { depth--; if (depth <= 0 && S.drop) { S.drop = false; depth = 0; build(); } });
    root.addEventListener('drop', function (e) { e.preventDefault(); depth = 0; S.drop = false; build(); showToast({ text: t('ph.drop_text') }); });
  }
  function zoomTo(z) {
    if (z === S.zoom) return;
    var anchor = null, top = scroller.scrollTop, g = L.groups[groupAt(top)]; anchor = { i: g.items.filter(function (i) { return L.pos[i].y + L.pos[i].h > top; })[0] || g.items[0], off: 0 }; anchor.off = L.pos[anchor.i].y - top;
    S.zoom = z; C.setq('zoom', z); var seg = $$('[data-zoom]', root); build();
    if (L.pos[anchor.i]) { scroller.scrollTop = Math.max(0, L.pos[anchor.i].y - Math.max(anchor.off, 0)); render(); scrubMove(); }
  }
  function $$(s, r) { return C.$$(s, r); }
  function onKey(e) {
    if (e.target.closest && e.target.closest('input,textarea')) return;
    if (S.lb >= 0) {
      if (e.key === 'Escape') { if (S.menu) { S.menu.remove(); S.menu = null; } else if (S.info) { S.info = false; openLb(S.lb, true); } else closeLb(); }
      else if (e.key === 'ArrowLeft') lbGo(-1); else if (e.key === 'ArrowRight') lbGo(1);
      else if (e.key.toLowerCase() === 'i') { S.info = !S.info; S.infoNew = true; openLb(S.lb, true); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { var b = $('[data-act=lbtrash]'); b && b.click(); }
      return;
    }
    if (!scroller) return;
    if (e.key === 'Escape' && (S.sel.size || S.manual)) { S.sel.clear(); S.manual = false; return setSel(); }
    if (e.key === '-' || e.key === '=' || e.key === '+') { var k = ZOOMS.indexOf(S.zoom) + (e.key === '-' ? 1 : -1); if (k >= 0 && k < 3) zoomTo(ZOOMS[k]); return; }
    var f = document.activeElement; if (!f || !f.classList || !f.classList.contains('ph')) return;
    var i = +f.dataset.i, n = i;
    if (e.key === 'ArrowRight') n = i + 1; else if (e.key === 'ArrowLeft') n = i - 1; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = photos.length - 1;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { var q = L.pos[i], cx = q.x + q.w / 2, best = null, bd = 1e9, dirn = e.key === 'ArrowDown' ? 1 : -1; for (var j = i + dirn; j >= 0 && j < photos.length; j += dirn) { var r = L.pos[j]; if (dirn * (r.y - q.y) <= 1) continue; var d = Math.abs(r.x + r.w / 2 - cx); if (d < bd) { bd = d; best = j; } else if (best !== null && dirn * (r.y - L.pos[best].y) > 1) break; } if (best !== null) n = best; }
    else if (e.key === 'Enter') { openLb(i); return e.preventDefault(); }
    else if (e.key === ' ') { toggle(i, e.shiftKey); return e.preventDefault(); }
    else return;
    e.preventDefault(); n = Math.max(0, Math.min(photos.length - 1, n)); if (e.shiftKey && n !== i) { S.sel.add(i); S.sel.add(n); setSel(); }
    S.fi = n; var q2 = L.pos[n]; if (q2.y < scroller.scrollTop + L.hh || q2.y + q2.h > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = q2.y - L.hh - 8; render(); els[n] && els[n].focus({ preventScroll: true });
  }

  /* ---------- boot ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    C.applyEnv();
    var wrap = document.getElementById('stage-wrap'); wrap.setAttribute('data-dev', C.dev); stage = document.getElementById('stage'); root = document.getElementById('root');
    var st = C.q.get('sel'); if (st) { S.sel = new Set(photos.slice(2, 2 + (+st || 5)).map(function (p) { return photos.indexOf(p); })); }
    if (S.state === 'selecting') { S.state = 'populated'; S.sel = new Set([1, 2, 3, 6, 7]); }
    if (S.state === 'drop') { S.state = 'populated'; S.drop = true; }
    if (S.state === 'dropreject') { S.state = 'populated'; S.drop = 'reject'; }
    if (S.state === 'lightbox') { S.state = 'populated'; S.lb = 1; }
    if (S.state === 'info') { S.state = 'populated'; S.lb = 1; S.info = true; }
    if (S.state === 'heic') { S.state = 'populated'; S.lb = photos.findIndex(function (p) { return p.heic; }); }
    if (S.state === 'offlinelb') { S.state = 'offline'; S.lb = 1; }
    if (S.state === 'newpill') { S.state = 'populated'; S.pending = 1; S.pendingList = [{ id: 9999, a: 1.5, w: 4000, h: 2667, ts: NOW, art: 3, name: 'IMG_9999.jpg', folder: 'Photos/2026/11', size: 4e6, src: 'exif', fresh: true }]; }
    var start = true;
    C.observe(stage, function (b, w, ch) { bp = b; if (ch || start) { start = false; build(); if (C.q.get('scroll')) { scroller && (scroller.scrollTop = +C.q.get('scroll')); render(); scrubMove(); } } else if (scroller && Math.abs(scroller.clientWidth - W) > 1 && L) { W = scroller.clientWidth; layout(); render(); scrubBuild(); } });
    bind();
    var stateOpts = [['populated', 'Populated'], ['loading', 'Loading'], ['empty', 'Empty'], ['error', 'Error'], ['offline', 'Offline'], ['selecting', 'Selecting'], ['drop', 'Drag over'], ['dropreject', 'Drag, non-images'], ['lightbox', 'Lightbox'], ['info', 'Lightbox + info'], ['heic', 'HEIC photo'], ['offlinelb', 'Offline lightbox'], ['newpill', 'New photo pill']];
    var cfg = [{ title: 'State', key: 'state', cur: function () { return C.q.get('state') || 'populated'; }, opts: stateOpts, set: function (v) { C.setq('state', v); location.reload(); } },
      { title: 'Zoom', key: 'zoom', cur: function () { return S.zoom; }, opts: [['days', 'Days'], ['months', 'Months'], ['years', 'Years']], set: function (v) { zoomTo(v); } }].concat(C.envGroups(function () { build(); }));
    cfg.push({ title: 'Live', key: 'live', cur: function () { return ''; }, opts: [['up', 'Simulate an upload (SSE)']], set: function () { simulateUpload(); } });
    C.dock(cfg, [{ title: 'Other mockups', html: '<a href="player.html">Media player</a> · <a href="index.html">Index</a>' }]);
  });
})();

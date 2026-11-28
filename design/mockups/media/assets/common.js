/* Shared helpers for the Photos and Player mockups: parameters, icons, original artwork, breakpoint observer, review dock.
   Throw-away mockup code: do not port it. Port the tokens (media.css), the numbers in the specs and the strings (i18n.js). */
(function () {
  var q = new URLSearchParams(location.search);
  var C = window.C = {};
  C.q = q;
  C.lang = (function () { var l = q.get('lang') || localStorage.getItem('lang') || 'en'; return /^(en|zh-Hans|zh-Hant)$/.test(l) ? l : 'en'; })();
  C.theme = q.get('theme') || 'auto';
  C.dev = q.get('dev') || 'auto';
  C.rm = q.get('rm') === '1';
  C.loc = C.lang === 'en' ? 'en' : C.lang === 'zh-Hans' ? 'zh-Hans-CN' : 'zh-Hant-TW';
  C.t = function (k, v) { return I18N.t(C.lang, k, v); };
  C.p = function (k, n, v) { return I18N.plural(C.lang, k, n, v); };
  C.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  C.$ = function (s, r) { return (r || document).querySelector(s); };
  C.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  C.applyEnv = function () {
    var h = document.documentElement; h.lang = C.lang;
    var dark = C.theme === 'dark' || (C.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    h.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.body.classList.toggle('rm', C.rm);
  };

  /* ---- icons: original 24 px line glyphs, 1.75 stroke, round caps ---- */
  var P = {
    photo: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17.5l5-4.8 3.5 3.3 3-2.8 4.5 4.3"/>',
    folder: '<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    albums: '<rect x="3" y="8.5" width="18" height="11.5" rx="3"/><path d="M6.5 5.5h11"/>',
    explore: '<circle cx="12" cy="12" r="9"/><path d="M15.7 8.3l-2.1 5.3-5.3 2.1 2.1-5.3z"/>',
    library: '<rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M9 4v5.5"/>',
    hidden: '<path d="M3 3l18 18M10.6 6.2A9 9 0 0 1 12 6c5 0 8.5 4 9.5 6a12 12 0 0 1-2.6 3.3M6.3 7.7A12 12 0 0 0 2.5 12c1 2 4.5 6 9.5 6a9 9 0 0 0 3.3-.6"/>',
    heart: '<path d="M12 19.5s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.4-7.5 10-7.5 10z"/>',
    trash: '<path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5.5M14 11v5.5"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    shared: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.5-3.2 2.8-5 5.5-5s5 1.8 5.5 5"/><circle cx="17" cy="9.5" r="2.4"/><path d="M16.5 14.2c2.3.1 3.7 1.7 4 4"/>',
    share: '<path d="M12 15V4.5M8 8.2l4-3.7 4 3.7M5 12v6.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V12"/>',
    download: '<path d="M12 4v11M8 11.5l4 4 4-4M5 19.5h14"/>',
    upload: '<path d="M12 16V5M8 8.8l4-4 4 4M5 19.5h14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.2"/>',
    showfolder: '<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9.5 13.5h5M12.5 11l2.5 2.5-2.5 2.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    minus: '<path d="M6 12h12"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevL: '<path d="M15 5l-7 7 7 7"/>', chevR: '<path d="M9 5l7 7-7 7"/>', chevD: '<path d="M5.5 9l6.5 6.5L18.5 9"/>',
    more: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
    alert: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4.2M12 16.8v.2"/>',
    refresh: '<path d="M19.5 11a7.5 7.5 0 1 0-2.2 5.5M19.5 5v6h-6"/>',
    wifioff: '<path d="M3 3l18 18M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 3-2M12 20h.01M19 12.5a10 10 0 0 0-6-3"/>',
    film: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7.5 5v14M16.5 5v14M3 10h4.5M3 14h4.5M16.5 10H21M16.5 14H21"/>',
    filmx: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7.5 5v14M16.5 5v14M3 10h4.5M3 14h4.5M16.5 10H21M16.5 14H21"/><path d="M2 21L22 3" stroke-width="2"/>',
    music: '<path d="M9 17.5V6.5l10-2v11M9 17.5a2.8 2.8 0 1 1-2.8-2.8A2.8 2.8 0 0 1 9 17.5zM19 15.5a2.8 2.8 0 1 1-2.8-2.8A2.8 2.8 0 0 1 19 15.5z"/>',
    skipn: '<path d="M6 6l9 6-9 6zM18 6v12"/>', skipp: '<path d="M18 6l-9 6 9 6zM6 6v12"/>',
    vol: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.8a7.5 7.5 0 0 1 0 10.4"/>',
    vol0: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    cc: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.2 10.3a2.2 2.2 0 1 0 0 3.4M17 10.3a2.2 2.2 0 1 0 0 3.4"/>',
    pip: '<rect x="3" y="5" width="18" height="14" rx="3"/><rect x="12" y="11" width="6.5" height="5" rx="1.4" fill="currentColor" stroke="none"/>',
    full: '<path d="M4 9.5V4h5.5M20 9.5V4h-5.5M4 14.5V20h5.5M20 14.5V20h-5.5"/>',
    fullx: '<path d="M9.5 4v5.5H4M14.5 4v5.5H20M9.5 20v-5.5H4M14.5 20v-5.5H20"/>',
    kbd: '<rect x="2.5" y="6" width="19" height="12" rx="3"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
    speed: '<path d="M4.5 17a8.5 8.5 0 1 1 15 0"/><path d="M12 15.5l4-5"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'
  };
  var FILLED = { play: '<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z"/>', pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.3"/><rect x="13.5" y="5" width="4" height="14" rx="1.3"/>' };
  C.ic = function (n, s, cls) {
    s = s || 22;
    if (FILLED[n]) return '<svg class="ic ' + (cls || '') + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + FILLED[n] + '</svg>';
    if (n === 'back10' || n === 'fwd10') {
      var f = n === 'fwd10';
      return '<svg class="ic ' + (cls || '') + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        (f ? '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v4.5h-4.5"/>' : '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/>') +
        '<text x="12" y="15.4" text-anchor="middle" font-size="8.2" font-weight="700" fill="currentColor" stroke="none" font-family="-apple-system,system-ui,sans-serif">10</text></svg>';
    }
    return '<svg class="ic ' + (cls || '') + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[n] || '') + '</svg>';
  };

  /* ---- original artwork: hills and sun, 8 palettes, any aspect ratio ---- */
  var PAL = [['#bde4ff', '#6db3f2', '#2e6fb7', '#173f73'], ['#d7f0c8', '#8fcf8a', '#3f9a6a', '#1d5a4a'], ['#ffe8f0', '#f6a6c1', '#b45fa6', '#4d2f78'], ['#fff2c2', '#f7c85a', '#e08a3c', '#8a3f2c'],
    ['#cfe3f7', '#93b4de', '#5a6fa8', '#2a2f63'], ['#ffd9c2', '#f59f7a', '#c4534a', '#5a2a3c'], ['#d9f3f0', '#7fcfc8', '#2f8f9c', '#16425c'], ['#e8e0ff', '#b7a4f0', '#6d58c4', '#2c2670']];
  C.palette = function (i) { return PAL[i % PAL.length]; };
  C.art = function (i) {
    var c = PAL[i % PAL.length], sx = 18 + (i * 29) % 64, sy = 20 + (i * 11) % 22, r = 8 + (i * 7) % 7;
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><circle cx="' + sx + '" cy="' + sy + '" r="' + r + '" fill="#fff" opacity=".8"/><path d="M0 66C20 50 36 52 54 62s30 0 46-14v52H0z" fill="' + c[2] + '" opacity=".88"/><path d="M0 80c22-14 40-8 58 0s28 4 42-6v26H0z" fill="' + c[3] + '"/></svg>';
    return "url('data:image/svg+xml," + encodeURIComponent(s).replace(/'/g, '%27') + "')";
  };
  C.artSvg = function (i) {
    var c = PAL[i % PAL.length], id = 'v' + i;
    return '<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient></defs><rect width="160" height="90" fill="url(#' + id + ')"/><circle cx="40" cy="26" r="11" fill="#fff" opacity=".85"/><path d="M0 62C26 44 48 48 76 58s52 0 84-18v50H0z" fill="' + c[2] + '" opacity=".88"/><path d="M0 74c30-16 56-10 84 0s48 4 76-8v24H0z" fill="' + c[3] + '"/></svg>';
  };

  /* ---- breakpoint observer: sets #stage[data-bp] from its own width ---- */
  C.observe = function (stage, cb) {
    function set() { var w = stage.clientWidth, bp = w < 700 ? 'phone' : w < 1100 ? 'tablet' : 'desktop'; var ch = stage.getAttribute('data-bp') !== bp; stage.setAttribute('data-bp', bp); cb && cb(bp, w, ch); }
    new ResizeObserver(set).observe(stage); set();
  };

  /* ---- review dock ---- */
  C.dock = function (cfg, links) {
    var tab = document.createElement('button'); tab.id = 'rv-tab'; tab.textContent = 'Review'; tab.setAttribute('aria-expanded', 'false');
    var d = document.createElement('aside'); d.id = 'rv'; d.setAttribute('aria-label', 'Review'); d.lang = 'en';
    function render() {
      var h = '';
      cfg.forEach(function (g) { h += '<h3>' + g.title + '</h3><div class="row">' + g.opts.map(function (o) { return '<button class="o" data-g="' + g.key + '" data-v="' + o[0] + '" aria-pressed="' + (String(g.cur()) === String(o[0])) + '">' + o[1] + '</button>'; }).join('') + '</div>'; });
      (links || []).forEach(function (l) { h += '<h3>' + l.title + '</h3><p>' + l.html + '</p>'; });
      d.innerHTML = h;
    }
    d.addEventListener('click', function (e) {
      var b = e.target.closest('button.o'); if (!b) return;
      var g = cfg.filter(function (x) { return x.key === b.dataset.g; })[0]; g.set(b.dataset.v); render();
    });
    tab.addEventListener('click', function () { var o = d.classList.toggle('open'); tab.setAttribute('aria-expanded', o); });
    document.body.appendChild(tab); document.body.appendChild(d); render();
    C.dockRender = render;
  };
  C.setq = function (k, v) { C.q.set(k, v); if (k === 'lang') localStorage.setItem('lang', v); history.replaceState(null, '', '?' + C.q.toString() + location.hash); };
  C.envGroups = function (reload) {
    return [
      { title: 'Language', key: 'lang', cur: function () { return C.lang; }, opts: [['en', 'English'], ['zh-Hans', '简体中文'], ['zh-Hant', '繁體中文']], set: function (v) { C.lang = v; C.loc = v === 'en' ? 'en' : v === 'zh-Hans' ? 'zh-Hans-CN' : 'zh-Hant-TW'; C.setq('lang', v); C.applyEnv(); reload(); } },
      { title: 'Appearance', key: 'theme', cur: function () { return C.theme; }, opts: [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], set: function (v) { C.theme = v; C.setq('theme', v); C.applyEnv(); } },
      { title: 'Device', key: 'dev', cur: function () { return C.dev; }, opts: [['auto', 'Window'], ['phone', 'Phone 390'], ['tablet', 'Tablet 834']], set: function (v) { C.dev = v; C.setq('dev', v); document.getElementById('stage-wrap').setAttribute('data-dev', v); } },
      { title: 'Reduced motion', key: 'rm', cur: function () { return C.rm ? '1' : '0'; }, opts: [['0', 'Off'], ['1', 'On']], set: function (v) { C.rm = v === '1'; C.setq('rm', v); C.applyEnv(); } }
    ];
  };
  C.fmtTime = function (s) { s = Math.max(0, Math.floor(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
})();

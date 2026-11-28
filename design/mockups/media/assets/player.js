/* Media player mockup (R-076). A simulated clock stands in for <video>/<audio>; the product uses the real element and the same UI.
   Throw-away renderer: the numbers in design/player-spec.md are the spec. */
(function () {
  var $ = C.$, ic = C.ic, esc = C.esc, t = C.t;
  var DUR = 195, RATES = [.5, .75, 1, 1.25, 1.5, 1.75, 2];
  var NAME = 'Kyoto trip, day 3 (final cut).mp4', SIZE = '2.1 GB';
  var TRACKS = [{ id: 'en', label: 'English', file: 'Kyoto trip, day 3 (final cut).en.srt' }, { id: 'zh-Hans', label: '简体中文', file: 'Kyoto trip, day 3 (final cut).zh-Hans.srt' }, { id: 'zh-Hant', label: '繁體中文', file: 'Kyoto trip, day 3 (final cut).zh-Hant.vtt' }];
  var CUES = {
    'en': [[2, 7, 'We arrived at the temple just after sunrise.'], [8, 15, 'The garden was quiet, and the maples had turned a deep red that none of us expected so early in the season.'], [60, 66, '“Careful on the steps,” Mum said.'], [80, 92, 'Lunch was a bowl of hot noodles by the river.'], [120, 130, 'By the evening everybody was asleep on the train home.']],
    'zh-Hans': [[2, 7, '我们在日出后不久就到了寺庙。'], [8, 15, '庭院里很安静，枫叶已经红得发深，大家都没想到这个季节会这么早。'], [60, 66, '“台阶小心一点，”妈妈说。'], [80, 92, '午饭是在河边吃的一碗热汤面。'], [120, 130, '傍晚回程的火车上，大家都睡着了。']],
    'zh-Hant': [[2, 7, '我們在日出後不久就抵達了寺廟。'], [8, 15, '庭院裡很安靜，楓葉已經紅得發深，大家都沒想到這個季節會這麼早。'], [60, 66, '「階梯小心一點，」媽媽說。'], [80, 92, '午餐是在河邊吃的一碗熱湯麵。'], [120, 130, '傍晚回程的火車上，大家都睡著了。']]
  };
  var S = { state: C.q.get('state') || 'paused', ctx: C.q.get('ctx') || 'preview', t: 0, playing: false, rate: 1, vol: 80, muted: false, subs: C.q.get('subs') || C.lang, menu: null, hide: false, dlg: null, toast: null, buffering: false, autoplay: true, fs: false, next: false, seekLbl: null, live: '' };
  var root, stage, bp = 'desktop', timer = 0, hideT = 0, toastT = 0, tapT = 0, tapN = 0, tapSide = null, seekT = 0, nextT = 0, saveT = 0;
  var audio = function () { return S.state === 'audio'; };

  function saved() { try { return JSON.parse(localStorage.getItem('ch.pos.demo') || 'null'); } catch (e) { return null; } }
  function init() {
    var st = S.state;
    if (st === 'resume') { S.t = 83; S.toast = { kind: 'resume' }; }
    if (st === 'playing') { S.t = 42; S.playing = true; S.hide = false; }
    if (st === 'buffering') { S.t = 42; S.playing = true; S.buffering = true; }
    if (st === 'hidden') { S.t = 61; S.playing = true; S.hide = true; }
    if (st === 'speed') { S.t = 42; S.menu = 'speed'; }
    if (st === 'subs') { S.t = 9; S.menu = 'subs'; S.playing = true; }
    if (st === 'subs-on') { S.t = 9; S.playing = true; }
    if (st === 'more') { S.t = 42; S.menu = 'more'; }
    if (st === 'shortcuts') { S.t = 42; S.dlg = 'shortcuts'; }
    if (st === 'next') { S.t = DUR; S.next = true; }
    if (st === 'seek') { S.t = 42; S.playing = true; S.seekLbl = { side: 'r', n: 20 }; }
    if (st === 'audio') { S.t = 71; S.playing = true; }
    if (st === 'cant' || st === 'error') { S.t = 0; }
    if (S.subs === 'off') S.subs = 'off';
    if (!/^(subs|subs-on)$/.test(st) && !C.q.get('subs')) S.subs = 'off';
  }

  /* ---------- render ---------- */
  function sunX() { return 20 + 120 * (S.t / DUR); }
  function cueText() { var tr = CUES[S.subs]; if (!tr) return ''; for (var i = 0; i < tr.length; i++) if (S.t >= tr[i][0] && S.t < tr[i][1]) return tr[i][2]; return ''; }
  function topbar() {
    var a = audio(), cant = S.state === 'cant', nm = a ? 'Sakura Road' : cant ? 'Wedding highlights 2019.mkv' : NAME;
    return '<div class="pv-top"><button class="ibtn" data-a="close" aria-label="' + t('close') + '">' + ic(bp === 'phone' ? 'chevL' : 'x', 22) + '</button><div class="meta"><div class="d trunc">' + esc(nm) + '</div><div class="n trunc">' + (a ? esc('Harbour Lights · 4:12') : cant ? '4.7 GB · MKV' : SIZE + ' · MP4') + '</div></div>' +
      '<button class="ibtn" data-a="share" aria-label="' + t('share') + '">' + ic('share', 22) + '</button><button class="ibtn" data-a="download" aria-label="' + t('download') + '">' + ic('download', 22) + '</button></div>';
  }
  function bigBtn(cls) { return '<button class="big ' + (cls || '') + '" data-a="play" aria-label="' + (S.playing ? t('pl.pause') : t('pl.play')) + '">' + ic(S.playing ? 'pause' : 'play', 32) + '</button>'; }
  function controls() {
    var a = audio(), pct = S.t / DUR * 100, buf = Math.min(100, pct + 28);
    var row = '<div class="pv-row">' +
      (bp === 'phone' ? '' : '<button class="ibtn lg" data-a="play" aria-label="' + (S.playing ? t('pl.pause') : t('pl.play')) + '">' + ic(S.playing ? 'pause' : 'play', 26) + '</button>') +
      (a ? '<button class="ibtn" data-a="prev" aria-label="' + t('pl.prev') + '">' + ic('skipp', 22) + '</button>' : '') +
      (bp === 'phone' && !a ? '' : '<button class="ibtn" data-a="back10" aria-label="' + t('pl.back10') + '">' + ic('back10', 26) + '</button><button class="ibtn" data-a="fwd10" aria-label="' + t('pl.fwd10') + '">' + ic('fwd10', 26) + '</button>') +
      (a ? '<button class="ibtn" data-a="nextf" aria-label="' + t('pl.next') + '">' + ic('skipn', 22) + '</button>' : '') +
      (bp === 'phone' ? '' : '<div class="pv-vol"><button class="ibtn" data-a="mute" aria-label="' + (S.muted ? t('pl.unmute') : t('pl.mute')) + '">' + ic(S.muted || !S.vol ? 'vol0' : 'vol', 22) + '</button><div class="slider"><input type="range" min="0" max="100" value="' + (S.muted ? 0 : S.vol) + '" aria-label="' + t('pl.volume') + '" data-a="vol"></div></div>') +
      '<span class="time num" aria-hidden="true">' + C.fmtTime(S.t) + ' <span>/ ' + C.fmtTime(DUR) + '</span></span><span class="gap"></span>' +
      (bp === 'phone' ? '' : '<button class="spd" data-a="speedm" aria-haspopup="menu" aria-expanded="' + (S.menu === 'speed') + '" aria-label="' + t('pl.speed') + '">' + S.rate + '×</button>') +
      (a || bp === 'phone' ? '' : '<button class="ibtn" data-a="subsm" aria-haspopup="menu" aria-expanded="' + (S.menu === 'subs') + '" aria-pressed="' + (S.subs !== 'off') + '" aria-label="' + t('pl.subs') + '">' + ic('cc', 22) + '</button>') +
      (bp === 'phone' ? '<button class="ibtn" data-a="subsm" aria-pressed="' + (S.subs !== 'off') + '" aria-label="' + t('pl.subs') + '">' + ic('cc', 22) + '</button><button class="ibtn" data-a="morem" aria-haspopup="menu" aria-expanded="' + (S.menu === 'more') + '" aria-label="' + t('pl.more') + '">' + ic('more', 22) + '</button>' : (a ? '' : '<button class="ibtn" data-a="pip" aria-label="' + t('pl.pip') + '">' + ic('pip', 22) + '</button>')) +
      (a ? '' : '<button class="ibtn" data-a="full" aria-label="' + (S.fs ? t('pl.exit_fullscreen') : t('pl.fullscreen')) + '">' + ic(S.fs ? 'fullx' : 'full', 22) + '</button>') +
      (bp !== 'phone' ? '<button class="ibtn" data-a="kbd" aria-label="' + t('pl.shortcuts') + '">' + ic('kbd', 22) + '</button>' : '') + '</div>';
    return '<div class="pv-ctl"><div class="pv-scrub" role="slider" tabindex="0" aria-label="' + t('pl.seek') + '" aria-valuemin="0" aria-valuemax="' + DUR + '" aria-valuenow="' + Math.floor(S.t) + '" aria-valuetext="' + C.fmtTime(S.t) + ' / ' + C.fmtTime(DUR) + '"><i class="buf" style="width:' + buf + '%"></i><i class="pos" style="width:' + pct + '%"></i><i class="knob" style="left:' + pct + '%"></i><span class="pv-tip" style="left:' + pct + '%">' + C.fmtTime(S.t) + '</span></div>' + row + '</div>';
  }
  function menuHtml() {
    var m = S.menu; if (!m) return '';
    var h = '<div class="pv-menu" role="menu" aria-label="">';
    function speedList() { return RATES.map(function (r) { return '<button role="menuitemradio" aria-checked="' + (S.rate === r) + '" data-rate="' + r + '"><span class="chk">' + (S.rate === r ? ic('check', 18) : '') + '</span>' + (r === 1 ? t('pl.normal') : r + '×') + '</button>'; }).join(''); }
    function subsList() { return '<button role="menuitemradio" aria-checked="' + (S.subs === 'off') + '" data-sub="off"><span class="chk">' + (S.subs === 'off' ? ic('check', 18) : '') + '</span>' + t('pl.subs_off') + '</button>' + TRACKS.map(function (k) { return '<button role="menuitemradio" aria-checked="' + (S.subs === k.id) + '" data-sub="' + k.id + '" lang="' + k.id + '"><span class="chk">' + (S.subs === k.id ? ic('check', 18) : '') + '</span>' + k.label + '</button>'; }).join('') + '<div class="hint">' + t('pl.subs_hint') + '</div>'; }
    if (m === 'speed') h += '<h3>' + t('pl.speed') + '</h3>' + speedList();
    else if (m === 'subs') h += '<h3>' + t('pl.subs') + '</h3>' + subsList();
    else {
      h += '<button role="menuitem" data-a="speedm">' + ic('speed', 18) + t('pl.speed') + '<span class="sub">' + (S.rate === 1 ? t('pl.normal') : S.rate + '×') + '</span></button>';
      h += '<button role="menuitem" data-a="pip">' + ic('pip', 18) + t('pl.pip') + '</button>';
      h += '<div class="sw" role="menuitemcheckbox" aria-checked="' + S.autoplay + '" tabindex="0" data-a="auto"><span>' + t('pl.autoplay') + '</span><i class="sw-sw ' + (S.autoplay ? 'on' : '') + '"></i></div>';
    }
    return h + '</div>';
  }
  function shortcuts() {
    function r(l, k) { return '<div class="kr"><span>' + l + '</span><span>' + k.map(function (x) { return '<kbd>' + x + '</kbd>'; }).join('') + '</span></div>'; }
    return '<div class="pv-dlg" data-a="dlgbg"><div class="pv-sheet" role="dialog" aria-modal="true" aria-labelledby="sc-h"><div class="hd"><h2 id="sc-h">' + t('pl.shortcuts') + '</h2><button class="ibtn" data-a="dlgclose" aria-label="' + t('close') + '">' + ic('x', 20) + '</button></div><div class="grp"><div>' +
      '<h3>' + t('sc.playback') + '</h3>' + r(t('sc.play_pause'), ['Space', 'K']) + r(t('sc.speed_down'), ['&lt;']) + r(t('sc.speed_up'), ['&gt;']) + r(t('sc.subs'), ['C']) +
      '<h3>' + t('sc.seek') + '</h3>' + r(t('sc.back10'), ['J']) + r(t('sc.fwd10'), ['L']) + r(t('sc.back5'), ['←']) + r(t('sc.fwd5'), ['→']) + r(t('sc.jump'), ['0–9']) + r(t('sc.start_end'), ['Home', 'End']) +
      '</div><div><h3>' + t('sc.volume') + '</h3>' + r(t('sc.vol_up'), ['↑']) + r(t('sc.vol_down'), ['↓']) + r(t('sc.mute'), ['M']) +
      '<h3>' + t('sc.view') + '</h3>' + r(t('sc.fullscreen'), ['F']) + r(t('sc.pip'), ['P']) + r(t('sc.show'), ['?']) + r(t('sc.close'), ['Esc']) +
      '<h3>' + t('sc.files') + '</h3>' + r(t('sc.next'), ['N']) + r(t('sc.prev'), ['B']) + '</div></div></div></div>';
  }
  function surface() {
    var st = S.state;
    if (st === 'cant' || st === 'error') {
      var cant = st === 'cant';
      return '<div class="pv-cant"><div class="tile">' + ic(cant ? 'filmx' : 'wifioff', 34) + '</div><h2>' + t(cant ? 'pl.cant_title' : 'pl.err_title') + '</h2><p>' + (cant ? esc(t('pl.cant_text', { fmt: 'MKV', name: 'Wedding highlights 2019.mkv' })) : t('pl.err_text')) + '</p>' + (cant ? '<span class="mono">' + esc(t('pl.cant_detail', { c: 'Matroska', v: 'HEVC' })) + '</span>' : '') +
        (cant ? '<button class="btn primary" data-a="download">' + ic('download', 16) + '<span>' + esc(t('pl.download_size', { size: '4.7 GB' })) + '</span></button>' : '<button class="btn primary" data-a="retry">' + ic('refresh', 16) + '<span>' + t('retry') + '</span></button>') + '</div>';
    }
    if (audio()) {
      var c = C.palette(2);
      return '<div class="pv-audio"><div class="amb" style="background:radial-gradient(circle at 30% 30%,' + c[1] + ',transparent 60%),radial-gradient(circle at 70% 70%,' + c[2] + ',transparent 60%)"></div><div class="cover">' + C.artSvg(2) + '</div><h2>Sakura Road</h2><div class="art">' + t('pl.unknown_artist') + '</div><div class="alb">Harbour Lights</div></div>';
    }
    return '<div class="pv-video"><div class="pv-frame">' + C.artSvg(1).replace('cx="40"', 'cx="' + sunX() + '"') + '</div></div>';
  }
  function render() {
    var st = S.state, media = st !== 'cant' && st !== 'error', keepCtl = audio();
    var hide = S.hide && S.playing && !S.menu && !S.dlg && !keepCtl && media;
    var h = '<div class="pv ' + (S.playing ? 'playing ' : '') + (hide ? 'hide ' : '') + (S.seekLbl ? 'seeking ' : '') + '" tabindex="-1" data-bp="' + bp + '">' + surface();
    if (media) {
      var cue = cueText();
      if (cue && !audio()) h += '<div class="pv-cue" lang="' + S.subs + '" aria-hidden="true"><span>' + esc(cue) + '</span></div>';
      if (S.buffering) h += '<div class="pv-spin" role="status" aria-label="' + t('pl.buffering') + '"></div>';
      if (!audio()) h += '<div class="pv-mid">' + '<div class="solo">' + (S.buffering ? '' : bigBtn()) + '</div><div class="trio"><button class="ibtn" data-a="back10" aria-label="' + t('pl.back10') + '">' + ic('back10', 28) + '</button>' + (S.buffering ? '<span style="width:72px"></span>' : bigBtn()) + '<button class="ibtn" data-a="fwd10" aria-label="' + t('pl.fwd10') + '">' + ic('fwd10', 28) + '</button></div></div>';
      if (S.seekLbl) h += '<div class="pv-seek ' + S.seekLbl.side + '"><span class="rip"></span><span class="lbl">' + (S.seekLbl.side === 'r' ? ic('chevR', 28) + ic('chevR', 28).replace('<svg ', '<svg style="margin-top:-28px;margin-left:12px" ') : ic('chevL', 28) + ic('chevL', 28).replace('<svg ', '<svg style="margin-top:-28px;margin-left:-12px" ')) + '<span class="num">' + (S.seekLbl.side === 'r' ? '+' : '−') + t('pl.seconds', { n: S.seekLbl.n }) + '</span></span></div>';
    }
    h += topbar();
    if (media) h += controls();
    if (S.toast && S.toast.kind === 'resume') h += '<div class="pv-toast" role="status"><span>' + t('pl.resumed', { t: C.fmtTime(83) }) + '</span><button class="btn" data-a="startover">' + t('pl.start_over') + '</button></div>';
    if (S.toast && S.toast.kind === 'speed') h += '<div class="pv-live" role="status">' + t('pl.speed_set', { s: S.rate }) + '</div>';
    if (S.next) h += '<div class="pv-next" role="alertdialog" aria-label="' + t('pl.next') + '"><div style="font-size:14px;font-weight:600;overflow-wrap:anywhere">' + esc(t('pl.next_in', { name: 'Kyoto trip, day 4.mp4', n: 5 })) + '</div><div class="bar2"><i></i></div><div class="row"><button class="btn" data-a="nextcancel">' + t('cancel') + '</button><button class="btn primary" data-a="nextgo">' + t('pl.next') + '</button></div></div>';
    h += menuHtml();
    if (S.dlg === 'shortcuts') h += shortcuts();
    h += '</div>';
    if (S.ctx === 'share') h = '<div class="page-embed"><div class="pv-embed">' + h + '</div><h1 lang="' + C.lang + '">' + esc(NAME) + '</h1><p class="small">' + t('download') + ' · ' + SIZE + '</p></div>';
    var keep = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.a;
    root.innerHTML = h;
    if (S.ctx === 'share') $('.pv-embed', root).style.cssText = 'margin-top:0';
    if (keep) { var again = $('[data-a="' + keep + '"]', root); again && again.focus({ preventScroll: true }); }
  }
  function patch() {   // cheap per-tick update, keeps focus and hover
    var pct = S.t / DUR * 100;
    var p = $('.pos', root); if (!p) return;
    p.style.width = pct + '%'; $('.knob', root).style.left = pct + '%'; var tip = $('.pv-tip', root); tip.style.left = pct + '%'; tip.textContent = C.fmtTime(S.t);
    $('.buf', root).style.width = Math.min(100, pct + 28) + '%';
    var tm = $('.time', root); tm.innerHTML = C.fmtTime(S.t) + ' <span>/ ' + C.fmtTime(DUR) + '</span>';
    var sc = $('.pv-scrub', root); sc.setAttribute('aria-valuenow', Math.floor(S.t)); sc.setAttribute('aria-valuetext', C.fmtTime(S.t) + ' / ' + C.fmtTime(DUR));
    var sun = $('.pv-frame svg circle', root); if (sun) sun.setAttribute('cx', sunX());
    var cue = cueText(), cc = $('.pv-cue', root);
    if (cue && !cc) { render(); } else if (!cue && cc) cc.remove(); else if (cc && $('span', cc).textContent !== cue) $('span', cc).textContent = cue;
  }

  /* ---------- behaviour ---------- */
  function start() { clearInterval(timer); timer = setInterval(function () { if (!S.playing || S.buffering) return; S.t += .25 * S.rate; if (S.t >= DUR) { S.t = DUR; S.playing = false; if (S.autoplay && !audio()) { S.next = true; } render(); return; } patch(); }, 250); }
  function bump() { if (!S.hide) return; S.hide = false; render(); }
  function armHide() { S.hide = false; clearTimeout(hideT); hideT = setTimeout(function () { var f = document.activeElement; if (S.playing && !S.menu && !S.dlg && !(f && f.closest && f.closest('.pv-ctl'))) { S.hide = true; render(); } }, 3000); }
  function seek(d, abs) { var n = abs ? d : S.t + d; S.t = Math.max(0, Math.min(DUR, n)); var wasBuf = abs; if (wasBuf) { S.buffering = true; render(); setTimeout(function () { S.buffering = false; render(); }, 600); } else render(); }
  function toggle() { S.playing = !S.playing; S.toast = null; S.next = false; if (S.t >= DUR) S.t = 0; render(); armHide(); announce(S.playing ? t('pl.live_playing') : t('pl.live_paused')); }
  function announce(s) { var l = $('#live'); if (l) l.textContent = s; }
  function setRate(r) { S.rate = Math.max(.5, Math.min(2, r)); S.toast = { kind: 'speed' }; S.menu = null; render(); clearTimeout(toastT); toastT = setTimeout(function () { S.toast = null; render(); }, 1200); }
  function stepRate(d) { var i = RATES.indexOf(S.rate) + d; if (i >= 0 && i < RATES.length) setRate(RATES[i]); }
  function flashSeek(side, n) { S.seekLbl = { side: side, n: n }; render(); clearTimeout(seekT); seekT = setTimeout(function () { S.seekLbl = null; tapN = 0; render(); }, 700); }
  function onKey(e) {
    if (e.target.closest && e.target.closest('input[type=text],textarea')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key, used = true;
    if (S.dlg) { if (k === 'Escape' || k === '?') { S.dlg = null; render(); } return; }
    if (S.menu) { if (k === 'Escape') { S.menu = null; render(); return; } var items = C.$$('.pv-menu button,.pv-menu .sw', root); var i = items.indexOf(document.activeElement); if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); items[(i + (k === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); return; } if ((k === 'Enter' || k === ' ') && document.activeElement && document.activeElement.closest('.pv-menu')) { return; } }
    if (S.state === 'cant' || S.state === 'error') { if (k === 'Escape') { /* close */ } return; }
    switch (k) {
      case ' ': if (document.activeElement && document.activeElement.tagName === 'BUTTON') { used = false; break; } toggle(); break;
      case 'k': case 'K': toggle(); break;
      case 'j': case 'J': seek(-10); flashSeek('l', 10); break;
      case 'l': case 'L': seek(10); flashSeek('r', 10); break;
      case 'ArrowLeft': seek(-5); break;
      case 'ArrowRight': seek(5); break;
      case 'ArrowUp': S.vol = Math.min(100, S.vol + 5); S.muted = false; render(); break;
      case 'ArrowDown': S.vol = Math.max(0, S.vol - 5); render(); break;
      case 'm': case 'M': S.muted = !S.muted; render(); break;
      case 'f': case 'F': fs(); break;
      case 'c': case 'C': S.subs = S.subs === 'off' ? C.lang : 'off'; render(); announce(t('pl.live_subs', { l: S.subs === 'off' ? t('pl.subs_off') : S.subs })); break;
      case 'p': case 'P': pip(); break;
      case '<': stepRate(-1); break; case '>': stepRate(1); break;
      case 'Home': seek(0, true); break; case 'End': seek(DUR - 1, true); break;
      case '?': S.dlg = 'shortcuts'; render(); break;
      case 'Escape': if (S.fs) fs(); else used = false; break;
      default: if (/^[0-9]$/.test(k)) seek(DUR * (+k) / 10, true); else used = false;
    }
    if (used) { e.preventDefault(); armHide(); }
  }
  function fs() { var el = $('.pv', root); if (document.fullscreenElement) { document.exitFullscreen(); S.fs = false; } else if (el.requestFullscreen) { el.requestFullscreen().catch(function () { }); S.fs = true; } else S.fs = !S.fs; render(); }
  function pip() { S.toast = null; }
  function bind() {
    root.addEventListener('click', function (e) {
      var r = e.target.closest('[data-rate]'); if (r) return setRate(+r.dataset.rate);
      var s = e.target.closest('[data-sub]'); if (s) { S.subs = s.dataset.sub; S.menu = null; render(); return announce(t('pl.live_subs', { l: S.subs })); }
      var b = e.target.closest('[data-a]'); if (!b) { if (S.menu) { S.menu = null; render(); } return; }
      var a = b.dataset.a;
      if (a === 'vol') return;
      if (a === 'play') return toggle();
      if (a === 'back10') { seek(-10); return flashSeek('l', 10); } if (a === 'fwd10') { seek(10); return flashSeek('r', 10); }
      if (a === 'mute') { S.muted = !S.muted; return render(); }
      if (a === 'speedm') { S.menu = S.menu === 'speed' ? null : 'speed'; return render(); }
      if (a === 'subsm') { S.menu = S.menu === 'subs' ? null : 'subs'; return render(); }
      if (a === 'morem') { S.menu = S.menu === 'more' ? null : 'more'; return render(); }
      if (a === 'auto') { S.autoplay = !S.autoplay; return render(); }
      if (a === 'full') return fs(); if (a === 'kbd') { S.dlg = 'shortcuts'; return render(); } if (a === 'dlgclose' || (a === 'dlgbg' && e.target === b)) { S.dlg = null; return render(); }
      if (a === 'startover') { S.t = 0; S.toast = null; return render(); }
      if (a === 'nextcancel') { S.next = false; return render(); } if (a === 'nextgo') { S.next = false; S.t = 0; S.playing = true; return render(); }
      if (a === 'retry') { S.state = 'paused'; return render(); }
      if (a === 'download' || a === 'share' || a === 'pip' || a === 'close') { var tt = document.createElement('div'); tt.className = 'pv-live'; tt.textContent = a === 'download' ? t('download') : a === 'share' ? t('share') : a === 'pip' ? t('pl.pip') : t('close'); $('.pv', root).appendChild(tt); setTimeout(function () { tt.remove(); }, 1200); }
    });
    root.addEventListener('input', function (e) { if (e.target.dataset.a === 'vol') { S.vol = +e.target.value; S.muted = false; var b = $('[data-a=mute]', root); } });
    /* scrubber drag */
    root.addEventListener('pointerdown', function (e) {
      var sc = e.target.closest('.pv-scrub');
      if (sc) { sc.classList.add('drag'); sc.setPointerCapture(e.pointerId); var mv = function (ev) { var r = sc.getBoundingClientRect(); S.t = Math.max(0, Math.min(DUR, (ev.clientX - r.left) / r.width * DUR)); patch(); }; mv(e); var up = function () { sc.classList.remove('drag'); sc.removeEventListener('pointermove', mv); sc.removeEventListener('pointerup', up); render(); }; sc.addEventListener('pointermove', mv); sc.addEventListener('pointerup', up); return; }
      var v = e.target.closest('.pv-video,.pv-mid,.pv-audio,.pv-frame'); if (!v || e.target.closest('button,.pv-ctl,.pv-top')) return;
      var r2 = $('.pv', root).getBoundingClientRect(), x = (e.clientX - r2.left) / r2.width, side = x < .34 ? 'l' : x > .66 ? 'r' : 'c';
      if (e.pointerType === 'mouse') { tapN++; clearTimeout(tapT); tapT = setTimeout(function () { if (tapN === 1) toggle(); tapN = 0; }, 260); if (tapN === 2) { clearTimeout(tapT); tapN = 0; if (side === 'c') fs(); else { seek(side === 'r' ? 10 : -10); flashSeek(side, 10); } } return; }
      /* touch: single tap shows or hides controls; double tap seeks, repeated taps add 10 s each; centre double tap play/pause */
      clearTimeout(tapT); tapN++; var cum = tapN;
      if (tapN >= 2 && side !== 'c') { seek(side === 'r' ? 10 : -10); flashSeek(side, 10 * (tapN - 1)); tapT = setTimeout(function () { tapN = 0; }, 400); return; }
      if (tapN >= 2 && side === 'c') { tapN = 0; return toggle(); }
      tapT = setTimeout(function () { tapN = 0; S.hide = !S.hide && S.playing ? true : false; if (!S.hide) armHide(); render(); }, 260);
    });
    root.addEventListener('pointermove', function (e) { if (e.pointerType !== 'mouse') return; if (S.hide) { S.hide = false; render(); } armHide(); });
    root.addEventListener('keydown', function (e) { var sc = e.target.closest && e.target.closest('.pv-scrub'); if (sc) { var d = { ArrowLeft: -5, ArrowRight: 5, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); seek(d); } } if (e.target.dataset && e.target.dataset.a === 'auto' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); S.autoplay = !S.autoplay; render(); } });
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', function () { S.fs = !!document.fullscreenElement; render(); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    C.applyEnv(); init();
    document.getElementById('stage-wrap').setAttribute('data-dev', C.dev); stage = document.getElementById('stage'); root = document.getElementById('root');
    if (S.ctx === 'share') stage.style.background = 'var(--bg)';
    C.observe(stage, function (b) { var ch = b !== bp; bp = b; if (ch || !root.firstChild) render(); });
    bind(); start();
    var states = [['paused', 'Paused'], ['resume', 'Resume toast'], ['playing', 'Playing, controls shown'], ['hidden', 'Playing, controls hidden'], ['buffering', 'Buffering'], ['subs-on', 'Subtitles on'], ['speed', 'Speed menu'], ['subs', 'Subtitles menu'], ['more', 'More menu (phone)'], ['shortcuts', 'Shortcuts'], ['seek', 'Double-tap seek'], ['next', 'Autoplay next'], ['audio', 'Audio'], ['cant', 'Unsupported format'], ['error', 'Load error']];
    var cfg = [{ title: 'State', key: 'state', cur: function () { return S.state; }, opts: states, set: function (v) { C.setq('state', v); location.reload(); } },
      { title: 'Context', key: 'ctx', cur: function () { return S.ctx; }, opts: [['preview', 'Preview layer'], ['share', 'Public share page']], set: function (v) { C.setq('ctx', v); location.reload(); } }].concat(C.envGroups(function () { render(); }));
    C.dock(cfg, [{ title: 'Other mockups', html: '<a href="photos.html">Photos mode</a> · <a href="index.html">Index</a>' }]);
    var lv = document.createElement('div'); lv.id = 'live'; lv.className = 'sr'; lv.setAttribute('role', 'status'); document.body.appendChild(lv);
    if (S.state === 'resume') setTimeout(function () { S.toast = null; render(); }, 6000);
  });
})();

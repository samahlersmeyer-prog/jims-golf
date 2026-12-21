(function () {
  const $ = s => document.querySelector(s), app = $('#app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LIE = { tee: 'Tee', F: 'Fairway', R: 'Rough', B: 'Bunker', T: 'Trees', G: 'Green', H: 'Holed' };
  const FROM = { tee: 'the tee', F: 'the fairway', R: 'the rough', B: 'the bunker', T: 'the trees' };
  const CATNAME = Object.fromEntries(SG.CATS);
  const sg = (x, n = 1) => { const v = Math.abs(x).toFixed(n); return (+v === 0 ? '' : x > 0 ? '+' : '−') + v; };
  const toPar = n => n === 0 ? 'E' : n > 0 ? '+' + n : '−' + -n;
  const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  const dist = p => p.l === 'G' ? p.d + ' ft' : p.l === 'H' ? '' : p.d + ' yd';
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const buzz = ms => { try { navigator.vibrate?.(ms); } catch { } };
  const clone = x => JSON.parse(JSON.stringify(x));
  const ui = { edit: null, so: false };

  /* ---------- round state ---------- */
  const A = () => DB.active, H = () => A().holes[A().i], C = () => A().course.holes[A().i];
  const pos = (h, i) => i === 0 ? { l: 'tee', d: SG.teeYds(h, C()) } : h.s[i - 1];
  let past = []; // undo for the hole on screen
  const mark = () => { past.push({ i: A().i, h: clone(H()) }); if (past.length > 40) past.shift(); };
  const saveHole = () => { DB.save('active'); draw(); };

  // Jim's own median drive once there are 8 measured ones; 230 until then
  function usualDrive() {
    const a = [];
    DB.rounds.forEach(r => r.holes.forEach((h, i) => { const c = r.course.holes[i], s = h.s[0]; if (c.par > 3 && s && 'FR'.includes(s.l) && !s.e && !s.p) a.push(SG.teeYds(h, c) - s.d); }));
    return a.length < 8 ? 230 : a.sort((x, y) => x - y)[a.length >> 1];
  }
  const snap = d => d > 50 ? Math.round(d / 5) * 5 : Math.max(1, Math.round(d));
  function guess(from, l) {
    if (l === 'G') return from.d > 50 ? 25 : 8;
    if (from.l === 'tee' && C().par > 3) return snap(Math.max(from.d - usualDrive() + (l === 'T' ? 30 : 0), 10));
    return from.d <= 50 ? 8 : from.d <= 230 ? 15 : snap(from.d - 190);
  }

  function finish(l) { // where the shot finished
    ui.typing = false;
    const h = H();
    if (ui.edit !== null) return relabel(l);
    const from = pos(h, h.s.length); mark(); buzz(12);
    if (h.pen === 2) { const p = SG.last(h); p.l = l; p.p = (p.p || 0) + 1; delete h.pen; return saveHole(); } // unplayable: the last shot ends at the drop
    if (l === 'same') h.s.push({ l: from.l, d: from.d, ...(from.e ? { e: 1 } : {}), p: 1 });
    else h.s.push(l === 'H' ? { l, d: 0 } : { l, d: guess(from, l), e: 1, ...(h.pen ? { p: 1 } : {}) });
    delete h.pen; saveHole(); if (l !== 'same') autoSpot(from, SG.last(h));
  }
  function relabel(l) {
    const h = H(), p = h.s[ui.edit - 1]; mark(); buzz(12);
    if (p.l === 'G' && l !== 'G') { delete h.pt; delete h.px; p.d = 15; p.e = 1; }
    if (p.l !== 'G' && l === 'G') { p.d = 20; p.e = 1; }
    p.l = l; saveHole();
  }
  let sliding = null;
  function setDist(d, quiet) { // change the distance of the position on screen
    const h = H(), k = ui.edit ?? h.s.length, p = pos(h, k), top = p.l === 'G' ? 100 : 700;
    d = Math.min(top, Math.max(1, Math.round(d)));
    if (!quiet || sliding !== k) mark();
    sliding = quiet ? k : null;
    if (k === 0) h.y = d; else { p.d = d; delete p.e; delete p.g; }
    DB.save('active');
    if (!quiet) return draw();
    const n = $('#num'), s = $('#slide'); if (n) n.textContent = d; $('#hint').textContent = ''; if (s && document.activeElement !== s) s.value = toSlider(d, span(p));
  }
  const step = (dir, quiet) => { buzz(6); setDist(pos(H(), ui.edit ?? H().s.length).d + dir, quiet); };
  // Slider is finer near the hole, where a few yards matter most
  const span = p => p.l === 'G' ? 80 : C().yds + (p.l === 'tee' ? 60 : 0); // from the card, never from the number being dragged
  const toSlider = (d, m) => Math.round(1000 * Math.pow(Math.min(1, (d - 1) / (m - 1)), 1 / 1.6));
  const fromSlider = (v, m) => { const d = 1 + (m - 1) * Math.pow(v / 1000, 1.6); return d > 120 ? Math.round(d / 5) * 5 : Math.round(d); };

  /* ---------- GPS ---------- */
  const gps = { id: null, fix: null, err: '', want: null };
  const greens = () => DB.course(A().course.id).greens, green = () => DB.green(A().course.id, A().i);
  function gpsOn() {
    if (gps.id !== null) return;
    if (!navigator.geolocation) { gps.err = 'This phone has no GPS here. Use the slider.'; return; }
    gps.id = navigator.geolocation.watchPosition(p => {
      gps.fix = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() }; gps.err = '';
      if (gps.want && fresh()) { const f = gps.want; gps.want = null; f(); } else gpsLabel();
    }, e => {
      gps.err = e.code === 1 ? 'Location is off for this app. Turn it on in Chrome’s site settings, or use the slider.' : 'No GPS signal yet. Use the slider for now.';
      const asked = !!gps.want && !gps.auto; gps.want = null; if (e.code === 1) { gpsOff(); delete DB.set.gps; DB.save('set'); } gpsLabel(asked); // stay quiet unless he tapped the button
    }, { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 });
  }
  const gpsOff = () => { if (gps.id !== null) navigator.geolocation.clearWatch(gps.id); gps.id = null; gps.fix = null; gps.want = null; };
  const fresh = (ms = 15000) => gps.fix && Date.now() - gps.fix.t < ms && gps.fix.acc <= 20;
  function whenFixed(f, auto) {
    gps.auto = auto; if (!fresh(auto ? 5000 : 15000)) gpsOff(); // a still phone may stop reporting, and he may have walked: ask again
    gpsOn(); if (fresh()) return f();
    const at = A().i + ':' + H().s.length; const w = gps.want = () => { if (A() && location.hash === '#play' && at === A().i + ':' + H().s.length) f(); };
    setTimeout(() => { if (gps.want === w) { gps.want = null; gpsLabel(); if (!auto) toast('GPS is weak here. Try again, or use the slider.'); } }, 12000);
    gpsLabel();
  }
  const myYards = () => SG.yards(gps.fix, green());
  function gpsLabel(say) {
    const b = $('#gps'); if (!b) return;
    if (gps.err && say) toast(gps.err);
    const saving = b.dataset.act === 'savegreen';
    b.textContent = gps.want ? 'Finding you…' : saving ? b.dataset.label : fresh() ? `Use my spot: ${myYards()} yd` : 'Use my spot (GPS)';
  }
  function useSpot() {
    whenFixed(() => { const d = myYards(); if (d > 700) return toast('You’re too far from this green. Check the hole number.'); buzz(20); setDist(d); });
  }
  // Only fills in over the app's own guess, and only if it fits the shot (he may be logging late, from the cart)
  function autoSpot(from, p) {
    if (!DB.set.gps || !green() || !'FRBT'.includes(p.l)) return;
    whenFixed(() => { const d = myYards(), went = from.d - d; if (!p.e || d < 1 || went < -20 || went > 350) return gpsLabel(); p.d = d; delete p.e; p.g = 1; DB.save('active'); buzz(20); draw(); }, true);
  }
  function saveGreen() {
    whenFixed(() => {
      const g = greens(), i = A().i, old = g[i]; g[i] = { lat: gps.fix.lat, lon: gps.fix.lon }; DB.save('courses'); buzz(20); draw();
      toast(`Green ${i + 1} saved. GPS yardage works here from now on.`, 'Undo', () => { if (old) g[i] = old; else delete g[i]; DB.save('courses'); draw(); });
    });
  }

  /* ---------- keep screen on (optional) ---------- */
  let lock = null;
  async function awake(on) {
    try { if (on && DB.set.awake && !lock) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; } else if (!on && lock) await lock.release(); } catch { lock = null; }
  }

  /* ---------- put it on the home screen ---------- */
  let installer = null;
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (route()[0] === 'home') draw(); });
  window.addEventListener('appinstalled', () => { installer = null; ui.added = true; if (route()[0] === 'home') draw(); });
  function installCard() {
    if (installed() || A()) return '';
    if (ui.added) return '<section class="note"><p><b>It’s on your phone.</b> Close this and open Jim’s Golf from its icon.</p></section>';
    if (installer) return `<section class="note"><p><b>Put this on your home screen</b> so it opens like an app and works with no signal.</p>${btn('install', 'Add to home screen', 'main')}</section>`;
    const ua = navigator.userAgent, apple = /iPhone|iPad/.test(ua), samsung = /SamsungBrowser/.test(ua), where = apple ? 'Safari' : 'Chrome';
    const how = apple ? 'In Safari, tap the Share button (a square with an arrow), then Add to Home Screen.' : samsung ? 'Tap the 3 lines at the bottom right, then “Add page to” or “Add to”, then Home screen.' : 'In Chrome, tap the 3 dots at the top right, then Add to Home screen.';
    return `<section class="note"><p><b>Put this on your home screen.</b> ${how}</p><p>Don’t see that? You may be inside another app. Copy the link and open it in ${where}.</p>${btn('copylink', 'Copy the link', 'ghost')}</section>`;
  }

  /* ---------- pieces ---------- */
  const btn = (act, label, cls = '', extra = '') => `<button type="button" class="${cls}" data-act="${act}" ${extra}>${label}</button>`;
  const head = (title, back, label = 'Back') => `<header class="top">${back ? `<a class="back" href="${back}">${label}</a>` : ''}<h1>${title}</h1></header>`;
  const lies = (list, on) => `<div class="lies">${list.map(l => btn('lie', LIE[l], 'lie l' + l, `data-v="${l}" aria-pressed="${on === l}"`)).join('')}</div>`;

  function trail(h) {
    const n = h.s.length, cells = [];
    for (let i = 0; i <= n; i++) {
      const p = pos(h, i); if (p.l === 'H') { cells.push('<li><span class="chip lH">Holed</span></li>'); continue; }
      cells.push(`<li>${btn('edit', `${LIE[p.l]} <b>${dist(p)}</b>${p.p ? ` <i>+${p.p}</i>` : ''}`, 'chip l' + p.l + (ui.edit === i ? ' on' : ''), `data-v="${i}" aria-label="Edit ${LIE[p.l]}, ${dist(p)}"`)}</li>`);
    }
    if (h.pt) cells.push(`<li><span class="chip lH">${plural(h.pt, 'putt')}</span></li>`);
    return `<ol class="trail">${cells.join('')}</ol>`;
  }

  function distance(p, k) {
    const m = span(p), green = p.l === 'G', here = DB.set.gps && ui.edit === null && !green && k > 0 && DB.green(A().course.id, A().i);
    const title = green ? 'First putt' : k === 0 ? 'Tee shot' : `Shot ${k + 1 + H().s.slice(0, k).reduce((t, x) => t + (x.p || 0), 0)} from ${FROM[p.l]}`;
    return `<section class="dist">
      <h2>${ui.edit !== null ? 'Fix: ' + (k ? LIE[p.l].toLowerCase() : 'tee') + ' distance' : title}</h2>
      <div class="dial">${btn('minus', '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>', 'round', 'aria-label="Shorter"')}
        <p class="num">${ui.typing ? `<input id="typed" inputmode="numeric" enterkeyhint="done" maxlength="3" autocomplete="off" placeholder="${p.d}" aria-label="Type the ${green ? 'feet' : 'yards'}">` : btn('type', `<span id="num">${p.d}</span>`, 'numbtn', `aria-label="${p.d} ${green ? 'feet' : 'yards'}. Tap to type it"`)}<small>${green ? 'ft' : 'yd'}</small></p>
        ${btn('plus', '<svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>', 'round', 'aria-label="Longer"')}</div>
      <p id="hint" class="hint">${p.e ? 'Best guess. Slide, or tap the number.' : p.g ? 'From your spot. Tap the number to fix.' : ''}</p>
      <input type="range" id="slide" min="0" max="1000" value="${toSlider(p.d, m)}" aria-label="Distance to the hole" aria-valuetext="${p.d} ${green ? 'feet' : 'yards'}">
      ${green ? `<div class="feet">${[3, 6, 10, 15, 20, 30, 40, 60].map(f => btn('feet', f, '', `data-v="${f}" aria-label="${f} feet" aria-pressed="${p.d === f && !p.e}"`)).join('')}</div>` : ''}
      ${here ? btn('spot', 'Use my spot (GPS)', 'gps', 'id="gps"') : ''}</section>`;
  }

  const asks = () => DB.set.commit !== 0;
  const what = x => x.putts ? `${plural(x.putts, 'putt')} from ${x.from.d} ft` : `${LIE[x.from.l]} ${dist(x.from)} to ${x.to.l === 'H' ? 'the hole' : LIE[x.to.l].toLowerCase()}`;
  function doneHole(h, c) {
    const n = SG.score(h), name = { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' }[n - c.par];
    if (h.so) return `<section class="done"><p class="score"><span class="big">${n}</span> ${n === 1 ? 'Hole in one' : name || toPar(n - c.par)}</p><p class="hint">Score only, so it’s left out of strokes gained.</p></section>`;
    const xs = SG.shots(h, c), t = xs.reduce((a, x) => a + x.sg, 0);
    const title = `<p class="score"><span class="big">${n}</span> ${n === 1 ? 'Hole in one' : name || toPar(n - c.par)}`, mark = x => x.e ? '~ ' : '';
    const nums = `<table>${xs.map(x => `<tr><th>${mark(x)}${what(x)}</th><td class="${x.sg < -.005 ? 'neg' : 'pos'}">${sg(x.sg, 2)}</td></tr>`).join('')}</table>${xs.some(x => x.e) ? '<p class="hint">~ uses a distance the app guessed. Tap that shot at the top to fix it.</p>' : ''}`;
    // Numbers stay behind a tap while he answers, so the result doesn't color the answer
    if (asks() && !ui.nums) return `<section class="done">${title}</p><h2>Tap any shot you hadn’t committed to</h2><p class="hint">Before you swung. None? Just go on.</p>
      <div class="marks">${xs.map((x, i) => btn('lapse', `<span>${what(x)}</span><b>${x.x ? 'Not committed' : ''}</b>`, '', `data-v="${x.putts ? 'putt' : i}" aria-pressed="${x.x}"`)).join('')}</div>
      ${btn('nums', 'Show strokes gained', 'link')}</section>`;
    return `<section class="done">${title}</p><p><b>${sg(t)}</b> strokes against a tour pro</p>${nums}${asks() ? btn('nums', 'Back to commitment', 'link') : ''}</section>`;
  }

  /* ---------- screens ---------- */
  const V = {
    home() {
      const a = A(), last = DB.rounds.at(-1), hist = history_();
      const t = a && SG.round(a), unsaved = DB.rounds.filter(r => (r.f || r.at) > (DB.set.backed || 0)).length;
      return `${head('Jim’s Golf')}
      ${a ? `<section class="hero"><h2>Round in progress</h2><p class="sub">${esc(a.course.name)}, ${t.played ? `${toPar(t.score - t.par)} through ${t.played}` : 'just started'}</p>${btn('go', `Keep going on hole ${a.i + 1}`, 'main', 'data-v="#play"')}${btn('go', 'End this round', 'link', 'data-v="#card"')}</section>`
        : `<section class="hero"><h2>${esc(DB.course(DB.set.course).name)}</h2><p class="sub">${esc(DB.course(DB.set.course).tee)} tees, ${DB.course(DB.set.course).holes.reduce((s, h) => s + h.yds, 0).toLocaleString()} yards</p>${btn('start', 'Start round', 'main')}
          ${DB.courses.length > 1 ? `<label class="pick">Course <select id="course">${DB.courses.map(c => `<option value="${esc(c.id)}" ${c.id === DB.course(DB.set.course).id ? 'selected' : ''}>${esc(c.name)} (${esc(c.tee)})</option>`).join('')}</select></label>` : ''}</section>`}
      ${installCard()}
      ${last ? `<section><h2>Last round</h2>${roundRow(last)}</section>` : `<section><h2>Last round</h2><p class="empty">Finish a round and you’ll see where you gained and lost strokes here.</p></section>`}
      ${unsaved ? `<section class="note"><p><b>${plural(unsaved, 'round')} not backed up.</b> Send a copy to Google Drive so a lost phone doesn’t lose them.</p>${btn('backup', 'Back up now', 'ghost')}</section>` : ''}
      <section><h2>Handicap differentials</h2>${index()}${hist.length > 1 ? lineChart(hist) : `<p class="empty">Your trend starts after two full rounds.</p>${btn('restore', 'Load my past scores', 'ghost')}<p class="hint">Pick the scores file you were sent, once it’s downloaded to this phone.</p>`}</section>`;
    },

    play() {
      if (!A()) { location.replace('#home'); return ''; }
      const a = A(), h = H(), c = C(), t = SG.round(a), done = SG.complete(h), n = h.s.length, k = ui.edit ?? n, p = pos(h, k);
      const ic = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
      const top = `<header class="hole"><a class="side" href="#home">${ic('M4 11l8-7 8 7v9h-5v-6H9v6H4z')}Home</a>
        ${btn('prev', ic('M15 5l-7 7 7 7'), 'round', 'aria-label="Previous hole"')}
        <div><h1>Hole ${a.i + 1}</h1><p>Par ${c.par}, ${SG.teeYds(h, c)} yd</p><p class="tot">${t.played ? `${toPar(t.score - t.par)} through ${t.played}` : 'No score yet'}</p></div>
        ${btn('next', ic('M9 5l7 7-7 7'), 'round', 'aria-label="Next hole"')}
        <a class="side" href="#card">${ic('M5 4h14v16H5zM5 10h14M12 4v16')}Card</a></header>`;
      let body, foot;
      const undo = btn('undo', 'Undo', 'ghost', past.some(x => x.i === a.i) || n || h.so || h.pen ? '' : 'hidden');
      const scoreOnly = btn('son', 'Score only', 'ghost');
      if (ui.so) {
        body = `<section class="pad"><h2>Score on this hole</h2><div class="nums">${Array.from({ length: 12 }, (_, i) => btn('so', i + 1, '', `data-v="${i + 1}"`)).join('')}</div><p class="hint">Counts toward your score. Left out of strokes gained.</p></section>`;
        foot = btn('soff', 'Cancel', 'ghost');
      } else if (ui.edit !== null) {
        const lastOne = k === n;
        body = trail(h) + distance(p, k) + (k ? `<section><h2>Where was it?</h2>${lies(p.l === 'G' && !lastOne ? ['G'] : lastOne ? ['F', 'R', 'G', 'B', 'T'] : ['F', 'R', 'B', 'T'], p.l)}</section>` : '');
        foot = btn('editdone', 'Done', 'main');
      } else if (done) {
        body = (h.so ? '' : trail(h)) + doneHole(h, c) + (p.l === 'G' ? greenBtn() : '');
        const left = a.holes.some(x => !SG.complete(x));
        foot = undo + (left ? btn('onward', 'Next hole', 'main') : btn('finish', 'Finish round', 'main'));
      } else if (p.l === 'G') {
        body = trail(h) + distance(p, k) + `<section><h2>How many putts?</h2><div class="putts">${[1, 2, 3, 4, 5].map(x => btn('putts', x, '', `data-v="${x}" aria-label="${plural(x, 'putt')}"`)).join('')}</div></section>` + greenBtn();
        foot = undo + scoreOnly;
      } else if (h.pen) {
        const un = h.pen === 2;
        body = trail(h) + `<section class="pen"><h2>${un ? 'Unplayable: one penalty stroke' : 'Penalty stroke added'}</h2><p>${un ? 'Where did you drop?' : 'Where are you hitting from now?'}</p>${lies(['F', 'R', 'B', 'T'])}${un ? '' : btn('lie', `Same spot again (${LIE[p.l].toLowerCase()}, ${p.d} yd)`, 'same', 'data-v="same"') + (n ? btn('unplay', `Didn’t hit it: unplayable in the ${LIE[p.l].toLowerCase()}`, 'same') : '')}</section>`;
        foot = undo;
      } else {
        body = trail(h) + distance(p, k) + `<section><h2>Where did it finish?</h2>${lies(['F', 'R', 'G', 'B', 'T'])}
          <div class="rare">${btn('pen', 'Water, OB or lost', 'lpen')}${btn('lie', 'Holed it', 'lH', 'data-v="H"')}</div></section>`;
        foot = undo + scoreOnly;
      }
      return `<div class="play">${top}<div class="body">${body}</div><footer>${foot}</footer></div>`;
    },

    card() {
      if (!A()) { location.replace('#home'); return ''; }
      const a = A(), t = SG.round(a);
      const o = ui.ask === 'open' ? openHole() : -1, q = ui.ask === 'commit';
      return `${head('Scorecard', '#play', `Back to hole ${a.i + 1}`)}${o >= 0 ? `<section class="note"><p><b>Hole ${o + 1} isn’t finished.</b> Add the putts or a score, or it won’t count in this round.</p>${btn('jump', `Go to hole ${o + 1}`, 'main', `data-v="${o}"`)}${btn('finish', 'Finish without it', 'ghost wide', 'data-v="anyway"')}</section>` : ''}${q ? `<section class="note"><p><b>You didn’t mark any shots today.</b> Were you committed to every one?</p>${btn('finish', 'Yes, every shot', 'main', 'data-v="none"')}${btn('finish', 'I didn’t keep track', 'ghost wide', 'data-v="untracked"')}</section>` : ''}<p class="sub">${esc(a.course.name)}. Tap a hole to open it.</p>${grid(a, true)}
      <p class="sub">${t.played ? `${t.score} strokes, ${toPar(t.score - t.par)} through ${t.played}` : 'No holes finished yet.'}</p>
      ${t.played ? btn('finish', t.played < 18 ? `Finish with ${plural(t.played, 'hole')}` : 'Finish round', 'main') : ''}
      <p class="apart">${btn('toss', DB.rounds.some(r => r.id === a.id) ? 'Discard these changes' : 'Throw this round away', 'danger')}</p>`;
    },

    round(id) {
      const r = DB.rounds.find(x => x.id === id); if (!r) return `${head('Round', '#home')}<p class="empty">That round isn’t on this phone.</p>`;
      const t = SG.round(r), d = SG.differential(r, t), usual = SG.usual(DB.rounds.filter(x => x.at < r.at)), xs = [...t.shots].sort((a, b) => a.sg - b.sg);
      const pro = `<section><h2>Strokes gained against a tour pro</h2>${bars(SG.CATS.map(([k, n]) => [n, t.cats[k]]))}<p class="hint">Total ${sg(t.sg)} on ${plural(t.det, 'hole')}. Pros are the yardstick, so minus numbers are normal. Closer to zero is better.</p></section>`;
      const self = usual ? `<section><h2>Against your usual</h2>${bars(SG.CATS.map(([k, n]) => [n, t.cats[k] - usual[k] * t.det]))}</section>` : `<p class="empty">After 5 rounds with shots logged, you’ll also see each round against your own usual.</p>`;
      const ratio = x => x[1] ? `${x[0]} of ${x[1]}` : 'None';
      const shot = x => `<tr><th>Hole ${x.hole}: ${x.putts ? `${plural(x.putts, 'putt')} from ${x.from.d} ft` : `${LIE[x.from.l].toLowerCase()} ${dist(x.from)} to ${x.to.l === 'H' ? 'the hole' : `${LIE[x.to.l].toLowerCase()} ${dist(x.to)}`}${x.to.p ? ', penalty' : ''}`}</th><td class="${x.sg < 0 ? 'neg' : 'pos'}">${sg(x.sg, 2)}</td></tr>`;
      return `${head(day(r.at), ui.from || '#home')}
      <section class="result"><p class="big">${t.score}</p><p><b>${toPar(t.score - t.par)}</b> on ${plural(t.played, 'hole')} at ${esc(r.course.name)}${d !== null ? `<br>Differential about ${d < 0 ? '+' + -d : d}` : ''}</p></section>
      ${t.det ? `<p class="say">${sentence(t, usual)}</p>
      ${usual ? self + pro : pro + self}
      ${commitment(r, t)}
      <section><h2>Best shots</h2><table>${xs.slice(-3).reverse().map(shot).join('')}</table></section>
      <section><h2>Costliest shots</h2><table>${xs.slice(0, 3).map(shot).join('')}</table></section>
      <section><h2>The rest</h2><dl class="stats"><dt>Fairways</dt><dd>${ratio(t.fir)}</dd><dt>Greens in regulation</dt><dd>${ratio(t.gir)}</dd><dt>Up and downs</dt><dd>${ratio(t.ud)}</dd><dt>Sand saves</dt><dd>${ratio(t.sand)}</dd><dt>Putts</dt><dd>${t.putts}</dd><dt>Penalty strokes</dt><dd>${t.pen}</dd></dl>
      ${t.guesses ? `<p class="hint">${plural(t.guesses, 'distance')} ${t.guesses === 1 ? 'was' : 'were'} left on the app’s guess, so read the strokes gained as approximate.</p>` : ''}</section>` : '<p class="empty">This round was scores only, so there’s no strokes gained to show.</p>'}
      ${t.played > t.det && t.det ? `<p class="hint">${plural(t.played - t.det, 'score-only hole')} left out of strokes gained.</p>` : ''}
      <section><h2>Scorecard</h2>${grid(r)}</section>
      ${A() ? '' : btn('reopen', 'Fix something in this round', 'ghost wide', `data-v="${esc(r.id)}"`)}
      <p class="apart">${btn('del', 'Delete round', 'danger', `data-v="${esc(r.id)}"`)}</p>`;
    },

    trends() {
      const rs = DB.rounds, ds = rs.map(r => [r, SG.round(r)]).filter(x => x[1].det >= 9), full = ds.filter(x => x[1].played === 18 && x[1].det >= 14).sort((a, b) => a[1].score - a[1].par - (b[1].score - b[1].par));
      const per18 = list => SG.CATS.map(([k, n]) => [n, list.reduce((s, x) => s + x[1].cats[k], 0) / list.reduce((s, x) => s + x[1].det, 0) * 18]);
      let gb = `<p class="empty">Play 4 full rounds with shots logged on at least 14 holes, and this will show what separates your good days from your bad ones. ${full.length} so far.</p>`;
      if (full.length >= 4) {
        const n = full.length >> 1, G = full.slice(0, n), B = full.slice(-n), sum = (l, f) => l.reduce((a, x) => a + f(x[1]), 0), g = per18(G), b = per18(B);
        const gap = g.map((x, i) => [x[0], x[1] - b[i][1]]).sort((x, y) => y[1] - x[1]), det = f => l => l.length ? sum(l, f) / sum(l, t => t.det) * 18 : null, per = f => l => sum(l, f) / l.length, kept = f => l => det(f)(l.filter(x => x[0].cm === 1));
        const row = ([n, f]) => { const x = f(G), y = f(B), one = v => v === null ? '–' : v.toFixed(1); return `<tr><th>${n}</th><td>${one(x)}</td><td>${one(y)}</td><td>${x === null || y === null ? '–' : sg(y - x)}</td></tr>`; };
        const counts = [['Score', per(t => t.score)], ['Doubles or worse', per(t => t.dbl)], ['Penalty strokes', det(t => t.pen)], ['3-putts', det(t => t.three)], ['Greens hit', det(t => t.gir[0])]];
        if (sum(full, t => t.played - t.det)) counts.push(['Over par on score-only holes', per(t => t.soOver)]);
        if (full.some(x => x[0].cm === 1)) counts.push(['Shots not committed to', kept(t => t.lapses)]);
        const top = cols => `<thead><tr><th></th><td>Best ${n}</td><td>Worst ${n}</td><td>${cols}</td></tr></thead>`;
        gb = `${full.length < 10 ? `<p><b>Early look, ${full.length} rounds.</b> This can still change a lot. At 10 rounds it names what matters most.</p>` : `<p class="say">${gap[0][1] > .5 ? `${gap[0][0]} separates your rounds the most so far: ${gap[0][1].toFixed(1)} strokes.` : 'No one part of your game separates them so far.'}</p>`}
        <table class="cmp">${top('Change')}<tbody>${counts.map(row).join('')}</tbody></table><h3>Strokes gained</h3>
        <table class="cmp">${top('Gap')}<tbody>${g.map((x, i) => `<tr><th>${x[0]}</th><td>${sg(x[1])}</td><td>${sg(b[i][1])}</td><td>${sg(x[1] - b[i][1])}</td></tr>`).join('')}</tbody></table><p class="hint">Everything is an average per 18 holes.</p>`;
      }
      const cr = ds.filter(x => x[0].cm === 1), by = SG.CATS.map(([k, n]) => [n, cr.reduce((a, x) => a + x[1].shots.filter(y => y.x && y.cat === k).length, 0), cr.reduce((a, x) => a + x[1].shots.filter(y => y.cat === k).length, 0)]);
      const cm = cr.length ? `<table class="cmp"><thead><tr><th>Round</th><td>Not committed</td></tr></thead><tbody>${cr.slice(-6).reverse().map(x => `<tr><th>${day(x[0].at)} <small>shot ${x[1].score}</small></th><td>${x[1].lapses}</td></tr>`).join('')}</tbody></table><h3>Where it slips</h3><table class="cmp"><tbody>${by.map(x => `<tr><th>${x[0]}</th><td>${x[1]} of ${x[2]}</td></tr>`).join('')}</tbody></table><p class="hint">Putts count once per hole. You mark these after the shot, so treat it as a habit to watch, not proof of what cost you strokes.</p>` : '<p class="empty">Mark the shots you hadn’t committed to, and this shows whether you’re doing it less, and where it slips most.</p>';
      const cid = DB.course(DB.set.course).id, hs = Array.from({ length: 18 }, () => []), putts = [[1, 5], [6, 10], [11, 20], [21, 30], [31, 100]].map(x => ({ x, n: 0, p: 0, one: 0, exp: 0 }));
      let par = DB.course(cid).holes;
      rs.forEach(r => r.holes.forEach((h, i) => {
        if (!SG.complete(h)) return; if (r.course.id === cid) hs[i].push(SG.score(h) - r.course.holes[i].par);
        if (h.pt && !SG.last(h).e) { const d = SG.last(h).d, b = putts.find(b => d >= b.x[0] && d <= b.x[1]); b.n++; b.p += h.pt; b.one += h.pt === 1; b.exp += SG.expected('G', d); }
      }));
      const played = hs.map((x, i) => [i, x.length ? x.reduce((a, b) => a + b, 0) / x.length : null, x.length]).filter(x => x[2]).sort((a, b) => b[1] - a[1]);
      return `${head('Trends')}
      ${ds.length ? '' : past20()}
      <section><h2>Strokes gained per 18 holes</h2>${ds.length ? `${bars(per18(ds.slice(-5)))}<p class="hint">Your last ${plural(Math.min(5, ds.length), 'round')} with shots logged, against a tour pro.</p>` : '<p class="empty">Log shots on at least 9 holes and your strokes gained by part of the game shows up here.</p>'}</section>
      <section><h2>Good rounds and bad rounds</h2>${gb}</section>
      ${asks() || cr.length ? `<section><h2>Commitment</h2>${cm}</section>` : ''}
      <section><h2>Hardest holes at ${esc(DB.course(cid).name)}</h2>${played.length ? `<table class="cmp"><thead><tr><th>Hole</th><td>Average</td><td>To par</td><td>Times</td></tr></thead><tbody>${played.map(([i, v, n]) => `<tr><th>${i + 1} <small>par ${par[i].par}</small></th><td>${(v + par[i].par).toFixed(1)}</td><td>${sg(v)}</td><td>${n}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Your average on each hole shows up after your first round.</p>'}</section>
      <section><h2>Putting by distance</h2>${putts.some(b => b.n) ? `<table class="cmp"><thead><tr><th>First putt</th><td>Putts</td><td>Pro</td><td>One-putt</td></tr></thead><tbody>${putts.map(b => `<tr><th>${b.x[1] === 100 ? '31+' : b.x.join(' to ')} ft <small>(${b.n})</small></th>${b.n ? `<td>${(b.p / b.n).toFixed(2)}</td><td>${(b.exp / b.n).toFixed(2)}</td><td>${Math.round(100 * b.one / b.n)}%</td>` : '<td></td><td></td><td></td>'}</tr>`).join('')}</tbody></table>` : '<p class="empty">Average putts from each distance, next to a tour pro’s, shows up after your first round.</p>'}</section>
      ${ds.length ? past20() : ''}
      <section><h2>All rounds</h2>${rs.length ? [...rs].reverse().map(roundRow).join('') : ''}${DB.posted.length ? `<details><summary>${DB.posted.length} earlier posted scores</summary><table class="cmp"><thead><tr><th>Month</th><td>Score</td><td>Differential</td></tr></thead><tbody>${[...DB.posted].reverse().map(p => `<tr><th>${month(p.m)} <small>${esc(p.course)}</small></th><td>${p.score}</td><td>${p.diff.toFixed(1)}</td></tr>`).join('')}</tbody></table></details>` : ''}${rs.length || DB.posted.length ? '' : '<p class="empty">No rounds yet.</p>'}</section>`;
    },

    settings() {
      return `${head('Settings')}
      <section><h2>Backup</h2><p>Rounds are saved on this phone only. ${DB.set.backed ? `Last backup ${day(DB.set.backed)}.` : 'No backup yet.'}</p>${btn('backup', 'Back up', 'ghost wide')}<p class="hint">Pick Google Drive (or email it to yourself) on the next screen.</p>${btn('restore', 'Restore from a file', 'ghost wide')}</section>
      <section><h2>During a round</h2><label class="switch"><input type="checkbox" id="awake" ${DB.set.awake ? 'checked' : ''}><span>Keep the screen on <small>Uses more battery</small></span></label>
        <label class="switch"><input type="checkbox" id="commit" ${DB.set.commit === 0 ? '' : 'checked'}><span>Ask about commitment <small>After each hole, mark any shot you hadn’t committed to</small></span></label>
        <label class="switch"><input type="checkbox" id="gpson" ${DB.set.gps ? 'checked' : ''}><span>GPS yardage from this phone <small>Fills in the yards when you’re at your ball</small></span></label>
        ${DB.set.gps ? '<p class="hint">Tap where your shot finished while you’re standing at the ball, and the yards to the middle of the green fill in by themselves. Chestnut Hills is ready to go. On other courses, stand mid-green on each hole once and tap “Save it for GPS”. If a yardage looks off, re-save that green the same way.</p>' : ''}</section>
      <section><h2>Courses</h2>${DB.courses.map(c => `<a class="row" href="#course/${esc(c.id)}"><span><b>${esc(c.name)}</b><small>${esc(c.tee)} tees${DB.set.gps ? `, ${plural(c.holes.filter((_, i) => DB.green(c.id, i)).length, 'green')} ready for GPS` : ''}</small></span><span>Edit</span></a>`).join('')}${btn('addcourse', 'Add a course', 'ghost wide')}</section>
      <section><h2>How it works</h2>
        <p>Strokes gained compares each shot with what a PGA Tour pro averages from the same spot. If a pro averages 2.95 strokes from where you were and 1.87 from where you finished, your one shot gained 0.08.</p>
        <p><b>On the fringe?</b> Tap Fairway if it’s cut short, Rough if not.<br><b>Unplayable?</b> Tap “Water, OB or lost”, then “Didn’t hit it”, then where you dropped. That’s one penalty and no extra swing.</p>
        <p><b>Commitment:</b> decide on the shot, commit to it, then swing. After the hole, tap any shot where you hadn’t committed before you swung, good result or bad. No taps means you were committed to all of them.</p>
        <p class="hint">Full swings: Mark Broadie, “Assessing Golfer Performance on the PGA TOUR.” Putting: PGA Tour averages published in Broadie’s “Every Shot Counts.” Differentials here are estimates. Your official index comes from your club. Green locations © OpenStreetMap contributors.</p></section>`;
    },

    course(id) {
      const c = id === 'new' ? ui.newCourse ||= { id: 'c' + Date.now().toString(36), name: '', tee: 'White', rating: null, slope: null, holes: Array.from({ length: 18 }, () => ({ par: 4, yds: 380 })), greens: {} } : DB.courses.find(x => x.id === id);
      if (!c) return head('Course', '#settings');
      const f = (k, l, v, x = '') => `<label>${l}<input name="${k}" value="${esc(v ?? '')}" ${x}></label>`;
      return `${head(id === 'new' ? 'Add a course' : 'Edit course', '#settings')}<form id="cform" data-id="${esc(id)}" novalidate>
      ${f('name', 'Course name', c.name, 'autocomplete="off"')}<div class="three">${f('tee', 'Tees', c.tee, 'autocomplete="off"')}${f('rating', 'Rating', c.rating, 'inputmode="decimal"')}${f('slope', 'Slope', c.slope, 'inputmode="numeric"')}</div>
      <table class="holes"><thead><tr><th>Hole</th><th>Par</th><th>Yards</th>${DB.set.gps ? '<th>GPS</th>' : ''}</tr></thead><tbody>${c.holes.map((h, i) => `<tr><th>${i + 1}</th><td><select name="p${i}" aria-label="Par, hole ${i + 1}">${[3, 4, 5, 6].map(p => `<option ${p === h.par ? 'selected' : ''}>${p}</option>`).join('')}</select></td><td><input name="y${i}" value="${h.yds}" inputmode="numeric" aria-label="Yards, hole ${i + 1}"></td>${DB.set.gps ? `<td>${c.greens[i] ? btn('forget', 'Clear', 'mini', `data-v="${i}" aria-label="Clear saved green ${i + 1}"`) : `<small>${DB.green(c.id, i) ? 'Built in' : 'Not saved'}</small>`}</td>` : ''}</tr>`).join('')}</tbody></table>
      <p id="ferr" class="err" role="alert"></p><button class="main">Save course</button></form>${id !== 'new' && DB.courses.length > 1 ? `<p class="apart">${btn('delcourse', 'Delete course', 'danger', `data-v="${esc(id)}"`)}</p>` : ''}`;
    },
  };

  // A habit to notice, not proof of what costs strokes: he marks these after seeing the result
  function commitment(r, t) {
    if (r.cm !== 1) return '';
    const before = DB.rounds.filter(x => x.at < r.at && x.cm === 1).map(SG.round).filter(x => x.det >= 9), holes = before.reduce((a, x) => a + x.det, 0);
    const usual = before.length >= 3 ? before.reduce((a, x) => a + x.lapses, 0) / holes * t.det : null, xs = t.shots.filter(x => x.x);
    return `<section><h2>Commitment</h2><p class="say">${xs.length ? `${plural(xs.length, 'shot')} you hadn’t committed to.` : 'You committed to every shot.'}${usual !== null ? ` Your usual is about ${Math.round(usual)}.` : ''}</p>${xs.length ? `<table>${xs.map(x => `<tr><th>Hole ${x.hole}</th><td>${what(x)}</td></tr>`).join('')}</table>` : ''}</section>`;
  }
  const greenBtn = () => { if (!DB.set.gps) return ''; const has = green(), l = has ? 'Re-save this green’s GPS spot' : 'Standing mid-green? Save it for GPS'; return btn('savegreen', l, 'gps' + (has ? ' quiet' : ''), `id="gps" data-label="${l}"`); };
  function past20() { // what the club scores can say on their own: no shots were recorded for these
    const c = DB.course(DB.set.course), xs = DB.posted.filter(p => p.course === c.name).map(p => p.score); if (xs.length < 3) return '';
    const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
    return `<section><h2>Your club scores at ${esc(c.name)}</h2><dl class="stats"><dt>Average of ${xs.length} rounds</dt><dd>${avg.toFixed(1)}</dd><dt>Best</dt><dd>${Math.min(...xs)}</dd><dt>Worst</dt><dd>${Math.max(...xs)}</dd><dt>In the 70s</dt><dd>${xs.filter(x => x < 80).length} of ${xs.length}</dd></dl><p class="hint">From your club page, ${month(DB.posted[0].m)} to ${month(DB.posted.at(-1).m)}. Strokes gained starts with your first round in this app, because it needs every shot.</p></section>`;
  }
  const month = m => new Date(m + '-15T12:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  function roundRow(r) {
    const t = SG.round(r);
    return `<a class="row" href="#round/${esc(r.id)}"><span class="sc">${t.score}</span><span><b>${day(r.at)}</b><small>${toPar(t.score - t.par)} on ${plural(t.played, 'hole')}${t.det ? `, ${sg(t.sg)} strokes gained` : ''}</small></span></a>`;
  }
  function grid(r, live) {
    const cell = i => { const h = r.holes[i], c = r.course.holes[i], ok = SG.complete(h), n = ok ? SG.score(h) : '', d = n - c.par, cls = ok ? (d < 0 ? 'under' : d > 1 ? 'dbl' : d > 0 ? 'over' : '') : h.s.length ? 'part' : '';
      const inner = `<small>${i + 1}</small><b class="${cls}">${ok ? n : h.s.length ? '…' : '–'}</b><small>par ${c.par}</small>`;
      return live ? btn('jump', inner, i === r.i ? 'now' : '', `data-v="${i}" aria-label="Hole ${i + 1}, ${ok ? 'score ' + n : 'not finished'}"`) : `<div>${inner}</div>`; };
    const nine = a => { const hs = r.holes.slice(a, a + 9).filter(SG.complete); return hs.length ? hs.reduce((s, h) => s + SG.score(h), 0) : '–'; };
    return [0, 9].map(a => `<div class="grid">${Array.from({ length: 9 }, (_, i) => cell(a + i)).join('')}</div><p class="nine">${a ? 'Back' : 'Front'} <b>${nine(a)}</b></p>`).join('');
  }
  function sentence(t, usual) {
    const v = SG.CATS.map(([k, n]) => [n, usual ? t.cats[k] - usual[k] * t.det : t.cats[k]]).sort((a, b) => a[1] - b[1]), w = v[0], b = v[3], low = s => s.toLowerCase();
    if (usual) return w[1] > -.3 ? (b[1] > .3 ? `Nothing cost you much against your usual. ${b[0]} helped most: ${sg(b[1])}.` : 'Every part of your game was close to your usual.') : `Against your usual, ${low(w[0])} cost you the most: ${sg(w[1])}. ${b[1] > .3 ? `${b[0]} helped: ${sg(b[1])}.` : ''}`;
    return w[1] > -.05 ? 'You held your own against a tour pro everywhere today.' : `Most of your strokes went to ${low(w[0])}: ${sg(w[1])}. ${b[0]} was closest to a pro at ${sg(b[1])}.`;
  }

  /* ---------- charts ---------- */
  function bars(rows) { // zero line in the middle; length is magnitude, side and sign are direction
    const m = Math.max(1, ...rows.map(r => Math.abs(r[1])));
    return `<table class="bars">${rows.map(([n, v]) => `<tr><th>${n}</th><td class="plot"><i class="${v < 0 ? 'loss' : 'gain'}" style="width:${(Math.abs(v) / m * 48).toFixed(1)}%"></i></td><td class="v">${sg(v)}</td></tr>`).join('')}</table>`;
  }
  // Posted scores first, then full rounds logged here
  const history_ = () => DB.posted.map(p => ({ v: p.diff, s: p.score, l: month(p.m), at: p.course })).concat(DB.rounds.map(r => { const t = SG.round(r); return { v: SG.differential(r, t), s: t.score, l: day(r.at), at: r.course.name }; }).filter(x => x.v !== null)).slice(-30);
  // World Handicap System: average of the best 8 of the last 20
  function index() {
    const d = history_().slice(-20).map(x => x.v); if (d.length < 20) return '';
    const v = Math.round(d.sort((a, b) => a - b).slice(0, 8).reduce((a, b) => a + b, 0) / 8 * 10) / 10;
    return `<p class="idx"><b>${v < 0 ? '+' + (-v).toFixed(1) : v.toFixed(1)}</b> Estimated index, from your best 8 of the last 20</p>`;
  }
  function lineChart(xs) {
    const W = 340, HH = 150, L = 24, R = 10, T = 10, B = 20, hi = Math.ceil(Math.max(...xs.map(x => x.v)) / 5) * 5, lo = Math.min(0, Math.floor(Math.min(...xs.map(x => x.v)) / 5) * 5);
    const X = i => L + i * (W - L - R) / (xs.length - 1), Y = v => T + (hi - v) * (HH - T - B) / (hi - lo);
    const ticks = []; for (let v = lo; v <= hi; v += 5) ticks.push(v);
    return `<figure class="line" data-n="${xs.length}"><svg viewBox="0 0 ${W} ${HH}" role="img" aria-label="Handicap differential for your last ${xs.length} rounds, latest ${xs.at(-1).v}">
      ${ticks.map(v => `<line class="g" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
      <path d="M${xs.map((x, i) => X(i).toFixed(1) + ' ' + Y(x.v).toFixed(1)).join('L')}"/>${xs.map((x, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(x.v).toFixed(1)}" r="4"/>`).join('')}
      <text x="${L}" y="${HH - 4}">${xs[0].l}</text><text x="${W - R}" y="${HH - 4}" text-anchor="end">${xs.at(-1).l}</text></svg>
      <figcaption>${chartCap(xs, xs.length - 1)}</figcaption></figure>`;
  }
  const chartCap = (xs, i) => `<b>${xs[i].v.toFixed(1)}</b> ${xs[i].s} at ${esc(xs[i].at)}, ${xs[i].l}. Lower is better.`;
  function probe(e) {
    const f = e.target.closest?.('.line'); if (!f) return; const xs = history_(), r = f.querySelector('svg').getBoundingClientRect();
    const i = Math.max(0, Math.min(xs.length - 1, Math.round(((e.clientX - r.left) / r.width * 340 - 24) / 306 * (xs.length - 1))));
    f.querySelectorAll('circle').forEach((c, j) => c.classList.toggle('on', i === j)); f.querySelector('figcaption').innerHTML = chartCap(xs, i);
  }

  /* ---------- toast with undo ---------- */
  let tt, tf;
  function toast(msg, label, fn) {
    const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button type="button" data-act="toast">${label}</button>` : ''}`; t.classList.add('show'); tf = fn;
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), label ? 6000 : 3800);
  }

  /* ---------- actions ---------- */
  const openHole = () => A().holes.findIndex(h => !SG.complete(h) && (h.s.length || h.pen)); // started, not finished
  const hush = () => $('#toast').classList.remove('show');
  const goHole = i => { hush(); gps.want = null; ui.edit = null; ui.so = ui.nums = ui.typing = false; past = []; A().i = (i + 18) % 18; DB.save('active'); draw(); scrollTo(0, 0); };
  const ACT = {
    go: v => { location.hash = v; },
    start() {
      const c = clone(DB.course(DB.set.course)); delete c.greens;
      DB.active = { id: 'r' + Date.now().toString(36), at: Date.now(), course: c, i: 0, holes: Array.from({ length: 18 }, () => ({ s: [] })) };
      hush(); past = []; DB.save('active'); navigator.storage?.persist?.().catch(() => { }); location.hash = '#play';
    },
    lie: finish,
    pen() { mark(); buzz(25); H().pen = 1; saveHole(); },
    lapse(v) { mark(); buzz(12); const h = H(), o = v === 'putt' ? h : h.s[+v], k = v === 'putt' ? 'px' : 'x'; if (o[k]) delete o[k]; else o[k] = 1; saveHole(); },
    nums() { ui.nums = !ui.nums; draw(); },
    unplay() { mark(); H().pen = 2; saveHole(); },
    putts(v) { gps.want = null; ui.typing = false; mark(); buzz(20); H().pt = +v; saveHole(); },
    feet(v) { ui.typing = false; buzz(8); setDist(+v); }, minus: () => step(-1), plus: () => step(1),
    type() { ui.typing = true; draw(); $('#typed')?.focus(); },
    spot: useSpot, savegreen: saveGreen,
    edit(v) { const k = +v; ui.edit = ui.edit === k || (k === H().s.length && !SG.complete(H()) && k === 0) ? null : k; sliding = null; ui.typing = false; draw(); },
    editdone() { ui.edit = null; ui.typing = false; draw(); },
    undo() {
      const a = A(), h = H(); buzz(8); let k = past.length - 1; while (k >= 0 && past[k].i !== a.i) k--;
      if (k >= 0) a.holes[a.i] = past.splice(k, 1)[0].h; // else the app was reopened: step back one entry
      else if (h.so) delete h.so; else if (h.pen) delete h.pen; else if (h.pt) { delete h.pt; delete h.px; } else h.s.pop();
      ui.edit = null; sliding = null; ui.typing = false; saveHole();
    },
    son() { ui.so = true; draw(); }, soff() { ui.so = false; draw(); },
    so(v) { mark(); buzz(20); ui.so = false; H().so = +v; saveHole(); },
    prev: () => { ui.dir = -1; goHole(A().i - 1); }, next: () => { ui.dir = 1; goHole(A().i + 1); },
    onward() { let i = A().i; ui.dir = 1; do i = (i + 1) % 18; while (SG.complete(A().holes[i])); goHole(i); },
    jump(v) { goHole(+v); location.hash = '#play'; },
    finish(v) {
      const a = A(), stop = w => { ui.ask = w; location.hash = '#card'; draw(); scrollTo(0, 0); };
      if (v === 'anyway') ui.skip = true;
      if (!ui.skip && openHole() >= 0) return stop('open');
      const t = SG.round(a); if (v === 'none') a.cm = 1; if (v === 'untracked') a.cm = 0; if (t.lapses) a.cm = 1;
      if (asks() && t.det && a.cm === undefined) return stop('commit');
      ui.ask = ui.skip = false; ui.fresh = a.id;
      a.f = Date.now();
      DB.rounds = DB.rounds.filter(r => r.id !== a.id).concat(a).sort((x, y) => x.at - y.at);
      if (!DB.save('rounds')) return; DB.active = null; DB.save('active'); past = []; buzz([20, 60, 20]); location.replace('#round/' + a.id);
    },
    toss() { const a = A(); DB.active = null; DB.save('active'); location.replace('#home'); toast(DB.rounds.some(r => r.id === a.id) ? 'Changes discarded. The saved round is untouched.' : 'Round thrown away.', 'Undo', () => { DB.active = a; DB.save('active'); draw(); }); },
    reopen(v) { DB.active = clone(DB.rounds.find(r => r.id === v)); DB.save('active'); past = []; location.hash = '#card'; },
    del(v) { const r = DB.rounds.find(x => x.id === v); DB.rounds = DB.rounds.filter(x => x.id !== v); DB.save('rounds'); location.replace('#home'); toast('Round deleted.', 'Undo', () => { DB.rounds = DB.rounds.concat(r).sort((x, y) => x.at - y.at); DB.save('rounds'); draw(); }); },
    toast() { $('#toast').classList.remove('show'); tf?.(); },
    async backup() {
      const name = `jims-golf-backup-${new Date().toLocaleDateString('en-CA')}.txt`, file = new File([DB.backup()], name, { type: 'text/plain' });
      const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
      let msg = 'Backed up.';
      try { if (!navigator.canShare?.({ files: [file] })) throw 0; await navigator.share({ files: [file], title: name }); }
      catch (e) { if (e?.name === 'AbortError') return; save(); msg = 'Saved to this phone’s Downloads. Copy it to Google Drive to be safe.'; }
      DB.set.backed = Date.now(); DB.save('set'); draw(); toast(msg);
    },
    async install() { const p = installer; if (!p) return; installer = null; p.prompt(); await p.userChoice.catch(() => { }); draw(); },
    async copylink() { const u = location.href.split('#')[0]; try { await navigator.clipboard.writeText(u); toast('Link copied. Open your browser and paste it at the top.'); } catch { toast(u); } },
    restore: () => $('#restore').click(),
    delcourse(v) { const i = DB.courses.findIndex(c => c.id === v), [c] = DB.courses.splice(i, 1); DB.save('courses'); location.replace('#settings'); toast('Course deleted. Its rounds are still here.', 'Undo', () => { DB.courses.splice(i, 0, c); DB.save('courses'); draw(); }); },
    addcourse() { ui.newCourse = null; location.hash = '#course/new'; },
    forget(v) { const c = DB.courses.find(x => x.id === route()[1]); if (!c) return; const g = c.greens[v]; delete c.greens[v]; DB.save('courses'); draw(); toast(`Green ${+v + 1} cleared.`, 'Undo', () => { c.greens[v] = g; DB.save('courses'); draw(); }); },
  };

  let lastV, lastAct = '', lastAt = -1e9; // a double tap must not log a second shot on the screen that just appeared
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (e.target.closest('#toast')) $('#toast').classList.remove('show'); if (!b) return; const act = b.dataset.act, repeat = ['plus', 'minus', 'undo'].includes(act) && act === lastAct || act === 'lapse' && lastAct === 'lapse' && b.dataset.v !== lastV;
    if (!repeat && e.timeStamp - lastAt < 350 || ['plus', 'minus'].includes(act) && e.timeStamp - heldAt < 120) return;
    lastAct = act; lastV = b.dataset.v; lastAt = e.timeStamp; ACT[act](b.dataset.v);
  });
  document.addEventListener('input', e => { if (e.target.id === 'slide') { const p = pos(H(), ui.edit ?? H().s.length), d = fromSlider(+e.target.value, span(p)); e.target.setAttribute('aria-valuetext', d + (p.l === 'G' ? ' feet' : ' yards')); if (Math.trunc(d / 10) !== ui.tick) { ui.tick = Math.trunc(d / 10); buzz(4); } setDist(d, true); }
    if (e.target.id === 'typed') { const n = +e.target.value.replace(/\D/g, ''); if (n > 0) setDist(n, true); }
  });
  document.addEventListener('keydown', e => { if (e.target.id === 'typed' && e.key === 'Enter') { ui.typing = false; sliding = null; draw(); } });
  document.addEventListener('focusout', e => { if (e.target.id === 'typed') { ui.typing = false; sliding = null; } }); // no redraw here: it would swallow the tap that closed the keyboard
  // Hold + or − to run; one Undo takes the whole run back
  let hold, heldAt = -1e9;
  const letGo = e => { clearInterval(hold?.t); if (hold?.ran) { heldAt = e.timeStamp; sliding = null; draw(); } hold = null; };
  document.addEventListener('pointerdown', e => { const b = e.target.closest('[data-act=plus],[data-act=minus]'); if (!b) return; const dir = b.dataset.act === 'plus' ? 1 : -1, h = hold = { ran: false }; h.t = setTimeout(() => { h.ran = true; h.t = setInterval(() => step(dir, true), 70); }, 380); });
  ['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, letGo));
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'slide') { sliding = null; draw(); }
    if (t.id === 'course') { DB.set.course = t.value; DB.save('set'); draw(); }
    if (t.id === 'commit') { DB.set.commit = t.checked ? 1 : 0; DB.save('set'); }
    if (t.id === 'gpson') {
      const off = m => { delete DB.set.gps; DB.save('set'); draw(); if (m) toast(m); };
      if (!t.checked) off(); else if (!navigator.geolocation) off('This phone has no GPS here.');
      else { DB.set.gps = 1; DB.save('set'); draw(); navigator.geolocation.getCurrentPosition(() => { }, e => { if (e.code === 1) off('Location is blocked for this app. Allow it in Chrome’s site settings, then try again.'); }); }
    }
    if (t.id === 'awake') { DB.set.awake = t.checked ? 1 : 0; DB.save('set'); }
    if (t.id === 'restore' && t.files[0]) t.files[0].text().then(x => { const n = DB.restore(x); draw(); toast(n ? `${plural(n, 'round')} restored.` : 'Everything in that file is already here.'); }).catch(x => toast(x.message)).finally(() => { t.value = ''; });
  });
  document.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target, v = k => f.elements[k].value.trim(), err = (k, m) => { $('#ferr').textContent = m; f.elements[k].focus(); };
    if (!v('name')) return err('name', 'Give the course a name.');
    const rt = v('rating'), sl = v('slope');
    if (rt && !(+rt >= 50 && +rt <= 90)) return err('rating', 'Rating is a number like 71.7.');
    if (sl && !(+sl >= 55 && +sl <= 155)) return err('slope', 'Slope is between 55 and 155.');
    const holes = []; const id = f.dataset.id, old = DB.courses.find(c => c.id === id) || ui.newCourse;
    for (let i = 0; i < 18; i++) { const y = +v('y' + i); if (!(y >= 30 && y <= 800)) return err('y' + i, `Hole ${i + 1} needs yards between 30 and 800.`); holes.push({ ...old.holes[i], par: +v('p' + i), yds: Math.round(y) }); }
    Object.assign(old, { name: v('name'), tee: v('tee'), rating: rt ? +rt : null, slope: sl ? +sl : null, holes });
    if (id === 'new') { DB.courses.push(old); ui.newCourse = null; } DB.save('courses'); location.hash = '#settings'; toast('Course saved. New rounds will use it.');
  });
  document.addEventListener('pointerdown', probe); document.addEventListener('pointermove', probe);
  window.addEventListener('savefail', () => toast('This phone is out of storage, so that tap was not saved. Back up, then free some space.'));

  /* ---------- router ---------- */
  const route = () => (location.hash.slice(1) || 'home').split('/');
  const TABS = [['home', 'Home', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'], ['trends', 'Trends', 'M4 19V5M4 19h16M8 15l4-5 3 3 5-7'], ['settings', 'Settings', 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4']];
  $('#nav').innerHTML = TABS.map(([h, l, d]) => `<a href="#${h}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg>${l}</a>`).join('');
  let was = {};
  function draw() {
    const [name, arg] = route(), v = V[name] ? name : 'home', f = document.activeElement, k = f?.dataset?.act, kv = f?.dataset?.v, html = V[v](arg);
    const h = v === 'play' && A() ? H() : null, now = { view: v + (arg || ''), hole: h && A().i, step: h && [h.s.length, h.pen, h.so, h.pt, ui.edit, ui.so, ui.nums].join(), n: h && h.s.length };
    const same = now.view === was.view && now.hole === was.hole, still = same && now.step === was.step, top = still ? $('.body')?.scrollTop : 0;
    app.innerHTML = html;
    // Motion only when something changed: a redraw of the same step must not replay it or move the page
    app.className = [v, still || was.view === undefined ? '' : same ? 'stepped' : now.view === was.view ? (ui.dir < 0 ? 'go-back' : 'go-fwd') : 'came', v === 'round' && ui.fresh === arg ? 'fresh' : ''].join(' ').trim();
    const b = $('.body'), trail = $('.trail'); if (b && top) b.scrollTop = top;
    if (trail) { const on = trail.querySelector('.on'); trail.scrollLeft = on ? on.offsetLeft - 40 : trail.scrollWidth; if (same && now.n > was.n) trail.querySelector('li:last-child .chip')?.classList.add('pulse'); }
    was = now; if (v === 'round') ui.fresh = null;
    const tab = v === 'round' ? (ui.from || '#home').slice(1) : v === 'card' ? 'home' : v === 'course' ? 'settings' : v;
    $('#nav').hidden = v === 'play';
    document.querySelectorAll('#nav a').forEach((a, i) => TABS[i][0] === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    if (v === 'play' && A() && document.visibilityState === 'visible') { if (DB.set.gps) gpsOn(); awake(true); gpsLabel(); } else { gpsOff(); awake(false); }
    if (k && CSS.escape) app.querySelector(`[data-act="${k}"]${kv ? `[data-v="${CSS.escape(kv)}"]` : ''}`)?.focus({ preventScroll: true });
  }
  history.scrollRestoration = 'manual';
  const spots = {};
  window.addEventListener('hashchange', e => {
    const old = new URL(e.oldURL).hash.slice(1) || 'home', [to] = route(), from = old.split('/')[0]; spots[old] = scrollY;
    if (to === 'round') { if (from === 'trends' || from === 'home') ui.from = '#' + from; else if (from === 'card') ui.from = '#home'; }
    if (refresh()) return;
    ui.edit = null; ui.so = ui.typing = false; if (to !== 'card') ui.ask = ui.skip = false;
    draw(); scrollTo(0, ['round', 'course'].includes(from) ? spots[to] || 0 : 0); // back to a list lands where he left it
  });
  const reread = () => { if (route()[0] === 'course' || ui.typing) return; DB.load(); draw(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reread(); else if (route()[0] === 'play') draw(); });
  window.addEventListener('storage', reread);
  document.addEventListener('touchstart', () => { }, { passive: true });
  // New version: take it between screens, never in the middle of a hole or a form
  let stale = false;
  const refresh = () => { if (!stale || ['play', 'course'].includes(route()[0])) return false; location.reload(); return true; };
  draw();
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker; let had = !!sw.controller;
    sw.addEventListener('controllerchange', () => { if (had) { stale = true; if (performance.now() < 8000) refresh(); } had = true; });
    sw.register('sw.js').then(g => document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') g.update().catch(() => { }); })).catch(() => { });
  }
})();

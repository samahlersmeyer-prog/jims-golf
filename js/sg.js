// Strokes gained math. Pure functions, no DOM. Tested by tools/test.mjs.
// Full-swing baseline: Table B.1, Mark Broadie, "Assessing Golfer Performance on the PGA TOUR" (Interfaces, 2012).
// Putting baseline: PGA Tour ShotLink averages 2004-2012 published in Broadie's "Every Shot Counts" (2014).
(function (root) {
  // yards: [tee, fairway, rough, sand, recovery]
  const YDS = [
    [10, null, 2.18, 2.34, 2.43, 3.45], [20, null, 2.40, 2.59, 2.53, 3.51], [30, null, 2.52, 2.70, 2.66, 3.57],
    [40, null, 2.60, 2.78, 2.82, 3.71], [50, null, 2.66, 2.87, 2.92, 3.79], [60, null, 2.70, 2.91, 3.15, 3.83],
    [80, null, 2.75, 2.96, 3.24, 3.84], [100, 2.92, 2.80, 3.02, 3.23, 3.80], [120, 2.99, 2.85, 3.08, 3.21, 3.78],
    [140, 2.97, 2.91, 3.15, 3.22, 3.80], [160, 2.99, 2.98, 3.23, 3.28, 3.81], [180, 3.05, 3.08, 3.31, 3.40, 3.82],
    [200, 3.12, 3.19, 3.42, 3.55, 3.87], [220, 3.17, 3.32, 3.53, 3.70, 3.92], [240, 3.25, 3.45, 3.64, 3.84, 3.97],
    [260, 3.45, 3.58, 3.74, 3.93, 4.03], [280, 3.65, 3.69, 3.83, 4.00, 4.10], [300, 3.71, 3.78, 3.90, 4.04, 4.20],
    [320, 3.79, 3.84, 3.95, 4.12, 4.31], [340, 3.86, 3.88, 4.02, 4.26, 4.44], [360, 3.92, 3.95, 4.11, 4.41, 4.56],
    [380, 3.96, 4.03, 4.21, 4.55, 4.66], [400, 3.99, 4.11, 4.30, 4.69, 4.75], [420, 4.02, 4.19, 4.40, 4.83, 4.84],
    [440, 4.08, 4.27, 4.49, 4.97, 4.94], [460, 4.17, 4.34, 4.58, 5.11, 5.03], [480, 4.28, 4.42, 4.68, 5.25, 5.13],
    [500, 4.41, 4.50, 4.77, 5.40, 5.22], [520, 4.54, 4.58, 4.87, 5.54, 5.32], [540, 4.65, 4.66, 4.96, 5.68, 5.41],
    [560, 4.74, 4.74, 5.06, 5.82, 5.51], [580, 4.79, 4.82, 5.15, 5.96, 5.60], [600, 4.82, 4.89, 5.25, 6.10, 5.70]];
  const FEET = [[1, 1], [2, 1.01], [3, 1.05], [4, 1.13], [5, 1.23], [6, 1.34], [7, 1.42], [8, 1.5], [10, 1.61], [15, 1.78],
    [20, 1.87], [25, 1.94], [30, 2], [40, 2.12], [50, 2.21], [60, 2.28], [90, 2.4], [100, 2.45]];
  const COL = { tee: 1, F: 2, R: 3, B: 4, T: 5 };
  const CATS = [['ott', 'Off the tee'], ['app', 'Approach'], ['arg', 'Around the green'], ['putt', 'Putting']];
  const SHORT = 50; // yards to the middle of the green, about 30 from its edge

  // shortcut: distances outside the published range use the nearest published value
  function interp(rows, c, x) {
    rows = rows.filter(r => r[c] != null);
    if (x <= rows[0][0]) return rows[0][c];
    for (let i = 1; i < rows.length; i++) if (x <= rows[i][0]) {
      const a = rows[i - 1], b = rows[i];
      return a[c] + (b[c] - a[c]) * (x - a[0]) / (b[0] - a[0]);
    }
    return rows[rows.length - 1][c];
  }
  // l: tee, F fairway, R rough, B bunker, T trees, G green (d in feet), H holed
  const expected = (l, d) => l === 'H' ? 0 : l === 'G' ? interp(FEET, 1, d) : interp(YDS, COL[l], d);

  // Hole record: { y?: measured tee yardage, s: [{l, d, e?: guessed distance, p?: penalty strokes, x?: not committed before this swing}], pt?: putts, px?: not committed on a putt, so?: score only }
  // Round record: cm 1 = he tracked commitment that day, 0 = he said he didn't
  const last = h => h.s[h.s.length - 1];
  const complete = h => !!h && (h.so > 0 || (h.s.length > 0 && (last(h).l === 'H' || (last(h).l === 'G' && h.pt > 0))));
  const detailed = h => complete(h) && !h.so;
  const pens = h => h.s.reduce((t, x) => t + (x.p || 0), 0);
  const score = h => h.so || h.s.length + pens(h) + (h.pt || 0);
  const teeYds = (h, c) => h.y || c.yds;

  function shots(h, c) {
    const out = []; let from = { l: 'tee', d: teeYds(h, c) };
    h.s.forEach((to, i) => {
      const cat = from.l === 'tee' ? (c.par > 3 ? 'ott' : 'app') : from.d <= SHORT ? 'arg' : 'app';
      out.push({ n: i + 1, cat, from, to, e: !!(from.e || to.e), x: !!to.x, sg: expected(from.l, from.d) - expected(to.l, to.d) - 1 - (to.p || 0) });
      from = to;
    });
    if (from.l === 'G' && h.pt) out.push({ n: out.length + 1, cat: 'putt', from, putts: h.pt, e: !!from.e, x: !!h.px, sg: expected('G', from.d) - h.pt });
    return out;
  }

  function holeStats(h, c) {
    const s = h.s, first = s[0], toGreen = s.findIndex(x => x.l === 'G' || x.l === 'H');
    const used = k => s.slice(0, k + 1).reduce((t, x) => t + 1 + (x.p || 0), 0);
    const gir = used(toGreen) <= c.par - 2;
    let ud = null, sand = null;
    const at = s.findIndex((x, i) => x.l !== 'G' && x.l !== 'H' && x.d <= SHORT && i < toGreen);
    if (!gir && at >= 0) { ud = score(h) - used(at) <= 2; if (s[at].l === 'B') sand = ud; }
    return { fir: c.par > 3 ? (first.l === 'F' || first.l === 'G' || first.l === 'H') && !first.p : null, gir, ud, sand, pen: pens(h), putts: h.pt || 0 };
  }

  function round(r) {
    const t = { score: 0, par: 0, played: 0, det: 0, sg: 0, cats: { ott: 0, app: 0, arg: 0, putt: 0 }, shots: [], guesses: 0,
      fir: [0, 0], gir: [0, 0], ud: [0, 0], sand: [0, 0], pen: 0, putts: 0, dbl: 0, three: 0, soOver: 0, lapses: 0 };
    r.holes.forEach((h, i) => {
      if (!complete(h)) return;
      const c = r.course.holes[i];
      t.played++; t.score += score(h); t.par += c.par;
      if (score(h) >= c.par + 2) t.dbl++;
      if (h.so) t.soOver += score(h) - c.par;
      if (!detailed(h)) return;
      t.det++;
      shots(h, c).forEach(x => { t.sg += x.sg; t.cats[x.cat] += x.sg; if (x.x) t.lapses++; t.shots.push(Object.assign({ hole: i + 1 }, x)); });
      t.guesses += h.s.filter(x => x.e).length;
      const k = holeStats(h, c);
      ['fir', 'gir', 'ud', 'sand'].forEach(n => { if (k[n] !== null) { t[n][1]++; if (k[n]) t[n][0]++; } });
      t.pen += k.pen; t.putts += k.putts; if (k.putts > 2) t.three++;
    });
    return t;
  }

  // Average strokes gained per hole in each category, over rounds with detail. Null until there are `min` of them.
  function usual(rounds, min = 5) {
    const ts = rounds.map(round).filter(t => t.det >= 9);
    if (ts.length < min) return null;
    const holes = ts.reduce((a, t) => a + t.det, 0), o = {};
    CATS.forEach(([k]) => { o[k] = ts.reduce((a, t) => a + t.cats[k], 0) / holes; });
    return o;
  }

  // World Handicap System score differential, before any course-conditions adjustment
  const differential = (r, t) => t.played === 18 && r.course.slope && r.course.rating ? Math.round((t.score - r.course.rating) * 1130 / r.course.slope) / 10 : null;

  function yards(a, b) {
    const R = 6967420, q = Math.PI / 180, dy = (b.lat - a.lat) * q, dx = (b.lon - a.lon) * q * Math.cos((a.lat + b.lat) / 2 * q);
    return Math.round(R * Math.hypot(dx, dy)); // flat-earth is exact to a yard at golf distances
  }

  root.SG = { expected, complete, detailed, score, shots, holeStats, round, usual, differential, yards, teeYds, last, CATS, SHORT };
})(typeof window === 'undefined' ? globalThis : window);

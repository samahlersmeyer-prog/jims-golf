// node tools/test.mjs
import assert from 'node:assert/strict';
import '../js/sg.js';
const S = globalThis.SG, near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} vs ${b}`);
const p4 = { par: 4, yds: 389 }, p3 = { par: 3, yds: 142 }, p5 = { par: 5, yds: 518 };
const s = (l, d, x) => ({ l, d, ...x });
const cases = [
  ['birdie', p4, { s: [s('F', 140), s('G', 8)], pt: 1 }, 3, { fir: true, gir: true, ud: null, sand: null }],
  ['par from rough', p4, { s: [s('R', 150), s('G', 20)], pt: 2 }, 4, { fir: false, gir: true }],
  ['bunker save', p4, { s: [s('F', 150), s('B', 15), s('G', 5)], pt: 1 }, 4, { gir: false, ud: true, sand: true }],
  ['bunker no save', p4, { s: [s('F', 150), s('B', 15), s('G', 12)], pt: 2 }, 5, { ud: false, sand: false }],
  ['penalty drop', p4, { s: [s('R', 180, { p: 1 }), s('G', 30)], pt: 2 }, 5, { fir: false, gir: false, ud: null }],
  ['out of bounds, re-tee', p4, { s: [s('tee', 389, { p: 1 }), s('F', 140), s('G', 20)], pt: 2 }, 6, { gir: false }],
  ['chip-in', p3, { s: [s('R', 12), s('H', 0)] }, 2, { fir: null, gir: false, ud: true }],
  ['3-putt', p3, { s: [s('G', 45)], pt: 3 }, 4, { gir: true }],
  ['hole in one', p3, { s: [s('H', 0)] }, 1, { gir: true }],
  ['eagle', p5, { s: [s('F', 250), s('G', 15)], pt: 1 }, 3, { gir: true }],
];
for (const [name, c, h, want, st] of cases) {
  assert.equal(S.score(h), want, name); assert.ok(S.complete(h), name);
  near(S.shots(h, c).reduce((t, x) => t + x.sg, 0), S.expected('tee', c.yds) - want, name + ' adds up');
  const got = S.holeStats(h, c); for (const k in st) assert.equal(got[k], st[k], `${name} ${k}`);
}
// 5,000 random holes must add up too
const L = ['F', 'R', 'B', 'T'], rnd = n => Math.floor(Math.random() * n);
for (let i = 0; i < 5000; i++) {
  const c = [p3, p4, p5][rnd(3)], h = { s: Array.from({ length: rnd(5) }, () => s(L[rnd(4)], 1 + rnd(400), rnd(6) ? {} : { p: 1 })) };
  if (rnd(8)) { h.s.push(s('G', 1 + rnd(90))); h.pt = 1 + rnd(4); } else h.s.push(s('H', 0));
  near(S.shots(h, c).reduce((t, x) => t + x.sg, 0), S.expected('tee', c.yds) - S.score(h), 'random');
}
// published anchors, interpolation, limits
assert.equal(S.expected('G', 8), 1.5); near(S.expected('F', 150), 2.945, 'interp'); assert.equal(S.expected('F', 3), 2.18); assert.equal(S.expected('tee', 700), 4.82);
assert.equal(S.shots(cases[0][2], p4).map(x => x.cat).join(), 'ott,app,putt');
assert.equal(S.shots(cases[6][2], p3).map(x => x.cat).join(), 'app,arg');
// incomplete and score-only holes
assert.ok(!S.complete({ s: [] }) && !S.complete({ s: [s('G', 10)] }) && !S.complete({ s: [s('F', 100)] }));
const course = { rating: 71.7, slope: 133, holes: Array(18).fill(p4) };
const t = S.round({ course, holes: [cases[0][2], { s: [], so: 6 }, { s: [] }] });
assert.equal(t.dbl, 1); assert.equal(t.soOver, 2); assert.equal(t.lapses, 0);
const lapse = S.round({ course, holes: [{ s: [s('F', 150, { x: 1 }), s('G', 20)], pt: 3, px: 1 }, { s: [s('F', 100, { x: 1 })], so: 5 }] });
assert.equal(lapse.lapses, 2); assert.equal(lapse.three, 1);
assert.equal(t.score, 9); assert.equal(t.det, 1); assert.equal(t.played, 2);
// differentials match the club's posted numbers on unadjusted rounds
for (const [g, d] of [[82, 8.8], [85, 11.3], [80, 7.1], [73, 1.1], [92, 17.2], [81, 7.9], [78, 5.4], [74, 2], [88, 13.8]]) assert.equal(S.differential({ course }, { played: 18, score: g }), d);
assert.ok(Math.abs(S.yards({ lat: 41, lon: -85 }, { lat: 41.001, lon: -85 }) - 121.6) < 1);
assert.equal(S.usual([]), null);
console.log('All strokes gained checks pass');
// built-in greens: 18 different ones, all on the course, and his own saved spot wins
globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() { } };
await import('../js/store.js');
const spots = DB.courses[0].holes.map((_, i) => DB.green('chestnut', i)); assert.equal(new Set(spots.map(g => g.lat + ',' + g.lon)).size, 18);
assert.ok(spots.every(g => g.lat > 41.074 && g.lat < 41.0844 && g.lon > -85.3033 && g.lon < -85.2787)); // inside the course boundary
DB.courses[0].greens[4] = { lat: 1, lon: 2 }; assert.deepEqual(DB.green('chestnut', 4), { lat: 1, lon: 2 });

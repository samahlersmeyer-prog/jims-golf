// Everything lives on this phone in localStorage. Every tap is written right away.
(function () {
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem('jg:' + k)) ?? d; } catch { return d; } };
  const P = [4, 4, 5, 4, 3, 4, 3, 4, 5, 4, 4, 5, 4, 3, 4, 3, 4, 5];
  const Y = [389, 366, 518, 395, 142, 389, 168, 370, 540, 353, 364, 527, 371, 171, 419, 179, 366, 531];
  const H = [13, 11, 3, 1, 17, 7, 15, 5, 9, 10, 14, 4, 12, 18, 2, 16, 8, 6];
  const chestnut = { id: 'chestnut', name: 'Chestnut Hills', tee: 'White', rating: 71.7, slope: 133, holes: P.map((par, i) => ({ par, yds: Y[i], hcp: H[i] })), greens: {} };

  // Middle of each Chestnut Hills green, from OpenStreetMap (ODbL), hole numbers matched to the club's hole diagrams and satellite photos
  const G = [[41.0804114, -85.2906080], [41.0809730, -85.2863400], [41.0794311, -85.2801295], [41.0784493, -85.2839939], [41.0768682, -85.2844355], [41.0770926, -85.2801892], [41.0762121, -85.2793797], [41.0756527, -85.2832794], [41.0760683, -85.2904326],
    [41.0806882, -85.2940858], [41.0842017, -85.2955732], [41.0840752, -85.3021025], [41.0817636, -85.3010221], [41.0814776, -85.2970924], [41.0780652, -85.2987978], [41.0764481, -85.2971607], [41.0750339, -85.3004379], [41.0755606, -85.2951043]];

  const DB = {
    // A spot he saved himself wins over the built-in one
    green(id, i) { const c = DB.course(id); return c.greens[i] || (c.id === 'chestnut' ? { lat: G[i][0], lon: G[i][1] } : undefined); },
    // Read again whenever this tab comes back: another tab or the installed app may have saved since
    load() { DB.active = get('active', null); DB.rounds = get('rounds', []); DB.posted = get('posted', window.START || []); DB.courses = get('courses', [chestnut]); DB.set = get('set', {}); },
    // Returns false if the phone refuses the write, so the app can say so instead of losing data quietly.
    save(k) {
      try { localStorage.setItem('jg:' + k, JSON.stringify(DB[k])); return true; }
      catch { window.dispatchEvent(new Event('savefail')); return false; }
    },
    course: id => DB.courses.find(c => c.id === id) || DB.courses[0],
    backup: () => JSON.stringify({ app: 'jims-golf', v: 1, at: new Date().toISOString(), active: DB.active, rounds: DB.rounds, posted: DB.posted, courses: DB.courses }),

    // Merge a backup in. Nothing already on the phone is removed. Every field is re-checked because it comes from a file.
    restore(text) {
      let b; try { b = JSON.parse(text); } catch { b = null; }
      if (!b || b.app !== 'jims-golf') throw new Error('That isn’t a Jim’s Golf backup. Pick the file named jims-golf-backup.');
      const num = (x, lo, hi, d) => Number.isFinite(+x) && x !== null && +x >= lo && +x <= hi ? +x : d, str = (x, n = 60) => String(x ?? '').slice(0, n);
      const arr = x => Array.isArray(x) ? x : [];
      const hole = h => ({ par: num(h?.par, 3, 6, 4), yds: num(h?.yds, 30, 800, 380), hcp: num(h?.hcp, 1, 18, undefined) });
      const course = c => {
        const greens = {};
        for (const [k, g] of Object.entries(c?.greens || {})) if (num(k, 0, 17, -1) >= 0 && num(g?.lat, -90, 90, null) !== null && num(g?.lon, -180, 180, null) !== null) greens[+k] = { lat: +g.lat, lon: +g.lon };
        return { id: str(c?.id), name: str(c?.name) || 'Course', tee: str(c?.tee), rating: num(c?.rating, 50, 90, null), slope: num(c?.slope, 55, 155, null), holes: Array.from({ length: 18 }, (_, i) => hole(arr(c?.holes)[i])), greens };
      };
      const played = h => {
        const o = { s: arr(h?.s).filter(x => ['tee', 'F', 'R', 'B', 'T', 'G', 'H'].includes(x?.l)).slice(0, 30).map(x => ({ l: x.l, d: num(x.d, 0, 800, 0), ...(x.e ? { e: 1 } : {}), ...(x.p ? { p: num(x.p, 1, 3, 1) } : {}), ...(x.x ? { x: 1 } : {}) })) };
        if (h?.pt) o.pt = num(h.pt, 1, 12, 2); if (h?.pt && h?.px) o.px = 1; if (h?.so) o.so = num(h.so, 1, 20, 5); if (h?.y) o.y = num(h.y, 30, 800, undefined); if (h?.pen) o.pen = h.pen === 2 && o.s.length ? 2 : 1;
        return o;
      };
      const round = r => ({ id: str(r?.id), at: num(r?.at, 0, 1e14, Date.now()), f: num(r?.f, 0, 1e14, undefined), course: course(r?.course), i: num(r?.i, 0, 17, 0), ...(r?.cm === 0 || r?.cm === 1 ? { cm: r.cm } : {}), holes: Array.from({ length: 18 }, (_, i) => played(arr(r?.holes)[i])) });
      const add = (k, items, key) => { const have = new Set(DB[k].map(key)), fresh = items.filter(x => !have.has(key(x))); DB[k] = DB[k].concat(fresh); DB.save(k); return fresh.length; };
      let n = add('rounds', arr(b.rounds).filter(r => r?.id).map(round), r => r.id);
      DB.rounds.sort((a, z) => a.at - z.at); DB.save('rounds');
      n += add('posted', arr(b.posted).filter(p => /^\d{4}-\d{2}$/.test(p?.m)).map(p => ({ n: num(p.n, 0, 9999, 0), m: p.m, score: num(p.score, 40, 200, 90), diff: num(p.diff, -20, 80, 0), course: str(p.course), tee: str(p.tee) })), p => p.m + '#' + p.n);
      DB.posted.sort((a, z) => a.n - z.n); DB.save('posted');
      arr(b.courses).map(course).forEach(c => {
        const mine = DB.courses.find(x => x.id === c.id);
        if (!mine) { if (c.id) DB.courses.push(c); } else mine.greens = { ...c.greens, ...mine.greens };
      });
      DB.save('courses');
      if (!DB.active && b.active) { DB.active = round(b.active); DB.save('active'); }
      return n;
    },
  };
  DB.load(); window.DB = DB;
})();

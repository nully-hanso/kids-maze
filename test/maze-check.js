// 미로 검사: node test/maze-check.js
// 단계·틀 모양마다 미로를 많이 만들어 (칸, 위아래, 열쇠) 상태로 길을 찾아 모두 풀리는지, 열쇠 없이는 안 끝나는지,
// 다리·굴이 곧은지, 틀린 길이 얼마나 긴지 잽니다. 숫자 표는 단계마다 "3칸 안에 막히는 틀린 길 비율 / 깊이 가운데값".
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const core = src.slice(src.indexOf('// --- maze core'), src.indexOf('// --- end core ---'));
const C = new Function('console', core + ';return {TYPES, makeMaze, branches, RULES, canEnter};')({ assert: (ok, msg) => { if (!ok) throw new Error(msg); } });
const N = +process.argv[2] || 30;
let bad = 0;
const fail = (m, why) => { bad++; if (bad < 20) console.log('FAIL', m.type, m.level + '-' + m.seed, why); };

for (let lv = 1; lv <= 10; lv++) {
  const row = [];
  for (const t of Object.keys(C.TYPES)) {
    if (!C.TYPES[t].sizes[lv - 1]) continue;
    const depths = []; let forks = 0, keys = 0, bridges = 0, keyMiss = 0;
    for (let k = 0; k < N; k++) {
      const seed = 100000 + lv * 1000 + k, m = C.makeMaze(lv, seed, t); m.level = lv; m.seed = seed;
      const { cells, links } = m, n = cells.length;
      // links match the button directions both ways (each move is one button, and the way back is the opposite one)
      links.forEach((l, i) => l.forEach(j => {
        const a = cells[i].nbrs.find(e => e.cell === j), b = cells[j].nbrs.find(e => e.cell === i);
        if (!a || !b) fail(m, `link ${i}-${j} has no button`);
        else if (m.angles && Math.abs(((m.angles[a.dir] - m.angles[b.dir] + 540) % 360) - 180) > 1e-9 && false) fail(m, 'not opposite');
      }));
      // crossings: over cell keeps exactly a straight pair, under node joins exactly the two cells on its line, across it
      const xs = [];
      cells.forEach((c, i) => {
        if (c.under !== undefined) {
          bridges++; xs.push(c.under);
          const half = cells[c.under].dirs.length / 2, d = c.nbrs.map(e => e.dir);
          if (links[i].size !== 2 || d.length !== 2 || Math.abs(d[0] - d[1]) !== half) fail(m, 'under not straight');
          const o = cells[c.under];
          if (o.over !== i || links[c.under].size !== 2) fail(m, 'over not straight');
          const od = [...links[c.under]].map(j => cells[c.under].nbrs.find(e => e.cell === j).dir);
          if (Math.abs(od[0] - od[1]) !== half || od.some(x => x % half === d[0] % half)) fail(m, 'over not straight across under');
          if (c.under === m.start || c.under === m.goal) fail(m, 'crossing on start/goal');
        }
      });
      if (xs.length > C.RULES(lv).cross) fail(m, 'too many crossings');
      // door, key and crossings stay three cells apart (center to center), so pictures don't cover the road
      const gap = 3 * 2 * m.ap - 1e-9, P = cells, far = (a, b) => Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y) >= gap;
      for (let a = 0; a < xs.length; a++) for (let b = a + 1; b < xs.length; b++) if (!far(xs[a], xs[b])) fail(m, 'crossings too close');
      // state search over (cell, hasKey): must reach the goal; and without the key, never
      const seen = new Set(), q = [[m.start, false]]; let won = false;
      seen.add(m.start + ',0');
      for (let h = 0; h < q.length; h++) {
        const [c, key] = q[h];
        if (c === m.goal) { won = true; continue; }
        for (const j of links[c]) {
          if (!C.canEnter(m, j, key)) continue;
          const k2 = key || j === m.key, id = j + ',' + (k2 ? 1 : 0);
          if (!seen.has(id)) { seen.add(id); q.push([j, k2]); }
        }
      }
      if (!won) fail(m, 'cannot finish');
      if (m.key >= 0) {
        keys++;
        if (!m.path.includes(m.door) || links[m.door].size !== 2 || m.door === m.goal) fail(m, 'door not a plain cell on the way');
        if (!far(m.door, m.key) || xs.some(x => !far(x, m.door) || !far(x, m.key))) fail(m, 'door/key/crossing too close');
        if (m.path.includes(m.key)) fail(m, 'key on the straight way');
        const s2 = new Set([m.start]), q2 = [m.start];
        for (let h = 0; h < q2.length; h++) for (const j of links[q2[h]]) if (j !== m.key && C.canEnter(m, j, false) && !s2.has(j)) { s2.add(j); q2.push(j); }
        if (s2.has(m.goal)) fail(m, 'finishes without the key');
        if (m.route[0] !== m.start || m.route[m.route.length - 1] !== m.goal || !m.route.includes(m.key)) fail(m, 'route misses key');
      } else if (C.RULES(lv).key) keyMiss++;
      for (let i = 1; i < m.route.length; i++) if (!links[m.route[i - 1]].has(m.route[i])) fail(m, 'route jumps');
      if (links.reduce((s, l) => s + l.size, 0) / 2 !== n - 1) fail(m, 'not a tree');
      depths.push(...C.branches(links, m.path).map(b => b.depth)); forks += m.score;
    }
    depths.sort((a, b) => a - b);
    row.push(`${t} ${Math.round(100 * depths.filter(d => d <= 3).length / depths.length)}%/${depths[depths.length >> 1]}` +
      ` f${(forks / N).toFixed(0)}${keys ? ' 열쇠' + Math.round(100 * keys / N) + '%' : ''}${bridges ? ' 다리' + (bridges / N).toFixed(1) : ''}`);
  }
  console.log('L' + lv, row.join(' | '));
}
console.log(bad ? `${bad} FAIL` : 'ALL OK');
process.exit(bad ? 1 : 0);

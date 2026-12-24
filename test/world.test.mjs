// Builds every site without a GPU and walks it: each relic must be reachable on foot from the spawn point.
import assert from 'node:assert';
globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }) }) };
const { SITES } = await import('../src/sites/index.js');
const { World } = await import('../src/world.js');
const only = process.argv[2], G = 0.5;
for (const s of SITES.filter((q) => !only || q.id === only)) {
  const w = new World(); const t = performance.now(); s.build(w); w.finish(); const ms = performance.now() - t;
  let tris = 0; w.scene.traverse((o) => { if (o.isMesh) { const g = o.geometry; tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.count ?? g.instanceCount ?? 1); g.computeBoundingBox?.(); } });
  const [sx, sz] = s.spawn, y0 = w.ground(sx, sz, 1e3);
  const q = [{ x: sx, y: y0, z: sz }], seen = new Map(), key = (p) => `${Math.round(p.x / G)},${Math.round(p.z / G)},${Math.round(p.y / 1.5)}`; seen.set(key(q[0]), 1);
  const goals = s.relics.map((r) => ({ r, y: w.ground(r.at[0], r.at[1], r.at[2] ?? w.height(...r.at)), best: 1e9 }));
  for (let i = 0; i < q.length; i++) {
    const p = q[i]; for (const g of goals) g.best = Math.min(g.best, Math.hypot(p.x - g.r.at[0], p.z - g.r.at[1], (p.y - g.y) * 1.5));
    if (goals.every((g) => g.best < 1.5)) break;
    for (const [dx, dz] of [[G, 0], [-G, 0], [0, G], [0, -G]]) {
      const n = { ...p }; for (let h = 0; h < 2; h++) { w.move(n, dx / 2, dz / 2); n.y = w.ground(n.x, n.z, n.y); } const k = key(n); if (!seen.has(k)) { seen.set(k, 1); q.push(n); }
    }
  }
  console.log(s.id.padEnd(10), `build ${ms.toFixed(0)}ms  tris ${(tris / 1e6).toFixed(2)}M  solids ${w.solids.length}  walked ${q.length}`, goals.map((g) => `${g.y.toFixed(1)}m:${g.best.toFixed(1)}`).join(' '));
  if (!process.env.SOFT) for (const g of goals) assert(Math.abs(g.y - (g.r.at[2] ?? g.y)) < 2, `${s.id}: "${g.r.title}" sits at the wrong height`) ?? assert(g.best < 1.5, `${s.id}: cannot reach "${g.r.title}" (closest ${g.best.toFixed(1)} m)`);
}

// Every relic exists, stays inside its triangle budget and comes out the same size.
import assert from 'node:assert';
const { SITES } = await import('../src/sites/index.js');
const { RELICS, SIZE, makeRelic, relicName } = await import('../src/relics.js');
for (const s of SITES) {
  assert.equal(RELICS[s.id].length, s.relics.length, `${s.id}: one model per relic`);
  s.relics.forEach((_, i) => {
    let tris = 0, r = 0;
    makeRelic(s.id, i).traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; tris += p.count / 3; for (let k = 0; k < p.count; k++) r = Math.max(r, Math.hypot(p.getX(k), p.getY(k), p.getZ(k))); });
    if (process.env.SHOW) console.log(s.id.padEnd(10), i, relicName(s.id, i).padEnd(32), tris);
    assert(tris < 1500, `${relicName(s.id, i)}: ${tris} triangles`); assert(Math.abs(r - SIZE) < 1e-3, `${relicName(s.id, i)}: radius ${r}`);
  });
}
console.log('relics     21 models, all under 1,500 triangles');

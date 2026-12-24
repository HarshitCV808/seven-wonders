// Builds every site without a GPU, then walks and jumps all over it. Each relic must be reachable on foot,
// and nothing the player does may carry their chest or eyes through a drawn surface.
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }) }) };
const { SITES } = await import('../src/sites/index.js');
const { World, EYE, JUMP } = await import('../src/world.js');
const { pack } = await import('../src/models.js');
const only = process.argv[2], G = 0.5, CHEST = 1.2, DT = 1 / 60;

if (!only) { // one process per site, side by side
  const codes = await Promise.all(SITES.map((s) => new Promise((done) => spawn(process.execPath, [process.argv[1], s.id], { stdio: 'inherit' }).on('close', done))));
  process.exit(codes.some(Boolean) ? 1 : 0);
}

/* The scanned models as the game sees them, minus textures (three's own loader needs a browser). */
function model(name) {
  const at = new URL(`../public/models/${name}/${name}`, import.meta.url), g = JSON.parse(readFileSync(`${at.pathname}.gltf`)), bin = readFileSync(`${at.pathname}.bin`), root = new THREE.Group();
  const read = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], T = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], o = bin.byteOffset + v.byteOffset; return new THREE.BufferAttribute(new T(bin.buffer.slice(o, o + v.byteLength), 0, a.count * n), n); };
  for (const n of g.nodes) { const o = new THREE.Group(); o.position.fromArray(n.translation ?? [0, 0, 0]); for (const p of g.meshes[n.mesh].primitives) { const b = new THREE.BufferGeometry(); b.setAttribute('position', read(p.attributes.POSITION)); b.setIndex(read(p.indices)); o.add(new THREE.Mesh(b, new THREE.MeshStandardMaterial())); } root.add(o); }
  return pack(root);
}

/* Every opaque drawn triangle near walking height, bucketed by square metre. Plants, grass and sprites are left out; boulders are in. */
function drawn(w, lo, hi) {
  const P = [], cells = new Map(), cell = (i, j) => i * 4096 + j;
  w.scene.traverse((o) => {
    if (!o.isMesh || (o.isInstancedMesh && !o.userData.wall) || o.isReflector || o.geometry.isInstancedBufferGeometry || o.material.isShaderMaterial) return;
    const p = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : p.count, M = new THREE.Matrix4(), V = new THREE.Vector3(); o.updateMatrix();
    for (let c = 0; c < (o.count ?? 1); c++) for (let i = (o.isInstancedMesh ? o.getMatrixAt(c, M) : M.copy(o.matrix), 0); i < n; i += 3) {
      const v = [0, 1, 2].map((k) => V.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(M).toArray());
      const [x, y, z] = [0, 1, 2].map((k) => [Math.min(v[0][k], v[1][k], v[2][k]), Math.max(v[0][k], v[1][k], v[2][k])]);
      if (y[1] < lo || y[0] > hi || x[1] < -260 || x[0] > 260 || z[1] < -260 || z[0] > 260) continue;
      const id = P.length / 9; P.push(...v.flat());
      for (let a = Math.floor(Math.max(x[0], -260) - 0.3); a <= Math.min(x[1], 260) + 0.3; a++) for (let b = Math.floor(Math.max(z[0], -260) - 0.3); b <= Math.min(z[1], 260) + 0.3; b++) { const k = cell(a, b); cells.has(k) ? cells.get(k).push(id) : cells.set(k, [id]); }
    }
  });
  const T = new Float64Array(P), at = (x, z) => cells.get(cell(Math.floor(x), Math.floor(z))) ?? [];
  return {
    hit(x, y, z, X, Y, Z) { // does the segment pass through a triangle? (Möller–Trumbore)
      const dx = X - x, dy = Y - y, dz = Z - z; if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-9) return false;
      for (const id of at(x, z)) {
        const i = id * 9, ax = T[i], ay = T[i + 1], az = T[i + 2], ex = T[i + 3] - ax, ey = T[i + 4] - ay, ez = T[i + 5] - az, fx = T[i + 6] - ax, fy = T[i + 7] - ay, fz = T[i + 8] - az;
        const px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx, det = ex * px + ey * py + ez * pz; if (Math.abs(det) < 1e-12) continue;
        const sx = x - ax, sy = y - ay, sz = z - az, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
        const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
        const t = (fx * qx + fy * qy + fz * qz) / det; if (t >= 0 && t <= 1) return (this.last = [ax, ay, az, ax + ex, ay + ey, az + ez, ax + fx, ay + fy, az + fz].map((v) => v.toFixed(1)).join(' '));
      }
      return false;
    },
    near(x, y, z) { // anything within a stride that a jump could meet?
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const id of at(x + a, z + b)) { const i = id * 9; if (Math.max(T[i + 1], T[i + 4], T[i + 7]) > y + 0.7 && Math.min(T[i + 1], T[i + 4], T[i + 7]) < y + 2.7) return true; }
      return false;
    },
  };
}

const s = SITES.find((q) => q.id === only), w = new World(Object.fromEntries((SITES.find((q) => q.id === only).models ?? []).map((n) => [n, model(n)]))); let t = performance.now(); s.build(w); w.finish(); const ms = performance.now() - t; t = performance.now();
let tris = 0; w.scene.traverse((o) => { if (o.isMesh) { const g = o.geometry; tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.count ?? g.instanceCount ?? 1); } });

// a jump must stop under a low solid, and never sink into the floor
{ const c = new World(); c.solid(4, 1, 4, 0, 2.2, 0); c.finish(); const m = { p: { x: 0, y: 0, z: 0 }, vy: JUMP }; let peak = 0, n = 0; while (!c.fall(m, DT)) { peak = Math.max(peak, m.p.y); assert(++n < 200); } assert(peak < 0.46 && m.p.y === 0, `head went through the ceiling (${peak})`); }

const [sx, sz] = s.spawn, y0 = w.ground(sx, sz, 1e3);
const goals = s.relics.map((r) => ({ r, y: w.ground(r.at[0], r.at[1], r.at[2] ?? w.height(...r.at)), best: 1e9 }));
const ys = [y0, ...goals.map((g) => g.y)], walls = drawn(w, Math.min(...ys) - 12, Math.max(...ys) + 14);
const q = [{ x: sx, y: y0, z: sz }], seen = new Set(), leaks = new Map(); let hops = 0;
const key = (p) => `${Math.round(p.x / G)},${Math.round(p.z / G)},${Math.round(p.y / 1.5)}`, visit = (p, foot) => { const k = key(p); if (!seen.has(k)) { seen.add(k); p.foot = foot; q.push(p); } }; seen.add(key(q[0])); q[0].foot = true;
const check = (x, y, z, p, how) => { for (const h of [CHEST, EYE]) if (walls.hit(x, y + h, z, p.x, p.y + h, p.z)) { const k = `${Math.round(p.x / 3) * 3},${Math.round(p.z / 3) * 3}`, l = leaks.get(k) ?? { n: 0, how, y: p.y, x: p.x, z: p.z, h, from: [x, y, z], tri: walls.last }; l.n++; leaks.set(k, l); return true; } return false; };
const walked = (foot) => { for (; walked.i < q.length; walked.i++) {
  const p = q[walked.i];
  if (p.foot) for (const g of goals) g.best = Math.min(g.best, Math.hypot(p.x - g.r.at[0], p.z - g.r.at[1], (p.y - g.y) * 1.5));
  for (const [dx, dz] of [[G, 0], [-G, 0], [0, G], [0, -G]]) {
    const n = { x: p.x, y: p.y, z: p.z }; let bad = false;
    for (let h = 0; h < 4 && !bad; h++) { const { x, y, z } = n; w.move(n, dx / 4, dz / 4); const g = w.ground(n.x, n.z, n.y); if (n.y - g > 0.7) { const m = { p: n, vy: 0 }; while (!w.fall(m, DT)); } else n.y = g; bad = check(x, y, z, n.y < y - 0.7 ? { x: n.x, y, z: n.z } : n, 'walking'); }
    if (!bad) visit(n, foot);
  }
} }; walked.i = 0; walked(true); const onFoot = q.length;
for (let i = 0; i < q.length; i++) { // jumps can also reach places walking cannot, so whatever they land on is walked too
  const p = q[i]; if ((Math.round(p.x / G) + Math.round(p.z / G)) % 2 || !walls.near(p.x, p.y, p.z)) continue; hops++;
  for (let a = 0; a < 8; a++) {
    const v = 9.5 * DT, dx = Math.cos((a * Math.PI) / 4) * v, dz = Math.sin((a * Math.PI) / 4) * v, m = { p: { x: p.x, y: p.y, z: p.z }, vy: JUMP }; let bad = false, down = false, n = 0;
    while (!bad && !down && n++ < 400) { const { x, y, z } = m.p; w.move(m.p, dx, dz); down = w.fall(m, DT); bad = check(x, y, z, m.p, 'jumping'); }
    if (!bad) visit(m.p, false);
  }
  walked(false);
}
console.log(s.id.padEnd(10), `build ${ms.toFixed(0)}ms  tris ${(tris / 1e6).toFixed(2)}M  solids ${w.solids.length}  walked ${onFoot} +${q.length - onFoot} by jumping, ${hops} jump spots, ${((performance.now() - t) / 1000).toFixed(0)}s `, goals.map((g) => `${g.y.toFixed(1)}m:${g.best.toFixed(1)}`).join(' '));
const list = [...leaks.values()].sort((a, b) => b.n - a.n);
if (list.length) console.log(`${s.id}: ${list.length} places where the player passes through something drawn\n` + list.slice(0, +process.env.SHOW || 12).map((l) => `   ${l.how} at x ${l.x.toFixed(1)}, y ${l.y.toFixed(1)}, z ${l.z.toFixed(1)} (${l.n}×), ${l.h === EYE ? 'eyes' : 'chest'}, from ${l.from.map((v) => v.toFixed(2)).join(' ')} [${l.tri}]`).join('\n'));
for (const g of goals) { assert(Math.abs(g.y - (g.r.at[2] ?? g.y)) < 2, `${s.id}: "${g.r.title}" sits at the wrong height`); assert(g.best < 1.5, `${s.id}: cannot reach "${g.r.title}" (closest ${g.best.toFixed(1)} m)`); }
assert(!list.length, `${s.id}: player passes through drawn walls`);

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise, hash, fbm, clamp, lerp, smooth } from './noise.js';
import { shared, groundMaterial } from './shading.js';
import { ROCKS } from './models.js';

const { cos, sin, PI, sqrt, abs, max, min, hypot } = Math;
export const STEP = 0.65, EYE = 1.68, RADIUS = 0.38, TALL = 1.75, JUMP = 5;

/** Everything one site is made of: merged scenery, collision solids and walkable floors. Metres; +y up. */
export class World {
  constructor(models = {}) {
    this.models = models; // scanned scenery by name; empty = draw everything in code
    this.scene = new THREE.Scene();
    this.parts = new Map(); this.solids = []; this.floors = []; this.ticks = [];
    this.f = { x: 0, y: 0, z: 0, r: 0 };
    this.height = () => 0; this.allowed = () => true;
    this.R = rng(7);
  }

  /* ----- placing geometry ----- */
  at(x, y, z, r, fn) {
    const p = this.f, [X, Z] = this.out(x, z);
    this.f = { x: X, y: p.y + y, z: Z, r: p.r + r }; fn(); this.f = p;
  }
  out(x, z) { const { r, x: X, z: Z } = this.f, c = cos(r), s = sin(r); return [X + x * c + z * s, Z - x * s + z * c]; }
  add(mat, geo, x = 0, y = 0, z = 0, ry = 0) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.groups = [];
    if (ry) g.rotateY(ry);
    g.translate(x, y, z); if (this.f.r) g.rotateY(this.f.r); g.translate(this.f.x, this.f.y, this.f.z);
    this.parts.has(mat) ? this.parts.get(mat).push(g) : this.parts.set(mat, [g]);
  }
  solid(w, h, d, x, y, z, ry = 0) {
    const [X, Z] = this.out(x, z), r = this.f.r + ry;
    this.solids.push({ x: X, z: Z, hw: w / 2, hd: d / 2, c: cos(r), s: sin(r), y0: this.f.y + y, y1: this.f.y + y + h, R: hypot(w, d) / 2 });
  }
  /* steps under a slope that falls from height ya at local z = za to yb at zb, on a base at y */
  slope(w, x, y, za, ya, zb, yb) {
    const n = Math.ceil(abs(zb - za)), d = (zb - za) / n;
    for (let i = 0; i < n; i++) this.solid(w, max(lerp(ya, yb, i / n), lerp(ya, yb, (i + 1) / n)), abs(d), x, y, za + (i + 0.5) * d);
  }
  round(r, h, x, y, z) { const [X, Z] = this.out(x, z); this.solids.push({ x: X, z: Z, r, R: r, y0: this.f.y + y, y1: this.f.y + y + h }); }

  /* y is always the underside */
  box(mat, w, h, d, x, y, z, ry = 0, solid = true) {
    this.add(mat, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, ry);
    if (solid) this.solid(w, h, d, x, y, z, ry);
  }
  cyl(mat, rt, rb, h, x, y, z, seg = 16, solid = true, flat = false) {
    let g = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (flat) { g = g.toNonIndexed(); g.computeVertexNormals(); }
    this.add(mat, g, x, y + h / 2, z);
    if (solid) this.round(max(rt, rb), h, x, y, z);
  }
  /* pts: [radius, y] from bottom to top */
  lathe(mat, pts, x, y, z, seg = 32) { this.add(mat, new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg), x, y, z); }
  /* polygon in x/y, extruded d deep and centred on z */
  ext(mat, pts, d, x, y, z, ry = 0) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))), { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2); this.add(mat, g, x, y, z, ry);
  }
  /**
   * Wall w × h × t standing on y, pierced by holes {x, w, y0, h, top, type}. `h` is the springing height above y0;
   * type: round | point | flat. Doors (y0 < .4) leave a gap in the collision.
   */
  wall(mat, w, h, t, holes, x, y, z, ry = 0, solid = true) {
    const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map((p) => new THREE.Vector2(...p)));
    const doors = [];
    for (const o of holes) {
      const p = holeShape(o); s.holes.push(new THREE.Path(p.map((q) => new THREE.Vector2(...q))));
      if ((o.y0 ?? 0) < 0.4) doors.push(o);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }); g.translate(0, 0, -t / 2);
    this.add(mat, g, x, y, z, ry);
    if (!solid) return;
    this.at(x, y, z, ry, () => {
      let a = -w / 2;
      for (const o of [...doors].sort((p, q) => p.x - q.x)) {
        const l = o.x - o.w / 2, top = (o.y0 ?? 0) + o.h + (o.type === 'flat' ? 0 : o.w * 0.35);
        if (l > a) this.solid(l - a, h, t, (a + l) / 2, 0, 0);
        if (h > top) this.solid(o.w, h - top, t, o.x, top, 0);
        a = o.x + o.w / 2;
      }
      if (w / 2 > a) this.solid(w / 2 - a, h, t, (a + w / 2) / 2, 0, 0);
    });
  }
  /* n steps climbing toward local -z, foot of the flight at the given point */
  stairs(mat, w, rise, run, n, x, y, z, ry = 0) {
    this.at(x, y, z, ry, () => { for (let i = 0; i < n; i++) this.box(mat, w, rise * (i + 1), run, 0, 0, -run * (i + 0.5)); });
  }
  mesh(mat, geo, shadow = true) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; this.scene.add(m); return m;
  }
  /* Smooth sheet from f(u, v) -> [x, y, z, shade], u and v in 0..1; shade needs mat.vertexColors */
  sheet(mat, nu, nv, f, shadow = true) {
    const pos = [], idx = [], c = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [x, y, z, k = 1] = f(i / nu, j / nv); pos.push(x, y, z); c.push(k, k, k); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, d = a + nu + 1; idx.push(a, a + 1, d, a + 1, d + 1, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.computeVertexNormals();
    return this.mesh(mat, g, shadow);
  }
  finish() {
    for (const [mat, list] of this.parts) this.mesh(mat, mergeGeometries(list));
    this.parts.clear();
    this.grid = new Map();
    for (const s of this.solids) {
      const r = s.R + 1;
      for (let i = Math.floor((s.x - r) / 2); i <= Math.floor((s.x + r) / 2); i++) for (let j = Math.floor((s.z - r) / 2); j <= Math.floor((s.z + r) / 2); j++) {
        const k = i * 4096 + j; this.grid.has(k) ? this.grid.get(k).push(s) : this.grid.set(k, [s]);
      }
    }
  }

  /* ----- terrain: one grid, dense in the middle and stretched to the horizon ----- */
  terrain({ extent, core = 160, n = 320, height, mesh = height, paint, layers, slope }) {
    this.height = height;
    const k = core / extent, m = n + 1, pos = new Float32Array(m * m * 3), w = new Float32Array(m * m * 2), idx = [];
    const ax = (i) => { const u = (i / n) * 2 - 1; return extent * (k * u + (1 - k) * u ** 5); };
    for (let j = 0, q = 0; j < m; j++) for (let i = 0; i < m; i++, q++) {
      const x = ax(i), z = ax(j), y = mesh(x, z); pos.set([x, y, z], q * 3);
      const p = paint?.(x, z, y); if (p) w.set([p[0], p[2] ?? 0], q * 2);
      if (i < n && j < n) idx.push(q, q + m, q + 1, q + 1, q + m, q + m + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.BufferAttribute(w, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return this.mesh(groundMaterial({ ...layers, slope }), g);
  }

  /* ----- grass: a patch that wraps around the camera and reads terrain height on the GPU ----- */
  grass({ size = 256, count = 70000, patch = 76, h = 0.32, a, b, cover, center = [0, 0] }) {
    const N = 512, d = new Float32Array(N * N * 2);
    for (let j = 0, i = 0; j < N; j++) for (let q = 0; q < N; q++, i++) {
      const x = ((q + 0.5) / N - 0.5) * size + center[0], z = ((j + 0.5) / N - 0.5) * size + center[1];
      d[i * 2] = this.height(x, z); d[i * 2 + 1] = cover(x, z);
    }
    const t = new THREE.DataTexture(d, N, N, THREE.RGFormat, THREE.FloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [], R = rng(3);
    for (let i = 0; i < 6; i++) {
      const r = R() * PI * 2, x = (R() - 0.5) * 0.42, z = (R() - 0.5) * 0.42, l = 0.6 + R() * 0.6, bend = (R() - 0.3) * 0.5, wd = 0.016 + R() * 0.012, o = pos.length / 3;
      const c = cos(r), s = sin(r);
      for (const [v, q] of [[0, 1], [0.55, 0.75], [1, 0]]) for (const e of q ? [-1, 1] : [0]) pos.push(x + c * e * wd * q - s * bend * v * v, v * l, z + s * e * wd * q + c * bend * v * v);
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const off = new Float32Array(count * 4); for (let i = 0; i < off.length; i++) off[i] = R();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('aO', new THREE.InstancedBufferAttribute(off, 4)); g.setIndex(idx); g.instanceCount = count;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { tH: { value: t }, uP: { value: patch }, uH: { value: h }, uSz: { value: size }, uCt: { value: new THREE.Vector2(...center) }, cA: { value: new THREE.Color(a) }, cB: { value: new THREE.Color(b) } });
      s.vertexShader = 'attribute vec4 aO; uniform sampler2D tH; uniform float uP, uH, uSz, uTime; uniform vec2 uCt; varying vec2 vG;\n' + s.vertexShader.replace('#include <begin_vertex>', `
       vec2 w_ = aO.xy * uP; w_ = mod(w_ - cameraPosition.xz, uP) - uP * .5 + cameraPosition.xz;
       vec2 uv_ = (w_ - uCt) / uSz + .5; vec4 h_ = texture2D(tH, uv_);
       float in_ = step(0., uv_.x) * step(uv_.x, 1.) * step(0., uv_.y) * step(uv_.y, 1.);
       float far_ = 1. - smoothstep(uP * .3, uP * .5, distance(w_, cameraPosition.xz));
       float sc_ = uH * (.55 + aO.z * .9) * step(aO.w, h_.y) * in_ * far_;
       float c_ = cos(aO.z * 40.), s_ = sin(aO.z * 40.); vec3 q_ = position;
       q_.xz = mat2(c_, s_, -s_, c_) * q_.xz * step(.001, sc_);
       float g_ = sin(uTime * 1.7 + w_.x * .35 + w_.y * .22) * .5 + sin(uTime * 3.1 + w_.y * .9) * .2;
       q_.xz += vec2(.22, .12) * g_ * q_.y * q_.y * sc_; q_.y *= sc_;
       vec3 transformed = q_ + vec3(w_.x, h_.x - .03, w_.y); vG = vec2(position.y, fract(aO.w * 17. + aO.z));`);
      s.fragmentShader = 'uniform vec3 cA, cB; varying vec2 vG;\n' + s.fragmentShader
        .replace('#include <map_fragment>', 'diffuseColor.rgb = mix(cA, cB, vG.y) * (.35 + .75 * min(vG.x, 1.));')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(vNormal);');
    };
    m.customProgramCacheKey = () => 'grass';
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.layers.set(1); // layer 1: skipped by mirrors
    this.scene.add(mesh);
  }

  /* ----- plants ----- */
  trees(kind, list, { solid = true, cards } = {}) {
    if (!list.length) return;
    const V = 3, o = new THREE.Object3D(), c = new THREE.Color(), K = TREES[kind];
    for (let v = 0; v < V; v++) {
      const set = list.filter((_, i) => i % V === v); if (!set.length) continue;
      const { wood, leaf } = growTree(kind, v + 1, cards), W = new THREE.InstancedMesh(wood, barkMat(), set.length), L = new THREE.InstancedMesh(leaf, leafMat(kind), set.length);
      set.forEach((t, i) => {
        o.position.set(t.x, (t.y ?? this.height(t.x, t.z)) - 0.15, t.z); o.rotation.y = this.R() * 6.28; o.scale.setScalar(t.s); o.updateMatrix();
        W.setMatrixAt(i, o.matrix); L.setMatrixAt(i, o.matrix); L.setColorAt(i, c.set(t.c ?? K.color).offsetHSL((this.R() - 0.5) * 0.03, 0, (this.R() - 0.5) * 0.07));
        if (solid) this.round(K.trunk * t.s + 0.05, 9, t.x, o.position.y, t.z);
      });
      for (const m of [W, L]) { m.castShadow = m.receiveShadow = true; this.scene.add(m); }
    }
  }
  /* many copies of one scanned variant; list: { x, z, y, s, ry } */
  copies({ parts }, list, tint, wall = false) {
    const o = new THREE.Object3D();
    for (const [g, m] of parts) {
      const q = m.clone(), i = new THREE.InstancedMesh(g, q, list.length); if (tint) q.color.set(tint);
      if (wall) { // keep the scan's light and dark, take the hue from the site's own stone
        q.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb *= clamp(.35 + dot(texture2D(map, vMapUv).rgb, vec3(.3, .6, .1)) * 3.2, .3, 1.5);'); }; q.customProgramCacheKey = () => 'scan';
      } else if (q.alphaTest) q.color.multiplyScalar(1.7);
      list.forEach((t, k) => { o.position.set(t.x, t.y, t.z); o.rotation.y = t.ry; o.scale.setScalar(t.s); o.updateMatrix(); i.setMatrixAt(k, o.matrix); });
      i.castShadow = !q.transparent && !q.alphaTest; // leaves are thinner than a shadow texel and would only darken themselves
      i.receiveShadow = true; i.userData.wall = wall; this.scene.add(i);
    }
  }
  /* small undergrowth at life size, no colliders */
  plants(name, list, tint) {
    const V = this.models[name]; if (!V) return;
    V.forEach((v, k) => { const set = list.filter((_, i) => i % V.length === k).map((t) => ({ ...t, y: this.height(t.x, t.z) - 0.03, ry: this.R() * 6.28 })); if (set.length) this.copies(v, set, tint); });
  }
  rocks(mat, list, seed = 1, tint = '#fff') {
    const V = ROCKS.flatMap((n) => this.models[n] ?? []);
    if (V.length) return V.forEach((v, k) => { // each scaled so its longer half-width is s
      const set = list.filter((_, i) => i % V.length === k).map((t) => ({ x: t.x, z: t.z, y: (t.y ?? this.height(t.x, t.z)) - t.s * 0.12, s: (2 * t.s) / max(v.w, v.d), ry: this.R() * 6.28, r: t.s })); if (!set.length) return;
      this.copies(v, set, tint, true);
      for (const t of set) if (t.r > 0.6) this.solid(v.w * t.s * 0.94, v.h * t.s * 0.96, v.d * t.s * 0.94, t.x, t.y, t.z, t.ry);
    });
    const ico = new THREE.IcosahedronGeometry(1, 7); ico.deleteAttribute('uv'); ico.deleteAttribute('normal'); // merged vertices shade smoothly
    const g = mergeVertices(ico), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.62 + 0.7 * fbm(v.x * 1.3 + seed * 9 + v.z, v.y * 1.3 + v.z * 0.7 + 5, 4); p.setXYZ(i, v.x * k, v.y * k * 0.75, v.z * k); }
    g.computeVertexNormals();
    const m = new THREE.InstancedMesh(g, mat, list.length), o = new THREE.Object3D();
    list.forEach((t, i) => {
      o.position.set(t.x, (t.y ?? this.height(t.x, t.z)) + t.s * 0.1, t.z); o.rotation.set(this.R() * 0.6, this.R() * 6.28, this.R() * 0.6); o.scale.setScalar(t.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      if (t.s > 0.6) this.round(t.s * 0.75, t.s * 0.75, t.x, o.position.y - t.s * 0.1, t.z);
    });
    m.castShadow = m.receiveShadow = true; this.scene.add(m);
  }
  /* rejection-sampled scatter; ok(x, z) filters */
  scatter(n, r, ok, size = [0.8, 1.3], r0 = 0) {
    const out = [];
    for (let i = 0; i < n * 8 && out.length < n; i++) {
      const a = this.R() * PI * 2, d = sqrt(lerp(r0 * r0, r * r, this.R())), x = cos(a) * d, z = sin(a) * d;
      if (ok(x, z)) out.push({ x, z, s: lerp(...size, this.R()) });
    }
    return out;
  }

  /* ----- walking ----- */
  near(x, z) { return this.grid.get(Math.floor(x / 2) * 4096 + Math.floor(z / 2)) ?? []; }
  ground(x, z, y) {
    let g = this.height(x, z);
    for (const f of this.floors) { const h = f(x, z); if (h <= y + STEP && h > g) g = h; }
    for (const s of this.near(x, z)) {
      if (s.y1 > y + STEP || s.y1 <= g) continue;
      if (inside(s, x, z, 0.002)) g = s.y1; // the hair of overlap closes the crack between neighbouring solids
    }
    return g;
  }
  /* underside of the lowest solid above a player whose feet are at y */
  ceiling(x, z, y) {
    let c = Infinity; for (const s of this.near(x, z)) if (s.y0 >= y + TALL - 0.01 && s.y0 < c && inside(s, x, z, RADIUS - 0.08)) c = s.y0;
    return c;
  }
  /* One airborne step for m = { p, vy }; returns true on landing. */
  fall(m, dt) {
    const p = m.p; m.vy -= 14 * dt;
    const top = m.vy > 0 ? this.ceiling(p.x, p.z, p.y) - TALL : Infinity, g = this.ground(p.x, p.z, p.y);
    const y = p.y; p.y += m.vy * dt; if (p.y > top || (m.vy > 0 && !this.allowed(p.x, p.z, p.y))) { p.y = min(top, y); m.vy = 0; }
    this.try(p, 0, 0); // dropping off a ledge: ease the body clear of its side
    if (p.y > g || m.vy > 0) return false;
    p.y = g; m.vy = 0; return true;
  }
  /* Slides p by (dx, dz); returns true if anything got in the way. */
  move(p, dx, dz) {
    const n = Math.ceil(hypot(dx, dz) / 0.1) || 1; let hit = false;
    for (let i = 0; i < n; i++) if (!this.try(p, dx / n, dz / n)) { hit = true; this.try(p, dx / n, 0) || this.try(p, 0, dz / n); }
    return hit;
  }
  try(p, dx, dz) {
    let x = p.x + dx, z = p.z + dz;
    for (let k = 0; k < 5; k++) { // clear the deepest overlap first: neighbouring blocks of one wall must not pass the player along between them
      let deep = 1e-4, mx = 0, mz = 0;
      for (const s of this.near(x, z)) {
        if (s.y1 <= p.y + STEP || s.y0 >= p.y + TALL) continue;
        const ex = x - s.x, ez = z - s.z;
        if (s.r) { const d = hypot(ex, ez), m = s.r + RADIUS - d; if (m > deep && d > 1e-4) { deep = m; mx = (ex / d) * m; mz = (ez / d) * m; } continue; }
        const lx = ex * s.c - ez * s.s, lz = ex * s.s + ez * s.c, px = s.hw + RADIUS - abs(lx), pz = s.hd + RADIUS - abs(lz);
        if (min(px, pz) <= deep) continue;
        const ox = px < pz ? (lx < 0 ? -px : px) : 0, oz = px < pz ? 0 : lz < 0 ? -pz : pz;
        deep = min(px, pz); mx = ox * s.c + oz * s.s; mz = -ox * s.s + oz * s.c;
      }
      if (deep <= 1e-4) break; x += mx; z += mz;
    }
    const d = hypot(x - p.x, z - p.z); if (d < 1e-5 || d > hypot(dx, dz) + RADIUS + 0.1) return false; // never thrown further than one body width
    if (!this.allowed(x, z, p.y)) return false;
    const g = this.ground(x, z, p.y); if (g > p.y + STEP) return false;
    const h = this.height(x, z); if (h >= g - 0.01 && h > p.y && (h - this.height(p.x, p.z)) / d > 1.4) return false;
    if (this.near(x, z).some((s) => s.y1 > p.y + STEP && s.y0 < p.y + TALL && inside(s, x, z, RADIUS - 0.08))) return false; // wedged
    p.x = x; p.z = z; if (g > p.y) p.y = g; return true; // climb as we go, so fast runs keep up with stairs
  }
}
const inside = (s, x, z, m) => { const a = x - s.x, b = z - s.z; return s.r ? hypot(a, b) < s.r + m : abs(a * s.c - b * s.s) < s.hw + m && abs(a * s.s + b * s.c) < s.hd + m; };

function holeShape({ x, w, y0 = 0, h, type = 'round', top }) {
  const r = w / 2, a = y0 + 0.001, p = [[x - r, a], [x - (type === 'flat' ? (top ?? w) / 2 : r), y0 + h]];
  if (type === 'round') for (let i = 1; i < 10; i++) { const t = PI - (i / 10) * PI; p.push([x + cos(t) * r, y0 + h + sin(t) * r]); }
  if (type === 'point') for (let i = 1; i < 16; i++) { const u = i / 8 - 1, q = abs(u); p.push([x + u * r, y0 + h + r * 1.12 * (0.86 * sqrt(1 - q ** 2.4) + 0.14 * (1 - q) ** 1.0)]); }
  p.push([x + (type === 'flat' ? (top ?? w) / 2 : r), y0 + h], [x + r, a]);
  return p;
}
export const archTop = (w, type = 'point') => (type === 'point' ? w * 0.56 : w * 0.5);

/* ---------- Trees ---------- */
const TREES = {
  broad: { color: '#5d7a35', trunk: 0.3, cards: 150, tex: 'broad' },
  jungle: { color: '#4d7330', trunk: 0.32, cards: 170, tex: 'broad' },
  cypress: { color: "#55733f", trunk: 0.18, cards: 150, tex: 'needle' },
  pine: { color: '#41592f', trunk: 0.22, cards: 110, tex: 'needle' },
  umbrella: { color: '#466030', trunk: 0.35, cards: 190, tex: 'needle' },
  palm: { color: '#66803a', trunk: 0.2, cards: 16, tex: 'palm' },
  bush: { color: '#637a3b', trunk: 0.1, cards: 34, tex: 'broad' },
};
function growTree(kind, seed, cards) {
  const R = rng(seed * 101), wood = [], P = [], N = [], U = [], Cc = [], K = TREES[kind], n = cards ?? K.cards, big = sqrt(K.cards / n) ** 0.8; // fewer cards, larger cards
  const limb = (a, b, r0, r1) => {
    const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), 6, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); const m = a.clone().add(b).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); g.deleteAttribute('uv'); wood.push(g);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), q = new THREE.Quaternion(), e = new THREE.Euler();
  const quad = (pts, uvs, nr, sh) => { for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...pts[i]); U.push(...uvs[i]); N.push(...nr); Cc.push(sh, sh, sh); } };
  const card = (c, s, nr, sh) => {
    q.setFromEuler(e.set(R() * 6.28, R() * 6.28, R() * 6.28));
    const a = V(s, 0, 0).applyQuaternion(q), b = V(0, s, 0).applyQuaternion(q), p = (i, j) => [c.x + a.x * i + b.x * j, c.y + a.y * i + b.y * j, c.z + a.z * i + b.z * j];
    quad([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], [[0, 0], [1, 0], [1, 1], [0, 1]], [nr.x, nr.y, nr.z], sh);
  };
  const blob = (c, rx, ry, m, size) => {
    for (let i = 0; i < m; i++) {
      const d = V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), k = 0.55 + 0.45 * sqrt(R());
      const p = V(c.x + d.x * rx * k, c.y + d.y * ry * k, c.z + d.z * rx * k);
      card(p, size * big * (0.75 + R() * 0.5), d.clone().add(V(0, 0.45, 0)).normalize(), lerp(0.42, 1.1, k * k) * lerp(0.7, 1.1, d.y * 0.5 + 0.5));
    }
  };
  if (kind === 'broad' || kind === 'jungle') {
    const H = kind === 'jungle' ? 7.5 : 3, top = V((R() - 0.5) * 0.9, H, (R() - 0.5) * 0.9); limb(V(0, 0, 0), top, 0.32, 0.2);
    const m = 6; for (let i = 0; i < m; i++) { const a = (i / m) * 6.28 + R(), l = 1.4 + R() * 1.6, p = V(top.x + cos(a) * l, H + 0.9 + R() * 2.4, top.z + sin(a) * l); limb(top, p, 0.13, 0.05); blob(p, 1.7 + R() * 0.7, 1.35 + R() * 0.4, n / m, 0.78); }
  } else if (kind === 'cypress') {
    limb(V(0, 0, 0), V(0, 1, 0), 0.14, 0.1);
    for (let i = 0; i < n; i++) { const v = i / n, a = R() * 6.28, r = 0.78 * sqrt(sin(PI * min(1, v * 0.93 + 0.09))) * (1 - v * 0.35), d = V(cos(a), 0.25, sin(a)); card(V(d.x * r, 0.4 + v * 5.4, d.z * r), 0.42, d.normalize(), 0.6 + R() * 0.4); }
  } else if (kind === 'pine') {
    limb(V(0, 0, 0), V(0.2, 7, 0), 0.2, 0.05);
    const m = 8; for (let i = 0; i < m; i++) { const v = i / (m - 1), a = i * 2.4 + R(), r = lerp(1.9, 0.3, v); const p = V(cos(a) * r * 0.55, 2.3 + v * 5, sin(a) * r * 0.55); limb(V(0.1 * v, 2 + v * 4.8, 0), p, 0.06, 0.03); blob(p, r, 0.55, n / m, 0.6); }
  } else if (kind === 'umbrella') {
    const t = V(0.4, 9, 0.2); limb(V(0, 0, 0), t, 0.34, 0.22);
    for (let i = 0; i < 9; i++) { const a = i * 0.7, r = i ? 2.9 : 0, p = V(t.x + cos(a) * r, 11.2 + (i ? 0 : 0.7), t.z + sin(a) * r); limb(t, p, 0.13, 0.05); blob(p, 1.9, 0.8, n / 9, 0.72); }
  } else if (kind === 'palm') {
    let a = V(0, 0, 0); for (let i = 1; i <= 7; i++) { const b = V(0.035 * i * i, i * 1.15, 0.01 * i * i); limb(a, b, 0.2 - i * 0.012, 0.19 - i * 0.012); a = b; }
    for (let i = 0; i < n; i++) {
      const t = i * 2.4, up = 0.95 - (i / n) * 1.25, c = cos(t), s = sin(t); let p = a.clone(), an = up;
      for (let k = 0; k < 5; k++) { const l = 0.72, b = V(p.x + c * cos(an) * l, p.y + sin(an) * l, p.z + s * cos(an) * l), w = 0.62; const L = (o, z) => [o.x - s * w * z, o.y - 0.18 * abs(z), o.z + c * w * z];
        for (const z of [-1, 1]) quad([L(p, 0), L(p, z), L(b, z), L(b, 0)], [[0.5, k / 5], [0.5 + z / 2, k / 5], [0.5 + z / 2, (k + 1) / 5], [0.5, (k + 1) / 5]], [c * 0.3 - s * z * 0.35, 0.85, s * 0.3 + c * z * 0.35], 0.65 + k * 0.09);
        p = b; an -= 0.42; }
    }
  } else { limb(V(0, 0, 0), V(0, 0.4, 0), 0.05, 0.03); blob(V(0, 0.55, 0), 0.75, 0.6, n, 0.42); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
  return { wood: mergeGeometries(wood), leaf: g };
}
const barkMat = () => new THREE.MeshStandardMaterial({ color: '#5a4a3a', roughness: 0.95 });
const leafTex = new Map();
function leafMat(kind) {
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(TREES[kind].tex), alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 0.7 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
     #ifdef USE_INSTANCING
      transformed.xz += vec2(.045, .03) * sin(uTime * 1.6 + instanceMatrix[3].x + position.y * 1.3 + position.x * 2.) * min(position.y * .25, 1.5);
     #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_maps>', 'normal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uFogSun * pow(max(dot(normalize(vFogV), uSunDir), 0.), 4.) * .5;');
  };
  m.customProgramCacheKey = () => 'leaf';
  return m;
}
function leafTexture(name) {
  if (leafTex.has(name)) return leafTex.get(name);
  const W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W; const g = cv.getContext('2d', { willReadFrequently: true }), R = rng(5);
  const shade = (l) => `rgb(${l},${l},${l})`;
  if (name === 'broad') for (let i = 0; i < 95; i++) {
    const a = R() * 6.28, d = sqrt(R()) * 98; g.save(); g.translate(128 + cos(a) * d, 128 + sin(a) * d); g.rotate(R() * 6.28); g.fillStyle = shade(150 + R() * 105);
    g.beginPath(); g.moveTo(0, -17); g.quadraticCurveTo(11, -3, 0, 17); g.quadraticCurveTo(-11, -3, 0, -17); g.fill(); g.restore();
  } else if (name === 'needle') for (let i = 0; i < 520; i++) {
    const a = R() * 6.28, d = sqrt(R()) * 100, x = 128 + cos(a) * d, y = 128 + sin(a) * d, b = a + (R() - 0.5) * 1.8; g.strokeStyle = shade(140 + R() * 115); g.lineWidth = 3.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + cos(b) * 19, y + sin(b) * 19); g.stroke();
  } else { g.fillStyle = shade(190); g.fillRect(125, 0, 6, W); for (let i = 0; i < 46; i++) for (const s of [-1, 1]) { const y = 254 - i * 5.5, l = 118 * sqrt(sin(PI * clamp(i / 46 + 0.12))); g.strokeStyle = shade(160 + R() * 95); g.lineWidth = 3.6; g.beginPath(); g.moveTo(128, y); g.lineTo(128 + s * l, y - 20 - R() * 12); g.stroke(); } }
  const d = new Uint8Array(g.getImageData(0, 0, W, W).data); for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 200) d[i] = d[i + 1] = d[i + 2] = 185; // no dark halos in mips
  const flip = new Uint8Array(d.length); for (let y = 0; y < W; y++) flip.set(d.subarray(y * W * 4, (y + 1) * W * 4), (W - 1 - y) * W * 4);
  const t = new THREE.DataTexture(flip, W, W); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  leafTex.set(name, t); return t;
}

/* ---------- Sculpting: polygonise a signed distance function (naive surface nets) ---------- */
export function sculpt(sdf, [x0, y0, z0], [x1, y1, z1], cell) {
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
  const F = new Float32Array(nx * ny * nz), I = (i, j, k) => i + nx * (j + ny * k), id = new Int32Array(F.length).fill(-1), pos = [], idx = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[I(i, j, k)] = sdf(x0 + i * cell, y0 + j * cell, z0 + k * cell);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0;
    for (const [a, b] of EDGES) {
      const f = F[I(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))], g = F[I(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))];
      if (f < 0 === g < 0) continue; const t = f / (f - g); c++;
      x += lerp(a & 1, b & 1, t); y += lerp((a >> 1) & 1, (b >> 1) & 1, t); z += lerp(a >> 2, b >> 2, t);
    }
    if (c) { id[I(i, j, k)] = pos.length / 3; pos.push(x0 + (i + x / c) * cell, y0 + (j + y / c) * cell, z0 + (k + z / c) * cell); }
  }
  const quad = (a, b, c, d, f) => (f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c));
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = F[I(i, j, k)] < 0;
    if (s !== F[I(i + 1, j, k)] < 0) quad(id[I(i, j - 1, k - 1)], id[I(i, j, k - 1)], id[I(i, j, k)], id[I(i, j - 1, k)], s);
    if (s !== F[I(i, j + 1, k)] < 0) quad(id[I(i - 1, j, k - 1)], id[I(i - 1, j, k)], id[I(i, j, k)], id[I(i, j, k - 1)], s);
    if (s !== F[I(i, j, k + 1)] < 0) quad(id[I(i - 1, j - 1, k)], id[I(i, j - 1, k)], id[I(i, j, k)], id[I(i - 1, j, k)], s);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
/* distance helpers for sculpt() */
export const sd = {
  ball: (x, y, z, r) => hypot(x, y, z) - r,
  egg: (x, y, z, a, b, c) => { const k = hypot(x / a, y / b, z / c), q = hypot(x / (a * a), y / (b * b), z / (c * c)); return q ? (k * (k - 1)) / q : -min(a, b, c); },
  capsule: (x, y, z, a, b, r0, r1 = r0) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)); return hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - lerp(r0, r1, t); },
  box: (x, y, z, a, b, c, r = 0) => { const p = abs(x) - a + r, q = abs(y) - b + r, s = abs(z) - c + r; return hypot(max(p, 0), max(q, 0), max(s, 0)) + min(max(p, q, s), 0) - r; },
  join: (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k); return lerp(b, a, h) - k * h * (1 - h); },
};
export { noise, hash, fbm, clamp, lerp, smooth };

// The 21 relics, modelled in code. Keyed by site id, in the order of each site's relics array.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { pattern } from './shading.js';
import { fbm, noise, hash, lerp, clamp, smooth, sculpt, sd } from './world.js';

const { PI, sin, cos, abs, min, max, hypot, atan2, sqrt, floor, round: near } = Math, TAU = PI * 2;
export const SIZE = 0.36; // radius every relic is scaled to, metres
export const rim = { value: new THREE.Color(0) }; // edge light in the site's ink colour; black = off

/* ---------- Materials ----------
   pat/scale/bump: surface pattern, repeats per metre, depth in metres. tint: how far the pattern shifts the colour.
   dirt: what settles in crevices, and how much. patina: how far dirt stops metal being metal. wear: how much rubbed edges brighten. */
const KINDS = {
  stone: { rough: 0.9, pat: 'grain', scale: 3, bump: 0.0035, tint: 0.55, dirt: '#2a2118', dirty: 0.7, wear: 0.3 },
  sandstone: { rough: 0.94, pat: 'rock', scale: 2.4, bump: 0.007, tint: 0.5, dirt: '#4a2415', dirty: 0.65, wear: 0.28 },
  clay: { rough: 0.8, pat: 'grain', scale: 3.5, bump: 0.0018, tint: 0.4, dirt: '#33180d', dirty: 0.7, wear: 0.35 },
  marble: { rough: 0.27, pat: 'vein', scale: 1.7, bump: 0.0005, tint: 0.55, dirt: '#7a6448', dirty: 0.5, wear: 0.04 },
  bone: { rough: 0.42, pat: 'vein', scale: 2.6, bump: 0.001, tint: 0.5, dirt: '#4f3116', dirty: 0.75, wear: 0.12 },
  plaster: { rough: 0.95, pat: 'grain', scale: 4, bump: 0.0016, tint: 0.14, dirt: '#8d7b64', dirty: 0.55, wear: 0.06 },
  wood: { rough: 0.6, pat: 'wood', scale: 3, bump: 0.0022, tint: 1.0, dirt: '#2a170a', dirty: 0.55, wear: 0.4 },
  rope: { rough: 1, pat: 'fibre', scale: 5, bump: 0.003, tint: 0.7, dirt: '#4a3218', dirty: 0.5, wear: 0.3 },
  jade: { rough: 0.15, pat: 'vein', scale: 2.3, bump: 0.0003, tint: 0.8, dirt: '#08261a', dirty: 0.75, wear: 0.4, glow: 0.05 },
  soap: { rough: 0.36, pat: 'vein', scale: 2.2, bump: 0.0012, tint: 0.6, dirt: '#3a4034', dirty: 0.5, wear: 0.25 },
  gem: { rough: 0.03, pat: 'vein', scale: 3, bump: 0, tint: 0.3, dirt: '#000', dirty: 0.3, wear: 0, glow: 0.06, env: 1.15 },
  pearl: { rough: 0.2, pat: 'vein', scale: 2, bump: 0, tint: 0.08, dirt: '#6b5138', dirty: 0.4, wear: 0 },
  glaze: { rough: 0.1, pat: 'vein', scale: 3, bump: 0.0002, tint: 0.14, dirt: '#3a3226', dirty: 0.4, wear: 0.05 },
  rubber: { rough: 0.62, pat: 'fibre', scale: 2.2, bump: 0.002, tint: 0.5, dirt: '#080605', dirty: 0.8, wear: 0.7 },
  feather: { rough: 0.85, pat: 'fibre', scale: 3, bump: 0.001, tint: 0.5, dirt: '#1a0504', dirty: 0.7, wear: 0.2 },
  gold: { rough: 0.24, metal: 1, pat: 'hammer', scale: 5, bump: 0.0007, tint: 0.12, dirt: '#3a2208', dirty: 0.85, patina: 0.5, wear: 0.35 },
  bronze: { rough: 0.38, metal: 1, pat: 'hammer', scale: 3.2, bump: 0.0018, tint: 0.4, dirt: '#3d6656', dirty: 0.75, patina: 0.85, wear: 0.8 },
  copper: { rough: 0.34, metal: 1, pat: 'hammer', scale: 3.6, bump: 0.0012, tint: 0.4, dirt: '#4f9880', dirty: 0.85, patina: 0.9, wear: 0.5 },
  iron: { rough: 0.52, metal: 0.9, pat: 'rock', scale: 4, bump: 0.0028, tint: 0.7, dirt: '#58290f', dirty: 0.8, patina: 0.85, wear: 0.9 },
};
function material(kind) {
  const k = { metal: 0, patina: 0, glow: 0, env: 1, ...KINDS[kind] };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: k.rough, metalness: k.metal, side: THREE.DoubleSide, envMapIntensity: k.env });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uRim: rim, tP: { value: pattern(k.pat, 256) }, uP: { value: new THREE.Vector4(k.scale, k.bump, k.tint, k.glow) }, uW: { value: new THREE.Vector3(k.dirty, k.wear, k.patina) }, uDirt: { value: new THREE.Color(k.dirt) } });
    s.vertexShader = 'attribute vec3 aL, aN; attribute vec2 aK; varying vec3 vL, vM; varying vec2 vK;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = aL; vM = aN; vK = aK;');
    s.fragmentShader = `uniform vec3 uRim, uDirt, uW; uniform vec4 uP; uniform sampler2D tP; varying vec3 vL, vM; varying vec2 vK;
      vec4 skin(vec3 p, vec3 w) { return texture2D(tP, p.zy) * w.x + texture2D(tP, p.xz) * w.y + texture2D(tP, p.xy) * w.z; }\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 w_ = pow(abs(normalize(vM)), vec3(4.)); w_ /= w_.x + w_.y + w_.z; vec3 p_ = vL * uP.x; vec4 t_ = skin(p_, w_);
        float dirt_ = clamp(smoothstep(.85, .3, vK.x + (t_.b - .5) * .35) + smoothstep(.08, .45, -vK.y), 0., 1.) * uW.x, wear_ = smoothstep(.12, .42, vK.y + (t_.b - .5) * .3) * (1. - dirt_);
        diffuseColor.rgb *= 1. + (t_.a - .5) * uP.z; diffuseColor.rgb = mix(diffuseColor.rgb * (1. + wear_ * uW.y), uDirt, dirt_ * .85);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1. + (t_.a - .5) * .7) + dirt_ * .4 - wear_ * .12, .03, 1.);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - dirt_ * uW.z;')
      .replace('#include <normal_fragment_maps>', `
        vec3 dx_ = dFdx(-vViewPosition), dy_ = dFdy(-vViewPosition), a_ = cross(dy_, normal), b_ = cross(normal, dx_); float d_ = dot(dx_, a_);
        vec2 h_ = (vec2(skin(p_ + dFdx(p_), w_).b, skin(p_ + dFdy(p_), w_).b) - t_.b) * uP.y;
        normal = normalize(abs(d_) * normal - sign(d_) * (h_.x * a_ + h_.y * b_));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uP.w + uRim * pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= mix(.25, 1., vK.x); reflectedLight.indirectSpecular *= mix(.2, 1., vK.x);');
  };
  m.customProgramCacheKey = () => 'relic';
  return m;
}

/* ---------- Pieces ---------- */
/* Unindexed copy with crisp edges where faces meet sharply, and per-vertex curvature (+ edge, - crease). */
function dress(g, crease) {
  const p = (g.index ? g.toNonIndexed() : g).attributes.position.array, n = p.length / 3, F = new Float32Array(n), N = new Float32Array(p.length), K = new Float32Array(n), id = new Int32Array(n), key = new Map(), at = [];
  for (let i = 0; i < n; i++) { const k = near(p[i * 3] * 4e3) + 2e4 + (near(p[i * 3 + 1] * 4e3) + 2e4) * 65536 + (near(p[i * 3 + 2] * 4e3) + 2e4) * 4294967296; let q = key.get(k); if (q === undefined) { q = at.length; at.push([]); key.set(k, q); } id[i] = q; at[q].push(i); }
  const f = new Float32Array(p.length), S = new Float32Array(at.length * 3); // face normals (area-weighted), smooth normals
  for (let i = 0; i < n; i += 3) {
    const o = i * 3, ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2], bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = hypot(x, y, z) || 1;
    for (let k = 0; k < 3; k++) { f.set([x, y, z], o + k * 3); F[i + k] = l; const q = id[i + k] * 3; S[q] += x; S[q + 1] += y; S[q + 2] += z; }
  }
  const lim = cos(crease), sum = new Float32Array(at.length), num = new Float32Array(at.length);
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, z = 0; const a = i * 3;
    for (const j of at[id[i]]) { const b = j * 3; if (f[a] * f[b] + f[a + 1] * f[b + 1] + f[a + 2] * f[b + 2] >= lim * F[i] * F[j]) { x += f[b]; y += f[b + 1]; z += f[b + 2]; } }
    const l = hypot(x, y, z) || 1; N[a] = x / l; N[a + 1] = y / l; N[a + 2] = z / l;
    const q = id[i], s = q * 3, m = hypot(S[s], S[s + 1], S[s + 2]) || 1, j = i % 3 === 2 ? i - 2 : i + 1, dx = p[j * 3] - p[a], dy = p[j * 3 + 1] - p[a + 1], dz = p[j * 3 + 2] - p[a + 2], e = hypot(dx, dy, dz) || 1;
    sum[q] -= (S[s] * dx + S[s + 1] * dy + S[s + 2] * dz) / (m * e); num[q]++;
  }
  for (let i = 0; i < n; i++) K[i] = sum[id[i]] / num[id[i]];
  return { p, N, K, n };
}
/* Collects painted pieces, then merges them into one mesh per material. */
class Kit {
  parts = new Map();
  /* color: a hex string, or f(x, y, z) in the piece's own space returning one */
  add(kind, color, g, [x = 0, y = 0, z = 0] = [], [a = 0, b = 0, c = 0] = [], mottle = 0.18, crease = 0.75) {
    const d = dress(g, crease), o = new THREE.BufferGeometry(), k = new THREE.Color(typeof color === 'string' ? color : 0), v = new Float32Array(d.n * 3), aK = new Float32Array(d.n * 2);
    for (let i = 0; i < d.n; i++) {
      const X = d.p[i * 3], Y = d.p[i * 3 + 1], Z = d.p[i * 3 + 2]; if (typeof color !== 'string') { const q = color(X, Y, Z); q.isColor ? k.copy(q) : k.set(q); }
      const n = 1 + (fbm(X * 4 + Z * 3 + 9, Y * 4 - Z * 3, 2) - 0.5) * 2 * mottle; v[i * 3] = k.r * n; v[i * 3 + 1] = k.g * n; v[i * 3 + 2] = k.b * n; aK[i * 2] = 1; aK[i * 2 + 1] = d.K[i];
    }
    const B = (n, arr, s) => o.setAttribute(n, new THREE.BufferAttribute(arr, s));
    B('aL', d.p.slice(), 3); B('aN', d.N.slice(), 3); B('position', d.p.slice(), 3); B('normal', d.N, 3); B('color', v, 3); B('aK', aK, 2);
    if (a || b || c) o.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, b, c))); o.translate(x, y, z);
    this.parts.has(kind) ? this.parts.get(kind).push(o) : this.parts.set(kind, [o]); return this;
  }
  finish(tilt = [0, 0, 0]) {
    const o = new THREE.Group(), box = new THREE.Box3(), spin = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...tilt)), all = [];
    for (const [kind, list] of this.parts) { const g = mergeGeometries(list).applyMatrix4(spin); g.computeBoundingBox(); box.union(g.boundingBox); all.push(g); o.add(new THREE.Mesh(g, material(kind))); }
    const c = box.getCenter(new THREE.Vector3()), v = new THREE.Vector3(); let r = 0;
    for (const g of all) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) r = max(r, v.fromBufferAttribute(p, i).distanceTo(c)); }
    const k = SIZE / r; for (const g of all) { g.translate(-c.x, -c.y, -c.z).scale(k, k, k); const l = g.attributes.aL.array; for (let i = 0; i < l.length; i++) l[i] *= k; }
    shade(all); return o;
  }
}
/* Ambient occlusion: mark the surface in a voxel grid, then feel outwards from every vertex for something in the way. */
const DIRS = Array.from({ length: 22 }, (_, i) => { const y = 1 - ((i + 0.5) / 22) * 2, r = sqrt(1 - y * y), a = i * 2.399963; return [cos(a) * r, y, sin(a) * r]; }), REACH = [1.7, 2.8, 4.4, 6.6];
function shade(all) {
  const G = 52, h = (SIZE * 2.02) / (G - 1), grid = new Uint8Array(G ** 3), at = (x, y, z) => near(x / h + (G - 1) / 2) + G * (near(y / h + (G - 1) / 2) + G * near(z / h + (G - 1) / 2));
  for (const g of all) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 9) {
    const e = max(hypot(p[i] - p[i + 3], p[i + 1] - p[i + 4], p[i + 2] - p[i + 5]), hypot(p[i] - p[i + 6], p[i + 1] - p[i + 7], p[i + 2] - p[i + 8]), hypot(p[i + 3] - p[i + 6], p[i + 4] - p[i + 7], p[i + 5] - p[i + 8])), m = min(60, Math.ceil(e / h));
    for (let a = 0; a <= m; a++) for (let b = 0; b <= m - a; b++) { const u = a / m, v = b / m, w = 1 - u - v; grid[at(p[i] * w + p[i + 3] * u + p[i + 6] * v, p[i + 1] * w + p[i + 4] * u + p[i + 7] * v, p[i + 2] * w + p[i + 5] * u + p[i + 8] * v)] = 1; }
  } }
  for (const g of all) { const p = g.attributes.position.array, n = g.attributes.normal.array, k = g.attributes.aK.array;
    for (let i = 0; i < p.length; i += 3) {
      let hit = 0, tot = 0; const x = p[i] + n[i] * h * 1.1, y = p[i + 1] + n[i + 1] * h * 1.1, z = p[i + 2] + n[i + 2] * h * 1.1;
      for (const d of DIRS) { const c = d[0] * n[i] + d[1] * n[i + 1] + d[2] * n[i + 2]; if (c < 0.2) continue; tot += c;
        for (const q of REACH) { const X = x + d[0] * q * h, Y = y + d[1] * q * h, Z = z + d[2] * q * h; if (max(abs(X), abs(Y), abs(Z)) > SIZE) break; if (grid[at(X, Y, Z)]) { hit += c * (1.15 - q / 8); break; } } }
      k[(i / 3) * 2] = clamp(1 - (hit / (tot || 1)) * 1.1);
    } }
}

/* ---------- Shapes ---------- */
const V = (pts) => pts.map((p) => new THREE.Vector2(...p)), V3 = (p) => new THREE.Vector3(...p), mix = (() => { const a = new THREE.Color(), b = new THREE.Color(); return (p, q, t) => a.set(p).lerp(b.set(q), clamp(t)); })();
const box = (w, h, d, r = 0.02, s = 2) => new RoundedBoxGeometry(w, h, d, s, min(r, w / 2.01, h / 2.01, d / 2.01)), ball = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
const rod = (r0, r1, h, seg = 20, rows = 1) => new THREE.CylinderGeometry(r1, r0, h, seg, rows), ring = (r, t, a = 8, b = 40) => new THREE.TorusGeometry(r, t, a, b);
const turn = (pts, seg = 48) => new THREE.LatheGeometry(V(pts), seg), curve = (pts, n = 40) => new THREE.SplineCurve(V(pts)).getPoints(n).map((p) => [max(p.x, 0), p.y]);
const slab = (pts, d, bevel = 0, holes = [], seg = 2) => { const s = new THREE.Shape(V(pts)); for (const h of holes) s.holes.push(new THREE.Path(V(h))); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: !!bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: seg }).translate(0, 0, -d / 2); };
const circle = (r, n, x = 0, y = 0) => Array.from({ length: n }, (_, i) => [x + cos((i / n) * TAU) * r, y + sin((i / n) * TAU) * r]);
const warp = (g, f) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i))); return g; };
const lumpy = (g, k, f = 2.3) => warp(g, (x, y, z) => { const q = (o) => (fbm(x * f + o + z, y * f + z * 1.3 + o, 3) - 0.5) * 2 * k; return [x + q(1), y + q(5), z + q(11)]; });
/* grid of nu × nv cells through f(u, v) -> [x, y, z] */
const grid = (nu, nv, f) => { const P = [], I = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(...f(i / nu, j / nv)); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; };
/* tube along points with radius r(t, angle) */
const sweep = (pts, n, m, r, closed = false) => {
  const c = new THREE.CatmullRomCurve3(pts.map(V3), closed), F = c.computeFrenetFrames(n, closed), P = c.getSpacedPoints(n);
  return grid(n, m, (u, v) => { const i = near(u * n), a = v * TAU, q = r(u, a % TAU), k = P[i], N = F.normals[i], B = F.binormals[i], x = cos(a) * q, y = sin(a) * q; return [k.x + N.x * x + B.x * y, k.y + N.y * x + B.y * y, k.z + N.z * x + B.z * y]; }).applyMatrix4(new THREE.Matrix4());
};
/* laid rope: three strands twisted together */
const rope = (pts, r, n, m = 11, closed = false) => { let l = 0; const c = new THREE.CatmullRomCurve3(pts.map(V3), closed); l = c.getLength(); const twist = near(l / (r * 7)) * TAU; return sweep(pts, n, m, (t, a) => r * (0.72 + 0.32 * abs(cos((a - t * twist) * 1.5)) ** 0.8), closed); };
const bar = (pts, r, n = 16, m = 10) => sweep(pts, n, m, typeof r === 'function' ? r : () => r); // rounded ends come from caps()
/* one face of a disc, carved: h(x, y, radius, angle) is height above z0 */
const relief = (R, nr, na, z0, h) => grid(na, nr, (u, v) => { const a = u * TAU, r = R * v ** 0.85, x = cos(a) * r, y = sin(a) * r; return [x, y, z0 + h(x, y, r, a)]; });
const line = (x, y, a, b, c, d) => { const u = c - a, v = d - b, t = clamp(((x - a) * u + (y - b) * v) / (u * u + v * v)); return hypot(x - a - u * t, y - b - v * t); };
/* signed distance to a polygon, for sculpt() */
const poly = (P) => (x, y) => { let d = 1e9, s = 1; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { d = min(d, line(x, y, ...P[j], ...P[i])); const c1 = y >= P[i][1], c2 = y < P[j][1], c3 = (P[j][0] - P[i][0]) * (y - P[i][1]) > (P[j][1] - P[i][1]) * (x - P[i][0]); if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * d; };
const prism = (f, half, r) => (x, y, z) => { const a = f(x, y) + r, b = abs(z) - half + r; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - r; };
const leaf = (l, w, d = 0.014, tip = 0.62) => { const P = []; for (let i = 0; i <= 8; i++) { const t = i / 8; P.push([w * sin(PI * t ** tip) ** 0.8, l * t]); } for (let i = 7; i > 0; i--) { const t = i / 8; P.push([-w * sin(PI * t ** tip) ** 0.8, l * t]); } return slab(P, d, 0.004, [], 1); };
const plume = (l, w, bend = 0.2, nu = 4, nv = 9) => grid(nu, nv, (u, v) => { const s = u * 2 - 1, k = w * sin(PI * min(1, v * 0.86 + 0.1)) ** 0.7; return [s * k, l * v - abs(s) * k * 0.5, bend * v * v - abs(s) * w * 0.35 + 0.05 * w * sin(v * 40)]; });

const LINEN = '#d6b683', HEMP = '#bb9158', GOLD = '#d3a043', BRONZE = '#a8743a';

export const RELICS = {
  taj: [
    ['Mughal pendant', () => {
      const k = new Kit(), drop = (q) => { const P = []; for (let i = 0; i < 84; i++) { const t = (i / 84) * TAU, r = 0.5 * q + 0.026 * abs(sin(t * 7)); P.push([sin(t) * r * (1 - 0.18 * cos(t)), cos(t) * r + max(0, cos(t)) ** 5 * 0.24 * q]); } return P; };
      k.add('gold', GOLD, slab(drop(1), 0.08, 0.03, [], 3));
      for (const s of [0, PI]) {
        const put = (kind, c, g, x, y, z, crease) => k.add(kind, c, g.translate(x, y, z), [], [0, s, 0], 0.08, crease);
        put('gold', '#9c1c26', slab(drop(0.86), 0.012), 0, 0, 0.072); // red enamel ground
        put('gem', '#01512c', new THREE.SphereGeometry(0.22, 12, 7).scale(1, 1.25, 0.55), 0, -0.02, 0.07, 0.05);
        put('gold', GOLD, ring(0.235, 0.026, 8, 44).scale(1, 1.25, 1), 0, -0.02, 0.085); put('gold', GOLD, rope(circle(0.285, 24).map(([x, y]) => [x, y * 1.22, 0]), 0.017, 116, 6, true), 0, -0.02, 0.083);
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.26, x = cos(a) * 0.37, y = sin(a) * 0.415; put('gem', '#7d0016', new THREE.SphereGeometry(0.036, 7, 5).scale(1, 1, 0.8), x, y, 0.088, 0.05); put('gold', GOLD, ring(0.038, 0.01, 4, 10), x, y, 0.088); }
        drop(0.95).forEach(([x, y], i) => { if (i % 3 === 0) put('gold', GOLD, new THREE.IcosahedronGeometry(0.018, 0), x, y, 0.082, 3); });
      }
      k.add('gold', GOLD, ring(0.075, 0.022, 8, 24), [0, 0.86, 0]).add('gold', GOLD, ball(0.05, 12, 8), [0, 0.78, 0]);
      for (const x of [-0.24, 0, 0.24]) { const y = -0.58 + abs(x) * 0.36; k.add('gold', GOLD, ring(0.024, 0.008, 5, 12), [x, y + 0.03, 0]).add('pearl', '#f1e6d2', ball(0.072, 18, 12).scale(1, 1.25, 1), [x, y - 0.1, 0], [], 0.05).add('gold', GOLD, turn([[0, 0.03], [0.02, 0.025], [0.045, -0.02], [0.05, -0.03]], 12), [x, y - 0.02, 0]); }
      for (const s of [-1, 1]) for (let i = 1; i <= 8; i++) { const q = [s * (0.04 + i * 0.066), 0.9 + (i / 8) ** 1.6 * 0.42, 0]; i % 3 ? k.add('pearl', '#f1e6d2', ball(0.04, 10, 7), q, [], 0.05) : k.add('gem', '#01512c', ball(0.042, 8, 5), q, [], 0.05, 0.05); }
      return k.finish();
    }],
    ['Leaning marble minaret', () => {
      const k = new Kit(), w = '#ece3d6', inlay = '#3a3a42', y0 = 0.24;
      k.add('marble', '#d9ccb9', box(0.74, 0.1, 0.74, 0.015), [0, 0.05, 0]).add('marble', w, rod(0.32, 0.31, 0.14, 8), [0, 0.17, 0], [0, PI / 8]);
      const R = (y) => 0.17 - y * 0.029; k.add('marble', w, turn([[0.24, 0], [0.24, 0.05], [0.2, 0.07], [0.19, 0.1], ...[0.14, 0.4, 0.6].map((y) => [R(y), y])], 40), [0, y0, 0], [], 0.06);
      [[0.6, 1.12], [1.12, 1.6], [1.6, null]].forEach(([y, top], s) => {
        const r = R(y), o = r + 0.095; k.add('marble', w, turn([[r, y], [r + 0.02, y + 0.03], [r + 0.03, y + 0.06], [o, y + 0.085], [o, y + 0.12], [r * 0.9, y + 0.12]], 40), [0, y0, 0], [], 0.05);
        if (top) k.add('marble', w, turn([[r * 0.96, y + 0.12], [R(top), top]], 40), [0, y0, 0], [], 0.06);
        for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU, x = cos(a), z = sin(a); k.add('marble', w, box(0.05, 0.05, 0.014, 0.004, 1), [x * (r + 0.045), y0 + y + 0.055, z * (r + 0.045)], [0, -a, 0.6], 0.05); if (i % 2) k.add('marble', w, rod(0.007, 0.007, 0.07, 5), [x * (o - 0.012), y0 + y + 0.15, z * (o - 0.012)]); } // brackets, railing posts
        k.add('marble', w, ring(o - 0.012, 0.011, 5, 32), [0, y0 + y + 0.188, 0], [PI / 2]);
        for (const q of top ? [0.2, 0.32, 0.44] : []) k.add('marble', inlay, ring(R(y + q) + 0.0005, 0.0045, 4, 32), [0, y0 + y + q, 0], [PI / 2]);
        if (top) for (let i = 0; i < 4; i++) { const a = (i * PI) / 2 + 0.4, q = R(y + 0.2) * 0.965; k.add('marble', '#221d1a', slab([[-0.03, 0], [0.03, 0], [0.03, 0.09], [0.018, 0.12], [0, 0.14], [-0.018, 0.12], [-0.03, 0.09]], 0.012), [sin(a) * q, y0 + y + 0.13, cos(a) * q], [0, a]); }
      });
      const t = y0 + 1.72; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.add('marble', w, turn([[0.017, 0], [0.017, 0.02], [0.011, 0.035], [0.01, 0.17], [0.018, 0.2]], 8), [cos(a) * 0.115, t, sin(a) * 0.115], [], 0.04); }
      k.add('marble', '#8f8373', rod(0.06, 0.06, 0.2, 12), [0, t + 0.1, 0]).add('marble', w, turn([[0.13, 0.2], [0.19, 0.205], [0.195, 0.22], [0.13, 0.25], [0.125, 0.27]], 32), [0, t, 0], [], 0.05);
      k.add('marble', w, turn(curve([[0.118, 0.27], [0.136, 0.32], [0.135, 0.38], [0.1, 0.45], [0.05, 0.505], [0.018, 0.535]], 22), 32), [0, t, 0], [], 0.05);
      k.add('gold', GOLD, turn(curve([[0.024, 0.53], [0.012, 0.55], [0.028, 0.575], [0.01, 0.6], [0.02, 0.625], [0.006, 0.65], [0, 0.72]], 20), 12), [0, t, 0]);
      return k.finish([0, 0, -0.11]);
    }],
    ['Marble tile with stone flower', () => {
      const k = new Kit(); k.add('marble', '#eee6d9', lumpy(box(1.4, 1.4, 0.15, 0.022, 3), 0.004, 5), [], [], 0.05);
      for (const s of [0, PI]) {
        const Z = 0.075, put = (c, g, x, y, r = 0, kind = 'glaze') => k.add(kind, c, g.rotateZ(r).translate(x, y, Z), [], [0, s, 0], 0.22), shaded = (a, b, l) => (x, y) => mix(a, b, hypot(x, y - 0.14) / l);
        for (let i = 0; i < 4; i++) { const r = (i * PI) / 2, at = (d) => [sin(r) * -d, cos(r) * d]; put('#20376f', box(1.2, 0.022, 0.012, 0.003, 1), ...at(0.6), r); put('#b8862f', box(1.08, 0.012, 0.012, 0.003, 1), ...at(0.54), r); put('#a52a17', slab([[-0.045, 0], [0, 0.045], [0.045, 0], [0, -0.045]], 0.014), ...at(0.57), r); }
        for (const [x, y, r] of [[0.44, 0.44, -0.785], [-0.44, 0.44, 0.785], [0.44, -0.44, -2.356], [-0.44, -0.44, 2.356]]) for (const q of [-0.6, 0, 0.6]) put(q ? '#2c6b48' : '#20376f', leaf(q ? 0.1 : 0.13, 0.024), x, y, r + q); // corner sprigs
        const at = (c, g) => k.add('glaze', c, g.scale(1, 1, 0.35).translate(0, 0, Z), [], [0, s, 0], 0.2);
        at('#2c6b48', bar([[0, -0.46, 0], [0.02, -0.25, 0], [-0.01, 0, 0], [0, 0.12, 0]], 0.015, 14, 6)); for (const q of [-1, 1]) at('#2c6b48', bar([[0, -0.3, 0], [q * 0.14, -0.16, 0], [q * 0.27, 0.0, 0], [q * 0.31, 0.12, 0]], 0.011, 14, 6));
        for (const [x, y, r, l] of [[0, -0.4, 1.0, 0.24], [0, -0.4, -1.0, 0.24], [0.13, -0.17, -1.5, 0.17], [-0.13, -0.17, 1.5, 0.17], [0.25, -0.03, -0.1, 0.14], [-0.25, -0.03, 0.1, 0.14]]) { put('#3f8a5c', leaf(l, l * 0.24), x, y, r); put('#1e4d35', new THREE.BoxGeometry(0.006, l * 0.8, 0.02).translate(0, l * 0.45, 0), x, y, r); }
        for (let i = 0; i < 8; i++) put((x, y) => mix('#e9b44c', '#b9230f', y * 3.4), leaf(0.29, 0.092, 0.014, 1.5), 0, 0.14, (i / 8) * TAU); for (let i = 0; i < 8; i++) put('#7a1509', new THREE.BoxGeometry(0.005, 0.13, 0.021).translate(0, 0.15, 0), 0, 0.14, (i / 8) * TAU);
        for (let i = 0; i < 6; i++) put((x, y) => mix('#f3d27a', '#e2752c', y * 6), leaf(0.15, 0.055, 0.024, 1.4), 0, 0.14, (i / 6) * TAU + 0.3); put('#2a4d8f', ball(0.034, 12, 8).scale(1, 1, 0.6), 0, 0.14);
        for (const q of [-1, 1]) for (const a of [-0.5, 0, 0.5]) put('#c2402a', leaf(0.12, 0.034, 0.014, 1.2), q * 0.31, 0.11, a);
      }
      return k.finish();
    }],
  ],
  wall: [
    ["Surveyor's rope reel", () => {
      const k = new Kit(), w = '#7d4c27', d = '#5c371c';
      for (const s of [-1, 1]) {
        k.add('wood', w, warp(ring(0.54, 0.05, 8, 44), (x, y, z) => [x, y, z * 0.75]), [s * 0.37, 0, 0], [0, PI / 2]).add('wood', d, turn([[0, -0.07], [0.09, -0.07], [0.12, -0.03], [0.12, 0.03], [0.09, 0.07], [0, 0.07]], 20), [s * 0.37, 0, 0], [0, 0, PI / 2]);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.add('wood', w, warp(rod(0.034, 0.026, 0.46, 8, 4), (x, y, z) => [x * 0.8, y, z * (1 + 0.3 * cos(y * 9))]), [s * 0.37, cos(a) * 0.29, sin(a) * 0.29], [a]); }
        for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * TAU; k.add('iron', '#4d4c4a', ball(0.017, 7, 5), [s * 0.41, cos(a) * 0.54, sin(a) * 0.54]); }
      }
      k.add('wood', d, rod(0.045, 0.045, 1.02, 14), [0.03, 0, 0], [0, 0, PI / 2]).add('iron', '#4d4c4a', bar([[0.53, 0, 0], [0.58, 0.02, 0], [0.59, 0.12, 0], [0.59, 0.25, 0], [0.62, 0.28, 0], [0.68, 0.28, 0]], 0.022, 18, 8)).add('wood', w, turn([[0, 0], [0.04, 0.005], [0.05, 0.05], [0.042, 0.14], [0.05, 0.21], [0.03, 0.23], [0, 0.23]], 14), [0.64, 0.28, 0], [0, 0, -PI / 2]);
      const coil = [], turns = 5.6; for (let i = 0; i <= 90; i++) { const t = i / 90, a = t * turns * TAU; coil.push([lerp(-0.29, 0.28, t) + 0.006 * sin(i * 3), cos(a) * 0.33, sin(a) * 0.33]); }
      k.add('rope', LINEN, rope(coil, 0.056, 455, 10), [], [], 0.3).add('rope', LINEN, turn([[0.27, -0.32], [0.27, 0.32]], 20), [], [0, 0, PI / 2]);
      k.add('rope', LINEN, rope([[-0.2, 0.05, 0.4], [-0.2, -0.2, 0.42], [-0.17, -0.5, 0.42], [-0.06, -0.72, 0.5], [0.1, -0.76, 0.6]], 0.05, 70, 10), [], [], 0.3); for (let i = 0; i < 7; i++) k.add('rope', LINEN, bar([[0.09, -0.76, 0.59], [0.15, -0.77 + sin(i) * 0.02, 0.63 + cos(i * 2) * 0.02], [0.2, -0.78 + sin(i * 2.1) * 0.05, 0.66 + cos(i * 1.7) * 0.05]], (t) => 0.011 * (1 - t * 0.7), 4, 4)); // frayed end
      return k.finish([0, 0.35, 0]);
    }],
    ['Brick with mortar and rice bowl', () => {
      const k = new Kit(), chip = sculpt((x, y, z) => { let d = sd.box(x, y, z, 0.66, 0.18, 0.34, 0.03) + (fbm(x * 5 + z * 3, y * 6 + z * 4, 4) - 0.5) * 0.045; for (const [a, b, c, r] of [[0.68, 0.2, 0.33, 0.15], [-0.66, -0.1, 0.36, 0.11], [0.25, -0.2, 0.36, 0.09]]) d = max(d, -sd.ball(x - a, y - b, z - c, r)); return d; }, [-0.76, -0.28, -0.44], [0.76, 0.28, 0.44], 0.045);
      k.add('stone', '#6b6e6e', chip, [], [], 0.3); const m = sculpt((x, y, z) => sd.box(x, y, z, 0.62, 0.035 + 0.03 * fbm(x * 4, z * 4, 3), 0.31 + 0.05 * (fbm(x * 6, 3, 3) - 0.5), 0.03) + (fbm(x * 8 + 2, z * 8 + y * 5, 3) - 0.5) * 0.05, [-0.72, -0.12, -0.42], [0.72, 0.12, 0.42], 0.05);
      k.add('plaster', '#d9cfb8', m, [0, 0.215, 0], [], 0.15);
      const blue = '#27508f', white = '#e4e8e4', band = (x, y, z) => { const a = atan2(z, x), r = hypot(x, z); if (r < 0.2 && y < 0.09) return white; return abs(y - 0.305) < 0.012 || abs(y - 0.09) < 0.01 || (y > 0.12 && y < 0.28 && abs(y - 0.2 - 0.045 * sin(a * 8)) < 0.016) ? blue : white; };
      k.add('glaze', band, turn([[0, 0.02], [0.12, 0.02], [0.125, 0], [0.145, 0], [0.145, 0.05], ...curve([[0.17, 0.065], [0.25, 0.12], [0.305, 0.21], [0.335, 0.335]], 20), [0.33, 0.345], [0.318, 0.335], [0.29, 0.25], [0.2, 0.2], [0, 0.2]], 72), [0.12, 0.25, 0], [], 0.05);
      const lift = (r) => 0.35 + 0.15 * sqrt(max(0, 1 - (r / 0.31) ** 2)); k.add('plaster', '#efe8d6', turn([[0, lift(0)], ...[0.08, 0.16, 0.24, 0.3].map((r) => [r, lift(r)]), [0.305, 0.3]].reverse(), 24), [0.12, 0.225, 0], [], 0.05);
      for (let i = 0; i < 250; i++) { const a = i * 2.39996, r = 0.295 * sqrt((i + 0.5) / 250); k.add('pearl', hash(i, 1) > 0.5 ? '#fbf6e8' : '#efe6d0', new THREE.IcosahedronGeometry(1, 0).scale(0.032, 0.0125, 0.0125), [0.12 + cos(a) * r, 0.24 + lift(r), sin(a) * r], [hash(i, 2) * 0.7 - 0.35, hash(i, 3) * 6.28, hash(i, 4) * 0.9 - 0.45], 0.02, 1.4); }
      return k.finish([0.2, 0.3, 0]);
    }],
    ['Bronze moon disc', () => {
      const k = new Kit(), craters = [[-0.45, 0.12, 0.075], [-0.34, -0.33, 0.085], [-0.02, -0.5, 0.055], [-0.46, -0.13, 0.045], [-0.27, 0.43, 0.06], [-0.18, -0.45, 0.035], [-0.52, 0.0, 0.03], [-0.4, 0.29, 0.035], [0.14, -0.53, 0.03], [-0.36, -0.02, 0.03], [-0.13, 0.52, 0.03]];
      const face = (s) => grid(104, 20, (u, v) => {
        const a = u * TAU * s, x = lerp(0.15 + cos(a) * 0.42, cos(a) * 0.62, v), y = lerp(0.06 + sin(a) * 0.42, sin(a) * 0.62, v); let z = 0.075 * (1 - abs(2 * v - 1) ** 3.2);
        for (const [cx, cy, r] of craters) { const d = hypot(x - cx, y - cy) / r; if (d < 1.8) z += r * (d < 1 ? -0.42 * (1 - d * d) : 0) + r * 0.22 * Math.exp(-((d - 1.08) ** 2) * 22); }
        return [x, y, s * (z + (v > 0 && v < 1 ? (fbm(x * 9 + 4, y * 9, 3) - 0.5) * 0.018 : 0))];
      });
      k.add('bronze', BRONZE, face(1), [], [], 0.25, 1.2).add('bronze', BRONZE, face(-1), [], [], 0.25, 1.2); // both sides meet along the rims
      for (const [r, x, y, n] of [[0.612, 0, 0, 170], [0.428, 0.15, 0.06, 120]]) k.add('bronze', '#c08a48', rope(circle(r, 28).map(([a, b]) => [a + x, b + y, 0]), 0.022, n, 6, true));
      k.add('bronze', '#b57f40', ring(0.08, 0.024, 8, 28), [0, 0.72, 0], [0, 0.5]).add('bronze', BRONZE, box(0.1, 0.09, 0.07, 0.02), [0, 0.63, 0]);
      return k.finish();
    }],
  ],
  petra: [
    ['Clay water pipe', () => {
      const k = new Kit(), lime = (c) => (x, y, z) => { const r = hypot(x, z), n = fbm(x * 9 + 3, y * 7 + z * 5, 3); return r < 0.215 ? mix('#d8c6a6', c, n * 0.8) : mix(c, '#d9b491', smooth(0.56, 0.74, n)); };
      const ridges = (g, broken) => warp(g, (x, y, z) => { const a = atan2(z, x), r = hypot(x, z), q = 1 + 0.012 * sin(y * 75) + (fbm(a * 1.6 + 5 + (a > 2.9 || a < -2.9 ? 0 : 0), y * 3, 2) - 0.5) * 0.03 * smooth(3.14, 2.4, abs(a)), cut = broken && y < 0.12 ? (0.12 - y) * (1.6 * noise(sin(a) * 3.2 + 7, cos(a) * 3.2 + r * 5) + 0.5 * noise(sin(a) * 11, cos(a) * 11 + 3)) : 0; return [x * q, y + cut, z * q]; });
      const pipe = (l) => turn([[0.2, 0], [0.215, -0.004], [0.255, -0.004], [0.27, 0], ...[0.03, 0.06, 0.09, 0.12].map((y) => [0.27, y]), ...Array.from({ length: 14 }, (_, i) => [0.27, lerp(0.14, l - 0.24, i / 13)]), [0.29, l - 0.2], [0.345, l - 0.15], [0.37, l - 0.11], [0.372, l - 0.04], [0.36, l], [0.34, l + 0.008], [0.3, l], [0.29, l - 0.1], [0.24, l - 0.17], [0.2, l - 0.22], ...[0.75, 0.5, 0.25].map((t) => [0.2, l * t * 0.7]), [0.2, 0.09], [0.2, 0.05], [0.2, 0]], 56);
      k.add('clay', lime('#b9653d'), ridges(pipe(0.86)), [0, -0.05, 0], [], 0.3).add('clay', lime('#a95a35'), ridges(pipe(0.74), true), [0, -0.7, 0], [], 0.3);
      k.add('plaster', '#cbb796', lumpy(ring(0.285, 0.024, 7, 40), 0.018, 8), [0, 0.045, 0], [PI / 2]); // lime mortar in the joint
      return k.finish([0.35, 0, 1.12]);
    }],
    ["Mason's chisel and mallet", () => {
      const k = new Kit(), t = 0.62, at = (s, d) => [-sin(s * t) * d, cos(t) * d, s * 0.1];
      k.add('wood', '#a87442', warp(turn(curve([[0.0, -0.7], [0.05, -0.69], [0.062, -0.6], [0.05, -0.4], [0.045, 0], [0.05, 0.4], [0.05, 0.66]], 26), 18), (x, y, z) => [x * 1.1, y, z * 0.92]), at(1, -0.12), [0, 0, t], 0.2);
      k.add('wood', '#77491f', warp(turn([[0, -0.27], [0.12, -0.272], [0.21, -0.262], [0.24, -0.24], [0.252, -0.18], [0.262, -0.09], [0.265, 0], [0.262, 0.09], [0.252, 0.18], [0.24, 0.24], [0.21, 0.262], [0.12, 0.272], [0, 0.27]], 40), (x, y, z) => { const n = abs(y) > 0.2 ? (fbm(x * 9, z * 9 + y, 3) - 0.5) * 0.05 : (fbm(x * 5 + y * 3, z * 5, 3) - 0.5) * 0.02; return [x * (1 + n), y - n * Math.sign(y) * 0.5, z * (1 + n)]; }), at(1, 0.62), [0, 0, t], 0.3);
      for (const q of [-0.15, 0.15]) { k.add('iron', '#5b5a58', turn([[0.257, -0.028], [0.276, -0.026], [0.278, 0.026], [0.258, 0.028]], 40), at(1, 0.62 + q), [0, 0, t]); }
      k.add('wood', '#b98a55', rod(0.05, 0.05, 0.02, 14), at(1, 0.898), [0, 0, t]).add('iron', '#5b5a58', box(0.075, 0.03, 0.02, 0.004, 1), at(1, 0.9), [0, 0, t]); // wedge through the eye
      const steel = '#7d8286', forged = lumpy(turn([[0.062, -0.42], [0.066, -0.2], [0.07, 0.1], [0.075, 0.5], [0.078, 0.56], [0.115, 0.585], [0.135, 0.61], [0.125, 0.64], [0.08, 0.652], [0, 0.655]], 8), 0.006, 6);
      k.add('iron', steel, forged, at(-1, 0.1), [0, 0, -t], 0.25, 0.5).add('iron', '#9a9fa3', grid(24, 12, (u, v) => { const a = u * TAU, x = cos(a), z = sin(a), s = v; return [Math.sign(x) * abs(x) ** 0.7 * lerp(0.062, 0.19, smooth(0, 1, s)), -0.42 * s, Math.sign(z) * abs(z) ** 0.7 * lerp(0.062, 0.006, s)]; }), at(-1, -0.31), [0, 0, -t], 0.2);
      return k.finish();
    }],
    ['Urn with bullet scars', () => {
      const k = new Kit(), prof = curve([[0.12, 0.17], [0.12, 0.23], [0.24, 0.34], [0.37, 0.48], [0.44, 0.65], [0.44, 0.8], [0.36, 0.96], [0.23, 1.06], [0.19, 1.12]], 44), rad = (y) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) return lerp(prof[i - 1][0], prof[i][0], (y - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1] || 1)); return 0.19; };
      const scars = [[0.1, 0.9, 0.06], [0.62, 0.58, 0.075], [0.98, 0.72, 0.045], [2.5, 0.52, 0.065], [3.1, 0.87, 0.07], [4.3, 0.64, 0.055], [5.2, 0.8, 0.075], [5.55, 0.55, 0.04]].map(([a, y, r]) => { const q = rad(y); return [sin(a) * q, y, cos(a) * q, r]; });
      const pit = (x, y, z) => { let d = 0, c = 0; for (const [a, b, e, r] of scars) { const q = hypot(x - a, y - b, z - e) * (0.8 + 0.5 * noise(x * 14 + 3, y * 14 + z * 9)) / r; if (q < 1) { d += r * 0.55 * (1 - q * q); c = max(c, 1 - q); } } return [d, c]; };
      k.add('sandstone', (x, y, z) => { const [, c] = pit(x, y, z); return c ? mix('#e9c3a0', '#7a4028', (c - 0.45) * 2.6) : '#bd7c5b'; }, warp(turn(prof, 92), (x, y, z) => { const a = atan2(x, z), r = hypot(x, z) || 1, f = 1 + 0.035 * abs(cos(a * 12)) * smooth(0.64, 0.5, y) * smooth(0.2, 0.3, y), [d] = pit(x, y, z), q = f * (1 - d / r); return [x * q, y, z * q]; }), [], [], 0.2, 1.1);
      k.add('sandstone', '#b47555', turn([[0, 0], [0.27, 0], [0.275, 0.05], [0.25, 0.07], [0.2, 0.09], [0.15, 0.12], [0.145, 0.15], [0.16, 0.165], [0.15, 0.19], [0.12, 0.2]], 40)).add('sandstone', '#b47555', turn([[0.19, 1.1], [0.2, 1.13], [0.27, 1.15], [0.285, 1.17], [0.28, 1.2], [0.24, 1.215], ...curve([[0.23, 1.22], [0.19, 1.29], [0.1, 1.34], [0.06, 1.37]], 10), [0.09, 1.4], [0.105, 1.44], [0.08, 1.49], [0.03, 1.53], [0, 1.54]], 40));
      k.add('sandstone', '#a96a4a', rope(circle(0.447, 28).map(([x, y]) => [x, 0.74, y]), 0.022, 170, 6, true));
      for (const s of [-1, 1]) k.add('sandstone', '#b47555', bar([[s * 0.36, 0.62, 0], [s * 0.5, 0.68, 0], [s * 0.57, 0.82, 0], [s * 0.52, 0.97, 0], [s * 0.42, 1.02, 0], [s * 0.36, 0.96, 0], [s * 0.4, 0.92, 0]], (t) => 0.036 - t * 0.012, 26, 9));
      return k.finish([0.12, 0, 0.08]);
    }],
  ],
  colosseum: [
    ['Numbered entry token', () => {
      const k = new Kit(), S = [[-0.4, -0.24, -0.13, 0.2], [-0.4, 0.2, -0.13, -0.24], [0.1, -0.24, 0.1, 0.2], [0.3, -0.24, 0.3, 0.2], [-0.45, 0.22, -0.32, 0.22], [-0.2, 0.22, -0.08, 0.22], [-0.45, -0.26, -0.32, -0.26], [-0.2, -0.26, -0.08, -0.26], [0.03, 0.22, 0.37, 0.22], [0.03, -0.26, 0.37, -0.26]];
      const cut = (x, y, r) => { const hole = hypot(x, y - 0.44); return -0.014 * smooth(0.02, 0.004, abs(r - 0.535)) - 0.012 * smooth(0.016, 0.004, abs(r - 0.495)) - 0.075 * smooth(0.075, 0.05, hole) - 0.05 * smooth(0.56, 0.62, r) ** 2 - 0.012 * smooth(0.012, 0, line(x, y, 0.16, -0.6, 0.02 + 0.05 * sin(y * 20), -0.36)); };
      const tone = (x, y) => { return hypot(x, y - 0.44) < 0.06 ? '#1d120a' : mix('#dcc79c', '#b98f57', smooth(0.3, 0.64, hypot(x, y)) * 0.55); };
      for (const s of [0, PI]) {
        k.add('bone', tone, relief(0.62, 34, 96, 0.075, cut), [], [0, s, 0], 0.15, 1);
        S.forEach(([a, b, c, d], i) => { const l = hypot(c - a, d - b), w = i < 4 ? (i === 1 ? 0.017 : 0.03) : 0.01; k.add('clay', (x, y) => mix('#46130b', '#8a5230', fbm(x * 22 + i, y * 22, 2) - 0.25), slab([[0, -w], [l * 0.5, -w * 0.82], [l, -w], [l, w], [l * 0.5, w * 0.82], [0, w]], 0.012, 0.004).rotateZ(atan2(d - b, c - a)).translate(a, b, 0.072), [], [0, s, 0], 0.2); }); // numerals filled with red wax
      }
      k.add('bone', '#b98f57', turn([[0.62, -0.025], [0.632, 0], [0.62, 0.025]], 96), [], [PI / 2]);
      return k.finish();
    }],
    ['Gladiator helmet', () => {
      const k = new Kit(), b = '#b17c3a', d = '#7a5226';
      k.add('bronze', b, turn([...curve([[0, 0.49], [0.17, 0.47], [0.34, 0.37], [0.45, 0.2], [0.48, 0.03]], 18), [0.485, 0], [0.465, -0.02], [0.455, -0.06]].reverse(), 56), [], [], 0.2);
      k.add('bronze', b, grid(72, 9, (u, v) => { const a = u * TAU, f = max(0, cos(a)), r = lerp(0.455, 0.8 - 0.05 * abs(sin(a)), v), y = -0.06 - 0.1 * v + 0.06 * v * v * f + 0.045 * smooth(0.55, 0.1, abs(a > PI ? a - TAU : a)) * sin(v * PI) - (v > 0.94 ? 0.02 : 0); return [sin(a) * r, y, cos(a) * r]; }), [], [], 0.2);
      k.add('bronze', '#c8954c', rope(circle(0.795, 30).map(([x, z]) => { const a = atan2(x, z); return [x * (1 - 0.062 * abs(sin(a))), -0.165 + 0.06 * max(0, cos(a)), z * (1 - 0.062 * abs(sin(a)))]; }), 0.018, 190, 6, true)).add('bronze', '#c8954c', ring(0.487, 0.017, 7, 48), [0, 0.0, 0], [PI / 2]);
      const arc = (r, t) => { const a = lerp(-0.42, 2.45, t); return [0, sin(a) * r, cos(a) * r]; }, ridge = (r0, r1, w) => grid(22, 8, (u, v) => { const a = v * TAU, p = arc(lerp(r0, r1, (cos(a) + 1) / 2), u); return [sin(a) * w, p[1], p[2]]; });
      k.add('bronze', b, ridge(0.46, 0.57, 0.045)); for (let i = 0; i < 38; i++) for (const s of [-1, 1]) { const t = (i + (s > 0 ? 0.5 : 0)) / 38, a = lerp(-0.4, 2.42, t); k.add('feather', hash(i, s + 2) > 0.5 ? '#a3201a' : '#7c1512', plume(0.27 + 0.03 * sin(i * 5), 0.045, 0.03, 2, 6), [s * 0.012, sin(a) * 0.55, cos(a) * 0.55], [PI / 2 - a, 0, -s * 0.13], 0.2); }
      const plate = (a0, a1, r0, r1, y0, y1, pinch = 0) => grid(26, 9, (u, v) => { const a = lerp(a0, a1, u), r = lerp(r0, r1, v ** 1.4); return [sin(a) * r, lerp(y0, y1 + pinch * abs(u * 2 - 1) ** 2, v), cos(a) * r + 0.02]; });
      k.add('bronze', b, plate(-1.35, 1.35, 0.462, 0.33, -0.08, -0.82, 0.16), [], [], 0.2).add('bronze', b, plate(PI - 1.75, PI + 1.75, 0.455, 0.44, -0.08, -0.5), [], [], 0.2).add('bronze', b, plate(PI - 1.5, PI + 1.5, 0.44, 0.56, -0.5, -0.6), [], [], 0.2); // visor, neck guard and its flare
      for (const s of [-1, 1]) {
        const eye = (kind, c, g, x = 0, y = 0, z = 0) => k.add(kind, c, g.translate(x, y, z), [s * 0.175, -0.34, 0.415], [0.16, s * 0.4, 0]);
        eye('iron', '#0c0906', rod(0.13, 0.13, 0.012, 28).rotateX(PI / 2)); eye('bronze', '#d1a059', ring(0.135, 0.02, 8, 32), 0, 0, 0.012);
        for (let q = -3; q <= 3; q++) { const l = 2 * sqrt(0.0172 - (q * 0.034) ** 2); eye('bronze', '#c8954c', rod(0.0065, 0.0065, l, 5), q * 0.034, 0, 0.016); eye('bronze', '#c8954c', rod(0.0065, 0.0065, l, 5).rotateZ(PI / 2), 0, q * 0.034, 0.022); }
        for (let i = 0; i < 6; i++) k.add('bronze', '#d1a059', ball(0.016, 8, 5), [s * lerp(0.405, 0.22, i / 5), lerp(-0.16, -0.74, i / 5), lerp(0.24, 0.29, i / 5)]);
        for (let i = 0; i < 3; i++) k.add('iron', '#0c0906', rod(0.016, 0.016, 0.02, 10), [s * 0.1, -0.56 - i * 0.065, 0.412 - i * 0.022], [PI / 2 + 0.2]); // breathing holes
      }
      k.add('bronze', '#c8954c', bar([[0, -0.09, 0.49], [0, -0.3, 0.478], [0, -0.55, 0.43], [0, -0.82, 0.352]], (t, a) => 0.02 + 0.01 * abs(cos(a)), 14, 8));
      return k.finish();
    }],
    ["Ship's rope and awning ring", () => {
      const k = new Kit(), P = []; for (let i = 0; i <= 150; i++) { const t = i / 150, a = t * TAU * 6.2, l = min(2.999, t * 3), n = floor(l), f = l - n, inn = n % 2 ? f : 1 - f; P.push([cos(a) * lerp(0.34, 0.5, inn), n * 0.115 + smooth(0.86, 1, f) * (n < 2 ? 0.115 : 0), sin(a) * lerp(0.34, 0.5, inn)]); }
      const e = P.at(-1); P.push([e[0] * 0.9, 0.34, e[2] + 0.12], [0.1, 0.42, 0.24], [-0.04, 0.58, 0.18], [-0.09, 0.62, 0.02], [-0.02, 0.5, -0.1], [0.2, 0.34, -0.3], [0.5, 0.2, -0.46], [0.74, 0.03, -0.38], [0.86, -0.02, -0.16]);
      k.add('rope', HEMP, rope(P, 0.064, 560, 11), [], [], 0.32); const end = P.at(-1); for (let i = 0; i < 3; i++) k.add('rope', '#d8c39a', ring(0.062, 0.01, 5, 14), [0.85, -0.02, -0.19 + i * -0.02], [0.1, 0.4]); // whipping
      for (let i = 0; i < 9; i++) k.add('rope', HEMP, bar([end, [end[0] + sin(i * 2) * 0.03 + 0.01, end[1] + cos(i * 3) * 0.02, end[2] + 0.06], [end[0] + sin(i * 2) * 0.075 + 0.02, end[1] + cos(i * 3) * 0.045, end[2] + 0.12]], (t) => 0.014 * (1 - t * 0.7), 4, 4));
      k.add('iron', '#5d5f60', lumpy(ring(0.27, 0.05, 11, 44), 0.008, 7), [-0.07, 0.83, 0.03], [0, 0.5]);
      return k.finish([0.35, 0, 0]);
    }],
  ],
  machu: [
    ['Inca foot plough', () => {
      const k = new Kit(), w = '#94683a', knot = (r) => (t, a) => r * (1 - t * 0.12) * (1 + 0.1 * Math.exp(-(((t - 0.35) * 26) ** 2)) * (1 + cos(a)) + 0.13 * Math.exp(-(((t - 0.72) * 30) ** 2)) * (1 + cos(a - 2)) + 0.04 * sin(a * 3 + t * 9));
      k.add('wood', w, bar([[0.36, 1.27, 0], [0.3, 1.16, 0.01], [0.19, 0.98, 0], [0.07, 0.6, -0.015], [0.0, 0.15, 0], [0.01, -0.5, 0]], knot(0.056), 56, 14), [], [], 0.25).add('wood', w, ball(0.055, 14, 10), [0.36, 1.27, 0], [], 0.25);
      k.add('wood', '#845a30', bar([[0.06, 0.62, 0], [0.18, 0.72, 0.01], [0.32, 0.72, 0], [0.4, 0.6, 0]], knot(0.042), 24, 12), [], [], 0.25).add('wood', '#845a30', ball(0.038, 12, 8), [0.4, 0.6, 0]);
      k.add('wood', '#7a4d25', bar([[-0.2, -0.3, 0], [0.1, -0.3, 0.01], [0.46, -0.27, 0]], (t, a) => 0.048 * (1 + 0.05 * sin(a * 2 + t * 6)), 18, 12), [], [], 0.25); for (const x of [-0.2, 0.46]) k.add('wood', '#b48752', ball(0.047, 12, 8).scale(0.4, 1, 1), [x, x < 0 ? -0.3 : -0.27, 0]);
      const wrap = (y0, y1, n, r) => { const P = []; for (let i = 0; i <= n * 10; i++) { const a = (i / 10) * TAU; P.push([cos(a) * r, lerp(y0, y1, i / (n * 10)), sin(a) * r]); } return P; };
      k.add('rope', '#b9925c', rope(wrap(-0.24, -0.1, 4, 0.077), 0.02, 130, 7)).add('rope', '#b9925c', rope(wrap(-0.52, -0.36, 5, 0.077), 0.02, 160, 7)).add('rope', '#b9925c', rope([[-0.08, -0.2, 0.05], [0.02, -0.28, 0.1], [0.1, -0.38, 0.05], [0.08, -0.4, -0.06], [0, -0.3, -0.1], [-0.08, -0.2, -0.05]], 0.02, 40, 7, true)).add('rope', '#b9925c', rope(wrap(0.55, 0.65, 3, 0.082).map(([x, y, z]) => [x + 0.07, y, z]), 0.017, 100, 7));
      k.add('bronze', '#a4763f', grid(28, 14, (u, v) => { const a = u * TAU, W = lerp(0.075, 0.15, smooth(0, 0.45, v)) * (v > 0.5 ? sqrt(max(0, 1 - ((v - 0.5) / 0.5) ** 2.6)) : 1), T = lerp(0.07, 0.008, smooth(0, 0.75, v)), x = cos(a), z = sin(a); return [x * W, 0.02 - v * 0.66, z * T * (1 + 0.1 * noise(x * 4 + 8, v * 12))]; }), [0.01, -0.44, 0], [], 0.25);
      return k.finish([0, 0, 0.12]);
    }],
    ['Miniature Intihuatana', () => {
      const k = new Kit(), cut = (x, y, z, w, h, d, tx, tz) => { const t = y / h; return max(abs(x - tx * t) - w * (1 - 0.1 * t), abs(z - tz * t) - d * (1 - 0.1 * t), y - h, -y) * 0.85; };
      const s = sculpt((x, y, z) => {
        let d = cut(x, y, z, 0.8, 0.24, 0.56, 0.02, 0); d = max(d, x * 0.55 + z * 0.8 - 0.74, -x * 0.7 + z * 0.55 - 0.72); d = min(d, cut(x + 0.06, y, z + 0.03, 0.58, 0.42, 0.4, 0, 0)); d = max(d, x * 0.9 + z * 0.35 - 0.7);
        d = min(d, cut(x + 0.42, y, z - 0.02, 0.2, 0.64, 0.28, 0.02, 0), cut(x - 0.3, y, z + 0.1, 0.17, 0.53, 0.22, 0, 0)); const c = cos(0.2), q = sin(0.2), X = (x - 0.05) * c - z * q, Z = (x - 0.05) * q + z * c; d = sd.join(d, cut(X, y, Z, 0.175, 1.32, 0.155, 0.07, 0), 0.05);
        return d - 0.012 + (fbm(x * 3 + 5, z * 3 + y * 2.6, 4) - 0.5) * 0.07 + (fbm(x * 12 + y * 4, z * 12 - y * 7, 3) - 0.5) * 0.02;
      }, [-0.95, -0.12, -0.72], [0.98, 1.45, 0.72], 0.036);
      k.add('stone', (x, y, z) => mix('#7f7b70', '#6d7a45', smooth(0.58, 0.72, fbm(x * 5 + 2, z * 5 + y * 3, 3)) * smooth(0.75, 0.1, y)), s, [], [], 0.25, 1.1); // moss low down
      return k.finish();
    }],
    ['Interlocking granite blocks', () => {
      const k = new Kit(), A = [[-0.8, -0.55], [0.125, -0.55], [0.125, -0.17], [-0.14, -0.17], [-0.14, 0.18], [0.255, 0.18], [0.255, 0.58], [-0.8, 0.56]], B = [[0.145, -0.55], [0.82, -0.52], [0.8, 0.58], [0.275, 0.58], [0.275, 0.16], [-0.12, 0.16], [-0.12, -0.15], [0.145, -0.15]];
      const block = (P, s, bosses) => { const f = prism(poly(P), 0.33, 0.06); return sculpt((x, y, z) => { let d = f(x, y, z); for (const [a, b] of bosses) for (const q of [-1, 1]) d = sd.join(d, sd.egg(x - a, y - b, z - q * 0.33, 0.055, 0.045, 0.06), 0.03); return d + (fbm(x * 2.5 + s, y * 2.5 + z * 2, 4) - 0.5) * 0.05 + (fbm(x * 13 + s, y * 13 + z * 9, 2) - 0.5) * 0.014; }, [-0.92, -0.68, -0.48], [0.94, 0.7, 0.48], 0.042); };
      k.add('stone', '#6d6c67', block(A, 3, [[-0.6, -0.4], [-0.3, -0.4]]), [-0.012, 0, 0], [], 0.22, 1.1).add('stone', '#a19a89', block(B, 17, [[0.42, -0.38], [0.64, -0.38]]), [0.012, 0, 0], [], 0.22, 1.1);
      return k.finish([0.2, 0.3, 0]);
    }],
  ],
  chichen: [
    ['Rubber ball in a stone ring', () => {
      const k = new Kit(), snake = (a, r, q) => { const c = 0.585 + 0.062 * sin(a * 5 + q), d = abs(r - c), over = q ? cos(a * 5) > 0 : cos(a * 5) <= 0; return smooth(0.055, 0.03, d) * (over ? 1 : 0.45) * (0.85 + 0.15 * smooth(0.02, 0, d)); };
      k.add('sandstone', '#a69a80', grid(116, 42, (u, v) => { // squarish section, two feathered serpents intertwined on each face
        const a = u * TAU, t = -v * TAU, c = cos(t), s = sin(t), x = Math.sign(c) * abs(c) ** 0.42 * 0.2, z = Math.sign(s) * abs(s) ** 0.42 * 0.17, r = 0.585 + x, f = smooth(0.13, 0.165, abs(z)); let h = f * 0.055 * max(snake(a, r, 0), snake(a, r, PI)) + f * 0.018 * smooth(0.012, 0.004, abs(abs(x) - 0.165));
        h += (fbm(cos(a) * 5 + 9, sin(a) * 5 + t, 3) - 0.5) * 0.02; const q = r + (abs(z) < 0.15 ? h * Math.sign(x) : 0); return [cos(a) * q, sin(a) * q, z + Math.sign(z) * (abs(z) >= 0.15 ? h : 0)]; }), [], [], 0.25, 1.1);
      k.add('sandstone', '#a69a80', lumpy(box(0.46, 0.34, 0.3, 0.03, 3), 0.02, 4), [0, -0.88, 0], [], 0.25);
      const N = [[1, 0, 0.1], [0.2, 1, 0.3], [0.5, 0.4, -1], [-0.7, 0.6, 0.6], [0.1, -0.7, 0.9]].map((v) => V3(v).normalize()); // wound from strips of latex
      k.add('rubber', '#2b221d', warp(ball(0.27, 52, 34), (x, y, z) => { let h = 0; N.forEach((n, i) => { const d = abs(x * n.x + y * n.y + z * n.z) / 0.27; h = max(h, smooth(0.2, 0.15, d) * (0.6 + 0.1 * i)); }); const q = 1 + 0.05 * h + (fbm(x * 9 + 4, y * 9 + z * 7, 3) - 0.5) * 0.05; return [x * q, y * q, z * q]; }), [0, -0.115, 0], [], 0.4, 1.2);
      return k.finish();
    }],
    ['Jade feathered serpent', () => {
      const k = new Kit(), scale = (x, z) => { const u = x * 9, v = z * 8, r = floor(v), f = v - r, c = u + (r % 2) * 0.5, g = c - floor(c) - 0.5; return smooth(0.62, 0.2, hypot(g, f * 0.8)); };
      const head = sculpt((x, y, z) => {
        const q = abs(x); let d = sd.join(sd.egg(x, y - 0.3, z + 0.1, 0.48, 0.43, 0.72), sd.box(x, y - 0.32, z - 0.72, 0.32, 0.16, 0.52, 0.13), 0.25); // skull and upper jaw
        d = min(d, sd.join(sd.box(x, y + 0.24, z - 0.58, 0.28, 0.085, 0.55, 0.08), sd.egg(x, y + 0.05, z + 0.1, 0.39, 0.39, 0.5), 0.2)); // lower jaw
        d = sd.join(d, sd.capsule(q, y, z, [0.2, 0.66, 0.42], [0.42, 0.62, -0.05], 0.085, 0.11), 0.07); d = sd.join(d, sd.capsule(x, y, z, [0, 0.46, 1.08], [0, 0.72, 1.18], 0.13, 0.05), 0.08); d = sd.join(d, sd.capsule(x, y, z, [0, 0.72, 1.18], [0, 0.72, 1.02], 0.05, 0.035), 0.03); // brow, curled snout
        d = max(d, -sd.egg(q - 0.42, y - 0.5, z - 0.24, 0.1, 0.085, 0.11)); d = max(d, -sd.ball(q - 0.13, y - 0.47, z - 1.24, 0.045)); d = max(d, -sd.capsule(q, y, z, [0.33, 0.27, 1.0], [0.36, 0.25, 0.25], 0.018)); // eye socket, nostril, lip line
        return d - 0.022 * scale(x, z) * smooth(0.3, 0.45, y) * smooth(0.55, 0.3, z) - 0.02 * smooth(0.025, 0, abs(y - 0.34)) * smooth(0.2, 0.3, z);
      }, [-0.7, -0.5, -0.95], [0.7, 0.95, 1.42], 0.05);
      k.add('jade', (x, y, z) => mix('#2c8a5c', '#7fc79a', smooth(0.5, 0.75, fbm(x * 3 + 4, y * 3 + z * 2, 3))), head, [], [], 0.12, 1.2);
      for (const [n, l, r0, z, c, w] of [[13, 0.92, 0.28, -0.52, '#1c6b49', 0.12], [12, 0.62, 0.3, -0.4, '#46b184', 0.1]]) for (let i = 0; i < n; i++) { const a = -0.5 + (i / (n - 1)) * (PI + 1); k.add('jade', (x, y) => mix(c, '#c9e6c0', smooth(l * 0.72, l, y)), plume(l * (0.9 + 0.1 * sin(i * 3)), w, -0.12, 6, 12), [cos(a) * r0, 0.18 + sin(a) * r0, z], [0, 0, a - PI / 2], 0.1, 1.1); }
      for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) k.add('bone', '#efe5cb', new THREE.ConeGeometry(i ? 0.028 : 0.045, i ? 0.1 : 0.24, 8, 2), [s * (0.25 + i * 0.004), i ? 0.12 : 0.05, 1.08 - i * 0.12], [PI], 0.08); for (let i = 0; i < 5; i++) k.add('bone', '#efe5cb', new THREE.ConeGeometry(0.026, 0.09, 7), [s * 0.22, -0.12, 0.98 - i * 0.12], [], 0.08); k.add('pearl', '#e8dcb8', ball(0.082, 16, 12), [s * 0.4, 0.5, 0.24]).add('gem', '#0b0806', ball(0.045, 12, 8), [s * 0.447, 0.505, 0.27]); }
      k.add('jade', '#b1452c', sweep([[0, -0.1, 0.5], [0, -0.09, 0.95], [0, -0.16, 1.25], [0, -0.3, 1.4]], 14, 8, (t, a) => (0.035 + 0.045 * (1 - t)) * (0.35 + 0.65 * abs(cos(a))))); for (const s of [-1, 1]) k.add('jade', '#b1452c', bar([[0, -0.29, 1.39], [s * 0.05, -0.38, 1.44], [s * 0.12, -0.42, 1.42]], (t) => 0.026 * (1 - t * 0.7), 6, 6));
      return k.finish([0, 0.5, 0]);
    }],
    ['Carved calendar stone', () => {
      const k = new Kit(), glyph = (i, u, v) => { const r = hypot(u, v), t = i % 5; if (t === 0) return smooth(0.34, 0.26, abs(r - 0.42) + 0.18) + smooth(0.2, 0.12, r); if (t === 1) return abs(v) < 0.62 && abs(((v + 1) * 2.2) % 1 - 0.5) < 0.24 ? 1 : 0; if (t === 2) return smooth(0.3, 0.2, abs(abs(u) - 0.35)) * smooth(0.7, 0.6, abs(v)); if (t === 3) return smooth(0.26, 0.16, hypot(abs(u) - 0.36, abs(v) - 0.34)); return smooth(0.16, 0.08, abs(r - 0.5 - 0.1 * sin(atan2(v, u) * 3))); };
      const h = (x, y, r, a) => {
        const groove = (q, w = 0.012) => smooth(w, w * 0.35, abs(r - q)); let z = -0.03 * (groove(0.665) + groove(0.485) + groove(0.265)) + (fbm(x * 7 + 3, y * 7, 4) - 0.5) * 0.022 - 0.05 * smooth(0.69, 0.72, r);
        if (r > 0.49 && r < 0.66) { const f = (a / TAU) * 20, i = floor(f), u = (f - i) * 2 - 1, v = (r - 0.575) / 0.08; z += 0.03 * smooth(0.98, 0.8, max(abs(u), abs(v))) - 0.022 + 0.022 * glyph(i * 7 + 3, u * 1.25, v * 1.1) * smooth(0.9, 0.7, max(abs(u), abs(v))); }
        if (r > 0.27 && r < 0.48) { const f = ((a / TAU) * 8 + 0.5) % 1, u = abs(f - 0.5), q = (r - 0.27) / 0.21; z += 0.045 * smooth(0.02, -0.03, u - 0.3 * (1 - q)) - 0.028 * smooth(0.02, -0.02, u - 0.14 * (1 - q)) + 0.02 * smooth(0.05, 0.03, hypot((u - 0.42) * r * 1.2, r - 0.43)); }
        if (r < 0.255) { z += 0.075 * sqrt(max(0, 1 - (r / 0.255) ** 2)) - 0.045 * smooth(1, 0.6, hypot((abs(x) - 0.088) / 0.05, (y - 0.045) / 0.032)) + 0.035 * smooth(0.032, 0.012, line(x, y, 0, 0.07, 0, -0.035) - 0.006) - 0.045 * smooth(1, 0.55, hypot(x / 0.085, (y + 0.105) / 0.034)) + 0.04 * smooth(1, 0.5, hypot(x / 0.032, (y + 0.15) / 0.055)) + 0.02 * smooth(0.02, 0.008, abs(y - 0.1 + abs(x) * 0.15)) * (abs(x) < 0.16 ? 1 : 0); }
        return z;
      };
      for (const s of [0, PI]) k.add('sandstone', (x, y) => mix('#a19270', '#8f4a32', smooth(0.6, 0.72, fbm(x * 4 + 8, y * 4, 3)) * 0.6), relief(0.72, 44, 82, 0.09, h), [], [0, s, 0], 0.2, 1.1); // traces of red paint
      k.add('sandstone', '#968867', turn([[0.72, -0.04], [0.735, 0], [0.72, 0.04]], 82), [], [PI / 2]);
      return k.finish();
    }],
  ],
  christ: [
    ["Sculptor's study of a hand", () => {
      const k = new Kit(), F = [[-0.31, 0.57, [0.26, 0.19, 0.15], -0.13, 0.092], [-0.105, 0.64, [0.31, 0.23, 0.16], -0.03, 0.097], [0.1, 0.62, [0.29, 0.21, 0.16], 0.05, 0.093], [0.295, 0.52, [0.22, 0.16, 0.13], 0.16, 0.08]].map(([x, y, L, lean, r], f) => { const P = [[x, y, 0]]; let a = lean, b = 0.06 + f * 0.03; for (const l of L) { const p = P.at(-1); P.push([p[0] + sin(a) * l, p[1] + cos(a) * cos(b) * l, p[2] + sin(b) * l]); b += 0.16 + f * 0.05; } return [P, r]; });
      const hand = sculpt((x, y, z) => { // palm forward, fingers up
        let d = sd.join(sd.capsule(x, y, z, [0.02, -0.85, -0.02], [0.0, -0.25, 0], 0.235, 0.22), sd.box(x, y - 0.22, z, 0.38, 0.43, 0.14, 0.13), 0.22); d = sd.join(d, sd.egg(x + 0.22, y - 0.02, z - 0.1, 0.17, 0.27, 0.13), 0.1); d = sd.join(d, sd.egg(x - 0.24, y - 0.04, z - 0.08, 0.13, 0.3, 0.11), 0.1); d = sd.join(d, sd.capsule(x, y, z, [-0.27, 0.5, 0.07], [0.27, 0.46, 0.07], 0.085), 0.08);
        for (const [P, r] of F) { let f = 9; for (let i = 0; i < 3; i++) f = sd.join(f, sd.capsule(x, y, z, P[i], P[i + 1], r * (1 - i * 0.09), r * (0.95 - i * 0.12)), 0.03); for (let i = 1; i < 3; i++) f += 0.012 * smooth(0.02, 0, abs(y - P[i][1])) * smooth(0, 0.08, z - P[i][2]); const t = P[3]; f = max(f, -(sd.egg(x - t[0], y - t[1] + 0.02, z - t[2] + r * 0.86, r * 0.6, 0.075, 0.02))); d = sd.join(d, f, 0.035); }
        let t = sd.join(sd.capsule(x, y, z, [-0.27, 0.0, 0.08], [-0.55, 0.3, 0.17], 0.13, 0.1), sd.capsule(x, y, z, [-0.55, 0.3, 0.17], [-0.7, 0.56, 0.2], 0.1, 0.078), 0.04); d = sd.join(d, t, 0.08);
        for (const [a, b, c, e] of [[-0.2, 0.4, 0.3, 0.33], [-0.3, 0.3, 0.22, 0.14], [-0.14, 0.36, -0.1, -0.12]]) d += 0.014 * smooth(0.022, 0, line(x, y, a, b, c, e)) * smooth(0.05, 0.12, z); return d + (fbm(x * 9 + 2, y * 9 + z * 6, 3) - 0.5) * 0.014;
      }, [-0.98, -0.95, -0.42], [0.72, 1.55, 0.56], 0.041);
      k.add('plaster', '#d9d1c1', hand, [], [], 0.06, 1.2).add('plaster', '#cfc5b2', lumpy(turn([[0.44, -0.92], [0.43, -0.84], [0.36, -0.76], [0.27, -0.72], [0.18, -0.71]], 36), 0.035, 3.5)).add('wood', '#5b3a20', box(1.02, 0.1, 0.86, 0.018, 2), [0, -0.96, 0]);
      for (const [x, z, a] of [[0.34, 0.3, 0.4], [-0.38, 0.22, 2], [0.4, -0.28, 1]]) k.add('plaster', '#d9d1c1', lumpy(ball(0.05, 9, 6).scale(1, 0.45, 0.8), 0.02, 9), [x, -0.905, z], [0, a]);
      k.add('iron', '#55504a', bar([[0.1, -0.88, -0.16], [0.16, -0.72, -0.27], [0.12, -0.5, -0.23], [0.06, -0.42, -0.17]], 0.013, 14, 6)); // armature wire
      return k.finish();
    }],
    ['Soapstone tile with a note', () => {
      const k = new Kit(), f = prism(poly([[-0.75, -0.45], [0.75, -0.45], [0, 0.85]]), 0.075, 0.022);
      const s = sculpt((x, y, z) => { let d = f(x, y, z); for (const [a, b, c, r] of [[0.74, -0.44, 0.09, 0.09], [-0.42, 0.13, 0.1, 0.06], [-0.2, -0.47, -0.09, 0.07], [0.03, 0.85, 0.07, 0.07]]) d = max(d, -(sd.ball(x - a, y - b, z - c, r) + (noise(x * 20, y * 20 + z * 9) - 0.5) * 0.04)); return d + (z < 0 ? (fbm(x * 14, y * 14, 3) - 0.5) * 0.016 : 0); }, [-0.84, -0.54, -0.15], [0.84, 0.94, 0.15], 0.034);
      k.add('soap', (x, y, z) => (z < -0.055 ? '#a3a797' : '#74866f'), s, [], [], 0.18, 1);
      for (let i = 0; i < 9; i++) k.add('plaster', '#c4bba6', lumpy(ball(0.05, 8, 5).scale(1.5, 1, 0.22), 0.02, 8), [-0.5 + hash(i, 1) * 1.0, -0.36 + hash(i, 2) * 0.12, -0.076]); // glue left along the bottom of the back
      [[0.24, 0.2, 5], [0.06, 0.32, 8], [-0.13, 0.43, 11]].forEach(([y, w, n], j) => { // three lines of looping handwriting
        let x = w; for (let c = 0; x > -w && c < n * 3; c++) { const word = hash(c, j, 5) > 0.76; if (word) { x -= 0.045; continue; } const t = floor(hash(c, j) * 5), H = t === 1 ? 0.085 : t === 3 ? 0.075 : 0.04, D = t === 2 ? -0.045 : 0, l = 0.05, pts = [[x, y, 0], [x - l * 0.55, y + H, 0], [x - l * 0.2, y + H * 0.95, 0], [x - l * 0.35, y + D, 0], [x - l * 0.8, y + 0.004, 0], [x - l, y + 0.008, 0]]; k.add('clay', '#1b2b57', bar(pts, (u) => 0.0042 + 0.002 * sin(u * 9), 11, 4).scale(1, 1, 0.6), [0, 0, -0.0795], [], 0); x -= l; }
      });
      return k.finish();
    }],
    ['Copper lightning rod', () => {
      const k = new Kit(), green = (x, y, z) => mix('#bf6e3f', '#5fa38b', smooth(0.5, 0.68, fbm(x * 9 + 3, y * 2.2 + z * 9, 3)));
      k.add('copper', green, turn([[0.05, -0.72], [0.048, 0.5], [0.044, 0.62], [0.062, 0.63], [0.062, 0.66], [0.04, 0.67]], 18), [], [], 0.2).add('copper', green, turn(curve([[0.03, 0.62], [0.09, 0.65], [0.125, 0.73], [0.1, 0.81], [0.05, 0.85], [0.036, 0.88], [0.06, 0.92], [0.066, 0.96], [0.04, 1.0], [0.028, 1.04], [0.02, 1.2], [0.0, 1.42]], 44), 26), [], [], 0.2);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU, x = cos(a), z = sin(a); k.add('copper', green, bar([[x * 0.09, 0.73, z * 0.09], [x * 0.24, 0.7, z * 0.24], [x * 0.38, 0.76, z * 0.38], [x * 0.42, 0.9, z * 0.42], [x * 0.42, 1.12, z * 0.42]], (t) => 0.026 * (t > 0.7 ? max(0.02, (1 - t) / 0.3) : 1), 26, 9), [], [], 0.2).add('copper', '#c9764a', ring(0.03, 0.009, 6, 16), [x * 0.42, 0.93, z * 0.42], [PI / 2]); }
      k.add('copper', '#6aa893', turn([[0, -0.86], [0.3, -0.86], [0.305, -0.82], [0.28, -0.8], [0.14, -0.78], [0.1, -0.74], [0.085, -0.62], [0.05, -0.6]], 40), [], [], 0.25); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.785; k.add('iron', '#6b655c', rod(0.034, 0.034, 0.03, 6), [cos(a) * 0.22, -0.785, sin(a) * 0.22], [0, i]); }
      for (const y of [-0.38, 0.28]) k.add('glaze', '#6d2f1a', turn(curve([[0.05, -0.09], [0.1, -0.08], [0.115, -0.05], [0.075, -0.025], [0.115, 0.01], [0.105, 0.04], [0.07, 0.06], [0.05, 0.09]], 24), 26), [0, y, 0], [], 0.08); // ceramic insulators
      const P = []; for (let i = 0; i <= 34; i++) { const a = i * 0.55; P.push([cos(a) * 0.075, 0.18 - i * 0.0135, sin(a) * 0.075]); } P.push([0.13, -0.42, 0.1], [0.17, -0.6, 0.16], [0.22, -0.74, 0.24], [0.34, -0.8, 0.3]); k.add('copper', '#9c5330', rope(P, 0.017, 230, 6)); // down conductor
      return k.finish([0, 0, 0.1]);
    }],
  ],
};

export const relicName = (id, i) => RELICS[id][i][0];
export const makeRelic = (id, i) => RELICS[id][i][1]();

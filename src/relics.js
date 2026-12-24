// The 21 relics, modelled in code. Keyed by site id, in the order of each site's relics array.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, sculpt, sd } from './world.js';

const { PI, sin, cos, abs, min, max, hypot } = Math, TAU = PI * 2;
export const SIZE = 0.36; // radius every relic is scaled to, metres
export const rim = { value: new THREE.Color(0) }; // edge light in the site's ink colour; black = off

/* what things are made of; colour is painted per vertex */
const KINDS = { stone: [0.92, 0], clay: [0.8, 0], marble: [0.32, 0], plaster: [0.97, 0], wood: [0.72, 0], rope: [1, 0], jade: [0.22, 0], gem: [0.06, 0.1], glaze: [0.18, 0], rubber: [0.6, 0], metal: [0.36, 1], iron: [0.55, 0.85] };
function material(kind) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: KINDS[kind][0], metalness: KINDS[kind][1] });
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = rim;
    s.fragmentShader = 'uniform vec3 uRim;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRim * pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.);');
  };
  m.customProgramCacheKey = () => 'relic';
  return m;
}

/* Collects painted pieces, then merges them into one mesh per material. */
class Kit {
  parts = new Map();
  add(kind, color, g, [x = 0, y = 0, z = 0] = [], [a = 0, b = 0, c = 0] = [], mottle = 0.25) {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    if (a || b || c) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, b, c))); g.translate(x, y, z);
    const p = g.attributes.position, k = new THREE.Color(color), v = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const n = 1 + (fbm(p.getX(i) * 5 + p.getZ(i) * 3 + 9, p.getY(i) * 5 - p.getZ(i) * 4, 3) - 0.5) * 2 * mottle; v.set([k.r * n, k.g * n, k.b * n], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(v, 3));
    this.parts.has(kind) ? this.parts.get(kind).push(g) : this.parts.set(kind, [g]); return this;
  }
  finish(tilt = [0, 0, 0]) {
    const o = new THREE.Group(), box = new THREE.Box3(), spin = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...tilt)), all = [];
    for (const [kind, list] of this.parts) { const g = mergeGeometries(list).applyMatrix4(spin); g.computeBoundingBox(); box.union(g.boundingBox); all.push(g); o.add(new THREE.Mesh(g, material(kind))); }
    const c = box.getCenter(new THREE.Vector3()), v = new THREE.Vector3(); let r = 0;
    for (const g of all) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) r = max(r, v.fromBufferAttribute(p, i).distanceTo(c)); }
    for (const g of all) g.translate(-c.x, -c.y, -c.z).scale(SIZE / r, SIZE / r, SIZE / r);
    return o;
  }
}

/* shapes */
const facet = (g) => { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); return g; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), ball = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h), bead = (r) => new THREE.IcosahedronGeometry(r, 1);
const rod = (r0, r1, h, seg = 10) => new THREE.CylinderGeometry(r1, r0, h, seg), ring = (r, t, a = 6, b = 20) => new THREE.TorusGeometry(r, t, a, b);
const turn = (pts, seg = 20) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg);
const V = (pts) => pts.map((p) => new THREE.Vector2(...p));
const slab = (pts, d, bevel = 0, holes = []) => { const s = new THREE.Shape(V(pts)); for (const h of holes) s.holes.push(new THREE.Path(V(h))); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: !!bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }).translate(0, 0, -d / 2); };
const round = (r, n, x = 0, y = 0) => Array.from({ length: n }, (_, i) => [x + cos((i / n) * TAU) * r, y + sin((i / n) * TAU) * r]);
const tube = (pts, r, n = 24, seg = 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, seg);
const petal = (l, w, d) => slab([[0, 0], [w * 0.7, l * 0.35], [w, l * 0.65], [w * 0.5, l * 0.92], [0, l], [-w * 0.5, l * 0.92], [-w, l * 0.65], [-w * 0.7, l * 0.35]], d);
const jagged = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = (o) => (fbm(x * 2.3 + o, y * 2.3 + z * 1.9 + o, 3) - 0.5) * k; p.setXYZ(i, x + q(1), y + q(5), z + q(11)); } return facet(g); };
const LINEN = '#c9a878', HEMP = '#a9824f';

export const RELICS = {
  taj: [
    ['Mughal pendant', () => {
      const k = new Kit(), gold = '#c99a45', drop = []; for (let i = 0; i < 28; i++) { const t = (i / 28) * TAU, r = 0.5 + 0.035 * cos(t * 14); drop.push([sin(t) * r * (1 - 0.18 * cos(t)), -cos(t) * r * -1 + max(0, cos(t)) ** 5 * 0.24]); }
      k.add('metal', gold, slab(drop, 0.09, 0.025));
      for (const s of [-1, 1]) {
        k.add('gem', '#0f7a48', facet(new THREE.SphereGeometry(0.24, 8, 6).scale(1, 1.25, 0.42)), [0, -0.02, s * 0.06], [], 0.1).add('metal', gold, ring(0.27, 0.025, 5, 20).scale(1, 1.25, 1), [0, -0.02, s * 0.07]);
        for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.31; k.add('gem', '#b3122b', new THREE.OctahedronGeometry(0.05), [cos(a) * 0.395, sin(a) * 0.42, s * 0.07]); }
      }
      k.add('metal', gold, ring(0.08, 0.025, 5, 12), [0, 0.86, 0]);
      for (const x of [-0.24, 0, 0.24]) k.add('metal', gold, rod(0.012, 0.012, 0.16, 4), [x, -0.56 + abs(x) * 0.35, 0]).add('marble', '#f3ead9', ball(0.075, 8, 6).scale(1, 1.3, 1), [x, -0.69 + abs(x) * 0.35, 0], [], 0.05);
      for (const s of [-1, 1]) for (let i = 1; i <= 7; i++) k.add(i % 2 ? 'marble' : 'gem', i % 2 ? '#f3ead9' : '#0f7a48', new THREE.OctahedronGeometry(0.05), [s * (0.05 + i * 0.075), 0.9 + (i / 7) ** 1.6 * 0.4, 0]);
      return k.finish();
    }],
    ['Leaning marble minaret', () => {
      const k = new Kit(), w = '#efe7db', y0 = 0.14;
      k.add('marble', '#d8cbb9', box(0.62, 0.14, 0.62), [0, 0.07, 0]);
      const g = turn([[0.23, 0], [0.23, 0.07], [0.17, 0.1], [0.155, 0.6], [0.24, 0.67], [0.24, 0.72], [0.145, 0.72], [0.135, 1.15], [0.22, 1.22], [0.22, 1.27], [0.125, 1.27], [0.115, 1.62], [0.2, 1.69], [0.2, 1.74], [0, 1.74]], 14); k.add('marble', w, g, [0, y0, 0], [], 0.1);
      for (const [r, y] of [[0.235, 0.72], [0.215, 1.27], [0.195, 1.74]]) k.add('marble', '#b0563c', ring(r, 0.013, 4, 16), [0, y0 + y + 0.05, 0], [PI / 2]);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.add('marble', w, rod(0.018, 0.018, 0.24, 5), [cos(a) * 0.125, y0 + 1.86, sin(a) * 0.125]); }
      k.add('marble', w, turn([[0.19, 0], [0.19, 0.03], [0.13, 0.04], [0.15, 0.11], [0.12, 0.2], [0.05, 0.28], [0, 0.32]], 14), [0, y0 + 1.97, 0]).add('metal', '#c99a45', rod(0.016, 0.002, 0.16, 5), [0, y0 + 2.36, 0]);
      return k.finish([0, 0, -0.11]);
    }],
    ['Marble tile with stone flower', () => {
      const k = new Kit(); k.add('marble', '#efe8dc', slab([[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]], 0.13, 0.03), [], [], 0.08);
      for (const s of [0, PI]) {
        const put = (c, g, x, y, r = 0) => k.add('glaze', c, g.rotateZ(r).translate(x, y, 0.1), [], [0, s, 0], 0.18);
        for (const [x, y, w, h] of [[0, 0.61, 1.26, 0.035], [0, -0.61, 1.26, 0.035], [0.61, 0, 0.035, 1.26], [-0.61, 0, 0.035, 1.26]]) put('#27407f', box(w, h, 0.02), x, y);
        for (let i = 0; i < 6; i++) put(i % 2 ? '#c4451f' : '#dd7a35', petal(0.32, 0.12, 0.022), 0, 0.17, (i / 6) * TAU);
        put('#e3b04a', rod(0.075, 0.075, 0.05, 10).rotateX(PI / 2), 0, 0.17); put('#2f6d45', box(0.035, 0.52, 0.02), 0, -0.29);
        for (const q of [-1, 1]) { put('#2f6d45', petal(0.36, 0.08, 0.022), 0, -0.46, q * -0.95); put('#27407f', petal(0.16, 0.06, 0.022), q * 0.43, 0.36, q * -0.7); }
      }
      return k.finish();
    }],
  ],
  wall: [
    ["Surveyor's rope reel", () => {
      const k = new Kit(), w = '#7a4a26';
      for (const s of [-1, 1]) { k.add('wood', w, ring(0.55, 0.05, 5, 18), [s * 0.36, 0, 0], [0, PI / 2]); for (let i = 0; i < 3; i++) k.add('wood', w, box(0.05, 1.1, 0.09), [s * 0.36, 0, 0], [(i / 3) * PI]); }
      k.add('wood', '#5d381d', rod(0.05, 0.05, 1.15, 8), [], [0, 0, PI / 2]).add('wood', '#5d381d', rod(0.035, 0.035, 0.3, 6), [0.55, 0.12, 0]).add('wood', '#5d381d', rod(0.045, 0.045, 0.26, 7), [0.68, 0.26, 0], [0, 0, PI / 2]);
      for (let i = 0; i < 6; i++) k.add('rope', LINEN, ring(0.36, 0.066, 5, 14), [-0.27 + i * 0.108, 0, 0], [i * 0.5, PI / 2], 0.35);
      k.add('rope', LINEN, tube([[-0.2, -0.1, 0.42], [-0.2, -0.45, 0.46], [-0.08, -0.72, 0.52], [0.1, -0.68, 0.62]], 0.05, 9), [], [], 0.35);
      return k.finish([0, 0.35, 0]);
    }],
    ['Brick with mortar and rice bowl', () => {
      const k = new Kit();
      k.add('stone', '#666a6c', jagged(new THREE.BoxGeometry(1.3, 0.34, 0.66, 6, 2, 3), 0.05), [0, 0, 0], [], 0.35).add('plaster', '#e9e2d0', jagged(new THREE.BoxGeometry(1.24, 0.1, 0.62, 6, 1, 3), 0.09), [0, 0.215, 0]);
      for (const [x, z] of [[-0.4, 0.33], [0.1, 0.34], [0.45, -0.33]]) k.add('plaster', '#e9e2d0', ball(0.08, 6, 5).scale(1, 1.5, 0.4), [x, 0.16, z]); // squeezed out of the joint
      k.add('glaze', '#3f6f8f', turn([[0, 0], [0.13, 0], [0.13, 0.05], [0.26, 0.15], [0.33, 0.33], [0.3, 0.33], [0.24, 0.2], [0, 0.16]], 18), [0.12, 0.26, 0], [], 0.12).add('glaze', '#e8edea', ring(0.315, 0.017, 4, 18), [0.12, 0.59, 0], [PI / 2]);
      k.add('plaster', '#fbf7ea', jagged(new THREE.SphereGeometry(0.29, 12, 5, 0, TAU, 0, PI / 2).scale(1, 0.72, 1), 0.07), [0.12, 0.55, 0], [], 0.06);
      return k.finish([0.18, 0.3, 0]);
    }],
    ['Bronze moon disc', () => {
      const k = new Kit(), b = '#8f5f2e';
      k.add('metal', b, slab(round(0.62, 40), 0.07, 0.02, [round(0.42, 28, 0.15, 0.06)]), [], [], 0.35);
      for (const s of [-1, 1]) { k.add('metal', '#c08a48', ring(0.61, 0.028, 4, 24), [0, 0, s * 0.045]); for (const [x, y, r] of [[-0.44, 0.1, 0.07], [-0.33, -0.33, 0.075], [-0.02, -0.49, 0.05], [-0.44, -0.12, 0.04], [-0.28, 0.42, 0.05]]) k.add('metal', '#5a3718', rod(r, r * 0.8, 0.03, 8), [x, y, s * 0.055], [s * PI / 2]); }
      k.add('metal', '#c08a48', ring(0.085, 0.026, 5, 12), [0, 0.74, 0]);
      return k.finish();
    }],
  ],
  petra: [
    ['Clay water pipe', () => {
      const k = new Kit(), c = '#b8623c', pipe = (l) => turn([[0.2, 0], [0.27, 0], [0.27, l - 0.22], [0.37, l - 0.12], [0.37, l], [0.29, l], [0.29, l - 0.1], [0.2, l - 0.2], [0.2, 0]], 18);
      k.add('clay', c, pipe(0.85), [0, -0.05, 0], [], 0.4).add('clay', '#a4532f', pipe(0.72), [0, -0.68, 0], [], 0.4);
      for (const y of [0.1, 0.22, -0.5]) k.add('clay', '#8c4427', ring(0.272, 0.012, 4, 18), [0, y, 0], [PI / 2]);
      for (let i = 0; i < 5; i++) k.add('clay', c, new THREE.TetrahedronGeometry(0.1), [cos(i * 1.3) * 0.235, -0.71, sin(i * 1.3) * 0.235], [i, i * 2, 0]); // snapped end
      return k.finish([0.35, 0, 1.12]);
    }],
    ["Mason's chisel and mallet", () => {
      const k = new Kit(), t = 0.62, at = (s, d) => [-sin(s * t) * d, cos(t) * d, s * 0.07];
      k.add('wood', '#9a6a3a', rod(0.055, 0.045, 1.35, 8), at(1, -0.12), [0, 0, t]).add('wood', '#6f4522', rod(0.23, 0.26, 0.5, 12), at(1, 0.62), [0, 0, t], 0.4);
      for (const q of [-0.17, 0.17]) k.add('iron', '#4a4a4c', rod(0.258, 0.262, 0.05, 12), at(1, 0.62 + q), [0, 0, t]);
      k.add('iron', '#6d7276', rod(0.06, 0.07, 1.0, 6), at(-1, 0.12), [0, 0, -t]).add('iron', '#8a8f93', rod(0.12, 0.085, 0.12, 8), at(-1, 0.67), [0, 0, -t]);
      k.add('iron', '#a4a9ad', facet(new THREE.CylinderGeometry(0.075, 0.2, 0.42, 4, 1).rotateY(PI / 4).scale(1, 1, 0.3)), at(-1, -0.56), [0, 0, -t]);
      return k.finish();
    }],
    ['Urn with bullet scars', () => {
      const k = new Kit(), c = '#c98a68', prof = [[0, 0], [0.26, 0], [0.26, 0.07], [0.12, 0.14], [0.11, 0.22], [0.3, 0.38], [0.44, 0.62], [0.45, 0.8], [0.33, 1.0], [0.19, 1.1], [0.27, 1.16], [0.27, 1.2], [0.2, 1.26], [0.08, 1.36], [0.1, 1.43], [0, 1.52]];
      k.add('stone', c, turn(prof, 22), [], [], 0.3).add('stone', '#a86a4c', ring(0.452, 0.022, 4, 16), [0, 0.74, 0], [PI / 2]);
      for (const s of [-1, 1]) k.add('stone', c, ring(0.13, 0.035, 5, 10), [s * 0.46, 0.92, 0]);
      [[0.1, 0.88], [0.55, 0.58], [0.95, 0.7], [2.6, 0.5], [3.1, 0.86], [4.3, 0.62]].forEach(([a, y]) => { // a small pit off-centre in a ragged chip
        let r = 0; for (let i = 1; i < prof.length; i++) if (y >= prof[i - 1][1] && y <= prof[i][1]) r = prof[i - 1][0] + ((prof[i][0] - prof[i - 1][0]) * (y - prof[i - 1][1])) / (prof[i][1] - prof[i - 1][1]);
        const p = (d) => [sin(a) * d, y, cos(a) * d]; k.add('stone', '#e3b896', jagged(new THREE.IcosahedronGeometry(0.1).scale(1 + sin(a * 7) * 0.35, 1, 0.3), 0.07), p(r), [0, a, a * 3], 0.1).add('stone', '#6b3a28', new THREE.IcosahedronGeometry(0.036).scale(1.5, 0.8, 0.6), [sin(a + 0.07) * (r + 0.022), y - 0.02, cos(a + 0.07) * (r + 0.022)], [0, a, a * 2]);
      });
      return k.finish([0.12, 0, 0.08]);
    }],
  ],
  colosseum: [
    ['Numbered entry token', () => {
      const k = new Kit(); k.add('marble', '#e6d6b3', slab(round(0.62, 32), 0.1, 0.03, [round(0.07, 12, 0, 0.45)]), [], [], 0.2);
      for (const s of [0, PI]) { // XII, inked into the bone
        const bar = (x, r, h = 0.44) => k.add('clay', '#5a1d12', box(0.065, h, 0.03).rotateZ(r).translate(x, -0.05, 0.085), [], [0, s, 0]);
        bar(-0.2, 0.55, 0.5); bar(-0.2, -0.55, 0.5); bar(0.12, 0); bar(0.29, 0);
        for (const y of [-0.27, 0.17]) k.add('clay', '#5a1d12', box(0.36, 0.045, 0.03).translate(0.2, y, 0.085), [], [0, s, 0]);
        k.add('clay', '#8a6238', ring(0.545, 0.015, 4, 32).translate(0, 0, 0.08), [], [0, s, 0]);
      }
      return k.finish();
    }],
    ['Gladiator helmet', () => {
      const k = new Kit(), b = '#a87436', d = '#5e3c1b', arc = []; for (let i = 0; i <= 12; i++) { const a = -0.5 + (i / 12) * 2.9; arc.push([cos(a) * 0.74, sin(a) * 0.74]); } for (let i = 12; i >= 0; i--) { const a = -0.5 + (i / 12) * 2.9; arc.push([cos(a) * 0.45, sin(a) * 0.45]); }
      k.add('metal', b, new THREE.SphereGeometry(0.47, 18, 7, 0, TAU, 0, PI / 2), [], [], 0.3).add('metal', b, turn([[0.47, 0], [0.45, -0.1], [0.62, -0.17], [0.8, -0.16], [0.8, -0.19], [0.6, -0.21], [0.44, -0.14]], 22));
      k.add('metal', '#8c2f22', slab(arc, 0.07, 0.015), [0, 0, -0.02], [0, -PI / 2], 0.3); // crest, front to back
      k.add('metal', b, new THREE.CylinderGeometry(0.44, 0.33, 0.62, 16, 1, true, -1.15, 2.3), [0, -0.46, 0.03]).add('metal', b, new THREE.CylinderGeometry(0.44, 0.4, 0.42, 12, 1, true, PI - 1.9, 3.8), [0, -0.36, 0]);
      k.add('metal', d, new THREE.CylinderGeometry(0.425, 0.315, 0.62, 16, 1, true, -1.15, 2.3).scale(-1, 1, 1), [0, -0.46, 0.03]);
      for (const s of [-1, 1]) { k.add('iron', '#17120d', rod(0.13, 0.13, 0.03, 14).rotateX(PI / 2), [s * 0.17, -0.38, 0.41], [0.15, s * 0.4]).add('metal', '#d0a05a', ring(0.135, 0.022, 5, 14), [s * 0.175, -0.38, 0.425], [0.15, s * 0.4]); for (const q of [-0.06, 0, 0.06]) k.add('metal', '#d0a05a', box(0.014, 0.25, 0.02), [s * 0.175 + q, -0.38, 0.432 - q * s * 0.4], [0.15, s * 0.4]).add('metal', '#d0a05a', box(0.25, 0.014, 0.02), [s * 0.175, -0.38 + q, 0.432], [0.15, s * 0.4]); }
      k.add('metal', '#d0a05a', box(0.035, 0.6, 0.05), [0, -0.47, 0.42], [0.17]);
      return k.finish([0, 0, 0]);
    }],
    ["Ship's rope and awning ring", () => {
      const k = new Kit();
      [[0.5, 0], [0.38, 0.01], [0.5, 0.13], [0.39, 0.14], [0.47, 0.26]].forEach(([r, y], i) => k.add('rope', i % 2 ? '#97713f' : HEMP, ring(r, 0.072, 5, 18), [0.01 * i, y, 0], [PI / 2, 0, i], 0.4));
      k.add('rope', HEMP, tube([[0.45, 0.26, 0.12], [0.3, 0.42, 0.3], [0.02, 0.42, 0.34], [-0.05, 0.62, 0.12], [0.02, 0.5, -0.12], [0.35, 0.3, -0.35], [0.72, 0.02, -0.4], [0.95, -0.03, -0.2]], 0.062, 20), [], [], 0.4);
      k.add('iron', '#55585c', ring(0.3, 0.055, 7, 22), [-0.05, 0.9, 0.1], [0, 0.5]);
      return k.finish([0.35, 0, 0]);
    }],
  ],
  machu: [
    ['Inca foot plough', () => {
      const k = new Kit(), w = '#8a5c30';
      k.add('wood', w, tube([[0.32, 1.25, 0], [0.2, 1.0, 0], [0.06, 0.6, 0], [0, 0.1, 0], [0, -0.45, 0]], 0.055, 14, 7), [], [], 0.35).add('wood', w, tube([[0.08, 0.72, 0], [0.34, 0.74, 0], [0.42, 0.6, 0]], 0.042, 7), [], [], 0.35);
      k.add('wood', '#6f4522', rod(0.05, 0.05, 0.62, 7), [0.14, -0.3, 0], [0, 0, PI / 2]).add('wood', '#6f4522', box(0.3, 0.05, 0.16), [0.32, -0.25, 0]);
      for (const y of [-0.2, -0.26, -0.34, -0.4]) k.add('rope', '#cdb185', ring(0.075, 0.025, 4, 10), [0, y, 0], [PI / 2, 0.2]);
      k.add('metal', '#8f6434', slab([[-0.1, 0.12], [0.1, 0.12], [0.13, -0.25], [0, -0.52], [-0.13, -0.25]], 0.035, 0.012), [0, -0.55, 0], [], 0.35);
      return k.finish([0, 0, 0.12]);
    }],
    ['Miniature Intihuatana', () => {
      const k = new Kit(), g = '#77746b', cut = (w, h, d, top, lean = 0) => { const b = new THREE.BoxGeometry(w, h, d, 3, 2, 3), p = b.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > h / 2 - 1e-3) p.setXYZ(i, p.getX(i) * top + lean, p.getY(i), p.getZ(i) * top); return jagged(b, 0.05); };
      k.add('stone', g, cut(1.5, 0.26, 1.1, 0.94), [0, 0, 0], [], 0.4).add('stone', '#828077', cut(1.05, 0.22, 0.78, 0.9), [-0.1, 0.22, 0], [], 0.4).add('stone', '#828077', cut(0.36, 0.3, 0.5, 0.85), [-0.48, 0.42, 0.02], [], 0.4);
      k.add('stone', '#8f8c82', cut(0.36, 0.95, 0.32, 0.74, 0.07), [0.1, 0.76, 0], [0, 0.15], 0.35);
      return k.finish();
    }],
    ['Interlocking granite blocks', () => {
      const k = new Kit(), e = 0.022;
      const a = [[-0.8, -0.55], [0.12, -0.55], [0.12, -0.18], [-0.14, -0.18], [-0.14, 0.2], [0.24, 0.2], [0.24, 0.58], [-0.8, 0.55]], b = [[0.17, -0.55], [0.82, -0.5], [0.8, 0.58], [0.29, 0.58], [0.29, 0.15], [-0.09, 0.15], [-0.09, -0.13], [0.17, -0.13]];
      k.add('stone', '#6f6e69', facet(slab(a, 0.62, e)), [-0.03, 0, 0], [], 0.3).add('stone', '#a39e90', facet(slab(b, 0.62, e)), [0.03, 0, 0], [], 0.3);
      for (const s of [-1, 1]) for (const [x, y] of [[-0.62, -0.42], [-0.35, -0.42], [0.45, -0.38], [0.66, -0.38]]) k.add('stone', x < 0 ? '#6f6e69' : '#a39e90', ball(0.05, 7, 5), [x, y, s * 0.33]); // lifting bosses
      return k.finish([0.2, 0.3, 0]);
    }],
  ],
  chichen: [
    ['Rubber ball in a stone ring', () => {
      const k = new Kit(), s = '#a0967e';
      k.add('stone', s, turn([[0.4, -0.15], [0.44, -0.19], [0.74, -0.19], [0.78, -0.15], [0.78, 0.15], [0.74, 0.19], [0.44, 0.19], [0.4, 0.15], [0.4, -0.15]], 26), [], [PI / 2], 0.35);
      for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; for (const q of [-1, 1]) k.add('stone', '#6f664f', box(0.16, 0.12, 0.05), [cos(a) * 0.59, sin(a) * 0.59, q * 0.195], [0, 0, a + (i % 2 ? 0.7 : -0.7)]); }
      k.add('stone', s, box(0.5, 0.3, 0.3), [0, -0.86, 0], [], 0.35).add('rubber', '#231d1a', ball(0.27, 14, 9), [0, -0.12, 0], [], 0.5);
      for (const r of [[0, 0], [PI / 2, 0], [0.8, 0.8]]) k.add('rubber', '#3b312b', ring(0.27, 0.012, 4, 18), [0, -0.12, 0], [...r]);
      return k.finish([0, 0, 0]);
    }],
    ['Jade feathered serpent', () => {
      const k = new Kit(), g = '#2f8a5f';
      const head = sculpt((x, y, z) => {
        const q = abs(x); let d = sd.join(sd.egg(x, y - 0.3, z + 0.1, 0.5, 0.45, 0.72), sd.box(x, y - 0.32, z - 0.72, 0.33, 0.17, 0.52, 0.14), 0.25); // skull and upper jaw
        d = min(d, sd.join(sd.box(x, y + 0.22, z - 0.58, 0.29, 0.1, 0.55, 0.09), sd.egg(x, y + 0.05, z + 0.1, 0.4, 0.4, 0.5), 0.2)); // lower jaw
        d = sd.join(d, sd.ball(q - 0.34, y - 0.55, z - 0.16, 0.16), 0.06); return sd.join(d, sd.capsule(x, y, z, [0, 0.5, 1.05], [0, 0.72, 1.2], 0.12, 0.07), 0.1); // brow and curled snout
      }, [-0.7, -0.55, -0.95], [0.7, 0.95, 1.4], 0.142);
      k.add('jade', g, head, [], [], 0.3);
      for (let i = 0; i < 9; i++) { const a = -0.45 + (i / 8) * (PI + 0.9), l = i % 2 ? 0.95 : 0.75; k.add('jade', i % 2 ? '#3fa877' : '#1f6b4a', petal(l, 0.13, 0.05), [cos(a) * 0.3, 0.2 + sin(a) * 0.3, -0.42 - (i % 2) * 0.05], [0, 0, a - PI / 2], 0.2); }
      for (const s of [-1, 1]) k.add('marble', '#f1ead6', new THREE.ConeGeometry(0.05, 0.24, 5), [s * 0.24, 0.05, 1.0], [PI]).add('glaze', '#161310', ball(0.085, 8, 6), [s * 0.42, 0.56, 0.25]);
      k.add('glaze', '#a8402c', slab([[-0.07, 0], [0.07, 0], [0.05, 0.5], [0.13, 0.75], [0, 0.6], [-0.13, 0.75], [-0.05, 0.5]], 0.03), [0, -0.05, 0.85], [PI / 2 + 0.2]);
      return k.finish([0, 0.5, 0]);
    }],
    ['Carved calendar stone', () => {
      const k = new Kit(), s = '#988b6d', d = '#6a5f48'; k.add('stone', s, rod(0.72, 0.72, 0.16, 32), [], [PI / 2], 0.3);
      for (const q of [0, PI]) {
        const put = (c, g) => k.add('stone', c, g, [], [0, q, 0], 0.25);
        put(s, ring(0.68, 0.035, 3, 24).translate(0, 0, 0.08)); put(d, ring(0.45, 0.022, 3, 18).translate(0, 0, 0.085));
        for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; put(i % 2 ? d : '#bdae88', box(0.12, 0.09 + (i % 3) * 0.02, 0.05).translate(0.565, 0, 0.1).rotateZ(a)); }
        for (let i = 0; i < 8; i++) put('#bdae88', new THREE.ConeGeometry(0.075, 0.2, 3).scale(1, 1, 0.4).translate(0, 0.32, 0.09).rotateZ((i / 8) * TAU));
        put(s, ball(0.18, 9, 6).scale(1, 1, 0.45).translate(0, 0, 0.09)); for (const e of [-1, 1]) put('#3a3226', ball(0.035, 5, 4).translate(e * 0.065, 0.045, 0.165)); put('#3a3226', box(0.1, 0.03, 0.03).translate(0, -0.06, 0.165));
      }
      return k.finish();
    }],
  ],
  christ: [
    ["Sculptor's study of a hand", () => {
      const k = new Kit();
      const hand = sculpt((x, y, z) => { // palm forward, fingers up
        let d = sd.join(sd.capsule(x, y, z, [0, -0.75, 0], [0, -0.2, 0], 0.25, 0.23), sd.box(x, y - 0.25, z, 0.39, 0.44, 0.17, 0.15), 0.2);
        [[-0.31, 0.5, -0.4], [-0.105, 0.68, -0.13], [0.1, 0.62, 0.12], [0.3, 0.42, 0.36]].forEach(([a, l, b]) => { d = min(d, sd.capsule(x, y, z, [a, 0.6, 0], [b, 0.66 + l, 0.06], 0.105, 0.08)); });
        return sd.join(d, sd.capsule(x, y, z, [-0.3, 0.05, 0.05], [-0.72, 0.5, 0.18], 0.13, 0.09), 0.1);
      }, [-0.98, -0.86, -0.42], [0.62, 1.55, 0.42], 0.112);
      k.add('plaster', '#ddd6c8', hand, [], [], 0.08).add('plaster', '#d9d2c3', facet(rod(0.46, 0.36, 0.2, 8)), [0, -0.82, 0], [], 0.15).add('wood', '#54361f', box(0.95, 0.1, 0.8), [0, -0.96, 0]);
      return k.finish();
    }],
    ['Soapstone tile with a note', () => {
      const k = new Kit(), c = '#7f9080'; k.add('jade', c, slab([[-0.75, -0.45], [0.75, -0.45], [0, 0.85]], 0.13, 0.03), [], [], 0.3);
      k.add('stone', '#d8d6c6', slab([[-0.62, -0.38], [0.62, -0.38], [0, 0.68]], 0.02), [0, 0, -0.1], [], 0.1); // unpolished back, the side people wrote on
      [[0.22, 0.17], [0.02, 0.29], [-0.2, 0.41]].forEach(([y, w], j) => { // three lines of looping script
        const n = Math.round(w * 95), P = [], I = []; for (let i = 0; i <= n; i++) { const t = i * 0.8 + j * 2, x = w - (i / n) * 2 * w + sin(t) * 0.018, h = (sin(t * 0.9 + cos(t * 0.31) * 2) * 0.045) * (i % 9 === 4 ? 1.9 : 1); P.push(x, y + h - 0.011, -0.118, x + 0.01, y + h + 0.011, -0.118); if (i < n && i % 13 !== 12) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); k.add('clay', '#1c2f5e', facet(g), [], [], 0);
      });
      return k.finish();
    }],
    ['Copper lightning rod', () => {
      const k = new Kit(), c = '#b8683c', v = '#5f9c86';
      k.add('metal', c, rod(0.045, 0.03, 1.7, 8), [0, 0.1, 0], [], 0.3).add('metal', c, rod(0.03, 0.001, 0.36, 8), [0, 1.13, 0]).add('metal', c, ball(0.12, 12, 8), [0, 0.72, 0], [], 0.3).add('metal', c, ball(0.07, 8, 6), [0, 0.93, 0]);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU, x = cos(a), z = sin(a); k.add('metal', c, tube([[x * 0.05, 0.72, z * 0.05], [x * 0.28, 0.72, z * 0.28], [x * 0.4, 0.86, z * 0.4]], 0.025, 6), [], [], 0.2).add('metal', c, new THREE.ConeGeometry(0.035, 0.22, 6), [x * 0.42, 0.97, z * 0.42]); }
      k.add('clay', v, turn([[0, 0], [0.3, 0], [0.3, 0.06], [0.12, 0.1], [0.08, 0.26], [0, 0.26]], 14), [0, -0.78, 0], [], 0.3);
      const coil = []; for (let i = 0; i <= 18; i++) { const a = i * 0.75; coil.push([cos(a) * 0.1, -0.5 + i * 0.035, sin(a) * 0.1]); } k.add('metal', '#8a4a28', tube(coil, 0.024, 44, 4)); // down conductor
      return k.finish([0, 0, 0.1]);
    }],
  ],
};

export const relicName = (id, i) => RELICS[id][i][0];
export const makeRelic = (id, i) => RELICS[id][i][1]();

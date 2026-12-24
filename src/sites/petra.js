import * as THREE from 'three';
import { surface } from '../shading.js';
import { ROCKS } from '../models.js';
import { fbm, noise, smooth, lerp, clamp, sculpt, sd, EYE } from '../world.js';

const { sin, abs, max, PI } = Math, END = 190;
const mid = (z) => smooth(38, 62, z) * (9 * sin((z - 40) * 0.045) + 4.5 * sin((z - 40) * 0.1));
const half = (z) => lerp(23 + 2 * sin(z * 0.3), 2.5 + 0.75 * sin(z * 0.23) + 0.5 * sin(z * 0.61), smooth(29, 45, z));

export default {
  id: 'petra', name: 'Petra', place: 'Wadi Musa, Jordan', at: [30.322, 35.452], when: 'Mid-morning', ink: '#b0476b',
  sun: [20, 63], sunColor: '#fff0d6', sunI: 5.2, exposure: 0.74, shadowR: 105, shadowC: [0, 80],
  sky: { zenith: '#2f68b0', fog: '#c9b9a8', fogSun: '#ffe2bd', bounce: '#a8694a', clouds: 0.2 }, env: 0.5,
  haze: 0.0011, spawn: [mid(176), 176, 0],
  models: [...ROCKS, 'shrub_03', 'shrub_04'],
  relics: [
    { at: [mid(112) + half(112) - 0.9, 112], clue: 'You are in the Siq. Follow the water channel along its right-hand wall.', title: 'A city that caught the rain', text: 'The Nabataeans ran channels and clay pipes along the Siq, fed by dams and cisterns. They turned rare desert floods into a year-round supply for a city of perhaps 20,000 people.' },
    { at: [-18.5, 23], clue: 'Out in the open plaza, something hides behind the fallen boulders on the left.', title: 'Carved from the top down', text: 'Masons cut the façade straight into the cliff and probably began at the top. That way they stood on uncut rock and never damaged finished work below.' },
    { at: [3.6, -13.5, 1.2], clue: 'Climb the steps and enter the doorway of the Treasury itself.', title: 'No treasure inside', text: 'Bedouin legend said a pharaoh hid gold in the stone urn on top, and bullet scars show where people tried to break it open. The urn is solid. The building was probably a royal tomb from the 1st century.' },
  ],

  build(w) {
    const S = (o) => surface({ pat: 'strata', a: '#8f4d38', b: '#d99c76', size: 13, bump: 1.25, rough: 0.92, stain: 0.38, cavity: 0.5, ...o });
    const cliff = S({ side: THREE.DoubleSide }); cliff.vertexColors = true; cliff.shadowSide = THREE.DoubleSide;
    const carved = S({ a: '#b46a50', b: '#e3ab88', size: 9, bump: 0.55, stain: 0.45, cavity: 0.3 });
    const recess = S({ a: '#6d3425', b: '#a05f45', size: 9, bump: 0.6 }), black = S({ a: '#2a130d', b: '#4d281c', size: 6 });
    const slab = surface({ pat: 'worn', a: '#8d6047', b: '#c79a78', size: 6, bump: 1.1 });

    const inGorge = (x, z) => z > 0 && z < END && abs(x - mid(z)) < half(z);
    w.terrain({
      extent: 900, core: 130, n: 300, height: (x, z) => (fbm(x * 0.12, z * 0.12, 4) - 0.5) * 0.5 * smooth(1, 6, z) * (inGorge(x, z) ? 1 : 0),
      paint: (x, z) => [z > 46 && noise(x * 0.12, z * 0.12) > 0.42 ? 0.9 : 0, 0, clamp(smooth(36, 60, z) * 0.3)],
      layers: { base: { pat: 'soil', a: '#a8714f', b: '#dcae84', size: 7 }, rock: { pat: 'strata', a: '#83402c', b: '#d08a60', size: 13 }, path: { pat: 'paving', a: '#8f654c', b: '#c49a79', size: 6 } },
    });

    // --- canyon walls: outline resampled by arc length, then pushed about by erosion ---
    const line = (s) => {
      const p = []; let last;
      for (let z = 1.6; z <= END; z += 0.04) { const q = [mid(z) + s * half(z), z]; if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.75) p.push(last = q); }
      return p;
    };
    const bulge = (x, y, z) => (fbm(z * 0.05 + x * 0.05, y * 0.045 + 7, 4) - 0.55) * 9 + (fbm(z * 0.3 + x * 0.3, y * 0.22, 4) - 0.5) * 2.2 + (noise(y * 1.1 + fbm(x * 0.1, z * 0.1, 2) * 4, 3) - 0.5) * 0.6;
    const out = (x, y, z) => clamp(bulge(x, y, z) * smooth(0.5, 7, y), -7, abs(x) > 15 || z < 40 ? 4 : half(z) * 0.72) - 0.28 * (1 - smooth(0, 2, y)); // how far the rock leans into the gorge
    const H = 47, face = (pts, inward) => w.sheet(cliff, pts.length - 1, 64, (u, v) => {
      const i = Math.round(u * (pts.length - 1)), [x, z] = pts[i], y = v * H - 0.6, [nx, nz] = inward(i, pts);
      const k = out(x, y, z), tight = smooth(36, 60, z);
      return [x + nx * k, y, z + nz * k, lerp(1, lerp(0.6, 1, max(0, y / H) ** 1.5), tight)];
    });
    const norm = (s) => (i, p) => { const a = p[max(0, i - 2)], b = p[Math.min(p.length - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(-s * (b[1] - a[1])) / l, (s * (b[0] - a[0])) / l]; };
    for (const s of [-1, 1]) {
      const p = line(s); face(p, norm(s));
      w.sheet(cliff, p.length - 1, 16, (u, v) => { const [x, z] = p[Math.round(u * (p.length - 1))], [nx, nz] = norm(s)(Math.round(u * (p.length - 1)), p), d = v * v * 160 - 4.5; return [x - nx * d * (v ? 1 : 0) + (v ? 0 : 0), H - 0.6 + fbm(x * 0.05 + v * 9, z * 0.05, 4) * 14 * v + v * 12, z - nz * d * (v ? 0.15 : 0), 1]; });
      const back = []; for (let x = 14.3; x < 27; x += 0.75) back.push([s * x, 1.8]); face(back, () => [0, 1]);
      w.box(carved, 14, 46, 13, s * 21.4, 0, -5.2);
    }
    const cap = []; for (let x = -14.6; x <= 14.7; x += 0.73) cap.push([x, 1.8]);
    w.sheet(cliff, cap.length - 1, 30, (u, v) => { const x = cap[Math.round(u * (cap.length - 1))][0], y = 40.4 + v * 26; return [x, y, 1.8 + (fbm(x * 0.12, y * 0.12, 4) - 0.35) * 5 * smooth(0, 0.25, v), 1]; });
    w.box(carved, 30, 1, 13, 0, 40.2, -4.8, 0, false); w.box(carved, 60, 60, 3, 0, 0, -24, 0, false);
    w.box(recess, 26, 20, 3, mid(END), 0, END + 1); w.box(recess, 60, 50, 3, mid(END), 0, END + 2, 0, false);

    w.scene.add(new THREE.AmbientLight('#ffc6a6', 1.15)); // light bouncing between red walls

    // eroded reliefs: a rider beside his horse, and a standing figure
    const worn = (f) => (x, y, z) => f(x, y, z) + (fbm(x * 1.7 + 4, y * 1.7 + z, 4) - 0.5) * 0.34;
    const rider = sculpt(worn((x, y, z) => {
      let d = sd.capsule(x, y, z, [-0.55, 2.5, 0], [0.6, 2.7, 0], 0.6, 0.5); d = sd.join(d, sd.capsule(x, y, z, [0.7, 2.9, 0], [1.15, 4.0, 0], 0.4, 0.24), 0.3); d = sd.join(d, sd.capsule(x, y, z, [1.15, 4.0, 0], [1.5, 3.6, 0.1], 0.24, 0.14), 0.15);
      for (const q of [-0.8, -0.4, 0.5, 0.85]) d = sd.join(d, sd.capsule(x, y, z, [q, 2.3, 0], [q * 1.05, 0.2, 0.05], 0.22, 0.12), 0.2);
      d = sd.join(d, sd.capsule(x, y, z, [-0.1, 3.0, 0.2], [-0.15, 4.7, 0.2], 0.4, 0.42), 0.25); return sd.join(d, sd.ball(x + 0.15, y - 5.45, z - 0.2, 0.3), 0.18);
    }), [-1.7, -0.1, -0.2], [1.9, 6, 1], 0.09);
    const stander = sculpt(worn((x, y, z) => { let d = sd.capsule(x, y, z, [0, 0.3, 0], [0, 3.4, 0], 0.62, 0.5); d = sd.join(d, sd.capsule(x, y, z, [0, 3.2, 0], [0.75, 2.2, 0.2], 0.28, 0.16), 0.2); return sd.join(d, sd.ball(x, y - 4.4, z, 0.33), 0.25); }), [-0.9, -0.1, -0.2], [1.2, 5, 0.9], 0.09);

    // --- Al-Khazneh ---
    const column = (x, y, z, h, r, solid = true) => {
      w.lathe(carved, [[r * 1.45, 0], [r * 1.45, r * 0.35], [r * 1.2, r * 0.45], [r * 1.32, r * 0.7], [r, r * 0.95], [r * 0.98, h * 0.4], [r * 0.86, h - r * 2.6], [r * 1.0, h - r * 2.5], [r * 0.9, h - r * 2.35], [r * 1.15, h - r * 1.7], [r * 1.05, h - r * 1.5], [r * 1.5, h - r * 0.55], [r * 1.3, h - r * 0.45]], x, y, z, 20);
      w.box(carved, r * 3, r * 0.45, r * 3, x, y + h - r * 0.45, z, 0, false);
      for (let i = 0; i < 8; i++) { const a = i * PI / 4, g = new THREE.SphereGeometry(r * 0.3, 6, 5); g.scale(1, 1.7, 1); w.add(carved, g, x + Math.cos(a) * r * 1.12, y + h - r * (i % 2 ? 1.0 : 1.7), z + sin(a) * r * 1.12); }
      if (solid) w.round(r * 1.3, h, x, y, z);
    };
    const entab = (wd, d, x, y, z, k = 1) => {
      w.box(carved, wd, 0.75 * k, d, x, y, z, 0, false); w.box(recess, wd - 0.1, 0.65 * k, d - 0.12, x, y + 0.75 * k, z, 0, false); w.box(carved, wd + 0.5, 0.25 * k, d + 0.5, x, y + 1.4 * k, z, 0, false); w.box(carved, wd + 1.1, 0.35 * k, d + 1.1, x, y + 1.65 * k, z, 0, false);
      for (let q = -wd / 2 + 0.3; q < wd / 2; q += 0.55) w.box(carved, 0.26, 0.3 * k, 0.2, x + q, y + 1.1 * k, z + d / 2 + 0.08, 0, false);
    };
    const slope = (x0, x1, y0, y1, t, d, z) => { const l = Math.hypot(x1 - x0, y1 - y0), g = new THREE.BoxGeometry(l, t, d); g.rotateZ(Math.atan2(y1 - y0, x1 - x0)); w.add(carved, g, (x0 + x1) / 2, (y0 + y1) / 2, z); };

    w.at(0, 0, 0, 0, () => {
      for (let i = 0; i < 4; i++) w.box(slab, 11 - i * 0.5, 0.3 * (i + 1), 0.8, 0, 0, 2.6 - i * 0.6);
      w.box(carved, 27.4, 1.2, 7.6, 0, 0, -3.4);
      const y = 1.2;
      for (const x of [2.75, 7.1]) for (const s of [-1, 1]) column(s * x, y, -0.9, 12, 0.78);
      for (const s of [-1, 1]) {
        column(s * 11.9, y, -1.2, 12, 0.78);
        w.box(carved, 4.8, 12, 4.4, s * 9.5, y, -4.0); w.box(recess, 3.1, 8.6, 0.2, s * 9.5, y + 1.4, -1.8, 0, false);
        w.box(carved, 1.6, 12, 5, s * 13.2, y, -4);
        w.add(carved, s > 0 ? rider.clone() : rider.clone().rotateY(PI).translate(0, 0, 0.7), s * 9.5, y + 1.6, -1.9); w.solid(3.2, 6, 1, s * 9.5, y + 1.2, -1.4);
      }
      entab(26.4, 4.6, 0, y + 12, -2.6);
      // portico pediment
      w.ext(recess, [[-8.2, 0], [8.2, 0], [0, 2.9]], 3.6, 0, y + 14, -2.3); slope(-8.9, 0, y + 14.1, y + 17.35, 0.5, 4.9, -2.5); slope(0, 8.9, y + 17.35, y + 14.1, 0.5, 4.9, -2.5);
      w.box(carved, 26.6, 4.4, 3.2, 0, y + 13.6, -4.4, 0, false); w.box(carved, 27, 0.45, 4.3, 0, y + 17.6, -3.6, 0, false);
      // porch and burial chamber
      w.wall(carved, 14.4, 12, 1.4, [{ x: 0, w: 3.2, y0: 0, h: 8.2, type: 'flat' }], 0, y, -6.4);
      for (const s of [-1, 1]) { w.box(carved, 0.5, 8.7, 0.3, s * 1.9, y, -5.6, 0, false); w.box(black, 1, 11, 12, s * 6.6, y, -13.2); w.wall(recess, 4, 8, 0.4, [{ x: 0, w: 1.7, y0: 0.01, h: 4.6, type: 'flat' }], s * 7, y, -4.4, PI / 2, false); }
      w.box(carved, 4.6, 0.6, 0.6, 0, y + 8.5, -5.6, 0, false); w.box(black, 14, 11, 1, 0, y, -19.6); w.box(black, 14, 1, 14, 0, y + 10.4, -13.4, 0, false); w.box(slab, 14, 1.2, 14, 0, 0, -13.4);
      w.box(black, 3, 5.5, 0.4, 0, y, -18.9);

      // upper storey
      const u = y + 18.05; w.box(recess, 27, 21, 2, 0, u, -8.6, 0, false);
      w.lathe(carved, [[2.65, 0], [2.65, 9.2]], 0, u, -3.6, 40);
      for (let i = 0; i < 8; i++) { const a = i * PI / 4 + PI / 8; column(Math.cos(a) * 3.15, u, -3.6 + sin(a) * 3.15, 8.6, 0.46, false); }
      w.lathe(carved, [[3.4, 0], [3.4, 0.6], [3.2, 0.65], [3.2, 1.15], [3.6, 1.25], [3.95, 1.5], [3.95, 1.75], [3.5, 1.8], [2.7, 2.5], [1.5, 3.9], [0.85, 5.1], [0.7, 5.5]], 0, u + 8.6, -3.6, 40);
      w.lathe(carved, [[0.6, 0], [1.05, 0.7], [1.15, 0.9], [0.5, 1.0], [0.45, 1.25], [0.95, 1.7], [1.35, 2.5], [1.3, 3.0], [0.75, 3.45], [0.5, 3.7], [0.62, 3.85], [0.2, 4.1], [0.01, 4.6]], 0, u + 13.6, -3.6, 28);
      w.add(carved, stander.clone(), 0, u + 1, -1.05);
      for (const s of [-1, 1]) {
        for (const x of [6.5, 11.9]) column(s * x, u, -2.6, 8.6, 0.6, false);
        w.box(carved, 6.4, 9, 3, s * 9.2, u, -5, 0, false); w.box(recess, 3.4, 6.2, 0.2, s * 9.2, u + 1.2, -3.45, 0, false);
        w.add(carved, stander.clone(), s * 9.2, u + 1.4, -3.4);
        entab(7.2, 4.6, s * 9.2, u + 8.6, -4, 0.85);
        w.ext(recess, [[s * 12.6, 0], [s * 5.8, 0], [s * 5.8, 2.7]], 3.6, 0, u + 10.3, -4); slope(s * 13.2, s * 5.6, u + 10.4, u + 13.35, 0.45, 4.8, -4.1); w.box(carved, 0.45, 2.8, 4.6, s * 5.7, u + 10.3, -4.1, 0, false);
        w.box(carved, 1.2, 1.4, 1.2, s * 6.3, u + 13, -3.4, 0, false);
      }
    });

    // --- Siq details ---
    for (const s of [-1, 1]) for (let z = 50; z < END - 4; z += 1.5) { const x = mid(z) + s * (half(z) - 0.3), r = Math.atan((mid(z + 1) + s * half(z + 1)) - (mid(z) + s * half(z))); w.box(slab, 0.4, 0.75 + noise(z * 0.4, s) * 0.18, 1.62, x, -0.1, z, r); }
    const rock = S({ size: 7 });
    w.rocks(rock, [{ x: -17, z: 19.6, s: 2.9 }, { x: -14.2, z: 22.2, s: 1.7 }, { x: 17.5, z: 13, s: 2.3 }, { x: 19, z: 17, s: 1.4 }, { x: -20.5, z: 8, s: 1.6 }, { x: 20, z: 25, s: 2 }, ...w.scatter(70, 26, (x, z) => z > 4 && inGorge(x * 1.12, z) && (abs(x) > 14 || w.R() < 0.12), [0.08, 0.32])], 4, '#b8704f');
    const dry = w.scatter(60, 27, (x, z) => z > 5 && inGorge(x * 1.08, z) && abs(x) > 13, [0.9, 1.5]); w.plants('shrub_03', dry.slice(0, 26), '#d8cf9a'); w.plants('shrub_04', dry.slice(26), '#d8cf9a');
    w.trees('bush', [{ x: 18.6, z: 9, s: 1.1 }, { x: -19.6, z: 13, s: 0.9 }, { x: 16.8, z: 26, s: 0.8 }, { x: -12, z: 30, s: 0.7 }].map((t) => ({ ...t, c: '#7a7a4a' })), { solid: false });
    const lamp = new THREE.PointLight('#ffb070', 30, 18, 1.6); lamp.position.set(0, 7, -13); w.scene.add(lamp);
    const lean = (x, y, z) => max(out(x, y + 0.7, z), out(x, y + 1.2, z), out(x, y + EYE, z)) + 0.4;
    w.allowed = (x, z, y) => {
      if (abs(x) < 13.7 && z < 6) return true; // the Treasury front, closed in by its own colliders
      if (z < 6 && z - 1.8 < lean(x, y, 1.8)) return false; // cliff either side of it
      const s = x < mid(z) ? -1 : 1, e = (q) => mid(q) + s * half(q);
      return z < 184 && (s * (e(z) - x)) / Math.hypot(1, e(z + 0.5) - e(z - 0.5)) > lean(e(z), y, z) + (z < 45 ? 0.25 : 0);
    };
  },
};

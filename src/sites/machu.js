import * as THREE from 'three';
import { surface } from '../shading.js';
import { ROCKS } from '../models.js';
import { fbm, noise, smooth, lerp, sculpt, sd } from '../world.js';
import { ridged } from '../noise.js';

const { abs, max, min, hypot, floor, PI, sin } = Math;
const FARM = { z0: 14, n: 14, d: 4.7, h: 2.4 }, WEST = { x0: -16, n: 3, d: 9, h: 2.4 }, EAST = { x0: 16, n: 2, d: 10, h: 2.2 };
const bend = (x) => 2.2 * sin(x * 0.045) + 0.012 * x * x * 0.35;
const steps = (v, n) => max(0, min(n, floor(v) + 1));
const level = (x, z) => {
  const f = steps((z - FARM.z0 - bend(x)) / FARM.d, FARM.n) * FARM.h;
  const c = x < 0 ? steps((WEST.x0 - x) / WEST.d, WEST.n) * WEST.h : steps((x - EAST.x0) / EAST.d, EAST.n) * EAST.h;
  return max(f, z > -66 ? c : 0);
};

export default {
  id: 'machu', name: 'Machu Picchu', place: 'Cusco Region, Peru', at: [-13.163, -72.545], when: 'Mist clearing', ink: '#3f6b3a',
  sun: [62, 33], sunColor: '#fff0d4', sunI: 4.6, exposure: 0.64, shadowR: 105, shadowC: [0, 15],
  sky: { zenith: '#5c89b8', fog: '#cfd8dc', fogSun: '#fff0d6', bounce: '#5f6d49', clouds: 0.62, cloudDark: '#a2adb8' },
  haze: 0.0008, hazeK: 0.0085, hazeY: -60, spawn: [-13, 88, -0.12],
  models: [...ROCKS, 'fern_02'],
  relics: [
    { at: [28, 52], clue: 'Start on the farming terraces. Look partway down on the right-hand side, against a wall.', title: 'Terraces that drain a mountain', text: 'Beneath each terrace lie layers of topsoil, sand and gravel. They carry off about 2,000 mm of rain a year and stop the whole city from sliding downhill.' },
    { at: [-40.5, -30, 7.2], clue: 'Climb to the top of the western quarter, where a carved rock points at the sky.', title: 'The hitching post of the Sun', text: 'The carved rock is the Intihuatana. Its edges line up with the Sun\'s path at key times of year, so it probably served as a ritual calendar.' },
    { at: [32.6, -48, 4.4], clue: 'Cross the green plaza and search between the houses in the far corner of the eastern quarter.', title: 'Stones that dance', text: 'Inca masons fitted granite blocks without mortar. In an earthquake the stones shift, then settle back into place. The city was built around 1450 for the emperor Pachacuti.' },
  ],

  build(w) {
    const stone = surface({ pat: 'polygon', a: '#6f6c64', b: '#b3aea2', size: 3.6, bump: 1.3, rough: 0.93, wall: true, stain: 0.5, cavity: 0.65 });
    const fine = surface({ pat: 'ashlar', a: '#86827a', b: '#bcb7ab', size: 4, bump: 0.9, rough: 0.9, wall: true, stain: 0.45 });
    const granite = surface({ pat: 'rock', a: '#6b6a64', b: '#b7b2a6', size: 5, bump: 1.1, rough: 0.92, stain: 0.45 });
    const sod = surface({ pat: 'turf', a: '#3f5626', b: '#7d9144', size: 7, rough: 0.95, stain: 0.2 });
    const thatch = surface({ pat: 'thatch', a: '#6b5638', b: '#a98f61', size: 2.2, bump: 1.2, rough: 1 });

    const homes = [];
    const house = (x, z) => homes.some((h) => abs(x - h.x) < h.w / 2 + 0.3 && abs(z - h.z) < h.d / 2 + 0.3);

    const mountains = (x, z) => {
      const r = hypot(x, z), n = ridged(x * 0.0011 + 5, z * 0.0011 + 2, 6, 5), e = fbm(x * 0.02, z * 0.02, 4) - 0.5;
      const wx = (fbm(x * 0.012 + 9, z * 0.012, 4) - 0.5) * 46, wz = (fbm(x * 0.012, z * 0.012 + 5, 4) - 0.5) * 46, crag = 0.84 + 0.3 * ridged(x * 0.009, z * 0.009, 4, 3);
      const huayna = 640 / (1 + (hypot((x - 34 + wx) * 1.15, z + 470 + wz) / 112) ** 1.7) * crag, small = 330 / (1 + (hypot(x + 105 + wx, z + 380 + wz) / 62) ** 1.8) * crag;
      const south = 420 * smooth(60, 620, z) * Math.exp(-((x / 230) ** 2));
      return -430 + smooth(430, 2100, r) * n * 900 + huayna + small + south + e * 26 * smooth(70, 160, r) + (ridged(x * 0.009, z * 0.009, 4) - 0.5) * 60 * smooth(90, 260, r);
    };
    const top = (x, z) => { // the inhabited saddle and the slopes falling from it
      const e = max(0, abs(x + 1) - 47), n = max(0, -72 - z), s = max(0, z - 80);
      const rough = (fbm(x * 0.05, z * 0.05, 4) - 0.5);
      const pad = smooth(8, 5.2, abs(x + 24)) * smooth(5.4, 3.6, abs(z - 84.5)); // level ground for the watchman's hut
      return level(x, z) + s * 0.42 * (1 - pad) - (e * 1.15 + e * e * 0.004) * (1 + rough * 0.5) - n * 0.55 + rough * 16 * smooth(0, 30, max(e, n, s * 0.6));
    };
    const land = (x, z) => { const m = mountains(x, z), t = top(x, z); return max(abs(x) > 420 || z < -420 ? -1e9 : t, m); };
    const lower = (x, z) => { const k = 1.15; let m = land(x, z); if (abs(x) < 50 && z > -72 && z < 98) for (const [a, b] of [[k, 0], [-k, 0], [0, -k], [0, k], [k, k], [k, -k], [-k, k], [-k, -k]]) m = min(m, land(x + a, z + b)); return m; };
    w.terrain({
      extent: 5200, core: 190, n: 400, height: land, mesh: lower,
      paint: (x, z) => [abs(x) < 46 && z > -70 && z < 90 && noise(x * 0.17, z * 0.17) > 0.7 ? 0.6 : 0],
      layers: { base: { pat: 'turf', a: '#3f5626', b: '#7d9144', size: 7 }, rock: { pat: 'rock', a: '#4c5040', b: '#97937f', size: 22 }, path: { pat: 'soil', a: '#6b5c3f', b: '#a3936a', size: 5 } }, slope: [0.2, 0.47],
    });

    // --- terrace walls ---
    for (let k = 0; k < FARM.n; k++) for (let x = -47; x < 47; x += 3) {
      const z = (q) => FARM.z0 + bend(q) + k * FARM.d, xm = x + 1.5, r = -Math.atan2(z(x + 3) - z(x), 3);
      if (abs(xm + 9) < 1.6) continue; // stairway
      w.at(xm, k * FARM.h - 0.6, z(xm), r, () => { w.box(stone, 3.12, FARM.h + 0.66 + noise(xm, k) * 0.12, 0.5, 0, 0, 0.23); w.box(sod, 3.14, 1, 1.2, 0, FARM.h - 0.42, 0.95, 0, false); });
    }
    for (let k = 0; k < FARM.n; k++) { const z = FARM.z0 + bend(-9) + k * FARM.d; w.stairs(fine, 2.9, 0.4, 0.42, 6, -9, k * FARM.h, z - 6 * 0.42 + 0.02, PI); w.box(stone, 3.1, FARM.h + 0.5, 1.6, -9, k * FARM.h - 0.5, z + 0.8, 0, false); }
    const gaps = [-20, 3];
    const side = (o, s) => { for (let k = 0; k < o.n; k++) {
      const x = o.x0 + s * k * o.d; let z = -66;
      for (const g of [...gaps, 42]) { const e = min(g - 1.4, 40); w.box(stone, 0.5, o.h + 0.7, e - z, x + s * 0.24, k * o.h - 0.6, (e + z) / 2); w.box(sod, 1.2, 1, e - z, x + s * 0.95, (k + 1) * o.h - 1.02, (e + z) / 2, 0, false); z = g + 1.4; }
      for (const g of gaps) { w.stairs(fine, 2.7, o.h / 6, 0.42, 6, x - s * 6 * 0.42, k * o.h, g, s > 0 ? -PI / 2 : PI / 2); w.box(stone, 1.6, o.h + 0.5, 2.8, x + s * 0.8, k * o.h - 0.5, g, 0, false); }
      w.box(stone, o.d + (k === o.n - 1 ? 14 : 0), o.h + 0.7, 1.4, x + s * (o.d / 2 + (k === o.n - 1 ? 7 : 0)), k * o.h - 0.65, -65.3, 0, false);
    } };
    side(WEST, -1); side(EAST, 1);

    // --- houses: battered walls, trapezoid doors, steep gables ---
    const build = (x, z, wd, d, face, roofed) => {
      homes.push({ x, z, w: abs(sin(face)) > 0.5 ? d : wd, d: abs(sin(face)) > 0.5 ? wd : d });
      const h = 2.7 + noise(x, z) * 0.4, gone = noise(x * 3, z) * 0.5;
      w.at(x, level(x, z) - 0.05, z, face, () => {
        const m = noise(x * 0.3, z * 0.3) > 0.6 ? fine : stone, slot = (q) => ({ x: q, w: 0.62, top: 0.5, y0: 1.15, h: 0.8, type: 'flat' });
        w.wall(m, wd, h, 0.7, [{ x: 0, w: 1.3, top: 1.05, y0: 0, h: 2.05, type: 'flat' }, slot(-wd * 0.32), slot(wd * 0.32)], 0, 0, d / 2 - 0.35);
        w.wall(m, wd, h, 0.7, [slot(-wd * 0.25), slot(0), slot(wd * 0.25)], 0, 0, -d / 2 + 0.35);
        for (const s of [-1, 1]) { w.ext(m, [[-d / 2, 0], [d / 2, 0], [d / 2, h], [0.35, h + 2.1 - (roofed ? 0 : gone * s)], [-0.35, h + 2.1 - (roofed ? 0 : gone * s)], [-d / 2, h]], 0.7, s * (wd / 2 - 0.35), 0, 0, PI / 2); w.solid(0.7, h, d, s * (wd / 2 - 0.35), 0, 0); for (let i = 0; i < 4; i++) w.solid(0.7, 0.53, d * (1 - i / 4), s * (wd / 2 - 0.35), h + i * 0.525, 0); }
        if (roofed) for (const s of [-1, 1]) { const a = Math.atan2(2.1, d / 2 - 0.35), g = new THREE.BoxGeometry(wd + 1, 0.42, (d / 2 + 0.7) / Math.cos(a)); g.rotateX(s * a); w.add(thatch, g, 0, h + 1.12, s * (d / 4 + 0.12));
          const run = (d / 2 + 0.7) / 5, t = 0.21 / Math.cos(a), k = Math.tan(a); for (let i = 0; i < 5; i++) w.solid(wd + 1, 2 * t + run * k, run, 0, h + 1.12 + (1.5 - i) * run * k - t, s * (d / 4 + 0.12 + (i - 2) * run)); } // the eave hangs just above head height
      });
    };
    for (let k = 0; k < 2; k++) for (const z of [-60, -49, -40, -31, -11, 11]) build(EAST.x0 + 5.6 + k * EAST.d, z, 6.4 + noise(z, k) * 1.2, 5, -PI / 2, (z === -49 && k) || (z === -11 && !k) || z === 11);
    for (let k = 0; k < 2; k++) for (const z of [-59, -48, -11]) build(WEST.x0 - 5.4 - k * WEST.d, z, 6.6, 4.8, PI / 2, z === -11 && k === 0);
    for (const z of [-56, -45, -34, -8, 8]) build(41.5, z, 6, 5, -PI / 2, z === -34 || z === 8);

    // Temple of the Three Windows, Temple of the Sun, watchman's hut
    w.at(-21, level(-21, -34), -34, PI / 2, () => {
      w.wall(fine, 11, 3.6, 0.9, [-3.2, 0, 3.2].map((x) => ({ x, w: 1.35, top: 1.1, y0: 1.0, h: 1.5, type: 'flat' })), 0, 0, -2.5);
      for (const s of [-1, 1]) w.box(fine, 0.9, 3, 5, s * 5.1, 0, 0); w.box(granite, 0.5, 2.2, 0.5, 0, 0, 1.6);
    });
    w.at(-30.5, level(-30.5, 11), 11.5, 0, () => { for (let i = 0; i < 13; i++) { const a = -0.3 + i * 0.29; w.at(Math.cos(a) * 3.6, 0, -sin(a) * 3.6, a + PI / 2, () => w.wall(fine, 1.16, 3.7, 0.8, i % 5 === 3 ? [{ x: 0, w: 0.6, top: 0.5, y0: 1.4, h: 0.9, type: 'flat' }] : [], 0, 0, 0)); } });
    homes.push({ x: -30.5, z: 11, w: 9, d: 9 });
    build(-24, 84.5, 8, 5, PI, true);

    // Intihuatana
    const y = level(-39, -34);
    const carve = sculpt((x, q, z) => {
      let d = sd.box(x, q - 0.35, z, 2.4, 0.45, 1.8, 0.12);
      d = min(d, sd.box(x + 0.3, q - 0.9, z - 0.1, 1.5, 0.35, 1.2, 0.08)); d = min(d, sd.box(x - 0.1 - (q - 1.2) * 0.12, q - 1.75, z, 0.34 - (q - 1.2) * 0.05, 0.85, 0.3, 0.05));
      return d + (fbm(x * 2 + 5, z * 2 + q * 1.7, 4) - 0.5) * 0.14;
    }, [-2.8, -0.3, -2.2], [2.8, 2.9, 2.2], 0.09);
    w.add(granite, carve, -39.5, y, -36); w.solid(4.6, 1.2, 3.4, -39.5, y, -36); w.solid(1, 2.6, 0.9, -39.4, y, -36);
    homes.push({ x: -39.5, z: -36, w: 6, d: 5 });

    // --- life around the ruins ---
    w.grass({ size: 230, center: [0, 15], h: 0.2, count: 95000, patch: 66, a: '#4f6d2a', b: '#8fa34d', cover: (x, z) => (abs(x) < 95 && land(x, z) - lower(x, z) < 0.5 && !house(x, z) ? 0.95 : land(x, z) - lower(x, z) < 0.5 ? 0.4 : 0) });
    const wild = (x, z) => (abs(x + 1) > 50 || z < -74 || z > 92) && z < 200;
    w.trees('jungle', w.scatter(1500, 330, (x, z) => wild(x, z) && noise(x * 0.03, z * 0.03) > 0.3 && !(z > 60 && abs(x) < 40 && z < 130), [0.55, 1.0], 52), { solid: false, cards: 44 });
    w.trees('bush', w.scatter(900, 170, (x, z) => wild(x, z), [0.7, 1.8], 48), { solid: false, cards: 22 });
    w.trees('broad', [{ x: 2, z: -26, s: 0.9 }]);
    w.rocks(granite, w.scatter(70, 110, (x, z) => !house(x, z) && abs(x + 9) > 4 && abs(x + 1) < 46 && z > -64 && z < 84 && land(x, z) - lower(x, z) < 0.5 && !gaps.some((g) => abs(z - g) < 4), [0.15, 0.8]), 2, '#8b887e');
    w.plants('fern_02', w.scatter(260, 74, (x, z) => abs(x + 1) < 45 && z > -62 && z < 92 && abs(x + 9) > 2.4 && !house(x, z) && noise(x * 0.13, z * 0.13) > 0.52 && land(x, z) - lower(x, z) < 0.5 && !gaps.some((g) => abs(z - g) < 2.5), [0.7, 1.3]), '#c9d6a0');
    clouds(w, 70, (R) => { const a = R() * 2 * PI, r = 190 + R() * 850; return [Math.cos(a) * r, -170 + R() * 130, Math.sin(a) * r, 130 + R() * 190]; });
    w.allowed = (x, z) => x > -45 && x < 46 && z > -64 && z < 96;
  },
};

/* Soft drifting cloud billboards */
export function clouds(w, n, place, opacity = 0.42) {
  const N = 128, d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i / N) * 2 - 1, y = (j / N) * 2 - 1, r = hypot(x, y * 1.5), a = smooth(1, 0.15, r + (fbm(i * 0.045, j * 0.07, 5) - 0.5) * 1.1) * smooth(1, 0.8, max(abs(x), abs(y))); d.set([255, 255, 255, a * 255], (j * N + i) * 4); }
  const map = new THREE.DataTexture(d, N, N); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  for (let i = 0; i < n; i++) {
    const [x, y, z, s] = place(w.R), m = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: '#eef2f5', opacity: opacity * (0.6 + w.R() * 0.6), depthWrite: false, transparent: true, rotation: (w.R() - 0.5) * 0.3 }));
    m.position.set(x, y, z); m.scale.set(s * 1.8, s * 0.7, 1); m.renderOrder = 2; w.scene.add(m);
    const sp = 1 + w.R() * 2; w.ticks.push((dt) => { m.position.x += dt * sp; if (m.position.x > 1300) m.position.x = -1300; });
  }
}

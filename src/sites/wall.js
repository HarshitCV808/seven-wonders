import * as THREE from 'three';
import { surface } from '../shading.js';
import { ROCKS } from '../models.js';
import { fbm, noise, smooth, lerp } from '../world.js';
import { ridged } from '../noise.js';

const TOWERS = [-168, -88, -8, 78, 160], { sin, cos, abs, atan2 } = Math;
const far = (x) => smooth(200, 420, abs(x));
const raw = (x) => 60 + 15 * sin(x * 0.019 + 0.9) + 6 * sin(x * 0.043 + 2) + far(x) * (46 * sin(x * 0.011 + 1) + 40);
const top = (x) => { for (const t of TOWERS) { const k = smooth(16, 6, abs(x - t)); if (k) return lerp(raw(x), raw(t), k); } return raw(x); }; // level at towers
const mid = (x) => 24 * sin(x * 0.02) + 9 * sin(x * 0.047 + 1) + far(x) * 150 * sin(x * 0.0065);
const yaw = (x) => -atan2(mid(x + 0.5) - mid(x - 0.5), 1);
const across = (x, z) => (z - mid(x)) * cos(yaw(x));

export default {
  id: 'wall', name: 'Great Wall', place: 'Mutianyu, China', at: [40.432, 116.57], when: 'Late afternoon, October', ink: '#8a5a1c',
  sun: [32, 21], sunColor: '#ffc58a', sunI: 5, exposure: 0.62, shadowR: 215, shadowC: [0, 0],
  sky: { zenith: '#4c76ab', fog: '#c9c3bd', fogSun: '#ffc78c', bounce: '#6a5a3e', clouds: 0.5, cloudLit: '#fff0dc', cloudDark: '#9a9cab' },
  haze: 0.0019, hazeK: 0.013, hazeY: 45, spawn: [-196, mid(-196), -Math.PI / 2],
  models: [...ROCKS, 'shrub_03', 'shrub_04'],
  relics: [
    { at: [-88, mid(-88) + 2.9, raw(-88)], clue: 'Follow the wall uphill and look in the corners of the second watchtower.', title: 'Longer than you think', text: 'A 2012 survey measured every wall, trench and natural barrier from all dynasties. The total came to 21,196 km, more than half the distance around the Earth.' },
    { at: [34, mid(34) + 1.8, raw(34)], clue: 'Between the third and fourth towers, search along the low inner parapet.', title: 'Held together with rice', text: 'Ming builders mixed sticky rice soup into their lime mortar. The starch made it tougher and more water-resistant, and much of it still holds today.' },
    { at: [166, mid(166) - 1.6, raw(160)], clue: 'Walk to the far end, beyond the last watchtower\'s doorway.', title: 'The moon myth', text: 'You cannot see the wall from the Moon. Even from low orbit it is hard to pick out, because it is only a few metres wide and close in colour to the hills.' },
  ],

  build(w) {
    const brick = surface({ pat: 'brick', a: '#6d6459', b: '#a89b87', size: 2.4, bump: 1, rough: 0.92, wall: true, stain: 0.5 });
    const stone = surface({ pat: 'worn', a: '#756c60', b: '#a89d8c', size: 4, bump: 1.1, rough: 0.92, wall: true, stain: 0.5 });
    const inner = surface({ pat: 'brick', a: '#3f3831', b: '#6b6155', size: 2.4, bump: 1, wall: true });
    const wood = surface({ pat: 'thatch', a: '#3a2417', b: '#6d4630', size: 2 });
    const tile = surface({ pat: 'brick', a: '#33373a', b: '#5e6463', size: 3 });

    const land = (x, z) => {
      const d = across(x, z), a = abs(d), n = fbm(x * 0.012 + 3, z * 0.012, 5) - 0.5;
      const near = top(x) - 6.6 - Math.max(0, a - 5) * (0.42 + n * 0.5) + n * 14 * smooth(4, 40, a) + (fbm(x * 0.11, z * 0.11, 3) - 0.5) * 2 * smooth(3, 8, a);
      const big = ridged(x * 0.0019 + 9, z * 0.0019 + 4, 6, 3) * 330 - 175 + smooth(500, 1500, a) * 90;
      return lerp(near, big, smooth(70, 420, a));
    };
    w.terrain({
      extent: 4200, core: 200, n: 360, height: land,
      layers: { base: { pat: 'soil', a: '#4f3f1e', b: '#96682c', size: 9 }, rock: { pat: 'rock', a: '#5b5348', b: '#9a8e7b', size: 14 }, path: { pat: 'soil', a: '#5b4a30', b: '#8d7650', size: 5 } }, slope: [0.5, 0.66],
    });

    // The wall: half-metre slices, so steep ground becomes a staircase on its own.
    const inTower = (x) => TOWERS.some((t) => abs(x - t) < 5);
    const slice = (x, len, walk) => {
      const y = top(x), r = yaw(x), l = (len / cos(r)) * 1.03;
      w.at(x, 0, mid(x), r, () => {
        w.box(brick, l, 8.4, 6, 0, y - 8.4, 0, 0, walk);
        w.box(stone, l, 6, 6.5, 0, y - 11.4, 0, 0, false);
        if (inTower(x)) return;
        w.box(brick, l, 0.95, 0.5, 0, y - 0.05, 2.72, 0, walk); w.box(brick, l, 0.85, 0.5, 0, y - 0.05, -2.72, 0, false); if (walk) w.solid(l, 2.05, 0.66, 0, y - 0.05, -2.725); // the gaps between merlons are narrower than a person
        w.box(stone, l, 0.12, 0.62, 0, y + 0.9, 2.72, 0, false); w.box(stone, l, 0.16, 6.3, 0, y - 0.55, 0, 0, false);
      });
    };
    for (let x = -210; x < 210; x += 0.5) slice(x + 0.25, 0.5, true);
    for (let x = 210; x < 1100; x += 3) for (const s of [-1, 1]) slice(s * (x + 1.5), 3, false);
    for (let x = -1000; x < 1000; x += 2.3) if (!inTower(x)) w.at(x, 0, mid(x), yaw(x), () => {
      const y = Math.min(top(x - 0.7), top(x + 0.7));
      w.box(brick, 1.55, 1.95, 0.5, 0, y - 0.1, -2.725, 0, false); if (abs(x) < 210) w.solid(1.7, 2.07, 0.66, 0, y - 0.1, -2.725); w.box(stone, 1.7, 0.12, 0.64, 0, y + 1.85, -2.725, 0, false);
    });

    const tower = (t, hut) => w.at(t, top(t), mid(t), yaw(t), () => {
      const win = [-3.1, 0, 3.1].map((x) => ({ x, w: 1.05, y0: 1.1, h: 1.1 }));
      w.box(stone, 11, 9, 11, 0, -13, 0); w.box(brick, 10.6, 5, 10.6, 0, -4.95, 0);
      for (const s of [-1, 1]) {
        w.wall(brick, 10.6, 5, 1.3, win, 0, 0, s * 4.65, 0);
        w.wall(brick, 8, 5, 1.3, [{ x: 0, w: 1.9, y0: 0, h: 1.9 }, { x: -2.9, w: 0.95, y0: 1.1, h: 1.1 }, { x: 2.9, w: 0.95, y0: 1.1, h: 1.1 }], s * 4.65, 0, 0, Math.PI / 2);
        for (const q of [-1, 1]) w.box(inner, 1.7, 4.2, 1.7, s * 1.95, 0, q * 1.95);
        for (let i = -4; i <= 4; i++) for (const r of [0, Math.PI / 2]) w.at(0, 5.3, 0, r, () => { w.box(brick, 0.85, 1.7, 0.45, i * 1.22, 0, s * 5.25, 0, false); });
        w.box(brick, 11, 0.8, 0.45, 0, 5.3, s * 5.25, 0, false); w.box(brick, 0.45, 0.8, 11, s * 5.25, 5.3, 0, 0, false);
      }
      w.box(inner, 8.2, 0.9, 8.2, 0, 4.1, 0, 0, false); w.box(stone, 11.1, 0.32, 11.1, 0, 5, 0, 0, false);
      if (hut) { // guard house on the roof
        for (const s of [-1, 1]) { w.wall(brick, 5.4, 2.7, 0.4, [{ x: 0, w: 1.2, y0: 0, h: 1.5 }, { x: -1.7, w: 0.8, y0: 0.9, h: 0.7 }, { x: 1.7, w: 0.8, y0: 0.9, h: 0.7 }], 0, 5.3, s * 1.8, 0, false); w.ext(brick, [[-2, 0], [2, 0], [2, 2.7], [0, 4.1], [-2, 2.7]], 0.4, s * 2.7, 5.3, 0, Math.PI / 2); }
        for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(6.6, 0.22, 3.1); g.rotateX(s * 0.6); w.add(tile, g, 0, 8.65, s * 1.2); }
        w.box(tile, 6.8, 0.4, 0.4, 0, 9.45, 0, 0, false); w.box(wood, 5.4, 0.3, 0.3, 0, 7.8, 2.1, 0, false);
      }
    });
    TOWERS.forEach((t, i) => tower(t, i % 2 === 0));
    for (const t of [-820, -640, -470, -330, 300, 430, 580, 760, 940]) tower(t, true);

    const autumn = ['#a8542a', '#c07a2c', '#c99a3a', '#7d7a35', '#5e6b33', '#8f4426', '#b58a35'];
    const free = (x, z) => abs(across(x, z)) > 8.5 && !TOWERS.some((t) => Math.hypot(x - t, z - mid(t)) < 11);
    const near = w.scatter(2600, 250, (x, z) => free(x, z) && abs(across(x, z)) < 80 && noise(x * 0.05, z * 0.05) > 0.15, [0.75, 1.25]);
    near.forEach((t) => { t.c = autumn[Math.floor(w.R() * 7)]; });
    w.trees('broad', near.filter((_, i) => i % 4), { solid: false, cards: 54 });
    w.trees('pine', near.filter((_, i) => i % 4 === 0).map((t) => ({ ...t, c: '#3f5230' })), { solid: false, cards: 64 });
    const wide = w.scatter(15000, 900, (x, z) => abs(across(x, z)) > 14 && noise(x * 0.02, z * 0.02) > 0.12, [1.1, 2], 150); wide.forEach((t) => { t.c = autumn[Math.floor(w.R() * 7)]; });
    w.trees('broad', wide, { solid: false, cards: 16 });
    w.trees('bush', w.scatter(1600, 230, (x, z) => abs(across(x, z)) > 4.6 && abs(across(x, z)) < 22 && !TOWERS.some((t) => Math.hypot(x - t, z - mid(t)) < 8), [0.6, 1.5]).map((t) => ({ ...t, c: autumn[Math.floor(w.R() * 7)] })), { solid: false, cards: 20 });
    w.rocks(surface({ pat: 'rock', a: '#5b5348', b: '#a1957f', size: 5, bump: 1.3 }), w.scatter(260, 240, (x, z) => abs(across(x, z)) > 6 && abs(across(x, z)) < 60, [0.5, 2.6]), 1, '#8a7e6c');
    const low = w.scatter(520, 205, (x, z) => abs(across(x, z)) > 3.8 && abs(across(x, z)) < 13, [1.1, 2.2]); w.plants('shrub_03', low.slice(0, 280), '#d9b06a'); w.plants('shrub_04', low.slice(280), '#d0a868');
    w.allowed = (x, z) => {
      if (abs(x) > 202) return false;
      for (const t of TOWERS) { const c = cos(yaw(t)), s = sin(yaw(t)), a = x - t, b = z - mid(t), l = abs(a * c - b * s), d = abs(a * s + b * c); if (l < 6.4 && d < 6.4) return d < (l < 4.1 ? 4.1 : 2.7); }
      return abs(across(x, z)) < 2.9;
    }; // no hopping the parapet: there is no way back up
  },
};

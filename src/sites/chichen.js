import * as THREE from 'three';
import { surface } from '../shading.js';
import { ROCKS } from '../models.js';
import { fbm, noise, hash, smooth, sculpt, sd } from '../world.js';

const { abs, PI, hypot, sin, cos, min, max } = Math, TIER = 24 / 9, BASE = 27.65, IN = 2.0;
export default {
  id: 'chichen', name: 'Chichén Itzá', place: 'Yucatán, Mexico', at: [20.684, -88.568], when: 'Mid-afternoon', ink: '#1f6f6b',
  sun: [62, 40], sunColor: '#fff1d8', sunI: 5, exposure: 0.6, shadowR: 150, shadowC: [0, 0],
  sky: { zenith: '#2c6cb8', fog: '#c4d3dc', fogSun: '#fff0d8', bounce: '#7d8354', clouds: 0.52, cloudDark: '#94a3b5' },
  haze: 0.0012, spawn: [-12, 104, -0.12],
  models: [...ROCKS, 'fern_02', 'shrub_04'],
  relics: [
    { at: [101, -18], clue: 'Facing the pyramid from the start, the Great Ball Court is to your right. Look beneath the stone ring on its near wall.', title: 'A game with stone rings', text: 'This is the largest ball court in ancient Mesoamerica. Players had to keep a solid rubber ball in the air, and could score through rings set about 6 m up.' },
    { at: [-66, 4], clue: 'Go left from the start and get lost among the hundreds of columns in front of the warriors\' temple.', title: 'A serpent made of shadow', text: 'Around each equinox, the late sun throws a zigzag shadow down the north stairway. It joins the stone head at the bottom, and a snake seems to slither to the ground.' },
    { at: [0, -8, 24], clue: 'Climb all 91 steps of El Castillo and walk around the temple to its rear side.', title: 'A calendar you can climb', text: 'Four stairways of 91 steps plus the top platform make 365, one for each day of the year. Clap at the foot of the stairs and the echo chirps like a quetzal bird.' },
  ],

  build(w) {
    const lime = surface({ pat: 'worn', a: '#8b8472', b: '#cfc8b4', size: 5, bump: 1.15, rough: 0.93, wall: true, stain: 0.65, cavity: 0.55 });
    const step = surface({ pat: 'worn', a: '#938b79', b: '#d3ccb8', size: 4, bump: 0.8, rough: 0.93, wall: true, stain: 0.4 });
    const smoothStone = surface({ pat: 'plaster', a: '#9d9583', b: '#d0c8b4', size: 4, bump: 0.8, rough: 0.9, stain: 0.5 });
    const gloom = surface({ pat: 'plaster', a: '#2b2620', b: '#4a4236', size: 4 });
    const pathy = (x, z) => abs(x) < 34 && abs(z) < 38 || (abs(x + 4 + z * 0.05) < 3.5 && z > 30) || (abs(z - 3) < 3 && abs(x) < 90);
    w.terrain({
      extent: 3500, core: 170, height: (x, z) => (fbm(x * 0.03, z * 0.03, 3) - 0.5) * 0.7 * smooth(34, 60, max(abs(x), abs(z))) + smooth(170, 700, hypot(x, z)) * 8 * fbm(x * 0.006, z * 0.006, 3),
      paint: (x, z) => [pathy(x, z) ? 0.9 : noise(x * 0.07, z * 0.07) * 0.75 * (noise(x * 0.3, z * 0.3) > 0.5 ? 1 : 0.5)],
      layers: { base: { pat: 'turf', a: '#516428', b: '#96994c', size: 6 }, rock: { pat: 'worn', a: '#8b8472', b: '#cfc8b4', size: 6 }, path: { pat: 'soil', a: '#9a8c6a', b: '#d2c6a0', size: 6 } },
    });
    w.grass({ size: 300, h: 0.16, count: 90000, patch: 70, a: '#627530', b: '#a5a658', cover: (x, z) => (max(abs(x), abs(z)) < 29 || pathy(x, z) ? 0 : 0.9 - noise(x * 0.07, z * 0.07) * 0.6) });

    // --- El Castillo ---
    for (let t = 0; t < 9; t++) {
      const h = BASE - t * IN, y = t * TIER; w.box(lime, h * 2, TIER, h * 2, 0, y, 0);
      for (let k = 0; k < 4; k++) w.at(0, y, 0, k * PI / 2, () => { // raised panels between the stairs and corners
        w.box(step, h * 2 + 0.3, 0.3, 0.3, 0, TIER - 0.3, h + 0.03, 0, false); w.box(step, h * 2 + 0.2, 0.22, 0.2, 0, 0, h + 0.03, 0, false);
        const n = max(2, Math.round((h - 5.6) / 2.4)), wd = (h - 5.8) / n;
        for (const s of [-1, 1]) for (let i = 0; i < n; i++) w.box(step, wd * 0.62, TIER * (i % 2 ? 0.62 : 0.72), 0.26, s * (5.8 + (i + 0.5) * wd), 0.24, h + 0.05, 0, false);
      });
    }
    const TOP = BASE - 8 * IN + 0.7, FOOT = TOP + 24;
    for (let k = 0; k < 4; k++) w.at(0, 0, 0, k * PI / 2, () => {
      w.stairs(step, 7.6, 24 / 91, 24 / 91, 91, 0, 0, FOOT); w.box(step, 7.6, 24, 1, 0, 0, TOP - 0.45);
      for (const s of [-1, 1]) {
        w.ext(smoothStone, [[0, 0], [FOOT + 1.2, 0], [FOOT + 1.2, 0.7], [TOP - 0.2, 24.6], [0, 24.6]].map(([a, b]) => [-a, b]), 1.0, s * 4.3, 0, 0, PI / 2);
        w.slope(1.0, s * 4.3, 0, FOOT + 1.2, 0.7, TOP - 0.2, 24.6); w.solid(1.0, 24.6, 1, s * 4.3, 0, TOP - 0.7);
      }
    });
    w.at(0, 24, 0, 0, () => {
      for (let k = 0; k < 4; k++) w.at(0, 0, 0, k * PI / 2, () => { // outer walls
        const o = k ? [{ x: 0, w: 1.7, y0: 0, h: 2.9, type: 'flat' }] : [{ x: 0, w: 6, y0: 0, h: 3.1, type: 'flat' }], q = k % 2;
        w.wall(lime, q ? 11 : 13, 5.6, 1.2, o, 0, 0, q ? 5.9 : 5.0);
        w.box(smoothStone, (q ? 11 : 13) + 0.5, 0.45, 0.4, 0, 3.5, (q ? 6.5 : 5.6) + 0.1, 0, false); w.box(smoothStone, (q ? 11 : 13) + 0.5, 0.45, 0.4, 0, 5.2, (q ? 6.5 : 5.6) + 0.1, 0, false);
        for (const x of [-3.6, 0, 3.6]) if (k || x) w.box(smoothStone, 1.3, 0.9, 0.35, x, 4.15, (q ? 6.5 : 5.6) + 0.08, 0, false);
      });
      w.box(lime, 13.2, 0.8, 11.4, 0, 5.5, 0, 0, false); w.box(lime, 7.4, 5.4, 4.6, 0, 0, -0.6);
      for (const s of [-1, 1]) w.cyl(smoothStone, 0.5, 0.5, 3.1, s * 1.1, 0, 5.0, 18);
      for (let i = -6; i <= 6; i++) for (const s of [-1, 1]) w.box(smoothStone, 0.5, 0.75, 0.4, i, 6.3, s * 5.3, 0, false);
    });
    // plumed serpents at the foot of the north stairs
    const snake = sculpt((x, y, z) => {
      let d = sd.join(sd.egg(x, y - 1.05, z - 0.2, 0.62, 0.62, 1.1), sd.box(x, y - 1.35, z - 1.25, 0.46, 0.2, 0.75, 0.16), 0.3); // skull and snout
      d = min(d, sd.join(sd.box(x, y - 0.42, z - 1.15, 0.44, 0.16, 0.85, 0.14), sd.box(x, y - 0.5, z, 0.5, 0.45, 0.6, 0.2), 0.3)); // jaw
      d = min(d, sd.capsule(x, y, z, [0, 0.6, 0.8], [0, 0.34, 2.35], 0.2, 0.1)); // tongue
      for (const s of [-1, 1]) { d = sd.join(d, sd.ball(x - s * 0.46, y - 1.5, z - 0.55, 0.2), 0.06); d = min(d, sd.capsule(x, y, z, [s * 0.3, 1.2, 1.8], [s * 0.3, 0.72, 1.86], 0.1, 0.03)); d = sd.join(d, sd.capsule(x, y, z, [s * 0.4, 1.75, 0.3], [s * 0.5, 2.05, -0.5], 0.13, 0.08), 0.1); }
      return d + 0.05 * sin(z * 9 - abs(x) * 5) * smooth(0.5, -0.3, z);
    }, [-1.1, -0.2, -1.3], [1.1, 2.4, 2.7], 0.06);
    for (const s of [-1, 1]) { w.add(smoothStone, snake.clone(), s * 4.3, 0, FOOT + 1.2); w.solid(1.3, 1.9, 3.2, s * 4.3, 0, FOOT + 2.2); }

    // --- Great Ball Court ---
    for (const s of [-1, 1]) w.at(112 + s * 19, 0, -8, 0, () => {
      w.box(lime, 7, 8, 78, 0, 0, 0); w.box(step, 7.5, 0.5, 78.4, 0, 7.8, 0, 0, false); w.box(smoothStone, 2, 1.5, 78, -s * 4.4, 0, 0); w.box(step, 2.2, 0.2, 78.2, -s * 4.4, 1.5, 0, 0, false);
      const g = new THREE.TorusGeometry(0.52, 0.22, 12, 28); g.rotateX(PI / 2 * 0); w.add(smoothStone, g, -s * 4.3, 6.2, 0); w.box(smoothStone, 0.9, 0.5, 0.35, -s * 3.6, 6, 0, 0, false);
      for (let z = -36; z < 38; z += 4) w.box(step, 0.2, 1.0, 2.6, -s * 5.45, 0.25, z, 0, false);
      if (s > 0) { w.stairs(step, 5, 0.32, 0.36, 25, 3.4 + 9, 0, -26, PI / 2); w.at(0, 8, 24, 0, () => { w.wall(lime, 10, 4.6, 0.8, [{ x: 0, w: 5, y0: 0, h: 2.6, type: 'flat' }], 3, 0, 0, PI / 2); w.box(lime, 5.6, 4.6, 9.8, 0, 0, 0); w.box(step, 7.6, 0.6, 10.6, 0.4, 4.6, 0, 0, false); }); }
    });
    for (const s of [-1, 1]) w.at(112, 0, -8 + s * 54, s > 0 ? PI : 0, () => { w.box(lime, 24, 2.4, 9, 0, 0, 0); w.stairs(step, 9, 0.3, 0.4, 8, 0, 0, 4.5 + 3.2); w.wall(lime, 14, 4.6, 0.9, [-4, 0, 4].map((x) => ({ x, w: 2.2, y0: 0, h: 2.8, type: 'flat' })), 0, 2.4, 1.5); w.box(lime, 14, 4.6, 4, 0, 2.4, -1.5); w.box(step, 14.8, 0.6, 7, 0, 7, -0.4, 0, false); });

    // --- Temple of the Warriors and the thousand columns ---
    w.at(-100, 0, 6, PI / 2, () => {
      for (let i = 0; i < 4; i++) { w.box(lime, 40 - i * 3.4, 2.9, 34 - i * 3.4, 0, i * 2.9, 0); w.box(step, 40 - i * 3.4 + 0.5, 0.35, 34 - i * 3.4 + 0.5, 0, i * 2.9 + 2.5, 0, 0, false); w.box(smoothStone, 40.1 - i * 3.4, 0.9, 34.12 - i * 3.4, 0, i * 2.9 + 1.0, 0, 0, false); }
      w.stairs(step, 7, 0.29, 0.29, 40, 0, 0, 11.9 + 11.6); for (const s of [-1, 1]) w.ext(smoothStone, [[-11.9, 0], [-24.2, 0], [-24.2, 0.6], [-11.9, 12.2]], 0.9, s * 3.95, 0, 0, PI / 2), w.slope(0.9, s * 3.95, 0, 24.2, 0.6, 11.9, 12.2);
      w.at(0, 11.6, -2, 0, () => { w.wall(lime, 21, 4.2, 1, [{ x: 0, w: 5, y0: 0, h: 2.9, type: 'flat' }], 0, 0, 7); for (const s of [-1, 1]) { w.box(lime, 1, 4.2, 14, s * 10, 0, 0); w.box(smoothStone, 0.9, 3.4, 0.9, s * 1.4, 0, 8.6); } w.box(lime, 21, 3.4, 1, 0, 0, -7); });
    });
    const col = (x, z, h, sq) => { if (sq) w.box(smoothStone, 0.85, h, 0.85, x, w.height(x, z) - 0.1, z); else w.cyl(smoothStone, 0.44, 0.47, h, x, w.height(x, z) - 0.1, z, 14); if (h > 2.7) w.box(step, 1.15, 0.4, 1.15, x, w.height(x, z) + h - 0.1, z, 0, false); };
    for (let i = 0; i < 4; i++) for (let j = -9; j <= 9; j++) if (abs(j * 2.7) > 5.5 ) col(-72 + i * 3.6, 6 + j * 2.7, 2.2 + hash(i, j, 4) * 1.3, true);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 7; j++) col(-64 - i * 3.7, 38 + j * 3.9, 1.6 + hash(i, j, 9) * 1.9, false);

    // small platform of Venus
    w.at(42, 0, 70, 0.1, () => { w.box(lime, 13, 3.2, 13, 0, 0, 0); w.box(step, 14, 0.5, 14, 0, 2.9, 0); for (let k = 0; k < 4; k++) w.at(0, 0, 0, k * PI / 2, () => { w.stairs(step, 4.4, 0.31, 0.33, 11, 0, 0, 6.5 + 3.63); for (const s of [-1, 1]) w.ext(smoothStone, [[-6.5, 0], [-10.5, 0], [-10.5, 0.4], [-6.8, 3.6], [-6.5, 3.6]], 0.6, s * 2.5, 0, 0, PI / 2), w.slope(0.6, s * 2.5, 0, 10.5, 0.4, 6.8, 3.6); }); });

    // --- forest edge ---
    const clear = (x, z) => ((x - 6) / 146) ** 2 + (z / 122) ** 2 > 1 && !(abs(x - 112) < 32 && abs(z + 8) < 70);
    w.trees('jungle', w.scatter(900, 215, clear, [0.8, 1.35], 100), { cards: 110 });
    w.trees('jungle', w.scatter(7500, 760, () => true, [1.1, 1.8], 200), { solid: false, cards: 26 });
    w.trees('bush', w.scatter(1500, 180, clear, [1, 2.4], 100), { solid: false, cards: 26 });
    w.trees('palm', w.scatter(46, 160, clear, [0.9, 1.25], 105)); w.trees('broad', [{ x: 62, z: 88, s: 1.5 }, { x: -44, z: 78, s: 1.7 }, { x: -58, z: 46, s: 1.4 }, { x: 40, z: -58, s: 1.6 }, { x: -40, z: -70, s: 1.8 }]);
    w.rocks(lime, w.scatter(60, 130, (x, z) => max(abs(x), abs(z)) > 40 && !pathy(x, z), [0.12, 0.6]), 3, '#aba28c');
    w.plants('fern_02', w.scatter(240, 170, (x, z) => ((x - 6) / 138) ** 2 + (z / 114) ** 2 > 1 && !(abs(x - 112) < 32 && abs(z + 8) < 70), [0.9, 1.7], 95), '#c4cf94');
    w.plants('shrub_04', w.scatter(110, 120, (x, z) => max(abs(x), abs(z)) > 34 && !pathy(x, z) && noise(x * 0.15, z * 0.15) > 0.58, [1.2, 2]));
    w.allowed = (x, z) => ((x - 6) / 152) ** 2 + (z / 128) ** 2 < 1 || (abs(x - 112) < 32 && abs(z + 8) < 68);
  },
};

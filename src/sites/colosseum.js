import * as THREE from 'three';
import { surface } from '../shading.js';
import { ROCKS } from '../models.js';
import { fbm, noise, hash, smooth, lerp } from '../world.js';

const { cos, sin, PI, hypot, abs, atan2 } = Math, A = 94, B = 78, N = 80;
// 80 bays of equal arc length, bay 0 centred on +x
const bays = (() => {
  const p = [], M = 7200; let L = 0, last = [A, 0]; const acc = [0];
  for (let i = 1; i <= M; i++) { const t = (i / M) * 2 * PI, q = [A * cos(t), B * sin(t)]; L += hypot(q[0] - last[0], q[1] - last[1]); acc.push(L); last = q; }
  for (let i = 0, k = 0; i < N; i++) { while (acc[k] < (i / N) * L) k++; const t = (k / M) * 2 * PI, l = hypot(B * cos(t), A * sin(t)); p.push({ t, x: A * cos(t), z: B * sin(t), nx: (B * cos(t)) / l, nz: (A * sin(t)) / l }); }
  p.len = L / N; return p;
})();
const inset = (x, z) => { let a = -90, b = 77; for (let i = 0; i < 16; i++) { const d = (a + b) / 2; (x / (A - d)) ** 2 + (z / (B - d)) ** 2 < 1 ? a = d : b = d; } return a; };
const gate = (i) => i % 20 === 0, DECK = -14;

export default {
  id: 'colosseum', name: 'Colosseum', place: 'Rome, Italy', at: [41.89, 12.492], when: 'Golden hour', ink: '#7a5b2e',
  sun: [292, 23], sunColor: '#ffcb94', sunI: 5, exposure: 0.62, shadowR: 140, shadowC: [0, 0],
  sky: { zenith: '#4a78b4', fog: '#d8c6b0', fogSun: '#ffc88f', bounce: '#8a7354', clouds: 0.46, cloudLit: '#ffeedb', cloudDark: '#a79fa8' },
  haze: 0.0016, spawn: [-128, 50, -1.2],
  models: [...ROCKS, 'shrub_03'],
  relics: [
    { at: [73, -26.5], clue: 'Circle the building. This one rests in the ground-floor corridor on the far, eastern side.', title: 'A hundred days of games', text: 'Emperor Titus opened the arena in AD 80 with 100 days of spectacles. It held at least 50,000 people, and numbered arches told each of them which way to enter.' },
    { at: [18, 3.4, -6], clue: 'Reach the arena floor, find the stairs and go down into the maze beneath it.', title: 'The machinery below', text: 'This maze is the hypogeum. Gladiators and animals waited here in the dark until crews turned capstans that raised lifts and trapdoors into the arena.' },
    { at: [-9, -55.5, 18], clue: 'Take the steps at the western end of the arena up into the seats, then follow the rows high on the tall northern side.', title: 'Sailors on the roof', text: 'On hot days a huge awning called the velarium shaded the crowd. Sailors from the imperial fleet are thought to have worked its ropes.' },
  ],

  build(w) {
    const trav = surface({ pat: 'worn', a: '#a08f79', b: '#d8cab2', size: 7, bump: 0.8, rough: 0.9, wall: true, stain: 0.6, cavity: 0.4 });
    const trim = surface({ pat: 'worn', a: '#a39079', b: '#dccdb4', size: 10, bump: 0.7, cavity: 0.4, rough: 0.9, wall: true, stain: 0.55 });
    const brick = surface({ pat: 'brick', a: '#7b4f38', b: '#b9886a', size: 3, bump: 1.1, rough: 0.92, wall: true, stain: 0.6 });
    const dim = surface({ pat: 'brick', a: '#4b3426', b: '#7d5e49', size: 3, bump: 1, wall: true, stain: 0.6 });
    const seat = surface({ pat: 'worn', a: '#86725a', b: '#c4b192', size: 5, bump: 1.4, rough: 0.95, stain: 0.6 });
    const sand = surface({ pat: 'soil', a: '#a98d64', b: '#d9c096', size: 5, bump: 0.7, stain: 0.3 });
    const R = w.R, len = bays.len;

    w.terrain({
      extent: 3500, core: 170, height: (x, z) => {
        const r = hypot(x, z); if (r < 96) { const d = inset(x, z); if (d > 52) return -6; }
        return (fbm(x * 0.02, z * 0.02, 3) - 0.5) * 0.8 * smooth(100, 130, r) + smooth(150, 420, r) * 26 * fbm(x * 0.005 + 2, z * 0.005, 3);
      },
      paint: (x, z) => { const r = hypot(x, z), d = r < 170 ? inset(x, z) : -99; return [d > -24 || (x < -88 && z > 20 && z < 80) ? 1 : noise(x * 0.06, z * 0.06) > 0.62 ? 0.7 : 0]; },
      layers: { base: { pat: 'turf', a: '#5a6330', b: '#98924f', size: 6 }, rock: { pat: 'worn', a: '#86725a', b: '#c4b192', size: 6 }, path: { pat: 'paving', a: '#6d6559', b: '#a89c88', size: 2.6 } },
    });
    w.grass({ size: 300, h: 0.22, a: '#6a7338', b: '#a59d58', cover: (x, z) => { const r = hypot(x, z); return r > 90 && inset(x, z) < -25 && !(x < -86 && z > 18 && z < 82) && noise(x * 0.06, z * 0.06) < 0.6 ? 0.85 : 0; } });

    const north = (i) => i >= 38 && i <= 74; // where the four-storey outer ring survives (-z side)
    const ringAt = (i, d, y, fn) => { const b = bays[i]; w.at(b.x - b.nx * d, y, b.z - b.nz * d, atan2(b.nx, b.nz), fn); };
    const scale = (i, d) => { const b = bays[i], a = A - d, c = B - d; return hypot(a * sin(b.t), c * cos(b.t)) / hypot(A * sin(b.t), B * cos(b.t)); };

    for (let i = 0; i < N; i++) {
      const L = len * 1.012;
      if (north(i)) {
        let y = 0;
        [10.5, 11.8, 11.6].forEach((h, s) => {
          ringAt(i, 0, y, () => {
            w.wall(trav, L, h, 2.5, [{ x: 0, w: 4.25, y0: s ? 1.1 : 0, h: s ? 5.1 : 5 }], 0, 0, -1.25);
            w.wall(trim, 5.3, 8.1, 0.25, [{ x: 0, w: 4.3, y0: s ? 1.15 : 0, h: s ? 5.05 : 5 }], 0, 0, 0.05, 0, false); // archivolt
            w.cyl(trim, 0.48, 0.56, h - 2, -len / 2, 0.7, 0.12, 14); w.box(trim, 1.6, 0.7, 0.9, -len / 2, 0, 0.2); w.box(trim, 1.4, 0.45, 0.85, -len / 2, h - 1.75, 0.2);
            w.box(trim, L, 0.9, 0.7, 0, h - 1.3, 0.1); w.box(trim, L + 0.1, 0.4, 1.5, 0, h - 0.4, 0.15);
            if (s) w.box(trim, 4.3, 1.1, 0.5, 0, 0, -0.7, 0, false);
          });
          y += h;
          w.at(0, 0, 0, 0, () => ringAt(i, 4.2, y - 1.1, () => w.box(dim, L * 0.98, 0.8, 6.4, 0, 0, 0)));
        });
        ringAt(i, 0, y, () => { // attic
          w.wall(trav, L, 14, 2.2, i % 2 ? [{ x: 0, w: 1.5, y0: 3.2, h: 2.1, type: 'flat' }] : [], 0, 0, -1.25);
          w.box(trim, 1.15, 11.6, 0.3, -len / 2, 0.6, 0, 0, false); w.box(trim, L, 0.8, 1.3, 0, 12.9, 0.05, 0, false); w.box(trim, L, 0.5, 0.35, 0, 0, 0.05, 0, false);
          for (const x of [-2, 0, 2]) w.box(trim, 0.6, 0.8, 0.85, x, 8.6, 0.25, 0, false);
          if (!(i % 2)) w.box(trim, 1.7, 1.7, 0.12, 0, 3.6, -0.12, 0, false);
        });
      }
      // second ring: all that is left on the south side
      const k = scale(i, 8), S = L * k * 1.03;
      [10.5, 11].forEach((h, s) => ringAt(i, 8, s * 10.5, () => {
        w.wall(s && !north(i) ? brick : trav, S, h, 2.3, [{ x: 0, w: 3.9, y0: s ? 0.9 : 0, h: s ? 5.2 : 5 }], 0, 0, 0);
        w.box(trim, S, 0.55, 2.9, 0, h - 0.6, 0, 0, false); w.box(trim, 1.1, h - 0.7, 0.35, -S / 2, 0, 1.25, 0, false);
      }));
      const ruin = noise(i * 0.31, 4) * 0.7 + hash(i, 5) * 0.3;
      if (north(i)) ringAt(i, 8, 21.5, () => w.wall(brick, S, 11 + ruin * 5, 1.8, [{ x: 0, w: 2, y0: 2.2, h: 2.6 }], 0, 0, 0));
      else if (ruin > 0.35) ringAt(i, 8, 21.5, () => w.box(brick, S * (0.5 + hash(i, 6) * 0.5), ruin * 3.6, 1.6, 0, 0, 0));
      if (!gate(i)) { // radial vaults behind the corridor
        ringAt(i, 14.5, 0, () => { w.wall(brick, L * scale(i, 14.5) * 1.05, 21, 1.4, [{ x: 0, w: 3, y0: 0.5, h: 4.4 }, { x: 0, w: 2.6, y0: 11.4, h: 4.2 }], 0, 0, 0); w.box(dim, 4, 21, 0.3, 0, 0, -0.9, 0, false); });
      }
      ringAt(i, 11.2, 9.4, () => w.box(dim, L * scale(i, 10), 0.8, 6, 0, 0, 0));

      // seating: 36 rows, continuous and climbable, worn away with age
      if (!gate(i)) for (let r = 0; r < 36; r++) {
        const d = 15 + r * 0.97, y = 21.6 - r * 0.486 - 0.8 * smooth(0.35, 0.8, noise(i * 0.22 + 7, r * 0.16)) * smooth(0, 6, r) * smooth(35, 30, r);
        const wd = L * scale(i, d) * 1.02, brk = hash(i, r, 3) > 0.9 ? 0.1 : 0;
        ringAt(i, d, 0, () => w.box(noise(i * 0.4, r * 0.3) > 0.42 ? seat : brick, wd, y - brk, 1.06, 0, 0, 0));
      }
      if (!gate(i)) ringAt(i, 50, 0, () => { w.box(trim, L * scale(i, 50) * 1.03, 4.2, 1.1, 0, 0, 0); w.box(trim, L * scale(i, 50) * 1.03, 0.3, 1.2, 0, 4.2, 0, 0, false); });
      else for (const y of [10.5]) ringAt(i, 14.8, y, () => w.box(brick, L * scale(i, 14) * 1.02, 4, 1.4, 0, 0, 0));
      // retaining face down to the hypogeum
      ringAt(i, 53.6, -6.2, () => { const l = L * scale(i, 53.6); w.box(brick, l * 1.06, 6.15, 0.7, 0, 0, 0, 0, false); w.solid(l * 1.35, 6.15, 0.7, 0, 0, 0); }); // colliders overlap well, or a body at the seam slides along instead of out
      ringAt(i, 52.2, -0.5, () => w.box(sand, L * scale(i, 52) * 1.04, 0.5, 3.5, 0, 0, 0, 0, false));
    }
    // buttress where the outer ring breaks off
    for (const [i, s] of [[37, 1], [75, -1]]) ringAt(i, 1.2, 0, () => { const r = [[-3.4 * s, 0], [3.6 * s, 0], [3.6 * s, 42], [2 * s, 42], [-3.4 * s, 9]]; w.ext(brick, r, 2.3, 0, 0, 0); w.solid(7, 9, 2.3, 0.1 * s, 0, 0); for (let q = 0; q < 6; q++) w.solid(7 - q * 0.9, 5.5, 2.3, s * (0.1 + q * 0.45), 9 + q * 5.5, 0); });

    // --- arena floor and the maze under it ---
    const ea = (d) => [A - d, B - d], [fa, fb] = ea(53.4);
    const deck = []; const t0 = Math.acos(DECK / fa); for (let i = 0; i <= 40; i++) { const t = t0 + (i / 40) * (2 * PI - 2 * t0); deck.push(new THREE.Vector2(fa * cos(t), fb * sin(t))); }
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(deck), { depth: 0.5, bevelEnabled: false }); g.rotateX(PI / 2); w.add(sand, g, 0, 0, 0);
    w.box(sand, 58, 0.45, 3.4, DECK + 29 - 0.2, -0.45, 0);
    for (const s of [-1, 1]) for (let x = DECK + 1; x < 41; x += 1) if (s > 0 || true) w.box(trim, 0.09, 1, 0.09, x, 0, s * 1.6, 0, false);
    for (const s of [-1, 1]) { w.box(trim, 54, 0.08, 0.1, DECK + 27, 1, s * 1.6, 0, false); w.solid(54, 1, 0.1, DECK + 27, 0, s * 1.6); }
    w.floors.push((x, z) => { const d = inset(x, z); return (d > 49 && d < 54.2) || (d >= 54.2 && (x < DECK || abs(z) < 1.7)) ? 0 : -99; });
    w.wall(brick, 44, 5.5, 0.8, [-16, -9, 9, 16].map((x) => ({ x, w: 2.6, y0: 0, h: 2.6 })), DECK, -6, 0, PI / 2);
    for (const z of [5.4, 11.5, 14.6, 17.6]) for (const s of [-1, 1]) {
      const l = 37 * Math.sqrt(1 - (z / fb) ** 2), x0 = s > 0 && z < 12 ? -2 : DECK + 1, wd = l - 2 - x0, doors = []; for (let x = -wd / 2 + 3; x < wd / 2 - 2; x += 5.2) doors.push({ x, w: 1.9, y0: 0, h: 2.1 });
      w.wall(z === 14.6 ? trav : brick, wd, 4.4 + hash(z * 10, s) * 1.2, 0.75, doors, x0 + wd / 2, -6, s * z);
    }
    for (const z of [1.5, -1.5]) w.wall(brick, 48, 5.5, 0.5, [-20, -12, -4, 4, 12, 20].map((x) => ({ x, w: 2, y0: 0, h: 2.2 })), DECK + 25, -6, z);
    w.stairs(trim, 2.6, 6 / 14, 0.72, 14, DECK + 0.1 + 14 * 0.72, -6, 8.5, PI / 2);
    // flights from the arena up onto the podium
    for (const i of [36, 38, 42, 44]) ringAt(i, 50.2, 0, () => w.stairs(trim, 2.4, 0.3, 0.3, 15, 0, 0, -4.55, PI));

    // --- Arch of Constantine and the city beyond ---
    w.at(-58, 0, 128, 0.3, () => {
      w.wall(trim, 25.7, 21, 7.4, [{ x: 0, w: 6.5, y0: 0, h: 8.2 }, { x: -8, w: 3.4, y0: 0, h: 5.7 }, { x: 8, w: 3.4, y0: 0, h: 5.7 }], 0, 0, 0);
      for (const s of [-1, 1]) { for (const x of [-11.6, -4.6, 4.6, 11.6]) { w.box(trim, 1.7, 3, 1.4, x, 0, s * 4.4); w.cyl(trim, 0.45, 0.52, 8.5, x, 3, s * 4.5, 16, false); w.box(trim, 1.4, 1, 1.3, x, 11.5, s * 4.5, 0, false); w.box(trim, 1.1, 3, 0.9, x, 14.4, s * 4.2, 0, false); } w.box(trim, 26.2, 0.6, 1.2, 0, 12.9, s * 3.9, 0, false); w.box(trim, 10, 4.6, 0.2, 0, 15, s * 3.75, 0, false); }
      w.box(trim, 27, 0.7, 8.8, 0, 13.6, 0, 0, false); w.box(trim, 26.6, 0.7, 8.2, 0, 20.6, 0, 0, false);
    });
    const plasters = ['#c98f5c', '#d8b384', '#c77f5a', '#dcc6a0', '#b98d6a'].map((c) => surface({ pat: 'plaster', a: c, b: '#e6cfa8', size: 9, bump: 0.3, stain: 0.5, wall: true }));
    const roof = surface({ pat: 'thatch', a: '#7d4028', b: '#b7714c', size: 3 }), glass = new THREE.MeshStandardMaterial({ color: '#2b2a2a', roughness: 0.3 });
    for (let k = 0; k < 170; k++) {
      const a = R() * 2 * PI, r = 215 + R() * 330, x = cos(a) * r, z = sin(a) * r, bw = 14 + R() * 16, bd = 12 + R() * 12, h = 11 + R() * 13, y = w.height(x, z) - 2;
      w.at(x, y, z, a + PI / 2 + (R() - 0.5) * 0.3, () => {
        w.box(plasters[k % 5], bw, h, bd, 0, 0, 0, 0, false); w.box(trim, bw + 0.8, 0.4, bd + 0.8, 0, h, 0, 0, false);
        const q = new THREE.CylinderGeometry(0.1, 0.72, 3.2, 4, 1); q.rotateY(PI / 4); q.scale(bw, 1, bd); q.computeVertexNormals(); w.add(roof, q, 0, h + 2, 0);
        if (r < 420) for (const s of [-1, 1]) for (let fy = 3; fy < h - 2; fy += 3.6) for (let fx = -bw / 2 + 2; fx < bw / 2 - 1; fx += 3) w.box(glass, 1.1, 1.8, 0.12, fx, fy, s * (bd / 2 + 0.02), 0, false);
      });
    }
    const open = (x, z) => inset(x, z) < -22 && !(x < -80 && z > -10 && z < 90) && hypot(x + 58, z - 128) > 22;
    w.trees('umbrella', w.scatter(46, 205, open, [0.95, 1.45], 112), { cards: 220 });
    w.trees('cypress', w.scatter(60, 215, open, [1.6, 2.4], 115)); w.trees('broad', w.scatter(170, 420, (x, z) => hypot(x, z) > 170, [1.2, 2.2], 170), { solid: false, cards: 60 });
    w.rocks(seat, w.scatter(90, 150, (x, z) => { const d = inset(x, z); return d < -4 && d > -45 && !(x < -90 && z > 30 && z < 70); }, [0.2, 0.9]), 3, '#a8947a');
    w.plants('shrub_03', w.scatter(170, 125, (x, z) => { const d = inset(x, z); return d < -1.5 && d > -30 && noise(x * 0.2, z * 0.2) > 0.55 && !(x < -86 && z > 18 && z < 82); }, [0.9, 1.6]));
    w.allowed = (x, z) => hypot(x, z) < 152;
  },
};

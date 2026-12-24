import * as THREE from 'three';
import { surface, waterMaterial } from '../shading.js';
import { fbm, noise, smooth, lerp, clamp, sculpt, sd } from '../world.js';
import { ridged } from '../noise.js';
import { clouds } from './machu.js';

const { abs, max, min, exp, hypot, sin, cos, PI } = Math, SEA = -420;

export default {
  id: 'christ', name: 'Christ the Redeemer', place: 'Rio de Janeiro, Brazil', at: [-22.952, -43.21], when: 'Morning over the bay', ink: '#2b5c94',
  sun: [42, 32], sunColor: '#ffe6c2', sunI: 4.8, exposure: 0.6, shadowR: 78, shadowC: [0, 26],
  sky: { zenith: '#2f6bb2', fog: '#bccbd8', fogSun: '#ffe2ba', bounce: '#6d7c78', clouds: 0.4, cloudDark: '#9aa8ba' },
  haze: 0.00017, hazeK: 0.0012, hazeY: -200, spawn: [0, 58, 0],
  models: ['fern_02', 'street_lamp_01'],
  relics: [
    { at: [8.3, 47, -4], clue: 'Begin on the lower terrace and look along the railing on your right as you face the statue.', title: 'Built in nine years', text: 'Work began in 1922 and the statue opened in 1931. Paul Landowski sculpted it and engineer Heitor da Silva Costa built it: 30 m tall on an 8 m pedestal, with arms 28 m wide.' },
    { at: [-7.6, 9, 0], clue: 'Climb to the upper terrace. The second one sits beside the pedestal.', title: 'A mosaic with secrets', text: 'Millions of small soapstone tiles cover the concrete. Volunteers glued them onto cloth by hand, and some wrote names and wishes on the backs before they were set.' },
    { at: [2.5, -13, 0], clue: 'Walk all the way around the statue and see what he has turned his back on.', title: 'Struck by lightning', text: 'Lightning hits the statue several times a year. A strike in 2014 chipped its right thumb, and repair crews keep a stock of the original stone to patch it.' },
  ],

  build(w) {
    const soap = surface({ pat: 'mosaic', a: '#a9a79c', b: '#d9d7cb', size: 5, bump: 0.35, rough: 0.72, stain: 0.5, cavity: 0.3 });
    const base = surface({ pat: 'ashlar', a: '#8b8579', b: '#bdb6a8', size: 5, bump: 0.6, rough: 0.8, wall: true, stain: 0.5 });
    const black = surface({ pat: 'marble', a: '#1c1d20', b: '#3b3c40', size: 5, bump: 0.4, rough: 0.35, wall: true, stain: 0.2 });
    const pave = surface({ pat: 'ashlar', a: '#8a8272', b: '#bfb6a2', size: 4, bump: 0.5, rough: 0.85, stain: 0.45 });
    const iron = new THREE.MeshStandardMaterial({ color: '#2d3436', roughness: 0.5, metalness: 0.6 });

    // --- Rio, compressed to a few kilometres ---
    const hills = [[620, 2500, 330, 170], [900, 2250, 190, 200], [-1500, 1500, 300, 210], [-1900, 300, 420, 300], [-600, -1300, 520, 620], [900, -900, 380, 520], [1800, 900, 230, 260], [-300, 1700, 170, 190], [-1150, 2350, 190, 170], [2600, -400, 350, 520], [-3000, -900, 560, 600]];
    const coast = (x, z) => { // > 0 is dry land
      const n = (fbm(x * 0.0011 + 4, z * 0.0011 + 8, 5) - 0.5) * 900;
      const sea = min(2650 - z + 0.12 * x + n, x + 2350 + n * 0.7), bay = hypot((x - 1500) * 0.8, z - 2500) - 620 + n * 0.4, lagoon = hypot(x + 1250, (z - 880) * 0.75) - 330 + n * 0.12;
      return min(sea, bay, lagoon);
    };
    const land = (x, z) => {
      const r = hypot(x, z * 0.92), c = coast(x, z);
      let y = SEA - 12 + 16 * smooth(-60, 60, c) + smooth(0, 400, c) * 8 * fbm(x * 0.004, z * 0.004, 3);
      for (const [a, b, h, s] of hills) y += h * exp(-((hypot(x - a, z - b) / s) ** 2.4)) * (0.8 + 0.4 * fbm(x * 0.006, z * 0.006, 4));
      const spine = 425 * exp(-((r / 430) ** 1.25)) * (1 + (ridged(x * 0.006, z * 0.006, 4) - 0.5) * 0.5 * smooth(30, 200, r)) - 8;
      const cliff = max(0, max(abs(x) - 11, z > 0 ? z - 66 : -z - 18)); // sheer drop beyond the platform
      const crown = -8.2 - cliff * 1.3 + (fbm(x * 0.07, z * 0.07, 4) - 0.5) * 5 * smooth(0, 12, cliff);
      return max(crown, min(y + spine * smooth(SEA + 520, SEA, y), -8.5 - cliff * 0.6 + max(0, cliff - 40) * 6)); // the summit itself never pokes through the paving
    };
    w.terrain({
      extent: 9000, core: 150, n: 460, height: land,
      paint: (x, z, y) => [y < SEA + 5.5 && coast(x, z) < 45 ? 1 : 0],
      layers: { base: { pat: 'turf', a: '#27401f', b: '#55713a', size: 11 }, rock: { pat: 'rock', a: '#4b4a42', b: '#8d8778', size: 26 }, path: { pat: 'soil', a: '#cbb88f', b: '#eadcb8', size: 9 } }, slope: [0.52, 0.66],
    });
    const sea = new THREE.Mesh(new THREE.CircleGeometry(30000, 64).rotateX(-PI / 2), waterMaterial({ color: '#0d4258', scale: 0.006, bump: 0.55, rough: 0.16 })); sea.position.y = SEA; w.scene.add(sea);

    const city = [], R = w.R, C = new THREE.Color();
    for (let i = 0; i < 60000 && city.length < 15000; i++) {
      const x = -2700 + R() * 6000, z = -1600 + R() * 4400, c = coast(x, z); if (c < 45 || hypot(x, z) < 560) continue;
      const y = land(x, z); if (y > SEA + 46) continue;
      const d = smooth(0.35, 0.75, noise(x * 0.003, z * 0.003)), tall = smooth(500, 60, c) * 0.7 + d * 0.5;
      if (R() > 0.35 + d * 0.65) continue; city.push([x, y, z, 13 + R() * 17, (8 + R() * 22) * (1 + tall * 1.8), 13 + R() * 20]);
    }
    const block = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.85 }), city.length), o = new THREE.Object3D();
    block.material.onBeforeCompile = (s) => { // window bands without any geometry
      s.vertexShader = 'varying vec3 vQ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));');
      s.fragmentShader = 'varying vec3 vQ;\n' + s.fragmentShader.replace('#include <map_fragment>', 'float wn_ = step(.45, fract(vQ.y / 3.4)) * step(.35, fract((vQ.x + vQ.z) / 3.7)); diffuseColor.rgb *= 1. - .5 * wn_ * (1. - smoothstep(1500., 3500., length(vViewPosition)));');
    };
    city.forEach(([x, y, z, a, h, d], i) => { o.position.set(x, y - 3, z); o.rotation.y = Math.floor(noise(x * 0.0016, z * 0.0016) * 5) * 0.31; o.scale.set(a, h, d); o.updateMatrix(); block.setMatrixAt(i, o.matrix); block.setColorAt(i, C.setHSL(0.07 + R() * 0.05, R() * 0.22, 0.62 + R() * 0.3)); });
    w.scene.add(block);

    // --- terraces ---
    const LOW = -4.5;
    w.box(base, 17.5, 9, 36, 0, -9, 3.5); w.box(pave, 17.9, 0.25, 36.4, 0, -0.2, 3.5, 0, false);
    w.box(base, 20, 7, 38, 0, LOW - 7, 45); w.box(pave, 20.4, 0.25, 38.4, 0, LOW - 0.2, 45, 0, false);
    w.stairs(pave, 8, 0.25, 0.42, 18, 0, LOW, 21.5 + 18 * 0.42);
    const rail = (x0, z0, x1, z1, y) => { const l = hypot(x1 - x0, z1 - z0), r = Math.atan2(-(z1 - z0), x1 - x0); w.at((x0 + x1) / 2, y, (z0 + z1) / 2, r, () => { w.box(base, l, 0.55, 0.4, 0, 0, 0, 0, false); w.box(base, l, 0.16, 0.5, 0, 1.0, 0, 0, false); w.solid(l, 1.15, 0.4, 0, 0, 0); for (let q = -l / 2 + 0.3; q < l / 2; q += 0.6) w.cyl(base, 0.09, 0.13, 0.5, q, 0.53, 0, 8, false); for (let q = -l / 2; q <= l / 2 + 0.01; q += l / Math.round(l / 6)) w.box(base, 0.6, 1.3, 0.6, q, 0, 0); }); };
    rail(-8.4, -14.2, 8.4, -14.2, 0); for (const s of [-1, 1]) { rail(s * 8.4, -14.2, s * 8.4, 21.2, 0); rail(s * 4.4, 21.2, s * 8.4, 21.2, 0); rail(s * 9.7, 26.5, s * 9.7, 63.7, LOW); w.box(base, 0.5, 5.5, 7.6, s * 4.25, LOW, 25.3); }
    rail(-9.7, 63.7, 9.7, 63.7, LOW);
    for (const s of [-1, 1]) for (const z of [32, 44, 56]) w.at(s * 8.9, LOW, z, 0, () => { const lamp = w.models.street_lamp_01?.[0]; if (lamp) { w.round(0.12, 3.6, 0, 0, 0); w.copies(lamp, [{ x: s * 8.9, y: LOW, z, s: 1, ry: s > 0 ? PI / 2 : -PI / 2 }]); return; } w.cyl(iron, 0.05, 0.08, 3.6, 0, 0, 0, 8); w.add(new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: 0.4 }), new THREE.SphereGeometry(0.2, 14, 10), 0, 3.7, 0); });
    for (const s of [-1, 1]) for (const z of [36, 50]) { w.box(base, 0.6, 0.45, 2.2, s * 6.8, LOW, z); w.box(pave, 0.8, 0.1, 2.6, s * 6.8, LOW + 0.45, z, 0, false); }

    // --- pedestal ---
    w.box(black, 9.4, 0.8, 9.4, 0, 0, 0); w.box(black, 8.6, 0.5, 8.6, 0, 0.8, 0);
    w.box(base, 7.4, 5.9, 7.4, 0, 1.3, 0); w.box(black, 8, 0.4, 8, 0, 7.0, 0, 0, false); w.box(base, 7.2, 0.6, 7.2, 0, 7.4, 0, 0, false);
    for (const s of [-1, 1]) for (const t of [-1, 1]) w.box(base, 0.9, 5.9, 0.9, s * 3.5, 1.3, t * 3.5, 0, false);
    w.wall(black, 2.6, 3.6, 0.3, [{ x: 0, w: 1.5, y0: 0, h: 2, type: 'point' }], 0, 1.3, -3.75, 0, false);

    // --- the figure, sculpted as a distance field, faces +z ---
    const sect = [[0, 2.75, 2.35], [0.5, 2.6, 2.25], [4, 2.35, 2.05], [10, 2.25, 1.85], [15, 2.35, 1.8], [19, 2.6, 1.8], [22, 3.0, 1.75], [23.8, 3.1, 1.6], [24.8, 2.2, 1.35], [25.6, 1.15, 1.0], [27, 0.75, 0.8]];
    const at = (y, k) => { let i = 0; while (i < sect.length - 2 && y > sect[i + 1][0]) i++; const a = sect[i], b = sect[i + 1]; return lerp(a[k], b[k], smooth(0, 1, clamp((y - a[0]) / (b[0] - a[0])))); };
    const robe = (x, y, z) => {
      const a = at(y, 1), b = at(y, 2), th = Math.atan2(x / a, z / b), low = smooth(24, 12, y);
      let d = (hypot(x / a, z / b) - 1) * min(a, b);
      d -= (0.13 * sin(th * 13 + sin(y * 0.24) * 0.9) + 0.07 * sin(th * 23 + y * 0.15)) * (0.25 + low) * smooth(25, 20, y);
      if (z > 0) { const m = x * 0.75 + y - 17.5; d -= 0.2 * smooth(-0.15, 0.25, m) * smooth(25, 22, y) + 0.09 * smooth(0, 1.5, m) * sin((x * 0.75 + y) * 3.1) * smooth(24, 21, y); d -= 0.2 * smooth(0.2, 0, abs(x + 1.15 + y * 0.03) - 0.35) * smooth(16.6, 15.8, y); } // mantle across the chest, sash fall
      return max(d * 0.85, -y, y - 26.4);
    };
    const sleeve = (x, y, z) => {
      const q = abs(x), ay = 23.45 + q * 0.012, k = clamp((q - 2) / 9), drop = lerp(5.6, 2.5, k ** 0.7) + 0.25 * sin(q * 1.9), t = lerp(1.35, 0.78, k);
      const yy = clamp(y, ay - drop, ay), low = clamp((ay - y) / drop), sway = 0.32 * low * sin(q * 1.75 + 0.5 + low * 1.4) + 0.12 * low * sin(q * 4.1 + y * 0.5);
      const d = hypot((y - yy) * 1.0, z - sway) - t * lerp(1, 0.55, low);
      return max(d * 0.8, q - 11.1 + 0.35 * low, 1.2 - q);
    };
    const figure = sculpt((x, y, z) => { const q = abs(x); let d = sd.join(robe(x, y, z), sleeve(x, y, z), 0.7); d = min(d, sd.capsule(q, y, z, [9, 23.55, 0], [12.2, 23.6, 0], 0.62, 0.46)); if (y < 1.6) for (const s of [0.95]) d = min(d, sd.egg(q - s, y - 0.3, z - 2.35, 0.55, 0.5, 1.1)); return d; }, [-12.6, -0.3, -3.2], [12.6, 26.8, 3.9], 0.15);
    const head = sculpt((x, y, z) => { // chin near 0, crown near 3.9
      const q = abs(x), tilt = z + (y - 1.8) * 0.16; let d = sd.egg(x, y - 2.05, tilt - 0.1, 1.02, 1.55, 1.2);
      const strand = 0.05 * sin(q * 9 + y * 2.2 + z * 4);
      let hair = sd.join(sd.egg(x, y - 2.45, tilt + 0.38, 1.36, 1.55, 1.22), sd.capsule(q, y, tilt, [1.12, 2.3, -0.1], [1.2, -0.5, -0.35], 0.5, 0.42), 0.35); hair = sd.join(hair, sd.egg(x, y - 0.4, tilt + 0.65, 1.35, 1.5, 0.75), 0.4) + strand;
      hair = max(hair, 0.0 + min(0.98 - q, tilt - 0.35 - (3.0 - y) * 0.02, 3.12 - y + 0.25 * q)); // open the face
      d = sd.join(d, sd.egg(x, y - 0.62, tilt - 0.72, 0.62, 0.78, 0.52) + 0.04 * sin(q * 12 + y * 3), 0.25); // beard
      d = sd.join(d, sd.capsule(x, y, tilt, [0, 2.52, 1.14], [0, 1.95, 1.36], 0.09, 0.16), 0.13); // nose
      d = sd.join(d, sd.capsule(q, y, tilt, [0.14, 2.66, 1.22], [0.66, 2.62, 0.95], 0.1, 0.08), 0.12); // brow
      d = max(d, -sd.egg(q - 0.4, y - 2.4, tilt - 1.32, 0.23, 0.14, 0.2)); d = min(d, sd.egg(q - 0.4, y - 2.38, tilt - 1.02, 0.2, 0.12, 0.16));
      d = sd.join(d, sd.capsule(q, y, tilt, [0, 1.42, 1.3], [0.28, 1.36, 1.16], 0.075, 0.05), 0.06); // lips
      d = sd.join(d, sd.capsule(x, y, z, [0, 0.9, -0.1], [0, -1.6, -0.2], 0.8, 0.95), 0.3);
      return min(d, hair);
    }, [-2, -1.2, -2], [2, 4.4, 2.3], 0.055);
    const hand = sculpt((x, y, z) => { // palm forward, fingers along +x
      let d = sd.join(sd.capsule(x, y, z, [-0.8, 0, 0], [0.3, 0, 0], 0.42, 0.4), sd.box(x - 0.85, y, z, 0.7, 0.52, 0.2, 0.18), 0.25);
      [[0.4, 1.35], [0.14, 1.55], [-0.12, 1.45], [-0.37, 1.15]].forEach(([fy, l]) => { d = sd.join(d, sd.capsule(x, y, z, [1.3, fy, 0], [1.5 + l, fy * 1.15, 0.12], 0.145, 0.095), 0.07); });
      return sd.join(d, sd.capsule(x, y, z, [0.45, 0.42, 0.05], [1.25, 0.98, 0.28], 0.17, 0.1), 0.12);
    }, [-1.3, -0.8, -0.7], [3.3, 1.4, 0.7], 0.05);
    const P = 8; w.add(soap, figure, 0, P, 0); w.add(soap, head, 0, P + 26.05, 0.25);
    w.add(soap, hand.clone(), 11.7, P + 23.6, 0); const left = hand.clone().rotateZ(PI).rotateX(PI); w.add(soap, left, -11.7, P + 23.6, 0);

    // --- forest and weather ---
    const slope = (x, z) => max(abs(x) - 11, z > 0 ? z - 66 : -z - 18) > 4;
    w.trees('jungle', w.scatter(1500, 170, slope, [0.55, 1.0], 14), { solid: false, cards: 60 });
    w.trees('jungle', w.scatter(4200, 620, slope, [1, 1.7], 150), { solid: false, cards: 14 });
    w.trees('bush', w.scatter(500, 90, (x, z) => max(abs(x) - 11, z > 0 ? z - 66 : -z - 18) > 1, [0.7, 1.7], 10), { solid: false, cards: 26 });
    w.plants('fern_02', w.scatter(150, 74, (x, z) => { const e = max(abs(x) - 11, z > 0 ? z - 66 : -z - 18); return e > 0.4 && e < 9; }, [1, 1.8]), '#b9c98e');
    clouds(w, 26, (q) => { const a = q() * 2 * PI, r = 420 + q() * 900; return [cos(a) * r, -260 + q() * 90, sin(a) * r, 110 + q() * 160]; }, 0.4);
    w.allowed = (x, z) => abs(x) < 9.6 && z > -14 && z < 63.6;
  },
};

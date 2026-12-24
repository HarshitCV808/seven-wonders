import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface, shared, pattern } from '../shading.js';
import { archTop, fbm, smooth } from '../world.js';

export default {
  id: 'taj', name: 'Taj Mahal', place: 'Agra, India', at: [27.175, 78.042], when: 'Early morning', ink: '#a2442f',
  sun: [58, 24], sunColor: '#ffd9ac', sunI: 4.6, exposure: 0.62, shadowR: 150, shadowC: [0, 70],
  sky: { zenith: '#5f86b8', fog: '#d9cdbf', fogSun: '#ffd3a1', bounce: '#8b7a62', clouds: 0.42, cloudLit: '#fff1e0', cloudDark: '#b7aeb4' },
  haze: 0.0016, spawn: [0, 229, 0],
  relics: [
    { at: [96, 14, 1.2], clue: 'Red sandstone twins flank the tomb. Look beside the steps of the eastern one, on your right as you approach.', title: 'A tomb for Mumtaz Mahal', text: 'Shah Jahan ordered the Taj after his wife Mumtaz Mahal died in 1631. Around 20,000 workers built the complex, which was finished by about 1653.' },
    { at: [39.5, -39.5, 7], clue: 'Climb the marble plinth. One relic waits behind the tomb, at the foot of a minaret.', title: 'Minarets that lean', text: 'The four minarets tilt very slightly outward. If an earthquake ever brought one down, it should fall away from the tomb instead of onto it.' },
    { at: [0, -5.2, 7], clue: 'Go through the great arch. The last one is deep inside, behind the cenotaph.', title: 'Stone painted with stone', text: 'The flowers are not painted. Craftsmen cut slivers of jade, lapis, turquoise and carnelian and set them into the marble, a technique called parchin kari.' },
  ],

  build(w) {
    const marble = surface({ pat: 'marble', a: '#c9bfb2', b: '#f4eee6', size: 7, bump: 0.7, rough: 0.42, wall: true, stain: 0.16, cavity: 0.3 });
    const dome = surface({ pat: 'marble', a: '#cfc6ba', b: '#f6f1ea', size: 9, bump: 0.35, rough: 0.38, stain: 0.18, cavity: 0.22 });
    const shade = surface({ pat: 'marble', a: '#8b8277', b: '#aaa196', size: 5, bump: 0.6, rough: 0.5, wall: true, stain: 0.2 });
    const dark = surface({ pat: 'marble', a: '#2a2622', b: '#453f38', size: 4, wall: true, rough: 0.6 });
    const script = surface({ pat: 'mosaic', a: '#ded5c8', b: '#2a2a2c', size: 1.7, bump: 0.05, rough: 0.4, wall: true, stain: 0.1 });
    const vine = surface({ pat: 'mosaic', a: '#e6dccd', b: '#8c5a3c', size: 1.4, bump: 0.05, rough: 0.4, wall: true, stain: 0.1 });
    const red = surface({ pat: 'ashlar', a: '#7d3a28', b: '#b8664a', size: 5, bump: 0.8, rough: 0.8, wall: true });
    const pave = surface({ pat: 'ashlar', a: '#96604a', b: '#c79a7c', size: 3.2, bump: 0.6, rough: 0.8 });
    const gold = new THREE.MeshStandardMaterial({ color: '#c8963e', metalness: 1, roughness: 0.3 });

    const lawn = (x, z) => z > 62 && z < 236 && Math.abs(x) < 146 && !walk(x, z);
    const walk = (x, z) => { const a = Math.abs(x); return z < 66 || a < 4.6 || (a > 9 && a < 17) || Math.abs(z - 145) < (a < 17 ? 17 : 5) || z > 222 || (a > 74 && a < 79); };
    w.terrain({
      extent: 4000, height: (x, z) => (z < -64 ? -7 * smooth(-64, -110, z) : 0) + smooth(300, 900, Math.hypot(x, z)) * 10 * fbm(x * 0.004, z * 0.004, 3),
      paint: (x, z) => [walk(x, z) && Math.abs(x) < 150 && z > -66 && z < 240 ? 1 : 0],
      layers: { base: { pat: 'turf', a: '#3f5524', b: '#75883f', size: 5 }, rock: { pat: 'soil', a: '#6b5a44', b: '#a18d6c', size: 6 }, path: { pat: 'ashlar', a: '#8d5a45', b: '#bd9074', size: 3 } },
    });
    w.grass({ size: 256, center: [0, 128], h: 0.13, count: 90000, patch: 60, a: '#4a6428', b: '#7f9447', cover: (x, z) => (lawn(x, z) ? 1 : 0) });

    // --- shared pieces ---
    const onion = (r, h, x, y, z, m = dome, seg = 48) => {
      w.lathe(m, [[r * 0.93, 0], [r * 0.99, h * 0.07], [r * 1.09, h * 0.2], [r * 1.12, h * 0.31], [r * 1.08, h * 0.43], [r * 0.95, h * 0.56], [r * 0.73, h * 0.69], [r * 0.46, h * 0.81], [r * 0.2, h * 0.91], [r * 0.07, h * 0.97], [0.01, h]], x, y, z, seg);
      w.lathe(gold, [[r * 0.06, 0], [r * 0.09, h * 0.03], [r * 0.03, h * 0.07], [r * 0.08, h * 0.12], [r * 0.02, h * 0.17], [r * 0.045, h * 0.21], [0.01, h * 0.34]], x, y + h * 0.96, z, 12);
    };
    const chhatri = (r, h, x, y, z, m = marble, d = dome) => {
      w.cyl(m, r * 1.12, r * 1.12, 0.35, x, y, z, 8, false, true);
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; w.cyl(m, r * 0.075, r * 0.095, h, x + Math.cos(a) * r * 0.9, y + 0.3, z + Math.sin(a) * r * 0.9, 8, false); }
      w.cyl(m, r * 1.02, r * 1.02, h * 0.14, x, y + h, z, 8, false, true);
      w.cyl(m, r * 1.42, r * 1.36, 0.16, x, y + h * 1.14, z, 8, false, true); // eave
      w.cyl(m, r, r, h * 0.12, x, y + h * 1.14 + 0.16, z, 16, false);
      onion(r * 0.95, r * 1.7, x, y + h * 1.26 + 0.16, z, d, 24);
    };
    // two storeys of arched niches, wd wide, facing local +z with the face on z = 0
    const niches = (m, wd, h, inner = shade) => {
      const o = wd * 0.6, s = h * 0.27;
      w.wall(m, wd, h, 3, [{ x: 0, w: o, y0: 0.7, h: s, type: 'point' }, { x: 0, w: o, y0: h * 0.52, h: s, type: 'point' }], 0, 0, -1.5);
      for (const y of [0.7, h * 0.52]) {
        w.box(inner, o + 0.2, h * 0.46, 0.3, 0, y - 0.1, -2.8, 0, false);
        w.wall(m, o * 0.6, s + o * 0.42, 0.35, [{ x: 0, w: o * 0.34, y0: 0.4, h: s * 0.7, type: 'point' }], 0, y, -2.5, 0, false);
        frame(script, o + 1.1, s + archTop(o) + 1.0, 0.28, 0, y - 0.5, 0.03);
      }
      w.box(m, wd, 0.7, 0.5, 0, h * 0.475, 0.1, 0, false);
    };
    const frame = (m, a, b, t, x, y, z) => { for (const s of [-1, 1]) w.box(m, t, b, 0.12, x + s * (a / 2 - t / 2), y, z, 0, false); w.box(m, a - t * 2, t, 0.12, x, y + b - t, z, 0, false); };
    const pishtaq = (m, inner, wd, h, o, s, depth, band) => {
      w.wall(m, wd, h, depth, [{ x: 0, w: o, y0: 0, h: s, type: 'point' }], 0, 0, -depth / 2 + 0.9);
      const z = 0.95; frame(m, wd, h, 0.5, 0, 0, z + 0.06); frame(band, wd - 1.4, h - 0.8, 1.05, 0, 0, z); frame(m, o + 1.3, s + archTop(o) + 1.4, 0.3, 0, 0, z + 0.04);
      for (const q of [-1, 1]) { w.cyl(m, 0.42, 0.5, h + 1.6, q * wd / 2, 0, 0.7, 8, false); onion(0.55, 1.5, q * wd / 2, h + 1.6, 0.7, dome, 12); w.add(vine, new THREE.CircleGeometry(o * 0.1, 24), q * o * 0.36, s + archTop(o) * 0.93, z + 0.02); }
      w.box(m, wd + 0.6, 0.45, depth * 0.35, 0, h, 0.4 - depth * 0.1, 0, false);
      w.wall(inner, o + 0.4, s + archTop(o) + 0.4, 0.8, [{ x: 0, w: o * 0.3, y0: 0, h: s * 0.36, type: 'point' }, { x: 0, w: o * 0.3, y0: s * 0.72, h: s * 0.3, type: 'point' }], 0, 0, -depth + 1.2);
      w.box(dark, o * 0.34, s * 0.5, 0.1, 0, s * 0.68, -depth + 0.7, 0, false);
    };

    // --- terrace and plinth ---
    w.box(pave, 292, 1.2, 116, 0, 0, 2); w.stairs(pave, 60, 0.3, 0.45, 4, 0, 0, 61.8);
    w.at(0, 1.2, 0, 0, () => {
      w.box(marble, 95, 5.5, 95, 0, 0, 0);
      w.box(marble, 96, 0.5, 96, 0, 0, 0, 0, false); w.box(marble, 95.8, 0.35, 95.8, 0, 5.0, 0, 0, false);
      w.stairs(marble, 9, 0.275, 0.36, 20, 0, 0, 47.5 + 7.2);
      for (let k = 0; k < 4; k++) w.at(0, 0, 0, k * Math.PI / 2, () => { // blind arcade
        for (let i = -7; i <= 7; i++) if (k || Math.abs(i) > 0) { const x = i * 6; frame(shade, 4.6, 4, 0.14, x, 0.6, 47.5); }
        for (const s of [-1, 1]) w.box(marble, 42.5, 0.75, 0.3, s * 26, 5.5, 47.2);
      });
    });

    // --- mausoleum ---
    w.at(0, 6.7, 0, 0, () => {
      for (let k = 0; k < 4; k++) w.at(0, 0, 0, k * Math.PI / 2, () => {
        w.at(0, 0, 28.5, 0, () => pishtaq(marble, shade, 20, 31.5, 12.6, 14.6, 7, script));
        for (const s of [-1, 1]) w.at(s * 15, 0, 28.5, 0, () => niches(marble, 10, 25.5));
        w.at(24.25, 0, 24.25, Math.PI / 4, () => niches(marble, 12.02, 25.5));
        for (const s of [-1, 1]) w.box(marble, 10, 1.1, 0.5, s * 15, 25.4, 28.4, 0, false);
        w.at(24.25, 25.4, 24.25, Math.PI / 4, () => w.box(marble, 12, 1.1, 0.5, 0, 0, -0.1, 0, false));
        chhatri(3.7, 5.2, 15.2, 25.5, 15.2);
        for (const [x, z] of [[20, 28.5], [28.5, 20]]) { w.cyl(marble, 0.42, 0.5, 28, x, 0, z, 8, false); onion(0.55, 1.5, x, 28, z, dome, 12); }
        // solid mass behind the façades leaves a corridor on each axis
        if (k) w.box(dark, 3.9, 9, 0.4, 0, 0, 20.8);
        w.box(shade, 15, 25.4, 12.4, 9.6, 0, 15.2); w.box(shade, 7, 25.4, 8, 20, 0, 5);
        w.box(shade, 4.4, 17, 12.4, 0, 8.2, 15.2);
      });
      const oct = [[-20, -28.5], [20, -28.5], [28.5, -20], [28.5, 20], [20, 28.5], [-20, 28.5], [-28.5, 20], [-28.5, -20]];
      const roof = new THREE.ExtrudeGeometry(new THREE.Shape(oct.map((p) => new THREE.Vector2(...p))), { depth: 0.5, bevelEnabled: false }); roof.rotateX(-Math.PI / 2); w.add(marble, roof, 0, 25, 0);
      w.lathe(marble, [[11.2, 0], [11.2, 0.6], [10.5, 0.9], [10.5, 8.2], [10.9, 8.5], [10.9, 9.3], [10.4, 9.5], [10.4, 10]], 0, 25.5, 0, 64);
      w.lathe(vine, [[10.95, 0], [10.95, 0.55]], 0, 34.1, 0, 64);
      onion(10.8, 25.5, 0, 35.4, 0, dome, 72);
      w.lathe(dome, [[7.6, 18.0], [6.4, 18.7], [4.6, 19.2], [2.2, 19.6], [0.05, 19.8]], 0, 31.4, 0, 48); // lotus cap
      // burial chamber
      w.box(shade, 24, 0.5, 24, 0, 19, 0, 0, false);
      w.box(marble, 1.3, 1.6, 2.9, 0, 0, 0); w.box(vine, 1.6, 0.35, 3.2, 0, 0, 0, 0, false);
      for (let i = 1; i < 8; i++) w.at(0, 0, 0, i * Math.PI / 4, () => {
        const holes = []; for (let q = -2; q <= 2; q++) for (const y0 of [0.45, 1.05]) holes.push({ x: q * 0.54, w: 0.4, y0, h: 0.24, type: 'point' });
        w.wall(marble, 3.1, 1.75, 0.12, holes, 0, 0, 3.8, 0, false); w.solid(3.1, 1.9, 0.16, 0, 0, 3.8); w.box(vine, 3.2, 0.14, 0.2, 0, 1.75, 3.8, 0, false); w.box(vine, 3.12, 0.28, 0.15, 0, 0, 3.8, 0, false);
      }); // screen, open to the south
      const lamp = new THREE.PointLight('#ffc98a', 120, 26, 1.6); lamp.position.set(0, 14, 0); w.scene.add(lamp);
    });

    // --- minarets ---
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) w.at(sx * 45, 6.7, sz * 45, 0, () => {
      w.lathe(marble, [[3.6, 0], [3.6, 0.8], [2.95, 1], [2.75, 11.2], [3.0, 11.6], [3.9, 12.3], [3.9, 12.6], [2.65, 12.6], [2.5, 22.6], [2.75, 23], [3.6, 23.7], [3.6, 24], [2.4, 24], [2.25, 33.4], [2.5, 33.8], [3.3, 34.4], [3.3, 34.7], [0.1, 34.7]], 0, 0, 0, 32);
      w.round(3.4, 34, 0, 0, 0);
      for (const [r, y] of [[3.85, 12.6], [3.55, 24], [3.25, 34.7]]) w.lathe(marble, [[r, 0], [r, 0.95], [r - 0.18, 0.95], [r - 0.18, 0]], 0, y, 0, 24);
      chhatri(2.0, 3.0, 0, 34.7, 0);
    });

    // --- mosque and its mirror image ---
    for (const s of [-1, 1]) w.at(s * 122, 1.2, 0, -s * Math.PI / 2, () => {
      const f = 14; w.at(0, 0, f, 0, () => pishtaq(red, shade, 16, 21, 9.6, 9.5, 5, vine));
      for (const q of [-1, 1]) {
        w.wall(red, 21, 15, 3, [{ x: -5, w: 6.4, y0: 0, h: 6, type: 'point' }, { x: 5, w: 6.4, y0: 0, h: 6, type: 'point' }], q * 18.5, 0, f - 1.5);
        for (const e of [-5, 5]) frame(dome, 7.6, 11, 0.22, q * 18.5 + e, 0, f + 0.03);
        w.lathe(red, [[6, 0], [6, 2.6], [6.2, 3]], q * 18, 15, 0, 32); onion(5.9, 12.5, q * 18, 18, 0);
        for (const z of [f - 1, -11]) { w.cyl(red, 2.1, 2.4, 17, q * 29, 0, z, 8, true, true); chhatri(2.1, 3, q * 29, 17, z, red); }
      }
      w.box(red, 58, 15, 22, 0, 0, -1.5); w.lathe(red, [[7, 0], [7, 4], [7.2, 4.5]], 0, 15, 0, 32); onion(6.9, 15, 0, 19.5, 0);
      w.stairs(pave, 40, 0.3, 0.5, 2, 0, 0, f + 2.6);
    });

    // --- walls and gate ---
    for (const s of [-1, 1]) {
      w.box(red, 1.6, 6, 300, s * 148, 0, 90); w.box(red, 134, 7, 2, s * 81, 0, 240);
      for (let z = -40; z < 236; z += 9) w.box(red, 0.5, 6.6, 1.1, s * 147, 0, z, 0, false);
      for (const z of [90, 145, 200]) { w.cyl(red, 4.4, 4.8, 9, s * 147, 0, z, 8, true, true); chhatri(3.6, 4, s * 147, 9, z, red); }
    }
    w.at(0, 0, 252, Math.PI, () => {
      w.at(0, 0, 14, 0, () => pishtaq(red, dark, 17, 25, 10, 11, 6, script));
      for (const s of [-1, 1]) { w.at(s * 13, 0, 13, 0, () => niches(red, 9, 20, dark)); w.box(red, 18, 20, 20, s * 9.5, 0, 1); w.cyl(red, 2.6, 2.8, 23, s * 18, 0, 12, 8, true, true); chhatri(2.6, 3.4, s * 18, 23, 12, red); }
      for (let i = 0; i < 11; i++) onion(0.7, 1.7, -7 + i * 1.4, 25.4, 13.4, dome, 10);
    });

    // --- water garden ---
    const pools = [[7.2, 66, 0, 95], [7.2, 60, 0, 192], [15, 15, 0, 145]], shapes = [];
    for (const [a, d, x, z] of pools) {
      const m = a > 10 ? marble : pave, y = a > 10 ? 0.55 : 0.28;
      for (const s of [-1, 1]) { w.box(m, 0.55, y, d + 1.1, x + s * (a / 2 + 0.27), 0, z, 0, false); w.box(m, a, y, 0.55, x, 0, z + s * (d / 2 + 0.27), 0, false); }
      w.solid(a + 1, 1.1, d + 1, x, 0, z);
      shapes.push(new THREE.PlaneGeometry(a, d).translate(x, -z, 0));
      if (a < 10) for (let q = -d / 2 + 6; q < d / 2; q += 7) w.cyl(marble, 0.04, 0.08, 0.35, x, 0, z + q, 6, false);
    }
    mirror(w, mergeGeometries(shapes), 0.16); // one mirror for every pool: one extra render, not three
    const cy = []; for (let z = 72; z < 222; z += 6.2) for (const s of [-1, 1]) if (Math.abs(z - 145) > 17) cy.push({ x: s * 6.9, z, s: 0.62 }, { x: s * 19.5, z: z + 3, s: 0.85 });
    w.trees('cypress', cy);
    w.trees('broad', w.scatter(110, 150, (x, z) => z > 74 && z < 230 && Math.abs(x) > 27 && Math.abs(x) < 142 && Math.abs(z - 145) > 9 && Math.abs(Math.abs(x) - 76) > 6, [1, 1.7]).concat(w.scatter(90, 230, (x, z) => z > 74 && z < 230 && Math.abs(x) > 30 && Math.abs(x) < 142 && Math.abs(z - 145) > 9 && Math.abs(Math.abs(x) - 76) > 6, [1, 1.8])), { cards: 100 });
    w.trees('broad', w.scatter(260, 520, (x, z) => Math.abs(x) > 158 || z < -230 || z > 290, [1.5, 2.6], 160), { solid: false, cards: 40 });
    w.allowed = (x, z) => Math.abs(x) < 145 && z > -54 && z < 237.5;
  },
};

/* Still water: planar reflection with a breath of wind */
export function mirror(w, geo, y, tint = '#5c6a55') {
  const m = new Reflector(geo, {
    textureWidth: 1024, textureHeight: 1024, clipBias: 0.002, multisample: 0,
    shader: {
      name: 'Pool', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, tN: { value: null }, uTime: { value: 0 }, uTint: { value: null } },
      vertexShader: 'uniform mat4 textureMatrix; varying vec4 vU; varying vec3 vP; void main(){ vU = textureMatrix * vec4(position,1.); vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D tDiffuse, tN; uniform vec3 color, uTint; uniform float uTime; varying vec4 vU; varying vec3 vP;
       void main(){ vec2 r = texture2D(tN, vP.xz*.11 + uTime*.008).xy + texture2D(tN, vP.zx*.19 - uTime*.01).xy - 1.; vec3 v = normalize(cameraPosition - vP);
        vec4 u = vU; u.xy += r * vec2(.012,.035) * u.w; float f = .32 + .68*pow(1.-max(v.y,0.),2.5);
        gl_FragColor = vec4(mix(uTint*.16, texture2DProj(tDiffuse,u).rgb, f), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
       }`,
    },
  });
  m.rotation.x = -Math.PI / 2; m.position.y = y;
  const u = m.material.uniforms; u.tN.value = pattern('rock'); u.uTint.value = new THREE.Color(tint); u.uTime = shared.uTime;
  w.scene.add(m);
}

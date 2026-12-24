import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { fbm, noise, hash, smooth, clamp } from './noise.js';

/* ---------- Aerial perspective: replaces three's fog so haze glows toward the sun ---------- */
export const shared = {
  uFogSun: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uFogK: { value: 0 }, // height falloff; 0 = uniform haze
  uFogY: { value: 0 },
  uTime: { value: 0 },
};
const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
 varying vec3 vFogV;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
 vFogV = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor, uFogSun, uSunDir; uniform float fogDensity, uFogK, uFogY;
 varying vec3 vFogV;
#endif`;
C.fog_fragment = `#ifdef USE_FOG
 float fd_ = length(vFogV); vec3 fr_ = vFogV / max(fd_, .001);
 float fo_ = fogDensity * fd_;
 if (uFogK > 0.) { float q_ = fr_.y * fd_ * uFogK; fo_ *= exp(-(cameraPosition.y - uFogY) * uFogK) * (abs(q_) < .01 ? 1. : (1. - exp(-q_)) / q_); }
 vec3 fc_ = mix(fogColor, uFogSun, pow(max(dot(fr_, uSunDir), 0.), 5.) * .75);
 gl_FragColor.rgb = mix(gl_FragColor.rgb, fc_, 1. - exp(-fo_));
#endif`;

/* ---------- Tileable procedural detail maps: RG = slope, B = height (cavity), A = tint ---------- */
function cells(u, v, n, seed = 0, sq = 1) {
  const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const cx = (xi + i + n) % n, cy = (yi + j + n) % n;
    const dx = xi + i + hash(cx, cy, seed) * 0.8 + 0.1 - x, dy = (yi + j + hash(cx, cy, seed + 9) * 0.8 + 0.1 - y) * sq;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < d1) { d2 = d1; d1 = d; id = hash(cx, cy, seed + 5); } else if (d < d2) d2 = d;
  }
  return [d2 - d1, id];
}
function blocks(u, v, rows, cols, gap, wobble = 0.02) {
  const y = v * rows, r = Math.floor(y) % rows, x = u * cols + (r % 2) * 0.5 + hash(r, 3) * 0.3 * (cols > 1);
  const c = ((Math.floor(x) % cols) + cols) % cols, fx = x - Math.floor(x), fy = y - Math.floor(y);
  const e = Math.min(Math.min(fx, 1 - fx) / cols, Math.min(fy, 1 - fy) / rows) + (fbm(u * 24, v * 24, 2, 24) - 0.5) * wobble;
  return [smooth(0, gap, e), hash(c, r, 7)];
}
const RECIPES = {
  ashlar(u, v) { const [g, id] = blocks(u, v, 6, 3, 0.012, 0.012), n = fbm(u * 16, v * 16, 5, 16); return [g * (0.7 + id * 0.12) + n * 0.25, id * 0.6 + n * 0.4]; },
  worn(u, v) { const [g, id] = blocks(u, v, 7, 4, 0.03, 0.045), n = fbm(u * 8, v * 8, 6, 8); return [g * (0.5 + id * 0.2) + n * 0.55 - 0.25 * smooth(0.58, 0.7, fbm(u * 20, v * 20, 3, 20, 4)), id * 0.45 + n * 0.55]; },
  brick(u, v) { const [g, id] = blocks(u, v, 16, 5, 0.007, 0.008), n = fbm(u * 32, v * 32, 4, 32); return [g * 0.7 + n * 0.3, id * 0.7 + n * 0.3]; },
  polygon(u, v) { const n = fbm(u * 16, v * 16, 5, 16), [e, id] = cells(u + (n - 0.5) * 0.02, v + (n - 0.5) * 0.02, 7, 2, 1.35); return [smooth(0, 0.16, e) * (0.65 + id * 0.2) + n * 0.25, id * 0.6 + n * 0.4]; },
  paving(u, v) { const n = fbm(u * 12, v * 12, 5, 12), [e, id] = cells(u, v, 6, 21); return [smooth(0, 0.06, e) * 0.6 + n * 0.4, id * 0.5 + n * 0.5]; },
  marble(u, v) { const w = fbm(u * 4, v * 4, 5, 4), vein = 1 - Math.abs(noise(u * 8 + w * 5, v * 8 + w * 5, 0, 3) * 2 - 1); const [g, id] = blocks(u, v, 4, 2, 0.004, 0); return [0.75 + g * 0.2, clamp(0.55 * id + 0.45 * w - 0.4 * Math.pow(vein, 14))]; },
  rock(u, v) { const w = fbm(u * 4, v * 4, 4, 4); const n = fbm(u * 6, v * 6, 7, 6, 11), r = 1 - Math.abs(fbm(u * 5, v * 5, 5, 5, 31) * 2 - 1); return [n * 0.6 + r * r * 0.4, w * 0.5 + n * 0.5]; },
  strata(u, v) { const w = fbm(u * 3, v * 3, 5, 3), b = noise(v * 24 + w * 5, 1, 0, 8), f = fbm(u * 4, v * 40, 4, 0, 2) ; const n = fbm(u * 12, v * 12, 5, 12); const k = Math.min(1, 8 * Math.min(v, 1 - v)); return [n * 0.55 + (b * 0.25 + f * 0.2) * k + 0.22 * (1 - k), clamp(w * 0.45 + 0.55 * (b * k + 0.5 * (1 - k)))]; },
  soil(u, v) { const n = fbm(u * 10, v * 10, 6, 10), [e, id] = cells(u, v, 28, 4); return [n * 0.7 + (id > 0.86 ? smooth(0, 0.5, e) * 0.14 : 0), n * 0.9 + id * 0.1]; },
  turf(u, v) { const n = fbm(u * 8, v * 8, 4, 8), s = fbm(u * 64, v * 64, 3, 64); return [s, n * 0.6 + s * 0.4]; },
  plaster(u, v) { const n = fbm(u * 8, v * 8, 6, 8), f = fbm(u * 48, v * 48, 3, 48); return [0.6 + n * 0.25 + f * 0.15, n]; },
  mosaic(u, v) { const [e, id] = cells(u, v, 40, 6), n = fbm(u * 4, v * 4, 4, 4); return [smooth(0, 0.18, e) * 0.5 + 0.5, id * 0.5 + n * 0.5]; },
  grain(u, v) { const n = fbm(u * 40, v * 40, 4, 40), [e, id] = cells(u, v, 72, 3), p = id > 0.8 ? smooth(0.1, 0.7, e) : 0, m = fbm(u * 6, v * 6, 3, 6, 9); return [0.5 + (n - 0.5) * 1.5 - p * 0.45 * smooth(0.4, 0.6, m) + (hash(Math.floor(u * 1024), Math.floor(v * 1024), 2) - 0.5) * 0.12, n]; },
  // for small objects held up close; v runs along the piece
  vein(u, v) { const w = fbm(u * 4, v * 4, 5, 4), t = (k, s) => (1 - Math.abs(noise(u * k + w * 4, v * k + w * 4, 0, s) * 2 - 1)) ** 16, f = fbm(u * 32, v * 32, 3, 32), k = Math.min(1, 10 * Math.min(u, 1 - u, v, 1 - v)); return [0.5 + (f - 0.5) * 0.7, clamp(0.35 + w * 0.5 - (0.55 * t(5, 3) + 0.3 * t(9, 8)) * k)]; },
  wood(u, v) { const s = Math.sin(v * 6.2832) * 0.6 + Math.sin(v * 12.566 + 1) * 0.25, x = u * 24 + s, a = noise(x, 3.5, 24, 1), b = noise(x * 3, 7.5, 72, 2), p = noise(u * 96 + s, v * 8, 0, 4) * Math.min(1, 10 * Math.min(u, 1 - u, v, 1 - v)); return [0.25 + a * 0.3 + b * 0.35 - (p > 0.78 ? 0.25 : 0), clamp(a * 0.55 + b * 0.45)]; },
  hammer(u, v) { const [e, id] = cells(u, v, 13, 5), n = fbm(u * 24, v * 24, 4, 24); return [0.25 + smooth(0, 0.6, e) * 0.45 + n * 0.3, id * 0.3 + n * 0.7]; },
  fibre(u, v) { const a = noise((u + v) * 40, 1.5, 40, 1), b = noise((u + v) * 88, (u - v) * 8, 88, 2), c = noise(u * 16, v * 16, 16, 3); return [a * 0.4 + b * 0.6, clamp(b * 0.6 + c * 0.4)]; },
  thatch(u, v) { const n = fbm(u * 64, v * 4, 4, 0, 5), k = Math.min(1, 8 * Math.min(u, 1 - u, v, 1 - v)); const g = fbm(u * 32, v * 32, 3, 32); return [n * k + g * (1 - k), n * k + g * (1 - k)]; },
};
const patterns = new Map();
export function pattern(name, S = 1024) {
  if (patterns.has(name + S)) return patterns.get(name + S);
  const f = RECIPES[name], h = new Float32Array(S * S), out = new Uint8Array(S * S * 4);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) { const [a, t] = f(x / S, y / S); h[i] = a; out[i * 4 + 3] = clamp(t) * 255; }
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    const X = (d) => h[y * S + ((x + d + S) % S)], Y = (d) => h[((y + d + S) % S) * S + x];
    out[i * 4] = clamp((X(1) - X(-1)) * (S / 256) + 0.5) * 255;
    out[i * 4 + 1] = clamp((Y(1) - Y(-1)) * (S / 256) + 0.5) * 255;
    out[i * 4 + 2] = clamp(h[i]) * 255;
  }
  const t = new THREE.DataTexture(out, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  patterns.set(name + S, t);
  return t;
}

/* ---------- Materials: textured in world metres, so no mesh needs UVs ---------- */
const VARY = 'varying vec3 vWP, vWN;\n';
const WORLD = `
 vec4 wp_ = vec4(transformed, 1.); vec3 wn_ = objectNormal;
 #ifdef USE_INSTANCING
  wp_ = instanceMatrix * wp_; wn_ = mat3(instanceMatrix) * wn_;
 #endif
 vWP = (modelMatrix * wp_).xyz; vWN = normalize(mat3(modelMatrix) * wn_);`;
const TRI = `
 // Stone grain whose size follows viewing distance (x4 per step, cross-faded), so it is crisp both at arm's length and across a plaza.
 float grain_(sampler2D t, vec3 p, vec3 n, inout vec3 dn) {
  vec3 a = abs(n), X = dFdx(p), Y = dFdy(p); float D = distance(p, cameraPosition), f = 1. - smoothstep(45., 110., D); if (f <= 0.) return 1.;
  int k = a.y > a.x && a.y > a.z ? 1 : a.x > a.z ? 0 : 2;
  vec2 q = k == 1 ? p.xz : k == 0 ? p.zy : p.xy, x = k == 1 ? X.xz : k == 0 ? X.zy : X.xy, y = k == 1 ? Y.xz : k == 0 ? Y.zy : Y.xy;
  float l = max(log2(D / 4.) * .5, 0.), s = .87 * exp2(-2. * floor(l)), m = smoothstep(.5, 1., fract(l));
  vec4 g = textureGrad(t, q * s, x * s, y * s);
  if (m > 0.) g = mix(g, textureGrad(t, q * s * .25 + .37, x * s * .25, y * s * .25), m);
  vec2 d = (g.xy - .5) * f * .4;
  dn += k == 1 ? vec3(d.x, 0., d.y) : k == 0 ? vec3(0., d.y, d.x) : vec3(d.x, d.y, 0.);
  return mix(1., .76 + g.b * .48, f);
 }
 // X, Y are the screen derivatives of p, taken by the caller so this is safe inside a branch. Planes facing away are skipped.
 vec4 tri_(sampler2D t, vec3 p, vec3 X, vec3 Y, vec3 n, out vec3 dn) {
  vec3 w = max(pow(abs(n), vec3(4.)) - .01, 0.); w /= w.x + w.y + w.z; X *= .7; Y *= .7;
  vec4 a = vec4(.5), b = a, c = a;
  if (w.x > 0.) a = textureGrad(t, p.zy, X.zy, Y.zy);
  if (w.y > 0.) b = textureGrad(t, p.xz, X.xz, Y.xz);
  if (w.z > 0.) c = textureGrad(t, p.xy, X.xy, Y.xy);
  vec2 da = a.xy - .5, db = b.xy - .5, dc = c.xy - .5;
  dn = vec3(0., da.y, da.x) * w.x + vec3(db.x, 0., db.y) * w.y + vec3(dc.x, dc.y, 0.) * w.z;
  return a * w.x + b * w.y + c * w.z;
 }
 // Courses follow the wall whatever its heading.
 vec4 wall_(sampler2D t, vec3 p, vec3 n, out vec3 dn) {
  vec3 T = cross(vec3(0., 1., 0.), n); T = length(T) > .01 ? normalize(T) : vec3(1., 0., 0.);
  float k = smoothstep(.65, .8, abs(n.y));
  vec4 a = texture2D(t, vec2(dot(p, T), p.y), -.5), b = texture2D(t, p.xz, -.5);
  vec2 da = a.xy - .5, db = b.xy - .5;
  dn = mix(T * da.x + cross(n, T) * da.y, vec3(db.x, 0., db.y), k);
  return mix(a, b, k);
 }
`;
const col = (c) => new THREE.Color(c);

export function surface({ pat = 'plaster', a, b, size = 4, bump = 1, rough = 0.85, metal = 0, wall = false, stain = 0.35, cavity = 0.5, side, grain = pat === 'marble' ? 0.35 : 1 }) {
  const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal, side: side ?? THREE.FrontSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, {
      tP: { value: pattern(pat) }, tN: { value: pattern('rock') }, tG: { value: pattern('grain') }, cA: { value: col(a) }, cB: { value: col(b) },
      uS: { value: 1 / size }, uB: { value: bump * 2 }, uSt: { value: stain }, uCv: { value: cavity }, uGr: { value: grain },
    });
    s.vertexShader = VARY + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + WORLD);
    s.fragmentShader = VARY + 'uniform sampler2D tP, tN, tG; uniform vec3 cA, cB; uniform float uS, uB, uSt, uCv, uGr;\n' + TRI + s.fragmentShader
      .replace('#include <map_fragment>', `
       vec3 N_ = normalize(vWN) * (gl_FrontFacing ? 1. : -1.), dn_;
       vec4 tx_ = ${wall ? 'wall_(tP, vWP * uS, N_, dn_)' : 'tri_(tP, vWP * uS, dFdx(vWP) * uS, dFdy(vWP) * uS, N_, dn_)'};
       float mc_ = texture2D(tN, vWP.xz * .031 + vWP.y * .017).b;
       float dr_ = texture2D(tN, vec2((vWP.x + vWP.z) * .09, vWP.y * .012)).b;
       diffuseColor.rgb = mix(cA, cB, tx_.a) * mix(1. - uCv, 1., smoothstep(.1, .7, tx_.b)) * mix(1., .62 + mc_ * .76, uSt);
       diffuseColor.rgb *= 1. - uSt * .75 * smoothstep(.48, .75, dr_) * (1. - abs(N_.y));
       diffuseColor.rgb *= mix(1., grain_(tG, vWP, N_, dn_), uGr);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (.5 - tx_.a) * .18, .04, 1.);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * (N_ - dn_ * uB));');
  };
  m.customProgramCacheKey = () => 'surf' + wall;
  return m;
}

// Ground: base layer, rock on slopes, a painted path layer.
export function groundMaterial({ base, rock, path, slope = [0.72, 0.86] }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const L = [base, rock, path];
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, {
      t0: { value: pattern(L[0].pat) }, t1: { value: pattern(L[1].pat) }, t2: { value: pattern(L[2].pat) }, tN: { value: pattern('rock') }, tG: { value: pattern('grain') },
      uC: { value: L.flatMap((l) => [col(l.a), col(l.b)]) }, uSz: { value: new THREE.Vector3(...L.map((l) => 1 / l.size)) },
      uSl: { value: new THREE.Vector2(...slope) },
    });
    s.vertexShader = VARY + 'attribute vec2 aW; varying vec2 vW;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvW = aW;' + WORLD);
    s.fragmentShader = VARY + 'varying vec2 vW; uniform sampler2D t0, t1, t2, tN, tG; uniform vec3 uC[6], uSz; uniform vec2 uSl;\n' + TRI + s.fragmentShader
      .replace('#include <map_fragment>', `
       vec3 N_ = normalize(vWN), dn_, dr_;
       float mc_ = texture2D(tN, vWP.xz * .021).b, mf_ = texture2D(tN, vWP.xz * .13).b;
       vec3 X_ = dFdx(vWP), Y_ = dFdy(vWP), dq_;
       float wr_ = 1. - smoothstep(uSl.x, uSl.y, N_.y + (mf_ - .5) * .25), wp2_ = smoothstep(.3, .7, vW.x + (mf_ - .5) * .5 * step(.02, vW.x));
       vec4 a_ = vec4(.5), b_ = a_, c_ = a_; dr_ = vec3(0.); // only the layers that show are sampled
       if (wr_ < .99 && wp2_ < .99) { float z_ = uSz.x; a_ = mix(textureGrad(t0, vWP.xz * z_, X_.xz * z_ * .7, Y_.xz * z_ * .7), textureGrad(t0, vWP.zx * z_ * .23, X_.zx * z_ * .23, Y_.zx * z_ * .23), .4); }
       if (wr_ < .99 && wp2_ > .01) { float z_ = uSz.z; c_ = textureGrad(t2, vWP.xz * z_, X_.xz * z_ * .7, Y_.xz * z_ * .7); }
       if (wr_ > .01) { float z_ = uSz.y; b_ = mix(tri_(t1, vWP * z_, X_ * z_, Y_ * z_, N_, dr_), tri_(t1, vWP * z_ * .17 + 3.7, X_ * z_ * .17, Y_ * z_ * .17, N_, dq_), .55); dr_ = dr_ * .6 + dq_; }
       vec3 c0_ = mix(uC[0], uC[1], a_.a) * (.55 + .45 * a_.b), c1_ = mix(uC[2], uC[3], b_.a) * (.4 + .6 * smoothstep(.1, .7, b_.b)), c2_ = mix(uC[4], uC[5], c_.a) * (.5 + .5 * smoothstep(.1, .6, c_.b));
       diffuseColor.rgb = mix(mix(c0_, c2_, wp2_), c1_, wr_) * (.72 + mc_ * .56) * (1. - vW.y * .6);
       vec2 g_ = mix(a_.xy, c_.xy, wp2_) - .5;
       dn_ = mix(vec3(g_.x, 0., g_.y), dr_, wr_);
       diffuseColor.rgb *= grain_(tG, vWP, N_, dn_);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * (N_ - dn_ * 1.8));');
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}

export function waterMaterial({ color, rough = 0.12, scale = 0.08, bump = 0.5 }) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, { tN: { value: pattern('rock') }, uSc: { value: scale }, uB: { value: bump } });
    s.vertexShader = VARY + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + WORLD);
    s.fragmentShader = VARY + 'uniform sampler2D tN; uniform float uTime, uSc, uB;\n' + s.fragmentShader
      .replace('#include <normal_fragment_maps>', `
       vec2 q_ = vWP.xz * uSc, r_ = (texture2D(tN, q_ + uTime * .012).xy + texture2D(tN, q_.yx * 1.7 - uTime * .016).xy + texture2D(tN, q_ * .13 + uTime * .002).xy - 1.5);
       normal = normalize(mat3(viewMatrix) * vec3(-r_.x * uB, 1., -r_.y * uB));`);
  };
  m.customProgramCacheKey = () => 'water';
  return m;
}

/* ---------- Sky ---------- */
export function makeSky(k) {
  const u = {
    uZen: { value: col(k.zenith) }, uHor: { value: col(k.fog) }, uSunC: { value: col(k.fogSun) }, uGr: { value: col(k.bounce) },
    uSunDir: shared.uSunDir, uTime: shared.uTime, uCov: { value: k.clouds ?? 0.5 }, uDisc: { value: 1 }, tN: { value: pattern('rock') },
    uCl: { value: col(k.cloudLit ?? '#ffffff') }, uCd: { value: col(k.cloudDark ?? '#8d99a8') },
  };
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `
     varying vec3 vD; uniform vec3 uZen, uHor, uSunC, uGr, uSunDir, uCl, uCd; uniform float uTime, uCov, uDisc;
     float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
     float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
     float fb(vec2 p){ float a=.5,s=0.; mat2 r=mat2(.8,.6,-.6,.8); for(int i=0;i<6;i++){ s+=a*n(p); p=r*p*2.05; a*=.5; } return s; }
     float cl(vec2 p){ float b = fb(p * .55 + 7.); return smoothstep(1. - uCov, 1.35 - uCov, fb(p + b * 1.3) * .75 + b * .45); }
     void main(){
      vec3 d = normalize(vD); float y = max(d.y, 0.), s = max(dot(d, uSunDir), 0.);
      vec3 c = mix(uHor, uZen, 1. - exp(-y * 3.6));
      c = mix(c, uSunC, pow(s, 5.) * .75 * exp(-y * 3.));
      c += uSunC * (pow(s, 60.) * .35 + pow(s, 900.) * 1.5);
      if (d.y > .015) {
       vec2 p = d.xz / (d.y + .12) * 1.15 + uTime * .0035; float q = cl(p);
       if (q > .002) { float lit = clamp(.62 + (q - cl(p + uSunDir.xz * .16)) * 1.5, 0., 1.);
        vec3 cc = mix(uCd, uCl, lit) + uSunC * pow(s, 12.) * .8;
        c = mix(c, cc, q * .92 * smoothstep(.015, .2, d.y)); }
       c += uSunC * smoothstep(.99985, .99995, s) * 22. * uDisc * (1. - q * .9);
      }
      c = mix(c, uGr, smoothstep(0., -.12, d.y) * (1. - uDisc));
      gl_FragColor = vec4(c, 1.);
     }`,
  }));
  m.frustumCulled = false; m.renderOrder = 1; // after opaque scenery, so hidden sky costs nothing
  return m;
}

/* ---------- Frame: scene (MSAA) -> ambient occlusion -> bloom -> grade ---------- */
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }';
export function makePipeline(renderer) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  const ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  const mid = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.13, 0.5, 1.15);
  const q = (fragmentShader, uniforms, toneMapped = false) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped }));
  const Z = 'uniform vec2 uNF; float lin(float d){ return uNF.x*uNF.y/(uNF.y - d*(uNF.y-uNF.x)); }';
  const nf = { value: new THREE.Vector2() }, px = { value: new THREE.Vector2() };
  const aoQ = q(`varying vec2 vUv; uniform sampler2D tD; uniform vec2 px, uT; ${Z}
   vec3 vp(vec2 u){ u = (floor(u*2./px)+.5)*px*.5; float z = lin(texture2D(tD, u).x); return vec3((u*2.-1.)*uT*z, -z); }
   void main(){
    vec3 P = vp(vUv); if (-P.z > 260.) { gl_FragColor = vec4(1.); return; }
    vec3 r = vp(vUv+vec2(px.x,0.))-P, l = P-vp(vUv-vec2(px.x,0.)), u = vp(vUv+vec2(0.,px.y))-P, d = P-vp(vUv-vec2(0.,px.y));
    vec3 N = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(d.z)?u:d));
    float R = 1.1 + -P.z*.012, sr = min(R/(uT.y*-P.z)*.5, .2), s = 0.;
    vec2 g_ = mod(floor(gl_FragCoord.xy), 4.); float a0 = mod((g_.x*4. + g_.y)*7., 16.)*.3927;
    for (int i=0;i<14;i++){ float k=(float(i)+.5)/14., a=a0+float(i)*2.4;
     vec2 q = vUv + vec2(cos(a)*uT.y/uT.x, sin(a))*sr*k; if (any(notEqual(q, clamp(q, vec2(0.), vec2(1.))))) continue;
     vec3 v = vp(q) - P; float vv = dot(v,v);
     s += max(dot(v,N) + P.z*.0015, 0.)/(vv+.02) * step(vv, R*R*2.); }
    float A = max(0., 1. - s*R*1.7/14.);
    gl_FragColor = vec4(mix(A, 1., smoothstep(120., 260., -P.z)));
   }`, { tD: { value: rt.depthTexture }, px, uNF: nf, uT: { value: new THREE.Vector2() } });
  const mix = q(`varying vec2 vUv; uniform sampler2D tC, tD, tA; uniform vec2 px; ${Z}
   void main(){ vec4 c = texture2D(tC, vUv); float z = lin(texture2D(tD, vUv).x), s = 0., w = 0.;
    for (int y=-2;y<2;y++) for (int x=-2;x<2;x++){ vec2 u = vUv + (vec2(x,y)+.5)*px; float k = 1./(.05 + abs(lin(texture2D(tD,u).x)-z)/z*8.); s += texture2D(tA,u).r*k; w += k; }
    float a = s/w; gl_FragColor = vec4(min(c.rgb,vec3(40.)) * mix(vec3(a), vec3(1.), .12 + .1*vec3(1.,.6,.3)*(1.-a)), 1.); }`,
  { tC: { value: rt.texture }, tD: { value: rt.depthTexture }, tA: { value: ao.texture }, px, uNF: nf });
  const out = q(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 px; uniform float uFade;
   vec3 s_(vec2 o){ return min(texture2D(tC, vUv + o*px*.5).rgb, 4.); }
   void main(){ vec3 c = texture2D(tC, vUv).rgb; vec2 p = vUv - .5;
    // contrast-limited sharpening: crisp edges without halos
    vec3 n = s_(vec2(0.,1.)), e = s_(vec2(1.,0.)), s = s_(vec2(0.,-1.)), w = s_(vec2(-1.,0.)), lo = min(min(n,s),min(e,w)), hi = max(max(n,s),max(e,w));
    if (max(c.r, max(c.g, c.b)) < 4.) c = clamp(c + (c - (n+e+s+w)*.25) * .55, min(lo,c)*.94, max(hi,c)*1.06); c *= 1. - dot(p,p)*.55; gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float l = dot(gl_FragColor.rgb, vec3(.2126,.7152,.0722));
    gl_FragColor.rgb = mix(vec3(l), gl_FragColor.rgb, 1.12) * uFade;
    gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)-.5)/200.;
   }`, { tC: { value: mid.texture }, px, uFade: { value: 1 } }, true);
  const v = new THREE.Vector2(), white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  return {
    fade: out.material.uniforms.uFade, low: false, // low: no ambient occlusion, no bloom
    resize() {
      renderer.getDrawingBufferSize(v); const w = Math.max(2, v.x), h = Math.max(2, v.y);
      rt.setSize(w, h); mid.setSize(w, h); ao.setSize(w >> 1, h >> 1); bloom.setSize(w >> 1, h >> 1); px.value.set(2 / w, 2 / h);
    },
    render(scene, cam) {
      nf.value.set(cam.near, cam.far);
      const t = Math.tan(cam.fov * Math.PI / 360); aoQ.material.uniforms.uT.value.set(t * cam.aspect, t);
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
      if (!this.low) { renderer.setRenderTarget(ao); aoQ.render(renderer); } mix.material.uniforms.tA.value = this.low ? white : ao.texture;
      renderer.setRenderTarget(mid); mix.render(renderer);
      if (!this.low) bloom.render(renderer, null, mid, 0, false);
      renderer.setRenderTarget(null); out.render(renderer);
    },
  };
}

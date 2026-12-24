export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(x, y, z = 0) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// Value noise, 0..1. `p` wraps the lattice so textures tile.
export function noise(x, y, p = 0, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const w = p ? (n) => ((n % p) + p) % p : (n) => n;
  const x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1);
  return lerp(lerp(hash(x0, y0, seed), hash(x1, y0, seed), u), lerp(hash(x0, y1, seed), hash(x1, y1, seed), u), v);
}

export function fbm(x, y, oct = 5, p = 0, seed = 0) {
  let a = 0.5, s = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y, p, seed + i);
    x *= 2; y *= 2; p *= 2; a *= 0.5;
  }
  return s / (1 - Math.pow(0.5, oct));
}

export const ridged = (x, y, oct = 5, seed = 0) => {
  let a = 0.5, s = 0;
  for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(noise(x, y, 0, seed + i) * 2 - 1)); x *= 2.03; y *= 2.03; a *= 0.5; }
  return s;
};

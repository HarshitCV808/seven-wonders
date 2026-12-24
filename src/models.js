// Scanned scenery from polyhaven.com (CC0), simplified. See public/models/README.md.
import * as THREE from 'three';

export const ROCKS = ['rock_07', 'rock_09', 'namaqualand_boulders_01'];
const cache = new Map();

/* loaded scene -> one entry per variant: { parts: [[geometry, material], ...], w, h, d }, standing on y = 0 and centred */
export function pack(scene) {
  scene.updateMatrixWorld(true);
  return scene.children.map((node) => {
    const parts = [], box = new THREE.Box3();
    node.traverse((o) => { if (!o.isMesh) return; o.geometry.applyMatrix4(o.matrixWorld).computeBoundingBox(); box.union(o.geometry.boundingBox); parts.push([o.geometry, o.material]); });
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()); for (const [g] of parts) g.translate(-c.x, -box.min.y, -c.z);
    return { parts, w: s.x, h: s.y, d: s.z };
  });
}
/* names -> { name: variants }. A model that fails to load is left out, and the site draws its own version instead. */
export async function loadModels(names = []) {
  const out = {}; if (!names.length) return out;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), loader = new GLTFLoader();
  await Promise.all(names.map(async (n) => {
    try {
      if (!cache.has(n)) { const m = pack((await loader.loadAsync(`${import.meta.env.BASE_URL}models/${n}/${n}.gltf`)).scene); for (const v of m) for (const [, t] of v.parts) for (const k of ['map', 'normalMap']) if (t[k]) t[k].anisotropy = 8; cache.set(n, m); }
      out[n] = cache.get(n);
    } catch (e) { console.warn(`Model ${n} did not load`, e); }
  }));
  return out;
}

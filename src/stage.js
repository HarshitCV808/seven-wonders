// A small studio that borrows the main renderer: draws one relic into a corner of the game canvas, then copies it out.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { rim, SIZE } from './relics.js';

export function makeStage(renderer, pmrem) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 10), sun = new THREE.DirectionalLight('#fff3e0', 2.2), turn = new THREE.Group();
  const room = new RoomEnvironment(); scene.environment = pmrem.fromScene(room, 0.04).texture; room.dispose(); scene.environmentIntensity = 0.5;
  sun.position.set(-1.5, 2.2, 2.4); scene.add(sun, turn); cam.position.z = (SIZE * 1.12) / Math.sin((13 * Math.PI) / 180);
  const white = new THREE.MeshBasicMaterial({ color: '#fff', side: THREE.DoubleSide, toneMapped: false }), dark = new THREE.Color(), off = new THREE.Color(0), size = new THREE.Vector2();
  let view, idle = true;

  /* renders w × h device pixels and paints them over the whole of ctx */
  function shoot(ctx, w, h, back) {
    const keep = renderer.toneMappingExposure, ink = rim.value, ratio = renderer.getPixelRatio(); renderer.getSize(size);
    scene.background = back; rim.value = off; renderer.toneMappingExposure = 1; cam.aspect = w / h; cam.updateProjectionMatrix();
    renderer.setRenderTarget(null); renderer.setViewport(0, 0, w / ratio, h / ratio); renderer.setScissor(0, 0, w / ratio, h / ratio); renderer.setScissorTest(true);
    renderer.render(scene, cam);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y); renderer.toneMappingExposure = keep; rim.value = ink;
    ctx.drawImage(renderer.domElement, 0, renderer.domElement.height - h, w, h, 0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  const draw = (dt = 0) => {
    if (!view) return; if (idle && !matchMedia('(prefers-reduced-motion: reduce)').matches) turn.rotation.y += dt * 0.5;
    const k = Math.min(devicePixelRatio, 2), w = Math.round((view.clientWidth || 400) * k), h = Math.round((view.clientHeight || 230) * k); if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
    shoot(view.getContext('2d'), Math.min(w, renderer.domElement.width), Math.min(h, renderer.domElement.height), dark.set('#d3dbd5'));
  };
  const spin = (x, y) => { idle = false; turn.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), x); turn.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), y); };
  const clear = () => { turn.clear(); view = null; };
  const show = (model, canvas) => {
    turn.clear(); turn.rotation.set(0.12, -0.35, 0); const m = model.clone(); m.rotation.set(0, 0, 0); turn.add(m); idle = true; view = canvas;
    canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = (e) => { if (canvas.hasPointerCapture(e.pointerId)) spin(e.movementX * 0.011, e.movementY * 0.011); };
    draw();
  };

  /* one relic -> { colour, line } images with clear backgrounds; the model is thrown away afterwards */
  function icon(model) {
    const N = 96, big = Math.min(384, renderer.domElement.width, renderer.domElement.height), make = () => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; return g; };
    turn.clear(); turn.rotation.set(0.12, -0.35, 0); turn.add(model);
    const a = make(), b = make(), line = make(); shoot(a, big, big, dark.set('#000')); scene.overrideMaterial = white; shoot(b, big, big, dark.set('#000')); scene.overrideMaterial = null;
    const c = a.getImageData(0, 0, N, N), m = b.getImageData(0, 0, N, N);
    for (let i = 0; i < c.data.length; i += 4) { const k = m.data[i]; for (let q = 0; q < 3; q++) c.data[i + q] = k ? Math.min(255, (c.data[i + q] * 255) / k) : 0; c.data[i + 3] = m.data[i + 3] = k; }
    a.putImageData(c, 0, 0); b.putImageData(m, 0, 0);
    for (let i = 0; i < 16; i++) line.drawImage(b.canvas, Math.cos((i / 8) * Math.PI) * 2.4, Math.sin((i / 8) * Math.PI) * 2.4); // swell, then cut the middle out
    line.globalCompositeOperation = 'source-in'; line.fillStyle = '#1b303c'; line.fillRect(0, 0, N, N); line.globalCompositeOperation = 'destination-out'; line.globalAlpha = 0.86; line.drawImage(b.canvas, 0, 0);
    turn.clear(); model.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    return { colour: a.canvas.toDataURL(), line: line.canvas.toDataURL() };
  }
  return { show, draw, clear, turn: spin, icon };
}

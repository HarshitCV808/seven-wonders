import * as THREE from 'three';
import { SITES } from './sites/index.js';
import { World, EYE, JUMP } from './world.js';
import { makePipeline, makeSky, shared } from './shading.js';
import { LAND } from './land.js';
import { makeRelic, relicName, rim } from './relics.js';
import { makeStage } from './stage.js';
import { loadModels } from './models.js';
import { startSound, toggleSound, quiet, step, chime } from './sound.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/* ---------- progress ---------- */
const KEY = 'seven-wonders';
let found = {};
try { found = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* unreadable save: start fresh */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(found)); } catch { /* private mode: progress lasts for this visit */ } };
const got = (s) => found[s.id] ?? [];

/* ---------- map and passport ---------- */
const LABEL = { taj: [4, 5], wall: [4, 1], petra: [4, 1.6], colosseum: [-4, -2], machu: [-4, 2], chichen: [-4, 1], christ: [4, 2] };
function drawMap(fresh) {
  const xy = (s) => [s.at[1] + 180, 90 - s.at[0]];
  let grat = ''; for (let x = 30; x < 360; x += 15) grat += `M${x} 0V180`; for (let y = 15; y < 180; y += 15) grat += `M0 ${y}H360`;
  $('#world').innerHTML = `<defs><pattern id="hatch" width="1.1" height="1.1" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="1.1" height="1.1" fill="#cdd8d3"/><path d="M0 .3H1.1" stroke="#8ba19e" stroke-width=".28"/></pattern></defs><path class="grat" d="${grat}"/><path class="land" d="${LAND}"/>`
    + SITES.map((s) => { const [x, y] = xy(s), [dx, dy] = LABEL[s.id]; return `<g class="pin" data-id="${s.id}" style="--c:${s.ink}"><circle class="hit" cx="${x}" cy="${y}" r="7"/><circle cx="${x}" cy="${y}" r="2.4"/><text x="${x + dx}" y="${y + dy}" text-anchor="${dx < 0 ? 'end' : 'start'}">${esc(s.name)}</text></g>`; }).join('');
  $('#passport').innerHTML = SITES.map((s, i) => {
    const n = got(s).length;
    return `<li><button data-id="${s.id}" style="--c:${s.ink};--r:${[-14, 9, -7, 12, -11, 6, -9][i]}deg"><b>${esc(s.name)}</b><small>${esc(s.place)}</small>${n === 3 ? `<span class="stamp${fresh === s.id ? ' new' : ''}">${esc(s.place.split(', ')[1])}<br>3 of 3</span>` : `<span class="n">${n} of 3 relics</span>`}<span class="finds">${s.relics.map((_, r) => `<img data-relic="${s.id} ${r}" alt="${got(s).includes(r) ? esc(relicName(s.id, r)) : 'Relic not found yet'}" width="44" height="44">`).join('')}</span></button></li>`;
  }).join('');
  drawIcons();
  $('#reset').hidden = !Object.keys(found).length;
}
/* Relic icons: outline until found, in colour after. Drawn once each, a few milliseconds per frame, then kept. */
const icons = new Map();
async function drawIcons() {
  for (const img of document.querySelectorAll('[data-relic]')) {
    const k = img.dataset.relic, [id, i] = k.split(' ');
    if (!icons.has(k)) { await frame(); if ($('#map').hidden || !img.isConnected) return; icons.set(k, stage.icon(makeRelic(id, +i))); }
    img.src = (found[id] ?? []).includes(+i) ? icons.get(k).colour : icons.get(k).line;
  }
}
const light = (e) => { const id = e.target.closest?.('[data-id]')?.dataset.id; for (const n of document.querySelectorAll('[data-id]')) n.classList.toggle('on', n.dataset.id === id); };
$('#map').addEventListener('pointerover', light); $('#map').addEventListener('focusin', light);
$('#map').addEventListener('click', (e) => { const id = e.target.closest('[data-id]')?.dataset.id; if (id) travel(SITES.find((s) => s.id === id)); });
$('#reset').onclick = () => { if (confirm('Clear all relics and stamps?')) { found = {}; save(); drawMap(); } };

/* ---------- renderer ---------- */
const canvas = $('#view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' }); } catch {
  $('#map header p').textContent = 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.'; throw new Error('WebGL unavailable');
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const pipe = makePipeline(renderer), pmrem = new THREE.PMREMGenerator(renderer);
const cam = new THREE.PerspectiveCamera(68, 1, 0.2, 14000); cam.rotation.order = 'YXZ'; cam.layers.enable(1);
const stage = makeStage(renderer, pmrem);
let low = false; try { low = localStorage.getItem(`${KEY}-quality`) === 'low'; } catch { /* default to high */ }
const sharpest = () => (low ? 1 : Math.min(devicePixelRatio, 2));
let scale = sharpest();
function resize() { renderer.setPixelRatio(scale); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); pipe.resize(); }
addEventListener('resize', resize);
function quality(l) {
  low = pipe.low = l; scale = sharpest(); resize(); frames = spent = before = 0; $('#quality').textContent = `Graphics: ${l ? 'Low' : 'High'}`; if (site) lit();
  try { localStorage.setItem(`${KEY}-quality`, l ? 'low' : 'high'); } catch { /* private mode */ }
}
const lit = () => rim.value.set(low ? '#000' : site.ink).multiplyScalar(1.1); // high: ink-coloured edge light; low: only the sprite
$('#quality').onclick = () => quality(!low);

/* ---------- travelling ---------- */
let site, world, relics = [], playing = false, busy = false;
const me = { p: new THREE.Vector3(), vy: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, eye: 0, stride: 0, air: false };
const frame = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); }); // still resolves in a hidden tab

async function travel(s) {
  if (busy) return; busy = true;
  $('#load p').textContent = `Travelling to ${s.place.split(', ')[1]}`; $('#load').hidden = false; $('#map').hidden = true;
  await frame(); await frame();
  leave(); if (scale !== sharpest()) { scale = sharpest(); resize(); } site = s; world = new World(await loadModels(s.models));
  const [az, el] = s.sun.map((d) => (d * Math.PI) / 180), k = s.sky, c = world.scene;
  shared.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  shared.uFogSun.value.set(k.fogSun); shared.uFogK.value = s.hazeK ?? 0; shared.uFogY.value = s.hazeY ?? 0;
  const sky = makeSky(k), box = new THREE.Scene(); box.add(sky); const u = sky.material.uniforms; u.uDisc.value = 0;
  const zen = u.uZen.value.clone(), g = (zen.r + zen.g + zen.b) / 3; u.uZen.value.lerp(new THREE.Color(g * 1.3, g * 1.22, g * 1.12), 0.5); // shade also catches light off the ground and haze
  world.env = pmrem.fromScene(box, 0, 0.1, 10); u.uDisc.value = 1; u.uZen.value.copy(zen);
  c.add(sky); c.environment = world.env.texture; c.environmentIntensity = s.env ?? 1.3; c.fog = new THREE.FogExp2(k.fog, s.haze);
  renderer.toneMappingExposure = s.exposure * 1.35;

  s.build(world); world.finish();
  const sun = new THREE.DirectionalLight(s.sunColor, s.sunI), R = s.shadowR, [sx, sz] = s.shadowC, sy = world.height(sx, sz);
  sun.target.position.set(sx, sy, sz); sun.position.copy(shared.uSunDir.value).multiplyScalar(R * 2.5).add(sun.target.position);
  Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 5 });
  sun.shadow.mapSize.setScalar(Math.min(4096, renderer.capabilities.maxTextureSize)); sun.shadow.bias = -0.0002; sun.shadow.normalBias = R * 0.0006; sun.shadow.radius = 1.6; sun.castShadow = true;
  c.add(sun, sun.target); renderer.shadowMap.needsUpdate = true; // scenery is static: one shadow render per site

  relics = s.relics.map((r, i) => {
    const [x, z, y] = r.at, g = new THREE.Group(); g.position.set(x, world.ground(x, z, y ?? world.height(x, z)) + 0.75, z);
    const model = makeRelic(s.id, i), h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: new THREE.Color(s.ink).lerp(new THREE.Color('#fff'), 0.25), blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 })); h.scale.setScalar(1.5); g.add(model, h);
    if (!got(s).includes(i)) stage.show(model, $('#relic')); // warm up its shaders now, not at the moment of pickup
    g.visible = !got(s).includes(i); c.add(g); return { ...r, i, g, model, h };
  });
  lit();
  const [x, z, yaw] = s.spawn; me.p.set(x, world.ground(x, z, 1e4), z); Object.assign(me, { yaw, pitch: 0.04, vx: 0, vy: 0, vz: 0, eye: me.p.y + EYE, air: false });
  look(); await renderer.compileAsync(c, cam); pipe.render(c, cam);
  $('#where strong').textContent = s.name; $('#where span').textContent = `${s.place}. ${s.when}`; $('#pause h2').textContent = s.name;
  $('#fact').style.setProperty('--c', s.ink); $('#load').hidden = true; $('#hud').hidden = false; tally(); $('#go').textContent = 'Start exploring'; pause(); frames = spent = before = 0; busy = false;
}
function leave() {
  if (!world) return; stage.clear();
  world.scene.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { if (o.isReflector) o.dispose(); m.dispose(); } o.isInstancedMesh && o.dispose(); o.shadow?.dispose?.(); });
  world.env.dispose(); world = null;
}
let glowTex;
function glow() {
  if (glowTex) return glowTex; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(0.25, '#fff6'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return (glowTex = new THREE.CanvasTexture(c));
}

/* ---------- play, pause, relics ---------- */
const keys = new Set(); let near = null, drag = false, card = false;
function tally() {
  const n = got(site).length, next = relics.find((r) => !got(site).includes(r.i));
  $('#count').textContent = `${n} of 3 relics`; $('#clue').textContent = next ? next.clue : 'Every relic found. Stay as long as you like, or press Esc to go back to the map.';
}
function play() {
  startSound(); playing = true; me.vx = me.vz = 0; $('#pause').hidden = true; $('#go').textContent = 'Keep exploring'; document.activeElement?.blur();
  if (!card) grab();
}
function grab() {
  canvas.requestPointerLock?.()?.catch?.(() => {}); // refused (e.g. in an embed)? dragging still looks around
}
function pause() { playing = false; keys.clear(); drag = false; $('#pause').hidden = false; $('#go').focus(); quiet(true); }
function take() {
  if (card) { card = false; $('#fact').hidden = true; stage.clear(); grab(); return; }
  if (!near) return;
  found[site.id] = [...got(site), near.i]; save(); near.g.visible = false; chime(); card = true; keys.clear(); drag = false; document.exitPointerLock?.(); // hand the cursor back so the relic can be turned
  $('#fact h2').textContent = near.title; $('#fact p').textContent = near.text; $('#fact').hidden = false; $('#relic').setAttribute('aria-label', `${relicName(site.id, near.i)}. Drag, or use the arrow keys, to turn it.`); stage.show(near.model, $('#relic')); near = null; $('#prompt').hidden = true; tally();
}
$('#go').onclick = play; $('#fact button').onclick = take;
$('#home').onclick = () => { const full = got(site).length === 3; $('#pause').hidden = $('#hud').hidden = $('#fact').hidden = true; card = false; drawMap(full && site.id); $('#map').hidden = false; leave(); };
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing && !card) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', () => { if (!playing || card) return; drag = true; if (!document.pointerLockElement) grab(); });
addEventListener('pointerup', () => { drag = false; });
addEventListener('pointermove', (e) => {
  if (!playing || card || !(document.pointerLockElement || drag)) return;
  me.yaw -= e.movementX * 0.0021; me.pitch = THREE.MathUtils.clamp(me.pitch - e.movementY * 0.0021, -1.5, 1.5);
});
addEventListener('keydown', (e) => {
  if (!world || busy) return;
  if (e.code === 'Escape' && !e.repeat && card && playing) { take(); return; }
  if (e.code === 'Escape' && !e.repeat) { if (playing) document.pointerLockElement ? document.exitPointerLock() : pause(); return; }
  if (!playing) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (card && e.code.startsWith('Arrow')) { stage.turn({ ArrowLeft: -0.15, ArrowRight: 0.15 }[e.code] ?? 0, { ArrowUp: -0.15, ArrowDown: 0.15 }[e.code] ?? 0); return; }
  keys.add(e.code); if (e.repeat) return;
  if (e.code === 'KeyE') take(); if (e.code === 'KeyM') toggleSound();
});
addEventListener('keyup', (e) => keys.delete(e.code));

/* ---------- loop ---------- */
const down = (...k) => k.some((q) => keys.has(q));
function look() { cam.position.set(me.p.x, me.eye, me.p.z); cam.rotation.set(me.pitch, me.yaw, 0); cam.updateMatrixWorld(); }
function walk(dt) {
  const f = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown'), r = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'), l = Math.hypot(f, r) || 1, run = down('ShiftLeft', 'ShiftRight'), v = run ? 9.5 : 4.2;
  const s = Math.sin(me.yaw), c = Math.cos(me.yaw), k = 1 - Math.exp(-dt * (me.air ? 2.5 : 11));
  me.vx += (((-s * f + c * r) / l) * v - me.vx) * k; me.vz += (((-c * f - s * r) / l) * v - me.vz) * k;
  const x = me.p.x, z = me.p.z; if (Math.hypot(me.vx, me.vz) > 0.02) world.move(me.p, me.vx * dt, me.vz * dt);
  const went = Math.hypot(me.p.x - x, me.p.z - z), g = world.ground(me.p.x, me.p.z, me.p.y);
  if (!me.air && down('Space')) { me.vy = JUMP; me.air = true; }
  if (!me.air && me.p.y - g > 0.7) me.air = true; // walked off an edge
  if (me.air) { if (world.fall(me, dt)) { me.air = false; step(); } } else me.p.y = g; // fall() also stops a jump at the ceiling
  if (!me.air) { me.stride += went; if (me.stride > (run ? 2.3 : 1.45)) { me.stride = 0; step(); } }
  const bob = me.air ? 0 : Math.sin((me.stride / (run ? 2.3 : 1.45)) * Math.PI) * 0.035 * Math.min(1, went / dt / 4), to = me.p.y + EYE + bob;
  me.eye = me.air ? to : THREE.MathUtils.lerp(me.eye, to, 1 - Math.exp(-dt * 14));
  const wide = run && went / dt > 6 ? 74 : 68; if (Math.abs(cam.fov - wide) > 0.05) { cam.fov += (wide - cam.fov) * (1 - Math.exp(-dt * 6)); cam.updateProjectionMatrix(); }
}
let last = performance.now(), frames = 0, spent = 0, before = 0;
/* Below ~45 fps, trade resolution for smoothness, but never below one pixel per point, and only while it helps. */
function adapt(raw) {
  if (before < 0 || raw > 0.2) return;
  spent += raw; if (++frames < 90) return;
  const avg = spent / frames; frames = spent = 0;
  if (before && avg > before * 0.93) { scale = Math.min(sharpest(), scale / 0.85); before = -1; resize(); return; } // no gain (e.g. a 30 fps battery cap): undo and stop
  if (avg > 0.022 && scale > 1) { before = avg; scale = Math.max(1, scale * 0.85); resize(); } else before = 0;
}
function tick(now) {
  requestAnimationFrame(tick);
  const raw = (now - last) / 1000, dt = Math.min(raw, 0.05); last = now;
  if (!world || busy) return;
  shared.uTime.value += dt; for (const t of world.ticks) t(dt);
  if (playing) {
    if (card) stage.draw(dt); else walk(dt); // the world waits while the card is open
    near = null;
    for (const r of relics) if (r.g.visible) { r.model.rotation.y += dt * 0.8; r.h.material.opacity = low ? 0.7 : 0.7 + Math.sin(shared.uTime.value * 2.2) * 0.2; if (Math.hypot(r.g.position.x - me.p.x, r.g.position.z - me.p.z) < 2.3 && Math.abs(r.g.position.y - me.p.y) < 2.4) near = r; }
    $('#prompt').hidden = !near || card;
    adapt(raw);
  }
  look(); pipe.render(world.scene, cam);
}
if (!matchMedia('(any-pointer: fine)').matches) $('#map header p').textContent = 'You can look around the map here, but walking the sites needs a computer with a keyboard and mouse.';
quality(low); drawMap(); requestAnimationFrame(tick);
if (import.meta.env.DEV) window.wonders = { me, cam, renderer, get world() { return world; }, go: (id) => travel(SITES.find((s) => s.id === id)), scale: () => scale, render: () => { look(); pipe.render(world.scene, cam); },
  stand(x, z, yaw, pitch = 0, y = 1e4) { me.p.set(x, world.ground(x, z, y), z); me.eye = me.p.y + EYE; me.yaw = yaw; me.pitch = pitch; },
  fly(x, y, z, yaw, pitch) { me.p.set(x, y - EYE, z); me.eye = y; me.yaw = yaw; me.pitch = pitch; } };

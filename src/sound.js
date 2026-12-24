// Wind, footsteps and a chime, all synthesised. Starts on the first click, as browsers require.
let ac, out, noiseBuf, muted = false;
export function startSound() {
  if (ac) return ac.resume();
  ac = new AudioContext(); out = ac.createGain(); out.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = (b + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = b * 4; }
  const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.5;
  const g = ac.createGain(); g.gain.value = 0.1;
  for (const [hz, amt, to] of [[0.09, 0.05, g.gain], [0.13, 220, f.frequency]]) { const o = ac.createOscillator(), k = ac.createGain(); o.frequency.value = hz; k.gain.value = amt; o.connect(k).connect(to); o.start(); }
  s.connect(f).connect(g).connect(out); s.start(); setMuted(muted);
}
const setMuted = (m) => { muted = m; if (out) out.gain.value = m ? 0 : 0.8; };
export const toggleSound = () => setMuted(!muted);
export const quiet = (q) => ac && (q ? ac.suspend() : ac.resume());
export function step() {
  if (!ac) return; const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.playbackRate.value = 2.5 + Math.random(); f.type = 'bandpass'; f.frequency.value = 500 + Math.random() * 500; f.Q.value = 0.8;
  g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.13); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 3, 0.15);
}
export function chime() {
  if (!ac) return; const t = ac.currentTime;
  [523.3, 784, 1046.5].forEach((hz, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = hz; g.gain.setValueAtTime(0, t + i * 0.09); g.gain.linearRampToValueAtTime(0.13, t + i * 0.09 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 1.4); o.connect(g).connect(out); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 1.5); });
}

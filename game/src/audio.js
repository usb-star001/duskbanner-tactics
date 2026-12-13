// Procedural WebAudio sound: every effect is generated in code. No audio files, no network.
let ctx = null;
let muted = false;
let musicTimer = null;

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const a = ac(), t = a.currentTime + delay;
  const osc = a.createOscillator(), g = a.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noise(dur, vol = 0.15, freq = 800, delay = 0) {
  if (muted) return;
  const a = ac(), t = a.currentTime + delay;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = a.createGain(); g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.08); },
  move() { noise(0.09, 0.06, 500); tone(180, 0.06, 'sine', 0.05, 120, 0.02); },
  hit() { noise(0.14, 0.2, 1400); tone(220, 0.12, 'square', 0.07, 90); },
  miss() { noise(0.12, 0.08, 2400); },
  heal() { tone(520, 0.18, 'sine', 0.09, 780); tone(780, 0.22, 'sine', 0.07, 1040, 0.08); },
  death() { tone(300, 0.3, 'sawtooth', 0.08, 60); noise(0.25, 0.1, 400, 0.05); },
  level() { [523, 659, 784].forEach((f, i) => tone(f, 0.14, 'triangle', 0.09, null, i * 0.07)); },
  phase() { tone(440, 0.12, 'triangle', 0.09); tone(587, 0.16, 'triangle', 0.09, null, 0.1); },
  victory() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, null, i * 0.12)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.26, 'triangle', 0.09, null, i * 0.14)); },
  deny() { tone(160, 0.1, 'square', 0.06, 120); },
};

// Quiet dusk loop: two detuned pads on a slow minor progression.
export function startMusic() {
  if (musicTimer) return;
  const chords = [[110, 165, 220], [98, 147, 196], [87, 131, 175], [110, 165, 220]];
  let i = 0;
  const play = () => {
    if (!muted) for (const f of chords[i % chords.length]) tone(f, 3.6, 'sine', 0.022);
    i += 1;
  };
  play();
  musicTimer = setInterval(play, 3800);
}

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

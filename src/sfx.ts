// Sound effects made on the spot from simple tones and noise. No sound files.

let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

/** Browsers only allow sound after a tap or click, so the menu button calls this. */
export function unlockAudio() {
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { ctx = null; }
}

function tone(freq: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur: number, vol: number, cutoff: number) {
  if (!ctx) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  f.type = 'lowpass'; f.frequency.value = cutoff;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(ctx.destination);
  s.start(t); s.stop(t + dur);
}

export const sfx: Record<string, () => void> = {
  chomp: () => { noise(0.09, 0.35, 1800); tone(180, 70, 0.1, 'square', 0.12); },
  jab: () => { tone(900, 1700, 0.07, 'triangle', 0.14); },
  stomp: () => { tone(110, 35, 0.35, 'sine', 0.5); noise(0.3, 0.4, 500); },
  dive: () => { tone(1200, 300, 0.15, 'triangle', 0.16); noise(0.12, 0.2, 2500); },
  hit: () => { tone(320, 140, 0.08, 'square', 0.1); },
  clink: () => { tone(2200, 1900, 0.09, 'triangle', 0.14); tone(3100, 2800, 0.07, 'sine', 0.08, 0.02); },
  crack: () => { noise(0.18, 0.4, 3500); tone(500, 120, 0.15, 'sawtooth', 0.1); },
  miss: () => { tone(500, 380, 0.08, 'sine', 0.06); },
  grounded: () => { tone(700, 150, 0.25, 'sawtooth', 0.09); },
  block: () => { noise(0.3, 0.45, 600); tone(70, 45, 0.35, 'sine', 0.35); },
  boulder: () => { noise(0.4, 0.5, 900); tone(90, 40, 0.3, 'sine', 0.3); },
  enemyDead: () => { tone(500, 900, 0.08, 'square', 0.09); tone(900, 1400, 0.1, 'square', 0.08, 0.07); },
  windup: () => { tone(240, 420, 0.18, 'sawtooth', 0.04); },
  heroHurt: () => { tone(300, 110, 0.22, 'sawtooth', 0.16); },
  heroBack: () => { tone(400, 800, 0.15, 'sine', 0.14); tone(800, 1200, 0.15, 'sine', 0.12, 0.12); },
  splash: () => { noise(0.35, 0.35, 1400); },
  bridge: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.14, i * 0.09)); noise(0.5, 0.2, 600); },
  ping: () => { tone(1100, 1100, 0.1, 'sine', 0.14); tone(1500, 1500, 0.14, 'sine', 0.12, 0.1); },
  win: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.25, 'triangle', 0.16, i * 0.12)); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.16, i * 0.18)); },
};

// Sounds for the generated levels.
Object.assign(sfx, {
  gate: () => { noise(0.3, 0.3, 700); tone(200, 320, 0.25, 'triangle', 0.14); },
  gust: () => { noise(0.35, 0.22, 1400); },
  blob: () => { noise(0.3, 0.4, 500); tone(160, 60, 0.25, 'sawtooth', 0.15); },
  burn: () => { noise(0.4, 0.35, 900); tone(220, 90, 0.3, 'sawtooth', 0.12); },
  rock: () => { tone(120, 45, 0.2, 'sine', 0.35); noise(0.2, 0.35, 400); },
  bonk: () => { tone(180, 70, 0.18, 'sine', 0.3); noise(0.12, 0.25, 700); },
  ice: () => { noise(0.25, 0.35, 5200); [1568, 2093, 2637].forEach((f, i) => tone(f, f * 0.8, 0.1, 'triangle', 0.08, i * 0.04)); },
  vine: () => { noise(0.2, 0.3, 2600); tone(260, 120, 0.12, 'square', 0.07); },
  egg: () => { tone(880, 1320, 0.1, 'sine', 0.16); tone(1320, 1760, 0.14, 'sine', 0.14, 0.09); },
  beacon: () => { [659, 988].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.15, i * 0.1)); },
  exitOpen: () => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, f, 0.2, 'sine', 0.14, i * 0.08)); },
  arenaLock: () => { tone(160, 90, 0.4, 'sawtooth', 0.14); noise(0.3, 0.3, 600); },
  arenaClear: () => { [392, 523, 659].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.15, i * 0.09)); },
  shellBack: () => { tone(1400, 2200, 0.2, 'triangle', 0.12); },
  heroGhost: () => { tone(500, 900, 0.5, 'sine', 0.14); tone(750, 1350, 0.5, 'sine', 0.08, 0.05); },
  spook: () => { tone(300, 180, 0.25, 'sine', 0.16); tone(450, 270, 0.25, 'sine', 0.08); },
  shrine: () => { [523, 659, 784, 1047, 1568].forEach((f, i) => tone(f, f, 0.3, 'sine', 0.15, i * 0.1)); },
  stagger: () => { tone(900, 1500, 0.07, 'square', 0.1); noise(0.08, 0.2, 3000); },
  heartDrop: () => { tone(700, 1000, 0.1, 'sine', 0.08); },
  heart: () => { tone(660, 990, 0.12, 'sine', 0.16); tone(990, 1320, 0.14, 'sine', 0.12, 0.1); },
  ram: () => { noise(0.25, 0.4, 500); tone(140, 320, 0.22, 'sawtooth', 0.14); },
  shield: () => { tone(520, 1040, 0.25, 'sine', 0.14); tone(780, 1560, 0.25, 'sine', 0.08, 0.04); },
  shieldHit: () => { tone(1300, 900, 0.1, 'triangle', 0.12); },
  shieldEnd: () => { tone(900, 400, 0.2, 'sine', 0.1); },
  gem: () => { tone(1568, 2093, 0.09, 'sine', 0.08, 0.06); },
  emote: () => { tone(900, 1300, 0.08, 'sine', 0.1); },
  relic: () => { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.5, 0.22, 'triangle', 0.14, i * 0.07)); },
  slam: () => { tone(90, 30, 0.45, 'sine', 0.55); noise(0.4, 0.45, 450); },
});

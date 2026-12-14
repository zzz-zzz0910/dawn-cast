// Dawn Cast — every sound is synthesized with WebAudio: water, wood, line
// and a soft pentatonic pluck for the catch. No audio files, no network.

let ctx = null;
let master = null;
let muted = false;
let waterNodes = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
  startWater();
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.55;
}
export const isMuted = () => muted;

function noiseBuffer(seconds) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

// A looping hush of lapping water: filtered noise, slowly breathing.
function startWater() {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(4);
  src.loop = true;
  const filt = ctx.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.value = 420;
  const gain = ctx.createGain();
  gain.gain.value = 0.05;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.13;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.022;
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(filt).connect(gain).connect(master);
  src.start();
  lfo.start();
  waterNodes = { src, gain };
}

function tone(freq, { type = 'sine', dur = 0.25, vol = 0.2, slideTo = null, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function splash(vol = 0.25, dur = 0.35, freq = 1400) {
  if (!ctx || muted) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(dur);
  const filt = ctx.createBiquadFilter();
  filt.type = 'bandpass';
  filt.frequency.setValueAtTime(freq, ctx.currentTime);
  filt.frequency.exponentialRampToValueAtTime(300, ctx.currentTime + dur);
  filt.Q.value = 0.8;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  src.connect(filt).connect(gain).connect(master);
  src.start();
}

export const sfx = {
  castWhoosh() { splash(0.10, 0.4, 2200); },
  plop() { tone(320, { dur: 0.16, vol: 0.16, slideTo: 90 }); splash(0.14, 0.22, 900); },
  nibble() { tone(660, { type: 'triangle', dur: 0.07, vol: 0.05 }); },
  bite() { tone(1180, { type: 'square', dur: 0.09, vol: 0.07 }); tone(1560, { type: 'square', dur: 0.12, vol: 0.07, delay: 0.09 }); splash(0.2, 0.3, 1100); },
  hook() { tone(520, { type: 'triangle', dur: 0.14, vol: 0.18, slideTo: 880 }); },
  reelTick() { tone(1900 + Math.random() * 500, { type: 'square', dur: 0.025, vol: 0.025 }); },
  surge() { splash(0.16, 0.4, 700); },
  snap() { tone(1400, { type: 'sawtooth', dur: 0.18, vol: 0.12, slideTo: 200 }); splash(0.2, 0.4, 600); },
  escape() { tone(392, { type: 'triangle', dur: 0.3, vol: 0.12, slideTo: 262 }); },
  // A little pentatonic arpeggio; rarer fish climb higher.
  catchFanfare(rarity) {
    const base = { common: 523, uncommon: 587, rare: 659, epic: 784, legendary: 880 }[rarity] || 523;
    const steps = [1, 1.25, 1.5, 2];
    steps.forEach((m, i) => tone(base * m, { type: 'triangle', dur: 0.5, vol: 0.16, delay: i * 0.09 }));
    if (rarity === 'epic' || rarity === 'legendary') {
      tone(base * 2.5, { type: 'triangle', dur: 0.8, vol: 0.14, delay: 0.38 });
      tone(base * 3, { type: 'sine', dur: 1.0, vol: 0.1, delay: 0.5 });
    }
    splash(0.22, 0.45, 1000);
  },
  coin() { tone(1568, { type: 'square', dur: 0.07, vol: 0.06 }); tone(2093, { type: 'square', dur: 0.16, vol: 0.06, delay: 0.07 }); },
  buy() { tone(784, { type: 'triangle', dur: 0.15, vol: 0.14 }); tone(1175, { type: 'triangle', dur: 0.3, vol: 0.14, delay: 0.1 }); },
  denied() { tone(196, { type: 'square', dur: 0.16, vol: 0.07 }); },
  duskBell() { tone(392, { type: 'sine', dur: 1.6, vol: 0.16 }); tone(587, { type: 'sine', dur: 1.2, vol: 0.07, delay: 0.02 }); },
  click() { tone(880, { type: 'triangle', dur: 0.05, vol: 0.06 }); },
};

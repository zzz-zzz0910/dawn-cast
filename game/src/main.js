// Dawn Cast — game logic and interface. One lake day at a time: charge a
// cast, read the bobber, set the hook, play the tension, weigh the catch,
// then sell the haul at dusk and upgrade the tackle for tomorrow.

import {
  W, H, WATER_Y, DAY_SECONDS, GOAL_COINS, SPECIES, SHOP, RARITY_COLOR,
  clamp, lerp, makeRng, rodStats, baitStats, lanternSeconds,
  rollSpecies, rollWeight, fishValue, fmtKg,
} from './data.js';
import { drawLake, drawForeground, drawDockAndAngler, drawLine, drawBobber, drawFish, drawParticles, palette } from './scene.js';
import { initAudio, setMuted, isMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const rng = makeRng(Number(params.get('seed')) || (Math.random() * 1e9) | 0);

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

// ---------------------------------------------------------------- state
const G = {
  mode: 'title',            // title | play | dayend
  overlay: null,            // null | log | shop
  paused: false,
  day: 1,
  dayT: 0.02,               // 0 dawn .. 1 dusk
  dayLen: DAY_SECONDS,
  coins: 0,
  lifetime: 0,
  goalCelebrated: false,
  caughtToday: [],          // {sp, kg, value}
  log: {},                  // species id -> {count, best}
  upgrades: { rod: 0, bait: 0, lantern: 0 },
  phase: 'idle',            // idle|charging|casting|waiting|bite|reeling|caught
  power: 0, powerDir: 1,
  bobber: { x: 0, y: WATER_Y, fromX: 0, fromY: 0, toX: 0, t: 0 },
  biteIn: 0, nibbleIn: 0, biteWindow: 0,
  fish: null,               // {sp, kg, value} on the line
  progress: 0, tension: 0, pulling: false, pullTimer: 0,
  rodBend: 0,
  catchCard: null, cardT: 0,
  toast: '', toastT: 0,
  held: false,
  buttons: [],
  particles: [], ripples: [],
  ambient: [],
  jumper: null, jumpIn: 4,
  reelTickIn: 0,
  time: 0,
  frozen: false,
};
for (const sp of SPECIES) G.log[sp.id] = { count: 0, best: 0 };

for (let i = 0; i < 6; i++) {
  G.ambient.push({
    x: 500 + rng() * 730, y: WATER_Y + 52 + rng() * 140,
    len: 40 + rng() * 52, dir: rng() < 0.5 ? 1 : -1,
    speed: 14 + rng() * 26, ph: rng() * 6.28,
    sp: SPECIES[(rng() * 5) | 0],
  });
}

const basketValue = () => G.caughtToday.reduce((s, c) => s + c.value, 0);
const say = (msg) => { statusEl.textContent = msg; };
function toast(msg) { G.toast = msg; G.toastT = 2.6; say(msg); }

// ---------------------------------------------------------------- effects
function splash(x, y, n = 16, color = 'rgba(240,248,255,A)', spread = 130) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (rng() - 0.5) * 1.7;
    const v = spread * (0.4 + rng() * 0.9);
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      age: 0, life: 0.45 + rng() * 0.5, size: 1.6 + rng() * 3.2,
      color, grav: 620, shrink: true,
    });
  }
  G.ripples.push({ x, y: y + 3, age: 0, life: 1.5, max: 64 });
}
function sparkle(x, y, n = 22) {
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.29, v = 30 + rng() * 110;
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      age: 0, life: 0.6 + rng() * 0.7, size: 1.8 + rng() * 2.6,
      color: 'rgba(255,214,110,A)', grav: -30, shrink: true,
    });
  }
}

// ---------------------------------------------------------------- flow
function startDay() {
  G.mode = 'play';
  G.overlay = null;
  G.phase = 'idle';
  G.dayT = 0.015;
  G.dayLen = DAY_SECONDS + lanternSeconds(G.upgrades.lantern);
  G.caughtToday = [];
  G.fish = null;
  toast(`Day ${G.day} — first light on the lake`);
  say(`Day ${G.day}. Hold to charge a cast, release to throw.`);
}

function endDay() {
  G.mode = 'dayend';
  G.phase = 'idle';
  G.fish = null;
  sfx.duskBell();
  say(`Dusk. You caught ${G.caughtToday.length} fish worth ${basketValue()} coins.`);
}

function sellBasket() {
  const v = basketValue();
  if (v <= 0) { sfx.denied(); return; }
  G.coins += v;
  G.lifetime += v;
  G.caughtToday = [];
  sfx.coin();
  toast(`Sold the day's catch for ${v} coins`);
  if (G.lifetime >= GOAL_COINS && !G.goalCelebrated) {
    G.goalCelebrated = true;
    setTimeout(() => toast('★ Lake Legend! 600 coins earned — the lake knows your name'), 900);
  }
}

function buyUpgrade(shelf) {
  const lvl = G.upgrades[shelf.id];
  const next = shelf.levels[lvl + 1];
  if (!next) return;
  if (G.coins < next.price) { sfx.denied(); toast(`Not enough coins for the ${next.name}`); return; }
  G.coins -= next.price;
  G.upgrades[shelf.id] = lvl + 1;
  if (shelf.id === 'lantern' && G.mode === 'play') G.dayLen = DAY_SECONDS + lanternSeconds(lvl + 1);
  sfx.buy();
  toast(`${next.name} — ${next.note}`);
}

// ---------------------------------------------------------------- fishing
function beginCharge() {
  if (G.phase !== 'idle') return;
  G.phase = 'charging';
  G.power = 0;
  G.powerDir = 1;
}

function releaseCast() {
  if (G.phase !== 'charging') return;
  const toX = 470 + (G.power / 100) * 695;
  G.bobber = { x: 506, y: 292, fromX: 506, fromY: 292, toX, t: 0 };
  G.phase = 'casting';
  sfx.castWhoosh();
}

function landBobber() {
  G.bobber.x = G.bobber.toX;
  G.bobber.y = WATER_Y + 2;
  G.phase = 'waiting';
  const depth01 = clamp((G.bobber.x - 470) / 695, 0, 1);
  const speed = baitStats(G.upgrades.bait).biteSpeed;
  G.biteIn = (2.4 + rng() * 5.2) / speed * (1 - depth01 * 0.18);
  G.nibbleIn = 0.8 + rng() * 1.4;
  splash(G.bobber.x, WATER_Y, 14);
  sfx.plop();
  say('The bobber settles. Watch it…');
}

function startBite() {
  const depth01 = clamp((G.bobber.x - 470) / 695, 0, 1);
  const sp = rollSpecies(rng, depth01, G.dayT, G.upgrades.bait);
  const kg = rollWeight(rng, sp);
  G.fish = { sp, kg, value: fishValue(sp, kg) };
  G.phase = 'bite';
  G.biteWindow = 0.95;
  splash(G.bobber.x, WATER_Y, 20, 'rgba(240,248,255,A)', 170);
  G.ripples.push({ x: G.bobber.x, y: WATER_Y + 4, age: 0, life: 0.9, max: 88 });
  sfx.bite();
  say('A bite! Click now to set the hook!');
}

function hookFish() {
  G.phase = 'reeling';
  G.progress = 4;
  G.tension = 12;
  G.pulling = false;
  G.pullTimer = 0.7 + rng() * 0.8;
  sfx.hook();
  say(`Hooked! Hold to reel, ease off when it surges.`);
}

function loseFish(reason) {
  const name = G.fish ? G.fish.sp.name : 'fish';
  G.fish = null;
  G.phase = 'idle';
  G.rodBend = 0;
  if (reason === 'snap') { sfx.snap(); toast(`The line snapped — the ${name} is gone!`); }
  else if (reason === 'missed') { sfx.escape(); toast('Too slow — it spat the hook and left'); }
  else { sfx.escape(); toast(`The ${name} slipped away…`); }
}

function landFish() {
  const { sp, kg, value } = G.fish;
  const entry = G.log[sp.id];
  const isNew = entry.count === 0;
  const isRecord = kg > entry.best && entry.count > 0;
  entry.count += 1;
  entry.best = Math.max(entry.best, kg);
  G.caughtToday.push({ sp, kg, value });
  G.catchCard = { sp, kg, value, isNew, isRecord, n: G.caughtToday.length };
  G.cardT = 3.4;
  G.phase = 'caught';
  G.fish = null;
  G.rodBend = 0;
  splash(452, WATER_Y, 30, 'rgba(240,248,255,A)', 210);
  sparkle(452, WATER_Y - 60, sp.rarity === 'common' ? 12 : 30);
  if (sp.rarity === 'epic' || sp.rarity === 'legendary') sparkle(W / 2, 300, 42);
  sfx.catchFanfare(sp.rarity);
  say(`Caught a ${sp.name}, ${fmtKg(kg)}, worth ${value} coins. Catch number ${G.caughtToday.length} today.`);
}

// ---------------------------------------------------------------- update
function update(dt) {
  G.time += dt;
  const t = G.time;

  // ambient life
  for (const f of G.ambient) {
    f.x += f.dir * f.speed * dt;
    f.y += Math.sin(t * 0.8 + f.ph) * 6 * dt;
    if (f.x > W + 90) { f.x = -90; }
    if (f.x < -90) { f.x = W + 90; }
  }
  G.jumpIn -= dt;
  if (!G.jumper && G.jumpIn <= 0 && G.mode !== 'title') {
    const nearBobber = (G.phase === 'waiting' || G.phase === 'bite') && rng() < 0.6;
    G.jumper = {
      x: nearBobber ? G.bobber.x + (rng() - 0.5) * 160 : 560 + rng() * 560,
      t: 0, dur: 0.85, dir: rng() < 0.5 ? 1 : -1,
      sp: SPECIES[(rng() * 6) | 0], len: 74 + rng() * 46,
    };
    splash(G.jumper.x, WATER_Y, 10, 'rgba(240,248,255,A)', 110);
  }
  if (G.jumper) {
    G.jumper.t += dt / G.jumper.dur;
    if (G.jumper.t >= 1) {
      splash(G.jumper.x + G.jumper.dir * 60, WATER_Y, 14, 'rgba(240,248,255,A)', 130);
      sfx.plop();
      G.jumper = null;
      G.jumpIn = 3.5 + rng() * 6;
    }
  }
  for (const p of G.particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.grav * dt;
  }
  G.particles = G.particles.filter((p) => p.age < p.life);
  for (const r of G.ripples) r.age += dt;
  G.ripples = G.ripples.filter((r) => r.age < r.life);
  if (G.toastT > 0) G.toastT -= dt;

  if (G.mode !== 'play' || G.paused || G.overlay) return;

  // the day advances; dusk waits for a quiet moment to close the day
  G.dayT = clamp(G.dayT + dt / G.dayLen, 0, 1);
  if (G.dayT >= 1 && (G.phase === 'idle' || G.phase === 'caught')) { endDay(); return; }

  switch (G.phase) {
    case 'charging': {
      G.power += G.powerDir * dt * 88;
      if (G.power >= 100) { G.power = 100; G.powerDir = -1; }
      if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
      G.rodBend = lerp(G.rodBend, 0.12 + (G.power / 100) * 0.3, dt * 8);
      break;
    }
    case 'casting': {
      const b = G.bobber;
      b.t += dt / 0.78;
      const p = clamp(b.t, 0, 1);
      b.x = lerp(b.fromX, b.toX, p);
      b.y = lerp(b.fromY, WATER_Y + 2, p) - Math.sin(p * Math.PI) * 150;
      G.rodBend = lerp(G.rodBend, 0.05, dt * 6);
      if (b.t >= 1) landBobber();
      break;
    }
    case 'waiting': {
      G.biteIn -= dt;
      G.nibbleIn -= dt;
      if (G.nibbleIn <= 0 && G.biteIn > 0.7) {
        G.nibbleIn = 0.9 + rng() * 1.8;
        G.ripples.push({ x: G.bobber.x, y: WATER_Y + 4, age: 0, life: 1.1, max: 34 });
        sfx.nibble();
      }
      if (G.biteIn <= 0) startBite();
      break;
    }
    case 'bite': {
      G.biteWindow -= dt;
      if (G.biteWindow <= 0) loseFish('missed');
      break;
    }
    case 'reeling': {
      const rod = rodStats(G.upgrades.rod);
      const strength = G.fish.sp.strength * (0.75 + G.fish.kg / (G.fish.sp.kg[1] * 2.2));
      G.pullTimer -= dt;
      if (G.pullTimer <= 0) {
        G.pulling = !G.pulling;
        G.pullTimer = G.pulling ? 0.55 + rng() * 0.9 * strength : 0.8 + rng() * 1.1;
        if (G.pulling) { sfx.surge(); splash(fishX(), WATER_Y, 12, 'rgba(240,248,255,A)', 150); }
      }
      if (G.held) {
        G.progress += dt * 15 * rod.reel * (G.pulling ? 0.32 : 1) / (0.7 + strength * 0.55);
        G.tension += dt * (G.pulling ? 30 : 10.5) * (0.65 + strength * 0.6);
        G.reelTickIn -= dt;
        if (G.reelTickIn <= 0) { G.reelTickIn = 0.09; sfx.reelTick(); }
      } else {
        G.tension -= dt * 36;
        G.progress -= dt * (G.pulling ? 4.2 * strength : 0.7);
      }
      G.progress = clamp(G.progress, 0, 100);
      G.tension = Math.max(0, G.tension);
      G.rodBend = lerp(G.rodBend, clamp(G.tension / rod.tensionCap, 0, 1) * 0.95 + 0.12, dt * 7);
      if (G.pulling) G.rodBend += Math.sin(t * 42) * 0.018;   // the rod shudders under load
      if (G.tension >= rod.tensionCap) { loseFish('snap'); break; }
      if (G.progress >= 100) { landFish(); break; }
      if (rng() < dt * 2.2) splash(fishX(), WATER_Y, 5, 'rgba(240,248,255,A)', 90);
      break;
    }
    case 'caught': {
      G.cardT -= dt;
      if (G.cardT <= 0) { G.phase = 'idle'; G.catchCard = null; }
      break;
    }
    default:
      G.rodBend = lerp(G.rodBend, 0.04, dt * 5);
  }
}

function fishX() {
  return lerp(G.bobber.x, 448, clamp(G.progress, 0, 100) / 100);
}

// ---------------------------------------------------------------- input
function canvasPos(ev) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - r.left) * (W / r.width),
    y: (ev.clientY - r.top) * (H / r.height),
  };
}

function press(x, y) {
  initAudio();
  if (G.frozen) return;
  for (const b of G.buttons) {
    if (!b.disabled && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      sfx.click();
      b.action();
      return;
    }
  }
  if (G.mode === 'title') { startDay(); return; }
  if (G.mode !== 'play' || G.overlay || G.paused) return;
  G.held = true;
  if (G.phase === 'idle') beginCharge();
  else if (G.phase === 'bite') hookFish();
  else if (G.phase === 'caught') { G.phase = 'idle'; G.catchCard = null; }
}

function release() {
  if (G.held && G.mode === 'play' && !G.overlay) releaseCast();
  G.held = false;
}

canvas.addEventListener('pointerdown', (ev) => {
  const p = canvasPos(ev);
  canvas.setPointerCapture(ev.pointerId);
  press(p.x, p.y);
});
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  const k = ev.key.toLowerCase();
  if (k === ' ' || k === 'enter') { ev.preventDefault(); press(-1, -1); }
  else if (k === 'l' && G.mode === 'play') G.overlay = G.overlay === 'log' ? null : 'log';
  else if (k === 's' && G.mode === 'play') G.overlay = G.overlay === 'shop' ? null : 'shop';
  else if (k === 'escape') { G.overlay = null; G.paused = false; }
  else if (k === 'm') { initAudio(); setMuted(!isMuted()); toast(isMuted() ? 'Sound off' : 'Sound on'); }
  else if (k === 'p' && G.mode === 'play') G.paused = !G.paused;
});
window.addEventListener('keyup', (ev) => {
  if (ev.key === ' ') release();
});

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ---------------------------------------------------------------- drawing UI
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(x, y, w, h, alpha = 0.88) {
  ctx.save();
  ctx.shadowColor = 'rgba(8,6,20,0.45)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;
  rr(x, y, w, h, 18);
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, `rgba(40,33,66,${alpha})`);
  grad.addColorStop(1, `rgba(20,16,38,${alpha})`);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
  rr(x, y, w, h, 18);
  ctx.strokeStyle = 'rgba(255,214,150,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // a breath of light along the top edge
  ctx.strokeStyle = 'rgba(255,240,210,0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + 18, y + 1.2);
  ctx.lineTo(x + w - 18, y + 1.2);
  ctx.stroke();
}

function text(str, x, y, { font = `600 20px ${SANS}`, color = '#f6efe2', align = 'left', alpha = 1 } = {}) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = alpha;
  ctx.fillText(str, x, y);
  ctx.restore();
}

function button(x, y, w, h, label, action, { disabled = false, accent = false, fontSize = 19 } = {}) {
  G.buttons.push({ x, y, w, h, label, action, disabled });
  rr(x, y, w, h, 12);
  ctx.fillStyle = disabled ? 'rgba(90,86,110,0.55)' : accent ? '#e08a3c' : 'rgba(64,58,96,0.92)';
  ctx.fill();
  ctx.strokeStyle = disabled ? 'rgba(255,255,255,0.12)' : 'rgba(255,214,150,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, {
    font: `700 ${fontSize}px ${SANS}`, align: 'center',
    color: disabled ? 'rgba(240,238,248,0.45)' : '#fff8ec',
  });
}

function coinIcon(x, y, r = 10) {
  ctx.fillStyle = '#f2b63c';
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#b87e14';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r - 2.5, 0, 6.29); ctx.stroke();
  text('¢', x, y + 1, { font: `800 ${r * 1.15}px ${SANS}`, color: '#8a5c08', align: 'center' });
}

function clockLabel(dayT) {
  const mins = 360 + dayT * 780;               // 06:00 .. 19:00
  const hh = Math.floor(mins / 60), mm = Math.floor(mins % 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function drawHud() {
  // day + clock pill, top-left
  panel(18, 16, 196, 52, 0.72);
  text(`☀ Day ${G.day}`, 38, 43, { font: `700 23px ${SERIF}` });
  text(clockLabel(G.dayT), 196, 43, { font: `600 19px ${SANS}`, color: '#ffd98a', align: 'right' });

  // sun-arc day dial, top-centre: the lit stretch is the day already fished
  const arcCx = W / 2, arcCy = 158, arcR = 114;
  const arcA0 = Math.PI * 1.15, arcA1 = Math.PI * 1.85;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(arcCx, arcCy, arcR, arcA0, arcA1);
  ctx.stroke();
  const ang = arcA0 + (arcA1 - arcA0) * G.dayT;
  ctx.strokeStyle = 'rgba(255,214,120,0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(arcCx, arcCy, arcR, arcA0, Math.max(arcA0 + 0.01, ang));
  ctx.stroke();
  // dawn / dusk ticks at the ends of the arc
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (const a of [arcA0, arcA1]) {
    ctx.beginPath();
    ctx.arc(arcCx + Math.cos(a) * arcR, arcCy + Math.sin(a) * arcR, 3, 0, 6.29);
    ctx.fill();
  }
  const sx = arcCx + Math.cos(ang) * arcR, sy = arcCy + Math.sin(ang) * arcR;
  ctx.fillStyle = G.dayT > 0.9 ? 'rgba(210,220,255,0.3)' : 'rgba(255,210,60,0.32)';
  ctx.beginPath(); ctx.arc(sx, sy, 14, 0, 6.29); ctx.fill();
  ctx.fillStyle = G.dayT > 0.9 ? '#e8ecff' : '#ffd23c';
  ctx.beginPath(); ctx.arc(sx, sy, 7.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(sx, sy, 7.5, 0, 6.29); ctx.stroke();

  // coins + basket pill, top-right
  panel(W - 330, 16, 312, 52, 0.72);
  coinIcon(W - 300, 42, 11);
  text(`${G.coins}`, W - 282, 43, { font: `800 23px ${SANS}` });
  drawFish(ctx, W - 196, 42, 44, SPECIES[1], { flap: G.time * 5 });
  text(`× ${G.caughtToday.length}`, W - 166, 43, { font: `800 21px ${SANS}` });
  text(basketValue() > 0 ? `basket ${basketValue()}¢` : 'basket empty', W - 34, 43,
    { font: `600 16px ${SANS}`, color: '#b9e6c8', align: 'right' });

  // log / shop buttons under the pill
  if (G.mode === 'play') {
    button(W - 330, 78, 150, 40, '📖 Catch Log', () => { G.overlay = 'log'; }, { fontSize: 17 });
    button(W - 168, 78, 150, 40, '🏪 Tackle Shop', () => { G.overlay = 'shop'; }, { fontSize: 17 });
  }
}

function drawHint() {
  const hints = {
    idle: 'Hold mouse or Space to charge your cast — farther water, rarer fish',
    charging: 'Release to throw! Deep water hides the good ones',
    casting: '',
    waiting: 'Watch the bobber… nibbles are lies, the plunge is truth',
    bite: 'NOW! Click or press Space!',
    reeling: G.pulling ? 'It surges — ease off the line!' : 'Hold to reel it in!',
    caught: 'Click to cast again',
  };
  const hint = G.mode === 'play' && !G.overlay ? hints[G.phase] : '';
  if (!hint) return;
  ctx.font = `600 19px ${SANS}`;
  const w = ctx.measureText(hint).width + 44;
  panel(W / 2 - w / 2, H - 56, w, 42, 0.66);
  text(hint, W / 2, H - 34, { font: `600 19px ${SANS}`, align: 'center' });
}

function drawPowerMeter() {
  const x = 120, y = 300, w = 26, h = 210;
  panel(x - 14, y - 44, w + 28, h + 74, 0.7);
  text('CAST', x + w / 2, y - 24, { font: `800 15px ${SANS}`, align: 'center', color: '#ffd98a' });
  rr(x, y, w, h, 9);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  const fillH = (G.power / 100) * h;
  const grad = ctx.createLinearGradient(0, y + h, 0, y);
  grad.addColorStop(0, '#5fb878');
  grad.addColorStop(0.65, '#ffd23c');
  grad.addColorStop(1, '#e85d3c');
  rr(x + 3, y + h - fillH, w - 6, Math.max(0, fillH - 2), 7);
  ctx.fillStyle = grad;
  ctx.fill();
  // sweet-spot band near the top
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 3, y + h * 0.06, w + 6, h * 0.16);
  text(`${Math.round(G.power)}%`, x + w / 2, y + h + 18, { font: `800 17px ${SANS}`, align: 'center' });
  // landing marker on the water
  const tx = 470 + (G.power / 100) * 695;
  ctx.strokeStyle = 'rgba(255,210,60,0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(tx, WATER_Y + 6, 26 + Math.sin(G.time * 6) * 4, 8, 0, 0, 6.29);
  ctx.stroke();
}

function drawReelMeters() {
  const rod = rodStats(G.upgrades.rod);
  const w = 520, x = W / 2 - w / 2, y = H - 188;
  panel(x - 22, y - 16, w + 44, 128, 0.8);
  // who is on the line, and what it is doing
  if (G.fish) {
    drawFish(ctx, x + 34, y + 8, 62, G.fish.sp, { flip: -1, flap: G.time * 12 });
    text(`${G.fish.sp.name} · ${fmtKg(G.fish.kg)}`, x + 78, y + 8,
      { font: `700 20px ${SERIF}` });
  }
  text(G.pulling ? 'IT SURGES!' : 'steady…', x + w, y + 8,
    { font: `800 16px ${SANS}`, align: 'right', color: G.pulling ? '#ff9a7a' : '#b9e6c8' });
  // progress
  text('REELING IN', x, y + 38, { font: `800 15px ${SANS}`, color: '#b9e6c8' });
  text(`${Math.round(G.progress)}%`, x + w, y + 38, { font: `800 15px ${SANS}`, align: 'right' });
  rr(x, y + 50, w, 16, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  rr(x + 2, y + 52, (w - 4) * G.progress / 100, 12, 6);
  ctx.fillStyle = '#5fb878'; ctx.fill();
  // tension
  const t01 = clamp(G.tension / rod.tensionCap, 0, 1);
  text('LINE TENSION', x, y + 84,
    { font: `800 15px ${SANS}`, color: t01 > 0.75 ? '#ff9a7a' : '#ffd98a' });
  text(t01 > 0.75 ? 'about to snap!' : '', x + w, y + 84,
    { font: `800 14px ${SANS}`, align: 'right', color: '#ff9a7a' });
  rr(x, y + 96, w, 16, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#ffd23c');
  grad.addColorStop(0.7, '#e08a3c');
  grad.addColorStop(1, '#e83c3c');
  rr(x + 2, y + 98, (w - 4) * t01, 12, 6);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(255,90,70,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + w - 4, y + 92); ctx.lineTo(x + w - 4, y + 116); ctx.stroke();
}

function drawCatchCard() {
  const c = G.catchCard;
  if (!c) return;
  const pop = clamp((3.4 - G.cardT) / 0.28, 0, 1);
  const scale = 0.8 + 0.2 * (1 - Math.pow(1 - pop, 3));
  const w = 460, h = 324;
  ctx.save();
  ctx.translate(W / 2, 330);
  ctx.scale(scale, scale);
  ctx.translate(-W / 2, -330);
  panel(W / 2 - w / 2, 330 - h / 2, w, h, 0.92);
  const rc = RARITY_COLOR[c.sp.rarity];
  // the card wears its rarity: a glowing rim, brighter for rarer fish
  ctx.save();
  ctx.shadowColor = rc;
  ctx.shadowBlur = c.sp.rarity === 'common' ? 6 : 26;
  rr(W / 2 - w / 2, 330 - h / 2, w, h, 18);
  ctx.strokeStyle = rc;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
  if (c.sp.rarity === 'epic' || c.sp.rarity === 'legendary') {
    // slow sparkles drifting around the rim
    for (let i = 0; i < 14; i++) {
      const a = G.time * 0.7 + i * 0.45;
      const ex = W / 2 + Math.cos(a) * (w / 2 + 14 + Math.sin(G.time * 2 + i) * 6);
      const ey = 330 + Math.sin(a) * (h / 2 + 12 + Math.cos(G.time * 1.7 + i) * 5);
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(G.time * 3 + i * 1.3));
      ctx.fillStyle = `rgba(255,224,150,${tw})`;
      ctx.beginPath(); ctx.arc(ex, ey, 2.6, 0, 6.29); ctx.fill();
    }
  }
  text(c.isNew ? '✦ NEW SPECIES! ✦' : c.isRecord ? '★ NEW RECORD! ★' : 'CAUGHT!',
    W / 2, 330 - h / 2 + 36, { font: `800 19px ${SANS}`, color: rc, align: 'center' });
  // halo behind the fish
  const halo = ctx.createRadialGradient(W / 2, 322, 10, W / 2, 322, 150);
  halo.addColorStop(0, 'rgba(255,220,150,0.4)');
  halo.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(W / 2, 322, 150, 0, 6.29); ctx.fill();
  drawFish(ctx, W / 2, 322, 270, c.sp, { flap: G.time * 7 });
  text(c.sp.name, W / 2, 416, { font: `700 36px ${SERIF}`, align: 'center' });
  text(`${c.sp.rarity.toUpperCase()} · ${fmtKg(c.kg)} · worth ${c.value} coins`,
    W / 2, 448, { font: `600 19px ${SANS}`, color: rc, align: 'center' });
  text(`Catch #${c.n} today — in the basket it goes`, W / 2, 476,
    { font: `600 16px ${SANS}`, color: '#cfc8e2', align: 'center' });
  ctx.restore();
}

function drawShopRows(x, y, w) {
  let cy = y;
  for (const shelf of SHOP) {
    const lvl = G.upgrades[shelf.id];
    const next = shelf.levels[lvl + 1];
    rr(x, cy, w, 92, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.22)';
    ctx.stroke();
    text(shelf.name.toUpperCase(), x + 20, cy + 26, { font: `800 15px ${SANS}`, color: '#ffd98a' });
    // level pips
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i <= lvl ? '#f2b63c' : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(x + 118 + i * 20, cy + 26, 6, 0, 6.29); ctx.fill();
    }
    text(shelf.levels[lvl].name, x + 20, cy + 56, { font: `700 22px ${SERIF}` });
    if (next) {
      text(`→ ${next.name}: ${next.note}`, x + 20, cy + 80,
        { font: `500 15px ${SANS}`, color: '#cfc8e2' });
      button(x + w - 148, cy + 22, 128, 48, `${next.price}¢ Buy`,
        () => buyUpgrade(shelf), { disabled: G.coins < next.price, accent: G.coins >= next.price });
    } else {
      text('the finest on the lake', x + 20, cy + 80, { font: `500 15px ${SANS}`, color: '#b9e6c8' });
      text('MAX', x + w - 84, cy + 46, { font: `800 20px ${SANS}`, color: '#f2b63c', align: 'center' });
    }
    cy += 104;
  }
  return cy;
}

function drawShopOverlay() {
  ctx.fillStyle = 'rgba(10,8,24,0.45)';
  ctx.fillRect(0, 0, W, H);
  const w = 720, h = 560, x = W / 2 - w / 2, y = 110;
  panel(x, y, w, h, 0.95);
  text('The Tackle Shop', W / 2, y + 44, { font: `700 34px ${SERIF}`, align: 'center' });
  coinIcon(W / 2 - 70, y + 86, 11);
  text(`${G.coins} coins`, W / 2 - 52, y + 87, { font: `800 21px ${SANS}` });
  text(`basket: ${G.caughtToday.length} fish · ${basketValue()}¢`, W / 2 + 60, y + 87,
    { font: `600 18px ${SANS}`, color: '#b9e6c8' });
  button(x + w - 252, y + 64, 212, 44, 'Sell basket', sellBasket,
    { disabled: basketValue() <= 0, accent: basketValue() > 0, fontSize: 17 });
  drawShopRows(x + 36, y + 126, w - 72);
  button(W / 2 - 110, y + h - 62, 220, 46, 'Back to the dock', () => { G.overlay = null; }, { accent: true });
}

function drawLogOverlay() {
  ctx.fillStyle = 'rgba(10,8,24,0.45)';
  ctx.fillRect(0, 0, W, H);
  const w = 920, h = 540, x = W / 2 - w / 2, y = 118;
  panel(x, y, w, h, 0.95);
  const found = SPECIES.filter((sp) => G.log[sp.id].count > 0).length;
  text('The Catch Log', W / 2, y + 44, { font: `700 34px ${SERIF}`, align: 'center' });
  text(`${found} of ${SPECIES.length} species met · ${G.lifetime} coins earned all-time` +
    (G.lifetime >= GOAL_COINS ? ' · ★ Lake Legend' : ` · legend at ${GOAL_COINS}`),
    W / 2, y + 80, { font: `600 17px ${SANS}`, color: '#cfc8e2', align: 'center' });
  const cw = 208, ch = 168;
  SPECIES.forEach((sp, i) => {
    const cx = x + 28 + (i % 4) * (cw + 12);
    const cy = y + 104 + Math.floor(i / 4) * (ch + 14);
    const entry = G.log[sp.id];
    const known = entry.count > 0;
    rr(cx, cy, cw, ch, 14);
    ctx.fillStyle = known ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)';
    ctx.fill();
    ctx.strokeStyle = known ? RARITY_COLOR[sp.rarity] : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = known ? 2 : 1.2;
    ctx.stroke();
    if (known) {
      drawFish(ctx, cx + cw / 2, cy + 58, 150, sp, { flap: G.time * 4 + i });
      text(sp.name, cx + cw / 2, cy + 108, { font: `700 20px ${SERIF}`, align: 'center' });
      text(`${sp.rarity} · caught ×${entry.count}`, cx + cw / 2, cy + 132,
        { font: `600 15px ${SANS}`, color: RARITY_COLOR[sp.rarity], align: 'center' });
      text(`best ${fmtKg(entry.best)}`, cx + cw / 2, cy + 153,
        { font: `500 14px ${SANS}`, color: '#cfc8e2', align: 'center' });
    } else {
      drawFish(ctx, cx + cw / 2, cy + 58, 150, sp, { flap: 0, silhouette: 'rgba(16,14,34,0.85)' });
      text('? ? ?', cx + cw / 2, cy + 108, { font: `700 20px ${SERIF}`, color: '#8d86ad', align: 'center' });
      text(sp.depth > 0.75 ? 'deep water, late light…' : sp.depth > 0.45 ? 'farther out…' : 'near the reeds…',
        cx + cw / 2, cy + 136, { font: `italic 500 14px ${SERIF}`, color: '#8d86ad', align: 'center' });
    }
  });
  button(W / 2 - 110, y + h - 58, 220, 44, 'Back to the dock', () => { G.overlay = null; }, { accent: true });
}

function drawDayEnd() {
  ctx.fillStyle = 'rgba(10,8,24,0.38)';
  ctx.fillRect(0, 0, W, H);
  const w = 1020, h = 610, x = W / 2 - w / 2, y = 84;
  panel(x, y, w, h, 0.95);
  // a small painted sunset beside the title, in place of an emoji sticker
  const title = `Day ${G.day} — what the day was worth`;
  ctx.font = `700 36px ${SERIF}`;
  const titleW = ctx.measureText(title).width;
  const ix = W / 2 - titleW / 2 - 44, iy = y + 46;
  const sunG = ctx.createRadialGradient(ix, iy + 4, 2, ix, iy + 4, 17);
  sunG.addColorStop(0, '#ffe9b0');
  sunG.addColorStop(1, '#e8734a');
  ctx.fillStyle = sunG;
  ctx.beginPath(); ctx.arc(ix, iy + 4, 15, Math.PI, 0); ctx.fill();
  ctx.strokeStyle = '#f2a65e';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (const [dy, len] of [[8, 21], [15, 15]]) {
    ctx.beginPath(); ctx.moveTo(ix - len, iy + dy); ctx.lineTo(ix + len, iy + dy); ctx.stroke();
  }
  text(title, W / 2 + 14, y + 46, { font: `700 36px ${SERIF}`, align: 'center' });

  // left: the tally
  const lx = x + 40, lw = 420;
  text('THE CATCH', lx, y + 96, { font: `800 16px ${SANS}`, color: '#ffd98a' });
  if (G.caughtToday.length === 0) {
    text('An empty basket. The fish send', lx, y + 140, { font: `italic 500 19px ${SERIF}`, color: '#cfc8e2' });
    text('their regards — tomorrow, then.', lx, y + 168, { font: `italic 500 19px ${SERIF}`, color: '#cfc8e2' });
  } else {
    const bySpecies = new Map();
    for (const c of G.caughtToday) {
      const e = bySpecies.get(c.sp.id) || { sp: c.sp, n: 0, kg: 0, value: 0 };
      e.n += 1; e.kg += c.kg; e.value += c.value;
      bySpecies.set(c.sp.id, e);
    }
    let cy = y + 128;
    for (const e of [...bySpecies.values()].sort((a, b) => b.value - a.value)) {
      drawFish(ctx, lx + 42, cy, 76, e.sp, { flap: G.time * 4 });
      text(`${e.sp.name} ×${e.n}`, lx + 96, cy - 9, { font: `700 20px ${SERIF}` });
      text(`${fmtKg(e.kg)}`, lx + 96, cy + 15, { font: `500 15px ${SANS}`, color: '#cfc8e2' });
      text(`${e.value}¢`, lx + lw, cy, { font: `800 21px ${SANS}`, color: '#ffd98a', align: 'right' });
      cy += 54;
    }
    const totalKg = G.caughtToday.reduce((s, c) => s + c.kg, 0);
    ctx.strokeStyle = 'rgba(255,214,150,0.4)';
    ctx.beginPath(); ctx.moveTo(lx, cy + 2); ctx.lineTo(lx + lw, cy + 2); ctx.stroke();
    text(`${G.caughtToday.length} fish · ${fmtKg(totalKg)}`, lx, cy + 30, { font: `700 20px ${SANS}` });
    text(`${basketValue()}¢`, lx + lw, cy + 30, { font: `800 26px ${SANS}`, color: '#f2b63c', align: 'right' });
  }
  coinIcon(lx + 12, y + h - 118, 11);
  text(`${G.coins} coins in purse · ${G.lifetime} earned all-time`, lx + 34, y + h - 117,
    { font: `600 17px ${SANS}` });
  // the road to Lake Legend, filling a little more each day
  const leg01 = clamp(G.lifetime / GOAL_COINS, 0, 1);
  rr(lx, y + h - 104, lw - 118, 7, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.fill();
  if (leg01 > 0) {
    rr(lx + 1, y + h - 103, (lw - 120) * leg01, 5, 3);
    ctx.fillStyle = '#f2b63c';
    ctx.fill();
  }
  text(G.lifetime >= GOAL_COINS ? '★ Lake Legend' : `legend at ${GOAL_COINS}`,
    lx + lw, y + h - 100, { font: `600 14px ${SANS}`, color: '#ffd98a', align: 'right' });
  button(lx, y + h - 92, 200, 50, 'Sell the catch', sellBasket,
    { disabled: basketValue() <= 0, accent: basketValue() > 0 });
  button(lx + 216, y + h - 92, 204, 50, `Fish Day ${G.day + 1} →`, () => { G.day += 1; startDay(); },
    { accent: true });

  // right: the shop
  const rx = x + 510, rw = w - 550;
  text('SPEND IT BEFORE TOMORROW', rx, y + 96, { font: `800 16px ${SANS}`, color: '#ffd98a' });
  drawShopRows(rx, y + 116, rw);
}

function drawTitle() {
  ctx.fillStyle = 'rgba(16,12,34,0.30)';
  ctx.fillRect(0, 0, W, H);
  text('DAWN CAST', W / 2, 168, { font: `700 96px ${SERIF}`, align: 'center', color: '#fff6e0' });
  text('one lake · one dock · one day at a time', W / 2, 228,
    { font: `italic 500 27px ${SERIF}`, align: 'center', color: '#ffe3ae' });
  const w = 724, x = W / 2 - w / 2, y = 272;
  panel(x, y, w, 252, 0.82);
  const lines = [
    ['🎣  Hold', 'to charge the cast, release to throw — deep water, rarer fish'],
    ['💧  Watch', 'the bobber; when it plunges, click fast to set the hook'],
    ['🐟  Hold', 'to reel, ease off when the fish surges or the line snaps'],
    ['🌇  At dusk', 'sell the catch, upgrade rod, bait & lantern, fish tomorrow'],
  ];
  lines.forEach(([head, body], i) => {
    text(head, x + 40, y + 48 + i * 46, { font: `700 21px ${SANS}`, color: '#ffd98a' });
    text(body, x + 168, y + 48 + i * 46, { font: `500 19px ${SANS}` });
  });
  text(`Earn ${GOAL_COINS} coins across your days to become a Lake Legend.`,
    W / 2, y + 226, { font: `italic 500 18px ${SERIF}`, color: '#b9e6c8', align: 'center' });
  const pulse = 0.75 + 0.25 * Math.sin(G.time * 3.2);
  text('— click or press Space to cast off —', W / 2, 592,
    { font: `700 26px ${SERIF}`, align: 'center', color: '#fff6e0', alpha: pulse });
}

// ---------------------------------------------------------------- render
function render() {
  G.buttons = [];
  const pal = drawLake(ctx, G.dayT, G.time, G.ambient, G.ripples);
  void pal;

  // jumping fish, arcing out of the water
  if (G.jumper) {
    const j = G.jumper;
    const p = j.t;
    const jx = j.x + j.dir * p * 120;
    const jy = WATER_Y - Math.sin(p * Math.PI) * 64;
    ctx.save();
    ctx.translate(jx, jy);
    ctx.rotate(j.dir * (p - 0.5) * 1.5);
    drawFish(ctx, 0, 0, j.len, j.sp, { flip: j.dir, flap: G.time * 14 });
    ctx.restore();
  }

  const tip = drawDockAndAngler(ctx, pal, G.time, G.rodBend, G.upgrades.lantern);

  // line + bobber / hooked fish
  if (G.phase === 'casting' || G.phase === 'waiting' || G.phase === 'bite') {
    const bob = { x: G.bobber.x, y: G.bobber.y };
    if (G.phase === 'waiting') bob.y += Math.sin(G.time * 2.4) * 2.4;
    if (G.phase === 'bite') bob.y += 13 + Math.sin(G.time * 26) * 2;
    drawLine(ctx, tip, bob, G.phase === 'bite' ? 0.55 : 0.08);
    drawBobber(ctx, bob.x, bob.y - 4, G.time, G.phase === 'bite', G.phase !== 'casting');
    if (G.phase === 'bite') {
      const bounce = Math.abs(Math.sin(G.time * 9)) * 10;
      text('!', bob.x, bob.y - 58 - bounce,
        { font: `900 54px ${SANS}`, color: '#ffd23c', align: 'center' });
    }
  } else if (G.phase === 'reeling' && G.fish) {
    const fx = fishX();
    const fy = WATER_Y - 4 - Math.abs(Math.sin(G.time * 5.2)) * (G.pulling ? 24 : 12);
    const rod = rodStats(G.upgrades.rod);
    drawLine(ctx, tip, { x: fx + 30, y: fy - 8 }, clamp(G.tension / rod.tensionCap, 0, 1));
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(Math.sin(G.time * 5.2) * 0.24 - 0.1);
    drawFish(ctx, 0, 0, 92 + G.fish.kg * 14, G.fish.sp, { flip: -1, flap: G.time * 16 });
    ctx.restore();
  } else if (G.phase === 'idle' || G.phase === 'charging' || G.phase === 'caught') {
    // bobber dangling from the rod tip
    const dangle = { x: tip.x + 6 + Math.sin(G.time * 1.7) * 5, y: tip.y + 62 };
    drawLine(ctx, tip, dangle, 0.02);
    drawBobber(ctx, dangle.x, dangle.y, G.time, false);
  }

  drawParticles(ctx, G.particles);
  drawForeground(ctx, G.dayT, G.time);

  if (G.mode === 'title') { drawTitle(); return; }
  drawHud();
  if (G.mode === 'dayend') { drawDayEnd(); }
  else {
    if (G.phase === 'charging') drawPowerMeter();
    if (G.phase === 'reeling') drawReelMeters();
    if (G.phase === 'caught') drawCatchCard();
    drawHint();
    if (G.overlay === 'shop') drawShopOverlay();
    if (G.overlay === 'log') drawLogOverlay();
    if (G.paused) {
      ctx.fillStyle = 'rgba(10,8,24,0.5)';
      ctx.fillRect(0, 0, W, H);
      text('Paused — press P to keep fishing', W / 2, H / 2,
        { font: `700 34px ${SERIF}`, align: 'center' });
    }
  }
  if (G.toastT > 0 && G.toast) {
    const a = clamp(G.toastT / 0.5, 0, 1);
    ctx.font = `700 21px ${SANS}`;
    const w = ctx.measureText(G.toast).width + 48;
    panel(W / 2 - w / 2, 128, w, 46, 0.78 * a);
    text(G.toast, W / 2, 152, { font: `700 21px ${SANS}`, align: 'center', alpha: a });
  }
}

// ---------------------------------------------------------------- screenshots
// ?shot=cover|hook|catch|shop stages a frozen, deterministic scene so the
// entry's screenshots are real renders of exactly what players see.
function stageShot(name) {
  G.frozen = true;
  G.time = 14.2;
  const give = (id, kg) => {
    const sp = SPECIES.find((s) => s.id === id);
    const value = fishValue(sp, kg);
    G.caughtToday.push({ sp, kg, value });
    G.log[id].count += 1;
    G.log[id].best = Math.max(G.log[id].best, kg);
    return { sp, kg, value };
  };
  if (name === 'cover') {
    G.mode = 'play'; G.day = 2; G.dayT = 0.055; G.coins = 84;
    give('perch', 0.72); give('trout', 1.35); give('minnow', 0.21);
    G.phase = 'waiting';
    G.bobber.x = 905; G.bobber.y = WATER_Y + 2;
    G.ripples.push({ x: 905, y: WATER_Y + 5, age: 0.4, life: 1.6, max: 70 });
    G.ripples.push({ x: 905, y: WATER_Y + 5, age: 0.95, life: 1.6, max: 70 });
    const koi = SPECIES.find((s) => s.id === 'koi');
    G.jumper = { x: 985, t: 0.42, dur: 0.85, dir: -1, sp: koi, len: 118 };
    splash(985, WATER_Y, 22, 'rgba(240,248,255,A)', 150);
    G.ripples.push({ x: 985, y: WATER_Y + 5, age: 0.3, life: 1.5, max: 84 });
    // droplets still falling off the koi's belly
    for (let i = 0; i < 16; i++) {
      G.particles.push({
        x: 900 + rng() * 90, y: WATER_Y - 18 - rng() * 44,
        vx: (rng() - 0.7) * 40, vy: 30 + rng() * 70,
        age: 0, life: 0.7, size: 1.8 + rng() * 2.6,
        color: 'rgba(240,248,255,A)', grav: 620, shrink: true,
      });
    }
    for (const p of G.particles) p.age = p.life * 0.35;
  } else if (name === 'hook') {
    G.mode = 'play'; G.day = 3; G.dayT = 0.46; G.coins = 132;
    give('perch', 0.9); give('carp', 2.6); give('trout', 1.1); give('perch', 0.5);
    G.upgrades.rod = 1;
    const pike = SPECIES.find((s) => s.id === 'pike');
    G.fish = { sp: pike, kg: 3.4, value: fishValue(pike, 3.4) };
    G.phase = 'reeling';
    G.bobber.x = 1010;
    G.progress = 58;
    G.tension = rodStats(1).tensionCap * 0.63;
    G.pulling = true;
    G.rodBend = 0.72;
    splash(fishX(), WATER_Y, 26, 'rgba(240,248,255,A)', 190);
    G.ripples.push({ x: fishX(), y: WATER_Y + 5, age: 0.25, life: 1.4, max: 96 });
    G.ripples.push({ x: fishX(), y: WATER_Y + 5, age: 0.7, life: 1.4, max: 96 });
    for (const p of G.particles) p.age = p.life * 0.3;
  } else if (name === 'catch') {
    G.mode = 'play'; G.day = 4; G.dayT = 0.78; G.coins = 210;
    give('perch', 0.8); give('trout', 1.6); give('carp', 3.1); give('pike', 2.2);
    const c = give('koi', 2.84);
    G.phase = 'caught';
    G.catchCard = { ...c, isNew: true, isRecord: false, n: 5 };
    G.cardT = 3.1;
    G.upgrades.lantern = 1;
    sparkle(452, WATER_Y - 70, 26);
    sparkle(W / 2, 300, 36);
    for (const p of G.particles) p.age = p.life * 0.3;
  } else if (name === 'shop') {
    G.mode = 'dayend'; G.day = 4; G.dayT = 0.985; G.coins = 264; G.lifetime = 388;
    give('perch', 0.72); give('perch', 0.95); give('trout', 1.8);
    give('carp', 3.4); give('pike', 2.6); give('koi', 2.84);
    G.upgrades = { rod: 1, bait: 1, lantern: 1 };
  }
}

if (SHOT) stageShot(SHOT);

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!G.frozen) update(dt);
  render();
  window.__ready = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for automated play-tests.
window.__dawnCast = { G, startDay, press, release, update, render };

// Dawn Cast — the painter. Everything on screen is drawn in code: a lake
// that travels from first light to starlight over one day, layered hills,
// pines, reeds, a wooden dock, the angler, and every fish.

import { W, H, WATER_Y, DOCK_X, clamp, lerp, makeRng } from './data.js';

// ---- colour plumbing -------------------------------------------------------
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const A = hexRgb(a), B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`;
}
function rgba(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

// The day in five paintings; palette(dayT) blends between neighbours.
const KEYS = [
  { t: 0.00, top: '#3f4680', mid: '#c97b8f', horizon: '#ffb37c', sun: '#ffe3ae',
    hillFar: '#5d5a8c', hillNear: '#3a3760', waterTop: '#8a6a96', waterDeep: '#2a2850', glint: '#ffd9a0' },
  { t: 0.30, top: '#5fa8d8', mid: '#a8d4ec', horizon: '#eaf6ee', sun: '#fff3c4',
    hillFar: '#7fae9b', hillNear: '#4a7d68', waterTop: '#5fa8b8', waterDeep: '#1f4d63', glint: '#fff0bb' },
  { t: 0.62, top: '#4a90c8', mid: '#93c8e4', horizon: '#fdf0d0', sun: '#ffedb0',
    hillFar: '#74a58e', hillNear: '#3f7260', waterTop: '#4f9db0', waterDeep: '#1b4558', glint: '#ffe9a8' },
  { t: 0.85, top: '#5a4a86', mid: '#d97a6a', horizon: '#ffb35c', sun: '#ffcf87',
    hillFar: '#6a5484', hillNear: '#42355e', waterTop: '#96607e', waterDeep: '#2a2348', glint: '#ffc98a' },
  { t: 1.00, top: '#141a38', mid: '#33355e', horizon: '#7a5570', sun: '#f2ead8',
    hillFar: '#2c2c50', hillNear: '#1c1c38', waterTop: '#3a3a63', waterDeep: '#10122a', glint: '#cfd8ff' },
];

export function palette(dayT) {
  const t = clamp(dayT, 0, 1);
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const f = clamp((t - a.t) / (b.t - a.t), 0, 1);
  const out = {};
  for (const k of Object.keys(a)) if (k !== 't') out[k] = mix(a[k], b[k], f);
  out.raw = f < 0.5 ? a : b;   // nearest key, for rgba() glints
  return out;
}

export function sunPos(dayT) {
  return {
    x: lerp(740, 1075, dayT),
    y: WATER_Y - 34 - Math.sin(Math.PI * clamp(dayT, 0.02, 0.98)) * 320,
  };
}

// ---- fixed scenery, scattered once from a seed -----------------------------
const scatter = makeRng(20261214);
const PINES_FAR = Array.from({ length: 46 }, () => ({ x: scatter() * W, s: 0.5 + scatter() * 0.8 }));
const PINES_NEAR = Array.from({ length: 30 }, () => ({ x: scatter() * W, s: 0.8 + scatter() * 1.1 }));
const STARS = Array.from({ length: 130 }, () => ({ x: scatter() * W, y: scatter() * 380, r: 0.6 + scatter() * 1.5, tw: scatter() * 6.28 }));
const CLOUDS = Array.from({ length: 7 }, (_, i) => ({
  x: scatter() * W, y: 46 + scatter() * 190, s: 0.7 + scatter() * 1.3, v: 4 + scatter() * 7, seed: i * 7.3,
}));
const REEDS_L = Array.from({ length: 26 }, () => ({ x: scatter() * 150 - 20, h: 90 + scatter() * 130, lean: scatter() * 0.5 - 0.25, ph: scatter() * 6.28 }));
const REEDS_R = Array.from({ length: 22 }, () => ({ x: W - scatter() * 170 + 20, h: 80 + scatter() * 120, lean: scatter() * 0.5 - 0.25, ph: scatter() * 6.28 }));
const LILIES = Array.from({ length: 9 }, () => ({ x: 420 + scatter() * 780, y: WATER_Y + 26 + scatter() * 90, r: 13 + scatter() * 20, ph: scatter() * 6.28 }));

function hillPath(ctx, baseY, amp, seedOff) {
  ctx.beginPath();
  ctx.moveTo(-40, WATER_Y + 4);
  for (let x = -40; x <= W + 40; x += 32) {
    const y = baseY
      - Math.sin((x + seedOff) * 0.0042) * amp
      - Math.sin((x + seedOff) * 0.0113 + 1.7) * amp * 0.45
      - Math.sin((x + seedOff) * 0.027 + 4.1) * amp * 0.16;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W + 40, WATER_Y + 4);
  ctx.closePath();
}
const hillY = (x, baseY, amp, seedOff) => baseY
  - Math.sin((x + seedOff) * 0.0042) * amp
  - Math.sin((x + seedOff) * 0.0113 + 1.7) * amp * 0.45
  - Math.sin((x + seedOff) * 0.027 + 4.1) * amp * 0.16;

function pine(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x - 1.6 * s, y - 8 * s, 3.2 * s, 9 * s);
  for (let i = 0; i < 3; i++) {
    const w = (17 - i * 4.4) * s, top = y - (14 + i * 11) * s;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, top + 13 * s);
    ctx.lineTo(x, top);
    ctx.lineTo(x + w / 2, top + 13 * s);
    ctx.closePath();
    ctx.fill();
  }
}

function cloud(ctx, x, y, s, tint, alpha) {
  // Soft puffs: radial gradients squashed flat, so the edges melt into
  // the sky instead of stacking like pancakes.
  for (const [dx, dy, r] of [[0, 0, 54], [-46, 9, 37], [48, 10, 39], [-19, -17, 37], [25, -14, 33], [2, 12, 46]]) {
    ctx.save();
    ctx.translate(x + dx * s, y + dy * s);
    ctx.scale(1, 0.4);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * s);
    g.addColorStop(0, rgba(tint, alpha));
    g.addColorStop(0.62, rgba(tint, alpha * 0.5));
    g.addColorStop(1, rgba(tint, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * s, 0, 6.29);
    ctx.fill();
    ctx.restore();
  }
}

// ---- the fish ---------------------------------------------------------------
const SHAPE = { eel: 4.6, pike: 3.4, king: 2.7, koi: 2.3, carp: 2.2, trout: 2.6, perch: 2.2, minnow: 2.8 };

export function drawFish(ctx, x, y, len, sp, { flip = 1, flap = 0, alpha = 1, silhouette = null } = {}) {
  const aspect = SHAPE[sp.id] || 2.4;
  const hgt = len / aspect;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip, 1);
  ctx.globalAlpha = alpha;
  const body = silhouette || sp.body;
  const belly = silhouette || sp.belly;
  const fin = silhouette || sp.fin;

  // tail, wagging with flap
  const wag = Math.sin(flap) * hgt * 0.34;
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.34, 0);
  ctx.quadraticCurveTo(-len * 0.52, -hgt * 0.52 + wag, -len * 0.58, -hgt * 0.62 + wag);
  ctx.quadraticCurveTo(-len * 0.47, wag * 0.6, -len * 0.58, hgt * 0.62 + wag);
  ctx.quadraticCurveTo(-len * 0.52, hgt * 0.52 + wag, -len * 0.34, 0);
  ctx.fill();

  // body
  const grad = ctx.createLinearGradient(0, -hgt / 2, 0, hgt / 2);
  grad.addColorStop(0, body);
  grad.addColorStop(0.55, body);
  grad.addColorStop(1, belly);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(len * 0.5, 0);
  ctx.quadraticCurveTo(len * 0.28, -hgt * 0.56, -len * 0.08, -hgt * 0.5);
  ctx.quadraticCurveTo(-len * 0.38, -hgt * 0.4, -len * 0.42, 0);
  ctx.quadraticCurveTo(-len * 0.38, hgt * 0.4, -len * 0.08, hgt * 0.5);
  ctx.quadraticCurveTo(len * 0.28, hgt * 0.56, len * 0.5, 0);
  ctx.fill();

  if (!silhouette) {
    // stripes, clipped to the body
    ctx.save();
    ctx.clip();
    ctx.fillStyle = sp.stripe;
    ctx.globalAlpha = alpha * 0.36;
    for (let i = 0; i < 4; i++) {
      const sx = len * (0.22 - i * 0.16);
      ctx.beginPath();
      ctx.ellipse(sx, 0, len * 0.035, hgt * 0.62, 0.25, 0, 6.29);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = alpha;
    // wet sheen along the back
    ctx.save();
    ctx.clip();
    const sheen = ctx.createLinearGradient(0, -hgt / 2, 0, hgt * 0.12);
    sheen.addColorStop(0, 'rgba(255,255,255,0.42)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-len * 0.45, -hgt / 2, len * 0.98, hgt * 0.62);
    ctx.restore();
    ctx.globalAlpha = alpha;
    // scale shimmer
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.lineWidth = Math.max(1, len * 0.008);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(len * (0.1 - i * 0.14), hgt * 0.08, hgt * 0.3, -0.9, 0.9);
      ctx.stroke();
    }
  }

  // dorsal + pectoral fins
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(len * 0.12, -hgt * 0.46);
  ctx.quadraticCurveTo(-len * 0.05, -hgt * 0.76, -len * 0.26, -hgt * 0.42);
  ctx.quadraticCurveTo(-len * 0.05, -hgt * 0.34, len * 0.12, -hgt * 0.46);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(len * 0.16, hgt * 0.3, len * 0.09, hgt * 0.13, 0.7 + Math.sin(flap * 1.3) * 0.25, 0, 6.29);
  ctx.fill();

  // gill + eye + mouth
  if (!silhouette) {
    ctx.strokeStyle = 'rgba(30,25,40,0.35)';
    ctx.lineWidth = Math.max(1.2, len * 0.012);
    ctx.beginPath();
    ctx.arc(len * 0.24, 0, hgt * 0.36, -1.15, 1.15);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(len * 0.36, -hgt * 0.14, hgt * 0.105, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#1d1a2e';
    ctx.beginPath(); ctx.arc(len * 0.38, -hgt * 0.14, hgt * 0.055, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(len * 0.395, -hgt * 0.17, hgt * 0.02, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(30,25,40,0.5)';
    ctx.beginPath();
    ctx.arc(len * 0.47, hgt * 0.1, hgt * 0.1, 0.4, 2.2);
    ctx.stroke();
  }
  ctx.restore();
}

// ---- dock + angler ------------------------------------------------------------
export function drawDockAndAngler(ctx, pal, t, rodBend, lanternLvl) {
  const deckY = 556;
  // the dock mirrored under the surface, broken by the ripple
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = `rgba(24,18,38,${0.3 - i * 0.09})`;
    const ry = WATER_Y + 14 + i * 17;
    ctx.beginPath();
    ctx.moveTo(44, ry);
    for (let x = 44; x <= 436; x += 28) {
      ctx.lineTo(x, ry + Math.sin(t * 1.8 + x * 0.06 + i * 2) * 2.6);
    }
    ctx.lineTo(436, ry + 9);
    ctx.lineTo(44, ry + 9);
    ctx.closePath();
    ctx.fill();
  }
  // posts, with a lit edge and a foam ring where they meet the water
  for (const px of [86, 196, 306, 396]) {
    ctx.fillStyle = '#4a3527';
    ctx.fillRect(px, deckY, 15, 150);
    ctx.fillStyle = 'rgba(255,220,170,0.20)';
    ctx.fillRect(px + 11, deckY, 3, WATER_Y - deckY);
    ctx.fillStyle = 'rgba(20,16,34,0.42)';
    ctx.fillRect(px, WATER_Y, 15, 154);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(px + 7.5, WATER_Y + 5, 14 + Math.sin(t * 2 + px) * 2, 3.8, 0, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  }
  // deck planks with grain and a sunlit top edge
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = i % 2 ? '#7a5a3e' : '#86664a';
    ctx.fillRect(40 + i * 44, deckY - 12, 42, 13);
    ctx.strokeStyle = 'rgba(52,34,20,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(44 + i * 44, deckY - 7 + (i % 3));
    ctx.quadraticCurveTo(61 + i * 44, deckY - 5 - (i % 2) * 2, 78 + i * 44, deckY - 7 + ((i + 1) % 3));
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,224,178,0.5)';
  ctx.fillRect(40, deckY - 12, 394, 2);
  ctx.fillStyle = '#5d4330';
  ctx.fillRect(36, deckY + 1, 404, 9);
  // bucket + tackle box on the deck
  ctx.fillStyle = '#3e6e7e';
  ctx.beginPath();
  ctx.moveTo(150, deckY - 12); ctx.lineTo(156, deckY - 44); ctx.lineTo(190, deckY - 44); ctx.lineTo(196, deckY - 12);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5b93a5'; ctx.fillRect(154, deckY - 48, 38, 6);
  ctx.fillStyle = '#a8433a'; ctx.fillRect(96, deckY - 36, 46, 24);
  ctx.fillStyle = '#7e2f28'; ctx.fillRect(96, deckY - 36, 46, 7);
  ctx.strokeStyle = '#5d2019'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(119, deckY - 36, 11, Math.PI, 0); ctx.stroke();

  // a paper lantern on the deck boards, lit from dusk
  if (lanternLvl > 0) {
    const lx = 372, ly = deckY - 32;
    const flicker = 0.92 + 0.08 * Math.sin(t * 9.3) * Math.sin(t * 5.1);
    const glow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 175);
    glow.addColorStop(0, `rgba(255,196,110,${0.55 * flicker})`);
    glow.addColorStop(0.5, `rgba(255,176,92,${0.2 * flicker})`);
    glow.addColorStop(1, 'rgba(255,176,92,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lx, ly, 175, 0, 6.29); ctx.fill();
    // warm pool on the boards and a broken reflection below the dock
    ctx.fillStyle = `rgba(255,196,110,${0.3 * flicker})`;
    ctx.beginPath(); ctx.ellipse(lx, deckY - 9, 52, 7, 0, 0, 6.29); ctx.fill();
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = `rgba(255,196,110,${(0.4 - i * 0.05) * flicker})`;
      ctx.beginPath();
      ctx.ellipse(lx + Math.sin(t * 2.4 + i * 1.6) * 7, WATER_Y + 16 + i * 15, 20 - i * 1.6, 2.4, 0, 0, 6.29);
      ctx.fill();
    }
    // handle + caps
    ctx.strokeStyle = '#2e2a3e';
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(lx, ly - 20, 8, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#2e2a3e';
    ctx.fillRect(lx - 8, ly - 21, 16, 5);
    ctx.fillRect(lx - 8, ly + 16, 16, 5);
    // ribbed paper body
    const body = ctx.createRadialGradient(lx - 4, ly - 5, 3, lx, ly, 22);
    body.addColorStop(0, '#fff6d8');
    body.addColorStop(0.6, '#ffd98a');
    body.addColorStop(1, '#f0a04e');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(lx, ly, 16, 19, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(176,104,40,0.55)';
    ctx.lineWidth = 1.4;
    for (const f of [-0.62, -0.3, 0, 0.3, 0.62]) {
      ctx.beginPath();
      ctx.ellipse(lx + f * 15, ly, Math.max(2, 16 * Math.sqrt(1 - f * f)), 18.4, 0, -1.25, 1.25);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff8e2';
    ctx.beginPath(); ctx.arc(lx - 3, ly - 3, 4.5, 0, 6.29); ctx.fill();
    // tassel
    ctx.strokeStyle = '#c8433c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(lx, ly + 21);
    ctx.quadraticCurveTo(lx + Math.sin(t * 2.2) * 3, ly + 29, lx + Math.sin(t * 2.2) * 5, ly + 34);
    ctx.stroke();
  }

  // the angler: straw hat, teal coat, red scarf, boots
  const ax = DOCK_X, feet = deckY - 12;
  const sway = Math.sin(t * 0.9) * 1.6;
  // soft shadow pooling on the boards
  ctx.fillStyle = 'rgba(26,18,30,0.35)';
  ctx.beginPath(); ctx.ellipse(ax + 8, feet + 3, 40, 6.5, 0, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(ax + sway * 0.3, feet);
  ctx.fillStyle = '#33304a';                       // legs
  ctx.fillRect(-13, -58, 11, 52);
  ctx.fillRect(4, -58, 11, 52);
  ctx.fillStyle = '#241f33';                       // boots
  ctx.fillRect(-15, -9, 17, 9);
  ctx.fillRect(3, -9, 18, 9);
  const coat = ctx.createLinearGradient(0, -128, 0, -48);
  coat.addColorStop(0, '#2e7d86');
  coat.addColorStop(1, '#1f5a63');
  ctx.fillStyle = coat;                            // coat
  ctx.beginPath();
  ctx.moveTo(-19, -48);
  ctx.quadraticCurveTo(-23, -104, -13, -126);
  ctx.quadraticCurveTo(0, -134, 14, -126);
  ctx.quadraticCurveTo(23, -100, 19, -48);
  ctx.quadraticCurveTo(0, -41, -19, -48);
  ctx.fill();
  ctx.fillStyle = '#f0c297';                       // head
  ctx.beginPath(); ctx.arc(2, -142, 14.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#4a3226';                       // hair at the back
  ctx.beginPath(); ctx.arc(-4, -146, 12, 2.4, 4.6); ctx.fill();
  ctx.fillStyle = '#c8433c';                       // scarf
  ctx.beginPath(); ctx.ellipse(1, -127, 15, 7, 0, 0, 6.29); ctx.fill();
  const flutter = Math.sin(t * 3.1) * 4;
  ctx.beginPath();
  ctx.moveTo(-12, -124);
  ctx.quadraticCurveTo(-30, -112 + flutter, -38, -92 + flutter);
  ctx.quadraticCurveTo(-24, -94, -8, -112);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8c476';                       // straw hat
  ctx.beginPath(); ctx.ellipse(2, -153, 27, 7.5, -0.06, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(1, -159, 15.5, 10, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#b8433a';
  ctx.fillRect(-14, -156, 30, 5);

  // arms reaching to the rod grip
  const gripX = 34, gripY = -96;
  ctx.strokeStyle = '#25666f';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(12, -118); ctx.quadraticCurveTo(30, -108, gripX, gripY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, -112); ctx.quadraticCurveTo(22, -96, gripX - 12, gripY + 9); ctx.stroke();
  ctx.fillStyle = '#f0c297';
  ctx.beginPath(); ctx.arc(gripX, gripY, 6.5, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(gripX - 12, gripY + 9, 6, 0, 6.29); ctx.fill();
  ctx.restore();

  // the rod: a quadratic whose tip bows toward the fish as bend grows
  const grip = { x: ax + 34 + sway * 0.3, y: feet - 96 };
  const restTip = { x: ax + 238, y: feet - 252 };
  const tip = {
    x: restTip.x - rodBend * 58,
    y: restTip.y + rodBend * 96,
  };
  const ctrl = {
    x: grip.x + (tip.x - grip.x) * 0.45,
    y: grip.y + (tip.y - grip.y) * 0.62 - 26 + rodBend * 30,
  };
  ctx.strokeStyle = '#5d4330';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(grip.x - 26, grip.y + 16);
  ctx.lineTo(grip.x + 6, grip.y - 4);
  ctx.stroke();
  const rodGrad = ctx.createLinearGradient(grip.x, grip.y, tip.x, tip.y);
  rodGrad.addColorStop(0, '#8a6a44');
  rodGrad.addColorStop(1, '#c9a05e');
  ctx.strokeStyle = rodGrad;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(grip.x, grip.y);
  ctx.quadraticCurveTo(ctrl.x, ctrl.y, tip.x, tip.y);
  ctx.stroke();
  // guides
  ctx.fillStyle = '#3a3a4e';
  for (const f of [0.35, 0.6, 0.82, 1]) {
    const gx = (1 - f) * (1 - f) * grip.x + 2 * (1 - f) * f * ctrl.x + f * f * tip.x;
    const gy = (1 - f) * (1 - f) * grip.y + 2 * (1 - f) * f * ctrl.y + f * f * tip.y;
    ctx.beginPath(); ctx.arc(gx, gy + 3, 3.4 - f * 1.2, 0, 6.29); ctx.fill();
  }
  // reel
  ctx.fillStyle = '#2e2a3e';
  ctx.beginPath(); ctx.arc(grip.x + 2, grip.y + 13, 10, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#c9a05e';
  ctx.beginPath(); ctx.arc(grip.x + 2, grip.y + 13, 5.5, 0, 6.29); ctx.fill();
  return tip;
}

// ---- line + bobber --------------------------------------------------------------
export function drawLine(ctx, tip, bob, tension01) {
  const sag = lerp(46, 2, clamp(tension01, 0, 1));
  const mx = (tip.x + bob.x) / 2, my = (tip.y + bob.y) / 2 + sag;
  ctx.strokeStyle = tension01 > 0.75 ? 'rgba(255,110,90,0.95)' : 'rgba(245,248,255,0.85)';
  ctx.lineWidth = tension01 > 0.05 ? 2 : 1.5;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.quadraticCurveTo(mx, my, bob.x, bob.y);
  ctx.stroke();
}

export function drawBobber(ctx, x, y, t, alert, onWater = false) {
  if (onWater) {
    // shadow + a smear of red reflection so it sits IN the water
    ctx.fillStyle = 'rgba(14,14,36,0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + 9, 13, 3.6, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(216,67,60,0.28)';
    ctx.beginPath(); ctx.ellipse(x + Math.sin(t * 3) * 2, y + 15, 8, 2.6, 0, 0, 6.29); ctx.fill();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 2.2) * 0.14);
  ctx.fillStyle = '#f4f1e8';
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#d8433c';
  ctx.beginPath(); ctx.arc(0, 0, 9, Math.PI, 0); ctx.fill();
  ctx.fillRect(-1.6, -19, 3.2, 11);
  ctx.fillStyle = alert ? '#ffd23c' : '#f4f1e8';
  ctx.beginPath(); ctx.arc(0, -20, alert ? 5 : 3.6, 0, 6.29); ctx.fill();
  ctx.restore();
}

// ---- the whole lake ---------------------------------------------------------------
export function drawLake(ctx, dayT, t, ambient, ripples) {
  const pal = palette(dayT);
  const sun = sunPos(dayT);

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  sky.addColorStop(0, pal.top);
  sky.addColorStop(0.55, pal.mid);
  sky.addColorStop(1, pal.horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, WATER_Y + 2);

  // stars fade in at dusk
  const starA = clamp((dayT - 0.82) / 0.18, 0, 1);
  if (starA > 0) {
    for (const s of STARS) {
      ctx.fillStyle = `rgba(255,250,230,${starA * (0.45 + 0.55 * Math.abs(Math.sin(t * 1.4 + s.tw)))})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
    }
  }

  // sun / moon with halo
  const halo = ctx.createRadialGradient(sun.x, sun.y, 8, sun.x, sun.y, 190);
  halo.addColorStop(0, rgba(pal.raw.sun, 0.75));
  halo.addColorStop(0.35, rgba(pal.raw.sun, 0.28));
  halo.addColorStop(1, rgba(pal.raw.sun, 0));
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(sun.x, sun.y, 190, 0, 6.29); ctx.fill();
  const disc = ctx.createRadialGradient(sun.x - 8, sun.y - 10, 4, sun.x, sun.y, 36);
  disc.addColorStop(0, mix(pal.raw.sun, '#ffffff', 0.65));
  disc.addColorStop(0.75, pal.sun);
  disc.addColorStop(1, rgba(pal.raw.sun, 0.92));
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(sun.x, sun.y, 34, 0, 6.29); ctx.fill();
  if (dayT > 0.93) {  // crescent shadow for the moon
    ctx.fillStyle = pal.top;
    ctx.beginPath(); ctx.arc(sun.x + 15, sun.y - 8, 29, 0, 6.29); ctx.fill();
  }

  // clouds, tinted by the hour: warm belly, lit top
  for (const c of CLOUDS) {
    const cx = ((c.x + t * c.v) % (W + 360)) - 180;
    cloud(ctx, cx, c.y, c.s, pal.raw.horizon, 0.34);
    cloud(ctx, cx, c.y - 10 * c.s, c.s * 0.9, '#ffffff', 0.36);
  }

  // birds crossing, mornings and evenings
  const birdA = clamp(1 - Math.abs(dayT - 0.12) * 4, 0, 1) + clamp(1 - Math.abs(dayT - 0.88) * 4, 0, 1);
  if (birdA > 0.05) {
    ctx.strokeStyle = `rgba(30,28,52,${0.55 * clamp(birdA, 0, 1)})`;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const bx = ((t * 26 + i * 67) % (W + 240)) - 120;
      const by = 120 + i * 26 + Math.sin(t * 1.3 + i) * 9;
      const flap = Math.sin(t * 7 + i * 1.7) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 11, by + flap);
      ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
      ctx.quadraticCurveTo(bx + 4, by - 5, bx + 11, by + flap);
      ctx.stroke();
    }
  }

  // hills + pines, far then near, with haze between for depth
  ctx.fillStyle = pal.hillFar;
  hillPath(ctx, 452, 62, 300);
  ctx.fill();
  for (const p of PINES_FAR) pine(ctx, p.x, hillY(p.x, 452, 62, 300) + 6, p.s, pal.hillFar);
  const haze = ctx.createLinearGradient(0, 396, 0, WATER_Y);
  haze.addColorStop(0, rgba(pal.raw.horizon, 0));
  haze.addColorStop(0.75, rgba(pal.raw.horizon, 0.34));
  haze.addColorStop(1, rgba(pal.raw.horizon, 0.1));
  ctx.fillStyle = haze;
  ctx.fillRect(0, 396, W, WATER_Y - 396);
  ctx.fillStyle = pal.hillNear;
  hillPath(ctx, 492, 44, 900);
  ctx.fill();
  // last light catching the near ridge
  ctx.strokeStyle = rgba(pal.raw.glint, 0.4);
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = -40; x <= W + 40; x += 24) {
    const y = hillY(x, 492, 44, 900);
    if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  for (const p of PINES_NEAR) pine(ctx, p.x, hillY(p.x, 492, 44, 900) + 7, p.s, pal.hillNear);

  // mist band on the water at dawn and dusk
  const mistA = clamp(1 - dayT * 3.2, 0, 1) * 0.5 + clamp((dayT - 0.8) * 4, 0, 1) * 0.4;
  if (mistA > 0.02) {
    const mist = ctx.createLinearGradient(0, WATER_Y - 46, 0, WATER_Y + 26);
    mist.addColorStop(0, `rgba(245,240,250,0)`);
    mist.addColorStop(0.65, `rgba(245,240,250,${mistA})`);
    mist.addColorStop(1, `rgba(245,240,250,0)`);
    ctx.fillStyle = mist;
    ctx.fillRect(0, WATER_Y - 46, W, 72);
  }

  // water body
  const water = ctx.createLinearGradient(0, WATER_Y, 0, H);
  water.addColorStop(0, pal.waterTop);
  water.addColorStop(0.35, mix(pal.raw.waterTop, pal.raw.waterDeep, 0.55));
  water.addColorStop(1, pal.waterDeep);
  ctx.fillStyle = water;
  ctx.fillRect(0, WATER_Y, W, H - WATER_Y);

  // the treeline mirrored in the surface, dissolving downward
  const mirror = ctx.createLinearGradient(0, WATER_Y, 0, WATER_Y + 58);
  mirror.addColorStop(0, rgba(pal.raw.hillNear, 0.42));
  mirror.addColorStop(1, rgba(pal.raw.hillNear, 0));
  ctx.fillStyle = mirror;
  ctx.fillRect(0, WATER_Y, W, 58);
  ctx.fillStyle = rgba(pal.raw.hillNear, 0.13);
  for (const p of PINES_NEAR) {
    const wob = Math.sin(t * 1.6 + p.x * 0.05) * 3;
    ctx.beginPath();
    ctx.ellipse(p.x + wob, WATER_Y + 16 + p.s * 9, 7 * p.s, 15 * p.s, 0, 0, 6.29);
    ctx.fill();
  }

  // sun's reflection column: dashes that widen and wander downward
  for (let i = 0; i < 34; i++) {
    const yy = WATER_Y + 8 + i * 8.2;
    const spread = 16 + i * 3.4;
    const wob = Math.sin(t * 2.1 + i * 1.35) * (6 + i * 0.55);
    const len = spread * (0.55 + 0.45 * Math.sin(t * 3 + i * 2.7) ** 2);
    ctx.fillStyle = rgba(pal.raw.glint, 0.5 - i * 0.011);
    ctx.beginPath();
    ctx.ellipse(sun.x + wob, yy, len, 2.1, 0, 0, 6.29);
    ctx.fill();
  }

  // ambient shimmer rows
  ctx.lineWidth = 1.6;
  for (let row = 0; row < 13; row++) {
    const yy = WATER_Y + 18 + row * 21;
    ctx.strokeStyle = `rgba(255,255,255,${0.13 - row * 0.007})`;
    for (let i = 0; i < 9; i++) {
      const xx = ((i * 173 + row * 97 + Math.sin(t * 0.7 + row + i) * 26) % (W + 80)) - 40;
      const len = 34 + ((i * 37 + row * 53) % 60);
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.quadraticCurveTo(xx + len / 2, yy - 2.4, xx + len, yy);
      ctx.stroke();
    }
  }

  // mid-ground reed clumps along the far shore, hazed by distance
  const reedTone = mix(pal.raw.hillNear, pal.raw.horizon, 0.16);
  for (const [rx, rw, rh] of [[468, 54, 40], [1136, 120, 48], [1246, 70, 40]]) {
    ctx.strokeStyle = reedTone;
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const bx = rx + (i / 15) * rw + Math.sin(i * 12.9 + rx) * 6;
      const bh = rh * (0.45 + 0.55 * Math.abs(Math.sin(i * 7.3 + rx)));
      const sway = Math.sin(t * 1.1 + i * 1.7 + rx) * 3 + Math.sin(i * 3.7 + rx) * 7;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(bx, WATER_Y + 8);
      ctx.quadraticCurveTo(bx + sway * 0.4, WATER_Y - bh * 0.55, bx + sway, WATER_Y - bh);
      ctx.stroke();
      if (i % 4 === 1) {
        ctx.fillStyle = reedTone;
        ctx.beginPath();
        ctx.ellipse(bx + sway, WATER_Y - bh + 8, 3, 9, sway * 0.04, 0, 6.29);
        ctx.fill();
      }
    }
    // their reflection, a dark smear under the clump
    ctx.fillStyle = rgba(pal.raw.hillNear, 0.18);
    ctx.beginPath();
    ctx.ellipse(rx + rw / 2, WATER_Y + 13, rw * 0.52, 6, 0, 0, 6.29);
    ctx.fill();
  }

  // sun glitter: stray glints twinkling off the surface
  for (let i = 0; i < 42; i++) {
    const gx = ((i * 271 + 90) % 1180) + 50;
    const gy = WATER_Y + 22 + ((i * 137) % 240);
    const tw = Math.max(0, Math.sin(t * 2.6 + i * 2.39)) ** 3;
    if (tw < 0.08) continue;
    ctx.strokeStyle = rgba(pal.raw.glint, 0.55 * tw);
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    const gl = 5 + tw * 9;
    ctx.beginPath();
    ctx.moveTo(gx - gl, gy);
    ctx.lineTo(gx + gl, gy);
    ctx.stroke();
  }

  // lily pads
  for (const l of LILIES) {
    const bobY = l.y + Math.sin(t * 1.1 + l.ph) * 1.8;
    ctx.fillStyle = 'rgba(46,96,66,0.85)';
    ctx.beginPath();
    ctx.ellipse(l.x, bobY, l.r, l.r * 0.36, 0, 0.5, 5.9);
    ctx.lineTo(l.x, bobY);
    ctx.fill();
    ctx.fillStyle = 'rgba(120,190,140,0.5)';
    ctx.beginPath();
    ctx.ellipse(l.x - l.r * 0.2, bobY - 1.5, l.r * 0.55, l.r * 0.2, 0, 0, 6.29);
    ctx.fill();
  }
  // one lotus bloom
  const lotus = LILIES[2];
  if (lotus) {
    const ly = lotus.y + Math.sin(t * 1.1 + lotus.ph) * 1.8;
    ctx.fillStyle = '#f2a7c3';
    for (const a of [-0.7, -0.35, 0, 0.35, 0.7]) {
      ctx.beginPath();
      ctx.ellipse(lotus.x + Math.sin(a) * 9, ly - 7 - Math.cos(a) * 3, 5, 9, a, 0, 6.29);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(lotus.x, ly - 8, 3.6, 0, 6.29); ctx.fill();
  }

  // fish shadows cruising under the surface
  for (const f of ambient) {
    drawFish(ctx, f.x, f.y, f.len, f.sp, {
      flip: f.dir, flap: t * 6 + f.ph, alpha: 0.20, silhouette: 'rgba(16,20,44,0.9)',
    });
  }

  // ripples
  for (const r of ripples) {
    const p = r.age / r.life;
    ctx.strokeStyle = `rgba(255,255,255,${(1 - p) * 0.55})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, 6 + p * r.max, (6 + p * r.max) * 0.3, 0, 0, 6.29);
    ctx.stroke();
  }

  // surface highlight line
  ctx.fillStyle = rgba(pal.raw.glint, 0.5);
  ctx.fillRect(0, WATER_Y - 1, W, 2);
  return pal;
}

// Foreground reeds framing the shot, plus dusk fireflies.
export function drawForeground(ctx, dayT, t) {
  const dark = mix('#1e3a34', '#0d1526', clamp((dayT - 0.7) / 0.3, 0, 1));
  const drawReeds = (list) => {
    for (const r of list) {
      const sway = Math.sin(t * 1.2 + r.ph) * 5;
      const topX = r.x + r.lean * r.h + sway;
      const topY = H - r.h;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(r.x, H + 6);
      ctx.quadraticCurveTo(r.x + r.lean * r.h * 0.4, H - r.h * 0.6, topX, topY);
      ctx.stroke();
      // leaf blade
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(r.x, H - r.h * 0.35);
      ctx.quadraticCurveTo(r.x + 26 + sway, H - r.h * 0.62, r.x + 44 + sway * 1.6, H - r.h * 0.5);
      ctx.stroke();
      // cattail head on some
      if (r.h > 165) {
        ctx.fillStyle = '#5a3d28';
        ctx.beginPath();
        ctx.ellipse(topX, topY + 16, 5, 17, r.lean, 0, 6.29);
        ctx.fill();
      }
    }
  };
  drawReeds(REEDS_L);
  drawReeds(REEDS_R);

  const ffA = clamp((dayT - 0.78) / 0.2, 0, 1);
  if (ffA > 0) {
    for (let i = 0; i < 16; i++) {
      const fx = (i % 2 ? 60 : W - 70) + Math.sin(t * 0.6 + i * 2.4) * 70 + (i * 37) % 60;
      const fy = 600 + Math.cos(t * 0.8 + i * 1.9) * 46 + (i * 23) % 70;
      const glow = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.7 + i * 2.1));
      ctx.fillStyle = `rgba(255,232,150,${ffA * glow})`;
      ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 6.29); ctx.fill();
      ctx.fillStyle = `rgba(255,232,150,${ffA * glow * 0.25})`;
      ctx.beginPath(); ctx.arc(fx, fy, 8, 0, 6.29); ctx.fill();
    }
  }
}

// Splash / sparkle particles, updated by the caller.
export function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = clamp(1 - p.age / p.life, 0, 1);
    ctx.fillStyle = p.color.replace('A', String(a));
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (p.shrink ? a : 1), 0, 6.29);
    ctx.fill();
  }
}

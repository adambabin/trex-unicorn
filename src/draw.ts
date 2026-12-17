// Every picture in the game is drawn here from simple shapes. There are no
// image files. Each creature is drawn facing right, standing on the point
// (0, 0); the game flips and moves it into place.

import * as Phaser from 'phaser';
import type { Biome } from './sim/level';
import type { Enemy, Hero } from './sim/world';

type G = Phaser.GameObjects.Graphics;

/** Mix a colour toward white, used to flash a creature when it is hit. */
function tint(hex: number, toward: number, amt: number): number {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  const tr = (toward >> 16) & 255, tg = (toward >> 8) & 255, tb = toward & 255;
  return (Math.round(r + (tr - r) * amt) << 16) | (Math.round(g + (tg - g) * amt) << 8) | Math.round(b + (tb - b) * amt);
}

function shadow(g: G, w: number, alpha = 0.22) {
  g.fillStyle(0x0b2a12, alpha);
  g.fillEllipse(0, 4, w, w * 0.34);
}

function eye(g: G, x: number, y: number, r: number, look = 1) {
  g.fillStyle(0xffffff, 1); g.fillCircle(x, y, r);
  g.fillStyle(0x1b1b2f, 1); g.fillCircle(x + look * r * 0.3, y, r * 0.55);
  g.fillStyle(0xffffff, 1); g.fillCircle(x + look * r * 0.1, y - r * 0.3, r * 0.2);
}

export function drawTrex(g: G, h: Hero, time: number) {
  g.clear();
  const flash = h.hurt > 0 ? 0.75 : 0;
  const c = (hex: number) => tint(hex, 0xffffff, flash);
  const walk = h.moving ? Math.sin(time * 14) : 0;
  const bob = h.moving ? Math.abs(Math.sin(time * 14)) * 3 : Math.sin(time * 3) * 1.2;

  // Stomp: crouch, hop, slam.
  let hop = 0, squash = 1;
  if (h.spAnim > 0) {
    const t = 1 - h.spAnim / 0.53;
    hop = t < 0.5 ? Math.sin((t / 0.5) * Math.PI) * 22 : 0;
    squash = t >= 0.5 ? 1 - Math.sin(((t - 0.5) / 0.5) * Math.PI) * 0.22 : 1;
  }
  // Chomp: lunge the head forward and snap the jaw.
  const chompT = h.atkAnim > 0 ? 1 - h.atkAnim / 0.24 : -1;
  const lunge = chompT >= 0 ? Math.sin(Math.min(1, chompT * 1.6) * Math.PI) * 12 : 0;
  const jaw = chompT >= 0 ? (chompT < 0.4 ? 0.75 : 0.75 * Math.max(0, 1 - (chompT - 0.4) / 0.2)) : 0.08 + Math.max(0, Math.sin(time * 2)) * 0.05;

  shadow(g, 70 - hop * 0.8);
  g.save();
  g.translateCanvas(0, -hop - bob);
  g.scaleCanvas(1 + (1 - squash) * 0.5, squash);

  // Far leg, tail, body.
  g.fillStyle(c(0x3d9a4a), 1);
  g.fillRoundedRect(-14 - walk * 7, -14, 13, 18 + bob, 5);
  g.fillTriangle(-20, -40, -66, -22 + walk * 4, -18, -14);
  g.fillStyle(c(0x56b860), 1);
  g.fillEllipse(-4, -30, 60, 44);
  g.fillStyle(c(0xc8ecb0), 1);
  g.fillEllipse(2, -22, 38, 24);
  // Back plates.
  g.fillStyle(c(0x2f7d3b), 1);
  for (let i = 0; i < 4; i++) g.fillTriangle(-30 + i * 11, -46 - (i === 1 || i === 2 ? 4 : 0), -24 + i * 11, -58 - (i === 1 || i === 2 ? 4 : 0), -18 + i * 11, -47 - (i === 1 || i === 2 ? 4 : 0));
  // Near leg and foot.
  g.fillStyle(c(0x49a956), 1);
  g.fillRoundedRect(-2 + walk * 7, -14, 14, 18 + bob, 5);
  g.fillStyle(c(0x2f7d3b), 1);
  g.fillRoundedRect(-2 + walk * 7, 0 + bob, 20, 6, 3);
  g.fillRoundedRect(-14 - walk * 7, 0 + bob, 18, 6, 3);
  // Tiny arm.
  g.fillStyle(c(0x49a956), 1);
  g.fillRoundedRect(16, -30, 12, 5, 2);

  // Head.
  const hx = 22 + lunge, hy = -52;
  g.fillStyle(c(0x56b860), 1);
  g.fillEllipse(12 + lunge * 0.5, -42, 26, 30); // neck
  // Lower jaw swings open.
  g.save();
  g.translateCanvas(hx - 6, hy + 6);
  g.rotateCanvas(jaw);
  g.fillStyle(c(0x49a956), 1);
  g.fillRoundedRect(0, 0, 34, 9, 4);
  g.fillStyle(0xffffff, 1);
  for (let i = 0; i < 4; i++) g.fillTriangle(8 + i * 6, 0, 11 + i * 6, -5, 14 + i * 6, 0);
  g.restore();
  // Mouth inside, upper jaw, teeth.
  g.fillStyle(c(0x56b860), 1);
  g.fillRoundedRect(hx - 12, hy - 14, 50, 22, 9);
  g.fillStyle(0xffffff, 1);
  for (let i = 0; i < 5; i++) g.fillTriangle(hx + 4 + i * 6, hy + 7, hx + 7 + i * 6, hy + 13, hx + 10 + i * 6, hy + 7);
  eye(g, hx + 6, hy - 6, 6);
  g.fillStyle(c(0x2f7d3b), 1);
  g.fillCircle(hx + 32, hy - 6, 1.8);
  // Angry little brow.
  g.lineStyle(3, c(0x2f7d3b), 1);
  g.lineBetween(hx - 1, hy - 14, hx + 12, hy - 11);
  g.restore();
}

export function drawUnicorn(g: G, h: Hero, time: number) {
  g.clear();
  const flash = h.hurt > 0 ? 0.6 : 0;
  const c = (hex: number) => tint(hex, 0xff6b6b, flash);
  const walk = h.moving && !h.flying ? Math.sin(time * 18) : 0;
  const bob = h.flying ? Math.sin(time * 9) * 3 : h.moving ? Math.abs(Math.sin(time * 18)) * 3 : Math.sin(time * 3) * 1;
  const lift = h.flying ? 34 + Math.min(1, h.flyFor * 5) * 0 : 0;
  const jabT = h.atkAnim > 0 ? 1 - h.atkAnim / 0.16 : -1;
  const lunge = jabT >= 0 ? Math.sin(jabT * Math.PI) * 14 : 0;

  shadow(g, h.flying ? 38 : 52, h.flying ? 0.15 : 0.22);
  g.save();
  g.translateCanvas(lunge, -lift - bob);

  // Tail.
  const sway = Math.sin(time * 5) * 4;
  g.fillStyle(c(0x7ad3ff), 1); g.fillEllipse(-28, -22 + sway * 0.4, 16, 12);
  g.fillStyle(c(0xb892ff), 1); g.fillEllipse(-32, -15 + sway * 0.7, 15, 11);
  g.fillStyle(c(0xff8fc8), 1); g.fillEllipse(-34, -7 + sway, 13, 10);

  // Wings behind the body when flying.
  if (h.flying) {
    const flap = Math.sin(time * 26) * 0.6;
    g.save(); g.translateCanvas(-4, -32); g.rotateCanvas(-0.9 + flap);
    g.fillStyle(c(0xdff4ff), 1); g.fillEllipse(0, -18, 18, 40);
    g.restore();
  }

  // Legs (tucked while flying).
  const legLen = h.flying ? 9 : 17;
  g.fillStyle(c(0xe9e4f5), 1);
  g.fillRoundedRect(-18 - walk * 5, -12, 6, legLen, 3);
  g.fillRoundedRect(10 + walk * 5, -12, 6, legLen, 3);
  g.fillStyle(c(0xffffff), 1);
  g.fillRoundedRect(-12 + walk * 5, -12, 6, legLen, 3);
  g.fillRoundedRect(16 - walk * 5, -12, 6, legLen, 3);
  g.fillStyle(c(0xff8fc8), 1);
  g.fillRoundedRect(-12 + walk * 5, -12 + legLen - 4, 6, 4, 2);
  g.fillRoundedRect(16 - walk * 5, -12 + legLen - 4, 6, 4, 2);

  // Body, neck, head.
  g.fillStyle(c(0xffffff), 1);
  g.fillEllipse(0, -22, 50, 28);
  g.fillPoints([{ x: 10, y: -30 }, { x: 20, y: -52 }, { x: 32, y: -46 }, { x: 24, y: -20 }] as Phaser.Math.Vector2[], true);
  g.fillEllipse(30, -50, 26, 17);
  g.fillStyle(c(0xffe3ef), 1);
  g.fillEllipse(39, -47, 10, 9); // muzzle
  // Mane.
  g.fillStyle(c(0xff8fc8), 1); g.fillCircle(20, -58, 7);
  g.fillStyle(c(0xb892ff), 1); g.fillCircle(14, -49, 7);
  g.fillStyle(c(0x7ad3ff), 1); g.fillCircle(10, -39, 7);
  // Ear and horn.
  g.fillStyle(c(0xffffff), 1); g.fillTriangle(22, -57, 25, -67, 30, -57);
  g.fillStyle(c(0xffc93c), 1); g.fillTriangle(31, -58, 37, -57, 52, -78);
  g.lineStyle(1.5, c(0xe09f1f), 1);
  g.lineBetween(35, -60, 38, -63); g.lineBetween(39, -65, 42, -68);
  eye(g, 31, -51, 4.2);
  g.fillStyle(c(0xff8fc8), 0.8); g.fillCircle(34, -45, 2.5); // cheek

  // Front wing.
  if (h.flying) {
    const flap = Math.sin(time * 26) * 0.6;
    g.save(); g.translateCanvas(2, -30); g.rotateCanvas(-0.5 - flap);
    g.fillStyle(c(0xffffff), 1); g.fillEllipse(0, -20, 20, 44);
    g.fillStyle(c(0xdff4ff), 1); g.fillEllipse(-2, -22, 9, 30);
    g.restore();
  }
  g.restore();
}

function dizzy(g: G, y: number, time: number) {
  g.fillStyle(0xffe066, 1);
  for (let i = 0; i < 3; i++) {
    const a = time * 6 + (i * Math.PI * 2) / 3;
    g.fillCircle(Math.cos(a) * 16, y + Math.sin(a) * 5, 3);
  }
}

/** A beetle. In the Snow the same creature is drawn as a snow crab: orange shell, big claws. */
export function drawBeetle(g: G, e: Enemy, time: number, snow = false) {
  g.clear();
  const dark = snow ? 0x8a3324 : 0x2b2d42;
  const warn = e.state === 'windup' ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const walk = e.state === 'chase' && e.stun <= 0 ? Math.sin(time * 12 + e.id) : 0;
  const rear = e.state === 'windup' ? -6 : 0;
  shadow(g, 50);
  g.lineStyle(4, c(dark), 1);
  for (let i = -1; i <= 1; i++) g.lineBetween(i * 11, -8, i * 14 + walk * 4 * (i === 0 ? -1 : 1), 3);
  g.save();
  g.translateCanvas(0, rear);
  g.fillStyle(c(dark), 1);
  g.fillEllipse(18, -12, 20, 18); // head
  g.lineStyle(4, c(dark), 1);
  g.lineBetween(24, -16, 34, -24); g.lineBetween(24, -8, 35, -6); // pincers
  if (snow) { g.fillStyle(c(0xe8684a), 1); g.fillCircle(36, -26, 7); g.fillCircle(37, -5, 7); } // claws
  const shell = snow ? (e.cracked ? 0xd9b3a6 : 0xe8684a) : e.cracked ? 0x9a8fb5 : 0x6a4c93;
  g.fillStyle(c(shell), 1);
  g.fillEllipse(-2, -17, 44, 34);
  g.fillStyle(c(snow ? (e.cracked ? 0xead0c6 : 0xf4a261) : e.cracked ? 0xb5acc9 : 0x8a63c2), 1);
  g.fillEllipse(-6, -23, 24, 13);
  g.lineStyle(2, c(snow ? 0x8a3324 : 0x3c2a5c), 1);
  g.lineBetween(-2, -33, -2, -1);
  if (e.cracked) {
    g.lineStyle(2.5, 0x2b2d42, 1);
    g.beginPath(); g.moveTo(-16, -28); g.lineTo(-8, -20); g.lineTo(-13, -12); g.lineTo(-5, -5); g.strokePath();
    g.beginPath(); g.moveTo(10, -30); g.lineTo(6, -20); g.lineTo(13, -13); g.strokePath();
  } else {
    g.fillStyle(0xffffff, 0.55); g.fillEllipse(-10, -26, 10, 5); // shine: the shell is hard
  }
  eye(g, 22, -15, 3.5);
  g.restore();
  if (e.stun > 0) dizzy(g, -42, time);
}

export function drawPlant(g: G, e: Enemy, time: number) {
  g.clear();
  const c = (hex: number) => tint(hex, 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const wind = e.state === 'windup';
  const sway = wind ? Math.sin(time * 45) * 2.5 : Math.sin(time * 2 + e.id) * 3;
  const pull = wind ? -8 : e.state === 'recover' && e.t > 1.05 ? 16 : 0;
  shadow(g, 44);
  g.fillStyle(c(0x2f7d3b), 1);
  g.fillEllipse(-14, -3, 24, 10); g.fillEllipse(14, -3, 24, 10);
  g.lineStyle(7, c(0x3d9a4a), 1);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(-4 + sway * 0.4, -16); g.lineTo(pull * 0.5 + sway, -30); g.strokePath();
  const hx = 4 + pull + sway, hy = -40;
  const open = wind ? 0.95 : e.state === 'recover' && e.t > 1.05 ? 0.05 : 0.3 + Math.sin(time * 3 + e.id) * 0.08;
  g.fillStyle(c(wind ? 0xff3b30 : 0xd62839), 1);
  g.slice(hx, hy, 21, open, Math.PI * 2 - open, false);
  g.fillPath();
  g.fillStyle(0xffffff, 0.9);
  g.fillCircle(hx - 9, hy - 9, 3.5); g.fillCircle(hx - 12, hy + 6, 2.5); g.fillCircle(hx - 1, hy - 15, 2.5);
  // Teeth along both lips.
  g.fillStyle(0xffffff, 1);
  for (const s of [1, -1]) {
    for (let i = 1; i <= 3; i++) {
      const r0 = i * 5.5, a = open * s;
      const px = hx + Math.cos(a) * r0, py = hy + Math.sin(a) * r0;
      g.fillTriangle(px - 2, py, px + 3, py, px + 0.5, py - 5 * s);
    }
  }
  if (e.stun > 0) dizzy(g, -68, time);
}

/** A wasp. In the Snow the same creature is drawn as an ice bat. */
export function drawWasp(g: G, e: Enemy, time: number, snow = false) {
  g.clear();
  if (snow) { drawBat(g, e, time); return; }
  const down = e.grounded > 0;
  const warn = e.state === 'windup' ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const height = down ? 0 : 30 + Math.sin(time * 6 + e.id) * 4;
  shadow(g, down ? 34 : 24, down ? 0.22 : 0.14);
  g.save();
  g.translateCanvas(0, -height - 10);
  if (down) g.rotateCanvas(2.6); // on its back
  // Wings.
  const flick = down ? 0.3 : 0.5 + Math.abs(Math.sin(time * 60)) * 0.5;
  g.fillStyle(0xffffff, 0.55 * flick + 0.2);
  g.fillEllipse(-6, -12, 12, 24); g.fillEllipse(4, -13, 12, 26);
  // Stinger, abdomen with stripes, head.
  g.fillStyle(c(0x2b2d42), 1);
  g.fillTriangle(-20, -2, -30, 2, -20, 4);
  g.fillStyle(c(0xffd23f), 1);
  g.fillEllipse(-8, 0, 28, 18);
  g.fillStyle(c(0x2b2d42), 1);
  g.fillRoundedRect(-14, -8, 4, 16, 2); g.fillRoundedRect(-6, -9, 4, 18, 2);
  g.fillCircle(10, -2, 9);
  eye(g, 13, -4, 3.5);
  g.restore();
  if (down) dizzy(g, -30, time);
}

function drawBat(g: G, e: Enemy, time: number) {
  const down = e.grounded > 0;
  const warn = e.state === 'windup' ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const height = down ? 0 : 30 + Math.sin(time * 6 + e.id) * 4;
  shadow(g, down ? 34 : 24, down ? 0.22 : 0.14);
  g.save();
  g.translateCanvas(0, -height - 10);
  if (down) g.rotateCanvas(2.6); // on its back
  // Wings: two pointed sails that flap.
  const flap = down ? 0.2 : Math.sin(time * 22 + e.id);
  g.fillStyle(c(0x4a5fa8), 1);
  for (const s of [1, -1]) {
    g.fillPoints([{ x: 0, y: -4 }, { x: s * 26, y: -14 - flap * 10 }, { x: s * 20, y: -2 - flap * 4 }, { x: s * 24, y: 6 - flap * 4 }, { x: s * 10, y: 2 }, { x: 0, y: 6 }] as Phaser.Math.Vector2[], true);
  }
  // Furry body, ears, and frosty tips.
  g.fillStyle(c(0x6f86d6), 1); g.fillEllipse(0, 0, 20, 22);
  g.fillTriangle(-8, -8, -6, -20, -1, -9); g.fillTriangle(8, -8, 6, -20, 1, -9);
  g.fillStyle(c(0xdff3ff), 1); g.fillEllipse(0, 5, 11, 9);
  eye(g, -4, -3, 3); eye(g, 4, -3, 3);
  g.fillStyle(0xffffff, 1); g.fillTriangle(-3, 4, -1, 4, -2, 8); g.fillTriangle(1, 4, 3, 4, 2, 8); // fangs
  g.restore();
  if (down) dizzy(g, -30, time);
}

/** A yeti cub (Snow): a ball of pale fur that curls up and rolls at you. */
export function drawCub(g: G, e: Enemy, time: number) {
  g.clear();
  const wind = e.state === 'windup', rolling = e.state === 'strike';
  const warn = wind ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  shadow(g, 44);
  if (rolling) {
    // Curled into a ball, spinning.
    g.save();
    g.translateCanvas(0, -18);
    g.rotateCanvas(time * 22);
    g.fillStyle(c(0x9ec9e8), 1); g.fillCircle(0, 0, 21);
    g.lineStyle(3, c(0x4f7fb0), 1); g.strokeCircle(0, 0, 21);
    g.fillStyle(c(0xffffff), 1); g.fillEllipse(-8, -6, 16, 10); g.fillEllipse(9, 8, 12, 8);
    g.restore();
    return;
  }
  const bob = e.state === 'chase' && e.stun <= 0 ? Math.abs(Math.sin(time * 9 + e.id)) * 3 : 0;
  const squash = wind ? 5 : 0; // hunkers down before it rolls
  g.save();
  g.translateCanvas(0, -bob + squash);
  // Feet, body, tummy.
  g.fillStyle(c(0x4f7fb0), 1); g.fillEllipse(-10, -2, 14, 8); g.fillEllipse(10, -2, 14, 8);
  g.fillStyle(c(0x9ec9e8), 1); g.fillEllipse(0, -20, 40 + squash * 2, 38 - squash * 2);
  g.lineStyle(3, c(0x4f7fb0), 1); g.strokeEllipse(0, -20, 40 + squash * 2, 38 - squash * 2);
  g.fillStyle(c(0xffffff), 1); g.fillEllipse(-2, -12, 22, 16);
  // Little horns and a blue face.
  g.fillStyle(c(0xfff3c4), 1); g.fillTriangle(-12, -34, -9, -44, -5, -36); g.fillTriangle(12, -34, 9, -44, 5, -36);
  g.fillStyle(c(0x6fa8dc), 1); g.fillEllipse(6, -26, 22, 16);
  eye(g, 3, -28, 3.2); eye(g, 11, -28, 3.2);
  g.lineStyle(2, 0x2b2d42, 1); g.lineBetween(4, -21, 11, -21);
  g.restore();
  if (e.stun > 0) dizzy(g, -52, time);
}

/** The Yeti, the Snow boss. While its armour of ice is whole only the horn can crack it. */
export function drawYeti(g: G, e: Enemy, time: number) {
  g.clear();
  const warn = e.state === 'windup' ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const walk = e.state === 'chase' ? Math.sin(time * 8) : 0;
  const rear = e.state === 'windup' ? (e.move === 'slam' ? -16 : -6) : 0;
  const fur = 0xcfe4f5, edge = 0x4f7fb0;
  shadow(g, 104);
  // Feet.
  g.fillStyle(c(edge), 1); g.fillEllipse(-20 + walk * 5, 0, 34, 14); g.fillEllipse(20 - walk * 5, 0, 34, 14);
  g.save();
  g.translateCanvas(0, rear);
  // Arms (raised for a slam), body, head.
  const lift = e.state === 'windup' && e.move === 'slam' ? -34 : 0;
  g.fillStyle(c(fur), 1);
  g.fillEllipse(-44, -40 + lift, 26, 50); g.fillEllipse(44, -40 + lift, 26, 50);
  g.lineStyle(3, c(edge), 1); g.strokeEllipse(-44, -40 + lift, 26, 50); g.strokeEllipse(44, -40 + lift, 26, 50);
  g.fillStyle(c(fur), 1); g.fillEllipse(0, -42, 84, 78);
  g.lineStyle(3, c(edge), 1); g.strokeEllipse(0, -42, 84, 78);
  g.fillStyle(c(0xffffff), 1); g.fillEllipse(-4, -30, 46, 36);
  g.fillStyle(c(fur), 1); g.fillEllipse(10, -84, 54, 44);
  g.lineStyle(3, c(edge), 1); g.strokeEllipse(10, -84, 54, 44);
  g.fillStyle(c(0xfff3c4), 1); g.fillTriangle(-10, -98, -16, -118, 0, -104); g.fillTriangle(28, -98, 36, -118, 20, -104); // horns
  g.fillStyle(c(0x6fa8dc), 1); g.fillEllipse(16, -80, 34, 26); // face
  eye(g, 10, -84, 5); eye(g, 24, -84, 5);
  g.fillStyle(0xffffff, 1); g.fillTriangle(8, -72, 13, -72, 10, -65); g.fillTriangle(20, -72, 25, -72, 23, -65); // teeth
  if (!e.cracked) {
    // Armour of ice: a breastplate and shoulder shards, with a shine.
    g.fillStyle(0x8fd3f4, 0.85);
    g.fillPoints([{ x: -30, y: -62 }, { x: 28, y: -62 }, { x: 34, y: -30 }, { x: 0, y: -8 }, { x: -34, y: -30 }] as Phaser.Math.Vector2[], true);
    g.fillTriangle(-58, -56 + lift, -44, -82 + lift, -30, -56 + lift); g.fillTriangle(58, -56 + lift, 44, -82 + lift, 30, -56 + lift);
    g.lineStyle(3, 0x4aa3d8, 1);
    g.strokePoints([{ x: -30, y: -62 }, { x: 28, y: -62 }, { x: 34, y: -30 }, { x: 0, y: -8 }, { x: -34, y: -30 }] as Phaser.Math.Vector2[], true, true);
    g.fillStyle(0xffffff, 0.6); g.fillEllipse(-12, -48, 20, 9);
  } else {
    // The ice has cracked off: a few shards are left, and it looks rattled.
    g.lineStyle(4, 0x4aa3d8, 1);
    g.beginPath(); g.moveTo(-26, -58); g.lineTo(-12, -44); g.lineTo(-22, -30); g.strokePath();
    g.beginPath(); g.moveTo(22, -56); g.lineTo(14, -40); g.lineTo(26, -28); g.strokePath();
  }
  g.restore();
  if (e.stun > 0) dizzy(g, -128, time);
}

// ---------- Volcano creatures ----------

/** A rock golem (Volcano): the beetle's rules under a shell of stone. A Stomp cracks it. */
export function drawGolem(g: G, e: Enemy, time: number) {
  g.clear();
  const warn = e.state === 'windup' ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const walk = e.state === 'chase' && e.stun <= 0 ? Math.sin(time * 10 + e.id) : 0;
  const rear = e.state === 'windup' ? -6 : 0;
  shadow(g, 52);
  // Stubby stone feet.
  g.fillStyle(c(0x3a3034), 1);
  g.fillRoundedRect(-18 + walk * 3, -6, 14, 10, 3); g.fillRoundedRect(4 - walk * 3, -6, 14, 10, 3);
  g.save();
  g.translateCanvas(0, rear);
  // Body: a lump of dark rock. Whole, it is plated with stone; cracked, the hot inside shows.
  g.fillStyle(c(e.cracked ? 0xb5532a : 0x5d5560), 1); g.fillRoundedRect(-22, -40, 44, 38, 10);
  g.fillStyle(c(e.cracked ? 0xff9a3c : 0x857c8a), 1); g.fillRoundedRect(-18, -38, 30, 14, 6);
  g.lineStyle(3, c(0x2e262b), 1); g.strokeRoundedRect(-22, -40, 44, 38, 10);
  // Fists.
  g.fillStyle(c(0x4a4148), 1); g.fillCircle(-26, -16, 8); g.fillCircle(27, -16 - (rear ? 6 : 0), 8);
  if (e.cracked) {
    g.lineStyle(2.5, 0x2b2d42, 1);
    g.beginPath(); g.moveTo(-14, -36); g.lineTo(-6, -26); g.lineTo(-12, -16); g.lineTo(-4, -8); g.strokePath();
    g.beginPath(); g.moveTo(12, -36); g.lineTo(7, -24); g.lineTo(14, -14); g.strokePath();
  } else {
    g.fillStyle(0xffffff, 0.4); g.fillEllipse(-10, -33, 10, 4); // shine: the stone is hard
  }
  // Glowing eyes.
  g.fillStyle(0xffd23f, 1); g.fillCircle(4, -22, 3.5); g.fillCircle(14, -22, 3.5);
  g.fillStyle(0x2b2d42, 1); g.fillCircle(5, -22, 1.5); g.fillCircle(15, -22, 1.5);
  g.restore();
  if (e.stun > 0) dizzy(g, -52, time);
}

/** A fire wisp (Volcano): the wasp's rules as a darting flame. The horn knocks it down. */
export function drawWisp(g: G, e: Enemy, time: number) {
  g.clear();
  const down = e.grounded > 0;
  const warn = e.state === 'windup' ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const height = down ? 0 : 30 + Math.sin(time * 6 + e.id) * 4;
  shadow(g, down ? 30 : 22, down ? 0.22 : 0.14);
  g.save();
  g.translateCanvas(0, -height - 10);
  const flick = down ? 0 : Math.sin(time * 18 + e.id) * 3;
  if (down) {
    // Knocked down, it is only a smoking ember.
    g.fillStyle(c(0x6b3a2a), 1); g.fillEllipse(0, 4, 26, 16);
    g.fillStyle(c(0xff8a2a), 1); g.fillEllipse(0, 4, 14, 8);
    g.fillStyle(0x8a8088, 0.6); g.fillCircle(-4, -10 - (time * 20 % 10), 4); g.fillCircle(5, -16 - (time * 20 % 10), 3);
  } else {
    // A teardrop of flame with a bright heart.
    g.fillStyle(c(0xf2541d), 1);
    g.fillPoints([{ x: -13, y: 4 }, { x: -9, y: -10 }, { x: -3 + flick, y: -26 }, { x: 4, y: -12 }, { x: 9 + flick * 0.5, y: -20 }, { x: 13, y: 4 }, { x: 0, y: 13 }] as Phaser.Math.Vector2[], true);
    g.fillStyle(c(0xffb347), 1); g.fillEllipse(0, 2, 18, 18);
    g.fillStyle(c(0xfff3a0), 1); g.fillEllipse(0, 4, 10, 10);
  }
  eye(g, -4, 1, 2.6); eye(g, 4, 1, 2.6);
  g.restore();
  if (down) dizzy(g, -30, time);
}

/** A magma slug (Volcano): creeps along, then rears up and spits a blob of lava at a marked spot. */
export function drawSlug(g: G, e: Enemy, time: number) {
  g.clear();
  const wind = e.state === 'windup';
  const warn = wind ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const creep = e.state === 'chase' && e.stun <= 0 ? Math.sin(time * 6 + e.id) * 3 : 0;
  const rear = wind ? 8 : 0; // lifts its head to spit
  shadow(g, 50);
  // A long body in three humps, dark crust on top with glowing seams.
  g.fillStyle(c(0xf2701d), 1);
  g.fillEllipse(-14 - creep, -8, 26, 16); g.fillEllipse(0, -11, 28, 20); g.fillEllipse(15 + creep, -12 - rear, 24, 22);
  g.fillStyle(c(0x4a2f33), 1);
  g.fillEllipse(-14 - creep, -11, 22, 10); g.fillEllipse(0, -15, 24, 12); g.fillEllipse(14 + creep, -17 - rear, 18, 12);
  g.lineStyle(2, c(0xffc24a), 1);
  g.lineBetween(-8, -18, -6, -8); g.lineBetween(7, -20, 6, -9);
  // Eye stalks and a round mouth, which glows as it takes aim.
  g.lineStyle(3, c(0x4a2f33), 1);
  g.lineBetween(16 + creep, -22 - rear, 13 + creep, -34 - rear); g.lineBetween(22 + creep, -20 - rear, 25 + creep, -32 - rear);
  eye(g, 13 + creep, -35 - rear, 3); eye(g, 25 + creep, -33 - rear, 3);
  g.fillStyle(wind ? 0xfff3a0 : 0x2b2d42, 1); g.fillCircle(24 + creep, -11 - rear, wind ? 5 : 3);
  if (e.stun > 0) dizzy(g, -48, time);
}

/**
 * The Lava Serpent, the Volcano boss. Its scales come in two kinds, and it swaps
 * each time they grow back: grey STONE scales (a Stomp cracks them) and GLOWING
 * scales (the horn cracks them). So the two animals take turns opening it up.
 */
export function drawSerpent(g: G, e: Enemy, time: number) {
  g.clear();
  const warn = e.state === 'windup' ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const sway = e.stun > 0 ? 0 : Math.sin(time * 2.4) * 4;
  const rear = e.state === 'windup' ? -8 : 0;
  shadow(g, 120, 0.25);
  // What the scales look like right now.
  const scale = e.cracked ? 0xc9542a : e.hornTurn ? 0xffb347 : 0x8f8a94;
  const edge = e.cracked ? 0x7a2a1a : e.hornTurn ? 0xf2541d : 0x4d4a52;
  // Coils: three fat loops on the ground.
  const loops: [number, number, number][] = [[-34, -14, 30], [30, -12, 28], [0, -30, 34]];
  for (const [x, y, r] of loops) {
    g.fillStyle(c(0xb5361c), 1); g.fillCircle(x, y, r);
    g.lineStyle(4, c(0x5a1a12), 1); g.strokeCircle(x, y, r);
    // Scales on each loop (gone while cracked: only a few broken bits are left).
    g.fillStyle(c(scale), 1);
    for (let i = 0; i < (e.cracked ? 2 : 5); i++) {
      const a = -2.6 + i * 0.55;
      g.fillEllipse(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, 14, 10);
    }
    if (!e.cracked) { g.lineStyle(2, c(edge), 1); g.strokeCircle(x, y, r * 0.62); }
  }
  // Neck and head, rising from the middle coil.
  g.save();
  g.translateCanvas(sway, rear);
  g.fillStyle(c(0xb5361c), 1); g.fillRoundedRect(-13, -92, 26, 60, 12);
  g.lineStyle(4, c(0x5a1a12), 1); g.strokeRoundedRect(-13, -92, 26, 60, 12);
  if (!e.cracked) { g.fillStyle(c(scale), 1); for (let i = 0; i < 3; i++) g.fillEllipse(0, -46 - i * 14, 18, 9); }
  g.fillStyle(c(0xd1451f), 1); g.fillEllipse(6, -100, 50, 34);
  g.lineStyle(4, c(0x5a1a12), 1); g.strokeEllipse(6, -100, 50, 34);
  // A crest of the same scales, so the kind can be read from the head alone.
  g.fillStyle(c(scale), 1);
  g.fillTriangle(-14, -112, -8, -130, -2, -114); g.fillTriangle(-2, -116, 6, -134, 12, -116); g.fillTriangle(12, -114, 20, -128, 24, -110);
  g.lineStyle(2, c(edge), 1); g.strokeTriangle(-2, -116, 6, -134, 12, -116);
  // Eyes, nostril, forked tongue.
  g.fillStyle(0xfff3a0, 1); g.fillEllipse(14, -104, 12, 9);
  g.fillStyle(0x2b2d42, 1); g.fillEllipse(15, -104, 4, 8);
  g.fillStyle(0x5a1a12, 1); g.fillCircle(28, -98, 2);
  g.lineStyle(3, 0xffd23f, 1);
  g.lineBetween(30, -92, 40, -90); g.lineBetween(40, -90, 46, -94); g.lineBetween(40, -90, 46, -86);
  g.restore();
  if (e.hornTurn && !e.cracked) {
    // Glowing scales shimmer.
    const p = 0.5 + Math.sin(time * 5) * 0.5;
    g.fillStyle(0xfff3a0, 0.25 + p * 0.35); g.fillCircle(-34, -22, 5); g.fillCircle(30, -20, 5); g.fillCircle(0, -40, 5);
  }
  if (e.stun > 0) dizzy(g, -140, time);
}

// ---------- The room ----------

export const COLORS = {
  grassA: 0x8fd16a, grassB: 0x86c861, wall: 0x2f6b3a, canopy: 0x3f8f4a, canopyLight: 0x58ad5c,
  water: 0x4fb3e8, waterDeep: 0x3b9bd6, bank: 0x6aa84f, log: 0x9c6b3f, logDark: 0x7a5230,
};
/** The same list of colours for the Snow biome: snow underfoot, frosted pines, freezing water. */
const SNOW_COLORS: typeof COLORS = {
  grassA: 0xdfeaf5, grassB: 0xd3e1ef, wall: 0x54708c, canopy: 0x3f7566, canopyLight: 0xffffff,
  water: 0x3f86c4, waterDeep: 0x2f6fae, bank: 0xbfe0f5, log: 0x9c6b3f, logDark: 0x7a5230,
};
/** And for the Volcano: warm dark rock underfoot, black spires, glowing lava where the water would be. */
const VOLCANO_COLORS: typeof COLORS = {
  grassA: 0x6b5450, grassB: 0x624c49, wall: 0x2a2024, canopy: 0x3a2c30, canopyLight: 0x5a4347,
  water: 0xffa23a, waterDeep: 0xf2701d, bank: 0x3a2426, log: 0x8f8a8c, logDark: 0x6f6a6e,
};
export const palette = (biome: Biome): typeof COLORS => (biome === 'snow' ? SNOW_COLORS : biome === 'volcano' ? VOLCANO_COLORS : COLORS);

/**
 * A heavy stone block (Volcano). Only the T-Rex can shove it over, by walking
 * into it. `lean` is how far along the shove is, from 0 to 1: the block tips.
 */
export function drawBlock(g: G, x: number, y: number, seed: number, lean = 0) {
  const tip = lean * 5;
  g.fillStyle(0x1a0f10, 0.3); g.fillEllipse(x, y + 20, 52, 12);
  g.fillStyle(0x4d4a52, 1); g.fillRoundedRect(x - 22 + tip, y - 26 - tip, 44, 46, 5); // side
  g.fillStyle(0x8f8a94, 1); g.fillRoundedRect(x - 22 + tip, y - 30 - tip, 44, 34, 5); // top face
  g.fillStyle(0xaaa5ae, 1); g.fillRoundedRect(x - 18 + tip, y - 27 - tip, 36, 8, 3);
  g.lineStyle(2, 0x2e2b33, 1); g.strokeRoundedRect(x - 22 + tip, y - 30 - tip, 44, 50, 5);
  // A carved paw print, so it reads as "the T-Rex's job".
  g.fillStyle(0x5d5963, 1);
  g.fillCircle(x + tip, y - 8 - tip, 6);
  for (const ox of [-8, 0, 8]) g.fillCircle(x + ox + tip, y - 18 - tip + Math.abs(ox) * 0.25, 3);
  // A thin glowing crack.
  g.lineStyle(2, 0xff8a2a, 0.9);
  const cx = x + (seed % 2 ? 12 : -12) + tip;
  g.beginPath(); g.moveTo(cx, y + 2 - tip); g.lineTo(cx + 3, y + 9 - tip); g.lineTo(cx - 2, y + 16 - tip); g.strokePath();
}

export function drawBoulder(g: G, x: number, y: number, seed: number, snow = false) {
  if (snow) {
    // In the snow the same obstacle is a packed snowdrift, for the T-Rex to stomp flat.
    g.fillStyle(0x4a6a8a, 0.2); g.fillEllipse(x, y + 16, 50, 14);
    g.fillStyle(0xa9c7e3, 1); g.fillEllipse(x, y + 2, 48, 38);
    g.lineStyle(2, 0x6f97c0, 1); g.strokeEllipse(x, y + 2, 48, 38);
    g.fillStyle(0xffffff, 1); g.fillEllipse(x - 4, y - 6, 36, 24); g.fillEllipse(x + 10 - (seed % 5), y + 2, 22, 16);
    g.lineStyle(2, 0x9fbfdc, 1);
    g.beginPath(); g.moveTo(x - 14, y + 10); g.lineTo(x - 4, y + 6); g.lineTo(x + 8, y + 11); g.strokePath();
    return;
  }
  g.fillStyle(0x0b2a12, 0.22); g.fillEllipse(x, y + 16, 46, 14);
  g.fillStyle(0x8d99ae, 1); g.fillEllipse(x, y, 46, 40);
  g.fillStyle(0xa9b4c6, 1); g.fillEllipse(x - 6, y - 7, 26, 18);
  g.lineStyle(2, 0x5c677d, 1);
  g.beginPath(); g.moveTo(x + 4 + (seed % 5), y - 14); g.lineTo(x + 9, y - 2); g.lineTo(x + 3, y + 8); g.strokePath();
}

export function drawCrystal(g: G, x: number, y: number, active: boolean, time: number) {
  const pulse = 0.5 + Math.sin(time * 4) * 0.5;
  g.fillStyle(0x0b2a12, 0.22); g.fillEllipse(x, y + 18, 40, 12);
  g.fillStyle(0x7a5230, 1); g.fillRoundedRect(x - 16, y + 6, 32, 12, 4);
  const glow = active ? 0xfff07a : 0x7ad3ff;
  g.fillStyle(glow, active ? 0.45 : 0.15 + pulse * 0.2); g.fillCircle(x, y - 10, 30 + pulse * 4);
  g.fillStyle(active ? 0xffd23f : 0x58c4f6, 1);
  g.fillPoints([{ x, y: y - 36 }, { x: x + 14, y: y - 12 }, { x, y: y + 10 }, { x: x - 14, y: y - 12 }] as Phaser.Math.Vector2[], true);
  g.fillStyle(0xffffff, 0.6);
  g.fillPoints([{ x, y: y - 36 }, { x: x + 5, y: y - 12 }, { x, y: y + 10 }, { x: x - 14, y: y - 12 }] as Phaser.Math.Vector2[], true);
}

/** A wall of thorny vines. Only the T-Rex can chew through it. */
export function drawVine(g: G, x: number, y: number, time: number, seed: number, snow = false) {
  // In the snow the vines are frozen stiff: paler, and they do not sway.
  const sway = snow ? 0 : Math.sin(time * 2 + seed) * 2;
  g.fillStyle(0x0b2a12, 0.22); g.fillEllipse(x, y + 18, 48, 12);
  g.lineStyle(7, snow ? 0x5f8f96 : 0x2f7d3b, 1);
  for (let i = -1; i <= 1; i++) {
    g.beginPath(); g.moveTo(x + i * 15, y + 20); g.lineTo(x + i * 15 + sway, y); g.lineTo(x + i * 15 - sway, y - 22); g.strokePath();
  }
  g.lineStyle(5, snow ? 0x8fbfc4 : 0x3d9a4a, 1);
  g.beginPath(); g.moveTo(x - 22, y - 10); g.lineTo(x - 6, y + 2 + sway); g.lineTo(x + 8, y - 12); g.lineTo(x + 22, y + 4); g.strokePath();
  // Thorns and a couple of leaves.
  g.fillStyle(0xfff3c4, 1);
  for (const [tx, ty] of [[-16, -14], [-2, 6], [12, -16], [18, 10], [-14, 12]]) g.fillTriangle(x + tx - 3, y + ty, x + tx + 3, y + ty, x + tx, y + ty - 7);
  g.fillStyle(snow ? 0xffffff : 0x58ad5c, 1); g.fillEllipse(x - 8 + sway, y - 20, 14, 8); g.fillEllipse(x + 12 - sway, y - 2, 14, 8);
}

/** A wall of ice (Snow). Only the Unicorn's horn can shatter it. */
export function drawIce(g: G, x: number, y: number, time: number, seed: number) {
  const glint = 0.5 + Math.sin(time * 3 + seed * 1.7) * 0.5;
  g.fillStyle(0x4a6a8a, 0.2); g.fillEllipse(x, y + 20, 50, 12);
  // Three tall shards side by side.
  for (const [ox, h] of [[-15, 34], [0, 44], [15, 30]]) {
    g.fillStyle(0x8fd3f4, 0.92);
    g.fillPoints([{ x: x + ox - 9, y: y + 20 }, { x: x + ox - 6, y: y + 20 - h + 8 }, { x: x + ox, y: y + 20 - h }, { x: x + ox + 7, y: y + 20 - h + 10 }, { x: x + ox + 9, y: y + 20 }] as Phaser.Math.Vector2[], true);
    g.fillStyle(0xffffff, 0.55);
    g.fillPoints([{ x: x + ox - 6, y: y + 18 }, { x: x + ox - 4, y: y + 20 - h + 9 }, { x: x + ox, y: y + 20 - h + 2 }, { x: x + ox - 1, y: y + 18 }] as Phaser.Math.Vector2[], true);
  }
  g.lineStyle(2, 0x4aa3d8, 1); g.strokeRoundedRect(x - 24, y + 12, 48, 10, 4);
  g.fillStyle(0xffffff, 0.3 + glint * 0.6); g.fillCircle(x + 4, y - 12, 2.5 + glint * 1.5);
}

/** A stone gate that shuts a fight room, or waits for two pressure plates. */
export function drawGate(g: G, x: number, y: number, plates: boolean) {
  g.fillStyle(0x0b2a12, 0.22); g.fillEllipse(x, y + 20, 50, 12);
  g.fillStyle(plates ? 0x7a6a9c : 0x6b6f7d, 1); g.fillRoundedRect(x - 23, y - 30, 46, 52, 6);
  g.fillStyle(plates ? 0x9a8bbd : 0x8d93a3, 1); g.fillRoundedRect(x - 23, y - 30, 46, 12, 6);
  g.lineStyle(3, 0x3a3d4a, 1);
  for (let i = -1; i <= 1; i++) g.lineBetween(x + i * 12, y - 16, x + i * 12, y + 20);
  g.fillStyle(0xffe066, 1); g.fillCircle(x, y - 24, 3.5);
}

/** A pressure plate. The wide stone one needs the T-Rex; the small one sits on an island. */
export function drawPlate(g: G, x: number, y: number, heavy: boolean, down: boolean, time: number) {
  const r = heavy ? 22 : 17;
  g.fillStyle(0x3a3d4a, 0.6); g.fillEllipse(x, y + 3, r * 2 + 6, r * 1.4 + 4);
  g.fillStyle(down ? 0x7bd88f : heavy ? 0xb0a48a : 0xbfe6ff, 1); g.fillEllipse(x, y + (down ? 3 : 0), r * 2, r * 1.3);
  g.lineStyle(3, down ? 0x2f7d3b : heavy ? 0x7a6a50 : 0x4f9fd0, 1); g.strokeEllipse(x, y + (down ? 3 : 0), r * 1.3, r * 0.8);
  if (!down) { g.lineStyle(2, 0xffffff, 0.3 + Math.sin(time * 4) * 0.25); g.strokeEllipse(x, y, r * 2.5, r * 1.7); }
}

export function drawEgg(g: G, x: number, y: number, time: number) {
  const bob = Math.sin(time * 3 + x) * 2;
  g.fillStyle(0x7a5230, 1); g.fillEllipse(x, y + 10, 44, 16); // nest
  g.fillStyle(0x9c6b3f, 1); g.fillEllipse(x, y + 7, 34, 10);
  g.fillStyle(0xfff07a, 0.25 + Math.sin(time * 4) * 0.1); g.fillCircle(x, y - 8 + bob, 26);
  g.fillStyle(0xfdf6e3, 1); g.fillEllipse(x, y - 8 + bob, 24, 31);
  g.fillStyle(0x7ad3ff, 1); g.fillCircle(x - 5, y - 13 + bob, 3.5); g.fillCircle(x + 5, y - 4 + bob, 3); g.fillCircle(x + 3, y - 18 + bob, 2.5);
}

/** Beacons: a stone drum the T-Rex stomps awake, or a lantern the horn lights. */
export function drawBeacon(g: G, x: number, y: number, kind: 'stomp' | 'jab', lit: boolean, time: number) {
  const pulse = 0.5 + Math.sin(time * 5) * 0.5;
  g.fillStyle(0x0b2a12, 0.22); g.fillEllipse(x, y + 16, 44, 12);
  if (lit) { g.fillStyle(0xfff07a, 0.3 + pulse * 0.15); g.fillCircle(x, y - 14, 34 + pulse * 4); }
  if (kind === 'stomp') {
    g.fillStyle(0x8d99ae, 1); g.fillRoundedRect(x - 20, y - 12, 40, 28, 8);
    g.fillStyle(lit ? 0xffd23f : 0xe76f51, 1); g.fillEllipse(x, y - 12, 40, 16);
    g.lineStyle(3, 0x5c677d, 1); g.strokeEllipse(x, y - 12, 40, 16);
    // A little footprint so it is clear who it belongs to.
    g.fillStyle(0x1b1b2f, 0.55); g.fillEllipse(x, y - 11, 12, 6); g.fillCircle(x - 6, y - 16, 2); g.fillCircle(x, y - 17.5, 2); g.fillCircle(x + 6, y - 16, 2);
  } else {
    g.fillStyle(0x7a5230, 1); g.fillRoundedRect(x - 4, y - 18, 8, 34, 3);
    g.fillStyle(lit ? 0xffd23f : 0x58c4f6, 1);
    g.fillPoints([{ x, y: y - 44 }, { x: x + 12, y: y - 28 }, { x, y: y - 12 }, { x: x - 12, y: y - 28 }] as Phaser.Math.Vector2[], true);
    g.fillStyle(0xffffff, 0.6);
    g.fillPoints([{ x, y: y - 44 }, { x: x + 4, y: y - 28 }, { x, y: y - 12 }, { x: x - 12, y: y - 28 }] as Phaser.Math.Vector2[], true);
  }
}

/** A heart left behind by a beaten enemy. It bobs, and blinks when it is about to fade. */
export function drawHeart(g: G, x: number, y: number, left: number, time: number) {
  if (left < 4 && Math.floor(time * 8) % 2) return;
  const r = 11, hy = y - 12 + Math.sin(time * 4 + x) * 4;
  g.fillStyle(0x1b1b2f, 0.25); g.fillEllipse(x, y + 8, 26, 9);
  g.fillStyle(0x1b1b2f, 1);
  g.fillCircle(x - r * 0.5, hy - r * 0.25, r * 0.74); g.fillCircle(x + r * 0.5, hy - r * 0.25, r * 0.74);
  g.fillTriangle(x - r * 1.2, hy + r * 0.1, x + r * 1.2, hy + r * 0.1, x, hy + r * 1.3);
  g.fillStyle(0xff4d6d, 1);
  g.fillCircle(x - r * 0.5, hy - r * 0.25, r * 0.56); g.fillCircle(x + r * 0.5, hy - r * 0.25, r * 0.56);
  g.fillTriangle(x - r * 0.95, hy + r * 0.05, x + r * 0.95, hy + r * 0.05, x, hy + r);
  g.fillStyle(0xffffff, 0.7); g.fillCircle(x - r * 0.55, hy - r * 0.45, r * 0.18);
}

/**
 * The rescue shrine: a stone with a heart carved in it. It glows while a ghost
 * is waiting to be brought back, and `fill` (0..1) is how far the rescue has got.
 */
export function drawShrine(g: G, x: number, y: number, wanted: boolean, fill: number, time: number) {
  const pulse = 0.5 + Math.sin(time * 4) * 0.5;
  const glow = wanted;
  g.fillStyle(glow ? 0xcfe8ff : 0x3a3d4a, glow ? 0.25 + pulse * 0.2 : 0.3); g.fillEllipse(x, y + 6, 96, 60);
  g.lineStyle(4, glow ? 0xffffff : 0x6b6f7d, glow ? 0.6 + pulse * 0.4 : 0.7); g.strokeEllipse(x, y + 6, 88, 54);
  if (fill > 0) {
    g.lineStyle(8, 0xfff07a, 1);
    g.beginPath(); g.arc(x, y + 6, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, fill)); g.strokePath();
  }
  // The stone.
  g.fillStyle(0x1b1b2f, 0.3); g.fillEllipse(x, y + 12, 46, 16);
  g.fillStyle(0xb9c0d4, 1); g.fillRoundedRect(x - 17, y - 34, 34, 46, { tl: 15, tr: 15, bl: 4, br: 4 });
  g.fillStyle(0xffffff, 0.35); g.fillRoundedRect(x - 13, y - 30, 8, 30, 4);
  // The heart.
  const c = 0xff4d6d, hy = y - 14, r = 7;
  g.fillStyle(c, 1);
  g.fillCircle(x - r * 0.5, hy - r * 0.25, r * 0.6); g.fillCircle(x + r * 0.5, hy - r * 0.25, r * 0.6);
  g.fillTriangle(x - r, hy + r * 0.05, x + r, hy + r * 0.05, x, hy + r);
}

/** The way out. Dark until the level's job is done, then it glows. */
export function drawExit(g: G, x: number, y: number, open: boolean, time: number) {
  const pulse = 0.5 + Math.sin(time * 3) * 0.5;
  g.fillStyle(open ? 0xfff07a : 0x3a3d4a, open ? 0.3 + pulse * 0.2 : 0.35); g.fillEllipse(x, y, 124, 84);
  g.lineStyle(5, open ? 0xffd23f : 0x6b6f7d, 1); g.strokeEllipse(x, y, 112, 74);
  g.lineStyle(3, open ? 0xffffff : 0x6b6f7d, open ? 0.5 + pulse * 0.5 : 0.6); g.strokeEllipse(x, y, 80 + (open ? pulse * 14 : 0), 52 + (open ? pulse * 9 : 0));
  // A star in the middle.
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5 + (open ? time * 0.6 : 0), r = i % 2 ? 9 : 20;
    pts.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.7 });
  }
  g.fillStyle(open ? 0xffffff : 0x6b6f7d, 1); g.fillPoints(pts as Phaser.Math.Vector2[], true);
}

/** The Beetle King: a giant beetle with a crown. Its armour cracks under a Stomp and grows back. */
export function drawBoss(g: G, e: Enemy, time: number) {
  g.clear();
  const warn = e.state === 'windup' ? 0.5 + Math.sin(time * 40) * 0.3 : 0;
  const c = (hex: number) => tint(tint(hex, 0xff3b30, warn), 0xffffff, e.hurt > 0 ? 0.8 : 0);
  const walk = e.state === 'chase' ? Math.sin(time * 8) : 0;
  const rear = e.state === 'windup' ? (e.move === 'slam' ? -16 : -6) : 0;
  shadow(g, 104);
  g.lineStyle(7, c(0x2b2d42), 1);
  for (let i = -1; i <= 1; i++) g.lineBetween(i * 24, -14, i * 30 + walk * 7 * (i === 0 ? -1 : 1), 6);
  g.save();
  g.translateCanvas(0, rear);
  g.fillStyle(c(0x2b2d42), 1);
  g.fillEllipse(38, -24, 40, 36); // head
  g.lineStyle(7, c(0x2b2d42), 1);
  g.lineBetween(50, -34, 72, -50); g.lineBetween(50, -16, 74, -12); // pincers
  g.lineBetween(72, -50, 80, -40); g.lineBetween(74, -12, 80, -24);
  const shell = e.cracked ? 0xb59aa0 : 0xa4243b;
  g.fillStyle(c(shell), 1); g.fillEllipse(-4, -34, 92, 70);
  g.fillStyle(c(e.cracked ? 0xcbb6ba : 0xd8572a), 1); g.fillEllipse(-12, -47, 52, 26);
  g.lineStyle(3, c(0x5c1a26), 1); g.lineBetween(-4, -68, -4, -1);
  if (e.cracked) {
    g.lineStyle(4, 0x2b2d42, 1);
    g.beginPath(); g.moveTo(-34, -56); g.lineTo(-18, -40); g.lineTo(-28, -24); g.lineTo(-12, -10); g.strokePath();
    g.beginPath(); g.moveTo(20, -60); g.lineTo(12, -40); g.lineTo(26, -26); g.lineTo(18, -12); g.strokePath();
  } else {
    g.fillStyle(0xffffff, 0.5); g.fillEllipse(-20, -52, 22, 10);
  }
  // Crown.
  g.fillStyle(c(0xffd23f), 1);
  g.fillRect(26, -52, 26, 8);
  g.fillTriangle(26, -52, 30, -66, 35, -52); g.fillTriangle(34, -52, 39, -70, 44, -52); g.fillTriangle(43, -52, 48, -66, 52, -52);
  eye(g, 46, -30, 6); eye(g, 34, -32, 5);
  g.restore();
  if (e.stun > 0) dizzy(g, -92, time);
}

/**
 * A relic on the boss level: a glowing charm floating over a little stone stand.
 * The T-Rex's is an amber tooth (Quake Stomp and Tail Sweep); the Unicorn's is a
 * rainbow star (Rainbow Horn). Each animal fetches the other's.
 */
export function drawRelic(g: G, x: number, y: number, kind: 'trex' | 'unicorn', time: number) {
  const pulse = 0.5 + Math.sin(time * 4) * 0.5;
  const bob = Math.sin(time * 2.5 + x) * 3;
  const main = kind === 'trex' ? 0xffb347 : 0xff8fd8;
  // Glow on the floor, and the stand.
  // Kept inside its own square, so the ring of boulders or water round it stays clear.
  g.fillStyle(main, 0.18 + pulse * 0.14); g.fillEllipse(x, y + 10, 44, 20);
  g.fillStyle(0x1b1b2f, 0.3); g.fillEllipse(x, y + 16, 28, 9);
  g.fillStyle(0x8d99ae, 1); g.fillRoundedRect(x - 9, y + 6, 18, 11, 3);
  g.fillStyle(0xb9c0d4, 1); g.fillRoundedRect(x - 12, y + 3, 24, 5, 2);
  const cy = y - 12 + bob;
  g.fillStyle(main, 0.25 + pulse * 0.2); g.fillCircle(x, cy, 18 + pulse * 3);
  if (kind === 'trex') {
    // A big curved tooth.
    g.fillStyle(0x1b1b2f, 1);
    g.fillTriangle(x - 11, cy - 12, x + 11, cy - 12, x + 2, cy + 15);
    g.fillStyle(0xfff3d6, 1);
    g.fillTriangle(x - 8, cy - 10, x + 8, cy - 10, x + 2, cy + 12);
    g.fillStyle(0xffb347, 1); g.fillRect(x - 9, cy - 13, 18, 4);
  } else {
    // A five-pointed star, striped like a rainbow.
    const star = (r: number, color: number) => {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5 + time * 0.8, rr = i % 2 ? r * 0.45 : r;
        pts.push({ x: x + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
      }
      g.fillStyle(color, 1); g.fillPoints(pts as Phaser.Math.Vector2[], true);
    };
    star(17, 0x1b1b2f); star(14, 0xff6b6b); star(11, 0xffd23f); star(8, 0x7ae582); star(4, 0x58c4f6);
  }
  g.fillStyle(0xffffff, 0.7); g.fillCircle(x - 4, cy - 6, 2.5);
}

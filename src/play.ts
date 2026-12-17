// The game screen: runs the rules every frame and draws the level, the
// creatures and the effects.

import * as Phaser from 'phaser';
import { drawBeacon, drawBeetle, drawBlock, drawGolem, drawWisp, drawSlug, drawSerpent, drawBoss, drawCub, drawYeti, drawBoulder, drawCrystal, drawEgg, drawExit, drawGate, drawHeart, drawIce, drawPlant, drawPlate, drawRelic, drawShrine, drawTrex, drawUnicorn, drawVine, drawWasp , palette } from './draw';
import { guestFrame, hostAfterFrame, hostRemoteInput, online } from './online';
import { say as banner, session } from './session';
import { sfx } from './sfx';
import { botInput } from './sim/bot';
import { G as Ground } from './sim/level';
import { Enemy, GameEvent, T, TILE, TUNE, noInput } from './sim/world';

/** The map is painted in blocks of this many squares, so blocks off screen can be skipped. */
const CHUNK_W = 16, CHUNK_H = 12;
/** The faces a player can show. The rules only know them as numbers 1 to 4. */
export const EMOTES = ['👍', '❤️', '😂', '🆘'];
const watery = (t: T) => t === T.Water || t === T.Bridge || t === T.Planks;

type G = Phaser.GameObjects.Graphics;
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number; grav: number }
interface Ring { x: number; y: number; r0: number; r1: number; life: number; max: number; color: number; width: number }
interface Swoosh { x: number; y: number; angle: number; life: number; max: number; kind: 'chomp' | 'jab' }

/** True while a touch phone is held upright (the same test the page uses to show the "turn sideways" card). */
const upright = window.matchMedia('(orientation: portrait) and (pointer: coarse)');

export class PlayScene extends Phaser.Scene {
  private heroG: G[] = [];
  private emoteT: Phaser.GameObjects.Text[] = [];
  private enemyG = new Map<number, G>();
  private chunks: { g: G[]; x: number; y: number; w: number; h: number }[] = [];
  private objG!: G; // things that can change: boulders, vines, gates, crystals, plates, eggs...
  private waterG!: G;
  private groundFx!: G; // warnings painted on the floor
  private fx!: G; // sparks and swooshes on top
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private swooshes: Swoosh[] = [];
  private clock = 0;
  private lastNow = 0;
  private hitStop = 0;
  private ended = false;
  /** When to show the end card (a `performance.now()` time), or 0 while the level is still going. */
  private endAt = 0;
  private camX = 0;
  private camY = 0;

  constructor() { super('play'); }

  create() {
    this.heroG = []; this.enemyG.clear(); this.chunks = [];
    this.particles = []; this.rings = []; this.swooshes = [];
    this.clock = 0; this.hitStop = 0; this.ended = false; this.endAt = 0; this.lastNow = 0;

    const w = session.world;
    for (let cy = 0; cy * CHUNK_H < w.rows; cy++) for (let cx = 0; cx * CHUNK_W < w.cols; cx++) this.drawChunk(cx * CHUNK_W, cy * CHUNK_H);
    this.waterG = this.add.graphics().setDepth(-8);
    this.objG = this.add.graphics().setDepth(-6);
    this.groundFx = this.add.graphics().setDepth(-5);
    this.fx = this.add.graphics().setDepth(9000);
    this.heroG = [this.add.graphics(), this.add.graphics()];
    this.emoteT = [0, 1].map(() => this.add.text(0, 0, '', { fontSize: '34px', padding: { top: 6, bottom: 6 } }).setOrigin(0.5, 1).setDepth(9400).setVisible(false));

    const cam = this.cameras.main;
    cam.setBounds(0, 0, w.cols * TILE, w.rows * TILE);
    cam.setBackgroundColor(palette(w.level.biome).wall);
    this.fitCamera();
    this.scale.on('resize', this.fitCamera, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.fitCamera, this));
    const me = w.heroes[session.player];
    this.camX = me.x; this.camY = me.y;
    cam.centerOn(me.x, me.y);
  }

  private fitCamera() {
    // Show about 9 squares of height: close enough to see the animals well on a phone.
    this.cameras.main.setZoom(this.scale.height / (TILE * 9.2));
  }

  /** Paint one block of the map: the parts that never change (grass, water, trees). */
  private drawChunk(x0: number, y0: number) {
    const w = session.world;
    const x1 = Math.min(w.cols, x0 + CHUNK_W), y1 = Math.min(w.rows, y0 + CHUNK_H);
    const g = this.add.graphics().setDepth(-10);
    const top = this.add.graphics().setDepth(-9);
    const snow = w.level.biome === 'snow', volcano = w.level.biome === 'volcano', COLORS = palette(w.level.biome);
    let seed = 7 + x0 * 131 + y0 * 977;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) & 0xffff) / 0xffff;
    for (let ty = y0; ty < y1; ty++) {
      for (let tx = x0; tx < x1; tx++) {
        const t = w.level.tiles[ty * w.cols + tx] as T, x = tx * TILE, y = ty * TILE;
        if (t === T.Wall) {
          // Trees: a round leafy top that overlaps the squares around it.
          const cx = x + TILE / 2, cy = y + TILE / 2;
          if (snow) {
            // Pines under a cap of snow.
            const jx = (rnd() - 0.5) * 8, jy = (rnd() - 0.5) * 8;
            top.fillStyle(COLORS.canopy, 1); top.fillCircle(cx + jx, cy + jy, 30);
            top.fillStyle(0x2f5f52, 1); top.fillCircle(cx + jx + 6, cy + jy + 8, 16);
            top.fillStyle(COLORS.canopyLight, 1); top.fillEllipse(cx + jx - 3, cy + jy - 8, 40, 26);
            top.fillStyle(0xdcebf7, 1); top.fillEllipse(cx + jx + 6, cy + jy - 3, 18, 9);
            continue;
          }
          if (volcano) {
            // A spire of black rock with a hot crack down it.
            const jx = (rnd() - 0.5) * 8, jy = (rnd() - 0.5) * 6;
            top.fillStyle(COLORS.wall, 1); top.fillCircle(cx + jx, cy + jy + 4, 30);
            top.fillStyle(COLORS.canopy, 1);
            top.fillTriangle(cx + jx - 26, cy + jy + 18, cx + jx - 6, cy + jy - 34, cx + jx + 8, cy + jy + 18);
            top.fillTriangle(cx + jx - 4, cy + jy + 20, cx + jx + 14, cy + jy - 24, cx + jx + 28, cy + jy + 20);
            top.fillStyle(COLORS.canopyLight, 1);
            top.fillTriangle(cx + jx - 14, cy + jy + 10, cx + jx - 6, cy + jy - 30, cx + jx - 2, cy + jy + 10);
            if (rnd() < 0.5) { top.lineStyle(2, 0xff7a1a, 0.9); top.lineBetween(cx + jx + 10, cy + jy - 6, cx + jx + 14, cy + jy + 6); top.lineBetween(cx + jx + 14, cy + jy + 6, cx + jx + 9, cy + jy + 16); }
            continue;
          }
          top.fillStyle(COLORS.canopy, 1); top.fillCircle(cx + (rnd() - 0.5) * 8, cy + (rnd() - 0.5) * 8, 30);
          top.fillStyle(COLORS.canopyLight, 1); top.fillCircle(cx - 7 + rnd() * 4, cy - 8 + rnd() * 4, 14);
          continue;
        }
        if (watery(t)) {
          g.fillStyle(COLORS.waterDeep, 1); g.fillRect(x, y, TILE, TILE);
          g.fillStyle(COLORS.bank, 1);
          if (!watery(w.tileAt(tx - 1, ty))) g.fillRect(x, y, 5, TILE);
          if (!watery(w.tileAt(tx + 1, ty))) g.fillRect(x + TILE - 5, y, 5, TILE);
          if (!watery(w.tileAt(tx, ty - 1))) g.fillRect(x, y, TILE, 5);
          if (!watery(w.tileAt(tx, ty + 1))) g.fillRect(x, y + TILE - 5, TILE, 5);
          continue;
        }
        g.fillStyle((tx + ty) % 2 ? COLORS.grassA : COLORS.grassB, 1);
        g.fillRect(x, y, TILE, TILE);
        const under = w.level.ground[ty * w.cols + tx];
        if (under === Ground.Slick) {
          // Slippery ice: a glassy blue sheet with white skate marks.
          g.fillStyle(0x9fd8f2, 1); g.fillRoundedRect(x + 1, y + 1, TILE - 2, TILE - 2, 7);
          g.fillStyle(0xc9ecfb, 1); g.fillRoundedRect(x + 5, y + 5, TILE - 10, TILE - 16, 6);
          g.lineStyle(2, 0xffffff, 0.9);
          const sx = x + 8 + rnd() * 14, sy = y + 12 + rnd() * 20;
          g.lineBetween(sx, sy, sx + 14, sy - 6); g.lineBetween(sx + 6, sy + 8, sx + 16, sy + 4);
          continue;
        }
        if (under === Ground.Wind) {
          // Windy ground: swept bare and grey-blue, with little arrows. The moving streaks are drawn each frame.
          g.fillStyle(0xb4c3d6, 1); g.fillRect(x, y, TILE, TILE);
          g.lineStyle(2, 0x8497b0, 0.8);
          g.lineBetween(x + 12, y + 16, x + 30, y + 16); g.lineBetween(x + 24, y + 11, x + 30, y + 16); g.lineBetween(x + 24, y + 21, x + 30, y + 16);
          g.lineBetween(x + 18, y + 34, x + 36, y + 34); g.lineBetween(x + 30, y + 29, x + 36, y + 34); g.lineBetween(x + 30, y + 39, x + 36, y + 34);
          continue;
        }
        if (under === Ground.Vent) {
          // A fire vent: scorched black rock with three slits. The glow and the flames are drawn each frame.
          g.fillStyle(0x2b2022, 1); g.fillRoundedRect(x + 2, y + 2, TILE - 4, TILE - 4, 8);
          g.fillStyle(0x7a2c14, 1);
          for (let i = 0; i < 3; i++) g.fillRoundedRect(x + 9, y + 11 + i * 11, TILE - 18, 5, 2);
          continue;
        }
        if (under === Ground.Rocks) {
          // Where rocks fall: pale, cracked ground littered with broken bits.
          g.fillStyle(0x6b5a55, 1); g.fillRoundedRect(x + 1, y + 1, TILE - 2, TILE - 2, 5);
          g.fillStyle(0x4a3c3a, 1);
          for (let i = 0; i < 4; i++) g.fillCircle(x + 7 + rnd() * 34, y + 7 + rnd() * 34, 2 + rnd() * 3);
          g.lineStyle(2, 0x4a3c3a, 1);
          const kx = x + 12 + rnd() * 20, ky = y + 12 + rnd() * 20;
          g.lineBetween(kx, ky, kx + 9, ky - 5); g.lineBetween(kx, ky, kx - 4, ky + 9);
          continue;
        }
        if (snow) {
          // Soft dips in the snow and the odd sparkle.
          for (let i = 0; i < 2; i++) {
            const px = x + 6 + rnd() * 36, py = y + 8 + rnd() * 34;
            if (rnd() < 0.25) { g.fillStyle(0xffffff, 1); g.fillCircle(px, py, 2); }
            else { g.fillStyle(0xc3d5e6, 1); g.fillEllipse(px, py, 12, 4); }
          }
          continue;
        }
        if (volcano) {
          // Cracks in the rock, and the odd glowing ember.
          for (let i = 0; i < 2; i++) {
            const px = x + 6 + rnd() * 36, py = y + 8 + rnd() * 34;
            if (rnd() < 0.15) { g.fillStyle(0xff8a2a, 1); g.fillCircle(px, py, 2); }
            else { g.lineStyle(2, 0x4a3836, 1); g.lineBetween(px, py, px + 8, py + 3); }
          }
          continue;
        }
        // Grass tufts and the odd flower.
        for (let i = 0; i < 2; i++) {
          const px = x + 6 + rnd() * 36, py = y + 8 + rnd() * 34;
          if (rnd() < 0.12) { g.fillStyle(rnd() < 0.5 ? 0xfff07a : 0xffb3d1, 1); g.fillCircle(px, py, 3); g.fillStyle(0xffffff, 1); g.fillCircle(px, py, 1.2); }
          else { g.fillStyle(0x6fb552, 1); g.fillTriangle(px - 3, py, px, py - 7, px + 3, py); }
        }
      }
    }
    this.chunks.push({ g: [g, top], x: x0 * TILE, y: y0 * TILE, w: (x1 - x0) * TILE, h: (y1 - y0) * TILE });
  }

  update() {
    const w = session.world;
    // Measure real time ourselves: the game engine's own figure is smoothed and runs short when frames are slow.
    const now = performance.now();
    const elapsed = Math.min(this.lastNow ? (now - this.lastNow) / 1000 : 1 / 60, 0.1);
    this.lastNow = now;
    // On a slow phone a frame can take a while. Run the rules in small equal
    // steps so the game keeps its real speed instead of going into slow motion.
    let frame = elapsed;
    this.clock += frame;

    // A few frozen frames when a big hit lands makes it feel heavier.
    if (this.hitStop > 0) { this.hitStop -= frame; frame = 0; }

    // A phone held upright shows a "turn sideways" card over the game. Without a
    // friend to keep waiting, the level pauses until the phone is turned.
    // The same goes for the pause card.
    if (online.role !== 'guest' && !online.linked && (upright.matches || session.paused)) frame = 0;

    if (online.role === 'guest') {
      // A guest's phone follows the host. With no connection the game simply waits.
      guestFrame(w, frame, session.auto ? botInput(w, session.player, { hunt: true }) : session.input);
    } else {
      const mate = 1 - session.player;
      const mine = session.auto ? botInput(w, session.player, { hunt: true }) : session.input;
      const stepped = frame;
      while (frame > 0.0001 && w.status === 'play') {
        const dt = Math.min(frame, 1 / 60);
        frame -= dt;
        const inputs = [noInput(), noInput()];
        inputs[session.player] = mine;
        // The second animal is the friend if one is connected, otherwise the computer.
        inputs[mate] = hostRemoteInput(w, mate) ?? botInput(w, mate, { hunt: session.auto });
        w.step(dt, inputs);
      }
      hostAfterFrame(w, session.player, mine, stepped);
    }
    for (const ev of w.events) this.onEvent(ev);
    w.events.length = 0;

    this.updateFx(elapsed);
    this.drawWorld();
    this.followCamera();

    // The end card follows a moment after the level ends. Real time is used, not the game engine's
    // clock, which runs slow on a struggling phone and would leave the player waiting.
    if (w.status !== 'play' && !this.ended) {
      this.ended = true;
      this.endAt = now + 900;
    }
    if (this.endAt && now >= this.endAt) {
      this.endAt = 0;
      session.onEnd(w.status === 'won');
    }
  }

  private followCamera() {
    const w = session.world, cam = this.cameras.main;
    const focus = w.heroes[session.player];
    // Look a little ahead of where the player is facing.
    const tx = focus.x + focus.fx * 50, ty = focus.y + focus.fy * 30;
    this.camX += (tx - this.camX) * 0.08;
    this.camY += (ty - this.camY) * 0.08;
    cam.centerOn(this.camX, this.camY);
  }

  // ---------- Effects ----------

  private burst(x: number, y: number, n: number, color: number, speed = 160, size = 4, grav = 300) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
      const life = 0.3 + Math.random() * 0.35;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life, max: life, color, size: size * (0.6 + Math.random() * 0.8), grav });
    }
  }

  private ring(x: number, y: number, r0: number, r1: number, life: number, color: number, width = 5) {
    this.rings.push({ x, y, r0, r1, life, max: life, color, width });
  }

  private say(x: number, y: number, text: string, color = '#ffffff') {
    const t = this.add.text(x, y, text, { fontFamily: 'system-ui, sans-serif', fontSize: '20px', fontStyle: 'bold', color, stroke: '#1b1b2f', strokeThickness: 5 })
      .setOrigin(0.5).setDepth(9500);
    this.tweens.add({ targets: t, y: y - 36, alpha: 0, duration: 800, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  private onEvent(ev: GameEvent) {
    sfx[ev.type]?.();
    const cam = this.cameras.main;
    const w = session.world;
    switch (ev.type) {
      case 'chomp': {
        const h = w.heroes[0];
        this.swooshes.push({ x: h.x, y: h.y - 22, angle: Math.atan2(h.fy, h.fx), life: 0.16, max: 0.16, kind: 'chomp' });
        break;
      }
      case 'jab': {
        const h = w.heroes[1];
        this.swooshes.push({ x: h.x, y: h.y - 26, angle: Math.atan2(h.fy, h.fx), life: 0.14, max: 0.14, kind: 'jab' });
        break;
      }
      case 'stomp':
        cam.shake(220, 0.012);
        this.ring(ev.x, ev.y, 20, w.stompRadius(w.heroes[0]), 0.35, w.powered(w.heroes[0]) ? 0xffd23f : 0xffffff, 8);
        this.burst(ev.x, ev.y, 16, 0xc8b68a, 220, 5, 200);
        break;
      case 'dive':
        this.ring(ev.x, ev.y, 10, TUNE.unicorn.diveRadius, 0.25, 0xffc93c, 6);
        this.burst(ev.x, ev.y, 10, 0xfff07a, 200, 4);
        break;
      case 'hit':
        this.burst(ev.x, ev.y - 18, 6, 0xffffff, 170, 4);
        this.hitStop = 0.035;
        break;
      case 'enemyDead':
        this.burst(ev.x, ev.y - 16, ev.kind === 'boss' ? 60 : 18, ev.kind === 'cub' ? 0x9ec9e8 : ev.kind === 'wasp' ? 0xffd23f : ev.kind === 'plant' ? 0xd62839 : ev.kind === 'boss' ? 0xffd23f : 0x8a63c2, ev.kind === 'boss' ? 380 : 240, 6);
        this.ring(ev.x, ev.y, 8, 50, 0.25, 0xffffff, 4);
        this.hitStop = 0.06;
        cam.shake(90, 0.005);
        break;
      case 'clink':
        this.say(ev.x, ev.y - 30, 'CLINK!', '#cfd8ff');
        this.burst(ev.x, ev.y - 10, 5, 0xcfd8ff, 200, 3);
        break;
      case 'crack':
        this.say(ev.x, ev.y - 40, 'CRACK!', '#ffe066');
        this.burst(ev.x, ev.y - 16, 10, 0x6a4c93, 200, 5);
        break;
      case 'miss': this.say(ev.x, ev.y - 30, 'too high!', '#ffd6a5'); break;
      case 'grounded': this.say(ev.x, ev.y - 50, 'grounded!', '#ffe066'); break;
      case 'boulder':
        this.burst(ev.x, ev.y, 16, w.level.biome === 'snow' ? 0xffffff : 0x8d99ae, 260, 8, 500);
        break;
      case 'vine': this.burst(ev.x, ev.y, 12, w.level.biome === 'snow' ? 0x8fbfc4 : 0x3d9a4a, 220, 6, 400); break;
      case 'gust':
        this.say(ev.x, ev.y - 50, 'too windy!', '#dff3ff');
        this.burst(ev.x, ev.y - 20, 8, 0xffffff, 240, 3, 0);
        break;
      case 'block':
        this.say(ev.x, ev.y - 40, 'Shove!', '#ffe066');
        this.burst(ev.x, ev.y, 16, 0x8f8a94, 260, 8, 500);
        this.ring(ev.x, ev.y, 8, 50, 0.3, 0xffb347, 4);
        break;
      case 'burn':
        this.say(ev.x, ev.y - 50, 'Hot!', '#ffb347');
        this.burst(ev.x, ev.y, 14, 0xf2701d, 240, 6, 300);
        break;
      case 'rock':
        this.say(ev.x, ev.y - 50, 'Ouch!', '#ffe066');
        this.burst(ev.x, ev.y, 14, 0x7d6a64, 260, 7, 500);
        break;
      case 'blob':
        this.burst(ev.x, ev.y, 18, 0xf2701d, 240, 6, 300);
        this.ring(ev.x, ev.y, 10, TUNE.slug.blast, 0.3, 0xffb347, 5);
        break;
      case 'bonk':
        this.say(ev.x, ev.y - 50, 'Bonk!', '#ffe066');
        this.burst(ev.x, ev.y - 10, 10, 0xffffff, 200, 5);
        break;
      case 'ice':
        this.burst(ev.x, ev.y - 6, 16, 0x8fd3f4, 280, 6, 500);
        this.burst(ev.x, ev.y - 6, 8, 0xffffff, 200, 4, 300);
        this.ring(ev.x, ev.y, 8, 50, 0.3, 0xffffff, 4);
        break;
      case 'bridge':
        this.say(ev.x, ev.y - 50, 'A bridge drops!', '#fff07a');
        this.ring(ev.x, ev.y - 10, 10, 90, 0.5, 0xfff07a, 6);
        cam.shake(160, 0.006);
        break;
      case 'gate': banner('Click! A gate slides open.', 2); cam.shake(160, 0.006); break;
      case 'egg': {
        const p = w.progress();
        this.say(ev.x, ev.y - 40, `Egg ${p.done} of ${p.need}!`, '#fff07a');
        this.burst(ev.x, ev.y - 10, 14, 0xfff07a, 200, 5);
        break;
      }
      case 'beacon': {
        const p = w.progress();
        this.say(ev.x, ev.y - 56, `Beacon ${p.done} of ${p.need}!`, '#fff07a');
        this.ring(ev.x, ev.y - 14, 10, 110, 0.6, 0xfff07a, 6);
        break;
      }
      case 'exitOpen': banner('The way out is open!\nFollow the gold arrow.', 3.5); break;
      case 'arenaLock': banner('Ambush! The doors slam shut.', 2.2); cam.shake(200, 0.008); break;
      case 'arenaClear': banner('Room clear!', 1.6); break;
      case 'shellBack': this.say(ev.x, ev.y - 100, 'Armour is back!', '#cfd8ff'); break;
      case 'slam':
        cam.shake(300, 0.016);
        this.ring(ev.x, ev.y, 30, TUNE.boss.slamRadius, 0.4, 0xff6b6b, 10);
        this.burst(ev.x, ev.y, 22, 0xc8b68a, 280, 6, 200);
        break;
      case 'splash':
        if (w.level.biome === 'volcano') this.say(ev.x, ev.y - 40, 'Hot!', '#ffb347');
        this.burst(ev.x, ev.y, 18, w.level.biome === 'volcano' ? 0xff8a2a : 0xbfe6ff, 220, 5);
        this.ring(ev.x, ev.y, 6, 40, 0.4, 0xffffff, 3);
        break;
      case 'heroHurt':
        this.burst(ev.x, ev.y - 24, 8, 0xff6b6b, 180, 4);
        if (ev.hero === session.player) { cam.shake(140, 0.008); cam.flash(120, 255, 80, 80); }
        break;
      case 'windup': if (ev.kind !== 'boss') this.say(ev.x, ev.y - 54, '!', '#ff5a4d'); break;
      case 'stagger':
        this.say(ev.x, ev.y - 60, 'Stopped!', '#fff07a');
        this.ring(ev.x, ev.y, 8, 46, 0.3, 0xfff07a, 5);
        break;
      case 'heartDrop': this.burst(ev.x, ev.y - 10, 8, 0xff4d6d, 140, 4); break;
      case 'heart': this.say(ev.x, ev.y - 40, '+♥', '#ff8fa3'); this.ring(ev.x, ev.y, 6, 50, 0.4, 0xff4d6d, 4); break;
      case 'ram': this.say(ev.x, ev.y - 70, 'RAM!', '#ffb347'); cam.shake(120, 0.006); break;
      case 'shield': this.say(ev.x, ev.y - 70, 'Shield!', '#9be7ff'); this.ring(ev.x, ev.y, 10, 60, 0.4, 0x9be7ff, 6); break;
      case 'shieldHit': this.ring(ev.x, ev.y, 30, 50, 0.25, 0x9be7ff, 6); break;
      case 'shieldEnd': this.burst(ev.x, ev.y - 20, 10, 0x9be7ff, 160, 4); break;
      case 'gem': this.say(ev.x, ev.y - 30, '+💎', '#9be7ff'); break;
      case 'heroGhost':
        this.burst(ev.x, ev.y - 20, 26, 0xcfe8ff, 200, 6, -60);
        this.ring(ev.x, ev.y, 10, 80, 0.7, 0xcfe8ff, 5);
        if (ev.hero === session.player) banner(`You are a ghost!\nBack in ${TUNE.ghostTime} seconds if your partner holds on.`, 3);
        else banner('Your partner is a ghost!\nStay alive, or stand on the shrine to bring them back sooner.', 4);
        break;
      case 'spook': this.ring(ev.x, ev.y, 14, TUNE.ghost.spookRadius, 0.35, 0xcfe8ff, 6); this.say(ev.x, ev.y - 70, 'Boo!', '#cfe8ff'); break;
      case 'shrine':
        banner('Back from the beyond!', 2.2);
        this.ring(ev.x, ev.y, 10, 130, 0.7, 0xfff07a, 8);
        this.burst(ev.x, ev.y - 20, 26, 0xfff07a, 240, 6);
        break;
      case 'relic': {
        // `hero` is the animal the relic powers.
        const who = ev.hero === 0 ? 'T-Rex' : 'Unicorn';
        const what = ev.hero === 0 ? 'Quake Stomp and Tail Sweep!' : 'Rainbow Horn!';
        banner(ev.hero === session.player ? `Your relic! ${what}` : `The ${who}'s relic! ${what}`, 3);
        this.ring(ev.x, ev.y - 30, 10, 120, 0.7, ev.hero === 0 ? 0xffb347 : 0xff8fd8, 8);
        this.burst(ev.x, ev.y - 30, 26, ev.hero === 0 ? 0xffb347 : 0xff8fd8, 240, 6);
        break;
      }
      case 'heroBack': this.ring(ev.x, ev.y, 60, 10, 0.4, 0xfff07a, 5); break;
      case 'ping': this.ring(ev.x, ev.y, 10, 90, 0.6, 0x7ad3ff, 5); this.ring(ev.x, ev.y, 10, 60, 0.8, 0x7ad3ff, 3); break;
      default: break;
    }
  }

  private updateFx(dt: number) {
    for (const p of this.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt; p.vx *= 0.96; }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const s of this.swooshes) s.life -= dt;
    this.swooshes = this.swooshes.filter((s) => s.life > 0);
  }

  // ---------- Drawing every frame ----------

  /**
   * Volcano: the moving part of fire vents and falling rocks, for the squares in
   * view. `floor` is painted under the animals and `sky` over them. What each
   * square is doing comes from `world.hazardAt`, the same sum the rules use, so
   * what you see is exactly when it hurts.
   */
  private drawHazards(floor: G, sky: G, tx0: number, tx1: number, ty0: number, ty1: number) {
    const w = session.world, time = this.clock;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const under = w.level.ground[ty * w.cols + tx];
      if (under !== Ground.Vent && under !== Ground.Rocks) continue;
      const z = w.hazardAt(tx, ty), x = tx * TILE, y = ty * TILE, cx = x + TILE / 2, cy = y + TILE / 2;
      if (under === Ground.Vent) {
        if (z.phase === 'warn') {
          // The slits glow brighter and brighter, with a quick flicker.
          floor.fillStyle(0xff8a2a, 0.2 + 0.55 * z.t + 0.1 * Math.sin(time * 30));
          floor.fillRoundedRect(x + 3, y + 3, TILE - 6, TILE - 6, 8);
          floor.fillStyle(0xffe08a, 0.9);
          for (let i = 0; i < 3; i++) floor.fillRoundedRect(x + 9, y + 11 + i * 11, TILE - 18, 5, 2);
        } else if (z.phase === 'hit') {
          // Fire: a bright floor and three flickering flames.
          floor.fillStyle(0xffb347, 0.9); floor.fillRoundedRect(x + 2, y + 2, TILE - 4, TILE - 4, 8);
          for (let i = 0; i < 3; i++) {
            const fx = x + 10 + i * 14, tall = 26 + 12 * Math.sin(time * 40 + i * 2 + tx);
            floor.fillStyle(0xf2541d, 0.95); floor.fillTriangle(fx - 8, cy + 14, fx + 8, cy + 14, fx, cy + 14 - tall);
            floor.fillStyle(0xffe08a, 0.95); floor.fillTriangle(fx - 4, cy + 14, fx + 4, cy + 14, fx, cy + 14 - tall * 0.55);
          }
        }
        continue;
      }
      if (z.phase === 'warn') {
        // A shadow grows where the rock will land, with a red ring so it is hard to miss...
        floor.fillStyle(0x000000, 0.2 + 0.35 * z.t); floor.fillEllipse(cx, cy + 4, 14 + 28 * z.t, 8 + 14 * z.t);
        floor.lineStyle(3, 0xff5a3c, 0.5 + 0.5 * z.t); floor.strokeCircle(cx, cy, TILE * 0.46);
        // ...and the rock itself drops in from above.
        const up = (1 - z.t) * (1 - z.t) * 420;
        sky.fillStyle(0x4a3c3a, 1); sky.fillCircle(cx, cy - up, 15);
        sky.fillStyle(0x7d6a64, 1); sky.fillCircle(cx - 4, cy - up - 4, 8);
      } else if (z.phase === 'hit') {
        floor.fillStyle(0xffffff, 0.55); floor.fillCircle(cx, cy, TILE * 0.5);
        sky.fillStyle(0x4a3c3a, 1); sky.fillCircle(cx, cy, 15);
        sky.fillStyle(0x7d6a64, 1); sky.fillCircle(cx - 4, cy - 4, 8);
      } else if (z.t < 0.12) {
        // Just landed: the rock breaks into bits that fly apart and fade.
        const a = z.t / 0.12;
        floor.fillStyle(0x7d6a64, 1 - a);
        for (let i = 0; i < 5; i++) floor.fillCircle(cx + Math.cos(i * 1.3 + tx) * (8 + 26 * a), cy + Math.sin(i * 1.3 + tx) * (8 + 26 * a), 5 - 3 * a);
      }
    }
  }

  private drawWorld() {
    const w = session.world, time = this.clock;

    // Only bother with what the camera can see.
    const view = this.cameras.main.worldView;
    for (const c of this.chunks) {
      const on = c.x < view.right + 40 && c.x + c.w > view.x - 40 && c.y < view.bottom + 40 && c.y + c.h > view.y - 40;
      c.g[0].setVisible(on); c.g[1].setVisible(on);
    }
    const tx0 = Math.max(0, Math.floor(view.x / TILE) - 1), tx1 = Math.min(w.cols - 1, Math.floor(view.right / TILE) + 1);
    const ty0 = Math.max(0, Math.floor(view.y / TILE) - 1), ty1 = Math.min(w.rows - 1, Math.floor(view.bottom / TILE) + 2);
    const inView = (o: { x: number; y: number }) => o.x > view.x - 80 && o.x < view.right + 80 && o.y > view.y - 80 && o.y < view.bottom + 100;

    // Water ripples, and everything that can change: bridges, boulders, vines, gates.
    const wg = this.waterG, og = this.objG;
    wg.clear(); og.clear();
    const snow = w.level.biome === 'snow', COLORS = palette(w.level.biome);
    const volcano = w.level.biome === 'volcano';
    const ripple = volcano ? 0xffe08a : 0xffffff, rippleA = volcano ? 0.7 : 0.35; // lava glows instead of glinting
    const pusher = w.heroes[0];
    wg.lineStyle(2, ripple, rippleA);
    // Flat things first, so standing things are drawn over them.
    for (const p of w.plates) if (inView(p)) drawPlate(og, p.x, p.y, p.heavy, p.down, time);
    if (inView(w.level.shrine)) drawShrine(og, w.level.shrine.x, w.level.shrine.y, w.heroes.some((h) => h.state === 'ghost'), w.shrineT / TUNE.shrineTime, time);
    if (inView(w.level.exit)) drawExit(og, w.level.exit.x, w.level.exit.y, w.exitOpen, time);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = w.tileAt(tx, ty), x = tx * TILE, y = ty * TILE;
        if (w.level.ground[ty * w.cols + tx] === Ground.Wind) {
          // White streaks racing across, so the wind looks like wind.
          const p = (time * 150 + ty * 29 + tx * 13) % (TILE * 2) - TILE / 2;
          wg.lineStyle(3, 0xffffff, 0.75);
          wg.lineBetween(x + p, y + 10 + (tx * 7) % 12, x + p + 18, y + 10 + (tx * 7) % 12);
          wg.lineBetween(x + ((p + 40) % (TILE * 2)) - 10, y + 32, x + ((p + 40) % (TILE * 2)) + 6, y + 32);
          wg.lineStyle(2, ripple, rippleA);
        }
        if (t === T.Water || t === T.Bridge) {
          const ox = ((time * 14 + ty * 17 + tx * 31) % TILE);
          wg.lineBetween(x + 8, y + ox, x + 20, y + ox);
          wg.lineBetween(x + 26, y + ((ox + 24) % TILE), x + 40, y + ((ox + 24) % TILE));
        } else if (t === T.Planks) {
          const across = watery(w.tileAt(tx, ty - 1)) || watery(w.tileAt(tx, ty + 1)); // logs lie across the way you walk
          for (let i = 0; i < 4; i++) {
            og.fillStyle(i % 2 ? COLORS.log : COLORS.logDark, 1);
            if (across) og.fillRoundedRect(x + i * 12, y - 3, 12, TILE + 6, 4); else og.fillRoundedRect(x - 3, y + i * 12, TILE + 6, 12, 4);
          }
        } else if (t === T.Boulder) drawBoulder(og, x + TILE / 2, y + TILE / 2, ty + tx, snow);
        else if (t === T.Vine) drawVine(og, x + TILE / 2, y + TILE / 2, time, tx + ty, snow);
        else if (t === T.Ice) drawIce(og, x + TILE / 2, y + TILE / 2, time, tx + ty);
        else if (t === T.Block) {
          // The block the T-Rex is shoving right now tips over as the shove goes on.
          const mine = pusher.push > 0 && Math.hypot(x + TILE / 2 - pusher.x, y + TILE / 2 - pusher.y) < pusher.r + TILE / 2 + 14;
          drawBlock(og, x + TILE / 2, y + TILE / 2, tx + ty, mine ? pusher.push / TUNE.push.time : 0);
        }
        else if (t === T.Gate) drawGate(og, x + TILE / 2, y + TILE / 2, w.level.tag[ty * w.cols + tx] >= 0);
      }
    }
    for (const c of w.crystals) if (inView(c)) drawCrystal(og, c.x, c.y, c.active, time);
    for (const d of w.hearts) if (inView(d)) drawHeart(og, d.x, d.y, d.t, time);
    for (const e of w.eggs) if (!e.taken && inView(e)) drawEgg(og, e.x, e.y, time);
    for (const b of w.beacons) if (inView(b)) drawBeacon(og, b.x, b.y, b.kind, b.lit, time);
    for (const r of w.relics) if (!r.taken && inView(r)) drawRelic(og, r.x, r.y, r.kind, time);

    // Warnings on the floor, so attacks can be dodged.
    const gf = this.groundFx;
    gf.clear();
    for (const e of w.enemies) {
      if (e.state !== 'windup') continue;
      if (e.kind === 'boss') {
        const k = e.move === 'slam' ? TUNE.boss.slamWindup : TUNE.boss.chargeWindup, p = 1 - e.t / k;
        if (e.move === 'slam') {
          gf.fillStyle(0xff3b30, 0.12 + p * 0.22); gf.fillCircle(e.x, e.y, TUNE.boss.slamRadius);
          gf.lineStyle(4, 0xff3b30, 0.8); gf.strokeCircle(e.x, e.y, TUNE.boss.slamRadius * p);
        } else {
          const len = TUNE.boss.chargeSpeed * TUNE.boss.chargeTime;
          gf.lineStyle(e.r * 2, 0xff3b30, 0.12 + p * 0.25);
          gf.lineBetween(e.x, e.y, e.x + e.dx * len, e.y + e.dy * len);
        }
        continue;
      }
      if (e.kind === 'slug') {
        // The spot the slug's blob will land on: the middle fills like a countdown.
        const p = 1 - e.t / TUNE.slug.windup, r = TUNE.slug.blast;
        gf.fillStyle(0xff3b30, 0.16); gf.fillCircle(e.dx, e.dy, r);
        gf.fillStyle(0xff3b30, 0.22 + p * 0.2); gf.fillCircle(e.dx, e.dy, r * p);
        gf.lineStyle(4, 0xff3b30, 0.9); gf.strokeCircle(e.dx, e.dy, r);
        // And the blob itself, arcing over from the slug.
        const bx = e.x + (e.dx - e.x) * p, by = e.y + (e.dy - e.y) * p - Math.sin(p * Math.PI) * 90;
        gf.fillStyle(0xf2701d, 1); gf.fillCircle(bx, by - 20, 9);
        gf.fillStyle(0xfff3a0, 1); gf.fillCircle(bx - 2, by - 22, 4);
        continue;
      }
      if (e.kind === 'cub') {
        // The lane the cub is about to roll down.
        const p = 1 - e.t / TUNE.cub.windup, len = TUNE.cub.rollSpeed * TUNE.cub.rollTime;
        gf.lineStyle(e.r * 2, 0xff3b30, 0.14 + p * 0.28);
        gf.lineBetween(e.x, e.y, e.x + e.dx * len, e.y + e.dy * len);
        continue;
      }
      const k = e.kind === 'plant' ? TUNE.plant.windup : e.kind === 'beetle' ? TUNE.beetle.windup : TUNE.wasp.windup;
      const p = 1 - e.t / k;
      if (e.kind === 'plant' || e.kind === 'beetle') {
        // The red circle is exactly where the bite will land; the darker middle grows
        // like a countdown, and the bite comes when it fills the circle.
        const r = e.kind === 'plant' ? TUNE.plant.biteRadius : TUNE.beetle.reach;
        gf.fillStyle(0xff3b30, 0.16); gf.fillCircle(e.x, e.y, r);
        gf.fillStyle(0xff3b30, 0.22 + p * 0.2); gf.fillCircle(e.x, e.y, r * p);
        gf.lineStyle(4, 0xff3b30, 0.9); gf.strokeCircle(e.x, e.y, r);
      } else {
        const len = TUNE.wasp.dashSpeed * TUNE.wasp.dashTime;
        gf.lineStyle(10, 0xff3b30, 0.15 + p * 0.3);
        gf.lineBetween(e.x, e.y, e.x + e.dx * len, e.y + e.dy * len);
      }
    }
    // A ring under the animal you control, and the stomp reach while winding up.
    const me = w.heroes[session.player];
    gf.lineStyle(3, 0xfff07a, me.state === 'ghost' ? 0.5 : 0.9); gf.strokeEllipse(me.x, me.y + 4, me.r * 2.6, me.r * 1.1);
    // While the two are close enough for the together-only moves, a soft gold thread joins them.
    if (w.together()) {
      const [a, b] = w.heroes;
      gf.lineStyle(5, 0xfff07a, 0.16 + Math.sin(time * 4) * 0.06); gf.lineBetween(a.x, a.y + 4, b.x, b.y + 4);
    }
    for (const h of w.heroes) {
      if (h.state !== 'alive') continue;
      // An animal powered by its relic has a soft glow at its feet in the relic's colour.
      if (w.powered(h)) {
        gf.fillStyle(h.kind === 'trex' ? 0xffb347 : 0xff8fd8, 0.2 + Math.sin(time * 5) * 0.08);
        gf.fillEllipse(h.x, h.y + 4, h.r * 3.4, h.r * 1.5);
      }
      // The Unicorn's shield is a blue bubble; the ramming T-Rex leaves a streak behind it.
      if (h.shield > 0 && !(h.shieldT < 2 && Math.floor(h.shieldT * 6) % 2)) {
        gf.fillStyle(0x9be7ff, 0.2); gf.fillCircle(h.x, h.y - 14, h.r + 22);
        gf.lineStyle(3, 0x9be7ff, 0.9); gf.strokeCircle(h.x, h.y - 14, h.r + 22);
      }
      if (h.dash > 0) {
        gf.lineStyle(h.r * 1.6, 0xffb347, 0.35); gf.lineBetween(h.x, h.y, h.x - h.dashX * 90, h.y - h.dashY * 90);
        if (Math.random() < 0.8) this.burst(h.x - h.dashX * 20, h.y + 10, 2, 0xc8b68a, 120, 4);
      }
    }
    // Spooked enemies get a shivering pale ring; a haunting ghost shows how far along it is.
    for (const e of w.enemies) {
      if (e.spook <= 0 || !inView(e)) continue;
      gf.lineStyle(4, 0xcfe8ff, Math.min(1, e.spook) * 0.9);
      gf.strokeCircle(e.x + Math.sin(time * 40 + e.id) * 2, e.y, e.r + 10);
    }
    for (const h of w.heroes) {
      if (h.state !== 'ghost' || h.haunt <= 0) continue;
      gf.lineStyle(7, 0xcfe8ff, 0.95);
      gf.beginPath(); gf.arc(h.x, h.y, h.r + 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, h.haunt / TUNE.ghost.hauntTime)); gf.strokePath();
    }
    const rex = w.heroes[0];
    if (rex.spPending >= 0) { gf.fillStyle(0xffffff, 0.15); gf.fillCircle(rex.x, rex.y, w.stompRadius(rex)); }

    // Heroes.
    w.heroes.forEach((h, i) => {
      const g = this.heroG[i];
      // The little face it is showing, in a bubble above its head.
      const em = this.emoteT[i], on = h.emoteT > 0 && h.emote > 0;
      em.setVisible(on);
      if (on) em.setText(EMOTES[h.emote - 1] ?? '').setPosition(h.x, h.y - 86 - (h.flying ? 30 : 0) - Math.sin(Math.min(1, (2.5 - h.emoteT) * 4) * Math.PI) * 10).setAlpha(Math.min(1, h.emoteT * 3));
      if (h.kind === 'trex') drawTrex(g, h, time); else drawUnicorn(g, h, time);
      if (Math.abs(h.fx) > 0.2) g.setScale(h.fx < 0 ? -1 : 1, 1);
      if (h.state === 'ghost') {
        // A ghost is the same animal, see-through, bobbing in the air with a halo.
        g.lineStyle(4, 0xfff7c2, 1); g.strokeEllipse(0, h.kind === 'trex' ? -78 : -74, 30, 10);
        g.setPosition(h.x, h.y - 12 + Math.sin(time * 3 + i) * 5);
        g.setAlpha(0.45 + Math.sin(time * 5) * 0.08);
        g.setDepth(h.y + 60);
        return;
      }
      g.setPosition(h.x, h.y);
      g.setAlpha(h.inv > 0 && Math.floor(time * 14) % 2 ? 0.45 : 1);
      g.setDepth(h.y + (h.flying ? 60 : 0));
    });

    // Enemies.
    const seen = new Set<number>();
    for (const e of w.enemies) {
      if (!inView(e) && e.kind !== 'boss') continue; // off screen: its picture is dropped below
      seen.add(e.id);
      let g = this.enemyG.get(e.id);
      if (!g) { g = this.add.graphics(); this.enemyG.set(e.id, g); }
      this.drawEnemy(g, e, time);
      g.setPosition(e.x, e.y);
      g.setScale(e.fx, 1);
      g.setDepth(e.y + (w.isAirborne(e) ? 60 : 0));
    }
    for (const [id, g] of this.enemyG) if (!seen.has(id)) { g.destroy(); this.enemyG.delete(id); }

    // Health bars for anything that has been hit.
    const g = this.fx;
    g.clear();
    if (volcano) this.drawHazards(gf, g, tx0, tx1, ty0, ty1);
    for (const e of w.enemies) {
      if (e.hp >= e.maxHp || !inView(e)) continue;
      const wide = e.kind === 'boss' ? 90 : 36;
      const y = e.y - (e.kind === 'boss' ? (w.level.biome === 'snow' ? 136 : w.level.biome === 'volcano' ? 148 : 104) : e.kind === 'cub' ? 62 : e.kind === 'plant' ? 74 : w.isAirborne(e) ? 70 : 48);
      g.fillStyle(0x1b1b2f, 0.7); g.fillRoundedRect(e.x - wide / 2, y, wide, 6, 3);
      g.fillStyle(0xff6b6b, 1); g.fillRoundedRect(e.x - wide / 2 + 1, y + 1, (wide - 2) * (e.hp / e.maxHp), 4, 2);
    }
    for (const r of this.rings) {
      const p = 1 - r.life / r.max;
      g.lineStyle(r.width * (1 - p * 0.6), r.color, 1 - p);
      g.strokeEllipse(r.x, r.y, (r.r0 + (r.r1 - r.r0) * p) * 2, (r.r0 + (r.r1 - r.r0) * p) * 1.5);
    }
    for (const s of this.swooshes) {
      const p = 1 - s.life / s.max;
      if (s.kind === 'chomp') {
        const reach = TUNE.trex.chompReach + 10;
        g.lineStyle(14 * (1 - p), 0xffffff, 0.9 * (1 - p));
        g.beginPath();
        g.arc(s.x, s.y, reach * (0.7 + p * 0.3), s.angle - 1.0, s.angle + 1.0);
        g.strokePath();
      } else {
        const reach = TUNE.unicorn.jabReach;
        g.lineStyle(9 * (1 - p), 0xffe9a8, 0.95 * (1 - p));
        g.lineBetween(s.x + Math.cos(s.angle) * 30, s.y + Math.sin(s.angle) * 30, s.x + Math.cos(s.angle) * reach, s.y + Math.sin(s.angle) * reach);
      }
    }
    for (const p of this.particles) {
      g.fillStyle(p.color, Math.min(1, (p.life / p.max) * 1.5));
      g.fillCircle(p.x, p.y, p.size * (0.4 + (p.life / p.max) * 0.6));
    }
  }

  private drawEnemy(g: G, e: Enemy, time: number) {
    // In the Snow the beetle is a crab, the wasp a bat and the boss the Yeti.
    // In the Volcano the beetle is a rock golem, the wasp a fire wisp and the boss the Lava Serpent.
    const snow = session.world.level.biome === 'snow', volcano = session.world.level.biome === 'volcano';
    if (e.kind === 'slug') drawSlug(g, e, time);
    else if (volcano && e.kind === 'beetle') drawGolem(g, e, time);
    else if (volcano && e.kind === 'wasp') drawWisp(g, e, time);
    else if (volcano && e.kind === 'boss') drawSerpent(g, e, time);
    else if (e.kind === 'beetle') drawBeetle(g, e, time, snow);
    else if (e.kind === 'plant') drawPlant(g, e, time);
    else if (e.kind === 'cub') drawCub(g, e, time);
    else if (e.kind === 'boss') { if (snow) drawYeti(g, e, time); else drawBoss(g, e, time); }
    else drawWasp(g, e, time, snow);
  }
}

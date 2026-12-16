// The game screen: runs the rules every frame and draws the room, the
// creatures and the effects.

import * as Phaser from 'phaser';
import { COLORS, drawBeetle, drawBoulder, drawCrystal, drawPlant, drawTrex, drawUnicorn, drawWasp } from './draw';
import { session } from './session';
import { sfx } from './sfx';
import { botInput } from './sim/bot';
import { COLS, Enemy, GameEvent, ROOM_H, ROOM_W, ROWS, T, TILE, TUNE, noInput } from './sim/world';

type G = Phaser.GameObjects.Graphics;
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number; grav: number }
interface Ring { x: number; y: number; r0: number; r1: number; life: number; max: number; color: number; width: number }
interface Swoosh { x: number; y: number; angle: number; life: number; max: number; kind: 'chomp' | 'jab' }

export class PlayScene extends Phaser.Scene {
  private heroG: G[] = [];
  private enemyG = new Map<number, G>();
  private boulderG = new Map<number, G>();
  private crystalG!: G;
  private waterG!: G;
  private bridgeG!: G;
  private groundFx!: G; // warnings painted on the floor
  private fx!: G; // sparks and swooshes on top
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private swooshes: Swoosh[] = [];
  private clock = 0;
  private hitStop = 0;
  private ended = false;
  private camX = 0;
  private camY = 0;

  constructor() { super('play'); }

  create() {
    this.heroG = []; this.enemyG.clear(); this.boulderG.clear();
    this.particles = []; this.rings = []; this.swooshes = [];
    this.clock = 0; this.hitStop = 0; this.ended = false;

    this.drawRoom();
    this.waterG = this.add.graphics().setDepth(-8);
    this.bridgeG = this.add.graphics().setDepth(-7);
    this.groundFx = this.add.graphics().setDepth(-5);
    this.crystalG = this.add.graphics();
    this.fx = this.add.graphics().setDepth(9000);
    this.heroG = [this.add.graphics(), this.add.graphics()];

    const w = session.world;
    for (const b of w.boulders()) {
      const g = this.add.graphics();
      const x = (b.tx + 0.5) * TILE, y = (b.ty + 0.5) * TILE;
      drawBoulder(g, x, y, b.ty);
      g.setDepth(y + 10);
      this.boulderG.set(b.ty * COLS + b.tx, g);
    }

    const cam = this.cameras.main;
    cam.setBounds(0, 0, ROOM_W, ROOM_H);
    cam.setBackgroundColor(COLORS.wall);
    this.fitCamera();
    this.scale.on('resize', this.fitCamera, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.fitCamera, this));
    const me = w.heroes[session.player];
    this.camX = me.x; this.camY = me.y;
    cam.centerOn(me.x, me.y);
  }

  private fitCamera() {
    const { width, height } = this.scale;
    // Show about 9 squares of height, but never more than the room itself.
    const zoom = Math.max(height / (TILE * 9.2), width / ROOM_W, height / ROOM_H);
    this.cameras.main.setZoom(zoom);
  }

  /** The parts of the room that never change, painted once. */
  private drawRoom() {
    const w = session.world;
    const g = this.add.graphics().setDepth(-10);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) & 0xffff) / 0xffff;
    for (let ty = 0; ty < ROWS; ty++) {
      for (let tx = 0; tx < COLS; tx++) {
        const t = w.tileAt(tx, ty), x = tx * TILE, y = ty * TILE;
        if (t === T.Wall) continue;
        g.fillStyle(t === T.Water || t === T.Bridge ? COLORS.water : (tx + ty) % 2 ? COLORS.grassA : COLORS.grassB, 1);
        g.fillRect(x, y, TILE, TILE);
        if (t === T.Water || t === T.Bridge) {
          g.fillStyle(COLORS.waterDeep, 1);
          g.fillRect(x + (w.tileAt(tx - 1, ty) === T.Water || w.tileAt(tx - 1, ty) === T.Bridge ? 0 : 5), y, TILE, TILE);
          if (w.tileAt(tx - 1, ty) !== T.Water && w.tileAt(tx - 1, ty) !== T.Bridge) { g.fillStyle(COLORS.bank, 1); g.fillRect(x, y, 5, TILE); }
          if (w.tileAt(tx + 1, ty) !== T.Water && w.tileAt(tx + 1, ty) !== T.Bridge) { g.fillStyle(COLORS.bank, 1); g.fillRect(x + TILE - 5, y, 5, TILE); }
        } else {
          // Grass tufts and the odd flower.
          for (let i = 0; i < 2; i++) {
            const px = x + 6 + rnd() * 36, py = y + 8 + rnd() * 34;
            if (rnd() < 0.12) { g.fillStyle(rnd() < 0.5 ? 0xfff07a : 0xffb3d1, 1); g.fillCircle(px, py, 3); g.fillStyle(0xffffff, 1); g.fillCircle(px, py, 1.2); }
            else { g.fillStyle(0x6fb552, 1); g.fillTriangle(px - 3, py, px, py - 7, px + 3, py); }
          }
        }
      }
    }
    // Trees: a dark base, then round leafy tops that overlap the squares around them.
    const top = this.add.graphics().setDepth(-9);
    for (let ty = 0; ty < ROWS; ty++) {
      for (let tx = 0; tx < COLS; tx++) {
        if (w.tileAt(tx, ty) !== T.Wall) continue;
        const cx = (tx + 0.5) * TILE, cy = (ty + 0.5) * TILE;
        top.fillStyle(COLORS.wall, 1); top.fillRect(tx * TILE, ty * TILE, TILE, TILE);
        top.fillStyle(COLORS.canopy, 1); top.fillCircle(cx + (rnd() - 0.5) * 8, cy + (rnd() - 0.5) * 8, 30);
        top.fillStyle(COLORS.canopyLight, 1); top.fillCircle(cx - 7 + rnd() * 4, cy - 8 + rnd() * 4, 14);
      }
    }
  }

  update(_t: number, deltaMs: number) {
    const w = session.world;
    // On a slow phone a frame can take a while. Run the rules in small equal
    // steps so the game keeps its real speed instead of going into slow motion.
    let frame = Math.min(deltaMs / 1000, 0.1);
    this.clock += frame;

    // A few frozen frames when a big hit lands makes it feel heavier.
    if (this.hitStop > 0) { this.hitStop -= frame; frame = 0; }

    while (frame > 0.0001 && w.status === 'play') {
      const dt = Math.min(frame, 1 / 60);
      frame -= dt;
      const inputs = [noInput(), noInput()];
      inputs[session.player] = session.input;
      inputs[1 - session.player] = botInput(w, 1 - session.player);
      w.step(dt, inputs);
    }
    for (const ev of w.events) this.onEvent(ev);
    w.events.length = 0;

    this.updateFx(Math.min(deltaMs / 1000, 0.1));
    this.drawWorld();
    this.followCamera();

    if (w.status !== 'play' && !this.ended) {
      this.ended = true;
      this.time.delayedCall(900, () => session.onEnd(w.status === 'won'));
    }
  }

  private followCamera() {
    const w = session.world, cam = this.cameras.main;
    const me = w.heroes[session.player], mate = w.heroes[1 - session.player];
    const focus = me.state === 'alive' ? me : mate;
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
        this.ring(ev.x, ev.y, 20, TUNE.trex.stompRadius, 0.35, 0xffffff, 8);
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
        this.burst(ev.x, ev.y - 16, 18, ev.kind === 'wasp' ? 0xffd23f : ev.kind === 'plant' ? 0xd62839 : 0x8a63c2, 240, 6);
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
        this.boulderG.get(Math.floor(ev.y / TILE) * COLS + Math.floor(ev.x / TILE))?.destroy();
        this.burst(ev.x, ev.y, 16, 0x8d99ae, 260, 8, 500);
        break;
      case 'bridge':
        this.say(ev.x, ev.y - 50, 'The bridge is down!', '#fff07a');
        this.ring(ev.x, ev.y - 10, 10, 90, 0.5, 0xfff07a, 6);
        this.drawBridge();
        cam.shake(160, 0.006);
        break;
      case 'splash':
        this.burst(ev.x, ev.y, 18, 0xbfe6ff, 220, 5);
        this.ring(ev.x, ev.y, 6, 40, 0.4, 0xffffff, 3);
        break;
      case 'heroHurt':
        this.burst(ev.x, ev.y - 24, 8, 0xff6b6b, 180, 4);
        if (ev.hero === session.player) { cam.shake(140, 0.008); cam.flash(120, 255, 80, 80); }
        break;
      case 'heroDown': this.burst(ev.x, ev.y - 20, 22, 0xffffff, 220, 6, 0); break;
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

  private drawBridge() {
    const g = this.bridgeG, w = session.world;
    g.clear();
    for (let ty = 0; ty < ROWS; ty++) {
      for (let tx = 0; tx < COLS; tx++) {
        if (w.tileAt(tx, ty) !== T.Bridge) continue;
        const x = tx * TILE, y = ty * TILE;
        for (let i = 0; i < 4; i++) {
          g.fillStyle(i % 2 ? COLORS.log : COLORS.logDark, 1);
          g.fillRoundedRect(x + i * 12, y - 3, 12, TILE + 6, 4);
        }
      }
    }
  }

  // ---------- Drawing every frame ----------

  private drawWorld() {
    const w = session.world, time = this.clock;

    // Ripples on the river.
    const wg = this.waterG;
    wg.clear();
    wg.lineStyle(2, 0xffffff, 0.35);
    for (let ty = 1; ty < ROWS - 1; ty++) {
      for (let tx = 0; tx < COLS; tx++) {
        const t = w.tileAt(tx, ty);
        if (t !== T.Water && !(t === T.Bridge && !w.bridgeDown)) continue;
        const ox = ((time * 14 + ty * 17 + tx * 31) % TILE);
        wg.lineBetween(tx * TILE + 8, ty * TILE + ox, tx * TILE + 20, ty * TILE + ox);
        wg.lineBetween(tx * TILE + 26, ty * TILE + ((ox + 24) % TILE), tx * TILE + 40, ty * TILE + ((ox + 24) % TILE));
      }
    }

    // Warnings on the floor, so attacks can be dodged.
    const gf = this.groundFx;
    gf.clear();
    for (const e of w.enemies) {
      if (e.state !== 'windup') continue;
      const k = e.kind === 'plant' ? TUNE.plant.windup : e.kind === 'beetle' ? TUNE.beetle.windup : TUNE.wasp.windup;
      const p = 1 - e.t / k;
      if (e.kind === 'plant' || e.kind === 'beetle') {
        const r = e.kind === 'plant' ? TUNE.plant.biteRadius : TUNE.beetle.reach + 10;
        gf.fillStyle(0xff3b30, 0.12 + p * 0.2); gf.fillCircle(e.x, e.y, r);
        gf.lineStyle(3, 0xff3b30, 0.7); gf.strokeCircle(e.x, e.y, r * p);
      } else {
        const len = TUNE.wasp.dashSpeed * TUNE.wasp.dashTime;
        gf.lineStyle(10, 0xff3b30, 0.15 + p * 0.3);
        gf.lineBetween(e.x, e.y, e.x + e.dx * len, e.y + e.dy * len);
      }
    }
    // A ring under the animal you control, and the stomp reach while winding up.
    const me = w.heroes[session.player];
    if (me.state === 'alive') { gf.lineStyle(3, 0xfff07a, 0.9); gf.strokeEllipse(me.x, me.y + 4, me.r * 2.6, me.r * 1.1); }
    const rex = w.heroes[0];
    if (rex.spPending >= 0) { gf.fillStyle(0xffffff, 0.15); gf.fillCircle(rex.x, rex.y, TUNE.trex.stompRadius); }

    // Heroes.
    w.heroes.forEach((h, i) => {
      const g = this.heroG[i];
      g.setVisible(h.state === 'alive');
      if (h.state !== 'alive') return;
      if (h.kind === 'trex') drawTrex(g, h, time); else drawUnicorn(g, h, time);
      g.setPosition(h.x, h.y);
      if (Math.abs(h.fx) > 0.2) g.setScale(h.fx < 0 ? -1 : 1, 1);
      g.setAlpha(h.inv > 0 && Math.floor(time * 14) % 2 ? 0.45 : 1);
      g.setDepth(h.y + (h.flying ? 60 : 0));
    });

    // Enemies.
    const seen = new Set<number>();
    for (const e of w.enemies) {
      seen.add(e.id);
      let g = this.enemyG.get(e.id);
      if (!g) { g = this.add.graphics(); this.enemyG.set(e.id, g); }
      this.drawEnemy(g, e, time);
      g.setPosition(e.x, e.y);
      g.setScale(e.fx, 1);
      g.setDepth(e.y + (w.isAirborne(e) ? 60 : 0));
    }
    for (const [id, g] of this.enemyG) if (!seen.has(id)) { g.destroy(); this.enemyG.delete(id); }

    // Crystal.
    this.crystalG.clear();
    drawCrystal(this.crystalG, w.crystal.x, w.crystal.y, w.crystal.active, time);
    this.crystalG.setDepth(w.crystal.y + 12);

    // Health bars for anything that has been hit.
    const g = this.fx;
    g.clear();
    for (const e of w.enemies) {
      if (e.hp >= e.maxHp) continue;
      const y = e.y - (e.kind === 'plant' ? 74 : w.isAirborne(e) ? 70 : 48);
      g.fillStyle(0x1b1b2f, 0.7); g.fillRoundedRect(e.x - 18, y, 36, 6, 3);
      g.fillStyle(0xff6b6b, 1); g.fillRoundedRect(e.x - 17, y + 1, 34 * (e.hp / e.maxHp), 4, 2);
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
    if (e.kind === 'beetle') drawBeetle(g, e, time);
    else if (e.kind === 'plant') drawPlant(g, e, time);
    else drawWasp(g, e, time);
  }
}

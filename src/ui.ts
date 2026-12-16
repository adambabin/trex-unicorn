// The layer on top of the game: hearts, hints, the thumb stick and buttons.
// It also reads the keyboard, so the same code feeds the game on any device.

import * as Phaser from 'phaser';
import { session } from './session';
import { Hero, TUNE } from './sim/world';

/** Space to keep clear of the phone's notch and rounded corners, in game pixels. */
function safeArea(scale: number) {
  let probe = document.getElementById('safe-probe');
  if (!probe) {
    probe = document.createElement('div');
    probe.id = 'safe-probe';
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(probe);
  }
  const c = getComputedStyle(probe);
  const px = (v: string) => (parseFloat(v) || 0) * scale;
  return { top: px(c.paddingTop), right: px(c.paddingRight), bottom: px(c.paddingBottom), left: px(c.paddingLeft) };
}

interface Btn { x: number; y: number; r: number; label: string; held: boolean; pointer: number }

export class UIScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private hint!: Phaser.GameObjects.Text;
  private labels: Phaser.GameObjects.Text[] = [];
  private names: Phaser.GameObjects.Text[] = [];
  private back: Phaser.GameObjects.Text[] = [];
  private attack: Btn = { x: 0, y: 0, r: 0, label: '', held: false, pointer: -1 };
  private special: Btn = { x: 0, y: 0, r: 0, label: '', held: false, pointer: -1 };
  private ping: Btn = { x: 0, y: 0, r: 0, label: 'COME', held: false, pointer: -1 };
  private stick = { pointer: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private safe = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor() { super({ key: 'ui', active: true }); }

  create() {
    this.g = this.add.graphics();
    const style = { fontFamily: 'system-ui, sans-serif', fontStyle: 'bold', color: '#ffffff', stroke: '#1b1b2f', strokeThickness: 4 };
    this.hint = this.add.text(0, 0, '', { ...style, fontSize: '18px', align: 'center' }).setOrigin(0.5, 0);
    this.labels = [0, 1, 2].map(() => this.add.text(0, 0, '', { ...style, fontSize: '16px' }).setOrigin(0.5));
    this.names = [0, 1].map(() => this.add.text(0, 0, '', { ...style, fontSize: '15px' }));
    this.back = [0, 1].map(() => this.add.text(0, 0, '', { ...style, fontSize: '15px', color: '#ffe066' }));
    this.attack.held = this.special.held = this.ping.held = false;
    this.attack.pointer = this.special.pointer = this.ping.pointer = this.stick.pointer = -1;

    const isRex = session.player === 0;
    this.attack.label = isRex ? 'CHOMP' : 'JAB';
    this.special.label = isRex ? 'STOMP' : 'FLY';

    this.input.addPointer(3);
    this.input.on('pointerdown', this.down, this);
    this.input.on('pointermove', this.moved, this);
    this.input.on('pointerup', this.up, this);
    this.input.on('pointerupoutside', this.up, this);
    this.keys = this.input.keyboard!.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,J,K,L,E,SPACE,SHIFT') as Record<string, Phaser.Input.Keyboard.Key>;

    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.layout, this);
      this.input.off('pointerdown', this.down, this);
      this.input.off('pointermove', this.moved, this);
      this.input.off('pointerup', this.up, this);
      this.input.off('pointerupoutside', this.up, this);
    });
  }

  private layout() {
    const { width: w, height: h } = this.scale;
    const u = Math.min(h, w * 0.6); // size everything from the short side
    this.safe = safeArea(1 / this.scale.zoom);
    const edge = Math.max(18, w * 0.035); // keep clear of rounded corners and notches
    const right = w - Math.max(edge, this.safe.right + edge * 0.4), bottom = h - this.safe.bottom;
    this.attack.r = u * 0.125; this.attack.x = right - this.attack.r; this.attack.y = bottom - u * 0.2;
    this.special.r = u * 0.1; this.special.x = this.attack.x - u * 0.27; this.special.y = bottom - u * 0.13;
    this.ping.r = u * 0.07; this.ping.x = right - this.ping.r; this.ping.y = this.attack.y - u * 0.25;
    this.hint.setPosition(w / 2, u * 0.025 + this.safe.top).setWordWrapWidth(w * 0.44);
    this.hint.setFontSize(Math.round(Math.max(13, u * 0.038)));
    this.labels.forEach((l) => l.setFontSize(Math.round(Math.max(11, u * 0.034))));
  }

  private hit(b: Btn, x: number, y: number) { return Math.hypot(x - b.x, y - b.y) < b.r * 1.25; }

  private down(p: Phaser.Input.Pointer) {
    if (p.wasTouch) session.touch = true;
    for (const b of [this.attack, this.special, this.ping]) {
      if (this.hit(b, p.x, p.y)) { b.held = true; b.pointer = p.id; return; }
    }
    if (p.wasTouch && p.x < this.scale.width * 0.5 && this.stick.pointer < 0) {
      this.stick = { pointer: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y };
    }
  }

  private moved(p: Phaser.Input.Pointer) {
    if (p.id !== this.stick.pointer) return;
    this.stick.x = p.x; this.stick.y = p.y;
    // If the thumb drags far, the stick's centre follows so it never gets stuck at the edge.
    const max = this.stickRadius() * 1.4;
    const dx = p.x - this.stick.ox, dy = p.y - this.stick.oy, d = Math.hypot(dx, dy);
    if (d > max) { this.stick.ox += (dx / d) * (d - max); this.stick.oy += (dy / d) * (d - max); }
  }

  private up(p: Phaser.Input.Pointer) {
    for (const b of [this.attack, this.special, this.ping]) if (b.pointer === p.id) { b.held = false; b.pointer = -1; }
    if (p.id === this.stick.pointer) this.stick.pointer = -1;
  }

  private stickRadius() { return Math.min(this.scale.height, this.scale.width * 0.6) * 0.13; }

  update() {
    const k = this.keys, inp = session.input;
    let mx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    let my = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    if (this.stick.pointer >= 0) {
      const r = this.stickRadius();
      mx = (this.stick.x - this.stick.ox) / r; my = (this.stick.y - this.stick.oy) / r;
    }
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    inp.mx = mx; inp.my = my;
    inp.attack = this.attack.held || k.J.isDown || k.SPACE.isDown;
    inp.special = this.special.held || k.K.isDown || k.SHIFT.isDown;
    inp.ping = this.ping.held || k.L.isDown || k.E.isDown;
    this.draw();
  }

  private draw() {
    const g = this.g, w = session.world, { width: W, height: H } = this.scale;
    const me = w.heroes[session.player], mate = w.heroes[1 - session.player];
    const u = Math.min(H, W * 0.6);
    const edge = Math.max(18, W * 0.035);
    const left = Math.max(edge, this.safe.left + edge * 0.4), right = W - Math.max(edge, this.safe.right + edge * 0.4);
    const top = u * 0.03 + this.safe.top;
    g.clear();

    // Hearts: yours top-left, your partner's top-right.
    this.drawStatus(me, left, top, u, false, 0, 'YOU');
    this.drawStatus(mate, right, top, u, true, 1, 'PARTNER');

    // Buttons.
    const isRex = session.player === 0;
    const alive = me.state === 'alive';
    this.button(this.attack, isRex ? 0xe76f51 : 0xffc93c, alive ? 1 : 0.3, me.atkCd > 0.12 ? 0.5 : 0);
    const spReady = isRex ? 1 - me.spCd / TUNE.trex.stompCooldown : me.stamina;
    this.button(this.special, isRex ? 0x8d99ae : 0x7ad3ff, alive ? 1 : 0.3, 0, spReady);
    this.button(this.ping, 0xffffff, 0.8, w.pingT > 0 ? 0.6 : 0);
    [this.attack, this.special, this.ping].forEach((b, i) => this.labels[i].setPosition(b.x, b.y).setText(b.label));

    // Thumb stick, only once a finger has been used.
    if (session.touch) {
      const r = this.stickRadius();
      const on = this.stick.pointer >= 0;
      const ox = on ? this.stick.ox : left + r * 1.5, oy = on ? this.stick.oy : H - this.safe.bottom - r * 1.7;
      g.fillStyle(0xffffff, on ? 0.16 : 0.08); g.fillCircle(ox, oy, r * 1.25);
      g.lineStyle(3, 0xffffff, on ? 0.5 : 0.25); g.strokeCircle(ox, oy, r * 1.25);
      let kx = ox, ky = oy;
      if (on) {
        const dx = this.stick.x - ox, dy = this.stick.y - oy, d = Math.hypot(dx, dy), c = Math.min(d, r);
        if (d > 0) { kx = ox + (dx / d) * c; ky = oy + (dy / d) * c; }
      }
      g.fillStyle(0xffffff, on ? 0.75 : 0.3); g.fillCircle(kx, ky, r * 0.55);
    }

    // An arrow at the edge of the screen pointing to a partner who is out of view.
    const cam = this.scene.get('play').cameras.main;
    if (mate.state === 'alive') {
      const sx = (mate.x - cam.worldView.x) * cam.zoom, sy = (mate.y - cam.worldView.y) * cam.zoom;
      if (sx < 0 || sx > W || sy < 0 || sy > H) {
        const cx = W / 2, cy = H / 2, a = Math.atan2(sy - cy, sx - cx);
        const px = Phaser.Math.Clamp(sx, 44, W - 44), py = Phaser.Math.Clamp(sy, 70, H - 44);
        g.fillStyle(session.player === 0 ? 0xffb3d1 : 0x56b860, 1);
        g.fillTriangle(px + Math.cos(a) * 20, py + Math.sin(a) * 20, px + Math.cos(a + 2.4) * 16, py + Math.sin(a + 2.4) * 16, px + Math.cos(a - 2.4) * 16, py + Math.sin(a - 2.4) * 16);
        g.lineStyle(3, 0x1b1b2f, 1);
        g.strokeTriangle(px + Math.cos(a) * 20, py + Math.sin(a) * 20, px + Math.cos(a + 2.4) * 16, py + Math.sin(a + 2.4) * 16, px + Math.cos(a - 2.4) * 16, py + Math.sin(a - 2.4) * 16);
      }
    }

    this.hint.setText(this.hintText());
  }

  private hintText(): string {
    const w = session.world, isRex = session.player === 0;
    const me = w.heroes[session.player];
    if (me.state === 'out') return 'You are out of lives. Your partner fights on!';
    const left = w.enemies.length;
    const blocked = (kind: string) => w.enemies.some((e) => e.kind === kind);
    if (!w.crystal.active) return isRex ? 'The river is too wide for you. Your partner can fly across and jab the crystal.' : 'Hold FLY to cross the river, then JAB the crystal to lower the bridge.';
    if (w.boulders().length) return isRex ? 'STOMP next to the boulders to smash them.' : 'Only the T-Rex can smash those boulders.';
    if (isRex && blocked('wasp') && !blocked('beetle') && !blocked('plant')) return `Wasps fly too high to bite. Your partner must knock them down. ${left} left`;
    if (!isRex && w.enemies.every((e) => e.armoured && !e.cracked)) return `Your horn bounces off beetle shells until the T-Rex stomps them. ${left} left`;
    return `Defeat every enemy: ${left} left`;
  }

  private drawStatus(h: Hero, x: number, y: number, u: number, right: boolean, slot: number, who: string) {
    const g = this.g, s = Math.max(16, u * 0.05), gap = s * 1.15;
    const dir = right ? -1 : 1;
    const name = this.names[slot], back = this.back[slot];
    name.setFontSize(Math.round(Math.max(11, u * 0.032)));
    name.setText(`${who} · ${h.kind === 'trex' ? 'T-Rex' : 'Unicorn'}`).setOrigin(right ? 1 : 0, 0).setPosition(x, y);
    const hy = y + name.height + s * 0.55;
    for (let i = 0; i < h.maxHp; i++) {
      const hx = x + dir * (s * 0.5 + i * gap);
      this.heart(hx, hy, s * 0.5, h.state === 'alive' && i < h.hp ? 0xff4d6d : 0x1b1b2f, h.state === 'alive' && i < h.hp ? 1 : 0.45);
    }
    // Spare lives as small dots.
    const ly = hy + s * 0.95;
    for (let i = 0; i < TUNE.lives; i++) {
      g.fillStyle(i < h.lives ? 0xfff07a : 0x1b1b2f, i < h.lives ? 1 : 0.45);
      g.fillCircle(x + dir * (s * 0.3 + i * s * 0.65), ly, s * 0.2);
    }
    back.setFontSize(Math.round(Math.max(11, u * 0.032))).setOrigin(right ? 1 : 0, 0).setPosition(x + dir * (TUNE.lives * s * 0.65 + s * 0.3), ly - s * 0.35);
    back.setText(h.state === 'dead' ? `back in ${Math.ceil(h.respawn)}` : h.state === 'out' ? 'out of lives' : '');
  }

  private heart(x: number, y: number, r: number, color: number, alpha: number) {
    const g = this.g;
    g.fillStyle(0x1b1b2f, alpha); // outline
    g.fillCircle(x - r * 0.5, y - r * 0.25, r * 0.72); g.fillCircle(x + r * 0.5, y - r * 0.25, r * 0.72);
    g.fillTriangle(x - r * 1.15, y + r * 0.1, x + r * 1.15, y + r * 0.1, x, y + r * 1.25);
    g.fillStyle(color, alpha);
    g.fillCircle(x - r * 0.5, y - r * 0.25, r * 0.55); g.fillCircle(x + r * 0.5, y - r * 0.25, r * 0.55);
    g.fillTriangle(x - r * 0.95, y + r * 0.05, x + r * 0.95, y + r * 0.05, x, y + r);
  }

  /** A round button. `ready` (0..1) draws a rim that fills as the move recharges. */
  private button(b: Btn, color: number, alpha: number, dim: number, ready = 1) {
    const g = this.g;
    g.fillStyle(0x1b1b2f, 0.35 * alpha); g.fillCircle(b.x, b.y + 3, b.r);
    g.fillStyle(color, (b.held ? 0.95 : 0.6) * alpha * (ready < 1 ? 0.55 : 1)); g.fillCircle(b.x, b.y, b.r * (b.held ? 0.94 : 1));
    if (dim > 0) { g.fillStyle(0x1b1b2f, dim * 0.4); g.fillCircle(b.x, b.y, b.r); }
    g.lineStyle(4, 0x1b1b2f, 0.5 * alpha); g.strokeCircle(b.x, b.y, b.r);
    if (ready < 1) {
      g.lineStyle(6, 0xffffff, 0.95);
      g.beginPath();
      g.arc(b.x, b.y, b.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, ready));
      g.strokePath();
    } else {
      g.lineStyle(3, 0xffffff, 0.8 * alpha); g.strokeCircle(b.x, b.y, b.r - 3);
    }
  }
}

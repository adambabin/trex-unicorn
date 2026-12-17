// The layer on top of the game: hearts, hints, the thumb stick and buttons.
// It also reads the keyboard, so the same code feeds the game on any device.

import * as Phaser from 'phaser';
import { EMOTES } from './play';
import { tierInfo } from './sim/tiers';
import { LEVELS_PER_MISSION, objectiveText, session } from './session';
import { G, GRID_H, GRID_W } from './sim/level';
import { Hero, T, TILE, TUNE } from './sim/world';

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
  private banner!: Phaser.GameObjects.Text;
  private level!: Phaser.GameObjects.Text;
  private hintCache = '';
  private frame = 0;
  private labels: Phaser.GameObjects.Text[] = [];
  private names: Phaser.GameObjects.Text[] = [];
  private back: Phaser.GameObjects.Text[] = [];
  private attack: Btn = { x: 0, y: 0, r: 0, label: '', held: false, pointer: -1 };
  private special: Btn = { x: 0, y: 0, r: 0, label: '', held: false, pointer: -1 };
  private ping: Btn = { x: 0, y: 0, r: 0, label: 'COME', held: false, pointer: -1 };
  /** The together-only move. It only lights up while the two animals are close. */
  private team: Btn = { x: 0, y: 0, r: 0, label: '', held: false, pointer: -1 };
  private emote: Btn = { x: 0, y: 0, r: 0, label: '', held: false, pointer: -1 };
  private teamTap = 0;
  private emoteOpen = false;
  private emotePick = 0;
  private emoteHold = 0; // frames left to keep sending the chosen face
  private emoteLabels: Phaser.GameObjects.Text[] = [];
  private stick = { pointer: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private safe = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor() { super({ key: 'ui', active: true }); }

  create() {
    this.g = this.add.graphics();
    const style = { fontFamily: 'system-ui, sans-serif', fontStyle: 'bold', color: '#ffffff', stroke: '#1b1b2f', strokeThickness: 4 };
    this.hint = this.add.text(0, 0, '', { ...style, fontSize: '18px', align: 'center' }).setOrigin(0.5, 0);
    this.banner = this.add.text(0, 0, '', { ...style, fontSize: '30px', align: 'center', strokeThickness: 6, color: '#fff07a' }).setOrigin(0.5);
    this.level = this.add.text(0, 0, '', { ...style, fontSize: '13px' }).setOrigin(0, 0);
    this.frame = 0;
    this.emoteOpen = false; this.emoteHold = 0;
    // Slot 0 is the button itself, slots 1 to 4 are the faces that pop up above it.
    this.emoteLabels = ['🙂', ...EMOTES].map((e) => this.add.text(0, 0, e, { fontSize: '24px', padding: { top: 4, bottom: 4 } }).setOrigin(0.5));
    this.labels = [0, 1, 2, 3].map(() => this.add.text(0, 0, '', { ...style, fontSize: '16px' }).setOrigin(0.5));
    this.names = [0, 1].map(() => this.add.text(0, 0, '', { ...style, fontSize: '15px' }));
    this.back = [0, 1].map(() => this.add.text(0, 0, '', { ...style, fontSize: '15px', color: '#ffe066' }));
    this.attack.held = this.special.held = this.ping.held = this.team.held = false;
    this.attack.pointer = this.special.pointer = this.ping.pointer = this.team.pointer = this.stick.pointer = -1;
    this.team.label = session.player === 0 ? 'RAM' : 'SHIELD';

    const isRex = session.player === 0;
    this.attack.label = isRex ? 'CHOMP' : 'JAB';
    this.special.label = isRex ? 'STOMP' : 'FLY';

    this.input.addPointer(3);
    this.input.on('pointerdown', this.down, this);
    this.input.on('pointermove', this.moved, this);
    this.input.on('pointerup', this.up, this);
    this.input.on('pointerupoutside', this.up, this);
    this.keys = this.input.keyboard!.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,J,K,L,E,I,Q,SPACE,SHIFT,ONE,TWO,THREE,FOUR') as Record<string, Phaser.Input.Keyboard.Key>;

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
    this.team.r = u * 0.08; this.team.x = this.special.x - u * 0.05; this.team.y = this.special.y - u * 0.24;
    this.emote.r = u * 0.06; this.emote.x = this.ping.x - u * 0.17; this.emote.y = this.ping.y - u * 0.03;
    this.emoteLabels.forEach((l) => l.setFontSize(Math.round(Math.max(16, u * 0.065))));
    // (below the Pause button, which sits top middle)
    this.hint.setPosition(w / 2, u * 0.11 + this.safe.top).setWordWrapWidth(w * 0.44);
    this.hint.setFontSize(Math.round(Math.max(13, u * 0.038)));
    this.labels.forEach((l) => l.setFontSize(Math.round(Math.max(11, u * 0.034))));
    this.banner.setPosition(w / 2, h * 0.3).setFontSize(Math.round(Math.max(18, u * 0.075))).setWordWrapWidth(w * 0.7);
    this.level.setFontSize(Math.round(Math.max(10, u * 0.03)));
  }

  private hit(b: Btn, x: number, y: number) { return Math.hypot(x - b.x, y - b.y) < b.r * 1.25; }

  private down(p: Phaser.Input.Pointer) {
    if (p.wasTouch) session.touch = true;
    // Phaser also hears touches on the menus and buttons drawn on top of the game (the
    // Pause button, the pause card). Those are not the stick or a game button.
    const target = (p.event as Event | undefined)?.target;
    if (target && target !== this.game.canvas) return;
    // The faces: tap the smiley to open the row, then tap one.
    if (this.emoteOpen) {
      this.emoteOpen = false;
      for (let i = 0; i < EMOTES.length; i++) {
        const o = this.emoteSpot(i);
        if (Math.hypot(p.x - o.x, p.y - o.y) < this.emote.r * 1.25) { this.emotePick = i + 1; this.emoteHold = 12; return; }
      }
    }
    if (this.hit(this.emote, p.x, p.y)) { this.emoteOpen = true; return; }
    // Even the quickest tap on the together button counts for a few frames, so it is never missed.
    if (this.hit(this.team, p.x, p.y)) this.teamTap = 4;
    for (const b of [this.attack, this.special, this.ping, this.team]) {
      if (this.hit(b, p.x, p.y)) { b.held = true; b.pointer = p.id; return; }
    }
    if (p.wasTouch && p.x < this.scale.width * 0.5 && this.stick.pointer < 0) {
      this.stick = { pointer: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y };
    }
  }

  private moved(p: Phaser.Input.Pointer) {
    if (p.id !== this.stick.pointer) return;
    // The stick's centre stays where the thumb first landed until the thumb lifts.
    // Dragging past the ring just means "full speed that way"; the knob stops at the ring's edge.
    this.stick.x = p.x; this.stick.y = p.y;
  }

  private up(p: Phaser.Input.Pointer) {
    for (const b of [this.attack, this.special, this.ping, this.team]) if (b.pointer === p.id) { b.held = false; b.pointer = -1; }
    if (p.id === this.stick.pointer) this.stick.pointer = -1;
  }

  /** Where face number i sits when the row is open: in a line to the left of the smiley button. */
  private emoteSpot(i: number) { return { x: this.emote.x - (i + 1) * this.emote.r * 2.5, y: this.emote.y }; }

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
    inp.team = this.team.held || this.teamTap-- > 0 || k.I.isDown || k.Q.isDown;
    const keyFace = k.ONE.isDown ? 1 : k.TWO.isDown ? 2 : k.THREE.isDown ? 3 : k.FOUR.isDown ? 4 : 0;
    inp.emote = keyFace || (this.emoteHold-- > 0 ? this.emotePick : 0);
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
    const ghost = me.state === 'ghost';
    // A ghost's two buttons do different things, so they are renamed and turn pale.
    this.attack.label = ghost ? 'SPOOK' : isRex ? 'CHOMP' : 'JAB';
    this.special.label = ghost ? 'HAUNT' : isRex ? 'STOMP' : 'FLY';
    this.button(this.attack, ghost ? 0xcfe8ff : isRex ? 0xe76f51 : 0xffc93c, 1, me.atkCd > 0.12 ? 0.5 : 0);
    const canHaunt = ghost && w.hauntTargets(me).length > 0;
    const spReady = ghost ? (me.haunt > 0 ? me.haunt / TUNE.ghost.hauntTime : 1) : isRex ? 1 - me.spCd / w.stompCooldown(me) : me.stamina;
    this.button(this.special, ghost ? 0xcfe8ff : isRex ? 0x8d99ae : 0x7ad3ff, ghost && !canHaunt ? 0.3 : 1, 0, spReady);
    this.button(this.ping, 0xffffff, 0.8, w.pingT > 0 ? 0.6 : 0);
    // The together-only move: bright while your partner is close, with a rim that refills as it recharges.
    const canTeam = w.together();
    this.button(this.team, isRex ? 0xff9f1c : 0x9be7ff, canTeam ? 1 : 0.3, 0, 1 - me.teamCd / TUNE.team.cooldown);
    [this.attack, this.special, this.ping, this.team].forEach((b, i) => this.labels[i].setPosition(b.x, b.y).setText(b.label).setAlpha(i === 3 && !canTeam ? 0.45 : 1));
    this.button(this.emote, 0xffffff, 0.8, 0);
    this.emoteLabels[0].setPosition(this.emote.x, this.emote.y);
    for (let i = 0; i < EMOTES.length; i++) {
      const o = this.emoteSpot(i), l = this.emoteLabels[i + 1];
      l.setVisible(this.emoteOpen).setPosition(o.x, o.y);
      if (this.emoteOpen) { g.fillStyle(0x1b1b2f, 0.55); g.fillCircle(o.x, o.y, this.emote.r * 1.1); g.lineStyle(3, 0xffffff, 0.8); g.strokeCircle(o.x, o.y, this.emote.r * 1.1); }
    }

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

    // Arrows at the edge of the screen: to a partner who is out of view, and to the way out once it opens.
    this.arrow(mate.x, mate.y, session.player === 0 ? 0xffb3d1 : 0x56b860);
    // While one of you is a ghost, a pale arrow points to the shrine.
    if (w.heroes.some((h) => h.state === 'ghost')) this.arrow(w.level.shrine.x, w.level.shrine.y, 0xcfe8ff);
    if (w.exitOpen) this.arrow(w.level.exit.x, w.level.exit.y, 0xffd23f);

    this.drawMap(left, top + u * 0.2, u);

    // The hint is worked out a few times a second, not every frame.
    if (this.frame++ % 12 === 0) this.hintCache = this.hintText();
    this.hint.setText(this.hintCache);

    // Big message in the middle that fades away.
    const b = session.banner;
    if (b.t > 0) { b.t -= this.game.loop.delta / 1000; this.banner.setText(b.text).setAlpha(Math.min(1, b.t * 2)); }
    else this.banner.setAlpha(0);
  }

  /** A pointer at the screen edge toward something in the level that is out of view. */
  private arrow(wx: number, wy: number, color: number) {
    const g = this.g, { width: W, height: H } = this.scale;
    const cam = this.scene.get('play')?.cameras?.main;
    if (!cam) return;
    const sx = (wx - cam.worldView.x) * cam.zoom, sy = (wy - cam.worldView.y) * cam.zoom;
    if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) return;
    const a = Math.atan2(sy - H / 2, sx - W / 2);
    const px = Phaser.Math.Clamp(sx, 44, W - 44), py = Phaser.Math.Clamp(sy, 70, H - 44);
    const pts = [px + Math.cos(a) * 20, py + Math.sin(a) * 20, px + Math.cos(a + 2.4) * 16, py + Math.sin(a + 2.4) * 16, px + Math.cos(a - 2.4) * 16, py + Math.sin(a - 2.4) * 16] as const;
    g.fillStyle(color, 1); g.fillTriangle(...pts);
    g.lineStyle(3, 0x1b1b2f, 1); g.strokeTriangle(...pts);
  }

  /** A small map of the rooms visited so far. */
  private drawMap(x: number, y: number, u: number) {
    const g = this.g, w = session.world, l = w.level;
    const cw = Math.max(13, u * 0.042), ch = cw * 0.75, gap = 2;
    this.level.setPosition(x, y).setText(`${l.tier > 1 ? tierInfo(l.tier).name + ' · ' : ''}Level ${l.index}/${LEVELS_PER_MISSION} · 💎 ${w.gems}`);
    const y0 = y + this.level.height + 3;
    g.fillStyle(0x1b1b2f, 0.35); g.fillRoundedRect(x - 3, y0 - 3, GRID_W * (cw + gap) + 4, GRID_H * (ch + gap) + 4, 4);
    const cell = (r: { cx: number; cy: number }) => ({ x: x + r.cx * (cw + gap), y: y0 + r.cy * (ch + gap) });
    for (const r of l.rooms) {
      // Rooms next to one already visited show faintly, so there is always somewhere to head for.
      const known = w.seen[r.id];
      const hinted = !known && l.locks.some((k) => (k.a === r.id && w.seen[k.b]) || (k.b === r.id && w.seen[k.a]));
      const isExit = r.role === 'finale' && (known || w.exitOpen);
      if (!known && !hinted && !isExit) continue;
      const c = cell(r);
      g.fillStyle(isExit ? 0xffd23f : 0xffffff, known ? (w.arenas[r.id] === 'locked' ? 1 : 0.8) : 0.3);
      if (w.arenas[r.id] === 'locked') g.fillStyle(0xff6b6b, 1);
      g.fillRoundedRect(c.x, c.y, cw, ch, 2);
    }
    // The rescue shrine, once its room has been seen: a small pale cross.
    const sr = w.roomOf(l.shrine);
    if (sr >= 0 && w.seen[sr]) {
      const sx = x + (l.shrine.x / (w.cols * TILE)) * GRID_W * (cw + gap), sy = y0 + (l.shrine.y / (w.rows * TILE)) * GRID_H * (ch + gap);
      g.fillStyle(0x1b1b2f, 1); g.fillRect(sx - 2.5, sy - 5, 5, 10); g.fillRect(sx - 5, sy - 2.5, 10, 5);
      g.fillStyle(0xcfe8ff, 1); g.fillRect(sx - 1.2, sy - 4, 2.4, 8); g.fillRect(sx - 4, sy - 1.2, 8, 2.4);
    }
    // Relics not yet picked up, once their room has been seen: a dot in the relic's colour.
    for (const r of w.relics) {
      const rr = w.roomOf(r);
      if (r.taken || rr < 0 || !w.seen[rr]) continue;
      const rx = x + (r.x / (w.cols * TILE)) * GRID_W * (cw + gap), ry = y0 + (r.y / (w.rows * TILE)) * GRID_H * (ch + gap);
      g.fillStyle(0x1b1b2f, 1); g.fillCircle(rx, ry, 4);
      g.fillStyle(r.kind === 'trex' ? 0xffb347 : 0xff8fd8, 1); g.fillCircle(rx, ry, 2.6);
    }
    w.heroes.forEach((h, i) => {
      const px = x + (h.x / (w.cols * TILE)) * GRID_W * (cw + gap), py = y0 + (h.y / (w.rows * TILE)) * GRID_H * (ch + gap);
      g.fillStyle(0x1b1b2f, 1); g.fillCircle(px, py, i === session.player ? 4.5 : 3.5);
      g.fillStyle(i === 0 ? 0x56b860 : 0xff8fc8, 1); g.fillCircle(px, py, i === session.player ? 3 : 2.2);
    });
  }

  private hintText(): string {
    const w = session.world, isRex = session.player === 0;
    const me = w.heroes[session.player];
    const mate = w.heroes[1 - session.player];
    if (me.state === 'ghost') {
      if (w.hauntTargets(me).length) return 'Hold HAUNT and stay still to do your job here, ghost-style.';
      return `You are a ghost: SPOOK enemies for your partner. Back in ${Math.ceil(me.respawn)} if your partner stays alive.`;
    }
    if (mate.state === 'ghost') {
      const s = w.level.shrine;
      if (Math.hypot(me.x - s.x, me.y - s.y) < 300) return 'Stand on the shrine for a few seconds to bring your partner back now.';
      return `Your partner is a ghost, back in ${Math.ceil(mate.respawn)}. Stay alive! The shrine (pale arrow) brings them back sooner.`;
    }
    const room = w.roomOf(me);
    if (room >= 0 && w.arenas[room] === 'locked') {
      const n = w.enemies.filter((e) => e.room === room).length;
      const here = w.enemies.filter((e) => e.room === room);
      if (isRex && here.length && here.every((e) => w.isAirborne(e))) return `Wasps fly too high to bite. Your partner must knock them down. ${n} left`;
      if (!isRex && here.length && here.every((e) => w.shelled(e))) return `Your horn bounces off shells until the T-Rex stomps them. ${n} left`;
      return `Ambush! Stay out of the red circles, or hit an enemy as it winds up to stop it: ${n} left`;
    }
    if (w.exitOpen) return 'The way out is open! Both of you stand on the glowing pad.';

    // Is there a lock close by? Say who can open it.
    const near = (o: { x: number; y: number }, d = 260) => Math.hypot(o.x - me.x, o.y - me.y) < d;
    // Snow underfoot: say what the ice and the wind do the first moments you are on them.
    const under = w.groundAt(me.x, me.y);
    if (under === G.Wind && !isRex) return 'Too windy to fly here! Walk through the wind, then take off again.';
    if (under === G.Slick && !(me.kind === 'unicorn' && me.flying)) return isRex ? 'Slippery ice! You keep sliding, so turn early.' : 'Slippery ice! You keep sliding, so turn early. Or FLY over it.';
    // Volcano underfoot, the same way.
    if (under === G.Vent && !(me.kind === 'unicorn' && me.flying)) return isRex ? 'Fire vents! When they glow, get off: fire is coming. Cross while they are dark.' : 'Fire vents! When they glow, get off, or FLY over the fire.';
    if (under === G.Rocks) return 'Falling rocks! A shadow shows where the next one lands. Keep moving.';
    const wet = w.level.biome === 'volcano' ? 'lava' : 'water';
    // A relic close by: each animal fetches the other's.
    const relic = w.relics.find((r) => !r.taken && near(r, 320));
    if (relic && relic.kind === 'trex') return isRex ? `That amber relic is yours, but it is across the ${wet}. Your partner can fly over and grab it for you.` : `FLY over the ${wet} and grab the amber relic. It powers up the T-Rex's Stomp and bite.`;
    if (relic) return isRex ? 'STOMP the boulders round the rainbow relic and pick it up. It powers up your partner\'s horn.' : 'The rainbow relic is yours, but boulders are in the way. Tap COME so the T-Rex can stomp them.';
    // The same obstacles have snowy names in the Snow biome.
    const snow = w.level.biome === 'snow', rocks = snow ? 'snowdrifts' : 'boulders', vines = snow ? 'frozen vines' : 'vines';
    if (w.squares(T.Boulder).some((b) => near(b))) return isRex ? `STOMP next to the ${rocks} to ${snow ? 'flatten' : 'smash'} them.` : `Only the T-Rex can ${snow ? 'flatten' : 'smash'} ${rocks}. Tap COME to call your partner.`;
    if (w.squares(T.Vine).some((v) => near(v))) return isRex ? `CHOMP the ${vines} to chew a way through.` : `Only the T-Rex can chew through ${vines}. Tap COME to call your partner.`;
    if (w.squares(T.Block).some((b) => near(b))) return isRex ? 'Walk into a stone block and keep pushing: it goes over.' : 'Only the T-Rex is strong enough to shove stone blocks. Tap COME to call your partner.';
    if (w.squares(T.Ice).some((i) => near(i))) return isRex ? 'Your teeth just slide off ice. Only the Unicorn\'s horn can shatter it. Tap COME to call your partner.' : 'JAB the wall of ice to shatter it, one piece at a time.';
    const plate = w.plates.find((p) => !w.opened[p.lock] && near(p, 420));
    if (plate) return isRex ? 'Stand on the wide stone plate while your partner lands on the island plate.' : 'FLY to the little island and land on its plate while the T-Rex stands on the wide one.';
    if (w.crystals.some((c) => !c.active && near(c, 480))) return isRex ? `The ${wet} is too wide for you. Your partner can fly over and jab the crystal to drop a bridge.` : `Hold FLY to cross the ${wet}, then JAB the crystal to drop a bridge.`;

    const p = w.progress();
    switch (w.level.objective) {
      case 'eggs': return `${objectiveText(w)}: ${p.done} of ${p.need}`;
      case 'beacons': return `${objectiveText(w)}: ${p.done} of ${p.need}. T-Rex STOMPS the drums, Unicorn JABS the lanterns.`;
      case 'boss': {
        const boss = w.enemies.find((e) => e.kind === 'boss');
        if (w.level.biome === 'snow') {
          // The Yeti is the Beetle King the other way round: the horn cracks its armour, not the Stomp.
          if (boss && boss.awake && boss.cracked) return isRex ? 'Its ice is cracked. Bite now, before it grows back!' : w.powered(me) ? 'Its ice is cracked, and your Rainbow Horn keeps it cracked longer. Jab now!' : 'Its ice is cracked. Jab now, before it grows back!';
          if (boss && boss.awake) return isRex ? 'The Yeti wears armour of ice. Only your partner\'s horn can crack it. Keep clear of its charge.' : 'JAB the Yeti to crack its armour of ice, then both of you hit it.';
          if (w.relics.some((r) => !r.taken)) return 'Find the Yeti and beat it. Look for the two relics on the way: they make the fight easier.';
          return 'Find the Yeti and beat it.';
        }
        if (w.level.biome === 'volcano') {
          // The Lava Serpent swaps: stone scales for the Stomp, glowing scales for the horn, turn by turn.
          if (boss && boss.awake && boss.cracked) return 'Its scales are off. Hit it now! They grow back as the other kind.';
          if (boss && boss.awake && boss.hornTurn) return isRex ? 'Its scales are GLOWING now: only your partner\'s horn can crack them. Keep clear of its charge.' : 'Its scales are GLOWING now: JAB the Lava Serpent to crack them!';
          if (boss && boss.awake) return isRex ? 'Its scales are STONE now: STOMP beside the Lava Serpent to crack them!' : 'Its scales are STONE now: only the T-Rex\'s Stomp can crack them. Keep clear of its charge.';
          if (w.relics.some((r) => !r.taken)) return 'Find the Lava Serpent and beat it. Look for the two relics on the way: they make the fight easier.';
          return 'Find the Lava Serpent and beat it.';
        }
        if (boss && boss.awake && boss.cracked && w.powered(me)) return isRex ? 'Its armour is cracked, and stays cracked longer with your Quake Stomp. Bite now!' : 'Its armour is cracked. Your Rainbow Horn hits extra hard. Jab now!';
        if (boss && boss.awake) return boss.cracked ? 'Its armour is cracked. Hit it now!' : isRex ? 'STOMP beside the Beetle King to crack its armour.' : 'The Beetle King is armoured until the T-Rex stomps. Keep clear of its charge.';
        if (w.relics.some((r) => !r.taken)) return 'Find the Beetle King and beat it. Look for the two relics on the way: they make the fight easier.';
        return 'Find the Beetle King and beat it.';
      }
      default: return `Defeat every enemy: ${p.need - p.done} left`;
    }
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
    // Blue shield hearts sit after the real ones and blink when about to fade.
    for (let i = 0; i < h.shield; i++) {
      if (h.shieldT < 2 && Math.floor(h.shieldT * 6) % 2) continue;
      this.heart(x + dir * (s * 0.5 + (h.maxHp + i) * gap), hy, s * 0.5, 0x56c8ff, 1);
    }
    // A ghost shows how long until it comes back.
    const ly = hy + s * 0.95;
    back.setFontSize(Math.round(Math.max(11, u * 0.032))).setOrigin(right ? 1 : 0, 0).setPosition(x, ly - s * 0.35);
    back.setText(h.state === 'ghost' ? `ghost · back in ${Math.ceil(h.respawn)}` : '');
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

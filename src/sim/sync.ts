// Keeping two phones in step for online play.
//
// The host's phone runs the real game. About 15 times a second it sends a
// "snapshot" (where everything is and how it is doing). The guest's phone runs
// the same rules as a best guess in between, so things keep moving smoothly,
// but it is not allowed to decide anything: every outcome (damage, deaths,
// doors, eggs) is put back to what the host last said.
//
// The one exception is where the guest's own animal is standing. The guest
// decides that, so its animal answers the thumb stick instantly, and tells the
// host about 30 times a second.
//
// Like the rest of src/sim, nothing here knows about the screen or the network;
// it only turns a World into plain data and back.

import type { EnemyKind } from './level';
import { Enemy, GameEvent, Hero, Input, TUNE, World, noInput } from './world';

const TEAM_COOLDOWN = TUNE.team.cooldown;

const KINDS: EnemyKind[] = ['beetle', 'plant', 'wasp', 'boss', 'cub', 'slug']; // new kinds go on the end, so older numbers keep their meaning
const STATES: Enemy['state'][] = ['idle', 'chase', 'windup', 'strike', 'recover'];
const MOVES: Enemy['move'][] = ['bite', 'slam', 'charge'];
const HERO_STATES: Hero['state'][] = ['alive', 'ghost'];
const ARENAS = ['idle', 'locked', 'done'] as const;

const r0 = (v: number) => Math.round(v);
const r2 = (v: number) => Math.round(v * 100) / 100;
const bits = (list: boolean[]) => list.map((b) => (b ? '1' : '0')).join('');

/** What the host sends. Short names because it is sent many times a second. */
export interface Snapshot {
  /** Game clock, and 0 playing / 1 won / 2 lost. */
  c: number; st: number;
  /** The two animals. */
  h: number[][];
  /** Enemies that are doing something. */
  e: number[][];
  /** The id of every enemy still alive, so the guest can remove the rest. */
  ids: number[];
  /** "Come here" call: seconds left and who called. */
  pg: [number, number];
  /** Doors, eggs, beacons and so on. Only sent when something changed. */
  o?: string;
  /** The whole map. Only sent when a square changed. */
  m?: string;
  /** How long someone has been standing on the rescue shrine. */
  sh: number;
  /** Gems collected so far. */
  g: number;
  /** Hearts lying on the floor: x, y, seconds left. */
  ht: number[][];
  /** Things that just happened, for effects and sound. */
  ev: GameEvent[];
  /** What the host's own animal is doing, so the guest can keep it moving between snapshots. */
  pi: number[];
}

/** What the guest sends: its controls and where its animal is. */
export interface Report {
  i: number[]; // mx, my, attack, special, ping, emote
  p: number[]; // x, y, facing x, facing y
  s: number; // flying stamina
  ep: number; // which "epoch" of its animal this is about (see HostSync.epoch)
}

// ---------------------------------------------------------------------------
// Host side

export class HostSync {
  /** Goes up each time an animal is knocked out, comes back, or is put somewhere by the host. A report about an older epoch is ignored. */
  epoch = [0, 0];
  private lastState: Hero['state'][] = ['alive', 'alive'];
  private sentObjects = '';
  private sentMap = -1;
  private sentEnemy = new Map<number, string>();
  private pending: GameEvent[] = [];
  private rejected = 0;
  private lastWarp = [0, 0];

  /** Call after every step of the host's world, before its events are cleared. */
  afterStep(w: World) {
    for (const ev of w.events) this.pending.push(ev);
    w.heroes.forEach((h, i) => {
      if (h.state !== this.lastState[i] || h.warp !== this.lastWarp[i]) { this.lastState[i] = h.state; this.lastWarp[i] = h.warp; this.epoch[i]++; }
    });
  }

  /** Forget what has been sent, so the next snapshot carries everything (used when the guest joins or rejoins). */
  reset() { this.sentObjects = ''; this.sentMap = -1; this.sentEnemy.clear(); }

  snapshot(w: World, hostIdx: number, hostInput: Input): Snapshot {
    const snap: Snapshot = {
      c: r2(w.time), st: w.status === 'play' ? 0 : w.status === 'won' ? 1 : 2,
      h: w.heroes.map((h, i) => [
        r0(h.x), r0(h.y), r2(h.fx), r2(h.fy), h.hp, HERO_STATES.indexOf(h.state), r2(h.respawn), r2(h.inv),
        h.flying ? 1 : 0, r2(h.stamina), h.moving ? 1 : 0, r2(h.atkAnim), r2(h.spAnim), r2(h.spPending), r2(h.spCd),
        h.emote, r2(h.emoteT), h.wentOut ? 1 : 0, this.epoch[i], r2(h.haunt), r2(h.atkCd), r2(h.teamCd), r2(h.dash), h.shield, r2(h.shieldT),
      ]),
      e: [], ids: w.enemies.map((e) => e.id),
      pg: [r2(w.pingT), w.pingBy],
      sh: r2(w.shrineT), g: w.gems, ht: w.hearts.map((d) => [r0(d.x), r0(d.y), r2(d.t)]),
      ev: this.pending,
      pi: [r2(hostInput.mx), r2(hostInput.my), hostInput.special ? 1 : 0],
    };
    this.pending = [];
    for (const e of w.enemies) {
      const row = [
        e.id, KINDS.indexOf(e.kind), e.room, r0(e.x), r0(e.y), e.hp, STATES.indexOf(e.state), MOVES.indexOf(e.move), r2(e.t),
        r2(e.dx), r2(e.dy), e.fx, e.cracked ? 1 : 0, r2(e.grounded), r2(e.stun), r2(e.shell), e.awake ? 1 : 0, r0(e.vx), r0(e.vy), r2(e.spook), e.hornTurn ? 1 : 0,
      ];
      // A sleeping enemy that has not changed does not need sending again.
      const key = row.join(',');
      if (!e.awake && this.sentEnemy.get(e.id) === key) continue;
      this.sentEnemy.set(e.id, key);
      snap.e.push(row);
    }
    const objects = [
      bits(w.opened), bits(w.crystals.map((c) => c.active)), bits(w.plates.map((p) => p.down)), bits(w.eggs.map((e) => e.taken)),
      bits(w.beacons.map((b) => b.lit)), w.arenas.map((a) => ARENAS.indexOf(a)).join(''), bits(w.seen), w.exitOpen ? '1' : '0', bits(w.relics.map((r) => r.taken)),
    ].join('|');
    if (objects !== this.sentObjects) { this.sentObjects = objects; snap.o = objects; }
    if (w.mapV !== this.sentMap) { this.sentMap = w.mapV; snap.m = String.fromCharCode(...Array.from(w.tiles, (t) => 48 + t)); } // one character a square, whatever its number
    return snap;
  }

  /** The guest's controls for this moment, and its animal moved to where the guest says it is. */
  applyReport(w: World, idx: number, rep: Report): Input {
    const h = w.heroes[idx];
    // A message that arrives damaged (or from a different version of the game) must not be able to
    // break the host's game, so anything that is not a sensible number is treated as "nothing".
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    const [mx, my, attack, special, ping, emote, team] = Array.isArray(rep?.i) ? rep.i : [];
    const p = Array.isArray(rep?.p) ? rep.p : [];
    if (rep?.ep === this.epoch[idx] && p.slice(0, 4).every((v) => typeof v === 'number' && Number.isFinite(v)) && p.length >= 4) {
      const [x, y, fx, fy] = p;
      // Believe the guest about where it is, unless that spot is inside something solid on the host's map
      // (a gate that has just shut, say). If that keeps happening, the host's position wins instead.
      if (w.canFit(x, y, h.r, h.state === 'ghost' || h.flying || !!special ? 'fly' : 'ground')) {
        h.x = x; h.y = y; h.fx = fx; h.fy = fy;
        h.stamina = Math.max(0, Math.min(1, num(rep.s)));
        this.rejected = 0;
      } else if (++this.rejected > 20) { this.rejected = 0; this.epoch[idx]++; }
    }
    return { mx: Math.max(-1, Math.min(1, num(mx))), my: Math.max(-1, Math.min(1, num(my))), attack: !!attack, special: !!special, ping: !!ping, emote: Math.max(0, Math.min(4, Math.floor(num(emote)))), team: !!team };
  }
}

// ---------------------------------------------------------------------------
// Guest side

export class GuestSync {
  private epoch = -1;
  /** What the host's animal was doing at the last snapshot. */
  private partnerInput: Input = noInput();
  /** Events from the host waiting to be shown. */
  incoming: GameEvent[] = [];

  constructor(private own: number) {}

  /**
   * One step on the guest's phone: run the rules as a best guess, then put every
   * outcome back to what it was. Only the host decides outcomes.
   */
  step(w: World, dt: number, input: Input) {
    if (w.status !== 'play') return;
    const keep = {
      mapV: w.mapV, tiles: w.tiles.slice(), opened: w.opened.slice(), arenas: w.arenas.slice(), seen: w.seen.slice(), exitOpen: w.exitOpen, shrineT: w.shrineT, gems: w.gems, hearts: w.hearts.map((d) => ({ ...d })),
      crystals: w.crystals.map((c) => c.active), plates: w.plates.map((p) => p.down), eggs: w.eggs.map((e) => e.taken), beacons: w.beacons.map((b) => b.lit), relics: w.relics.map((r) => r.taken),
      enemies: w.enemies.slice(),
      enemy: w.enemies.map((e) => ({ hp: e.hp, cracked: e.cracked, awake: e.awake, grounded: e.grounded, stun: e.stun, vx: e.vx, vy: e.vy, shell: e.shell, spook: e.spook })),
      heroes: w.heroes.map((h) => ({ shield: h.shield, shieldT: h.shieldT, hp: h.hp, state: h.state, respawn: h.respawn, wentOut: h.wentOut, x: h.x, y: h.y, flying: h.flying })),
    };

    const inputs = [noInput(), noInput()];
    inputs[this.own] = input;
    inputs[1 - this.own] = this.partnerInput;
    w.step(dt, inputs);

    if (w.mapV !== keep.mapV) { w.tiles.set(keep.tiles); w.mapChanged(); }
    w.opened = keep.opened; w.arenas = keep.arenas; w.seen = keep.seen; w.exitOpen = keep.exitOpen; w.shrineT = keep.shrineT; w.gems = keep.gems; w.hearts = keep.hearts;
    w.crystals.forEach((c, i) => { c.active = keep.crystals[i]; });
    w.plates.forEach((p, i) => { p.down = keep.plates[i]; });
    w.eggs.forEach((e, i) => { e.taken = keep.eggs[i]; });
    w.beacons.forEach((b, i) => { b.lit = keep.beacons[i]; });
    w.relics.forEach((r, i) => { r.taken = keep.relics[i]; });
    w.status = 'play';
    w.enemies = keep.enemies;
    w.enemies.forEach((e, i) => {
      const k = keep.enemy[i];
      e.hp = k.hp; e.cracked = k.cracked; e.awake = k.awake;
      // Timers only run down on their own. If one went up, something hit it, and that is the host's call.
      if (e.grounded > k.grounded) e.grounded = k.grounded;
      if (e.stun > k.stun) e.stun = k.stun;
      if (e.shell > k.shell) e.shell = k.shell;
      if (e.spook > k.spook) e.spook = k.spook;
      if (Math.abs(e.vx) > Math.abs(k.vx) || Math.abs(e.vy) > Math.abs(k.vy)) { e.vx = k.vx; e.vy = k.vy; }
    });
    w.heroes.forEach((h, i) => {
      const k = keep.heroes[i];
      h.hp = k.hp; h.wentOut = k.wentOut; h.shield = k.shield; h.shieldT = k.shieldT;
      if (h.state !== k.state) { h.state = k.state; h.x = k.x; h.y = k.y; h.flying = k.flying; }
      if (h.state !== 'alive') h.respawn = k.respawn;
    });
    // Keep only the sights and sounds of the guest's own button presses; the rest arrive from the host.
    w.events = w.events.filter((ev) => this.isMine(ev));
  }

  /** Is this the sight or sound of one of the guest's own button presses? */
  private isMine(ev: GameEvent): boolean {
    if (ev.type === 'spook') return ev.hero === this.own;
    return (this.own === 0 ? ['chomp', 'stomp', 'ram'] : ['jab', 'dive', 'shield']).includes(ev.type);
  }

  /** Take in a snapshot from the host. */
  apply(w: World, s: Snapshot) {
    w.time = s.c;
    w.pingT = s.pg[0]; w.pingBy = s.pg[1];
    w.shrineT = s.sh;
    w.gems = s.g;
    w.hearts = s.ht.map(([x, y, t]) => ({ x, y, t }));

    s.h.forEach((row, i) => {
      const h = w.heroes[i];
      const [x, y, fx, fy, hp, state, respawn, inv, flying, stamina, moving, atkAnim, spAnim, spPending, spCd, emote, emoteT, wentOut, epoch, haunt, atkCd, teamCd, dash, shield, shieldT] = row;
      if (hp < h.hp) h.hurt = 0.3;
      h.hp = hp; h.respawn = respawn; h.wentOut = !!wentOut;
      h.shield = shield; h.shieldT = shieldT;
      // The together-only move's timer: my own press starts it here first, and the host's news of it arrives a moment later.
      if (i !== this.own || !(h.teamCd > TEAM_COOLDOWN - 1 && teamCd <= 0)) h.teamCd = teamCd;
      if (i !== this.own) h.dash = dash;
      const st = HERO_STATES[state];
      if (i === this.own) {
        // My own animal: I say where it is, unless the host has knocked it out, brought it back or moved it.
        if (epoch !== this.epoch || st !== h.state) {
          this.epoch = epoch;
          h.x = x; h.y = y; h.safeX = x; h.safeY = y; h.flying = !!flying; h.stamina = stamina; h.inv = inv;
          h.pending = -1; h.spPending = -1; h.haunt = 0; h.atkCd = atkCd;
        }
        h.state = st;
        return;
      }
      // My partner: glide toward where the host says it is.
      const far = Math.hypot(x - h.x, y - h.y) > 90 || st !== h.state;
      h.x = far ? x : h.x + (x - h.x) * 0.5; h.y = far ? y : h.y + (y - h.y) * 0.5;
      h.fx = fx; h.fy = fy; h.state = st; h.inv = inv; h.flying = !!flying; h.stamina = stamina; h.moving = !!moving;
      h.atkAnim = atkAnim; h.spAnim = spAnim; h.spPending = spPending; h.spCd = spCd; h.emote = emote; h.emoteT = emoteT; h.haunt = haunt;
    });
    this.partnerInput = { mx: s.pi[0], my: s.pi[1], attack: false, special: !!s.pi[2], ping: false };

    const alive = new Set(s.ids);
    w.enemies = w.enemies.filter((e) => alive.has(e.id));
    const byId = new Map(w.enemies.map((e) => [e.id, e]));
    for (const row of s.e) {
      const [id, kind, room, x, y, hp, state, move, t, dx, dy, fx, cracked, grounded, stun, shell, awake, vx, vy, spook, hornTurn] = row;
      let e = byId.get(id);
      if (!e) { e = w.spawn(KINDS[kind], x, y, room); e.id = id; } // one the boss called in
      const far = Math.hypot(x - e.x, y - e.y) > 70;
      e.x = far ? x : e.x + (x - e.x) * 0.5; e.y = far ? y : e.y + (y - e.y) * 0.5;
      if (hp < e.hp) e.hurt = 0.18;
      e.hp = hp; e.state = STATES[state]; e.move = MOVES[move]; e.t = t; e.dx = dx; e.dy = dy; e.fx = fx;
      e.cracked = !!cracked; e.grounded = grounded; e.stun = stun; e.shell = shell; e.awake = !!awake; e.vx = vx; e.vy = vy; e.spook = spook; e.hornTurn = !!hornTurn;
    }

    if (s.m) { for (let i = 0; i < w.tiles.length; i++) w.tiles[i] = s.m.charCodeAt(i) - 48; w.mapChanged(); }
    if (s.o) {
      const [opened, crystals, plates, eggs, beacons, arenas, seen, exit, relics = ''] = s.o.split('|');
      w.opened = [...opened].map((c) => c === '1');
      w.crystals.forEach((c, i) => { c.active = crystals[i] === '1'; });
      w.plates.forEach((p, i) => { p.down = plates[i] === '1'; });
      w.eggs.forEach((e, i) => { e.taken = eggs[i] === '1'; });
      w.beacons.forEach((b, i) => { b.lit = beacons[i] === '1'; });
      w.arenas = [...arenas].map((c) => ARENAS[Number(c)]);
      w.seen = [...seen].map((c) => c === '1');
      w.exitOpen = exit === '1';
      w.relics.forEach((r, i) => { r.taken = relics[i] === '1'; });
    }

    // The host also reports the guest's own button presses; those were already shown the moment they were pressed.
    for (const ev of s.ev) if (!this.isMine(ev)) this.incoming.push(ev);
    w.status = s.st === 0 ? 'play' : s.st === 1 ? 'won' : 'lost';
  }

  /** What to tell the host about the guest's own animal. */
  report(w: World, input: Input): Report {
    const h = w.heroes[this.own];
    return {
      i: [r2(input.mx), r2(input.my), input.attack ? 1 : 0, input.special ? 1 : 0, input.ping ? 1 : 0, input.emote || 0, input.team ? 1 : 0],
      p: [r0(h.x), r0(h.y), r2(h.fx), r2(h.fy)], s: r2(h.stamina), ep: this.epoch,
    };
  }
}

// The game rules for one room. Nothing in this file knows about the screen:
// it only moves numbers around. That lets the tests (and later, the host's
// phone in online play) run the game without drawing anything.

export const TILE = 48;

// The hand-built jungle room. Each character is one square:
//   # trees (wall)     . grass          ~ river
//   = where the log bridge appears     B boulder       C crystal
//   T / U where the T-Rex / Unicorn start
//   b beetle   p snapping plant   w wasp
export const ROOM = [
  '##########################',
  '#.........~~......#......#',
  '#..p......~~..w...#...p..#',
  '#.........~~......#......#',
  '#.....b...~~...C..#..b...#',
  '#.........~~......#......#',
  '#.........~~......B....w.#',
  '#.T.......==......B......#',
  '#.U.......~~......B....w.#',
  '#.........~~......#......#',
  '#.....b...~~...p..#..b...#',
  '#.........~~......#......#',
  '#..p......~~..w...#...p..#',
  '#.........~~......#......#',
  '##########################',
];

export const COLS = ROOM[0].length;
export const ROWS = ROOM.length;
export const ROOM_W = COLS * TILE;
export const ROOM_H = ROWS * TILE;

export enum T { Floor, Wall, Water, Bridge, Boulder, Crystal }

export type HeroKind = 'trex' | 'unicorn';
export type EnemyKind = 'beetle' | 'plant' | 'wasp';
export type MoveMode = 'ground' | 'fly';

/** What a player (or the computer partner) wants to do this moment. */
export interface Input {
  mx: number; // movement, -1..1
  my: number;
  attack: boolean; // held
  special: boolean; // held
  ping: boolean; // held
}
export const noInput = (): Input => ({ mx: 0, my: 0, attack: false, special: false, ping: false });

// ---- Tuning numbers. Change these to change how the game feels. ----
export const TUNE = {
  trex: {
    hearts: 4, speed: 150, radius: 22,
    chompReach: 80, chompArc: 1.15, chompDamage: 3, chompCooldown: 0.55, chompWindup: 0.09,
    stompRadius: 125, stompDamage: 1, stompCooldown: 3.5, stompWindup: 0.28, stompStun: 1.1,
  },
  unicorn: {
    hearts: 3, speed: 225, radius: 17,
    jabReach: 115, jabWidth: 26, jabDamage: 2, jabCooldown: 0.32,
    flySpeed: 270, flyTime: 2.2, flyRegen: 0.9, flyMinStart: 0.5,
    diveRadius: 62, diveDamage: 2,
  },
  lives: 3,
  respawnTime: 3,
  hurtInvulnerable: 1.0,
  groundedTime: 3.5, // how long a wasp stays on the floor after the horn hits it
  beetle: { hp: 10, speed: 68, radius: 20, windup: 0.45, recover: 0.75, reach: 58 },
  plant: { hp: 8, radius: 20, trigger: 95, biteRadius: 102, windup: 0.6, recover: 1.3 },
  wasp: { hp: 5, speed: 120, radius: 14, standOff: 150, windup: 0.5, dashSpeed: 430, dashTime: 0.45, recover: 1.2 },
  wakeDistance: 190,
};

export interface Hero {
  kind: HeroKind;
  x: number; y: number; r: number;
  fx: number; fy: number; // facing, length 1
  hp: number; maxHp: number; lives: number;
  state: 'alive' | 'dead' | 'out'; // dead = waiting to come back, out = no lives left
  respawn: number;
  inv: number; // seconds of invulnerability left
  hurt: number; // flash timer
  atkCd: number; atkAnim: number; pending: number; // pending = time until the attack lands (-1 none)
  spCd: number; spAnim: number; spPending: number;
  flying: boolean; flyFor: number; stamina: number; // stamina 0..1
  safeX: number; safeY: number; // last spot on solid ground
  startX: number; startY: number;
  moving: boolean;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number; y: number; r: number;
  hp: number; maxHp: number;
  armoured: boolean; cracked: boolean;
  grounded: number; // wasps: seconds left on the floor
  stun: number;
  awake: boolean;
  state: 'idle' | 'chase' | 'windup' | 'strike' | 'recover';
  t: number; // timer for the current state
  dx: number; dy: number; // strike direction
  hitDone: boolean;
  fx: number; // -1 or 1, which way it looks
  hurt: number;
  vx: number; vy: number; // knockback
}

export type GameEvent =
  | { type: 'chomp' | 'jab' | 'stomp' | 'dive' | 'splash' | 'bridge' | 'ping' | 'win' | 'lose'; x: number; y: number }
  | { type: 'hit' | 'clink' | 'crack' | 'miss' | 'grounded' | 'boulder' | 'enemyDead' | 'windup'; x: number; y: number; kind?: EnemyKind }
  | { type: 'heroHurt' | 'heroDown' | 'heroBack'; x: number; y: number; hero: number };

const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class World {
  tiles = new Uint8Array(COLS * ROWS);
  bridgeDown = false;
  crystal = { x: 0, y: 0, active: false };
  heroes: Hero[] = [];
  enemies: Enemy[] = [];
  events: GameEvent[] = [];
  time = 0;
  status: 'play' | 'won' | 'lost' = 'play';
  pingT = 0; // seconds the "come here" call stays active
  pingBy = 0;
  private nextId = 1;
  private navCache = new Map<string, Int16Array>();
  private navAge = 0;

  constructor() {
    let tStart = { x: 0, y: 0 }, uStart = { x: 0, y: 0 };
    for (let ty = 0; ty < ROWS; ty++) {
      for (let tx = 0; tx < COLS; tx++) {
        const c = ROOM[ty][tx];
        const cx = (tx + 0.5) * TILE, cy = (ty + 0.5) * TILE;
        let t = T.Floor;
        if (c === '#') t = T.Wall;
        else if (c === '~') t = T.Water;
        else if (c === '=') t = T.Bridge;
        else if (c === 'B') t = T.Boulder;
        else if (c === 'C') { t = T.Crystal; this.crystal.x = cx; this.crystal.y = cy; }
        else if (c === 'T') tStart = { x: cx, y: cy };
        else if (c === 'U') uStart = { x: cx, y: cy };
        else if (c === 'b' || c === 'p' || c === 'w') this.spawn(c === 'b' ? 'beetle' : c === 'p' ? 'plant' : 'wasp', cx, cy);
        this.tiles[ty * COLS + tx] = t;
      }
    }
    this.heroes = [this.makeHero('trex', tStart.x, tStart.y), this.makeHero('unicorn', uStart.x, uStart.y)];
  }

  private makeHero(kind: HeroKind, x: number, y: number): Hero {
    const k = TUNE[kind];
    return {
      kind, x, y, r: k.radius, fx: 1, fy: 0, hp: k.hearts, maxHp: k.hearts, lives: TUNE.lives,
      state: 'alive', respawn: 0, inv: 0, hurt: 0, atkCd: 0, atkAnim: 0, pending: -1,
      spCd: 0, spAnim: 0, spPending: -1, flying: false, flyFor: 0, stamina: 1,
      safeX: x, safeY: y, startX: x, startY: y, moving: false,
    };
  }

  private spawn(kind: EnemyKind, x: number, y: number) {
    const k = TUNE[kind];
    this.enemies.push({
      id: this.nextId++, kind, x, y, r: k.radius, hp: k.hp, maxHp: k.hp,
      armoured: kind === 'beetle', cracked: false, grounded: 0, stun: 0, awake: false,
      state: 'idle', t: 0, dx: 0, dy: 0, hitDone: false, fx: -1, hurt: 0, vx: 0, vy: 0,
    });
  }

  // ---------- The map ----------

  tileAt(tx: number, ty: number): T {
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return T.Wall;
    return this.tiles[ty * COLS + tx];
  }

  /** Is this square blocked for someone walking (ground) or flying (fly)? */
  solid(tx: number, ty: number, mode: MoveMode): boolean {
    const t = this.tileAt(tx, ty);
    if (t === T.Floor) return false;
    if (t === T.Wall || t === T.Boulder || t === T.Crystal) return true;
    if (t === T.Bridge) return mode === 'ground' && !this.bridgeDown;
    return mode === 'ground'; // water
  }

  boulders(): { tx: number; ty: number }[] {
    const out = [];
    for (let i = 0; i < this.tiles.length; i++) if (this.tiles[i] === T.Boulder) out.push({ tx: i % COLS, ty: (i / COLS) | 0 });
    return out;
  }

  /** Could a walker of this size stand here? */
  canStand(x: number, y: number, r: number): boolean { return !this.blocked(x, y, r, 'ground'); }

  private blocked(x: number, y: number, r: number, mode: MoveMode): boolean {
    const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
    const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (!this.solid(tx, ty, mode)) continue;
        const nx = Math.max(tx * TILE, Math.min(x, (tx + 1) * TILE));
        const ny = Math.max(ty * TILE, Math.min(y, (ty + 1) * TILE));
        if ((x - nx) ** 2 + (y - ny) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  /** Move a round body, sliding along anything it cannot pass. */
  move(e: { x: number; y: number; r: number }, dx: number, dy: number, mode: MoveMode) {
    if (dx && !this.blocked(e.x + dx, e.y, e.r, mode)) e.x += dx;
    if (dy && !this.blocked(e.x, e.y + dy, e.r, mode)) e.y += dy;
  }

  /** Can you go in a straight line between two points? */
  clearLine(x0: number, y0: number, x1: number, y1: number, mode: MoveMode): boolean {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.ceil(d / 12);
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      if (this.blocked(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 14, mode)) return false;
    }
    return true;
  }

  /**
   * A "how many steps to get there" number for every square, counting out
   * from a target square. Walkers follow the numbers downhill to find a route.
   */
  flow(tx: number, ty: number, mode: MoveMode): Int16Array {
    const key = `${tx},${ty},${mode}`;
    let f = this.navCache.get(key);
    if (f) return f;
    f = new Int16Array(COLS * ROWS).fill(-1);
    const q = [ty * COLS + tx];
    f[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], cx = i % COLS, cy = (i / COLS) | 0;
      for (const [ox, oy] of DIRS8) {
        const nx = cx + ox, ny = cy + oy, ni = ny * COLS + nx;
        if (this.solid(nx, ny, mode) || f[ni] >= 0) continue;
        if (ox && oy && (this.solid(cx + ox, cy, mode) || this.solid(cx, cy + oy, mode))) continue; // no cutting corners
        f[ni] = f[i] + 1;
        q.push(ni);
      }
    }
    this.navCache.set(key, f);
    return f;
  }

  /** Steps from a point to a target square, or -1 if there is no way. */
  stepsTo(x: number, y: number, tx: number, ty: number, mode: MoveMode): number {
    return this.flow(tx, ty, mode)[Math.floor(y / TILE) * COLS + Math.floor(x / TILE)];
  }

  /** Which way to head to reach a point. Returns null if there is no route. */
  steer(x: number, y: number, gx: number, gy: number, mode: MoveMode): { x: number; y: number } | null {
    if (this.clearLine(x, y, gx, gy, mode)) return norm(gx - x, gy - y);
    const gtx = Math.floor(gx / TILE), gty = Math.floor(gy / TILE);
    const f = this.flow(gtx, gty, mode);
    const cx = Math.floor(x / TILE), cy = Math.floor(y / TILE);
    const here = f[cy * COLS + cx];
    if (here < 0) return null;
    let best = here, bx = cx, by = cy;
    for (const [ox, oy] of DIRS8) {
      const nx = cx + ox, ny = cy + oy;
      const v = f[ny * COLS + nx];
      if (v < 0 || v >= best) continue;
      if (ox && oy && (this.solid(cx + ox, cy, mode) || this.solid(cx, cy + oy, mode))) continue;
      best = v; bx = nx; by = ny;
    }
    return norm((bx + 0.5) * TILE - x, (by + 0.5) * TILE - y);
  }

  private mapChanged() { this.navCache.clear(); }

  // ---------- One tick of the game ----------

  step(dt: number, inputs: Input[]) {
    if (this.status !== 'play') return;
    dt = Math.min(dt, 1 / 30);
    this.time += dt;
    this.navAge += dt;
    if (this.navAge > 5) { this.navCache.clear(); this.navAge = 0; }
    if (this.pingT > 0) this.pingT -= dt;

    this.heroes.forEach((h, i) => this.updateHero(h, i, inputs[i] ?? noInput(), dt));
    for (const e of this.enemies) this.updateEnemy(e, dt);
    this.separate();
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    if (this.enemies.length === 0) {
      this.status = 'won';
      this.events.push({ type: 'win', x: 0, y: 0 });
    } else if (this.heroes.every((h) => h.state === 'out')) {
      this.status = 'lost';
      this.events.push({ type: 'lose', x: 0, y: 0 });
    }
  }

  // ---------- Heroes ----------

  private updateHero(h: Hero, idx: number, inp: Input, dt: number) {
    h.inv = Math.max(0, h.inv - dt);
    h.hurt = Math.max(0, h.hurt - dt);
    h.atkCd = Math.max(0, h.atkCd - dt);
    h.spCd = Math.max(0, h.spCd - dt);
    h.atkAnim = Math.max(0, h.atkAnim - dt);
    h.spAnim = Math.max(0, h.spAnim - dt);

    if (h.state === 'dead') {
      h.respawn -= dt;
      if (h.respawn <= 0) this.reviveHero(h, idx);
      return;
    }
    if (h.state === 'out') return;

    if (inp.ping && this.pingT <= 0) {
      this.pingT = 3;
      this.pingBy = idx;
      this.events.push({ type: 'ping', x: h.x, y: h.y });
    }

    const mag = Math.hypot(inp.mx, inp.my);
    let mx = 0, my = 0;
    if (mag > 0.15) {
      const m = Math.min(1, mag);
      mx = (inp.mx / mag) * m; my = (inp.my / mag) * m;
      h.fx = inp.mx / mag; h.fy = inp.my / mag;
    }
    h.moving = mag > 0.15;

    if (h.kind === 'trex') this.updateTrex(h, inp, mx, my, dt);
    else this.updateUnicorn(h, inp, mx, my, dt);
  }

  private updateTrex(h: Hero, inp: Input, mx: number, my: number, dt: number) {
    const k = TUNE.trex;
    let speed = k.speed;
    if (h.spPending >= 0) speed = 0; // rooted while winding up a stomp
    else if (h.atkAnim > 0) speed *= 0.55;

    if (inp.special && h.spCd <= 0 && h.spPending < 0 && h.pending < 0) {
      h.spCd = k.stompCooldown; h.spAnim = k.stompWindup + 0.25; h.spPending = k.stompWindup;
    } else if (inp.attack && h.atkCd <= 0 && h.spPending < 0) {
      this.aimAssist(h, k.chompReach * 1.35, (e) => !this.isAirborne(e));
      h.atkCd = k.chompCooldown; h.atkAnim = 0.24; h.pending = k.chompWindup;
    }

    this.move(h, mx * speed * dt, my * speed * dt, 'ground');
    h.safeX = h.x; h.safeY = h.y;

    if (h.pending >= 0 && (h.pending -= dt) < 0) {
      h.pending = -1;
      this.events.push({ type: 'chomp', x: h.x + h.fx * 40, y: h.y + h.fy * 40 });
      for (const e of this.enemies) {
        const dx = e.x - h.x, dy = e.y - h.y, d = Math.hypot(dx, dy);
        if (d > k.chompReach + e.r) continue;
        if (d > 1 && Math.acos(clamp((dx * h.fx + dy * h.fy) / d, -1, 1)) > k.chompArc) continue;
        if (this.isAirborne(e)) { this.events.push({ type: 'miss', x: e.x, y: e.y - 30 }); continue; }
        this.damage(e, k.chompDamage, h.fx, h.fy, 200);
      }
    }

    if (h.spPending >= 0 && (h.spPending -= dt) < 0) {
      h.spPending = -1;
      this.events.push({ type: 'stomp', x: h.x, y: h.y });
      for (const e of this.enemies) {
        const dx = e.x - h.x, dy = e.y - h.y, d = Math.hypot(dx, dy);
        if (d > k.stompRadius + e.r || this.isAirborne(e)) continue;
        if (e.armoured && !e.cracked) { e.cracked = true; this.events.push({ type: 'crack', x: e.x, y: e.y }); }
        e.stun = Math.max(e.stun, k.stompStun);
        const n = norm(dx, dy);
        this.damage(e, k.stompDamage, n.x, n.y, 260);
      }
      let broke = false;
      for (const b of this.boulders()) {
        const bx = (b.tx + 0.5) * TILE, by = (b.ty + 0.5) * TILE;
        if (Math.hypot(bx - h.x, by - h.y) > k.stompRadius + TILE * 0.4) continue;
        this.tiles[b.ty * COLS + b.tx] = T.Floor;
        this.events.push({ type: 'boulder', x: bx, y: by });
        broke = true;
      }
      if (broke) this.mapChanged();
    }
  }

  private updateUnicorn(h: Hero, inp: Input, mx: number, my: number, dt: number) {
    const k = TUNE.unicorn;
    const wantFly = inp.special && h.stamina > 0 && (h.flying || h.stamina >= k.flyMinStart / k.flyTime);

    if (wantFly) {
      if (!h.flying) { h.flying = true; h.flyFor = 0; }
      h.flyFor += dt;
      h.stamina = Math.max(0, h.stamina - dt / k.flyTime);
    } else if (h.flying) {
      this.land(h);
    } else {
      h.stamina = Math.min(1, h.stamina + (dt * k.flyRegen) / k.flyTime);
    }

    if (!h.flying && inp.attack && h.atkCd <= 0) {
      const sees = this.aimAssist(h, k.jabReach * 1.2, (e) => !(e.armoured && !e.cracked));
      if (!sees && !this.crystal.active) {
        const d = Math.hypot(this.crystal.x - h.x, this.crystal.y - h.y);
        if (d < k.jabReach * 1.3) { const n = norm(this.crystal.x - h.x, this.crystal.y - h.y); h.fx = n.x; h.fy = n.y; }
      }
      h.atkCd = k.jabCooldown; h.atkAnim = 0.16; h.pending = 0.04;
    }

    const speed = h.flying ? k.flySpeed : h.atkAnim > 0 ? k.speed * 0.6 : k.speed;
    this.move(h, mx * speed * dt, my * speed * dt, h.flying ? 'fly' : 'ground');
    if (!this.blocked(h.x, h.y, h.r, 'ground')) { h.safeX = h.x; h.safeY = h.y; }

    if (h.pending >= 0 && (h.pending -= dt) < 0) {
      h.pending = -1;
      this.events.push({ type: 'jab', x: h.x + h.fx * 60, y: h.y + h.fy * 60 });
      const inLine = (x: number, y: number, r: number) => {
        const dx = x - h.x, dy = y - h.y;
        const along = dx * h.fx + dy * h.fy, across = Math.abs(dx * -h.fy + dy * h.fx);
        return along > -r && along < k.jabReach + r && across < k.jabWidth + r;
      };
      for (const e of this.enemies) {
        if (!inLine(e.x, e.y, e.r)) continue;
        if (e.armoured && !e.cracked) { this.events.push({ type: 'clink', x: e.x, y: e.y - 20 }); continue; }
        if (e.kind === 'wasp' && e.grounded <= 0) this.ground(e);
        this.damage(e, k.jabDamage, h.fx, h.fy, 150);
      }
      if (!this.crystal.active && inLine(this.crystal.x, this.crystal.y, TILE * 0.4)) {
        this.crystal.active = true;
        this.bridgeDown = true;
        this.mapChanged();
        this.events.push({ type: 'bridge', x: this.crystal.x, y: this.crystal.y });
      }
    }
  }

  /** The unicorn comes down: a dive strike on land, a splash back to shore over water. */
  private land(h: Hero) {
    const k = TUNE.unicorn;
    h.flying = false;
    if (this.blocked(h.x, h.y, h.r, 'ground')) {
      this.events.push({ type: 'splash', x: h.x, y: h.y });
      h.x = h.safeX; h.y = h.safeY;
      this.hurtHero(h, 1, h.x, h.y);
      return;
    }
    if (h.flyFor < 0.25) return;
    this.events.push({ type: 'dive', x: h.x, y: h.y });
    for (const e of this.enemies) {
      const dx = e.x - h.x, dy = e.y - h.y;
      if (Math.hypot(dx, dy) > k.diveRadius + e.r) continue;
      if (e.armoured && !e.cracked) { this.events.push({ type: 'clink', x: e.x, y: e.y - 20 }); continue; }
      if (e.kind === 'wasp' && e.grounded <= 0) this.ground(e);
      const n = norm(dx, dy);
      this.damage(e, k.diveDamage, n.x, n.y, 220);
    }
  }

  /** Turn the hero toward the nearest enemy in reach, so touch players need not aim exactly. */
  private aimAssist(h: Hero, range: number, ok: (e: Enemy) => boolean): boolean {
    let best: Enemy | null = null, bd = Infinity;
    for (const e of this.enemies) {
      if (!ok(e)) continue;
      const d = Math.hypot(e.x - h.x, e.y - h.y) - e.r;
      if (d < range && d < bd) { bd = d; best = e; }
    }
    if (!best) return false;
    const n = norm(best.x - h.x, best.y - h.y);
    h.fx = n.x; h.fy = n.y;
    return true;
  }

  hurtHero(h: Hero, dmg: number, fromX: number, fromY: number) {
    if (h.state !== 'alive' || h.inv > 0) return;
    const idx = this.heroes.indexOf(h);
    h.hp -= dmg;
    h.inv = TUNE.hurtInvulnerable;
    h.hurt = 0.3;
    const n = norm(h.x - fromX, h.y - fromY);
    this.move(h, n.x * 22, n.y * 22, h.flying ? 'fly' : 'ground');
    this.events.push({ type: 'heroHurt', x: h.x, y: h.y, hero: idx });
    if (h.hp > 0) return;
    h.lives -= 1;
    h.flying = false; h.pending = -1; h.spPending = -1;
    h.x = h.safeX; h.y = h.safeY;
    h.state = h.lives > 0 ? 'dead' : 'out';
    h.respawn = TUNE.respawnTime;
    this.events.push({ type: 'heroDown', x: h.x, y: h.y, hero: idx });
  }

  private reviveHero(h: Hero, idx: number) {
    const mate = this.heroes[1 - idx];
    let x = h.startX, y = h.startY;
    if (mate.state === 'alive') {
      x = mate.safeX; y = mate.safeY;
      for (const [ox, oy] of DIRS8) {
        const px = mate.safeX + ox * 50, py = mate.safeY + oy * 50;
        if (!this.blocked(px, py, h.r, 'ground')) { x = px; y = py; break; }
      }
    }
    h.x = x; h.y = y; h.safeX = x; h.safeY = y;
    h.hp = h.maxHp; h.state = 'alive'; h.inv = 2; h.stamina = 1;
    this.events.push({ type: 'heroBack', x, y, hero: idx });
  }

  // ---------- Enemies ----------

  /** Wasps in the air are out of the T-Rex's reach and ignore ground attacks. */
  isAirborne(e: Enemy): boolean { return e.kind === 'wasp' && e.grounded <= 0; }

  private ground(e: Enemy) {
    e.grounded = TUNE.groundedTime;
    e.state = 'idle'; e.t = 0;
    this.events.push({ type: 'grounded', x: e.x, y: e.y });
  }

  private damage(e: Enemy, dmg: number, nx: number, ny: number, knock: number) {
    e.hp -= dmg;
    e.hurt = 0.18;
    e.awake = true;
    if (e.kind !== 'plant') { e.vx += nx * knock; e.vy += ny * knock; }
    this.events.push(e.hp > 0 ? { type: 'hit', x: e.x, y: e.y, kind: e.kind } : { type: 'enemyDead', x: e.x, y: e.y, kind: e.kind });
  }

  /** The hero this enemy should go for: the nearest one it can actually hurt. */
  private targetFor(e: Enemy): Hero | null {
    let best: Hero | null = null, bd = Infinity;
    for (const h of this.heroes) {
      if (h.state !== 'alive') continue;
      let d = Math.hypot(h.x - e.x, h.y - e.y);
      if (h.flying && e.kind !== 'wasp') d += 400; // ground enemies prefer someone they can reach
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  private updateEnemy(e: Enemy, dt: number) {
    e.hurt = Math.max(0, e.hurt - dt);
    const mode: MoveMode = this.isAirborne(e) ? 'fly' : 'ground';
    if (e.vx || e.vy) {
      this.move(e, e.vx * dt, e.vy * dt, mode);
      const damp = Math.pow(0.002, dt);
      e.vx *= damp; e.vy *= damp;
      if (Math.abs(e.vx) + Math.abs(e.vy) < 5) { e.vx = 0; e.vy = 0; }
    }
    if (e.grounded > 0) { e.grounded -= dt; return; }
    if (e.stun > 0) { e.stun -= dt; if (e.state === 'windup') { e.state = 'recover'; e.t = 0.3; } return; }

    const target = this.targetFor(e);
    if (!target) return;
    const dx = target.x - e.x, dy = target.y - e.y, d = Math.hypot(dx, dy);
    if (!e.awake) {
      if (d < TUNE.wakeDistance) e.awake = true; else return;
    }
    if (e.kind !== 'plant' && Math.abs(dx) > 4) e.fx = dx > 0 ? 1 : -1;

    if (e.kind === 'beetle') this.beetle(e, target, d, dt);
    else if (e.kind === 'plant') this.plant(e, dt);
    else this.wasp(e, target, dx, dy, d, dt);
  }

  private beetle(e: Enemy, target: Hero, d: number, dt: number) {
    const k = TUNE.beetle;
    e.t -= dt;
    if (e.state === 'windup') {
      if (e.t <= 0) {
        for (const h of this.heroes) {
          if (!h.flying && Math.hypot(h.x - e.x, h.y - e.y) < k.reach + h.r) this.hurtHero(h, 1, e.x, e.y);
        }
        e.state = 'recover'; e.t = k.recover;
      }
      return;
    }
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; return; }
    e.state = 'chase';
    if (!target.flying && d < e.r + target.r + 12) {
      e.state = 'windup'; e.t = k.windup;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'beetle' });
      return;
    }
    const s = this.steer(e.x, e.y, target.x, target.y, 'ground');
    if (s) this.move(e, s.x * k.speed * dt, s.y * k.speed * dt, 'ground');
  }

  private plant(e: Enemy, dt: number) {
    const k = TUNE.plant;
    e.t -= dt;
    const near = (range: number) => this.heroes.filter((h) => h.state === 'alive' && !h.flying && Math.hypot(h.x - e.x, h.y - e.y) < range + h.r);
    if (e.state === 'windup') {
      if (e.t <= 0) {
        for (const h of near(k.biteRadius - 17)) this.hurtHero(h, 1, e.x, e.y);
        e.state = 'recover'; e.t = k.recover;
      }
      return;
    }
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'idle'; return; }
    const prey = near(k.trigger - 17)[0];
    if (prey) {
      e.fx = prey.x > e.x ? 1 : -1;
      e.state = 'windup'; e.t = k.windup;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'plant' });
    }
  }

  private wasp(e: Enemy, target: Hero, dx: number, dy: number, d: number, dt: number) {
    const k = TUNE.wasp;
    e.t -= dt;
    if (e.state === 'windup') {
      if (e.t <= 0) { e.state = 'strike'; e.t = k.dashTime; e.hitDone = false; }
      return;
    }
    if (e.state === 'strike') {
      this.move(e, e.dx * k.dashSpeed * dt, e.dy * k.dashSpeed * dt, 'fly');
      if (!e.hitDone) {
        for (const h of this.heroes) {
          if (h.state === 'alive' && h.inv <= 0 && Math.hypot(h.x - e.x, h.y - e.y) < e.r + h.r) {
            this.hurtHero(h, 1, e.x, e.y);
            e.hitDone = true;
          }
        }
      }
      if (e.t <= 0) { e.state = 'recover'; e.t = k.recover; }
      return;
    }
    // Circle at a distance, then line up a dash.
    const n = norm(dx, dy);
    const want = d - k.standOff;
    const side = e.id % 2 ? 1 : -1;
    let vx = n.x * clamp(want / 40, -1, 1) + -n.y * 0.45 * side;
    let vy = n.y * clamp(want / 40, -1, 1) + n.x * 0.45 * side;
    this.move(e, vx * k.speed * dt, vy * k.speed * dt, 'fly');
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; return; }
    e.state = 'chase';
    if (Math.abs(want) < 45 && this.clearLine(e.x, e.y, target.x, target.y, 'fly')) {
      e.state = 'windup'; e.t = k.windup; e.dx = n.x; e.dy = n.y;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'wasp' });
    }
  }

  /** Stop bodies from standing on top of each other. */
  private separate() {
    const bodies: { x: number; y: number; r: number; mode: MoveMode; fixed: boolean }[] = [];
    const refs: (Hero | Enemy)[] = [];
    for (const h of this.heroes) if (h.state === 'alive') { bodies.push({ x: h.x, y: h.y, r: h.r, mode: h.flying ? 'fly' : 'ground', fixed: false }); refs.push(h); }
    for (const e of this.enemies) { bodies.push({ x: e.x, y: e.y, r: e.r, mode: this.isAirborne(e) ? 'fly' : 'ground', fixed: e.kind === 'plant' }); refs.push(e); }
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        if (a.mode !== b.mode) continue; // flyers pass over walkers
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, overlap = a.r + b.r - d;
        if (overlap <= 0) continue;
        const nx = dx / d, ny = dy / d;
        const wa = a.fixed ? 0 : b.fixed ? 1 : 0.5, wb = b.fixed ? 0 : a.fixed ? 1 : 0.5;
        this.move(refs[i], -nx * overlap * wa, -ny * overlap * wa, a.mode);
        this.move(refs[j], nx * overlap * wb, ny * overlap * wb, b.mode);
      }
    }
  }
}

export function norm(x: number, y: number): { x: number; y: number } {
  const d = Math.hypot(x, y);
  return d > 0.0001 ? { x: x / d, y: y / d } : { x: 0, y: 0 };
}
export function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }

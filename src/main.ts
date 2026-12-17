// Starts the game and runs the menus (which are ordinary web page elements
// sitting on top of the game picture).

import * as Phaser from 'phaser';
import { cleanCode } from './net';
import { guestAskNext, hostLevelStarted, hostRoom, inviteLink, joinGame, leave, online } from './online';
import { PlayScene } from './play';
import { buyUpgrade, chooseBiome, chooseTier, earnLevel, earnMission, profile } from './profile';
import { BIOME_INFO, biomeOpen } from './sim/biomes';
import { BIOMES, cleanBiome } from './sim/level';
import { TIERS, cleanTier, highestTier, tierInfo } from './sim/tiers';
import { UPGRADES, UPGRADE_KEYS, nextCost } from './sim/upgrades';
import { LEVELS_PER_MISSION, Mission, levelLost, levelWon, newMission, resumeMission, saveMission, savedMission, session, starsFor, startLevel } from './session';
import { sfx, unlockAudio } from './sfx';
import { type HeroKind, noInput } from './sim/world';
import { UIScene } from './ui';

const $ = (id: string) => document.getElementById(id)!;
let game: Phaser.Game | null = null;

const dpr = () => Math.min(window.devicePixelRatio || 1, 2.5);

function fit() {
  if (!game) return;
  game.scale.setZoom(1 / dpr());
  game.scale.resize(window.innerWidth * dpr(), window.innerHeight * dpr());
}
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', () => setTimeout(fit, 250));

/** Show the game and (re)start its two layers for whatever level the session holds. */
function show() {
  unlockAudio();
  $('menu').hidden = true;
  $('end').hidden = true;
  closePause();
  $('net-msg').textContent = '';
  // Marks that the game itself is on screen: a phone held upright then sees the "turn sideways" card.
  document.body.classList.add('playing');
  if (!game) {
    game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      backgroundColor: '#2f6b3a',
      // Draw at the screen's real pixel count so shapes and text stay sharp on phones.
      scale: { mode: Phaser.Scale.NONE, width: window.innerWidth * dpr(), height: window.innerHeight * dpr(), zoom: 1 / dpr() },
      input: { activePointers: 4 },
      render: { antialias: true },
      scene: [PlayScene, UIScene],
    });
    // Handy for testing from the browser console and for automated checks.
    (window as unknown as Record<string, unknown>).__game = { session, game, online };
  } else {
    game.scene.start('play');
    game.scene.start('ui');
  }
}

const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.round(secs) % 60).padStart(2, '0')}`;
const starRow = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

/** What the big button on the end card does next. */
let next: () => void = () => {};

session.onEnd = (won) => {
  const w = session.world, m = session.mission;
  const guest = online.role === 'guest';
  (won ? sfx.win : sfx.lose)();
  document.body.classList.remove('playing');
  closePause();
  $('swap').hidden = true;
  // A guest's button only asks; the host's phone is the one that moves the game on.
  const ask = () => { guestAskNext(); $('end-text').textContent = 'Asking the host…'; };
  if (!won) {
    if (!guest) levelLost();
    $('end-title').textContent = 'Both ghosts!';
    $('end-text').textContent = `The ${cleanBiome(m.biome) === 'snow' ? 'snow drifts into new shapes' : cleanBiome(m.biome) === 'volcano' ? 'volcano rumbles into a new shape' : 'jungle rearranges itself'}. Try this level again with a new layout.`;
    $('again').textContent = 'Try again';
    next = guest ? ask : () => { startLevel(); show(); };
  } else {
    earlier = null; // a level has been won, so this mission is now the one worth keeping
    const stars = starsFor(w), level = m.index;
    const more = guest ? level < LEVELS_PER_MISSION : levelWon(stars);
    // Both players bank the gems and stars on their own phone.
    const tier = cleanTier(m.tier), openBefore = highestTier(profile.stars);
    const biomesBefore = BIOMES.filter((b) => biomeOpen(b, profile.stars));
    const gems = earnLevel(level, stars, w.gems, w.time, tier);
    let line = `${starRow(stars)}  ·  Time ${clock(w.time)} (target ${clock(w.level.par)})  ·  +${gems} 💎 (${w.gems} found, ${stars * tierInfo(tier).gemsPerStar} for stars)`;
    // Those stars may have opened a harder kind of mission.
    const openNow = highestTier(profile.stars);
    if (openNow > openBefore) line += `  ·  🔓 ${tierInfo(openNow).name} missions unlocked! Pick them on the menu.`;
    for (const b of BIOMES) if (biomeOpen(b, profile.stars) && !biomesBefore.includes(b)) line += `  ·  🔓 ${BIOME_INFO[b].icon} ${BIOME_INFO[b].name} unlocked! Pick it on the menu.`;
    if (more) {
      $('end-title').textContent = `Level ${level} cleared!`;
      $('end-text').textContent = line;
      $('again').textContent = `Level ${level + 1}`;
      next = guest ? ask : () => { startLevel(); show(); };
    } else {
      const total = m.stars.reduce((a, b) => a + b, 0) + (guest ? stars : 0);
      earnMission(total, tier, cleanBiome(m.biome));
      $('end-title').textContent = 'Mission complete!';
      $('end-text').textContent = `${line}  ·  ${total} of ${LEVELS_PER_MISSION * 3} stars this mission`;
      $('again').textContent = 'New mission';
      $('swap').hidden = guest;
      next = guest ? ask : () => { newMission(m.kind); show(); };
    }
  }
  $('end').hidden = false;
};

/** The menu offers to carry on a mission that was left part-way. */
function refreshMenu() {
  const m = savedMission();
  $('resume').hidden = !m;
  $('wallet').textContent = `💎 ${profile.gems}  ·  ★ ${profile.stars}`;
  if (m) $('resume').textContent = `Continue ${BIOME_INFO[cleanBiome(m.biome)].name} ${tierInfo(cleanTier(m.tier)).name} mission: Level ${m.index} of ${LEVELS_PER_MISSION} as the ${m.kind === 'trex' ? 'T-Rex' : 'Unicorn'}`;
  renderTiers();
}

/** The row of mission tiers on the menu: the chosen one is yellow, locked ones show the stars they need. */
function renderTiers() {
  // First the biomes, then the tiers, in one row.
  const places = $('biomes');
  places.textContent = '';
  for (const biome of BIOMES) {
    const info = BIOME_INFO[biome], ok = biomeOpen(biome, profile.stars), b = document.createElement('button');
    b.id = `biome-${biome}`;
    b.className = 'btn small' + (biome === profile.biome ? '' : ' alt');
    b.disabled = !ok;
    b.textContent = ok ? `${info.icon} ${info.name}` : `🔒 ${info.name} · ★ ${info.stars}`;
    b.addEventListener('click', () => { if (chooseBiome(biome)) renderTiers(); });
    places.append(b);
  }
  const box = $('tiers');
  box.textContent = '';
  const open = highestTier(profile.stars);
  TIERS.forEach((t, i) => {
    const tier = i + 1, b = document.createElement('button');
    b.id = `tier-${tier}`;
    b.className = 'btn small' + (tier === profile.tier ? '' : ' alt');
    b.disabled = tier > open;
    b.textContent = tier > open ? `🔒 ${t.name} · ★ ${t.stars}` : t.name;
    b.addEventListener('click', () => { if (chooseTier(tier)) renderTiers(); });
    box.append(b);
  });
  const t = tierInfo(profile.tier), next = TIERS[open];
  // One line under the buttons: what the choice means, then whatever opens next (soonest first).
  const coming = [
    ...BIOMES.filter((b) => !biomeOpen(b, profile.stars)).map((b) => ({ name: BIOME_INFO[b].name, stars: BIOME_INFO[b].stars })),
    ...(next ? [{ name: next.name, stars: next.stars }] : []),
  ].sort((p, q) => p.stars - q.stars)[0];
  $('tier-note').textContent = (profile.biome === 'snow' ? 'Snow: walls of ice only the horn can shatter. ' : profile.biome === 'volcano' ? 'Volcano: lava, and stone blocks only the T-Rex can shove over. ' : '')
    + (profile.tier === 1 ? 'The ordinary mission.' : `More enemies, a tougher boss, and ${t.gemsPerStar} gems a star instead of ${TIERS[0].gemsPerStar}.`)
    + (coming ? ` ${coming.name} opens at ★ ${coming.stars} (you have ${profile.stars}).` : '');
}

function toMenu(message = '') {
  leave();
  document.body.classList.remove('playing');
  $('end').hidden = true;
  closePause();
  $('net-msg').textContent = message;
  refreshMenu();
  $('menu').hidden = false;
  game?.scene.stop('play'); game?.scene.stop('ui');
}

// ---- Pausing, and going back to the menu part-way ----

/**
 * The mission that was saved before an animal button (or Join) was tapped.
 * A mission still on its first level is worth nothing yet, so leaving it puts
 * this one back: tapping an animal by accident never costs a mission in progress.
 */
let earlier: Mission | null = null;

/** Leaving to the menu: keep the earlier mission if the new one never got past Level 1. */
function quitToMenu() {
  const m = session.mission;
  if (earlier && m.index === 1 && !m.stars.length) { session.mission = earlier; saveMission(); }
  earlier = null;
  toMenu();
}

function openPause() {
  if (!document.body.classList.contains('playing') || !$('paused').hidden) return;
  const m = session.mission, friend = online.role === 'guest' || online.linked;
  session.paused = true;
  session.input = noInput(); // let go of the stick and buttons, so the animal stands still
  const keep = earlier && m.index === 1 && !m.stars.length
    ? `Quitting now keeps your earlier mission (Level ${earlier.index} of ${LEVELS_PER_MISSION} as the ${earlier.kind === 'trex' ? 'T-Rex' : 'Unicorn'}) to continue from the menu.`
    : `Your mission is saved. Continue it from the menu; this level (${m.index} of ${LEVELS_PER_MISSION}) starts again from the beginning.`;
  $('paused-text').textContent = (friend ? 'The game keeps going for your friend while this is open. ' : '') + keep
    + (online.role === 'host' && online.linked ? ' Quitting ends the game for your friend too.' : '')
    + (online.role === 'guest' ? ' Your friend carries on with the computer.' : '');
  $('paused').hidden = false;
}
function closePause() { session.paused = false; $('paused').hidden = true; }

// Pause answers the finger the moment it touches the button. Waiting for a "click" is not
// enough: phones send no click for a tap made while another finger is on the screen,
// and the other thumb is usually still on the stick. (The click stays for keyboards.)
$('pause').addEventListener('pointerdown', openPause);
$('pause').addEventListener('click', openPause);
$('keep-playing').addEventListener('click', closePause);
$('quit').addEventListener('click', quitToMenu);
// Escape opens and closes the pause card on a keyboard.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('paused').hidden) openPause(); else closePause();
});

// ---- Upgrades and records ----

/** Draw the upgrade shop: one column for each animal, one row for each upgrade. */
function renderShop() {
  $('shop-gems').textContent = `You have 💎 ${profile.gems}. Gems come from beaten enemies and from stars.`;
  for (const kind of ['trex', 'unicorn'] as HeroKind[]) {
    const box = $(`tree-${kind}`);
    box.textContent = '';
    const title = document.createElement('h3');
    title.textContent = kind === 'trex' ? '🦖 T-Rex' : '🦄 Unicorn';
    box.append(title);
    for (const key of UPGRADE_KEYS) {
      const info = UPGRADES[kind][key], have = profile.ups[kind][key], cost = nextCost(kind, key, have);
      const row = document.createElement('div');
      row.className = 'up';
      const what = document.createElement('div');
      what.className = 'what';
      const name = document.createElement('b');
      name.textContent = info.name;
      const pips = document.createElement('span');
      pips.className = 'pips';
      pips.textContent = ' ' + '●'.repeat(have) + '○'.repeat(info.costs.length - have);
      what.append(name, pips, document.createElement('br'), info.does);
      const buy = document.createElement('button');
      buy.className = 'btn small';
      buy.id = `buy-${kind}-${key}`;
      buy.textContent = cost === null ? 'Full' : `💎 ${cost}`;
      buy.disabled = cost === null || profile.gems < cost;
      buy.addEventListener('click', () => { if (buyUpgrade(kind, key)) { unlockAudio(); sfx.egg(); renderShop(); refreshMenu(); } });
      row.append(what, buy);
      box.append(row);
    }
  }
}

function renderRecords() {
  const body = $('records-body');
  body.textContent = '';
  const table = document.createElement('table');
  const line = (label: string, value: string) => {
    const tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td');
    a.textContent = label; b.textContent = value; b.style.fontWeight = '800';
    tr.append(a, b); table.append(tr);
  };
  line('Stars earned', `★ ${profile.stars}`);
  line('Gems in the bank', `💎 ${profile.gems}`);
  line('Levels cleared', String(profile.levelsWon));
  line('Missions finished', String(profile.missionsWon));
  TIERS.forEach((t, i) => {
    const best = profile.bestByTier[i], locked = i + 1 > highestTier(profile.stars);
    line(`Best ${t.name} mission`, best ? `${best} of ${LEVELS_PER_MISSION * 3} stars` : locked ? `🔒 opens at ★ ${t.stars}` : 'not yet');
  });
  // Snow keeps its own bests, shown once Snow is open.
  if (!biomeOpen('snow', profile.stars)) line('Snow missions', `🔒 open at ★ ${BIOME_INFO.snow.stars}`);
  else TIERS.forEach((t, i) => {
    if (i + 1 <= highestTier(profile.stars)) line(`Best Snow ${t.name} mission`, profile.bestSnow[i] ? `${profile.bestSnow[i]} of ${LEVELS_PER_MISSION * 3} stars` : 'not yet');
  });
  if (!biomeOpen('volcano', profile.stars)) line('Volcano missions', `🔒 open at ★ ${BIOME_INFO.volcano.stars}`);
  else TIERS.forEach((t, i) => {
    if (i + 1 <= highestTier(profile.stars)) line(`Best Volcano ${t.name} mission`, profile.bestVolcano[i] ? `${profile.bestVolcano[i]} of ${LEVELS_PER_MISSION * 3} stars` : 'not yet');
  });
  profile.bestTimes.forEach((t, i) => line(`Fastest Level ${i + 1}`, t ? clock(t) : 'not yet'));
  body.append(table);
}

$('open-shop').addEventListener('click', () => { renderShop(); $('shop').hidden = false; });
$('shop-close').addEventListener('click', () => { $('shop').hidden = true; });
$('open-records').addEventListener('click', () => { renderRecords(); $('records').hidden = false; });
$('records-close').addEventListener('click', () => { $('records').hidden = true; });

// ---- Playing with a friend ----

const friendBox = $('with-friend') as HTMLInputElement;
const codeBox = $('join-code') as HTMLInputElement;
let chipNote = ''; // a short message that replaces the status for a moment ("Link copied")

/** The little box at the bottom of the game screen: room code, who is connected, and the invite button. */
function refreshChip() {
  const playing = $('menu').hidden;
  $('net-chip').hidden = online.role === 'none' || !playing;
  $('net-text').textContent = chipNote || `Room ${online.code} · ${online.status}`;
  $('invite').hidden = online.role !== 'host' || online.linked;
  // A guest still on the menu sees how the connection is going there.
  if (online.role === 'guest' && !playing) $('net-msg').textContent = `Room ${online.code}: ${online.status}`;
}
online.onChange = refreshChip;
online.onLevel = () => { saveMission(); show(); refreshChip(); };
online.onClosed = (why) => toMenu(why);
online.onGuestNext = () => { if (!$('end').hidden) next(); };
session.onLevelStart = hostLevelStarted;

$('invite').addEventListener('click', async () => {
  const url = inviteLink();
  try {
    if (navigator.share) await navigator.share({ title: 'T-Rex and Unicorn', text: `Join my game! Room code ${online.code}`, url });
    else { await navigator.clipboard.writeText(url); chipNote = 'Invite link copied'; }
  } catch { chipNote = `Tell your friend the code: ${online.code}`; }
  refreshChip();
  setTimeout(() => { chipNote = ''; refreshChip(); }, 2500);
});

$('join').addEventListener('click', () => {
  const code = cleanCode(codeBox.value);
  if (code.length < 5) { $('net-msg').textContent = 'Type the 5-letter room code your friend sees on their screen.'; return; }
  unlockAudio();
  earlier = savedMission();
  joinGame(code);
});

// For testing: add ?seed=12&level=4 to the address and the animal buttons start that exact level
// (&tier=3 for the hardest tier and &biome=snow for Snow, whether or not they have been unlocked).
const q = new URLSearchParams(location.search);
session.auto = q.get('auto') === '1';
const pick = (kind: HeroKind) => {
  earlier = savedMission();
  if (friendBox.checked) hostRoom(); else leave();
  newMission(kind,
    q.has('seed') || q.has('level') ? Number(q.get('seed')) || 1 : undefined,
    Math.min(LEVELS_PER_MISSION, Math.max(1, Number(q.get('level')) || 1)),
    q.has('tier') ? cleanTier(q.get('tier')) : undefined,
    q.has('biome') ? cleanBiome(q.get('biome')) : undefined);
  show();
  refreshChip();
};
$('pick-trex').addEventListener('click', () => pick('trex'));
$('pick-unicorn').addEventListener('click', () => pick('unicorn'));
$('resume').addEventListener('click', () => {
  const m = savedMission();
  if (!m) return;
  earlier = null;
  if (friendBox.checked) hostRoom(); else leave();
  resumeMission(m); show(); refreshChip();
});
$('again').addEventListener('click', () => next());
$('swap').addEventListener('click', () => { newMission(session.mission.kind === 'trex' ? 'unicorn' : 'trex'); show(); });
$('to-menu').addEventListener('click', quitToMenu);
refreshMenu();

// An invite link carries the room code: fill it in so one tap joins.
if (q.has('join')) {
  codeBox.value = cleanCode(q.get('join') || '');
  $('net-msg').textContent = `You have been invited to room ${codeBox.value}. Tap Join.`;
  $('join').classList.remove('alt');
}
// The test build inside Claude cannot make phone-to-phone connections, so the option is hidden there.
if (import.meta.env.MODE === 'artifact') $('friend').hidden = true;

// Stop the page itself from scrolling, zooming or showing menus while playing.
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest('.scroll')) e.preventDefault(); }, { passive: false });

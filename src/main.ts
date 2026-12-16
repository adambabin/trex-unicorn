// Starts the game and runs the menus (which are ordinary web page elements
// sitting on top of the game picture).

import * as Phaser from 'phaser';
import { PlayScene } from './play';
import { LEVELS_PER_MISSION, levelWon, newMission, resumeMission, savedMission, session, starsFor, startLevel } from './session';
import { sfx, unlockAudio } from './sfx';
import type { HeroKind } from './sim/world';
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
    (window as unknown as Record<string, unknown>).__game = { session, game };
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
  (won ? sfx.win : sfx.lose)();
  $('swap').hidden = true;
  if (!won) {
    $('end-title').textContent = 'Both down!';
    $('end-text').textContent = 'Stick together and try this level again.';
    $('again').textContent = 'Try again';
    next = () => { startLevel(); show(); };
  } else {
    const stars = starsFor(w), level = m.index;
    const more = levelWon(stars);
    const line = `${starRow(stars)}  ·  Time ${clock(w.time)} (target ${clock(w.level.par)})`;
    if (more) {
      $('end-title').textContent = `Level ${level} cleared!`;
      $('end-text').textContent = line;
      $('again').textContent = `Level ${level + 1}`;
      next = () => { startLevel(); show(); };
    } else {
      const total = m.stars.reduce((a, b) => a + b, 0);
      $('end-title').textContent = 'Mission complete!';
      $('end-text').textContent = `${line}  ·  ${total} of ${LEVELS_PER_MISSION * 3} stars this mission`;
      $('again').textContent = 'New mission';
      $('swap').hidden = false;
      next = () => { newMission(m.kind); show(); };
    }
  }
  $('end').hidden = false;
};

/** The menu offers to carry on a mission that was left part-way. */
function refreshMenu() {
  const m = savedMission();
  $('resume').hidden = !m;
  if (m) $('resume').textContent = `Continue mission: Level ${m.index} of ${LEVELS_PER_MISSION} as the ${m.kind === 'trex' ? 'T-Rex' : 'Unicorn'}`;
}

// For testing: add ?seed=12&level=4 to the address and the animal buttons start that exact level.
const q = new URLSearchParams(location.search);
session.auto = q.get('auto') === '1';
const pick = (kind: HeroKind) => {
  if (q.has('seed') || q.has('level')) newMission(kind, Number(q.get('seed')) || 1, Math.min(LEVELS_PER_MISSION, Math.max(1, Number(q.get('level')) || 1)));
  else newMission(kind);
  show();
};
$('pick-trex').addEventListener('click', () => pick('trex'));
$('pick-unicorn').addEventListener('click', () => pick('unicorn'));
$('resume').addEventListener('click', () => { const m = savedMission(); if (m) { resumeMission(m); show(); } });
$('again').addEventListener('click', () => next());
$('swap').addEventListener('click', () => { newMission(session.mission.kind === 'trex' ? 'unicorn' : 'trex'); show(); });
$('to-menu').addEventListener('click', () => { $('end').hidden = true; refreshMenu(); $('menu').hidden = false; game?.scene.stop('play'); game?.scene.stop('ui'); });
refreshMenu();

// Stop the page itself from scrolling, zooming or showing menus while playing.
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest('.scroll')) e.preventDefault(); }, { passive: false });

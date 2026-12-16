// Starts the game and runs the menus (which are ordinary web page elements
// sitting on top of the game picture).

import * as Phaser from 'phaser';
import { PlayScene } from './play';
import { newRound, session } from './session';
import { sfx, unlockAudio } from './sfx';
import type { HeroKind } from './sim/world';
import { UIScene } from './ui';

const $ = (id: string) => document.getElementById(id)!;
let game: Phaser.Game | null = null;
let lastKind: HeroKind = 'trex';

const dpr = () => Math.min(window.devicePixelRatio || 1, 2.5);

function fit() {
  if (!game) return;
  game.scale.setZoom(1 / dpr());
  game.scale.resize(window.innerWidth * dpr(), window.innerHeight * dpr());
}
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', () => setTimeout(fit, 250));

function start(kind: HeroKind) {
  unlockAudio();
  lastKind = kind;
  newRound(kind);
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

session.onEnd = (won) => {
  const w = session.world;
  (won ? sfx.win : sfx.lose)();
  $('end-title').textContent = won ? 'Room cleared!' : 'Both down!';
  const secs = Math.round(w.time);
  const lost = w.heroes.reduce((n, h) => n + (3 - h.lives), 0);
  $('end-text').textContent = won
    ? `Time ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} · lives lost: ${lost}`
    : `${w.enemies.length} enemies were left. Try sticking together.`;
  $('end').hidden = false;
};

$('pick-trex').addEventListener('click', () => start('trex'));
$('pick-unicorn').addEventListener('click', () => start('unicorn'));
$('again').addEventListener('click', () => start(lastKind));
$('swap').addEventListener('click', () => start(lastKind === 'trex' ? 'unicorn' : 'trex'));
$('to-menu').addEventListener('click', () => { $('end').hidden = true; $('menu').hidden = false; });

// Stop the page itself from scrolling, zooming or showing menus while playing.
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest('.scroll')) e.preventDefault(); }, { passive: false });

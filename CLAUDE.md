# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**T-Rex and Unicorn**: a two-player online co-op dungeon crawler for phones (landscape, touch). One player is the T-Rex (strong, slow), the other the Unicorn (fast, flies). `PLAN.md` is the agreed design and build order; read it before adding features. The game is part-way through **step 4 of the build order**: a mission of five generated jungle levels (locks, fight rooms, objectives, a boss), played with a friend online or solo with a computer partner, with the ghost helper and rescue shrine for running out of hearts. Gems from beaten enemies and stars buy upgrades that are saved on the phone. There are no accounts yet.

The owner is not a programmer. Explain changes in plain language, keep code comments readable by a beginner, and verify behaviour yourself rather than asking them to debug. Keep this file, `PLAN.md` and the README true in the same commit as any change that affects them.

Work is tracked in the Notion database "T-Rex and Unicorn Game Backlog" (Kanban by Status). When finishing a ticket, move it to **Pending testing**, not Closed; the owner closes tickets after testing.

## Commands

```bash
npm install
npm run dev        # dev server with hot reload
npm test           # vitest: rules and computer-partner tests (no browser needed)
npx vitest run -t "comes when called"   # one test by name
npm run build      # type-check, then build the site to dist/ (GitHub Pages)
npm run artifact   # type-check, then build one self-contained dist-artifact/index.html
npm run preview    # serve dist/ at http://localhost:4173
npm run peerserver # local PeerJS server for testing online play (see below)
```

There is no linter. `.github/workflows/deploy.yml` runs the tests, builds and publishes to GitHub Pages on every push to `main`.

`npm run artifact` exists so a build can be published as a Claude Artifact for the owner to try solo play on their phone before anything is merged. WebRTC is blocked inside artifacts, so online play can only be tried on the live site.

## Architecture

The split that matters: **`src/sim/` is the game rules and knows nothing about the screen.** Everything else draws it or feeds it input. Keep it that way: the tests run the rules headless, and in online play the host's phone will run this same code and send results to the guest.

- `src/sim/level.ts`: the level generator. `generateLevel(seed, index)` lays 5 to 8 rooms (15 by 11 squares each, from the `JUNGLE_ROOMS` text templates) on a 4 by 3 grid, joins them with doorways, puts a lock on each doorway (boulders, vines, a moat with a crystal, or a pair of pressure plates), places the objective and spends an enemy budget from the `LEVELS` table. `checkLevel` then proves the pair can finish and neither animal can alone; a level that fails is thrown away and the next attempt is tried. Its only randomness is `makeRng(seed)`, so the same seed always gives the same level.
- `src/sim/world.ts`: the `World` class, built from a `Level`. `step(dt, inputs)` advances one tick from two `Input` objects (move vector plus held attack/special/ping/team). Holds the live map (`tiles`), heroes, enemies, which locks are open, fight-room state (`arenas`), and an `events` list (hits, cracks, splashes) that the screen layer reads and clears each frame for effects and sound. All balance numbers live in `TUNE` at the top. No `Math.random` in `src/sim/`: levels and fights must replay identically on both phones.
- `src/sim/bot.ts`: `botInput(world, heroIndex)` returns an `Input` for the computer partner. It picks an enemy its animal is good against, otherwise does its animal's job at something nearby (crystal, boulders, vines, plates, beacons, eggs), otherwise follows the player. As a ghost it spooks what its partner is fighting and haunts obstacles; with a ghost partner it heads for the shrine. It only works in or next to the player's room. The `hunt` option makes it explore on its own and walk up to things that need the other animal; the tests use it for a stand-in "player".
- `src/sim/sync.ts`: online play as plain data, no network. `HostSync` turns the host's `World` into a snapshot about 15 times a second (sleeping enemies, the map and object states are only sent when they change). `GuestSync.step` runs the ordinary rules on the guest's phone as a best guess and then puts every outcome back (damage, deaths, doors, eggs), so only the host decides those; `GuestSync.apply` takes in a snapshot. The one thing the guest decides is where its own animal stands, sent in a `Report` about 30 times a second, so it answers the thumb stick instantly. An "epoch" number per animal goes up whenever the host knocks it out, brings it back or overrules its position; reports about an older epoch are ignored. `tests/sync.test.ts` runs a host and a guest world against each other with artificial lag.
- `src/net.ts`: PeerJS wrapper ported from the owner's Shanghai game (`openRoom` for the host, `joinRoom` for the guest, pings, automatic redial). The room code maps to a fixed peer id prefix. `ICE_SERVERS` lists the relays: the family's Metered account first (shared with Shanghai), PeerJS's free relay as fallback.
- `src/online.ts`: glue between the two. The host always plays a normal game; `hostRemoteInput` returns the friend's controls when one is connected and `null` otherwise, in which case `play.ts` uses the computer partner, so joining, dropping out and rejoining all happen mid-level. Messages: `hello` (with the guest's upgrades), `start` (seed, level, who is which animal, both loadouts), `s` (snapshot), `i` (guest report), `next` (guest pressed the end-card button), `bye`.
- `src/play.ts`: Phaser scene that calls `world.step` in fixed 1/60 s slices, then draws. It times frames with `performance.now()` because Phaser's own delta is smoothed and runs short on slow frames. The fixed parts of the map are painted once in blocks and blocks off screen are hidden; things that change (bridges, boulders, vines, gates) are redrawn each frame for the squares in view. Effects (particles, rings, floating words) live here, driven by `world.events`.
- `src/ui.ts`: second Phaser scene on top: hearts, hint text, the small map of visited rooms, edge-of-screen arrows, the thumb stick and buttons, and the keyboard. Writes into `session.input`.
- `src/draw.ts`: every creature and object, drawn from shapes with Phaser Graphics each frame. **There are no image or sound files**, by design; `src/sfx.ts` synthesises sound with WebAudio. The one exception is the site icon in `public/` (tab icon and phone Home Screen icon, which phones only accept as files): `public/icon.svg` is the drawing, and the PNGs and `manifest.webmanifest` next to it are made from it. If you change the drawing, render the PNGs again (180, 192, 512 and 32 pixels square, for example with Playwright).
- `src/session.ts`: the current `World`, the mission (seed, level 1 to 5, stars), which animal the player is, and the live input, shared by the two scenes. The mission is saved in `localStorage` so the menu can offer to continue it.
- `src/sim/upgrades.ts`: the list of upgrades (three slots per animal: `hearts`, `special`, `attack`), their gem prices, and `cleanLoadout` for values that arrive from storage or another phone. `new World(level, [trexLoadout, unicornLoadout])` applies them; `world.gems` counts gems dropped this level.
- `src/profile.ts`: what the player owns (gems, stars, upgrades, records), one object in `localStorage`. `earnLevel` banks a finished level; `buyUpgrade` spends gems. This object is what accounts will later back up.
- `src/main.ts` + `index.html`: menus are plain HTML on top of the canvas, including the Upgrades and Records screens. They must fit both ways round on a phone (sizes use `vmin`, not `vh`). `body.playing` is set while the game itself is on screen; only then does a phone held upright get the full-screen `#rotate` card. `play.ts` pauses the level while upright unless a friend is connected (a guest's or a linked host's game keeps running), and the room chip sits above the card so a host can still send the invite.

Rules that make the two animals need each other (all in `world.ts`): the horn does nothing to a beetle until a Stomp cracks its shell; Chomp cannot reach a wasp until the horn grounds it; only flight crosses water; only Stomp breaks boulders; only Chomp chews vines; only the T-Rex is heavy enough for the wide plate and only the Unicorn can reach the island one. `tests/level.test.ts` runs the checker over 300 generated levels; `tests/play.test.ts` has two bots finish whole missions, checks that one animal alone cannot, and plays levels as a stand-in player with the ordinary follow-along partner.

Combat feel (all in `world.ts`, numbers in `TUNE`): an enemy's bite hits any hero whose centre is inside `beetle.reach` / `plant.biteRadius`, and `play.ts` draws that exact circle with a countdown fill, so keep the two in step. `damage()` cancels a non-boss enemy's wind-up ("stagger") unless its `staggerRest` timer is still running, and does not knock back an enemy that is winding up. Every `TUNE.heartEvery`th beaten enemy adds to `world.hearts`, which hurt heroes pick up. `tests/combat.test.ts` covers these.

Together moves (`Input.team`, `TUNE.team`, in `world.ts`): `together()` is true while both heroes are alive and within `TUNE.team.range`. A fresh press then starts the T-Rex's Ram (`hero.dash`, handled by `updateRam`) or the Unicorn's Shield (`hero.shield` blue hearts that `hurtHero` spends first). The button is edge-triggered (`hero.teamHeld`), so holding it does not repeat.

Out of hearts (hero `state: 'ghost'`, in `world.ts`): there are no lives. An animal that loses all its hearts is a ghost for `TUNE.ghostTime` seconds (counted down in `hero.respawn`), then `bringBack` puts it beside its partner with full hearts, but only while the partner is alive. A ghost moves in flying mode, cannot be hurt, counts as weight on plates, spooks enemies with its attack button (`Enemy.spook` seconds; `shelled()` and `isAirborne()` treat a spooked enemy as unprotected, and it takes extra damage) and haunts with its special button (hold still for `TUNE.ghost.hauntTime` beside its animal's kind of obstacle). `level.shrine` is the rescue spot, placed last in the generator so it does not disturb anything else; `updateShrine` brings the ghost back early, any number of times. The computer partner only walks to it when that beats waiting. The level is lost only when both are ghosts, and `levelLost()` in `session.ts` bumps `mission.retry`, which `generateLevel` takes as `variant` to give a new layout with the same objective. Any rule that teleports a hero must bump `hero.warp`, or the online guest will not accept the new position. `tests/ghost.test.ts` covers all of this, including a living animal and a ghost finishing whole levels.

## Testing online play

The cloud containers cannot reach the public PeerJS server or the Metered relay, so real cross-network play can only be checked on real devices (for example one phone on mobile data with Wi-Fi off). What can be checked here: `npm run peerserver` starts a local PeerJS server, and adding `?peerserver=127.0.0.1:9000` to the address makes the game use it. Open two Playwright browser contexts, tick `#with-friend` and pick an animal in one, read the code from `window.__game.online.code`, and open `?peerserver=...&join=CODE` in the other and click `#join`. `&auto=1` works on both sides. The Claude Artifact build hides the friend option, because WebRTC is blocked there.

## Testing in a cloud session

Playwright and Chromium are preinstalled. Build, run `npx vite preview --port 4173 --host 127.0.0.1`, and open it with a phone-landscape viewport (844x390, `hasTouch: true`). `window.__game.session.world` is the live rules state, so a script can read positions or rig a situation. Add `?seed=12&level=4` to the address to make the animal buttons start that exact level, and `&auto=1` to have the computer play both animals (handy for watching a whole level in a script). Real multi-touch needs CDP `Input.dispatchTouchEvent`; Playwright's `tap` is single-finger. Headless Chromium renders in software and reports low frame rates at 2x pixel density; that is not a real-phone measurement.

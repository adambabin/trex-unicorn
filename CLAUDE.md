# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**T-Rex and Unicorn**: a two-player online co-op dungeon crawler for phones (landscape, touch). One player is the T-Rex (strong, slow), the other the Unicorn (fast, flies). `PLAN.md` is the agreed design and build order; read it before adding features. The game is at **step 1 of the build order**: one hand-built jungle room, both animals, touch controls, three enemies and a computer partner. There is no level generator, online play, accounts or progression yet.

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
```

There is no linter. `.github/workflows/deploy.yml` runs the tests, builds and publishes to GitHub Pages on every push to `main`.

`npm run artifact` exists so a build can be published as a Claude Artifact for the owner to try on their phone before anything is merged. WebRTC is blocked inside artifacts, so that route stops being useful once online play exists.

## Architecture

The split that matters: **`src/sim/` is the game rules and knows nothing about the screen.** Everything else draws it or feeds it input. Keep it that way: the tests run the rules headless, and in online play the host's phone will run this same code and send results to the guest.

- `src/sim/world.ts`: the `World` class. `step(dt, inputs)` advances one tick from two `Input` objects (move vector plus held attack/special/ping). Holds the room map (`ROOM`, an array of strings, one character per square), heroes, enemies, and an `events` list (hits, cracks, splashes) that the screen layer reads and clears each frame for effects and sound. All balance numbers live in `TUNE` at the top. No `Math.random` in here: levels and fights must replay identically on both phones.
- `src/sim/bot.ts`: `botInput(world, heroIndex)` returns an `Input` for the computer partner. It picks an enemy its animal is good against, otherwise does its job at a lock (unicorn: crystal, T-Rex: boulders), otherwise follows the player. The `hunt` option is for tests where both animals are bots.
- `src/play.ts`: Phaser scene that calls `world.step` in fixed 1/60 s slices, then draws. Effects (particles, rings, floating words) live here, driven by `world.events`.
- `src/ui.ts`: second Phaser scene on top: hearts, hint text, the thumb stick and buttons, and the keyboard. Writes into `session.input`.
- `src/draw.ts`: every creature and object, drawn from shapes with Phaser Graphics each frame. **There are no image or sound files**, by design; `src/sfx.ts` synthesises sound with WebAudio.
- `src/session.ts`: the current `World`, which animal the player is, and the live input, shared by the two scenes.
- `src/main.ts` + `index.html`: menus are plain HTML on top of the canvas.

Rules that make the two animals need each other (all in `world.ts`): the horn does nothing to a beetle until a Stomp cracks its shell; Chomp cannot reach a wasp until the horn grounds it; only flight crosses water; only Stomp breaks boulders. `tests/room.test.ts` asserts that neither animal can finish the room alone and that two bots can.

## Testing in a cloud session

Playwright and Chromium are preinstalled. Build, run `npx vite preview --port 4173 --host 127.0.0.1`, and open it with a phone-landscape viewport (844x390, `hasTouch: true`). `window.__game.session.world` is the live rules state, so a script can read positions or rig a situation (for example empty `world.enemies` to see the win screen). Real multi-touch needs CDP `Input.dispatchTouchEvent`; Playwright's `tap` is single-finger. Headless Chromium renders in software and reports low frame rates at 2x pixel density; that is not a real-phone measurement.

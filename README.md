# T-Rex and Unicorn

A two-player co-op game for phones. One player is the T-Rex, the other is the Unicorn, and each can do things the other cannot.

This is the second test build: a full mission of five jungle levels that are different every time, with the computer playing your partner. Playing with a friend online comes next. The full design is in [PLAN.md](PLAN.md).

Play it at https://adambabin.github.io/trex-unicorn/

## How to play

Hold your phone sideways. Pick an animal. Each level tells you its job at the top of the screen: defeat every enemy, find the lost eggs, light the beacons, or (on Level 5) beat the Beetle King. When the job is done the way out opens; both animals stand on the glowing pad to finish.

| | T-Rex | Unicorn |
|---|---|---|
| Attack | **CHOMP**: a heavy bite up close | **JAB**: a fast poke in a line |
| Special | **STOMP**: cracks beetle shells, smashes boulders, wakes stone drums | **FLY** (hold): crosses water, reaches islands, lands with a dive |
| Also | chews through vine walls, heavy enough for the wide stone plate | jabs crystals to drop bridges, lights lanterns |
| Can't | reach wasps in the air, cross water | hurt a beetle before its shell is cracked |

- Left thumb moves. Right thumb uses the buttons. **COME** calls your partner to you.
- Keyboard: WASD or arrows to move, J or Space to attack, K or Shift for the special, L to call your partner.
- Each animal has 3 lives per level. Lose all your hearts and you come back beside your partner after 3 seconds. Out of lives: you sit out for 10 seconds. If both are out at once, the level starts again.
- Some rooms are ambushes: once you are both inside, the doors shut until everything in there is beaten.
- The little map under your hearts shows the rooms you have visited. A gold arrow points to the way out once it opens.
- Up to three stars per level: one for finishing, one if nobody ran out of lives, one for beating the target time.
- Leave part-way and the menu offers to continue the mission from the level you were on.

## For development

```bash
npm install
npm run dev     # play locally
npm test        # run the tests
npm run build   # build the site
```

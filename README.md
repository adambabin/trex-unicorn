# T-Rex and Unicorn

A two-player co-op game for phones. One player is the T-Rex, the other is the Unicorn, and each can do things the other cannot.

This is the first test build: one jungle room, with the computer playing your partner. The full design is in [PLAN.md](PLAN.md).

## How to play

Hold your phone sideways. Pick an animal. Defeat every enemy in the room.

| | T-Rex | Unicorn |
|---|---|---|
| Attack | **CHOMP**: a heavy bite up close | **JAB**: a fast poke in a line |
| Special | **STOMP**: cracks beetle shells, smashes boulders | **FLY** (hold): crosses the river, lands with a dive |
| Can't | reach wasps in the air, cross water | hurt a beetle before its shell is cracked |

- Left thumb moves. Right thumb uses the buttons. **COME** calls your partner to you.
- Keyboard: WASD or arrows to move, J or Space to attack, K or Shift for the special, L to call your partner.
- Each animal has 3 lives. Lose all your hearts and you come back beside your partner after 3 seconds.

## For development

```bash
npm install
npm run dev     # play locally
npm test        # run the tests
npm run build   # build the site
```

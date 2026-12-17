# T-Rex and Unicorn: game plan

A two-player online co-op dungeon crawler for phones. One player is the T-Rex (strong, slow, chomps), the other is the Unicorn (fast, flies, pierces). Levels are generated fresh every time inside fixed rules, grouped into five-level missions that get harder and end in a finale.

## Where things stand, and what is next

**Starting a new session? Read this section, then `CLAUDE.md`.** Ask "what's next" and pick from the list below. Keep this section true in the same commit as any change that finishes, starts or adds a job. Finished work also gets a ticket in the Notion backlog ("T-Rex and Unicorn Game Backlog"), left in Pending testing.

**Built and live** (https://adambabin.github.io/trex-unicorn/), all waiting for play-testing on real phones:
- Steps 1 to 3: the two animals, generated five-level missions, online co-op by room code, solo play with a computer partner.
- Step 4 except accounts: ghost and rescue shrine, gems and upgrades, records, the combat pass, the together moves (RAM and SHIELD), boss relics, star tiers (Explorer, Brave, Legend).
- Step 5 so far: the Snow biome with its own rooms, look, ice-wall lock, enemies (snow crab, ice bat, yeti cub), boss (the Yeti) and hazards (slippery ice, wind that stops flight). Snow is complete apart from play-testing. The Volcano biome (opens at 25 stars) with its own rooms, lava look, stone-block lock, enemies (rock golem, fire wisp, magma slug), boss (the Lava Serpent) and hazards (fire vents, falling rocks). The Volcano is complete apart from play-testing. A Pause button with Save and quit (which keeps the earlier mission if an animal was tapped by mistake), and a check that both online players move on to the next level together. A full safety net of tests (`npm run check`).

**Next up.** Jobs marked *(side by side)* touch separate parts of the code, so two sessions can do them at the same time. Jobs marked *(rules)* all change `src/sim/world.ts` and `src/sim/level.ts`: do one of those at a time, or expect to merge by hand.

1. **Play-test feedback** (owner). Nothing has been tried on real phones or over a real connection. Every balance number is a first guess. Feedback becomes tickets.
2. **Volcano vines** *(side by side, `src/draw.ts`)*: small: the Volcano's vines still look like jungle vines.
3. **Accounts** *(side by side)*: back up `profile` (one small object, `src/profile.ts`) with Firebase and link Google. Blocked until the owner creates or points to a Firebase project.
4. **Tutorial level** *(side by side, mostly `src/ui.ts` and `src/main.ts`)*: a short first-time walkthrough of the two animals' jobs.
5. **Menu tidy-up** *(side by side, `index.html` and `src/main.ts`)*: on a small phone held sideways the menu needs scrolling to reach the friend box; difficulty settings would also live here.
6. **Balance pass** *(rules, numbers only)*: upgrade prices, star thresholds, enemy wind-ups, tier multipliers, once there is play-test feedback.
7. **Smaller ideas not built**: wind that also pins ice bats low, cubs that roll further on ice, scaling enemies to the pair's upgrades, "defend the shrine", more room layouts per biome, the daily mission, the Cloudflare relay (on hold, in the backlog).
8. **iPhone app** (step 6): after the three biomes.

Each session works on its own branch and asks the owner before opening a pull request. Main changes often, so fetch and merge `origin/main` before starting and again before merging.

## 1. Decisions made so far

| Topic | Decision |
|---|---|
| Devices | Phones first, both players. Landscape, touch controls. Keyboard and gamepad also work. |
| View | Angled top-down (Zelda/Hades style). Unicorn "flight" is gliding over pits, water and low walls. No platform jumping. |
| Art | Everything drawn in code as smooth cartoon shapes with animation. No art files, no licences. |
| Length | A mission is 5 levels, about 4-5 minutes each, 20-25 minutes total. Progress saves after each level. |
| Out of hearts | The fallen player becomes a ghost helper for 15 seconds, then comes back beside the partner, as long as the partner is still alive. The shrine brings them back sooner. Both down means retry the level. |
| Mix | Combat-led: about 60% fighting, 40% teamwork obstacles. |
| Progression | Missions earn stars and gems that unlock moves, upgrades, biomes and harder tiers. |
| Solo | A proper computer partner you can direct, good enough to be a real way to play. |
| Accounts | Play instantly with progress saved on the device. Link Google later to back up and sync. |
| Joining | Invite link or room code, as in Shanghai. No friends list, no strangers. |
| Communication | Pings and emotes. No voice chat. |
| First biomes | Jungle, Snow, Volcano. Desert later. |
| Hosting | GitHub Pages first. iPhone app later by wrapping the same game. |

## 2. What the research says

### The games you named

- **Fireboy and Watergirl** (the water/fire game). Each character can cross one hazard and dies in the other, and that single difference drives every puzzle. Its designer built the puzzle mechanics first and the characters second. Players take turns holding something for each other (a lever, a plate), so each has a moment of responsibility.
  Take: one clear "only I can do this" rule per character. Do not take: the fire/water theme, side-view platforming or its level layouts.
- **It Takes Two**. Hazelight designs abilities first and builds levels around them, looks for mechanics that "communicate with each other", and tests until talking to your partner feels essential. Each chapter introduces a new pair of abilities.
  Take: new paired mechanics per biome, so each biome plays differently. Do not take: its characters, story or set pieces.

### Other co-op lessons

- **The tagalong trap** (Game Developer essays): if both characters can do the same things, players split up to be efficient and stop cooperating, or one player carries the other. Different jobs that cannot be swapped fix this.
- **Lovers in a Dangerous Spacetime**: the team built the solo mode with a computer partner first, and said it improved the two-player design. That supports building our computer partner early instead of last.
- **Dead players get bored**: the common complaint in co-op crawlers is that a dead player just waits. Giving the ghost a job keeps them in the game, which is the option you picked.

### Generated levels

- **Lock and key** (Dormans; Boris the Brave's write-ups): think of a level as a chain of locks and keys, where a "key" can be anything, including an ability. Never put a key behind its own lock. Solvability can be proven by a search over what is reachable.
- **Cyclic generation** (Unexplored): build levels from loops instead of branching trees, so there is always a second way round and less backtracking. "Soft locks" can be passed without the key at a cost.
- **Handmade pieces, generated arrangement**: the reliable recipe for generated levels that still feel designed is hand-built room templates arranged and filled by the generator.

I found no published work on generating levels that *require* two different players. Section 6 is our own answer to that.

## 3. Design pillars

1. **Both are needed.** Every level contains things only the T-Rex can do and things only the Unicorn can do. The generator proves this before the level is used.
2. **Different, not unequal.** The T-Rex is stronger and the Unicorn is more mobile, but both are equally fun and equally busy.
3. **Forgiving, then demanding.** Level 1 of a mission teaches. Level 5 tests. Losing a life is a setback, not the end.
4. **Readable on a phone.** Two action buttons and one ability button per character. Big shapes, clear tells before enemy attacks.
5. **New every time, fair every time.** Levels come from a seed and a rule set. Bad levels are rejected by an automatic checker before anyone sees them.

## 4. The two characters

Controls: left thumb moves. Right thumb has Attack, Special and Ping.

| | T-Rex | Unicorn |
|---|---|---|
| Health per life | 4 hearts | 3 hearts |
| Speed | Slow | Fast |
| Attack | **Chomp**: short, wide, heavy bite. Hold to grab a small enemy or object and throw it. | **Horn jab**: fast, narrow, long reach. Passes through enemies in a line. |
| Special | **Stomp**: shockwave around the T-Rex. Cracks armour, breaks boulders and weak walls, flattens snowdrifts. Short cooldown. | **Fly**: lift off while a stamina bar lasts. Crosses pits, water and lava, avoids ground attacks. Ends in a diving horn strike. |
| Only they can | Break heavy things, push blocks, hold heavy plates, chew through vines, crack armoured enemies. | Cross gaps, reach high switches, pierce crystals and shields, hit flying enemies. |
| Weak against | Flying enemies, gaps, fast swarms at range. | Armoured enemies, heavy objects, crowds up close. |

Teamwork moves, unlocked over time:

- **Crack and pierce**: armoured enemies take no horn damage until a Stomp cracks them. Shielded enemies ignore Chomp until the horn pops the shield.
- **Roar**: the T-Rex stuns nearby enemies for a moment. Stunned enemies take double horn damage.
- **Knock down**: the Unicorn's dive grounds flying enemies so the T-Rex can chomp them.
- **Toss**: the T-Rex throws the Unicorn across a gap too wide to fly, or up to a ledge.
- **Lift**: the Unicorn carries a key item over a hazard to the T-Rex.

Friendly fire is off.

## 5. Falling and the ghost

*(Changed after play-testing: there used to be 3 lives per level, a 3-second wait after losing one, and a ghost only once they were all gone, rescued once per level at the shrine.)*

- There are no lives to count. Lose all your hearts and you become a **ghost** for 15 seconds, then reappear beside your partner with full hearts, as long as your partner is still alive.
- While a ghost: A ghost cannot fight or be hurt. It can still do a weak version of its job so the level stays finishable: stand on plates, pull levers, float across gaps to reach switches, and tag enemies so the partner does extra damage to them.
- A ghost cannot break, push, pierce or carry. Where a level needs one of those, the checker makes sure it is still passable (a slower route, or a rescue shrine placed before it).
- **Rescue shrine**: one per level. The living player stands on it for a few seconds while defending it, and the ghost comes back straight away instead of waiting out the 15 seconds. It works every time.
- Both players ghosts at once: the level restarts with a fresh layout of the same difficulty. Mission progress is kept.
- Difficulty setting could change the ghost time (for example Relaxed 10, Normal 15, Hard 25 seconds). We tune the numbers in playtests.

## 6. How levels are generated

The framework has four layers. Adding a biome means adding content to layers 2-4, not changing the generator.

**Layer 1: the level recipe.** A level is 5 to 8 rooms. The generator first builds a small map of rooms as a loop with one or two side branches, then assigns each room a job:

- Entrance (safe)
- Fight room (doors lock until enemies are beaten)
- Teamwork gate (an obstacle that needs one or both characters)
- Objective room (collect, activate, protect, escort)
- Shrine room (the rescue shrine, a breather)
- Finale room (big fight or boss on level 5)

**Layer 2: locks and keys.** Every gate is a lock with a type:

- T-Rex locks: boulder, cracked wall, heavy plate, vine curtain, push block.
- Unicorn locks: pit, river, high switch, crystal, wind lift.
- Two-player locks: two plates far apart, a plate that holds a bridge for the other, toss gap, carry-across.

Rules: each level has at least one T-Rex lock, one Unicorn lock and one two-player lock. Lock types alternate so neither player waits long. A key never sits behind its own lock.

**Layer 3: room templates.** Each room is picked from a library of hand-built layouts for that biome, with marked spots for enemies, hazards, pickups and locks. The generator fills the spots. Templates can be mirrored and rotated, so 30 templates per biome give a lot of variety.

**Layer 4: the difficulty budget.** Each level gets a number of points to spend on enemies and hazards, and a cap on how complex the teamwork gates can be. Harder enemies cost more points. See section 7.

**The checker.** Before a level is used, a program plays it as a map problem and confirms:

1. The pair can finish it.
2. The T-Rex alone cannot, and the Unicorn alone cannot.
3. One living player plus one ghost can still finish it.
4. Every objective item and the shrine can be reached.
5. The expected length falls inside the 4-5 minute target.

A level that fails is thrown away and another is generated. This takes milliseconds.

**Seeds.** A level is fully decided by a short seed. Both phones build the same level from the same seed, so only the seed is sent over the network. Seeds also allow "play this exact mission again" and a shared daily mission later.

## 7. Missions and difficulty

- A **mission** belongs to one biome and has **levels 1 to 5**.
- Budget rises each level:

| Level | Role | Rooms | Budget | New things |
|---|---|---|---|---|
| 1 | Warm-up | 5 | Low | Basic enemies, simple one-character locks |
| 2 | Build | 6 | Low-medium | First two-player lock, second enemy type |
| 3 | Twist | 6-7 | Medium | The biome's special hazard, a timed objective |
| 4 | Pressure | 7-8 | High | Mixed enemy groups that need teamwork moves |
| 5 | Finale | 6 + boss room | Highest | Boss or last-stand fight that needs both jobs |

- Objectives rotate so missions differ: defeat everything, collect the eggs, light the beacons, protect the nest, escort the hatchling, beat the boss (level 5).
- **Tiers** give long-term difficulty. Beating a biome's mission at tier 1 unlocks tier 2 of that biome: bigger budgets, tougher enemy variants, tighter timers. Tiers have no upper limit, which is what makes play endless.
- Each level awards up to 3 stars: finished, nobody became a ghost, bonus goal met.

## 8. Biomes at launch

Each biome brings a look, a hazard, a teamwork twist, three or four enemies and a boss.

| Biome | Hazard | Teamwork twist | Enemies (examples) | Boss idea |
|---|---|---|---|---|
| Jungle (starter) | Rivers, thorn patches | Vines the T-Rex chews open; rivers the Unicorn crosses to lower a log bridge | Beetles (armoured), snapping plants, dart frogs, wasps (flying) | Giant armoured beetle: crack, then pierce |
| Snow | Ice that slides you, cold wind that grounds flight in marked zones | T-Rex flattens drifts to make a path; Unicorn melts ice crystals with the horn | Snow crabs, ice bats, rolling snowballs, yeti cubs | Yeti that hides behind ice shields |
| Volcano (hard) | Lava rivers, falling rocks | T-Rex pushes stone blocks into lava as stepping stones; Unicorn flies ahead to shut vents | Magma slugs, fire wisps (flying), rock golems (armoured) | Lava serpent that surfaces in turns for each player |

Desert is the first planned expansion.

## 9. Progress and unlocks

- **Stars** unlock biomes and tiers. Jungle is open from the start; Snow and Volcano open with star totals.
- **Gems** drop in levels and buy upgrades in a small tree for each animal: more hearts, shorter Stomp cooldown, longer flight, and the teamwork moves from section 4.
- Upgrades belong to the player's account, not to a pairing, so you keep them with any partner.
- When partners have different upgrades, enemy budgets scale to the pair so a new player is not carried and a veteran is not bored.
- The record screen shows each biome, tier, best stars and best time.

## 10. Playing alone

The computer partner plays whichever animal you did not pick.

- It follows you, fights sensibly, and does its job at locks without being told when the answer is obvious.
- The Ping button directs it: ping a spot for "go there", ping a lock for "do your thing here", ping an enemy for "attack this".
- It uses the checker's solution for the level, so it always knows what its job is at each gate.
- It becomes a ghost when it loses all its hearts, like a person would.
- If a human partner disconnects mid-level, the computer takes over their animal until they rejoin.

This partner is built early because it is also how levels get tested automatically: two computer players run thousands of generated levels overnight and report how often they finish and how long it takes.

## 11. Technology

### Engine: Phaser 4

Phaser is a free 2D game framework that runs directly in the browser. Version 4 came out in April 2026 with a rebuilt renderer. Reasons to use it:

- Built for phones and browsers first, which matches the plan. It has touch input, cameras, physics for top-down movement and collision, tile maps, particles and sound built in.
- Wraps cleanly into an iPhone app later with Capacitor.
- Godot was the main alternative. Its browser export has a history of trouble on iPhone Safari, and iPhone browsers are our first target.
- Three.js, which the sailing and FPS games use, is a 3D library. A 2D game in it means hand-building what Phaser already provides.

Built with TypeScript and Vite, deployed to GitHub Pages by a workflow, the same setup as fps-01 and minecraft-notes.

Art in code: each creature is a small rig of drawn parts (body, head, jaw, legs, tail, wings) animated by moving the parts, so no sprite sheets are needed. Sound and music are generated in code as in the sailing game.

### Online play

Reuse what Shanghai does: **PeerJS** to connect the two phones directly, with your **Metered** account as the relay when a direct connection is not possible.

- The host's phone runs the level: enemies, damage, objects, objectives. The guest sends its inputs and receives the state.
- Each player's own animal responds instantly on their own phone and is corrected gently if the two phones disagree. Without this, the guest would feel lag on every move.
- Fast-changing data (positions) is sent in "latest wins" mode, about 15 times a second. Important events (a door opened, a life lost) are sent in guaranteed mode.
- Only the seed is sent for the level itself.

This is a bigger networking job than Shanghai, because an action game sends data constantly while a card game sends a message per move. It is still well within what a direct phone-to-phone connection handles.

Relay use: most pairs connect directly and use no Metered data. When the relay is needed, I estimate roughly 70 MB per hour of play. The Metered account is on the TURN Trial plan with 500 MB (dashboard, 16 Dec), which is about 7 hours of relayed play, shared with Shanghai. It is not yet known whether that resets monthly. The fallback is a small relay on Cloudflare's free plan (the account flight-watcher uses). It is on hold and tracked as a backlog ticket.

### Accounts and saved progress

Use **Firebase**, as in minecraft-notes:

- First launch creates an anonymous account silently. Progress saves to the device and to Firestore.
- "Link Google" upgrades that same account, keeping the progress. Signing in on another phone brings it back.
- One small document per player (stars, gems, upgrades, records, settings), written at the end of each level. This is far below the free plan's limits.
- A new Firebase project for this game, separate from the Minecraft one, so the rules and data do not mix. Still free.

For the App Store later: Apple requires "Sign in with Apple" to be offered when Google sign-in is. Firebase supports it.

### Services in your repos and whether to reuse them

| Service | Used in | Reuse? |
|---|---|---|
| GitHub Pages | Shanghai, fps-01, minecraft-notes, others | Yes. Hosting. |
| PeerJS + Metered relay | Shanghai | Yes. Connecting the two players. |
| Firebase Auth + Firestore | minecraft-notes | Yes. Accounts and saved progress. |
| Supabase | spoiler-warning | No. It would work, but free projects pause after a week without activity and the free plan allows two projects. Firebase's anonymous-then-link sign-in is also a better fit. |
| Cloudflare Workers | flight-watcher | Not at first. Held as the fallback relay. |
| Notion backlog | fps-01 | Optional. See open questions. |

Expected running cost: zero.

### iPhone app later

Phase 1 is a web app that can be added to the home screen, like Shanghai. Phase 2 wraps the same code with Capacitor into a real iPhone app. That needs an Apple developer account (99 USD a year) and a Mac with Xcode for the final build, which is the first unavoidable cost.

## 12. Testing

- **Generator tests**: generate thousands of seeds per biome and tier; every one must pass the checker. Run on every change.
- **Rules tests**: combat numbers, ghost and shrine logic as plain unit tests.
- **Computer-vs-level runs**: two computer partners play generated missions to measure completion rate, time and how often each animal falls per level. This is how the difficulty table gets tuned.
- **Two-phone tests in the cloud**: two browser windows connected through a local PeerJS server, the method Shanghai's notes describe.
- **Real devices**: playing across networks (one phone on mobile data) can only be checked on real phones, by you and a friend.

*(Built.)* All of the above except the overnight tuning runs now exist and run by themselves on GitHub: on every push to a working branch, on every pull request, and again before anything is published; after publishing, the live site is opened to check it loads. Three things were added to the sketch: random "button mashing" games where a list of always-true facts (nobody inside a wall, hearts never below zero, an opened door never shuts) is checked after every step; tables of every enemy, lock and goal that stop the build if a new kind is added without a test; and a check that every number on an animal or enemy reaches the second phone in online play. How to use them is in the README under "Tests and checks", and the rules for keeping them up to date are in `CLAUDE.md`.

## 13. Build order

Each step ends with something you can play on your phone.

1. **Feel prototype.** *(Built.)* One hand-built jungle room, both animals, touch controls, three enemy types, basic computer partner. Goal: decide whether moving and fighting feel good before building anything else.
2. **Generator and one mission.** Lock-and-key generator, checker, jungle templates, five-level mission, objectives, difficulty budget. Solo with the computer partner.
   *(Built, waiting for play-testing.)* What is in: levels of 5 to 8 rooms on a 4 by 3 grid; four locks (boulders and vines for the T-Rex, a moat with a crystal for the Unicorn, a pair of pressure plates for both); fight rooms that shut their doors once both animals are inside; three objectives (defeat everything, find the eggs, light the beacons) plus the Beetle King boss on Level 5; a checker that throws away any level the pair cannot finish or one animal could finish alone; a level-cleared screen with up to three stars; the mission is remembered on the phone so it can be continued. Two things are stand-ins until step 4: an animal that runs out of lives sits out for 10 seconds and comes back with 2 hearts (the ghost helper and rescue shrine replace this), and stars are shown but not yet spent on anything. Target times and enemy numbers are first guesses to be tuned from play-testing.
3. **Online co-op.** Room codes, host/guest sync, pings and emotes, reconnect with computer takeover.
   *(Built, waiting for a real two-phone test.)* Tick "Play with a friend online", pick an animal, and the game starts straight away with the computer as partner and a room code at the bottom of the screen. The friend joins by invite link or by typing the code, takes over the second animal mid-level, and the computer steps back in if they drop out. The host's phone decides everything except where the guest's own animal stands, which the guest's phone decides so it answers the thumb instantly. Four emote faces sit beside COME. Two differences from the sketch above: everything is sent over one guaranteed channel rather than two kinds (simpler, and fine in testing with 150 ms of lag each way), and if the host drops, the guest's game waits and keeps redialling rather than showing a pause screen. Data use is about 6 KB a second in total, roughly 22 MB an hour, and it only counts against the Metered allowance when the phones cannot connect directly.
4. **Lives, ghost, shrine, progression, accounts.** Stars, gems, upgrade trees, Firebase save and Google link, record screen.
   *(Ghost, shrine and the first progression built, waiting for play-testing. Accounts not started.)* Progression so far: every beaten enemy drops 1 gem (the boss 10) and each star is worth 3 more; gems buy three upgrades per animal (hearts, special move, attack) from an Upgrades screen on the menu; a Records screen shows stars, missions and fastest times; all of it is saved on the phone as one small object, ready to be backed up online when accounts are built. Online, each player brings their own upgrades for their animal. Stars also open harder tiers of the mission: Explorer from the start, Brave at 15 stars in total, Legend at 40 (stars are counted, never spent). A harder tier has more enemies (1.3 and 1.6 times the enemy budget), wasps from Level 1, a Beetle King with that many times the hearts, and 5 or 8 gems per star instead of 3; the tier is picked on the menu and Records keeps the best mission at each. The numbers are first guesses for play-testing. Not built from section 9: stars unlocking biomes (nothing to unlock until step 5) and scaling enemies to the pair's upgrades. An animal that loses all its hearts becomes a ghost for 15 seconds and then comes back beside its partner, as long as the partner is still alive (there are no lives to count any more): it cannot fight or be hurt, floats over water, weighs down plates, SPOOKs enemies (for 5 seconds they lose their shell or their height and take 1 extra damage) and can HAUNT. One rescue shrine per level, about half-way along the route: the living animal stands on it for 4 seconds and the ghost comes back straight away, as often as needed. Both ghosts restarts the level with a new layout and the same goal. One change from section 5: there, a ghost "cannot break, push, pierce or carry" and the checker was to guarantee another way round. Instead a ghost can do its animal's job slowly, by holding HAUNT and staying still for 2.5 seconds beside a boulder, vine, crystal or beacon. That guarantees no level can become impossible, with no extra checker rules, and gives the ghost more to do. If it makes being a ghost too comfortable, the time is one number to raise. The "defend the shrine" idea (enemies arriving while you stand on it) is not in yet.
   *(Combat pass, from play-test feedback that fights were "tap and hope": built, waiting for play-testing.)* Wind-ups are longer (beetle 0.65 s, plant 0.8 s, wasp 0.7 s) and the red circle is now exactly the area that gets hit, with a countdown fill and a "!" over the enemy. A hit that lands during a wind-up cancels the attack, once per enemy every 2.5 seconds; a braced enemy is not shoved back. The T-Rex's bite reaches further than a plant's snap and attacking slows an animal less. Every fifth beaten enemy drops a heart. Target feel: fair but tense, no new buttons. A dodge move was considered and left out; it could become an unlock later.
   *(Boss relics: built, waiting for play-testing.)* From play-test feedback that the Beetle King was "quite tough", even with a friend. Level 5 now has two relics in side rooms, placed last by the generator so nothing else about the level changes. The T-Rex's (Quake Stomp: Stomp reaches 165 px instead of 125 and keeps the boss's shell cracked 12 s instead of 6; Tail Sweep: Chomp grounds flying wasps) sits on an island ringed by water, so only the flying Unicorn can fetch it. The Unicorn's (Rainbow Horn: Jab and dive do 2 more damage) sits inside a ring of boulders that only the T-Rex can stomp open. Any animal that touches a relic picks it up for the animal it belongs to, and the checker makes sure both can always be fetched. The relics are optional, and the Beetle King was made a little easier as well (health 70 to 55, wasps every 15 s instead of 12), so it can be beaten without them and is comfortable with them. In tests with a computer pair and a deliberately slow T-Rex, the relics made the fight about a third shorter, with a third fewer hits taken. The computer Unicorn was also checked in the boss fight: it already deals with the wasps well (they are in the air about a fifth of the fight), and now goes for a wasp in the air before the boss, which cut wasp stings on the T-Rex a little.
   *(Together moves: built, waiting for play-testing.)* A third action button that only works while both animals are alive and within 250 px of each other: RAM for the T-Rex (0.28 s invulnerable charge, 2 damage and a sideways shove to enemies in the way) and SHIELD for the Unicorn (2 blue hearts for 8 s). 12 s recharge each, available from the start. This is the first of the "teamwork moves" from section 4, added at the owner's request to reward staying together.
5. **Snow and Volcano, bosses, sound, polish.** Tiers, difficulty settings, tutorial level.
   *(Snow part one built, waiting for play-testing.)* Snow opens at 10 stars in total and is picked on the menu, next to the tier. What is in: seven Snow room layouts; a snowy look (snow underfoot, pines under snow, freezing water); boulders drawn as snowdrifts and vines as frozen vines, with the same rules; and one new lock, a wall of ice across a doorway that only the Unicorn's horn can shatter and that cannot be flown over (in Snow, about half of the Unicorn-only locks are ice and half are the moat and crystal). The level checker, the computer partner, the ghost's HAUNT and online play all know about ice. Snow missions have their own best-mission records. *(Snow part two built, waiting for play-testing.)* Snow now has its own creatures. The **snow crab** and the **ice bat** are the beetle and the wasp under a new look, with the same rules (Stomp cracks the crab's shell; the horn brings the bat down), so what players learned in the Jungle still works. The **yeti cub** is new and takes the place of the snapping plant: it pads closer, shows a red lane, then rolls down it; step out of the lane and it bonks into the wall and sits dizzy, or hit it while it curls up to stop it. The boss is the **Yeti**, the Beetle King the other way round: its armour is ice, a Stomp does nothing to it, and the Unicorn's horn (JAB or the landing dive) cracks it for a few seconds so both can hit it. With the Rainbow Horn relic the crack lasts twice as long. *(Snow hazards built, waiting for play-testing.)* Some Snow rooms (never the first) have a patch of **slippery ice**: anyone walking on it is slow to get going and keeps sliding after letting go, until they bump into something; a flying Unicorn or a ghost is not affected, and enemies are not either. From Level 2 some rooms have a patch of **wind** instead: the Unicorn cannot take off there, and flying into it brings it down, so it has to walk through. Ice is kept a square back from water so nobody slides in, and wind two squares back so there is always calm ground to take off from at a shore, which is why the level checker needed no change. Both are first guesses at feel (`TUNE.ice.grip`).
   *(Volcano part one built, waiting for play-testing.)* The Volcano opens at 25 stars in total. What is in: six Volcano room layouts; a hot look (warm dark rock, spires of black rock, glowing lava); lava, which is water under another look, so only flight crosses it and falling in costs a heart; and one new lock, a row of **stone blocks** in a doorway that only the T-Rex can clear, by walking into each block and keeping the stick pushed for about half a second until it goes over (in the Volcano about half of the T-Rex-only locks are blocks). Blocks cannot be flown over, and a ghost T-Rex can haunt them away. Volcano missions have their own records. *(Volcano part two built, waiting for play-testing.)* The Volcano has its own creatures. The **rock golem** and the **fire wisp** are the beetle and the wasp under a new look, with the same rules. The **magma slug** is new and takes the place of the snapping plant: it creeps closer, marks the spot an animal is standing on with a red circle, and about a second later a blob of lava lands there; step off the spot, fly, or hit the slug while it takes aim to stop it. The boss is the **Lava Serpent**, whose scales swap each time they grow back: grey stone scales that a Stomp cracks, then glowing scales that the horn cracks, and so on, so the two animals take turns opening it up. *(Volcano hazards built, waiting for play-testing.)* **Fire vents** are patches of dark squares that all glow together for a moment and then burn anyone walking on them for one heart; a flying Unicorn is above the fire. **Falling rocks** are patches where each square has its own time: a shadow and a red ring warn for a second, then the rock lands and costs a heart, flying or not. About four rooms in ten get vents and two in ten get rocks, never the first room, and no rocks on Level 1; both stay back from lava. The computer partner waits for vents and steps out from under rocks. (The plan's idea of the Unicorn flying ahead to shut vents is not built; vents run on a timer.)
6. **iPhone app.** Capacitor wrap, Sign in with Apple, App Store review.

## 14. Risks

| Risk | Response |
|---|---|
| Generated levels feel samey | More templates per biome, biome-specific twists, rotating objectives. Measure by playing. |
| Lag makes combat feel bad on phones | Instant local control of your own animal, generous hit windows, enemy attacks with clear wind-ups. Test early in step 3. |
| Computer partner is frustrating | It follows the checker's solution, and the Ping button overrides it. Built in step 1 so it gets the most testing time. |
| One animal is more fun | Track damage dealt, deaths and gate time per animal in test runs and balance from the numbers. |
| Touch controls are cramped | Three buttons maximum on the right thumb. Tested on a real phone in step 1. |
| Too close to an existing game | Own characters, own mechanics, own art drawn in code, no borrowed names, levels or themes. |

## 15. Smaller decisions (agreed 16 Dec)

1. **Audience.** All ages, cartoon knock-outs, no gore.
2. **Camera.** Each phone follows its own animal, with an arrow pointing to the partner. Fight rooms lock only once both are inside.
3. **Mid-mission quitting.** A mission can be resumed from the start of the level you were on, by either player hosting.
4. **Who hosts.** Whoever creates the room. If the host drops, the level pauses until they return.
5. **Daily mission.** Later, after the three biomes are done.
6. **Task tracking.** Notion: "T-Rex and Unicorn Game Backlog", same layout as the Shanghai and Clanker Survival backlogs. Finished tickets move to Pending testing; the owner closes them.
7. **Relay.** Metered only for now. The account is on the 500 MB TURN Trial plan, shared with Shanghai. The Cloudflare backup relay is on hold and has a backlog ticket.
8. **Names.** "Mission" for the set and "Level 1-5" inside it.

## Sources

- [Fireboy and Watergirl: how the puzzle mechanics shape the experience](https://mechanicsofmagic.com/2023/05/16/fireboy-and-watergirl-how-the-mechanics-of-the-puzzle-influence-the-experience-of-the-game)
- [How Co-Op Changes the Game: a conversation with Josef Fares](https://www.avclub.com/josef-fares-it-takes-two-interview)
- [It Takes Two developer interview (Unreal Engine)](https://www.unrealengine.com/developer-interviews/it-takes-two-lovingly-marries-story-and-gameplay-together)
- [Avoiding the "tagalong trap"](https://gamedeveloper.com/design/avoiding-the-quot-tagalong-trap-quot-)
- [The four atoms of cooperative video games](https://gamedeveloper.com/design/the-four-atoms-of-cooperative-video-games)
- [Co-op communication in Lovers in a Dangerous Spacetime](https://gamedeveloper.com/design/co-op-communication-in-i-lovers-in-a-dangerous-spacetime-i-)
- [Design of co-op games](https://oldmario.itch.io/game-design-coop)
- [Steam discussion on dead players in co-op](https://steamcommunity.com/app/1911610/discussions/0/651430120157878121)
- [Unexplored's secret: cyclic dungeon generation](https://gamedeveloper.com/design/unexplored-s-secret-cyclic-dungeon-generation-)
- [Dungeon generation in Unexplored (Boris the Brave)](https://www.boristhebrave.com/2021/04/10/dungeon-generation-in-unexplored/)
- [Lock and key dungeons (Boris the Brave)](https://www.boristhebrave.com/2021/02/27/lock-and-key-dungeons)
- [Graph-based generation of action-adventure dungeon levels](https://researchportal.bath.ac.uk/en/publications/graph-based-generation-of-action-adventure-dungeon-levels-using-a/)
- [Tunics: procedural dungeon generation](https://github.com/Legofarmen/tunics-gms/wiki/Procedural-dungeon-generation)
- [Phaser v4.0.0 release](https://github.com/phaserjs/phaser/releases/tag/v4.0.0)
- [Phaser 4 renderer](https://phaser.io/news/2026/04/phaser-4-renderer-faster-cleaner-and-built-for-modern-games)
- [Godot forum: problems with iPhone when exporting to HTML5](https://forum.godotengine.org/t/problems-with-iphone-when-exporting-to-html5/67937)
- [WebRTC data channels for games (MDN)](https://developer.mozilla.org/en-US/docs/Games/Techniques/WebRTC_data_channels)
- [Metered pricing](https://metered.ca/pricing)
- [Supabase project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)
- [Firebase Realtime Database limits](https://firebase.google.com/docs/database/usage/limits?hl=en)
- [Cloudflare Durable Objects free tier](https://developers.cloudflare.com/changelog/2025-04-07-durable-objects-free-tier)

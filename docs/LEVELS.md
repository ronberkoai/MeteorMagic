# Levels

All rooms live in `src/logic/world.ts` as ASCII grids with world coordinates. The two 3D tunnels live in `src/logic/tunnels.ts`.

## Room legend

| Char | Meaning | Char | Meaning |
|---|---|---|---|
| `.` | empty | `#` | solid |
| `-` | one-way plank | `^` | spikes |
| `~` | phantom step (solid only inside a Skylight beam) | `P` | spawn |
| `C` | campfire (checkpoint) | `t` | torch |
| `R` | resin barrier (burn it) | `X` | cracked wall (dash through) |
| `B` | brazier (puzzle; `brazierOrder` makes the order matter) | `D` | door (opened by a puzzle, quiz or plates) |
| `E` | gate (opens when the room's enemies or boss are beaten) | `Y` | iron wall (Titan Form breaks it) |
| `A` | archer | `U` | shield brute |
| `h` | shade (only hurt while lit by Skylight) | `O` | barrel |
| `W` | boss (`boss:` field) | `Q` | quiz rune (left to right = answers 0, 1, 2) |
| `p` | pressure plate (all must be held at once) | `G` | portal (`portal:` field: a tunnel or a room) |
| `K` | Kinetic Surge shard | `M` `L` `N` `T` | Moon, Skylight, Shadow, Titan shards |
| `H` | heart shard | `S` | sign (`signs:` in order) |

The 20 chapter-two rooms are generated from compact Python descriptions. The block between the `chapter two: generated block` markers in `world.ts` is the generator's output, but it is ordinary data and can be edited by hand.

## Chapter one (7 rooms, unchanged)

Crater, Village Entrance, Burned Bridge, Glowing Forest, Temple of Beacons, Windswept Cliffs and Bandit Patrol Camp. The camp gate now leads on to chapter two instead of ending the game.

## Chapter two (20 rooms and 2 tunnels)

| # | Room | What it asks of you |
|---|---|---|
| 1 | The Fortress Road | Night combat with archers and a brute. Hidden heart. |
| 2 | The Oracle Stone | **Quiz:** "The more I work, the shorter I grow" (a candle). |
| 3 | The Warlord's Arena | **Boss: Ash Warlord.** His shield blocks fire from the front. Make him charge into a wall to stun him, or hit him from behind. Phase 2 adds a leap. |
| 4 | Shrine of the Pale Moon | **Power: Moon Drift** (half gravity, jumps about twice as high). |
| 5 | The Sky Steps | Floating islands that need Moon Drift. Heart shard. |
| 6 | The Star Vault | **Quiz:** count the stars on the signs. Then a portal into the first 3D tunnel. |
| — | **The Starfall Tunnel** (3D) | Change lanes, jump arches, and fly through the right answer ("a kilo of feathers or a kilo of stones?"). |
| 7 | The Crystal Hollow | **Riddle:** light three braziers in the order the signs describe. A wrong one puts them all out. |
| 8 | The Ruined Observatory | **Power: Skylight** (beams of light from the sky). Phantom steps appear only inside the light. |
| 9 | The Hall of Shades | Shades can only be hurt while lit. Clear them to open the gate. |
| 10 | The Ember Wyrm's Nest | **Boss: Ember Wyrm.** It flies, fires volleys you can siphon back, and dives in phase 2, resting afterwards. |
| 11 | The Mirror Pools | **Quiz:** 2, 3, 5, 8, 13... (21). |
| 12 | Shrine of the Twin Shadow | **Power: Shadow Twin** (a shadow copy that fights beside you and can be planted). Two plates. |
| 13 | The Twin Gates | Two pressure plates at once: plant the twin on one, stand on the other. |
| 14 | Lair of the Shade Colossus | **Boss: Shade Colossus.** Immune in the dark; call Skylight down on it. |
| 15 | The Iron Forge | **Power: Titan Form** (size up, breaks iron walls, heavy hits). |
| 16 | The Foundry Lifts | Iron walls and tall shafts: combine Titan Form and Moon Drift. Heart shard. |
| 17 | The Cipher Door | **Quiz from memory:** "Where did you learn Moon Drift?" |
| 18 | The Fortress Ramparts | Portal into the second 3D tunnel. |
| — | **The Machine's Throat** (3D) | Faster tunnel with two riddles (a clock; a secret). |
| 19 | The Hall of Echoes | **Quiz:** "The more you take, the more you leave behind" (footsteps). An iron wall. |
| 20 | Heart of the Meteor Machine | **Final boss, three phases.** Hit the core; tear off the armour with Titan Form; light the dark with Skylight. Beating it ends the game. |

Every power is required: the automated solver proves the game cannot be finished without each one.

## How solvability is tested

`tests/solvability.test.ts` uses a headless solver (`tests/solver/`):

- `sim.ts` is a frame-by-frame port of the hero's physics (shaped jump, coyote time, dash, Moon Drift gravity, Arcade's collision order and one-way planks).
- `solver.ts` merges every room into one world grid, finds every standing spot, and links them with simulated moves (walks, jumps at several hold lengths, dashes, drops, Moon jumps).
- It then plays the game as a fixed point: collect what is reachable, open what can be opened with the powers held, beat bosses whose rules (`BossBrain`) can be met, use portals, and repeat.

The test checks that:

- The final boss is beaten.
- Every room is reached and every pickup is collected.
- No reachable spot is a dead end.
- Every lock guards something.
- Banning any single power makes the game unfinishable.

`scripts/smoke.ts` then runs the real build in Chromium. It loads every room, uses every power, answers every quiz, beats every boss and flies both tunnels, and fails on any page error.

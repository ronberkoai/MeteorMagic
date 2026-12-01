# Playtesting the test build

## What the build contains (about 45 to 75 minutes)

All text is shown in both Hebrew and English. A new game opens with a short scene (about 30 seconds) about the bandits and the meteor. Press **Skip**, Esc or Enter to skip it.

1. **The Burning Crater** (dark): movement tutorial.
2. **Village Entrance** (dark): Ember Siphon. Tap **E** near a torch, then **F** to burn resin barriers. There's a cracked wall secret here; come back with the dash.
3. **The Burned Bridge** (dusk): the first Archer. Siphon its fire arrows out of the air and send them back.
4. **Edge of the Glowing Forest** (fantasy): the colours come back. A cracked wall blocks the way, and steps lead down.
5. **Temple of Beacons**: light both beacons before the first one fades (14 s), with one fireball per charge. The reward is **Kinetic Surge** (Shift/K dash).
6. **Windswept Cliffs** (fantasy): dash over spike pits. The first Shield Brute, plus a hidden heart shard.
7. **Bandit Patrol Camp** (night): archers, a brute and an explosive barrel. Defeat them all to break the gate.

**Chapter two** (20 rooms, see [LEVELS.md](LEVELS.md)) climbs from the fortress road to the Meteor Machine:

- **Four bosses**: the Ash Warlord, the Ember Wyrm, the Shade Colossus and the Meteor Machine. Each has a health bar at the top and a different rule for hurting it.
- **Four astral powers**:
  - **Moon Drift**: lower gravity.
  - **Skylight**: flashlights from the sky that reveal phantom steps and make shades solid.
  - **Shadow Twin**: a shadow that fights with you and can hold a plate.
  - **Titan Form**: size up and smash iron.
- **Thinking puzzles**: five rune quizzes (a wrong answer costs a heart), an ordered-brazier riddle, a memory question and twin pressure plates.
- **Two 3D tunnels** with a behind-the-hero perspective: switch lanes with ←/→, jump with Space, and fly through the right answer.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Move | A/D or ←/→ | Left stick / d-pad |
| Jump (hold for higher) | Space or Z | A |
| Drop through planks | S/↓ + Jump | Down + A |
| Siphon (tap) | E or J | X |
| Release fireball (aim with W/S/↑/↓) | F or L | Y or RB |
| Kinetic Surge dash | Shift or K | B or LB |
| Use astral power | Q or U | LT |
| Switch astral power | R or I | Back |
| Pause | Esc or P | Start |
| Mute | M | — |

## Playing on a phone

Open the same link on a phone and turn it sideways. On-screen controls appear automatically:

- **Left thumb**: touch anywhere on the left side and drag to move. Drag up or down to aim. Drag down and press Jump to drop through planks.
- **Right thumb**: **Jump**, **Siphon**, **Fire**, and **Dash** (it lights up once you find the Kinetic Surge). **Power** and **⟳** (switch power) appear once you own an astral power.
- **❚❚** at the top pauses.

Add `?touch` to the link to force the touch controls on a laptop with a touchscreen.

## Questions for testers

- Where did you get stuck, and for how long? Did the signs explain enough?
- Did catching fire arrows feel fair? Was the siphon timing too strict or too loose?
- Was the temple puzzle clear? Was 14 s too short?
- Did you find all the heart shards?
- Were the bosses' rules readable from the fight alone? Which boss took the longest?
- Were the quizzes too easy or too hard? Did any 3D tunnel feel unfair?
- Which astral power felt best, and which felt clunky?
- Did the dark and colourful areas feel different? Did any area feel too dark to read?
- Did the opening scene explain why you are here? Was it too long?
- Did the jump and dash feel natural? Too floaty or too heavy?
- Was the Hebrew or English text ever cut off, cramped or hard to read?
- Any stutter or slowdown? Which browser and machine?

## Developer shortcuts

Open the browser console:

```js
// jump to any room (ids in docs/LEVELS.md / world.ts), e.g. crater, temple, warlord, skysteps, machine
__MM__.game.scene.getScene('Game').scene.restart({ room: 'temple', x: 300, y: 600, mode: 'start' })
__MM__.session.state.powers.dash = true   // takes effect on the next room load
Object.assign(__MM__.session.state.powers, { moon: true, skylight: true, shadow: true, titan: true }); __MM__.session.syncAstral()
// fly a tunnel: 'starfall' or 'core'
__MM__.game.scene.stop('Game'); __MM__.game.scene.start('Tunnel', { tunnel: 'starfall' })
```

To reset progress, start a **New game** from the title screen.

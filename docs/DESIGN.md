# Wallrot game design

A retro first-person zombie-survival shooter for the browser, in the spirit of 1993–1996 boomer shooters: fast movement, keycards, secrets and a status-bar face, set in a dead New England city.

## Setting

Eleven years ago a fungal plague, **the Rot**, started raising the dead. The military walled off the city with a quarantine perimeter, **the Wall**, and then lost it. You play a scavenger crossing seven zones of the dead city to reach the last evacuation point beyond the wall.

The protagonist is a weathered scavenger in their 40s: shaved head, scarred cheek, stubble and a red bandana. You only see them as the status-bar portrait and the gloved hands on the weapons.

## Zones

Each zone is a campaign chapter with its own texture kit (asset IDs carry the zone code).

| Zone | Code | Look and mood | Core materials | Boss |
| --- | --- | --- | --- | --- |
| Main Street | Z1 | Sooty storefronts at dusk, overturned cars | Red brick, vinyl siding, steel shutters, asphalt | — |
| The Overpass | Z2 | Elevated highway, wreck pileups, wind | Poured concrete, jersey barriers, cracked asphalt | — |
| St. Agnes Hospital | Z3 | Abandoned quarantine ward, flickering lights | White tile, plastic sheeting, linoleum | — |
| The Underline | Z4 | Flooded subway and sewers, near-dark | Subway tile, slimy brick, standing water | The Abomination |
| The Foundry | Z5 | Dead power plant, rust and steam | Corrugated metal, riveted plate, pipes, hazard stripes | — |
| The Wall | Z6 | Overrun military perimeter, floodlights | Sandbags, shipping containers, chain-link, blast doors | The Warden |
| The Bloom | Z7 | The city being eaten by living fungus | Flesh walls, fungal veins, glowing pustules | The Hive Heart |

Z0 textures are shared by every zone.

![Wall textures for each zone, from the shared set to the Bloom](img/zones.png)

## Modes

```mermaid
flowchart LR
    T[Title screen] --> C[Campaign<br/>7 hand-built zones]
    T --> S[Scavenge<br/>seeded procedural runs]
    C --> E[Editor-built levels<br/>scripted triggers]
    S --> P[Generated levels<br/>from unlocked zone kits]
```

- **Campaign:** the 7 zones, built by hand in the level editor, with scripted events (ambushes, collapsing streets, lockdown alarms, radio calls).
- **Progression:** health, armour, weapons and ammo carry from one campaign level to the next. Keys and power-ups don't. Dying restarts the level with what you brought into it, so a bad run can't strand you.
- **Scavenge:** runs of generated floors in a zone the player has reached in the campaign, from a seed (random, or typed in to replay or share). Each floor's exit is a choice: **extract** and bank the run's score, or **go deeper** with your gear to a bigger, meaner floor worth more. Dying loses the run's score. Floors have a keycard exit wing, and sometimes a locked vault, a secret room and an ambush. The ten best extracted runs are kept. See [ADR 0019](adr/0019-scavenge-runs.md) and [LEVEL_SYSTEMS.md](LEVEL_SYSTEMS.md#the-procedural-generator).

## Difficulty

New game asks for Easy, Normal or Hard, and Settings can change it at any time. Normal is the balance written in `src/game/defs.js`; the others multiply it ([ADR 0025](adr/0025-difficulty-as-multipliers.md), numbers in `src/game/difficulty.js`).

| | Damage to you | Time between enemy attacks | Boss health | Ammo per pickup | Scavenge score |
| --- | --- | --- | --- | --- | --- |
| Easy | ×0.5 | ×1.3 | ×0.7 | ×1.5 | ×0.5 |
| Normal | ×1 | ×1 | ×1 | ×1 | ×1 |
| Hard | ×1.4 | ×0.85 | ×1 | ×1 | ×1.5 |

Hard also has more enemies in the first three levels: things flagged `"hard"` in the level files. Six of the ammo boxes in levels 4 to 6 are flagged `"easy"`, so Normal and Hard run leaner there. The Warden's bullets do a quarter less on Normal (`ease` in `defs.js`).

## Weapons

| Slot | Weapon | Role | Ammo |
| --- | --- | --- | --- |
| 1 | Fire axe | Silent melee; pairs with Rage serum | — |
| 2 | Service pistol | Accurate starter | 9mm |
| 3 | Pump shotgun | Close-range workhorse | Shells |
| 4 | Sawn-off double barrel | Huge burst, slow reload | Shells |
| 5 | Assault rifle | Sustained mid-range fire | Rifle rounds |
| 6 | Nail gun | Fast, cheap, weak per hit | Nails |
| 7 | Flamethrower | Crowd control; sets enemies burning | Fuel |
| 8 | Pipe bombs | Thrown area damage on a fuse | Pipe bombs |

![The eight weapons as you hold them](img/arsenal.png)

## Enemies

![The cast: Shamblers in three outfits, Runner, Crawler, Spitter, Screamer, Hazmat, Rot Hound, Bloater, Riot Brute, and the raiders](img/cast.png)

| Enemy | Threat | Counter |
| --- | --- | --- |
| Shambler | Slow melee, comes in numbers. Three outfits (office, worker, nurse) | Anything; headcount is the danger |
| Runner | Fast and fragile | Shotgun, or back into a corridor |
| Crawler | Low and hard to hit | Aim down; explosives |
| Bloater | Bursts into acid on death | Kill it at range, never in melee |
| Spitter | Ranged acid | Close the gap or use cover |
| Screamer | Shrieks to call the horde | Priority target |
| Riot Brute | Armoured tank with a shield that blocks frontal fire | Explosives, flanking, fire |
| Hazmat | Leaves a toxic cloud on death | Gas mask, or kill it at range |
| Rot Hound | Fast lunging bite | Shotgun |
| Raider gunner | Living human with a rifle | Cover and fire |
| Raider firebug | Living human who throws firebombs | Close the distance |

**Raiders and the rot fight each other.** Raiders are living people, and they shoot whatever is nearest that they can see, zombie or player. Zombies go for the nearest living thing in sight, and gunfire draws them: they remember where a shot came from and find their way there round corners. Anything that gets hurt turns on whoever hurt it for a few seconds. So a raider camp under siege can be left to grind itself down before you walk in, and a loud firefight brings company. Kills between them still count toward a level's kill total. The rules are `HOSTILE` and `faction` in `src/game/defs.js`; the target picking is `Enemy.pickTarget` in `src/game/entities.js`.

Two campaign levels stage it. In The Foundry the rot comes over the yard's north fence at a raider sandbag line as you walk in; in The Wall the raiders in the container yard have opened the wrong container, and two waves of the rot, the Riot Brute among them, break out into their camp. Both were tuned by running the fight headless with the player standing in the doorway: the raiders lose one to three of five, so there is something left for you either way.

An enemy after another faction walks straight at it while it can see it, unless the gap is too narrow for its body (a doorway seen at an angle); then it follows a path to the target (`World.flowTo`, shared and refreshed every second), as it would to the player. Bodies pressed together can slide past each other, and only a move heading into another body (within 60°) is blocked, so a crowd in a doorway doesn't lock solid. Two bodies can still pin each other, so an enemy that has tried to move for 0.8 s and got nowhere may squeeze past its own side for half a second, then try stepping round whatever is ahead. It never does this within reach of what it's after.

**Bosses:** the Abomination (Z4), a fused mass of bodies that slams and vomits acid. The Warden (Z6), a mutated commander with a rotary gun arm; standing still or backing away gets you shot, running across his aim throws it off. The Hive Heart (Z7), a stationary fungal heart with tendrils and spawn pods, and an exposed core in phase two.

![The Abomination, the Warden and the Hive Heart](img/bosses.png)

## Items

Health (canned food, bandage, first-aid tin, trauma bag, adrenaline), armour (scrap plate, kevlar vest, riot armour), ammo for each weapon, red, blue and yellow keycards, and power-ups: gas mask, Rage serum, rucksack, night-vision goggles and survey map. Survivor tapes are the secret collectible. Values are in [ASSETS.md](ASSETS.md#pickups-and-items) and are starting points for balancing.

![The pickups: health, armour, ammunition, keycards and power-ups](img/pickups.png)

## Presentation

- 384 × 216 pixel-art HUD ([ADR 0002](adr/0002-internal-resolution-384x216.md)), with the 3D view at up to 4× that for sharper distant art ([ADR 0016](adr/0016-render-scale-for-the-3d-view.md)), scaled to fill the screen with sharp pixels. Video presets add bloom on glowing colours and scanlines ([ADR 0012](adr/0012-webgl-presenter-with-fallback.md)).
- Free look up and down, Build-engine style, with a small Doom-style vertical aim assist.
- Sound: positional effects for every weapon, enemy and door, and a music loop per zone whose drums and guitar come in when enemies close in. A heartbeat at low health.
- Menus for settings, levels (with import and export) and controls, usable with keyboard or mouse.
- A full-width status bar: ammo, health, survivor portrait, armour and keys.
- The portrait reacts to health, damage, pickups and the gas mask.
- Damage flash, night-vision tint and the automap are drawn in code.

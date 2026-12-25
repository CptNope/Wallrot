# 0025. Make difficulty a handful of multipliers over one balance

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

The campaign had one balance, and it climbs steeply at the end. A bot that plays every level (it aims and moves, but doesn't dodge) died about 7 times a run at the Wall and about 20 in the Bloom, and hardly at all before them. Players differ far more than one set of numbers can cover, and the levels are hand-built, so separate enemy placements per difficulty would mean building and checking every level three times.

## Decision

Difficulty is five numbers per setting in `src/game/difficulty.js`: damage to the player, the time between enemy attacks, boss health, ammo per pickup and Scavenge score. Each multiplies what `defs.js` says at the moment it's used. Normal is all ones, so the balance stays in one place.

- New game asks; Settings can change it at any time, and it counts at once.
- Boss health is applied as extra damage to the boss, so changing the setting mid-fight never jumps the health bar.
- A thing in a level file flagged `"hard"` is only there on Hard. The first three levels have 32 such enemies between them, since multipliers alone left them just as gentle. They're chosen when the level starts, so switching to Hard mid-level brings them in from the next start or restart.
- A Scavenge run keeps the difficulty it started on, because the difficulty scales its score. The floors are the same for a seed on every difficulty, so a seed can still be shared.

Four campaign runs of the bot on each, all of which finished every level. Average deaths per run (the last levels vary a lot from run to run: Hard in the Bloom has come out anywhere from 25 to 46):

| | Easy | Normal | Hard |
| --- | --- | --- | --- |
| Main Street | 0 | 0 | 0 |
| The Overpass | 0 | 0 | 1.0 |
| St. Agnes | 0 | 0 | 0 |
| The Underline | 0 | 0 | 3.8 |
| The Foundry | 0 | 0 | 0.2 |
| The Wall | 1.5 | 6.8 | 12.5 |
| The Bloom | 1.5 | 19.5 | 46.0 |

Without the extra enemies, Hard cost the bot 0, 55 and 140 health and armour in the first three levels. With them it costs 26, 163 and 156.

**Later the same day,** the bot learned to sidestep what's thrown at it, a quarter of a second after it's thrown. In the Bloom its deaths on Normal fell from 19.5 to 2.2, so that fight rewards moving. At the Wall they hardly changed (6.8 to 6.0): the Warden's bullets land at once, and nothing the player did mattered. So the Warden now misses more the faster you run across his aim (`sidestep` in `defs.js`), on every difficulty. Deaths per run with the bot that dodges, 12 runs, every level finished:

| | Easy | Normal | Hard |
| --- | --- | --- | --- |
| Main Street to the Foundry, all five | 0 | 0 | 2.2 |
| The Wall, before | 1.2 | 6.0 | 14.3 |
| The Wall, now | 0.2 | 3.0 | 6.8 |
| The Bloom | 0 | 6.0 | 13.0 |

The Bloom didn't change between the two sets of runs, so 2.2 and 6.0 on Normal show how much luck there is in four runs.

**Also later that day** the bot started playing with the real sprites instead of placeholders. Shots only count where the sprite is, and the placeholder Hive Heart is far smaller than the real one, so the Bloom's numbers above are much too high: with real sprites the bot dies there about 0.1 times on Normal. That left the Warden as the one spike. His attack now has `ease: { Normal: 0.75 }`, a multiplier for one attack on one setting. In the fight alone, with the same gear, the damage he does on Normal fell from 327 to 251 and deaths from 2.3 to 1.6 (10 and 20 runs). Things can also be flagged `"easy"`, only there on Easy: six ammo boxes in levels 4 to 6 are, so Normal and Hard run leaner.

## Consequences

A level works on all three settings with no changes, and a new weapon or enemy gets them for free. Extra enemies for Hard are optional and live in the same file, with a checkbox in the editor. Best runs in Scavenge now say which difficulty they were on; ones saved before this count as Normal.

## Alternatives considered

- **A full set of enemies per difficulty, as the 1990s games did:** better variety, but three versions of each level to build and check. Hard-only extras get most of it for one more pass.
- **Soften the last two bosses for everyone:** the bot can't dodge, so its deaths overstate how hard they are. Better to let players choose, then listen.

# 0025. Make difficulty a handful of multipliers over one balance

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

The campaign had one balance, and it climbs steeply at the end. A bot that plays every level (it aims and moves, but doesn't dodge) died about 7 times a run at the Wall and about 20 in the Bloom, and hardly at all before them. Players differ far more than one set of numbers can cover, and the levels are hand-built, so separate enemy placements per difficulty would mean building and checking every level three times.

## Decision

Difficulty is five numbers per setting in `src/game/difficulty.js`: damage to the player, the time between enemy attacks, boss health, ammo per pickup and Scavenge score. Each multiplies what `defs.js` says at the moment it's used. Normal is all ones, so the balance stays in one place.

- New game asks; Settings can change it at any time, and it counts at once.
- Boss health is applied as extra damage to the boss, so changing the setting mid-fight never jumps the health bar.
- A Scavenge run keeps the difficulty it started on, because the difficulty scales its score. The floors are the same for a seed on every difficulty, so a seed can still be shared.

Four campaign runs of the bot on each, all of which finished every level. Average deaths per run:

| | Easy | Normal | Hard |
| --- | --- | --- | --- |
| Main Street to St. Agnes | 0 | 0 | 0 |
| The Underline | 0 | 0 | 2.2 |
| The Foundry | 0 | 0 | 0.5 |
| The Wall | 1.5 | 6.8 | 17.2 |
| The Bloom | 1.5 | 19.5 | 29.2 |

## Consequences

Levels need no changes, and a new weapon or enemy gets all three settings for free. Hard is the same fights with less room for error, not new fights. The first three levels are gentle on every setting. Best runs in Scavenge now say which difficulty they were on; ones saved before this count as Normal.

## Alternatives considered

- **Different enemies per difficulty, as the 1990s games did:** better variety, but three versions of each level to build and check. It can be added later on top of this.
- **Soften the last two bosses for everyone:** the bot can't dodge, so its deaths overstate how hard they are. Better to let players choose, then listen.

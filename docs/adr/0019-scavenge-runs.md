# 0019. Scavenge runs: generated floors, extract or go deeper

- **Status:** Accepted
- **Date:** 2026-12-05
- **Builds on:** [ADR 0007](0007-shared-level-file-format.md), [ADR 0009](0009-campaign-handbuilt-scavenge-procedural.md)

## Context

[ADR 0009](0009-campaign-handbuilt-scavenge-procedural.md) set out a Scavenge mode of seeded procedural levels built from the zone kits the player has unlocked, and LEVEL_SYSTEMS.md sketched the generator: BSP rooms, room types per zone, budgets for enemies and items, keys before their doors, a reachability check. What a *run* is (how floors follow each other, what the score is, what dying costs) was left open. So was where the kits live: the manifest has `rooms` and `weight` tags, but nothing had filled them in.

## Decision

- **A run is a sequence of generated floors in one zone,** chosen from the zones reached in the campaign. Floor *n* is bigger and has a bigger enemy budget than floor *n − 1*, and stronger enemies and weapons come in with depth.
- **Each floor's exit asks: extract or go deeper.** Extracting banks the run's score into the ten best runs in this browser. Going deeper carries your health, armour, weapons and ammo to the next floor (as between campaign levels). **Dying loses the run's score.** This is the core decision of the mode: greed against risk.
- **Score:** 500 × depth for clearing a floor, 25 × depth per kill, 250 per secret. Deeper floors are worth much more, so pushing your luck pays.
- **Seeds:** six readable characters (no 0/O or 1/I), random by default, typed in to replay or share. The same seed, zone and depth always give the same floor.
- **Every floor has the same shape:** BSP rooms joined by corridors with some loops, a start room, and the exit room far from it. The exit room is a wing behind a keycard door (every doorway into it is locked to one colour). Deeper floors may add a vault: a dead-end room behind a second keycard, with better loot. Floors may also have a secret room behind a cracked wall, and, from floor 2, an ambush.
- **Kits are code, not manifest tags:** `src/procgen/kits.js` lists, per zone, its room types (walls, accent walls, floors, ceilings or open sky, light, props, hazard patches), corridor look, doors and enemy mix with costs. A zone's whole palette is in one readable place, written from its campaign level. A test checks every ID exists with the right role. The manifest's `rooms` and `weight` tags stay unused.
- **A floor must be finishable before anyone sees it.** The generator walks it like a player who never finds secrets: around blocking props, through keycard doors only after picking up the key. The exit, every key and every item must be reached, and the floor must pass the same level checks as hand-built levels. Failing that, it tries again with the next attempt of the same seed (rare: about 7% of floors need a second attempt, none so far more than four).
- **Generated floors are ordinary level files** ([ADR 0007](0007-shared-level-file-format.md)) in the legend layout, so `npm run procgen -- --out` saves one for the editor.

## Consequences

- Replayable runs with no new engine features: everything a floor does, a hand-built level can do.
- Zones open as the campaign reaches them (`rotline.reached` in browser storage; progress from before this change counts). `?unlock=all` opens every zone for testing.
- A new zone's art only reaches Scavenge once it's added to its kit.
- Generated floors are plainer than hand-built ones: no story beats, set pieces or bosses. That's the split ADR 0009 chose.
- Scores live in this browser only; there's no shared leaderboard.

**Update, 2026-12-25:** a bot played runs in every zone. Guns were rolled floor by floor, so about 4 runs in 10 had offered at most one new gun by floor 3, while from floor 3 on nearly a third of the ammo was for guns that hadn't been offered. Most of the bot's deaths were in those runs. Guns now follow a plan made from the seed, and ammo follows the plan. That alone made deep floors too safe (0.05 deaths on floor 5 on Normal), so from floor 3 the enemy budget climbs twice as fast. Deaths per floor afterwards were 0 on floors 1 and 2 and about 0.6 on floors 3 to 5 on Normal, and up to 1.7 on Hard. A seed from before this gives different items.

## Alternatives considered

- **Floors move through the zones** (Z1, then Z2…): a run would become a mini-campaign, and early zones would be replayed every time.
- **Dying keeps half the score:** softer, but takes the weight out of the extract-or-deeper choice.
- **Kits as manifest tags:** spread across hundreds of entries in a generated file, hard to read as a whole, and props and enemies aren't per-room tags anyway.
- **Wave Function Collapse or hand-made room templates:** better-looking rooms, but far more authoring before the first floor, and harder to guarantee that a floor can be finished.

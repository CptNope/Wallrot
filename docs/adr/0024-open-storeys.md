# 0024. See between storeys through shafts, and walk between them on real stairs

- **Status:** Accepted
- **Date:** 2026-12-24

## Context

Storeys ([ADR 0022](0022-storeys-joined-by-stairwells.md)) give a level an upstairs and a basement, but you change storey with a fade on a stairwell marker, and you can't see one storey from another. Heights ([ADR 0023](0023-floor-and-ceiling-heights.md)) give steps you can see, but only within one grid, which can't hold a room over a room. A stairwell you look down, stairs you climb into the floor above, a balcony over a hall: these need both at once.

## Decision

- A storey may have a `z`, its floor's height in wall heights over the main storey's. Storeys exactly one apart are **joined**.
- A **shaft** is a cell open in both: no ceiling on the lower storey, no floor on the upper, no wall on either. Nothing else is new in the level file.
- **Walking:** in a shaft each storey takes the other's height: the lower storey's ceiling is the upper's plus one, the upper storey's floor is the lower's minus one (`joinStoreys`, at load). Collision, the flow field, sight and shots then work unchanged on each grid. On a shaft cell, a floor at or above halfway (0.5) puts the player on the upper storey and one below it on the lower, with no fade. Enemies chasing close behind follow, as through a stairwell.
- **Drawing:** the height renderer's column walk becomes a function of the storey it walks. In a shaft, the rows whose ray crosses into the other storey inside that cell are handed to the same walk on the other storey's grid, from that cell, with the eye one wall height lower (or higher). Up to two storeys each way. Flats from every storey are shaded in the one row pass, keyed by storey and cell. The walk is drawn from the storey the eye is in, which can lead the player's own storey by a frame while the view eases up a step.

## Consequences

- Levels can have stairwells you look down, stairs you climb from one storey into the next, and holes and balconies. St. Agnes's morgue stairs are now real stairs down a stairwell off the east corridor, and the Foundry's boiler house has a catwalk round its walls.
- Enemies won't step down more than 0.8 of a wall (`MAX_DROP`), so they take stairs rather than jumping off a catwalk; their path field and steps both respect it.
- No cost where nothing shows: levels without `z` are unchanged, and since 2026-12-24 a view with no heights in it goes to the flat renderer even on a level that has them. Averaged over a whole level, the Foundry and the Wall first drew 20 to 25% slower than before their upper storeys. Walking the other storey once per row of shaft cells, not once per cell, brought that to mostly 0 to 6%, inside the 15% the roadmap allows.
- The storeys above and below the player's run as well (`runNeighbour`). Their things are drawn where they show through a shaft (each pixel a walk into another storey fills remembers that storey and how far its wall is). To them the player is a dead stand-in far away, so they ignore you, unless they see you through the shaft (`crossSight`: the line must cross between storeys in a shaft and be clear on both sides), you shoot them from it (hitscan crosses storeys the same way), or they were left behind chasing you. Then they hunt you: they make for the stairs toward your storey and cross on them as the player does, and hunters with a hitscan or projectile attack use it across the shaft when they can see you. A projectile aimed at another storey carries its height and rise (`aimed`, `Projectile.fly`) and moves to that storey's things when it crosses in a shaft; one aimed on its own storey still flies level. A thrown bomb falls to the floor under it, down a shaft if there is one (`Projectile.drop`). Each walk into another storey keeps its own see-through walls, drawn farthest first with the rest.
- A tick costs a little more where storeys are joined: St. Agnes runs both its storeys in about 0.2 ms.
- Three new level checks: a hole upstairs over a wall or ceiling below, a shaft with no floor at the bottom (errors), and a ceiling left open under an upstairs floor (a warning).

## Alternatives considered

- **A sector engine:** true rooms over rooms everywhere, but months of work and a new editor.
- **Storeys as one grid with very tall heights:** no rooms over rooms.
- **Leaving the other storey's things out, or frozen:** cheaper, but a stairwell you look down would be empty, or full of statues you couldn't shoot.

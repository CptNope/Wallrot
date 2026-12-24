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

- Levels can have stairwells you look down, stairs you climb from one storey into the next, and holes and balconies. St. Agnes's morgue stairs are now real stairs down a stairwell off the east corridor.
- No cost where nothing is joined: levels without `z` are unchanged, and the Underline benches the same as before.
- Only the storey you're on runs. Things on the storeys above and below are drawn where they show through a shaft (each pixel a walk into another storey fills remembers that storey and how far its wall is), but they wait, still, until you arrive, and shots don't cross between storeys. A see-through wall seen into another storey shows dark gaps.
- Three new level checks: a hole upstairs over a wall or ceiling below, a shaft with no floor at the bottom (errors), and a ceiling left open under an upstairs floor (a warning).

## Alternatives considered

- **A sector engine:** true rooms over rooms everywhere, but months of work and a new editor.
- **Storeys as one grid with very tall heights:** no rooms over rooms.
- **Leaving the other storey's things out:** cheaper, but a stairwell you look down would be empty until you went down it.

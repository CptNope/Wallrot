# 0023. Give cells floor and ceiling heights, drawn by a second renderer

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

Every cell had a floor at 0 and a ceiling at 1, so a level had no steps, platforms, pits or stages. Storeys ([ADR 0022](0022-storeys-joined-by-stairwells.md)) give upstairs and basements, but you can't see a change of level: a subway platform over the tracks, a loading dock, a stage. The flat renderer draws floors by rows at one height and walls one unit tall; it is fast, tuned, and pinned by a pixel-exact golden test.

## Decision

- A level may have `heights` (floor height per cell) and `ceilHeights` (ceiling height per cell), in wall heights. Empty cells are 0 and 1, so existing levels don't change.
- A level with any height is drawn by `Renderer.renderHeights`, a column renderer in the Doom style: cells along each ray, step faces, floors and ceilings per cell, the wall last, and the free rows kept per column to clip sprites. A level without heights keeps the flat renderer, untouched.
- Step faces use the higher floor's own flat, darker, instead of a texture per edge. No new art or data is needed for a level to have steps.
- Bodies climb 0.3 and need 0.75 of headroom. The flow field, line of sight, hitscan and projectiles follow heights.

## Consequences

- Levels can have steps, platforms, pits, stages and soffits. The Underline's track bed is now half a wall below its platform.
- Levels with heights cost a little more to draw: columns note which flat each pixel shows and the flats are shaded by rows afterwards. The Underline benches about 6% slower at 2× than before it had heights.
- Two renderers to keep in step: a test renders the fixture through both and requires all but 1% of pixels to match.
- See-through walls and wall decals aren't drawn by the height renderer yet.

## Alternatives considered

- **Rewrite the flat renderer to handle heights:** one renderer, but every flat level would pay the cost and the golden picture would change.
- **A sector engine:** sloped floors and rooms over rooms, but months of work and a new editor.
- **Step faces with their own wall textures per edge:** better looking, but a new grid to author for every step; can be added later as an optional override.

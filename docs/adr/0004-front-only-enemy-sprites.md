# 0004. Draw enemies from the front only in version 1

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

Doom-era enemies are drawn from 5 angles and mirrored to 8 directions. That multiplies frames: about 90 per zombie instead of about 15. AI image tools also struggle to keep one character consistent across many angles.

## Decision

Version 1 ships every enemy and boss facing the camera only (angle A1). Most zombies run straight at the player, so the front view covers almost everything players see. File names still carry `_a1` so more angles can be added without renaming.

## Consequences

- 199 enemy frames instead of about 460.
- Enemies seen from the side or behind (patrolling, fleeing) look flat. Level design favours enemies that face and chase the player.
- An optional version 2 pass adds angles A2–A5 for idle and walk only, about 260 frames. Attack, pain and death stay front-only.

## Update: version 2 started (2026-12-21)

Enemies that patrol and fight each other (raiders against the rot) are now often seen from the side, so the version 2 pass has begun, piloted on the Shambler.

- Angles live in a second asset, `<enemy>_angles`, with states `idle_a2` … `walk_a5` (files `enm_shambler_angles_walk_a3_f2.png`), like props' `_views`. The front frames keep their `_a1` names; nothing is renamed.
- Each frame is redrawn from the front frame with the same state and number by Qwen-Image-Edit-2511 with the multiple-angles LoRA, so the walk's leg pose carries over and one seed keeps the look across frames. The redraws are cut out, mirrored to face one way, scaled to the front frame's figure height, stood on its feet and palette-locked by `art-source/angles/process_angles.py`, and the high-res set is cut from them like any raw.
- The game picks the angle as for props ([ENGINE.md](../ENGINE.md#enemy-angles)): an enemy faces the way it walks, and the player sees a2–a5 (mirrored on its left) when off its front. An enemy without the asset draws its front frames from every side, as before.
- The Shambler's 24 angle frames brought the asset count to 767. On Dec 24 its hi-vis and scrubs recolours and both raiders followed (each recolour redrawn from its own front frames, since a recolour swaps colours by region, not by palette index), making 863. Every prompt now asks for a plain grey background, and a redraw that comes out on a checkerboard or scenery is discarded and redrawn (`art-source/angles/README.md`). The Runner, Spitter and the rest of the cast can follow the same route.

## Alternatives considered

- **5 angles from the start:** correct for the era, but it more than doubles the enemy art before the game is proven fun.

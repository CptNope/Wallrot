# Real-world scale pass (Dec 2026)

The renderer draws 64 sprite pixels per world unit, and a zombie is 56 px, so 1 m is about 32 px. Many props had been drawn to fill their canvas: the trash-bag pile was 1.9 m wide, oil drums and cones about 2 m tall, the IV stand, payphone and cocoon nearly 4 m.

`rescale-2026-12.json` lists one factor per asset (and the target size in metres). `rescale-2026-12.py` shrinks every frame of those assets about its bottom-centre anchor: the 1x frame is the existing high-res frame reduced by block majority and outlined, and the hd-map entry keeps its raw box with a smaller `at` (the old one is kept under `rescaled.was`). `npm run build:hd` then re-cut the 46 high-res frames from the raws; every other file in `assets-hd/` rebuilt byte-identical. Canvas sizes, file paths and collision (which comes from the canvas width) are unchanged.

Changed: 24 props and the dog (25 assets, 46 frames). Left alone: street lamps, tree, tent, sandbags, razor wire, corpses, body bag, gurney, hive pod and stalk (already plausible), the big zombies and bosses (deliberately oversized), and pickups (drawn at 0.75 by the engine's PICKUP_SCALE).

Checks: check:assets passes every file; npm test 136/136.

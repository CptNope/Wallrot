# Architecture decision records

Each ADR records one decision: the context, what was decided, and what it costs. To change a decision, add a new ADR that supersedes the old one. Don't edit an accepted ADR's decision. Copy [template.md](template.md) to start a new one.

| ADR | Decision | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-raycaster-engine.md) | A 2.5D raycaster on HTML5 canvas, not ray tracing | Accepted | 2026-12-03 |
| [0002](0002-internal-resolution-384x216.md) | Render at 384 × 216, scaled ×5 | Accepted, amended by 0016 | 2026-12-03 |
| [0003](0003-fixed-40-colour-palette.md) | One fixed 40-colour palette for all art | Accepted | 2026-12-03 |
| [0004](0004-front-only-enemy-sprites.md) | Front-only enemy sprites in version 1 | Accepted | 2026-12-03 |
| [0005](0005-ai-art-with-cleanup-pipeline.md) | AI-generated art, finished by a fixed cleanup pipeline | Accepted | 2026-12-03 |
| [0006](0006-asset-ids-and-generated-manifest.md) | Asset IDs are file names; one source file generates the manifest | Accepted | 2026-12-03 |
| [0007](0007-shared-level-file-format.md) | Editor and generator write the same level file | Accepted | 2026-12-03 |
| [0008](0008-data-driven-triggers.md) | Level scripting is data: triggers and actions, no code | Accepted | 2026-12-03 |
| [0009](0009-campaign-handbuilt-scavenge-procedural.md) | Hand-built campaign, procedural Scavenge mode | Accepted | 2026-12-03 |
| [0010](0010-placeholder-art.md) | Draw placeholder art for any missing PNG | Accepted | 2026-12-03 |
| [0011](0011-vanilla-es-modules-no-build.md) | Vanilla ES modules, no build step | Accepted | 2026-12-03 |
| [0012](0012-webgl-presenter-with-fallback.md) | WebGL filter pass (sharp scaling, bloom, scanlines) with a 2D fallback | Accepted | 2026-12-03 |
| [0013](0013-browser-level-editor.md) | A browser level editor that shares the engine, level format and level checks | Accepted | 2026-12-03 |
| [0014](0014-synthesized-audio-with-overrides.md) | Synthesize every sound in code; recordings can replace any of them | Accepted | 2026-12-03 |
| [0015](0015-html-menus-over-the-canvas.md) | Menus are HTML over the game canvas | Accepted | 2026-12-03 |
| [0016](0016-render-scale-for-the-3d-view.md) | Render the 3D view at 1× to 4×; the HUD stays 384 × 216 | Accepted | 2026-12-03 |
| [0017](0017-high-res-art-from-raw-sources.md) | Cut a 4× high-res art set from the raw AI generations | Accepted | 2026-12-05 |
| [0018](0018-detail-levels-for-high-res-art.md) | Draw high-res art through detail levels, kept as palette indices | Accepted | 2026-12-05 |
| [0019](0019-scavenge-runs.md) | Scavenge runs: generated floors, extract or go deeper | Accepted | 2026-12-05 |
| [0020](0020-decals-painted-into-floors-and-walls.md) | Paint decals into the floor and wall passes, kept per cell and per face | Accepted | 2026-12-06 |
| [0021](0021-dress-the-html-menus-in-ui-art.md) | Dress the HTML menus in the game's UI art | Accepted | 2026-12-06 |
| [0022](0022-storeys-joined-by-stairwells.md) | Stack storeys in one level file, joined by stairwells | Accepted | 2026-12-21 |
| [0023](0023-floor-and-ceiling-heights.md) | Give cells floor and ceiling heights, drawn by a second renderer | Accepted | 2026-12-21 |
| [0024](0024-open-storeys.md) | See between storeys through shafts, and walk between them on real stairs | Accepted | 2026-12-24 |
| [0025](0025-difficulty-as-multipliers.md) | Make difficulty a handful of multipliers over one balance | Accepted | 2026-12-25 |
| [0026](0026-save-the-whole-world.md) | Save mid-level by writing out the whole world | Accepted | 2026-12-25 |

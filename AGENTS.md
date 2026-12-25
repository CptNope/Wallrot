# AGENTS.md

Instructions for AI agents working in this repository. The current job is **making the art**: turning the asset list into finished, palette-locked PNGs.

## Read first

1. [`docs/ART_BIBLE.md`](docs/ART_BIBLE.md): the rules. Palette, sizes, lighting, pipeline.
2. [`assets/manifest.json`](assets/manifest.json): the work list. Every asset, every generation job, its prompt, its reference image and its output paths.
3. [`docs/PROMPTS.md`](docs/PROMPTS.md): the same prompts in reading order, if your image tool needs them pasted by hand.

## The loop

Work through `manifest.references` first, then `manifest.assets` in the order listed (tier 1, then 2, then 3). For each job:

1. **Skip it if done.** `npm run check:assets` lists what already exists. It also lists files **to redraw**: an asset with a `redraw` field whose file is still the old version it names. Those aren't done; make the new one and overwrite the file.
2. **Generate.** Use `job.prompt`, plus `job.negative` if your tool takes a negative prompt. If `job.reference` is set, attach `art-source/references/<reference>.png` as the character or image reference. Attach `assets/palette/wallrot-swatch.png` as a colour reference if your tool accepts more than one image.
3. **Save the raw output** to `art-source/<asset id>/`, unmodified.
4. **Process** it through the pipeline in the art bible: key out `#FF00FF`, downscale with nearest-neighbour, slice strips into frames, quantise to `assets/palette/wallrot.gpl` with no dithering, and clean up.
5. **Write each frame** to the exact path in `job.files`. The file name is how the game finds it.
6. **Check:** `npm run check:assets`. Fix anything it reports before moving on. It also rewrites `assets/present.json`, the list the game uses to know which PNGs exist, so commit that file with the art.
7. **High-res:** `npm run match:hd`, then `npm run build:hd`. This cuts the new frames again at 4× from their raws into `assets-hd/` ([ADR 0017](docs/adr/0017-high-res-art-from-raw-sources.md)). Commit `art-source/hd-map.json` and `assets-hd/` with the art. If the matcher reports frames "to check", leave them; they stay 1× until a human reviews them. If a merge conflicts in `art-source/hd-map.json` or `assets-hd/index.json` (two branches both added art), don't edit them by hand: run `npm run merge:hd` during the merge, then `git commit`.

Jobs with `type: "recolour"` or `type: "hand"` have `instructions` instead of a prompt. Do recolours after the source asset is finished. Leave hand-drawn jobs (fonts, logo, crosshairs, editor icons, tiny FX) for a human unless you can draw pixel art directly.

## Promotional art

Promo art (key art, social media, the comic) has its own job list: [`promo/manifest.json`](promo/manifest.json), readable in [docs/PROMO_PROMPTS.md](docs/PROMO_PROMPTS.md), with direction in [docs/PRESS_KIT.md](docs/PRESS_KIT.md) and [docs/COMIC_BIBLE.md](docs/COMIC_BIBLE.md). Work through its jobs in order, because references come first. By kind:

- **generate:** use `job.prompt` exactly, plus `job.negative`, at the aspect in `job.at`. Attach every file in `job.references`. Save raws to `job.raw`.
  - **Pixel-art jobs** (they have a `canvas`): downscale to the canvas, quantise to the palette and clean up like a sprite. Save to `job.master` and run `npm run promo:export`, which scales it to `job.file`.
  - **Comic jobs:** save the chosen image to `job.file`. Check it against the canon (scar on the **left** cheek, red bandana, costume) and generate again if it's wrong.
- **export:** `npm run promo:export` does these.
- **capture** (real screenshots and video): `npm run capture`, then `npm run promo:video`, whenever new art lands in a zone the shots show. The scripts are in `tools/capture/` (see [PRESS_KIT.md](docs/PRESS_KIT.md#screenshots-and-video)). Never generate them.
- **layout** (slides, comic pages, lettering) is for a human or an agent with a browser.
- **Never** put text, logos or speech balloons in an image. Every word is in `job.copy` and is added afterwards.
- `npm run build:promo` after editing `tools/promo-source.mjs`; never edit `promo/manifest.json` or `docs/PROMO_PROMPTS.md` by hand.

## Hard rules

- **Never change an asset ID, file path or canvas size** to make an image fit. If something can't be done as specified, stop and open an issue.
- **Every opaque pixel must be a palette colour** and alpha must be 0 or 255. The checker fails otherwise.
- **No text in images.** Signs and labels stay blank; a human letters them by hand.
- **Nothing copied.** No existing game characters, logos, insignia or brands, even if a generation drifts toward them. Regenerate instead.
- **Keep `art-source/` raw** and `assets/` finished. Don't commit unprocessed AI output into `assets/`. The raws are load-bearing: the high-res set is cut from them, so never delete or overwrite one.
- **Don't edit `assets-hd/` by hand.** It's rebuilt from the raws and `art-source/hd-map.json` by `npm run build:hd`.
- **Don't edit generated files** (`assets/manifest.json`, `docs/ASSETS.md`, `docs/PROMPTS.md`). Change `tools/asset-source.mjs` and run `npm run build:assets`.

## Quality bar

Reject and regenerate when:

- frames in a strip don't match (different face, clothes, size or proportions),
- a sprite doesn't touch the bottom edge, or a texture shows a seam when tiled 3 × 3,
- the image has perspective where it should be flat, a vignette, or a baked spotlight,
- a zombie has no glowing green eyes, or a raider does.

## Commits

One commit per finished asset or per small batch, for example `art: enm_shambler walk and idle (tier 1)`. Include the raw files in `art-source/` in the same commit.

## Code

The game itself is vanilla ES modules with no build step ([docs/ENGINE.md](docs/ENGINE.md)). Before committing code changes, run `npm test`; `tests/render.test.mjs` fails if the renderer's picture changes by a single pixel (for an intended change, `UPDATE_GOLDEN=1 npm test`). `npm run bench` measures render and simulation cost per level. After changing levels, movement or combat, `npm run playtest -- --difficulty hard` plays the campaign with a bot and reports deaths and dead ends. The game must stay playable with zero PNGs, because placeholders stand in for anything missing. Don't hard-code art; refer to assets by manifest ID. Build and change levels in the editor (`/editor/`) or by editing `levels/*.json`; `npm test` runs the same level checks the editor shows.

## Levels

Scavenge floors are generated from the zone kits in `src/procgen/kits.js` ([LEVEL_SYSTEMS.md](docs/LEVEL_SYSTEMS.md#the-procedural-generator)). When a zone gets new walls, floors or props worth seeing in Scavenge, add them to its kit; `npm test` checks the IDs.

Levels are JSON in `levels/`, listed in `levels/index.json`. The format is in [docs/LEVEL_SYSTEMS.md](docs/LEVEL_SYSTEMS.md). People build them in the editor; an agent can edit the JSON directly. Either way:

- Keep the legend-and-rows layout and the existing legend characters, so diffs stay readable.
- Run `npm test`. `tests/levels.test.mjs` runs `src/engine/validate.js` on every level and fails on any error (missing floor, open map edge, door without walls, broken trigger target, unknown asset ID).
- Every level needs a player start and a use trigger on an exit wall with an `end` action.

## Sound

Sounds are synthesized (`src/audio/synth.js`). To replace one with a recording, add the file under `assets/audio/` and list it in `assets/audio/sounds.json` (`{ "pistol": "audio/pistol.ogg" }`). Keep names from `SOUNDS`; `npm test` checks that every sound the game code uses exists.

## Setup

```sh
npm install
npm start              # play at http://localhost:8080
npm test
npm run build:assets   # only after editing tools/asset-source.mjs
npm run check:assets   # progress + rule check; add -- --tier 1 for one tier
npm run match:hd       # find where each frame was cut from its raw (art-source/hd-map.json)
npm run build:hd       # cut the 4× high-res set into assets-hd/
npm run merge:hd       # during a merge that conflicts in the high-res files: combine and rebuild
npm run build:promo    # after editing tools/promo-source.mjs (promo/manifest.json, docs/PROMO_PROMPTS.md)
npm run promo:export   # scale finished promo masters and game art to platform sizes into promo/out/
npm run capture        # screenshots and gameplay clips from the real game (needs Chrome and ffmpeg)
npm run promo:video    # cut the clips into the short videos and the 16:9 trailer
```

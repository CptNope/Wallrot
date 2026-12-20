# Batch 172: the last nine frames, made with the local ComfyUI

This batch adds the nine frames batch 171 left open, which completes the manifest (678 of 678): the single pipe bomb, the taped three-pack, the nail gun, flamethrower and pipe-bomb crate weapon pickups, and the two-frame flight sprites for the thrown pipe bomb and bottle firebomb.

## Generation

Every raw came from the local ComfyUI install (MOSS-Image SFT int8, workflow `moss-sprite_api.json`), queued through the sprite_queue add-on, one image per seed. 40 takes were made in all. The manifest prompts drew round cartoon bombs, a firing flamethrower and a chest of round bombs, so four pickups and both flight strips were re-prompted with the shape spelled out (`short straight steel pipe cylinder ... threaded screw caps ... not round`; `unlit ... no fire, no flame`; `tall glass bottle with a burning cloth rag`) and `round bomb, sphere, cartoon bomb` added to the negative. The nail gun kept its manifest prompt. The chosen raw for each asset is kept unmodified as `art-source/<id>/raw-comfy.png`; its seed, exact prompt and ComfyUI file name are in `batch-172-picks.json`.

## Processing (`batch-172-process.py`)

Magenta key, specks under 2% of the largest piece dropped, OKLab palette lock at full size, then a block-majority shrink with one scale per strip, a `n0` outline where the silhouette edge is light, and lone non-glowing pixels removed. Pickups sit bottom-centre with 1 px side clearance; weapon pickups are capped at 20 px tall to match the existing ones (11 to 18 px). The night ramp is not used. Only the flight FX may use the fire colours (x0 to x2), and only for source pixels that are light and strongly coloured, so the bottle's rag and glass stay ordinary colours.

Both flight strips are derived, and the script records how: the generated strips lay flat in both frames, so the chosen raw (for the pipe bomb, the single pipe-bomb pickup raw, which has the fuse) is turned to two angles with nearest-neighbour rotation so the object tumbles. The pipe bomb's fuse tip gets a small painted spark before the rotation. The derived strips are saved as `art-source/<id>/derived-strip.png` and are what the HD map points at.

## High-res

`batch-172-hd-config.mjs` writes locked `hd-map.json` entries from the exact source boxes, then `npm run build:hd` made the nine 4× frames. Every previously existing file in `assets-hd/` rebuilt byte-identical; the build's `report.json` was left as committed to keep this change scoped.

## Checks

`check:assets` passes every file (tier 1 151/151, tier 2 450/450, tier 3 77/77). `batch-172-loading.mjs` loads all nine frames through `AssetStore` (9 real, 0 placeholders) and checks sizes, binary alpha, side clearance, bottom anchoring of pickups and the HD sizes, index and map boxes. `npm test`: 136/136 pass. Not run: an in-browser render of the pickups and thrown projectiles.

Reproduce: `python art-source/batch-172-process.py`, `node art-source/batch-172-hd-config.mjs`, `npm run build:hd`, `node tools/check-assets.mjs`, `node art-source/batch-172-loading.mjs`.

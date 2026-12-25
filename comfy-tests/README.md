# ComfyUI test renders

Trial art made with a local ComfyUI install, kept apart from the real art. Nothing in this folder is loaded by the game, checked by `npm run check:assets` or read by the high-res tools, which only look in `assets/` and `art-source/`. To use a frame for real, follow [AGENTS.md](../AGENTS.md): raw into `art-source/<asset id>/`, finished frames to the paths in `job.files`, then `npm run check:assets`, `npm run match:hd` and `npm run build:hd`.

## Setup used

| | |
| --- | --- |
| Machine | RTX 3070 Ti Laptop GPU, 8 GB, Comfy Desktop (ComfyUI 0.47.3) |
| Model | MOSS-Image SFT `moss_image_sft_int8_convrot`, text encoder `qwen3.5_9b_w4a8_gptq` (type `moss_image`), VAE `flux2-vae_small`; Apache 2.0 |
| Sampling | Skip-layer guidance on layer 22 (0 to 0.5), KSampler `er_sde` / `simple`, 25 steps, CFG 2.5 |
| Prompts | Exactly `job.prompt` and `job.negative` from `assets/manifest.json`, no reference image (this model is text-to-image only) |
| Size | 1024 × 1024 for single sprites, 1536 × 768 for 2-frame strips, 2048 × 512 for 4-frame strips |
| Speed | About 35–45 s per image, one image at a time. Batches of 2 ran out of video memory and crawled |
| Cleanup | Key out `#FF00FF`, find each figure in the strip, scale every frame by the same amount, majority-colour downscale, lock to the Rotline palette (props without glow use the 35 non-fullbright colours), keep the eye green `x3` where it covers at least 12% of a block |

Files: [`setup/`](setup) holds the API workflow, the request lists, the palette strips and `generation-log.json` (prompt and seed for every image). Tools: [`tools/comfy.py`](tools/comfy.py) and [`tools/pixel_clean.py`](tools/pixel_clean.py), from the comfyui-sprites skill.

## Results

Each comparison sheet shows the shipped frames on the top row (when they exist) and one row per ComfyUI seed, at 4×.

| Job | Seeds | Verdict | Sheet |
| --- | --- | --- | --- |
| `enm_shambler_idle` | 72586, **60028** | Both on model, glowing eyes, frames match. 60028 is the best of the run; it has a small blood puddle at the feet that would need removing. | [compare](compare/enm_shambler_idle.png) |
| `enm_runner_idle` | **50199**, 52957 | 50199 matches the brief (tracksuit, green eyes). 52957 drifted to a jacket and work trousers. | [compare](compare/enm_runner_idle.png) |
| `enm_hazmat_idle` | 30234, 57698 | Suit and gas leaks are good, but neither has glowing eyes behind the visor, which the quality bar requires. Reject. | [compare](compare/enm_hazmat_idle.png) |
| `enm_hazmat_idle` with a prompt variant ("two glowing bright green eyes clearly visible through the visor", [`setup/requests-hazmat-eyes.csv`](setup/requests-hazmat-eyes.csv)) | 96982, 90857, **96706** | 96706 has two glowing eyes behind the visor and passes the quality bar. 90857 has a stray green mark instead of eyes; 96982 has none. Worth adding the phrase to the Hazmat prompt in `tools/asset-source.mjs`. Rendered entirely through the job queue (below), with no screen control. | [compare](compare/enm_hazmat_idle_eyes.png) |
| `enm_brute_walk` (missing in the game) | 70711, 73299 | Same character in all 4 frames, but the legs barely move, so it reads as standing rather than walking, and the eyes don't glow. Usable only as a base for hand animation. | [compare](compare/enm_brute_walk.png) |
| `prp_crate` (missing in the game) | **50207**, 7989, 21046 | 50207 passes `check:assets` and matches the barrel and dumpster. 7989 has an insignia on it (not allowed). | [compare](compare/prp_crate.png) |

Every frame in `frames/` uses only palette colours, has alpha 0 or 255 and touches the bottom edge.

## High-res (4×) versions

[`hd/`](hd) has a 4× version of every frame (256 × 256 for 64 px sprites, 384 × 384 for the Brute), built by Rotline's own `tools/hd-match.mjs` and `tools/build-hd.mjs` exactly as [ADR 0017](../docs/adr/0017-high-res-art-from-raw-sources.md) describes: the same box of the same raw, averaged, palette-locked, glowing only where the 1× frame glows. All 29 frames matched their raw with status `ok` (scores in [`hd/report.json`](hd/report.json)). [`compare/hd-vs-1x.png`](compare/hd-vs-1x.png) shows four of them next to their 1× frames.

`python3 comfy-tests/tools/hd_for_tests.py` rebuilds them. It works in a throwaway git worktree, so the real `assets-hd/` and `art-source/hd-map.json` stay untouched. When a frame is promoted for real, the normal `npm run match:hd` and `npm run build:hd` produce the same result in `assets-hd/`.

## What this shows

- **Style and consistency are strong.** Same character, size and colours across a strip, with no reference image.
- **Motion is weak.** Idle sways and walk cycles come out almost identical frame to frame. Walk, attack and death strips will need hand animation or an image-edit model (Qwen-Image-Edit-2511) posing from a key frame.
- **Glowing eyes are hit or miss** when the face is hidden (visor, helmet). Try a variant prompt that says "glowing green eyes visible through the visor" before changing `tools/asset-source.mjs`.
- **Small glowing details vanish when shrinking to 64 px** unless the cleanup keeps them; the `x3` keep rule fixes this without lighting up green skin.

## Running it without anyone at the keyboard

[`tools/sprite_queue`](tools/sprite_queue/__init__.py) is a small ComfyUI add-on. Copy it into the `custom_nodes` folder ComfyUI actually loads and restart ComfyUI once. On Comfy Desktop that is the install's own `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Installs\ComfyUI\ComfyUI\custom_nodes`, not `Documents\ComfyUI\custom_nodes`. It finds `sprite-tools/` next to ComfyUI's output folder (`Documents\ComfyUI` on Desktop) and rewrites `sprite-tools/queue/_watcher.json` every 2 s while it runs. It watches `ComfyUI/sprite-tools/queue/` for `*.job.json` files and runs `comfy.py` for them with the server's own address, writing `<job>.result.json` next to the job. It only runs `generate`, `status` and `check`, and only with paths inside `sprite-tools/`. That lets an assistant with access to the ComfyUI folder start renders and collect the results without controlling the screen:

```json
{"cmd": "generate", "cwd": "rotline", "bible": "rotline-bible.json", "requests": "requests-enemies.csv",
 "workflow": "moss-sprite_api.json", "batch": 1, "out": "raw", "only": ["enm_hazmat_idle"], "repeat": 2}
```

## Reproduce

From the Comfy Desktop terminal, in the folder with `comfy.py`:

```powershell
python comfy.py generate --bible rotline-bible.json --requests requests-enemies.csv --workflow moss-sprite_api.json --batch 1 --out raw
python pixel_clean.py slice raw\enm_shambler_idle\<file>.png --frames 2 --name enm_shambler_idle --out frames --size 64 64 --key "#FF00FF" --palette rotline-palette.png --keep "#3BFF6A" --keep-dist 130
```

# Enemy angles

Side and back views of an enemy's idle and walk ([ADR 0004](../../docs/adr/0004-front-facing-enemies.md), version 2; how the game uses them: [ENGINE.md](../../docs/ENGINE.md#enemy-angles)).

| Angle | View | Faces |
| --- | --- | --- |
| a2 | front-right quarter | the right side of the canvas, face visible |
| a3 | right side | the right side of the canvas |
| a4 | back-right quarter | the right side of the canvas, back visible |
| a5 | back | away |

The game mirrors a2–a4 for the enemy's left side.

## Making them

1. **Inputs.** For each front frame of idle and walk, crop the figure out of its high-res source (the box `art-source/hd-map.json` records for `assets/sprites/enemies/<id>_<state>_a1_f<n>.png`), put it on flat light grey `#E8E8E8` at about 86% of a 1024 × 1024 square, and grey out the magenta key.
2. **Redraw** each input with Qwen-Image-Edit-2511 and the multiple-angles LoRA (the `comfyui-3d-character` skill's `qwen_edit_angles_api.json`), one fixed seed (4242) for every frame so the look holds across the animation. Every prompt ends `, plain light grey background, no scenery`: without it Qwen paints a fake checkerboard, rubble or a whole ruined street behind many views, the back view most of all. Prompts:
   - a2: `<sks> front-right quarter view eye-level shot wide shot` plus a pose hint where the plain prompt loses the pose or barely turns: `, zombie reaching forward with both hands` for zombies (else the arms drop), `, raider holding the lit bottle` for the firebomber (else it stays nearly front-on); the rifleman needs none
   - a3: `<sks> right side view eye-level shot wide shot`
   - a4: `<sks> back-right quarter view eye-level shot wide shot`
   - a5: `<sks> back view eye-level shot wide shot`
3. **Keep the redraws** as they came out in `art-source/<id>_angles/qwen/<state>_a<k>_f<n>.png`. A take that's replaced moves to `qwen/rejected/` rather than being overwritten.
4. **Add the enemy** to `angles.json` and an `angles('<id>')` entry in `tools/asset-source.mjs`, then `npm run build:assets`.
5. **Process:** `python3 art-source/angles/process_angles.py <id>`. It first checks each redraw's background: if more than 1% of it isn't the flat grey (clean redraws come out around 0.3%, ones on a checkerboard or scenery 2 to 65%), the frame is discarded, any earlier copy of it removed, and it's listed in `redo.json` to redraw. The game only uses an angle whose frames are all there, so a gap shows the front view rather than a flicker. Otherwise it cuts each redraw out (and writes the keyed cutout next to the redraws as the high-res source), mirrors side and back-quarter frames that face left, scales to the front frame's figure height, stands it where the front frame stands, palette-locks it to the colours of the enemy's front frames, and records the `hd-map.json` entry.
6. `node tools/check-assets.mjs`, `npm run build:hd`, `npm test`, and look at the frames side by side with the front ones before committing.

`angles.json` can list frames to mirror by hand (`"flip": ["walk_a2_f3"]`) or to leave as they are (`"keep": [...]`) when the facing check gets one wrong.

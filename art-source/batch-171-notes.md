# Batch 171: remaining Tier3 art

One delivery batch adds18 frames across9 assets: wall blood spray, five-finger handprint smear, overhead scorch, impact hole, dark-water puddle, four expanding shockwave rings, four dirt-burst phases, two tumbling brass casings and three electrical sparks.

Generated source art uses the built-in image_gen tool. The first shockwave raw was rejected in review for interior speckles; raw-v1 is preserved alongside the selected raw-v2. Alpha128 thresholding gives the selected rings clean transparent centres. All8 generated PNG sources are preserved unmodified. Exact manifest jobs, prompts and replacement prompt are in batch-171-prompts.json and batch-171-generation-status.json.

The casing and spark jobs explicitly call for hand pixel art. They were drawn directly at16×16 using original pixel coordinates in batch-171-process.py; all5 source PNGs are included. The official HD pipeline retains these tiny hand jobs at1×. The other13 frames have official source-derived4× versions.

Processing follows the art bible: binary alpha, nearest-neighbour resizing, exact palette without dithering, restricted blood/soot/neutral/water/earth ramps for non-emissive art. Native16×16 impact cracks were reconnected where NN sampling dropped the thin source lines. Only spark pixels use the emissive ramp. Decals retain margins on all four sides; FX centres/scales are consistent across each strip, with the dirt baseline shared and ring diameters increasing. All sources are separate from shipped art.

Scoped match:hd ran for all new generated IDs, followed by reviewed locked source boxes and normalPalette restrictions and official build:hd. All536 previous HD PNGs and prior HD map/index entries remain unchanged. Native and HD review sheets plus native animation-loop GIFs are in the ZIP. No gameplay or kit code changed.

Actual AssetStore loading verifies18 real frames and zero placeholders. Native/HD dimensions, alpha/palette, margins, tags, distinct frames, expanding ring bounds and dirt eruption phases pass. check:assets passes every existing file; all34 tests in this partial local workspace pass. The full upstream suite and in-game effect rendering were not run. The local partial engine predates upstream decal rendering.

Completion: tier1 151/151; tier2 443/450; tier3 75/77; total669/678. Nine frames remain blocked:
- Seven previously deferred tier2 frames: pkp_ammo_pipebomb, pkp_ammo_pipebomb_x3, wpk_nailgun, wpk_flamer, wpk_pipebomb and two fx_pipebomb_fly frames. No retries in this batch.
- Two fx_firebomb_fly frames: image generation rejected at output moderation, category illicit, request ecc6015f-05cf-4ee6-8d1e-7476f5c4c3cb. No substitute or retry.

Scavenge capture was attempted and blocked by missing playwright-core. No screenshots, clips or promotional video fabricated or refreshed. Parent79d07d073515828121b578e33145df67967d8f65.

Reproduce: python art-source/batch-171-process.py; scoped match:hd for the generated IDs; node art-source/batch-171-hd-config.mjs; npm run build:hd; node tools/check-assets.mjs; node art-source/batch-171-loading.mjs; python art-source/batch-171-preview.py.


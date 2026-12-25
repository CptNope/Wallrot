# Roadmap

## After the rename

The game was renamed from Rotline to Wallrot in December 2026 ([CHANGELOG](CHANGELOG.md)). Code, levels, docs, the press page, the logo and comic #1 are done. In order, because each step uses the one before:

1. [x] **Rename the repository** on GitHub (Settings → General → Repository name: `Wallrot`). Git remotes and github.com links redirect; the GitHub Pages address does **not**, so `cptnope.github.io/Rotline/` stops working and the game moves to `cptnope.github.io/Wallrot/`. To keep old links alive, create a new, empty repository called `Rotline` with Pages on and one `index.html` that redirects to the new address.
2. [x] **Redraw the logo family** (`ui_logo`, `ui_logo_mark`, `ui_logo_mark_small`, `ui_logo_mono`) to the WALLROT construction in [ART_BIBLE.md](docs/ART_BIBLE.md#logo). They're hand jobs; `npm run check:assets` lists them as to redraw, and they're hidden from the game until the new files land.
3. [x] **Re-export the brand art:** `npm run promo:export` (logo ×4/×8, the one-colour logo, the mark and avatar).
4. [x] **Re-letter comic #1:** `python art-source/promo/issue-01-production/build.py`, then `validate.py`. The scripts already say WALLROT and end on *THE WALL. / NEXT: FORTY-ONE DAYS.*; the cover and the back-cover ad take the new logo from the exports. Then point the press page and `promo/comic/issue-01/README.md` at `wallrot-issue-01-day-zero-reader.pdf` and delete the two `rotline-issue-01-*.pdf` files.
5. [ ] **Recapture and recut the video:** `npm run capture`, then `npm run promo:video`. The title shot shows the logo, and the end cards and captions now say WALLROT, THE WALL and the new address. (The videos in `promo/video/` still end on ROTLINE and the old address.)
6. [ ] **Rename anywhere outside the repo:** the itch.io page is up at [cptnope.itch.io/wallrot](https://cptnope.itch.io/wallrot); still to do: social handles, the domain (wallrot.com looked unregistered in December 2026; confirm at a registrar).

---

Phases in order, with the art each one needs. No dates yet: each phase ends at a gate, not a deadline. Art progress is tracked by `npm run check:assets`.

```mermaid
flowchart LR
    P0[0 Foundations<br/>docs, manifest, palette]:::done --> P1[1 Prove the pipeline<br/>3 assets]:::done
    P1 --> P2[2 Engine core]:::done
    P2 --> P3[3 Level editor]:::done
    P3 --> P4{4 Vertical slice<br/>tier 1: 151 images<br/>Is it fun?}
    P4 -- yes --> P5[5 Campaign Z2-Z7<br/>levels done, tier 2 art 98%]
    P4 -- yes --> P6[6 Scavenge mode<br/>procedural generator]:::done
    P5 -- each zone kit --> P6
    P5 --> P7[7 Polish<br/>tier 3: 77 images, 44 drawn]
    P6 --> P7
    P7 -.-> P8[8 Optional<br/>5-angle enemies]
    P4 -- no --> P2
    classDef done fill:#52663B,color:#F2ECE0,stroke:#34452A
```

## Phase 0: Foundations ✅

- [x] Art bible, design doc, level-systems doc and ADRs
- [x] Asset source list, generated manifest, asset list and prompt book (649 images)
- [x] 40-colour palette files and swatch
- [x] Asset checker (`npm run check:assets`)

## Phase 1: Prove the pipeline ✅

Gate: three finished assets look like one game, in the real engine.

- [x] `tex_z1_brick_a` through the full pipeline
- [x] `enm_shambler_ref` reference sheet
- [x] `enm_shambler` walk strip (4 frames)
- [x] A raycaster that shows them (the engine picks up new PNGs on reload)
- [x] Review in the engine: the palette and templates held up; the problems found (weapon placement, hit boxes, missing reload frames) were fixed in code

## Phase 2: Engine core ✅

Gate: a test map you can walk, with sprites, doors and the status bar. See [docs/ENGINE.md](docs/ENGINE.md).

- [x] Raycaster with floor and ceiling casting at 384 × 216 ([ADR 0001](docs/adr/0001-raycaster-engine.md), [ADR 0002](docs/adr/0002-internal-resolution-384x216.md))
- [x] Billboard sprites, distance shading, per-cell light, fullbright colours, sky panorama
- [x] Manifest-driven asset loader with placeholder art ([ADR 0010](docs/adr/0010-placeholder-art.md))
- [x] Movement, collision, sliding doors with jambs, switches, keycards, secret doors
- [x] Level file loader ([ADR 0007](docs/adr/0007-shared-level-file-format.md)) and trigger runner ([ADR 0008](docs/adr/0008-data-driven-triggers.md))
- [x] All 8 weapons, enemy AI for every enemy and boss type (wake, chase with flow field, attack, pain, death, gibs)
- [x] Status bar, reactive portrait, messages, automap, death and level-complete screens
- [x] Test suite (`npm test`)
- [x] Look up and down, pixel-accurate aiming
- [x] Video presets: sharp scaling, bloom, scanlines ([ADR 0012](docs/adr/0012-webgl-presenter-with-fallback.md))
- [x] Gear carries between levels
- [x] Turn on GitHub Pages: Settings → Pages → Deploy from branch `main`, folder `/` (root)

## Phase 3: Level editor ✅

Gate: the Main Street level can be built and played from the editor. See [LEVEL_SYSTEMS.md](docs/LEVEL_SYSTEMS.md#the-editor) and [ADR 0013](docs/adr/0013-browser-level-editor.md).

- [x] Grid painting for walls, floors and ceilings from the manifest (brush, rect, flood fill, pick)
- [x] Thing placement with sprite icons and `ed_icons` markers
- [x] Trigger rectangles, use triggers and action lists; light areas
- [x] Live problem list from the shared level validator
- [x] Playtest in the engine from the editor, from the start or the cursor
- [x] Save and load in `levels/`, undo and redo, autosave

## Phase 4: Vertical slice (tier 1: 151 images)

Gate: one scripted Main Street level that's fun to replay. If it isn't, go back to the engine, not forward to more art.

- [x] All tier 1 art (`npm run check:assets -- --tier 1` at 100%)
- [x] Fire axe, pistol and shotgun
- [x] Shambler and Runner, plus shared gibs
- [x] Main Street level: shop, alley, corridor, key door, secret, exit (`levels/z1_main_street.json`)
- [x] Scripted ambushes, a power failure, a lever-locked door and a collapsing barricade
- [ ] Polish Main Street in the editor once its art is in
- [ ] Playtest: is it fun?

## Phase 5: Campaign, Z2 to Z7 (tier 2): levels done, art in progress

All seven levels are built and playable start to finish, with an ending. What's left is tier 2 art. One zone at a time: its textures, then its enemies, then its boss, so every zone ships complete and playable.

- [x] Z2 The Overpass, layout and scripting (`levels/z2_overpass.json`)
- [x] Z3 St. Agnes Hospital, layout and scripting (`levels/z3_st_agnes.json`)
- [x] Z4 The Underline, plus the Abomination (`levels/z4_underline.json`): floors that slow and burn, a `floor` action, enemy death and half-health hooks, boss health bar and enrage
- [x] Z5 The Foundry (`levels/z5_foundry.json`): a hub with three breakers in any order (`requires.fired`)
- [x] Z6 The Wall, plus the Warden (`levels/z6_wall.json`): a cover fight against a ranged boss; `wake` action
- [x] Z7 The Bloom, plus the Hive Heart (`levels/z7_bloom.json`): an armoured boss whose tendrils must be cut first (`shielded` flag, `shield` action), boss summons, an ending screen
- [x] Remaining weapons: sawn-off, rifle, nail gun, flamethrower, pipe bombs (all in the game; art finished for all five)
- [ ] All tier 2 art (`npm run check:assets -- --tier 2` at 100%). **443 / 450 (98%)**

## Phase 6: Scavenge mode ✅

Seeded runs of generated floors in the zones reached in the campaign ([ADR 0009](docs/adr/0009-campaign-handbuilt-scavenge-procedural.md), [ADR 0019](docs/adr/0019-scavenge-runs.md)).

- [x] Seeded BSP rooms and corridors (`src/procgen/generate.js`)
- [x] Room types per zone, as kits in `src/procgen/kits.js` (instead of manifest tags)
- [x] Texture, prop, enemy and item placement by budget, growing with depth
- [x] Keycard exit wing, vaults, secret rooms, ambushes; reachability check
- [x] Run structure: floors, extract or go deeper, score, best runs, zone unlocks
- [ ] Playtest the balance: budgets, score, how deep a good run goes

## Phase 7: Polish (tier 3: 77 images)

- [x] Screamer and Raider firebug
- [x] Decals: placed in levels and left by play (bullet holes, blood, scorch), drawn into the floor and wall passes ([ADR 0020](docs/adr/0020-decals-painted-into-floors-and-walls.md))
- [ ] Remaining textures, props and FX
- [x] Sound and music, synthesized ([ADR 0014](docs/adr/0014-synthesized-audio-with-overrides.md))
- [ ] Recorded or generated sounds to replace the synthesized ones where they fall short (`assets/audio/sounds.json`)
- [x] Settings menu: video, volumes, mouse, view bob, invincible, FPS
- [x] Continue from the last campaign level reached
- [x] Level import and export in the game
- [x] Gamepad and touchscreen controls
- [ ] Save games mid-level, key rebinding, more accessibility options (subtitles for sounds, flash reduction)

## High-res art (alongside phases 4 to 7)

[ADR 0017](docs/adr/0017-high-res-art-from-raw-sources.md). Optional in the game: a setting, with today's art as the default on slower devices.

- [x] Match every shipped frame to its raw and box (`npm run match:hd`)
- [x] Build the 4× palette-locked set (`npm run build:hd`): 399 frames and 32 recolours, 6.2 MB
- [x] Review page (`/tools/hd-review.html`)
- [ ] Review the set; mark any frame that should stay 1×
- [x] Engine: detail levels per texture, picked per wall column, floor row, sprite, sky and weapon; kept as palette indices with a 64 MB expansion cache; streamed in from workers ([ADR 0018](docs/adr/0018-detail-levels-for-high-res-art.md))
- [x] Settings → Art detail: Auto, Classic, High (Auto: High unless no WebGL or under 4 GB of memory)
- [ ] Better 1× frames: shrink the raws with averaging instead of nearest-neighbour, keeping hand-made glow

## Launch: intro, press kit, comic

Art direction in [ART_BIBLE.md](docs/ART_BIBLE.md#intro-and-title-screen) ([menus](docs/ART_BIBLE.md#menus-and-ui)), [PRESS_KIT.md](docs/PRESS_KIT.md) and [COMIC_BIBLE.md](docs/COMIC_BIBLE.md); jobs in [PROMO_PROMPTS.md](docs/PROMO_PROMPTS.md).

- [x] Intro (six story cards) and layered title screen: art direction and asset jobs
- [x] Intro art (`ui_intro_*`)
- [ ] Layered title art (`ui_title_*`)
- [x] Game: play the intro before the first New game, and the layered title with sweeping floodlights
- [ ] Title polish: scrolling clouds, flickering fires, the bandana catching the light
- [x] Menus and UI: art direction, asset jobs, and the menus dressed in them (placeholders until the art exists) ([ADR 0021](docs/adr/0021-dress-the-html-menus-in-ui-art.md))
- [ ] Menu art (`ui_panel`, `ui_button`, `ui_slider`, `ui_slider_knob`, `ui_checkbox`, `ui_menu_cursor`, `ui_icons_touch`), `ui_intermission_bg`, `ui_ending_bg`
- [ ] Gamepad button prompts (A, B, X, Y…) drawn as icons in the HUD and the Controls screen
- [x] Logo direction, "The Line": construction, mark, one-colour version, sketch ([ART_BIBLE.md](docs/ART_BIBLE.md#logo)); browser icon from the mark
- [ ] Redraw `ui_logo` to the new direction; draw `ui_logo_mark`, `ui_logo_mark_small` and `ui_logo_mono`
- [x] Press kit: fact sheet, descriptions, brand, formats, social posts and video storyboards
- [x] Logo and avatar exports (`npm run promo:export`)
- [ ] Key art (five compositions) and zone backdrops; platform images
- [x] Screenshots and the six short videos, captured from the game (`npm run capture`, `npm run promo:video`)
- [ ] Capture again once St. Agnes and the Bloom have their last walls and props
- [ ] Carousels and Stories
- [x] Comic: series plan, look, cast, Issue #1 script (30 panels)
- [ ] Comic reference sheets; Issue #1 cover, panels, pages and social cut
- [x] Script Issues #2–#6 (144 panels, plus covers)
- [ ] Comic issues #2–#6: new reference sheets, covers, panels, pages
- [x] Comic reference sheets for the cast, the key props, creatures and places (local ComfyUI; see the [art pipeline page](https://cptnope.github.io/Wallrot/pipeline/#w-comics))
- [ ] Redo four creature sheets: crawler, dog, hiveheart, soldier
- [x] Comic workflow v2, tested on #2: MOSS-Image draws 3 takes per panel, a face-recognition picker (OpenCV YuNet + SFace) keeps the best likeness, weak faces get a face-only touch-up, and balloons are placed around faces
- [ ] Full WALLROT run of issues #1–#6 with workflow v2 (about 16 hours unattended), with a contact sheet per issue to override picks
- [ ] Editable comic pages: the comic build also writes each page as a layered PSD (panel art, and every balloon, caption and sound effect as its own group with editable text). Pages are edited by hand in [PhotoCraft](https://github.com/storytold/photocraft) (Krita or Photopea as fallbacks), and a sync-back script reads balloon positions and retouched art from the edited PSD into the issue file, so hand edits survive every rebuild. First test: one page round-trip with the comic font installed
- [x] Press kit page on the site (`/press/`)
- [x] Art pipeline page on the site (`/pipeline/`): sprite method comparisons, the comic, music and sound effect players, the toolchain and plans

## Phase 8: Optional

- [ ] 5-angle idle and walk for every enemy, about 260 frames ([ADR 0004](docs/adr/0004-front-only-enemy-sprites.md))
- [ ] Procedural filler levels inside the campaign

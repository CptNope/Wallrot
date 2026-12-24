# Wallrot art bible

The rules every sprite and texture follows. The full asset list is in [ASSETS.md](ASSETS.md), every ready-to-paste prompt is in [PROMPTS.md](PROMPTS.md), and both are generated from [`tools/asset-source.mjs`](../tools/asset-source.mjs).

**At a glance:** 863 images, 151 of them in the tier 1 vertical slice. One 40-colour palette. 64 × 64 textures. Billboard sprites anchored bottom-centre. Front-facing enemies in version 1; the Shambler, its recolours and both raiders also have side and back views (ADR 0004, version 2). Every image starts as an AI generation and is finished by hand, except the turning views of boxy props, which are rendered from a 3D model of the prop (see `art-source/views/`), and enemy angle views, redrawn from the enemy's own front frames (see `art-source/angles/`).

- [Art direction](#art-direction)
- [Palette](#palette)
- [Rules every asset follows](#rules-every-asset-follows)
- [Technical specs](#technical-specs)
- [Pipeline](#pipeline)
- [High-res art](#high-res-art)
- [Intro and title screen](#intro-and-title-screen)
- [Menus and UI](#menus-and-ui)
- [Logo](#logo)
- [Promotional art](#promotional-art)
- [Prompt templates](#prompt-templates)
- [Rules for level systems](#rules-for-level-systems)
- [Appendix: the brief this bible was written from](#appendix-the-brief-this-bible-was-written-from)

## Art direction

A grimy, desaturated 1990s boomer shooter. Warm rust and concrete for the world, sick green and dried blood for the dead, and a handful of fullbright colours for anything that glows. The look comes from three locks: one palette, flat lighting and a fixed pixel density. Without them, 600 separate AI generations would never look like one game.

### What finished art looks like

The finished art is the best guide to the look: match it. These sheets are the game's own sprites at whole-number scales (rebuilt with `npm run build:readme-art`).

![The cast: Shamblers in three outfits, Runner, Crawler, Spitter, Screamer, Hazmat, Rot Hound, Bloater, Riot Brute and two raiders](img/cast.png)

![Each zone's walls, from the shared set to the Bloom](img/zones.png)

Notice what they share: a dark outline, light from the top-left, colour from the palette only, no smoothing, and grime everywhere. The dead have glowing green eyes; the living don't.

## Palette

40 colours in 8 ramps, dark to light. The files are in [`assets/palette/`](../assets/palette/):

| File | Use |
| --- | --- |
| `wallrot.gpl` | Load in Aseprite (Palette → Load), GIMP, Krita or LibreSprite |
| `wallrot.hex` | Lospec and most web tools |
| `wallrot-swatch.png` | Attach to the image AI as a colour reference |

![The 40-colour palette, eight ramps](../assets/palette/wallrot-swatch.png)

| Ramp | Hex, dark → light | Used for |
| --- | --- | --- |
| Neutral `n0–n7` | `#0B0A0C` `#1A1820` `#2B2A33` `#45434D` `#6B6873` `#9A97A0` `#CFCBD0` `#F2ECE0` | Outlines, metal, shadows, UI text |
| Rust and earth `r0–r5` | `#2A160F` `#4A2617` `#6E3A1F` `#9A5A2C` `#C4853F` `#E0B46A` | Brick, rust, wood, dirt |
| Concrete and khaki `c0–c3` | `#3B382C` `#5C5843` `#827C5E` `#AAA37F` | Concrete, military gear, sandbags |
| Rot green `g0–g4` | `#1F2A1A` `#34452A` `#52663B` `#789152` `#A8B878` | Zombie skin, mould, the Bloom, dead grass |
| Blood `b0–b3` | `#2E0A0C` `#5A1014` `#8C1C1E` `#C03028` | Blood, gore, red keycards, warning paint |
| Flesh and bone `f0–f3` | `#5E3D33` `#8F6450` `#C4987A` `#E6CFAE` | Living skin, player hands, bone, paper |
| Night and cold `k0–k3` | `#10182A` `#1F3048` `#35506E` `#5F86A6` | Skies, water, glass, steel highlights |
| Fullbright `x0–x4` | `#FF9A2E` `#FFD25A` `#FFF3B0` `#3BFF6A` `#B6FF3A` | Fire, sodium lamps, muzzle flash, acid, zombie eyes |

## Rules every asset follows

- **Light** comes from the upper left: one step of highlight, one or two steps of shadow. Textures carry no cast shadows and no spotlights, because the engine adds distance shading on top.
- **Fullbright colours** (`x0–x4`) are never darkened by the engine. Use them only for things that emit light: fire, lamps, screens, acid and zombie eyes. Glowing eyes keep enemies readable in dark corridors.
- **Outlines:** sprites get a selective 1 px outline in `n0` or the darkest colour of their own ramp. Textures get none.
- **Readability:** enemies are green and red; walls are rust, grey and khaki. Never paint a wall in the rot-green ramp outside the Bloom (Z7), or zombies will vanish against it.
- **Dithering:** ordered 2 × 2 dithering is allowed on skies and large textures only, never on sprites.
- **Gore:** 1990s level, meaning chunky red pixels and cartoon gibs, not realistic wounds.
- **Text:** never generated. Signs are made blank and lettered by hand in the pixel font.
- **Originality:** every character and design is original. Prompts say "1990s boomer shooter" instead of naming real games, so the AI doesn't copy existing game art. No real logos, insignia or brands.

## Technical specs

The engine renders at **384 × 216** ([ADR 0002](adr/0002-internal-resolution-384x216.md)). On screen it's scaled up with sharp-bilinear filtering, so pixels stay crisp at any size (×5 at 1080p), and the Arcade preset adds bloom to fullbright colours ([ADR 0012](adr/0012-webgl-presenter-with-fallback.md)). The 3D view can also render at up to 4× (Settings → Render resolution, [ADR 0016](adr/0016-render-scale-for-the-3d-view.md)), so walls and sprites seen from a distance keep more of their texels; the HUD and weapons stay at 384 × 216. Judge art at ×1 and ×5 with the Clean preset, at render resolution 1× and 3×. One map cell is 64 × 64 texels.

### Canvas sizes

| Asset class | Canvas (px) | Anchor | Notes |
| --- | --- | --- | --- |
| Wall texture | 64 × 64 | — | Tiles left-right and top-bottom |
| Floor and ceiling | 64 × 64 | — | Straight top-down view, tiles every way |
| Sky panorama | 1024 × 160 | — | 1024 px = 360°, wraps left-right |
| Standard enemy | 64 × 64 | Bottom-centre | Adult figure about 56 px tall; crawlers and dogs sit in the lower half |
| Large enemy | 96 × 96 | Bottom-centre | Bloater, Riot Brute |
| Boss | 160 × 160 | Bottom-centre | Hive Heart is 192 × 192; its tendril is 64 × 128 |
| Pickup | 32 × 32 | Bottom-centre | One fullbright glint pixel so it reads in the dark |
| Weapon pickup | 64 × 32 | Bottom-centre | Side view, lying on the floor |
| Prop | 64 × 64 · 64 × 128 tall · 128 × 64 wide | Bottom-centre | Size listed per prop |
| First-person weapon | 192 × 128 | Bottom-centre of screen | Same gloved hands on every weapon |
| Muzzle flash | 192 × 128 | Same as its weapon | Separate overlay, fullbright colours only |
| FX | 16 × 16 · 32 × 32 · 64 × 64 · 96 × 96 | Centre | Size listed per effect |
| Status bar | 384 × 32 | Bottom of screen | Full screen width |
| Survivor portrait | 32 × 32 | — | Sits in the centre of the status bar |

### Angles

- **Version 1: front only (A1).** Most zombies run straight at you, so the front view covers what players see almost all the time ([ADR 0004](adr/0004-front-only-enemy-sprites.md)).
- **Version 2, optional: 5 angles for idle and walk only.** A1 front, A2 front-left 45°, A3 left 90°, A4 back-left 135°, A5 back. The engine mirrors A2–A4 for the right-hand side. Attack, pain and death stay front-only. This adds about 260 frames and is not in the totals.

### Animation states

| State | Code | Frames | Loops | Speed |
| --- | --- | --- | --- | --- |
| Idle | `idle` | 2 | Yes | 4 fps |
| Walk or chase | `walk` / `run` / `crawl` | 4 | Yes | 8 fps |
| Melee attack | `atk` / `bite` | 3 | No | 10 fps |
| Ranged attack | `shoot` / `spit` / `throw` / `scream` | 2–3 | No | 10 fps |
| Pain | `pain` | 1 | No | Held for 150 ms |
| Death | `die` | 5 | No; the last frame stays as the corpse | 10 fps |
| Gib death | `gib` | 6, one sheet shared by all humanoids | No | 12 fps |

A standard melee zombie is 15 frames: 2 idle + 4 walk + 3 attack + 1 pain + 5 death.

Weapons have no raise or lower frames. The engine slides the idle frame down and up, and adds the walk bob.

### File names and folders

The asset ID is the file name. Characters and weapons add the state, enemies and bosses add the angle, and anything with more than one frame adds the frame number:

```text
tex_z1_brick_a.png                     single image
flr_water_f1.png … flr_water_f4.png    animated texture
wpn_shotgun_pump_f2.png                weapon state, frame 2
enm_shambler_walk_a1_f3.png            enemy state, angle 1 (front), frame 3
```

```text
assets/
  manifest.json      every asset, job, prompt and output path (generated)
  palette/           wallrot.gpl, wallrot.hex, wallrot-swatch.png
  textures/walls/    tex_*
  textures/flats/    flr_*  cel_*
  textures/sky/      sky_*
  sprites/enemies/   enm_*
  sprites/bosses/    bos_*
  sprites/pickups/   pkp_*  wpk_*
  sprites/props/     prp_*  dcl_*
  sprites/doors/     int_*
  sprites/fx/        fx_*
  weapons/           wpn_*
  ui/                ui_*
  editor/            ed_*   editor only, never shipped
art-source/          raw AI outputs and reference sheets, never shipped
  hd-map.json        which raw and box each shipped frame was cut from (npm run match:hd)
assets-hd/           the same frames at 4×, cut from the raws (npm run build:hd)
```

**Export rules:** PNG, alpha either fully on or fully off, every opaque pixel an exact palette colour, lowercase file names. `npm run check:assets` enforces all of these.

## Pipeline

AI image tools draw fake pixel art: soft edges, a pixel grid that drifts, and hundreds of colours. Treat every generation as a sketch that gets cut down to size, locked to the palette and touched up by hand. Expect to throw away 1 to 2 generations for every keeper. Animation frames need the most hand work.

```mermaid
flowchart LR
    R[Reference sheet] --> G[Generate large<br/>1024 px, magenta bg]
    G --> K[Key out magenta]
    K --> D[Downscale<br/>nearest-neighbour]
    D --> Q[Quantise to<br/>wallrot.gpl]
    Q --> C[Hand cleanup]
    C --> S{Texture?}
    S -- yes --> T[Seam test 3×3]
    T -- seams --> C
    T -- clean --> V
    S -- no --> V[npm run check:assets]
    V -- fails --> C
    V -- passes --> A[Commit to assets/]
```

1. **Lock references first.** Before any frames, generate the reference sheet for the asset (listed in [ASSETS.md](ASSETS.md#references-art-source-only)). Attach it as the character or image reference for every frame of that asset.
2. **Generate large.** Ask for 1024 px output. The fake pixels are cleaned up in step 5.
3. **Generate strips, not single frames.** Every multi-frame job in [PROMPTS.md](PROMPTS.md) already asks for one horizontal strip. Frames made in one image share colours and proportions far better than separate generations do. Slice the strip afterwards.
4. **Key out the background.** Remove the flat magenta (`#FF00FF`) at about 30 tolerance before any other step, so magenta can't bleed into the palette.
5. **Downscale with nearest-neighbour.** Find the AI's fake pixel size (often 8 or 16 px), divide by it, then fit to the canvas in the specs. Never use bilinear resizing.
6. **Quantise to the palette.** Convert to indexed colour using `wallrot.gpl` with dithering off. In Aseprite: Sprite → Color Mode → Indexed with the palette loaded.
7. **Clean up by hand** in Aseprite, Pixelorama or LibreSprite. Remove stray pixels, fix the outline, put the feet on the bottom row, and check frame alignment with onion skin.
8. **Seam-test textures.** Preview the tile 3 × 3 (Aseprite's tiled mode). Offset it by 32 px with wrap-around, repaint the visible cross, then offset back.
9. **Check and export.** Run `npm run check:assets`, then commit the PNG to `assets/` and the raw generation to `art-source/`.
10. **Build the high-res version.** `npm run match:hd` finds where the new frames were cut from their raw, and `npm run build:hd` cuts them again at 4× into `assets-hd/`. Look at them on the review page (`npm start`, then `/tools/hd-review.html`). See [High-res art](#high-res-art).

## High-res art

`assets-hd/` holds every frame drawn in the 3D view again at 4× the pixel density, cut from the same raw generation as the shipped frame ([ADR 0017](adr/0017-high-res-art-from-raw-sources.md)). The rules are the shipped rules: palette colours only, alpha on or off, the same anchor. The tools do the work, but they depend on the raws, so:

- **Save every raw, unmodified, in `art-source/<asset id>/`,** named after its state (`walk-raw.png`). The matcher tries a frame's own state first.
- **Keep figures in strips evenly spaced** and separated by magenta, as the prompts ask. Grids work too.
- **Hand edits carry over** when a frame is an edit of another frame of the same asset (a lever moved, a light recoloured): the edited pixels are painted onto the high-res frame as 4 × 4 blocks.
- **Glow carries over:** a high-res pixel can only glow where the shipped frame glows, and every glowing shipped pixel stays glowing.
- **Frames that don't match** (drawn by hand, or made from a generation that wasn't saved) stay 1×. So do the HUD, fonts and menus.

An HD map entry can set `variantOf` to another shipped asset path for a sparse native edit that must retain its base, such as a secret-wall crack. The builder copies the finished HD base and applies the changed native texels as 4 × 4 blocks. Base and variant must have matching canvases; edits affecting more than a quarter of the image content are rejected.

An HD map entry can set `normalPalette` to a non-empty array of non-emissive palette indices when a specific ramp is required. For grey smoke, `[0,1,2,3,4,5,6,7]` keeps all non-glowing samples in the neutral ramp, including blended source tones. Entries without this field keep the normal full-palette quantization; glow handling is unchanged.

An entry can also set `glowPalette` to a non-empty array of emissive indices to constrain the sampled glow hue. Acid can use `[38,39]` to exclude warm fire colours. The list must include every emissive colour in the native frame so the glow-preservation pass retains the same restriction. Entries without this field keep their existing glow quantization.

On the review page, tick **Keep at 1×** for any frame whose high-res version looks wrong, download the map over `art-source/hd-map.json`, and run `npm run build:hd`. To fix a match by hand, edit its `raw` and `box` in the map and add `"locked": true`.

Every art batch rewrites `art-source/hd-map.json` and `assets-hd/index.json`, so two branches that both add art conflict there. Don't resolve those by hand: during the merge, run `npm run merge:hd`. It keeps both sides' entries, rebuilds the set and stages it. (`assets-hd/report.json`, which only the review page reads, isn't committed; `npm run build:hd` writes it.)

## Intro and title screen

The first minute of the game: a short story intro, then a title screen that moves. Its art is in the asset list like everything else (`ui_intro_*`, `ui_title_*`).

**Intro.** Six story cards play before the first *New game*, about five seconds each, with a slow push-in and a crossfade. Any key skips the card and Esc skips the intro. *Intro* on the title screen replays it. Each card is a full 384 × 216 scene in the `scene` template, so they read as one sequence with the title. The game types the caption over the bottom fifth in the small font, so that strip stays dark and calm in the art. No text is ever in the image.

| Card | Scene | Caption |
| --- | --- | --- |
| `ui_intro_bloom` | A pale green spore cloud billowing from a hospital at night, ambulances below | Eleven years ago, something bloomed under St. Agnes Hospital. |
| `ui_intro_rise` | The dead walking toward you past a burning car | We called it the Rot. The dead got up and kept walking. |
| `ui_intro_wall` | The quarantine wall, floodlights sweeping a crowd | The army ringed the city with concrete and floodlights. The Wall. |
| `ui_intro_fall` | The checkpoint breached, trucks burning, fungus on the sandbags | Then the Wall fell, and nobody came back for the rest of us. |
| `ui_intro_years` | The scavenger's hideout: a field radio glowing beside a candle | Eleven winters of scavenging. Then the radio spoke. |
| `ui_intro_road` | The scavenger from behind at the start of Main Street, the wall on the horizon | Evac flies from beyond the wall. Seven zones away. |

The last card cuts to the title on the same view, so the intro hands straight over to it. The comic tells the same story at length ([COMIC_BIBLE.md](COMIC_BIBLE.md)), and these captions match it.

**Title screen in layers.** `ui_title_bg` is one flat picture. The layered title splits it into four layers that the game moves at different speeds as the camera drifts slowly sideways, plus one floodlight beam:

| Layer | What | Motion |
| --- | --- | --- |
| `ui_title_sky` | Smoky dusk sky, opaque | Drifts slowest; clouds scroll |
| `ui_title_city` | Burning skyline band, transparent above | Slow; fires flicker |
| `ui_title_wall` | The wall and two floodlight towers | Medium |
| `ui_title_survivor` | The survivor on rubble, back to you, front and left of centre | Barely moves; the bandana catches the light |
| `ui_title_beam` | One floodlight cone (fullbright) | The game sweeps two of them from the tower lamps |

The logo sits over the empty top third. Layers 2–4 are generated on magenta like sprites (the `layer` template) and keyed out. Until all of them exist, the title uses `ui_title_bg`.

**In the game.** `src/ui/intro.js` plays the intro and `src/ui/title-scene.js` draws the layered title. A card without art is left out of the intro, and with none it's skipped. The beams start from the lamps on `ui_title_wall`: the game takes the highest bright pixel in each half of that layer, so keep the lamps the brightest things at the top of their towers. Cloud scrolling, fire flicker and the bandana glint aren't done yet; the layers drift and the beams sweep. Until every layer exists, the title shows `ui_title_bg`.

## Menus and UI

The menus should feel like part of the same machine as the status bar: a riveted gunmetal console, stencilled lettering, and one hot colour for whatever you're about to choose. Not a web page and not a fantasy scroll.

**Look.**

- **Material:** the status bar's gunmetal (`n1`–`n4`), scuffed paint, rust in the corners (`r1`–`r2`). Lit from the top-left, like everything else.
- **One accent:** hazard amber (`x1`) means "this one". The chosen item, the knob you're dragging, a switch that's on. Nothing else in a menu is amber, so the eye always finds it.
- **Danger is red, success is green:** `b3` for "you died" and destructive choices (abandon run), `g3` for "level complete" and banked scores. Rot green stays the logo's colour.
- **Lettering:** labels, buttons and headings are in `ui_font_small`, all capitals, drawn 2× (3× on a tall screen), never smaller. Headings are the same font, larger, not a second typeface. Sentences of explanation (setting hints, the story) stay in the browser's own font, small and grey, because a pixel font is slow to read in paragraphs.
- **Behind the menus:** the game keeps running, dimmed. The title has its layered scene, the ending its own (`ui_ending_bg`), the level-complete tally the city map (`ui_intermission_bg`).

**Pieces.** Every piece is in the asset list and is worn by the HTML menus, so they stay usable with a keyboard, a pad and a screen reader ([ADR 0015](adr/0015-html-menus-over-the-canvas.md)). Panels, buttons and the slider groove are **nine-slice**: the corners are drawn as they are, the edges stretch along the sides and the centre fills the rest, so one small image makes a frame of any size. Keep their borders exactly the width below, and their centres flat.

| ID | Size | Frames | Nine-slice border | Used for |
| --- | --- | --- | --- | --- |
| `ui_panel` | 48 × 48 | 1 | 8 px | Every menu panel |
| `ui_button` | 48 × 16 | idle, chosen, switched on | 4 px | Buttons, the seed field, options in a row (the one that's on) |
| `ui_menu_cursor` | 16 × 16 | 2 (spins) | | Beside the chosen button |
| `ui_slider` | 32 × 8 | 1 | 3 px | Slider groove |
| `ui_slider_knob` | 8 × 12 | 1 | | Slider knob |
| `ui_checkbox` | 12 × 12 | off, on | | Switches (invert mouse, view bob) |
| `ui_icons_touch` | 24 × 24 | fire, use, reload, next weapon, map, pause | | The touchscreen buttons |
| `ui_intermission_bg` | 384 × 216 | 1 | | Behind the level-complete tally |
| `ui_ending_bg` | 384 × 216 | 1 | | Behind the ending |

**Rules.**

- **No text in any piece.** The game writes every label in the pixel font, so it can change wording, translate and read it out to a screen reader.
- **Faces stay flat.** The middle of a button or panel is stretched and written over; a texture there smears.
- **Attach `ui_statusbar` as the reference** for every menu piece, so the metal matches.
- **Placeholders** draw every piece in the same colours until the art exists, so the menus look like this from the start; real art drops in without code changes.

**In the game.** `src/ui/skin.js` turns these into CSS when the menus open: nine-slice frames as `border-image`, pixel text as masks that take the button's colour, so the chosen button's label turns dark on amber. The pieces are drawn at whole-number scales with no smoothing.

## Logo

**The idea: the Wall, and what got through it.** Heavy concrete capitals are cut across by a hazard-striped quarantine line, the Wall. **WALL** holds: clean concrete above the line, rot only below it. At the seam between WALL and ROT the line is torn out, and the rot has come through and taken **ROT** almost to the top. The word acts out its own name: a wall, and the rot that beat it.

![The finished WALLROT wordmark](../promo/out/logo_x4.png)

The finished wordmark, above, follows this construction. The game was called Rotline until December 2026 ([CHANGELOG](../CHANGELOG.md)); the logo was redrawn for the new name.

<details><summary>The direction sketch it was drawn from</summary>

![Direction sketch: the wordmark, the one-colour version, the 32 px mark, and the 16 px mark at 4× and at true size](img/logo-direction.png)

The sketch fixed the construction, sizes and colours; the finished art is cleaner.

</details>

**Wordmark (`ui_logo`, 256 × 64).**

| Part | Rule |
| --- | --- |
| Letters | WALLROT in capitals 40 px tall (y 5 to 44), strokes 9 px, gaps 5 px, centred (about 240 px wide). Square slabs with the outer corners chamfered 3 px, like cast concrete; no serifs, no italics. The **W** is the widest letter (about 37 px): two outer strokes and a middle stroke that rises to about two-thirds of the height, so it can't be read as Ш. The **A** has its top corners chamfered 6 px and its crossbar **above** the line (y 19 to 25), or it reads as Π. |
| The line | 5 px tall at y 27 to 31, running 6 px past both ends of the word. Night (`n0`) top and bottom rows; between them diagonal hazard stripes 3 px wide, amber (`x1`) and Ash (`n1`). It passes under the A's crossbar and the R's bowl, so every letter still reads from its top. |
| Above the line | Concrete: face `n6`, top and left edges `n7`, bottom and right edges `n4`. A few hairline cracks (`n4`), not a pattern. |
| Below the line (WALL) | Rot: face `g3`, light edges `g4`, dark edges `g1`; the outer edges eaten in places (never more than a third of a stroke). Where rot meets concrete, a one-pixel rim of rot green (`x3`), the only glowing colour in the logo. |
| The breach | In the gap between the second L and the R, the line is torn out for about 12 px, ends frayed in `x0`. Only there. |
| ROT | Past the breach the rot has climbed above the line: R, O and T are rot from 8 to 11 px below their tops down, with a ragged edge where it meets the last of the concrete, and the `x3` rim along it. The line still runs across ROT, rot on both sides of it. The top of each letter stays concrete, so ROT still reads as letters. |
| Drips | From the rotten feet only: uneven, 1 to 3 px wide, 2 to 14 px long, each ending in an `x3` bead. Never evenly spaced, never all the same length. |
| Outline | 2 px Night (`n0`) round everything, so it holds on bright key art and busy skies. |

**Small mark (`ui_logo_mark`, 32 × 32; `ui_logo_mark_small`, 16 × 16).** The W alone, built the same way: a concrete slab W, the line across its middle, the lower half rotting with two short drips. It's the browser tab icon, the app icon and the brand avatar. The 16 px version is redrawn at that size, not shrunk: the W's three strokes in `n6`/`n7` above a 2 px amber line, `g3` below it, one `x3` pixel under each outer stroke. At 16 px nothing else survives. Both marks take a 1 px Night outline.

**One colour (`ui_logo_mono`, 256 × 64).** Same shapes as the wordmark, pixel for pixel, in one ink (`n7` on dark, `n0` on light): the concrete solid, the line as cut stripes, and the rot hollow, only its outline and drips inked, so the half that's rotted away still reads as different. For watermarks, the corner of videos and merch.

**Using it.**

- **Clear space:** one stroke (9 px at 1×) on every side; nothing else inside it.
- **Smallest size:** the wordmark at 1× (256 px wide). Smaller than that, use the mark.
- **Scale by whole numbers** with nearest-neighbour, like all the art.
- **Don't** redraw it in a font, recolour the line, straighten the drips, add a glow, bevel or drop shadow in a layout tool, or move the breach off the WALL/ROT seam.
- **Hand-lettered.** AI can't spell; draw it directly, by hand or by an agent that writes pixels, from the construction above.

## Promotional art

Art for outside the game (press kit, storefronts, social media and the comic) has its own direction and job list: [PRESS_KIT.md](PRESS_KIT.md) and [COMIC_BIBLE.md](COMIC_BIBLE.md), with every prompt in [PROMO_PROMPTS.md](PROMO_PROMPTS.md). Promo pixel art follows this bible (palette, pixels, no text) at a fixed ×5 scale. The comic has its own inked look.

## Prompt templates

[PROMPTS.md](PROMPTS.md) has every prompt already filled in. These are the templates behind it, for anything new. Put the asset's subject where it says `{SUBJECT}`.

**Sprite** (enemies, bosses, props):

```text
{SUBJECT}, single sprite for a 1990s boomer-shooter first-person game, retro pixel art,
front view facing the camera, full figure, bottom of the figure touching the bottom edge,
centred, chunky hard-edged pixels, 1-pixel dark outline, limited muted palette of rust
brown, concrete grey, sickly green and dried-blood red, flat lighting from the upper left,
solid flat magenta #FF00FF background, no ground shadow, no scenery
```

**Animation strip:** add this to any sprite, weapon or FX prompt, and drop the word "single":

```text
horizontal sprite sheet of {N} evenly spaced frames showing {ACTION}, the exact same
character at the same size and colours in every frame, frames do not overlap
```

**Wall texture:**

```text
seamless tileable {SUBJECT} texture, 1990s boomer-shooter wall texture, retro pixel art,
straight-on orthographic front view, flat even lighting with no spotlight or vignette,
pattern fills the whole square edge to edge, no perspective, nothing in front of the
surface, muted post-apocalyptic palette of rust, concrete grey and grime
```

**Floor or ceiling:** the wall template with "seen from directly above, top-down" in place of "straight-on orthographic front view".

**Sky:**

```text
wide 360-degree panoramic sky for a 1990s boomer shooter, retro pixel art, the left and
right edges match seamlessly, silhouetted ruined skyline along the bottom, {SUBJECT}
```

**First-person weapon:**

```text
first-person view of {SUBJECT} held by the player's hands in black fingerless gloves with
taped wrists, 1990s boomer-shooter weapon sprite, retro pixel art, weapon rises from the
bottom centre of the frame and points straight ahead into the screen, {STATE}, chunky
hard-edged pixels, flat lighting from the upper left, solid flat magenta #FF00FF background
```

**UI element:**

```text
retro pixel art game interface element, {SUBJECT}, 1990s shooter status bar style,
riveted gunmetal and worn paint, flat front view, no text, no letters, no numbers,
solid flat magenta #FF00FF background
```

**Negative prompt** (strips and textures have their own variants in [PROMPTS.md](PROMPTS.md#negative-prompts)):

```text
blurry, smooth gradients, anti-aliasing, soft edges, 3D render, photorealistic, painterly,
high detail, text, letters, numbers, watermark, signature, logo, border, frame, drop shadow,
cast shadow, perspective floor, cropped, cut off, multiple characters, duplicate, extra limbs
```

## Rules for level systems

The level editor and the procedural generator both pick art from the manifest ([LEVEL_SYSTEMS.md](LEVEL_SYSTEMS.md)). That adds three rules:

- **Tags on every asset.** `assets/manifest.json` tags each asset with a role (`wall`, `floor`, `ceiling`, `door`, `prop` …) and a zone. Room types and weights are filled in when the generator's rooms are designed.
- **A complete kit per zone:** at least 3 variants of the main wall, an accent wall, a door, a door jamb, 2 floors, a ceiling and 6 props. The filler variants in the *Level systems* category exist for this.
- **A seam grid.** Mortar, panel and tile lines fall on 0, 16, 32 and 48 px, so any two walls from the same zone sit side by side without a visible jump.

## Appendix: the brief this bible was written from

```text
Act as art director and technical artist for a browser-based retro first-person shooter.

GAME: WALLROT (working title). A post-apocalyptic zombie survival FPS in the style of
1993-1996 "boomer shooters" (Wolfenstein 3D / Doom / Duke Nukem 3D era). 2.5D raycast
engine on HTML5 canvas: textured walls, floors and ceilings; every enemy, item and prop
is a 2D billboard sprite; hand-drawn first-person weapon sprites; a bottom status bar.

TASK: Write a complete art bible and asset manifest for every sprite and texture the
full game needs. All art will be made with an image AI and then cleaned up by hand, so:
1. Lock the art direction: a fixed palette with hex codes, lighting rules, pixel
   density and mood.
2. Lock the technical specs: internal resolution, texture sizes, sprite canvas sizes,
   anchor points, rotation angles, frames per animation state, file naming and
   export format.
3. Give a step-by-step pipeline that turns AI output into clean, palette-locked,
   tileable pixel art.
4. Give reusable master prompt templates (sprite, texture, first-person weapon, UI)
   plus a negative prompt.
5. List every asset by category (walls, floors/ceilings/skies, weapons, enemies,
   bosses, pickups, props, doors/switches, FX, HUD/UI), with ID, file name, size,
   frame count and a one-line prompt subject.
6. Plan the art that two level systems need: a browser level editor for hand-built
   scripted levels, and a seeded procedural generator. Both write the same level file,
   so tag every asset for the generator.
7. Count the total images and sort them into priority tiers, starting with a
   vertical slice of one playable level.

CONSTRAINTS: every character and design is original (no copied assets, no trademarked
characters). No text inside generated images. Animations must stay simple enough for an
AI to keep consistent from frame to frame.
```

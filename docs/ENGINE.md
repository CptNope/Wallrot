# Engine

How the code is laid out and how a frame runs. The level editor is covered in [LEVEL_SYSTEMS.md](LEVEL_SYSTEMS.md#the-editor). Vanilla JavaScript ES modules, no build step and no runtime dependencies ([ADR 0011](adr/0011-vanilla-es-modules-no-build.md)).

## Modules

```mermaid
flowchart TD
    main[src/main.js<br/>boot, loop, title, pause]
    subgraph engine [src/engine]
        assets[assets.js<br/>manifest, PNG loading]
        ph[placeholder.js<br/>stand-in art]
        level[level.js<br/>level file, doors, light]
        ray[raycast.js<br/>DDA, doors, line of sight]
        render[renderer.js<br/>walls, flats, sky, sprites]
        present[present.js<br/>WebGL filters, 2D fallback]
        valid[validate.js<br/>level checks]
        input[input.js<br/>keyboard, mouse, gamepad, touch]
        tex[texture.js · color.js · font.js]
    end
    subgraph game [src/game]
        world[world.js<br/>rules, damage, pickups, use]
        player[player.js<br/>movement, weapons]
        ents[entities.js<br/>enemies, props, FX, projectiles]
        trig[triggers.js<br/>level scripting]
        hud[hud.js<br/>status bar, automap]
        defs[defs.js<br/>weapon, enemy, pickup numbers]
    end
    manifest[(assets/manifest.json)] --> assets
    present[(assets/present.json)] --> assets
    assets --> ph
    lvl[(levels/*.json)] --> level
    main --> world & render & hud & input & present
    subgraph audio [src/audio]
        synth[synth.js<br/>effects and music as samples]
        play[audio.js<br/>Web Audio, positions, music layers]
        mw[music-worker.js]
    end
    menu[src/ui/menu.js<br/>title, pause, settings, levels]
    store[(browser storage<br/>settings, progress, your levels)]
    main --> play & menu
    play --> synth & mw
    menu --> store
    subgraph editor [src/editor]
        edui[editor.js<br/>layers, tools, inspector]
        model[model.js<br/>grids, undo, save format]
    end
    edui --> model & valid & assets
    edui -. playtest .-> main
    lvl --> model
    tests[(tests/)] --> valid
    world --> level & player & ents & trig & defs
    render --> ray & assets
    ents --> ray
```

## A frame

1. `main.js` collects input and runs the simulation in fixed 1/60 s ticks (`World.update`): doors slide, the player moves and fires, every thing updates, triggers run, collapsing walls advance.
2. `Renderer.render` draws the 3D view into `Renderer.view`, 384 × 184 times the render scale: floors and ceilings by row casting (open ceilings show the sky panorama), walls by DDA per column with a depth buffer, billboard sprites sorted far to near, then the weapon and its muzzle flash at their pixel-art size.
3. `Hud.draw` draws the status bar, face, messages, crosshair, automap and overlays into `Renderer.buf`, a 384 × 216 layer that's transparent over the view.
4. `Presenter.present` puts the frame on screen ([Video](#video)).

## Video

**Render resolution.** The 3D view renders at 1× to 4× of 384 × 184 (Settings → Render resolution; [ADR 0016](adr/0016-render-scale-for-the-3d-view.md)). Higher scales give distant walls, floors and sprites the screen pixels to show their detail; the HUD and the weapon keep their pixel-art size. Auto (the default) measures frame time every 1.5 s and picks the highest scale that draws in under about 8 ms, never past the screen's own resolution and never climbing back above a scale it had to leave. Cost per frame (render and HUD) in Chrome on the development machine, with the real art:

| Scale | View | ms per frame |
| --- | --- | --- |
| 1× | 384 × 184 | 2 |
| 2× | 768 × 368 | 3.5 |
| 3× | 1152 × 552 | 7.5 |
| 4× | 1536 × 736 | 13 |

`npm run bench` prints the same for every level, plus the simulation's cost per tick. See [Performance](#performance).

The presenter samples the view and the HUD layer each at its own resolution and puts the HUD on top. Without WebGL, the game renders at 1×.

**Art detail.** Settings → Art detail: Auto (default), Classic or High ([ADR 0018](adr/0018-detail-levels-for-high-res-art.md)). High draws with the art in `assets-hd/` ([ADR 0017](adr/0017-high-res-art-from-raw-sources.md)), cut from the raw generations at 4× the pixel density. Auto picks High unless there's no WebGL or the browser reports less than 4 GB of memory.

- **Gameplay never sees it.** Each `Texture` keeps its 1× pixels for hit tests and sizes, and in High mode carries `detail`: the frame at 4×, 2×, 1×, ½× and ¼× (`src/engine/detail.js`).
- **The renderer picks a level per surface** (`pickDetail`): per wall column, per floor or ceiling row, for the sky, per sprite and for the weapon, the densest level whose texels still cover 1 / 1.35 screen pixels. Close up you get every pixel of the 4× art; far away an averaged level instead of shimmer.
- **Memory:** levels are kept as palette indices (1 byte per pixel). The 4× and 2× levels are expanded only when drawn, in a cache of at most 64 MB. A level's art takes 60–110 MB with High on.
- **Loading:** workers fetch and decode the high-res frames and build their levels (`src/engine/detail-source.js`, `detail-worker.js`). A level starts as fast as in Classic, at 1× until each frame's high-res levels arrive (1–2 s for a whole level).
- **Classic is untouched:** without detail levels every surface draws from the 1× texture exactly as before (`tests/render.test.mjs`).

The renderer also writes an emissive layer, `Renderer.glow`: the colour of every fullbright pixel, black elsewhere. The presenter uploads the frame and that layer to WebGL, then:

| Preset | Scaling | Bloom | Scanlines | Vignette |
| --- | --- | --- | --- | --- |
| Arcade (default) | Sharp-bilinear, fills the screen | 0.85, emissive pixels only | 22% (when ≥ 3× scale) | 0.3 |
| Clean | Sharp-bilinear, fills the screen | — | — | — |
| Off | Whole-number nearest, letterboxed | — | — | — |

V cycles the presets, the choice is saved in browser storage, and `?video=` overrides it. Without WebGL, the game falls back to a 2D canvas at whole-number scale. Preset numbers live in `PRESETS` in `src/engine/present.js` ([ADR 0012](adr/0012-webgl-presenter-with-fallback.md)).

## Performance

Where the time goes, and the rules that keep it fast:

- **Rendering is almost all of it.** The simulation costs 0.2–0.35 ms per tick with every enemy in a level awake; the renderer costs 2–13 ms depending on scale.
- **No overdraw.** Walls are drawn first and each column's wall span is recorded, so floors and ceilings are only drawn where no wall is. The picture is the same as drawing flats first and walls over them, without shading pixels that get covered.
- **Work per cell, not per pixel.** Along a floor or ceiling row, texture, light and shade are looked up again only when the row crosses into a new map cell. Close walls taller than their texture shade each texel of the column once. Sprites work out each screen row's texture row once.
- **Nothing that runs per pixel allocates.** Scratch arrays live on the renderer and are reused.
- **Audio never blocks a frame.** Music and every sound effect are rendered in the audio worker (`src/audio/music-worker.js`); effects are sent back one at a time, most common first, right after sound starts.
- **Art loads per level and is kept.** Moving to the next level only loads what's new.
- **High-res art costs memory, not time.** Frame times with Art detail on High match Classic within noise at every scale: a detail level's texels are read the same way, and choosing one is a few comparisons per column or row. It streams in from workers, so it never holds up a frame or a level start.

**Checking an optimisation.** `tests/render.test.mjs` renders a fixed copy of a level (`tests/fixtures/render_level.json`) from fixed viewpoints and compares checksums of the view, glow and HUD layers with `tests/golden/render-fixture.json`, so a change that alters a single pixel fails `npm test`. For the whole campaign: `npm run bench -- --save` before, `npm run bench -- --check` after. If a change to the picture is intended, run `UPDATE_GOLDEN=1 npm test` and commit the new golden file.

Measured and left alone (not worth the complexity): the per-cell door table for ray casting (rays are 0.2 ms of a 3× frame), per-frame wall-texture indexing, trimming prompts out of the manifest (14 KB after gzip), and the texture loader's glow-colour scan (30–50 ms per level load).

## Audio

Every sound is synthesized in code (`src/audio/synth.js`): about 80 effects and a loop of music for each zone and the title screen. They're built from oscillators, noise, filters and envelopes, with a few variants of each voice so repeats don't sound identical. It's the same idea as placeholder art: the game has full sound before any recordings exist ([ADR 0014](adr/0014-synthesized-audio-with-overrides.md)).

- **Gameplay emits sound events.** `World.sfx(id, x, y)` queues a sound for the tick: weapons, reloads, impacts, doors (whoever moves them), switches, pickups, secrets, explosions, collapses, alarms, the player's pain and death, and each enemy's wake, pain, attack and death. Enemies speak with a voice from `voiceOf()` in `defs.js` (zombie, runner, crawler, bloater, spitter, brute, dog, raider, boss); a voice without its own sound for something falls back to the zombie's.
- **Placement.** `AudioSystem` (`src/audio/audio.js`) plays world sounds quieter with distance (silent past 22 cells), panned by where they are relative to where you face, with more reverb when far away. Up to 28 sounds play at once.
- **Music** comes in two layers of the same length: ambient (pad, drone, echoing notes, wind or hum) and combat (drums, bass, a distorted guitar riff). The combat layer fades in as awake enemies close in and fades out when it's quiet. Each zone has its own key, tempo, drum pattern and texture (`MUSIC` in `synth.js`). Music is rendered in a Web Worker so loading never stutters.
- **A heartbeat** plays under 25% health.
- **The mix** is `src/audio/mix.js`: a level for every effect, in dB. Each sound is measured when it loads and brought to its level, any pause before it is skipped, and music is levelled and its end blended into its start so it loops without a gap. So a new recording needs no editing: add it, and change its level in `LEVELS` if it should stand out more or less. A limiter on the way out catches peaks.
- **Replacing a sound with a recording:** put the file in `assets/audio/` and list it in `assets/audio/sounds.json`, for example `{ "pistol": "audio/pistol.ogg", "music_Z1": "audio/main_street.ogg" }`. The game loads listed files and uses them in place of the synthesized ones; a recording that replaces music replaces both of that zone's layers, and a fight then makes it louder and clearer (calm, it's quieter and muffled) instead of adding drums. Effects load when sound starts; each music track loads when its zone does, and only the last two are kept, since one is about 30 MB unpacked. Sound names are the keys of `SOUNDS` in `synth.js`.

## Input

`src/engine/input.js` turns every device into one snapshot per tick: move and strafe from -1 to 1, turn and look rates, mouse-style look deltas, and buttons held or pressed this tick. Sources add up and are clamped, so a stick and a key never move you faster than either.

- **Device.** `input.device` is whichever was used last: `keyboard` (keyboard and mouse), `pad` or `touch`. Only the mouse needs pointer lock; with a pad or a touchscreen, starting a level or resuming plays straight away, and the prompts say PRESS A or TAP instead of CLICK and PRESS ENTER.
- **Gamepad.** The first connected pad in the standard layout, read once a frame (`poll()`). Sticks have a dead zone and are rescaled past it; the right stick is curved for fine aim. Button presses also go to the menus and screens (`takePadEvents()`): the d-pad or left stick moves focus, left and right change sliders and segmented choices, A chooses, B goes back, Start pauses and resumes.
- **Touch.** `src/ui/touch.js` lays HTML controls over the canvas while playing on a touchscreen: a floating stick that appears under the left thumb, look by dragging on the right half, and buttons that sit above the status bar. FIRE is also a look pad. The first tap on New game asks for full screen in landscape. Held upright, a phone shows *turn your device sideways* and the game waits. Leaving the tab or app pauses.

## Menus, settings and storage

The menus (`src/ui/menu.js`) are HTML laid over the canvas, so they work with the keyboard (arrows, Enter, Esc), the mouse, touch, a gamepad and screen readers, and can open files. The title menu offers Continue, New game, Scavenge, Levels, Level editor, Settings, Controls and Intro; Esc during play opens the pause menu.

They wear the game's UI art (`src/ui/skin.js`, [ADR 0021](adr/0021-dress-the-html-menus-in-ui-art.md)): `ui_panel`, `ui_button` and `ui_slider` as nine-slice frames, the knob, switches and spinning cursor, and labels set in the `ui_font_small` pixel font as masks over the text colour, with the words kept for screen readers. The level-complete tally is drawn on a panel over `ui_intermission_bg`, the ending over `ui_ending_bg`, and the touch buttons use `ui_icons_touch`. The art direction is in [ART_BIBLE.md](ART_BIBLE.md#menus-and-ui).

The first New game in a browser plays the story intro (`src/ui/intro.js`) first: six cards drawn into the 384 × 216 layer with a slow push-in, crossfades and a typed caption. Any key or click skips a card, Esc skips the rest, and Intro on the title replays it. The title screen is the single picture `ui_title_bg` until all the layered title art exists; then `src/ui/title-scene.js` drifts the four layers and sweeps two floodlight beams from the wall's lamps.

Browser storage (`src/engine/storage.js`) keeps:

| Key | What |
| --- | --- |
| `wallrot.settings` | Video preset, volumes, mouse sensitivity, invert, view bob, invincible, FPS counter |
| `wallrot.progress` | The campaign level you're on and the gear you arrived with, for Continue |
| `wallrot.save.auto`, `wallrot.save.manual` | A level in progress: where you stopped, and your own Save game ([ADR 0026](adr/0026-save-the-whole-world.md)) |
| `wallrot.save.run` | A Scavenge run put aside; there only while it isn't being played |
| `wallrot.introSeen` | The intro has played once, so New game goes straight to the level |
| `wallrot.customLevels` | Your levels: imported files and levels sent from the editor with Add to game |
| `wallrot.editor.autosave`, `wallrot.editor.playtest` | The editor's work in progress and its playtest level |

Without storage (some private windows) everything still works; nothing is kept.

## Animation

Animated walls and flats loop through their frames. An asset whose manifest entry has `"anim": "flicker"` (the fluorescent ceiling panel) instead shows frame 0 about 95% of the time and blinks to its other frames briefly and irregularly, with each cell out of step with its neighbours (`flickerFrame` in `src/engine/assets.js`). Set it with `anim: 'flicker'` in `tools/asset-source.mjs`.

## Decals

Blood, scorch marks, puddles and bullet holes (`dcl_*`) lie on floors and walls. The floor and wall passes draw them as part of their surface, lit like it and behind every sprite; `src/engine/decals.js` keeps them per floor cell and per wall face so surfaces without any cost nothing ([ADR 0020](adr/0020-decals-painted-into-floors-and-walls.md)). Levels place them as things. Play adds them: a bullet hole where a hitscan shot hits a wall, blood under a body and sometimes on a wall behind a hit, a scorch under an explosion. Those are kept in pools per kind (`POOLS`: 96 holes, 64 blood, 24 scorch) and the oldest goes first. A decal's manifest `surface` tag (`floor` or `wall`) says which it is.

## Props with views

A boxy prop can have a second asset, `<id>_views`: five frames of it seen from the front, front-right quarter, right side, back-right quarter and back, rendered from one 3D model so the sides agree (`art-source/views/`). `Prop.view()` in `src/game/entities.js` picks the frame from the angle between the prop's facing and the player, in 45° steps, and mirrors frames 2–4 for the left side (`flip` on the sprite, honoured by the renderer), the way Doom picks enemy rotations. A prop faces its thing's `angle` (0 = east, 90 = south, like enemies); without one it faces the most open of the four directions (`defaultFacing`), so one against a wall faces away from it and one in a street lines up with the street. An animated prop (the flickering vending machine) keeps its own animated drawing when seen straight on and switches to its views as you move round it. A level loads each prop's views along with it (`World.assetIds`). Until a prop's views exist, it shows its single front-facing image as before. Collision is unchanged: a prop still blocks a circle from its own canvas width, so the long side of a car is not solid end to end.

## Enemy angles

An enemy can have a second asset, `<id>_angles`, with its idle and walk seen from the front-right quarter (`idle_a2`, `walk_a2`), right side (`a3`), back-right quarter (`a4`) and back (`a5`), frame for frame with the front states ([ADR 0004](adr/0004-front-only-enemy-sprites.md), `art-source/angles/`). `Enemy.angled()` picks one from the angle between the enemy's facing and the player, in 45° steps, and mirrors a2–a4 for its left side, like `Prop.view()`. An enemy faces where it's going (set where it steers, before a spitter backs off, so it keeps facing its target) and keeps its last facing when it stops. Attacks, pain and death are always drawn front-on, and so is everything for an enemy without the asset. A level loads each enemy's angles along with it (`World.assetIds`).

## Heights

A level can give each cell a floor and a ceiling height ([ADR 0023](adr/0023-floor-and-ceiling-heights.md), format in [LEVEL_SYSTEMS.md](LEVEL_SYSTEMS.md#heights)). A level that changes neither is drawn by the flat renderer as before. One that does is drawn by `Renderer.renderHeights`, column by column, Doom-style:

- Each column walks the cells its ray crosses, nearest first, keeping the screen rows still free. A cell's floor (below the eye) and ceiling (above it) fill the rows between their near and far edges. Where the floor rises at a cell edge, the step's face is drawn with the higher floor's flat, darker (`STEP_SHADE`), and the rows under its top are used up; where the ceiling drops, the same from above. The wall the ray ends on fills what's left, its texture aligned to the floor in front of it, with sky above it where that cell is open.
- After each step the free rows are kept per column (`cpD`, `cpTop`, `cpBot`), and sprites behind a step are cut to them, so a ledge hides the feet of whatever stands behind it.
- Things stand on the floor of their cell (`World.sprites` adds its height). The eye is `EYE` over the player's eased floor height (`player.viewZ`).
- Bodies climb up to `STEP_UP` (0.3) and need `HEADROOM` (0.75) to fit; anything more is a wall to them. They drop off any ledge. The flow field follows the same rule, so enemies take the stairs; one that sees the player up a ledge goes round by the flow field rather than walking into it.
- Sight lines and shots start a little over each end's floor and are stopped by a ledge or a low ceiling they pass through (`heightClear`, sampled every quarter cell). Thrown and spat projectiles stop at a ledge higher than they fly.

Columns only note which cell's floor or ceiling each pixel shows; the flats are then shaded by rows, where each run of one flat shares its distance and light. Walls step down their texture column like the flat renderer's. The Underline, with its sunken tracks, benches at 5.4 ms a frame at 2× against 5.1 before it had heights (`npm run bench`).

See-through walls (fences) and wall decals are drawn as on a flat level: the ray carries on through a fence, which is drawn over what's behind it once the flats are in.

**Only where they show.** `seesHeights` walks each column's ray first; if no cell in view has a raised floor, a different ceiling or a shaft, the flat renderer draws the frame. So one catwalk doesn't slow a whole level. Views that do take in a second storey cost a little more; averaged over a level, the Foundry and the Wall are mostly 0 to 6% slower at 2× and 3× than before their upper storeys (cloud machine, best of 16; one run in four read 17%).

**Open storeys** ([ADR 0024](adr/0024-open-storeys.md)): the column walk is a function of the storey it walks (`march` in `renderHeights`). Where a cell is a shaft (no ceiling below, no floor above), the rows whose ray crosses into the other storey there go to a walk of that storey's grid (one walk for a whole row of shaft cells, from the first of them), with the eye a wall height lower or higher, up to two storeys each way. Each pixel's flat code carries its storey, so the one row pass shades every storey's floors and ceilings. The root storey is the one the eye is in; only it keeps the sprite clip, the z-buffer, fences and decals. Pixels filled by a walk into another storey remember which storey and how far its wall is (runs of rows per column: `ownerAt`), so that storey's things (`World.sprites` adds them, tagged `storey`) are drawn only there and in front of its walls.

## See-through walls

A wall whose texture has clear texels (the chain-link fence, tagged `seeThrough` in the manifest) is drawn with what's behind it showing. The renderer's ray passes through it (`castRay`'s `through` option) and goes on to the next solid wall, up to four see-through walls per column. That wall and the floors and ceilings between are drawn as usual, then the see-through wall over them, farthest first; a sprite behind one is hidden wherever its texels are solid (`Renderer.masked`). Only the picture changes: shots, sight, use and movement still stop at the wall. Give the cell a floor and ceiling (or none, for sky), because they show through it.

## Lighting

Every cell has a light level (0–255) from the level's `ambient`, `light` and `lights`, which the `light` trigger action can change. A pixel's brightness is `light × max(minShade, 1 − distance / 24)`. Y-facing walls are 18% darker for depth. Fullbright palette colours (`x0–x4`) skip shading entirely, so lamps, fire, acid and zombie eyes glow in the dark ([ADR 0003](adr/0003-fixed-40-colour-palette.md)).

## Art loading and placeholders

`AssetStore` turns an asset ID, state and frame into a `Texture`. For each manifest file it loads the PNG if `assets/present.json` lists it. Otherwise `placeholder.js` draws a stand-in at the right size in palette colours, shaped like what it stands for (zombies, guns, barrels, brick). So the game is playable before any art exists, and art drops in without code changes ([ADR 0010](adr/0010-placeholder-art.md)).

`npm run check:assets` rewrites `present.json`. Run it after adding PNGs.

High-res art comes from `assets-hd/`, listed in `assets-hd/index.json` (`npm run build:hd`). Only frames listed there, and only when their PNG is exactly 4× the 1× frame, get detail levels; everything else draws at 1×. See Art detail under [Video](#video).

## Gameplay rules worth knowing

- **Doors** are things in the level file, placed on an empty cell between two walls. They slide open with use, need a keycard if they're `int_door_red`, `_blue` or `_yellow`, can be locked by script, and the cell beside them shows `int_door_jamb`. `int_secret_crack` is a secret door that counts toward secrets.
- **Enemies** wake on sight, on hearing gunfire within about 14 cells (unless flagged `ambush`), or when hit. They chase in a straight line when they can see you, and otherwise follow a breadth-first flow field to your cell. They open plain doors.
- **Armour** absorbs a third of incoming damage.
- **Floors:** water, mud and flesh slow you; acid burns (`FLOORS` in `defs.js`). The `floor` trigger action changes floors mid-level, and the renderer re-indexes its flats when it does.
- **Bosses** have a `name` and show a health bar at the bottom of the view while awake. A `summon` entry (the Hive Heart) grows enemies from the boss's body every few seconds, up to a limit alive at once; `coreState` is the idle it shows once its shield is lifted; `wakeState` (tendrils: `rise`) plays once when an enemy wakes. An enemy type with no death frames yet bursts into gore instead of standing there. A boss with `enrage` (the Abomination, below half health) moves faster and attacks more often. Any enemy can carry `onDeath` and `onHalf` trigger ids for level scripting.
- **Overkill** (damage past −30 hp, or explosions) gibs humanoid enemies with the shared `enm_gib` animation.
- **Looking up and down** shears the view (Build-engine style): the horizon moves by `player.pitch` pixels, up to ±60. Walls stay vertical, the weapon stays put, and the crosshair stays centred.
- **Aiming** is pixel-accurate. A shot hits only if it crosses an opaque pixel of the target's current sprite at the height it's aimed, set by `pitch`. A small vertical aim assist that grows with distance, like Doom's, keeps low targets hittable without perfect aim (`World.traceShot`).
- **Weapon placement:** weapon art is bottom-aligned, then lowered by `drop` pixels (22 by default, 34 for the axe, set in `defs.js`) so the sights sit just under the crosshair.
- **Missing states fall back to real art:** if a weapon or enemy has finished art but one state is still a placeholder (the pistol reload, say), the engine shows the real idle frame, moved to suggest the action, instead of mixing in placeholder art.
- **Progression:** finishing a level carries health, armour, weapons and ammo into the next one (`Player.snapshot` / `applyKit`). Keys and power-ups stay behind. Dying restarts the level with the gear you arrived with. A level started directly from the URL uses its `startKit`.
- **Pickups** are drawn at 3/4 scale because their art fills the whole 32 px canvas.
- **Weapons** read their animation states from the manifest: `idle`, `fire`, `flash`, `reload` / `load`, `pump`, `swing`, `light`, `throw`. Numbers are in `src/game/defs.js`.

## Known limits (version 1)

- One sprite angle per enemy ([ADR 0004](adr/0004-front-only-enemy-sprites.md)).

## URL options

For testing. Everything a player needs is in the menus.

| Option | Effect |
| --- | --- |
| `?level=z1_main_street` | Skip the title and start on a level from `levels/index.json` |
| `?level=@custom:<id>` | Start on one of your levels kept in this browser |
| `?level=@editor` | Play the level the editor handed over (its Playtest button); dying or finishing restarts it |
| `?placeholders=1` | Skip PNGs; draw everything as placeholders |
| `?god=1` | No damage, and the automap shows enemies (same as Settings → Invincible) |
| `?video=arcade` | Video preset for this visit: `arcade`, `clean` or `off` |
| `?scale=3` | Render resolution for this visit: `1` to `4`, or `auto` |
| `?art=high` | Art detail for this visit: `auto`, `classic` or `high` |
| `?unlock=all` | Open every zone in Scavenge, whatever the campaign has reached |
| `?intro=1` | Play the story intro straight away, then go to the title |
| `?plainmenus` | Menus as plain HTML, without the UI art and pixel font |
| `?capture=1` | No frame loop: `npm run capture` steps the game one frame at a time and records it, sound included ([PRESS_KIT.md](PRESS_KIT.md#screenshots-and-video)) |

The editor page takes `?level=<id>` to open a campaign level and `?custom=<id>` to open one of your levels.

`window.wallrot` is the running game, for poking at from the console: `wallrot.world.player`, `wallrot.world.things`.

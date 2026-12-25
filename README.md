<p align="center">
  <img src="promo/out/logo_x4.png" alt="WALLROT" width="512">
</p>

<p align="center">
  <b>Cross the dead city. Reach the wall.</b><br>
  A 1990s-style zombie shooter. Free in your browser, nothing to install.
</p>

<p align="center">
  <a href="https://cptnope.itch.io/wallrot"><b>▶ Play free on itch.io</b></a> ·
  <a href="https://cptnope.github.io/Wallrot/">Play on GitHub Pages</a> ·
  <a href="https://cptnope.itch.io/wallrot/devlog">Devlog</a> ·
  <a href="https://cptnope.github.io/Wallrot/press/">Press kit</a> ·
  <a href="https://cptnope.github.io/Wallrot/editor/">Level editor</a> ·
  <a href="promo/comic/issue-01/wallrot-issue-01-day-zero-reader.pdf">Read the comic</a>
</p>

<p align="center">
  <img src="promo/screenshots/s01_main_street.png" alt="Main Street at dusk: a zombie in the road, a burnt-out car, the pistol raised" width="100%">
</p>

Eleven years ago a fungal plague, **the Rot**, started raising the dead. The military walled the city in behind a quarantine perimeter, **the Wall**, and then lost it. You're a scavenger crossing seven zones of the dead city to reach the last evacuation point beyond the wall.

Wallrot is a first-person shooter in the spirit of 1993–1996: a 2.5D raycaster, palette-locked pixel art, keycards, secrets and a status-bar face. A hand-built campaign runs from Main Street to the Hive Heart, and Scavenge mode makes endless seeded floors from the same zone kits.

> **Status:** released on December 25, 2026. The whole campaign is playable: seven levels, three bosses and an ending, with sound, music, menus and a level editor. **All 1,058 images are drawn.** Anything missing would show as placeholder art, and the real sprite replaces it with no code changes. See the [roadmap](ROADMAP.md).

## Screenshots

<table>
  <tr>
    <td width="33%"><a href="promo/screenshots/s03_overpass.png"><img src="promo/screenshots/thumbs/s03_overpass.jpg" alt="The Overpass"></a><br><sub><b>The Overpass.</b> Wreck pileups on the elevated highway.</sub></td>
    <td width="33%"><a href="promo/screenshots/s04_ward.png"><img src="promo/screenshots/thumbs/s04_ward.jpg" alt="St. Agnes Hospital"></a><br><sub><b>St. Agnes Hospital.</b> The quarantine ward.</sub></td>
    <td width="33%"><a href="promo/screenshots/s05_underline.png"><img src="promo/screenshots/thumbs/s05_underline.jpg" alt="The Underline"></a><br><sub><b>The Underline.</b> Flooded subway, near dark.</sub></td>
  </tr>
  <tr>
    <td><a href="promo/screenshots/s06_abomination.png"><img src="promo/screenshots/thumbs/s06_abomination.jpg" alt="The Abomination"></a><br><sub><b>The Abomination,</b> the first boss.</sub></td>
    <td><a href="promo/screenshots/s07_foundry.png"><img src="promo/screenshots/thumbs/s07_foundry.jpg" alt="The Foundry"></a><br><sub><b>The Foundry.</b> A dead power plant.</sub></td>
    <td><a href="promo/screenshots/s08_warden.png"><img src="promo/screenshots/thumbs/s08_warden.jpg" alt="The Warden at the Wall"></a><br><sub><b>The Warden,</b> at the Wall.</sub></td>
  </tr>
  <tr>
    <td><a href="promo/screenshots/s09_bloom.png"><img src="promo/screenshots/thumbs/s09_bloom.jpg" alt="The Bloom"></a><br><sub><b>The Bloom.</b> The city eaten by fungus.</sub></td>
    <td><a href="promo/screenshots/s10_hive_heart.png"><img src="promo/screenshots/thumbs/s10_hive_heart.jpg" alt="The Hive Heart"></a><br><sub><b>The Hive Heart,</b> the last boss.</sub></td>
    <td><a href="promo/screenshots/s11_scavenge.png"><img src="promo/screenshots/thumbs/s11_scavenge.jpg" alt="A Scavenge floor"></a><br><sub><b>Scavenge.</b> A generated floor from a seed.</sub></td>
  </tr>
</table>

Full size, with more, in [`promo/screenshots/`](promo/screenshots/) and the [press kit](https://cptnope.github.io/Wallrot/press/).

## The dead

<p align="center"><img src="docs/img/cast.png" alt="Eleven kinds of enemy: three Shamblers (office, worker, nurse), Runner, Crawler, Spitter, Screamer, Hazmat, Rot Hound, Bloater, Riot Brute, and two living raiders" width="100%"></p>

Shamblers come in numbers; Runners come fast; Bloaters burst into acid; Screamers call the horde; Riot Brutes block your fire with a shield. Not everyone left is dead: raiders shoot back and throw firebombs. Each enemy's threat and counter is in [the design doc](docs/DESIGN.md#enemies).

<p align="center"><img src="docs/img/bosses.png" alt="The three bosses: the Abomination, the Warden and the Hive Heart" width="100%"></p>

Three bosses hold the way: **the Abomination**, a fused mass of bodies in the flooded Underline; **the Warden**, the Wall's commander, rotting into his uniform with a rotary gun for an arm; and **the Hive Heart**, the fungal heart at the centre of the Bloom.

## The arsenal

<p align="center"><img src="docs/img/arsenal.png" alt="Eight weapons in the hands: fire axe, pistol, shotgun, double barrel, assault rifle, nail gun, flamethrower and pipe bombs" width="100%"></p>

Eight weapons on the number keys, from the silent fire axe to the flamethrower, each with its own ammo. Health, armour, ammo and weapons carry from one level to the next.

<p align="center"><img src="docs/img/pickups.png" alt="Pickups: bandages, first-aid kits, armour, ammunition, keycards, gas mask, Rage serum, rucksack and more" width="100%"></p>

## Play

Play at **[cptnope.github.io/Wallrot](https://cptnope.github.io/Wallrot/)**, or run it locally:

```sh
npm install
npm start          # http://localhost:8080
```

| Key | Action |
| --- | --- |
| W A S D / arrows | Move and strafe / turn |
| Mouse (click to capture) | Look around, up and down |
| Page Up / Page Down, Home or C | Look up / down, recentre |
| Left click / F | Fire |
| E / Space | Use: doors, switches, the exit |
| R | Reload |
| 1–8, mouse wheel | Weapons |
| Shift | Walk |
| Tab | Automap |
| V | Video preset: Arcade, Clean, Off |
| Esc | Pause menu: settings, levels, restart, editor |

Most of these can be put on other keys, under **Controls**.

**Gamepad:** left stick moves, right stick looks, right trigger fires, A uses, X reloads, Y or the bumpers change weapon, Back opens the automap, Start pauses. The d-pad, A and B work the menus. Pick it up and press a button: no mouse to capture.

**Phones and tablets:** hold the device sideways. Put a thumb down anywhere on the left half for a move stick, drag on the right half to look, and hold FIRE to shoot (slide on it to aim while firing). The buttons beside it use, reload, change weapon, open the automap and pause. The game goes full screen where the browser allows.

**Saving** (campaign): the pause menu has Save game and Load save. Your place is also kept when you pause, quit or close the tab, and Continue picks it up. A Scavenge run you leave waits for you too, on the Scavenge screen. Saves live in your browser.

**Settings** (title or pause menu): video preset, render resolution (Auto, or 1× to 4× for sharper distant walls and sprites), master, effects and music volume, sound subtitles, mouse sensitivity, invert mouse, view bob, reduced flashing, difficulty, invincible, FPS counter. They're saved in your browser. **Levels** lists the campaign and your own levels, and imports and exports level files.

URL options for testing: `?level=<id>`, `?god=1`, `?placeholders=1`, `?video=arcade|clean|off`, `?scale=1..4|auto`, `?art=auto|classic|high`, `?unlock=all` (every Scavenge zone). See [docs/ENGINE.md](docs/ENGINE.md#url-options).

## Build levels

<p align="center"><img src="promo/screenshots/thumbs/s14_editor.jpg" alt="The level editor: a map grid, a palette of walls and things, and a problem list" width="640"></p>

Choose **Level editor** in the game's menu (or open `/editor/`). Paint walls, floors and ceilings, place things, script triggers, and press P to playtest from the cell under the cursor. **Add to game** puts the level in the game's Levels menu straight away, which works on the GitHub Pages site too, and **Save** writes the level file. See [the editor guide](docs/LEVEL_SYSTEMS.md#the-editor).

## Develop

```sh
npm test           # level checks, ray casting, aiming, progression, editor model, placeholders
```

The game is plain ES modules with no build step, so edit and reload.

## Zones

| | Zone | Look | Boss |
| --- | --- | --- | --- |
| <img src="promo/screenshots/thumbs/s01_main_street.jpg" alt="Main Street" width="160"> | **Z1 Main Street** | Sooty storefronts at dusk, overturned cars | |
| <img src="promo/screenshots/thumbs/s03_overpass.jpg" alt="The Overpass" width="160"> | **Z2 The Overpass** | Elevated highway, wreck pileups, wind | |
| <img src="promo/screenshots/thumbs/s04_ward.jpg" alt="St. Agnes Hospital" width="160"> | **Z3 St. Agnes Hospital** | Abandoned quarantine ward, flickering lights | |
| <img src="promo/screenshots/thumbs/s05_underline.jpg" alt="The Underline" width="160"> | **Z4 The Underline** | Flooded subway and sewers, near dark | The Abomination |
| <img src="promo/screenshots/thumbs/s07_foundry.jpg" alt="The Foundry" width="160"> | **Z5 The Foundry** | Dead power plant, rust and steam | |
| <img src="promo/screenshots/thumbs/s08_warden.jpg" alt="The Wall" width="160"> | **Z6 The Wall** | The overrun military perimeter, floodlights | The Warden |
| <img src="promo/screenshots/thumbs/s09_bloom.jpg" alt="The Bloom" width="160"> | **Z7 The Bloom** | The city eaten by living fungus | The Hive Heart |

## The comic

<a href="promo/comic/issue-01/wallrot-issue-01-day-zero-reader.pdf"><img src="docs/img/comic-issue-01.jpg" alt="Wallrot #1: Day Zero, the cover" width="240" align="right"></a>

**Wallrot #1: Day Zero** is a ten-page prequel comic. Eleven years before the game, paramedics Morrow and Dana Reyes answer a call to St. Agnes Hospital on the night the Rot wakes up. It's where the fire axe and the red bandana come from.

- [Read issue #1 (PDF)](promo/comic/issue-01/wallrot-issue-01-day-zero-reader.pdf)
- [Print-size pages](promo/comic/issue-01/pages/) and [phone slides](promo/comic/issue-01/social/)
- Issues #2 to #6 are scripted in the [comic bible](docs/COMIC_BIBLE.md): the Wall's forty-one days, the scar, the Warden, and the last radio call that starts the game.

<br clear="right">

## The art

Every image is pixel art in one 40-colour palette, made by an image AI from a written prompt, then keyed, downscaled, quantised to the palette and cleaned up ([ADR 0005](docs/adr/0005-ai-art-with-cleanup-pipeline.md)). Every image has an ID, a size, a frame count and a ready-made prompt in [`assets/manifest.json`](assets/manifest.json), and the game finds it by file name: until it exists, a placeholder drawn in code stands in.

<p align="center"><img src="assets/palette/wallrot-swatch.png" alt="The 40-colour palette" width="512"></p>

<p align="center"><img src="docs/img/zones.png" alt="Wall textures for each zone, from the shared set through Main Street, the Overpass, St. Agnes, the Underline, the Foundry and the Wall to the Bloom" width="100%"></p>

Each zone has its own kit of walls, floors, ceilings and props; the same kits build the hand-made campaign levels and the generated Scavenge floors.

```mermaid
pie showData
    title Images by category (1058)
    "Enemies" : 511
    "Bosses" : 66
    "FX" : 63
    "Weapons" : 60
    "Walls" : 56
    "Props and decals" : 117
    "Floors, ceilings, sky" : 35
    "Pickups" : 35
    "HUD and UI" : 63
    "Level systems" : 31
    "Doors and switches" : 21
```

| Tier | Images | Drawn | What it gets you |
| --- | ---: | ---: | --- |
| 1 | 151 | **151** | A playable, scripted Main Street level: 3 weapons, Shambler and Runner, Z1 textures, HUD |
| 2 | 754 | **754** | The full campaign: zones Z2–Z7, every weapon, enemy and boss, every enemy's side and back views, the Scavenge kits, the intro, title, menus and logo mark |
| 3 | 153 | **153** | Polish: extra textures (stairwell, lift and ladder walls among them), decals, two more enemies and their side and back views, small FX, the one-colour logo |

617 images come from the image AI (329 generation jobs plus 18 reference sheets), 34 are recolours, 30 are drawn by hand, 65 are rendered from 3D models: the turning views of 13 props (cars, vans, dumpsters, crates, benches, a wheelchair, a floodlight and the like), and 312 are enemies' idle and walk (or run, or crawl) redrawn from four more angles by an image-edit model, for all 13 enemies. `npm run check:assets` has the live count.

### Making art

```sh
npm run check:assets            # progress by tier, a rule check of every PNG, and updates assets/present.json
npm run check:assets -- --tier 1
npm run build:assets            # after editing tools/asset-source.mjs
npm run match:hd                # find where each shipped frame was cut from its raw
npm run build:hd                # cut the 4× high-res art set into assets-hd/ (review at /tools/hd-review.html)
npm run merge:hd                # during a merge that conflicts in the high-res files: combine both sides and rebuild
npm run procgen -- --zone Z1 --seed K7Q2M9   # print a Scavenge floor as a map (--out file.json to save it, --sweep 100 to test seeds)
npm run build:promo             # after editing tools/promo-source.mjs: promo job list and prompt book
npm run promo:export            # scale finished promo art to platform sizes (promo/out/)
npm run capture                 # screenshots and gameplay clips from the real game (needs Chrome and ffmpeg)
npm run promo:video             # cut the clips into the short videos and the trailer
npm run build:readme-art        # rebuild the cast, arsenal, pickups and zone sheets in docs/img/ as art lands
```

An AI agent generating sprites should start with [AGENTS.md](AGENTS.md). A person should start with the [art bible](docs/ART_BIBLE.md) and the [prompt book](docs/PROMPTS.md).

## At a glance

| | |
| --- | --- |
| Engine | Grid raycaster with floor and ceiling casting, HTML5 canvas ([ADR 0001](docs/adr/0001-raycaster-engine.md)) |
| Resolution | 384 × 216 pixel-art HUD ([ADR 0002](docs/adr/0002-internal-resolution-384x216.md)); the 3D view renders at 1× to 4× of that, chosen automatically or in Settings ([ADR 0016](docs/adr/0016-render-scale-for-the-3d-view.md)). Shown through a WebGL filter pass: sharp pixel scaling to any screen, bloom on glowing colours, optional scanlines ([ADR 0012](docs/adr/0012-webgl-presenter-with-fallback.md)) |
| Art | AI-generated pixel art in one 40-colour palette ([ADR 0003](docs/adr/0003-fixed-40-colour-palette.md), [ADR 0005](docs/adr/0005-ai-art-with-cleanup-pipeline.md)) |
| Assets | 1,058 images in 292 assets; 151 for the vertical slice |
| Levels | Hand-built scripted campaign plus procedural Scavenge runs, one level format ([ADR 0007](docs/adr/0007-shared-level-file-format.md), [ADR 0009](docs/adr/0009-campaign-handbuilt-scavenge-procedural.md)) |
| Content | 7 zones, 8 weapons, 11 enemy types, 3 bosses |
| Levels built | Z1 Main Street, Z2 The Overpass, Z3 St. Agnes Hospital, Z4 The Underline with the first boss, Z5 The Foundry, Z6 The Wall with the second boss, Z7 The Bloom with the final boss: the whole campaign, start to ending (gear carries over between levels) |
| Sound | Every effect and each zone's music synthesized in code; recordings can replace any of them ([ADR 0014](docs/adr/0014-synthesized-audio-with-overrides.md)) |
| Tools | Browser level editor with live problem checks and one-key playtest ([ADR 0013](docs/adr/0013-browser-level-editor.md)); level import and export in the game |
| License | [MIT](LICENSE) |

## How it fits together

```mermaid
flowchart LR
    subgraph Art
        S[tools/asset-source.mjs] -->|npm run build:assets| M[(assets/manifest.json)]
        S --> D[docs/ASSETS.md<br/>docs/PROMPTS.md]
        M --> AI[Image AI agent<br/>see AGENTS.md]
        AI --> P[Pipeline: key, downscale,<br/>quantise, clean up]
        P --> A[assets/ PNGs]
        A -->|npm run check:assets| A
    end
    subgraph Levels
        E[Level editor] --> L[[Level file JSON]]
        G[Procedural generator] --> L
    end
    M --> E
    M --> G
    A --> R[Raycast engine]
    L --> R
```

## Documentation

| Document | What's in it |
| --- | --- |
| [docs/DESIGN.md](docs/DESIGN.md) | Setting, zones, modes, weapons, enemies, items |
| [docs/ART_BIBLE.md](docs/ART_BIBLE.md) | Palette, rules, sizes, animation states, naming, pipeline, prompt templates, intro and title screen, menus and UI, the logo |
| [docs/PRESS_KIT.md](docs/PRESS_KIT.md) | Fact sheet, descriptions, brand, social media formats and posts, screenshots and video |
| [docs/COMIC_BIBLE.md](docs/COMIC_BIBLE.md) | The six-issue prequel comic: story, cast, look, how to make it with the image AI |
| [docs/PROMO_PROMPTS.md](docs/PROMO_PROMPTS.md) | Every promo job: prompts, sizes, references, copy, comic scripts (generated) |
| [docs/ASSETS.md](docs/ASSETS.md) | Every asset, by category (generated) |
| [docs/PROMPTS.md](docs/PROMPTS.md) | Every generation prompt in work order (generated) |
| [docs/LEVEL_SYSTEMS.md](docs/LEVEL_SYSTEMS.md) | Level file format, triggers, the editor guide, procedural generator |
| [docs/ENGINE.md](docs/ENGINE.md) | Code layout, the frame, video presets, lighting, placeholders, gameplay rules |
| [docs/adr/](docs/adr/README.md) | Architecture decision records |
| [ROADMAP.md](ROADMAP.md) | Phases and gates |
| [CHANGELOG.md](CHANGELOG.md) | What changed |
| [AGENTS.md](AGENTS.md) | Instructions for AI agents |

## Repository layout

```text
index.html       the game page
src/engine/      renderer, ray casting, level loading and validation, assets, placeholders, video, input, browser storage
src/game/        world rules, player and weapons, enemies, triggers, HUD, Scavenge runs
src/procgen/     Scavenge floor generator, zone kits, seeded randomness
src/audio/       synthesized sound effects and music, Web Audio playback
src/ui/          menus: title, pause, settings, levels, controls
levels/          level files + index.json
assets/          finished PNGs + manifest.json + present.json + palette/
art-source/      raw AI outputs and reference sheets (never loaded by the game) + hd-map.json
promo/           press kit, social media and comic art: manifest.json, masters, exports
assets-hd/       the same frames at 4×, cut from the raws (npm run build:hd)
docs/            design, art bible, engine, generated asset list and prompts, ADRs
tools/           asset build, asset checker, dev server
tests/           node:test suite (npm test)
editor/          the level editor page
src/editor/      editor UI and level model
```

Deploy: GitHub Pages from `main`, repo root. There's no build step ([ADR 0011](docs/adr/0011-vanilla-es-modules-no-build.md)).

## License

[MIT](LICENSE) © 2026 Jeremy Anderson

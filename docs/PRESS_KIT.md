# Press kit and social media

How Wallrot presents itself outside the game: the facts, the words, the brand, and the art for press, storefronts and social media. Every image job, with its prompt, size and copy, is in [PROMO_PROMPTS.md](PROMO_PROMPTS.md), generated from [`tools/promo-source.mjs`](../tools/promo-source.mjs). The comic has its own bible: [COMIC_BIBLE.md](COMIC_BIBLE.md).

- [What's in the kit](#whats-in-the-kit)
- [Fact sheet](#fact-sheet)
- [Descriptions](#descriptions)
- [Brand](#brand)
- [Two looks](#two-looks)
- [Formats and the ×5 rule](#formats-and-the-5-rule)
- [Making pixel-art promo images](#making-pixel-art-promo-images)
- [Screenshots and video](#screenshots-and-video)
- [Social posts](#social-posts)
- [Honesty rules](#honesty-rules)

## What's in the kit

| Part | Kind | Where it ends up |
| --- | --- | --- |
| Logo at ×4 and ×8, avatar | Exported from game art (`npm run promo:export`) | `promo/out/` |
| Key art, five compositions | Image AI, pixel art | `promo/master/` (small), `promo/out/` (platform size) |
| Platform images (X, Facebook, YouTube, itch.io, Steam later) | Reframed from the key art | `promo/out/` |
| Zone backdrops, one per zone | Image AI, pixel art | `promo/out/` |
| 14 screenshots | Captured from the game by `npm run capture` | `promo/screenshots/` |
| Carousels: Launch, Meet the dead, Seven zones, Arsenal; three Stories | Layout from the above | `promo/social/` |
| Six short videos for Reels, TikTok and Shorts, and a 16:9 trailer | Captured and cut by `npm run capture` and `npm run promo:video` | `promo/video/` |
| The press page | Fact sheet, trailer, videos, screenshots, logos, the comic | `press/index.html` |
| The comic | Image AI, comic style | `promo/comic/` |

`npm run build:promo` rebuilds the job list after editing `tools/promo-source.mjs`. `npm run promo:export` scales every finished master up to its platform size, after checking it's the right size and uses only game colours.

## Fact sheet

| | |
| --- | --- |
| Title | Wallrot |
| Genre | Retro first-person shooter, zombie survival |
| Platform | Web browser (desktop Chrome, Edge, Firefox, Safari). No install |
| Price | Free |
| Play | https://cptnope.itch.io/wallrot (also https://cptnope.github.io/Wallrot/) |
| Developer | Jeremy Anderson |
| Status | Released: the full campaign (seven levels, three bosses), Scavenge mode and a level editor |
| Release date | December 25, 2026 |
| Press contact | *add before sending* |
| Made with | A software raycaster in plain JavaScript; AI-generated pixel art locked to one 40-colour palette |

## Descriptions

**One line (under 140 characters).** A 1990s-style zombie shooter you play in your browser. Cross seven zones of the dead city. Reach the wall.

**Short (about 60 words).** Eleven years after the Rot raised the dead, the last evac flight leaves tonight from beyond the quarantine wall. Wallrot is a retro first-person shooter with chunky pixel art, eight weapons and three bosses, across seven hand-built zones. When the campaign is done, Scavenge mode throws generated floors at you: extract with your score, or go deeper and risk it all.

**Long (about 150 words).** Eleven years ago a fungal plague called the Rot started raising the dead. The army walled the city in with floodlights and razor wire, the Wall, and then lost it. You are a scavenger who has survived eleven winters inside. Tonight the radio says one last evac flight leaves from beyond the wall, and you have seven zones of dead city between you and it.

Wallrot is a 1990s-style first-person shooter that runs in any modern browser. Fight through sooty storefronts, a wrecked overpass, a quarantined hospital, flooded subway tunnels, a raider-held power plant, the fallen wall itself and the Bloom, where the city is being eaten alive. Eight weapons, from a fire axe to a flamethrower. Three bosses. Scavenge mode for endless generated runs where every exit asks the same question: extract, or go deeper? Play it in classic pixel art, or with every sprite at four times the detail.

**Features.**
- Seven hand-built zones and three bosses
- Eight weapons: fire axe, pistol, pump shotgun, sawn-off, assault rifle, nail gun, flamethrower, pipe bombs
- Scavenge mode: seeded generated floors, extract or go deeper, best runs
- Classic pixel art, or a high-res mode with every frame at 4× detail
- A level editor in the browser
- Free, no install

**Taglines.** *Cross the dead city. Reach the wall.* (main) · *Eleven years after the Rot, the last evac flies tonight.* · *A 1990s-style zombie shooter. Free in your browser.* · *Extract, or go deeper?*

## Brand

**Logo.** WALLROT in concrete capitals cut by a hazard-striped quarantine line: WALL holds above it, and past a breach at the seam ROT has rotted through ([construction in the art bible](ART_BIBLE.md#logo)). The game was called Rotline until December 2026; older material uses that name. Always the hand-lettered pixel wordmark (`assets/ui/ui_logo.png`), never redrawn or typed. Use the exports in `promo/out/`: the wordmark ×4 (1024 × 256) and ×8 (2048 × 512), the one-colour version (`logo_mono_*`) for watermarks and merch, and the mark (`mark_x16`, `mark_avatar`) for app icons and profile pictures. Scale only by whole numbers with nearest-neighbour. Keep clear space of one stroke (9 px at 1×, so 36 px at ×4) on every side. Smallest use: ×2 (512 px wide) for the wordmark; below that, the mark. The 2 px outline lets it sit on busy art; don't add bands, glows or shadows.

**Colours.** All from the game palette:

| Name | Hex | Use |
| --- | --- | --- |
| Night | `#0B0A0C` | Backgrounds, letterbox bars |
| Concrete | `#45434D` | Panels, frames |
| Bone | `#F2ECE0` | Body text on dark |
| Sodium | `#FFD25A` | Headlines, calls to action |
| Fire | `#FF9A2E` | Accents |
| Rot green | `#3BFF6A` | Eyes, glow; sparingly |
| Blood | `#C03028` | Warnings, the bandana, sale tags |
| Rust | `#6E3A1F` | Secondary panels |

**Type.** Headlines on pixel art in a pixel font at a whole-number scale: Press Start 2P (SIL Open Font License), or the game's own 8 × 8 font sheet ×5. Body copy in a plain sans: Inter or Source Sans 3. Comic lettering: see the comic bible.

**Voice.** Short, dry, survivalist. Facts over hype, a little gallows humour. Second person ("you"). No exclamation marks except in the game's own pickup messages. Never name real games, studios, brands or places.

## Two looks

1. **Pixel art: the game's own look.** Key art, backdrops, platform images, Stories. The same rules as the game art (one 40-colour palette, chunky hard-edged pixels, no text in the art), at a fixed pixel density. Anyone who clicks through from an ad sees exactly this in the game.
2. **Comic: for the comic and its promotion only.** Inked line art, flat colour, halftone shading, in the same muted palette ([COMIC_BIBLE.md](COMIC_BIBLE.md)). Never mixed into one image with pixel art, except a comic cover shown on a pixel-art Story.

## Formats and the ×5 rule

Pixel-art promo images are painted at a small **canvas** and scaled up by a whole number, nearly always ×5, with nearest-neighbour. One promo pixel is then exactly as chunky as one game pixel on a 1080p screen (the game's 384 × 216 view is 1920 × 1080 at ×5), and the pixels stay crisp after every platform recompresses them. The canvas sizes are chosen so ×5 lands exactly on each platform's size:

| Format | Size | Canvas | × | Keep text and faces out of |
| --- | --- | --- | --- | --- |
| Landscape 16:9 (press, trailer, X 1600 × 900 at 320 × 180) | 1920 × 1080 | 384 × 216 | 5 | — |
| Instagram feed and carousel 3:4 | 1080 × 1440 | 216 × 288 | 5 | top and bottom 150 px, sides 60 px |
| Facebook feed and Meta ads 4:5 | 1080 × 1350 | 216 × 270 | 5 | top 190 px, bottom 270 px; centre 3:4 for the profile grid |
| Square | 1080 × 1080 | 216 × 216 | 5 | — |
| Reels, Stories, TikTok, Shorts 9:16 | 1080 × 1920 | 216 × 384 | 5 | top 250 px, bottom 340 px, sides 60 px |
| YouTube thumbnail | 1280 × 720 | 256 × 144 | 5 | bottom right (the timestamp) |
| YouTube banner | 2560 × 1440 | 512 × 288 | 5 | everything important in the centre 1546 × 423 |
| X header | 1500 × 500 | 300 × 100 | 5 | bottom-left corner (the profile picture) |
| Facebook link preview | 1200 × 630 | 240 × 126 | 5 | — |
| Facebook page cover | 1640 × 720 | 328 × 144 | 5 | everything important in the centre 1280 × 624 (what both desktop and mobile show) |
| itch.io cover | 630 × 500 | 126 × 100 | 5 | — |
| itch.io banner | 1920 × 640 | 384 × 128 | 5 | — |
| Steam header, small, main, vertical, library, hero | 920 × 430 … 3840 × 1240 | see PROMO_PROMPTS.md | 2–5 | logo legible at the smallest size, no other text |

Instagram now shows profile-grid thumbnails at 3:4, so 3:4 is the feed format: nothing is cropped in the feed or on the grid. Meta's feed ads don't take 3:4, so ads use the 4:5 version, with the important parts inside its centre 3:4. Stories and Reels on Instagram and Facebook share one 9:16 frame and the same safe zone, so one vertical file serves both, plus TikTok and YouTube Shorts.

The comic has its own sizes (a print page and a 3:4 carousel slide): see the comic bible.

## Making pixel-art promo images

The same pipeline as the game art ([ART_BIBLE.md](ART_BIBLE.md#pipeline)), ending at the canvas instead of a sprite:

```mermaid
flowchart LR
    G[Generate large<br/>with the prompt<br/>from PROMO_PROMPTS] --> D[Downscale to<br/>the canvas]
    D --> Q[Quantise to<br/>wallrot.gpl]
    Q --> C[Clean up by hand<br/>faces, eyes, silhouettes]
    C --> M[Save the master<br/>promo/master/id.png]
    M --> E[npm run promo:export<br/>×5 nearest-neighbour]
    E --> L[Add logo and copy<br/>in a layout tool]
```

1. **Generate** at the aspect the job lists, with its prompt and negative prompt. Attach `art-source/references/ui_face_ref.png` for anything with the scavenger in it, so they match the status-bar portrait. Save the raw to `art-source/promo/<id>/`.
2. **Downscale** to the job's canvas: fit, crop to the composition the prompt describes, and keep the face and the eyes readable. Then quantise to `assets/palette/wallrot.gpl` with dithering off.
3. **Clean up** like a sprite: hard outlines, glowing eyes in fullbright green, no stray pixels. A key art master is small (384 × 216 at most), so an hour of hand-cleaning goes a long way.
4. **Save the master** at exactly the canvas size and run `npm run promo:export`. It refuses a master of the wrong size or with off-palette pixels.
5. **Add the logo and copy** on top, at whole-number scale, inside the safe zone. Text is never in the master.

Derived images (platform banners, Steam) start from the finished key-art master: reframe it at the new canvas, extend sky or ground by hand, add the logo, export.

## Screenshots and video

Every screenshot and every frame of video is the game itself, recorded by a script. Nothing is painted over or generated. Everything is published on the press page, [`press/index.html`](../press/index.html), at `/Wallrot/press/` on the site.

```sh
npm run capture          # all 14 screenshots and the gameplay clips (about 15 minutes)
npm run capture -- s08_warden c_warden      # just these
npm run promo:video      # cut the clips into the six short videos and the 16:9 trailer
```

**How it works.** `npm run capture` opens the game in Chrome at 1920 × 1080 with `?capture=1&video=clean&art=high&scale=4`. In that mode the game doesn't run on its own: a director (`tools/capture/director.js`) steps it one video frame at a time. It loads a level, places the player and steers, aims and fires through the same input the controls use. The game's sound renders offline on the same clock, so it's in sync. Each shot is a script in `tools/capture/shots.js`. Randomness is seeded per shot, so a re-capture gives the same moment. Captures are invincible (god mode leaves no mark on screen), except where a run is meant to end.

**Screenshots** (`promo/screenshots/`, with small JPEGs in `thumbs/` for the press page):
- one per zone, plus the shotgun, the three bosses, Scavenge, the extract screen and the editor;
- Classic against High, as two frames and a split.

Action shots take a burst and keep the frame the script names. To choose again, delete the pick and look at the burst.

**Short videos** (`promo/video/`):
- **Format:** 9:16, 1080 × 1920, H.264 at 30 fps, 12–28 seconds. The same file goes to Instagram and Facebook Reels, Stories, TikTok and YouTube Shorts.
- **Layout:** captions in the band under the top safe zone, lettered in the game's own 8 × 8 font at ×6. The middle 1080 × 1080 of the game's frame sits pixel for pixel, never rescaled. The logo goes below it.
- **Sound:** the game's own music and sound, normalised to -14 LUFS.
- **The cut:** `tools/capture/reels.js`, and PROMO_PROMPTS.md shows it as a table.
- **The six:** a 30-second trailer (also cut at 16:9 as `trailer_16x9.mp4` for YouTube and the press page), *Extract or go deeper?*, *Classic vs High*, *One shotgun, one street*, *Meet the Warden*, and a motion-comic teaser built from Issue #1's slides over the title music.

**When the art changes, capture again.** St. Agnes and the Bloom still have placeholder walls and props, so the shots frame around them. Once they're finished, `npm run capture && npm run promo:video` refreshes the whole kit, and a shot can then move somewhere better. The raw clips (`promo/video/clips/`) are big and not committed. The finished files are.

## Social posts

| Post | Format | Slides | Built from |
| --- | --- | --- | --- |
| Launch carousel | 3:4 | 7 | Key art, five screenshots, a call to action |
| Meet the dead | 3:4 | 12 | Zone backdrops behind the enemies' high-res sprites (`assets-hd/`), with name, threat and counter |
| Seven zones | 3:4 | 8 | Zone backdrops with a screenshot inset |
| Arsenal | 3:4 | 9 | A backdrop behind each weapon's high-res idle frame |
| Story: play now / poll / new comic | 9:16 | 1 each | Key art, the extract screen, a comic cover |

Sprites go on backdrops at a whole-number scale (×5 or ×10 of the 1× sprite, or ×1–×2 of the high-res one), feet on the lower third. Every slide's headline and body copy is in PROMO_PROMPTS.md. Carousels take up to 20 slides; the first decides the shape of the rest, so keep them all 3:4.

A launch fortnight, as a starting point: the Launch carousel and the trailer on day 1; then one post every two days, alternating carousels and short videos; the comic's Issue #1 in the second week, as a carousel and the motion-comic Reel.

## Honesty rules

- **Screenshots and gameplay video are always real.** Never generate, paint over or touch up gameplay.
- **AI art is labelled for what it is:** key art, illustration or comic, never "in-game".
- **Show only what's in the game today.** If a feature is planned, say so.
- **No real games, brands, places or people** in any art, copy or hashtag, as in the game itself.

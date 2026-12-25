# 0014. Synthesize every sound in code, and let recordings replace any of them

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

The game had no sound at all. It needs about 80 effects (eight weapons, reloads, impacts, doors, pickups, explosions, a voice for each enemy type) and music for seven zones and the title. The art is made by an image AI, which has no audio equivalent in this workflow, and the game has to ship from GitHub Pages with no build step ([ADR 0011](0011-vanilla-es-modules-no-build.md)).

## Decision

- **Every sound is synthesized** from code in `src/audio/synth.js`: oscillators, noise, a stable state-variable filter and envelopes, written as data (a list of layers per sound). Voices get a few seeded variants so repeats don't sound identical. Rendering is pure and deterministic, so it's unit-tested in Node.
- **Music is generated per zone** from a small description (key, scale, tempo, chord progression, drum pattern, riff, texture) as two seamless loops: ambient and combat. The combat layer's volume follows how many awake enemies are near. Music renders in a Web Worker.
- **Gameplay emits sound events** (`World.sfx`), and `src/audio/audio.js` plays them with Web Audio: distance falloff, stereo pan by direction, a shared reverb, a voice limit.
- **Recordings replace synthesized sounds without code changes**, the same way PNGs replace placeholder art ([ADR 0010](0010-placeholder-art.md)): `assets/audio/sounds.json` maps a sound name to a file.
- `npm test` checks that every sound name the code uses exists, and the level checks warn about unknown names in `sound` actions.

## Consequences

- The game has complete, consistent sound now, at no asset cost: no audio files to download or license.
- The sound has a deliberately retro, synthetic character. Enemy voices are growls and shrieks, not words.
- Better sounds can arrive one at a time, from any source, by listing files in `sounds.json`.
- Rendering a zone's music takes a few hundred milliseconds, off the main thread. Effects render on first use, and the common ones are rendered when sound starts.
- Browsers only allow sound after a click or key press; sound starts on the first one.

**Update, 2026-12-25:** nearly everything now has a recording, and a review found what that had broken. The title music, and sometimes the first zone's, was asked for before the list of recordings had loaded, so the synthesized loop played instead. Recorded music ignored fights. Names like "roar" in level scripts skipped the recordings. Recordings came at any loudness (a rifle shot 5 dB over a shotgun's, doors over both pistol and shotgun) and some started late (the reload by almost a second). All 22 MB loaded and unpacked at once, 255 MB in memory; it is now about 57 MB. The fixes are described in [ENGINE.md](../ENGINE.md#audio).

## Alternatives considered

- **Recorded or AI-generated audio files now:** needs a source, licensing checks and a download for every effect before the game makes any sound.
- **A tracker module player (MOD/XM) for music:** a dependency and hand-written modules, for little gain over generated loops at this stage.
- **jsfxr-style presets:** good for blips, too thin for shotguns, growls and music.

# 0026. Save mid-level by writing out the whole world

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

The game kept only the campaign level you had reached and the gear you arrived with, so closing the tab lost the level. A level in progress is a lot of state: enemies and what they're after, doors half open, scripts waiting to go on, shots in flight, decals, storeys, heights that changed. Listing what to save by hand, field by field, would miss something, and would miss more with every feature.

## Decision

`src/game/save.js` writes out the running `World` as it is: every object once, as plain JSON, with references between them kept. It knows classes, not fields.

- What the game already has isn't written: the art, the tables in `defs.js` and the level file. References to those are saved as paths and looked up again on loading.
- A save carries a fingerprint of its level file and a version. If the level has changed, or the save is damaged, the level starts over with the gear you brought and says so.
- Two slots, for campaign levels: *auto*, written when the game pauses or the page closes and used by Continue; and *manual*, the player's Save game. Dying offers the manual save if it's on that level.

**Scavenge runs** have their own slot, with one more rule: it's there only while the run isn't being played. Pausing, quitting or closing the tab writes it; playing on, dying, extracting or starting another run removes it. So a run can wait for days, but a save can't undo a death, which [ADR 0019](0019-scavenge-runs.md) needs for its choice to mean anything. Closed at a floor's exit, a run comes back to the choice to extract or go deeper. If an update changes the floor or the save format, the run keeps its score and gear and the floor starts over.

## Consequences

- A loaded game plays on exactly like the one it was saved from. `tests/save.test.mjs` proves it on every campaign level: 15 seconds of fighting, a save, then 10 more seconds on both copies with the same random numbers, and every value must match.
- New fields and new kinds of thing are saved with no extra work. A new class must be added to `CLASSES`; until it is, saving fails loudly in the tests.
- Changing a class can break saves players already have. The same tests keep a list of every class's fields (`tests/golden/save-shape.json`) and fail when it changes, as a reminder to raise `SAVE_VERSION` if older saves would load wrongly.
- A save is about 80 KB on Main Street and always under 1 MB; browsers allow about 5 MB.
- Nothing stops a player copying the run's save out of browser storage and back. Scores are only their own, so that's theirs to decide.
- Every change to a level file voids saves made on it, even moving one crate.

## Alternatives considered

- **Save chosen fields per class:** smaller files, but easy to forget one, and the bug shows up only after loading.
- **Record the player's input and replay it:** tiny, but any change to the game breaks every save, and loading takes as long as you'd played.
- **Checkpoints at fixed places:** simpler, but it doesn't help when the doorbell rings.

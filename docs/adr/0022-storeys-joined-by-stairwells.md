# 0022. Stack storeys in one level file, joined by stairwells

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

The raycaster draws one flat floor and one wall height everywhere, so a level has no stairs, upper floors or basements. A hospital with a morgue below, or a station with platforms over the tracks, wants going up and down. Real per-cell heights ([roadmap](../../ROADMAP.md), "height cells") mean rewriting the renderer's wall loop, collision and line of sight. Going between floors, though, needs no new rendering at all: each floor is an ordinary grid.

## Decision

A level file may hold `storeys`: more grids of the same size, each with its own walls, floors, ceilings, lights, things and triggers. The file's own grids are the main storey. `ed_stairs` markers join them: stepping onto one moves the player to the marker its `to` names, on another storey, facing that marker's angle, with a short fade and footsteps.

- Only the storey the player is on is simulated and drawn. The others are frozen: enemies, projectiles and doors there wait.
- Awake enemies chasing the player within about 7 cells of a stairwell follow through it, arriving after a delay that grows with their distance.
- Triggers belong to their storey and act on it, wherever they're fired from (`World.withStorey`). Trigger ids, `requires.fired` and `trigger` chains work across storeys.
- Arriving on a stairwell doesn't send the player back; they must step off it first.
- Kill and secret totals count every storey. The level checks follow stairwells for reachability.

## Consequences

- Levels can have upstairs, basements and roofs now, with no change to the renderer and no cost to frame time: a storey change re-prepares the renderer's flat index once, during the fade.
- The editor edits one storey at a time (tabs, Page Up / Page Down) and pairs stairwells as they're placed.
- You can't see one storey from another: no looking down a stairwell or over a balcony. That needs height cells, which can come later and join storeys with stairs you can see.
- Stairwells have no art of their own yet: they're a room with a door. Stair treads and a stairwell sign texture are on the art list.

## Alternatives considered

- **Separate level files linked by `end` actions:** loses state (doors, kills, the player's position) and needs a loading screen.
- **Height cells first:** the bigger change, and it still wouldn't give rooms over rooms.
- **A sector engine:** months of work; see the roadmap.

## Update: lifts and ladders (2026-12-24)

A stairwell marker's `kind` makes it a lift (`elevator`) or a ladder, as the roadmap planned: the same pairing, level checks and editor, with a transit before or after the switch (a ride in the dark that nobody follows into; a short climb that only enemies with hands follow). See [LEVEL_SYSTEMS.md](../LEVEL_SYSTEMS.md#storeys). St. Agnes has the first lift, from the far end of the morgue back up beside the stairs.

## Update: open storeys (2026-12-24)

Storeys with a `z` one apart can now be seen between and walked between on real stairs, through cells open in both ([ADR 0024](0024-open-storeys.md)). St. Agnes's morgue stairwell is now one: its markers are gone.

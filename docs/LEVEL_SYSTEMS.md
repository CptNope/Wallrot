# Level systems

Wallrot gets its levels from two places: a **level editor** for the hand-built, scripted campaign, and a **procedural generator** for the Scavenge mode. Both write the same level file, so the engine plays any level the same way and never needs to know which one made it ([ADR 0007](adr/0007-shared-level-file-format.md)).

```mermaid
flowchart LR
    M[(Asset manifest<br/>IDs tagged by zone, role, room)]
    E[Level editor<br/>campaign levels + triggers] --> F[[Level file JSON<br/>grids, things, triggers]]
    G[Procedural generator<br/>seeded Scavenge runs] --> F
    F --> R[Raycast engine<br/>plays any level the same]
    M --> E
    M --> G
    M --> R
```

## The level file

One JSON file per level: grid layers of asset IDs, a list of placed things, and a list of triggers. Hand-built levels live in `levels/`; generated levels are built in memory from a seed and can be saved in the same format for debugging.

```json
{
  "version": 1,
  "id": "z1_main_street",
  "name": "Main Street",
  "zone": "Z1",
  "size": [40, 26],
  "sky": "sky_dusk",
  "ambient": 200,
  "walls":    { "legend": { "#": "tex_z1_brick_a" }, "rows": ["####", "#..#", "..."] },
  "floors":   { "legend": { ".": "flr_asphalt" }, "rows": ["..."] },
  "ceilings": { "legend": { "c": "cel_conc" }, "rows": ["..."] },
  "lights":   [{ "area": [8, 2, 6, 5], "level": 90 }],
  "things": [
    { "id": "door_3", "type": "int_door_red", "x": 20, "y": 31 },
    { "type": "enm_shambler", "x": 12.5, "y": 30.5, "angle": 90, "flags": ["ambush"] },
    { "id": "sp_2", "type": "ed_spawner", "x": 26.5, "y": 18.5 }
  ],
  "triggers": [
    { "id": "t1", "rect": [10, 28, 4, 4], "once": true, "actions": [
      { "do": "message", "text": "Something is moving in the store." },
      { "do": "spawn", "what": "enm_runner", "at": "sp_2", "count": 3 },
      { "do": "collapse", "target": [22, 30] }
    ]}
  ]
}
```

Grids are stored row by row. Coordinates are in map cells; `x.5` is the middle of a cell. `angle` is in degrees, 0 = east, 90 = south.

A see-through wall, like the chain-link fence `tex_z2_fence`, shows what's behind it ([See-through walls](ENGINE.md#see-through-walls)), including the floor and ceiling of its own cell, so paint those under it too.

Each grid (`walls`, `floors`, `ceilings`, `light`) can be written in any of three forms. The engine reads all three. The editor writes the legend form and keeps the characters a file already uses:

- a flat array of `w × h` IDs, with `null` for empty;
- an array of `h` rows, each an array of `w` IDs;
- `{ "legend": { "#": "tex_z1_brick_a", ... }, "rows": ["####", "#..#", ...] }`. Characters not in the legend are empty.

Other fields:

| Field | Meaning |
| --- | --- |
| `ambient` | Default light level for every cell, 0–255 (default 200) |
| `lights` | `[{ "area": [x, y, w, h], "level": 0-255 }]`, applied over `ambient` |
| `sky` | Sky panorama shown wherever a ceiling cell is `null` |
| `startKit` | Gear when a player starts on this level directly: `{ "weapons": [...], "ammo": { "shells": 16 }, "health": 100, "armor": 25 }`. Arriving from the previous level, the player keeps their own weapons, ammo, health and armour instead; keys and power-ups don't carry over. Dying restarts the level with the gear you entered it with. |

**Things:** doors (`int_door_*`, `int_secret_crack`) go on an empty cell with walls on two opposite sides; the engine works out which way they slide. Any enemy, pickup or prop with `"flags": ["hard"]` is only there on Hard, and with `"flags": ["easy"]` only on Easy ([ADR 0025](adr/0025-difficulty-as-multipliers.md)); don't put it on anything a trigger names. Add `"flags": ["locked"]` to lock one until a script unlocks it. `int_secret_crack`, or any door with `"flags": ["secret"]`, is a secret: opening it counts toward the level's secrets. Give a door `"texture": "<wall ID>"` to draw it as that wall, so a secret on a concrete overpass looks like concrete. Enemies can also take `"shielded"` in `flags`: they take no damage (the game says the armour turned the shot) until a `shield` action lifts it. Enemies take `"flags": ["ambush"]` to ignore gunfire and wake only on sight (give bosses this, so they're met, not heard through walls). Enemies also take `"onDeath": "<trigger id>"` and `"onHalf": "<trigger id>"`, fired when they die or first drop below half health: a boss's death can open the exit, and its second phase can call in reinforcements. A trigger fired this way needs no `rect` or `use`.

A trigger's `requires` can hold `key` (a keycard colour), `kills` (a kill count) and `fired`: a list of trigger ids that must all have fired first, in any order. With `fired`, an optional `progress` message is shown each time it's tried too early, with `{n}` and `{total}` filled in. The Foundry uses this for three breakers that power one gate:

```json
{ "id": "t_power", "requires": { "fired": ["t_breaker_w", "t_breaker_e", "t_breaker_n"], "progress": "Breakers on: {n} of {total}." },
  "actions": [{ "do": "open", "target": "gate_main" }] }
```

**Crates** (`prp_crate`) break when shot, hit or blown up, and about 60% of the time leave a little ammo or a bandage. Give one `"drops": "<pickup ID>"` to choose what it holds (a key behind a pile of crates, a medkit), or `"drops": null` to leave it empty. Red barrels explode. Which props break or explode, and what they can drop, is `PROPS` in `src/game/defs.js`.

**Decals** (`dcl_*`) are things that become part of a surface ([Decals in ENGINE.md](ENGINE.md#decals)). A floor decal lies at its x, y turned to `angle` (any number of degrees). A wall decal sticks to the first wall within 1.5 cells in the direction `angle` points, at height `z` (0 = floor, 1 = ceiling, default 0.5); place it just in front of the wall, facing it. Both take an optional `size`: cells for a floor decal, wall heights for a wall decal (default: from the art's canvas).

```json
{ "type": "dcl_blood_floor_a", "x": 8.5, "y": 4.25, "angle": 30 },
{ "type": "dcl_blood_wall_a", "x": 3.5, "y": 1.4, "angle": 270, "z": 0.6 }
```

Each breaker's own actions end with `{ "do": "trigger", "target": "t_power" }`. Editor markers are `ed_player_start`, `ed_spawner`, `ed_item_spawn`, `ed_trigger`, `ed_script`, `ed_light`, `ed_sound`, `ed_secret`, `ed_exit`, `ed_waypoint` and `ed_stairs` (see [Storeys](#storeys)). They're invisible in the game, and spawn actions refer to them by `id`.

## Heights

Each cell can have its own floor and ceiling height, in wall heights ([ADR 0023](adr/0023-floor-and-ceiling-heights.md)): a step, a platform, a stage, a pit, a lower ceiling. `heights` holds floor heights (empty = 0) and `ceilHeights` ceiling heights (empty = 1), in any grid form, usually with numbers in the legend:

```json
"heights":     { "legend": { "t": -0.5, "s": -0.25 }, "rows": ["...", "..ssttttt..", "..."] },
"ceilHeights": { "legend": { "h": 1.75 }, "rows": ["..."] }
```

- **A quarter (0.25) is a step**: anyone climbs up to 0.3 at a time. Anything higher is a ledge: you can drop off it but not climb it, so give a raised floor a stair of quarter steps (there are no ramps).
- **Leave 0.75 of headroom** over every open cell (ceiling minus floor). Raise the ceiling over a raised floor: a platform at 0.75 under a ceiling at 1 can't be stood on, and the checks say so.
- **Step faces** are drawn with the higher floor's own texture, darker. A yellow-lined platform edge (`flr_asphalt_line`) makes a good drop.
- Things stand on the floor of their cell. Enemies take the stairs to reach you; sight lines and shots stop at a ledge or a low ceiling.
- A level without heights is drawn exactly as before. One with heights is drawn by the height renderer, a little slower at high render scales ([ENGINE.md](ENGINE.md#heights)).

The Underline's track bed is half a wall below its platform, with a stair at the west end and a step up into the subway car.

## Storeys

A level can have more than one storey: an upstairs, a basement, a roof ([ADR 0022](adr/0022-storeys-joined-by-stairwells.md)). The file's own grids, things and triggers are the main storey; `storeys` lists the others. Each is the same size as the main storey and has its own `walls`, `floors`, `ceilings`, `lights`, `things` and `triggers`, plus an `id`, an optional `name` (shown when the player arrives) and optionally its own `ambient` and `sky`.

```json
"things": [
  { "id": "lift_morgue_up", "type": "ed_stairs", "kind": "elevator", "x": 46.5, "y": 23.5, "angle": 180, "to": "lift_morgue_down" }
],
"storeys": [
  { "id": "morgue", "name": "Basement: the morgue", "ambient": 70, "z": -1,
    "walls": { … }, "floors": { … }, "ceilings": { … }, "heights": { … },
    "things": [{ "id": "lift_morgue_down", "type": "ed_stairs", "kind": "elevator", "x": 52.5, "y": 20.5, "angle": 90, "to": "lift_morgue_up" }, …],
    "triggers": [ … ] }
]
```

- **Stairwells** are `ed_stairs` markers, one on each storey, each naming the other in `to`. Stepping onto one takes the player to the other, facing its `angle`. Arriving on one doesn't send you back: step off and on again. Put them at the back of a small room with a door, so the player chooses to go.
- **Lifts and ladders** are stairwells with a `kind` (the same on both ends; the editor sets both):
  - `"kind": "elevator"`: the screen darkens as the doors close, the car rides for a moment in the dark with a hum, then dings, and the first plain door within two cells in front of the arrival marker opens. Nobody follows you into a lift. You can't move during the ride.
  - `"kind": "ladder"`, with `"dir": "up"` or `"down"` for which way that end climbs: the view tips up (or down) the rungs and bobs, the weapon lowered, for 0.7 s before you arrive. Enemies follow as on stairs, except dogs, crawlers, bloaters and brutes, which can't climb.
  - Put the matching wall on the cell the marker backs onto: `tex_z0_stairwell` (a doorway onto stairs), `tex_z0_lift` (steel lift doors) or `tex_z0_ladder` (a rung ladder). A lift is usually a one-cell alcove ending in `tex_z0_lift`.
- **Only the storey you're on runs** (and, with [open storeys](#open-storeys), the ones above and below it). Enemies on other storeys wait. Awake enemies chasing you within about 7 cells of a stairwell follow you through it a moment later.
- **Triggers act on their own storey**, even when another storey fires them (a lever downstairs can open a door upstairs with a `trigger` action). Trigger ids, `requires.fired` and enemy `onDeath` / `onHalf` work across storeys. `open`, `spawn` and the other actions refer to doors and markers on the trigger's own storey.
- **One player start**, on any storey. Kill and secret totals count every storey, and the level checks follow stairwells and open stairs: a storey neither reaches is an error.

### Open storeys

Give storeys a `z`, their floor's height in wall heights over the main storey (1 upstairs, -1 a basement; the main storey is 0), and you can see between storeys one apart and walk between them on real stairs ([ADR 0024](adr/0024-open-storeys.md)). In the editor it's the storey's **height**.

- **A shaft** is a cell where the lower storey has no ceiling and the upper storey no floor (`.` in both grids), and neither has a wall. Through it you look up into the storey above or down into the one below: a stairwell, an atrium, a hole in the floor, a balcony over a hall.
- **Stairs**: build them with [Heights](#heights) on the lower storey, inside the shaft, rising in quarter steps (0.25, 0.5, 0.75); the top step meets a landing on the upper storey. In a shaft each storey takes the other's height, so the stairs are solid from both. Past halfway up (a floor of 0.5) you are on the upper storey; below it, the lower. There's no fade: the two look the same there. Enemies chasing close behind follow, as through a stairwell.
- Falling into a shaft from upstairs drops you to the storey below, like any ledge. Enemies don't drop more than 0.8 of a wall (`MAX_DROP`): off a storey-high catwalk they take the stairs.
- **Factions fight across a shaft.** An enemy with a gun, or something to throw or spit, and nothing to use it on on its own storey fires at a rival it can see above or below. Rot that is hit makes for the stairs and comes up after the shooter, unless something is within 3 cells of it.
- **`spawn` sends its enemies after the player**, even when the player is on a joined storey: they make for the stairs. A trigger on one storey can start them on another with a `trigger` action.
- **Container tops, roofs and decks**: an upper floor over a wall below is solid ground, so the top of any block can be walked on.
- **The checks** catch a cell with no floor upstairs over a wall or ceiling below (a hole into nothing) and a shaft with no floor at the bottom, and warn about a ceiling left open under an upstairs floor (it shows the sky).
- **The storeys above and below run too.** Their things are drawn where you see them through a shaft, and they move, fight and die while you watch; to them you aren't there, unless they see you through the shaft or you shoot them from it. Then they come for you by the stairs, and those with something to shoot, spit or throw use it up or down the shaft when they can see you. Your hitscan shots cross between storeys the same way. Spit, spores and firebombs aimed at someone on another storey fly there through the shaft, and a floor in the way stops them. A pipe bomb thrown over an edge falls to the storey below. A boss that can't move, like the Hive Heart, keeps attacking and growing crawlers while you are above it. Enemies left behind chasing you come by the stairs too.
- Fences and other see-through walls on the other storey show what's behind them, as on yours.

St. Agnes Hospital has a morgue in its basement. A door off the east corridor opens onto a stairwell you can see down, its stairs going down to the morgue door. The Foundry's boiler house has a catwalk (`z: 1`) round its walls, a diamond-plate deck over the hall with the furnaces rising through it two storeys high; stairs between the southern furnaces lead up, and a raider up there shoots down at you until you climb to him or he comes down for you. The Wall's container yard has a second layer of containers (`z: 1`, open to the sky): the tops are walkable, joined by grating planks, with steps up beside the north-west stack. Two of the camp's five raiders hold them during the breakout. The Underline's station has a mezzanine (`z: 1`) over the back of the platform, with steps up from its west end and a footbridge over the tracks; crossing the bridge sends a pack up the tracks below, which finds the stairs about 15 seconds later. On the Overpass the lower storey is the new one (`z: -1`): the deck east of the toll plaza has fallen in across its whole width, so the way to the exit goes down a broken slab, across the street and up another. Main Street has roofs either side of the yard behind the barricade (`z: 1`), joined by a walkway over the barricade itself. The yard is the only shaft: the long street west of it sees no roof, so it still draws with the fast flat renderer. The Bloom's boss room has a ledge round three sides of the Hive Heart (`z: 1`), with steps on the west and east, and the way in passes under it. A service lift in an alcove beside it comes up from the far end of the morgue, so you don't have to walk back through it.

**Floors** can do something to the player: `flr_water` slows you to 70% and splashes, `flr_mud` and `flr_flesh` slow you a little, and `flr_acid` slows you and burns 6 health every half second. The numbers are in `FLOORS` in `src/game/defs.js`.

**Switches and the exit** are walls (`int_switch_*`, `int_keypad`, `int_door_exit`) with a trigger whose `use` is that cell. Using one fires the trigger and flips the switch to its second frame.

## Scripting: triggers and actions

Scripts are data, not code ([ADR 0008](adr/0008-data-driven-triggers.md)). A trigger fires when the player enters its rectangle, presses use on a switch, or when another action calls it. Then it runs its actions in order.

| Action | Fields | Example use |
| --- | --- | --- |
| `open` / `close` | `target` door id | Open the way after a fight |
| `lock` / `unlock` | `target` door id | Lockdown alarm |
| `spawn` | `what`, `at` spawner id, `count` | Ambush closets, a horde through a window |
| `collapse` | `target` cell | Collapsing street, a wall blown open |
| `light` | `area`, `level` 0–255 | Lights die when the generator fails |
| `floor` | `area`, `id` (a `flr_` ID) | Pumps drain a flooded tunnel; a boss floods the floor with acid |
| `wake` | `target` (an enemy's `id`) | A boss reveal: wake it the moment the floodlights come on, even if it can't see you yet |
| `shield` | `target` (an enemy's `id`), `on` | Lift an armoured boss's shield once its tendrils are cut (`"on": false`), or raise it again |
| `sound` | `id`, optional `at` marker id | Distant screams, radio static. Any sound name from `SOUNDS` in `src/audio/synth.js`, plus `growl`, `siren`, `roar`, `bark`, `explosion_distant`. Good ones for scripts: `radio`, `static`, `rumble`, `scream_distant`, `metal_bang`, `glass`, `alarm`. With `at`, it comes from that marker |
| `message` | `text`, optional `seconds` | Radio calls, terminal text |
| `alarm` | `on` / `off` | Switches `int_alarm` walls and wakes every enemy on the storey, except a boss with the `ambush` flag |
| `wait` | `seconds` | Pace a sequence |
| `trigger` | `target` trigger id | Chain triggers |
| `end` | optional `next` level id | Level exit |

A trigger fires from `rect: [x, y, w, h]` (the player walks in) or `use: [x, y]` (the player uses that wall). It has `once` (default `true`) and optional `requires`: `{ "key": "red" }` or `{ "kills": 10 }`.

## The editor

`npm start`, then open **http://localhost:8080/editor/**. It uses the same manifest, art and level format as the game, so real PNGs show up as soon as they exist.

| Layer (key) | Left click / drag | Right click | Notes |
| --- | --- | --- | --- |
| Walls (1) | Paint with the selected wall | Erase | Switches and the exit are walls too |
| Floors (2) | Paint | Erase | Every open cell needs a floor |
| Ceilings (3) | Paint | Erase to open sky | Open cells show the level's sky |
| Things (4) | Place the selected thing; click one to select, drag to move | Delete | Doors snap to cells, others to quarter cells. Q/E turn |
| Triggers (5) | Drag on floor for an area trigger; click a wall for a use trigger | Delete | Build actions in the inspector on the right |
| Lights (6) | Drag a light area | Delete | Overrides `ambient` inside the area |
| Heights (7) | Paint floor heights | Reset to 0 | Colour shows height: warm up, blue down |
| Ceil. heights (8) | Paint ceiling heights | Reset to 1 | Red marks a ceiling lower than 1 |

- **Storeys:** the tabs next to the layers switch storeys (Page Up / Page Down); **+ Storey** adds one, walled in, with the main storey's floor and ceiling. With nothing selected, the inspector edits the storey's name, id, light and height (for [open storeys](#open-storeys)). Place an `ed_stairs` on each of two storeys and they pair up; the inspector's *leads to* changes the pairing. Problems on another storey say which, and clicking one switches to it. P playtests from the cursor on the storey you're on.
- **Tools** for the grid layers: Brush (B), Rect (R), Fill (F, flood fill), Pick (I, or Alt+click) to copy a cell's ID into the brush.
- **Navigation:** mouse wheel zooms around the cursor; middle-drag or Space+drag pans.
- **Undo and redo:** Ctrl+Z, Ctrl+Shift+Z (or Ctrl+Y). A whole drag is one step.
- **Problems** on the right are the same checks the test suite runs (`src/engine/validate.js`): missing floors, open map edges, doors without frames, unreachable items, broken trigger targets. Click one to jump to it.
- **Playtest:** ▶ Playtest or Shift+P starts at the player start; P starts at the cell under the cursor. The game opens in its own tab with `?level=@editor`, with optional god mode. Dying or finishing restarts the playtest.
- **Save** (Ctrl+S) writes the file through the browser's file picker where it's supported (Chrome, Edge), so you can save straight into `levels/`. Elsewhere it downloads. The output is in the same layout as the hand-written files, and keeps their legend characters, so diffs stay readable. New levels must be added to `levels/index.json`; the editor prints the line to add.
- **Add to game** keeps the level in this browser and lists it in the game under **Levels → Your levels**, ready to play. This is the quickest loop, and the only one on the GitHub Pages site, where the editor can't write into `levels/`.
- **Autosave:** the current level is kept in browser storage, and the editor reopens it next time. `?level=<id>` opens a campaign level and `?custom=<id>` one of your levels instead.

### Sharing levels

In the game, **Levels** shows the campaign and your levels. **Export** downloads any of them as a level file. **Import level file…** adds level files to Your levels after running the same checks as the editor: a file with errors is refused with the reasons, so open it in the editor to fix it. To add a level to the campaign, put its file in `levels/` and add it to `levels/index.json`.

### Making a new level

1. **New**, give it an id like `z3_st_agnes` and a size. You get a walled box with a floor, ceiling and player start.
2. Block out rooms on the Walls layer with Rect, then Fill floors and ceilings (erase ceilings for open sky).
3. Place the player start, doors, enemies, pickups and props on the Things layer. Give a door or spawner an `id` if a script will refer to it.
4. Script it on the Triggers layer. Every level needs a use trigger on an `int_door_exit` wall with an `end` action.
5. Clear the Problems list, playtest, then **Save** into `levels/` and add the line it prints to `levels/index.json`.
6. Run `npm test` before committing; it runs the same checks.

## The procedural generator

The Scavenge generator is in `src/procgen/`: `generate.js` builds a floor, `kits.js` holds the zone kits, `rng.js` the seeded randomness. `generateFloor({ seed, zone, depth })` returns an ordinary level file, and the same arguments always return the same floor ([ADR 0019](adr/0019-scavenge-runs.md)). Any failed check throws the attempt away and tries the next one with the same seed.

```mermaid
flowchart TD
    A[Seed + zone + depth] --> B[Split the map with BSP:<br/>a room per leaf, corridors<br/>along the tree, a few loops]
    B --> C[Start room; the exit room<br/>far from it becomes a<br/>keycard wing]
    C --> D[Room types from the zone kit:<br/>walls, floor, ceiling or sky, light]
    D --> E[Vault and secret room<br/>in dead ends; doors]
    E --> F[Keys before their doors,<br/>props along walls,<br/>enemy and item budgets]
    F --> G{Exit, keys and items<br/>reachable? Level checks<br/>pass?}
    G -- no --> A2[Next attempt] --> A
    G -- yes --> H[Level file]
```

- **Size and difficulty grow with depth:** from about 34 × 26 cells and 14 enemies on floor 1 to about 50 × 38 and 45 enemies on floor 5. Each zone's enemy mix brings stronger enemies in at set depths, and the weapon found on a floor gets better.
- **Guns and ammo go together:** a run's guns are planned from its seed (`gunPlan`). Floor 1 always has the shotgun, no two floors in a row go without a gun, and each one is new until all six have turned up. A floor's ammo is only for guns offered by then (`AMMO_FOR`), and the gun is never behind the exit door, a vault or a secret.
- **The exit wing:** the room farthest from the start whose every doorway can take a door. All its doorways become one keycard colour, and the key goes in a far room you can reach first. The exit is an `int_door_exit` switch on its wall.
- **Vault** (from floor 2, about half the time): a dead-end room behind a second keycard, with rare items (rucksack, adrenaline, Rage serum…) and extra health, armour and ammo. **Secret** (about a third of floors): a dead-end room behind an `int_secret_crack` that looks like the wall beside it. **Ambush** (from floor 2, half the time): walking into a room spawns a few enemies from its corner. **Standoff** (zones with raiders, about 40% of floors): two or three raiders dug in behind sandbags at one end of a room; walking in, the rot breaks in at the other end and the two sides fight it out in front of you.
- **Galleries** (about two floors in three, sometimes two from floor 3): a room at least 7 × 5 opens up a storey ([open storeys](#open-storeys)), with a ledge two cells deep along one wall and three steps up to it against a side wall. An enemy or two stand on it, more often ones that shoot or spit, with ammo and health or a rare find behind them. Galleries draw from their own random stream, so a floor without one is the floor its seed always gave. The check makes sure the foot of the steps can be reached. Each kit's `gallery` sets its floor, the ceiling `under` it in rooms open to the sky, and its props.
- **Walls without seams:** after the corridors are cut, two walls never touch only at a corner (a ray could slip between them); one of them is opened up. A see-through wall (the fence) stands on the floor and under the ceiling or sky of the room beside it, so the ground shows through its gaps. The exit switch always has solid wall behind it.
- **Props** go along walls (and a couple in the middle of outdoor rooms), never in front of a doorway. Blocking props count as walls in the reachability check.
- **The check** walks the floor like a player who never finds secrets, picking up keys as it goes: the exit and every key must be reached, then everything placed once secrets are open too. Then `validateLevel` must find nothing. About 7% of floors need a second attempt.

**Zone kits** (`src/procgen/kits.js`) are written from each zone's art and campaign level. Room types per zone:

| Zone | Room types |
| --- | --- |
| Z1 Main Street | street, storefront, apartment, alley, back room |
| Z2 The Overpass | roadway, wreck field, maintenance tunnel, toll booth |
| Z3 St. Agnes Hospital | ward, corridor, office, surgery, quarantine tent |
| Z4 The Underline | platform, tunnel, sewer, maintenance room |
| Z5 The Foundry | machine room, catwalk, storage, furnace hall, yard |
| Z6 The Wall | checkpoint, barracks, command centre, container yard |
| Z7 The Bloom | hive chamber, overgrown street, nest |

A room type has `walls` (one per room) and `accent` walls (about 1 in 6 wall cells), `floor`, `ceiling` (`null` for open sky), `light` as a range, `props`, and optionally `outdoor` (prefers big rooms), `hazard` (a patch of water or acid) and `minArea` / `maxArea`. Each kit also has a corridor look, door types and an enemy mix (`weight`, `minDepth`; costs against the budget are in `ENEMY_COST`). `tests/procgen.test.mjs` checks every ID exists with the right role, and generates hundreds of floors across every zone and depth to check they pass.

**Trying it:** `npm run procgen -- --zone Z3 --seed K7Q2M9 --depth 2` prints a floor as a map; add `--out floor.json` to save it and open it in the editor. `npm run procgen -- --sweep 100` generates that many seeds for every zone and depth and reports failures and timings (1–2 ms a floor).

## What the systems need from the art

- **Tags:** the manifest gives each asset a `role` and `zone`. Room types and weights are filled in when the room types above are final.
- **A complete kit per zone:** at least 3 main-wall variants, an accent wall, a door, a door jamb, 2 floors, a ceiling and 6 props.
- **A seam grid:** mortar, panel and tile lines on 0, 16, 32 and 48 px so any two walls from a zone sit side by side cleanly.
- **Scripted-event art:** a collapsing wall, an alarm light, a terminal, a field radio, rubble and falling ceiling dust.

All of these are in the *Level systems* category of [ASSETS.md](ASSETS.md).

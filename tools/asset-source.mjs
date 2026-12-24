// Wallrot asset source of truth.
//
// Every sprite and texture in the game is listed here once. Run
// `npm run build:assets` to expand it into:
//   assets/manifest.json  - machine-readable list: every job, prompt and output file
//   docs/ASSETS.md        - human-readable tables and per-category counts
//   docs/PROMPTS.md       - every generation prompt, ready to paste
//
// Fields
//   id        asset ID; also the file-name stem
//   cat       category key (see CATEGORIES)
//   tier      1 = vertical slice, 2 = full game, 3 = polish
//   canvas    [width, height] in pixels
//   template  prompt template key (see TEMPLATES in build-assets.mjs)
//   subject   the {SUBJECT} that goes into the template
//   frames    number of frames for a single-state asset (default 1)
//   states    { stateName: frameCount } for animated characters and weapons
//   source    'ai' (default), 'recolour', 'hand', 'render' (views rendered from a 3D model) or
//             'redraw' (enemy angles redrawn from its own front frames by an image-edit model)
//   viewsOf   for views: the prop whose views these are
//   anglesOf  for angles: the enemy whose angles these are
//   from      for recolours: the asset ID to recolour
//   glow      true when the asset uses fullbright colours
//   note      extra instruction for whoever makes the asset

export const CATEGORIES = {
  walls: 'Wall textures',
  flats: 'Floors, ceilings and sky',
  weapons: 'First-person weapons',
  enemies: 'Zombies and enemies',
  bosses: 'Bosses',
  pickups: 'Pickups and items',
  props: 'Props and decals',
  doors: 'Doors, switches and interactive walls',
  fx: 'Projectiles and FX',
  ui: 'HUD and UI',
  levels: 'Level systems (editor, scripting, procedural)',
};

const T64 = [64, 64];

// ---------------------------------------------------------------- walls
const wall = (id, subject, tier, extra = {}) => ({
  id, cat: 'walls', tier, canvas: T64, template: 'wall', subject, ...extra,
});
const ANIM_TEX_NOTE =
  'Generate frame 1 from the prompt. Make the other frames by hand from it: change only the glowing or moving pixels.';

const WALLS = [
  wall('tex_z0_conc_a', 'poured concrete panels with form-tie holes and water streaks', 1),
  wall('tex_z0_conc_b', 'cracked concrete wall with exposed rusty rebar', 1),
  wall('tex_z0_plywood', 'weathered grey plywood sheets nailed over a window', 1),
  wall('tex_z0_metal_corr', 'rusted corrugated sheet metal with vertical ridges', 1),
  wall('tex_z0_metal_plate', 'riveted steel plate panels with chipped green paint', 2),
  wall('tex_z0_hazard', 'yellow and black hazard stripe band on grey steel', 2),
  wall('tex_z0_sign_blank', 'blank weathered metal sign panel bolted to concrete', 1, {
    note: 'Leave the sign blank. Letter it by hand with the pixel font.',
  }),
  // Behind a stairwell marker (ed_stairs): the wall the player walks up to, to go up, down, or
  // into a lift (docs/LEVEL_SYSTEMS.md#storeys).
  wall('tex_z0_stairwell', 'open doorway in a concrete wall onto a dark stairwell, the first concrete steps rising into shadow, a steel handrail', 3, {
    note: 'Seen straight on: the doorway fills the middle of the texture, concrete on both sides.',
  }),
  wall('tex_z0_lift', 'closed brushed-steel lift doors set in a concrete wall, a small call-button panel beside them', 3, {
    note: 'No numbers, letters or arrows on the panel or above the doors.',
  }),
  wall('tex_z0_ladder', 'steel rung ladder bolted to a stained concrete wall, running from bottom to top', 3, {
    note: 'The ladder runs off the top and bottom edges so it tiles upward; concrete either side.',
  }),
  wall('tex_z1_brick_a', 'sooty red brick wall with dark mortar', 1),
  wall('tex_z1_brick_b', 'red brick wall with bullet holes and a dried blood smear', 1),
  wall('tex_z1_brick_hole', 'red brick wall with a collapsed hole showing a dark interior', 2),
  wall('tex_z1_storefront', 'shattered shop window with dark, empty store shelves behind it', 1),
  wall('tex_z1_shutter', 'rolled-down steel store shutter, dented and rusty', 1),
  wall('tex_z1_siding', 'faded pale blue vinyl house siding with mould streaks', 2),
  wall('tex_z1_wallpaper', 'peeling floral wallpaper over cracked plaster', 1),
  wall('tex_z1_woodpanel', 'dark 1970s wood panelling with water damage', 2),
  wall('tex_z1_graffiti', 'red brick with spray-painted survivor tally marks and arrows, no letters', 1),
  wall('tex_z2_pillar', 'overpass support pillar, stained concrete with rust drips', 2),
  wall('tex_z2_retaining', 'concrete highway retaining wall with a drain pipe outlet', 2),
  wall('tex_z2_fence', 'chain-link fence topped with barbed wire, see-through gaps', 2, {
    note: 'The gaps in the fence must be fully transparent.',
    seeThrough: true, // the engine draws what's behind the gaps; the generator only puts it where there's something to see
  }),
  wall('tex_z2_billboard', 'blank peeling billboard paper on a steel frame', 3),
  wall('tex_z2_wreckwall', 'barricade wall of crushed cars stacked on top of each other', 2),
  wall('tex_z3_tile', 'grimy white hospital wall tile with a green stripe band', 2),
  wall('tex_z3_tile_blood', 'white hospital tile with bloody handprints', 2),
  wall('tex_z3_tarp', 'clear plastic quarantine sheeting stapled to a frame, printed biohazard symbol', 2),
  wall('tex_z3_window', 'interior observation window looking into a dark ward', 3),
  wall('tex_z3_cabinet', 'wall of dented steel medical cabinets', 3),
  wall('tex_z3_monitor', 'wall panel of dead patient monitors, one flickering green', 3, {
    frames: 2, glow: true, note: ANIM_TEX_NOTE,
  }),
  wall('tex_z4_subway_a', 'cream subway tile with a maroon band, heavy grime', 2),
  wall('tex_z4_subway_b', 'cracked, water-stained cream subway tile', 2),
  wall('tex_z4_sewer_brick', 'slimy dark brick sewer wall, dripping', 2),
  wall('tex_z4_pipes', 'wall of rusty pipes, valves and pressure gauges', 2),
  wall('tex_z4_tunnel', 'concrete subway tunnel wall with cable runs', 2),
  wall('tex_z5_machinery', 'wall of dead generator machinery and gauges', 2),
  wall('tex_z5_brick_ind', 'soot-black industrial brick', 2),
  wall('tex_z5_vent', 'large industrial vent grille, dark behind', 3),
  wall('tex_z5_furnace', 'iron furnace door with orange glow leaking from the seams', 3, {
    frames: 2, glow: true, note: ANIM_TEX_NOTE,
  }),
  wall('tex_z6_sandbag', 'stacked military sandbag wall', 2),
  wall('tex_z6_container', 'faded orange corrugated shipping container side', 2),
  wall('tex_z6_gabion', 'wire mesh military barrier filled with packed dirt', 2),
  wall('tex_z6_bunker', 'military bunker concrete with blank stencil patches', 2),
  wall('tex_z6_consoles', 'command-centre wall of old CRT monitors, a few glowing green', 3, {
    frames: 2, glow: true, note: ANIM_TEX_NOTE,
  }),
  wall('tex_z6_camonet', 'camouflage netting draped over a wall', 3),
  wall('tex_z7_flesh_a', 'pulsing pink-grey flesh wall with dark veins', 2, {
    frames: 2, note: ANIM_TEX_NOTE,
  }),
  wall('tex_z7_flesh_b', 'flesh wall with embedded teeth and ribs', 3),
  wall('tex_z7_fungus', 'fungal shelf growths and white mycelium threads', 2),
  wall('tex_z7_pustule', 'wall of glowing acid-green pustules', 2, {
    frames: 2, glow: true, note: ANIM_TEX_NOTE,
  }),
  wall('tex_z7_trans_brick', 'red brick half overgrown by flesh and fungus', 2),
  wall('tex_z7_trans_conc', 'concrete half overgrown by flesh and fungus', 3),
];

// ---------------------------------------------------------------- flats and sky
const flat = (id, subject, tier, extra = {}) => ({
  id, cat: 'flats', tier, canvas: T64, template: 'flat', subject, ...extra,
});
const sky = (id, subject, tier) => ({
  id, cat: 'flats', tier, canvas: [1024, 160], template: 'sky', subject,
  note: 'Check the wrap: put two copies side by side and fix the join.',
});

const FLATS = [
  flat('flr_asphalt', 'cracked grey asphalt road surface', 1),
  flat('flr_asphalt_line', 'asphalt with a faded yellow lane line', 1),
  flat('flr_asphalt_weeds', 'asphalt with dead weeds pushing through cracks', 2),
  flat('flr_sidewalk', 'square concrete sidewalk slabs, chipped', 1),
  flat('flr_conc', 'plain stained concrete floor', 1),
  flat('flr_wood', 'scuffed wooden floorboards', 1),
  flat('flr_carpet', 'stained, worn motel carpet with a faded pattern', 2),
  flat('flr_lino', 'grimy chequered hospital linoleum', 2),
  flat('flr_lino_blood', 'chequered linoleum with blood drag marks', 2),
  flat('flr_dirt', 'packed dirt with gravel', 2),
  flat('flr_grass_dead', 'dead brown grass', 2),
  flat('flr_mud', 'wet mud with tyre tracks', 3),
  flat('flr_grate', 'metal floor grate with darkness beneath', 2),
  flat('flr_diamond', 'diamond-plate steel floor', 2),
  flat('flr_water', 'murky sewer water with ripples', 2, { frames: 4, note: ANIM_TEX_NOTE }),
  flat('flr_acid', 'glowing toxic acid pool, bubbling', 2, {
    frames: 4, glow: true, note: `${ANIM_TEX_NOTE} This floor hurts the player.`,
  }),
  flat('flr_flesh', 'fleshy floor with pulsing veins', 2, { frames: 2, note: ANIM_TEX_NOTE }),
  flat('cel_drop', 'water-stained drop-ceiling tiles', 1),
  flat('cel_drop_light', 'drop-ceiling with a fluorescent light panel', 1, {
    frames: 2, glow: true, note: `${ANIM_TEX_NOTE} Frame 2 is the light flickered off.`,
  }),
  flat('cel_conc', 'cracked concrete ceiling', 1),
  flat('cel_pipes', 'ceiling of pipes and ducts', 2),
  flat('cel_wood', 'exposed wooden roof joists', 2),
  flat('cel_metal', 'underside of a corrugated metal roof', 2),
  flat('cel_fungus', 'ceiling dripping with fungal growth', 2),
  sky('sky_dusk', 'burning city skyline at dusk, orange haze, columns of smoke', 1),
  sky('sky_night', 'rainy night, heavy cloud, distant fires on the horizon', 2),
  sky('sky_toxic', 'sickly green dawn haze over ruined towers, drifting spore clouds', 2),
];

// ---------------------------------------------------------------- weapons
const weapon = (id, subject, states, tier) => ({
  id, cat: 'weapons', tier, canvas: [192, 128], template: 'weapon', subject, states,
});

const WEAPONS = [
  weapon('wpn_axe', 'a red fire axe with a chipped steel blade, held in both hands', { idle: 1, swing: 4 }, 1),
  weapon('wpn_pistol', 'a worn black 9mm semi-automatic pistol, held in the right hand', { idle: 1, fire: 2, reload: 4, flash: 1 }, 1),
  weapon('wpn_shotgun', 'a pump-action shotgun with a scratched wooden stock and forend', { idle: 1, fire: 2, pump: 3, load: 2, flash: 1 }, 1),
  weapon('wpn_dbl', 'a sawn-off double-barrel shotgun wrapped with tape', { idle: 1, fire: 2, reload: 5, flash: 1 }, 2),
  weapon('wpn_rifle', 'a battered military assault rifle with a taped magazine', { idle: 1, fire: 2, reload: 4, flash: 2 }, 2),
  weapon('wpn_nailgun', 'a modified industrial nail gun with a scrap drum magazine and a car-battery pack', { idle: 1, fire: 2, reload: 3, flash: 1 }, 2),
  weapon('wpn_flamer', 'a home-made flamethrower: a pipe nozzle with a blue pilot light, fed by a propane tank', { idle: 2, fire: 2, reload: 3 }, 2),
  weapon('wpn_pipebomb', 'a capped steel pipe bomb with a wick fuse, held in the right hand, lighter in the left', { idle: 1, light: 2, throw: 3 }, 2),
];

// ---------------------------------------------------------------- enemies
const STD = { idle: 2, walk: 4, atk: 3, pain: 1, die: 5 };
const enemy = (id, subject, states, tier, canvas = T64, extra = {}) => ({
  id, cat: 'enemies', tier, canvas, template: 'sprite', subject, states, ...extra,
});

// Angles (ADR 0004, version 2): an enemy's idle and walk seen from the front-right quarter (a2),
// right side (a3), back-right quarter (a4) and back (a5), each frame redrawn from the matching
// front frame so the pose carries over. The game mirrors them for the left side; attacks, pain
// and death stay front-on (docs/ENGINE.md#enemy-angles).
const ANGLES_NOTE = 'Idle and its move (walk, run or crawl), each frame redrawn from the front frame of the same state and frame number by Qwen-Image-Edit-2511 with the multiple-angles LoRA, then cut out and palette-locked by art-source/angles/process_angles.py: same figure height as the front frame, feet on the same row, facing the right side of the canvas for a2-a4.';
const angles = (of, states = { idle: 2, walk: 4 }, tier = 2, canvas = T64) => ({
  id: `${of}_angles`, cat: 'enemies', tier, canvas, template: 'sprite', source: 'redraw', anglesOf: of,
  subject: `${of.replace('enm_', '').replace(/_/g, ' ')} from the front-right quarter, right side, back-right quarter and back`,
  note: ANGLES_NOTE,
  states: Object.fromEntries([2, 3, 4, 5].flatMap((k) => Object.entries(states).map(([s, n]) => [`${s}_a${k}`, n]))),
});

const ENEMIES = [
  angles('enm_shambler'),
  enemy('enm_shambler', 'rotting zombie in a torn office shirt and tie, grey-green skin, glowing green eyes, arms reaching forward', STD, 1),
  angles('enm_shambler_hivis'),
  enemy('enm_shambler_hivis', 'recolour of the Shambler: faded orange hi-vis vest, khaki trousers', STD, 2, T64, {
    source: 'recolour', from: 'enm_shambler',
  }),
  angles('enm_shambler_scrubs'),
  enemy('enm_shambler_scrubs', 'recolour of the Shambler: blood-stained pale blue scrubs', STD, 2, T64, {
    source: 'recolour', from: 'enm_shambler',
  }),
  angles('enm_runner', { idle: 2, run: 4 }),
  enemy('enm_runner', 'emaciated zombie in a ripped tracksuit, hunched forward mid-sprint, jaw hanging open, glowing green eyes', { idle: 2, run: 4, atk: 3, pain: 1, die: 5 }, 1),
  angles('enm_crawler', { idle: 2, crawl: 4 }),
  enemy('enm_crawler', 'legless zombie torso dragging itself forward on its arms, low to the ground, glowing green eyes', { idle: 2, crawl: 4, atk: 3, pain: 1, die: 5 }, 2, T64, {
    note: 'The figure sits in the lower half of the canvas.',
  }),
  angles('enm_bloater', undefined, 2, [96, 96]),
  enemy('enm_bloater', 'grossly swollen zombie covered in glowing green pustules, belly stretched tight', { idle: 2, walk: 4, atk: 3, pain: 1, burst: 6 }, 2, [96, 96], { glow: true }),
  angles('enm_spitter'),
  enemy('enm_spitter', 'gaunt zombie with a split, distended jaw and a throat swollen with green acid', { idle: 2, walk: 4, spit: 2, pain: 1, die: 5 }, 2),
  angles('enm_screamer', undefined, 3),
  enemy('enm_screamer', 'very tall, thin zombie with a torn-open throat, head thrown back mid-shriek', { idle: 2, walk: 4, scream: 2, pain: 1, die: 5 }, 3),
  angles('enm_brute', undefined, 2, [96, 96]),
  enemy('enm_brute', 'huge zombie in cracked black riot armour carrying a dented riot shield with no markings', { idle: 2, walk: 4, atk: 3, block: 1, pain: 1, die: 5 }, 2, [96, 96]),
  angles('enm_hazmat'),
  enemy('enm_hazmat', 'zombie in a torn yellow hazmat suit, cracked fogged visor, green gas leaking from the tears', STD, 2),
  angles('enm_dog', { idle: 2, run: 4 }),
  enemy('enm_dog', 'infected dog with patchy fur, exposed ribs and glowing green eyes', { idle: 2, run: 4, bite: 3, pain: 1, die: 4 }, 2, T64, {
    note: 'The dog sits in the lower half of the canvas, facing the camera.',
  }),
  angles('enm_raider_gun'),
  enemy('enm_raider_gun', 'scavenger raider in scrap-metal armour and a gas mask, aiming a rifle', { idle: 2, walk: 4, shoot: 2, pain: 1, die: 5 }, 2, T64, {
    note: 'Raiders are living humans: no glowing eyes.',
  }),
  angles('enm_raider_fire', undefined, 3),
  enemy('enm_raider_fire', 'raider in a welding mask and leather apron, holding a lit bottle firebomb', { idle: 2, walk: 4, throw: 3, pain: 1, die: 5 }, 3, T64, {
    note: 'Raiders are living humans: no glowing eyes.',
  }),
  enemy('enm_gib', 'humanoid body bursting apart into chunky red pieces and bone', { gib: 6 }, 1, T64, {
    note: 'Shared by every humanoid enemy.',
  }),
];

// ---------------------------------------------------------------- bosses
const boss = (id, subject, states, canvas) => ({
  id, cat: 'bosses', tier: 2, canvas, template: 'sprite', subject, states,
});

const BOSSES = [
  boss('bos_abomination', 'fused mass of a dozen rotting bodies with many arms and several heads, dragging itself forward on its hands', { idle: 2, walk: 4, slam: 3, vomit: 2, pain: 1, die: 6 }, [160, 160]),
  boss('bos_warden', "mutated military commander in a torn officer's coat, one arm fused into a rotary machine gun, fungus bursting through the uniform", { idle: 2, walk: 4, fire: 3, pain: 1, die: 6 }, [160, 160]),
  { ...boss('bos_hiveheart', 'giant pulsing fungal heart grown into a collapsed building, armoured with bony plates, thick tendrils, a cluster of glowing green eyes', { idle: 4, lash: 3, spawn: 3, pain: 2, core: 4, die: 8 }, [192, 192]), glow: true,
    note: 'It never moves, so the front view is the only view. "core" frames are phase two, after the bony plates fall away.' },
  boss('bos_tendril', 'thick fleshy tendril with a fungal tip, bursting up out of the floor', { rise: 3, sway: 2, lash: 3 }, [64, 128]),
];

// ---------------------------------------------------------------- pickups
const pickup = (id, subject, tier, effect, extra = {}) => ({
  id, cat: 'pickups', tier, canvas: [32, 32], template: 'pickup', subject, effect, ...extra,
});
const wpk = (id, subject, tier, effect) => ({
  id, cat: 'pickups', tier, canvas: [64, 32], template: 'pickup_side', subject, effect,
});

const PICKUPS = [
  pickup('pkp_canned', 'dented tin can of beans with a torn label', 2, '+5 health'),
  pickup('pkp_bandage', 'rolled white bandage with a safety pin', 1, '+10 health'),
  pickup('pkp_medkit', 'battered green metal first-aid tin with a white cross', 1, '+25 health'),
  pickup('pkp_trauma', 'olive military trauma bag with straps', 2, '+50 health'),
  pickup('pkp_adrenaline', 'syringe filled with glowing yellow fluid', 2, '+25 over max, brief speed boost', { glow: true }),
  pickup('pkp_scrap', 'small bent scrap-metal armour plate with rivets', 2, '+5 armour'),
  pickup('pkp_vest', 'worn grey-green bulletproof vest', 1, '+50 armour'),
  pickup('pkp_riot', 'black riot armour chest piece, scuffed', 2, '+100 armour'),
  pickup('pkp_ammo_9mm_mag', 'single black pistol magazine', 1, '12 rounds'),
  pickup('pkp_ammo_9mm_box', 'small cardboard box of pistol bullets', 1, '50 rounds'),
  pickup('pkp_ammo_shells', 'four red shotgun shells lying together', 1, '4 shells'),
  pickup('pkp_ammo_shells_box', 'open cardboard box full of red shotgun shells', 1, '20 shells'),
  pickup('pkp_ammo_rifle_mag', 'curved rifle magazine', 2, '30 rounds'),
  pickup('pkp_ammo_rifle_box', 'olive metal ammunition can', 2, '120 rounds'),
  pickup('pkp_ammo_nails', 'battered yellow box of industrial nails', 2, '50 nails'),
  pickup('pkp_ammo_fuel', 'small dented propane tank', 2, '50 fuel'),
  pickup('pkp_ammo_pipebomb', 'single capped pipe bomb with a fuse', 2, '1 bomb'),
  pickup('pkp_ammo_pipebomb_x3', 'three pipe bombs taped together', 2, '3 bombs'),
  pickup('pkp_key_red', 'plastic security keycard with a red stripe and a clip', 1, 'Opens red doors'),
  pickup('pkp_key_blue', 'recolour of the red keycard with a blue stripe', 1, 'Opens blue doors', { source: 'recolour', from: 'pkp_key_red' }),
  pickup('pkp_key_yellow', 'recolour of the red keycard with a yellow stripe', 2, 'Opens yellow doors', { source: 'recolour', from: 'pkp_key_red' }),
  pickup('pkp_gasmask', 'rubber gas mask with twin filters', 2, 'Immune to toxic gas and acid floors for 30 s'),
  pickup('pkp_rage', 'glass vial of glowing red serum', 2, 'Melee does 5x damage until the level ends', { glow: true }),
  pickup('pkp_backpack', 'stuffed military rucksack', 2, 'Doubles max ammo'),
  pickup('pkp_nightvision', 'night-vision goggles with a green lens glint', 3, 'Lights up dark areas for 60 s', { glow: true }),
  pickup('pkp_map', 'folded paper city map with pen marks', 3, 'Reveals the full automap'),
  pickup('pkp_tape', 'cassette tape with a hand-written blank label', 2, 'Secret collectible audio log'),
  wpk('wpk_axe', 'red fire axe', 1, 'Weapon 1'),
  wpk('wpk_pistol', 'black 9mm pistol', 1, 'Weapon 2'),
  wpk('wpk_shotgun', 'pump shotgun', 1, 'Weapon 3'),
  wpk('wpk_dbl', 'taped sawn-off double-barrel shotgun', 2, 'Weapon 4'),
  wpk('wpk_rifle', 'battered assault rifle', 2, 'Weapon 5'),
  wpk('wpk_nailgun', 'modified nail gun with a drum magazine', 2, 'Weapon 6'),
  wpk('wpk_flamer', 'home-made flamethrower with a propane tank', 2, 'Weapon 7'),
  wpk('wpk_pipebomb', 'crate of pipe bombs, lid open', 2, 'Weapon 8'),
];

// ---------------------------------------------------------------- props and decals
const prop = (id, canvas, subject, tier, extra = {}) => ({
  id, cat: 'props', tier, canvas, template: 'sprite', subject, ...extra,
});
// Decals lie flat on a floor or stick flat to a wall (docs/ENGINE.md#decals). The game places,
// turns and sizes them, and leaves more in play: blood, bullet holes, scorch marks.
const DECAL_NOTE = {
  floor: 'Lies flat on the floor: seen from straight above, centred, with clear magenta all round so no edge touches the canvas. The game turns it to any angle.',
  wall: 'Sticks flat to a wall: seen straight on, centred, with clear magenta all round so no edge touches the canvas.',
};
const decal = (id, canvas, subject, surface) => ({
  id, cat: 'props', tier: 3, canvas, template: 'decal', subject, surface, note: DECAL_NOTE[surface],
});
// Views: a boxy prop drawn from five angles (front, front-right quarter, right side,
// back-right quarter, back), rendered from one 3D model of it so the sides agree. The game
// shows the view for where the player stands and mirrors 2-4 for the left side; without the
// views it shows the prop's single front-facing image (docs/ENGINE.md#props-with-views).
const VIEWS_NOTE = 'Rendered from a 3D model: art-source/views/ (TRELLIS.2 from the prop\'s own image, then render_views.py and process_views.py). One scale for all five views, pivot at the canvas centre, lowest point on the bottom row.';
const views = (of, canvas, tier = 2) => ({
  id: `${of}_views`, cat: 'props', tier, canvas, template: 'sprite', source: 'render', viewsOf: of, frames: 5,
  subject: `${of.replace('prp_', '').replace(/_/g, ' ')} from five angles: front, front-right quarter, right side, back-right quarter, back`, note: VIEWS_NOTE,
});
const TALL = [64, 128];
const WIDE = [128, 64];
const LOOP_NOTE = 'Generate as one strip so the frames match.';

const PROPS = [
  prop('prp_car_burnt', WIDE, 'burnt-out sedan seen from the front, no wheels, scorched paint', 1),
  prop('prp_van', WIDE, 'rusted delivery van seen from the back, doors hanging open', 2),
  prop('prp_cart', T64, 'overturned shopping cart', 2),
  prop('prp_trash', T64, 'pile of split black trash bags', 1),
  prop('prp_dumpster', T64, 'rusty green dumpster with the lid half open', 1),
  prop('prp_barrel', T64, 'rusty steel oil drum', 1),
  prop('prp_barrel_red', T64, 'red fuel barrel with a flammable warning diamond', 1, { note: 'Explodes when shot (fx_explosion).' }),
  prop('prp_barrel_toxic', T64, 'dented barrel leaking glowing green ooze', 2, { frames: 2, glow: true, note: LOOP_NOTE }),
  prop('prp_firebarrel', T64, 'oil drum with flames rising out of the top', 1, { frames: 4, glow: true, note: LOOP_NOTE }),
  prop('prp_cone', T64, 'faded orange traffic cone', 2),
  prop('prp_barrier', WIDE, 'concrete jersey road barrier, chipped', 2),
  prop('prp_sandbags', T64, 'waist-high stack of sandbags', 2),
  prop('prp_lamp', TALL, 'tall street lamp with a lit orange sodium bulb', 1, { glow: true }),
  prop('prp_lamp_broken', TALL, 'street lamp snapped and bent over, dark', 2),
  prop('prp_hydrant', T64, 'red fire hydrant, paint peeling', 2),
  prop('prp_mailbox', T64, 'dented blue street mailbox with no logos', 3),
  prop('prp_bench', WIDE, 'bus-stop bench with broken slats', 3),
  prop('prp_tree_dead', TALL, 'leafless dead tree with twisted branches', 2),
  prop('prp_corpse_a', T64, 'civilian corpse lying face down', 1),
  prop('prp_corpse_pile', WIDE, 'heap of bodies under a stained tarp', 2),
  prop('prp_bodybag', T64, 'zipped black body bag on the ground', 2),
  prop('prp_gurney', T64, 'hospital gurney with a blood-stained sheet', 2),
  prop('prp_wheelchair', T64, 'empty rusty wheelchair', 3),
  prop('prp_ivstand', TALL, 'IV stand with an empty drip bag', 3),
  prop('prp_vending', TALL, 'vending machine with cracked glass, lights flickering', 2, { frames: 2, glow: true, note: LOOP_NOTE }),
  prop('prp_payphone', TALL, 'payphone with the receiver hanging down', 3),
  prop('prp_crate', T64, 'wooden military supply crate', 2),
  prop('prp_floodlight', TALL, 'military floodlight on a tripod, beam lit', 2, { glow: true }),
  prop('prp_wire', WIDE, 'coil of razor wire', 2),
  prop('prp_hedgehog', T64, 'steel anti-tank hedgehog of crossed beams', 3),
  prop('prp_tent', WIDE, 'torn olive military tent', 3),
  prop('prp_campfire', T64, 'survivor campfire ringed with stones', 2, { frames: 4, glow: true, note: LOOP_NOTE }),
  prop('prp_generator', T64, 'dead portable generator with cables', 3),
  prop('prp_hive_pod', T64, 'fleshy pod with something moving inside', 2, { frames: 2, note: LOOP_NOTE }),
  prop('prp_hive_stalk', TALL, 'tall fungal stalk with a glowing cap', 2, { glow: true }),
  prop('prp_hive_cocoon', TALL, 'upright human shape wrapped in white mycelium', 3),
  decal('dcl_blood_floor_a', T64, 'blood splatter seen from directly above', 'floor'),
  decal('dcl_blood_floor_b', T64, 'blood pool with drag marks seen from directly above', 'floor'),
  decal('dcl_blood_wall_a', T64, 'blood spray, flat on a wall', 'wall'),
  decal('dcl_blood_wall_b', T64, 'bloody handprint smear, flat on a wall', 'wall'),
  decal('dcl_scorch', T64, 'black scorch mark from an explosion, seen from directly above', 'floor'),
  decal('dcl_bullethole', [16, 16], 'single bullet hole with cracks', 'wall'),
  decal('dcl_puddle', T64, 'dark water puddle seen from directly above', 'floor'),
  views('prp_car_burnt', [160, 64]),
  views('prp_dumpster', [80, 64]),
  views('prp_van', [128, 64]),
  views('prp_crate', [64, 64]),
  views('prp_vending', [64, 128]),
  views('prp_bench', [128, 64], 3),
  views('prp_generator', [64, 64], 3),
  views('prp_barrier', [144, 64]),
  views('prp_mailbox', [64, 64], 3),
  views('prp_tent', [128, 64], 3),
  views('prp_gurney', [64, 64]),
  views('prp_wheelchair', [64, 64], 3),
  views('prp_floodlight', [64, 128]),
];

// ---------------------------------------------------------------- doors, switches
const door = (id, subject, tier, extra = {}) => ({
  id, cat: 'doors', tier, canvas: T64, template: 'wall', subject, ...extra,
});
const TWO_STATE_NOTE = 'Generate frame 1. Make frame 2 by hand from it so the two line up exactly.';

const DOORS = [
  door('int_door_metal', 'grey steel door with a small wire-glass window', 1),
  door('int_door_wood', 'scuffed panelled wooden house door', 1),
  door('int_door_red', 'steel security door with a glowing red light strip down the middle', 1, { glow: true }),
  door('int_door_blue', 'recolour of the red security door with a blue light strip', 1, { source: 'recolour', from: 'int_door_red', glow: true }),
  door('int_door_yellow', 'recolour of the red security door with a yellow light strip', 2, { source: 'recolour', from: 'int_door_red', glow: true }),
  door('int_door_jamb', 'narrow steel door frame, for the side walls of a door opening', 1),
  door('int_door_exit', 'heavy door with a blank green sign above it', 1, { glow: true, note: 'Letter EXIT on the sign by hand.' }),
  door('int_door_garage', 'rusty roll-up garage door', 2),
  door('int_door_hosp', 'double hospital doors with round windows', 2),
  door('int_door_blast', 'heavy military blast door with locking bolts', 2),
  door('int_secret_crack', 'brick wall with a faint hairline crack', 2, { note: 'Must match tex_z1_brick_a except for the crack.' }),
  door('int_boards', 'boarded-up doorway', 2, { frames: 2, note: 'Frame 2: the same doorway with the boards smashed in.' }),
  door('int_switch_lever', 'wall-mounted lever switch on a steel plate', 1, { frames: 2, note: `${TWO_STATE_NOTE} Frame 1 lever up, frame 2 lever down.` }),
  door('int_keypad', 'keycard reader panel on a steel wall', 1, { frames: 2, glow: true, note: `${TWO_STATE_NOTE} Frame 1 red light, frame 2 green light.` }),
  door('int_switch_button', 'big button panel on a steel wall', 2, { frames: 2, glow: true, note: `${TWO_STATE_NOTE} Frame 1 dark, frame 2 lit red.` }),
  door('int_switch_breaker', 'electrical breaker box on a concrete wall', 2, { frames: 2, note: `${TWO_STATE_NOTE} Frame 1 off, frame 2 on with sparks.` }),
];

// ---------------------------------------------------------------- fx
const fx = (id, size, subject, frames, tier, extra = {}) => ({
  id, cat: 'fx', tier, canvas: [size, size], template: 'fx', subject, frames, ...extra,
});
const HAND_SMALL = 'Quicker to draw by hand in Aseprite than to generate at this size.';

const FX = [
  fx('fx_puff', 16, 'bullet impact: grey dust burst with a bright spark', 4, 1, { source: 'hand', note: HAND_SMALL }),
  fx('fx_blood', 32, 'blood spurt spraying outward', 4, 1),
  fx('fx_explosion', 96, 'round fireball explosion, orange and yellow, with black smoke at the edges', 6, 1, { glow: true }),
  fx('fx_gibs', 16, 'six separate chunks: bone, meat, a hand, a jaw, rib piece, eyeball', 6, 2, {
    note: 'Six separate pieces, not an animation. They bounce as physics debris.',
  }),
  fx('fx_smoke', 32, 'grey smoke puff expanding and fading', 4, 2),
  fx('fx_fire_loop', 64, 'burning flames on the ground', 4, 2, { glow: true }),
  fx('fx_flame_stream', 32, 'ball of flamethrower fire', 4, 2, { glow: true }),
  fx('fx_acid_spit', 16, 'glob of glowing green acid in flight', 2, 2, { glow: true }),
  fx('fx_acid_splash', 32, 'glowing green acid splash on impact', 4, 2, { glow: true }),
  fx('fx_toxic_cloud', 64, 'lingering cloud of green toxic gas', 4, 2),
  fx('fx_nail', 16, 'single steel nail in flight, side view', 1, 2, { source: 'hand', note: HAND_SMALL }),
  fx('fx_pipebomb_fly', 16, 'spinning pipe bomb with a lit, sparking fuse', 2, 2),
  fx('fx_tracer', 16, 'enemy bullet tracer, short bright streak', 1, 2, { source: 'hand', note: HAND_SMALL, glow: true }),
  fx('fx_spore', 32, "glowing fungal spore ball, the Hive Heart's projectile", 2, 2, { glow: true }),
  fx('fx_firebomb_fly', 16, 'spinning bottle firebomb with a burning rag', 2, 3, { glow: true }),
  fx('fx_scream_ring', 64, 'expanding pale shockwave ring', 4, 3),
  fx('fx_casing', 16, 'brass shell casing tumbling', 2, 3, { source: 'hand', note: HAND_SMALL }),
  fx('fx_spawn_dirt', 64, 'burst of dirt and debris as a zombie claws up from the ground', 4, 3),
  fx('fx_spark', 16, 'electrical spark crackle', 3, 3, { source: 'hand', note: HAND_SMALL, glow: true }),
];

// ---------------------------------------------------------------- ui
// The logo family shares one construction; see docs/ART_BIBLE.md#logo.
const LOGO_NOTE = 'Logo: follow the construction in the art bible (Logo section) and the sketch in docs/img/logo-direction.png. Palette only, 2 px Night (n0) outline (1 px on the marks), hard pixels, no text other than the word. ';
// Menu pieces are worn by the HTML menus at 2× or 3×, so every pixel shows.
const MENU_NOTE = 'Menu art: same metal as ui_statusbar (attach it as a reference). Hard pixel edges, no anti-aliasing, lit from the top-left. ';
const INTRO_NOTE = 'Intro story card. The game types the caption over the bottom fifth: keep that strip dark and calm. Caption: ';

const UI = [
  { id: 'ui_statusbar', cat: 'ui', tier: 1, canvas: [384, 32], template: 'ui',
    subject: 'riveted gunmetal status bar with recessed slots for ammo, health, a face portrait, armour and three key slots' },
  { id: 'ui_face_hp_c', cat: 'ui', tier: 1, canvas: [32, 32], template: 'portrait',
    subject: 'looking straight ahead', frames: 5,
    note: 'Use the ui_face_ref reference. 5 frames, from healthy to badly beaten and bloody.' },
  { id: 'ui_face_hp_l', cat: 'ui', tier: 2, canvas: [32, 32], template: 'portrait',
    subject: 'glancing to the left', frames: 5, note: 'Same 5 health stages as ui_face_hp_c.' },
  { id: 'ui_face_hp_r', cat: 'ui', tier: 2, canvas: [32, 32], template: 'portrait',
    subject: 'glancing to the right', frames: 5, note: 'Same 5 health stages as ui_face_hp_c. Or mirror ui_face_hp_l and fix the scar side by hand.' },
  { id: 'ui_face_special', cat: 'ui', tier: 2, canvas: [32, 32], template: 'portrait',
    subject: 'four expressions: hurt grimace, grin, dead with eyes closed, wearing a gas mask', frames: 4 },
  { id: 'ui_font_big', cat: 'ui', tier: 1, canvas: [132, 16], source: 'hand',
    subject: 'digits 0-9 and %, 12 x 16 px per glyph, stencil style', note: 'One sheet, drawn by hand.' },
  { id: 'ui_font_small', cat: 'ui', tier: 1, canvas: [128, 48], source: 'hand',
    subject: 'A-Z, 0-9 and punctuation, 8 x 8 px per glyph', note: 'One sheet. Draw by hand or adapt an openly licensed pixel font.' },
  { id: 'ui_key_icons', cat: 'ui', tier: 1, canvas: [8, 8], template: 'ui',
    subject: 'tiny keycard icon', frames: 3, note: 'Frames: red, blue, yellow. Make one and recolour the others.' },
  { id: 'ui_crosshair', cat: 'ui', tier: 1, canvas: [16, 16], source: 'hand',
    subject: 'three crosshair styles: dot, cross, open brackets', frames: 3 },
  // The logo: "The Line". Hand-lettered (AI can't spell); construction in docs/ART_BIBLE.md#logo,
  // with a direction sketch in docs/img/logo-direction.png.
  { id: 'ui_logo', cat: 'ui', tier: 1, canvas: [256, 64], source: 'hand',
    subject: 'WALLROT wordmark: heavy chamfered concrete capitals cut by a hazard-striped quarantine line across their lower third; WALL is clean concrete above the line and rotting green below it with drips; the line is torn out at the seam between WALL and ROT, and ROT has rotted through almost to the top',
    note: `${LOGO_NOTE}Cap height 40 px, strokes 9 px, the line 5 px tall at y 27 to 31. The A's crossbar sits above the line; the W's middle stroke rises to two-thirds height.`,
    redraw: { replaces: 'f503256b6e39d8e74fade3510ab7e2aad9762f9dca545aa34b039453717845b4', why: 'the game is now Wallrot: this wordmark still says ROTLINE', hide: true } },
  { id: 'ui_logo_mark', cat: 'ui', tier: 2, canvas: [32, 32], source: 'hand',
    subject: 'the logo\'s W alone as a concrete slab, the hazard line across its middle, the lower half rotting green with two short drips',
    note: `${LOGO_NOTE}The game's browser icon and app icon; exported ×16 and ×32 for avatars.`,
    redraw: { replaces: '108b61ae84d67381d07ce3a15c8e9f029604d22ddd9202a417a4dfeac078a43e', why: 'the game is now Wallrot: the mark is a W now, not the R', hide: true } },
  { id: 'ui_logo_mark_small', cat: 'ui', tier: 2, canvas: [16, 16], source: 'hand',
    subject: 'the logo mark redrawn for 16 pixels: the W\'s three strokes in light grey above a 2-pixel amber line, green below it',
    note: `${LOGO_NOTE}Drawn at this size, not shrunk from ui_logo_mark: a browser tab is too small for cracks or drips.`,
    redraw: { replaces: '9fc82c40a39266f497450e269266bb7288fe06a5282238dd8bfefd0c667a90f1', why: 'the game is now Wallrot: the mark is a W now, not the R', hide: true } },
  { id: 'ui_logo_mono', cat: 'ui', tier: 3, canvas: [256, 64], source: 'hand',
    subject: 'the wordmark in one colour (f2ece0): the concrete solid, the line as cut stripes, the rot hollow (outline and drips only)',
    note: `${LOGO_NOTE}For watermarks, merch and anywhere one ink is all there is. Same shapes as ui_logo, pixel for pixel.`,
    redraw: { replaces: 'c8de70d36091b2fad56d8fcffc847ed77bf997372b456a5561508b795ea75946', why: 'the game is now Wallrot: this one-colour wordmark still says ROTLINE', hide: true } },
  { id: 'ui_title_bg', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene',
    subject: 'lone survivor silhouette facing the floodlit quarantine wall at dusk, burning city behind' },
  // Intro: six story cards before the first New game (skippable, replayable from the title).
  // Same scene template as the title, so they read as one sequence; see docs/ART_BIBLE.md#intro-and-title-screen.
  { id: 'ui_intro_bloom', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene', glow: true,
    subject: 'night city skyline, a vast pale sickly-green spore cloud billowing up from a hospital building in the middle distance, ambulance lights flashing in the street below',
    note: `${INTRO_NOTE}"Eleven years ago, something bloomed under St. Agnes Hospital."` },
  { id: 'ui_intro_rise', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene', glow: true,
    subject: 'city street at night, a crowd of silhouetted shambling dead with glowing green eyes walking toward the viewer past an overturned burning car',
    note: `${INTRO_NOTE}"We called it the Rot. The dead got up and kept walking."` },
  { id: 'ui_intro_wall', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene', glow: true,
    subject: 'a towering concrete quarantine wall with floodlight towers and razor wire across the frame, small soldier silhouettes on top, searchlight beams sweeping over a crowd at its base',
    note: `${INTRO_NOTE}"The army ringed the city with concrete and floodlights. The Wall."` },
  { id: 'ui_intro_fall', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene', glow: true,
    subject: 'a breached quarantine checkpoint: the gate torn open, abandoned military trucks burning, sandbags overgrown with pale fungus, the dead pouring through the gap',
    note: `${INTRO_NOTE}"Then the Wall fell, and nobody came back for the rest of us."` },
  { id: 'ui_intro_years', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene', glow: true,
    subject: 'a scavenger hideout in a ruined apartment at night: a military field radio with a glowing dial on a crate beside a candle, a fire axe leaning on the wall, a blank map pinned above',
    note: `${INTRO_NOTE}"Eleven winters of scavenging. Then the radio spoke."` },
  { id: 'ui_intro_road', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene',
    subject: 'the scavenger seen from behind at the start of a ruined main street at dusk: shaved head, red bandana, olive jacket, rucksack, fire axe in one hand, the distant floodlit quarantine wall on the horizon',
    note: `${INTRO_NOTE}"Evac flies from beyond the wall. Seven zones away." Attach ui_face_ref so the scavenger matches the status-bar portrait.` },
  // Title screen in layers: the game drifts them apart for parallax and sweeps the floodlight.
  // ui_title_bg stays as the single-image version (and the fallback until all layers exist).
  { id: 'ui_title_sky', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene',
    subject: 'dusk sky only, heavy smoke clouds lit orange and blood-red from below, darker toward the top, no buildings, no ground',
    note: 'Title layer 1 of 4 (back). Fully opaque.' },
  { id: 'ui_title_city', cat: 'ui', tier: 2, canvas: [384, 216], template: 'layer', glow: true,
    subject: 'a band of burning city skyline silhouettes across the lower half, ruined towers, fires and smoke columns',
    note: 'Title layer 2 of 4. Everything above the skyline must key out to transparent.' },
  { id: 'ui_title_wall', cat: 'ui', tier: 2, canvas: [384, 216], template: 'layer', glow: true,
    subject: 'a long concrete quarantine wall across the lower third with two floodlight towers and coils of razor wire, lamps glowing',
    note: 'Title layer 3 of 4. Leave the top 60% transparent.' },
  { id: 'ui_title_survivor', cat: 'ui', tier: 2, canvas: [384, 216], template: 'layer',
    subject: 'a lone survivor in dark silhouette standing on a heap of rubble in the foreground just left of centre, back to the viewer, red bandana catching the light, fire axe in hand',
    note: 'Title layer 4 of 4 (front). The logo sits in the top third: keep it empty.' },
  { id: 'ui_title_beam', cat: 'ui', tier: 2, canvas: [96, 216], template: 'fx', glow: true,
    subject: 'one long floodlight beam, a pale yellow cone of light widening from a point at the bottom to the top of the frame',
    note: 'The game rotates and sweeps it from the tower lamps. Fullbright colours only.' },
  // Menus: the HTML menus wear these as frames, see docs/ART_BIBLE.md#menus-and-ui.
  { id: 'ui_menu_cursor', cat: 'ui', tier: 2, canvas: [16, 16], template: 'ui',
    subject: 'biohazard symbol in hazard amber with a dark outline, centred', frames: 2,
    note: `${MENU_NOTE}Frame 2 is the same symbol turned 60 degrees, so the two frames spin. It marks the chosen menu item.` },
  { id: 'ui_panel', cat: 'ui', tier: 2, canvas: [48, 48], template: 'ui',
    subject: 'square riveted gunmetal frame plate, a raised border 8 pixels wide with a rivet in each corner and scuffed rust at the edges, around a flat dark recessed centre',
    note: `${MENU_NOTE}Nine-slice: the corners (8 × 8) are drawn as they are, the edges stretch, and the centre fills the panel. Keep the border exactly 8 px and the centre one flat dark colour (n0 or n1), no rivets or marks in it.` },
  { id: 'ui_button', cat: 'ui', tier: 2, canvas: [48, 16], template: 'ui',
    subject: 'long flat gunmetal button plate with a bevelled border 4 pixels wide and a dark flat face', frames: 3,
    note: `${MENU_NOTE}Nine-slice with a 4 px border. Frames: idle (dark face, dull border), chosen (the face hazard amber x1, border lit), switched on (dark amber face, amber border) for the selected option in a row. The game writes the label over the face, so keep it flat.` },
  { id: 'ui_slider', cat: 'ui', tier: 2, canvas: [32, 8], template: 'ui',
    subject: 'thin recessed metal slot, a dark groove with a bevelled rim 3 pixels wide',
    note: `${MENU_NOTE}Nine-slice with a 3 px border; it stretches to the width of the slider.` },
  { id: 'ui_slider_knob', cat: 'ui', tier: 2, canvas: [8, 12], template: 'ui',
    subject: 'small upright metal slider knob with hazard-amber grip lines', note: MENU_NOTE },
  { id: 'ui_checkbox', cat: 'ui', tier: 2, canvas: [12, 12], template: 'ui',
    subject: 'small square riveted metal switch box', frames: 2,
    note: `${MENU_NOTE}Frames: off (dark, empty), on (a lit hazard-amber lamp in the middle).` },
  { id: 'ui_icons_touch', cat: 'ui', tier: 2, canvas: [24, 24], template: 'ui',
    subject: 'simple bold touchscreen button icon, light grey with a dark outline', frames: 6,
    note: `${MENU_NOTE}One icon per frame, read at a glance under a thumb: fire (a muzzle burst), use (an open hand), reload (a magazine), next weapon (a pistol with a curved arrow), map (a folded map), pause (two upright bars). Transparent around the icon; the game draws the round button.` },
  { id: 'ui_intermission_bg', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene',
    subject: 'hand-drawn top-down city map on stained paper, a red route marked through the districts, no text',
    note: 'Behind the level-complete tally. The game prints the tally in the middle third, so keep the middle calm (open paper, few lines).' },
  { id: 'ui_ending_bg', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene',
    subject: 'dawn over the quarantine wall, a military evac helicopter lifting off from a rooftop helipad in the foreground, rotor wash flattening dead grass, the smoking dead city behind, first pale sunlight on the wall',
    note: 'Behind the ending screen, which sits on the bottom third: keep that strip dark and calm. The one hopeful image in the game: cold dawn colours, the fire glow fading.' },
  { id: 'ui_overlay_gasmask', cat: 'ui', tier: 2, canvas: [384, 216], template: 'scene',
    subject: 'first-person view through a gas mask: two round lenses, dark rubber edges, clear transparent centre',
    note: 'The centre must be fully transparent.' },
];

// ---------------------------------------------------------------- level systems
const LEVELS = [
  { id: 'ed_icons', cat: 'levels', tier: 1, canvas: [16, 16], source: 'hand',
    subject: 'editor-only marker icons',
    states: { player_start: 1, spawner: 1, item_spawn: 1, trigger: 1, script: 1, light: 1, sound: 1, secret: 1, exit: 1, waypoint: 1 },
    note: 'Editor only, never shipped. Simple bold symbols drawn by hand.' },
  { id: 'tex_z0_collapse', cat: 'levels', tier: 2, canvas: T64, template: 'wall',
    subject: 'concrete wall cracking apart and crumbling into rubble', frames: 4,
    note: 'Scripted collapse. Generate frame 1 (cracked) and frame 4 (rubble); paint frames 2 and 3 between them by hand.' },
  { id: 'int_alarm', cat: 'levels', tier: 2, canvas: T64, template: 'wall',
    subject: 'wall-mounted red rotating alarm light on concrete', frames: 2, glow: true, note: ANIM_TEX_NOTE },
  { id: 'int_terminal', cat: 'levels', tier: 2, canvas: T64, template: 'wall',
    subject: 'wall computer terminal with a glowing green blank screen', frames: 2, glow: true,
    note: `${ANIM_TEX_NOTE} The engine draws the message text on the screen.` },
  { id: 'prp_radio', cat: 'levels', tier: 2, canvas: T64, template: 'sprite',
    subject: 'military field radio on a crate, its dial glowing', glow: true },
  { id: 'prp_rubble', cat: 'levels', tier: 2, canvas: WIDE, template: 'sprite',
    subject: 'pile of broken concrete and rebar blocking a passage' },
  { id: 'fx_ceiling_dust', cat: 'levels', tier: 2, canvas: [32, 32], template: 'fx',
    subject: 'dust and small debris falling from the ceiling', frames: 4 },
  { id: 'tex_z1_brick_c', cat: 'levels', tier: 2, canvas: T64, template: 'wall', subject: 'plain sooty red brick with light chipping', note: 'Filler variant for procedural levels. Must sit seamlessly next to tex_z1_brick_a.' },
  { id: 'tex_z2_retaining_b', cat: 'levels', tier: 2, canvas: T64, template: 'wall', subject: 'concrete retaining wall with water stains and no pipe', note: 'Filler variant. Must sit seamlessly next to tex_z2_retaining.' },
  { id: 'tex_z3_tile_c', cat: 'levels', tier: 2, canvas: T64, template: 'wall', subject: 'grimy white hospital wall tile with a green stripe band and a few cracked tiles', note: 'Filler variant. Must sit seamlessly next to tex_z3_tile.' },
  { id: 'tex_z4_subway_c', cat: 'levels', tier: 2, canvas: T64, template: 'wall', subject: 'cream subway tile with a maroon band, cleaner, with a missing-tile patch', note: 'Filler variant. Must sit seamlessly next to tex_z4_subway_a.' },
  { id: 'tex_z5_brick_ind_b', cat: 'levels', tier: 2, canvas: T64, template: 'wall', subject: 'soot-black industrial brick with rust drips', note: 'Filler variant. Must sit seamlessly next to tex_z5_brick_ind.' },
  { id: 'tex_z6_sandbag_b', cat: 'levels', tier: 2, canvas: T64, template: 'wall', subject: 'sandbag wall with torn bags spilling sand', note: 'Filler variant. Must sit seamlessly next to tex_z6_sandbag.' },
  { id: 'tex_z7_fungus_b', cat: 'levels', tier: 2, canvas: T64, template: 'wall', subject: 'dense fungal shelf growths with few mycelium threads', note: 'Filler variant. Must sit seamlessly next to tex_z7_fungus.' },
];

// ---------------------------------------------------------------- references (art-source only)
// Made first, never shipped. Every frame of the matching asset is generated
// with its reference attached as the image / character reference.
export const REFERENCES = [
  ...['enm_shambler', 'enm_runner', 'enm_crawler', 'enm_bloater', 'enm_spitter', 'enm_screamer',
    'enm_brute', 'enm_hazmat', 'enm_dog', 'enm_raider_gun', 'enm_raider_fire',
    'bos_abomination', 'bos_warden', 'bos_hiveheart', 'bos_tendril'].map((id) => ({ id: `${id}_ref`, for: id })),
  { id: 'enm_gib_ref', for: 'enm_gib', template: 'reference',
    subject: 'generic humanoid zombie in a torn grey work shirt and brown trousers, worn boots, muted green skin and glowing green eyes, intact neutral standing figure for the shared cartoon gib animation' },
  { id: 'wpn_hands_ref', for: 'wpn_*', template: 'hands',
    subject: 'two hands in black fingerless gloves with grey duct tape around the wrists, scarred knuckles, holding nothing' },
  { id: 'ui_face_ref', for: 'ui_face_*', template: 'portrait_ref',
    subject: 'weathered scavenger in their 40s, shaved head, scarred cheek, stubble, red bandana around the neck' },
];

export const ASSETS = [
  ...WALLS, ...FLATS, ...WEAPONS, ...ENEMIES, ...BOSSES, ...PICKUPS,
  ...PROPS, ...DOORS, ...FX, ...UI, ...LEVELS,
];

// Totals the art bible promises. build-assets.mjs fails if the data drifts from these.
export const EXPECTED = {
  total: 1058,
  tiers: { 1: 151, 2: 754, 3: 153 },
  categories: {
    walls: 56, flats: 35, weapons: 60, enemies: 511, bosses: 66, pickups: 35,
    props: 117, doors: 21, fx: 63, ui: 63, levels: 31,
  },
};

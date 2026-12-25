// Zone kits for the Scavenge generator: what each zone's floors are made of.
//
// One entry per zone, written out by hand from the zone's art and its campaign level,
// so a generated Main Street floor looks and plays like Main Street. Weights are relative
// ({ id: weight }); a single ID is the same as { id: 1 }. Every ID must exist in the
// manifest with the right role (tests/procgen.test.mjs checks), and anything without
// finished art draws as a placeholder until it has some.
//
// `gallery`: a storey-up ledge some rooms get: its floor (and its steps'), the ceiling `under` it
// where the room is open to the sky, and what stands on it.
//
// Room types: `walls` (one is picked per room, plus `accent` walls here and there), `floor`,
// `ceiling` (null = open sky), `light` [min, max] (0-255), `props` to dress it with,
// `outdoor` rooms want to be big, `hazard` paints a patch of a hazard floor
// ({ id, chance }), `minArea` / `maxArea` limit which rooms it can be (in cells).

export const ZONES = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7'];

/** Enemy costs against a floor's difficulty budget: a shambler is 1. */
export const ENEMY_COST = {
  enm_shambler: 1, enm_shambler_hivis: 1.1, enm_shambler_scrubs: 1, enm_crawler: 1,
  enm_runner: 1.4, enm_dog: 1.4, enm_hazmat: 1.6, enm_spitter: 1.8, enm_bloater: 2.2,
  enm_raider_gun: 2.4, enm_screamer: 2.5, enm_raider_fire: 2.6, enm_brute: 5,
};

export const KITS = {
  Z1: {
    name: 'Main Street', sky: 'sky_dusk', ambient: 150,
    corridor: { walls: { tex_z1_brick_a: 3, tex_z0_conc_a: 2, tex_z1_brick_b: 1, tex_z1_brick_c: 1 }, floor: 'flr_sidewalk', ceiling: 'cel_conc', light: [110, 140] },
    doors: { int_door_wood: 3, int_door_metal: 1 },
    gallery: { floor: 'flr_wood', under: 'cel_wood', props: { prp_crate: 2, prp_trash: 2, prp_corpse_a: 1 } },
    rooms: [
      { type: 'street', outdoor: true, minArea: 50, weight: 3, walls: { tex_z1_brick_a: 4, tex_z1_brick_b: 3, tex_z1_siding: 1, tex_z1_brick_c: 1 }, accent: { tex_z1_storefront: 3, tex_z1_shutter: 3, tex_z1_graffiti: 2, tex_z1_brick_hole: 1 },
        floor: { flr_asphalt: 3, flr_asphalt_line: 1, flr_asphalt_weeds: 1 }, ceiling: null, light: [150, 190],
        props: { prp_car_burnt: 3, prp_lamp: 3, prp_trash: 2, prp_dumpster: 1, prp_firebarrel: 1, prp_barrel_red: 1, prp_hydrant: 1, prp_cone: 1, prp_mailbox: 1, prp_corpse_a: 1 } },
      { type: 'storefront', weight: 2, walls: { tex_z1_wallpaper: 2, tex_z0_conc_b: 1 }, accent: { tex_z1_storefront: 2, tex_z1_shutter: 1 },
        floor: { flr_wood: 2, flr_conc: 1 }, ceiling: { cel_drop: 3, cel_drop_light: 1 }, light: [110, 150],
        props: { prp_trash: 2, prp_crate: 1, prp_vending: 1, prp_corpse_a: 1, prp_payphone: 1 } },
      { type: 'apartment', weight: 2, maxArea: 70, walls: { tex_z1_wallpaper: 3, tex_z1_woodpanel: 2 }, accent: { tex_z1_graffiti: 1 },
        floor: { flr_carpet: 2, flr_wood: 2 }, ceiling: { cel_wood: 2, cel_drop: 1 }, light: [90, 130],
        props: { prp_corpse_a: 2, prp_trash: 2, prp_crate: 1, prp_bench: 1 } },
      { type: 'alley', outdoor: true, maxArea: 60, weight: 2, walls: { tex_z1_brick_a: 2, tex_z1_brick_b: 2, tex_z1_brick_c: 1 }, accent: { tex_z1_graffiti: 2, tex_z1_brick_hole: 1, tex_z0_metal_corr: 1 },
        floor: { flr_asphalt: 2, flr_dirt: 1 }, ceiling: null, light: [100, 140],
        props: { prp_dumpster: 3, prp_trash: 3, prp_barrel: 1, prp_corpse_a: 1, prp_firebarrel: 1 } },
      { type: 'back room', weight: 2, maxArea: 50, walls: { tex_z0_conc_a: 2, tex_z0_plywood: 2, tex_z0_metal_corr: 1 },
        floor: 'flr_conc', ceiling: 'cel_conc', light: [70, 110], props: { prp_crate: 2, prp_barrel: 2, prp_trash: 1 } },
    ],
    enemies: [
      { id: 'enm_shambler', weight: 6 }, { id: 'enm_shambler_hivis', weight: 2 }, { id: 'enm_runner', weight: 2 },
      { id: 'enm_crawler', weight: 1, minDepth: 2 }, { id: 'enm_dog', weight: 1, minDepth: 3 }, { id: 'enm_spitter', weight: 1, minDepth: 3 },
      { id: 'enm_brute', weight: 0.4, minDepth: 4 },
    ],
  },

  Z2: {
    name: 'The Overpass', sky: 'sky_night', ambient: 120,
    corridor: { walls: { tex_z2_retaining: 3, tex_z0_conc_a: 2, tex_z0_metal_plate: 1 }, floor: 'flr_conc', ceiling: 'cel_pipes', light: [90, 120] },
    doors: { int_door_metal: 3, int_door_garage: 1 },
    gallery: { floor: 'flr_grate', under: 'cel_metal', props: { prp_crate: 2, prp_sandbags: 1, prp_barrel: 1 } },
    rooms: [
      { type: 'roadway', outdoor: true, minArea: 60, weight: 3, walls: { tex_z2_retaining: 3, tex_z2_retaining_b: 1 }, accent: { tex_z2_pillar: 3, tex_z2_fence: 2, tex_z2_billboard: 1 },
        floor: { flr_asphalt: 3, flr_asphalt_line: 2, flr_asphalt_weeds: 1 }, ceiling: null, light: [120, 160],
        props: { prp_car_burnt: 3, prp_van: 1, prp_barrier: 2, prp_cone: 2, prp_lamp: 2, prp_lamp_broken: 1, prp_firebarrel: 1 } },
      { type: 'wreck field', outdoor: true, minArea: 40, weight: 2, walls: { tex_z2_wreckwall: 3, tex_z2_retaining: 1 }, accent: { tex_z2_fence: 2 },
        floor: { flr_asphalt_weeds: 2, flr_dirt: 1 }, ceiling: null, light: [110, 150],
        props: { prp_car_burnt: 4, prp_van: 1, prp_barrel_red: 1, prp_corpse_a: 1, prp_rubble: 1 } },
      { type: 'maintenance tunnel', weight: 2, maxArea: 60, walls: { tex_z0_conc_a: 2, tex_z0_metal_plate: 2 }, accent: { tex_z0_hazard: 1, tex_z0_metal_corr: 1 },
        floor: { flr_grate: 2, flr_conc: 1 }, ceiling: { cel_pipes: 2, cel_metal: 1 }, light: [70, 100],
        props: { prp_crate: 2, prp_barrel: 2, prp_generator: 1, prp_corpse_a: 1 } },
      { type: 'toll booth', weight: 1, maxArea: 40, walls: { tex_z0_metal_corr: 2, tex_z0_conc_b: 1 }, accent: { tex_z0_sign_blank: 1 },
        floor: 'flr_conc', ceiling: 'cel_metal', light: [100, 140], props: { prp_crate: 1, prp_sandbags: 1, prp_trash: 1 } },
    ],
    enemies: [
      { id: 'enm_shambler', weight: 4 }, { id: 'enm_crawler', weight: 2 }, { id: 'enm_dog', weight: 2 }, { id: 'enm_runner', weight: 1 },
      { id: 'enm_raider_gun', weight: 1.5, minDepth: 2 }, { id: 'enm_spitter', weight: 1, minDepth: 2 }, { id: 'enm_bloater', weight: 1, minDepth: 3 },
      { id: 'enm_brute', weight: 0.4, minDepth: 4 },
    ],
  },

  Z3: {
    name: 'St. Agnes Hospital', sky: 'sky_night', ambient: 100,
    corridor: { walls: { tex_z3_tile: 3, tex_z3_tile_c: 1, tex_z0_conc_b: 1 }, floor: 'flr_lino', ceiling: { cel_drop: 3, cel_drop_light: 1 }, light: [90, 130] },
    doors: { int_door_hosp: 3, int_door_metal: 1 },
    gallery: { floor: 'flr_lino', under: 'cel_drop', props: { prp_gurney: 1, prp_wheelchair: 1, prp_bodybag: 1 } },
    rooms: [
      { type: 'ward', weight: 3, minArea: 30, walls: { tex_z3_tile: 3, tex_z3_tile_c: 1 }, accent: { tex_z3_window: 2, tex_z3_tile_blood: 1 },
        floor: { flr_lino: 3, flr_lino_blood: 1 }, ceiling: { cel_drop: 3, cel_drop_light: 1 }, light: [100, 140],
        props: { prp_gurney: 3, prp_ivstand: 2, prp_wheelchair: 1, prp_bodybag: 2, prp_corpse_a: 1 } },
      { type: 'corridor', weight: 2, maxArea: 50, walls: { tex_z3_tile: 2, tex_z0_conc_b: 1 }, accent: { tex_z3_tile_blood: 1 },
        floor: { flr_lino: 2, flr_lino_blood: 1 }, ceiling: { cel_drop: 2, cel_drop_light: 1 }, light: [90, 120],
        props: { prp_gurney: 2, prp_wheelchair: 1, prp_bench: 1 } },
      { type: 'office', weight: 2, maxArea: 45, walls: { tex_z0_conc_b: 2, tex_z3_tile_c: 1 }, accent: { tex_z3_cabinet: 3, tex_z3_monitor: 1 },
        floor: { flr_lino: 1, flr_carpet: 1 }, ceiling: 'cel_drop', light: [100, 130], props: { prp_crate: 1, prp_corpse_a: 1, prp_trash: 1 } },
      { type: 'surgery', weight: 1, maxArea: 50, walls: { tex_z3_tile: 2, tex_z3_tile_blood: 2 }, accent: { tex_z3_monitor: 2, tex_z3_cabinet: 1 },
        floor: 'flr_lino_blood', ceiling: 'cel_drop_light', light: [130, 170], props: { prp_gurney: 2, prp_ivstand: 2, prp_bodybag: 1 } },
      { type: 'quarantine tent', weight: 1, minArea: 30, walls: { tex_z3_tarp: 3, tex_z0_conc_a: 1 },
        floor: { flr_asphalt: 2, flr_dirt: 1 }, ceiling: null, light: [80, 120], hazard: { id: 'flr_lino_blood', chance: 0 },
        props: { prp_floodlight: 2, prp_bodybag: 3, prp_corpse_pile: 1, prp_barrel_toxic: 1, prp_crate: 1 } },
    ],
    enemies: [
      { id: 'enm_shambler_scrubs', weight: 5 }, { id: 'enm_shambler', weight: 3 }, { id: 'enm_hazmat', weight: 2 }, { id: 'enm_crawler', weight: 1 },
      { id: 'enm_spitter', weight: 1, minDepth: 2 }, { id: 'enm_runner', weight: 1, minDepth: 2 }, { id: 'enm_screamer', weight: 0.5, minDepth: 3 },
      { id: 'enm_brute', weight: 0.4, minDepth: 4 },
    ],
  },

  Z4: {
    name: 'The Underline', sky: 'sky_night', ambient: 60,
    corridor: { walls: { tex_z4_tunnel: 3, tex_z4_sewer_brick: 2 }, floor: { flr_conc: 3, flr_water: 1 }, ceiling: 'cel_conc', light: [50, 80] },
    doors: { int_door_metal: 3, int_door_blast: 1 },
    gallery: { floor: 'flr_conc', under: 'cel_conc', props: { prp_bench: 1, prp_trash: 1, prp_crate: 1 } },
    rooms: [
      { type: 'platform', weight: 3, minArea: 40, walls: { tex_z4_subway_a: 3, tex_z4_subway_b: 2 }, accent: { tex_z4_subway_c: 1, tex_z0_sign_blank: 1 },
        floor: { flr_conc: 2, flr_asphalt_line: 1 }, ceiling: { cel_conc: 2, cel_pipes: 1 }, light: [80, 120],
        props: { prp_bench: 3, prp_vending: 1, prp_payphone: 1, prp_trash: 2, prp_corpse_a: 1, prp_lamp_broken: 1 } },
      { type: 'tunnel', weight: 2, walls: { tex_z4_tunnel: 3 }, accent: { tex_z4_pipes: 2 },
        floor: { flr_dirt: 2, flr_conc: 1 }, ceiling: 'cel_conc', light: [40, 70], hazard: { id: 'flr_water', chance: 0.6 },
        props: { prp_rubble: 2, prp_corpse_pile: 1, prp_barrier: 1 } },
      { type: 'sewer', weight: 2, walls: { tex_z4_sewer_brick: 3 }, accent: { tex_z4_pipes: 2 },
        floor: { flr_conc: 1, flr_dirt: 1 }, ceiling: 'cel_pipes', light: [40, 70], hazard: { id: 'flr_acid', chance: 0.4 },
        props: { prp_barrel_toxic: 2, prp_corpse_a: 1, prp_bodybag: 1 } },
      { type: 'maintenance room', weight: 1, maxArea: 45, walls: { tex_z0_conc_a: 2, tex_z0_metal_plate: 1 }, accent: { tex_z4_pipes: 2, tex_z0_hazard: 1 },
        floor: { flr_diamond: 2, flr_grate: 1 }, ceiling: 'cel_metal', light: [80, 110], props: { prp_generator: 1, prp_crate: 2, prp_barrel: 1 } },
    ],
    enemies: [
      { id: 'enm_shambler', weight: 3 }, { id: 'enm_crawler', weight: 3 }, { id: 'enm_spitter', weight: 2 }, { id: 'enm_bloater', weight: 1.5 },
      { id: 'enm_shambler_hivis', weight: 1 }, { id: 'enm_hazmat', weight: 1, minDepth: 2 }, { id: 'enm_runner', weight: 1, minDepth: 2 },
      { id: 'enm_brute', weight: 0.4, minDepth: 4 },
    ],
  },

  Z5: {
    name: 'The Foundry', sky: 'sky_dusk', ambient: 80,
    corridor: { walls: { tex_z5_brick_ind: 3, tex_z0_metal_corr: 2 }, floor: 'flr_grate', ceiling: 'cel_metal', light: [70, 100] },
    doors: { int_door_metal: 3, int_door_blast: 1 },
    gallery: { floor: 'flr_grate', under: 'cel_metal', props: { prp_crate: 2, prp_barrel: 2, prp_barrel_red: 1 } },
    rooms: [
      { type: 'machine room', weight: 3, minArea: 35, walls: { tex_z5_brick_ind: 2, tex_z0_metal_plate: 1 }, accent: { tex_z5_machinery: 3, tex_z5_vent: 1 },
        floor: { flr_diamond: 2, flr_conc: 1 }, ceiling: 'cel_metal', light: [90, 130],
        props: { prp_generator: 2, prp_barrel: 2, prp_barrel_red: 1, prp_crate: 1 } },
      { type: 'catwalk', weight: 2, walls: { tex_z0_metal_corr: 2, tex_z5_brick_ind_b: 1 }, accent: { tex_z0_hazard: 1 },
        floor: 'flr_grate', ceiling: { cel_metal: 1, cel_pipes: 1 }, light: [70, 100], props: { prp_barrel: 1, prp_crate: 1 } },
      { type: 'storage', weight: 2, maxArea: 55, walls: { tex_z5_brick_ind: 2, tex_z0_conc_a: 1 }, accent: { tex_z0_metal_corr: 1 },
        floor: 'flr_conc', ceiling: 'cel_conc', light: [70, 100], props: { prp_crate: 4, prp_barrel: 2, prp_barrel_red: 1, prp_cart: 1 } },
      { type: 'furnace hall', weight: 1, minArea: 40, walls: { tex_z5_brick_ind_b: 2, tex_z5_brick_ind: 1 }, accent: { tex_z5_furnace: 3 },
        floor: { flr_conc: 1, flr_dirt: 1 }, ceiling: 'cel_metal', light: [110, 150], props: { prp_firebarrel: 2, prp_barrel: 1, prp_crate: 1 } },
      { type: 'yard', outdoor: true, minArea: 50, weight: 1, walls: { tex_z5_brick_ind: 2, tex_z0_metal_corr: 1 },
        floor: { flr_dirt: 2, flr_asphalt: 1, flr_mud: 1 }, ceiling: null, light: [100, 140],
        props: { prp_tent: 1, prp_campfire: 1, prp_sandbags: 1, prp_radio: 1, prp_crate: 2, prp_floodlight: 1 } },
    ],
    enemies: [
      { id: 'enm_shambler_hivis', weight: 4 }, { id: 'enm_raider_gun', weight: 2.5 }, { id: 'enm_dog', weight: 2 }, { id: 'enm_crawler', weight: 1 },
      { id: 'enm_raider_fire', weight: 1.5, minDepth: 2 }, { id: 'enm_bloater', weight: 1, minDepth: 2 }, { id: 'enm_spitter', weight: 1, minDepth: 3 },
      { id: 'enm_brute', weight: 0.5, minDepth: 3 },
    ],
  },

  Z6: {
    name: 'The Wall', sky: 'sky_night', ambient: 60,
    corridor: { walls: { tex_z6_sandbag: 3, tex_z6_gabion: 2 }, floor: 'flr_dirt', ceiling: null, light: [60, 90] },
    doors: { int_door_metal: 2, int_door_blast: 1 },
    gallery: { floor: 'flr_diamond', under: 'cel_metal', props: { prp_sandbags: 2, prp_crate: 2, prp_radio: 1 } },
    rooms: [
      { type: 'checkpoint', outdoor: true, minArea: 40, weight: 2, walls: { tex_z6_sandbag: 3, tex_z6_sandbag_b: 1 }, accent: { tex_z6_gabion: 2, tex_z6_camonet: 1 },
        floor: { flr_asphalt: 2, flr_dirt: 1 }, ceiling: null, light: [100, 150],
        props: { prp_floodlight: 2, prp_hedgehog: 2, prp_wire: 2, prp_sandbags: 2, prp_barrier: 1 } },
      { type: 'barracks', weight: 2, maxArea: 60, walls: { tex_z6_bunker: 3 }, accent: { tex_z0_metal_corr: 1 },
        floor: 'flr_conc', ceiling: 'cel_conc', light: [70, 110], props: { prp_crate: 2, prp_radio: 1, prp_corpse_a: 1, prp_bodybag: 1 } },
      { type: 'command centre', weight: 1, maxArea: 50, walls: { tex_z6_bunker: 2 }, accent: { tex_z6_consoles: 3 },
        floor: 'flr_diamond', ceiling: 'cel_metal', light: [100, 140], props: { prp_radio: 2, prp_crate: 1, prp_generator: 1 } },
      { type: 'container yard', outdoor: true, minArea: 50, weight: 3, walls: { tex_z6_container: 3, tex_z6_gabion: 1 },
        floor: { flr_asphalt: 1, flr_dirt: 1 }, ceiling: null, light: [80, 120],
        props: { prp_crate: 3, prp_barrel_red: 1, prp_car_burnt: 1, prp_van: 1, prp_corpse_pile: 1, prp_firebarrel: 1 } },
    ],
    enemies: [
      { id: 'enm_shambler', weight: 3 }, { id: 'enm_shambler_hivis', weight: 3 }, { id: 'enm_dog', weight: 2 }, { id: 'enm_raider_gun', weight: 2 },
      { id: 'enm_raider_fire', weight: 1.5 }, { id: 'enm_runner', weight: 1 }, { id: 'enm_brute', weight: 0.6, minDepth: 2 },
      { id: 'enm_screamer', weight: 0.5, minDepth: 3 },
    ],
  },

  Z7: {
    name: 'The Bloom', sky: 'sky_toxic', ambient: 70,
    corridor: { walls: { tex_z7_flesh_a: 3, tex_z7_fungus: 2 }, floor: 'flr_flesh', ceiling: 'cel_fungus', light: [60, 90] },
    doors: { int_door_blast: 1, int_door_metal: 1 },
    gallery: { floor: 'flr_conc', under: 'cel_fungus', props: { prp_hive_pod: 1, prp_hive_cocoon: 2, prp_corpse_a: 1 } },
    rooms: [
      { type: 'hive chamber', weight: 3, minArea: 40, walls: { tex_z7_flesh_a: 3, tex_z7_flesh_b: 2 }, accent: { tex_z7_pustule: 3 },
        floor: 'flr_flesh', ceiling: 'cel_fungus', light: [80, 120], hazard: { id: 'flr_acid', chance: 0.5 },
        props: { prp_hive_pod: 2, prp_hive_stalk: 2, prp_hive_cocoon: 2, prp_corpse_pile: 1 } },
      { type: 'overgrown street', outdoor: true, minArea: 50, weight: 3, walls: { tex_z7_trans_brick: 3, tex_z7_trans_conc: 2 }, accent: { tex_z7_fungus: 2, tex_z7_fungus_b: 1 },
        floor: { flr_asphalt: 2, flr_flesh: 1 }, ceiling: null, light: [100, 140],
        props: { prp_car_burnt: 2, prp_tree_dead: 2, prp_hive_stalk: 1, prp_lamp_broken: 1, prp_hydrant: 1, prp_rubble: 1 } },
      { type: 'nest', weight: 2, maxArea: 50, walls: { tex_z7_fungus: 2, tex_z7_fungus_b: 2 }, accent: { tex_z7_pustule: 2, tex_z7_flesh_b: 1 },
        floor: 'flr_flesh', ceiling: 'cel_fungus', light: [60, 90], props: { prp_hive_cocoon: 3, prp_hive_pod: 1, prp_corpse_a: 1 } },
    ],
    enemies: [
      { id: 'enm_shambler', weight: 3 }, { id: 'enm_crawler', weight: 3 }, { id: 'enm_spitter', weight: 2.5 }, { id: 'enm_bloater', weight: 2 },
      { id: 'enm_runner', weight: 1.5 }, { id: 'enm_hazmat', weight: 1 }, { id: 'enm_screamer', weight: 0.6, minDepth: 2 },
      { id: 'enm_brute', weight: 0.6, minDepth: 2 },
    ],
  },
};

// ---------------------------------------------------------------- items (every zone)

/**
 * When a run can offer each gun, and how much it favours it (gunPlan in generate.js). A floor
 * offers at most one gun, new to the run until all of them have turned up.
 */
export const GUN_FINDS = {
  wpk_shotgun: { depth: 1, weight: 2 }, wpk_dbl: { depth: 2, weight: 2 }, wpk_nailgun: { depth: 2, weight: 2 },
  wpk_rifle: { depth: 3, weight: 3 }, wpk_pipebomb: { depth: 3, weight: 1 }, wpk_flamer: { depth: 4, weight: 2 },
};
/** The chance a floor after the first has a gun. The first always does, and so does one after a floor without. */
export const GUN_CHANCE = 0.55;

/** What a floor's item budget buys, and what each costs against it. */
export const ITEMS = {
  health: { pkp_canned: 1, pkp_bandage: 2, pkp_medkit: 4, pkp_trauma: 8 },
  armor: { pkp_scrap: 1, pkp_vest: 6, pkp_riot: 12 },
  ammo: { pkp_ammo_9mm_mag: 1, pkp_ammo_9mm_box: 3, pkp_ammo_shells: 1, pkp_ammo_shells_box: 3, pkp_ammo_rifle_mag: 2, pkp_ammo_rifle_box: 5, pkp_ammo_nails: 2, pkp_ammo_fuel: 2, pkp_ammo_pipebomb_x3: 3 },
  // Rare finds: the vault and secret rooms lean on these.
  rare: { pkp_backpack: 4, pkp_adrenaline: 5, pkp_rage: 8, pkp_nightvision: 4, pkp_gasmask: 3, pkp_map: 3 },
};

/** The guns that use each ammo pickup: a floor only has ammo for guns its run has offered by then (pipe bombs come with theirs). */
export const AMMO_FOR = {
  pkp_ammo_shells: ['wpk_shotgun', 'wpk_dbl'], pkp_ammo_shells_box: ['wpk_shotgun', 'wpk_dbl'],
  pkp_ammo_nails: ['wpk_nailgun'], pkp_ammo_rifle_mag: ['wpk_rifle'], pkp_ammo_rifle_box: ['wpk_rifle'],
  pkp_ammo_fuel: ['wpk_flamer'], pkp_ammo_pipebomb_x3: ['wpk_pipebomb'],
};

/** Gear for the first floor of a run. */
export const START_KIT = { weapons: ['wpn_axe', 'wpn_pistol'], ammo: { '9mm': 36 }, health: 100, armor: 0 };


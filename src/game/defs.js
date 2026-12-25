// Gameplay numbers. Starting points for balancing, from docs/DESIGN.md.
// Asset IDs tie each definition to its art in assets/manifest.json.

export const AMMO_MAX = { '9mm': 200, shells: 50, rifle: 240, nails: 300, fuel: 200, bombs: 20 };

export const WEAPONS = [
  // `drop`: pixels the art is lowered on screen so it doesn't cover the crosshair (default 22).
  // `sound`: played on firing; `afterSound`, `reloadSound`: on the pump/throw and on reloading (src/audio/synth.js).
  { id: 'wpn_axe', slot: 1, name: 'Fire axe', type: 'melee', damage: [25, 45], range: 1.3, time: 0.5, hitFrame: 2, drop: 34, sound: 'axe_swing' },
  { id: 'wpn_pistol', slot: 2, name: 'Service pistol', type: 'hitscan', ammo: '9mm', mag: 12, damage: [10, 16], spread: 0.01, pellets: 1, time: 0.32, reload: 1.1, sound: 'pistol', reloadSound: 'reload' },
  { id: 'wpn_shotgun', slot: 3, name: 'Pump shotgun', type: 'hitscan', ammo: 'shells', mag: 6, damage: [6, 10], spread: 0.09, pellets: 7, time: 0.3, after: 'pump', afterTime: 0.45, reload: 1.4, reloadState: 'load', sound: 'shotgun', afterSound: 'shotgun_pump', reloadSound: 'reload_shells' },
  { id: 'wpn_dbl', slot: 4, name: 'Sawn-off', type: 'hitscan', ammo: 'shells', mag: 2, perShot: 2, damage: [6, 10], spread: 0.16, pellets: 16, time: 0.35, reload: 1.6, sound: 'sawnoff', reloadSound: 'reload' },
  { id: 'wpn_rifle', slot: 5, name: 'Assault rifle', type: 'hitscan', ammo: 'rifle', mag: 30, damage: [9, 14], spread: 0.03, pellets: 1, time: 0.1, auto: true, reload: 1.5, sound: 'rifle', reloadSound: 'reload' },
  { id: 'wpn_nailgun', slot: 6, name: 'Nail gun', type: 'hitscan', ammo: 'nails', mag: 50, damage: [5, 8], spread: 0.05, pellets: 1, time: 0.07, auto: true, reload: 1.3, sound: 'nailgun', reloadSound: 'reload' },
  { id: 'wpn_flamer', slot: 7, name: 'Flamethrower', type: 'cone', ammo: 'fuel', damage: [3, 5], range: 4.5, arc: 0.3, time: 0.08, auto: true, burn: 2, sound: 'flamer' },
  { id: 'wpn_pipebomb', slot: 8, name: 'Pipe bombs', type: 'thrown', ammo: 'bombs', damage: [80, 120], radius: 2.6, fuse: 1.6, time: 0.9, fireState: 'light', after: 'throw', afterTime: 0.4, sound: 'pipebomb_light', afterSound: 'throw' },
];
export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

// Enemy behaviour. `attack.type`: melee | hitscan | projectile. `sidestep` on a hitscan attack: how
// much likelier it is to miss a player running straight across its aim (World.sidestep).
export const ENEMIES = {
  enm_shambler: { hp: 45, speed: 0.9, radius: 0.3, walk: 'walk', attack: { type: 'melee', state: 'atk', damage: [8, 14], range: 0.9, cooldown: 1.0 } },
  enm_shambler_hivis: { hp: 50, speed: 0.9, radius: 0.3, walk: 'walk', attack: { type: 'melee', state: 'atk', damage: [8, 14], range: 0.9, cooldown: 1.0 } },
  enm_shambler_scrubs: { hp: 40, speed: 1.0, radius: 0.3, walk: 'walk', attack: { type: 'melee', state: 'atk', damage: [8, 14], range: 0.9, cooldown: 1.0 } },
  enm_runner: { hp: 25, speed: 2.9, radius: 0.28, walk: 'run', attack: { type: 'melee', state: 'atk', damage: [5, 9], range: 0.85, cooldown: 0.6 } },
  enm_crawler: { hp: 30, speed: 0.7, radius: 0.3, walk: 'crawl', attack: { type: 'melee', state: 'atk', damage: [6, 10], range: 0.8, cooldown: 0.9 } },
  enm_bloater: { hp: 70, speed: 0.6, radius: 0.45, walk: 'walk', dieState: 'burst', onDeath: { burst: { damage: [20, 40], radius: 2.2, fx: 'fx_acid_splash' } },
    attack: { type: 'melee', state: 'atk', damage: [10, 18], range: 1.0, cooldown: 1.2 } },
  enm_spitter: { hp: 35, speed: 1.0, radius: 0.3, walk: 'walk', keepAway: 3,
    attack: { type: 'projectile', state: 'spit', fx: 'fx_acid_spit', hitFx: 'fx_acid_splash', damage: [8, 14], speed: 5, range: 9, cooldown: 2.2 } },
  enm_screamer: { hp: 40, speed: 1.1, radius: 0.3, walk: 'walk', keepAway: 5,
    attack: { type: 'scream', state: 'scream', fx: 'fx_scream_ring', range: 10, cooldown: 6 } },
  enm_brute: { hp: 220, speed: 0.75, radius: 0.45, walk: 'walk', frontArmor: 0.5, blockState: 'block',
    attack: { type: 'melee', state: 'atk', damage: [18, 28], range: 1.1, cooldown: 1.4 } },
  enm_hazmat: { hp: 50, speed: 0.9, radius: 0.3, walk: 'walk', onDeath: { cloud: { fx: 'fx_toxic_cloud', damage: 4, radius: 1.6, seconds: 5 } },
    attack: { type: 'melee', state: 'atk', damage: [8, 14], range: 0.9, cooldown: 1.0 } },
  enm_dog: { hp: 30, speed: 3.4, radius: 0.28, walk: 'run', attack: { type: 'melee', state: 'bite', damage: [6, 10], range: 0.8, cooldown: 0.7 } },
  enm_raider_gun: { hp: 40, speed: 1.4, radius: 0.3, walk: 'walk', human: true, faction: 'raider', keepAway: 4, drop: 'pkp_ammo_9mm_mag',
    attack: { type: 'hitscan', state: 'shoot', damage: [5, 10], spread: 0.06, range: 14, cooldown: 1.4 } },
  enm_raider_fire: { hp: 40, speed: 1.3, radius: 0.3, walk: 'walk', human: true, faction: 'raider', keepAway: 4,
    attack: { type: 'projectile', state: 'throw', fx: 'fx_firebomb_fly', hitFx: 'fx_fire_loop', damage: [12, 20], speed: 4.5, range: 8, cooldown: 2.6, fire: 3 } },
  // Bosses: `name` shows on the health bar; `enrage` kicks in below `at` of full health.
  bos_abomination: { hp: 1200, speed: 0.8, radius: 0.9, walk: 'walk', boss: true, name: 'THE ABOMINATION',
    enrage: { at: 0.5, speed: 1.45, cooldown: 0.6 },
    attack: { type: 'melee', state: 'slam', damage: [25, 40], range: 1.6, cooldown: 1.5 },
    alt: { type: 'projectile', state: 'vomit', fx: 'fx_acid_spit', hitFx: 'fx_acid_splash', damage: [12, 18], speed: 5, range: 10, cooldown: 3 } },
  bos_warden: { hp: 1500, speed: 1.0, radius: 0.8, walk: 'walk', boss: true, keepAway: 5, name: 'THE WARDEN',
    enrage: { at: 0.5, speed: 1.3, cooldown: 0.7 },
    attack: { type: 'hitscan', state: 'fire', damage: [4, 7], spread: 0.08, pellets: 3, range: 18, cooldown: 0.8, sidestep: 0.4, ease: { Normal: 0.75 } } },
  // The Hive Heart: armoured while its level gives it the "shielded" flag (lifted by the `shield` action),
  // shows its `core` frames once exposed, and grows crawlers from its body every few seconds.
  bos_hiveheart: { hp: 3000, speed: 0, radius: 1.2, boss: true, still: true, name: 'THE HIVE HEART', coreState: 'core',
    summon: { what: 'enm_crawler', state: 'spawn', every: 9, max: 3, count: 1 },
    enrage: { at: 0.5, speed: 1, cooldown: 0.6 },
    attack: { type: 'projectile', state: 'lash', fx: 'fx_spore', hitFx: 'fx_acid_splash', damage: [10, 16], speed: 4, range: 16, cooldown: 1.4 } },
  bos_tendril: { hp: 150, speed: 0, radius: 0.3, still: true, walk: 'sway', idle: 'sway', wakeState: 'rise',
    attack: { type: 'melee', state: 'lash', damage: [10, 16], range: 1.5, cooldown: 1.2 } },
};

/**
 * Factions. Every enemy is `rot` (zombies, dogs, bosses) unless its def names another.
 * Each faction lists the factions it fights; the player is everyone's enemy.
 */
export const HOSTILE = { rot: ['raider'], raider: ['rot'] };
export const factionOf = (type) => ENEMIES[type]?.faction || 'rot';
export const hostile = (a, b) => a !== b && (HOSTILE[a] || []).includes(b);

/** Which voice an enemy uses: sounds are named `<voice>_wake`, `_pain`, `_die` and `_attack`. */
const VOICES = {
  enm_runner: 'runner', enm_crawler: 'crawler', enm_bloater: 'bloater', enm_spitter: 'spitter', enm_brute: 'brute',
  enm_dog: 'dog', enm_raider_gun: 'raider', enm_raider_fire: 'raider', bos_tendril: 'crawler',
};
export const voiceOf = (type) => VOICES[type] || (type.startsWith('bos_') ? 'boss' : 'zombie');

/**
 * Floors that do something when the player stands on them. `speed` scales movement,
 * `step` is a sound played every `stepEvery` seconds while moving, `damage` hurts
 * every `every` seconds (armour applies; the gas mask doesn't help).
 */
export const FLOORS = {
  flr_water: { speed: 0.7, step: 'splash', stepEvery: 0.38 },
  flr_mud: { speed: 0.8 },
  flr_acid: { speed: 0.75, damage: 6, every: 0.5, sound: 'acid', tint: { r: 59, g: 255, b: 106, a: 0.22 } },
  flr_flesh: { speed: 0.85 },
};

// Pickup effects, keyed by asset ID.
export const PICKUPS = {
  pkp_canned: { health: 5, max: 100, msg: 'Canned food' },
  pkp_bandage: { health: 10, max: 100, msg: 'Bandage' },
  pkp_medkit: { health: 25, max: 100, msg: 'First-aid tin' },
  pkp_trauma: { health: 50, max: 100, msg: 'Trauma bag' },
  pkp_adrenaline: { health: 25, max: 200, power: { adrenaline: 10 }, msg: 'Adrenaline!' },
  pkp_scrap: { armor: 5, max: 200, msg: 'Scrap plate' },
  pkp_vest: { armor: 50, max: 100, msg: 'Kevlar vest' },
  pkp_riot: { armor: 100, max: 200, msg: 'Riot armour' },
  pkp_ammo_9mm_mag: { ammo: { '9mm': 12 }, msg: 'Pistol magazine' },
  pkp_ammo_9mm_box: { ammo: { '9mm': 50 }, msg: 'Box of 9mm' },
  pkp_ammo_shells: { ammo: { shells: 4 }, msg: 'Shotgun shells' },
  pkp_ammo_shells_box: { ammo: { shells: 20 }, msg: 'Box of shells' },
  pkp_ammo_rifle_mag: { ammo: { rifle: 30 }, msg: 'Rifle magazine' },
  pkp_ammo_rifle_box: { ammo: { rifle: 120 }, msg: 'Ammo can' },
  pkp_ammo_nails: { ammo: { nails: 50 }, msg: 'Box of nails' },
  pkp_ammo_fuel: { ammo: { fuel: 50 }, msg: 'Propane tank' },
  pkp_ammo_pipebomb: { ammo: { bombs: 1 }, weapon: 'wpn_pipebomb', msg: 'Pipe bomb' },
  pkp_ammo_pipebomb_x3: { ammo: { bombs: 3 }, weapon: 'wpn_pipebomb', msg: 'Pipe bombs' },
  pkp_key_red: { key: 'red', msg: 'Red keycard' },
  pkp_key_blue: { key: 'blue', msg: 'Blue keycard' },
  pkp_key_yellow: { key: 'yellow', msg: 'Yellow keycard' },
  pkp_gasmask: { power: { gasmask: 30 }, msg: 'Gas mask' },
  pkp_rage: { power: { rage: 999 }, health: 100, max: 100, msg: 'Rage serum!' },
  pkp_backpack: { backpack: true, ammo: { '9mm': 12, shells: 4 }, msg: 'Rucksack' },
  pkp_nightvision: { power: { nightVision: 60 }, msg: 'Night-vision goggles' },
  pkp_map: { map: true, msg: 'Survey map' },
  pkp_tape: { tape: true, msg: 'Survivor tape' },
  wpk_axe: { weapon: 'wpn_axe', msg: 'Fire axe' },
  wpk_pistol: { weapon: 'wpn_pistol', ammo: { '9mm': 12 }, msg: 'Service pistol' },
  wpk_shotgun: { weapon: 'wpn_shotgun', ammo: { shells: 8 }, msg: 'Pump shotgun!' },
  wpk_dbl: { weapon: 'wpn_dbl', ammo: { shells: 8 }, msg: 'Sawn-off!' },
  wpk_rifle: { weapon: 'wpn_rifle', ammo: { rifle: 30 }, msg: 'Assault rifle!' },
  wpk_nailgun: { weapon: 'wpn_nailgun', ammo: { nails: 50 }, msg: 'Nail gun!' },
  wpk_flamer: { weapon: 'wpn_flamer', ammo: { fuel: 50 }, msg: 'Flamethrower!' },
  wpk_pipebomb: { weapon: 'wpn_pipebomb', ammo: { bombs: 3 }, msg: 'Pipe bombs!' },
};

// Shootable props. Everything else in prp_ is scenery.
// `breaks`: it bursts when its health runs out and may leave a pickup: `drops` lists what it can
// leave, `dropChance` how often. A level can name one thing for a prop (`"drops": "pkp_medkit"`),
// or nothing (`"drops": null`).
export const PROPS = {
  prp_barrel_red: { hp: 20, explode: { damage: [60, 100], radius: 2.4 } },
  prp_crate: { hp: 25, breaks: { fx: 'fx_ceiling_dust', sound: 'crate_break' }, dropChance: 0.6,
    drops: ['pkp_ammo_9mm_mag', 'pkp_ammo_9mm_mag', 'pkp_ammo_shells', 'pkp_ammo_rifle_mag', 'pkp_ammo_nails', 'pkp_bandage'] },
};

export const rollDamage = ([lo, hi], rand = Math.random) => lo + Math.floor(rand() * (hi - lo + 1));

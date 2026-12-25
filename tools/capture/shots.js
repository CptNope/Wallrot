// What to capture for the press kit: every screenshot and gameplay clip, as a script for the
// director (tools/capture/director.js). Run with `npm run capture`; see tools/capture.mjs.
//
// Each job: kind 'still' (writes promo/screenshots/<id>.png), 'page' (a screenshot of another
// page of the site) or 'clip' (promo/video/clips/<id>.mp4, `seconds` long), a title, extra URL
// options (`query`) and `run(d)`, which plays the game.
// Positions are level cells: x east, y south; angles in degrees (0 = east, 90 = south, 270 = north).
// Everything shown is the game running: scripts only place the player, steer, shoot and pick
// the moment. Players are invincible in captures (no god-mode marks show on screen).

let startT = 0; // when recording started, for clips that time events from there

const AMMO = { '9mm': 200, shells: 60, rifle: 300, nails: 300, fuel: 300, bombs: 10 };

/** Walk to the Wall courtyard's entrance, which switches on the floodlights and wakes the Warden. */
async function wakeWarden(d) {
  await d.level('z6_wall', { at: [41.5, 18.5, 180] });
  await d.settle(1); // the trigger: the gate slams, the floodlights come on, he rises
}

/** Into the Hive Heart's chamber and cut its four tendrils, as a player must, so its core opens. */
async function exposeHeart(d) {
  await d.level('z7_bloom', { at: [29.5, 24.5, 270] });
  await d.walkTo(29.5, 22.4, { timeout: 2 });
  await d.settle(1);
  for (const t of d.world.things.filter((t) => t.type === 'bos_tendril' && Math.abs(t.x - 30.5) < 6 && Math.abs(t.y - 13) < 6)) {
    t.damage(t.hp + 1, d.world);
    await d.settle(0.2);
  }
  await d.settle(1.5);
}

/** Left half of one frame beside the right half of another, with a thin dark seam: a before and after. */
async function split(left, right) {
  const [a, b] = await Promise.all([left, right].map((u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; })));
  const c = document.createElement('canvas');
  c.width = a.width; c.height = a.height;
  const g = c.getContext('2d');
  g.drawImage(a, 0, 0);
  g.drawImage(b, a.width / 2, 0, a.width / 2, a.height, a.width / 2, 0, a.width / 2, a.height);
  g.fillStyle = '#0B0A0C';
  g.fillRect(a.width / 2 - 3, 0, 6, a.height);
  return c.toDataURL('image/png');
}

export const SHOTS = {
  // ---------------------------------------------------------------- screenshots
  s01_main_street: { kind: 'still', title: 'Main Street at dusk, the first shamblers coming', async run(d) {
    await d.level('z1_main_street', { at: [3.5, 12.5, 0] });
    await d.settle(2.5);
    await d.still('s01_main_street');
  } },

  s02_shotgun: { kind: 'still', title: 'The pump shotgun at close range', async run(d) {
    await d.level('z1_main_street', { at: [7.5, 11.5, 0] });
    d.arm('wpn_shotgun', AMMO);
    await d.settle(1.2);
    d.firing = true;
    await d.burst('s02_shotgun', 8, 2, null, 3);
  } },

  s03_overpass: { kind: 'still', title: 'The Overpass wreck field, the dead closing in', async run(d) {
    await d.level('z2_overpass', { at: [7.5, 17.5, 345] });
    d.arm('wpn_shotgun', AMMO);
    await d.settle(0.8);
    await d.burst('s03_overpass', 8, 3, (dd) => { const e = dd.enemies(10)[0]; if (e) dd.turnTo(e.x, e.y); }, 5);
  } },

  s04_ward: { kind: 'still', title: 'St. Agnes: a Riot Brute in the isolation wing', async run(d) {
    await d.level('z3_st_agnes', { at: [52.5, 22.5, 270] });
    await d.settle(1.2);
    await d.burst('s04_ward', 6, 8, (dd) => { const e = dd.enemies(12)[0]; if (e) dd.turnTo(e.x, e.y); }, 4);
  } },

  s05_underline: { kind: 'still', title: 'The Underline: a flamethrower against a crawler', async run(d) {
    await d.level('z4_underline', { at: [24.5, 18.5, 0] });
    d.arm('wpn_flamer', AMMO);
    await d.settle(1.5);
    d.firing = true;
    await d.burst('s05_underline', 6, 3, (dd) => { const e = dd.enemies(8)[0]; if (e) dd.turnTo(e.x, e.y); }, 3);
  } },

  s06_abomination: { kind: 'still', title: 'The Abomination, boss bar on screen', async run(d) {
    await d.level('z4_underline', { at: [47.5, 6.5, 0] });
    d.arm('wpn_shotgun', AMMO);
    await d.settle(1.5);
    await d.burst('s06_abomination', 8, 5, (dd) => { const e = dd.enemies(20)[0]; if (e) dd.turnTo(e.x, e.y); }, 7);
  } },

  s07_foundry: { kind: 'still', title: 'The Foundry yard: a Rot Hound off its chain', async run(d) {
    await d.level('z5_foundry', { at: [15.5, 22.5, 100] });
    d.arm('wpn_rifle', AMMO);
    await d.settle(1);
    await d.burst('s07_foundry', 8, 3, (dd) => { const e = dd.enemies(14)[0]; if (e) dd.turnTo(e.x, e.y); }, 4);
  } },

  s08_warden: { kind: 'still', title: 'The Warden under the floodlights', async run(d) {
    await wakeWarden(d);
    d.arm('wpn_rifle', AMMO);
    d.place(20.5, 12.5, 180);
    const warden = (dd) => dd.enemies(30, { all: true }).find((t) => t.type === 'bos_warden');
    await d.play(1.5, (dd) => { const e = warden(dd); if (e) dd.turnTo(e.x, e.y); });
    await d.burst('s08_warden', 8, 4, (dd) => { const e = warden(dd); if (e) dd.turnTo(e.x, e.y); }, 4);
  } },

  s09_bloom: { kind: 'still', title: 'The Bloom: flesh walls and a toxic sky', async run(d) {
    await d.level('z7_bloom', { at: [40.5, 41.5, 212] });
    await d.settle(0.6);
    await d.still('s09_bloom');
  } },

  s10_hive_heart: { kind: 'still', title: 'The Hive Heart with its core exposed', async run(d) {
    await exposeHeart(d);
    d.arm('wpn_rifle', AMMO);
    d.place(30.5, 18.2, 270);
    await d.settle(0.5);
    await d.burst('s10_hive_heart', 6, 5, null, 1);
  } },

  s11_scavenge: { kind: 'still', title: 'A Scavenge floor, FLOOR and score on the HUD', async run(d) {
    await d.scavenge('Z2', 'GRAVEL');
    d.arm('wpn_shotgun', AMMO);
    d.enemies(99, { all: true }).find((t) => d.approach(t, 5));
    await d.burst('s11_scavenge', 8, 4, null, 2);
  } },

  s12_extract: { kind: 'still', title: 'Floor cleared: Go deeper or Extract', viewport: [960, 540, 2], async run(d) {
    const g = d.game;
    await d.scavenge('Z1', 'ROTL01');
    d.arm('wpn_shotgun', AMMO);
    // Clear a few of the floor's dead first, so the tally has kills on it.
    for (let i = 0; i < 3; i++) {
      const e = d.enemies(99, { all: true }).find((t) => d.approach(t, 4));
      if (!e) break;
      await d.fight(3, { range: 8 });
    }
    // Then the exit, as if walked to: the floor-cleared tally and the choice.
    g.world.complete(null);
    await d.settle(0.3);
    g.endFloor();
    await d.settle(0.5);
    await d.page('s12_extract');
  } },

  s13_classic_vs_high: { kind: 'still', title: 'The same view in Classic and High art detail', async run(d) {
    await d.level('z1_main_street', { at: [8.6, 11.5, 0] });
    await d.settle(0.6);
    d.world.things.forEach((t) => { if (t.def) t.speedMul = 0; }); // hold the shot still for the second exposure
    await d.art('classic');
    await d.settle(0.1);
    const classic = d.grab();
    await d.art('high');
    await d.settle(0.1);
    const high = d.grab();
    await d.out.still('s13_classic', classic);
    await d.out.still('s13_high', high);
    await d.out.still('s13_classic_vs_high', await split(classic, high));
  } },

  s14_editor: { kind: 'page', title: 'The level editor with Main Street open', url: 'editor/?level=z1_main_street', wait: 3000 },

  // ---------------------------------------------------------------- gameplay clips (for the short videos)
  // Recorded at 1920 × 1080, 30 fps, with the game's own music and sound. `npm run promo:video` cuts them.
  c_street: { kind: 'clip', seconds: 6, title: 'Main Street: shamblers coming down the street at dusk', async run(d) {
    await d.level('z1_main_street', { at: [3.5, 12.5, 0] });
    await d.settle(1);
    d.recording = true;
    d.move.forward = 0.35;
    await d.play(6, (dd) => { const e = dd.enemies(16)[0]; if (e) dd.turnTo(e.x, e.y, 1 / 30, 0.6); });
  } },

  c_shotgun: { kind: 'clip', seconds: 5, title: 'The shotgun on Main Street', async run(d) {
    await d.level('z1_main_street', { at: [7.5, 11.5, 0] });
    d.arm('wpn_shotgun', AMMO);
    await d.settle(1);
    d.recording = true;
    await d.fight(5, { range: 10 });
  } },

  c_rooftops: { kind: 'clip', seconds: 5, title: 'Main Street: holding the rooftops over the yard', async run(d) {
    await d.level('z1_main_street', { at: [32, 12.5, 90] }); // into the yard: the barricade goes
    d.arm('wpn_shotgun', AMMO);
    d.world.enterStorey(d.world.storeys.find((s) => s.id === 'roofs'));
    d.place(37.6, 17, 180);
    await d.settle(0.3);
    await d.fight(2.5, { range: 10 }); // the two already up here first
    d.arm('wpn_shotgun', AMMO);
    d.place(37.6, 16.6, 200, -20); // at the head of the steps
    d.recording = true;
    await d.wait(0.8);
    await d.fight(4.2, { range: 14, across: true });
  } },

  c_overpass: { kind: 'clip', seconds: 3, title: 'The Overpass: the dead and a Rot Hound', async run(d) {
    await d.level('z2_overpass', { at: [7.5, 17.5, 345] });
    d.arm('wpn_shotgun', AMMO);
    await d.settle(0.8);
    d.recording = true;
    await d.fight(3, { range: 9 });
  } },

  c_feud: { kind: 'clip', seconds: 5, title: 'The Overpass: raiders and the dead go for each other', async run(d) {
    const w = await d.level('z2_overpass', { at: [9.4, 15.5, 270] });
    d.arm('wpn_shotgun', AMMO);
    await d.game.assets.load(['enm_raider_fire', 'enm_raider_fire_angles']); // only on Hard here, so not loaded yet
    await d.game.assets.detailReady();
    // Staged side-on in the open: the west deck cleared, raiders on the left, the dead on the right.
    w.things = w.things.filter((t) => !(t.def?.hp && t.x < 19) && !(t.type.startsWith('prp_') && Math.hypot(t.x - 9, t.y - 14) < 4.5));
    const spawn = (type, spots) => spots.map(([x, y]) => { w.spawnEnemies(type, [x, y], 1); return w.things.filter((t) => t.type === type).at(-1); });
    const raiders = [...spawn('enm_raider_gun', [[8.1, 13.4], [7.4, 12.6]]), ...spawn('enm_raider_fire', [[7.5, 13.9]])];
    const dead = [...spawn('enm_shambler', [[10.2, 13.3], [11.5, 13.6]]), ...spawn('enm_shambler_hivis', [[10.8, 12.5], [12.2, 12.9]]), ...spawn('enm_runner', [[13.6, 13.2]])];
    // They've hurt each other already, so they stay on each other and leave the player alone.
    raiders.forEach((r, i) => { r.wake(w); r.grudge = { thing: dead[i % dead.length], until: 1e9 }; });
    dead.forEach((z, i) => { z.wake(w); z.grudge = { thing: raiders[i % 3], until: 1e9 }; });
    await d.settle(0.25);
    d.recording = true;
    // Keep the middle of the fight in frame: the gap between the raiders and the dead.
    const mid = (list) => { const l = list.filter((t) => t.alive); return l.length ? l.reduce((n, t) => n + t.x, 0) / l.length : null; };
    await d.play(5, (dd) => {
      const a = mid(raiders), b = mid(dead), x = a === null ? b : b === null ? a : (a + b) / 2;
      if (x === null) return;
      dd.turnTo(x, 13.2, 1 / 30, 0.7);
      dd.move.strafe = Math.max(-0.5, Math.min(0.5, (x - dd.player.x) * 0.5));
    });
    d.move.strafe = 0;
  } },

  c_ward: { kind: 'clip', seconds: 3, title: 'St. Agnes: a Riot Brute', async run(d) {
    await d.level('z3_st_agnes', { at: [52.5, 22.5, 270] });
    d.arm('wpn_rifle', AMMO);
    await d.settle(1.2);
    d.recording = true;
    await d.fight(3, { range: 12 });
  } },

  c_flamer: { kind: 'clip', seconds: 3, title: 'The Underline: the flamethrower', async run(d) {
    await d.level('z4_underline', { at: [24.5, 18.5, 0] });
    d.arm('wpn_flamer', AMMO);
    await d.settle(1.2);
    d.recording = true;
    await d.fight(3, { range: 8, hold: true });
  } },

  c_abomination: { kind: 'clip', seconds: 5, title: 'The Abomination', async run(d) {
    await d.level('z4_underline', { at: [46.5, 6.5, 0] });
    d.arm('wpn_shotgun', AMMO);
    await d.settle(0.8);
    d.recording = true;
    await d.fight(5, { range: 20 });
  } },

  c_scavenge: { kind: 'clip', seconds: 4, title: 'A Scavenge floor', async run(d) {
    await d.scavenge('Z2', 'GRAVEL');
    d.arm('wpn_shotgun', AMMO);
    d.enemies(99, { all: true }).find((t) => d.approach(t, 5));
    await d.settle(0.3);
    d.recording = true;
    await d.fight(4, { range: 10 });
  } },

  c_warden: { kind: 'clip', seconds: 9, title: 'The Warden: floodlights on, then the fight', async run(d) {
    await d.level('z6_wall', { at: [43.5, 18.5, 180] });
    d.arm('wpn_rifle', AMMO);
    d.recording = true;
    d.place(41.5, 18.5, 180); // over the courtyard's threshold: the trigger fires on camera
    await d.play(2, (dd) => { const e = dd.enemies(40, { all: true }).find((t) => t.type === 'bos_warden'); if (e) dd.turnTo(e.x, e.y, 1 / 30, 1.2); });
    d.place(20.5, 12.5, 180);
    await d.play(7, (dd) => {
      const e = dd.enemies(30, { all: true }).find((t) => t.type === 'bos_warden');
      if (!e) { dd.firing = false; return; }
      dd.firing = dd.turnTo(e.x, e.y);
      dd.move.strafe = Math.sin(dd.t * 1.4) * 0.6;
    });
  } },

  c_hires: { kind: 'clip', seconds: 6, title: 'Classic, then High art detail, on the same shambler', async run(d) {
    await d.level('z1_main_street', { at: [8.2, 11.5, 0] });
    await d.settle(0.5);
    d.world.things.forEach((t) => { if (t.def) t.speedMul = 0; });
    await d.art('classic');
    d.recording = true;
    await d.play(2.5);
    await d.art('high');
    await d.play(2.5);
    d.world.things.forEach((t) => { if (t.def) t.speedMul = 1; });
    d.move.forward = -0.4;
    await d.play(1);
  } },

  c_hallway: { kind: 'clip', seconds: 15, title: 'One shotgun, one street: runners pouring down Main Street', async run(d) {
    const w = await d.level('z1_main_street', { at: [2.6, 12.5, 0] });
    d.arm('wpn_shotgun', AMMO);
    // An empty street to start: the waves below are the only dead in it.
    w.things.forEach((t) => { if (t.def && t.hp > 0 && typeof t.damage === 'function' && t.y > 9 && t.y < 16) t.damage(t.hp + 1, w); });
    await d.settle(1.5);
    d.recording = true;
    startT = d.t;
    // They come in waves from the far end, the way a trigger sends them in the game.
    const waves = [[0.2, 2, [15.5, 12.5]], [3.4, 3, [17.5, 11.5]], [7.0, 4, [16.5, 13.5]], [10.6, 3, [15.5, 12.5]]];
    let next = 0;
    await d.play(15, (dd) => {
      if (next < waves.length && dd.t >= waves[next][0] + startT) { w.spawnEnemies('enm_runner', waves[next][2], waves[next][1]); next++; }
      const e = dd.enemies(22)[0];
      if (!e) { dd.firing = false; dd.turnTo(26, 12.5); return; }
      dd.firing = dd.turnTo(e.x, e.y) && Math.hypot(e.x - dd.player.x, e.y - dd.player.y) < 3.6;
    });
  } },

  c_deeper: { kind: 'clip', seconds: 50, title: 'Floor 3 goes wrong: the run ends', async run(d) {
    const w = await d.scavenge('Z2', 'GRAVEL', { god: false, depth: 3 });
    d.arm('wpn_shotgun', { shells: 6 });
    const first = d.enemies(99, { all: true }).find((t) => d.approach(t, 4));
    const fight = (dd) => {
      if (dd.player.dead) { dd.firing = false; dd.move.forward = 0; return; }
      const e = dd.enemies(12)[0];
      if (e) dd.firing = dd.turnTo(e.x, e.y);
    };
    // The floor's own dead, and then a horde: the kind of floor that ends a greedy run.
    let wave = 0;
    const horde = (dd) => { if (dd.t > (wave + 1) * 2.5 && wave < 8) { w.spawnEnemies('enm_runner', [first.x, first.y], 3); wave++; } };
    await d.play(35, (dd) => { horde(dd); fight(dd); if (dd.player.health <= 50) return false; });
    d.recording = true;
    let deadAt = null;
    await d.play(12, (dd) => { horde(dd); fight(dd); if (dd.player.dead) { deadAt ??= dd.t; if (dd.t - deadAt > 2.5) return false; } });
    void first;
  } },

  m_title: { kind: 'audio', seconds: 24, title: 'The title music, for the motion comic', async run(d) {
    d.game.audio.playMusic('title');
    await d.musicReady();
    await d.play(24);
  } },
};

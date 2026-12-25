// Sound subtitles (Settings → Sound): what the player would have heard, and from where.
//
// Every sound has an entry here: words for it, or null when a caption would only say what the
// player just did or can see on the status bar. tests/captions.test.mjs checks none is missing.

import { HEAR } from '../config.js';

const VOICE = {
  zombie: ['Zombie', 'growls', 'snarls'], runner: ['Runner', 'shrieks', 'snarls'], crawler: ['Something', 'hisses', 'scrapes'],
  bloater: ['Bloater', 'gurgles', 'gurgles'], spitter: ['Spitter', 'retches', 'retches'], brute: ['Brute', 'roars', 'roars'],
  dog: ['Dog', 'barks', 'snaps'], raider: ['Raider', 'shouts', 'shouts'], boss: ['Something huge', 'roars', 'roars'],
};

/** Sounds that mean danger: drawn brighter, and the last to be dropped when there are too many. */
const threat = (text) => ({ text, threat: true });
const soft = (text) => ({ text, threat: false });

export const CAPTIONS = {
  raider_shot: threat('Gunfire'), throw: threat('Something is thrown'), spit: threat('Wet spitting'), scream: threat('Piercing scream'),
  explosion: threat('Explosion'), fire: threat('Flames catch'), acid: threat('Acid sizzles'), roar: threat('Distant roar'), growl: threat('Something growls'), bark: threat('A dog barks'), heartbeat: threat('Your heart pounds'),
  siren: soft('Siren wails'), explosion_distant: soft('Distant explosion'), scream_distant: soft('Distant scream'), alarm: soft('Alarm blares'), collapse: soft('Rubble crashes down'), rumble: soft('Deep rumble'),
  metal_bang: soft('Metal bangs'), radio: soft('Radio crackles'), static: soft('Static'), glass: soft('Glass breaks'),
  door_open: soft('Door opens'), door_close: soft('Door closes'), crate_break: soft('Wood splinters'),
  elevator: soft('Lift hums'), elevator_ding: soft('Lift dings'), stairs: soft('Footsteps on stairs'), ladder: soft('Ladder rattles'), switch: soft('Switch clunks'),
  // The player's own weapons, steps and pickups, and sounds a message already explains.
  pistol: null, shotgun: null, shotgun_pump: null, sawnoff: null, rifle: null, nailgun: null, flamer: null, pipebomb_light: null, axe_swing: null, axe_hit: null,
  reload: null, reload_shells: null, dryfire: null, weapon_up: null, impact: null, flesh_hit: null, gib: null, splash: null,
  pickup_item: null, pickup_health: null, pickup_weapon: null, pickup_key: null, pickup_power: null, player_pain: null, player_death: null,
  door_locked: null, use_fail: null, secret: null, level_complete: null, ui_move: null, ui_select: null, ui_back: null,
};

/** The caption for a sound id: { text, threat }, null for none, undefined for a sound nobody has thought about. */
export function captionFor(id) {
  if (id in CAPTIONS) return CAPTIONS[id];
  const m = /^(\w+)_(wake|attack|pain|die)$/.exec(id);
  const v = m && VOICE[m[1]];
  if (!v) return undefined;
  if (m[2] === 'pain') return null;
  return m[2] === 'die' ? soft(`${v[0]} dies`) : threat(`${v[0]} ${m[2] === 'wake' ? v[1] : v[2]}`);
}

/** Where (x, y) is from the player: 'ahead', 'left', 'right' or 'behind'. */
export function direction(player, x, y) {
  let d = Math.atan2(y - player.y, x - player.x) - player.angle;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return Math.abs(d) < Math.PI / 4 ? 'ahead' : Math.abs(d) > (Math.PI * 3) / 4 ? 'behind' : d > 0 ? 'right' : 'left';
}

const SECONDS = 2.5, MAX_LINES = 4;

export class Captions {
  constructor() {
    this.lines = []; // { text, threat, x, y, t }, newest last
  }

  clear() { this.lines = []; }

  /** A sound was made, at (x, y) or with no place of its own. */
  hear(id, x, y, player) {
    const c = captionFor(id);
    if (!c) return;
    if (x != null) {
      const d = Math.hypot(x - player.x, y - player.y);
      if (d > HEAR) return; // out of earshot
      if (d < 0.3) x = y = null; // on the player: no direction
    }
    const from = x == null ? null : direction(player, x, y);
    // The same again from the same side keeps its line up instead of adding another.
    const same = this.lines.find((l) => l.text === c.text && (l.x == null ? null : direction(player, l.x, l.y)) === from);
    if (same) { Object.assign(same, { x, y, t: SECONDS }); return; }
    this.lines.push({ ...c, x, y, t: SECONDS });
    if (this.lines.length > MAX_LINES) {
      const quiet = this.lines.findIndex((l) => !l.threat);
      this.lines.splice(quiet >= 0 ? quiet : 0, 1);
    }
  }

  update(dt) {
    for (const l of this.lines) l.t -= dt;
    this.lines = this.lines.filter((l) => l.t > 0);
  }

  /**
   * What to show now. Directions follow the player as they turn, and two sounds that end up
   * on the same side share a line: the newer one's.
   */
  view(player) {
    const all = this.lines.map((l) => {
      const from = l.x == null ? null : direction(player, l.x, l.y);
      return { text: from === 'left' ? `< ${l.text}` : from === 'right' ? `${l.text} >` : from === 'behind' ? `${l.text} (behind)` : l.text, threat: l.threat, from };
    });
    return all.filter((l, i) => !all.some((m, j) => j > i && m.text === l.text));
  }
}

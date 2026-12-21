// Data-driven level scripting (ADR 0008). A trigger fires when the player
// enters its rect, uses its switch cell, or another action calls it; then its
// actions run in order. `wait` pauses that script without blocking others.

export const ACTIONS = ['open', 'close', 'lock', 'unlock', 'spawn', 'wake', 'shield', 'collapse', 'light', 'floor', 'sound', 'message', 'alarm', 'wait', 'trigger', 'end'];

export class TriggerRunner {
  constructor(world, triggers) {
    this.world = world;
    this.triggers = triggers.map((t) => ({ once: true, ...t, fired: false, inside: false }));
    this.scripts = [];
    for (const t of this.triggers) {
      for (const a of t.actions || []) {
        if (!ACTIONS.includes(a.do)) throw new Error(`Trigger ${t.id}: unknown action "${a.do}"`);
      }
    }
  }

  byId(id) {
    return this.triggers.find((t) => t.id === id) || null;
  }

  update(dt) {
    const p = this.world.player;
    for (const t of this.triggers) {
      if (!t.rect) continue;
      const [x, y, w, h] = t.rect;
      const inside = p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
      if (inside && !t.inside) this.fire(t);
      t.inside = inside;
    }
    this.updateScripts(dt);
  }

  /** Advance running scripts (their waits) without looking at the player. */
  updateScripts(dt) {
    for (const s of this.scripts) this.step(s, dt);
    this.scripts = this.scripts.filter((s) => s.i < s.actions.length);
  }

  /** Player pressed use on cell (x, y). Returns true if a trigger handled it. */
  use(x, y) {
    let handled = false;
    for (const t of this.triggers) {
      if (t.use && t.use[0] === x && t.use[1] === y) {
        handled = true;
        this.fire(t);
      }
    }
    return handled;
  }

  fire(t) {
    if (typeof t === 'string') {
      const own = this.byId(t);
      // A trigger on another storey: fire it there, so its actions act on its own storey.
      if (!own) return this.world.fireTrigger ? this.world.fireTrigger(t) : false;
      t = own;
    }
    if (!t || (t.once && t.fired)) return false;
    const w = this.world;
    const req = t.requires;
    if (req?.key && !w.player.keys.has(req.key)) {
      w.message(`You need the ${req.key} keycard`, 2);
      return false;
    }
    if (req?.kills && w.kills < req.kills) return false;
    // `fired`: only after all these triggers have fired, in any order (three breakers, one gate).
    // `progress` (optional) reports how far along you are each time it's tried too early.
    if (req?.fired) {
      const n = req.fired.filter((id) => (this.byId(id) || this.world.findTrigger?.(id)?.t)?.fired).length;
      if (n < req.fired.length) {
        if (req.progress) w.message(req.progress.replace('{n}', n).replace('{total}', req.fired.length), 2.5);
        return false;
      }
    }
    t.fired = true;
    this.scripts.push({ trigger: t.id, actions: t.actions || [], i: 0, wait: 0 });
    this.step(this.scripts[this.scripts.length - 1], 0);
    return true;
  }

  step(s, dt) {
    if (s.wait > 0) {
      s.wait -= dt;
      if (s.wait > 0) return;
    }
    while (s.i < s.actions.length) {
      const a = s.actions[s.i++];
      if (a.do === 'wait') { s.wait = a.seconds ?? 1; return; }
      this.run(a);
    }
  }

  run(a) {
    const w = this.world;
    const door = () => {
      const d = w.level.doorById(a.target);
      if (!d) console.warn(`Trigger action ${a.do}: no door with id "${a.target}"`);
      return d;
    };
    switch (a.do) {
      case 'open': { const d = door(); if (d) { d.locked = false; d.target = 1; } break; }
      case 'close': { const d = door(); if (d) d.target = 0; break; }
      case 'lock': { const d = door(); if (d) { d.locked = true; d.target = 0; } break; }
      case 'unlock': { const d = door(); if (d) d.locked = false; break; }
      case 'spawn': w.spawnEnemies(a.what, a.at, a.count || 1); break;
      case 'wake': { const t = w.things.find((x) => x.id === a.target && x.alive); if (t?.wake) t.wake(w); break; }
      case 'shield': { const t = w.things.find((x) => x.id === a.target && x.alive); if (t?.setShield) t.setShield(a.on !== false, w); break; }
      case 'collapse': w.collapse(a.target[0], a.target[1]); break;
      case 'light': w.level.setLight(a.area, a.level); break;
      case 'floor': w.level.setFloor(a.area, a.id); break;
      case 'sound': w.sound(a.id); break;
      case 'message': w.message(a.text, a.seconds || 3); break;
      case 'alarm': w.setAlarm(a.on !== false); break;
      case 'trigger': this.fire(a.target); break;
      case 'end': w.complete(a.next || null); break;
      default: break;
    }
  }
}

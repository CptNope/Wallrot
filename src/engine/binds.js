// Keyboard bindings: what each action's keys are, which keys can be chosen, and what to call them.
// Settings keep only what the player changed: { fire: ['KeyF'] }. Codes are physical keys
// (KeyboardEvent.code), so WASD is the same four keys on every layout.

/** The actions a player can put on another key, in the order the Controls screen lists them. */
export const ACTIONS = Object.freeze({
  forward: 'Move forward', back: 'Move back', left: 'Strafe left', right: 'Strafe right',
  turnLeft: 'Turn left', turnRight: 'Turn right', lookUp: 'Look up', lookDown: 'Look down', lookCenter: 'Look straight ahead',
  fire: 'Fire (or left click)', use: 'Use doors, switches and the exit', reload: 'Reload', walk: 'Walk', map: 'Automap', video: 'Next video preset',
});

// Never Ctrl: Ctrl+W (fire while walking forward) closes the browser tab, and a page can't stop it.
export const DEFAULT_BINDS = Object.freeze({
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA'], right: ['KeyD'],
  turnLeft: ['ArrowLeft', 'KeyQ'], turnRight: ['ArrowRight'],
  lookUp: ['PageUp'], lookDown: ['PageDown'], lookCenter: ['Home', 'KeyC'],
  fire: ['KeyF'], use: ['KeyE', 'Space'], reload: ['KeyR'], walk: ['ShiftLeft', 'ShiftRight'], map: ['Tab'], video: ['KeyV'],
});

/** Why a key can't be chosen, or null if it can. */
export function refuse(code) {
  if (!code || code === 'Unidentified') return 'That key can\'t be used.';
  if (/^(Control|Alt|Meta|OS)/.test(code) || code === 'ContextMenu') return 'The browser uses that key for its own shortcuts. Pick another.';
  if (/^F\d+$/.test(code)) return 'The browser uses the function keys. Pick another.';
  if (code === 'Enter' || code === 'NumpadEnter') return 'Enter is for going on after a level.';
  if (/^Digit[1-8]$/.test(code)) return 'Keys 1 to 8 choose weapons.';
  return null;
}

/** The keys in force: the defaults, with the player's changes over them. Anything malformed is ignored. */
export function resolveBinds(changes) {
  const out = {};
  for (const [action, keys] of Object.entries(DEFAULT_BINDS)) {
    const mine = changes?.[action];
    out[action] = Array.isArray(mine) ? mine.filter((c) => typeof c === 'string' && !refuse(c)) : [...keys];
  }
  return out;
}

/** Put an action on one key, taking that key from whatever had it. Returns the new changes to save. */
export function rebind(changes, action, code) {
  const now = resolveBinds(changes), next = { ...changes, [action]: [code] };
  for (const [other, keys] of Object.entries(now)) if (other !== action && keys.includes(code)) next[other] = keys.filter((c) => c !== code);
  return next;
}

const NAMES = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', PageUp: 'Page Up', PageDown: 'Page Down',
  ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', CapsLock: 'Caps Lock', Backquote: '`', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/',
};

/** What to call a key. `layout` (navigator.keyboard's map, where there is one) gives the letter really printed on it. */
export function keyName(code, layout = null) {
  const printed = /^(Key|Digit|Bracket|Semicolon|Quote|Comma|Period|Slash|Backquote|Minus|Equal|Backslash)/.test(code) && layout?.get?.(code);
  if (printed) return printed.toUpperCase();
  return NAMES[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Numpad ').replace(/([a-z])([A-Z])/g, '$1 $2');
}

// Difficulty (ADR 0025). Every number here multiplies what defs.js says, and is read as it's
// used, so a change in Settings counts at once. Normal is all ones: defs.js as written.
// The exceptions are things flagged "hard" or "easy" in a level, only there on that setting from
// when the level starts (`present`), and an attack with `ease`, which defs.js softens on one setting.

export const DIFFICULTIES = Object.freeze({
  easy: { name: 'Easy', hurt: 0.5, cooldown: 1.3, bossHp: 0.7, ammo: 1.5, score: 0.5,
    about: 'Hits hurt half as much, enemies attack less often, bosses fall sooner and ammo goes further.' },
  normal: { name: 'Normal', hurt: 1, cooldown: 1, bossHp: 1, ammo: 1, score: 1,
    about: 'The game as designed. The last two bosses hit hard.' },
  hard: { name: 'Hard', hurt: 1.4, cooldown: 0.85, bossHp: 1, ammo: 1, score: 1.5,
    about: 'Hits hurt more, enemies attack more often, and there are more of them.' },
});

/** The key if it's a known difficulty, else 'normal' (old saves have none). */
export const difficultyKey = (key) => (Object.hasOwn(DIFFICULTIES, key ?? '') ? key : 'normal');
/** Whether a thing from a level file is there on this difficulty. */
export const present = (spec, key) => ['hard', 'easy'].every((d) => !spec.flags?.includes(d) || difficultyKey(key) === d);
export const difficultyOf = (key) => DIFFICULTIES[difficultyKey(key)];

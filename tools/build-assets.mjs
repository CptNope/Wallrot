#!/usr/bin/env node
// Expands tools/asset-source.mjs into the manifest, the asset list, the prompt book
// and the palette files. Fails if the totals drift from the art bible.
//
//   npm run build:assets

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { ASSETS, CATEGORIES, EXPECTED, REFERENCES } from './asset-source.mjs';
import { COLORS, RAMPS } from './palette.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const write = (rel, data) => {
  const path = join(ROOT, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
};

// ------------------------------------------------------------------ prompt templates
const PALETTE_WORDS =
  'limited muted palette of rust brown, concrete grey, sickly green and dried-blood red';
const MAGENTA = 'solid flat magenta #FF00FF background';
const SPRITE_TAIL =
  `chunky hard-edged pixels, 1-pixel dark outline, ${PALETTE_WORDS}, flat lighting from the upper left, ${MAGENTA}, no ground shadow, no scenery`;
const TEXTURE_TAIL =
  'flat even lighting with no spotlight or vignette, pattern fills the whole square edge to edge, no perspective, nothing in front of the surface, muted post-apocalyptic palette of rust, concrete grey and grime';

export const NEGATIVE =
  'blurry, smooth gradients, anti-aliasing, soft edges, 3D render, photorealistic, painterly, high detail, text, letters, numbers, watermark, signature, logo, border, frame, drop shadow, cast shadow, perspective floor, cropped, cut off, multiple characters, duplicate, extra limbs';
const NEGATIVE_TEXTURE = `${NEGATIVE}, vignette, light falloff, visible seams, objects`;
const NEGATIVE_STRIP = `${NEGATIVE.replace(', multiple characters, duplicate', '')}, different characters, inconsistent frames, overlapping frames`;

const strip = (n, action, what = 'character') =>
  `, horizontal sprite sheet of ${n} evenly spaced frames showing ${action}, the exact same ${what} at the same size and colours in every frame, frames do not overlap`;

const TEMPLATES = {
  sprite: (s) => `${s}, single sprite for a 1990s boomer-shooter first-person game, retro pixel art, front view facing the camera, full figure, bottom of the figure touching the bottom edge, centred, ${SPRITE_TAIL}`,
  reference: (s) => `character reference sheet of ${s}, neutral standing pose, single sprite for a 1990s boomer-shooter first-person game, retro pixel art, front view facing the camera, full figure, centred, ${SPRITE_TAIL}`,
  pickup: (s) => `${s}, single item pickup sprite for a 1990s boomer-shooter first-person game, retro pixel art, front three-quarter view, resting on the floor, bottom touching the bottom edge, centred, one bright highlight pixel, ${SPRITE_TAIL}`,
  pickup_side: (s) => `${s}, single weapon pickup sprite for a 1990s boomer-shooter first-person game, retro pixel art, side view, lying flat on the floor, bottom touching the bottom edge, centred, one bright highlight pixel, ${SPRITE_TAIL}`,
  wall: (s) => `seamless tileable ${s} texture, 1990s boomer-shooter wall texture, retro pixel art, straight-on orthographic front view, ${TEXTURE_TAIL}`,
  flat: (s) => `seamless tileable ${s} texture, 1990s boomer-shooter floor texture, retro pixel art, seen from directly above, top-down, ${TEXTURE_TAIL}`,
  sky: (s) => `wide 360-degree panoramic sky for a 1990s boomer shooter, retro pixel art, the left and right edges match seamlessly, silhouetted ruined skyline along the bottom, ${s}, flat even lighting, no vignette, muted post-apocalyptic palette with fiery orange accents`,
  weapon: (s, state) => `first-person view of ${s} held by the player's hands in black fingerless gloves with taped wrists, 1990s boomer-shooter weapon sprite, retro pixel art, weapon rises from the bottom centre of the frame and points straight ahead into the screen, ${state}, chunky hard-edged pixels, flat lighting from the upper left, ${MAGENTA}`,
  flash: () => `bright orange and yellow muzzle flash burst, star shape, retro pixel art for a 1990s boomer shooter, chunky hard-edged pixels, only bright orange, yellow and pale yellow colours, centred, ${MAGENTA}`,
  hands: (s) => `${s}, first-person view rising from the bottom of the frame, reference sheet for 1990s boomer-shooter weapon sprites, retro pixel art, chunky hard-edged pixels, flat lighting from the upper left, ${MAGENTA}`,
  fx: (s) => `${s}, visual effect sprite for a 1990s boomer-shooter first-person game, retro pixel art, centred in the frame, bold simple shapes, chunky hard-edged pixels, limited palette, ${MAGENTA}`,
  decal: (s) => `${s}, retro pixel art decal for a 1990s boomer shooter, flat with no perspective, chunky hard-edged pixels, limited muted palette of dried-blood red, soot black and grime, ${MAGENTA}`,
  ui: (s) => `retro pixel art game interface element, ${s}, 1990s shooter status bar style, riveted gunmetal and worn paint, flat front view, no text, no letters, no numbers, ${MAGENTA}`,
  portrait: (s) => `pixel art face portrait of the player character for a 1990s boomer-shooter status bar, a weathered scavenger with a shaved head, scarred cheek, stubble and a red bandana, head and shoulders, ${s}, chunky hard-edged pixels, ${PALETTE_WORDS}, flat lighting from the upper left, ${MAGENTA}`,
  portrait_ref: (s) => `pixel art portrait reference sheet, ${s}, front view, head and shoulders, retro 1990s game style, chunky hard-edged pixels, ${PALETTE_WORDS}, flat lighting from the upper left, ${MAGENTA}`,
  scene: (s) => `${s}, retro pixel art scene for a 1990s boomer-shooter, wide 16:9 composition, chunky hard-edged pixels, ${PALETTE_WORDS} with orange fire glow, no text, no letters`,
  // One layer of a layered scene (the title screen): only the described elements, everything else keyed out.
  layer: (s) => `${s}, one layer of a retro pixel art title-screen scene for a 1990s boomer-shooter, wide 16:9 composition, only the elements described and nothing else, chunky hard-edged pixels, ${PALETTE_WORDS} with orange fire glow, everything else ${MAGENTA}, no text, no letters`,
};

const TEXTURE_TEMPLATES = new Set(['wall', 'flat', 'sky']);

// What each animation state shows, for character strips.
const ACTIONS = {
  idle: 'standing idle, swaying slightly',
  walk: 'walking toward the camera',
  run: 'sprinting toward the camera',
  crawl: 'crawling toward the camera',
  atk: 'a lunging melee attack, arms swiping',
  bite: 'lunging forward to bite',
  spit: 'spitting a glob of acid toward the camera',
  shoot: 'firing a rifle toward the camera',
  throw: 'winding up and throwing a firebomb',
  scream: 'shrieking with the head thrown back',
  block: 'crouching behind the raised shield',
  pain: 'flinching from a hit',
  die: 'dying and collapsing; the last frame lies dead on the ground',
  burst: 'swelling and bursting apart in a spray of green acid; the last frame is a burst corpse',
  gib: 'the body bursting apart, frame by frame',
  slam: 'slamming its arms down on the ground',
  vomit: 'vomiting a stream of green acid',
  fire: 'spinning up and firing the rotary gun arm',
  lash: 'lashing out with a tendril',
  spawn: 'birthing a fleshy pod from its side',
  core: 'pulsing with its glowing core exposed, the bony plates gone',
  rise: 'bursting up out of the floor',
  sway: 'swaying in place',
};

// What the {STATE} slot says for each first-person weapon state.
const WEAPON_STATES = {
  idle: 'at rest, steady',
  swing: 'swinging the axe: raised over the right shoulder, then mid-swing, then the blade at the bottom centre after the strike, then recovering',
  fire: 'recoiling upward just after firing, then settling back down',
  reload: 'tilted to the side, mid-reload, swapping the ammunition',
  pump: 'pumping the forend back and then forward',
  load: 'thumbing a shell into the loading port',
  light: 'flicking the lighter to light the fuse, sparks flying',
  throw: 'throwing the pipe bomb forward, then the hand empty',
};

// ------------------------------------------------------------------ paths and naming
const FOLDERS = [
  ['tex_', 'assets/textures/walls'], ['flr_', 'assets/textures/flats'], ['cel_', 'assets/textures/flats'],
  ['sky_', 'assets/textures/sky'], ['enm_', 'assets/sprites/enemies'], ['bos_', 'assets/sprites/bosses'],
  ['pkp_', 'assets/sprites/pickups'], ['wpk_', 'assets/sprites/pickups'], ['prp_', 'assets/sprites/props'],
  ['dcl_', 'assets/sprites/props'], ['int_', 'assets/sprites/doors'], ['fx_', 'assets/sprites/fx'],
  ['wpn_', 'assets/weapons'], ['ui_', 'assets/ui'], ['ed_', 'assets/editor'],
];
const folderFor = (id) => {
  const hit = FOLDERS.find(([prefix]) => id.startsWith(prefix));
  if (!hit) throw new Error(`No folder for ${id}`);
  return hit[1];
};
const angled = (asset) => (asset.id.startsWith('enm_') || asset.id.startsWith('bos_')) && !asset.anglesOf; // angle sets name their own
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

function filesFor(asset, state, n) {
  const dir = folderFor(asset.id);
  if (state) {
    const angle = angled(asset) ? '_a1' : '';
    return range(n).map((i) => `${dir}/${asset.id}_${state}${angle}_f${i}.png`);
  }
  if (n === 1) return [`${dir}/${asset.id}.png`];
  return range(n).map((i) => `${dir}/${asset.id}_f${i}.png`);
}

// ------------------------------------------------------------------ tags for the generator
function tagsFor(a) {
  const zone = (a.id.match(/_z(\d)_/) || [])[1];
  let role = {
    walls: 'wall', flats: 'floor', weapons: 'weapon', enemies: 'enemy', bosses: 'boss',
    pickups: 'item', props: 'prop', doors: 'door', fx: 'fx', ui: 'ui', levels: 'level',
  }[a.cat];
  if (a.id.startsWith('tex_')) role = 'wall';
  if (a.id.startsWith('cel_')) role = 'ceiling';
  if (a.id.startsWith('sky_')) role = 'sky';
  if (a.id.startsWith('prp_')) role = 'prop';
  if (a.id.startsWith('dcl_')) role = 'decal';
  if (a.id.startsWith('fx_')) role = 'fx';
  if (a.id.startsWith('ed_')) role = 'editor';
  if (/^int_(switch|keypad|alarm|terminal)/.test(a.id)) role = 'switch';
  if (a.id === 'int_door_jamb') role = 'trim';
  if (a.id === 'int_secret_crack' || a.id === 'int_boards') role = 'secret';
  const tags = { role, zone: zone ? `Z${zone}` : null };
  if (['wall', 'floor', 'ceiling', 'prop', 'decal'].includes(role)) {
    tags.rooms = []; // filled in when the generator's room types are designed
    tags.weight = 1;
  }
  if (a.viewsOf) { role = 'views'; tags.role = role; tags.viewsOf = a.viewsOf; return tags; }
  if (a.anglesOf) { tags.role = 'angles'; tags.anglesOf = a.anglesOf; return tags; }
  if (role === 'prop') tags.blocks = !['prp_corpse_a', 'prp_bodybag'].includes(a.id);
  if (role === 'decal') tags.surface = a.surface; // 'floor' or 'wall'
  if (a.seeThrough) tags.seeThrough = true; // a wall with clear texels: drawn with what's behind it showing
  return tags;
}

// ------------------------------------------------------------------ jobs
function jobsFor(a) {
  const source = a.source || 'ai';
  const negative = TEXTURE_TEMPLATES.has(a.template) ? NEGATIVE_TEXTURE : NEGATIVE;
  const states = a.states ? Object.entries(a.states) : [[null, a.frames || 1]];

  return states.map(([state, n]) => {
    const job = {
      job: state ? `${a.id}:${state}` : a.id,
      state,
      frames: n,
      type: source === 'ai' ? 'generate' : source,
      files: filesFor(a, state, n),
    };
    if (source === 'recolour') {
      job.instructions = `Recolour the finished ${a.from} frames: ${a.subject}. Keep every pixel position; change only colours, staying inside the palette.`;
      return job;
    }
    if (source === 'hand') {
      job.instructions = `Draw by hand at ${a.canvas[0]} x ${a.canvas[1]}: ${a.subject}.`;
      return job;
    }
    if (source === 'redraw') {
      job.instructions = `Redraw the ${a.anglesOf} ${state.replace(/_a\d$/, '')} frames at ${a.canvas[0]} x ${a.canvas[1]}: ${a.subject}. ${a.note}`;
      return job;
    }
    if (source === 'render') {
      job.instructions = `Render from a 3D model of ${a.viewsOf} at ${a.canvas[0]} x ${a.canvas[1]}: ${a.subject}. ${a.note}`;
      return job;
    }

    let prompt;
    if (a.template === 'weapon') {
      if (state === 'flash') {
        prompt = TEMPLATES.flash() + (n > 1 ? strip(n, 'two sizes of the flash', 'flash shape') : '');
      } else {
        const phrase = state === 'idle' && n > 1 ? 'at rest, pilot light flickering' : WEAPON_STATES[state];
        prompt = TEMPLATES.weapon(a.subject, phrase) + (n > 1 ? strip(n, phrase, 'weapon and hands') : '');
      }
      job.reference = 'wpn_hands_ref';
    } else if (TEXTURE_TEMPLATES.has(a.template)) {
      prompt = TEMPLATES[a.template](a.subject); // frame 1 only; later frames are hand-edited
    } else if (state) {
      const action = ACTIONS[state];
      if (!action) throw new Error(`No action phrase for state "${state}" (${a.id})`);
      prompt = TEMPLATES[a.template](a.subject) + (n > 1 ? strip(n, action) : `, pose: ${action}`);
      if (a.cat === 'enemies' || a.cat === 'bosses') job.reference = `${a.id}_ref`;
    } else {
      prompt = TEMPLATES[a.template](a.subject);
      if (n > 1) {
        const what = a.template === 'portrait' ? 'face' : a.template === 'fx' ? 'effect' : 'object';
        const action = a.template === 'portrait' && a.id.startsWith('ui_face_hp')
          ? 'five stages of damage, from healthy to badly beaten and bloody'
          : a.template === 'fx' ? 'the effect from start to finish' : 'a looping animation';
        prompt += strip(n, action, what);
      }
      if (a.template === 'portrait') job.reference = 'ui_face_ref';
    }
    // A strip shows the same subject several times, so drop the words that fight it.
    const isStrip = n > 1 && !TEXTURE_TEMPLATES.has(a.template);
    job.prompt = isStrip ? prompt.replace('single sprite', 'sprite').replace('single item', 'item').replace('single weapon', 'weapon') : prompt;
    job.negative = isStrip ? NEGATIVE_STRIP : negative;
    return job;
  });
}

// ------------------------------------------------------------------ build
const ids = new Set();
const assets = ASSETS.map((a) => {
  if (ids.has(a.id)) throw new Error(`Duplicate ID ${a.id}`);
  ids.add(a.id);
  const jobs = jobsFor(a);
  const images = jobs.reduce((s, j) => s + j.files.length, 0);
  return {
    id: a.id,
    category: a.cat,
    tier: a.tier,
    canvas: a.canvas,
    source: a.source || 'ai',
    ...(a.from ? { recolourOf: a.from } : {}),
    subject: a.subject,
    ...(a.effect ? { effect: a.effect } : {}),
    glow: Boolean(a.glow),
    // 'flicker': frame 0 most of the time, the other frames in brief, irregular blips.
    ...(a.anim ? { anim: a.anim } : {}),
    ...(a.note ? { note: a.note } : {}),
    // The file already there is an older version: the checker counts it as to do until it changes.
    ...(a.redraw ? { redraw: a.redraw } : {}),
    images,
    tags: tagsFor(a),
    jobs,
  };
});

const references = REFERENCES.map((r) => {
  const target = ASSETS.find((a) => a.id === r.for);
  const subject = r.subject || target.subject;
  const template = r.template || 'reference';
  return {
    id: r.id,
    for: r.for,
    file: `art-source/references/${r.id}.png`,
    prompt: TEMPLATES[template](subject),
    negative: NEGATIVE,
  };
});

// Totals and drift check
const sum = (list) => list.reduce((s, a) => s + a.images, 0);
const totals = {
  total: sum(assets),
  tiers: Object.fromEntries([1, 2, 3].map((t) => [t, sum(assets.filter((a) => a.tier === t))])),
  categories: Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, sum(assets.filter((a) => a.category === c))])),
  sources: Object.fromEntries(['ai', 'recolour', 'hand', 'render', 'redraw'].map((s) => [s, sum(assets.filter((a) => a.source === s))])),
  jobs: assets.reduce((s, a) => s + a.jobs.filter((j) => j.type === 'generate').length, 0),
};
const drift = [];
if (totals.total !== EXPECTED.total) drift.push(`total ${totals.total} != ${EXPECTED.total}`);
for (const [t, n] of Object.entries(EXPECTED.tiers)) if (totals.tiers[t] !== n) drift.push(`tier ${t}: ${totals.tiers[t]} != ${n}`);
for (const [c, n] of Object.entries(EXPECTED.categories)) if (totals.categories[c] !== n) drift.push(`${c}: ${totals.categories[c]} != ${n}`);
if (drift.length) {
  console.error(`Asset totals drifted from the art bible:\n  ${drift.join('\n  ')}`);
  console.error('Update EXPECTED in tools/asset-source.mjs (and docs/ART_BIBLE.md) if the change is deliberate.');
  process.exit(1);
}

// Work order: references, then tier 1, 2, 3; inside a tier, category order.
const catOrder = Object.keys(CATEGORIES);
const ordered = [...assets].sort((a, b) =>
  a.tier - b.tier || catOrder.indexOf(a.category) - catOrder.indexOf(b.category));

const manifest = {
  name: 'Wallrot',
  generatedBy: 'tools/build-assets.mjs - do not edit by hand; edit tools/asset-source.mjs',
  totals,
  palette: {
    file: 'assets/palette/wallrot.gpl',
    colors: COLORS.map(({ name, hex, fullbright }) => ({ name, hex, fullbright })),
  },
  rules: {
    background: 'Generate on solid #FF00FF; key it out before anything else.',
    alpha: 'Every pixel is fully opaque or fully transparent.',
    palette: 'Every opaque pixel is an exact palette colour.',
    anchor: 'Sprites: bottom-centre. Textures: none. FX: centre.',
    naming: 'File name = asset ID (+ _<state>) (+ _a<angle> for enemies and bosses) (+ _f<frame>).',
  },
  references,
  assets: ordered,
};
write('assets/manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);

// ------------------------------------------------------------------ palette files
const gpl = ['GIMP Palette', 'Name: Wallrot', 'Columns: 8', '#',
  ...COLORS.map(({ rgb, name }) => `${rgb.map((v) => String(v).padStart(3)).join(' ')} ${name}`)].join('\n');
write('assets/palette/wallrot.gpl', `${gpl}\n`);
write('assets/palette/wallrot.hex', `${COLORS.map((c) => c.hex.slice(1).toLowerCase()).join('\n')}\n`);

// Swatch image: one 32 x 32 block per colour, 8 per row. Give it to the image AI as a colour reference.
const CELL = 32;
const swatch = new PNG({ width: 8 * CELL, height: 5 * CELL });
COLORS.forEach(({ rgb }, i) => {
  const ox = (i % 8) * CELL;
  const oy = Math.floor(i / 8) * CELL;
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const p = ((oy + y) * swatch.width + ox + x) * 4;
      swatch.data[p] = rgb[0]; swatch.data[p + 1] = rgb[1]; swatch.data[p + 2] = rgb[2]; swatch.data[p + 3] = 255;
    }
  }
});
write('assets/palette/wallrot-swatch.png', PNG.sync.write(swatch));

// ------------------------------------------------------------------ docs/ASSETS.md
const md = [];
const tierName = { 1: 'vertical slice', 2: 'full game', 3: 'polish' };
md.push('# Asset list');
md.push('');
md.push('> Generated by `npm run build:assets` from `tools/asset-source.mjs`. Do not edit by hand.');
md.push('');
md.push(`${totals.total} images in ${assets.length} assets. ${totals.sources.ai} come from the image AI, ${totals.sources.recolour} are recolours, ${totals.sources.hand} are drawn by hand and ${totals.sources.render} are rendered from 3D models. The AI images take ${totals.jobs} generation jobs, because each animation is generated as one strip. Run \`npm run check:assets\` to see what's done.`);
md.push('');
md.push('| Category | Assets | Images | Tier 1 | Tier 2 | Tier 3 |');
md.push('| --- | ---: | ---: | ---: | ---: | ---: |');
for (const [key, name] of Object.entries(CATEGORIES)) {
  const list = assets.filter((a) => a.category === key);
  const t = (n) => sum(list.filter((a) => a.tier === n));
  md.push(`| [${name}](#${name.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-')}) | ${list.length} | ${sum(list)} | ${t(1)} | ${t(2)} | ${t(3)} |`);
}
md.push(`| **Total** | **${assets.length}** | **${totals.total}** | **${totals.tiers[1]}** | **${totals.tiers[2]}** | **${totals.tiers[3]}** |`);
md.push('');
md.push(`Tiers: 1 = ${tierName[1]}, 2 = ${tierName[2]}, 3 = ${tierName[3]}. Glow = uses fullbright colours.`);
md.push('');
md.push('## References (art-source only)');
md.push('');
md.push('Make these first. Attach each one as the image or character reference when generating its asset.');
md.push('');
md.push('| ID | For | File |');
md.push('| --- | --- | --- |');
for (const r of references) md.push(`| \`${r.id}\` | \`${r.for}\` | \`${r.file}\` |`);
md.push('');
const esc = (s) => s.replace(/\|/g, '\\|');
for (const [key, name] of Object.entries(CATEGORIES)) {
  const list = assets.filter((a) => a.category === key);
  md.push(`## ${name}`);
  md.push('');
  md.push('| ID | Canvas | Frames | Source | Tier | Subject |');
  md.push('| --- | --- | --- | --- | ---: | --- |');
  for (const a of list) {
    const frames = a.jobs.length > 1 || a.jobs[0].state
      ? a.jobs.map((j) => `${j.state} ${j.frames}`).join(' · ')
      : String(a.images);
    const extra = [a.glow ? 'glow' : '', a.effect || '', a.note || '', a.redraw ? `**To redraw:** ${a.redraw.why}` : ''].filter(Boolean).join('. ');
    md.push(`| \`${a.id}\` | ${a.canvas[0]}×${a.canvas[1]} | ${frames} | ${a.source} | ${a.tier} | ${esc(a.subject)}${extra ? ` <br><sub>${esc(extra)}</sub>` : ''} |`);
  }
  md.push('');
}
write('docs/ASSETS.md', md.join('\n'));

// ------------------------------------------------------------------ docs/PROMPTS.md
const pm = [];
pm.push('# Prompt book');
pm.push('');
pm.push('> Generated by `npm run build:assets` from `tools/asset-source.mjs`. Do not edit by hand.');
pm.push('');
pm.push('Every image-AI job in work order: references first, then tier 1, 2 and 3. Paste the prompt, add the negative prompt if your tool has a field for it, attach the listed reference image, and save the result to `art-source/` before running it through the pipeline in [ART_BIBLE.md](ART_BIBLE.md#pipeline).');
pm.push('');
pm.push('## Negative prompts');
pm.push('');
pm.push('Sprites, weapons, FX and UI:');
pm.push('');
pm.push('```text');
pm.push(NEGATIVE);
pm.push('```');
pm.push('');
pm.push('Animation strips (any job with more than one frame, except textures):');
pm.push('');
pm.push('```text');
pm.push(NEGATIVE_STRIP);
pm.push('```');
pm.push('');
pm.push('Textures (walls, floors, ceilings, skies):');
pm.push('');
pm.push('```text');
pm.push(NEGATIVE_TEXTURE);
pm.push('```');
pm.push('');
pm.push('## References');
pm.push('');
for (const r of references) {
  pm.push(`### \`${r.id}\``);
  pm.push('');
  pm.push(`Save to \`${r.file}\`.`);
  pm.push('');
  pm.push('```text');
  pm.push(r.prompt);
  pm.push('```');
  pm.push('');
}
for (const tier of [1, 2, 3]) {
  pm.push(`## Tier ${tier}: ${tierName[tier]}`);
  pm.push('');
  for (const a of ordered.filter((x) => x.tier === tier)) {
    for (const j of a.jobs) {
      if (j.type !== 'generate') continue;
      pm.push(`### \`${j.job}\``);
      pm.push('');
      const out = j.files.length === 1 ? `\`${j.files[0]}\`` : `${j.files.length} frames, \`${j.files[0]}\` to \`${j.files.at(-1).split('/').pop()}\``;
      pm.push(`${a.canvas[0]}×${a.canvas[1]} · ${out}${j.reference ? ` · reference: \`${j.reference}\`` : ''}`);
      if (a.note) { pm.push(''); pm.push(`Note: ${a.note}`); }
      pm.push('');
      pm.push('```text');
      pm.push(j.prompt);
      pm.push('```');
      pm.push('');
    }
  }
}
pm.push('## Not generated');
pm.push('');
pm.push('Recolours and hand-drawn assets have no prompt. Their instructions are in `assets/manifest.json` and [ASSETS.md](ASSETS.md).');
pm.push('');
write('docs/PROMPTS.md', pm.join('\n'));

console.log(`Built ${assets.length} assets, ${totals.total} images (${totals.jobs} AI jobs + ${references.length} references).`);
console.log(`Tiers: ${JSON.stringify(totals.tiers)}  Sources: ${JSON.stringify(totals.sources)}`);

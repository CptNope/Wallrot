# High-res sources for the 12 weapon frames that had none (Dec 2026). Run from the repo root:
#   python art-source/hd-weapons-2026-12.py     then   npm run build:hd
#
# These frames came in with the tier 2 weapons import and were not cut from the sheet-raw.png
# kept beside them, so the high-res build had nothing to cut them from and kept them at 1x.
# Each one was repainted at high resolution with FLUX.2 klein 4B in the local ComfyUI,
# image-to-image from the 1x frame itself (nearest-upscaled, cropped to the drawing, denoise
# 0.93) with the weapon's sheet-raw.png as a detail reference. The chosen painting is kept
# unmodified as art-source/<weapon>/<frame>-comfy.png; settings are in hd-weapons-2026-12.json.
#
# This script writes a locked hd-map entry per frame: the painting's figure box -> the 1x
# frame's drawing box. Muzzle flashes have no outline in the game, so for those the dark
# outline the model drew is keyed out first, into <frame>-comfy-flash.png.
from pathlib import Path
from PIL import Image
import json

R = Path(__file__).resolve().parents[1]
CFG = json.loads((R / 'art-source/hd-weapons-2026-12.json').read_text())
hdmap_path = R / 'art-source/hd-map.json'
hdmap = json.loads(hdmap_path.read_text())
PAL = [tuple(bytes.fromhex(x.lstrip('#'))) for x in (R / 'assets/palette/wallrot.hex').read_text().split()]
GLOW = set(range(35, 40))


def is_key(p):
    r, g, b = p[:3]
    return r > 120 and b > 120 and g < 0.6 * min(r, b)


def figure_box(im, dark_is_key=False, min_share=0.01):
    """Bounding box of the pieces that matter: keyed background and specks ignored."""
    w, h = im.size
    px = im.load()
    mask = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if not is_key(p) and not (dark_is_key and sum(p[:3]) < 200):
                mask[y * w + x] = 1
    seen = bytearray(w * h)
    comps = []
    for i in range(w * h):
        if mask[i] and not seen[i]:
            stack, n, x0, y0, x1, y1 = [i], 0, w, h, -1, -1
            seen[i] = 1
            while stack:
                j = stack.pop(); n += 1
                x, y = j % w, j // w
                x0, y0, x1, y1 = min(x0, x), min(y0, y), max(x1, x), max(y1, y)
                for k in (j - 1 if x else -1, j + 1 if x < w - 1 else -1, j - w if y else -1, j + w if y < h - 1 else -1):
                    if k >= 0 and mask[k] and not seen[k]:
                        seen[k] = 1; stack.append(k)
            comps.append((n, x0, y0, x1 + 1, y1 + 1))
    big = max(c[0] for c in comps)
    keep = [c for c in comps if c[0] >= big * min_share]
    return [min(c[1] for c in keep), min(c[2] for c in keep), max(c[3] for c in keep), max(c[4] for c in keep)]


for fr in CFG['frames']:
    raw = R / fr['raw']
    im = Image.open(raw).convert('RGB')
    if fr.get('flash'):
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                if sum(px[x, y]) < 200:
                    px[x, y] = (255, 0, 255)
        raw = raw.with_name(raw.stem + '-flash.png')
        im.save(raw)
    box = figure_box(im)
    one = Image.open(R / fr['file']).convert('RGBA')
    x0, y0, x1, y1 = one.getbbox()
    # Only the colours the 1x frame uses, so the repaint can't shift the weapon's colours
    # (the model drifted the rifle's olive toward green) and the animation doesn't flicker.
    used = sorted({PAL.index(p[:3]) for p in one.get_flattened_data() if p[3]} - GLOW)
    hdmap[fr['file']] = {'raw': str(raw.relative_to(R)).replace('\\', '/'), 'box': box, 'at': [x0, y0, x1 - x0, y1 - y0],
                         'status': 'ok', 'locked': True, 'source': 'comfy-repaint', 'normalPalette': used}
    print(fr['file'], box, [x0, y0, x1 - x0, y1 - y0])
hdmap_path.write_text(json.dumps(hdmap, indent=1) + '\n')

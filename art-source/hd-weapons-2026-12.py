# High-res sources for weapon frames that had none (Dec 2026). Run from the repo root:
#   python art-source/hd-weapons-2026-12.py     then   npm run build:hd
#
# Eight frames came in with the tier 2 weapons import and were not cut from the sheet-raw.png
# kept beside them; three more (pistol reload 3, nailgun fire 2, flamer reload 3) were hand-moved
# after cutting and no longer lined up with their raws. The high-res build kept all eleven at 1x.
# Each one was repainted at high resolution with FLUX.2 klein 4B in the local ComfyUI,
# image-to-image from the 1x frame itself (nearest-upscaled, cropped to the drawing, denoise
# 0.93) with the weapon's sheet-raw.png as a detail reference. The chosen painting is kept
# unmodified as art-source/<weapon>/<frame>-comfy.png; settings are in hd-weapons-2026-12.json.
#
# This script writes a locked hd-map entry per frame: the painting's figure box -> the 1x
# frame's drawing box. Muzzle flashes have no outline in the game, so for those the dark
# outline the model drew is keyed out first, into <frame>-comfy-flash.png. Every painting is then
# recoloured with its 1x frame as the colour guide (see guided()), into <frame>-comfy-guided.png,
# which is what the hd-map points at.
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


def lin(c):
    c = c / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def oklab(rgb):
    r, g, b = (lin(v) for v in rgb)
    l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)


def guided(im, box, one, at):
    """Recolour the painting with the 1x frame as a colour guide: each painted pixel takes the
    nearest (OKLab) of the colours the 1x frame uses at that spot and its 8 neighbours. The
    painting keeps its detail and shading; its colours can't drift (a red canister on an
    orange gun) because only colours that are already there locally can be chosen."""
    out = im.copy()
    px, opx, o1 = im.load(), out.load(), one.load()
    bx0, by0, bx1, by1 = box
    ax, ay, aw, ah = at
    cache = {}
    for y in range(by0, by1):
        v = ay + (y - by0 + 0.5) / (by1 - by0) * ah
        for x in range(bx0, bx1):
            p = px[x, y]
            if is_key(p):
                continue
            u = ax + (x - bx0 + 0.5) / (bx1 - bx0) * aw
            cu, cv = int(u), int(v)
            cands = {o1[i, j][:3] for i in range(cu - 1, cu + 2) for j in range(cv - 1, cv + 2)
                     if 0 <= i < one.width and 0 <= j < one.height and o1[i, j][3]}
            if not cands:
                continue
            L = oklab(p)
            opx[x, y] = min(cands, key=lambda c: sum((a - b) ** 2 for a, b in zip(L, cache.setdefault(c, oklab(c)))))
    return out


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
    box = figure_box(im, min_share=fr.get('min_share', 0.01))
    one = Image.open(R / fr['file']).convert('RGBA')
    x0, y0, x1, y1 = one.getbbox()
    im = guided(im, box, one, [x0, y0, x1 - x0, y1 - y0])
    raw = (R / fr['raw']).with_name(Path(fr['raw']).stem + '-guided.png')
    im.save(raw)
    # Only the colours the 1x frame uses, so the repaint can't shift the weapon's colours
    # (the model drifted the rifle's olive toward green) and the animation doesn't flicker.
    used = sorted({PAL.index(p[:3]) for p in one.get_flattened_data() if p[3]} - GLOW)
    hdmap[fr['file']] = {'raw': str(raw.relative_to(R)).replace('\\', '/'), 'box': box, 'at': [x0, y0, x1 - x0, y1 - y0],
                         'status': 'ok', 'locked': True, 'source': 'comfy-repaint', 'normalPalette': used}
    print(fr['file'], box, [x0, y0, x1 - x0, y1 - y0])
hdmap_path.write_text(json.dumps(hdmap, indent=1) + '\n')

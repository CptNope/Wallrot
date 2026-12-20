# Batch 172: the nine frames left after batch 171, generated with the local ComfyUI
# (MOSS-Image SFT) instead of the image tool. Run from the repository root:
#   python art-source/batch-172-process.py
# Reads the chosen raws in art-source/<id>/raw-comfy*.png (unmodified ComfyUI output)
# and writes the palette-locked frames at the manifest paths.
from pathlib import Path
from PIL import Image
import json

R = Path(__file__).resolve().parents[1]
PAL = [tuple(bytes.fromhex(x.lstrip('#'))) for x in (R / 'assets/palette/wallrot.hex').read_text().split()]
OUTLINE = PAL[0]  # n0 #0B0A0C
FULLBRIGHT = set(range(35, 40))  # x0-x4
FIRE = {35, 36, 37}  # x0-x2: fire and sparks; x3-x4 are acid/eye greens
NIGHT = set(range(31, 35))  # k ramp: skies and water, not used for these items
SEL = json.loads((R / 'art-source/batch-172-picks.json').read_text())


def is_key(p):
    r, g, b = p[:3]
    return r > 120 and b > 120 and g < 0.6 * min(r, b)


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


PLAB = [oklab(c) for c in PAL]


def mapper(allowed, glow_min=None):
    """Nearest allowed colour in OKLab. With glow_min, the fullbright fire colours are
    used for every source pixel at least that light and saturated, [L, chroma]
    (flames, sparks), and never for anything else."""
    cache = {}
    plain = [k for k in allowed if k not in FULLBRIGHT]
    fire = [k for k in allowed if k in FULLBRIGHT] or plain

    def near(rgb):
        rgb = tuple(v >> 2 << 2 for v in rgb)
        if rgb not in cache:
            L = oklab(rgb)
            chroma = (L[1] ** 2 + L[2] ** 2) ** 0.5
            if glow_min is None:
                pool = allowed
            elif L[0] >= glow_min[0] and chroma >= glow_min[1]:
                pool = fire  # light, strongly coloured: flame or spark
            else:
                pool = plain
            cache[rgb] = min(pool, key=lambda k: sum((a - b) ** 2 for a, b in zip(L, PLAB[k])))
        return cache[rgb]
    return near


def components(mask, w, h):
    """Connected opaque regions (4-neighbour) as lists of indices."""
    seen = bytearray(w * h)
    out = []
    for i in range(w * h):
        if mask[i] and not seen[i]:
            stack, comp = [i], []
            seen[i] = 1
            while stack:
                j = stack.pop()
                comp.append(j)
                x, y = j % w, j // w
                for n in (j - 1 if x else -1, j + 1 if x < w - 1 else -1, j - w if y else -1, j + w if y < h - 1 else -1):
                    if n >= 0 and mask[n] and not seen[n]:
                        seen[n] = 1
                        stack.append(n)
            out.append(comp)
    return out


def cutout(im, min_share):
    """Key out magenta, then drop specks smaller than min_share of the largest piece."""
    w, h = im.size
    px = list(im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata())
    mask = bytearray(0 if is_key(p) else 1 for p in px)
    comps = components(mask, w, h)
    big = max(len(c) for c in comps)
    keep = bytearray(w * h)
    for c in comps:
        if len(c) >= big * min_share:
            for j in c:
                keep[j] = 1
    return px, keep


def shrink(px, keep, box, size, near, glow_share=None):
    """Map to palette at full size, then take the most common colour of each block."""
    x0, y0, x1, y1 = box
    W, H = size
    out = Image.new('RGBA', (W, H))
    bw, bh = (x1 - x0) / W, (y1 - y0) / H
    for ty in range(H):
        for tx in range(W):
            sx0, sx1 = int(x0 + tx * bw), max(int(x0 + (tx + 1) * bw), int(x0 + tx * bw) + 1)
            sy0, sy1 = int(y0 + ty * bh), max(int(y0 + (ty + 1) * bh), int(y0 + ty * bh) + 1)
            votes, solid, total = {}, 0, 0
            for sy in range(sy0, sy1):
                row = sy * IMG_W
                for sx in range(sx0, sx1):
                    total += 1
                    j = row + sx
                    if keep[j]:
                        solid += 1
                        k = near(px[j][:3])
                        votes[k] = votes.get(k, 0) + 1
            fire = {k: v for k, v in votes.items() if k in FULLBRIGHT}
            if glow_share and fire and sum(fire.values()) >= glow_share * total:
                # Small flames and sparks survive the shrink (like glowing eyes).
                k = max(fire, key=fire.get)
                out.putpixel((tx, ty), (*PAL[k], 255))
            elif solid * 2 >= total:
                k = max(votes, key=votes.get)
                out.putpixel((tx, ty), (*PAL[k], 255))
    return out


def despeckle(im):
    """Drop lone pixels (no opaque neighbour in 8 directions) unless they glow."""
    w, h = im.size
    src = im.copy()
    for y in range(h):
        for x in range(w):
            p = src.getpixel((x, y))
            if p[3] and PAL.index(p[:3]) not in FULLBRIGHT and not any(
                    0 <= x + dx < w and 0 <= y + dy < h and src.getpixel((x + dx, y + dy))[3]
                    for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy):
                im.putpixel((x, y), (0, 0, 0, 0))
    return im


def outline(im):
    """Dark 1-px edge where the silhouette's edge pixel is not already dark."""
    w, h = im.size
    src = im.copy()
    for y in range(h):
        for x in range(w):
            p = src.getpixel((x, y))
            if not p[3]:
                continue
            edge = any(not (0 <= x + dx < w and 0 <= y + dy < h) or not src.getpixel((x + dx, y + dy))[3]
                       for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            if edge and sum(p[:3]) > 140 and PAL.index(p[:3]) not in FULLBRIGHT:
                im.putpixel((x, y), (*OUTLINE, 255))
    return im


report = []
for pick in SEL['picks']:
    raw_path = R / pick['raw']
    raw = Image.open(raw_path).convert('RGBA')
    if pick.get('derive'):
        # Turn one raw frame to several angles (nearest-neighbour, on magenta) so the
        # strip really rotates. The derived strip is saved beside the raw.
        d = pick['derive']
        cw0 = raw.width // d['cells']
        cell = raw.crop((d['cell'] * cw0, 0, (d['cell'] + 1) * cw0, raw.height))
        a = Image.new('L', cell.size)
        a.putdata([0 if is_key(p) else 255 for p in cell.get_flattened_data()])
        cell.putalpha(a)
        cell = cell.crop(a.getbbox())
        if d.get('spark'):
            # Light the fuse: a small bright spark at the fuse tip of the raw.
            from PIL import ImageDraw
            sx, sy, rad = d['spark']
            dr = ImageDraw.Draw(cell)
            dr.ellipse((sx - rad, sy - rad, sx + rad, sy + rad), fill=(255, 210, 90, 255))
            dr.ellipse((sx - rad // 2, sy - rad // 2, sx + rad // 2, sy + rad // 2), fill=(255, 243, 176, 255))
        side = int((cell.width ** 2 + cell.height ** 2) ** 0.5) + 8
        strip = Image.new('RGBA', (side * len(d['rotate']), side), (255, 0, 255, 255))
        for k, deg in enumerate(d['rotate']):
            turned = cell.rotate(deg, resample=Image.Resampling.NEAREST, expand=True)
            strip.alpha_composite(turned, (k * side + (side - turned.width) // 2, (side - turned.height) // 2))
        strip = strip.convert('RGB').convert('RGBA')
        (R / 'art-source' / pick['id']).mkdir(exist_ok=True)
        strip.save(R / 'art-source' / pick['id'] / 'derived-strip.png')
        raw = strip
        pick = dict(pick, raw=f"art-source/{pick['id']}/derived-strip.png", derivedFrom=pick['raw'])
    IMG_W, IMG_H = raw.size
    allowed = [k for k in range(len(PAL)) if k not in NIGHT and (k not in FULLBRIGHT or (pick.get('fullbright') and k in FIRE))]
    near = mapper(allowed, pick.get('glow_min'))
    px, keep = cutout(raw, pick.get('min_share', 0.02))
    W, H = pick['canvas']
    frames = pick['frames']
    # Split strips into equal cells, find each figure's box.
    cw = IMG_W // len(frames)
    boxes = []
    for k in range(len(frames)):
        xs = [j % IMG_W for j in range(IMG_W * IMG_H) if keep[j] and k * cw <= j % IMG_W < (k + 1) * cw]
        ys = [j // IMG_W for j in range(IMG_W * IMG_H) if keep[j] and k * cw <= j % IMG_W < (k + 1) * cw]
        boxes.append((min(xs), min(ys), max(xs) + 1, max(ys) + 1))
    lw, lh = pick['fit']
    scale = min(lw / max(b[2] - b[0] for b in boxes), lh / max(b[3] - b[1] for b in boxes))
    for k, box in enumerate(boxes):
        w = max(1, round((box[2] - box[0]) * scale))
        h = max(1, round((box[3] - box[1]) * scale))
        small = despeckle(outline(shrink(px, keep, box, (w, h), near, pick.get('glow_share'))))
        canvas = Image.new('RGBA', (W, H))
        if pick['anchor'] == 'bottom':
            at = ((W - w) // 2, H - h)
        else:
            at = ((W - w) // 2, (H - h) // 2)
        canvas.paste(small, at)
        canvas.save(R / frames[k])
        report.append({'id': pick['id'], 'file': frames[k], 'raw': pick['raw'], 'rawCanvas': [IMG_W, IMG_H],
                       'sourceBox': list(box), 'destination': [at[0], at[1], w, h], 'nativeCanvas': [W, H],
                       'frame': k + 1, 'seed': pick.get('seed'), 'prompt': pick.get('prompt'),
                       'derivedFrom': pick.get('derivedFrom'),
                       'normalPalette': [i for i in allowed if i not in FULLBRIGHT]})
(R / 'art-source/batch-172-processing.json').write_text(json.dumps({
    'pipeline': 'magenta key; specks dropped; OKLab palette lock at full size; block-majority shrink, one scale per strip; '
                'n0 outline where the edge is light; fullbright ramp only for glowing FX',
    'frames': report}, indent=2) + '\n')
print(len(report), 'frames')

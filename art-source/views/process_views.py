"""Turn rendered views into game frames. Run from the repository root:
    python art-source/views/process_views.py [prop ids...]      then   npm run build:hd

For each prop in art-source/views/views.json, reads art-source/<id>_views/view_1..5.png (the
8x renders from render_views.py, kept unmodified), tones them to the brightness spread of the
prop's original sprite (one curve from the front view, used for all five, saved as
view_k-toned.png: the high-res source), and writes
assets/sprites/props/<id>_views_f1..f5.png: each 8x8 block becomes its most common palette
colour (OKLab nearest; the night ramp and the glowing colours left out), a block is opaque if
half of it is, then a 1-px n0 outline where the silhouette's edge is light and lone pixels
dropped. It also writes a locked hd-map entry per frame (the drawing's box in the render -> the drawing),
so npm run build:hd cuts the 4x frame from the same render.
"""
import json
import sys
from pathlib import Path

from PIL import Image

R = Path(__file__).resolve().parents[2]
SS = 8
PAL = [tuple(bytes.fromhex(x.lstrip('#'))) for x in (R / 'assets/palette/wallrot.hex').read_text().split()]
GLOW = set(range(35, 40))
NIGHT = set(range(31, 35))
ALLOWED = [i for i in range(len(PAL)) if i not in GLOW and i not in NIGHT]
OUTLINE = PAL[0]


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
_cache = {}


def nearest(rgb):
    key = tuple(v >> 2 for v in rgb)
    if key not in _cache:
        L = oklab(rgb)
        _cache[key] = min(ALLOWED, key=lambda k: sum((a - b) ** 2 for a, b in zip(L, PLAB[k])))
    return _cache[key]


def is_key(p):
    r, g, b = p[:3]
    return r > 120 and b > 120 and g < 0.6 * min(r, b)


def frame_from(render, canvas):
    W, H = canvas
    px = render.load()
    out = Image.new('RGBA', (W, H))
    for ty in range(H):
        for tx in range(W):
            votes, solid = {}, 0
            for sy in range(ty * SS, ty * SS + SS):
                for sx in range(tx * SS, tx * SS + SS):
                    p = px[sx, sy]
                    if is_key(p):
                        continue
                    solid += 1
                    k = nearest(p)
                    votes[k] = votes.get(k, 0) + 1
            if solid * 2 >= SS * SS:
                out.putpixel((tx, ty), (*PAL[max(votes, key=votes.get)], 255))
    # outline where the edge is light, then drop lone pixels
    src = out.copy()
    for y in range(H):
        for x in range(W):
            p = src.getpixel((x, y))
            if not p[3] or sum(p[:3]) <= 140:
                continue
            if any(not (0 <= x + dx < W and 0 <= y + dy < H) or not src.getpixel((x + dx, y + dy))[3]
                   for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out.putpixel((x, y), (*OUTLINE, 255))
    src = out.copy()
    for y in range(H):
        for x in range(W):
            if src.getpixel((x, y))[3] and not any(
                    0 <= x + dx < W and 0 <= y + dy < H and src.getpixel((x + dx, y + dy))[3]
                    for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy):
                out.putpixel((x, y), (0, 0, 0, 0))
    return out


def luma(p):
    return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]


def tone_curve(render, original):
    """A brightness curve (256 entries) that gives the render the brightness spread of the
    prop's original sprite: quantile matching on luma, opaque pixels only. TRELLIS textures come
    out paler and flatter than the game's art (dark window holes and deep shading lost)."""
    src = sorted(luma(p) for p in render.get_flattened_data() if not is_key(p))
    dst = sorted(luma(p) for p in original.get_flattened_data() if p[3] >= 128)
    curve = []
    for v in range(256):
        # where v sits among the render's lumas -> the original's luma at that quantile
        lo, hi = 0, len(src)
        while lo < hi:
            mid = (lo + hi) // 2
            if src[mid] < v: lo = mid + 1
            else: hi = mid
        q = lo / max(1, len(src) - 1)
        # halfway between no change and the full match: the side views turn from the light and
        # come out darker than the front the curve was fitted to
        curve.append((v + dst[min(len(dst) - 1, int(q * (len(dst) - 1)))]) / 2)
    return curve


def toned(render, curve):
    out = render.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            p = px[x, y]
            if is_key(p):
                continue
            l = luma(p)
            f = curve[min(255, int(l))] / l if l > 1 else 0
            px[x, y] = tuple(min(255, int(c * f)) for c in p[:3])
    return out


def main():
    cfg = json.loads((R / 'art-source/views/views.json').read_text())
    only = set(sys.argv[1:])
    hdmap_path = R / 'art-source/hd-map.json'
    hdmap = json.loads(hdmap_path.read_text())
    for pid, c in cfg['props'].items():
        if only and pid not in only:
            continue
        W, H = c['canvas']
        original = Image.open(R / f'assets/sprites/props/{pid}.png').convert('RGBA')
        curve = tone_curve(Image.open(R / f'art-source/{pid}_views/view_1.png').convert('RGB'), original)
        for k in range(1, 6):
            render = Image.open(R / f'art-source/{pid}_views/view_{k}.png').convert('RGB')
            assert render.size == (W * SS, H * SS), f'view_{k} is {render.size}, expected {(W * SS, H * SS)}'
            render = toned(render, curve)
            raw = f'art-source/{pid}_views/view_{k}-toned.png'
            render.save(R / raw)
            file = f'assets/sprites/props/{pid}_views_f{k}.png'
            frame = frame_from(render, (W, H))
            frame.save(R / file)
            x0, y0, x1, y1 = frame.getbbox()  # the drawing, and the same region of the render
            hdmap[file] = {'raw': raw, 'box': [x0 * SS, y0 * SS, x1 * SS, y1 * SS], 'at': [x0, y0, x1 - x0, y1 - y0], 'status': 'ok', 'locked': True,
                           'source': 'render', 'normalPalette': ALLOWED}
            print(file)
    hdmap_path.write_text(json.dumps(dict(sorted(hdmap.items())), indent=1) + '\n')


if __name__ == '__main__':
    main()

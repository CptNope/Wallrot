"""Turn rendered views into game frames. Run from the repository root:
    python art-source/views/process_views.py [prop ids...]      then   npm run build:hd

For each prop in art-source/views/views.json, reads art-source/<id>_views/view_1..5.png (the
8x renders from render_views.py, kept unmodified), tones them to the brightness spread of the
prop's original sprite and moves its hues to the sprite's (one curve and one hue shift from the
front view, used for all five; `"colour": false` in views.json skips the hue shift), saved as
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


USE = [ALLOWED]  # the palette for the prop being processed: ALLOWED plus what its original uses
LAMP = [35, 36, 37]  # the fullbright oranges and yellows, for props with a light (glow in views.json)


def nearest(rgb, glow=False):
    lit = glow and luma(rgb) >= 215
    key = (lit, *(v >> 2 for v in rgb))
    if key not in _cache:
        L = oklab(rgb)
        base = USE[0]
        _cache[key] = min(base + LAMP if lit else base, key=lambda k: sum((a - b) ** 2 for a, b in zip(L, PLAB[k])))
    return _cache[key]


def is_key(p):
    r, g, b = p[:3]
    return r > 120 and b > 120 and g < 0.6 * min(r, b)


def frame_from(render, canvas, glow=False):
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
                    k = nearest(p, glow)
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


def _np_oklab(rgb):
    """(N, 3) uint8 sRGB -> (N, 3) OKLab."""
    import numpy as np
    c = rgb.astype(np.float64) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lms = np.cbrt(c @ np.array([[0.4122214708, 0.2119034982, 0.0883024619],
                                [0.5363325363, 0.6806995451, 0.2817188376],
                                [0.0514459929, 0.1073969566, 0.6299787005]]))
    return lms @ np.array([[0.2104542553, 1.9779984951, 0.0259040371],
                           [0.7936177850, -2.4285922050, 0.7827717662],
                           [-0.0040720468, 0.4505937099, -0.8086757660]])


def _np_rgb(lab):
    import numpy as np
    lms = lab @ np.array([[1, 1, 1], [0.3963377774, -0.1055613458, -0.0894841775], [0.2158037573, -0.0638541728, -1.2914855480]])
    c = (lms ** 3) @ np.array([[4.0767416621, -1.2684380046, -0.0041960863],
                               [-3.3077115913, 2.6097574011, -0.7034186147],
                               [0.2309699292, -0.3413193965, 1.7076147010]])
    c = np.clip(c, 0, 1)
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
    return np.clip(np.round(c * 255), 0, 255).astype(np.uint8)


def colour_stats(img, opaque):
    """Mean and spread of OKLab a and b over the opaque pixels."""
    import numpy as np
    lab = _np_oklab(np.asarray(img.convert('RGB')).reshape(-1, 3)[opaque.reshape(-1)])
    return lab[:, 1:].mean(0), lab[:, 1:].std(0) + 1e-6


def colour_match(img, src, dst):
    """Move the render's hues to the original's: a and b shifted and scaled from the render's
    front-view statistics to the original sprite's (TRELLIS repaints in its own palette: a green
    camouflage tent, a pink barrier). Lightness is left to the tone curve."""
    import numpy as np
    a = np.asarray(img.convert('RGB'))
    m = _not_key(a)
    lab = _np_oklab(a.reshape(-1, 3))
    (ms, ss), (md, sd) = src, dst
    k = np.clip(sd / ss, 0.5, 2)
    lab[:, 1:] = (lab[:, 1:] - ms) * k + md
    out = _np_rgb(lab).reshape(a.shape)
    out[~m] = a[~m]
    return Image.fromarray(out)


def _not_key(a):
    import numpy as np
    r, g, b = (a[..., i].astype(int) for i in range(3))
    return ~((r > 120) & (b > 120) & (g < 0.6 * np.minimum(r, b)))


def main():
    cfg = json.loads((R / 'art-source/views/views.json').read_text())
    only = set(sys.argv[1:])
    hdmap_path = R / 'art-source/hd-map.json'
    hdmap = json.loads(hdmap_path.read_text())
    for pid, c in cfg['props'].items():
        if only and pid not in only:
            continue
        W, H = c['canvas']
        orig = R / f'assets/sprites/props/{pid}.png'
        if not orig.exists():
            orig = R / f'assets/sprites/props/{pid}_f1.png'  # an animated prop: its first frame
        original = Image.open(orig).convert('RGBA')
        front = Image.open(R / f'art-source/{pid}_views/view_1.png').convert('RGB')
        curve = tone_curve(front, original)
        import numpy as np
        used = {PAL.index(p[:3]) for p in original.get_flattened_data() if p[3] >= 128 and p[:3] in PAL}
        USE[0] = sorted(set(ALLOWED) | (used - GLOW))  # e.g. the mailbox's blue, from the night ramp
        _cache.clear()
        hues = None
        if c.get('colour', True):  # off for a prop whose model already has the right colours
            tf = toned(front, curve)  # the shift applies after toning, so measure the toned front
            hues = (colour_stats(tf, _not_key(np.asarray(tf))), colour_stats(original, np.asarray(original)[..., 3] >= 128))
        for k in range(1, 6):
            render = Image.open(R / f'art-source/{pid}_views/view_{k}.png').convert('RGB')
            assert render.size == (W * SS, H * SS), f'view_{k} is {render.size}, expected {(W * SS, H * SS)}'
            render = toned(render, curve)
            if hues:
                render = colour_match(render, *hues)
            raw = f'art-source/{pid}_views/view_{k}-toned.png'
            render.save(R / raw)
            file = f'assets/sprites/props/{pid}_views_f{k}.png'
            if k == 1 and c.get('front') == 'original':
                # Keep the hand-finished sprite for the straight-on view (and its high-res source):
                # the model's front lost detail the original has. Same canvas, so same place.
                assert original.size == (W, H), f'front: original needs the original canvas {original.size}'
                original.save(R / file)
                okey = str(orig.relative_to(R)).replace('\\', '/')
                if okey in hdmap:
                    hdmap[file] = {**hdmap[okey], 'note': f'Copy of {okey}: the straight-on view keeps the original sprite.'}
                print(file, '(original)')
                continue
            frame = frame_from(render, (W, H), c.get('glow', False))
            frame.save(R / file)
            x0, y0, x1, y1 = frame.getbbox()  # the drawing, and the same region of the render
            hdmap[file] = {'raw': raw, 'box': [x0 * SS, y0 * SS, x1 * SS, y1 * SS], 'at': [x0, y0, x1 - x0, y1 - y0], 'status': 'ok', 'locked': True,
                           'source': 'render', 'normalPalette': USE[0]}  # build-hd keeps glowing pixels itself
            print(file)
    hdmap_path.write_text(json.dumps(dict(sorted(hdmap.items())), indent=1) + '\n')


if __name__ == '__main__':
    main()

"""Enemy angles (ADR 0004, version 2): turn Qwen redraws into game frames.

For each enemy in angles.json, every idle/walk frame was redrawn from its front frame at four
angles (a2 front-right quarter, a3 right side, a4 back-right quarter, a5 back) by
Qwen-Image-Edit-2511 with the multiple-angles LoRA. Those 1024 x 1024 redraws are kept as they
came out in art-source/<id>_angles/qwen/<state>_a<k>_f<n>.png. This script:

  1. checks the background first: a redraw that came out on a checkerboard, a painted scene or
     rubble instead of flat light grey is discarded, its frame left out (and any earlier copy of
     it removed), and listed in art-source/angles/redo.json to redraw; then it cuts the figure out
     of the flat grey, flood-filled from the border (the figure's dark outline stops the fill),
     keeping only the figure and pieces inside its outline box (a held bottle, a loose strap);
  2. mirrors it if needed so every view faces the same way, its front toward the right side of
     the canvas: Qwen turns some frames one way and some the other, so for a3 and a4 the arm
     reaching furthest from the feet says which way it faces, and for a2 too when that reach is
     clearly one-sided. "flip" in
     angles.json names frames to mirror by hand (e.g. "walk_a2_f3"), "keep" frames to leave; "glow": "loose" for a glow that is mid green, not bright;
  3. writes the keyed cutout (magenta background, cropped) as the high-res source;
  4. scales the figure to the front frame's height, stands its feet where the front frame's
     feet are, palette-locks it (nearest by RGB, as the front frames were) to the colours the
     enemy's front frames use (its glow only where the redraw is that bright), outlines light
     edges and drops lone pixels;
  5. records the hd-map entry so build-hd re-cuts it from the source at 4x.

Usage: python3 art-source/angles/process_angles.py [enemy ids]
"""

import json
import sys
from pathlib import Path

import cv2
import numpy as np

R = Path(__file__).resolve().parents[2]
PAL = np.array([tuple(bytes.fromhex(x.lstrip('#'))) for x in (R / 'assets/palette/wallrot.hex').read_text().split()], np.uint8)
GLOW = set(range(35, 40))
OUTLINE = 0
KEY = (255, 0, 255)
MARGIN = 8  # raw pixels kept round the figure in the cutout


def oklab(rgb):
    c = rgb.astype(np.float32) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4122214708, 0.5363325363, 0.0514459929],
                  [0.2119034982, 0.6806995451, 0.1073969566],
                  [0.0883024619, 0.2817188376, 0.6299787005]], np.float32)
    lms = np.cbrt(c @ m.T)
    m2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468],
                   [1.9779984951, -2.4285922050, 0.4505937099],
                   [0.0259040371, 0.7827717662, -0.8086757660]], np.float32)
    return lms @ m2.T


def cutout(img, shadow=False):
    """Mask of the figure: everything not reached by a fill from the border over light,
    nearly grey pixels (the plain background and the fake checkerboard). With shadow, the
    neutral grey ground shadow under a figure on the floor goes too (returned as a second mask)."""
    f = img.astype(np.int16)
    chroma = f.max(2) - f.min(2)
    # flat light grey, or very light with a tint: the glow Qwen paints round a flame
    light = ((chroma < 22) & (f.mean(2) > 150)) | ((f.mean(2) > 205) & (chroma < 70))
    n, lab = cv2.connectedComponents(light.astype(np.uint8), connectivity=4)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    sh = np.zeros_like(bg)
    if shadow:
        # neutral grey of any depth joined to the background without crossing the figure's
        # dark outline or its colours: the soft shadow Qwen paints under a body on the ground
        grey = bg | ((chroma < 16) & (f.mean(2) > 70))
        n, lab3 = cv2.connectedComponents(grey.astype(np.uint8), connectivity=4)
        sh = np.isin(lab3, list(set(np.unique(lab3[bg])) - {0})) & ~bg
        bg |= sh
    # background trapped between an arm and the body: an enclosed patch of flat, light grey
    # (the shirt and highlights have some colour; tiny patches are left as detail)
    flat = (chroma < 10) & (f.mean(2) > 175)
    n, lab2, stats, _ = cv2.connectedComponentsWithStats(flat.astype(np.uint8), connectivity=4)
    holes = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= 150]
    bg |= np.isin(lab2, holes)
    fig = ~bg
    # keep the largest blob (the figure) and sizeable pieces lying inside its box (a bottle held
    # out, a strap); anything mostly outside it is debris or scenery, and specks go
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fig.astype(np.uint8), connectivity=8)
    if n > 1:
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        bx, by, bw, bh = stats[big, :4]
        m = 0.03 * img.shape[0]
        X0, Y0, X1, Y1 = bx - m, by - m, bx + bw + m, by + bh + m
        def inside(i):
            x, y, w, h = stats[i, :4]
            ix = max(0, min(x + w, X1) - max(x, X0)) * max(0, min(y + h, Y1) - max(y, Y0))
            return ix >= 0.8 * w * h
        keep = [i for i in range(1, n) if i == big or (stats[i, cv2.CC_STAT_AREA] > 0.02 * stats[big, cv2.CC_STAT_AREA] and inside(i))]
        fig = np.isin(lab, keep)
    if shadow:
        # the shadow's pale rim is background already; mark all of it, dark core to rim, as one
        # patch of grey darker than the backdrop that touches the figure
        med = np.median(f[~fig], 0).mean()
        dim = ~fig & (chroma < 16) & (f.mean(2) < med - 8)
        n, lab4 = cv2.connectedComponents(dim.astype(np.uint8), connectivity=8)
        near = cv2.dilate(fig.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
        sh = np.isin(lab4, list(set(np.unique(lab4[near & dim])) - {0}))
    return (fig, sh) if shadow else fig


BUSY = 0.01  # share of background pixels allowed off its flat grey; clean redraws ~0.3%, bad ones 2-65%


def busy_background(img, fig, shadow=None):
    """Share of the background that isn't the flat grey it should be (checkerboard, scenery, rubble);
    a ground shadow, when given, doesn't count."""
    bg = img[~fig & (True if shadow is None else ~shadow)].astype(np.int16)
    return float((np.abs(bg - np.median(bg, 0)).max(1) > 18).mean())


def lock(rgb, allowed, glow_ok):
    """Nearest allowed palette colour by RGB distance, as the front frames were locked (OKLab
    pulls the shambler's rust-brown trousers to blood red); a glow colour only for pixels that
    bright."""
    L = rgb.reshape(-1, 3).astype(np.float32)
    normal = [i for i in allowed if i not in GLOW]
    P = PAL[normal].astype(np.float32)
    d = ((L[:, None, :] - P[None]) ** 2).sum(2)
    idx = np.array(normal)[d.argmin(1)]
    glows = [i for i in allowed if i in GLOW]
    if glows:
        g = glow_ok.reshape(-1)
        PG = PAL[glows].astype(np.float32)
        dg = ((L[g][:, None, :] - PG[None]) ** 2).sum(2)
        idx[g] = np.array(glows)[dg.argmin(1)]
    return idx.reshape(rgb.shape[:2])


def finish(idx, alpha):
    """Outline light edge pixels, then drop pixels with no opaque neighbour."""
    H, W = alpha.shape
    pad = np.pad(alpha, 1)
    edge = alpha & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
    light = PAL[idx].astype(int).sum(2) > 140
    idx = np.where(edge & light, OUTLINE, idx)
    pad = np.pad(alpha, 1).astype(np.uint8)
    nb = sum(np.roll(np.roll(pad, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx)[1:-1, 1:-1]
    alpha = alpha & (nb > 0)
    return idx, alpha


def faces_left(fig, margin=0.0):
    """Whether the figure faces the left: its arm reaches further left of its feet than right,
    by more than `margin` of its height."""
    ys, xs = np.nonzero(fig)
    y0, h = ys.min(), ys.max() - ys.min()
    up = (ys > y0 + 0.15 * h) & (ys < y0 + 0.45 * h)
    f = feet_x(fig)
    return (f - xs[up].min()) - (xs[up].max() - f) > margin * h


def feet_x(alpha):
    """Centre of the lowest fifth of the figure: where it stands."""
    ys, xs = np.nonzero(alpha)
    y0, y1 = ys.min(), ys.max()
    low = ys >= y1 - (y1 - y0) // 5
    return xs[low].mean()


def main():
    cfg = json.loads((R / 'art-source/angles/angles.json').read_text())
    only = set(sys.argv[1:])
    hdmap_path = R / 'art-source/hd-map.json'
    hdmap = json.loads(hdmap_path.read_text())
    manifest = json.loads((R / 'assets/manifest.json').read_text())
    from PIL import Image
    redo = {}
    for eid, c in cfg['enemies'].items():
        if only and eid not in only:
            continue
        aid = f'{eid}_angles'
        asset = next(a for a in manifest['assets'] if a['id'] == aid)
        W, H = asset['canvas']
        states = {j['state']: j['frames'] for j in asset['jobs']}
        # the enemy's own front frames only (a glob on the id would take in its recolours too)
        front = next(a for a in manifest['assets'] if a['id'] == eid)
        front_files = [R / f for j in front['jobs'] for f in j['files'] if (R / f).exists()]
        used = set()
        for f in front_files:
            a = np.asarray(Image.open(f).convert('RGBA'))
            for p in a[a[..., 3] > 0][:, :3]:
                used.add(int(np.flatnonzero((PAL == p).all(1))[0]))
        allowed = sorted(used)
        src = R / f'art-source/{aid}'
        for state, n in states.items():
            base, k = state.rsplit('_a', 1)
            for i in range(1, n + 1):
                front = np.asarray(Image.open(R / f'assets/sprites/enemies/{eid}_{base}_a1_f{i}.png').convert('RGBA'))[..., 3] > 0
                fy, fx = np.nonzero(front)
                fh, fbottom, ffeet = fy.max() - fy.min() + 1, fy.max(), feet_x(front)
                if not (src / f'qwen/{state}_f{i}.png').exists():
                    print(f'{aid} {state} f{i}: no redraw yet')
                    continue
                qwen = np.asarray(Image.open(src / f'qwen/{state}_f{i}.png').convert('RGB'))
                fig, shadow = cutout(qwen, True) if c.get('shadow') else (cutout(qwen), None)
                name = f'{state}_f{i}'
                file = f'assets/sprites/enemies/{aid}_{state}_f{i}.png'
                b = busy_background(qwen, fig, shadow)
                if b > BUSY:
                    # Not a clean redraw: leave the frame out rather than ship scenery or checkerboard.
                    print(f'{aid} {name}: discarded, {b:.0%} of its background is not plain grey; redraw it')
                    redo.setdefault(aid, []).append(name)
                    (R / file).unlink(missing_ok=True)
                    (src / f'{name}-cut.png').unlink(missing_ok=True)
                    hdmap.pop(file, None)
                    continue
                # Side and back-quarter: the reaching arm says which way it faces. Front-quarter: only
                # when it clearly does (zombie arms, a rifle, a bottle held out); a turned body with
                # its hands down reads either way and is left as drawn.
                # "reach": "behind" for an animal, whose tail and hind legs stick out behind it
                tf = fig[:, ::-1] if c.get('reach') == 'behind' else fig
                auto = name not in c.get('keep', []) and (faces_left(tf) if k in '34' else k == '2' and faces_left(tf, 0.08))
                flip = name in c.get('flip', []) or auto
                if flip:
                    qwen, fig = qwen[:, ::-1], fig[:, ::-1]
                ys, xs = np.nonzero(fig)
                x0, y0 = max(0, xs.min() - MARGIN), max(0, ys.min() - MARGIN)
                x1, y1 = min(qwen.shape[1], xs.max() + 1 + MARGIN), min(qwen.shape[0], ys.max() + 1 + MARGIN)
                cut = np.where(fig[..., None], qwen, np.array(KEY, np.uint8))[y0:y1, x0:x1]
                raw = f'art-source/{aid}/{state}_f{i}-cut.png'
                Image.fromarray(np.ascontiguousarray(cut)).save(R / raw)
                # scale: the figure's height to the front frame's
                m = fig[y0:y1, x0:x1]
                ys, xs = np.nonzero(m)
                s = fh / (ys.max() - ys.min() + 1)
                cw, ch = max(1, round(m.shape[1] * s)), max(1, round(m.shape[0] * s))
                cov = cv2.resize(m.astype(np.float32), (cw, ch), interpolation=cv2.INTER_AREA)
                pm = cv2.resize(np.where(m[..., None], cut, 0).astype(np.float32), (cw, ch), interpolation=cv2.INTER_AREA)
                rgb = np.clip(pm / np.maximum(cov[..., None], 1e-6), 0, 255).astype(np.uint8)
                alpha = cov >= 0.5
                g = rgb.astype(int)
                if c.get('glow') == 'loose':
                    # a mid-green sac (the Spitter's), not a bright eye: found at full size, where it
                    # is still green, then shrunk; a pixel mostly sac takes the sac's own colour
                    hi = cut.astype(int)
                    gh = m & (hi[..., 1] > 100) & (hi[..., 1] > hi[..., 0] + 30) & (hi[..., 1] > hi[..., 2] + 60)
                    gcov = cv2.resize(gh.astype(np.float32), (cw, ch), interpolation=cv2.INTER_AREA)
                    gsum = cv2.resize(np.where(gh[..., None], cut, 0).astype(np.float32), (cw, ch), interpolation=cv2.INTER_AREA)
                    glow_ok = alpha & (gcov >= 0.4 * np.maximum(cov, 1e-6))
                    rgb[glow_ok] = np.clip(gsum[glow_ok] / gcov[glow_ok][:, None] * 1.25, 0, 255).astype(np.uint8)
                else:
                    glow_ok = (g[..., 1] > 170) & (g[..., 1] > g[..., 0] + 70) & (g[..., 1] > g[..., 2] + 50)
                idx = lock(rgb, allowed, glow_ok)
                # place: bottom row on the front frame's bottom row, feet over its feet
                ys, xs = np.nonzero(alpha)
                ox = int(round(ffeet - feet_x(alpha)))
                oy = int(fbottom - ys.max())
                full_i = np.zeros((H, W), int)
                full_a = np.zeros((H, W), bool)
                for yy, xx in zip(ys, xs):
                    X, Y = xx + ox, yy + oy
                    if 0 <= X < W and 0 <= Y < H:
                        full_a[Y, X] = True
                        full_i[Y, X] = idx[yy, xx]
                lost = len(ys) - full_a.sum()
                full_i, full_a = finish(full_i, full_a)
                out = np.zeros((H, W, 4), np.uint8)
                out[full_a, :3] = PAL[full_i[full_a]]
                out[full_a, 3] = 255
                Image.fromarray(out).save(R / file)
                fys, fxs = np.nonzero(full_a)
                bx0, by0, bx1, by1 = fxs.min(), fys.min(), fxs.max() + 1, fys.max() + 1
                # the same region of the cutout: 1x pixel X is cutout x (X - ox) / s
                box = [round((bx0 - ox) / s, 1), round((by0 - oy) / s, 1), round((bx1 - ox) / s, 1), round((by1 - oy) / s, 1)]
                hdmap[file] = {'raw': raw, 'box': box, 'at': [int(bx0), int(by0), int(bx1 - bx0), int(by1 - by0)], 'status': 'ok', 'locked': True,
                               'source': 'redraw', 'normalPalette': [i for i in allowed if i not in GLOW],
                               'glowPalette': [i for i in allowed if i in GLOW]}
                print(file, f'scale {s:.4f}', 'mirrored' if flip else '', f'(clipped {lost} px)' if lost else '')
    hdmap_path.write_text(json.dumps(dict(sorted(hdmap.items())), indent=1) + '\n')
    redo_path = R / 'art-source/angles/redo.json'
    old = json.loads(redo_path.read_text()) if redo_path.exists() else {}
    for eid in cfg['enemies']:
        if not only or eid in only:
            old.pop(f'{eid}_angles', None)
    old.update(redo)
    redo_path.write_text(json.dumps(old, indent=1, sort_keys=True) + '\n')
    if redo:
        print(f'{sum(map(len, redo.values()))} frames to redraw (art-source/angles/redo.json)')


if __name__ == '__main__':
    main()

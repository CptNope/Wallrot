"""Inputs for the angle redraws (README.md, step 1): each idle and walk front frame of an enemy,
cropped from its high-res source, on flat light grey, 1024 x 1024. A recolour has no raw of its
own, so its frames come from its 4x high-res frames in assets-hd/ instead.

Usage: python3 art-source/angles/make_inputs.py <enemy id> <out dir>
Writes <out dir>/<short>_<state>_f<n>_in.png, e.g. shambler_walk_f2_in.png.
"""

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

R = Path(__file__).resolve().parents[2]
GREY = (232, 232, 232)
SIZE, FILL, PAD = 1024, 0.86, 40


def main():
    eid, out = sys.argv[1], Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    hdmap = json.loads((R / 'art-source/hd-map.json').read_text())
    short = eid.replace('enm_', '').replace('bos_', '')
    # idle and the way it moves: walk, run or crawl, whichever the enemy has
    states = ['idle'] + [s for s in ('walk', 'run', 'crawl') if (R / f'assets/sprites/enemies/{eid}_{s}_a1_f1.png').exists()][:1]
    for state in states:
        n = 1
        while (R / (key := f'assets/sprites/enemies/{eid}_{state}_a1_f{n}.png')).exists():
            if key in hdmap:
                e = hdmap[key]
                raw = np.asarray(Image.open(R / e['raw']).convert('RGB')).astype(int)
                x0, y0, x1, y1 = (round(v) for v in e['box'])
                x0, x1 = max(0, x0 - PAD), min(raw.shape[1], x1 + PAD)
                crop = raw[y0:y1, x0:x1].copy()
            else:  # a recolour: its 4x frame, cropped to the figure
                hd = np.asarray(Image.open(R / key.replace('assets/', 'assets-hd/', 1)).convert('RGBA')).astype(int)
                ys, xs = np.nonzero(hd[..., 3])
                crop = hd[ys.min():ys.max() + 1, max(0, xs.min() - 10):xs.max() + 11, :3].copy()
                crop[hd[ys.min():ys.max() + 1, max(0, xs.min() - 10):xs.max() + 11, 3] == 0] = GREY
            r, g, b = crop[..., 0], crop[..., 1], crop[..., 2]
            crop[(r > 120) & (b > 120) & (g < 0.6 * np.minimum(r, b))] = GREY  # the magenta key
            # strips have dark divider lines between frames: a row that is dark right across
            dark = crop.max(2) < 40
            crop[dark.mean(1) > 0.9] = GREY
            # pieces of the neighbouring frames in a strip reach into the padding from its sides
            fig = (np.abs(crop - np.array(GREY)).max(2) > 12).astype(np.uint8)
            n_, lab, st, _ = cv2.connectedComponentsWithStats(fig, connectivity=8)
            big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])) if n_ > 1 else 0
            for side in set(np.unique(lab[:, 0])) | set(np.unique(lab[:, -1])):
                if side and side != big:  # never the figure itself, if it fills its crop
                    crop[lab == side] = GREY
            im = Image.fromarray(crop.astype(np.uint8))
            s = FILL * SIZE / max(im.size)
            im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
            canvas = Image.new('RGB', (SIZE, SIZE), GREY)
            canvas.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
            canvas.save(out / f'{short}_{state}_f{n}_in.png')
            print(out / f'{short}_{state}_f{n}_in.png')
            n += 1


if __name__ == '__main__':
    main()

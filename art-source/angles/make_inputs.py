"""Inputs for the angle redraws (README.md, step 1): each idle and walk front frame of an enemy,
cropped from its high-res source, on flat light grey, 1024 x 1024.

Usage: python3 art-source/angles/make_inputs.py <enemy id> <out dir>
Writes <out dir>/<short>_<state>_f<n>_in.png, e.g. shambler_walk_f2_in.png.
"""

import json
import sys
from pathlib import Path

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
    for state in ('idle', 'walk'):
        n = 1
        while (key := f'assets/sprites/enemies/{eid}_{state}_a1_f{n}.png') in hdmap:
            e = hdmap[key]
            raw = np.asarray(Image.open(R / e['raw']).convert('RGB')).astype(int)
            x0, y0, x1, y1 = (round(v) for v in e['box'])
            x0, x1 = max(0, x0 - PAD), min(raw.shape[1], x1 + PAD)
            crop = raw[y0:y1, x0:x1].copy()
            r, g, b = crop[..., 0], crop[..., 1], crop[..., 2]
            crop[(r > 120) & (b > 120) & (g < 0.6 * np.minimum(r, b))] = GREY  # the magenta key
            # strips have dark divider lines between frames: a row that is dark right across
            dark = crop.max(2) < 40
            crop[dark.mean(1) > 0.9] = GREY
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

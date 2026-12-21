# Props with views

Boxy props (cars, dumpsters...) get five extra frames, `<id>_views_f1..f5`, seen from the front,
front-right, right, back-right and back. The engine mirrors them for the left side (see
`docs/ENGINE.md`, "Props with views").

How a set is made:

1. **Model.** The prop's raw (`art-source/<id>/raw.png`) with its background turned light grey goes
   through TRELLIS.2 image-to-3D in ComfyUI. From a straight front, back or side view TRELLIS
   often can't tell the depth and makes a square block or a flat card (the van, barrier, gurney,
   mailbox, generator). Then Qwen-Image-Edit-2511 with the multiple-angles LoRA first redraws the
   raw as a front-right quarter view, TRELLIS models that, and `yaw` turns the model so its side
   that matches the original faces view 1. The model file is noted in `views.json`; GLBs are
   about 20–35 MB and are not kept in the repo.
2. **Render.** `python3 art-source/views/render_views.py <config.json> <model.glb> art-source/<id>_views`
   renders `view_1..5.png` at 8× the canvas on magenta, with one scale for all five (set from the
   front view's height), soft light from the upper left.
3. **Frames.** `python3 art-source/views/process_views.py [id]` matches the renders' tones halfway
   to the original sprite and moves their hues to the sprite's (`view_k-toned.png`), cuts them to
   palette frames with an outline (the palette is the usual one plus any colour the original uses,
   such as the mailbox's blue), and writes locked `hd-map.json` entries so `npm run build:hd` makes
   the 4× frames from the renders.

`views.json` holds each prop's canvas, height in pixels (the original sprite's), yaw (to turn the
model's front toward the camera), camera elevation and the model's source, plus optional flags:
`glow` (bright pixels may use the lamp colours), `colour: false` (skip the hue shift) and
`front: "original"` (frame 1 is a copy of the original sprite, for an animated prop whose model
lost its detail; the engine shows the animation there).

Tried and left as billboards for now: the payphone (a thin box on a pole; the models came out as a
card, or with the redraw's black background as a slab), the shopping cart (the model of its wire
basket broke into a flat lattice) and the tank trap (flat from both views; it looks much the same
from every side anyway).

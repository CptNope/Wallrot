// Engine-wide constants. Sizes come from the art bible and ADR 0002.

export const SCREEN_W = 384;
export const SCREEN_H = 216;
export const HUD_H = 32;
export const VIEW_W = SCREEN_W;
export const VIEW_H = SCREEN_H - HUD_H; // 184: the 3D view sits above the status bar

export const TEX = 64; // texels per map cell; also sprite pixels per world unit
export const FOV = (90 * Math.PI) / 180; // horizontal field of view
export const PLANE = Math.tan(FOV / 2); // camera plane half-length
export const PROJ = VIEW_W / 2 / PLANE; // screen pixels per world unit at distance 1
export const EYE = 0.5; // eye height in world units (walls are 1 high)

export const SKY_W = 1024; // sky panorama width = 360 degrees
export const SKY_H = 160;

export const MAX_DIST = 24; // distance at which unlit surfaces reach the darkest shade
export const MIN_SHADE = 0.12; // darkest a non-fullbright pixel gets
export const SIDE_SHADE = 0.82; // y-facing walls are slightly darker, for depth

export const TICK = 1 / 60; // fixed simulation step in seconds
export const PLAYER_RADIUS = 0.25;
export const USE_RANGE = 1.2;
// Heights (ADR 0023): the most a body climbs without a stair, and the least room it fits under.
export const STEP_UP = 0.3;
export const MAX_DROP = 0.8; // enemies won't step down further: off a storey-high catwalk, they take the stairs
export const HEADROOM = 0.75;
export const MAX_PITCH = 60; // how far the view can look up or down, in screen pixels (Build-engine style y-shearing)

export const ASSET_ROOT = './'; // manifest paths are relative to the repo root

/** How far away, in cells, sounds in the world can be heard. */
export const HEAR = 22;

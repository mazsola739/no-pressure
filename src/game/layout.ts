/**
 * Where things are on screen.
 *
 * Everything is measured from r, the porthole's outer radius. The wall's features (pipes, valve
 * wheel, gauge, floor, drips) are computed for a *reference* size and then mapped onto the screen
 * through a `Frame`:
 * - Code-drawn wall: the reference is the screen itself, so the frame is the identity.
 * - Painted wall (art/drawn): the reference is the painting's size (1920 × 1080 or 1080 × 1920),
 *   scaled to cover the screen. The wheel, gauge, drips and floor follow the painting, so they stay
 *   on its pipes and floor on every screen shape.
 *
 * The sunrise ending uses the same kind of frame for its painting.
 */

/** A reference area of `w` × `h`, scaled by `k` and placed at (`ox`, `oy`) on the screen. */
export interface Frame {
  k: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
}

/** The reference is the screen itself. */
export function identityFrame(w: number, h: number): Frame {
  return { k: 1, ox: 0, oy: 0, w, h };
}

/** A `refW` × `refH` picture scaled to cover a `screenW` × `screenH` screen, centred, overflow cropped. */
export function coverFrame(screenW: number, screenH: number, refW: number, refH: number): Frame {
  const k = Math.max(screenW / refW, screenH / refH);
  return { k, ox: (screenW - refW * k) / 2, oy: (screenH - refH * k) / 2, w: refW, h: refH };
}

/** Maps a reference x / y onto the screen. */
export const frameX = (f: Frame, x: number): number => f.ox + x * f.k;
export const frameY = (f: Frame, y: number): number => f.oy + y * f.k;

/**
 * Keeps a round thing of `radius` (plus a margin) fully on a `w` × `h` screen. Puzzles need the
 * valve wheel and the gauge visible; on screen shapes far from the painting's, a cropped painting
 * would otherwise cut them off.
 */
export function keepOnScreen(x: number, y: number, radius: number, w: number, h: number): { x: number; y: number } {
  const m = radius * 1.3;
  return { x: Math.min(w - m, Math.max(m, x)), y: Math.min(h - m, Math.max(m, y)) };
}

/**
 * Where a round wall piece (the valve wheel, the gauge) goes: at its place on the painting,
 * kept on screen; but if that would put it under the porthole (near-square screens), at its
 * place in the screen's own layout instead, which never overlaps the porthole.
 */
export function placeRound(
  painted: { x: number; y: number; radius: number }, screen: { x: number; y: number; radius: number }, w: number, h: number,
): { x: number; y: number; radius: number } {
  const p = keepOnScreen(painted.x, painted.y, painted.radius, w, h);
  const { cx, cy, r } = porthole(w, h);
  return Math.hypot(p.x - cx, p.y - cy) < r + painted.radius * 1.1 ? screen : { ...p, radius: painted.radius };
}

/** The reference size of a painting made for this screen shape (landscape or portrait). */
export function paintingSize(landscape: boolean): { w: number; h: number } {
  return landscape ? { w: 1920, h: 1080 } : { w: 1080, h: 1920 };
}

/** The porthole: centre and outer radius. */
export function porthole(w: number, h: number): { cx: number; cy: number; r: number } {
  return { cx: w / 2, cy: h * 0.47, r: Math.min(w * 0.42, h * 0.36) };
}

/** The wall's features at a `w` × `h` (reference) size. */
export interface WallFeatures {
  /** The porthole radius at this size; pipe, wheel and gauge sizes derive from it. */
  r: number;
  /** Thickness of the top pipe (the lower one is 0.6 of it). */
  thick: number;
  /** Centre lines of the two horizontal pipes. */
  topPipe: number;
  lowPipe: number;
  /** The vertical pipe's x, and the valve wheel on it. */
  vx: number;
  wheelY: number;
  wheelR: number;
  /** The gauge's centre and radius. */
  gaugeX: number;
  gaugeY: number;
  gaugeR: number;
  /** Top of the floor grating. */
  floorY: number;
  /** Where drops form, just under the lower pipe. */
  dripY: number;
  /** The ground line the walking rat runs along. */
  ratY: number;
}

export function wallFeatures(w: number, h: number): WallFeatures {
  const { cx, cy, r } = porthole(w, h);
  const thick = r * 0.13;
  const topPipe = h * 0.09;
  const lowPipe = topPipe + thick * 1.35;
  const vx = Math.max(r * 0.35, w * 0.08);
  const wheelR = r * 0.2;
  // Beside the button on wide screens; below it where the button would cover it (portrait).
  const besideButton = vx + wheelR * 1.3 < w / 2 - r * 1.05;
  const wheelY = besideButton ? h * 0.52 : Math.min(h * 0.8, h * 0.47 + r * 1.2);
  // Beside the button on wide screens; above it on tall (portrait) ones.
  const gaugeR = r * 0.22;
  let gaugeX = w - Math.max(r * 0.4, w * 0.1);
  let gaugeY = cx + r * 1.2 < gaugeX ? h * 0.3 : Math.max(h * 0.2, cy - r * 1.35);
  // Near-square and 3:4 portrait screens leave no room above the button: move the gauge out
  // into the corner, then up (over the pipes if need be), until it clears the ring.
  const clear = r + gaugeR * 1.15;
  if (Math.hypot(gaugeX - cx, gaugeY - cy) < clear) {
    gaugeX = Math.max(gaugeX, w - gaugeR * 1.3);
    const dx = gaugeX - cx;
    if (Math.hypot(dx, gaugeY - cy) < clear) gaugeY = cy - Math.sqrt(clear * clear - dx * dx);
  }
  return {
    r, thick, topPipe, lowPipe, vx, wheelY, wheelR, gaugeX, gaugeY, gaugeR,
    floorY: h * 0.88,
    dripY: lowPipe + r * 0.045,
    ratY: h * 0.94,
  };
}

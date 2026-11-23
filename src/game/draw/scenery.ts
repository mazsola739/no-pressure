/**
 * The backdrops: the riveted steel bulkhead behind the button (painted once per screen size)
 * and the sunrise sea the player climbs out into. Each can be replaced by drawn art; see
 * docs/ART-BRIEF.md and layout.ts.
 */
import { frameX, frameY, placeRound, type Frame, type WallFeatures } from '../layout';

/** Deterministic pseudo-random numbers, so the painted scenery looks the same every time. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A round rivet head lit from the top left. */
function rivet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#4a555a');
  g.addColorStop(0.5, '#222a2e');
  g.addColorStop(1, '#0a0d0f');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** A straight horizontal or vertical pipe with a cylindrical shade. */
function pipe(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, thickness: number): void {
  const horizontal = Math.abs(x1 - x0) > Math.abs(y1 - y0);
  const g = horizontal
    ? ctx.createLinearGradient(0, y0 - thickness / 2, 0, y0 + thickness / 2)
    : ctx.createLinearGradient(x0 - thickness / 2, 0, x0 + thickness / 2, 0);
  g.addColorStop(0, '#0e1214');
  g.addColorStop(0.3, '#3c464a');
  g.addColorStop(0.45, '#56626a');
  g.addColorStop(1, '#0b0e10');
  ctx.fillStyle = g;
  if (horizontal) {
    ctx.fillRect(Math.min(x0, x1), y0 - thickness / 2, Math.abs(x1 - x0), thickness);
  } else {
    ctx.fillRect(x0 - thickness / 2, Math.min(y0, y1), thickness, Math.abs(y1 - y0));
  }
}

/** A bolted joint around a pipe. */
function flange(ctx: CanvasRenderingContext2D, x: number, y: number, thickness: number, horizontal: boolean): void {
  const w = horizontal ? thickness * 0.45 : thickness * 1.45;
  const h = horizontal ? thickness * 1.45 : thickness * 0.45;
  ctx.fillStyle = '#20282b';
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(x - w / 2, y - h / 2, w, Math.max(1, h * 0.12));
  for (const k of [-1, 1]) {
    rivet(ctx, horizontal ? x : x + k * w * 0.36, horizontal ? y + k * h * 0.36 : y, thickness * 0.07);
  }
}

/** Drawn art for the wall (any of it may be missing). */
export interface WallArt {
  /** The wall painting for this screen shape (plates, pipes, floor). */
  wall?: HTMLImageElement;
  /** The valve wheel, 512 px with the rim's centre line at radius 200 px. */
  wheel?: HTMLImageElement;
}

/**
 * Paints the static wall into a canvas the size of the screen: the painted wall if there is one
 * (scaled to cover the screen through `frame`), otherwise the code-drawn plates, pipes and floor;
 * then the soot at the top and bottom, and the valve wheel where `features` (mapped through
 * `frame`) put it.
 */
export function paintBulkhead(
  w: number, h: number, frame: Frame, features: WallFeatures, art: WallArt, screen: WallFeatures = features,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (art.wall !== undefined) {
    ctx.drawImage(art.wall, frame.ox, frame.oy, frame.w * frame.k, frame.h * frame.k);
  } else {
    paintWall(ctx, w, h, features);
  }

  // Soot darkening the top and bottom of the screen.
  const soot = ctx.createLinearGradient(0, 0, 0, h);
  soot.addColorStop(0, 'rgba(0,0,0,0.55)');
  soot.addColorStop(0.25, 'rgba(0,0,0,0)');
  soot.addColorStop(0.75, 'rgba(0,0,0,0)');
  soot.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = soot;
  ctx.fillRect(0, 0, w, h);

  // On the painting's pipe if possible; see placeRound for the screens where that can't work.
  const wheel = placeRound(
    { x: frameX(frame, features.vx), y: frameY(frame, features.wheelY), radius: features.wheelR * frame.k },
    { x: screen.vx, y: screen.wheelY, radius: screen.wheelR },
    w, h,
  );
  const { x: wheelX, y: wheelY, radius: wheelR } = wheel;
  if (art.wheel !== undefined) {
    const size = (wheelR * 512) / 200;
    ctx.drawImage(art.wheel, wheelX - size / 2, wheelY - size / 2, size, size);
  } else {
    drawValveWheel(ctx, wheelX, wheelY, wheelR, wheelR / 0.2);
  }

  return canvas;
}

/** The red valve wheel with its 5 spokes (a puzzle counts them). */
function drawValveWheel(ctx: CanvasRenderingContext2D, x: number, y: number, wheelR: number, unit: number): void {
  ctx.strokeStyle = '#6e1c16';
  ctx.lineWidth = unit * 0.035;
  ctx.beginPath();
  ctx.arc(x, y, wheelR, 0, Math.PI * 2);
  ctx.stroke();
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * wheelR, y + Math.sin(a) * wheelR);
    ctx.stroke();
  }
  rivet(ctx, x, y, unit * 0.04);
}

/**
 * The code-drawn wall at `w` × `h`: steel plates, rivets, rust streaks, grime, the pipes and the
 * floor grating. Also what a "painting" exported for tests looks like.
 */
export function paintWall(ctx: CanvasRenderingContext2D, w: number, h: number, features: WallFeatures): void {
  const unit = features.r;
  const random = seeded(7);

  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#0c1112');
  base.addColorStop(1, '#040606');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Plates in staggered rows, each a slightly different shade, with seams and rivets.
  const plateW = unit * 1.15;
  const plateH = unit * 0.78;
  const seam = Math.max(1, unit * 0.012);
  for (let row = -1; row * plateH < h; row++) {
    const shift = row % 2 === 0 ? 0 : plateW / 2;
    for (let x = -plateW + shift; x < w; x += plateW) {
      const y = row * plateH;
      const shade = 12 + Math.floor(random() * 8);
      ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 3})`;
      ctx.fillRect(x, y, plateW, plateH);
      ctx.fillStyle = 'rgba(255,255,255,0.025)';
      ctx.fillRect(x, y + seam, plateW, seam);
      ctx.fillStyle = '#020303';
      ctx.fillRect(x, y, plateW, seam);
      ctx.fillRect(x, y, seam, plateH);

      for (let k = 1; k < 12; k++) {
        const rx = x + (k / 12) * plateW;
        rivet(ctx, rx, y + seam * 4, unit * 0.011);
        // Rust bleeding down from many rivets.
        if (random() < 0.22) {
          const streak = ctx.createLinearGradient(0, y, 0, y + plateH * (0.4 + random() * 0.6));
          streak.addColorStop(0, 'rgba(110,50,18,0.4)');
          streak.addColorStop(1, 'rgba(110,50,18,0)');
          ctx.fillStyle = streak;
          ctx.fillRect(rx - unit * 0.008, y + seam * 4, unit * (0.01 + random() * 0.025), plateH * 0.95);
        }
      }
      for (let k = 1; k < 8; k++) {
        rivet(ctx, x + seam * 4, y + (k / 8) * plateH, unit * 0.011);
      }
    }
  }

  // Grime: dark damp patches, and wet streaks running down the plates.
  for (let i = 0; i < 26; i++) {
    const gx = random() * w;
    const gy = random() * h;
    const gr = unit * (0.3 + random() * 0.9);
    const grime = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    grime.addColorStop(0, `rgba(0,0,0,${0.25 + random() * 0.25})`);
    grime.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grime;
    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }
  for (let i = 0; i < 40; i++) {
    const sx = random() * w;
    const sy = random() * h * 0.5;
    const wet = ctx.createLinearGradient(0, sy, 0, sy + h * (0.2 + random() * 0.5));
    wet.addColorStop(0, 'rgba(150,185,175,0.07)');
    wet.addColorStop(1, 'rgba(150,185,175,0)');
    ctx.fillStyle = wet;
    ctx.fillRect(sx, sy, Math.max(1, unit * 0.006), h * 0.7);
  }

  // Two pipes along the top with flanges, and the vertical pipe (the valve wheel is added later).
  const { thick, topPipe, lowPipe, vx } = features;
  pipe(ctx, 0, topPipe, w, topPipe, thick);
  pipe(ctx, 0, lowPipe, w, lowPipe, thick * 0.6);
  for (let x = unit * 0.5; x < w; x += unit * 1.4) {
    flange(ctx, x, topPipe, thick, true);
  }
  pipe(ctx, vx, topPipe, vx, features.floorY, thick * 0.8);
  for (const y of [h * 0.3, h * 0.72]) {
    flange(ctx, vx, y, thick * 0.8, false);
  }

  // Floor grating.
  const floorY = features.floorY;
  ctx.fillStyle = '#07090a';
  ctx.fillRect(0, floorY, w, h - floorY);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(0, floorY, w, Math.max(1, unit * 0.01));
  ctx.strokeStyle = '#1a2022';
  ctx.lineWidth = Math.max(1, unit * 0.008);
  for (let x = -h; x < w + h; x += unit * 0.07) {
    ctx.beginPath();
    ctx.moveTo(x, floorY);
    ctx.lineTo(x + (h - floorY), h);
    ctx.stroke();
  }
}

/** Where water drips from the lower pipe: x positions (0–1 of the wall's width) and drip periods in seconds. */
export const DRIPS = (() => {
  const random = seeded(19);
  return Array.from({ length: 5 }, () => ({ x: 0.05 + random() * 0.9, period: 2.2 + random() * 3.5, phase: random() }));
})();

/**
 * The porthole's static parts, painted once per size into a square canvas centred on the button:
 * an old, darkened bronze ring with a raised rim, green patina, rusty bolts and the
 * empty lamp sockets. `r` is the outer radius.
 *
 * With a drawn `ring` (2048 px, outer edge at the image edge) the ring is that picture instead.
 * The contact shadow is always code; `shadow: false` leaves it out (used to export the code ring
 * as test art).
 */
export function paintBezel(r: number, lampCount: number, boltCount: number, ring?: HTMLImageElement, shadow = true): HTMLCanvasElement {
  const size = Math.ceil(r * 2.6);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const random = seeded(23);

  // Contact shadow on the wall.
  if (shadow) {
    const contact = ctx.createRadialGradient(c + r * 0.04, c + r * 0.08, r * 0.85, c + r * 0.04, c + r * 0.08, r * 1.28);
    contact.addColorStop(0, 'rgba(0,0,0,0.85)');
    contact.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = contact;
    ctx.fillRect(0, 0, size, size);
  }

  if (ring !== undefined) {
    ctx.drawImage(ring, c - r, c - r, r * 2, r * 2);
    return canvas;
  }

  // Body: dark, tarnished bronze.
  const body = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.1, c, c, r);
  body.addColorStop(0, '#6e5a3a');
  body.addColorStop(0.6, '#4a3a22');
  body.addColorStop(1, '#1e160c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();

  // Raised outer rim: lit from the top left, shaded below.
  const rim = ctx.createLinearGradient(c - r, c - r, c + r, c + r);
  rim.addColorStop(0, 'rgba(210,180,130,0.55)');
  rim.addColorStop(0.5, 'rgba(90,70,40,0.1)');
  rim.addColorStop(1, 'rgba(0,0,0,0.7)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.955, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = r * 0.012;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.915, 0, Math.PI * 2);
  ctx.stroke();

  // Sunken inner face around the well: shaded at the top (it dips inwards).
  const face = ctx.createLinearGradient(c, c - r * 0.65, c, c + r * 0.65);
  face.addColorStop(0, 'rgba(0,0,0,0.45)');
  face.addColorStop(1, 'rgba(160,130,90,0.15)');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.66, 0, Math.PI * 2);
  ctx.fill();

  // Patina, kept to the ring.
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, r * 0.99, 0, Math.PI * 2);
  ctx.arc(c, c, r * 0.58, 0, Math.PI * 2, true);
  ctx.clip();
  for (let i = 0; i < 70; i++) {
    const a = random() * Math.PI * 2;
    const d = r * (0.6 + random() * 0.38);
    const px = c + Math.cos(a) * d;
    const py = c + Math.sin(a) * d;
    const pr = r * (0.03 + random() * 0.12);
    const patina = ctx.createRadialGradient(px, py, 0, px, py, pr);
    // Mostly green verdigris, collecting more on the lower half; some dark pitting.
    const green = random() < 0.75;
    const alpha = (0.18 + random() * 0.3) * (py > c ? 1.3 : 0.8);
    patina.addColorStop(0, green ? `rgba(70,120,95,${alpha})` : `rgba(10,8,5,${alpha})`);
    patina.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = patina;
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  ctx.restore();

  // Bolts with rust bleeding out around them.
  for (let i = 0; i < boltCount; i++) {
    const a = ((i + 0.5) / boltCount) * Math.PI * 2;
    const bx = c + Math.sin(a) * r * 0.86;
    const by = c - Math.cos(a) * r * 0.86;
    const rust = ctx.createRadialGradient(bx, by, r * 0.02, bx, by + r * 0.04, r * 0.09);
    rust.addColorStop(0, 'rgba(110,45,15,0.5)');
    rust.addColorStop(1, 'rgba(110,45,15,0)');
    ctx.fillStyle = rust;
    ctx.fillRect(bx - r * 0.1, by - r * 0.1, r * 0.2, r * 0.22);
    ctx.fillStyle = '#231a10';
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const ka = (k / 6) * Math.PI * 2 + a;
      ctx[k === 0 ? 'moveTo' : 'lineTo'](bx + Math.cos(ka) * r * 0.038, by + Math.sin(ka) * r * 0.038);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(220,190,140,0.25)';
    ctx.beginPath();
    ctx.arc(bx - r * 0.01, by - r * 0.01, r * 0.012, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lamp sockets: dark recessed rings.
  for (let i = 0; i < lampCount; i++) {
    const a = (i / lampCount) * Math.PI * 2;
    const lx = c - Math.sin(a) * r * 0.725;
    const ly = c - Math.cos(a) * r * 0.725;
    const socket = ctx.createRadialGradient(lx, ly - r * 0.01, r * 0.02, lx, ly, r * 0.05);
    socket.addColorStop(0, '#0a0806');
    socket.addColorStop(0.75, '#1a130b');
    socket.addColorStop(1, 'rgba(150,120,80,0.35)');
    ctx.fillStyle = socket;
    ctx.beginPath();
    ctx.arc(lx, ly, r * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }

  // Inner lip around the well.
  ctx.strokeStyle = 'rgba(190,160,110,0.3)';
  ctx.lineWidth = r * 0.015;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.59, Math.PI * 0.1, Math.PI * 0.9);
  ctx.stroke();

  return canvas;
}

/**
 * A pressure gauge whose needle trembles (and climbs with `pressure`, 0–1). `r` is the rim's radius.
 * With a drawn `face` (512 px, rim radius 230 px, centred on the pivot) only the needle is code.
 * `needle: false` leaves the needle out (used to export the code face as test art).
 */
export function drawGauge(
  ctx: CanvasRenderingContext2D, x: number, y: number, r: number, pressure: number, seconds: number,
  face?: HTMLImageElement, needle = true,
): void {
  if (face !== undefined) {
    const size = (r * 512) / 230;
    ctx.drawImage(face, x - size / 2, y - size / 2, size, size);
  } else {
    drawGaugeFace(ctx, x, y, r);
  }
  if (needle) {
    drawGaugeNeedle(ctx, x, y, r, pressure, seconds);
  }
}

/** The code-drawn rim, face, ticks and red zone. */
function drawGaugeFace(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const rim = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r);
  rim.addColorStop(0, '#d8a458');
  rim.addColorStop(1, '#5a3a10');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // An old, yellowed face.
  const face = ctx.createRadialGradient(x - r * 0.2, y - r * 0.2, r * 0.1, x, y, r * 0.82);
  face.addColorStop(0, '#9c9479');
  face.addColorStop(1, '#5e5844');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.82, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#2a2622';
  ctx.lineWidth = Math.max(1, r * 0.04);
  for (let k = 0; k <= 10; k++) {
    const a = Math.PI * 0.75 + (k / 10) * Math.PI * 1.5;
    const inner = k % 5 === 0 ? 0.56 : 0.64;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * inner, y + Math.sin(a) * r * inner);
    ctx.lineTo(x + Math.cos(a) * r * 0.74, y + Math.sin(a) * r * 0.74);
    ctx.stroke();
  }
  ctx.strokeStyle = '#8a1a12';
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.69, Math.PI * 1.95, Math.PI * 2.25);
  ctx.stroke();
}

/** The needle, from 135° (empty) clockwise to 405° (full), trembling a little. */
function drawGaugeNeedle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, pressure: number, seconds: number): void {
  const tremble = 0.02 * Math.sin(seconds * 23) + 0.015 * Math.sin(seconds * 7.3);
  const a = Math.PI * 0.75 + Math.min(1, Math.max(0, pressure + tremble)) * Math.PI * 1.5;
  ctx.strokeStyle = '#1a1612';
  ctx.lineWidth = r * 0.06;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#1a1612';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

const CLOUDS = (() => {
  const random = seeded(31);
  return Array.from({ length: 9 }, () => ({
    x: random(),
    y: 0.1 + random() * 0.35,
    w: 0.12 + random() * 0.2,
    puffs: Array.from({ length: 5 }, () => [random() - 0.5, random() * 0.4 - 0.2, 0.3 + random() * 0.5] as const),
  }));
})();

/**
 * The open sea at sunrise, drawn into `frame` (the screen, or a painting's area scaled to cover
 * it). With a drawn `painting` the picture is the sky, sea and rim, and only the sun's glitter
 * on the water is code. `glitter: false` leaves the glitter out (used to export test art).
 * Returns the horizon's screen y.
 */
export function drawSunrise(
  ctx: CanvasRenderingContext2D, frame: Frame, seconds: number, painting?: HTMLImageElement, glitter = true,
): number {
  const { w, h } = frame;
  ctx.save();
  ctx.translate(frame.ox, frame.oy);
  ctx.scale(frame.k, frame.k);
  if (painting !== undefined) {
    ctx.drawImage(painting, 0, 0, w, h);
  } else {
    drawCodeSunrise(ctx, w, h, seconds);
  }
  if (glitter) {
    // Only on the water: a painted rim is already in the picture, so keep the glitter above it.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.ellipse(w / 2, h * 1.25, w * 0.75, h * 0.45, 0, 0, Math.PI * 2);
    ctx.clip('evenodd');
    drawGlitter(ctx, w, h, seconds);
    ctx.restore();
  }
  ctx.restore();
  return frameY(frame, h * 0.6);
}

/** The code-drawn sky, sun, clouds and sea at `w` × `h`. */
function drawCodeSunrise(ctx: CanvasRenderingContext2D, w: number, h: number, seconds: number): void {
  const horizon = h * 0.6;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#24356f');
  sky.addColorStop(0.45, '#7e86c2');
  sky.addColorStop(0.78, '#e8a4a4');
  sky.addColorStop(1, '#ffb26e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon + 1);

  const sunX = w * 0.32;
  const sunY = horizon - h * 0.06;
  const sunR = h * 0.05;
  const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, h * 0.55);
  glow.addColorStop(0, 'rgba(255,226,170,0.75)');
  glow.addColorStop(0.15, 'rgba(255,190,130,0.35)');
  glow.addColorStop(1, 'rgba(255,170,120,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, horizon);
  ctx.fillStyle = '#fff3da';
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();

  for (const cloud of CLOUDS) {
    const cx = ((cloud.x + seconds * 0.004) % 1.2 - 0.1) * w;
    const cy = cloud.y * h;
    for (const [dx, dy, r] of cloud.puffs) {
      const px = cx + dx * cloud.w * w;
      const py = cy + dy * cloud.w * h * 0.5;
      const pr = r * cloud.w * w * 0.35;
      const puff = ctx.createRadialGradient(px, py - pr * 0.3, 0, px, py, pr);
      puff.addColorStop(0, 'rgba(255,214,196,0.55)');
      puff.addColorStop(1, 'rgba(232,160,170,0)');
      ctx.fillStyle = puff;
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const sea = ctx.createLinearGradient(0, horizon, 0, h);
  sea.addColorStop(0, '#8a7894');
  sea.addColorStop(0.25, '#3e4c78');
  sea.addColorStop(1, '#0c1a30');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, w, h - horizon);

  // Wave lines, denser towards the horizon.
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = Math.max(1, h * 0.002);
  for (let k = 1; k < 26; k++) {
    const y = horizon + (h - horizon) * (k / 26) ** 1.8;
    ctx.beginPath();
    for (let x = 0; x <= w; x += w / 40) {
      const yy = y + Math.sin(x * 0.02 / (1 + k * 0.1) + seconds * (1 + k * 0.05) + k) * h * 0.002 * k * 0.3;
      if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}

/** The low sun's glittering path on the water, below the horizon (0.6 h) under the sun (0.32 w). */
function drawGlitter(ctx: CanvasRenderingContext2D, w: number, h: number, seconds: number): void {
  const horizon = h * 0.6;
  const sunX = w * 0.32;
  for (let i = 0; i < 160; i++) {
    const t = (i * 0.618) % 1;
    const depth = t ** 1.6;
    const y = horizon + (h - horizon) * depth;
    const spread = w * (0.02 + depth * 0.16);
    const x = sunX + Math.sin(i * 12.9898) * spread;
    const flicker = 0.5 + 0.5 * Math.sin(seconds * (3 + (i % 7)) + i);
    ctx.fillStyle = `rgba(255,222,170,${0.75 * flicker * (1 - depth * 0.6)})`;
    ctx.fillRect(x, y, w * (0.008 + depth * 0.03) * flicker, Math.max(1, h * 0.003));
  }
}

/**
 * The rim of the open hatch the player stands in, filling the bottom of the view, drawn into
 * `frame`. A drawn sunrise painting already contains the rim, so `painted` skips drawing it.
 * Returns the rim's top as a screen y.
 */
export function drawHatchRim(ctx: CanvasRenderingContext2D, frame: Frame, painted = false): number {
  if (!painted) {
    ctx.save();
    ctx.translate(frame.ox, frame.oy);
    ctx.scale(frame.k, frame.k);
    drawCodeHatchRim(ctx, frame.w, frame.h);
    ctx.restore();
  }
  return frameY(frame, frame.h * 0.8);
}

/** Where the rim's top surface is at reference x (the ellipse the rim is drawn with). */
export function hatchRimSurface(w: number, h: number, x: number): number {
  return h * 1.25 - h * 0.45 * Math.sqrt(Math.max(0, 1 - ((x - w / 2) / (w * 0.75)) ** 2));
}

function drawCodeHatchRim(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const top = h * 0.8;
  const ring = ctx.createLinearGradient(0, top, 0, h);
  ring.addColorStop(0, '#d6a050');
  ring.addColorStop(0.12, '#8a5c20');
  ring.addColorStop(1, '#2a1a08');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 1.25, w * 0.75, h * 0.45, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  for (let k = 0; k < 9; k++) {
    const a = Math.PI + ((k + 0.5) / 9) * Math.PI;
    rivet(ctx, w / 2 + Math.cos(a) * w * 0.7, h * 1.25 + Math.sin(a) * h * 0.4, h * 0.012);
  }
}

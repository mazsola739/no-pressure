import { KITTEN_SECONDS, RAT_LEAVE_SECONDS, RAT_WALK_SECONDS, type Actors } from './Actors';
import { LAMP_COUNT, type Console, type GlowColor } from './Console';
import type { Art } from './assets';
import { drawRat, drawSpider, type RatArt } from './draw/creatures';
import { DRIPS, drawGauge, drawHatchRim, drawSunrise, drawValveWheel, hatchRimSurface, paintBezel, paintBulkhead } from './draw/scenery';
import {
  coverFrame, frameX, frameY, identityFrame, paintingSize, placeRound, porthole, wallFeatures, type Frame, type WallFeatures,
} from './layout';

/**
 * Draws a frame: the bulkhead, the room light, the porthole button with its lamp ring and screen,
 * the creatures, and the two endings (flooding, climbing out to the sea).
 */

const GLOW_RGB: Record<GlowColor, string> = { green: '50,255,90', red: '255,40,30', day: '255,205,140' };
const BOLTS = 8;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => t * t * (3 - 2 * t);
const easeOutBack = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/**
 * The room light's brightness, 0–1: a restless hum, plus every few seconds a stutter where the
 * power almost drops out.
 */
function failingLight(seconds: number): number {
  const hum = 0.9 + 0.1 * Math.sin(seconds * 13.7) * Math.sin(seconds * 7.1);
  const cycle = seconds % 7.3;
  if (cycle < 0.45) {
    return hum * (Math.sin(cycle * 70) > 0.1 ? 1 : 0.25);
  }
  return hum;
}

/** A tile of random grey noise for the film grain. */
function paintGrain(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = Math.random() * 255;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

interface Layout {
  w: number;
  h: number;
  cx: number;
  cy: number;
  /** Outer radius of the brass bezel; everything is sized from it. */
  r: number;
}

export class Stage {
  underwater = false;

  private readonly ctx: CanvasRenderingContext2D;
  private layout: Layout = { w: 1, h: 1, cx: 0, cy: 0, r: 1 };
  /** The wall's frame (screen or painting) and its features in that frame's reference size. */
  private wallFrame: Frame = identityFrame(1, 1);
  private wall: WallFeatures = wallFeatures(1, 1);
  /** The wall features at the screen's own size: where the wheel and gauge go if the painting's place won't do. */
  private screenWall: WallFeatures = wallFeatures(1, 1);
  /** The sunrise's frame, and the painting used for it (if any). */
  private outsideFrame: Frame = identityFrame(1, 1);
  private sunrise: HTMLImageElement | undefined;
  private bulkhead: HTMLCanvasElement | null = null;
  private bezel: HTMLCanvasElement | null = null;
  private readonly grain = paintGrain();
  private readonly ratArt: RatArt | undefined;
  /** The failing room light this frame, 0–1. */
  private flicker = 1;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly kitten: HTMLImageElement, private readonly art: Art = {}) {
    this.ctx = canvas.getContext('2d')!;
    const walk = [art['rat-walk-0'], art['rat-walk-1'], art['rat-walk-2'], art['rat-walk-3']].filter(image => image !== undefined);
    if (walk.length > 0 || art['rat-stand'] !== undefined || art['rat-ending'] !== undefined) {
      this.ratArt = { walk, stand: art['rat-stand'], ending: art['rat-ending'] };
    }
  }

  /** Sizes the canvas and repaints the static wall and porthole for the new size. */
  resize(cssWidth: number, cssHeight: number, pixelRatio: number): void {
    // A hidden page can report a zero-sized window; keep at least one pixel.
    const w = Math.max(1, Math.round(cssWidth * pixelRatio));
    const h = Math.max(1, Math.round(cssHeight * pixelRatio));
    this.canvas.width = w;
    this.canvas.height = h;
    const { cx, cy, r } = porthole(w, h);
    this.layout = { w, h, cx, cy, r };

    // A painting made for this screen shape replaces the code-drawn wall / sunrise; the wall's
    // features and the sunrise's landmarks then follow the painting (see layout.ts).
    const landscape = w >= h;
    const painting = paintingSize(landscape);
    const wallArt = this.art[landscape ? 'wall-landscape' : 'wall-portrait'];
    this.wallFrame = wallArt !== undefined ? coverFrame(w, h, painting.w, painting.h) : identityFrame(w, h);
    this.wall = wallFeatures(this.wallFrame.w, this.wallFrame.h);
    this.screenWall = wallFeatures(w, h);
    this.sunrise = this.art[landscape ? 'sunrise-landscape' : 'sunrise-portrait'];
    this.outsideFrame = this.sunrise !== undefined ? coverFrame(w, h, painting.w, painting.h) : identityFrame(w, h);

    const visible = w > 1 && h > 1;
    this.bulkhead = visible
      ? paintBulkhead(w, h, this.wallFrame, this.wall, wallArt)
      : null;
    this.bezel = visible ? paintBezel(r, LAMP_COUNT, BOLTS, this.art['porthole-ring']) : null;
  }

  /** Draws a whole frame. */
  draw(console: Console, actors: Actors, seconds: number): void {
    const { ctx } = this;
    const { w, h } = this.layout;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);

    const climb = actors.climb === null ? 0 : easeInOut(clamp01(actors.climb / 3.2));
    this.flicker = failingLight(seconds);

    // Shake.
    const shake = actors.shakeAmount * this.layout.r * 0.03;
    ctx.translate(Math.sin(seconds * 61) * shake, Math.cos(seconds * 47) * shake);

    if (climb < 1) {
      ctx.save();
      ctx.translate(0, climb * h * 1.1);
      this.drawRoom(console, actors, seconds);
      ctx.restore();
    }
    if (climb > 0) {
      ctx.save();
      ctx.translate(0, (climb - 1) * h * 1.1);
      this.drawOutside(actors, seconds);
      // The hull's ceiling slab between the two, with the open hatch in it.
      const slab = h * 0.1;
      const g = ctx.createLinearGradient(0, h * 1.1 - slab, 0, h * 1.1);
      g.addColorStop(0, '#1a2124');
      g.addColorStop(1, '#050708');
      ctx.fillStyle = g;
      ctx.fillRect(0, h, w, h * 0.1);
      ctx.restore();
    }

    this.drawKitten(actors);

    if (this.underwater) {
      ctx.fillStyle = 'rgba(0,25,55,0.55)';
      ctx.fillRect(-w, -h, w * 3, h * 3);
    }

    // Heavy vignette, then film grain over everything.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vignette = ctx.createRadialGradient(w / 2, h * 0.47, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.7);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.88)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    ctx.globalAlpha = 0.1;
    ctx.globalCompositeOperation = 'overlay';
    const ox = -Math.floor(Math.random() * this.grain.width);
    const oy = -Math.floor(Math.random() * this.grain.height);
    for (let y = oy; y < h; y += this.grain.height) {
      for (let x = ox; x < w; x += this.grain.width) {
        ctx.drawImage(this.grain, x, y);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** The room: wall, light, gauge, drips, creatures, the button and the flood. */
  private drawRoom(console: Console, actors: Actors, seconds: number): void {
    const { ctx } = this;
    const { w, h, cx, cy, r } = this.layout;
    // A power cut (console.blackout) puts out every light: the room, the button, the work lamps.
    const glow = console.blackout ? 0 : console.glow;
    const rgb = GLOW_RGB[console.glowColor];

    if (this.bulkhead !== null) {
      ctx.drawImage(this.bulkhead, 0, 0);
    }

    // Darkness, then the coloured light thrown by the button, flickering like failing power.
    // The room stays dim even when lit: only the button's surroundings catch its light.
    const lightLevel = glow * this.flicker;
    ctx.fillStyle = `rgba(0,0,0,${0.66 + 0.26 * (1 - lightLevel)})`;
    ctx.fillRect(0, 0, w, h);
    this.drawDrips(seconds);
    if (lightLevel > 0) {
      ctx.globalCompositeOperation = 'lighter';
      const light = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 2.6);
      light.addColorStop(0, `rgba(${rgb},${0.2 * lightLevel})`);
      light.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }

    // The gauge and the valve wheel, each under its own small work lamp so they stay readable
    // (steps read the gauge and count the wheel's spokes). On the painting's spot if possible;
    // see layout.ts for where they go on other screen shapes.
    const lampLight = console.blackout ? 0.08 : 0.35 + 0.65 * Math.max(glow, actors.hatch === null ? 0 : 1);
    const workLamp = (x: number, y: number, radius: number) => {
      const lamp = ctx.createRadialGradient(x, y, 0, x, y, radius);
      lamp.addColorStop(0, `rgba(255,225,170,${0.18 * lampLight})`);
      lamp.addColorStop(1, 'rgba(255,225,170,0)');
      ctx.fillStyle = lamp;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    const f = this.wallFrame;
    const gauge = placeRound(
      { x: frameX(f, this.wall.gaugeX), y: frameY(f, this.wall.gaugeY), radius: this.wall.gaugeR * f.k },
      { x: this.screenWall.gaugeX, y: this.screenWall.gaugeY, radius: this.screenWall.gaugeR },
      w, h,
    );
    const wheel = placeRound(
      { x: frameX(f, this.wall.vx), y: frameY(f, this.wall.wheelY), radius: this.wall.wheelR * f.k },
      { x: this.screenWall.vx, y: this.screenWall.wheelY, radius: this.screenWall.wheelR },
      w, h,
    );
    workLamp(gauge.x, gauge.y, gauge.radius * 2.5);
    workLamp(wheel.x, wheel.y, wheel.radius * 2.2);
    const pressure = actors.flood !== null ? 1 : console.gauge ?? 0.35 + 0.3 * (1 - console.lampFraction);
    ctx.globalAlpha = lampLight;
    drawGauge(ctx, gauge.x, gauge.y, gauge.radius, pressure, seconds, this.art['gauge-face']);
    drawValveWheel(ctx, wheel.x, wheel.y, wheel.radius, this.art['valve-wheel']);
    ctx.globalAlpha = 1;

    if (actors.hatch !== null) {
      this.drawHatchLight(actors.hatch, seconds);
    }

    if (actors.rat !== null && actors.rat.mode === 'walk') {
      // Nose just inside the left edge when it appears, tail just past the right edge when it
      // ends, in RAT_WALK_SECONDS. (The rat-hold step accepts letting go from RAT_PASSED_SECONDS,
      // when the barrel is off every screen; see puzzles.ts.)
      const t = actors.rat.t / RAT_WALK_SECONDS;
      const x0 = -r * 0.34;
      const x1 = w + r * 0.52;
      drawRat(ctx, x0 + t * (x1 - x0), this.ratGround(), r * 0.3, { phase: actors.rat.t * 14, rear: 0, flip: false, silhouette: false, seconds }, this.ratArt);
    }

    this.drawButton(console, actors, seconds);

    if (actors.rat !== null && (actors.rat.mode === 'stand' || actors.rat.mode === 'leave')) {
      this.drawRatOnButton(actors.rat.mode, actors.rat.t, seconds);
    }

    if (actors.spider !== null) {
      drawSpider(ctx, cx, cy - r * 0.2 - actors.spider.drop * r * 1.2, r * 0.95, seconds, `rgba(${rgb},${0.25 + 0.5 * glow})`, this.art.spider);
    }

    if (actors.flood !== null) {
      this.drawFlood(actors.flood, seconds);
    }
  }

  /** The porthole button: ring, lamps, the glowing well, the cap and its screen. */
  private drawButton(console: Console, actors: Actors, seconds: number): void {
    const { ctx } = this;
    const { cx, cy, r } = this.layout;
    // A power cut darkens the button like an unlit one: no lamps, no glow, no screen.
    const theme = console.blackout ? 'off' : console.theme;
    const glow = console.blackout ? 0 : console.glow;
    const rgb = GLOW_RGB[console.glowColor];
    const press = 1 - actors.buttonHeight;

    // The tarnished bronze ring (painted once per size), dimmed with the room and tinted by its light.
    if (this.bezel !== null) {
      ctx.globalAlpha = console.blackout ? 0.3 : 1;
      ctx.drawImage(this.bezel, cx - this.bezel.width / 2, cy - this.bezel.height / 2);
      ctx.globalAlpha = 1;
    }
    if (glow > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${rgb},${0.09 * glow * this.flicker})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // Lamp ring: glass lamps in their sockets, going out one by one as time runs down.
    const lit = console.blackout ? 0 : Math.floor(console.lampFraction * LAMP_COUNT);
    for (let i = 0; i < LAMP_COUNT; i++) {
      const a = (i / LAMP_COUNT) * Math.PI * 2;
      const lx = cx - Math.sin(a) * r * 0.725;
      const ly = cy - Math.cos(a) * r * 0.725;

      const alarmOn = theme === 'alarm' && (seconds * 20 + i) % 10 >= 4;
      const on = theme !== 'alarm' && i < lit;
      const lampArt = this.art.lamps;
      if (lampArt !== undefined) {
        // Drawn lamps: a strip of three 128 px cells (off, on, alarm), glass radius 62 px.
        const cell = alarmOn ? 2 : on ? 1 : 0;
        const size = r * 0.064;
        ctx.save();
        if (on || alarmOn) {
          // The same glow the code-drawn lamps cast, around the drawn glass.
          ctx.shadowColor = alarmOn ? '#ff2a1a' : '#2bff4a';
          ctx.shadowBlur = r * 0.08;
        }
        ctx.drawImage(lampArt, cell * 128, 0, 128, 128, lx - size / 2, ly - size / 2, size, size);
        ctx.restore();
        continue;
      }
      if (on || alarmOn) {
        ctx.save();
        ctx.shadowColor = alarmOn ? '#ff2a1a' : '#2bff4a';
        ctx.shadowBlur = r * 0.08;
        ctx.fillStyle = alarmOn ? '#ff5040' : '#7dff8a';
        ctx.beginPath();
        ctx.arc(lx, ly, r * 0.032, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const glass = ctx.createRadialGradient(lx - r * 0.01, ly - r * 0.01, 0, lx, ly, r * 0.032);
        glass.addColorStop(0, '#16261a');
        glass.addColorStop(1, '#020504');
        ctx.fillStyle = glass;
        ctx.beginPath();
        ctx.arc(lx, ly, r * 0.032, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(lx - r * 0.01, ly - r * 0.011, r * 0.007, 0, Math.PI * 2);
      ctx.fill();
    }

    // The well the cap sits in, glowing from the light underneath.
    const well = r * 0.57;
    ctx.fillStyle = '#050505';
    ctx.beginPath();
    ctx.arc(cx, cy, well, 0, Math.PI * 2);
    ctx.fill();
    if (theme !== 'off') {
      const ring = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, well);
      const color = theme === 'alarm' ? '255,40,30' : '60,255,80';
      ring.addColorStop(0, `rgba(${color},0)`);
      ring.addColorStop(0.7, `rgba(${color},${0.6 + 0.4 * press})`);
      ring.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = ring;
      ctx.beginPath();
      ctx.arc(cx, cy, well, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cap: shrinks a little and brightens when pressed (unless the step wants a steady glow).
    const capR = r * 0.535 * (1 - press * 0.025);
    const flash = console.steadyFlash ? 0.4 : 0.4 + press * 0.6;
    const colors: Record<typeof theme, [string, string]> = {
      off: ['#050806', '#010201'],
      on: [`rgb(${20 + 30 * flash},${110 + 100 * flash},${35 + 30 * flash})`, '#052a0b'],
      info: ['#14501c', '#03200a'],
      alarm: ['#c01a12', '#3a0402'],
    };
    const [inner, outer] = colors[theme];
    const cap = ctx.createRadialGradient(cx - capR * 0.3, cy - capR * 0.35, capR * 0.1, cx, cy, capR);
    cap.addColorStop(0, inner);
    cap.addColorStop(1, outer);
    ctx.fillStyle = cap;
    ctx.beginPath();
    ctx.arc(cx, cy, capR, 0, Math.PI * 2);
    ctx.fill();

    // The screen, then a glassy sheen.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, capR, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    // An old, unsteady display: it flickers, and now and then the picture slips sideways.
    const size = capR * 2 * 0.87;
    const glitch = Math.sin(seconds * 0.9) * Math.sin(seconds * 2.3) > 0.93 ? Math.sin(seconds * 80) * r * 0.025 : 0;
    ctx.globalAlpha = console.blackout ? 0 : 0.82 + 0.18 * Math.abs(Math.sin(seconds * 37) * Math.sin(seconds * 11));
    ctx.drawImage(console.screen.canvas, cx - size / 2 + glitch, cy - size / 2, size, size);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    // Scan lines.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    const pitch = Math.max(3, r * 0.012);
    for (let y = cy - capR; y < cy + capR; y += pitch) {
      ctx.fillRect(cx - capR, y, capR * 2, pitch * 0.45);
    }
    const sheen = ctx.createLinearGradient(cx - capR, cy - capR, cx + capR * 0.2, cy + capR * 0.2);
    sheen.addColorStop(0, 'rgba(255,255,255,0.1)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(cx - capR, cy - capR, capR * 2, capR * 2);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = r * 0.012;
    ctx.beginPath();
    ctx.arc(cx, cy, capR, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** The rat up on the bezel, standing and sniffing; when leaving it leaps off to the right and scurries away. */
  private drawRatOnButton(mode: 'stand' | 'leave', t: number, seconds: number): void {
    const { w, cx, cy, r } = this.layout;
    const a = 0.75;
    const sx = cx + Math.sin(a) * r * 0.88;
    const sy = cy - Math.cos(a) * r * 0.88;
    if (mode === 'stand') {
      drawRat(this.ctx, sx, sy, r * 0.3, { phase: 0, rear: 0.85, flip: true, silhouette: false, seconds }, this.ratArt);
      return;
    }
    const p = t / RAT_LEAVE_SECONDS;
    const jump = Math.min(1, p / 0.45);
    // Off the right edge by the end (tail and drawn frame included), however wide the screen.
    const x = sx + p * Math.max(r * 2.2, w + r * 0.6 - sx);
    const groundY = sy + (this.ratGround() - sy) * jump;
    const y = groundY - Math.sin(Math.min(1, jump) * Math.PI) * r * 0.35;
    drawRat(this.ctx, x, y, r * 0.3, { phase: t * 18, rear: Math.max(0, 0.85 - p * 4), flip: false, silhouette: false, seconds }, this.ratArt);
  }

  /**
   * The line the rat runs along: the painting's floor, but never lower than on the code-drawn wall
   * (0.94 of the screen), so a cropped painting can't hide the rat (a puzzle needs it seen).
   */
  private ratGround(): number {
    return Math.min(this.layout.h * 0.94, frameY(this.wallFrame, this.wall.ratY));
  }

  /** The sea coming in: water rises over everything, with foam on top and bubbles inside. */
  private drawFlood(t: number, seconds: number): void {
    const { ctx } = this;
    const { w, h, r } = this.layout;
    const level = clamp01(t / 4.3) ** 1.6;
    const surface = h * (1.05 - 1.2 * level);

    const wave = (x: number) => surface + Math.sin(x * 0.012 + seconds * 3) * r * 0.05 + Math.sin(x * 0.027 - seconds * 2.2) * r * 0.03;
    const steps = 60;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i <= steps; i++) {
      ctx.lineTo((i / steps) * w, wave((i / steps) * w));
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    const water = ctx.createLinearGradient(0, surface, 0, h);
    water.addColorStop(0, 'rgba(30,90,100,0.78)');
    water.addColorStop(1, 'rgba(2,14,22,0.96)');
    ctx.fillStyle = water;
    ctx.fill();

    ctx.strokeStyle = 'rgba(220,245,255,0.55)';
    ctx.lineWidth = r * 0.018;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      ctx[i === 0 ? 'moveTo' : 'lineTo']((i / steps) * w, wave((i / steps) * w));
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(200,240,255,0.45)';
    ctx.lineWidth = Math.max(1, r * 0.006);
    for (let i = 0; i < 70; i++) {
      const bx = ((Math.sin(i * 91.7) * 0.5 + 0.5) * w + Math.sin(seconds * 2 + i) * r * 0.03);
      const rise = (seconds * (0.15 + (i % 5) * 0.05) + i * 0.37) % 1;
      const by = h - rise * (h - surface);
      if (by < surface + r * 0.05) continue;
      ctx.beginPath();
      ctx.arc(bx, by, r * (0.008 + (i % 4) * 0.006), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** Water dripping from the lower pipe: a drop swells, falls and splashes on the floor grating. */
  private drawDrips(seconds: number): void {
    const { ctx } = this;
    const { r } = this.layout;
    // Drops form under the lower pipe and land on the floor, wherever the wall (painted or not) has them.
    const f = this.wallFrame;
    const pipeY = frameY(f, this.wall.dripY);
    const floorY = frameY(f, this.wall.floorY);
    for (const drip of DRIPS) {
      const x = frameX(f, drip.x * f.w);
      const t = (seconds / drip.period + drip.phase) % 1;
      const swell = 0.55;
      ctx.fillStyle = 'rgba(170,205,200,0.55)';
      if (t < swell) {
        // Swelling under the pipe.
        const s = (t / swell) * r * 0.014;
        ctx.beginPath();
        ctx.ellipse(x, pipeY + s, s * 0.8, s, 0, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const fall = (t - swell) / (1 - swell);
      const y = pipeY + (floorY - pipeY) * Math.min(1, (fall / 0.55) ** 2);
      if (y < floorY) {
        ctx.beginPath();
        ctx.ellipse(x, y, r * 0.008, r * 0.02, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Splash ring spreading on the floor.
        const s = (fall - 0.55) / 0.45;
        ctx.strokeStyle = `rgba(170,205,200,${0.4 * (1 - s)})`;
        ctx.lineWidth = Math.max(1, r * 0.004);
        ctx.beginPath();
        ctx.ellipse(x, floorY + r * 0.01, r * 0.06 * s + r * 0.01, r * 0.012 * s + r * 0.003, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  /** The hatch above cracking open: a widening shaft of warm daylight with dust in it. */
  private drawHatchLight(t: number, seconds: number): void {
    const { ctx } = this;
    const { w, h, cx, r } = this.layout;
    const open = clamp01(t / 3.5);
    const top = r * 0.7 * open;
    const bottom = r * 2.4 * open;
    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createLinearGradient(0, 0, 0, h);
    beam.addColorStop(0, `rgba(255,214,150,${0.55 * open})`);
    beam.addColorStop(1, 'rgba(255,214,150,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(cx - top, 0);
    ctx.lineTo(cx + top, 0);
    ctx.lineTo(cx + bottom, h);
    ctx.lineTo(cx - bottom, h);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 40; i++) {
      const y = ((i * 0.37 + seconds * 0.03 * (1 + (i % 3))) % 1) * h;
      const spread = top + (bottom - top) * (y / h);
      const x = cx + Math.sin(i * 17.3 + seconds * 0.4) * spread * 0.9;
      ctx.fillStyle = `rgba(255,235,200,${0.35 * open})`;
      ctx.fillRect(x, y, Math.max(1, r * 0.006), Math.max(1, r * 0.006));
    }
    ctx.globalCompositeOperation = 'source-over';
    void w;
  }

  /** Outside: the sunrise sea from the open hatch, and later the rat climbing up onto the rim. */
  private drawOutside(actors: Actors, seconds: number): void {
    const { r } = this.layout;
    const f = this.outsideFrame;
    drawSunrise(this.ctx, f, seconds, this.sunrise);
    const rimTop = drawHatchRim(this.ctx, f, this.sunrise !== undefined);
    if (actors.rat !== null && actors.rat.mode === 'ending') {
      const up = easeOutBack(clamp01(actors.rat.t / 1.5));
      // The rim curves down towards the sides; sit on its surface at 0.66 of the width.
      const seatX = f.w * 0.66;
      const x = frameX(f, seatX);
      const surface = frameY(f, hatchRimSurface(f.w, f.h, seatX));
      const y = Math.max(rimTop, surface) + r * 0.05 + (1 - up) * r * 0.5;
      drawRat(this.ctx, x, y, r * 0.28, { phase: 0, rear: 0.4, flip: true, silhouette: true, seconds }, this.ratArt);
    }
  }

  /** The kitten card popping up in front of everything. */
  private drawKitten(actors: Actors): void {
    if (actors.kittenSeconds <= 0) {
      return;
    }
    const { ctx } = this;
    const { w, h } = this.layout;
    const p = KITTEN_SECONDS - actors.kittenSeconds;
    const scale = p < 0.3 ? easeOutBack(p / 0.3) : p > KITTEN_SECONDS - 0.3 ? clamp01((KITTEN_SECONDS - p) / 0.3) : 1;
    const height = h * 0.95 * scale;
    const width = height * (this.kitten.width / this.kitten.height);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (p < 0.12) {
      ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - p / 0.12)})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.sin(p * 9) * 0.04 * (1 - clamp01(p)));
    ctx.drawImage(this.kitten, -width / 2, -height / 2, width, height);
    ctx.restore();
  }
}

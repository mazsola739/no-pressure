import { resources } from './resources';

/** Cells of the 4-column, 512px sprite sheet. */
export const Sprite = {
  Rat: 0,
  Spider: 1,
  Cat: 2,
  Skull: 3,
  Square: 4,
  Triangle: 5,
  Pentagon: 6,
  Hexagon: 7,
  Anchor: 8,
  Smile: 9,
  Title: 10,
  Fish: 11,
} as const;

export type SpriteIndex = (typeof Sprite)[keyof typeof Sprite];

const SIZE = 512;
const CENTER = SIZE / 2;
const GLOW = '#ffffff10';

/**
 * The 512×512 display on the button's cap: white glowing text, lines and sprites on transparency.
 * Coordinates are offsets from its centre. The stage draws this canvas onto the cap every frame.
 */
export class ButtonScreen {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(private readonly sprites: HTMLImageElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** Wipes the display. */
  clear(): void {
    this.ctx.clearRect(0, 0, SIZE, SIZE);
  }

  /** Writes glowing upper-case text centred at the offset. */
  text(text: string, offsetX = 0, offsetY = 0, fontSize = 50): void {
    const ctx = this.ctx;
    const upperCase = text.toUpperCase();
    const x = CENTER + offsetX;
    const y = CENTER + 12 + offsetY;

    ctx.font = `${fontSize}px ${resources.font.name}`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = GLOW;
    ctx.lineJoin = 'round';

    for (let i = 0; i < 5; i++) {
      ctx.lineWidth = 4 + i * i;
      ctx.strokeText(upperCase, x, y);
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillText(upperCase, x, y);
  }

  /** Draws a cell of the sprite sheet centred at the offset. */
  sprite(index: SpriteIndex, offsetX = 0, offsetY = 0, sizeX = 256, sizeY = 256): void {
    const sx = (index % 4) * SIZE;
    const sy = Math.floor(index / 4) * SIZE;
    this.ctx.drawImage(this.sprites, sx, sy, SIZE, SIZE, CENTER - sizeX / 2 + offsetX, CENTER - sizeY / 2 + offsetY, sizeX, sizeY);
  }

  /** Draws a glowing line between two offsets. */
  line(x0: number, y0: number, x1: number, y1: number, lineWidth: number): void {
    this.ctx.beginPath();
    this.ctx.moveTo(x0 + CENTER, y0 + CENTER);
    this.ctx.lineTo(x1 + CENTER, y1 + CENTER);
    this.strokeWithGlow(lineWidth);
  }

  /** Draws a glowing circle outline. */
  circle(x: number, y: number, radius: number, lineWidth: number): void {
    this.ctx.beginPath();
    this.ctx.arc(x + CENTER, y + CENTER, radius, 0, Math.PI * 2);
    this.strokeWithGlow(lineWidth);
  }

  /** Strokes the current path wide and faint a few times, then sharp and white. */
  private strokeWithGlow(lineWidth: number): void {
    const ctx = this.ctx;

    ctx.strokeStyle = GLOW;
    for (let i = 0; i < 5; i++) {
      ctx.lineWidth = lineWidth + 4 + i * i;
      ctx.stroke();
    }

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

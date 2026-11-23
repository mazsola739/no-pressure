/** The clockwork rat (side view) and the spider (front view), drawn with canvas paths. */

export interface RatPose {
  /** Walk cycle phase in radians; legs swing with it. */
  phase: number;
  /** 0 = on all fours, 1 = standing up on the hind legs. */
  rear: number;
  /** Face left instead of right. */
  flip: boolean;
  /** Backlit for the sunrise: everything a flat dark shape, only the eye still glows. */
  silhouette: boolean;
  seconds: number;
}

/**
 * A wind-up rat. (x, y) is the ground point under the middle of its body; its hind feet, the
 * pivot it rears up around, are 0.3 s behind that. `s` ≈ the length of its barrel body.
 * Brass barrel body, iron legs, copper ear, glowing eye, turning key and a beaded tail.
 */
export function drawRat(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, pose: RatPose): void {
  const dark = '#140d08';
  const brass = pose.silhouette ? dark : '#b07a30';
  const brassDark = pose.silhouette ? dark : '#6e4a1c';
  const iron = pose.silhouette ? dark : '#2a2622';
  const copper = pose.silhouette ? dark : '#b8603a';
  const t = pose.seconds;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pose.flip ? -1 : 1, 1);
  // Rearing up pivots around the hind feet.
  ctx.translate(-0.3 * s, 0);
  ctx.rotate(-pose.rear * 1.05);
  ctx.translate(0.3 * s, 0);

  // Tail: beads trailing back and down, swaying.
  for (let k = 14; k >= 0; k--) {
    const px = -0.5 * s - k * 0.075 * s;
    const py = -0.3 * s + k * k * 0.0025 * s + Math.sin(k * 0.45 - t * 3) * 0.04 * s * (k / 14);
    ctx.fillStyle = k % 2 === 0 ? brassDark : brass;
    ctx.beginPath();
    ctx.arc(px, py, (0.06 - k * 0.0032) * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Legs: hind pair behind the body, front pair under the chest; the far legs darker.
  const legs: [number, number, boolean][] = [[-0.3, 0, true], [0.28, Math.PI, true], [-0.26, Math.PI, false], [0.32, 0, false]];
  for (const [hipX, offset, far] of legs) {
    const swing = Math.sin(pose.phase + offset);
    const footX = hipX * s + swing * 0.13 * s;
    const footY = -Math.max(0, Math.cos(pose.phase + offset)) * 0.05 * s;
    const kneeX = (hipX * s + footX) / 2 + (hipX < 0 ? -0.06 : 0.06) * s;
    const kneeY = -0.16 * s;
    ctx.strokeStyle = far ? (pose.silhouette ? dark : '#181512') : iron;
    ctx.lineWidth = 0.055 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hipX * s, -0.3 * s);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(footX, footY);
    ctx.stroke();
    ctx.fillStyle = brassDark;
    ctx.beginPath();
    ctx.ellipse(footX + 0.03 * s, footY, 0.06 * s, 0.025 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body: a brass barrel with a seam band and rivets.
  const body = ctx.createRadialGradient(-0.1 * s, -0.6 * s, 0.05 * s, 0, -0.42 * s, 0.55 * s);
  body.addColorStop(0, pose.silhouette ? dark : '#f0c070');
  body.addColorStop(0.5, brass);
  body.addColorStop(1, brassDark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, -0.42 * s, 0.52 * s, 0.3 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = brassDark;
  ctx.lineWidth = 0.04 * s;
  ctx.beginPath();
  ctx.ellipse(0.06 * s, -0.42 * s, 0.07 * s, 0.29 * s, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = brassDark;
  for (const rx of [-0.3, -0.15, 0.25]) {
    ctx.beginPath();
    ctx.arc(rx * s, -0.5 * s, 0.025 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Winding key on the back, turning (its bows flatten as they rotate edge-on).
  const turn = Math.abs(Math.cos(t * 4));
  ctx.strokeStyle = iron;
  ctx.lineWidth = 0.035 * s;
  ctx.beginPath();
  ctx.moveTo(-0.08 * s, -0.7 * s);
  ctx.lineTo(-0.08 * s, -0.86 * s);
  ctx.stroke();
  ctx.strokeStyle = brassDark;
  ctx.lineWidth = 0.035 * s;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(-0.08 * s + side * 0.1 * s * turn, -0.92 * s, 0.1 * s * turn + 0.01 * s, 0.07 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Head: round skull, pointed snout, iron nose, copper ear, glowing eye, wire whiskers.
  const hx = 0.52 * s;
  const hy = -0.5 * s + Math.sin(t * 9) * 0.01 * s * pose.rear;
  ctx.fillStyle = copper;
  ctx.beginPath();
  ctx.ellipse(hx - 0.06 * s, hy - 0.2 * s, 0.11 * s, 0.14 * s, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = brass;
  ctx.beginPath();
  ctx.arc(hx, hy, 0.2 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx + 0.08 * s, hy - 0.15 * s);
  ctx.lineTo(hx + 0.45 * s, hy + 0.05 * s);
  ctx.lineTo(hx + 0.08 * s, hy + 0.17 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = iron;
  ctx.beginPath();
  ctx.arc(hx + 0.45 * s, hy + 0.05 * s, 0.04 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pose.silhouette ? dark : '#3a3530';
  ctx.lineWidth = Math.max(1, 0.008 * s);
  for (const dy of [-0.03, 0.02, 0.07]) {
    ctx.beginPath();
    ctx.moveTo(hx + 0.36 * s, hy + 0.04 * s);
    ctx.lineTo(hx + 0.62 * s, hy + (0.04 + dy * 2) * s);
    ctx.stroke();
  }
  ctx.save();
  ctx.shadowColor = '#9ff2ff';
  ctx.shadowBlur = 0.12 * s;
  ctx.fillStyle = '#b8f6ff';
  ctx.beginPath();
  ctx.arc(hx + 0.1 * s, hy - 0.05 * s, 0.045 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/**
 * The spider hanging from its thread, seen from the front, body centre at (x, y), `s` ≈ leg span / 2.
 * `rim` tints the edges with the room light.
 */
export function drawSpider(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, seconds: number, rim: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(seconds * 0.7) * 0.06);

  // Thread up out of view.
  ctx.strokeStyle = 'rgba(220,220,220,0.5)';
  ctx.lineWidth = Math.max(1, s * 0.006);
  ctx.beginPath();
  ctx.moveTo(0, -0.5 * s);
  ctx.lineTo(0, -40 * s);
  ctx.stroke();

  // Legs: four per side, knees raised high, twitching now and then.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const phase = k * 1.7 + (side > 0 ? 0 : 0.9);
      const twitch = 0.06 * Math.max(0, Math.sin(seconds * 1.3 + phase * 2.1)) ** 12 * Math.sin(seconds * 38 + phase);
      const creep = 0.025 * Math.sin(seconds * (2.2 + k * 0.6) + phase);
      const hip = [side * 0.12 * s, (-0.02 + k * 0.03) * s];
      const knee = [side * (0.42 + k * 0.06) * s, (-0.62 + k * 0.16 + creep + twitch) * s];
      const ankle = [side * (0.78 + k * 0.08) * s, (0.05 + k * 0.14 + creep) * s];
      const foot = [side * (0.88 + k * 0.08) * s, (0.32 + k * 0.12) * s];
      for (const [width, color] of [[0.07, '#120c08'], [0.022, rim]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * s;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(hip[0], hip[1]);
        ctx.lineTo(knee[0], knee[1]);
        ctx.lineTo(ankle[0], ankle[1]);
        ctx.lineTo(foot[0], foot[1]);
        ctx.stroke();
      }
      ctx.fillStyle = '#3a2818';
      for (const [jx, jy] of [knee, ankle]) {
        ctx.beginPath();
        ctx.arc(jx, jy, 0.035 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Abdomen with a pale cross, behind and above the head-chest.
  const abdomen = ctx.createRadialGradient(-0.08 * s, -0.42 * s, 0.03 * s, 0, -0.32 * s, 0.4 * s);
  abdomen.addColorStop(0, '#3a2a1e');
  abdomen.addColorStop(1, '#0c0806');
  ctx.fillStyle = abdomen;
  ctx.beginPath();
  ctx.ellipse(0, -0.32 * s, 0.32 * s, 0.36 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 0.015 * s;
  ctx.stroke();
  ctx.fillStyle = 'rgba(190,170,130,0.55)';
  ctx.fillRect(-0.025 * s, -0.6 * s, 0.05 * s, 0.38 * s);
  ctx.fillRect(-0.15 * s, -0.45 * s, 0.3 * s, 0.05 * s);

  const head = ctx.createRadialGradient(-0.05 * s, -0.03 * s, 0.02 * s, 0, 0.02 * s, 0.22 * s);
  head.addColorStop(0, '#2e2018');
  head.addColorStop(1, '#0a0705');
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.ellipse(0, 0.02 * s, 0.2 * s, 0.17 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Fangs and feelers.
  ctx.fillStyle = '#050302';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 0.07 * s, 0.13 * s);
    ctx.lineTo(side * 0.02 * s, 0.13 * s);
    ctx.lineTo(side * 0.03 * s, 0.3 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#120c08';
    ctx.lineWidth = 0.03 * s;
    ctx.beginPath();
    ctx.moveTo(side * 0.12 * s, 0.1 * s);
    ctx.lineTo(side * 0.2 * s, 0.2 * s);
    ctx.lineTo(side * 0.16 * s, 0.3 * s);
    ctx.stroke();
  }

  // Eight amber eyes.
  ctx.save();
  ctx.shadowColor = '#ff9a20';
  ctx.shadowBlur = 0.05 * s;
  ctx.fillStyle = '#ffb030';
  const eyes: [number, number, number][] = [
    [0.05, 0.02, 0.035], [-0.05, 0.02, 0.035], [0.035, -0.05, 0.022], [-0.035, -0.05, 0.022],
    [0.11, -0.02, 0.018], [-0.11, -0.02, 0.018], [0.14, 0.04, 0.014], [-0.14, 0.04, 0.014],
  ];
  for (const [ex, ey, er] of eyes) {
    ctx.beginPath();
    ctx.arc(ex * s, ey * s, er * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

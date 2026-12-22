// The game's name as it is printed on the box, and as it stands on the title screen: heavy slab
// letters in cream with a gold edge, and a coin in the place of the O.
const DISPLAY = '"Alfa Slab One", Georgia, serif';

const NAME = 'BANKROLL';

/** Draws the name centred at (cx, cy), `w` wide. Returns its height. */
export function drawLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, o: { edge?: string; face?: [string, string]; shadow?: string; tilt?: number } = {}): number {
  const letters = [...NAME];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(o.tilt ?? 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `400 100px ${DISPLAY}`;
  const gap = 3;
  const coin = 76;
  const widths = letters.map((c) => (c === 'O' ? coin + 4 : ctx.measureText(c).width));
  const total = widths.reduce((a, b) => a + b, 0) + gap * (letters.length - 1);
  const s = w / total;
  ctx.scale(s, s);
  const cap = 72;
  ctx.translate(-total / 2, cap / 2);
  ctx.lineJoin = 'round';
  const each = (fn: (c: string, x: number, w: number) => void) => {
    let x = 0;
    letters.forEach((c, i) => {
      fn(c, x, widths[i]);
      x += widths[i] + gap;
    });
  };
  const disc = (x: number, r: number, dy = 0) => {
    ctx.beginPath();
    ctx.arc(x + 2 + coin / 2, -cap / 2 + dy, r, 0, Math.PI * 2);
  };
  // the side of the letters, going down
  ctx.fillStyle = ctx.strokeStyle = o.shadow ?? '#0d2a1b';
  ctx.lineWidth = 15;
  for (let d = 10; d >= 0; d -= 2)
    each((c, x) => {
      if (c === 'O') {
        disc(x, coin / 2 + 7, d);
        ctx.fill();
      } else ctx.strokeText(c, x, d);
    });
  // a gold edge
  const gold = ctx.createLinearGradient(0, -cap, 0, 6);
  gold.addColorStop(0, '#ffe9a4');
  gold.addColorStop(0.5, '#e2aa3c');
  gold.addColorStop(1, '#9c6516');
  ctx.strokeStyle = o.edge ?? gold;
  ctx.lineWidth = 7;
  each((c, x) => {
    if (c !== 'O') ctx.strokeText(c, x, 0);
  });
  const face = ctx.createLinearGradient(0, -cap, 0, 0);
  face.addColorStop(0, o.face?.[0] ?? '#fffdf4');
  face.addColorStop(1, o.face?.[1] ?? '#f3e2b8');
  ctx.fillStyle = face;
  each((c, x) => {
    if (c !== 'O') ctx.fillText(c, x, 0);
  });
  // the coin
  each((c, x) => {
    if (c !== 'O') return;
    const mx = x + 2 + coin / 2;
    const my = -cap / 2;
    ctx.fillStyle = gold;
    disc(x, coin / 2 + 3);
    ctx.fill();
    ctx.strokeStyle = '#8a5a14';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(mx + Math.cos(a) * (coin / 2 - 1), my + Math.sin(a) * (coin / 2 - 1));
      ctx.lineTo(mx + Math.cos(a) * (coin / 2 + 3), my + Math.sin(a) * (coin / 2 + 3));
      ctx.stroke();
    }
    const inner = ctx.createLinearGradient(mx - 30, my - 34, mx + 26, my + 34);
    inner.addColorStop(0, '#fff0b8');
    inner.addColorStop(0.45, '#f0bf50');
    inner.addColorStop(1, '#c98a28');
    ctx.fillStyle = inner;
    disc(x, coin / 2 - 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,72,10,0.75)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#7a4c0e';
    ctx.textAlign = 'center';
    ctx.font = `400 50px ${DISPLAY}`;
    ctx.fillText('B', mx, my + 18);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(mx - 15, my - 19, 11, 5, -0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `400 100px ${DISPLAY}`;
  });
  ctx.restore();
  return cap * s;
}

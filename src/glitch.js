// A fully deterministic, original checkout-flow illustration. A and B share
// every draw command except the brief, deliberately broken checkout state.
// Rendering depends only on (variant, seconds), so seeking never changes it.
const W = 1280;
const H = 720;
const INK = '#193039';
const MINT = '#27a98c';
const CORAL = '#ff6b55';

function rounded(ctx, x, y, w, h, r, fill, stroke, line = 1) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = line; ctx.stroke(); }
}

function label(ctx, value, x, y, size = 13, color = INK, weight = 500, align = 'left') {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${size}px Inter, Arial, sans-serif`;
  ctx.fillText(value, x, y);
}

function line(ctx, points, color, width = 2) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function dot(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function sparkle(ctx, x, y, size, color, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  line(ctx, [[-size, 0], [size, 0]], color, 1.3);
  line(ctx, [[0, -size], [0, size]], color, 1.3);
  ctx.restore();
}

function backdrop(ctx, t) {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#e5f2ee');
  bg.addColorStop(0.46, '#f3f2e9');
  bg.addColorStop(1, '#dcebe9');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Quiet print-like grid and offset arcs frame the central device.
  ctx.strokeStyle = 'rgba(37,99,93,.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 42) {
    ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 42) {
    ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(38,146,120,.11)';
  ctx.lineWidth = 2;
  for (let radius = 184; radius <= 540; radius += 54) {
    ctx.beginPath();
    ctx.arc(646, 359, radius, -0.64, 0.68);
    ctx.stroke();
  }
  const glow = ctx.createRadialGradient(657, 400, 10, 657, 400, 390);
  glow.addColorStop(0, 'rgba(109,211,180,.19)');
  glow.addColorStop(1, 'rgba(109,211,180,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(260, 0, 780, 720);

  // A small orbital system gives the static composition a gentle pulse.
  dot(ctx, 1054, 95, 47, '#c8e7dc');
  dot(ctx, 1054, 95, 29, '#e1f2e7');
  dot(ctx, 1054 + Math.cos(t * .8) * 17, 95 + Math.sin(t * .8) * 17, 9, '#86cbb2');
  sparkle(ctx, 238, 595, 14, '#9dcdbd', .35);
  sparkle(ctx, 1025, 594, 9, '#9dcdbd', -.25);
}

function leftEditorial(ctx) {
  rounded(ctx, 66, 65, 147, 28, 14, '#d8e9df');
  dot(ctx, 83, 79, 4, MINT);
  label(ctx, 'PRODUCT REVIEW', 94, 79, 11, '#37695d', 750);
  label(ctx, 'See the frame', 65, 221, 49, INK, 760);
  label(ctx, 'that changed.', 65, 281, 49, INK, 760);
  rounded(ctx, 67, 316, 153, 5, 3, MINT);
  label(ctx, 'Two recordings. One brief', 68, 374, 20, '#56716e', 450);
  label(ctx, 'checkout glitch.', 68, 403, 20, '#56716e', 450);
  rounded(ctx, 67, 513, 292, 82, 16, 'rgba(255,255,255,.72)', 'rgba(40,104,96,.13)');
  dot(ctx, 98, 543, 7, '#a4d6c2');
  label(ctx, 'A', 115, 543, 12, '#48645c', 750);
  label(ctx, 'Smooth checkout', 142, 543, 12, '#56716e', 520);
  dot(ctx, 98, 568, 7, CORAL);
  label(ctx, 'B', 115, 568, 12, '#48645c', 750);
  label(ctx, 'One hidden moment', 142, 568, 12, '#56716e', 520);
}

function rightEditorial(ctx, t) {
  label(ctx, 'CHECKOUT FLOW', 1014, 232, 11, '#4d746b', 760);
  label(ctx, '08.00 SEC', 1014, 259, 29, INK, 650);
  rounded(ctx, 1014, 283, 211, 5, 3, '#cbdcd4');
  rounded(ctx, 1014, 283, Math.max(3, Math.min(211, 211 * t / 8)), 5, 3, MINT);
  for (let i = 0; i <= 8; i += 2) {
    const x = 1014 + 211 * i / 8;
    line(ctx, [[x, 299], [x, 305]], '#9db9ae', 1.2);
    label(ctx, String(i).padStart(2, '0'), x, 322, 10, '#748c83', 600, 'center');
  }
  rounded(ctx, 1008, 392, 221, 94, 17, 'rgba(255,255,255,.64)', '#d0e1d8');
  rounded(ctx, 1028, 415, 33, 33, 10, '#dff2e7');
  line(ctx, [[1038, 431], [1045, 437], [1053, 426]], MINT, 2.5);
  label(ctx, 'Side by side', 1076, 423, 14, INK, 690);
  label(ctx, 'Same flow, exact time', 1076, 446, 11, '#759187', 480);
}

function lamp(ctx, x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-.035 + Math.sin(t * 1.6) * .012);
  // Hand-built illustration of a portable ambient lamp.
  const halo = ctx.createRadialGradient(0, -55, 5, 0, -50, 103);
  halo.addColorStop(0, '#ffeca270');
  halo.addColorStop(1, '#ffeca200');
  ctx.fillStyle = halo;
  ctx.fillRect(-115, -160, 230, 230);
  ctx.fillStyle = '#234b49';
  ctx.beginPath(); ctx.ellipse(0, 96, 50, 9, 0, 0, Math.PI * 2); ctx.fill();
  rounded(ctx, -24, 76, 48, 16, 6, '#406865');
  rounded(ctx, -10, -7, 20, 83, 8, '#779e90');
  const shade = ctx.createLinearGradient(-83, -70, 73, 17);
  shade.addColorStop(0, '#f4c87b');
  shade.addColorStop(.46, '#fff4bd');
  shade.addColorStop(1, '#db9e6c');
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.moveTo(-57, -61);
  ctx.bezierCurveTo(-50, -115, 52, -116, 57, -61);
  ctx.lineTo(77, 8);
  ctx.quadraticCurveTo(0, 29, -77, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#bd9069';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = '#fff9df';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-47, -42); ctx.quadraticCurveTo(-32, -85, -6, -88); ctx.stroke();
  ctx.restore();
}

function phone(ctx, t, broken) {
  const px = 429, py = 22, pw = 421, ph = 680;
  ctx.save();
  ctx.shadowColor = 'rgba(15,64,60,.18)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 23;
  rounded(ctx, px, py, pw, ph, 43, '#f9fbf8');
  ctx.restore();
  rounded(ctx, px, py, pw, ph, 43, '#f9fbf8', '#d6e2d9', 2);
  rounded(ctx, px + 11, py + 11, pw - 22, ph - 22, 34, '#fff');
  ctx.save();
  ctx.beginPath();
  rounded(ctx, px + 11, py + 11, pw - 22, ph - 22, 34);
  ctx.clip();
  // Top status and product navigation.
  rounded(ctx, 565, 38, 149, 25, 13, '#dce9e3');
  label(ctx, '9:41', 460, 53, 13, INK, 700);
  dot(ctx, 802, 53, 3.5, '#48645c'); dot(ctx, 815, 53, 3.5, '#48645c');
  rounded(ctx, 452, 79, 375, 45, 12, '#f4f7f3');
  label(ctx, '‹', 470, 101, 28, INK, 400);
  label(ctx, 'SUNDAY STUDIO', 639, 103, 13, INK, 800, 'center');
  dot(ctx, 802, 101, 9, '#d7e8dd'); dot(ctx, 805, 98, 2.5, MINT);

  // Large product image has paper texture, lighting and a gently moving lamp.
  const product = ctx.createLinearGradient(466, 140, 800, 402);
  product.addColorStop(0, '#d7e5d9');
  product.addColorStop(.52, '#e8e8d9');
  product.addColorStop(1, '#c7d9d1');
  rounded(ctx, 454, 137, 373, 266, 19, product);
  ctx.strokeStyle = '#adc6b6';
  ctx.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    const y = 180 + i * 23;
    line(ctx, [[454, y], [827, y]], 'rgba(117,147,120,.07)', 1);
  }
  dot(ctx, 529, 338, 42, '#d9e4d6');
  dot(ctx, 761, 197, 35, '#e8eee4');
  lamp(ctx, 642, 274, t);
  rounded(ctx, 472, 154, 79, 25, 13, 'rgba(255,255,255,.82)');
  label(ctx, 'NEW DROP', 512, 167, 10, '#4e7569', 740, 'center');
  rounded(ctx, 755, 154, 54, 25, 13, 'rgba(255,255,255,.82)');
  label(ctx, '♡  18', 782, 167, 10, '#57766c', 690, 'center');

  label(ctx, 'Luma table lamp', 454, 438, 25, INK, 740);
  label(ctx, 'Soft light for slow evenings', 454, 468, 13, '#7d9489', 450);
  label(ctx, '4.9  ·  128 reviews', 826, 465, 11, '#759387', 500, 'right');
  dot(ctx, 712, 437, 4, '#ecb756');
  label(ctx, '✦', 727, 437, 15, '#e5ae46', 500);
  label(ctx, '$' + (86 + Math.floor(t * 1.2)).toFixed(0) + '.00', 454, 510, 26, INK, 730);
  label(ctx, 'COLOR', 454, 548, 10, '#84978b', 760);
  dot(ctx, 469, 580, 13, '#debfa4');
  dot(ctx, 503, 580, 13, '#354e4e');
  dot(ctx, 537, 580, 13, '#d9d3bd');
  ctx.strokeStyle = '#285449'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(469, 580, 18, 0, Math.PI * 2); ctx.stroke();

  // Purchase action: intentional glitch covers content for exactly 0.4 s.
  rounded(ctx, 454, 618, 373, 63, 16, '#183e39');
  dot(ctx, 495, 649, 13, 'rgba(255,255,255,.13)');
  label(ctx, '＋', 495, 648, 20, '#fff', 450, 'center');
  label(ctx, 'Add to bag', 533, 649, 17, '#f5faf5', 680);
  label(ctx, '→', 794, 649, 22, '#f5faf5', 500, 'center');

  if (broken) {
    const flash = ctx.createLinearGradient(485, 482, 788, 662);
    flash.addColorStop(0, '#ff9d69');
    flash.addColorStop(1, CORAL);
    ctx.save();
    ctx.shadowColor = 'rgba(255,95,73,.42)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 8;
    rounded(ctx, 450, 480, 379, 204, 15, flash);
    ctx.restore();
    // Broken overlay masks price, choices and purchase button.
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 6; i++) {
      rounded(ctx, 477 + (i % 3) * 105, 517 + Math.floor(i / 3) * 74,
        72, 28, 5, 'rgba(255,255,255,.35)');
    }
    label(ctx, '!', 639, 573, 57, '#fff', 800, 'center');
    label(ctx, 'Something went wrong', 639, 619, 20, '#fff', 740, 'center');
  }
  ctx.restore();
  rounded(ctx, 581, 685, 117, 5, 3, '#becdc4');
}

/**
 * Draw an 8-second comparison demo into a 1280×720 canvas.
 * Only B differs, during [3.2, 3.6). The rest is pixel-identical to A.
 */
export function drawGlitch(ctx, variant, seconds) {
  const t = ((Number.isFinite(seconds) ? seconds : 0) % 8 + 8) % 8;
  const broken = variant === 'b' && t >= 3.2 && t < 3.6;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  backdrop(ctx, t);
  leftEditorial(ctx);
  rightEditorial(ctx, t);
  phone(ctx, t, broken);
  ctx.restore();
}

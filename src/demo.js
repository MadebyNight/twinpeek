// Original, self-contained illustration for Twinpeek's first-run experience.
// Every visible shape is drawn here. The two scenes use identical geometry.
const W = 1280;
const H = 720;
const TAU = Math.PI * 2;
const cache = new Map();

const themes = {
  a: {
    skyTop: '#b55351', skyMid: '#efa16d', skyBottom: '#ffdab0',
    horizon: '#f5ba8a', seaTop: '#967985', seaBottom: '#294960',
    distant: '#a67978', farCliff: '#785e68', midCliff: '#33495a',
    rock: '#273b47', rockLight: '#60707a', dark: '#172f3a',
    cloud: '#ffe1b9', cloudShade: '#d78379', foam: '#e5bfac',
    tower: '#f5e2c6', towerShade: '#a6a4a1', stripe: '#af675f',
    window: '#ffda91', roof: '#8e4d49', cottage: '#ead0ac',
    vegetation: '#2c5351', detail: '#e9ae88',
  },
  b: {
    skyTop: '#111e43', skyMid: '#30446b', skyBottom: '#8c7595',
    horizon: '#ac8c9a', seaTop: '#374c73', seaBottom: '#0f2c49',
    distant: '#56617e', farCliff: '#344667', midCliff: '#203c56',
    rock: '#142e43', rockLight: '#395877', dark: '#0b2638',
    cloud: '#7f8bac', cloudShade: '#3b4a70', foam: '#92a5bb',
    tower: '#c3c9c7', towerShade: '#657c91', stripe: '#7e697d',
    window: '#ffd390', roof: '#614f71', cottage: '#9fa8ac',
    vegetation: '#1b4854', detail: '#d6a38e',
  },
};

function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function path(ctx, points, color) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function line(ctx, points, color, width = 1, alpha = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function ellipse(ctx, x, y, rx, ry, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function roundedRect(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function drawCloud(ctx, x, y, scale, p) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ellipse(ctx, 45, 20, 86, 17, p.cloudShade, .26);
  ellipse(ctx, -43, 6, 43, 17, p.cloud, .32);
  ellipse(ctx, 6, -2, 58, 26, p.cloud, .42);
  ellipse(ctx, 55, 5, 40, 18, p.cloud, .36);
  ellipse(ctx, -3, 18, 116, 9, p.cloudShade, .26);
  line(ctx, [[-97, 17], [55, 17]], p.cloud, 2, .25);
  ctx.restore();
}

function drawBackground(ctx, variant, p) {
  let g = ctx.createLinearGradient(0, 0, 0, 440);
  g.addColorStop(0, p.skyTop);
  g.addColorStop(.56, p.skyMid);
  g.addColorStop(1, p.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (variant === 'a') {
    g = ctx.createRadialGradient(332, 264, 14, 332, 264, 253);
    g.addColorStop(0, 'rgba(255,238,181,.48)');
    g.addColorStop(1, 'rgba(255,238,181,0)');
    ctx.fillStyle = g;
    ctx.fillRect(80, 20, 530, 480);
    ellipse(ctx, 332, 272, 74, 74, '#fff0bb', .22);
    ellipse(ctx, 332, 272, 53, 53, '#ffebad');
    ellipse(ctx, 332, 272, 43, 43, '#fff4c6', .65);
  } else {
    const stars = rng(201271);
    for (let i = 0; i < 138; i++) {
      const x = 36 + stars() * 1210;
      const y = 22 + stars() * 334;
      const size = i % 14 === 0 ? 2.1 : .5 + stars() * 1.2;
      ellipse(ctx, x, y, size, size, '#f9e6d7', .25 + stars() * .56);
      if (i % 31 === 0) {
        line(ctx, [[x - 5, y], [x + 5, y]], '#fff5d8', .7, .48);
        line(ctx, [[x, y - 5], [x, y + 5]], '#fff5d8', .7, .48);
      }
    }
    g = ctx.createRadialGradient(1041, 252, 4, 1041, 252, 175);
    g.addColorStop(0, 'rgba(226,226,224,.25)');
    g.addColorStop(1, 'rgba(226,226,224,0)');
    ctx.fillStyle = g;
    ctx.fillRect(855, 75, 375, 360);
    ellipse(ctx, 1041, 252, 52, 52, '#f3e8d7');
    ellipse(ctx, 1029, 241, 6, 4, '#cecbd1', .35);
    ellipse(ctx, 1053, 270, 9, 5, '#c8c7cf', .25);
  }

  drawCloud(ctx, 98, 126, 1.65, p);
  drawCloud(ctx, 513, 192, .78, p);
  drawCloud(ctx, 1055, 121, 1.24, p);
  drawCloud(ctx, 879, 219, .68, p);
  line(ctx, [[0, 368], [1280, 368]], p.cloud, 1.2, .48);

  // Sparse birds are deliberate accents, with the same silhouettes at both times.
  for (const [x, y, size] of [[145, 263, 16], [169, 254, 10], [508, 300, 11], [526, 293, 7]]) {
    ctx.beginPath();
    ctx.moveTo(x - size, y - 2);
    ctx.quadraticCurveTo(x - size * .4, y - size * .55, x, y + 1);
    ctx.quadraticCurveTo(x + size * .4, y - size * .5, x + size, y - 3);
    ctx.strokeStyle = p.dark;
    ctx.globalAlpha = .56;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function drawLandAndSea(ctx, variant, p) {
  // Distant islands keep the composition anchored on the horizon.
  path(ctx, [[0, 365], [0, 342], [68, 319], [113, 324], [157, 348], [232, 356], [310, 361], [370, 365]], p.distant);
  path(ctx, [[942, 365], [1030, 351], [1095, 326], [1162, 325], [1212, 342], [1280, 333], [1280, 375]], p.distant);
  line(ctx, [[10, 347], [65, 328], [120, 333]], p.cloud, 2, .28);
  line(ctx, [[1040, 351], [1094, 335], [1157, 334]], p.cloud, 2, .24);

  let g = ctx.createLinearGradient(0, 365, 0, H);
  g.addColorStop(0, p.seaTop);
  g.addColorStop(1, p.seaBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 365, W, H - 365);

  // Celestial reflection has alternating streaks instead of a blurred stripe.
  const lightX = variant === 'a' ? 334 : 1041;
  const random = rng(74);
  for (let i = 0; i < 76; i++) {
    const y = 374 + i * 4.4;
    const drift = (random() - .5) * (15 + (y - 365) * .37);
    const width = (8 + random() * 22) * (1 + (y - 365) / 550);
    roundedRect(ctx, lightX + drift - width / 2, y, width, .8 + random() * 1.4, 1.5, variant === 'a' ? 'rgba(255,219,165,.48)' : 'rgba(220,214,210,.25)');
  }
  const streaks = rng(2027);
  for (let i = 0; i < 188; i++) {
    const y = 375 + streaks() * 340;
    const x = streaks() * W;
    const width = 7 + streaks() * (y - 340) * .15;
    line(ctx, [[x, y], [x + width, y - streaks() * 1.7]], p.foam, .7 + streaks(), .10 + streaks() * .2);
  }

  // Far cliffs, stair-stepping into the central cove.
  path(ctx, [[0, 418], [19, 389], [49, 386], [76, 405], [102, 406], [136, 428], [194, 438], [233, 464], [266, 476], [0, 478]], p.farCliff);
  path(ctx, [[1280, 388], [1214, 382], [1170, 407], [1116, 414], [1072, 431], [1027, 450], [966, 465], [900, 490], [1280, 502]], p.farCliff);
  path(ctx, [[0, 449], [47, 430], [96, 444], [126, 457], [170, 465], [202, 479], [255, 497], [0, 540]], p.midCliff);
  path(ctx, [[1280, 431], [1249, 420], [1210, 440], [1166, 447], [1112, 467], [1050, 489], [1001, 510], [941, 517], [1280, 556]], p.midCliff);

  // The basalt headland forms the stage for the lighthouse and cottages.
  path(ctx, [[638, 472], [663, 451], [694, 437], [723, 410], [759, 416], [783, 402], [829, 414], [862, 424], [889, 449], [930, 457], [962, 481], [1020, 488], [1084, 507], [1188, 542], [1246, 584], [1280, 598], [1280, 720], [583, 720], [592, 568], [611, 527]], p.rock);
  path(ctx, [[638, 472], [697, 442], [755, 418], [781, 409], [830, 423], [862, 431], [923, 463], [979, 483], [1050, 502], [940, 501], [905, 478], [864, 467], [826, 451], [770, 454], [723, 471], [687, 488]], p.rockLight);
  path(ctx, [[826, 450], [865, 467], [904, 476], [930, 503], [919, 537], [893, 585], [873, 625], [857, 720], [721, 720], [745, 645], [778, 563]], p.dark);
  path(ctx, [[642, 477], [690, 488], [734, 473], [769, 454], [758, 496], [716, 545], [685, 592], [656, 695], [583, 720], [591, 565]], p.midCliff);
  path(ctx, [[935, 500], [1001, 484], [1071, 511], [1118, 532], [1160, 548], [1140, 576], [1113, 584], [1031, 560], [981, 555]], p.midCliff);

  const rockLines = [
    [[676, 496], [691, 516], [672, 543]], [[719, 491], [700, 524], [688, 557]],
    [[771, 478], [747, 537], [723, 566]], [[823, 466], [817, 499], [789, 535]],
    [[883, 478], [900, 500], [885, 544]], [[960, 516], [1001, 535], [1007, 564]],
    [[1050, 526], [1084, 547], [1062, 564]], [[758, 560], [735, 604], [707, 622]],
    [[807, 555], [796, 604], [782, 631]], [[943, 600], [985, 619], [1003, 641]],
  ];
  rockLines.forEach((points, i) => line(ctx, points, i % 2 ? p.detail : p.rockLight, i % 3 === 0 ? 3 : 2, i % 2 ? .25 : .4));

  // Headland rim catches the last daylight or moonlight.
  line(ctx, [[634, 476], [694, 445], [724, 418], [758, 422], [782, 407], [833, 422], [863, 430], [926, 461]], p.foam, 2, .43);
  line(ctx, [[929, 462], [962, 484], [1017, 490], [1086, 509], [1185, 544]], p.foam, 1.6, .32);
}

function drawBuildings(ctx, p) {
  // Tiny cottage makes the height of the lighthouse legible.
  path(ctx, [[665, 448], [665, 425], [701, 424], [701, 451]], p.cottage);
  path(ctx, [[659, 427], [683, 409], [708, 427], [704, 433], [682, 419], [662, 435]], p.roof);
  roundedRect(ctx, 679, 435, 10, 14, 3, p.window);
  line(ctx, [[674, 449], [699, 449]], p.dark, 2, .55);
  path(ctx, [[705, 458], [705, 438], [728, 436], [735, 461]], p.cottage);
  path(ctx, [[700, 439], [714, 426], [733, 438], [735, 443]], p.roof);
  roundedRect(ctx, 716, 442, 8, 10, 3, p.window);
  line(ctx, [[727, 442], [728, 430]], p.dark, 2, .7);

  // Lighthouse dimensions are shared between variants and preserve perfect alignment.
  ellipse(ctx, 792, 423, 80, 12, p.dark, .37);
  path(ctx, [[756, 415], [766, 266], [817, 266], [831, 416], [809, 427], [778, 427]], p.towerShade);
  path(ctx, [[762, 411], [771, 267], [802, 267], [817, 417], [793, 424]], p.tower);
  // Wide painted bands follow the tapered profile.
  path(ctx, [[764, 372], [821, 372], [824, 389], [762, 389]], p.stripe);
  path(ctx, [[768, 316], [814, 316], [817, 331], [766, 331]], p.stripe);
  line(ctx, [[771, 274], [764, 406]], '#fff8e7', 3, .27);
  line(ctx, [[805, 269], [821, 409]], p.dark, 2, .25);
  roundedRect(ctx, 783, 345, 15, 27, [8, 8, 2, 2], p.dark);
  roundedRect(ctx, 787, 350, 7, 15, 3, p.window);
  roundedRect(ctx, 784, 287, 13, 17, 6, p.dark);
  roundedRect(ctx, 788, 291, 5, 8, 2, p.window);
  roundedRect(ctx, 782, 393, 17, 30, [8, 8, 1, 1], p.dark);
  roundedRect(ctx, 789, 396, 4, 21, 1, p.window);

  // Lantern room and copper roof.
  path(ctx, [[760, 269], [823, 269], [819, 278], [764, 278]], p.dark);
  path(ctx, [[769, 269], [772, 240], [813, 240], [815, 269]], p.dark);
  path(ctx, [[773, 266], [775, 243], [807, 243], [809, 266]], p.window);
  path(ctx, [[771, 242], [789, 226], [812, 241]], p.roof);
  path(ctx, [[767, 244], [791, 220], [816, 244]], p.dark);
  line(ctx, [[768, 246], [816, 246]], p.foam, 2, .45);
  line(ctx, [[784, 240], [784, 268]], p.dark, 3, .8);
  line(ctx, [[799, 240], [799, 268]], p.dark, 3, .8);
  line(ctx, [[791, 218], [791, 207]], p.dark, 3);
  ellipse(ctx, 791, 205, 3.5, 3.5, p.dark);
  line(ctx, [[760, 267], [826, 267]], p.dark, 6);
  line(ctx, [[757, 274], [826, 274]], p.foam, 1, .75);
  for (const x of [762, 774, 786, 798, 810, 822]) line(ctx, [[x, 270], [x, 280]], p.dark, 1.8, .8);
  line(ctx, [[752, 412], [835, 412]], p.dark, 5, .85);

  // Faint stone retaining wall curves toward the path.
  line(ctx, [[683, 458], [719, 469], [749, 475]], p.foam, 2, .35);
  line(ctx, [[834, 428], [874, 452], [911, 474]], p.foam, 2, .35);
}

function drawForeground(ctx, p) {
  // Hand-drawn weeds and coastal flowers. Same seed keeps each version aligned.
  const random = rng(9712);
  for (let i = 0; i < 164; i++) {
    const x = 606 + random() * 674;
    const y = 445 + random() * 282;
    if (x < 714 && y < 497) continue;
    if (x > 900 && y < 499) continue;
    const size = 4 + random() * 15;
    line(ctx, [[x, y], [x - size * .36, y - size]], p.vegetation, 1.3 + random(), .35 + random() * .42);
    if (i % 5 === 0) ellipse(ctx, x - size * .36, y - size, 1.5 + random(), 1.5 + random(), p.detail, .65);
  }
  path(ctx, [[0, 710], [0, 667], [39, 647], [75, 661], [96, 647], [142, 672], [182, 664], [211, 686], [263, 683], [305, 705], [332, 720]], p.dark);
  const tufts = rng(421);
  for (let i = 0; i < 34; i++) {
    const x = tufts() * 320;
    const y = 663 + x * .12 + tufts() * 35;
    const height = 4 + tufts() * 13;
    line(ctx, [[x, y], [x - 4, y - height], [x - 8, y - height * 1.2]], p.vegetation, 1.7, .5);
    line(ctx, [[x, y], [x + 2, y - height * .8]], p.vegetation, 1.5, .6);
  }
  // A little foam around the rocks sells the perspective.
  for (const [x, y, w] of [[576, 584, 76], [610, 637, 64], [648, 669, 61], [976, 646, 74], [1098, 606, 85], [1199, 624, 50]]) {
    line(ctx, [[x, y], [x + w * .35, y - 2], [x + w, y]], p.foam, 1.5, .38);
  }
}

function createLayer(variant) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const p = themes[variant];
  drawBackground(ctx, variant, p);
  drawLandAndSea(ctx, variant, p);
  drawBuildings(ctx, p);
  drawForeground(ctx, p);
  return canvas;
}

function drawMotion(ctx, variant, seconds) {
  const p = themes[variant];
  const phase = ((seconds % 8) + 8) % 8 / 8 * TAU;

  // A revolving beacon and a few glints make both scenes feel alive.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const center = { x: 790, y: 253 };
  const angle = -.17 + Math.sin(phase) * .24;
  const reach = variant === 'b' ? 337 : 235;
  const beam = ctx.createLinearGradient(center.x, center.y, center.x - reach, center.y + angle * reach);
  beam.addColorStop(0, variant === 'b' ? 'rgba(255,221,147,.26)' : 'rgba(255,237,177,.15)');
  beam.addColorStop(1, 'rgba(255,224,171,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(center.x, center.y);
  ctx.lineTo(center.x - reach, center.y - 38 + angle * reach);
  ctx.lineTo(center.x - reach, center.y + 52 + angle * reach);
  ctx.closePath();
  ctx.fill();
  const halo = ctx.createRadialGradient(790, 252, 0, 790, 252, variant === 'b' ? 80 : 52);
  halo.addColorStop(0, variant === 'b' ? 'rgba(255,228,165,.4)' : 'rgba(255,242,195,.26)');
  halo.addColorStop(1, 'rgba(255,228,165,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(700, 165, 180, 180);
  ctx.restore();

  const random = rng(219);
  for (let i = 0; i < 32; i++) {
    const x = 10 + random() * 1250;
    const y = 375 + random() * 317;
    const fade = Math.max(0, Math.sin(phase + i * 2.39)) ** 2;
    const width = 5 + random() * 13;
    line(ctx, [[x, y], [x + width, y]], p.foam, .8, fade * .42);
  }
}

/** Draws the original Twinpeek demo at an arbitrary timestamp, including export seeks. */
export function drawDemo(ctx, variant = 'a', seconds = 0) {
  const scene = variant === 'b' ? 'b' : 'a';
  if (!cache.has(scene)) cache.set(scene, createLayer(scene));
  ctx.save();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.scale(ctx.canvas.width / W, ctx.canvas.height / H);
  ctx.drawImage(cache.get(scene), 0, 0);
  drawMotion(ctx, scene, Number.isFinite(seconds) ? seconds : 0);
  ctx.restore();
}

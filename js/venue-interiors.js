// =============================================================================
// site/js/venue-interiors.js
// Full AAA Walk-In 3D Interiors for ALL 6 Phoenix Venues (7 Distinct Spaces)
// Three.js 0.170.0 ESM · 100% Procedural PBR + CanvasTextures · Zero PII
//
// Exports:
//   createVenueInteriors(THREE, anchors) -> {
//     group,
//     colliders,
//     interactables,
//     getInteractiveMeshes(),
//     triggerAction(actionId, state),
//     triggerInteract(actionId, state),
//     triggerInteractable(actionId, state),
//     update(dt, playerPos, state),
//     getState(),
//     dispose()
//   }
//
// Venues Mounted Flush to venues-3d.js `venueInteriorAnchors`:
//   1. Sonesta Select Phoenix Camelback (`anchors.sonesta`) — Lobby + Commons Bar + Pool Courtyard
//   2. Holiday Inn Express Airport North (`anchors.hie`) — Formula Blue Lobby + Express Start Breakfast
//   3. Phoenix Convention Center North (`anchors.pcc`) — Sunlit Atrium + Clear-Bag + AmFest Check-In + Main Hall
//   4. Central Station Garage (`anchors.garage`) — 8'2" Polk Ramp + Animated QR Gate Arm + The Maeve Glass Lobby
//   5. Downtown Nightlife (`anchors.cornish` & `anchors.valleybar`) — Cornish Pasty Brick Pub + Valley Bar Speakeasy
//   6. Fuentes Rally III (`anchors.rally`) — Obsidian/Crimson VIP Vestibule + AddToWallet Pedestal + Main Stage
// =============================================================================

// -----------------------------------------------------------------------------
// 1. DEFAULT FALLBACK ANCHORS (Overridden 100% by venues.venueInteriorAnchors)
// -----------------------------------------------------------------------------
const DEFAULT_HUB = { x: 4720, y: 14.0, z: -90 };

const DEFAULT_ANCHORS = {
  sonesta: {
    x: DEFAULT_HUB.x + 58.0,
    y: DEFAULT_HUB.y + 0.24,
    z: DEFAULT_HUB.z - 142.6,
    rotY: 0,
    width: 13.6,
    depth: 9.6,
    ceilingY: 4.3,
    height: 4.3,
    doorWidth: 5.2,
    courtyardDoorWest: true,
  },
  hie: {
    x: DEFAULT_HUB.x + 145.2,
    y: DEFAULT_HUB.y + 0.24,
    z: DEFAULT_HUB.z + 8.0,
    rotY: -Math.PI * 0.5,
    width: 17.6,
    depth: 9.6,
    ceilingY: 4.3,
    height: 4.3,
    doorWidth: 5.4,
  },
  pcc: {
    x: DEFAULT_HUB.x + 26.0,
    y: DEFAULT_HUB.y + 0.24,
    z: DEFAULT_HUB.z - 19.0,
    rotY: 0,
    width: 19.2,
    depth: 12.4,
    ceilingY: 7.0,
    height: 7.0,
    doorWidth: 10.4,
  },
  garage: {
    x: DEFAULT_HUB.x - 23.0,
    y: DEFAULT_HUB.y + 0.02,
    z: DEFAULT_HUB.z - 38.0,
    rotY: Math.PI,
    width: 15.6,
    depth: 14.4,
    ceilingY: 4.3,
    height: 4.3,
    doorWidth: 10.0,
  },
  cornish: {
    x: DEFAULT_HUB.x - 20.8,
    y: DEFAULT_HUB.y + 0.24,
    z: DEFAULT_HUB.z + 19.1,
    rotY: Math.PI,
    width: 8.4,
    depth: 8.0,
    ceilingY: 4.0,
    height: 4.0,
    doorWidth: 4.0,
  },
  valleybar: {
    x: DEFAULT_HUB.x - 11.4,
    y: DEFAULT_HUB.y + 0.24,
    z: DEFAULT_HUB.z + 19.1,
    rotY: Math.PI,
    width: 8.4,
    depth: 8.0,
    ceilingY: 4.0,
    height: 4.0,
    doorWidth: 4.0,
  },
  rally: {
    x: DEFAULT_HUB.x + 110.0,
    y: DEFAULT_HUB.y + 0.24,
    z: DEFAULT_HUB.z + 122.2,
    rotY: Math.PI,
    width: 22.0,
    depth: 13.6,
    ceilingY: 8.8,
    height: 8.8,
    doorWidth: 8.8,
  },
};

// -----------------------------------------------------------------------------
// 2. DETERMINISTIC RNG, CANVAS & PROCEDURAL PBR TEXTURE ENGINE
// -----------------------------------------------------------------------------
function createRng(seed = 20261219) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  // Headless Node fallback with no-op 2D context so Three.js verification runs identically
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'top',
    shadowColor: 'transparent',
    shadowBlur: 0,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fillText: noop,
    strokeText: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    clip: noop,
    setLineDash: noop,
    measureText: (s) => ({ width: String(s || '').length * 10 }),
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
  };
  return {
    width: w,
    height: h,
    getContext: () => ctx,
  };
}

function finalizeTex(THREE, canvas, { repeatX = 1, repeatY = 1, srgb = true, tracker = null } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  if (srgb && THREE.SRGBColorSpace) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  if (tracker) tracker.push(tex);
  return tex;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function makeTileFloorTexture(THREE, tracker, {
  base = '#d9c8ae',
  grout = '#9c8a72',
  tiles = 4,
  speckle = true,
  veinColor = 'rgba(135, 108, 76, 0.14)',
  seed = 101,
  repeatX = 4,
  repeatY = 4,
} = {}) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);

  const step = s / tiles;
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const shade = (rng() - 0.5) * 14;
      ctx.fillStyle = shade >= 0
        ? `rgba(255,250,240,${(shade / 255).toFixed(3)})`
        : `rgba(30,22,14,${(-shade / 255).toFixed(3)})`;
      ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }

  if (veinColor) {
    ctx.strokeStyle = veinColor;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      let vx = rng() * s;
      let vy = rng() * s;
      ctx.moveTo(vx, vy);
      for (let k = 0; k < 4; k++) {
        vx += (rng() - 0.5) * 90;
        vy += (rng() - 0.5) * 44;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }
  }

  if (speckle) {
    for (let i = 0; i < 1400; i++) {
      const bright = rng() > 0.48;
      ctx.fillStyle = bright ? 'rgba(255,252,245,0.12)' : 'rgba(28,24,20,0.11)';
      const sz = 1.5 + rng() * 3.0;
      ctx.fillRect(rng() * s, rng() * s, sz, sz);
    }
  }

  ctx.strokeStyle = grout;
  ctx.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    const pos = Math.round(i * step);
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(s, pos);
    ctx.stroke();
  }

  return finalizeTex(THREE, c, { repeatX, repeatY, tracker });
}

function makeTerrazzoTexture(THREE, tracker, {
  base = '#ded8cc',
  chips = ['#9b7d5e', '#c68a4d', '#54737e', '#f5f1e6', '#3d464d'],
  repeatX = 5,
  repeatY = 4,
  seed = 303,
} = {}) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);

  // Subtle brass divider grid
  ctx.strokeStyle = 'rgba(176, 134, 68, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, s - 4, s - 4);
  ctx.beginPath();
  ctx.moveTo(s * 0.5, 0);
  ctx.lineTo(s * 0.5, s);
  ctx.moveTo(0, s * 0.5);
  ctx.lineTo(s, s * 0.5);
  ctx.stroke();

  // Flowing Sonoran terrazzo chips
  for (let i = 0; i < 1900; i++) {
    ctx.fillStyle = chips[Math.floor(rng() * chips.length)];
    ctx.globalAlpha = 0.25 + rng() * 0.45;
    const x = rng() * s;
    const y = rng() * s;
    const r = 1.8 + rng() * 5.2;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.45 + rng() * 0.65), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  return finalizeTex(THREE, c, { repeatX, repeatY, tracker });
}

function makeWoodTexture(THREE, tracker, {
  base = '#5b3922',
  grain = '#3b2212',
  highlight = '#7b5134',
  planks = 6,
  repeatX = 2,
  repeatY = 2,
  seed = 202,
} = {}) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);

  const pw = s / planks;
  for (let i = 0; i < planks; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,220,180,0.06)' : 'rgba(12,6,2,0.08)';
    ctx.fillRect(i * pw, 0, pw, s);
    ctx.strokeStyle = grain;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(i * pw, 0);
    ctx.lineTo(i * pw, s);
    ctx.stroke();
  }

  for (let i = 0; i < 160; i++) {
    ctx.strokeStyle = i % 3 === 0 ? highlight : grain;
    ctx.globalAlpha = 0.14 + rng() * 0.16;
    ctx.lineWidth = 1 + rng() * 2.2;
    const x = rng() * s;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + (rng() - 0.5) * 14, s * 0.5, x + (rng() - 0.5) * 10, s);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  return finalizeTex(THREE, c, { repeatX, repeatY, tracker });
}

function makeBrickTexture(THREE, tracker, {
  mortar = '#3c312b',
  bricks = ['#7d3a2c', '#692f24', '#8e4533', '#5a2820', '#964e38'],
  repeatX = 4,
  repeatY = 2,
  seed = 505,
} = {}) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, s, s);

  const rows = 12;
  const cols = 6;
  const rh = s / rows;
  const cw = s / cols;

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const bx = col * cw + off + 3;
      const by = r * rh + 3;
      ctx.fillStyle = bricks[Math.floor(rng() * bricks.length)];
      ctx.fillRect(bx, by, cw - 6, rh - 6);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(bx, by + rh - 11, cw - 6, 5);
    }
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,220,190,0.05)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(rng() * s, rng() * s, 3, 2);
  }

  return finalizeTex(THREE, c, { repeatX, repeatY, tracker });
}

function makeSandstoneTexture(THREE, tracker, { repeatX = 4, repeatY = 2 } = {}) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const rng = createRng(607);

  ctx.fillStyle = '#c89b6e';
  ctx.fillRect(0, 0, s, s);

  const bands = ['#b78455', '#d5ad82', '#a87448', '#cfa376', '#9e683d'];
  let y = 0;
  while (y < s) {
    const h = 10 + rng() * 28;
    ctx.fillStyle = bands[Math.floor(rng() * bands.length)];
    ctx.globalAlpha = 0.65;
    ctx.fillRect(0, y, s, h);
    ctx.fillStyle = 'rgba(55, 32, 16, 0.25)';
    ctx.fillRect(0, y + h - 2, s, 2);
    y += h;
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,240,220,0.06)' : 'rgba(40,20,8,0.08)';
    ctx.fillRect(rng() * s, rng() * s, 4, 2);
  }
  return finalizeTex(THREE, c, { repeatX, repeatY, tracker });
}

function makeBasaltFloorTexture(THREE, tracker, { repeatX = 4, repeatY = 4 } = {}) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const rng = createRng(909);

  ctx.fillStyle = '#111216';
  ctx.fillRect(0, 0, s, s);

  const tiles = 4;
  const step = s / tiles;
  for (let x = 0; x < tiles; x++) {
    for (let y = 0; y < tiles; y++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(34,36,44,0.35)' : 'rgba(8,8,12,0.35)';
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }
  for (let i = 0; i < 1000; i++) {
    ctx.fillStyle = rng() > 0.85 ? 'rgba(200,32,36,0.06)' : 'rgba(255,255,255,0.03)';
    ctx.fillRect(rng() * s, rng() * s, 3, 2);
  }
  ctx.strokeStyle = '#1f2128';
  ctx.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, s);
    ctx.moveTo(0, p);
    ctx.lineTo(s, p);
    ctx.stroke();
  }
  return finalizeTex(THREE, c, { repeatX, repeatY, tracker });
}

function makeGarageDeckTexture(THREE, tracker) {
  const w = 1024;
  const h = 1024;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rng = createRng(411);

  // Brushed architectural concrete deck
  ctx.fillStyle = '#4f535a';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 2800; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.065)';
    ctx.fillRect(rng() * w, rng() * h, 4, 2);
  }

  // Expansion joint grid
  ctx.strokeStyle = 'rgba(28,30,34,0.45)';
  ctx.lineWidth = 3;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo((w / 4) * i, 0);
    ctx.lineTo((w / 4) * i, h);
    ctx.moveTo(0, (h / 4) * i);
    ctx.lineTo(w, (h / 4) * i);
    ctx.stroke();
  }

  // Crisp bright parking stall lines & entry lane striping
  ctx.fillStyle = '#e7edf2';
  // Left/right drive lane border stripes
  ctx.fillRect(92, 24, 14, h - 48);
  ctx.fillRect(w - 106, 24, 14, h - 48);

  // Reserved stall boxes on rear-right & center-left
  ctx.strokeStyle = '#1ee68a';
  ctx.lineWidth = 10;
  ctx.strokeRect(130, 80, 290, 410);
  ctx.strokeRect(w - 420, 80, 290, 410);

  // Emerald chevrons guiding forward into the ramp
  ctx.strokeStyle = 'rgba(30, 230, 138, 0.78)';
  ctx.lineWidth = 16;
  for (let cy = 620; cy <= 860; cy += 110) {
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 88, cy + 44);
    ctx.lineTo(w * 0.5, cy);
    ctx.lineTo(w * 0.5 + 88, cy + 44);
    ctx.stroke();
  }

  // Painted floor text: BOOKED THU-SUN 4x24 HR
  ctx.save();
  ctx.translate(w * 0.5, 310);
  ctx.font = '800 44px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#1ee68a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BOOKED: THU–SUN 4×24 HR', 0, -24);
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillStyle = '#f2f6fa';
  ctx.fillText('CENTRAL STATION · 8\'2" CLEAR', 0, 28);
  ctx.restore();

  return finalizeTex(THREE, c, { repeatX: 1, repeatY: 1, tracker });
}

function makeHazardStripeTexture(THREE, tracker, {
  colorA = '#d91e28',
  colorB = '#f7f7f5',
  repeatX = 4,
  repeatY = 1,
} = {}) {
  const s = 256;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = colorB;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = colorA;
  for (let x = -s; x < s * 2; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x + 32 - s * 0.4, s);
    ctx.lineTo(x - s * 0.4, s);
    ctx.closePath();
    ctx.fill();
  }
  return finalizeTex(THREE, c, { repeatX, repeatY, tracker });
}

function makeSignTexture(THREE, tracker, {
  width = 1024,
  height = 384,
  bg = '#11161f',
  bg2 = null,
  border = '#e5a23e',
  borderWidth = 10,
  topBarColor = null,
  topBarH = 18,
  lines = [],
  glow = false,
} = {}) {
  const c = makeCanvas(width, height);
  const ctx = c.getContext('2d');

  if (bg2) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, bg);
    grad.addColorStop(1, bg2);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = bg;
  }
  ctx.fillRect(0, 0, width, height);

  if (topBarColor) {
    ctx.fillStyle = topBarColor;
    ctx.fillRect(0, 0, width, topBarH);
  }

  if (border && borderWidth > 0) {
    ctx.strokeStyle = border;
    ctx.lineWidth = borderWidth;
    ctx.strokeRect(borderWidth * 0.5, borderWidth * 0.5, width - borderWidth, height - borderWidth);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    ctx.font = ln.font || '800 48px "Space Grotesk", sans-serif';
    ctx.fillStyle = ln.color || '#ffffff';
    if (glow || ln.glow) {
      ctx.shadowColor = ln.glowColor || ln.color || '#ffffff';
      ctx.shadowBlur = ln.glowBlur || 16;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.fillText(ln.text, width * (ln.x ?? 0.5), height * (ln.y ?? 0.5));
  }
  ctx.shadowBlur = 0;

  return finalizeTex(THREE, c, { tracker });
}

function makeBacklitBarTexture(THREE, tracker, { warm = true } = {}) {
  const w = 512;
  const h = 384;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rng = createRng(warm ? 711 : 733);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, warm ? '#2c190d' : '#1b1310');
  grad.addColorStop(0.5, warm ? '#522c13' : '#3a1f14');
  grad.addColorStop(1, warm ? '#23130a' : '#140c0a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const bottlePalette = warm
    ? ['#e7a343', '#c65c29', '#389962', '#d7d1c3', '#9d2d22', '#266a9c', '#f2cf7c']
    : ['#d98f32', '#b83c24', '#2e7d53', '#8b5399', '#e8d49c', '#4576a8'];

  for (let shelf = 0; shelf < 3; shelf++) {
    const sy = 96 + shelf * 102;
    // Warm LED shelf backlight glow
    const glow = ctx.createLinearGradient(0, sy - 76, 0, sy);
    glow.addColorStop(0, 'rgba(255, 194, 108, 0.04)');
    glow.addColorStop(1, warm ? 'rgba(255, 198, 114, 0.55)' : 'rgba(255, 166, 78, 0.48)');
    ctx.fillStyle = glow;
    ctx.fillRect(16, sy - 76, w - 32, 76);

    // Bottles on shelf
    for (let bx = 28; bx < w - 36; bx += 26) {
      const bh = 42 + rng() * 24;
      const bw = 14 + rng() * 6;
      ctx.fillStyle = bottlePalette[Math.floor(rng() * bottlePalette.length)];
      ctx.fillRect(bx, sy - bh, bw, bh);
      // Bottle neck
      ctx.fillRect(bx + bw * 0.3, sy - bh - 14, bw * 0.4, 14);
      // Label highlight
      ctx.fillStyle = 'rgba(255,250,238,0.82)';
      ctx.fillRect(bx + 2, sy - bh * 0.62, bw - 4, bh * 0.28);
    }

    // Walnut shelf bar
    ctx.fillStyle = '#331c10';
    ctx.fillRect(10, sy, w - 20, 12);
  }

  return finalizeTex(THREE, c, { tracker });
}

function makeDesertRugTexture(THREE, tracker) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d9c5a7';
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = '#a94f32';
  ctx.lineWidth = 24;
  ctx.strokeRect(24, 24, s - 48, s - 48);
  ctx.strokeStyle = '#2d5c66';
  ctx.lineWidth = 10;
  ctx.strokeRect(56, 56, s - 112, s - 112);

  // Southwest geometric diamond motif
  ctx.strokeStyle = '#b45a39';
  ctx.lineWidth = 8;
  for (let i = 0; i < 3; i++) {
    const r = 64 + i * 44;
    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.5 - r);
    ctx.lineTo(s * 0.5 + r * 1.15, s * 0.5);
    ctx.lineTo(s * 0.5, s * 0.5 + r);
    ctx.lineTo(s * 0.5 - r * 1.15, s * 0.5);
    ctx.closePath();
    ctx.stroke();
  }
  return finalizeTex(THREE, c, { tracker });
}

function makePoolWaterTexture(THREE, tracker) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const rng = createRng(117);

  ctx.fillStyle = '#18b9c4';
  ctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 160; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(186, 250, 255, 0.34)' : 'rgba(10, 118, 138, 0.25)';
    ctx.lineWidth = 2 + rng() * 3;
    ctx.beginPath();
    ctx.ellipse(rng() * s, rng() * s, 14 + rng() * 34, 8 + rng() * 20, rng() * Math.PI, 0, Math.PI * 2);
    ctx.stroke();
  }

  return finalizeTex(THREE, c, { repeatX: 2, repeatY: 2, tracker });
}

function makeValleyMetroMapTexture(THREE, tracker) {
  const w = 1024;
  const h = 640;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0e1824';
  ctx.fillRect(0, 0, w, h);

  // Header
  ctx.fillStyle = '#15273b';
  ctx.fillRect(0, 0, w, 96);
  ctx.fillStyle = '#1ee68a';
  ctx.fillRect(0, 92, w, 6);
  ctx.font = '800 38px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CENTRAL STATION · VALLEY METRO & WALK MAP', 36, 48);

  // Downtown Phoenix street grid lines
  ctx.strokeStyle = 'rgba(150, 185, 220, 0.22)';
  ctx.lineWidth = 3;
  for (let gx = 120; gx < w - 80; gx += 120) {
    ctx.beginPath();
    ctx.moveTo(gx, 124);
    ctx.lineTo(gx, h - 72);
    ctx.stroke();
  }
  for (let gy = 160; gy < h - 60; gy += 95) {
    ctx.beginPath();
    ctx.moveTo(70, gy);
    ctx.lineTo(w - 70, gy);
    ctx.stroke();
  }

  // Valley Metro Light Rail Line A (Blue) & Line B (Orange)
  ctx.strokeStyle = '#2596ff';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(240, 130);
  ctx.lineTo(240, 350);
  ctx.lineTo(860, 350);
  ctx.stroke();

  ctx.strokeStyle = '#ff8a3d';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(254, 130);
  ctx.lineTo(254, 540);
  ctx.stroke();

  // 6-Minute Walk Path: Central Station -> Polk -> 3rd St -> PCC North
  ctx.strokeStyle = '#1ee68a';
  ctx.lineWidth = 10;
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.moveTo(248, 255);
  ctx.lineTo(640, 255);
  ctx.lineTo(640, 330);
  ctx.stroke();
  ctx.setLineDash([]);

  // Landmarks
  const pts = [
    { x: 248, y: 255, col: '#1ee68a', label: 'YOU ARE HERE · CENTRAL STATION (8\'2" BOOKED)' },
    { x: 640, y: 330, col: '#f5b041', label: 'PCC NORTH · AMERICAFEST (6-MIN WALK)' },
    { x: 248, y: 445, col: '#ffe135', label: 'CORNISH PASTY (2 AM) & VALLEY BAR' },
    { x: 640, y: 495, col: '#ff6e3a', label: 'MORTGAGE MATCHUP CENTER (SAT 4:30 PM)' },
  ];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    ctx.beginPath();
    ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
    ctx.fillStyle = p.col;
    ctx.fill();
    ctx.strokeStyle = '#0e1824';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillStyle = '#f2f7fc';
    ctx.fillText(p.label, p.x + 24, p.y);
  }

  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#92b4d4';
  ctx.fillText('N CENTRAL AVE  ·  W POLK ST  ·  N 3RD ST  ·  E WASHINGTON ST', 36, h - 32);

  return finalizeTex(THREE, c, { tracker });
}

function makeNeonDesertMuralTexture(THREE, tracker) {
  const w = 1024;
  const h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Deep brick speakeasy backing
  ctx.fillStyle = '#180d14';
  ctx.fillRect(0, 0, w, h);

  // Neon horizon sunset arch
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.66, 20, w * 0.5, h * 0.66, 280);
  grad.addColorStop(0, 'rgba(255, 110, 56, 0.72)');
  grad.addColorStop(0.5, 'rgba(224, 38, 128, 0.35)');
  grad.addColorStop(1, 'rgba(24, 13, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Glowing neon desert mountain silhouette
  ctx.strokeStyle = '#ff49b0';
  ctx.shadowColor = '#ff49b0';
  ctx.shadowBlur = 18;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(40, 390);
  ctx.lineTo(220, 260);
  ctx.lineTo(380, 345);
  ctx.lineTo(540, 210);
  ctx.lineTo(740, 330);
  ctx.lineTo(980, 250);
  ctx.stroke();

  // Glowing cyan saguaro silhouettes
  ctx.strokeStyle = '#2cf2ff';
  ctx.shadowColor = '#2cf2ff';
  ctx.lineWidth = 9;
  const drawSaguaro = (x, baseY, hgt) => {
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY - hgt);
    ctx.moveTo(x, baseY - hgt * 0.55);
    ctx.lineTo(x - 32, baseY - hgt * 0.55);
    ctx.lineTo(x - 32, baseY - hgt * 0.85);
    ctx.moveTo(x, baseY - hgt * 0.42);
    ctx.lineTo(x + 30, baseY - hgt * 0.42);
    ctx.lineTo(x + 30, baseY - hgt * 0.72);
    ctx.stroke();
  };
  drawSaguaro(155, 445, 160);
  drawSaguaro(855, 445, 175);

  // Iconic YELLOW NEON title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 78px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#ffe53b';
  ctx.shadowColor = '#ffe53b';
  ctx.shadowBlur = 24;
  ctx.fillText('VALLEY BAR', w * 0.5, 118);

  ctx.font = '700 30px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ff6bc8';
  ctx.shadowColor = '#ff6bc8';
  ctx.shadowBlur = 14;
  ctx.fillText('130 N CENTRAL · ROSE ROOM SPEAKEASY · LIVE MUSIC', w * 0.5, 456);
  ctx.shadowBlur = 0;

  return finalizeTex(THREE, c, { tracker });
}

function makeWalletPassTexture(THREE, tracker, { verified = false } = {}) {
  const w = 512;
  const h = 768;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Obsidian matte wallet pass card
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0d0d11');
  grad.addColorStop(0.55, '#190a0d');
  grad.addColorStop(1, '#09090c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Outer glowing border
  ctx.strokeStyle = verified ? '#1ee68a' : '#e0161c';
  ctx.lineWidth = 12;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Three crimson monolith bars (III)
  ctx.fillStyle = verified ? '#1ee68a' : '#d8161c';
  ctx.shadowColor = verified ? '#1ee68a' : '#ff2e2e';
  ctx.shadowBlur = 22;
  ctx.fillRect(w * 0.5 - 86, 68, 34, 150);
  ctx.fillRect(w * 0.5 - 17, 50, 34, 168);
  ctx.fillRect(w * 0.5 + 52, 68, 34, 150);
  ctx.shadowBlur = 0;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 34px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#f7f5f2';
  ctx.fillText('F U E N T E S   R A L L Y   I I I', w * 0.5, 266);

  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ff9248';
  ctx.fillText('SAT DEC 19 · 8:00–11:59 PM MST', w * 0.5, 316);

  // Live AddToWallet status pill
  drawRoundedRect(ctx, 46, 368, w - 92, 96, 18);
  ctx.fillStyle = verified ? 'rgba(30, 230, 138, 0.22)' : 'rgba(224, 22, 28, 0.24)';
  ctx.fill();
  ctx.strokeStyle = verified ? '#1ee68a' : '#ff4040';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.font = '800 26px "JetBrains Mono", monospace';
  ctx.fillStyle = verified ? '#6effbc' : '#ffb599';
  ctx.fillText(verified ? 'PUSH ALERT ARMED ✓' : 'LIVE APPLE WALLET PASS', w * 0.5, 400);
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillStyle = '#f2f2f2';
  ctx.fillText('VENUE DROPS 24–72H PRIOR', w * 0.5, 438);

  // Abstract glowing access emblem (NO real QR code!)
  ctx.strokeStyle = verified ? '#1ee68a' : '#e0161c';
  ctx.lineWidth = 4;
  for (let r = 34; r <= 96; r += 26) {
    ctx.beginPath();
    ctx.arc(w * 0.5, 580, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.font = '800 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PAID GA', w * 0.5, 580);

  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillStyle = '#b4b8c2';
  ctx.fillText('PHOTO ID REQUIRED · POCKETS ONLY', w * 0.5, 714);

  return finalizeTex(THREE, c, { tracker });
}

function makeGarageKioskScreenTexture(THREE, tracker, { verified = false } = {}) {
  const w = 512;
  const h = 384;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = verified ? '#08291b' : '#241808';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = verified ? '#1ee68a' : '#ffb020';
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 32px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('CENTRAL STATION · W POLK', w * 0.5, 62);

  ctx.font = '800 36px "JetBrains Mono", monospace';
  ctx.fillStyle = verified ? '#1ee68a' : '#ffbe3d';
  ctx.fillText(verified ? 'PASS VERIFIED ✓' : 'SCAN PARKWHIZ PASS', w * 0.5, 148);

  ctx.font = '700 25px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#eef5fa';
  ctx.fillText(
    verified ? 'WELCOME TO CENTRAL STATION!' : 'BOOKED THU–SUN (4×24 HR)',
    w * 0.5,
    218
  );

  drawRoundedRect(ctx, 52, 268, w - 104, 72, 14);
  ctx.fillStyle = verified ? '#1ee68a' : '#ffb020';
  ctx.fill();
  ctx.font = '800 26px "JetBrains Mono", monospace';
  ctx.fillStyle = '#091410';
  ctx.fillText(
    verified ? 'GATE OPEN · PROCEED ✓' : '8\'2" CLEAR · TAP [E] TO SCAN',
    w * 0.5,
    304
  );

  return finalizeTex(THREE, c, { tracker });
}

function makeAmFestBackdropTexture(THREE, tracker) {
  const w = 1024;
  const h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Patriotic deep navy -> royal blue gradient with crimson side flares
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#8c141d');
  grad.addColorStop(0.22, '#0f2347');
  grad.addColorStop(0.78, '#0f2347');
  grad.addColorStop(1, '#8c141d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal stripes
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 30; y < h; y += 44) {
    ctx.fillRect(0, y, w, 14);
  }

  // Top crimson & white trim bands
  ctx.fillStyle = '#d61e2a';
  ctx.fillRect(0, 0, w, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 24, w, 8);
  ctx.fillStyle = '#d61e2a';
  ctx.fillRect(0, h - 24, w, 24);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 72px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(130, 195, 255, 0.7)';
  ctx.shadowBlur = 18;
  ctx.fillText('AMERICAFEST 2026', w * 0.5, 134);

  ctx.shadowBlur = 0;
  ctx.font = '800 32px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('REGISTRATION & BADGE PICKUP · NORTH BLDG', w * 0.5, 214);

  // Crucial info bar
  drawRoundedRect(ctx, 42, 268, w - 84, 152, 16);
  ctx.fillStyle = 'rgba(8, 16, 34, 0.84)';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.font = '800 30px "JetBrains Mono", monospace';
  ctx.fillStyle = '#6cf0b3';
  ctx.fillText('WED EARLY CHECK-IN 1–7 PM MST', w * 0.5, 314);
  ctx.font = '800 28px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ff7b7b';
  ctx.fillText('REG CLOSED SUN · $200 LOST BADGE FEE', w * 0.5, 374);

  return finalizeTex(THREE, c, { tracker });
}

// -----------------------------------------------------------------------------
// 3. SPATIAL TRANSFORM & ROTATED-SAFE COLLIDER HELPERS
// -----------------------------------------------------------------------------
function resolveAnchor(raw, fallback) {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const rawHeight = Number.isFinite(raw.ceilingY)
    ? raw.ceilingY
    : Number.isFinite(raw.height)
      ? raw.height
      : fallback.ceilingY ?? fallback.height;
  return {
    x: Number.isFinite(raw.x) ? raw.x : fallback.x,
    y: Number.isFinite(raw.y) ? raw.y : fallback.y,
    z: Number.isFinite(raw.z) ? raw.z : fallback.z,
    rotY: Number.isFinite(raw.rotY) ? raw.rotY : fallback.rotY,
    width: Number.isFinite(raw.width) && raw.width > 3 ? raw.width : fallback.width,
    depth: Number.isFinite(raw.depth) && raw.depth > 3 ? raw.depth : fallback.depth,
    ceilingY: rawHeight > 2.6 ? rawHeight : fallback.height,
    height: rawHeight > 2.6 ? rawHeight : fallback.height,
    doorWidth: Number.isFinite(raw.doorWidth) && raw.doorWidth >= 2.6 ? raw.doorWidth : fallback.doorWidth,
    courtyardDoorWest: raw.courtyardDoorWest ?? fallback.courtyardDoorWest ?? false,
    hasRearCourtyardDoor: raw.hasRearCourtyardDoor ?? fallback.hasRearCourtyardDoor ?? false,
  };
}

function localToWorldXZ(anchor, lx, lz) {
  const c = Math.cos(anchor.rotY);
  const s = Math.sin(anchor.rotY);
  return {
    x: anchor.x + lx * c + lz * s,
    z: anchor.z - lx * s + lz * c,
  };
}

/**
 * Adds a solid interior wall or counter to the world AABB collider list.
 * For axis-aligned buildings (rotY near multiples of PI/2), emits one tight AABB.
 * For diagonally rotated buildings (e.g. Sonesta or Fuentes Rally III), subdivides
 * elongated walls into tight 0.68m square AABB beads along the wall centerline so
 * diagonal walls NEVER bloat across open rooms or doorways!
 */
function addLocalCollider(colliders, anchor, minLX, maxLX, minLZ, maxLZ, venueId, label) {
  const w = Math.abs(maxLX - minLX);
  const d = Math.abs(maxLZ - minLZ);
  if (w < 0.08 || d < 0.08) return;

  const isDiagonal = Math.abs(Math.sin(2 * anchor.rotY)) > 0.06;
  const maxDim = Math.max(w, d);
  const minDim = Math.min(w, d);

  if (isDiagonal && maxDim > 1.8 && minDim <= 1.2) {
    const alongX = w >= d;
    const steps = Math.max(2, Math.ceil(maxDim / 1.05));
    const halfBead = Math.max(0.24, Math.min(0.42, minDim * 0.55));
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const lx = alongX ? minLX + t * w : (minLX + maxLX) * 0.5;
      const lz = alongX ? (minLZ + maxLZ) * 0.5 : minLZ + t * d;
      const wp = localToWorldXZ(anchor, lx, lz);
      colliders.push({
        minX: wp.x - halfBead,
        maxX: wp.x + halfBead,
        minZ: wp.z - halfBead,
        maxZ: wp.z + halfBead,
        venueId,
        label,
      });
    }
    return;
  }

  const pts = [
    localToWorldXZ(anchor, minLX, minLZ),
    localToWorldXZ(anchor, maxLX, minLZ),
    localToWorldXZ(anchor, minLX, maxLZ),
    localToWorldXZ(anchor, maxLX, maxLZ),
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].x < minX) minX = pts[i].x;
    if (pts[i].x > maxX) maxX = pts[i].x;
    if (pts[i].z < minZ) minZ = pts[i].z;
    if (pts[i].z > maxZ) maxZ = pts[i].z;
  }
  colliders.push({ minX, maxX, minZ, maxZ, venueId, label });
}

// -----------------------------------------------------------------------------
// 4. SHARED FURNITURE, ARCHITECTURAL SHELL & AUTOMATIC DOOR FACTORIES
// -----------------------------------------------------------------------------
function createSharedKit(THREE) {
  const disposables = [];
  const track = (item) => {
    disposables.push(item);
    return item;
  };

  const geo = {
    box: track(new THREE.BoxGeometry(1, 1, 1)),
    plane: track(new THREE.PlaneGeometry(1, 1)),
    cyl: track(new THREE.CylinderGeometry(0.5, 0.5, 1, 12)),
    cyl8: track(new THREE.CylinderGeometry(0.5, 0.5, 1, 8)),
    sphere: track(new THREE.SphereGeometry(0.5, 12, 8)),
    cone: track(new THREE.ConeGeometry(0.5, 1, 14, 1, true)),
    ring: track(new THREE.TorusGeometry(0.5, 0.04, 8, 24)),
  };

  const mat = {
    darkBronze: track(new THREE.MeshStandardMaterial({ color: 0x382820, roughness: 0.36, metalness: 0.72 })),
    brushedSteel: track(new THREE.MeshStandardMaterial({ color: 0xb7c0c8, roughness: 0.28, metalness: 0.82 })),
    chrome: track(new THREE.MeshStandardMaterial({ color: 0xd9e1e8, roughness: 0.18, metalness: 0.92 })),
    brass: track(new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.28, metalness: 0.85 })),
    copper: track(new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.32, metalness: 0.78 })),
    gunmetal: track(new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.38, metalness: 0.72 })),
    quartzWhite: track(new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.22, metalness: 0.05 })),
    graniteDark: track(new THREE.MeshStandardMaterial({ color: 0x2f333a, roughness: 0.28, metalness: 0.14 })),
    walnut: track(new THREE.MeshStandardMaterial({
      map: makeWoodTexture(THREE, disposables, { base: '#57351f', grain: '#311a0c', highlight: '#7a4f31', seed: 211 }),
      roughness: 0.52,
      metalness: 0.06,
    })),
    lightOak: track(new THREE.MeshStandardMaterial({
      map: makeWoodTexture(THREE, disposables, { base: '#c9a476', grain: '#9e784b', highlight: '#dfc29a', seed: 223 }),
      roughness: 0.55,
      metalness: 0.04,
    })),
    darkPubWood: track(new THREE.MeshStandardMaterial({
      map: makeWoodTexture(THREE, disposables, { base: '#3d2214', grain: '#221008', highlight: '#5a3621', seed: 239 }),
      roughness: 0.58,
      metalness: 0.05,
    })),
    leatherCamel: track(new THREE.MeshStandardMaterial({ color: 0x9c6239, roughness: 0.64, metalness: 0.04 })),
    leatherRed: track(new THREE.MeshStandardMaterial({ color: 0x7c1f22, roughness: 0.62, metalness: 0.05 })),
    leatherCharcoal: track(new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.66, metalness: 0.05 })),
    formulaBlue: track(new THREE.MeshStandardMaterial({ color: 0x005daa, roughness: 0.42, metalness: 0.12 })),
    formulaBlueBright: track(new THREE.MeshStandardMaterial({
      color: 0x1b88f0,
      emissive: 0x0c4c8c,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.15,
    })),
    creamStucco: track(new THREE.MeshStandardMaterial({ color: 0xe6dac5, roughness: 0.86, metalness: 0.02 })),
    crispWhiteWall: track(new THREE.MeshStandardMaterial({ color: 0xf2f2ef, roughness: 0.78, metalness: 0.03 })),
    concreteGray: track(new THREE.MeshStandardMaterial({ color: 0x676b73, roughness: 0.84, metalness: 0.06 })),
    obsidianWall: track(new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.36, metalness: 0.35 })),
    glassClear: track(new THREE.MeshPhysicalMaterial({
      color: 0xcbe8f5,
      roughness: 0.08,
      metalness: 0.08,
      transmission: 0.62,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })),
    glassDark: track(new THREE.MeshPhysicalMaterial({
      color: 0x1b1014,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    })),
    warmLed: track(new THREE.MeshStandardMaterial({
      color: 0xfff0d4,
      emissive: 0xffd28c,
      emissiveIntensity: 1.55,
      roughness: 0.2,
    })),
    coolLed: track(new THREE.MeshStandardMaterial({
      color: 0xf2f8ff,
      emissive: 0xd2e8ff,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    })),
    edisonBulb: track(new THREE.MeshStandardMaterial({
      color: 0xffd999,
      emissive: 0xffa638,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    })),
    crimsonLed: track(new THREE.MeshStandardMaterial({
      color: 0xff282e,
      emissive: 0xe0151a,
      emissiveIntensity: 2.1,
      roughness: 0.2,
    })),
    amberLed: track(new THREE.MeshStandardMaterial({
      color: 0xffca64,
      emissive: 0xff9224,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    })),
    emeraldLed: track(new THREE.MeshStandardMaterial({
      color: 0x3ef5a3,
      emissive: 0x14d67c,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    })),
    feltGreen: track(new THREE.MeshStandardMaterial({ color: 0x17633b, roughness: 0.92, metalness: 0.0 })),
    velvetRed: track(new THREE.MeshStandardMaterial({ color: 0x7d111a, roughness: 0.88, metalness: 0.04 })),
    screenGlow: track(new THREE.MeshStandardMaterial({
      color: 0x16293d,
      emissive: 0x2a699e,
      emissiveIntensity: 0.85,
      roughness: 0.22,
    })),
    travertineFloor: track(new THREE.MeshStandardMaterial({
      map: makeTileFloorTexture(THREE, disposables, {
        base: '#dfd0b8',
        grout: '#a49176',
        tiles: 4,
        veinColor: 'rgba(130, 102, 72, 0.16)',
        seed: 105,
        repeatX: 4,
        repeatY: 3,
      }),
      roughness: 0.36,
      metalness: 0.04,
    })),
    hieFloor: track(new THREE.MeshStandardMaterial({
      map: makeTileFloorTexture(THREE, disposables, {
        base: '#d8d9dd',
        grout: '#a6aab2',
        tiles: 4,
        veinColor: 'rgba(90, 105, 125, 0.10)',
        seed: 119,
        repeatX: 4,
        repeatY: 3,
      }),
      roughness: 0.32,
      metalness: 0.06,
    })),
    terrazzoFloor: track(new THREE.MeshStandardMaterial({
      map: makeTerrazzoTexture(THREE, disposables, { repeatX: 5, repeatY: 4, seed: 311 }),
      roughness: 0.26,
      metalness: 0.08,
    })),
    pubWoodFloor: track(new THREE.MeshStandardMaterial({
      map: makeWoodTexture(THREE, disposables, {
        base: '#4e2e1b',
        grain: '#2b160a',
        highlight: '#6c4429',
        planks: 8,
        repeatX: 3,
        repeatY: 3,
        seed: 267,
      }),
      roughness: 0.62,
      metalness: 0.04,
    })),
    brickWall: track(new THREE.MeshStandardMaterial({
      map: makeBrickTexture(THREE, disposables, { repeatX: 4, repeatY: 2, seed: 511 }),
      roughness: 0.86,
      metalness: 0.03,
    })),
    darkBrickWall: track(new THREE.MeshStandardMaterial({
      map: makeBrickTexture(THREE, disposables, {
        mortar: '#221c1a',
        bricks: ['#52241e', '#411b17', '#612d24', '#371714'],
        repeatX: 4,
        repeatY: 2,
        seed: 577,
      }),
      roughness: 0.88,
      metalness: 0.04,
    })),
    sandstoneWall: track(new THREE.MeshStandardMaterial({
      map: makeSandstoneTexture(THREE, disposables, { repeatX: 4, repeatY: 2 }),
      roughness: 0.82,
      metalness: 0.05,
    })),
    basaltFloor: track(new THREE.MeshStandardMaterial({
      map: makeBasaltFloorTexture(THREE, disposables, { repeatX: 5, repeatY: 4 }),
      roughness: 0.18,
      metalness: 0.44,
    })),
    garageDeck: track(new THREE.MeshStandardMaterial({
      map: makeGarageDeckTexture(THREE, disposables),
      roughness: 0.78,
      metalness: 0.05,
    })),
    redWhiteStripe: track(new THREE.MeshStandardMaterial({
      map: makeHazardStripeTexture(THREE, disposables, { colorA: '#da1b26', colorB: '#fafaf8', repeatX: 5 }),
      roughness: 0.34,
      metalness: 0.22,
    })),
    yellowBlackStripe: track(new THREE.MeshStandardMaterial({
      map: makeHazardStripeTexture(THREE, disposables, { colorA: '#f2b705', colorB: '#1c1d21', repeatX: 3 }),
      roughness: 0.46,
      metalness: 0.14,
    })),
    desertRug: track(new THREE.MeshStandardMaterial({
      map: makeDesertRugTexture(THREE, disposables),
      roughness: 0.92,
      metalness: 0.0,
    })),
    backlitBarWarm: track(new THREE.MeshStandardMaterial({
      map: makeBacklitBarTexture(THREE, disposables, { warm: true }),
      emissive: 0xffb35c,
      emissiveIntensity: 0.48,
      roughness: 0.42,
    })),
    backlitBarMoody: track(new THREE.MeshStandardMaterial({
      map: makeBacklitBarTexture(THREE, disposables, { warm: false }),
      emissive: 0xff8c3b,
      emissiveIntensity: 0.42,
      roughness: 0.46,
    })),
    greenPlant: track(new THREE.MeshStandardMaterial({ color: 0x3b7a4a, roughness: 0.74, metalness: 0.02 })),
    terracottaPot: track(new THREE.MeshStandardMaterial({ color: 0xb65536, roughness: 0.78, metalness: 0.02 })),
  };

  function box(parent, w, h, d, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo.box, material);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }

  function cyl(parent, r, h, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo.cyl, material);
    m.scale.set(r * 2, h, r * 2);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }

  function makeSignMesh(parent, w, h, tex, {
    x = 0,
    y = 0,
    z = 0,
    ry = 0,
    rx = 0,
    emissiveIntensity = 0.52,
    doubleSided = false,
  } = {}) {
    const mMat = track(new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity,
      roughness: 0.34,
      metalness: 0.06,
      side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    }));
    const mesh = new THREE.Mesh(geo.plane, mMat);
    mesh.scale.set(w, h, 1);
    mesh.position.set(x, y, z);
    if (rx || ry) mesh.rotation.set(rx, ry, 0);
    parent.add(mesh);
    return mesh;
  }

  function addBarstool(parent, x, z, seatMat, frameMat = mat.darkBronze) {
    cyl(parent, 0.22, 0.04, frameMat, x, 0.06, z);
    cyl(parent, 0.032, 0.72, frameMat, x, 0.42, z);
    cyl(parent, 0.16, 0.025, mat.brass, x, 0.28, z); // footrest ring
    cyl(parent, 0.21, 0.09, seatMat, x, 0.80, z);
    box(parent, 0.38, 0.22, 0.06, seatMat, x, 0.94, z + 0.17);
  }

  function addLoungeChair(parent, x, z, ry, fabricMat, woodMat = mat.walnut) {
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    g.rotation.y = ry;
    box(g, 0.86, 0.18, 0.82, fabricMat, 0, 0.36, 0);
    box(g, 0.86, 0.48, 0.16, fabricMat, 0, 0.66, -0.34);
    box(g, 0.12, 0.32, 0.78, fabricMat, -0.38, 0.52, -0.02);
    box(g, 0.12, 0.32, 0.78, fabricMat, 0.38, 0.52, -0.02);
    // 4 short legs
    const legOff = [[-0.34, -0.32], [0.34, -0.32], [-0.34, 0.32], [0.34, 0.32]];
    for (let i = 0; i < legOff.length; i++) {
      cyl(g, 0.03, 0.26, woodMat, legOff[i][0], 0.13, legOff[i][1]);
    }
    parent.add(g);
    return g;
  }

  function addSofa(parent, x, z, ry, fabricMat, length = 2.15, woodMat = mat.walnut) {
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    g.rotation.y = ry;
    box(g, length, 0.22, 0.88, fabricMat, 0, 0.36, 0);
    box(g, length, 0.52, 0.18, fabricMat, 0, 0.68, -0.36);
    box(g, 0.16, 0.36, 0.86, fabricMat, -length * 0.5 + 0.08, 0.54, 0);
    box(g, 0.16, 0.36, 0.86, fabricMat, length * 0.5 - 0.08, 0.54, 0);
    box(g, length - 0.14, 0.10, 0.72, woodMat, 0, 0.18, 0);
    parent.add(g);
    return g;
  }

  function addPottedAgave(parent, x, z, scale = 1.0) {
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    g.scale.setScalar(scale);
    cyl(g, 0.24, 0.44, mat.terracottaPot, 0, 0.22, 0);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      box(g, 0.09, 0.52, 0.03, mat.greenPlant, Math.sin(ang) * 0.12, 0.62, Math.cos(ang) * 0.12, 0.45, ang, 0);
    }
    parent.add(g);
    return g;
  }

  function addMonitorSetup(parent, x, y, z, ry = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    box(g, 0.16, 0.02, 0.14, mat.gunmetal, 0, 0.01, 0);
    box(g, 0.04, 0.18, 0.04, mat.gunmetal, 0, 0.10, 0);
    box(g, 0.48, 0.30, 0.04, mat.gunmetal, 0, 0.28, 0);
    box(g, 0.44, 0.26, 0.01, mat.screenGlow, 0, 0.28, 0.025);
    parent.add(g);
    return g;
  }

  function addAutomaticSlidingDoors(parent, anchor, slidingDoors, {
    zLocal,
    xLocal = 0,
    rotY = 0,
    doorWidth = 3.2,
    doorHeight = 2.65,
    frameMat = mat.darkBronze,
    glassMat = mat.glassClear,
    sensorColor = 0x1ee68a,
    venueId = 'venue',
    triggerRadius = 3.85,
  }) {
    const g = new THREE.Group();
    g.position.set(xLocal, 0.04, zLocal);
    if (rotY) g.rotation.y = rotY;
    parent.add(g);

    const panelW = doorWidth * 0.5;
    const slideTravel = panelW * 0.88;

    // Overhead transom frame & jambs
    box(g, doorWidth + 0.36, 0.16, 0.24, frameMat, 0, doorHeight + 0.08, 0);
    box(g, 0.14, doorHeight, 0.24, frameMat, -panelW - 0.10, doorHeight * 0.5, 0);
    box(g, 0.14, doorHeight, 0.24, frameMat, panelW + 0.10, doorHeight * 0.5, 0);

    // Overhead motion sensor pod + live LED indicator
    box(g, 0.42, 0.09, 0.14, mat.gunmetal, 0, doorHeight + 0.20, 0.13);
    const sensorLedMat = track(new THREE.MeshStandardMaterial({
      color: sensorColor,
      emissive: sensorColor,
      emissiveIntensity: 0.7,
      roughness: 0.2,
    }));
    box(g, 0.18, 0.035, 0.04, sensorLedMat, 0, doorHeight + 0.20, 0.20);

    const makeLeaf = (sign) => {
      const leaf = new THREE.Group();
      leaf.position.set(sign * (panelW * 0.5), 0, 0);
      // Glass pane
      box(leaf, panelW - 0.10, doorHeight - 0.18, 0.04, glassMat, 0, doorHeight * 0.5, 0);
      // Aluminum perimeter stile & rails
      box(leaf, panelW, 0.10, 0.07, frameMat, 0, 0.05, 0);
      box(leaf, panelW, 0.09, 0.07, frameMat, 0, doorHeight - 0.045, 0);
      box(leaf, 0.07, doorHeight, 0.07, frameMat, -panelW * 0.5 + 0.035, doorHeight * 0.5, 0);
      box(leaf, 0.07, doorHeight, 0.07, frameMat, panelW * 0.5 - 0.035, doorHeight * 0.5, 0);
      // Mid-height architectural safety stripe
      box(leaf, panelW - 0.12, 0.05, 0.06, mat.brushedSteel, 0, 1.15, 0);
      g.add(leaf);
      return leaf;
    };

    const leftLeaf = makeLeaf(-1);
    const rightLeaf = makeLeaf(1);
    const worldDoorXZ = localToWorldXZ(anchor, xLocal, zLocal);

    slidingDoors.push({
      venueId,
      leftLeaf,
      rightLeaf,
      closedLeftX: -panelW * 0.5,
      closedRightX: panelW * 0.5,
      slideTravel,
      openAmount: 0,
      triggerRadius,
      worldPos: { x: worldDoorXZ.x, z: worldDoorXZ.z },
      sensorLedMat,
    });
  }

  /**
   * Builds a clean, non-Z-fighting architectural room shell (floor, ceiling, side walls,
   * front wall with guaranteed >= 2.6m open doorway, rear wall solid or with courtyard doorway)
   * AND emits solid wall-only colliders leaving every doorway wide open!
   */
  function buildRoomShell(parent, anchor, colliders, {
    venueId,
    width,
    depth,
    height,
    doorWidth = 3.2,
    rearDoorWidth = 0,
    westDoorWidth = 0,
    floorMat,
    wallMat,
    ceilingMat = mat.crispWhiteWall,
    trimMat = mat.darkBronze,
    ledMat = mat.warmLed,
    lightColor = 0xffebd0,
    lightIntensity = 1.6,
    addFrontWall = true,
    addRearWall = true,
    addLeftWall = true,
    addRightWall = true,
    addCeiling = true,
    wallThickness = 0.22,
  }) {
    const hw = width * 0.5;
    const hd = depth * 0.5;
    const t = wallThickness;
    const dw = Math.max(2.65, Math.min(doorWidth, width - 1.4));

    // Floor slab (top sits at y = 0.04 to eliminate Z-fighting with exterior ground y = 0)
    box(parent, width, 0.04, depth, floorMat, 0, 0.02, 0);

    // Ceiling + recessed LED light bars (inset strictly inside cavity ceilingY!)
    if (addCeiling) {
      box(parent, width, 0.10, depth, ceilingMat, 0, height - 0.05, 0);
      const rows = depth >= 13 ? 3 : 2;
      const cols = width >= 16 ? 3 : 2;
      for (let r = 0; r < rows; r++) {
        const lz = -hd + (depth / (rows + 1)) * (r + 1);
        for (let c = 0; c < cols; c++) {
          const lx = -hw + (width / (cols + 1)) * (c + 1);
          box(parent, 1.55, 0.05, 0.34, ledMat, lx, height - 0.13, lz);
        }
      }
    }

    // Interior warm/cool accent point light (1 clean light per venue keeps FPS high!)
    const ptLight = new THREE.PointLight(lightColor, lightIntensity, Math.max(width, depth) * 1.45, 1.6);
    ptLight.position.set(0, height - 0.65, 0);
    parent.add(ptLight);

    // Left wall (-X): either solid OR split cleanly around a wide open west courtyard doorway!
    if (addLeftWall) {
      if (westDoorWidth >= 2.6) {
        const wdw = Math.min(westDoorWidth, depth - 1.6);
        const sideSegD = Math.max(0.4, (depth - wdw) * 0.5);
        const segCenter = wdw * 0.5 + sideSegD * 0.5;
        box(parent, t, height, sideSegD, wallMat, -hw + t * 0.5, height * 0.5, -segCenter);
        box(parent, t, height, sideSegD, wallMat, -hw + t * 0.5, height * 0.5, segCenter);
        const lintelH = Math.max(0.45, height - 2.78);
        box(parent, t, lintelH, wdw + 0.1, wallMat, -hw + t * 0.5, height - lintelH * 0.5, 0);
        addLocalCollider(colliders, anchor, -hw - 0.04, -hw + t + 0.04, -hd, -wdw * 0.5 - 0.12, venueId, `${venueId} West North Wall`);
        addLocalCollider(colliders, anchor, -hw - 0.04, -hw + t + 0.04, wdw * 0.5 + 0.12, hd, venueId, `${venueId} West South Wall`);
      } else {
        box(parent, t, height, depth, wallMat, -hw + t * 0.5, height * 0.5, 0);
        box(parent, 0.06, 0.16, depth - 0.3, trimMat, -hw + t + 0.03, 0.12, 0);
        addLocalCollider(colliders, anchor, -hw - 0.04, -hw + t + 0.04, -hd, hd, venueId, `${venueId} Left Wall`);
      }
    }
    if (addRightWall) {
      box(parent, t, height, depth, wallMat, hw - t * 0.5, height * 0.5, 0);
      box(parent, 0.06, 0.16, depth - 0.3, trimMat, hw - t - 0.03, 0.12, 0);
      addLocalCollider(colliders, anchor, hw - t - 0.04, hw + 0.04, -hd, hd, venueId, `${venueId} Right Wall`);
    }

    // Front wall (+Z) with wide open doorway >= 2.65m!
    if (addFrontWall) {
      const sideSegW = Math.max(0.4, (width - dw) * 0.5);
      const segCenter = dw * 0.5 + sideSegW * 0.5;
      // Left & right piers
      box(parent, sideSegW, height, t, wallMat, -segCenter, height * 0.5, hd - t * 0.5);
      box(parent, sideSegW, height, t, wallMat, segCenter, height * 0.5, hd - t * 0.5);
      // Transom lintel above doorway (y = 2.75..height)
      const lintelH = Math.max(0.45, height - 2.78);
      box(parent, dw + 0.1, lintelH, t, wallMat, 0, height - lintelH * 0.5, hd - t * 0.5);

      // Colliders strictly outside doorway opening (extra 0.12m clearance on jambs!)
      if (sideSegW > 0.3) {
        addLocalCollider(
          colliders,
          anchor,
          -hw,
          -dw * 0.5 - 0.12,
          hd - t - 0.06,
          hd + 0.06,
          venueId,
          `${venueId} Front Left Wall`
        );
        addLocalCollider(
          colliders,
          anchor,
          dw * 0.5 + 0.12,
          hw,
          hd - t - 0.06,
          hd + 0.06,
          venueId,
          `${venueId} Front Right Wall`
        );
      }
    }

    // Rear wall (-Z): either solid or with open courtyard doorway
    if (addRearWall) {
      if (rearDoorWidth >= 2.6) {
        const rdw = Math.min(rearDoorWidth, width - 2.0);
        const sideSegW = Math.max(0.4, (width - rdw) * 0.5);
        const segCenter = rdw * 0.5 + sideSegW * 0.5;
        box(parent, sideSegW, height, t, wallMat, -segCenter, height * 0.5, -hd + t * 0.5);
        box(parent, sideSegW, height, t, wallMat, segCenter, height * 0.5, -hd + t * 0.5);
        const lintelH = Math.max(0.45, height - 2.78);
        box(parent, rdw + 0.1, lintelH, t, wallMat, 0, height - lintelH * 0.5, -hd + t * 0.5);

        addLocalCollider(
          colliders,
          anchor,
          -hw,
          -rdw * 0.5 - 0.12,
          -hd - 0.06,
          -hd + t + 0.06,
          venueId,
          `${venueId} Rear Left Wall`
        );
        addLocalCollider(
          colliders,
          anchor,
          rdw * 0.5 + 0.12,
          hw,
          -hd - 0.06,
          -hd + t + 0.06,
          venueId,
          `${venueId} Rear Right Wall`
        );
      } else {
        box(parent, width, height, t, wallMat, 0, height * 0.5, -hd + t * 0.5);
        addLocalCollider(
          colliders,
          anchor,
          -hw,
          hw,
          -hd - 0.06,
          -hd + t + 0.06,
          venueId,
          `${venueId} Rear Wall`
        );
      }
    }

    return { ptLight };
  }

  return {
    geo,
    mat,
    disposables,
    track,
    box,
    cyl,
    makeSignMesh,
    addBarstool,
    addLoungeChair,
    addSofa,
    addPottedAgave,
    addMonitorSetup,
    addAutomaticSlidingDoors,
    buildRoomShell,
  };
}

function tagInteractive(ctx, mesh, id, action, label) {
  if (!mesh) return mesh;
  mesh.userData = mesh.userData || {};
  mesh.userData.venueInteractId = id;
  mesh.userData.venueAction = action;
  mesh.userData.venueLabel = label;
  ctx.interactiveMeshes.push(mesh);
  return mesh;
}

// -----------------------------------------------------------------------------
// 5. VENUE 1 — SONESTA SELECT PHOENIX CAMELBACK (#1 Hotel Pick)
// -----------------------------------------------------------------------------
function buildSonestaInterior(THREE, kit, ctx) {
  const anchor = ctx.anchors.sonesta;
  const g = new THREE.Group();
  g.name = 'Interior_sonesta';
  g.position.set(anchor.x, anchor.y, anchor.z);
  g.rotation.y = anchor.rotY;
  ctx.root.add(g);

  // Inset cleanly inside venues-3d.js hollow lobby cavity (13.6 x 9.6 x 4.3, courtyardDoorWest: true!)
  const W = anchor.width - 0.16;
  const D = anchor.depth - 0.16;
  const H = anchor.height - 0.06;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const dw = Math.max(3.2, Math.min(anchor.doorWidth - 0.4, 4.2));
  const useWestCourtyard = Boolean(anchor.courtyardDoorWest);

  const { ptLight } = kit.buildRoomShell(g, anchor, ctx.colliders, {
    venueId: 'sonesta',
    width: W,
    depth: D,
    height: H,
    doorWidth: dw,
    westDoorWidth: useWestCourtyard ? 3.4 : 0,
    rearDoorWidth: !useWestCourtyard && anchor.hasRearCourtyardDoor ? 3.2 : 0,
    floorMat: kit.mat.travertineFloor,
    wallMat: kit.mat.creamStucco,
    ceilingMat: kit.mat.creamStucco,
    trimMat: kit.mat.walnut,
    ledMat: kit.mat.warmLed,
    lightColor: 0xffe2ba,
    lightIntensity: 2.1,
  });
  ctx.lights.push({ light: ptLight, day: 1.5, night: 2.8 });

  // Automatic Sliding Glass Entry Doors (+Z Front Porte-Cochère)
  kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
    zLocal: hd - 0.14,
    doorWidth: dw,
    doorHeight: 2.65,
    frameMat: kit.mat.darkBronze,
    sensorColor: 0x1cc5c9,
    venueId: 'sonesta',
    triggerRadius: 3.85,
  });

  // Automatic Sliding Glass Courtyard Doors (-X West opening straight onto venues-3d.js turquoise Pool Courtyard!)
  if (useWestCourtyard) {
    kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
      xLocal: -hw + 0.14,
      zLocal: 0.0,
      rotY: Math.PI * 0.5,
      doorWidth: 3.3,
      doorHeight: 2.65,
      frameMat: kit.mat.darkBronze,
      sensorColor: 0x1cc5c9,
      venueId: 'sonesta',
      triggerRadius: 3.85,
    });
    const poolSignTex = makeSignTexture(THREE, kit.disposables, {
      width: 640,
      height: 160,
      bg: '#1c3b42',
      border: '#1cc5c9',
      borderWidth: 8,
      lines: [
        { text: '← COURTYARD POOL · HOT TUB · FIRE PIT', y: 0.52, font: '800 28px "JetBrains Mono", monospace', color: '#7bf5f7' },
      ],
    });
    kit.makeSignMesh(g, 2.8, 0.68, poolSignTex, {
      x: -hw + 0.30,
      y: 3.22,
      z: 0.0,
      ry: Math.PI * 0.5,
      emissiveIntensity: 0.58,
    });
  } else if (anchor.hasRearCourtyardDoor) {
    kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
      zLocal: -hd + 0.14,
      doorWidth: 3.2,
      doorHeight: 2.65,
      frameMat: kit.mat.darkBronze,
      sensorColor: 0x1cc5c9,
      venueId: 'sonesta',
      triggerRadius: 3.85,
    });
  }

  // --- ZONE A: Sculpted Walnut Front Desk Reception Counter (Rear -Z Wall Right-of-Center, Facing Front Doors!) ---
  const deskX = 1.65;
  const deskZ = -hd + 1.85;
  const deskLen = 4.0;
  const deskD = 0.96;

  kit.box(g, deskLen, 1.06, deskD, kit.mat.walnut, deskX, 0.57, deskZ);
  kit.box(g, deskLen + 0.16, 0.08, deskD + 0.16, kit.mat.quartzWhite, deskX, 1.12, deskZ);
  // Front fluted dark-bronze slats (+Z facing lobby entrance)
  for (let i = -3; i <= 3; i++) {
    kit.box(g, 0.10, 0.96, 0.05, kit.mat.darkBronze, deskX + i * (deskLen * 0.13), 0.56, deskZ + deskD * 0.5 + 0.03);
  }
  // Reception monitor, brass bell & RFID keycard encoder
  kit.addMonitorSetup(g, deskX - 0.85, 1.16, deskZ - 0.12, 0);
  kit.cyl(g, 0.08, 0.06, kit.mat.brass, deskX + 0.35, 1.19, deskZ + 0.24);
  kit.box(g, 0.30, 0.09, 0.24, kit.mat.gunmetal, deskX + 1.05, 1.20, deskZ + 0.18);
  const encoderLedMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0x1cc5c9,
    emissive: 0x1cc5c9,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  }));
  kit.box(g, 0.12, 0.03, 0.14, encoderLedMat, deskX + 1.05, 1.255, deskZ + 0.18);
  ctx.actionHooks.sonestaKeycardMat = encoderLedMat;

  // Backlit Sonesta Select feature sign behind reception desk on Rear -Z Wall (>= 0.05m proud!)
  const sonestaSignTex = makeSignTexture(THREE, kit.disposables, {
    width: 1024,
    height: 320,
    bg: '#34231b',
    bg2: '#4d3326',
    border: '#1cc5c9',
    borderWidth: 10,
    lines: [
      { text: 'SONESTA SELECT', y: 0.36, font: '800 70px "Space Grotesk", sans-serif', color: '#faf4ea' },
      { text: 'PHOENIX CAMELBACK · BILTMORE', y: 0.64, font: '700 32px "JetBrains Mono", monospace', color: '#4ee6e9' },
      { text: '$509–$552 (5 NIGHTS) · FREE OPEN F-150 LOT', y: 0.84, font: '700 24px "JetBrains Mono", monospace', color: '#f5cb86' },
    ],
  });
  kit.makeSignMesh(g, 4.1, 1.28, sonestaSignTex, {
    x: deskX,
    y: 2.45,
    z: -hd + 0.31,
    emissiveIntensity: 0.55,
  });

  // --- ZONE B: The Commons Lounge Bar (East Wing +X) ---
  const barX = hw - 1.82;
  const barZ = 0.65;
  const barL = Math.min(4.2, D * 0.44);

  kit.box(g, 0.88, 1.08, barL, kit.mat.walnut, barX, 0.58, barZ);
  kit.box(g, 1.06, 0.08, barL + 0.14, kit.mat.quartzWhite, barX - 0.06, 1.15, barZ);
  // Brass draft beer tower on bar
  kit.cyl(g, 0.055, 0.42, kit.mat.brass, barX + 0.12, 1.38, barZ - 0.55);
  kit.box(g, 0.22, 0.08, 0.28, kit.mat.brass, barX + 0.06, 1.56, barZ - 0.55);
  // Backlit bottle display cabinet flush against east wall
  kit.box(g, 0.34, 2.30, barL - 0.3, kit.mat.walnut, hw - 0.42, 1.92, barZ);
  kit.box(g, 0.04, 2.04, barL - 0.55, kit.mat.backlitBarWarm, hw - 0.61, 1.94, barZ);
  // 4 swivel leather barstools facing bar
  for (let i = 0; i < 4; i++) {
    const sz = barZ - barL * 0.36 + i * (barL * 0.24);
    kit.addBarstool(g, barX - 0.88, sz, kit.mat.leatherCamel, kit.mat.darkBronze);
  }
  // 3 warm frosted globe pendant lamps hanging above Commons Bar
  for (let i = -1; i <= 1; i++) {
    const pz = barZ + i * 1.15;
    kit.cyl(g, 0.015, H - 2.65, kit.mat.darkBronze, barX - 0.15, (H + 2.65) * 0.5, pz);
    const globe = new THREE.Mesh(kit.geo.sphere, kit.mat.warmLed);
    globe.scale.setScalar(0.26);
    globe.position.set(barX - 0.15, 2.62, pz);
    g.add(globe);
  }
  // Commons Bar header sign
  const commonsTex = makeSignTexture(THREE, kit.disposables, {
    width: 768,
    height: 192,
    bg: '#2b1b12',
    border: '#d4a44a',
    borderWidth: 8,
    lines: [
      { text: 'THE COMMONS · BAR & BISTRO', y: 0.42, font: '800 44px "Space Grotesk", sans-serif', color: '#f9e7c8' },
      { text: 'SOUTHWEST COCKTAILS · CRAFT BEER · COFFEE', y: 0.76, font: '700 22px "JetBrains Mono", monospace', color: '#e5a957' },
    ],
  });
  kit.makeSignMesh(g, 3.1, 0.76, commonsTex, {
    x: hw - 0.30,
    y: 3.42,
    z: barZ,
    ry: -Math.PI * 0.5,
    emissiveIntensity: 0.5,
  });

  // --- ZONE C: Desert-Modern Lobby Lounge Seating & Glowing Fireplace (Rear-Left -Z, Clear of West Doors!) ---
  const fpX = -hw + 2.95;
  const fpZ = -hd + 0.60;
  kit.box(g, 2.05, H - 0.16, 0.68, kit.mat.sandstoneWall, fpX, H * 0.5, fpZ);
  kit.box(g, 2.24, 0.12, 0.82, kit.mat.walnut, fpX, 1.56, fpZ + 0.04);
  kit.box(g, 1.42, 0.70, 0.14, kit.mat.obsidianWall, fpX, 0.88, fpZ + 0.32);
  const flameMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xff9f38,
    emissive: 0xff5a14,
    emissiveIntensity: 2.3,
    roughness: 0.2,
  }));
  const flameMesh = kit.box(g, 1.15, 0.32, 0.12, flameMat, fpX, 0.76, fpZ + 0.40);
  ctx.animatedFlames.push({ mesh: flameMesh, mat: flameMat, baseY: 0.76, phase: 0.4 });

  // Framed Camelback Mountain desert sunset artwork above fireplace mantel (0.05m proud!)
  const camelbackArtTex = makeSignTexture(THREE, kit.disposables, {
    width: 768,
    height: 384,
    bg: '#3f201e',
    bg2: '#d97a42',
    border: '#d4a44a',
    borderWidth: 14,
    lines: [
      { text: 'CAMELBACK MOUNTAIN · BILTMORE', y: 0.32, font: '800 34px "Space Grotesk", sans-serif', color: '#ffecd0' },
      { text: 'SONORAN DESERT GOLDEN HOUR', y: 0.68, font: '700 22px "JetBrains Mono", monospace', color: '#ffd088' },
    ],
  });
  kit.makeSignMesh(g, 1.62, 0.82, camelbackArtTex, {
    x: fpX,
    y: 2.36,
    z: fpZ + 0.39,
    emissiveIntensity: 0.38,
  });

  // Woven desert rug + coffee table + camel-leather sofa & armchair tucked neatly clear of both doorways!
  kit.box(g, 3.2, 0.02, 2.3, kit.mat.desertRug, -1.65, 0.08, 1.95);
  kit.box(g, 1.25, 0.08, 0.72, kit.mat.quartzWhite, -1.65, 0.44, 1.95);
  kit.box(g, 1.06, 0.34, 0.54, kit.mat.walnut, -1.65, 0.24, 1.95);
  kit.addSofa(g, -1.65, 3.05, Math.PI, kit.mat.leatherCamel, 2.0, kit.mat.walnut);
  kit.addLoungeChair(g, -3.55, 2.35, Math.PI * 0.65, kit.mat.leatherCamel, kit.mat.walnut);

  kit.addPottedAgave(g, hw - 0.9, hd - 0.9, 1.1);
  kit.addPottedAgave(g, -hw + 0.9, hd - 0.9, 1.1);

  // Interactive mesh hit targets for raycast clicks inside Sonesta
  tagInteractive(
    ctx,
    kit.box(g, deskLen + 0.2, 1.14, deskD + 0.2, kit.mat.walnut, deskX, 0.59, deskZ),
    'sonesta_front_desk',
    'sonesta_front_desk',
    '🛎️ Sonesta Front Desk'
  ).visible = false;
  tagInteractive(
    ctx,
    kit.box(g, 1.14, 1.16, barL + 0.2, kit.mat.walnut, barX, 0.60, barZ),
    'sonesta_commons_bar',
    'sonesta_commons_bar',
    '🥃 The Commons Lounge Bar'
  ).visible = false;

  // --- ZONE D: Walkable Courtyard Pool Threshold & Interactable ---
  // When courtyardDoorWest is true, venues-3d.js builds the sunlit travertine poolDeck + turquoise pool & hot tub
  // directly outside the -X sliding glass doors (4.5m open poolside apron, unobstructed sightline!).
  let poolInteractLX = -hw - 3.2;
  let poolInteractLZ = 0.5;
  if (useWestCourtyard) {
    // Invisible raycast target centered on the open travertine poolside apron directly outside the West glass doors
    const poolBeacon = kit.box(g, 2.2, 0.9, 2.4, kit.mat.travertineFloor, poolInteractLX, 0.5, poolInteractLZ);
    poolBeacon.visible = false;
    tagInteractive(ctx, poolBeacon, 'sonesta_pool_courtyard', 'sonesta_pool_courtyard', '🏊 Sonesta Pool Courtyard');
  } else {
    const poolCenterZ = -hd - 4.2;
    poolInteractLX = 0.8;
    poolInteractLZ = poolCenterZ + 1.2;
    const poolWaterTex = makePoolWaterTexture(THREE, kit.disposables);
    const poolWaterMat = kit.track(new THREE.MeshStandardMaterial({
      map: poolWaterTex,
      emissive: 0x129da8,
      emissiveIntensity: 0.58,
      roughness: 0.14,
      metalness: 0.16,
    }));
    ctx.poolWaters.push({ tex: poolWaterTex, mat: poolWaterMat });
    kit.box(g, Math.min(W, 13.0), 0.04, 7.2, kit.mat.travertineFloor, 0, 0.02, poolCenterZ);
    kit.box(g, 6.0, 0.12, 3.6, kit.mat.quartzWhite, -1.2, 0.09, poolCenterZ - 0.5);
    const poolMesh = kit.box(g, 5.3, 0.06, 2.9, poolWaterMat, -1.2, 0.14, poolCenterZ - 0.5);
    tagInteractive(ctx, poolMesh, 'sonesta_pool_courtyard', 'sonesta_pool_courtyard', '🏊 Sonesta Pool Courtyard');
    kit.cyl(g, 1.42, 0.42, kit.mat.sandstoneWall, 3.4, 0.24, poolCenterZ - 0.5);
    kit.cyl(g, 1.18, 0.08, poolWaterMat, 3.4, 0.44, poolCenterZ - 0.5);
  }

  // Register Interactables (WORLD coordinates!)
  const regInteract = (id, kind, label, prompt, action, lx, ly, lz, radius = 3.2) => {
    const wp = localToWorldXZ(anchor, lx, lz);
    ctx.interactables.push({
      id,
      venueId: 'sonesta',
      kind,
      label,
      prompt,
      action,
      x: wp.x,
      y: anchor.y + ly,
      z: wp.z,
      radius,
    });
  };

  regInteract(
    'sonesta_front_desk',
    'hotel_desk',
    'Sonesta Front Desk',
    '🛎️ Sonesta Front Desk — $509–$552 (5 Nights) · Free F-150 Lot · Book',
    'sonesta_front_desk',
    deskX,
    1.2,
    deskZ + 0.95,
    3.5
  );
  regInteract(
    'sonesta_commons_bar',
    'bar',
    'The Commons Lounge Bar',
    '🥃 The Commons Bar & Bistro — Craft Drinks & Southwest Lounge',
    'sonesta_commons_bar',
    barX - 1.05,
    1.2,
    barZ,
    3.2
  );
  regInteract(
    'sonesta_pool_courtyard',
    'pool',
    'Sonesta Pool Courtyard',
    '🏊 Inspect Pool Courtyard — Heated Turquoise Pool & Hot Tub',
    'sonesta_pool_courtyard',
    poolInteractLX,
    1.1,
    poolInteractLZ,
    4.6
  );
}

// -----------------------------------------------------------------------------
// 6. VENUE 2 — HOLIDAY INN EXPRESS AIRPORT NORTH (#2 Hotel Pick)
// -----------------------------------------------------------------------------
function buildHIEInterior(THREE, kit, ctx) {
  const anchor = ctx.anchors.hie;
  const g = new THREE.Group();
  g.name = 'Interior_hie';
  g.position.set(anchor.x, anchor.y, anchor.z);
  g.rotation.y = anchor.rotY;
  ctx.root.add(g);

  // Inset cleanly inside venues-3d.js hollow lobby cavity (17.6 x 9.6 x 4.3, doorWidth: 5.4)
  const W = anchor.width - 0.16;
  const D = anchor.depth - 0.16;
  const H = anchor.height - 0.06;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const dw = Math.max(3.4, Math.min(anchor.doorWidth - 0.4, 4.4));

  const { ptLight } = kit.buildRoomShell(g, anchor, ctx.colliders, {
    venueId: 'hie',
    width: W,
    depth: D,
    height: H,
    doorWidth: dw,
    floorMat: kit.mat.hieFloor,
    wallMat: kit.mat.crispWhiteWall,
    ceilingMat: kit.mat.crispWhiteWall,
    trimMat: kit.mat.formulaBlue,
    ledMat: kit.mat.coolLed,
    lightColor: 0xeaf4ff,
    lightIntensity: 2.2,
  });
  ctx.lights.push({ light: ptLight, day: 1.7, night: 2.9 });

  // Automatic Glass Entry Doors
  kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
    zLocal: hd - 0.14,
    doorWidth: dw,
    doorHeight: 2.65,
    frameMat: kit.mat.brushedSteel,
    sensorColor: 0x1b88f0,
    venueId: 'hie',
    triggerRadius: 3.85,
  });

  // --- ZONE A: Curved Cobalt-Blue IHG Front Desk (Left Wing -X) ---
  const deskX = -hw + 2.35;
  const deskZ = -0.4;
  // Curved Formula Blue desk pod (cylinder centerpiece + twin side wings)
  kit.cyl(g, 0.95, 1.04, kit.mat.formulaBlue, deskX, 0.56, deskZ);
  kit.cyl(g, 1.02, 0.08, kit.mat.quartzWhite, deskX, 1.10, deskZ);
  kit.box(g, 0.85, 1.04, 3.4, kit.mat.formulaBlue, deskX - 0.35, 0.56, deskZ);
  kit.box(g, 0.96, 0.08, 3.55, kit.mat.quartzWhite, deskX - 0.35, 1.10, deskZ);
  // Glowing blue LED toe-kick strip
  kit.box(g, 0.08, 0.09, 3.45, kit.mat.formulaBlueBright, deskX + 0.14, 0.11, deskZ);
  kit.addMonitorSetup(g, deskX - 0.18, 1.14, deskZ - 0.65, Math.PI * 0.5);
  kit.addMonitorSetup(g, deskX - 0.18, 1.14, deskZ + 0.65, Math.PI * 0.5);

  // Formula Blue vertical accent wall behind desk
  kit.box(g, 0.08, H - 0.25, 4.8, kit.mat.formulaBlue, -hw + 0.30, H * 0.5, deskZ);
  const hieDeskTex = makeSignTexture(THREE, kit.disposables, {
    width: 1024,
    height: 320,
    bg: '#004687',
    bg2: '#0068c2',
    border: '#59b5ff',
    borderWidth: 10,
    lines: [
      { text: 'HOLIDAY INN EXPRESS', y: 0.34, font: '800 66px "Space Grotesk", sans-serif', color: '#ffffff' },
      { text: 'PHOENIX AIRPORT NORTH · 800 N 44TH ST', y: 0.63, font: '700 28px "JetBrains Mono", monospace', color: '#9ed5ff' },
      { text: '$669 (5 NIGHTS) · FREE HOT BREAKFAST & FREE LOT', y: 0.84, font: '700 24px "JetBrains Mono", monospace', color: '#ffdf78' },
    ],
  });
  kit.makeSignMesh(g, 4.1, 1.28, hieDeskTex, {
    x: -hw + 0.38,
    y: 2.52,
    z: deskZ,
    ry: Math.PI * 0.5,
    emissiveIntensity: 0.55,
  });

  // --- ZONE B: Walk-In Express Start Hot Breakfast Bar (Rear & Right Wing) ---
  const bfastZ = -hd + 1.25;
  const bfastW = Math.min(8.6, W * 0.58);
  const bfastX = 1.65;

  // Granite buffet counter + light oak cabinet front
  kit.box(g, bfastW, 0.96, 1.05, kit.mat.lightOak, bfastX, 0.52, bfastZ);
  kit.box(g, bfastW + 0.12, 0.09, 1.18, kit.mat.graniteDark, bfastX, 1.03, bfastZ);

  // 1) Cinnamon-Roll Illuminated Glass Warmer Case (Left of counter)
  const warmX = bfastX - bfastW * 0.34;
  kit.box(g, 1.25, 0.14, 0.74, kit.mat.brushedSteel, warmX, 1.14, bfastZ);
  kit.box(g, 1.16, 0.58, 0.66, kit.mat.glassClear, warmX, 1.50, bfastZ);
  // Golden warm glowing cinnamon roll trays inside!
  const rollGlowMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xffc66e,
    emissive: 0xff9b2e,
    emissiveIntensity: 1.35,
    roughness: 0.35,
  }));
  kit.box(g, 0.96, 0.12, 0.48, rollGlowMat, warmX, 1.32, bfastZ);
  kit.box(g, 0.96, 0.12, 0.48, rollGlowMat, warmX, 1.58, bfastZ);
  ctx.actionHooks.hieWarmerMat = rollGlowMat;

  // 2) Signature 1-Touch Automatic Pancake Machine (Center of counter!)
  const panX = bfastX;
  kit.box(g, 0.92, 0.56, 0.68, kit.mat.brushedSteel, panX, 1.35, bfastZ);
  kit.box(g, 0.72, 0.12, 0.24, kit.mat.gunmetal, panX, 1.16, bfastZ + 0.30);
  const panBtnMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0x1ee68a,
    emissive: 0x1ee68a,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  }));
  kit.cyl(g, 0.07, 0.04, panBtnMat, panX + 0.24, 1.48, bfastZ + 0.36, Math.PI * 0.5, 0, 0);
  ctx.actionHooks.hiePancakeMat = panBtnMat;
  // Stack of white plates beside pancake machine
  kit.cyl(g, 0.16, 0.22, kit.mat.quartzWhite, panX + 0.72, 1.18, bfastZ + 0.10);

  // 3) Twin Brushed Stainless Coffee Urns (Right of counter)
  const urnX = bfastX + bfastW * 0.33;
  kit.cyl(g, 0.20, 0.62, kit.mat.chrome, urnX - 0.32, 1.38, bfastZ - 0.05);
  kit.cyl(g, 0.20, 0.62, kit.mat.chrome, urnX + 0.32, 1.38, bfastZ - 0.05);
  kit.box(g, 0.06, 0.12, 0.14, kit.mat.gunmetal, urnX - 0.32, 1.24, bfastZ + 0.18);
  kit.box(g, 0.06, 0.12, 0.14, kit.mat.gunmetal, urnX + 0.32, 1.24, bfastZ + 0.18);

  // Express Start Header Sign above breakfast bar (0.06m clear of rear wall!)
  const bfastSignTex = makeSignTexture(THREE, kit.disposables, {
    width: 1024,
    height: 256,
    bg: '#005daa',
    bg2: '#127ce0',
    border: '#ffd35c',
    borderWidth: 8,
    lines: [
      { text: 'EXPRESS START · FREE HOT BREAKFAST BAR', y: 0.38, font: '800 44px "Space Grotesk", sans-serif', color: '#ffffff' },
      { text: 'HOT CINNAMON ROLLS · 1-TOUCH PANCAKES · FRESH COFFEE', y: 0.74, font: '700 24px "JetBrains Mono", monospace', color: '#ffe58f' },
    ],
  });
  kit.makeSignMesh(g, 5.4, 1.26, bfastSignTex, {
    x: bfastX,
    y: 2.75,
    z: -hd + 0.32,
    emissiveIntensity: 0.56,
  });

  // Sleek Dining Tables & Formula Blue Booths (Right Wing)
  for (let i = 0; i < 2; i++) {
    const tz = -0.5 + i * 2.55;
    const tx = hw - 2.25;
    // Light-oak dining table
    kit.box(g, 1.45, 0.07, 0.92, kit.mat.lightOak, tx, 0.78, tz);
    kit.cyl(g, 0.07, 0.72, kit.mat.brushedSteel, tx, 0.40, tz);
    kit.box(g, 0.65, 0.04, 0.65, kit.mat.brushedSteel, tx, 0.06, tz);
    // Blue upholstered booth benches flanking table
    kit.box(g, 1.42, 0.46, 0.52, kit.mat.formulaBlue, tx, 0.27, tz - 0.82);
    kit.box(g, 1.42, 0.52, 0.14, kit.mat.formulaBlue, tx, 0.74, tz - 1.02);
    kit.box(g, 1.42, 0.46, 0.52, kit.mat.formulaBlue, tx, 0.27, tz + 0.82);
    kit.box(g, 1.42, 0.52, 0.14, kit.mat.formulaBlue, tx, 0.74, tz + 1.02);
  }

  // Formula Blue Acoustic Slat Accent Wall on Right Wall + Weather TV + Lounge Chairs + Cereal Dispensers
  for (let s = 0; s < 6; s++) {
    kit.box(g, 0.07, 2.8, 0.18, kit.mat.formulaBlue, hw - 0.30, 1.85, -2.0 + s * 0.95);
  }
  // Dual clear cereal hoppers on Express Start counter
  kit.cyl(g, 0.14, 0.48, kit.mat.glassClear, warmX + 1.15, 1.34, bfastZ - 0.12);
  kit.cyl(g, 0.14, 0.48, kit.mat.glassClear, warmX + 1.52, 1.34, bfastZ - 0.12);
  kit.cyl(g, 0.15, 0.06, kit.mat.chrome, warmX + 1.15, 1.60, bfastZ - 0.12);
  kit.cyl(g, 0.15, 0.06, kit.mat.chrome, warmX + 1.52, 1.60, bfastZ - 0.12);

  // Wall-mounted Phoenix Weather & Breakfast Hours TV on right accent wall
  const hieTvTex = makeSignTexture(THREE, kit.disposables, {
    width: 640,
    height: 360,
    bg: '#0c1f3a',
    bg2: '#143c6e',
    border: '#3fa9ff',
    borderWidth: 8,
    lines: [
      { text: 'PHOENIX, AZ · 72°F SUNNY', y: 0.30, font: '800 38px "Space Grotesk", sans-serif', color: '#ffe57a' },
      { text: 'FREE HOT BREAKFAST · 6:00–9:30 AM', y: 0.58, font: '700 24px "JetBrains Mono", monospace', color: '#ffffff' },
      { text: 'SKYTRAIN 44TH ST · 0.7 MI · FREE LOT', y: 0.82, font: '700 20px "JetBrains Mono", monospace', color: '#8ad4ff' },
    ],
  });
  kit.box(g, 0.10, 1.18, 2.02, kit.mat.obsidianWall, hw - 0.36, 2.15, 0.8);
  kit.makeSignMesh(g, 1.88, 1.06, hieTvTex, {
    x: hw - 0.46,
    y: 2.15,
    z: 0.8,
    ry: -Math.PI * 0.5,
    emissiveIntensity: 0.62,
  });

  kit.addLoungeChair(g, -1.65, 2.55, Math.PI * 0.78, kit.mat.formulaBlue, kit.mat.lightOak);
  kit.addLoungeChair(g, 1.65, 2.55, -Math.PI * 0.78, kit.mat.leatherCharcoal, kit.mat.lightOak);
  // Light-oak center communal charging table
  kit.box(g, 1.5, 0.07, 0.78, kit.mat.lightOak, 0, 0.48, 2.45);
  kit.box(g, 1.25, 0.38, 0.56, kit.mat.brushedSteel, 0, 0.24, 2.45);

  tagInteractive(
    ctx,
    kit.box(g, 1.55, 1.15, 3.6, kit.mat.formulaBlue, deskX - 0.1, 0.58, deskZ),
    'hie_front_desk',
    'hie_front_desk',
    '🛎️ HIE Front Desk'
  ).visible = false;
  tagInteractive(
    ctx,
    kit.box(g, bfastW, 1.4, 1.3, kit.mat.graniteDark, bfastX, 0.72, bfastZ),
    'hie_breakfast_bar',
    'hie_breakfast_bar',
    '🥞 Express Start Hot Breakfast Bar'
  ).visible = false;

  const regInteract = (id, kind, label, prompt, action, lx, ly, lz, radius = 3.2) => {
    const wp = localToWorldXZ(anchor, lx, lz);
    ctx.interactables.push({
      id,
      venueId: 'hie',
      kind,
      label,
      prompt,
      action,
      x: wp.x,
      y: anchor.y + ly,
      z: wp.z,
      radius,
    });
  };

  regInteract(
    'hie_front_desk',
    'hotel_desk',
    'HIE Front Desk',
    '🛎️ HIE Front Desk — $669 (5 Nights) · Free Hot Breakfast & Lot · Book',
    'hie_front_desk',
    deskX + 1.05,
    1.2,
    deskZ,
    3.5
  );
  regInteract(
    'hie_breakfast_bar',
    'breakfast',
    'Express Start Hot Breakfast Bar',
    '🥞 Inspect Free Hot Breakfast Bar — Cinnamon Rolls, Pancakes & Coffee',
    'hie_breakfast_bar',
    bfastX,
    1.25,
    bfastZ + 1.15,
    3.6
  );
}

// -----------------------------------------------------------------------------
// 7. VENUE 3 — PHOENIX CONVENTION CENTER NORTH (AmericaFest 2026)
// -----------------------------------------------------------------------------
function buildPCCInterior(THREE, kit, ctx) {
  const anchor = ctx.anchors.pcc;
  const g = new THREE.Group();
  g.name = 'Interior_pcc';
  g.position.set(anchor.x, anchor.y, anchor.z);
  g.rotation.y = anchor.rotY;
  ctx.root.add(g);

  // Inset cleanly inside venues-3d.js hollow glass atrium cavity (19.2 x 12.4 x 7.0, doorWidth: 10.4!)
  const W = anchor.width - 0.16;
  const D = anchor.depth - 0.16;
  const H = anchor.height - 0.06;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const shellDoorW = Math.max(4.4, Math.min(anchor.doorWidth - 0.4, W - 2.0));
  const slidingDoorW = Math.min(4.8, shellDoorW - 0.4);

  const { ptLight } = kit.buildRoomShell(g, anchor, ctx.colliders, {
    venueId: 'pcc',
    width: W,
    depth: D,
    height: H,
    doorWidth: shellDoorW,
    floorMat: kit.mat.terrazzoFloor,
    wallMat: kit.mat.sandstoneWall,
    ceilingMat: kit.mat.creamStucco,
    trimMat: kit.mat.copper,
    ledMat: kit.mat.warmLed,
    lightColor: 0xfff0d4,
    lightIntensity: 2.5,
  });
  ctx.lights.push({ light: ptLight, day: 1.9, night: 3.1 });

  // Open Glass Atrium Automatic Sliding Doors off N 3rd St + Flanking Clear Glass Sidelights
  kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
    zLocal: hd - 0.14,
    doorWidth: slidingDoorW,
    doorHeight: 3.1,
    frameMat: kit.mat.copper,
    sensorColor: 0x1ee5d8,
    venueId: 'pcc',
    triggerRadius: 4.1,
  });
  const sideGlassW = Math.max(0.2, (shellDoorW - slidingDoorW) * 0.5 - 0.14);
  if (sideGlassW > 0.3) {
    const sgX = slidingDoorW * 0.5 + 0.14 + sideGlassW * 0.5;
    kit.box(g, sideGlassW, 3.1, 0.06, kit.mat.glassClear, -sgX, 1.59, hd - 0.14);
    kit.box(g, sideGlassW, 3.1, 0.06, kit.mat.glassClear, sgX, 1.59, hd - 0.14);
  }

  // Grand Canyon Striated Sandstone Columns + Gleaming Arizona Copper Bands & Suspended Ceiling Kites
  const colPositions = [
    [-hw + 1.8, hd - 3.0],
    [hw - 1.8, hd - 3.0],
    [-hw + 1.8, -hd + 3.2],
    [hw - 1.8, -hd + 3.2],
  ];
  for (let i = 0; i < colPositions.length; i++) {
    const [cx, cz] = colPositions[i];
    kit.box(g, 0.85, H - 0.15, 0.85, kit.mat.sandstoneWall, cx, H * 0.5, cz);
    kit.box(g, 0.96, 0.34, 0.96, kit.mat.copper, cx, 2.4, cz);
    kit.box(g, 0.96, 0.24, 0.96, kit.mat.copper, cx, H - 0.9, cz);
  }
  // Copper acoustic wave kites suspended from ceiling
  for (let k = -1; k <= 1; k++) {
    kit.box(g, W * 0.50, 0.08, 1.45, kit.mat.copper, 0, H - 0.58, k * 3.1, 0.12 * (k % 2 === 0 ? 1 : -1), 0, 0);
  }

  // --- ZONE A: Clear-Bag Security Screening Lanes (Front-Center Concourse) ---
  const secZ = hd - 3.7;
  // Twin walkable stainless magnetometer portals leaving >= 2.8m clear center walk!
  const magMatLed = kit.track(new THREE.MeshStandardMaterial({
    color: 0x1ee68a,
    emissive: 0x14d67c,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  }));
  ctx.actionHooks.pccMagLedMat = magMatLed;

  const buildMagPortal = (px) => {
    // Non-overlapping upright columns (y = 0.04..2.30) + cleanly overhanging top cap (y = 2.318..2.578) — ZERO coplanar Z-fighting!
    kit.box(g, 0.22, 2.26, 0.72, kit.mat.brushedSteel, px - 0.72, 1.17, secZ);
    kit.box(g, 0.22, 2.26, 0.72, kit.mat.brushedSteel, px + 0.72, 1.17, secZ);
    kit.box(g, 1.74, 0.26, 0.78, kit.mat.gunmetal, px, 2.448, secZ);
    kit.box(g, 1.12, 0.07, 0.06, magMatLed, px, 2.448, secZ + 0.43);
  };
  buildMagPortal(-2.25);
  buildMagPortal(2.25);

  // Flanking X-Ray screening conveyor tunnel (left of left portal)
  const xrayX = -4.65;
  kit.box(g, 1.10, 0.84, 2.8, kit.mat.gunmetal, xrayX, 0.46, secZ);
  kit.box(g, 1.18, 1.02, 1.28, kit.mat.brushedSteel, xrayX, 1.38, secZ);
  kit.box(g, 0.92, 0.88, 0.06, kit.mat.obsidianWall, xrayX, 1.34, secZ + 0.68);
  kit.addMonitorSetup(g, xrayX + 0.72, 0.92, secZ - 0.35, Math.PI * 0.25);

  // Walkable queue stanchions guiding neatly into the lanes (wide open center walk >= 2.8m!)
  const stanchionPts = [
    [-3.75, secZ + 1.85],
    [-3.75, secZ + 0.75],
    [3.75, secZ + 1.85],
    [3.75, secZ + 0.75],
  ];
  for (let i = 0; i < stanchionPts.length; i++) {
    const [sx, sz] = stanchionPts[i];
    kit.cyl(g, 0.16, 0.04, kit.mat.chrome, sx, 0.06, sz);
    kit.cyl(g, 0.035, 0.96, kit.mat.chrome, sx, 0.54, sz);
  }
  kit.box(g, 0.04, 0.06, 1.1, kit.mat.formulaBlue, -3.75, 0.92, secZ + 1.3);
  kit.box(g, 0.04, 0.06, 1.1, kit.mat.formulaBlue, 3.75, 0.92, secZ + 1.3);

  // Crisp Standing Sign: CLEAR BAGS ONLY <= 12"x6"x12" · NO BACKPACKS · NO BAG CHECK
  const clearBagX = 4.65;
  const clearBagZ = secZ + 0.75;
  kit.box(g, 1.56, 0.08, 0.62, kit.mat.gunmetal, clearBagX, 0.08, clearBagZ);
  kit.box(g, 1.48, 2.02, 0.14, kit.mat.gunmetal, clearBagX, 1.12, clearBagZ);
  const clearBagTex = makeSignTexture(THREE, kit.disposables, {
    width: 768,
    height: 1024,
    bg: '#0c1a30',
    bg2: '#15294a',
    border: '#ff424c',
    borderWidth: 16,
    topBarColor: '#d91e28',
    topBarH: 38,
    lines: [
      { text: 'SECURITY SCREENING', y: 0.14, font: '800 44px "JetBrains Mono", monospace', color: '#ffd166' },
      { text: 'CLEAR BAGS ONLY', y: 0.30, font: '900 66px "Space Grotesk", sans-serif', color: '#ffffff' },
      { text: '≤ 12" × 6" × 12"', y: 0.44, font: '900 72px "JetBrains Mono", monospace', color: '#58f0b8' },
      { text: 'NO BACKPACKS', y: 0.62, font: '900 58px "Space Grotesk", sans-serif', color: '#ff646e' },
      { text: 'NO BAG CHECK', y: 0.74, font: '900 54px "Space Grotesk", sans-serif', color: '#ff646e' },
      { text: 'AMERICAFEST · PCC NORTH', y: 0.89, font: '700 28px "JetBrains Mono", monospace', color: '#b4d0f5' },
    ],
  });
  kit.makeSignMesh(g, 1.34, 1.84, clearBagTex, {
    x: clearBagX,
    y: 1.14,
    z: clearBagZ + 0.115, // >= 0.045m proud of frame!
    emissiveIntensity: 0.56,
  });

  // --- ZONE B: AmericaFest 2026 Registration & Badge Pickup Counter (Right Wing +X) ---
  const regX = hw - 2.35;
  const regZ = -0.8;
  const regLen = Math.min(6.4, D * 0.42);
  kit.box(g, 1.05, 1.06, regLen, kit.mat.formulaBlue, regX, 0.57, regZ);
  kit.box(g, 1.18, 0.08, regLen + 0.14, kit.mat.quartzWhite, regX, 1.12, regZ);
  kit.box(g, 0.08, 0.14, regLen - 0.1, kit.mat.crimsonLed, regX - 0.56, 0.88, regZ);
  // Check-in terminals + badge printer cubes
  kit.addMonitorSetup(g, regX + 0.12, 1.16, regZ - 1.6, -Math.PI * 0.5);
  kit.addMonitorSetup(g, regX + 0.12, 1.16, regZ + 0.0, -Math.PI * 0.5);
  kit.addMonitorSetup(g, regX + 0.12, 1.16, regZ + 1.6, -Math.PI * 0.5);

  // Glowing Red/White/Blue AmericaFest Backdrop on Right Wall
  const amfestTex = makeAmFestBackdropTexture(THREE, kit.disposables);
  kit.makeSignMesh(g, 6.2, 3.0, amfestTex, {
    x: hw - 0.32,
    y: 2.95,
    z: regZ,
    ry: -Math.PI * 0.5,
    emissiveIntensity: 0.62,
  });

  // --- ZONE C: Illuminated Main Stage Hall Entry Portals (Rear Wall -Z) ---
  const portalZ = -hd + 0.55;
  // Grand header marquee spanning twin hall entry portals
  kit.box(g, 10.6, 1.65, 0.42, kit.mat.gunmetal, 0, 4.45, portalZ);
  const hallTex = makeSignTexture(THREE, kit.disposables, {
    width: 1024,
    height: 220,
    bg: '#0c1830',
    bg2: '#1a2d54',
    border: '#d61e2a',
    borderWidth: 10,
    lines: [
      { text: 'AMERICAFEST 2026 · NORTH BLDG LOWER LEVEL', y: 0.38, font: '900 38px "Space Grotesk", sans-serif', color: '#ffffff' },
      { text: 'MAIN STAGE HALL ENTRY · DEC 17–20 · DOORS OPEN', y: 0.74, font: '700 24px "JetBrains Mono", monospace', color: '#6ff2c2' },
    ],
  });
  kit.makeSignMesh(g, 10.1, 1.44, hallTex, {
    x: 0,
    y: 4.45,
    z: portalZ + 0.26,
    emissiveIntensity: 0.68,
  });

  // Twin illuminated copper/steel hall portal arches + skylight ceiling ribs
  const portalXs = [-2.75, 2.75];
  for (let i = 0; i < portalXs.length; i++) {
    const px = portalXs[i];
    kit.box(g, 0.34, 3.55, 0.55, kit.mat.copper, px - 1.65, 1.82, portalZ);
    kit.box(g, 0.34, 3.55, 0.55, kit.mat.copper, px + 1.65, 1.82, portalZ);
    kit.box(g, 3.64, 0.28, 0.58, kit.mat.copper, px, 3.55, portalZ);
    // Warm recessed stage glow behind each portal
    const portalGlow = kit.box(g, 2.95, 3.35, 0.08, i === 0 ? kit.mat.formulaBlueBright : kit.mat.crimsonLed, px, 1.72, portalZ - 0.18);
    tagInteractive(ctx, portalGlow, 'pcc_main_hall', 'pcc_main_hall', '🎤 AmericaFest Main Stage Hall');
  }
  // Badge lanyard organizer rack on Registration counter
  kit.box(g, 0.24, 0.42, 0.85, kit.mat.gunmetal, regX - 0.28, 1.35, regZ + 2.45);
  kit.box(g, 0.06, 0.28, 0.74, kit.mat.crimsonLed, regX - 0.42, 1.36, regZ + 2.45);

  tagInteractive(
    ctx,
    kit.box(g, 1.56, 2.1, 0.65, kit.mat.gunmetal, clearBagX, 1.1, clearBagZ),
    'pcc_clear_bag',
    'pcc_clear_bag',
    '🎒 Clear-Bag Security Rules'
  ).visible = false;
  tagInteractive(
    ctx,
    kit.box(g, 1.25, 1.2, regLen, kit.mat.formulaBlue, regX, 0.62, regZ),
    'pcc_badge_checkin',
    'pcc_badge_checkin',
    '🎟️ AmericaFest Badge Check-In'
  ).visible = false;

  // Diagonal architectural escalator feature along Left Wall (-X)
  kit.box(g, 1.85, 0.24, 6.2, kit.mat.brushedSteel, -hw + 1.85, 1.65, -1.2, -0.36, 0, 0);
  kit.box(g, 0.12, 0.92, 6.2, kit.mat.glassClear, -hw + 0.96, 2.18, -1.2, -0.36, 0, 0);
  kit.box(g, 0.12, 0.92, 6.2, kit.mat.glassClear, -hw + 2.74, 2.18, -1.2, -0.36, 0, 0);

  const regInteract = (id, kind, label, prompt, action, lx, ly, lz, radius = 3.6) => {
    const wp = localToWorldXZ(anchor, lx, lz);
    ctx.interactables.push({
      id,
      venueId: 'pcc',
      kind,
      label,
      prompt,
      action,
      x: wp.x,
      y: anchor.y + ly,
      z: wp.z,
      radius,
    });
  };

  regInteract(
    'pcc_clear_bag',
    'security',
    'Clear-Bag Security Rules',
    '🎒 Verify Clear-Bag Security Rules — ≤ 12"×6"×12" · No Backpacks · No Bag Check',
    'pcc_clear_bag',
    clearBagX - 1.0,
    1.3,
    clearBagZ + 0.6,
    4.0
  );
  regInteract(
    'pcc_badge_checkin',
    'checkin',
    'AmericaFest Badge Check-In',
    '🎟️ View Badge Check-In & Schedule — Wed 1–7 PM · Reg Closed Sun · $200 Lost Fee',
    'pcc_badge_checkin',
    regX - 1.35,
    1.3,
    regZ,
    4.0
  );
  regInteract(
    'pcc_main_hall',
    'hall',
    'AmericaFest Main Stage Hall',
    '🎤 AmericaFest Main Stage Hall — North Bldg Lower Level (Dec 17–20)',
    'pcc_main_hall',
    0,
    1.5,
    portalZ + 1.8,
    4.2
  );
}

// -----------------------------------------------------------------------------
// 8. VENUE 4 — CENTRAL STATION GARAGE (300 N Central Ave · 8'2" BOOKED!)
//    Walkable & Drivable W Polk St Ramp Deck + Animated QR Gate Arm + Glass Lobby
// -----------------------------------------------------------------------------
function buildCentralStationInterior(THREE, kit, ctx) {
  const anchor = ctx.anchors.garage;
  const g = new THREE.Group();
  g.name = 'Interior_garage';
  g.position.set(anchor.x, anchor.y, anchor.z);
  g.rotation.y = anchor.rotY;
  ctx.root.add(g);

  // Inset cleanly inside venues-3d.js hollow W Polk St ramp bay (15.6 x 14.4 x 4.3, doorWidth: 10.0)
  const W = anchor.width - 0.16;
  const D = anchor.depth - 0.16;
  const H = anchor.height - 0.06;
  const hw = W * 0.5;
  const hd = D * 0.5;

  // Split footprint cleanly:
  //   Left / Center (-hw .. +2.25): Walkable & Drivable W Polk St Garage Entry Deck (~10.0m wide!)
  //   Right Wing (+2.25 .. +hw): Adjacent Walk-In Glass Lobby of The Maeve / Central Station (~5.45m wide!)
  const splitX = Math.min(2.25, hw * 0.30);
  const deckW = splitX - (-hw);
  const deckCenterX = (-hw + splitX) * 0.5;
  const lobbyW = hw - splitX;
  const lobbyCenterX = (splitX + hw) * 0.5;

  // --- ZONE A: Walkable & Drivable W Polk St Ramp Entry Deck ---
  // Painted brushed concrete deck floor (y = 0.04, ZERO Z-fighting!)
  kit.box(g, deckW, 0.04, D, kit.mat.garageDeck, deckCenterX, 0.02, 0);
  // Concrete ceiling slab over ramp bay + cool LED strip fixtures
  kit.box(g, deckW, 0.16, D, kit.mat.concreteGray, deckCenterX, H, 0);
  for (let lz = -hd + 2.8; lz <= hd - 2.6; lz += 4.2) {
    kit.box(g, 3.6, 0.08, 0.28, kit.mat.coolLed, deckCenterX, H - 0.12, lz);
  }
  const deckLight = new THREE.PointLight(0xeef6ff, 2.2, 22, 1.5);
  deckLight.position.set(deckCenterX, H - 0.65, 0.8);
  g.add(deckLight);
  ctx.lights.push({ light: deckLight, day: 1.6, night: 2.9 });

  // Outer Left Concrete Wall & Rear Ramp Wall (Front +Z stays 100% WIDE OPEN for F-150 & walking!)
  kit.box(g, 0.28, H, D, kit.mat.concreteGray, -hw + 0.14, H * 0.5, 0);
  addLocalCollider(ctx.colliders, anchor, -hw - 0.05, -hw + 0.32, -hd, hd, 'garage', 'Garage West Wall');

  kit.box(g, deckW, H, 0.28, kit.mat.concreteGray, deckCenterX, H * 0.5, -hd + 0.14);
  addLocalCollider(ctx.colliders, anchor, -hw, splitX, -hd - 0.05, -hd + 0.32, 'garage', 'Garage Rear Wall');

  // Structural concrete columns with yellow/black safety bumper bases along side edges (leaving >= 8m center lane!)
  const colXs = [-hw + 0.85, splitX - 0.72];
  const colZs = [hd - 1.4, -0.5, -hd + 2.4];
  for (let ix = 0; ix < colXs.length; ix++) {
    for (let iz = 0; iz < colZs.length; iz++) {
      kit.box(g, 0.62, H - 0.15, 0.62, kit.mat.concreteGray, colXs[ix], H * 0.5, colZs[iz]);
      kit.box(g, 0.68, 1.15, 0.68, kit.mat.yellowBlackStripe, colXs[ix], 0.62, colZs[iz]);
    }
  }

  // Bright Overhead 8'2" CLEARANCE Hanging Steel Bar (hanging cleanly at y = 2.88m so F-150 clears easily!)
  const barZ = hd - 1.35;
  const barSpan = Math.min(8.2, deckW - 2.4);
  const barY = 2.98;
  // Twin steel suspension chains
  kit.cyl(g, 0.025, H - barY, kit.mat.brushedSteel, deckCenterX - barSpan * 0.42, (H + barY) * 0.5, barZ);
  kit.cyl(g, 0.025, H - barY, kit.mat.brushedSteel, deckCenterX + barSpan * 0.42, (H + barY) * 0.5, barZ);
  // Illuminated green clearance beam
  kit.box(g, barSpan, 0.44, 0.26, kit.mat.gunmetal, deckCenterX, barY, barZ);
  kit.box(g, barSpan + 0.08, 0.08, 0.30, kit.mat.emeraldLed, deckCenterX, barY - 0.22, barZ);
  const clearTex = makeSignTexture(THREE, kit.disposables, {
    width: 1024,
    height: 160,
    bg: '#083b24',
    bg2: '#0d5937',
    border: '#1ee68a',
    borderWidth: 10,
    lines: [
      { text: '8\'2" CLEARANCE — F-150 CLEARS BY 1\'10"', y: 0.52, font: '900 44px "Space Grotesk", sans-serif', color: '#ffffff' },
    ],
  });
  kit.makeSignMesh(g, barSpan - 0.25, 0.38, clearTex, {
    x: deckCenterX,
    y: barY,
    z: barZ + 0.175,
    emissiveIntensity: 0.72,
  });
  kit.makeSignMesh(g, barSpan - 0.25, 0.38, clearTex, {
    x: deckCenterX,
    y: barY,
    z: barZ - 0.175,
    ry: Math.PI,
    emissiveIntensity: 0.62,
  });

  // --- ANIMATED 3D RED/WHITE STRIPED ENTRY GATE ARM + PARKWHIZ QR SCANNER KIOSK ---
  // Positioned 3.45m deeper behind the hanging 8'2" clearance beam so lifted arm NEVER clips bar or ceiling!
  const gateZ = hd - 4.8;
  const kioskX = deckCenterX - barSpan * 0.42;

  // Motorized Gate Operator Pedestal
  kit.box(g, 0.52, 1.12, 0.52, kit.mat.gunmetal, kioskX, 0.60, gateZ);
  kit.box(g, 0.56, 0.12, 0.56, kit.mat.brushedSteel, kioskX, 1.18, gateZ);
  kit.box(g, 0.54, 0.24, 0.54, kit.mat.yellowBlackStripe, kioskX, 0.16, gateZ);

  // Hinged 3D Red/White Striped Barrier Arm Pivot (pivots cleanly from 0° -> +68° around local Z; tip max Y = 3.81m << 4.16m ceiling!)
  const armLen = Math.min(3.05, Math.max(2.65, (H - 1.35) / Math.sin((68 * Math.PI) / 180)));
  const gatePivot = new THREE.Group();
  gatePivot.name = 'CentralStationGateArmPivot';
  gatePivot.position.set(kioskX + 0.24, 0.96, gateZ);
  g.add(gatePivot);

  // Metal pivot clamp hub
  kit.cyl(gatePivot, 0.11, 0.24, kit.mat.brushedSteel, 0, 0, 0, Math.PI * 0.5, 0, 0);
  // Striped aluminum boom extending along +X across the entry lane
  kit.box(gatePivot, armLen, 0.13, 0.06, kit.mat.redWhiteStripe, armLen * 0.5, 0, 0);
  // Under-arm glowing LED strip (switches Amber -> Emerald Green when verified!)
  const gateArmLedMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xffb020,
    emissive: 0xff9a12,
    emissiveIntensity: 1.75,
    roughness: 0.2,
  }));
  kit.box(gatePivot, armLen - 0.25, 0.035, 0.075, gateArmLedMat, armLen * 0.5, -0.075, 0);

  // ParkWhiz QR Scanner Kiosk mounted just ahead of the gate pedestal (+Z driver window side)
  const scanZ = gateZ + 1.05;
  kit.box(g, 0.54, 1.46, 0.46, kit.mat.gunmetal, kioskX, 0.77, scanZ);
  kit.box(g, 0.48, 0.26, 0.12, kit.mat.obsidianWall, kioskX, 0.88, scanZ + 0.22); // optical QR reader recess
  // Subtle scanning laser slit inside optical window
  const qrLaserMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xffb020,
    emissive: 0xffa014,
    emissiveIntensity: 1.9,
    roughness: 0.15,
  }));
  kit.box(g, 0.34, 0.03, 0.04, qrLaserMat, kioskX, 0.88, scanZ + 0.29);

  // Top Beacon Status LED Dome (Amber -> Bright Emerald Green!)
  const kioskLedMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xffb020,
    emissive: 0xff9e18,
    emissiveIntensity: 2.0,
    roughness: 0.18,
  }));
  const beaconMesh = new THREE.Mesh(kit.geo.sphere, kioskLedMat);
  beaconMesh.scale.set(0.22, 0.20, 0.22);
  beaconMesh.position.set(kioskX, 1.58, scanZ);
  g.add(beaconMesh);

  // Live Swappable Kiosk LCD Display (Amber 'SCAN PARKWHIZ PASS' -> Emerald 'PASS VERIFIED ✓')
  const kioskTexPending = makeGarageKioskScreenTexture(THREE, kit.disposables, { verified: false });
  const kioskTexVerified = makeGarageKioskScreenTexture(THREE, kit.disposables, { verified: true });
  const kioskScreenMat = kit.track(new THREE.MeshStandardMaterial({
    map: kioskTexPending,
    emissive: 0xffffff,
    emissiveMap: kioskTexPending,
    emissiveIntensity: 0.78,
    roughness: 0.24,
  }));
  const kioskScreen = new THREE.Mesh(kit.geo.plane, kioskScreenMat);
  kioskScreen.scale.set(0.46, 0.36, 1);
  kioskScreen.position.set(kioskX, 1.24, scanZ + 0.275); // >= 0.045m proud of kiosk face!
  g.add(kioskScreen);

  // Wire animated gate arm controller (max +68° guarantees >= 0.35m clearance below ceiling slab & zero overlap with 8'2" bar!)
  ctx.garageGate = {
    pivot: gatePivot,
    angle: 0,
    targetAngle: 0,
    maxAngleRad: (68 * Math.PI) / 180,
    armLen,
    pivotY: 0.96,
    open: false,
    armLedMat: gateArmLedMat,
    kioskLedMat,
    qrLaserMat,
    screenMat: kioskScreenMat,
    texPending: kioskTexPending,
    texVerified: kioskTexVerified,
  };

  // Rear Ramp Deck Wall Signage: BOOKED THU-SUN 4x24 HR
  const rearRampTex = makeSignTexture(THREE, kit.disposables, {
    width: 1024,
    height: 256,
    bg: '#10241b',
    border: '#1ee68a',
    borderWidth: 10,
    lines: [
      { text: 'CENTRAL STATION GARAGE · 300 N CENTRAL AVE', y: 0.34, font: '800 38px "Space Grotesk", sans-serif', color: '#ffffff' },
      { text: 'BOOKED: THU–SUN 4×24 HR · NO SAT ARENA SURGE', y: 0.70, font: '800 30px "JetBrains Mono", monospace', color: '#1ee68a' },
    ],
  });
  kit.makeSignMesh(g, 7.8, 1.85, rearRampTex, {
    x: deckCenterX,
    y: 2.55,
    z: -hd + 0.34,
    emissiveIntensity: 0.54,
  });

  // --- ZONE B: Adjacent Walk-In Glass Lobby of The Maeve / Central Station (+X Wing) ---
  // Clean modern terrazzo floor (y = 0.04)
  kit.box(g, lobbyW, 0.04, D, kit.mat.terrazzoFloor, lobbyCenterX, 0.02, 0);
  kit.box(g, lobbyW, 0.16, D, kit.mat.crispWhiteWall, lobbyCenterX, H, 0);
  // White architectural ceiling fins & recessed LEDs
  for (let lz = -hd + 2.2; lz <= hd - 2.0; lz += 2.8) {
    kit.box(g, lobbyW - 0.8, 0.07, 0.24, kit.mat.warmLed, lobbyCenterX, H - 0.12, lz);
  }
  const lobbyLight = new THREE.PointLight(0xfff4e0, 2.0, 16, 1.5);
  lobbyLight.position.set(lobbyCenterX, H - 0.65, 0);
  g.add(lobbyLight);
  ctx.lights.push({ light: lobbyLight, day: 1.5, night: 2.6 });

  // Partition wall between Garage Deck and Glass Lobby (with a wide >= 2.8m open vestibule doorway!)
  const partDoorZ = 1.6;
  const partDoorW = 2.85;
  const segFrontD = Math.max(0.5, hd - (partDoorZ + partDoorW * 0.5));
  const segRearD = Math.max(0.5, (partDoorZ - partDoorW * 0.5) - (-hd));
  kit.box(g, 0.22, H, segFrontD, kit.mat.glassClear, splitX, H * 0.5, hd - segFrontD * 0.5);
  kit.box(g, 0.22, H, segRearD, kit.mat.crispWhiteWall, splitX, H * 0.5, -hd + segRearD * 0.5);
  kit.box(g, 0.24, H - 2.75, partDoorW, kit.mat.crispWhiteWall, splitX, 2.75 + (H - 2.75) * 0.5, partDoorZ);
  addLocalCollider(ctx.colliders, anchor, splitX - 0.14, splitX + 0.14, -hd, partDoorZ - partDoorW * 0.5 - 0.12, 'garage', 'Lobby Partition Rear');

  // Outer Right Wall (+hw) & Rear Lobby Wall (-hd)
  kit.box(g, 0.24, H, D, kit.mat.crispWhiteWall, hw - 0.12, H * 0.5, 0);
  kit.box(g, lobbyW, H, 0.24, kit.mat.crispWhiteWall, lobbyCenterX, H * 0.5, -hd + 0.12);
  addLocalCollider(ctx.colliders, anchor, hw - 0.28, hw + 0.05, -hd, hd, 'garage', 'Maeve Lobby East Wall');
  addLocalCollider(ctx.colliders, anchor, splitX, hw, -hd - 0.05, -hd + 0.28, 'garage', 'Maeve Lobby Rear Wall');

  // Automatic Sliding Glass Front Entry Door into The Maeve Lobby (+Z)
  const lobbyDoorW = Math.min(3.0, lobbyW - 1.6);
  const lobbySideW = Math.max(0.4, (lobbyW - lobbyDoorW) * 0.5);
  kit.box(g, lobbySideW, H, 0.20, kit.mat.glassClear, splitX + lobbySideW * 0.5, H * 0.5, hd - 0.12);
  kit.box(g, lobbySideW, H, 0.20, kit.mat.glassClear, hw - lobbySideW * 0.5, H * 0.5, hd - 0.12);
  kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
    xLocal: lobbyCenterX,
    zLocal: hd - 0.14,
    doorWidth: Math.max(2.7, lobbyDoorW),
    doorHeight: 2.65,
    frameMat: kit.mat.brushedSteel,
    sensorColor: 0x1ee68a,
    venueId: 'garage',
    triggerRadius: 3.85,
  });

  // Illuminated Valley Metro Transit Map Display on East Wall of Glass Lobby
  const transitTex = makeValleyMetroMapTexture(THREE, kit.disposables);
  kit.box(g, 0.14, 2.25, 3.65, kit.mat.gunmetal, hw - 0.30, 1.95, 0.2);
  const transitMesh = kit.makeSignMesh(g, 3.45, 2.08, transitTex, {
    x: hw - 0.42, // >= 0.05m proud of frame!
    y: 1.95,
    z: 0.2,
    ry: -Math.PI * 0.5,
    emissiveIntensity: 0.65,
  });
  tagInteractive(ctx, transitMesh, 'central_station_lobby', 'central_station_lobby', '🚈 Central Station Valley Metro Map');

  // Interactive hit volume on ParkWhiz QR Scanner Kiosk & Gate Pedestal
  tagInteractive(
    ctx,
    kit.box(g, 0.85, 1.65, 1.65, kit.mat.gunmetal, kioskX, 0.88, scanZ - 0.35),
    'scan_garage_qr',
    'scan_garage_qr',
    '📱 Scan ParkWhiz QR Pass'
  ).visible = false;

  // Glowing overhead green EXIT -> W POLK ST sign inside garage deck
  const exitPolkTex = makeSignTexture(THREE, kit.disposables, {
    width: 640,
    height: 160,
    bg: '#092e1d',
    border: '#1ee68a',
    borderWidth: 8,
    lines: [
      { text: 'EXIT → W POLK ST · N CENTRAL AVE', y: 0.52, font: '800 32px "JetBrains Mono", monospace', color: '#5effb7' },
    ],
  });
  kit.makeSignMesh(g, 3.2, 0.72, exitPolkTex, {
    x: deckCenterX,
    y: H - 0.58,
    z: 0.2,
    ry: Math.PI,
    emissiveIntensity: 0.65,
  });

  // Brushed-steel elevator doors on rear wall + modern oak waiting bench + Maeve concierge podium
  kit.box(g, 1.45, 2.35, 0.08, kit.mat.brushedSteel, lobbyCenterX - 1.0, 1.22, -hd + 0.30);
  kit.box(g, 1.45, 2.35, 0.08, kit.mat.brushedSteel, lobbyCenterX + 1.0, 1.22, -hd + 0.30);
  kit.box(g, 2.2, 0.10, 0.62, kit.mat.lightOak, lobbyCenterX, 0.48, -1.6);
  kit.box(g, 0.12, 0.42, 0.54, kit.mat.gunmetal, lobbyCenterX - 0.85, 0.25, -1.6);
  kit.box(g, 0.12, 0.42, 0.54, kit.mat.gunmetal, lobbyCenterX + 0.85, 0.25, -1.6);
  kit.box(g, 0.72, 1.08, 0.55, kit.mat.walnut, splitX + 1.05, 0.58, -1.2);
  kit.box(g, 0.80, 0.07, 0.62, kit.mat.quartzWhite, splitX + 1.05, 1.14, -1.2);

  const regInteract = (id, kind, label, prompt, action, lx, ly, lz, radius = 3.8) => {
    const wp = localToWorldXZ(anchor, lx, lz);
    ctx.interactables.push({
      id,
      venueId: 'garage',
      kind,
      label,
      prompt,
      action,
      x: wp.x,
      y: anchor.y + ly,
      z: wp.z,
      radius,
    });
  };

  regInteract(
    'scan_garage_qr',
    'garage_gate',
    'ParkWhiz QR Gate Scanner',
    '📱 Scan ParkWhiz QR Pass — Lift Central Station 8\'2" Gate Arm',
    'scan_garage_qr',
    deckCenterX - 0.65,
    1.25,
    scanZ + 0.95,
    5.4
  );
  regInteract(
    'central_station_lobby',
    'transit_map',
    'The Maeve / Central Station Lobby',
    '🚈 Central Station Lobby & Valley Metro Transit Map — 6-Min Walk to PCC',
    'central_station_lobby',
    lobbyCenterX + 0.6,
    1.4,
    0.2,
    3.5
  );
}

// -----------------------------------------------------------------------------
// 9. VENUE 5A — CORNISH PASTY CO (7 W Monroe St — Historic Brick Pub)
// -----------------------------------------------------------------------------
function buildCornishPastyInterior(THREE, kit, ctx) {
  const anchor = ctx.anchors.cornish;
  const g = new THREE.Group();
  g.name = 'Interior_cornish';
  g.position.set(anchor.x, anchor.y, anchor.z);
  g.rotation.y = anchor.rotY;
  ctx.root.add(g);

  // Inset cleanly inside venues-3d.js hollow 7 W Monroe brick pub cavity (8.4 x 8.0 x 4.0)
  const W = anchor.width - 0.16;
  const D = anchor.depth - 0.16;
  const H = anchor.height - 0.06;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const dw = Math.max(2.9, Math.min(anchor.doorWidth - 0.3, 3.6));

  const { ptLight } = kit.buildRoomShell(g, anchor, ctx.colliders, {
    venueId: 'cornish',
    width: W,
    depth: D,
    height: H,
    doorWidth: dw,
    floorMat: kit.mat.pubWoodFloor,
    wallMat: kit.mat.brickWall,
    ceilingMat: kit.mat.darkPubWood,
    trimMat: kit.mat.darkPubWood,
    ledMat: kit.mat.edisonBulb,
    lightColor: 0xffc173,
    lightIntensity: 2.1,
  });
  ctx.lights.push({ light: ptLight, day: 1.5, night: 2.8 });

  // Open timber pub doorway trim frame (no closed door blocking entrance!)
  kit.box(g, dw + 0.32, 0.16, 0.24, kit.mat.darkPubWood, 0, 2.72, hd - 0.13);
  kit.box(g, 0.15, 2.72, 0.24, kit.mat.darkPubWood, -dw * 0.5 - 0.08, 1.36, hd - 0.13);
  kit.box(g, 0.15, 2.72, 0.24, kit.mat.darkPubWood, dw * 0.5 + 0.08, 1.36, hd - 0.13);

  // Warm Edison Bulb String Lights crisscrossed overhead
  for (let i = -3; i <= 3; i++) {
    const bx = i * (W * 0.115);
    const sag = Math.cos((i / 3) * 1.1) * 0.22;
    const b1 = new THREE.Mesh(kit.geo.sphere, kit.mat.edisonBulb);
    b1.scale.setScalar(0.13);
    b1.position.set(bx, H - 0.54 - sag, 0.9);
    g.add(b1);
    const b2 = new THREE.Mesh(kit.geo.sphere, kit.mat.edisonBulb);
    b2.scale.setScalar(0.13);
    b2.position.set(bx, H - 0.54 - sag, -1.35);
    g.add(b2);
  }

  // --- Dark Wood Pub Bar Counter + Glowing Amber Beer Taps (Rear Wall -Z) ---
  const barW = Math.min(5.0, W * 0.62);
  const barZ = -hd + 1.55;
  kit.box(g, barW, 1.08, 0.78, kit.mat.darkPubWood, 0, 0.58, barZ);
  kit.box(g, barW + 0.16, 0.08, 0.94, kit.mat.walnut, 0, 1.15, barZ);
  kit.cyl(g, 0.024, barW - 0.3, kit.mat.brass, 0, 0.22, barZ + 0.46, 0, 0, Math.PI * 0.5);

  // Row of 5 Glowing Amber & Brass Craft Beer Taps!
  kit.box(g, 1.56, 0.14, 0.24, kit.mat.brass, 0, 1.24, barZ - 0.04);
  for (let t = -2; t <= 2; t++) {
    const tx = t * 0.30;
    kit.cyl(g, 0.026, 0.36, kit.mat.brass, tx, 1.47, barZ - 0.04);
    kit.cyl(g, 0.040, 0.17, kit.mat.amberLed, tx, 1.70, barZ + 0.02, 0.22, 0, 0);
  }

  // Backlit Wood Pub Spirits Mirror (top cleanly at y = 2.36m) & Chalkboard Menu cleanly raised above (y = 2.66..3.74m — ZERO clip!)
  kit.box(g, barW - 0.3, 1.44, 0.26, kit.mat.darkPubWood, 0, 1.64, -hd + 0.38);
  kit.box(g, barW - 0.6, 1.22, 0.05, kit.mat.backlitBarWarm, 0, 1.65, -hd + 0.54);

  const chalkTex = makeSignTexture(THREE, kit.disposables, {
    width: 768,
    height: 256,
    bg: '#181a18',
    border: '#c79748',
    borderWidth: 10,
    lines: [
      { text: 'CORNISH PASTY CO · 7 W MONROE', y: 0.28, font: '800 40px "Space Grotesk", sans-serif', color: '#f8e3b2' },
      { text: 'THE OGGIE · PILGRIM · LAMB & MINT · GUINNESS', y: 0.57, font: '700 22px "JetBrains Mono", monospace', color: '#e6e8dc' },
      { text: 'OPEN DAILY TILL 2:00 AM · 3-MIN WALK', y: 0.82, font: '800 24px "JetBrains Mono", monospace', color: '#ffc964' },
    ],
  });
  kit.makeSignMesh(g, 4.1, 1.08, chalkTex, {
    x: 0,
    y: 3.20,
    z: -hd + 0.34,
    emissiveIntensity: 0.48,
  });

  // 4 Pub Barstools neatly tucked along front of bar
  for (let i = 0; i < 4; i++) {
    kit.addBarstool(g, -1.8 + i * 1.2, barZ + 0.84, kit.mat.leatherRed, kit.mat.darkPubWood);
  }

  // --- Classic Tufted Red-Leather Pub Booths (Left Wall -X, clear of front doorway!) ---
  const boothZs = [0.45, 2.30];
  for (let b = 0; b < boothZs.length; b++) {
    const bz = boothZs[b];
    const bx = -hw + 1.02;
    kit.box(g, 1.24, 0.07, 0.78, kit.mat.darkPubWood, bx, 0.78, bz);
    kit.cyl(g, 0.06, 0.72, kit.mat.gunmetal, bx, 0.40, bz);
    kit.cyl(g, 0.045, 0.13, kit.mat.edisonBulb, bx, 0.88, bz);
    kit.box(g, 1.22, 0.45, 0.42, kit.mat.leatherRed, bx, 0.26, bz - 0.66);
    kit.box(g, 1.22, 0.54, 0.12, kit.mat.leatherRed, bx, 0.74, bz - 0.82);
    kit.box(g, 1.22, 0.45, 0.42, kit.mat.leatherRed, bx, 0.26, bz + 0.66);
    kit.box(g, 1.22, 0.54, 0.12, kit.mat.leatherRed, bx, 0.74, bz + 0.82);
  }

  // --- Classic Green-Felt Pub Pool Table + Stained Brass Overhead Lamp (Right Wall +X) ---
  const poolX = hw - 1.38;
  const poolZ = 1.15;
  kit.box(g, 1.28, 0.22, 2.22, kit.mat.darkPubWood, poolX, 0.80, poolZ);
  kit.box(g, 1.08, 0.06, 1.98, kit.mat.feltGreen, poolX, 0.92, poolZ);
  const pLegs = [[-0.50, -0.92], [0.50, -0.92], [-0.50, 0.92], [0.50, 0.92]];
  for (let i = 0; i < pLegs.length; i++) {
    kit.box(g, 0.14, 0.68, 0.14, kit.mat.darkPubWood, poolX + pLegs[i][0], 0.38, poolZ + pLegs[i][1]);
  }
  const ballOffsets = [
    [0, 0.55, kit.mat.quartzWhite],
    [0, -0.28, kit.mat.amberLed],
    [-0.08, -0.40, kit.mat.crimsonLed],
    [0.08, -0.40, kit.mat.formulaBlueBright],
    [0, -0.52, kit.mat.obsidianWall],
    [-0.15, -0.52, kit.mat.emeraldLed],
  ];
  for (let i = 0; i < ballOffsets.length; i++) {
    const b = new THREE.Mesh(kit.geo.sphere, ballOffsets[i][2]);
    b.scale.setScalar(0.07);
    b.position.set(poolX + ballOffsets[i][0], 0.985, poolZ + ballOffsets[i][1]);
    g.add(b);
  }
  kit.cyl(g, 0.015, 1.30, kit.mat.lightOak, poolX + 0.44, 0.98, poolZ + 0.1, Math.PI * 0.5, 0, 0.10);
  kit.box(g, 0.32, 0.20, 1.45, kit.mat.brass, poolX, 2.40, poolZ);
  kit.box(g, 0.24, 0.05, 1.32, kit.mat.edisonBulb, poolX, 2.28, poolZ);
  for (let jz = -hd + 1.5; jz <= hd - 1.4; jz += 2.0) {
    kit.box(g, W - 0.5, 0.16, 0.18, kit.mat.darkPubWood, 0, H - 0.18, jz);
  }

  tagInteractive(
    ctx,
    kit.box(g, barW, 1.25, 1.05, kit.mat.darkPubWood, 0, 0.65, barZ),
    'cornish_pasty_bar',
    'cornish_pasty_bar',
    '🥟 Cornish Pasty Co'
  ).visible = false;

  const wp = localToWorldXZ(anchor, 0, barZ + 1.35);
  ctx.interactables.push({
    id: 'cornish_pasty_bar',
    venueId: 'cornish',
    kind: 'nightlife',
    label: 'Cornish Pasty Co',
    prompt: '🥟 Cornish Pasty — Open till 2 AM · 3-Min Walk from Central Station',
    action: 'cornish_pasty_bar',
    x: wp.x,
    y: anchor.y + 1.25,
    z: wp.z,
    radius: 3.6,
  });
}

// -----------------------------------------------------------------------------
// 10. VENUE 5B — VALLEY BAR (130 N Central Ave — Neon Alley Brick Speakeasy)
// -----------------------------------------------------------------------------
function buildValleyBarInterior(THREE, kit, ctx) {
  const anchor = ctx.anchors.valleybar;
  const g = new THREE.Group();
  g.name = 'Interior_valleybar';
  g.position.set(anchor.x, anchor.y, anchor.z);
  g.rotation.y = anchor.rotY;
  ctx.root.add(g);

  // Inset cleanly inside venues-3d.js hollow 130 N Central brick speakeasy cavity (8.4 x 8.0 x 4.0)
  const W = anchor.width - 0.16;
  const D = anchor.depth - 0.16;
  const H = anchor.height - 0.06;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const dw = Math.max(2.9, Math.min(anchor.doorWidth - 0.3, 3.6));

  const { ptLight } = kit.buildRoomShell(g, anchor, ctx.colliders, {
    venueId: 'valleybar',
    width: W,
    depth: D,
    height: H,
    doorWidth: dw,
    floorMat: kit.mat.pubWoodFloor,
    wallMat: kit.mat.darkBrickWall,
    ceilingMat: kit.mat.obsidianWall,
    trimMat: kit.mat.gunmetal,
    ledMat: kit.mat.edisonBulb,
    lightColor: 0xff9a64,
    lightIntensity: 1.9,
  });
  ctx.lights.push({ light: ptLight, day: 1.5, night: 2.7 });

  // --- Iconic Glowing YELLOW NEON `VALLEY BAR` Alley Entry Transom Sign (+Z Entry Lintel) ---
  const neonYellowTex = makeSignTexture(THREE, kit.disposables, {
    width: 768,
    height: 220,
    bg: '#141016',
    border: '#ffe135',
    borderWidth: 10,
    glow: true,
    lines: [
      { text: 'VALLEY BAR', y: 0.44, font: '900 84px "Space Grotesk", sans-serif', color: '#ffe53b', glow: true, glowBlur: 22 },
      { text: '130 N CENTRAL · BASEMENT SPEAKEASY ↓', y: 0.80, font: '700 22px "JetBrains Mono", monospace', color: '#ff70c8' },
    ],
  });
  kit.makeSignMesh(g, 3.2, 0.88, neonYellowTex, {
    x: 0,
    y: 3.26,
    z: hd + 0.06,
    emissiveIntensity: 0.95,
  });
  // Red velvet rope stanchions flanking alley entry + descending brick threshold tiles
  kit.cyl(g, 0.04, 0.94, kit.mat.brass, -dw * 0.5 - 0.14, 0.51, hd - 0.05);
  kit.cyl(g, 0.04, 0.94, kit.mat.brass, dw * 0.5 + 0.14, 0.51, hd - 0.05);
  for (let st = 0; st < 3; st++) {
    kit.box(g, dw - 0.15, 0.03, 0.42, kit.mat.concreteGray, 0, 0.055 + (2 - st) * 0.015, hd - 0.34 - st * 0.46);
  }

  // --- Glowing Neon Desert Mural Wall (Left Brick Wall -X, >= 0.06m proud!) ---
  const muralTex = makeNeonDesertMuralTexture(THREE, kit.disposables);
  kit.makeSignMesh(g, Math.min(4.6, D * 0.60), 2.25, muralTex, {
    x: -hw + 0.30,
    y: 1.98,
    z: 0.35,
    ry: Math.PI * 0.5,
    emissiveIntensity: 0.88,
  });

  // --- Moody Brick Speakeasy Bar Counter (Right Wing +X) ---
  const barX = hw - 1.52;
  const barZ = 0.45;
  const barL = Math.min(3.8, D * 0.49);
  kit.box(g, 0.78, 1.08, barL, kit.mat.darkPubWood, barX, 0.58, barZ);
  kit.box(g, 0.94, 0.08, barL + 0.14, kit.mat.graniteDark, barX - 0.05, 1.15, barZ);
  // Backlit moody spirits shelving flush against right brick wall
  kit.box(g, 0.28, 1.95, barL - 0.35, kit.mat.darkPubWood, hw - 0.40, 1.82, barZ);
  kit.box(g, 0.04, 1.72, barL - 0.58, kit.mat.backlitBarMoody, hw - 0.56, 1.82, barZ);
  // 3 leather barstools
  for (let i = -1; i <= 1; i++) {
    kit.addBarstool(g, barX - 0.78, barZ + i * 1.12, kit.mat.leatherCharcoal, kit.mat.brass);
  }

  // --- Intimate Live Music Stage (Rear Wall -Z) ---
  const stageW = Math.min(4.4, W * 0.54);
  const stageD = 1.95;
  const stageX = -0.95;
  const stageZ = -hd + 1.20;

  kit.box(g, stageW, 0.28, stageD, kit.mat.darkPubWood, stageX, 0.18, stageZ);
  kit.box(g, stageW - 0.2, H - 0.55, 0.14, kit.mat.velvetRed, stageX, H * 0.52, -hd + 0.32);
  kit.cyl(g, 0.15, 0.03, kit.mat.chrome, stageX, 0.35, stageZ + 0.38);
  kit.cyl(g, 0.018, 1.44, kit.mat.chrome, stageX, 1.07, stageZ + 0.38);
  const micHead = new THREE.Mesh(kit.geo.sphere, kit.mat.chrome);
  micHead.scale.set(0.08, 0.11, 0.08);
  micHead.position.set(stageX, 1.84, stageZ + 0.38);
  g.add(micHead);
  kit.box(g, 0.62, 0.52, 0.30, kit.mat.obsidianWall, stageX - 1.25, 0.58, stageZ - 0.22);
  kit.box(g, 0.52, 0.38, 0.05, kit.mat.brass, stageX - 1.25, 0.58, stageZ - 0.04);
  kit.box(g, 0.48, 0.26, 0.34, kit.mat.gunmetal, stageX + 1.05, 0.44, stageZ + 0.46, -0.35, -0.25, 0);

  const stageNeonMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xff49b0,
    emissive: 0xff2898,
    emissiveIntensity: 1.9,
    roughness: 0.2,
  }));
  kit.box(g, stageW - 0.5, 0.07, 0.07, stageNeonMat, stageX, 2.92, -hd + 0.46);
  const roseTex = makeSignTexture(THREE, kit.disposables, {
    width: 512,
    height: 140,
    bg: '#1c0812',
    border: '#ff49b0',
    borderWidth: 8,
    glow: true,
    lines: [
      { text: 'THE ROSE ROOM', y: 0.52, font: '800 46px "Space Grotesk", sans-serif', color: '#ff6bc8', glow: true, glowBlur: 18 },
    ],
  });
  kit.makeSignMesh(g, 2.1, 0.56, roseTex, {
    x: stageX,
    y: 2.48,
    z: -hd + 0.44,
    emissiveIntensity: 0.85,
  });
  // Intimate candlelit speakeasy cocktail table (clear of doorway & bar!)
  kit.cyl(g, 0.38, 0.05, kit.mat.darkPubWood, -1.65, 0.78, 1.15);
  kit.cyl(g, 0.04, 0.74, kit.mat.gunmetal, -1.65, 0.40, 1.15);
  kit.cyl(g, 0.05, 0.14, kit.mat.crimsonLed, -1.65, 0.88, 1.15);
  kit.cyl(g, 0.20, D - 1.2, kit.mat.gunmetal, 0.35, H - 0.32, 0, Math.PI * 0.5, 0, 0);

  tagInteractive(
    ctx,
    kit.box(g, 1.0, 1.25, barL, kit.mat.darkPubWood, barX, 0.65, barZ),
    'valley_bar_speakeasy',
    'valley_bar_speakeasy',
    '🍸 Valley Bar Speakeasy'
  ).visible = false;

  const wp = localToWorldXZ(anchor, barX - 1.05, barZ);
  ctx.interactables.push({
    id: 'valley_bar_speakeasy',
    venueId: 'valleybar',
    kind: 'nightlife',
    label: 'Valley Bar Speakeasy',
    prompt: '🍸 Valley Bar — 130 N Central · Late-Night Drinks & Live Music',
    action: 'valley_bar_speakeasy',
    x: wp.x,
    y: anchor.y + 1.25,
    z: wp.z,
    radius: 3.6,
  });
}

// -----------------------------------------------------------------------------
// 11. VENUE 6 — FUENTES RALLY III (Sat Dec 19 · 8–11:59 PM MST · CLASSIFIED)
//     Obsidian & Crimson VIP Vestibule + AddToWallet Pedestal + Classified Main Stage
// -----------------------------------------------------------------------------
function buildFuentesRallyInterior(THREE, kit, ctx) {
  const anchor = ctx.anchors.rally;
  const g = new THREE.Group();
  g.name = 'Interior_rally';
  g.position.set(anchor.x, anchor.y, anchor.z);
  g.rotation.y = anchor.rotY;
  ctx.root.add(g);

  // Inset cleanly inside venues-3d.js hollow monumental obsidian hall (22.0 x 13.6 x 8.8, doorWidth: 8.8!)
  const W = anchor.width - 0.16;
  const D = anchor.depth - 0.16;
  const H = anchor.height - 0.06;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const shellDoorW = Math.max(4.0, Math.min(anchor.doorWidth - 0.2, W - 2.4));

  const { ptLight } = kit.buildRoomShell(g, anchor, ctx.colliders, {
    venueId: 'rally',
    width: W,
    depth: D,
    height: H,
    doorWidth: shellDoorW,
    floorMat: kit.mat.basaltFloor,
    wallMat: kit.mat.obsidianWall,
    ceilingMat: kit.mat.obsidianWall,
    trimMat: kit.mat.crimsonLed,
    ledMat: kit.mat.crimsonLed,
    lightColor: 0xff3b28,
    lightIntensity: 2.8,
  });
  ctx.lights.push({ light: ptLight, day: 2.3, night: 3.6 });

  // TWIN Automatic Dark-Tinted Glass Double Doors aligned directly behind the two 3.3m crimson III monolith aisles!
  if (shellDoorW >= 7.2) {
    kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
      xLocal: -2.25,
      zLocal: hd - 0.14,
      doorWidth: 3.4,
      doorHeight: 3.1,
      frameMat: kit.mat.gunmetal,
      glassMat: kit.mat.glassDark,
      sensorColor: 0xe0151a,
      venueId: 'rally',
      triggerRadius: 4.1,
    });
    kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
      xLocal: 2.25,
      zLocal: hd - 0.14,
      doorWidth: 3.4,
      doorHeight: 3.1,
      frameMat: kit.mat.gunmetal,
      glassMat: kit.mat.glassDark,
      sensorColor: 0xe0151a,
      venueId: 'rally',
      triggerRadius: 4.1,
    });
  } else {
    kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
      zLocal: hd - 0.14,
      doorWidth: Math.min(4.2, shellDoorW),
      doorHeight: 3.1,
      frameMat: kit.mat.gunmetal,
      glassMat: kit.mat.glassDark,
      sensorColor: 0xe0151a,
      venueId: 'rally',
      triggerRadius: 4.1,
    });
  }

  // Glowing Crimson LED Floor Guide Strips inlaid into Polished Dark Basalt (+0.04 above basalt floor!)
  const stripMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xff282e,
    emissive: 0xe0151a,
    emissiveIntensity: 2.15,
    roughness: 0.18,
  }));
  ctx.actionHooks.rallyFloorLedMat = stripMat;
  kit.box(g, 0.14, 0.02, D - 1.2, stripMat, -2.25, 0.08, 0);
  kit.box(g, 0.14, 0.02, D - 1.2, stripMat, 2.25, 0.08, 0);

  // Ribbed Obsidian Architectural Monolith Columns flanking the Vestibule & Hall
  for (let lz = -hd + 3.0; lz <= hd - 2.4; lz += 3.4) {
    kit.box(g, 0.68, H - 0.2, 0.82, kit.mat.gunmetal, -hw + 1.15, H * 0.5, lz);
    kit.box(g, 0.08, H - 0.6, 0.12, stripMat, -hw + 1.54, H * 0.5, lz);
    kit.box(g, 0.68, H - 0.2, 0.82, kit.mat.gunmetal, hw - 1.15, H * 0.5, lz);
    kit.box(g, 0.08, H - 0.6, 0.12, stripMat, hw - 1.54, H * 0.5, lz);
  }

  // --- ZONE A: Illuminated AddToWallet Pass Pedestal (Center VIP Vestibule) ---
  const pedZ = hd - 3.65;
  kit.box(g, 1.35, 0.14, 1.35, kit.mat.gunmetal, 0, 0.11, pedZ);
  kit.box(g, 1.42, 0.05, 1.42, stripMat, 0, 0.065, pedZ);
  kit.box(g, 0.72, 1.12, 0.62, kit.mat.obsidianWall, 0, 0.70, pedZ);
  // Slanted backlit AddToWallet Pass display slab cleanly perched above pedestal top (ZERO overlap!)
  kit.box(g, 0.86, 1.14, 0.10, kit.mat.gunmetal, 0, 1.80, pedZ + 0.06, -0.30, 0, 0);

  const walletTexDefault = makeWalletPassTexture(THREE, kit.disposables, { verified: false });
  const walletTexArmed = makeWalletPassTexture(THREE, kit.disposables, { verified: true });
  const walletMat = kit.track(new THREE.MeshStandardMaterial({
    map: walletTexDefault,
    emissive: 0xffffff,
    emissiveMap: walletTexDefault,
    emissiveIntensity: 0.78,
    roughness: 0.22,
  }));
  const walletScreen = new THREE.Mesh(kit.geo.plane, walletMat);
  walletScreen.scale.set(0.76, 1.04, 1);
  walletScreen.position.set(0, 1.82, pedZ + 0.145);
  walletScreen.rotation.x = -0.30;
  g.add(walletScreen);

  // Floating rotating crimson holographic verification ring above pedestal
  const holoRingMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xff3b3b,
    emissive: 0xe0151a,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  }));
  const holoRing = new THREE.Mesh(kit.geo.ring, holoRingMat);
  holoRing.scale.setScalar(0.82);
  holoRing.position.set(0, 2.66, pedZ);
  holoRing.rotation.x = Math.PI * 0.5;
  g.add(holoRing);

  ctx.actionHooks.rallyWallet = {
    mat: walletMat,
    texDefault: walletTexDefault,
    texArmed: walletTexArmed,
    holoRing,
    holoRingMat,
    armed: false,
  };

  // Vestibule Rules Wall Plaque (Left Side Wall)
  const rallyInfoTex = makeSignTexture(THREE, kit.disposables, {
    width: 1024,
    height: 360,
    bg: '#0c0c10',
    bg2: '#1f0b0e',
    border: '#d8161c',
    borderWidth: 10,
    lines: [
      { text: 'F U E N T E S   R A L L Y   I I I', y: 0.28, font: '900 52px "Space Grotesk", sans-serif', color: '#f5f5f2' },
      { text: 'SAT DEC 19 · 8:00–11:59 PM MST · CLASSIFIED', y: 0.56, font: '800 30px "JetBrains Mono", monospace', color: '#ff964f' },
      { text: 'LIVE WALLET PASS · VENUE DROPS 24–72H PRIOR · PHOTO ID', y: 0.82, font: '700 24px "JetBrains Mono", monospace', color: '#ff6e74' },
    ],
  });
  kit.makeSignMesh(g, 5.2, 1.82, rallyInfoTex, {
    x: -hw + 0.34,
    y: 2.55,
    z: pedZ,
    ry: Math.PI * 0.5,
    emissiveIntensity: 0.65,
  });

  // --- ZONE B: Towering Atmospheric Classified Main Stage Preview Hall (Rear -Z) ---
  const stageZ = -hd + 3.2;
  const stageW = Math.min(11.5, W * 0.62);
  // Matte-black tiered stage riser & central speaker podium silhouette
  kit.box(g, stageW, 0.44, 3.8, kit.mat.gunmetal, 0, 0.26, stageZ);
  kit.box(g, stageW - 0.8, 0.06, 3.9, stripMat, 0, 0.50, stageZ);
  kit.box(g, 0.72, 1.24, 0.58, kit.mat.obsidianWall, 0, 1.12, stageZ + 0.85);
  kit.box(g, 0.78, 0.06, 0.64, stripMat, 0, 1.72, stageZ + 0.85);

  // Towering Backlit Crimson `I  I  I` Stage Monoliths on Rear Hall Wall + Classified Ceiling Banner
  const monoZ = -hd + 0.82;
  const monoXs = [-2.2, 0, 2.2];
  for (let i = 0; i < monoXs.length; i++) {
    const mh = i === 1 ? H - 1.0 : H - 1.45;
    kit.box(g, 0.88, mh, 0.42, kit.mat.crimsonLed, monoXs[i], 0.50 + mh * 0.5, monoZ);
  }
  const rallyBannerTex = makeSignTexture(THREE, kit.disposables, {
    width: 1024,
    height: 180,
    bg: '#0c0a0d',
    border: '#d8161c',
    borderWidth: 8,
    lines: [
      { text: 'CLASSIFIED MAIN STAGE · VENUE DROPS 24–72H PRIOR', y: 0.52, font: '800 34px "JetBrains Mono", monospace', color: '#ff8e52' },
    ],
  });
  kit.makeSignMesh(g, 7.2, 1.15, rallyBannerTex, {
    x: 0,
    y: H - 1.05,
    z: 0.2,
    emissiveIntensity: 0.72,
  });
  // Twin atmospheric crimson floor uplight rings flanking the stage
  for (let s = -1; s <= 1; s += 2) {
    const fRing = new THREE.Mesh(kit.geo.ring, holoRingMat);
    fRing.scale.setScalar(1.35);
    fRing.position.set(s * 4.4, 0.09, stageZ + 1.2);
    fRing.rotation.x = Math.PI * 0.5;
    g.add(fRing);
  }

  tagInteractive(ctx, walletScreen, 'rally_wallet_pass', 'rally_wallet_pass', '🎟️ Live Wallet Pass Pedestal');
  tagInteractive(
    ctx,
    kit.box(g, 1.1, 1.75, 1.1, kit.mat.obsidianWall, 0, 0.9, stageZ + 0.85),
    'rally_main_stage',
    'rally_main_stage',
    '🔥 Classified Main Stage Preview'
  ).visible = false;

  // Sweeping Volumetric Crimson Light Beams cutting through the atmospheric dark hall!
  const beamMat = kit.track(new THREE.MeshBasicMaterial({
    color: 0xff2824,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const beamXs = [-4.2, 4.2];
  for (let i = 0; i < beamXs.length; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(beamXs[i], H - 0.50, stageZ + 0.4);
    const cone = new THREE.Mesh(kit.geo.cone, beamMat);
    const beamH = H * 0.84;
    cone.scale.set(2.4, beamH, 2.4);
    cone.position.set(0, -beamH * 0.5, 0);
    pivot.add(cone);
    g.add(pivot);
    ctx.rallyBeams.push({ pivot, phase: i * Math.PI, dir: i === 0 ? 1 : -1 });
  }

  const regInteract = (id, kind, label, prompt, action, lx, ly, lz, radius = 3.6) => {
    const wp = localToWorldXZ(anchor, lx, lz);
    ctx.interactables.push({
      id,
      venueId: 'rally',
      kind,
      label,
      prompt,
      action,
      x: wp.x,
      y: anchor.y + ly,
      z: wp.z,
      radius,
    });
  };

  regInteract(
    'rally_wallet_pass',
    'wallet_pass',
    'Live Wallet Pass Pedestal',
    '🎟️ Live Wallet Pass — Venue Drops 24–72h Prior w/ Push Alert',
    'rally_wallet_pass',
    0,
    1.45,
    pedZ + 1.0,
    3.8
  );
  regInteract(
    'rally_main_stage',
    'rally_stage',
    'Classified Main Stage Preview',
    '🔥 Classified Main Stage Preview — Sat Dec 19 · 8–11:59 PM MST',
    'rally_main_stage',
    0,
    1.5,
    stageZ + 2.4,
    4.2
  );
}

// -----------------------------------------------------------------------------
// 12. PUBLIC EXPORT — createVenueInteriors(THREE, anchors)
// -----------------------------------------------------------------------------
export function createVenueInteriors(THREE, anchors = {}) {
  const root = new THREE.Group();
  root.name = 'PhoenixVenueInteriors';

  const kit = createSharedKit(THREE);
  const resolvedAnchors = {
    sonesta: resolveAnchor(anchors?.sonesta, DEFAULT_ANCHORS.sonesta),
    hie: resolveAnchor(anchors?.hie, DEFAULT_ANCHORS.hie),
    pcc: resolveAnchor(anchors?.pcc, DEFAULT_ANCHORS.pcc),
    garage: resolveAnchor(anchors?.garage, DEFAULT_ANCHORS.garage),
    cornish: resolveAnchor(anchors?.cornish, DEFAULT_ANCHORS.cornish),
    valleybar: resolveAnchor(anchors?.valleybar, DEFAULT_ANCHORS.valleybar),
    rally: resolveAnchor(anchors?.rally, DEFAULT_ANCHORS.rally),
  };

  const ctx = {
    root,
    anchors: resolvedAnchors,
    colliders: [],
    interactables: [],
    interactiveMeshes: [],
    slidingDoors: [],
    lights: [],
    animatedFlames: [],
    poolWaters: [],
    rallyBeams: [],
    garageGate: null,
    actionHooks: {},
  };

  // Build all 6 Phoenix Venues (7 Complete Walk-In Spaces!)
  buildSonestaInterior(THREE, kit, ctx);
  buildHIEInterior(THREE, kit, ctx);
  buildPCCInterior(THREE, kit, ctx);
  buildCentralStationInterior(THREE, kit, ctx);
  buildCornishPastyInterior(THREE, kit, ctx);
  buildValleyBarInterior(THREE, kit, ctx);
  buildFuentesRallyInterior(THREE, kit, ctx);

  // Subtle floating interaction beacon pulse ring / state tracking
  let elapsed = 0;
  let lastSoundEvent = null;
  let pulseTimers = {
    sonesta: 0,
    hie: 0,
    pcc: 0,
    rally: 0,
  };

  /**
   * Executes interactive venue actions (ParkWhiz QR Gate Lift, Front Desks, Breakfast Bar,
   * Clear-Bag Security, Wallet Pass Pedestal, Nightlife pubs) and returns structured UI/audio metadata.
   */
  function triggerAction(actionId, state = {}) {
    const key = String(actionId || '').trim();
    if (!key) return { ok: false, action: null, message: '' };

    // 1. CENTRAL STATION GARAGE — LIFT 3D BARRIER ARM +82° & SWITCH AMBER -> EMERALD GREEN!
    if (key === 'scan_garage_qr' || key === 'central_station_gate') {
      const gate = ctx.garageGate;
      if (gate) {
        gate.open = !gate.open;
        gate.targetAngle = gate.open ? gate.maxAngleRad : 0;

        if (gate.open) {
          gate.armLedMat.color.setHex(0x3ef5a3);
          gate.armLedMat.emissive.setHex(0x14d67c);
          gate.kioskLedMat.color.setHex(0x3ef5a3);
          gate.kioskLedMat.emissive.setHex(0x14d67c);
          gate.qrLaserMat.color.setHex(0x3ef5a3);
          gate.qrLaserMat.emissive.setHex(0x14d67c);
          gate.screenMat.map = gate.texVerified;
          gate.screenMat.emissiveMap = gate.texVerified;
          gate.screenMat.needsUpdate = true;
        } else {
          gate.armLedMat.color.setHex(0xffb020);
          gate.armLedMat.emissive.setHex(0xff9a12);
          gate.kioskLedMat.color.setHex(0xffb020);
          gate.kioskLedMat.emissive.setHex(0xff9e18);
          gate.qrLaserMat.color.setHex(0xffb020);
          gate.qrLaserMat.emissive.setHex(0xffa014);
          gate.screenMat.map = gate.texPending;
          gate.screenMat.emissiveMap = gate.texPending;
          gate.screenMat.needsUpdate = true;
        }

        lastSoundEvent = { type: 'garage_gate_beep', open: gate.open, at: elapsed };
        if (typeof state?.onSound === 'function') {
          try {
            state.onSound('garage_gate_beep', { open: gate.open });
          } catch {}
        }
        if (typeof state?.playSound === 'function') {
          try {
            state.playSound('garage_gate_beep');
          } catch {}
        }

        return {
          ok: true,
          action: 'scan_garage_qr',
          venueId: 'garage',
          gateOpen: gate.open,
          sound: 'garage_gate_beep',
          message: gate.open
            ? '✅ PASS VERIFIED — WELCOME TO CENTRAL STATION! (8\'2" Gate Open)'
            : 'Central Station Gate Arm Lowered — Scan ParkWhiz QR Pass to Re-Open',
        };
      }
    }

    // 2. SONESTA FRONT DESK / COMMONS / POOL
    if (key === 'sonesta_front_desk') {
      pulseTimers.sonesta = 2.2;
      if (ctx.actionHooks.sonestaKeycardMat) {
        ctx.actionHooks.sonestaKeycardMat.color.setHex(0x3ef5a3);
        ctx.actionHooks.sonestaKeycardMat.emissive.setHex(0x14d67c);
      }
      return {
        ok: true,
        action: 'sonesta_front_desk',
        venueId: 'sonesta',
        sound: 'hotel_bell',
        openPanel: 'glovebox',
        message: '🛎️ Sonesta Select Camelback — $509–$552 (5 Nights Dec 16–21) · Free Open F-150 Surface Lot!',
      };
    }
    if (key === 'sonesta_commons_bar') {
      return {
        ok: true,
        action: 'sonesta_commons_bar',
        venueId: 'sonesta',
        message: '🥃 The Commons Bar & Bistro — Craft Cocktails, Coffee & Southwest Lounge steps from your room.',
      };
    }
    if (key === 'sonesta_pool_courtyard') {
      return {
        ok: true,
        action: 'sonesta_pool_courtyard',
        venueId: 'sonesta',
        message: '🏊 Sonesta Courtyard — Heated turquoise swimming pool, bubbling hot tub & Camelback Mountain views!',
      };
    }

    // 3. HOLIDAY INN EXPRESS DESK / BREAKFAST BAR
    if (key === 'hie_front_desk') {
      return {
        ok: true,
        action: 'hie_front_desk',
        venueId: 'hie',
        sound: 'hotel_bell',
        openPanel: 'glovebox',
        message: '🛎️ Holiday Inn Express Airport North — $669 (5 Nights) · Free Hot Breakfast & Free Open F-150 Lot!',
      };
    }
    if (key === 'hie_breakfast_bar') {
      pulseTimers.hie = 2.4;
      return {
        ok: true,
        action: 'hie_breakfast_bar',
        venueId: 'hie',
        message: '🥞 Express Start Free Hot Breakfast — Hot cinnamon rolls, 1-touch automatic pancakes & fresh coffee included!',
      };
    }

    // 4. PCC NORTH — CLEAR BAG / BADGE CHECK-IN / MAIN HALL
    if (key === 'pcc_clear_bag') {
      pulseTimers.pcc = 2.4;
      return {
        ok: true,
        action: 'pcc_clear_bag',
        venueId: 'pcc',
        sound: 'security_clear',
        message: '🎒 CLEAR BAGS ONLY ≤ 12"×6"×12" · NO BACKPACKS · NO BAG CHECK at Phoenix Convention Center North!',
      };
    }
    if (key === 'pcc_badge_checkin') {
      return {
        ok: true,
        action: 'pcc_badge_checkin',
        venueId: 'pcc',
        openPanel: 'plan',
        message: '🎟️ AmericaFest Badge Pickup — Wed Early Check-In 1–7 PM MST · Reg Closed Sun · $200 Lost Badge Fee!',
      };
    }
    if (key === 'pcc_main_hall') {
      return {
        ok: true,
        action: 'pcc_main_hall',
        venueId: 'pcc',
        message: '🎤 AmericaFest 2026 Main Stage — North Building Lower Level (Dec 17–20 · 6-Min Walk from Central Station).',
      };
    }

    // 5. CENTRAL STATION GLASS LOBBY
    if (key === 'central_station_lobby') {
      return {
        ok: true,
        action: 'central_station_lobby',
        venueId: 'garage',
        openPanel: 'visor_pass',
        message: '🚈 The Maeve / Central Station Lobby — Valley Metro Light Rail on Central Ave · 6-Min Walk to PCC North!',
      };
    }

    // 6. DOWNTOWN NIGHTLIFE (CORNISH PASTY & VALLEY BAR)
    if (key === 'cornish_pasty_bar') {
      return {
        ok: true,
        action: 'cornish_pasty_bar',
        venueId: 'cornish',
        message: '🥟 Cornish Pasty Co (7 W Monroe St) — Open till 2 AM daily! Clutch late-night dinner 3 min from Central Station.',
      };
    }
    if (key === 'valley_bar_speakeasy') {
      return {
        ok: true,
        action: 'valley_bar_speakeasy',
        venueId: 'valleybar',
        message: '🍸 Valley Bar (130 N Central Ave) — Iconic basement brick speakeasy, Rose Room drinks & live music!',
      };
    }

    // 7. FUENTES RALLY III — ADDTOWALLET PEDESTAL & MAIN STAGE
    if (key === 'rally_wallet_pass') {
      pulseTimers.rally = 3.0;
      const rw = ctx.actionHooks.rallyWallet;
      if (rw) {
        rw.armed = !rw.armed;
        rw.mat.map = rw.armed ? rw.texArmed : rw.texDefault;
        rw.mat.emissiveMap = rw.armed ? rw.texArmed : rw.texDefault;
        rw.mat.needsUpdate = true;
        rw.holoRingMat.color.setHex(rw.armed ? 0x3ef5a3 : 0xff3b3b);
        rw.holoRingMat.emissive.setHex(rw.armed ? 0x14d67c : 0xe0151a);
      }
      return {
        ok: true,
        action: 'rally_wallet_pass',
        venueId: 'rally',
        sound: 'wallet_ping',
        message: '🎟️ Live Apple Wallet Pass Armed — Exact Classified Venue Drops 24–72h Prior w/ Push Alert! Photo ID Required.',
      };
    }
    if (key === 'rally_main_stage') {
      pulseTimers.rally = 2.0;
      return {
        ok: true,
        action: 'rally_main_stage',
        venueId: 'rally',
        message: '🔥 Fuentes Rally III — Sat Dec 19, 8:00–11:59 PM MST (Classified Phoenix Venue · Depart AmFest by 6:15–6:45 PM).',
      };
    }

    // Fallback lookup by interactable id
    const found = ctx.interactables.find((it) => it.id === key || it.action === key);
    if (found) {
      return { ok: true, action: found.action, venueId: found.venueId, message: found.prompt };
    }
    return { ok: false, action: key, message: '' };
  }

  /**
   * Smooth 60 FPS per-frame interior animation loop:
   * - Automatic sliding glass double doors (smoothly open within 3.8m of playerPos)
   * - Central Station 3D Barrier Gate Arm smooth hydraulic lift (+82°)
   * - Sonesta flickering fireplace & turquoise pool caustic scroll
   * - Fuentes Rally III sweeping volumetric crimson beams & floating holo pass ring
   * - Day / Dusk / Night interior lighting intensity adaptation
   */
  function update(dt, playerPos = null, state = {}) {
    const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    elapsed += step;

    const px = playerPos && Number.isFinite(playerPos.x) ? playerPos.x : null;
    const pz = playerPos && Number.isFinite(playerPos.z) ? playerPos.z : null;

    // 1. Automatic Sliding Glass Doors (Sonesta Front & Rear, HIE, PCC North, Central Station Lobby, Rally III)
    for (let i = 0; i < ctx.slidingDoors.length; i++) {
      const d = ctx.slidingDoors[i];
      let targetOpen = 0;
      if (px !== null && pz !== null) {
        const dist = Math.hypot(px - d.worldPos.x, pz - d.worldPos.z);
        if (dist <= d.triggerRadius) {
          targetOpen = 1;
        } else if (dist <= d.triggerRadius + 0.75 && d.openAmount > 0.35) {
          targetOpen = 1; // Hysteresis eliminates doorway jitter
        }
      }
      const rate = targetOpen > d.openAmount ? 3.4 : 2.1;
      if (d.openAmount < targetOpen) {
        d.openAmount = Math.min(targetOpen, d.openAmount + step * rate);
      } else if (d.openAmount > targetOpen) {
        d.openAmount = Math.max(targetOpen, d.openAmount - step * rate);
      }
      const ease = d.openAmount * d.openAmount * (3 - 2 * d.openAmount);
      d.leftLeaf.position.x = d.closedLeftX - ease * d.slideTravel;
      d.rightLeaf.position.x = d.closedRightX + ease * d.slideTravel;
      d.sensorLedMat.emissiveIntensity = targetOpen > 0.5 ? 2.2 : 0.7;
    }

    // 2. Central Station Animated 3D Red/White Striped Entry Gate Arm (0° <-> +82°)
    if (ctx.garageGate) {
      const gGate = ctx.garageGate;
      const diff = gGate.targetAngle - gGate.angle;
      if (Math.abs(diff) > 0.001) {
        const move = Math.sign(diff) * Math.min(Math.abs(diff), step * 2.45);
        gGate.angle += move;
      } else {
        gGate.angle = gGate.targetAngle;
      }
      gGate.pivot.rotation.z = gGate.angle;
      const pulse = 1.65 + Math.sin(elapsed * (gGate.open ? 3.2 : 5.4)) * 0.42;
      gGate.kioskLedMat.emissiveIntensity = pulse;
      gGate.armLedMat.emissiveIntensity = gGate.open ? 2.1 : 1.5 + Math.sin(elapsed * 4.0) * 0.3;
    }

    // 3. Sonesta Fireplace Ember Flicker
    for (let i = 0; i < ctx.animatedFlames.length; i++) {
      const f = ctx.animatedFlames[i];
      const s = 0.86 + Math.sin(elapsed * 8.5 + f.phase) * 0.16 + Math.cos(elapsed * 13.0) * 0.08;
      f.mesh.scale.y = 0.32 * s;
      f.mesh.position.y = f.baseY + (s - 1.0) * 0.06;
      f.mat.emissiveIntensity = 1.95 + Math.sin(elapsed * 10.5) * 0.45;
    }

    // 4. Sonesta Courtyard Pool Water Caustic Scroll
    for (let i = 0; i < ctx.poolWaters.length; i++) {
      const pw = ctx.poolWaters[i];
      pw.tex.offset.x = (elapsed * 0.04) % 1;
      pw.tex.offset.y = (elapsed * 0.025 + Math.sin(elapsed * 0.7) * 0.03) % 1;
      pw.mat.emissiveIntensity = 0.54 + Math.sin(elapsed * 2.4) * 0.12;
    }

    // 5. Fuentes Rally III Sweeping Volumetric Crimson Beams & Floating Holo Ring
    for (let i = 0; i < ctx.rallyBeams.length; i++) {
      const b = ctx.rallyBeams[i];
      b.pivot.rotation.z = Math.sin(elapsed * 0.85 + b.phase) * 0.46 * b.dir;
      b.pivot.rotation.x = Math.cos(elapsed * 0.62 + b.phase) * 0.24;
    }
    if (ctx.actionHooks.rallyWallet?.holoRing) {
      const ring = ctx.actionHooks.rallyWallet.holoRing;
      ring.rotation.z = elapsed * 1.4;
      ring.position.y = 2.66 + Math.sin(elapsed * 2.2) * 0.09;
    }

    // 6. Action Feedback Pulses
    if (pulseTimers.sonesta > 0) {
      pulseTimers.sonesta = Math.max(0, pulseTimers.sonesta - step);
      if (ctx.actionHooks.sonestaKeycardMat) {
        ctx.actionHooks.sonestaKeycardMat.emissiveIntensity = 1.6 + Math.sin(elapsed * 14) * 0.8;
      }
    }
    if (pulseTimers.hie > 0) {
      pulseTimers.hie = Math.max(0, pulseTimers.hie - step);
      if (ctx.actionHooks.hiePancakeMat) {
        ctx.actionHooks.hiePancakeMat.emissiveIntensity = 1.8 + Math.sin(elapsed * 12) * 0.9;
      }
      if (ctx.actionHooks.hieWarmerMat) {
        ctx.actionHooks.hieWarmerMat.emissiveIntensity = 1.55 + Math.sin(elapsed * 8) * 0.4;
      }
    }
    if (pulseTimers.pcc > 0) {
      pulseTimers.pcc = Math.max(0, pulseTimers.pcc - step);
      if (ctx.actionHooks.pccMagLedMat) {
        ctx.actionHooks.pccMagLedMat.emissiveIntensity = 1.9 + Math.sin(elapsed * 15) * 0.9;
      }
    }
    if (pulseTimers.rally > 0) {
      pulseTimers.rally = Math.max(0, pulseTimers.rally - step);
      if (ctx.actionHooks.rallyFloorLedMat) {
        ctx.actionHooks.rallyFloorLedMat.emissiveIntensity = 2.4 + Math.sin(elapsed * 14) * 0.9;
      }
    }

    // 7. Day / Dusk / Night Interior Point Light Scaling
    const nightBlend = Number.isFinite(state?.nightFactor)
      ? Math.min(Math.max(state.nightFactor, 0), 1)
      : state?.isNight
        ? 1
        : 0;
    for (let i = 0; i < ctx.lights.length; i++) {
      const l = ctx.lights[i];
      l.light.intensity = l.day + (l.night - l.day) * nightBlend;
    }
  }

  function getInteractiveMeshes() {
    return ctx.interactiveMeshes;
  }

  function getState() {
    return {
      garageGateOpen: Boolean(ctx.garageGate?.open),
      garageGateAngleDeg: ctx.garageGate ? (ctx.garageGate.angle * 180) / Math.PI : 0,
      doorOpenAmounts: ctx.slidingDoors.map((d) => ({
        venueId: d.venueId,
        openAmount: d.openAmount,
      })),
      lastSoundEvent,
      anchors: resolvedAnchors,
    };
  }

  function dispose() {
    for (let i = 0; i < kit.disposables.length; i++) {
      kit.disposables[i]?.dispose?.();
    }
  }

  return {
    group: root,
    colliders: ctx.colliders,
    interactables: ctx.interactables,
    getInteractiveMeshes,
    triggerAction,
    triggerInteract: triggerAction,
    triggerInteractable: triggerAction,
    update,
    getState,
    dispose,
  };
}

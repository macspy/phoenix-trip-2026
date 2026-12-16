// site/js/venues-3d.js
// Modular Three.js (0.170.0 ESM) v3 Photo-Accurate, True-Compass, Free-Roam Drivable & Walkable
// Phoenix Architectural Venues & Hotels Campus (420 x 420 dead-flat plateau centered at hubOrigin).
// Compass Convention: -Z = NORTH, +Z = SOUTH, +X = EAST, -X = WEST.
// Incoming highway from world-terrain.js arrives along z = 0 from -X moving +X into hubOrigin.
// Exports: createVenues(THREE, hubOrigin) -> { group, venues, colliders, venueInteriorAnchors, update(dt) }
// Every walkable Phoenix building features a 100% hollow ground-floor cavity + open doorway recess
// aligned cleanly to venueInteriorAnchors for venue-interiors.js (ZERO blocked doors, ZERO clipping!).
// ZERO PII / ZERO QR codes / ZERO external image fetches (100% procedural PBR + CanvasTexture).

const ARCH_PALETTE = {
  // Streetscape, Light Rail & Civic Plaza
  asphalt: 0x252428,
  asphaltDark: 0x17161a,
  sidewalk: 0xcabaa4,
  plazaStone: 0xd9c5aa,
  parkTurf: 0x4c7848,
  walkTurquoise: 0x1ee5d8,
  railSteel: 0xaab4c0,
  palmTrunk: 0x6b4f3a,
  palmFrondLight: 0x4a8250,

  // 1. Phoenix Convention Center — North Building (Populous "Third Street Canyon")
  pccSandstone: 0xc99a6b,
  pccSandstoneDeep: 0xa8774e,
  pccCopper: 0xb87333,
  pccBronze: 0x473327,
  pccSkyGlass: 0x6fa6b8,

  // 2. Central Station Garage (2025/26 Multistudio: The Maeve 33-story East + ANOVA 22-story West)
  csCrispWhite: 0xf4f3ef,
  csWarmWhite: 0xe6e2d8,
  csPlazaStone: 0xc6c0b6,
  csSafeGreen: 0x1ee68a,

  // 3. Sonesta Select Camelback (#1 Hotel Pick — 2101 E Camelback Rd)
  sonestaStucco: 0xdec9a8,
  sonestaStuccoWarm: 0xd4b490,
  sonestaTerracotta: 0xb85536,
  sonestaTrim: 0x4d3328,
  sonestaPool: 0x1cc5c9,

  // 4. Holiday Inn Express Airport North (#2 Hotel Pick — 800 N 44th St, Formula Blue)
  hieWhite: 0xf5f5f3,
  hieTan: 0xe8dfd1,
  hieStoneBase: 0x4a4d52,
  hieCobalt: 0x005daa,
  hieCobaltBright: 0x1476d2,

  // 5. Fuentes Rally III (Nocturnal Desert Noir — Obsidian / Gunmetal / Molten Crimson / Amber)
  rallyObsidian: 0x0b0b0d,
  rallyDarkSlate: 0x16171b,
  rallyGunmetal: 0x25272d,
  rallyCrimson: 0xcb1414,
  rallyAmber: 0xff8a3d,
  rallyAmberHot: 0xffb870,

  // 6. Downtown Nightlife & Mortgage Matchup Center Arena (Ned Kahn Prismatic Suns Orange!)
  brickWarm: 0x8b4635,
  brickDark: 0x5c2e28,
  stuccoVintage: 0xd0b797,
  valleyYellowNeon: 0xffe135,
  arenaOrange: 0xf26522,
  arenaGold: 0xff9e2c,
  arenaRoof: 0x556072
};

const CAMPUS_YAW = 0;

function createRng(seed = 20261216) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// PROCEDURAL PBR CANVASTEXTURE GENERATORS
// ============================================================================

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(THREE, canvas, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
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
  return tex;
}

function makeSignTexture(THREE, opts) {
  const {
    width = 1024,
    height = 256,
    bg = '#141720',
    bg2 = null,
    border = '#e59a3c',
    borderWidth = 8,
    accentBar = null,
    lines = [],
    hairlineY = null,
    hairlineColor = '#2a2a2e'
  } = opts;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  if (bg2) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, bg);
    grad.addColorStop(1, bg2);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = bg;
  }
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(255,255,255,0.022)';
  for (let y = 0; y < height; y += 6) {
    ctx.fillRect(0, y, width, 2);
  }

  if (accentBar) {
    ctx.fillStyle = accentBar;
    ctx.fillRect(borderWidth + 6, borderWidth + 6, 14, height - (borderWidth + 6) * 2);
  }

  if (hairlineY !== null) {
    ctx.fillStyle = hairlineColor;
    ctx.fillRect(borderWidth + 16, Math.round(height * hairlineY), width - (borderWidth + 16) * 2, 3);
  }

  if (border && borderWidth > 0) {
    ctx.strokeStyle = border;
    ctx.lineWidth = borderWidth;
    ctx.strokeRect(borderWidth / 2, borderWidth / 2, width - borderWidth, height - borderWidth);
  }

  const count = lines.length;
  lines.forEach((line, idx) => {
    const text = typeof line === 'string' ? line : line.text;
    const size = line.size || (count === 1 ? Math.round(height * 0.36) : Math.round(height * (idx === 0 ? 0.28 : 0.17)));
    const weight = line.weight || (idx === 0 ? '800' : '600');
    const color = line.color || '#FAF6EE';
    const fontFamily = line.font || '"Space Grotesk", "Inter", system-ui, -apple-system, sans-serif';
    const glowColor = line.glow || null;

    ctx.font = `${weight} ${size}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let yPos;
    if (line.y !== undefined) {
      yPos = height * line.y;
    } else if (count === 1) {
      yPos = height * 0.52;
    } else if (count === 2) {
      yPos = height * (idx === 0 ? 0.37 : 0.73);
    } else {
      yPos = height * (0.24 + idx * (0.54 / (count - 1)));
    }

    if (glowColor) {
      ctx.save();
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = line.glowBlur || 18;
      ctx.fillStyle = color;
      ctx.fillText(text, width * 0.5, yPos, width * 0.92);
      ctx.restore();
    }
    ctx.fillStyle = color;
    ctx.fillText(text, width * 0.5, yPos, width * 0.92);
  });

  return finalizeTexture(THREE, canvas);
}

/**
 * High-res Skyscraper Reflective Blue-Glass Curtain Wall + Luminous White Concrete Spandrels
 * (Central Station: The Maeve 33-story & ANOVA 22-story — zero chunky dark cages!)
 */
function makeSkyscraperCurtainWallTexture(THREE, { cols = 8, rows = 14, seed = 311 } = {}) {
  const w = 512;
  const h = 1024;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = '#f4f3ef';
  ctx.fillRect(0, 0, w, h);

  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    const y0 = r * cellH;
    const spandrelH = cellH * 0.19;
    ctx.fillStyle = r % 4 === 0 ? '#f8f7f3' : '#eae7df';
    ctx.fillRect(0, y0, w, spandrelH);
    ctx.fillStyle = 'rgba(40, 48, 58, 0.16)';
    ctx.fillRect(0, y0 + spandrelH - 2, w, 2);

    const glassY = y0 + spandrelH + 2;
    const glassH = cellH - spandrelH - 4;

    for (let c = 0; c < cols; c++) {
      const gx = c * cellW + 3;
      const gw = cellW - 6;

      const skyShift = (r / rows) * 0.25 + (c / cols) * 0.15;
      const gGrad = ctx.createLinearGradient(gx, glassY, gx + gw, glassY + glassH);
      const isWarmLit = rng() < 0.42;

      if (isWarmLit) {
        gGrad.addColorStop(0.0, '#6a9ab8');
        gGrad.addColorStop(0.38, '#d4c39e');
        gGrad.addColorStop(0.75, '#f5d292');
        gGrad.addColorStop(1.0, '#c88c4b');
      } else {
        const topBlue = skyShift > 0.22 ? '#5a94ba' : '#4a83aa';
        gGrad.addColorStop(0.0, topBlue);
        gGrad.addColorStop(0.5, '#2b5575');
        gGrad.addColorStop(1.0, '#1a364d');
      }
      ctx.fillStyle = gGrad;
      ctx.fillRect(gx, glassY, gw, glassH);

      ctx.fillStyle = 'rgba(225, 244, 255, 0.20)';
      ctx.beginPath();
      ctx.moveTo(gx, glassY);
      ctx.lineTo(gx + gw * 0.65, glassY);
      ctx.lineTo(gx + gw * 0.22, glassY + glassH * 0.52);
      ctx.lineTo(gx, glassY + glassH * 0.36);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(218, 226, 232, 0.72)';
      ctx.fillRect(gx + gw * 0.5 - 1, glassY, 2, glassH);
      ctx.fillStyle = 'rgba(200, 210, 218, 0.42)';
      ctx.fillRect(gx, glassY + glassH * 0.32, gw, 1.5);
    }
  }

  return finalizeTexture(THREE, canvas);
}

/**
 * Refined Architectural White Concrete Panel Texture (Central Station slabs, fins & podium)
 */
function makeArchitecturalConcreteTexture(THREE, { base = '#f4f3ef', seam = 'rgba(90,85,78,0.16)' } = {}) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(602);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(70,65,58,0.035)';
    ctx.fillRect(rng() * w, rng() * h, 3, 3);
  }

  ctx.strokeStyle = seam;
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  for (let x = 0; x < w; x += 128) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }

  return finalizeTexture(THREE, canvas, { repeatX: 2, repeatY: 2 });
}

/**
 * Grooved Grand Canyon Sandstone Strata Texture (PCC North Building — #C99A6B / #A8774E)
 */
function makeSandstoneStrataTexture(THREE) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(214);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#dbb285');
  grad.addColorStop(0.22, '#c99a6b');
  grad.addColorStop(0.46, '#a8774e');
  grad.addColorStop(0.70, '#cf9c6d');
  grad.addColorStop(0.88, '#a8774e');
  grad.addColorStop(1.0, '#94623d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 36; i++) {
    const sy = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,232,196,0.12)' : 'rgba(92,48,24,0.14)';
    ctx.fillRect(0, sy, w, 2 + rng() * 5);
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,240,215,0.06)' : 'rgba(62,32,14,0.07)';
    ctx.fillRect(rng() * w, rng() * h, 2, 2);
  }
  for (let y = 0; y < h; y += 16) {
    ctx.fillStyle = 'rgba(54, 30, 14, 0.34)';
    ctx.fillRect(0, y, w, 3);
    ctx.fillStyle = 'rgba(255, 236, 204, 0.22)';
    ctx.fillRect(0, y + 3, w, 2);
  }
  ctx.fillStyle = 'rgba(58, 34, 18, 0.16)';
  for (let x = 0; x < w; x += 128) {
    ctx.fillRect(x, 0, 2, h);
  }

  return finalizeTexture(THREE, canvas, { repeatX: 1, repeatY: 2 });
}

/**
 * Gleaming Brushed & Perforated Arizona Copper Texture (PCC North Building — #9E5A38 / #B87333)
 */
function makePerforatedCopperTexture(THREE) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0.0, '#cf8446');
  grad.addColorStop(0.28, '#9e5a38');
  grad.addColorStop(0.54, '#b87333');
  grad.addColorStop(0.82, '#8f4d2c');
  grad.addColorStop(1.0, '#c2743b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 14) {
    ctx.fillStyle = 'rgba(42, 20, 10, 0.28)';
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = 'rgba(255, 224, 182, 0.20)';
    ctx.fillRect(0, y + 2, w, 2);
  }
  for (let y = 7; y < h; y += 14) {
    for (let x = 8; x < w; x += 14) {
      const wave = Math.sin(x * 0.03 + y * 0.02);
      ctx.fillStyle = wave > 0.22 ? 'rgba(255, 210, 145, 0.34)' : 'rgba(28, 14, 8, 0.24)';
      ctx.fillRect(x, y, 4, 4);
    }
  }
  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = 'rgba(32, 16, 10, 0.48)';
    ctx.fillRect(x, 0, 3, h);
    ctx.fillStyle = 'rgba(255, 226, 188, 0.24)';
    ctx.fillRect(x + 3, 0, 2, h);
  }

  return finalizeTexture(THREE, canvas, { repeatX: 2, repeatY: 1 });
}

/**
 * Architectural Window Facade Texture (with realistic stucco/EIFS grain & reflective panes)
 */
function makeWindowFacadeTexture(THREE, {
  cols = 8,
  rows = 4,
  wallColor = '#dec9a8',
  mullionColor = '#4a362c',
  darkWindow = '#1c3347',
  litColors = ['#ffe2aa', '#ffd182', '#ffecbe', '#cde8ff'],
  litChance = 0.65,
  spandrelBand = null,
  grainStrength = 0.04,
  seed = 101
} = {}) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rng() > 0.5
      ? `rgba(255,250,240,${grainStrength})`
      : `rgba(45,35,25,${grainStrength})`;
    ctx.fillRect(rng() * w, rng() * h, 3, 3);
  }

  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    if (spandrelBand) {
      ctx.fillStyle = spandrelBand;
      ctx.fillRect(0, r * cellH, w, cellH * 0.21);
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, r * cellH + cellH * 0.21, w, 2);
    }
    for (let c = 0; c < cols; c++) {
      const padX = cellW * 0.15;
      const padY = cellH * 0.22;
      const wx = c * cellW + padX;
      const wy = r * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 1.65;

      ctx.fillStyle = 'rgba(18, 14, 12, 0.35)';
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

      ctx.fillStyle = mullionColor;
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      const isLit = rng() < litChance;
      if (isLit) {
        const cLit = litColors[Math.floor(rng() * litColors.length)];
        const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        grad.addColorStop(0, cLit);
        grad.addColorStop(1, '#d7964e');
        ctx.fillStyle = grad;
      } else {
        const grad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        grad.addColorStop(0, '#446d8c');
        grad.addColorStop(0.55, darkWindow);
        grad.addColorStop(1, '#101d2b');
        ctx.fillStyle = grad;
      }
      ctx.fillRect(wx, wy, ww, wh);

      ctx.fillStyle = mullionColor;
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(wx + 2, wy + 2, ww * 0.36, wh * 0.24);
    }
  }

  return finalizeTexture(THREE, canvas);
}

/**
 * Spanish Terracotta Barrel-Tile Eave Texture (Sonesta Select Camelback)
 */
function makeTerracottaTileTexture(THREE) {
  const w = 512;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#b85536';
  ctx.fillRect(0, 0, w, h);

  const cols = 16;
  const cw = w / cols;
  for (let i = 0; i < cols; i++) {
    const x = i * cw;
    const grad = ctx.createLinearGradient(x, 0, x + cw, 0);
    grad.addColorStop(0.0, '#6d2a19');
    grad.addColorStop(0.32, '#c8603c');
    grad.addColorStop(0.55, '#da744b');
    grad.addColorStop(0.85, '#9d4026');
    grad.addColorStop(1.0, '#5a2113');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, cw, h);
  }
  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = 'rgba(38, 12, 6, 0.42)';
    ctx.fillRect(0, y, w, 6);
  }

  return finalizeTexture(THREE, canvas, { repeatX: 3, repeatY: 1 });
}

/**
 * Charcoal Stacked Architectural Stone Veneer Texture (HIE Base & Porte-Cochère Piers)
 */
function makeCharcoalStoneTexture(THREE) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(519);

  ctx.fillStyle = '#2d3035';
  ctx.fillRect(0, 0, w, h);

  const rowH = 32;
  const shades = ['#3e4249', '#4a4d52', '#353940', '#545962', '#434850'];
  for (let r = 0; r < h / rowH; r++) {
    let x = -(r % 2) * 38;
    while (x < w) {
      const bw = 60 + Math.floor(rng() * 72);
      ctx.fillStyle = shades[Math.floor(rng() * shades.length)];
      ctx.fillRect(x + 2, r * rowH + 2, bw - 4, rowH - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x + 2, r * rowH + 2, bw - 4, 3);
      x += bw;
    }
  }
  return finalizeTexture(THREE, canvas, { repeatX: 3, repeatY: 1 });
}

/**
 * Historic Running-Bond Brick Texture (Cornish Pasty Co 7 W Monroe & Valley Bar 130 N Central)
 */
function makeBrickTexture(THREE, { base = '#8b4635', dark = '#5a261d', mortar = '#c5b7a5' } = {}) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(733);

  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, w, h);

  const rows = 20;
  const cols = 8;
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + off + 2;
      const by = r * rh + 2;
      ctx.fillStyle = rng() > 0.35 ? base : dark;
      ctx.fillRect(bx, by, cw - 4, rh - 4);
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,215,180,0.08)' : 'rgba(20,8,4,0.14)';
      ctx.fillRect(bx, by, cw - 4, rh * 0.45);
    }
  }
  return finalizeTexture(THREE, canvas, { repeatX: 2, repeatY: 2 });
}

/**
 * Vibrant Phoenix Warehouse District Street-Art Mural Texture (Last Exit Live — 717 S Central)
 */
function makeStreetArtMuralTexture(THREE) {
  const w = 512;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Deep desert-night masonry wall base
  ctx.fillStyle = '#201828';
  ctx.fillRect(0, 0, w, h);

  // Geometric Sonoran sunset waves + vibrant turquoise/magenta/gold street-art rays
  const bands = [
    { y: 12, h: 42, col: '#ff5238' },
    { y: 54, h: 36, col: '#ffa630' },
    { y: 90, h: 32, col: '#22d4c8' },
    { y: 122, h: 42, col: '#c82a6a' },
    { y: 164, h: 80, col: '#1c243b' }
  ];
  bands.forEach((b) => {
    ctx.fillStyle = b.col;
    ctx.beginPath();
    ctx.moveTo(0, b.y);
    for (let x = 0; x <= w; x += 64) {
      ctx.lineTo(x, b.y + Math.sin(x * 0.03 + b.y) * 14);
    }
    ctx.lineTo(w, b.y + b.h);
    ctx.lineTo(0, b.y + b.h);
    ctx.closePath();
    ctx.fill();
  });

  // Stylized neon sunburst circle + Saguaro silhouette
  ctx.fillStyle = '#ffe052';
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.42, 46, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#140f1e';
  ctx.fillRect(w * 0.22, h * 0.34, 18, h * 0.66);
  ctx.fillRect(w * 0.17, h * 0.50, 22, 12);
  ctx.fillRect(w * 0.17, h * 0.38, 12, 22);
  ctx.fillRect(w * 0.22 + 16, h * 0.58, 20, 12);
  ctx.fillRect(w * 0.22 + 26, h * 0.44, 12, 24);

  return finalizeTexture(THREE, canvas);
}

/**
 * Architectural Ribbed Glass-and-Steel Crimson Paneling for Fuentes Rally III "III" Monoliths!
 */
function makeRallyMonolithTexture(THREE) {
  const w = 512;
  const h = 1024;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#111216';
  ctx.fillRect(0, 0, w, h);

  const cols = 4;
  const cw = w / cols;
  for (let i = 0; i < cols; i++) {
    const gx = i * cw + 14;
    const gw = cw - 28;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#6e050a');
    grad.addColorStop(0.28, '#aa0b10');
    grad.addColorStop(0.62, '#cb1414');
    grad.addColorStop(0.86, '#eb3a1c');
    grad.addColorStop(1.0, '#ff8a3d');
    ctx.fillStyle = grad;
    ctx.fillRect(gx, 12, gw, h - 24);

    const hGrad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
    hGrad.addColorStop(0.0, 'rgba(0,0,0,0.45)');
    hGrad.addColorStop(0.45, 'rgba(255,190,150,0.22)');
    hGrad.addColorStop(0.55, 'rgba(255,220,190,0.28)');
    hGrad.addColorStop(1.0, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(gx, 12, gw, h - 24);
  }

  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = '#14151a';
    ctx.fillRect(0, y, w, 7);
    ctx.fillStyle = 'rgba(255, 160, 120, 0.16)';
    ctx.fillRect(0, y + 7, w, 2);
  }

  ctx.strokeStyle = '#2a2d35';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  return finalizeTexture(THREE, canvas);
}

/**
 * Dark Volcanic Basalt Plaza Texture (Fuentes Rally III Compound)
 */
function makeBasaltPlazaTexture(THREE) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(884);

  ctx.fillStyle = '#111114';
  ctx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 64) {
    for (let x = 0; x < w; x += 64) {
      const shade = 14 + Math.floor(rng() * 10);
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade + 3})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
    }
  }
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(rng() * w, rng() * h, 3, 3);
  }
  return finalizeTexture(THREE, canvas, { repeatX: 4, repeatY: 4 });
}

/**
 * Molten Crimson-to-Amber Low Horizon Ground Halo Texture (Fuentes Rally III)
 */
function makeMoltenFogTexture(THREE) {
  const s = 512;
  const canvas = createCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  const grad = ctx.createRadialGradient(cx, cy, 14, cx, cy, s * 0.48);
  grad.addColorStop(0.0, 'rgba(255, 138, 61, 0.50)');
  grad.addColorStop(0.32, 'rgba(203, 20, 20, 0.42)');
  grad.addColorStop(0.68, 'rgba(130, 8, 12, 0.18)');
  grad.addColorStop(1.0, 'rgba(11, 11, 14, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  return finalizeTexture(THREE, canvas);
}

/**
 * Ned Kahn Prismatic Suns-Orange Kinetic Aluminum-Flap Skin + Glass Concourse Texture
 * (Photo-Accurate Mortgage Matchup Center — 201 E Jefferson St!)
 */
function makeArenaPrismaticSkinTexture(THREE) {
  const w = 512;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(912);

  // Dark steel backing
  ctx.fillStyle = '#242934';
  ctx.fillRect(0, 0, w, h);

  // Shimmering Ned Kahn prismatic aluminum kinetic louvers (#F26522 -> #FF9E2C -> brushed silver-gold)
  const tileW = 16;
  const tileH = 14;
  for (let y = 18; y < h - 22; y += tileH) {
    for (let x = 0; x < w; x += tileW) {
      const wave = Math.sin(x * 0.025 + y * 0.04) * 0.5 + 0.5;
      const shimmer = rng() * 0.35 + wave * 0.65;
      if (shimmer > 0.72) {
        ctx.fillStyle = '#ffae42';
      } else if (shimmer > 0.44) {
        ctx.fillStyle = '#f26522';
      } else if (shimmer > 0.22) {
        ctx.fillStyle = '#c44a1c';
      } else {
        ctx.fillStyle = '#4c5464';
      }
      ctx.fillRect(x + 1, y + 1, tileW - 2, tileH - 3);
      ctx.fillStyle = 'rgba(255,240,210,0.22)';
      ctx.fillRect(x + 1, y + 1, tileW - 2, 2);
    }
  }

  // Dark structural horizontal reveal bands & brushed fascia
  ctx.fillStyle = '#2d3544';
  ctx.fillRect(0, 0, w, 18);
  ctx.fillRect(0, h - 22, w, 22);
  ctx.fillStyle = 'rgba(255, 195, 110, 0.35)';
  ctx.fillRect(0, h * 0.48, w, 6);

  return finalizeTexture(THREE, canvas, { repeatX: 4, repeatY: 1 });
}

/**
 * Open-Air F-150 Surface Parking Lot Texture (Flush Drivable!)
 */
function makeSurfaceLotTexture(THREE, { label = 'FREE OPEN-AIR F-150 LOT', accent = '#2EE6A0' } = {}) {
  const w = 1024;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#28272b';
  ctx.fillRect(0, 0, w, h);
  const rng = createRng(771);
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.032)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rng() * w, rng() * h, 4, 4);
  }

  ctx.strokeStyle = 'rgba(238, 228, 208, 0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  ctx.strokeStyle = 'rgba(248, 244, 234, 0.82)';
  ctx.lineWidth = 5;
  const stallCount = 10;
  const stallW = (w - 80) / stallCount;
  for (let i = 0; i <= stallCount; i++) {
    const x = 40 + i * stallW;
    ctx.beginPath(); ctx.moveTo(x, 24); ctx.lineTo(x, 154); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, h - 24); ctx.lineTo(x, h - 154); ctx.stroke();
  }

  ctx.fillStyle = 'rgba(46, 230, 160, 0.16)';
  ctx.fillRect(40, 26, stallW * 2, 126);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 28, stallW * 2 - 4, 122);
  ctx.font = '800 24px "Space Grotesk", sans-serif';
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('F-150 XL', 40 + stallW, 74);
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('OPEN AIR · FREE', 40 + stallW, 112);

  ctx.font = '800 34px "Space Grotesk", sans-serif';
  ctx.fillStyle = 'rgba(250, 245, 234, 0.88)';
  ctx.fillText(label, w * 0.54, h * 0.5);

  ctx.fillStyle = 'rgba(229, 154, 60, 0.78)';
  for (const ax of [140, 884]) {
    ctx.beginPath();
    ctx.moveTo(ax - 28, h * 0.5 - 8);
    ctx.lineTo(ax + 8, h * 0.5 - 8);
    ctx.lineTo(ax + 8, h * 0.5 - 20);
    ctx.lineTo(ax + 34, h * 0.5);
    ctx.lineTo(ax + 8, h * 0.5 + 20);
    ctx.lineTo(ax + 8, h * 0.5 + 8);
    ctx.lineTo(ax - 28, h * 0.5 + 8);
    ctx.closePath();
    ctx.fill();
  }

  return finalizeTexture(THREE, canvas);
}

/**
 * Shimmering Turquoise Pool Caustics Texture
 */
function makePoolWaterTexture(THREE) {
  const w = 256;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#12a9ba');
  grad.addColorStop(0.5, '#25d4da');
  grad.addColorStop(1, '#0f92a6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 1;
  for (let i = 0; i < w; i += 16) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
  }

  const rng = createRng(909);
  for (let i = 0; i < 46; i++) {
    const cx = rng() * w;
    const cy = rng() * h;
    ctx.strokeStyle = `rgba(220, 255, 255, ${0.24 + rng() * 0.36})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 10 + rng() * 24, 6 + rng() * 14, rng() * Math.PI, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = finalizeTexture(THREE, canvas, { repeatX: 2, repeatY: 1 });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Holographic Orbital Banner Texture for Fuentes Rally III "LOCATION CLASSIFIED" Ring
 */
function makeHologramRingTexture(THREE, {
  text = '●  L O C A T I O N   C L A S S I F I E D  ●  D R O P S   2 4 – 7 2   H R S   P R I O R  ●  P H O E N I X ,   A Z  ',
  color = '#cb1414',
  accent = '#ff8a3d'
} = {}) {
  const w = 2048;
  const h = 192;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(203, 20, 20, 0.0)');
  grad.addColorStop(0.18, 'rgba(203, 20, 20, 0.28)');
  grad.addColorStop(0.5, 'rgba(255, 138, 61, 0.26)');
  grad.addColorStop(0.82, 'rgba(203, 20, 20, 0.28)');
  grad.addColorStop(1.0, 'rgba(203, 20, 20, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 14, w, 4);
  ctx.fillStyle = color;
  ctx.fillRect(0, h - 18, w, 4);

  ctx.fillStyle = 'rgba(244,244,242,0.10)';
  for (let y = 24; y < h - 24; y += 8) {
    ctx.fillRect(0, y, w, 1.5);
  }

  ctx.font = '800 44px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#f4f4f2';
  ctx.fillText(text, w * 0.5, h * 0.52, w * 0.96);

  const tex = finalizeTexture(THREE, canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Volumetric Searchlight Cone Alpha Gradient Texture
 */
function makeSearchlightBeamTexture(THREE, rgb = '255, 240, 224') {
  const w = 128;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const vGrad = ctx.createLinearGradient(0, h, 0, 0);
  vGrad.addColorStop(0.0, `rgba(${rgb}, 0.56)`);
  vGrad.addColorStop(0.24, `rgba(${rgb}, 0.32)`);
  vGrad.addColorStop(0.66, `rgba(${rgb}, 0.11)`);
  vGrad.addColorStop(1.0, `rgba(${rgb}, 0.0)`);
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0.0, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.24, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.76, 'rgba(0,0,0,0)');
  hGrad.addColorStop(1.0, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);

  return finalizeTexture(THREE, canvas);
}

/**
 * Phoenix Boulevard Asphalt Texture (white edge lines + dashed gold centerline, or Valley Metro Light Rail / stealth)
 */
function makeBoulevardRoadTexture(THREE, { stealth = false, lightRail = false } = {}) {
  const w = 256;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = stealth ? '#18171c' : '#262529';
  ctx.fillRect(0, 0, w, h);

  const rng = createRng(stealth ? 419 : lightRail ? 433 : 404);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.032)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rng() * w, rng() * h, 3, 3);
  }

  // Edge stripes
  ctx.fillStyle = stealth ? 'rgba(203, 20, 20, 0.85)' : 'rgba(246, 242, 234, 0.85)';
  ctx.fillRect(14, 0, 8, h);
  ctx.fillRect(w - 22, 0, 8, h);

  if (lightRail) {
    // Authentic Valley Metro Light Rail embedded center concrete trackway + gleaming twin steel rails!
    ctx.fillStyle = '#3c3b40';
    ctx.fillRect(w * 0.5 - 32, 0, 64, h);
    ctx.fillStyle = '#c8d2dc';
    ctx.fillRect(w * 0.5 - 22, 0, 5, h);
    ctx.fillRect(w * 0.5 - 6, 0, 5, h);
    ctx.fillRect(w * 0.5 + 6, 0, 5, h);
    ctx.fillRect(w * 0.5 + 22, 0, 5, h);
    ctx.fillStyle = '#e8ae4c';
    ctx.fillRect(w * 0.5 - 36, 0, 4, h);
    ctx.fillRect(w * 0.5 + 32, 0, 4, h);
  } else {
    ctx.fillStyle = stealth ? '#ff6a38' : '#e8ae4c';
    for (let y = 24; y < h; y += 128) {
      ctx.fillRect(w * 0.5 - 5, y, 10, 68);
    }
  }

  const tex = finalizeTexture(THREE, canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Clean Phoenix Street Intersection Texture (crosswalks + compass baked into 1 texture — ZERO Z-fighting!)
 */
function makeIntersectionTexture(THREE, { compass = false } = {}) {
  const s = 512;
  const canvas = createCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rng = createRng(compass ? 611 : 601);

  ctx.fillStyle = '#27262a';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.03)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(rng() * s, rng() * s, 3, 3);
  }

  ctx.fillStyle = 'rgba(244, 240, 232, 0.78)';
  for (let i = 86; i <= s - 106; i += 44) {
    ctx.fillRect(i, 16, 22, 42);
    ctx.fillRect(i, s - 58, 22, 42);
    ctx.fillRect(16, i, 42, 22);
    ctx.fillRect(s - 58, i, 42, 22);
  }

  if (compass) {
    const cx = s * 0.5;
    const cy = s * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.30, 0, Math.PI * 2);
    ctx.fillStyle = '#2d2724';
    ctx.fill();
    ctx.strokeStyle = '#d16d3c';
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.22, 0, Math.PI * 2);
    ctx.strokeStyle = '#e8c48d';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.font = '800 28px "Space Grotesk", sans-serif';
    ctx.fillStyle = '#f8f2e6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', cx, cy - 116);
    ctx.fillText('S', cx, cy + 116);
    ctx.fillText('E', cx + 116, cy);
    ctx.fillText('W', cx - 116, cy);

    ctx.font = '800 24px "Space Grotesk", sans-serif';
    ctx.fillStyle = '#faf5eb';
    ctx.fillText('PHOENIX', cx, cy - 14);
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.fillStyle = '#e8a84c';
    ctx.fillText('CENTRAL & WASH', cx, cy + 16);
  }

  return finalizeTexture(THREE, canvas);
}

/**
 * Crisp Asphalt-Painted Street Name Stencil Texture
 */
function makePaintedStreetLabelTexture(THREE, text, {
  color = 'rgba(248, 244, 232, 0.92)',
  accent = null,
  sub = null
} = {}) {
  const w = 1024;
  const h = 224;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(20, 20, 24, 0.58)';
  ctx.fillRect(16, 20, w - 32, h - 40);

  if (accent) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(20, 24, w - 40, h - 48);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (sub) {
    ctx.font = '800 64px "Space Grotesk", "Inter", sans-serif';
    ctx.fillText(text, w * 0.5, h * 0.40, w * 0.90);
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillStyle = accent || '#f0c474';
    ctx.fillText(sub, w * 0.5, h * 0.74, w * 0.90);
  } else {
    ctx.font = '800 78px "Space Grotesk", "Inter", sans-serif';
    ctx.fillText(text, w * 0.5, h * 0.52, w * 0.92);
  }

  return finalizeTexture(THREE, canvas);
}

/**
 * Glowing Turquoise 6-Minute Walking Path Texture (Central Station -> Polk -> 3rd St -> PCC North)
 */
function makeWalkPathTexture(THREE) {
  const w = 256;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(22, 198, 192, 0.34)';
  ctx.fillRect(28, 0, w - 56, h);

  ctx.fillStyle = '#36f5e8';
  ctx.fillRect(24, 0, 12, h);
  ctx.fillRect(w - 36, 0, 12, h);

  ctx.strokeStyle = '#d8fffe';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let y = 72; y < h; y += 128) {
    ctx.beginPath();
    ctx.moveTo(w * 0.28, y + 26);
    ctx.lineTo(w * 0.50, y - 18);
    ctx.lineTo(w * 0.72, y + 26);
    ctx.stroke();
  }

  const tex = finalizeTexture(THREE, canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Flag CanvasTexture (US, Arizona, AmFest 2026)
 */
function makeFlagTexture(THREE, variant = 'az') {
  const w = 256;
  const h = 160;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  if (variant === 'us') {
    for (let i = 0; i < 13; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#b92c37' : '#f3efe6';
      ctx.fillRect(0, (i * h) / 13, w, h / 13 + 1);
    }
    ctx.fillStyle = '#1b3461';
    ctx.fillRect(0, 0, w * 0.42, h * 0.54);
    ctx.fillStyle = '#f3efe6';
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) {
        ctx.fillRect(10 + c * 19, 10 + r * 18, 6, 6);
      }
    }
  } else if (variant === 'az') {
    ctx.fillStyle = '#153466';
    ctx.fillRect(0, h * 0.5, w, h * 0.5);
    ctx.fillStyle = '#c83436';
    ctx.fillRect(0, 0, w, h * 0.5);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h * 0.5);
    ctx.clip();
    for (let i = 0; i < 13; i++) {
      const a0 = Math.PI + (i * Math.PI) / 13;
      const a1 = Math.PI + ((i + 1) * Math.PI) / 13;
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 0.5);
      ctx.lineTo(w / 2 + Math.cos(a0) * w, h * 0.5 + Math.sin(a0) * w);
      ctx.lineTo(w / 2 + Math.cos(a1) * w, h * 0.5 + Math.sin(a1) * w);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#eab134' : '#bf2c33';
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#c86b38';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? 34 : 14;
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = w / 2 + Math.cos(ang) * rad;
      const py = h * 0.5 + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#132442';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c9323d';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillRect(0, h - 24, w, 24);
    ctx.font = '800 32px "Space Grotesk", sans-serif';
    ctx.fillStyle = '#f8f2e4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AMFEST', w / 2, h * 0.44);
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillStyle = '#e8b34a';
    ctx.fillText('2026', w / 2, h * 0.68);
  }

  return finalizeTexture(THREE, canvas);
}

// ============================================================================
// SHARED ARCHITECTURAL GEOMETRY & PROP HELPERS (STRICT >= 0.05 CLEARANCE!)
// ============================================================================

function createSignMesh(THREE, width, height, texture, {
  frameColor = 0x1f2026,
  emissiveIntensity = 0.88,
  depth = 0.28,
  doubleSided = false
} = {}) {
  const g = new THREE.Group();
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.24, height + 0.24, depth),
    new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.42, metalness: 0.65 })
  );
  g.add(housing);

  const faceMat = new THREE.MeshStandardMaterial({
    map: texture,
    emissiveMap: texture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness: 0.30,
    metalness: 0.12
  });
  // Strict >= 0.06 clearance from housing face (ZERO Z-fighting!)
  const front = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
  front.position.z = depth * 0.5 + 0.06;
  g.add(front);

  if (doubleSided) {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
    back.position.z = -(depth * 0.5 + 0.06);
    back.rotation.y = Math.PI;
    g.add(back);
  }
  return g;
}

/**
 * Single-draw-call merged 9-frond sculpted Phoenix Date Palm Crown BufferGeometry
 */
function buildMergedPalmCrownGeometry(THREE, scale = 1) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vertOffset = 0;

  function pushQuad(p0, p1, p2, p3, nx, ny, nz) {
    positions.push(...p0, ...p1, ...p2, ...p3);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset, vertOffset + 2, vertOffset + 3);
    vertOffset += 4;
  }

  const frondCount = 9;
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.12;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const tier = i % 2;
    const fLen = (2.8 + tier * 0.45) * scale;
    const halfW = 0.28 * scale;
    const midY = (0.65 + tier * 0.32) * scale;
    const tipY = (-0.32 + tier * 0.24) * scale;
    const midR = fLen * 0.52;

    const pt = (r, lateral, y) => [
      r * sinA + lateral * cosA,
      y,
      r * cosA - lateral * sinA
    ];

    pushQuad(
      pt(0.12 * scale, -halfW * 0.5, 0.05 * scale),
      pt(0.12 * scale, halfW * 0.5, 0.05 * scale),
      pt(midR, halfW, midY),
      pt(midR, -halfW, midY),
      0, 1, 0
    );
    pushQuad(
      pt(midR, -halfW, midY),
      pt(midR, halfW, midY),
      pt(fLen, halfW * 0.14, tipY),
      pt(fLen, -halfW * 0.14, tipY),
      sinA * 0.4, 0.85, cosA * 0.4
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createPalmTree(THREE, shared, { height = 8.4, scale = 1, lean = 0.07, seed = 1 } = {}) {
  const rng = createRng(seed);
  const g = new THREE.Group();

  const h = height * scale;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19 * scale, 0.34 * scale, h, 7),
    shared.palmTrunkMat
  );
  trunk.position.set(lean * h * 0.25, h * 0.5, 0);
  trunk.rotation.z = -lean * 0.45;
  trunk.castShadow = true;
  g.add(trunk);

  const crown = new THREE.Mesh(shared.palmCrownGeo, shared.palmFrondMat);
  crown.position.set(lean * h * 0.48, h * 0.98, 0);
  crown.scale.setScalar(scale);
  crown.rotation.y = rng() * Math.PI * 2;
  g.add(crown);

  return { group: g, crown, phase: rng() * Math.PI * 2 };
}

/**
 * Single-draw-call merged Twisted Ironwood Desert Tree Silhouette (Fuentes Rally III!)
 */
function buildMergedIronwoodTreeGeometry(THREE, { scale = 1.0, seed = 13 } = {}) {
  const rng = createRng(seed);
  const positions = [];
  const normals = [];
  const indices = [];
  let vertOffset = 0;

  function appendTube(pA, pB, rA, rB, sides = 5) {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    if (len < 1e-4) return;
    dir.divideScalar(len);
    const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(dir, up).normalize();
    const v = new THREE.Vector3().crossVectors(dir, u).normalize();

    const baseIdx = vertOffset;
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const nx = u.x * ca + v.x * sa;
      const ny = u.y * ca + v.y * sa;
      const nz = u.z * ca + v.z * sa;
      positions.push(pA.x + nx * rA, pA.y + ny * rA, pA.z + nz * rA);
      normals.push(nx, ny, nz);
      positions.push(pB.x + nx * rB, pB.y + ny * rB, pB.z + nz * rB);
      normals.push(nx, ny, nz);
      vertOffset += 2;
    }
    for (let s = 0; s < sides; s++) {
      const sNext = (s + 1) % sides;
      const a0 = baseIdx + s * 2;
      const b0 = baseIdx + s * 2 + 1;
      const a1 = baseIdx + sNext * 2;
      const b1 = baseIdx + sNext * 2 + 1;
      indices.push(a0, a1, b1, a0, b1, b0);
    }
  }

  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3((rng() - 0.5) * 0.45 * scale, 1.55 * scale, (rng() - 0.5) * 0.45 * scale);
  const p2 = new THREE.Vector3(p1.x + (rng() - 0.5) * 0.55 * scale, 3.0 * scale, p1.z + (rng() - 0.5) * 0.55 * scale);
  appendTube(p0, p1, 0.34 * scale, 0.24 * scale, 6);
  appendTube(p1, p2, 0.24 * scale, 0.16 * scale, 6);

  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const start = i < 2 ? p1 : p2;
    const bLen = (1.7 + rng() * 1.4) * scale;
    const mid = new THREE.Vector3(
      start.x + Math.cos(yaw) * bLen * 0.72,
      start.y + (0.95 + rng() * 0.85) * scale,
      start.z + Math.sin(yaw) * bLen * 0.72
    );
    appendTube(start, mid, 0.14 * scale, 0.08 * scale, 5);

    for (let f = 0; f < 2; f++) {
      const fYaw = yaw + (f === 0 ? -0.55 : 0.55) + (rng() - 0.5) * 0.25;
      const fLen = (1.1 + rng() * 0.9) * scale;
      const tip = new THREE.Vector3(
        mid.x + Math.cos(fYaw) * fLen,
        mid.y + (0.45 + rng() * 0.85) * scale,
        mid.z + Math.sin(fYaw) * fLen
      );
      appendTube(mid, tip, 0.075 * scale, 0.025 * scale, 4);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createParkedCar(THREE, colorHex = 0x5a6470) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.32, metalness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2838, roughness: 0.12, metalness: 0.85 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.85 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.66, 4.35), bodyMat);
  chassis.position.y = 0.58;
  chassis.castShadow = true;
  g.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.58, 2.2), glassMat);
  cabin.position.set(0, 1.15, -0.15);
  g.add(cabin);

  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.86, 1.32], [0.86, 1.32], [-0.86, -1.32], [0.86, -1.32]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.32, wz);
    g.add(w);
  }
  return g;
}

function createWavingFlag(THREE, texture, { poleHeight = 11.4, flagW = 3.2, flagH = 1.95 } = {}) {
  const g = new THREE.Group();

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.11, poleHeight, 8),
    new THREE.MeshStandardMaterial({ color: 0xd4d8de, roughness: 0.26, metalness: 0.88 })
  );
  pole.position.y = poleHeight * 0.5;
  pole.castShadow = true;
  g.add(pole);

  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 10, 4);
  flagGeo.translate(flagW * 0.5 + 0.08, 0, 0);
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.65, side: THREE.DoubleSide })
  );
  flagMesh.position.y = poleHeight - flagH * 0.55;
  flagMesh.castShadow = true;
  g.add(flagMesh);

  return { group: g, flagGeo, flagW };
}

function createStreetLamp(THREE, shared, height = 6.2) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, height, 7), shared.lampPoleMat);
  pole.position.y = height * 0.5;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.09), shared.lampPoleMat);
  arm.position.set(0.42, height - 0.15, 0);
  g.add(arm);

  const bulb = new THREE.Mesh(shared.lampBulbGeo, shared.lampBulbMat);
  bulb.position.set(0.82, height - 0.28, 0);
  g.add(bulb);

  return g;
}

function createStreetSignPost(THREE, shared, labelA, labelB) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.9, 7), shared.lampPoleMat);
  pole.position.y = 2.45;
  g.add(pole);

  const texA = makeSignTexture(THREE, {
    width: 512,
    height: 112,
    bg: '#0c5234',
    border: '#eaf5ee',
    borderWidth: 6,
    lines: [{ text: labelA, size: 42, color: '#ffffff' }]
  });
  const bladeA = createSignMesh(THREE, 3.1, 0.68, texA, {
    frameColor: 0x0b3a25,
    emissiveIntensity: 0.65,
    depth: 0.08,
    doubleSided: true
  });
  bladeA.position.set(0, 4.85, 0);
  g.add(bladeA);

  if (labelB) {
    const texB = makeSignTexture(THREE, {
      width: 512,
      height: 112,
      bg: '#0c5234',
      border: '#eaf5ee',
      borderWidth: 6,
      lines: [{ text: labelB, size: 42, color: '#ffffff' }]
    });
    const bladeB = createSignMesh(THREE, 3.1, 0.68, texB, {
      frameColor: 0x0b3a25,
      emissiveIntensity: 0.65,
      depth: 0.08,
      doubleSided: true
    });
    bladeB.position.set(0, 4.10, 0);
    bladeB.rotation.y = Math.PI * 0.5;
    g.add(bladeB);
  }
  return g;
}

// ============================================================================
// VENUE 1: CENTRAL STATION GARAGE (300 N CENTRAL AVE — BOOKED 8'2" ONLY!)
// ============================================================================
// Local +Z faces WORLD NORTH (-Z) onto W POLK ST (south side of W Polk St!).
// Local -X = WORLD EAST (The Maeve 33-story near Central Ave), Local +X = WORLD WEST (ANOVA 22-story).
// HOLLOW WALK-IN & DRIVABLE BAY: localX in [-7.8, +7.8], localZ in [+1.8, +16.2], y in [0.02, 4.32]!

function buildCentralStationVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Porous Civic Transit Plaza Pad (stops cleanly behind the flush W Polk St ramp bay!)
  const plazaPad = new THREE.Mesh(
    new THREE.BoxGeometry(33.5, 0.24, 17.6),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.csPlazaStone, roughness: 0.78 })
  );
  plazaPad.position.set(0, 0.12, -7.2);
  plazaPad.receiveShadow = true;
  g.add(plazaPad);

  const crispWhiteMat = new THREE.MeshStandardMaterial({
    map: shared.concreteWhiteTex,
    color: ARCH_PALETTE.csCrispWhite,
    roughness: 0.36,
    metalness: 0.10
  });
  const warmWhiteMat = new THREE.MeshStandardMaterial({
    map: shared.concreteWhiteTex,
    color: ARCH_PALETTE.csWarmWhite,
    roughness: 0.42,
    metalness: 0.08
  });

  const podiumGlassTex = makeSkyscraperCurtainWallTexture(THREE, { cols: 10, rows: 3, seed: 301 });
  const podiumGlassMat = new THREE.MeshStandardMaterial({
    map: podiumGlassTex,
    emissiveMap: podiumGlassTex,
    emissive: new THREE.Color(0xffdfa6),
    emissiveIntensity: 0.22,
    roughness: 0.14,
    metalness: 0.72
  });

  const maeveGlassTex = makeSkyscraperCurtainWallTexture(THREE, { cols: 7, rows: 15, seed: 311 });
  const anovaGlassTex = makeSkyscraperCurtainWallTexture(THREE, { cols: 6, rows: 11, seed: 319 });

  const maeveTowerMat = new THREE.MeshStandardMaterial({
    map: maeveGlassTex,
    emissiveMap: maeveGlassTex,
    emissive: new THREE.Color(0xffdea6),
    emissiveIntensity: 0.26,
    roughness: 0.14,
    metalness: 0.68
  });
  const anovaTowerMat = new THREE.MeshStandardMaterial({
    map: anovaGlassTex,
    emissiveMap: anovaGlassTex,
    emissive: new THREE.Color(0xffdea6),
    emissiveIntensity: 0.24,
    roughness: 0.15,
    metalness: 0.66
  });

  // Ground-Level Porous Civic Transit Podium (split cleanly BEHIND & BESIDE the hollow W Polk St ramp bay!)
  // Rear Podium Core: localZ in [-9.4, +1.2]
  const podiumRear = new THREE.Mesh(new THREE.BoxGeometry(28.0, 5.2, 10.6), podiumGlassMat);
  podiumRear.position.set(0, 2.84, -4.1);
  podiumRear.castShadow = true;
  podiumRear.receiveShadow = true;
  g.add(podiumRear);

  // Flanking Ground Piers cleanly OUTSIDE |localX| > 8.2 (framing the open 15.6m walkable/drivable ramp bay!)
  for (const sx of [-11.2, 11.2]) {
    const sidePier = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.2, 7.2), podiumGlassMat);
    sidePier.position.set(sx, 2.84, 4.8);
    sidePier.castShadow = true;
    g.add(sidePier);
  }

  // Elevated Luminous White Structural Transfer Slab spanning cleanly ABOVE the ground bay (y = 5.4..6.16)
  const podiumSlab = new THREE.Mesh(new THREE.BoxGeometry(29.8, 0.76, 17.8), crispWhiteMat);
  podiumSlab.position.set(0, 5.78, -0.5);
  podiumSlab.castShadow = true;
  g.add(podiumSlab);

  // Cantilevered Shaded Civic Transit Plaza Canopy on the South/Central Ave edge (porous outdoor pavilion!)
  const shadeCanopy = new THREE.Mesh(new THREE.BoxGeometry(26.0, 0.34, 5.0), crispWhiteMat);
  shadeCanopy.position.set(0, 4.6, -12.0);
  shadeCanopy.castShadow = true;
  g.add(shadeCanopy);
  for (const cx of [-11.4, -3.8, 3.8, 11.4]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.35, 8), crispWhiteMat);
    col.position.set(cx, 2.4, -13.8);
    g.add(col);
  }

  // EAST TOWER: 33-Story "The Maeve" (local -X -> World EAST closest to N Central Ave!)
  const maeveH = 29.0;
  const towerMaeve = new THREE.Mesh(new THREE.BoxGeometry(10.8, maeveH, 10.8), maeveTowerMat);
  towerMaeve.position.set(-7.6, 6.16 + maeveH * 0.5, -1.2);
  towerMaeve.castShadow = true;
  g.add(towerMaeve);

  for (let y = 9.8; y <= 34.8; y += 4.1) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(11.9, 0.44, 11.9), crispWhiteMat);
    slab.position.set(-7.6, y, -1.2);
    slab.castShadow = true;
    g.add(slab);
  }
  for (const [cx, cz] of [[-13.0, -6.6], [-2.2, -6.6], [-13.0, 4.2], [-2.2, 4.2]]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.62, maeveH + 0.6, 0.62), crispWhiteMat);
    pil.position.set(cx, 6.16 + maeveH * 0.5, cz);
    g.add(pil);
  }

  // Subtle emerald architectural crown halo + sleek "THE MAEVE" illuminated crown signage (P1-9!)
  const crownGlowE = new THREE.Mesh(
    new THREE.BoxGeometry(12.0, 0.28, 12.0),
    new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.csSafeGreen })
  );
  crownGlowE.position.set(-7.6, 35.46, -1.2);
  g.add(crownGlowE);

  const maeveCrownTex = makeSignTexture(THREE, {
    width: 768,
    height: 160,
    bg: '#10181f',
    bg2: '#0b1116',
    border: '#1ee68a',
    borderWidth: 6,
    lines: [
      { text: 'T H E   M A E V E', size: 54, color: '#f8faf8', glow: '#1ee68a', glowBlur: 14 },
      { text: 'CENTRAL STATION · EAST TOWER', size: 22, color: '#9effcf' }
    ]
  });
  const maeveCrownN = createSignMesh(THREE, 9.6, 1.85, maeveCrownTex, {
    frameColor: 0x162228,
    emissiveIntensity: 0.94,
    doubleSided: true
  });
  maeveCrownN.position.set(-7.6, 36.65, 4.35);
  g.add(maeveCrownN);

  // WEST TOWER: 22-Story "ANOVA" (local +X -> World WEST!)
  const anovaH = 20.4;
  const towerAnova = new THREE.Mesh(new THREE.BoxGeometry(10.4, anovaH, 10.4), anovaTowerMat);
  towerAnova.position.set(7.6, 6.16 + anovaH * 0.5, -1.2);
  towerAnova.castShadow = true;
  g.add(towerAnova);

  for (let y = 9.8; y <= 26.2; y += 4.1) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.42, 11.5), crispWhiteMat);
    slab.position.set(7.6, y, -1.2);
    slab.castShadow = true;
    g.add(slab);
  }
  for (const [cx, cz] of [[2.4, -6.4], [12.8, -6.4], [2.4, 4.0], [12.8, 4.0]]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.58, anovaH + 0.5, 0.58), crispWhiteMat);
    pil.position.set(cx, 6.16 + anovaH * 0.5, cz);
    g.add(pil);
  }

  // Sleek illuminated "ANOVA" crown badge on West Tower (P1-9!)
  const anovaCrownTex = makeSignTexture(THREE, {
    width: 768,
    height: 160,
    bg: '#10181f',
    bg2: '#0b1116',
    border: '#d6e4ee',
    borderWidth: 6,
    lines: [
      { text: 'A N O V A', size: 60, color: '#ffffff', glow: '#9bd8ff', glowBlur: 14 },
      { text: 'CENTRAL STATION · WEST TOWER', size: 22, color: '#cde8ff' }
    ]
  });
  const anovaCrownN = createSignMesh(THREE, 9.2, 1.80, anovaCrownTex, {
    frameColor: 0x162228,
    emissiveIntensity: 0.92,
    doubleSided: true
  });
  anovaCrownN.position.set(7.6, 27.75, 4.15);
  g.add(anovaCrownN);

  // Podium Signage facing South/Central Ave Civic Plaza (local -Z, clear >= 0.14 off slab!)
  const csSouthSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 168,
    bg: '#10241d',
    bg2: '#091511',
    border: '#1ee68a',
    borderWidth: 8,
    lines: [
      { text: 'CENTRAL STATION · 300 N CENTRAL AVE', size: 44, color: '#ffffff', glow: '#1ee68a', glowBlur: 12 },
      { text: 'BOOKED GARAGE (8\'2" CLEARANCE) · ENTER VIA W POLK ST RAMP', size: 23, color: '#9effcf' }
    ]
  });
  const csSouthSign = createSignMesh(THREE, 21.5, 2.75, csSouthSignTex, {
    frameColor: 0x162620,
    emissiveIntensity: 0.90,
    doubleSided: false
  });
  csSouthSign.position.set(0, 7.7, -9.85);
  csSouthSign.rotation.y = Math.PI;
  g.add(csSouthSign);

  // ---------- ONE CLEAN ARCHITECTURAL GREEN-ACCENTED W POLK ST DOWN-RAMP (DRIVABLE & WALKABLE!) ----------
  // Flush apron spans localZ = +1.8 .. +17.8 (y = 0.020) — 100% hollow & unobstructed for venue-interiors.js gate arm!
  const rampApron = new THREE.Mesh(
    new THREE.PlaneGeometry(16.0, 16.2),
    new THREE.MeshStandardMaterial({
      color: ARCH_PALETTE.asphalt,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  rampApron.rotation.x = -Math.PI / 2;
  rampApron.position.set(0, 0.020, 9.8);
  rampApron.receiveShadow = true;
  g.add(rampApron);

  // Clean architectural white-concrete parapet guide walls strictly outside |localX| > 7.9 (leaves full 15.6m bay clear!)
  for (const wx of [-8.2, 8.2]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.30, 8.4), warmWhiteMat);
    wall.position.set(wx, 0.65, 12.6);
    wall.castShadow = true;
    g.add(wall);

    const led = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.08, 8.0),
      new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.csSafeGreen })
    );
    led.position.set(wx, 1.36, 12.6);
    g.add(led);
  }

  // Architectural Emerald Portal Arch right at the W Polk St curb (localZ = +16.8, clearance 4.10m!)
  const portalSteelMat = new THREE.MeshStandardMaterial({ color: 0x1b2624, roughness: 0.34, metalness: 0.78 });
  const barClearanceY = 4.10;
  for (const px of [-8.0, 8.0]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, barClearanceY + 2.4, 0.55), portalSteelMat);
    post.position.set(px, (barClearanceY + 2.4) * 0.5, 16.8);
    post.castShadow = true;
    g.add(post);
  }

  const safeBannerTex = makeSignTexture(THREE, {
    width: 1280,
    height: 224,
    bg: '#08261b',
    bg2: '#051710',
    border: '#1ee68a',
    borderWidth: 10,
    lines: [
      { text: 'CENTRAL STATION GARAGE · 8\'2" CLEARANCE · BOOKED', size: 44, color: '#45ffab', glow: '#1ee68a', glowBlur: 16 },
      { text: 'W POLK ST DOWN-RAMP · 4×24 HR CONFIRMED · 6-MIN WALK TO PCC NORTH', size: 24, color: '#ecfff5' }
    ]
  });
  const safeBanner = createSignMesh(THREE, 15.6, 2.25, safeBannerTex, {
    frameColor: 0x0c3424,
    emissiveIntensity: 0.96,
    doubleSided: true
  });
  safeBanner.position.set(0, barClearanceY + 1.45, 16.8);
  g.add(safeBanner);

  const safeBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 14.8, 12),
    new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.csSafeGreen })
  );
  safeBar.rotation.z = Math.PI / 2;
  safeBar.position.set(0, barClearanceY, 16.8);
  g.add(safeBar);

  // Shaded Palm Civic Transit Plaza benches & date palms
  const benchMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d5, roughness: 0.65 });
  for (const bx of [-8.0, 0.0, 8.0]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.50, 0.85), benchMat);
    bench.position.set(bx, 0.49, -12.6);
    g.add(bench);
  }

  for (const [px, pz] of [[-14.5, -13.2], [-14.5, 6.2], [14.5, -13.2], [14.5, 6.2]]) {
    const palm = createPalmTree(THREE, shared, { height: 8.2, scale: 0.94, seed: Math.round(px * 9 + pz * 7) + 520 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  const rampLight = new THREE.PointLight(0x1ee68a, 18, 28, 2);
  rampLight.position.set(0, 5.2, 14.5);
  g.add(rampLight);

  return g;
}

// ============================================================================
// VENUE 2: PHOENIX CONVENTION CENTER — NORTH BUILDING (100 N 3RD ST)
// ============================================================================
// HOLLOW WALK-IN SOARING GLASS ATRIUM: localX in [-9.6, +9.6], localZ in [-4.2, +8.2], y in [0.24, 7.24]!
// Includes Populous striated sandstone stair towers, gleaming AZ copper bands & iconic N 3rd St sky bridge!

function buildPCCVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Raised travertine Third Street Canyon civic plaza
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(36.0, 0.24, 27.0),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.plazaStone, roughness: 0.82 })
  );
  pad.position.set(0, 0.12, 0.5);
  pad.receiveShadow = true;
  g.add(pad);

  const sandstoneTex = makeSandstoneStrataTexture(THREE);
  const sandstoneMat = new THREE.MeshStandardMaterial({ map: sandstoneTex, roughness: 0.76, metalness: 0.04 });
  const copperTex = makePerforatedCopperTexture(THREE);
  const copperMat = new THREE.MeshStandardMaterial({
    map: copperTex,
    roughness: 0.28,
    metalness: 0.78,
    emissive: new THREE.Color(0x3a1808),
    emissiveIntensity: 0.24
  });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.pccBronze, roughness: 0.34, metalness: 0.80 });
  const skyGlassMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.pccSkyGlass,
    emissive: new THREE.Color(0x306a78),
    emissiveIntensity: 0.32,
    transparent: true,
    opacity: 0.56,
    roughness: 0.10,
    metalness: 0.78
  });

  // Rear Main Exhibition Hall (strictly behind localZ = -4.6 so front atrium is 100% HOLLOW!)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(29.6, 12.4, 7.2), sandstoneMat);
  mainBody.position.set(0, 6.44, -8.2);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  g.add(mainBody);

  // Flanking Grooved Grand Canyon Sandstone Stair Towers (strictly outside |localX| > 10.2!)
  for (const sx of [-13.0, 13.0]) {
    const canyonTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 15.8, 12.2), sandstoneMat);
    canyonTower.position.set(sx, 8.14, 1.5);
    canyonTower.castShadow = true;
    canyonTower.receiveShadow = true;
    g.add(canyonTower);

    for (let y = 3.4; y <= 13.8; y += 3.4) {
      const reveal = new THREE.Mesh(new THREE.BoxGeometry(5.86, 0.32, 12.46), bronzeMat);
      reveal.position.set(sx, y, 1.5);
      g.add(reveal);
    }
  }

  // Elevated Upper Atrium Ceiling & Gleaming Arizona Copper Cladding Span (strictly ABOVE y = 7.35!)
  const copperSpan = new THREE.Mesh(new THREE.BoxGeometry(30.4, 5.4, 19.6), copperMat);
  copperSpan.position.set(0, 10.05, -2.0);
  copperSpan.castShadow = true;
  g.add(copperSpan);

  // Cantilevered Metallic Arizona Copper Architectural Fins (above atrium entry!)
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.6, 1.35), copperMat);
    fin.position.set(i * 4.0, 10.05, 8.45);
    fin.castShadow = true;
    g.add(fin);
  }

  // Iconic Third Street Canyon Turquoise-Tinted Glass Clerestory & Side Flanking Transoms
  // Leaves CENTER 10.4m x 4.4m walk-in doorway 100% OPEN at ground level!
  const upperGlassTransom = new THREE.Mesh(new THREE.BoxGeometry(19.6, 2.8, 0.24), skyGlassMat);
  upperGlassTransom.position.set(0, 5.95, 8.2);
  g.add(upperGlassTransom);
  for (const gx of [-7.6, 7.6]) {
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.3, 0.24), skyGlassMat);
    sideGlass.position.set(gx, 2.40, 8.2);
    g.add(sideGlass);
  }

  // Cantilevered Bronze Shade-Truss Canopy over Open Atrium Entrance
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(24.2, 0.68, 5.8), bronzeMat);
  canopy.position.set(0, 7.65, 9.6);
  canopy.castShadow = true;
  g.add(canopy);

  const canopyGlow = new THREE.Mesh(
    new THREE.BoxGeometry(23.4, 0.16, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xffc675 })
  );
  canopyGlow.position.set(0, 7.28, 12.45);
  g.add(canopyGlow);

  // Slender outer canopy columns strictly outside center doorway!
  for (const cx of [-9.8, -5.6, 5.6, 9.8]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 7.2, 10), bronzeMat);
    col.position.set(cx, 3.84, 11.4);
    col.castShadow = true;
    g.add(col);
  }

  // Iconic Third Street Canyon Sky Bridge projecting gracefully East toward N 3rd St (y = 9.0m, high clearance!)
  const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.0, 4.4), skyGlassMat);
  skyBridge.position.set(18.8, 9.2, -1.2);
  g.add(skyBridge);
  const bridgeTop = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.42, 4.8), copperMat);
  bridgeTop.position.set(18.8, 10.85, -1.2);
  g.add(bridgeTop);
  const bridgeBot = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.42, 4.8), bronzeMat);
  bridgeBot.position.set(18.8, 7.55, -1.2);
  g.add(bridgeBot);

  // Rooftop Crown + Clean Architectural AMERICAFEST 2026 Marquee
  const roofCrown = new THREE.Mesh(new THREE.BoxGeometry(21.0, 1.5, 11.0), bronzeMat);
  roofCrown.position.set(0, 13.5, -3.4);
  g.add(roofCrown);

  const roofSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 216,
    bg: '#13213b',
    bg2: '#0c1528',
    border: '#d97a41',
    borderWidth: 10,
    lines: [
      { text: 'AMERICAFEST 2026 · PCC NORTH', size: 54, color: '#ffffff', glow: '#ff8a47', glowBlur: 16 },
      { text: 'PHOENIX CONVENTION CENTER · 100 N 3RD ST · DEC 17–20', size: 28, color: '#f3c57a' }
    ]
  });
  const roofSign = createSignMesh(THREE, 23.0, 3.85, roofSignTex, { emissiveIntensity: 0.94, doubleSided: true });
  roofSign.position.set(0, 15.6, 4.8);
  g.add(roofSign);

  const entrySignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 132,
    bg: '#281c16',
    border: '#e59a3c',
    borderWidth: 6,
    lines: [
      { text: '100 N 3RD ST · WALK-IN NORTH ATRIUM · CLEAR BAGS ≤ 12"×6"×12"', size: 31, color: '#faf3e6' }
    ]
  });
  const entrySign = createSignMesh(THREE, 19.2, 1.55, entrySignTex, { emissiveIntensity: 0.86 });
  entrySign.position.set(0, 8.50, 12.65);
  g.add(entrySign);

  // 3 Animated Waving Flags along front plaza
  [
    { x: -13.6, z: 11.8, variant: 'us' },
    { x: -10.8, z: 12.4, variant: 'az' },
    { x: 13.2, z: 12.0, variant: 'amfest' }
  ].forEach((fs, i) => {
    const fl = createWavingFlag(THREE, makeFlagTexture(THREE, fs.variant), { poleHeight: 11.2 });
    fl.group.position.set(fs.x, 0.24, fs.z);
    g.add(fl.group);
    animHooks.flags.push({ ...fl, phase: i * 1.4 });
  });

  const lobbyLight = new THREE.PointLight(0xffb563, 22, 34, 2);
  lobbyLight.position.set(0, 5.4, 9.5);
  g.add(lobbyLight);

  for (const [px, pz, s] of [[-16.2, 11.2, 1.02], [16.2, 11.2, 1.02], [-16.2, -10.4, 0.94], [16.2, -10.4, 0.94]]) {
    const palm = createPalmTree(THREE, shared, { height: 8.5, scale: s, seed: Math.round(px * 13 + pz * 7) + 400 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  return g;
}

// ============================================================================
// VENUE 3: SONESTA SELECT CAMELBACK (#1 PICK — 2101 E CAMELBACK RD, NNE!)
// ============================================================================
// HOLLOW WALK-IN LOBBY CAVITY: localX in [+1.2, +14.8], localZ in [-13.4, -3.8], y in [0.24, 4.54]!
// Open front entrance (localZ = -3.8) + open west courtyard passage (localX = +1.2) onto walkable pool deck!

function buildSonestaVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Raised travertine hotel & walkable pool courtyard pad (leaves front F-150 lot 100% FLUSH at y = 0.020!)
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(38.0, 0.24, 24.5),
    new THREE.MeshStandardMaterial({ color: 0xd8c3a5, roughness: 0.84 })
  );
  pad.position.set(0, 0.12, -2.5);
  pad.receiveShadow = true;
  g.add(pad);

  const stuccoMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sonestaStucco, roughness: 0.80 });
  const warmStuccoMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sonestaStuccoWarm, roughness: 0.82 });
  const terraTex = makeTerracottaTileTexture(THREE);
  const terraMat = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.66, metalness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sonestaTrim, roughness: 0.52, metalness: 0.35 });

  const wingWinTex = makeWindowFacadeTexture(THREE, {
    cols: 8,
    rows: 3,
    wallColor: '#dec9a8',
    mullionColor: '#4f3428',
    darkWindow: '#243c4d',
    litColors: ['#ffe2aa', '#ffd182', '#ffedbf'],
    litChance: 0.72,
    spandrelBand: '#d4b490',
    grainStrength: 0.055,
    seed: 412
  });
  const wingWinMat = new THREE.MeshStandardMaterial({
    map: wingWinTex,
    emissiveMap: wingWinTex,
    emissive: new THREE.Color(0xffca7a),
    emissiveIntensity: 0.28,
    roughness: 0.42,
    metalness: 0.15
  });

  // 1. Upper 3 Stories of North Wing spanning cleanly OVER the hollow ground-floor lobby (y = 4.60 .. 11.40)
  const northUpper = new THREE.Mesh(new THREE.BoxGeometry(32.0, 6.8, 9.6), wingWinMat);
  northUpper.position.set(-0.6, 8.00, -9.0);
  northUpper.castShadow = true;
  northUpper.receiveShadow = true;
  g.add(northUpper);

  // Spanish Terracotta Barrel-Tile Eaves + Parapet
  const roofN = new THREE.Mesh(new THREE.BoxGeometry(33.2, 0.90, 10.6), terraMat);
  roofN.position.set(-0.6, 11.85, -9.0);
  roofN.castShadow = true;
  g.add(roofN);
  const parapetN = new THREE.Mesh(new THREE.BoxGeometry(31.6, 0.50, 9.2), stuccoMat);
  parapetN.position.set(-0.6, 12.55, -9.0);
  g.add(parapetN);

  // 2. Ground-Floor Recessed NW Structural Corner Pier ONLY (P0-17: clears entire west courtyard sightline from lobby doors!)
  // Leaves localX in [-12.6, +1.2], localZ in [-13.4, -3.8] 100% OPEN sunlit resort pool courtyard!
  const groundNW = new THREE.Mesh(new THREE.BoxGeometry(4.0, 4.36, 4.6), warmStuccoMat);
  groundNW.position.set(-14.6, 2.42, -11.5);
  groundNW.castShadow = true;
  g.add(groundNW);

  // Slim architectural stucco portico columns along rear edge supporting North Wing upper floors (zero obstruction!)
  for (const [cx, cz] of [[-7.6, -13.1], [-2.4, -13.1]]) {
    const pCol = new THREE.Mesh(new THREE.BoxGeometry(0.62, 4.36, 0.62), stuccoMat);
    pCol.position.set(cx, 2.42, cz);
    pCol.castShadow = true;
    g.add(pCol);
  }

  // 3. Exterior Shell Walls framing the Hollow Walk-In Lobby Cavity (localX in [+1.2, +14.8], localZ in [-13.4, -3.8])
  const lobbyRearWall = new THREE.Mesh(new THREE.BoxGeometry(14.5, 4.36, 0.45), warmStuccoMat);
  lobbyRearWall.position.set(8.15, 2.42, -13.65);
  g.add(lobbyRearWall);
  const lobbyEastWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.36, 10.0), warmStuccoMat);
  lobbyEastWall.position.set(15.15, 2.42, -8.8);
  g.add(lobbyEastWall);

  // 4. Full 4-Story West Wing cleanly south of the pool courtyard vista (localZ in [-3.4, +6.8] -> open sunset vista west of pool!)
  const westWing = new THREE.Mesh(new THREE.BoxGeometry(7.6, 11.16, 10.2), wingWinMat);
  westWing.position.set(-12.8, 5.82, 1.7);
  westWing.castShadow = true;
  westWing.receiveShadow = true;
  g.add(westWing);
  const roofW = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.90, 11.2), terraMat);
  roofW.position.set(-12.8, 11.85, 1.7);
  roofW.castShadow = true;
  g.add(roofW);

  // Crisp Bronze Courtyard Balconies on upper floors (strict >= 0.08 proud of facade!)
  for (let floor = 2; floor <= 3; floor++) {
    const by = floor * 2.55 + 0.80;
    for (let bx = -6.0; bx <= 11.0; bx += 4.2) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.18, 1.05), warmStuccoMat);
      slab.position.set(bx, by, -3.72);
      g.add(slab);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.72, 0.08), trimMat);
      rail.position.set(bx, by + 0.45, -3.24);
      g.add(rail);
    }
  }

  // Covered Porte-Cochère extending cleanly in front of the open walk-in lobby entrance (localZ = -3.8..+2.4)
  const porteCanopy = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.68, 6.2), terraMat);
  porteCanopy.position.set(10.0, 4.62, -0.7);
  porteCanopy.castShadow = true;
  g.add(porteCanopy);
  for (const [cx, cz] of [[15.2, -3.0], [15.2, 1.8]]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.35, 0.55), stuccoMat);
    col.position.set(cx, 2.42, cz);
    g.add(col);
  }

  const sonestaSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 200,
    bg: '#4d2318',
    bg2: '#2e130c',
    border: '#f0b86e',
    borderWidth: 8,
    lines: [
      { text: 'SONESTA SELECT · CAMELBACK', size: 52, color: '#fff8ec', glow: '#ff9e52', glowBlur: 16 },
      { text: '#1 PICK · $552.50 REFUNDABLE · FREE F-150 OPEN LOT · 2101 E CAMELBACK', size: 22, color: '#ffd48f' }
    ]
  });
  const sonestaSign = createSignMesh(THREE, 18.0, 3.1, sonestaSignTex, {
    frameColor: 0x3b1c14,
    emissiveIntensity: 0.92,
    doubleSided: true
  });
  sonestaSign.position.set(0.5, 13.9, -4.0);
  g.add(sonestaSign);

  // WALKABLE Sunlit Travertine Pool Courtyard extending seamlessly directly outside the -X lobby sliding glass doors!
  const poolDeck = new THREE.Mesh(
    new THREE.BoxGeometry(15.2, 0.12, 19.4),
    new THREE.MeshStandardMaterial({ color: 0xe8d9c3, roughness: 0.76 })
  );
  poolDeck.position.set(-4.6, 0.30, -3.0);
  poolDeck.receiveShadow = true;
  g.add(poolDeck);

  // Shimmering Turquoise Pool aligned DIRECTLY outside the lobby's West Courtyard Glass Doors (localZ = -8.6)!
  // Leaves wide 4.5m open travertine poolside walkway at localX in [-3.3, +1.2] right outside the sliding doors!
  const coping = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.20, 6.8),
    new THREE.MeshStandardMaterial({ color: 0xf5ede0, roughness: 0.62 })
  );
  coping.position.set(-6.4, 0.37, -7.2);
  g.add(coping);

  const poolTex = makePoolWaterTexture(THREE);
  const poolWaterMat = new THREE.MeshStandardMaterial({
    map: poolTex,
    emissiveMap: poolTex,
    emissive: new THREE.Color(0x1ee5eb),
    emissiveIntensity: 0.72,
    roughness: 0.10,
    metalness: 0.30
  });
  const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.8), poolWaterMat);
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(-6.4, 0.53, -7.2);
  g.add(poolWater);
  animHooks.poolWater = { tex: poolTex, mat: poolWaterMat };

  // Circular Bubbling Courtyard Hot Tub right in the sunny south-central courtyard!
  const tubRim = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.85, 0.42, 18),
    new THREE.MeshStandardMaterial({ color: 0xf5ede0, roughness: 0.62 })
  );
  tubRim.position.set(-1.6, 0.48, -0.4);
  g.add(tubRim);
  const tubWater = new THREE.Mesh(new THREE.CircleGeometry(1.42, 18), poolWaterMat);
  tubWater.rotation.x = -Math.PI / 2;
  tubWater.position.set(-1.6, 0.75, -0.4);
  g.add(tubWater);

  const poolLight = new THREE.PointLight(0x28e8ee, 22, 26, 2);
  poolLight.position.set(-5.8, 3.0, -7.0);
  g.add(poolLight);

  // 4 Resort Lounge Umbrellas + Loungers framing the turquoise pool & sunny courtyard
  const umbrellaColors = [0xd44d2e, 0xe8a83c, 0xd44d2e, 0x2e8b6e];
  const uPoleMat = new THREE.MeshStandardMaterial({ color: 0xf0ebe1 });
  const loungerMat = new THREE.MeshStandardMaterial({ color: 0xf5efe6, roughness: 0.78 });
  [[-10.4, -8.2], [-10.4, -4.8], [-5.2, 3.8], [2.4, 3.6]].forEach(([ux, uz], idx) => {
    const uGroup = new THREE.Group();
    uGroup.position.set(ux, 0.36, uz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), uPoleMat);
    pole.position.y = 1.15;
    uGroup.add(pole);
    const top = new THREE.Mesh(
      new THREE.ConeGeometry(1.42, 0.56, 8),
      new THREE.MeshStandardMaterial({ color: umbrellaColors[idx], roughness: 0.68, side: THREE.DoubleSide })
    );
    top.position.y = 2.32;
    top.castShadow = true;
    uGroup.add(top);
    const lounger = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.28, 1.95), loungerMat);
    lounger.position.set(0.82, 0.22, 0);
    uGroup.add(lounger);
    g.add(uGroup);
  });

  // Glowing Courtyard Fire-Pit Bowl beside the pool & hot tub
  const firePit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.85, 0.55, 10),
    new THREE.MeshStandardMaterial({ color: 0x5c4638, roughness: 0.85 })
  );
  firePit.position.set(-6.4, 0.64, 0.4);
  g.add(firePit);
  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff8030 })
  );
  ember.scale.set(1, 0.45, 1);
  ember.position.set(-6.4, 0.95, 0.4);
  g.add(ember);
  animHooks.pulseMeshes.push({ mesh: ember, base: 0.45, amp: 0.14, speed: 6.2, type: 'scaleY' });

  // WIDE FLUSH (y = 0.020) 100% DRIVABLE OPEN-AIR F-150 SURFACE PARKING LOT!
  const lotTex = makeSurfaceLotTexture(THREE, { label: 'SONESTA FREE OPEN-AIR F-150 LOT', accent: '#36f0a5' });
  const lotMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(32.0, 12.6),
    new THREE.MeshStandardMaterial({
      map: lotTex,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  lotMesh.rotation.x = -Math.PI / 2;
  lotMesh.position.set(1.0, 0.020, 16.4);
  lotMesh.receiveShadow = true;
  g.add(lotMesh);

  [
    { x: 6.6, z: 12.8, rot: 0, col: 0x4c5866 },
    { x: 12.0, z: 12.8, rot: 0, col: 0xd9d2c5 },
    { x: 9.4, z: 20.0, rot: Math.PI, col: 0x324b5e }
  ].forEach((c) => {
    const car = createParkedCar(THREE, c.col);
    car.position.set(c.x, 0.025, c.z);
    car.rotation.y = c.rot;
    g.add(car);
  });

  for (const lx of [-15.8, 17.6]) {
    const lamp = createStreetLamp(THREE, shared, 6.0);
    lamp.position.set(lx, 0.02, 16.2);
    lamp.rotation.y = lx < 0 ? 0 : Math.PI;
    g.add(lamp);
  }

  [
    [-12.2, -7.2, 0.96], [10.4, 6.2, 0.94],
    [-16.8, 8.6, 1.04], [17.0, 4.4, 0.96]
  ].forEach(([px, pz, s], i) => {
    const palm = createPalmTree(THREE, shared, { height: 8.6, scale: s, lean: i % 2 === 0 ? 0.09 : -0.08, seed: 610 + i * 17 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  });

  return g;
}

// ============================================================================
// VENUE 4: HOLIDAY INN EXPRESS AIRPORT NORTH (#2 PICK — 800 N 44TH ST, DUE EAST!)
// ============================================================================
// HOLLOW WALK-IN FORMULA BLUE LOBBY & EXPRESS START BREAKFAST BAR:
// localX in [-6.8, +10.8], localZ in [-12.0, -2.4], y in [0.24, 4.54]!

function buildHIEVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Raised walkway pad under hotel footprint ONLY (porte-cochère drive lane & F-150 lot stay 100% FLUSH at y = 0.020!)
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(31.0, 0.24, 13.6),
    new THREE.MeshStandardMaterial({ color: 0xcbc6be, roughness: 0.84 })
  );
  pad.position.set(0, 0.12, -7.6);
  pad.receiveShadow = true;
  g.add(pad);

  const whiteMat = new THREE.MeshStandardMaterial({ map: shared.concreteWhiteTex, color: ARCH_PALETTE.hieWhite, roughness: 0.56 });
  const tanMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.hieTan, roughness: 0.68 });
  const stoneTex = makeCharcoalStoneTexture(THREE);
  const stoneBaseMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.84 });
  const cobaltMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.hieCobalt,
    roughness: 0.26,
    metalness: 0.38,
    emissive: new THREE.Color(0x002d66),
    emissiveIntensity: 0.38
  });

  const hieWinTex = makeWindowFacadeTexture(THREE, {
    cols: 10,
    rows: 3,
    wallColor: '#e8dfd1',
    mullionColor: '#353a42',
    darkWindow: '#1d354d',
    litColors: ['#fff1d0', '#ffe4ab', '#d4ecff'],
    litChance: 0.68,
    spandrelBand: '#f5f5f3',
    grainStrength: 0.035,
    seed: 505
  });
  const hieWinMat = new THREE.MeshStandardMaterial({
    map: hieWinTex,
    emissiveMap: hieWinTex,
    emissive: new THREE.Color(0xffe0a6),
    emissiveIntensity: 0.34,
    roughness: 0.34,
    metalness: 0.22
  });

  // 1. Upper 3 Stories spanning cleanly OVER the hollow ground-floor lobby & breakfast bar (y = 4.60 .. 11.80)
  const upperBlock = new THREE.Mesh(new THREE.BoxGeometry(27.6, 7.2, 11.0), hieWinMat);
  upperBlock.position.set(0, 8.20, -7.4);
  upperBlock.castShadow = true;
  upperBlock.receiveShadow = true;
  g.add(upperBlock);

  // 2. Ground-Floor Solid Structural Wings flanking the Hollow Lobby Cavity (localX in [-6.8, +10.8], localZ in [-12.0, -2.4])
  const northStoneWing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.36, 11.2), stoneBaseMat);
  northStoneWing.position.set(-10.4, 2.42, -7.4);
  northStoneWing.castShadow = true;
  g.add(northStoneWing);

  const southStonePier = new THREE.Mesh(new THREE.BoxGeometry(2.8, 4.36, 11.2), stoneBaseMat);
  southStonePier.position.set(12.4, 2.42, -7.4);
  southStonePier.castShadow = true;
  g.add(southStonePier);

  const rearGroundWall = new THREE.Mesh(new THREE.BoxGeometry(18.0, 4.36, 0.72), stoneBaseMat);
  rearGroundWall.position.set(2.0, 2.42, -12.55);
  g.add(rearGroundWall);

  for (const sx of [-13.7, 13.7]) {
    const cornerWing = new THREE.Mesh(new THREE.BoxGeometry(1.4, 12.1, 11.7), tanMat);
    cornerWing.position.set(sx, 6.29, -7.4);
    cornerWing.castShadow = true;
    g.add(cornerWing);
  }
  const topParapet = new THREE.Mesh(new THREE.BoxGeometry(29.2, 0.72, 11.9), whiteMat);
  topParapet.position.set(0, 12.14, -7.4);
  g.add(topParapet);

  // Signature Tall Formula Blue Vertical Accent Fin (#005DAA) cleanly aligned on the solid north pier (localX = -9.6)
  const blueTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 15.8, 2.2), cobaltMat);
  blueTower.position.set(-9.6, 8.14, -1.35);
  blueTower.castShadow = true;
  g.add(blueTower);

  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 15.2, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x3db8ff })
  );
  ledStrip.position.set(-6.72, 8.14, -0.22);
  g.add(ledStrip);

  const hieSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 216,
    bg: '#005daa',
    bg2: '#003266',
    border: '#5ec4ff',
    borderWidth: 8,
    lines: [
      { text: 'Holiday Inn Express · AIRPORT N', size: 50, color: '#ffffff', glow: '#4dbbff', glowBlur: 18 },
      { text: '#2 PICK · $669 · FREE HOT BREAKFAST · FREE OPEN F-150 LOT', size: 24, color: '#b2e6ff' }
    ]
  });
  const hieSign = createSignMesh(THREE, 18.8, 3.15, hieSignTex, {
    frameColor: 0x003370,
    emissiveIntensity: 0.94,
    doubleSided: true
  });
  hieSign.position.set(2.4, 14.1, -1.2);
  g.add(hieSign);

  // DRIVABLE COVERED PORTE-COCHÈRE (4.55m clearance, wide drive-through lane, matched textured asphalt y = 0.020 — P1-9!)
  const porteApron = new THREE.Mesh(
    new THREE.PlaneGeometry(18.0, 11.0),
    new THREE.MeshStandardMaterial({
      map: shared.lotApronTex,
      roughness: 0.90,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  porteApron.rotation.x = -Math.PI / 2;
  porteApron.position.set(-3.2, 0.020, 4.4);
  porteApron.receiveShadow = true;
  g.add(porteApron);

  const porteRoof = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.70, 6.4), whiteMat);
  porteRoof.position.set(-3.2, 4.92, 3.4);
  porteRoof.castShadow = true;
  g.add(porteRoof);

  const porteBlueFascia = new THREE.Mesh(
    new THREE.BoxGeometry(12.0, 0.24, 6.56),
    new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.hieCobaltBright })
  );
  porteBlueFascia.position.set(-3.2, 5.28, 3.4);
  g.add(porteBlueFascia);

  for (const cx of [-8.6, 2.2]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.76, 4.6, 0.76), stoneBaseMat);
    col.position.set(cx, 2.30, 5.8);
    col.castShadow = true;
    g.add(col);
  }

  // Express Start Sign mounted cleanly above the open walk-in breakfast bar glazing (y = 4.90)
  const breakfastSignTex = makeSignTexture(THREE, {
    width: 512,
    height: 112,
    bg: '#1c2b42',
    border: '#ffca6b',
    borderWidth: 5,
    lines: [{ text: 'EXPRESS START · FREE HOT BREAKFAST', size: 22, color: '#ffdd94' }]
  });
  const breakfastSign = createSignMesh(THREE, 9.6, 1.15, breakfastSignTex, { emissiveIntensity: 0.85 });
  breakfastSign.position.set(6.9, 5.05, -1.55);
  g.add(breakfastSign);

  // Compact Ground-Level Patio Pool (south flank)
  const hiePoolCoping = new THREE.Mesh(
    new THREE.BoxGeometry(6.0, 0.24, 4.4),
    new THREE.MeshStandardMaterial({ color: 0xe6e2da, roughness: 0.68 })
  );
  hiePoolCoping.position.set(11.6, 0.12, 3.8);
  g.add(hiePoolCoping);
  const hiePoolWater = new THREE.Mesh(
    new THREE.PlaneGeometry(5.0, 3.4),
    new THREE.MeshStandardMaterial({
      color: 0x20bfd0,
      emissive: new THREE.Color(0x169fb5),
      emissiveIntensity: 0.56,
      roughness: 0.12,
      metalness: 0.28
    })
  );
  hiePoolWater.rotation.x = -Math.PI / 2;
  hiePoolWater.position.set(11.6, 0.30, 3.8);
  g.add(hiePoolWater);

  // WIDE FLUSH (y = 0.020) 100% DRIVABLE OPEN-AIR F-150 SURFACE LOT
  const hieLotTex = makeSurfaceLotTexture(THREE, { label: 'IHG FREE OPEN-AIR F-150 LOT', accent: '#4bc6ff' });
  const hieLot = new THREE.Mesh(
    new THREE.PlaneGeometry(28.0, 12.6),
    new THREE.MeshStandardMaterial({
      map: hieLotTex,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  hieLot.rotation.x = -Math.PI / 2;
  hieLot.position.set(0.0, 0.020, 16.4);
  hieLot.receiveShadow = true;
  g.add(hieLot);

  for (const [cx, cz, col] of [[6.2, 13.0, 0x3b495c], [11.0, 13.0, 0xb8b2a8], [4.2, 19.8, 0x2a3b4c]]) {
    const car = createParkedCar(THREE, col);
    car.position.set(cx, 0.025, cz);
    car.rotation.y = cz > 16 ? Math.PI : 0;
    g.add(car);
  }

  // Valley Metro A-Line Rail Backup Indicator
  const railSignTex = makeSignTexture(THREE, {
    width: 512,
    height: 152,
    bg: '#2a1842',
    border: '#b57cff',
    borderWidth: 6,
    lines: [
      { text: 'VALLEY METRO A-LINE', size: 28, color: '#e4ccff' },
      { text: '0.7 MI → 44TH ST · LAST TRAIN 1:56 AM', size: 20, color: '#ffffff' }
    ]
  });
  const railPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 3.2, 7),
    new THREE.MeshStandardMaterial({ color: 0x62468a, metalness: 0.65 })
  );
  railPost.position.set(-15.0, 1.6, 12.2);
  g.add(railPost);
  const railSign = createSignMesh(THREE, 4.4, 1.32, railSignTex, { emissiveIntensity: 0.85, doubleSided: true });
  railSign.position.set(-15.0, 3.45, 12.2);
  g.add(railSign);

  for (const [px, pz] of [[-15.8, -12.6], [15.8, -12.6], [15.8, 7.6], [-15.8, 7.6]]) {
    const palm = createPalmTree(THREE, shared, { height: 7.8, scale: 0.90, seed: Math.round(px * 11 + pz * 7) + 700 });
    palm.group.position.set(px, 0.02, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  return g;
}

// ============================================================================
// VENUE 5: MYSTERIOUS FUENTES RALLY III (SE DARK-BASALT DESERT PLAZA — CLASSIFIED)
// ============================================================================
// HOLLOW WALK-IN OBSIDIAN PAVILION & CLASSIFIED HALL:
// localX in [-11.0, +11.0], localZ in [-11.0, +2.6], y in [0.24, 9.04]!
// Walk right between the 3 towering ribbed crimson III monoliths (3.3m clear aisles) into the open hall!

function buildFuentesRallyVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Sleek Dark-Basalt Volcanic Desert Plaza
  const basaltTex = makeBasaltPlazaTexture(THREE);
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(42.0, 0.24, 38.0),
    new THREE.MeshStandardMaterial({ map: basaltTex, roughness: 0.76, metalness: 0.22 })
  );
  pad.position.set(0, 0.12, 0);
  pad.receiveShadow = true;
  g.add(pad);

  // Subtle crimson perimeter strips
  const hairlineMat = new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.rallyCrimson });
  const bFront = new THREE.Mesh(new THREE.BoxGeometry(41.6, 0.10, 0.24), hairlineMat);
  bFront.position.set(0, 0.29, 18.8);
  g.add(bFront);
  const bBack = bFront.clone();
  bBack.position.z = -18.8;
  g.add(bBack);
  const bLeft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 37.6), hairlineMat);
  bLeft.position.set(-20.8, 0.29, 0);
  g.add(bLeft);
  const bRight = bLeft.clone();
  bRight.position.x = 20.8;
  g.add(bRight);

  // Molten Crimson-Amber Atmospheric Ground Halo (strict +0.12 above basalt pad, depthWrite: false!)
  const moltenFogTex = makeMoltenFogTexture(THREE);
  const groundFogMat = new THREE.MeshBasicMaterial({
    map: moltenFogTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const groundFog = new THREE.Mesh(new THREE.PlaneGeometry(36.0, 32.0), groundFogMat);
  groundFog.rotation.x = -Math.PI / 2;
  groundFog.position.set(0, 0.36, -0.5);
  g.add(groundFog);
  animHooks.rallyFog = { groundFogMat };

  const obsidianMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyObsidian,
    roughness: 0.32,
    metalness: 0.78
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyDarkSlate,
    roughness: 0.38,
    metalness: 0.82
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyGunmetal,
    roughness: 0.30,
    metalness: 0.88
  });

  // HOLLOW STEALTH OBSIDIAN PAVILION SHELL (Left, Right, Rear, Flanking Front Walls + Roof — ZERO solid block inside!)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 9.2, 15.6), obsidianMat);
  leftWall.position.set(-12.5, 4.84, -4.8);
  leftWall.castShadow = true;
  g.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 9.2, 15.6), obsidianMat);
  rightWall.position.set(12.5, 4.84, -4.8);
  rightWall.castShadow = true;
  g.add(rightWall);

  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(27.6, 9.2, 1.5), obsidianMat);
  rearWall.position.set(0, 4.84, -11.85);
  rearWall.castShadow = true;
  g.add(rearWall);

  // Flanking Front Obsidian Walls leaving a grand 10.4m-wide open entrance doorway (localX in [-5.2, +5.2])!
  for (const fx of [-9.5, 9.5]) {
    const fw = new THREE.Mesh(new THREE.BoxGeometry(8.6, 9.2, 0.65), obsidianMat);
    fw.position.set(fx, 4.84, 2.95);
    g.add(fw);
  }
  // Upper front lintel above doorway (y = 5.4..9.4)
  const frontLintel = new THREE.Mesh(new THREE.BoxGeometry(10.6, 4.0, 0.65), obsidianMat);
  frontLintel.position.set(0, 7.44, 2.95);
  g.add(frontLintel);

  const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(27.6, 1.5, 16.0), darkSlateMat);
  roofDeck.position.set(0, 10.15, -4.8);
  roofDeck.castShadow = true;
  g.add(roofDeck);

  // Brushed gunmetal architectural ribs + amber/crimson uplight blades (strictly flanking open entry!)
  for (const bx of [-12.0, -8.4, 8.4, 12.0]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.62, 9.4, 1.05), gunmetalMat);
    rib.position.set(bx, 4.94, 3.55);
    g.add(rib);

    const uCol = Math.abs(bx) > 10 ? ARCH_PALETTE.rallyCrimson : ARCH_PALETTE.rallyAmber;
    const uBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 8.4, 0.16),
      new THREE.MeshBasicMaterial({ color: uCol })
    );
    uBar.position.set(bx, 4.65, 4.18);
    g.add(uBar);
    animHooks.rallyUplights.push({ mesh: uBar, phase: bx * 0.35 });
  }

  // Subtle recessed architectural amber/crimson ground slot uplight framing the walk-in portal
  const portalGlowBar = new THREE.Mesh(
    new THREE.BoxGeometry(10.4, 0.08, 0.24),
    new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.rallyAmber })
  );
  portalGlowBar.position.set(0, 0.28, 3.65);
  g.add(portalGlowBar);

  // ---------- THREE TOWERING RIBBED GLASS-AND-STEEL CRIMSON "III" MONOLITH PILLARS ----------
  // Spaced at localX = -5.6, 0.0, +5.6 (width 2.3m -> TWO 3.3m-wide open walk-through aisles straight into the hall!)
  const monolithTex = makeRallyMonolithTexture(THREE);
  const monolithMat = new THREE.MeshStandardMaterial({
    map: monolithTex,
    emissiveMap: monolithTex,
    emissive: new THREE.Color(0xe6201e),
    emissiveIntensity: 0.74,
    roughness: 0.16,
    metalness: 0.65
  });
  const baseCollarMat = new THREE.MeshStandardMaterial({
    color: 0x18191f,
    roughness: 0.28,
    metalness: 0.88
  });

  for (const mx of [-5.6, 0.0, 5.6]) {
    const collar = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.56, 2.05), baseCollarMat);
    collar.position.set(mx, 0.52, 5.4);
    g.add(collar);

    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.30, 18.2, 1.70), monolithMat);
    pillar.position.set(mx, 9.90, 5.4);
    pillar.castShadow = true;
    g.add(pillar);

    const rimStrip = new THREE.Mesh(
      new THREE.BoxGeometry(2.50, 0.09, 0.14),
      new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.rallyAmber })
    );
    rimStrip.position.set(mx, 0.86, 6.46);
    g.add(rimStrip);
  }

  // ---------- CRISP WIDE-TRACKED MONOSPACE "F U E N T E S   R A L L Y" MARQUEE ----------
  const rallyMarqueeTex = makeSignTexture(THREE, {
    width: 1280,
    height: 256,
    bg: '#0b0b0d',
    bg2: '#16090b',
    border: '#cb1414',
    borderWidth: 8,
    hairlineY: 0.64,
    hairlineColor: '#3a3430',
    lines: [
      {
        text: 'F U E N T E S   R A L L Y',
        size: 62,
        weight: '800',
        font: '"JetBrains Mono", "Space Grotesk", monospace',
        color: '#f4f4f2',
        glow: '#f4f4f2',
        glowBlur: 22,
        y: 0.36
      },
      {
        text: 'PHOENIX, AZ   |   SAT DEC 19, 2026   |   8:00–11:59 PM MST',
        size: 26,
        weight: '700',
        font: '"JetBrains Mono", monospace',
        color: '#ffb870',
        glow: '#cb1414',
        glowBlur: 10,
        y: 0.81
      }
    ]
  });
  const rallyMarquee = createSignMesh(THREE, 21.8, 3.75, rallyMarqueeTex, {
    frameColor: 0x0d0e12,
    emissiveIntensity: 1.0,
    doubleSided: true
  });
  rallyMarquee.position.set(0, 7.6, 8.2);
  g.add(rallyMarquee);

  // Cantilevered brushed-obsidian entry canopy spanning cleanly above walkable entrance (y = 5.25)
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.48, 4.8), gunmetalMat);
  canopy.position.set(0, 5.25, 6.8);
  g.add(canopy);

  // Sleek Crimson VIP / GA Entry Carpet + Chrome Stanchions cleanly framing BOTH 3.3m monolith walk aisles (P0-15!)
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 11.2),
    new THREE.MeshStandardMaterial({
      color: 0x8d0d16,
      emissive: new THREE.Color(0x3a0408),
      emissiveIntensity: 0.42,
      roughness: 0.82
    })
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.30, 11.8);
  g.add(carpet);

  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe0e4ec, roughness: 0.16, metalness: 0.96 });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyCrimson,
    emissive: new THREE.Color(0x5a060b),
    emissiveIntensity: 0.55,
    roughness: 0.62
  });
  for (const sx of [-4.0, 4.0]) {
    for (let z = 8.0; z <= 16.6; z += 4.3) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.15, 7), chromeMat);
      post.position.set(sx, 0.82, z);
      g.add(post);
      if (z < 16.0) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4.3, 6), ropeMat);
        rope.rotation.x = Math.PI / 2;
        rope.position.set(sx, 1.22, z + 2.15);
        g.add(rope);
      }
    }
  }

  // 6 Silhouetted Twisted Ironwood Desert Trees (1 draw call each!)
  const ironwoodMat = new THREE.MeshStandardMaterial({ color: 0x0b090a, roughness: 0.94, metalness: 0.06 });
  [
    [-15.6, 10.6, 1.20], [-17.2, 2.2, 1.02], [15.6, 10.4, 1.16],
    [17.0, 2.0, 1.04], [-16.0, -12.2, 1.08], [16.0, -12.2, 1.04]
  ].forEach(([tx, tz, sc], idx) => {
    const geo = buildMergedIronwoodTreeGeometry(THREE, { scale: sc, seed: 801 + idx * 19 });
    const tree = new THREE.Mesh(geo, ironwoodMat);
    tree.position.set(tx, 0.24, tz);
    tree.castShadow = true;
    g.add(tree);
  });

  // Perimeter Crimson & Amber Tactical Beacons
  [[-18.0, 16.0], [18.0, 16.0], [-18.0, -16.0], [18.0, -16.0]].forEach(([bx, bz], idx) => {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.26, 1.4, 8), gunmetalMat);
    bollard.position.set(bx, 0.94, bz);
    g.add(bollard);
    const col = idx % 2 === 0 ? ARCH_PALETTE.rallyCrimson : ARCH_PALETTE.rallyAmber;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 9, 8), new THREE.MeshBasicMaterial({ color: col }));
    cap.position.set(bx, 1.74, bz);
    g.add(cap);
    animHooks.beacons.push({ mesh: cap, phase: idx * Math.PI * 0.5 });
  });

  // Two Clean Sweeping Volumetric Night Spotlights
  const beamTexWhite = makeSearchlightBeamTexture(THREE, '255, 240, 224');
  const beamTexCrimson = makeSearchlightBeamTexture(THREE, '255, 76, 68');
  [
    { x: -12.4, y: 10.6, z: 1.6, tex: beamTexWhite, dir: 1, phase: 0.0 },
    { x: 12.4, y: 10.6, z: 1.6, tex: beamTexCrimson, dir: -1, phase: 1.9 }
  ].forEach((sl) => {
    const mount = new THREE.Group();
    mount.position.set(sl.x, sl.y, sl.z);

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.82, 1.35, 10), gunmetalMat);
    housing.position.y = 0.68;
    mount.add(housing);

    const pivot = new THREE.Group();
    pivot.position.y = 1.25;

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.60, 12), new THREE.MeshBasicMaterial({ color: 0xfff5e8 }));
    lens.rotation.x = -Math.PI / 2;
    pivot.add(lens);

    const coneH = 52.0;
    const coneGeo = new THREE.CylinderGeometry(5.6, 0.58, coneH, 18, 1, true);
    coneGeo.translate(0, coneH * 0.5, 0);
    const coneMat = new THREE.MeshBasicMaterial({
      map: sl.tex,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    pivot.add(new THREE.Mesh(coneGeo, coneMat));

    mount.add(pivot);
    g.add(mount);
    animHooks.searchlights.push({ pivot, dir: sl.dir, phase: sl.phase });
  });

  // Rotating THREE.FrontSide "LOCATION CLASSIFIED" Holographic Orbital Ring!
  const holoGroup = new THREE.Group();
  holoGroup.position.set(0, 21.4, 4.8);

  const holoTex = makeHologramRingTexture(THREE);
  const holoBand = new THREE.Mesh(
    new THREE.CylinderGeometry(9.6, 9.6, 2.3, 48, 1, true),
    new THREE.MeshBasicMaterial({
      map: holoTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      depthWrite: false
    })
  );
  holoGroup.add(holoBand);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(8.0, 0.10, 8, 40),
    new THREE.MeshBasicMaterial({
      color: ARCH_PALETTE.rallyAmber,
      transparent: true,
      opacity: 0.76,
      blending: THREE.AdditiveBlending
    })
  );
  innerRing.rotation.x = Math.PI / 2;
  holoGroup.add(innerRing);

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(10.2, 0.09, 8, 44),
    new THREE.MeshBasicMaterial({
      color: ARCH_PALETTE.rallyCrimson,
      transparent: true,
      opacity: 0.80,
      blending: THREE.AdditiveBlending
    })
  );
  outerRing.rotation.x = Math.PI / 2;
  holoGroup.add(outerRing);

  const holoCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.25, 0),
    new THREE.MeshBasicMaterial({
      color: ARCH_PALETTE.rallyAmberHot,
      wireframe: true,
      transparent: true,
      opacity: 0.88
    })
  );
  holoGroup.add(holoCore);

  g.add(holoGroup);
  animHooks.rallyHolo = { group: holoGroup, band: holoBand, innerRing, outerRing, core: holoCore, baseY: 21.4 };

  const rallyLight = new THREE.PointLight(0xff4024, 28, 40, 2);
  rallyLight.position.set(0, 5.4, 10.6);
  g.add(rallyLight);

  return g;
}

// ============================================================================
// VENUE 6A: DOWNTOWN NIGHTLIFE PROMENADE (CENTRAL AVE & MONROE — S/W OF CENTRAL STATION)
// ============================================================================
// rotY = Math.PI -> local -X is WORLD EAST (closest to N Central Ave)!
// - Valley Bar (130 N Central, localX = -12.6): HOLLOW WALK-IN SPEAKEASY + glowing YELLOW NEON alley sign!
// - Cornish Pasty Co (7 W Monroe, localX = -3.2): HOLLOW WALK-IN BRICK PUB + misted dark patio awning!
// - Last Exit Live (localX = +5.2): Warehouse District masonry + vibrant street-art mural + open roll-up door!
// - Delphica & Passage (localX = +13.0): Warm vintage plaster Thu mixer lounge!

function buildNightlifeStorefronts(THREE, animHooks, shared) {
  const g = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(36.0, 0.24, 16.5),
    new THREE.MeshStandardMaterial({ color: 0xbda992, roughness: 0.84 })
  );
  pad.position.set(0, 0.12, 0.5);
  pad.receiveShadow = true;
  g.add(pad);

  const brickWarmTex = makeBrickTexture(THREE, { base: '#8b4635', dark: '#622d22', mortar: '#cbbda8' });
  const brickDarkTex = makeBrickTexture(THREE, { base: '#5f2f29', dark: '#421f1b', mortar: '#a49585' });
  const plasterTex = makeArchitecturalConcreteTexture(THREE, { base: '#d3ba9a', seam: 'rgba(105,82,58,0.14)' });
  const muralTex = makeStreetArtMuralTexture(THREE);

  const brickWarmMat = new THREE.MeshStandardMaterial({ map: brickWarmTex, roughness: 0.82 });
  const brickDarkMat = new THREE.MeshStandardMaterial({ map: brickDarkTex, roughness: 0.84 });
  const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.78 });
  const trimDarkMat = new THREE.MeshStandardMaterial({ color: 0x221f22, roughness: 0.45, metalness: 0.55 });

  // Helper to build a HOLLOW WALK-IN 2-story historic brick shop (open doorway localZ = +1.4, cavity 8.4m x 8.0m x 4.0m!)
  function buildHollowBrickVenue({ cx, mat, h2, title, sub, signBg, border, glow, awningCol, yellowAlleyNeon = false }) {
    const sg = new THREE.Group();
    sg.position.set(cx, 0.24, -2.6);

    // Side brick walls (strictly outside 8.4m interior width: at x = ±4.45)
    for (const wx of [-4.45, 4.45]) {
      const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.0, 8.4), mat);
      sideW.position.set(wx, 2.0, 0);
      sideW.castShadow = true;
      sg.add(sideW);
    }
    // Rear brick wall (strictly behind localZ = -4.2)
    const rearW = new THREE.Mesh(new THREE.BoxGeometry(9.3, 4.0, 0.45), mat);
    rearW.position.set(0, 2.0, -4.25);
    sg.add(rearW);

    // Flanking front brick piers leaving a wide 4.2m OPEN doorway (x in [-2.1, +2.1])!
    for (const px of [-3.3, 3.3]) {
      const frontP = new THREE.Mesh(new THREE.BoxGeometry(2.3, 4.0, 0.45), mat);
      frontP.position.set(px, 2.0, 4.05);
      sg.add(frontP);
    }

    // Solid 2nd-story historic brick upper level resting cleanly ABOVE y = 4.05m!
    const upper = new THREE.Mesh(new THREE.BoxGeometry(9.3, h2, 8.7), mat);
    upper.position.set(0, 4.05 + h2 * 0.5, -0.05);
    upper.castShadow = true;
    upper.receiveShadow = true;
    sg.add(upper);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.50, 9.0), trimDarkMat);
    cornice.position.set(0, 4.05 + h2 + 0.22, -0.05);
    sg.add(cornice);

    // Upper floor warm illuminated windows (strict +0.10 proud of wall!)
    for (const wx of [-2.2, 2.2]) {
      const upWin = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 1.85, 0.14),
        new THREE.MeshStandardMaterial({
          color: 0xffd892,
          emissive: new THREE.Color(0xffbe62),
          emissiveIntensity: 0.54,
          roughness: 0.20,
          metalness: 0.35
        })
      );
      upWin.position.set(wx, 4.05 + h2 * 0.52, 4.42);
      sg.add(upWin);
    }

    // Dark misted patio awning
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.24, 1.9),
      new THREE.MeshStandardMaterial({ color: awningCol, roughness: 0.78 })
    );
    awning.position.set(0, 4.05, 5.15);
    awning.rotation.x = 0.20;
    sg.add(awning);

    // Crisp Front Marquee
    const marqueeTex = makeSignTexture(THREE, {
      width: 512,
      height: 152,
      bg: signBg,
      border,
      borderWidth: 8,
      lines: [
        { text: title, size: 32, color: '#ffffff', glow, glowBlur: 16 },
        { text: sub, size: 22, color: border }
      ]
    });
    const marquee = createSignMesh(THREE, 8.2, 1.70, marqueeTex, {
      frameColor: 0x1c171a,
      emissiveIntensity: 0.96,
      doubleSided: false
    });
    marquee.position.set(0, 5.20, 4.65);
    sg.add(marquee);

    // Authentic Valley Bar Glowing YELLOW NEON Alley Blade Sign (#FFE135 — facing N Central Ave!)
    if (yellowAlleyNeon) {
      const bladeTex = makeSignTexture(THREE, {
        width: 256,
        height: 512,
        bg: '#1c1708',
        border: '#ffe135',
        borderWidth: 10,
        lines: [
          { text: 'VALLEY', size: 58, color: '#ffe135', glow: '#ffe135', glowBlur: 24 },
          { text: 'BAR', size: 68, color: '#fff8c2', glow: '#ffe135', glowBlur: 24 },
          { text: 'ALLEY →', size: 34, color: '#ffae38' }
        ]
      });
      const blade = createSignMesh(THREE, 1.55, 3.3, bladeTex, {
        frameColor: 0x181510,
        emissiveIntensity: 1.0,
        doubleSided: true
      });
      blade.rotation.y = Math.PI * 0.5;
      blade.position.set(-4.85, 4.8, 4.85);
      sg.add(blade);
    }

    g.add(sg);
  }

  // 1. Valley Bar (130 N Central Ave — World EAST corner right on Central Ave! Hollow walkable speakeasy!)
  buildHollowBrickVenue({
    cx: -12.6,
    mat: brickDarkMat,
    h2: 4.1,
    title: 'VALLEY BAR · 130 N CENTRAL',
    sub: 'ALLEY SPEAKEASY · FREE DJS',
    signBg: '#1e1909',
    border: '#ffe135',
    glow: '#ffe135',
    awningCol: 0x1b1a1e,
    yellowAlleyNeon: true
  });

  // 2. Cornish Pasty Co (7 W Monroe St — Historic red-brown brick! Hollow walkable 2 AM pub!)
  buildHollowBrickVenue({
    cx: -3.2,
    mat: brickWarmMat,
    h2: 3.6,
    title: 'CORNISH PASTY CO · 7 W MONROE',
    sub: 'OPEN TILL 2 AM · PUB & POOL',
    signBg: '#10291f',
    border: '#38e6a2',
    glow: '#2be09a',
    awningCol: 0x1d3830
  });

  // 3. Last Exit Live (Warehouse District masonry + vibrant street-art mural + open roll-up garage door!)
  {
    const sg = new THREE.Group();
    sg.position.set(5.4, 0.24, -2.6);
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.6, 5.8, 8.2), brickWarmMat);
    body.position.y = 2.9;
    body.castShadow = true;
    sg.add(body);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.48, 8.5), trimDarkMat);
    cornice.position.y = 6.0;
    sg.add(cornice);

    // Vibrant Street-Art Mural panel on upper facade (+0.10 proud!)
    const mural = new THREE.Mesh(
      new THREE.PlaneGeometry(7.1, 2.25),
      new THREE.MeshStandardMaterial({ map: muralTex, roughness: 0.65 })
    );
    mural.position.set(0, 4.45, 4.22);
    sg.add(mural);

    // Open roll-up garage door glowing warmly into live music stage patio!
    const stageGlow = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.9, 0.20),
      new THREE.MeshStandardMaterial({
        color: 0xff8a65,
        emissive: new THREE.Color(0xff5238),
        emissiveIntensity: 0.72,
        roughness: 0.2
      })
    );
    stageGlow.position.set(0, 1.5, 4.18);
    sg.add(stageGlow);

    const mTex = makeSignTexture(THREE, {
      width: 512,
      height: 152,
      bg: '#2e0e18',
      border: '#ff5872',
      borderWidth: 8,
      lines: [
        { text: 'LAST EXIT LIVE', size: 36, color: '#ffffff', glow: '#ff3856', glowBlur: 16 },
        { text: 'FRI 8 PM · LIVE MUSIC PATIO', size: 22, color: '#ff8a9c' }
      ]
    });
    const marquee = createSignMesh(THREE, 7.1, 1.60, mTex, { frameColor: 0x1c171a, emissiveIntensity: 0.94 });
    marquee.position.set(0, 6.75, 4.35);
    sg.add(marquee);
    g.add(sg);
  }

  // 4. Delphica & Passage Press (Warm vintage plaster Thu 8 PM Mixer)
  {
    const sg = new THREE.Group();
    sg.position.set(13.2, 0.24, -2.6);
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.4, 7.4, 8.2), plasterMat);
    body.position.y = 3.7;
    body.castShadow = true;
    sg.add(body);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(7.7, 0.50, 8.5), trimDarkMat);
    cornice.position.y = 7.6;
    sg.add(cornice);

    const frontWin = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 2.8, 0.24),
      new THREE.MeshStandardMaterial({
        color: 0xffd17d,
        emissive: new THREE.Color(0xffb84d),
        emissiveIntensity: 0.72,
        roughness: 0.18
      })
    );
    frontWin.position.set(0, 1.85, 4.20);
    sg.add(frontWin);

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(6.6, 0.24, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x73241f, roughness: 0.78 })
    );
    awning.position.set(0, 3.65, 4.95);
    awning.rotation.x = 0.20;
    sg.add(awning);

    const mTex = makeSignTexture(THREE, {
      width: 512,
      height: 152,
      bg: '#2b1b10',
      border: '#f5b853',
      borderWidth: 8,
      lines: [
        { text: 'DELPHICA & PASSAGE', size: 34, color: '#ffffff', glow: '#ffae38', glowBlur: 14 },
        { text: 'THU 8 PM · MIXER', size: 22, color: '#f5b853' }
      ]
    });
    const marquee = createSignMesh(THREE, 6.9, 1.65, mTex, { frameColor: 0x1c171a, emissiveIntensity: 0.94 });
    marquee.position.set(0, 4.95, 4.55);
    sg.add(marquee);
    g.add(sg);
  }

  // Warm overhead bistro string lights across the sidewalk patio promenade
  const bulbGeo = new THREE.SphereGeometry(0.11, 6, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd480 });
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const bx = -15.2 + t * 30.4;
    const sag = Math.sin(t * Math.PI * 3) * 0.36;
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(bx, 4.65 - Math.abs(sag), 4.2 + (i % 2) * 1.4);
    g.add(bulb);
  }

  for (const px of [-16.8, 16.8]) {
    const palm = createPalmTree(THREE, shared, { height: 7.8, scale: 0.90, seed: px > 0 ? 741 : 742 });
    palm.group.position.set(px, 0.24, 6.2);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  const nightLight = new THREE.PointLight(0xffa24a, 20, 34, 2);
  nightLight.position.set(-4.0, 5.2, 4.4);
  g.add(nightLight);

  return g;
}

// ============================================================================
// VENUE 6B: MORTGAGE MATCHUP CENTER ARENA (201 E JEFFERSON ST — 2 BLOCKS SOUTH OF PCC)
// ============================================================================
// Photo-Accurate Ned Kahn Prismatic Suns-Orange Kinetic Skin + Transparent Glass Pavilion + LED Video Wall!
// ZERO messy giant red floating hoops!

function buildMortgageMatchupArena(THREE, animHooks, shared) {
  const g = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(33.0, 0.24, 23.0),
    new THREE.MeshStandardMaterial({ color: 0xc2b29e, roughness: 0.84 })
  );
  pad.position.set(0, 0.12, 0);
  pad.receiveShadow = true;
  g.add(pad);

  // Ned Kahn's shimmering prismatic Suns-orange kinetic aluminum-flap exterior skin!
  const skinTex = makeArenaPrismaticSkinTexture(THREE);
  const arenaDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(11.6, 12.2, 8.8, 32),
    new THREE.MeshStandardMaterial({
      map: skinTex,
      emissiveMap: skinTex,
      emissive: new THREE.Color(0xff7824),
      emissiveIntensity: 0.22,
      roughness: 0.24,
      metalness: 0.76
    })
  );
  arenaDrum.scale.set(1.18, 1.0, 0.72);
  arenaDrum.position.set(0, 4.64, -1.0);
  arenaDrum.castShadow = true;
  arenaDrum.receiveShadow = true;
  g.add(arenaDrum);

  const arenaRoof = new THREE.Mesh(
    new THREE.SphereGeometry(11.6, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.34),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.arenaRoof, roughness: 0.34, metalness: 0.74 })
  );
  arenaRoof.scale.set(1.18, 0.40, 0.72);
  arenaRoof.position.set(0, 7.85, -1.0);
  g.add(arenaRoof);

  // Grand Transparent Glass Entry Pavilion on E Jefferson St housing glowing 8,500 sq ft LED Video Wall!
  const glassPavMat = new THREE.MeshStandardMaterial({
    color: 0x7cb2cc,
    transparent: true,
    opacity: 0.38,
    roughness: 0.08,
    metalness: 0.85
  });
  const glassPav = new THREE.Mesh(new THREE.BoxGeometry(17.2, 7.4, 4.0), glassPavMat);
  glassPav.position.set(0, 3.94, 8.2);
  g.add(glassPav);

  const pavRoof = new THREE.Mesh(
    new THREE.BoxGeometry(18.0, 0.56, 4.8),
    new THREE.MeshStandardMaterial({ color: 0x262d3c, roughness: 0.34, metalness: 0.80 })
  );
  pavRoof.position.set(0, 7.80, 8.2);
  g.add(pavRoof);

  // Clean Architectural LED Video Marquee inside the Glass Pavilion (NO messy giant red floating hoops!)
  const arenaSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 192,
    bg: '#151b28',
    bg2: '#0e131d',
    border: '#ff9e2c',
    borderWidth: 8,
    lines: [
      { text: 'MORTGAGE MATCHUP CENTER', size: 46, color: '#ffffff', glow: '#f26522', glowBlur: 16 },
      { text: 'SAT DEC 19 · AZ vs ARKANSAS 4:30 PM · 201 E JEFFERSON ST', size: 24, color: '#ffc875' }
    ]
  });
  const arenaSign = createSignMesh(THREE, 15.2, 2.75, arenaSignTex, {
    frameColor: 0x1e2432,
    emissiveIntensity: 0.90,
    doubleSided: true
  });
  arenaSign.position.set(0, 4.8, 9.6);
  g.add(arenaSign);

  for (const [px, pz] of [[-14.5, 9.5], [14.5, 9.5], [-14.5, -9.5], [14.5, -9.5]]) {
    const palm = createPalmTree(THREE, shared, { height: 7.8, scale: 0.90, seed: Math.round(px * 7 + pz * 13) + 860 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  return g;
}

// ============================================================================
// TRUE-COMPASS PHOENIX STREET GRID, VALLEY METRO LIGHT RAIL & 6-MIN WALK PATH
// ============================================================================

function buildPhoenixStreetGrid(THREE, animHooks, shared) {
  const g = new THREE.Group();

  const stdRoadTex = makeBoulevardRoadTexture(THREE, { stealth: false });
  const lightRailRoadTex = makeBoulevardRoadTexture(THREE, { lightRail: true });
  const stealthRoadTex = makeBoulevardRoadTexture(THREE, { stealth: true });
  const ixTex = makeIntersectionTexture(THREE, { compass: false });
  const compassIxTex = makeIntersectionTexture(THREE, { compass: true });

  const ixMat = new THREE.MeshStandardMaterial({
    map: ixTex,
    roughness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const compassIxMat = new THREE.MeshStandardMaterial({
    map: compassIxTex,
    roughness: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  // 1. Non-overlapping Intersection Boxes (y = 0.026 — cleanly covers road ends including SE Rally III connector!)
  function addIntersection(x, z, w, d, isCompass = false) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), isCompass ? compassIxMat : ixMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.026, z);
    m.receiveShadow = true;
    g.add(m);
  }

  addIntersection(0, 0, 13.0, 14.4, true);        // N Central Ave & E Washington St (Arrival Compass!)
  addIntersection(0, -52, 11.0, 11.0, false);     // N Central Ave & W Polk St
  addIntersection(52, -52, 11.0, 11.0, false);    // N 3rd St & E Polk St (SR-51 North Gateway)
  addIntersection(52, 0, 11.0, 11.0, false);      // N 3rd St & E Washington St
  addIntersection(0, 30, 11.0, 11.0, false);      // N Central Ave & E Jefferson St
  addIntersection(52, 30, 11.0, 11.0, false);     // N 3rd St & E Jefferson St
  addIntersection(-47, -52, 10.4, 11.0, false);   // N 1st Ave & W Polk St
  addIntersection(-47, 30, 10.4, 11.0, false);    // N 1st Ave & W Jefferson St

  // 2. Non-overlapping Drivable Road Segments (y = 0.016, customizable yOffset for seamless diagonal tucks!)
  function addRoadSegment(x1, z1, x2, z2, width = 10.4, { stealth = false, lightRail = false, yOffset = 0.016 } = {}) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return;
    const angle = Math.atan2(dx, dz);

    const baseTex = stealth ? stealthRoadTex : lightRail ? lightRailRoadTex : stdRoadTex;
    const rTex = baseTex.clone();
    rTex.repeat.set(1, Math.max(1, Math.round(len / 16)));
    rTex.needsUpdate = true;

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(width, len),
      new THREE.MeshStandardMaterial({
        map: rTex,
        roughness: 0.90,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      })
    );
    road.rotation.x = -Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.set((x1 + x2) * 0.5, yOffset, (z1 + z2) * 0.5);
    holder.rotation.y = angle;
    holder.add(road);
    road.receiveShadow = true;
    g.add(holder);
  }

  // N CENTRAL AVE (x = 0) — with Authentic Valley Metro Light Rail Tracks embedded along Central Ave!
  addRoadSegment(0, -68, 0, -57.5, 10.4, { lightRail: true });
  addRoadSegment(0, -46.5, 0, -7.2, 10.4, { lightRail: true });
  addRoadSegment(0, 7.2, 0, 24.5, 10.4, { lightRail: true });
  addRoadSegment(0, 35.5, 0, 62, 10.4, { lightRail: true });

  // N 3RD ST (x = +52)
  addRoadSegment(52, -46.5, 52, -5.5, 10.4);
  addRoadSegment(52, 5.5, 52, 24.5, 10.4);
  addRoadSegment(52, 35.5, 52, 62, 10.4);

  // N 1ST AVE (x = -47, stops cleanly outside incoming highway z in [-7.2, +7.2]!)
  addRoadSegment(-47, -46.5, -47, -7.4, 9.2);
  addRoadSegment(-47, 7.4, -47, 24.5, 9.2);

  // W POLK ST & E POLK ST (z = -52)
  addRoadSegment(-41.8, -52, -5.5, -52, 10.4);
  addRoadSegment(5.5, -52, 46.5, -52, 10.4);

  // E WASHINGTON ST (z = 0 — seamlessly continues incoming highway East through Downtown -> 44th St HIE!)
  addRoadSegment(6.5, 0, 46.5, 0, 11.0);
  addRoadSegment(57.5, 0, 115.6, 0, 11.0);

  // E JEFFERSON ST (z = +30)
  addRoadSegment(-41.8, 30, -5.5, 30, 10.4);
  addRoadSegment(5.5, 30, 46.5, 30, 10.4);

  // SR-51 NORTH -> BILTMORE (6.3 MI) Boulevard (x = +52, runs straight North to Sonesta F-150 lot!)
  addRoadSegment(52, -57.5, 52, -112.0, 11.2);

  // Southeast Classified Desert Access Road (P0-16: tucks cleanly into N 3rd & E Jefferson intersection at (52, 30)!)
  addRoadSegment(52.0, 30.0, 110.0, 87.5, 10.4, { stealth: true, yOffset: 0.012 });
  const rallyTurnPad = new THREE.Mesh(
    new THREE.CircleGeometry(7.2, 24),
    new THREE.MeshStandardMaterial({
      color: ARCH_PALETTE.asphaltDark,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    })
  );
  rallyTurnPad.rotation.x = -Math.PI / 2;
  rallyTurnPad.position.set(110.0, 0.022, 87.5);
  g.add(rallyTurnPad);
  addRoadSegment(110.0, 87.5, 110.0, 100.2, 11.2, { stealth: true, yOffset: 0.016 });

  // Sleek Valley Metro Light Rail Station Canopy beside Central Station on N Central Ave (x = -6.2, z = -28)
  const railCanopyMat = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.32, metalness: 0.72 });
  const railShelter = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 10.5), railCanopyMat);
  railShelter.position.set(-6.1, 3.6, -28);
  g.add(railShelter);
  for (const rz of [-32.2, -23.8]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 3.55, 7), shared.lampPoleMat);
    post.position.set(-6.1, 1.78, rz);
    g.add(post);
  }
  const vmSignTex = makeSignTexture(THREE, {
    width: 512,
    height: 112,
    bg: '#0e3566',
    border: '#55c6ff',
    borderWidth: 6,
    lines: [{ text: 'VALLEY METRO RAIL · CENTRAL STATION', size: 26, color: '#ffffff' }]
  });
  const vmSign = createSignMesh(THREE, 5.2, 0.85, vmSignTex, { frameColor: 0x0b264a, emissiveIntensity: 0.82, doubleSided: true });
  vmSign.rotation.y = Math.PI * 0.5;
  vmSign.position.set(-6.1, 4.15, -28);
  g.add(vmSign);

  // 3. Crisp Asphalt-Painted Street Names & Boulevard Route Labels (strict y = 0.068!)
  function addPaintedLabel(x, z, w, h, rotY, text, opts = {}) {
    const tex = makePaintedStreetLabelTexture(THREE, text, opts);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      })
    );
    const holder = new THREE.Group();
    holder.position.set(x, 0.068, z);
    holder.rotation.y = rotY;
    m.rotation.x = -Math.PI / 2;
    holder.add(m);
    g.add(holder);
  }

  // P1-4: W POLK ST rotated Math.PI so it reads right-side-up when approaching Central Station Garage Southbound!
  addPaintedLabel(-23.5, -52, 15.0, 3.4, Math.PI, 'W POLK ST');
  addPaintedLabel(26.0, -52, 14.5, 3.4, 0, 'E POLK ST');
  addPaintedLabel(26.0, 0, 18.0, 3.6, 0, 'E WASHINGTON ST');
  addPaintedLabel(26.0, 30, 17.5, 3.4, 0, 'E JEFFERSON ST');
  addPaintedLabel(0, -26.0, 16.5, 3.4, Math.PI * 0.5, 'N CENTRAL AVE');
  addPaintedLabel(0, 16.0, 12.0, 3.0, Math.PI * 0.5, 'N CENTRAL AVE');
  addPaintedLabel(52, -26.0, 14.5, 3.4, Math.PI * 0.5, 'N 3RD ST');

  addPaintedLabel(52, -84.5, 28.0, 5.2, Math.PI * 0.5, 'SR-51 NORTH → BILTMORE', {
    accent: '#36f0a5',
    sub: '6.3 MI · SONESTA CAMELBACK (#1 PICK)'
  });
  addPaintedLabel(86.5, 0, 29.0, 5.2, 0, 'E WASHINGTON ST → 44TH ST', {
    accent: '#4bc6ff',
    sub: '5.8 MI · HOLIDAY INN EXPRESS (#2 PICK)'
  });
  const rallyRoadYaw = Math.atan2(106.0 - 57.5, 84.5 - 37.1);
  addPaintedLabel(81.8, 60.8, 28.0, 4.8, rallyRoadYaw - Math.PI * 0.5, 'CLASSIFIED · FUENTES RALLY III', {
    color: '#ffded8',
    accent: '#cb1414',
    sub: 'VENUE DROPS 24–72 HRS PRIOR · SAT 8 PM'
  });

  // 4. Clean Overhead SR-51 North Highway Portal Sign (clearance 6.2m!)
  const sr51Gantry = new THREE.Group();
  sr51Gantry.position.set(52, 0, -68);
  const gPoleMat = new THREE.MeshStandardMaterial({ color: 0x8e96a0, roughness: 0.35, metalness: 0.8 });
  for (const gx of [-6.8, 6.8]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 7.6, 8), gPoleMat);
    p.position.set(gx, 3.8, 0);
    sr51Gantry.add(p);
  }
  const gBeam = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.30, 0.30), gPoleMat);
  gBeam.position.set(0, 7.2, 0);
  sr51Gantry.add(gBeam);
  const sr51SignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 192,
    bg: '#0c5c39',
    bg2: '#073d25',
    border: '#f4f8f5',
    borderWidth: 8,
    lines: [
      { text: 'SR-51 NORTH  ↑  BILTMORE / CAMELBACK RD', size: 42, color: '#ffffff' },
      { text: 'SONESTA SELECT CAMELBACK (6.3 MI) · FREE F-150 LOT', size: 24, color: '#b2ffd9' }
    ]
  });
  const sr51Sign = createSignMesh(THREE, 12.2, 2.25, sr51SignTex, {
    frameColor: 0x0a3d27,
    emissiveIntensity: 0.85,
    doubleSided: true
  });
  sr51Sign.position.set(0, 7.2, 0);
  sr51Gantry.add(sr51Sign);
  g.add(sr51Gantry);

  // 5. Downtown Street-Corner Blade Signs (readable from inside the F-150 cab!)
  [
    { x: -6.4, z: -45.6, a: 'W POLK ST', b: 'N CENTRAL AVE' },
    { x: 6.4, z: -6.6, a: 'E WASHINGTON ST', b: 'N CENTRAL AVE' },
    { x: 45.6, z: -6.6, a: 'E WASHINGTON ST', b: 'N 3RD ST' },
    { x: 45.6, z: 23.6, a: 'E JEFFERSON ST', b: 'N 3RD ST' }
  ].forEach((ss) => {
    const post = createStreetSignPost(THREE, shared, ss.a, ss.b);
    post.position.set(ss.x, 0, ss.z);
    g.add(post);
  });

  // 6. CLEAN GLOWING TURQUOISE 6-MINUTE WALKING PATH (Central Station -> Polk -> 3rd St -> PCC North!)
  const walkTex = makeWalkPathTexture(THREE);
  const walkMat = new THREE.MeshBasicMaterial({
    map: walkTex,
    transparent: true,
    opacity: 0.90,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3
  });

  function addWalkLeg(x1, z1, x2, z2) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const segTex = walkTex.clone();
    segTex.repeat.set(1, Math.max(1, Math.round(len / 6)));
    segTex.needsUpdate = true;
    const segMat = walkMat.clone();
    segMat.map = segTex;
    animHooks.walkLegTexes.push(segTex);

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, len), segMat);
    mesh.rotation.x = -Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.set((x1 + x2) * 0.5, 0.074, (z1 + z2) * 0.5);
    holder.rotation.y = angle + Math.PI;
    holder.add(mesh);
    g.add(holder);
  }

  addWalkLeg(-8.0, -45.4, 45.2, -45.4);
  addWalkLeg(45.2, -45.4, 45.2, -16.5);
  addWalkLeg(45.2, -16.5, 39.5, -16.5);

  const walkSignTex = makeSignTexture(THREE, {
    width: 512,
    height: 128,
    bg: '#08292b',
    border: '#2af5e6',
    borderWidth: 6,
    lines: [
      { text: '6-MIN WALK → PCC NORTH', size: 32, color: '#6efffa', glow: '#1ee5d8', glowBlur: 12 },
      { text: 'CENTRAL STATION → POLK → 3RD ST', size: 20, color: '#e6fffd' }
    ]
  });
  const walkPylonPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.10, 3.2, 7),
    new THREE.MeshStandardMaterial({ color: 0x164a4d, metalness: 0.65 })
  );
  walkPylonPost.position.set(7.6, 1.6, -44.2);
  g.add(walkPylonPost);
  const walkPylonSign = createSignMesh(THREE, 4.8, 1.20, walkSignTex, { emissiveIntensity: 0.92, doubleSided: true });
  walkPylonSign.position.set(7.6, 3.55, -44.2);
  g.add(walkPylonSign);

  // 7. Sunlit Downtown CityScape / Patriots Square Park (East of Central Ave between Washington & Jefferson)
  const parkPad = new THREE.Mesh(
    new THREE.BoxGeometry(36.0, 0.16, 16.0),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sidewalk, roughness: 0.85 })
  );
  parkPad.position.set(26.0, 0.08, 15.0);
  parkPad.receiveShadow = true;
  g.add(parkPad);

  const parkLawn = new THREE.Mesh(
    new THREE.BoxGeometry(32.0, 0.08, 12.2),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.parkTurf, roughness: 0.90 })
  );
  parkLawn.position.set(26.0, 0.20, 15.0);
  parkLawn.receiveShadow = true;
  g.add(parkLawn);

  for (const [px, pz] of [[14, 12], [38, 12], [14, 18], [38, 18]]) {
    const palm = createPalmTree(THREE, shared, { height: 7.6, scale: 0.88, seed: px * 11 + pz * 7 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  // 8. Roadside Crimson Reflector Bollards along the SE Classified Access Road to Fuentes Rally III
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x202128, roughness: 0.4, metalness: 0.75 });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.rallyCrimson });
  const rLen = Math.hypot(106.0 - 57.5, 84.5 - 37.1);
  const rxDir = (106.0 - 57.5) / rLen;
  const rzDir = (84.5 - 37.1) / rLen;
  const rxPerp = -rzDir;
  const rzPerp = rxDir;
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    const cx = 57.5 + (106.0 - 57.5) * t;
    const cz = 37.1 + (84.5 - 37.1) * t;
    for (const side of [-6.4, 6.4]) {
      const bx = cx + rxPerp * side;
      const bz = cz + rzPerp * side;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 1.1, 6), bollardMat);
      post.position.set(bx, 0.55, bz);
      g.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 6), redBeaconMat);
      cap.position.set(bx, 1.18, bz);
      g.add(cap);
    }
  }

  // 9. Palms & Streetlamps framing the Arrival Corridor & Regional Boulevards
  const arrivalPalms = [
    [-76, -10.4], [-76, 10.4], [-58, -10.4], [-58, 10.4],
    [43.8, -74], [60.2, -74], [43.8, -96], [60.2, -96],
    [76, -8.2], [76, 8.2], [98, -8.2], [98, 8.2]
  ];
  arrivalPalms.forEach(([px, pz], idx) => {
    const palm = createPalmTree(THREE, shared, {
      height: 8.6 + (idx % 3) * 0.6,
      scale: 0.94,
      lean: idx % 2 === 0 ? 0.06 : -0.06,
      seed: 900 + idx * 23
    });
    palm.group.position.set(px, 0.02, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  });

  [
    [-64, -9.2, 0], [-64, 9.2, Math.PI],
    [-34, -9.2, 0], [-34, 9.2, Math.PI],
    [22, -6.8, 0], [34, 6.8, Math.PI],
    [45.2, -64, 0], [58.8, -88, Math.PI],
    [82, -6.8, 0], [102, 6.8, Math.PI]
  ].forEach(([lx, lz, rot]) => {
    const lamp = createStreetLamp(THREE, shared, 6.4);
    lamp.position.set(lx, 0.02, lz);
    lamp.rotation.y = rot;
    g.add(lamp);
  });

  return g;
}

// ============================================================================
// MAIN EXPORT: createVenues(THREE, hubOrigin)
// ============================================================================

export function createVenues(THREE, hubOrigin) {
  const origin = hubOrigin
    ? new THREE.Vector3(hubOrigin.x || 0, hubOrigin.y || 0, hubOrigin.z || 0)
    : new THREE.Vector3(0, 0, 0);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'PhoenixArchitecturalCampus';
  rootGroup.position.copy(origin);
  rootGroup.rotation.y = CAMPUS_YAW;

  const shared = {
    concreteWhiteTex: makeArchitecturalConcreteTexture(THREE),
    lotApronTex: (() => {
      const c = createCanvas(512, 512);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#28272b';
      ctx.fillRect(0, 0, 512, 512);
      const rng = createRng(779);
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.036)' : 'rgba(0,0,0,0.075)';
        ctx.fillRect(rng() * 512, rng() * 512, 4, 4);
      }
      ctx.strokeStyle = 'rgba(238, 228, 208, 0.35)';
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 18, 476, 476);
      return finalizeTexture(THREE, c, { repeatX: 2, repeatY: 1 });
    })(),
    palmTrunkMat: new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.palmTrunk, roughness: 0.92, metalness: 0.02 }),
    palmFrondMat: new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.palmFrondLight, roughness: 0.68, side: THREE.DoubleSide }),
    palmCrownGeo: buildMergedPalmCrownGeometry(THREE, 1.0),
    lampPoleMat: new THREE.MeshStandardMaterial({ color: 0x32302f, roughness: 0.52, metalness: 0.72 }),
    lampBulbGeo: new THREE.SphereGeometry(0.22, 8, 6),
    lampBulbMat: new THREE.MeshBasicMaterial({ color: 0xffdea6 })
  };

  const animHooks = {
    palms: [],
    flags: [],
    pulseMeshes: [],
    rallyUplights: [],
    beacons: [],
    searchlights: [],
    rallyHolo: null,
    rallyFog: null,
    poolWater: null,
    walkLegTexes: []
  };

  rootGroup.add(buildPhoenixStreetGrid(THREE, animHooks, shared));

  // P1-10: Iconic Sculpted Camelback Mountain Sandstone Ridge Silhouette rising NNE behind Sonesta Select Camelback!
  // Grounded deep (-12m below plateau) safely OUTSIDE the 420x420 plateau edge (z = -246) — unmistakable Praying Monk / Camel Head + Saddle + Hump!
  {
    const camelGroup = new THREE.Group();
    camelGroup.name = 'CamelbackMountainVista';
    camelGroup.position.set(48, -10.0, -246);

    const rockTex = makeSandstoneStrataTexture(THREE);
    rockTex.repeat.set(4, 3);
    const rockMatDeep = new THREE.MeshStandardMaterial({ map: rockTex, color: 0xa64e32, roughness: 0.90, flatShading: true });
    const rockMatWarm = new THREE.MeshStandardMaterial({ map: rockTex, color: 0xc2653d, roughness: 0.88, flatShading: true });
    const rockMatCap = new THREE.MeshStandardMaterial({ map: rockTex, color: 0xd6804d, roughness: 0.86, flatShading: true });

    // Sculpted asymmetric Camelback silhouette: West Camel Head + Praying Monk spire -> Saddle Dip -> Towering Camel Hump Summit -> East Tail!
    const peaks = [
      { x: -64, y: 18, z: 6, rx: 28, ry: 34, rz: 20, mat: rockMatDeep, rot: 0.3 },   // West Camel Head snout
      { x: -42, y: 26, z: 2, rx: 22, ry: 44, rz: 18, mat: rockMatWarm, rot: 0.9 },   // Camel Head crown + Praying Monk
      { x: -16, y: 15, z: 0, rx: 26, ry: 28, rz: 19, mat: rockMatDeep, rot: 1.4 },   // Iconic Camel Neck Saddle Dip
      { x: 24,  y: 38, z: -4, rx: 38, ry: 72, rz: 26, mat: rockMatCap, rot: 0.5 },   // Towering Camelback Hump Summit (2,704 ft!)
      { x: 64,  y: 28, z: 2, rx: 32, ry: 52, rz: 22, mat: rockMatWarm, rot: 1.9 },   // East Echo Canyon shoulder
      { x: 98,  y: 17, z: 8, rx: 28, ry: 34, rz: 19, mat: rockMatDeep, rot: 2.5 }    // East Arcadia foothill tail
    ];
    peaks.forEach((pk) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.0, 7), pk.mat);
      m.scale.set(pk.rx, pk.ry, pk.rz);
      m.position.set(pk.x, pk.y, pk.z);
      m.rotation.y = pk.rot;
      camelGroup.add(m);
    });
    rootGroup.add(camelGroup);
  }

  // Transform helpers (hub-local & venue-local -> WORLD coords)
  const cosC = Math.cos(CAMPUS_YAW);
  const sinC = Math.sin(CAMPUS_YAW);

  function hubLocalToWorld(hx, hy, hz) {
    return new THREE.Vector3(
      origin.x + hx * cosC + hz * sinC,
      origin.y + hy,
      origin.z - hx * sinC + hz * cosC
    );
  }

  function venueLocalToWorld(p, lx, ly, lz) {
    const cosV = Math.cos(p.rotY);
    const sinV = Math.sin(p.rotY);
    const rx = p.pos[0] + lx * cosV + lz * sinV;
    const ry = p.pos[1] + ly;
    const rz = p.pos[2] - lx * sinV + lz * cosV;
    return hubLocalToWorld(rx, ry, rz);
  }

  // Tight WORLD AABB from a venue-local box (handles any rotY cleanly!)
  function addVenueCollider(collidersArr, p, minLX, maxLX, minLZ, maxLZ, label) {
    const corners = [
      venueLocalToWorld(p, minLX, 0, minLZ),
      venueLocalToWorld(p, maxLX, 0, minLZ),
      venueLocalToWorld(p, minLX, 0, maxLZ),
      venueLocalToWorld(p, maxLX, 0, maxLZ)
    ];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < corners.length; i++) {
      if (corners[i].x < minX) minX = corners[i].x;
      if (corners[i].x > maxX) maxX = corners[i].x;
      if (corners[i].z < minZ) minZ = corners[i].z;
      if (corners[i].z > maxZ) maxZ = corners[i].z;
    }
    collidersArr.push({ minX, maxX, minZ, maxZ, id: p.id, label });
  }

  // True-Compass Venue Placements inside the 420x420 Phoenix Campus
  // Every solidBoxes list splits cleanly AROUND the hollow walk-in interior cavities & open doorways!
  const placements = [
    {
      id: 'garage',
      pos: [-23, 0, -29],
      rotY: Math.PI, // Local +Z faces WORLD NORTH (-Z) onto W POLK ST!
      builder: buildCentralStationVenue,
      localTarget: [-4.5, 11.2, 2.2],
      localCam: [13.5, 20.5, 43.0],
      driveSpawnLocal: [-23, 0, -50.2],
      driveHeading: 0, // Facing +Z South straight into the emerald 8'2" W Polk St ramp!
      walkSpawnLocal: [-23, 0, -47.2],
      walkHeading: 0,
      solidBoxes: [
        // Split cleanly around hollow W Polk St ramp entry bay (localX in [-7.8, +7.8], localZ in [+1.8, +16.2])!
        [-14.2, 14.2, -9.6, 1.3, 'Central Station Rear Podium'],
        [-14.2, -8.3, 1.3, 8.6, 'Central Station East Pier (Maeve)'],
        [8.3, 14.2, 1.3, 8.6, 'Central Station West Pier (ANOVA)']
      ],
      interiorAnchors: [
        {
          key: 'garage',
          localPos: [0, 0.02, 9.0],
          width: 15.6,
          depth: 14.4,
          ceilingY: 4.3,
          doorWidth: 10.0,
          label: 'Central Station Garage W Polk St Ramp & Lobby'
        }
      ]
    },
    {
      id: 'pcc',
      pos: [26, 0, -21],
      rotY: 0, // Local +Z faces WORLD SOUTH (+Z) onto E WASHINGTON ST; 2 blocks E & 1 block S of Central Station!
      builder: buildPCCVenue,
      localTarget: [-4.5, 7.4, 2.2],
      localCam: [13.5, 17.2, 36.5],
      driveSpawnLocal: [16, 0, 0],
      driveHeading: Math.PI * 0.42,
      walkSpawnLocal: [26, 0, -9.5],
      walkHeading: Math.PI, // Facing North (-Z) straight into open PCC North Glass Atrium!
      solidBoxes: [
        // Split cleanly around hollow 19.2m x 12.4m Glass Atrium cavity (localX in [-9.6, +9.6], localZ in [-4.2, +8.2])!
        [-15.0, 15.0, -12.0, -4.5, 'PCC North Main Exhibition Hall'],
        [-16.0, -10.1, -4.5, 7.8, 'PCC North West Sandstone Tower'],
        [10.1, 16.0, -4.5, 7.8, 'PCC North East Sandstone Tower']
      ],
      interiorAnchors: [
        {
          key: 'pcc',
          localPos: [0, 0.24, 2.0],
          width: 19.2,
          depth: 12.4,
          ceilingY: 7.0,
          doorWidth: 10.4,
          label: 'Phoenix Convention Center North Glass Atrium'
        }
      ]
    },
    {
      id: 'nightlife',
      pos: [-24, 0, 16.5],
      rotY: Math.PI, // Local +Z faces WORLD NORTH (-Z); local -X = WORLD EAST (N Central Ave)!
      builder: buildNightlifeStorefronts,
      localTarget: [-4.2, 4.4, 1.5],
      localCam: [14.5, 14.5, 31.5],
      driveSpawnLocal: [0, 0, 13.5],
      driveHeading: 0,
      walkSpawnLocal: [-20.8, 0, 11.2],
      walkHeading: 0, // Facing South (+Z) straight into Cornish Pasty Co & Valley Bar promenade!
      solidBoxes: [
        // Split cleanly around HOLLOW Cornish Pasty (localX in [-7.4,+1.0]) & Valley Bar (localX in [-16.8,-8.4])!
        [1.5, 17.2, -7.0, 1.7, 'Delphica & Last Exit Live Buildings'],
        [-17.3, 1.5, -7.2, -6.7, 'Nightlife Rear Brick Wall'],
        [-8.1, -7.7, -6.8, 1.5, 'Cornish / Valley Bar Party Wall'],
        [-17.3, -16.9, -6.8, 1.5, 'Valley Bar East Brick Wall']
      ],
      interiorAnchors: [
        {
          key: 'cornish',
          localPos: [-3.2, 0.24, -2.6],
          width: 8.4,
          depth: 8.0,
          ceilingY: 4.0,
          doorWidth: 4.0,
          label: 'Cornish Pasty Co (7 W Monroe St · Open till 2 AM)'
        },
        {
          key: 'valleybar',
          localPos: [-12.6, 0.24, -2.6],
          width: 8.4,
          depth: 8.0,
          ceilingY: 4.0,
          doorWidth: 4.0,
          label: 'Valley Bar (130 N Central Ave · Alley Speakeasy)'
        }
      ]
    },
    {
      id: 'sonesta',
      pos: [50, 0, -134],
      rotY: 0, // Cardinal true E-W along Camelback Rd (NNE of Downtown via SR-51 North; real Camelback Mtn NE behind!)
      builder: buildSonestaVenue,
      localTarget: [-4.8, 5.4, 2.4],
      localCam: [14.5, 17.5, 40.0],
      driveSpawnLocal: [52, 0, -111.5],
      driveHeading: Math.PI, // Facing North (-Z) straight into Sonesta's open-air F-150 surface lot!
      walkSpawnLocal: [58.0, 0, -134.5],
      walkHeading: Math.PI, // Right under porte-cochère facing North straight into Sonesta automatic lobby doors!
      solidBoxes: [
        // Split cleanly around HOLLOW Lobby (localX in [+1.2,+14.8], localZ in [-13.4,-3.8]) & WIDE-OPEN poolside courtyard vista (P0-17)!
        [-16.8, -12.4, -14.0, -9.0, 'Sonesta NW Corner Pier'],
        [-16.8, -8.9, -3.6, 6.8, 'Sonesta West Wing'],
        [0.9, 15.5, -14.0, -13.45, 'Sonesta Lobby Rear Wall'],
        [14.9, 15.5, -13.5, -3.8, 'Sonesta Lobby East Wall'],
        [-9.2, -3.6, -10.3, -4.1, 'Sonesta Pool Water Basin']
      ],
      interiorAnchors: [
        {
          key: 'sonesta',
          localPos: [8.0, 0.24, -8.6],
          width: 13.6,
          depth: 9.6,
          ceilingY: 4.3,
          doorWidth: 5.2,
          courtyardDoorWest: true,
          label: 'Sonesta Select Camelback Lobby & The Commons'
        }
      ]
    },
    {
      id: 'hie',
      pos: [138, 0, 6],
      rotY: -Math.PI * 0.5, // Due EAST along E Washington St -> 44th St; local +Z faces WORLD WEST (-X)!
      builder: buildHIEVenue,
      localTarget: [-4.5, 6.2, 2.2],
      localCam: [12.5, 16.5, 38.5],
      driveSpawnLocal: [112, 0, 0],
      driveHeading: Math.PI * 0.5, // Heading East (+X) straight into HIE's open lot & drivable porte-cochère!
      walkSpawnLocal: [136.5, 0, 8.0],
      walkHeading: Math.PI * 0.5, // Right under porte-cochère facing East dead-center at HIE automatic lobby doors!
      solidBoxes: [
        // Split cleanly around HOLLOW Formula Blue Lobby & Express Start Breakfast Bar (localX in [-6.8,+10.8], localZ in [-12.0,-2.4])!
        [-14.2, -7.0, -13.0, -1.8, 'HIE North Wing'],
        [11.0, 14.2, -13.0, -1.8, 'HIE South Pier'],
        [-7.0, 11.0, -13.0, -12.15, 'HIE Rear Wall'],
        [9.0, 14.2, 2.0, 5.6, 'HIE Patio Pool Water Basin']
      ],
      interiorAnchors: [
        {
          key: 'hie',
          localPos: [2.0, 0.24, -7.2],
          width: 17.6,
          depth: 9.6,
          ceilingY: 4.3,
          doorWidth: 5.4,
          label: 'Holiday Inn Express Lobby & Express Start Breakfast Bar'
        }
      ]
    },
    {
      id: 'rally',
      pos: [110, 0, 118],
      rotY: Math.PI, // SE Dark-Basalt Desert Plaza facing TRUE NORTH (-Z) back toward Downtown (pixel-exact AABBs!)
      builder: buildFuentesRallyVenue,
      localTarget: [-5.0, 10.2, 1.6],
      localCam: [10.0, 20.5, 48.0],
      driveSpawnLocal: [110, 0, 88],
      driveHeading: 0, // Facing South (+Z) dead-on toward the glowing crimson III monoliths!
      walkSpawnLocal: [112.8, 0, 102.5],
      walkHeading: 0, // P0-15: Centered in the open 3.3m monolith aisle — pressing W glides straight into the Obsidian VIP Hall!
      solidBoxes: [
        // Split cleanly around HOLLOW 22m x 13.6m Obsidian Hall & TWO 3.3m walk aisles between the 3 III monoliths!
        [-14.0, -11.1, -12.8, 3.2, 'Rally III Left Wall'],
        [11.1, 14.0, -12.8, 3.2, 'Rally III Right Wall'],
        [-14.0, 14.0, -12.8, -11.05, 'Rally III Rear Wall'],
        [-14.0, -5.2, 2.6, 3.4, 'Rally III Front-Left Wing'],
        [5.2, 14.0, 2.6, 3.4, 'Rally III Front-Right Wing'],
        [-6.85, -4.35, 4.4, 6.4, 'Rally III Left Monolith'],
        [-1.25, 1.25, 4.4, 6.4, 'Rally III Center Monolith'],
        [4.35, 6.85, 4.4, 6.4, 'Rally III Right Monolith']
      ],
      interiorAnchors: [
        {
          key: 'rally',
          localPos: [0, 0.24, -4.2],
          width: 22.0,
          depth: 13.6,
          ceilingY: 8.8,
          doorWidth: 8.8,
          label: 'Fuentes Rally III Obsidian Entry Vestibule & Classified Hall'
        }
      ]
    }
  ];

  // Standalone Mortgage Matchup Center Arena — accurately placed 2 blocks SOUTH of PCC on E Jefferson St!
  const arenaPlacement = {
    id: 'arena',
    pos: [26, 0, 48],
    rotY: Math.PI // Faces NORTH (-Z) directly onto E JEFFERSON ST!
  };
  const arenaGroup = buildMortgageMatchupArena(THREE, animHooks, shared);
  arenaGroup.name = 'Venue_arena_mortgage_matchup';
  arenaGroup.position.set(arenaPlacement.pos[0], arenaPlacement.pos[1], arenaPlacement.pos[2]);
  arenaGroup.rotation.y = arenaPlacement.rotY;
  rootGroup.add(arenaGroup);

  const colliders = [];
  addVenueCollider(colliders, arenaPlacement, -13.8, 13.8, -9.2, 9.8, 'Mortgage Matchup Center Arena');

  const cameraMap = {};
  const spawnMap = {};
  const venueInteriorAnchors = {};

  placements.forEach((p) => {
    const venueGroup = p.builder(THREE, animHooks, shared);
    venueGroup.name = `Venue_${p.id}`;
    venueGroup.position.set(p.pos[0], p.pos[1], p.pos[2]);
    venueGroup.rotation.y = p.rotY;
    rootGroup.add(venueGroup);

    const target = venueLocalToWorld(p, p.localTarget[0], p.localTarget[1], p.localTarget[2]);
    const camWorld = venueLocalToWorld(p, p.localCam[0], p.localCam[1], p.localCam[2]);
    const camOffset = camWorld.clone().sub(target);
    cameraMap[p.id] = { target, camOffset };

    spawnMap[p.id] = {
      driveSpawn: hubLocalToWorld(p.driveSpawnLocal[0], p.driveSpawnLocal[1], p.driveSpawnLocal[2]),
      driveHeading: p.driveHeading,
      walkSpawn: hubLocalToWorld(p.walkSpawnLocal[0], p.walkSpawnLocal[1], p.walkSpawnLocal[2]),
      walkHeading: p.walkHeading
    };

    if (Array.isArray(p.solidBoxes)) {
      p.solidBoxes.forEach(([minLX, maxLX, minLZ, maxLZ, label]) => {
        addVenueCollider(colliders, p, minLX, maxLX, minLZ, maxLZ, label);
      });
    }

    if (Array.isArray(p.interiorAnchors)) {
      p.interiorAnchors.forEach((ia) => {
        const wPos = venueLocalToWorld(p, ia.localPos[0], ia.localPos[1], ia.localPos[2]);
        venueInteriorAnchors[ia.key] = {
          id: ia.key,
          x: wPos.x,
          y: wPos.y,
          z: wPos.z,
          rotY: p.rotY + CAMPUS_YAW,
          width: ia.width,
          depth: ia.depth,
          ceilingY: ia.ceilingY,
          doorWidth: ia.doorWidth,
          courtyardDoorWest: Boolean(ia.courtyardDoorWest),
          label: ia.label
        };
      });
    }
  });

  // Strict 7-entry venues array consumed by game-engine.js & main.js UI!
  const venues = [
    {
      id: 'truck',
      name: 'Your 2009 F-150 4×4',
      subtitle: 'XL SuperCab · Red · 5.4L V8',
      badge: 'YOUR RIG',
      isTruckFocus: true,
      bearingNote: 'Free-Roam 4×4 · Cruise Studio City → Quartzsite → Downtown Phoenix & Hotels',
      driveSpawn: hubLocalToWorld(-14, 0, 0),
      driveHeading: Math.PI * 0.5,
      walkSpawn: hubLocalToWorld(-14, 0, -4.5),
      walkHeading: 0,
      description: '2009 Ford F-150 XL SuperCab 4×4 (5.4L V8 Triton) — 6\'4.7" roof height + whip antenna. Clears your booked Central Station Garage (8\'2") with 21+ inches to spare. Pure Regular 87 ONLY (skip Pilot E15!).',
      actions: []
    },
    {
      id: 'pcc',
      name: 'Phoenix Convention Center North',
      subtitle: 'AmericaFest 2026 · Dec 17–20',
      badge: 'MAIN VENUE',
      bearingNote: '2 blocks E & 1 block S of Central Station · 6-min walk down Polk → 3rd St',
      target: cameraMap.pcc.target,
      camOffset: cameraMap.pcc.camOffset,
      driveSpawn: spawnMap.pcc.driveSpawn,
      driveHeading: spawnMap.pcc.driveHeading,
      walkSpawn: spawnMap.pcc.walkSpawn,
      walkHeading: spawnMap.pcc.walkHeading,
      description: '100 N 3rd St — All AmericaFest 2026 sessions & performances are in the Lower Level of the North Building. Step inside the soaring turquoise glass atrium to inspect Clear-Bag Security lanes (≤12"×6"×12") & early check-in counters. Follow the glowing turquoise 6-minute walk path from Central Station down Polk → 3rd St.',
      actions: [
        { label: 'AmFest Portal', url: 'https://tpevents.tpusa.com/e/americafest-2026', primary: true }
      ]
    },
    {
      id: 'garage',
      name: "Central Station Garage (8'2\")",
      subtitle: '300 N Central Ave · BOOKED 4×24 hr',
      badge: 'BOOKED ✓',
      bearingNote: 'NW Downtown Core (Central Ave & W Polk St) · 2 blocks W & 1 block N of PCC',
      target: cameraMap.garage.target,
      camOffset: cameraMap.garage.camOffset,
      driveSpawn: spawnMap.garage.driveSpawn,
      driveHeading: spawnMap.garage.driveHeading,
      walkSpawn: spawnMap.garage.walkSpawn,
      walkHeading: spawnMap.garage.walkHeading,
      description: 'CONFIRMED BOOKED Thu–Sun (4×24 hr passes through 7:30 AM next day — zero Saturday arena surge!). 8\'2" vertical clearance clears the F-150 by 21+ inches. Drive or walk right into the south-side W Polk St down-ramp to scan at the lifting gate arm (6-min walk to PCC).',
      actions: [
        { label: 'Open Quad-Fold Pass PDF (Drive)', url: 'https://drive.google.com/file/d/1Pztr30t9GfMkhxDhq1U2PeNLJL0jOW7T/view', primary: true },
        { label: 'Navigate to Ramp', url: 'https://www.google.com/maps/dir/?api=1&destination=300+N+Central+Ave,+Phoenix,+AZ+85004&travelmode=driving', primary: false }
      ]
    },
    {
      id: 'sonesta',
      name: 'Sonesta Select Camelback',
      subtitle: '#1 Hotel Pick · $552.50 · Free F-150 Lot',
      badge: '#1 PICK',
      bearingNote: '6.3 mi NNE of Downtown via SR-51 North · Biltmore / Camelback View',
      target: cameraMap.sonesta.target,
      camOffset: cameraMap.sonesta.camOffset,
      driveSpawn: spawnMap.sonesta.driveSpawn,
      driveHeading: spawnMap.sonesta.driveHeading,
      walkSpawn: spawnMap.sonesta.walkSpawn,
      walkHeading: spawnMap.sonesta.walkHeading,
      description: '2101 E Camelback Rd (Biltmore/Arcadia) — 5 nights Dec 16–21: $552.50 Verified Fully Refundable on Priceline (9.0 Cleanliness, 9.2 Location). Drive north up SR-51 into the FREE well-lit open-air F-150 surface lot and walk straight through the lobby to The Commons bar & turquoise pool courtyard.',
      actions: [
        { label: 'Check Priceline ($552.50 Ref.)', url: 'https://www.priceline.com/relax/at/45038/from/20261216/to/20261221/rooms/1/adults/1', primary: true },
        { label: 'Sonesta Direct', url: 'https://www.sonesta.com/hotels/az3328-sonesta-select-phoenix-camelback', primary: false }
      ]
    },
    {
      id: 'hie',
      name: 'Holiday Inn Express Airport N',
      subtitle: '#2 Upgrade · $669 · Free Breakfast',
      badge: '#2 PICK',
      bearingNote: '5.8 mi Due East of Downtown via E Washington St → 44th St',
      target: cameraMap.hie.target,
      camOffset: cameraMap.hie.camOffset,
      driveSpawn: spawnMap.hie.driveSpawn,
      driveHeading: spawnMap.hie.driveHeading,
      walkSpawn: spawnMap.hie.walkSpawn,
      walkHeading: spawnMap.hie.walkHeading,
      description: '800 N 44th St (Sky Harbor Corridor) — 5 nights Dec 16–21: $669 live lead (4.5★ Google, newest airport option; sign in with IHG One Rewards for Member Flexible). Drive east down E Washington St into the FREE open-air F-150 lot or under the porte-cochère, and walk inside to inspect the Express Start hot breakfast bar.',
      actions: [
        { label: 'Check IHG Direct ($669)', url: 'https://www.ihg.com/holidayinnexpress/hotels/us/en/phoenix/phxne/hoteldetail', primary: true }
      ]
    },
    {
      id: 'rally',
      name: 'Fuentes Rally III (Classified)',
      subtitle: 'Sat Dec 19 · 8:00–11:59 PM MST',
      badge: 'CLASSIFIED',
      bearingNote: 'SE Phoenix Sector (Classified) · Exact venue drops 24–72 hrs prior',
      target: cameraMap.rally.target,
      camOffset: cameraMap.rally.camOffset,
      driveSpawn: spawnMap.rally.driveSpawn,
      driveHeading: spawnMap.rally.driveHeading,
      walkSpawn: spawnMap.rally.walkSpawn,
      walkHeading: spawnMap.rally.walkHeading,
      description: 'PAID GA CONFIRMED · Sat Dec 19, 8:00–11:59 PM MST (Phoenix, AZ). Walk right between the 3 towering ribbed crimson III monoliths into the obsidian VIP vestibule. Exact venue address drops 24–72 hrs prior via email & live Apple Wallet push alerts; bring photo ID & travel pockets-only.',
      actions: [
        { label: 'AFF Event Portal', url: 'https://aff.events/', primary: true },
        { label: 'Order Lookup', url: 'https://americafirstfoundation.org/tickets/order', primary: false }
      ]
    },
    {
      id: 'nightlife',
      name: 'Downtown Nightlife & Arena',
      subtitle: 'Cornish Pasty 2 AM · Valley Bar · Last Exit · Arena',
      badge: 'AFTER HOURS',
      bearingNote: '1–2 blocks S of Central Station (Central Ave) · Arena 2 blocks S of PCC',
      target: cameraMap.nightlife.target,
      camOffset: cameraMap.nightlife.camOffset,
      driveSpawn: spawnMap.nightlife.driveSpawn,
      driveHeading: spawnMap.nightlife.driveHeading,
      walkSpawn: spawnMap.nightlife.walkSpawn,
      walkHeading: spawnMap.nightlife.walkHeading,
      description: 'Walkable Downtown Phoenix hangs south of Central Station: step inside Cornish Pasty Co (7 W Monroe, open till 2 AM daily) or Valley Bar (130 N Central yellow-neon alley speakeasy), plus Thu Delphica Mixer & Fri Last Exit Live. Mortgage Matchup Center sits 2 blocks south of PCC on E Jefferson St (Sat AZ vs Arkansas 4:30 PM).',
      actions: [
        { label: 'RSVP Delphica Thu', url: 'https://luma.com/delphica-ysni', primary: true },
        { label: 'Last Exit Live Fri', url: 'https://www.eventbrite.com/e/llama-tickets-2003694216339', primary: false }
      ]
    }
  ];

  // ============================================================================
  // SMOOTH 60-FPS REAL-TIME ANIMATION LOOP
  // ============================================================================
  let elapsed = 0;

  function update(dt) {
    const step = Math.min(Number.isFinite(dt) ? dt : 0.016, 0.1);
    elapsed += step;

    for (let i = 0; i < animHooks.searchlights.length; i++) {
      const sl = animHooks.searchlights[i];
      const t = elapsed * 0.65 + sl.phase;
      sl.pivot.rotation.z = Math.sin(t) * 0.42 * sl.dir;
      sl.pivot.rotation.x = Math.cos(t * 0.73) * 0.28 - 0.08;
    }

    if (animHooks.rallyHolo) {
      const h = animHooks.rallyHolo;
      h.band.rotation.y += step * 0.42;
      h.innerRing.rotation.z -= step * 0.75;
      h.outerRing.rotation.z += step * 0.35;
      h.core.rotation.y -= step * 1.1;
      h.core.rotation.x = Math.sin(elapsed * 1.4) * 0.4;
      h.group.position.y = h.baseY + Math.sin(elapsed * 1.6) * 0.50;
      h.band.material.opacity = 0.80 + Math.sin(elapsed * 3.2) * 0.14;
    }

    if (animHooks.rallyFog) {
      animHooks.rallyFog.groundFogMat.opacity = 0.64 + Math.sin(elapsed * 1.9) * 0.14;
    }
    for (let i = 0; i < animHooks.beacons.length; i++) {
      const b = animHooks.beacons[i];
      b.mesh.scale.setScalar(0.86 + Math.max(0, Math.sin(elapsed * 5.0 + b.phase)) * 0.42);
    }
    for (let i = 0; i < animHooks.rallyUplights.length; i++) {
      const u = animHooks.rallyUplights[i];
      const s = 0.88 + Math.sin(elapsed * 2.4 + u.phase) * 0.12;
      u.mesh.scale.set(s, 1.0, s);
    }

    if (animHooks.poolWater) {
      animHooks.poolWater.tex.offset.x = (elapsed * 0.045) % 1;
      animHooks.poolWater.tex.offset.y = (Math.sin(elapsed * 0.6) * 0.04 + elapsed * 0.025) % 1;
      animHooks.poolWater.mat.emissiveIntensity = 0.62 + Math.sin(elapsed * 2.6) * 0.14;
    }

    for (let i = 0; i < animHooks.walkLegTexes.length; i++) {
      animHooks.walkLegTexes[i].offset.y = -(elapsed * 0.55) % 1;
    }

    for (let i = 0; i < animHooks.palms.length; i++) {
      const p = animHooks.palms[i];
      p.crown.rotation.z = Math.sin(elapsed * 1.35 + p.phase) * 0.045;
      p.crown.rotation.x = Math.cos(elapsed * 1.05 + p.phase) * 0.03;
    }

    for (let i = 0; i < animHooks.flags.length; i++) {
      const fl = animHooks.flags[i];
      const pos = fl.flagGeo.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v);
        const factor = Math.max(0, x / fl.flagW);
        pos.setZ(v, Math.sin(elapsed * 4.2 - x * 2.1 + fl.phase) * 0.22 * factor);
      }
      pos.needsUpdate = true;
    }

    for (let i = 0; i < animHooks.pulseMeshes.length; i++) {
      const pm = animHooks.pulseMeshes[i];
      if (pm.type === 'scaleY') {
        pm.mesh.scale.y = pm.base + Math.sin(elapsed * pm.speed) * pm.amp;
      }
    }
  }

  return {
    group: rootGroup,
    venues,
    colliders,
    venueInteriorAnchors,
    update
  };
}

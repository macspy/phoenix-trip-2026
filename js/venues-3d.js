// site/js/venues-3d.js
// Modular Three.js (0.170.0 ESM) v4 Photorealistic 3D Architectural Depth, True-Compass,
// Free-Roam Drivable & Walkable Phoenix Architectural Venues & Hotels Campus
// (420 x 420 dead-flat plateau centered at hubOrigin).
// Compass Convention: -Z = NORTH, +Z = SOUTH, +X = EAST, -X = WEST.
// Incoming highway from world-terrain.js arrives along z = 0 from -X moving +X into hubOrigin.
// Exports: createVenues(THREE, hubOrigin, options?) -> { group, venues, colliders, venueInteriorAnchors, update(dt) }
// Every walkable Phoenix building features a 100% hollow ground-floor cavity + open doorway recess
// aligned cleanly to venueInteriorAnchors for venue-interiors.js (ZERO blocked doors, ZERO clipping!).
// Uses real Sobel PBR maps (./pbr-materials.js), zero-clip typography (./sign-factory.js),
// and custom GLSL Gerstner wave + caustics + Fresnel water (./atmosphere-water.js).
// ZERO PII / ZERO QR codes / ZERO external image fetches (100% procedural PBR + CanvasTexture).

import { createPBRMaterialLibrary } from './pbr-materials.js';
import {
  drawFittedText,
  createArchitecturalSignTexture,
  fitCanvasAspect,
  makeSafeCanvas
} from './sign-factory.js';

// Resiliently load ./atmosphere-water.js so browser ESM & loader-backed Node get
// real GLSL Gerstner wave + caustics + Fresnel water on frame 0 while bare headless
// Node verification falls back cleanly without crashing on 'three/addons/...' imports.
let importedCreateRealisticWater = null;
try {
  const atmoMod = await import('./atmosphere-water.js');
  if (typeof atmoMod?.createRealisticWater === 'function') {
    importedCreateRealisticWater = atmoMod.createRealisticWater;
  }
} catch (_err) {
  importedCreateRealisticWater = null;
}

// Resiliently load BufferGeometryUtils.mergeGeometries so browser importmap & loader-backed
// Node use genuine Three.js BufferGeometryUtils while bare headless Node falls back cleanly.
let addonMergeGeometries = null;
try {
  const bgu = await import('three/addons/utils/BufferGeometryUtils.js');
  if (typeof bgu?.mergeGeometries === 'function') addonMergeGeometries = bgu.mergeGeometries;
} catch (_err) {
  addonMergeGeometries = null;
}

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
  pccSandstone: 0xd0a274,
  pccSandstoneDeep: 0xaa7850,
  pccCopper: 0xc07738,
  pccBronze: 0x3b2b22,
  pccSkyGlass: 0x67a7ba,

  // 2. Central Station Garage (2025/26 Multistudio: The Maeve 33-story East + ANOVA 22-story West)
  csCrispWhite: 0xf4f3ef,
  csWarmWhite: 0xe6e2d8,
  csPlazaStone: 0xc9c2b8,
  csSafeGreen: 0x1ee68a,

  // 3. Sonesta Select Camelback (#1 Hotel Pick — 2101 E Camelback Rd)
  sonestaStucco: 0xe2cda9,
  sonestaStuccoWarm: 0xd6b58f,
  sonestaTerracotta: 0xb85536,
  sonestaTrim: 0x452d23,
  sonestaPool: 0x1cc5c9,

  // 4. Holiday Inn Express Airport North (#2 Hotel Pick — 800 N 44th St, Formula Blue)
  hieWhite: 0xf5f5f3,
  hieTan: 0xe8dfd1,
  hieStoneBase: 0x4a4d52,
  hieCobalt: 0x005daa,
  hieCobaltBright: 0x1476d2,

  // 5. Fuentes Rally III (Nocturnal Desert Noir — Obsidian / Gunmetal / Molten Crimson / Amber)
  rallyObsidian: 0x0b0b0e,
  rallyDarkSlate: 0x16171d,
  rallyGunmetal: 0x262932,
  rallyCrimson: 0xcb1414,
  rallyAmber: 0xff8a3d,
  rallyAmberHot: 0xffb870,

  // 6. Downtown Nightlife & Mortgage Matchup Center Arena (Ned Kahn Prismatic Suns Orange!)
  brickWarm: 0x994c39,
  brickDark: 0x6b342d,
  stuccoVintage: 0xd4bb9b,
  valleyYellowNeon: 0xffe135,
  arenaOrange: 0xf26522,
  arenaGold: 0xff9e2c,
  arenaRoof: 0x4f5a6c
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
// HEADLESS-SAFE CANVAS & PROCEDURAL TEXTURE GENERATORS
// ============================================================================

function createCanvas(w, h) {
  return makeSafeCanvas(w, h).canvas;
}

function finalizeTexture(THREE, canvas, { repeatX = 1, repeatY = 1, srgb = true, anisotropy = 16 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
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

function cloneTextureRepeat(tex, rx, ry) {
  if (!tex || typeof tex.clone !== 'function') return tex;
  const c = tex.clone();
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}

/**
 * Routes EVERY architectural marquee, building tower badge, transit sign, and street sign
 * through ./sign-factory.js (`createArchitecturalSignTexture`) with exact mesh aspect ratio
 * matching (`meshWidth` / `meshHeight`) and >= 10% side padding so ZERO text ever clips or stretches!
 */
function makeArchSignTexture(THREE, meshWidth, meshHeight, opts = {}) {
  const ar = Math.max(meshWidth, 0.01) / Math.max(meshHeight, 0.01);
  const fitted = fitCanvasAspect(meshWidth, meshHeight, {
    targetLong: opts.targetLong || (ar > 5.0 ? 2048 : 1536),
    maxDim: 2048,
    minDim: opts.minDim || (ar > 5.5 ? 192 : 256)
  });
  const w = fitted.width;
  const h = fitted.height;

  const rawLines = Array.isArray(opts.lines) ? opts.lines : [];
  const lineCount = rawLines.length;
  const mappedLines = rawLines.map((line, idx) => {
    const obj = typeof line === 'string' ? { text: line } : { ...line };
    // Let drawFittedText size up generously and auto-shrink strictly inside safe margins!
    if (obj.maxFontPx === undefined && obj.size === undefined) {
      if (lineCount === 1) {
        obj.maxFontPx = Math.round(h * 0.56);
      } else if (lineCount === 2) {
        obj.maxFontPx = Math.round(h * (idx === 0 ? 0.36 : 0.21));
      } else {
        obj.maxFontPx = Math.round(h * (idx === 0 ? 0.28 : 0.20));
      }
    } else if (obj.size !== undefined && obj.maxFontPx === undefined) {
      // Scale caller hint relative to high-res canvas height so text stays bold and readable
      const refH = opts.refHeight || 200;
      obj.maxFontPx = Math.max(18, Math.round((obj.size / refH) * h));
      delete obj.size;
    }
    return obj;
  });

  return createArchitecturalSignTexture(THREE, {
    width: w,
    height: h,
    bgColor: opts.bg || opts.bgColor || '#141720',
    bgColor2: opts.bg2 || opts.bgColor2 || null,
    accentColor: opts.border || opts.accentColor || '#e59a3c',
    bezelColor: opts.bezelColor || '#1e242e',
    bezelWidth: opts.bezelWidth ?? Math.round(Math.min(w, h) * 0.036),
    bezel: opts.bezel !== false,
    innerBorder: opts.innerBorder !== false,
    cornerHardware: opts.cornerHardware !== false,
    accentBarColor: opts.accentBar || opts.accentBarColor || null,
    hairlineY: opts.hairlineY ?? null,
    hairlineColor: opts.hairlineColor || 'rgba(255,255,255,0.22)',
    paddingX: opts.paddingX ?? 0.10,
    paddingY: opts.paddingY ?? 0.11,
    sheen: opts.sheen !== false,
    sheenOpacity: opts.sheenOpacity ?? 0.08,
    emissive: opts.emissive !== false,
    lines: mappedLines
  });
}

/**
 * Recessed architectural interior glow backing (sits BEHIND physical clearcoatGlass panes + 3D mullions
 * so buildings display realistic floor-by-floor warm office/suite depths instead of flat wall stickers!)
 */
function makeInteriorBackingTexture(THREE, {
  cols = 8,
  rows = 12,
  darkRoom = '#13202d',
  midRoom = '#20384e',
  litColors = ['#ffe0a8', '#ffd182', '#f7e6c4', '#cce6ff'],
  litChance = 0.46,
  seed = 311
} = {}) {
  const w = 512;
  const h = 1024;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = '#0e1620';
  ctx.fillRect(0, 0, w, h);

  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    const y0 = r * cellH;
    // Floor slab shadow strip inside backing
    ctx.fillStyle = '#0b1016';
    ctx.fillRect(0, y0, w, cellH * 0.22);

    const gy = y0 + cellH * 0.22;
    const gh = cellH * 0.76;

    for (let c = 0; c < cols; c++) {
      const gx = c * cellW + 4;
      const gw = cellW - 8;
      const isLit = rng() < litChance;

      if (isLit) {
        const cLit = litColors[Math.floor(rng() * litColors.length)];
        const grad = ctx.createLinearGradient(gx, gy, gx, gy + gh);
        grad.addColorStop(0.0, '#fff4dc');
        grad.addColorStop(0.28, cLit);
        grad.addColorStop(0.80, '#b57b42');
        grad.addColorStop(1.0, '#5a3d24');
        ctx.fillStyle = grad;
        ctx.fillRect(gx, gy, gw, gh);

        // Subtle interior venetian blind / ceiling fixture silhouette
        ctx.fillStyle = 'rgba(20, 18, 16, 0.22)';
        const blindH = gh * (0.14 + rng() * 0.22);
        ctx.fillRect(gx, gy, gw, blindH);
        ctx.fillStyle = 'rgba(255, 250, 235, 0.38)';
        ctx.fillRect(gx + gw * 0.2, gy + gh * 0.08, gw * 0.6, Math.max(2, gh * 0.05));
      } else {
        const grad = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
        grad.addColorStop(0.0, midRoom);
        grad.addColorStop(0.55, darkRoom);
        grad.addColorStop(1.0, '#0a121a');
        ctx.fillStyle = grad;
        ctx.fillRect(gx, gy, gw, gh);
      }

      // Interior room divider shadow
      ctx.fillStyle = 'rgba(6, 10, 14, 0.45)';
      ctx.fillRect(gx + gw - 2, gy, 4, gh);
    }
  }

  return finalizeTexture(THREE, canvas, { anisotropy: 8 });
}

/**
 * Spanish Terracotta Barrel-Tile Roof Texture + Height Canvas for Normal Map (Sonesta Select Camelback)
 */
function makeTerracottaTileMaps(THREE, pbr) {
  const w = 512;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const hCanvas = createCanvas(w, h);
  const hCtx = hCanvas.getContext('2d');
  const rng = createRng(488);

  ctx.fillStyle = '#a84b2e';
  ctx.fillRect(0, 0, w, h);
  hCtx.fillStyle = '#404040';
  hCtx.fillRect(0, 0, w, h);

  const cols = 16;
  const cw = w / cols;
  for (let i = 0; i < cols; i++) {
    const x = i * cw;
    const toneShift = (rng() - 0.5) * 18;
    const grad = ctx.createLinearGradient(x, 0, x + cw, 0);
    grad.addColorStop(0.0, '#5a2013');
    grad.addColorStop(0.28, `rgb(${Math.round(196 + toneShift)},${Math.round(92 + toneShift * 0.5)},${Math.round(58 + toneShift * 0.3)})`);
    grad.addColorStop(0.52, `rgb(${Math.round(218 + toneShift)},${Math.round(114 + toneShift * 0.5)},${Math.round(74 + toneShift * 0.3)})`);
    grad.addColorStop(0.84, '#943c23');
    grad.addColorStop(1.0, '#4f1b10');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, cw, h);

    // Barrel crown height profile for Sobel normal map
    const hGrad = hCtx.createLinearGradient(x, 0, x + cw, 0);
    hGrad.addColorStop(0.0, '#181818');
    hGrad.addColorStop(0.25, '#a8a8a8');
    hGrad.addColorStop(0.50, '#f4f4f4');
    hGrad.addColorStop(0.75, '#a8a8a8');
    hGrad.addColorStop(1.0, '#181818');
    hCtx.fillStyle = hGrad;
    hCtx.fillRect(x, 0, cw, h);
  }
  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = 'rgba(32, 10, 4, 0.48)';
    ctx.fillRect(0, y, w, 7);
    ctx.fillStyle = 'rgba(255, 210, 175, 0.14)';
    ctx.fillRect(0, y + 7, w, 3);

    hCtx.fillStyle = '#080808';
    hCtx.fillRect(0, y, w, 7);
  }

  const map = finalizeTexture(THREE, canvas, { repeatX: 4, repeatY: 1 });
  const normalMap = pbr?.heightCanvasToNormalTexture
    ? pbr.heightCanvasToNormalTexture(hCanvas, 3.2, { repeat: [4, 1] })
    : null;
  return { map, normalMap };
}

/**
 * Vibrant Phoenix Warehouse District Street-Art Mural Texture (Last Exit Live — 717 S Central)
 */
function makeStreetArtMuralTexture(THREE) {
  const w = 1024;
  const h = 384;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1e1626';
  ctx.fillRect(0, 0, w, h);

  const bands = [
    { y: 18, h: 64, col: '#ff5238' },
    { y: 82, h: 54, col: '#ffa630' },
    { y: 136, h: 48, col: '#22d4c8' },
    { y: 184, h: 62, col: '#c82a6a' },
    { y: 246, h: 120, col: '#1c243b' }
  ];
  bands.forEach((b) => {
    ctx.fillStyle = b.col;
    ctx.beginPath();
    ctx.moveTo(0, b.y);
    for (let x = 0; x <= w; x += 64) {
      ctx.lineTo(x, b.y + Math.sin(x * 0.018 + b.y) * 20);
    }
    ctx.lineTo(w, b.y + b.h);
    ctx.lineTo(0, b.y + b.h);
    ctx.closePath();
    ctx.fill();
  });

  // Desert sunburst + twin Saguaro silhouettes
  ctx.fillStyle = '#ffe052';
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.42, 68, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#140f1e';
  ctx.fillRect(w * 0.22, h * 0.34, 28, h * 0.66);
  ctx.fillRect(w * 0.17, h * 0.50, 34, 18);
  ctx.fillRect(w * 0.17, h * 0.38, 18, 34);
  ctx.fillRect(w * 0.22 + 24, h * 0.58, 30, 18);
  ctx.fillRect(w * 0.22 + 40, h * 0.44, 18, 36);

  // Subtle painted masonry brick horizontal texture overlay
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < h; y += 18) {
    ctx.fillRect(0, y, w, 2);
  }

  return finalizeTexture(THREE, canvas);
}

/**
 * Architectural Ribbed Glass-and-Steel Crimson Paneling for Fuentes Rally III "III" Monoliths
 */
function makeRallyMonolithTexture(THREE) {
  const w = 512;
  const h = 1024;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#101116';
  ctx.fillRect(0, 0, w, h);

  const cols = 4;
  const cw = w / cols;
  for (let i = 0; i < cols; i++) {
    const gx = i * cw + 12;
    const gw = cw - 24;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#78060c');
    grad.addColorStop(0.28, '#b80d14');
    grad.addColorStop(0.62, '#db1616');
    grad.addColorStop(0.86, '#f4411e');
    grad.addColorStop(1.0, '#ff9842');
    ctx.fillStyle = grad;
    ctx.fillRect(gx, 10, gw, h - 20);

    const hGrad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
    hGrad.addColorStop(0.0, 'rgba(0,0,0,0.48)');
    hGrad.addColorStop(0.42, 'rgba(255,205,165,0.24)');
    hGrad.addColorStop(0.55, 'rgba(255,235,205,0.34)');
    hGrad.addColorStop(1.0, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(gx, 10, gw, h - 20);
  }

  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = '#14151b';
    ctx.fillRect(0, y, w, 8);
    ctx.fillStyle = 'rgba(255, 175, 130, 0.20)';
    ctx.fillRect(0, y + 8, w, 2);
  }

  return finalizeTexture(THREE, canvas);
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
 * Ned Kahn Prismatic Suns-Orange Kinetic Aluminum-Flap Skin + Height Normal Map
 * (Photo-Accurate Mortgage Matchup Center — 201 E Jefferson St!)
 */
function makeArenaPrismaticSkinMaps(THREE, pbr) {
  const w = 1024;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const hCanvas = createCanvas(w, h);
  const hCtx = hCanvas.getContext('2d');
  const rng = createRng(912);

  ctx.fillStyle = '#242934';
  ctx.fillRect(0, 0, w, h);
  hCtx.fillStyle = '#242424';
  hCtx.fillRect(0, 0, w, h);

  const tileW = 24;
  const tileH = 22;
  for (let y = 32; y < h - 36; y += tileH) {
    for (let x = 0; x < w; x += tileW) {
      const wave = Math.sin(x * 0.016 + y * 0.025) * 0.5 + 0.5;
      const shimmer = rng() * 0.35 + wave * 0.65;
      if (shimmer > 0.72) {
        ctx.fillStyle = '#ffb44a';
      } else if (shimmer > 0.44) {
        ctx.fillStyle = '#f26522';
      } else if (shimmer > 0.22) {
        ctx.fillStyle = '#c44a1c';
      } else {
        ctx.fillStyle = '#505a6c';
      }
      ctx.fillRect(x + 2, y + 2, tileW - 4, tileH - 5);
      ctx.fillStyle = 'rgba(255,244,216,0.26)';
      ctx.fillRect(x + 2, y + 2, tileW - 4, 3);

      const flapH = Math.round(96 + shimmer * 145);
      hCtx.fillStyle = `rgb(${flapH},${flapH},${flapH})`;
      hCtx.fillRect(x + 2, y + 2, tileW - 4, tileH - 5);
    }
  }

  ctx.fillStyle = '#2b3342';
  ctx.fillRect(0, 0, w, 32);
  ctx.fillRect(0, h - 36, w, 36);
  ctx.fillStyle = 'rgba(255, 200, 120, 0.42)';
  ctx.fillRect(0, h * 0.48, w, 10);

  const map = finalizeTexture(THREE, canvas, { repeatX: 4, repeatY: 1 });
  const normalMap = pbr?.heightCanvasToNormalTexture
    ? pbr.heightCanvasToNormalTexture(hCanvas, 2.8, { repeat: [4, 1] })
    : null;
  return { map, normalMap };
}

/**
 * Open-Air F-150 Surface Parking Lot Texture (Zero-Clip via drawFittedText — ZERO arrow overlap!)
 */
function makeSurfaceLotTexture(THREE, {
  label = 'FREE OPEN-AIR F-150 LOT',
  accent = '#2EE6A0',
  meshWidth = 32.0,
  meshHeight = 12.6
} = {}) {
  const fitted = fitCanvasAspect(meshWidth, meshHeight, { targetLong: 1536, maxDim: 2048, minDim: 512 });
  const w = fitted.width;
  const h = fitted.height;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#28272b';
  ctx.fillRect(0, 0, w, h);
  const rng = createRng(771);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.032)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rng() * w, rng() * h, 4, 4);
  }

  const marginX = Math.round(w * 0.035);
  const marginY = Math.round(h * 0.045);
  ctx.strokeStyle = 'rgba(238, 228, 208, 0.58)';
  ctx.lineWidth = Math.max(5, Math.round(h * 0.011));
  ctx.strokeRect(marginX * 0.5, marginY * 0.5, w - marginX, h - marginY);

  // Crisp double rows of parking stalls (top & bottom)
  ctx.strokeStyle = 'rgba(248, 244, 234, 0.85)';
  ctx.lineWidth = Math.max(5, Math.round(h * 0.010));
  const stallCount = 10;
  const stallAreaW = w - marginX * 2;
  const stallW = stallAreaW / stallCount;
  const stallD = Math.round(h * 0.27);
  for (let i = 0; i <= stallCount; i++) {
    const x = marginX + i * stallW;
    ctx.beginPath(); ctx.moveTo(x, marginY); ctx.lineTo(x, marginY + stallD); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, h - marginY); ctx.lineTo(x, h - marginY - stallD); ctx.stroke();
  }

  // Highlighted oversized F-150 XL reserved double-bay with strict drawFittedText
  const bayX = marginX;
  const bayY = marginY + 2;
  const bayW = stallW * 2;
  const bayH = stallD - 4;
  ctx.fillStyle = 'rgba(46, 230, 160, 0.16)';
  ctx.fillRect(bayX, bayY, bayW, bayH);
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(5, Math.round(h * 0.011));
  ctx.strokeRect(bayX + 2, bayY + 2, bayW - 4, bayH - 4);

  drawFittedText(ctx, 'F-150 XL', bayX + bayW * 0.5, bayY + bayH * 0.36, bayW * 0.84, Math.round(bayH * 0.30), {
    color: accent,
    weight: '800',
    fontFamily: '"Space Grotesk", sans-serif'
  });
  drawFittedText(ctx, 'OPEN AIR · FREE', bayX + bayW * 0.5, bayY + bayH * 0.72, bayW * 0.84, Math.round(bayH * 0.19), {
    color: accent,
    weight: '700',
    fontFamily: '"JetBrains Mono", monospace'
  });

  // Directional gold lane arrows placed cleanly near left & right margins (NEVER overlapping center label!)
  const arrowLeftX = Math.round(w * 0.11);
  const arrowRightX = Math.round(w * 0.89);
  const arrowScale = Math.max(0.8, h / 512);
  ctx.fillStyle = 'rgba(229, 154, 60, 0.82)';
  for (const ax of [arrowLeftX, arrowRightX]) {
    ctx.beginPath();
    ctx.moveTo(ax - 30 * arrowScale, h * 0.5 - 9 * arrowScale);
    ctx.lineTo(ax + 8 * arrowScale, h * 0.5 - 9 * arrowScale);
    ctx.lineTo(ax + 8 * arrowScale, h * 0.5 - 22 * arrowScale);
    ctx.lineTo(ax + 38 * arrowScale, h * 0.5);
    ctx.lineTo(ax + 8 * arrowScale, h * 0.5 + 22 * arrowScale);
    ctx.lineTo(ax + 8 * arrowScale, h * 0.5 + 9 * arrowScale);
    ctx.lineTo(ax - 30 * arrowScale, h * 0.5 + 9 * arrowScale);
    ctx.closePath();
    ctx.fill();
  }

  // Center lane stencil strictly bounded between arrows (guaranteed ZERO overlap!)
  const labelMaxW = (arrowRightX - arrowLeftX) - 120 * arrowScale;
  drawFittedText(ctx, label, w * 0.5, h * 0.5, labelMaxW, Math.round(h * 0.085), {
    color: 'rgba(250, 245, 234, 0.92)',
    weight: '800',
    fontFamily: '"Space Grotesk", sans-serif'
  });

  return finalizeTexture(THREE, canvas);
}

/**
 * Fallback Shimmering Turquoise Pool Caustics Texture (only used if GLSL atmosphere-water is unavailable)
 */
function makePoolFallbackTexture(THREE) {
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

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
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
 * Creates a realistic GLSL Gerstner wave + underwater caustics + Fresnel water surface
 * via ./atmosphere-water.js (with a clean animated fallback in bare headless Node mode).
 */
function createWaterSurface(THREE, width, depth, {
  style = 'pool',
  isHotTub = false,
  circular = isHotTub,
  name = 'PoolWater',
  waterFactory = null,
  animHooks = null
} = {}) {
  const factory = waterFactory || importedCreateRealisticWater;
  if (typeof factory === 'function') {
    try {
      // Standalone export: createRealisticWater(THREE, width, depth, style = 'river', options = {}) -> length === 3
      // Bound atmo method: atmo.createRealisticWater(width, depth, style = 'river', options = {}) -> length === 2
      const waterOpts = { isHotTub, circular, name };
      const useStandaloneSig = factory === importedCreateRealisticWater || factory.length >= 3;
      const mesh = useStandaloneSig
        ? factory(THREE, width, depth, style, waterOpts)
        : factory(width, depth, style, waterOpts);
      if (mesh && mesh.isObject3D) {
        if (animHooks) {
          animHooks.glslWaters.push(mesh);
        }
        return mesh;
      }
    } catch (_err) {
      // Fall through cleanly to fallback pool water
    }
  }

  // Headless / no-shader graceful fallback (pre-rotated -PI/2 to match createRealisticWater!)
  const poolTex = makePoolFallbackTexture(THREE);
  const mat = new THREE.MeshStandardMaterial({
    map: poolTex,
    emissiveMap: poolTex,
    emissive: new THREE.Color(0x1ee5eb),
    emissiveIntensity: 0.68,
    roughness: 0.10,
    metalness: 0.28
  });
  const geo = circular
    ? new THREE.CircleGeometry(Math.min(width, depth) * 0.5, 24)
    : new THREE.PlaneGeometry(width, depth);
  geo.rotateX(-Math.PI * 0.5);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  if (animHooks) {
    animHooks.fallbackPoolWaters.push({ tex: poolTex, mat, mesh });
  }
  return mesh;
}

/**
 * Holographic Orbital Banner Texture for Fuentes Rally III "LOCATION CLASSIFIED" Ring (Zero-Clip)
 */
function makeHologramRingTexture(THREE, {
  text = '●  LOCATION CLASSIFIED  ●  DROPS 24–72 HRS PRIOR  ●  PHOENIX, AZ  ●',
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

  drawFittedText(ctx, text, w * 0.5, h * 0.52, w * 0.88, 52, {
    fontFamily: '"JetBrains Mono", monospace',
    weight: '800',
    color: '#f4f4f2',
    shadowColor: color,
    shadowBlur: 18,
    letterSpacing: 3
  });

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
 * Phoenix Boulevard Asphalt Texture (paired with pbr.asphaltRoad normal/roughness/AO!)
 */
function makeBoulevardRoadTexture(THREE, { stealth = false, lightRail = false } = {}) {
  const w = 512;
  const h = 1024;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = stealth ? '#18171c' : '#29282c';
  ctx.fillRect(0, 0, w, h);

  const rng = createRng(stealth ? 419 : lightRail ? 433 : 404);
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.036)' : 'rgba(0,0,0,0.085)';
    ctx.fillRect(rng() * w, rng() * h, 4, 4);
  }

  // Subtle tire-wear wheel tracks
  ctx.fillStyle = 'rgba(10, 10, 12, 0.22)';
  ctx.fillRect(w * 0.18, 0, w * 0.14, h);
  ctx.fillRect(w * 0.68, 0, w * 0.14, h);

  // Crisp edge stripes
  ctx.fillStyle = stealth ? 'rgba(203, 20, 20, 0.88)' : 'rgba(246, 242, 234, 0.88)';
  ctx.fillRect(24, 0, 14, h);
  ctx.fillRect(w - 38, 0, 14, h);

  if (lightRail) {
    // Authentic Valley Metro Light Rail embedded center concrete trackway + gleaming twin steel rails
    ctx.fillStyle = '#403f45';
    ctx.fillRect(w * 0.5 - 64, 0, 128, h);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < h; y += 64) {
      ctx.fillRect(w * 0.5 - 62, y, 124, 3);
    }
    ctx.fillStyle = '#cfd8e2';
    ctx.fillRect(w * 0.5 - 44, 0, 10, h);
    ctx.fillRect(w * 0.5 - 12, 0, 10, h);
    ctx.fillRect(w * 0.5 + 12, 0, 10, h);
    ctx.fillRect(w * 0.5 + 44, 0, 10, h);
    ctx.fillStyle = '#e8ae4c';
    ctx.fillRect(w * 0.5 - 72, 0, 8, h);
    ctx.fillRect(w * 0.5 + 64, 0, 8, h);
  } else {
    ctx.fillStyle = stealth ? '#ff6a38' : '#e8ae4c';
    for (let y = 44; y < h; y += 256) {
      ctx.fillRect(w * 0.5 - 10, y, 20, 132);
    }
  }

  const tex = finalizeTexture(THREE, canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Clean Phoenix Street Intersection Texture (crosswalks + Arrival Compass via drawFittedText — ZERO Z-fighting!)
 */
function makeIntersectionTexture(THREE, { compass = false } = {}) {
  const s = 1024;
  const canvas = createCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rng = createRng(compass ? 611 : 601);

  ctx.fillStyle = '#29282c';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.032)' : 'rgba(0,0,0,0.075)';
    ctx.fillRect(rng() * s, rng() * s, 4, 4);
  }

  // Crisp continental zebra crosswalks + stop bars
  ctx.fillStyle = 'rgba(246, 242, 234, 0.84)';
  for (let i = 168; i <= s - 210; i += 88) {
    ctx.fillRect(i, 32, 44, 84);
    ctx.fillRect(i, s - 116, 44, 84);
    ctx.fillRect(32, i, 84, 44);
    ctx.fillRect(s - 116, i, 84, 44);
  }

  if (compass) {
    const cx = s * 0.5;
    const cy = s * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.30, 0, Math.PI * 2);
    ctx.fillStyle = '#2c2623';
    ctx.fill();
    ctx.strokeStyle = '#d16d3c';
    ctx.lineWidth = 18;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.22, 0, Math.PI * 2);
    ctx.strokeStyle = '#e8c48d';
    ctx.lineWidth = 6;
    ctx.stroke();

    const dirOpts = { fontFamily: '"Space Grotesk", sans-serif', weight: '800', color: '#f8f2e6' };
    drawFittedText(ctx, 'N', cx, cy - 232, 72, 54, dirOpts);
    drawFittedText(ctx, 'S', cx, cy + 232, 72, 54, dirOpts);
    drawFittedText(ctx, 'E', cx + 232, cy, 72, 54, dirOpts);
    drawFittedText(ctx, 'W', cx - 232, cy, 72, 54, dirOpts);

    drawFittedText(ctx, 'PHOENIX', cx, cy - 28, 340, 50, {
      fontFamily: '"Space Grotesk", sans-serif',
      weight: '800',
      color: '#faf5eb'
    });
    drawFittedText(ctx, 'CENTRAL & WASH', cx, cy + 32, 340, 32, {
      fontFamily: '"JetBrains Mono", monospace',
      weight: '700',
      color: '#e8a84c'
    });
  }

  return finalizeTexture(THREE, canvas);
}

/**
 * Crisp Asphalt-Painted Street Name Stencil Texture (aspect-matched & zero-clip via drawFittedText!)
 */
function makePaintedStreetLabelTexture(THREE, text, {
  color = 'rgba(248, 244, 232, 0.94)',
  accent = null,
  sub = null,
  meshWidth = 16.0,
  meshHeight = 3.4
} = {}) {
  const fitted = fitCanvasAspect(meshWidth, meshHeight, { targetLong: 1280, maxDim: 1536, minDim: 224 });
  const w = fitted.width;
  const h = fitted.height;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);

  const padX = Math.round(w * 0.025);
  const padY = Math.round(h * 0.08);
  ctx.fillStyle = 'rgba(20, 20, 24, 0.62)';
  ctx.fillRect(padX, padY, w - padX * 2, h - padY * 2);

  if (accent) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(5, Math.round(h * 0.028));
    ctx.strokeRect(padX + 4, padY + 4, w - (padX + 4) * 2, h - (padY + 4) * 2);
  }

  const maxW = w * 0.80;
  if (sub) {
    drawFittedText(ctx, text, w * 0.5, h * 0.39, maxW, Math.round(h * 0.31), {
      fontFamily: '"Space Grotesk", "Inter", sans-serif',
      weight: '800',
      color
    });
    drawFittedText(ctx, sub, w * 0.5, h * 0.74, maxW, Math.round(h * 0.17), {
      fontFamily: '"JetBrains Mono", monospace',
      weight: '700',
      color: accent || '#f0c474'
    });
  } else {
    drawFittedText(ctx, text, w * 0.5, h * 0.52, maxW, Math.round(h * 0.42), {
      fontFamily: '"Space Grotesk", "Inter", sans-serif',
      weight: '800',
      color
    });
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
  const w = 384;
  const h = 240;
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
        ctx.fillRect(14 + c * 28, 14 + r * 26, 8, 8);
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
      const rad = i % 2 === 0 ? 50 : 20;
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
    ctx.fillRect(0, 0, w, 34);
    ctx.fillRect(0, h - 34, w, 34);
    drawFittedText(ctx, 'AMFEST', w * 0.5, h * 0.42, w * 0.80, 50, {
      fontFamily: '"Space Grotesk", sans-serif',
      weight: '800',
      color: '#f8f2e4'
    });
    drawFittedText(ctx, '2026', w * 0.5, h * 0.68, w * 0.60, 38, {
      fontFamily: '"JetBrains Mono", monospace',
      weight: '700',
      color: '#e8b34a'
    });
  }

  return finalizeTexture(THREE, canvas);
}

// ============================================================================
// SINGLE-DRAW-CALL 3D ARCHITECTURAL DEPTH GEOMETRY BUILDERS
// (True recessed bays, mullions, projecting eyebrows, balconies, pilasters,
//  coping caps, mansard tile eaves, & mechanical penthouses at 60 FPS!)
// ============================================================================

/**
 * Merges an array of architectural boxes `{ x, y, z, w, h, d }` into ONE indexed
 * BufferGeometry with world-metric UVs (`uvScale` meters per tile) so PBR normal,
 * roughness, and AO maps stay crisp and unstretched at minimal draw calls!
 */
function mergeBoxListGeometry(THREE, boxes, uvScale = 4.0) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vOff = 0;

  const invScale = 1 / Math.max(0.25, uvScale);

  function pushFace(p0, p1, p2, p3, nx, ny, nz, uLen, vLen) {
    positions.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2]
    );
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    const u = uLen * invScale;
    const v = vLen * invScale;
    uvs.push(0, 0, u, 0, u, v, 0, v);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const hw = b.w * 0.5;
    const hh = b.h * 0.5;
    const hd = b.d * 0.5;
    const x0 = b.x - hw;
    const x1 = b.x + hw;
    const y0 = b.y - hh;
    const y1 = b.y + hh;
    const z0 = b.z - hd;
    const z1 = b.z + hd;

    // +Z front
    pushFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, b.w, b.h);
    // -Z back
    pushFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, b.w, b.h);
    // +X right
    pushFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, b.d, b.h);
    // -X left
    pushFace([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, b.d, b.h);
    // +Y top
    pushFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, b.w, b.d);
    // -Y bottom
    pushFace([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, b.w, b.d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function addMergedBoxesMesh(THREE, parent, boxes, material, {
  uvScale = 4.0,
  castShadow = true,
  receiveShadow = true,
  name = ''
} = {}) {
  if (!boxes.length) return null;
  const geo = mergeBoxListGeometry(THREE, boxes, uvScale);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/**
 * Generates an architectural 3D recessed window bay facade (wall pilasters, spandrels,
 * recessed dark-metal aluminum mullions, deep shadow reveals, projecting sills & sun-shade
 * eyebrows, PLUS recessed physical clearcoatGlass & warm lit room backing!) — ZERO flat boxes!
 */
function buildRecessedFacadeBox(THREE, parent, {
  cx = 0,
  cy = 0,
  cz = 0,
  width = 10,
  height = 8,
  depth = 10,
  floors = 3,
  colsX = 6,
  colsZ = 4,
  wallMat,
  trimMat,
  mullionMat,
  glassMat,
  interiorMat,
  soffitMat = null,
  roofMat = null,
  faces = ['+z', '-z', '+x', '-x'],
  bayDepth = 0.28,
  eyebrowDepth = 0.34,
  sillDepth = 0.18,
  includeSpandrelBands = true,
  includeCoping = true
} = {}) {
  const g = new THREE.Group();
  g.position.set(cx, cy, cz);

  // 1. Recessed interior backing core (set back by bayDepth so every window has genuine 3D reveal!)
  const insetW = Math.max(0.5, width - bayDepth * 2);
  const insetD = Math.max(0.5, depth - bayDepth * 2);
  const coreMats = [
    interiorMat,
    interiorMat,
    roofMat || wallMat,
    soffitMat || wallMat,
    interiorMat,
    interiorMat
  ];
  const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(insetW, height - 0.08, insetD), coreMats);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  g.add(coreMesh);

  // 2. Physical clearcoatGlass skin recessed slightly proud of interior core (behind outer wall grid!)
  const glassInset = bayDepth * 0.45;
  const glassBoxes = [];
  if (faces.includes('+z')) glassBoxes.push({ x: 0, y: 0, z: depth * 0.5 - glassInset, w: width - 0.5, h: height - 0.4, d: 0.05 });
  if (faces.includes('-z')) glassBoxes.push({ x: 0, y: 0, z: -(depth * 0.5 - glassInset), w: width - 0.5, h: height - 0.4, d: 0.05 });
  if (faces.includes('+x')) glassBoxes.push({ x: width * 0.5 - glassInset, y: 0, z: 0, w: 0.05, h: height - 0.4, d: depth - 0.5 });
  if (faces.includes('-x')) glassBoxes.push({ x: -(width * 0.5 - glassInset), y: 0, z: 0, w: 0.05, h: height - 0.4, d: depth - 0.5 });
  addMergedBoxesMesh(THREE, g, glassBoxes, glassMat, { uvScale: 5.0, castShadow: false, receiveShadow: false });

  // 3. Structural 3D exterior wall pilasters, spandrels, mullions, sills & projecting sun-shade eyebrows
  const wallBoxes = [];
  const mullionBoxes = [];
  const trimBoxes = [];

  const floorH = height / floors;
  const spandrelH = Math.max(0.42, floorH * 0.30);
  const halfH = height * 0.5;
  const halfW = width * 0.5;
  const halfD = depth * 0.5;

  // Clean bottom soffit cap slab & top roof cap slab (prevents any interior core bleed on underside!)
  if (soffitMat) {
    const soffitPlate = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.14, depth - 0.06), soffitMat);
    soffitPlate.position.y = -halfH + 0.07;
    soffitPlate.receiveShadow = true;
    g.add(soffitPlate);
  }
  if (includeCoping) {
    trimBoxes.push({ x: 0, y: halfH + 0.08, z: halfD, w: width + 0.24, h: 0.18, d: 0.36 });
    trimBoxes.push({ x: 0, y: halfH + 0.08, z: -halfD, w: width + 0.24, h: 0.18, d: 0.36 });
    trimBoxes.push({ x: halfW, y: halfH + 0.08, z: 0, w: 0.36, h: 0.18, d: depth + 0.24 });
    trimBoxes.push({ x: -halfW, y: halfH + 0.08, z: 0, w: 0.36, h: 0.18, d: depth + 0.24 });
  }

  // Articulated solid corner pilasters on all 4 vertical corners
  const cornerW = Math.max(0.48, bayDepth * 1.9);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      wallBoxes.push({
        x: sx * (halfW - cornerW * 0.42),
        y: 0,
        z: sz * (halfD - cornerW * 0.42),
        w: cornerW,
        h: height,
        d: cornerW
      });
    }
  }

  function populateFace(faceKey) {
    const isZ = faceKey === '+z' || faceKey === '-z';
    const sign = faceKey.startsWith('+') ? 1 : -1;
    const span = isZ ? width : depth;
    const cols = isZ ? colsX : colsZ;
    const bayW = (span - cornerW * 1.4) / cols;
    const pierW = Math.max(0.28, bayW * 0.24);
    const faceOffset = (isZ ? halfD : halfW) - bayDepth * 0.5;
    const outerFace = isZ ? halfD : halfW;

    // Vertical structural wall piers between window bays
    for (let c = 1; c < cols; c++) {
      const along = -span * 0.5 + cornerW * 0.7 + c * bayW;
      wallBoxes.push(isZ
        ? { x: along, y: 0, z: sign * faceOffset, w: pierW, h: height, d: bayDepth + 0.06 }
        : { x: sign * faceOffset, y: 0, z: along, w: bayDepth + 0.06, h: height, d: pierW }
      );
    }

    // Horizontal spandrel bands, recessed aluminum mullions, sills & projecting sun-shade eyebrows per floor
    for (let f = 0; f <= floors; f++) {
      const spY = -halfH + f * floorH;
      const bandH = f === 0 || f === floors ? spandrelH * 0.85 : spandrelH;
      const clampedY = f === 0 ? -halfH + bandH * 0.5 : (f === floors ? halfH - bandH * 0.5 : spY);
      wallBoxes.push(isZ
        ? { x: 0, y: clampedY, z: sign * faceOffset, w: span, h: bandH, d: bayDepth + 0.08 }
        : { x: sign * faceOffset, y: clampedY, z: 0, w: bayDepth + 0.08, h: bandH, d: span }
      );

      if (includeSpandrelBands && f > 0 && f < floors) {
        trimBoxes.push(isZ
          ? { x: 0, y: clampedY, z: sign * (outerFace + 0.06), w: span + 0.14, h: 0.12, d: 0.14 }
          : { x: sign * (outerFace + 0.06), y: clampedY, z: 0, w: 0.14, h: 0.12, d: span + 0.14 }
        );
      }

      if (f < floors) {
        const winBot = -halfH + f * floorH + spandrelH * 0.52;
        const winTop = -halfH + (f + 1) * floorH - spandrelH * 0.52;
        const winH = Math.max(0.6, winTop - winBot);
        const winMidY = (winBot + winTop) * 0.5;

        for (let c = 0; c < cols; c++) {
          const bayCx = -span * 0.5 + cornerW * 0.7 + (c + 0.5) * bayW;
          const clearW = Math.max(0.45, bayW - pierW);
          const mulPos = outerFace - bayDepth * 0.34;

          // Recessed vertical center mullion + horizontal transom bar + perimeter frame
          mullionBoxes.push(isZ
            ? { x: bayCx, y: winMidY, z: sign * mulPos, w: 0.07, h: winH, d: 0.10 }
            : { x: sign * mulPos, y: winMidY, z: bayCx, w: 0.10, h: winH, d: 0.07 }
          );
          mullionBoxes.push(isZ
            ? { x: bayCx, y: winBot + winH * 0.68, z: sign * mulPos, w: clearW, h: 0.06, d: 0.10 }
            : { x: sign * mulPos, y: winBot + winH * 0.68, z: bayCx, w: 0.10, h: 0.06, d: clearW }
          );
          // Top & bottom recessed window frame rails
          mullionBoxes.push(isZ
            ? { x: bayCx, y: winTop - 0.04, z: sign * mulPos, w: clearW, h: 0.08, d: 0.12 }
            : { x: sign * mulPos, y: winTop - 0.04, z: bayCx, w: 0.12, h: 0.08, d: clearW }
          );
          mullionBoxes.push(isZ
            ? { x: bayCx, y: winBot + 0.04, z: sign * mulPos, w: clearW, h: 0.08, d: 0.12 }
            : { x: sign * mulPos, y: winBot + 0.04, z: bayCx, w: 0.12, h: 0.08, d: clearW }
          );

          // Projecting window sill
          if (sillDepth > 0) {
            trimBoxes.push(isZ
              ? { x: bayCx, y: winBot - 0.03, z: sign * (outerFace + sillDepth * 0.45), w: clearW + 0.16, h: 0.09, d: sillDepth }
              : { x: sign * (outerFace + sillDepth * 0.45), y: winBot - 0.03, z: bayCx, w: sillDepth, h: 0.09, d: clearW + 0.16 }
            );
          }

          // Projecting architectural sun-shade eyebrow fin (casts real desert shadows!)
          if (eyebrowDepth > 0) {
            trimBoxes.push(isZ
              ? { x: bayCx, y: winTop + 0.05, z: sign * (outerFace + eyebrowDepth * 0.48), w: clearW + 0.20, h: 0.09, d: eyebrowDepth }
              : { x: sign * (outerFace + eyebrowDepth * 0.48), y: winTop + 0.05, z: bayCx, w: eyebrowDepth, h: 0.09, d: clearW + 0.20 }
            );
          }
        }
      }
    }
  }

  for (let i = 0; i < faces.length; i++) {
    populateFace(faces[i]);
  }

  addMergedBoxesMesh(THREE, g, wallBoxes, wallMat, { uvScale: 4.5, castShadow: true, receiveShadow: true });
  addMergedBoxesMesh(THREE, g, mullionBoxes, mullionMat, { uvScale: 2.0, castShadow: false, receiveShadow: true });
  addMergedBoxesMesh(THREE, g, trimBoxes, trimMat, { uvScale: 3.0, castShadow: true, receiveShadow: true });

  parent.add(g);
  return g;
}

/**
 * Adds a realistic rooftop mechanical penthouse screen wall + louvered units + parapet coping
 * so NO building roof looks like a flat untextured rectangle from elevated or driving cameras!
 */
function buildRooftopPenthouse(THREE, parent, {
  cx = 0,
  baseY = 12,
  cz = 0,
  width = 8,
  depth = 6,
  height = 1.85,
  wallMat,
  metalMat,
  copingMat = wallMat
} = {}) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);

  const screenBoxes = [
    // Perimeter screen walls
    { x: 0, y: height * 0.5, z: depth * 0.5 - 0.14, w: width, h: height, d: 0.28 },
    { x: 0, y: height * 0.5, z: -(depth * 0.5 - 0.14), w: width, h: height, d: 0.28 },
    { x: width * 0.5 - 0.14, y: height * 0.5, z: 0, w: 0.28, h: height, d: depth - 0.56 },
    { x: -(width * 0.5 - 0.14), y: height * 0.5, z: 0, w: 0.28, h: height, d: depth - 0.56 }
  ];
  addMergedBoxesMesh(THREE, g, screenBoxes, wallMat, { uvScale: 3.5, castShadow: true, receiveShadow: true });

  const metalBoxes = [
    // Parapet coping cap around penthouse
    { x: 0, y: height + 0.08, z: depth * 0.5 - 0.14, w: width + 0.18, h: 0.14, d: 0.36 },
    { x: 0, y: height + 0.08, z: -(depth * 0.5 - 0.14), w: width + 0.18, h: 0.14, d: 0.36 },
    { x: width * 0.5 - 0.14, y: height + 0.08, z: 0, w: 0.36, h: 0.14, d: depth + 0.18 },
    { x: -(width * 0.5 - 0.14), y: height + 0.08, z: 0, w: 0.36, h: 0.14, d: depth + 0.18 },
    // Recessed twin HVAC chiller units & ductwork inside screen
    { x: -width * 0.22, y: height * 0.48, z: 0, w: width * 0.34, h: height * 0.88, d: depth * 0.58 },
    { x: width * 0.22, y: height * 0.42, z: 0, w: width * 0.30, h: height * 0.78, d: depth * 0.52 }
  ];
  // Horizontal acoustic louver slats on front & back of screen
  const louverCount = 3;
  for (let i = 0; i < louverCount; i++) {
    const ly = height * (0.28 + i * 0.24);
    metalBoxes.push({ x: 0, y: ly, z: depth * 0.5 + 0.04, w: width * 0.82, h: 0.10, d: 0.10 });
    metalBoxes.push({ x: 0, y: ly, z: -(depth * 0.5 + 0.04), w: width * 0.82, h: 0.10, d: 0.10 });
  }
  addMergedBoxesMesh(THREE, g, metalBoxes, metalMat, { uvScale: 2.5, castShadow: true, receiveShadow: true });

  // Penthouse roof lid
  const lid = new THREE.Mesh(new THREE.BoxGeometry(width - 0.4, 0.16, depth - 0.4), copingMat);
  lid.position.y = height - 0.18;
  g.add(lid);

  parent.add(g);
  return g;
}

/**
 * Builds a pitched Spanish terracotta mansard eave skirt + exposed timber rafter tails
 * (Sonesta Select Camelback — replaces boxy flat terracotta bricks with real pitched eaves!).
 */
function buildMansardTileRoof(THREE, parent, {
  cx = 0,
  baseY = 11.4,
  cz = 0,
  width = 32.0,
  depth = 9.6,
  eaveH = 1.25,
  overhang = 0.75,
  tileMat,
  timberMat,
  stuccoMat
} = {}) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);

  // Sloped 4-sided mansard tile planes using a truncated pyramid (CylinderGeometry with 4 radial segments)
  const topW = width + 0.1;
  const botW = width + overhang * 2;
  const topD = depth + 0.1;
  const botD = depth + overhang * 2;

  const slopeH = Math.hypot(eaveH, overhang);
  const tilt = Math.atan2(overhang, eaveH);

  // Front (+Z) & Back (-Z) sloped terracotta tile eaves
  for (const sz of [1, -1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(botW, slopeH, 0.18), tileMat);
    panel.position.set(0, eaveH * 0.5, sz * (depth * 0.5 + overhang * 0.5));
    panel.rotation.x = sz * -tilt;
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);
  }
  // East (+X) & West (-X) sloped terracotta tile eaves
  for (const sx of [1, -1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.18, slopeH, botD), tileMat);
    panel.position.set(sx * (width * 0.5 + overhang * 0.5), eaveH * 0.5, 0);
    panel.rotation.z = sx * tilt;
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);
  }

  // Flat inner roof deck + stucco parapet wall with beveled stone cap
  const deck = new THREE.Mesh(new THREE.BoxGeometry(topW, 0.36, topD), stuccoMat);
  deck.position.y = eaveH - 0.16;
  g.add(deck);

  // Exposed dark desert-cedar rafter tails projecting under front & back eaves
  const rafters = [];
  const stepX = 1.65;
  for (let rx = -width * 0.5 + 0.8; rx <= width * 0.5 - 0.8; rx += stepX) {
    rafters.push({ x: rx, y: -0.06, z: depth * 0.5 + overhang * 0.52, w: 0.14, h: 0.18, d: overhang + 0.16 });
    rafters.push({ x: rx, y: -0.06, z: -(depth * 0.5 + overhang * 0.52), w: 0.14, h: 0.18, d: overhang + 0.16 });
  }
  const stepZ = 1.65;
  for (let rz = -depth * 0.5 + 0.8; rz <= depth * 0.5 - 0.8; rz += stepZ) {
    rafters.push({ x: width * 0.5 + overhang * 0.52, y: -0.06, z: rz, w: overhang + 0.16, h: 0.18, d: 0.14 });
    rafters.push({ x: -(width * 0.5 + overhang * 0.52), y: -0.06, z: rz, w: overhang + 0.16, h: 0.18, d: 0.14 });
  }
  addMergedBoxesMesh(THREE, g, rafters, timberMat, { uvScale: 2.0, castShadow: false, receiveShadow: true });

  parent.add(g);
  return g;
}

// ============================================================================
// SHARED ARCHITECTURAL SIGN, FURNITURE, LIGHT RAIL & PROP HELPERS
// (STRICT >= 0.06 CLEARANCE — ZERO Z-FIGHTING, ZERO BLOCKING COLLIDERS!)
// ============================================================================

function createSignMesh(THREE, width, height, texture, {
  frameColor = 0x1e2028,
  emissiveIntensity = 0.90,
  depth = 0.30,
  doubleSided = false
} = {}) {
  const g = new THREE.Group();
  const housingMat = new THREE.MeshStandardMaterial({
    color: frameColor,
    roughness: 0.36,
    metalness: 0.76
  });
  // Main anodized aluminum cabinet body + top/bottom beveled lip flanges (merged into 1 housing draw call!)
  const lipH = 0.07;
  const lipY = (height + 0.26) * 0.5 + lipH * 0.35;
  const housing = new THREE.Mesh(
    mergeBoxListGeometry(THREE, [
      { x: 0, y: 0, z: 0, w: width + 0.26, h: height + 0.26, d: depth },
      { x: 0, y: lipY, z: 0, w: width + 0.34, h: lipH, d: depth + 0.10 },
      { x: 0, y: -lipY, z: 0, w: width + 0.34, h: lipH, d: depth + 0.10 }
    ], 2.0),
    housingMat
  );
  housing.castShadow = true;
  g.add(housing);

  const faceMat = new THREE.MeshStandardMaterial({
    map: texture,
    emissiveMap: texture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness: 0.26,
    metalness: 0.10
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
 * Single-draw-call merged 12-frond sculpted Phoenix Date Palm Crown BufferGeometry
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

  const frondCount = 12;
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.14;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const tier = i % 3;
    const fLen = (2.7 + tier * 0.42) * scale;
    const halfW = 0.30 * scale;
    const midY = (0.45 + tier * 0.36) * scale;
    const tipY = (-0.52 + tier * 0.30) * scale;
    const midR = fLen * 0.54;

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
    new THREE.CylinderGeometry(0.19 * scale, 0.35 * scale, h, 8),
    shared.palmTrunkMat
  );
  trunk.position.set(lean * h * 0.25, h * 0.5, 0);
  trunk.rotation.z = -lean * 0.45;
  trunk.castShadow = true;
  g.add(trunk);

  // Subtle fibrous petiole skirt collar directly beneath crown
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32 * scale, 0.22 * scale, 0.72 * scale, 8),
    shared.palmSkirtMat
  );
  skirt.position.set(lean * h * 0.45, h * 0.93, 0);
  g.add(skirt);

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

/**
 * Sculpted Agave Rosette BufferGeometry for Downtown Desert Planters (ZERO low-poly blobs!)
 */
function buildAgaveRosetteGeometry(THREE, scale = 1.0) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vOff = 0;

  function addLeaf(angle, elev, len, width) {
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const ce = Math.cos(elev);
    const se = Math.sin(elev);

    const midR = len * 0.52;
    const p0 = [-width * 0.35 * sa, 0.02, width * 0.35 * ca];
    const p1 = [width * 0.35 * sa, 0.02, -width * 0.35 * ca];
    const p2 = [ca * midR * ce + width * 0.5 * sa, se * midR + 0.08 * scale, sa * midR * ce - width * 0.5 * ca];
    const p3 = [ca * midR * ce - width * 0.5 * sa, se * midR + 0.08 * scale, sa * midR * ce + width * 0.5 * ca];
    const tip = [ca * len * ce, se * len * 0.82, sa * len * ce];

    positions.push(...p0, ...p1, ...p2, ...p3, ...tip);
    normals.push(0, 1, 0, 0, 1, 0, ca * 0.3, 0.9, sa * 0.3, ca * 0.3, 0.9, sa * 0.3, ca * 0.5, 0.85, sa * 0.5);
    uvs.push(0, 0, 1, 0, 1, 0.5, 0, 0.5, 0.5, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3, vOff + 3, vOff + 2, vOff + 4);
    vOff += 5;
  }

  for (let i = 0; i < 10; i++) {
    addLeaf((i / 10) * Math.PI * 2, 0.32, 0.62 * scale, 0.16 * scale);
  }
  for (let i = 0; i < 7; i++) {
    addLeaf((i / 7) * Math.PI * 2 + 0.3, 0.78, 0.50 * scale, 0.13 * scale);
  }
  for (let i = 0; i < 4; i++) {
    addLeaf((i / 4) * Math.PI * 2 + 0.5, 1.24, 0.36 * scale, 0.10 * scale);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Sleek Downtown Modern Slatted Timber & Anodized Steel Bench (only 2 draw calls per bench!)
 */
function createModernBench(THREE, shared) {
  const g = new THREE.Group();
  const steel = new THREE.Mesh(shared.benchSteelGeo, shared.darkSteelMat);
  steel.castShadow = true;
  g.add(steel);
  const wood = new THREE.Mesh(shared.benchWoodGeo, shared.timberMat);
  wood.castShadow = true;
  wood.receiveShadow = true;
  g.add(wood);
  return g;
}

/**
 * Sleek Downtown Modern Dual Trash & Recycling Bin Pair
 */
function createTrashBinPair(THREE, shared) {
  const g = new THREE.Group();
  const configs = [
    { x: -0.34, bandMat: shared.darkSteelMat },
    { x: 0.34, bandMat: shared.recycleAccentMat }
  ];
  for (const cfg of configs) {
    const body = new THREE.Mesh(shared.binBodyGeo, shared.brushedSteelMat);
    body.position.set(cfg.x, 0.44, 0);
    body.castShadow = true;
    g.add(body);
    const hood = new THREE.Mesh(shared.binHoodGeo, shared.darkSteelMat);
    hood.position.set(cfg.x, 0.94, 0);
    g.add(hood);
    const band = new THREE.Mesh(shared.binBandGeo, cfg.bandMat);
    band.position.set(cfg.x, 0.72, 0);
    g.add(band);
  }
  return g;
}

/**
 * Architectural Concrete Desert Planter with Decomposed Granite & Sculpted Agave Rosettes
 */
function createDesertPlanter(THREE, shared, { width = 2.4, depth = 1.05 } = {}) {
  const g = new THREE.Group();
  const trough = new THREE.Mesh(new THREE.BoxGeometry(width, 0.62, depth), shared.concreteCurbMat);
  trough.position.y = 0.31;
  trough.castShadow = true;
  trough.receiveShadow = true;
  g.add(trough);

  const rim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.10, 0.09, depth + 0.10), shared.concreteCurbMat);
  rim.position.y = 0.64;
  g.add(rim);

  const gravel = new THREE.Mesh(new THREE.BoxGeometry(width - 0.18, 0.08, depth - 0.18), shared.desertGravelMat);
  gravel.position.y = 0.63;
  g.add(gravel);

  const count = width > 1.8 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const ax = count === 1 ? 0 : (i === 0 ? -width * 0.24 : width * 0.24);
    const agave = new THREE.Mesh(shared.agaveGeo, shared.agaveMat);
    agave.position.set(ax, 0.67, 0);
    agave.rotation.y = i * 1.4;
    g.add(agave);
  }
  return g;
}

/**
 * Upgraded Multi-Part Parked Sedan/SUV (clearcoat body + recessed cabin glass + alloy wheels)
 */
function createParkedCar(THREE, colorHex = 0x5a6470, shared = null) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.26,
    metalness: 0.55,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12
  });
  const glassMat = shared?.clearcoatGlassDark || new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.10, metalness: 0.88 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18191d, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc8d0da, roughness: 0.25, metalness: 0.90 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.64, 4.42), bodyMat);
  chassis.position.y = 0.56;
  chassis.castShadow = true;
  g.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.58, 2.24), glassMat);
  cabin.position.set(0, 1.13, -0.14);
  g.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.08, 1.82), bodyMat);
  roof.position.set(0, 1.44, -0.18);
  g.add(roof);

  // Subtle headlights & taillights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xc81c1c });
  for (const lx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.06), hlMat);
    hl.position.set(lx, 0.64, 2.22);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), tlMat);
    tl.position.set(lx, 0.64, -2.22);
    g.add(tl);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.26, 10);
  rimGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.86, 1.32], [0.86, 1.32], [-0.86, -1.32], [0.86, -1.32]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.32, wz);
    g.add(w);
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.position.set(wx, 0.32, wz);
    g.add(r);
  }
  return g;
}

function createWavingFlag(THREE, texture, { poleHeight = 11.4, flagW = 3.2, flagH = 1.95, plinthMat = null } = {}) {
  const g = new THREE.Group();

  if (plinthMat) {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.52, 8), plinthMat);
    plinth.position.y = 0.26;
    plinth.castShadow = true;
    g.add(plinth);
  }

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.11, poleHeight, 10),
    new THREE.MeshStandardMaterial({ color: 0xd8dde4, roughness: 0.22, metalness: 0.90 })
  );
  pole.position.y = poleHeight * 0.5;
  pole.castShadow = true;
  g.add(pole);

  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xe2b254, roughness: 0.22, metalness: 0.92 })
  );
  finial.position.y = poleHeight + 0.10;
  g.add(finial);

  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 10, 4);
  flagGeo.translate(flagW * 0.5 + 0.08, 0, 0);
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.65, side: THREE.DoubleSide })
  );
  flagMesh.position.y = poleHeight - flagH * 0.55;
  flagMesh.castShadow = false;
  g.add(flagMesh);

  return { group: g, flagMesh, flagGeo, flagW };
}

/**
 * Upgraded Architectural Downtown Phoenix Streetlamp (cast pedestal + tapered pole + cobra-head LED luminaire)
 */
function createStreetLamp(THREE, shared, height = 6.4) {
  const g = new THREE.Group();

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.72, 8), shared.lampPoleMat);
  base.position.y = 0.36;
  g.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.135, height, 8), shared.lampPoleMat);
  pole.position.y = height * 0.5;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.09, 0.10), shared.lampPoleMat);
  arm.position.set(0.56, height - 0.10, 0);
  arm.rotation.z = 0.08;
  g.add(arm);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.11, 0.24), shared.lampPoleMat);
  housing.position.set(1.12, height - 0.02, 0);
  g.add(housing);

  const lens = new THREE.Mesh(shared.lampLensGeo, shared.lampBulbMat);
  lens.position.set(1.12, height - 0.10, 0);
  g.add(lens);

  return g;
}

/**
 * Upgraded Zero-Clip Downtown Street-Corner Blade Sign Post (1024px+ via sign-factory.js!)
 */
function createStreetSignPost(THREE, shared, labelA, labelB) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.45, 8), shared.lampPoleMat);
  base.position.y = 0.22;
  g.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.10, 4.95, 8), shared.lampPoleMat);
  pole.position.y = 2.48;
  g.add(pole);

  const bladeW = 3.2;
  const bladeH = 0.70;
  const bladeCache = shared && (shared._streetBladeTexCache || (shared._streetBladeTexCache = new Map()));
  const getBladeTex = (label) => {
    if (bladeCache && bladeCache.has(label)) return bladeCache.get(label);
    const tex = makeArchSignTexture(THREE, bladeW, bladeH, {
      bg: '#0c5234',
      bg2: '#083a24',
      border: '#eef7f1',
      bezelColor: '#093421',
      bezelWidth: 16,
      cornerHardware: false,
      paddingX: 0.10,
      lines: [{ text: label, color: '#ffffff', weight: '800' }]
    });
    if (bladeCache) bladeCache.set(label, tex);
    return tex;
  };
  const texA = getBladeTex(labelA);
  const bladeA = createSignMesh(THREE, bladeW, bladeH, texA, {
    frameColor: 0x0b3a25,
    emissiveIntensity: 0.68,
    depth: 0.09,
    doubleSided: true
  });
  bladeA.position.set(0, 4.90, 0);
  g.add(bladeA);

  if (labelB) {
    const texB = getBladeTex(labelB);
    const bladeB = createSignMesh(THREE, bladeW, bladeH, texB, {
      frameColor: 0x0b3a25,
      emissiveIntensity: 0.68,
      depth: 0.09,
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
  const pbr = shared.pbr;

  // Porous Civic Transit Plaza Pad (stops cleanly behind the flush W Polk St ramp bay!)
  const plazaPad = new THREE.Mesh(
    new THREE.BoxGeometry(33.5, 0.24, 17.6),
    pbr.createTiledVariant('concreteCurb', 6, 3, { color: ARCH_PALETTE.csPlazaStone, roughness: 0.80 })
  );
  plazaPad.position.set(0, 0.12, -7.2);
  plazaPad.receiveShadow = true;
  g.add(plazaPad);

  const crispWhiteMat = pbr.createTiledVariant('concreteCurb', 2, 2, {
    color: ARCH_PALETTE.csCrispWhite,
    roughness: 0.44,
    metalness: 0.06,
    normalScale: 0.55
  });
  const warmWhiteMat = pbr.createTiledVariant('concreteCurb', 2, 2, {
    color: ARCH_PALETTE.csWarmWhite,
    roughness: 0.50,
    metalness: 0.05,
    normalScale: 0.65
  });
  const garageConcreteMat = pbr.createTiledVariant('concreteGarage', 2, 1, {
    color: 0xd8d3c9,
    roughness: 0.68
  });
  const darkMullionMat = pbr.get('brushedSteel', {
    color: 0x222933,
    roughness: 0.34,
    metalness: 0.86
  });
  const curtainGlassMat = pbr.get('clearcoatGlass', {
    color: 0x5c94b8,
    opacity: 0.52,
    roughness: 0.06,
    metalness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.75
  });
  const balconyGlassMat = pbr.get('clearcoatGlass', {
    color: 0x8cc2dc,
    opacity: 0.42,
    roughness: 0.08,
    clearcoat: 1.0,
    envMapIntensity: 1.5
  });

  // Ground-Level Porous Civic Transit Podium (split cleanly BEHIND & BESIDE the hollow W Polk St ramp bay!)
  const podiumBackTex = makeInteriorBackingTexture(THREE, { cols: 10, rows: 2, litChance: 0.64, seed: 301 });
  const podiumInteriorMat = new THREE.MeshStandardMaterial({
    map: podiumBackTex,
    emissiveMap: podiumBackTex,
    emissive: new THREE.Color(0xffdfa6),
    emissiveIntensity: 0.44,
    roughness: 0.50,
    metalness: 0.10
  });

  // Rear Podium Core: localZ in [-9.4, +1.2] with recessed storefront bays & 3D mullions
  buildRecessedFacadeBox(THREE, g, {
    cx: 0,
    cy: 2.84,
    cz: -4.1,
    width: 28.0,
    height: 5.2,
    depth: 10.6,
    floors: 2,
    colsX: 8,
    colsZ: 3,
    wallMat: crispWhiteMat,
    trimMat: warmWhiteMat,
    mullionMat: darkMullionMat,
    glassMat: curtainGlassMat,
    interiorMat: podiumInteriorMat,
    soffitMat: warmWhiteMat,
    faces: ['-z', '+x', '-x'],
    bayDepth: 0.32,
    eyebrowDepth: 0.28,
    sillDepth: 0.14,
    includeCoping: false
  });

  // Flanking Ground Piers cleanly OUTSIDE |localX| > 8.2 (framing the open 15.6m walkable/drivable ramp bay!)
  for (const sx of [-11.2, 11.2]) {
    buildRecessedFacadeBox(THREE, g, {
      cx: sx,
      cy: 2.84,
      cz: 4.8,
      width: 5.6,
      height: 5.2,
      depth: 7.2,
      floors: 2,
      colsX: 2,
      colsZ: 2,
      wallMat: crispWhiteMat,
      trimMat: warmWhiteMat,
      mullionMat: darkMullionMat,
      glassMat: curtainGlassMat,
      interiorMat: podiumInteriorMat,
      soffitMat: warmWhiteMat,
      faces: sx < 0 ? ['+z', '-x'] : ['+z', '+x'],
      bayDepth: 0.28,
      eyebrowDepth: 0.24,
      sillDepth: 0.12,
      includeCoping: false
    });
  }

  // Elevated Luminous White Structural Transfer Slab spanning cleanly ABOVE the ground bay (y = 5.4..6.16)
  const podiumSlab = new THREE.Mesh(new THREE.BoxGeometry(30.2, 0.76, 18.0), crispWhiteMat);
  podiumSlab.position.set(0, 5.78, -0.5);
  podiumSlab.castShadow = true;
  podiumSlab.receiveShadow = true;
  g.add(podiumSlab);

  // Dark anodized drip fascia + subtle under-slab ceiling downlight accents over ramp entry
  const slabFascia = new THREE.Mesh(new THREE.BoxGeometry(30.45, 0.14, 18.25), darkMullionMat);
  slabFascia.position.set(0, 6.18, -0.5);
  g.add(slabFascia);
  const soffitLedMat = new THREE.MeshStandardMaterial({
    color: 0xe6fff5,
    emissive: new THREE.Color(0x9effdc),
    emissiveIntensity: 1.4,
    roughness: 0.2
  });
  for (const lx of [-5.2, 0, 5.2]) {
    const downlight = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 0.24), soffitLedMat);
    downlight.position.set(lx, 5.38, 6.6);
    g.add(downlight);
  }

  // Cantilevered Shaded Civic Transit Plaza Canopy on the South/Central Ave edge (porous outdoor pavilion!)
  const shadeCanopy = new THREE.Mesh(new THREE.BoxGeometry(26.4, 0.36, 5.2), crispWhiteMat);
  shadeCanopy.position.set(0, 4.65, -12.0);
  shadeCanopy.castShadow = true;
  shadeCanopy.receiveShadow = true;
  g.add(shadeCanopy);
  const canopyFascia = new THREE.Mesh(new THREE.BoxGeometry(26.6, 0.14, 5.35), darkMullionMat);
  canopyFascia.position.set(0, 4.86, -12.0);
  g.add(canopyFascia);
  for (const cx of [-11.4, -3.8, 3.8, 11.4]) {
    const colBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.38, 10), darkMullionMat);
    colBase.position.set(cx, 0.43, -13.8);
    g.add(colBase);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 4.15, 10), crispWhiteMat);
    col.position.set(cx, 2.52, -13.8);
    col.castShadow = true;
    g.add(col);
  }

  // Shared 3D High-Rise Curtain-Wall + Projecting Balconies Builder for The Maeve & ANOVA
  function buildCentralStationTower({ cx, cz, width, depth, height, floorCount, seed, accentHex, crownTitle, crownSub, signW, signH }) {
    const tg = new THREE.Group();
    const baseY = 6.16;
    tg.position.set(cx, baseY, cz);

    // 1. Recessed Warm-Lit Apartment Interior Core (inset 0.34m behind curtain wall!)
    const backTex = makeInteriorBackingTexture(THREE, {
      cols: 7,
      rows: floorCount,
      litChance: 0.44,
      seed
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: backTex,
      emissiveMap: backTex,
      emissive: new THREE.Color(0xffdca0),
      emissiveIntensity: 0.38,
      roughness: 0.52,
      metalness: 0.08
    });
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.68, height - 0.2, depth - 0.68),
      [backMat, backMat, crispWhiteMat, crispWhiteMat, backMat, backMat]
    );
    core.position.y = height * 0.5;
    core.castShadow = true;
    core.receiveShadow = true;
    tg.add(core);

    // 2. Physical Reflective Clearcoat Curtain-Wall Glass Enclosure (inset 0.16m inside mullions!)
    const glassShell = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.30, height - 0.18, depth - 0.30),
      curtainGlassMat
    );
    glassShell.position.y = height * 0.5;
    tg.add(glassShell);

    // 3. True 3D Architectural Concrete Slabs, Projecting Balconies, Chamfered Corner Fins & Mullions
    const concreteBoxes = [];
    const mullionBoxes = [];
    const railGlassBoxes = [];

    const halfW = width * 0.5;
    const halfD = depth * 0.5;
    const tierStep = height / floorCount;

    // Articulated beveled corner concrete pilasters + vertical sun-shade blades
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        concreteBoxes.push({ x: sx * (halfW - 0.08), y: height * 0.5, z: sz * (halfD - 0.08), w: 0.72, h: height + 0.6, d: 0.72 });
        concreteBoxes.push({ x: sx * (halfW + 0.20), y: height * 0.5, z: sz * (halfD - 0.45), w: 0.24, h: height + 0.4, d: 0.32 });
        concreteBoxes.push({ x: sx * (halfW - 0.45), y: height * 0.5, z: sz * (halfD + 0.20), w: 0.32, h: height + 0.4, d: 0.24 });
      }
    }

    // Extruded dark aluminum vertical curtain-wall mullions on all 4 facades
    const baysPerSide = 5;
    for (let i = 1; i < baysPerSide; i++) {
      const t = -0.5 + i / baysPerSide;
      const mx = t * (width - 1.2);
      const mz = t * (depth - 1.2);
      mullionBoxes.push({ x: mx, y: height * 0.5, z: halfD - 0.06, w: 0.11, h: height, d: 0.20 });
      mullionBoxes.push({ x: mx, y: height * 0.5, z: -(halfD - 0.06), w: 0.11, h: height, d: 0.20 });
      mullionBoxes.push({ x: halfW - 0.06, y: height * 0.5, z: mz, w: 0.20, h: height, d: 0.11 });
      mullionBoxes.push({ x: -(halfW - 0.06), y: height * 0.5, z: mz, w: 0.20, h: height, d: 0.11 });
    }

    // Floor-by-floor projecting concrete slab eyebrows + staggered cantilevered balconies w/ glass railings!
    for (let f = 1; f <= floorCount; f++) {
      const fy = f * tierStep;
      const isMajor = f % 2 === 0 || f === floorCount;
      if (isMajor) {
        // Projecting luminous white concrete express floor slab ring (clean solid soffit!)
        concreteBoxes.push({ x: 0, y: fy, z: 0, w: width + 1.05, h: 0.42, d: depth + 1.05 });
      } else {
        // Recessed dark aluminum horizontal spandrel transom between major slabs
        mullionBoxes.push({ x: 0, y: fy, z: halfD - 0.05, w: width - 0.4, h: 0.16, d: 0.18 });
        mullionBoxes.push({ x: 0, y: fy, z: -(halfD - 0.05), w: width - 0.4, h: 0.16, d: 0.18 });
        mullionBoxes.push({ x: halfW - 0.05, y: fy, z: 0, w: 0.18, h: 0.16, d: depth - 0.4 });
        mullionBoxes.push({ x: -(halfW - 0.05), y: fy, z: 0, w: 0.18, h: 0.16, d: depth - 0.4 });
      }

      // Staggered cantilevered balconies on residential floors (real depth + glass guardrails + metal top rail!)
      if (f >= 2 && f < floorCount && f % 2 === 0) {
        const bSide = (f / 2) % 2 === 0 ? 1 : -1;
        const bOffset = bSide * (width * 0.19);
        const bSpan = width * 0.46;
        const bProj = 1.15;
        // Front (+Z) & Back (-Z) projecting balconies
        for (const sz of [1, -1]) {
          const bz = sz * (halfD + bProj * 0.5);
          concreteBoxes.push({ x: bOffset * sz, y: fy, z: bz, w: bSpan, h: 0.34, d: bProj });
          const railZ = sz * (halfD + bProj - 0.06);
          railGlassBoxes.push({ x: bOffset * sz, y: fy + 0.62, z: railZ, w: bSpan - 0.12, h: 0.88, d: 0.06 });
          mullionBoxes.push({ x: bOffset * sz, y: fy + 1.08, z: railZ, w: bSpan, h: 0.07, d: 0.09 });
          // Side return guardrails
          for (const endS of [-1, 1]) {
            const ex = bOffset * sz + endS * (bSpan * 0.5 - 0.04);
            mullionBoxes.push({ x: ex, y: fy + 0.56, z: railZ, w: 0.07, h: 1.06, d: 0.09 });
            railGlassBoxes.push({ x: ex, y: fy + 0.62, z: sz * (halfD + bProj * 0.5), w: 0.05, h: 0.88, d: bProj - 0.10 });
          }
        }
        // East (+X) & West (-X) staggered balconies
        for (const sx of [1, -1]) {
          const bx = sx * (halfW + bProj * 0.5);
          concreteBoxes.push({ x: bx, y: fy, z: -bOffset * sx, w: bProj, h: 0.34, d: bSpan });
          const railX = sx * (halfW + bProj - 0.06);
          railGlassBoxes.push({ x: railX, y: fy + 0.62, z: -bOffset * sx, w: 0.06, h: 0.88, d: bSpan - 0.12 });
          mullionBoxes.push({ x: railX, y: fy + 1.08, z: -bOffset * sx, w: 0.09, h: 0.07, d: bSpan });
        }
      }
    }

    addMergedBoxesMesh(THREE, tg, concreteBoxes, crispWhiteMat, { uvScale: 4.0, castShadow: true, receiveShadow: true });
    addMergedBoxesMesh(THREE, tg, mullionBoxes, darkMullionMat, { uvScale: 2.0, castShadow: false, receiveShadow: true });
    addMergedBoxesMesh(THREE, tg, railGlassBoxes, balconyGlassMat, { uvScale: 3.0, castShadow: false, receiveShadow: false });

    // 4. Rooftop Mechanical Penthouse + Parapet Coping + Bloom-Ready Architectural Crown Halo
    buildRooftopPenthouse(THREE, tg, {
      cx: 0,
      baseY: height + 0.22,
      cz: -0.4,
      width: width * 0.68,
      depth: depth * 0.62,
      height: 2.35,
      wallMat: crispWhiteMat,
      metalMat: darkMullionMat,
      copingMat: warmWhiteMat
    });

    const crownGlow = new THREE.Mesh(
      new THREE.BoxGeometry(width + 1.15, 0.26, depth + 1.15),
      new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: new THREE.Color(accentHex),
        emissiveIntensity: 1.85,
        roughness: 0.2
      })
    );
    crownGlow.position.y = height + 0.34;
    tg.add(crownGlow);

    // Crisp Aspect-Matched Zero-Clip Crown Signage (via sign-factory.js!)
    const crownTex = makeArchSignTexture(THREE, signW, signH, {
      bg: '#10181f',
      bg2: '#0b1116',
      border: accentHex === ARCH_PALETTE.csSafeGreen ? '#1ee68a' : '#cde8ff',
      bezelColor: '#162228',
      paddingX: 0.10,
      lines: [
        {
          text: crownTitle,
          color: '#f8faf8',
          weight: '800',
          glow: accentHex === ARCH_PALETTE.csSafeGreen ? '#1ee68a' : '#8ed2ff',
          glowBlur: 16
        },
        {
          text: crownSub,
          color: accentHex === ARCH_PALETTE.csSafeGreen ? '#9effcf' : '#cde8ff',
          weight: '700',
          fontFamily: '"JetBrains Mono", monospace'
        }
      ]
    });
    const crownSign = createSignMesh(THREE, signW, signH, crownTex, {
      frameColor: 0x162228,
      emissiveIntensity: 0.94,
      doubleSided: true
    });
    crownSign.position.set(0, height + 1.55, halfD + 0.15);
    tg.add(crownSign);

    g.add(tg);
  }

  // EAST TOWER: 33-Story "The Maeve" (local -X -> World EAST closest to N Central Ave!)
  buildCentralStationTower({
    cx: -7.6,
    cz: -1.2,
    width: 10.8,
    depth: 10.8,
    height: 29.0,
    floorCount: 14,
    seed: 311,
    accentHex: ARCH_PALETTE.csSafeGreen,
    crownTitle: 'T H E   M A E V E',
    crownSub: 'CENTRAL STATION · EAST TOWER',
    signW: 9.6,
    signH: 1.85
  });

  // WEST TOWER: 22-Story "ANOVA" (local +X -> World WEST!)
  buildCentralStationTower({
    cx: 7.6,
    cz: -1.2,
    width: 10.4,
    depth: 10.4,
    height: 20.4,
    floorCount: 10,
    seed: 319,
    accentHex: 0x9bd8ff,
    crownTitle: 'A N O V A',
    crownSub: 'CENTRAL STATION · WEST TOWER',
    signW: 9.2,
    signH: 1.80
  });

  // Podium Signage facing South/Central Ave Civic Plaza (local -Z, exact 21.5x2.75 aspect match!)
  const csSouthSignTex = makeArchSignTexture(THREE, 21.5, 2.75, {
    bg: '#10241d',
    bg2: '#091511',
    border: '#1ee68a',
    bezelColor: '#162620',
    paddingX: 0.10,
    lines: [
      { text: 'CENTRAL STATION · 300 N CENTRAL AVE', color: '#ffffff', weight: '800', glow: '#1ee68a', glowBlur: 14 },
      { text: 'BOOKED GARAGE (8\'2" CLEARANCE) · ENTER VIA W POLK ST RAMP', color: '#9effcf', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const csSouthSign = createSignMesh(THREE, 21.5, 2.75, csSouthSignTex, {
    frameColor: 0x162620,
    emissiveIntensity: 0.90,
    doubleSided: false
  });
  csSouthSign.position.set(0, 7.75, -9.85);
  csSouthSign.rotation.y = Math.PI;
  g.add(csSouthSign);

  // ---------- ONE CLEAN ARCHITECTURAL GREEN-ACCENTED W POLK ST DOWN-RAMP (DRIVABLE & WALKABLE!) ----------
  // Flush apron spans localZ = +1.8 .. +17.8 (y = 0.020) — 100% hollow & unobstructed for venue-interiors.js gate arm!
  const rampApron = new THREE.Mesh(
    new THREE.PlaneGeometry(16.0, 16.2),
    pbr.createTiledVariant('asphaltLot', 3, 3, {
      color: 0xd0d0d4,
      roughness: 0.94,
      clearcoat: 0,
      envMapIntensity: 0.20,
      normalScale: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  rampApron.rotation.x = -Math.PI / 2;
  rampApron.position.set(0, 0.020, 9.8);
  rampApron.receiveShadow = true;
  g.add(rampApron);

  // Architectural beveled concrete parapet guide walls strictly outside |localX| > 7.9 (leaves full 15.6m bay clear!)
  const safeGreenEmissiveMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.csSafeGreen,
    emissive: new THREE.Color(ARCH_PALETTE.csSafeGreen),
    emissiveIntensity: 1.9,
    roughness: 0.2
  });
  for (const wx of [-8.2, 8.2]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.28, 8.4), garageConcreteMat);
    wall.position.set(wx, 0.64, 12.6);
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.10, 8.52), crispWhiteMat);
    cap.position.set(wx, 1.32, 12.6);
    g.add(cap);

    const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 8.0), safeGreenEmissiveMat);
    led.position.set(wx, 1.40, 12.6);
    g.add(led);
  }

  // Architectural Emerald Portal Arch right at the W Polk St curb (localZ = +16.8, clearance 4.10m!)
  const portalSteelMat = pbr.get('brushedSteel', { color: 0x1e2c29, roughness: 0.32, metalness: 0.84 });
  const barClearanceY = 4.10;
  for (const px of [-8.15, 8.15]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.42, 0.84), garageConcreteMat);
    plinth.position.set(px, 0.21, 16.8);
    g.add(plinth);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.56, barClearanceY + 2.45, 0.56), portalSteelMat);
    post.position.set(px, (barClearanceY + 2.45) * 0.5, 16.8);
    post.castShadow = true;
    g.add(post);
  }
  // Portal top steel header beam
  const portalBeam = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.34, 0.62), portalSteelMat);
  portalBeam.position.set(0, barClearanceY + 2.62, 16.8);
  g.add(portalBeam);

  // Zero-Clip 15.6x2.25 Portal Banner (fixes 102% squash & 1.21x stretch flagged in #163!)
  const safeBannerTex = makeArchSignTexture(THREE, 15.6, 2.25, {
    bg: '#08261b',
    bg2: '#051710',
    border: '#1ee68a',
    bezelColor: '#0c3424',
    paddingX: 0.10,
    lines: [
      { text: 'CENTRAL STATION GARAGE · 8\'2" CLEARANCE · BOOKED', color: '#45ffab', weight: '800', glow: '#1ee68a', glowBlur: 16 },
      { text: 'W POLK ST DOWN-RAMP · 4×24 HR CONFIRMED · 6-MIN WALK TO PCC NORTH', color: '#ecfff5', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const safeBanner = createSignMesh(THREE, 15.6, 2.25, safeBannerTex, {
    frameColor: 0x0c3424,
    emissiveIntensity: 0.96,
    doubleSided: true
  });
  safeBanner.position.set(0, barClearanceY + 1.45, 16.8);
  g.add(safeBanner);

  // Hanging emerald clearance bar (4.10m clear!)
  const safeBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 15.0, 12),
    safeGreenEmissiveMat
  );
  safeBar.rotation.z = Math.PI / 2;
  safeBar.position.set(0, barClearanceY, 16.8);
  g.add(safeBar);

  // Shaded Civic Transit Plaza modern timber benches, trash bins, desert planters & date palms
  for (const bx of [-7.8, 0.0, 7.8]) {
    const bench = createModernBench(THREE, shared);
    bench.position.set(bx, 0.24, -12.6);
    g.add(bench);
  }
  const plazaBins = createTrashBinPair(THREE, shared);
  plazaBins.position.set(-11.8, 0.24, -12.2);
  g.add(plazaBins);
  for (const px of [-13.4, 13.4]) {
    const planter = createDesertPlanter(THREE, shared, { width: 2.4, depth: 1.0 });
    planter.position.set(px, 0.24, -10.8);
    g.add(planter);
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
// Includes Populous striated sandstone stair towers, gleaming AZ copper louvers & iconic N 3rd St sky bridge!

function buildPCCVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();
  const pbr = shared.pbr;

  // Raised travertine Third Street Canyon civic plaza (real Sobel concreteCurb PBR!)
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(36.0, 0.24, 27.0),
    pbr.createTiledVariant('concreteCurb', 7, 5, { color: ARCH_PALETTE.plazaStone, roughness: 0.80 })
  );
  pad.position.set(0, 0.12, 0.5);
  pad.receiveShadow = true;
  g.add(pad);

  // Real Sobel Grand Canyon Striated Sandstone + Brushed Arizona Copper PBR!
  const sandstoneMat = pbr.createTiledVariant('sandstoneStriated', 3, 2, {
    color: 0xf4e4d2,
    roughness: 0.82,
    normalScale: 1.25
  });
  const sandstoneTowerMat = pbr.createTiledVariant('sandstoneStriated', 1.4, 2.6, {
    color: 0xeed9c2,
    roughness: 0.80,
    normalScale: 1.3
  });
  const copperMat = pbr.createTiledVariant('brushedCopper', 4, 1.5, {
    color: 0xf5cfb0,
    roughness: 0.34,
    metalness: 0.86,
    emissive: new THREE.Color(0x2a1005),
    emissiveIntensity: 0.16
  });
  const bronzeMat = pbr.get('brushedSteel', {
    color: ARCH_PALETTE.pccBronze,
    roughness: 0.36,
    metalness: 0.82
  });
  const soffitPlasterMat = pbr.createTiledVariant('stuccoDesert', 4, 3, {
    color: 0xdcc6ad,
    roughness: 0.82,
    normalScale: 0.45
  });
  const skyGlassMat = pbr.get('clearcoatGlass', {
    color: ARCH_PALETTE.pccSkyGlass,
    emissive: new THREE.Color(0x235562),
    emissiveIntensity: 0.24,
    opacity: 0.46,
    roughness: 0.06,
    metalness: 0.14,
    clearcoat: 1.0,
    envMapIntensity: 1.7
  });

  // Rear Main Exhibition Hall (strictly behind localZ = -4.6 so front atrium is 100% HOLLOW!)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(29.6, 12.4, 7.2), sandstoneMat);
  mainBody.position.set(0, 6.44, -8.2);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  g.add(mainBody);

  // Articulated Vertical Grand Canyon Sandstone Pilasters on Rear & Side Main Hall Facades
  const hallPilasters = [];
  for (let px = -12.8; px <= 12.8; px += 3.2) {
    hallPilasters.push({ x: px, y: 6.44, z: -11.95, w: 0.72, h: 12.5, d: 0.48 });
  }
  for (const sx of [-14.95, 14.95]) {
    for (const pz of [-11.0, -8.2, -5.4]) {
      hallPilasters.push({ x: sx, y: 6.44, z: pz, w: 0.48, h: 12.5, d: 0.78 });
    }
  }
  addMergedBoxesMesh(THREE, g, hallPilasters, sandstoneTowerMat, { uvScale: 4.0, castShadow: true, receiveShadow: true });

  // Flanking Grooved Grand Canyon Sandstone Stair Towers (strictly outside |localX| > 10.2!)
  const towerSandstoneDetails = [];
  const towerBronzeDetails = [];
  const towerGlassSlots = [];

  for (const sx of [-13.0, 13.0]) {
    const outSign = sx > 0 ? 1 : -1;
    const canyonTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 15.8, 12.2), sandstoneTowerMat);
    canyonTower.position.set(sx, 8.14, 1.5);
    canyonTower.castShadow = true;
    canyonTower.receiveShadow = true;
    g.add(canyonTower);

    // Stepped sandstone architectural base plinth + beveled vertical corner fins + crown parapet coping
    towerSandstoneDetails.push({ x: sx, y: 0.84, z: 1.5, w: 6.08, h: 1.20, d: 12.68 });
    for (const cx of [-2.68, 2.68]) {
      for (const cz of [-5.98, 5.98]) {
        towerSandstoneDetails.push({ x: sx + cx, y: 8.2, z: 1.5 + cz, w: 0.58, h: 16.0, d: 0.58 });
      }
    }
    // Parapet coping cap + stepped geological setback crown
    towerBronzeDetails.push({ x: sx, y: 16.12, z: 1.5, w: 6.0, h: 0.28, d: 12.6 });

    // Horizontal bronze canyon strata reveal bands
    for (let y = 3.4; y <= 13.8; y += 3.4) {
      towerBronzeDetails.push({ x: sx, y, z: 1.5, w: 5.92, h: 0.26, d: 12.52 });
    }

    // Deep recessed vertical stair-tower canyon window slots (front +Z and outer ±X face!)
    towerBronzeDetails.push({ x: sx, y: 8.8, z: 7.68, w: 1.48, h: 11.4, d: 0.24 });
    towerGlassSlots.push({ x: sx, y: 8.8, z: 7.72, w: 1.18, h: 11.0, d: 0.14 });
    for (let my = 4.6; my <= 13.0; my += 2.1) {
      towerBronzeDetails.push({ x: sx, y: my, z: 7.80, w: 1.36, h: 0.10, d: 0.14 });
    }
    // Outer side stair-tower vertical glass slot
    const sideX = sx + outSign * 2.86;
    towerBronzeDetails.push({ x: sideX, y: 8.8, z: 1.5, w: 0.24, h: 11.4, d: 2.2 });
    towerGlassSlots.push({ x: sideX + outSign * 0.04, y: 8.8, z: 1.5, w: 0.12, h: 11.0, d: 1.85 });
  }
  addMergedBoxesMesh(THREE, g, towerSandstoneDetails, sandstoneTowerMat, { uvScale: 4.0, castShadow: true, receiveShadow: true });
  addMergedBoxesMesh(THREE, g, towerBronzeDetails, bronzeMat, { uvScale: 3.0, castShadow: true, receiveShadow: true });
  addMergedBoxesMesh(THREE, g, towerGlassSlots, skyGlassMat, { uvScale: 3.0, castShadow: false, receiveShadow: false });

  // Elevated Upper Atrium Ceiling & Gleaming Arizona Copper Cladding Span (strictly ABOVE y = 7.35!)
  // Clean warm sandstone/plaster underside soffit (`-Y`, index 3) above the hollow atrium!
  const copperSpan = new THREE.Mesh(
    new THREE.BoxGeometry(30.4, 5.4, 19.6),
    [copperMat, copperMat, bronzeMat, soffitPlasterMat, copperMat, copperMat]
  );
  copperSpan.position.set(0, 10.05, -2.0);
  copperSpan.castShadow = true;
  copperSpan.receiveShadow = true;
  g.add(copperSpan);

  // Articulated 3D Brushed Copper Sun-Shade Blade Fins + Horizontal Perforated Louver Bands!
  const copperFins = [];
  for (let i = -4; i <= 4; i++) {
    copperFins.push({ x: i * 2.55, y: 10.05, z: 8.42, w: 0.30, h: 5.55, d: 1.32 });
  }
  // Horizontal copper cornice brow + standing-seam ribs along sides
  copperFins.push({ x: 0, y: 12.84, z: 8.25, w: 30.8, h: 0.34, d: 1.65 });
  copperFins.push({ x: 0, y: 7.42, z: 8.10, w: 20.6, h: 0.26, d: 0.90 });
  for (let i = 0; i < 4; i++) {
    copperFins.push({ x: 0, y: 8.35 + i * 1.15, z: 8.05, w: 20.2, h: 0.14, d: 0.56 });
  }
  addMergedBoxesMesh(THREE, g, copperFins, copperMat, { uvScale: 3.5, castShadow: true, receiveShadow: true });

  // Iconic Third Street Canyon Turquoise-Tinted Glass Clerestory & Side Flanking Transoms
  // Leaves CENTER 10.4m x 4.4m walk-in doorway 100% OPEN at ground level!
  const upperGlassTransom = new THREE.Mesh(new THREE.BoxGeometry(19.6, 2.8, 0.18), skyGlassMat);
  upperGlassTransom.position.set(0, 5.95, 8.2);
  g.add(upperGlassTransom);
  for (const gx of [-7.6, 7.6]) {
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.3, 0.18), skyGlassMat);
    sideGlass.position.set(gx, 2.40, 8.2);
    g.add(sideGlass);
  }

  // Real 3D Extruded Bronze Curtain-Wall Mullions & Transoms framing the Glass Atrium (ZERO obstruction of doorway!)
  const atriumMullions = [
    // Main lintel beam across open 10.4m walk-in doorway (y = 4.55)
    { x: 0, y: 4.55, z: 8.22, w: 19.8, h: 0.22, d: 0.36 },
    { x: 0, y: 5.95, z: 8.22, w: 19.8, h: 0.12, d: 0.28 },
    { x: 0, y: 7.32, z: 8.22, w: 19.8, h: 0.20, d: 0.36 }
  ];
  // Vertical mullions across upper clerestory (y = 4.55..7.35)
  for (let mx = -9.6; mx <= 9.61; mx += 2.4) {
    atriumMullions.push({ x: mx, y: 5.95, z: 8.22, w: 0.14, h: 2.8, d: 0.30 });
  }
  // Vertical doorway jamb frames & side-transom mullions strictly OUTSIDE [-5.2, +5.2]!
  for (const jx of [-9.7, -7.6, -5.4, 5.4, 7.6, 9.7]) {
    atriumMullions.push({ x: jx, y: 2.40, z: 8.22, w: 0.18, h: 4.32, d: 0.34 });
  }
  for (const gx of [-7.6, 7.6]) {
    atriumMullions.push({ x: gx, y: 2.35, z: 8.22, w: 4.4, h: 0.12, d: 0.28 });
    atriumMullions.push({ x: gx, y: 0.34, z: 8.22, w: 4.4, h: 0.20, d: 0.34 });
  }
  addMergedBoxesMesh(THREE, g, atriumMullions, bronzeMat, { uvScale: 2.5, castShadow: true, receiveShadow: true });

  // Cantilevered Exposed Structural Steel Shade-Truss Canopy over Open Atrium Entrance!
  const canopyTruss = [
    // Upper & lower perimeter fascia chords
    { x: 0, y: 7.92, z: 12.45, w: 24.4, h: 0.22, d: 0.34 },
    { x: 0, y: 7.38, z: 12.45, w: 24.4, h: 0.20, d: 0.34 },
    { x: 0, y: 7.92, z: 6.90, w: 24.4, h: 0.22, d: 0.34 },
    { x: 0, y: 7.38, z: 6.90, w: 24.4, h: 0.20, d: 0.34 },
    // Side fascia edges
    { x: -12.1, y: 7.65, z: 9.68, w: 0.32, h: 0.72, d: 5.85 },
    { x: 12.1, y: 7.65, z: 9.68, w: 0.32, h: 0.72, d: 5.85 },
    // Roof deck cap
    { x: 0, y: 8.00, z: 9.68, w: 24.2, h: 0.14, d: 5.65 }
  ];
  // 9 cantilevered steel transverse beams + slatted desert shade louvers across canopy soffit
  for (let bx = -10.8; bx <= 10.81; bx += 2.7) {
    canopyTruss.push({ x: bx, y: 7.66, z: 9.68, w: 0.20, h: 0.52, d: 5.55 });
  }
  for (let lz = 7.6; lz <= 11.8; lz += 0.84) {
    canopyTruss.push({ x: 0, y: 7.56, z: lz, w: 23.6, h: 0.08, d: 0.16 });
  }
  addMergedBoxesMesh(THREE, g, canopyTruss, bronzeMat, { uvScale: 3.0, castShadow: true, receiveShadow: true });

  const canopyGlow = new THREE.Mesh(
    new THREE.BoxGeometry(23.4, 0.14, 0.20),
    new THREE.MeshStandardMaterial({
      color: 0xffd28c,
      emissive: new THREE.Color(0xffb85c),
      emissiveIntensity: 1.7,
      roughness: 0.2
    })
  );
  canopyGlow.position.set(0, 7.26, 12.46);
  g.add(canopyGlow);

  // Fluted bronze canopy columns with beveled sandstone plinths (strictly outside center doorway!)
  for (const cx of [-9.8, -5.6, 5.6, 9.8]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.56, 0.86), sandstoneTowerMat);
    plinth.position.set(cx, 0.52, 11.4);
    plinth.castShadow = true;
    g.add(plinth);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, 0.24, 12), bronzeMat);
    collar.position.set(cx, 0.90, 11.4);
    g.add(collar);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.32, 6.6, 12), bronzeMat);
    col.position.set(cx, 4.18, 11.4);
    col.castShadow = true;
    g.add(col);
  }

  // Iconic Third Street Canyon Sky Bridge projecting gracefully East toward N 3rd St (y = 9.0m, high clearance!)
  const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.9, 4.2), skyGlassMat);
  skyBridge.position.set(18.8, 9.2, -1.2);
  g.add(skyBridge);
  const bridgeTop = new THREE.Mesh(new THREE.BoxGeometry(7.3, 0.44, 4.9), copperMat);
  bridgeTop.position.set(18.8, 10.85, -1.2);
  bridgeTop.castShadow = true;
  g.add(bridgeTop);
  const bridgeBot = new THREE.Mesh(new THREE.BoxGeometry(7.3, 0.44, 4.9), bronzeMat);
  bridgeBot.position.set(18.8, 7.55, -1.2);
  bridgeBot.castShadow = true;
  g.add(bridgeBot);
  // Real 3D steel structural ribs wrapping the glazed sky bridge
  const bridgeRibs = [];
  for (let rx = 16.0; rx <= 21.8; rx += 1.45) {
    bridgeRibs.push({ x: rx, y: 9.2, z: 1.0, w: 0.16, h: 3.1, d: 0.22 });
    bridgeRibs.push({ x: rx, y: 9.2, z: -3.4, w: 0.16, h: 3.1, d: 0.22 });
  }
  bridgeRibs.push({ x: 18.8, y: 9.2, z: 1.0, w: 7.0, h: 0.12, d: 0.20 });
  bridgeRibs.push({ x: 18.8, y: 9.2, z: -3.4, w: 7.0, h: 0.12, d: 0.20 });
  addMergedBoxesMesh(THREE, g, bridgeRibs, bronzeMat, { uvScale: 2.0, castShadow: true, receiveShadow: true });

  // Rooftop Mechanical Penthouse Screen + Zero-Clip AMERICAFEST 2026 Marquee
  buildRooftopPenthouse(THREE, g, {
    cx: 0,
    baseY: 12.75,
    cz: -4.2,
    width: 21.0,
    depth: 10.2,
    height: 1.85,
    wallMat: sandstoneMat,
    metalMat: bronzeMat,
    copingMat: copperMat
  });

  // Zero-Clip 23.0x3.85 Rooftop Sign (eliminates 1.26x stretch flagged in #163!)
  const roofSignTex = makeArchSignTexture(THREE, 23.0, 3.85, {
    bg: '#13213b',
    bg2: '#0c1528',
    border: '#d97a41',
    bezelColor: '#1e2736',
    paddingX: 0.10,
    lines: [
      { text: 'AMERICAFEST 2026 · PCC NORTH', color: '#ffffff', weight: '800', glow: '#ff8a47', glowBlur: 16 },
      { text: 'PHOENIX CONVENTION CENTER · 100 N 3RD ST · DEC 17–20', color: '#f3c57a', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const roofSign = createSignMesh(THREE, 23.0, 3.85, roofSignTex, { emissiveIntensity: 0.94, doubleSided: true });
  roofSign.position.set(0, 15.65, 4.8);
  g.add(roofSign);

  // Zero-Clip 17.2x2.20 Atrium Entry Fascia Sign (1.00x aspect match — eliminates 104% squash & 1.60x stretch flagged in #163!)
  const entrySignTex = makeArchSignTexture(THREE, 17.2, 2.20, {
    bg: '#281c16',
    bg2: '#1a110d',
    border: '#e59a3c',
    bezelColor: '#221712',
    paddingX: 0.10,
    lines: [
      { text: '100 N 3RD ST · WALK-IN NORTH ATRIUM · CLEAR BAGS ≤ 12"×6"×12"', color: '#faf3e6', weight: '800' }
    ]
  });
  const entrySign = createSignMesh(THREE, 17.2, 2.20, entrySignTex, { emissiveIntensity: 0.88 });
  entrySign.position.set(0, 9.10, 12.68);
  g.add(entrySign);

  // 3 Animated Waving Flags along front plaza with sculpted sandstone plinth bases
  [
    { x: -13.6, z: 11.8, variant: 'us' },
    { x: -10.8, z: 12.4, variant: 'az' },
    { x: 13.2, z: 12.0, variant: 'amfest' }
  ].forEach((fs, i) => {
    const fl = createWavingFlag(THREE, makeFlagTexture(THREE, fs.variant), {
      poleHeight: 11.2,
      plinthMat: sandstoneTowerMat
    });
    fl.group.position.set(fs.x, 0.24, fs.z);
    g.add(fl.group);
    animHooks.flags.push({ ...fl, phase: i * 1.4 });
  });

  // Civic Plaza Benches, Trash Bins & Desert Planters (strictly outside center [-5.4, +5.4] doorway approach!)
  for (const bx of [-8.2, 8.2]) {
    const bench = createModernBench(THREE, shared);
    bench.position.set(bx, 0.24, 12.5);
    g.add(bench);
  }
  const pccBins = createTrashBinPair(THREE, shared);
  pccBins.position.set(11.0, 0.24, 11.4);
  g.add(pccBins);
  for (const px of [-14.2, 14.2]) {
    const planter = createDesertPlanter(THREE, shared, { width: 2.6, depth: 1.05 });
    planter.position.set(px, 0.24, 9.2);
    g.add(planter);
  }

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
// PASS 2 FIX: 2nd-floor bridge soffit (underside) above pool courtyard uses clean smooth desert stucco
// + coffered timber beams & recessed pot lights (ZERO window-grid UV on underside!).

function buildSonestaVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();
  const pbr = shared.pbr;

  // Raised travertine hotel & walkable pool courtyard pad (leaves front F-150 lot 100% FLUSH at y = 0.020!)
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(38.0, 0.24, 24.5),
    pbr.createTiledVariant('concreteCurb', 7, 5, { color: 0xe2cfb4, roughness: 0.80 })
  );
  pad.position.set(0, 0.12, -2.5);
  pad.receiveShadow = true;
  g.add(pad);

  const stuccoMat = pbr.createTiledVariant('stuccoDesert', 4, 2, {
    color: ARCH_PALETTE.sonestaStucco,
    roughness: 0.84,
    normalScale: 0.95
  });
  const warmStuccoMat = pbr.createTiledVariant('stuccoDesert', 3, 2, {
    color: ARCH_PALETTE.sonestaStuccoWarm,
    roughness: 0.85,
    normalScale: 0.90
  });
  // Dedicated clean smooth desert stucco/plaster soffit material for the 2nd-floor bridge underside!
  const bridgeSoffitStuccoMat = pbr.createTiledVariant('stuccoStudioCity', 4, 2, {
    color: 0xe6d4b8,
    roughness: 0.80,
    normalScale: 0.40
  });
  const splitStoneMat = pbr.createTiledVariant('splitFaceBlock', 3, 1.5, {
    color: 0xbba488,
    roughness: 0.88,
    normalScale: 1.15
  });
  const timberMat = pbr.createTiledVariant('woodTimber', 2, 1, {
    color: 0x8a5b3c,
    roughness: 0.72
  });
  const trimMat = pbr.get('brushedSteel', {
    color: ARCH_PALETTE.sonestaTrim,
    roughness: 0.44,
    metalness: 0.65
  });
  const glassMat = pbr.get('clearcoatGlass', {
    color: 0x5c859e,
    opacity: 0.50,
    roughness: 0.07,
    clearcoat: 1.0,
    envMapIntensity: 1.55
  });
  const balconyGlassMat = pbr.get('clearcoatGlass', {
    color: 0x98c2d6,
    opacity: 0.36,
    roughness: 0.08,
    clearcoat: 1.0
  });

  const terraMaps = makeTerracottaTileMaps(THREE, pbr);
  const terraMat = new THREE.MeshStandardMaterial({
    map: terraMaps.map,
    normalMap: terraMaps.normalMap || undefined,
    normalScale: terraMaps.normalMap ? new THREE.Vector2(1.1, 1.1) : undefined,
    roughness: 0.68,
    metalness: 0.05
  });

  const hotelBackTex = makeInteriorBackingTexture(THREE, {
    cols: 8,
    rows: 3,
    darkRoom: '#1d2d3a',
    midRoom: '#2d4759',
    litColors: ['#ffe4b2', '#ffd384', '#ffefca'],
    litChance: 0.70,
    seed: 412
  });
  const hotelInteriorMat = new THREE.MeshStandardMaterial({
    map: hotelBackTex,
    emissiveMap: hotelBackTex,
    emissive: new THREE.Color(0xffcc7c),
    emissiveIntensity: 0.46,
    roughness: 0.50
  });

  // 1. Upper 3 Stories of North Wing spanning cleanly OVER the hollow ground-floor lobby & pool courtyard (y = 4.60..11.40)
  // Uses true 3D recessed window bays + clean smooth desert stucco soffit underside (`bridgeSoffitStuccoMat`)!
  buildRecessedFacadeBox(THREE, g, {
    cx: -0.6,
    cy: 8.00,
    cz: -9.0,
    width: 32.0,
    height: 6.8,
    depth: 9.6,
    floors: 3,
    colsX: 8,
    colsZ: 2,
    wallMat: stuccoMat,
    trimMat: warmStuccoMat,
    mullionMat: trimMat,
    glassMat,
    interiorMat: hotelInteriorMat,
    soffitMat: bridgeSoffitStuccoMat,
    roofMat: stuccoMat,
    faces: ['+z', '-z', '+x', '-x'],
    bayDepth: 0.30,
    eyebrowDepth: 0.34,
    sillDepth: 0.16,
    includeCoping: false
  });

  // Explicit Architectural Stucco Bridge Soffit + Coffered Desert-Cedar Crossbeams & Warm Recessed Pot Lights
  // directly above the pool courtyard overhang (localX in [-13.0, +1.2], y = 4.58 -> clean above y = 4.54!)
  const bridgeSoffitPanel = new THREE.Mesh(
    new THREE.BoxGeometry(14.8, 0.12, 9.5),
    bridgeSoffitStuccoMat
  );
  bridgeSoffitPanel.position.set(-5.6, 4.60, -9.0);
  bridgeSoffitPanel.receiveShadow = true;
  g.add(bridgeSoffitPanel);

  const soffitBeams = [];
  const potLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: new THREE.Color(0xffca78),
    emissiveIntensity: 1.65,
    roughness: 0.2
  });
  for (let bx = -11.6; bx <= 0.6; bx += 3.05) {
    soffitBeams.push({ x: bx, y: 4.50, z: -9.0, w: 0.24, h: 0.16, d: 9.2 });
  }
  addMergedBoxesMesh(THREE, g, soffitBeams, timberMat, { uvScale: 2.0, castShadow: false, receiveShadow: true });
  for (const [lx, lz] of [[-10.0, -7.2], [-6.8, -7.2], [-3.6, -7.2], [-0.8, -7.2], [-6.8, -10.8], [-3.6, -10.8]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 10), potLightMat);
    pot.position.set(lx, 4.53, lz);
    g.add(pot);
  }

  // Sculpted Pitched Spanish Terracotta Barrel-Tile Mansard Eaves + Exposed Timber Rafter Tails + Rooftop Penthouse!
  buildMansardTileRoof(THREE, g, {
    cx: -0.6,
    baseY: 11.40,
    cz: -9.0,
    width: 32.0,
    depth: 9.6,
    eaveH: 1.25,
    overhang: 0.78,
    tileMat: terraMat,
    timberMat,
    stuccoMat
  });
  buildRooftopPenthouse(THREE, g, {
    cx: 4.0,
    baseY: 12.60,
    cz: -9.4,
    width: 11.5,
    depth: 5.2,
    height: 1.45,
    wallMat: warmStuccoMat,
    metalMat: trimMat,
    copingMat: stuccoMat
  });

  // 2. Ground-Floor Recessed NW Structural Corner Pier ONLY (clears entire west courtyard sightline from lobby doors!)
  // Leaves localX in [-12.6, +1.2], localZ in [-13.4, -3.8] 100% OPEN sunlit resort pool courtyard!
  const groundNW = new THREE.Mesh(new THREE.BoxGeometry(4.0, 4.36, 4.6), warmStuccoMat);
  groundNW.position.set(-14.6, 2.42, -11.5);
  groundNW.castShadow = true;
  groundNW.receiveShadow = true;
  g.add(groundNW);
  const groundNWBase = new THREE.Mesh(new THREE.BoxGeometry(4.24, 1.15, 4.84), splitStoneMat);
  groundNWBase.position.set(-14.6, 0.82, -11.5);
  g.add(groundNWBase);

  // Articulated architectural portico columns with split-face stone plinths & capitals along rear edge
  for (const [cx, cz] of [[-7.6, -13.1], [-2.4, -13.1]]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.05, 0.84), splitStoneMat);
    plinth.position.set(cx, 0.76, cz);
    plinth.castShadow = true;
    g.add(plinth);
    const pCol = new THREE.Mesh(new THREE.BoxGeometry(0.60, 3.32, 0.60), stuccoMat);
    pCol.position.set(cx, 2.94, cz);
    pCol.castShadow = true;
    g.add(pCol);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.18, 0.80), warmStuccoMat);
    cap.position.set(cx, 4.52, cz);
    g.add(cap);
  }

  // 3. Exterior Shell Walls framing the Hollow Walk-In Lobby Cavity (localX in [+1.2, +14.8], localZ in [-13.4, -3.8])
  const lobbyRearWall = new THREE.Mesh(new THREE.BoxGeometry(14.5, 4.36, 0.45), warmStuccoMat);
  lobbyRearWall.position.set(8.15, 2.42, -13.65);
  g.add(lobbyRearWall);
  const lobbyEastWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.36, 10.0), warmStuccoMat);
  lobbyEastWall.position.set(15.15, 2.42, -8.8);
  g.add(lobbyEastWall);
  // Exterior split-face stone base wainscot wrapping outer East & Rear walls (strictly outside lobby cavity!)
  const eastWainscot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 10.2), splitStoneMat);
  eastWainscot.position.set(15.46, 0.82, -8.8);
  g.add(eastWainscot);

  // 4. Full 4-Story West Wing cleanly south of the pool courtyard vista (localZ in [-3.4, +6.8])
  buildRecessedFacadeBox(THREE, g, {
    cx: -12.8,
    cy: 5.82,
    cz: 1.7,
    width: 7.6,
    height: 11.16,
    depth: 10.2,
    floors: 4,
    colsX: 2,
    colsZ: 3,
    wallMat: stuccoMat,
    trimMat: warmStuccoMat,
    mullionMat: trimMat,
    glassMat,
    interiorMat: hotelInteriorMat,
    soffitMat: bridgeSoffitStuccoMat,
    roofMat: stuccoMat,
    faces: ['+z', '-z', '+x', '-x'],
    bayDepth: 0.28,
    eyebrowDepth: 0.30,
    sillDepth: 0.16,
    includeCoping: false
  });
  const westWingWainscot = new THREE.Mesh(new THREE.BoxGeometry(7.9, 1.18, 10.5), splitStoneMat);
  westWingWainscot.position.set(-12.8, 0.83, 1.7);
  westWingWainscot.receiveShadow = true;
  g.add(westWingWainscot);

  buildMansardTileRoof(THREE, g, {
    cx: -12.8,
    baseY: 11.40,
    cz: 1.7,
    width: 7.6,
    depth: 10.2,
    eaveH: 1.25,
    overhang: 0.72,
    tileMat: terraMat,
    timberMat,
    stuccoMat
  });

  // 5. Upgraded Projecting Concrete Courtyard Balconies w/ Solid Stucco Soffits + Glass & Bronze Railings!
  const balSlabs = [];
  const balRails = [];
  const balGlass = [];
  for (let floor = 2; floor <= 3; floor++) {
    const by = floor * 2.30 + 1.28;
    for (let bx = -6.0; bx <= 11.0; bx += 4.2) {
      balSlabs.push({ x: bx, y: by, z: -3.65, w: 2.90, h: 0.22, d: 1.22 });
      // Bronze top rail + 3 vertical stanchions + side returns
      balRails.push({ x: bx, y: by + 0.92, z: -3.10, w: 2.88, h: 0.07, d: 0.08 });
      balRails.push({ x: bx - 1.40, y: by + 0.50, z: -3.10, w: 0.07, h: 0.88, d: 0.08 });
      balRails.push({ x: bx, y: by + 0.50, z: -3.10, w: 0.06, h: 0.88, d: 0.07 });
      balRails.push({ x: bx + 1.40, y: by + 0.50, z: -3.10, w: 0.07, h: 0.88, d: 0.08 });
      balRails.push({ x: bx - 1.40, y: by + 0.92, z: -3.66, w: 0.07, h: 0.07, d: 1.12 });
      balRails.push({ x: bx + 1.40, y: by + 0.92, z: -3.66, w: 0.07, h: 0.07, d: 1.12 });
      // Transparent clearcoat glass balustrade
      balGlass.push({ x: bx, y: by + 0.50, z: -3.12, w: 2.74, h: 0.74, d: 0.05 });
    }
  }
  addMergedBoxesMesh(THREE, g, balSlabs, warmStuccoMat, { uvScale: 3.0, castShadow: true, receiveShadow: true });
  addMergedBoxesMesh(THREE, g, balRails, trimMat, { uvScale: 2.0, castShadow: false, receiveShadow: true });
  addMergedBoxesMesh(THREE, g, balGlass, balconyGlassMat, { uvScale: 2.0, castShadow: false, receiveShadow: false });

  // 6. Detailed Covered Porte-Cochère over Open Lobby Entrance (localZ = -3.8..+2.4)
  const porteSoffit = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.34, 6.0), bridgeSoffitStuccoMat);
  porteSoffit.position.set(10.0, 4.46, -0.7);
  porteSoffit.castShadow = true;
  g.add(porteSoffit);
  buildMansardTileRoof(THREE, g, {
    cx: 10.0,
    baseY: 4.62,
    cz: -0.7,
    width: 11.4,
    depth: 6.0,
    eaveH: 0.92,
    overhang: 0.56,
    tileMat: terraMat,
    timberMat,
    stuccoMat
  });
  for (const [cx, cz] of [[15.2, -3.0], [15.2, 1.8]]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.12, 0.84), splitStoneMat);
    plinth.position.set(cx, 0.80, cz);
    plinth.castShadow = true;
    g.add(plinth);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.56, 3.25, 0.56), stuccoMat);
    col.position.set(cx, 2.94, cz);
    col.castShadow = true;
    g.add(col);
  }
  for (const [lx, lz] of [[7.6, -0.7], [10.4, -0.7], [13.2, -0.7]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 10), potLightMat);
    pot.position.set(lx, 4.28, lz);
    g.add(pot);
  }

  // Zero-Clip 18.0x3.1 Sonesta Select Sign (via sign-factory.js!)
  const sonestaSignTex = makeArchSignTexture(THREE, 18.0, 3.1, {
    bg: '#4d2318',
    bg2: '#2e130c',
    border: '#f0b86e',
    bezelColor: '#3b1c14',
    paddingX: 0.10,
    lines: [
      { text: 'SONESTA SELECT · CAMELBACK', color: '#fff8ec', weight: '800', glow: '#ff9e52', glowBlur: 16 },
      { text: 'BOOKED ✓ · DELUXE KING · 2101 E CAMELBACK · OPEN F-150 LOT', color: '#8ef5c4', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const sonestaSign = createSignMesh(THREE, 18.0, 3.1, sonestaSignTex, {
    frameColor: 0x3b1c14,
    emissiveIntensity: 0.92,
    doubleSided: true
  });
  sonestaSign.position.set(0.5, 14.2, -4.0);
  g.add(sonestaSign);

  // 7. WALKABLE Sunlit Travertine Pool Courtyard + REAL GLSL GERSTNER WAVE POOL & BUBBLING HOT TUB!
  const poolDeck = new THREE.Mesh(
    new THREE.BoxGeometry(15.2, 0.12, 19.4),
    pbr.createTiledVariant('concreteCurb', 4, 5, { color: 0xecdec9, roughness: 0.74 })
  );
  poolDeck.position.set(-4.6, 0.30, -3.0);
  poolDeck.receiveShadow = true;
  g.add(poolDeck);

  // Raised travertine bullnose coping + dark cobalt mosaic inner basin rim framing the main pool
  const copingMat = pbr.createTiledVariant('concreteCurb', 2, 2, { color: 0xf6efe4, roughness: 0.58 });
  const coping = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.22, 6.9), copingMat);
  coping.position.set(-6.4, 0.38, -7.2);
  coping.receiveShadow = true;
  g.add(coping);

  const mosaicRim = new THREE.Mesh(
    new THREE.BoxGeometry(5.38, 0.24, 5.98),
    new THREE.MeshStandardMaterial({ color: 0x0e6e84, roughness: 0.24, metalness: 0.22 })
  );
  mosaicRim.position.set(-6.4, 0.39, -7.2);
  g.add(mosaicRim);

  // Main Sonesta Pool — Real GLSL Gerstner Wave + Underwater Caustics + Schlick Fresnel Water!
  const poolWater = createWaterSurface(THREE, 5.2, 5.8, {
    style: 'pool',
    isHotTub: false,
    circular: false,
    name: 'SonestaPoolWater',
    waterFactory: shared.createRealisticWater,
    animHooks
  });
  poolWater.position.set(-6.4, 0.54, -7.2);
  g.add(poolWater);

  // Stainless steel resort pool entry handrail on the east poolside coping edge
  const railGeo = new THREE.TorusGeometry(0.42, 0.035, 8, 16, Math.PI);
  const poolRail = new THREE.Mesh(railGeo, shared.brushedSteelMat);
  poolRail.position.set(-3.55, 0.85, -8.4);
  poolRail.rotation.y = Math.PI * 0.5;
  g.add(poolRail);

  // Circular Bubbling Courtyard Hot Tub — Real GLSL Aerated Jet Foam + Circular Clipping Water!
  const tubBase = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.96, 0.40, 24), splitStoneMat);
  tubBase.position.set(-1.6, 0.46, -0.4);
  tubBase.castShadow = true;
  g.add(tubBase);
  const tubCap = new THREE.Mesh(new THREE.CylinderGeometry(1.94, 1.92, 0.12, 24), copingMat);
  tubCap.position.set(-1.6, 0.70, -0.4);
  g.add(tubCap);

  const tubWater = createWaterSurface(THREE, 2.86, 2.86, {
    style: 'pool',
    isHotTub: true,
    circular: true,
    name: 'SonestaHotTubWater',
    waterFactory: shared.createRealisticWater,
    animHooks
  });
  tubWater.position.set(-1.6, 0.78, -0.4);
  g.add(tubWater);

  const poolLight = new THREE.PointLight(0x28e8ee, 22, 26, 2);
  poolLight.position.set(-5.8, 3.0, -7.0);
  g.add(poolLight);

  // 4 Sculpted Resort Lounge Umbrellas + Multi-Part Cushioned Teak Loungers
  const umbrellaColors = [0xd44d2e, 0xe8a83c, 0xd44d2e, 0x2e8b6e];
  const uPoleMat = shared.brushedSteelMat;
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e6, roughness: 0.82 });
  [[-10.4, -8.2], [-10.4, -4.8], [-5.2, 3.8], [2.4, 3.6]].forEach(([ux, uz], idx) => {
    const uGroup = new THREE.Group();
    uGroup.position.set(ux, 0.36, uz);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.10, 10), shared.darkSteelMat);
    base.position.y = 0.05;
    uGroup.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.38, 8), uPoleMat);
    pole.position.y = 1.20;
    uGroup.add(pole);
    const top = new THREE.Mesh(
      new THREE.ConeGeometry(1.48, 0.52, 8),
      new THREE.MeshStandardMaterial({ color: umbrellaColors[idx], roughness: 0.68, side: THREE.DoubleSide })
    );
    top.position.y = 2.38;
    top.castShadow = true;
    uGroup.add(top);
    // Multi-part teak lounger frame + cushion + tilted backrest
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 1.98), timberMat);
    frame.position.set(0.86, 0.22, 0);
    frame.castShadow = true;
    uGroup.add(frame);
    const padSeat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.10, 1.32), cushionMat);
    padSeat.position.set(0.86, 0.33, 0.28);
    uGroup.add(padSeat);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.10, 0.68), cushionMat);
    backrest.position.set(0.86, 0.50, -0.62);
    backrest.rotation.x = 0.55;
    uGroup.add(backrest);
    g.add(uGroup);
  });

  // Stacked-Stone Courtyard Fire-Pit Bowl beside the pool & hot tub
  const firePit = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.88, 0.56, 12), splitStoneMat);
  firePit.position.set(-6.4, 0.64, 0.4);
  firePit.castShadow = true;
  g.add(firePit);
  const fireCap = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.08, 12), copingMat);
  fireCap.position.set(-6.4, 0.94, 0.4);
  g.add(fireCap);
  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0xff8a30,
      emissive: new THREE.Color(0xff5e18),
      emissiveIntensity: 2.2,
      roughness: 0.3
    })
  );
  ember.scale.set(1, 0.45, 1);
  ember.position.set(-6.4, 1.00, 0.4);
  g.add(ember);
  animHooks.pulseMeshes.push({ mesh: ember, base: 0.45, amp: 0.14, speed: 6.2, type: 'scaleY' });

  // Desert Agave Planters flanking front porte-cochère (strictly outside front lobby doors!)
  for (const [px, pz] of [[4.2, 2.2], [16.2, 2.2]]) {
    const planter = createDesertPlanter(THREE, shared, { width: 2.0, depth: 0.95 });
    planter.position.set(px, 0.24, pz);
    g.add(planter);
  }

  // WIDE FLUSH (y = 0.020) 100% DRIVABLE OPEN-AIR F-150 SURFACE PARKING LOT (Zero-Clip + PBR Asphalt Relief!)
  const lotTex = makeSurfaceLotTexture(THREE, {
    label: 'SONESTA FREE OPEN-AIR F-150 LOT',
    accent: '#36f0a5',
    meshWidth: 32.0,
    meshHeight: 12.6
  });
  const lotMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(32.0, 12.6),
    new THREE.MeshStandardMaterial({
      map: lotTex,
      normalMap: cloneTextureRepeat(pbr.textures.asphaltLot.normalMap, 4, 2),
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: cloneTextureRepeat(pbr.textures.asphaltLot.roughnessMap, 4, 2),
      roughness: 0.94,
      envMapIntensity: 0.20,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  lotMesh.rotation.x = -Math.PI / 2;
  lotMesh.position.set(1.0, 0.020, 16.4);
  lotMesh.receiveShadow = true;
  g.add(lotMesh);

  // Low flush-edge concrete wheel stops in occupied stalls (strictly inside painted stall zones!)
  const stops = [];
  for (const sx of [6.6, 12.0, 9.4]) {
    stops.push({ x: sx, y: 0.08, z: sx === 9.4 ? 22.1 : 10.7, w: 1.7, h: 0.12, d: 0.18 });
  }
  addMergedBoxesMesh(THREE, g, stops, shared.concreteCurbMat, { uvScale: 2.0, castShadow: false, receiveShadow: true });

  [
    { x: 6.6, z: 12.8, rot: 0, col: 0x4c5866 },
    { x: 12.0, z: 12.8, rot: 0, col: 0xd9d2c5 },
    { x: 9.4, z: 20.0, rot: Math.PI, col: 0x324b5e }
  ].forEach((c) => {
    const car = createParkedCar(THREE, c.col, shared);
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
  const pbr = shared.pbr;

  // Raised walkway pad under hotel footprint ONLY (porte-cochère drive lane & F-150 lot stay 100% FLUSH at y = 0.020!)
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(31.0, 0.24, 13.6),
    pbr.createTiledVariant('concreteCurb', 6, 3, { color: 0xcfcac2, roughness: 0.82 })
  );
  pad.position.set(0, 0.12, -7.6);
  pad.receiveShadow = true;
  g.add(pad);

  const whiteMat = pbr.createTiledVariant('stuccoStudioCity', 4, 2, {
    color: ARCH_PALETTE.hieWhite,
    roughness: 0.62,
    normalScale: 0.72
  });
  const tanMat = pbr.createTiledVariant('stuccoDesert', 3, 2, {
    color: ARCH_PALETTE.hieTan,
    roughness: 0.74,
    normalScale: 0.85
  });
  const soffitWhiteMat = pbr.createTiledVariant('stuccoStudioCity', 3, 2, {
    color: 0xf0eee8,
    roughness: 0.72,
    normalScale: 0.35
  });
  const stoneBaseMat = pbr.createTiledVariant('splitFaceBlock', 4, 1.8, {
    color: 0x626770,
    roughness: 0.86,
    normalScale: 1.25
  });
  const cobaltMat = pbr.get('brushedSteel', {
    color: ARCH_PALETTE.hieCobalt,
    roughness: 0.28,
    metalness: 0.56,
    emissive: new THREE.Color(0x002d66),
    emissiveIntensity: 0.32
  });
  const aluminumMat = pbr.get('brushedSteel', {
    color: 0x3b424c,
    roughness: 0.34,
    metalness: 0.86
  });
  const glassMat = pbr.get('clearcoatGlass', {
    color: 0x5c8fb0,
    opacity: 0.50,
    roughness: 0.06,
    clearcoat: 1.0,
    envMapIntensity: 1.65
  });

  const hieBackTex = makeInteriorBackingTexture(THREE, {
    cols: 10,
    rows: 3,
    darkRoom: '#182b3e',
    midRoom: '#274660',
    litColors: ['#fff1d0', '#ffe4ab', '#d4ecff'],
    litChance: 0.68,
    seed: 505
  });
  const hieInteriorMat = new THREE.MeshStandardMaterial({
    map: hieBackTex,
    emissiveMap: hieBackTex,
    emissive: new THREE.Color(0xffe0a6),
    emissiveIntensity: 0.44,
    roughness: 0.48
  });

  // 1. Upper 3 Stories spanning cleanly OVER the hollow ground-floor lobby & breakfast bar (y = 4.60..11.80)
  // True 3D recessed window bays + projecting white spandrel eyebrows + clean smooth soffit underside!
  buildRecessedFacadeBox(THREE, g, {
    cx: 0,
    cy: 8.20,
    cz: -7.4,
    width: 27.6,
    height: 7.2,
    depth: 11.0,
    floors: 3,
    colsX: 8,
    colsZ: 3,
    wallMat: tanMat,
    trimMat: whiteMat,
    mullionMat: aluminumMat,
    glassMat,
    interiorMat: hieInteriorMat,
    soffitMat: soffitWhiteMat,
    roofMat: whiteMat,
    faces: ['+z', '-z', '+x', '-x'],
    bayDepth: 0.30,
    eyebrowDepth: 0.34,
    sillDepth: 0.16,
    includeCoping: true
  });

  // 2. Ground-Floor Solid Split-Face Stone Structural Wings flanking the Hollow Lobby Cavity
  const northStoneWing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.36, 11.2), stoneBaseMat);
  northStoneWing.position.set(-10.4, 2.42, -7.4);
  northStoneWing.castShadow = true;
  northStoneWing.receiveShadow = true;
  g.add(northStoneWing);

  const southStonePier = new THREE.Mesh(new THREE.BoxGeometry(2.8, 4.36, 11.2), stoneBaseMat);
  southStonePier.position.set(12.4, 2.42, -7.4);
  southStonePier.castShadow = true;
  southStonePier.receiveShadow = true;
  g.add(southStonePier);

  const rearGroundWall = new THREE.Mesh(new THREE.BoxGeometry(18.0, 4.36, 0.72), stoneBaseMat);
  rearGroundWall.position.set(2.0, 2.42, -12.55);
  g.add(rearGroundWall);

  // Articulated projecting tan corner wings + crisp white cornice parapet + aluminum coping
  for (const sx of [-13.7, 13.7]) {
    const cornerWing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 12.1, 11.8), tanMat);
    cornerWing.position.set(sx, 6.29, -7.4);
    cornerWing.castShadow = true;
    g.add(cornerWing);
    const wingCap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.24, 12.05), aluminumMat);
    wingCap.position.set(sx, 12.44, -7.4);
    g.add(wingCap);
  }
  const topParapet = new THREE.Mesh(new THREE.BoxGeometry(29.4, 0.76, 12.0), whiteMat);
  topParapet.position.set(0, 12.16, -7.4);
  topParapet.castShadow = true;
  g.add(topParapet);

  // Rooftop mechanical screen penthouse
  buildRooftopPenthouse(THREE, g, {
    cx: 2.0,
    baseY: 12.54,
    cz: -7.8,
    width: 12.5,
    depth: 5.6,
    height: 1.65,
    wallMat: whiteMat,
    metalMat: aluminumMat,
    copingMat: whiteMat
  });

  // 3. Signature Tall Formula Blue Vertical Accent Fin (#005DAA) w/ horizontal brushed-steel reveal seams & Bloom LED channel!
  const blueTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 15.8, 2.2), cobaltMat);
  blueTower.position.set(-9.6, 8.14, -1.35);
  blueTower.castShadow = true;
  g.add(blueTower);

  const finSeams = [
    { x: -9.6, y: 16.12, z: -1.35, w: 5.85, h: 0.22, d: 2.45 },
    { x: -12.46, y: 8.14, z: -1.35, w: 0.16, h: 15.9, d: 2.32 }
  ];
  for (let sy = 2.8; sy <= 14.2; sy += 2.85) {
    finSeams.push({ x: -9.6, y: sy, z: -0.22, w: 5.66, h: 0.10, d: 0.14 });
  }
  addMergedBoxesMesh(THREE, g, finSeams, aluminumMat, { uvScale: 2.0, castShadow: false, receiveShadow: true });

  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 15.2, 0.24),
    new THREE.MeshStandardMaterial({
      color: 0x4cc4ff,
      emissive: new THREE.Color(0x28b2ff),
      emissiveIntensity: 2.0,
      roughness: 0.2
    })
  );
  ledStrip.position.set(-6.72, 8.14, -0.22);
  g.add(ledStrip);

  // Zero-Clip 18.8x3.15 HIE Rooftop Marquee (eliminates 1.26x stretch flagged in #163!)
  const hieSignTex = makeArchSignTexture(THREE, 18.8, 3.15, {
    bg: '#005daa',
    bg2: '#003266',
    border: '#5ec4ff',
    bezelColor: '#003370',
    paddingX: 0.10,
    lines: [
      { text: 'Holiday Inn Express · AIRPORT N', color: '#ffffff', weight: '800', glow: '#4dbbff', glowBlur: 18 },
      { text: '#2 PICK · $669 · FREE HOT BREAKFAST · FREE OPEN F-150 LOT', color: '#b2e6ff', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const hieSign = createSignMesh(THREE, 18.8, 3.15, hieSignTex, {
    frameColor: 0x003370,
    emissiveIntensity: 0.94,
    doubleSided: true
  });
  hieSign.position.set(2.4, 14.1, -1.2);
  g.add(hieSign);

  // 4. DRIVABLE COVERED PORTE-COCHÈRE (4.55m clearance, wide drive-through lane, PBR asphaltLot apron!)
  const porteApron = new THREE.Mesh(
    new THREE.PlaneGeometry(18.0, 11.0),
    pbr.createTiledVariant('asphaltLot', 3, 2, {
      color: 0xd0d0d4,
      roughness: 0.94,
      clearcoat: 0,
      envMapIntensity: 0.20,
      normalScale: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  porteApron.rotation.x = -Math.PI / 2;
  porteApron.position.set(-3.2, 0.020, 4.4);
  porteApron.receiveShadow = true;
  g.add(porteApron);

  const porteRoof = new THREE.Mesh(
    new THREE.BoxGeometry(11.8, 0.70, 6.4),
    [whiteMat, whiteMat, whiteMat, soffitWhiteMat, whiteMat, whiteMat]
  );
  porteRoof.position.set(-3.2, 4.92, 3.4);
  porteRoof.castShadow = true;
  g.add(porteRoof);

  const porteBlueFascia = new THREE.Mesh(
    new THREE.BoxGeometry(12.04, 0.24, 6.60),
    new THREE.MeshStandardMaterial({
      color: ARCH_PALETTE.hieCobaltBright,
      emissive: new THREE.Color(0x0d74d8),
      emissiveIntensity: 1.45,
      roughness: 0.25
    })
  );
  porteBlueFascia.position.set(-3.2, 5.28, 3.4);
  g.add(porteBlueFascia);

  // Coffered bright LED ceiling fixtures under porte-cochère soffit
  const portePotMat = new THREE.MeshStandardMaterial({
    color: 0xf4faff,
    emissive: new THREE.Color(0xdcf0ff),
    emissiveIntensity: 1.6,
    roughness: 0.2
  });
  for (const lx of [-6.4, -3.2, 0.0]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10), portePotMat);
    pot.position.set(lx, 4.55, 3.4);
    g.add(pot);
  }

  for (const cx of [-8.6, 2.2]) {
    const colBase = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.34, 0.96), aluminumMat);
    colBase.position.set(cx, 0.17, 5.8);
    g.add(colBase);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.78, 4.30, 0.78), stoneBaseMat);
    col.position.set(cx, 2.42, 5.8);
    col.castShadow = true;
    g.add(col);
    const colCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.20, 0.92), aluminumMat);
    colCap.position.set(cx, 4.54, 5.8);
    g.add(colCap);
  }

  // Zero-Clip 9.4x1.32 Express Start Sign (1.00x aspect match — eliminates 1.83x stretch & 92% cramp flagged in #163!)
  const breakfastSignTex = makeArchSignTexture(THREE, 9.4, 1.32, {
    bg: '#1c2b42',
    bg2: '#101b2c',
    border: '#ffca6b',
    bezelColor: '#162235',
    paddingX: 0.10,
    lines: [{ text: 'EXPRESS START · FREE HOT BREAKFAST', color: '#ffdd94', weight: '800' }]
  });
  const breakfastSign = createSignMesh(THREE, 9.4, 1.32, breakfastSignTex, { emissiveIntensity: 0.88 });
  breakfastSign.position.set(6.9, 5.14, -1.55);
  g.add(breakfastSign);

  // 5. Upgraded Ground-Level Patio Pool w/ Real GLSL Gerstner Pool Water + Travertine Coping!
  const hiePoolCoping = new THREE.Mesh(
    new THREE.BoxGeometry(6.1, 0.24, 4.5),
    pbr.createTiledVariant('concreteCurb', 2, 2, { color: 0xebe6dd, roughness: 0.64 })
  );
  hiePoolCoping.position.set(11.6, 0.12, 3.8);
  hiePoolCoping.receiveShadow = true;
  g.add(hiePoolCoping);

  const hiePoolWater = createWaterSurface(THREE, 5.0, 3.4, {
    style: 'pool',
    isHotTub: false,
    circular: false,
    name: 'HIEPatioPoolWater',
    waterFactory: shared.createRealisticWater,
    animHooks
  });
  hiePoolWater.position.set(11.6, 0.30, 3.8);
  g.add(hiePoolWater);

  // 6. WIDE FLUSH (y = 0.020) 100% DRIVABLE OPEN-AIR F-150 SURFACE LOT (Zero-Clip + PBR Asphalt Relief!)
  const hieLotTex = makeSurfaceLotTexture(THREE, {
    label: 'IHG FREE OPEN-AIR F-150 LOT',
    accent: '#4bc6ff',
    meshWidth: 28.0,
    meshHeight: 12.6
  });
  const hieLot = new THREE.Mesh(
    new THREE.PlaneGeometry(28.0, 12.6),
    new THREE.MeshStandardMaterial({
      map: hieLotTex,
      normalMap: cloneTextureRepeat(pbr.textures.asphaltLot.normalMap, 4, 2),
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: cloneTextureRepeat(pbr.textures.asphaltLot.roughnessMap, 4, 2),
      roughness: 0.94,
      envMapIntensity: 0.20,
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
    const car = createParkedCar(THREE, col, shared);
    car.position.set(cx, 0.025, cz);
    car.rotation.y = cz > 16 ? Math.PI : 0;
    g.add(car);
  }

  // Zero-Clip Valley Metro A-Line Rail Backup Indicator (4.4x1.32 exact aspect match!)
  const railSignTex = makeArchSignTexture(THREE, 4.4, 1.32, {
    bg: '#2a1842',
    bg2: '#1a0e2b',
    border: '#b57cff',
    bezelColor: '#221236',
    paddingX: 0.10,
    lines: [
      { text: 'VALLEY METRO A-LINE', color: '#e4ccff', weight: '800' },
      { text: '0.7 MI → 44TH ST · LAST TRAIN 1:56 AM', color: '#ffffff', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const railPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.10, 3.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x62468a, metalness: 0.72, roughness: 0.35 })
  );
  railPost.position.set(-15.0, 1.6, 12.2);
  g.add(railPost);
  const railSign = createSignMesh(THREE, 4.4, 1.32, railSignTex, { emissiveIntensity: 0.88, doubleSided: true });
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
// Walk right between the 3 towering ribbed crimson III monoliths (3.1m+ clear aisles) into the open hall!

function buildFuentesRallyVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();
  const pbr = shared.pbr;

  // Sleek Dark-Basalt Volcanic Desert Plaza (calibrated low envMapIntensity + smooth normalScale — zero sparkle specks!)
  const basaltPlazaMat = pbr.createTiledVariant('darkBasalt', 6, 6, {
    color: 0x3b3d44,
    roughness: 0.82,
    clearcoat: 0,
    envMapIntensity: 0.24,
    normalScale: 0.35
  });
  const pad = new THREE.Mesh(new THREE.BoxGeometry(42.0, 0.24, 38.0), basaltPlazaMat);
  pad.position.set(0, 0.12, 0);
  pad.receiveShadow = true;
  g.add(pad);

  // Bloom-ready crimson perimeter strips
  const hairlineMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyCrimson,
    emissive: new THREE.Color(ARCH_PALETTE.rallyCrimson),
    emissiveIntensity: 1.9,
    roughness: 0.2
  });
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
  animHooks.rallyFog = { groundFogMat, mesh: groundFog };

  const obsidianMat = pbr.createTiledVariant('darkBasalt', 3, 2, {
    color: 0x22242c,
    roughness: 0.56,
    metalness: 0.38,
    clearcoat: 0,
    envMapIntensity: 0.28,
    normalScale: 0.35
  });
  const darkSlateMat = pbr.createTiledVariant('darkBasalt', 4, 2, {
    color: 0x2c303a,
    roughness: 0.60,
    metalness: 0.42,
    clearcoat: 0,
    envMapIntensity: 0.26,
    normalScale: 0.35
  });
  const gunmetalMat = pbr.get('brushedSteel', {
    color: 0x3b404d,
    roughness: 0.28,
    metalness: 0.90
  });
  const monolithGlassMat = pbr.get('clearcoatGlass', {
    color: 0x521216,
    opacity: 0.34,
    roughness: 0.06,
    clearcoat: 1.0,
    envMapIntensity: 1.8
  });

  // HOLLOW STEALTH OBSIDIAN PAVILION SHELL (Left, Right, Rear, Flanking Front Walls + Roof — ZERO solid block inside!)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 9.2, 15.6), obsidianMat);
  leftWall.position.set(-12.5, 4.84, -4.8);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  g.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 9.2, 15.6), obsidianMat);
  rightWall.position.set(12.5, 4.84, -4.8);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  g.add(rightWall);

  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(27.6, 9.2, 1.5), obsidianMat);
  rearWall.position.set(0, 4.84, -11.85);
  rearWall.castShadow = true;
  g.add(rearWall);

  // Flanking Front Obsidian Walls leaving a grand 10.4m-wide open entrance doorway (localX in [-5.2, +5.2])!
  for (const fx of [-9.5, 9.5]) {
    const fw = new THREE.Mesh(new THREE.BoxGeometry(8.6, 9.2, 0.65), obsidianMat);
    fw.position.set(fx, 4.84, 2.95);
    fw.castShadow = true;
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

  // Articulated 3D Gunmetal Architectural Buttress Pilasters, Wall Coffers & Stepped Parapet Coping!
  const steelShellDetails = [
    // Stepped perimeter parapet coping cap around roof deck
    { x: 0, y: 11.02, z: 3.15, w: 28.1, h: 0.28, d: 0.56 },
    { x: 0, y: 11.02, z: -12.75, w: 28.1, h: 0.28, d: 0.56 },
    { x: -13.95, y: 11.02, z: -4.8, w: 0.56, h: 0.28, d: 16.4 },
    { x: 13.95, y: 11.02, z: -4.8, w: 0.56, h: 0.28, d: 16.4 },
    // Deep recessed doorway portal steel arch frame (strictly outside [-5.2, +5.2]!)
    { x: -5.32, y: 2.84, z: 3.18, w: 0.34, h: 5.2, d: 0.96 },
    { x: 5.32, y: 2.84, z: 3.18, w: 0.34, h: 5.2, d: 0.96 },
    { x: 0, y: 5.48, z: 3.18, w: 11.0, h: 0.36, d: 0.96 }
  ];
  // Side facade angled gunmetal armor ribs
  for (let rz = -10.5; rz <= 1.5; rz += 3.0) {
    steelShellDetails.push({ x: -13.98, y: 4.9, z: rz, w: 0.42, h: 9.4, d: 0.52 });
    steelShellDetails.push({ x: 13.98, y: 4.9, z: rz, w: 0.42, h: 9.4, d: 0.52 });
  }
  for (const bx of [-12.0, -8.4, 8.4, 12.0]) {
    steelShellDetails.push({ x: bx, y: 4.94, z: 3.58, w: 0.68, h: 9.5, d: 1.08 });
    const uCol = Math.abs(bx) > 10 ? ARCH_PALETTE.rallyCrimson : ARCH_PALETTE.rallyAmber;
    const uBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 8.5, 0.18),
      new THREE.MeshStandardMaterial({
        color: uCol,
        emissive: new THREE.Color(uCol),
        emissiveIntensity: 2.1,
        roughness: 0.2
      })
    );
    uBar.position.set(bx, 4.65, 4.20);
    g.add(uBar);
    animHooks.rallyUplights.push({ mesh: uBar, phase: bx * 0.35 });
  }
  addMergedBoxesMesh(THREE, g, steelShellDetails, gunmetalMat, { uvScale: 3.0, castShadow: true, receiveShadow: true });

  // Subtle recessed architectural amber/crimson ground slot uplight framing the walk-in portal
  const portalGlowBar = new THREE.Mesh(
    new THREE.BoxGeometry(10.4, 0.08, 0.24),
    new THREE.MeshStandardMaterial({
      color: ARCH_PALETTE.rallyAmber,
      emissive: new THREE.Color(ARCH_PALETTE.rallyAmber),
      emissiveIntensity: 2.0,
      roughness: 0.2
    })
  );
  portalGlowBar.position.set(0, 0.28, 3.65);
  g.add(portalGlowBar);

  // ---------- THREE TOWERING 3D EXOSKELETON RIBBED CRIMSON "III" MONOLITH PILLARS ----------
  // Spaced at localX = -5.6, 0.0, +5.6 (envelope width 2.38m -> TWO 3.2m+ wide open walk-through aisles!)
  const monolithTex = makeRallyMonolithTexture(THREE);
  const monolithMat = new THREE.MeshStandardMaterial({
    map: monolithTex,
    emissiveMap: monolithTex,
    emissive: new THREE.Color(0xf0221c),
    emissiveIntensity: 1.45,
    roughness: 0.18,
    metalness: 0.45
  });
  const monolithExoskeleton = [];
  const monolithGlassSkins = [];
  const monolithPedestals = [];
  const amberEmissiveMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyAmber,
    emissive: new THREE.Color(ARCH_PALETTE.rallyAmber),
    emissiveIntensity: 2.0,
    roughness: 0.2
  });

  for (const mx of [-5.6, 0.0, 5.6]) {
    // Stepped dark basalt & gunmetal pedestal collar (width 2.48m — clear of collider [-6.85,-4.35]!)
    monolithPedestals.push({ x: mx, y: 0.44, z: 5.4, w: 2.52, h: 0.42, d: 2.02 });
    monolithExoskeleton.push({ x: mx, y: 0.74, z: 5.4, w: 2.40, h: 0.24, d: 1.90 });

    // Glowing recessed ribbed crimson core
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.04, 18.0, 1.44), monolithMat);
    pillar.position.set(mx, 9.85, 5.4);
    pillar.castShadow = true;
    g.add(pillar);

    // Reflective clearcoat glass enclosure wrapping the glowing crimson core
    monolithGlassSkins.push({ x: mx, y: 9.85, z: 5.4, w: 2.18, h: 17.9, d: 1.58 });

    // Heavy 3D brushed gunmetal steel exoskeleton corner columns + 6 horizontal structural tie-bands + crown cap!
    for (const cx of [-1.08, 1.08]) {
      for (const cz of [-0.78, 0.78]) {
        monolithExoskeleton.push({ x: mx + cx, y: 9.95, z: 5.4 + cz, w: 0.24, h: 18.4, d: 0.24 });
      }
    }
    for (let ty = 3.2; ty <= 18.2; ty += 3.0) {
      monolithExoskeleton.push({ x: mx, y: ty, z: 5.4, w: 2.38, h: 0.20, d: 1.78 });
    }
    monolithExoskeleton.push({ x: mx, y: 19.16, z: 5.4, w: 2.46, h: 0.34, d: 1.88 });

    const rimStrip = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.09, 0.14), amberEmissiveMat);
    rimStrip.position.set(mx, 0.88, 6.42);
    g.add(rimStrip);
  }
  addMergedBoxesMesh(THREE, g, monolithPedestals, obsidianMat, { uvScale: 2.0, castShadow: true, receiveShadow: true });
  addMergedBoxesMesh(THREE, g, monolithExoskeleton, gunmetalMat, { uvScale: 2.5, castShadow: true, receiveShadow: true });
  addMergedBoxesMesh(THREE, g, monolithGlassSkins, monolithGlassMat, { uvScale: 4.0, castShadow: false, receiveShadow: false });

  // ---------- CRISP ZERO-CLIP "F U E N T E S   R A L L Y" MARQUEE (21.8x3.75 via sign-factory.js!) ----------
  const rallyMarqueeTex = makeArchSignTexture(THREE, 21.8, 3.75, {
    bg: '#0b0b0d',
    bg2: '#16090b',
    border: '#cb1414',
    bezelColor: '#0e1015',
    hairlineY: 0.62,
    hairlineColor: '#483a34',
    paddingX: 0.10,
    lines: [
      {
        text: 'F U E N T E S   R A L L Y',
        weight: '800',
        fontFamily: '"JetBrains Mono", "Space Grotesk", monospace',
        color: '#f4f4f2',
        glow: '#f4f4f2',
        glowBlur: 20,
        y: 0.36
      },
      {
        text: 'PHOENIX, AZ  |  SAT DEC 19, 2026  |  8:00–11:59 PM MST',
        weight: '700',
        fontFamily: '"JetBrains Mono", monospace',
        color: '#ffb870',
        glow: '#cb1414',
        glowBlur: 10,
        y: 0.80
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

  // Cantilevered brushed-obsidian structural entry canopy w/ recessed steel soffit ribs & glowing amber downlight slots!
  const canopyBoxes = [
    { x: 0, y: 5.36, z: 6.8, w: 18.0, h: 0.38, d: 5.0 },
    { x: 0, y: 5.10, z: 9.25, w: 18.2, h: 0.18, d: 0.24 }
  ];
  for (let rx = -7.8; rx <= 7.81; rx += 2.6) {
    canopyBoxes.push({ x: rx, y: 5.14, z: 6.8, w: 0.18, h: 0.18, d: 4.8 });
  }
  addMergedBoxesMesh(THREE, g, canopyBoxes, gunmetalMat, { uvScale: 2.5, castShadow: true, receiveShadow: true });
  for (const sx of [-2.8, 2.8]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.18), amberEmissiveMat);
    slot.position.set(sx, 5.14, 7.8);
    g.add(slot);
  }

  // Sleek Crimson VIP / GA Entry Carpet + Chrome Stanchions cleanly framing BOTH 3.2m monolith walk aisles!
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

  const chromeMat = pbr.get('brushedSteel', { color: 0xe6eaf0, roughness: 0.16, metalness: 0.96 });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyCrimson,
    emissive: new THREE.Color(0x5a060b),
    emissiveIntensity: 0.55,
    roughness: 0.62
  });
  for (const sx of [-4.0, 4.0]) {
    for (let z = 8.0; z <= 16.6; z += 4.3) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.08, 10), chromeMat);
      base.position.set(sx, 0.28, z);
      g.add(base);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.15, 8), chromeMat);
      post.position.set(sx, 0.84, z);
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

  // Perimeter Crimson & Amber Tactical Beacons (Bloom-ready!)
  [[-18.0, 16.0], [18.0, 16.0], [-18.0, -16.0], [18.0, -16.0]].forEach(([bx, bz], idx) => {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.26, 1.4, 8), gunmetalMat);
    bollard.position.set(bx, 0.94, bz);
    g.add(bollard);
    const col = idx % 2 === 0 ? ARCH_PALETTE.rallyCrimson : ARCH_PALETTE.rallyAmber;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: new THREE.Color(col),
        emissiveIntensity: 2.2,
        roughness: 0.2
      })
    );
    cap.position.set(bx, 1.74, bz);
    g.add(cap);
    animHooks.beacons.push({ mesh: cap, phase: idx * Math.PI * 0.5 });
  });

  // Two Clean Sweeping Volumetric Night Spotlights
  const beamTexWhite = makeSearchlightBeamTexture(THREE, '255, 240, 224');
  const beamTexCrimson = makeSearchlightBeamTexture(THREE, '255, 76, 68');
  [
    { x: -12.4, y: 10.9, z: 1.6, tex: beamTexWhite, dir: 1, phase: 0.0 },
    { x: 12.4, y: 10.9, z: 1.6, tex: beamTexCrimson, dir: -1, phase: 1.9 }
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
  holoGroup.position.set(0, 21.8, 4.8);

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
  animHooks.rallyHolo = { group: holoGroup, band: holoBand, innerRing, outerRing, core: holoCore, baseY: 21.8 };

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
// - Last Exit Live (localX = +5.4): Warehouse District brick masonry + framed mural + recessed roll-up bay!
// - Delphica & Passage (localX = +13.2): Warm vintage plaster Thu mixer lounge w/ arched mullioned transom!

function buildNightlifeStorefronts(THREE, animHooks, shared) {
  const g = new THREE.Group();
  const pbr = shared.pbr;

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(36.0, 0.24, 16.5),
    pbr.createTiledVariant('concreteCurb', 7, 3, { color: 0xc2b09a, roughness: 0.82 })
  );
  pad.position.set(0, 0.12, 0.5);
  pad.receiveShadow = true;
  g.add(pad);

  // Real Sobel weathered red brick masonry PBR (crisp mortar depth & AO!)
  const brickWarmMat = pbr.createTiledVariant('redBrickMasonry', 2.4, 2.0, {
    color: 0xdca08c,
    roughness: 0.84,
    normalScale: 1.30
  });
  const brickDarkMat = pbr.createTiledVariant('redBrickMasonry', 2.4, 2.2, {
    color: 0x99655c,
    roughness: 0.86,
    normalScale: 1.35
  });
  const plasterMat = pbr.createTiledVariant('stuccoDesert', 2.5, 2.0, {
    color: 0xdac1a2,
    roughness: 0.80,
    normalScale: 0.90
  });
  const stoneTrimMat = pbr.createTiledVariant('concreteCurb', 2, 1, {
    color: 0xcfc1ad,
    roughness: 0.78
  });
  const trimDarkMat = pbr.get('brushedSteel', {
    color: 0x252329,
    roughness: 0.42,
    metalness: 0.78
  });
  const ceilingPlasterMat = pbr.createTiledVariant('stuccoStudioCity', 2, 2, {
    color: 0x3b3532,
    roughness: 0.84
  });
  const shopGlassMat = pbr.get('clearcoatGlass', {
    color: 0xffe4b8,
    opacity: 0.34,
    roughness: 0.06,
    clearcoat: 1.0,
    envMapIntensity: 1.5
  });
  const muralTex = makeStreetArtMuralTexture(THREE);

  // Helper: True 3D Recessed Historic Brick Upper Window Assembly (cast-stone sill + soldier lintel + 2x2 mullions + glass!)
  function addHistoricRecessedWindow(parent, wx, wy, wz, winW = 1.60, winH = 2.05) {
    // Deep recessed warm lit interior backing
    const litBack = new THREE.Mesh(
      new THREE.BoxGeometry(winW - 0.16, winH - 0.16, 0.10),
      new THREE.MeshStandardMaterial({
        color: 0xffd892,
        emissive: new THREE.Color(0xffb852),
        emissiveIntensity: 0.78,
        roughness: 0.35
      })
    );
    litBack.position.set(wx, wy, wz + 0.04);
    parent.add(litBack);

    // Physical clearcoat window glass
    const pane = new THREE.Mesh(new THREE.BoxGeometry(winW - 0.14, winH - 0.14, 0.04), shopGlassMat);
    pane.position.set(wx, wy, wz + 0.13);
    parent.add(pane);

    // Dark iron window frame surround + 2x2 grid mullions
    const frameBoxes = [
      { x: wx, y: wy + winH * 0.5, z: wz + 0.12, w: winW + 0.06, h: 0.10, d: 0.24 },
      { x: wx, y: wy - winH * 0.5, z: wz + 0.12, w: winW + 0.06, h: 0.10, d: 0.24 },
      { x: wx - winW * 0.5, y: wy, z: wz + 0.12, w: 0.10, h: winH, d: 0.24 },
      { x: wx + winW * 0.5, y: wy, z: wz + 0.12, w: 0.10, h: winH, d: 0.24 },
      { x: wx, y: wy, z: wz + 0.15, w: 0.06, h: winH - 0.12, d: 0.08 },
      { x: wx, y: wy + 0.14, z: wz + 0.15, w: winW - 0.12, h: 0.06, d: 0.08 }
    ];
    addMergedBoxesMesh(THREE, parent, frameBoxes, trimDarkMat, { uvScale: 1.5, castShadow: false, receiveShadow: true });

    // Projecting cast-stone sill & soldier-course stone header lintel
    const stoneBoxes = [
      { x: wx, y: wy - winH * 0.5 - 0.09, z: wz + 0.18, w: winW + 0.32, h: 0.14, d: 0.34 },
      { x: wx, y: wy + winH * 0.5 + 0.11, z: wz + 0.16, w: winW + 0.34, h: 0.18, d: 0.30 }
    ];
    addMergedBoxesMesh(THREE, parent, stoneBoxes, stoneTrimMat, { uvScale: 2.0, castShadow: true, receiveShadow: true });
  }

  // Helper to build a HOLLOW WALK-IN 2-story historic brick shop (open doorway localZ = +1.4, cavity 8.4m x 8.0m x 4.0m!)
  function buildHollowBrickVenue({ cx, mat, h2, title, sub, signBg, border, glow, awningCol, yellowAlleyNeon = false, timberTrim = false }) {
    const sg = new THREE.Group();
    sg.position.set(cx, 0.24, -2.6);

    // Side brick walls (strictly outside 8.4m interior width: at x = ±4.45)
    for (const wx of [-4.45, 4.45]) {
      const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.0, 8.4), mat);
      sideW.position.set(wx, 2.0, 0);
      sideW.castShadow = true;
      sideW.receiveShadow = true;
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
      frontP.castShadow = true;
      sg.add(frontP);

      // Cast-stone base plinth + decorative brick pilaster + recessed storefront side display window
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.56, 0.58), stoneTrimMat);
      plinth.position.set(px, 0.28, 4.08);
      sg.add(plinth);
    }

    // Articulated Doorway Surround Jambs & Timber/Steel Transom Header (strictly outside [-2.1, +2.1]!)
    const jambMat = timberTrim ? shared.timberMat : trimDarkMat;
    const portalTrim = [
      { x: -2.18, y: 2.0, z: 4.18, w: 0.16, h: 4.0, d: 0.36 },
      { x: 2.18, y: 2.0, z: 4.18, w: 0.16, h: 4.0, d: 0.36 },
      { x: 0, y: 3.96, z: 4.18, w: 4.56, h: 0.22, d: 0.38 }
    ];
    addMergedBoxesMesh(THREE, sg, portalTrim, jambMat, { uvScale: 2.0, castShadow: true, receiveShadow: true });

    // Solid 2nd-story historic brick upper level resting cleanly ABOVE y = 4.05m (clean dark ceiling underside!)
    const upper = new THREE.Mesh(
      new THREE.BoxGeometry(9.3, h2, 8.7),
      [mat, mat, mat, ceilingPlasterMat, mat, mat]
    );
    upper.position.set(0, 4.05 + h2 * 0.5, -0.05);
    upper.castShadow = true;
    upper.receiveShadow = true;
    sg.add(upper);

    // Corner brick pilasters + stepped corbel cornice + cast-stone parapet coping!
    const brickRelief = [
      { x: -4.45, y: (4.05 + h2) * 0.5, z: 4.26, w: 0.58, h: 4.05 + h2, d: 0.36 },
      { x: 4.45, y: (4.05 + h2) * 0.5, z: 4.26, w: 0.58, h: 4.05 + h2, d: 0.36 },
      { x: 0, y: 4.05 + h2 - 0.18, z: 4.38, w: 9.55, h: 0.36, d: 0.32 }
    ];
    // Brick dentil corbel blocks beneath cornice
    for (let dx = -4.0; dx <= 4.01; dx += 0.80) {
      brickRelief.push({ x: dx, y: 4.05 + h2 - 0.46, z: 4.42, w: 0.28, h: 0.24, d: 0.22 });
    }
    addMergedBoxesMesh(THREE, sg, brickRelief, mat, { uvScale: 3.0, castShadow: true, receiveShadow: true });

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(9.75, 0.36, 9.15), trimDarkMat);
    cornice.position.set(0, 4.05 + h2 + 0.18, -0.05);
    cornice.castShadow = true;
    sg.add(cornice);
    const coping = new THREE.Mesh(new THREE.BoxGeometry(9.92, 0.16, 9.32), stoneTrimMat);
    coping.position.set(0, 4.05 + h2 + 0.42, -0.05);
    sg.add(coping);

    // Rooftop screened HVAC mechanical unit
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 2.2), trimDarkMat);
    hvac.position.set(0.8, 4.05 + h2 + 0.68, -1.6);
    sg.add(hvac);

    // Upper floor recessed 3D historic windows (strict +0.10 proud of wall!)
    for (const wx of [-2.25, 2.25]) {
      addHistoricRecessedWindow(sg, wx, 4.05 + h2 * 0.54, 4.30, 1.56, Math.min(2.0, h2 * 0.54));
    }

    // Sloped metal-framed patio awning w/ diagonal iron tie-rods anchored into brick facade!
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.18, 2.0),
      new THREE.MeshStandardMaterial({ color: awningCol, roughness: 0.72, metalness: 0.18 })
    );
    awning.position.set(0, 4.05, 5.20);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    sg.add(awning);
    const awningValance = new THREE.Mesh(new THREE.BoxGeometry(8.66, 0.24, 0.10), trimDarkMat);
    awningValance.position.set(0, 3.78, 6.18);
    sg.add(awningValance);
    for (const rx of [-3.6, 3.6]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.15, 6), trimDarkMat);
      rod.position.set(rx, 4.72, 5.15);
      rod.rotation.x = -0.92;
      sg.add(rod);
    }

    // Zero-Clip Front Marquee (8.2x1.70 exact aspect match — fixes 113%/101% squash & 1.43x stretch from #163!)
    const marqueeTex = makeArchSignTexture(THREE, 8.2, 1.70, {
      bg: signBg,
      bg2: '#0e0b0d',
      border,
      bezelColor: '#1a1618',
      paddingX: 0.10,
      lines: [
        { text: title, color: '#ffffff', weight: '800', glow, glowBlur: 16 },
        { text: sub, color: border, weight: '700', fontFamily: '"JetBrains Mono", monospace' }
      ]
    });
    const marquee = createSignMesh(THREE, 8.2, 1.70, marqueeTex, {
      frameColor: 0x1c171a,
      emissiveIntensity: 0.96,
      doubleSided: false
    });
    marquee.position.set(0, 5.32, 4.66);
    sg.add(marquee);

    // Authentic Valley Bar Glowing YELLOW NEON Alley Blade Sign (#FFE135 — facing N Central Ave!)
    // Mounted on 3D iron wall brackets with Bloom-ready neon border tube + >= 12% side margins!
    if (yellowAlleyNeon) {
      const bladeW = 1.55;
      const bladeH = 3.30;
      const bladeTex = makeArchSignTexture(THREE, bladeW, bladeH, {
        bg: '#1c1708',
        bg2: '#100c04',
        border: '#ffe135',
        bezelColor: '#19150c',
        paddingX: 0.12,
        paddingY: 0.10,
        lines: [
          { text: 'VALLEY', color: '#ffe135', weight: '900', glow: '#ffe135', glowBlur: 24, maxFontPx: 190 },
          { text: 'BAR', color: '#fff8c2', weight: '900', glow: '#ffe135', glowBlur: 24, maxFontPx: 220 },
          { text: 'ALLEY →', color: '#ffae38', weight: '800', fontFamily: '"JetBrains Mono", monospace', maxFontPx: 130 }
        ]
      });
      const blade = createSignMesh(THREE, bladeW, bladeH, bladeTex, {
        frameColor: 0x181510,
        emissiveIntensity: 1.05,
        doubleSided: true
      });
      blade.rotation.y = Math.PI * 0.5;
      blade.position.set(-4.95, 4.85, 4.85);
      sg.add(blade);

      // 3D wrought-iron mounting brackets + glowing yellow neon edge accents
      const neonMat = new THREE.MeshStandardMaterial({
        color: ARCH_PALETTE.valleyYellowNeon,
        emissive: new THREE.Color(ARCH_PALETTE.valleyYellowNeon),
        emissiveIntensity: 2.2,
        roughness: 0.2
      });
      for (const by of [3.55, 6.15]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.95), trimDarkMat);
        bracket.position.set(-4.95, by, 4.35);
        sg.add(bracket);
      }
      const neonTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, bladeW + 0.18), neonMat);
      neonTop.position.set(-4.95, 6.66, 4.85);
      sg.add(neonTop);
      const neonBot = neonTop.clone();
      neonBot.position.y = 3.04;
      sg.add(neonBot);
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
    awningCol: 0x1d3830,
    timberTrim: true
  });

  // 3. Last Exit Live (Warehouse District brick masonry + framed mural + recessed roll-up garage bay!)
  {
    const sg = new THREE.Group();
    sg.position.set(5.4, 0.24, -2.6);
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.6, 5.8, 8.2), brickWarmMat);
    body.position.y = 2.9;
    body.castShadow = true;
    body.receiveShadow = true;
    sg.add(body);

    // Brick pilasters + parapet coping
    const pilasters = [
      { x: -3.65, y: 2.95, z: 4.15, w: 0.52, h: 5.9, d: 0.36 },
      { x: 3.65, y: 2.95, z: 4.15, w: 0.52, h: 5.9, d: 0.36 },
      { x: 0, y: 3.16, z: 4.24, w: 5.35, h: 0.24, d: 0.36 }
    ];
    addMergedBoxesMesh(THREE, sg, pilasters, brickWarmMat, { uvScale: 3.0, castShadow: true, receiveShadow: true });

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(7.95, 0.42, 8.55), trimDarkMat);
    cornice.position.y = 6.0;
    sg.add(cornice);
    const coping = new THREE.Mesh(new THREE.BoxGeometry(8.12, 0.14, 8.70), stoneTrimMat);
    coping.position.y = 6.26;
    sg.add(coping);

    // Framed Street-Art Mural Panel (+0.12 proud w/ dark steel border frame!)
    const muralFrame = new THREE.Mesh(new THREE.BoxGeometry(6.75, 2.28, 0.12), trimDarkMat);
    muralFrame.position.set(0, 4.52, 4.15);
    sg.add(muralFrame);
    const mural = new THREE.Mesh(
      new THREE.PlaneGeometry(6.55, 2.08),
      new THREE.MeshStandardMaterial({ map: muralTex, roughness: 0.65 })
    );
    mural.position.set(0, 4.52, 4.24);
    sg.add(mural);

    // Recessed roll-up garage bay w/ overhead slatted shutter drum + warm glowing live-music interior!
    const bayFrame = [
      { x: -2.52, y: 1.50, z: 4.20, w: 0.24, h: 3.0, d: 0.36 },
      { x: 2.52, y: 1.50, z: 4.20, w: 0.24, h: 3.0, d: 0.36 }
    ];
    addMergedBoxesMesh(THREE, sg, bayFrame, trimDarkMat, { uvScale: 2.0, castShadow: true, receiveShadow: true });
    const shutterDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 5.1, 10), shared.brushedSteelMat);
    shutterDrum.rotation.z = Math.PI * 0.5;
    shutterDrum.position.set(0, 2.86, 4.28);
    sg.add(shutterDrum);

    const stageGlow = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.8, 0.16),
      new THREE.MeshStandardMaterial({
        color: 0xff8a65,
        emissive: new THREE.Color(0xff5238),
        emissiveIntensity: 0.85,
        roughness: 0.22
      })
    );
    stageGlow.position.set(0, 1.45, 4.14);
    sg.add(stageGlow);

    // Zero-Clip 7.1x1.60 Marquee (eliminates 1.32x stretch flagged in #163!)
    const mTex = makeArchSignTexture(THREE, 7.1, 1.60, {
      bg: '#2e0e18',
      bg2: '#1a060c',
      border: '#ff5872',
      bezelColor: '#220b12',
      paddingX: 0.10,
      lines: [
        { text: 'LAST EXIT LIVE', color: '#ffffff', weight: '800', glow: '#ff3856', glowBlur: 16 },
        { text: 'FRI 8 PM · LIVE MUSIC PATIO', color: '#ff8a9c', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
      ]
    });
    const marquee = createSignMesh(THREE, 7.1, 1.60, mTex, { frameColor: 0x1c171a, emissiveIntensity: 0.94 });
    marquee.position.set(0, 6.95, 4.35);
    sg.add(marquee);
    g.add(sg);
  }

  // 4. Delphica & Passage Press (Warm vintage plaster Thu 8 PM Mixer w/ mullions, pilasters & cast-stone wainscot!)
  {
    const sg = new THREE.Group();
    sg.position.set(13.2, 0.24, -2.6);
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.4, 7.4, 8.2), plasterMat);
    body.position.y = 3.7;
    body.castShadow = true;
    body.receiveShadow = true;
    sg.add(body);

    // Plaster pilasters + cast-stone base wainscot + cornice & coping
    const plasterRelief = [
      { x: -3.55, y: 3.7, z: 4.15, w: 0.56, h: 7.4, d: 0.34 },
      { x: 3.55, y: 3.7, z: 4.15, w: 0.56, h: 7.4, d: 0.34 },
      { x: 0, y: 7.05, z: 4.22, w: 7.6, h: 0.36, d: 0.30 }
    ];
    addMergedBoxesMesh(THREE, sg, plasterRelief, plasterMat, { uvScale: 3.0, castShadow: true, receiveShadow: true });

    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(7.62, 0.72, 8.42), stoneTrimMat);
    wainscot.position.y = 0.36;
    sg.add(wainscot);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(7.85, 0.44, 8.62), trimDarkMat);
    cornice.position.y = 7.60;
    sg.add(cornice);

    // Recessed warm-glowing storefront bay with 3D mullion grid + clearcoat glass!
    const frontWin = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 2.75, 0.14),
      new THREE.MeshStandardMaterial({
        color: 0xffd17d,
        emissive: new THREE.Color(0xffb84d),
        emissiveIntensity: 0.78,
        roughness: 0.24
      })
    );
    frontWin.position.set(0, 1.92, 4.16);
    sg.add(frontWin);
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.75, 0.04), shopGlassMat);
    frontGlass.position.set(0, 1.92, 4.26);
    sg.add(frontGlass);

    const storeMullions = [
      { x: 0, y: 3.30, z: 4.26, w: 6.0, h: 0.14, d: 0.24 },
      { x: 0, y: 2.68, z: 4.28, w: 5.9, h: 0.08, d: 0.16 },
      { x: 0, y: 0.56, z: 4.26, w: 6.0, h: 0.16, d: 0.26 }
    ];
    for (const mx of [-2.94, -1.45, 0, 1.45, 2.94]) {
      storeMullions.push({ x: mx, y: 1.92, z: 4.28, w: 0.10, h: 2.78, d: 0.18 });
    }
    addMergedBoxesMesh(THREE, sg, storeMullions, trimDarkMat, { uvScale: 2.0, castShadow: false, receiveShadow: true });

    // Upper floor recessed vintage windows
    for (const wx of [-1.75, 1.75]) {
      addHistoricRecessedWindow(sg, wx, 5.75, 4.12, 1.45, 1.65);
    }

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(6.6, 0.20, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x73241f, roughness: 0.74 })
    );
    awning.position.set(0, 3.65, 5.00);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    sg.add(awning);

    // Zero-Clip 6.9x1.65 Marquee (eliminates 1.24x stretch flagged in #163!)
    const mTex = makeArchSignTexture(THREE, 6.9, 1.65, {
      bg: '#2b1b10',
      bg2: '#1a0f08',
      border: '#f5b853',
      bezelColor: '#21140b',
      paddingX: 0.10,
      lines: [
        { text: 'DELPHICA & PASSAGE', color: '#ffffff', weight: '800', glow: '#ffae38', glowBlur: 14 },
        { text: 'THU 8 PM · MIXER', color: '#f5b853', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
      ]
    });
    const marquee = createSignMesh(THREE, 6.9, 1.65, mTex, { frameColor: 0x1c171a, emissiveIntensity: 0.94 });
    marquee.position.set(0, 4.78, 4.56);
    sg.add(marquee);
    g.add(sg);
  }

  // Warm overhead bistro string lights + thin overhead dark catenary wire across patio promenade!
  const bulbGeo = new THREE.SphereGeometry(0.11, 8, 6);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe49c,
    emissive: new THREE.Color(0xffc966),
    emissiveIntensity: 2.1,
    roughness: 0.2
  });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1e, roughness: 0.7 });
  const wireSpan = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 31.2, 6), wireMat);
  wireSpan.rotation.z = Math.PI * 0.5;
  wireSpan.position.set(0, 4.72, 4.9);
  g.add(wireSpan);
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const bx = -15.2 + t * 30.4;
    const sag = Math.sin(t * Math.PI * 3) * 0.34;
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(bx, 4.65 - Math.abs(sag), 4.2 + (i % 2) * 1.4);
    g.add(bulb);
  }

  // Promenade street furniture strictly clear of Valley Bar (cx=-12.6) & Cornish Pasty (cx=-3.2) open doorways!
  for (const bx of [5.4, 13.2]) {
    const bench = createModernBench(THREE, shared);
    bench.position.set(bx, 0.24, 6.4);
    g.add(bench);
  }
  const nightBins = createTrashBinPair(THREE, shared);
  nightBins.position.set(-7.9, 0.24, 6.2);
  g.add(nightBins);
  for (const px of [-16.6, 1.2, 16.6]) {
    const planter = createDesertPlanter(THREE, shared, { width: 1.55, depth: 0.85 });
    planter.position.set(px, 0.24, 4.8);
    g.add(planter);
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
// Photo-Accurate Ned Kahn Prismatic Suns-Orange Kinetic Skin + 3D Steel Exoskeleton Buttresses
// + Mullioned Transparent Glass Entry Pavilion + Zero-Clip LED Video Wall!

function buildMortgageMatchupArena(THREE, animHooks, shared) {
  const g = new THREE.Group();
  const pbr = shared.pbr;

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(33.0, 0.24, 23.0),
    pbr.createTiledVariant('concreteCurb', 6, 4, { color: 0xc8b8a4, roughness: 0.82 })
  );
  pad.position.set(0, 0.12, 0);
  pad.receiveShadow = true;
  g.add(pad);

  const arenaSteelMat = pbr.get('brushedSteel', {
    color: 0x2a3140,
    roughness: 0.32,
    metalness: 0.86
  });
  const roofMetalMat = pbr.createTiledVariant('brushedSteel', 4, 2, {
    color: ARCH_PALETTE.arenaRoof,
    roughness: 0.36,
    metalness: 0.78
  });

  // Ned Kahn's shimmering prismatic Suns-orange kinetic aluminum-flap exterior skin + Sobel normal relief!
  const skinMaps = makeArenaPrismaticSkinMaps(THREE, pbr);
  const arenaDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(11.6, 12.2, 8.8, 36),
    new THREE.MeshStandardMaterial({
      map: skinMaps.map,
      normalMap: skinMaps.normalMap || undefined,
      normalScale: skinMaps.normalMap ? new THREE.Vector2(1.2, 1.2) : undefined,
      emissiveMap: skinMaps.map,
      emissive: new THREE.Color(0xff7824),
      emissiveIntensity: 0.24,
      roughness: 0.26,
      metalness: 0.78
    })
  );
  arenaDrum.scale.set(1.18, 1.0, 0.72);
  arenaDrum.position.set(0, 4.64, -1.0);
  arenaDrum.castShadow = true;
  arenaDrum.receiveShadow = true;
  g.add(arenaDrum);

  // 24 Real 3D Structural Steel Exoskeleton Buttress Ribs wrapping the elliptical arena drum!
  const ribGroup = new THREE.Group();
  ribGroup.position.set(0, 4.64, -1.0);
  const ribGeo = new THREE.BoxGeometry(0.32, 9.1, 0.56);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rx = Math.cos(a) * 12.05 * 1.18;
    const rz = Math.sin(a) * 12.05 * 0.72;
    const rib = new THREE.Mesh(ribGeo, arenaSteelMat);
    rib.position.set(rx, 0, rz);
    rib.rotation.y = -Math.atan2(rz / (0.72 * 0.72), rx / (1.18 * 1.18)) + Math.PI * 0.5;
    rib.castShadow = true;
    ribGroup.add(rib);
  }
  g.add(ribGroup);

  // Stepped brushed-steel concourse collar ring & overhanging eave fascia ring
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(12.0, 0.34, 8, 40), arenaSteelMat);
  collarRing.rotation.x = Math.PI * 0.5;
  collarRing.scale.set(1.18, 0.72, 1.0);
  collarRing.position.set(0, 9.0, -1.0);
  g.add(collarRing);

  const arenaRoof = new THREE.Mesh(
    new THREE.SphereGeometry(11.6, 36, 14, 0, Math.PI * 2, 0, Math.PI * 0.34),
    roofMetalMat
  );
  arenaRoof.scale.set(1.18, 0.40, 0.72);
  arenaRoof.position.set(0, 7.85, -1.0);
  g.add(arenaRoof);

  // Grand Transparent Clearcoat Glass Entry Pavilion on E Jefferson St w/ 3D Structural Steel Mullion Grid!
  const glassPavMat = pbr.get('clearcoatGlass', {
    color: 0x7cb2cc,
    opacity: 0.40,
    roughness: 0.06,
    metalness: 0.14,
    clearcoat: 1.0,
    envMapIntensity: 1.75
  });
  const glassPav = new THREE.Mesh(new THREE.BoxGeometry(17.0, 7.3, 3.8), glassPavMat);
  glassPav.position.set(0, 3.94, 8.2);
  g.add(glassPav);

  // Real 3D steel H-columns, mullions, transoms & cantilevered entrance canopy framing the Glass Pavilion
  const pavFrame = [
    // Overhanging brushed steel pavilion roof + fascia + cantilevered entry brow
    { x: 0, y: 7.82, z: 8.2, w: 18.2, h: 0.58, d: 4.9 },
    { x: 0, y: 3.45, z: 10.65, w: 12.6, h: 0.26, d: 1.45 },
    { x: 0, y: 5.40, z: 10.16, w: 17.4, h: 0.16, d: 0.22 },
    { x: 0, y: 0.36, z: 10.16, w: 17.4, h: 0.24, d: 0.28 }
  ];
  for (let mx = -8.5; mx <= 8.51; mx += 2.125) {
    const isMajor = Math.abs(mx) > 8.0 || Math.abs(mx) < 0.2 || Math.abs(Math.abs(mx) - 4.25) < 0.2;
    pavFrame.push({ x: mx, y: 3.95, z: 10.16, w: isMajor ? 0.24 : 0.12, h: 7.45, d: isMajor ? 0.34 : 0.22 });
  }
  for (const sx of [-8.55, 8.55]) {
    for (const mz of [6.4, 8.2, 10.0]) {
      pavFrame.push({ x: sx, y: 3.95, z: mz, w: 0.22, h: 7.45, d: 0.22 });
    }
  }
  addMergedBoxesMesh(THREE, g, pavFrame, arenaSteelMat, { uvScale: 2.5, castShadow: true, receiveShadow: true });

  // Glowing Suns-orange architectural LED trim along pavilion brow
  const sunsGlow = new THREE.Mesh(
    new THREE.BoxGeometry(17.8, 0.14, 0.16),
    new THREE.MeshStandardMaterial({
      color: ARCH_PALETTE.arenaOrange,
      emissive: new THREE.Color(ARCH_PALETTE.arenaOrange),
      emissiveIntensity: 1.9,
      roughness: 0.2
    })
  );
  sunsGlow.position.set(0, 7.52, 10.62);
  g.add(sunsGlow);

  // Zero-Clip Architectural LED Video Marquee inside the Glass Pavilion (15.2x2.75 exact aspect match!)
  const arenaSignTex = makeArchSignTexture(THREE, 15.2, 2.75, {
    bg: '#151b28',
    bg2: '#0e131d',
    border: '#ff9e2c',
    bezelColor: '#1e2432',
    paddingX: 0.10,
    lines: [
      { text: 'MORTGAGE MATCHUP CENTER', color: '#ffffff', weight: '800', glow: '#f26522', glowBlur: 16 },
      { text: 'SAT DEC 19 · AZ vs ARKANSAS 4:30 PM · 201 E JEFFERSON ST', color: '#ffc875', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const arenaSign = createSignMesh(THREE, 15.2, 2.75, arenaSignTex, {
    frameColor: 0x1e2432,
    emissiveIntensity: 0.92,
    doubleSided: true
  });
  arenaSign.position.set(0, 4.95, 9.65);
  g.add(arenaSign);

  // Plaza benches flanking Jefferson St entrance
  for (const bx of [-10.8, 10.8]) {
    const bench = createModernBench(THREE, shared);
    bench.position.set(bx, 0.24, 10.2);
    g.add(bench);
  }

  for (const [px, pz] of [[-14.5, 9.5], [14.5, 9.5], [-14.5, -9.5], [14.5, -9.5]]) {
    const palm = createPalmTree(THREE, shared, { height: 7.8, scale: 0.90, seed: Math.round(px * 7 + pz * 13) + 860 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  return g;
}

// ============================================================================
// TRUE-COMPASS PHOENIX STREET GRID, VALLEY METRO LIGHT RAIL & DOWNTOWN FURNITURE
// ============================================================================

function buildPhoenixStreetGrid(THREE, animHooks, shared) {
  const g = new THREE.Group();
  g.name = 'PhoenixStreetGrid';
  const pbr = shared.pbr;

  const stdRoadTex = makeBoulevardRoadTexture(THREE, { stealth: false });
  const lightRailRoadTex = makeBoulevardRoadTexture(THREE, { lightRail: true });
  const stealthRoadTex = makeBoulevardRoadTexture(THREE, { stealth: true });
  const ixTex = makeIntersectionTexture(THREE, { compass: false });
  const compassIxTex = makeIntersectionTexture(THREE, { compass: true });

  const roadNormalBase = pbr.textures.asphaltRoad.normalMap;
  const roadRoughBase = pbr.textures.asphaltRoad.roughnessMap;
  const roadAoBase = pbr.textures.asphaltRoad.aoMap;

  const ixMat = new THREE.MeshStandardMaterial({
    map: ixTex,
    normalMap: cloneTextureRepeat(roadNormalBase, 2, 2),
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: cloneTextureRepeat(roadRoughBase, 2, 2),
    aoMap: cloneTextureRepeat(roadAoBase, 2, 2),
    aoMapIntensity: 0.48,
    roughness: 0.94,
    envMapIntensity: 0.20,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const compassIxMat = new THREE.MeshStandardMaterial({
    map: compassIxTex,
    normalMap: cloneTextureRepeat(roadNormalBase, 2, 2),
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: cloneTextureRepeat(roadRoughBase, 2, 2),
    roughness: 0.92,
    envMapIntensity: 0.20,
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

  // 2. Non-overlapping Drivable Road Segments w/ Real PBR Asphalt Normal/Roughness/AO Relief!
  function addRoadSegment(x1, z1, x2, z2, width = 10.4, { stealth = false, lightRail = false, yOffset = 0.016 } = {}) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return;
    const angle = Math.atan2(dx, dz);
    const repY = Math.max(1, Math.round(len / 16));

    const baseTex = stealth ? stealthRoadTex : lightRail ? lightRailRoadTex : stdRoadTex;
    const rTex = cloneTextureRepeat(baseTex, 1, repY);
    const nTex = cloneTextureRepeat(roadNormalBase, 1, repY);
    const rgTex = cloneTextureRepeat(roadRoughBase, 1, repY);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(width, len),
      new THREE.MeshStandardMaterial({
        map: rTex,
        normalMap: nTex,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: rgTex,
        roughness: 0.94,
        envMapIntensity: 0.20,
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

  // Southeast Classified Desert Access Road (tucks cleanly into N 3rd & E Jefferson intersection at (52, 30)!)
  addRoadSegment(52.0, 30.0, 110.0, 87.5, 10.4, { stealth: true, yOffset: 0.012 });
  const rallyTurnPad = new THREE.Mesh(
    new THREE.CircleGeometry(7.2, 24),
    pbr.createTiledVariant('asphaltRoad', 2, 2, {
      color: 0x808088,
      roughness: 0.94,
      envMapIntensity: 0.20,
      normalScale: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    })
  );
  rallyTurnPad.rotation.x = -Math.PI / 2;
  rallyTurnPad.position.set(110.0, 0.022, 87.5);
  g.add(rallyTurnPad);
  addRoadSegment(110.0, 87.5, 110.0, 100.2, 11.2, { stealth: true, yOffset: 0.016 });

  // ---------- VALLEY METRO LIGHT RAIL CATENARY POLES + OVERHEAD WIRES + CENTRAL STATION SHELTER ----------
  // Poles placed strictly at x = ±5.95 (well outside [-5.2, +5.2] roadbed & x = ±2.95 traffic lanes!)
  // Overhead contact & messenger wires ride high at y = 6.25m..6.95m (clear of ALL vehicles!)
  const catenarySteelMat = shared.brushedSteelMat;
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.65, metalness: 0.35, envMapIntensity: 0.35 });
  const catZPositions = [-63, -40, -14, 15, 42];
  for (const cz of catZPositions) {
    for (const side of [-1, 1]) {
      const px = side * 5.95;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 0.45, 8), shared.concreteCurbMat);
      base.position.set(px, 0.22, cz);
      g.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 7.2, 8), catenarySteelMat);
      pole.position.set(px, 3.60, cz);
      pole.castShadow = true;
      g.add(pole);
      // Tapered horizontal cantilever arm arching over the center rail corridor
      const arm = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.10, 0.10), catenarySteelMat);
      arm.position.set(px - side * 2.75, 6.75, cz);
      g.add(arm);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.06, 0.06), catenarySteelMat);
      strut.position.set(px - side * 1.55, 6.32, cz);
      strut.rotation.z = side * 0.26;
      g.add(strut);
    }
  }
  // Longitudinal overhead contact & messenger catenary wires along N Central Ave (x = ±0.72)
  for (const wx of [-0.72, 0.72]) {
    const contactWire = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 114, 6), wireMat);
    contactWire.rotation.x = Math.PI * 0.5;
    contactWire.position.set(wx, 6.28, -9);
    g.add(contactWire);
    const messengerWire = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 114, 6), wireMat);
    messengerWire.rotation.x = Math.PI * 0.5;
    messengerWire.position.set(wx, 6.82, -9);
    g.add(messengerWire);
  }

  // Upgraded Sleek Valley Metro Light Rail Station Shelter Canopy beside Central Station (x = -6.4, z = -28)
  const railCanopyMat = pbr.get('brushedSteel', { color: 0xd8e2ec, roughness: 0.28, metalness: 0.80 });
  const railPlatform = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 11.4), shared.concreteCurbMat);
  railPlatform.position.set(-6.45, 0.11, -28);
  railPlatform.receiveShadow = true;
  g.add(railPlatform);

  const railShelter = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.18, 10.8), railCanopyMat);
  railShelter.position.set(-6.35, 3.65, -28);
  railShelter.castShadow = true;
  g.add(railShelter);
  // Subtle curved fascia rib + transparent glass windscreen panel along back of shelter
  const railGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 2.4, 8.2),
    pbr.get('clearcoatGlass', { color: 0x9ac6dc, opacity: 0.36, clearcoat: 1.0 })
  );
  railGlass.position.set(-7.15, 1.55, -28);
  g.add(railGlass);
  for (const rz of [-32.2, -28.0, -23.8]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.55, 8), shared.lampPoleMat);
    post.position.set(-7.05, 1.88, rz);
    g.add(post);
  }
  const stationBench = createModernBench(THREE, shared);
  stationBench.rotation.y = Math.PI * 0.5;
  stationBench.position.set(-6.55, 0.22, -28);
  g.add(stationBench);

  // Zero-Clip 5.2x0.85 Valley Metro Station Sign (fixes 109% squash & 1.34x stretch flagged in #163!)
  const vmSignTex = makeArchSignTexture(THREE, 5.2, 0.85, {
    bg: '#0e3566',
    bg2: '#072042',
    border: '#55c6ff',
    bezelColor: '#0b264a',
    paddingX: 0.10,
    lines: [{ text: 'VALLEY METRO RAIL · CENTRAL STATION', color: '#ffffff', weight: '800' }]
  });
  const vmSign = createSignMesh(THREE, 5.2, 0.85, vmSignTex, { frameColor: 0x0b264a, emissiveIntensity: 0.86, doubleSided: true });
  vmSign.rotation.y = Math.PI * 0.5;
  vmSign.position.set(-6.35, 4.22, -28);
  g.add(vmSign);

  // ---------- CRISP CONCRETE SIDEWALK CURBS ALONG DOWNTOWN BLOCK EDGES (ZERO LANE INTRUSION!) ----------
  const curbBoxes = [
    // East edge of N Central Ave between E Polk & E Washington (x = +5.65)
    { x: 5.65, y: 0.09, z: -26.5, w: 0.45, h: 0.18, d: 36.0 },
    // West edge of N 3rd St between E Polk & E Washington (x = +46.35)
    { x: 46.35, y: 0.09, z: -26.5, w: 0.45, h: 0.18, d: 36.0 },
    // North edge of E Washington St between Central & 3rd St (z = -5.95)
    { x: 26.0, y: 0.09, z: -5.95, w: 37.0, h: 0.18, d: 0.45 },
    // South edge of E Washington St bordering Patriots Square Park (z = +5.95)
    { x: 26.0, y: 0.09, z: 5.95, w: 37.0, h: 0.18, d: 0.45 },
    // North edge of E Jefferson St bordering Patriots Square Park (z = +24.35)
    { x: 26.0, y: 0.09, z: 24.35, w: 37.0, h: 0.18, d: 0.45 },
    // East & West sidewalk edges of N Central Ave south of Washington (x = ±5.65, z = 8..23)
    { x: 5.65, y: 0.09, z: 15.5, w: 0.45, h: 0.18, d: 15.5 },
    { x: -5.65, y: 0.09, z: 15.5, w: 0.45, h: 0.18, d: 15.5 }
  ];
  addMergedBoxesMesh(THREE, g, curbBoxes, shared.concreteCurbMat, { uvScale: 4.0, castShadow: false, receiveShadow: true });

  // 3. Crisp Zero-Clip Asphalt-Painted Street Names & Boulevard Route Labels (strict y = 0.068!)
  function addPaintedLabel(x, z, w, h, rotY, text, opts = {}) {
    const tex = makePaintedStreetLabelTexture(THREE, text, { ...opts, meshWidth: w, meshHeight: h });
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

  // W POLK ST rotated Math.PI so it reads right-side-up when approaching Central Station Garage Southbound!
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

  // 4. Upgraded Dual-Chord Steel Truss Overhead SR-51 North Highway Portal Gantry (clearance 6.2m!)
  const sr51Gantry = new THREE.Group();
  sr51Gantry.position.set(52, 0, -68);
  const gPoleMat = shared.brushedSteelMat;
  for (const gx of [-6.8, 6.8]) {
    const footing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.95), shared.concreteCurbMat);
    footing.position.set(gx, 0.27, 0);
    sr51Gantry.add(footing);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.26, 7.9, 10), gPoleMat);
    p.position.set(gx, 3.95, 0);
    p.castShadow = true;
    sr51Gantry.add(p);
  }
  // Dual-chord steel box truss cross-beam
  const trussBoxes = [
    { x: 0, y: 7.75, z: 0, w: 14.1, h: 0.18, d: 0.28 },
    { x: 0, y: 6.75, z: 0, w: 14.1, h: 0.18, d: 0.28 }
  ];
  for (let tx = -6.0; tx <= 6.01; tx += 1.5) {
    trussBoxes.push({ x: tx, y: 7.25, z: 0, w: 0.10, h: 0.96, d: 0.12 });
  }
  addMergedBoxesMesh(THREE, sr51Gantry, trussBoxes, gPoleMat, { uvScale: 2.0, castShadow: true, receiveShadow: true });

  const sr51SignTex = makeArchSignTexture(THREE, 12.2, 2.25, {
    bg: '#0c5c39',
    bg2: '#073d25',
    border: '#f4f8f5',
    bezelColor: '#0a3d27',
    paddingX: 0.10,
    lines: [
      { text: 'SR-51 NORTH  ↑  BILTMORE / CAMELBACK RD', color: '#ffffff', weight: '800' },
      { text: 'SONESTA SELECT CAMELBACK (6.3 MI) · FREE F-150 LOT', color: '#b2ffd9', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const sr51Sign = createSignMesh(THREE, 12.2, 2.25, sr51SignTex, {
    frameColor: 0x0a3d27,
    emissiveIntensity: 0.86,
    doubleSided: true
  });
  sr51Sign.position.set(0, 7.25, 0);
  sr51Gantry.add(sr51Sign);
  g.add(sr51Gantry);

  // 5. Downtown Zero-Clip Street-Corner Blade Signs (readable from inside the F-150 cab!)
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
    animHooks.walkLegMeshes.push(mesh);
    const holder = new THREE.Group();
    holder.position.set((x1 + x2) * 0.5, 0.074, (z1 + z2) * 0.5);
    holder.rotation.y = angle + Math.PI;
    holder.add(mesh);
    g.add(holder);
  }

  addWalkLeg(-8.0, -45.4, 45.2, -45.4);
  addWalkLeg(45.2, -45.4, 45.2, -16.5);
  addWalkLeg(45.2, -16.5, 39.5, -16.5);

  // Zero-Clip 4.8x1.20 Walking Route Pylon Sign (fixes 87% cramp flagged in #163!)
  const walkSignTex = makeArchSignTexture(THREE, 4.8, 1.20, {
    bg: '#08292b',
    bg2: '#04181a',
    border: '#2af5e6',
    bezelColor: '#0b3438',
    paddingX: 0.10,
    lines: [
      { text: '6-MIN WALK → PCC NORTH', color: '#6efffa', weight: '800', glow: '#1ee5d8', glowBlur: 12 },
      { text: 'CENTRAL STATION → POLK → 3RD ST', color: '#e6fffd', weight: '700', fontFamily: '"JetBrains Mono", monospace' }
    ]
  });
  const walkPylonPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.10, 3.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x164a4d, metalness: 0.72, roughness: 0.35 })
  );
  walkPylonPost.position.set(7.6, 1.6, -44.2);
  g.add(walkPylonPost);
  const walkPylonSign = createSignMesh(THREE, 4.8, 1.20, walkSignTex, { emissiveIntensity: 0.92, doubleSided: true });
  walkPylonSign.position.set(7.6, 3.55, -44.2);
  g.add(walkPylonSign);

  // 7. Sunlit Downtown CityScape / Patriots Square Park (East of Central Ave between Washington & Jefferson)
  const parkPad = new THREE.Mesh(
    new THREE.BoxGeometry(36.0, 0.16, 16.0),
    pbr.createTiledVariant('concreteCurb', 7, 3, { color: ARCH_PALETTE.sidewalk, roughness: 0.82 })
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

  // Sleek Downtown Street Furniture along Patriots Square Park & N Central Ave Sidewalk (ZERO lane intrusion!)
  for (const [bx, bz, rot] of [
    [18.0, 8.2, 0], [26.0, 8.2, 0], [34.0, 8.2, 0],
    [18.0, 21.8, Math.PI], [34.0, 21.8, Math.PI],
    [7.0, -34.0, Math.PI * 0.5], [7.0, -18.0, Math.PI * 0.5]
  ]) {
    const bench = createModernBench(THREE, shared);
    bench.position.set(bx, 0.16, bz);
    bench.rotation.y = rot;
    g.add(bench);
  }
  for (const [tx, tz] of [[10.5, 8.2], [41.5, 8.2], [7.0, -26.0], [-6.6, -15.5]]) {
    const bins = createTrashBinPair(THREE, shared);
    bins.position.set(tx, 0.16, tz);
    g.add(bins);
  }
  for (const [px, pz, rot] of [
    [10.2, 15.0, Math.PI * 0.5], [41.8, 15.0, Math.PI * 0.5],
    [7.2, -40.5, Math.PI * 0.5], [7.2, -11.5, Math.PI * 0.5]
  ]) {
    const planter = createDesertPlanter(THREE, shared, { width: 2.2, depth: 0.95 });
    planter.position.set(px, 0.16, pz);
    planter.rotation.y = rot;
    g.add(planter);
  }

  for (const [px, pz] of [[14, 12], [38, 12], [14, 18], [38, 18]]) {
    const palm = createPalmTree(THREE, shared, { height: 7.6, scale: 0.88, seed: px * 11 + pz * 7 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  // 8. Roadside Crimson Reflector Bollards along the SE Classified Access Road to Fuentes Rally III
  const bollardMat = shared.darkSteelMat;
  const redBeaconMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyCrimson,
    emissive: new THREE.Color(ARCH_PALETTE.rallyCrimson),
    emissiveIntensity: 2.0,
    roughness: 0.2
  });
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
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 1.1, 8), bollardMat);
      post.position.set(bx, 0.55, bz);
      g.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), redBeaconMat);
      cap.position.set(bx, 1.18, bz);
      g.add(cap);
    }
  }

  // 9. Palms & Architectural Streetlamps framing the Arrival Corridor & Regional Boulevards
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
// AGGRESSIVE STATIC GEOMETRY MERGER, SIGN ATLAS PACKER & SHADOW CASTER BUDGETER
// ============================================================================

function fallbackMergeGeometries(THREE, geos) {
  if (!Array.isArray(geos) || geos.length === 0) return null;
  const prepared = [];
  let totalVerts = 0;
  for (let i = 0; i < geos.length; i++) {
    const raw = geos[i];
    if (!raw || !raw.attributes?.position || raw.attributes.position.count === 0) continue;
    const g = raw.index ? raw.toNonIndexed() : raw;
    prepared.push(g);
    totalVerts += g.attributes.position.count;
  }
  if (prepared.length === 0 || totalVerts === 0) return null;
  if (prepared.length === 1) {
    const single = prepared[0].clone();
    single.computeBoundingBox();
    single.computeBoundingSphere();
    return single;
  }

  const first = prepared[0];
  const attrNames = Object.keys(first.attributes);
  const buffers = {};
  for (let a = 0; a < attrNames.length; a++) {
    const name = attrNames[a];
    const attr0 = first.attributes[name];
    buffers[name] = {
      itemSize: attr0.itemSize,
      normalized: Boolean(attr0.normalized),
      array: new Float32Array(totalVerts * attr0.itemSize)
    };
  }

  let vertOffset = 0;
  for (let i = 0; i < prepared.length; i++) {
    const g = prepared[i];
    const vCount = g.attributes.position.count;
    for (let a = 0; a < attrNames.length; a++) {
      const name = attrNames[a];
      const buf = buffers[name];
      const attr = g.attributes[name];
      const dst = buf.array;
      const base = vertOffset * buf.itemSize;
      if (attr && attr.itemSize === buf.itemSize) {
        if (attr.isInterleavedBufferAttribute || !(attr.array instanceof Float32Array)) {
          for (let v = 0; v < vCount; v++) {
            const o = base + v * buf.itemSize;
            dst[o] = attr.getX(v);
            if (buf.itemSize > 1) dst[o + 1] = attr.getY(v);
            if (buf.itemSize > 2) dst[o + 2] = attr.getZ(v);
            if (buf.itemSize > 3) dst[o + 3] = attr.getW(v);
          }
        } else {
          dst.set(attr.array.subarray(0, vCount * buf.itemSize), base);
        }
      }
    }
    vertOffset += vCount;
  }

  for (let i = 0; i < prepared.length; i++) {
    if (prepared[i] !== geos[i]) prepared[i].dispose();
  }

  const merged = new THREE.BufferGeometry();
  for (let a = 0; a < attrNames.length; a++) {
    const name = attrNames[a];
    const buf = buffers[name];
    merged.setAttribute(name, new THREE.BufferAttribute(buf.array, buf.itemSize, buf.normalized));
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function mergeGeosSafe(THREE, geos) {
  if (!Array.isArray(geos) || geos.length === 0) return null;
  if (geos.length === 1) {
    const single = geos[0].clone();
    single.computeBoundingBox();
    single.computeBoundingSphere();
    return single;
  }
  if (typeof addonMergeGeometries === 'function') {
    try {
      const res = addonMergeGeometries(geos, false);
      if (res && res.attributes?.position && res.attributes.position.count > 0) {
        res.computeBoundingBox();
        res.computeBoundingSphere();
        return res;
      }
    } catch (_err) {
      // Fall through cleanly to fallbackMergeGeometries
    }
  }
  return fallbackMergeGeometries(THREE, geos);
}

function sliceNonIndexedGeometry(THREE, nonIdxGeo, start, count) {
  const posAttr = nonIdxGeo.attributes?.position;
  if (!posAttr || count <= 0 || start < 0 || start + count > posAttr.count) return null;
  const sub = new THREE.BufferGeometry();
  const attrKeys = ['position', 'normal', 'uv', 'uv1', 'color'];
  for (let i = 0; i < attrKeys.length; i++) {
    const k = attrKeys[i];
    const src = nonIdxGeo.attributes[k];
    if (!src) continue;
    const itemSize = src.itemSize;
    const out = new Float32Array(count * itemSize);
    if (src.isInterleavedBufferAttribute || !(src.array instanceof Float32Array)) {
      for (let v = 0; v < count; v++) {
        const idx = start + v;
        const o = v * itemSize;
        out[o] = src.getX(idx);
        if (itemSize > 1) out[o + 1] = src.getY(idx);
        if (itemSize > 2) out[o + 2] = src.getZ(idx);
        if (itemSize > 3) out[o + 3] = src.getW(idx);
      }
    } else {
      out.set(src.array.subarray(start * itemSize, (start + count) * itemSize));
    }
    sub.setAttribute(k, new THREE.Float32BufferAttribute(out, itemSize));
  }
  return sub;
}

function flipGeometryWinding(geo) {
  const pos = geo.attributes?.position;
  if (!pos || pos.count < 3) return;
  const attrNames = Object.keys(geo.attributes);
  for (let a = 0; a < attrNames.length; a++) {
    const attr = geo.attributes[attrNames[a]];
    const arr = attr.array;
    const stride = attr.itemSize;
    for (let v = 0; v + 2 < pos.count; v += 3) {
      const i1 = (v + 1) * stride;
      const i2 = (v + 2) * stride;
      for (let c = 0; c < stride; c++) {
        const tmp = arr[i1 + c];
        arr[i1 + c] = arr[i2 + c];
        arr[i2 + c] = tmp;
      }
    }
    attr.needsUpdate = true;
  }
}

function transformAndSanitizeGeo(THREE, rawGeo, localMat) {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  const posAttr = geo.attributes?.position;
  if (!posAttr || posAttr.count === 0) {
    geo.dispose();
    return null;
  }
  geo.clearGroups();
  geo.applyMatrix4(localMat);

  const det = localMat.determinant();
  if (det < 0) {
    flipGeometryWinding(geo);
    geo.computeVertexNormals();
  } else if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }

  // Validate positions have zero NaNs/Infinities
  const pArr = geo.attributes.position.array;
  for (let i = 0; i < pArr.length; i++) {
    if (!Number.isFinite(pArr[i])) {
      geo.dispose();
      return null;
    }
  }

  // Ensure clean Float32Array normals with zero NaNs
  const vCount = geo.attributes.position.count;
  const nSrc = geo.attributes.normal;
  const nArr = new Float32Array(vCount * 3);
  if (nSrc && nSrc.count >= vCount) {
    for (let v = 0; v < vCount; v++) {
      let nx = nSrc.getX(v);
      let ny = nSrc.getY(v);
      let nz = nSrc.getZ(v);
      const len = Math.hypot(nx, ny, nz);
      if (!Number.isFinite(len) || len < 1e-6) {
        nx = 0; ny = 1; nz = 0;
      } else {
        nx /= len; ny /= len; nz /= len;
      }
      nArr[v * 3] = nx;
      nArr[v * 3 + 1] = ny;
      nArr[v * 3 + 2] = nz;
    }
  } else {
    for (let v = 0; v < vCount; v++) {
      nArr[v * 3 + 1] = 1;
    }
  }
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nArr, 3));

  // Ensure clean Float32Array uv
  const uSrc = geo.attributes.uv;
  const uArr = new Float32Array(vCount * 2);
  if (uSrc && uSrc.count >= vCount) {
    for (let v = 0; v < vCount; v++) {
      const u = uSrc.getX(v);
      const vv = uSrc.getY(v);
      uArr[v * 2] = Number.isFinite(u) ? u : 0;
      uArr[v * 2 + 1] = Number.isFinite(vv) ? vv : 0;
    }
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uArr, 2));

  // Ensure plain Float32BufferAttribute for position
  if (!(geo.attributes.position.array instanceof Float32Array) || geo.attributes.position.isInterleavedBufferAttribute) {
    const pCopy = new Float32Array(vCount * 3);
    for (let v = 0; v < vCount; v++) {
      pCopy[v * 3] = geo.attributes.position.getX(v);
      pCopy[v * 3 + 1] = geo.attributes.position.getY(v);
      pCopy[v * 3 + 2] = geo.attributes.position.getZ(v);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pCopy, 3));
  }

  // Strip any unexpected attributes (keep optional color / uv1 only when valid)
  const keep = new Set(['position', 'normal', 'uv', 'uv1', 'color']);
  for (const attrName of Object.keys(geo.attributes)) {
    if (!keep.has(attrName)) geo.deleteAttribute(attrName);
  }
  return geo;
}

function finalizeBucketGeoAttributes(THREE, geo, { needsColor = false, bakeRgb = null, needsUv1 = false } = {}) {
  const vCount = geo.attributes.position.count;
  if (needsColor) {
    const r = bakeRgb ? bakeRgb[0] : 1;
    const g = bakeRgb ? bakeRgb[1] : 1;
    const b = bakeRgb ? bakeRgb[2] : 1;
    const existing = geo.attributes.color;
    const cArr = new Float32Array(vCount * 3);
    if (existing && existing.count >= vCount) {
      for (let v = 0; v < vCount; v++) {
        cArr[v * 3] = existing.getX(v) * r;
        cArr[v * 3 + 1] = existing.getY(v) * g;
        cArr[v * 3 + 2] = existing.getZ(v) * b;
      }
    } else {
      for (let v = 0; v < vCount; v++) {
        cArr[v * 3] = r;
        cArr[v * 3 + 1] = g;
        cArr[v * 3 + 2] = b;
      }
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cArr, 3));
  } else if (geo.attributes.color) {
    geo.deleteAttribute('color');
  }

  if (needsUv1) {
    const existingUv1 = geo.attributes.uv1;
    const uv1Arr = new Float32Array(vCount * 2);
    const src = existingUv1 && existingUv1.count >= vCount ? existingUv1 : geo.attributes.uv;
    for (let v = 0; v < vCount; v++) {
      uv1Arr[v * 2] = src.getX(v);
      uv1Arr[v * 2 + 1] = src.getY(v);
    }
    geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1Arr, 2));
  } else if (geo.attributes.uv1) {
    geo.deleteAttribute('uv1');
  }
  return geo;
}

function createMaxRectsBin(atlasW, atlasH, margin) {
  return {
    width: atlasW,
    height: atlasH,
    freeRects: [{ x: margin, y: margin, w: atlasW - margin, h: atlasH - margin }]
  };
}

function tryPlaceMaxRects(bin, slotW, slotH) {
  let bestIdx = -1;
  let bestShort = Infinity;
  let bestLong = Infinity;
  let bestX = 0;
  let bestY = 0;

  for (let i = 0; i < bin.freeRects.length; i++) {
    const fr = bin.freeRects[i];
    if (slotW <= fr.w && slotH <= fr.h) {
      const remW = fr.w - slotW;
      const remH = fr.h - slotH;
      const shortSide = Math.min(remW, remH);
      const longSide = Math.max(remW, remH);
      if (shortSide < bestShort || (shortSide === bestShort && longSide < bestLong)) {
        bestShort = shortSide;
        bestLong = longSide;
        bestIdx = i;
        bestX = fr.x;
        bestY = fr.y;
      }
    }
  }
  if (bestIdx === -1) return null;

  const placed = { x: bestX, y: bestY, w: slotW, h: slotH };
  const nextFree = [];
  for (let i = 0; i < bin.freeRects.length; i++) {
    const fr = bin.freeRects[i];
    if (
      placed.x >= fr.x + fr.w ||
      placed.x + placed.w <= fr.x ||
      placed.y >= fr.y + fr.h ||
      placed.y + placed.h <= fr.y
    ) {
      nextFree.push(fr);
      continue;
    }
    if (placed.x > fr.x) {
      nextFree.push({ x: fr.x, y: fr.y, w: placed.x - fr.x, h: fr.h });
    }
    if (placed.x + placed.w < fr.x + fr.w) {
      nextFree.push({
        x: placed.x + placed.w,
        y: fr.y,
        w: (fr.x + fr.w) - (placed.x + placed.w),
        h: fr.h
      });
    }
    if (placed.y > fr.y) {
      nextFree.push({ x: fr.x, y: fr.y, w: fr.w, h: placed.y - fr.y });
    }
    if (placed.y + placed.h < fr.y + fr.h) {
      nextFree.push({
        x: fr.x,
        y: placed.y + placed.h,
        w: fr.w,
        h: (fr.y + fr.h) - (placed.y + placed.h)
      });
    }
  }

  const pruned = [];
  for (let i = 0; i < nextFree.length; i++) {
    const a = nextFree[i];
    if (a.w <= 0 || a.h <= 0) continue;
    let contained = false;
    for (let j = 0; j < nextFree.length; j++) {
      if (i === j) continue;
      const b = nextFree[j];
      if (
        a.x >= b.x &&
        a.y >= b.y &&
        a.x + a.w <= b.x + b.w &&
        a.y + a.h <= b.y + b.h
      ) {
        if (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && j > i) {
          continue;
        }
        contained = true;
        break;
      }
    }
    if (!contained) pruned.push(a);
  }
  bin.freeRects = pruned;
  return placed;
}

function packSignTilesIntoAtlases(THREE, tiles, {
  atlasSize = 2048,
  margin = 4,
  extrude = 2,
  transparent = false
} = {}) {
  const maxContent = atlasSize - 2 * (margin + extrude);
  const sizedTiles = tiles.map((t) => {
    const srcW = Math.max(1, Math.round(t.image.width));
    const srcH = Math.max(1, Math.round(t.image.height));
    const scale = Math.min(1, maxContent / srcW, maxContent / srcH);
    const pw = Math.max(1, Math.floor(srcW * scale));
    const ph = Math.max(1, Math.floor(srcH * scale));
    return {
      ...t,
      srcW,
      srcH,
      pw,
      ph,
      slotW: pw + 2 * extrude + margin,
      slotH: ph + 2 * extrude + margin
    };
  });

  // Try 3 deterministic sort heuristics and keep the packing with the fewest atlas sheets
  const sortComparators = [
    (a, b) => (b.pw - a.pw) || (b.ph - a.ph),
    (a, b) => (b.ph - a.ph) || (b.pw - a.pw),
    (a, b) => (b.ph * b.pw) - (a.ph * a.pw) || (b.ph - a.ph)
  ];
  let sheets = null;
  for (let c = 0; c < sortComparators.length; c++) {
    const ordered = sizedTiles.slice().sort(sortComparators[c]);
    const trialSheets = [];
    for (let i = 0; i < ordered.length; i++) {
      const tile = ordered[i];
      let placedSheet = null;
      let placedRect = null;
      for (let s = 0; s < trialSheets.length; s++) {
        const rect = tryPlaceMaxRects(trialSheets[s].bin, tile.slotW, tile.slotH);
        if (rect) {
          placedSheet = trialSheets[s];
          placedRect = rect;
          break;
        }
      }
      if (!placedSheet) {
        const bin = createMaxRectsBin(atlasSize, atlasSize, margin);
        placedRect = tryPlaceMaxRects(bin, tile.slotW, tile.slotH);
        placedSheet = { bin, items: [] };
        trialSheets.push(placedSheet);
      }
      if (placedRect) {
        placedSheet.items.push({
          tile,
          px: placedRect.x + extrude,
          py: placedRect.y + extrude,
          pw: tile.pw,
          ph: tile.ph
        });
      }
    }
    if (!sheets || trialSheets.length < sheets.length) {
      sheets = trialSheets;
    }
  }

  return sheets.map((sheet) => {
    const { canvas, ctx } = makeSafeCanvas(atlasSize, atlasSize);
    if (transparent) {
      if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, atlasSize, atlasSize);
    } else {
      ctx.fillStyle = '#101218';
      ctx.fillRect(0, 0, atlasSize, atlasSize);
    }
    if ('imageSmoothingEnabled' in ctx) ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

    const slotMap = new Map();
    for (let i = 0; i < sheet.items.length; i++) {
      const { tile, px, py, pw, ph } = sheet.items[i];
      const img = tile.image;
      const srcW = tile.srcW;
      const srcH = tile.srcH;
      if (typeof ctx.drawImage === 'function' && img) {
        try {
          ctx.drawImage(img, 0, 0, srcW, srcH, px, py, pw, ph);
          if (extrude > 0) {
            ctx.drawImage(img, 0, 0, srcW, 1, px, py - extrude, pw, extrude);
            ctx.drawImage(img, 0, srcH - 1, srcW, 1, px, py + ph, pw, extrude);
            ctx.drawImage(img, 0, 0, 1, srcH, px - extrude, py, extrude, ph);
            ctx.drawImage(img, srcW - 1, 0, 1, srcH, px + pw, py, extrude, ph);
            ctx.drawImage(img, 0, 0, 1, 1, px - extrude, py - extrude, extrude, extrude);
            ctx.drawImage(img, srcW - 1, 0, 1, 1, px + pw, py - extrude, extrude, extrude);
            ctx.drawImage(img, 0, srcH - 1, 1, 1, px - extrude, py + ph, extrude, extrude);
            ctx.drawImage(img, srcW - 1, srcH - 1, 1, 1, px + pw, py + ph, extrude, extrude);
          }
        } catch (_err) {
          // Headless mock canvas guard
        }
      }
      slotMap.set(tile.imgKey, { px, py, pw, ph });
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 16;
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
    if (THREE.ClampToEdgeWrapping) {
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
    }
    texture.flipY = true;
    texture.needsUpdate = true;

    return { texture, atlasSize, slotMap, items: sheet.items };
  });
}

function mergeStaticVenuesGroup(THREE, rootGroup, excludeSet) {
  rootGroup.updateMatrixWorld(true);
  const invRootWorld = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();

  const imgKeyMap = new WeakMap();
  let nextImgKey = 1;
  function getTexImageKey(tex) {
    if (!tex) return '-';
    const src = tex.image || tex.source?.data;
    if (src && (typeof src === 'object' || typeof src === 'function')) {
      if (!imgKeyMap.has(src)) imgKeyMap.set(src, `I${nextImgKey++}`);
      return imgKeyMap.get(src);
    }
    return `T_${tex.uuid}`;
  }

  function cloneUnitRepeatTexture(tex) {
    if (!tex) return null;
    if (
      tex.wrapS === THREE.RepeatWrapping &&
      tex.wrapT === THREE.RepeatWrapping &&
      Math.abs((tex.repeat?.x ?? 1) - 1) < 1e-4 &&
      Math.abs((tex.repeat?.y ?? 1) - 1) < 1e-4 &&
      Math.abs(tex.offset?.x ?? 0) < 1e-4 &&
      Math.abs(tex.offset?.y ?? 0) < 1e-4 &&
      !tex.rotation
    ) {
      return tex;
    }
    const c = tex.clone();
    c.wrapS = THREE.RepeatWrapping;
    c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(1, 1);
    c.offset.set(0, 0);
    c.rotation = 0;
    c.needsUpdate = true;
    return c;
  }

  function quantizeColor4Bit(col) {
    if (!col) return '000';
    const r = Math.min(15, Math.max(0, Math.round(col.r * 15)));
    const g = Math.min(15, Math.max(0, Math.round(col.g * 15)));
    const b = Math.min(15, Math.max(0, Math.round(col.b * 15)));
    return `${r.toString(16)}${g.toString(16)}${b.toString(16)}`;
  }

  function hasNonBlackEmissive(mat) {
    return Boolean(mat?.emissive && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0.002);
  }

  function checkUvInUnitBounds(geo) {
    const uv = geo.attributes?.uv;
    if (!uv || uv.count === 0) return false;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (u < -0.02 || u > 1.02 || v < -0.02 || v > 1.02) return false;
    }
    return true;
  }

  // Step 1: Collect candidate static meshes
  const candidateMeshes = [];
  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (excludeSet && excludeSet.has(obj)) return;
    if (!obj.geometry?.attributes?.position || obj.geometry.attributes.position.count === 0) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const mt = mats[i];
      if (!mt || mt.isShaderMaterial || mt.blending === THREE.AdditiveBlending || mt.wireframe) return;
    }
    candidateMeshes.push(obj);
  });

  // Step 2: Expand & classify static mesh pieces
  const signAtlasClasses = new Map();
  const pbrBuckets = new Map();
  const untexBuckets = new Map();
  const mergedOriginals = new Set();

  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();

  for (let mIdx = 0; mIdx < candidateMeshes.length; mIdx++) {
    const mesh = candidateMeshes[mIdx];
    const localMat = new THREE.Matrix4().multiplyMatrices(invRootWorld, mesh.matrixWorld);

    // Measure world bounding box BEFORE mutating scene graph for major-building shadow budget!
    tmpBox.setFromObject(mesh);
    tmpBox.getSize(tmpSize);
    const bw = tmpSize.x;
    const bh = tmpSize.y;
    const bd = tmpSize.z;
    const footprintArea = bw * bd;
    const bboxVol = bw * bh * bd;
    const maxHoriz = Math.max(bw, bd);
    const primaryMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const primaryTextured = Boolean(primaryMat?.map || primaryMat?.normalMap);

    // STRICT SHADOW CASTER BUDGET: ONLY major exterior architectural building masses!
    // Never street furniture, benches, bollards, signs, curbs, plants, railings, awnings, or trims.
    const isMajorBuildingMass = Boolean(
      mesh.castShadow &&
      primaryTextured &&
      !primaryMat.transparent &&
      !primaryMat.isMeshBasicMaterial &&
      (
        (bh >= 4.5 && footprintArea >= 20) ||
        (bh >= 3.5 && footprintArea >= 55) ||
        (bh >= 10.0 && maxHoriz >= 1.8 && bboxVol >= 45) ||
        (footprintArea >= 120 && bboxVol >= 200)
      )
    );

    // Extract single-material or multi-material pieces
    const rawPieces = [];
    let expansionOk = true;

    if (Array.isArray(mesh.material)) {
      const groups = mesh.geometry.groups;
      if (!groups || groups.length === 0) {
        expansionOk = false;
      } else {
        const nonIdx = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
        for (let gi = 0; gi < groups.length; gi++) {
          const grp = groups[gi];
          const subMat = mesh.material[grp.materialIndex];
          if (!subMat || grp.count <= 0) continue;
          const sliced = sliceNonIndexedGeometry(THREE, nonIdx, grp.start, grp.count);
          if (!sliced) {
            expansionOk = false;
            break;
          }
          const normGeo = transformAndSanitizeGeo(THREE, sliced, localMat);
          sliced.dispose();
          if (!normGeo) {
            expansionOk = false;
            break;
          }
          rawPieces.push({ geo: normGeo, mat: subMat });
        }
        if (nonIdx !== mesh.geometry) nonIdx.dispose();
      }
    } else {
      const normGeo = transformAndSanitizeGeo(THREE, mesh.geometry, localMat);
      if (!normGeo) {
        expansionOk = false;
      } else {
        rawPieces.push({ geo: normGeo, mat: mesh.material });
      }
    }

    if (!expansionOk || rawPieces.length === 0) {
      for (let i = 0; i < rawPieces.length; i++) rawPieces[i].geo.dispose();
      continue;
    }

    // Classify every piece into Category A (Sign Atlas), B (PBR / Textured), or C (Untextured)
    for (let pi = 0; pi < rawPieces.length; pi++) {
      const { geo, mat } = rawPieces[pi];
      const pieceCast = Boolean(isMajorBuildingMass && !mat.transparent && !mat.isMeshBasicMaterial);
      const pieceRecv = Boolean(mesh.receiveShadow && !mat.isMeshBasicMaterial && !mat.transparent);

      const maps = [
        mat.map,
        mat.normalMap,
        mat.roughnessMap,
        mat.aoMap,
        mat.emissiveMap,
        mat.metalnessMap,
        mat.clearcoatRoughnessMap
      ].filter(Boolean);

      // (a) Check Static Clamp-to-Edge CanvasTexture Sign Atlas eligibility
      const isClampCanvasSign = Boolean(
        mat.map &&
        mat.map.isCanvasTexture &&
        mat.map.image &&
        mat.map.image.width > 0 &&
        mat.map.image.height > 0 &&
        !mat.normalMap &&
        !mat.roughnessMap &&
        !mat.aoMap &&
        !mat.metalnessMap &&
        !mat.alphaMap &&
        mat.map.wrapS === THREE.ClampToEdgeWrapping &&
        mat.map.wrapT === THREE.ClampToEdgeWrapping &&
        Math.abs((mat.map.repeat?.x ?? 1) - 1) < 1e-4 &&
        Math.abs((mat.map.repeat?.y ?? 1) - 1) < 1e-4 &&
        Math.abs(mat.map.offset?.x ?? 0) < 1e-4 &&
        Math.abs(mat.map.offset?.y ?? 0) < 1e-4 &&
        (!mat.emissiveMap || getTexImageKey(mat.emissiveMap) === getTexImageKey(mat.map)) &&
        checkUvInUnitBounds(geo)
      );

      if (isClampCanvasSign) {
        const isBasic = mat.isMeshBasicMaterial ? 1 : 0;
        const tr = mat.transparent ? 1 : 0;
        const dw = mat.depthWrite === false ? 0 : 1;
        const po = mat.polygonOffset ? `${mat.polygonOffsetFactor}:${mat.polygonOffsetUnits}` : '0';
        const hasEm = Boolean(mat.emissiveMap || hasNonBlackEmissive(mat));
        const emInt = mat.emissiveIntensity ?? 1;
        const emBand = !hasEm ? 0 : emInt < 0.65 ? 1 : emInt < 1.25 ? 2 : 3;
        const emCol4 = !hasEm ? '000' : emBand === 1 ? 'warm' : mat.emissive ? quantizeColor4Bit(mat.emissive) : '000';
        const classKey = `sign|${isBasic}|${tr}|${dw}|${po}|${mat.side}|${pieceCast ? 1 : 0}|${emBand}|${emCol4}`;

        if (!signAtlasClasses.has(classKey)) {
          signAtlasClasses.set(classKey, {
            isBasic: Boolean(isBasic),
            transparent: Boolean(tr),
            depthWrite: Boolean(dw),
            polygonOffset: Boolean(mat.polygonOffset),
            polygonOffsetFactor: mat.polygonOffsetFactor || 0,
            polygonOffsetUnits: mat.polygonOffsetUnits || 0,
            side: mat.side,
            castShadow: pieceCast,
            hasEmissive: hasEm,
            tiles: new Map(),
            entries: []
          });
        }
        const cls = signAtlasClasses.get(classKey);
        const imgKey = getTexImageKey(mat.map);
        if (!cls.tiles.has(imgKey)) {
          cls.tiles.set(imgKey, { imgKey, image: mat.map.image, texture: mat.map });
        }
        cls.entries.push({ geo, mat, imgKey, receiveShadow: pieceRecv });
        continue;
      }

      // (b) PBR / Repeating Textured Meshes
      if (maps.length > 0) {
        const r0 = maps[0].repeat || { x: 1, y: 1 };
        const o0 = maps[0].offset || { x: 0, y: 0 };
        const canBakeRepeat = maps.every((t) =>
          t.wrapS === THREE.RepeatWrapping &&
          t.wrapT === THREE.RepeatWrapping &&
          Math.abs((t.repeat?.x ?? 1) - r0.x) < 1e-4 &&
          Math.abs((t.repeat?.y ?? 1) - r0.y) < 1e-4 &&
          Math.abs((t.offset?.x ?? 0) - o0.x) < 1e-4 &&
          Math.abs((t.offset?.y ?? 0) - o0.y) < 1e-4 &&
          !t.rotation
        );

        if (canBakeRepeat && (Math.abs(r0.x - 1) > 1e-4 || Math.abs(r0.y - 1) > 1e-4 || Math.abs(o0.x) > 1e-4 || Math.abs(o0.y) > 1e-4)) {
          const uvAttr = geo.attributes.uv;
          for (let v = 0; v < uvAttr.count; v++) {
            uvAttr.setXY(v, uvAttr.getX(v) * r0.x + o0.x, uvAttr.getY(v) * r0.y + o0.y);
          }
          uvAttr.needsUpdate = true;
          if (geo.attributes.uv1) {
            const uv1 = geo.attributes.uv1;
            for (let v = 0; v < uv1.count; v++) {
              uv1.setXY(v, uv1.getX(v) * r0.x + o0.x, uv1.getY(v) * r0.y + o0.y);
            }
            uv1.needsUpdate = true;
          }
        }

        const matType = mat.isMeshPhysicalMaterial ? 'phys' : mat.isMeshBasicMaterial ? 'basic' : 'std';
        const tr = mat.transparent ? 1 : 0;
        const dw = mat.depthWrite === false ? 0 : 1;
        const po = mat.polygonOffset ? `${mat.polygonOffsetFactor}:${mat.polygonOffsetUnits}` : '0';
        const rBucket = mat.roughness !== undefined ? (mat.roughness < 0.35 ? 0 : 1) : 0;
        const mBucket = mat.metalness !== undefined ? (mat.metalness < 0.45 ? 0 : 1) : 0;
        const opBucket = tr ? ((mat.opacity ?? 1) < 0.55 ? 0 : 1) : 1;
        const ccBucket = (mat.clearcoat || 0) > 0.2 ? 1 : 0;
        const emKey = hasNonBlackEmissive(mat)
          ? `${mat.emissive.getHexString()}:${Math.round((mat.emissiveIntensity ?? 1) * 4)}`
          : '0';
        const repKey = canBakeRepeat
          ? 'baked'
          : maps.map((t) => `${(t.repeat?.x ?? 1).toFixed(2)}x${(t.repeat?.y ?? 1).toFixed(2)}`).join(',');

        const bucketKey = [
          'pbr',
          matType,
          getTexImageKey(mat.map),
          getTexImageKey(mat.normalMap),
          getTexImageKey(mat.roughnessMap),
          getTexImageKey(mat.aoMap),
          getTexImageKey(mat.emissiveMap),
          getTexImageKey(mat.metalnessMap),
          repKey,
          tr,
          mat.side,
          dw,
          po,
          pieceCast ? 1 : 0,
          rBucket,
          mBucket,
          opBucket,
          ccBucket,
          emKey
        ].join('|');

        if (!pbrBuckets.has(bucketKey)) {
          pbrBuckets.set(bucketKey, {
            canBakeRepeat,
            castShadow: pieceCast,
            sampleMat: mat,
            entries: []
          });
        }
        pbrBuckets.get(bucketKey).entries.push({ geo, mat, receiveShadow: pieceRecv });
        continue;
      }

      // (c) & (d) Untextured Static Meshes (Opaque PBR bands, Self-Lit Emissive/Basic, & Transparent)
      if (mat.transparent) {
        const opBucket = Math.round((mat.opacity ?? 1) * 4);
        const rBucket = mat.roughness !== undefined ? (mat.roughness < 0.35 ? 0 : 1) : 0;
        const isBasic = mat.isMeshBasicMaterial ? 1 : 0;
        const key = `ut_tr|${isBasic}|${opBucket}|${rBucket}|${mat.side}`;
        if (!untexBuckets.has(key)) {
          untexBuckets.set(key, { kind: 'transparent', isBasic: Boolean(isBasic), side: mat.side, castShadow: false, entries: [] });
        }
        const rgb = mat.color ? [mat.color.r, mat.color.g, mat.color.b] : [1, 1, 1];
        untexBuckets.get(key).entries.push({ geo, mat, rgb, receiveShadow: false });
      } else if (mat.isMeshBasicMaterial || (hasNonBlackEmissive(mat) && (mat.emissiveIntensity ?? 1) >= 0.65)) {
        const key = `ut_em|${mat.side}`;
        if (!untexBuckets.has(key)) {
          untexBuckets.set(key, { kind: 'emissive', side: mat.side, castShadow: false, entries: [] });
        }
        let rgb;
        if (mat.isMeshBasicMaterial) {
          rgb = mat.color ? [mat.color.r, mat.color.g, mat.color.b] : [1, 1, 1];
        } else {
          const emI = mat.emissiveIntensity ?? 1;
          if (emI >= 1.2) {
            const s = Math.min(emI, 2.2);
            rgb = [mat.emissive.r * s, mat.emissive.g * s, mat.emissive.b * s];
          } else {
            const c = mat.color || { r: 0, g: 0, b: 0 };
            rgb = [
              c.r * 0.25 + mat.emissive.r * emI,
              c.g * 0.25 + mat.emissive.g * emI,
              c.b * 0.25 + mat.emissive.b * emI
            ];
          }
        }
        untexBuckets.get(key).entries.push({ geo, mat, rgb, receiveShadow: false });
      } else {
        let band;
        if (mat.side === THREE.DoubleSide) {
          band = 'foliage';
        } else if ((mat.clearcoat || 0) > 0.2) {
          band = 'clearcoat';
        } else if ((mat.metalness || 0) >= 0.45) {
          band = 'metal';
        } else if ((mat.roughness ?? 0.8) < 0.72) {
          band = 'semigloss';
        } else {
          band = 'matte';
        }
        const key = `ut_op|${band}|${pieceCast ? 1 : 0}`;
        if (!untexBuckets.has(key)) {
          untexBuckets.set(key, { kind: 'opaque', band, side: band === 'foliage' ? THREE.DoubleSide : THREE.FrontSide, castShadow: pieceCast, entries: [] });
        }
        const c = mat.color || { r: 1, g: 1, b: 1 };
        let r = c.r;
        let gCol = c.g;
        let b = c.b;
        if (hasNonBlackEmissive(mat)) {
          const emBoost = (mat.emissiveIntensity ?? 1) * 0.5;
          r = Math.min(1, r + mat.emissive.r * emBoost);
          gCol = Math.min(1, gCol + mat.emissive.g * emBoost);
          b = Math.min(1, b + mat.emissive.b * emBoost);
        }
        untexBuckets.get(key).entries.push({ geo, mat, rgb: [r, gCol, b], receiveShadow: pieceRecv });
      }
    }

    mergedOriginals.add(mesh);
  }

  const staticMergedGroup = new THREE.Group();
  staticMergedGroup.name = 'StaticMergedCampus';

  // Step 3A: Emit Static CanvasTexture Sign Atlas Meshes
  let atlasIdx = 0;
  for (const [, cls] of signAtlasClasses) {
    const uniqueTiles = Array.from(cls.tiles.values());
    if (uniqueTiles.length === 0 || cls.entries.length === 0) continue;

    // Singleton optimization: if only 1 unique CanvasTexture in this class, reuse original texture directly!
    if (uniqueTiles.length === 1) {
      const sampleMat = cls.entries[0].mat;
      const anyNonWhite = cls.entries.some((e) => e.mat.color && (e.mat.color.r < 0.995 || e.mat.color.g < 0.995 || e.mat.color.b < 0.995));
      const geos = cls.entries.map((e) =>
        finalizeBucketGeoAttributes(THREE, e.geo, {
          needsColor: anyNonWhite,
          bakeRgb: e.mat.color ? [e.mat.color.r, e.mat.color.g, e.mat.color.b] : [1, 1, 1]
        })
      );
      const mergedGeo = mergeGeosSafe(THREE, geos);
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      if (!mergedGeo) continue;

      const matOut = sampleMat.clone();
      if (anyNonWhite) {
        matOut.color.setHex(0xffffff);
        matOut.vertexColors = true;
      }
      const m = new THREE.Mesh(mergedGeo, matOut);
      m.name = `StaticSignSingle_${atlasIdx++}`;
      m.castShadow = cls.castShadow;
      m.receiveShadow = cls.entries.some((e) => e.receiveShadow);
      staticMergedGroup.add(m);
      continue;
    }

    // Pack multiple static clamp-to-edge CanvasTexture signs 1:1 into 2048x2048 atlas sheet(s)
    const sheets = packSignTilesIntoAtlases(THREE, uniqueTiles, {
      atlasSize: 2048,
      margin: 4,
      extrude: 2,
      transparent: cls.transparent
    });

    for (let s = 0; s < sheets.length; s++) {
      const sheet = sheets[s];
      const sheetEntries = cls.entries.filter((e) => sheet.slotMap.has(e.imgKey));
      if (sheetEntries.length === 0) continue;

      const anyNonWhite = sheetEntries.some((e) => e.mat.color && (e.mat.color.r < 0.995 || e.mat.color.g < 0.995 || e.mat.color.b < 0.995));
      const AW = sheet.atlasSize;
      const AH = sheet.atlasSize;
      const sheetGeos = [];

      let sumRough = 0;
      let sumMetal = 0;
      let sumEmInt = 0;
      let sumEmR = 0;
      let sumEmG = 0;
      let sumEmB = 0;
      let anyRecv = false;

      for (let i = 0; i < sheetEntries.length; i++) {
        const entry = sheetEntries[i];
        const slot = sheet.slotMap.get(entry.imgKey);
        const uvAttr = entry.geo.attributes.uv;
        const u0 = slot.px / AW;
        const u1 = (slot.px + slot.pw) / AW;
        const vTop = 1 - slot.py / AH;
        const vBot = 1 - (slot.py + slot.ph) / AH;
        const uSpan = u1 - u0;
        const vSpan = vTop - vBot;
        for (let v = 0; v < uvAttr.count; v++) {
          const u = Math.max(0, Math.min(1, uvAttr.getX(v)));
          const vv = Math.max(0, Math.min(1, uvAttr.getY(v)));
          uvAttr.setXY(v, u0 + u * uSpan, vBot + vv * vSpan);
        }
        uvAttr.needsUpdate = true;

        finalizeBucketGeoAttributes(THREE, entry.geo, {
          needsColor: anyNonWhite,
          bakeRgb: entry.mat.color ? [entry.mat.color.r, entry.mat.color.g, entry.mat.color.b] : [1, 1, 1]
        });
        sheetGeos.push(entry.geo);

        sumRough += entry.mat.roughness ?? 0.28;
        sumMetal += entry.mat.metalness ?? 0.10;
        sumEmInt += entry.mat.emissiveIntensity ?? 0.90;
        if (entry.mat.emissive) {
          sumEmR += entry.mat.emissive.r;
          sumEmG += entry.mat.emissive.g;
          sumEmB += entry.mat.emissive.b;
        }
        if (entry.receiveShadow) anyRecv = true;
      }

      const mergedGeo = mergeGeosSafe(THREE, sheetGeos);
      for (let i = 0; i < sheetGeos.length; i++) sheetGeos[i].dispose();
      if (!mergedGeo) continue;

      const cnt = sheetEntries.length;
      let atlasMat;
      if (cls.isBasic) {
        atlasMat = new THREE.MeshBasicMaterial({
          map: sheet.texture,
          color: 0xffffff,
          vertexColors: anyNonWhite,
          transparent: cls.transparent,
          depthWrite: cls.depthWrite,
          side: cls.side,
          polygonOffset: cls.polygonOffset,
          polygonOffsetFactor: cls.polygonOffsetFactor,
          polygonOffsetUnits: cls.polygonOffsetUnits
        });
      } else {
        const matParams = {
          map: sheet.texture,
          color: 0xffffff,
          vertexColors: anyNonWhite,
          roughness: sumRough / cnt,
          metalness: sumMetal / cnt,
          transparent: cls.transparent,
          depthWrite: cls.depthWrite,
          side: cls.side,
          polygonOffset: cls.polygonOffset,
          polygonOffsetFactor: cls.polygonOffsetFactor,
          polygonOffsetUnits: cls.polygonOffsetUnits
        };
        if (cls.hasEmissive) {
          matParams.emissiveMap = sheet.texture;
          matParams.emissive = new THREE.Color(sumEmR / cnt, sumEmG / cnt, sumEmB / cnt);
          matParams.emissiveIntensity = sumEmInt / cnt;
        }
        atlasMat = new THREE.MeshStandardMaterial(matParams);
      }

      const m = new THREE.Mesh(mergedGeo, atlasMat);
      m.name = `StaticSignAtlas_${atlasIdx++}`;
      m.castShadow = cls.castShadow;
      m.receiveShadow = anyRecv && !cls.isBasic && !cls.transparent;
      staticMergedGroup.add(m);
    }
  }

  // Step 3B: Emit PBR / Repeating Textured Batches
  let pbrIdx = 0;
  for (const [, bucket] of pbrBuckets) {
    const entries = bucket.entries;
    if (entries.length === 0) continue;
    const base = bucket.sampleMat;
    const anyNonWhite = entries.some((e) => e.mat.color && (e.mat.color.r < 0.995 || e.mat.color.g < 0.995 || e.mat.color.b < 0.995));
    const needsUv1 = Boolean(base.aoMap && base.aoMap.channel === 1);

    let sumRough = 0;
    let sumMetal = 0;
    let sumOp = 0;
    let sumEnv = 0;
    let sumAo = 0;
    let sumClearcoat = 0;
    let sumNormalX = 0;
    let sumNormalY = 0;
    let anyRecv = false;

    const geos = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      finalizeBucketGeoAttributes(THREE, e.geo, {
        needsColor: anyNonWhite,
        bakeRgb: e.mat.color ? [e.mat.color.r, e.mat.color.g, e.mat.color.b] : [1, 1, 1],
        needsUv1
      });
      geos.push(e.geo);
      sumRough += e.mat.roughness ?? 0.8;
      sumMetal += e.mat.metalness ?? 0.0;
      sumOp += e.mat.opacity ?? 1.0;
      sumEnv += e.mat.envMapIntensity ?? 1.0;
      sumAo += e.mat.aoMapIntensity ?? 1.0;
      sumClearcoat += e.mat.clearcoat ?? 0.0;
      if (e.mat.normalScale) {
        sumNormalX += e.mat.normalScale.x;
        sumNormalY += e.mat.normalScale.y;
      } else {
        sumNormalX += 1;
        sumNormalY += 1;
      }
      if (e.receiveShadow) anyRecv = true;
    }

    const mergedGeo = mergeGeosSafe(THREE, geos);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!mergedGeo) continue;

    const cnt = entries.length;
    const prepTex = (tex) => (bucket.canBakeRepeat ? cloneUnitRepeatTexture(tex) : tex);

    let matOut;
    if (base.isMeshBasicMaterial) {
      matOut = new THREE.MeshBasicMaterial({
        map: prepTex(base.map),
        color: 0xffffff,
        vertexColors: anyNonWhite,
        transparent: Boolean(base.transparent),
        opacity: sumOp / cnt,
        depthWrite: base.depthWrite !== false,
        side: base.side,
        polygonOffset: Boolean(base.polygonOffset),
        polygonOffsetFactor: base.polygonOffsetFactor || 0,
        polygonOffsetUnits: base.polygonOffsetUnits || 0
      });
    } else {
      const matParams = {
        map: prepTex(base.map) || null,
        normalMap: prepTex(base.normalMap) || null,
        roughnessMap: prepTex(base.roughnessMap) || null,
        aoMap: prepTex(base.aoMap) || null,
        emissiveMap: prepTex(base.emissiveMap) || null,
        metalnessMap: prepTex(base.metalnessMap) || null,
        color: 0xffffff,
        vertexColors: anyNonWhite,
        roughness: sumRough / cnt,
        metalness: sumMetal / cnt,
        envMapIntensity: sumEnv / cnt,
        transparent: Boolean(base.transparent),
        opacity: sumOp / cnt,
        depthWrite: base.depthWrite !== false,
        side: base.side,
        polygonOffset: Boolean(base.polygonOffset),
        polygonOffsetFactor: base.polygonOffsetFactor || 0,
        polygonOffsetUnits: base.polygonOffsetUnits || 0
      };
      if (matParams.normalMap) {
        matParams.normalScale = new THREE.Vector2(sumNormalX / cnt, sumNormalY / cnt);
      }
      if (matParams.aoMap) {
        matParams.aoMapIntensity = sumAo / cnt;
      }
      if (hasNonBlackEmissive(base)) {
        matParams.emissive = base.emissive.clone();
        matParams.emissiveIntensity = base.emissiveIntensity ?? 1.0;
      }
      if (base.isMeshPhysicalMaterial) {
        matParams.clearcoat = sumClearcoat / cnt;
        matParams.clearcoatRoughness = base.clearcoatRoughness ?? 0.08;
        if (base.clearcoatRoughnessMap) {
          matParams.clearcoatRoughnessMap = prepTex(base.clearcoatRoughnessMap);
        }
        matOut = new THREE.MeshPhysicalMaterial(matParams);
      } else {
        matOut = new THREE.MeshStandardMaterial(matParams);
      }
    }

    const m = new THREE.Mesh(mergedGeo, matOut);
    m.name = `StaticPBRBatch_${pbrIdx++}`;
    m.castShadow = bucket.castShadow;
    m.receiveShadow = anyRecv && !base.isMeshBasicMaterial && !base.transparent;
    staticMergedGroup.add(m);
  }

  // Step 3C: Emit Untextured Static Meshes (4-5 PBR bands + Self-Lit Emissive + Transparent)
  let utIdx = 0;
  for (const [, bucket] of untexBuckets) {
    const entries = bucket.entries;
    if (entries.length === 0) continue;

    let anyRecv = false;
    let sumOp = 0;
    let sumRough = 0;
    const geos = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      finalizeBucketGeoAttributes(THREE, e.geo, { needsColor: true, bakeRgb: e.rgb });
      geos.push(e.geo);
      if (e.receiveShadow) anyRecv = true;
      sumOp += e.mat.opacity ?? 1;
      sumRough += e.mat.roughness ?? 0.5;
    }

    const mergedGeo = mergeGeosSafe(THREE, geos);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!mergedGeo) continue;

    let matOut;
    const cnt = entries.length;
    if (bucket.kind === 'emissive') {
      matOut = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        side: bucket.side
      });
    } else if (bucket.kind === 'transparent') {
      matOut = bucket.isBasic
        ? new THREE.MeshBasicMaterial({
            color: 0xffffff,
            vertexColors: true,
            transparent: true,
            opacity: sumOp / cnt,
            depthWrite: false,
            side: bucket.side
          })
        : new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: true,
            transparent: true,
            opacity: sumOp / cnt,
            roughness: sumRough / cnt,
            metalness: 0.10,
            depthWrite: false,
            side: bucket.side
          });
    } else if (bucket.band === 'clearcoat') {
      matOut = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.26,
        metalness: 0.55,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        side: bucket.side
      });
    } else if (bucket.band === 'metal') {
      matOut = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.30,
        metalness: 0.84,
        side: bucket.side
      });
    } else if (bucket.band === 'semigloss') {
      matOut = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.48,
        metalness: 0.12,
        side: bucket.side
      });
    } else if (bucket.band === 'foliage') {
      matOut = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.65,
        metalness: 0.02,
        side: THREE.DoubleSide
      });
    } else {
      matOut = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.02,
        side: bucket.side
      });
    }

    const m = new THREE.Mesh(mergedGeo, matOut);
    m.name = `StaticUntex_${bucket.band || bucket.kind}_${utIdx++}`;
    m.castShadow = bucket.castShadow;
    m.receiveShadow = anyRecv && bucket.kind === 'opaque';
    staticMergedGroup.add(m);
  }

  // Step 4: Remove successfully merged original static meshes from their parent groups
  // (Leaving all Lights, named venue Groups, and excluded animated subtrees untouched!)
  mergedOriginals.forEach((mesh) => {
    if (mesh.parent) mesh.parent.remove(mesh);
  });

  rootGroup.add(staticMergedGroup);
  rootGroup.updateMatrixWorld(true);
  return staticMergedGroup;
}

// ============================================================================
// MAIN EXPORT: createVenues(THREE, hubOrigin, options?)
// ============================================================================

export function createVenues(THREE, hubOrigin, options = {}) {
  const origin = hubOrigin
    ? new THREE.Vector3(hubOrigin.x || 0, hubOrigin.y || 0, hubOrigin.z || 0)
    : new THREE.Vector3(0, 0, 0);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'PhoenixArchitecturalCampus';
  rootGroup.position.copy(origin);
  rootGroup.rotation.y = CAMPUS_YAW;

  // Shared cached AAA procedural PBR library (NEVER call pbr.dispose() — shared across sibling modules!)
  const pbr = createPBRMaterialLibrary(THREE);

  const waterFactory = typeof options?.createRealisticWater === 'function'
    ? options.createRealisticWater
    : importedCreateRealisticWater;

  const shared = {
    pbr,
    createRealisticWater: waterFactory,
    concreteCurbMat: pbr.createTiledVariant('concreteCurb', 2, 1, { color: 0xd8cfc2, roughness: 0.80 }),
    brushedSteelMat: pbr.get('brushedSteel', { color: 0xb8c2ce, roughness: 0.30, metalness: 0.88 }),
    darkSteelMat: pbr.get('brushedSteel', { color: 0x2a2e36, roughness: 0.40, metalness: 0.82 }),
    timberMat: pbr.createTiledVariant('woodTimber', 2, 1, { color: 0x9c6a44, roughness: 0.72 }),
    clearcoatGlassDark: pbr.get('clearcoatGlass', { color: 0x162432, opacity: 0.72, roughness: 0.08, clearcoat: 1.0 }),
    recycleAccentMat: new THREE.MeshStandardMaterial({ color: 0x1a9e68, roughness: 0.35, metalness: 0.4 }),
    desertGravelMat: new THREE.MeshStandardMaterial({ color: 0xa68c6e, roughness: 0.94 }),
    agaveMat: new THREE.MeshStandardMaterial({ color: 0x4e7c64, roughness: 0.62, side: THREE.DoubleSide }),
    agaveGeo: buildAgaveRosetteGeometry(THREE, 1.0),
    benchSteelGeo: mergeBoxListGeometry(THREE, [
      { x: -0.95, y: 0.24, z: 0, w: 0.08, h: 0.48, d: 0.56 },
      { x: 0.95, y: 0.24, z: 0, w: 0.08, h: 0.48, d: 0.56 },
      { x: -0.95, y: 0.52, z: -0.02, w: 0.06, h: 0.14, d: 0.48 },
      { x: 0.95, y: 0.52, z: -0.02, w: 0.06, h: 0.14, d: 0.48 },
      { x: -0.95, y: 0.64, z: -0.24, w: 0.06, h: 0.40, d: 0.06 },
      { x: 0.95, y: 0.64, z: -0.24, w: 0.06, h: 0.40, d: 0.06 }
    ], 1.5),
    benchWoodGeo: mergeBoxListGeometry(THREE, [
      { x: 0, y: 0.44, z: -0.14, w: 2.20, h: 0.06, d: 0.11 },
      { x: 0, y: 0.44, z: 0.0, w: 2.20, h: 0.06, d: 0.11 },
      { x: 0, y: 0.44, z: 0.14, w: 2.20, h: 0.06, d: 0.11 },
      { x: 0, y: 0.64, z: -0.23, w: 2.20, h: 0.11, d: 0.06 },
      { x: 0, y: 0.80, z: -0.26, w: 2.20, h: 0.11, d: 0.06 }
    ], 1.5),
    binBodyGeo: new THREE.CylinderGeometry(0.24, 0.22, 0.88, 12),
    binHoodGeo: new THREE.CylinderGeometry(0.25, 0.25, 0.14, 12),
    binBandGeo: new THREE.CylinderGeometry(0.248, 0.248, 0.12, 12),
    palmTrunkMat: pbr.createTiledVariant('woodTimber', 1, 4, { color: ARCH_PALETTE.palmTrunk, roughness: 0.92, metalness: 0.02 }),
    palmSkirtMat: new THREE.MeshStandardMaterial({ color: 0x5c432e, roughness: 0.95 }),
    palmFrondMat: new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.palmFrondLight, roughness: 0.68, side: THREE.DoubleSide }),
    palmCrownGeo: buildMergedPalmCrownGeometry(THREE, 1.0),
    lampPoleMat: pbr.get('brushedSteel', { color: 0x302e2e, roughness: 0.48, metalness: 0.76 }),
    lampLensGeo: new THREE.BoxGeometry(0.42, 0.06, 0.16),
    lampBulbMat: new THREE.MeshStandardMaterial({
      color: 0xffe4b0,
      emissive: new THREE.Color(0xffcf7a),
      emissiveIntensity: 1.85,
      roughness: 0.2
    })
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
    glslWaters: [],
    fallbackPoolWaters: [],
    walkLegTexes: [],
    walkLegMeshes: []
  };

  rootGroup.add(buildPhoenixStreetGrid(THREE, animHooks, shared));

  // Iconic Sculpted Camelback Mountain Sandstone Ridge Silhouette rising NNE behind Sonesta Select Camelback!
  // Grounded deep (-10m below plateau) safely OUTSIDE the 420x420 plateau edge (z = -246) — Praying Monk / Camel Head + Saddle + Hump!
  {
    const camelGroup = new THREE.Group();
    camelGroup.name = 'CamelbackMountainVista';
    camelGroup.position.set(48, -10.0, -246);

    const rockMatDeep = pbr.createTiledVariant('sandstoneStriated', 4, 3, { color: 0xa64e32, roughness: 0.90 });
    const rockMatWarm = pbr.createTiledVariant('sandstoneStriated', 4, 3, { color: 0xc2653d, roughness: 0.88 });
    const rockMatCap = pbr.createTiledVariant('sandstoneStriated', 4, 3, { color: 0xd6804d, roughness: 0.86 });

    const peaks = [
      { x: -64, y: 18, z: 6, rx: 28, ry: 34, rz: 20, mat: rockMatDeep, rot: 0.3 },   // West Camel Head snout
      { x: -42, y: 26, z: 2, rx: 22, ry: 44, rz: 18, mat: rockMatWarm, rot: 0.9 },   // Camel Head crown + Praying Monk
      { x: -16, y: 15, z: 0, rx: 26, ry: 28, rz: 19, mat: rockMatDeep, rot: 1.4 },   // Iconic Camel Neck Saddle Dip
      { x: 24,  y: 38, z: -4, rx: 38, ry: 72, rz: 26, mat: rockMatCap, rot: 0.5 },   // Towering Camelback Hump Summit (2,704 ft!)
      { x: 64,  y: 28, z: 2, rx: 32, ry: 52, rz: 22, mat: rockMatWarm, rot: 1.9 },   // East Echo Canyon shoulder
      { x: 98,  y: 17, z: 8, rx: 28, ry: 34, rz: 19, mat: rockMatDeep, rot: 2.5 }    // East Arcadia foothill tail
    ];
    peaks.forEach((pk) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.0, 9), pk.mat);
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
        // Split cleanly around HOLLOW Lobby (localX in [+1.2,+14.8], localZ in [-13.4,-3.8]) & WIDE-OPEN poolside courtyard vista!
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
      walkHeading: 0, // Centered in the open 3.2m monolith aisle — pressing W glides straight into the Obsidian VIP Hall!
      solidBoxes: [
        // Split cleanly around HOLLOW 22m x 13.6m Obsidian Hall & TWO 3.2m walk aisles between the 3 III monoliths!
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

  // Preserve 100% of animated objects, GLSL/fallback waters, palm crowns, waving flags,
  // pulse embers, Rally III uplights/beacons/searchlight beams/hologram/fog, and scrolling walk path!
  const excludeSet = new Set();
  const excludeSubtree = (obj) => {
    if (!obj) return;
    if (typeof obj.traverse === 'function') {
      obj.traverse((child) => excludeSet.add(child));
    } else {
      excludeSet.add(obj);
    }
  };
  animHooks.glslWaters.forEach((m) => excludeSubtree(m));
  animHooks.fallbackPoolWaters.forEach((pw) => excludeSubtree(pw.mesh));
  animHooks.palms.forEach((p) => excludeSubtree(p.crown));
  animHooks.flags.forEach((fl) => excludeSubtree(fl.flagMesh));
  animHooks.pulseMeshes.forEach((pm) => excludeSubtree(pm.mesh));
  animHooks.rallyUplights.forEach((u) => excludeSubtree(u.mesh));
  animHooks.beacons.forEach((b) => excludeSubtree(b.mesh));
  animHooks.searchlights.forEach((sl) => excludeSubtree(sl.pivot));
  if (animHooks.rallyHolo?.group) excludeSubtree(animHooks.rallyHolo.group);
  if (animHooks.rallyFog?.mesh) excludeSubtree(animHooks.rallyFog.mesh);
  animHooks.walkLegMeshes.forEach((wm) => excludeSubtree(wm));

  mergeStaticVenuesGroup(THREE, rootGroup, excludeSet);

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
      subtitle: 'BOOKED ✓ · Deluxe King · $561.28 incl. tax',
      badge: 'BOOKED ✓',
      booked: true,
      bearingNote: '6.3 mi NNE of Downtown via SR-51 North · Biltmore / Camelback View',
      target: cameraMap.sonesta.target,
      camOffset: cameraMap.sonesta.camOffset,
      driveSpawn: spawnMap.sonesta.driveSpawn,
      driveHeading: spawnMap.sonesta.driveHeading,
      walkSpawn: spawnMap.sonesta.walkSpawn,
      walkHeading: spawnMap.sonesta.walkHeading,
      description: 'CONFIRMED BOOKED (Wed Dec 16 4 PM – Mon Dec 21 11 AM, Deluxe King, $561.28 incl. tax). 2101 E Camelback Rd (Biltmore/Arcadia) — 12 min north via SR-51, 4.8 mi W of Nick\'s Menswear Scottsdale. Drive into the open-air F-150 lot and walk inside The Commons lobby & pool courtyard.',
      actions: [
        { label: 'Navigate to Sonesta →', url: 'https://www.google.com/maps/dir/?api=1&destination=Sonesta+Select+Phoenix+Camelback,+2101+E+Camelback+Rd,+Phoenix,+AZ+85016&travelmode=driving', primary: true },
        { label: 'Hotel Info', url: 'https://www.sonesta.com/sonesta-select/az/phoenix/sonesta-select-phoenix-camelback', primary: false }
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
  // SMOOTH 60-FPS ZERO-GC REAL-TIME ANIMATION LOOP
  // ============================================================================
  let elapsed = 0;

  function update(dt, envState = null) {
    const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0.016, 0.1));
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

    // Tick all GLSL realistic Gerstner wave + caustics + Fresnel pool & hot tub surfaces!
    const sunDir = envState?.sunDir || null;
    const sunColor = envState?.sunColor || null;
    const skyColor = envState?.skyColor || null;
    const cameraPos = envState?.cameraPos || null;
    for (let i = 0; i < animHooks.glslWaters.length; i++) {
      const wMesh = animHooks.glslWaters[i];
      if (wMesh?.userData?.updateWater) {
        wMesh.userData.updateWater(step, sunDir, sunColor, skyColor, cameraPos, envState);
      } else if (typeof wMesh?.update === 'function') {
        wMesh.update(step, sunDir, sunColor, skyColor, cameraPos, envState);
      }
    }

    for (let i = 0; i < animHooks.fallbackPoolWaters.length; i++) {
      const pw = animHooks.fallbackPoolWaters[i];
      pw.tex.offset.x = (elapsed * 0.045) % 1;
      pw.tex.offset.y = (Math.sin(elapsed * 0.6) * 0.04 + elapsed * 0.025) % 1;
      pw.mat.emissiveIntensity = 0.62 + Math.sin(elapsed * 2.6) * 0.14;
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

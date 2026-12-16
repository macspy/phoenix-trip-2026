// site/js/venues-3d.js
// Modular Three.js (0.170.0 ESM) 360°-explorable Phoenix Architectural Venues & Hotels Campus
// Aligns seamlessly with world-terrain.js phoenixHubOrigin (pure +X approach),
// game-engine.js (world target + relative camOffset), ui-integrator ({ label, url, primary }),
// and recon-assets real Phoenix architecture + official Fuentes Rally III nocturnal desert noir artwork.
// ZERO PII / ZERO QR codes / ZERO external image fetches (100% procedural PBR + CanvasTexture).

const ARCH_PALETTE = {
  // Campus Plaza & Streetscape
  plazaStone: 0xd9c2a3,
  plazaTerracotta: 0xb85c38,
  asphalt: 0x262426,
  sidewalk: 0xc9b8a0,
  palmTrunk: 0x6b4f3a,
  palmFrond: 0x3b6e44,
  palmFrondLight: 0x4d8252,

  // 1. Phoenix Convention Center — North Building (Populous / Leo A Daly: canyon sandstone, AZ copper, desert-sky glass)
  pccSandstone: 0xc99a6b,
  pccSandstoneDeep: 0xa8774e,
  pccCopper: 0xb87333,
  pccCopperWeathered: 0x9e5a38,
  pccBronze: 0x4a3428,
  pccSkyGlass: 0x2d6e7e,

  // 2. Central Station Garage (2025/26 Multistudio: luminous crisp-white 33-story Maeve + 22-story ANOVA + underground 8'2")
  csCrispWhite: 0xf4f3ef,
  csWarmWhite: 0xe7e4dc,
  csPlazaGray: 0xb8b2a8,
  csGlass: 0x2a455d,
  csSafeGreen: 0x1ee68a,
  csDangerRed: 0xff3347,

  // 3. Sonesta Select Camelback (4-story Southwest sand stucco, terracotta-tile eaves, turquoise pool & hot tub, Camelback)
  sonestaStucco: 0xdec9a8,
  sonestaStuccoWarm: 0xd0b289,
  sonestaTerracotta: 0xb85536,
  sonestaTrim: 0x5c3c2e,
  sonestaPool: 0x1cc5c9,
  camelbackRock1: 0xb65a3c,
  camelbackRock2: 0x94422c,
  camelbackRock3: 0xcf7a4e,

  // 4. Holiday Inn Express Airport North (2019 4-story tan/white EIFS, charcoal stone veneer base, IHG cobalt fin)
  hieWhite: 0xf5f5f3,
  hieTan: 0xe8dfd1,
  hieStoneBase: 0x4a4d52,
  hieCobalt: 0x005daa,
  hieCobaltBright: 0x1a82e8,
  hieBreakfastGlow: 0xffcf77,

  // 5. Fuentes Rally III (Official FRIII Poster Noir: obsidian #0B0B0B, crimson #CB1414 -> molten amber #FF8A3D, bone #F4F4F2)
  rallyObsidian: 0x0b0b0b,
  rallyDarkSlate: 0x151517,
  rallyHairline: 0x262624,
  rallyCrimson: 0xcb1414,
  rallyCrimsonDeep: 0xb80909,
  rallyCrimsonBright: 0xd11414,
  rallyAmber: 0xff8a3d,
  rallyAmberHot: 0xffb978,
  rallyBone: 0xf4f4f2,

  // 6. Downtown Nightlife & Mortgage Matchup Center Arena
  brickWarm: 0x8f3f30,
  brickDark: 0x5d2d28,
  stuccoVintage: 0xcfb492,
  arenaMetal: 0x3b4454,
  arenaSurgeRed: 0xff2238
};

// Pure +X approach from world-terrain.js (road arrives from -X moving +X into hubOrigin)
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

// ---------- PROCEDURAL CANVASTEXTURE GENERATORS ----------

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

/**
 * Crisp architectural sign / marquee CanvasTexture (supports wide-tracked monospace typography!)
 */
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
    stripeHazard = false,
    hairlineY = null,
    hairlineColor = '#262624'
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

  // Subtle architectural brushed lines
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < height; y += 6) {
    ctx.fillRect(0, y, width, 2);
  }

  if (stripeHazard) {
    const stripeH = Math.round(height * 0.14);
    ctx.save();
    ctx.fillStyle = stripeHazard;
    for (let x = -height; x < width + height; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x + 12, stripeH);
      ctx.lineTo(x - 12, stripeH);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x, height - stripeH);
      ctx.lineTo(x + 24, height - stripeH);
      ctx.lineTo(x + 12, height);
      ctx.lineTo(x - 12, height);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  if (accentBar) {
    ctx.fillStyle = accentBar;
    ctx.fillRect(borderWidth + 6, borderWidth + 6, 14, height - (borderWidth + 6) * 2);
  }

  if (hairlineY !== null) {
    ctx.fillStyle = hairlineColor;
    ctx.fillRect(borderWidth + 14, Math.round(height * hairlineY), width - (borderWidth + 14) * 2, 3);
  }

  if (border && borderWidth > 0) {
    ctx.strokeStyle = border;
    ctx.lineWidth = borderWidth;
    ctx.strokeRect(borderWidth / 2, borderWidth / 2, width - borderWidth, height - borderWidth);
  }

  const count = lines.length;
  lines.forEach((line, idx) => {
    const text = typeof line === 'string' ? line : line.text;
    const size = line.size || (count === 1 ? Math.round(height * 0.34) : Math.round(height * (idx === 0 ? 0.28 : 0.17)));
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
      yPos = height * (idx === 0 ? 0.37 : 0.74);
    } else {
      yPos = height * (0.24 + idx * (0.54 / (count - 1)));
    }

    if (glowColor) {
      ctx.save();
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = line.glowBlur || 20;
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
 * Architectural lit/unlit window grid facade texture (1 draw call per facade!)
 */
function makeWindowFacadeTexture(THREE, {
  cols = 8,
  rows = 6,
  wallColor = '#d8c7b0',
  mullionColor = '#3a3430',
  darkWindow = '#1b2c3d',
  litColors = ['#ffd48a', '#ffe4ad', '#ffbe6b', '#cfe6ff'],
  litChance = 0.55,
  spandrelBand = null,
  seed = 101
} = {}) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, w, h);

  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    if (spandrelBand) {
      ctx.fillStyle = spandrelBand;
      ctx.fillRect(0, r * cellH, w, cellH * 0.22);
    }
    for (let c = 0; c < cols; c++) {
      const padX = cellW * 0.14;
      const padY = cellH * 0.18;
      const wx = c * cellW + padX;
      const wy = r * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 1.8;

      ctx.fillStyle = mullionColor;
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      const isLit = rng() < litChance;
      if (isLit) {
        const cLit = litColors[Math.floor(rng() * litColors.length)];
        const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        grad.addColorStop(0, cLit);
        grad.addColorStop(1, '#d99b52');
        ctx.fillStyle = grad;
      } else {
        const grad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        grad.addColorStop(0, darkWindow);
        grad.addColorStop(1, '#101c29');
        ctx.fillStyle = grad;
      }
      ctx.fillRect(wx, wy, ww, wh);

      ctx.fillStyle = mullionColor;
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(wx + 2, wy + 2, ww * 0.35, wh * 0.22);
    }
  }

  return finalizeTexture(THREE, canvas);
}

/**
 * Grooved Desert-Sandstone Canyon Strata Texture for PCC North Building Towers
 */
function makeSandstoneStrataTexture(THREE) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#d6aa7c');
  grad.addColorStop(0.28, '#c28d5d');
  grad.addColorStop(0.55, '#b17b4e');
  grad.addColorStop(0.82, '#c89769');
  grad.addColorStop(1.0, '#9e6b43');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Horizontal Grand Canyon architectural grooves
  for (let y = 0; y < h; y += 14) {
    ctx.fillStyle = 'rgba(58, 34, 18, 0.28)';
    ctx.fillRect(0, y, w, 3);
    ctx.fillStyle = 'rgba(255, 232, 198, 0.16)';
    ctx.fillRect(0, y + 3, w, 2);
  }
  return finalizeTexture(THREE, canvas, { repeatX: 1, repeatY: 2 });
}

/**
 * Weathered Arizona Copper & Perforated Bronze Panel Texture for PCC North Building
 */
function makePerforatedCopperTexture(THREE) {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#c47b42');
  grad.addColorStop(0.32, '#9e5a38');
  grad.addColorStop(0.62, '#b87333');
  grad.addColorStop(0.86, '#87482b');
  grad.addColorStop(1.0, '#aa6336');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 16) {
    ctx.fillStyle = 'rgba(40, 20, 12, 0.34)';
    ctx.fillRect(0, y, w, 3);
    ctx.fillStyle = 'rgba(255, 212, 165, 0.16)';
    ctx.fillRect(0, y + 3, w, 2);
  }
  for (let y = 8; y < h; y += 16) {
    for (let x = 8; x < w; x += 16) {
      const wave = Math.sin(x * 0.03 + y * 0.02);
      ctx.fillStyle = wave > 0.2 ? 'rgba(255, 198, 120, 0.30)' : 'rgba(28, 16, 10, 0.25)';
      ctx.fillRect(x, y, 5, 5);
    }
  }
  ctx.fillStyle = 'rgba(35, 18, 12, 0.44)';
  for (let x = 0; x < w; x += 64) {
    ctx.fillRect(x, 0, 3, h);
  }

  return finalizeTexture(THREE, canvas, { repeatX: 2, repeatY: 1 });
}

/**
 * Molten Crimson -> Incandescent Amber Vertical Gradient Texture for Fuentes Rally III "III" Monoliths!
 */
function makeRallyMonolithTexture(THREE) {
  const w = 256;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Top deep blood-crimson (#8C0505 -> #B80909 -> #D11414) melting into fiery amber-orange (#FF8A3D -> #FFB978) at base!
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(138, 6, 8, 0.96)');
  grad.addColorStop(0.32, 'rgba(184, 9, 9, 0.94)');
  grad.addColorStop(0.62, 'rgba(209, 20, 20, 0.92)');
  grad.addColorStop(0.84, 'rgba(255, 118, 46, 0.88)');
  grad.addColorStop(1.0, 'rgba(255, 185, 120, 0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical obsidian-noir architectural rib lines
  ctx.fillStyle = 'rgba(11, 11, 11, 0.16)';
  for (let x = 0; x < w; x += 32) {
    ctx.fillRect(x, 0, 3, h);
  }
  // Subtle fiery inner core highlight
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0.0, 'rgba(0,0,0,0.28)');
  hGrad.addColorStop(0.5, 'rgba(255,220,180,0.16)');
  hGrad.addColorStop(1.0, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);

  return finalizeTexture(THREE, canvas);
}

/**
 * Molten Crimson-to-Amber Low Horizon Ground Fog Halo Texture for Fuentes Rally III
 */
function makeMoltenFogTexture(THREE) {
  const s = 512;
  const canvas = createCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, s * 0.49);
  grad.addColorStop(0.0, 'rgba(255, 185, 120, 0.85)');
  grad.addColorStop(0.24, 'rgba(255, 122, 52, 0.68)');
  grad.addColorStop(0.52, 'rgba(203, 20, 20, 0.52)');
  grad.addColorStop(0.78, 'rgba(140, 6, 8, 0.24)');
  grad.addColorStop(1.0, 'rgba(11, 11, 11, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  return finalizeTexture(THREE, canvas);
}

/**
 * Open-air F-150 Surface Parking Lot Texture (painted stalls + wide F-150 bay label)
 */
function makeSurfaceLotTexture(THREE, { label = 'FREE OPEN-AIR F-150 LOT', accent = '#2EE6A0' } = {}) {
  const w = 1024;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#29272a';
  ctx.fillRect(0, 0, w, h);
  const rng = createRng(771);
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rng() * w, rng() * h, 4, 4);
  }

  ctx.strokeStyle = 'rgba(235, 224, 200, 0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  ctx.strokeStyle = 'rgba(248, 244, 234, 0.82)';
  ctx.lineWidth = 5;
  const stallCount = 10;
  const stallW = (w - 80) / stallCount;
  for (let i = 0; i <= stallCount; i++) {
    const x = 40 + i * stallW;
    ctx.beginPath(); ctx.moveTo(x, 26); ctx.lineTo(x, 165); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, h - 26); ctx.lineTo(x, h - 165); ctx.stroke();
  }

  // Highlighted extra-wide F-150 open-air pull-through end-cap stall
  ctx.fillStyle = 'rgba(46, 230, 160, 0.15)';
  ctx.fillRect(40, 28, stallW * 2, 136);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 30, stallW * 2 - 4, 132);
  ctx.font = '800 22px "Space Grotesk", sans-serif';
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('F-150 XL', 40 + stallW, 78);
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('NO HEIGHT BAR', 40 + stallW, 114);

  ctx.font = '800 32px "Space Grotesk", sans-serif';
  ctx.fillStyle = 'rgba(250, 245, 234, 0.86)';
  ctx.fillText(label, w * 0.54, h * 0.5);

  ctx.fillStyle = 'rgba(229, 154, 60, 0.72)';
  for (const ax of [140, 880]) {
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
  grad.addColorStop(0, '#13a8b8');
  grad.addColorStop(0.5, '#22d0d6');
  grad.addColorStop(1, '#1095a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i < w; i += 16) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
  }

  const rng = createRng(909);
  for (let i = 0; i < 42; i++) {
    const cx = rng() * w;
    const cy = rng() * h;
    ctx.strokeStyle = `rgba(215, 255, 255, ${0.22 + rng() * 0.35})`;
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
 * Holographic Orbital Banner Texture for Fuentes Rally III "LOCATION CLASSIFIED" Ring (Noir Crimson + Amber)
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
  vGrad.addColorStop(0.0, `rgba(${rgb}, 0.58)`);
  vGrad.addColorStop(0.24, `rgba(${rgb}, 0.34)`);
  vGrad.addColorStop(0.66, `rgba(${rgb}, 0.12)`);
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
 * Soft Radial Glow Texture
 */
function makeRadialGlowTexture(THREE, innerColor = 'rgba(255,200,120,0.8)', outerColor = 'rgba(255,120,50,0)') {
  const s = 256;
  const canvas = createCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.45, innerColor.replace(/[\d.]+\)$/, '0.32)'));
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);
  return finalizeTexture(THREE, canvas);
}

/**
 * Phoenix Arrival Compass Plaza Medallion Texture (flush on central roundabout!)
 */
function makeCompassPlazaTexture(THREE) {
  const s = 1024;
  const canvas = createCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  ctx.clearRect(0, 0, s, s);

  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.48, 0, Math.PI * 2);
  ctx.fillStyle = '#332e2b';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.44, 0, Math.PI * 2);
  ctx.strokeStyle = '#c8643c';
  ctx.lineWidth = 22;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.34, 0, Math.PI * 2);
  ctx.strokeStyle = '#e6c99d';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.30);
    ctx.lineTo(22, -s * 0.11);
    ctx.lineTo(0, -s * 0.06);
    ctx.lineTo(-22, -s * 0.11);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#d9783e' : '#e5b869';
    ctx.fill();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = '#241f1c';
  ctx.fill();
  ctx.strokeStyle = '#e59a3c';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.font = '800 34px "Space Grotesk", sans-serif';
  ctx.fillStyle = '#faf5eb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PHOENIX', cx, cy - 16);
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#e59a3c';
  ctx.fillText('MI 406.2', cx, cy + 20);

  return finalizeTexture(THREE, canvas);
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

// ---------- SHARED GEOMETRY & PROP HELPERS ----------

function createSignMesh(THREE, width, height, texture, {
  frameColor = 0x222024,
  emissiveIntensity = 0.88,
  depth = 0.24,
  doubleSided = false
} = {}) {
  const g = new THREE.Group();
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.24, height + 0.24, depth),
    new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.48, metalness: 0.6 })
  );
  g.add(housing);

  const faceMat = new THREE.MeshStandardMaterial({
    map: texture,
    emissiveMap: texture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness: 0.35,
    metalness: 0.1
  });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
  front.position.z = depth * 0.5 + 0.02;
  g.add(front);

  if (doubleSided) {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
    back.position.z = -(depth * 0.5 + 0.02);
    back.rotation.y = Math.PI;
    g.add(back);
  }
  return g;
}

/**
 * Weathered Phoenix Boulevard Asphalt Texture (white edge lines + golden dashed centerline)
 */
function makeBoulevardRoadTexture(THREE) {
  const w = 256;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#262427';
  ctx.fillRect(0, 0, w, h);

  const rng = createRng(404);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.03)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(rng() * w, rng() * h, 3, 3);
  }

  // Crisp white shoulder edge lines
  ctx.fillStyle = 'rgba(245, 240, 232, 0.85)';
  ctx.fillRect(16, 0, 8, h);
  ctx.fillRect(w - 24, 0, 8, h);

  // Golden desert dashed centerline
  ctx.fillStyle = '#e8ae4c';
  for (let y = 24; y < h; y += 128) {
    ctx.fillRect(w * 0.5 - 5, y, 10, 68);
  }

  const tex = finalizeTexture(THREE, canvas, { repeatX: 1, repeatY: 1 });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Single-draw-call merged 9-frond sculpted Phoenix Date Palm Crown BufferGeometry (mobile 60 FPS!)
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

    // Inner rising frond arch
    pushQuad(
      pt(0.12 * scale, -halfW * 0.5, 0.05 * scale),
      pt(0.12 * scale, halfW * 0.5, 0.05 * scale),
      pt(midR, halfW, midY),
      pt(midR, -halfW, midY),
      0, 1, 0
    );
    // Outer drooping palm frond tip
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

function createPalmTree(THREE, shared, { height = 8.5, scale = 1, lean = 0.08, seed = 1 } = {}) {
  const rng = createRng(seed);
  const g = new THREE.Group();

  // Single tapered sculpted trunk (1 draw call!)
  const h = height * scale;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19 * scale, 0.34 * scale, h, 7),
    shared.palmTrunkMat
  );
  trunk.position.set(lean * h * 0.25, h * 0.5, 0);
  trunk.rotation.z = -lean * 0.45;
  trunk.castShadow = true;
  g.add(trunk);

  // Single merged 9-frond sculpted crown (1 draw call, sways smoothly in desert breeze!)
  const crown = new THREE.Mesh(shared.palmCrownGeo, shared.palmFrondMat);
  crown.position.set(lean * h * 0.48, h * 0.98, 0);
  crown.scale.setScalar(scale);
  crown.rotation.y = rng() * Math.PI * 2;
  g.add(crown);

  return { group: g, crown, phase: rng() * Math.PI * 2 };
}

/**
 * Dark Silhouetted Gnarled Desert Tree / Twisted Mesquite (Official FRIII Poster Motif!)
 */
function createGnarledDesertTree(THREE, { scale = 1.0, seed = 13 } = {}) {
  const rng = createRng(seed);
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0c090a,
    roughness: 0.95,
    metalness: 0.05
  });

  // Twisted trunk
  const trunkH = 2.6 * scale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale, 0.32 * scale, trunkH, 6), darkMat);
  trunk.position.y = trunkH * 0.5;
  trunk.rotation.z = (rng() - 0.5) * 0.28;
  trunk.rotation.x = (rng() - 0.5) * 0.2;
  trunk.castShadow = true;
  g.add(trunk);

  // 5 gnarled crooked desert boughs reaching outward into the crimson fog
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2 + (rng() - 0.5) * 0.5;
    const bLen = (2.1 + rng() * 1.4) * scale;
    const boughPivot = new THREE.Group();
    boughPivot.position.set(0, trunkH * (0.68 + rng() * 0.25), 0);
    boughPivot.rotation.y = yaw;

    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.15 * scale, bLen, 5), darkMat);
    b1.position.set(0, bLen * 0.42, bLen * 0.25);
    b1.rotation.x = 0.58 + rng() * 0.25;
    boughPivot.add(b1);

    // Forked jagged twig off main bough
    const twigLen = bLen * 0.65;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * scale, 0.07 * scale, twigLen, 5), darkMat);
    twig.position.set((rng() - 0.5) * 0.4 * scale, bLen * 0.78, bLen * 0.58);
    twig.rotation.x = 0.85 + rng() * 0.3;
    twig.rotation.z = (rng() - 0.5) * 0.7;
    boughPivot.add(twig);

    g.add(boughPivot);
  }
  return g;
}

function createParkedCar(THREE, colorHex = 0x5a6470) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4, metalness: 0.45 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2634, roughness: 0.15, metalness: 0.8 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.85 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.66, 4.35), bodyMat);
  chassis.position.y = 0.58;
  chassis.castShadow = true;
  g.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.58, 2.2), glassMat);
  cabin.position.set(0, 1.15, -0.15);
  g.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 1.9), bodyMat);
  roof.position.set(0, 1.46, -0.15);
  g.add(roof);

  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.86, 1.32], [0.86, 1.32], [-0.86, -1.32], [0.86, -1.32]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.32, wz);
    g.add(w);
  }
  return g;
}

function createWavingFlag(THREE, texture, { poleHeight = 11.5, flagW = 3.2, flagH = 1.95 } = {}) {
  const g = new THREE.Group();

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.11, poleHeight, 8),
    new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.3, metalness: 0.85 })
  );
  pole.position.y = poleHeight * 0.5;
  pole.castShadow = true;
  g.add(pole);

  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xe5b250, roughness: 0.25, metalness: 0.9 })
  );
  finial.position.y = poleHeight + 0.1;
  g.add(finial);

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

function createStreetLamp(THREE, glowTex, height = 6.2) {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x35312f, roughness: 0.55, metalness: 0.7 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, height, 8), poleMat);
  pole.position.y = height * 0.5;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.09, 0.09), poleMat);
  arm.position.set(0.4, height - 0.15, 0);
  g.add(arm);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffdea6 })
  );
  bulb.position.set(0.78, height - 0.3, 0);
  g.add(bulb);

  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(6.2, 6.2),
    new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0.6, 0.08, 0);
  g.add(pool);

  return g;
}

// ---------- VENUE 1: PHOENIX CONVENTION CENTER — NORTH BUILDING (Populous / Leo A Daly) ----------

function buildPCCVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Raised travertine Third Street Canyon civic plaza
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(38, 0.24, 30),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.plazaStone, roughness: 0.85 })
  );
  pad.position.y = 0.12;
  pad.receiveShadow = true;
  g.add(pad);

  const stepMat = new THREE.MeshStandardMaterial({ color: 0xb99d7c, roughness: 0.8 });
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(20, 0.22, 2.2), stepMat);
  step1.position.set(0, 0.28, 10.6);
  step1.receiveShadow = true;
  g.add(step1);

  const sandstoneTex = makeSandstoneStrataTexture(THREE);
  const sandstoneMat = new THREE.MeshStandardMaterial({ map: sandstoneTex, roughness: 0.78 });
  const copperTex = makePerforatedCopperTexture(THREE);
  const copperMat = new THREE.MeshStandardMaterial({
    map: copperTex,
    roughness: 0.4,
    metalness: 0.64,
    emissive: new THREE.Color(0x3a1808),
    emissiveIntensity: 0.32
  });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.pccBronze, roughness: 0.4, metalness: 0.75 });

  // Main convention hall volume
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(30, 12.2, 18), sandstoneMat);
  mainBody.position.set(0, 6.3, -2.5);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  g.add(mainBody);

  // Iconic FLANKING GROOVED DESERT-SANDSTONE CANYON STRATA TOWERS (Grand Canyon Spires flanking Third St Canyon!)
  for (const sx of [-13.6, 13.6]) {
    const canyonTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 15.6, 7.2), sandstoneMat);
    canyonTower.position.set(sx, 8.0, 4.6);
    canyonTower.castShadow = true;
    canyonTower.receiveShadow = true;
    g.add(canyonTower);

    // Horizontal bronze canyon reveal notches on the towers
    for (let y = 3.2; y <= 13.6; y += 3.4) {
      const reveal = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.34, 7.5), bronzeMat);
      reveal.position.set(sx, y, 4.6);
      g.add(reveal);
    }
  }

  // Upper Weathered AZ Copper & Perforated Bronze Cladding Band
  const copperUpper = new THREE.Mesh(new THREE.BoxGeometry(31.2, 6.4, 18.8), copperMat);
  copperUpper.position.set(0, 9.6, -2.5);
  copperUpper.castShadow = true;
  g.add(copperUpper);

  // Cantilevered bronze louvers (front + sides + rear for 360° craftsmanship!)
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 7.2, 1.35), bronzeMat);
    fin.position.set(i * 4.2, 9.6, 7.1);
    fin.castShadow = true;
    g.add(fin);
  }
  for (const sx of [-15.8, 15.8]) {
    for (let z = -9; z <= 0; z += 4.3) {
      const sideFin = new THREE.Mesh(new THREE.BoxGeometry(0.8, 11.4, 0.45), bronzeMat);
      sideFin.position.set(sx, 6.0, z);
      g.add(sideFin);
    }
  }
  const rearCopperBand = new THREE.Mesh(new THREE.BoxGeometry(28, 3.2, 0.7), copperMat);
  rearCopperBand.position.set(0, 4.4, -11.7);
  g.add(rearCopperBand);

  // EXPANSIVE REFLECTIVE TURQUOISE-TINTED DESERT-SKY GLASS ATRIUM LOBBY
  const atriumGlassTex = makeWindowFacadeTexture(THREE, {
    cols: 10,
    rows: 4,
    wallColor: '#2d5c68',
    mullionColor: '#4a3528',
    darkWindow: '#235e6e',
    litColors: ['#ffd48f', '#ffe3b3', '#7be0e8', '#ffbd69'],
    litChance: 0.84,
    seed: 202
  });
  const atriumMat = new THREE.MeshStandardMaterial({
    map: atriumGlassTex,
    emissiveMap: atriumGlassTex,
    emissive: new THREE.Color(0xffbe66),
    emissiveIntensity: 0.52,
    roughness: 0.14,
    metalness: 0.72
  });
  const atrium = new THREE.Mesh(new THREE.BoxGeometry(21.4, 7.0, 4.4), atriumMat);
  atrium.position.set(0, 3.7, 7.4);
  atrium.castShadow = true;
  g.add(atrium);

  // Street-level Porte-Cochère Sun-Canopy Roof over Atrium
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(25.0, 0.75, 7.2), bronzeMat);
  canopy.position.set(0, 7.45, 9.2);
  canopy.castShadow = true;
  g.add(canopy);

  const canopyGlow = new THREE.Mesh(
    new THREE.BoxGeometry(24.2, 0.16, 0.26),
    new THREE.MeshBasicMaterial({ color: 0xffc470 })
  );
  canopyGlow.position.set(0, 7.06, 12.6);
  g.add(canopyGlow);

  for (const cx of [-9.8, -3.5, 3.5, 9.8]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 7.2, 10), bronzeMat);
    col.position.set(cx, 3.7, 11.4);
    col.castShadow = true;
    g.add(col);
  }

  // Rooftop crown + HERO ILLUMINATED MARQUEE
  const roofCrown = new THREE.Mesh(new THREE.BoxGeometry(22, 1.8, 12), bronzeMat);
  roofCrown.position.set(0, 13.8, -3.2);
  g.add(roofCrown);

  const roofSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 224,
    bg: '#14223d',
    bg2: '#0d1629',
    border: '#d97a41',
    borderWidth: 10,
    lines: [
      { text: 'AMERICAFEST 2026 · NORTH BLDG', size: 54, color: '#ffffff', glow: '#ff8a47', glowBlur: 18 },
      { text: 'PHOENIX CONVENTION CENTER · DEC 17–20 · LOWER LEVEL', size: 28, color: '#f3c375' }
    ]
  });
  const roofSign = createSignMesh(THREE, 23.5, 4.0, roofSignTex, { emissiveIntensity: 0.94, doubleSided: true });
  roofSign.position.set(0, 15.8, 5.2);
  g.add(roofSign);

  const entrySignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 140,
    bg: '#2b1e18',
    border: '#e59a3c',
    borderWidth: 6,
    lines: [
      { text: '100 N 3RD ST · WED EARLY CHECK-IN 2–7 PM MST · PAID ADULT GA', size: 32, color: '#faf3e6' }
    ]
  });
  const entrySign = createSignMesh(THREE, 19.5, 1.65, entrySignTex, { emissiveIntensity: 0.85 });
  entrySign.position.set(0, 8.3, 12.8);
  g.add(entrySign);

  // CLEAR-BAG SECURITY PORTAL ON ENTRY PLAZA
  const portalGroup = new THREE.Group();
  portalGroup.position.set(0, 0.24, 13.7);
  const archMat = new THREE.MeshStandardMaterial({ color: 0x263248, roughness: 0.35, metalness: 0.7 });
  for (const px of [-4.2, 0, 4.2]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.2, 0.65), archMat);
    pillar.position.set(px, 1.6, 0);
    portalGroup.add(pillar);
  }
  const portalBarTex = makeSignTexture(THREE, {
    width: 1024,
    height: 160,
    bg: '#102845',
    border: '#4fd1ff',
    borderWidth: 8,
    lines: [
      { text: 'CLEAR BAGS ≤ 12"×6"×12" ONLY · PHOTO ID REQUIRED', size: 36, color: '#8ee8ff', glow: '#29b6f6', glowBlur: 14 },
      { text: 'NO BACKPACKS · NO METAL WATER BOTTLES · NO BAG CHECK', size: 22, color: '#ffcf7d' }
    ]
  });
  const portalHeader = createSignMesh(THREE, 9.6, 1.45, portalBarTex, { emissiveIntensity: 0.95, doubleSided: true });
  portalHeader.position.set(0, 3.7, 0);
  portalGroup.add(portalHeader);
  g.add(portalGroup);

  // 3 Animated Waving Flags along front plaza
  [
    { x: -14.2, z: 12.4, variant: 'us' },
    { x: -11.4, z: 13.4, variant: 'az' },
    { x: 13.6, z: 12.6, variant: 'amfest' }
  ].forEach((fs, i) => {
    const fl = createWavingFlag(THREE, makeFlagTexture(THREE, fs.variant), { poleHeight: 11.4 });
    fl.group.position.set(fs.x, 0.24, fs.z);
    g.add(fl.group);
    animHooks.flags.push({ ...fl, phase: i * 1.4 });
  });

  const lobbyLight = new THREE.PointLight(0xffb563, 24, 34, 2);
  lobbyLight.position.set(0, 5.2, 11.5);
  g.add(lobbyLight);

  for (const [px, pz, s] of [[-16.5, 11.8, 1.05], [16.5, 11.8, 1.05], [-16.8, -11.0, 0.95], [16.8, -11.0, 0.95]]) {
    const palm = createPalmTree(THREE, shared, { height: 8.6, scale: s, seed: Math.round(px * 13 + pz * 7) + 400 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  return g;
}

// ---------- VENUE 2: CENTRAL STATION GARAGE (2025/26 CRISP WHITE TWIN TOWERS + 8'2" vs 6'4"!) ----------

function buildCentralStationVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Open Civic Transit Plaza slab (parking is below-grade!)
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(36, 0.24, 30),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.csPlazaGray, roughness: 0.82 })
  );
  pad.position.y = 0.12;
  pad.receiveShadow = true;
  g.add(pad);

  const crispWhiteMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.csCrispWhite,
    roughness: 0.42,
    metalness: 0.12
  });
  const warmWhiteMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.csWarmWhite,
    roughness: 0.48,
    metalness: 0.1
  });
  const podiumGlassMat = new THREE.MeshStandardMaterial({
    color: 0x30506b,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.22,
    roughness: 0.18,
    metalness: 0.72
  });

  // Open Active Ground-Floor Civic Transit Podium (glazed transit pavilion + crisp white structural frame)
  const podiumBase = new THREE.Mesh(new THREE.BoxGeometry(31.5, 4.8, 16.5), podiumGlassMat);
  podiumBase.position.set(0, 2.6, -4.4);
  podiumBase.castShadow = true;
  g.add(podiumBase);

  const podiumSlab = new THREE.Mesh(new THREE.BoxGeometry(33.2, 0.7, 18.2), crispWhiteMat);
  podiumSlab.position.set(0, 5.2, -4.4);
  podiumSlab.castShadow = true;
  g.add(podiumSlab);

  // LUMINOUS CRISP-WHITE TWIN TOWERS (Compass accurate: West = 22-story ANOVA, East = 33-story The Maeve!)
  const eastWinTex = makeWindowFacadeTexture(THREE, {
    cols: 6,
    rows: 13,
    wallColor: '#f4f3ef',
    mullionColor: '#c9c6be',
    darkWindow: '#253f57',
    litColors: ['#ffe6b5', '#fff2d6', '#d9f0ff', '#ffd58c'],
    litChance: 0.64,
    spandrelBand: '#f4f3ef',
    seed: 311
  });
  const westWinTex = makeWindowFacadeTexture(THREE, {
    cols: 6,
    rows: 9,
    wallColor: '#efede8',
    mullionColor: '#c7c3ba',
    darkWindow: '#213a52',
    litColors: ['#ffe6b5', '#d9f0ff', '#ffd485'],
    litChance: 0.60,
    spandrelBand: '#efede8',
    seed: 319
  });

  const eastTowerMat = new THREE.MeshStandardMaterial({
    map: eastWinTex,
    emissiveMap: eastWinTex,
    emissive: new THREE.Color(0xffdfa6),
    emissiveIntensity: 0.34,
    roughness: 0.22,
    metalness: 0.45
  });
  const westTowerMat = new THREE.MeshStandardMaterial({
    map: westWinTex,
    emissiveMap: westWinTex,
    emissive: new THREE.Color(0xffdfa6),
    emissiveIntensity: 0.32,
    roughness: 0.24,
    metalness: 0.45
  });

  // EAST TOWER: 33-Story "The Maeve" (taller iconic white tower on +X / East!)
  const towerEastH = 26.0;
  const towerEast = new THREE.Mesh(new THREE.BoxGeometry(11.0, towerEastH, 11.2), eastTowerMat);
  towerEast.position.set(7.8, 5.2 + towerEastH * 0.5, -4.4);
  towerEast.castShadow = true;
  g.add(towerEast);

  // Rhythmic horizontal crisp-white shading slab extensions every 4th floor + vertical white solar fins!
  for (let y = 9.0; y <= 30.2; y += 3.5) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(12.1, 0.44, 12.3), crispWhiteMat);
    slab.position.set(7.8, y, -4.4);
    slab.castShadow = true;
    g.add(slab);
  }
  for (const fx of [3.2, 6.2, 9.4, 12.4]) {
    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.28, towerEastH + 0.8, 11.8), warmWhiteMat);
    vFin.position.set(fx, 5.2 + towerEastH * 0.5, -4.4);
    g.add(vFin);
  }

  // WEST TOWER: 22-Story "ANOVA" (companion crisp-white tower on -X / West!)
  const towerWestH = 18.2;
  const towerWest = new THREE.Mesh(new THREE.BoxGeometry(10.6, towerWestH, 10.6), westTowerMat);
  towerWest.position.set(-7.8, 5.2 + towerWestH * 0.5, -4.4);
  towerWest.castShadow = true;
  g.add(towerWest);

  for (let y = 8.8; y <= 23.0; y += 3.5) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.42, 11.6), crispWhiteMat);
    slab.position.set(-7.8, y, -4.4);
    slab.castShadow = true;
    g.add(slab);
  }
  for (const fx of [-12.2, -9.2, -6.2, -3.4]) {
    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.26, towerWestH + 0.6, 11.2), warmWhiteMat);
    vFin.position.set(fx, 5.2 + towerWestH * 0.5, -4.4);
    g.add(vFin);
  }

  // Clean emerald-green architectural crown rim marking the BOOKED garage!
  const crownGlowE = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 0.28, 12.4),
    new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.csSafeGreen })
  );
  crownGlowE.position.set(7.8, 31.6, -4.4);
  g.add(crownGlowE);

  // Complex Architectural Sign on Podium Facade
  const csMainSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 176,
    bg: '#10261f',
    bg2: '#091713',
    border: '#1ee68a',
    borderWidth: 8,
    lines: [
      { text: 'CENTRAL STATION GARAGE · 300 N CENTRAL AVE', size: 40, color: '#ffffff', glow: '#1ee68a', glowBlur: 14 },
      { text: 'BOOKED THU–SUN (4×24 HR) · BELOW-GRADE W POLK ST RAMP · 6-MIN WALK TO PCC', size: 21, color: '#8effc8' }
    ]
  });
  const csMainSign = createSignMesh(THREE, 23.0, 3.0, csMainSignTex, { emissiveIntensity: 0.92, doubleSided: true });
  csMainSign.position.set(0, 7.2, 4.9);
  g.add(csMainSign);

  // ---------- HERO FEATURE A: BELOW-GRADE W POLK ST DOWN-RAMP + GREEN 8'2" CLEARANCE BAR ----------
  const rampGroup = new THREE.Group();
  rampGroup.position.set(-5.8, 0.24, 8.8);

  const tunnelPortal = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 4.8, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x0e1416, roughness: 0.9 })
  );
  tunnelPortal.position.set(0, 2.2, -4.6);
  rampGroup.add(tunnelPortal);

  const tunnelGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 3.6),
    new THREE.MeshBasicMaterial({ color: 0x185c42 })
  );
  tunnelGlow.position.set(0, 2.1, -3.45);
  rampGroup.add(tunnelGlow);

  // Downward asphalt ramp descending below grade
  const rampSlope = new THREE.Mesh(
    new THREE.BoxGeometry(8.6, 0.25, 11.2),
    new THREE.MeshStandardMaterial({ color: 0x242529, roughness: 0.88 })
  );
  rampSlope.position.set(0, -0.32, 0.5);
  rampSlope.rotation.x = 0.13;
  rampSlope.receiveShadow = true;
  rampGroup.add(rampSlope);

  const rampArrowTex = makeSignTexture(THREE, {
    width: 512,
    height: 256,
    bg: '#232529',
    border: '#1ee68a',
    borderWidth: 6,
    lines: [
      { text: '▼ W POLK ST DOWN-RAMP ▼', size: 36, color: '#1ee68a', glow: '#1ee68a', glowBlur: 10 },
      { text: 'SCAN QUAD-FOLD QR PASS', size: 26, color: '#f5f2ea' }
    ]
  });
  const rampDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 3.2),
    new THREE.MeshBasicMaterial({ map: rampArrowTex })
  );
  rampDecal.rotation.x = -Math.PI / 2 + 0.13;
  rampDecal.position.set(0, 0.12, 2.2);
  rampGroup.add(rampDecal);

  for (const wx of [-4.6, 4.6]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.35, 10.6), warmWhiteMat);
    wall.position.set(wx, 0.65, 0.5);
    wall.castShadow = true;
    rampGroup.add(wall);
  }

  // GLOWING GREEN 8'2" OVERHEAD GANTRY (proportional height: 8'2" -> 3.85m vs 6'4.7" F-150 -> 3.04m!)
  const safeHeightY = 3.85;
  const gantrySteelMat = new THREE.MeshStandardMaterial({ color: 0x1e2b27, roughness: 0.35, metalness: 0.75 });
  for (const gx of [-5.1, 5.1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, safeHeightY + 2.2, 0.45), gantrySteelMat);
    post.position.set(gx, (safeHeightY + 2.2) * 0.5, 4.6);
    post.castShadow = true;
    rampGroup.add(post);
  }

  const safeBannerTex = makeSignTexture(THREE, {
    width: 1024,
    height: 224,
    bg: '#082b1d',
    bg2: '#041a11',
    border: '#1ee68a',
    borderWidth: 10,
    stripeHazard: 'rgba(30, 230, 138, 0.35)',
    lines: [
      { text: '8\'2" CLEARANCE • F-150 SAFE', size: 54, color: '#38ffa3', glow: '#1ee68a', glowBlur: 20 },
      { text: 'BOOKED 4×24 HR · +21" ROOF MARGIN OVER 6\'4.7" RIG', size: 26, color: '#f4fff8' }
    ]
  });
  const safeBanner = createSignMesh(THREE, 11.4, 2.35, safeBannerTex, {
    frameColor: 0x0c3d28,
    emissiveIntensity: 1.0,
    doubleSided: true
  });
  safeBanner.position.set(0, safeHeightY + 1.45, 4.6);
  rampGroup.add(safeBanner);

  const safeBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 9.2, 12),
    new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.csSafeGreen })
  );
  safeBar.rotation.z = Math.PI / 2;
  safeBar.position.set(0, safeHeightY, 4.6);
  rampGroup.add(safeBar);
  for (const cx of [-3.6, 3.6]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6), gantrySteelMat);
    chain.position.set(cx, safeHeightY + 0.3, 4.6);
    rampGroup.add(chain);
  }

  // Translucent F-150 Roofline Reference Gauge clearly showing 21+ inches of green breathing room!
  const f150RoofHeightY = 3.04;
  const truckRefGreen = new THREE.Mesh(
    new THREE.BoxGeometry(3.1, f150RoofHeightY, 0.25),
    new THREE.MeshBasicMaterial({ color: 0xc4211d, transparent: true, opacity: 0.25 })
  );
  truckRefGreen.position.set(0, f150RoofHeightY * 0.5, 4.6);
  rampGroup.add(truckRefGreen);
  const truckRefEdgesG = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(3.1, f150RoofHeightY, 0.3)),
    new THREE.LineBasicMaterial({ color: 0xff7052 })
  );
  truckRefEdgesG.position.copy(truckRefGreen.position);
  rampGroup.add(truckRefEdgesG);

  g.add(rampGroup);

  // ---------- HERO FEATURE B: ADJACENT RED COMPARISON GANTRY (6'4" CHASE / REGENCY — TOO LOW!) ----------
  const dangerGroup = new THREE.Group();
  dangerGroup.position.set(8.6, 0.24, 10.6);

  const dangerHeightY = 2.98; // LOWER than the 3.04m F-150 roof!
  const dangerPostMat = new THREE.MeshStandardMaterial({ color: 0x3a1418, roughness: 0.4, metalness: 0.7 });
  for (const dx of [-4.4, 4.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, dangerHeightY + 2.3, 0.4), dangerPostMat);
    post.position.set(dx, (dangerHeightY + 2.3) * 0.5, 0);
    post.castShadow = true;
    dangerGroup.add(post);
  }

  const dangerBannerTex = makeSignTexture(THREE, {
    width: 1024,
    height: 224,
    bg: '#33080e',
    bg2: '#1c0407',
    border: '#ff3347',
    borderWidth: 10,
    stripeHazard: 'rgba(255, 51, 71, 0.45)',
    lines: [
      { text: '6\'4" CHASE / REGENCY — TOO LOW!', size: 48, color: '#ff5263', glow: '#ff2238', glowBlur: 20 },
      { text: 'F-150 ROOF 6\'4.7" + ANTENNA · DO NOT ENTER!', size: 28, color: '#ffd9dd' }
    ]
  });
  const dangerBanner = createSignMesh(THREE, 10.0, 2.2, dangerBannerTex, {
    frameColor: 0x4d0b14,
    emissiveIntensity: 1.0,
    doubleSided: true
  });
  dangerBanner.position.set(0, dangerHeightY + 1.55, 0);
  dangerGroup.add(dangerBanner);

  const dangerBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.15, 8.2, 12),
    new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.csDangerRed })
  );
  dangerBar.rotation.z = Math.PI / 2;
  dangerBar.position.set(0, dangerHeightY, 0);
  dangerGroup.add(dangerBar);
  animHooks.pulseMeshes.push({ mesh: dangerBar, base: 1.0, amp: 0.22, speed: 4.5, type: 'scaleY' });

  const truckRefRed = new THREE.Mesh(
    new THREE.BoxGeometry(3.1, f150RoofHeightY + 0.14, 0.25),
    new THREE.MeshBasicMaterial({ color: 0xff3347, transparent: true, opacity: 0.28 })
  );
  truckRefRed.position.set(0, (f150RoofHeightY + 0.14) * 0.5, 0);
  dangerGroup.add(truckRefRed);
  const truckRefEdgesR = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(3.1, f150RoofHeightY + 0.14, 0.3)),
    new THREE.LineBasicMaterial({ color: 0xff5a6a })
  );
  truckRefEdgesR.position.copy(truckRefRed.position);
  dangerGroup.add(truckRefEdgesR);

  const xPadTex = makeSignTexture(THREE, {
    width: 512,
    height: 256,
    bg: '#2b1418',
    border: '#ff3347',
    borderWidth: 8,
    lines: [{ text: '✕ AVOID 6\'4"–6\'5" GARAGES', size: 34, color: '#ff6675' }]
  });
  const xPad = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 3.2), new THREE.MeshBasicMaterial({ map: xPadTex }));
  xPad.rotation.x = -Math.PI / 2;
  xPad.position.set(0, 0.06, 0.2);
  dangerGroup.add(xPad);

  g.add(dangerGroup);

  const greenLight = new THREE.PointLight(0x1ee68a, 20, 28, 2);
  greenLight.position.set(-5.8, 5.2, 13.5);
  g.add(greenLight);

  for (const [px, pz] of [[-15.8, 12.2], [15.8, 12.2], [-15.8, -12.0], [15.8, -12.0]]) {
    const palm = createPalmTree(THREE, shared, { height: 7.8, scale: 0.92, seed: Math.round(px * 9 + pz * 5) + 520 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  return g;
}

// ---------- VENUE 3: SONESTA SELECT PHOENIX CAMELBACK (#1 HOTEL PICK!) ----------

function buildSonestaVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(38, 0.24, 34),
    new THREE.MeshStandardMaterial({ color: 0xd6c0a2, roughness: 0.86 })
  );
  pad.position.y = 0.12;
  pad.receiveShadow = true;
  g.add(pad);

  const stuccoMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sonestaStucco, roughness: 0.82 });
  const warmStuccoMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sonestaStuccoWarm, roughness: 0.82 });
  const terraMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sonestaTerracotta, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sonestaTrim, roughness: 0.65 });

  const wingWinTex = makeWindowFacadeTexture(THREE, {
    cols: 8,
    rows: 4,
    wallColor: '#dec9a8',
    mullionColor: '#5c3c2e',
    darkWindow: '#263a47',
    litColors: ['#ffe0a8', '#ffd085', '#ffecbe'],
    litChance: 0.72,
    spandrelBand: '#d0b289',
    seed: 412
  });
  const wingWinMat = new THREE.MeshStandardMaterial({
    map: wingWinTex,
    emissiveMap: wingWinTex,
    emissive: new THREE.Color(0xffca7a),
    emissiveIntensity: 0.34,
    roughness: 0.45
  });

  // 4-STORY SOUTHWEST STUCCO & TERRACOTTA-EAVE L-SHAPED WINGS
  const northWing = new THREE.Mesh(new THREE.BoxGeometry(24.5, 10.4, 8.2), wingWinMat);
  northWing.position.set(-4.0, 5.4, -7.8);
  northWing.castShadow = true;
  northWing.receiveShadow = true;
  g.add(northWing);

  // Flat commercial parapet roof + Spanish terracotta-tile accent eaves
  const roofN = new THREE.Mesh(new THREE.BoxGeometry(25.4, 0.85, 9.0), terraMat);
  roofN.position.set(-4.0, 10.95, -7.8);
  roofN.castShadow = true;
  g.add(roofN);
  const parapetN = new THREE.Mesh(new THREE.BoxGeometry(24.2, 0.45, 7.8), stuccoMat);
  parapetN.position.set(-4.0, 11.55, -7.8);
  g.add(parapetN);

  const westWing = new THREE.Mesh(new THREE.BoxGeometry(8.4, 10.4, 12.5), wingWinMat);
  westWing.position.set(-12.0, 5.4, 1.4);
  westWing.castShadow = true;
  westWing.receiveShadow = true;
  g.add(westWing);

  const roofW = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.85, 13.3), terraMat);
  roofW.position.set(-12.0, 10.95, 1.4);
  roofW.castShadow = true;
  g.add(roofW);

  // Recessed balconies facing the landscaped courtyard
  for (let floor = 1; floor <= 3; floor++) {
    const by = floor * 2.5 + 0.6;
    for (let bx = -5.5; bx <= 5.5; bx += 3.6) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.0), warmStuccoMat);
      slab.position.set(bx, by, -3.3);
      g.add(slab);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.72, 0.08), trimMat);
      rail.position.set(bx, by + 0.42, -2.85);
      g.add(rail);
    }
  }

  // Warm Glowing Lobby Porte-Cochère Entrance
  const lobbyBase = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 3.6, 4.2),
    new THREE.MeshStandardMaterial({
      color: 0xffd28e,
      emissive: new THREE.Color(0xffb454),
      emissiveIntensity: 0.72,
      roughness: 0.2,
      metalness: 0.3
    })
  );
  lobbyBase.position.set(10.2, 2.0, -5.8);
  g.add(lobbyBase);

  const porteCanopy = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.65, 6.2), terraMat);
  porteCanopy.position.set(11.4, 4.1, -5.0);
  porteCanopy.castShadow = true;
  g.add(porteCanopy);
  for (const [cx, cz] of [[14.8, -7.4], [14.8, -2.6]]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.9, 0.55), stuccoMat);
    col.position.set(cx, 2.1, cz);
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
      { text: '#1 PICK · $552.50 REFUNDABLE · FREE F-150 OPEN LOT · BILTMORE', size: 24, color: '#ffd48f' }
    ]
  });
  const sonestaSign = createSignMesh(THREE, 17.5, 3.1, sonestaSignTex, {
    frameColor: 0x3b1c14,
    emissiveIntensity: 0.9,
    doubleSided: true
  });
  sonestaSign.position.set(-1.5, 13.0, -3.5);
  g.add(sonestaSign);

  // ---------- CENTRAL LANDSCAPED COURTYARD: HEATED TURQUOISE POOL + HOT TUB + FIRE PIT + UMBRELLAS ----------
  const poolDeck = new THREE.Mesh(
    new THREE.BoxGeometry(15.6, 0.16, 11.4),
    new THREE.MeshStandardMaterial({ color: 0xe6d6be, roughness: 0.78 })
  );
  poolDeck.position.set(0.8, 0.30, 1.8);
  poolDeck.receiveShadow = true;
  g.add(poolDeck);

  const coping = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 0.24, 5.8),
    new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.65 })
  );
  coping.position.set(-0.4, 0.34, 1.8);
  g.add(coping);

  const poolTex = makePoolWaterTexture(THREE);
  const poolWaterMat = new THREE.MeshStandardMaterial({
    map: poolTex,
    emissiveMap: poolTex,
    emissive: new THREE.Color(0x1ee5eb),
    emissiveIntensity: 0.68,
    roughness: 0.12,
    metalness: 0.25
  });
  const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 4.8), poolWaterMat);
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(-0.4, 0.48, 1.8);
  g.add(poolWater);
  animHooks.poolWater = { tex: poolTex, mat: poolWaterMat };

  // Circular bubbling courtyard HOT TUB right beside main pool!
  const tubRim = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.85, 0.42, 18),
    new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.65 })
  );
  tubRim.position.set(6.2, 0.44, 1.8);
  g.add(tubRim);
  const tubWater = new THREE.Mesh(new THREE.CircleGeometry(1.42, 18), poolWaterMat);
  tubWater.rotation.x = -Math.PI / 2;
  tubWater.position.set(6.2, 0.67, 1.8);
  g.add(tubWater);

  const poolLight = new THREE.PointLight(0x28e8ee, 18, 24, 2);
  poolLight.position.set(0.6, 2.8, 1.8);
  g.add(poolLight);

  // 4 Resort Lounge Umbrellas + Loungers
  const umbrellaColors = [0xd44d2e, 0xe8a83c, 0xd44d2e, 0x2e8b6e];
  [[-5.2, -1.6], [4.6, -1.8], [-5.2, 5.4], [5.8, 5.4]].forEach(([ux, uz], idx) => {
    const uGroup = new THREE.Group();
    uGroup.position.set(ux, 0.38, uz);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6),
      new THREE.MeshStandardMaterial({ color: 0xf0ebe1 })
    );
    pole.position.y = 1.15;
    uGroup.add(pole);
    const top = new THREE.Mesh(
      new THREE.ConeGeometry(1.42, 0.55, 8),
      new THREE.MeshStandardMaterial({ color: umbrellaColors[idx], roughness: 0.7, side: THREE.DoubleSide })
    );
    top.position.y = 2.3;
    top.castShadow = true;
    uGroup.add(top);
    const lounger = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.28, 1.95),
      new THREE.MeshStandardMaterial({ color: 0xf5efe6, roughness: 0.8 })
    );
    lounger.position.set(0.8, 0.22, 0);
    uGroup.add(lounger);
    g.add(uGroup);
  });

  // Glowing courtyard fire-pit bowl
  const firePit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.85, 0.55, 10),
    new THREE.MeshStandardMaterial({ color: 0x5c4638, roughness: 0.85 })
  );
  firePit.position.set(-6.4, 0.65, 2.0);
  g.add(firePit);
  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff8030 })
  );
  ember.scale.set(1, 0.45, 1);
  ember.position.set(-6.4, 0.94, 2.0);
  g.add(ember);
  animHooks.pulseMeshes.push({ mesh: ember, base: 0.45, amp: 0.14, speed: 6.2, type: 'scaleY' });

  // WIDE WELL-LIT OPEN-AIR F-150 SURFACE PARKING LOT
  const lotTex = makeSurfaceLotTexture(THREE, { label: 'SONESTA FREE OPEN-AIR F-150 LOT', accent: '#36f0a5' });
  const lotMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(25.0, 8.8),
    new THREE.MeshStandardMaterial({ map: lotTex, roughness: 0.9 })
  );
  lotMesh.rotation.x = -Math.PI / 2;
  lotMesh.position.set(3.2, 0.27, 12.0);
  lotMesh.receiveShadow = true;
  g.add(lotMesh);

  [
    { x: 5.5, z: 9.4, rot: 0, col: 0x4c5866 },
    { x: 10.6, z: 9.4, rot: 0, col: 0xd9d2c5 },
    { x: 8.2, z: 14.4, rot: Math.PI, col: 0x324b5e }
  ].forEach((c) => {
    const car = createParkedCar(THREE, c.col);
    car.position.set(c.x, 0.27, c.z);
    car.rotation.y = c.rot;
    g.add(car);
  });

  for (const lx of [-8.4, 14.8]) {
    const lamp = createStreetLamp(THREE, shared.warmGlowTex, 6.0);
    lamp.position.set(lx, 0.24, 12.0);
    lamp.rotation.y = lx < 0 ? 0 : Math.PI;
    g.add(lamp);
  }

  // Stylized Camelback Red-Rock Foothill Ridge behind the NE wing (harmonizing with real Camelback Mountain beyond!)
  const ridgeGroup = new THREE.Group();
  ridgeGroup.position.set(-2.0, 0.2, -16.8);
  [
    { x: -11.5, y: 4.5, z: -1.8, r: 7.2, h: 10.5, col: ARCH_PALETTE.camelbackRock2 },
    { x: -3.2, y: 6.8, z: -2.4, r: 9.5, h: 14.8, col: ARCH_PALETTE.camelbackRock1 },
    { x: 6.2, y: 5.2, z: -1.6, r: 8.0, h: 11.4, col: ARCH_PALETTE.camelbackRock3 },
    { x: 13.8, y: 3.4, z: -1.2, r: 6.0, h: 7.8, col: ARCH_PALETTE.camelbackRock2 }
  ].forEach((rk, i) => {
    const rock = new THREE.Mesh(
      new THREE.ConeGeometry(rk.r, rk.h, 6),
      new THREE.MeshStandardMaterial({ color: rk.col, roughness: 0.94, flatShading: true })
    );
    rock.scale.set(1.35, 1.0, 0.62);
    rock.position.set(rk.x, rk.y, rk.z);
    rock.rotation.y = i * 0.7;
    rock.castShadow = true;
    ridgeGroup.add(rock);
  });
  g.add(ridgeGroup);

  [
    [-7.2, -2.0, 0.95], [8.2, -1.6, 1.0], [8.4, 5.8, 0.92],
    [-16.2, 10.8, 1.02], [16.4, 4.5, 0.96]
  ].forEach(([px, pz, s], i) => {
    const palm = createPalmTree(THREE, shared, { height: 8.4, scale: s, lean: i % 2 === 0 ? 0.1 : -0.09, seed: 610 + i * 17 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  });

  return g;
}

// ---------- VENUE 4: HOLIDAY INN EXPRESS AIRPORT NORTH (2019 4-STORY PROTOTYPE, #2 PICK!) ----------

function buildHIEVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(36, 0.24, 30),
    new THREE.MeshStandardMaterial({ color: 0xc9c4bc, roughness: 0.85 })
  );
  pad.position.y = 0.12;
  pad.receiveShadow = true;
  g.add(pad);

  const whiteMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.hieWhite, roughness: 0.62 });
  const tanMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.hieTan, roughness: 0.72 });
  const stoneBaseMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.hieStoneBase, roughness: 0.88 });
  const cobaltMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.hieCobalt,
    roughness: 0.35,
    metalness: 0.25,
    emissive: new THREE.Color(0x002d66),
    emissiveIntensity: 0.36
  });

  // 4-story warm tan/beige & crisp white stucco/EIFS prototype
  const hieWinTex = makeWindowFacadeTexture(THREE, {
    cols: 10,
    rows: 4,
    wallColor: '#e8dfd1',
    mullionColor: '#3a3e45',
    darkWindow: '#1d3247',
    litColors: ['#fff1d0', '#ffe4ab', '#d4ecff'],
    litChance: 0.68,
    spandrelBand: '#f5f5f3',
    seed: 505
  });
  const hieWinMat = new THREE.MeshStandardMaterial({
    map: hieWinTex,
    emissiveMap: hieWinTex,
    emissive: new THREE.Color(0xffe0a6),
    emissiveIntensity: 0.36,
    roughness: 0.38
  });

  const mainBlock = new THREE.Mesh(new THREE.BoxGeometry(27.5, 11.4, 11.2), hieWinMat);
  mainBlock.position.set(0, 5.9, -6.2);
  mainBlock.castShadow = true;
  mainBlock.receiveShadow = true;
  g.add(mainBlock);

  // Charcoal stone-veneer architectural ground base wrapping lower level!
  const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(28.0, 2.4, 11.6), stoneBaseMat);
  stoneBase.position.set(0, 1.4, -6.2);
  g.add(stoneBase);

  for (const sx of [-13.6, 13.6]) {
    const cornerWing = new THREE.Mesh(new THREE.BoxGeometry(1.4, 12.0, 11.8), tanMat);
    cornerWing.position.set(sx, 6.2, -6.2);
    cornerWing.castShadow = true;
    g.add(cornerWing);
  }
  const topParapet = new THREE.Mesh(new THREE.BoxGeometry(29.0, 0.7, 12.0), whiteMat);
  topParapet.position.set(0, 11.9, -6.2);
  g.add(topParapet);

  // SIGNATURE IHG COBALT-BLUE VERTICAL ACCENT FIN (#005DAA)
  const blueTower = new THREE.Mesh(new THREE.BoxGeometry(6.8, 15.2, 2.2), cobaltMat);
  blueTower.position.set(-4.2, 7.8, -0.4);
  blueTower.castShadow = true;
  g.add(blueTower);

  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 14.8, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x3bb4ff })
  );
  ledStrip.position.set(-0.75, 7.8, 0.72);
  g.add(ledStrip);

  const hieSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 224,
    bg: '#005daa',
    bg2: '#003266',
    border: '#5ec4ff',
    borderWidth: 8,
    lines: [
      { text: 'Holiday Inn Express · AIRPORT N', size: 50, color: '#ffffff', glow: '#4dbbff', glowBlur: 18 },
      { text: '#2 UPGRADE · $669 · FREE HOT BREAKFAST · FREE F-150 LOT', size: 24, color: '#a8e2ff' }
    ]
  });
  const hieSign = createSignMesh(THREE, 18.8, 3.2, hieSignTex, {
    frameColor: 0x003370,
    emissiveIntensity: 0.95,
    doubleSided: true
  });
  hieSign.position.set(2.8, 13.8, -0.5);
  g.add(hieSign);

  // Covered Drive-Through Porte-Cochère + Charcoal Stone-Clad Pillars
  const porteRoof = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.7, 6.2), whiteMat);
  porteRoof.position.set(-4.2, 4.2, 3.4);
  porteRoof.castShadow = true;
  g.add(porteRoof);

  const porteBlueFascia = new THREE.Mesh(
    new THREE.BoxGeometry(11.0, 0.24, 6.35),
    new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.hieCobaltBright })
  );
  porteBlueFascia.position.set(-4.2, 4.55, 3.4);
  g.add(porteBlueFascia);

  for (const cx of [-8.8, 0.4]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.0, 0.7), stoneBaseMat);
    col.position.set(cx, 2.1, 5.8);
    col.castShadow = true;
    g.add(col);
  }

  // Warm Morning Express Start Breakfast-Lounge Glass Bay
  const breakfastGlass = new THREE.Mesh(
    new THREE.BoxGeometry(11.4, 3.2, 1.4),
    new THREE.MeshStandardMaterial({
      color: ARCH_PALETTE.hieBreakfastGlow,
      emissive: new THREE.Color(0xffb84d),
      emissiveIntensity: 0.84,
      roughness: 0.18
    })
  );
  breakfastGlass.position.set(6.8, 1.9, -0.4);
  g.add(breakfastGlass);

  const breakfastSignTex = makeSignTexture(THREE, {
    width: 512,
    height: 112,
    bg: '#1c2b42',
    border: '#ffca6b',
    borderWidth: 5,
    lines: [{ text: 'EXPRESS START · FREE HOT BREAKFAST', size: 22, color: '#ffdd94' }]
  });
  const breakfastSign = createSignMesh(THREE, 9.6, 1.15, breakfastSignTex, { emissiveIntensity: 0.85 });
  breakfastSign.position.set(6.8, 4.2, 0.35);
  g.add(breakfastSign);

  // Compact Ground-Level Outdoor Pool Patio (east flank per recon-assets!)
  const hiePoolCoping = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.2, 4.2),
    new THREE.MeshStandardMaterial({ color: 0xe6e2da, roughness: 0.7 })
  );
  hiePoolCoping.position.set(11.6, 0.32, 3.5);
  g.add(hiePoolCoping);
  const hiePoolWater = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 3.2),
    new THREE.MeshStandardMaterial({
      color: 0x20bfd0,
      emissive: new THREE.Color(0x169fb5),
      emissiveIntensity: 0.55,
      roughness: 0.15
    })
  );
  hiePoolWater.rotation.x = -Math.PI / 2;
  hiePoolWater.position.set(11.6, 0.44, 3.5);
  g.add(hiePoolWater);

  // WIDE OPEN-AIR F-150 SURFACE PARKING LOT
  const hieLotTex = makeSurfaceLotTexture(THREE, { label: 'IHG FREE OPEN-AIR F-150 SURFACE LOT', accent: '#4bc6ff' });
  const hieLot = new THREE.Mesh(
    new THREE.PlaneGeometry(25.5, 8.2),
    new THREE.MeshStandardMaterial({ map: hieLotTex, roughness: 0.9 })
  );
  hieLot.rotation.x = -Math.PI / 2;
  hieLot.position.set(1.2, 0.27, 10.6);
  hieLot.receiveShadow = true;
  g.add(hieLot);

  for (const [cx, cz, col] of [[5.6, 8.2, 0x3b495c], [10.4, 8.2, 0xb8b2a8], [2.4, 13.0, 0x2a3b4c]]) {
    const car = createParkedCar(THREE, col);
    car.position.set(cx, 0.27, cz);
    car.rotation.y = cz > 10 ? Math.PI : 0;
    g.add(car);
  }

  // Valley Metro A-Line Rail Backup Indicator
  const railSignTex = makeSignTexture(THREE, {
    width: 512,
    height: 160,
    bg: '#2a1842',
    border: '#b57cff',
    borderWidth: 6,
    lines: [
      { text: 'VALLEY METRO A-LINE', size: 28, color: '#e4ccff' },
      { text: '0.7 MI → 44TH ST · LAST TRAIN 1:56 AM', size: 20, color: '#ffffff' }
    ]
  });
  const railPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 3.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x62468a, metalness: 0.6 })
  );
  railPost.position.set(-14.6, 1.8, 11.4);
  g.add(railPost);
  const railSign = createSignMesh(THREE, 4.4, 1.35, railSignTex, { emissiveIntensity: 0.85, doubleSided: true });
  railSign.position.set(-14.6, 3.6, 11.4);
  g.add(railSign);

  for (const [px, pz] of [[-15.8, -11.5], [15.8, -11.5], [15.8, 5.5], [-15.8, 5.5]]) {
    const palm = createPalmTree(THREE, shared, { height: 7.8, scale: 0.9, seed: Math.round(px * 11 + pz * 7) + 700 });
    palm.group.position.set(px, 0.24, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  }

  return g;
}

// ---------- VENUE 5: MYSTERIOUS FUENTES RALLY III VENUE (OFFICIAL FRIII NOCTURNAL DESERT NOIR!) ----------

function buildFuentesRallyVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Pitch-obsidian noir compound plinth (#0B0B0B with subtle #262624 hairline perimeter!)
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(38, 0.30, 34),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.rallyObsidian, roughness: 0.86, metalness: 0.2 })
  );
  pad.position.y = 0.15;
  pad.receiveShadow = true;
  g.add(pad);

  // Blazing Molten Crimson -> Incandescent Amber Low Horizon Ground-Fog Halo hugging the desert floor!
  const moltenFogTex = makeMoltenFogTexture(THREE);
  const groundFogMat = new THREE.MeshBasicMaterial({
    map: moltenFogTex,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const groundFog = new THREE.Mesh(new THREE.PlaneGeometry(36.0, 30.0), groundFogMat);
  groundFog.rotation.x = -Math.PI / 2;
  groundFog.position.set(0, 0.34, -0.5);
  g.add(groundFog);

  // Vertical low-horizon glowing crimson-amber fog skirt rising gently behind & around the 3 monoliths!
  const horizonBandMat = new THREE.MeshBasicMaterial({
    color: ARCH_PALETTE.rallyAmber,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const horizonGlowRing = new THREE.Mesh(new THREE.CylinderGeometry(16.8, 17.6, 3.6, 32, 1, true), horizonBandMat);
  horizonGlowRing.position.set(0, 2.0, -1.5);
  g.add(horizonGlowRing);
  animHooks.rallyFog = { groundFogMat, horizonBandMat };

  // Obsidian hairline architectural border (#262624 + glowing crimson corner strips)
  const hairlineMat = new THREE.MeshBasicMaterial({ color: ARCH_PALETTE.rallyCrimson });
  const borderF = new THREE.Mesh(new THREE.BoxGeometry(37.6, 0.12, 0.24), hairlineMat);
  borderF.position.set(0, 0.34, 16.8);
  g.add(borderF);
  const borderB = borderF.clone();
  borderB.position.z = -16.8;
  g.add(borderB);
  const borderL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 33.6), hairlineMat);
  borderL.position.set(-18.8, 0.34, 0);
  g.add(borderL);
  const borderR = borderL.clone();
  borderR.position.x = 18.8;
  g.add(borderR);

  // STEALTH OBSIDIAN INDUSTRIAL ARENA HANGAR PAVILION (low sleek dark base anchoring the 3 crimson pillars!)
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyObsidian,
    roughness: 0.38,
    metalness: 0.74
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyDarkSlate,
    roughness: 0.44,
    metalness: 0.8
  });
  const hairlineSteelMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyHairline,
    roughness: 0.35,
    metalness: 0.85
  });

  const hangarCore = new THREE.Mesh(new THREE.BoxGeometry(27.0, 9.2, 15.8), obsidianMat);
  hangarCore.position.set(0, 4.9, -4.4);
  hangarCore.castShadow = true;
  hangarCore.receiveShadow = true;
  g.add(hangarCore);

  // Armored dark-slate angled roof deck & side ribs
  const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(25.0, 1.6, 13.6), darkSlateMat);
  roofDeck.position.set(0, 10.2, -4.4);
  roofDeck.castShadow = true;
  g.add(roofDeck);

  for (let i = 0; i < 7; i++) {
    const bx = -12.0 + i * 4.0;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.65, 9.8, 1.25), hairlineSteelMat);
    rib.position.set(bx, 5.1, 3.8);
    rib.rotation.x = -0.06;
    g.add(rib);

    const rearRib = rib.clone();
    rearRib.position.z = -12.6;
    rearRib.rotation.x = 0.06;
    g.add(rearRib);

    // Molten crimson/amber vertical uplight wash bars tucked along the obsidian ribs!
    const uCol = i % 2 === 0 ? ARCH_PALETTE.rallyCrimson : ARCH_PALETTE.rallyAmber;
    const uBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 8.6, 0.18),
      new THREE.MeshBasicMaterial({ color: uCol })
    );
    uBar.position.set(bx, 4.7, 4.5);
    g.add(uBar);
    animHooks.rallyUplights.push({ mesh: uBar, phase: i * 0.85 });

    const uBarRear = uBar.clone();
    uBarRear.position.z = -13.3;
    g.add(uBarRear);
  }

  // ---------- ICONIC HERO CENTERPIECE: THREE MASSIVE VERTICAL CRIMSON MONOLITH PILLARS ("III")! ----------
  const monolithTex = makeRallyMonolithTexture(THREE);
  const monolithMat = new THREE.MeshStandardMaterial({
    map: monolithTex,
    emissiveMap: monolithTex,
    emissive: new THREE.Color(0xff4228),
    emissiveIntensity: 0.92,
    transparent: true,
    opacity: 0.95,
    roughness: 0.25,
    metalness: 0.35
  });
  const monolithEdgeMat = new THREE.MeshBasicMaterial({
    color: ARCH_PALETTE.rallyAmberHot,
    transparent: true,
    opacity: 0.6
  });

  // Three towering bold "III" crimson slabs dead-center emerging from the molten fiery floor!
  for (const mx of [-4.4, 0.0, 4.4]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.65, 17.6, 1.95), monolithMat);
    pillar.position.set(mx, 9.1, 4.4);
    pillar.castShadow = true;
    g.add(pillar);

    // Glowing molten fiery base plinth fusing pillar into crimson desert fog
    const moltenFoot = new THREE.Mesh(new THREE.BoxGeometry(3.15, 2.2, 2.35), monolithEdgeMat);
    moltenFoot.position.set(mx, 1.4, 4.4);
    g.add(moltenFoot);
    animHooks.rallyUplights.push({ mesh: moltenFoot, phase: mx * 0.6 });
  }

  // ---------- OFFICIAL FRIII WIDE-TRACKED MONOSPACE MARQUEE ACROSS THE 3 CRIMSON MONOLITHS! ----------
  const rallyMarqueeTex = makeSignTexture(THREE, {
    width: 1280,
    height: 256,
    bg: '#0b0b0b',
    bg2: '#14090a',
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
        glowBlur: 24,
        y: 0.36
      },
      {
        text: 'CITY: PHOENIX, AZ   |   SAT DEC 19, 2026   |   8:00–11:59 PM MST',
        size: 26,
        weight: '700',
        font: '"JetBrains Mono", monospace',
        color: '#ffb978',
        glow: '#cb1414',
        glowBlur: 10,
        y: 0.81
      }
    ]
  });
  const rallyMarquee = createSignMesh(THREE, 21.8, 3.8, rallyMarqueeTex, {
    frameColor: 0x0b0b0b,
    emissiveIntensity: 1.0,
    doubleSided: true
  });
  rallyMarquee.position.set(0, 7.6, 7.2);
  g.add(rallyMarquee);

  // Cantilevered obsidian entry canopy underneath
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.55, 4.4), hairlineSteelMat);
  canopy.position.set(0, 5.2, 6.8);
  g.add(canopy);

  // VELVET-ROPE VIP / GA ENTRY CORRIDOR + CHROME/OBSIDIAN STANCHIONS
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 9.6),
    new THREE.MeshStandardMaterial({
      color: 0x8f0d16,
      emissive: new THREE.Color(0x3a0408),
      emissiveIntensity: 0.45,
      roughness: 0.82
    })
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.35, 11.4);
  g.add(carpet);

  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.18, metalness: 0.95 });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: ARCH_PALETTE.rallyCrimson,
    emissive: new THREE.Color(0x5a060b),
    emissiveIntensity: 0.6,
    roughness: 0.65
  });
  for (const sx of [-2.4, 2.4]) {
    for (let z = 7.2; z <= 15.6; z += 2.8) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.15, 8), chromeMat);
      post.position.set(sx, 0.88, z);
      g.add(post);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.08, 10), chromeMat);
      base.position.set(sx, 0.35, z);
      g.add(base);
      if (z < 15.5) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.8, 6), ropeMat);
        rope.rotation.x = Math.PI / 2;
        rope.position.set(sx, 1.25, z + 1.4);
        g.add(rope);
      }
    }
  }

  // DARK SILHOUETTED GNARLED DESERT TREES RISING THROUGH THE MOLTEN RED HAZE (Official Poster Detail!)
  const gnarlSpots = [
    [-14.2, 9.6, 1.15], [-15.8, 2.4, 0.95], [14.4, 9.2, 1.1],
    [15.6, 1.8, 1.0], [-14.8, -11.5, 1.05], [14.8, -11.5, 1.0]
  ];
  gnarlSpots.forEach(([tx, tz, sc], idx) => {
    const tree = createGnarledDesertTree(THREE, { scale: sc, seed: 801 + idx * 19 });
    tree.position.set(tx, 0.30, tz);
    g.add(tree);
  });

  // Perimeter Crimson & Amber Tactical Security Beacons
  [[-16.2, 14.5], [16.2, 14.5], [-16.2, -14.5], [16.2, -14.5]].forEach(([bx, bz], idx) => {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.4, 8), hairlineSteelMat);
    bollard.position.set(bx, 1.0, bz);
    g.add(bollard);
    const col = idx % 2 === 0 ? ARCH_PALETTE.rallyCrimson : ARCH_PALETTE.rallyAmber;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshBasicMaterial({ color: col }));
    cap.position.set(bx, 1.8, bz);
    g.add(cap);
    animHooks.beacons.push({ mesh: cap, phase: idx * Math.PI * 0.5 });
  });

  // ---------- TWO DRAMATIC SWEEPING VOLUMETRIC NIGHT SEARCHLIGHT BEAMS (Bone White + Molten Crimson!) ----------
  const beamTexWhite = makeSearchlightBeamTexture(THREE, '255, 240, 224');
  const beamTexCrimson = makeSearchlightBeamTexture(THREE, '255, 76, 68');
  [
    { x: -12.4, y: 10.6, z: 2.2, tex: beamTexWhite, dir: 1, phase: 0.0 },
    { x: 12.4, y: 10.6, z: 2.2, tex: beamTexCrimson, dir: -1, phase: 1.9 }
  ].forEach((sl) => {
    const mount = new THREE.Group();
    mount.position.set(sl.x, sl.y, sl.z);

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 1.4, 12), hairlineSteelMat);
    housing.position.y = 0.7;
    mount.add(housing);

    const pivot = new THREE.Group();
    pivot.position.y = 1.25;

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.64, 14), new THREE.MeshBasicMaterial({ color: 0xfff5e8 }));
    lens.rotation.x = -Math.PI / 2;
    pivot.add(lens);

    const coneH = 54.0;
    const coneGeo = new THREE.CylinderGeometry(6.0, 0.6, coneH, 20, 1, true);
    coneGeo.translate(0, coneH * 0.5, 0);
    const coneMat = new THREE.MeshBasicMaterial({
      map: sl.tex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    pivot.add(new THREE.Mesh(coneGeo, coneMat));

    mount.add(pivot);
    g.add(mount);
    animHooks.searchlights.push({ pivot, dir: sl.dir, phase: sl.phase });
  });

  // ---------- ANIMATED HOVERING HOLOGRAPHIC "LOCATION CLASSIFIED" ORBITAL RING! ----------
  const holoGroup = new THREE.Group();
  holoGroup.position.set(0, 20.4, 3.6);

  const holoTex = makeHologramRingTexture(THREE, {
    text: '●  L O C A T I O N   C L A S S I F I E D  ●  D R O P S   2 4 – 7 2   H R S   P R I O R  ●  P H O E N I X ,   A Z  ',
    color: '#cb1414',
    accent: '#ff8a3d'
  });
  const holoBand = new THREE.Mesh(
    new THREE.CylinderGeometry(9.6, 9.6, 2.3, 48, 1, true),
    new THREE.MeshBasicMaterial({
      map: holoTex,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      depthWrite: false
    })
  );
  holoGroup.add(holoBand);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(8.0, 0.11, 8, 40),
    new THREE.MeshBasicMaterial({
      color: ARCH_PALETTE.rallyAmber,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending
    })
  );
  innerRing.rotation.x = Math.PI / 2;
  holoGroup.add(innerRing);

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(10.2, 0.09, 8, 48),
    new THREE.MeshBasicMaterial({
      color: ARCH_PALETTE.rallyCrimson,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending
    })
  );
  outerRing.rotation.x = Math.PI / 2;
  holoGroup.add(outerRing);

  const holoCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.3, 0),
    new THREE.MeshBasicMaterial({
      color: ARCH_PALETTE.rallyAmberHot,
      wireframe: true,
      transparent: true,
      opacity: 0.9
    })
  );
  holoGroup.add(holoCore);

  g.add(holoGroup);
  animHooks.rallyHolo = { group: holoGroup, band: holoBand, innerRing, outerRing, core: holoCore, baseY: 20.4 };

  // Molten crimson-amber atmospheric wash light illuminating the noir monolith & gnarled trees!
  const rallyLight = new THREE.PointLight(0xff3824, 30, 42, 2);
  rallyLight.position.set(0, 5.8, 11.2);
  g.add(rallyLight);

  return g;
}

// ---------- VENUE 6: DOWNTOWN NIGHTLIFE & MORTGAGE MATCHUP CENTER ARENA SURGE ----------

function buildNightlifeVenue(THREE, animHooks, shared) {
  const g = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(38, 0.24, 32),
    new THREE.MeshStandardMaterial({ color: 0x524844, roughness: 0.88 })
  );
  pad.position.y = 0.12;
  pad.receiveShadow = true;
  g.add(pad);

  const promenade = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.14, 10.5),
    new THREE.MeshStandardMaterial({ color: 0xb8a38c, roughness: 0.84 })
  );
  promenade.position.set(0, 0.28, 3.2);
  promenade.receiveShadow = true;
  g.add(promenade);

  const brickWarmMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.brickWarm, roughness: 0.85 });
  const brickDarkMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.brickDark, roughness: 0.88 });
  const stuccoMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.stuccoVintage, roughness: 0.8 });
  const trimDarkMat = new THREE.MeshStandardMaterial({ color: 0x242022, roughness: 0.55, metalness: 0.4 });

  const shops = [
    {
      x: -11.6, w: 7.4, h: 7.4, d: 8.4, mat: stuccoMat,
      title: 'DELPHICA & PASSAGE', sub: 'THU 8 PM · $26.88 MIXER',
      signBg: '#2b1b10', border: '#f5b853', glow: '#ffae38', winCol: 0xffcc73
    },
    {
      x: -3.8, w: 7.4, h: 8.6, d: 8.8, mat: brickWarmMat,
      title: 'LAST EXIT LIVE', sub: 'FRI 8 PM · PHISH TRIBUTE',
      signBg: '#2e0e18', border: '#ff4f6a', glow: '#ff3352', winCol: 0xff8a70
    },
    {
      x: 4.0, w: 7.4, h: 7.0, d: 8.4, mat: brickDarkMat,
      title: 'CORNISH PASTY CO', sub: 'OPEN TILL 2 AM · PUB',
      signBg: '#10291f', border: '#38e6a2', glow: '#2be09a', winCol: 0xffd27a
    },
    {
      x: 11.8, w: 7.4, h: 8.0, d: 8.6, mat: brickWarmMat,
      title: 'VALLEY BAR', sub: 'ALLEY LOUNGE · FREE DJS',
      signBg: '#240c14', border: '#ff6642', glow: '#ff4824', winCol: 0xff7b54
    }
  ];

  shops.forEach((s, idx) => {
    const sg = new THREE.Group();
    sg.position.set(s.x, 0.24, -6.2);

    const body = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), s.mat);
    body.position.y = s.h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    sg.add(body);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.35, 0.55, s.d + 0.35), trimDarkMat);
    cornice.position.y = s.h + 0.22;
    sg.add(cornice);

    const frontWin = new THREE.Mesh(
      new THREE.BoxGeometry(s.w - 1.4, 2.9, 0.25),
      new THREE.MeshStandardMaterial({
        color: s.winCol,
        emissive: new THREE.Color(s.winCol),
        emissiveIntensity: 0.78,
        roughness: 0.2
      })
    );
    frontWin.position.set(0, 1.85, s.d * 0.5 + 0.05);
    sg.add(frontWin);

    for (const wx of [-1.8, 1.8]) {
      const upWin = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.8), new THREE.MeshBasicMaterial({ color: 0xffd58a }));
      upWin.position.set(wx, s.h - 1.9, s.d * 0.5 + 0.06);
      sg.add(upWin);

      const backWin = upWin.clone();
      backWin.position.z = -(s.d * 0.5 + 0.06);
      backWin.rotation.y = Math.PI;
      sg.add(backWin);
    }

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(s.w - 0.8, 0.28, 1.6),
      new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0x7a2420 : 0x1e3830, roughness: 0.8 })
    );
    awning.position.set(0, 3.6, s.d * 0.5 + 0.75);
    awning.rotation.x = 0.22;
    sg.add(awning);

    const marqueeTex = makeSignTexture(THREE, {
      width: 512,
      height: 160,
      bg: s.signBg,
      border: s.border,
      borderWidth: 8,
      lines: [
        { text: s.title, size: 38, color: '#ffffff', glow: s.glow, glowBlur: 18 },
        { text: s.sub, size: 24, color: s.border }
      ]
    });
    const marquee = createSignMesh(THREE, s.w - 0.5, 1.85, marqueeTex, {
      frameColor: 0x1c171a,
      emissiveIntensity: 0.96,
      doubleSided: true
    });
    marquee.position.set(0, 4.95, s.d * 0.5 + 0.45);
    sg.add(marquee);
    animHooks.neonSigns.push({ group: marquee, phase: idx * 1.5 });

    if (idx === 1 || idx === 3) {
      const bladeTex = makeSignTexture(THREE, {
        width: 256,
        height: 512,
        bg: '#1c0910',
        border: s.border,
        borderWidth: 8,
        lines: [
          { text: idx === 1 ? 'LIVE' : 'BAR', size: 78, color: '#ffffff', glow: s.glow, glowBlur: 22 },
          { text: idx === 1 ? 'MUSIC' : 'DJS', size: 58, color: s.border }
        ]
      });
      const blade = createSignMesh(THREE, 1.4, 3.0, bladeTex, { emissiveIntensity: 1.0, doubleSided: true });
      blade.rotation.y = Math.PI / 2;
      blade.position.set(s.w * 0.5 - 0.2, 5.4, s.d * 0.5 + 1.15);
      sg.add(blade);
    }

    g.add(sg);
  });

  // Warm overhead bistro string lights along pedestrian promenade
  const bulbGeo = new THREE.SphereGeometry(0.12, 6, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const bx = -14.5 + t * 29.0;
    const sag = Math.sin(t * Math.PI * 3) * 0.45;
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(bx, 4.6 - Math.abs(sag), 0.6 + (i % 2) * 1.6);
    g.add(bulb);
  }

  // MORTGAGE MATCHUP CENTER ARENA PAVILION (offset cleanly to east-front corner so ALL 4 storefronts stay 100% unobstructed!)
  const arenaGroup = new THREE.Group();
  arenaGroup.position.set(9.2, 0.24, 9.2);

  const arenaDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(6.8, 7.4, 5.4, 24),
    new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.arenaMetal, roughness: 0.42, metalness: 0.65 })
  );
  arenaDrum.scale.set(1.22, 1.0, 0.74);
  arenaDrum.position.y = 2.7;
  arenaDrum.castShadow = true;
  arenaGroup.add(arenaDrum);

  const arenaRoof = new THREE.Mesh(
    new THREE.SphereGeometry(6.8, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.35),
    new THREE.MeshStandardMaterial({ color: 0x5c6678, roughness: 0.38, metalness: 0.72 })
  );
  arenaRoof.scale.set(1.22, 0.42, 0.74);
  arenaRoof.position.y = 4.6;
  arenaGroup.add(arenaRoof);

  const concourseBelt = new THREE.Mesh(
    new THREE.CylinderGeometry(7.15, 7.28, 1.2, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
  );
  concourseBelt.scale.set(1.22, 1.0, 0.74);
  concourseBelt.position.y = 2.2;
  arenaGroup.add(concourseBelt);

  const arenaSignTex = makeSignTexture(THREE, {
    width: 1024,
    height: 192,
    bg: '#2b0810',
    bg2: '#170408',
    border: '#ff2b42',
    borderWidth: 8,
    lines: [
      { text: 'MORTGAGE MATCHUP CENTER · SAT SURGE!', size: 42, color: '#ff5263', glow: '#ff2238', glowBlur: 18 },
      { text: 'SAT DEC 19 · AZ vs ARKANSAS 4:30 PM · AVOID JEFFERSON ST 6:30–7:30 PM', size: 22, color: '#ffd9dd' }
    ]
  });
  const arenaSign = createSignMesh(THREE, 15.6, 2.5, arenaSignTex, {
    frameColor: 0x3b0b14,
    emissiveIntensity: 0.96,
    doubleSided: true
  });
  arenaSign.position.set(0, 8.1, 0);
  arenaGroup.add(arenaSign);

  const warnRingMat = new THREE.MeshBasicMaterial({
    color: ARCH_PALETTE.arenaSurgeRed,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const warnRingStatic = new THREE.Mesh(new THREE.RingGeometry(8.8, 9.5, 48), warnRingMat);
  warnRingStatic.rotation.x = -Math.PI / 2;
  warnRingStatic.scale.set(1.12, 0.76, 1.0);
  warnRingStatic.position.y = 0.14;
  arenaGroup.add(warnRingStatic);

  const warnRingPulseMat = new THREE.MeshBasicMaterial({
    color: ARCH_PALETTE.arenaSurgeRed,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const warnRingPulse = new THREE.Mesh(new THREE.RingGeometry(8.4, 9.1, 48), warnRingPulseMat);
  warnRingPulse.rotation.x = -Math.PI / 2;
  warnRingPulse.position.y = 0.16;
  arenaGroup.add(warnRingPulse);

  animHooks.arenaSurgeRing = {
    staticRing: warnRingStatic,
    pulseRing: warnRingPulse,
    pulseMat: warnRingPulseMat
  };

  g.add(arenaGroup);

  const nightLight = new THREE.PointLight(0xff9b42, 22, 34, 2);
  nightLight.position.set(0, 5.5, 0.5);
  g.add(nightLight);

  return g;
}

// ---------- PHOENIX PALM-LINED PLAZA BOULEVARDS & URBAN CAMPUS ----------

function buildPhoenixPlazaBoulevards(THREE, animHooks, shared) {
  const g = new THREE.Group();

  // Campus base apron placed at y = -0.028 (cleanly above world plateau at -0.06 and BELOW incoming highway at 0.00!)
  const apron = new THREE.Mesh(
    new THREE.CircleGeometry(96, 48),
    new THREE.MeshStandardMaterial({ color: 0x3b332d, roughness: 0.95 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.028;
  apron.receiveShadow = true;
  g.add(apron);

  const curbMat = new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.sidewalk, roughness: 0.85 });
  const baseRoadTex = makeBoulevardRoadTexture(THREE);

  function addBoulevard(x1, z1, x2, z2, width = 9.5) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);

    const bGroup = new THREE.Group();
    bGroup.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
    bGroup.rotation.y = angle;

    const walk = new THREE.Mesh(new THREE.BoxGeometry(width + 3.2, 0.05, len), curbMat);
    walk.position.y = 0.005;
    walk.receiveShadow = true;
    bGroup.add(walk);

    // Textured asphalt road ribbon (single draw call with crisp white edges + golden center dashes!)
    const rTex = baseRoadTex.clone();
    rTex.repeat.set(1, Math.max(1, Math.round(len / 18)));
    rTex.needsUpdate = true;
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(width, len),
      new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.9 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.042;
    road.receiveShadow = true;
    bGroup.add(road);

    g.add(bGroup);
  }

  // Note: world-terrain.js brings the 14m highway ribbon straight along -X -> (0,0,0) at y = 0.00!
  // We flank that incoming highway with matching palm sidewalks (|z| > 7.8) and radiate boulevards from (0,0,0):
  for (const sz of [-9.4, 9.4]) {
    const flankWalk = new THREE.Mesh(new THREE.BoxGeometry(78, 0.07, 3.2), curbMat);
    flankWalk.position.set(-54, 0.01, sz);
    flankWalk.receiveShadow = true;
    g.add(flankWalk);
  }

  // East 3rd St Civic Promenade -> PCC North Building (straight ahead from arrival!)
  addBoulevard(0, 0, 56, 0, 11.0);
  // North Central Ave -> Central Station 8'2" Garage
  addBoulevard(0, 0, -6, -58, 10.0);
  // Camelback Blvd NE connector -> Sonesta Select Camelback (framing Camelback Mountain!)
  addBoulevard(6, -6, 50, -58, 9.4);
  // 44th St SW connector -> Holiday Inn Express Airport North
  addBoulevard(-8, 8, -50, 50, 9.2);
  // South Stealth Access Road -> Fuentes Rally III Noir Monolith
  addBoulevard(0, 0, 4, 60, 9.5);
  // SE Jefferson St Promenade -> Downtown Nightlife & Arena Surge Cluster
  addBoulevard(8, 8, 56, 54, 9.5);
  // Connecting campus perimeter loop
  addBoulevard(-6, -58, 50, -58, 7.6);
  addBoulevard(50, -58, 56, 0, 7.6);
  addBoulevard(56, 0, 56, 54, 7.6);

  // Central Phoenix Sunburst Arrival Roundabout at (0, 0, 0) — 100% FLAT & DRIVABLE!
  const compassTex = makeCompassPlazaTexture(THREE);
  const compassDisk = new THREE.Mesh(
    new THREE.CircleGeometry(14.5, 48),
    new THREE.MeshStandardMaterial({ map: compassTex, roughness: 0.82 })
  );
  compassDisk.rotation.x = -Math.PI / 2;
  compassDisk.position.y = 0.058;
  compassDisk.receiveShadow = true;
  g.add(compassDisk);

  // Palm-lined arrival colonnade flanking incoming highway & central plaza perimeter
  const boulevardPalms = [
    [-76, -11.4], [-76, 11.4], [-54, -11.4], [-54, 11.4], [-32, -11.4], [-32, 11.4],
    [-16, -16.5], [-16, 16.5], [16, -16.5], [16, 16.5],
    [22, -28], [-24, -28], [-24, 28], [26, 26]
  ];
  boulevardPalms.forEach(([px, pz], idx) => {
    const palm = createPalmTree(THREE, shared, {
      height: 8.8 + (idx % 3) * 0.7,
      scale: 0.96,
      lean: idx % 2 === 0 ? 0.06 : -0.06,
      seed: 900 + idx * 23
    });
    palm.group.position.set(px, 0.04, pz);
    g.add(palm.group);
    animHooks.palms.push(palm);
  });

  // Warm Streetlamps framing the arrival boulevard & central plaza
  [
    [-64, -9.8, 0], [-64, 9.8, Math.PI],
    [-42, -9.8, 0], [-42, 9.8, Math.PI],
    [-20, -9.8, 0], [-20, 9.8, Math.PI],
    [14, -22, -Math.PI * 0.5], [26, -8, Math.PI * 0.5],
    [-12, 22, Math.PI * 0.5], [24, 18, -Math.PI * 0.5]
  ].forEach(([lx, lz, rot]) => {
    const lamp = createStreetLamp(THREE, shared.warmGlowTex, 6.4);
    lamp.position.set(lx, 0.04, lz);
    lamp.rotation.y = rot;
    g.add(lamp);
  });

  return g;
}

// ---------- MAIN EXPORT ----------

export function createVenues(THREE, hubOrigin) {
  const origin = hubOrigin
    ? new THREE.Vector3(hubOrigin.x || 0, hubOrigin.y || 0, hubOrigin.z || 0)
    : new THREE.Vector3(0, 0, 0);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'PhoenixArchitecturalCampus';
  rootGroup.position.copy(origin);
  rootGroup.rotation.y = CAMPUS_YAW;

  const shared = {
    warmGlowTex: makeRadialGlowTexture(THREE, 'rgba(255, 206, 130, 0.78)', 'rgba(255, 130, 50, 0)'),
    palmTrunkMat: new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.palmTrunk, roughness: 0.92, metalness: 0.02 }),
    palmFrondMat: new THREE.MeshStandardMaterial({ color: ARCH_PALETTE.palmFrondLight, roughness: 0.7, side: THREE.DoubleSide }),
    palmCrownGeo: buildMergedPalmCrownGeometry(THREE, 1.0)
  };

  const animHooks = {
    palms: [],
    flags: [],
    pulseMeshes: [],
    neonSigns: [],
    rallyUplights: [],
    beacons: [],
    searchlights: [],
    rallyHolo: null,
    rallyFog: null,
    poolWater: null,
    arenaSurgeRing: null
  };

  rootGroup.add(buildPhoenixPlazaBoulevards(THREE, animHooks, shared));

  // Geographically harmonious 6-venue campus layout (all inside ±82 units, >= 52m neighbor spacing!):
  // Each venue's local "front" faces +Z prior to rotY placement.
  const placements = [
    {
      id: 'pcc',
      pos: [56, 0, 0],
      rotY: -Math.PI * 0.5, // faces straight West (-X) down the arrival boulevard!
      builder: buildPCCVenue,
      localTarget: [0, 7.2, 1.5],
      localCam: [6.0, 16.5, 36.0]
    },
    {
      id: 'garage',
      pos: [-6, 0, -58],
      rotY: 0, // faces South (+Z); East tower (+X) = 33-story Maeve, West tower (-X) = 22-story ANOVA!
      builder: buildCentralStationVenue,
      localTarget: [-4.5, 8.8, 2.5],
      localCam: [8.5, 19.5, 45.5]
    },
    {
      id: 'sonesta',
      pos: [50, 0, -58],
      rotY: -Math.PI * 0.25, // faces SW so orbiting looks across turquoise pool straight toward Camelback Mountain NE!
      builder: buildSonestaVenue,
      localTarget: [0, 5.2, 0.5],
      localCam: [8.0, 16.0, 36.0]
    },
    {
      id: 'hie',
      pos: [-50, 0, 50],
      rotY: Math.PI * 0.78, // faces NE toward arrival plaza
      builder: buildHIEVenue,
      localTarget: [0, 5.8, 0],
      localCam: [-10.0, 15.0, 35.0]
    },
    {
      id: 'rally',
      pos: [4, 0, 60],
      rotY: Math.PI, // faces North (-Z) toward Downtown Phoenix with dramatic open nocturnal stage!
      builder: buildFuentesRallyVenue,
      localTarget: [-4.8, 10.2, 1.5],
      localCam: [7.5, 20.5, 47.0]
    },
    {
      id: 'nightlife',
      pos: [56, 0, 54],
      rotY: -Math.PI * 0.75, // faces NW toward plaza
      builder: buildNightlifeVenue,
      localTarget: [0, 4.8, 0.5],
      localCam: [-10.0, 16.5, 36.0]
    }
  ];

  // Transform venue-local coords -> WORLD coords (respecting placement + CAMPUS_YAW + origin)
  const cosC = Math.cos(CAMPUS_YAW);
  const sinC = Math.sin(CAMPUS_YAW);
  function venueLocalToWorld(p, lx, ly, lz) {
    const cosV = Math.cos(p.rotY);
    const sinV = Math.sin(p.rotY);
    const rx = p.pos[0] + lx * cosV + lz * sinV;
    const ry = p.pos[1] + ly;
    const rz = p.pos[2] - lx * sinV + lz * cosV;

    const wx = origin.x + rx * cosC + rz * sinC;
    const wy = origin.y + ry;
    const wz = origin.z - rx * sinC + rz * cosC;
    return new THREE.Vector3(wx, wy, wz);
  }

  const cameraMap = {};
  placements.forEach((p) => {
    const venueGroup = p.builder(THREE, animHooks, shared);
    venueGroup.name = `Venue_${p.id}`;
    venueGroup.position.set(p.pos[0], p.pos[1], p.pos[2]);
    venueGroup.rotation.y = p.rotY;
    rootGroup.add(venueGroup);

    const target = venueLocalToWorld(p, p.localTarget[0], p.localTarget[1], p.localTarget[2]);
    const camWorld = venueLocalToWorld(p, p.localCam[0], p.localCam[1], p.localCam[2]);
    // Per @game-engine #51: target is WORLD coords, camOffset is RELATIVE vector from target!
    const camOffset = camWorld.clone().sub(target);
    cameraMap[p.id] = { target, camOffset };
  });

  // Strict venues metadata array consumed by game-engine.js & main.js UI dock!
  const venues = [
    {
      id: 'truck',
      name: 'Your 2009 F-150 4×4',
      subtitle: 'XL SuperCab · Red · 5.4L V8',
      badge: 'YOUR RIG',
      isTruckFocus: true,
      description: '2009 Ford F-150 XL SuperCab 4×4 (5.4L V8 Triton) — 6\'4.7" roof height + whip antenna. Clears Central Station Garage (8\'2") with 21+ inches to spare; AVOID 6\'4"–6\'5" Chase & Regency garages. Pure Regular 87 ONLY (skip Pilot E15!).',
      actions: []
    },
    {
      id: 'pcc',
      name: 'Phoenix Convention Center North',
      subtitle: 'AmericaFest 2026 · Dec 17–20',
      badge: 'MAIN VENUE',
      target: cameraMap.pcc.target,
      camOffset: cameraMap.pcc.camOffset,
      description: '100 N 3rd St — All AmericaFest 2026 sessions & performances are in the Lower Level of the North Building. Wed Dec 16 Early Check-In 2–7 PM MST (Sun registration CLOSED). Strict 2026 Clear Bags ONLY ≤12"×6"×12" — leave backpacks & metal water bottles in the truck or hotel.',
      actions: [
        { label: 'AmFest Portal', url: 'https://tpevents.tpusa.com/e/americafest-2026', primary: true }
      ]
    },
    {
      id: 'garage',
      name: "Central Station Garage (8'2\")",
      subtitle: '300 N Central Ave · BOOKED 4×24 hr',
      badge: 'BOOKED ✓',
      target: cameraMap.garage.target,
      camOffset: cameraMap.garage.camOffset,
      description: 'CONFIRMED BOOKED Thu–Sun (4×24 hr passes through 7:30 AM next day — zero Saturday arena surge!). 8\'2" vertical clearance easily clears the F-150 vs. 6\'4" Chase/Regency hazards shown side-by-side. Enter below-grade ramp on S side of W Polk St (6-min walk to PCC).',
      actions: [
        { label: 'Open Quad-Fold QR PDF (Drive)', url: 'https://drive.google.com/file/d/1Pztr30t9GfMkhxDhq1U2PeNLJL0jOW7T/view', primary: true },
        { label: 'Navigate to Ramp', url: 'https://www.google.com/maps/dir/?api=1&destination=300+N+Central+Ave,+Phoenix,+AZ+85004&travelmode=driving', primary: false }
      ]
    },
    {
      id: 'sonesta',
      name: 'Sonesta Select Camelback',
      subtitle: '#1 Hotel Pick · $552.50 · Free F-150 Lot',
      badge: '#1 PICK',
      target: cameraMap.sonesta.target,
      camOffset: cameraMap.sonesta.camOffset,
      description: '2101 E Camelback Rd (Biltmore/Arcadia) — 5 nights Dec 16–21: $552.50 Verified Fully Refundable on Priceline (9.0 Cleanliness, 9.2 Location). FREE well-lit open-air F-150 surface lot, courtyard pool & hot tub, Camelback Mountain views, and a 12-min (6.3 mi) straight shot down SR-51 to PCC.',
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
      target: cameraMap.hie.target,
      camOffset: cameraMap.hie.camOffset,
      description: '800 N 44th St (Sky Harbor Corridor) — 5 nights Dec 16–21: $669 live lead (4.5★ Google, newest airport option; sign in with IHG One Rewards for Member Flexible). Includes FREE hot breakfast buffet (~$55 value), FREE open-air F-150 surface lot, 10-min drive to PCC, and 0.7 mi to A-Line rail.',
      actions: [
        { label: 'Check IHG Direct ($669)', url: 'https://www.ihg.com/holidayinnexpress/hotels/us/en/phoenix/phxne/hoteldetail', primary: true }
      ]
    },
    {
      id: 'rally',
      name: 'Fuentes Rally III (Classified)',
      subtitle: 'Sat Dec 19 · 8:00–11:59 PM MST',
      badge: 'CLASSIFIED',
      target: cameraMap.rally.target,
      camOffset: cameraMap.rally.camOffset,
      description: 'PAID GA CONFIRMED · Sat Dec 19, 8:00–11:59 PM MST (Phoenix, AZ). Exact venue address is classified and drops 24–72 hrs prior via email & live Apple Wallet push updates. Photo ID matching ticket name required; travel pockets-only and leave AmFest by 6:15–6:45 PM to beat Sat arena gridlock.',
      actions: [
        { label: 'AFF Event Portal', url: 'https://aff.events/', primary: true },
        { label: 'Order Lookup', url: 'https://americafirstfoundation.org/tickets/order', primary: false }
      ]
    },
    {
      id: 'nightlife',
      name: 'Downtown Nightlife & Side Events',
      subtitle: 'Delphica HH · Last Exit Live · Cornish Pasty 2 AM',
      badge: 'AFTER HOURS',
      target: cameraMap.nightlife.target,
      camOffset: cameraMap.nightlife.camOffset,
      description: 'Walkable Downtown Phoenix hangs near PCC: Thu 8 PM Delphica & Passage Press Mixer ($26.88), Fri 8 PM Llama Phish Tribute at Last Exit Live ($10–$26), Cornish Pasty Co open till 2 AM daily (clutch post-Rally III!), and Valley Bar free DJs. Pulsing crimson ring marks Sat Dec 19 AZ vs Arkansas arena surge!',
      actions: [
        { label: 'RSVP Delphica Thu', url: 'https://luma.com/delphica-ysni', primary: true },
        { label: 'Last Exit Live Fri', url: 'https://www.eventbrite.com/e/llama-tickets-2003694216339', primary: false }
      ]
    }
  ];

  // ---------- SMOOTH 60-FPS REAL-TIME ANIMATION LOOP ----------
  let elapsed = 0;

  function update(dt) {
    const step = Math.min(Number.isFinite(dt) ? dt : 0.016, 0.1);
    elapsed += step;

    // 1. Sweeping twin volumetric night searchlights at Fuentes Rally III
    for (let i = 0; i < animHooks.searchlights.length; i++) {
      const sl = animHooks.searchlights[i];
      const t = elapsed * 0.65 + sl.phase;
      sl.pivot.rotation.z = Math.sin(t) * 0.42 * sl.dir;
      sl.pivot.rotation.x = Math.cos(t * 0.73) * 0.28 - 0.08;
    }

    // 2. Pulsing & rotating hovering holographic "LOCATION CLASSIFIED" ring at Fuentes Rally III
    if (animHooks.rallyHolo) {
      const h = animHooks.rallyHolo;
      h.band.rotation.y += step * 0.42;
      h.innerRing.rotation.z -= step * 0.75;
      h.outerRing.rotation.z += step * 0.35;
      h.core.rotation.y -= step * 1.1;
      h.core.rotation.x = Math.sin(elapsed * 1.4) * 0.4;
      h.group.position.y = h.baseY + Math.sin(elapsed * 1.6) * 0.55;
      h.band.material.opacity = 0.80 + Math.sin(elapsed * 3.4) * 0.18;
    }

    // 3. Breathing molten crimson-amber ground fog & tactical beacons at Fuentes Rally III
    if (animHooks.rallyFog) {
      animHooks.rallyFog.groundFogMat.opacity = 0.76 + Math.sin(elapsed * 1.9) * 0.14;
      animHooks.rallyFog.horizonBandMat.opacity = 0.18 + Math.sin(elapsed * 2.3 + 1.0) * 0.08;
    }
    for (let i = 0; i < animHooks.beacons.length; i++) {
      const b = animHooks.beacons[i];
      b.mesh.scale.setScalar(0.85 + Math.max(0, Math.sin(elapsed * 5.2 + b.phase)) * 0.48);
    }
    for (let i = 0; i < animHooks.rallyUplights.length; i++) {
      const u = animHooks.rallyUplights[i];
      const s = 0.88 + Math.sin(elapsed * 2.4 + u.phase) * 0.14;
      u.mesh.scale.set(s, 1.0, s);
    }

    // 4. Sparkling Sonesta Select Camelback turquoise courtyard pool water
    if (animHooks.poolWater) {
      animHooks.poolWater.tex.offset.x = (elapsed * 0.045) % 1;
      animHooks.poolWater.tex.offset.y = (Math.sin(elapsed * 0.6) * 0.04 + elapsed * 0.025) % 1;
      animHooks.poolWater.mat.emissiveIntensity = 0.62 + Math.sin(elapsed * 2.6) * 0.14;
    }

    // 5. Pulsing crimson Saturday Arena Surge warning ring at Mortgage Matchup Center
    if (animHooks.arenaSurgeRing) {
      const a = animHooks.arenaSurgeRing;
      const cycle = (elapsed * 0.65) % 1;
      const expand = 1.0 + cycle * 0.34;
      a.pulseRing.scale.set(1.12 * expand, 0.76 * expand, 1.0);
      a.pulseMat.opacity = (1.0 - cycle) * 0.78;
      a.staticRing.material.opacity = 0.58 + Math.sin(elapsed * 4.2) * 0.25;
    }

    // 6. Subtle desert breeze palm crown sway
    for (let i = 0; i < animHooks.palms.length; i++) {
      const p = animHooks.palms[i];
      p.crown.rotation.z = Math.sin(elapsed * 1.35 + p.phase) * 0.045;
      p.crown.rotation.x = Math.cos(elapsed * 1.05 + p.phase) * 0.03;
    }

    // 7. Gentle architectural flag wave on PCC North Building plaza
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

    // 8. Warm neon marquee subtle shimmer + fire-pit / 6'4" hazard bar pulse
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
    update
  };
}

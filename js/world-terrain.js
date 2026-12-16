// site/js/world-terrain.js
// v2.5 Ultra-Realism Free-Roam 406.2-mile LA (Studio City) -> Phoenix Continuous 3D World (Three.js 0.170.0 ESM)
// Real SoCal -> San Gorgonio -> Coachella -> Colorado River -> Quartzsite -> Scenic US-60 Wickenburg -> Phoenix Biomes
// Real sweeping curved highway exits/on-ramps, Caltrans/ADOT exit gantries, clean flat stationPads handoff for
// @walkable-interiors-pro, procedural PBR textures (albedo + bump + roughness), C1-continuous getGroundY(x, z),
// getSurfaceType(x, z), pitStopZones, and 420x420 dead-flat Phoenix Metro Campus!

const TOTAL_MILES = 406.2;
const ROAD_WIDTH = 14;
const PHOENIX_CAMPUS_HALF = 210; // 420 x 420 dead-flat campus centered at phoenixHubOrigin
const STATION_PAD_WIDTH = 64;    // local X in [-32, +32] (+32 faces highway)
const STATION_PAD_LENGTH = 74;   // local Z in [-37, +37]
const STATION_GORE_WIDTH = 8;    // landscaped exit gore between highway edge (7m) and pad edge (15m)

const STOPS = [
  { id: 'start', mile: 0, label: 'Studio City Launch', price: null, kind: 'start' },
  {
    id: 'burbank',
    mile: 7.5,
    label: 'Costco #677 Burbank',
    price: 4.839,
    kind: 'gas',
    buy36: 11.0,
    buy26: 11.0,
    note: 'Splash 11–12 gal only! Opens 5:30 AM PT (I-5 Exit 146B W Burbank Blvd).'
  },
  {
    id: 'palmdesert',
    mile: 128.8,
    label: 'Costco #441 Palm Desert',
    price: 4.159,
    kind: 'gas',
    buy36: 9.2,
    buy26: 9.2,
    note: 'Cheapest CA Reg 87 (-30¢ vs Fontana) + restrooms! (I-10 Exit 131 Monterey Ave).'
  },
  {
    id: 'coachella',
    mile: 142.9,
    label: "Love's #207 Coachella",
    price: 4.299,
    kind: 'gas',
    buy36: 9.2,
    buy26: 9.2,
    note: "24/7 backup — $3.989/gal NET w/ Love's App (-10¢) + PayPal 5%! (I-10 Exit 146 Dillon Rd)."
  },
  {
    id: 'boxcanyon',
    mile: 158.0,
    label: 'Box Canyon Rd — CLOSED',
    price: null,
    kind: 'hazard',
    note: 'Cyclone Rachel flood closure — stay on I-10!'
  },
  {
    id: 'border',
    mile: 240.6,
    label: 'Colorado River · AZ State Line',
    price: 3.269,
    kind: 'landmark',
    note: 'Welcome to Arizona! Instant -$1.70+ tax cliff ahead.'
  },
  {
    id: 'quartzsite',
    mile: 257.2,
    label: "Love's #286 Quartzsite (Exit 17)",
    price: 3.099,
    kind: 'gas_crown',
    buy36: 32.0,
    buy26: 22.0,
    note: "FILL 100% FULL! Pure Reg 87 ($2.849 net w/ App + PP) — skip Pilot [E15] across Exit 17!"
  },
  {
    id: 'wickenburg',
    mile: 349.8,
    label: 'Historic Wickenburg (US-60)',
    price: null,
    kind: 'scenic',
    note: 'Wide-open Sonoran saguaro country (+$4.38 vs I-10). Coffee stop only!'
  },
  {
    id: 'phoenix',
    mile: 406.2,
    label: 'Phoenix Venues & Basecamp',
    price: null,
    kind: 'finish',
    note: "Central Station 8'2\" (BOOKED) · PCC · Sonesta · Rally III!"
  }
];

// ============================================================================
// DETERMINISTIC MATH & SMOOTH NOISE HELPERS
// ============================================================================

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

function fbm2D(x, z, octaves = 3) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2D(x * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return v / norm;
}

function ridgedNoise2D(x, z) {
  const n = noise2D(x, z);
  const r = 1 - Math.abs(n * 2 - 1);
  return r * r;
}

// Smooth C1-continuous desert terrace shaping (replaces discontinuous Math.floor cliff!)
function smoothTerrace(v, levels = 4.5) {
  const s = v * levels;
  const base = Math.floor(s);
  const frac = s - base;
  return (base + smoothstep(0.22, 0.78, frac)) / levels;
}

// Self-contained BufferGeometry merger (zero external addons dependency)
function mergeGeometries(THREE, geometries) {
  const nonIndexed = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  let hasUv = true;
  let hasNormal = true;
  let hasColor = false;

  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    totalVerts += pos.count;
    if (!g.getAttribute('uv')) hasUv = false;
    if (!g.getAttribute('normal')) hasNormal = false;
    if (g.getAttribute('color')) hasColor = true;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = hasNormal ? new Float32Array(totalVerts * 3) : null;
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;
  const colors = hasColor ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    const count = pos.count;
    positions.set(pos.array, offset * 3);

    if (normals) {
      normals.set(g.getAttribute('normal').array, offset * 3);
    }
    if (uvs) {
      uvs.set(g.getAttribute('uv').array, offset * 2);
    }
    if (colors) {
      const c = g.getAttribute('color');
      if (c) {
        colors.set(c.array, offset * 3);
      } else {
        for (let i = 0; i < count * 3; i++) {
          colors[offset * 3 + i] = 1;
        }
      }
    }
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (normals) {
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  } else {
    merged.computeVertexNormals();
  }
  if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

function makeCanvasTexture(THREE, width, height, drawFn, options = {}) {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([220, 210, 195, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (options.repeatX || options.repeatY) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeatX || 1, options.repeatY || 1);
  }
  tex.anisotropy = options.anisotropy || 4;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// HIGH-DETAIL PROCEDURAL PBR TEXTURES (ALBEDO + BUMP + ROUGHNESS)
// ============================================================================

function createAsphaltTextures(THREE) {
  const map = makeCanvasTexture(
    THREE,
    512,
    512,
    (ctx, w, h) => {
      // Crisp California/AZ charcoal freeway asphalt (clean gray concrete shoulders — ZERO desert orange!)
      ctx.fillStyle = '#36383d';
      ctx.fillRect(0, 0, w, h);

      const leftGrad = ctx.createLinearGradient(0, 0, w * 0.085, 0);
      leftGrad.addColorStop(0, '#6e6c67');
      leftGrad.addColorStop(0.45, '#4b4b4e');
      leftGrad.addColorStop(1, 'rgba(54,56,61,0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, w * 0.085, h);

      const rightGrad = ctx.createLinearGradient(w, 0, w * 0.915, 0);
      rightGrad.addColorStop(0, '#6e6c67');
      rightGrad.addColorStop(0.45, '#4b4b4e');
      rightGrad.addColorStop(1, 'rgba(54,56,61,0)');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(w * 0.915, 0, w * 0.085, h);

      // Realistic polished tire wear wheel paths
      ctx.fillStyle = 'rgba(24, 26, 30, 0.28)';
      ctx.fillRect(w * 0.19, 0, w * 0.095, h);
      ctx.fillRect(w * 0.34, 0, w * 0.085, h);
      ctx.fillRect(w * 0.57, 0, w * 0.085, h);
      ctx.fillRect(w * 0.71, 0, w * 0.095, h);

      // Fine mineral aggregate stone speckle
      const rand = mulberry32(90210);
      for (let i = 0; i < 11000; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const bright = rand() > 0.48 ? 195 + Math.floor(rand() * 30) : 28 + Math.floor(rand() * 25);
        const alpha = 0.04 + rand() * 0.095;
        ctx.fillStyle = `rgba(${bright},${bright - 2},${bright - 5},${alpha.toFixed(3)})`;
        ctx.fillRect(x, y, 1.5, 1.5);
      }

      // Subtle sealed asphalt tar seams
      ctx.strokeStyle = 'rgba(18, 19, 22, 0.36)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        const sx = w * 0.14 + rand() * w * 0.72;
        const sy = rand() * h;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rand() - 0.5) * 34, sy + 28 + rand() * 55);
        ctx.stroke();
      }

      // Crisp reflective bone-white highway fog/edge lines
      ctx.fillStyle = '#f2efe7';
      ctx.fillRect(w * 0.092, 0, w * 0.022, h);
      ctx.fillRect(w * 0.886, 0, w * 0.022, h);

      // Milled shoulder rumble strip pockets
      ctx.fillStyle = 'rgba(20, 21, 24, 0.48)';
      for (let y = 0; y < h; y += 20) {
        ctx.fillRect(w * 0.064, y, w * 0.019, 6);
        ctx.fillRect(w * 0.917, y, w * 0.019, 6);
      }

      // Crisp golden-amber dashed centerline
      ctx.fillStyle = '#f0b840';
      const dashLen = 84;
      const gapLen = 86;
      for (let y = 18; y < h; y += dashLen + gapLen) {
        ctx.fillRect(w * 0.489, y, w * 0.022, dashLen);
      }
    },
    { repeatX: 1, repeatY: 1, anisotropy: 8 }
  );

  const bumpMap = makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(41102);
      for (let i = 0; i < 9500; i++) {
        const v = 90 + Math.floor(rand() * 80);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rand() * w, rand() * h, 1.8, 1.8);
      }
      ctx.fillStyle = '#404040';
      for (let y = 0; y < h; y += 10) {
        ctx.fillRect(w * 0.064, y, w * 0.02, 3);
        ctx.fillRect(w * 0.916, y, w * 0.02, 3);
      }
    },
    { linear: true, repeatX: 1, repeatY: 1, anisotropy: 4 }
  );

  const roughnessMap = makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#dedede';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#a8a8a8';
      ctx.fillRect(w * 0.19, 0, w * 0.095, h);
      ctx.fillRect(w * 0.34, 0, w * 0.085, h);
      ctx.fillRect(w * 0.57, 0, w * 0.085, h);
      ctx.fillRect(w * 0.71, 0, w * 0.095, h);
      ctx.fillStyle = '#888888';
      ctx.fillRect(w * 0.092, 0, w * 0.022, h);
      ctx.fillRect(w * 0.886, 0, w * 0.022, h);
      ctx.fillRect(w * 0.489, 0, w * 0.022, h);
    },
    { linear: true, repeatX: 1, repeatY: 1, anisotropy: 4 }
  );

  return { map, bumpMap, roughnessMap };
}

function createRampAsphaltTexture(THREE) {
  return makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#3b3d42';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(6145);
      for (let i = 0; i < 4200; i++) {
        const bright = rand() > 0.5 ? 200 : 32;
        ctx.fillStyle = `rgba(${bright},${bright - 2},${bright - 4},0.08)`;
        ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
      }
      // Crisp white right edge & yellow left gore edge lines (real freeway ramp striping!)
      ctx.fillStyle = '#f0b840';
      ctx.fillRect(w * 0.07, 0, w * 0.045, h);
      ctx.fillStyle = '#f2efe7';
      ctx.fillRect(w * 0.885, 0, w * 0.045, h);
      // Subtle center lane wear
      ctx.fillStyle = 'rgba(22, 24, 28, 0.22)';
      ctx.fillRect(w * 0.32, 0, w * 0.36, h);
    },
    { repeatX: 1, repeatY: 6, anisotropy: 6 }
  );
}

function createTerrainTextures(THREE) {
  const map = makeCanvasTexture(
    THREE,
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(40621);
      for (let i = 0; i < 420; i++) {
        const cx = rand() * w;
        const cy = rand() * h;
        const r = 10 + rand() * 34;
        const shade = 232 + Math.floor((rand() - 0.5) * 30);
        ctx.fillStyle = `rgba(${shade},${shade},${shade - 2},0.16)`;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let y = 0; y < h; y += 3) {
        const shade = 240 + Math.floor((rand() - 0.5) * 18);
        ctx.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
        ctx.fillRect(0, y, w, 2);
      }
      for (let i = 0; i < 9000; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const v = rand() > 0.5 ? 255 : 194;
        ctx.fillStyle = `rgba(${v},${v},${v - 4},0.18)`;
        ctx.fillRect(x, y, 2, 2);
      }
    },
    { repeatX: 46, repeatY: 230, anisotropy: 4 }
  );

  const bumpMap = makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(80621);
      for (let i = 0; i < 220; i++) {
        const v = 95 + Math.floor(rand() * 75);
        ctx.fillStyle = `rgba(${v},${v},${v},0.25)`;
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, 6 + rand() * 18, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 4500; i++) {
        const v = rand() > 0.5 ? 185 : 75;
        ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
        ctx.fillRect(rand() * w, rand() * h, 2, 2);
      }
    },
    { linear: true, repeatX: 46, repeatY: 230, anisotropy: 4 }
  );

  return { map, bumpMap };
}

function createSandstoneStrataTextures(THREE) {
  const map = makeCanvasTexture(
    THREE,
    512,
    512,
    (ctx, w, h) => {
      const bands = [
        '#6e3a32', '#9c4c34', '#c96b3d', '#b85432', '#db8a4c',
        '#8f4232', '#c05e36', '#e09e58', '#9a4933', '#7a3c36',
        '#cf7542', '#b35334', '#e4a762', '#8e4534'
      ];
      let y = 0;
      const rand = mulberry32(77312);
      let bi = 0;
      while (y < h) {
        const bh = 18 + Math.floor(rand() * 32);
        ctx.fillStyle = bands[bi % bands.length];
        ctx.fillRect(0, y, w, bh + 2);
        ctx.fillStyle = 'rgba(255, 224, 178, 0.16)';
        ctx.fillRect(0, y, w, 3);
        ctx.fillStyle = 'rgba(42, 18, 16, 0.28)';
        ctx.fillRect(0, y + bh - 3, w, 3);
        y += bh;
        bi++;
      }
      for (let i = 0; i < 65; i++) {
        const sx = rand() * w;
        const sw = 2 + rand() * 7;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(54, 24, 22, 0.16)' : 'rgba(240, 182, 122, 0.12)';
        ctx.fillRect(sx, 0, sw, h);
      }
      for (let i = 0; i < 6000; i++) {
        const bright = rand() > 0.5 ? 245 : 42;
        ctx.fillStyle = `rgba(${bright},${Math.floor(bright * 0.72)},${Math.floor(bright * 0.55)},0.09)`;
        ctx.fillRect(rand() * w, rand() * h, 2, 2);
      }
    },
    { repeatX: 3, repeatY: 1, anisotropy: 4 }
  );

  const bumpMap = makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(77313);
      for (let y = 0; y < h; y += 12) {
        const v = 90 + Math.floor(rand() * 80);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, w, 9);
        ctx.fillStyle = '#383838';
        ctx.fillRect(0, y + 9, w, 3);
      }
      for (let i = 0; i < 45; i++) {
        ctx.fillStyle = 'rgba(40,40,40,0.45)';
        ctx.fillRect(rand() * w, 0, 2, h);
      }
    },
    { linear: true, repeatX: 3, repeatY: 1, anisotropy: 4 }
  );

  return { map, bumpMap };
}

function createStationPadTextures(THREE, style = 'costco') {
  const isLoves = style === 'loves';
  const map = makeCanvasTexture(
    THREE,
    512,
    512,
    (ctx, w, h) => {
      // Clean brushed commercial concrete/asphalt pad ready for @walkable-interiors-pro structures!
      ctx.fillStyle = isLoves ? '#94908a' : '#a29f98';
      ctx.fillRect(0, 0, w, h);

      // Subtle concrete expansion grid joints baked into texture (zero Z-fighting!)
      ctx.strokeStyle = 'rgba(54, 52, 48, 0.24)';
      ctx.lineWidth = 2;
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const rand = mulberry32(isLoves ? 51207 : 51677);
      for (let i = 0; i < 6500; i++) {
        const v = rand() > 0.5 ? 232 : 82;
        ctx.fillStyle = `rgba(${v},${v - 2},${v - 4},0.075)`;
        ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
      }

      // Clean perimeter edge paint line on highway-facing entrance border
      ctx.fillStyle = 'rgba(244, 240, 230, 0.72)';
      ctx.fillRect(w * 0.96, 20, 4, h - 40);
      ctx.fillStyle = 'rgba(232, 186, 56, 0.72)';
      ctx.fillRect(w * 0.52, 20, 4, h - 40);
    },
    { repeatX: 1, repeatY: 1, anisotropy: 8 }
  );

  const bumpMap = makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#848484';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#525252';
      ctx.lineWidth = 2;
      for (let x = 0; x <= w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      const rand = mulberry32(9911);
      for (let i = 0; i < 3000; i++) {
        const v = 105 + Math.floor(rand() * 55);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
      }
    },
    { linear: true, repeatX: 1, repeatY: 1, anisotropy: 4 }
  );

  return { map, bumpMap };
}

function createSoundwallTexture(THREE) {
  return makeCanvasTexture(
    THREE,
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#beb8ac';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = 'rgba(255,252,244,0.22)';
        ctx.fillRect(x, 0, 3, h);
        ctx.fillStyle = 'rgba(72,68,62,0.22)';
        ctx.fillRect(x + 4, 0, 3, h);
      }
      ctx.fillStyle = '#d4cec2';
      ctx.fillRect(0, 0, w, 12);
      ctx.fillStyle = 'rgba(65,62,56,0.36)';
      ctx.fillRect(0, 12, w, 3);
      ctx.fillRect(0, h - 10, w, 10);
      ctx.fillStyle = '#afa89c';
      ctx.fillRect(0, 0, 12, h);
      ctx.fillRect(w - 12, 0, 12, h);
    },
    { repeatX: 6, repeatY: 1, anisotropy: 4 }
  );
}

function createUrbanFacadeTexture(THREE, cfg) {
  const w = 512;
  const h = 256;
  return makeCanvasTexture(
    THREE,
    w,
    h,
    (ctx) => {
      ctx.fillStyle = cfg.wallColor || '#e8e0d2';
      ctx.fillRect(0, 0, w, h);

      const rand = mulberry32(cfg.seed || 101);
      for (let i = 0; i < 2400; i++) {
        const v = rand() > 0.5 ? 255 : 40;
        ctx.fillStyle = `rgba(${v},${v},${v},0.04)`;
        ctx.fillRect(rand() * w, rand() * h, 2, 2);
      }

      if (cfg.style === 'brick') {
        ctx.strokeStyle = 'rgba(62, 30, 22, 0.25)';
        ctx.lineWidth = 1.5;
        for (let y = 0; y < h; y += 14) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
      }

      ctx.fillStyle = cfg.trimColor || '#4b5552';
      ctx.fillRect(0, 0, w, 24);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, 24, w, 5);

      const rows = cfg.rows || 2;
      const cols = cfg.cols || 6;
      const marginX = 28;
      const colW = (w - marginX * 2) / cols;

      for (let r = 0; r < rows; r++) {
        const wy = rows === 1 ? 82 : 46 + r * 66;
        const wh = rows === 1 ? 110 : 42;
        for (let c = 0; c < cols; c++) {
          const wx = marginX + c * colW + 8;
          const ww = colW - 16;
          ctx.fillStyle = cfg.frameColor || '#333a40';
          ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
          const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
          grad.addColorStop(0, cfg.glassTop || '#2c4c63');
          grad.addColorStop(1, cfg.glassBot || '#5a7f96');
          ctx.fillStyle = grad;
          ctx.fillRect(wx, wy, ww, wh);
          ctx.fillStyle = cfg.frameColor || '#333a40';
          ctx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx + ww * 0.45, wy);
          ctx.lineTo(wx, wy + wh * 0.65);
          ctx.closePath();
          ctx.fill();
        }
      }

      if (cfg.storefront) {
        ctx.fillStyle = cfg.awningColor || '#265c45';
        ctx.fillRect(14, h - 102, w - 28, 22);
        ctx.fillStyle = 'rgba(255,252,244,0.34)';
        for (let x = 22; x < w - 24; x += 28) {
          ctx.fillRect(x, h - 102, 12, 22);
        }
        for (let c = 0; c < 4; c++) {
          const sx = 24 + c * ((w - 48) / 4) + 6;
          const sw = (w - 48) / 4 - 12;
          ctx.fillStyle = '#252b30';
          ctx.fillRect(sx - 2, h - 76, sw + 4, 68);
          ctx.fillStyle = '#425d6c';
          ctx.fillRect(sx, h - 74, sw, 64);
          ctx.fillStyle = 'rgba(255, 226, 168, 0.35)';
          ctx.fillRect(sx + 4, h - 68, sw - 8, 22);
        }
      }

      ctx.fillStyle = 'rgba(50, 48, 46, 0.24)';
      ctx.fillRect(0, h - 10, w, 10);
    },
    { anisotropy: 4 }
  );
}

function createSignTexture(THREE, cfg) {
  const w = cfg.width || 512;
  const h = cfg.height || 256;
  return makeCanvasTexture(
    THREE,
    w,
    h,
    (ctx) => {
      ctx.fillStyle = cfg.bg || '#0f6040';
      ctx.fillRect(0, 0, w, h);

      if (cfg.headerBg) {
        ctx.fillStyle = cfg.headerBg;
        ctx.fillRect(0, 0, w, h * (cfg.headerRatio || 0.28));
      }

      if (cfg.stripes) {
        ctx.save();
        ctx.fillStyle = cfg.stripeColor || '#c82824';
        for (let x = -h; x < w + h; x += 44) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + 22, 0);
          ctx.lineTo(x + 22 - h * 0.5, h);
          ctx.lineTo(x - h * 0.5, h);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        if (cfg.innerPlate) {
          ctx.fillStyle = cfg.innerPlate;
          ctx.fillRect(w * 0.08, h * 0.14, w * 0.84, h * 0.72);
        }
      }

      if (cfg.border !== false) {
        ctx.strokeStyle = cfg.borderColor || '#faf4e6';
        ctx.lineWidth = cfg.borderWidth || 10;
        const pad = (cfg.borderWidth || 10) * 0.9;
        ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
      }

      if (cfg.drawExtra) cfg.drawExtra(ctx, w, h);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const line of cfg.lines || []) {
        ctx.fillStyle = line.color || '#faf6ee';
        ctx.font = line.font || 'bold 48px "Space Grotesk", "Inter", system-ui, sans-serif';
        ctx.fillText(line.text, w * (line.x ?? 0.5), h * (line.y ?? 0.5));
      }
    },
    { anisotropy: 4 }
  );
}

function createSkyscraperWindowTexture(THREE) {
  return makeCanvasTexture(
    THREE,
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#0e111a';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(2026);
      const cols = 12;
      const rows = 36;
      const cw = w / cols;
      const rh = h / rows;
      for (let r = 1; r < rows - 1; r++) {
        const floorLit = rand();
        for (let c = 1; c < cols - 1; c++) {
          if (rand() < 0.36 + floorLit * 0.25) {
            const warm = rand();
            if (warm < 0.65) ctx.fillStyle = '#ffd999';
            else if (warm < 0.88) ctx.fillStyle = '#f2a45c';
            else ctx.fillStyle = '#9dd4e8';
            ctx.fillRect(c * cw + 3, r * rh + 3, cw - 6, rh - 6);
          }
        }
      }
    },
    { repeatX: 1, repeatY: 1, anisotropy: 4 }
  );
}

// ============================================================================
// DYNAMIC SKY DOME SHADER & SHIMMERING COLORADO RIVER SHADER
// ============================================================================

function createDynamicSkyDome(THREE) {
  const uniforms = {
    uZenithColor: { value: new THREE.Color('#276294') },
    uMidColor: { value: new THREE.Color('#7caacc') },
    uHorizonColor: { value: new THREE.Color('#ecd6ba') },
    uGroundColor: { value: new THREE.Color('#4a5940') },
    uSunColor: { value: new THREE.Color('#fff2cf') },
    uSunDir: { value: new THREE.Vector3(0.95, 0.32, 0.18).normalize() },
    uRayStrength: { value: 0.16 },
    uStarStrength: { value: 0.0 },
    uCloudTint: { value: new THREE.Color('#faf6ee') },
    uCloudOpacity: { value: 0.36 },
    uTime: { value: 0 }
  };

  const vertexShader = /* glsl */ `
    varying vec3 vWorldDir;
    void main() {
      vWorldDir = normalize(position);
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform vec3 uZenithColor;
    uniform vec3 uMidColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uGroundColor;
    uniform vec3 uSunColor;
    uniform vec3 uSunDir;
    uniform float uRayStrength;
    uniform float uStarStrength;
    uniform vec3 uCloudTint;
    uniform float uCloudOpacity;
    uniform float uTime;

    varying vec3 vWorldDir;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      float h = dir.y;

      vec3 sky;
      if (h >= 0.0) {
        float tLow = smoothstep(0.0, 0.26, h);
        float tHigh = smoothstep(0.18, 0.82, h);
        sky = mix(uHorizonColor, uMidColor, tLow);
        sky = mix(sky, uZenithColor, tHigh);
      } else {
        sky = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.35, h));
      }

      vec3 sunD = normalize(uSunDir);
      float sunDot = max(dot(dir, sunD), 0.0);
      float horizonGlow = pow(sunDot, 5.0) * smoothstep(-0.15, 0.35, h);
      sky += uSunColor * horizonGlow * 0.40;

      if (uRayStrength > 0.001 && h > -0.04) {
        vec3 upRef = vec3(0.0, 1.0, 0.0);
        vec3 sunRight = normalize(cross(upRef, sunD));
        vec3 sunUp = normalize(cross(sunD, sunRight));
        vec3 delta = dir - sunD * sunDot;
        float ang = atan(dot(delta, sunUp), dot(delta, sunRight));
        float rays = pow(0.5 + 0.5 * cos(ang * 12.0), 3.0);
        float rayMask = smoothstep(0.25, 0.96, sunDot) * smoothstep(-0.02, 0.08, h) * (1.0 - smoothstep(0.55, 0.92, h));
        sky += uSunColor * rays * rayMask * uRayStrength * 0.34;
      }

      float sunVis = smoothstep(-0.04, 0.05, sunD.y);
      float disc = smoothstep(0.9985, 0.9994, sunDot) * sunVis;
      float halo = pow(sunDot, 85.0) * 0.65 * sunVis;
      sky += uSunColor * (disc * 1.45 + halo);

      if (h > 0.02 && h < 0.65 && uCloudOpacity > 0.01) {
        vec2 uv = dir.xz / (h + 0.14);
        vec2 cUv = vec2(uv.x * 0.42 + uTime * 0.004, uv.y * 1.35);
        float c1 = vnoise(cUv * 1.8);
        float c2 = vnoise(cUv * 3.8 + vec2(4.2, -1.7));
        float cloud = smoothstep(0.56, 0.78, c1 * 0.68 + c2 * 0.32);
        float bandFade = smoothstep(0.03, 0.14, h) * (1.0 - smoothstep(0.32, 0.60, h));
        vec3 litCloud = mix(uCloudTint, uSunColor, pow(sunDot, 3.0) * 0.55);
        sky = mix(sky, litCloud, cloud * bandFade * uCloudOpacity);
      }

      if (uStarStrength > 0.01 && h > 0.08) {
        vec2 starGrid = floor((dir.xz / (h + 0.35)) * 115.0);
        float sHash = hash(starGrid);
        if (sHash > 0.992) {
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + sHash * 220.0);
          float sMask = smoothstep(0.08, 0.42, h) * uStarStrength;
          sky += vec3(0.96, 0.95, 1.0) * twinkle * sMask * 0.9;
        }
      }

      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  const geo = new THREE.SphereGeometry(240, 32, 20);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  mesh.name = 'DynamicSkyDome';
  return { mesh, uniforms };
}

function createRiverWaterMaterial(THREE) {
  const uniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color('#136f7d') },
    uShallowColor: { value: new THREE.Color('#2fb5b2') },
    uSunColor: { value: new THREE.Color('#fff1c4') },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() }
  };

  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorldPos;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uSunColor;
    uniform vec3 uSunDir;

    varying vec2 vUv;
    varying vec3 vWorldPos;

    void main() {
      float edgeDist = abs(vUv.x - 0.5) * 2.0;
      float w1 = sin(vWorldPos.z * 0.16 + uTime * 1.9 + sin(vWorldPos.x * 0.08));
      float w2 = sin(vWorldPos.x * 0.24 - vWorldPos.z * 0.11 + uTime * 2.6);
      float ripple = (w1 + w2) * 0.5;

      vec3 col = mix(uDeepColor, uShallowColor, smoothstep(0.35, 0.96, edgeDist) * 0.65 + ripple * 0.14);

      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      vec3 n = normalize(vec3(w1 * 0.09, 1.0, w2 * 0.09));
      vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
      float spec = pow(max(dot(n, halfVec), 0.0), 42.0);
      col += uSunColor * spec * 0.78;

      float foam = smoothstep(0.84, 0.98, edgeDist + ripple * 0.04);
      col = mix(col, vec3(0.92, 0.90, 0.82), foam * 0.55);

      gl_FragColor = vec4(col, 0.95);
    }
  `;

  return {
    material: new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true
    }),
    uniforms
  };
}

// ============================================================================
// LEAN 60-FPS INSTANCED ORGANIC GEOMETRIES
// ============================================================================

function buildBroadleafCanopyGeometry(THREE) {
  const parts = [];
  const puffs = [
    [0, 1.2, 0, 2.3, 1.65, 2.2],
    [-1.4, 0.8, 0.7, 1.55, 1.25, 1.5],
    [1.45, 0.9, -0.5, 1.6, 1.3, 1.45],
    [0.2, 0.65, 1.35, 1.45, 1.15, 1.45],
    [-0.35, 0.75, -1.3, 1.5, 1.2, 1.4],
    [0.15, 2.1, 0.1, 1.4, 1.15, 1.35]
  ];
  for (const [x, y, z, sx, sy, sz] of puffs) {
    const s = new THREE.DodecahedronGeometry(1, 0);
    s.scale(sx, sy, sz);
    s.translate(x, y, z);
    parts.push(s);
  }
  return mergeGeometries(THREE, parts);
}

function buildCypressGeometry(THREE) {
  const parts = [];
  const lower = new THREE.ConeGeometry(1.15, 6.2, 6);
  lower.translate(0, 4.1, 0);
  const upper = new THREE.ConeGeometry(0.85, 5.4, 6);
  upper.translate(0, 7.2, 0);
  const tip = new THREE.ConeGeometry(0.45, 2.6, 5);
  tip.translate(0, 9.8, 0);
  parts.push(lower, upper, tip);
  return mergeGeometries(THREE, parts);
}

function buildOcotilloGeometry(THREE) {
  const parts = [];
  const canes = 10;
  for (let i = 0; i < canes; i++) {
    const ang = (i / canes) * Math.PI * 2 + (i % 2) * 0.14;
    const tilt = 0.24 + (i % 3) * 0.16;
    const len = 3.2 + (i % 3) * 0.75;
    const cane = new THREE.CylinderGeometry(0.035, 0.065, len, 3, 1);
    cane.translate(0, len * 0.5, 0);
    cane.rotateZ(tilt);
    cane.rotateY(ang);
    parts.push(cane);
  }
  return mergeGeometries(THREE, parts);
}

function buildSaguaroGeometry(THREE, variant = 0) {
  const parts = [];
  const trunkH = variant === 0 ? 7.4 : variant === 1 ? 8.9 : 6.5;
  const trunkR = variant === 1 ? 0.44 : 0.38;

  const trunk = new THREE.CylinderGeometry(trunkR * 0.86, trunkR, trunkH, 6, 1);
  trunk.translate(0, trunkH * 0.5, 0);
  parts.push(trunk);

  const cap = new THREE.SphereGeometry(trunkR * 0.86, 5, 3);
  cap.translate(0, trunkH, 0);
  parts.push(cap);

  const addArm = (side, attachY, outLen, upLen, yaw = 0) => {
    const r = trunkR * 0.72;
    const horiz = new THREE.CylinderGeometry(r * 0.92, r, outLen, 5, 1);
    horiz.rotateZ(Math.PI * 0.5);
    horiz.translate(side * (outLen * 0.5 + trunkR * 0.5), attachY, 0);
    if (yaw !== 0) horiz.rotateY(yaw);
    parts.push(horiz);

    const elbow = new THREE.SphereGeometry(r * 0.96, 4, 3);
    elbow.translate(side * (outLen + trunkR * 0.48), attachY, 0);
    if (yaw !== 0) elbow.rotateY(yaw);
    parts.push(elbow);

    const vert = new THREE.CylinderGeometry(r * 0.84, r * 0.94, upLen, 5, 1);
    vert.translate(side * (outLen + trunkR * 0.48), attachY + upLen * 0.5, 0);
    if (yaw !== 0) vert.rotateY(yaw);
    parts.push(vert);

    const tip = new THREE.SphereGeometry(r * 0.84, 4, 3);
    tip.translate(side * (outLen + trunkR * 0.48), attachY + upLen, 0);
    if (yaw !== 0) tip.rotateY(yaw);
    parts.push(tip);
  };

  if (variant === 0) {
    addArm(1, trunkH * 0.44, 1.15, 2.7, 0.08);
    addArm(-1, trunkH * 0.58, 1.05, 2.1, -0.18);
  } else if (variant === 1) {
    addArm(1, trunkH * 0.38, 1.3, 3.2, 0.15);
    addArm(-1, trunkH * 0.52, 1.2, 2.5, -0.35);
    addArm(1, trunkH * 0.62, 0.95, 1.75, 1.65);
  } else {
    addArm(-1, trunkH * 0.48, 1.0, 2.15, 0.1);
  }

  return mergeGeometries(THREE, parts);
}

function buildPricklyPearGeometry(THREE) {
  const parts = [];
  const pads = [
    [0, 0.45, 0, 0.55, 0.65, 0.16, 0, 0, 0.1],
    [-0.45, 0.95, 0.12, 0.48, 0.55, 0.14, 0.1, 0.5, 0.45],
    [0.44, 0.98, -0.1, 0.46, 0.56, 0.14, -0.1, -0.4, -0.38],
    [0.12, 1.38, 0.2, 0.36, 0.44, 0.12, 0.2, 0.9, 0.12],
    [-0.62, 0.48, -0.22, 0.44, 0.52, 0.14, 0.15, 1.2, -0.25],
    [0.58, 0.42, 0.26, 0.42, 0.48, 0.13, -0.1, 0.7, 0.3]
  ];
  for (const [x, y, z, sx, sy, sz, rx, ry, rz] of pads) {
    const pad = new THREE.SphereGeometry(1, 4, 3);
    pad.scale(sx, sy, sz);
    pad.rotateX(rx);
    pad.rotateY(ry);
    pad.rotateZ(rz);
    pad.translate(x, y, z);
    parts.push(pad);
  }
  return mergeGeometries(THREE, parts);
}

function buildAgaveGeometry(THREE) {
  const parts = [];
  const blades = 9;
  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2;
    const tilt = i % 2 === 0 ? 0.72 : 1.05;
    const len = i % 2 === 0 ? 1.55 : 1.2;
    const cone = new THREE.ConeGeometry(0.18, len, 3, 1);
    cone.translate(0, len * 0.5, 0);
    cone.rotateZ(tilt);
    cone.rotateY(ang);
    parts.push(cone);
  }
  return mergeGeometries(THREE, parts);
}

function buildPalmCrownGeometry(THREE, datePalm = false) {
  const parts = [];
  const frondCount = datePalm ? 10 : 8;
  for (let i = 0; i < frondCount; i++) {
    const ang = (i / frondCount) * Math.PI * 2;
    const droop = datePalm ? 0.55 + (i % 2) * 0.28 : 0.42 + (i % 2) * 0.34;
    const len = datePalm ? 4.4 : 3.4;
    const width = datePalm ? 0.95 : 1.25;

    const inner = new THREE.ConeGeometry(width * 0.5, len * 0.55, 3, 1);
    inner.scale(1, 1, 0.18);
    inner.rotateZ(-Math.PI * 0.5 + 0.35);
    inner.translate(len * 0.26, 0.35, 0);
    inner.rotateY(ang);
    parts.push(inner);

    const outer = new THREE.ConeGeometry(width * 0.46, len * 0.65, 3, 1);
    outer.scale(1, 1, 0.16);
    outer.rotateZ(-Math.PI * 0.5 - droop);
    outer.translate(len * 0.68, 0.1 - droop * 0.75, 0);
    outer.rotateY(ang);
    parts.push(outer);
  }
  return mergeGeometries(THREE, parts);
}

function buildTurbineRotorGeometry(THREE) {
  const parts = [];
  const hub = new THREE.ConeGeometry(0.95, 2.2, 8);
  hub.rotateX(Math.PI * 0.5);
  hub.translate(0, 0, 0.8);
  parts.push(hub);

  for (let i = 0; i < 3; i++) {
    const blade = new THREE.BoxGeometry(0.55, 13.5, 0.16);
    const pos = blade.getAttribute('position');
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const frac = (y + 6.75) / 13.5;
      const taper = lerp(1.0, 0.24, frac);
      pos.setX(v, pos.getX(v) * taper);
      pos.setZ(v, pos.getZ(v) * lerp(1.0, 0.4, frac));
    }
    blade.translate(0, 7.1, 0.35);
    blade.rotateZ((i / 3) * Math.PI * 2);
    parts.push(blade);
  }
  return mergeGeometries(THREE, parts);
}

function buildMesaGeometry(THREE, variant = 0) {
  const parts = [];
  const tiers =
    variant === 0
      ? [
          { rTop: 22, rBot: 36, h: 16, y: 0, segs: 10 },
          { rTop: 15, rBot: 21, h: 15, y: 15, segs: 10 },
          { rTop: 11, rBot: 14.5, h: 9, y: 29, segs: 9 }
        ]
      : [
          { rTop: 28, rBot: 44, h: 14, y: 0, segs: 11 },
          { rTop: 19, rBot: 27, h: 18, y: 13, segs: 10 },
          { rTop: 12, rBot: 18, h: 12, y: 30, segs: 10 },
          { rTop: 7, rBot: 11, h: 7, y: 41, segs: 9 }
        ];

  const totalH = variant === 0 ? 38 : 48;
  for (const tier of tiers) {
    const g = new THREE.CylinderGeometry(tier.rTop, tier.rBot, tier.h, tier.segs, 1);
    g.translate(0, tier.y + tier.h * 0.5, 0);
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const warp = 0.84 + 0.24 * Math.sin(ang * 3 + variant * 1.7) + 0.12 * Math.cos(ang * 5 - 0.8);
      pos.setX(i, vx * warp);
      pos.setZ(i, vz * warp);
      if (uv) uv.setY(i, clamp(vy / totalH, 0, 1));
    }
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(THREE, parts);
}

function buildMountainRangeMesh(THREE, opts) {
  const { width, depth, peaks, baseColor, midColor, topColor, seed, texture = null, bumpMap = null } = opts;
  const segX = 44;
  const segZ = 22;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(baseColor);
  const cMid = new THREE.Color(midColor);
  const cTop = new THREE.Color(topColor);
  const tmp = new THREE.Color();

  let maxH = 1;
  const heights = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / (width * 0.5);
    const nz = z / (depth * 0.5);
    const edgeMask = clamp(1 - nx * nx, 0, 1) * clamp(1 - nz * nz, 0, 1);
    let h = 0;
    for (const p of peaks) {
      const dx = (x - p.x) / p.rx;
      const dz = (z - p.z) / p.rz;
      const d2 = dx * dx + dz * dz;
      const ridge = Math.exp(-d2 * 1.45) * p.h;
      h = Math.max(h, ridge);
    }
    const detail = ridgedNoise2D(x * 0.014 + seed, z * 0.014 - seed) * 28 + fbm2D(x * 0.032, z * 0.032, 3) * 14;
    h = Math.max(0, (h + detail * Math.min(1, h / 32)) * smoothstep(0, 0.24, edgeMask));
    heights[i] = h;
    if (h > maxH) maxH = h;
    pos.setY(i, h - 3);
  }

  for (let i = 0; i < pos.count; i++) {
    const frac = clamp(heights[i] / maxH, 0, 1);
    if (frac < 0.55) {
      tmp.copy(cBase).lerp(cMid, frac / 0.55);
    } else {
      tmp.copy(cMid).lerp(cTop, (frac - 0.55) / 0.45);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: texture || null,
    bumpMap: bumpMap || null,
    bumpScale: bumpMap ? 1.4 : 0,
    roughness: 0.92,
    metalness: 0.02
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// ============================================================================
// HIGHWAY EXITS, SWEEPING OFF-RAMPS, STATION PADS & ARCHITECTURAL LANDMARKS
// ============================================================================

function orientOnRoad(obj, frame, lateralOffset, yOffset = 0, yawExtra = 0) {
  obj.position.copy(frame.pos);
  obj.position.addScaledVector(frame.right, lateralOffset);
  obj.position.y += yOffset;
  const heading = Math.atan2(frame.tangent.x, frame.tangent.z);
  obj.rotation.y = heading + yawExtra;
}

function buildOverheadHighwayGantry(THREE, signTex, spanWidth = 22, clearanceY = 9.2) {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: '#9ca5ac', metalness: 0.58, roughness: 0.38 });

  const poleGeo = new THREE.CylinderGeometry(0.32, 0.38, clearanceY + 2.4, 8);
  const leftPole = new THREE.Mesh(poleGeo, steelMat);
  leftPole.position.set(-spanWidth * 0.5, (clearanceY + 2.4) * 0.5, 0);
  const rightPole = leftPole.clone();
  rightPole.position.x = spanWidth * 0.5;
  g.add(leftPole, rightPole);

  const beam = new THREE.Mesh(new THREE.BoxGeometry(spanWidth + 1.0, 0.45, 0.42), steelMat);
  beam.position.set(0, clearanceY + 1.6, 0);
  const beam2 = beam.clone();
  beam2.position.y = clearanceY + 0.35;
  g.add(beam, beam2);

  // Strict >= 0.07 clearance between beams, backing boxes, and sign planes (ZERO Z-fighting!)
  const signBackMat = new THREE.MeshStandardMaterial({ color: '#2b3438', roughness: 0.6, metalness: 0.3 });
  const signBackFront = new THREE.Mesh(new THREE.BoxGeometry(12.6, 3.8, 0.22), signBackMat);
  signBackFront.position.set(0, clearanceY + 1.0, -0.44);
  const signBackRear = new THREE.Mesh(new THREE.BoxGeometry(12.6, 3.8, 0.22), signBackMat);
  signBackRear.position.set(0, clearanceY + 1.0, 0.44);
  g.add(signBackFront, signBackRear);

  const signFaceMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.4,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: signTex,
    emissiveIntensity: 0.16
  });
  const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(12.3, 3.55), signFaceMat);
  frontFace.position.set(0, clearanceY + 1.0, -0.62);
  frontFace.rotation.y = Math.PI;
  const backFace = new THREE.Mesh(new THREE.PlaneGeometry(12.3, 3.55), signFaceMat);
  backFace.position.set(0, clearanceY + 1.0, 0.62);
  g.add(frontFace, backFace);

  return g;
}

/**
 * Clean, wide, dead-flat paved stationPad + real sweeping curved asphalt off-ramp & on-ramp
 * + authentic Caltrans/ADOT green exit gore sign!
 * ZERO placeholder buildings/canopies on the pad — left 100% clear for @walkable-interiors-pro!
 * Local frame (positioned at pad world center with rotation.y = pad.heading):
 *   local +X = toward highway (+32 is highway-facing pad edge; highway edge is at +40)
 *   local -X = away from highway (-32 is far back edge of pad)
 *   local Z  = along highway (-37..+37)
 *   local Y  = 0.0 is the EXACT top concrete surface of the flat station pad!
 */
function buildStationExitPad(THREE, cfg, padTextures, rampMat, emissiveMats) {
  const g = new THREE.Group();
  const halfW = STATION_PAD_WIDTH * 0.5;   // 32
  const halfL = STATION_PAD_LENGTH * 0.5;  // 37
  const hwyEdgeX = halfW + STATION_GORE_WIDTH; // +40 (highway edge)

  // 1. Dead-flat 64m x 74m concrete/asphalt station pad (top face at exact local y = 0.00!)
  const padMat = new THREE.MeshStandardMaterial({
    map: padTextures.map,
    bumpMap: padTextures.bumpMap,
    bumpScale: 0.05,
    roughness: 0.84,
    metalness: 0.04
  });
  const padSlab = new THREE.Mesh(new THREE.BoxGeometry(STATION_PAD_WIDTH, 0.72, STATION_PAD_LENGTH), padMat);
  padSlab.position.set(0, -0.36, 0);
  padSlab.receiveShadow = true;
  g.add(padSlab);

  // Clean front apron connector bridging highway frontage (local X: +32..+39.8) so free-roam turns never hit a gap
  const frontApron = new THREE.Mesh(
    new THREE.BoxGeometry(STATION_GORE_WIDTH - 0.1, 0.4, 24.0),
    new THREE.MeshStandardMaterial({ color: '#646669', roughness: 0.88 })
  );
  frontApron.position.set(halfW + STATION_GORE_WIDTH * 0.5 - 0.05, -0.205, 0);
  frontApron.receiveShadow = true;
  g.add(frontApron);

  // Subtle decorative concrete perimeter curbs on far back & outer side wings (leaving ramps & frontage open!)
  const curbMat = new THREE.MeshStandardMaterial({ color: '#d8d4cc', roughness: 0.82 });
  const backCurb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.2, STATION_PAD_LENGTH), curbMat);
  backCurb.position.set(-halfW - 0.28, 0.08, 0);
  const sideCurbA = new THREE.Mesh(new THREE.BoxGeometry(STATION_PAD_WIDTH - 22, 0.2, 0.55), curbMat);
  sideCurbA.position.set(-11, 0.08, -halfL - 0.28);
  const sideCurbB = sideCurbA.clone();
  sideCurbB.position.z = halfL + 0.28;
  g.add(backCurb, sideCurbA, sideCurbB);

  // 2. Real Sweeping Curved Asphalt Off-Ramp (entry from highway) & On-Ramp (merge back onto highway)!
  // Built as smooth curved road ribbons in pad-local coords (strict y = +0.015 on gore, flush at highway edge!)
  function makeSweepingRampRibbon(isEntry) {
    const segs = 16;
    const rampW = 8.4;
    const halfRW = rampW * 0.5;
    const zSign = isEntry ? -1 : 1;
    const zOuter = zSign * (halfL + 42); // connects smoothly into highway 42m ahead/behind pad!
    const zInner = zSign * (halfL + 0.05); // butts cleanly flush against concrete pad edge (zero overlap!)
    const xStart = hwyEdgeX - halfRW - 0.08; // highway-side edge sits cleanly at s = 7.08 (zero Z-fighting!)
    const xEnd = halfW - 10.5;           // sweeps smoothly onto front fuel canopy entry lane (local X = +21.5)

    const posArr = new Float32Array((segs + 1) * 2 * 3);
    const uvArr = new Float32Array((segs + 1) * 2 * 2);
    const idxArr = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const z = lerp(zOuter, zInner, t);
      const x = lerp(xStart, xEnd, smoothstep(0, 1, t));
      const y = lerp(-0.02, 0.0, smoothstep(0, 0.85, t));

      // Compute ribbon tangent in XZ so ramp width stays perpendicular to curve!
      const tNext = Math.min(1, t + 0.02);
      const tPrev = Math.max(0, t - 0.02);
      const dz = lerp(zOuter, zInner, tNext) - lerp(zOuter, zInner, tPrev);
      const dx = lerp(xStart, xEnd, smoothstep(0, 1, tNext)) - lerp(xStart, xEnd, smoothstep(0, 1, tPrev));
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;

      const lx = x - nx * halfRW;
      const lz = z - nz * halfRW;
      const rx = x + nx * halfRW;
      const rz = z + nz * halfRW;

      const base = i * 2;
      posArr[base * 3] = lx;
      posArr[base * 3 + 1] = y;
      posArr[base * 3 + 2] = lz;
      posArr[(base + 1) * 3] = rx;
      posArr[(base + 1) * 3 + 1] = y;
      posArr[(base + 1) * 3 + 2] = rz;

      uvArr[base * 2] = 0;
      uvArr[base * 2 + 1] = t;
      uvArr[(base + 1) * 2] = 1;
      uvArr[(base + 1) * 2 + 1] = t;
    }

    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = c + 1;
      if (isEntry) {
        idxArr.push(a, c, b, b, c, d);
      } else {
        idxArr.push(a, b, c, b, d, c);
      }
    }

    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    rGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    rGeo.setIndex(idxArr);
    rGeo.computeVertexNormals();
    const rMesh = new THREE.Mesh(rGeo, rampMat);
    rMesh.receiveShadow = true;
    return rMesh;
  }

  g.add(makeSweepingRampRibbon(true), makeSweepingRampRibbon(false));

  // 3. Authentic Caltrans / ADOT Green Exit Gore Sign in the off-ramp triangle!
  if (cfg.goreCode) {
    const goreTex = createSignTexture(THREE, {
      width: 256,
      height: 192,
      bg: '#0f6040',
      borderColor: '#f6f3ea',
      borderWidth: 10,
      lines: [
        { text: 'EXIT', y: 0.25, color: '#faf6ee', font: '900 36px "Space Grotesk", sans-serif' },
        { text: cfg.goreCode, y: 0.58, color: '#ffffff', font: '900 58px "Space Grotesk", sans-serif' },
        { text: '↗', y: 0.84, color: '#f6f3ea', font: '900 44px "Space Grotesk", sans-serif' }
      ]
    });
    const goreMat = new THREE.MeshStandardMaterial({
      map: goreTex,
      roughness: 0.38,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: goreTex,
      emissiveIntensity: 0.2
    });
    emissiveMats.push({ mat: goreMat, day: 0.16, night: 0.78 });

    const gx = hwyEdgeX - 4.2;
    const gz = -(halfL + 13);
    const postMat = new THREE.MeshStandardMaterial({ color: '#8a9198', metalness: 0.5, roughness: 0.45 });
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 6), postMat);
    p1.position.set(gx - 0.9, 1.8, gz);
    const p2 = p1.clone();
    p2.position.x = gx + 0.9;
    const gBack = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.3, 0.18),
      new THREE.MeshStandardMaterial({ color: '#2b3236', roughness: 0.6 })
    );
    gBack.position.set(gx, 3.3, gz);
    const gFace = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 2.15), goreMat);
    gFace.position.set(gx, 3.3, gz - 0.16); // +0.07 clearance beyond ±0.09!
    gFace.rotation.y = Math.PI;
    g.add(p1, p2, gBack, gFace);
  }

  return g;
}

function buildArizonaWelcomeArch(THREE, emissiveMats) {
  const g = new THREE.Group();
  const copperMat = new THREE.MeshStandardMaterial({ color: '#b55635', roughness: 0.44, metalness: 0.52 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#c48155', roughness: 0.88 });

  const span = 21.5;
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.2, 2.6), stoneMat);
    base.position.set(side * (span * 0.5), 2.6, 0);
    base.castShadow = true;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 8.6, 1.5), copperMat);
    pillar.position.set(side * (span * 0.5), 9.0, 0);
    pillar.castShadow = true;
    g.add(base, pillar);
  }

  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(span + 2.2, 1.15, 1.2), copperMat);
  topBeam.position.set(0, 13.4, 0);
  topBeam.castShadow = true;
  g.add(topBeam);

  const crestGeo = new THREE.CylinderGeometry(3.2, 3.2, 0.38, 16, 1, false, -Math.PI * 0.5, Math.PI);
  crestGeo.rotateX(-Math.PI * 0.5);
  const crest = new THREE.Mesh(
    crestGeo,
    new THREE.MeshStandardMaterial({
      color: '#e59a3c',
      emissive: new THREE.Color('#c96a24'),
      emissiveIntensity: 0.25,
      roughness: 0.42,
      metalness: 0.38
    })
  );
  crest.position.set(0, 14.05, 0);
  g.add(crest);

  const azTex = createSignTexture(THREE, {
    width: 768,
    height: 224,
    bg: '#1c3e52',
    headerBg: '#b84b2c',
    headerRatio: 0.32,
    borderColor: '#f3c368',
    borderWidth: 10,
    lines: [
      { text: 'WELCOME TO ARIZONA', y: 0.56, color: '#faf4e6', font: '900 58px "Space Grotesk", system-ui, sans-serif' },
      { text: 'THE GRAND CANYON STATE  ·  -$1.70+ FUEL TAX CLIFF AHEAD', y: 0.84, color: '#f5c76b', font: '700 22px "Inter", system-ui, sans-serif' },
      { text: '★  COLORADO RIVER STATE LINE  ★', y: 0.17, color: '#fde6b2', font: '800 24px "Space Grotesk", system-ui, sans-serif' }
    ]
  });

  const faceMat = new THREE.MeshStandardMaterial({
    map: azTex,
    roughness: 0.38,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: azTex,
    emissiveIntensity: 0.24
  });
  emissiveMats.push({ mat: faceMat, day: 0.2, night: 0.85 });

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(15.4, 4.2, 0.48),
    new THREE.MeshStandardMaterial({ color: '#4d2b22', roughness: 0.7 })
  );
  board.position.set(0, 10.35, 0);
  g.add(board);

  const front = new THREE.Mesh(new THREE.PlaneGeometry(14.9, 3.95), faceMat);
  front.position.set(0, 10.35, -0.32);
  front.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14.9, 3.95), faceMat);
  back.position.set(0, 10.35, 0.32);
  g.add(front, back);

  return g;
}

function buildWickenburgWesternTown(THREE, emissiveMats, getPointAtMile) {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4228', roughness: 0.88 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#472a18', roughness: 0.92 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#5c4b3c', roughness: 0.94 });
  const span = 21.0;

  // 1. Timber Ranch Welcome Arch cleanly oriented at Mi 351.2 (17m directly ahead of Mi 349.8 jump point!)
  const archGroup = new THREE.Group();
  for (const side of [-1, 1]) {
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 12.6, 8), woodMat);
    p1.position.set(side * (span * 0.5), 5.7, -0.8);
    p1.castShadow = true;
    const p2 = p1.clone();
    p2.position.z = 0.8;
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 2.2), darkWoodMat);
    brace.position.set(side * (span * 0.5), 10.4, 0);
    archGroup.add(p1, p2, brace);
  }

  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, span + 2.8, 8), woodMat);
  beam.rotation.z = Math.PI * 0.5;
  beam.position.set(0, 11.65, 0);
  archGroup.add(beam);

  const signTex = createSignTexture(THREE, {
    width: 768,
    height: 192,
    bg: '#4e2e1b',
    borderColor: '#e8b35e',
    borderWidth: 10,
    lines: [
      { text: 'HISTORIC WICKENBURG · US-60', y: 0.44, color: '#faf2de', font: '900 44px "Space Grotesk", system-ui, sans-serif' },
      { text: 'SONORAN SAGUARO SCENIC CORRIDOR  ·  COFFEE STOP ONLY', y: 0.77, color: '#f2bf6c', font: '700 22px "Inter", system-ui, sans-serif' }
    ]
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.52,
    emissive: new THREE.Color('#ffcf86'),
    emissiveMap: signTex,
    emissiveIntensity: 0.22
  });
  emissiveMats.push({ mat: signMat, day: 0.16, night: 0.78 });

  const plaque = new THREE.Mesh(new THREE.BoxGeometry(14.2, 3.3, 0.36), darkWoodMat);
  plaque.position.set(0, 9.2, 0);
  archGroup.add(plaque);

  const f = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.0), signMat);
  f.position.set(0, 9.2, -0.25);
  f.rotation.y = Math.PI;
  const b = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.0), signMat);
  b.position.set(0, 9.2, 0.25);
  archGroup.add(f, b);

  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#ffe099',
    emissive: new THREE.Color('#ffaa38'),
    emissiveIntensity: 0.9
  });
  emissiveMats.push({ mat: lanternMat, day: 0.45, night: 1.65 });
  for (const x of [-8.4, 8.4]) {
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), lanternMat);
    lantern.position.set(x, 8.4, 0);
    archGroup.add(lantern);
  }
  orientOnRoad(archGroup, getPointAtMile(351.2), 0, 0);
  g.add(archGroup);

  // 2. 8 Road-Conforming Historic Brick & Adobe Western Storefronts (Mi 350.5 -> Mi 355.0, flush on grade!)
  const brickTex = createUrbanFacadeTexture(THREE, {
    wallColor: '#a64d36',
    trimColor: '#5c3322',
    frameColor: '#3a2418',
    awningColor: '#7a3322',
    rows: 1,
    cols: 4,
    storefront: true,
    style: 'brick',
    seed: 349
  });
  const adobeTex = createUrbanFacadeTexture(THREE, {
    wallColor: '#d9a97c',
    trimColor: '#6d4329',
    frameColor: '#452b1c',
    awningColor: '#2c5c4a',
    rows: 1,
    cols: 4,
    storefront: true,
    style: 'stucco',
    seed: 350
  });
  const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.84 });
  const adobeMat = new THREE.MeshStandardMaterial({ map: adobeTex, roughness: 0.88 });

  const westernStores = [
    // Right side (+1 -> local +X faces highway)
    { mile: 350.5, side: 1, w: 11, h: 6.2, d: 14, mat: adobeMat, title: 'WICKENBURG COFFEE ROASTERS' },
    { mile: 352.0, side: 1, w: 11, h: 7.4, d: 15, mat: brickMat, title: 'VULTURE MINE MERCANTILE' },
    { mile: 353.5, side: 1, w: 11, h: 6.8, d: 14, mat: brickMat, title: 'FRONTIER ST SALOON' },
    { mile: 354.9, side: 1, w: 10.5, h: 5.9, d: 13, mat: adobeMat, title: 'GOLD RUSH BAKERY' },
    // Left side (-1 -> local -X faces highway)
    { mile: 350.3, side: -1, w: 10.5, h: 5.8, d: 13, mat: adobeMat, title: 'HASSAYAMPA SADDLERY' },
    { mile: 351.8, side: -1, w: 11, h: 6.8, d: 15, mat: brickMat, title: 'DESERT CABALLEROS GALLERY' },
    { mile: 353.3, side: -1, w: 11, h: 7.2, d: 14, mat: adobeMat, title: 'OLD WEST GENERAL STORE' },
    { mile: 354.7, side: -1, w: 10.5, h: 6.0, d: 13, mat: brickMat, title: 'SONORAN OUTFITTERS' }
  ];

  for (const st of westernStores) {
    const sg = new THREE.Group();
    const faceSign = st.side > 0 ? 1 : -1;

    // Grounded foundation plinth extending -1.2m into terrain so zero floating corners ever!
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(st.w + 3.6, 1.35, st.d + 0.4), plinthMat);
    plinth.position.set(faceSign * 1.6, -0.66, 0);
    sg.add(plinth);

    const bldg = new THREE.Mesh(new THREE.BoxGeometry(st.w, st.h, st.d), st.mat);
    bldg.position.set(0, st.h * 0.5, 0);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    sg.add(bldg);

    const falseFront = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, st.d * 0.76), darkWoodMat);
    falseFront.position.set(faceSign * (st.w * 0.5 - 0.35), st.h + 0.75, 0);
    sg.add(falseFront);

    const porchX = faceSign * (st.w * 0.5 + 1.8);
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.24, st.d + 0.2), darkWoodMat);
    porchRoof.position.set(porchX, 3.55, 0);
    porchRoof.rotation.z = faceSign * -0.14;
    sg.add(porchRoof);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.26, st.d + 0.2), woodMat);
    deck.position.set(porchX, 0.13, 0);
    sg.add(deck);

    for (const pz of [-st.d * 0.42, 0, st.d * 0.42]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.4, 0.22), darkWoodMat);
      post.position.set(faceSign * (st.w * 0.5 + 3.2), 1.75, pz);
      sg.add(post);
    }

    const wSignTex = createSignTexture(THREE, {
      width: 512,
      height: 96,
      bg: '#422514',
      borderColor: '#e6b15a',
      borderWidth: 6,
      lines: [{ text: st.title, y: 0.52, color: '#fbf2df', font: '800 28px "Space Grotesk", sans-serif' }]
    });
    const wSign = new THREE.Mesh(
      new THREE.PlaneGeometry(st.d * 0.72, 1.2),
      new THREE.MeshStandardMaterial({ map: wSignTex, roughness: 0.5 })
    );
    wSign.position.set(faceSign * (st.w * 0.5 + 0.12), st.h + 0.65, 0);
    wSign.rotation.y = faceSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    sg.add(wSign);

    orientOnRoad(sg, getPointAtMile(st.mile), st.side * 19.6, -0.14);
    g.add(sg);
  }

  return g;
}

function buildClosedDetourBarricade(THREE, title, subtitle, flashingMats) {
  const g = new THREE.Group();

  const spur = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.14, 10.0),
    new THREE.MeshStandardMaterial({ color: '#56504b', roughness: 0.92 })
  );
  spur.position.set(-14.4, -0.02, 0);
  spur.receiveShadow = true;
  g.add(spur);

  const stripeTex = createSignTexture(THREE, {
    width: 256,
    height: 64,
    bg: '#f8f5ee',
    stripes: true,
    stripeColor: '#d43026',
    border: false
  });
  const barMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.5 });
  const legMat = new THREE.MeshStandardMaterial({ color: '#45484d', roughness: 0.6 });
  const flashMat = new THREE.MeshStandardMaterial({
    color: '#ff9b19',
    emissive: new THREE.Color('#ff8000'),
    emissiveIntensity: 1.5
  });
  flashingMats.push(flashMat);

  for (let i = -1; i <= 1; i++) {
    const bg = new THREE.Group();
    bg.position.set(-5.4, 0.05, i * 3.2);
    bg.rotation.y = Math.PI * 0.5 + i * 0.12;
    const plank1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 0.14), barMat);
    plank1.position.y = 1.45;
    const plank2 = plank1.clone();
    plank2.position.y = 0.85;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.75, 0.14), legMat);
    legL.position.set(-1.05, 0.88, 0);
    const legR = legL.clone();
    legR.position.x = 1.05;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), flashMat);
    beacon.position.set(0, 1.82, 0);
    bg.add(plank1, plank2, legL, legR, beacon);
    g.add(bg);
  }

  const boardTex = createSignTexture(THREE, {
    width: 512,
    height: 256,
    bg: '#faf5eb',
    headerBg: '#cc2424',
    headerRatio: 0.36,
    borderColor: '#cc2424',
    borderWidth: 12,
    lines: [
      { text: 'ROAD CLOSED', y: 0.19, color: '#ffffff', font: '900 46px "Space Grotesk", system-ui, sans-serif' },
      { text: title, y: 0.58, color: '#1e1a16', font: '900 36px "Space Grotesk", system-ui, sans-serif' },
      { text: subtitle, y: 0.82, color: '#b91c1c', font: '700 24px "Inter", system-ui, sans-serif' }
    ]
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: boardTex,
    roughness: 0.4,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: boardTex,
    emissiveIntensity: 0.25
  });
  const signPosts = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.4, 0.24), legMat);
  signPosts.position.set(-3.2, 2.7, -5.6);
  const signPosts2 = signPosts.clone();
  signPosts2.position.x = -7.4;
  const board = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.8, 0.24), new THREE.MeshStandardMaterial({ color: '#333' }));
  board.position.set(-5.3, 4.6, -5.6);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 3.6), signMat);
  face.position.set(-5.3, 4.6, -5.79);
  face.rotation.y = Math.PI;
  g.add(signPosts, signPosts2, board, face);

  return g;
}

function buildRoadsideBillboard(THREE, cfg, emissiveMats) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: '#4d5056', metalness: 0.4, roughness: 0.55 });
  const w = cfg.boardW || 9.2;
  const h = cfg.boardH || 4.4;
  const yCenter = cfg.yCenter || 5.4;

  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, yCenter, 7), postMat);
  p1.position.set(-w * 0.32, yCenter * 0.5, 0);
  const p2 = p1.clone();
  p2.position.x = w * 0.32;
  g.add(p1, p2);

  const tex = createSignTexture(THREE, cfg);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.38,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: tex,
    emissiveIntensity: 0.28
  });
  if (emissiveMats) emissiveMats.push({ mat, day: 0.22, night: 0.85 });

  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, 0.28),
    new THREE.MeshStandardMaterial({ color: '#2b2d32', roughness: 0.6 })
  );
  backing.position.set(0, yCenter, 0);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.16, h - 0.16), mat);
  front.position.set(0, yCenter, -0.21);
  front.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.16, h - 0.16), mat);
  back.position.set(0, yCenter, 0.21);
  g.add(backing, front, back);

  return g;
}

// ============================================================================
// MAIN EXPORT: createDesertWorld(THREE)
// ============================================================================

export function createDesertWorld(THREE) {
  const group = new THREE.Group();
  group.name = 'SouthwestDesertWorld';

  const UP = new THREE.Vector3(0, 1, 0);

  // --------------------------------------------------------------------------
  // 1. CONTINUOUS 406.2-MILE HIGHWAY SPLINE (~4840 world units)
  //    Level grades at all 5 station exits, real sweeping US-60 Brenda fork & Wickenburg S-curves,
  //    monotonic entry into phoenixHubOrigin (4720, 14.0, -90) with ZERO CatmullRom undershoot!
  // --------------------------------------------------------------------------
  const controlPts = [
    new THREE.Vector3(0, 7.0, 0),          // Studio City Launch (Mi 0 — Ventura Blvd / US-101)
    new THREE.Vector3(90, 7.0, 4),         // Burbank / I-5 Exit 146B Costco #677 level zone (Mi 7.5)
    new THREE.Vector3(185, 7.0, 10),       // Burbank exit ramp level runout
    new THREE.Vector3(340, 8.8, 25),       // Glendale / Pasadena SR-134 -> I-210 E
    new THREE.Vector3(510, 11.2, 48),      // San Gabriel Valley
    new THREE.Vector3(680, 14.5, 74),      // Ontario / Inland Empire
    new THREE.Vector3(850, 19.0, 100),     // Fontana / Redlands climb
    new THREE.Vector3(1020, 25.5, 122),    // Beaumont climb
    new THREE.Vector3(1190, 31.5, 138),    // Banning / San Gorgonio Pass summit
    new THREE.Vector3(1345, 20.0, 148),    // San Gorgonio Wind Farm descent
    new THREE.Vector3(1455, 11.0, 152),    // Palm Desert / Exit 131 level lead-in
    new THREE.Vector3(1560, 11.0, 152),    // Costco #441 Palm Desert level corridor (~Mi 128.8)
    new THREE.Vector3(1635, 10.2, 150),    // Indio / Exit 146 Dillon Rd lead-in
    new THREE.Vector3(1735, 10.2, 149),    // Love's #207 Coachella level corridor (~Mi 142.9)
    new THREE.Vector3(1870, 14.5, 142),    // Box Canyon Rd CLOSED junction (~Mi 158)
    new THREE.Vector3(2040, 22.0, 128),    // Chiriaco Summit plateau
    new THREE.Vector3(2210, 24.5, 114),    // Desert Center / Mojave
    new THREE.Vector3(2380, 22.5, 100),    // Chuckwalla Valley
    new THREE.Vector3(2545, 18.5, 90),     // Mesa Verde descent
    new THREE.Vector3(2705, 13.5, 84),     // Blythe / Colorado River approach
    new THREE.Vector3(2850, 12.0, 82),     // Colorado River Bridge (~Mi 240.6)
    new THREE.Vector3(2955, 14.5, 80),     // AZ State Line / Dome Rock -> Exit 17 level lead-in
    new THREE.Vector3(3085, 14.5, 76),     // Quartzsite Exit 17 Love's #286 & Pilot level corridor (~Mi 257.2)
    new THREE.Vector3(3225, 18.2, 66),     // Exit 31 Brenda — sweeping US-60 NE fork (~Mi 271.5)!
    new THREE.Vector3(3390, 23.0, 26),     // Salome / Harcuvar Mtns US-60 sweep
    new THREE.Vector3(3560, 27.5, -24),    // Hope / Wenden Sonoran saguaro flats
    new THREE.Vector3(3725, 29.0, -76),    // Aguila / Vulture Peak red mesas
    new THREE.Vector3(3865, 26.2, -104),   // Wickenburg S-curve north apex
    new THREE.Vector3(3975, 23.5, -132),   // Wickenburg S-curve canyon bend
    new THREE.Vector3(4085, 21.2, -118),   // Historic Wickenburg town strip (~Mi 349.8)
    new THREE.Vector3(4230, 17.6, -106),   // Surprise / US-60 -> Loop 303 valley entry
    new THREE.Vector3(4360, 14.8, -94),    // West Valley I-10 E approach
    new THREE.Vector3(4470, 14.08, -90),   // Monotonic level flare into Phoenix (prevents CatmullRom dip!)
    new THREE.Vector3(4560, 14.0, -90),    // Straight +X Phoenix boulevard start
    new THREE.Vector3(4640, 14.0, -90),    // Straight +X Phoenix boulevard mid
    new THREE.Vector3(4720, 14.0, -90)     // phoenixHubOrigin (Mi 406.2, pure +X!)
  ];

  const spline = new THREE.CatmullRomCurve3(controlPts, false, 'catmullrom', 0.42);
  spline.arcLengthDivisions = 960;

  function getTFromMile(mile) {
    return clamp(mile / TOTAL_MILES, 0, 1);
  }

  function getMileFromT(t) {
    return clamp(t, 0, 1) * TOTAL_MILES;
  }

  function getFrameAtT(t) {
    const u = clamp(t, 0, 1);
    const pos = spline.getPointAt(u);
    const tangent = spline.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
    return { pos, tangent, right, t: u };
  }

  function getPointAtMile(mile) {
    return getFrameAtT(getTFromMile(mile));
  }

  const startFrame = getFrameAtT(0);
  const startFlatTan = new THREE.Vector3(startFrame.tangent.x, 0, startFrame.tangent.z).normalize();
  const startFlatRight = new THREE.Vector3().crossVectors(startFlatTan, UP).normalize();
  const totalLen = spline.getLength();

  const endFrame = getFrameAtT(1.0);
  const phoenixHubOrigin = controlPts[controlPts.length - 1].clone(); // Exact (4720, 14.0, -90)
  const phoenixEntryHeading = new THREE.Vector3(1, 0, 0); // Pure (+1, 0, 0)

  const borderT = getTFromMile(240.6);
  const borderFrame = getFrameAtT(borderT);

  // Fast spatial polyline LUT for O(log N) continuous getGroundY(x, z) & getSurfaceType(x, z)
  const lutPts = [];
  const leadSteps = 22;
  const leadStepLen = 8.0; // 176 units behind Mi 0.0
  for (let i = leadSteps; i >= 1; i--) {
    const back = i * leadStepLen;
    lutPts.push({
      x: startFrame.pos.x - startFlatTan.x * back,
      y: startFrame.pos.y,
      z: startFrame.pos.z - startFlatTan.z * back,
      tx: startFlatTan.x,
      tz: startFlatTan.z,
      rx: startFlatRight.x,
      rz: startFlatRight.z,
      u: 0,
      mile: 0
    });
  }
  const lutSplineCount = 680;
  for (let i = 0; i <= lutSplineCount; i++) {
    const u = i / lutSplineCount;
    const f = getFrameAtT(u);
    const hLen = Math.hypot(f.tangent.x, f.tangent.z) || 1;
    lutPts.push({
      x: f.pos.x,
      y: f.pos.y,
      z: f.pos.z,
      tx: f.tangent.x / hLen,
      tz: f.tangent.z / hLen,
      rx: f.right.x,
      rz: f.right.z,
      u,
      mile: u * TOTAL_MILES
    });
  }

  function projectToCorridor(wx, wz) {
    let lo = 0;
    let hi = lutPts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (lutPts[mid].x < wx) lo = mid + 1;
      else hi = mid;
    }
    const iStart = Math.max(0, lo - 30);
    const iEnd = Math.min(lutPts.length - 2, lo + 30);

    let bestD2 = Infinity;
    let bestU = 0;
    let bestMile = 0;
    let bestRoadY = startFrame.pos.y;
    let bestS = 0;

    for (let i = iStart; i <= iEnd; i++) {
      const p0 = lutPts[i];
      const p1 = lutPts[i + 1];
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const len2 = dx * dx + dz * dz || 1e-6;
      const alpha = clamp(((wx - p0.x) * dx + (wz - p0.z) * dz) / len2, 0, 1);
      const cx = p0.x + dx * alpha;
      const cz = p0.z + dz * alpha;
      const ox = wx - cx;
      const oz = wz - cz;
      const d2 = ox * ox + oz * oz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestU = p0.u + (p1.u - p0.u) * alpha;
        bestMile = p0.mile + (p1.mile - p0.mile) * alpha;
        bestRoadY = p0.y + (p1.y - p0.y) * alpha;
        const rx = p0.rx + (p1.rx - p0.rx) * alpha;
        const rz = p0.rz + (p1.rz - p0.rz) * alpha;
        const rLen = Math.hypot(rx, rz) || 1;
        bestS = (ox * rx + oz * rz) / rLen;
      }
    }

    return { u: bestU, mile: bestMile, roadY: bestRoadY, s: bestS, dist: Math.sqrt(bestD2) };
  }

  function getPhoenixCampusDist(wx, wz) {
    const qx = Math.max(Math.abs(wx - phoenixHubOrigin.x) - PHOENIX_CAMPUS_HALF, 0);
    const qz = Math.max(Math.abs(wz - phoenixHubOrigin.z) - PHOENIX_CAMPUS_HALF, 0);
    return Math.hypot(qx, qz);
  }

  // Terrain grading zones covering all 5 station pads + sweeping off/on-ramps + barricaded exits + Wickenburg!
  const flatPads = [
    { t: getTFromMile(7.5), halfT: 0.017, side: 1, maxS: 86 },     // Costco #677 Burbank + Exit 146B ramps
    { t: getTFromMile(106.0), halfT: 0.007, side: 1, maxS: 44 },   // Whitewater Rest Area CLOSED spur
    { t: getTFromMile(128.8), halfT: 0.017, side: 1, maxS: 86 },   // Costco #441 Palm Desert + Exit 131 ramps
    { t: getTFromMile(142.9), halfT: 0.017, side: 1, maxS: 86 },   // Love's #207 Coachella + Exit 146 ramps
    { t: getTFromMile(158.0), halfT: 0.007, side: 1, maxS: 44 },   // Box Canyon Rd CLOSED spur
    { t: getTFromMile(257.2), halfT: 0.018, side: 1, maxS: 86 },   // Love's #286 Quartzsite + Exit 17 ramps
    { t: getTFromMile(257.2), halfT: 0.018, side: -1, maxS: 86 },  // Pilot #328 [E15] across Exit 17
    { t: getTFromMile(271.5), halfT: 0.012, side: 1, maxS: 54 },   // Exit 31 Brenda I-10 Escape Hatch fork
    { t: getTFromMile(352.2), halfT: 0.018, side: 0, maxS: 48 }    // Historic Wickenburg brick main street both sides
  ];

  // Oriented flat paved station pad + sweeping ramp lookup zones for exact getGroundY & getSurfaceType
  const drivableLotZones = [];

  function evaluateTerrainHeight(wx, wz, u, roadY, s) {
    const absS = Math.abs(s);
    const campusDist = getPhoenixCampusDist(wx, wz);
    const hubFlatten = 1 - smoothstep(8, 84, campusDist);

    const mile = u * TOTAL_MILES;
    const riverDist = Math.abs(mile - 240.6);
    const riverChannel = 1 - smoothstep(1.2, 3.6, riverDist);
    const riverValley = 1 - smoothstep(3.0, 9.5, riverDist);

    // Carve Colorado River channel cleanly under bridge deck (water sits at y = 0.0)
    if (riverChannel > 0.001) {
      const riverBedY = -2.4 + Math.min(absS * 0.008, 1.5);
      const roadFloorY = roadY - 0.18;
      const baseUnder = lerp(roadFloorY, riverBedY, riverChannel);
      if (absS <= 10.5) {
        return Math.min(lerp(baseUnder, phoenixHubOrigin.y - 0.06, hubFlatten), roadY - 0.08);
      }
    }

    // Highway corridor clearance: mathematically GUARANTEES terrain NEVER pokes through the asphalt!
    if (absS <= 9.2) {
      return Math.min(lerp(roadY - 0.18, phoenixHubOrigin.y - 0.06, hubFlatten), roadY - 0.08);
    }

    // Station pads, exit ramps & Wickenburg flat grading
    let padFlat = 0;
    for (const p of flatPads) {
      const sideMatch = p.side === 0 || (p.side > 0 ? s > 0 : s < 0);
      if (sideMatch && absS < p.maxS + 20) {
        const dtPad = Math.abs(u - p.t);
        if (dtPad < p.halfT * 2.0) {
          const longFade = 1 - smoothstep(p.halfT * 0.85, p.halfT * 2.0, dtPad);
          const latFade = 1 - smoothstep(p.maxS - 4, p.maxS + 20, absS);
          padFlat = Math.max(padFlat, longFade * latFade);
        }
      }
    }

    // Keep Studio City Ventura Blvd frontage corridor (Mi 0..5.8, |s| < 42) level for storefronts & sidewalks
    if (mile < 6.8 && absS < 44) {
      const scLong = 1 - smoothstep(5.0, 6.8, mile);
      const scLat = 1 - smoothstep(30, 44, absS);
      padFlat = Math.max(padFlat, scLong * scLat * 0.96);
    }

    // Smooth, C1-continuous, gently rolling off-road terrain (zero sudden vertical cliffs!)
    const shoulderBlend = smoothstep(9.2, 56, absS);
    const farRise = smoothstep(68, 295, absS);

    const n1 = fbm2D(wx * 0.005, wz * 0.005, 3);
    const n2 = ridgedNoise2D(wx * 0.01 + 13.7, wz * 0.01 - 9.2);
    let relief = 0;

    if (mile < 58) {
      // Studio City / Burbank / LA: Santa Monica Mtns south (s > 0) & Verdugo / San Gabriel Hills north (s < 0)
      const hillsideBoost = s < 0 ? 1.48 : 1.05;
      relief = (n1 * 20 + n2 * 34 * farRise) * hillsideBoost;
    } else if (mile < 122) {
      // Inland Empire -> San Gorgonio Pass: rolling golden foothills rising to alpine pass walls
      relief = n1 * 26 + n2 * 54 * farRise;
    } else if (mile < 190) {
      // Palm Desert / Coachella Valley: broad flat basin with desert ridges beyond
      const southBoost = s > 0 ? 1.08 : 0.85;
      relief = (n1 * 15 + n2 * 34 * farRise) * southBoost;
    } else if (mile < 270) {
      // Mojave -> Colorado River valley -> Quartzsite alluvial desert
      relief = (n1 * 20 + n2 * 38 * farRise) * (1 - riverValley * 0.72);
    } else if (mile < 372) {
      // Scenic US-60 Sonoran Desert: C1-smooth terraced red-rock washes (ZERO step jumps!)
      const stepN = smoothTerrace(n1, 4.5);
      relief = lerp(n1, stepN, 0.36) * 24 + n2 * 46 * farRise;
    } else {
      // Phoenix Valley approach: broad open desert basin smoothly approaching plateau
      relief = (n1 * 12 + n2 * 22 * farRise) * (1 - smoothstep(374, 396, mile) * 0.72);
    }

    const swale = Math.sin(clamp((absS - 9.2) / 8.0, 0, 1) * Math.PI) * -0.26 * (1 - padFlat);
    let h = roadY - 0.18 + swale + relief * shoulderBlend;

    if (riverChannel > 0.001) {
      h = lerp(h, -2.5, riverChannel);
    }

    h = lerp(h, roadY - 0.16, padFlat);
    h = lerp(h, phoenixHubOrigin.y - 0.06, hubFlatten);

    return h;
  }

  // --------------------------------------------------------------------------
  // BIOME VERTEX COLOR PALETTE — REAL GREEN-OLIVE SOCAL IN LA, ZERO DESERT SAND!
  // --------------------------------------------------------------------------
  const tmpColor = new THREE.Color();
  const cLaLawn = new THREE.Color('#4f6d3c');
  const cLaChaparral = new THREE.Color('#566a42');
  const cLaChapLight = new THREE.Color('#6e7d52');
  const cLaUrbanCurb = new THREE.Color('#64764c');
  const cIeGolden = new THREE.Color('#b69e66');
  const cPassRock = new THREE.Color('#8a7262');
  const cCoachella = new THREE.Color('#d9bc8e');
  const cMojaveOchre = new THREE.Color('#c88e56');
  const cRiverGreen = new THREE.Color('#4b7b48');
  const cSonoranEarth = new THREE.Color('#c77544');
  const cSonoranRed = new THREE.Color('#b25233');
  const cSonoranGold = new THREE.Color('#de9f60');
  const cPhoenixSand = new THREE.Color('#ceb18c');
  const cShadowPlum = new THREE.Color('#684a54');

  function evaluateTerrainColor(outColor, wx, wz, u, h, roadY, s) {
    const mile = u * TOTAL_MILES;
    const n = fbm2D(wx * 0.014 + 3.1, wz * 0.014 - 5.4, 2);
    const n2 = fbm2D(wx * 0.035 - 1.7, wz * 0.035 + 2.3, 2);

    if (mile < 55) {
      outColor.copy(cLaChaparral).lerp(cLaChapLight, clamp(n * 1.25, 0, 1));
      const valleyFloor = 1 - smoothstep(2, 18, h - roadY);
      outColor.lerp(cLaLawn, valleyFloor * (0.35 + n2 * 0.3));
      const ieFade = smoothstep(42, 55, mile);
      outColor.lerp(cIeGolden, ieFade * 0.45);
    } else if (mile < 125) {
      const tGold = smoothstep(55, 85, mile);
      const tSand = smoothstep(95, 125, mile);
      outColor.copy(cLaChapLight).lerp(cIeGolden, tGold);
      outColor.lerp(cCoachella, tSand);
      if (h > roadY + 12) outColor.lerp(cPassRock, smoothstep(12, 46, h - roadY) * 0.72);
    } else if (mile < 232) {
      const t = smoothstep(125, 225, mile);
      outColor.copy(cCoachella).lerp(cMojaveOchre, t);
      outColor.lerp(cSonoranGold, n * 0.22);
    } else if (mile < 270) {
      const riverNear = 1 - smoothstep(1.5, 8.2, Math.abs(mile - 240.6));
      outColor.copy(cMojaveOchre).lerp(cSonoranEarth, smoothstep(240, 270, mile));
      if (riverNear > 0.01) {
        outColor.lerp(cRiverGreen, riverNear * smoothstep(-1.5, 5.5, h) * 0.74);
      }
    } else if (mile < 372) {
      outColor.copy(cSonoranEarth).lerp(cSonoranGold, smoothstep(0.35, 0.78, n) * 0.5);
      const ridgeFactor = smoothstep(8, 34, h - roadY);
      outColor.lerp(cSonoranRed, ridgeFactor * 0.76);
      if (h > roadY + 26) outColor.lerp(cShadowPlum, smoothstep(26, 60, h - roadY) * 0.42);
    } else {
      const t = smoothstep(372, 396, mile);
      outColor.copy(cSonoranEarth).lerp(cPhoenixSand, t);
    }

    const shoulderProx = 1 - smoothstep(8.5, 16.5, Math.abs(s));
    if (shoulderProx > 0.01) {
      if (mile < 55) outColor.lerp(cLaUrbanCurb, shoulderProx * 0.35);
      else if (mile >= 105) outColor.lerp(cCoachella, shoulderProx * 0.26);
    }

    return outColor;
  }

  // --------------------------------------------------------------------------
  // 2. ROAD-CONFORMING CONTINUOUS TERRAIN CORRIDOR MESH (1 Draw Call + PBR Bump!)
  // --------------------------------------------------------------------------
  const lateralOffsets = [
    -315, -230, -160, -105, -66, -40, -24, -14.0, -9.2, -6.5,
    0,
    6.5, 9.2, 14.0, 24, 40, 66, 105, 160, 230, 315
  ];
  const nLeadT = 12;
  const leadStepT = 14;
  const nLen = 400;
  const totalSlicesT = nLeadT + nLen;
  const nCross = lateralOffsets.length;
  const vertCount = (totalSlicesT + 1) * nCross;
  const tPos = new Float32Array(vertCount * 3);
  const tUv = new Float32Array(vertCount * 2);
  const tCol = new Float32Array(vertCount * 3);
  const tIdx = [];

  for (let si = 0; si <= totalSlicesT; si++) {
    let frame;
    let u;
    let vCoord;
    if (si < nLeadT) {
      const distBack = (nLeadT - si) * leadStepT;
      frame = {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, -distBack),
        right: startFlatRight
      };
      u = 0;
      vCoord = -distBack / totalLen;
    } else {
      u = (si - nLeadT) / nLen;
      frame = getFrameAtT(u);
      vCoord = u;
    }

    for (let j = 0; j < nCross; j++) {
      const s = lateralOffsets[j];
      const wx = frame.pos.x + frame.right.x * s;
      const wz = frame.pos.z + frame.right.z * s;
      const wy = evaluateTerrainHeight(wx, wz, u, frame.pos.y, s);

      const idx = si * nCross + j;
      tPos[idx * 3] = wx;
      tPos[idx * 3 + 1] = wy;
      tPos[idx * 3 + 2] = wz;

      tUv[idx * 2] = (s + 315) / 630;
      tUv[idx * 2 + 1] = vCoord;

      evaluateTerrainColor(tmpColor, wx, wz, u, wy, frame.pos.y, s);
      tCol[idx * 3] = tmpColor.r;
      tCol[idx * 3 + 1] = tmpColor.g;
      tCol[idx * 3 + 2] = tmpColor.b;
    }
  }

  for (let i = 0; i < totalSlicesT; i++) {
    for (let j = 0; j < nCross - 1; j++) {
      const a = i * nCross + j;
      const b = a + 1;
      const c = a + nCross;
      const d = c + 1;
      tIdx.push(a, b, c);
      tIdx.push(b, d, c);
    }
  }

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  terrainGeo.setIndex(tIdx);
  terrainGeo.computeVertexNormals();

  const terrainTextures = createTerrainTextures(THREE);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: terrainTextures.map,
    bumpMap: terrainTextures.bumpMap,
    bumpScale: 0.28,
    roughness: 0.92,
    metalness: 0.02
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'DesertTerrainCorridor';
  group.add(terrainMesh);

  // Biome-blended Horizon Basin Floor (SoCal olive-green in LA -> desert sand east)
  const basinGeo = new THREE.PlaneGeometry(7800, 3600, 24, 4);
  basinGeo.rotateX(-Math.PI * 0.5);
  const bPos = basinGeo.getAttribute('position');
  const bCol = new Float32Array(bPos.count * 3);
  for (let i = 0; i < bPos.count; i++) {
    const wx = bPos.getX(i) + 2400;
    const tDesert = smoothstep(560, 1450, wx);
    tmpColor.copy(cLaChaparral).lerp(cMojaveOchre, tDesert);
    bCol[i * 3] = tmpColor.r;
    bCol[i * 3 + 1] = tmpColor.g;
    bCol[i * 3 + 2] = tmpColor.b;
  }
  basinGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
  const basinFloor = new THREE.Mesh(
    basinGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 })
  );
  basinFloor.position.set(2400, -4.8, 0);
  basinFloor.receiveShadow = true;
  group.add(basinFloor);

  // Spacious 420 x 420 Dead-Flat Phoenix Metro Campus Plateau centered at phoenixHubOrigin
  // Top surface sits at exact y = 13.94 (0.06 below y = 14.0 -> ZERO Z-fighting with @venues-pro!)
  const plateauTopHalf = 218;
  const plateauBotHalf = 286;
  const plateauH = 19.0;
  const plateauGeo = new THREE.CylinderGeometry(
    plateauTopHalf * Math.SQRT2,
    plateauBotHalf * Math.SQRT2,
    plateauH,
    4,
    1
  );
  plateauGeo.rotateY(Math.PI * 0.25);
  const plateauMat = new THREE.MeshStandardMaterial({
    color: '#d2b48e',
    map: terrainTextures.map,
    bumpMap: terrainTextures.bumpMap,
    bumpScale: 0.16,
    roughness: 0.9,
    metalness: 0.02
  });
  const plateauMesh = new THREE.Mesh(plateauGeo, plateauMat);
  plateauMesh.position.set(
    phoenixHubOrigin.x,
    phoenixHubOrigin.y - 0.06 - plateauH * 0.5,
    phoenixHubOrigin.z
  );
  plateauMesh.receiveShadow = true;
  plateauMesh.name = 'PhoenixHubPlateau';
  group.add(plateauMesh);

  // --------------------------------------------------------------------------
  // 3. CONTINUOUS PBR ASPHALT HIGHWAY RIBBON + EMBANKMENT SKIRTS
  // --------------------------------------------------------------------------
  const nLeadR = 16;
  const leadStepR = 9;
  const nRoad = 680;
  const totalSlicesR = nLeadR + nRoad;
  const halfRoad = ROAD_WIDTH * 0.5; // 7.0
  const rProfileS = [-halfRoad - 1.4, -halfRoad, halfRoad, halfRoad + 1.4];
  const rProfileY = [-0.36, 0.0, 0.0, -0.36];
  const rProfileU = [0.0, 0.03, 0.97, 1.0];

  const rVerts = (totalSlicesR + 1) * 4;
  const rPos = new Float32Array(rVerts * 3);
  const rUv = new Float32Array(rVerts * 2);
  const rIdx = [];

  for (let si = 0; si <= totalSlicesR; si++) {
    let frame;
    let vCoord;
    if (si < nLeadR) {
      const distBack = (nLeadR - si) * leadStepR;
      frame = {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, -distBack),
        right: startFlatRight
      };
      vCoord = -distBack / 22;
    } else {
      const u = (si - nLeadR) / nRoad;
      frame = getFrameAtT(u);
      vCoord = (u * totalLen) / 22;
    }
    for (let j = 0; j < 4; j++) {
      const idx = si * 4 + j;
      rPos[idx * 3] = frame.pos.x + frame.right.x * rProfileS[j];
      rPos[idx * 3 + 1] = frame.pos.y + rProfileY[j];
      rPos[idx * 3 + 2] = frame.pos.z + frame.right.z * rProfileS[j];
      rUv[idx * 2] = rProfileU[j];
      rUv[idx * 2 + 1] = vCoord;
    }
  }

  for (let i = 0; i < totalSlicesR; i++) {
    for (let j = 0; j < 3; j++) {
      const a = i * 4 + j;
      const b = a + 1;
      const c = a + 4;
      const d = c + 1;
      rIdx.push(a, b, c);
      rIdx.push(b, d, c);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2));
  roadGeo.setIndex(rIdx);
  roadGeo.computeVertexNormals();

  const asphaltTextures = createAsphaltTextures(THREE);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTextures.map,
    bumpMap: asphaltTextures.bumpMap,
    bumpScale: 0.06,
    roughnessMap: asphaltTextures.roughnessMap,
    roughness: 0.9,
    metalness: 0.05
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'HighwayAsphaltRibbon';
  group.add(roadMesh);

  // --------------------------------------------------------------------------
  // 4. COLORADO RIVER + ARCHITECTURAL STEEL & CONCRETE BRIDGE (Mi 240.6)
  // --------------------------------------------------------------------------
  const riverShader = createRiverWaterMaterial(THREE);
  const riverLen = 820;
  const riverWidth = 74;
  const riverGeo = new THREE.PlaneGeometry(riverWidth, riverLen, 16, 48);
  riverGeo.rotateX(-Math.PI * 0.5);
  const rvPos = riverGeo.getAttribute('position');
  for (let i = 0; i < rvPos.count; i++) {
    const z = rvPos.getZ(i);
    const bend = Math.sin(z * 0.011) * 26 + Math.cos(z * 0.005) * 14;
    rvPos.setX(i, rvPos.getX(i) + bend);
  }
  riverGeo.computeVertexNormals();
  const riverMesh = new THREE.Mesh(riverGeo, riverShader.material);
  riverMesh.position.set(borderFrame.pos.x, 0.0, borderFrame.pos.z);
  riverMesh.rotation.y = Math.atan2(borderFrame.right.x, borderFrame.right.z);
  riverMesh.name = 'ColoradoRiver';
  group.add(riverMesh);

  const concreteMat = new THREE.MeshStandardMaterial({ color: '#c8c2b7', roughness: 0.8 });
  const steelBlueMat = new THREE.MeshStandardMaterial({ color: '#456a7e', roughness: 0.4, metalness: 0.6 });
  const bridgeStartM = 238.4;
  const bridgeEndM = 242.8;
  const bridgeSegs = 14;
  const bridgeConcreteParts = [];
  const bridgeSteelParts = [];
  const segMat4 = new THREE.Matrix4();
  const segQuat = new THREE.Quaternion();
  const segScale = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < bridgeSegs; i++) {
    const mA = lerp(bridgeStartM, bridgeEndM, i / bridgeSegs);
    const mB = lerp(bridgeStartM, bridgeEndM, (i + 1) / bridgeSegs);
    const fA = getPointAtMile(mA);
    const fB = getPointAtMile(mB);
    const mid = fA.pos.clone().add(fB.pos).multiplyScalar(0.5);
    const segLen = fA.pos.distanceTo(fB.pos);
    const heading = Math.atan2(fB.pos.x - fA.pos.x, fB.pos.z - fA.pos.z);

    segQuat.setFromAxisAngle(UP, heading);
    segMat4.compose(mid, segQuat, segScale);

    const pushBridgePart = (list, geo) => {
      geo.applyMatrix4(segMat4);
      list.push(geo);
    };

    const deck = new THREE.BoxGeometry(ROAD_WIDTH + 2.0, 1.4, segLen + 0.35);
    deck.translate(0, -0.84, 0);
    pushBridgePart(bridgeConcreteParts, deck);

    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.58, 1.15, segLen + 0.2);
      rail.translate(side * (halfRoad + 0.65), 0.54, 0);
      pushBridgePart(bridgeConcreteParts, rail);

      const girder = new THREE.BoxGeometry(0.32, 0.34, segLen + 0.2);
      girder.translate(side * (halfRoad + 0.72), 1.68, 0);
      pushBridgePart(bridgeSteelParts, girder);

      const post = new THREE.BoxGeometry(0.28, 1.25, 0.28);
      post.translate(side * (halfRoad + 0.72), 1.12, 0);
      pushBridgePart(bridgeSteelParts, post);
    }

    if (i % 2 === 1 && i < bridgeSegs - 1) {
      for (const side of [-4.4, 4.4]) {
        const pier = new THREE.CylinderGeometry(0.88, 1.18, 14.5, 10);
        pier.translate(side, -8.3, 0);
        pushBridgePart(bridgeConcreteParts, pier);
      }
      const capBeam = new THREE.BoxGeometry(11.8, 1.15, 1.85);
      capBeam.translate(0, -1.85, 0);
      pushBridgePart(bridgeConcreteParts, capBeam);
    }
  }
  const bridgeConcreteMesh = new THREE.Mesh(mergeGeometries(THREE, bridgeConcreteParts), concreteMat);
  bridgeConcreteMesh.castShadow = true;
  bridgeConcreteMesh.receiveShadow = true;
  bridgeConcreteMesh.name = 'ColoradoRiverBridgeConcrete';
  const bridgeSteelMesh = new THREE.Mesh(mergeGeometries(THREE, bridgeSteelParts), steelBlueMat);
  bridgeSteelMesh.name = 'ColoradoRiverBridgeSteel';
  group.add(bridgeConcreteMesh, bridgeSteelMesh);

  // --------------------------------------------------------------------------
  // 5. STUDIO CITY / VENTURA BLVD URBAN CORRIDOR & CALTRANS SOUNDWALLS
  // --------------------------------------------------------------------------
  const emissiveMats = [];
  const flashingMats = [];

  const studioCityGroup = new THREE.Group();
  studioCityGroup.name = 'StudioCityCorridor';

  const medianLawnMat = new THREE.MeshStandardMaterial({ color: '#47723a', roughness: 0.9 });
  const medianCurbMat = new THREE.MeshStandardMaterial({ color: '#d8d4cc', roughness: 0.82 });
  const lawnParts = [];
  const curbParts = [];

  const scMat4 = new THREE.Matrix4();
  const scQuat = new THREE.Quaternion();
  const scScale = new THREE.Vector3(1, 1, 1);

  for (let d = -120; d <= 52; d += 18) {
    let f;
    if (d < 0) {
      f = {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, d),
        tangent: startFlatTan,
        right: startFlatRight
      };
    } else {
      f = getPointAtMile((d / totalLen) * TOTAL_MILES);
    }
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);

    for (const side of [-1, 1]) {
      // Stop right-side Ventura Blvd median/sidewalk cleanly before Exit 146B off-ramp & gore sign!
      if (side > 0 && d > 18) continue;
      const curbG = new THREE.BoxGeometry(0.45, 0.22, 17.6);
      curbG.translate(-side * (halfRoad + 1.25), 0.05, 0);
      curbG.applyMatrix4(scMat4);
      curbParts.push(curbG);

      const lawnG = new THREE.BoxGeometry(3.8, 0.14, 17.6);
      lawnG.translate(-side * (halfRoad + 3.4), 0.02, 0);
      lawnG.applyMatrix4(scMat4);
      lawnParts.push(lawnG);

      const walkG = new THREE.BoxGeometry(3.2, 0.16, 17.6);
      walkG.translate(-side * (halfRoad + 6.95), 0.03, 0);
      walkG.applyMatrix4(scMat4);
      curbParts.push(walkG);
    }
  }
  const scLawnMesh = new THREE.Mesh(mergeGeometries(THREE, lawnParts), medianLawnMat);
  scLawnMesh.receiveShadow = true;
  const scCurbMesh = new THREE.Mesh(mergeGeometries(THREE, curbParts), medianCurbMat);
  scCurbMesh.receiveShadow = true;
  studioCityGroup.add(scLawnMesh, scCurbMesh);

  const scFacadeStyles = [
    createUrbanFacadeTexture(THREE, { wallColor: '#eee7da', trimColor: '#36584b', awningColor: '#256046', rows: 2, cols: 5, storefront: true, seed: 11 }),
    createUrbanFacadeTexture(THREE, { wallColor: '#e2d7c5', trimColor: '#8f4f38', awningColor: '#b84b34', rows: 2, cols: 6, storefront: true, seed: 22 }),
    createUrbanFacadeTexture(THREE, { wallColor: '#d9e0d5', trimColor: '#3c4c58', awningColor: '#1f4f73', rows: 3, cols: 6, storefront: false, seed: 33 }),
    createUrbanFacadeTexture(THREE, { wallColor: '#f0e9df', trimColor: '#56644c', awningColor: '#d18a2e', rows: 1, cols: 4, storefront: true, seed: 44 })
  ];
  const scFacadeMats = scFacadeStyles.map((tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.05 }));
  const scRoofMat = new THREE.MeshStandardMaterial({ color: '#6b6a68', roughness: 0.88 });

  const scBuildings = [
    { dist: -88, side: -1, w: 12, h: 11.5, d: 22, style: 2, sign: 'LAUREL CANYON APTS' },
    { dist: -86, side: 1, w: 11, h: 7.2, d: 20, style: 0, sign: 'VENTURA COFFEE ROASTERS' },
    { dist: -56, side: -1, w: 11, h: 8.6, d: 20, style: 1, sign: 'STUDIO CITY BAKERY & CAFE' },
    { dist: -54, side: 1, w: 12, h: 10.8, d: 22, style: 2, sign: 'THE RADFORD RESIDENCES' },
    { dist: -24, side: -1, w: 11, h: 6.4, d: 18, style: 3, sign: 'VENTURA BLVD MARKET' },
    { dist: -22, side: 1, w: 11, h: 8.8, d: 19, style: 0, sign: 'STUDIO PLAZA · EST. 1962' },
    { dist: 14, side: -1, w: 12, h: 10.4, d: 22, style: 2, sign: 'COLFAX TERRACE' },
    { dist: 16, side: 1, w: 11, h: 6.8, d: 18, style: 3, sign: 'TUJUNGA ESPRESSO BAR' },
    { dist: 44, side: -1, w: 11, h: 8.2, d: 20, style: 1, sign: 'STUDIO CITY STUDIOS' }
  ];

  for (const b of scBuildings) {
    let f;
    if (b.dist < 0) {
      f = { pos: startFrame.pos.clone().addScaledVector(startFlatTan, b.dist), tangent: startFlatTan, right: startFlatRight };
    } else {
      f = getPointAtMile((b.dist / totalLen) * TOTAL_MILES);
    }

    const bg = new THREE.Group();
    const bMesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), scFacadeMats[b.style]);
    bMesh.position.y = b.h * 0.5;
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    bg.add(bMesh);

    const hvac = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.42, 1.1, b.d * 0.34), scRoofMat);
    hvac.position.set(0, b.h + 0.55, 0);
    bg.add(hvac);

    const sTex = createSignTexture(THREE, {
      width: 512,
      height: 84,
      bg: '#1f292e',
      borderColor: '#e9c88b',
      borderWidth: 5,
      lines: [{ text: b.sign, y: 0.52, color: '#fbf6ea', font: '800 28px "Space Grotesk", sans-serif' }]
    });
    const sMat = new THREE.MeshStandardMaterial({
      map: sTex,
      roughness: 0.38,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: sTex,
      emissiveIntensity: 0.2
    });
    emissiveMats.push({ mat: sMat, day: 0.12, night: 0.8 });

    const roadFaceDir = b.side > 0 ? 1 : -1;
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(b.d * 0.62, 1.3), sMat);
    signMesh.position.set(roadFaceDir * (b.w * 0.5 + 0.11), Math.min(b.h - 1.4, 5.2), 0);
    signMesh.rotation.y = roadFaceDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    bg.add(signMesh);

    const lat = b.side * (halfRoad + 16.5 + b.w * 0.5);
    orientOnRoad(bg, f, lat, -0.05);
    studioCityGroup.add(bg);
  }

  // Caltrans Fluted Concrete Soundwalls (leave entire right side open through Exit 146B approach & Costco!)
  const soundwallTex = createSoundwallTexture(THREE);
  const soundwallMat = new THREE.MeshStandardMaterial({ map: soundwallTex, roughness: 0.88 });
  const swParts = [];
  const soundwallRuns = [
    { m0: 3.4, m1: 11.4, sides: [-1] }, // left side only past Studio City -> Exit 146B off/on-ramps!
    { m0: 11.6, m1: 24.5, sides: [-1, 1] }
  ];
  for (const run of soundwallRuns) {
    const segs = Math.max(4, Math.round((run.m1 - run.m0) * 1.1));
    for (let i = 0; i < segs; i++) {
      const mA = lerp(run.m0, run.m1, i / segs);
      const mB = lerp(run.m0, run.m1, (i + 1) / segs);
      const fA = getPointAtMile(mA);
      const fB = getPointAtMile(mB);
      const mid = fA.pos.clone().add(fB.pos).multiplyScalar(0.5);
      const segLen = fA.pos.distanceTo(fB.pos);
      const hdg = Math.atan2(fB.pos.x - fA.pos.x, fB.pos.z - fA.pos.z);
      scQuat.setFromAxisAngle(UP, hdg);
      scMat4.compose(mid, scQuat, scScale);

      for (const side of run.sides) {
        const wallG = new THREE.BoxGeometry(0.42, 3.6, segLen + 0.15);
        wallG.translate(-side * (halfRoad + 3.6), 1.65, 0);
        wallG.applyMatrix4(scMat4);
        swParts.push(wallG);
      }
    }
  }
  const soundwallMesh = new THREE.Mesh(mergeGeometries(THREE, swParts), soundwallMat);
  soundwallMesh.castShadow = true;
  soundwallMesh.receiveShadow = true;
  studioCityGroup.add(soundwallMesh);
  group.add(studioCityGroup);

  // --------------------------------------------------------------------------
  // 6. MAJESTIC SCULPTED MOUNTAIN MASSIFS (Santa Monica, Verdugo, San Jacinto, Harcuvar, Camelback!)
  // --------------------------------------------------------------------------
  const sandstoneTextures = createSandstoneStrataTextures(THREE);

  const santaMonica = buildMountainRangeMesh(THREE, {
    width: 720,
    depth: 300,
    peaks: [
      { x: -190, z: 10, rx: 140, rz: 95, h: 78 },
      { x: 20, z: -15, rx: 165, rz: 105, h: 92 },
      { x: 210, z: 20, rx: 140, rz: 95, h: 74 }
    ],
    baseColor: '#4c633b',
    midColor: '#5c7246',
    topColor: '#7a8a5d',
    seed: 7.2
  });
  santaMonica.position.set(140, 2, 275);
  group.add(santaMonica);

  const sanGabriel = buildMountainRangeMesh(THREE, {
    width: 1060,
    depth: 360,
    peaks: [
      { x: -310, z: 15, rx: 145, rz: 95, h: 106 },
      { x: -70, z: -10, rx: 165, rz: 105, h: 148 },
      { x: 200, z: -15, rx: 165, rz: 105, h: 142 }
    ],
    baseColor: '#50663f',
    midColor: '#5d6b56',
    topColor: '#8d9296',
    seed: 11.4
  });
  sanGabriel.position.set(380, 4, -285);
  group.add(sanGabriel);

  const sanGorgonio = buildMountainRangeMesh(THREE, {
    width: 700,
    depth: 320,
    peaks: [
      { x: -90, z: 0, rx: 145, rz: 100, h: 185 },
      { x: 115, z: -25, rx: 135, rz: 95, h: 158 }
    ],
    baseColor: '#8b7a5e',
    midColor: '#696268',
    topColor: '#e6e4e2',
    seed: 22.8
  });
  sanGorgonio.position.set(1180, 10, -205);
  group.add(sanGorgonio);

  const sanJacinto = buildMountainRangeMesh(THREE, {
    width: 680,
    depth: 330,
    peaks: [
      { x: -75, z: -10, rx: 150, rz: 105, h: 208 },
      { x: 120, z: 25, rx: 135, rz: 92, h: 168 }
    ],
    baseColor: '#9e7d60',
    midColor: '#766369',
    topColor: '#eae8e6',
    seed: 33.1
  });
  sanJacinto.position.set(1360, 8, 465);
  group.add(sanJacinto);

  const harcuvar = buildMountainRangeMesh(THREE, {
    width: 820,
    depth: 320,
    peaks: [
      { x: -210, z: 0, rx: 115, rz: 85, h: 138 },
      { x: 0, z: -20, rx: 120, rz: 80, h: 154 },
      { x: 220, z: 15, rx: 105, rz: 80, h: 128 }
    ],
    baseColor: '#9c4c34',
    midColor: '#c65c36',
    topColor: '#e5954b',
    seed: 60.5,
    bumpMap: sandstoneTextures.bumpMap
  });
  harcuvar.position.set(3640, 14, -370);
  group.add(harcuvar);

  // Iconic Camelback Mountain clearly OUTSIDE the 420x420 Phoenix plateau to the NE (+242, -284 from hub!)
  // Sculpted high-relief Camel Head + Camel Hump sandstone silhouette framing Sonesta Select Camelback!
  const camelback = buildMountainRangeMesh(THREE, {
    width: 390,
    depth: 155,
    peaks: [
      { x: -102, z: 10, rx: 36, rz: 30, h: 98 },   // Distinct west "Camel Head" crag
      { x: -10, z: 0, rx: 82, rz: 48, h: 176 },    // Iconic towering Camel Hump summit
      { x: 96, z: -6, rx: 64, rz: 44, h: 118 }     // East Cholla sandstone ridge
    ],
    baseColor: '#a24e35',
    midColor: '#cc673c',
    topColor: '#f0a25c',
    seed: 88.2,
    bumpMap: sandstoneTextures.bumpMap
  });
  camelback.position.set(phoenixHubOrigin.x + 260, phoenixHubOrigin.y - 4, phoenixHubOrigin.z - 280);
  camelback.rotation.y = -0.18;
  camelback.name = 'CamelbackMountain';
  group.add(camelback);

  // --------------------------------------------------------------------------
  // 7. REAL HIGHWAY EXITS, SWEEPING RAMPS, CLEAN STATION PADS (HANDOFF TO @walkable-interiors-pro!),
  //    CALTRANS / ADOT GANTRIES, ARCHES, US-60 FORK & BARRICADES
  // --------------------------------------------------------------------------
  const costcoPadTextures = createStationPadTextures(THREE, 'costco');
  const lovesPadTextures = createStationPadTextures(THREE, 'loves');
  const rampMat = new THREE.MeshStandardMaterial({
    map: createRampAsphaltTexture(THREE),
    bumpMap: asphaltTextures.bumpMap,
    bumpScale: 0.05,
    roughness: 0.88,
    metalness: 0.04
  });

  const stationPads = [];
  const pitStopZones = [];
  // Strict roadside tree/prop keepout zones around EVERY highway exit sign, gore sign & gantry (P1-1 fix!)
  const signKeepoutPts = [];
  function addSignKeepout(x, z, r = 13.5) {
    signKeepoutPts.push({ x, z, r2: r * r });
  }
  function isNearHighwaySign(wx, wz, extraPad = 0) {
    for (let i = 0; i < signKeepoutPts.length; i++) {
      const kp = signKeepoutPts[i];
      const dx = wx - kp.x;
      const dz = wz - kp.z;
      const r = extraPad > 0 ? Math.sqrt(kp.r2) + extraPad : 0;
      const lim2 = extraPad > 0 ? r * r : kp.r2;
      if (dx * dx + dz * dz < lim2) return true;
    }
    return false;
  }

  function registerStationExitPad(cfg) {
    const frame = getPointAtMile(cfg.mile);
    const sideSign = cfg.side === 'left' ? -1 : 1;
    const padCenterLat = sideSign * (halfRoad + STATION_GORE_WIDTH + STATION_PAD_WIDTH * 0.5); // ±47.0
    const padY = frame.pos.y + 0.02;
    const roadHeading = Math.atan2(frame.tangent.x, frame.tangent.z);
    // Rotate left-side stations +PI so local +X ALWAYS faces the highway on ALL 5 stationPads!
    const padHeading = sideSign > 0 ? roadHeading : roadHeading + Math.PI;

    const padX = frame.pos.x + frame.right.x * padCenterLat;
    const padZ = frame.pos.z + frame.right.z * padCenterLat;

    const padGroup = buildStationExitPad(
      THREE,
      cfg,
      cfg.style === 'loves' ? lovesPadTextures : costcoPadTextures,
      rampMat,
      emissiveMats
    );
    padGroup.position.set(padX, padY, padZ);
    padGroup.rotation.y = padHeading;
    padGroup.name = `StationPad_${cfg.id}`;
    padGroup.updateMatrixWorld(true);
    group.add(padGroup);

    // Protect exit gore sign from ANY roadside trees or props (P1-1 fix!)
    if (cfg.goreCode) {
      const goreWorld = new THREE.Vector3(
        STATION_PAD_WIDTH * 0.5 + STATION_GORE_WIDTH - 4.2,
        0,
        -(STATION_PAD_LENGTH * 0.5 + 13)
      ).applyMatrix4(padGroup.matrixWorld);
      addSignKeepout(goreWorld.x, goreWorld.z, 15.0);
    }

    const padRecord = {
      id: cfg.id,
      label: cfg.label,
      x: Math.round(padX * 100) / 100,
      y: Math.round(padY * 1000) / 1000,
      z: Math.round(padZ * 100) / 100,
      heading: Math.round(padHeading * 100000) / 100000,
      padWidth: STATION_PAD_WIDTH,
      padLength: STATION_PAD_LENGTH,
      side: cfg.side,
      exitLabel: cfg.exitLabel,
      mile: cfg.mile,
      price: cfg.price,
      buy36: cfg.buy36,
      buy26: cfg.buy26,
      note: cfg.note,
      kind: cfg.kind
    };
    stationPads.push(padRecord);

    // Register refuelable pitStopZones centered on the front fuel-canopy lane (local X = +14, Z = 0)
    if (cfg.isRefuelZone) {
      const canopyWorld = new THREE.Vector3(14, 0, 0).applyMatrix4(padGroup.matrixWorld);
      pitStopZones.push({
        id: cfg.id,
        label: cfg.label,
        x: Math.round(canopyWorld.x * 100) / 100,
        z: Math.round(canopyWorld.z * 100) / 100,
        radius: 17.5,
        mile: cfg.mile,
        price: cfg.price,
        buy36: cfg.buy36,
        buy26: cfg.buy26,
        note: cfg.note,
        kind: cfg.kind
      });
    }

    // Register continuous flat pad + sweeping off/on-ramp elevation & surface zone
    const hLen = Math.hypot(frame.tangent.x, frame.tangent.z) || 1;
    drivableLotZones.push({
      id: cfg.id,
      originX: frame.pos.x,
      originZ: frame.pos.z,
      roadY: frame.pos.y,
      padY,
      tanX: frame.tangent.x / hLen,
      tanZ: frame.tangent.z / hLen,
      rightX: frame.right.x * sideSign, // always points from highway centerline OUTWARD toward this pad!
      rightZ: frame.right.z * sideSign,
      minS: halfRoad,
      padStartS: halfRoad + STATION_GORE_WIDTH, // 15.0
      maxS: halfRoad + STATION_GORE_WIDTH + STATION_PAD_WIDTH, // 79.0
      halfD: STATION_PAD_LENGTH * 0.5, // 37.0
      rampHalfD: STATION_PAD_LENGTH * 0.5 + 42.0 // 79.0 (full off-ramp & on-ramp span!)
    });

    return padRecord;
  }

  // (a) Studio City -> Burbank Caltrans Green Overhead Gantry (Mi 2.6)
  const caltransLaunchTex = createSignTexture(THREE, {
    width: 680,
    height: 196,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 10,
    drawExtra: (ctx) => {
      ctx.fillStyle = '#faf6ee';
      ctx.fillRect(32, 34, 76, 58);
      ctx.strokeStyle = '#14181c';
      ctx.lineWidth = 4;
      ctx.strokeRect(32, 34, 76, 58);
      ctx.fillStyle = '#14181c';
      ctx.textAlign = 'center';
      ctx.font = '900 30px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('101', 70, 70);

      ctx.fillStyle = '#12704a';
      ctx.fillRect(32, 106, 76, 54);
      ctx.strokeStyle = '#faf6ee';
      ctx.lineWidth = 4;
      ctx.strokeRect(32, 106, 76, 54);
      ctx.fillStyle = '#faf6ee';
      ctx.font = '900 28px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('134', 70, 140);
    },
    lines: [
      { text: 'US-101 / SR-134 EAST · BURBANK', x: 0.58, y: 0.39, color: '#faf6ee', font: '900 34px "Space Grotesk", system-ui, sans-serif' },
      { text: 'I-5 EXIT 146B W BURBANK BLVD · COSTCO #677 5 MI', x: 0.58, y: 0.74, color: '#d9f5e6', font: '700 19px "Inter", system-ui, sans-serif' }
    ]
  });
  const fwySign = buildOverheadHighwayGantry(THREE, caltransLaunchTex, 22, 9.2);
  const fwyFrame = getPointAtMile(2.6);
  orientOnRoad(fwySign, fwyFrame, 0, 0);
  addSignKeepout(fwyFrame.pos.x, fwyFrame.pos.z, 18.0);
  group.add(fwySign);

  // (b) Exit 146B — Costco #677 Burbank Station Pad + Sweeping Ramps (Mi 7.5, RIGHT)
  registerStationExitPad({
    id: 'burbank',
    label: 'Costco #677 Burbank',
    mile: 7.5,
    side: 'right',
    style: 'costco',
    goreCode: '146B',
    exitLabel: 'I-5 Exit 146B · W Burbank Blvd',
    price: 4.839,
    buy36: 11.0,
    buy26: 11.0,
    note: 'Splash 11–12 gal only! Opens 5:30 AM PT.',
    kind: 'gas',
    isRefuelZone: true
  });

  // (c) I-10 East San Gorgonio Pass Overhead Gantry (Mi 72.0)
  const i10PassTex = createSignTexture(THREE, {
    width: 680,
    height: 192,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 10,
    drawExtra: (ctx) => {
      ctx.fillStyle = '#c82428';
      ctx.fillRect(36, 38, 84, 28);
      ctx.fillStyle = '#184b8e';
      ctx.fillRect(36, 66, 84, 78);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 38, 84, 106);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '900 42px "Space Grotesk", sans-serif';
      ctx.fillText('10', 78, 112);
    },
    lines: [
      { text: 'I-10 EAST · SAN GORGONIO PASS', x: 0.58, y: 0.40, color: '#faf6ee', font: '900 34px "Space Grotesk", sans-serif' },
      { text: 'PALM DESERT · COACHELLA · PHOENIX', x: 0.58, y: 0.74, color: '#d9f5e6', font: '700 20px "Inter", sans-serif' }
    ]
  });
  const i10PassSign = buildOverheadHighwayGantry(THREE, i10PassTex, 22, 9.2);
  const i10PassFrame = getPointAtMile(72.0);
  orientOnRoad(i10PassSign, i10PassFrame, 0, 0);
  addSignKeepout(i10PassFrame.pos.x, i10PassFrame.pos.z, 18.0);
  group.add(i10PassSign);

  // (d) Whitewater Rest Area CLOSED (Mi 106.0, right shoulder)
  const whitewaterClosed = buildClosedDetourBarricade(
    THREE,
    'WHITEWATER REST AREA',
    'CLOSED · USE PALM DESERT COSTCO',
    flashingMats
  );
  orientOnRoad(whitewaterClosed, getPointAtMile(106.0), halfRoad + 1.0, 0);
  group.add(whitewaterClosed);

  // (e) Exit 131 Overhead Sign + Costco #441 Palm Desert Station Pad (Mi 128.8, RIGHT)
  const exit131Tex = createSignTexture(THREE, {
    width: 680,
    height: 192,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 10,
    lines: [
      { text: 'EXIT 131 · MONTEREY AVE → DINAH SHORE', y: 0.39, color: '#faf6ee', font: '900 30px "Space Grotesk", sans-serif' },
      { text: 'COSTCO #441 PALM DESERT ($4.159) · RIGHT LANE ↗', y: 0.74, color: '#fde68a', font: '800 20px "Inter", sans-serif' }
    ]
  });
  const exit131Sign = buildOverheadHighwayGantry(THREE, exit131Tex, 22, 9.2);
  const exit131Frame = getPointAtMile(122.5);
  orientOnRoad(exit131Sign, exit131Frame, 0, 0);
  addSignKeepout(exit131Frame.pos.x, exit131Frame.pos.z, 18.0);
  group.add(exit131Sign);

  registerStationExitPad({
    id: 'palmdesert',
    label: 'Costco #441 Palm Desert',
    mile: 128.8,
    side: 'right',
    style: 'costco',
    goreCode: '131',
    exitLabel: 'I-10 Exit 131 · Monterey Ave / Dinah Shore Dr',
    price: 4.159,
    buy36: 9.2,
    buy26: 9.2,
    note: 'Cheapest CA Reg 87 (-30¢ vs Fontana) + restrooms!',
    kind: 'gas',
    isRefuelZone: true
  });

  // (f) Exit 146 Overhead Sign + Love's #207 Coachella Station Pad (Mi 142.9, RIGHT)
  const exit146Tex = createSignTexture(THREE, {
    width: 680,
    height: 192,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 10,
    lines: [
      { text: 'EXIT 146 · DILLON RD · COACHELLA', y: 0.39, color: '#faf6ee', font: '900 32px "Space Grotesk", sans-serif' },
      { text: "LOVE'S #207 ($4.299 / $3.989 NET W/ APP + PP) ↗", y: 0.74, color: '#fde68a', font: '800 20px "Inter", sans-serif' }
    ]
  });
  const exit146Sign = buildOverheadHighwayGantry(THREE, exit146Tex, 22, 9.2);
  const exit146Frame = getPointAtMile(137.0);
  orientOnRoad(exit146Sign, exit146Frame, 0, 0);
  addSignKeepout(exit146Frame.pos.x, exit146Frame.pos.z, 18.0);
  group.add(exit146Sign);

  registerStationExitPad({
    id: 'coachella',
    label: "Love's #207 Coachella",
    mile: 142.9,
    side: 'right',
    style: 'loves',
    goreCode: '146',
    exitLabel: 'I-10 Exit 146 · Dillon Rd',
    price: 4.299,
    buy36: 9.2,
    buy26: 9.2,
    note: "24/7 backup — $3.989/gal NET w/ Love's App (-10¢) + PayPal 5%!",
    kind: 'gas',
    isRefuelZone: true
  });

  // (g) Box Canyon Rd — CLOSED Barricaded Exit (Mi 158.0, RIGHT)
  const boxCanyonClosed = buildClosedDetourBarricade(
    THREE,
    'BOX CANYON RD — CLOSED',
    'CYCLONE RACHEL FLOOD · STAY ON I-10!',
    flashingMats
  );
  orientOnRoad(boxCanyonClosed, getPointAtMile(158.0), halfRoad + 1.0, 0);
  boxCanyonClosed.name = 'BoxCanyonClosed';
  group.add(boxCanyonClosed);

  // (h) WELCOME TO ARIZONA Arch (Mi 242.5, east end of Colorado River Bridge!)
  const azArch = buildArizonaWelcomeArch(THREE, emissiveMats);
  orientOnRoad(azArch, getPointAtMile(242.5), 0, 0);
  azArch.name = 'WelcomeToArizonaArch';
  group.add(azArch);

  // (i) Dome Rock Construction Advisory Sign (Mi 245.2, LEFT)
  const domeRockSign = buildRoadsideBillboard(
    THREE,
    {
      width: 512,
      height: 256,
      bg: '#f28b1d',
      borderColor: '#1b1815',
      borderWidth: 12,
      boardW: 7.4,
      boardH: 3.7,
      yCenter: 4.5,
      lines: [
        { text: 'DOME ROCK WORK ZONE', y: 0.35, color: '#1b1815', font: '900 34px "Space Grotesk", sans-serif' },
        { text: '1-LANE MERGE AHEAD', y: 0.68, color: '#1b1815', font: '800 32px "Space Grotesk", sans-serif' }
      ]
    },
    emissiveMats
  );
  orientOnRoad(domeRockSign, getPointAtMile(245.2), -(halfRoad + 5.5), 0);
  group.add(domeRockSign);

  // (j) Exit 17 ADOT Overhead Sign + PILOT [E15] SKIP Warning + Love's #286 (R) & Pilot #328 (L) Pads!
  // Spaced strictly clear of Exit 17 gore sign (x~2953) & Love's pylon (x~2969) — P0-19 fix!
  const pilotSkipSign = buildRoadsideBillboard(
    THREE,
    {
      width: 512,
      height: 256,
      bg: '#1c1816',
      headerBg: '#d43628',
      headerRatio: 0.34,
      borderColor: '#f5b83d',
      borderWidth: 10,
      boardW: 9.2,
      boardH: 4.6,
      yCenter: 5.4,
      lines: [
        { text: '⚠ FUEL ALERT · EXIT 17', y: 0.18, color: '#ffffff', font: '900 32px "Space Grotesk", sans-serif' },
        { text: 'PILOT [E15] — SKIP!', y: 0.55, color: '#fbbf24', font: '900 44px "Space Grotesk", sans-serif' },
        { text: "LOVE'S #286 PURE REG 87 · RIGHT EXIT ↗", y: 0.82, color: '#faf6ee', font: '700 22px "Inter", sans-serif' }
      ]
    },
    emissiveMats
  );
  const pilotSkipFrame = getPointAtMile(250.2);
  orientOnRoad(pilotSkipSign, pilotSkipFrame, halfRoad + 6.5, 0);
  addSignKeepout(pilotSkipSign.position.x, pilotSkipSign.position.z, 14.0);
  group.add(pilotSkipSign);

  const exit17Tex = createSignTexture(THREE, {
    width: 680,
    height: 192,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 10,
    lines: [
      { text: 'EXIT 17 · QUARTZSITE AVE · MAIN ST', y: 0.39, color: '#faf6ee', font: '900 33px "Space Grotesk", sans-serif' },
      { text: "LOVE'S #286 REG 87 (RIGHT ↗)  ·  PILOT [E15] (LEFT)", y: 0.74, color: '#fde68a', font: '800 19px "Inter", sans-serif' }
    ]
  });
  const exit17Sign = buildOverheadHighwayGantry(THREE, exit17Tex, 22, 9.2);
  const exit17Frame = getPointAtMile(251.8);
  orientOnRoad(exit17Sign, exit17Frame, 0, 0);
  addSignKeepout(exit17Frame.pos.x, exit17Frame.pos.z, 18.0);
  group.add(exit17Sign);

  registerStationExitPad({
    id: 'quartzsite',
    label: "Love's #286 Quartzsite (Exit 17)",
    mile: 257.2,
    side: 'right',
    style: 'loves',
    goreCode: '17',
    exitLabel: 'I-10 Exit 17 · S Quartzsite Ave',
    price: 3.099,
    buy36: 32.0,
    buy26: 22.0,
    note: "FILL 100% FULL! Pure Reg 87 ($2.849 net w/ App + PP) — skip Pilot [E15]!",
    kind: 'gas_crown',
    isRefuelZone: true
  });

  registerStationExitPad({
    id: 'pilot_e15',
    label: 'Pilot #328 Quartzsite [E15 — SKIP!]',
    mile: 257.2,
    side: 'left',
    style: 'loves',
    goreCode: null,
    exitLabel: 'I-10 Exit 17 (North/Opposite Side) · W Main St',
    price: 3.09,
    buy36: 0,
    buy26: 0,
    note: "EXCLUDED [E15] WARNING BADGE — skip for 2009 F-150; use Love's #286 across Exit 17!",
    kind: 'hazard',
    isRefuelZone: false
  });

  // (k) Exit 31 Brenda — Sweeping US-60 East Scenic Fork + Visible I-10 Direct Escape Hatch Branch (Mi 271.5)!
  const exit31Tex = createSignTexture(THREE, {
    width: 680,
    height: 196,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 10,
    drawExtra: (ctx) => {
      ctx.fillStyle = '#faf6ee';
      ctx.fillRect(34, 44, 78, 70);
      ctx.strokeStyle = '#14181c';
      ctx.lineWidth = 4;
      ctx.strokeRect(34, 44, 78, 70);
      ctx.fillStyle = '#14181c';
      ctx.textAlign = 'center';
      ctx.font = '900 36px "Space Grotesk", sans-serif';
      ctx.fillText('60', 73, 88);
    },
    lines: [
      { text: 'EXIT 31 · US-60 EAST · SALOME · WICKENBURG', x: 0.58, y: 0.40, color: '#faf6ee', font: '900 28px "Space Grotesk", sans-serif' },
      { text: 'SCENIC SONORAN ROUTE (LEFT ↖)  ·  I-10 DIRECT (RIGHT ↗)', x: 0.58, y: 0.74, color: '#fde68a', font: '700 18px "Inter", sans-serif' }
    ]
  });
  const exit31Sign = buildOverheadHighwayGantry(THREE, exit31Tex, 22, 9.2);
  const exit31Frame = getPointAtMile(269.5);
  orientOnRoad(exit31Sign, exit31Frame, 0, 0);
  addSignKeepout(exit31Frame.pos.x, exit31Frame.pos.z, 18.0);
  group.add(exit31Sign);

  // Visible I-10 Direct Escape Hatch spur branching cleanly off right shoulder at Exit 31 (Mi 271.5)
  const forkFrame = getPointAtMile(271.5);
  const escapeStub = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.14, 84), rampMat);
  escapeStub.receiveShadow = true;
  orientOnRoad(escapeStub, forkFrame, halfRoad + 17.5, -0.05, -0.24);
  escapeStub.position.addScaledVector(forkFrame.tangent, 44);
  group.add(escapeStub);

  // (l) Historic Wickenburg Western Welcome Arch (Mi 351.2) & 8 Road-Conforming Brick/Adobe Storefronts (Mi 350.3–354.9)
  const wickenburgTown = buildWickenburgWesternTown(THREE, emissiveMats, getPointAtMile);
  wickenburgTown.name = 'HistoricWickenburgTown';
  group.add(wickenburgTown);

  // (m) ADOT Phoenix Downtown Exit 145A Overhead Gantry (Mi 386.5 — cleanly outside 420x420 campus!)
  const phxTex = createSignTexture(THREE, {
    width: 680,
    height: 196,
    bg: '#0f6040',
    borderColor: '#f6f2e8',
    borderWidth: 10,
    lines: [
      { text: 'I-10 EAST · EXIT 145A · 7TH ST / WASHINGTON / POLK', y: 0.39, color: '#faf6ee', font: '900 27px "Space Grotesk", sans-serif' },
      { text: "DOWNTOWN PHOENIX  ·  CENTRAL STATION 8'2\"  ·  PCC  ·  SONESTA", y: 0.74, color: '#fde68a', font: '700 18px "Inter", sans-serif' }
    ]
  });
  const phxSign = buildOverheadHighwayGantry(THREE, phxTex, 22, 9.2);
  const phxSignFrame = getPointAtMile(386.5);
  orientOnRoad(phxSign, phxSignFrame, 0, 0);
  addSignKeepout(phxSignFrame.pos.x, phxSignFrame.pos.z, 18.0);
  group.add(phxSign);

  // --------------------------------------------------------------------------
  // 8. INSTANCED BIOME ASSETS (60 FPS! LA Trees, Palms, Turbines, 545 Saguaros, Ocotillo, Mesas)
  // --------------------------------------------------------------------------
  const rand = mulberry32(20261216);
  const dummy = new THREE.Object3D();
  const instColor = new THREE.Color();

  function sampleCorridorSpot(minMile, maxMile, minLat, maxLat, sideChoice = 0) {
    const mile = lerp(minMile, maxMile, rand());
    const u = getTFromMile(mile);
    const frame = getFrameAtT(u);
    const side = sideChoice !== 0 ? sideChoice : rand() < 0.5 ? -1 : 1;
    const lat = side * lerp(minLat, maxLat, rand());
    const wx = frame.pos.x + frame.right.x * lat;
    const wz = frame.pos.z + frame.right.z * lat;

    // Strict exclusion from 420x420 Phoenix Campus (+ 14u clearance!) & ALL highway exit signs/gantries!
    if (getPhoenixCampusDist(wx, wz) < 14) return null;
    if (isNearHighwaySign(wx, wz)) return null;
    if (Math.abs(mile - 240.6) < 4.5) return null;
    if (mile < 6.0 && Math.abs(lat) < 35) return null;

    // Strict exclusion from ALL 5 station pads + sweeping off/on-ramps + Wickenburg!
    for (const p of flatPads) {
      const sideMatch = p.side === 0 || (p.side > 0 ? side > 0 : side < 0);
      if (sideMatch && Math.abs(lat) < p.maxS + 6 && Math.abs(u - p.t) < p.halfT * 1.45) {
        return null;
      }
    }

    const wy = evaluateTerrainHeight(wx, wz, u, frame.pos.y, lat);
    return { wx, wy, wz, u, mile, frame, lat };
  }

  // 8A. STUDIO CITY / BURBANK / LA TREES: Olive, Jacaranda, & Italian Cypress (Mi 0–55!)
  const oliveSpots = [];
  const jacarandaSpots = [];
  const cypressSpots = [];

  for (let d = -110; d <= 48; d += 14) {
    let f;
    if (d < 0) {
      f = { pos: startFrame.pos.clone().addScaledVector(startFlatTan, d), right: startFlatRight };
    } else {
      f = getPointAtMile((d / totalLen) * TOTAL_MILES);
    }
    for (const side of [-1, 1]) {
      // Keep right-shoulder approach to Exit 146B completely clear of trees (P1-1 fix!)
      if (side > 0 && d >= 16) continue;
      const lat = side * (halfRoad + 3.4);
      const wx = f.pos.x + f.right.x * lat;
      const wz = f.pos.z + f.right.z * lat;
      if (isNearHighwaySign(wx, wz, 2.0)) continue;
      if (Math.abs(Math.round(d)) % 28 === 0) jacarandaSpots.push({ wx, wy: f.pos.y, wz, sc: 0.95 + rand() * 0.35 });
      else oliveSpots.push({ wx, wy: f.pos.y, wz, sc: 0.9 + rand() * 0.35 });
    }
  }
  for (let i = 0; i < 240; i++) {
    const sp = sampleCorridorSpot(0.1, 55, 16, 135);
    if (sp) {
      if (i % 7 === 0 && sp.mile < 28) jacarandaSpots.push({ ...sp, sc: 0.85 + rand() * 0.5 });
      else oliveSpots.push({ ...sp, sc: 0.8 + rand() * 0.85 });
    }
  }
  for (let i = 0; i < 110; i++) {
    const sp = sampleCorridorSpot(0.1, 46, 14, 110);
    if (sp) cypressSpots.push({ ...sp, sc: 0.8 + rand() * 0.55 });
  }

  const treeTrunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 3.2, 6);
  treeTrunkGeo.translate(0, 1.6, 0);
  const broadleafCrownGeo = buildBroadleafCanopyGeometry(THREE);
  const treeTrunkMat = new THREE.MeshStandardMaterial({ color: '#6b5542', roughness: 0.92 });

  const allBroadleaf = [
    ...oliveSpots.map((s) => ({ ...s, type: 'olive' })),
    ...jacarandaSpots.map((s) => ({ ...s, type: 'jac' }))
  ];
  const blTrunks = new THREE.InstancedMesh(treeTrunkGeo, treeTrunkMat, allBroadleaf.length);
  const blCrowns = new THREE.InstancedMesh(
    broadleafCrownGeo,
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 }),
    allBroadleaf.length
  );
  blTrunks.castShadow = true;
  blCrowns.castShadow = true;

  const oliveColors = ['#466c38', '#527841', '#3f6336', '#5e8149'];
  const jacColors = ['#8c6ac9', '#9b79d6', '#7e5ec0'];
  allBroadleaf.forEach((p, i) => {
    const yaw = rand() * Math.PI * 2;
    dummy.position.set(p.wx, p.wy - 0.15, p.wz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(p.sc);
    dummy.updateMatrix();
    blTrunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.wx, p.wy + 2.8 * p.sc, p.wz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(p.sc);
    dummy.updateMatrix();
    blCrowns.setMatrixAt(i, dummy.matrix);

    instColor.set(p.type === 'jac' ? jacColors[i % jacColors.length] : oliveColors[i % oliveColors.length]);
    blCrowns.setColorAt(i, instColor);
  });
  blTrunks.instanceMatrix.needsUpdate = true;
  blCrowns.instanceMatrix.needsUpdate = true;
  if (blCrowns.instanceColor) blCrowns.instanceColor.needsUpdate = true;
  group.add(blTrunks, blCrowns);

  const cypressMesh = new THREE.InstancedMesh(
    buildCypressGeometry(THREE),
    new THREE.MeshStandardMaterial({ color: '#2f5634', roughness: 0.85 }),
    cypressSpots.length
  );
  cypressMesh.castShadow = true;
  cypressSpots.forEach((p, i) => {
    dummy.position.set(p.wx, p.wy - 0.2, p.wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(p.sc);
    dummy.updateMatrix();
    cypressMesh.setMatrixAt(i, dummy.matrix);
  });
  cypressMesh.instanceMatrix.needsUpdate = true;
  group.add(cypressMesh);

  // 8B. SAN GORGONIO SPINNING WIND TURBINES (42 turbines, 3 InstancedMeshes!)
  const turbineCount = 42;
  const turbineData = [];
  const towerGeo = new THREE.CylinderGeometry(0.42, 1.05, 30, 8);
  towerGeo.translate(0, 15, 0);
  const nacelleGeo = new THREE.BoxGeometry(1.5, 1.5, 3.8);
  const rotorGeo = buildTurbineRotorGeometry(THREE);

  const turbineWhiteMat = new THREE.MeshStandardMaterial({ color: '#f5f4ef', roughness: 0.38, metalness: 0.16 });
  const turbineTowers = new THREE.InstancedMesh(towerGeo, turbineWhiteMat, turbineCount);
  const turbineNacelles = new THREE.InstancedMesh(nacelleGeo, turbineWhiteMat, turbineCount);
  const turbineRotors = new THREE.InstancedMesh(rotorGeo, turbineWhiteMat, turbineCount);
  turbineTowers.castShadow = true;

  for (let i = 0; i < turbineCount; i++) {
    const mile = lerp(78, 116, i / (turbineCount - 1)) + (rand() - 0.5) * 1.4;
    const u = getTFromMile(mile);
    const frame = getFrameAtT(u);
    const side = i % 2 === 0 ? -1 : 1;
    const lat = side * (30 + (i % 4) * 26 + rand() * 18);
    const wx = frame.pos.x + frame.right.x * lat;
    const wz = frame.pos.z + frame.right.z * lat;
    const wy = evaluateTerrainHeight(wx, wz, u, frame.pos.y, lat);
    const scale = 0.86 + rand() * 0.44;
    const yaw = -Math.PI * 0.45 + (rand() - 0.5) * 0.25;

    dummy.position.set(wx, wy - 0.8, wz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    turbineTowers.setMatrixAt(i, dummy.matrix);

    const hubY = wy - 0.8 + 30 * scale;
    dummy.position.set(wx, hubY, wz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    turbineNacelles.setMatrixAt(i, dummy.matrix);

    const spinPhase = rand() * Math.PI * 2;
    const spinSpeed = 1.45 + rand() * 0.95;
    turbineData.push({ x: wx, y: hubY, z: wz, yaw, scale, phase: spinPhase, speed: spinSpeed });

    dummy.position.set(wx + Math.sin(yaw) * 1.9 * scale, hubY, wz + Math.cos(yaw) * 1.9 * scale);
    dummy.rotation.set(0, yaw, spinPhase);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    turbineRotors.setMatrixAt(i, dummy.matrix);
  }
  turbineTowers.instanceMatrix.needsUpdate = true;
  turbineNacelles.instanceMatrix.needsUpdate = true;
  turbineRotors.instanceMatrix.needsUpdate = true;
  group.add(turbineTowers, turbineNacelles, turbineRotors);

  // 8C. CALIFORNIA FAN PALMS (LA) + DATE PALM OASES (Coachella) + Phoenix Entry Avenue!
  const palmSpots = [];
  for (let d = 10; d <= 116; d += 21) {
    for (const side of [-1, 1]) {
      const lat = side * (halfRoad + 6.8);
      const wx = startFrame.pos.x - startFlatTan.x * d + startFlatRight.x * lat;
      const wz = startFrame.pos.z - startFlatTan.z * d + startFlatRight.z * lat;
      palmSpots.push({ wx, wy: startFrame.pos.y, wz, h: 13.5 + rand() * 4.5, lean: (rand() - 0.5) * 0.08 });
    }
  }
  for (let i = 0; i < 95; i++) {
    const sp = sampleCorridorSpot(0.4, 54, 15, 72);
    if (sp) palmSpots.push({ ...sp, h: 13 + rand() * 6.5, lean: (rand() - 0.5) * 0.12 });
  }
  for (let i = 0; i < 90; i++) {
    const sp = sampleCorridorSpot(116, 152, 14, 78);
    if (sp) palmSpots.push({ ...sp, h: 10.5 + rand() * 5.5, lean: (rand() - 0.5) * 0.1 });
  }
  for (let m = 376; m <= 389.5; m += 1.6) {
    const frame = getPointAtMile(m);
    if (frame.pos.x > phoenixHubOrigin.x - PHOENIX_CAMPUS_HALF - 8) break;
    for (const side of [-1, 1]) {
      const lat = side * (halfRoad + 5.2);
      const wx = frame.pos.x + frame.right.x * lat;
      const wz = frame.pos.z + frame.right.z * lat;
      palmSpots.push({ wx, wy: frame.pos.y - 0.1, wz, h: 12.5, lean: side * 0.04 });
    }
  }

  const palmTrunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 1, 6);
  palmTrunkGeo.translate(0, 0.5, 0);
  const palmCrownGeo = buildPalmCrownGeometry(THREE, true);
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: '#7d634d', roughness: 0.92 });
  const palmCrownMat = new THREE.MeshStandardMaterial({ color: '#46753f', roughness: 0.78 });

  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmSpots.length);
  const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmSpots.length);
  palmTrunks.castShadow = true;

  palmSpots.forEach((p, idx) => {
    const yaw = rand() * Math.PI * 2;
    dummy.position.set(p.wx, p.wy - 0.2, p.wz);
    dummy.rotation.set(p.lean, yaw, p.lean * 0.5);
    dummy.scale.set(1, p.h, 1);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.wx + Math.sin(p.lean * 0.5) * p.h * 0.1, p.wy - 0.2 + p.h, p.wz + Math.sin(p.lean) * p.h * 0.1);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(0.85 + (p.h / 16) * 0.35);
    dummy.updateMatrix();
    palmCrowns.setMatrixAt(idx, dummy.matrix);
  });
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmCrowns.instanceMatrix.needsUpdate = true;
  group.add(palmTrunks, palmCrowns);

  // 8D. 545 MULTI-ARMED 3D SAGUARO CACTI (Scenic US-60 Sonoran Desert!)
  const saguaroMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84, metalness: 0.02 });
  const saguaroPalette = ['#4b7340', '#587f47', '#3f6538', '#66874a'];

  for (let variant = 0; variant < 3; variant++) {
    const count = variant === 0 ? 215 : variant === 1 ? 175 : 155;
    const spots = [];
    let guard = 0;
    while (spots.length < count && guard < count * 5) {
      guard++;
      const minM = rand() < 0.1 ? 250 : 268;
      const maxM = 385;
      const sp = sampleCorridorSpot(minM, maxM, 12.0, 170);
      if (sp) spots.push(sp);
    }

    const sGeo = buildSaguaroGeometry(THREE, variant);
    const sMesh = new THREE.InstancedMesh(sGeo, saguaroMat, spots.length);
    sMesh.castShadow = true;

    spots.forEach((sp, i) => {
      const sc = 0.72 + rand() * 0.7;
      dummy.position.set(sp.wx, sp.wy - 0.35, sp.wz);
      dummy.rotation.set((rand() - 0.5) * 0.07, rand() * Math.PI * 2, (rand() - 0.5) * 0.07);
      dummy.scale.set(sc * (0.92 + rand() * 0.16), sc, sc * (0.92 + rand() * 0.16));
      dummy.updateMatrix();
      sMesh.setMatrixAt(i, dummy.matrix);

      instColor.set(saguaroPalette[i % saguaroPalette.length]);
      sMesh.setColorAt(i, instColor);
    });
    sMesh.instanceMatrix.needsUpdate = true;
    if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
    group.add(sMesh);
  }

  // 8E. OCOTILLO, PRICKLY PEAR & AGAVE (Desert biomes ONLY — ZERO cacti in Studio City!)
  const ocotilloSpots = [];
  for (let i = 0; i < 160; i++) {
    const sp = sampleCorridorSpot(250, 384, 12, 95);
    if (sp) ocotilloSpots.push(sp);
  }
  const ocotilloMesh = new THREE.InstancedMesh(
    buildOcotilloGeometry(THREE),
    new THREE.MeshStandardMaterial({ color: '#58693e', roughness: 0.88 }),
    ocotilloSpots.length
  );
  ocotilloSpots.forEach((sp, i) => {
    const sc = 0.75 + rand() * 0.65;
    dummy.position.set(sp.wx, sp.wy - 0.15, sp.wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    ocotilloMesh.setMatrixAt(i, dummy.matrix);
  });
  ocotilloMesh.instanceMatrix.needsUpdate = true;
  group.add(ocotilloMesh);

  const ppSpots = [];
  for (let i = 0; i < 240; i++) {
    const sp = sampleCorridorSpot(135, 384, 11.0, 76);
    if (sp) ppSpots.push(sp);
  }
  const ppMesh = new THREE.InstancedMesh(
    buildPricklyPearGeometry(THREE),
    new THREE.MeshStandardMaterial({ color: '#5c844a', roughness: 0.85 }),
    ppSpots.length
  );
  ppSpots.forEach((sp, i) => {
    const sc = 0.7 + rand() * 0.75;
    dummy.position.set(sp.wx, sp.wy - 0.1, sp.wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    ppMesh.setMatrixAt(i, dummy.matrix);
  });
  ppMesh.instanceMatrix.needsUpdate = true;
  group.add(ppMesh);

  const agaveSpots = [];
  for (let i = 0; i < 240; i++) {
    const sp = sampleCorridorSpot(105, 384, 11.0, 88);
    if (sp) agaveSpots.push(sp);
  }
  const agaveMesh = new THREE.InstancedMesh(
    buildAgaveGeometry(THREE),
    new THREE.MeshStandardMaterial({ color: '#4f765a', roughness: 0.82 }),
    agaveSpots.length
  );
  agaveSpots.forEach((sp, i) => {
    const sc = 0.65 + rand() * 0.85;
    dummy.position.set(sp.wx, sp.wy - 0.12, sp.wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    agaveMesh.setMatrixAt(i, dummy.matrix);
  });
  agaveMesh.instanceMatrix.needsUpdate = true;
  group.add(agaveMesh);

  // 8F. CHAPARRAL SHRUBS, DESERT SCRUB & COLORADO RIVER TAMARISK
  const scrubSpots = [];
  for (let i = 0; i < 360; i++) {
    const sp = sampleCorridorSpot(12, 385, 11.5, 120);
    if (sp) scrubSpots.push({ ...sp, river: false });
  }
  for (let i = 0; i < 65; i++) {
    const zOff = (rand() - 0.5) * 340;
    const bankSide = rand() < 0.5 ? -1 : 1;
    const xBank = bankSide * (riverWidth * 0.5 + 4 + rand() * 24);
    const rot = Math.atan2(borderFrame.right.x, borderFrame.right.z);
    const wx = borderFrame.pos.x + xBank * Math.cos(rot) + zOff * Math.sin(rot);
    const wz = borderFrame.pos.z - xBank * Math.sin(rot) + zOff * Math.cos(rot);
    if (Math.abs(zOff) > 12) {
      scrubSpots.push({ wx, wy: 0.4 + rand() * 1.4, wz, mile: 240.6, river: true });
    }
  }
  const scrubGeo = new THREE.DodecahedronGeometry(1.15, 0);
  scrubGeo.scale(1.25, 0.72, 1.15);
  const scrubMesh = new THREE.InstancedMesh(
    scrubGeo,
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }),
    scrubSpots.length
  );
  scrubSpots.forEach((sp, i) => {
    const sc = sp.river ? 1.4 + rand() * 1.8 : 0.55 + rand() * 1.05;
    dummy.position.set(sp.wx, sp.wy + sc * 0.25, sp.wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.75 + rand() * 0.4), sc);
    dummy.updateMatrix();
    scrubMesh.setMatrixAt(i, dummy.matrix);
    if (sp.river) instColor.set('#3c7844');
    else if (sp.mile < 58) instColor.set(i % 2 === 0 ? '#4d6c3d' : '#5e7949');
    else instColor.set(i % 2 === 0 ? '#747f4d' : '#8d8354');
    scrubMesh.setColorAt(i, instColor);
  });
  scrubMesh.instanceMatrix.needsUpdate = true;
  if (scrubMesh.instanceColor) scrubMesh.instanceColor.needsUpdate = true;
  group.add(scrubMesh);

  // 8G. STRATIFIED RED-ROCK MESAS WITH PROCEDURAL SANDSTONE PBR ALBEDO + BUMP TEXTURES!
  const mesaMat = new THREE.MeshStandardMaterial({
    map: sandstoneTextures.map,
    bumpMap: sandstoneTextures.bumpMap,
    bumpScale: 1.6,
    roughness: 0.9,
    metalness: 0.02
  });
  for (let variant = 0; variant < 2; variant++) {
    const mesaSpots = [];
    const target = variant === 0 ? 24 : 18;
    let guard = 0;
    while (mesaSpots.length < target && guard < 160) {
      guard++;
      const minM = rand() < 0.2 ? 155 : 255;
      const maxM = 374;
      const sp = sampleCorridorSpot(minM, maxM, 96, 250);
      if (sp) mesaSpots.push(sp);
    }
    const mesaGeo = buildMesaGeometry(THREE, variant);
    const mesaInst = new THREE.InstancedMesh(mesaGeo, mesaMat, mesaSpots.length);
    mesaInst.castShadow = true;
    mesaInst.receiveShadow = true;

    mesaSpots.forEach((sp, i) => {
      const sx = 0.82 + rand() * 1.15;
      const sy = 0.72 + rand() * 1.25;
      const sz = 0.82 + rand() * 1.15;
      dummy.position.set(sp.wx, sp.wy - 4.0, sp.wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesaInst.setMatrixAt(i, dummy.matrix);
    });
    mesaInst.instanceMatrix.needsUpdate = true;
    group.add(mesaInst);
  }

  // 8H. DESERT & FOOTHILL BOULDERS
  const boulderSpots = [];
  for (let i = 0; i < 230; i++) {
    const sp = sampleCorridorSpot(62, 384, 12, 135);
    if (sp) boulderSpots.push(sp);
  }
  const boulderGeo = new THREE.DodecahedronGeometry(1.5, 0);
  const boulderMesh = new THREE.InstancedMesh(
    boulderGeo,
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      bumpMap: sandstoneTextures.bumpMap,
      bumpScale: 0.4,
      roughness: 0.94,
      flatShading: true
    }),
    boulderSpots.length
  );
  boulderSpots.forEach((sp, i) => {
    const sc = 0.55 + rand() * 2.1;
    dummy.position.set(sp.wx, sp.wy + sc * 0.25, sp.wz);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.set(sc * 1.2, sc * 0.72, sc);
    dummy.updateMatrix();
    boulderMesh.setMatrixAt(i, dummy.matrix);
    instColor.set(sp.mile > 260 ? '#b26240' : '#9c8369');
    boulderMesh.setColorAt(i, instColor);
  });
  boulderMesh.instanceMatrix.needsUpdate = true;
  if (boulderMesh.instanceColor) boulderMesh.instanceColor.needsUpdate = true;
  group.add(boulderMesh);

  // 8I. DOME ROCK ORANGE 1-LANE CONSTRUCTION CONES (Mi 245.6 -> 250.8)
  const coneCount = 46;
  const coneParts = [];
  const coneBase = new THREE.BoxGeometry(0.75, 0.12, 0.75);
  coneBase.translate(0, 0.06, 0);
  const coneBody = new THREE.ConeGeometry(0.32, 1.15, 7);
  coneBody.translate(0, 0.65, 0);
  coneParts.push(coneBase, coneBody);
  const coneGeo = mergeGeometries(THREE, coneParts);
  const coneMesh = new THREE.InstancedMesh(
    coneGeo,
    new THREE.MeshStandardMaterial({
      color: '#ff5e14',
      roughness: 0.45,
      emissive: new THREE.Color('#ff4800'),
      emissiveIntensity: 0.18
    }),
    coneCount
  );
  for (let i = 0; i < coneCount; i++) {
    const frac = i / (coneCount - 1);
    const mile = lerp(245.6, 249.4, frac);
    const frame = getPointAtMile(mile);
    const taper = smoothstep(0, 0.16, frac) * (1 - smoothstep(0.84, 1.0, frac));
    const lat = lerp(-6.2, -0.7, taper);
    dummy.position.set(frame.pos.x + frame.right.x * lat, frame.pos.y, frame.pos.z + frame.right.z * lat);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    coneMesh.setMatrixAt(i, dummy.matrix);
  }
  coneMesh.instanceMatrix.needsUpdate = true;
  group.add(coneMesh);

  // 8J. STUDIO CITY & PHOENIX APPROACH STREETLAMPS (2 InstancedMeshes!)
  const lampList = [];
  for (let d = -108; d <= 52; d += 22) {
    let f;
    if (d < 0) {
      f = { pos: startFrame.pos.clone().addScaledVector(startFlatTan, d), right: startFlatRight };
    } else {
      f = getPointAtMile((d / totalLen) * TOTAL_MILES);
    }
    for (const side of [-1, 1]) {
      if (side > 0 && d >= 18) continue; // Keep Exit 146B approach clear!
      const wx = f.pos.x + f.right.x * (side * (halfRoad + 1.8));
      const wz = f.pos.z + f.right.z * (side * (halfRoad + 1.8));
      if (isNearHighwaySign(wx, wz, -2.5)) continue;
      lampList.push({ frame: f, side });
    }
  }
  for (let m = 376; m <= 389.5; m += 2.6) {
    const frame = getPointAtMile(m);
    if (frame.pos.x > phoenixHubOrigin.x - PHOENIX_CAMPUS_HALF - 8) break;
    for (const side of [-1, 1]) lampList.push({ frame, side });
  }

  const lampPoleGeo = new THREE.CylinderGeometry(0.12, 0.18, 8.6, 6);
  lampPoleGeo.translate(0, 4.3, 0);
  const lampPoleMesh = new THREE.InstancedMesh(
    lampPoleGeo,
    new THREE.MeshStandardMaterial({ color: '#393e44', metalness: 0.62, roughness: 0.38 }),
    lampList.length
  );
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe5a8',
    emissive: new THREE.Color('#ffad42'),
    emissiveIntensity: 0.6
  });
  emissiveMats.push({ mat: lampBulbMat, day: 0.1, night: 2.25 });
  const lampBulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 6, 4), lampBulbMat, lampList.length);

  lampList.forEach(({ frame, side }, i) => {
    const lat = side * (halfRoad + 1.8);
    dummy.position.set(frame.pos.x + frame.right.x * lat, frame.pos.y, frame.pos.z + frame.right.z * lat);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lampPoleMesh.setMatrixAt(i, dummy.matrix);

    const inLat = side * (halfRoad + 0.85);
    dummy.position.set(frame.pos.x + frame.right.x * inLat, frame.pos.y + 8.5, frame.pos.z + frame.right.z * inLat);
    dummy.updateMatrix();
    lampBulbMesh.setMatrixAt(i, dummy.matrix);
  });
  lampPoleMesh.instanceMatrix.needsUpdate = true;
  lampBulbMesh.instanceMatrix.needsUpdate = true;
  group.add(lampPoleMesh, lampBulbMesh);

  // --------------------------------------------------------------------------
  // 9. DISTANT ILLUMINATED PHOENIX OUTER SKYLINE (Strictly beyond radius 260!)
  // --------------------------------------------------------------------------
  const skylineGroup = new THREE.Group();
  skylineGroup.name = 'DistantPhoenixSkyline';
  const winTex = createSkyscraperWindowTexture(THREE);
  const towerMat = new THREE.MeshStandardMaterial({
    color: '#2c3040',
    roughness: 0.5,
    metalness: 0.4,
    emissive: new THREE.Color('#ffcf87'),
    emissiveMap: winTex,
    emissiveIntensity: 0.35
  });
  emissiveMats.push({ mat: towerMat, day: 0.08, night: 1.4 });

  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#ff3b30',
    emissive: new THREE.Color('#ff2211'),
    emissiveIntensity: 1.8
  });
  flashingMats.push(beaconMat);

  // Strictly EAST/SE/NE behind Phoenix Metro (removed west-side towers so none loom toward Wickenburg!)
  const skylineSpecs = [
    [295, -95, 24, 92, 22],
    [325, -45, 26, 122, 24],
    [305, 10, 28, 138, 26],
    [335, 65, 24, 112, 22],
    [315, 125, 25, 90, 24],
    [285, 185, 22, 72, 20],
    [365, -20, 24, 96, 22],
    [370, 48, 24, 104, 22],
    [265, 235, 22, 68, 20],
    [215, 275, 22, 64, 20]
  ];
  const towerParts = [];
  const spireParts = [];
  const beaconParts = [];
  for (const [dx, dz, bw, bh, bd] of skylineSpecs) {
    const tx = phoenixHubOrigin.x + dx;
    const ty = phoenixHubOrigin.y - 4 + bh * 0.5;
    const tz = phoenixHubOrigin.z + dz;
    const tg = new THREE.BoxGeometry(bw, bh, bd);
    tg.translate(tx, ty, tz);
    towerParts.push(tg);

    if (bh >= 95) {
      const sg = new THREE.CylinderGeometry(0.3, 0.8, 16, 6);
      sg.translate(tx, ty + bh * 0.5 + 8, tz);
      spireParts.push(sg);
      const bg = new THREE.SphereGeometry(1.1, 6, 5);
      bg.translate(tx, ty + bh * 0.5 + 16, tz);
      beaconParts.push(bg);
    }
  }
  skylineGroup.add(
    new THREE.Mesh(mergeGeometries(THREE, towerParts), towerMat),
    new THREE.Mesh(
      mergeGeometries(THREE, spireParts),
      new THREE.MeshStandardMaterial({ color: '#58606e', metalness: 0.6, roughness: 0.4 })
    ),
    new THREE.Mesh(mergeGeometries(THREE, beaconParts), beaconMat)
  );
  group.add(skylineGroup);

  // --------------------------------------------------------------------------
  // 10. C1-CONTINUOUS FREE-ROAM GROUND & SURFACE QUERIES (getGroundY & getSurfaceType)
  // --------------------------------------------------------------------------
  function getStationLotInfo(wx, wz) {
    let bestPadBlend = 0;
    let bestTargetY = 0;
    let onPad = false;
    let onRamp = false;

    for (let i = 0; i < drivableLotZones.length; i++) {
      const z = drivableLotZones[i];
      const dx = wx - z.originX;
      const dz = wz - z.originZ;
      const locS = dx * z.rightX + dz * z.rightZ; // outward distance from highway centerline (>0 on pad side)
      const locZ = dx * z.tanX + dz * z.tanZ;
      const absZ = Math.abs(locZ);

      if (locS >= z.minS - 1.5 && locS <= z.maxS + 14.0 && absZ <= z.rampHalfD + 12.0) {
        // Inside flat 64x74m concrete station pad?
        if (locS >= z.padStartS - 0.5 && locS <= z.maxS + 0.5 && absZ <= z.halfD + 0.5) {
          onPad = true;
        }
        // Inside sweeping curved off-ramp / on-ramp corridor or frontage apron?
        if (locS >= z.minS && locS <= z.padStartS + 16.0 && absZ <= z.rampHalfD) {
          if (absZ <= 12.5) {
            onRamp = true; // central frontage apron
          } else if (absZ >= z.halfD - 2.0) {
            const rampT = clamp((z.rampHalfD - absZ) / 42.0, 0, 1);
            const expectedS = lerp(z.minS + 0.5, z.padStartS + 10.5, smoothstep(0, 1, rampT));
            if (Math.abs(locS - expectedS) <= 5.2) onRamp = true;
          }
        }

        // Single C1-smooth elevation blend across ramp + entire pad + perimeter!
        const inS = smoothstep(z.minS - 0.5, z.minS + 2.0, locS);
        const outS = 1 - smoothstep(z.maxS, z.maxS + 14.0, locS);
        const zLimit = locS <= z.padStartS + 16.0 ? z.rampHalfD : z.halfD;
        const outZ = 1 - smoothstep(zLimit, zLimit + 12.0, absZ);
        const blend = inS * outS * outZ;
        if (blend > bestPadBlend) {
          bestPadBlend = blend;
          const rampUp = smoothstep(z.minS, z.padStartS, locS);
          bestTargetY = lerp(z.roadY, z.padY, rampUp);
        }
      }
    }
    return { blend: bestPadBlend, targetY: bestTargetY, onPad, onRamp };
  }

  function getGroundY(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return startFrame.pos.y;

    // 1. Dead-flat y = 14.0 across the ENTIRE 420 x 420 Phoenix Metro Campus!
    const campusDist = getPhoenixCampusDist(x, z);
    if (campusDist <= 0.001) {
      return phoenixHubOrigin.y;
    }
    const hubBlend = 1 - smoothstep(0, 74, campusDist);

    // 2. Project onto continuous highway centerline
    const proj = projectToCorridor(x, z);
    const absS = Math.abs(proj.s);

    // 3. Colorado River Bridge deck (Mi 238.4..242.8)
    if (Math.abs(proj.mile - 240.6) <= 2.4 && absS <= halfRoad + 1.15) {
      return lerp(proj.roadY, phoenixHubOrigin.y, hubBlend);
    }

    // 4. Highway asphalt ribbon
    if (absS <= halfRoad + 0.55) {
      return lerp(proj.roadY, phoenixHubOrigin.y, hubBlend);
    }

    // 5. Continuous off-road terrain seamlessly blended with highway shoulders & station exit pads!
    let terrainY = evaluateTerrainHeight(x, z, proj.u, proj.roadY, proj.s);
    if (Math.abs(proj.mile - 240.6) <= 4.0) {
      terrainY = Math.max(terrainY, 0.05);
    }

    const offRoadBlend = smoothstep(halfRoad + 0.55, 11.2, absS);
    let y = lerp(proj.roadY, terrainY, offRoadBlend);

    const lot = getStationLotInfo(x, z);
    if (lot.blend > 0.0001) {
      y = lerp(y, lot.targetY, lot.blend);
    }

    y = lerp(y, phoenixHubOrigin.y, hubBlend);
    return Number.isFinite(y) ? y : startFrame.pos.y;
  }

  function getSurfaceType(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return 'asphalt';

    const proj = projectToCorridor(x, z);
    const absS = Math.abs(proj.s);

    if (absS <= halfRoad + 0.85) return 'asphalt';
    if (getPhoenixCampusDist(x, z) <= 0.5) return 'lot';

    const lot = getStationLotInfo(x, z);
    if (lot.onPad) return 'lot';
    if (lot.onRamp) return 'asphalt';

    // Studio City paved urban frontage sidewalks (Mi 0..5.5)
    if (proj.mile <= 5.5 && absS <= 18.0) return 'lot';

    return proj.mile < 108 ? 'dirt' : 'sand';
  }

  // --------------------------------------------------------------------------
  // 11. DYNAMIC SKY DOME, SUN DIRECTIONAL LIGHT & HEMISPHERE LIGHT
  // --------------------------------------------------------------------------
  const sky = createDynamicSkyDome(THREE);
  group.add(sky.mesh);

  const hemiLight = new THREE.HemisphereLight('#a8d0ea', '#566448', 1.05);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff0d2', 1.9);
  sunLight.castShadow = true;
  const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const shadowSz = isMobile ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSz, shadowSz);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 420;
  const frustum = 95;
  sunLight.shadow.camera.left = -frustum;
  sunLight.shadow.camera.right = frustum;
  sunLight.shadow.camera.top = frustum;
  sunLight.shadow.camera.bottom = -frustum;
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.04;
  group.add(sunLight);
  group.add(sunLight.target);

  const ambientFill = new THREE.AmbientLight('#494e52', 0.24);
  group.add(ambientFill);

  const moodKeyframes = [
    {
      t: 0.0,
      zenith: new THREE.Color('#276294'),
      mid: new THREE.Color('#7caacc'),
      horizon: new THREE.Color('#ecd6ba'),
      ground: new THREE.Color('#4a5940'),
      sunColor: new THREE.Color('#fff2cf'),
      lightColor: new THREE.Color('#fff0d2'),
      lightInt: 1.92,
      hemiSky: new THREE.Color('#a4cfe8'),
      hemiGnd: new THREE.Color('#5a6a4a'),
      hemiInt: 1.04,
      fogColor: new THREE.Color('#ced8d8'),
      fogDensity: 0.00054,
      cloudTint: new THREE.Color('#faf6ee'),
      cloudOpacity: 0.36,
      rays: 0.16,
      stars: 0.0,
      sunElev: 0.32,
      sunAzim: 0.22
    },
    {
      t: 0.35,
      zenith: new THREE.Color('#195d88'),
      mid: new THREE.Color('#4c9eb8'),
      horizon: new THREE.Color('#dce3cf'),
      ground: new THREE.Color('#8c6b4c'),
      sunColor: new THREE.Color('#fff7de'),
      lightColor: new THREE.Color('#fff5da'),
      lightInt: 2.15,
      hemiSky: new THREE.Color('#92d0e4'),
      hemiGnd: new THREE.Color('#c28a58'),
      hemiInt: 1.12,
      fogColor: new THREE.Color('#d9cab2'),
      fogDensity: 0.00048,
      cloudTint: new THREE.Color('#faf6ed'),
      cloudOpacity: 0.28,
      rays: 0.10,
      stars: 0.0,
      sunElev: 0.92,
      sunAzim: 0.78
    },
    {
      t: 0.72,
      zenith: new THREE.Color('#204a5e'),
      mid: new THREE.Color('#c85c3a'),
      horizon: new THREE.Color('#f8ba62'),
      ground: new THREE.Color('#5a2f26'),
      sunColor: new THREE.Color('#ffe394'),
      lightColor: new THREE.Color('#ffa852'),
      lightInt: 2.1,
      hemiSky: new THREE.Color('#ef8e54'),
      hemiGnd: new THREE.Color('#6b362b'),
      hemiInt: 0.96,
      fogColor: new THREE.Color('#e39356'),
      fogDensity: 0.00062,
      cloudTint: new THREE.Color('#f08243'),
      cloudOpacity: 0.54,
      rays: 0.44,
      stars: 0.0,
      sunElev: 0.24,
      sunAzim: 0.32
    },
    {
      t: 1.0,
      zenith: new THREE.Color('#0d152b'),
      mid: new THREE.Color('#2c2346'),
      horizon: new THREE.Color('#c4534b'),
      ground: new THREE.Color('#1c1522'),
      sunColor: new THREE.Color('#ff8066'),
      lightColor: new THREE.Color('#8c9fd9'),
      lightInt: 0.88,
      hemiSky: new THREE.Color('#50548c'),
      hemiGnd: new THREE.Color('#2d212b'),
      hemiInt: 0.76,
      fogColor: new THREE.Color('#1f1d34'),
      fogDensity: 0.00060,
      cloudTint: new THREE.Color('#783a4b'),
      cloudOpacity: 0.34,
      rays: 0.0,
      stars: 0.96,
      sunElev: -0.06,
      sunAzim: 0.18
    }
  ];

  const skyFogColor = new THREE.Color('#ced8d8');
  const sunDirVec = new THREE.Vector3(1, 0.3, 0.2).normalize();
  let elapsed = 0;

  function getIsNight(t) {
    return t > 0.85;
  }

  // --------------------------------------------------------------------------
  // 12. PUBLIC WORLD API & FRAME UPDATE LOOP
  // --------------------------------------------------------------------------
  const worldApi = {
    group,
    spline,
    totalMiles: TOTAL_MILES,
    roadWidth: ROAD_WIDTH,
    getPointAtMile,
    getTFromMile,
    getMileFromT,
    getGroundY,
    getSurfaceType,
    stationPads,
    pitStopZones,
    stops: STOPS,
    phoenixHubOrigin,
    phoenixEntryHeading,
    phoenixPlateauHalfSize: PHOENIX_CAMPUS_HALF,
    isNight: false,
    getIsNight,
    skyFogColor,

    update(dt, t = 0, cameraPos = null) {
      const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
      elapsed += safeDt;
      const clampedT = clamp(t, 0, 1);
      worldApi.isNight = clampedT > 0.85;

      let k0 = moodKeyframes[0];
      let k1 = moodKeyframes[moodKeyframes.length - 1];
      for (let i = 0; i < moodKeyframes.length - 1; i++) {
        if (clampedT >= moodKeyframes[i].t && clampedT <= moodKeyframes[i + 1].t) {
          k0 = moodKeyframes[i];
          k1 = moodKeyframes[i + 1];
          break;
        }
      }
      const spanT = Math.max(0.0001, k1.t - k0.t);
      const localAlpha = smoothstep(0, 1, (clampedT - k0.t) / spanT);

      sky.uniforms.uZenithColor.value.copy(k0.zenith).lerp(k1.zenith, localAlpha);
      sky.uniforms.uMidColor.value.copy(k0.mid).lerp(k1.mid, localAlpha);
      sky.uniforms.uHorizonColor.value.copy(k0.horizon).lerp(k1.horizon, localAlpha);
      sky.uniforms.uGroundColor.value.copy(k0.ground).lerp(k1.ground, localAlpha);
      sky.uniforms.uSunColor.value.copy(k0.sunColor).lerp(k1.sunColor, localAlpha);
      sky.uniforms.uCloudTint.value.copy(k0.cloudTint).lerp(k1.cloudTint, localAlpha);
      sky.uniforms.uCloudOpacity.value = lerp(k0.cloudOpacity, k1.cloudOpacity, localAlpha);
      sky.uniforms.uRayStrength.value = lerp(k0.rays, k1.rays, localAlpha);
      sky.uniforms.uStarStrength.value = lerp(k0.stars, k1.stars, localAlpha);
      sky.uniforms.uTime.value = elapsed;

      const elev = lerp(k0.sunElev, k1.sunElev, localAlpha);
      const azim = lerp(k0.sunAzim, k1.sunAzim, localAlpha);
      sunDirVec.set(
        Math.cos(elev) * Math.cos(azim),
        Math.sin(elev),
        Math.cos(elev) * Math.sin(azim)
      ).normalize();
      sky.uniforms.uSunDir.value.copy(sunDirVec);

      sunLight.color.copy(k0.lightColor).lerp(k1.lightColor, localAlpha);
      sunLight.intensity = lerp(k0.lightInt, k1.lightInt, localAlpha);
      hemiLight.color.copy(k0.hemiSky).lerp(k1.hemiSky, localAlpha);
      hemiLight.groundColor.copy(k0.hemiGnd).lerp(k1.hemiGnd, localAlpha);
      hemiLight.intensity = lerp(k0.hemiInt, k1.hemiInt, localAlpha);

      const anchor = cameraPos || getFrameAtT(clampedT).pos;
      sky.mesh.position.copy(anchor);

      const lightDirY = Math.max(sunDirVec.y, 0.34);
      sunLight.target.position.set(anchor.x, Math.min(anchor.y, 28), anchor.z);
      sunLight.position.set(
        anchor.x + sunDirVec.x * 165,
        Math.min(anchor.y, 28) + lightDirY * 165,
        anchor.z + sunDirVec.z * 165
      );
      sunLight.target.updateMatrixWorld();

      skyFogColor.copy(k0.fogColor).lerp(k1.fogColor, localAlpha);
      const altitudeEase = lerp(1.0, 0.28, smoothstep(120, 480, anchor.y));
      const fogDensity = lerp(k0.fogDensity, k1.fogDensity, localAlpha) * altitudeEase;
      const parentScene = group.parent;
      if (parentScene && parentScene.isScene) {
        if (!parentScene.fog) {
          parentScene.fog = new THREE.FogExp2(skyFogColor.getHex(), fogDensity);
        } else if (parentScene.fog.isFogExp2) {
          parentScene.fog.color.copy(skyFogColor);
          parentScene.fog.density = fogDensity;
        } else if (parentScene.fog.isFog) {
          parentScene.fog.color.copy(skyFogColor);
        }
      }

      // Reveal Phoenix outer skyline only once descending into Phoenix Valley (Mi 375+, x >= 4350)
      // so giant skyscrapers NEVER loom behind Historic Wickenburg (Mi 349.8)! (P1-8 fix!)
      const skylineReveal = smoothstep(4345, 4520, anchor.x);
      skylineGroup.visible = skylineReveal > 0.01;
      if (skylineGroup.visible) {
        skylineGroup.position.y = lerp(-95, 0, skylineReveal);
      }

      const nightGlow = smoothstep(0.84, 0.97, clampedT);
      for (let i = 0; i < emissiveMats.length; i++) {
        const entry = emissiveMats[i];
        entry.mat.emissiveIntensity = lerp(entry.day, entry.night, nightGlow);
      }

      const flash = 0.55 + 1.35 * (0.5 + 0.5 * Math.sin(elapsed * 5.2));
      for (let i = 0; i < flashingMats.length; i++) {
        flashingMats[i].emissiveIntensity = flash;
      }

      for (let i = 0; i < turbineData.length; i++) {
        const td = turbineData[i];
        td.phase += td.speed * safeDt;
        const offsetFwd = 1.9 * td.scale;
        dummy.position.set(
          td.x + Math.sin(td.yaw) * offsetFwd,
          td.y,
          td.z + Math.cos(td.yaw) * offsetFwd
        );
        dummy.rotation.set(0, td.yaw, td.phase);
        dummy.scale.setScalar(td.scale);
        dummy.updateMatrix();
        turbineRotors.setMatrixAt(i, dummy.matrix);
      }
      turbineRotors.instanceMatrix.needsUpdate = true;

      riverShader.uniforms.uTime.value = elapsed;
      riverShader.uniforms.uSunColor.value.copy(sky.uniforms.uSunColor.value);
      riverShader.uniforms.uSunDir.value.copy(sunDirVec);
    }
  };

  worldApi.update(0.016, 0, getPointAtMile(0).pos);

  return worldApi;
}

// site/js/world-terrain.js
// v3.0 AAA Photorealistic Free-Roam 406.2-mile LA (Studio City) -> Phoenix Continuous 3D World (Three.js 0.170.0 ESM)
// Real SoCal Ventura Blvd -> Burbank -> San Gorgonio -> Coachella -> Colorado River -> Quartzsite -> Scenic US-60 Wickenburg -> Phoenix
// Full Sobel PBR materials (pbr-materials.js), GPU-instanced botanical flora w/ wind sway (foliage-pro.js),
// Gerstner/caustic Colorado River water (atmosphere-water.js), zero-clip signage (sign-factory.js),
// clean flat stationPads handoff for walkable-interiors.js, C1-continuous getGroundY(x, z),
// getSurfaceType(x, z), pitStopZones, and 420x420 dead-flat Phoenix Metro Campus!

import { createPBRMaterialLibrary } from './pbr-materials.js';
import { createFoliageBuilders } from './foliage-pro.js';
import { createRealisticWater } from './atmosphere-water.js';
import { drawFittedText, createArchitecturalSignTexture } from './sign-factory.js';

export const TOTAL_MILES = 406.2;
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

export const WORLD_STOPS = STOPS;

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
  if (uvs) {
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    merged.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  }
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

// Guarantee uv1 exists on any geometry using a PBR aoMap (Three.js r170 default aoMap channel)
function ensureUv1(geo) {
  if (!geo || !geo.getAttribute) return geo;
  const uv = geo.getAttribute('uv');
  if (uv && !geo.getAttribute('uv1')) {
    geo.setAttribute('uv1', uv);
  }
  return geo;
}

// Collapse hundreds of static architectural sub-meshes into 1 draw call per unique material
// (cuts Studio City + Wickenburg draw calls by ~25x while keeping 100% identical 3D geometry & shadows!)
function batchStaticGroupByMaterial(THREE, rootGroup) {
  rootGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const buckets = new Map();
  const toRemove = [];

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || !obj.geometry || !obj.material || Array.isArray(obj.material)) return;
    relMat.multiplyMatrices(invRoot, obj.matrixWorld);
    if (relMat.determinant() <= 0) return;

    const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: obj.material, castShadow: obj.castShadow, receiveShadow: obj.receiveShadow, geos: [] };
      buckets.set(key, bucket);
    }
    const cloned = obj.geometry.clone();
    cloned.applyMatrix4(relMat);
    bucket.geos.push(cloned);
    toRemove.push(obj);
  });

  if (toRemove.length === 0) return rootGroup;

  // Clear old unbatched hierarchy cleanly
  while (rootGroup.children.length > 0) {
    rootGroup.remove(rootGroup.children[0]);
  }
  for (const oldMesh of toRemove) {
    if (oldMesh.geometry) oldMesh.geometry.dispose();
  }

  let idx = 0;
  for (const bucket of buckets.values()) {
    const mergedGeo = ensureUv1(mergeGeometries(THREE, bucket.geos));
    const batchedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    batchedMesh.castShadow = bucket.castShadow;
    batchedMesh.receiveShadow = bucket.receiveShadow;
    batchedMesh.name = `${rootGroup.name || 'StaticBatch'}_${idx++}`;
    rootGroup.add(batchedMesh);
  }
  return rootGroup;
}

// Defensive adapter over ./pbr-materials.js (createPBRMaterialLibrary)
function initWorldPBR(THREE) {
  let lib = null;
  try {
    if (typeof createPBRMaterialLibrary === 'function') {
      lib = createPBRMaterialLibrary(THREE);
    }
  } catch (err) {
    console.warn('[world-terrain] pbr-materials init fallback:', err?.message || err);
  }

  function getTexBundle(name) {
    if (!lib) return null;
    if (lib.textures && lib.textures[name]) return lib.textures[name];
    const base = (lib.materials && lib.materials[name]) || lib[name];
    if (!base) return null;
    return {
      map: base.map || null,
      normalMap: base.normalMap || null,
      roughnessMap: base.roughnessMap || null,
      aoMap: base.aoMap || null
    };
  }

  function cloneTextureWithRepeat(tex, rx, ry) {
    if (!tex) return null;
    const c = tex.clone();
    c.wrapS = THREE.RepeatWrapping;
    c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(rx, ry);
    c.needsUpdate = true;
    return c;
  }

  function getMat(name, overrides = {}) {
    const hasRepeat = Array.isArray(overrides.repeat) && overrides.repeat.length === 2;
    if (lib) {
      try {
        if (hasRepeat && typeof lib.createTiledVariant === 'function') {
          const { repeat, ...rest } = overrides;
          const m = lib.createTiledVariant(name, repeat[0], repeat[1], rest);
          if (m) return m;
        }
        if (typeof lib.get === 'function') {
          const m = lib.get(name, overrides);
          if (m) return m;
        }
      } catch (_) {
        // fall through to manual clone
      }
      const base = (lib.materials && lib.materials[name]) || lib[name];
      if (base && typeof base.clone === 'function') {
        const m = base.clone();
        if (hasRepeat) {
          const [rx, ry] = overrides.repeat;
          if (m.map) m.map = cloneTextureWithRepeat(m.map, rx, ry);
          if (m.normalMap) m.normalMap = cloneTextureWithRepeat(m.normalMap, rx, ry);
          if (m.roughnessMap) m.roughnessMap = cloneTextureWithRepeat(m.roughnessMap, rx, ry);
          if (m.aoMap) m.aoMap = cloneTextureWithRepeat(m.aoMap, rx, ry);
        }
        if (overrides.color !== undefined) m.color = new THREE.Color(overrides.color);
        if (overrides.roughness !== undefined) m.roughness = overrides.roughness;
        if (overrides.metalness !== undefined) m.metalness = overrides.metalness;
        if (overrides.normalScale !== undefined && m.normalScale) {
          const ns = overrides.normalScale;
          if (typeof ns === 'number') m.normalScale.set(ns, ns);
          else if (Array.isArray(ns)) m.normalScale.set(ns[0], ns[1]);
        }
        if (overrides.opacity !== undefined) m.opacity = overrides.opacity;
        if (overrides.transparent !== undefined) m.transparent = overrides.transparent;
        if (overrides.side !== undefined) m.side = overrides.side;
        return m;
      }
    }
    const fallbackColors = {
      asphaltRoad: '#36383d',
      asphaltLot: '#43454a',
      concreteCurb: '#c9c5bc',
      concreteGarage: '#8e8c87',
      stuccoStudioCity: '#ece5d8',
      stuccoDesert: '#d8b287',
      sandstoneStriated: '#b85c3a',
      redBrickMasonry: '#9c4834',
      splitFaceBlock: '#9f988c',
      brushedCopper: '#b8623d',
      brushedSteel: '#9ea7af',
      darkBasalt: '#33363b',
      woodTimber: '#6d4429',
      clearcoatGlass: '#3b5c70'
    };
    const isGlass = name === 'clearcoatGlass';
    return new THREE.MeshStandardMaterial({
      color: overrides.color || fallbackColors[name] || '#a8a299',
      roughness: overrides.roughness ?? (isGlass ? 0.12 : 0.84),
      metalness: overrides.metalness ?? (name === 'brushedSteel' || name === 'brushedCopper' ? 0.72 : 0.06),
      transparent: overrides.transparent ?? isGlass,
      opacity: overrides.opacity ?? (isGlass ? 0.45 : 1.0)
    });
  }

  return { lib, getTexBundle, getMat, cloneTextureWithRepeat };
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

function createTerracottaTileTextures(THREE) {
  const map = makeCanvasTexture(
    THREE,
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#a84d32';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(31415);
      const cols = 16;
      const rows = 8;
      const cw = w / cols;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw;
          const y = r * rh;
          const hueShift = Math.floor((rand() - 0.5) * 28);
          const rCol = clamp(176 + hueShift, 128, 212);
          const gCol = clamp(82 + Math.floor(hueShift * 0.55), 56, 118);
          const bCol = clamp(52 + Math.floor(hueShift * 0.35), 34, 82);
          const grad = ctx.createLinearGradient(x, y, x + cw, y);
          grad.addColorStop(0.0, `rgb(${Math.max(40, rCol - 54)},${Math.max(24, gCol - 32)},${Math.max(18, bCol - 20)})`);
          grad.addColorStop(0.45, `rgb(${rCol},${gCol},${bCol})`);
          grad.addColorStop(0.75, `rgb(${Math.min(238, rCol + 22)},${Math.min(162, gCol + 16)},${Math.min(126, bCol + 12)})`);
          grad.addColorStop(1.0, `rgb(${Math.max(38, rCol - 62)},${Math.max(20, gCol - 36)},${Math.max(16, bCol - 24)})`);
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, cw, rh - 2);
          // Overlapping clay lip shadow at tile bottom
          ctx.fillStyle = 'rgba(34, 14, 10, 0.42)';
          ctx.fillRect(x, y + rh - 5, cw, 5);
        }
      }
      for (let i = 0; i < 3600; i++) {
        const v = rand() > 0.5 ? 235 : 42;
        ctx.fillStyle = `rgba(${v},${Math.floor(v * 0.7)},${Math.floor(v * 0.55)},0.06)`;
        ctx.fillRect(rand() * w, rand() * h, 2, 2);
      }
    },
    { repeatX: 3, repeatY: 1.5, anisotropy: 8 }
  );

  const bumpMap = makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#404040';
      ctx.fillRect(0, 0, w, h);
      const cols = 16;
      const rows = 8;
      const cw = w / cols;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw;
          const y = r * rh;
          const grad = ctx.createLinearGradient(x, y, x + cw, y);
          grad.addColorStop(0, '#383838');
          grad.addColorStop(0.5, '#eaeaea');
          grad.addColorStop(1, '#303030');
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, cw, rh - 2);
          ctx.fillStyle = '#181818';
          ctx.fillRect(x, y + rh - 2, cw, 2);
        }
      }
    },
    { linear: true, repeatX: 3, repeatY: 1.5, anisotropy: 4 }
  );

  return { map, bumpMap };
}

function createStripedAwningTexture(THREE, baseColor = '#21543d', stripeColor = '#f4efe4') {
  return makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, w, h);
      const stripes = 8;
      const sw = w / stripes;
      ctx.fillStyle = stripeColor;
      for (let i = 0; i < stripes; i += 2) {
        ctx.fillRect(i * sw, 0, sw * 0.88, h);
      }
      // Subtle woven canvas texture
      ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
      for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
      // Darker underside lip gradient
      const g = ctx.createLinearGradient(0, h * 0.72, 0, h);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.24)');
      ctx.fillStyle = g;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
    },
    { repeatX: 2, repeatY: 1, anisotropy: 4 }
  );
}

function createWarmStorefrontInteriorTexture(THREE, cfg = {}) {
  return makeCanvasTexture(
    THREE,
    512,
    256,
    (ctx, w, h) => {
      const topCol = cfg.top || '#3b2c22';
      const midCol = cfg.mid || '#8a623c';
      const botCol = cfg.bot || '#4a3526';
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, topCol);
      grad.addColorStop(0.55, midCol);
      grad.addColorStop(1, botCol);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Warm backlit pendant lamp halos
      for (let i = 0; i < 4; i++) {
        const lx = w * (0.14 + i * 0.24);
        const ly = h * 0.26;
        const rg = ctx.createRadialGradient(lx, ly, 4, lx, ly, 68);
        rg.addColorStop(0, 'rgba(255, 240, 198, 0.92)');
        rg.addColorStop(0.38, 'rgba(255, 206, 134, 0.45)');
        rg.addColorStop(1, 'rgba(255, 180, 96, 0.0)');
        ctx.fillStyle = rg;
        ctx.fillRect(lx - 72, ly - 72, 144, 144);
        ctx.fillStyle = '#241c16';
        ctx.fillRect(lx - 1.5, 0, 3, ly - 8);
        ctx.fillStyle = '#fff5d8';
        ctx.beginPath();
        ctx.arc(lx, ly, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Warm wood café/bistro wall shelving & espresso counter silhouettes
      ctx.fillStyle = 'rgba(34, 24, 18, 0.48)';
      ctx.fillRect(0, h * 0.68, w, h * 0.32);
      ctx.fillStyle = 'rgba(232, 198, 146, 0.34)';
      ctx.fillRect(24, h * 0.50, w - 48, 8);
      ctx.fillRect(24, h * 0.38, w - 48, 6);
      const rand = mulberry32(cfg.seed || 707);
      for (let x = 36; x < w - 44; x += 26) {
        const bh = 12 + rand() * 18;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(250, 224, 178, 0.42)' : 'rgba(66, 44, 28, 0.55)';
        ctx.fillRect(x, h * 0.50 - bh, 12, bh);
      }
    },
    { anisotropy: 4 }
  );
}

function parseFontPxAndStyle(fontStr, defaultPx = 44) {
  if (!fontStr || typeof fontStr !== 'string') {
    return { px: defaultPx, weight: '800', family: '"Space Grotesk", "Inter", system-ui, sans-serif' };
  }
  const m = fontStr.match(/^(?:(italic|oblique)\s+)?(?:(bold|bolder|lighter|\d{3})\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/i);
  if (!m) {
    return { px: defaultPx, weight: '800', family: '"Space Grotesk", "Inter", system-ui, sans-serif' };
  }
  return {
    px: parseFloat(m[3]) || defaultPx,
    weight: m[2] || '800',
    family: m[4] || '"Space Grotesk", "Inter", system-ui, sans-serif'
  };
}

function createSignTexture(THREE, cfg) {
  const w = cfg.width || 1024;
  const h = cfg.height || 384;
  const scaleX = w / (cfg.baseWidth || w);
  const scaleY = h / (cfg.baseHeight || h);

  return makeCanvasTexture(
    THREE,
    w,
    h,
    (ctx) => {
      ctx.fillStyle = cfg.bg || '#0f6040';
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural metallic/enamel micro-grain so signs never look flat
      const grainGrad = ctx.createLinearGradient(0, 0, 0, h);
      grainGrad.addColorStop(0, 'rgba(255,255,255,0.06)');
      grainGrad.addColorStop(0.45, 'rgba(255,255,255,0.0)');
      grainGrad.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = grainGrad;
      ctx.fillRect(0, 0, w, h);

      if (cfg.headerBg) {
        ctx.fillStyle = cfg.headerBg;
        ctx.fillRect(0, 0, w, h * (cfg.headerRatio || 0.28));
      }

      if (cfg.stripes) {
        ctx.save();
        ctx.fillStyle = cfg.stripeColor || '#c82824';
        for (let x = -h; x < w + h; x += Math.max(32, Math.round(44 * scaleX))) {
          const sw = Math.max(16, Math.round(22 * scaleX));
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + sw, 0);
          ctx.lineTo(x + sw - h * 0.5, h);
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

      const bw = cfg.borderWidth || Math.max(8, Math.round(h * 0.045));
      if (cfg.border !== false) {
        ctx.strokeStyle = cfg.borderColor || '#faf4e6';
        ctx.lineWidth = bw;
        const pad = bw * 0.9;
        ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
      }

      if (cfg.drawExtra) {
        ctx.save();
        if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
        cfg.drawExtra(ctx, cfg.baseWidth || w, cfg.baseHeight || h);
        ctx.restore();
      }

      // Guaranteed >= 10% side margins + sign-factory drawFittedText auto-fit (ZERO clipping!)
      const padLeft = w * (cfg.safeLeftRatio ?? 0.10);
      const padRight = w * (cfg.safeRightRatio ?? 0.10);

      for (const line of cfg.lines || []) {
        const parsed = parseFontPxAndStyle(line.font, Math.round(h * 0.22));
        const maxFontPx = Math.round(parsed.px * scaleY);
        const cx = w * (line.x ?? 0.5);
        const cy = h * (line.y ?? 0.5);
        // Compute tight symmetric safe box around cx inside [padLeft, w - padRight]
        const distLeft = Math.max(40, cx - padLeft);
        const distRight = Math.max(40, w - padRight - cx);
        const maxWidth = line.maxWidthRatio
          ? w * line.maxWidthRatio
          : Math.min(distLeft, distRight) * 2;

        if (typeof drawFittedText === 'function') {
          drawFittedText(ctx, line.text, cx, cy, maxWidth, maxFontPx, {
            color: line.color || '#faf6ee',
            weight: parsed.weight,
            fontFamily: parsed.family,
            align: line.align || 'center',
            baseline: 'middle',
            shadowColor: 'rgba(0,0,0,0.32)',
            shadowBlur: 3,
            shadowOffsetY: 2
          });
        } else {
          ctx.save();
          ctx.fillStyle = line.color || '#faf6ee';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          let px = maxFontPx;
          ctx.font = `${parsed.weight} ${px}px ${parsed.family}`;
          const mW = ctx.measureText(line.text).width;
          if (mW > maxWidth && mW > 0) {
            px = Math.max(12, Math.floor(px * (maxWidth / mW)));
            ctx.font = `${parsed.weight} ${px}px ${parsed.family}`;
          }
          ctx.fillText(line.text, cx, cy);
          ctx.restore();
        }
      }
    },
    { anisotropy: 16 }
  );
}

function createArchitecturalSignBoard(THREE, cfg) {
  if (typeof createArchitecturalSignTexture === 'function') {
    try {
      const signCfg = {
        title: cfg.title || '',
        subtitle: cfg.subtitle || '',
        badge: cfg.badge || '',
        bgColor: cfg.bgColor || '#1e272c',
        accentColor: cfg.accentColor || '#e2bd7c',
        textColor: cfg.textColor || '#faf6ec',
        bezelColor: cfg.bezelColor || '#3c4348',
        paddingX: cfg.paddingX ?? 0.11,
        paddingY: cfg.paddingY ?? 0.14
      };
      if (cfg.meshWidth && cfg.meshHeight) {
        signCfg.meshWidth = cfg.meshWidth;
        signCfg.meshHeight = cfg.meshHeight;
        signCfg.targetLong = cfg.targetLong || 1280;
      } else {
        signCfg.width = cfg.width || 1024;
        signCfg.height = cfg.height || 224;
      }
      const tex = createArchitecturalSignTexture(THREE, signCfg);
      if (tex) return tex;
    } catch (_) {
      // fallback cleanly below
    }
  }
  const lines = [];
  if (cfg.subtitle) {
    lines.push({ text: cfg.title || '', y: 0.40, color: cfg.textColor || '#faf6ec', font: '900 54px "Space Grotesk", sans-serif' });
    lines.push({ text: cfg.subtitle, y: 0.76, color: cfg.accentColor || '#e2bd7c', font: '700 28px "Inter", sans-serif' });
  } else {
    lines.push({ text: cfg.title || '', y: 0.52, color: cfg.textColor || '#faf6ec', font: '900 62px "Space Grotesk", sans-serif' });
  }
  return createSignTexture(THREE, {
    width: cfg.width || 1024,
    height: cfg.height || 224,
    bg: cfg.bgColor || '#1e272c',
    borderColor: cfg.accentColor || '#e2bd7c',
    borderWidth: 10,
    lines
  });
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
// LEAN 60-FPS INSTANCED STRUCTURAL & GEOLOGICAL GEOMETRIES
// (100% of trees, palms, saguaros, shrubs & boulders now come from ./foliage-pro.js!)
// ============================================================================

function buildTurbineRotorGeometry(THREE) {
  const parts = [];
  const hub = new THREE.ConeGeometry(0.95, 2.2, 10);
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
          { rTop: 22, rBot: 37, h: 16, y: 0, segs: 16 },
          { rTop: 15, rBot: 21.5, h: 15, y: 15, segs: 16 },
          { rTop: 11, rBot: 14.8, h: 9, y: 29, segs: 14 }
        ]
      : [
          { rTop: 28, rBot: 45, h: 14, y: 0, segs: 18 },
          { rTop: 19, rBot: 27.5, h: 18, y: 13, segs: 16 },
          { rTop: 12, rBot: 18.2, h: 12, y: 30, segs: 16 },
          { rTop: 7, rBot: 11.2, h: 7, y: 41, segs: 14 }
        ];

  const totalH = variant === 0 ? 38 : 48;
  for (const tier of tiers) {
    const g = new THREE.CylinderGeometry(tier.rTop, tier.rBot, tier.h, tier.segs, 3);
    g.translate(0, tier.y + tier.h * 0.5, 0);
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const strataLedge = 1.0 + 0.045 * Math.sin(vy * 0.65 + variant * 1.1);
      const warp =
        (0.84 + 0.22 * Math.sin(ang * 3 + variant * 1.7) + 0.11 * Math.cos(ang * 5 - 0.8) + 0.05 * Math.sin(ang * 7 + vy * 0.14)) *
        strataLedge;
      pos.setX(i, vx * warp);
      pos.setZ(i, vz * warp);
      if (uv) {
        uv.setX(i, ((ang + Math.PI) / (Math.PI * 2)) * 3.0);
        uv.setY(i, clamp(vy / totalH, 0, 1) * 1.5);
      }
    }
    g.computeVertexNormals();
    parts.push(g);
  }
  return ensureUv1(mergeGeometries(THREE, parts));
}

function buildMountainRangeMesh(THREE, opts) {
  const {
    width,
    depth,
    peaks,
    baseColor,
    midColor,
    topColor,
    seed,
    texture = null,
    bumpMap = null,
    normalMap = null,
    roughnessMap = null
  } = opts;
  const segX = 48;
  const segZ = 24;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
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
    if (uv) {
      uv.setXY(i, (x + width * 0.5) / 85, (z + depth * 0.5) / 85);
    }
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
  ensureUv1(geo);

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: texture || null,
    normalMap: normalMap || null,
    normalScale: normalMap ? new THREE.Vector2(1.15, 1.15) : new THREE.Vector2(1, 1),
    bumpMap: !normalMap && bumpMap ? bumpMap : null,
    bumpScale: !normalMap && bumpMap ? 1.4 : 0,
    roughnessMap: roughnessMap || null,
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

function buildOverheadHighwayGantry(THREE, signTex, spanWidth = 22, clearanceY = 9.2, pbr = null) {
  const g = new THREE.Group();
  const steelMat = pbr
    ? pbr.getMat('brushedSteel', { color: '#adb6bd', roughness: 0.36, metalness: 0.74, repeat: [1, 4] })
    : new THREE.MeshStandardMaterial({ color: '#9ca5ac', metalness: 0.58, roughness: 0.38 });
  const concreteBaseMat = pbr
    ? pbr.getMat('concreteCurb', { color: '#c8c3ba', roughness: 0.86 })
    : new THREE.MeshStandardMaterial({ color: '#c4bfb6', roughness: 0.86 });

  const poleH = clearanceY + 2.5;
  const poleGeo = ensureUv1(new THREE.CylinderGeometry(0.32, 0.40, poleH, 10));
  const baseGeo = ensureUv1(new THREE.BoxGeometry(1.15, 1.05, 1.15));
  for (const side of [-1, 1]) {
    const px = side * spanWidth * 0.5;
    const pole = new THREE.Mesh(poleGeo, steelMat);
    pole.position.set(px, poleH * 0.5, 0);
    pole.castShadow = true;
    const pedestal = new THREE.Mesh(baseGeo, concreteBaseMat);
    pedestal.position.set(px, 0.52, 0);
    g.add(pole, pedestal);
  }

  // Dual truss horizontal chords + galvanized diagonal lattice bracing
  const chordGeo = ensureUv1(new THREE.BoxGeometry(spanWidth + 1.0, 0.36, 0.36));
  const topChord = new THREE.Mesh(chordGeo, steelMat);
  topChord.position.set(0, clearanceY + 1.72, 0);
  const botChord = new THREE.Mesh(chordGeo, steelMat);
  botChord.position.set(0, clearanceY + 0.32, 0);
  g.add(topChord, botChord);

  const strutParts = [];
  const bayCount = 10;
  const bayW = spanWidth / bayCount;
  for (let i = 0; i < bayCount; i++) {
    const xMid = -spanWidth * 0.5 + (i + 0.5) * bayW;
    const diag = new THREE.BoxGeometry(0.11, 1.75, 0.11);
    diag.rotateZ(i % 2 === 0 ? 0.62 : -0.62);
    diag.translate(xMid, clearanceY + 1.02, 0);
    strutParts.push(diag);
  }
  const strutsMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, strutParts)), steelMat);
  g.add(strutsMesh);

  // Strict >= 0.07 clearance between beams, backing boxes, and sign planes (ZERO Z-fighting!)
  const signBackMat = pbr
    ? pbr.getMat('brushedSteel', { color: '#313a40', roughness: 0.52, metalness: 0.48 })
    : new THREE.MeshStandardMaterial({ color: '#2b3438', roughness: 0.6, metalness: 0.3 });
  const signBackFront = new THREE.Mesh(new THREE.BoxGeometry(12.8, 3.85, 0.22), signBackMat);
  signBackFront.position.set(0, clearanceY + 1.0, -0.44);
  const signBackRear = new THREE.Mesh(new THREE.BoxGeometry(12.8, 3.85, 0.22), signBackMat);
  signBackRear.position.set(0, clearanceY + 1.0, 0.44);
  g.add(signBackFront, signBackRear);

  const signFaceMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.38,
    metalness: 0.06,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: signTex,
    emissiveIntensity: 0.18
  });
  const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(12.45, 3.58), signFaceMat);
  frontFace.position.set(0, clearanceY + 1.0, -0.62);
  frontFace.rotation.y = Math.PI;
  const backFace = new THREE.Mesh(new THREE.PlaneGeometry(12.45, 3.58), signFaceMat);
  backFace.position.set(0, clearanceY + 1.0, 0.62);
  g.add(frontFace, backFace);

  return g;
}

/**
 * Clean, wide, dead-flat paved stationPad + real sweeping curved asphalt off-ramp & on-ramp
 * + authentic Caltrans/ADOT green exit gore sign!
 * ZERO placeholder buildings/canopies on the pad — left 100% clear for walkable-interiors.js!
 * Local frame (positioned at pad world center with rotation.y = pad.heading):
 *   local +X = toward highway (+32 is highway-facing pad edge; highway edge is at +40)
 *   local -X = away from highway (-32 is far back edge of pad)
 *   local Z  = along highway (-37..+37)
 *   local Y  = 0.0 is the EXACT top concrete surface of the flat station pad!
 */
function buildStationExitPad(THREE, cfg, padTextures, rampMat, emissiveMats, pbr = null) {
  const g = new THREE.Group();
  const halfW = STATION_PAD_WIDTH * 0.5;   // 32
  const halfL = STATION_PAD_LENGTH * 0.5;  // 37
  const hwyEdgeX = halfW + STATION_GORE_WIDTH; // +40 (highway edge)

  const pbrConcreteTex = pbr ? pbr.getTexBundle('concreteCurb') : null;
  const pbrLotTex = pbr ? pbr.getTexBundle('asphaltLot') : null;
  const padNormalMap = pbrConcreteTex?.normalMap
    ? pbr.cloneTextureWithRepeat(pbrConcreteTex.normalMap, 6, 7)
    : null;
  const padRoughMap = pbrConcreteTex?.roughnessMap
    ? pbr.cloneTextureWithRepeat(pbrConcreteTex.roughnessMap, 6, 7)
    : null;

  // 1. Dead-flat 64m x 74m concrete/asphalt station pad (top face at exact local y = 0.00!)
  const padMat = new THREE.MeshStandardMaterial({
    map: padTextures.map,
    normalMap: padNormalMap || null,
    normalScale: padNormalMap ? new THREE.Vector2(0.75, 0.75) : new THREE.Vector2(1, 1),
    bumpMap: !padNormalMap ? padTextures.bumpMap : null,
    bumpScale: !padNormalMap ? 0.05 : 0,
    roughnessMap: padRoughMap || null,
    roughness: 0.84,
    metalness: 0.04
  });
  const padSlab = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(STATION_PAD_WIDTH, 0.72, STATION_PAD_LENGTH)), padMat);
  padSlab.position.set(0, -0.36, 0);
  padSlab.receiveShadow = true;
  g.add(padSlab);

  // Clean front apron connector bridging highway frontage (local X: +32..+39.8) w/ real pbr.asphaltLot!
  const apronMat = pbr && pbrLotTex
    ? pbr.getMat('asphaltLot', { color: '#707378', repeat: [2, 5], roughness: 0.86 })
    : new THREE.MeshStandardMaterial({ color: '#646669', roughness: 0.88 });
  const frontApron = new THREE.Mesh(
    ensureUv1(new THREE.BoxGeometry(STATION_GORE_WIDTH - 0.1, 0.4, 24.0)),
    apronMat
  );
  frontApron.position.set(halfW + STATION_GORE_WIDTH * 0.5 - 0.05, -0.205, 0);
  frontApron.receiveShadow = true;
  g.add(frontApron);

  // Concrete perimeter curbs on far back & outer side wings (leaving ramps & frontage open!)
  const curbMat = pbr
    ? pbr.getMat('concreteCurb', { color: '#dad6ce', repeat: [1, 14], roughness: 0.84 })
    : new THREE.MeshStandardMaterial({ color: '#d8d4cc', roughness: 0.82 });
  const backCurb = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.55, 0.2, STATION_PAD_LENGTH)), curbMat);
  backCurb.position.set(-halfW - 0.28, 0.08, 0);
  const sideCurbA = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(STATION_PAD_WIDTH - 22, 0.2, 0.55)), curbMat);
  sideCurbA.position.set(-11, 0.08, -halfL - 0.28);
  const sideCurbB = sideCurbA.clone();
  sideCurbB.position.z = halfL + 0.28;
  g.add(backCurb, sideCurbA, sideCurbB);

  // 2. Real Sweeping Curved Asphalt Off-Ramp (entry from highway) & On-Ramp (merge back onto highway)!
  function makeSweepingRampRibbon(isEntry) {
    const segs = 16;
    const rampW = 8.4;
    const halfRW = rampW * 0.5;
    const zSign = isEntry ? -1 : 1;
    const zOuter = zSign * (halfL + 42);
    const zInner = zSign * (halfL + 0.05);
    const xStart = hwyEdgeX - halfRW - 0.08;
    const xEnd = halfW - 10.5;

    const posArr = new Float32Array((segs + 1) * 2 * 3);
    const uvArr = new Float32Array((segs + 1) * 2 * 2);
    const idxArr = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const z = lerp(zOuter, zInner, t);
      const x = lerp(xStart, xEnd, smoothstep(0, 1, t));
      const y = lerp(-0.02, 0.0, smoothstep(0, 0.85, t));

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
    ensureUv1(rGeo);
    const rMesh = new THREE.Mesh(rGeo, rampMat);
    rMesh.receiveShadow = true;
    return rMesh;
  }

  g.add(makeSweepingRampRibbon(true), makeSweepingRampRibbon(false));

  // 3. Authentic Caltrans / ADOT Green Exit Gore Sign (high-res zero-clip via sign-factory!)
  if (cfg.goreCode) {
    const goreTex = createSignTexture(THREE, {
      width: 512,
      height: 384,
      baseWidth: 256,
      baseHeight: 192,
      bg: '#0f6040',
      borderColor: '#f6f3ea',
      borderWidth: 16,
      lines: [
        { text: 'EXIT', y: 0.24, color: '#faf6ee', font: '900 34px "Space Grotesk", sans-serif' },
        { text: cfg.goreCode, y: 0.56, color: '#ffffff', font: '900 56px "Space Grotesk", sans-serif' },
        { text: '↗', y: 0.84, color: '#f6f3ea', font: '900 42px "Space Grotesk", sans-serif' }
      ]
    });
    const goreMat = new THREE.MeshStandardMaterial({
      map: goreTex,
      roughness: 0.36,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: goreTex,
      emissiveIntensity: 0.2
    });
    emissiveMats.push({ mat: goreMat, day: 0.16, night: 0.78 });

    const gx = hwyEdgeX - 4.2;
    const gz = -(halfL + 13);
    const postMat = pbr
      ? pbr.getMat('brushedSteel', { color: '#9aa2a8', roughness: 0.42, metalness: 0.65 })
      : new THREE.MeshStandardMaterial({ color: '#8a9198', metalness: 0.5, roughness: 0.45 });
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 8), postMat);
    p1.position.set(gx - 0.9, 1.8, gz);
    const p2 = p1.clone();
    p2.position.x = gx + 0.9;
    const gBack = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.3, 0.18),
      new THREE.MeshStandardMaterial({ color: '#2b3236', roughness: 0.55, metalness: 0.35 })
    );
    gBack.position.set(gx, 3.3, gz);
    const gFace = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 2.15), goreMat);
    gFace.position.set(gx, 3.3, gz - 0.16);
    gFace.rotation.y = Math.PI;
    g.add(p1, p2, gBack, gFace);
  }

  return g;
}

function buildArizonaWelcomeArch(THREE, emissiveMats, pbr = null) {
  const g = new THREE.Group();
  const copperMat = pbr
    ? pbr.getMat('brushedCopper', { color: '#c46540', roughness: 0.36, metalness: 0.82, repeat: [1, 3] })
    : new THREE.MeshStandardMaterial({ color: '#b55635', roughness: 0.44, metalness: 0.52 });
  const stoneMat = pbr
    ? pbr.getMat('sandstoneStriated', { color: '#cfa078', roughness: 0.86, repeat: [2, 2] })
    : new THREE.MeshStandardMaterial({ color: '#c48155', roughness: 0.88 });

  const span = 21.5;
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(2.7, 5.2, 2.7)), stoneMat);
    base.position.set(side * (span * 0.5), 2.6, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    const plinthCap = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.05, 0.42, 3.05)), stoneMat);
    plinthCap.position.set(side * (span * 0.5), 5.32, 0);
    const pillar = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(1.5, 8.6, 1.5)), copperMat);
    pillar.position.set(side * (span * 0.5), 9.2, 0);
    pillar.castShadow = true;
    g.add(base, plinthCap, pillar);
  }

  const topBeam = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(span + 2.4, 1.18, 1.24)), copperMat);
  topBeam.position.set(0, 13.5, 0);
  topBeam.castShadow = true;
  g.add(topBeam);

  const crestGeo = new THREE.CylinderGeometry(3.2, 3.2, 0.38, 20, 1, false, -Math.PI * 0.5, Math.PI);
  crestGeo.rotateX(-Math.PI * 0.5);
  const crest = new THREE.Mesh(
    crestGeo,
    new THREE.MeshStandardMaterial({
      color: '#e59a3c',
      emissive: new THREE.Color('#c96a24'),
      emissiveIntensity: 0.32,
      roughness: 0.34,
      metalness: 0.62
    })
  );
  crest.position.set(0, 14.12, 0);
  g.add(crest);

  const azTex = createSignTexture(THREE, {
    width: 1280,
    height: 360,
    baseWidth: 768,
    baseHeight: 224,
    bg: '#1c3e52',
    headerBg: '#b84b2c',
    headerRatio: 0.32,
    borderColor: '#f3c368',
    borderWidth: 14,
    lines: [
      { text: '★  COLORADO RIVER STATE LINE  ★', y: 0.17, color: '#fde6b2', font: '800 24px "Space Grotesk", system-ui, sans-serif' },
      { text: 'WELCOME TO ARIZONA', y: 0.55, color: '#faf4e6', font: '900 56px "Space Grotesk", system-ui, sans-serif' },
      { text: 'THE GRAND CANYON STATE  ·  -$1.70+ FUEL TAX CLIFF AHEAD', y: 0.84, color: '#f5c76b', font: '700 21px "Inter", system-ui, sans-serif' }
    ]
  });

  const faceMat = new THREE.MeshStandardMaterial({
    map: azTex,
    roughness: 0.36,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: azTex,
    emissiveIntensity: 0.24
  });
  emissiveMats.push({ mat: faceMat, day: 0.2, night: 0.85 });

  const board = new THREE.Mesh(
    ensureUv1(new THREE.BoxGeometry(15.5, 4.25, 0.48)),
    pbr ? pbr.getMat('brushedCopper', { color: '#5c3326', roughness: 0.52, metalness: 0.45 }) : new THREE.MeshStandardMaterial({ color: '#4d2b22', roughness: 0.7 })
  );
  board.position.set(0, 10.4, 0);
  g.add(board);

  const front = new THREE.Mesh(new THREE.PlaneGeometry(15.0, 4.0), faceMat);
  front.position.set(0, 10.4, -0.32);
  front.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(15.0, 4.0), faceMat);
  back.position.set(0, 10.4, 0.32);
  g.add(front, back);

  return g;
}

function buildWickenburgWesternTown(THREE, emissiveMats, getPointAtMile, pbr = null) {
  const g = new THREE.Group();
  const woodMat = pbr
    ? pbr.getMat('woodTimber', { color: '#8a5a38', repeat: [2, 2], roughness: 0.82 })
    : new THREE.MeshStandardMaterial({ color: '#6b4228', roughness: 0.88 });
  const darkWoodMat = pbr
    ? pbr.getMat('woodTimber', { color: '#56341f', repeat: [2, 2], roughness: 0.86 })
    : new THREE.MeshStandardMaterial({ color: '#472a18', roughness: 0.92 });
  const plinthMat = pbr
    ? pbr.getMat('concreteCurb', { color: '#7a6856', repeat: [3, 1], roughness: 0.92 })
    : new THREE.MeshStandardMaterial({ color: '#5c4b3c', roughness: 0.94 });
  const brickWallMat = pbr
    ? pbr.getMat('redBrickMasonry', { color: '#b85a40', repeat: [3, 2], roughness: 0.84 })
    : new THREE.MeshStandardMaterial({ color: '#a64d36', roughness: 0.86 });
  const adobeWallMat = pbr
    ? pbr.getMat('stuccoDesert', { color: '#dfb489', repeat: [2.5, 1.5], roughness: 0.88 })
    : new THREE.MeshStandardMaterial({ color: '#d9a97c', roughness: 0.88 });
  const glassMat = pbr
    ? pbr.getMat('clearcoatGlass', { color: '#394f5c', opacity: 0.46, transparent: true })
    : new THREE.MeshStandardMaterial({ color: '#394f5c', roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.55 });
  const ironMat = pbr
    ? pbr.getMat('brushedSteel', { color: '#2b2826', roughness: 0.48, metalness: 0.72 })
    : new THREE.MeshStandardMaterial({ color: '#2b2826', roughness: 0.5, metalness: 0.6 });

  const warmWindowTex = createWarmStorefrontInteriorTexture(THREE, {
    top: '#3d281a',
    mid: '#a87442',
    bot: '#4e3320',
    seed: 351
  });
  const warmWindowMat = new THREE.MeshStandardMaterial({
    map: warmWindowTex,
    roughness: 0.7,
    emissive: new THREE.Color('#ffba66'),
    emissiveMap: warmWindowTex,
    emissiveIntensity: 0.34
  });
  emissiveMats.push({ mat: warmWindowMat, day: 0.22, night: 1.05 });

  const span = 21.0;

  // 1. Timber Ranch Welcome Arch cleanly oriented at Mi 351.2
  const archGroup = new THREE.Group();
  for (const side of [-1, 1]) {
    const p1 = new THREE.Mesh(ensureUv1(new THREE.CylinderGeometry(0.36, 0.44, 12.6, 10)), woodMat);
    p1.position.set(side * (span * 0.5), 5.7, -0.8);
    p1.castShadow = true;
    const p2 = p1.clone();
    p2.position.z = 0.8;
    const brace = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.46, 0.46, 2.2)), darkWoodMat);
    brace.position.set(side * (span * 0.5), 10.4, 0);
    archGroup.add(p1, p2, brace);
  }

  const beam = new THREE.Mesh(ensureUv1(new THREE.CylinderGeometry(0.42, 0.42, span + 2.8, 10)), woodMat);
  beam.rotation.z = Math.PI * 0.5;
  beam.position.set(0, 11.65, 0);
  archGroup.add(beam);

  const signTex = createSignTexture(THREE, {
    width: 1024,
    height: 256,
    baseWidth: 768,
    baseHeight: 192,
    bg: '#4e2e1b',
    borderColor: '#e8b35e',
    borderWidth: 12,
    lines: [
      { text: 'HISTORIC WICKENBURG · US-60', y: 0.42, color: '#faf2de', font: '900 44px "Space Grotesk", system-ui, sans-serif' },
      { text: 'SONORAN SAGUARO SCENIC CORRIDOR  ·  COFFEE STOP ONLY', y: 0.77, color: '#f2bf6c', font: '700 21px "Inter", system-ui, sans-serif' }
    ]
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.48,
    emissive: new THREE.Color('#ffcf86'),
    emissiveMap: signTex,
    emissiveIntensity: 0.22
  });
  emissiveMats.push({ mat: signMat, day: 0.16, night: 0.78 });

  const plaque = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(14.2, 3.3, 0.36)), darkWoodMat);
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

  // 2. 8 Road-Conforming Historic 3D Brick & Adobe Western Storefronts (Mi 350.3 -> Mi 354.9)
  const westernStores = [
    { mile: 350.5, side: 1, w: 11, h: 6.2, d: 14, brick: false, title: 'WICKENBURG COFFEE ROASTERS', sub: 'SMALL-BATCH DESERT ESPRESSO' },
    { mile: 352.0, side: 1, w: 11, h: 7.4, d: 15, brick: true, title: 'VULTURE MINE MERCANTILE', sub: 'EST. 1863 · GOLD RUSH GOODS' },
    { mile: 353.5, side: 1, w: 11, h: 6.8, d: 14, brick: true, title: 'FRONTIER ST SALOON', sub: 'COLD DRINKS & LIVE MUSIC' },
    { mile: 354.9, side: 1, w: 10.5, h: 5.9, d: 13, brick: false, title: 'GOLD RUSH BAKERY', sub: 'FRESH PASTRIES & SOURDOUGH' },
    { mile: 350.3, side: -1, w: 10.5, h: 5.8, d: 13, brick: false, title: 'HASSAYAMPA SADDLERY', sub: 'CUSTOM LEATHER & BOOTS' },
    { mile: 351.8, side: -1, w: 11, h: 6.8, d: 15, brick: true, title: 'DESERT CABALLEROS GALLERY', sub: 'WESTERN ART MUSEUM' },
    { mile: 353.3, side: -1, w: 11, h: 7.2, d: 14, brick: false, title: 'OLD WEST GENERAL STORE', sub: 'PROVISIONS · HARDWARE' },
    { mile: 354.7, side: -1, w: 10.5, h: 6.0, d: 13, brick: true, title: 'SONORAN OUTFITTERS', sub: 'TRAIL GEAR & HATS' }
  ];

  for (const st of westernStores) {
    const sg = new THREE.Group();
    const faceSign = st.side > 0 ? 1 : -1;
    const wallMat = st.brick ? brickWallMat : adobeWallMat;
    const frontFaceX = faceSign * (st.w * 0.5);

    // Grounded foundation plinth extending -1.2m into terrain so zero floating corners ever!
    const plinth = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(st.w + 3.8, 1.35, st.d + 0.5)), plinthMat);
    plinth.position.set(faceSign * 1.6, -0.66, 0);
    sg.add(plinth);

    // Main masonry massing + recessed storefront bay pilasters
    const bldg = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(st.w, st.h, st.d)), wallMat);
    bldg.position.set(0, st.h * 0.5, 0);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    sg.add(bldg);

    // Stepped western false-front parapet + sculpted cornice cap
    const falseFront = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.85, 1.85, st.d * 0.84)), wallMat);
    falseFront.position.set(faceSign * (st.w * 0.5 - 0.42), st.h + 0.92, 0);
    const corniceCap = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(1.18, 0.28, st.d * 0.88)), darkWoodMat);
    corniceCap.position.set(faceSign * (st.w * 0.5 - 0.35), st.h + 1.92, 0);
    const lowerCornice = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(1.05, 0.24, st.d + 0.25)), darkWoodMat);
    lowerCornice.position.set(faceSign * (st.w * 0.5 - 0.3), st.h + 0.04, 0);
    sg.add(falseFront, corniceCap, lowerCornice);

    // Real 3D storefront glazing bays + warm backlit interior + mullions + saloon double door
    const winRotY = faceSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    for (const wz of [-st.d * 0.28, st.d * 0.28]) {
      const bayW = st.d * 0.29;
      const frame = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.24, 2.55, bayW + 0.28)), darkWoodMat);
      frame.position.set(frontFaceX + faceSign * 0.04, 1.75, wz);
      const glowBack = new THREE.Mesh(new THREE.PlaneGeometry(bayW, 2.3), warmWindowMat);
      glowBack.position.set(frontFaceX + faceSign * 0.11, 1.75, wz);
      glowBack.rotation.y = winRotY;
      const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(bayW, 2.3), glassMat);
      glassPane.position.set(frontFaceX + faceSign * 0.18, 1.75, wz);
      glassPane.rotation.y = winRotY;
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.32, 0.09), darkWoodMat);
      mullion.position.set(frontFaceX + faceSign * 0.21, 1.75, wz);
      sg.add(frame, glowBack, glassPane, mullion);
    }
    // Center recessed timber door w/ transom window
    const doorFrame = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.24, 2.75, 2.2)), darkWoodMat);
    doorFrame.position.set(frontFaceX + faceSign * 0.05, 1.48, 0);
    const doorLeaf = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.14, 2.35, 1.85)), woodMat);
    doorLeaf.position.set(frontFaceX + faceSign * 0.14, 1.32, 0);
    sg.add(doorFrame, doorLeaf);

    // Upper-story western sash windows on taller facades
    if (st.h >= 6.4) {
      for (const uz of [-st.d * 0.26, 0, st.d * 0.26]) {
        const uFrame = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.22, 1.75, 1.45)), darkWoodMat);
        uFrame.position.set(frontFaceX + faceSign * 0.04, st.h - 1.35, uz);
        const uSill = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.36, 0.14, 1.65)), plinthMat);
        uSill.position.set(frontFaceX + faceSign * 0.12, st.h - 2.26, uz);
        const uPane = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.52), glassMat);
        uPane.position.set(frontFaceX + faceSign * 0.17, st.h - 1.35, uz);
        uPane.rotation.y = winRotY;
        sg.add(uFrame, uSill, uPane);
      }
    }

    // Covered cedar boardwalk porch w/ rafters, diagonal knee braces & hitching rail
    const porchX = faceSign * (st.w * 0.5 + 1.85);
    const porchRoof = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.7, 0.24, st.d + 0.3)), darkWoodMat);
    porchRoof.position.set(porchX, 3.65, 0);
    porchRoof.rotation.z = faceSign * -0.14;
    porchRoof.castShadow = true;
    const deck = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.6, 0.28, st.d + 0.3)), woodMat);
    deck.position.set(porchX, 0.14, 0);
    deck.receiveShadow = true;
    sg.add(porchRoof, deck);

    const postX = faceSign * (st.w * 0.5 + 3.35);
    for (const pz of [-st.d * 0.42, -st.d * 0.14, st.d * 0.14, st.d * 0.42]) {
      const post = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.22, 3.42, 0.22)), darkWoodMat);
      post.position.set(postX, 1.78, pz);
      post.castShadow = true;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.14), darkWoodMat);
      brace.position.set(postX - faceSign * 0.25, 3.05, pz);
      brace.rotation.z = faceSign * 0.72;
      sg.add(post, brace);
    }
    const hitchRail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, st.d * 0.55, 6), ironMat);
    hitchRail.rotation.x = Math.PI * 0.5;
    hitchRail.position.set(postX + faceSign * 0.65, 1.02, 0);
    sg.add(hitchRail);

    // Crisp zero-clip architectural western marquee sign via sign-factory.js (exact mesh aspect match!)
    const wSignW = st.d * 0.76;
    const wSignH = 1.48;
    const wSignTex = createArchitecturalSignBoard(THREE, {
      meshWidth: wSignW,
      meshHeight: wSignH,
      title: st.title,
      subtitle: st.sub,
      bgColor: '#3f2213',
      accentColor: '#e8b45c',
      textColor: '#fbf2df',
      bezelColor: '#28150b',
      paddingX: 0.10
    });
    const wSignMat = new THREE.MeshStandardMaterial({
      map: wSignTex,
      roughness: 0.46,
      emissive: new THREE.Color('#ffd08a'),
      emissiveMap: wSignTex,
      emissiveIntensity: 0.16
    });
    emissiveMats.push({ mat: wSignMat, day: 0.10, night: 0.72 });
    const wSign = new THREE.Mesh(new THREE.PlaneGeometry(wSignW, wSignH), wSignMat);
    wSign.position.set(faceSign * (st.w * 0.5 + 0.12), st.h + 0.88, 0);
    wSign.rotation.y = winRotY;
    sg.add(wSign);

    orientOnRoad(sg, getPointAtMile(st.mile), st.side * 19.6, -0.14);
    g.add(sg);
  }

  g.name = 'HistoricWickenburgTown';
  return batchStaticGroupByMaterial(THREE, g);
}

function buildClosedDetourBarricade(THREE, title, subtitle, flashingMats, pbr = null) {
  const g = new THREE.Group();

  const spurMat = pbr
    ? pbr.getMat('asphaltLot', { color: '#5b5650', repeat: [3, 2], roughness: 0.92 })
    : new THREE.MeshStandardMaterial({ color: '#56504b', roughness: 0.92 });
  const spur = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(28, 0.14, 10.0)), spurMat);
  spur.position.set(-14.4, -0.02, 0);
  spur.receiveShadow = true;
  g.add(spur);

  const stripeTex = createSignTexture(THREE, {
    width: 512,
    height: 128,
    baseWidth: 256,
    baseHeight: 64,
    bg: '#f8f5ee',
    stripes: true,
    stripeColor: '#d43026',
    border: false
  });
  const barMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.46 });
  const legMat = pbr
    ? pbr.getMat('brushedSteel', { color: '#4d5258', roughness: 0.5, metalness: 0.65 })
    : new THREE.MeshStandardMaterial({ color: '#45484d', roughness: 0.6 });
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
    width: 1024,
    height: 512,
    baseWidth: 512,
    baseHeight: 256,
    bg: '#faf5eb',
    headerBg: '#cc2424',
    headerRatio: 0.36,
    borderColor: '#cc2424',
    borderWidth: 20,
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

function buildRoadsideBillboard(THREE, cfg, emissiveMats, pbr = null) {
  const g = new THREE.Group();
  const postMat = pbr
    ? pbr.getMat('brushedSteel', { color: '#5d626a', roughness: 0.46, metalness: 0.65 })
    : new THREE.MeshStandardMaterial({ color: '#4d5056', metalness: 0.4, roughness: 0.55 });
  const w = cfg.boardW || 9.2;
  const h = cfg.boardH || 4.4;
  const yCenter = cfg.yCenter || 5.4;

  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, yCenter, 8), postMat);
  p1.position.set(-w * 0.32, yCenter * 0.5, 0);
  const p2 = p1.clone();
  p2.position.x = w * 0.32;
  g.add(p1, p2);

  const tex = createSignTexture(THREE, {
    ...cfg,
    width: Math.max(cfg.width || 512, 1024),
    height: Math.max(cfg.height || 256, 512),
    baseWidth: cfg.width || 512,
    baseHeight: cfg.height || 256
  });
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
    new THREE.MeshStandardMaterial({ color: '#2b2d32', roughness: 0.58, metalness: 0.32 })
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
// AUTHENTIC STUDIO CITY — VENTURA BLVD & LAUREL CANYON CORRIDOR (Mi 0–6)
// Sculpted multi-story retail plazas, Spanish tile eaves, café patios & awnings,
// zebra crosswalks, California cantilevered mast-arm traffic signals, ornate
// Ventura Blvd streetlamps, curb-parked SoCal cars & terraced Hollywood Hills villas!
// Strictly public Studio City landmarks — ZERO personal PII!
// ============================================================================

function buildStudioCityCorridor(THREE, ctx) {
  const {
    startFrame,
    startFlatTan,
    startFlatRight,
    totalLen,
    halfRoad,
    getPointAtMile,
    evaluateTerrainHeight,
    getTFromMile,
    pbr,
    emissiveMats,
    UP
  } = ctx;

  const studioCityGroup = new THREE.Group();
  studioCityGroup.name = 'StudioCityCorridor';

  const scMat4 = new THREE.Matrix4();
  const scQuat = new THREE.Quaternion();
  const scScale = new THREE.Vector3(1, 1, 1);

  function frameAtDist(d) {
    if (d < 0) {
      return {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, d),
        tangent: startFlatTan,
        right: startFlatRight
      };
    }
    return getPointAtMile((d / totalLen) * TOTAL_MILES);
  }

  // --- Shared Studio City PBR Materials ---
  const curbConcreteMat = pbr.getMat('concreteCurb', { color: '#dcd7ce', repeat: [2, 16], roughness: 0.84 });
  const sidewalkMat = pbr.getMat('concreteCurb', { color: '#e4dfd6', repeat: [3, 18], roughness: 0.82 });
  const parkingApronMat = pbr.getMat('asphaltLot', { color: '#45484e', repeat: [2, 14], roughness: 0.86 });
  const brickTrimMat = pbr.getMat('redBrickMasonry', { color: '#a8503a', repeat: [2, 2], roughness: 0.84 });
  const timberMat = pbr.getMat('woodTimber', { color: '#7a4d30', repeat: [2, 2], roughness: 0.78 });
  const darkTimberMat = pbr.getMat('woodTimber', { color: '#4a2e1d', repeat: [2, 2], roughness: 0.84 });
  const bronzeMat = pbr.getMat('brushedSteel', { color: '#2b2d30', roughness: 0.36, metalness: 0.78 });
  const galvSteelMat = pbr.getMat('brushedSteel', { color: '#a8b0b6', roughness: 0.34, metalness: 0.82 });
  const glassMat = pbr.getMat('clearcoatGlass', { color: '#3b5c70', opacity: 0.44, transparent: true });

  const stuccoPalettes = [
    pbr.getMat('stuccoStudioCity', { color: '#f2eadc', repeat: [2.5, 2], roughness: 0.86 }), // warm ivory
    pbr.getMat('stuccoStudioCity', { color: '#e7dac6', repeat: [2.5, 2], roughness: 0.87 }), // sunlit sand
    pbr.getMat('stuccoStudioCity', { color: '#dce1d6', repeat: [2.5, 2], roughness: 0.86 }), // SoCal sage
    pbr.getMat('stuccoStudioCity', { color: '#f1dfc9', repeat: [2.5, 2], roughness: 0.87 })  // warm terracotta cream
  ];

  const tileTex = createTerracottaTileTextures(THREE);
  const terracottaTileMat = new THREE.MeshStandardMaterial({
    map: tileTex.map,
    bumpMap: tileTex.bumpMap,
    bumpScale: 0.24,
    roughness: 0.76,
    metalness: 0.04
  });

  const warmCafeTex = createWarmStorefrontInteriorTexture(THREE, { top: '#3c2b20', mid: '#a87a4a', bot: '#4c3525', seed: 101 });
  const warmSushiTex = createWarmStorefrontInteriorTexture(THREE, { top: '#2b2220', mid: '#c4864b', bot: '#392820', seed: 202 });
  const warmMarketTex = createWarmStorefrontInteriorTexture(THREE, { top: '#333b2d', mid: '#9e8458', bot: '#463b2a', seed: 303 });
  const interiorGlowMats = [warmCafeTex, warmSushiTex, warmMarketTex].map((tex) => {
    const m = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.65,
      emissive: new THREE.Color('#ffca80'),
      emissiveMap: tex,
      emissiveIntensity: 0.34
    });
    emissiveMats.push({ mat: m, day: 0.24, night: 1.15 });
    return m;
  });

  const awningMats = [
    new THREE.MeshStandardMaterial({ map: createStripedAwningTexture(THREE, '#1f573f', '#f4efe4'), roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ map: createStripedAwningTexture(THREE, '#9c3c2c', '#f6efe6'), roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ map: createStripedAwningTexture(THREE, '#244564', '#f4f0e8'), roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ map: createStripedAwningTexture(THREE, '#b57224', '#f8f2e4'), roughness: 0.82 })
  ];

  // --------------------------------------------------------------------------
  // 1. VENTURA BLVD PARALLEL PARKING APRONS, RAISED CURBS, SIDEWALKS & PLANTERS
  //    (Right side stops cleanly at d = +14 to leave Exit 146B off-ramp 100% open!)
  // --------------------------------------------------------------------------
  const apronParts = [];
  const curbParts = [];
  const walkParts = [];
  const planterBrickParts = [];
  const planterSoilParts = [];
  const paintLineParts = [];

  for (let d = -120; d <= 52; d += 18) {
    const f = frameAtDist(d);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);

    for (const side of [-1, 1]) {
      if (side > 0 && d > 16) continue;
      const sDir = -side; // note: in local frame built from hdg=atan2(tx,tz), local -X maps to +frame.right!

      // Dedicated parallel-parking asphalt pullout (s: 7.0..10.2, flush just below road edge!)
      const apronG = new THREE.BoxGeometry(3.25, 0.16, 17.85);
      apronG.translate(sDir * (halfRoad + 1.62), -0.095, 0);
      apronG.applyMatrix4(scMat4);
      apronParts.push(apronG);

      // Painted white parallel-parking stall divider ticks
      const tickG = new THREE.PlaneGeometry(2.15, 0.14);
      tickG.rotateX(-Math.PI * 0.5);
      tickG.translate(sDir * (halfRoad + 1.75), 0.015, -4.4);
      tickG.applyMatrix4(scMat4);
      paintLineParts.push(tickG);

      // Raised PBR Concrete Curb (s = ±10.35)
      const curbG = new THREE.BoxGeometry(0.42, 0.28, 17.85);
      curbG.translate(sDir * (halfRoad + 3.42), 0.06, 0);
      curbG.applyMatrix4(scMat4);
      curbParts.push(curbG);

      // Wide Sunlit Ventura Blvd Concrete Sidewalk & Café Promenade (s = ±10.6..±21.0)
      const walkG = new THREE.BoxGeometry(10.4, 0.24, 17.85);
      walkG.translate(sDir * (halfRoad + 8.8), 0.04, 0);
      walkG.applyMatrix4(scMat4);
      walkParts.push(walkG);

      // Decorative brick tree planter border & soil bed at s = ±11.6
      const plBrick = new THREE.BoxGeometry(1.75, 0.34, 2.25);
      plBrick.translate(sDir * (halfRoad + 4.7), 0.14, 0);
      plBrick.applyMatrix4(scMat4);
      planterBrickParts.push(plBrick);

      const plSoil = new THREE.BoxGeometry(1.42, 0.36, 1.92);
      plSoil.translate(sDir * (halfRoad + 4.7), 0.15, 0);
      plSoil.applyMatrix4(scMat4);
      planterSoilParts.push(plSoil);
    }
  }

  const scApronMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, apronParts)), parkingApronMat);
  scApronMesh.receiveShadow = true;
  const scCurbMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, curbParts)), curbConcreteMat);
  scCurbMesh.receiveShadow = true;
  const scWalkMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, walkParts)), sidewalkMat);
  scWalkMesh.receiveShadow = true;
  const scPlanterMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, planterBrickParts)), brickTrimMat);
  scPlanterMesh.receiveShadow = true;
  const scSoilMesh = new THREE.Mesh(
    mergeGeometries(THREE, planterSoilParts),
    new THREE.MeshStandardMaterial({ color: '#4c3e2e', roughness: 0.96 })
  );
  studioCityGroup.add(scApronMesh, scCurbMesh, scWalkMesh, scPlanterMesh, scSoilMesh);

  // --------------------------------------------------------------------------
  // 2. ZEBRA PEDESTRIAN CROSSWALKS & CALIFORNIA CANTILEVERED MAST-ARM SIGNALS
  //    (Laurel Canyon Blvd at d = -36m, Radford Ave at d = +12m — 100% clear of Mi 0 spawn!)
  // --------------------------------------------------------------------------
  const crosswalkMat = new THREE.MeshStandardMaterial({
    color: '#f5f2ea',
    roughness: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });

  const intersections = [
    { dist: -36, crossStreet: 'LAUREL CANYON BLVD', mainStreet: 'VENTURA BLVD' },
    { dist: 12, crossStreet: 'RADFORD AVE', mainStreet: 'VENTURA BLVD' }
  ];

  const signalGreenMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: new THREE.Color('#22ff66'),
    emissiveIntensity: 1.55,
    roughness: 0.2
  });
  const signalAmberMat = new THREE.MeshStandardMaterial({ color: '#4d3a12', roughness: 0.35 });
  const signalRedMat = new THREE.MeshStandardMaterial({ color: '#4d1414', roughness: 0.35 });
  const signalHoodMat = new THREE.MeshStandardMaterial({ color: '#1b1e22', roughness: 0.55, metalness: 0.35 });
  emissiveMats.push({ mat: signalGreenMat, day: 1.35, night: 2.25 });

  for (const ix of intersections) {
    const f = frameAtDist(ix.dist);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);

    // 9 crisp thermoplastic zebra stripes spanning across Ventura Blvd driving lanes!
    for (let k = -4; k <= 4; k++) {
      const stripe = new THREE.PlaneGeometry(0.68, 3.15);
      stripe.rotateX(-Math.PI * 0.5);
      stripe.translate(k * 1.35, 0.024, 0);
      stripe.applyMatrix4(scMat4);
      paintLineParts.push(stripe);
    }
    // Upstream white stop-limit bars for both directions
    const stopE = new THREE.PlaneGeometry(5.6, 0.48);
    stopE.rotateX(-Math.PI * 0.5);
    stopE.translate(-3.3, 0.024, -3.2);
    stopE.applyMatrix4(scMat4);
    paintLineParts.push(stopE);

    const stopW = new THREE.PlaneGeometry(5.6, 0.48);
    stopW.rotateX(-Math.PI * 0.5);
    stopW.translate(3.3, 0.024, 3.2);
    stopW.applyMatrix4(scMat4);
    paintLineParts.push(stopW);

    // Twin opposite-corner California Cantilevered Mast-Arm Traffic Signals (s = ±10.8)
    for (const side of [-1, 1]) {
      const sigG = new THREE.Group();
      // In orientOnRoad frame (hdg=atan2(tx,tz)), local +X = -frame.right, so side > 0 (right curb) points inward along +X!
      const inward = side;

      const pole = new THREE.Mesh(ensureUv1(new THREE.CylinderGeometry(0.14, 0.21, 6.75, 10)), galvSteelMat);
      pole.position.set(0, 3.375, 0);
      pole.castShadow = true;
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.22, 8), galvSteelMat);
      flange.position.set(0, 0.11, 0);
      sigG.add(pole, flange);

      // Sweeping cantilevered horizontal steel mast arm extending 8.2m over traffic lanes at y = 6.2m
      const armLen = 8.2;
      const mastArm = new THREE.Mesh(ensureUv1(new THREE.CylinderGeometry(0.08, 0.14, armLen, 8)), galvSteelMat);
      mastArm.rotation.z = -inward * (Math.PI * 0.5 - 0.04);
      mastArm.position.set(inward * (armLen * 0.5), 6.25, 0);
      mastArm.castShadow = true;
      sigG.add(mastArm);

      // 2 suspended vertical 3-lens signal heads over the travel lanes
      for (const armDist of [4.2, 7.1]) {
        const headG = new THREE.Group();
        headG.position.set(inward * armDist, 5.72, 0);
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.18, 0.36), signalHoodMat);
        const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.38, 0.06), signalHoodMat);
        backplate.position.z = 0.12;
        headG.add(housing, backplate);

        const lensSpecs = [
          { y: 0.34, mat: signalRedMat },
          { y: 0.0, mat: signalAmberMat },
          { y: -0.34, mat: signalGreenMat }
        ];
        for (const l of lensSpecs) {
          const lensF = new THREE.Mesh(new THREE.CircleGeometry(0.12, 10), l.mat);
          lensF.position.set(0, l.y, -0.21);
          lensF.rotation.y = Math.PI;
          const lensB = new THREE.Mesh(new THREE.CircleGeometry(0.12, 10), l.mat);
          lensB.position.set(0, l.y, 0.21);
          headG.add(lensF, lensB);
        }
        sigG.add(headG);
      }

      // Illuminated California Green Street-Name Blade on mast arm (zero-clip via sign-factory!)
      const bladeLabel = side > 0 ? ix.crossStreet : ix.mainStreet;
      const bladeTex = createSignTexture(THREE, {
        width: 768,
        height: 160,
        bg: '#0c5c3a',
        borderColor: '#f5f2ea',
        borderWidth: 10,
        lines: [{ text: bladeLabel, y: 0.52, color: '#ffffff', font: '900 54px "Space Grotesk", sans-serif' }]
      });
      const bladeMat = new THREE.MeshStandardMaterial({
        map: bladeTex,
        roughness: 0.36,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: bladeTex,
        emissiveIntensity: 0.26
      });
      emissiveMats.push({ mat: bladeMat, day: 0.2, night: 0.92 });
      const bladeBox = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.54, 0.12), signalHoodMat);
      bladeBox.position.set(inward * 2.15, 6.45, 0);
      const bladeF = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.48), bladeMat);
      bladeF.position.set(inward * 2.15, 6.45, -0.09);
      bladeF.rotation.y = Math.PI;
      const bladeB = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.48), bladeMat);
      bladeB.position.set(inward * 2.15, 6.45, 0.09);
      sigG.add(bladeBox, bladeF, bladeB);

      orientOnRoad(sigG, f, side * (halfRoad + 3.85), 0);
      studioCityGroup.add(sigG);
    }
  }

  const paintMesh = new THREE.Mesh(mergeGeometries(THREE, paintLineParts), crosswalkMat);
  paintMesh.receiveShadow = true;
  studioCityGroup.add(paintMesh);

  // --------------------------------------------------------------------------
  // 3. ORNATE VENTURA BLVD HISTORIC STREETLAMPS & SIDEWALK BENCHES
  // --------------------------------------------------------------------------
  const lampPostParts = [];
  const lampGlobeParts = [];
  const benchWoodParts = [];
  const benchIronParts = [];

  for (let d = -112; d <= 48; d += 22) {
    if (Math.abs(d - -36) < 7 || Math.abs(d - 12) < 7) continue; // clear of traffic signal poles!
    const f = frameAtDist(d);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);

    for (const side of [-1, 1]) {
      if (side > 0 && d > 12) continue; // clear of Exit 146B off-ramp!
      const sDir = -side;
      const lx = sDir * (halfRoad + 3.85);

      // Ornate fluted cast-iron base + tapered shaft + curved gooseneck + luminaire cap
      const base = new THREE.CylinderGeometry(0.18, 0.28, 0.85, 8);
      base.translate(lx, 0.44, 0);
      base.applyMatrix4(scMat4);
      lampPostParts.push(base);

      const shaft = new THREE.CylinderGeometry(0.08, 0.14, 5.4, 8);
      shaft.translate(lx, 3.45, 0);
      shaft.applyMatrix4(scMat4);
      lampPostParts.push(shaft);

      const arm = new THREE.BoxGeometry(1.15, 0.11, 0.11);
      arm.translate(lx - sDir * 0.52, 6.18, 0);
      arm.applyMatrix4(scMat4);
      lampPostParts.push(arm);

      const finial = new THREE.CylinderGeometry(0.06, 0.24, 0.24, 8);
      finial.translate(lx - sDir * 1.02, 6.46, 0);
      finial.applyMatrix4(scMat4);
      lampPostParts.push(finial);

      const globe = new THREE.SphereGeometry(0.32, 10, 8);
      globe.translate(lx - sDir * 1.02, 6.12, 0);
      globe.applyMatrix4(scMat4);
      lampGlobeParts.push(globe);

      // Cedar-slat sidewalk bench facing Ventura Blvd (offset +6m from lamp)
      const bx = sDir * (halfRoad + 5.6);
      const seat = new THREE.BoxGeometry(0.55, 0.08, 2.0);
      seat.translate(bx, 0.52, 5.5);
      seat.applyMatrix4(scMat4);
      benchWoodParts.push(seat);

      const back = new THREE.BoxGeometry(0.08, 0.48, 2.0);
      back.translate(bx + sDir * 0.24, 0.84, 5.5);
      back.applyMatrix4(scMat4);
      benchWoodParts.push(back);

      for (const lz of [4.65, 6.35]) {
        const leg = new THREE.BoxGeometry(0.52, 0.5, 0.08);
        leg.translate(bx, 0.26, lz);
        leg.applyMatrix4(scMat4);
        benchIronParts.push(leg);
      }
    }
  }

  const lampGlobeMat = new THREE.MeshStandardMaterial({
    color: '#fff0c8',
    emissive: new THREE.Color('#ffbd58'),
    emissiveIntensity: 0.55,
    roughness: 0.22
  });
  emissiveMats.push({ mat: lampGlobeMat, day: 0.25, night: 2.35 });

  studioCityGroup.add(
    new THREE.Mesh(ensureUv1(mergeGeometries(THREE, lampPostParts)), bronzeMat),
    new THREE.Mesh(mergeGeometries(THREE, lampGlobeParts), lampGlobeMat),
    new THREE.Mesh(ensureUv1(mergeGeometries(THREE, benchWoodParts)), timberMat),
    new THREE.Mesh(ensureUv1(mergeGeometries(THREE, benchIronParts)), bronzeMat)
  );

  // --------------------------------------------------------------------------
  // 4. MULTI-STORY SCULPTED STUDIO CITY RETAIL PLAZAS + CAFE PATIOS
  //    Strictly public Ventura Blvd landmarks — ZERO personal PII!
  // --------------------------------------------------------------------------
  const scPlazas = [
    { dist: -96, side: -1, w: 13, h: 10.6, d: 22, stucco: 0, awning: 0, interior: 0, roof: 'spanish', patio: true, title: 'VENTURA BLVD', sub: 'STUDIO CITY VILLAGE PLAZA', signBg: '#1c3b2f', accent: '#e5be76' },
    { dist: -94, side: 1, w: 12.5, h: 8.2, d: 21, stucco: 1, awning: 1, interior: 0, roof: 'spanish', patio: true, title: 'STUDIO CITY COFFEE', sub: 'ESPRESSO · ARTISAN ROASTERY', signBg: '#271e1a', accent: '#e8b365' },
    { dist: -64, side: -1, w: 12.5, h: 9.2, d: 21, stucco: 3, awning: 1, interior: 1, roof: 'spanish', patio: true, title: 'SUSHI ROW', sub: 'VENTURA BLVD · OMAKASE & SAKE', signBg: '#231d21', accent: '#e08b5c' },
    { dist: -62, side: 1, w: 13, h: 10.4, d: 22, stucco: 2, awning: 2, interior: 2, roof: 'parapet', patio: false, title: 'LAUREL CANYON', sub: 'BOUTIQUES · DESIGN · CAFÉ', signBg: '#1d2d3a', accent: '#e5c483' },
    { dist: -14, side: -1, w: 12.5, h: 7.8, d: 20, stucco: 0, awning: 3, interior: 2, roof: 'spanish', patio: true, title: 'FARMERS MARKET', sub: 'SUNDAY PRODUCE & ARTISAN BAKERY', signBg: '#23422b', accent: '#f2c96b' },
    { dist: -12, side: 1, w: 12.5, h: 8.8, d: 20, stucco: 1, awning: 0, interior: 0, roof: 'spanish', patio: true, title: 'VENTURA BISTRO', sub: 'CALIFORNIA PATIO DINING · WINE', signBg: '#3b1e22', accent: '#ecd094' },
    { dist: 32, side: -1, w: 13, h: 10.2, d: 22, stucco: 2, awning: 2, interior: 0, roof: 'parapet', patio: true, title: 'STUDIO PLAZA · EST. 1962', sub: 'VENTURA BLVD & RADFORD AVE', signBg: '#1c2832', accent: '#e5c17d' },
    { dist: 58, side: -1, w: 12.5, h: 8.6, d: 20, stucco: 3, awning: 1, interior: 1, roof: 'spanish', patio: false, title: 'RADFORD STUDIO ARTS', sub: 'MEDIA · GALLERY · ESPRESSO', signBg: '#2b2420', accent: '#e6b76c' }
  ];

  const umbrellaColors = ['#1f573f', '#a63e2c', '#244a6b', '#c4832c'];
  const umbrellaMats = umbrellaColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 }));

  for (let pi = 0; pi < scPlazas.length; pi++) {
    const b = scPlazas[pi];
    const f = frameAtDist(b.dist);
    const bg = new THREE.Group();
    const roadFaceDir = b.side > 0 ? 1 : -1; // local +X faces highway when b.side > 0 (since orientOnRoad lat = b.side * (+))
    const frontX = roadFaceDir * (b.w * 0.5);
    const winRotY = roadFaceDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const wallMat = stuccoPalettes[b.stucco % stuccoPalettes.length];
    const awningMat = awningMats[b.awning % awningMats.length];
    const interiorMat = interiorGlowMats[b.interior % interiorGlowMats.length];

    // Grounded concrete plinth (-0.9m into earth — zero floating!)
    const plinth = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(b.w + 0.6, 1.0, b.d + 0.6)), curbConcreteMat);
    plinth.position.set(0, -0.46, 0);
    bg.add(plinth);

    // Core stucco massing recessed slightly at ground floor so pilasters frame real recessed storefronts!
    const core = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(b.w - 0.75, b.h, b.d)), wallMat);
    core.position.set(-roadFaceDir * 0.375, b.h * 0.5, 0);
    core.castShadow = true;
    core.receiveShadow = true;
    bg.add(core);

    // Second-story projecting overhang above ground-floor recessed storefront arcade (real architectural depth!)
    const upperH = b.h - 4.1;
    const upperBox = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.85, upperH, b.d + 0.08)), wallMat);
    upperBox.position.set(frontX - roadFaceDir * 0.42, 4.1 + upperH * 0.5, 0);
    upperBox.castShadow = true;
    upperBox.receiveShadow = true;
    bg.add(upperBox);

    // Stepped mid-level belt cornice & roof fascia molding
    const beltCornice = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(b.w + 0.55, 0.34, b.d + 0.45)), curbConcreteMat);
    beltCornice.position.set(0, 4.15, 0);
    const roofCornice = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(b.w + 0.75, 0.38, b.d + 0.65)), curbConcreteMat);
    roofCornice.position.set(0, b.h + 0.14, 0);
    bg.add(beltCornice, roofCornice);

    // Ground-floor brick/stucco pilasters dividing 3 recessed glass storefront bays!
    const bayCount = 3;
    const baySpan = (b.d - 2.4) / bayCount;
    for (let k = 0; k <= bayCount; k++) {
      const pz = -b.d * 0.5 + 0.65 + k * ((b.d - 1.3) / bayCount);
      const pilaster = new THREE.Mesh(
        ensureUv1(new THREE.BoxGeometry(0.92, 4.15, 0.78)),
        k === 0 || k === bayCount ? brickTrimMat : wallMat
      );
      pilaster.position.set(frontX - roadFaceDir * 0.42, 2.08, pz);
      pilaster.castShadow = true;
      bg.add(pilaster);
    }

    for (let k = 0; k < bayCount; k++) {
      const bz = -b.d * 0.5 + 1.2 + (k + 0.5) * baySpan;
      const bw = baySpan - 0.95;

      // Warm glowing café/retail interior recessed -0.68m behind storefront facade!
      const backGlow = new THREE.Mesh(new THREE.PlaneGeometry(bw, 3.35), interiorMat);
      backGlow.position.set(frontX - roadFaceDir * 0.66, 1.92, bz);
      backGlow.rotation.y = winRotY;
      bg.add(backGlow);

      // Physical clearcoat storefront glass + dark-bronze aluminum mullions & kickplate
      const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(bw, 3.35), glassMat);
      glassPane.position.set(frontX - roadFaceDir * 0.48, 1.92, bz);
      glassPane.rotation.y = winRotY;
      const kickplate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, bw + 0.08), bronzeMat);
      kickplate.position.set(frontX - roadFaceDir * 0.46, 0.22, bz);
      const transom = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, bw + 0.08), bronzeMat);
      transom.position.set(frontX - roadFaceDir * 0.45, 2.75, bz);
      const midMullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.35, 0.09), bronzeMat);
      midMullion.position.set(frontX - roadFaceDir * 0.45, 1.92, bz);
      bg.add(glassPane, kickplate, transom, midMullion);

      // Sloped 3D striped fabric café awning projecting 1.85m out over sidewalk!
      const awningSlope = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.09, bw + 0.35), awningMat);
      awningSlope.position.set(frontX + roadFaceDir * 0.88, 3.68, bz);
      awningSlope.rotation.z = roadFaceDir * -0.38;
      awningSlope.castShadow = true;
      const awningValence = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, bw + 0.35), awningMat);
      awningValence.position.set(frontX + roadFaceDir * 1.82, 3.16, bz);
      bg.add(awningSlope, awningValence);
    }

    // Second-story recessed windows w/ 3D sills, timber shutters & wrought-iron Juliet railings!
    const upperCols = 4;
    const uStep = (b.d - 3.0) / (upperCols - 1);
    const upperWinY = 4.1 + upperH * 0.54;
    for (let u = 0; u < upperCols; u++) {
      const uz = -(b.d - 3.0) * 0.5 + u * uStep;
      const uFrame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.15, 1.85), bronzeMat);
      uFrame.position.set(frontX + roadFaceDir * 0.02, upperWinY, uz);
      const uGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 1.92), interiorMat);
      uGlow.position.set(frontX + roadFaceDir * 0.10, upperWinY, uz);
      uGlow.rotation.y = winRotY;
      const uGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 1.92), glassMat);
      uGlass.position.set(frontX + roadFaceDir * 0.17, upperWinY, uz);
      uGlass.rotation.y = winRotY;
      const uSill = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 2.1), curbConcreteMat);
      uSill.position.set(frontX + roadFaceDir * 0.12, upperWinY - 1.12, uz);
      // Wooden shutters flanking window
      for (const shSide of [-1, 1]) {
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.05, 0.48), darkTimberMat);
        shutter.position.set(frontX + roadFaceDir * 0.12, upperWinY, uz + shSide * 1.18);
        bg.add(shutter);
      }
      // Subtle iron Juliet balcony rail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 1.98), bronzeMat);
      rail.position.set(frontX + roadFaceDir * 0.24, upperWinY - 0.78, uz);
      bg.add(uFrame, uGlow, uGlass, uSill, rail);
    }

    // Terracotta Spanish-tile pitched roof eaves OR crisp stepped SoCal parapet!
    if (b.roof === 'spanish') {
      const eaveFront = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.2, 0.26, b.d + 1.2)), terracottaTileMat);
      eaveFront.position.set(frontX - roadFaceDir * 0.35, b.h + 0.92, 0);
      eaveFront.rotation.z = roadFaceDir * -0.42;
      eaveFront.castShadow = true;
      const eaveRear = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.2, 0.26, b.d + 1.2)), terracottaTileMat);
      eaveRear.position.set(-frontX + roadFaceDir * 0.35, b.h + 0.92, 0);
      eaveRear.rotation.z = roadFaceDir * 0.42;
      const roofCap = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(b.w - 3.6, 1.25, b.d + 0.5)), terracottaTileMat);
      roofCap.position.set(0, b.h + 0.86, 0);
      bg.add(eaveFront, eaveRear, roofCap);

      // Exposed cedar rafter tails under the Spanish-tile eave
      for (let rz = -b.d * 0.45; rz <= b.d * 0.45; rz += 2.2) {
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 0.16), darkTimberMat);
        rafter.position.set(frontX + roadFaceDir * 0.55, b.h + 0.25, rz);
        bg.add(rafter);
      }
    } else {
      const parapet = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(b.w + 0.2, 1.15, b.d + 0.2)), wallMat);
      parapet.position.set(0, b.h + 0.65, 0);
      const coping = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(b.w + 0.45, 0.22, b.d + 0.45)), terracottaTileMat);
      coping.position.set(0, b.h + 1.28, 0);
      bg.add(parapet, coping);
    }

    // Zero-clip Studio City architectural fascia marquee sign (sign-factory.js w/ exact mesh aspect!)
    const sSignW = b.d * 0.62;
    const sSignH = 1.42;
    const sTex = createArchitecturalSignBoard(THREE, {
      meshWidth: sSignW,
      meshHeight: sSignH,
      title: b.title,
      subtitle: b.sub,
      bgColor: b.signBg,
      accentColor: b.accent,
      textColor: '#fbf7ee',
      bezelColor: '#252a2e',
      paddingX: 0.10
    });
    const sMat = new THREE.MeshStandardMaterial({
      map: sTex,
      roughness: 0.34,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: sTex,
      emissiveIntensity: 0.22
    });
    emissiveMats.push({ mat: sMat, day: 0.14, night: 0.88 });
    const signBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, sSignW + 0.3), bronzeMat);
    signBox.position.set(frontX + roadFaceDir * 0.16, 4.95, 0);
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(sSignW, sSignH), sMat);
    signMesh.position.set(frontX + roadFaceDir * 0.34, 4.95, 0);
    signMesh.rotation.y = winRotY;
    bg.add(signBox, signMesh);

    // Outdoor Studio City Café Patio (wrought-iron rail, bistro tables, chairs, striped umbrellas!)
    if (b.patio) {
      const patioX = frontX + roadFaceDir * 2.85;
      const railMat = bronzeMat;
      const frontRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, b.d * 0.72), railMat);
      frontRail.position.set(patioX + roadFaceDir * 1.45, 0.52, 0);
      bg.add(frontRail);

      const uMat = umbrellaMats[pi % umbrellaMats.length];
      for (const tz of [-b.d * 0.25, 0, b.d * 0.25]) {
        const tPed = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.24, 0.78, 8), bronzeMat);
        tPed.position.set(patioX, 0.44, tz);
        const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.06, 12), timberMat);
        tTop.position.set(patioX, 0.84, tz);
        const uPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.55, 6), timberMat);
        uPole.position.set(patioX, 1.32, tz);
        // Octagonal patio umbrella canopy
        const uCanopy = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 1.42, 0.44, 8), uMat);
        uCanopy.position.set(patioX, 2.55, tz);
        uCanopy.castShadow = true;
        bg.add(tPed, tTop, uPole, uCanopy);

        // Two bistro chairs flanking each table
        for (const cz of [-0.72, 0.72]) {
          const chSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), timberMat);
          chSeat.position.set(patioX, 0.48, tz + cz);
          const chBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.06), bronzeMat);
          chBack.position.set(patioX, 0.72, tz + cz + Math.sign(cz) * 0.18);
          bg.add(chSeat, chBack);
        }
      }
    }

    const lat = b.side * (halfRoad + 14.5 + b.w * 0.5);
    orientOnRoad(bg, f, lat, -0.04);
    studioCityGroup.add(bg);
  }

  // --------------------------------------------------------------------------
  // 5. REALISTIC MULTI-PART CURB-PARKED SOCAL CARS ALONG VENTURA BLVD
  //    Parked cleanly in parallel bays at s = ±8.85 (occupies [7.9..9.8],
  //    100% outside ±7.0m driving lanes, 100% clear of Mi 0 spawn & Exit 146B!)
  // --------------------------------------------------------------------------
  const parkedSpecs = [
    { dist: -102, side: 1, color: '#d8dce2', type: 'sedan' },
    { dist: -80, side: 1, color: '#243548', type: 'suv' },
    { dist: -54, side: 1, color: '#8e2a2c', type: 'sedan' },
    { dist: -22, side: 1, color: '#e8e4da', type: 'van' },
    { dist: -106, side: -1, color: '#2b3036', type: 'suv' },
    { dist: -76, side: -1, color: '#c4cdd6', type: 'sedan' },
    { dist: -48, side: -1, color: '#395a4b', type: 'sedan' },
    { dist: -20, side: -1, color: '#dfe3e8', type: 'suv' },
    { dist: 24, side: -1, color: '#253952', type: 'sedan' },
    { dist: 44, side: -1, color: '#c84232', type: 'sedan' }
  ];

  const carWheelParts = [];
  const carRimParts = [];
  const carGlassParts = [];
  const carTrimParts = [];
  const carHeadParts = [];
  const carTailParts = [];

  for (const pc of parkedSpecs) {
    const f = frameAtDist(pc.dist);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z) + (pc.side < 0 ? Math.PI : 0);
    const carPos = f.pos.clone().addScaledVector(f.right, pc.side * (halfRoad + 1.85));
    carPos.y += 0.02;

    const carG = new THREE.Group();
    const isVan = pc.type === 'van';
    const isSuv = pc.type === 'suv';
    const len = isVan ? 5.15 : isSuv ? 4.65 : 4.55;
    const wid = isVan ? 1.94 : 1.88;
    const bodyH = isVan ? 1.55 : isSuv ? 0.88 : 0.74;
    const cabH = isVan ? 0.72 : isSuv ? 0.68 : 0.56;
    const cabLen = isVan ? 4.2 : isSuv ? 2.65 : 2.15;
    const cabZ = isVan ? -0.22 : isSuv ? -0.35 : -0.18;

    const paintMat = new THREE.MeshPhysicalMaterial({
      color: pc.color,
      roughness: 0.24,
      metalness: 0.42,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12
    });

    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(wid, bodyH, len), paintMat);
    lowerBody.position.set(0, 0.34 + bodyH * 0.5, 0);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    carG.add(lowerBody);

    const upperCab = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.86, cabH, cabLen), paintMat);
    upperCab.position.set(0, 0.34 + bodyH + cabH * 0.46, cabZ);
    upperCab.castShadow = true;
    carG.add(upperCab);

    carG.position.copy(carPos);
    carG.rotation.y = hdg;
    studioCityGroup.add(carG);

    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(carPos, scQuat, scScale);

    // Greenhouse tinted glass wrap
    const glassG = new THREE.BoxGeometry(wid * 0.88, cabH * 0.74, cabLen * 0.94);
    glassG.translate(0, 0.34 + bodyH + cabH * 0.45, cabZ);
    glassG.applyMatrix4(scMat4);
    carGlassParts.push(glassG);

    // Front/rear bumpers & grille trim
    const frontBump = new THREE.BoxGeometry(wid * 0.96, 0.26, 0.18);
    frontBump.translate(0, 0.38, len * 0.5 + 0.04);
    frontBump.applyMatrix4(scMat4);
    carTrimParts.push(frontBump);

    const rearBump = new THREE.BoxGeometry(wid * 0.96, 0.26, 0.18);
    rearBump.translate(0, 0.38, -len * 0.5 - 0.04);
    rearBump.applyMatrix4(scMat4);
    carTrimParts.push(rearBump);

    // Headlights & taillights
    for (const sx of [-wid * 0.34, wid * 0.34]) {
      const hl = new THREE.BoxGeometry(0.36, 0.16, 0.08);
      hl.translate(sx, 0.34 + bodyH * 0.65, len * 0.5 + 0.03);
      hl.applyMatrix4(scMat4);
      carHeadParts.push(hl);

      const tl = new THREE.BoxGeometry(0.38, 0.16, 0.08);
      tl.translate(sx, 0.34 + bodyH * 0.65, -len * 0.5 - 0.03);
      tl.applyMatrix4(scMat4);
      carTailParts.push(tl);
    }

    // 4 rubber tires + alloy rims
    const wb = len * 0.31;
    for (const wx of [-wid * 0.47, wid * 0.47]) {
      for (const wz of [-wb, wb]) {
        const tire = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 12);
        tire.rotateZ(Math.PI * 0.5);
        tire.translate(wx, 0.35, wz);
        tire.applyMatrix4(scMat4);
        carWheelParts.push(tire);

        const rim = new THREE.CylinderGeometry(0.21, 0.21, 0.26, 10);
        rim.rotateZ(Math.PI * 0.5);
        rim.translate(wx, 0.35, wz);
        rim.applyMatrix4(scMat4);
        carRimParts.push(rim);
      }
    }
  }

  studioCityGroup.add(
    new THREE.Mesh(mergeGeometries(THREE, carWheelParts), new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.88 })),
    new THREE.Mesh(mergeGeometries(THREE, carRimParts), galvSteelMat),
    new THREE.Mesh(mergeGeometries(THREE, carGlassParts), glassMat),
    new THREE.Mesh(mergeGeometries(THREE, carTrimParts), bronzeMat),
    new THREE.Mesh(mergeGeometries(THREE, carHeadParts), new THREE.MeshStandardMaterial({ color: '#eef4ff', roughness: 0.15, metalness: 0.2 })),
    new THREE.Mesh(mergeGeometries(THREE, carTailParts), new THREE.MeshStandardMaterial({ color: '#a81818', roughness: 0.25 }))
  );

  // --------------------------------------------------------------------------
  // 6. TERRACED HOLLYWOOD HILLS SPANISH REVIVAL & MID-CENTURY MODERN VILLAS
  //    Perched cleanly on the green Santa Monica Mtns south slope (Mi 0..6.5) & Verdugo north!
  // --------------------------------------------------------------------------
  const hillRand = mulberry32(91604);
  const villaWallParts = [];
  const villaTileParts = [];
  const villaFlatParts = [];
  const villaGlassParts = [];
  const villaFoundParts = [];

  const villaSpecs = [];
  // South hillside (Santa Monica Mountains / Studio City Hills, s in +56..+178)
  for (let i = 0; i < 18; i++) {
    const mile = lerp(0.15, 6.2, i / 17) + (hillRand() - 0.5) * 0.25;
    const lat = 62 + (i % 3) * 34 + hillRand() * 26;
    // Stay strictly clear of Costco #677 Burbank pad (Mi 5.2..9.5, lat < 94)!
    if (mile > 3.6 && lat < 98) continue;
    villaSpecs.push({ mile: Math.max(0.05, mile), lat, spanish: i % 2 === 0 });
  }
  // North hillside (Verdugo / Studio City north slopes, s in -64..-155)
  for (let i = 0; i < 8; i++) {
    const mile = lerp(0.4, 5.8, i / 7);
    const lat = -(66 + (i % 2) * 38 + hillRand() * 24);
    villaSpecs.push({ mile, lat, spanish: i % 3 !== 0 });
  }

  for (const v of villaSpecs) {
    const u = getTFromMile(v.mile);
    const f = getPointAtMile(v.mile);
    const wx = f.pos.x + f.right.x * v.lat;
    const wz = f.pos.z + f.right.z * v.lat;
    const wy = evaluateTerrainHeight(wx, wz, u, f.pos.y, v.lat);
    const yaw = Math.atan2(f.tangent.x, f.tangent.z) + (hillRand() - 0.5) * 0.55;
    const vw = 10 + hillRand() * 6;
    const vh = v.spanish ? 5.4 + hillRand() * 2.2 : 4.2 + hillRand() * 2.0;
    const vd = 8 + hillRand() * 5;

    scQuat.setFromAxisAngle(UP, yaw);
    scMat4.compose(new THREE.Vector3(wx, wy, wz), scQuat, scScale);

    // Deep cantilevered retaining foundation extending -5.5m into hillside so ZERO floating corners!
    const found = new THREE.BoxGeometry(vw + 1.2, 6.0, vd + 1.2);
    found.translate(0, -2.7, 0);
    found.applyMatrix4(scMat4);
    villaFoundParts.push(found);

    const body = new THREE.BoxGeometry(vw, vh, vd);
    body.translate(0, vh * 0.5 + 0.25, 0);
    body.applyMatrix4(scMat4);
    villaWallParts.push(body);

    const winBand = new THREE.BoxGeometry(vw + 0.16, vh * 0.38, vd * 0.72);
    winBand.translate(0, vh * 0.56 + 0.25, 0);
    winBand.applyMatrix4(scMat4);
    villaGlassParts.push(winBand);

    if (v.spanish) {
      const hip = new THREE.CylinderGeometry(vw * 0.22, Math.max(vw, vd) * 0.72, 2.2, 4);
      hip.rotateY(Math.PI * 0.25);
      hip.translate(0, vh + 1.35, 0);
      hip.applyMatrix4(scMat4);
      villaTileParts.push(hip);
    } else {
      const flatRoof = new THREE.BoxGeometry(vw + 2.4, 0.45, vd + 2.2);
      flatRoof.translate(0, vh + 0.46, 0);
      flatRoof.applyMatrix4(scMat4);
      villaFlatParts.push(flatRoof);
    }
  }

  const villaGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe0a6',
    emissive: new THREE.Color('#ffbe66'),
    emissiveIntensity: 0.4,
    roughness: 0.22,
    metalness: 0.18
  });
  emissiveMats.push({ mat: villaGlowMat, day: 0.12, night: 1.45 });

  if (villaWallParts.length > 0) {
    const vWalls = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, villaWallParts)), stuccoPalettes[0]);
    vWalls.castShadow = true;
    vWalls.receiveShadow = true;
    studioCityGroup.add(
      vWalls,
      new THREE.Mesh(ensureUv1(mergeGeometries(THREE, villaFoundParts)), curbConcreteMat),
      new THREE.Mesh(mergeGeometries(THREE, villaGlassParts), villaGlowMat)
    );
    if (villaTileParts.length > 0) {
      studioCityGroup.add(new THREE.Mesh(ensureUv1(mergeGeometries(THREE, villaTileParts)), terracottaTileMat));
    }
    if (villaFlatParts.length > 0) {
      studioCityGroup.add(new THREE.Mesh(ensureUv1(mergeGeometries(THREE, villaFlatParts)), darkTimberMat));
    }
  }

  // --------------------------------------------------------------------------
  // 7. CALTRANS FLUTED CONCRETE SOUNDWALLS (PBR concrete normal+roughness!)
  //    Cleanly starts past Studio City Ventura Blvd & keeps right side open for Exit 146B!
  // --------------------------------------------------------------------------
  const soundwallTex = createSoundwallTexture(THREE);
  const swPbr = pbr.getTexBundle('concreteCurb');
  const soundwallMat = new THREE.MeshStandardMaterial({
    map: soundwallTex,
    normalMap: swPbr?.normalMap || null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: swPbr?.roughnessMap || null,
    roughness: 0.88
  });
  const swParts = [];
  const soundwallRuns = [
    { m0: 5.8, m1: 11.4, sides: [-1] }, // left side starts cleanly past Studio City Ventura Blvd!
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
  const soundwallMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, swParts)), soundwallMat);
  soundwallMesh.castShadow = true;
  soundwallMesh.receiveShadow = true;
  studioCityGroup.add(soundwallMesh);

  return batchStaticGroupByMaterial(THREE, studioCityGroup);
}

// ============================================================================
// MAIN EXPORT: createDesertWorld(THREE)
// ============================================================================

export function createDesertWorld(THREE) {
  const group = new THREE.Group();
  group.name = 'SouthwestDesertWorld';

  const UP = new THREE.Vector3(0, 1, 0);
  const pbr = initWorldPBR(THREE);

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
  ensureUv1(roadGeo);

  const asphaltTextures = createAsphaltTextures(THREE);
  const pbrRoadTex = pbr.getTexBundle('asphaltRoad');
  const roadNormalMap = pbrRoadTex?.normalMap
    ? pbr.cloneTextureWithRepeat(pbrRoadTex.normalMap, 2, 2)
    : null;
  const roadRoughMap = pbrRoadTex?.roughnessMap
    ? pbr.cloneTextureWithRepeat(pbrRoadTex.roughnessMap, 2, 2)
    : asphaltTextures.roughnessMap;
  const roadAoMap = pbrRoadTex?.aoMap
    ? pbr.cloneTextureWithRepeat(pbrRoadTex.aoMap, 2, 2)
    : null;

  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTextures.map,
    normalMap: roadNormalMap || null,
    normalScale: roadNormalMap ? new THREE.Vector2(1.05, 1.05) : new THREE.Vector2(1, 1),
    bumpMap: !roadNormalMap ? asphaltTextures.bumpMap : null,
    bumpScale: !roadNormalMap ? 0.06 : 0,
    roughnessMap: roadRoughMap,
    aoMap: roadAoMap || null,
    aoMapIntensity: roadAoMap ? 0.55 : 0,
    roughness: 0.9,
    metalness: 0.05
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'HighwayAsphaltRibbon';
  group.add(roadMesh);

  // --------------------------------------------------------------------------
  // 4. COLORADO RIVER (REALISTIC GLSL GERSTNER/CAUSTIC WATER) + PBR BRIDGE (Mi 240.6)
  // --------------------------------------------------------------------------
  const riverLen = 820;
  const riverWidth = 74;
  let riverMesh = null;
  let riverShaderFallback = null;
  let riverWaterUpdate = null;

  try {
    if (typeof createRealisticWater === 'function') {
      riverMesh = createRealisticWater(THREE, riverWidth, riverLen, 'river', {
        name: 'ColoradoRiver',
        segmentsX: 28,
        segmentsZ: 96,
        flowDir: { x: 0, z: 1 },
        shallowColor: '#2fb5b2',
        deepColor: '#0c5264',
        bedColor: '#9c805a',
        causticStrength: 0.78,
        foamStrength: 0.92
      });
      if (riverMesh && riverMesh.geometry) {
        const rvPos = riverMesh.geometry.getAttribute('position');
        for (let i = 0; i < rvPos.count; i++) {
          const z = rvPos.getZ(i);
          const bend = Math.sin(z * 0.011) * 26 + Math.cos(z * 0.005) * 14;
          rvPos.setX(i, rvPos.getX(i) + bend);
        }
        rvPos.needsUpdate = true;
        riverMesh.geometry.computeVertexNormals();
      }
      riverWaterUpdate = riverMesh?.userData?.updateWater || riverMesh?.update || null;
    }
  } catch (err) {
    console.warn('[world-terrain] realistic river water fallback:', err?.message || err);
    riverMesh = null;
  }

  if (!riverMesh) {
    riverShaderFallback = createRiverWaterMaterial(THREE);
    const riverGeo = new THREE.PlaneGeometry(riverWidth, riverLen, 16, 48);
    riverGeo.rotateX(-Math.PI * 0.5);
    const rvPos = riverGeo.getAttribute('position');
    for (let i = 0; i < rvPos.count; i++) {
      const z = rvPos.getZ(i);
      const bend = Math.sin(z * 0.011) * 26 + Math.cos(z * 0.005) * 14;
      rvPos.setX(i, rvPos.getX(i) + bend);
    }
    riverGeo.computeVertexNormals();
    riverMesh = new THREE.Mesh(riverGeo, riverShaderFallback.material);
  }
  riverMesh.position.set(borderFrame.pos.x, 0.0, borderFrame.pos.z);
  riverMesh.rotation.y = Math.atan2(borderFrame.right.x, borderFrame.right.z);
  riverMesh.name = 'ColoradoRiver';
  group.add(riverMesh);

  const concreteMat = pbr.getMat('concreteCurb', { color: '#cec8bd', repeat: [2, 8], roughness: 0.82 });
  const steelBlueMat = pbr.getMat('brushedSteel', { color: '#4c758c', repeat: [1, 6], roughness: 0.36, metalness: 0.72 });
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
  const bridgeConcreteMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, bridgeConcreteParts)), concreteMat);
  bridgeConcreteMesh.castShadow = true;
  bridgeConcreteMesh.receiveShadow = true;
  bridgeConcreteMesh.name = 'ColoradoRiverBridgeConcrete';
  const bridgeSteelMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, bridgeSteelParts)), steelBlueMat);
  bridgeSteelMesh.name = 'ColoradoRiverBridgeSteel';
  group.add(bridgeConcreteMesh, bridgeSteelMesh);

  // --------------------------------------------------------------------------
  // 5. AUTHENTIC STUDIO CITY / VENTURA BLVD CORRIDOR, VILLAS & CALTRANS SOUNDWALLS
  // --------------------------------------------------------------------------
  const emissiveMats = [];
  const flashingMats = [];

  const studioCityGroup = buildStudioCityCorridor(THREE, {
    startFrame,
    startFlatTan,
    startFlatRight,
    totalLen,
    halfRoad,
    getPointAtMile,
    evaluateTerrainHeight,
    getTFromMile,
    pbr,
    emissiveMats,
    UP
  });
  group.add(studioCityGroup);

  // --------------------------------------------------------------------------
  // 6. MAJESTIC SCULPTED MOUNTAIN MASSIFS (Santa Monica, Verdugo, San Jacinto, Harcuvar, Camelback!)
  // --------------------------------------------------------------------------
  const sandstoneTextures = createSandstoneStrataTextures(THREE);
  const pbrSandstoneTex = pbr.getTexBundle('sandstoneStriated');
  const mtnSandstoneNormal = pbrSandstoneTex?.normalMap
    ? pbr.cloneTextureWithRepeat(pbrSandstoneTex.normalMap, 4, 3)
    : null;
  const mtnSandstoneRough = pbrSandstoneTex?.roughnessMap
    ? pbr.cloneTextureWithRepeat(pbrSandstoneTex.roughnessMap, 4, 3)
    : null;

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
    normalMap: mtnSandstoneNormal,
    roughnessMap: mtnSandstoneRough,
    bumpMap: sandstoneTextures.bumpMap
  });
  harcuvar.position.set(3640, 14, -370);
  group.add(harcuvar);

  // Iconic Camelback Mountain clearly OUTSIDE the 420x420 Phoenix plateau to the NE (+242, -284 from hub!)
  const camelback = buildMountainRangeMesh(THREE, {
    width: 390,
    depth: 155,
    peaks: [
      { x: -102, z: 10, rx: 36, rz: 30, h: 98 },
      { x: -10, z: 0, rx: 82, rz: 48, h: 176 },
      { x: 96, z: -6, rx: 64, rz: 44, h: 118 }
    ],
    baseColor: '#a24e35',
    midColor: '#cc673c',
    topColor: '#f0a25c',
    seed: 88.2,
    normalMap: mtnSandstoneNormal,
    roughnessMap: mtnSandstoneRough,
    bumpMap: sandstoneTextures.bumpMap
  });
  camelback.position.set(phoenixHubOrigin.x + 260, phoenixHubOrigin.y - 4, phoenixHubOrigin.z - 280);
  camelback.rotation.y = -0.18;
  camelback.name = 'CamelbackMountain';
  group.add(camelback);

  // --------------------------------------------------------------------------
  // 7. REAL HIGHWAY EXITS, SWEEPING RAMPS, CLEAN STATION PADS (HANDOFF TO walkable-interiors.js!),
  //    CALTRANS / ADOT GANTRIES (ZERO CLIP & >= 45m CLEARANCE!), ARCHES, US-60 FORK & BARRICADES
  // --------------------------------------------------------------------------
  const costcoPadTextures = createStationPadTextures(THREE, 'costco');
  const lovesPadTextures = createStationPadTextures(THREE, 'loves');
  const rampMat = new THREE.MeshStandardMaterial({
    map: createRampAsphaltTexture(THREE),
    normalMap: roadNormalMap || null,
    normalScale: roadNormalMap ? new THREE.Vector2(0.95, 0.95) : new THREE.Vector2(1, 1),
    bumpMap: !roadNormalMap ? asphaltTextures.bumpMap : null,
    bumpScale: !roadNormalMap ? 0.05 : 0,
    roughnessMap: roadRoughMap || null,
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
      emissiveMats,
      pbr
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

  // (a) Exit 146B — Costco #677 Burbank Station Pad + Sweeping Ramps (Mi 7.5, RIGHT)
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

  // (b) US-101 / SR-134 East Burbank Caltrans Green Overhead Gantry (Mi 14.2 — 08c FIX!)
  //     Moved cleanly to Mi 14.2 (~105m clear of Costco #677 Burbank pylon & ~86m clear of canopy!)
  //     Eliminates the 08c gantry/pylon visual clipping bug 100% AND keeps Ventura Blvd boulevard-authentic!
  const caltransLaunchTex = createSignTexture(THREE, {
    width: 1408,
    height: 404,
    baseWidth: 680,
    baseHeight: 196,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 18,
    safeLeftRatio: 0.21,
    safeRightRatio: 0.08,
    drawExtra: (ctx) => {
      ctx.fillStyle = '#faf6ee';
      ctx.fillRect(32, 34, 76, 58);
      ctx.strokeStyle = '#14181c';
      ctx.lineWidth = 4;
      ctx.strokeRect(32, 34, 76, 58);
      ctx.fillStyle = '#14181c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 30px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('101', 70, 64);

      ctx.fillStyle = '#12704a';
      ctx.fillRect(32, 106, 76, 54);
      ctx.strokeStyle = '#faf6ee';
      ctx.lineWidth = 4;
      ctx.strokeRect(32, 106, 76, 54);
      ctx.fillStyle = '#faf6ee';
      ctx.font = '900 28px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('134', 70, 134);
    },
    lines: [
      { text: 'US-101 / SR-134 EAST · BURBANK', x: 0.57, y: 0.38, maxWidthRatio: 0.68, color: '#faf6ee', font: '900 32px "Space Grotesk", system-ui, sans-serif' },
      { text: 'GLENDALE · PASADENA · I-210 / I-10 EAST', x: 0.57, y: 0.74, maxWidthRatio: 0.68, color: '#d9f5e6', font: '700 20px "Inter", system-ui, sans-serif' }
    ]
  });
  const fwySign = buildOverheadHighwayGantry(THREE, caltransLaunchTex, 22, 9.2, pbr);
  const fwyFrame = getPointAtMile(14.2);
  orientOnRoad(fwySign, fwyFrame, 0, 0);
  addSignKeepout(fwyFrame.pos.x, fwyFrame.pos.z, 18.0);
  group.add(fwySign);

  // (c) I-10 East San Gorgonio Pass Overhead Gantry (Mi 72.0)
  const i10PassTex = createSignTexture(THREE, {
    width: 1408,
    height: 404,
    baseWidth: 680,
    baseHeight: 192,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 18,
    safeLeftRatio: 0.22,
    safeRightRatio: 0.08,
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
      ctx.textBaseline = 'middle';
      ctx.font = '900 42px "Space Grotesk", sans-serif';
      ctx.fillText('10', 78, 106);
    },
    lines: [
      { text: 'I-10 EAST · SAN GORGONIO PASS', x: 0.57, y: 0.39, maxWidthRatio: 0.68, color: '#faf6ee', font: '900 32px "Space Grotesk", sans-serif' },
      { text: 'PALM DESERT · COACHELLA · PHOENIX', x: 0.57, y: 0.74, maxWidthRatio: 0.68, color: '#d9f5e6', font: '700 20px "Inter", sans-serif' }
    ]
  });
  const i10PassSign = buildOverheadHighwayGantry(THREE, i10PassTex, 22, 9.2, pbr);
  const i10PassFrame = getPointAtMile(72.0);
  orientOnRoad(i10PassSign, i10PassFrame, 0, 0);
  addSignKeepout(i10PassFrame.pos.x, i10PassFrame.pos.z, 18.0);
  group.add(i10PassSign);

  // (d) Whitewater Rest Area CLOSED (Mi 106.0, right shoulder)
  const whitewaterClosed = buildClosedDetourBarricade(
    THREE,
    'WHITEWATER REST AREA',
    'CLOSED · USE PALM DESERT COSTCO',
    flashingMats,
    pbr
  );
  orientOnRoad(whitewaterClosed, getPointAtMile(106.0), halfRoad + 1.0, 0);
  group.add(whitewaterClosed);

  // (e) Exit 131 Overhead Sign + Costco #441 Palm Desert Station Pad (Mi 128.8, RIGHT)
  const exit131Tex = createSignTexture(THREE, {
    width: 1408,
    height: 404,
    baseWidth: 680,
    baseHeight: 192,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 18,
    lines: [
      { text: 'EXIT 131 · MONTEREY AVE → DINAH SHORE', y: 0.38, maxWidthRatio: 0.80, color: '#faf6ee', font: '900 30px "Space Grotesk", sans-serif' },
      { text: 'COSTCO #441 PALM DESERT ($4.159) · RIGHT LANE ↗', y: 0.74, maxWidthRatio: 0.80, color: '#fde68a', font: '800 20px "Inter", sans-serif' }
    ]
  });
  const exit131Sign = buildOverheadHighwayGantry(THREE, exit131Tex, 22, 9.2, pbr);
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
    width: 1408,
    height: 404,
    baseWidth: 680,
    baseHeight: 192,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 18,
    lines: [
      { text: 'EXIT 146 · DILLON RD · COACHELLA', y: 0.38, maxWidthRatio: 0.80, color: '#faf6ee', font: '900 32px "Space Grotesk", sans-serif' },
      { text: "LOVE'S #207 ($4.299 / $3.989 NET W/ APP + PP) ↗", y: 0.74, maxWidthRatio: 0.80, color: '#fde68a', font: '800 20px "Inter", sans-serif' }
    ]
  });
  const exit146Sign = buildOverheadHighwayGantry(THREE, exit146Tex, 22, 9.2, pbr);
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
    flashingMats,
    pbr
  );
  orientOnRoad(boxCanyonClosed, getPointAtMile(158.0), halfRoad + 1.0, 0);
  boxCanyonClosed.name = 'BoxCanyonClosed';
  group.add(boxCanyonClosed);

  // (h) WELCOME TO ARIZONA Arch (Mi 242.5, east end of Colorado River Bridge!)
  const azArch = buildArizonaWelcomeArch(THREE, emissiveMats, pbr);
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
      borderWidth: 16,
      boardW: 7.4,
      boardH: 3.7,
      yCenter: 4.5,
      lines: [
        { text: 'DOME ROCK WORK ZONE', y: 0.35, color: '#1b1815', font: '900 34px "Space Grotesk", sans-serif' },
        { text: '1-LANE MERGE AHEAD', y: 0.68, color: '#1b1815', font: '800 32px "Space Grotesk", sans-serif' }
      ]
    },
    emissiveMats,
    pbr
  );
  orientOnRoad(domeRockSign, getPointAtMile(245.2), -(halfRoad + 5.5), 0);
  group.add(domeRockSign);

  // (j) Exit 17 ADOT Overhead Sign + PILOT [E15] SKIP Warning + Love's #286 (R) & Pilot #328 (L) Pads!
  //     Spaced strictly >= 50m clear of Exit 17 gore sign & Love's pylon!
  const pilotSkipSign = buildRoadsideBillboard(
    THREE,
    {
      width: 512,
      height: 256,
      bg: '#1c1816',
      headerBg: '#d43628',
      headerRatio: 0.34,
      borderColor: '#f5b83d',
      borderWidth: 14,
      boardW: 9.2,
      boardH: 4.6,
      yCenter: 5.4,
      lines: [
        { text: '⚠ FUEL ALERT · EXIT 17', y: 0.18, color: '#ffffff', font: '900 30px "Space Grotesk", sans-serif' },
        { text: 'PILOT [E15] — SKIP!', y: 0.54, color: '#fbbf24', font: '900 40px "Space Grotesk", sans-serif' },
        { text: "LOVE'S #286 PURE REG 87 · RIGHT EXIT ↗", y: 0.82, color: '#faf6ee', font: '700 20px "Inter", sans-serif' }
      ]
    },
    emissiveMats,
    pbr
  );
  const pilotSkipFrame = getPointAtMile(249.6);
  orientOnRoad(pilotSkipSign, pilotSkipFrame, halfRoad + 6.5, 0);
  addSignKeepout(pilotSkipSign.position.x, pilotSkipSign.position.z, 14.0);
  group.add(pilotSkipSign);

  const exit17Tex = createSignTexture(THREE, {
    width: 1408,
    height: 404,
    baseWidth: 680,
    baseHeight: 192,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 18,
    lines: [
      { text: 'EXIT 17 · QUARTZSITE AVE · MAIN ST', y: 0.38, maxWidthRatio: 0.80, color: '#faf6ee', font: '900 32px "Space Grotesk", sans-serif' },
      { text: "LOVE'S #286 REG 87 (RIGHT ↗)  ·  PILOT [E15] (LEFT)", y: 0.74, maxWidthRatio: 0.80, color: '#fde68a', font: '800 19px "Inter", sans-serif' }
    ]
  });
  const exit17Sign = buildOverheadHighwayGantry(THREE, exit17Tex, 22, 9.2, pbr);
  const exit17Frame = getPointAtMile(251.0);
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
    width: 1408,
    height: 404,
    baseWidth: 680,
    baseHeight: 196,
    bg: '#0f6040',
    borderColor: '#f6f3ea',
    borderWidth: 18,
    safeLeftRatio: 0.21,
    safeRightRatio: 0.08,
    drawExtra: (ctx) => {
      ctx.fillStyle = '#faf6ee';
      ctx.fillRect(34, 44, 78, 70);
      ctx.strokeStyle = '#14181c';
      ctx.lineWidth = 4;
      ctx.strokeRect(34, 44, 78, 70);
      ctx.fillStyle = '#14181c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 36px "Space Grotesk", sans-serif';
      ctx.fillText('60', 73, 81);
    },
    lines: [
      { text: 'EXIT 31 · US-60 EAST · SALOME · WICKENBURG', x: 0.57, y: 0.39, maxWidthRatio: 0.68, color: '#faf6ee', font: '900 28px "Space Grotesk", sans-serif' },
      { text: 'SCENIC SONORAN ROUTE (LEFT ↖)  ·  I-10 DIRECT (RIGHT ↗)', x: 0.57, y: 0.74, maxWidthRatio: 0.68, color: '#fde68a', font: '700 18px "Inter", sans-serif' }
    ]
  });
  const exit31Sign = buildOverheadHighwayGantry(THREE, exit31Tex, 22, 9.2, pbr);
  const exit31Frame = getPointAtMile(269.5);
  orientOnRoad(exit31Sign, exit31Frame, 0, 0);
  addSignKeepout(exit31Frame.pos.x, exit31Frame.pos.z, 18.0);
  group.add(exit31Sign);

  // Visible I-10 Direct Escape Hatch spur branching cleanly off right shoulder at Exit 31 (Mi 271.5)
  const forkFrame = getPointAtMile(271.5);
  const escapeStub = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(10.0, 0.14, 84)), rampMat);
  escapeStub.receiveShadow = true;
  orientOnRoad(escapeStub, forkFrame, halfRoad + 17.5, -0.05, -0.24);
  escapeStub.position.addScaledVector(forkFrame.tangent, 44);
  group.add(escapeStub);

  // (l) Historic Wickenburg Western Welcome Arch (Mi 351.2) & 8 Road-Conforming Brick/Adobe Storefronts (Mi 350.3–354.9)
  const wickenburgTown = buildWickenburgWesternTown(THREE, emissiveMats, getPointAtMile, pbr);
  wickenburgTown.name = 'HistoricWickenburgTown';
  group.add(wickenburgTown);

  // (m) ADOT Phoenix Downtown Exit 145A Overhead Gantry (Mi 386.5 — cleanly outside 420x420 campus!)
  const phxTex = createSignTexture(THREE, {
    width: 1408,
    height: 404,
    baseWidth: 680,
    baseHeight: 196,
    bg: '#0f6040',
    borderColor: '#f6f2e8',
    borderWidth: 18,
    lines: [
      { text: 'I-10 EAST · EXIT 145A · 7TH ST / WASHINGTON / POLK', y: 0.38, maxWidthRatio: 0.80, color: '#faf6ee', font: '900 27px "Space Grotesk", sans-serif' },
      { text: "DOWNTOWN PHOENIX  ·  CENTRAL STATION 8'2\"  ·  PCC  ·  SONESTA", y: 0.74, maxWidthRatio: 0.80, color: '#fde68a', font: '700 18px "Inter", sans-serif' }
    ]
  });
  const phxSign = buildOverheadHighwayGantry(THREE, phxTex, 22, 9.2, pbr);
  const phxSignFrame = getPointAtMile(386.5);
  orientOnRoad(phxSign, phxSignFrame, 0, 0);
  addSignKeepout(phxSignFrame.pos.x, phxSignFrame.pos.z, 18.0);
  group.add(phxSign);

  // --------------------------------------------------------------------------
  // 8. GPU-INSTANCED BOTANICAL FLORA (foliage-pro.js — ZERO BLOB TREES!),
  //    SPINNING WIND TURBINES, PBR SANDSTONE MESAS & CONSTRUCTION CONES
  // --------------------------------------------------------------------------
  const rand = mulberry32(20261216);
  const dummy = new THREE.Object3D();
  const instColor = new THREE.Color();
  const localPalmTop = new THREE.Vector3();

  const foliage = createFoliageBuilders(THREE, {
    heightCanvasToNormalTexture: pbr.lib?.heightCanvasToNormalTexture || null
  });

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
    if (mile < 6.0 && Math.abs(lat) < 38) return null;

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

  // Helper: populate paired trunk + canopy GPU InstancedMeshes sharing identical (0,0,0) ground transforms
  function addPairedFoliageInstances(namePrefix, trunkGeo, trunkMat, canopyGeo, canopyMat, spots, tintPalette, opts = {}) {
    if (!spots.length || !trunkGeo || !canopyGeo) return null;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, spots.length);
    trunks.name = `${namePrefix}_Trunks`;
    canopies.name = `${namePrefix}_Canopies`;
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    canopies.castShadow = opts.canopyShadow ?? true;
    canopies.receiveShadow = true;

    for (let i = 0; i < spots.length; i++) {
      const p = spots[i];
      const yaw = p.yaw ?? rand() * Math.PI * 2;
      const sx = p.sx ?? p.sc;
      const sy = p.sy ?? p.sc;
      const sz = p.sz ?? p.sc;
      dummy.position.set(p.wx, p.wy - (opts.sinkY ?? 0.14), p.wz);
      dummy.rotation.set(p.tiltX ?? 0, yaw, p.tiltZ ?? 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      canopies.setMatrixAt(i, dummy.matrix);
      if (tintPalette && tintPalette.length) {
        instColor.set(tintPalette[i % tintPalette.length]);
        canopies.setColorAt(i, instColor);
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    group.add(trunks, canopies);
    return { trunks, canopies };
  }

  // 8A. STUDIO CITY / BURBANK / LA LEAFY TREES (Olive, Jacaranda, Ficus, Sycamore) + FEATHERY CYPRESS (Mi 0–55!)
  const oliveSpots = [];
  const jacarandaSpots = [];
  const ficusSpots = [];
  const sycamoreSpots = [];
  const cypressSpots = [];

  // Ventura Blvd lined with lush purple-blooming Jacarandas, Olives & Ficus in brick planters (s = ±11.7)
  for (let d = -120; d <= 52; d += 18) {
    if (Math.abs(d - -36) < 8 || Math.abs(d - 12) < 8) continue; // clear of crosswalks & signals!
    let f;
    if (d < 0) {
      f = { pos: startFrame.pos.clone().addScaledVector(startFlatTan, d), right: startFlatRight };
    } else {
      f = getPointAtMile((d / totalLen) * TOTAL_MILES);
    }
    for (const side of [-1, 1]) {
      if (side > 0 && d > 14) continue; // keep right-shoulder Exit 146B approach 100% clear!
      const lat = side * (halfRoad + 4.7);
      const wx = f.pos.x + f.right.x * lat;
      const wz = f.pos.z + f.right.z * lat;
      if (isNearHighwaySign(wx, wz, 2.5)) continue;
      const slot = Math.abs(Math.round(d / 18)) + (side > 0 ? 1 : 0);
      if (slot % 3 === 0) jacarandaSpots.push({ wx, wy: f.pos.y + 0.2, wz, sc: 0.92 + rand() * 0.24 });
      else if (slot % 3 === 1) oliveSpots.push({ wx, wy: f.pos.y + 0.2, wz, sc: 0.96 + rand() * 0.24 });
      else ficusSpots.push({ wx, wy: f.pos.y + 0.2, wz, sc: 0.88 + rand() * 0.22 });
    }
  }

  // Studio City, Santa Monica Hills, Burbank, Glendale & Pasadena slopes (Mi 0.1–55)
  for (let i = 0; i < 260; i++) {
    const sp = sampleCorridorSpot(0.1, 55, 16, 138);
    if (!sp) continue;
    const mod = i % 10;
    if ((mod === 0 || mod === 5) && sp.mile < 32) {
      jacarandaSpots.push({ ...sp, sc: 0.88 + rand() * 0.42 });
    } else if (mod === 1 || mod === 6) {
      ficusSpots.push({ ...sp, sc: 0.84 + rand() * 0.46 });
    } else if (mod === 2 && sp.mile < 45) {
      sycamoreSpots.push({ ...sp, sc: 0.85 + rand() * 0.44 });
    } else {
      oliveSpots.push({ ...sp, sc: 0.85 + rand() * 0.52 });
    }
  }
  for (let i = 0; i < 115; i++) {
    const sp = sampleCorridorSpot(0.1, 46, 15, 118);
    if (sp) cypressSpots.push({ ...sp, sc: 0.78 + rand() * 0.48 });
  }

  // Light near-white tints preserve full 512px botanical texture vibrancy + vertex AO (see foliage-pro contract!)
  const oliveTints = ['#f2f7ee', '#eaf2e5', '#f6faf2', '#e4eedf'];
  const jacTints = ['#faf5ff', '#f2e8ff', '#fff8ff', '#ebe0ff'];
  const ficusTints = ['#eef6ea', '#e6f2e2', '#f4faf0'];
  const sycamoreTints = ['#f5f6ea', '#eef2e2', '#faf8ed'];
  const cypressTints = ['#eaf2ea', '#e0ece2', '#f2f7f0'];

  const oliveTree = foliage.buildLeafyStreetTree('olive');
  const jacTree = foliage.buildLeafyStreetTree('jacaranda');
  const ficusTree = foliage.buildLeafyStreetTree('ficus');
  const sycamoreTree = foliage.buildLeafyStreetTree('sycamore');
  const cypressTree = foliage.buildCypressTree();

  addPairedFoliageInstances('LA_Olive', oliveTree.trunkGeo, oliveTree.trunkMat, oliveTree.canopyGeo, oliveTree.canopyMat, oliveSpots, oliveTints);
  addPairedFoliageInstances('LA_Jacaranda', jacTree.trunkGeo, jacTree.trunkMat, jacTree.canopyGeo, jacTree.canopyMat, jacarandaSpots, jacTints);
  addPairedFoliageInstances('LA_Ficus', ficusTree.trunkGeo, ficusTree.trunkMat, ficusTree.canopyGeo, ficusTree.canopyMat, ficusSpots, ficusTints);
  addPairedFoliageInstances('LA_Sycamore', sycamoreTree.trunkGeo, sycamoreTree.trunkMat, sycamoreTree.canopyGeo, sycamoreTree.canopyMat, sycamoreSpots, sycamoreTints);
  addPairedFoliageInstances('LA_Cypress', cypressTree.trunkGeo, cypressTree.trunkMat, cypressTree.canopyGeo, cypressTree.canopyMat, cypressSpots, cypressTints);

  // 8B. SAN GORGONIO SPINNING WIND TURBINES (42 turbines, 3 InstancedMeshes!)
  const turbineCount = 42;
  const turbineData = [];
  const towerGeo = new THREE.CylinderGeometry(0.42, 1.05, 30, 10);
  towerGeo.translate(0, 15, 0);
  const nacelleGeo = new THREE.BoxGeometry(1.5, 1.5, 3.8);
  const rotorGeo = buildTurbineRotorGeometry(THREE);

  const turbineWhiteMat = pbr.getMat('brushedSteel', { color: '#f4f3ee', roughness: 0.36, metalness: 0.24 });
  const turbineTowers = new THREE.InstancedMesh(ensureUv1(towerGeo), turbineWhiteMat, turbineCount);
  const turbineNacelles = new THREE.InstancedMesh(ensureUv1(nacelleGeo), turbineWhiteMat, turbineCount);
  const turbineRotors = new THREE.InstancedMesh(ensureUv1(rotorGeo), turbineWhiteMat, turbineCount);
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

  // 8C. CALIFORNIA FAN PALMS (Studio City, LA & Phoenix Approach) + COACHELLA DATE PALM OASES!
  function addPalmInstances(namePrefix, palmBuilder, spots, tintPalette) {
    if (!spots.length || !palmBuilder) return;
    const trunks = new THREE.InstancedMesh(palmBuilder.trunkGeo, palmBuilder.trunkMat, spots.length);
    const skirts = new THREE.InstancedMesh(palmBuilder.skirtGeo, palmBuilder.skirtMat, spots.length);
    const crowns = new THREE.InstancedMesh(palmBuilder.crownGeo, palmBuilder.crownMat, spots.length);
    trunks.name = `${namePrefix}_Trunks`;
    skirts.name = `${namePrefix}_Skirts`;
    crowns.name = `${namePrefix}_Crowns`;
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    crowns.castShadow = true;
    crowns.receiveShadow = true;

    spots.forEach((p, idx) => {
      const yaw = rand() * Math.PI * 2;
      const baseY = p.wy - 0.22;
      dummy.position.set(p.wx, baseY, p.wz);
      dummy.rotation.set(p.lean, yaw, p.lean * 0.5);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      // Compute exact world position of trunk top ring (0, h, 0) rotated by trunk Euler!
      localPalmTop.set(0, p.h, 0).applyEuler(dummy.rotation);
      const cScale = 0.86 + (p.h / 16) * 0.28;
      dummy.position.set(p.wx + localPalmTop.x, baseY + localPalmTop.y, p.wz + localPalmTop.z);
      dummy.rotation.set(p.lean * 0.5, yaw, p.lean * 0.25);
      dummy.scale.setScalar(cScale);
      dummy.updateMatrix();
      skirts.setMatrixAt(idx, dummy.matrix);
      crowns.setMatrixAt(idx, dummy.matrix);

      if (tintPalette && tintPalette.length) {
        instColor.set(tintPalette[idx % tintPalette.length]);
        crowns.setColorAt(idx, instColor);
      }
    });
    trunks.instanceMatrix.needsUpdate = true;
    skirts.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    group.add(trunks, skirts, crowns);
  }

  const fanPalmSpots = [];
  // Iconic tall California Fan Palms lining Ventura Blvd in Studio City!
  for (let d = -110; d <= 44; d += 22) {
    if (Math.abs(d - -36) < 7 || Math.abs(d - 12) < 7) continue;
    const f = d < 0
      ? { pos: startFrame.pos.clone().addScaledVector(startFlatTan, d), right: startFlatRight }
      : getPointAtMile((d / totalLen) * TOTAL_MILES);
    for (const side of [-1, 1]) {
      if (side > 0 && d > 12) continue; // keep Exit 146B right approach 100% open!
      const lat = side * (halfRoad + 10.6);
      const wx = f.pos.x + f.right.x * lat;
      const wz = f.pos.z + f.right.z * lat;
      if (isNearHighwaySign(wx, wz, 2.5)) continue;
      fanPalmSpots.push({ wx, wy: f.pos.y, wz, h: 13.8 + rand() * 4.6, lean: (rand() - 0.5) * 0.08 });
    }
  }
  for (let i = 0; i < 105; i++) {
    const sp = sampleCorridorSpot(0.4, 54, 16, 78);
    if (sp) fanPalmSpots.push({ ...sp, h: 13.2 + rand() * 6.5, lean: (rand() - 0.5) * 0.11 });
  }
  for (let m = 376; m <= 389.5; m += 1.6) {
    const frame = getPointAtMile(m);
    if (frame.pos.x > phoenixHubOrigin.x - PHOENIX_CAMPUS_HALF - 8) break;
    for (const side of [-1, 1]) {
      const lat = side * (halfRoad + 5.2);
      const wx = frame.pos.x + frame.right.x * lat;
      const wz = frame.pos.z + frame.right.z * lat;
      if (isNearHighwaySign(wx, wz, 2.0)) continue;
      fanPalmSpots.push({ wx, wy: frame.pos.y - 0.1, wz, h: 12.8 + rand() * 1.4, lean: side * 0.04 });
    }
  }

  const datePalmSpots = [];
  for (let i = 0; i < 105; i++) {
    const sp = sampleCorridorSpot(114, 156, 14, 82);
    if (sp) datePalmSpots.push({ ...sp, h: 10.4 + rand() * 5.2, lean: (rand() - 0.5) * 0.09 });
  }

  const fanPalmBuilder = foliage.buildCaliforniaFanPalm();
  const datePalmBuilder = foliage.buildDatePalm();
  addPalmInstances('CaliforniaFanPalms', fanPalmBuilder, fanPalmSpots, ['#f4faee', '#ebf4e4', '#ffffff', '#e6f0de']);
  addPalmInstances('CoachellaDatePalms', datePalmBuilder, datePalmSpots, ['#f2f8ee', '#e9f2e6', '#ffffff', '#e4eee0']);

  // 8D. ~550 12-RIBBED PLEATED SAGUARO CACTI + WHITE CROWN BLOSSOMS (ALL 4 VARIANTS!)
  const saguaroTints = ['#f4faee', '#eaf4e4', '#ffffff', '#e4efe0'];
  const saguaroCounts = [160, 145, 130, 115];

  for (let variant = 0; variant < 4; variant++) {
    const count = saguaroCounts[variant];
    const spots = [];
    let guard = 0;
    while (spots.length < count && guard < count * 5) {
      guard++;
      const minM = rand() < 0.12 ? 248 : 266;
      const maxM = 385;
      const sp = sampleCorridorSpot(minM, maxM, 12.0, 172);
      if (sp) spots.push(sp);
    }

    const sag = foliage.buildRibbedSaguaro(variant);
    const sMesh = new THREE.InstancedMesh(sag.geometry, sag.material, spots.length);
    const fMesh = new THREE.InstancedMesh(sag.flowerGeo, sag.flowerMat, spots.length);
    sMesh.name = `RibbedSaguaro_v${variant}`;
    fMesh.name = `SaguaroBlossoms_v${variant}`;
    sMesh.castShadow = true;
    sMesh.receiveShadow = true;

    spots.forEach((sp, i) => {
      const sc = 0.76 + rand() * 0.64;
      dummy.position.set(sp.wx, sp.wy - 0.25, sp.wz);
      dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
      dummy.scale.set(sc * (0.93 + rand() * 0.14), sc, sc * (0.93 + rand() * 0.14));
      dummy.updateMatrix();
      sMesh.setMatrixAt(i, dummy.matrix);
      fMesh.setMatrixAt(i, dummy.matrix);

      instColor.set(saguaroTints[i % saguaroTints.length]);
      sMesh.setColorAt(i, instColor);
    });
    sMesh.instanceMatrix.needsUpdate = true;
    fMesh.instanceMatrix.needsUpdate = true;
    if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
    group.add(sMesh, fMesh);
  }

  // 8E. OCOTILLO W/ SCARLET BLOOMS, 14-RIBBED BARREL CACTUS, ALPHA-CUTOUT CREOSOTE,
  //     WIND-SWAYING DESERT BUNCHGRASS & STRATIFIED DESERT BOULDERS (foliage-pro.js!)
  const desertFlora = foliage.buildDesertScrubAndRocks();

  // Multi-cane spiny Ocotillo + scarlet flame tips (Desert biomes ONLY — ZERO cacti in Studio City!)
  const ocotilloSpots = [];
  for (let i = 0; i < 165; i++) {
    const sp = sampleCorridorSpot(248, 384, 12, 98);
    if (sp) ocotilloSpots.push(sp);
  }
  if (ocotilloSpots.length > 0 && desertFlora.ocotillo) {
    const ocCanes = new THREE.InstancedMesh(desertFlora.ocotillo.caneGeo, desertFlora.ocotillo.caneMat, ocotilloSpots.length);
    const ocTips = new THREE.InstancedMesh(desertFlora.ocotillo.tipGeo, desertFlora.ocotillo.tipMat, ocotilloSpots.length);
    ocCanes.castShadow = true;
    ocotilloSpots.forEach((sp, i) => {
      const sc = 0.78 + rand() * 0.58;
      dummy.position.set(sp.wx, sp.wy - 0.14, sp.wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      ocCanes.setMatrixAt(i, dummy.matrix);
      ocTips.setMatrixAt(i, dummy.matrix);
    });
    ocCanes.instanceMatrix.needsUpdate = true;
    ocTips.instanceMatrix.needsUpdate = true;
    group.add(ocCanes, ocTips);
  }

  // 14-ribbed Golden Barrel Cactus (Coachella, Mojave, Sonoran!)
  const barrelSpots = [];
  for (let i = 0; i < 235; i++) {
    const sp = sampleCorridorSpot(118, 384, 11.2, 82);
    if (sp) barrelSpots.push(sp);
  }
  if (barrelSpots.length > 0 && desertFlora.barrelCactus) {
    const barrelMesh = new THREE.InstancedMesh(desertFlora.barrelCactus.geo, desertFlora.barrelCactus.mat, barrelSpots.length);
    barrelMesh.castShadow = true;
    barrelMesh.receiveShadow = true;
    barrelSpots.forEach((sp, i) => {
      const sc = 0.68 + rand() * 0.78;
      dummy.position.set(sp.wx, sp.wy - 0.08, sp.wz);
      dummy.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.35), sc);
      dummy.updateMatrix();
      barrelMesh.setMatrixAt(i, dummy.matrix);
      instColor.set(i % 2 === 0 ? '#f6faec' : '#ebf3df');
      barrelMesh.setColorAt(i, instColor);
    });
    barrelMesh.instanceMatrix.needsUpdate = true;
    if (barrelMesh.instanceColor) barrelMesh.instanceColor.needsUpdate = true;
    group.add(barrelMesh);
  }

  // Alpha-cutout multi-card Creosote Desert Bushes + Colorado River Tamarisk banks (ZERO Dodecahedrons!)
  const creosoteSpots = [];
  for (let i = 0; i < 380; i++) {
    const sp = sampleCorridorSpot(18, 385, 11.5, 122);
    if (sp) creosoteSpots.push({ ...sp, river: false });
  }
  for (let i = 0; i < 65; i++) {
    const zOff = (rand() - 0.5) * 340;
    const bankSide = rand() < 0.5 ? -1 : 1;
    const xBank = bankSide * (riverWidth * 0.5 + 4 + rand() * 24);
    const rot = Math.atan2(borderFrame.right.x, borderFrame.right.z);
    const wx = borderFrame.pos.x + xBank * Math.cos(rot) + zOff * Math.sin(rot);
    const wz = borderFrame.pos.z - xBank * Math.sin(rot) + zOff * Math.cos(rot);
    if (Math.abs(zOff) > 12) {
      creosoteSpots.push({ wx, wy: 0.3 + rand() * 1.4, wz, mile: 240.6, river: true });
    }
  }
  if (creosoteSpots.length > 0 && desertFlora.creosote) {
    const creosoteMesh = new THREE.InstancedMesh(desertFlora.creosote.geo, desertFlora.creosote.mat, creosoteSpots.length);
    creosoteMesh.castShadow = true;
    creosoteMesh.receiveShadow = true;
    creosoteSpots.forEach((sp, i) => {
      const sc = sp.river ? 1.35 + rand() * 1.45 : 0.72 + rand() * 0.95;
      dummy.position.set(sp.wx, sp.wy - 0.08, sp.wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.8 + rand() * 0.35), sc);
      dummy.updateMatrix();
      creosoteMesh.setMatrixAt(i, dummy.matrix);
      if (sp.river) instColor.set('#d2f0d2');
      else if (sp.mile < 58) instColor.set(i % 2 === 0 ? '#e0f0d8' : '#d8ead2');
      else instColor.set(i % 2 === 0 ? '#f4f4e4' : '#ecead4');
      creosoteMesh.setColorAt(i, instColor);
    });
    creosoteMesh.instanceMatrix.needsUpdate = true;
    if (creosoteMesh.instanceColor) creosoteMesh.instanceColor.needsUpdate = true;
    group.add(creosoteMesh);
  }

  // Wind-swaying Desert Bunchgrass Tufts along shoulders, washes & riverbanks
  const grassSpots = [];
  for (let i = 0; i < 420; i++) {
    const sp = sampleCorridorSpot(48, 385, 10.5, 92);
    if (sp) grassSpots.push(sp);
  }
  if (grassSpots.length > 0 && desertFlora.grassTuft) {
    const grassMesh = new THREE.InstancedMesh(desertFlora.grassTuft.geo, desertFlora.grassTuft.mat, grassSpots.length);
    grassMesh.receiveShadow = true;
    grassSpots.forEach((sp, i) => {
      const sc = 0.75 + rand() * 0.95;
      dummy.position.set(sp.wx, sp.wy - 0.06, sp.wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.4), sc);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
      instColor.set(sp.mile < 120 ? '#eef2d8' : '#f8f0dc');
      grassMesh.setColorAt(i, instColor);
    });
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    group.add(grassMesh);
  }

  // 8G. STRATIFIED RED-ROCK MESAS WITH PBR SANDSTONE NORMAL + ROUGHNESS + AO!
  const mesaMat = pbr.getMat('sandstoneStriated', {
    color: '#d4865c',
    repeat: [2.2, 1.4],
    roughness: 0.89,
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

  // 8H. WEATHERED STRATIFIED DESERT & FOOTHILL BOULDERS (foliage-pro.js — ZERO Dodecahedrons!)
  const boulderSpots = [];
  for (let i = 0; i < 240; i++) {
    const sp = sampleCorridorSpot(62, 384, 12, 135);
    if (sp) boulderSpots.push(sp);
  }
  if (boulderSpots.length > 0 && desertFlora.desertRock) {
    const boulderMesh = new THREE.InstancedMesh(desertFlora.desertRock.geo, desertFlora.desertRock.mat, boulderSpots.length);
    boulderMesh.castShadow = true;
    boulderMesh.receiveShadow = true;
    boulderSpots.forEach((sp, i) => {
      const sc = 0.65 + rand() * 1.95;
      dummy.position.set(sp.wx, sp.wy - sc * 0.14, sp.wz);
      dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
      dummy.scale.set(sc * (1.0 + rand() * 0.35), sc * (0.68 + rand() * 0.3), sc * (0.9 + rand() * 0.3));
      dummy.updateMatrix();
      boulderMesh.setMatrixAt(i, dummy.matrix);
      instColor.set(sp.mile > 260 ? '#e6c2aa' : '#e8dccb');
      boulderMesh.setColorAt(i, instColor);
    });
    boulderMesh.instanceMatrix.needsUpdate = true;
    if (boulderMesh.instanceColor) boulderMesh.instanceColor.needsUpdate = true;
    group.add(boulderMesh);
  }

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

  // 8J. PHOENIX APPROACH STREETLAMPS (Studio City already uses ornate Ventura Blvd lamps!)
  const lampList = [];
  for (let m = 376; m <= 389.5; m += 2.6) {
    const frame = getPointAtMile(m);
    if (frame.pos.x > phoenixHubOrigin.x - PHOENIX_CAMPUS_HALF - 8) break;
    for (const side of [-1, 1]) lampList.push({ frame, side });
  }

  const lampPoleGeo = ensureUv1(new THREE.CylinderGeometry(0.12, 0.18, 8.6, 8));
  lampPoleGeo.translate(0, 4.3, 0);
  const lampPoleMesh = new THREE.InstancedMesh(
    lampPoleGeo,
    pbr.getMat('brushedSteel', { color: '#454b52', metalness: 0.72, roughness: 0.36 }),
    lampList.length
  );
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe5a8',
    emissive: new THREE.Color('#ffad42'),
    emissiveIntensity: 0.6
  });
  emissiveMats.push({ mat: lampBulbMat, day: 0.1, night: 2.25 });
  const lampBulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 6), lampBulbMat, lampList.length);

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

    // Studio City paved urban frontage sidewalks & café terraces (Mi 0..5.5)
    if (proj.mile <= 5.5 && absS <= 22.0) return 'lot';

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

  function setLegacySkyVisible(visible) {
    sky.mesh.visible = Boolean(visible);
  }

  // --------------------------------------------------------------------------
  // 12. PUBLIC WORLD API & FRAME UPDATE LOOP
  // --------------------------------------------------------------------------
  const worldApi = {
    group,
    spline,
    totalMiles: TOTAL_MILES,
    roadWidth: ROAD_WIDTH,
    halfRoad,
    getPointAtMile,
    getFrameAtT,
    getTFromMile,
    getMileFromT,
    getGroundY,
    getSurfaceType,
    projectToCorridor,
    stationPads,
    pitStopZones,
    stops: STOPS,
    phoenixHubOrigin,
    phoenixEntryHeading,
    phoenixPlateauHalfSize: PHOENIX_CAMPUS_HALF,
    isNight: false,
    getIsNight,
    skyFogColor,
    sunLight,
    hemiLight,
    ambientFill,
    skyMesh: sky.mesh,
    setLegacySkyVisible,
    riverMesh,
    foliage,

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

      // Drive GPU-instanced botanical wind sway + backlit sun translucency every frame!
      if (foliage && typeof foliage.updateWind === 'function') {
        foliage.updateWind(elapsed, 1.0, sunDirVec);
      }

      // Drive realistic GLSL Gerstner/caustic Colorado River water every frame!
      if (typeof riverWaterUpdate === 'function') {
        riverWaterUpdate(
          safeDt,
          sunDirVec,
          sky.uniforms.uSunColor.value,
          sky.uniforms.uMidColor.value,
          anchor,
          {
            sunIntensity: sunLight.intensity,
            horizonColor: sky.uniforms.uHorizonColor.value,
            fogColor: skyFogColor,
            fogDensity
          }
        );
      } else if (riverShaderFallback) {
        riverShaderFallback.uniforms.uTime.value = elapsed;
        riverShaderFallback.uniforms.uSunColor.value.copy(sky.uniforms.uSunColor.value);
        riverShaderFallback.uniforms.uSunDir.value.copy(sunDirVec);
      }
    }
  };

  worldApi.update(0.016, 0, getPointAtMile(0).pos);

  return worldApi;
}

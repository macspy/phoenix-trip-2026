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
const ROAD_WIDTH = 24;           // Wide 4–6 lane California Freeway & 4-lane+center-turn Ventura Blvd
const PHOENIX_ENTRY_WIDTH = 14;  // Tapers smoothly at Exit 145A (Mi 391..400) onto Downtown Phoenix Washington St
const PHOENIX_CAMPUS_HALF = 210; // 420 x 420 dead-flat campus centered at phoenixHubOrigin
const STATION_PAD_WIDTH = 64;    // local X in [-32, +32] (+32 faces highway)
const STATION_PAD_LENGTH = 74;   // local Z in [-37, +37]
const STATION_GORE_WIDTH = 8;    // landscaped exit gore between highway edge (12m) and pad edge (20m)

// Smooth monotonic piecewise-linear mile <-> spline-t mapping:
// Gives Studio City Ventura Blvd (Mi 0.0–6.5) 3x+ physical urban corridor length (~338m ahead + 136m behind = 474m!)
// and clean freeway spacing before Costco #677 Burbank (Mi 7.5), while keeping exact linear desert pacing to Phoenix (4720, 14, -90).
const MILE_T_KNOTS = [
  { mile: 0.0, t: 0.0 },
  { mile: 6.5, t: 0.065 },
  { mile: 7.5, t: 0.088 },
  { mile: 12.0, t: 0.110 },
  { mile: TOTAL_MILES, t: 1.0 }
];

function mapMileToT(mile) {
  const m = clamp(Number.isFinite(mile) ? mile : 0, 0, TOTAL_MILES);
  for (let i = 0; i < MILE_T_KNOTS.length - 1; i++) {
    const a = MILE_T_KNOTS[i];
    const b = MILE_T_KNOTS[i + 1];
    if (m <= b.mile || i === MILE_T_KNOTS.length - 2) {
      const f = (m - a.mile) / Math.max(1e-6, b.mile - a.mile);
      return lerp(a.t, b.t, clamp(f, 0, 1));
    }
  }
  return 1.0;
}

function mapTToMile(t) {
  const u = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  for (let i = 0; i < MILE_T_KNOTS.length - 1; i++) {
    const a = MILE_T_KNOTS[i];
    const b = MILE_T_KNOTS[i + 1];
    if (u <= b.t || i === MILE_T_KNOTS.length - 2) {
      const f = (u - a.t) / Math.max(1e-6, b.t - a.t);
      return lerp(a.mile, b.mile, clamp(f, 0, 1));
    }
  }
  return TOTAL_MILES;
}

function getHalfRoadAtMile(mile) {
  const m = Number.isFinite(mile) ? mile : 0;
  const taper = smoothstep(391.0, 400.0, m);
  return lerp(ROAD_WIDTH * 0.5, PHOENIX_ENTRY_WIDTH * 0.5, taper);
}

/**
 * Live California & Arizona highway shield, corridor name, and next upcoming exit/landmark
 * for HUD telemetry & Caltrans/ADOT orientation at every mile of the 406.2-mile run.
 */
export function getHighwayInfo(mile = 0) {
  const m = clamp(Number.isFinite(mile) ? mile : 0, 0, TOTAL_MILES);

  let shield = 'I-10 E';
  let name = 'I-10 East · Desert Corridor';
  if (m < 5.8) {
    shield = 'VENTURA BLVD';
    name = 'Ventura Blvd · Studio City';
  } else if (m < 6.8) {
    shield = 'US-101 E';
    name = 'US-101 / SR-134 · Ventura Fwy';
  } else if (m < 11.5) {
    shield = 'I-5 N';
    name = 'I-5 / SR-134 · Burbank';
  } else if (m < 24.0) {
    shield = 'SR-134 E';
    name = 'SR-134 East · Glendale / Pasadena';
  } else if (m < 62.0) {
    shield = 'I-210 E';
    name = 'I-210 East · Foothill Fwy';
  } else if (m < 116.0) {
    shield = 'I-10 E';
    name = m < 92.0 ? 'I-10 East · San Bernardino Fwy' : 'I-10 East · San Gorgonio Pass';
  } else if (m < 165.0) {
    shield = 'I-10 E';
    name = 'I-10 East · Coachella Valley';
  } else if (m < 240.6) {
    shield = 'I-10 E';
    name = 'I-10 East · Mojave Desert';
  } else if (m < 272.0) {
    shield = 'I-10 E';
    name = 'I-10 East · Quartzsite AZ';
  } else if (m < 382.0) {
    shield = 'US-60 E';
    name = m > 344.0 && m < 358.0 ? 'US-60 East · Historic Wickenburg' : 'US-60 East · Sonoran Scenic Route';
  } else if (m < 402.0) {
    shield = 'I-10 E';
    name = 'Loop 303 → I-10 East · Phoenix Metro';
  } else {
    shield = 'DOWNTOWN PHX';
    name = 'Downtown Phoenix · Central & Washington';
  }

  let nextExit = 'Central Station 8\'2" · PCC North';
  if (m < 1.8) nextExit = 'Radford Ave · Studio City Soundstages';
  else if (m < 4.5) nextExit = 'Tujunga Ave · Vineland On-Ramp';
  else if (m < 6.3) nextExit = 'US-101 E / SR-134 E · Ventura Fwy';
  else if (m < 7.8) nextExit = 'Exit 146B · W Burbank Blvd (Costco #677)';
  else if (m < 18.5) nextExit = 'SR-134 E → I-210 E · Pasadena';
  else if (m < 43.0) nextExit = 'I-210 E · Rancho Cucamonga / Ontario';
  else if (m < 69.0) nextExit = 'I-10 E · Redlands / Palm Springs';
  else if (m < 99.0) nextExit = 'San Gorgonio Pass · Wind Farm';
  else if (m < 129.2) nextExit = 'Exit 131 · Monterey Ave (Costco #441)';
  else if (m < 143.5) nextExit = 'Exit 146 · Dillon Rd (Love\'s #207)';
  else if (m < 158.5) nextExit = 'Exit 168 · Box Canyon Rd (CLOSED)';
  else if (m < 196.0) nextExit = 'Desert Center · Blythe 45 Mi';
  else if (m < 241.0) nextExit = 'Colorado River Bridge · AZ State Line';
  else if (m < 257.8) nextExit = 'Exit 17 · Quartzsite (Love\'s #286)';
  else if (m < 273.0) nextExit = 'Exit 31 · US-60 E Salome / Wickenburg';
  else if (m < 316.0) nextExit = 'US-60 E · Salome / Aguila';
  else if (m < 353.0) nextExit = 'Historic Wickenburg · Frontier St';
  else if (m < 383.0) nextExit = 'Loop 303 → I-10 E · Phoenix 24 Mi';
  else if (m < 402.0) nextExit = 'Exit 145A · 7th St / Central Station';

  return { shield, name, nextExit };
}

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

function tintGeoVertexColors(THREE, geo, hexColor) {
  const pos = geo.getAttribute('position');
  if (!pos) return geo;
  const col = new THREE.Color(hexColor);
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// Create a PlaneGeometry whose UVs sample cell (col, row) [row 0 = top] from a cols x rows atlas texture
function makeAtlasPlaneGeo(THREE, width, height, col, row, cols, rows) {
  const geo = new THREE.PlaneGeometry(width, height);
  const uv = geo.getAttribute('uv');
  const padU = 0.004 / cols;
  const padV = 0.004 / rows;
  const u0 = col / cols + padU;
  const u1 = (col + 1) / cols - padU;
  // Canvas Y=0 is top, Three.js CanvasTexture flipY=true maps V=1 to canvas Y=0!
  const vTop = 1 - row / rows - padV;
  const vBot = 1 - (row + 1) / rows + padV;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, lerp(u0, u1, u), lerp(vBot, vTop, v));
  }
  return geo;
}

function drawRouteShield(ctx, type, numStr, cx, cy, size = 84) {
  ctx.save();
  const s = size;
  const hw = s * 0.5;
  const hh = s * 0.52;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (type === 'I') {
    // Classic US Interstate Red/Blue Shield
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy - hh * 0.85);
    ctx.lineTo(cx + hw, cy - hh * 0.85);
    ctx.quadraticCurveTo(cx + hw * 1.04, cy + hh * 0.25, cx, cy + hh);
    ctx.quadraticCurveTo(cx - hw * 1.04, cy + hh * 0.25, cx - hw, cy - hh * 0.85);
    ctx.closePath();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#184b8e';
    ctx.fillRect(cx - hw - 4, cy - hh - 4, s + 8, s * 1.15);
    ctx.fillStyle = '#c82428';
    ctx.fillRect(cx - hw - 4, cy - hh - 4, s + 8, hh * 0.58);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - hw - 4, cy - hh * 0.44, s + 8, Math.max(2, s * 0.04));
    ctx.restore();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(3, s * 0.055);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(s * 0.145)}px "Space Grotesk", sans-serif`;
    ctx.fillText('INTERSTATE', cx, cy - hh * 0.64);
    const digitPx = numStr.length >= 3 ? Math.round(s * 0.36) : Math.round(s * 0.44);
    ctx.font = `900 ${digitPx}px "Space Grotesk", sans-serif`;
    ctx.fillText(numStr, cx, cy + hh * 0.18);
  } else if (type === 'US') {
    // Classic White & Black U.S. Highway Shield
    ctx.fillStyle = '#faf6ee';
    ctx.strokeStyle = '#14181c';
    ctx.lineWidth = Math.max(3, s * 0.06);
    ctx.beginPath();
    ctx.roundRect(cx - hw * 0.94, cy - hh * 0.86, s * 0.94, hh * 1.72, s * 0.16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#14181c';
    ctx.font = `800 ${Math.round(s * 0.18)}px "Space Grotesk", sans-serif`;
    ctx.fillText('US', cx, cy - hh * 0.46);
    const digitPx = numStr.length >= 3 ? Math.round(s * 0.38) : Math.round(s * 0.46);
    ctx.font = `900 ${digitPx}px "Space Grotesk", sans-serif`;
    ctx.fillText(numStr, cx, cy + hh * 0.22);
  } else if (type === 'CA') {
    // Authentic Caltrans Green California State Route Spade Shield
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh * 0.95);
    ctx.quadraticCurveTo(cx + hw * 0.98, cy - hh * 0.55, cx + hw * 0.92, cy + hh * 0.35);
    ctx.quadraticCurveTo(cx + hw * 0.85, cy + hh * 0.92, cx, cy + hh * 0.96);
    ctx.quadraticCurveTo(cx - hw * 0.85, cy + hh * 0.92, cx - hw * 0.92, cy + hh * 0.35);
    ctx.quadraticCurveTo(cx - hw * 0.98, cy - hh * 0.55, cx, cy - hh * 0.95);
    ctx.closePath();
    ctx.fillStyle = '#0d6a43';
    ctx.fill();
    ctx.strokeStyle = '#faf6ee';
    ctx.lineWidth = Math.max(3, s * 0.055);
    ctx.stroke();

    ctx.fillStyle = '#faf6ee';
    ctx.font = `800 ${Math.round(s * 0.14)}px "Space Grotesk", sans-serif`;
    ctx.fillText('CALIFORNIA', cx, cy - hh * 0.36);
    ctx.font = `900 ${Math.round(s * 0.38)}px "Space Grotesk", sans-serif`;
    ctx.fillText(numStr, cx, cy + hh * 0.24);
  } else {
    // Arizona Loop Shield
    ctx.fillStyle = '#faf6ee';
    ctx.strokeStyle = '#14181c';
    ctx.lineWidth = Math.max(3, s * 0.055);
    ctx.fillRect(cx - hw * 0.92, cy - hh * 0.84, s * 0.92, hh * 1.68);
    ctx.strokeRect(cx - hw * 0.92, cy - hh * 0.84, s * 0.92, hh * 1.68);
    ctx.fillStyle = '#14181c';
    ctx.font = `800 ${Math.round(s * 0.17)}px "Space Grotesk", sans-serif`;
    ctx.fillText('LOOP', cx, cy - hh * 0.45);
    ctx.font = `900 ${Math.round(s * 0.36)}px "Space Grotesk", sans-serif`;
    ctx.fillText(numStr, cx, cy + hh * 0.24);
  }
  ctx.restore();
}

function createSignAtlasTexture(THREE, width, height, cols, rows, cellDrawers) {
  return makeCanvasTexture(
    THREE,
    width,
    height,
    (ctx) => {
      ctx.fillStyle = '#0f5c3d';
      ctx.fillRect(0, 0, width, height);
      const cw = width / cols;
      const ch = height / rows;
      for (let i = 0; i < cellDrawers.length; i++) {
        const fn = cellDrawers[i];
        if (typeof fn !== 'function') continue;
        const c = i % cols;
        const r = Math.floor(i / cols);
        ctx.save();
        ctx.beginPath();
        ctx.rect(c * cw, r * ch, cw, ch);
        ctx.clip();
        ctx.translate(c * cw, r * ch);
        fn(ctx, cw, ch);
        ctx.restore();
      }
    },
    { anisotropy: 16 }
  );
}

/**
 * Exact 2D Spatial-Hash Barycentric Terrain Mesh Height Sampler!
 * Queries the ACTUAL rendered triangles of `terrainGeo` so EVERY boulder, tree, saguaro,
 * villa, and lamp is guaranteed to embed cleanly below the real mesh surface (0.00m max floating gap!).
 */
function createTerrainBarycentricSampler(terrainGeo, cellSize = 40) {
  const pos = terrainGeo.getAttribute('position');
  const idx = terrainGeo.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const grid = new Map();
  const triData = new Float32Array(triCount * 9);

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

    const x0 = pos.getX(i0);
    const y0 = pos.getY(i0);
    const z0 = pos.getZ(i0);
    const x1 = pos.getX(i1);
    const y1 = pos.getY(i1);
    const z1 = pos.getZ(i1);
    const x2 = pos.getX(i2);
    const y2 = pos.getY(i2);
    const z2 = pos.getZ(i2);

    const o = t * 9;
    triData[o] = x0;
    triData[o + 1] = y0;
    triData[o + 2] = z0;
    triData[o + 3] = x1;
    triData[o + 4] = y1;
    triData[o + 5] = z1;
    triData[o + 6] = x2;
    triData[o + 7] = y2;
    triData[o + 8] = z2;

    const minX = Math.floor(Math.min(x0, x1, x2) / cellSize);
    const maxX = Math.floor(Math.max(x0, x1, x2) / cellSize);
    const minZ = Math.floor(Math.min(z0, z1, z2) / cellSize);
    const maxZ = Math.floor(Math.max(z0, z1, z2) / cellSize);
    for (let gx = minX; gx <= maxX; gx++) {
      for (let gz = minZ; gz <= maxZ; gz++) {
        const key = `${gx},${gz}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(t);
      }
    }
  }

  return function sampleTerrainMeshY(wx, wz) {
    const gx = Math.floor(wx / cellSize);
    const gz = Math.floor(wz / cellSize);
    const list = grid.get(`${gx},${gz}`);
    if (!list) return null;

    for (let k = 0; k < list.length; k++) {
      const o = list[k] * 9;
      const x0 = triData[o];
      const y0 = triData[o + 1];
      const z0 = triData[o + 2];
      const x1 = triData[o + 3];
      const y1 = triData[o + 4];
      const z1 = triData[o + 5];
      const x2 = triData[o + 6];
      const y2 = triData[o + 7];
      const z2 = triData[o + 8];

      const v0x = x2 - x0;
      const v0z = z2 - z0;
      const v1x = x1 - x0;
      const v1z = z1 - z0;
      const v2x = wx - x0;
      const v2z = wz - z0;

      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;

      const denom = dot00 * dot11 - dot01 * dot01;
      if (Math.abs(denom) < 1e-8) continue;
      const inv = 1 / denom;
      const u = (dot11 * dot02 - dot01 * dot12) * inv;
      const v = (dot00 * dot12 - dot01 * dot02) * inv;

      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) {
        const w = 1 - u - v;
        return w * y0 + v * y1 + u * y2;
      }
    }
    return null;
  };
}

// ============================================================================
// HIGH-DETAIL PROCEDURAL PBR TEXTURES (ALBEDO + BUMP + ROUGHNESS)
// ============================================================================

function createVenturaBlvdTextures(THREE) {
  const map = makeCanvasTexture(
    THREE,
    512,
    512,
    (ctx, w, h) => {
      // Authentic Southern California Ventura Blvd 4-lane + center two-way yellow left-turn lane (24m wide!)
      ctx.fillStyle = '#383a3e';
      ctx.fillRect(0, 0, w, h);

      // Sun-weathered concrete gutter edges on outer curbs (u in [0..0.045] and [0.955..1])
      ctx.fillStyle = '#6c6a64';
      ctx.fillRect(0, 0, w * 0.036, h);
      ctx.fillRect(w * 0.964, 0, w * 0.036, h);
      ctx.fillStyle = '#4e4f52';
      ctx.fillRect(w * 0.036, 0, w * 0.025, h);
      ctx.fillRect(w * 0.939, 0, w * 0.025, h);

      // Subtle dark oil-drip tire paths in all 4 travel lanes
      ctx.fillStyle = 'rgba(22, 24, 28, 0.28)';
      const laneCenters = [0.16, 0.33, 0.67, 0.84];
      for (const lc of laneCenters) {
        ctx.fillRect(w * (lc - 0.042), 0, w * 0.084, h);
      }

      // Fine mineral aggregate stone grain
      const rand = mulberry32(81804);
      for (let i = 0; i < 11500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const bright = rand() > 0.48 ? 192 + Math.floor(rand() * 28) : 26 + Math.floor(rand() * 24);
        const alpha = 0.04 + rand() * 0.085;
        ctx.fillStyle = `rgba(${bright},${bright - 2},${bright - 4},${alpha.toFixed(3)})`;
        ctx.fillRect(x, y, 1.5, 1.5);
      }

      // Subtle sealed tar cracks
      ctx.strokeStyle = 'rgba(18, 19, 22, 0.34)';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        const sx = w * 0.12 + rand() * w * 0.76;
        const sy = rand() * h;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rand() - 0.5) * 28, sy + 32 + rand() * 50);
        ctx.stroke();
      }

      // Outer white bike/curb lane lines
      ctx.fillStyle = '#edeae2';
      ctx.fillRect(w * 0.068, 0, w * 0.012, h);
      ctx.fillRect(w * 0.920, 0, w * 0.012, h);

      // Dashed white lane dividers between Lane 1 & Lane 2 (both directions!)
      ctx.fillStyle = '#ece9e0';
      const dashLen = 68;
      const gapLen = 78;
      for (let y = 12; y < h; y += dashLen + gapLen) {
        ctx.fillRect(w * 0.245, y, w * 0.012, dashLen);
        ctx.fillRect(w * 0.743, y, w * 0.012, dashLen);
      }

      // Authentic California Center Two-Way Left-Turn Lane:
      // Outer SOLID yellow lines at u = 0.422 & 0.578, inner DASHED yellow lines at u = 0.440 & 0.560!
      ctx.fillStyle = '#eab238';
      ctx.fillRect(w * 0.420, 0, w * 0.011, h);
      ctx.fillRect(w * 0.569, 0, w * 0.011, h);
      for (let y = 14; y < h; y += 72 + 56) {
        ctx.fillRect(w * 0.438, y, w * 0.010, 72);
        ctx.fillRect(w * 0.552, y, w * 0.010, 72);
      }
    },
    { repeatX: 1, repeatY: 1, anisotropy: 8 }
  );

  const roughnessMap = makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#e0e0e0';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#aaaaaa';
      for (const lc of [0.16, 0.33, 0.67, 0.84]) {
        ctx.fillRect(w * (lc - 0.042), 0, w * 0.084, h);
      }
      ctx.fillStyle = '#8a8a8a';
      ctx.fillRect(w * 0.420, 0, w * 0.012, h);
      ctx.fillRect(w * 0.568, 0, w * 0.012, h);
    },
    { linear: true, repeatX: 1, repeatY: 1, anisotropy: 4 }
  );

  return { map, roughnessMap };
}

function createAsphaltTextures(THREE) {
  const map = makeCanvasTexture(
    THREE,
    512,
    512,
    (ctx, w, h) => {
      // Authentic 6-Lane California & Arizona Interstate Freeway (US-101 / SR-134 / I-5 / I-210 / I-10 / US-60)
      // Sun-bleached Caltrans concrete-asphalt tone with 3 EB + 3 WB travel lanes, paved shoulders & median!
      ctx.fillStyle = '#404247';
      ctx.fillRect(0, 0, w, h);

      // Paved outer concrete/asphalt shoulders (u in [0..0.068] and [0.932..1])
      const leftGrad = ctx.createLinearGradient(0, 0, w * 0.072, 0);
      leftGrad.addColorStop(0, '#6a6863');
      leftGrad.addColorStop(0.55, '#525256');
      leftGrad.addColorStop(1, 'rgba(64,66,71,0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, w * 0.072, h);

      const rightGrad = ctx.createLinearGradient(w, 0, w * 0.928, 0);
      rightGrad.addColorStop(0, '#6a6863');
      rightGrad.addColorStop(0.55, '#525256');
      rightGrad.addColorStop(1, 'rgba(64,66,71,0)');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(w * 0.928, 0, w * 0.072, h);

      // Subtle center median apron (u in [0.465..0.535])
      ctx.fillStyle = '#505154';
      ctx.fillRect(w * 0.468, 0, w * 0.064, h);

      // Realistic oil-darkened wheel tracks in all 6 freeway travel lanes (3 WB + 3 EB)
      ctx.fillStyle = 'rgba(22, 24, 28, 0.28)';
      const laneCenters = [0.135, 0.265, 0.395, 0.605, 0.735, 0.865];
      for (const lc of laneCenters) {
        ctx.fillRect(w * (lc - 0.036), 0, w * 0.072, h);
      }

      // Subtle Caltrans concrete slab transverse joints
      ctx.fillStyle = 'rgba(26, 27, 30, 0.16)';
      for (let y = 0; y < h; y += 128) {
        ctx.fillRect(w * 0.07, y, w * 0.86, 2);
      }

      // Fine mineral aggregate stone speckle
      const rand = mulberry32(90210);
      for (let i = 0; i < 12000; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const bright = rand() > 0.48 ? 196 + Math.floor(rand() * 28) : 28 + Math.floor(rand() * 24);
        const alpha = 0.04 + rand() * 0.09;
        ctx.fillStyle = `rgba(${bright},${bright - 2},${bright - 4},${alpha.toFixed(3)})`;
        ctx.fillRect(x, y, 1.5, 1.5);
      }

      // Subtle sealed asphalt tar seams
      ctx.strokeStyle = 'rgba(18, 19, 22, 0.32)';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        const sx = w * 0.10 + rand() * w * 0.80;
        const sy = rand() * h;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rand() - 0.5) * 30, sy + 28 + rand() * 55);
        ctx.stroke();
      }

      // Crisp reflective bone-white outer freeway fog lines
      ctx.fillStyle = '#f2efe7';
      ctx.fillRect(w * 0.068, 0, w * 0.013, h);
      ctx.fillRect(w * 0.919, 0, w * 0.013, h);

      // Milled shoulder rumble strip pockets outside fog lines
      ctx.fillStyle = 'rgba(20, 21, 24, 0.48)';
      for (let y = 0; y < h; y += 18) {
        ctx.fillRect(w * 0.046, y, w * 0.014, 5);
        ctx.fillRect(w * 0.940, y, w * 0.014, 5);
      }

      // Crisp Caltrans dashed white lane dividers (4 dividers creating 6 full lanes!)
      ctx.fillStyle = '#f0ede4';
      const dashLen = 64;
      const gapLen = 82;
      const whiteDividers = [0.198, 0.328, 0.660, 0.790];
      for (const wd of whiteDividers) {
        for (let y = 16; y < h; y += dashLen + gapLen) {
          ctx.fillRect(w * wd, y, w * 0.011, dashLen);
        }
      }

      // Solid California double-yellow inner median edge lines (flanking K-rail / median)
      ctx.fillStyle = '#efb83c';
      ctx.fillRect(w * 0.460, 0, w * 0.012, h);
      ctx.fillRect(w * 0.528, 0, w * 0.012, h);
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
      for (let y = 0; y < h; y += 9) {
        ctx.fillRect(w * 0.046, y, w * 0.014, 3);
        ctx.fillRect(w * 0.940, y, w * 0.014, 3);
      }
    },
    { linear: true, repeatX: 1, repeatY: 1, anisotropy: 4 }
  );

  const roughnessMap = makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#e0e0e0';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#a8a8a8';
      for (const lc of [0.135, 0.265, 0.395, 0.605, 0.735, 0.865]) {
        ctx.fillRect(w * (lc - 0.036), 0, w * 0.072, h);
      }
      ctx.fillStyle = '#888888';
      ctx.fillRect(w * 0.068, 0, w * 0.013, h);
      ctx.fillRect(w * 0.919, 0, w * 0.013, h);
      ctx.fillRect(w * 0.460, 0, w * 0.012, h);
      ctx.fillRect(w * 0.528, 0, w * 0.012, h);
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

function buildBatchedHighwayGantries(THREE, specs, ctx) {
  const { getPointAtMile, getHalfRoadAtMile, sampleMinSurfaceY, addSignKeepout, pbr, emissiveMats, UP } = ctx;
  const g = new THREE.Group();
  g.name = 'CaltransADOTOverheadGantries';

  const steelMat = pbr
    ? pbr.getMat('brushedSteel', { color: '#adb6bd', roughness: 0.36, metalness: 0.74, repeat: [1, 4] })
    : new THREE.MeshStandardMaterial({ color: '#9ca5ac', metalness: 0.58, roughness: 0.38 });
  const concreteBaseMat = pbr
    ? pbr.getMat('concreteCurb', { color: '#c8c3ba', roughness: 0.86 })
    : new THREE.MeshStandardMaterial({ color: '#c4bfb6', roughness: 0.86 });
  const signBackMat = pbr
    ? pbr.getMat('brushedSteel', { color: '#2e373d', roughness: 0.52, metalness: 0.48 })
    : new THREE.MeshStandardMaterial({ color: '#2b3438', roughness: 0.6, metalness: 0.3 });

  // Pack all 17 Caltrans/ADOT overhead gantry signs into ONE ultra-crisp 2048x4096 Sign Atlas (2 cols x 9 rows = 1024x455 px per sign!)
  const atlasCols = 2;
  const atlasRows = Math.max(1, Math.ceil(specs.length / atlasCols));
  const atlasCount = 1;
  const atlasFaceParts = [[]];
  const steelParts = [];
  const baseParts = [];
  const backParts = [];

  const gMat4 = new THREE.Matrix4();
  const gQuat = new THREE.Quaternion();
  const gScale = new THREE.Vector3(1, 1, 1);

  for (let ai = 0; ai < atlasCount; ai++) {
    const slice = specs;
    const drawers = slice.map((sp) => (c2d, w, h) => {
      c2d.fillStyle = sp.bg || '#0d5e3d';
      c2d.fillRect(0, 0, w, h);

      // Subtle architectural metallic enamel vertical sheen
      const sheen = c2d.createLinearGradient(0, 0, 0, h);
      sheen.addColorStop(0, 'rgba(255,255,255,0.07)');
      sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
      sheen.addColorStop(1, 'rgba(0,0,0,0.14)');
      c2d.fillStyle = sheen;
      c2d.fillRect(0, 0, w, h);

      // Crisp Caltrans/MUTCD white reflector border
      const pad = 16;
      c2d.strokeStyle = sp.borderColor || '#f7f4ec';
      c2d.lineWidth = 12;
      c2d.beginPath();
      c2d.roundRect(pad, pad, w - pad * 2, h - pad * 2, 18);
      c2d.stroke();

      // Optional EXIT tab header or Flood Warning top ribbon
      const shields = Array.isArray(sp.shields) ? sp.shields : [];
      const hasShields = shields.length > 0;
      if (hasShields) {
        const sSize = shields.length >= 2 ? 104 : 126;
        const sx = 94;
        if (shields.length === 1) {
          drawRouteShield(c2d, shields[0].type, shields[0].num, sx, h * 0.5, sSize);
        } else {
          drawRouteShield(c2d, shields[0].type, shields[0].num, sx, h * 0.30, sSize);
          drawRouteShield(c2d, shields[1].type, shields[1].num, sx, h * 0.71, sSize);
        }
      }

      // Guaranteed zero-clip text area using sign-factory drawFittedText
      const leftSafe = hasShields ? w * 0.195 : w * 0.075;
      const rightSafe = w * 0.925;
      const cx = (leftSafe + rightSafe) * 0.5;
      const maxTextW = rightSafe - leftSafe;

      const drawLine = (text, yRatio, px, color, weight = '900', family = '"Space Grotesk", "Inter", system-ui, sans-serif') => {
        if (!text) return;
        if (typeof drawFittedText === 'function') {
          drawFittedText(c2d, text, cx, h * yRatio, maxTextW, px, {
            color,
            weight,
            fontFamily: family,
            align: 'center',
            baseline: 'middle',
            shadowColor: 'rgba(0,0,0,0.34)',
            shadowBlur: 3,
            shadowOffsetY: 2
          });
        } else {
          c2d.fillStyle = color;
          c2d.textAlign = 'center';
          c2d.textBaseline = 'middle';
          c2d.font = `${weight} ${px}px ${family}`;
          c2d.fillText(text, cx, h * yRatio, maxTextW);
        }
      };

      if (sp.kicker) {
        drawLine(sp.kicker, 0.21, 38, sp.kickerColor || '#fde68a', '800');
        drawLine(sp.line1, 0.52, 62, '#ffffff', '900');
        drawLine(sp.line2, 0.80, 42, sp.line2Color || '#dcf7e8', '800', '"Inter", system-ui, sans-serif');
      } else {
        drawLine(sp.line1, 0.37, 64, '#ffffff', '900');
        drawLine(sp.line2, 0.72, 44, sp.line2Color || '#fde68a', '800', '"Inter", system-ui, sans-serif');
      }
    });

    const atlasTex = createSignAtlasTexture(THREE, 2048, 4096, atlasCols, atlasRows, drawers);
    const atlasMat = new THREE.MeshStandardMaterial({
      map: atlasTex,
      roughness: 0.36,
      metalness: 0.06,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: atlasTex,
      emissiveIntensity: 0.22
    });
    if (emissiveMats) emissiveMats.push({ mat: atlasMat, day: 0.18, night: 0.84 });

    for (let li = 0; li < slice.length; li++) {
      const sp = slice[li];
      const frame = getPointAtMile(sp.mile);
      const localHalfRoad = getHalfRoadAtMile(sp.mile);
      const spanWidth = sp.spanWidth || Math.max(19.5, localHalfRoad * 2 + 4.4);
      const clearanceY = sp.clearanceY || 9.2;
      const signW = Math.min(16.6, spanWidth - 4.6);
      const signH = 4.35;

      const heading = Math.atan2(frame.tangent.x, frame.tangent.z);
      gQuat.setFromAxisAngle(UP, heading);
      gMat4.compose(frame.pos, gQuat, gScale);

      addSignKeepout(frame.pos.x, frame.pos.z, Math.max(18.0, spanWidth * 0.65));

      // Ground both steel poles & concrete pedestals solidly below local terrain minY (-1.6m embed!)
      for (const side of [-1, 1]) {
        const lat = side * spanWidth * 0.5;
        const wx = frame.pos.x + frame.right.x * lat;
        const wz = frame.pos.z + frame.right.z * lat;
        const gY = sampleMinSurfaceY(wx, wz, 1.0);
        const dropBelowRoad = Math.max(0, frame.pos.y - gY);
        const embedDepth = dropBelowRoad + 1.6;
        const poleH = clearanceY + 2.6 + embedDepth;

        // In orientOnRoad frame, local +X = -frame.right
        const px = -lat;
        const pole = new THREE.CylinderGeometry(0.34, 0.42, poleH, 8);
        pole.translate(px, (clearanceY + 2.6 - embedDepth) * 0.5, 0);
        pole.applyMatrix4(gMat4);
        steelParts.push(pole);

        const pedH = 1.15 + embedDepth;
        const ped = new THREE.BoxGeometry(1.25, pedH, 1.25);
        ped.translate(px, 1.15 - pedH * 0.5, 0);
        ped.applyMatrix4(gMat4);
        baseParts.push(ped);
      }

      // Overhead box-truss chords + diagonal galvanized struts
      const topChord = new THREE.BoxGeometry(spanWidth + 1.2, 0.36, 0.36);
      topChord.translate(0, clearanceY + 1.85, 0);
      topChord.applyMatrix4(gMat4);
      steelParts.push(topChord);

      const botChord = new THREE.BoxGeometry(spanWidth + 1.2, 0.36, 0.36);
      botChord.translate(0, clearanceY + 0.30, 0);
      botChord.applyMatrix4(gMat4);
      steelParts.push(botChord);

      const bayCount = 10;
      const bayW = spanWidth / bayCount;
      for (let bi = 0; bi < bayCount; bi++) {
        const xMid = -spanWidth * 0.5 + (bi + 0.5) * bayW;
        const diag = new THREE.BoxGeometry(0.11, 1.88, 0.11);
        diag.rotateZ(bi % 2 === 0 ? 0.62 : -0.62);
        diag.translate(xMid, clearanceY + 1.08, 0);
        diag.applyMatrix4(gMat4);
        steelParts.push(diag);
      }

      // Sign backing plates (strict >= 0.08m clearance to sign face -> ZERO Z-fighting!)
      for (const zSign of [-1, 1]) {
        const back = new THREE.BoxGeometry(signW + 0.36, signH + 0.28, 0.20);
        back.translate(0, clearanceY + 1.12, zSign * 0.42);
        back.applyMatrix4(gMat4);
        backParts.push(back);
      }

      // Front & rear UV-mapped sign faces pointing along highway
      const col = li % atlasCols;
      const row = Math.floor(li / atlasCols);

      const frontFace = makeAtlasPlaneGeo(THREE, signW, signH, col, row, atlasCols, atlasRows);
      frontFace.rotateY(Math.PI);
      frontFace.translate(0, clearanceY + 1.12, -0.60);
      frontFace.applyMatrix4(gMat4);
      atlasFaceParts[ai].push(frontFace);

      const rearFace = makeAtlasPlaneGeo(THREE, signW, signH, col, row, atlasCols, atlasRows);
      rearFace.translate(0, clearanceY + 1.12, 0.60);
      rearFace.applyMatrix4(gMat4);
      atlasFaceParts[ai].push(rearFace);
    }

    if (atlasFaceParts[ai].length > 0) {
      const faceMesh = new THREE.Mesh(mergeGeometries(THREE, atlasFaceParts[ai]), atlasMat);
      faceMesh.name = `HighwayGantrySigns_${ai}`;
      g.add(faceMesh);
    }
  }

  const steelMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, steelParts)), steelMat);
  steelMesh.castShadow = true;
  steelMesh.receiveShadow = true;
  steelMesh.name = 'HighwayGantrySteelTrusses';

  const baseMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, baseParts)), concreteBaseMat);
  baseMesh.receiveShadow = true;
  baseMesh.name = 'HighwayGantryPedestals';

  const backMesh = new THREE.Mesh(mergeGeometries(THREE, backParts), signBackMat);
  backMesh.name = 'HighwayGantryBackings';

  g.add(steelMesh, baseMesh, backMesh);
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
  const archVcMat = pbr
    ? pbr.getMat('brushedCopper', { color: '#ffffff', roughness: 0.48, metalness: 0.56, repeat: [2, 2] })
    : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.52, metalness: 0.45 });
  archVcMat.vertexColors = true;

  const span = 29.0;
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(2.7, 7.2, 2.7)), '#cfa078'), archVcMat);
    base.position.set(side * (span * 0.5), 1.6, 0);
    base.receiveShadow = true;
    const plinthCap = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(3.05, 0.42, 3.05)), '#d8ad84'), archVcMat);
    plinthCap.position.set(side * (span * 0.5), 5.32, 0);
    const pillar = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(1.5, 8.6, 1.5)), '#c46540'), archVcMat);
    pillar.position.set(side * (span * 0.5), 9.2, 0);
    g.add(base, plinthCap, pillar);
  }

  const topBeam = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(span + 2.4, 1.18, 1.24)), '#c46540'), archVcMat);
  topBeam.position.set(0, 13.5, 0);
  g.add(topBeam);

  const crestGeo = new THREE.CylinderGeometry(3.2, 3.2, 0.38, 18, 1, false, -Math.PI * 0.5, Math.PI);
  crestGeo.rotateX(-Math.PI * 0.5);
  const crest = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(crestGeo), '#e59a3c'), archVcMat);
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

  const board = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(15.5, 4.25, 0.48)), '#5c3326'), archVcMat);
  board.position.set(0, 10.4, 0);
  g.add(board);

  const front = new THREE.Mesh(new THREE.PlaneGeometry(15.0, 4.0), faceMat);
  front.position.set(0, 10.4, -0.32);
  front.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(15.0, 4.0), faceMat);
  back.position.set(0, 10.4, 0.32);
  g.add(front, back);

  g.name = 'WelcomeToArizonaArch';
  return batchStaticGroupByMaterial(THREE, g);
}

function buildWickenburgWesternTown(THREE, emissiveMats, getPointAtMile, pbr = null, halfRoad = 12.0, sampleMinSurfaceY = null) {
  const g = new THREE.Group();
  // Lean vertex-colored materials collapse Wickenburg into just 5 meshes total (1 shadow caster)!
  const woodMat = pbr
    ? pbr.getMat('woodTimber', { color: '#ffffff', repeat: [2, 2], roughness: 0.84 })
    : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 });
  woodMat.vertexColors = true;
  const wallVcMat = pbr
    ? pbr.getMat('stuccoDesert', { color: '#ffffff', repeat: [2.5, 1.5], roughness: 0.88 })
    : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 });
  wallVcMat.vertexColors = true;
  const glassMat = pbr
    ? pbr.getMat('clearcoatGlass', { color: '#394f5c', opacity: 0.46, transparent: true })
    : new THREE.MeshStandardMaterial({ color: '#394f5c', roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.55 });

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
    emissiveIntensity: 0.38
  });
  emissiveMats.push({ mat: warmWindowMat, day: 0.24, night: 1.15 });

  const span = halfRoad * 2 + 4.5;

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

  const wSignCells = [
    { title: 'HISTORIC WICKENBURG · US-60', sub: 'SONORAN SAGUARO SCENIC CORRIDOR · COFFEE STOP ONLY' },
    ...westernStores.map((st) => ({ title: st.title, sub: st.sub }))
  ];
  const wAtlasTex = createSignAtlasTexture(
    THREE,
    2048,
    1024,
    3,
    3,
    wSignCells.map((sc) => (c2d, cw, ch) => {
      c2d.fillStyle = '#3f2213';
      c2d.fillRect(0, 0, cw, ch);
      c2d.strokeStyle = '#e8b45c';
      c2d.lineWidth = 10;
      c2d.strokeRect(12, 12, cw - 24, ch - 24);
      if (typeof drawFittedText === 'function') {
        drawFittedText(c2d, sc.title, cw * 0.5, ch * 0.40, cw * 0.84, 52, {
          color: '#fbf2df',
          weight: '900',
          fontFamily: '"Space Grotesk", system-ui, sans-serif',
          align: 'center',
          baseline: 'middle'
        });
        drawFittedText(c2d, sc.sub, cw * 0.5, ch * 0.75, cw * 0.84, 28, {
          color: '#f2bf6c',
          weight: '700',
          fontFamily: '"Inter", system-ui, sans-serif',
          align: 'center',
          baseline: 'middle'
        });
      }
    })
  );
  const wAtlasMat = new THREE.MeshStandardMaterial({
    map: wAtlasTex,
    roughness: 0.46,
    emissive: new THREE.Color('#ffd08a'),
    emissiveMap: wAtlasTex,
    emissiveIntensity: 0.18
  });
  emissiveMats.push({ mat: wAtlasMat, day: 0.12, night: 0.78 });

  const archGroup = new THREE.Group();
  for (const side of [-1, 1]) {
    const p1 = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.CylinderGeometry(0.36, 0.44, 14.6, 8)), '#8a5a38'), woodMat);
    p1.position.set(side * (span * 0.5), 4.7, -0.8);
    const p2 = p1.clone();
    p2.position.z = 0.8;
    const brace = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(0.46, 0.46, 2.2)), '#56341f'), woodMat);
    brace.position.set(side * (span * 0.5), 10.4, 0);
    archGroup.add(p1, p2, brace);
  }
  const beam = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.CylinderGeometry(0.42, 0.42, span + 2.8, 8)), '#8a5a38'), woodMat);
  beam.rotation.z = Math.PI * 0.5;
  beam.position.set(0, 11.65, 0);
  archGroup.add(beam);

  const plaque = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(15.2, 3.4, 0.36)), '#56341f'), woodMat);
  plaque.position.set(0, 9.2, 0);
  archGroup.add(plaque);

  // Wrought-iron hanger rods anchoring the welcome plaque flush to the overhead crossbeam
  for (const px of [-5.4, 5.4]) {
    const plaqueRod = new THREE.Mesh(
      tintGeoVertexColors(THREE, ensureUv1(new THREE.CylinderGeometry(0.08, 0.08, 1.15, 8)), '#2b2725'),
      woodMat
    );
    plaqueRod.position.set(px, 11.15, 0);
    archGroup.add(plaqueRod);
  }

  const f = new THREE.Mesh(makeAtlasPlaneGeo(THREE, 14.8, 3.1, 0, 0, 3, 3), wAtlasMat);
  f.position.set(0, 9.2, -0.25);
  f.rotation.y = Math.PI;
  const b = new THREE.Mesh(makeAtlasPlaneGeo(THREE, 14.8, 3.1, 0, 0, 3, 3), wAtlasMat);
  b.position.set(0, 9.2, 0.25);
  archGroup.add(f, b);

  // Suspended wrought-iron arch lanterns anchored straight to the y=11.65 crossbeam (ZERO floating lanterns!)
  for (const x of [-9.4, 9.4]) {
    const beamCollar = new THREE.Mesh(
      tintGeoVertexColors(THREE, ensureUv1(new THREE.CylinderGeometry(0.18, 0.18, 0.30, 8)), '#2b2725'),
      woodMat
    );
    beamCollar.position.set(x, 11.30, 0);
    const hangerRod = new THREE.Mesh(
      tintGeoVertexColors(THREE, ensureUv1(new THREE.CylinderGeometry(0.075, 0.075, 2.85, 8)), '#2b2725'),
      woodMat
    );
    hangerRod.position.set(x, 10.225, 0);
    const lanternCap = new THREE.Mesh(
      tintGeoVertexColors(THREE, ensureUv1(new THREE.ConeGeometry(0.58, 0.36, 6)), '#2b2725'),
      woodMat
    );
    lanternCap.position.set(x, 8.90, 0);
    const lanternFinial = new THREE.Mesh(
      tintGeoVertexColors(THREE, ensureUv1(new THREE.CylinderGeometry(0.26, 0.08, 0.22, 6)), '#2b2725'),
      woodMat
    );
    lanternFinial.position.set(x, 7.88, 0);
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), warmWindowMat);
    lantern.position.set(x, 8.4, 0);
    archGroup.add(beamCollar, hangerRod, lanternCap, lanternFinial, lantern);
  }
  orientOnRoad(archGroup, getPointAtMile(351.2), 0, 0);
  g.add(archGroup);

  for (let si = 0; si < westernStores.length; si++) {
    const st = westernStores[si];
    const sg = new THREE.Group();
    const faceSign = st.side > 0 ? 1 : -1;
    const wallHex = st.brick ? '#a6503a' : '#d4ab84';
    const frontFaceX = faceSign * (st.w * 0.5);

    const frame = getPointAtMile(st.mile);
    const lat = st.side * (halfRoad + 12.2);
    const wx = frame.pos.x + frame.right.x * lat;
    const wz = frame.pos.z + frame.right.z * lat;
    const gMinY = typeof sampleMinSurfaceY === 'function' ? sampleMinSurfaceY(wx, wz, 10.5) : frame.pos.y - 0.5;
    const extraDepth = Math.max(0, frame.pos.y - gMinY);
    const plinthH = 3.2 + extraDepth;

    const plinth = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(st.w + 4.2, plinthH, st.d + 0.8)), '#7a6856'), wallVcMat);
    plinth.position.set(faceSign * 1.6, 0.05 - plinthH * 0.5, 0);
    plinth.receiveShadow = true;
    sg.add(plinth);

    const bldg = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(st.w, st.h, st.d)), wallHex), wallVcMat);
    bldg.position.set(0, st.h * 0.5, 0);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    sg.add(bldg);

    const falseFront = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(0.85, 1.85, st.d * 0.84)), wallHex), wallVcMat);
    falseFront.position.set(faceSign * (st.w * 0.5 - 0.42), st.h + 0.92, 0);
    falseFront.castShadow = true;
    falseFront.receiveShadow = true;
    const corniceCap = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(1.18, 0.28, st.d * 0.88)), '#56341f'), woodMat);
    corniceCap.position.set(faceSign * (st.w * 0.5 - 0.35), st.h + 1.92, 0);
    const lowerCornice = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(1.05, 0.24, st.d + 0.25)), '#56341f'), woodMat);
    lowerCornice.position.set(faceSign * (st.w * 0.5 - 0.3), st.h + 0.04, 0);
    sg.add(falseFront, corniceCap, lowerCornice);

    const winRotY = faceSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    for (const wzOff of [-st.d * 0.28, st.d * 0.28]) {
      const bayW = st.d * 0.29;
      const wFrame = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(0.24, 2.55, bayW + 0.28)), '#56341f'), woodMat);
      wFrame.position.set(frontFaceX + faceSign * 0.04, 1.75, wzOff);
      const glowBack = new THREE.Mesh(new THREE.PlaneGeometry(bayW, 2.3), warmWindowMat);
      glowBack.position.set(frontFaceX + faceSign * 0.11, 1.75, wzOff);
      glowBack.rotation.y = winRotY;
      const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(bayW, 2.3), glassMat);
      glassPane.position.set(frontFaceX + faceSign * 0.18, 1.75, wzOff);
      glassPane.rotation.y = winRotY;
      const mullion = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.08, 2.32, 0.09), '#56341f'), woodMat);
      mullion.position.set(frontFaceX + faceSign * 0.21, 1.75, wzOff);
      sg.add(wFrame, glowBack, glassPane, mullion);
    }
    const doorFrame = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(0.24, 2.75, 2.2)), '#56341f'), woodMat);
    doorFrame.position.set(frontFaceX + faceSign * 0.05, 1.48, 0);
    const doorLeaf = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(0.14, 2.35, 1.85)), '#8a5a38'), woodMat);
    doorLeaf.position.set(frontFaceX + faceSign * 0.14, 1.32, 0);
    sg.add(doorFrame, doorLeaf);

    if (st.h >= 6.4) {
      for (const uz of [-st.d * 0.26, 0, st.d * 0.26]) {
        const uFrame = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(0.22, 1.75, 1.45)), '#56341f'), woodMat);
        uFrame.position.set(frontFaceX + faceSign * 0.04, st.h - 1.35, uz);
        const uPane = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.52), glassMat);
        uPane.position.set(frontFaceX + faceSign * 0.17, st.h - 1.35, uz);
        uPane.rotation.y = winRotY;
        sg.add(uFrame, uPane);
      }
    }

    const porchX = faceSign * (st.w * 0.5 + 1.85);
    const porchRoof = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(3.7, 0.24, st.d + 0.3)), '#56341f'), woodMat);
    porchRoof.position.set(porchX, 3.65, 0);
    porchRoof.rotation.z = faceSign * -0.14;
    const deck = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(3.6, 0.28, st.d + 0.3)), '#8a5a38'), woodMat);
    deck.position.set(porchX, 0.14, 0);
    sg.add(porchRoof, deck);

    const postX = faceSign * (st.w * 0.5 + 3.35);
    for (const pz of [-st.d * 0.42, -st.d * 0.14, st.d * 0.14, st.d * 0.42]) {
      const post = new THREE.Mesh(tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(0.22, 3.42, 0.22)), '#56341f'), woodMat);
      post.position.set(postX, 1.78, pz);
      const brace = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.14, 0.72, 0.14), '#56341f'), woodMat);
      brace.position.set(postX - faceSign * 0.25, 3.05, pz);
      brace.rotation.z = faceSign * 0.72;
      sg.add(post, brace);
    }
    const hitchRail = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.CylinderGeometry(0.06, 0.06, st.d * 0.55, 6), '#34302d'), woodMat);
    hitchRail.rotation.x = Math.PI * 0.5;
    hitchRail.position.set(postX + faceSign * 0.65, 1.02, 0);
    sg.add(hitchRail);

    const cellIdx = si + 1;
    const wSignW = st.d * 0.76;
    const wSignH = 1.48;
    const wSign = new THREE.Mesh(
      makeAtlasPlaneGeo(THREE, wSignW, wSignH, cellIdx % 3, Math.floor(cellIdx / 3), 3, 3),
      wAtlasMat
    );
    wSign.position.set(faceSign * (st.w * 0.5 + 0.12), st.h + 0.88, 0);
    wSign.rotation.y = winRotY;
    sg.add(wSign);

    orientOnRoad(sg, frame, lat, -0.06);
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
// EXPANDED AUTHENTIC STUDIO CITY — MULTI-BLOCK VENTURA BLVD CORRIDOR (Mi 0.0–6.5)
// 3x+ larger continuous Southern California boulevard (~466m: d in [-130, +336]):
//   - 30 varied 2-to-4 story Ventura Blvd commercial & mixed-use storefronts lining BOTH sides
//   - Muted realistic SoCal plaster, weathered brick, timber slats & mid-century glass banks
//   - Iconic Radford TV/Film Soundstage Complex (Stage 4, Stage 9, Water Tower silhouette!)
//   - 6 zebra crosswalks & Caltrans cantilevered green street-name traffic signals:
//     COLDWATER CANYON, LAUREL CANYON BLVD, RADFORD AVE, WHITSETT AVE, TUJUNGA AVE, VINELAND AVE
//   - LA Metro bus shelters, café patios, brick tree planters, ornate streetlamps & curb-parked cars
//   - Receding San Fernando Valley urban grid blocks & deep-grounded (-6.5m) hillside villas!
// Strictly public Studio City landmarks — ZERO personal PII!
// ============================================================================

function buildStudioCityCorridor(THREE, ctx) {
  const {
    startFrame,
    startFlatTan,
    startFlatRight,
    totalLen,
    halfRoad,
    getFrameAtT,
    getPointAtMile,
    sampleSurfaceY,
    sampleMinSurfaceY,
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
    return getFrameAtT(clamp(d / totalLen, 0, 1));
  }

  // --- Lean Shared Studio City PBR Materials (vertex-colored plaster/awnings/cars -> minimal draw calls!) ---
  const curbConcreteMat = pbr.getMat('concreteCurb', { color: '#cbc6bc', repeat: [2, 18], roughness: 0.86 });
  const parkingApronMat = pbr.getMat('asphaltLot', { color: '#45484e', repeat: [2, 18], roughness: 0.88 });
  const stuccoVcMat = pbr.getMat('stuccoStudioCity', { color: '#ffffff', repeat: [2.5, 2], roughness: 0.88 });
  stuccoVcMat.vertexColors = true;
  const brickMat = pbr.getMat('redBrickMasonry', { color: '#9c523e', repeat: [2.5, 2], roughness: 0.86 });
  const timberVcMat = pbr.getMat('woodTimber', { color: '#ffffff', repeat: [2, 2], roughness: 0.82 });
  timberVcMat.vertexColors = true;
  const bronzeMat = pbr.getMat('brushedSteel', { color: '#2b2e32', roughness: 0.38, metalness: 0.76 });
  const galvSteelMat = pbr.getMat('brushedSteel', { color: '#a5adb4', roughness: 0.36, metalness: 0.80 });
  const glassMat = pbr.getMat('clearcoatGlass', { color: '#395668', opacity: 0.46, transparent: true });

  const tileTex = createTerracottaTileTextures(THREE);
  const terracottaTileMat = new THREE.MeshStandardMaterial({
    map: tileTex.map,
    bumpMap: tileTex.bumpMap,
    bumpScale: 0.22,
    color: '#d4b8a6',
    roughness: 0.80,
    metalness: 0.04
  });

  const warmCafeTex = createWarmStorefrontInteriorTexture(THREE, { top: '#3a2a20', mid: '#a4784a', bot: '#4a3425', seed: 101 });
  const interiorGlowMat = new THREE.MeshStandardMaterial({
    map: warmCafeTex,
    roughness: 0.65,
    emissive: new THREE.Color('#ffc97d'),
    emissiveMap: warmCafeTex,
    emissiveIntensity: 0.32
  });
  emissiveMats.push({ mat: interiorGlowMat, day: 0.22, night: 1.15 });

  // Neutral white-striped canvas awning tinted cleanly per storefront via vertexColors (1 draw call!)
  const awningVcMat = new THREE.MeshStandardMaterial({
    map: createStripedAwningTexture(THREE, '#c8c4bc', '#f4f0e8'),
    vertexColors: true,
    roughness: 0.84
  });

  // Shared vertex-colored patio umbrella & vehicle paint materials (1 draw call each!)
  const umbrellaVcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  const carPaintVcMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.42,
    clearcoat: 0.82,
    clearcoatRoughness: 0.14
  });
  const matteDetailVcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.06 });

  const emissiveAccentVcMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color('#ffd38a'),
    emissiveIntensity: 0.72,
    roughness: 0.24
  });
  emissiveMats.push({ mat: emissiveAccentVcMat, day: 0.38, night: 2.15 });

  // Realistic muted SoCal plaster tones (ZERO neon cartoon colors!)
  const stuccoHexes = [
    '#dfd8ca', // warm muted ivory plaster
    '#d4c7b2', // sun-baked travertine sand
    '#c8cbc0', // dusty SoCal sage stucco
    '#dcc9b4', // muted adobe cream
    '#cbc4b8', // warm architectural concrete plaster
    '#d6baa2'  // muted terracotta blush
  ];
  const awningHexes = ['#294e3f', '#824034', '#2c465e', '#926732', '#3d454a'];
  const umbrellaHexes = ['#2b5241', '#8a4434', '#2d4b64', '#9e6f34', '#b8ad98'];

  // --------------------------------------------------------------------------
  // 1. CONTINUOUS VENTURA BLVD PARKING APRONS, CURBS, WIDE SIDEWALKS, PLANTERS
  //    & CROSS-STREET STUBS (d in [-126, +334] — BOTH sides open all the way to Mi 6.5!)
  // --------------------------------------------------------------------------
  const apronParts = [];
  const concreteParts = [];
  const brickParts = [];
  const detailParts = [];
  const paintLineParts = [];

  const intersections = [
    { dist: -52, crossStreet: 'COLDWATER CANYON AVE', mainStreet: 'VENTURA BLVD' },
    { dist: 22, crossStreet: 'LAUREL CANYON BLVD', mainStreet: 'VENTURA BLVD' },
    { dist: 96, crossStreet: 'RADFORD AVE', mainStreet: 'VENTURA BLVD' },
    { dist: 172, crossStreet: 'WHITSETT AVE', mainStreet: 'VENTURA BLVD' },
    { dist: 246, crossStreet: 'TUJUNGA AVE', mainStreet: 'VENTURA BLVD' },
    { dist: 316, crossStreet: 'VINELAND AVE', mainStreet: 'VENTURA BLVD' }
  ];

  function nearIntersectionDist(d, pad = 9.5) {
    for (let i = 0; i < intersections.length; i++) {
      if (Math.abs(d - intersections[i].dist) < pad) return true;
    }
    return false;
  }

  for (let d = -126; d <= 332; d += 18) {
    const f = frameAtDist(d);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);

    const isCross = nearIntersectionDist(d, 9.0);
    for (const side of [-1, 1]) {
      const sDir = -side; // orientOnRoad local -X maps to +frame.right

      // Parallel parking asphalt pullout (s: 12.0..15.2)
      const apronG = new THREE.BoxGeometry(3.25, 0.16, 17.92);
      apronG.translate(sDir * (halfRoad + 1.62), -0.095, 0);
      apronG.applyMatrix4(scMat4);
      apronParts.push(apronG);

      if (!isCross) {
        const tickG = new THREE.PlaneGeometry(2.15, 0.14);
        tickG.rotateX(-Math.PI * 0.5);
        tickG.translate(sDir * (halfRoad + 1.75), 0.018, -4.4);
        tickG.applyMatrix4(scMat4);
        paintLineParts.push(tickG);

        // Raised PBR Concrete Curb (s = ±15.42)
        const curbG = new THREE.BoxGeometry(0.42, 0.28, 17.92);
        curbG.translate(sDir * (halfRoad + 3.42), 0.06, 0);
        curbG.applyMatrix4(scMat4);
        concreteParts.push(curbG);

        // Wide Sunlit Ventura Blvd Sidewalk & Café Promenade (s = ±15.6..±26.2; pedestrians walk at ±18.95!)
        const walkG = new THREE.BoxGeometry(10.6, 0.24, 17.92);
        walkG.translate(sDir * (halfRoad + 8.9), 0.04, 0);
        walkG.applyMatrix4(scMat4);
        concreteParts.push(walkG);

        // Brick street-tree planter border + dark soil bed at s = ±16.7
        const plBrick = new THREE.BoxGeometry(1.75, 0.34, 2.25);
        plBrick.translate(sDir * (halfRoad + 4.7), 0.14, 0);
        plBrick.applyMatrix4(scMat4);
        brickParts.push(plBrick);

        const plSoil = tintGeoVertexColors(THREE, new THREE.BoxGeometry(1.42, 0.36, 1.92), '#463b2d');
        plSoil.translate(sDir * (halfRoad + 4.7), 0.15, 0);
        plSoil.applyMatrix4(scMat4);
        detailParts.push(plSoil);
      }
    }
  }

  // Paved cross-street asphalt stubs receding North & South into San Fernando Valley grid blocks!
  for (const ix of intersections) {
    const f = frameAtDist(ix.dist);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);

    for (const side of [-1, 1]) {
      const sDir = -side;
      const stubLen = 112;
      const crossAsph = new THREE.BoxGeometry(stubLen, 0.18, 14.4);
      crossAsph.translate(sDir * (halfRoad + 2.0 + stubLen * 0.5), -0.095, 0);
      crossAsph.applyMatrix4(scMat4);
      apronParts.push(crossAsph);

      // Subtle dashed centerline on cross-street
      for (let cs = 18; cs < 110; cs += 14) {
        const cDash = new THREE.PlaneGeometry(5.5, 0.20);
        cDash.rotateX(-Math.PI * 0.5);
        cDash.translate(sDir * (halfRoad + cs), 0.012, 0);
        cDash.applyMatrix4(scMat4);
        paintLineParts.push(cDash);
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. ZEBRA CROSSWALKS & 6 CANTILEVERED GREEN STREET-NAME TRAFFIC SIGNALS
  //    (ALL 12 street-name blades packed into 1 crisp 1024x1024 Atlas!)
  // --------------------------------------------------------------------------
  const bladeLabels = [];
  for (const ix of intersections) {
    bladeLabels.push(ix.crossStreet, ix.mainStreet);
  }
  const bladeAtlasTex = createSignAtlasTexture(
    THREE,
    1024,
    1024,
    2,
    6,
    bladeLabels.map((lbl) => (c2d, cw, ch) => {
      c2d.fillStyle = '#0d5e3b';
      c2d.fillRect(0, 0, cw, ch);
      c2d.strokeStyle = '#f5f2ea';
      c2d.lineWidth = 8;
      c2d.strokeRect(10, 10, cw - 20, ch - 20);
      if (typeof drawFittedText === 'function') {
        drawFittedText(c2d, lbl, cw * 0.5, ch * 0.52, cw * 0.86, 56, {
          color: '#ffffff',
          weight: '900',
          fontFamily: '"Space Grotesk", system-ui, sans-serif',
          align: 'center',
          baseline: 'middle'
        });
      }
    })
  );
  const bladeAtlasMat = new THREE.MeshStandardMaterial({
    map: bladeAtlasTex,
    roughness: 0.36,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: bladeAtlasTex,
    emissiveIntensity: 0.24
  });
  emissiveMats.push({ mat: bladeAtlasMat, day: 0.20, night: 0.92 });

  const signalSteelParts = [];
  const signalHoodParts = [];
  const signalBladeParts = [];
  const signalLightParts = [];

  for (let iIdx = 0; iIdx < intersections.length; iIdx++) {
    const ix = intersections[iIdx];
    const f = frameAtDist(ix.dist);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);

    // 13 crisp thermoplastic zebra stripes spanning across 24m Ventura Blvd!
    for (let k = -6; k <= 6; k++) {
      const stripe = new THREE.PlaneGeometry(0.72, 3.25);
      stripe.rotateX(-Math.PI * 0.5);
      stripe.translate(k * 1.55, 0.025, 0);
      stripe.applyMatrix4(scMat4);
      paintLineParts.push(stripe);
    }
    // Upstream stop bars for both directions
    const stopE = new THREE.PlaneGeometry(9.2, 0.52);
    stopE.rotateX(-Math.PI * 0.5);
    stopE.translate(-5.8, 0.025, -3.4);
    stopE.applyMatrix4(scMat4);
    paintLineParts.push(stopE);

    const stopW = new THREE.PlaneGeometry(9.2, 0.52);
    stopW.rotateX(-Math.PI * 0.5);
    stopW.translate(5.8, 0.025, 3.4);
    stopW.applyMatrix4(scMat4);
    paintLineParts.push(stopW);

    // Twin opposite-corner Caltrans Cantilevered Mast-Arm Signals (s = ±15.85)
    for (const side of [-1, 1]) {
      const lat = side * (halfRoad + 3.85);
      const px = -lat; // orientOnRoad local X
      const inward = side; // points from curb toward road center

      const pole = new THREE.CylinderGeometry(0.15, 0.23, 7.6, 8);
      pole.translate(px, 3.4, 0);
      pole.applyMatrix4(scMat4);
      signalSteelParts.push(pole);

      const flange = new THREE.CylinderGeometry(0.36, 0.42, 0.45, 8);
      flange.translate(px, 0.02, 0);
      flange.applyMatrix4(scMat4);
      signalSteelParts.push(flange);

      // Sweeping 10.5m horizontal cantilevered mast arm over wide 4-lane Ventura Blvd
      const armLen = 10.5;
      const mastArm = new THREE.CylinderGeometry(0.085, 0.15, armLen, 8);
      mastArm.rotateZ(-inward * (Math.PI * 0.5 - 0.04));
      mastArm.translate(px + inward * (armLen * 0.5), 6.65, 0);
      mastArm.applyMatrix4(scMat4);
      signalSteelParts.push(mastArm);

      // 2 suspended 3-lens signal heads over travel lanes
      for (const armDist of [5.4, 9.2]) {
        const hx = px + inward * armDist;
        const hy = 6.08;
        const housing = new THREE.BoxGeometry(0.44, 1.24, 0.36);
        housing.translate(hx, hy, 0);
        housing.applyMatrix4(scMat4);
        signalHoodParts.push(housing);

        const backplate = new THREE.BoxGeometry(0.64, 1.44, 0.06);
        backplate.translate(hx, hy, 0.12);
        backplate.applyMatrix4(scMat4);
        signalHoodParts.push(backplate);

        // Glowing green bottom lens (both faces) + dark red/amber housings
        const greenF = tintGeoVertexColors(THREE, new THREE.CircleGeometry(0.13, 8), '#22ee66');
        greenF.rotateY(Math.PI);
        greenF.translate(hx, hy - 0.35, -0.21);
        greenF.applyMatrix4(scMat4);
        signalLightParts.push(greenF);

        const greenB = tintGeoVertexColors(THREE, new THREE.CircleGeometry(0.13, 8), '#22ee66');
        greenB.translate(hx, hy - 0.35, 0.21);
        greenB.applyMatrix4(scMat4);
        signalLightParts.push(greenB);
      }

      // Illuminated California Green Street-Name Blade on mast arm
      const bladeCell = iIdx * 2 + (side > 0 ? 0 : 1);
      const bCol = bladeCell % 2;
      const bRow = Math.floor(bladeCell / 2);
      const bx = px + inward * 2.65;
      const by = 6.85;

      const bladeBox = new THREE.BoxGeometry(3.2, 0.62, 0.12);
      bladeBox.translate(bx, by, 0);
      bladeBox.applyMatrix4(scMat4);
      signalHoodParts.push(bladeBox);

      const bladeF = makeAtlasPlaneGeo(THREE, 3.08, 0.54, bCol, bRow, 2, 6);
      bladeF.rotateY(Math.PI);
      bladeF.translate(bx, by, -0.09);
      bladeF.applyMatrix4(scMat4);
      signalBladeParts.push(bladeF);

      const bladeB = makeAtlasPlaneGeo(THREE, 3.08, 0.54, bCol, bRow, 2, 6);
      bladeB.translate(bx, by, 0.09);
      bladeB.applyMatrix4(scMat4);
      signalBladeParts.push(bladeB);
    }
  }

  // --------------------------------------------------------------------------
  // 3. ORNATE VENTURA BLVD STREETLAMPS, SIDEWALK BENCHES & LA METRO BUS SHELTERS
  // --------------------------------------------------------------------------
  const bronzeParts = [];
  const timberParts = [];
  const glassParts = [];

  for (let d = -120; d <= 326; d += 24) {
    if (nearIntersectionDist(d, 10.5)) continue;
    const f = frameAtDist(d);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);

    for (const side of [-1, 1]) {
      const sDir = -side;
      const lx = sDir * (halfRoad + 3.85);

      const base = new THREE.CylinderGeometry(0.18, 0.28, 1.05, 8);
      base.translate(lx, 0.34, 0);
      base.applyMatrix4(scMat4);
      bronzeParts.push(base);

      const shaft = new THREE.CylinderGeometry(0.08, 0.14, 5.6, 8);
      shaft.translate(lx, 3.55, 0);
      shaft.applyMatrix4(scMat4);
      bronzeParts.push(shaft);

      const arm = new THREE.BoxGeometry(1.2, 0.11, 0.11);
      arm.translate(lx - sDir * 0.54, 6.38, 0);
      arm.applyMatrix4(scMat4);
      bronzeParts.push(arm);

      const finial = new THREE.CylinderGeometry(0.06, 0.24, 0.24, 8);
      finial.translate(lx - sDir * 1.06, 6.66, 0);
      finial.applyMatrix4(scMat4);
      bronzeParts.push(finial);

      const globe = tintGeoVertexColors(THREE, new THREE.SphereGeometry(0.32, 8, 6), '#fff0c8');
      globe.translate(lx - sDir * 1.06, 6.32, 0);
      globe.applyMatrix4(scMat4);
      signalLightParts.push(globe);

      // Cedar-slat sidewalk bench
      const bx = sDir * (halfRoad + 5.75);
      const seat = tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.55, 0.08, 2.0), '#7a4d30');
      seat.translate(bx, 0.52, 5.5);
      seat.applyMatrix4(scMat4);
      timberParts.push(seat);

      const back = tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.08, 0.48, 2.0), '#7a4d30');
      back.translate(bx + sDir * 0.24, 0.84, 5.5);
      back.applyMatrix4(scMat4);
      timberParts.push(back);

      for (const lz of [4.65, 6.35]) {
        const leg = new THREE.BoxGeometry(0.52, 0.5, 0.08);
        leg.translate(bx, 0.26, lz);
        leg.applyMatrix4(scMat4);
        bronzeParts.push(leg);
      }
    }
  }

  // LA Metro Bus Shelters along Ventura Blvd!
  const shelterSpots = [
    { dist: 54, side: 1 },
    { dist: 134, side: -1 },
    { dist: 210, side: 1 },
    { dist: 280, side: -1 }
  ];
  for (const sh of shelterSpots) {
    const f = frameAtDist(sh.dist);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(f.pos, scQuat, scScale);
    const sDir = -sh.side;
    const sx = sDir * (halfRoad + 5.4);

    // Cantilevered dark bronze canopy + back stanchions + glass windscreen + bench + Metro orange accent bar
    const roof = new THREE.BoxGeometry(1.95, 0.14, 4.6);
    roof.translate(sx, 2.68, 0);
    roof.applyMatrix4(scMat4);
    bronzeParts.push(roof);

    for (const pz of [-2.0, 2.0]) {
      const post = new THREE.BoxGeometry(0.14, 2.85, 0.14);
      post.translate(sx + sDir * 0.72, 1.32, pz);
      post.applyMatrix4(scMat4);
      bronzeParts.push(post);
    }
    const backGlass = new THREE.BoxGeometry(0.06, 2.15, 3.85);
    backGlass.translate(sx + sDir * 0.72, 1.48, 0);
    backGlass.applyMatrix4(scMat4);
    glassParts.push(backGlass);

    const adBox = new THREE.BoxGeometry(0.24, 2.15, 1.25);
    adBox.translate(sx, 1.42, -2.1);
    adBox.applyMatrix4(scMat4);
    bronzeParts.push(adBox);

    const benchS = tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.52, 0.08, 2.4), '#8a5a38');
    benchS.translate(sx + sDir * 0.26, 0.54, 0.35);
    benchS.applyMatrix4(scMat4);
    timberParts.push(benchS);

    const metroBar = tintGeoVertexColors(THREE, new THREE.BoxGeometry(1.98, 0.12, 4.64), '#e87722');
    metroBar.translate(sx, 2.78, 0);
    metroBar.applyMatrix4(scMat4);
    detailParts.push(metroBar);
  }

  // --------------------------------------------------------------------------
  // 4. 30 VARIED 2-TO-4 STORY VENTURA BLVD STOREFRONTS & MIXED-USE BUILDINGS
  //    Lining BOTH sides continuously from d = -114m all the way to d = +328m!
  //    (2 crisp 2048x2048 Fascia Sign Atlases = 2 draw calls total for all 30 signs!)
  // --------------------------------------------------------------------------
  const scPlazas = [
    // Block 0 (West of Coldwater, d = -114 .. -76)
    { dist: -108, side: -1, w: 14, h: 10.6, d: 24, stucco: 0, awning: 0, style: 'spanish', patio: true, title: 'VENTURA BLVD', sub: 'STUDIO CITY VILLAGE PLAZA', signBg: '#1c362c', accent: '#e0bc7a' },
    { dist: -106, side: 1, w: 13.5, h: 8.6, d: 23, stucco: 1, awning: 1, style: 'spanish', patio: true, title: 'STUDIO CITY COFFEE', sub: 'ESPRESSO · ARTISAN ROASTERY', signBg: '#271e1a', accent: '#e4b266' },
    { dist: -78, side: -1, w: 14, h: 12.8, d: 22, stucco: 4, awning: 2, style: 'mixeduse', patio: false, title: 'COLDWATER LOFTS', sub: 'RESIDENCES · GROUND RETAIL', signBg: '#222b33', accent: '#d8c08e' },
    { dist: -76, side: 1, w: 13.5, h: 9.2, d: 22, stucco: 3, awning: 1, style: 'spanish', patio: true, title: 'SUSHI ROW', sub: 'VENTURA BLVD · OMAKASE & SAKE', signBg: '#231d21', accent: '#db8c62' },

    // Block 1 (Coldwater -> Laurel Canyon, d = -30 .. +6 — Launch Mi 0.0!)
    { dist: -24, side: -1, w: 14, h: 10.2, d: 23, stucco: 2, awning: 0, style: 'spanish', patio: true, title: 'FARMERS MARKET', sub: 'FRESH PRODUCE & ARTISAN BAKERY', signBg: '#233d2a', accent: '#ecc670' },
    { dist: -22, side: 1, w: 14, h: 9.4, d: 23, stucco: 1, awning: 3, style: 'spanish', patio: true, title: 'VENTURA BISTRO', sub: 'CALIFORNIA PATIO DINING · WINE', signBg: '#361e22', accent: '#e8cc92' },
    { dist: 2, side: -1, w: 13.5, h: 11.4, d: 21, stucco: 4, awning: 2, style: 'midcentury', patio: false, title: 'LAUREL CANYON BANK', sub: 'MID-CENTURY PLAZA · EST. 1961', signBg: '#1d2b36', accent: '#e2c284' },
    { dist: 2, side: 1, w: 13.5, h: 10.6, d: 21, stucco: 0, awning: 0, style: 'spanish', patio: true, title: 'LAUREL TERRACE', sub: 'BOUTIQUES · DESIGN · ESPRESSO', signBg: '#1f362d', accent: '#e2c07e' },

    // Block 2 (Laurel Canyon -> Radford Ave, d = +44 .. +78)
    { dist: 46, side: -1, w: 14, h: 13.8, d: 24, stucco: 1, awning: 2, style: 'mixeduse', patio: true, title: 'STUDIO PLAZA · EST. 1962', sub: 'VENTURA BLVD & RADFORD AVE', signBg: '#1c2832', accent: '#e0be7c' },
    { dist: 46, side: 1, w: 13.5, h: 9.0, d: 23, stucco: 5, awning: 1, style: 'spanish', patio: true, title: 'CAFE VENTURA', sub: 'PATIO BRUNCH · ARTISAN COFFEE', signBg: '#2e211c', accent: '#e8bc72' },
    { dist: 74, side: -1, w: 13.5, h: 10.4, d: 22, stucco: 2, awning: 4, style: 'parapet', patio: false, title: 'RADFORD STUDIO ARTS', sub: 'POST PRODUCTION · GALLERY', signBg: '#272420', accent: '#e2b66e' },
    { dist: 74, side: 1, w: 14, h: 11.8, d: 22, stucco: 0, awning: 0, style: 'mixeduse', patio: true, title: 'RADFORD COMMONS', sub: 'FITNESS · MARKET · APTS', signBg: '#21312c', accent: '#dec282' },

    // Block 3 (Radford Ave -> Whitsett Ave, d = +118 .. +152)
    { dist: 120, side: -1, w: 14, h: 10.8, d: 23, stucco: 3, awning: 1, style: 'spanish', patio: true, title: 'STUDIO CITY CINEMA', sub: 'CLASSIC FILM HOUSE · MATINEES', signBg: '#3a1b1f', accent: '#f2ca70' },
    { dist: 120, side: 1, w: 14, h: 12.6, d: 23, stucco: 4, awning: 2, style: 'midcentury', patio: false, title: 'VALLEY SAVINGS TOWER', sub: 'FINANCIAL CENTER · VENTURA', signBg: '#1a2a38', accent: '#d8be84' },
    { dist: 148, side: -1, w: 13.5, h: 9.2, d: 22, stucco: 0, awning: 3, style: 'spanish', patio: true, title: 'SUSHI KATSUYA ROW', sub: 'IZAKAYA · RAMEN · HAND ROLLS', signBg: '#221c22', accent: '#e49664' },
    { dist: 148, side: 1, w: 13.5, h: 14.2, d: 22, stucco: 1, awning: 4, style: 'mixeduse', patio: false, title: 'WHITSETT RESIDENCES', sub: 'LUXURY APTS · RETAIL ARCADE', signBg: '#24292e', accent: '#e0c286' },

    // Block 4 (Whitsett Ave -> Tujunga Ave, d = +194 .. +228)
    { dist: 196, side: -1, w: 14, h: 10.4, d: 24, stucco: 2, awning: 0, style: 'spanish', patio: true, title: 'WHITSETT MARKET', sub: 'ORGANIC GROCER · JUICE BAR', signBg: '#1f3b2b', accent: '#e4c878' },
    { dist: 196, side: 1, w: 13.5, h: 9.6, d: 23, stucco: 5, awning: 1, style: 'spanish', patio: true, title: 'CANTINA VENTURA', sub: 'SOCAL GRILL · ROOFTOP PATIO', signBg: '#3b211a', accent: '#ebb862' },
    { dist: 224, side: -1, w: 14, h: 13.6, d: 22, stucco: 0, awning: 2, style: 'mixeduse', patio: true, title: 'TUJUNGA VILLAGE', sub: 'BOOKSTORE · GELATO · CAFES', signBg: '#20323a', accent: '#e6c480' },
    { dist: 224, side: 1, w: 13.5, h: 10.2, d: 22, stucco: 3, awning: 3, style: 'parapet', patio: true, title: 'AROMA BAKERY CAFE', sub: 'FRESH PASTRIES · COLD BREW', signBg: '#2c231c', accent: '#ebc074' },

    // Block 5 (Tujunga Ave -> Vineland Ave, d = +268 .. +300)
    { dist: 270, side: -1, w: 14, h: 11.2, d: 23, stucco: 4, awning: 4, style: 'midcentury', patio: false, title: 'STUDIO CROSSING', sub: 'MEDIA OFFICES · ARCHITECTS', signBg: '#1e2730', accent: '#d8be84' },
    { dist: 270, side: 1, w: 14, h: 14.0, d: 23, stucco: 1, awning: 0, style: 'mixeduse', patio: true, title: 'TUJUNGA PROMENADE', sub: 'APARTMENTS · DINING · SHOPS', signBg: '#20362b', accent: '#e6c27c' },
    { dist: 296, side: -1, w: 13.5, h: 9.8, d: 21, stucco: 0, awning: 1, style: 'spanish', patio: true, title: 'VINELAND ROASTERS', sub: 'DRIVE-THRU COFFEE · DELI', signBg: '#2b1e1a', accent: '#e8b666' },
    { dist: 296, side: 1, w: 13.5, h: 11.4, d: 21, stucco: 2, awning: 2, style: 'parapet', patio: false, title: 'VINELAND PLAZA', sub: 'US-101 / SR-134 GATEWAY', signBg: '#1c2b38', accent: '#e2c280' },

    // Block 6 (East of Vineland Ave -> US-101 / SR-134 Freeway Entrance, d = +334!)
    { dist: 334, side: -1, w: 14, h: 12.4, d: 22, stucco: 4, awning: 2, style: 'midcentury', patio: false, title: 'VENTURA GATEWAY', sub: 'STUDIO CITY · EAST CORRIDOR', signBg: '#1b2833', accent: '#e2c282' },
    { dist: 334, side: 1, w: 13.5, h: 10.6, d: 22, stucco: 1, awning: 4, style: 'parapet', patio: false, title: 'CAHUENGA EXCHANGE', sub: 'NEXT RIGHT · US-101 / SR-134 E', signBg: '#143c2c', accent: '#f2d07a' }
  ];

  // Build 1 crisp 2048x4096 Fascia Sign Atlas (2 cols x 13 rows = 26 signs -> 1024x315 px each, 1 draw call!)
  const fasciaAtlasCols = 2;
  const fasciaAtlasRows = Math.max(1, Math.ceil(scPlazas.length / fasciaAtlasCols));
  const fasciaPerAtlas = fasciaAtlasCols * fasciaAtlasRows;
  const fasciaAtlasCount = 1;
  const fasciaMats = [];
  const fasciaGeos = [[]];

  for (let ai = 0; ai < fasciaAtlasCount; ai++) {
    const slice = scPlazas;
    const tex = createSignAtlasTexture(
      THREE,
      2048,
      4096,
      fasciaAtlasCols,
      fasciaAtlasRows,
      slice.map((b) => (c2d, cw, ch) => {
        c2d.fillStyle = b.signBg || '#1e272c';
        c2d.fillRect(0, 0, cw, ch);
        c2d.strokeStyle = b.accent || '#e2bd7c';
        c2d.lineWidth = 10;
        c2d.strokeRect(12, 12, cw - 24, ch - 24);
        if (typeof drawFittedText === 'function') {
          drawFittedText(c2d, b.title, cw * 0.5, ch * 0.40, cw * 0.84, 58, {
            color: '#fbf7ee',
            weight: '900',
            fontFamily: '"Space Grotesk", system-ui, sans-serif',
            align: 'center',
            baseline: 'middle'
          });
          drawFittedText(c2d, b.sub, cw * 0.5, ch * 0.76, cw * 0.84, 30, {
            color: b.accent || '#e2bd7c',
            weight: '700',
            fontFamily: '"Inter", system-ui, sans-serif',
            align: 'center',
            baseline: 'middle'
          });
        }
      })
    );
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.36,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: tex,
      emissiveIntensity: 0.22
    });
    emissiveMats.push({ mat, day: 0.14, night: 0.88 });
    fasciaMats.push(mat);
  }

  const stuccoShadowParts = [];
  const stuccoNoShadowParts = [];
  const tileRoofParts = [];
  const awningParts = [];
  const interiorGlowParts = [];
  const umbrellaParts = [];

  for (let pi = 0; pi < scPlazas.length; pi++) {
    const b = scPlazas[pi];
    const f = frameAtDist(b.dist);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    const lat = b.side * (halfRoad + 14.6 + b.w * 0.5);
    const pos = f.pos.clone().addScaledVector(f.right, lat);
    pos.y -= 0.04;
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(pos, scQuat, scScale);

    const roadFaceDir = b.side > 0 ? 1 : -1;
    const frontX = roadFaceDir * (b.w * 0.5);
    const winRotY = roadFaceDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const wallHex = stuccoHexes[b.stucco % stuccoHexes.length];
    const awningHex = awningHexes[b.awning % awningHexes.length];

    const pushG = (list, geo) => {
      geo.applyMatrix4(scMat4);
      list.push(geo);
    };

    // Deep grounded concrete plinth (-3.2m into terrain -> ZERO floating!)
    const plinth = new THREE.BoxGeometry(b.w + 0.7, 3.3, b.d + 0.7);
    plinth.translate(0, -1.60, 0);
    pushG(concreteParts, plinth);

    // Main building stucco volume (casts crisp urban shadows!)
    const core = tintGeoVertexColors(THREE, new THREE.BoxGeometry(b.w - 0.75, b.h, b.d), wallHex);
    core.translate(-roadFaceDir * 0.375, b.h * 0.5, 0);
    pushG(stuccoShadowParts, core);

    const upperH = b.h - 4.1;
    const upperBox = tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.85, upperH, b.d + 0.08), wallHex);
    upperBox.translate(frontX - roadFaceDir * 0.42, 4.1 + upperH * 0.5, 0);
    pushG(stuccoShadowParts, upperBox);

    // Belt cornice & roof fascia
    const beltCornice = new THREE.BoxGeometry(b.w + 0.55, 0.34, b.d + 0.45);
    beltCornice.translate(0, 4.15, 0);
    pushG(concreteParts, beltCornice);

    const roofCornice = new THREE.BoxGeometry(b.w + 0.75, 0.38, b.d + 0.65);
    roofCornice.translate(0, b.h + 0.14, 0);
    pushG(concreteParts, roofCornice);

    // Ground-floor brick/stucco pilasters framing 3 recessed glass storefront bays
    const bayCount = 3;
    const baySpan = (b.d - 2.4) / bayCount;
    for (let k = 0; k <= bayCount; k++) {
      const pz = -b.d * 0.5 + 0.65 + k * ((b.d - 1.3) / bayCount);
      if (k === 0 || k === bayCount) {
        const pil = new THREE.BoxGeometry(0.92, 4.15, 0.78);
        pil.translate(frontX - roadFaceDir * 0.42, 2.08, pz);
        pushG(brickParts, pil);
      } else {
        const pil = tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.92, 4.15, 0.78), wallHex);
        pil.translate(frontX - roadFaceDir * 0.42, 2.08, pz);
        pushG(stuccoNoShadowParts, pil);
      }
    }

    for (let k = 0; k < bayCount; k++) {
      const bz = -b.d * 0.5 + 1.2 + (k + 0.5) * baySpan;
      const bw = baySpan - 0.95;

      const backGlow = new THREE.PlaneGeometry(bw, 3.35);
      backGlow.rotateY(winRotY);
      backGlow.translate(frontX - roadFaceDir * 0.66, 1.92, bz);
      pushG(interiorGlowParts, backGlow);

      const gPane = new THREE.PlaneGeometry(bw, 3.35);
      gPane.rotateY(winRotY);
      gPane.translate(frontX - roadFaceDir * 0.48, 1.92, bz);
      pushG(glassParts, gPane);

      const kick = new THREE.BoxGeometry(0.22, 0.42, bw + 0.08);
      kick.translate(frontX - roadFaceDir * 0.46, 0.22, bz);
      pushG(bronzeParts, kick);

      const mull = new THREE.BoxGeometry(0.14, 3.35, 0.09);
      mull.translate(frontX - roadFaceDir * 0.45, 1.92, bz);
      pushG(bronzeParts, mull);

      if (b.style !== 'midcentury') {
        const awS = tintGeoVertexColors(THREE, new THREE.BoxGeometry(2.05, 0.09, bw + 0.35), awningHex);
        awS.rotateZ(roadFaceDir * -0.38);
        awS.translate(frontX + roadFaceDir * 0.88, 3.68, bz);
        pushG(awningParts, awS);

        const awV = tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.08, 0.34, bw + 0.35), awningHex);
        awV.translate(frontX + roadFaceDir * 1.82, 3.16, bz);
        pushG(awningParts, awV);
      } else {
        // Sleek mid-century cantilevered concrete canopy
        const mcCanopy = new THREE.BoxGeometry(2.2, 0.24, bw + 0.45);
        mcCanopy.translate(frontX + roadFaceDir * 0.95, 3.85, bz);
        pushG(concreteParts, mcCanopy);
      }
    }

    // Upper stories: varied architecture (Mid-Century Glass Curtain Wall vs Mixed-Use Apartment Balconies vs Spanish Windows!)
    const upperFloors = b.h >= 12.2 ? 2 : 1;
    const floorSpan = upperH / upperFloors;
    for (let fl = 0; fl < upperFloors; fl++) {
      const wy = 4.1 + (fl + 0.52) * floorSpan;
      if (b.style === 'midcentury') {
        // Horizontal mid-century reflective glass ribbon + vertical bronze fins
        const ribbon = new THREE.PlaneGeometry(b.d - 2.0, floorSpan * 0.62);
        ribbon.rotateY(winRotY);
        ribbon.translate(frontX + roadFaceDir * 0.08, wy, 0);
        pushG(glassParts, ribbon);

        const rGlow = new THREE.PlaneGeometry(b.d - 2.2, floorSpan * 0.58);
        rGlow.rotateY(winRotY);
        rGlow.translate(frontX + roadFaceDir * 0.03, wy, 0);
        pushG(interiorGlowParts, rGlow);

        for (let fz = -b.d * 0.44; fz <= b.d * 0.44; fz += 3.2) {
          const fin = new THREE.BoxGeometry(0.42, floorSpan * 0.72, 0.14);
          fin.translate(frontX + roadFaceDir * 0.16, wy, fz);
          pushG(bronzeParts, fin);
        }
      } else {
        const uCols = 4;
        const uStep = (b.d - 3.2) / (uCols - 1);
        for (let u = 0; u < uCols; u++) {
          const uz = -(b.d - 3.2) * 0.5 + u * uStep;
          const uFrame = new THREE.BoxGeometry(0.24, 2.05, 1.85);
          uFrame.translate(frontX + roadFaceDir * 0.02, wy, uz);
          pushG(bronzeParts, uFrame);

          const uGlow = new THREE.PlaneGeometry(1.62, 1.82);
          uGlow.rotateY(winRotY);
          uGlow.translate(frontX + roadFaceDir * 0.09, wy, uz);
          pushG(interiorGlowParts, uGlow);

          const uGlass = new THREE.PlaneGeometry(1.62, 1.82);
          uGlass.rotateY(winRotY);
          uGlass.translate(frontX + roadFaceDir * 0.16, wy, uz);
          pushG(glassParts, uGlass);

          if (b.style === 'mixeduse') {
            // Projecting SoCal apartment balcony slab + dark iron railing + warm wood privacy slat!
            const balSlab = new THREE.BoxGeometry(1.25, 0.18, 2.45);
            balSlab.translate(frontX + roadFaceDir * 0.58, wy - 1.02, uz);
            pushG(concreteParts, balSlab);

            const balRail = new THREE.BoxGeometry(0.08, 0.92, 2.42);
            balRail.translate(frontX + roadFaceDir * 1.15, wy - 0.50, uz);
            pushG(bronzeParts, balRail);

            const slat = tintGeoVertexColors(THREE, new THREE.BoxGeometry(1.15, 1.85, 0.10), '#6d4429');
            slat.translate(frontX + roadFaceDir * 0.55, wy - 0.10, uz + 1.2);
            pushG(timberParts, slat);
          } else {
            const uSill = new THREE.BoxGeometry(0.38, 0.16, 2.1);
            uSill.translate(frontX + roadFaceDir * 0.12, wy - 1.08, uz);
            pushG(concreteParts, uSill);
            for (const shSide of [-1, 1]) {
              const shutter = tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.09, 1.98, 0.46), '#4a2e1d');
              shutter.translate(frontX + roadFaceDir * 0.12, wy, uz + shSide * 1.16);
              pushG(timberParts, shutter);
            }
          }
        }
      }
    }

    // Roof silhouette: Spanish terracotta eaves OR modern SoCal stepped parapet
    if (b.style === 'spanish') {
      const eaveF = new THREE.BoxGeometry(3.2, 0.26, b.d + 1.2);
      eaveF.rotateZ(roadFaceDir * -0.42);
      eaveF.translate(frontX - roadFaceDir * 0.35, b.h + 0.92, 0);
      pushG(tileRoofParts, eaveF);

      const eaveR = new THREE.BoxGeometry(3.2, 0.26, b.d + 1.2);
      eaveR.rotateZ(roadFaceDir * 0.42);
      eaveR.translate(-frontX + roadFaceDir * 0.35, b.h + 0.92, 0);
      pushG(tileRoofParts, eaveR);

      const rCap = new THREE.BoxGeometry(b.w - 3.6, 1.25, b.d + 0.5);
      rCap.translate(0, b.h + 0.86, 0);
      pushG(tileRoofParts, rCap);
    } else {
      const parapet = tintGeoVertexColors(THREE, new THREE.BoxGeometry(b.w + 0.2, 1.15, b.d + 0.2), wallHex);
      parapet.translate(0, b.h + 0.65, 0);
      pushG(stuccoNoShadowParts, parapet);

      const coping = new THREE.BoxGeometry(b.w + 0.45, 0.22, b.d + 0.45);
      coping.translate(0, b.h + 1.28, 0);
      pushG(concreteParts, coping);
    }

    // Fascia marquee sign mapped from shared 2048x2048 Atlas
    const sSignW = b.d * 0.62;
    const sSignH = 1.44;
    const signBox = new THREE.BoxGeometry(0.24, 1.56, sSignW + 0.28);
    signBox.translate(frontX + roadFaceDir * 0.16, 4.95, 0);
    pushG(bronzeParts, signBox);

    const ai = Math.floor(pi / fasciaPerAtlas);
    const localIdx = pi % fasciaPerAtlas;
    const sFace = makeAtlasPlaneGeo(THREE, sSignW, sSignH, localIdx % fasciaAtlasCols, Math.floor(localIdx / fasciaAtlasCols), fasciaAtlasCols, fasciaAtlasRows);
    sFace.rotateY(winRotY);
    sFace.translate(frontX + roadFaceDir * 0.34, 4.95, 0);
    pushG(fasciaGeos[ai], sFace);

    // Outdoor Studio City Café Patio
    if (b.patio) {
      const patioX = frontX + roadFaceDir * 2.85;
      const fRail = new THREE.BoxGeometry(0.08, 0.92, b.d * 0.72);
      fRail.translate(patioX + roadFaceDir * 1.45, 0.52, 0);
      pushG(bronzeParts, fRail);

      const uHex = umbrellaHexes[pi % umbrellaHexes.length];
      for (const tz of [-b.d * 0.25, 0, b.d * 0.25]) {
        const tPed = new THREE.CylinderGeometry(0.06, 0.24, 0.78, 6);
        tPed.translate(patioX, 0.44, tz);
        pushG(bronzeParts, tPed);

        const tTop = tintGeoVertexColors(THREE, new THREE.CylinderGeometry(0.58, 0.58, 0.06, 8), '#7a4d30');
        tTop.translate(patioX, 0.84, tz);
        pushG(timberParts, tTop);

        const uPole = tintGeoVertexColors(THREE, new THREE.CylinderGeometry(0.035, 0.04, 2.55, 6), '#6b4228');
        uPole.translate(patioX, 1.32, tz);
        pushG(timberParts, uPole);

        const uCanopy = tintGeoVertexColors(THREE, new THREE.CylinderGeometry(0.12, 1.42, 0.44, 8), uHex);
        uCanopy.translate(patioX, 2.55, tz);
        pushG(umbrellaParts, uCanopy);
      }
    }
  }

  // --------------------------------------------------------------------------
  // 5. ICONIC STUDIO CITY MOVIE / TV SOUNDSTAGE COMPLEX NEAR RADFORD AVE
  //    (North side behind Ventura storefronts at d = +84 .. +160, lat = -58 .. -108)
  // --------------------------------------------------------------------------
  const stageFrames = [
    { dist: 98, lat: -66, w: 26, h: 15.5, d: 34 },
    { dist: 138, lat: -66, w: 26, h: 15.5, d: 34 },
    { dist: 118, lat: -102, w: 30, h: 16.5, d: 38 }
  ];
  for (const stg of stageFrames) {
    const f = frameAtDist(stg.dist);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    const wx = f.pos.x + f.right.x * stg.lat;
    const wz = f.pos.z + f.right.z * stg.lat;
    const minY = sampleMinSurfaceY(wx, wz, 22);
    const baseY = Math.max(f.pos.y, sampleSurfaceY(wx, wz));
    const foundH = Math.max(3.5, baseY - minY + 3.5);
    scQuat.setFromAxisAngle(UP, hdg);
    scMat4.compose(new THREE.Vector3(wx, baseY, wz), scQuat, scScale);

    const sFound = new THREE.BoxGeometry(stg.w + 1.0, foundH, stg.d + 1.0);
    sFound.translate(0, -foundH * 0.5 + 0.1, 0);
    sFound.applyMatrix4(scMat4);
    concreteParts.push(sFound);

    const sBody = tintGeoVertexColors(THREE, new THREE.BoxGeometry(stg.w, stg.h, stg.d), '#d6d0c4');
    sBody.translate(0, stg.h * 0.5, 0);
    sBody.applyMatrix4(scMat4);
    stuccoShadowParts.push(sBody);

    // Classic Hollywood barrel-vaulted soundstage roof (horizontal half-cylinder!)
    const vault = new THREE.CylinderGeometry(stg.w * 0.48, stg.w * 0.48, stg.d + 0.8, 12, 1, false, 0, Math.PI);
    vault.rotateZ(Math.PI * 0.5);
    vault.rotateY(Math.PI * 0.5);
    vault.scale(1, 0.36, 1);
    vault.translate(0, stg.h, 0);
    vault.applyMatrix4(scMat4);
    signalSteelParts.push(vault);
  }
  // Iconic Studio Lot Water Tower Silhouette next to Radford Soundstages (d = +158, lat = -64)!
  {
    const f = frameAtDist(158);
    const wx = f.pos.x + f.right.x * -64;
    const wz = f.pos.z + f.right.z * -64;
    const baseY = sampleMinSurfaceY(wx, wz, 5.0);
    scQuat.identity();
    scMat4.compose(new THREE.Vector3(wx, baseY, wz), scQuat, scScale);

    for (const [lx, lz] of [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]]) {
      const leg = new THREE.CylinderGeometry(0.18, 0.24, 22, 6);
      leg.translate(lx, 9.8, lz);
      leg.applyMatrix4(scMat4);
      signalSteelParts.push(leg);
    }
    const tank = tintGeoVertexColors(THREE, new THREE.CylinderGeometry(4.2, 4.2, 6.2, 14), '#dcd6c8');
    tank.translate(0, 23.2, 0);
    tank.applyMatrix4(scMat4);
    stuccoNoShadowParts.push(tank);

    const coneCap = new THREE.ConeGeometry(4.5, 2.8, 14);
    coneCap.translate(0, 27.6, 0);
    coneCap.applyMatrix4(scMat4);
    signalSteelParts.push(coneCap);
  }

  // --------------------------------------------------------------------------
  // 6. SAN FERNANDO VALLEY URBAN FLANKING NEIGHBORHOOD BLOCKS (d = -115 .. +336)
  //    Receding 2-to-3 story LA apartments, mid-century courtyards & valley grid blocks
  //    behind Ventura Blvd so Studio City feels like a REAL Los Angeles city!
  // --------------------------------------------------------------------------
  const valleyRand = mulberry32(81801);
  for (let d = -112; d <= 330; d += 26) {
    if (nearIntersectionDist(d, 10.0)) continue;
    const f = frameAtDist(d);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);

    for (const side of [-1, 1]) {
      for (let tier = 0; tier < 2; tier++) {
        // Leave space for the Radford Soundstages on North side (d in [78..166])
        if (side < 0 && d > 76 && d < 168) continue;

        const lat = side * (56 + tier * 34 + (valleyRand() - 0.5) * 8);
        const wx = f.pos.x + f.right.x * lat;
        const wz = f.pos.z + f.right.z * lat;
        const bw = 14 + valleyRand() * 10;
        const bd = 15 + valleyRand() * 8;
        const bh = tier === 0 ? 7.5 + valleyRand() * 5.2 : 5.2 + valleyRand() * 4.4;
        const radius = Math.hypot(bw, bd) * 0.52;
        const minY = sampleMinSurfaceY(wx, wz, radius);
        const topBaseY = Math.max(f.pos.y, sampleSurfaceY(wx, wz));
        const foundH = Math.max(4.5, topBaseY - minY + 4.5);

        scQuat.setFromAxisAngle(UP, hdg + (valleyRand() - 0.5) * 0.08);
        scMat4.compose(new THREE.Vector3(wx, topBaseY, wz), scQuat, scScale);

        const vFound = new THREE.BoxGeometry(bw + 0.8, foundH, bd + 0.8);
        vFound.translate(0, -foundH * 0.5 + 0.15, 0);
        vFound.applyMatrix4(scMat4);
        concreteParts.push(vFound);

        const wallHex = stuccoHexes[Math.floor(valleyRand() * stuccoHexes.length)];
        const vBody = tintGeoVertexColors(THREE, new THREE.BoxGeometry(bw, bh, bd), wallHex);
        vBody.translate(0, bh * 0.5, 0);
        vBody.applyMatrix4(scMat4);
        stuccoNoShadowParts.push(vBody);

        // Clean window strip band on upper floor
        const wStrip = new THREE.BoxGeometry(bw + 0.18, bh * 0.28, bd * 0.78);
        wStrip.translate(0, bh * 0.62, 0);
        wStrip.applyMatrix4(scMat4);
        glassParts.push(wStrip);

        if (valleyRand() > 0.45) {
          const rTile = new THREE.CylinderGeometry(bw * 0.2, Math.max(bw, bd) * 0.68, 2.0, 4);
          rTile.rotateY(Math.PI * 0.25);
          rTile.translate(0, bh + 1.0, 0);
          rTile.applyMatrix4(scMat4);
          tileRoofParts.push(rTile);
        } else {
          const coping = new THREE.BoxGeometry(bw + 0.5, 0.35, bd + 0.5);
          coping.translate(0, bh + 0.18, 0);
          coping.applyMatrix4(scMat4);
          concreteParts.push(coping);
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 7. CURB-PARKED SOCAL CARS IN PARALLEL BAYS (s = ±13.6, clear of ±12.0m road!)
  //    All 18 painted bodies vertex-colored into 1 draw call!
  // --------------------------------------------------------------------------
  const parkedPalette = ['#cfd4da', '#253548', '#8c2d2e', '#ddd9cf', '#2b3036', '#b8c1ca', '#395246', '#28394e'];
  const parkedDists = [-112, -88, -68, -32, -10, 4, 42, 66, 114, 142, 188, 218, 264, 290, 326];
  const carPaintParts = [];
  let carIdx = 0;

  for (const pd of parkedDists) {
    if (nearIntersectionDist(pd, 11.0)) continue;
    for (const side of [-1, 1]) {
      if ((carIdx + (side > 0 ? 1 : 0)) % 3 === 2) {
        carIdx++;
        continue;
      }
      const f = frameAtDist(pd + (side > 0 ? 3.5 : -2.5));
      const hdg = Math.atan2(f.tangent.x, f.tangent.z) + (side < 0 ? Math.PI : 0);
      const carPos = f.pos.clone().addScaledVector(f.right, side * (halfRoad + 1.85));
      carPos.y += 0.02;

      const type = carIdx % 5 === 0 ? 'van' : carIdx % 2 === 0 ? 'suv' : 'sedan';
      const len = type === 'van' ? 5.15 : type === 'suv' ? 4.65 : 4.55;
      const wid = type === 'van' ? 1.94 : 1.88;
      const bodyH = type === 'van' ? 1.55 : type === 'suv' ? 0.88 : 0.74;
      const cabH = type === 'van' ? 0.72 : type === 'suv' ? 0.68 : 0.56;
      const cabLen = type === 'van' ? 4.2 : type === 'suv' ? 2.65 : 2.15;
      const cabZ = type === 'van' ? -0.22 : type === 'suv' ? -0.35 : -0.18;
      const pHex = parkedPalette[carIdx % parkedPalette.length];
      carIdx++;

      scQuat.setFromAxisAngle(UP, hdg);
      scMat4.compose(carPos, scQuat, scScale);

      const lower = tintGeoVertexColors(THREE, new THREE.BoxGeometry(wid, bodyH, len), pHex);
      lower.translate(0, 0.34 + bodyH * 0.5, 0);
      lower.applyMatrix4(scMat4);
      carPaintParts.push(lower);

      const upper = tintGeoVertexColors(THREE, new THREE.BoxGeometry(wid * 0.86, cabH, cabLen), pHex);
      upper.translate(0, 0.34 + bodyH + cabH * 0.46, cabZ);
      upper.applyMatrix4(scMat4);
      carPaintParts.push(upper);

      const gWrap = new THREE.BoxGeometry(wid * 0.88, cabH * 0.74, cabLen * 0.94);
      gWrap.translate(0, 0.34 + bodyH + cabH * 0.45, cabZ);
      gWrap.applyMatrix4(scMat4);
      glassParts.push(gWrap);

      for (const bz of [len * 0.5 + 0.04, -len * 0.5 - 0.04]) {
        const bump = new THREE.BoxGeometry(wid * 0.96, 0.26, 0.18);
        bump.translate(0, 0.38, bz);
        bump.applyMatrix4(scMat4);
        bronzeParts.push(bump);
      }

      const wb = len * 0.31;
      for (const wx of [-wid * 0.47, wid * 0.47]) {
        for (const wz of [-wb, wb]) {
          const tire = tintGeoVertexColors(THREE, new THREE.CylinderGeometry(0.35, 0.35, 0.24, 10), '#1c1e22');
          tire.rotateZ(Math.PI * 0.5);
          tire.translate(wx, 0.35, wz);
          tire.applyMatrix4(scMat4);
          detailParts.push(tire);
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 8. TERRACED HOLLYWOOD HILLS & VERDUGO HILLSIDE VILLAS (DEEP -6.5m RETAINING WALLS!)
  //    Placed using exact barycentric sampleMinSurfaceY so ZERO villa corners ever float!
  // --------------------------------------------------------------------------
  const hillRand = mulberry32(81899);
  const villaRecords = [];

  // South hillside (Santa Monica Mountains / Studio City Hills, lat in +132..+222)
  for (let i = 0; i < 18; i++) {
    const mile = lerp(0.15, 6.2, i / 17) + (hillRand() - 0.5) * 0.20;
    const lat = 132 + (i % 3) * 32 + hillRand() * 24;
    villaRecords.push({ mile: Math.max(0.05, mile), lat, spanish: i % 2 === 0 });
  }
  // North hillside (Verdugo / Hollywood North ridge, lat in -138..-212)
  for (let i = 0; i < 8; i++) {
    const mile = lerp(0.4, 5.8, i / 7);
    const lat = -(138 + (i % 2) * 34 + hillRand() * 22);
    villaRecords.push({ mile, lat, spanish: i % 3 !== 0 });
  }

  for (const v of villaRecords) {
    const f = getPointAtMile(v.mile);
    const wx = f.pos.x + f.right.x * v.lat;
    const wz = f.pos.z + f.right.z * v.lat;
    const vw = 10.5 + hillRand() * 5.5;
    const vh = v.spanish ? 5.4 + hillRand() * 2.2 : 4.2 + hillRand() * 2.0;
    const vd = 8.5 + hillRand() * 4.5;
    const yaw = Math.atan2(f.tangent.x, f.tangent.z) + (hillRand() - 0.5) * 0.45;
    const radius = Math.hypot(vw, vd) * 0.55;

    const centerY = sampleSurfaceY(wx, wz);
    const minCornerY = sampleMinSurfaceY(wx, wz, radius);
    // Retaining wall extends strictly >= 6.5m deeper than the LOWEST terrain corner under the villa!
    const retainingBottom = Math.min(minCornerY - 6.5, centerY - 7.0);
    const retainingTop = centerY + 0.35;
    const retainingH = retainingTop - retainingBottom;

    scQuat.setFromAxisAngle(UP, yaw);
    scMat4.compose(new THREE.Vector3(wx, centerY, wz), scQuat, scScale);

    const found = new THREE.BoxGeometry(vw + 1.4, retainingH, vd + 1.4);
    found.translate(0, (retainingTop + retainingBottom) * 0.5 - centerY, 0);
    found.applyMatrix4(scMat4);
    concreteParts.push(found);

    const body = tintGeoVertexColors(THREE, new THREE.BoxGeometry(vw, vh, vd), stuccoHexes[v.spanish ? 0 : 4]);
    body.translate(0, vh * 0.5 + 0.25, 0);
    body.applyMatrix4(scMat4);
    stuccoNoShadowParts.push(body);

    const winBand = new THREE.BoxGeometry(vw + 0.16, vh * 0.36, vd * 0.72);
    winBand.translate(0, vh * 0.56 + 0.25, 0);
    winBand.applyMatrix4(scMat4);
    interiorGlowParts.push(winBand);

    if (v.spanish) {
      const hip = new THREE.CylinderGeometry(vw * 0.22, Math.max(vw, vd) * 0.72, 2.2, 4);
      hip.rotateY(Math.PI * 0.25);
      hip.translate(0, vh + 1.35, 0);
      hip.applyMatrix4(scMat4);
      tileRoofParts.push(hip);
    } else {
      const flatRoof = tintGeoVertexColors(THREE, new THREE.BoxGeometry(vw + 2.4, 0.45, vd + 2.2), '#4a2e1d');
      flatRoof.translate(0, vh + 0.46, 0);
      flatRoof.applyMatrix4(scMat4);
      timberParts.push(flatRoof);
    }

    // Track for automated 0-floating-object audit!
    if (ctx.auditRecords) {
      ctx.auditRecords.villas.push({ x: wx, z: wz, r: radius, bottomY: retainingBottom });
    }
  }

  // --- Assemble Studio City Lean Material-Batched Meshes (~18 meshes total, ONLY 2 shadow casters!) ---
  const addBatch = (geos, mat, name, castShadow = false, receiveShadow = true) => {
    if (!geos || geos.length === 0) return;
    const mesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, geos)), mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    studioCityGroup.add(mesh);
  };

  addBatch(apronParts, parkingApronMat, 'StudioCity_ApronsAndCrossStreets', false, true);
  addBatch(concreteParts, curbConcreteMat, 'StudioCity_SidewalksCurbsRetaining', false, true);
  addBatch(stuccoShadowParts, stuccoVcMat, 'StudioCity_StorefrontStucco', true, true);
  addBatch(stuccoNoShadowParts, stuccoVcMat, 'StudioCity_ValleyNeighborhoodStucco', false, true);
  addBatch(tileRoofParts, terracottaTileMat, 'StudioCity_TerracottaRoofs', true, true);
  addBatch(brickParts, brickMat, 'StudioCity_BrickTrimPlanters', false, true);
  addBatch(timberParts, timberVcMat, 'StudioCity_TimberDetails', false, true);
  addBatch([...bronzeParts, ...signalHoodParts], bronzeMat, 'StudioCity_BronzeMullionsLampsHousings', false, false);
  addBatch(signalSteelParts, galvSteelMat, 'StudioCity_SignalArmsAndSoundstageRoofs', false, true);
  addBatch(glassParts, glassMat, 'StudioCity_GlassFacades', false, false);
  addBatch(interiorGlowParts, interiorGlowMat, 'StudioCity_WarmInteriors', false, false);
  addBatch(awningParts, awningVcMat, 'StudioCity_StripedAwnings', false, true);
  addBatch(carPaintParts, carPaintVcMat, 'StudioCity_ParkedCarBodies', false, true);
  addBatch([...detailParts, ...umbrellaParts], matteDetailVcMat, 'StudioCity_UmbrellasTiresMetroTrim', false, true);
  addBatch(signalLightParts, emissiveAccentVcMat, 'StudioCity_SignalLensesAndGlobes', false, false);
  addBatch(signalBladeParts, bladeAtlasMat, 'StudioCity_GreenStreetBlades', false, false);

  const crosswalkMat = new THREE.MeshStandardMaterial({
    color: '#f2efe7',
    roughness: 0.64,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  addBatch(paintLineParts, crosswalkMat, 'StudioCity_ZebraCrosswalks', false, true);

  for (let ai = 0; ai < fasciaAtlasCount; ai++) {
    addBatch(fasciaGeos[ai], fasciaMats[ai], `StudioCity_FasciaSigns_${ai}`, false, false);
  }

  return studioCityGroup;
}

// ============================================================================
// REAL 4–6 LANE CALIFORNIA FREEWAY INFRASTRUCTURE & BURBANK/GLENDALE/PASADENA/SGV
// URBAN SKYLINE CORRIDOR (Mi 6.5 – 94.0 + Phoenix Approach Mi 376.0 – 391.5)
//   - Concrete Jersey K-Rail center median barrier
//   - Curved dual-arm Caltrans overhead freeway streetlights
//   - Caltrans fluted concrete soundwalls
//   - 4 Concrete freeway overpass bridges (Burbank, Glendale, Arcadia, Redlands)
//   - Burbank / Glendale / Pasadena / San Gabriel Valley / Ontario urban office towers & warehouses!
// ============================================================================

function buildLAFreewayAndUrbanCorridor(THREE, ctx) {
  const {
    halfRoad,
    getPointAtMile,
    getHalfRoadAtMile,
    sampleSurfaceY,
    sampleMinSurfaceY,
    flatPads,
    getTFromMile,
    pbr,
    emissiveMats,
    UP
  } = ctx;

  const fwGroup = new THREE.Group();
  fwGroup.name = 'CaliforniaFreewayAndUrbanCorridor';

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3(1, 1, 1);

  const concreteMat = pbr.getMat('concreteCurb', { color: '#c4bfb5', repeat: [2, 14], roughness: 0.86 });
  const steelMat = pbr.getMat('brushedSteel', { color: '#9ea7af', roughness: 0.36, metalness: 0.78 });
  const glassMat = pbr.getMat('clearcoatGlass', { color: '#314f64', opacity: 0.56, transparent: true });
  const urbanWallMat = pbr.getMat('stuccoStudioCity', { color: '#ffffff', repeat: [3, 3], roughness: 0.86 });
  urbanWallMat.vertexColors = true;
  const darkRoofMat = pbr.getMat('brushedSteel', { color: '#393e44', roughness: 0.62, metalness: 0.36 });

  const ledLumMat = new THREE.MeshStandardMaterial({
    color: '#fff4da',
    emissive: new THREE.Color('#ffd082'),
    emissiveIntensity: 0.65,
    roughness: 0.20
  });
  emissiveMats.push({ mat: ledLumMat, day: 0.16, night: 2.35 });

  const soundwallTex = createSoundwallTexture(THREE);
  const swPbr = pbr.getTexBundle('concreteCurb');
  const soundwallMat = new THREE.MeshStandardMaterial({
    map: soundwallTex,
    normalMap: swPbr?.normalMap || null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: swPbr?.roughnessMap || null,
    roughness: 0.88
  });

  const concreteParts = [];
  const soundwallParts = [];
  const lightSteelParts = [];
  const lightBulbParts = [];
  const urbanWallParts = [];
  const urbanGlassParts = [];
  const urbanRoofParts = [];

  // 1. CONCRETE JERSEY K-RAIL CENTER MEDIAN BARRIER (LA/IE Freeways Mi 6.8–94.0 + Phoenix I-10 Mi 378.0–390.5)
  const kRailRuns = [
    { m0: 6.75, m1: 94.0, step: 1.35 },
    { m0: 378.0, m1: 390.5, step: 1.25 }
  ];
  for (const run of kRailRuns) {
    const segs = Math.max(8, Math.round((run.m1 - run.m0) / run.step));
    for (let i = 0; i < segs; i++) {
      const fA = getPointAtMile(lerp(run.m0, run.m1, i / segs));
      const fB = getPointAtMile(lerp(run.m0, run.m1, (i + 1) / segs));
      const mid = fA.pos.clone().add(fB.pos).multiplyScalar(0.5);
      const segLen = fA.pos.distanceTo(fB.pos);
      const hdg = Math.atan2(fB.pos.x - fA.pos.x, fB.pos.z - fA.pos.z);
      q.setFromAxisAngle(UP, hdg);
      m4.compose(mid, q, sc);

      // Authentic stepped Jersey K-rail profile (flared lower base + narrow upper stem)
      const baseK = new THREE.BoxGeometry(0.68, 0.42, segLen + 0.16);
      baseK.translate(0, 0.12, 0);
      baseK.applyMatrix4(m4);
      concreteParts.push(baseK);

      const topK = new THREE.BoxGeometry(0.28, 0.72, segLen + 0.16);
      topK.translate(0, 0.66, 0);
      topK.applyMatrix4(m4);
      concreteParts.push(topK);
    }
  }

  // 2. CURVED DUAL-ARM CALTRANS OVERHEAD FREEWAY STREETLIGHTS (Center Median Mast Poles!)
  const lightMiles = [];
  for (let m = 7.4; m <= 84.0; m += 3.6) lightMiles.push(m);
  for (let m = 378.5; m <= 390.0; m += 3.2) lightMiles.push(m);

  for (const lm of lightMiles) {
    // Skip right on top of overpass bridges or gantries
    if (
      Math.abs(lm - 15.5) < 1.4 ||
      Math.abs(lm - 28.0) < 1.4 ||
      Math.abs(lm - 51.0) < 1.4 ||
      Math.abs(lm - 82.0) < 1.4 ||
      Math.abs(lm - 18.0) < 1.0 ||
      Math.abs(lm - 42.0) < 1.0 ||
      Math.abs(lm - 68.0) < 1.0 ||
      Math.abs(lm - 382.0) < 1.0
    ) {
      continue;
    }
    const f = getPointAtMile(lm);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    q.setFromAxisAngle(UP, hdg);
    m4.compose(f.pos, q, sc);

    // Tapered galvanized center median pole seated inside Jersey K-rail
    const pole = new THREE.CylinderGeometry(0.11, 0.19, 10.6, 7);
    pole.translate(0, 5.25, 0);
    pole.applyMatrix4(m4);
    lightSteelParts.push(pole);

    // Dual arched Caltrans davit arms reaching over both Eastbound & Westbound lanes
    for (const side of [-1, 1]) {
      const arm1 = new THREE.CylinderGeometry(0.065, 0.095, 2.5, 6);
      arm1.rotateZ(side * -1.05);
      arm1.translate(side * 1.05, 10.85, 0);
      arm1.applyMatrix4(m4);
      lightSteelParts.push(arm1);

      const arm2 = new THREE.CylinderGeometry(0.055, 0.065, 2.1, 6);
      arm2.rotateZ(side * -1.48);
      arm2.translate(side * 2.95, 11.42, 0);
      arm2.applyMatrix4(m4);
      lightSteelParts.push(arm2);

      const head = new THREE.BoxGeometry(0.95, 0.16, 0.36);
      head.translate(side * 4.15, 11.46, 0);
      head.applyMatrix4(m4);
      lightSteelParts.push(head);

      const bulb = new THREE.BoxGeometry(0.78, 0.08, 0.28);
      bulb.translate(side * 4.15, 11.35, 0);
      bulb.applyMatrix4(m4);
      lightBulbParts.push(bulb);
    }
  }

  // 3. CALTRANS FLUTED CONCRETE SOUNDWALLS (Burbank / Glendale / Pasadena / SGV — clear of Costco #677!)
  const soundwallRuns = [
    { m0: 6.7, m1: 11.2, sides: [-1] },     // North side past Studio City (keeps Right Exit 146B 100% open!)
    { m0: 11.4, m1: 66.0, sides: [-1, 1] }  // Both sides along SR-134 / I-210 / I-10 urban LA corridor!
  ];
  for (const run of soundwallRuns) {
    const segs = Math.max(8, Math.round((run.m1 - run.m0) * 0.9));
    for (let i = 0; i < segs; i++) {
      const fA = getPointAtMile(lerp(run.m0, run.m1, i / segs));
      const fB = getPointAtMile(lerp(run.m0, run.m1, (i + 1) / segs));
      const mid = fA.pos.clone().add(fB.pos).multiplyScalar(0.5);
      const segLen = fA.pos.distanceTo(fB.pos);
      const hdg = Math.atan2(fB.pos.x - fA.pos.x, fB.pos.z - fA.pos.z);
      q.setFromAxisAngle(UP, hdg);
      m4.compose(mid, q, sc);

      for (const side of run.sides) {
        const wallG = new THREE.BoxGeometry(0.46, 4.4, segLen + 0.18);
        wallG.translate(-side * (halfRoad + 3.4), 1.45, 0);
        wallG.applyMatrix4(m4);
        soundwallParts.push(wallG);
      }
    }
  }

  // 4. 4 REALISTIC CALTRANS CONCRETE FREEWAY OVERPASS BRIDGES (Burbank, Glendale, Arcadia, Redlands!)
  const overpassMiles = [15.5, 28.0, 51.0, 82.0];
  for (const om of overpassMiles) {
    const f = getPointAtMile(om);
    const localHalf = getHalfRoadAtMile(om);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);
    q.setFromAxisAngle(UP, hdg);
    m4.compose(f.pos, q, sc);

    const spanW = localHalf * 2 + 22;
    const deckY = 8.4;
    // Box-girder concrete bridge span crossing ABOVE all 6 lanes (clearance = 7.6m!)
    const deck = new THREE.BoxGeometry(spanW, 1.55, 11.5);
    deck.translate(0, deckY, 0);
    deck.applyMatrix4(m4);
    concreteParts.push(deck);

    // Side concrete parapet guardrails on top of overpass
    for (const pz of [-5.5, 5.5]) {
      const para = new THREE.BoxGeometry(spanW, 1.05, 0.42);
      para.translate(0, deckY + 1.25, pz);
      para.applyMatrix4(m4);
      concreteParts.push(para);
    }

    // Center median pier column (safely inside K-rail median!) + massive side sloped abutments
    for (const pz of [-3.4, 3.4]) {
      const midPier = new THREE.CylinderGeometry(0.55, 0.65, deckY + 1.0, 8);
      midPier.translate(0, (deckY - 1.0) * 0.5, pz);
      midPier.applyMatrix4(m4);
      concreteParts.push(midPier);
    }
    for (const side of [-1, 1]) {
      const abut = new THREE.BoxGeometry(10.5, deckY + 5.5, 12.2);
      abut.translate(side * (localHalf + 9.2), (deckY - 5.5) * 0.5, 0);
      abut.applyMatrix4(m4);
      concreteParts.push(abut);
    }
  }

  // 5. BURBANK / GLENDALE / PASADENA / SAN GABRIEL VALLEY / ONTARIO URBAN SKYLINE & INDUSTRIAL CORRIDOR!
  //    Replaces empty green rolling hills along Mi 9.0–62.5 (terminating cleanly before Mi 63 steep San Gorgonio foothills!).
  const uRand = mulberry32(210134);
  const urbanPalette = ['#c8c3ba', '#b7b3ac', '#d1c7b8', '#a8adb2', '#c2b09c', '#9da4aa', '#b8947e'];

  function overlapsFlatPad(uVal, sideSign, latAbs) {
    for (const p of flatPads) {
      const sideMatch = p.side === 0 || (p.side > 0 ? sideSign > 0 : sideSign < 0);
      if (sideMatch && latAbs < p.maxS + 14 && Math.abs(uVal - p.t) < p.halfT * 1.55) return true;
    }
    return false;
  }

  for (let m = 9.0; m <= 62.5; m += 2.35) {
    const uVal = getTFromMile(m);
    const f = getPointAtMile(m);
    const hdg = Math.atan2(f.tangent.x, f.tangent.z);

    // District profile by mile:
    //   Mi 9–14: Burbank media studios & commercial offices
    //   Mi 14–26: Glendale downtown mid-rise glass & concrete towers (6–13 stories!)
    //   Mi 26–42: Pasadena / Arcadia commercial & residential mid-rises
    //   Mi 42–62.5: Rancho Cucamonga / Ontario tilt-up logistics warehouses & industrial parks (stops before Mi 63 foothills!)
    const isGlendaleSkyline = m >= 14.0 && m <= 26.5;
    const isPasadena = m > 26.5 && m <= 42.0;
    const isOntarioIndustrial = m > 42.0 && m < 63.0;

    for (const side of [-1, 1]) {
      const tiers = isGlendaleSkyline || isPasadena ? 2 : 1;
      for (let tier = 0; tier < tiers; tier++) {
        const latAbs = 32 + tier * 36 + uRand() * 24;
        if (overlapsFlatPad(uVal, side, latAbs)) continue;

        const lat = side * latAbs;
        const wx = f.pos.x + f.right.x * lat;
        const wz = f.pos.z + f.right.z * lat;

        let bw, bd, bh;
        if (isGlendaleSkyline && tier === 0 && uRand() > 0.28) {
          // Iconic Glendale Brand Blvd / SR-134 glass & travertine mid-rise office towers!
          bw = 16 + uRand() * 12;
          bd = 18 + uRand() * 12;
          bh = 24 + uRand() * 28;
        } else if (isPasadena) {
          bw = 16 + uRand() * 14;
          bd = 18 + uRand() * 12;
          bh = 12 + uRand() * 16;
        } else if (isOntarioIndustrial) {
          // Authentic Inland Empire massive low-slung tilt-up concrete logistics warehouses!
          bw = 26 + uRand() * 18;
          bd = 22 + uRand() * 16;
          bh = 8.5 + uRand() * 5.0;
        } else {
          // Burbank studio/commercial blocks
          bw = 18 + uRand() * 14;
          bd = 18 + uRand() * 12;
          bh = 10 + uRand() * 14;
        }

        const yaw = hdg + (uRand() - 0.5) * 0.14;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const hx = bw * 0.5 + 0.6;
        const hz = bd * 0.5 + 0.6;
        const radius = Math.hypot(hx, hz);
        const centerY = sampleSurfaceY(wx, wz);
        let minY = Math.min(centerY, sampleMinSurfaceY(wx, wz, radius));
        // Sample exact rotated 4 corners + 4 edge midpoints so NO warehouse or tower corner ever floats on a slope!
        for (const lx of [-hx, 0, hx]) {
          for (const lz of [-hz, 0, hz]) {
            if (lx === 0 && lz === 0) continue;
            const cx = wx + lx * cosY + lz * sinY;
            const cz = wz - lx * sinY + lz * cosY;
            const cy = sampleSurfaceY(cx, cz);
            if (cy < minY) minY = cy;
          }
        }
        const foundH = Math.max(12.0, centerY - minY + 12.0);

        q.setFromAxisAngle(UP, yaw);
        m4.compose(new THREE.Vector3(wx, centerY, wz), q, sc);

        // Deep concrete foundation extending >= 12.0m below rotated 4-corner minY (ZERO floating corners!)
        const fnd = new THREE.BoxGeometry(bw + 0.8, foundH, bd + 0.8);
        fnd.translate(0, -foundH * 0.5 + 0.15, 0);
        fnd.applyMatrix4(m4);
        concreteParts.push(fnd);

        const wallHex = urbanPalette[Math.floor(uRand() * urbanPalette.length)];
        const body = tintGeoVertexColors(THREE, new THREE.BoxGeometry(bw, bh, bd), wallHex);
        body.translate(0, bh * 0.5, 0);
        body.applyMatrix4(m4);
        urbanWallParts.push(body);

        // Horizontal reflective architectural curtain-wall window bands on towers/offices
        const floorCount = isOntarioIndustrial ? 1 : Math.min(6, Math.max(2, Math.floor(bh / 5.5)));
        for (let fl = 0; fl < floorCount; fl++) {
          const wy = isOntarioIndustrial ? bh * 0.68 : lerp(3.8, bh - 2.4, fl / Math.max(1, floorCount - 1));
          const bandH = isOntarioIndustrial ? 1.8 : 2.1;
          const gBand = new THREE.BoxGeometry(bw + 0.22, bandH, bd * 0.86);
          gBand.translate(0, wy, 0);
          gBand.applyMatrix4(m4);
          urbanGlassParts.push(gBand);
        }

        // Rooftop HVAC penthouse / mechanical parapet (tinted directly into urban wall batch -> 0 extra draw calls!)
        const mech = tintGeoVertexColors(THREE, new THREE.BoxGeometry(bw * 0.45, 2.2, bd * 0.45), '#464a50');
        mech.translate(0, bh + 1.1, 0);
        mech.applyMatrix4(m4);
        urbanWallParts.push(mech);
      }
    }
  }

  const addFwBatch = (geos, mat, name, castShadow = false, receiveShadow = true) => {
    if (!geos || geos.length === 0) return;
    const mesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, geos)), mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    fwGroup.add(mesh);
  };

  addFwBatch(concreteParts, concreteMat, 'LAFreeway_KRailOverpassesAndPlinths', false, true);
  addFwBatch(soundwallParts, soundwallMat, 'LAFreeway_CaltransSoundwalls', false, true);
  addFwBatch(lightSteelParts, steelMat, 'LAFreeway_DualArmStreetlightPoles', false, false);
  addFwBatch(lightBulbParts, ledLumMat, 'LAFreeway_DualArmStreetlightLEDs', false, false);
  addFwBatch(urbanWallParts, urbanWallMat, 'LAUrbanCorridor_SkylineAndIndustrial', true, true);
  addFwBatch(urbanGlassParts, glassMat, 'LAUrbanCorridor_OfficeCurtainGlass', false, false);

  return fwGroup;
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
  // 1. CONTINUOUS 406.2-MILE HIGHWAY SPLINE (~5200 world units)
  //    Expanded 3x Studio City Ventura Blvd (-360..0) -> Level Burbank Costco #677 ->
  //    6-Lane LA/IE Freeways -> San Gorgonio -> Coachella -> Colorado River ->
  //    Quartzsite -> Scenic US-60 Wickenburg -> Exact phoenixHubOrigin (4720, 14.0, -90)!
  // --------------------------------------------------------------------------
  const controlPts = [
    new THREE.Vector3(-360, 7.0, 0),       // Studio City Launch (Mi 0 — Ventura Blvd & Laurel Canyon)
    new THREE.Vector3(-180, 7.0, 0),       // Mid Studio City Ventura Blvd (Radford / Whitsett)
    new THREE.Vector3(-20, 7.0, 0),        // East Studio City (Vineland Ave -> US-101 / SR-134 On-Ramp, Mi 6.5)
    new THREE.Vector3(100, 7.0, 2),        // Burbank / I-5 Exit 146B Costco #677 level zone (Mi 7.5)
    new THREE.Vector3(215, 7.0, 8),        // Burbank exit ramp level runout (Mi 12.0)
    new THREE.Vector3(355, 8.8, 24),       // Glendale / Pasadena SR-134 -> I-210 E
    new THREE.Vector3(510, 11.2, 48),      // San Gabriel Valley
    new THREE.Vector3(680, 14.5, 74),      // Rancho Cucamonga / Ontario / Inland Empire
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
  spline.arcLengthDivisions = 1024;

  function getTFromMile(mile) {
    return mapMileToT(mile);
  }

  function getMileFromT(t) {
    return mapTToMile(t);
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
  const halfRoad = ROAD_WIDTH * 0.5; // 12.0m (24m wide Ventura Blvd & 6-lane California Freeways!)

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
  const lutSplineCount = 720;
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
      mile: getMileFromT(u)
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
    const iStart = Math.max(0, lo - 34);
    const iEnd = Math.min(lutPts.length - 2, lo + 34);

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
    { t: getTFromMile(7.5), halfT: 0.017, side: 1, maxS: 92 },     // Costco #677 Burbank + Exit 146B ramps
    { t: getTFromMile(106.0), halfT: 0.007, side: 1, maxS: 50 },   // Whitewater Rest Area CLOSED spur
    { t: getTFromMile(128.8), halfT: 0.017, side: 1, maxS: 92 },   // Costco #441 Palm Desert + Exit 131 ramps
    { t: getTFromMile(142.9), halfT: 0.017, side: 1, maxS: 92 },   // Love's #207 Coachella + Exit 146 ramps
    { t: getTFromMile(158.0), halfT: 0.007, side: 1, maxS: 50 },   // Box Canyon Rd CLOSED spur
    { t: getTFromMile(257.2), halfT: 0.018, side: 1, maxS: 92 },   // Love's #286 Quartzsite + Exit 17 ramps
    { t: getTFromMile(257.2), halfT: 0.018, side: -1, maxS: 92 },  // Pilot #328 [E15] across Exit 17
    { t: getTFromMile(271.5), halfT: 0.012, side: 1, maxS: 58 },   // Exit 31 Brenda I-10 Escape Hatch fork
    { t: getTFromMile(352.2), halfT: 0.018, side: 0, maxS: 54 }    // Historic Wickenburg brick main street both sides
  ];

  // Oriented flat paved station pad + sweeping ramp lookup zones for exact getGroundY & getSurfaceType
  const drivableLotZones = [];

  function evaluateTerrainHeight(wx, wz, u, roadY, s) {
    const absS = Math.abs(s);
    const campusDist = getPhoenixCampusDist(wx, wz);
    const hubFlatten = 1 - smoothstep(8, 84, campusDist);

    const mile = getMileFromT(u);
    const localHalfRoad = getHalfRoadAtMile(mile);
    const corridorClear = localHalfRoad + 2.2;

    const riverDist = Math.abs(mile - 240.6);
    const riverChannel = 1 - smoothstep(1.2, 3.6, riverDist);
    const riverValley = 1 - smoothstep(3.0, 9.5, riverDist);

    // Carve Colorado River channel cleanly under bridge deck (water sits at y = 0.0)
    if (riverChannel > 0.001) {
      const riverBedY = -2.4 + Math.min(absS * 0.008, 1.5);
      const roadFloorY = roadY - 0.18;
      const baseUnder = lerp(roadFloorY, riverBedY, riverChannel);
      if (absS <= corridorClear + 1.5) {
        return Math.min(lerp(baseUnder, phoenixHubOrigin.y - 0.06, hubFlatten), roadY - 0.08);
      }
    }

    // Highway corridor clearance: mathematically GUARANTEES terrain NEVER pokes through the 24m asphalt!
    if (absS <= corridorClear) {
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

    // Keep Studio City Ventura Blvd & San Fernando Valley urban grid (Mi 0..6.8, |s| < 118) level,
    // plus broad flat LA / Burbank / Glendale / SGV / Ontario urban basin (Mi 6.8..68, |s| < 105)!
    if (mile < 7.8 && absS < 126) {
      const scLong = 1 - smoothstep(6.2, 7.8, mile);
      const scLat = 1 - smoothstep(106, 126, absS);
      padFlat = Math.max(padFlat, scLong * scLat * 0.96);
    }
    if (mile < 70.0 && absS < 112) {
      const laLong = 1 - smoothstep(60.0, 70.0, mile);
      const laLat = 1 - smoothstep(88, 112, absS);
      padFlat = Math.max(padFlat, laLong * laLat * 0.86);
    }

    // Smooth, C1-continuous, gently rolling off-road terrain (zero sudden vertical cliffs!)
    const shoulderBlend = smoothstep(corridorClear, 64, absS);
    const farRise = smoothstep(82, 295, absS);

    const n1 = fbm2D(wx * 0.005, wz * 0.005, 3);
    const n2 = ridgedNoise2D(wx * 0.01 + 13.7, wz * 0.01 - 9.2);
    let relief = 0;

    if (mile < 66) {
      // LA / San Fernando / San Gabriel Valley: broad flat urban floor flanked by Santa Monica & Verdugo/San Gabriel ridges
      const hillsideBoost = s < 0 ? 1.42 : 1.08;
      const ridgeRise = smoothstep(105, 265, absS);
      relief = (n1 * 14 + n2 * 44 * ridgeRise) * hillsideBoost;
    } else if (mile < 122) {
      // Inland Empire -> San Gorgonio Pass: rolling golden foothills rising to alpine pass walls
      relief = n1 * 24 + n2 * 52 * farRise;
    } else if (mile < 190) {
      // Palm Desert / Coachella Valley: broad flat basin with desert ridges beyond
      const southBoost = s > 0 ? 1.08 : 0.85;
      relief = (n1 * 15 + n2 * 34 * farRise) * southBoost;
    } else if (mile < 270) {
      // Mojave -> Colorado River valley -> Quartzsite alluvial desert
      relief = (n1 * 19 + n2 * 38 * farRise) * (1 - riverValley * 0.72);
    } else if (mile < 372) {
      // Scenic US-60 Sonoran Desert: C1-smooth terraced red-rock washes (ZERO step jumps!)
      const stepN = smoothTerrace(n1, 4.5);
      relief = lerp(n1, stepN, 0.36) * 23 + n2 * 46 * farRise;
    } else {
      // Phoenix Valley approach: broad open desert basin smoothly approaching plateau
      relief = (n1 * 12 + n2 * 22 * farRise) * (1 - smoothstep(374, 396, mile) * 0.72);
    }

    const swale = Math.sin(clamp((absS - corridorClear) / 8.0, 0, 1) * Math.PI) * -0.24 * (1 - padFlat);
    let h = roadY - 0.18 + swale + relief * shoulderBlend;

    if (riverChannel > 0.001) {
      h = lerp(h, -2.5, riverChannel);
    }

    h = lerp(h, roadY - 0.16, padFlat);
    h = lerp(h, phoenixHubOrigin.y - 0.06, hubFlatten);

    return h;
  }

  // --------------------------------------------------------------------------
  // PHOTOGRAPHIC BIOME VERTEX COLOR PALETTE — REAL MUTED SOCAL URBAN/CHAPARRAL
  // (ZERO cartoon Crayola neon green! Authentic olive-sage, golden dry grass & urban concrete!)
  // --------------------------------------------------------------------------
  const tmpColor = new THREE.Color();
  const cLaUrbanConcrete = new THREE.Color('#7a7871'); // realistic LA basin paved/urban concrete-earth tone
  const cLaChaparral = new THREE.Color('#5a5f48');     // muted dusty olive-sage SoCal chaparral
  const cLaChapDry = new THREE.Color('#8d8263');       // sun-dried golden Southern California foothill grass
  const cLaGranite = new THREE.Color('#7f7a70');       // exposed weathered San Gabriel / Santa Monica rock
  const cIeGolden = new THREE.Color('#9f8d68');        // Inland Empire sun-baked golden sage
  const cPassRock = new THREE.Color('#7d6f63');        // San Gorgonio weathered pass stone
  const cCoachella = new THREE.Color('#c3ab86');       // muted sun-bleached Coachella sand
  const cMojaveOchre = new THREE.Color('#b08459');     // natural Mojave alluvial desert earth
  const cRiverGreen = new THREE.Color('#4a6646');      // natural Colorado River tamarisk green
  const cSonoranEarth = new THREE.Color('#b06e48');    // Sonoran terracotta desert floor
  const cSonoranRed = new THREE.Color('#9a4f36');      // weathered AZ sandstone red-rock
  const cSonoranGold = new THREE.Color('#be8d5a');     // desert caliche gold
  const cPhoenixSand = new THREE.Color('#b99f7e');     // Salt River Valley sand
  const cShadowPlum = new THREE.Color('#644951');      // desert ridge shadow tone

  function evaluateTerrainColor(outColor, wx, wz, u, h, roadY, s) {
    const mile = getMileFromT(u);
    const absS = Math.abs(s);
    const n = fbm2D(wx * 0.014 + 3.1, wz * 0.014 - 5.4, 2);
    const n2 = fbm2D(wx * 0.035 - 1.7, wz * 0.035 + 2.3, 2);

    if (mile < 66) {
      // Authentic SoCal chaparral slopes (muted olive-sage + sun-dried golden foothill grass + granite)
      outColor.copy(cLaChaparral).lerp(cLaChapDry, clamp(n * 1.15, 0, 1));
      const rockRidge = smoothstep(14, 42, h - roadY);
      outColor.lerp(cLaGranite, rockRidge * 0.58);

      // Urban LA / Studio City / Burbank / Glendale / SGV paved valley basin tones near corridor
      const urbanValleyMask = (1 - smoothstep(76, 128, absS)) * (1 - smoothstep(54, 66, mile));
      outColor.lerp(cLaUrbanConcrete, urbanValleyMask * (0.64 + n2 * 0.16));

      const ieFade = smoothstep(50, 66, mile);
      outColor.lerp(cIeGolden, ieFade * 0.45);
    } else if (mile < 125) {
      const tGold = smoothstep(66, 90, mile);
      const tSand = smoothstep(98, 125, mile);
      outColor.copy(cLaChapDry).lerp(cIeGolden, tGold);
      outColor.lerp(cCoachella, tSand);
      if (h > roadY + 12) outColor.lerp(cPassRock, smoothstep(12, 46, h - roadY) * 0.74);
    } else if (mile < 232) {
      const t = smoothstep(125, 225, mile);
      outColor.copy(cCoachella).lerp(cMojaveOchre, t);
      outColor.lerp(cSonoranGold, n * 0.22);
    } else if (mile < 270) {
      const riverNear = 1 - smoothstep(1.5, 8.2, Math.abs(mile - 240.6));
      outColor.copy(cMojaveOchre).lerp(cSonoranEarth, smoothstep(240, 270, mile));
      if (riverNear > 0.01) {
        outColor.lerp(cRiverGreen, riverNear * smoothstep(-1.5, 5.5, h) * 0.72);
      }
    } else if (mile < 372) {
      outColor.copy(cSonoranEarth).lerp(cSonoranGold, smoothstep(0.35, 0.78, n) * 0.48);
      const ridgeFactor = smoothstep(8, 34, h - roadY);
      outColor.lerp(cSonoranRed, ridgeFactor * 0.76);
      if (h > roadY + 26) outColor.lerp(cShadowPlum, smoothstep(26, 60, h - roadY) * 0.40);
    } else {
      const t = smoothstep(372, 396, mile);
      outColor.copy(cSonoranEarth).lerp(cPhoenixSand, t);
    }

    const shoulderProx = 1 - smoothstep(12.5, 22.0, absS);
    if (shoulderProx > 0.01) {
      if (mile < 66) outColor.lerp(cLaUrbanConcrete, shoulderProx * 0.52);
      else if (mile >= 105) outColor.lerp(cCoachella, shoulderProx * 0.24);
    }

    return outColor;
  }

  // --------------------------------------------------------------------------
  // 2. ROAD-CONFORMING CONTINUOUS TERRAIN CORRIDOR MESH (1 Draw Call + Refined Grid!)
  // --------------------------------------------------------------------------
  const lateralOffsets = [
    -315, -245, -185, -140, -105, -78, -56, -38, -24, -16.0, -12.5,
    0,
    12.5, 16.0, 24, 38, 56, 78, 105, 140, 185, 245, 315
  ];
  const nLeadT = 14;
  const leadStepT = 12;
  const nLen = 440;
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
    roughness: 0.93,
    metalness: 0.02
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'DesertTerrainCorridor';
  group.add(terrainMesh);

  // Build exact barycentric terrain triangle sampler BEFORE placing ANY villa, rock, tree, saguaro, or sign!
  const sampleTerrainMeshY = createTerrainBarycentricSampler(terrainGeo, 40);

  // Biome-blended Horizon Basin Floor (muted SoCal chaparral -> desert sand east)
  const basinGeo = new THREE.PlaneGeometry(8400, 3800, 24, 4);
  basinGeo.rotateX(-Math.PI * 0.5);
  const bPos = basinGeo.getAttribute('position');
  const bCol = new Float32Array(bPos.count * 3);
  for (let i = 0; i < bPos.count; i++) {
    const wx = bPos.getX(i) + 2100;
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
  basinFloor.position.set(2100, -4.8, 0);
  basinFloor.receiveShadow = true;
  group.add(basinFloor);

  // Spacious 420 x 420 Dead-Flat Phoenix Metro Campus Plateau centered at phoenixHubOrigin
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
    color: '#c4ab8c',
    map: terrainTextures.map,
    bumpMap: terrainTextures.bumpMap,
    bumpScale: 0.16,
    roughness: 0.92,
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
  // 3. DUAL PBR ASPHALT RIBBONS:
  //    (A) Authentic 4-Lane + Double-Yellow Turn Lane Ventura Blvd (d = -144m .. Mi 6.5)
  //    (B) Authentic 6-Lane California/AZ Freeway (Mi 6.5 .. 406.2, tapering smoothly to 14m at PHX!)
  // --------------------------------------------------------------------------
  const pbrRoadTex = pbr.getTexBundle('asphaltRoad');
  const roadNormalMap = pbrRoadTex?.normalMap
    ? pbr.cloneTextureWithRepeat(pbrRoadTex.normalMap, 3, 2)
    : null;
  const roadRoughMap = pbrRoadTex?.roughnessMap
    ? pbr.cloneTextureWithRepeat(pbrRoadTex.roughnessMap, 3, 2)
    : null;
  const roadAoMap = pbrRoadTex?.aoMap
    ? pbr.cloneTextureWithRepeat(pbrRoadTex.aoMap, 3, 2)
    : null;

  function buildRoadRibbonGeometry(slices) {
    const rVerts = slices.length * 4;
    const rPos = new Float32Array(rVerts * 3);
    const rUv = new Float32Array(rVerts * 2);
    const rIdx = [];
    const rProfileY = [-0.36, 0.0, 0.0, -0.36];
    const rProfileU = [0.0, 0.025, 0.975, 1.0];

    for (let si = 0; si < slices.length; si++) {
      const sl = slices[si];
      const hw = sl.halfW;
      const profS = [-hw - 1.4, -hw, hw, hw + 1.4];
      for (let j = 0; j < 4; j++) {
        const idx = si * 4 + j;
        rPos[idx * 3] = sl.frame.pos.x + sl.frame.right.x * profS[j];
        rPos[idx * 3 + 1] = sl.frame.pos.y + rProfileY[j];
        rPos[idx * 3 + 2] = sl.frame.pos.z + sl.frame.right.z * profS[j];
        rUv[idx * 2] = rProfileU[j];
        rUv[idx * 2 + 1] = sl.vCoord;
      }
    }
    for (let i = 0; i < slices.length - 1; i++) {
      for (let j = 0; j < 3; j++) {
        const a = i * 4 + j;
        const b = a + 1;
        const c = a + 4;
        const d = c + 1;
        rIdx.push(a, b, c);
        rIdx.push(b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2));
    geo.setIndex(rIdx);
    geo.computeVertexNormals();
    return ensureUv1(geo);
  }

  const scEndT = getTFromMile(6.5);
  // (A) Studio City Ventura Blvd Ribbon (d = -144 .. scEndT)
  const venturaSlices = [];
  const nLeadR = 16;
  const leadStepR = 9;
  for (let i = 0; i < nLeadR; i++) {
    const distBack = (nLeadR - i) * leadStepR;
    venturaSlices.push({
      frame: {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, -distBack),
        right: startFlatRight
      },
      halfW: halfRoad,
      vCoord: -distBack / 26
    });
  }
  const nVentura = 48;
  for (let i = 0; i <= nVentura; i++) {
    const u = lerp(0, scEndT, i / nVentura);
    venturaSlices.push({
      frame: getFrameAtT(u),
      halfW: halfRoad,
      vCoord: (u * totalLen) / 26
    });
  }
  const venturaTex = createVenturaBlvdTextures(THREE);
  const venturaMat = new THREE.MeshStandardMaterial({
    map: venturaTex.map,
    normalMap: roadNormalMap || null,
    normalScale: roadNormalMap ? new THREE.Vector2(1.0, 1.0) : new THREE.Vector2(1, 1),
    roughnessMap: roadRoughMap || venturaTex.roughnessMap,
    aoMap: roadAoMap || null,
    aoMapIntensity: roadAoMap ? 0.5 : 0,
    roughness: 0.9,
    metalness: 0.05
  });
  const venturaMesh = new THREE.Mesh(buildRoadRibbonGeometry(venturaSlices), venturaMat);
  venturaMesh.receiveShadow = true;
  venturaMesh.name = 'VenturaBlvdAsphaltRibbon';
  group.add(venturaMesh);

  // (B) 6-Lane California & Arizona Freeway Ribbon (Mi 6.5 -> Mi 406.2)
  const freewaySlices = [];
  const nFwy = 660;
  for (let i = 0; i <= nFwy; i++) {
    const u = lerp(scEndT, 1.0, i / nFwy);
    const m = getMileFromT(u);
    freewaySlices.push({
      frame: getFrameAtT(u),
      halfW: getHalfRoadAtMile(m),
      vCoord: (u * totalLen) / 28
    });
  }
  const asphaltTextures = createAsphaltTextures(THREE);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTextures.map,
    normalMap: roadNormalMap || null,
    normalScale: roadNormalMap ? new THREE.Vector2(1.05, 1.05) : new THREE.Vector2(1, 1),
    bumpMap: !roadNormalMap ? asphaltTextures.bumpMap : null,
    bumpScale: !roadNormalMap ? 0.06 : 0,
    roughnessMap: roadRoughMap || asphaltTextures.roughnessMap,
    aoMap: roadAoMap || null,
    aoMapIntensity: roadAoMap ? 0.55 : 0,
    roughness: 0.9,
    metalness: 0.05
  });
  const roadMesh = new THREE.Mesh(buildRoadRibbonGeometry(freewaySlices), roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'HighwayAsphaltRibbon';
  group.add(roadMesh);

  // --------------------------------------------------------------------------
  // 4. COLORADO RIVER (REALISTIC GLSL GERSTNER/CAUSTIC WATER) + 6-LANE PBR BRIDGE (Mi 240.6)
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

  const concreteMat = pbr.getMat('concreteCurb', { color: '#c8c2b7', repeat: [2, 8], roughness: 0.84 });
  const steelBlueMat = pbr.getMat('brushedSteel', { color: '#4c758c', repeat: [1, 6], roughness: 0.38, metalness: 0.72 });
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

    const deck = new THREE.BoxGeometry(ROAD_WIDTH + 2.2, 1.4, segLen + 0.35);
    deck.translate(0, -0.84, 0);
    pushBridgePart(bridgeConcreteParts, deck);

    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.62, 1.15, segLen + 0.2);
      rail.translate(side * (halfRoad + 0.70), 0.54, 0);
      pushBridgePart(bridgeConcreteParts, rail);

      const girder = new THREE.BoxGeometry(0.32, 0.34, segLen + 0.2);
      girder.translate(side * (halfRoad + 0.76), 1.68, 0);
      pushBridgePart(bridgeSteelParts, girder);

      const post = new THREE.BoxGeometry(0.28, 1.25, 0.28);
      post.translate(side * (halfRoad + 0.76), 1.12, 0);
      pushBridgePart(bridgeSteelParts, post);
    }

    if (i % 2 === 1 && i < bridgeSegs - 1) {
      for (const side of [-7.5, 0, 7.5]) {
        const pier = new THREE.CylinderGeometry(0.92, 1.24, 15.5, 8);
        pier.translate(side, -8.8, 0);
        pushBridgePart(bridgeConcreteParts, pier);
      }
      const capBeam = new THREE.BoxGeometry(ROAD_WIDTH - 2.0, 1.25, 1.95);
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
  // 5. SURFACE QUERY HELPERS (EXACT BARYCENTRIC TERRAIN MESH + 9-PT FOOTPRINT MIN!)
  //    Defined BEFORE placing Studio City, Freeway, Villas, Signs, Rocks, and Flora!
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
      const locS = dx * z.rightX + dz * z.rightZ;
      const locZ = dx * z.tanX + dz * z.tanZ;
      const absZ = Math.abs(locZ);

      if (locS >= z.minS - 1.5 && locS <= z.maxS + 14.0 && absZ <= z.rampHalfD + 12.0) {
        if (locS >= z.padStartS - 0.5 && locS <= z.maxS + 0.5 && absZ <= z.halfD + 0.5) {
          onPad = true;
        }
        if (locS >= z.minS && locS <= z.padStartS + 16.0 && absZ <= z.rampHalfD) {
          if (absZ <= 12.5) {
            onRamp = true;
          } else if (absZ >= z.halfD - 2.0) {
            const rampT = clamp((z.rampHalfD - absZ) / 42.0, 0, 1);
            const expectedS = lerp(z.minS + 0.5, z.padStartS + 10.5, smoothstep(0, 1, rampT));
            if (Math.abs(locS - expectedS) <= 5.2) onRamp = true;
          }
        }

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

    const campusDist = getPhoenixCampusDist(x, z);
    if (campusDist <= 0.001) {
      return phoenixHubOrigin.y;
    }
    const hubBlend = 1 - smoothstep(0, 74, campusDist);

    const proj = projectToCorridor(x, z);
    const absS = Math.abs(proj.s);
    const localHalf = getHalfRoadAtMile(proj.mile);

    if (Math.abs(proj.mile - 240.6) <= 2.4 && absS <= localHalf + 1.15) {
      return lerp(proj.roadY, phoenixHubOrigin.y, hubBlend);
    }

    if (absS <= localHalf + 0.55) {
      return lerp(proj.roadY, phoenixHubOrigin.y, hubBlend);
    }

    let terrainY = evaluateTerrainHeight(x, z, proj.u, proj.roadY, proj.s);
    if (Math.abs(proj.mile - 240.6) <= 4.0) {
      terrainY = Math.max(terrainY, 0.05);
    }

    const offRoadBlend = smoothstep(localHalf + 0.55, localHalf + 4.2, absS);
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
    const localHalf = getHalfRoadAtMile(proj.mile);

    if (absS <= localHalf + 0.85) return 'asphalt';
    if (getPhoenixCampusDist(x, z) <= 0.5) return 'lot';

    const lot = getStationLotInfo(x, z);
    if (lot.onPad) return 'lot';
    if (lot.onRamp) return 'asphalt';

    // Studio City paved Ventura Blvd sidewalks, parking bays & café terraces (Mi 0..6.5)
    if (proj.mile <= 6.6 && absS <= localHalf + 16.0) return 'lot';

    return proj.mile < 108 ? 'dirt' : 'sand';
  }

  // Exact surface Y strictly guaranteed <= BOTH analytic getGroundY AND real terrainGeo barycentric triangle!
  function sampleSurfaceY(wx, wz) {
    const analyticY = getGroundY(wx, wz);
    const meshY = sampleTerrainMeshY(wx, wz);
    if (meshY !== null && Number.isFinite(meshY)) {
      return Math.min(analyticY, meshY);
    }
    return analyticY;
  }

  // 9-point footprint minimum (center + 4 cardinal + 4 diagonal corners at radius r) -> ZERO floating edges!
  function sampleMinSurfaceY(wx, wz, r = 0.8) {
    let minY = sampleSurfaceY(wx, wz);
    if (r <= 0.05) return minY;
    const d = r * 0.70710678;
    const offsets = [
      [r, 0], [-r, 0], [0, r], [0, -r],
      [d, d], [-d, d], [d, -d], [-d, -d]
    ];
    for (let i = 0; i < offsets.length; i++) {
      const y = sampleSurfaceY(wx + offsets[i][0], wz + offsets[i][1]);
      if (y < minY) minY = y;
    }
    return minY;
  }

  const emissiveMats = [];
  const flashingMats = [];
  const auditRecords = { villas: [] };

  // --------------------------------------------------------------------------
  // 6. EXPANDED 3x STUDIO CITY VENTURA BLVD + 6-LANE LA/IE FREEWAY & URBAN SKYLINE
  // --------------------------------------------------------------------------
  const studioCityGroup = buildStudioCityCorridor(THREE, {
    startFrame,
    startFlatTan,
    startFlatRight,
    totalLen,
    halfRoad,
    getFrameAtT,
    getPointAtMile,
    sampleSurfaceY,
    sampleMinSurfaceY,
    pbr,
    emissiveMats,
    auditRecords,
    UP
  });
  group.add(studioCityGroup);

  const laFreewayGroup = buildLAFreewayAndUrbanCorridor(THREE, {
    halfRoad,
    getPointAtMile,
    getHalfRoadAtMile,
    sampleSurfaceY,
    sampleMinSurfaceY,
    flatPads,
    getTFromMile,
    pbr,
    emissiveMats,
    UP
  });
  group.add(laFreewayGroup);

  // --------------------------------------------------------------------------
  // 7. MAJESTIC SCULPTED MOUNTAIN MASSIFS (Muted Realistic SoCal Olive-Sage & Granite!)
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
    width: 1080,
    depth: 320,
    peaks: [
      { x: -340, z: 12, rx: 160, rz: 100, h: 82 },
      { x: -40, z: -15, rx: 185, rz: 110, h: 98 },
      { x: 260, z: 20, rx: 165, rz: 100, h: 78 }
    ],
    baseColor: '#565b45',
    midColor: '#767058',
    topColor: '#8d8878',
    seed: 7.2
  });
  santaMonica.position.set(-20, 2, 345);

  const sanGabriel = buildMountainRangeMesh(THREE, {
    width: 1420,
    depth: 380,
    peaks: [
      { x: -440, z: 15, rx: 165, rz: 105, h: 112 },
      { x: -120, z: -10, rx: 190, rz: 115, h: 154 },
      { x: 240, z: -15, rx: 185, rz: 110, h: 148 }
    ],
    baseColor: '#585c49',
    midColor: '#6d6b5f',
    topColor: '#969696',
    seed: 11.4
  });
  sanGabriel.position.set(220, 4, -340);

  const sanGorgonio = buildMountainRangeMesh(THREE, {
    width: 700,
    depth: 320,
    peaks: [
      { x: -90, z: 0, rx: 145, rz: 100, h: 185 },
      { x: 115, z: -25, rx: 135, rz: 95, h: 158 }
    ],
    baseColor: '#85755c',
    midColor: '#696268',
    topColor: '#dcdad8',
    seed: 22.8
  });
  sanGorgonio.position.set(1180, 10, -210);

  const sanJacinto = buildMountainRangeMesh(THREE, {
    width: 680,
    depth: 330,
    peaks: [
      { x: -75, z: -10, rx: 150, rz: 105, h: 208 },
      { x: 120, z: 25, rx: 135, rz: 92, h: 168 }
    ],
    baseColor: '#94785e',
    midColor: '#746268',
    topColor: '#e2e0de',
    seed: 33.1
  });
  sanJacinto.position.set(1360, 8, 465);

  const socalMtnGeos = [santaMonica, sanGabriel, sanGorgonio, sanJacinto].map((m) => {
    m.updateMatrix();
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrix);
    m.geometry.dispose();
    return g;
  });
  const socalMtnsMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, socalMtnGeos)), santaMonica.material);
  socalMtnsMesh.receiveShadow = true;
  socalMtnsMesh.name = 'SoCalMountainRanges';
  group.add(socalMtnsMesh);

  const harcuvar = buildMountainRangeMesh(THREE, {
    width: 820,
    depth: 320,
    peaks: [
      { x: -210, z: 0, rx: 115, rz: 85, h: 138 },
      { x: 0, z: -20, rx: 120, rz: 80, h: 154 },
      { x: 220, z: 15, rx: 105, rz: 80, h: 128 }
    ],
    baseColor: '#914d36',
    midColor: '#b55b39',
    topColor: '#d48b4e',
    seed: 60.5,
    normalMap: mtnSandstoneNormal,
    roughnessMap: mtnSandstoneRough,
    bumpMap: sandstoneTextures.bumpMap
  });
  harcuvar.position.set(3640, 14, -370);

  // Iconic Camelback Mountain clearly OUTSIDE the 420x420 Phoenix plateau to the NE
  const camelback = buildMountainRangeMesh(THREE, {
    width: 390,
    depth: 155,
    peaks: [
      { x: -102, z: 10, rx: 36, rz: 30, h: 98 },
      { x: -10, z: 0, rx: 82, rz: 48, h: 176 },
      { x: 96, z: -6, rx: 64, rz: 44, h: 118 }
    ],
    baseColor: '#964e36',
    midColor: '#bc643d',
    topColor: '#de985a',
    seed: 88.2,
    normalMap: mtnSandstoneNormal,
    roughnessMap: mtnSandstoneRough,
    bumpMap: sandstoneTextures.bumpMap
  });
  camelback.position.set(phoenixHubOrigin.x + 260, phoenixHubOrigin.y - 4, phoenixHubOrigin.z - 280);
  camelback.rotation.y = -0.18;
  const azMtnGeos = [harcuvar, camelback].map((m) => {
    m.updateMatrix();
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrix);
    m.geometry.dispose();
    return g;
  });
  const azMtnsMesh = new THREE.Mesh(ensureUv1(mergeGeometries(THREE, azMtnGeos)), camelback.material);
  azMtnsMesh.receiveShadow = true;
  azMtnsMesh.name = 'ArizonaRedRockMountains';
  group.add(azMtnsMesh);

  // --------------------------------------------------------------------------
  // 8. ALL 5 BATCHED STATION EXIT PADS + ALL 17 CALTRANS/ADOT OVERHEAD GANTRIES
  //    + ARCHES, US-60 FORK & BARRICADES (Ultra-Lean Draw Calls!)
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

  // Shared station pad materials so ALL 5 station pads batch cleanly into ~7 meshes total!
  const pbrConcreteTex = pbr.getTexBundle('concreteCurb');
  const padNormShared = pbrConcreteTex?.normalMap ? pbr.cloneTextureWithRepeat(pbrConcreteTex.normalMap, 6, 7) : null;
  const padRoughShared = pbrConcreteTex?.roughnessMap ? pbr.cloneTextureWithRepeat(pbrConcreteTex.roughnessMap, 6, 7) : null;
  const sharedPadMat = new THREE.MeshStandardMaterial({
    map: costcoPadTextures.map,
    normalMap: padNormShared || null,
    normalScale: padNormShared ? new THREE.Vector2(0.75, 0.75) : new THREE.Vector2(1, 1),
    bumpMap: !padNormShared ? costcoPadTextures.bumpMap : null,
    bumpScale: !padNormShared ? 0.05 : 0,
    roughnessMap: padRoughShared || null,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.04
  });
  const sharedApronMat = pbr.getMat('asphaltLot', { color: '#686b70', repeat: [2, 5], roughness: 0.88 });
  const sharedCurbMat = pbr.getMat('concreteCurb', { color: '#d4d0c8', repeat: [1, 14], roughness: 0.84 });
  const sharedMetalVcMat = pbr.getMat('brushedSteel', { color: '#ffffff', roughness: 0.46, metalness: 0.58 });
  sharedMetalVcMat.vertexColors = true;

  // Single 1024x512 Exit Gore Sign Atlas covering all 4 exits (146B, 131, 146, 17 -> 1 draw call!)
  const goreCodes = ['146B', '131', '146', '17'];
  const goreAtlasTex = createSignAtlasTexture(
    THREE,
    1024,
    512,
    2,
    2,
    goreCodes.map((code) => (c2d, cw, ch) => {
      c2d.fillStyle = '#0f6040';
      c2d.fillRect(0, 0, cw, ch);
      c2d.strokeStyle = '#f6f3ea';
      c2d.lineWidth = 12;
      c2d.strokeRect(12, 12, cw - 24, ch - 24);
      if (typeof drawFittedText === 'function') {
        drawFittedText(c2d, 'EXIT', cw * 0.5, ch * 0.24, cw * 0.76, 46, {
          color: '#faf6ee',
          weight: '900',
          fontFamily: '"Space Grotesk", sans-serif',
          align: 'center',
          baseline: 'middle'
        });
        drawFittedText(c2d, code, cw * 0.5, ch * 0.56, cw * 0.80, 74, {
          color: '#ffffff',
          weight: '900',
          fontFamily: '"Space Grotesk", sans-serif',
          align: 'center',
          baseline: 'middle'
        });
        drawFittedText(c2d, '↗', cw * 0.5, ch * 0.84, cw * 0.60, 54, {
          color: '#f6f3ea',
          weight: '900',
          fontFamily: '"Space Grotesk", sans-serif',
          align: 'center',
          baseline: 'middle'
        });
      }
    })
  );
  const sharedGoreFaceMat = new THREE.MeshStandardMaterial({
    map: goreAtlasTex,
    roughness: 0.36,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: goreAtlasTex,
    emissiveIntensity: 0.20
  });
  emissiveMats.push({ mat: sharedGoreFaceMat, day: 0.16, night: 0.78 });

  const stationPads = [];
  const pitStopZones = [];
  const signKeepoutPts = [];
  function addSignKeepout(x, z, r = 14.5) {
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

  const stationPadsBatchGroup = new THREE.Group();
  stationPadsBatchGroup.name = 'StationExitPadsBatch';

  function registerStationExitPad(cfg) {
    const frame = getPointAtMile(cfg.mile);
    const localHalf = getHalfRoadAtMile(cfg.mile);
    const sideSign = cfg.side === 'left' ? -1 : 1;
    const padCenterLat = sideSign * (localHalf + STATION_GORE_WIDTH + STATION_PAD_WIDTH * 0.5);
    const padY = frame.pos.y + 0.02;
    const roadHeading = Math.atan2(frame.tangent.x, frame.tangent.z);
    const padHeading = sideSign > 0 ? roadHeading : roadHeading + Math.PI;

    const padX = frame.pos.x + frame.right.x * padCenterLat;
    const padZ = frame.pos.z + frame.right.z * padCenterLat;

    const halfW = STATION_PAD_WIDTH * 0.5;
    const halfL = STATION_PAD_LENGTH * 0.5;
    const hwyEdgeX = halfW + STATION_GORE_WIDTH;

    const padGroup = new THREE.Group();
    padGroup.position.set(padX, padY, padZ);
    padGroup.rotation.y = padHeading;

    // 1. Dead-flat 64m x 74m concrete/asphalt pad (deep -1.8m slab so zero floating edge!)
    const padSlab = new THREE.Mesh(
      tintGeoVertexColors(THREE, ensureUv1(new THREE.BoxGeometry(STATION_PAD_WIDTH, 1.8, STATION_PAD_LENGTH)), cfg.style === 'loves' ? '#e6e2da' : '#ffffff'),
      sharedPadMat
    );
    padSlab.position.set(0, -0.90, 0);
    padSlab.receiveShadow = true;
    padGroup.add(padSlab);

    const frontApron = new THREE.Mesh(
      ensureUv1(new THREE.BoxGeometry(STATION_GORE_WIDTH - 0.1, 0.5, 24.0)),
      sharedApronMat
    );
    frontApron.position.set(halfW + STATION_GORE_WIDTH * 0.5 - 0.05, -0.255, 0);
    frontApron.receiveShadow = true;
    padGroup.add(frontApron);

    const backCurb = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(0.55, 0.22, STATION_PAD_LENGTH)), sharedCurbMat);
    backCurb.position.set(-halfW - 0.28, 0.08, 0);
    const sideCurbA = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(STATION_PAD_WIDTH - 22, 0.22, 0.55)), sharedCurbMat);
    sideCurbA.position.set(-11, 0.08, -halfL - 0.28);
    const sideCurbB = sideCurbA.clone();
    sideCurbB.position.z = halfL + 0.28;
    padGroup.add(backCurb, sideCurbA, sideCurbB);

    // 2. Sweeping curved asphalt off-ramp & on-ramp
    const buildRamp = (isEntry) => {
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
        const base = i * 2;
        posArr[base * 3] = x - nx * halfRW;
        posArr[base * 3 + 1] = y;
        posArr[base * 3 + 2] = z - nz * halfRW;
        posArr[(base + 1) * 3] = x + nx * halfRW;
        posArr[(base + 1) * 3 + 1] = y;
        posArr[(base + 1) * 3 + 2] = z + nz * halfRW;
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
        if (isEntry) idxArr.push(a, c, b, b, c, d);
        else idxArr.push(a, b, c, b, d, c);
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
    };
    padGroup.add(buildRamp(true), buildRamp(false));

    // 3. Exit Gore Sign mapped from shared 1024x512 Gore Atlas
    const goreIdx = cfg.goreCode ? goreCodes.indexOf(cfg.goreCode) : -1;
    if (goreIdx >= 0) {
      const gx = hwyEdgeX - 4.2;
      const gz = -(halfL + 13);
      const p1 = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.CylinderGeometry(0.11, 0.13, 4.4, 8), '#9aa2a8'), sharedMetalVcMat);
      p1.position.set(gx - 0.9, 1.4, gz);
      const p2 = p1.clone();
      p2.position.x = gx + 0.9;
      const gBack = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(3.2, 2.3, 0.18), '#2b3236'), sharedMetalVcMat);
      gBack.position.set(gx, 3.3, gz);
      const gFace = new THREE.Mesh(
        makeAtlasPlaneGeo(THREE, 3.05, 2.15, goreIdx % 2, Math.floor(goreIdx / 2), 2, 2),
        sharedGoreFaceMat
      );
      gFace.position.set(gx, 3.3, gz - 0.16);
      gFace.rotation.y = Math.PI;
      padGroup.add(p1, p2, gBack, gFace);
    }

    padGroup.updateMatrixWorld(true);
    stationPadsBatchGroup.add(padGroup);

    if (cfg.goreCode) {
      const goreWorld = new THREE.Vector3(hwyEdgeX - 4.2, 0, -(halfL + 13)).applyMatrix4(padGroup.matrixWorld);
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

    const hLen = Math.hypot(frame.tangent.x, frame.tangent.z) || 1;
    drivableLotZones.push({
      id: cfg.id,
      originX: frame.pos.x,
      originZ: frame.pos.z,
      roadY: frame.pos.y,
      padY,
      tanX: frame.tangent.x / hLen,
      tanZ: frame.tangent.z / hLen,
      rightX: frame.right.x * sideSign,
      rightZ: frame.right.z * sideSign,
      minS: localHalf,
      padStartS: localHalf + STATION_GORE_WIDTH,
      maxS: localHalf + STATION_GORE_WIDTH + STATION_PAD_WIDTH,
      halfD: STATION_PAD_LENGTH * 0.5,
      rampHalfD: STATION_PAD_LENGTH * 0.5 + 42.0
    });

    return padRecord;
  }

  // Register ALL 5 exact station pads (4 refuelable pitStopZones + Pilot [E15] warning!)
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

  // Unified Roadside Hazard Barricades, Billboards & Escape Hatch Spur merged straight into stationPadsBatchGroup!
  // Shares apron/ramp/steel materials + packs all 4 warning signs + red/white stripe into ONE 2048x1024 Atlas!
  const hazardSignSpecs = [
    { bg: '#faf5eb', headerBg: '#cc2424', border: '#cc2424', kicker: 'ROAD CLOSED', l1: 'WHITEWATER REST AREA', l2: 'CLOSED · USE PALM DESERT COSTCO', l1c: '#1e1a16', l2c: '#b91c1c' },
    { bg: '#faf5eb', headerBg: '#cc2424', border: '#cc2424', kicker: 'ROAD CLOSED', l1: 'BOX CANYON RD — CLOSED', l2: 'CYCLONE RACHEL FLOOD · STAY ON I-10!', l1c: '#1e1a16', l2c: '#b91c1c' },
    { bg: '#f28b1d', headerBg: null, border: '#1b1815', kicker: null, l1: 'DOME ROCK WORK ZONE', l2: '1-LANE MERGE AHEAD', l1c: '#1b1815', l2c: '#1b1815' },
    { bg: '#1c1816', headerBg: '#d43628', border: '#f5b83d', kicker: '⚠ FUEL ALERT · EXIT 17', l1: 'PILOT [E15] — SKIP!', l2: "LOVE'S #286 PURE REG 87 · RIGHT EXIT ↗", l1c: '#fbbf24', l2c: '#faf6ee' }
  ];
  const hazardAtlasTex = createSignAtlasTexture(
    THREE,
    2048,
    1024,
    2,
    2,
    hazardSignSpecs.map((hs) => (c2d, cw, ch) => {
      c2d.fillStyle = hs.bg;
      c2d.fillRect(0, 0, cw, ch);
      if (hs.headerBg) {
        c2d.fillStyle = hs.headerBg;
        c2d.fillRect(0, 0, cw, ch * 0.34);
      }
      c2d.strokeStyle = hs.border;
      c2d.lineWidth = 18;
      c2d.strokeRect(14, 14, cw - 28, ch - 28);
      if (typeof drawFittedText === 'function') {
        if (hs.kicker) {
          drawFittedText(c2d, hs.kicker, cw * 0.5, ch * 0.18, cw * 0.84, 58, { color: '#ffffff', weight: '900', fontFamily: '"Space Grotesk", sans-serif', align: 'center', baseline: 'middle' });
          drawFittedText(c2d, hs.l1, cw * 0.5, ch * 0.55, cw * 0.84, 68, { color: hs.l1c, weight: '900', fontFamily: '"Space Grotesk", sans-serif', align: 'center', baseline: 'middle' });
          drawFittedText(c2d, hs.l2, cw * 0.5, ch * 0.82, cw * 0.84, 38, { color: hs.l2c, weight: '800', fontFamily: '"Inter", sans-serif', align: 'center', baseline: 'middle' });
        } else {
          drawFittedText(c2d, hs.l1, cw * 0.5, ch * 0.36, cw * 0.84, 68, { color: hs.l1c, weight: '900', fontFamily: '"Space Grotesk", sans-serif', align: 'center', baseline: 'middle' });
          drawFittedText(c2d, hs.l2, cw * 0.5, ch * 0.69, cw * 0.84, 56, { color: hs.l2c, weight: '800', fontFamily: '"Space Grotesk", sans-serif', align: 'center', baseline: 'middle' });
        }
      }
    })
  );
  const hazardSignMat = new THREE.MeshStandardMaterial({
    map: hazardAtlasTex,
    roughness: 0.38,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: hazardAtlasTex,
    emissiveIntensity: 0.24
  });
  emissiveMats.push({ mat: hazardSignMat, day: 0.20, night: 0.84 });

  const sharedFlashMat = new THREE.MeshStandardMaterial({
    color: '#ff9b19',
    emissive: new THREE.Color('#ff8000'),
    emissiveIntensity: 1.5
  });
  flashingMats.push(sharedFlashMat);

  const addClosedBarricadeAt = (mile, cellIdx) => {
    const bgRoot = new THREE.Group();
    const spur = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(28, 0.14, 10.0)), sharedApronMat);
    spur.position.set(-14.4, -0.02, 0);
    spur.receiveShadow = true;
    bgRoot.add(spur);

    for (let i = -1; i <= 1; i++) {
      const bg = new THREE.Group();
      bg.position.set(-5.4, 0.05, i * 3.2);
      bg.rotation.y = Math.PI * 0.5 + i * 0.12;
      const plank1 = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(2.6, 0.34, 0.14), '#d43026'), sharedMetalVcMat);
      plank1.position.y = 1.45;
      const plank2 = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(2.6, 0.34, 0.14), '#f4f0e8'), sharedMetalVcMat);
      plank2.position.y = 0.85;
      const legL = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.14, 1.9, 0.14), '#4d5258'), sharedMetalVcMat);
      legL.position.set(-1.05, 0.80, 0);
      const legR = legL.clone();
      legR.position.x = 1.05;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), sharedFlashMat);
      beacon.position.set(0, 1.82, 0);
      bg.add(plank1, plank2, legL, legR, beacon);
      bgRoot.add(bg);
    }

    const p1 = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(0.24, 6.2, 0.24), '#4d5258'), sharedMetalVcMat);
    p1.position.set(-3.2, 2.3, -5.6);
    const p2 = p1.clone();
    p2.position.x = -7.4;
    const board = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(7.6, 3.8, 0.24), '#2c3035'), sharedMetalVcMat);
    board.position.set(-5.3, 4.6, -5.6);
    const face = new THREE.Mesh(makeAtlasPlaneGeo(THREE, 7.4, 3.6, cellIdx % 2, Math.floor(cellIdx / 2), 2, 2), hazardSignMat);
    face.position.set(-5.3, 4.6, -5.79);
    face.rotation.y = Math.PI;
    bgRoot.add(p1, p2, board, face);

    orientOnRoad(bgRoot, getPointAtMile(mile), halfRoad + 1.0, 0);
    stationPadsBatchGroup.add(bgRoot);
  };

  const addAtlasBillboardAt = (mile, lat, w, h, yCenter, cellIdx) => {
    const bb = new THREE.Group();
    const p1 = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.CylinderGeometry(0.2, 0.24, yCenter + 1.4, 8), '#5d626a'), sharedMetalVcMat);
    p1.position.set(-w * 0.32, (yCenter - 1.4) * 0.5, 0);
    const p2 = p1.clone();
    p2.position.x = w * 0.32;
    const backing = new THREE.Mesh(tintGeoVertexColors(THREE, new THREE.BoxGeometry(w, h, 0.28), '#2b2d32'), sharedMetalVcMat);
    backing.position.set(0, yCenter, 0);
    const front = new THREE.Mesh(makeAtlasPlaneGeo(THREE, w - 0.16, h - 0.16, cellIdx % 2, Math.floor(cellIdx / 2), 2, 2), hazardSignMat);
    front.position.set(0, yCenter, -0.21);
    front.rotation.y = Math.PI;
    const back = new THREE.Mesh(makeAtlasPlaneGeo(THREE, w - 0.16, h - 0.16, cellIdx % 2, Math.floor(cellIdx / 2), 2, 2), hazardSignMat);
    back.position.set(0, yCenter, 0.21);
    bb.add(p1, p2, backing, front, back);
    const fr = getPointAtMile(mile);
    orientOnRoad(bb, fr, lat, 0);
    addSignKeepout(bb.position.x, bb.position.z, 14.0);
    stationPadsBatchGroup.add(bb);
  };

  addClosedBarricadeAt(106.0, 0);
  addClosedBarricadeAt(158.0, 1);
  addAtlasBillboardAt(245.2, -(halfRoad + 5.5), 7.4, 3.7, 4.5, 2);
  addAtlasBillboardAt(249.6, halfRoad + 6.5, 9.2, 4.6, 5.4, 3);

  const forkFrame = getPointAtMile(271.5);
  const escapeStub = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(10.0, 0.14, 84)), rampMat);
  escapeStub.receiveShadow = true;
  orientOnRoad(escapeStub, forkFrame, halfRoad + 17.5, -0.05, -0.24);
  escapeStub.position.addScaledVector(forkFrame.tangent, 44);
  stationPadsBatchGroup.add(escapeStub);

  group.add(batchStaticGroupByMaterial(THREE, stationPadsBatchGroup));

  // ALL 17 MANDATORY CALTRANS & ADOT OVERHEAD TRUSS HIGHWAY GANTRIES (batched into 4 meshes!)
  const overheadGantrySpecs = [
    {
      mile: 5.8,
      shields: [{ type: 'US', num: '101' }, { type: 'CA', num: '134' }],
      kicker: 'ENTERING VENTURA FWY · STUDIO CITY',
      line1: 'US-101 EAST / SR-134 EAST · BURBANK',
      line2: 'GLENDALE · PASADENA · ALL LANES AHEAD'
    },
    {
      mile: 7.0,
      shields: [{ type: 'I', num: '5' }],
      kicker: 'EXIT 146B · RIGHT LANE ↗',
      line1: 'I-5 NORTH · W BURBANK BLVD',
      line2: 'COSTCO #677 GAS RIGHT ($4.839) · SPLASH 11G'
    },
    {
      mile: 18.0,
      shields: [{ type: 'CA', num: '134' }, { type: 'I', num: '210' }],
      line1: 'SR-134 EAST → I-210 EAST · PASADENA',
      line2: 'GLENDALE · SAN BERNARDINO · FOOTHILL FWY'
    },
    {
      mile: 42.0,
      shields: [{ type: 'I', num: '210' }],
      line1: 'I-210 EAST · FOOTHILL FWY',
      line2: 'RANCHO CUCAMONGA · ONTARIO · I-10 EAST'
    },
    {
      mile: 68.0,
      shields: [{ type: 'I', num: '10' }],
      line1: 'I-10 EAST · SAN BERNARDINO FWY',
      line2: 'REDLANDS · PALM SPRINGS · PHOENIX'
    },
    {
      mile: 98.0,
      shields: [{ type: 'I', num: '10' }],
      line1: 'I-10 EAST · SAN GORGONIO PASS',
      line2: 'WIND FARM · BANNING · PALM SPRINGS'
    },
    {
      mile: 126.5,
      shields: [{ type: 'I', num: '10' }],
      kicker: 'EXIT 131 · RIGHT LANE ↗',
      line1: 'MONTEREY AVE / DINAH SHORE DR',
      line2: 'COSTCO #441 PALM DESERT ($4.159) · RESTROOMS'
    },
    {
      mile: 141.0,
      shields: [{ type: 'I', num: '10' }],
      kicker: 'EXIT 146 · RIGHT LANE ↗',
      line1: "DILLON RD · LOVE'S #207 COACHELLA",
      line2: '$4.299 ($3.989 NET W/ APP + PAYPAL 5%) · 24/7'
    },
    {
      mile: 156.5,
      shields: [{ type: 'I', num: '10' }],
      kicker: '⚠ EXIT 168 FLOOD ADVISORY',
      kickerColor: '#fca5a5',
      line1: 'BOX CANYON RD — FLOOD CLOSED',
      line2: 'CYCLONE RACHEL WASHOUT · STAY ON I-10 EAST'
    },
    {
      mile: 195.0,
      shields: [{ type: 'I', num: '10' }],
      line1: 'I-10 EAST · DESERT CENTER',
      line2: 'BLYTHE 45 MI · PHOENIX 211 MI'
    },
    {
      mile: 239.5,
      shields: [{ type: 'I', num: '10' }],
      kicker: 'COLORADO RIVER BRIDGE · STATE LINE',
      line1: 'ENTERING ARIZONA (MST +1 HR)',
      line2: 'INSTANT -$1.70+ FUEL TAX CLIFF AHEAD'
    },
    {
      mile: 252.0,
      shields: [{ type: 'I', num: '10' }],
      kicker: 'EXIT 17 · RIGHT ↗  |  SKIP PILOT [E15] LEFT',
      line1: "QUARTZSITE BLVD · LOVE'S #286",
      line2: '$3.099 REG 87 ($2.849 NET W/ APP + PP) · FILL FULL!'
    },
    {
      mile: 272.0,
      shields: [{ type: 'I', num: '10' }, { type: 'US', num: '60' }],
      kicker: 'I-10 EXIT 31 · BRENDA JUNCTION',
      line1: 'US-60 EAST · SALOME · WICKENBURG',
      line2: 'SCENIC SONORAN ROUTE ↖  ·  I-10 DIRECT ↗'
    },
    {
      mile: 315.0,
      shields: [{ type: 'US', num: '60' }],
      line1: 'US-60 EAST · SALOME · AGUILA',
      line2: 'WICKENBURG 35 MI · SAGUARO SCENIC CORRIDOR'
    },
    {
      mile: 349.0,
      shields: [{ type: 'US', num: '60' }],
      line1: 'US-60 EAST · HISTORIC WICKENBURG',
      line2: 'FRONTIER ST · WESTERN TOWN · COFFEE STOP ONLY'
    },
    {
      mile: 382.0,
      shields: [{ type: 'US', num: '60' }, { type: 'LOOP', num: '303' }],
      line1: 'US-60 / LOOP 303 → I-10 EAST',
      line2: 'DOWNTOWN PHOENIX 24 MI · WEST VALLEY'
    },
    {
      mile: 401.0,
      shields: [{ type: 'I', num: '10' }],
      kicker: 'EXIT 145A · DOWNTOWN PHOENIX',
      line1: '7TH ST · CENTRAL STATION / PCC NORTH',
      line2: "CENTRAL STATION 8'2\" BOOKED · AMFEST · SONESTA"
    }
  ];

  const gantriesGroup = buildBatchedHighwayGantries(THREE, overheadGantrySpecs, {
    getPointAtMile,
    getHalfRoadAtMile,
    sampleMinSurfaceY,
    addSignKeepout,
    pbr,
    emissiveMats,
    UP
  });
  group.add(gantriesGroup);

  // WELCOME TO ARIZONA Arch (Mi 242.5, east end of Colorado River Bridge!)
  const azArch = buildArizonaWelcomeArch(THREE, emissiveMats, pbr);
  orientOnRoad(azArch, getPointAtMile(242.5), 0, 0);
  group.add(azArch);

  // Historic Wickenburg Western Town (Mi 350.3–354.9)
  const wickenburgTown = buildWickenburgWesternTown(THREE, emissiveMats, getPointAtMile, pbr, halfRoad, sampleMinSurfaceY);
  group.add(wickenburgTown);

  // --------------------------------------------------------------------------
  // 9. GPU-INSTANCED BOTANICAL FLORA, SPINNING TURBINES, MESAS & BOULDERS
  //    100% GROUNDED VIA BARYCENTRIC sampleMinSurfaceY — ZERO FLOATING OBJECTS!
  //    Strict <= 12 shadow-casting meshes budget across the entire world!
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

    // Strict exclusion from Phoenix Campus, highway signs, Colorado River, Studio City urban core & LA urban skyline!
    if (getPhoenixCampusDist(wx, wz) < 16) return null;
    if (isNearHighwaySign(wx, wz)) return null;
    if (Math.abs(mile - 240.6) < 4.5) return null;
    if (mile < 7.2 && Math.abs(lat) < 118) return null;
    if (mile >= 7.2 && mile < 69.0 && Math.abs(lat) < 96) return null;

    for (const p of flatPads) {
      const sideMatch = p.side === 0 || (p.side > 0 ? side > 0 : side < 0);
      if (sideMatch && Math.abs(lat) < p.maxS + 8 && Math.abs(u - p.t) < p.halfT * 1.50) {
        return null;
      }
    }

    const wy = sampleSurfaceY(wx, wz);
    return { wx, wy, wz, u, mile, frame, lat };
  }

  function addPairedFoliageInstances(namePrefix, trunkGeo, trunkMat, canopyGeo, canopyMat, spots, tintPalette, opts = {}) {
    if (!spots.length || !trunkGeo || !canopyGeo) return null;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, spots.length);
    trunks.name = `${namePrefix}_Trunks`;
    canopies.name = `${namePrefix}_Canopies`;
    trunks.castShadow = Boolean(opts.trunkShadow);
    trunks.receiveShadow = true;
    canopies.castShadow = Boolean(opts.canopyShadow);
    canopies.receiveShadow = true;

    const sinkY = opts.sinkY ?? 0.30;
    const footR = opts.footR ?? 0.85;

    for (let i = 0; i < spots.length; i++) {
      const p = spots[i];
      const yaw = p.yaw ?? rand() * Math.PI * 2;
      const sx = p.sx ?? p.sc;
      const sy = p.sy ?? p.sc;
      const sz = p.sz ?? p.sc;
      const baseMinY = p.isPlanter ? p.wy : sampleMinSurfaceY(p.wx, p.wz, footR * sx);
      dummy.position.set(p.wx, baseMinY - (p.isPlanter ? 0.08 : sinkY), p.wz);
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

  // 9A. STUDIO CITY VENTURA BLVD PLANTER TREES + HILLSIDE OLIVE, JACARANDA, FICUS & CYPRESS
  const oliveSpots = [];
  const jacarandaSpots = [];
  const ficusSpots = [];
  const cypressSpots = [];

  const scCrossDists = [-52, 22, 96, 172, 246, 316];
  const nearScCross = (d) => scCrossDists.some((cd) => Math.abs(d - cd) < 10.0);

  // Lush purple Jacarandas, Olives & Ficus rooted cleanly inside Ventura Blvd brick planters (d in [-126..332])
  for (let d = -126; d <= 332; d += 18) {
    if (nearScCross(d)) continue;
    const f = d < 0
      ? { pos: startFrame.pos.clone().addScaledVector(startFlatTan, d), right: startFlatRight }
      : getFrameAtT(clamp(d / totalLen, 0, 1));
    for (const side of [-1, 1]) {
      const lat = side * (halfRoad + 4.7);
      const wx = f.pos.x + f.right.x * lat;
      const wz = f.pos.z + f.right.z * lat;
      if (isNearHighwaySign(wx, wz, 2.5)) continue;
      const slot = Math.abs(Math.round(d / 18)) + (side > 0 ? 1 : 0);
      const spot = { wx, wy: f.pos.y + 0.16, wz, sc: 0.90 + rand() * 0.22, isPlanter: true };
      if (slot % 3 === 0) jacarandaSpots.push(spot);
      else if (slot % 3 === 1) oliveSpots.push(spot);
      else ficusSpots.push(spot);
    }
  }

  // Santa Monica Mtns, Verdugo Hills & San Gabriel foothills chaparral/olive trees (outside urban core!)
  for (let i = 0; i < 240; i++) {
    const sp = sampleCorridorSpot(0.1, 64, 118, 195);
    if (!sp) continue;
    const mod = i % 10;
    if ((mod === 0 || mod === 5) && sp.mile < 34) {
      jacarandaSpots.push({ ...sp, sc: 0.88 + rand() * 0.42 });
    } else if (mod === 1 || mod === 6 || mod === 2) {
      ficusSpots.push({ ...sp, sc: 0.84 + rand() * 0.46 });
    } else {
      oliveSpots.push({ ...sp, sc: 0.85 + rand() * 0.52 });
    }
  }
  for (let i = 0; i < 110; i++) {
    const sp = sampleCorridorSpot(0.1, 56, 118, 185);
    if (sp) cypressSpots.push({ ...sp, sc: 0.78 + rand() * 0.48 });
  }

  const oliveTints = ['#e6ede2', '#dde6d9', '#ebf0e6', '#d8e2d4'];
  const jacTints = ['#f2ebfa', '#e8ddf6', '#f7f1fc', '#e2d6f4'];
  const ficusTints = ['#e2ece0', '#dae6d6', '#e8f0e4'];
  const cypressTints = ['#dfe8df', '#d6e2d8', '#e6eee4'];

  const oliveTree = foliage.buildLeafyStreetTree('olive');
  const jacTree = foliage.buildLeafyStreetTree('jacaranda');
  const ficusTree = foliage.buildLeafyStreetTree('ficus');
  const cypressTree = foliage.buildCypressTree();

  addPairedFoliageInstances('LA_Olive', oliveTree.trunkGeo, oliveTree.trunkMat, oliveTree.canopyGeo, oliveTree.canopyMat, oliveSpots, oliveTints, { sinkY: 0.32 });
  addPairedFoliageInstances('LA_Jacaranda', jacTree.trunkGeo, jacTree.trunkMat, jacTree.canopyGeo, jacTree.canopyMat, jacarandaSpots, jacTints, { sinkY: 0.32 });
  addPairedFoliageInstances('LA_Ficus', ficusTree.trunkGeo, ficusTree.trunkMat, ficusTree.canopyGeo, ficusTree.canopyMat, ficusSpots, ficusTints, { sinkY: 0.32 });
  addPairedFoliageInstances('LA_Cypress', cypressTree.trunkGeo, cypressTree.trunkMat, cypressTree.canopyGeo, cypressTree.canopyMat, cypressSpots, cypressTints, { sinkY: 0.32 });

  // 9B. SAN GORGONIO SPINNING WIND TURBINES (42 turbines, tower+nacelle merged -> 2 InstancedMeshes!)
  const turbineCount = 42;
  const turbineData = [];
  const towerPart = new THREE.CylinderGeometry(0.42, 1.05, 32, 8);
  towerPart.translate(0, 15, 0);
  const nacellePart = new THREE.BoxGeometry(1.5, 1.5, 3.8);
  nacellePart.translate(0, 31, 0);
  const towerGeo = mergeGeometries(THREE, [towerPart, nacellePart]);
  const rotorGeo = buildTurbineRotorGeometry(THREE);

  const turbineWhiteMat = pbr.getMat('brushedSteel', { color: '#f2f1ec', roughness: 0.38, metalness: 0.24 });
  const turbineTowers = new THREE.InstancedMesh(ensureUv1(towerGeo), turbineWhiteMat, turbineCount);
  const turbineRotors = new THREE.InstancedMesh(ensureUv1(rotorGeo), turbineWhiteMat, turbineCount);
  turbineTowers.name = 'SanGorgonio_TurbineTowers';
  turbineRotors.name = 'SanGorgonio_TurbineRotors';
  turbineTowers.castShadow = true;

  for (let i = 0; i < turbineCount; i++) {
    const mile = lerp(78, 116, i / (turbineCount - 1)) + (rand() - 0.5) * 1.4;
    const u = getTFromMile(mile);
    const frame = getFrameAtT(u);
    const side = i % 2 === 0 ? -1 : 1;
    const lat = side * (34 + (i % 4) * 26 + rand() * 18);
    const wx = frame.pos.x + frame.right.x * lat;
    const wz = frame.pos.z + frame.right.z * lat;
    const scale = 0.86 + rand() * 0.44;
    const minY = sampleMinSurfaceY(wx, wz, 2.2 * scale);
    const yaw = -Math.PI * 0.45 + (rand() - 0.5) * 0.25;

    const baseY = minY - 1.5;
    dummy.position.set(wx, baseY, wz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    turbineTowers.setMatrixAt(i, dummy.matrix);

    const hubY = baseY + 31 * scale;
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
  turbineRotors.instanceMatrix.needsUpdate = true;
  group.add(turbineTowers, turbineRotors);

  // 9C. CALIFORNIA FAN PALMS (Expanded Studio City, LA & Phoenix) + COACHELLA DATE PALMS!
  function addPalmInstances(namePrefix, palmBuilder, spots, tintPalette, castShadow = false) {
    if (!spots.length || !palmBuilder) return;
    const trunks = new THREE.InstancedMesh(palmBuilder.trunkGeo, palmBuilder.trunkMat, spots.length);
    const skirts = new THREE.InstancedMesh(palmBuilder.skirtGeo, palmBuilder.skirtMat, spots.length);
    const crowns = new THREE.InstancedMesh(palmBuilder.crownGeo, palmBuilder.crownMat, spots.length);
    trunks.name = `${namePrefix}_Trunks`;
    skirts.name = `${namePrefix}_Skirts`;
    crowns.name = `${namePrefix}_Crowns`;
    trunks.castShadow = castShadow;
    trunks.receiveShadow = true;
    crowns.castShadow = castShadow;
    crowns.receiveShadow = true;

    spots.forEach((p, idx) => {
      const yaw = rand() * Math.PI * 2;
      const baseMinY = p.isSidewalk ? p.wy : sampleMinSurfaceY(p.wx, p.wz, 0.95);
      const baseY = baseMinY - 0.35;
      dummy.position.set(p.wx, baseY, p.wz);
      dummy.rotation.set(p.lean, yaw, p.lean * 0.5);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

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
  // Iconic tall California Fan Palms lining ALL of expanded Studio City Ventura Blvd (d = -118..328)!
  for (let d = -118; d <= 328; d += 22) {
    if (nearScCross(d)) continue;
    const f = d < 0
      ? { pos: startFrame.pos.clone().addScaledVector(startFlatTan, d), right: startFlatRight }
      : getFrameAtT(clamp(d / totalLen, 0, 1));
    for (const side of [-1, 1]) {
      const lat = side * (halfRoad + 11.4);
      const wx = f.pos.x + f.right.x * lat;
      const wz = f.pos.z + f.right.z * lat;
      if (isNearHighwaySign(wx, wz, 2.5)) continue;
      fanPalmSpots.push({ wx, wy: f.pos.y, wz, h: 14.2 + rand() * 4.8, lean: (rand() - 0.5) * 0.08, isSidewalk: true });
    }
  }
  // Burbank / Glendale / Pasadena freeway edge palms
  for (let m = 10.5; m <= 58.0; m += 3.2) {
    const f = getPointAtMile(m);
    for (const side of [-1, 1]) {
      const lat = side * (halfRoad + 7.2);
      const wx = f.pos.x + f.right.x * lat;
      const wz = f.pos.z + f.right.z * lat;
      if (isNearHighwaySign(wx, wz, 4.0)) continue;
      fanPalmSpots.push({ wx, wy: sampleSurfaceY(wx, wz), wz, h: 13.5 + rand() * 5.2, lean: (rand() - 0.5) * 0.09 });
    }
  }
  for (let i = 0; i < 85; i++) {
    const sp = sampleCorridorSpot(0.4, 62, 118, 175);
    if (sp) fanPalmSpots.push({ ...sp, h: 13.2 + rand() * 6.5, lean: (rand() - 0.5) * 0.11 });
  }
  for (let m = 376; m <= 391.5; m += 1.9) {
    const frame = getPointAtMile(m);
    if (frame.pos.x > phoenixHubOrigin.x - PHOENIX_CAMPUS_HALF - 10) break;
    const localHalf = getHalfRoadAtMile(m);
    for (const side of [-1, 1]) {
      const lat = side * (localHalf + 5.6);
      const wx = frame.pos.x + frame.right.x * lat;
      const wz = frame.pos.z + frame.right.z * lat;
      if (isNearHighwaySign(wx, wz, 3.0)) continue;
      fanPalmSpots.push({ wx, wy: sampleSurfaceY(wx, wz), wz, h: 12.8 + rand() * 1.6, lean: side * 0.04 });
    }
  }

  const datePalmSpots = [];
  for (let i = 0; i < 105; i++) {
    const sp = sampleCorridorSpot(114, 156, 18, 86);
    if (sp) datePalmSpots.push({ ...sp, h: 10.4 + rand() * 5.2, lean: (rand() - 0.5) * 0.09 });
  }

  const fanPalmBuilder = foliage.buildCaliforniaFanPalm();
  const datePalmBuilder = foliage.buildDatePalm();
  addPalmInstances('CaliforniaFanPalms', fanPalmBuilder, fanPalmSpots, ['#ecf3e6', '#e3ecd9', '#f5f8f0', '#dde8d5'], true);
  addPalmInstances('CoachellaDatePalms', datePalmBuilder, datePalmSpots, ['#eaf2e6', '#e2ebe0', '#f4f8f0', '#dce6d8'], false);

  // 9D. ~555 12-RIBBED PLEATED SAGUARO CACTI (3 rich variants, deeply grounded via sampleMinSurfaceY - 0.35!)
  const saguaroTints = ['#edf3e8', '#e4eee0', '#f4f8ef', '#dee8da'];
  const saguaroVariantSpecs = [
    { variant: 0, count: 205, blossoms: true, castShadow: true },
    { variant: 1, count: 185, blossoms: true, castShadow: true },
    { variant: 3, count: 165, blossoms: false, castShadow: false }
  ];

  for (const cfg of saguaroVariantSpecs) {
    const spots = [];
    let guard = 0;
    while (spots.length < cfg.count && guard < cfg.count * 5) {
      guard++;
      const minM = rand() < 0.12 ? 248 : 266;
      const maxM = 385;
      const sp = sampleCorridorSpot(minM, maxM, 17.0, 175);
      if (sp) spots.push(sp);
    }

    const sag = foliage.buildRibbedSaguaro(cfg.variant);
    const sMesh = new THREE.InstancedMesh(sag.geometry, sag.material, spots.length);
    sMesh.name = `RibbedSaguaro_v${cfg.variant}`;
    sMesh.castShadow = cfg.castShadow;
    sMesh.receiveShadow = true;

    const fMesh = cfg.blossoms ? new THREE.InstancedMesh(sag.flowerGeo, sag.flowerMat, spots.length) : null;
    if (fMesh) fMesh.name = `SaguaroBlossoms_v${cfg.variant}`;

    spots.forEach((sp, i) => {
      const sc = 0.76 + rand() * 0.64;
      const minY = sampleMinSurfaceY(sp.wx, sp.wz, 0.85 * sc);
      dummy.position.set(sp.wx, minY - 0.35, sp.wz);
      dummy.rotation.set((rand() - 0.5) * 0.05, rand() * Math.PI * 2, (rand() - 0.5) * 0.05);
      dummy.scale.set(sc * (0.93 + rand() * 0.14), sc, sc * (0.93 + rand() * 0.14));
      dummy.updateMatrix();
      sMesh.setMatrixAt(i, dummy.matrix);
      if (fMesh) fMesh.setMatrixAt(i, dummy.matrix);

      instColor.set(saguaroTints[i % saguaroTints.length]);
      sMesh.setColorAt(i, instColor);
    });
    sMesh.instanceMatrix.needsUpdate = true;
    if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
    group.add(sMesh);
    if (fMesh) {
      fMesh.instanceMatrix.needsUpdate = true;
      group.add(fMesh);
    }
  }

  // 9E. OCOTILLO, BARREL CACTUS, CREOSOTE, BUNCHGRASS & STRATIFIED DESERT BOULDERS
  const desertFlora = foliage.buildDesertScrubAndRocks();

  const ocotilloSpots = [];
  for (let i = 0; i < 165; i++) {
    const sp = sampleCorridorSpot(248, 384, 17, 102);
    if (sp) ocotilloSpots.push(sp);
  }
  if (ocotilloSpots.length > 0 && desertFlora.ocotillo) {
    const ocCanes = new THREE.InstancedMesh(desertFlora.ocotillo.caneGeo, desertFlora.ocotillo.caneMat, ocotilloSpots.length);
    const ocTips = new THREE.InstancedMesh(desertFlora.ocotillo.tipGeo, desertFlora.ocotillo.tipMat, ocotilloSpots.length);
    ocCanes.name = 'DesertOcotillo_Canes';
    ocTips.name = 'DesertOcotillo_Tips';
    ocotilloSpots.forEach((sp, i) => {
      const sc = 0.78 + rand() * 0.58;
      const minY = sampleMinSurfaceY(sp.wx, sp.wz, 0.65 * sc);
      dummy.position.set(sp.wx, minY - 0.25, sp.wz);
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

  const barrelSpots = [];
  for (let i = 0; i < 235; i++) {
    const sp = sampleCorridorSpot(118, 384, 16.5, 86);
    if (sp) barrelSpots.push(sp);
  }
  if (barrelSpots.length > 0 && desertFlora.barrelCactus) {
    const barrelMesh = new THREE.InstancedMesh(desertFlora.barrelCactus.geo, desertFlora.barrelCactus.mat, barrelSpots.length);
    barrelMesh.name = 'DesertBarrelCactus';
    barrelMesh.receiveShadow = true;
    barrelSpots.forEach((sp, i) => {
      const sc = 0.68 + rand() * 0.78;
      const minY = sampleMinSurfaceY(sp.wx, sp.wz, 0.60 * sc);
      dummy.position.set(sp.wx, minY - 0.22, sp.wz);
      dummy.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.35), sc);
      dummy.updateMatrix();
      barrelMesh.setMatrixAt(i, dummy.matrix);
      instColor.set(i % 2 === 0 ? '#eef4e4' : '#e4ecd8');
      barrelMesh.setColorAt(i, instColor);
    });
    barrelMesh.instanceMatrix.needsUpdate = true;
    if (barrelMesh.instanceColor) barrelMesh.instanceColor.needsUpdate = true;
    group.add(barrelMesh);
  }

  const creosoteSpots = [];
  for (let i = 0; i < 380; i++) {
    const sp = sampleCorridorSpot(66, 385, 16.5, 126);
    if (sp) creosoteSpots.push({ ...sp, river: false });
  }
  for (let i = 0; i < 65; i++) {
    const zOff = (rand() - 0.5) * 340;
    const bankSide = rand() < 0.5 ? -1 : 1;
    const xBank = bankSide * (riverWidth * 0.5 + 4 + rand() * 24);
    const rot = Math.atan2(borderFrame.right.x, borderFrame.right.z);
    const wx = borderFrame.pos.x + xBank * Math.cos(rot) + zOff * Math.sin(rot);
    const wz = borderFrame.pos.z - xBank * Math.sin(rot) + zOff * Math.cos(rot);
    if (Math.abs(zOff) > 16) {
      creosoteSpots.push({ wx, wy: sampleMinSurfaceY(wx, wz, 1.0), wz, mile: 240.6, river: true });
    }
  }
  if (creosoteSpots.length > 0 && desertFlora.creosote) {
    const creosoteMesh = new THREE.InstancedMesh(desertFlora.creosote.geo, desertFlora.creosote.mat, creosoteSpots.length);
    creosoteMesh.name = 'DesertCreosoteScrub';
    creosoteMesh.receiveShadow = true;
    creosoteSpots.forEach((sp, i) => {
      const sc = sp.river ? 1.35 + rand() * 1.45 : 0.72 + rand() * 0.95;
      const minY = sampleMinSurfaceY(sp.wx, sp.wz, 0.95 * sc);
      dummy.position.set(sp.wx, minY - 0.28, sp.wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.8 + rand() * 0.35), sc);
      dummy.updateMatrix();
      creosoteMesh.setMatrixAt(i, dummy.matrix);
      if (sp.river) instColor.set('#c8e4c8');
      else instColor.set(i % 2 === 0 ? '#ebeada' : '#e3e0cc');
      creosoteMesh.setColorAt(i, instColor);
    });
    creosoteMesh.instanceMatrix.needsUpdate = true;
    if (creosoteMesh.instanceColor) creosoteMesh.instanceColor.needsUpdate = true;
    group.add(creosoteMesh);
  }

  const grassSpots = [];
  for (let i = 0; i < 420; i++) {
    const sp = sampleCorridorSpot(68, 385, 16.0, 96);
    if (sp) grassSpots.push(sp);
  }
  if (grassSpots.length > 0 && desertFlora.grassTuft) {
    const grassMesh = new THREE.InstancedMesh(desertFlora.grassTuft.geo, desertFlora.grassTuft.mat, grassSpots.length);
    grassMesh.name = 'DesertBunchgrass';
    grassMesh.receiveShadow = true;
    grassSpots.forEach((sp, i) => {
      const sc = 0.75 + rand() * 0.95;
      const minY = sampleMinSurfaceY(sp.wx, sp.wz, 0.55 * sc);
      dummy.position.set(sp.wx, minY - 0.22, sp.wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.4), sc);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
      instColor.set(sp.mile < 120 ? '#e4e6ce' : '#f0e6d2');
      grassMesh.setColorAt(i, instColor);
    });
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    group.add(grassMesh);
  }

  // 9G. STRATIFIED RED-ROCK MESAS (42 varied stepped mesas in 1 InstancedMesh, sunk deep below footprint minY!)
  const mesaMat = pbr.getMat('sandstoneStriated', {
    color: '#c87e58',
    repeat: [2.2, 1.4],
    roughness: 0.90,
    metalness: 0.02
  });
  {
    const mesaSpots = [];
    const target = 42;
    let guard = 0;
    while (mesaSpots.length < target && guard < 280) {
      guard++;
      const minM = rand() < 0.2 ? 155 : 255;
      const maxM = 374;
      const sp = sampleCorridorSpot(minM, maxM, 102, 250);
      if (sp) mesaSpots.push(sp);
    }
    const mesaGeo = buildMesaGeometry(THREE, 1);
    const mesaInst = new THREE.InstancedMesh(mesaGeo, mesaMat, mesaSpots.length);
    mesaInst.name = 'RedRockMesas_v0';
    mesaInst.receiveShadow = true;

    mesaSpots.forEach((sp, i) => {
      const sx = 0.72 + rand() * 1.18;
      const sy = 0.65 + rand() * 1.25;
      const sz = 0.72 + rand() * 1.18;
      const baseR = Math.max(sx, sz) * 45;
      const minY = sampleMinSurfaceY(sp.wx, sp.wz, baseR);
      dummy.position.set(sp.wx, minY - 6.0, sp.wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesaInst.setMatrixAt(i, dummy.matrix);
    });
    mesaInst.instanceMatrix.needsUpdate = true;
    group.add(mesaInst);
  }

  // 9H. WEATHERED STRATIFIED DESERT & FOOTHILL BOULDERS (ZERO FLOATING ROCKS GUARANTEED!)
  //     Every rock samples 9-point barycentric minY across its full base radius AND embeds minY - 0.50 * sy
  //     (combined with foliage-pro desertRock downward skirt y in [-0.46, +0.96], bottom hits minY - 0.96 * sy!)
  const boulderSpots = [];
  for (let i = 0; i < 240; i++) {
    const sp = sampleCorridorSpot(70, 384, 17, 140);
    if (sp) boulderSpots.push(sp);
  }
  if (boulderSpots.length > 0 && desertFlora.desertRock) {
    const boulderMesh = new THREE.InstancedMesh(desertFlora.desertRock.geo, desertFlora.desertRock.mat, boulderSpots.length);
    boulderMesh.name = 'DesertBoulders';
    boulderMesh.castShadow = true;
    boulderMesh.receiveShadow = true;
    boulderSpots.forEach((sp, i) => {
      const sc = 0.65 + rand() * 1.95;
      const sx = sc * (1.0 + rand() * 0.35);
      const sy = sc * (0.68 + rand() * 0.30);
      const sz = sc * (0.90 + rand() * 0.30);
      const baseR = Math.max(sx, sz) * 1.25;
      const minY = sampleMinSurfaceY(sp.wx, sp.wz, baseR);

      dummy.position.set(sp.wx, minY - 0.50 * sy, sp.wz);
      dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      boulderMesh.setMatrixAt(i, dummy.matrix);
      instColor.set(sp.mile > 260 ? '#ddbca6' : '#ded2c2');
      boulderMesh.setColorAt(i, instColor);
    });
    boulderMesh.instanceMatrix.needsUpdate = true;
    if (boulderMesh.instanceColor) boulderMesh.instanceColor.needsUpdate = true;
    group.add(boulderMesh);
  }

  // 9I. DOME ROCK ORANGE 1-LANE CONSTRUCTION CONES (Mi 245.6 -> 249.4)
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
  coneMesh.name = 'DomeRockWorkZoneCones';
  for (let i = 0; i < coneCount; i++) {
    const frac = i / (coneCount - 1);
    const mile = lerp(245.6, 249.4, frac);
    const frame = getPointAtMile(mile);
    const taper = smoothstep(0, 0.16, frac) * (1 - smoothstep(0.84, 1.0, frac));
    const lat = lerp(-(halfRoad - 1.2), -1.4, taper);
    dummy.position.set(frame.pos.x + frame.right.x * lat, frame.pos.y, frame.pos.z + frame.right.z * lat);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    coneMesh.setMatrixAt(i, dummy.matrix);
  }
  coneMesh.instanceMatrix.needsUpdate = true;
  group.add(coneMesh);

  // --------------------------------------------------------------------------
  // 10. DISTANT ILLUMINATED PHOENIX OUTER SKYLINE (Strictly beyond radius 260!)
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
      towerParts.push(sg);
      const bg = new THREE.SphereGeometry(1.1, 6, 5);
      bg.translate(tx, ty + bh * 0.5 + 16, tz);
      beaconParts.push(bg);
    }
  }
  const skyTowersMesh = new THREE.Mesh(mergeGeometries(THREE, towerParts), towerMat);
  skyTowersMesh.name = 'PhoenixSkylineTowers';
  const skyBeaconsMesh = new THREE.Mesh(mergeGeometries(THREE, beaconParts), beaconMat);
  skyBeaconsMesh.name = 'PhoenixSkylineBeacons';
  skylineGroup.add(skyTowersMesh, skyBeaconsMesh);
  group.add(skylineGroup);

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
      ground: new THREE.Color('#5a5e4a'),
      sunColor: new THREE.Color('#fff2cf'),
      lightColor: new THREE.Color('#fff0d2'),
      lightInt: 1.92,
      hemiSky: new THREE.Color('#a4cfe8'),
      hemiGnd: new THREE.Color('#666756'),
      hemiInt: 1.04,
      fogColor: new THREE.Color('#c8d4d8'),
      fogDensity: 0.00046,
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
      fogDensity: 0.00042,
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
      fogDensity: 0.00056,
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
      fogDensity: 0.00056,
      cloudTint: new THREE.Color('#783a4b'),
      cloudOpacity: 0.34,
      rays: 0.0,
      stars: 0.96,
      sunElev: -0.06,
      sunAzim: 0.18
    }
  ];

  const skyFogColor = new THREE.Color('#c8d4d8');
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
    getRoadWidthAtMile: (mile) => getHalfRoadAtMile(mile) * 2,
    getHighwayInfo,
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
    terrainMesh,
    studioCityGroup,
    sampleTerrainMeshY,
    auditRecords,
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

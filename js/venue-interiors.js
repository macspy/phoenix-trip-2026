// =============================================================================
// site/js/venue-interiors.js
// Full AAA Walk-In 3D Interiors for ALL 6 Phoenix Venues (7 Distinct Spaces)
// Three.js 0.170.0 ESM · Photorealistic PBR + LTC RectAreaLights + Zero-Clip Signs
// Zero PII · Headless Node.js Safe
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

import { createPBRMaterialLibrary, heightCanvasToNormalTexture } from './pbr-materials.js';
import {
  drawFittedText,
  createArchitecturalSignTexture,
  fitCanvasAspect,
  makeSafeCanvas,
} from './sign-factory.js';

// Resilient BufferGeometryUtils.mergeGeometries import (browser importmap + bare Node safe)
let addonMergeGeometries = null;
try {
  const bgu = await import('three/addons/utils/BufferGeometryUtils.js');
  if (typeof bgu?.mergeGeometries === 'function') addonMergeGeometries = bgu.mergeGeometries;
} catch (_err) {
  addonMergeGeometries = null;
}

const INTERIOR_CULL_RADIUS = 95.0;
const VENUE_IDS = ['sonesta', 'hie', 'pcc', 'garage', 'cornish', 'valleybar', 'rally'];

function fallbackMergeGeometries(THREE, geos) {
  if (!Array.isArray(geos) || geos.length === 0) return null;
  if (geos.length === 1) return geos[0].clone();

  const first = geos[0];
  const attrNames = Object.keys(first?.attributes || {});
  if (attrNames.length === 0) return null;

  let totalVerts = 0;
  for (let i = 0; i < geos.length; i++) {
    const pos = geos[i]?.attributes?.position;
    if (!pos) return null;
    totalVerts += pos.count;
  }
  if (totalVerts === 0) return null;

  const merged = new THREE.BufferGeometry();
  for (let a = 0; a < attrNames.length; a++) {
    const name = attrNames[a];
    const refAttr = first.attributes[name];
    const itemSize = refAttr.itemSize;
    const normalized = Boolean(refAttr.normalized);
    const ArrayCtor = refAttr.array?.constructor || Float32Array;
    const out = new ArrayCtor(totalVerts * itemSize);
    let offset = 0;
    for (let i = 0; i < geos.length; i++) {
      const attr = geos[i]?.attributes?.[name];
      if (!attr || attr.itemSize !== itemSize) return null;
      out.set(attr.array, offset);
      offset += attr.array.length;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(out, itemSize, normalized));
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
      if (res) {
        res.computeBoundingBox();
        res.computeBoundingSphere();
        return res;
      }
    } catch (_err) {
      // Fall through to bare-Node safe fallback merger
    }
  }
  return fallbackMergeGeometries(THREE, geos);
}

function normalizeAndBakeGeometry(THREE, mesh, relativeMatrix, {
  needsColor = false,
  bakedColor = null,
  needsUv1 = false,
  uvTransform = null,
  uvAtlasRect = null,
} = {}) {
  const raw = mesh?.geometry;
  if (!raw) return null;
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (g.index) g.setIndex(null);
  if (g.morphAttributes) g.morphAttributes = {};
  if (typeof g.clearGroups === 'function') g.clearGroups();

  g.applyMatrix4(relativeMatrix);

  const posAttr = g.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    g.dispose();
    return null;
  }

  // Flip triangle winding & recompute normals on negative-determinant mirrored transforms
  const det = relativeMatrix.determinant();
  if (det < 0) {
    const flipAttr = (attr) => {
      if (!attr) return;
      const itemSize = attr.itemSize;
      const arr = attr.array;
      for (let i = 0; i + 2 < attr.count; i += 3) {
        const i1 = (i + 1) * itemSize;
        const i2 = (i + 2) * itemSize;
        for (let k = 0; k < itemSize; k++) {
          const tmp = arr[i1 + k];
          arr[i1 + k] = arr[i2 + k];
          arr[i2 + k] = tmp;
        }
      }
      attr.needsUpdate = true;
    };
    flipAttr(posAttr);
    flipAttr(g.getAttribute('uv'));
    flipAttr(g.getAttribute('uv1'));
    flipAttr(g.getAttribute('color'));
    g.computeVertexNormals();
  } else if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }

  const vCount = posAttr.count;
  const ensureFloat32 = (name, itemSize, fillFn) => {
    const existing = g.getAttribute(name);
    if (
      existing &&
      existing.itemSize === itemSize &&
      existing.array instanceof Float32Array &&
      !existing.isInterleavedBufferAttribute
    ) {
      return existing;
    }
    const arr = new Float32Array(vCount * itemSize);
    if (existing) {
      for (let i = 0; i < vCount; i++) {
        if (itemSize >= 1) arr[i * itemSize] = existing.getX(i);
        if (itemSize >= 2) arr[i * itemSize + 1] = existing.getY(i);
        if (itemSize >= 3) arr[i * itemSize + 2] = existing.getZ(i);
      }
    } else if (fillFn) {
      fillFn(arr);
    }
    const attr = new THREE.BufferAttribute(arr, itemSize);
    g.setAttribute(name, attr);
    return attr;
  };

  const pAttr = ensureFloat32('position', 3);
  const pArr = pAttr.array;
  for (let i = 0; i < pArr.length; i++) {
    if (!Number.isFinite(pArr[i])) pArr[i] = 0;
  }

  const nAttr = ensureFloat32('normal', 3, (arr) => {
    for (let i = 0; i < vCount; i++) arr[i * 3 + 1] = 1;
  });
  const nArr = nAttr.array;
  for (let i = 0; i < nArr.length; i += 3) {
    const nx = nArr[i];
    const ny = nArr[i + 1];
    const nz = nArr[i + 2];
    const len = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(len) || len < 1e-6) {
      nArr[i] = 0;
      nArr[i + 1] = 1;
      nArr[i + 2] = 0;
    } else if (Math.abs(len - 1) > 1e-3) {
      nArr[i] = nx / len;
      nArr[i + 1] = ny / len;
      nArr[i + 2] = nz / len;
    }
  }

  const uvAttr = ensureFloat32('uv', 2);
  if (uvAtlasRect) {
    const uArr = uvAttr.array;
    const { u0, u1, vBot, vTop } = uvAtlasRect;
    const du = u1 - u0;
    const dv = vTop - vBot;
    for (let i = 0; i < vCount; i++) {
      const u = Math.max(0, Math.min(1, Number.isFinite(uArr[i * 2]) ? uArr[i * 2] : 0));
      const v = Math.max(0, Math.min(1, Number.isFinite(uArr[i * 2 + 1]) ? uArr[i * 2 + 1] : 0));
      uArr[i * 2] = u0 + u * du;
      uArr[i * 2 + 1] = vBot + v * dv;
    }
    uvAttr.needsUpdate = true;
  } else if (uvTransform) {
    const uArr = uvAttr.array;
    const { rx = 1, ry = 1, ox = 0, oy = 0 } = uvTransform;
    if (rx !== 1 || ry !== 1 || ox !== 0 || oy !== 0) {
      for (let i = 0; i < vCount; i++) {
        uArr[i * 2] = uArr[i * 2] * rx + ox;
        uArr[i * 2 + 1] = uArr[i * 2 + 1] * ry + oy;
      }
      uvAttr.needsUpdate = true;
    }
  }

  const allowed = new Set(['position', 'normal', 'uv']);
  if (needsUv1) {
    allowed.add('uv1');
    const existingUv1 = g.getAttribute('uv1');
    if (!existingUv1) {
      g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(uvAttr.array), 2));
    } else {
      ensureFloat32('uv1', 2);
    }
  }
  if (needsColor) {
    allowed.add('color');
    const existingCol = g.getAttribute('color');
    const cr = bakedColor ? bakedColor.r : 1;
    const cg = bakedColor ? bakedColor.g : 1;
    const cb = bakedColor ? bakedColor.b : 1;
    const colArr = new Float32Array(vCount * 3);
    if (existingCol) {
      for (let i = 0; i < vCount; i++) {
        colArr[i * 3] = existingCol.getX(i) * cr;
        colArr[i * 3 + 1] = existingCol.getY(i) * cg;
        colArr[i * 3 + 2] = existingCol.getZ(i) * cb;
      }
    } else {
      for (let i = 0; i < vCount; i++) {
        colArr[i * 3] = cr;
        colArr[i * 3 + 1] = cg;
        colArr[i * 3 + 2] = cb;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  }

  for (const attrName of Object.keys(g.attributes)) {
    if (!allowed.has(attrName)) {
      g.deleteAttribute(attrName);
    }
  }

  return g;
}

/**
 * Packs a venue's static single-sheet CanvasTextures into a crisp shelf-packed atlas
 * (4px padding + 2px edge bleed extrusion + exact flipY UV remapping).
 */
function buildVenueSignAtlas(THREE, uniqueTexList, disposables) {
  if (!uniqueTexList || uniqueTexList.length === 0) return null;
  if (uniqueTexList.length === 1) {
    const tex = uniqueTexList[0];
    const rects = new Map();
    rects.set(tex, { u0: 0, u1: 1, vBot: 0, vTop: 1 });
    return { tex, rects, isAtlas: false };
  }

  const MAX_DIM = 2048;
  const PAD = 4;
  const BLEED = 2;

  const items = uniqueTexList.map((tex) => {
    const img = tex.image;
    const sw = Math.max(16, Math.round(img?.width || 512));
    const sh = Math.max(16, Math.round(img?.height || 256));
    return { tex, img, sw, sh };
  });
  items.sort((a, b) => b.sh - a.sh || b.sw - a.sw);

  const tryPack = (scale) => {
    let cursorX = 0;
    let cursorY = 0;
    let rowH = 0;
    let usedW = 0;
    const placements = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const pw = Math.max(16, Math.min(MAX_DIM - PAD * 2, Math.round(it.sw * scale)));
      const ph = Math.max(16, Math.min(MAX_DIM - PAD * 2, Math.round(it.sh * scale)));
      const slotW = pw + PAD * 2;
      const slotH = ph + PAD * 2;

      if (cursorX + slotW > MAX_DIM) {
        cursorX = 0;
        cursorY += rowH;
        rowH = 0;
      }
      if (cursorY + slotH > MAX_DIM) return null;

      placements.push({
        tex: it.tex,
        img: it.img,
        sw: it.sw,
        sh: it.sh,
        px: cursorX + PAD,
        py: cursorY + PAD,
        pw,
        ph,
      });
      cursorX += slotW;
      if (cursorX > usedW) usedW = cursorX;
      if (slotH > rowH) rowH = slotH;
    }

    const usedH = cursorY + rowH;
    const snapPow2 = (v) => {
      let p = 256;
      while (p < v && p < MAX_DIM) p *= 2;
      return Math.min(MAX_DIM, p);
    };
    return {
      width: snapPow2(usedW),
      height: snapPow2(usedH),
      placements,
    };
  };

  let packed = null;
  const scales = [1.0, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25];
  for (let i = 0; i < scales.length; i++) {
    packed = tryPack(scales[i]);
    if (packed) break;
  }
  if (!packed) return null;

  const { canvas, ctx } = makeSafeCanvas(packed.width, packed.height);
  if (typeof ctx.clearRect === 'function') {
    ctx.clearRect(0, 0, packed.width, packed.height);
  }

  const rects = new Map();
  for (let i = 0; i < packed.placements.length; i++) {
    const p = packed.placements[i];
    if (typeof ctx.drawImage === 'function' && p.img) {
      try {
        // Core tile
        ctx.drawImage(p.img, 0, 0, p.sw, p.sh, p.px, p.py, p.pw, p.ph);
        // 2px bleed extrusion along all 4 edges + 4 corners to prevent mipmap seams
        const b = BLEED;
        ctx.drawImage(p.img, 0, 0, p.sw, 1, p.px, p.py - b, p.pw, b);
        ctx.drawImage(p.img, 0, p.sh - 1, p.sw, 1, p.px, p.py + p.ph, p.pw, b);
        ctx.drawImage(p.img, 0, 0, 1, p.sh, p.px - b, p.py, b, p.ph);
        ctx.drawImage(p.img, p.sw - 1, 0, 1, p.sh, p.px + p.pw, p.py, b, p.ph);
        ctx.drawImage(p.img, 0, 0, 1, 1, p.px - b, p.py - b, b, b);
        ctx.drawImage(p.img, p.sw - 1, 0, 1, 1, p.px + p.pw, p.py - b, b, b);
        ctx.drawImage(p.img, 0, p.sh - 1, 1, 1, p.px - b, p.py + p.ph, b, b);
        ctx.drawImage(p.img, p.sw - 1, p.sh - 1, 1, 1, p.px + p.pw, p.py + p.ph, b, b);
      } catch (_err) {
        // Headless mock canvas safe no-op
      }
    }
    const u0 = p.px / packed.width;
    const u1 = (p.px + p.pw) / packed.width;
    const vTop = 1 - p.py / packed.height;
    const vBot = 1 - (p.py + p.ph) / packed.height;
    rects.set(p.tex, { u0, u1, vBot, vTop });
  }

  const atlasTex = new THREE.CanvasTexture(canvas);
  atlasTex.anisotropy = 16;
  if (THREE.SRGBColorSpace) atlasTex.colorSpace = THREE.SRGBColorSpace;
  if (THREE.ClampToEdgeWrapping) {
    atlasTex.wrapS = THREE.ClampToEdgeWrapping;
    atlasTex.wrapT = THREE.ClampToEdgeWrapping;
  }
  atlasTex.needsUpdate = true;
  if (disposables) disposables.push(atlasTex);
  return { tex: atlasTex, rects, isAtlas: true };
}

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
// 2. DETERMINISTIC RNG, SOBEL PBR SURFACE GENERATORS & ZERO-CLIP SIGN TEXTURES
// -----------------------------------------------------------------------------
const FONT_SANS = '"Space Grotesk", "Inter", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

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
  return makeSafeCanvas(w, h).canvas;
}

function finalizeTex(THREE, canvas, {
  repeatX = 1,
  repeatY = 1,
  srgb = true,
  anisotropy = 16,
  tracker = null,
} = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  if (srgb && THREE.SRGBColorSpace) {
    tex.colorSpace = THREE.SRGBColorSpace;
  } else if (!srgb && THREE.NoColorSpace) {
    tex.colorSpace = THREE.NoColorSpace;
  }
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else if (THREE.ClampToEdgeWrapping) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  if (tracker) tracker.push(tex);
  return tex;
}

function buildHeightNormalTex(THREE, heightCanvas, strength, { repeatX = 1, repeatY = 1, tracker = null } = {}) {
  const tex = heightCanvasToNormalTexture(THREE, heightCanvas, strength, {
    anisotropy: 16,
    repeat: [repeatX, repeatY],
  });
  if (tracker && tex) tracker.push(tex);
  return tex;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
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

/**
 * Generates paired Albedo + Sobel Normal + Roughness maps for interior honed
 * travertine / porcelain tile floors so overhead lights & RectAreaLights catch
 * realistic tile bevels and matte grout recesses.
 */
function makeTileFloorPBR(THREE, tracker, {
  base = '#d9c8ae',
  grout = '#9c8a72',
  tiles = 4,
  speckle = true,
  veinColor = 'rgba(135, 108, 76, 0.14)',
  seed = 101,
  repeatX = 4,
  repeatY = 4,
  tileRoughGray = 88,
  groutRoughGray = 225,
  normalStrength = 2.2,
} = {}) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const hCan = makeCanvas(s, s);
  const hCtx = hCan.getContext('2d');
  const rCan = makeCanvas(s, s);
  const rCtx = rCan.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  hCtx.fillStyle = 'rgb(200,200,200)';
  hCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = `rgb(${tileRoughGray},${tileRoughGray},${tileRoughGray})`;
  rCtx.fillRect(0, 0, s, s);

  const step = s / tiles;
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const shade = (rng() - 0.5) * 18;
      ctx.fillStyle = shade >= 0
        ? `rgba(255,250,240,${(shade / 255).toFixed(3)})`
        : `rgba(30,22,14,${(-shade / 255).toFixed(3)})`;
      ctx.fillRect(gx * step + 3, gy * step + 3, step - 6, step - 6);

      const hVal = Math.round(196 + (rng() - 0.5) * 14);
      hCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
      hCtx.fillRect(gx * step + 4, gy * step + 4, step - 8, step - 8);

      const rVal = Math.max(40, Math.min(240, Math.round(tileRoughGray + (rng() - 0.5) * 24)));
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(gx * step + 3, gy * step + 3, step - 6, step - 6);
    }
  }

  if (veinColor) {
    ctx.strokeStyle = veinColor;
    ctx.lineWidth = 2.4;
    hCtx.strokeStyle = 'rgba(162,162,162,0.35)';
    hCtx.lineWidth = 2.0;
    for (let i = 0; i < 28; i++) {
      let vx = rng() * s;
      let vy = rng() * s;
      ctx.beginPath();
      hCtx.beginPath();
      ctx.moveTo(vx, vy);
      hCtx.moveTo(vx, vy);
      for (let k = 0; k < 4; k++) {
        vx += (rng() - 0.5) * 90;
        vy += (rng() - 0.5) * 44;
        ctx.lineTo(vx, vy);
        hCtx.lineTo(vx, vy);
      }
      ctx.stroke();
      hCtx.stroke();
    }
  }

  if (speckle) {
    for (let i = 0; i < 1600; i++) {
      const bright = rng() > 0.48;
      const sx = rng() * s;
      const sy = rng() * s;
      const sz = 1.5 + rng() * 3.0;
      ctx.fillStyle = bright ? 'rgba(255,252,245,0.12)' : 'rgba(28,24,20,0.11)';
      ctx.fillRect(sx, sy, sz, sz);
      if (i % 3 === 0) {
        hCtx.fillStyle = bright ? 'rgba(218,218,218,0.22)' : 'rgba(155,155,155,0.24)';
        hCtx.fillRect(sx, sy, sz, sz);
      }
    }
  }

  // Beveled grout joints (albedo + deep height recess + high matte roughness)
  ctx.strokeStyle = grout;
  ctx.lineWidth = 4;
  hCtx.strokeStyle = 'rgb(70,70,70)';
  hCtx.lineWidth = 6;
  rCtx.strokeStyle = `rgb(${groutRoughGray},${groutRoughGray},${groutRoughGray})`;
  rCtx.lineWidth = 6;
  for (let i = 0; i <= tiles; i++) {
    const pos = Math.round(i * step);
    for (const target of [ctx, hCtx, rCtx]) {
      target.beginPath();
      target.moveTo(pos, 0);
      target.lineTo(pos, s);
      target.moveTo(0, pos);
      target.lineTo(s, pos);
      target.stroke();
    }
  }

  return {
    map: finalizeTex(THREE, c, { repeatX, repeatY, srgb: true, tracker }),
    normalMap: buildHeightNormalTex(THREE, hCan, normalStrength, { repeatX, repeatY, tracker }),
    roughnessMap: finalizeTex(THREE, rCan, { repeatX, repeatY, srgb: false, tracker }),
  };
}

/**
 * Generates paired Albedo + Sobel Normal + Roughness maps for polished Sonoran
 * terrazzo with inlaid brass divider strips (PCC North & Central Station Lobby).
 */
function makeTerrazzoPBR(THREE, tracker, {
  base = '#ded8cc',
  chips = ['#9b7d5e', '#c68a4d', '#54737e', '#f5f1e6', '#3d464d', '#b86842'],
  repeatX = 5,
  repeatY = 4,
  seed = 303,
} = {}) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const hCan = makeCanvas(s, s);
  const hCtx = hCan.getContext('2d');
  const rCan = makeCanvas(s, s);
  const rCtx = rCan.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  hCtx.fillStyle = 'rgb(188,188,188)';
  hCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = 'rgb(76,76,76)';
  rCtx.fillRect(0, 0, s, s);

  // Flowing Sonoran terrazzo marble/copper/turquoise aggregate chips
  for (let i = 0; i < 2100; i++) {
    ctx.fillStyle = chips[Math.floor(rng() * chips.length)];
    ctx.globalAlpha = 0.28 + rng() * 0.48;
    const x = rng() * s;
    const y = rng() * s;
    const rx = 1.8 + rng() * 5.2;
    const ry = rx * (0.45 + rng() * 0.65);
    const rot = rng() * Math.PI;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();

    if (i % 4 === 0) {
      const hv = Math.round(176 + rng() * 24);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.beginPath();
      hCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      hCtx.fill();

      const rv = Math.round(52 + rng() * 44);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.beginPath();
      rCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      rCtx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Brass inlay divider grid (slightly raised seam in normal map, polished in roughness)
  ctx.strokeStyle = 'rgba(186, 142, 72, 0.72)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, s - 4, s - 4);
  ctx.beginPath();
  ctx.moveTo(s * 0.5, 0);
  ctx.lineTo(s * 0.5, s);
  ctx.moveTo(0, s * 0.5);
  ctx.lineTo(s, s * 0.5);
  ctx.stroke();

  hCtx.strokeStyle = 'rgb(225,225,225)';
  hCtx.lineWidth = 4;
  hCtx.strokeRect(2, 2, s - 4, s - 4);
  hCtx.beginPath();
  hCtx.moveTo(s * 0.5, 0);
  hCtx.lineTo(s * 0.5, s);
  hCtx.moveTo(0, s * 0.5);
  hCtx.lineTo(s, s * 0.5);
  hCtx.stroke();

  rCtx.strokeStyle = 'rgb(44,44,44)';
  rCtx.lineWidth = 4;
  rCtx.strokeRect(2, 2, s - 4, s - 4);

  return {
    map: finalizeTex(THREE, c, { repeatX, repeatY, srgb: true, tracker }),
    normalMap: buildHeightNormalTex(THREE, hCan, 1.35, { repeatX, repeatY, tracker }),
    roughnessMap: finalizeTex(THREE, rCan, { repeatX, repeatY, srgb: false, tracker }),
  };
}

/**
 * Generates vertical pleated velvet drapery normal map for Valley Bar stage curtains.
 */
function makeVelvetPleatNormal(THREE, tracker) {
  const w = 256;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  for (let x = 0; x < w; x++) {
    const u = (x / w) * Math.PI * 2;
    const pleat = 0.5 + 0.38 * Math.sin(u * 9) + 0.12 * Math.sin(u * 18 + 0.7);
    const v = Math.max(0, Math.min(255, Math.round(pleat * 255)));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 1, h);
  }
  return buildHeightNormalTex(THREE, c, 3.2, { repeatX: 2, repeatY: 1, tracker });
}

/**
 * Aspect-matched high-res Central Station Garage concrete deck texture (`1024x1440`)
 * with crisp auto-fitted painted stencils, expansion joints, oil patina, and emerald chevrons.
 */
function makeGarageDeckTexture(THREE, tracker) {
  const w = 1024;
  const h = 1440;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rng = createRng(411);

  // Troweled architectural concrete deck base
  ctx.fillStyle = '#535861';
  ctx.fillRect(0, 0, w, h);

  // Macro concrete pour patches & subtle tire track wear down center drive lane
  for (let i = 0; i < 42; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const pr = 60 + rng() * 140;
    const g = ctx.createRadialGradient(px, py, 8, px, py, pr);
    const dark = rng() > 0.45;
    g.addColorStop(0, dark ? 'rgba(24,27,32,0.16)' : 'rgba(220,226,234,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  // Dual tire polish tracks along drive lane
  for (const tx of [w * 0.39, w * 0.61]) {
    const tg = ctx.createLinearGradient(tx - 58, 0, tx + 58, 0);
    tg.addColorStop(0, 'rgba(18,20,24,0)');
    tg.addColorStop(0.5, 'rgba(18,20,24,0.22)');
    tg.addColorStop(1, 'rgba(18,20,24,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(tx - 58, 0, 116, h);
  }

  for (let i = 0; i < 3600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.038)' : 'rgba(0,0,0,0.068)';
    ctx.fillRect(rng() * w, rng() * h, 4, 2);
  }

  // Saw-cut concrete expansion joint grid
  ctx.strokeStyle = 'rgba(22,25,30,0.52)';
  ctx.lineWidth = 4;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo((w / 4) * i, 0);
    ctx.lineTo((w / 4) * i, h);
    ctx.stroke();
  }
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (h / 6) * i);
    ctx.lineTo(w, (h / 6) * i);
    ctx.stroke();
  }

  // Crisp bright parking stall lines & entry lane striping
  ctx.fillStyle = '#e7edf2';
  ctx.fillRect(76, 28, 16, h - 56);
  ctx.fillRect(w - 92, 28, 16, h - 56);

  // Reserved stall boxes on rear-left & rear-right
  ctx.strokeStyle = '#1ee68a';
  ctx.lineWidth = 10;
  ctx.strokeRect(118, 96, 300, 480);
  ctx.strokeRect(w - 418, 96, 300, 480);

  // Emerald chevrons guiding forward into the ramp
  ctx.strokeStyle = 'rgba(30, 230, 138, 0.82)';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let cy = 860; cy <= 1220; cy += 150) {
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 102, cy + 54);
    ctx.lineTo(w * 0.5, cy);
    ctx.lineTo(w * 0.5 + 102, cy + 54);
    ctx.stroke();
  }

  // Stenciled reserved stall labels + central deck floor callout (auto-fitted, zero clip!)
  drawFittedText(ctx, 'RESERVED · F-150', 268, 520, 250, 26, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#7dffbe',
  });
  drawFittedText(ctx, 'RESERVED · F-150', w - 268, 520, 250, 26, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#7dffbe',
  });

  drawFittedText(ctx, 'BOOKED: THU–SUN 4×24 HR', w * 0.5, 676, w * 0.80, 48, {
    fontFamily: FONT_SANS,
    weight: '900',
    color: '#1ee68a',
  });
  drawFittedText(ctx, 'CENTRAL STATION · 8\'2" CLEAR', w * 0.5, 740, w * 0.78, 34, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#f2f6fa',
  });

  return finalizeTex(THREE, c, { repeatX: 1, repeatY: 1, srgb: true, tracker });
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
  return finalizeTex(THREE, c, { repeatX, repeatY, srgb: true, tracker });
}

/**
 * Zero-clip architectural sign texture wrapper routed 100% through `./sign-factory.js`
 * (`createArchitecturalSignTexture`), matching mesh aspect ratios automatically when
 * `meshWidth` & `meshHeight` are supplied so ZERO text ever clips or stretches.
 */
function makeSignTexture(THREE, tracker, {
  width = null,
  height = null,
  meshWidth = null,
  meshHeight = null,
  bg = '#11161f',
  bg2 = null,
  border = '#e5a23e',
  bezelColor = '#252c36',
  bezel = true,
  topBarColor = null,
  lines = [],
  title = null,
  subtitle = null,
  footer = null,
  badge = null,
  glow = false,
  paddingX = 0.10,
  paddingY = 0.11,
  emissive = false,
  sheen = true,
  drawUnderlay = null,
  drawOverlay = null,
} = {}) {
  const normalizedLines = Array.isArray(lines)
    ? lines.map((ln) => {
        if (typeof ln === 'string') return { text: ln };
        return {
          ...ln,
          glow: glow || ln.glow ? (ln.glowColor || ln.color || '#ffffff') : null,
        };
      })
    : [];

  const tex = createArchitecturalSignTexture(THREE, {
    width,
    height,
    meshWidth,
    meshHeight,
    bgColor: bg,
    bgColor2: bg2,
    accentColor: border,
    bezelColor,
    bezel,
    topBarColor,
    title,
    subtitle,
    lines: normalizedLines,
    footer,
    badge,
    paddingX,
    paddingY,
    emissive,
    sheen,
    drawUnderlay,
    drawOverlay,
  });
  if (tracker && tex) tracker.push(tex);
  return tex;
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
    const glow = ctx.createLinearGradient(0, sy - 76, 0, sy);
    glow.addColorStop(0, 'rgba(255, 194, 108, 0.04)');
    glow.addColorStop(1, warm ? 'rgba(255, 204, 122, 0.68)' : 'rgba(255, 166, 78, 0.56)');
    ctx.fillStyle = glow;
    ctx.fillRect(16, sy - 76, w - 32, 76);

    for (let bx = 28; bx < w - 36; bx += 26) {
      const bh = 42 + rng() * 24;
      const bw = 14 + rng() * 6;
      ctx.fillStyle = bottlePalette[Math.floor(rng() * bottlePalette.length)];
      ctx.fillRect(bx, sy - bh, bw, bh);
      ctx.fillRect(bx + bw * 0.3, sy - bh - 14, bw * 0.4, 14);
      ctx.fillStyle = 'rgba(255,250,238,0.84)';
      ctx.fillRect(bx + 2, sy - bh * 0.62, bw - 4, bh * 0.28);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(bx + 2, sy - bh + 2, 3, bh - 4);
    }

    ctx.fillStyle = '#331c10';
    ctx.fillRect(10, sy, w - 20, 12);
    ctx.fillStyle = 'rgba(255, 214, 140, 0.35)';
    ctx.fillRect(14, sy + 10, w - 28, 3);
  }

  return finalizeTex(THREE, c, { srgb: true, tracker });
}

function makeDesertRugTexture(THREE, tracker) {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const rng = createRng(808);
  ctx.fillStyle = '#d9c5a7';
  ctx.fillRect(0, 0, s, s);

  // Subtle woven textile crosshatch threads
  for (let i = 0; i < s; i += 4) {
    ctx.fillStyle = i % 8 === 0 ? 'rgba(110, 82, 54, 0.08)' : 'rgba(255, 248, 236, 0.07)';
    ctx.fillRect(0, i, s, 2);
    ctx.fillRect(i, 0, 2, s);
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.08)' : 'rgba(60,40,25,0.08)';
    ctx.fillRect(rng() * s, rng() * s, 3, 2);
  }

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
  return finalizeTex(THREE, c, { srgb: true, tracker });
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

  return finalizeTex(THREE, c, { repeatX: 2, repeatY: 2, srgb: true, tracker });
}

/**
 * Framed Desert Sunset Painting for Sonesta Select Camelback Fireplace Mantel:
 * Real painted Camelback Mountain silhouette, Sonoran golden-hour sky, saguaro
 * cacti, and a subtle brushed-brass lower gallery plaque (zero clipping!).
 */
function makeCamelbackSunsetArtTexture(THREE, tracker) {
  const { width: w, height: h } = fitCanvasAspect(1.62, 0.82, { targetLong: 1280 });
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Layered Sonoran desert golden-hour sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.78);
  sky.addColorStop(0, '#271a38');
  sky.addColorStop(0.28, '#6e2e46');
  sky.addColorStop(0.58, '#cc5a3b');
  sky.addColorStop(0.84, '#f29e4c');
  sky.addColorStop(1, '#ffd98e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Glowing golden desert sun low behind Camelback ridge
  const sunX = w * 0.64;
  const sunY = h * 0.44;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, w * 0.28);
  sunGlow.addColorStop(0, 'rgba(255, 246, 206, 0.96)');
  sunGlow.addColorStop(0.24, 'rgba(255, 198, 108, 0.72)');
  sunGlow.addColorStop(1, 'rgba(255, 130, 56, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  // Distant purple-rose desert ridge
  ctx.fillStyle = '#5a2a3e';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.66);
  ctx.lineTo(w * 0.16, h * 0.56);
  ctx.lineTo(w * 0.34, h * 0.61);
  ctx.lineTo(w * 0.52, h * 0.51);
  ctx.lineTo(w * 0.74, h * 0.58);
  ctx.lineTo(w * 0.90, h * 0.52);
  ctx.lineTo(w, h * 0.59);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Iconic Camelback Mountain silhouette (Praying Monk + hump + ridge)
  ctx.fillStyle = '#331826';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.78);
  ctx.lineTo(w * 0.12, h * 0.69);
  ctx.lineTo(w * 0.22, h * 0.56);
  ctx.lineTo(w * 0.28, h * 0.52); // Camel head
  ctx.lineTo(w * 0.36, h * 0.58);
  ctx.lineTo(w * 0.48, h * 0.42); // Main hump peak
  ctx.lineTo(w * 0.58, h * 0.44);
  ctx.lineTo(w * 0.70, h * 0.60);
  ctx.lineTo(w * 0.85, h * 0.66);
  ctx.lineTo(w, h * 0.74);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Foreground desert bajada + saguaro silhouettes
  ctx.fillStyle = '#1b0e16';
  ctx.fillRect(0, h * 0.78, w, h * 0.22);
  ctx.strokeStyle = '#1b0e16';
  ctx.lineCap = 'round';
  const drawCactus = (cx, baseY, ch, lw) => {
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(cx, baseY);
    ctx.lineTo(cx, baseY - ch);
    ctx.moveTo(cx, baseY - ch * 0.52);
    ctx.lineTo(cx - ch * 0.22, baseY - ch * 0.52);
    ctx.lineTo(cx - ch * 0.22, baseY - ch * 0.80);
    ctx.moveTo(cx, baseY - ch * 0.38);
    ctx.lineTo(cx + ch * 0.20, baseY - ch * 0.38);
    ctx.lineTo(cx + ch * 0.20, baseY - ch * 0.68);
    ctx.stroke();
  };
  drawCactus(w * 0.14, h * 0.84, h * 0.34, 14);
  drawCactus(w * 0.86, h * 0.84, h * 0.30, 12);
  drawCactus(w * 0.78, h * 0.84, h * 0.18, 8);

  // Subtle dark gallery mat & auto-fitted title plaque along bottom edge
  ctx.fillStyle = 'rgba(18, 10, 14, 0.78)';
  ctx.fillRect(0, h * 0.83, w, h * 0.17);
  ctx.strokeStyle = '#d4a44a';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  drawFittedText(ctx, 'CAMELBACK MOUNTAIN · SONORAN GOLDEN HOUR', w * 0.5, h * 0.915, w * 0.82, 32, {
    fontFamily: FONT_SANS,
    weight: '800',
    color: '#ffe5ba',
    letterSpacing: 2,
  });

  return finalizeTex(THREE, c, { srgb: true, tracker });
}

/**
 * 100% Zero-Clip Illuminated Valley Metro Light Rail & Walk Map for Central Station Lobby.
 * Fixed right-edge label clipping (all callout pills auto-fit inside [safeLeft..safeRight]!).
 */
function makeValleyMetroMapTexture(THREE, tracker) {
  const { width: w, height: h } = fitCanvasAspect(3.45, 2.08, { targetLong: 1536 });
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const padX = Math.round(w * 0.06);

  ctx.fillStyle = '#0c1622';
  ctx.fillRect(0, 0, w, h);

  // Header band with strict >= 8% horizontal padding
  const hdrH = Math.round(h * 0.145);
  ctx.fillStyle = '#14263b';
  ctx.fillRect(0, 0, w, hdrH);
  ctx.fillStyle = '#1ee68a';
  ctx.fillRect(0, hdrH - 6, w, 6);

  drawFittedText(ctx, 'CENTRAL STATION · VALLEY METRO & WALK MAP', w * 0.5, hdrH * 0.48, w * 0.84, 48, {
    fontFamily: FONT_SANS,
    weight: '800',
    color: '#ffffff',
  });

  // Downtown Phoenix street grid lines
  const gridTop = hdrH + 28;
  const gridBot = h - Math.round(h * 0.115);
  ctx.strokeStyle = 'rgba(150, 185, 220, 0.20)';
  ctx.lineWidth = 3;
  for (let gx = w * 0.10; gx <= w * 0.90; gx += w * 0.10) {
    ctx.beginPath();
    ctx.moveTo(gx, gridTop);
    ctx.lineTo(gx, gridBot);
    ctx.stroke();
  }
  for (let gy = gridTop + 34; gy < gridBot - 20; gy += (gridBot - gridTop) * 0.20) {
    ctx.beginPath();
    ctx.moveTo(w * 0.06, gy);
    ctx.lineTo(w * 0.94, gy);
    ctx.stroke();
  }

  // Valley Metro Light Rail Line A (Blue) & Line B (Orange)
  const railX = w * 0.21;
  const railMidY = h * 0.54;
  ctx.strokeStyle = '#2596ff';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(railX, gridTop + 12);
  ctx.lineTo(railX, railMidY);
  ctx.lineTo(w * 0.88, railMidY);
  ctx.stroke();

  ctx.strokeStyle = '#ff8a3d';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(railX + 16, gridTop + 12);
  ctx.lineTo(railX + 16, gridBot - 16);
  ctx.stroke();

  // 6-Minute Walk Path: Central Station -> Polk -> 3rd St -> PCC North
  const csX = railX + 8;
  const csY = h * 0.34;
  const pccX = w * 0.52;
  const pccY = h * 0.49;
  ctx.strokeStyle = '#1ee68a';
  ctx.lineWidth = 11;
  ctx.setLineDash([22, 14]);
  ctx.beginPath();
  ctx.moveTo(csX, csY);
  ctx.lineTo(pccX, csY);
  ctx.lineTo(pccX, pccY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Landmarks with clean auto-fitted pill labels strictly inside safeRight!
  const pts = [
    { x: csX, y: csY, col: '#1ee68a', label: 'YOU ARE HERE · CENTRAL STATION (8\'2" BOOKED)', side: 'right' },
    { x: pccX, y: pccY, col: '#f5b041', label: 'PCC NORTH · AMERICAFEST (6-MIN WALK)', side: 'right' },
    { x: railX + 8, y: h * 0.68, col: '#ffe135', label: 'CORNISH PASTY (2 AM) & VALLEY BAR', side: 'right' },
    { x: pccX, y: h * 0.79, col: '#ff6e3a', label: 'MORTGAGE MATCHUP CENTER (SAT 4:30 PM)', side: 'right' },
  ];
  const safeRight = w - padX;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    ctx.beginPath();
    ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
    ctx.fillStyle = p.col;
    ctx.fill();
    ctx.strokeStyle = '#0c1622';
    ctx.lineWidth = 5;
    ctx.stroke();

    const pillX = p.x + 28;
    const availW = Math.max(180, safeRight - pillX);
    const pillH = 54;
    drawRoundedRect(ctx, pillX, p.y - pillH * 0.5, availW, pillH, 12);
    ctx.fillStyle = 'rgba(10, 20, 34, 0.88)';
    ctx.fill();
    ctx.strokeStyle = p.col;
    ctx.lineWidth = 3;
    ctx.stroke();

    drawFittedText(ctx, p.label, pillX + 18, p.y, availW - 36, 26, {
      fontFamily: FONT_MONO,
      weight: '800',
      color: '#f4f8fc',
      align: 'left',
      baseline: 'middle',
    });
  }

  // Footer street bar
  ctx.fillStyle = '#09111b';
  ctx.fillRect(0, gridBot + 6, w, h - gridBot - 6);
  drawFittedText(ctx, 'N CENTRAL AVE  ·  W POLK ST  ·  N 3RD ST  ·  E WASHINGTON ST', w * 0.5, (gridBot + h) * 0.52, w * 0.86, 28, {
    fontFamily: FONT_MONO,
    weight: '700',
    color: '#92b4d4',
  });

  // Outer brushed frame border
  ctx.strokeStyle = '#2c3d52';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  return finalizeTex(THREE, c, { srgb: true, tracker });
}

/**
 * High-Res Neon Desert Mural for Valley Bar Speakeasy (matched to 4.6x2.25 mesh, zero clip!).
 */
function makeNeonDesertMuralTexture(THREE, tracker) {
  const { width: w, height: h } = fitCanvasAspect(4.6, 2.25, { targetLong: 1536 });
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Deep brick speakeasy backing
  ctx.fillStyle = '#140911';
  ctx.fillRect(0, 0, w, h);

  // Subtle dark brick texture wash behind neon artwork
  ctx.strokeStyle = 'rgba(72, 28, 46, 0.25)';
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Neon horizon sunset arch
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.66, 24, w * 0.5, h * 0.66, w * 0.34);
  grad.addColorStop(0, 'rgba(255, 110, 56, 0.80)');
  grad.addColorStop(0.5, 'rgba(232, 42, 138, 0.42)');
  grad.addColorStop(1, 'rgba(20, 9, 17, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Glowing neon desert mountain silhouette
  ctx.strokeStyle = '#ff49b0';
  ctx.shadowColor = '#ff49b0';
  ctx.shadowBlur = 24;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(w * 0.05, h * 0.76);
  ctx.lineTo(w * 0.22, h * 0.50);
  ctx.lineTo(w * 0.37, h * 0.67);
  ctx.lineTo(w * 0.52, h * 0.41);
  ctx.lineTo(w * 0.72, h * 0.64);
  ctx.lineTo(w * 0.95, h * 0.49);
  ctx.stroke();

  // Glowing cyan saguaro silhouettes
  ctx.strokeStyle = '#2cf2ff';
  ctx.shadowColor = '#2cf2ff';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  const drawSaguaro = (x, baseY, hgt) => {
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY - hgt);
    ctx.moveTo(x, baseY - hgt * 0.55);
    ctx.lineTo(x - hgt * 0.22, baseY - hgt * 0.55);
    ctx.lineTo(x - hgt * 0.22, baseY - hgt * 0.85);
    ctx.moveTo(x, baseY - hgt * 0.42);
    ctx.lineTo(x + hgt * 0.20, baseY - hgt * 0.42);
    ctx.lineTo(x + hgt * 0.20, baseY - hgt * 0.72);
    ctx.stroke();
  };
  drawSaguaro(w * 0.14, h * 0.83, h * 0.33);
  drawSaguaro(w * 0.86, h * 0.83, h * 0.35);
  ctx.shadowBlur = 0;

  // Iconic YELLOW NEON title & magenta footer — strictly auto-fitted with >= 10% margins!
  drawFittedText(ctx, 'VALLEY BAR', w * 0.5, h * 0.22, w * 0.78, 128, {
    fontFamily: FONT_SANS,
    weight: '900',
    color: '#ffe94a',
    shadowColor: '#ffe135',
    shadowBlur: 30,
  });
  drawFittedText(ctx, '130 N CENTRAL · ROSE ROOM SPEAKEASY · LIVE MUSIC', w * 0.5, h * 0.90, w * 0.82, 38, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#ff78cf',
    shadowColor: '#ff38aa',
    shadowBlur: 18,
  });

  return finalizeTex(THREE, c, { srgb: true, tracker });
}

/**
 * 100% Zero-Clip High-Res Apple Wallet Pass Texture for Fuentes Rally III Pedestal.
 * Aspect matched to 0.76x1.04 mesh (`1024x1408`); every line auto-fitted inside >= 10% margins.
 */
function makeWalletPassTexture(THREE, tracker, { verified = false } = {}) {
  const { width: w, height: h } = fitCanvasAspect(0.76, 1.04, { targetLong: 1408 });
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const safeW = w * 0.80;

  // Obsidian matte wallet pass card
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0d0d12');
  grad.addColorStop(0.55, verified ? '#081f16' : '#1e090d');
  grad.addColorStop(1, '#08080b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Outer glowing architectural border
  ctx.strokeStyle = verified ? '#1ee68a' : '#e0161c';
  ctx.lineWidth = 20;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  // Three crimson / emerald monolith bars (III)
  ctx.fillStyle = verified ? '#1ee68a' : '#e0161c';
  ctx.shadowColor = verified ? '#1ee68a' : '#ff2e2e';
  ctx.shadowBlur = 32;
  const barW = Math.round(w * 0.068);
  const barGap = Math.round(w * 0.135);
  const barTop = Math.round(h * 0.085);
  const barH = Math.round(h * 0.195);
  ctx.fillRect(w * 0.5 - barGap - barW * 0.5, barTop + 26, barW, barH - 26);
  ctx.fillRect(w * 0.5 - barW * 0.5, barTop, barW, barH);
  ctx.fillRect(w * 0.5 + barGap - barW * 0.5, barTop + 26, barW, barH - 26);
  ctx.shadowBlur = 0;

  drawFittedText(ctx, 'FUENTES RALLY III', w * 0.5, h * 0.355, safeW, 64, {
    fontFamily: FONT_SANS,
    weight: '900',
    color: '#f7f5f2',
    letterSpacing: 7,
  });

  drawFittedText(ctx, 'SAT DEC 19 · 8:00–11:59 PM MST', w * 0.5, h * 0.422, safeW, 38, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#ff964f',
  });

  // Live AddToWallet status pill
  const pillX = w * 0.09;
  const pillW = w * 0.82;
  const pillY = h * 0.48;
  const pillH = h * 0.135;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 26);
  ctx.fillStyle = verified ? 'rgba(30, 230, 138, 0.22)' : 'rgba(224, 22, 28, 0.24)';
  ctx.fill();
  ctx.strokeStyle = verified ? '#1ee68a' : '#ff4040';
  ctx.lineWidth = 6;
  ctx.stroke();

  drawFittedText(ctx, verified ? 'PUSH ALERT ARMED ✓' : 'LIVE APPLE WALLET PASS', w * 0.5, pillY + pillH * 0.36, pillW * 0.86, 44, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: verified ? '#6effbc' : '#ffb599',
  });
  drawFittedText(ctx, 'VENUE DROPS 24–72H PRIOR', w * 0.5, pillY + pillH * 0.72, pillW * 0.86, 34, {
    fontFamily: FONT_MONO,
    weight: '700',
    color: '#f2f2f2',
  });

  // Abstract glowing access emblem (NO real QR code!)
  const emY = h * 0.755;
  ctx.strokeStyle = verified ? '#1ee68a' : '#e0161c';
  ctx.lineWidth = 7;
  for (let r = w * 0.068; r <= w * 0.19; r += w * 0.052) {
    ctx.beginPath();
    ctx.arc(w * 0.5, emY, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawFittedText(ctx, 'PAID GA', w * 0.5, emY, w * 0.22, 36, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#ffffff',
  });

  drawFittedText(ctx, 'PHOTO ID REQUIRED · POCKETS ONLY', w * 0.5, h * 0.925, safeW, 32, {
    fontFamily: FONT_MONO,
    weight: '700',
    color: '#b4b8c2',
  });

  return finalizeTex(THREE, c, { srgb: true, tracker });
}

/**
 * 100% Zero-Clip High-Res ParkWhiz Garage Kiosk LCD Display (`1024x800`, matched to 0.46x0.36).
 * Fixes L988 button pill overflow & L969 tight header via strict `drawFittedText` margins.
 */
function makeGarageKioskScreenTexture(THREE, tracker, { verified = false } = {}) {
  const { width: w, height: h } = fitCanvasAspect(0.46, 0.36, { targetLong: 1024 });
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const safeW = w * 0.80;

  ctx.fillStyle = verified ? '#08291b' : '#241808';
  ctx.fillRect(0, 0, w, h);

  // Subtle LCD scanline depth
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < h; y += 8) {
    ctx.fillRect(0, y, w, 2);
  }

  ctx.strokeStyle = verified ? '#1ee68a' : '#ffb020';
  ctx.lineWidth = 18;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  drawFittedText(ctx, 'CENTRAL STATION · W POLK', w * 0.5, h * 0.16, safeW, 56, {
    fontFamily: FONT_SANS,
    weight: '800',
    color: '#ffffff',
  });

  drawFittedText(ctx, verified ? 'PASS VERIFIED ✓' : 'SCAN PARKWHIZ PASS', w * 0.5, h * 0.38, safeW, 64, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: verified ? '#1ee68a' : '#ffbe3d',
  });

  drawFittedText(
    ctx,
    verified ? 'WELCOME TO CENTRAL STATION!' : 'BOOKED THU–SUN (4×24 HR)',
    w * 0.5,
    h * 0.565,
    safeW,
    44,
    {
      fontFamily: FONT_SANS,
      weight: '700',
      color: '#eef5fa',
    }
  );

  // Action pill strictly padded so text NEVER overflows button edges!
  const pillX = w * 0.09;
  const pillW = w * 0.82;
  const pillY = h * 0.69;
  const pillH = h * 0.19;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 24);
  ctx.fillStyle = verified ? '#1ee68a' : '#ffb020';
  ctx.fill();
  drawFittedText(
    ctx,
    verified ? 'GATE OPEN · PROCEED ✓' : '8\'2" CLEAR · TAP [E] TO SCAN',
    w * 0.5,
    pillY + pillH * 0.52,
    pillW * 0.86,
    44,
    {
      fontFamily: FONT_MONO,
      weight: '900',
      color: '#091410',
    }
  );

  return finalizeTex(THREE, c, { srgb: true, tracker });
}

/**
 * High-Res Zero-Clip AmericaFest 2026 Registration Backdrop (`1536x744`, matched to 6.2x3.0 mesh).
 */
function makeAmFestBackdropTexture(THREE, tracker) {
  const { width: w, height: h } = fitCanvasAspect(6.2, 3.0, { targetLong: 1536 });
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const safeW = w * 0.80;

  // Patriotic deep navy -> royal blue gradient with crimson side flares
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#8c141d');
  grad.addColorStop(0.22, '#0f2347');
  grad.addColorStop(0.78, '#0f2347');
  grad.addColorStop(1, '#8c141d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 42; y < h; y += 64) {
    ctx.fillRect(0, y, w, 18);
  }

  ctx.fillStyle = '#d61e2a';
  ctx.fillRect(0, 0, w, 30);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 30, w, 10);
  ctx.fillStyle = '#d61e2a';
  ctx.fillRect(0, h - 30, w, 30);

  drawFittedText(ctx, 'AMERICAFEST 2026', w * 0.5, h * 0.255, safeW, 112, {
    fontFamily: FONT_SANS,
    weight: '900',
    color: '#ffffff',
    shadowColor: 'rgba(130, 195, 255, 0.7)',
    shadowBlur: 22,
  });

  drawFittedText(ctx, 'REGISTRATION & BADGE PICKUP · NORTH BLDG', w * 0.5, h * 0.42, safeW, 46, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#ffd166',
  });

  // Crucial info bar
  const boxX = w * 0.08;
  const boxW = w * 0.84;
  const boxY = h * 0.53;
  const boxH = h * 0.30;
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 22);
  ctx.fillStyle = 'rgba(8, 16, 34, 0.86)';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.stroke();

  drawFittedText(ctx, 'WED EARLY CHECK-IN 1–7 PM MST', w * 0.5, boxY + boxH * 0.32, boxW * 0.88, 44, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#6cf0b3',
  });
  drawFittedText(ctx, 'REG CLOSED SUN · $200 LOST BADGE FEE', w * 0.5, boxY + boxH * 0.70, boxW * 0.88, 42, {
    fontFamily: FONT_MONO,
    weight: '800',
    color: '#ff7b7b',
  });

  return finalizeTex(THREE, c, { srgb: true, tracker });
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
// 4. SHARED PBR MATERIAL LIBRARY, FURNITURE, ARCHITECTURAL SHELL & DOOR FACTORIES
// -----------------------------------------------------------------------------
function createSharedKit(THREE) {
  const disposables = [];
  const track = (item) => {
    if (item) disposables.push(item);
    return item;
  };

  // Shared photorealistic procedural PBR library (do NOT dispose pbrLib globally — shared across modules!)
  const pbr = createPBRMaterialLibrary(THREE);

  const geo = {
    box: track(new THREE.BoxGeometry(1, 1, 1)),
    plane: track(new THREE.PlaneGeometry(1, 1)),
    cyl: track(new THREE.CylinderGeometry(0.5, 0.5, 1, 16)),
    cyl8: track(new THREE.CylinderGeometry(0.5, 0.5, 1, 8)),
    sphere: track(new THREE.SphereGeometry(0.5, 16, 12)),
    cone: track(new THREE.ConeGeometry(0.5, 1, 16, 1, true)),
    ring: track(new THREE.TorusGeometry(0.5, 0.04, 10, 28)),
  };

  const travPBR = makeTileFloorPBR(THREE, disposables, {
    base: '#e1d1b8',
    grout: '#9c8970',
    tiles: 4,
    veinColor: 'rgba(130, 102, 72, 0.17)',
    seed: 105,
    repeatX: 4,
    repeatY: 3,
    tileRoughGray: 86,
    groutRoughGray: 224,
    normalStrength: 2.3,
  });

  const hiePBR = makeTileFloorPBR(THREE, disposables, {
    base: '#dadce0',
    grout: '#9fa4ae',
    tiles: 4,
    veinColor: 'rgba(90, 105, 125, 0.11)',
    seed: 119,
    repeatX: 4,
    repeatY: 3,
    tileRoughGray: 72,
    groutRoughGray: 218,
    normalStrength: 1.9,
  });

  const terraPBR = makeTerrazzoPBR(THREE, disposables, { repeatX: 5, repeatY: 4, seed: 311 });
  const velvetNormal = makeVelvetPleatNormal(THREE, disposables);
  const leatherNorm = pbr?.textures?.darkGraphiteDash?.normalMap || null;
  const leatherRough = pbr?.textures?.darkGraphiteDash?.roughnessMap || null;
  const basaltNorm = pbr?.textures?.darkBasalt?.normalMap || null;
  const garageNorm = pbr?.textures?.concreteGarage?.normalMap || null;
  const garageRough = pbr?.textures?.concreteGarage?.roughnessMap || null;
  const garageAO = pbr?.textures?.concreteGarage?.aoMap || null;

  const mat = {
    // Real Sobel normal/roughness/AO architectural metals from pbr-materials.js
    darkBronze: pbr.createTiledVariant('brushedSteel', 1, 1, {
      color: 0x453125,
      roughness: 0.34,
      metalness: 0.80,
      envMapIntensity: 1.15,
    }),
    brushedSteel: pbr.createTiledVariant('brushedSteel', 2, 2, {
      color: 0xcbd4dc,
      roughness: 0.25,
      metalness: 0.90,
      envMapIntensity: 1.25,
    }),
    chrome: pbr.createTiledVariant('brushedSteel', 1, 1, {
      color: 0xf2f7fc,
      roughness: 0.14,
      metalness: 0.96,
      envMapIntensity: 1.45,
    }),
    brass: pbr.createTiledVariant('brushedCopper', 1, 1, {
      color: 0xe6be68,
      roughness: 0.25,
      metalness: 0.88,
      envMapIntensity: 1.3,
    }),
    copper: pbr.createTiledVariant('brushedCopper', 2, 2, {
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.3,
    }),
    gunmetal: pbr.createTiledVariant('brushedSteel', 2, 2, {
      color: 0x3b404c,
      roughness: 0.36,
      metalness: 0.78,
      envMapIntensity: 1.1,
    }),
    copperTrim: pbr.createTiledVariant('brushedSteel', 1, 1, {
      color: 0xc87d4b,
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.3,
    }),

    // Honed physical quartz & granite countertops catching practical & area light highlights
    quartzWhite: track(new THREE.MeshPhysicalMaterial({
      color: 0xf3f0e8,
      roughness: 0.18,
      metalness: 0.04,
      clearcoat: 0.45,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.2,
    })),
    graniteDark: track(new THREE.MeshPhysicalMaterial({
      color: 0x2d323a,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 0.55,
      clearcoatRoughness: 0.15,
      envMapIntensity: 1.35,
    })),
    matteBlack: track(new THREE.MeshStandardMaterial({
      color: 0x1e222a,
      roughness: 0.48,
      metalness: 0.12,
    })),
    brassAccent: track(new THREE.MeshStandardMaterial({
      color: 0xe6be68,
      roughness: 0.25,
      metalness: 0.88,
    })),
    concreteStep: track(new THREE.MeshStandardMaterial({
      color: 0x8d939c,
      roughness: 0.84,
      metalness: 0.04,
    })),

    // Real Sobel normal/roughness/AO timber finishes from pbr-materials.js
    walnut: pbr.createTiledVariant('woodTimber', 2, 2, {
      color: 0x7c5135,
      roughness: 0.44,
      metalness: 0.05,
      normalScale: [1.05, 1.05],
    }),
    lightOak: pbr.createTiledVariant('woodTimber', 2, 2, {
      color: 0xeed2aa,
      roughness: 0.48,
      metalness: 0.04,
      normalScale: [0.85, 0.85],
    }),
    darkPubWood: pbr.createTiledVariant('woodTimber', 2, 2, {
      color: 0x52301e,
      roughness: 0.48,
      metalness: 0.06,
      normalScale: [1.2, 1.2],
    }),

    // Pebbled leather & upholstery with real micro-grain normal/roughness maps
    leatherCamel: track(new THREE.MeshStandardMaterial({
      color: 0xa4663c,
      roughness: 0.62,
      metalness: 0.04,
      normalMap: leatherNorm,
      roughnessMap: leatherRough,
      normalScale: new THREE.Vector2(0.65, 0.65),
    })),
    leatherRed: track(new THREE.MeshStandardMaterial({
      color: 0x842024,
      roughness: 0.58,
      metalness: 0.05,
      normalMap: leatherNorm,
      roughnessMap: leatherRough,
      normalScale: new THREE.Vector2(0.7, 0.7),
    })),
    leatherCharcoal: track(new THREE.MeshStandardMaterial({
      color: 0x2e323a,
      roughness: 0.60,
      metalness: 0.06,
      normalMap: leatherNorm,
      roughnessMap: leatherRough,
      normalScale: new THREE.Vector2(0.7, 0.7),
    })),
    pillowCream: track(new THREE.MeshPhysicalMaterial({
      color: 0xe9ddc8,
      roughness: 0.88,
      sheen: 0.45,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color(0xfff5e4),
    })),
    pillowTerracotta: track(new THREE.MeshPhysicalMaterial({
      color: 0xb45536,
      roughness: 0.86,
      sheen: 0.55,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xe07e58),
    })),

    // Brand architectural finishes
    formulaBlue: pbr.createTiledVariant('stuccoStudioCity', 2, 2, {
      color: 0x0a63b4,
      roughness: 0.42,
      metalness: 0.10,
      normalScale: [0.35, 0.35],
    }),
    formulaBlueBright: track(new THREE.MeshStandardMaterial({
      color: 0x2692ff,
      emissive: 0x1068d4,
      emissiveIntensity: 1.55,
      roughness: 0.25,
      metalness: 0.15,
    })),

    // Real Sobel normal/roughness/AO architectural walls
    creamStucco: pbr.createTiledVariant('stuccoDesert', 4, 2, {
      color: 0xf4ead8,
      roughness: 0.84,
      normalScale: [0.95, 0.95],
    }),
    crispWhiteWall: pbr.createTiledVariant('stuccoStudioCity', 4, 2, {
      color: 0xf6f7f9,
      roughness: 0.76,
      normalScale: [0.65, 0.65],
    }),
    concreteGray: pbr.createTiledVariant('concreteGarage', 3, 2, {
      color: 0x9aa0a8,
      roughness: 0.82,
      metalness: 0.05,
      normalScale: [1.25, 1.25],
    }),
    splitFaceBlock: pbr.createTiledVariant('splitFaceBlock', 3, 2, {
      color: 0xd4c6b2,
      roughness: 0.86,
      normalScale: [1.25, 1.25],
    }),
    obsidianWall: pbr.createTiledVariant('darkBasalt', 4, 2, {
      color: 0x2a2e38,
      roughness: 0.56,
      metalness: 0.32,
      clearcoat: 0,
      envMapIntensity: 0.28,
      normalScale: [0.35, 0.35],
    }),

    // Physical clearcoat architectural glass from pbr-materials.js
    glassClear: pbr.get('clearcoatGlass', {
      color: 0xd6eef8,
      opacity: 0.34,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.65,
    }),
    glassDark: pbr.get('clearcoatGlass', {
      color: 0x241218,
      opacity: 0.56,
      roughness: 0.09,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.4,
    }),

    // Bloom-ready practical & neon emissive materials
    warmLed: track(new THREE.MeshStandardMaterial({
      color: 0xfff2dc,
      emissive: 0xffd088,
      emissiveIntensity: 1.75,
      roughness: 0.18,
    })),
    coolLed: track(new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      emissive: 0xcce6ff,
      emissiveIntensity: 1.85,
      roughness: 0.18,
    })),
    edisonBulb: track(new THREE.MeshStandardMaterial({
      color: 0xffe2a8,
      emissive: 0xff9f2e,
      emissiveIntensity: 2.45,
      roughness: 0.12,
    })),
    neonPink: track(new THREE.MeshStandardMaterial({
      color: 0xff70cc,
      emissive: 0xff28a4,
      emissiveIntensity: 2.45,
      roughness: 0.12,
    })),
    neonYellow: track(new THREE.MeshStandardMaterial({
      color: 0xfff37a,
      emissive: 0xffde1a,
      emissiveIntensity: 2.35,
      roughness: 0.12,
    })),
    neonCyan: track(new THREE.MeshStandardMaterial({
      color: 0x7ef8ff,
      emissive: 0x1eeaff,
      emissiveIntensity: 2.15,
      roughness: 0.14,
    })),
    crimsonLed: track(new THREE.MeshStandardMaterial({
      color: 0xff3238,
      emissive: 0xe6141a,
      emissiveIntensity: 2.35,
      roughness: 0.16,
    })),
    amberLed: track(new THREE.MeshStandardMaterial({
      color: 0xffcf6e,
      emissive: 0xff9220,
      emissiveIntensity: 2.15,
      roughness: 0.18,
    })),
    emeraldLed: track(new THREE.MeshStandardMaterial({
      color: 0x46ffaa,
      emissive: 0x14dc7e,
      emissiveIntensity: 2.15,
      roughness: 0.18,
    })),
    sprinklerRed: track(new THREE.MeshStandardMaterial({
      color: 0xb62324,
      roughness: 0.34,
      metalness: 0.65,
    })),

    // Velvet & Felt with physical fabric sheen
    feltGreen: track(new THREE.MeshPhysicalMaterial({
      color: 0x16683e,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.55,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0x34a866),
    })),
    velvetRed: track(new THREE.MeshPhysicalMaterial({
      color: 0x7e111c,
      roughness: 0.88,
      metalness: 0.02,
      sheen: 0.9,
      sheenRoughness: 0.52,
      sheenColor: new THREE.Color(0xe03a4e),
      normalMap: velvetNormal,
      normalScale: new THREE.Vector2(1.4, 0.3),
    })),
    screenGlow: track(new THREE.MeshStandardMaterial({
      color: 0x182e46,
      emissive: 0x2c76b6,
      emissiveIntensity: 0.95,
      roughness: 0.18,
    })),

    // Real Sobel normal + roughness + clearcoat floors
    travertineFloor: track(new THREE.MeshPhysicalMaterial({
      map: travPBR.map,
      normalMap: travPBR.normalMap,
      roughnessMap: travPBR.roughnessMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.38,
      metalness: 0.04,
      clearcoat: 0.24,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.1,
    })),
    hieFloor: track(new THREE.MeshPhysicalMaterial({
      map: hiePBR.map,
      normalMap: hiePBR.normalMap,
      roughnessMap: hiePBR.roughnessMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.34,
      metalness: 0.06,
      clearcoat: 0.32,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.15,
    })),
    terrazzoFloor: track(new THREE.MeshPhysicalMaterial({
      map: terraPBR.map,
      normalMap: terraPBR.normalMap,
      roughnessMap: terraPBR.roughnessMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.26,
      metalness: 0.08,
      clearcoat: 0.48,
      clearcoatRoughness: 0.16,
      envMapIntensity: 1.28,
    })),
    pubWoodFloor: pbr.createTiledVariant('woodTimber', 3.5, 3.5, {
      color: 0x764c33,
      roughness: 0.50,
      metalness: 0.05,
      normalScale: [1.15, 1.15],
    }),
    brickWall: pbr.createTiledVariant('redBrickMasonry', 4, 2, {
      roughness: 0.82,
      metalness: 0.03,
      normalScale: [1.45, 1.45],
    }),
    darkBrickWall: pbr.createTiledVariant('redBrickMasonry', 4, 2, {
      color: 0x8f5d54,
      roughness: 0.72,
      metalness: 0.06,
      normalScale: [1.65, 1.65],
      envMapIntensity: 1.15,
    }),
    sandstoneWall: pbr.createTiledVariant('sandstoneStriated', 4, 2, {
      roughness: 0.78,
      metalness: 0.05,
      normalScale: [1.35, 1.35],
    }),
    basaltFloor: pbr.createTiledVariant('darkBasalt', 5, 4, {
      color: 0x3b3e4a,
      roughness: 0.20,
      metalness: 0.36,
      clearcoat: 0.58,
      clearcoatRoughness: 0.15,
      normalScale: [0.9, 0.9],
      envMapIntensity: 1.4,
    }),
    garageDeck: track(new THREE.MeshPhysicalMaterial({
      map: makeGarageDeckTexture(THREE, disposables),
      normalMap: garageNorm,
      roughnessMap: garageRough,
      aoMap: garageAO,
      aoMapIntensity: 0.65,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.66,
      metalness: 0.08,
      clearcoat: 0.18,
      clearcoatRoughness: 0.42,
      envMapIntensity: 1.15,
    })),
    redWhiteStripe: track(new THREE.MeshStandardMaterial({
      map: makeHazardStripeTexture(THREE, disposables, { colorA: '#da1b26', colorB: '#fafaf8', repeatX: 5 }),
      roughness: 0.30,
      metalness: 0.26,
    })),
    yellowBlackStripe: track(new THREE.MeshStandardMaterial({
      map: makeHazardStripeTexture(THREE, disposables, { colorA: '#f2b705', colorB: '#1c1d21', repeatX: 3 }),
      roughness: 0.44,
      metalness: 0.16,
    })),
    desertRug: track(new THREE.MeshPhysicalMaterial({
      map: makeDesertRugTexture(THREE, disposables),
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0xf2e1c6),
    })),
    backlitBarWarm: track(new THREE.MeshStandardMaterial({
      map: makeBacklitBarTexture(THREE, disposables, { warm: true }),
      emissive: 0xffb35c,
      emissiveIntensity: 0.56,
      roughness: 0.36,
    })),
    backlitBarMoody: track(new THREE.MeshStandardMaterial({
      map: makeBacklitBarTexture(THREE, disposables, { warm: false }),
      emissive: 0xff8c3b,
      emissiveIntensity: 0.50,
      roughness: 0.40,
    })),
    greenPlant: track(new THREE.MeshStandardMaterial({ color: 0x3b7a4a, roughness: 0.68, metalness: 0.02 })),
    terracottaPot: pbr.createTiledVariant('stuccoDesert', 1, 1, {
      color: 0xc86442,
      roughness: 0.78,
      metalness: 0.02,
      normalScale: [0.6, 0.6],
    }),
    // Translucent tinted glass materials for 3D bar liquor bottles
    bottleAmber: track(new THREE.MeshPhysicalMaterial({
      color: 0xd98324,
      roughness: 0.10,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.86,
    })),
    bottleEmerald: track(new THREE.MeshPhysicalMaterial({
      color: 0x267e4a,
      roughness: 0.10,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.86,
    })),
    bottleRuby: track(new THREE.MeshPhysicalMaterial({
      color: 0xa22026,
      roughness: 0.12,
      metalness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.86,
    })),
    bottleClear: track(new THREE.MeshPhysicalMaterial({
      color: 0xdfe9f2,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
    })),
    cinnamonRoll: track(new THREE.MeshStandardMaterial({
      color: 0xd99242,
      emissive: 0x5c2d08,
      emissiveIntensity: 0.35,
      roughness: 0.52,
    })),
    icingWhite: track(new THREE.MeshStandardMaterial({
      color: 0xfff8ec,
      roughness: 0.25,
    })),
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

  /**
   * Registers a proximity-gated LTC `THREE.RectAreaLight` inside a venue interior.
   * Starts hidden (`visible = false`); `update()` enables ONLY the closest <= 6
   * visible area lights across all 7 interiors so WebGL2 PBR shaders stay 60 FPS!
   */
  function addAreaLight(parent, anchor, ctx, {
    venueId,
    color = 0xffe4bc,
    intensity = 3.2,
    dayIntensity = null,
    nightIntensity = null,
    width = 3.0,
    height = 1.2,
    x = 0,
    y = 3.2,
    z = 0,
    rx = -Math.PI * 0.5, // local -Z rotated -90° around X shines straight DOWN (-Y)
    ry = 0,
    rz = 0,
    activateRadius = null,
    flicker = false,
    flickerPhase = 0,
  }) {
    if (typeof THREE.RectAreaLight !== 'function') return null;
    const light = new THREE.RectAreaLight(color, intensity, width, height);
    light.position.set(x, y, z);
    light.rotation.set(rx, ry, rz);
    light.visible = false;
    parent.add(light);

    const wp = localToWorldXZ(anchor, x, z);
    const radius = Number.isFinite(activateRadius)
      ? activateRadius
      : Math.max(anchor.width, anchor.depth) * 1.25 + 16;

    const entry = {
      light,
      venueId,
      worldX: wp.x,
      worldZ: wp.z,
      activateRadius: radius,
      day: dayIntensity !== null ? dayIntensity : intensity * 0.85,
      night: nightIntensity !== null ? nightIntensity : intensity * 1.22,
      flicker: Boolean(flicker),
      flickerPhase,
    };
    ctx.areaLights.push(entry);
    return entry;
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
      roughness: 0.30,
      metalness: 0.08,
      side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    }));
    const mesh = new THREE.Mesh(geo.plane, mMat);
    mesh.scale.set(w, h, 1);
    mesh.position.set(x, y, z);
    if (rx || ry) mesh.rotation.set(rx, ry, 0);
    parent.add(mesh);
    return mesh;
  }

  // Crisp glowing illuminated EXIT plaque mounted cleanly above interior doorway lintels
  const exitGreenTex = makeSignTexture(THREE, disposables, {
    meshWidth: 0.72,
    meshHeight: 0.24,
    bg: '#081a12',
    border: '#1ee68a',
    bezelColor: '#1f262e',
    glow: true,
    paddingX: 0.14,
    paddingY: 0.14,
    lines: [{ text: 'EXIT', color: '#4cffad', weight: '900', letterSpacing: 6, glow: true }],
  });
  const exitRedTex = makeSignTexture(THREE, disposables, {
    meshWidth: 0.72,
    meshHeight: 0.24,
    bg: '#1c090c',
    border: '#ff3b44',
    bezelColor: '#22262e',
    glow: true,
    paddingX: 0.14,
    paddingY: 0.14,
    lines: [{ text: 'EXIT', color: '#ff525a', weight: '900', letterSpacing: 6, glow: true }],
  });

  function addExitPlaque(parent, { x = 0, y = 2.98, z = 0, ry = Math.PI, red = false } = {}) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    box(g, 0.78, 0.30, 0.08, mat.gunmetal, 0, 0, 0);
    makeSignMesh(g, 0.72, 0.24, red ? exitRedTex : exitGreenTex, {
      x: 0,
      y: 0,
      z: 0.055,
      emissiveIntensity: 1.45,
    });
    parent.add(g);
    return g;
  }

  // Sculpted 3D backlit spirits bottles lined cleanly along a bar display shelf
  function add3DBottleRow(parent, {
    count = 8,
    span = 2.4,
    x = 0,
    y = 1.45,
    z = 0,
    alongZ = false,
    seed = 77,
  }) {
    const rng = createRng(seed);
    const mats = [mat.bottleAmber, mat.bottleEmerald, mat.bottleRuby, mat.bottleClear];
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? (i / (count - 1) - 0.5) * span : 0;
      const bx = alongZ ? x : x + t;
      const bz = alongZ ? z + t : z;
      const bh = 0.20 + rng() * 0.11;
      const br = 0.036 + rng() * 0.012;
      const bMat = mats[Math.floor(rng() * mats.length)];
      cyl(parent, br, bh, bMat, bx, y + bh * 0.5, bz);
      cyl(parent, br * 0.42, 0.09, bMat, bx, y + bh + 0.045, bz);
      cyl(parent, br * 0.46, 0.025, mat.brass, bx, y + bh + 0.095, bz);
    }
  }

  function addBarstool(parent, x, z, seatMat, frameMat = mat.darkBronze) {
    // Weighted pedestal base + brass floor ring + tapered column + footrest + contoured seat & curved back
    cyl(parent, 0.23, 0.03, frameMat, x, 0.055, z);
    cyl(parent, 0.19, 0.025, mat.brass, x, 0.08, z);
    cyl(parent, 0.034, 0.70, frameMat, x, 0.43, z);
    const ring = new THREE.Mesh(geo.ring, mat.brass);
    ring.scale.set(0.36, 0.36, 0.36);
    ring.position.set(x, 0.29, z);
    ring.rotation.x = Math.PI * 0.5;
    parent.add(ring);
    cyl(parent, 0.215, 0.085, seatMat, x, 0.80, z);
    cyl(parent, 0.225, 0.022, frameMat, x, 0.75, z);
    box(parent, 0.38, 0.22, 0.065, seatMat, x, 0.94, z + 0.175, -0.10, 0, 0);
    box(parent, 0.04, 0.18, 0.03, frameMat, x - 0.12, 0.84, z + 0.18);
    box(parent, 0.04, 0.18, 0.03, frameMat, x + 0.12, 0.84, z + 0.18);
  }

  function addLoungeChair(parent, x, z, ry, fabricMat, woodMat = mat.walnut) {
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    g.rotation.y = ry;
    // Wooden plinth frame + tufted cushion + angled ergonomic backrest + rounded arms + brass ferrules
    box(g, 0.84, 0.08, 0.80, woodMat, 0, 0.25, 0);
    box(g, 0.76, 0.15, 0.76, fabricMat, 0, 0.365, 0.02);
    box(g, 0.76, 0.46, 0.15, fabricMat, 0, 0.65, -0.32, -0.14, 0, 0);
    box(g, 0.11, 0.28, 0.78, fabricMat, -0.39, 0.50, -0.02);
    box(g, 0.11, 0.28, 0.78, fabricMat, 0.39, 0.50, -0.02);
    box(g, 0.13, 0.045, 0.80, woodMat, -0.39, 0.65, -0.02);
    box(g, 0.13, 0.045, 0.80, woodMat, 0.39, 0.65, -0.02);
    // Accent lumbar pillow
    box(g, 0.42, 0.24, 0.10, mat.pillowCream, 0, 0.56, -0.20, -0.22, 0.08, 0);
    const legOff = [[-0.34, -0.32], [0.34, -0.32], [-0.34, 0.32], [0.34, 0.32]];
    for (let i = 0; i < legOff.length; i++) {
      cyl(g, 0.028, 0.22, woodMat, legOff[i][0], 0.13, legOff[i][1]);
      cyl(g, 0.029, 0.04, mat.brass, legOff[i][0], 0.02, legOff[i][1]);
    }
    parent.add(g);
    return g;
  }

  function addSofa(parent, x, z, ry, fabricMat, length = 2.15, woodMat = mat.walnut) {
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    g.rotation.y = ry;
    // Wooden plinth base + 4 tapered legs w/ brass tips
    box(g, length - 0.10, 0.10, 0.76, woodMat, 0, 0.21, 0);
    const lx = length * 0.5 - 0.16;
    for (const [ox, oz] of [[-lx, -0.30], [lx, -0.30], [-lx, 0.30], [lx, 0.30]]) {
      cyl(g, 0.032, 0.16, woodMat, ox, 0.09, oz);
      cyl(g, 0.033, 0.035, mat.brass, ox, 0.018, oz);
    }
    // Split multi-cushion seat & backrest with realistic shadow seams
    const cushions = length >= 2.0 ? 3 : 2;
    const innerW = length - 0.34;
    const cw = innerW / cushions;
    for (let i = 0; i < cushions; i++) {
      const cx = -innerW * 0.5 + cw * (i + 0.5);
      box(g, cw - 0.03, 0.18, 0.80, fabricMat, cx, 0.36, 0.04);
      box(g, cw - 0.03, 0.46, 0.17, fabricMat, cx, 0.67, -0.33, -0.10, 0, 0);
    }
    // Sculpted armrests
    box(g, 0.16, 0.38, 0.86, fabricMat, -length * 0.5 + 0.08, 0.46, 0);
    box(g, 0.16, 0.38, 0.86, fabricMat, length * 0.5 - 0.08, 0.46, 0);
    // Decorative Southwest throw pillows
    box(g, 0.36, 0.32, 0.11, mat.pillowTerracotta, -innerW * 0.36, 0.60, -0.16, -0.18, 0.25, 0.08);
    box(g, 0.34, 0.30, 0.11, mat.pillowCream, innerW * 0.36, 0.59, -0.16, -0.18, -0.25, -0.08);
    parent.add(g);
    return g;
  }

  function addPottedAgave(parent, x, z, scale = 1.0) {
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    g.scale.setScalar(scale);
    // Tiered architectural terracotta planter with rim collar & dark soil bed
    cyl(g, 0.23, 0.42, mat.terracottaPot, 0, 0.21, 0);
    cyl(g, 0.26, 0.06, mat.terracottaPot, 0, 0.43, 0);
    cyl(g, 0.22, 0.02, mat.graniteDark, 0, 0.45, 0);
    // Two-ring 12-frond botanical desert agave rosette
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      box(g, 0.085, 0.54, 0.026, mat.greenPlant, Math.sin(ang) * 0.14, 0.60, Math.cos(ang) * 0.14, 0.55, ang, 0);
    }
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.35;
      box(g, 0.07, 0.44, 0.024, mat.greenPlant, Math.sin(ang) * 0.06, 0.66, Math.cos(ang) * 0.06, 0.24, ang, 0);
    }
    parent.add(g);
    return g;
  }

  function addMonitorSetup(parent, x, y, z, ry = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    box(g, 0.18, 0.018, 0.15, mat.gunmetal, 0, 0.009, 0);
    box(g, 0.04, 0.18, 0.035, mat.brushedSteel, 0, 0.10, -0.02, -0.14, 0, 0);
    box(g, 0.50, 0.31, 0.032, mat.gunmetal, 0, 0.28, 0);
    box(g, 0.46, 0.27, 0.008, mat.screenGlow, 0, 0.28, 0.020);
    // Sleek keyboard & mouse pad on counter in front of screen
    box(g, 0.34, 0.014, 0.12, mat.gunmetal, -0.02, 0.008, 0.16);
    box(g, 0.07, 0.016, 0.10, mat.gunmetal, 0.21, 0.008, 0.16);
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

    // Brushed aluminum floor threshold track strip (flush at y = 0.006)
    box(g, doorWidth + 0.36, 0.012, 0.24, mat.brushedSteel, 0, 0.006, 0);

    // Overhead transom header housing, beveled cornice & vertical jambs
    box(g, doorWidth + 0.40, 0.20, 0.26, frameMat, 0, doorHeight + 0.10, 0);
    box(g, doorWidth + 0.46, 0.045, 0.30, mat.brushedSteel, 0, doorHeight + 0.21, 0);
    box(g, 0.15, doorHeight, 0.26, frameMat, -panelW - 0.105, doorHeight * 0.5, 0);
    box(g, 0.15, doorHeight, 0.26, frameMat, panelW + 0.105, doorHeight * 0.5, 0);

    // Overhead motion sensor pod + live LED indicator
    box(g, 0.44, 0.095, 0.15, mat.gunmetal, 0, doorHeight + 0.22, 0.14);
    const sensorLedMat = track(new THREE.MeshStandardMaterial({
      color: sensorColor,
      emissive: sensorColor,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }));
    const sensorLedMesh = box(g, 0.18, 0.035, 0.04, sensorLedMat, 0, doorHeight + 0.22, 0.22);

    const makeLeaf = (sign) => {
      const leaf = new THREE.Group();
      leaf.position.set(sign * (panelW * 0.5), 0, 0);
      // Clearcoat physical glass pane
      box(leaf, panelW - 0.10, doorHeight - 0.18, 0.036, glassMat, 0, doorHeight * 0.5, 0);
      // Extruded perimeter stile & rails
      box(leaf, panelW, 0.11, 0.072, frameMat, 0, 0.055, 0);
      box(leaf, panelW, 0.095, 0.072, frameMat, 0, doorHeight - 0.048, 0);
      box(leaf, 0.075, doorHeight, 0.072, frameMat, -panelW * 0.5 + 0.038, doorHeight * 0.5, 0);
      box(leaf, 0.075, doorHeight, 0.072, frameMat, panelW * 0.5 - 0.038, doorHeight * 0.5, 0);
      // Mid-height brushed steel architectural safety rail
      box(leaf, panelW - 0.12, 0.055, 0.062, mat.brushedSteel, 0, 1.15, 0);
      // Vertical architectural stainless push/pull handles on inner meeting edge
      const handleX = -sign * (panelW * 0.5 - 0.16);
      cyl(leaf, 0.014, 0.58, mat.chrome, handleX, 1.15, 0.065);
      cyl(leaf, 0.014, 0.58, mat.chrome, handleX, 1.15, -0.065);
      box(leaf, 0.025, 0.025, 0.12, mat.chrome, handleX, 1.40, 0);
      box(leaf, 0.025, 0.025, 0.12, mat.chrome, handleX, 0.90, 0);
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
      sensorLedMesh,
    });
  }

  /**
   * Builds a rich, non-Z-fighting architectural room shell (PBR floor, ceiling with
   * framed recessed troffer housings, baseboards, crown molding, wall pilasters,
   * side walls, front wall with guaranteed >= 2.65m open doorway & threshold casing,
   * rear/west walls solid or with wide open courtyard doorway) AND emits solid
   * wall-only colliders leaving every doorway 100% unobstructed!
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
    addCrown = true,
    addPilasters = true,
    wallThickness = 0.22,
  }) {
    const hw = width * 0.5;
    const hd = depth * 0.5;
    const t = wallThickness;
    const dw = Math.max(2.65, Math.min(doorWidth, width - 1.4));

    // Floor slab (top sits at y = 0.04 to eliminate Z-fighting with exterior ground y = 0)
    box(parent, width, 0.04, depth, floorMat, 0, 0.02, 0);

    // Ceiling + recessed framed architectural troffer fixtures (inset strictly inside cavity!)
    if (addCeiling) {
      box(parent, width, 0.10, depth, ceilingMat, 0, height - 0.05, 0);
      const rows = depth >= 13 ? 3 : 2;
      const cols = width >= 16 ? 3 : 2;
      for (let r = 0; r < rows; r++) {
        const lz = -hd + (depth / (rows + 1)) * (r + 1);
        for (let c = 0; c < cols; c++) {
          const lx = -hw + (width / (cols + 1)) * (c + 1);
          // Dark metal outer troffer bezel housing + glowing recessed diffuser
          box(parent, 1.72, 0.055, 0.46, trimMat, lx, height - 0.115, lz);
          box(parent, 1.54, 0.032, 0.32, ledMat, lx, height - 0.145, lz);
        }
      }
    }

    // Interior warm/cool accent point light (1 clean light per venue keeps FPS high!)
    const ptLight = new THREE.PointLight(lightColor, lightIntensity, Math.max(width, depth) * 1.45, 1.55);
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
        // Baseboards & crown molding strictly outside west doorway!
        box(parent, 0.055, 0.15, sideSegD - 0.08, trimMat, -hw + t + 0.028, 0.115, -segCenter);
        box(parent, 0.055, 0.15, sideSegD - 0.08, trimMat, -hw + t + 0.028, 0.115, segCenter);
        if (addCrown) {
          box(parent, 0.075, 0.12, depth - 0.2, trimMat, -hw + t + 0.038, height - 0.15, 0);
        }
        const lintelH = Math.max(0.45, height - 2.78);
        box(parent, t, lintelH, wdw + 0.1, wallMat, -hw + t * 0.5, height - lintelH * 0.5, 0);
        addLocalCollider(colliders, anchor, -hw - 0.04, -hw + t + 0.04, -hd, -wdw * 0.5 - 0.12, venueId, `${venueId} West North Wall`);
        addLocalCollider(colliders, anchor, -hw - 0.04, -hw + t + 0.04, wdw * 0.5 + 0.12, hd, venueId, `${venueId} West South Wall`);
      } else {
        box(parent, t, height, depth, wallMat, -hw + t * 0.5, height * 0.5, 0);
        box(parent, 0.06, 0.16, depth - 0.24, trimMat, -hw + t + 0.03, 0.12, 0);
        if (addCrown) {
          box(parent, 0.08, 0.13, depth - 0.24, trimMat, -hw + t + 0.04, height - 0.155, 0);
        }
        if (addPilasters && depth >= 7.5) {
          box(parent, 0.07, height - 0.34, 0.16, trimMat, -hw + t + 0.035, height * 0.5, -hd + 0.95);
          box(parent, 0.07, height - 0.34, 0.16, trimMat, -hw + t + 0.035, height * 0.5, hd - 0.95);
        }
        addLocalCollider(colliders, anchor, -hw - 0.04, -hw + t + 0.04, -hd, hd, venueId, `${venueId} Left Wall`);
      }
    }

    if (addRightWall) {
      box(parent, t, height, depth, wallMat, hw - t * 0.5, height * 0.5, 0);
      box(parent, 0.06, 0.16, depth - 0.24, trimMat, hw - t - 0.03, 0.12, 0);
      if (addCrown) {
        box(parent, 0.08, 0.13, depth - 0.24, trimMat, hw - t - 0.04, height - 0.155, 0);
      }
      if (addPilasters && depth >= 7.5) {
        box(parent, 0.07, height - 0.34, 0.16, trimMat, hw - t - 0.035, height * 0.5, -hd + 0.95);
        box(parent, 0.07, height - 0.34, 0.16, trimMat, hw - t - 0.035, height * 0.5, hd - 0.95);
      }
      addLocalCollider(colliders, anchor, hw - t - 0.04, hw + 0.04, -hd, hd, venueId, `${venueId} Right Wall`);
    }

    // Front wall (+Z) with wide open doorway >= 2.65m + baseboards, crown & recessed door casing!
    if (addFrontWall) {
      const sideSegW = Math.max(0.4, (width - dw) * 0.5);
      const segCenter = dw * 0.5 + sideSegW * 0.5;
      box(parent, sideSegW, height, t, wallMat, -segCenter, height * 0.5, hd - t * 0.5);
      box(parent, sideSegW, height, t, wallMat, segCenter, height * 0.5, hd - t * 0.5);
      // Interior baseboards flanking entry piers (stopping strictly short of doorway!)
      if (sideSegW > 0.45) {
        box(parent, sideSegW - 0.14, 0.15, 0.055, trimMat, -segCenter, 0.115, hd - t - 0.028);
        box(parent, sideSegW - 0.14, 0.15, 0.055, trimMat, segCenter, 0.115, hd - t - 0.028);
      }
      if (addCrown) {
        box(parent, width - 0.24, 0.12, 0.075, trimMat, 0, height - 0.15, hd - t - 0.038);
      }
      // Transom lintel above doorway (y = 2.75..height) + recessed doorway casing reveal
      const lintelH = Math.max(0.45, height - 2.78);
      box(parent, dw + 0.1, lintelH, t, wallMat, 0, height - lintelH * 0.5, hd - t * 0.5);
      box(parent, dw + 0.28, 0.10, 0.07, trimMat, 0, 2.77, hd - t - 0.035);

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

    // Rear wall (-Z): either solid or with open courtyard doorway + baseboards & crown molding!
    if (addRearWall) {
      if (rearDoorWidth >= 2.6) {
        const rdw = Math.min(rearDoorWidth, width - 2.0);
        const sideSegW = Math.max(0.4, (width - rdw) * 0.5);
        const segCenter = rdw * 0.5 + sideSegW * 0.5;
        box(parent, sideSegW, height, t, wallMat, -segCenter, height * 0.5, -hd + t * 0.5);
        box(parent, sideSegW, height, t, wallMat, segCenter, height * 0.5, -hd + t * 0.5);
        box(parent, sideSegW - 0.14, 0.15, 0.055, trimMat, -segCenter, 0.115, -hd + t + 0.028);
        box(parent, sideSegW - 0.14, 0.15, 0.055, trimMat, segCenter, 0.115, -hd + t + 0.028);
        if (addCrown) {
          box(parent, width - 0.24, 0.12, 0.075, trimMat, 0, height - 0.15, -hd + t + 0.038);
        }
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
        box(parent, width - 0.24, 0.16, 0.06, trimMat, 0, 0.12, -hd + t + 0.03);
        if (addCrown) {
          box(parent, width - 0.24, 0.13, 0.08, trimMat, 0, height - 0.155, -hd + t + 0.04);
        }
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
    pbr,
    geo,
    mat,
    disposables,
    track,
    box,
    cyl,
    addAreaLight,
    makeSignMesh,
    addExitPlaque,
    add3DBottleRow,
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
  ctx.venueGroups.sonesta = g;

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
    lightColor: 0xffe0b5,
    lightIntensity: 2.0,
  });
  ctx.lights.push({ light: ptLight, venueId: 'sonesta', day: 1.45, night: 2.65 });

  // Coffered walnut architectural ceiling beams & recessed warm soffit accents
  for (let bz = -hd + 1.85; bz <= hd - 1.6; bz += 2.3) {
    kit.box(g, W - 0.52, 0.16, 0.20, kit.mat.walnut, 0, H - 0.18, bz);
  }
  for (let bx = -hw + 2.6; bx <= hw - 2.4; bx += 3.6) {
    kit.box(g, 0.18, 0.14, D - 0.52, kit.mat.walnut, bx, H - 0.18, 0);
  }

  // Signature LTC RectAreaLight #1: Warm coffered-ceiling lobby & Commons Bar wash
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'sonesta',
    color: 0xffdeb0,
    intensity: 3.0,
    dayIntensity: 2.5,
    nightIntensity: 3.6,
    width: 5.2,
    height: 2.4,
    x: 1.8,
    y: H - 0.30,
    z: 0.2,
    rx: -Math.PI * 0.5,
  });

  // Automatic Sliding Glass Entry Doors (+Z Front Porte-Cochère) + Interior EXIT Plaque
  kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
    zLocal: hd - 0.14,
    doorWidth: dw,
    doorHeight: 2.65,
    frameMat: kit.mat.darkBronze,
    sensorColor: 0x1cc5c9,
    venueId: 'sonesta',
    triggerRadius: 3.85,
  });
  kit.addExitPlaque(g, { x: 0, y: 3.04, z: hd - 0.28, ry: Math.PI, red: false });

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
      meshWidth: 2.8,
      meshHeight: 0.68,
      bg: '#16353c',
      bg2: '#1f4952',
      border: '#1cc5c9',
      bezelColor: '#2c221c',
      lines: [
        { text: '← COURTYARD POOL · HOT TUB · FIRE PIT', fontFamily: FONT_MONO, weight: '800', color: '#86f8fa' },
      ],
    });
    kit.makeSignMesh(g, 2.8, 0.68, poolSignTex, {
      x: -hw + 0.30,
      y: 3.22,
      z: 0.0,
      ry: Math.PI * 0.5,
      emissiveIntensity: 0.62,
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
  kit.box(g, deskLen + 0.18, 0.08, deskD + 0.18, kit.mat.quartzWhite, deskX, 1.12, deskZ);
  // Recessed bronze toe-kick & warm LED floor accent strip
  kit.box(g, deskLen - 0.12, 0.09, 0.06, kit.mat.darkBronze, deskX, 0.085, deskZ + deskD * 0.5 + 0.01);
  kit.box(g, deskLen - 0.24, 0.035, 0.04, kit.mat.warmLed, deskX, 0.15, deskZ + deskD * 0.5 + 0.025);
  // Front fluted dark-bronze architectural slats (+Z facing lobby entrance)
  for (let i = -4; i <= 4; i++) {
    kit.box(g, 0.08, 0.88, 0.055, kit.mat.darkBronze, deskX + i * (deskLen * 0.105), 0.62, deskZ + deskD * 0.5 + 0.032);
  }
  // Dual reception monitors, brass bell, brochure stand & RFID keycard encoder
  kit.addMonitorSetup(g, deskX - 1.05, 1.16, deskZ - 0.12, 0);
  kit.addMonitorSetup(g, deskX + 0.05, 1.16, deskZ - 0.12, 0);
  kit.cyl(g, 0.08, 0.06, kit.mat.brass, deskX + 0.65, 1.19, deskZ + 0.26);
  kit.box(g, 0.30, 0.09, 0.24, kit.mat.gunmetal, deskX + 1.18, 1.20, deskZ + 0.18);
  const encoderLedMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0x1cc5c9,
    emissive: 0x1cc5c9,
    emissiveIntensity: 1.55,
    roughness: 0.2,
  }));
  kit.box(g, 0.12, 0.03, 0.14, encoderLedMat, deskX + 1.18, 1.255, deskZ + 0.18);
  ctx.actionHooks.sonestaKeycardMat = encoderLedMat;

  // Backlit Sonesta Select feature wall backing + zero-clip sign on Rear -Z Wall (>= 0.05m proud!)
  kit.box(g, 4.35, 1.48, 0.08, kit.mat.walnut, deskX, 2.45, -hd + 0.25);
  const sonestaSignTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 4.1,
    meshHeight: 1.28,
    bg: '#34231b',
    bg2: '#4d3326',
    border: '#1cc5c9',
    bezelColor: '#3a271c',
    lines: [
      { text: 'SONESTA SELECT', fontFamily: FONT_SANS, weight: '900', color: '#faf4ea' },
      { text: 'PHOENIX CAMELBACK · BILTMORE', fontFamily: FONT_MONO, weight: '800', color: '#58f0f3' },
      { text: '$509–$552 (5 NIGHTS) · FREE OPEN F-150 LOT', fontFamily: FONT_MONO, weight: '700', color: '#f5cb86' },
    ],
  });
  kit.makeSignMesh(g, 4.1, 1.28, sonestaSignTex, {
    x: deskX,
    y: 2.45,
    z: -hd + 0.34,
    emissiveIntensity: 0.58,
  });

  // --- ZONE B: The Commons Lounge Bar (East Wing +X) ---
  const barX = hw - 1.82;
  const barZ = 0.65;
  const barL = Math.min(4.2, D * 0.44);

  kit.box(g, 0.88, 1.08, barL, kit.mat.walnut, barX, 0.58, barZ);
  kit.box(g, 1.08, 0.08, barL + 0.16, kit.mat.quartzWhite, barX - 0.06, 1.15, barZ);
  // Brass footrail along front of Commons Bar
  kit.cyl(g, 0.022, barL - 0.3, kit.mat.brass, barX - 0.52, 0.21, barZ, Math.PI * 0.5, 0, 0);
  // Detailed 3-tap brass draft beer tower + stainless drip tray
  kit.box(g, 0.22, 0.025, 0.46, kit.mat.brushedSteel, barX - 0.10, 1.20, barZ - 0.55);
  kit.cyl(g, 0.052, 0.42, kit.mat.brass, barX + 0.10, 1.39, barZ - 0.55);
  kit.box(g, 0.14, 0.08, 0.36, kit.mat.brass, barX + 0.04, 1.58, barZ - 0.55);
  for (let t = -1; t <= 1; t++) {
    kit.cyl(g, 0.018, 0.16, kit.mat.darkBronze, barX - 0.05, 1.66, barZ - 0.55 + t * 0.11, 0, 0, 0.24);
  }
  // Backlit bottle display cabinet + sculpted 3D glass bottles along shelves flush against east wall
  kit.box(g, 0.34, 2.34, barL - 0.26, kit.mat.walnut, hw - 0.42, 1.92, barZ);
  kit.box(g, 0.04, 2.04, barL - 0.52, kit.mat.backlitBarWarm, hw - 0.61, 1.94, barZ);
  kit.box(g, 0.20, 0.04, barL - 0.50, kit.mat.walnut, hw - 0.68, 1.48, barZ);
  kit.box(g, 0.20, 0.04, barL - 0.50, kit.mat.walnut, hw - 0.68, 2.08, barZ);
  kit.add3DBottleRow(g, { count: 9, span: barL - 0.85, x: hw - 0.69, y: 1.50, z: barZ, alongZ: true, seed: 101 });
  kit.add3DBottleRow(g, { count: 8, span: barL - 0.90, x: hw - 0.69, y: 2.10, z: barZ, alongZ: true, seed: 109 });
  // 4 upgraded swivel leather barstools facing bar
  for (let i = 0; i < 4; i++) {
    const sz = barZ - barL * 0.36 + i * (barL * 0.24);
    kit.addBarstool(g, barX - 0.88, sz, kit.mat.leatherCamel, kit.mat.darkBronze);
  }
  // 3 warm frosted globe pendant lamps with brass collars hanging above Commons Bar
  for (let i = -1; i <= 1; i++) {
    const pz = barZ + i * 1.15;
    kit.cyl(g, 0.014, H - 2.72, kit.mat.darkBronze, barX - 0.15, (H + 2.72) * 0.5, pz);
    kit.cyl(g, 0.065, 0.09, kit.mat.brass, barX - 0.15, 2.76, pz);
    const globe = new THREE.Mesh(kit.geo.sphere, kit.mat.warmLed);
    globe.scale.setScalar(0.26);
    globe.position.set(barX - 0.15, 2.60, pz);
    g.add(globe);
  }
  // Commons Bar zero-clip header sign
  const commonsTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 3.1,
    meshHeight: 0.76,
    bg: '#2b1b12',
    bg2: '#3f271a',
    border: '#d4a44a',
    bezelColor: '#2c1e15',
    lines: [
      { text: 'THE COMMONS · BAR & BISTRO', fontFamily: FONT_SANS, weight: '800', color: '#f9e7c8' },
      { text: 'SOUTHWEST COCKTAILS · CRAFT BEER · COFFEE', fontFamily: FONT_MONO, weight: '700', color: '#e5a957' },
    ],
  });
  kit.makeSignMesh(g, 3.1, 0.76, commonsTex, {
    x: hw - 0.30,
    y: 3.44,
    z: barZ,
    ry: -Math.PI * 0.5,
    emissiveIntensity: 0.54,
  });

  // --- ZONE C: Desert-Modern Lobby Lounge Seating & Flickering Stone Fireplace (Rear-Left -Z, Clear of West Doors!) ---
  const fpX = -hw + 2.95;
  const fpZ = -hd + 0.60;
  // Striated Grand Canyon sandstone chimney breast + raised hearth bench + walnut mantel
  kit.box(g, 2.10, H - 0.16, 0.68, kit.mat.sandstoneWall, fpX, H * 0.5, fpZ);
  kit.box(g, 2.42, 0.28, 1.06, kit.mat.splitFaceBlock, fpX, 0.18, fpZ + 0.16);
  kit.box(g, 2.48, 0.06, 1.12, kit.mat.quartzWhite, fpX, 0.34, fpZ + 0.16);
  kit.box(g, 2.30, 0.14, 0.86, kit.mat.walnut, fpX, 1.58, fpZ + 0.05);
  // Decorative desert ceramic vases perched on walnut mantel
  kit.cyl(g, 0.09, 0.28, kit.mat.terracottaPot, fpX - 0.86, 1.79, fpZ + 0.24);
  kit.cyl(g, 0.07, 0.20, kit.mat.pillowCream, fpX + 0.86, 1.75, fpZ + 0.24);
  // Dark basalt recessed firebox + bronze hearth surround trim + charred logs
  kit.box(g, 1.54, 0.82, 0.08, kit.mat.darkBronze, fpX, 0.94, fpZ + 0.33);
  kit.box(g, 1.38, 0.68, 0.14, kit.mat.matteBlack, fpX, 0.92, fpZ + 0.34);
  kit.cyl(g, 0.06, 0.86, kit.mat.darkPubWood, fpX, 0.66, fpZ + 0.40, 0, 0.14, Math.PI * 0.5);
  kit.cyl(g, 0.055, 0.72, kit.mat.darkPubWood, fpX - 0.08, 0.72, fpZ + 0.41, 0.12, -0.18, Math.PI * 0.46);
  const flameMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xffa63d,
    emissive: 0xff5a12,
    emissiveIntensity: 2.55,
    roughness: 0.18,
  }));
  const flameMesh = kit.box(g, 1.12, 0.32, 0.12, flameMat, fpX, 0.80, fpZ + 0.41);
  ctx.animatedFlames.push({ mesh: flameMesh, mat: flameMat, baseY: 0.80, phase: 0.4 });
  const flameSub = kit.box(g, 0.56, 0.26, 0.10, kit.mat.edisonBulb, fpX + 0.18, 0.84, fpZ + 0.42);
  ctx.animatedFlames.push({ mesh: flameSub, mat: flameMat, baseY: 0.84, phase: 1.9 });

  // Warm flickering stone fireplace PointLight + LTC RectAreaLight hearth wash!
  const hearthPt = new THREE.PointLight(0xff7c26, 2.2, 7.8, 1.7);
  hearthPt.position.set(fpX, 0.96, fpZ + 0.78);
  g.add(hearthPt);
  ctx.hearthLights.push({ light: hearthPt, venueId: 'sonesta', base: 2.1, phase: 0.3 });

  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'sonesta',
    color: 0xff842e,
    intensity: 5.2,
    dayIntensity: 4.0,
    nightIntensity: 6.4,
    width: 1.45,
    height: 0.72,
    x: fpX,
    y: 0.94,
    z: fpZ + 0.50,
    rx: 0,
    ry: Math.PI, // shine toward +Z across the travertine lobby & camel leather lounge!
    flicker: true,
    flickerPhase: 0.7,
  });

  // Real Painted Camelback Mountain Desert Sunset Artwork in 3D Brass Shadowbox Frame above mantel!
  kit.box(g, 1.74, 0.94, 0.08, kit.mat.brass, fpX, 2.38, fpZ + 0.35);
  const camelbackArtTex = makeCamelbackSunsetArtTexture(THREE, kit.disposables);
  kit.makeSignMesh(g, 1.62, 0.82, camelbackArtTex, {
    x: fpX,
    y: 2.38,
    z: fpZ + 0.41,
    emissiveIntensity: 0.32,
  });

  // Woven desert rug + marble coffee table (with books & votive candle) + upholstered camel-leather sofa & chair!
  kit.box(g, 3.2, 0.02, 2.3, kit.mat.desertRug, -1.65, 0.06, 1.95);
  kit.box(g, 1.28, 0.07, 0.74, kit.mat.quartzWhite, -1.65, 0.44, 1.95);
  kit.box(g, 1.06, 0.34, 0.54, kit.mat.walnut, -1.65, 0.24, 1.95);
  kit.box(g, 0.32, 0.035, 0.24, kit.mat.pillowTerracotta, -1.90, 0.495, 1.92, 0, 0.18, 0);
  kit.cyl(g, 0.045, 0.11, kit.mat.edisonBulb, -1.42, 0.53, 1.98);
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
  let poolInteractLX = -hw - 3.2;
  let poolInteractLZ = 0.5;
  if (useWestCourtyard) {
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
  ctx.venueGroups.hie = g;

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
    lightIntensity: 2.1,
  });
  ctx.lights.push({ light: ptLight, venueId: 'hie', day: 1.65, night: 2.8 });

  // Modern Formula Blue & light-oak suspended acoustic ceiling baffles
  for (let i = -2; i <= 2; i++) {
    kit.box(g, 0.10, 0.22, D - 1.6, i % 2 === 0 ? kit.mat.lightOak : kit.mat.formulaBlue, i * 2.8, H - 0.22, 0);
  }

  // Signature LTC RectAreaLights: crisp lobby wash + warm Express Start breakfast bar wash
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'hie',
    color: 0xeaf5ff,
    intensity: 3.1,
    dayIntensity: 2.6,
    nightIntensity: 3.7,
    width: 5.4,
    height: 2.2,
    x: -3.2,
    y: H - 0.34,
    z: 0.4,
    rx: -Math.PI * 0.5,
  });
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'hie',
    color: 0xffe4b8,
    intensity: 3.4,
    dayIntensity: 2.9,
    nightIntensity: 3.9,
    width: 6.4,
    height: 1.2,
    x: 1.65,
    y: H - 0.45,
    z: -hd + 1.45,
    rx: -Math.PI * 0.5,
  });

  // Automatic Glass Entry Doors + Interior EXIT Plaque
  kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
    zLocal: hd - 0.14,
    doorWidth: dw,
    doorHeight: 2.65,
    frameMat: kit.mat.brushedSteel,
    sensorColor: 0x1b88f0,
    venueId: 'hie',
    triggerRadius: 3.85,
  });
  kit.addExitPlaque(g, { x: 0, y: 3.04, z: hd - 0.28, ry: Math.PI, red: false });

  // --- ZONE A: Curved Cobalt-Blue IHG Front Desk (Left Wing -X) ---
  const deskX = -hw + 2.35;
  const deskZ = -0.4;
  kit.cyl(g, 0.95, 1.04, kit.mat.formulaBlue, deskX, 0.56, deskZ);
  kit.cyl(g, 1.04, 0.08, kit.mat.quartzWhite, deskX, 1.10, deskZ);
  kit.box(g, 0.85, 1.04, 3.4, kit.mat.formulaBlue, deskX - 0.35, 0.56, deskZ);
  kit.box(g, 0.98, 0.08, 3.58, kit.mat.quartzWhite, deskX - 0.35, 1.10, deskZ);
  // Brushed steel horizontal reveal & glowing blue LED toe-kick strip
  kit.box(g, 0.05, 0.05, 3.48, kit.mat.brushedSteel, deskX + 0.10, 0.62, deskZ);
  kit.box(g, 0.08, 0.09, 3.45, kit.mat.formulaBlueBright, deskX + 0.14, 0.11, deskZ);
  kit.addMonitorSetup(g, deskX - 0.18, 1.14, deskZ - 0.65, Math.PI * 0.5);
  kit.addMonitorSetup(g, deskX - 0.18, 1.14, deskZ + 0.65, Math.PI * 0.5);

  // Formula Blue vertical accent wall behind desk + zero-clip sign
  kit.box(g, 0.08, H - 0.25, 4.8, kit.mat.formulaBlue, -hw + 0.30, H * 0.5, deskZ);
  const hieDeskTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 4.1,
    meshHeight: 1.28,
    bg: '#004687',
    bg2: '#0068c2',
    border: '#59b5ff',
    bezelColor: '#1a2f4d',
    lines: [
      { text: 'HOLIDAY INN EXPRESS', fontFamily: FONT_SANS, weight: '900', color: '#ffffff' },
      { text: 'PHOENIX AIRPORT NORTH · 800 N 44TH ST', fontFamily: FONT_MONO, weight: '700', color: '#a8dcff' },
      { text: '$669 (5 NIGHTS) · FREE HOT BREAKFAST & FREE LOT', fontFamily: FONT_MONO, weight: '800', color: '#ffdf78' },
    ],
  });
  kit.makeSignMesh(g, 4.1, 1.28, hieDeskTex, {
    x: -hw + 0.39,
    y: 2.52,
    z: deskZ,
    ry: Math.PI * 0.5,
    emissiveIntensity: 0.58,
  });

  // --- ZONE B: Walk-In Express Start Hot Breakfast Bar (Rear & Right Wing) ---
  const bfastZ = -hd + 1.25;
  const bfastW = Math.min(8.6, W * 0.58);
  const bfastX = 1.65;

  // Granite buffet counter + light oak paneled front + brushed-steel kickplate
  kit.box(g, bfastW, 0.96, 1.05, kit.mat.lightOak, bfastX, 0.52, bfastZ);
  kit.box(g, bfastW + 0.14, 0.09, 1.20, kit.mat.graniteDark, bfastX, 1.03, bfastZ);
  kit.box(g, bfastW - 0.08, 0.10, 0.04, kit.mat.brushedSteel, bfastX, 0.09, bfastZ + 0.54);
  // Glass buffet sneeze-guard canopy on chrome support posts
  kit.box(g, bfastW - 0.5, 0.035, 0.58, kit.mat.glassClear, bfastX, 1.78, bfastZ + 0.14, 0.16, 0, 0);
  for (let p = -1; p <= 1; p++) {
    kit.cyl(g, 0.018, 0.74, kit.mat.chrome, bfastX + p * (bfastW * 0.42), 1.42, bfastZ + 0.34);
  }

  // 1) Cinnamon-Roll Illuminated Glass Warmer Case (Left of counter) with sculpted golden rolls!
  const warmX = bfastX - bfastW * 0.34;
  kit.box(g, 1.25, 0.14, 0.74, kit.mat.brushedSteel, warmX, 1.14, bfastZ);
  kit.box(g, 1.16, 0.58, 0.66, kit.mat.glassClear, warmX, 1.50, bfastZ);
  const rollGlowMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xffc66e,
    emissive: 0xff9b2e,
    emissiveIntensity: 1.45,
    roughness: 0.32,
  }));
  kit.box(g, 0.96, 0.05, 0.48, rollGlowMat, warmX, 1.26, bfastZ);
  kit.box(g, 0.96, 0.05, 0.48, rollGlowMat, warmX, 1.52, bfastZ);
  for (let r = -2; r <= 2; r++) {
    kit.cyl(g, 0.075, 0.065, kit.mat.cinnamonRoll, warmX + r * 0.17, 1.32, bfastZ);
    kit.cyl(g, 0.062, 0.016, kit.mat.icingWhite, warmX + r * 0.17, 1.36, bfastZ);
    kit.cyl(g, 0.075, 0.065, kit.mat.cinnamonRoll, warmX + r * 0.17, 1.58, bfastZ);
    kit.cyl(g, 0.062, 0.016, kit.mat.icingWhite, warmX + r * 0.17, 1.62, bfastZ);
  }
  ctx.actionHooks.hieWarmerMat = rollGlowMat;

  // 2) Signature 1-Touch Automatic Pancake Machine (Center of counter!)
  const panX = bfastX;
  kit.box(g, 0.92, 0.56, 0.68, kit.mat.brushedSteel, panX, 1.35, bfastZ);
  kit.box(g, 0.72, 0.12, 0.24, kit.mat.gunmetal, panX, 1.16, bfastZ + 0.30);
  const panBtnMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0x1ee68a,
    emissive: 0x1ee68a,
    emissiveIntensity: 1.65,
    roughness: 0.2,
  }));
  kit.cyl(g, 0.07, 0.04, panBtnMat, panX + 0.24, 1.48, bfastZ + 0.36, Math.PI * 0.5, 0, 0);
  ctx.actionHooks.hiePancakeMat = panBtnMat;
  kit.cyl(g, 0.16, 0.22, kit.mat.quartzWhite, panX + 0.72, 1.18, bfastZ + 0.10);

  // 3) Twin Brushed Stainless Coffee Urns (Right of counter) + drip grates
  const urnX = bfastX + bfastW * 0.33;
  kit.cyl(g, 0.20, 0.62, kit.mat.chrome, urnX - 0.32, 1.38, bfastZ - 0.05);
  kit.cyl(g, 0.20, 0.62, kit.mat.chrome, urnX + 0.32, 1.38, bfastZ - 0.05);
  kit.cyl(g, 0.21, 0.04, kit.mat.gunmetal, urnX - 0.32, 1.70, bfastZ - 0.05);
  kit.cyl(g, 0.21, 0.04, kit.mat.gunmetal, urnX + 0.32, 1.70, bfastZ - 0.05);
  kit.box(g, 0.06, 0.12, 0.14, kit.mat.gunmetal, urnX - 0.32, 1.24, bfastZ + 0.18);
  kit.box(g, 0.06, 0.12, 0.14, kit.mat.gunmetal, urnX + 0.32, 1.24, bfastZ + 0.18);

  // Express Start Zero-Clip Header Sign above breakfast bar (0.06m clear of rear wall!)
  const bfastSignTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 5.4,
    meshHeight: 1.26,
    bg: '#005daa',
    bg2: '#127ce0',
    border: '#ffd35c',
    bezelColor: '#1a2f4d',
    lines: [
      { text: 'EXPRESS START · FREE HOT BREAKFAST BAR', fontFamily: FONT_SANS, weight: '900', color: '#ffffff' },
      { text: 'HOT CINNAMON ROLLS · 1-TOUCH PANCAKES · FRESH COFFEE', fontFamily: FONT_MONO, weight: '700', color: '#ffe58f' },
    ],
  });
  kit.makeSignMesh(g, 5.4, 1.26, bfastSignTex, {
    x: bfastX,
    y: 2.75,
    z: -hd + 0.32,
    emissiveIntensity: 0.58,
  });

  // Sleek Dining Tables & Formula Blue Booths (Right Wing)
  for (let i = 0; i < 2; i++) {
    const tz = -0.5 + i * 2.55;
    const tx = hw - 2.25;
    kit.box(g, 1.45, 0.07, 0.92, kit.mat.lightOak, tx, 0.78, tz);
    kit.cyl(g, 0.07, 0.72, kit.mat.brushedSteel, tx, 0.40, tz);
    kit.box(g, 0.65, 0.04, 0.65, kit.mat.brushedSteel, tx, 0.06, tz);
    // Tabletop syrup & napkin caddy
    kit.box(g, 0.16, 0.12, 0.10, kit.mat.brushedSteel, tx + 0.48, 0.87, tz);
    kit.box(g, 1.42, 0.46, 0.52, kit.mat.formulaBlue, tx, 0.27, tz - 0.82);
    kit.box(g, 1.42, 0.54, 0.14, kit.mat.formulaBlue, tx, 0.74, tz - 1.02);
    kit.box(g, 1.42, 0.46, 0.52, kit.mat.formulaBlue, tx, 0.27, tz + 0.82);
    kit.box(g, 1.42, 0.54, 0.14, kit.mat.formulaBlue, tx, 0.74, tz + 1.02);
  }

  // Formula Blue Acoustic Slat Accent Wall on Right Wall + Cereal Dispensers + Weather TV
  for (let s = 0; s < 6; s++) {
    kit.box(g, 0.07, 2.8, 0.18, kit.mat.formulaBlue, hw - 0.30, 1.85, -2.0 + s * 0.95);
  }
  kit.cyl(g, 0.14, 0.48, kit.mat.glassClear, warmX + 1.15, 1.34, bfastZ - 0.12);
  kit.cyl(g, 0.11, 0.30, kit.mat.cinnamonRoll, warmX + 1.15, 1.26, bfastZ - 0.12);
  kit.cyl(g, 0.14, 0.48, kit.mat.glassClear, warmX + 1.52, 1.34, bfastZ - 0.12);
  kit.cyl(g, 0.11, 0.26, kit.mat.pillowCream, warmX + 1.52, 1.24, bfastZ - 0.12);
  kit.cyl(g, 0.15, 0.06, kit.mat.chrome, warmX + 1.15, 1.60, bfastZ - 0.12);
  kit.cyl(g, 0.15, 0.06, kit.mat.chrome, warmX + 1.52, 1.60, bfastZ - 0.12);

  // Wall-mounted Zero-Clip Phoenix Weather & Breakfast Hours TV on right accent wall
  const hieTvTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 1.88,
    meshHeight: 1.06,
    bg: '#0c1f3a',
    bg2: '#143c6e',
    border: '#3fa9ff',
    bezelColor: '#14171f',
    lines: [
      { text: 'PHOENIX, AZ · 72°F SUNNY', fontFamily: FONT_SANS, weight: '800', color: '#ffe57a' },
      { text: 'FREE HOT BREAKFAST · 6:00–9:30 AM', fontFamily: FONT_MONO, weight: '700', color: '#ffffff' },
      { text: 'SKYTRAIN 44TH ST · 0.7 MI · FREE LOT', fontFamily: FONT_MONO, weight: '700', color: '#8ad4ff' },
    ],
  });
  kit.box(g, 0.10, 1.18, 2.02, kit.mat.matteBlack, hw - 0.36, 2.15, 0.8);
  kit.makeSignMesh(g, 1.88, 1.06, hieTvTex, {
    x: hw - 0.46,
    y: 2.15,
    z: 0.8,
    ry: -Math.PI * 0.5,
    emissiveIntensity: 0.65,
  });

  kit.addLoungeChair(g, -1.65, 2.55, Math.PI * 0.78, kit.mat.formulaBlue, kit.mat.lightOak);
  kit.addLoungeChair(g, 1.65, 2.55, -Math.PI * 0.78, kit.mat.leatherCharcoal, kit.mat.lightOak);
  kit.box(g, 1.5, 0.07, 0.78, kit.mat.lightOak, 0, 0.48, 2.45);
  kit.box(g, 0.42, 0.02, 0.14, kit.mat.brushedSteel, 0, 0.525, 2.45);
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
  ctx.venueGroups.pcc = g;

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
    ceilingMat: kit.mat.crispWhiteWall,
    trimMat: kit.mat.copper,
    ledMat: kit.mat.warmLed,
    lightColor: 0xfff0d4,
    lightIntensity: 2.3,
  });
  ctx.lights.push({ light: ptLight, venueId: 'pcc', day: 1.8, night: 2.95 });

  // Architectural Overhead Skylight Truss Grid framing glowing sunlit skylight wells
  const skyPanelW = W * 0.62;
  const skyPanelD = D * 0.44;
  kit.box(g, skyPanelW, 0.06, skyPanelD, kit.mat.coolLed, 0, H - 0.14, 0.2);
  for (let gx = -2; gx <= 2; gx++) {
    kit.box(g, 0.14, 0.24, skyPanelD + 0.3, kit.mat.copper, gx * (skyPanelW * 0.24), H - 0.22, 0.2);
  }
  for (let gz = -1; gz <= 1; gz++) {
    kit.box(g, skyPanelW + 0.3, 0.24, 0.14, kit.mat.copper, 0, H - 0.22, 0.2 + gz * (skyPanelD * 0.46));
  }

  // Signature LTC RectAreaLights: Grand Overhead Skylight Wash + Main Hall/Registration Wash
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'pcc',
    color: 0xfff4e0,
    intensity: 3.8,
    dayIntensity: 4.2,
    nightIntensity: 2.8,
    width: 10.6,
    height: 4.4,
    x: 0,
    y: H - 0.38,
    z: 0.2,
    rx: -Math.PI * 0.5,
  });
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'pcc',
    color: 0xdcecff,
    intensity: 2.9,
    dayIntensity: 2.4,
    nightIntensity: 3.6,
    width: 7.4,
    height: 2.0,
    x: 2.4,
    y: H - 0.9,
    z: -hd + 2.8,
    rx: -Math.PI * 0.5,
  });

  // Open Glass Atrium Automatic Sliding Doors off N 3rd St + Flanking Clear Glass Sidelights
  kit.addAutomaticSlidingDoors(g, anchor, ctx.slidingDoors, {
    zLocal: hd - 0.14,
    doorWidth: slidingDoorW,
    doorHeight: 3.1,
    frameMat: kit.mat.copperTrim,
    sensorColor: 0x1ee5d8,
    venueId: 'pcc',
    triggerRadius: 4.1,
  });
  kit.addExitPlaque(g, { x: 0, y: 3.55, z: hd - 0.28, ry: Math.PI, red: false });
  const sideGlassW = Math.max(0.2, (shellDoorW - slidingDoorW) * 0.5 - 0.14);
  if (sideGlassW > 0.3) {
    const sgX = slidingDoorW * 0.5 + 0.14 + sideGlassW * 0.5;
    kit.box(g, sideGlassW, 3.1, 0.06, kit.mat.glassClear, -sgX, 1.59, hd - 0.14);
    kit.box(g, sideGlassW, 3.1, 0.06, kit.mat.glassClear, sgX, 1.59, hd - 0.14);
  }

  // Grand Canyon Striated Sandstone Pillars with Beveled Copper Plinths, Bands & Capitals + Acoustic Wave Kites
  const colPositions = [
    [-hw + 1.8, hd - 3.0],
    [hw - 1.8, hd - 3.0],
    [-hw + 1.8, -hd + 3.2],
    [hw - 1.8, -hd + 3.2],
  ];
  for (let i = 0; i < colPositions.length; i++) {
    const [cx, cz] = colPositions[i];
    kit.box(g, 0.86, H - 0.15, 0.86, kit.mat.sandstoneWall, cx, H * 0.5, cz);
    // Copper plinth base, architectural mid-band & flared capital
    kit.box(g, 1.04, 0.42, 1.04, kit.mat.copper, cx, 0.25, cz);
    kit.box(g, 0.98, 0.34, 0.98, kit.mat.copper, cx, 2.4, cz);
    kit.box(g, 1.08, 0.28, 1.08, kit.mat.copper, cx, H - 0.65, cz);
  }
  for (let k = -1; k <= 1; k++) {
    const kz = k * 3.1;
    kit.box(g, W * 0.50, 0.08, 1.45, kit.mat.copper, 0, H - 0.62, kz, 0.12 * (k % 2 === 0 ? 1 : -1), 0, 0);
    kit.cyl(g, 0.015, 0.56, kit.mat.brushedSteel, -W * 0.20, H - 0.34, kz);
    kit.cyl(g, 0.015, 0.56, kit.mat.brushedSteel, W * 0.20, H - 0.34, kz);
  }

  // --- ZONE A: Clear-Bag Security Screening Lanes (Front-Center Concourse) ---
  const secZ = hd - 3.7;
  const magMatLed = kit.track(new THREE.MeshStandardMaterial({
    color: 0x1ee68a,
    emissive: 0x14d67c,
    emissiveIntensity: 1.75,
    roughness: 0.2,
  }));
  ctx.actionHooks.pccMagLedMat = magMatLed;

  const buildMagPortal = (px) => {
    // Non-overlapping upright columns (y = 0.04..2.30) + cleanly overhanging top cap (y = 2.318..2.578) — ZERO coplanar Z-fighting!
    kit.box(g, 0.22, 2.26, 0.72, kit.mat.brushedSteel, px - 0.72, 1.17, secZ);
    kit.box(g, 0.22, 2.26, 0.72, kit.mat.brushedSteel, px + 0.72, 1.17, secZ);
    kit.box(g, 0.04, 1.85, 0.04, magMatLed, px - 0.72, 1.18, secZ + 0.375);
    kit.box(g, 0.04, 1.85, 0.04, magMatLed, px + 0.72, 1.18, secZ + 0.375);
    kit.box(g, 1.74, 0.26, 0.78, kit.mat.gunmetal, px, 2.448, secZ);
    kit.box(g, 1.12, 0.07, 0.06, magMatLed, px, 2.448, secZ + 0.43);
  };
  buildMagPortal(-2.25);
  buildMagPortal(2.25);

  // Flanking X-Ray screening conveyor tunnel (left of left portal)
  const xrayX = -4.65;
  kit.box(g, 1.10, 0.84, 2.8, kit.mat.gunmetal, xrayX, 0.46, secZ);
  kit.box(g, 0.96, 0.04, 2.84, kit.mat.brushedSteel, xrayX, 0.89, secZ);
  kit.box(g, 1.18, 1.02, 1.28, kit.mat.brushedSteel, xrayX, 1.38, secZ);
  kit.box(g, 0.92, 0.88, 0.06, kit.mat.matteBlack, xrayX, 1.34, secZ + 0.68);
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
    kit.cyl(g, 0.17, 0.045, kit.mat.chrome, sx, 0.062, sz);
    kit.cyl(g, 0.036, 0.96, kit.mat.chrome, sx, 0.54, sz);
    kit.cyl(g, 0.05, 0.06, kit.mat.gunmetal, sx, 1.01, sz);
  }
  kit.box(g, 0.04, 0.06, 1.1, kit.mat.formulaBlue, -3.75, 0.92, secZ + 1.3);
  kit.box(g, 0.04, 0.06, 1.1, kit.mat.formulaBlue, 3.75, 0.92, secZ + 1.3);

  // Zero-Clip Standing Sign: CLEAR BAGS ONLY <= 12"x6"x12" · NO BACKPACKS · NO BAG CHECK
  const clearBagX = 4.65;
  const clearBagZ = secZ + 0.75;
  kit.box(g, 1.56, 0.08, 0.62, kit.mat.gunmetal, clearBagX, 0.08, clearBagZ);
  kit.box(g, 1.48, 2.02, 0.14, kit.mat.gunmetal, clearBagX, 1.12, clearBagZ);
  const clearBagTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 1.34,
    meshHeight: 1.84,
    bg: '#0c1a30',
    bg2: '#15294a',
    border: '#ff424c',
    bezelColor: '#232a36',
    topBarColor: '#d91e28',
    paddingX: 0.10,
    paddingY: 0.10,
    lines: [
      { text: 'SECURITY SCREENING', fontFamily: FONT_MONO, weight: '800', color: '#ffd166' },
      { text: 'CLEAR BAGS ONLY', fontFamily: FONT_SANS, weight: '900', color: '#ffffff' },
      { text: '≤ 12" × 6" × 12"', fontFamily: FONT_MONO, weight: '900', color: '#58f0b8' },
      { text: 'NO BACKPACKS', fontFamily: FONT_SANS, weight: '900', color: '#ff646e' },
      { text: 'NO BAG CHECK', fontFamily: FONT_SANS, weight: '900', color: '#ff646e' },
      { text: 'AMERICAFEST · PCC NORTH', fontFamily: FONT_MONO, weight: '700', color: '#b4d0f5' },
    ],
  });
  kit.makeSignMesh(g, 1.34, 1.84, clearBagTex, {
    x: clearBagX,
    y: 1.14,
    z: clearBagZ + 0.115,
    emissiveIntensity: 0.58,
  });

  // --- ZONE B: AmericaFest 2026 Registration & Badge Pickup Counter (Right Wing +X) ---
  const regX = hw - 2.35;
  const regZ = -0.8;
  const regLen = Math.min(6.4, D * 0.42);
  kit.box(g, 1.05, 1.06, regLen, kit.mat.formulaBlue, regX, 0.57, regZ);
  kit.box(g, 1.18, 0.08, regLen + 0.14, kit.mat.quartzWhite, regX, 1.12, regZ);
  kit.box(g, 0.08, 0.14, regLen - 0.1, kit.mat.crimsonLed, regX - 0.56, 0.88, regZ);
  kit.box(g, 0.06, 0.10, regLen - 0.12, kit.mat.brushedSteel, regX - 0.54, 0.09, regZ);
  kit.addMonitorSetup(g, regX + 0.12, 1.16, regZ - 1.6, -Math.PI * 0.5);
  kit.addMonitorSetup(g, regX + 0.12, 1.16, regZ + 0.0, -Math.PI * 0.5);
  kit.addMonitorSetup(g, regX + 0.12, 1.16, regZ + 1.6, -Math.PI * 0.5);

  // Glowing Red/White/Blue Zero-Clip AmericaFest Backdrop on Right Wall
  const amfestTex = makeAmFestBackdropTexture(THREE, kit.disposables);
  kit.makeSignMesh(g, 6.2, 3.0, amfestTex, {
    x: hw - 0.32,
    y: 2.95,
    z: regZ,
    ry: -Math.PI * 0.5,
    emissiveIntensity: 0.65,
  });

  // --- ZONE C: Illuminated Main Stage Hall Entry Portals (Rear Wall -Z) ---
  const portalZ = -hd + 0.55;
  kit.box(g, 10.6, 1.65, 0.42, kit.mat.gunmetal, 0, 4.45, portalZ);
  // Zero-clip aspect-matched header marquee (fixes 1.51x stretch!)
  const hallTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 10.1,
    meshHeight: 1.44,
    bg: '#0c1830',
    bg2: '#1a2d54',
    border: '#d61e2a',
    bezelColor: '#1f2532',
    lines: [
      { text: 'AMERICAFEST 2026 · NORTH BLDG LOWER LEVEL', fontFamily: FONT_SANS, weight: '900', color: '#ffffff' },
      { text: 'MAIN STAGE HALL ENTRY · DEC 17–20 · DOORS OPEN', fontFamily: FONT_MONO, weight: '800', color: '#6ff2c2' },
    ],
  });
  kit.makeSignMesh(g, 10.1, 1.44, hallTex, {
    x: 0,
    y: 4.45,
    z: portalZ + 0.26,
    emissiveIntensity: 0.72,
  });

  // Twin illuminated copper/steel hall portal arches
  const portalXs = [-2.75, 2.75];
  for (let i = 0; i < portalXs.length; i++) {
    const px = portalXs[i];
    kit.box(g, 0.34, 3.55, 0.55, kit.mat.copper, px - 1.65, 1.82, portalZ);
    kit.box(g, 0.34, 3.55, 0.55, kit.mat.copper, px + 1.65, 1.82, portalZ);
    kit.box(g, 3.64, 0.28, 0.58, kit.mat.copper, px, 3.55, portalZ);
    const portalGlow = kit.box(g, 2.95, 3.35, 0.08, i === 0 ? kit.mat.formulaBlueBright : kit.mat.crimsonLed, px, 1.72, portalZ - 0.18);
    tagInteractive(ctx, portalGlow, 'pcc_main_hall', 'pcc_main_hall', '🎤 AmericaFest Main Stage Hall');
  }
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

  // Diagonal architectural glass escalator feature along Left Wall (-X) with rubber handrail caps
  kit.box(g, 1.85, 0.24, 6.2, kit.mat.brushedSteel, -hw + 1.85, 1.65, -1.2, -0.36, 0, 0);
  kit.box(g, 0.12, 0.92, 6.2, kit.mat.glassClear, -hw + 0.96, 2.18, -1.2, -0.36, 0, 0);
  kit.box(g, 0.12, 0.92, 6.2, kit.mat.glassClear, -hw + 2.74, 2.18, -1.2, -0.36, 0, 0);
  kit.box(g, 0.14, 0.07, 6.22, kit.mat.matteBlack, -hw + 0.96, 2.66, -1.2, -0.36, 0, 0);
  kit.box(g, 0.14, 0.07, 6.22, kit.mat.matteBlack, -hw + 2.74, 2.66, -1.2, -0.36, 0, 0);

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
  ctx.venueGroups.garage = g;

  // Inset cleanly inside venues-3d.js hollow W Polk St ramp bay (15.6 x 14.4 x 4.3, doorWidth: 10.0)
  const W = anchor.width - 0.16;
  const D = anchor.depth - 0.16;
  const H = anchor.height - 0.06;
  const hw = W * 0.5;
  const hd = D * 0.5;

  const splitX = Math.min(2.25, hw * 0.30);
  const deckW = splitX - (-hw);
  const deckCenterX = (-hw + splitX) * 0.5;
  const lobbyW = hw - splitX;
  const lobbyCenterX = (splitX + hw) * 0.5;

  // --- ZONE A: Walkable & Drivable W Polk St Ramp Entry Deck ---
  // Normal-mapped brushed concrete deck floor (y = 0.04, ZERO Z-fighting!)
  kit.box(g, deckW, 0.04, D, kit.mat.garageDeck, deckCenterX, 0.02, 0);
  // Concrete ceiling slab + structural concrete T-beams + exposed red fire-sprinkler main pipe + caged fluorescent tubes
  kit.box(g, deckW, 0.16, D, kit.mat.concreteGray, deckCenterX, H, 0);
  for (let bz = -hd + 1.8; bz <= hd - 1.5; bz += 3.6) {
    kit.box(g, deckW - 0.3, 0.24, 0.34, kit.mat.concreteGray, deckCenterX, H - 0.16, bz);
  }
  // Exposed red overhead fire-sprinkler main pipe running along garage ceiling
  kit.cyl(g, 0.045, D - 0.8, kit.mat.sprinklerRed, deckCenterX - 2.35, H - 0.32, 0, Math.PI * 0.5, 0, 0);
  kit.cyl(g, 0.032, D - 0.8, kit.mat.sprinklerRed, deckCenterX + 2.35, H - 0.32, 0, Math.PI * 0.5, 0, 0);

  for (let lz = -hd + 2.8; lz <= hd - 2.6; lz += 4.2) {
    kit.box(g, 3.85, 0.09, 0.36, kit.mat.gunmetal, deckCenterX, H - 0.13, lz);
    kit.box(g, 3.65, 0.05, 0.24, kit.mat.coolLed, deckCenterX, H - 0.18, lz);
  }
  const deckLight = new THREE.PointLight(0xeef6ff, 2.0, 22, 1.5);
  deckLight.position.set(deckCenterX, H - 0.65, 0.8);
  g.add(deckLight);
  ctx.lights.push({ light: deckLight, venueId: 'garage', day: 1.5, night: 2.75 });

  // Signature LTC RectAreaLight #1: Cool Garage Fluorescent Strip reflecting off weathered concrete deck!
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'garage',
    color: 0xdff2ff,
    intensity: 4.4,
    dayIntensity: 3.8,
    nightIntensity: 5.0,
    width: 6.4,
    height: 1.15,
    x: deckCenterX,
    y: H - 0.30,
    z: 0.4,
    rx: -Math.PI * 0.5,
  });

  // Outer Left Concrete Wall & Rear Ramp Wall (Front +Z stays 100% WIDE OPEN for F-150 & walking!)
  kit.box(g, 0.28, H, D, kit.mat.concreteGray, -hw + 0.14, H * 0.5, 0);
  // Reflective safety curb strip along base of west wall
  kit.box(g, 0.16, 0.16, D - 0.4, kit.mat.yellowBlackStripe, -hw + 0.34, 0.12, 0);
  addLocalCollider(ctx.colliders, anchor, -hw - 0.05, -hw + 0.32, -hd, hd, 'garage', 'Garage West Wall');

  kit.box(g, deckW, H, 0.28, kit.mat.concreteGray, deckCenterX, H * 0.5, -hd + 0.14);
  addLocalCollider(ctx.colliders, anchor, -hw, splitX, -hd - 0.05, -hd + 0.32, 'garage', 'Garage Rear Wall');

  // Precast concrete parking wheel stops cleanly set inside the two rear reserved stalls (clear of drive aisle!)
  for (const wsX of [deckCenterX - 2.35, deckCenterX + 2.35]) {
    kit.box(g, 1.85, 0.14, 0.22, kit.mat.concreteGray, wsX, 0.11, -hd + 1.55);
    kit.box(g, 1.80, 0.03, 0.14, kit.mat.yellowBlackStripe, wsX, 0.185, -hd + 1.55);
  }

  // Structural concrete columns with beveled corbels & yellow/black safety bumper bases along side edges (leaving >= 8m center lane!)
  const colXs = [-hw + 0.85, splitX - 0.72];
  const colZs = [hd - 1.4, -0.5, -hd + 2.4];
  for (let ix = 0; ix < colXs.length; ix++) {
    for (let iz = 0; iz < colZs.length; iz++) {
      kit.box(g, 0.62, H - 0.15, 0.62, kit.mat.concreteGray, colXs[ix], H * 0.5, colZs[iz]);
      kit.box(g, 0.80, 0.22, 0.80, kit.mat.concreteGray, colXs[ix], H - 0.26, colZs[iz]);
      kit.box(g, 0.68, 1.15, 0.68, kit.mat.yellowBlackStripe, colXs[ix], 0.62, colZs[iz]);
    }
  }

  // Bright Overhead 8'2" CLEARANCE Hanging Steel Bar (hanging cleanly at y = 2.98m so F-150 clears easily!)
  const barZ = hd - 1.35;
  const barSpan = Math.min(8.2, deckW - 2.4);
  const barY = 2.98;
  kit.cyl(g, 0.025, H - barY, kit.mat.brushedSteel, deckCenterX - barSpan * 0.42, (H + barY) * 0.5, barZ);
  kit.cyl(g, 0.025, H - barY, kit.mat.brushedSteel, deckCenterX + barSpan * 0.42, (H + barY) * 0.5, barZ);
  kit.box(g, barSpan, 0.46, 0.26, kit.mat.gunmetal, deckCenterX, barY, barZ);
  kit.box(g, barSpan + 0.08, 0.08, 0.30, kit.mat.emeraldLed, deckCenterX, barY - 0.23, barZ);
  // Hazard stripe end caps flanking the aspect-matched 5.4m x 0.40m clearance sign plate (ZERO stretch, ZERO clip!)
  const clearPlateW = Math.min(5.6, barSpan - 0.6);
  const endCapW = Math.max(0.2, (barSpan - clearPlateW) * 0.5);
  kit.box(g, endCapW, 0.40, 0.28, kit.mat.yellowBlackStripe, deckCenterX - clearPlateW * 0.5 - endCapW * 0.5, barY, barZ);
  kit.box(g, endCapW, 0.40, 0.28, kit.mat.yellowBlackStripe, deckCenterX + clearPlateW * 0.5 + endCapW * 0.5, barY, barZ);

  const clearTex = makeSignTexture(THREE, kit.disposables, {
    width: 2048,
    height: 160,
    bg: '#083b24',
    bg2: '#0d5937',
    border: '#1ee68a',
    bezelColor: '#182420',
    paddingX: 0.08,
    paddingY: 0.10,
    lines: [
      { text: '8\'2" CLEARANCE — F-150 CLEARS BY 1\'10"', fontFamily: FONT_SANS, weight: '900', color: '#ffffff' },
    ],
  });
  kit.makeSignMesh(g, clearPlateW, 0.42, clearTex, {
    x: deckCenterX,
    y: barY,
    z: barZ + 0.175,
    emissiveIntensity: 0.78,
  });
  kit.makeSignMesh(g, clearPlateW, 0.42, clearTex, {
    x: deckCenterX,
    y: barY,
    z: barZ - 0.175,
    ry: Math.PI,
    emissiveIntensity: 0.65,
  });

  // --- ANIMATED 3D RED/WHITE STRIPED ENTRY GATE ARM + PARKWHIZ QR SCANNER KIOSK ---
  const gateZ = hd - 4.8;
  const kioskX = deckCenterX - barSpan * 0.42;

  kit.box(g, 0.52, 1.12, 0.52, kit.mat.gunmetal, kioskX, 0.60, gateZ);
  kit.box(g, 0.58, 0.12, 0.58, kit.mat.brushedSteel, kioskX, 1.18, gateZ);
  kit.box(g, 0.54, 0.24, 0.54, kit.mat.yellowBlackStripe, kioskX, 0.16, gateZ);

  // Hinged 3D Red/White Striped Barrier Arm Pivot (pivots cleanly from 0° -> +68° around local Z; tip max Y << ceiling!)
  const armLen = Math.min(3.05, Math.max(2.65, (H - 1.35) / Math.sin((68 * Math.PI) / 180)));
  const gatePivot = new THREE.Group();
  gatePivot.name = 'CentralStationGateArmPivot';
  gatePivot.position.set(kioskX + 0.24, 0.96, gateZ);
  g.add(gatePivot);

  kit.cyl(gatePivot, 0.11, 0.24, kit.mat.brushedSteel, 0, 0, 0, Math.PI * 0.5, 0, 0);
  kit.box(gatePivot, armLen, 0.13, 0.06, kit.mat.redWhiteStripe, armLen * 0.5, 0, 0);
  const gateArmLedMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xffb020,
    emissive: 0xff9a12,
    emissiveIntensity: 1.95,
    roughness: 0.18,
  }));
  kit.box(gatePivot, armLen - 0.25, 0.035, 0.075, gateArmLedMat, armLen * 0.5, -0.075, 0);

  // ParkWhiz QR Scanner Kiosk mounted just ahead of the gate pedestal (+Z driver window side)
  const scanZ = gateZ + 1.05;
  kit.box(g, 0.54, 1.46, 0.46, kit.mat.gunmetal, kioskX, 0.77, scanZ);
  kit.box(g, 0.58, 0.08, 0.54, kit.mat.brushedSteel, kioskX, 1.50, scanZ + 0.04); // weather hood
  kit.box(g, 0.48, 0.26, 0.12, kit.mat.matteBlack, kioskX, 0.88, scanZ + 0.22);
  const kioskLedMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xffb020,
    emissive: 0xff9e18,
    emissiveIntensity: 2.15,
    roughness: 0.16,
  }));
  const qrLaserMat = kioskLedMat;
  kit.box(g, 0.34, 0.03, 0.04, qrLaserMat, kioskX, 0.88, scanZ + 0.29);

  const beaconMesh = new THREE.Mesh(kit.geo.sphere, kioskLedMat);
  beaconMesh.scale.set(0.22, 0.20, 0.22);
  beaconMesh.position.set(kioskX, 1.62, scanZ);
  g.add(beaconMesh);

  // Live Swappable 1024x800 Zero-Clip Kiosk LCD Display
  const kioskTexPending = makeGarageKioskScreenTexture(THREE, kit.disposables, { verified: false });
  const kioskTexVerified = makeGarageKioskScreenTexture(THREE, kit.disposables, { verified: true });
  const kioskScreenMat = kit.track(new THREE.MeshStandardMaterial({
    map: kioskTexPending,
    emissive: 0xffffff,
    emissiveMap: kioskTexPending,
    emissiveIntensity: 0.82,
    roughness: 0.22,
  }));
  const kioskScreen = new THREE.Mesh(kit.geo.plane, kioskScreenMat);
  kioskScreen.scale.set(0.46, 0.36, 1);
  kioskScreen.position.set(kioskX, 1.24, scanZ + 0.275);
  g.add(kioskScreen);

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

  // Zero-Clip Rear Ramp Deck Wall Signage: BOOKED THU-SUN 4x24 HR
  const rearRampTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 7.8,
    meshHeight: 1.85,
    bg: '#10241b',
    bg2: '#163427',
    border: '#1ee68a',
    bezelColor: '#1f262c',
    lines: [
      { text: 'CENTRAL STATION GARAGE · 300 N CENTRAL AVE', fontFamily: FONT_SANS, weight: '900', color: '#ffffff' },
      { text: 'BOOKED: THU–SUN 4×24 HR · NO SAT ARENA SURGE', fontFamily: FONT_MONO, weight: '800', color: '#1ee68a' },
    ],
  });
  kit.makeSignMesh(g, 7.8, 1.85, rearRampTex, {
    x: deckCenterX,
    y: 2.55,
    z: -hd + 0.34,
    emissiveIntensity: 0.58,
  });

  // --- ZONE B: Adjacent Walk-In Glass Lobby of The Maeve / Central Station (+X Wing) ---
  kit.box(g, lobbyW, 0.04, D, kit.mat.terrazzoFloor, lobbyCenterX, 0.02, 0);
  kit.box(g, lobbyW, 0.16, D, kit.mat.crispWhiteWall, lobbyCenterX, H, 0);
  // Modern architectural walnut ceiling fins & recessed warm LED strips
  for (let lz = -hd + 2.2; lz <= hd - 2.0; lz += 2.6) {
    kit.box(g, lobbyW - 0.6, 0.16, 0.10, kit.mat.walnut, lobbyCenterX, H - 0.16, lz - 0.55);
    kit.box(g, lobbyW - 0.8, 0.06, 0.22, kit.mat.warmLed, lobbyCenterX, H - 0.12, lz);
  }
  const lobbyLight = new THREE.PointLight(0xfff4e0, 1.9, 16, 1.5);
  lobbyLight.position.set(lobbyCenterX, H - 0.65, 0);
  g.add(lobbyLight);
  ctx.lights.push({ light: lobbyLight, venueId: 'garage', day: 1.45, night: 2.55 });

  // Signature LTC RectAreaLight #2: Warm Architectural Maeve Lobby Wash
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'garage',
    color: 0xfff0d4,
    intensity: 2.9,
    dayIntensity: 2.4,
    nightIntensity: 3.5,
    width: 3.2,
    height: 4.8,
    x: lobbyCenterX,
    y: H - 0.30,
    z: 0.0,
    rx: -Math.PI * 0.5,
  });

  // Partition wall between Garage Deck and Glass Lobby (with a wide >= 2.8m open vestibule doorway!)
  const partDoorZ = 1.6;
  const partDoorW = 2.85;
  const segFrontD = Math.max(0.5, hd - (partDoorZ + partDoorW * 0.5));
  const segRearD = Math.max(0.5, (partDoorZ - partDoorW * 0.5) - (-hd));
  kit.box(g, 0.22, H, segFrontD, kit.mat.glassClear, splitX, H * 0.5, hd - segFrontD * 0.5);
  // Dark aluminum mullions framing glass partition
  kit.box(g, 0.26, 0.10, segFrontD, kit.mat.brushedSteel, splitX, 0.09, hd - segFrontD * 0.5);
  kit.box(g, 0.26, 0.10, segFrontD, kit.mat.brushedSteel, splitX, 2.75, hd - segFrontD * 0.5);
  kit.box(g, 0.22, H, segRearD, kit.mat.crispWhiteWall, splitX, H * 0.5, -hd + segRearD * 0.5);
  kit.box(g, 0.24, H - 2.75, partDoorW, kit.mat.crispWhiteWall, splitX, 2.75 + (H - 2.75) * 0.5, partDoorZ);
  addLocalCollider(ctx.colliders, anchor, splitX - 0.14, splitX + 0.14, -hd, partDoorZ - partDoorW * 0.5 - 0.12, 'garage', 'Lobby Partition Rear');

  // Outer Right Wall (+hw) & Rear Lobby Wall (-hd) with baseboards & crown trim
  kit.box(g, 0.24, H, D, kit.mat.crispWhiteWall, hw - 0.12, H * 0.5, 0);
  kit.box(g, 0.06, 0.14, D - 0.2, kit.mat.brushedSteel, hw - 0.27, 0.11, 0);
  kit.box(g, lobbyW, H, 0.24, kit.mat.crispWhiteWall, lobbyCenterX, H * 0.5, -hd + 0.12);
  kit.box(g, lobbyW - 0.2, 0.14, 0.06, kit.mat.brushedSteel, lobbyCenterX, 0.11, -hd + 0.27);
  addLocalCollider(ctx.colliders, anchor, hw - 0.28, hw + 0.05, -hd, hd, 'garage', 'Maeve Lobby East Wall');
  addLocalCollider(ctx.colliders, anchor, splitX, hw, -hd - 0.05, -hd + 0.28, 'garage', 'Maeve Lobby Rear Wall');

  // Automatic Sliding Glass Front Entry Door into The Maeve Lobby (+Z) + EXIT Plaque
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
  kit.addExitPlaque(g, { x: lobbyCenterX, y: 3.04, z: hd - 0.28, ry: Math.PI, red: false });

  // Illuminated Zero-Clip Valley Metro Transit Map Display on East Wall of Glass Lobby
  const transitTex = makeValleyMetroMapTexture(THREE, kit.disposables);
  kit.box(g, 0.14, 2.25, 3.65, kit.mat.gunmetal, hw - 0.30, 1.95, 0.2);
  const transitMesh = kit.makeSignMesh(g, 3.45, 2.08, transitTex, {
    x: hw - 0.42,
    y: 1.95,
    z: 0.2,
    ry: -Math.PI * 0.5,
    emissiveIntensity: 0.68,
  });
  tagInteractive(ctx, transitMesh, 'central_station_lobby', 'central_station_lobby', '🚈 Central Station Valley Metro Map');

  tagInteractive(
    ctx,
    kit.box(g, 0.85, 1.65, 1.65, kit.mat.gunmetal, kioskX, 0.88, scanZ - 0.35),
    'scan_garage_qr',
    'scan_garage_qr',
    '📱 Scan ParkWhiz QR Pass'
  ).visible = false;

  // Glowing Zero-Clip overhead green EXIT -> W POLK ST sign inside garage deck
  const exitPolkTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 3.2,
    meshHeight: 0.72,
    bg: '#092e1d',
    bg2: '#0f472d',
    border: '#1ee68a',
    bezelColor: '#1b2420',
    lines: [
      { text: 'EXIT → W POLK ST · N CENTRAL AVE', fontFamily: FONT_MONO, weight: '800', color: '#6effbd' },
    ],
  });
  kit.makeSignMesh(g, 3.2, 0.72, exitPolkTex, {
    x: deckCenterX,
    y: H - 0.60,
    z: 0.2,
    ry: Math.PI,
    emissiveIntensity: 0.72,
  });

  // Recessed brushed-steel elevator doors w/ bronze surrounds, floor indicator transoms & call plate + oak bench + podium
  for (const ex of [lobbyCenterX - 1.0, lobbyCenterX + 1.0]) {
    kit.box(g, 1.62, 2.48, 0.10, kit.mat.darkBronze, ex, 1.28, -hd + 0.26);
    kit.box(g, 0.68, 2.34, 0.08, kit.mat.brushedSteel, ex - 0.36, 1.22, -hd + 0.32);
    kit.box(g, 0.68, 2.34, 0.08, kit.mat.brushedSteel, ex + 0.36, 1.22, -hd + 0.32);
    kit.box(g, 0.42, 0.14, 0.06, kit.mat.matteBlack, ex, 2.66, -hd + 0.30);
    kit.box(g, 0.18, 0.05, 0.04, kit.mat.emeraldLed, ex, 2.66, -hd + 0.34);
  }
  kit.box(g, 0.12, 0.34, 0.04, kit.mat.brushedSteel, lobbyCenterX, 1.15, -hd + 0.30);
  kit.box(g, 0.04, 0.04, 0.03, kit.mat.emeraldLed, lobbyCenterX, 1.20, -hd + 0.33);

  kit.box(g, 2.2, 0.10, 0.62, kit.mat.lightOak, lobbyCenterX, 0.48, -1.6);
  kit.box(g, 0.12, 0.42, 0.54, kit.mat.gunmetal, lobbyCenterX - 0.85, 0.25, -1.6);
  kit.box(g, 0.12, 0.42, 0.54, kit.mat.gunmetal, lobbyCenterX + 0.85, 0.25, -1.6);
  kit.box(g, 0.72, 1.08, 0.55, kit.mat.walnut, splitX + 1.05, 0.58, -1.2);
  kit.box(g, 0.80, 0.07, 0.62, kit.mat.quartzWhite, splitX + 1.05, 1.14, -1.2);
  kit.cyl(g, 0.06, 0.26, kit.mat.brassAccent, splitX + 1.05, 1.30, -1.2);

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
  ctx.venueGroups.cornish = g;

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
    lightColor: 0xffbf6e,
    lightIntensity: 1.9,
  });
  ctx.lights.push({ light: ptLight, venueId: 'cornish', day: 1.4, night: 2.65 });

  // Lower dark-timber pub wainscoting + molded chair rail along side brick walls
  kit.box(g, 0.05, 1.05, D - 0.5, kit.mat.darkPubWood, -hw + 0.25, 0.58, 0);
  kit.box(g, 0.08, 0.07, D - 0.45, kit.mat.walnut, -hw + 0.27, 1.12, 0);
  kit.box(g, 0.05, 1.05, D - 0.5, kit.mat.darkPubWood, hw - 0.25, 0.58, 0);
  kit.box(g, 0.08, 0.07, D - 0.45, kit.mat.walnut, hw - 0.27, 1.12, 0);

  // Exposed galvanized overhead HVAC spiral duct & structural dark-timber ceiling joists
  kit.cyl(g, 0.19, D - 1.1, kit.mat.brushedSteel, -0.55, H - 0.36, 0, Math.PI * 0.5, 0, 0);
  for (let jz = -hd + 1.5; jz <= hd - 1.4; jz += 2.0) {
    kit.box(g, W - 0.5, 0.16, 0.18, kit.mat.darkPubWood, 0, H - 0.18, jz);
  }

  // Open timber pub doorway trim frame + illuminated pub EXIT plaque (no closed door blocking entrance!)
  kit.box(g, dw + 0.34, 0.18, 0.26, kit.mat.darkPubWood, 0, 2.74, hd - 0.13);
  kit.box(g, 0.16, 2.74, 0.26, kit.mat.darkPubWood, -dw * 0.5 - 0.08, 1.37, hd - 0.13);
  kit.box(g, 0.16, 2.74, 0.26, kit.mat.darkPubWood, dw * 0.5 + 0.08, 1.37, hd - 0.13);
  kit.addExitPlaque(g, { x: 0, y: 3.04, z: hd - 0.28, ry: Math.PI, red: true });

  // Warm Edison Bulb String Lights crisscrossed overhead with brass sockets
  for (let i = -3; i <= 3; i++) {
    const bx = i * (W * 0.115);
    const sag = Math.cos((i / 3) * 1.1) * 0.22;
    const by = H - 0.54 - sag;
    kit.cyl(g, 0.028, 0.07, kit.mat.brass, bx, by + 0.08, 0.9);
    const b1 = new THREE.Mesh(kit.geo.sphere, kit.mat.edisonBulb);
    b1.scale.setScalar(0.13);
    b1.position.set(bx, by, 0.9);
    g.add(b1);

    kit.cyl(g, 0.028, 0.07, kit.mat.brass, bx, by + 0.08, -1.35);
    const b2 = new THREE.Mesh(kit.geo.sphere, kit.mat.edisonBulb);
    b2.scale.setScalar(0.13);
    b2.position.set(bx, by, -1.35);
    g.add(b2);
  }

  // --- Dark Wood Pub Bar Counter + Glowing Amber Beer Taps (Rear Wall -Z) ---
  const barW = Math.min(5.0, W * 0.62);
  const barZ = -hd + 1.55;
  kit.box(g, barW, 1.08, 0.78, kit.mat.darkPubWood, 0, 0.58, barZ);
  kit.box(g, barW + 0.18, 0.085, 0.96, kit.mat.walnut, 0, 1.15, barZ);
  // Paneled timber front fascia trim & brass footrail
  for (let p = -2; p <= 2; p++) {
    kit.box(g, 0.72, 0.68, 0.04, kit.mat.walnut, p * 0.92, 0.62, barZ + 0.40);
  }
  kit.cyl(g, 0.024, barW - 0.3, kit.mat.brass, 0, 0.22, barZ + 0.46, 0, 0, Math.PI * 0.5);

  // Row of 5 Glowing Amber & Brass Craft Beer Taps + stainless drip tray!
  kit.box(g, 1.66, 0.025, 0.22, kit.mat.brushedSteel, 0, 1.20, barZ + 0.14);
  kit.box(g, 1.56, 0.14, 0.24, kit.mat.brass, 0, 1.24, barZ - 0.04);
  for (let t = -2; t <= 2; t++) {
    const tx = t * 0.30;
    kit.cyl(g, 0.026, 0.36, kit.mat.brass, tx, 1.47, barZ - 0.04);
    kit.cyl(g, 0.040, 0.18, kit.mat.amberLed, tx, 1.71, barZ + 0.02, 0.22, 0, 0);
  }

  // Backlit Wood Pub Spirits Mirror + 3D backlit bottles + Aspect-Matched Zero-Clip Chalkboard Menu
  kit.box(g, barW - 0.3, 1.44, 0.26, kit.mat.darkPubWood, 0, 1.64, -hd + 0.38);
  kit.box(g, barW - 0.6, 1.22, 0.05, kit.mat.backlitBarWarm, 0, 1.65, -hd + 0.54);
  kit.box(g, barW - 0.6, 0.04, 0.22, kit.mat.walnut, 0, 1.38, -hd + 0.62);
  kit.add3DBottleRow(g, { count: 10, span: barW - 1.1, x: 0, y: 1.40, z: -hd + 0.62, alongZ: false, seed: 505 });

  // Signature LTC RectAreaLight #1: Warm amber pub bar glow over timber bar & brick wall!
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'cornish',
    color: 0xffad48,
    intensity: 4.8,
    dayIntensity: 3.8,
    nightIntensity: 5.8,
    width: 4.4,
    height: 1.0,
    x: 0,
    y: 2.58,
    z: barZ + 0.15,
    rx: -Math.PI * 0.5,
  });

  // Zero-Clip Chalkboard Menu (aspect matched to 4.1x1.08 — eliminates 1.27x stretch!)
  const chalkTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 4.1,
    meshHeight: 1.08,
    bg: '#171b18',
    bg2: '#202621',
    border: '#c79748',
    bezelColor: '#3a2414',
    lines: [
      { text: 'CORNISH PASTY CO · 7 W MONROE', fontFamily: FONT_SANS, weight: '900', color: '#f8e3b2' },
      { text: 'THE OGGIE · PILGRIM · LAMB & MINT · GUINNESS', fontFamily: FONT_MONO, weight: '700', color: '#e6e8dc' },
      { text: 'OPEN DAILY TILL 2:00 AM · 3-MIN WALK', fontFamily: FONT_MONO, weight: '800', color: '#ffc964' },
    ],
  });
  kit.makeSignMesh(g, 4.1, 1.08, chalkTex, {
    x: 0,
    y: 3.20,
    z: -hd + 0.34,
    emissiveIntensity: 0.52,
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
    kit.box(g, 0.56, 0.04, 0.56, kit.mat.gunmetal, bx, 0.06, bz);
    kit.cyl(g, 0.048, 0.14, kit.mat.edisonBulb, bx, 0.89, bz);
    kit.box(g, 1.22, 0.45, 0.42, kit.mat.leatherRed, bx, 0.26, bz - 0.66);
    kit.box(g, 1.22, 0.56, 0.13, kit.mat.leatherRed, bx, 0.74, bz - 0.82);
    kit.box(g, 1.24, 0.05, 0.15, kit.mat.darkPubWood, bx, 1.03, bz - 0.82);
    kit.box(g, 1.22, 0.45, 0.42, kit.mat.leatherRed, bx, 0.26, bz + 0.66);
    kit.box(g, 1.22, 0.56, 0.13, kit.mat.leatherRed, bx, 0.74, bz + 0.82);
    kit.box(g, 1.24, 0.05, 0.15, kit.mat.darkPubWood, bx, 1.03, bz + 0.82);
  }

  // --- Classic Green-Felt Pub Pool Table + Stained Brass Overhead Billiard Lamp (Right Wall +X) ---
  const poolX = hw - 1.38;
  const poolZ = 1.15;
  kit.box(g, 1.28, 0.22, 2.22, kit.mat.darkPubWood, poolX, 0.80, poolZ);
  kit.box(g, 1.08, 0.06, 1.98, kit.mat.feltGreen, poolX, 0.92, poolZ);
  // Corner pocket brass castings & sculpted table legs
  const pLegs = [[-0.52, -0.94], [0.52, -0.94], [-0.52, 0.94], [0.52, 0.94]];
  for (let i = 0; i < pLegs.length; i++) {
    kit.box(g, 0.14, 0.68, 0.14, kit.mat.darkPubWood, poolX + pLegs[i][0], 0.38, poolZ + pLegs[i][1]);
    kit.cyl(g, 0.075, 0.06, kit.mat.brass, poolX + pLegs[i][0], 0.92, poolZ + pLegs[i][1]);
  }
  const ballOffsets = [
    [0, 0.55, kit.mat.quartzWhite],
    [0, -0.28, kit.mat.amberLed],
    [-0.08, -0.40, kit.mat.crimsonLed],
    [0.08, -0.40, kit.mat.formulaBlueBright],
    [0, -0.52, kit.mat.matteBlack],
    [-0.15, -0.52, kit.mat.emeraldLed],
  ];
  for (let i = 0; i < ballOffsets.length; i++) {
    const b = new THREE.Mesh(kit.geo.sphere, ballOffsets[i][2]);
    b.scale.setScalar(0.07);
    b.position.set(poolX + ballOffsets[i][0], 0.985, poolZ + ballOffsets[i][1]);
    g.add(b);
  }
  kit.cyl(g, 0.015, 1.30, kit.mat.lightOak, poolX + 0.44, 0.98, poolZ + 0.1, Math.PI * 0.5, 0, 0.10);
  // Stained brass billiard lamp suspended on twin chains + downward warm Edison RectAreaLight!
  kit.cyl(g, 0.016, H - 2.48, kit.mat.brass, poolX, (H + 2.48) * 0.5, poolZ - 0.52);
  kit.cyl(g, 0.016, H - 2.48, kit.mat.brass, poolX, (H + 2.48) * 0.5, poolZ + 0.52);
  kit.box(g, 0.36, 0.22, 1.52, kit.mat.brass, poolX, 2.40, poolZ);
  kit.box(g, 0.26, 0.05, 1.38, kit.mat.edisonBulb, poolX, 2.27, poolZ);

  // Signature LTC RectAreaLight #2: Warm Edison Pool Table Pendant Flood!
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'cornish',
    color: 0xffba5c,
    intensity: 5.4,
    dayIntensity: 4.4,
    nightIntensity: 6.4,
    width: 1.45,
    height: 2.15,
    x: poolX,
    y: 2.22,
    z: poolZ,
    rx: -Math.PI * 0.5,
  });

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
  ctx.venueGroups.valleybar = g;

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
    lightIntensity: 1.65,
  });
  ctx.lights.push({ light: ptLight, venueId: 'valleybar', day: 1.3, night: 2.35 });

  // Exposed underground steel ceiling girders & galvanized HVAC duct
  for (let bz = -hd + 1.8; bz <= hd - 1.6; bz += 2.2) {
    kit.box(g, W - 0.5, 0.15, 0.16, kit.mat.gunmetal, 0, H - 0.17, bz);
  }
  kit.cyl(g, 0.20, D - 1.2, kit.mat.gunmetal, 0.35, H - 0.34, 0, Math.PI * 0.5, 0, 0);

  // --- Iconic Glowing YELLOW NEON `VALLEY BAR` Alley Entry Transom Sign + 3D Neon Tubes (+Z Entry Lintel) ---
  const neonYellowTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 3.2,
    meshHeight: 0.88,
    bg: '#141016',
    bg2: '#1f1422',
    border: '#ffe135',
    bezelColor: '#1b161e',
    glow: true,
    lines: [
      { text: 'VALLEY BAR', fontFamily: FONT_SANS, weight: '900', color: '#ffe94a', glow: true, glowBlur: 24 },
      { text: '130 N CENTRAL · BASEMENT SPEAKEASY ↓', fontFamily: FONT_MONO, weight: '800', color: '#ff74cc' },
    ],
  });
  kit.makeSignMesh(g, 3.2, 0.88, neonYellowTex, {
    x: 0,
    y: 3.26,
    z: hd + 0.06,
    emissiveIntensity: 1.15,
  });
  // Glowing 3D Yellow Neon Tubes (emissiveIntensity >= 2.35 for HDR Bloom!) flanking entry transom
  kit.cyl(g, 0.026, 3.28, kit.mat.neonYellow, 0, 3.74, hd + 0.07, 0, 0, Math.PI * 0.5);
  kit.cyl(g, 0.026, 3.28, kit.mat.neonYellow, 0, 2.78, hd + 0.07, 0, 0, Math.PI * 0.5);
  kit.addExitPlaque(g, { x: 0, y: 3.04, z: hd - 0.28, ry: Math.PI, red: true });

  // Red velvet rope stanchions flanking alley entry + descending brick threshold tiles
  kit.cyl(g, 0.04, 0.94, kit.mat.brass, -dw * 0.5 - 0.14, 0.51, hd - 0.05);
  kit.cyl(g, 0.04, 0.94, kit.mat.brass, dw * 0.5 + 0.14, 0.51, hd - 0.05);
  for (let st = 0; st < 3; st++) {
    kit.box(g, dw - 0.15, 0.03, 0.42, kit.mat.concreteStep, 0, 0.055 + (2 - st) * 0.015, hd - 0.34 - st * 0.46);
  }

  // --- Glowing Neon Desert Mural Wall (Left Brick Wall -X, >= 0.06m proud!) + 3D Pink/Cyan Neon Tubes ---
  const muralW = Math.min(4.6, D * 0.60);
  const muralTex = makeNeonDesertMuralTexture(THREE, kit.disposables);
  kit.makeSignMesh(g, muralW, 2.25, muralTex, {
    x: -hw + 0.30,
    y: 1.98,
    z: 0.35,
    ry: Math.PI * 0.5,
    emissiveIntensity: 0.95,
  });
  // Real 3D Neon Pink & Cyan Accent Tubes (emissiveIntensity >= 2.15 for Bloom!) framing the brick mural
  kit.cyl(g, 0.025, muralW + 0.12, kit.mat.neonPink, -hw + 0.33, 3.16, 0.35, Math.PI * 0.5, 0, 0);
  kit.cyl(g, 0.025, muralW + 0.12, kit.mat.neonCyan, -hw + 0.33, 0.80, 0.35, Math.PI * 0.5, 0, 0);

  // Signature LTC RectAreaLight #1: Vibrant Neon Pink Wall Wash reflecting off dark red brick & wood floor!
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'valleybar',
    color: 0xff36a8,
    intensity: 6.8,
    dayIntensity: 5.5,
    nightIntensity: 7.8,
    width: 4.2,
    height: 1.8,
    x: -hw + 0.48,
    y: 2.02,
    z: 0.35,
    rx: 0,
    ry: -Math.PI * 0.5, // local -Z rotated -90° around Y shines toward +X across the speakeasy!
  });

  // --- Moody Brick Speakeasy Bar Counter (Right Wing +X) ---
  const barX = hw - 1.52;
  const barZ = 0.45;
  const barL = Math.min(3.8, D * 0.49);
  kit.box(g, 0.78, 1.08, barL, kit.mat.darkPubWood, barX, 0.58, barZ);
  kit.box(g, 0.96, 0.08, barL + 0.16, kit.mat.graniteDark, barX - 0.05, 1.15, barZ);
  // Brass footrail & vintage cocktail shaker on bar
  kit.cyl(g, 0.022, barL - 0.3, kit.mat.brass, barX - 0.46, 0.21, barZ, Math.PI * 0.5, 0, 0);
  kit.cyl(g, 0.042, 0.22, kit.mat.chrome, barX - 0.18, 1.30, barZ - 0.35);
  kit.cyl(g, 0.045, 0.12, kit.mat.brass, barX - 0.18, 1.25, barZ + 0.40);
  // Backlit moody spirits shelving + 3D bottles flush against right brick wall
  kit.box(g, 0.28, 1.98, barL - 0.32, kit.mat.darkPubWood, hw - 0.40, 1.82, barZ);
  kit.box(g, 0.04, 1.72, barL - 0.56, kit.mat.backlitBarMoody, hw - 0.56, 1.82, barZ);
  kit.box(g, 0.18, 0.04, barL - 0.56, kit.mat.darkPubWood, hw - 0.64, 1.48, barZ);
  kit.add3DBottleRow(g, { count: 8, span: barL - 0.9, x: hw - 0.65, y: 1.50, z: barZ, alongZ: true, seed: 733 });
  // Glowing yellow neon under-soffit tube above bar
  kit.cyl(g, 0.022, barL - 0.2, kit.mat.neonYellow, barX - 0.15, 2.95, barZ, Math.PI * 0.5, 0, 0);

  // Signature LTC RectAreaLight #2: Warm Electric Amber/Yellow Neon Bar Wash across brick & granite!
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'valleybar',
    color: 0xffd442,
    intensity: 5.2,
    dayIntensity: 4.2,
    nightIntensity: 6.2,
    width: 3.4,
    height: 1.15,
    x: barX - 0.28,
    y: 2.75,
    z: barZ,
    rx: -Math.PI * 0.5,
  });

  // 3 upgraded leather barstools
  for (let i = -1; i <= 1; i++) {
    kit.addBarstool(g, barX - 0.78, barZ + i * 1.12, kit.mat.leatherCharcoal, kit.mat.brass);
  }

  // --- Intimate Live Music Stage (Rear Wall -Z) with Pleated Velvet Curtains ---
  const stageW = Math.min(4.4, W * 0.54);
  const stageD = 1.95;
  const stageX = -0.95;
  const stageZ = -hd + 1.20;

  kit.box(g, stageW, 0.28, stageD, kit.mat.darkPubWood, stageX, 0.18, stageZ);
  // Brass stage riser edge trim & Edison footlights
  kit.box(g, stageW + 0.04, 0.05, 0.05, kit.mat.brass, stageX, 0.32, stageZ + stageD * 0.5);
  for (let fl = -1; fl <= 1; fl++) {
    kit.cyl(g, 0.04, 0.06, kit.mat.edisonBulb, stageX + fl * 1.15, 0.35, stageZ + stageD * 0.5 - 0.10);
  }
  // Sculpted pleated crimson velvet stage curtain panels (staggered drapery depth for realistic folds!)
  kit.box(g, stageW - 0.15, H - 0.52, 0.14, kit.mat.velvetRed, stageX, H * 0.52, -hd + 0.32);
  for (let dr = -3; dr <= 3; dr++) {
    kit.cyl(g, 0.15, H - 0.56, kit.mat.velvetRed, stageX + dr * ((stageW - 0.5) / 6), H * 0.52, -hd + 0.42);
  }
  kit.box(g, stageW, 0.12, 0.26, kit.mat.velvetRed, stageX, H - 0.34, -hd + 0.44); // top valance

  kit.cyl(g, 0.15, 0.03, kit.mat.chrome, stageX, 0.35, stageZ + 0.38);
  kit.cyl(g, 0.018, 1.44, kit.mat.chrome, stageX, 1.07, stageZ + 0.38);
  const micHead = new THREE.Mesh(kit.geo.sphere, kit.mat.chrome);
  micHead.scale.set(0.08, 0.11, 0.08);
  micHead.position.set(stageX, 1.84, stageZ + 0.38);
  g.add(micHead);
  kit.box(g, 0.62, 0.52, 0.30, kit.mat.obsidianWall, stageX - 1.25, 0.58, stageZ - 0.22);
  kit.box(g, 0.52, 0.38, 0.05, kit.mat.brass, stageX - 1.25, 0.58, stageZ - 0.04);
  kit.box(g, 0.48, 0.26, 0.34, kit.mat.gunmetal, stageX + 1.05, 0.44, stageZ + 0.46, -0.35, -0.25, 0);

  // Glowing 3D Pink Neon Halo Bar above stage + Zero-Clip `THE ROSE ROOM` sign
  kit.cyl(g, 0.032, stageW - 0.45, kit.mat.neonPink, stageX, 2.94, -hd + 0.52, 0, 0, Math.PI * 0.5);
  const roseTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 2.1,
    meshHeight: 0.56,
    bg: '#1c0812',
    bg2: '#2c0b1c',
    border: '#ff49b0',
    bezelColor: '#1a1016',
    glow: true,
    lines: [
      { text: 'THE ROSE ROOM', fontFamily: FONT_SANS, weight: '900', color: '#ff70cc', glow: true, glowBlur: 20 },
    ],
  });
  kit.makeSignMesh(g, 2.1, 0.56, roseTex, {
    x: stageX,
    y: 2.48,
    z: -hd + 0.54,
    emissiveIntensity: 1.05,
  });

  // Intimate candlelit speakeasy cocktail table (clear of doorway & bar!)
  kit.cyl(g, 0.38, 0.05, kit.mat.darkPubWood, -1.65, 0.78, 1.15);
  kit.cyl(g, 0.04, 0.74, kit.mat.gunmetal, -1.65, 0.40, 1.15);
  kit.cyl(g, 0.18, 0.03, kit.mat.gunmetal, -1.65, 0.055, 1.15);
  kit.cyl(g, 0.05, 0.14, kit.mat.crimsonLed, -1.65, 0.88, 1.15);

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
  ctx.venueGroups.rally = g;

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
    lightIntensity: 2.5,
  });
  ctx.lights.push({ light: ptLight, venueId: 'rally', day: 2.1, night: 3.3 });

  // Overhead Industrial Black-Steel Concert Lighting Truss Rig spanning ceiling
  for (let tz = -hd + 2.4; tz <= hd - 2.2; tz += 3.2) {
    kit.box(g, W - 1.6, 0.16, 0.22, kit.mat.gunmetal, 0, H - 0.42, tz);
    kit.box(g, W - 1.6, 0.08, 0.08, kit.mat.gunmetal, 0, H - 0.68, tz);
  }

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
    kit.addExitPlaque(g, { x: -2.25, y: 3.55, z: hd - 0.28, ry: Math.PI, red: true });
    kit.addExitPlaque(g, { x: 2.25, y: 3.55, z: hd - 0.28, ry: Math.PI, red: true });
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
    kit.addExitPlaque(g, { x: 0, y: 3.55, z: hd - 0.28, ry: Math.PI, red: true });
  }

  // Glowing Crimson LED Floor Guide Strips inlaid into Polished Dark Basalt (+0.04 above basalt floor!)
  const stripMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xff3238,
    emissive: 0xe6151a,
    emissiveIntensity: 2.35,
    roughness: 0.16,
  }));
  ctx.actionHooks.rallyFloorLedMat = stripMat;
  kit.box(g, 0.14, 0.02, D - 1.2, stripMat, -2.25, 0.08, 0);
  kit.box(g, 0.14, 0.02, D - 1.2, stripMat, 2.25, 0.08, 0);

  // Ribbed Obsidian Architectural Monolith Columns flanking the Vestibule & Hall
  for (let lz = -hd + 3.0; lz <= hd - 2.4; lz += 3.4) {
    kit.box(g, 0.68, H - 0.2, 0.82, kit.mat.gunmetal, -hw + 1.15, H * 0.5, lz);
    kit.box(g, 0.84, 0.26, 0.96, kit.mat.obsidianWall, -hw + 1.15, 0.17, lz);
    kit.box(g, 0.08, H - 0.6, 0.12, stripMat, -hw + 1.54, H * 0.5, lz);
    kit.box(g, 0.68, H - 0.2, 0.82, kit.mat.gunmetal, hw - 1.15, H * 0.5, lz);
    kit.box(g, 0.84, 0.26, 0.96, kit.mat.obsidianWall, hw - 1.15, 0.17, lz);
    kit.box(g, 0.08, H - 0.6, 0.12, stripMat, hw - 1.54, H * 0.5, lz);
  }

  // --- ZONE A: Illuminated AddToWallet Pass Pedestal (Center VIP Vestibule) ---
  const pedZ = hd - 3.65;
  kit.box(g, 1.48, 0.08, 1.48, kit.mat.obsidianWall, 0, 0.08, pedZ);
  kit.box(g, 1.35, 0.14, 1.35, kit.mat.gunmetal, 0, 0.16, pedZ);
  kit.box(g, 1.42, 0.04, 1.42, stripMat, 0, 0.12, pedZ);
  kit.box(g, 0.72, 1.12, 0.62, kit.mat.obsidianWall, 0, 0.72, pedZ);
  kit.box(g, 0.86, 1.14, 0.10, kit.mat.gunmetal, 0, 1.80, pedZ + 0.06, -0.30, 0, 0);

  // 100% Zero-Clip 1024x1408 Apple Wallet Pass Screens
  const walletTexDefault = makeWalletPassTexture(THREE, kit.disposables, { verified: false });
  const walletTexArmed = makeWalletPassTexture(THREE, kit.disposables, { verified: true });
  const walletMat = kit.track(new THREE.MeshStandardMaterial({
    map: walletTexDefault,
    emissive: 0xffffff,
    emissiveMap: walletTexDefault,
    emissiveIntensity: 0.85,
    roughness: 0.20,
  }));
  const walletScreen = new THREE.Mesh(kit.geo.plane, walletMat);
  walletScreen.scale.set(0.76, 1.04, 1);
  walletScreen.position.set(0, 1.82, pedZ + 0.145);
  walletScreen.rotation.x = -0.30;
  g.add(walletScreen);

  // Signature LTC RectAreaLight #1: Overhead VIP Pedestal Wash
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'rally',
    color: 0xffe4df,
    intensity: 3.4,
    dayIntensity: 3.0,
    nightIntensity: 4.0,
    width: 2.6,
    height: 2.6,
    x: 0,
    y: H - 0.75,
    z: pedZ,
    rx: -Math.PI * 0.5,
  });

  // Floating rotating crimson holographic verification ring above pedestal
  const holoRingMat = kit.track(new THREE.MeshStandardMaterial({
    color: 0xff3b3b,
    emissive: 0xe6151a,
    emissiveIntensity: 2.25,
    roughness: 0.18,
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

  // Zero-Clip Vestibule Rules Wall Plaque (Left Side Wall — fixes 102% clip!)
  const rallyInfoTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 5.2,
    meshHeight: 1.82,
    bg: '#0c0c10',
    bg2: '#1f0b0e',
    border: '#d8161c',
    bezelColor: '#1b1c22',
    lines: [
      { text: 'FUENTES RALLY III', fontFamily: FONT_SANS, weight: '900', color: '#f5f5f2', letterSpacing: 10 },
      { text: 'SAT DEC 19 · 8:00–11:59 PM MST · CLASSIFIED', fontFamily: FONT_MONO, weight: '800', color: '#ff964f' },
      { text: 'LIVE WALLET PASS · VENUE DROPS 24–72H PRIOR · PHOTO ID', fontFamily: FONT_MONO, weight: '700', color: '#ff6e74' },
    ],
  });
  kit.makeSignMesh(g, 5.2, 1.82, rallyInfoTex, {
    x: -hw + 0.34,
    y: 2.55,
    z: pedZ,
    ry: Math.PI * 0.5,
    emissiveIntensity: 0.72,
  });

  // --- ZONE B: Towering Atmospheric Classified Main Stage Preview Hall (Rear -Z) ---
  const stageZ = -hd + 3.2;
  const stageW = Math.min(11.5, W * 0.62);
  kit.box(g, stageW, 0.44, 3.8, kit.mat.gunmetal, 0, 0.26, stageZ);
  kit.box(g, stageW - 0.8, 0.06, 3.9, stripMat, 0, 0.50, stageZ);
  kit.box(g, 0.72, 1.24, 0.58, kit.mat.obsidianWall, 0, 1.12, stageZ + 0.85);
  kit.box(g, 0.78, 0.06, 0.64, stripMat, 0, 1.72, stageZ + 0.85);

  // Towering Backlit Crimson `I  I  I` Stage Monoliths on Rear Hall Wall + Dramatic Crimson RectAreaLight!
  const monoZ = -hd + 0.82;
  const monoXs = [-2.2, 0, 2.2];
  for (let i = 0; i < monoXs.length; i++) {
    const mh = i === 1 ? H - 1.0 : H - 1.45;
    kit.box(g, 0.88, mh, 0.42, kit.mat.crimsonLed, monoXs[i], 0.50 + mh * 0.5, monoZ);
  }

  // Signature LTC RectAreaLight #2: Dramatic Crimson Monolith Reflection Wash down polished dark basalt!
  kit.addAreaLight(g, anchor, ctx, {
    venueId: 'rally',
    color: 0xff241c,
    intensity: 6.4,
    dayIntensity: 5.4,
    nightIntensity: 7.5,
    width: 6.8,
    height: 4.6,
    x: 0,
    y: H * 0.48,
    z: monoZ + 0.35,
    rx: 0,
    ry: Math.PI, // shine forward (+Z) across stage & reflective basalt floor!
  });

  // Zero-Clip Classified Main Stage Overhead Banner (fixes 96% clip!)
  const rallyBannerTex = makeSignTexture(THREE, kit.disposables, {
    meshWidth: 7.2,
    meshHeight: 1.15,
    bg: '#0c0a0d',
    bg2: '#1b0b0e',
    border: '#d8161c',
    bezelColor: '#1b1c22',
    lines: [
      { text: 'CLASSIFIED MAIN STAGE · VENUE DROPS 24–72H PRIOR', fontFamily: FONT_MONO, weight: '800', color: '#ff9658' },
    ],
  });
  kit.makeSignMesh(g, 7.2, 1.15, rallyBannerTex, {
    x: 0,
    y: H - 1.05,
    z: 0.2,
    emissiveIntensity: 0.78,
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
    venueGroups: {},
    colliders: [],
    interactables: [],
    interactiveMeshes: [],
    slidingDoors: [],
    lights: [],
    areaLights: [],
    hearthLights: [],
    animatedFlames: [],
    poolWaters: [],
    rallyBeams: [],
    garageGate: null,
    actionHooks: {},
  };

  // Pre-allocated proximity buffer for zero-GC RectAreaLight gating (strictly <= 6 visible <= 8 GPU budget!)
  const MAX_VISIBLE_AREA_LIGHTS = 6;
  const areaCandidates = [];
  let visibleAreaLightCount = 0;

  // Build all 6 Phoenix Venues (7 Complete Walk-In Spaces!)
  buildSonestaInterior(THREE, kit, ctx);
  buildHIEInterior(THREE, kit, ctx);
  buildPCCInterior(THREE, kit, ctx);
  buildCentralStationInterior(THREE, kit, ctx);
  buildCornishPastyInterior(THREE, kit, ctx);
  buildValleyBarInterior(THREE, kit, ctx);
  buildFuentesRallyInterior(THREE, kit, ctx);

  // ---------------------------------------------------------------------------
  // 12B. PER-VENUE STATIC GEOMETRY MERGING & SIGN ATLASING
  //      Slashes 1,314 meshes -> < 140 total meshes while preserving 100% of
  //      sliding doors, Central Station QR gate arm, animations, lights & signs!
  // ---------------------------------------------------------------------------
  const sourceToBaseTex = new Map();
  if (kit.pbr?.textures) {
    for (const bundle of Object.values(kit.pbr.textures)) {
      if (!bundle || typeof bundle !== 'object') continue;
      for (const tex of Object.values(bundle)) {
        if (tex && tex.source?.uuid && !sourceToBaseTex.has(tex.source.uuid)) {
          sourceToBaseTex.set(tex.source.uuid, tex);
        }
      }
    }
  }

  const dynamicTextures = new Set();
  if (ctx.garageGate) {
    if (ctx.garageGate.texPending) dynamicTextures.add(ctx.garageGate.texPending);
    if (ctx.garageGate.texVerified) dynamicTextures.add(ctx.garageGate.texVerified);
  }
  if (ctx.actionHooks.rallyWallet) {
    if (ctx.actionHooks.rallyWallet.texDefault) dynamicTextures.add(ctx.actionHooks.rallyWallet.texDefault);
    if (ctx.actionHooks.rallyWallet.texArmed) dynamicTextures.add(ctx.actionHooks.rallyWallet.texArmed);
  }
  for (let i = 0; i < ctx.poolWaters.length; i++) {
    if (ctx.poolWaters[i]?.tex) dynamicTextures.add(ctx.poolWaters[i].tex);
  }

  const preserveMaterialSet = new Set();
  const addPreserveMat = (m) => { if (m) preserveMaterialSet.add(m); };
  addPreserveMat(ctx.actionHooks.sonestaKeycardMat);
  addPreserveMat(ctx.actionHooks.hieWarmerMat);
  addPreserveMat(ctx.actionHooks.hiePancakeMat);
  addPreserveMat(ctx.actionHooks.pccMagLedMat);
  addPreserveMat(ctx.actionHooks.rallyFloorLedMat);
  addPreserveMat(ctx.actionHooks.rallyWallet?.holoRingMat);
  addPreserveMat(ctx.garageGate?.kioskLedMat);
  addPreserveMat(ctx.garageGate?.qrLaserMat);

  const excludeSet = new Set();
  const excludeMaterials = new Set();
  for (let i = 0; i < ctx.slidingDoors.length; i++) {
    const d = ctx.slidingDoors[i];
    if (d.leftLeaf) excludeSet.add(d.leftLeaf);
    if (d.rightLeaf) excludeSet.add(d.rightLeaf);
    if (d.sensorLedMesh) excludeSet.add(d.sensorLedMesh);
    if (d.sensorLedMat) excludeMaterials.add(d.sensorLedMat);
  }
  if (ctx.garageGate) {
    if (ctx.garageGate.pivot) excludeSet.add(ctx.garageGate.pivot);
    if (ctx.garageGate.screenMat) excludeMaterials.add(ctx.garageGate.screenMat);
    if (ctx.garageGate.armLedMat) excludeMaterials.add(ctx.garageGate.armLedMat);
  }
  for (let i = 0; i < ctx.animatedFlames.length; i++) {
    if (ctx.animatedFlames[i]?.mesh) excludeSet.add(ctx.animatedFlames[i].mesh);
  }
  for (let i = 0; i < ctx.poolWaters.length; i++) {
    if (ctx.poolWaters[i]?.mat) excludeMaterials.add(ctx.poolWaters[i].mat);
  }
  for (let i = 0; i < ctx.rallyBeams.length; i++) {
    if (ctx.rallyBeams[i]?.pivot) excludeSet.add(ctx.rallyBeams[i].pivot);
  }
  if (ctx.actionHooks.rallyWallet) {
    if (ctx.actionHooks.rallyWallet.holoRing) excludeSet.add(ctx.actionHooks.rallyWallet.holoRing);
    if (ctx.actionHooks.rallyWallet.mat) excludeMaterials.add(ctx.actionHooks.rallyWallet.mat);
  }

  const extraRepeatClones = new Map();
  const getCanonicalRepeatTex = (tex) => {
    if (!tex) return null;
    const srcUuid = tex.source?.uuid;
    if (srcUuid && sourceToBaseTex.has(srcUuid)) {
      return sourceToBaseTex.get(srcUuid);
    }
    const rx = tex.repeat?.x ?? 1;
    const ry = tex.repeat?.y ?? 1;
    const ox = tex.offset?.x ?? 0;
    const oy = tex.offset?.y ?? 0;
    if (Math.abs(rx - 1) < 1e-4 && Math.abs(ry - 1) < 1e-4 && Math.abs(ox) < 1e-4 && Math.abs(oy) < 1e-4) {
      return tex;
    }
    const key = srcUuid || tex.uuid;
    if (extraRepeatClones.has(key)) return extraRepeatClones.get(key);
    const cloned = tex.clone();
    cloned.repeat.set(1, 1);
    cloned.offset.set(0, 0);
    cloned.needsUpdate = true;
    kit.disposables.push(cloned);
    extraRepeatClones.set(key, cloned);
    return cloned;
  };

  const getUniformRepeatInfo = (mat) => {
    const slots = [mat.map, mat.normalMap, mat.roughnessMap, mat.aoMap, mat.metalnessMap, mat.emissiveMap].filter(Boolean);
    if (slots.length === 0) return { canUnify: false, rx: 1, ry: 1, ox: 0, oy: 0 };
    let rx = null;
    let ry = null;
    let ox = null;
    let oy = null;
    for (let i = 0; i < slots.length; i++) {
      const t = slots[i];
      if (t.wrapS !== THREE.RepeatWrapping || t.wrapT !== THREE.RepeatWrapping) {
        return { canUnify: false, rx: 1, ry: 1, ox: 0, oy: 0 };
      }
      const trx = t.repeat?.x ?? 1;
      const try_ = t.repeat?.y ?? 1;
      const tox = t.offset?.x ?? 0;
      const toy = t.offset?.y ?? 0;
      if (rx === null) {
        rx = trx;
        ry = try_;
        ox = tox;
        oy = toy;
      } else if (
        Math.abs(trx - rx) > 1e-3 ||
        Math.abs(try_ - ry) > 1e-3 ||
        Math.abs(tox - ox) > 1e-3 ||
        Math.abs(toy - oy) > 1e-3
      ) {
        return { canUnify: false, rx: 1, ry: 1, ox: 0, oy: 0 };
      }
    }
    return { canUnify: true, rx: rx ?? 1, ry: ry ?? 1, ox: ox ?? 0, oy: oy ?? 0 };
  };

  const isSignAtlasEligible = (mat) => {
    if (!mat || !mat.map || !mat.map.isCanvasTexture || !mat.map.image) return false;
    if (dynamicTextures.has(mat.map)) return false;
    if (mat.normalMap || mat.roughnessMap || mat.aoMap || mat.metalnessMap) return false;
    if (mat.transparent) return false;
    if (mat.map.wrapS === THREE.RepeatWrapping || mat.map.wrapT === THREE.RepeatWrapping) return false;
    const rx = mat.map.repeat?.x ?? 1;
    const ry = mat.map.repeat?.y ?? 1;
    const ox = mat.map.offset?.x ?? 0;
    const oy = mat.map.offset?.y ?? 0;
    if (Math.abs(rx - 1) > 1e-4 || Math.abs(ry - 1) > 1e-4 || Math.abs(ox) > 1e-4 || Math.abs(oy) > 1e-4) {
      return false;
    }
    return true;
  };

  const compactContainerStaticMeshes = (container, labelPrefix, localExcludeSet) => {
    container.updateMatrixWorld(true);
    const invContainer = container.matrixWorld.clone().invert();
    const relMat = new THREE.Matrix4();

    const isExcludedNode = (obj) => {
      let cur = obj;
      while (cur && cur !== container) {
        if (localExcludeSet && localExcludeSet.has(cur)) return true;
        cur = cur.parent;
      }
      return false;
    };

    const candidates = [];
    container.traverse((obj) => {
      if (obj === container || !obj.isMesh || !obj.visible) return;
      if (isExcludedNode(obj)) return;
      const mat = obj.material;
      if (!mat || Array.isArray(mat) || excludeMaterials.has(mat)) return;
      relMat.multiplyMatrices(invContainer, obj.matrixWorld);
      candidates.push({ mesh: obj, mat, matrix: relMat.clone() });
    });

    if (candidates.length <= 1) return;

    const preserveBuckets = new Map();
    const signBuckets = new Map();
    const pbrBuckets = new Map();
    const untexTransBuckets = new Map();
    const untexOpaqueBuckets = new Map();

    const pushBucket = (mapObj, key, entry) => {
      let list = mapObj.get(key);
      if (!list) {
        list = [];
        mapObj.set(key, list);
      }
      list.push(entry);
    };

    for (let i = 0; i < candidates.length; i++) {
      const entry = candidates[i];
      const m = entry.mat;

      // 1. Mutated-material action hooks (merge geometry, preserve exact material instance!)
      if (preserveMaterialSet.has(m)) {
        pushBucket(preserveBuckets, m, entry);
        continue;
      }

      // 2. Per-venue static CanvasTexture sign atlases (emissive vs non-emissive)
      if (isSignAtlasEligible(m)) {
        const isEmissive = Boolean(
          m.emissiveMap === m.map ||
          (m.emissive && m.emissive.getHex() !== 0 && (m.emissiveIntensity ?? 1) > 0.05)
        );
        const side = m.side ?? THREE.FrontSide;
        pushBucket(signBuckets, `${isEmissive ? 'em' : 'lit'}|${side}`, entry);
        continue;
      }

      const hasAnyMap = Boolean(
        m.map || m.normalMap || m.roughnessMap || m.aoMap || m.metalnessMap || m.emissiveMap
      );

      // 3. PBR textured materials (batch by canonicalized map sources + roughness/metalness/transparency buckets)
      if (hasAnyMap) {
        const repInfo = getUniformRepeatInfo(m);
        const slotKey = (t) => {
          if (!t) return '-';
          if (repInfo.canUnify) return t.source?.uuid || t.uuid;
          return t.uuid;
        };
        const r = Number.isFinite(m.roughness) ? m.roughness : 0.5;
        const met = Number.isFinite(m.metalness) ? m.metalness : 0;
        const mBucket = met >= 0.65 ? 1 : 0;
        const rBucket = mBucket ? (r < 0.45 ? 0 : 1) : (r < 0.35 ? 0 : 1);
        const tr = m.transparent ? 1 : 0;
        const opBucket = tr ? Math.round((m.opacity ?? 1) * 5) : 5;
        const side = m.side ?? THREE.FrontSide;
        const key = [
          slotKey(m.map),
          slotKey(m.normalMap),
          slotKey(m.roughnessMap),
          slotKey(m.aoMap),
          slotKey(m.metalnessMap),
          slotKey(m.emissiveMap),
          tr,
          opBucket,
          side,
          rBucket,
          mBucket,
        ].join('|');
        entry.repInfo = repInfo;
        pushBucket(pbrBuckets, key, entry);
        continue;
      }

      // 4. Untextured transparent meshes (3D liquor bottles, partitions)
      if (m.transparent) {
        const r = Number.isFinite(m.roughness) ? m.roughness : 0.12;
        const opBucket = Math.round((m.opacity ?? 1) * 4);
        const rBucket = r < 0.3 ? 0 : 1;
        const side = m.side ?? THREE.FrontSide;
        const hasCC = (m.clearcoat ?? 0) > 0.05 ? 1 : 0;
        pushBucket(untexTransBuckets, `${opBucket}|${rBucket}|${side}|${hasCC}`, entry);
        continue;
      }

      // 5. Untextured opaque static meshes -> 4 PBR bands (emissive, metallic, semiGloss, matte)
      const r = Number.isFinite(m.roughness) ? m.roughness : 0.5;
      const met = Number.isFinite(m.metalness) ? m.metalness : 0;
      const isEmissive = Boolean(
        m.emissive && m.emissive.getHex() !== 0 && (m.emissiveIntensity ?? 1) >= 0.75
      );
      const band = isEmissive
        ? 'emissive'
        : met >= 0.5
          ? 'metallic'
          : r < 0.55
            ? 'semiGloss'
            : 'matte';
      const side = m.side ?? THREE.FrontSide;
      pushBucket(untexOpaqueBuckets, `${band}|${side}`, entry);
    }

    const mergedMeshesToAdd = [];
    const consumedMeshes = [];

    const emitMerged = (entries, buildOptsFn, buildMatFn, tagName) => {
      if (!entries || entries.length === 0) return;
      const bakedGeos = [];
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const opts = buildOptsFn(e);
        const bg = normalizeAndBakeGeometry(THREE, e.mesh, e.matrix, opts);
        if (bg) bakedGeos.push(bg);
      }
      if (bakedGeos.length === 0) return;
      const mergedGeo = mergeGeosSafe(THREE, bakedGeos);
      for (let i = 0; i < bakedGeos.length; i++) bakedGeos[i].dispose();
      if (!mergedGeo) return;

      const mat = buildMatFn(entries);
      kit.disposables.push(mergedGeo);
      const outMesh = new THREE.Mesh(mergedGeo, mat);
      outMesh.name = `${labelPrefix}_${tagName}`;
      outMesh.castShadow = false;
      outMesh.receiveShadow = false;
      mergedMeshesToAdd.push(outMesh);
      for (let i = 0; i < entries.length; i++) consumedMeshes.push(entries[i].mesh);
    };

    // Emit Bucket 1: Preserved mutated materials
    let bIdx = 0;
    for (const [origMat, entries] of preserveBuckets.entries()) {
      if (entries.length <= 1) continue;
      const needsUv1 = Boolean(origMat.aoMap && origMat.aoMap.channel === 1);
      emitMerged(
        entries,
        () => ({ needsColor: false, needsUv1 }),
        () => origMat,
        `dynMat_${bIdx++}`
      );
    }

    // Emit Bucket 2: Per-venue static CanvasTexture sign atlases
    bIdx = 0;
    for (const [key, entries] of signBuckets.entries()) {
      const [mode, sideStr] = key.split('|');
      const isEmissive = mode === 'em';
      const side = Number(sideStr);
      const uniqueTex = [];
      const seenTex = new Set();
      for (let i = 0; i < entries.length; i++) {
        const t = entries[i].mat.map;
        if (t && !seenTex.has(t)) {
          seenTex.add(t);
          uniqueTex.push(t);
        }
      }
      if (entries.length <= 1 && uniqueTex.length <= 1) continue;

      const atlas = buildVenueSignAtlas(THREE, uniqueTex, kit.disposables);
      if (!atlas) continue;

      emitMerged(
        entries,
        (e) => ({
          needsColor: false,
          uvAtlasRect: atlas.rects.get(e.mat.map) || { u0: 0, u1: 1, vBot: 0, vTop: 1 },
        }),
        () => {
          if (!atlas.isAtlas && entries.every((e) => e.mat === entries[0].mat)) {
            return entries[0].mat;
          }
          if (isEmissive) {
            let sumEmI = 0;
            for (let i = 0; i < entries.length; i++) {
              const emI = entries[i].mat.emissiveIntensity;
              sumEmI += Number.isFinite(emI) ? emI : 0.65;
            }
            const avgEmI = Math.max(0.45, Math.min(1.15, sumEmI / entries.length));
            return kit.track(new THREE.MeshStandardMaterial({
              color: 0xffffff,
              map: atlas.tex,
              emissive: 0xffffff,
              emissiveMap: atlas.tex,
              emissiveIntensity: avgEmI,
              roughness: 0.30,
              metalness: 0.08,
              side,
            }));
          }
          const ref = entries[0].mat;
          return kit.track(new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: atlas.tex,
            roughness: Number.isFinite(ref.roughness) ? ref.roughness : 0.85,
            metalness: Number.isFinite(ref.metalness) ? ref.metalness : 0.02,
            side,
          }));
        },
        `signAtlas_${mode}_${bIdx++}`
      );
    }

    // Emit Bucket 3: PBR textured materials
    bIdx = 0;
    for (const entries of pbrBuckets.values()) {
      if (entries.length <= 1) continue;
      const allSameMat = entries.every((e) => e.mat === entries[0].mat);
      const ref = entries[0].mat;
      const needsUv1 = Boolean(ref.aoMap && ref.aoMap.channel === 1);

      if (allSameMat) {
        emitMerged(
          entries,
          () => ({ needsColor: false, needsUv1 }),
          () => ref,
          `pbr_${bIdx++}`
        );
        continue;
      }

      const canUnify = entries.every((e) => e.repInfo?.canUnify);
      emitMerged(
        entries,
        (e) => ({
          needsColor: true,
          bakedColor: e.mat.color || { r: 1, g: 1, b: 1 },
          needsUv1,
          uvTransform: canUnify ? e.repInfo : null,
        }),
        () => {
          let sumR = 0;
          let sumM = 0;
          let sumEnv = 0;
          let sumOp = 0;
          let sumCC = 0;
          let sumCCR = 0;
          let sumAO = 0;
          let nsX = 0;
          let nsY = 0;
          let usePhysical = false;
          for (let i = 0; i < entries.length; i++) {
            const em = entries[i].mat;
            sumR += Number.isFinite(em.roughness) ? em.roughness : 0.5;
            sumM += Number.isFinite(em.metalness) ? em.metalness : 0;
            sumEnv += Number.isFinite(em.envMapIntensity) ? em.envMapIntensity : 1.0;
            sumOp += Number.isFinite(em.opacity) ? em.opacity : 1.0;
            sumAO += Number.isFinite(em.aoMapIntensity) ? em.aoMapIntensity : 0.75;
            if (em.clearcoat > 0 || em.sheen > 0) {
              usePhysical = true;
              sumCC += em.clearcoat || 0;
              sumCCR += em.clearcoatRoughness || 0.15;
            }
            if (em.normalScale) {
              nsX += em.normalScale.x;
              nsY += em.normalScale.y;
            } else {
              nsX += 1;
              nsY += 1;
            }
          }
          const n = entries.length;
          const pickTex = (t) => (t ? (canUnify ? getCanonicalRepeatTex(t) : t) : null);
          const opts = {
            color: 0xffffff,
            vertexColors: true,
            roughness: sumR / n,
            metalness: sumM / n,
            envMapIntensity: sumEnv / n,
            side: ref.side ?? THREE.FrontSide,
            transparent: Boolean(ref.transparent),
            opacity: ref.transparent ? sumOp / n : 1.0,
          };
          const cMap = pickTex(ref.map);
          const cNorm = pickTex(ref.normalMap);
          const cRough = pickTex(ref.roughnessMap);
          const cAo = pickTex(ref.aoMap);
          const cMet = pickTex(ref.metalnessMap);
          const cEm = pickTex(ref.emissiveMap);
          if (cMap) opts.map = cMap;
          if (cNorm) {
            opts.normalMap = cNorm;
            opts.normalScale = new THREE.Vector2(nsX / n, nsY / n);
          }
          if (cRough) opts.roughnessMap = cRough;
          if (cAo) {
            opts.aoMap = cAo;
            opts.aoMapIntensity = sumAO / n;
          }
          if (cMet) opts.metalnessMap = cMet;
          if (cEm) {
            opts.emissiveMap = cEm;
            opts.emissive = ref.emissive ? ref.emissive.clone() : new THREE.Color(0xffffff);
            opts.emissiveIntensity = ref.emissiveIntensity ?? 1.0;
          }
          if (usePhysical && typeof THREE.MeshPhysicalMaterial === 'function') {
            opts.clearcoat = sumCC / n;
            opts.clearcoatRoughness = sumCCR / n;
            return kit.track(new THREE.MeshPhysicalMaterial(opts));
          }
          return kit.track(new THREE.MeshStandardMaterial(opts));
        },
        `pbrVC_${bIdx++}`
      );
    }

    // Emit Bucket 4: Untextured transparent meshes (3D bar bottles, etc.)
    bIdx = 0;
    for (const entries of untexTransBuckets.values()) {
      if (entries.length <= 1) continue;
      const ref = entries[0].mat;
      emitMerged(
        entries,
        (e) => ({
          needsColor: true,
          bakedColor: e.mat.color || { r: 1, g: 1, b: 1 },
        }),
        () => {
          let sumR = 0;
          let sumM = 0;
          let sumOp = 0;
          let sumCC = 0;
          for (let i = 0; i < entries.length; i++) {
            const em = entries[i].mat;
            sumR += Number.isFinite(em.roughness) ? em.roughness : 0.1;
            sumM += Number.isFinite(em.metalness) ? em.metalness : 0.05;
            sumOp += Number.isFinite(em.opacity) ? em.opacity : 0.85;
            sumCC += Number.isFinite(em.clearcoat) ? em.clearcoat : 0;
          }
          const n = entries.length;
          const opts = {
            color: 0xffffff,
            vertexColors: true,
            transparent: true,
            opacity: sumOp / n,
            roughness: sumR / n,
            metalness: sumM / n,
            side: ref.side ?? THREE.FrontSide,
          };
          if (sumCC > 0 && typeof THREE.MeshPhysicalMaterial === 'function') {
            opts.clearcoat = sumCC / n;
            return kit.track(new THREE.MeshPhysicalMaterial(opts));
          }
          return kit.track(new THREE.MeshStandardMaterial(opts));
        },
        `trans_${bIdx++}`
      );
    }

    // Emit Bucket 5: Untextured opaque static meshes (4 PBR bands: matte, semiGloss, metallic, emissive)
    bIdx = 0;
    for (const [key, entries] of untexOpaqueBuckets.entries()) {
      if (entries.length <= 1) continue;
      const [band, sideStr] = key.split('|');
      const side = Number(sideStr);

      if (band === 'emissive') {
        const allSameMat = entries.every((e) => e.mat === entries[0].mat);
        if (allSameMat) {
          emitMerged(
            entries,
            () => ({ needsColor: false }),
            () => entries[0].mat,
            `emissive_${bIdx++}`
          );
        } else {
          emitMerged(
            entries,
            (e) => {
              const em = e.mat.emissive || { r: 1, g: 1, b: 1 };
              const emI = Number.isFinite(e.mat.emissiveIntensity) ? e.mat.emissiveIntensity : 1.5;
              const col = e.mat.color || { r: 0, g: 0, b: 0 };
              return {
                needsColor: true,
                bakedColor: {
                  r: em.r * emI + col.r * 0.14,
                  g: em.g * emI + col.g * 0.14,
                  b: em.b * emI + col.b * 0.14,
                },
              };
            },
            () => kit.track(new THREE.MeshBasicMaterial({
              color: 0xffffff,
              vertexColors: true,
              toneMapped: true,
              side,
            })),
            `emissiveVC_${bIdx++}`
          );
        }
        continue;
      }

      const allSameMat = entries.every((e) => e.mat === entries[0].mat);
      if (allSameMat) {
        emitMerged(
          entries,
          () => ({ needsColor: false }),
          () => entries[0].mat,
          `${band}_${bIdx++}`
        );
        continue;
      }

      emitMerged(
        entries,
        (e) => ({
          needsColor: true,
          bakedColor: e.mat.color || { r: 1, g: 1, b: 1 },
        }),
        () => {
          let sumR = 0;
          let sumM = 0;
          let sumCC = 0;
          let sumEnv = 0;
          for (let i = 0; i < entries.length; i++) {
            const em = entries[i].mat;
            sumR += Number.isFinite(em.roughness) ? em.roughness : 0.5;
            sumM += Number.isFinite(em.metalness) ? em.metalness : 0;
            sumCC += Number.isFinite(em.clearcoat) ? em.clearcoat : 0;
            sumEnv += Number.isFinite(em.envMapIntensity) ? em.envMapIntensity : 1.0;
          }
          const n = entries.length;
          const opts = {
            color: 0xffffff,
            vertexColors: true,
            roughness: sumR / n,
            metalness: sumM / n,
            envMapIntensity: sumEnv / n,
            side,
          };
          if (band === 'semiGloss' && sumCC > 0.05 && typeof THREE.MeshPhysicalMaterial === 'function') {
            opts.clearcoat = sumCC / n;
            opts.clearcoatRoughness = 0.15;
            return kit.track(new THREE.MeshPhysicalMaterial(opts));
          }
          return kit.track(new THREE.MeshStandardMaterial(opts));
        },
        `${band}VC_${bIdx++}`
      );
    }

    for (let i = 0; i < consumedMeshes.length; i++) {
      const m = consumedMeshes[i];
      if (m.parent) m.parent.remove(m);
    }
    for (let i = 0; i < mergedMeshesToAdd.length; i++) {
      container.add(mergedMeshesToAdd[i]);
    }

    // Prune empty non-excluded static wrapper groups (so scene graph stays lean)
    const pruneEmpty = (node) => {
      if (!node || !node.children) return;
      for (let i = node.children.length - 1; i >= 0; i--) {
        const ch = node.children[i];
        pruneEmpty(ch);
        if (
          ch !== container &&
          ch.isGroup &&
          ch.children.length === 0 &&
          (!localExcludeSet || !localExcludeSet.has(ch))
        ) {
          node.remove(ch);
        }
      }
    };
    pruneEmpty(container);
  };

  // First compact sub-parts inside each moving sliding door leaf (10 meshes/leaf -> 2-3 meshes/leaf)
  for (let i = 0; i < ctx.slidingDoors.length; i++) {
    const d = ctx.slidingDoors[i];
    if (d.leftLeaf) compactContainerStaticMeshes(d.leftLeaf, `${d.venueId}_doorL${i}`, null);
    if (d.rightLeaf) compactContainerStaticMeshes(d.rightLeaf, `${d.venueId}_doorR${i}`, null);
  }

  // Now merge all static geometry strictly WITHIN each of the 7 top-level Interior_* venue groups!
  for (let i = 0; i < VENUE_IDS.length; i++) {
    const vid = VENUE_IDS[i];
    const vg = ctx.venueGroups[vid];
    if (vg) {
      compactContainerStaticMeshes(vg, `static_${vid}`, excludeSet);
    }
  }

  // Enforce ZERO interior shadow casters across ALL surviving meshes & clean up interactiveMeshes
  root.traverse((obj) => {
    if (obj.isMesh || obj.isInstancedMesh) {
      obj.castShadow = false;
    }
  });
  ctx.interactiveMeshes = ctx.interactiveMeshes.filter((m) => Boolean(m && m.parent));

  // Pre-allocated per-venue visibility flags for zero-GC 95m culling in update()
  const venueVisible = {
    sonesta: true,
    hie: true,
    pcc: true,
    garage: true,
    cornish: true,
    valleybar: true,
    rally: true,
  };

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

    // 0. Per-Venue 95m Interior Distance Culling (uses cameraPos || playerPos)
    const camPos = (state?.cameraPos && Number.isFinite(state.cameraPos.x) && Number.isFinite(state.cameraPos.z))
      ? state.cameraPos
      : (px !== null && pz !== null ? playerPos : null);

    if (camPos) {
      const cx = camPos.x;
      const cz = camPos.z;
      for (let i = 0; i < VENUE_IDS.length; i++) {
        const vid = VENUE_IDS[i];
        const anc = resolvedAnchors[vid];
        const vg = ctx.venueGroups[vid];
        const isVis = anc ? (Math.hypot(cx - anc.x, cz - anc.z) < INTERIOR_CULL_RADIUS) : true;
        venueVisible[vid] = isVis;
        if (vg) vg.visible = isVis;
      }
    }

    // 1. Automatic Sliding Glass Doors (skip hidden venues for zero wasted CPU outside Phoenix!)
    for (let i = 0; i < ctx.slidingDoors.length; i++) {
      const d = ctx.slidingDoors[i];
      if (venueVisible[d.venueId] === false) continue;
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

    // 2. Central Station Animated 3D Red/White Striped Entry Gate Arm (updates whenever garage visible OR gate moving)
    if (ctx.garageGate) {
      const gGate = ctx.garageGate;
      const diff = gGate.targetAngle - gGate.angle;
      const isMoving = Math.abs(diff) > 0.001;
      if (venueVisible.garage !== false || isMoving || gGate.open) {
        if (isMoving) {
          const move = Math.sign(diff) * Math.min(Math.abs(diff), step * 2.45);
          gGate.angle += move;
        } else {
          gGate.angle = gGate.targetAngle;
        }
        gGate.pivot.rotation.z = gGate.angle;
        if (venueVisible.garage !== false) {
          const pulse = 1.65 + Math.sin(elapsed * (gGate.open ? 3.2 : 5.4)) * 0.42;
          gGate.kioskLedMat.emissiveIntensity = pulse;
          gGate.armLedMat.emissiveIntensity = gGate.open ? 2.1 : 1.5 + Math.sin(elapsed * 4.0) * 0.3;
        }
      }
    }

    // 3. Sonesta Fireplace Ember & Hearth Glow Flicker
    if (venueVisible.sonesta !== false) {
      for (let i = 0; i < ctx.animatedFlames.length; i++) {
        const f = ctx.animatedFlames[i];
        const s = 0.86 + Math.sin(elapsed * 8.5 + f.phase) * 0.16 + Math.cos(elapsed * 13.0) * 0.08;
        f.mesh.scale.y = 0.32 * s;
        f.mesh.position.y = f.baseY + (s - 1.0) * 0.06;
        f.mat.emissiveIntensity = 2.05 + Math.sin(elapsed * 10.5) * 0.48;
      }
    }
    for (let i = 0; i < ctx.hearthLights.length; i++) {
      const hl = ctx.hearthLights[i];
      const isVis = venueVisible[hl.venueId || 'sonesta'] !== false;
      hl.light.visible = isVis;
      if (isVis) {
        const flick = 0.88 + Math.sin(elapsed * 9.2 + hl.phase) * 0.14 + Math.cos(elapsed * 15.4 + hl.phase) * 0.07;
        hl.light.intensity = hl.base * flick;
      }
    }

    // 4. Sonesta Courtyard Pool Water Caustic Scroll
    if (venueVisible.sonesta !== false) {
      for (let i = 0; i < ctx.poolWaters.length; i++) {
        const pw = ctx.poolWaters[i];
        pw.tex.offset.x = (elapsed * 0.04) % 1;
        pw.tex.offset.y = (elapsed * 0.025 + Math.sin(elapsed * 0.7) * 0.03) % 1;
        pw.mat.emissiveIntensity = 0.54 + Math.sin(elapsed * 2.4) * 0.12;
      }
    }

    // 5. Fuentes Rally III Sweeping Volumetric Crimson Beams & Floating Holo Ring
    if (venueVisible.rally !== false) {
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

    // 7. Day / Dusk / Night Interior Point Light Scaling (culled on hidden venues!)
    const nightBlend = Number.isFinite(state?.nightFactor)
      ? Math.min(Math.max(state.nightFactor, 0), 1)
      : state?.isNight
        ? 1
        : 0;
    for (let i = 0; i < ctx.lights.length; i++) {
      const l = ctx.lights[i];
      const isVis = venueVisible[l.venueId] !== false;
      l.light.visible = isVis;
      if (isVis) {
        l.light.intensity = l.day + (l.night - l.day) * nightBlend;
      }
    }

    // 8. Proximity-Gated LTC RectAreaLight Manager (strictly <= 6 visible, hidden on culled venues!)
    const refX = camPos ? camPos.x : null;
    const refZ = camPos ? camPos.z : null;
    visibleAreaLightCount = 0;

    if (ctx.areaLights.length > 0) {
      if (refX === null || refZ === null) {
        for (let i = 0; i < ctx.areaLights.length; i++) {
          ctx.areaLights[i].light.visible = false;
        }
      } else {
        areaCandidates.length = 0;
        for (let i = 0; i < ctx.areaLights.length; i++) {
          const al = ctx.areaLights[i];
          al.light.visible = false;
          if (venueVisible[al.venueId] === false) continue;
          const dist = Math.hypot(refX - al.worldX, refZ - al.worldZ);
          al._dist = dist;
          if (dist <= al.activateRadius) {
            areaCandidates.push(al);
          }
        }
        if (areaCandidates.length > 1) {
          areaCandidates.sort((a, b) => a._dist - b._dist);
        }
        const limit = Math.min(MAX_VISIBLE_AREA_LIGHTS, areaCandidates.length);
        for (let i = 0; i < limit; i++) {
          const al = areaCandidates[i];
          const fadeStart = al.activateRadius * 0.72;
          const fadeSpan = Math.max(0.001, al.activateRadius - fadeStart);
          const distFade = al._dist <= fadeStart ? 1 : Math.max(0, 1 - (al._dist - fadeStart) / fadeSpan);
          let baseIntensity = al.day + (al.night - al.day) * nightBlend;
          if (al.flicker) {
            baseIntensity *= 0.88 + Math.sin(elapsed * 8.8 + al.flickerPhase) * 0.14 + Math.cos(elapsed * 14.2 + al.flickerPhase) * 0.06;
          }
          al.light.intensity = baseIntensity * distFade;
          al.light.visible = al.light.intensity > 0.02;
          if (al.light.visible) visibleAreaLightCount++;
        }
      }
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
      visibleAreaLights: visibleAreaLightCount,
      totalAreaLights: ctx.areaLights.length,
      lastSoundEvent,
      anchors: resolvedAnchors,
    };
  }

  function dispose() {
    // Only dispose resources created directly by venue-interiors.js (NEVER dispose shared pbr-materials.js library!)
    for (let i = 0; i < kit.disposables.length; i++) {
      kit.disposables[i]?.dispose?.();
    }
  }

  return {
    group: root,
    venueGroups: ctx.venueGroups,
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

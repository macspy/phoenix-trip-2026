// =============================================================================
// site/js/walkable-interiors.js
// Photorealistic AAA 3D Gas Stations, Walk-In C-Store Interiors,
// LTC RectAreaLight Canopy/Interior Lighting, Sobel PBR Materials,
// Zero-Clip Architectural Signage & Real-Time 3D Nozzle/Hose Fuel Pumping
// (Three.js 0.170.0 ESM)
//
// Locked 100% to:
//   - research/09-hyperreal-site-photo-recon.md (exact facades, canopies, food tenants!)
//   - site/js/world-terrain.js stationPads (64m x 74m dead-flat pads, local +X = highway,
//     local Y = 0.00 top surface, sweeping ramp enters at local X = +21.5, pitStop at X = +14)
//   - site/js/sign-factory.js (100% zero-clip typography & aspect-matched signage)
//   - site/js/pbr-materials.js (Sobel normal/roughness/AO PBR material suite)
//   - Zero external image fetches · Zero PII · >= 0.04m sign stand-off · Instanced 60 FPS
//
// Stations:
//   1. Costco #677 Burbank     (1051 W Burbank Blvd · Exit 146B · $4.839 Reg 87)
//   2. Costco #441 Palm Desert (72800 Dinah Shore Dr · Exit 131 · $4.159 Reg 87 + Solar Carports)
//   3. Love's #207 Coachella   (45761 Dillon Rd · Exit 146 · $4.299/$3.989 · Walk-In + Carl's Jr.)
//   4. Love's #286 Quartzsite  (760 S Quartzsite Blvd · Exit 17 · $3.099/$2.849 · SHOWPIECE Walk-In + Subway + Chester's!)
//   5. Pilot #328 Quartzsite   (1201 W Main St · Opposite Exit 17 · $3.099 [E15] TRAP + Taco Bell!)
// =============================================================================

import {
  drawFittedText,
  createArchitecturalSignTexture,
  createPylonTexture,
  createPumpScreenTexture,
  fitCanvasAspect,
  makeSafeCanvas,
} from './sign-factory.js';
import { createPBRMaterialLibrary, heightCanvasToNormalTexture } from './pbr-materials.js';

let addonMergeGeometries = null;
try {
  const bgu = await import('three/addons/utils/BufferGeometryUtils.js');
  addonMergeGeometries = bgu?.mergeGeometries || null;
} catch {
  addonMergeGeometries = null;
}

const FONT_SANS = '"Space Grotesk", "Inter", system-ui, -apple-system, Arial, sans-serif';
const FONT_BODY = '"Inter", system-ui, -apple-system, Arial, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

// -----------------------------------------------------------------------------
// 0. RESILIENT GEOMETRY MERGER, SIGN ATLAS PACKER & STATIC STATION BATCHER
// -----------------------------------------------------------------------------
function fallbackMergeGeometries(THREE, geometries) {
  if (!geometries || geometries.length === 0) return null;
  const valid = [];
  let totalVerts = 0;
  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i];
    const pos = g?.attributes?.position;
    if (!pos || pos.count <= 0) continue;
    valid.push(g);
    totalVerts += pos.count;
  }
  if (valid.length === 0) return null;

  const attrNames = Object.keys(valid[0].attributes);
  const outGeo = new THREE.BufferGeometry();

  for (let a = 0; a < attrNames.length; a++) {
    const name = attrNames[a];
    const firstAttr = valid[0].attributes[name];
    if (!firstAttr) continue;
    const itemSize = firstAttr.itemSize;
    const outArr = new Float32Array(totalVerts * itemSize);
    let offset = 0;
    for (let i = 0; i < valid.length; i++) {
      const attr = valid[i].attributes[name];
      const count = valid[i].attributes.position.count;
      if (attr && attr.itemSize === itemSize) {
        const src = attr.array;
        const len = count * itemSize;
        for (let k = 0; k < len; k++) {
          const v = src[k];
          outArr[offset + k] = Number.isFinite(v) ? v : (name === 'normal' && k % 3 === 1 ? 1 : 0);
        }
      } else if (name === 'color' && itemSize === 3) {
        for (let k = 0; k < count * 3; k++) outArr[offset + k] = 1;
      } else if (name === 'normal' && itemSize === 3) {
        for (let k = 0; k < count; k++) {
          outArr[offset + k * 3] = 0;
          outArr[offset + k * 3 + 1] = 1;
          outArr[offset + k * 3 + 2] = 0;
        }
      }
      offset += count * itemSize;
    }
    outGeo.setAttribute(name, new THREE.BufferAttribute(outArr, itemSize));
  }

  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();
  return outGeo;
}

function harmonizeAndMergeGeometries(THREE, geos, useGroups = false) {
  const valid = [];
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    if (g && g.attributes?.position && g.attributes.position.count > 0) {
      valid.push(g);
    }
  }
  if (valid.length === 0) return null;

  let needUv1 = false;
  let needColor = false;
  for (let i = 0; i < valid.length; i++) {
    if (valid[i].attributes.uv1) needUv1 = true;
    if (valid[i].attributes.color) needColor = true;
  }

  const allowed = new Set(['position', 'normal', 'uv']);
  if (needUv1) allowed.add('uv1');
  if (needColor) allowed.add('color');

  for (let i = 0; i < valid.length; i++) {
    const g = valid[i];
    const vCount = g.attributes.position.count;
    for (const key of Object.keys(g.attributes)) {
      if (!allowed.has(key)) g.deleteAttribute(key);
    }
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
    }
    if (needUv1 && !g.attributes.uv1) {
      const uvArr = g.attributes.uv.array;
      g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(uvArr), 2));
    }
    if (needColor && !g.attributes.color) {
      const col = new Float32Array(vCount * 3);
      col.fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
  }

  if (valid.length === 1 && !useGroups) {
    const single = valid[0].clone();
    single.computeBoundingBox();
    single.computeBoundingSphere();
    return single;
  }

  let merged = null;
  if (typeof addonMergeGeometries === 'function') {
    try {
      merged = addonMergeGeometries(valid, useGroups);
    } catch {
      merged = null;
    }
  }
  if (!merged) {
    merged = fallbackMergeGeometries(THREE, valid);
    if (merged && useGroups) {
      let start = 0;
      for (let i = 0; i < valid.length; i++) {
        const cnt = valid[i].attributes.position.count;
        merged.addGroup(start, cnt, i);
        start += cnt;
      }
    }
  }
  if (merged) {
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
  }
  return merged;
}

function swapTriangleVertices(attr, i1, i2) {
  const s = attr.itemSize;
  const arr = attr.array;
  const o1 = i1 * s;
  const o2 = i2 * s;
  for (let k = 0; k < s; k++) {
    const tmp = arr[o1 + k];
    arr[o1 + k] = arr[o2 + k];
    arr[o2 + k] = tmp;
  }
}

function prepareGeometryForMerge(THREE, srcGeo, matrix, opts = {}) {
  if (!srcGeo || !srcGeo.attributes?.position || srcGeo.attributes.position.count === 0) return null;
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  const posAttr = geo.attributes.position;
  if (!posAttr || posAttr.count === 0) {
    geo.dispose();
    return null;
  }
  const vCount = posAttr.count;

  // Keep only canonical attributes
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'uv1' && key !== 'color') {
      geo.deleteAttribute(key);
    }
  }
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
  }

  if (matrix) {
    geo.applyMatrix4(matrix);
    if (matrix.determinant() < 0) {
      for (let i = 0; i + 2 < vCount; i += 3) {
        swapTriangleVertices(geo.attributes.position, i + 1, i + 2);
        if (geo.attributes.uv) swapTriangleVertices(geo.attributes.uv, i + 1, i + 2);
        if (geo.attributes.uv1) swapTriangleVertices(geo.attributes.uv1, i + 1, i + 2);
        if (geo.attributes.color) swapTriangleVertices(geo.attributes.color, i + 1, i + 2);
      }
      geo.computeVertexNormals();
    }
  }

  // Sanitize positions and normals so ZERO NaNs can ever enter merged geometry
  const pArr = geo.attributes.position.array;
  for (let i = 0; i < pArr.length; i++) {
    if (!Number.isFinite(pArr[i])) pArr[i] = 0;
  }
  const nAttr = geo.attributes.normal;
  if (nAttr) {
    const nArr = nAttr.array;
    for (let i = 0; i < vCount; i++) {
      const idx = i * 3;
      const nx = nArr[idx];
      const ny = nArr[idx + 1];
      const nz = nArr[idx + 2];
      const lenSq = nx * nx + ny * ny + nz * nz;
      if (!Number.isFinite(lenSq) || lenSq < 1e-8) {
        nArr[idx] = 0;
        nArr[idx + 1] = 1;
        nArr[idx + 2] = 0;
      } else if (Math.abs(lenSq - 1) > 1e-3) {
        const inv = 1 / Math.sqrt(lenSq);
        nArr[idx] = nx * inv;
        nArr[idx + 1] = ny * inv;
        nArr[idx + 2] = nz * inv;
      }
    }
  }

  // UV transform (Sign Atlas remap OR repeating PBR UV scale)
  const uvAttr = geo.attributes.uv;
  if (opts.atlasRect) {
    const { u0, u1, vBot, vTop } = opts.atlasRect;
    const du = u1 - u0;
    const dv = vTop - vBot;
    for (let i = 0; i < vCount; i++) {
      const u = Math.min(1, Math.max(0, Number.isFinite(uvAttr.getX(i)) ? uvAttr.getX(i) : 0));
      const v = Math.min(1, Math.max(0, Number.isFinite(uvAttr.getY(i)) ? uvAttr.getY(i) : 0));
      uvAttr.setXY(i, u0 + u * du, vBot + v * dv);
    }
  } else if (opts.uvTransform) {
    const { rx = 1, ry = 1, ox = 0, oy = 0 } = opts.uvTransform;
    if (rx !== 1 || ry !== 1 || ox !== 0 || oy !== 0) {
      for (let i = 0; i < vCount; i++) {
        const u = Number.isFinite(uvAttr.getX(i)) ? uvAttr.getX(i) : 0;
        const v = Number.isFinite(uvAttr.getY(i)) ? uvAttr.getY(i) : 0;
        uvAttr.setXY(i, u * rx + ox, v * ry + oy);
      }
    }
  }

  if (opts.needUv1) {
    geo.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(uvAttr.array), 2));
  } else if (geo.attributes.uv1) {
    geo.deleteAttribute('uv1');
  }

  if (opts.bakeColor) {
    const cr = Number.isFinite(opts.bakeColor.r) ? opts.bakeColor.r : 1;
    const cg = Number.isFinite(opts.bakeColor.g) ? opts.bakeColor.g : 1;
    const cb = Number.isFinite(opts.bakeColor.b) ? opts.bakeColor.b : 1;
    const existing = geo.attributes.color;
    const colArr = new Float32Array(vCount * 3);
    if (existing && existing.itemSize >= 3) {
      for (let i = 0; i < vCount; i++) {
        colArr[i * 3] = existing.getX(i) * cr;
        colArr[i * 3 + 1] = existing.getY(i) * cg;
        colArr[i * 3 + 2] = existing.getZ(i) * cb;
      }
    } else {
      for (let i = 0; i < vCount; i++) {
        colArr[i * 3] = cr;
        colArr[i * 3 + 1] = cg;
        colArr[i * 3 + 2] = cb;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  } else if (geo.attributes.color) {
    geo.deleteAttribute('color');
  }

  return geo;
}

function packSignTilesIntoAtlas(tiles, atlasW = 2048, atlasH = 2048, pad = 4, bleed = 2) {
  const margin = pad + bleed;
  const tryLayout = (scale) => {
    const sorted = tiles
      .map((t) => ({
        tex: t.tex,
        srcW: t.srcW,
        srcH: t.srcH,
        pw: Math.max(16, Math.min(atlasW - margin * 2, Math.floor(t.srcW * scale))),
        ph: Math.max(16, Math.min(atlasH - margin * 2, Math.floor(t.srcH * scale))),
      }))
      .sort((a, b) => b.ph - a.ph || b.pw - a.pw);

    let curX = margin;
    let curY = margin;
    let shelfH = 0;
    const placed = new Map();

    for (let i = 0; i < sorted.length; i++) {
      const t = sorted[i];
      if (curX + t.pw + margin > atlasW) {
        curX = margin;
        curY += shelfH + margin * 2;
        shelfH = 0;
      }
      if (curY + t.ph + margin > atlasH) {
        return null;
      }
      placed.set(t.tex, {
        px: curX,
        py: curY,
        pw: t.pw,
        ph: t.ph,
        srcW: t.srcW,
        srcH: t.srcH,
        u0: curX / atlasW,
        u1: (curX + t.pw) / atlasW,
        vTop: 1 - curY / atlasH,
        vBot: 1 - (curY + t.ph) / atlasH,
      });
      curX += t.pw + margin * 2;
      if (t.ph > shelfH) shelfH = t.ph;
    }
    return placed;
  };

  // Pack 1:1 whenever possible; if a showpiece station exceeds 1 2048x2048 page, pick the largest uniform scale that fits 1 page!
  let layout = tryLayout(1.0);
  if (!layout) {
    let lo = 0.2;
    let hi = 1.0;
    for (let iter = 0; iter < 14; iter++) {
      const mid = (lo + hi) * 0.5;
      const attempt = tryLayout(mid);
      if (attempt) {
        layout = attempt;
        lo = mid;
      } else {
        hi = mid;
      }
    }
  }
  return layout;
}

function buildSignAtlasMesh(THREE, entries, isEmissive, disposables, emissiveMats) {
  if (!entries || entries.length === 0) return null;

  const uniqueTexMap = new Map();
  for (let i = 0; i < entries.length; i++) {
    const tex = entries[i].mat.map;
    if (!tex || uniqueTexMap.has(tex)) continue;
    const img = tex.image;
    const srcW = Math.max(16, Number(img?.width) || 512);
    const srcH = Math.max(16, Number(img?.height) || 256);
    uniqueTexMap.set(tex, { tex, srcW, srcH });
  }
  const tiles = Array.from(uniqueTexMap.values());
  if (tiles.length === 0) return null;

  const ATLAS_W = 2048;
  const ATLAS_H = 2048;
  const BLEED = 2;
  const layout = packSignTilesIntoAtlas(tiles, ATLAS_W, ATLAS_H, 4, BLEED);
  if (!layout) return null;

  const bundle = makeSafeCanvas(ATLAS_W, ATLAS_H);
  const { canvas, ctx, isMock } = bundle;
  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, ATLAS_W, ATLAS_H);

  if (!isMock) {
    for (const [tex, rect] of layout.entries()) {
      const img = tex.image;
      if (!img) continue;
      const { px, py, pw, ph, srcW, srcH } = rect;
      try {
        // 2px edge bleed on all 4 edges + corners to eliminate mipmap seam artifacts!
        ctx.drawImage(img, 0, 0, srcW, 1, px, py - BLEED, pw, BLEED);
        ctx.drawImage(img, 0, srcH - 1, srcW, 1, px, py + ph, pw, BLEED);
        ctx.drawImage(img, 0, 0, 1, srcH, px - BLEED, py, BLEED, ph);
        ctx.drawImage(img, srcW - 1, 0, 1, srcH, px + pw, py, BLEED, ph);
        ctx.drawImage(img, 0, 0, 1, 1, px - BLEED, py - BLEED, BLEED, BLEED);
        ctx.drawImage(img, srcW - 1, 0, 1, 1, px + pw, py - BLEED, BLEED, BLEED);
        ctx.drawImage(img, 0, srcH - 1, 1, 1, px - BLEED, py + ph, BLEED, BLEED);
        ctx.drawImage(img, srcW - 1, srcH - 1, 1, 1, px + pw, py + ph, BLEED, BLEED);
        ctx.drawImage(img, 0, 0, srcW, srcH, px, py, pw, ph);
      } catch {
        // Ignore mock image draws
      }
    }
  }

  const atlasTex = new THREE.CanvasTexture(canvas);
  atlasTex.anisotropy = 16;
  if (THREE.SRGBColorSpace) atlasTex.colorSpace = THREE.SRGBColorSpace;
  if (THREE.ClampToEdgeWrapping) {
    atlasTex.wrapS = THREE.ClampToEdgeWrapping;
    atlasTex.wrapT = THREE.ClampToEdgeWrapping;
  }
  atlasTex.needsUpdate = true;
  disposables.textures.push(atlasTex);

  const geos = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const rect = layout.get(e.mat.map);
    if (!rect) continue;
    const g = prepareGeometryForMerge(THREE, e.geo, e.matrix, {
      atlasRect: rect,
      needUv1: false,
      bakeColor: null,
    });
    if (g) geos.push(g);
  }

  const mergedGeo = harmonizeAndMergeGeometries(THREE, geos, false);
  for (let i = 0; i < geos.length; i++) geos[i].dispose();
  if (!mergedGeo) return null;
  disposables.geos.push(mergedGeo);

  const atlasMat = isEmissive
    ? new THREE.MeshStandardMaterial({
        map: atlasTex,
        color: '#ffffff',
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: atlasTex,
        emissiveIntensity: 0.42,
        roughness: 0.26,
        metalness: 0.04,
      })
    : new THREE.MeshStandardMaterial({
        map: atlasTex,
        color: '#ffffff',
        roughness: 0.28,
        metalness: 0.05,
      });

  disposables.mats.push(atlasMat);
  if (isEmissive && emissiveMats) {
    emissiveMats.push({ mat: atlasMat, day: 0.34, night: 1.05 });
  }

  const mesh = new THREE.Mesh(mergedGeo, atlasMat);
  mesh.name = isEmissive ? 'StaticSignAtlas_Emissive' : 'StaticSignAtlas_Opaque';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

const IMAGE_ID_CACHE = new WeakMap();
let NEXT_IMAGE_ID = 1;
function getTextureImageId(tex) {
  if (!tex) return 0;
  const keyObj = tex.image || tex;
  if (typeof keyObj !== 'object' || keyObj === null) return 0;
  let id = IMAGE_ID_CACHE.get(keyObj);
  if (!id) {
    id = NEXT_IMAGE_ID++;
    IMAGE_ID_CACHE.set(keyObj, id);
  }
  return id;
}

function getNormalizedRepeatTexture(THREE, tex, tracker) {
  if (!tex) return null;
  if (
    tex.repeat &&
    tex.repeat.x === 1 &&
    tex.repeat.y === 1 &&
    (!tex.offset || (tex.offset.x === 0 && tex.offset.y === 0)) &&
    tex.wrapS === THREE.RepeatWrapping &&
    tex.wrapT === THREE.RepeatWrapping
  ) {
    return tex;
  }
  const cloned = tex.clone();
  cloned.repeat.set(1, 1);
  if (cloned.offset) cloned.offset.set(0, 0);
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.needsUpdate = true;
  if (tracker) tracker.push(cloned);
  return cloned;
}

function isStaticSignCanvasMaterial(THREE, mat) {
  if (!mat || !mat.map || mat.transparent) return false;
  if (mat.normalMap || mat.roughnessMap || mat.aoMap || mat.metalnessMap) return false;
  const tex = mat.map;
  if (tex.userData && tex.userData.isDynamic) return false;
  if (tex.wrapS === THREE.RepeatWrapping || tex.wrapT === THREE.RepeatWrapping) return false;
  if (tex.repeat && (tex.repeat.x !== 1 || tex.repeat.y !== 1)) return false;
  const img = tex.image;
  if (!img || !Number.isFinite(img.width) || !Number.isFinite(img.height) || img.width <= 0 || img.height <= 0) {
    return false;
  }
  return Boolean(tex.isCanvasTexture || typeof img.getContext === 'function');
}

function mergeStaticStationGroup(THREE, stationGroup, excludeSet, disposables, emissiveMats, sharedGeoSet) {
  stationGroup.updateMatrixWorld(true);
  const invStationMatrix = stationGroup.matrixWorld.clone().invert();

  const isExcluded = (obj) => {
    let cur = obj;
    while (cur && cur !== stationGroup) {
      if (excludeSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  const staticObjs = [];
  stationGroup.traverse((obj) => {
    if (obj === stationGroup) return;
    if (obj.isLight) return;
    if (isExcluded(obj)) return;
    if (obj.isMesh || obj.isInstancedMesh) {
      staticObjs.push(obj);
    }
  });

  if (staticObjs.length === 0) return;

  const opaqueSignEntries = [];
  const emissiveSignEntries = [];
  const pbrBuckets = new Map();
  const untexturedOpaqueBuckets = {
    emissive: [],
    matte: [],
    semiGlossShadow: [],
    semiGlossProps: [],
    metallic: [],
  };
  const transparentEntries = [];

  const tmpRelMatrix = new THREE.Matrix4();
  const tmpInstMatrix = new THREE.Matrix4();
  const tmpFinalMatrix = new THREE.Matrix4();
  const tmpColor = new THREE.Color();
  const tmpInstColor = new THREE.Color();
  const whiteColor = new THREE.Color('#ffffff');

  const pushEntry = (obj, mat, geo, worldRelMatrix, instColor) => {
    if (!mat || !geo) return;
    const isMajorShadow = Boolean(obj.userData?.majorShadowCaster);

    // (d) Transparent glass / cages / sneeze guards
    if (mat.transparent) {
      tmpColor.copy(mat.color || whiteColor);
      if (instColor) tmpColor.multiply(instColor);
      if (mat.emissive && (mat.emissiveIntensity || 0) > 0.25) {
        tmpColor.lerp(mat.emissive, 0.35);
      }
      transparentEntries.push({
        geo,
        matrix: worldRelMatrix.clone(),
        color: tmpColor.clone(),
        opacity: mat.opacity ?? 0.34,
      });
      return;
    }

    // (a) Static CanvasTexture Sign Atlases
    if (isStaticSignCanvasMaterial(THREE, mat)) {
      const isEm = Boolean(
        mat.emissiveMap ||
          ((mat.emissiveIntensity || 0) > 0.05 &&
            mat.emissive &&
            mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05)
      );
      const list = isEm ? emissiveSignEntries : opaqueSignEntries;
      list.push({ geo, mat, matrix: worldRelMatrix.clone() });
      return;
    }

    // (b) PBR / Repeating Textured Materials
    if (mat.map || mat.normalMap || mat.roughnessMap || mat.aoMap) {
      const rBucket = (mat.roughness ?? 0.5) < 0.55 ? 0 : 1;
      const mBucket = (mat.metalness ?? 0) >= 0.45 ? 1 : 0;
      const key = [
        getTextureImageId(mat.map),
        getTextureImageId(mat.normalMap),
        getTextureImageId(mat.roughnessMap),
        getTextureImageId(mat.aoMap),
        mat.side ?? THREE.FrontSide,
        rBucket,
        mBucket,
        isMajorShadow ? 1 : 0,
      ].join('|');

      let bucket = pbrBuckets.get(key);
      if (!bucket) {
        bucket = {
          sampleMat: mat,
          castShadow: isMajorShadow,
          receiveShadow: false,
          entries: [],
        };
        pbrBuckets.set(key, bucket);
      }
      if (obj.receiveShadow) bucket.receiveShadow = true;

      tmpColor.copy(mat.color || whiteColor);
      if (instColor) tmpColor.multiply(instColor);
      const refTex = mat.map || mat.normalMap || mat.roughnessMap || mat.aoMap;
      const uvTransform = refTex
        ? {
            rx: refTex.repeat?.x ?? 1,
            ry: refTex.repeat?.y ?? 1,
            ox: refTex.offset?.x ?? 0,
            oy: refTex.offset?.y ?? 0,
          }
        : null;

      bucket.entries.push({
        geo,
        matrix: worldRelMatrix.clone(),
        color: tmpColor.clone(),
        uvTransform,
      });
      return;
    }

    // (c) Untextured Opaque Meshes -> 4 clean PBR bands (emissive, matte, metallic, semiGloss [+ canopy shadow])
    const emLum =
      mat.emissive && (mat.emissiveIntensity || 0) > 0
        ? (mat.emissive.r + mat.emissive.g + mat.emissive.b) * (mat.emissiveIntensity || 0)
        : 0;
    const isEmissiveBand = emLum >= 0.25 && !isMajorShadow;

    if (isEmissiveBand) {
      // Preserve true hue for LEDs, troffers, cooler back glow, NFC green, octane buttons!
      tmpColor.copy(mat.emissive || mat.color || whiteColor);
      if (instColor) tmpColor.multiply(instColor);
      const boost = Math.min(1.05, Math.max(0.75, 0.72 + (mat.emissiveIntensity || 0.5) * 0.22));
      tmpColor.multiplyScalar(boost);
      untexturedOpaqueBuckets.emissive.push({
        geo,
        matrix: worldRelMatrix.clone(),
        color: tmpColor.clone(),
      });
      return;
    }

    tmpColor.copy(mat.color || whiteColor);
    if (instColor) tmpColor.multiply(instColor);

    if (isMajorShadow) {
      untexturedOpaqueBuckets.semiGlossShadow.push({
        geo,
        matrix: worldRelMatrix.clone(),
        color: tmpColor.clone(),
      });
    } else if ((mat.metalness ?? 0) >= 0.45) {
      untexturedOpaqueBuckets.metallic.push({
        geo,
        matrix: worldRelMatrix.clone(),
        color: tmpColor.clone(),
      });
    } else if ((mat.roughness ?? 0.5) >= 0.65) {
      untexturedOpaqueBuckets.matte.push({
        geo,
        matrix: worldRelMatrix.clone(),
        color: tmpColor.clone(),
      });
    } else {
      untexturedOpaqueBuckets.semiGlossProps.push({
        geo,
        matrix: worldRelMatrix.clone(),
        color: tmpColor.clone(),
      });
    }
  };

  for (let i = 0; i < staticObjs.length; i++) {
    const obj = staticObjs[i];
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const geo = obj.geometry;
    if (!mat || !geo) continue;

    tmpRelMatrix.multiplyMatrices(invStationMatrix, obj.matrixWorld);

    if (obj.isInstancedMesh) {
      const count = obj.count || 0;
      const hasInstCol = Boolean(obj.instanceColor);
      for (let k = 0; k < count; k++) {
        obj.getMatrixAt(k, tmpInstMatrix);
        tmpFinalMatrix.multiplyMatrices(tmpRelMatrix, tmpInstMatrix);
        let c = null;
        if (hasInstCol) {
          obj.getColorAt(k, tmpInstColor);
          c = tmpInstColor;
        }
        pushEntry(obj, mat, geo, tmpFinalMatrix, c);
      }
    } else {
      pushEntry(obj, mat, geo, tmpRelMatrix, null);
    }
  }

  // Remove old static meshes & dispose inline non-shared geometries
  const disposedGeos = new Set();
  for (let i = 0; i < staticObjs.length; i++) {
    const obj = staticObjs[i];
    if (obj.parent) obj.parent.remove(obj);
    const geo = obj.geometry;
    if (geo && (!sharedGeoSet || !sharedGeoSet.has(geo)) && !disposedGeos.has(geo)) {
      disposedGeos.add(geo);
      geo.dispose();
    }
    if (typeof obj.dispose === 'function') obj.dispose();
  }

  // Prune now-empty nested static Groups (keep lights & excluded subtrees intact!)
  const pruneEmptyGroups = (node) => {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const ch = node.children[i];
      if (ch.isGroup && !excludeSet.has(ch)) {
        pruneEmptyGroups(ch);
        if (ch.children.length === 0) {
          node.remove(ch);
        }
      }
    }
  };
  pruneEmptyGroups(stationGroup);

  // (a) Emit 1 Opaque + 1 Emissive Sign Atlas Mesh
  const opaqueSignMesh = buildSignAtlasMesh(THREE, opaqueSignEntries, false, disposables, emissiveMats);
  if (opaqueSignMesh) stationGroup.add(opaqueSignMesh);
  const emissiveSignMesh = buildSignAtlasMesh(THREE, emissiveSignEntries, true, disposables, emissiveMats);
  if (emissiveSignMesh) stationGroup.add(emissiveSignMesh);

  // (b) Emit Merged PBR Textured Meshes (tints baked in vertex colors, repeat baked in UVs!)
  for (const [, bucket] of pbrBuckets.entries()) {
    const sm = bucket.sampleMat;
    const needUv1 = Boolean(sm.aoMap);
    const geos = [];
    for (let i = 0; i < bucket.entries.length; i++) {
      const e = bucket.entries[i];
      const g = prepareGeometryForMerge(THREE, e.geo, e.matrix, {
        uvTransform: e.uvTransform,
        needUv1,
        bakeColor: e.color,
      });
      if (g) geos.push(g);
    }
    const mergedGeo = harmonizeAndMergeGeometries(THREE, geos, false);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!mergedGeo) continue;
    disposables.geos.push(mergedGeo);

    const rBucket = (sm.roughness ?? 0.5) < 0.55;
    const mBucket = (sm.metalness ?? 0) >= 0.45;
    const matCfg = {
      color: '#ffffff',
      vertexColors: true,
      roughness: mBucket ? 0.36 : rBucket ? (sm.roughness ?? 0.35) : (sm.roughness ?? 0.86),
      metalness: mBucket ? 0.78 : (sm.metalness ?? 0.04),
      side: sm.side ?? THREE.FrontSide,
      envMapIntensity: sm.envMapIntensity ?? 0.4,
    };
    if (sm.map) matCfg.map = getNormalizedRepeatTexture(THREE, sm.map, disposables.textures);
    if (sm.normalMap) {
      matCfg.normalMap = getNormalizedRepeatTexture(THREE, sm.normalMap, disposables.textures);
      matCfg.normalScale = sm.normalScale ? sm.normalScale.clone() : new THREE.Vector2(0.7, 0.7);
    }
    if (sm.roughnessMap) matCfg.roughnessMap = getNormalizedRepeatTexture(THREE, sm.roughnessMap, disposables.textures);
    if (sm.aoMap) {
      matCfg.aoMap = getNormalizedRepeatTexture(THREE, sm.aoMap, disposables.textures);
      matCfg.aoMapIntensity = sm.aoMapIntensity ?? 0.8;
    }

    const mergedMat = new THREE.MeshStandardMaterial(matCfg);
    disposables.mats.push(mergedMat);
    const mesh = new THREE.Mesh(mergedGeo, mergedMat);
    mesh.name = bucket.castShadow ? 'StaticPBR_ShadowShell' : 'StaticPBR_Batch';
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    stationGroup.add(mesh);
  }

  // (c) Emit Untextured Opaque PBR Band Meshes
  const emitUntexturedBand = (entries, name, mat, castShadow, receiveShadow) => {
    if (!entries || entries.length === 0) return;
    const geos = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const g = prepareGeometryForMerge(THREE, e.geo, e.matrix, {
        bakeColor: e.color,
        needUv1: false,
      });
      if (g) geos.push(g);
    }
    const mergedGeo = harmonizeAndMergeGeometries(THREE, geos, false);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!mergedGeo) return;
    disposables.geos.push(mergedGeo);
    disposables.mats.push(mat);
    const mesh = new THREE.Mesh(mergedGeo, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    stationGroup.add(mesh);
  };

  if (untexturedOpaqueBuckets.matte.length > 0) {
    emitUntexturedBand(
      untexturedOpaqueBuckets.matte,
      'StaticUntextured_Matte',
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.04,
        envMapIntensity: 0.25,
      }),
      false,
      true
    );
  }

  if (untexturedOpaqueBuckets.semiGlossShadow.length > 0) {
    emitUntexturedBand(
      untexturedOpaqueBuckets.semiGlossShadow,
      'StaticUntextured_CanopyShadow',
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.34,
        metalness: 0.16,
      }),
      true,
      true
    );
  }

  if (untexturedOpaqueBuckets.semiGlossProps.length > 0) {
    emitUntexturedBand(
      untexturedOpaqueBuckets.semiGlossProps,
      'StaticUntextured_SemiGloss',
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.36,
        metalness: 0.18,
      }),
      false,
      true
    );
  }

  if (untexturedOpaqueBuckets.metallic.length > 0) {
    emitUntexturedBand(
      untexturedOpaqueBuckets.metallic,
      'StaticUntextured_Metallic',
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.42,
        metalness: 0.62,
      }),
      false,
      true
    );
  }

  if (untexturedOpaqueBuckets.emissive.length > 0) {
    const emMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      vertexColors: true,
    });
    if (emissiveMats) {
      emissiveMats.push({ mat: emMat, isColorScale: true, day: 0.96, night: 1.18 });
    }
    emitUntexturedBand(untexturedOpaqueBuckets.emissive, 'StaticUntextured_Emissive', emMat, false, false);
  }

  // (d) Emit Unified Clearcoat Transparent Glass / Sneeze Guard / Cage Mesh
  if (transparentEntries.length > 0) {
    const geos = [];
    for (let i = 0; i < transparentEntries.length; i++) {
      const e = transparentEntries[i];
      const g = prepareGeometryForMerge(THREE, e.geo, e.matrix, {
        bakeColor: e.color,
        needUv1: false,
      });
      if (g) geos.push(g);
    }
    const mergedGeo = harmonizeAndMergeGeometries(THREE, geos, false);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (mergedGeo) {
      disposables.geos.push(mergedGeo);
      const GlassCtor = typeof THREE.MeshPhysicalMaterial === 'function' ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
      const glassMat = new GlassCtor({
        color: '#ffffff',
        vertexColors: true,
        transparent: true,
        opacity: 0.34,
        roughness: 0.08,
        metalness: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
        ...(GlassCtor === THREE.MeshPhysicalMaterial ? { clearcoat: 0.85, clearcoatRoughness: 0.08 } : {}),
      });
      disposables.mats.push(glassMat);
      const glassMesh = new THREE.Mesh(mergedGeo, glassMat);
      glassMesh.name = 'StaticTransparent_Glass';
      glassMesh.castShadow = false;
      glassMesh.receiveShadow = false;
      stationGroup.add(glassMesh);
    }
  }
}

// -----------------------------------------------------------------------------
// 1. VERIFIED PHOTO-ACCURATE ARCHITECTURAL PROFILES
// -----------------------------------------------------------------------------
const STATION_PROFILES = {
  burbank: {
    id: 'burbank',
    brand: 'costco',
    title: 'COSTCO #677 BURBANK',
    shortTitle: 'Costco Burbank',
    address: '1051 W Burbank Blvd · I-5 Exit 146B',
    priceStr: '4.83',
    priceFrac: '9',
    priceNum: 4.839,
    premPriceStr: '5.19',
    premPriceFrac: '9',
    premPriceNum: 5.199,
    altPriceLabel: 'PREM 91 · $5.19⁹',
    netNote: 'MEMBERS ONLY · VISA / PIN DEBIT · LAUNCH SPLASH 11–12 GAL',
    canopyClearance: 5.5,
    canopyW: 21.0,
    canopyD: 32.0,
    islandXs: [9.0, 18.2],
    pumpsPerIsland: 4, // 8 double-sided dispensers = 16 fueling positions
    storeW: 15.0,
    storeD: 40.0,
    storeH: 9.6,
    wallStyle: 'tiltup_concrete',
    wallColor: '#e4e2dc',
    wallBandColor: '#ccc9c2',
    trimColor: '#e31837',
    accentColor: '#005daa',
    fasciaBg: '#eceeef',
    fasciaStripe: '#e31837',
    fasciaTop: '#005daa',
    pylonH: 15.5,
    hasWalkInCStore: false,
    hasPalms: false,
    hasSolarCarports: false,
    hasStallLights: true,
    vestibuleSign: 'WAREHOUSE ENTRANCE · TIRE CENTER · $1.50 FOOD COURT',
    vestibulePrompt: 'Check Costco #677 Burbank Outdoor Food Court & Warehouse Entrance',
    foodTenants: null,
  },
  palmdesert: {
    id: 'palmdesert',
    brand: 'costco',
    title: 'COSTCO #441 PALM DESERT',
    shortTitle: 'Costco Palm Desert',
    address: '72800 Dinah Shore Dr · I-10 Exit 131',
    priceStr: '4.15',
    priceFrac: '9',
    priceNum: 4.159,
    premPriceStr: '4.49',
    premPriceFrac: '9',
    premPriceNum: 4.499,
    altPriceLabel: 'PREM 91 · $4.49⁹',
    netNote: 'CHEAPEST CA REG 87 · SPLASH 9–11 GAL + RESTROOMS (REST AREAS CLOSED!)',
    canopyClearance: 5.5,
    canopyW: 21.0,
    canopyD: 32.0,
    islandXs: [9.0, 18.2],
    pumpsPerIsland: 4,
    storeW: 15.0,
    storeD: 40.0,
    storeH: 9.4,
    wallStyle: 'desert_stucco',
    wallColor: '#f2e5d2',
    wallBandColor: '#d9c8ae',
    trimColor: '#b85536',
    accentColor: '#005daa',
    fasciaBg: '#f0efea',
    fasciaStripe: '#e31837',
    fasciaTop: '#005daa',
    pylonH: 16.0,
    hasWalkInCStore: false,
    hasPalms: true,
    hasSolarCarports: true,
    hasStallLights: true,
    vestibuleSign: 'RESTROOMS · OUTDOOR FOOD COURT $1.50 HOT DOG · WAREHOUSE',
    vestibulePrompt: 'Visit Costco #441 Palm Desert Restrooms & $1.50 Food Court Patio',
    foodTenants: null,
  },
  coachella: {
    id: 'coachella',
    brand: 'loves',
    title: "LOVE'S #207 COACHELLA",
    shortTitle: "Love's Coachella",
    address: '45761 Dillon Rd · I-10 Exit 146',
    priceStr: '4.29',
    priceFrac: '9',
    priceNum: 4.299,
    netAppPrice: 3.989,
    dieselStr: '5.19⁹',
    dieselBase: '5.19',
    dieselFrac: '9',
    altPriceLabel: 'DSL $5.19⁹ · -10¢ APP → $3.98⁹ NET',
    netNote: "24/7 NON-MEMBER · LOVE'S APP -10¢ + PAYPAL 5% = $3.989 NET!",
    canopyClearance: 6.0,
    canopyW: 20.0,
    canopyD: 28.0,
    islandXs: [9.2, 18.2],
    pumpsPerIsland: 4,
    storeW: 15.0,
    storeD: 18.0,
    storeH: 4.35,
    parapetH: 1.55,
    wallStyle: 'loves_remodel',
    wallColor: '#f2e4ce',
    wainscotColor: '#565a62',
    trimColor: '#d61a1f',
    accentColor: '#ffd100',
    fasciaBg: '#ffd100',
    fasciaStripe: '#d61a1f',
    fasciaTop: '#ffffff',
    pylonH: 24.5,
    hasWalkInCStore: true,
    hasTruckDieselBay: true,
    hasPalms: true,
    isShowpiece: false,
    coolerDoors: 10,
    muralSubtitle: "COACHELLA #207 · I-10 EXIT 146 · CARL'S JR. INSIDE · 24/7",
    pylonFooter: "CARL'S JR. · FRESH COFFEE · 24/7",
    foodTenants: [
      {
        id: 'carlsjr',
        name: "CARL'S JR.",
        tagline: 'CHARBROILED BURGERS · HAPPY STAR',
        brandBg: '#18181b',
        brandHeader: '#d61a1f',
        brandAccent: '#ffd100',
        textColor: '#ffffff',
        hasStarLogo: true,
        items: [
          'FAMOUS STAR W/ CHEESE COMBO · $10.49',
          'WESTERN BACON CHEESEBURGER · $11.29',
          'CRISPY CHICKEN TENDERS (5 PC) · $8.99',
          'CRISSCUT FRIES & HAND-SCOOPED SHAKE · 24/7',
        ],
        prompt: "Check Carl's Jr. Walk-Up Counter inside Love's #207 Coachella",
      },
    ],
  },
  quartzsite: {
    id: 'quartzsite',
    brand: 'loves',
    title: "LOVE'S #286 QUARTZSITE",
    shortTitle: "Love's Quartzsite",
    address: '760 S Quartzsite Blvd · I-10 Exit 17',
    priceStr: '3.09',
    priceFrac: '9',
    priceNum: 3.099,
    netAppPrice: 2.849,
    dieselStr: '3.49⁹',
    dieselBase: '3.49',
    dieselFrac: '9',
    altPriceLabel: 'DSL $3.49⁹ · -10¢ APP → $2.84⁹ NET!',
    netNote: "CROWN STOP · PURE REG 87 (NO E15!) · FILL TO 36 GAL · $2.849 NET!",
    canopyClearance: 6.2,
    canopyW: 21.0,
    canopyD: 30.0,
    islandXs: [9.0, 18.2],
    pumpsPerIsland: 4,
    storeW: 16.0,
    storeD: 20.0,
    storeH: 4.45,
    parapetH: 1.65,
    wallStyle: 'loves_remodel',
    wallColor: '#f5e7d2',
    wainscotColor: '#52565e',
    trimColor: '#d61a1f',
    accentColor: '#ffd100',
    fasciaBg: '#ffd100',
    fasciaStripe: '#d61a1f',
    fasciaTop: '#ffffff',
    pylonH: 27.0,
    hasWalkInCStore: true,
    hasTruckDieselBay: true,
    hasPalms: false,
    isShowpiece: true,
    coolerDoors: 12,
    muralSubtitle: "QUARTZSITE #286 · EXIT 17 · SUBWAY & CHESTER'S INSIDE · 24/7",
    pylonFooter: "SUBWAY · CHESTER'S CHICKEN · 24/7",
    foodTenants: [
      {
        id: 'subway',
        name: 'SUBWAY',
        tagline: 'FRESHLY MADE FOOTLONGS · EAT FRESH',
        brandBg: '#005b16',
        brandHeader: '#008c15',
        brandAccent: '#ffc600',
        textColor: '#ffffff',
        items: [
          'ITALIAN B.M.T. FOOTLONG · $9.99',
          'STEAK & CHEESE TOASTED · $10.99',
          'TURKEY BREAST + CHIPS & DRINK · $11.49',
        ],
        prompt: "Check Subway & Chester's Chicken Food Court inside Love's #286",
      },
      {
        id: 'chesters',
        name: "CHESTER'S CHICKEN",
        tagline: 'HOT CRISPY TENDERS · POTATO WEDGES',
        brandBg: '#8c0c1f',
        brandHeader: '#c8102e',
        brandAccent: '#ffcc00',
        textColor: '#ffffff',
        items: [
          '4-PC CRISPY CHICKEN TENDERS · $8.49',
          '2-PC BONE-IN + POTATO WEDGES · $7.99',
          'HONEY BUTTER BISCUIT + GRAVY · $2.49',
        ],
        prompt: "Check Chester's Chicken Hot Case inside Love's #286 Quartzsite",
      },
    ],
  },
  pilot_e15: {
    id: 'pilot_e15',
    brand: 'pilot',
    title: 'PILOT #328 QUARTZSITE [E15]',
    shortTitle: 'Pilot #328 [E15]',
    address: '1201 W Main St · North of I-10 Exit 17',
    priceStr: '3.09',
    priceFrac: '9',
    priceNum: 3.099,
    altPriceLabel: '⚠ UNL 88 [E15] · NOT REG 87!',
    netNote: "DO NOT USE IN 2009 F-150! $3.099 IS E15 (15% ETHANOL) — USE LOVE'S #286!",
    canopyClearance: 6.0,
    canopyW: 19.5,
    canopyD: 26.0,
    islandXs: [9.2, 18.2],
    pumpsPerIsland: 4,
    storeW: 14.0,
    storeD: 17.0,
    storeH: 4.3,
    parapetH: 1.5,
    wallStyle: 'pilot_stucco',
    wallColor: '#f3eadb',
    wainscotColor: '#6d6864',
    trimColor: '#c8102e',
    accentColor: '#ffcc00',
    fasciaBg: '#f5f5f5',
    fasciaStripe: '#c8102e',
    fasciaTop: '#ffcc00',
    pylonH: 24.0,
    hasWalkInCStore: true,
    hasTruckDieselBay: true,
    hasPalms: false,
    isShowpiece: false,
    isE15Warning: true,
    coolerDoors: 8,
    muralSubtitle: 'PILOT #328 · ⚠ $3.09⁹ IS E15 (15% ETHANOL) — SKIP FOR 2009 F-150!',
    pylonFooter: 'TACO BELL · ⚠ $3.09⁹ IS [E15]!',
    foodTenants: [
      {
        id: 'tacobell',
        name: 'TACO BELL',
        tagline: 'LIVE MÁS · WALK-UP COUNTER',
        brandBg: '#3b0764',
        brandHeader: '#702082',
        brandAccent: '#ec4899',
        textColor: '#ffffff',
        items: [
          '⚠ REMINDER: $3.09⁹ PUMP OUTSIDE IS [E15]!',
          'CRUNCHWRAP SUPREME COMBO · $9.49',
          'CHEESY GORDITA CRUNCH · $4.99',
          "BAJA BLAST FREEZE · FUEL AT LOVE'S #286!",
        ],
        prompt: "Inspect Pilot #328 & Taco Bell — Reminder: Pump Reg 87 at Love's #286!",
      },
    ],
  },
};

function resolveStationProfile(pad) {
  const rawId = String(pad?.id || '').toLowerCase();
  if (rawId.includes('burbank') || rawId === 'costco_burbank') return STATION_PROFILES.burbank;
  if (rawId.includes('palm') || rawId === 'costco_palmdesert') return STATION_PROFILES.palmdesert;
  if (rawId.includes('coachella') || rawId === 'loves_coachella') return STATION_PROFILES.coachella;
  if (rawId.includes('pilot') || rawId.includes('e15')) return STATION_PROFILES.pilot_e15;
  if (rawId.includes('quartzsite') || rawId.includes('loves')) return STATION_PROFILES.quartzsite;
  return STATION_PROFILES.quartzsite;
}

// -----------------------------------------------------------------------------
// 2. INSTANCED MESH BATCH HELPER (Per-Instance Color Capable · Locked 60 FPS!)
// -----------------------------------------------------------------------------
function addInstancedBatch(THREE, parent, geo, mat, transforms, castShadow = false, receiveShadow = false) {
  if (!transforms || transforms.length === 0) return null;
  const inst = new THREE.InstancedMesh(geo, mat, transforms.length);
  const dummy = new THREE.Object3D();
  let hasColor = false;
  let tmpColor = null;

  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    dummy.position.set(t.x || 0, t.y || 0, t.z || 0);
    dummy.rotation.set(t.rx || 0, t.ry || 0, t.rz || 0);
    dummy.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    if (t.color && typeof inst.setColorAt === 'function') {
      if (!tmpColor) tmpColor = new THREE.Color();
      tmpColor.set(t.color);
      inst.setColorAt(i, tmpColor);
      hasColor = true;
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  if (hasColor && inst.instanceColor) inst.instanceColor.needsUpdate = true;
  if (typeof inst.computeBoundingBox === 'function') inst.computeBoundingBox();
  if (typeof inst.computeBoundingSphere === 'function') inst.computeBoundingSphere();
  inst.castShadow = castShadow;
  inst.receiveShadow = receiveShadow;
  parent.add(inst);
  return inst;
}

// -----------------------------------------------------------------------------
// 3. HEADLESS-SAFE CANVAS, SOBEL PBR HELPERS & ZERO-CLIP SIGNAGE ENGINE
// -----------------------------------------------------------------------------
function makeCanvas2D(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext && c.getContext('2d');
  if (!ctx) return null;
  return { canvas: c, ctx };
}

function toTexture(THREE, bundle, { repeatX = 1, repeatY = 1, srgb = true, anisotropy = 16 } = {}, tracker = null) {
  if (!bundle || !bundle.canvas) return null;
  const tex = new THREE.CanvasTexture(bundle.canvas);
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
  }
  tex.needsUpdate = true;
  if (tracker) tracker.push(tex);
  return tex;
}

function seededRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

function drawLovesEchoHeart(ctx, cx, cy, size) {
  ctx.save();
  ctx.translate(cx, cy);
  const pathHeart = (s) => {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.38);
    ctx.bezierCurveTo(-s * 0.6, -s * 0.04, -s * 0.56, -s * 0.52, -s * 0.24, -s * 0.52);
    ctx.bezierCurveTo(-s * 0.08, -s * 0.52, 0, -s * 0.36, 0, -s * 0.23);
    ctx.bezierCurveTo(0, -s * 0.36, s * 0.08, -s * 0.52, s * 0.24, -s * 0.52);
    ctx.bezierCurveTo(s * 0.56, -s * 0.52, s * 0.6, -s * 0.04, 0, s * 0.38);
    ctx.closePath();
  };
  pathHeart(size * 1.18);
  ctx.fillStyle = '#ffd100';
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.048);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  pathHeart(size * 0.96);
  ctx.fillStyle = '#f97316';
  ctx.fill();

  pathHeart(size * 0.76);
  ctx.fillStyle = '#d61a1f';
  ctx.fill();
  ctx.restore();
}

function drawStarIcon(ctx, cx, cy, rOuter, rInner, fill) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function drawPilotOvalBadge(ctx, cx, cy, rx, ry) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffcc00';
  ctx.fill();
  ctx.lineWidth = Math.max(4, ry * 0.11);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  drawFittedText(ctx, 'Pilot', cx, cy + ry * 0.04, rx * 1.5, ry * 1.25, {
    fontFamily: FONT_SANS,
    weight: '900',
    style: 'italic',
    color: '#c8102e',
  });
  ctx.restore();
}

// High-Detail Polished Checkered C-Store Terrazzo Floor w/ Real Sobel Normal + Roughness Map!
function createCStoreTilePBR(THREE, tracker) {
  const bMap = makeCanvas2D(512, 512);
  const bHeight = makeCanvas2D(512, 512);
  const bRough = makeCanvas2D(512, 512);
  if (!bMap || !bHeight || !bRough) return { map: null, normalMap: null, roughnessMap: null };

  const rng = seededRng(909);
  const ctx = bMap.ctx;
  const htx = bHeight.ctx;
  const rtx = bRough.ctx;

  ctx.fillStyle = '#c8cdd2';
  ctx.fillRect(0, 0, 512, 512);
  htx.fillStyle = '#dadada';
  htx.fillRect(0, 0, 512, 512);
  rtx.fillStyle = '#b8b8b8'; // satin-matte terrazzo (~0.72 roughness, zero mirror blowout!)
  rtx.fillRect(0, 0, 512, 512);

  const n = 4;
  const step = 512 / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const alt = (r + c) % 2 === 0;
      ctx.fillStyle = alt ? '#cfd4d9' : '#bcc2c8';
      ctx.fillRect(c * step + 3, r * step + 3, step - 6, step - 6);
      htx.fillStyle = alt ? '#e0e0e0' : '#d8d8d8';
      htx.fillRect(c * step + 3, r * step + 3, step - 6, step - 6);
      rtx.fillStyle = alt ? '#b0b0b0' : '#c2c2c2';
      rtx.fillRect(c * step + 3, r * step + 3, step - 6, step - 6);
    }
  }
  const flecks = ['#a4abb3', '#8c949d', '#dfe3e8', '#767d85', '#b5bcc4'];
  for (let i = 0; i < 2200; i++) {
    const fx = rng() * 512;
    const fy = rng() * 512;
    const sz = 1 + rng() * 2.5;
    ctx.fillStyle = flecks[Math.floor(rng() * flecks.length)];
    ctx.fillRect(fx, fy, sz, sz);
    htx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(90,90,90,0.06)';
    htx.fillRect(fx, fy, sz, sz);
  }
  // Recessed matte grout lines for crisp subtle tile breakup!
  ctx.strokeStyle = 'rgba(72,76,82,0.56)';
  ctx.lineWidth = 4;
  htx.strokeStyle = '#484848';
  htx.lineWidth = 5;
  rtx.strokeStyle = '#e6e6e6'; // matte grout (~0.90 roughness)
  rtx.lineWidth = 6;
  for (let i = 0; i <= n; i++) {
    const p = i * step;
    for (const target of [ctx, htx, rtx]) {
      target.beginPath();
      target.moveTo(p, 0);
      target.lineTo(p, 512);
      target.stroke();
      target.beginPath();
      target.moveTo(0, p);
      target.lineTo(512, p);
      target.stroke();
    }
  }

  const map = toTexture(THREE, bMap, { repeatX: 7, repeatY: 7, srgb: true }, tracker);
  const roughnessMap = toTexture(THREE, bRough, { repeatX: 7, repeatY: 7, srgb: false }, tracker);
  let normalMap = null;
  try {
    normalMap = heightCanvasToNormalTexture(THREE, bHeight.canvas, 2.2, { repeat: [7, 7], anisotropy: 16 });
    if (normalMap && tracker) tracker.push(normalMap);
  } catch {
    normalMap = null;
  }
  return { map, normalMap, roughnessMap };
}

function createAcousticCeilingPBR(THREE, tracker) {
  const bMap = makeCanvas2D(512, 512);
  const bHeight = makeCanvas2D(512, 512);
  if (!bMap || !bHeight) return { map: null, normalMap: null };
  const ctx = bMap.ctx;
  const htx = bHeight.ctx;
  const rng = seededRng(1842);

  ctx.fillStyle = '#eeede8';
  ctx.fillRect(0, 0, 512, 512);
  htx.fillStyle = '#c8c8c8';
  htx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 2400; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(130,128,122,0.16)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, y, 2, 2);
    htx.fillStyle = rng() > 0.5 ? '#a2a2a2' : '#dedede';
    htx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = '#c4c2ba';
  ctx.lineWidth = 5;
  htx.strokeStyle = '#505050';
  htx.lineWidth = 6;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
    htx.beginPath(); htx.moveTo(x, 0); htx.lineTo(x, 512); htx.stroke();
  }
  for (let y = 0; y <= 512; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    htx.beginPath(); htx.moveTo(0, y); htx.lineTo(512, y); htx.stroke();
  }

  const map = toTexture(THREE, bMap, { repeatX: 4, repeatY: 4, srgb: true }, tracker);
  let normalMap = null;
  try {
    normalMap = heightCanvasToNormalTexture(THREE, bHeight.canvas, 1.8, { repeat: [4, 4], anisotropy: 16 });
    if (normalMap && tracker) tracker.push(normalMap);
  } catch {
    normalMap = null;
  }
  return { map, normalMap };
}

function createInteriorPanelTexture(THREE, accentHex, tracker) {
  const b = makeCanvas2D(512, 512);
  if (!b) return null;
  const { ctx } = b;
  const rng = seededRng(771);
  ctx.fillStyle = '#f5f0e6';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(110,95,78,0.045)';
    ctx.fillRect(rng() * 512, rng() * 512, 2, 2);
  }
  ctx.fillStyle = '#ddd4c5';
  ctx.fillRect(0, 352, 512, 160);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 82, 512, 18);
  ctx.fillStyle = '#b9afa0';
  ctx.fillRect(0, 344, 512, 8);
  ctx.fillStyle = '#2b2a28';
  ctx.fillRect(0, 488, 512, 24);
  return toTexture(THREE, b, { repeatX: 3, repeatY: 1, srgb: true }, tracker);
}

function createSolarPanelTexture(THREE, tracker) {
  const b = makeCanvas2D(512, 512);
  if (!b) return null;
  const { ctx } = b;
  ctx.fillStyle = '#0f2140';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(147,197,253,0.45)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(226,232,240,0.72)';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 506, 506);
  return toTexture(THREE, b, { repeatX: 4, repeatY: 2, srgb: true }, tracker);
}

function createSteamWispTexture(THREE, tracker) {
  const b = makeCanvas2D(128, 128);
  if (!b) return null;
  const { ctx } = b;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
  grad.addColorStop(0, 'rgba(255,252,244,0.65)');
  grad.addColorStop(0.45, 'rgba(255,250,240,0.28)');
  grad.addColorStop(1, 'rgba(255,250,240,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return toTexture(THREE, b, { srgb: true, anisotropy: 4 }, tracker);
}

// --- ZERO-CLIP SIGN FACTORY WRAPPERS (ALL SIGNAGE ROUTED THROUGH ./sign-factory.js) ---

function createCostcoWarehouseSignTex(THREE, subtitle, tracker) {
  const tex = createArchitecturalSignTexture(THREE, {
    width: 2048,
    height: 512,
    paddingX: 0.1,
    paddingY: 0.08,
    bgColor: '#fbfaf7',
    bgColor2: '#e9e7df',
    bezelColor: '#252c36',
    accentColor: '#e31837',
    sheenOpacity: 0.07,
    drawUnderlay(ctx, w, h, safe) {
      drawFittedText(ctx, 'COSTCO', safe.cx, h * 0.31, safe.width * 0.76, h * 0.42, {
        fontFamily: FONT_SANS,
        weight: '900',
        style: 'italic',
        color: '#e31837',
        shadowColor: 'rgba(120,10,24,0.2)',
        shadowBlur: 6,
        shadowOffsetY: 3,
      });

      const subY = h * 0.62;
      drawFittedText(ctx, 'WHOLESALE', safe.cx, subY, safe.width * 0.56, h * 0.2, {
        fontFamily: FONT_SANS,
        weight: '900',
        color: '#005daa',
      });
      const barW = safe.width * 0.14;
      ctx.fillStyle = '#e31837';
      for (let k = -1; k <= 1; k++) {
        const by = subY + k * (h * 0.044) - 4;
        ctx.fillRect(safe.x + safe.width * 0.04, by, barW, 8);
        ctx.fillRect(safe.x + safe.width * 0.96 - barW, by, barW, 8);
      }

      drawFittedText(ctx, subtitle, safe.cx, h * 0.84, safe.width * 0.94, h * 0.09, {
        fontFamily: FONT_MONO,
        weight: '800',
        color: '#1e293b',
        autoPriceSuperscript: true,
      });
    },
  });
  if (tex && tracker) tracker.push(tex);
  return tex;
}

function createCanopyFasciaTex(THREE, profile, meshW, meshH, tracker) {
  const { width, height } = fitCanvasAspect(meshW, meshH, { targetLong: 2048, maxDim: 2048, minDim: 256 });
  const isCostco = profile.brand === 'costco';
  const isLoves = profile.brand === 'loves';

  const tex = createArchitecturalSignTexture(THREE, {
    width,
    height,
    paddingX: 0.09,
    paddingY: 0.08,
    bgColor: isCostco ? '#f2f4f7' : isLoves ? '#ffd100' : '#c8102e',
    bgColor2: isCostco ? '#dfe4ea' : isLoves ? '#f5be00' : '#9f0b23',
    bezel: false,
    sheenOpacity: 0.08,
    drawUnderlay(ctx, w, h, safe) {
      if (isCostco) {
        ctx.fillStyle = '#005daa';
        ctx.fillRect(0, 0, w, Math.round(h * 0.13));
        ctx.fillStyle = '#e31837';
        ctx.fillRect(0, Math.round(h * 0.84), w, Math.round(h * 0.16));

        const midY = h * 0.49;
        drawFittedText(ctx, 'COSTCO', safe.x, midY, safe.width * 0.3, h * 0.46, {
          fontFamily: FONT_SANS,
          weight: '900',
          style: 'italic',
          color: '#e31837',
          align: 'left',
        });
        drawFittedText(ctx, 'GASOLINE', safe.x + safe.width * 0.33, midY, safe.width * 0.28, h * 0.36, {
          fontFamily: FONT_SANS,
          weight: '900',
          color: '#005daa',
          align: 'left',
        });
        drawFittedText(
          ctx,
          `REG 87 · $${profile.priceStr}`,
          safe.x + safe.width,
          midY,
          safe.width * 0.34,
          h * 0.28,
          {
            fontFamily: FONT_MONO,
            weight: '900',
            color: '#0f172a',
            align: 'right',
            sup: profile.priceFrac,
          }
        );
      } else if (isLoves) {
        const stripY = Math.round(h * 0.72);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, stripY - 8, w, 8);
        ctx.fillStyle = '#d61a1f';
        ctx.fillRect(0, stripY, w, h - stripY);

        const heartSize = Math.min(h * 0.44, safe.width * 0.08);
        const hLeftX = safe.x + heartSize * 0.65;
        const hRightX = safe.x + safe.width - heartSize * 0.65;
        const topY = stripY * 0.5;
        drawLovesEchoHeart(ctx, hLeftX, topY, heartSize);
        drawLovesEchoHeart(ctx, hRightX, topY, heartSize);

        const textLeft = hLeftX + heartSize * 0.85;
        const textRight = hRightX - heartSize * 0.85;
        const innerW = Math.max(80, textRight - textLeft);

        drawFittedText(ctx, "Love's", textLeft, topY, innerW * 0.36, stripY * 0.68, {
          fontFamily: FONT_SANS,
          weight: '900',
          style: 'italic',
          color: '#d61a1f',
          align: 'left',
        });
        drawFittedText(
          ctx,
          profile.id === 'quartzsite' ? 'PURE REG 87 · NO E15!' : 'TRAVEL STOP · GAS & C-STORE',
          textRight,
          topY,
          innerW * 0.6,
          stripY * 0.38,
          {
            fontFamily: FONT_SANS,
            weight: '900',
            color: '#1f1916',
            align: 'right',
          }
        );

        drawFittedText(
          ctx,
          `UNL REG 87 $${profile.priceStr}${profile.priceFrac} · -10¢ LOVE'S APP → $${profile.netAppPrice.toFixed(3)} NET · 24/7`,
          safe.cx,
          stripY + (h - stripY) * 0.52,
          safe.width,
          (h - stripY) * 0.58,
          {
            fontFamily: FONT_MONO,
            weight: '800',
            color: '#ffffff',
            autoPriceSuperscript: true,
          }
        );
      } else {
        const stripY = Math.round(h * 0.68);
        ctx.fillStyle = '#ffcc00';
        ctx.fillRect(0, stripY, w, h - stripY);

        const ovalRx = Math.min(safe.width * 0.11, stripY * 0.92);
        const ovalRy = stripY * 0.36;
        const ovalCx = safe.x + ovalRx + 8;
        const topY = stripY * 0.5;
        drawPilotOvalBadge(ctx, ovalCx, topY, ovalRx, ovalRy);

        const titleLeft = ovalCx + ovalRx + 28;
        const titleW = Math.max(80, safe.x + safe.width - titleLeft);
        drawFittedText(ctx, 'TRAVEL CENTER #328 · [E15]', titleLeft, topY, titleW, stripY * 0.44, {
          fontFamily: FONT_SANS,
          weight: '900',
          color: '#ffffff',
          align: 'left',
        });

        drawFittedText(
          ctx,
          "⚠ $3.09⁹ IS E15 (15% ETHANOL) — SKIP FOR 2009 F-150! USE LOVE'S #286!",
          safe.cx,
          stripY + (h - stripY) * 0.52,
          safe.width,
          (h - stripY) * 0.56,
          {
            fontFamily: FONT_MONO,
            weight: '900',
            color: '#18181b',
            autoPriceSuperscript: true,
          }
        );
      }
    },
  });
  if (tex && tracker) tracker.push(tex);
  return tex;
}

function createPricePylonTex(THREE, profile, tracker) {
  let cfg;
  if (profile.brand === 'costco') {
    cfg = {
      width: 1024,
      height: 1536,
      brand: 'costco',
      brandName: 'COSTCO',
      brandSubtitle: 'GASOLINE',
      rows: [
        {
          label: 'REGULAR 87',
          badge: 'TOP TIER',
          badgeBg: '#005daa',
          badgeColor: '#ffffff',
          price: `$${profile.priceStr}`,
          sup: profile.priceFrac,
          ledColor: '#fbbf24',
        },
        {
          label: 'PREMIUM 91',
          badge: 'TOP TIER',
          badgeBg: '#e31837',
          badgeColor: '#ffffff',
          price: `$${profile.premPriceStr || '5.19'}`,
          sup: profile.premPriceFrac || '9',
          ledColor: '#f87171',
        },
      ],
      promoLines: [
        { text: 'KIRKLAND TOP TIER™ GASOLINE', color: '#93c5fd', fontFamily: FONT_SANS },
        { text: 'MEMBERS ONLY · VISA / PIN DEBIT', color: '#fde047', fontFamily: FONT_MONO },
      ],
      footer: profile.id === 'palmdesert' ? 'WAREHOUSE · RESTROOMS' : 'WAREHOUSE · FOOD COURT',
      footerSub: 'ONE-WAY LANES · LONG-REACH HOSES',
      footerBg: '#005daa',
    };
  } else if (profile.brand === 'loves') {
    cfg = {
      width: 1024,
      height: 1536,
      brand: 'loves',
      brandName: "Love's",
      brandSubtitle: profile.shortTitle.toUpperCase(),
      rows: [
        {
          label: 'UNLEADED 87',
          badge: 'PURE REG 87',
          badgeBg: '#15803d',
          badgeColor: '#ffffff',
          price: `$${profile.priceStr}`,
          sup: profile.priceFrac,
          ledColor: '#4ade80',
        },
        {
          label: 'DIESEL',
          badge: 'TRUCK LANES',
          badgeBg: '#166534',
          badgeColor: '#fef08a',
          price: `$${profile.dieselBase || '3.49'}`,
          sup: profile.dieselFrac || '9',
          ledColor: '#fbbf24',
        },
      ],
      promoLines: [
        { text: `LOVE'S APP -10¢ + PAYPAL 5%`, color: '#ffd100', fontFamily: FONT_SANS },
        { text: `$${profile.netAppPrice.toFixed(3)} NET* · F-150 SAFE`, color: '#4ade80', fontFamily: FONT_MONO },
      ],
      footer: profile.id === 'quartzsite' ? "SUBWAY · CHESTER'S CHICKEN" : "CARL'S JR. · FRESH COFFEE",
      footerSub: 'WALK-IN TRAVEL CENTER · OPEN 24/7',
      footerBg: profile.id === 'coachella' ? '#18181b' : '#008c15',
    };
  } else {
    cfg = {
      width: 1024,
      height: 1536,
      brand: 'pilot',
      brandName: 'Pilot',
      brandSubtitle: 'TRAVEL CENTER #328 · QUARTZSITE',
      isE15Warning: true,
      rows: [
        {
          label: '⚠ UNLEADED 88',
          badge: 'E15',
          badgeBg: '#dc2626',
          badgeColor: '#ffffff',
          price: `$${profile.priceStr}`,
          sup: profile.priceFrac,
          ledColor: '#f87171',
          warning: true,
          note: '15% ETHANOL — NOT REG 87!',
        },
      ],
      promoLines: [
        { text: 'E15 — SKIP FOR 2009 F-150!', color: '#fde047', fontFamily: FONT_SANS },
        { text: "USE LOVE'S #286 SOUTH OF EXIT 17", color: '#ffffff', fontFamily: FONT_MONO },
      ],
      footer: 'TACO BELL INSIDE · 24/7',
      footerSub: '⚠ $3.09⁹ OUTSIDE IS [E15]!',
      footerBg: '#702082',
    };
  }

  const tex = createPylonTexture(THREE, cfg);
  if (tex && tracker) tracker.push(tex);
  return tex;
}

// Live Dynamic Fuel Dispenser LCD & Compliance Footer via sign-factory.js!
function createDynamicPumpTexture(THREE, profile, pumpNum, tracker) {
  const isWarning = Boolean(profile.isE15Warning);
  const footerText = isWarning
    ? "⚠ E15 — NOT REG 87! SKIP FOR 2009 F-150 · USE LOVE'S!"
    : profile.brand === 'loves'
      ? 'PURE REGULAR 87 (≤10% ETHANOL) · F-150 SAFE'
      : 'EXTRA-LONG REACH HOSE · FITS BOTH SIDES OF F-150';

  const tex = createPumpScreenTexture(THREE, {
    mode: 'full',
    width: 1024,
    height: 1536,
    brand: profile.brand,
    pumpNum,
    priceNum: profile.priceNum,
    premiumPrice: profile.premPriceNum || profile.priceNum + 0.36,
    isE15Warning: isWarning,
    footer: footerText,
    paddingX: 0.1,
  });
  if (tex && tracker) tracker.push(tex);

  return {
    tex,
    redraw(params = {}) {
      if (tex && tex.userData && typeof tex.userData.redraw === 'function') {
        tex.userData.redraw(params);
      }
    },
  };
}

function createStoreMuralTex(THREE, profile, meshW, meshH, tracker) {
  const { width, height } = fitCanvasAspect(meshW, meshH, { targetLong: 1536, maxDim: 2048, minDim: 384 });
  const isLoves = profile.brand === 'loves';

  const tex = createArchitecturalSignTexture(THREE, {
    width,
    height,
    paddingX: 0.09,
    paddingY: 0.08,
    bgColor: isLoves ? '#ffd819' : '#c8102e',
    bgColor2: isLoves ? '#f5b800' : '#990c22',
    bezelColor: '#1f2630',
    accentColor: isLoves ? '#d61a1f' : '#ffcc00',
    sheenOpacity: 0.08,
    drawUnderlay(ctx, w, h, safe) {
      if (isLoves) {
        const topBand = Math.round(h * 0.11);
        const botBand = Math.round(h * 0.19);
        ctx.fillStyle = '#d61a1f';
        ctx.fillRect(0, 0, w, topBand);
        ctx.fillRect(0, h - botBand, w, botBand);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, topBand, w, 8);
        ctx.fillRect(0, h - botBand - 8, w, 8);

        const bodyTop = topBand + 12;
        const bodyH = h - botBand - 12 - bodyTop;
        const heartSize = Math.min(bodyH * 0.72, safe.width * 0.24);
        const hx = safe.x + heartSize * 0.62;
        const hy = bodyTop + bodyH * 0.5;
        drawLovesEchoHeart(ctx, hx, hy, heartSize);

        const tx = hx + heartSize * 0.78;
        const tw = Math.max(80, safe.x + safe.width - tx);
        drawFittedText(ctx, "Love's", tx, bodyTop + bodyH * 0.38, tw, bodyH * 0.56, {
          fontFamily: FONT_SANS,
          weight: '900',
          style: 'italic',
          color: '#d61a1f',
          align: 'left',
        });
        drawFittedText(ctx, 'TRAVEL STOPS & COUNTRY STORES', tx, bodyTop + bodyH * 0.78, tw, bodyH * 0.16, {
          fontFamily: FONT_SANS,
          weight: '800',
          color: '#241c17',
          align: 'left',
        });
        drawFittedText(ctx, profile.muralSubtitle, safe.cx, h - botBand * 0.5, safe.width, botBand * 0.52, {
          fontFamily: FONT_MONO,
          weight: '800',
          color: '#ffffff',
          autoPriceSuperscript: true,
        });
      } else {
        const botBand = Math.round(h * 0.2);
        ctx.fillStyle = '#ffcc00';
        ctx.fillRect(0, h - botBand, w, botBand);

        const bodyH = h - botBand;
        const ovalRx = Math.min(safe.width * 0.17, bodyH * 0.65);
        const ovalRy = bodyH * 0.28;
        const ovalCx = safe.x + ovalRx + 12;
        drawPilotOvalBadge(ctx, ovalCx, bodyH * 0.5, ovalRx, ovalRy);

        const tx = ovalCx + ovalRx + 32;
        const tw = Math.max(80, safe.x + safe.width - tx);
        drawFittedText(ctx, 'TRAVEL CENTER #328', tx, bodyH * 0.38, tw, bodyH * 0.28, {
          fontFamily: FONT_SANS,
          weight: '900',
          color: '#ffffff',
          align: 'left',
        });
        drawFittedText(ctx, 'TACO BELL INSIDE · ⚠ $3.09⁹ IS [E15]', tx, bodyH * 0.68, tw, bodyH * 0.16, {
          fontFamily: FONT_MONO,
          weight: '800',
          color: '#fde047',
          align: 'left',
          autoPriceSuperscript: true,
        });
        drawFittedText(ctx, profile.muralSubtitle, safe.cx, h - botBand * 0.5, safe.width, botBand * 0.48, {
          fontFamily: FONT_MONO,
          weight: '900',
          color: '#18181b',
          autoPriceSuperscript: true,
        });
      }
    },
  });
  if (tex && tracker) tracker.push(tex);
  return tex;
}

function createFastFoodMenuTex(THREE, tenant, meshW, meshH, tracker) {
  const { width, height } = fitCanvasAspect(meshW, meshH, { targetLong: 1536, maxDim: 2048, minDim: 384 });
  const items = Array.isArray(tenant.items) ? tenant.items : [];

  const tex = createArchitecturalSignTexture(THREE, {
    width,
    height,
    paddingX: 0.09,
    paddingY: 0.07,
    bgColor: tenant.brandBg || '#18181b',
    bgColor2: '#0f1116',
    bezelColor: '#1f242d',
    accentColor: tenant.brandAccent || '#ffd100',
    sheenOpacity: 0.07,
    drawUnderlay(ctx, w, h, safe) {
      const hdrH = Math.round(h * 0.31);
      ctx.fillStyle = tenant.brandHeader || '#d61a1f';
      ctx.fillRect(0, 0, w, hdrH);
      ctx.fillStyle = tenant.brandAccent || '#ffd100';
      ctx.fillRect(0, hdrH - 8, w, 8);

      const starPad = tenant.hasStarLogo ? Math.min(safe.width * 0.14, hdrH * 0.72) : 0;
      if (tenant.hasStarLogo) {
        drawStarIcon(ctx, safe.x + starPad * 0.42, hdrH * 0.48, hdrH * 0.28, hdrH * 0.12, '#ffd100');
        drawStarIcon(ctx, safe.x + safe.width - starPad * 0.42, hdrH * 0.48, hdrH * 0.28, hdrH * 0.12, '#ffd100');
      }

      const titleW = Math.max(80, safe.width - starPad * 2);
      drawFittedText(ctx, tenant.name, safe.cx, hdrH * 0.4, titleW, hdrH * 0.48, {
        fontFamily: FONT_SANS,
        weight: '900',
        color: tenant.textColor || '#ffffff',
        shadowColor: 'rgba(0,0,0,0.45)',
        shadowBlur: 6,
        shadowOffsetY: 3,
      });
      if (tenant.tagline) {
        drawFittedText(ctx, tenant.tagline, safe.cx, hdrH * 0.78, titleW, hdrH * 0.2, {
          fontFamily: FONT_BODY,
          weight: '800',
          color: tenant.brandAccent || '#fde047',
        });
      }

      const listTop = hdrH + Math.round(h * 0.05);
      const listBottom = h - Math.round(h * 0.07);
      const availH = Math.max(40, listBottom - listTop);
      const rowH = availH / Math.max(1, items.length);

      for (let i = 0; i < items.length; i++) {
        const ry = listTop + i * rowH;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.38)' : 'rgba(255,255,255,0.06)';
        drawRoundedRect(ctx, safe.x - 10, ry + rowH * 0.08, safe.width + 20, rowH * 0.84, 8);
        ctx.fill();
        drawFittedText(ctx, `▸  ${items[i]}`, safe.x + 8, ry + rowH * 0.52, safe.width - 16, rowH * 0.5, {
          fontFamily: FONT_MONO,
          weight: '800',
          color: i === 0 ? '#fde047' : '#f8fafc',
          align: 'left',
          autoPriceSuperscript: true,
        });
      }
    },
  });
  if (tex && tracker) tracker.push(tex);
  return tex;
}

function drawCheckoutScreenCanvas(ctx, w, h, profile, appActive) {
  const isLoves = profile.brand === 'loves';
  const padX = 0.1;
  const safeW = w * (1 - 2 * padX);
  const cx = w * 0.5;

  ctx.fillStyle = appActive && isLoves ? '#052e16' : '#0f172a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = appActive && isLoves ? '#4ade80' : isLoves ? '#ffd100' : '#ef4444';
  ctx.lineWidth = Math.max(8, Math.round(h * 0.032));
  ctx.strokeRect(10, 10, w - 20, h - 20);

  drawFittedText(
    ctx,
    isLoves ? (appActive ? "✓ LOVE'S APP ACTIVATED!" : "LOVE'S CONNECT APP") : 'PILOT MYREWARDS',
    cx,
    h * 0.24,
    safeW,
    h * 0.15,
    {
      fontFamily: FONT_SANS,
      weight: '900',
      color: appActive && isLoves ? '#86efac' : isLoves ? '#ffd100' : '#fde047',
    }
  );

  drawFittedText(
    ctx,
    isLoves ? '-10¢ / GAL INSTANT' : '⚠ SKIP E15 AT PUMP!',
    cx,
    h * 0.52,
    safeW,
    h * 0.22,
    {
      fontFamily: FONT_MONO,
      weight: '900',
      color: isLoves ? '#4ade80' : '#f87171',
      shadowColor: isLoves ? '#22c55e' : '#ef4444',
      shadowBlur: 10,
    }
  );

  drawFittedText(
    ctx,
    isLoves
      ? `STACK W/ PAYPAL 5% → $${profile.netAppPrice.toFixed(3)} NET`
      : "USE LOVE'S #286 REG 87 ACROSS EXIT 17",
    cx,
    h * 0.79,
    safeW,
    h * 0.11,
    {
      fontFamily: FONT_BODY,
      weight: '800',
      color: '#e2e8f0',
      autoPriceSuperscript: true,
    }
  );
}

function createDynamicCheckoutScreenTex(THREE, profile, tracker) {
  const b = makeSafeCanvas(1024, 512);
  drawCheckoutScreenCanvas(b.ctx, b.width, b.height, profile, false);
  const tex = b.isMock ? null : toTexture(THREE, b, { srgb: true }, tracker);
  return {
    tex,
    redraw(appActive) {
      drawCheckoutScreenCanvas(b.ctx, b.width, b.height, profile, appActive);
      if (tex) tex.needsUpdate = true;
    },
  };
}

function createFittedSignTex(THREE, cfg, tracker) {
  const tex = createArchitecturalSignTexture(THREE, {
    paddingX: 0.1,
    paddingY: 0.1,
    ...cfg,
  });
  if (tex && tracker) tracker.push(tex);
  return tex;
}

// -----------------------------------------------------------------------------
// 4. ZERO-GC REAL-TIME DYNAMIC 3D RUBBER FUEL HOSE GEOMETRY ENGINE
// -----------------------------------------------------------------------------
const HOSE_TUBULAR_SEGS = 14;
const HOSE_RADIAL_SEGS = 6;

function createDynamicHoseGeometry(THREE) {
  const ringVerts = HOSE_RADIAL_SEGS + 1;
  const vertCount = (HOSE_TUBULAR_SEGS + 1) * ringVerts;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indices = [];

  for (let i = 0; i < HOSE_TUBULAR_SEGS; i++) {
    for (let j = 0; j < HOSE_RADIAL_SEGS; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function updateDynamicHoseGeometry(THREE, geo, p0, p1, p2, p3, radius = 0.024) {
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  const posArr = posAttr.array;
  const normArr = normAttr.array;
  const ringVerts = HOSE_RADIAL_SEGS + 1;

  const evalPt = (t, out) => {
    const it = 1 - t;
    const b0 = it * it * it;
    const b1 = 3 * it * it * t;
    const b2 = 3 * it * t * t;
    const b3 = t * t * t;
    out.set(
      b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
      b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
      b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z
    );
  };

  const pt = new THREE.Vector3();
  const nextPt = new THREE.Vector3();
  const prevPt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const upRef = new THREE.Vector3(0, 1, 0);
  const altRef = new THREE.Vector3(1, 0, 0);
  const binorm = new THREE.Vector3();
  const norm = new THREE.Vector3();

  for (let i = 0; i <= HOSE_TUBULAR_SEGS; i++) {
    const t = i / HOSE_TUBULAR_SEGS;
    evalPt(t, pt);
    evalPt(Math.min(1, t + 0.02), nextPt);
    evalPt(Math.max(0, t - 0.02), prevPt);
    tan.subVectors(nextPt, prevPt);
    if (tan.lengthSq() < 1e-6) tan.set(0, -1, 0);
    else tan.normalize();

    const ref = Math.abs(tan.y) > 0.92 ? altRef : upRef;
    binorm.crossVectors(tan, ref).normalize();
    norm.crossVectors(binorm, tan).normalize();

    for (let j = 0; j <= HOSE_RADIAL_SEGS; j++) {
      const a = (j / HOSE_RADIAL_SEGS) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = norm.x * ca + binorm.x * sa;
      const ny = norm.y * ca + binorm.y * sa;
      const nz = norm.z * ca + binorm.z * sa;

      const idx = (i * ringVerts + j) * 3;
      posArr[idx] = pt.x + nx * radius;
      posArr[idx + 1] = pt.y + ny * radius;
      posArr[idx + 2] = pt.z + nz * radius;

      normArr[idx] = nx;
      normArr[idx + 1] = ny;
      normArr[idx + 2] = nz;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  geo.computeBoundingSphere();
}

// -----------------------------------------------------------------------------
// 5. WORLD-SPACE SUBDIVIDED COLLIDER HELPER (Doorways 100% Unblocked!)
// -----------------------------------------------------------------------------
function addLocalCollider(THREE, colliders, matrixWorld, minX, maxX, minZ, maxZ, meta = {}) {
  const lx0 = Math.min(minX, maxX);
  const lx1 = Math.max(minX, maxX);
  const lz0 = Math.min(minZ, maxZ);
  const lz1 = Math.max(minZ, maxZ);
  const spanX = lx1 - lx0;
  const spanZ = lz1 - lz0;
  if (spanX < 0.05 || spanZ < 0.05) return;

  const e = matrixWorld.elements;
  const rotSinCos = Math.abs(e[0] * e[2]);
  const needsSubdiv = rotSinCos > 0.04;

  const chunksX = needsSubdiv && spanX > 1.1 && spanX > spanZ * 1.3 ? Math.ceil(spanX / 0.95) : 1;
  const chunksZ = needsSubdiv && spanZ > 1.1 && spanZ > spanX * 1.3 ? Math.ceil(spanZ / 0.95) : 1;

  const dx = spanX / chunksX;
  const dz = spanZ / chunksZ;
  const v = new THREE.Vector3();

  for (let ix = 0; ix < chunksX; ix++) {
    for (let iz = 0; iz < chunksZ; iz++) {
      const cx0 = lx0 + ix * dx;
      const cx1 = cx0 + dx;
      const cz0 = lz0 + iz * dz;
      const cz1 = cz0 + dz;

      let wMinX = Infinity;
      let wMaxX = -Infinity;
      let wMinZ = Infinity;
      let wMaxZ = -Infinity;

      const corners = [
        [cx0, cz0],
        [cx1, cz0],
        [cx0, cz1],
        [cx1, cz1],
      ];
      for (let k = 0; k < 4; k++) {
        v.set(corners[k][0], 0, corners[k][1]).applyMatrix4(matrixWorld);
        if (v.x < wMinX) wMinX = v.x;
        if (v.x > wMaxX) wMaxX = v.x;
        if (v.z < wMinZ) wMinZ = v.z;
        if (v.z > wMaxZ) wMaxZ = v.z;
      }

      colliders.push({
        minX: Math.round(wMinX * 1000) / 1000,
        maxX: Math.round(wMaxX * 1000) / 1000,
        minZ: Math.round(wMinZ * 1000) / 1000,
        maxZ: Math.round(wMaxZ * 1000) / 1000,
        stationId: meta.stationId || '',
        kind: meta.kind || 'wall',
      });
    }
  }
}

// -----------------------------------------------------------------------------
// 6. REUSABLE ARCHITECTURAL ASSEMBLIES (Deep 3D Relief + Instanced 60 FPS!)
// -----------------------------------------------------------------------------

function addDomedBollards(THREE, parent, positions, bodyMat, shared) {
  if (!positions || positions.length === 0) return;
  const bodyTs = [];
  const capTs = [];
  const bandTs = [];
  const collarTs = [];
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    const baseY = p.baseY || 0;
    bodyTs.push({ x: p.x, y: baseY + 0.54, z: p.z });
    capTs.push({ x: p.x, y: baseY + 1.08, z: p.z });
    bandTs.push({ x: p.x, y: baseY + 0.88, z: p.z });
    collarTs.push({ x: p.x, y: baseY + 0.04, z: p.z });
  }
  addInstancedBatch(THREE, parent, shared.bollardGeo, bodyMat, bodyTs, true, true);
  addInstancedBatch(THREE, parent, shared.bollardCapGeo, bodyMat, capTs, true);
  addInstancedBatch(THREE, parent, shared.bollardBandGeo, shared.reflectiveBandMat, bandTs);
  addInstancedBatch(THREE, parent, shared.bollardBaseGeo, shared.darkSteelMat, collarTs);
}

function addRooftopHVACUnits(THREE, parent, roofY, positions, shared) {
  if (!positions || positions.length === 0) return;
  const bodyTs = [];
  const louverTs = [];
  const fanRingTs = [];
  const ductTs = [];
  for (let i = 0; i < positions.length; i++) {
    const u = positions[i];
    const sx = u.sx || 2.1;
    const sy = u.sy || 1.15;
    const sz = u.sz || 1.65;
    bodyTs.push({ x: u.x, y: roofY + sy * 0.5, z: u.z, sx, sy, sz });
    louverTs.push({ x: u.x + sx * 0.5 + 0.02, y: roofY + sy * 0.52, z: u.z, sx: 0.05, sy: sy * 0.62, sz: sz * 0.72 });
    fanRingTs.push({ x: u.x - sx * 0.16, y: roofY + sy + 0.08, z: u.z });
    ductTs.push({ x: u.x + sx * 0.25, y: roofY + sy * 0.36, z: u.z + sz * 0.62, sx: 0.52, sy: 0.55, sz: 0.48 });
  }
  addInstancedBatch(THREE, parent, shared.unitBoxGeo, shared.hvacBodyMat, bodyTs, true, true);
  addInstancedBatch(THREE, parent, shared.unitBoxGeo, shared.darkSteelMat, louverTs);
  addInstancedBatch(THREE, parent, shared.hvacFanGeo, shared.darkSteelMat, fanRingTs);
  addInstancedBatch(THREE, parent, shared.unitBoxGeo, shared.stainlessMat, ductTs);
}

function buildAutomaticSlidingDoorAssembly(
  THREE,
  { width = 5.6, doorOpenSpan = 3.0, height = 2.65, frameColor = '#22262e', accentColor = '#d61a1f' },
  shared
) {
  const g = new THREE.Group();
  const frameMat = shared.darkSteelMat;
  const glassMat = shared.clearcoatGlassMat;
  const decalMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.36, metalness: 0.12 });
  const sensorLedMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: new THREE.Color('#22c55e'),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  shared.matsToDispose.push(decalMat, sensorLedMat);

  const halfW = width * 0.5;
  const halfOpen = doorOpenSpan * 0.5;
  const sideliteW = Math.max(0.6, halfW - halfOpen);

  // Heavy commercial extruded aluminum header transom & threshold sill (merged statically!)
  const header = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, width + 0.24), frameMat);
  header.position.set(0, height + 0.14, 0);
  const threshold = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.028, width + 0.1), shared.stainlessMat);
  threshold.position.set(0, 0.06, 0);
  g.add(header, threshold);

  // Overhead infrared motion sensor housing + LED (merged statically!)
  const sensorBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.52), shared.darkSteelMat);
  sensorBox.position.set(0.2, height + 0.16, 0);
  const sensorLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.12), sensorLedMat);
  sensorLed.position.set(0.28, height + 0.16, 0);
  g.add(sensorBox, sensorLed);

  for (const s of [-1, 1]) {
    const cz = s * (halfOpen + sideliteW * 0.5);
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.22, height, 0.12), frameMat);
    jamb.position.set(0, height * 0.5, s * halfW);
    const innerPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, height, 0.08), frameMat);
    innerPost.position.set(0, height * 0.5, s * halfOpen);
    const sGlass = new THREE.Mesh(new THREE.BoxGeometry(0.035, height - 0.22, sideliteW - 0.14), glassMat);
    sGlass.position.set(-0.04, height * 0.5, cz);
    const kick = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, sideliteW), frameMat);
    kick.position.set(-0.04, 0.14, cz);
    const safetyBand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, sideliteW - 0.12), decalMat);
    safetyBand.position.set(-0.04, 1.38, cz);
    g.add(jamb, innerPost, sGlass, kick, safetyBand);
  }

  // Compact BOTH moving sliding glass door panels into 1 single InstancedMesh (2 instances, 2 groups: frame + glass)!
  const panelW = halfOpen + 0.02;
  const frameCol = new THREE.Color(frameColor);
  const steelCol = new THREE.Color('#dde3ea');
  const accentCol = new THREE.Color(accentColor);
  const glassTint = new THREE.Color('#d8eeff');

  const framePartSpecs = [
    { sx: 0.08, sy: 0.14, sz: panelW, x: 0.06, y: height - 0.07, z: 0, col: frameCol },
    { sx: 0.08, sy: 0.26, sz: panelW, x: 0.06, y: 0.13, z: 0, col: frameCol },
    { sx: 0.09, sy: 0.09, sz: panelW - 0.06, x: 0.06, y: 1.08, z: 0, col: steelCol },
    { sx: 0.095, sy: 0.048, sz: panelW - 0.12, x: 0.06, y: 1.38, z: 0, col: accentCol },
    { sx: 0.08, sy: height, sz: 0.08, x: 0.06, y: height * 0.5, z: -panelW * 0.5 + 0.04, col: frameCol },
    { sx: 0.08, sy: height, sz: 0.08, x: 0.06, y: height * 0.5, z: panelW * 0.5 - 0.04, col: frameCol },
  ];
  const mTmp = new THREE.Matrix4();
  const sTmp = new THREE.Vector3();
  const pTmp = new THREE.Vector3();
  const qId = new THREE.Quaternion();
  const frameGeos = [];
  for (let i = 0; i < framePartSpecs.length; i++) {
    const sp = framePartSpecs[i];
    pTmp.set(sp.x, sp.y, sp.z);
    sTmp.set(sp.sx, sp.sy, sp.sz);
    mTmp.compose(pTmp, qId, sTmp);
    const pg = prepareGeometryForMerge(THREE, shared.unitBoxGeo, mTmp, { bakeColor: sp.col });
    if (pg) frameGeos.push(pg);
  }
  const mergedFrameGeo = harmonizeAndMergeGeometries(THREE, frameGeos, false);
  for (let i = 0; i < frameGeos.length; i++) frameGeos[i].dispose();

  pTmp.set(0.06, height * 0.5, 0);
  sTmp.set(0.035, height - 0.26, panelW - 0.12);
  mTmp.compose(pTmp, qId, sTmp);
  const paneGeo = prepareGeometryForMerge(THREE, shared.unitBoxGeo, mTmp, { bakeColor: glassTint });

  const doorPanelGeo = harmonizeAndMergeGeometries(THREE, [mergedFrameGeo, paneGeo], true);
  mergedFrameGeo?.dispose?.();
  paneGeo?.dispose?.();
  shared.geosToDispose.push(doorPanelGeo);

  const doorFrameMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.52,
  });
  shared.matsToDispose.push(doorFrameMat);

  const closedLeftZ = -panelW * 0.5;
  const closedRightZ = panelW * 0.5;
  const slidingMesh = new THREE.InstancedMesh(doorPanelGeo, [doorFrameMat, glassMat], 2);
  slidingMesh.name = 'AutomaticSlidingDoors_Instanced';
  slidingMesh.castShadow = false;
  slidingMesh.receiveShadow = false;
  mTmp.makeTranslation(0, 0, closedLeftZ);
  slidingMesh.setMatrixAt(0, mTmp);
  mTmp.makeTranslation(0, 0, closedRightZ);
  slidingMesh.setMatrixAt(1, mTmp);
  slidingMesh.instanceMatrix.needsUpdate = true;
  if (typeof slidingMesh.computeBoundingBox === 'function') slidingMesh.computeBoundingBox();
  if (typeof slidingMesh.computeBoundingSphere === 'function') slidingMesh.computeBoundingSphere();
  g.add(slidingMesh);

  return {
    group: g,
    slidingMesh,
    closedLeftZ,
    closedRightZ,
    slideTravel: Math.min(panelW * 0.92, sideliteW + 0.2),
    sensorLedMat,
  };
}

function buildOutdoorIceAndPropane(THREE, shared, tracker) {
  const g = new THREE.Group();

  // Detailed Packaged Ice Merchandiser w/ Slanted Glass-Edge Doors, Chrome Handles & Zero-Clip Sign!
  const iceTex = createFittedSignTex(
    THREE,
    {
      width: 1024,
      height: 512,
      bgColor: '#f8fafc',
      bgColor2: '#e2eff8',
      accentColor: '#0284c7',
      bezelColor: '#0c4a6e',
      textColor: '#0369a1',
      subtitleColor: '#0f172a',
      title: 'PACKAGED ICE',
      subtitle: '7 LB · 20 LB BAGS',
      footer: 'SELF-SERVE · PAY INSIDE',
      footerBg: '#0284c7',
    },
    tracker
  );

  const iceBodyMat = new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 0.32, metalness: 0.22 });
  const iceSignMat = new THREE.MeshStandardMaterial({ map: iceTex, color: iceTex ? '#ffffff' : '#0284c7', roughness: 0.26 });
  shared.matsToDispose.push(iceBodyMat, iceSignMat);

  const iceBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.84, 2.08), iceBodyMat);
  iceBody.position.set(0, 0.92, -1.35);
  iceBody.castShadow = true;
  iceBody.receiveShadow = true;
  const iceCap = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 2.16), shared.costcoBlueMat);
  iceCap.position.set(0, 1.9, -1.35);
  const iceVent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 1.82), shared.darkSteelMat);
  iceVent.position.set(0.47, 0.26, -1.35);
  // Dual vertical chrome door handles
  const iceHandleL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.04), shared.stainlessMat);
  iceHandleL.position.set(0.51, 0.96, -1.44);
  const iceHandleR = iceHandleL.clone();
  iceHandleR.position.z = -1.26;
  // Exact 2:1 sign mesh (1.76 x 0.88) matching 1024x512 texture!
  const iceFace = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.88), iceSignMat);
  iceFace.position.set(0.525, 1.18, -1.35);
  iceFace.rotation.y = Math.PI * 0.5;
  g.add(iceBody, iceCap, iceVent, iceHandleL, iceHandleR, iceFace);

  // Detailed Steel-Frame Propane Exchange Cage w/ Individual Vertical Bars, Shelves & Instanced Cylinders
  const cageBase = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, 1.96), shared.darkSteelMat);
  cageBase.position.set(0, 0.05, 1.35);
  const cageRoof = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.12, 2.0), shared.darkSteelMat);
  cageRoof.position.set(0, 1.72, 1.35);
  const cageMidShelf = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.05, 1.88), shared.darkSteelMat);
  cageMidShelf.position.set(0, 0.84, 1.35);
  const cageMesh = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.6, 1.88), shared.propaneCageMat);
  cageMesh.position.set(0, 0.9, 1.35);
  g.add(cageBase, cageRoof, cageMidShelf, cageMesh);

  // Corner steel posts + front lattice bars
  const barTs = [
    { x: -0.43, y: 0.9, z: 0.41, sx: 0.06, sy: 1.66, sz: 0.06 },
    { x: 0.43, y: 0.9, z: 0.41, sx: 0.06, sy: 1.66, sz: 0.06 },
    { x: -0.43, y: 0.9, z: 2.29, sx: 0.06, sy: 1.66, sz: 0.06 },
    { x: 0.43, y: 0.9, z: 2.29, sx: 0.06, sy: 1.66, sz: 0.06 },
  ];
  for (let b = 0; b < 5; b++) {
    barTs.push({ x: 0.44, y: 0.9, z: 0.65 + b * 0.35, sx: 0.025, sy: 1.6, sz: 0.025 });
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, barTs);

  const tankTransforms = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      tankTransforms.push({ x: 0.04, y: 0.36 + row * 0.76, z: 0.82 + col * 0.52 });
    }
  }
  addInstancedBatch(THREE, g, shared.propaneCylGeo, shared.whitePlasticMat, tankTransforms, true);

  // Exact 4:1 propane header plaque (1.76 x 0.44) matching 1024x256 texture!
  const propTex = createFittedSignTex(
    THREE,
    {
      width: 1024,
      height: 256,
      bgColor: '#0c4a6e',
      bgColor2: '#082f49',
      accentColor: '#38bdf8',
      bezelColor: '#1e293b',
      textColor: '#ffffff',
      subtitleColor: '#fde047',
      title: 'PROPANE EXCHANGE',
      subtitle: '20 LB TANKS · SEE CASHIER',
    },
    tracker
  );
  const propSignMat = new THREE.MeshStandardMaterial({ map: propTex, color: propTex ? '#ffffff' : '#0c4a6e', roughness: 0.3 });
  shared.matsToDispose.push(propSignMat);
  const propSign = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.44), propSignMat);
  propSign.position.set(0.495, 1.56, 1.35);
  propSign.rotation.y = Math.PI * 0.5;
  g.add(propSign);

  return g;
}

function addInstancedDesertPalms(THREE, parent, positions, height, shared) {
  if (!positions || positions.length === 0) return;
  const trunkTs = [];
  const skirtTs = [];
  const frondTs = [];
  for (const pos of positions) {
    trunkTs.push({ x: pos.x, y: height * 0.5, z: pos.z, sy: height });
    skirtTs.push({ x: pos.x, y: height - 0.85, z: pos.z, sx: 0.52, sy: 1.25, sz: 0.52 });
    // Two-tier realistic arched palm crown (14 fronds per palm!)
    for (let f = 0; f < 10; f++) {
      const a = (f / 10) * Math.PI * 2;
      frondTs.push({
        x: pos.x + Math.cos(a) * 1.18,
        y: height - 0.08,
        z: pos.z + Math.sin(a) * 1.18,
        ry: -a,
        rz: -0.34,
      });
    }
    for (let f = 0; f < 6; f++) {
      const a = ((f + 0.5) / 6) * Math.PI * 2;
      frondTs.push({
        x: pos.x + Math.cos(a) * 0.92,
        y: height + 0.35,
        z: pos.z + Math.sin(a) * 0.92,
        ry: -a,
        rz: 0.22,
        sx: 0.82,
      });
    }
  }
  addInstancedBatch(THREE, parent, shared.palmTrunkGeo, shared.palmTrunkMat, trunkTs, true);
  addInstancedBatch(THREE, parent, shared.palmTrunkGeo, shared.palmSkirtMat, skirtTs);
  addInstancedBatch(THREE, parent, shared.palmFrondGeo, shared.palmFrondMat, frondTs);
}

function buildSolarCarport(THREE, width, length, shared, tracker) {
  const g = new THREE.Group();
  const solarTex = createSolarPanelTexture(THREE, tracker);
  const panelMat = new THREE.MeshStandardMaterial({
    map: solarTex,
    color: solarTex ? '#ffffff' : '#122645',
    roughness: 0.2,
    metalness: 0.62,
  });
  shared.matsToDispose.push(panelMat);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, length), panelMat);
  roof.position.set(0, 3.65, 0);
  roof.rotation.z = 0.12;
  roof.castShadow = true;
  roof.userData.majorShadowCaster = true;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.22, length + 0.16), shared.darkSteelMat);
  trim.position.set(0, 3.52, 0);
  trim.rotation.z = 0.12;
  g.add(roof, trim);

  // Structural steel I-beams + concrete pedestals
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.darkSteelMat,
    [-length * 0.36, 0, length * 0.36].map((cz) => ({ x: 0, y: 1.9, z: cz, sx: 0.3, sy: 3.4, sz: 0.3 })),
    true
  );
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.islandConcreteMat,
    [-length * 0.36, 0, length * 0.36].map((cz) => ({ x: 0, y: 0.4, z: cz, sx: 0.62, sy: 0.8, sz: 0.62 })),
    true
  );
  return g;
}

function buildTruckDieselBay(THREE, profile, shared, tracker, emissiveMats) {
  const g = new THREE.Group();
  const isLoves = profile.brand === 'loves';
  const canW = 14.0;
  const canD = 11.5;
  const clearY = 5.6;

  const fasciaMat = new THREE.MeshStandardMaterial({ color: isLoves ? '#ffd100' : '#c8102e', roughness: 0.34, metalness: 0.14 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: isLoves ? '#d61a1f' : '#ffcc00', roughness: 0.34, metalness: 0.12 });
  const soffitMat = new THREE.MeshStandardMaterial({ color: '#e6e8ec', roughness: 0.45, metalness: 0.22 });
  const dieselLedMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: new THREE.Color('#fff4dd'),
    emissiveIntensity: 1.15,
    roughness: 0.18,
  });
  shared.matsToDispose.push(fasciaMat, stripeMat, soffitMat, dieselLedMat);

  // Strict non-overlapping vertical stack (ZERO underside Z-fighting!)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(canW + 0.08, 0.28, canD + 0.08), stripeMat);
  stripe.position.set(0, clearY + 0.14, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(canW, 0.8, canD), fasciaMat);
  roof.position.set(0, clearY + 0.28 + 0.4 + 0.008, 0);
  roof.castShadow = true;
  roof.userData.majorShadowCaster = true;
  const underCeil = new THREE.Mesh(new THREE.PlaneGeometry(canW - 0.6, canD - 0.6), soffitMat);
  underCeil.rotation.x = Math.PI * 0.5;
  underCeil.position.set(0, clearY - 0.04, 0);
  g.add(stripe, roof, underCeil);

  // Recessed LED canopy light fixtures under diesel bay
  const ledFrameTs = [];
  const ledGlowTs = [];
  for (const lx of [-3.6, 0, 3.6]) {
    for (const lz of [-2.8, 2.8]) {
      ledFrameTs.push({ x: lx, y: clearY - 0.06, z: lz, sx: 1.05, sy: 0.06, sz: 0.72 });
      ledGlowTs.push({ x: lx, y: clearY - 0.095, z: lz, sx: 0.9, sy: 0.03, sz: 0.56 });
    }
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, ledFrameTs);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, dieselLedMat, ledGlowTs);

  // Exact 8:1 diesel canopy sign (8.0m x 1.0m on 2048x256 canvas — ZERO stretch & ZERO clip!)
  const dSignTex = createFittedSignTex(
    THREE,
    {
      width: 2048,
      height: 256,
      bgColor: isLoves ? '#14532d' : '#7f1d1d',
      bgColor2: isLoves ? '#0b381d' : '#581212',
      accentColor: '#ffd100',
      bezelColor: '#1e293b',
      textColor: '#ffffff',
      subtitleColor: '#fde047',
      title: 'COMMERCIAL DIESEL · BULK DEF',
      subtitle: isLoves ? "CAT SCALES · LOVE'S TRUCK CARE" : 'TRUCK LANES · SOUTHERN TIRE MART',
    },
    tracker
  );
  const dSignMat = new THREE.MeshStandardMaterial({
    map: dSignTex,
    color: dSignTex ? '#ffffff' : '#166534',
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: dSignTex || null,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  shared.matsToDispose.push(dSignMat);

  const dSignFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.08, 8.16), shared.darkSteelMat);
  dSignFrame.position.set(canW * 0.5 + 0.07, clearY + 0.64, 0);
  const dSign = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 1.0), dSignMat);
  dSign.position.set(canW * 0.5 + 0.16, clearY + 0.64, 0);
  dSign.rotation.y = Math.PI * 0.5;
  g.add(dSignFrame, dSign);

  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.canopyColMat,
    [-4.2, 4.2].map((sx) => ({ x: sx, y: clearY * 0.5, z: 0, sx: 0.58, sy: clearY, sz: 0.58 })),
    true
  );
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.islandConcreteMat,
    [-4.2, 4.2].map((sx) => ({ x: sx, y: 0.11, z: 0, sx: 1.44, sy: 0.22, sz: 8.8 })),
    true,
    true
  );
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.greenDieselMat, [
    { x: -4.2, y: 1.22, z: -2.4, sx: 0.78, sy: 2.02, sz: 1.04 },
    { x: -4.2, y: 1.22, z: 2.4, sx: 0.78, sy: 2.02, sz: 1.04 },
    { x: 4.2, y: 1.22, z: -2.4, sx: 0.78, sy: 2.02, sz: 1.04 },
    { x: 4.2, y: 1.22, z: 2.4, sx: 0.78, sy: 2.02, sz: 1.04 },
  ]);
  return g;
}

// -----------------------------------------------------------------------------
// 7. FULL WALK-IN C-STORE INTERIOR BUILDER (Love's #286, Love's #207, Pilot #328)
// -----------------------------------------------------------------------------
function buildWalkInCStoreBuilding(THREE, profile, storeCenterX, stationGroup, stationWorldMatrix, ctx) {
  const {
    shared,
    pbr,
    tracker,
    colliders,
    interactables,
    interactiveMeshes,
    slidingDoors,
    emissiveMats,
    pointLights,
    rectLights,
    checkoutScreens,
    steamWisps,
  } = ctx;
  const g = new THREE.Group();
  g.position.set(storeCenterX, 0, 0);

  const W = profile.storeW;
  const D = profile.storeD;
  const H = profile.storeH;
  const halfW = W * 0.5;
  const halfD = D * 0.5;
  const wallT = 0.34;
  const doorOpenSpan = 3.0;
  const doorH = 2.65;
  const floorY = 0.05;
  const wainscotH = 1.18;

  // Real Sobel Normal/Roughness/AO PBR Materials from pbr-materials.js!
  const extStuccoMat = pbr.createTiledVariant('stuccoDesert', 4, 2, {
    color: profile.wallColor,
    roughness: 0.86,
  });
  const extUpperStuccoMat = pbr.createTiledVariant('stuccoDesert', 2, 1, {
    color: profile.wallColor,
    roughness: 0.86,
  });
  const extWainscotMat = pbr.createTiledVariant('concreteCurb', 5, 1, {
    color: profile.wainscotColor || '#565a62',
    roughness: 0.88,
  });
  const extCapSillMat = pbr.createTiledVariant('concreteCurb', 4, 1, {
    color: '#d8cfc0',
    roughness: 0.82,
  });

  const intWallMat = new THREE.MeshStandardMaterial({
    color: '#ede7dc',
    roughness: 0.82,
    envMapIntensity: 0.22,
  });
  const intWallLowerMat = new THREE.MeshStandardMaterial({
    color: '#d6cdc0',
    roughness: 0.82,
    envMapIntensity: 0.22,
  });
  const floorPBR = createCStoreTilePBR(THREE, tracker);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorPBR.map,
    normalMap: floorPBR.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughnessMap: floorPBR.roughnessMap,
    color: floorPBR.map ? '#ffffff' : '#c8cdd2',
    roughness: 0.72,
    metalness: 0.03,
    envMapIntensity: 0.25,
  });
  const ceilMat = new THREE.MeshStandardMaterial({
    color: '#e6e5e0',
    roughness: 0.9,
    envMapIntensity: 0.2,
  });
  const roofMat = pbr.createTiledVariant('concreteCurb', 3, 3, { color: '#6b6f78', roughness: 0.92 });
  const trimMat = new THREE.MeshStandardMaterial({ color: profile.trimColor, roughness: 0.34, metalness: 0.16 });
  const accentMat = new THREE.MeshStandardMaterial({ color: profile.accentColor, roughness: 0.34, metalness: 0.14 });
  const storefrontGlassMat = shared.clearcoatGlassMat;
  shared.matsToDispose.push(intWallMat, intWallLowerMat, floorMat, ceilMat, trimMat, accentMat);

  // 1. Flush Interior Checkered Terrazzo Floor + Concrete Sidewalk w/ Expansion Curb + Entry Mat
  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.05, D - 0.1), floorMat);
  floorMesh.position.set(0, 0.025, 0);
  floorMesh.receiveShadow = true;
  g.add(floorMesh);

  const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, D + 2.6), shared.sidewalkMat);
  sidewalk.position.set(halfW + 1.7, 0.04, 0);
  sidewalk.receiveShadow = true;
  g.add(sidewalk);

  // Yellow safety curb strip along outer edge of front sidewalk (interrupted cleanly at doorway entry!)
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.yellowBollardMat, [
    { x: halfW + 3.42, y: 0.084, z: -(halfD * 0.5 + 1.5), sx: 0.14, sy: 0.012, sz: halfD - 0.5 },
    { x: halfW + 3.42, y: 0.084, z: halfD * 0.5 + 1.5, sx: 0.14, sy: 0.012, sz: halfD - 0.5 },
  ]);

  // Precast Concrete Wheel Stops along outer front-wing parking spaces (ZERO colliders, 100% clear of entry!)
  const wheelStopTs = [];
  for (const wz of [-halfD + 2.4, -halfD + 5.2, halfD - 5.2, halfD - 2.4]) {
    if (Math.abs(wz) > 4.2) {
      wheelStopTs.push({ x: halfW + 4.35, y: 0.07, z: wz, sx: 0.22, sy: 0.14, sz: 1.85 });
    }
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.islandConcreteMat, wheelStopTs, true, true);

  const matMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.02, 3.15),
    new THREE.MeshStandardMaterial({ color: '#242529', roughness: 0.95 })
  );
  matMesh.position.set(halfW - 1.25, floorY + 0.014, 0);
  shared.matsToDispose.push(matMesh.material);
  g.add(matMesh);

  // 2. Hollow Walkable 3D Architectural Shell (Split-Face Stone Wainscot + Deep Recessed Window Bays + Stepped Parapet!)
  const totalWallH = H + (profile.parapetH || 1.55);
  const doorAsmW = 5.6;
  const frontWingD = Math.max(2.0, (D - doorAsmW) * 0.5);

  // Back & side walls: real 3D layered split-face CMU wainscot + projecting stone water-table cap + upper stucco!
  const extUpperBoxes = [
    { x: -halfW + wallT * 0.5, y: wainscotH + (totalWallH - wainscotH) * 0.5, z: 0, sx: wallT, sy: totalWallH - wainscotH, sz: D },
    { x: 0, y: wainscotH + (totalWallH - wainscotH) * 0.5, z: -(halfD - wallT * 0.5), sx: W, sy: totalWallH - wainscotH, sz: wallT },
    { x: 0, y: wainscotH + (totalWallH - wainscotH) * 0.5, z: halfD - wallT * 0.5, sx: W, sy: totalWallH - wainscotH, sz: wallT },
    { x: halfW - wallT * 0.5, y: doorH + (totalWallH - doorH) * 0.5, z: 0, sx: wallT, sy: totalWallH - doorH, sz: doorAsmW },
  ];
  const extWainscotBoxes = [
    { x: -halfW + wallT * 0.5 - 0.03, y: wainscotH * 0.5, z: 0, sx: wallT + 0.06, sy: wainscotH, sz: D + 0.08 },
    { x: 0, y: wainscotH * 0.5, z: -(halfD - wallT * 0.5) - 0.03, sx: W + 0.08, sy: wainscotH, sz: wallT + 0.06 },
    { x: 0, y: wainscotH * 0.5, z: halfD - wallT * 0.5 + 0.03, sx: W + 0.08, sy: wainscotH, sz: wallT + 0.06 },
  ];
  const stoneSillBoxes = [
    { x: -halfW - 0.05, y: wainscotH + 0.04, z: 0, sx: 0.14, sy: 0.09, sz: D + 0.16 },
    { x: 0, y: wainscotH + 0.04, z: -halfD - 0.05, sx: W + 0.16, sy: 0.09, sz: 0.14 },
    { x: 0, y: wainscotH + 0.04, z: halfD + 0.05, sx: W + 0.16, sy: 0.09, sz: 0.14 },
  ];
  const glassBoxes = [];
  const mullionBoxes = [];

  // Deep Recessed Storefront Window Bays w/ Projecting Stone Sills, Multi-Pane Aluminum Mullions & Transoms!
  for (const s of [-1, 1]) {
    const wingCenterZ = s * (doorAsmW * 0.5 + frontWingD * 0.5);
    // Split-face masonry knee wall under window bay + corner architectural pilasters
    extWainscotBoxes.push(
      { x: halfW - wallT * 0.5 + 0.03, y: 0.5, z: wingCenterZ, sx: wallT + 0.06, sy: 1.0, sz: frontWingD },
      { x: halfW - wallT * 0.5 + 0.08, y: 0.62, z: s * (halfD - 0.34), sx: wallT + 0.22, sy: 1.24, sz: 0.72 },
      { x: halfW - wallT * 0.5 + 0.06, y: 0.62, z: s * (doorAsmW * 0.5 + 0.24), sx: wallT + 0.18, sy: 1.24, sz: 0.5 }
    );
    // Projecting stone sill under each storefront window bay
    stoneSillBoxes.push({ x: halfW + 0.07, y: 1.02, z: wingCenterZ, sx: 0.24, sy: 0.09, sz: frontWingD - 0.18 });
    // Upper stucco header + relief piers flanking the recessed glass bay
    extUpperBoxes.push(
      { x: halfW - wallT * 0.5, y: doorH + (totalWallH - doorH) * 0.5, z: wingCenterZ, sx: wallT, sy: totalWallH - doorH, sz: frontWingD },
      { x: halfW - wallT * 0.5 + 0.06, y: 1.24 + (totalWallH - 1.24) * 0.5, z: s * (halfD - 0.34), sx: wallT + 0.18, sy: totalWallH - 1.24, sz: 0.64 },
      { x: halfW - wallT * 0.5 + 0.05, y: 1.24 + (totalWallH - 1.24) * 0.5, z: s * (doorAsmW * 0.5 + 0.24), sx: wallT + 0.14, sy: totalWallH - 1.24, sz: 0.44 }
    );
    // Recessed glass pane set 0.12m deeper inside wall thickness for genuine architectural reveal shadow!
    const winSpanZ = Math.max(1.2, frontWingD - 0.85);
    const winX = halfW - wallT * 0.5 - 0.06;
    glassBoxes.push({ x: winX, y: 1.85, z: wingCenterZ, sx: 0.04, sy: 1.62, sz: winSpanZ });
    // Full anodized window perimeter frame + 2 intermediate vertical mullions + horizontal transom bar!
    mullionBoxes.push(
      { x: winX + 0.04, y: 2.64, z: wingCenterZ, sx: 0.14, sy: 0.09, sz: winSpanZ + 0.08 },
      { x: winX + 0.04, y: 1.08, z: wingCenterZ, sx: 0.14, sy: 0.09, sz: winSpanZ + 0.08 },
      { x: winX + 0.05, y: 2.24, z: wingCenterZ, sx: 0.13, sy: 0.07, sz: winSpanZ + 0.04 }, // transom bar
      { x: winX + 0.05, y: 1.85, z: wingCenterZ - winSpanZ * 0.25, sx: 0.14, sy: 1.62, sz: 0.08 },
      { x: winX + 0.05, y: 1.85, z: wingCenterZ + winSpanZ * 0.25, sx: 0.14, sy: 1.62, sz: 0.08 },
      { x: winX + 0.05, y: 1.85, z: wingCenterZ, sx: 0.14, sy: 1.62, sz: 0.09 }
    );
  }

  // Side wall architectural pilasters & rainwater downspouts / exterior conduit!
  const downspoutTs = [];
  for (const s of [-1, 1]) {
    for (const px of [-halfW + 0.4, 0, halfW - 0.5]) {
      extUpperBoxes.push({
        x: px,
        y: wainscotH + (totalWallH - wainscotH) * 0.5,
        z: s * (halfD - 0.02),
        sx: 0.56,
        sy: totalWallH - wainscotH,
        sz: 0.22,
      });
    }
    downspoutTs.push(
      { x: -halfW + 0.85, y: totalWallH * 0.48, z: s * (halfD + 0.09), sx: 0.11, sy: totalWallH * 0.94, sz: 0.11 },
      { x: halfW - 1.1, y: totalWallH * 0.48, z: s * (halfD + 0.09), sx: 0.09, sy: totalWallH * 0.94, sz: 0.09 }
    );
  }
  // Raised Love's Central Entrance Architectural Tower
  if (profile.brand === 'loves') {
    extUpperBoxes.push({ x: halfW - 1.15, y: totalWallH + 1.2, z: 0, sx: 2.6, sy: 2.45, sz: 7.8 });
  }

  const extWallBatchA = addInstancedBatch(THREE, g, shared.unitBoxGeo, extStuccoMat, extUpperBoxes.slice(0, 4), true, true);
  const extWallBatchB = addInstancedBatch(THREE, g, shared.unitBoxGeo, extUpperStuccoMat, extUpperBoxes.slice(4), true, true);
  if (extWallBatchA) extWallBatchA.userData.majorShadowCaster = true;
  if (extWallBatchB) extWallBatchB.userData.majorShadowCaster = true;
  addInstancedBatch(THREE, g, shared.unitBoxGeo, extWainscotMat, extWainscotBoxes, false, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, extCapSillMat, stoneSillBoxes, false, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, storefrontGlassMat, glassBoxes);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, mullionBoxes);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, downspoutTs);

  // Crisp Interior Gypsum Wall Paneling + 3D Chair-Rail Wainscot, Brand Accent Stripe & Baseboard Trim
  const backWallInt = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.4, H), intWallMat);
  backWallInt.position.set(-halfW + wallT + 0.045, H * 0.5, 0);
  backWallInt.rotation.y = Math.PI * 0.5;
  const northInt = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, H), intWallMat);
  northInt.position.set(0, H * 0.5, -halfD + wallT + 0.045);
  const southInt = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, H), intWallMat);
  southInt.position.set(0, H * 0.5, halfD - wallT - 0.045);
  southInt.rotation.y = Math.PI;
  g.add(backWallInt, northInt, southInt);

  addInstancedBatch(THREE, g, shared.unitBoxGeo, intWallLowerMat, [
    { x: 0, y: floorY + 0.62, z: -halfD + wallT + 0.058, sx: W - 0.6, sy: 1.24, sz: 0.025 },
    { x: 0, y: floorY + 0.62, z: halfD - wallT - 0.058, sx: W - 0.6, sy: 1.24, sz: 0.025 },
  ]);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, trimMat, [
    { x: 0, y: H - 0.72, z: -halfD + wallT + 0.062, sx: W - 0.65, sy: 0.14, sz: 0.03 },
    { x: 0, y: H - 0.72, z: halfD - wallT - 0.062, sx: W - 0.65, sy: 0.14, sz: 0.03 },
  ]);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, [
    { x: 0, y: floorY + 0.08, z: -halfD + wallT + 0.075, sx: W - 0.7, sy: 0.16, sz: 0.05 },
    { x: 0, y: floorY + 0.08, z: halfD - wallT - 0.075, sx: W - 0.7, sy: 0.16, sz: 0.05 },
    { x: 0, y: H - 0.12, z: -halfD + wallT + 0.075, sx: W - 0.7, sy: 0.12, sz: 0.08 },
    { x: 0, y: H - 0.12, z: halfD - wallT - 0.075, sx: W - 0.7, sy: 0.12, sz: 0.08 },
  ]);

  // Automatic Sliding Glass Double Doors
  const sliding = buildAutomaticSlidingDoorAssembly(
    THREE,
    { width: doorAsmW, doorOpenSpan, height: doorH, frameColor: '#22262e', accentColor: profile.trimColor },
    shared
  );
  sliding.group.position.set(halfW - wallT * 0.5, 0, 0);
  g.add(sliding.group);
  if (ctx.excludeSet && sliding.slidingMesh) {
    ctx.excludeSet.add(sliding.slidingMesh);
  }

  // Shaded Cantilevered Front Entry Awning w/ Steel Tie-Rods, Soffit LEDs & Stepped Roof Parapet Coping Caps!
  const trimBoxes = [
    { x: halfW + 1.42, y: 3.24, z: 0, sx: 2.86, sy: 0.34, sz: D + 0.44 },
    { x: 0, y: totalWallH + 0.22, z: 0, sx: W + 0.28, sy: 0.44, sz: D + 0.28 },
  ];
  const accentBoxes = [
    { x: halfW + 1.44, y: 3.48, z: 0, sx: 2.94, sy: 0.14, sz: D + 0.54 },
    { x: 0, y: totalWallH + 0.54, z: 0, sx: W + 0.42, sy: 0.22, sz: D + 0.42 },
  ];
  const copingCapBoxes = [
    { x: 0, y: totalWallH + 0.68, z: 0, sx: W + 0.54, sy: 0.1, sz: D + 0.54 },
  ];
  if (profile.brand === 'loves') {
    trimBoxes.push({ x: halfW - 1.15, y: totalWallH + 2.15, z: 0, sx: 2.84, sy: 0.28, sz: 8.1 });
    accentBoxes.push({ x: halfW - 1.15, y: totalWallH + 2.48, z: 0, sx: 2.96, sy: 0.34, sz: 8.2 });
    copingCapBoxes.push({ x: halfW - 1.15, y: totalWallH + 2.7, z: 0, sx: 3.1, sy: 0.1, sz: 8.36 });
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, trimMat, trimBoxes, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, accentMat, accentBoxes);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, copingCapBoxes);

  // Diagonal architectural awning tie-rod braces along storefront
  const tieRodTs = [];
  for (let tz = -halfD + 2.0; tz <= halfD - 2.0; tz += 4.0) {
    tieRodTs.push({ x: halfW + 1.25, y: 3.92, z: tz, rz: -0.44, sx: 2.65, sy: 0.05, sz: 0.05 });
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, tieRodTs);

  // Roof + Rooftop Mechanical HVAC/RTU Units + Acoustic Ceiling + 3D Recessed LED Troffer Grid + HVAC Diffusers
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.32, D - 0.2), roofMat);
  roofSlab.position.set(0, H + 0.18, 0);
  const intCeiling = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, D - 0.5), ceilMat);
  intCeiling.position.set(0, H - 0.04, 0);
  intCeiling.rotation.x = Math.PI * 0.5;
  g.add(roofSlab, intCeiling);

  addRooftopHVACUnits(
    THREE,
    g,
    H + 0.34,
    [
      { x: -2.2, z: -halfD * 0.38, sx: 2.4, sy: 1.2, sz: 1.8 },
      { x: -2.2, z: halfD * 0.34, sx: 2.1, sy: 1.05, sz: 1.6 },
      { x: 1.8, z: -halfD * 0.22, sx: 1.6, sy: 0.9, sz: 1.3 },
    ],
    shared
  );

  // Physical 3D ceiling T-bar grid + recessed anodized troffer frames + balanced LED diffusers (<= 1.15, below bloom!)
  const trofferMat = new THREE.MeshStandardMaterial({
    color: '#f4f2ec',
    emissive: new THREE.Color('#fff6e4'),
    emissiveIntensity: 0.95,
    roughness: 0.28,
    envMapIntensity: 0.25,
  });
  shared.matsToDispose.push(trofferMat);

  const trofferFrameTs = [];
  const trofferGlowTs = [];
  const ventTs = [];
  for (let tx = -halfW + 2.6; tx <= halfW - 2.4; tx += 3.8) {
    for (let tz = -halfD + 2.6; tz <= halfD - 2.4; tz += 4.2) {
      trofferFrameTs.push({ x: tx, y: H - 0.07, z: tz, sx: 0.78, sy: 0.06, sz: 1.48 });
      trofferGlowTs.push({ x: tx, y: H - 0.105, z: tz, sx: 0.64, sy: 0.03, sz: 1.34 });
    }
  }
  for (const vx of [-2.4, 2.4]) {
    for (const vz of [-3.5, 3.5]) {
      ventTs.push({ x: vx, y: H - 0.075, z: vz, sx: 0.62, sy: 0.05, sz: 0.62 });
    }
  }
  // Exterior under-awning soffit downlights
  for (let lz = -halfD + 1.8; lz <= halfD - 1.8; lz += 3.4) {
    trofferGlowTs.push({ x: halfW + 1.45, y: 3.05, z: lz, sx: 0.42, sy: 0.03, sz: 0.42 });
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, trofferFrameTs);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, trofferMat, trofferGlowTs);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.hvacBodyMat, ventTs);

  // Real LTC RectAreaLights inside C-Store (proximity-gated in update() for 60 FPS, calibrated for rich contrast — zero white blowout!)
  if (typeof THREE.RectAreaLight === 'function') {
    const ceilRect = new THREE.RectAreaLight('#fff5e4', 0.58, W * 0.65, D * 0.56);
    ceilRect.position.set(0.6, H - 0.18, 0);
    ceilRect.rotation.x = -Math.PI * 0.5; // points straight down -Y
    g.add(ceilRect);
    rectLights.push({ light: ceilRect, day: 0.58, night: 1.35 });

    const coolerRect = new THREE.RectAreaLight('#c8ecff', 0.45, Math.min(D - 5.2, 12.6), 2.1);
    coolerRect.position.set(-halfW + wallT + 1.35, 1.55, -0.8);
    coolerRect.rotation.y = -Math.PI * 0.5; // points straight +X into the store!
    g.add(coolerRect);
    rectLights.push({ light: coolerRect, day: 0.45, night: 0.95 });
  }

  const mainLight = new THREE.PointLight('#fff4e0', 0.42, 20, 1.45);
  mainLight.position.set(1.2, H - 0.45, 0);
  const rollerWarmLight = new THREE.PointLight('#ffaa3b', 0.55, 8.5, 1.6);
  rollerWarmLight.position.set(0.85, floorY + 1.9, -halfD + 5.1);
  g.add(mainLight, rollerWarmLight);
  pointLights.push(
    { light: mainLight, day: 0.42, night: 0.95 },
    { light: rollerWarmLight, day: 0.55, night: 1.1 }
  );

  // 3. Exterior Brand Sign (3D Backlit Sign Cabinet, Exact Aspect Match!) + Food Tenant Badges + Ice/Propane + Domed Bollards
  const extSignW = profile.brand === 'loves' ? 7.2 : 9.6;
  const extSignH = 2.4;
  const extSignTex = createStoreMuralTex(THREE, profile, extSignW, extSignH, tracker);
  const extSignMat = new THREE.MeshStandardMaterial({
    map: extSignTex,
    color: extSignTex ? '#ffffff' : profile.accentColor,
    roughness: 0.26,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: extSignTex || null,
    emissiveIntensity: 0.36,
  });
  shared.matsToDispose.push(extSignMat);

  const extSignY = profile.brand === 'loves' ? totalWallH + 1.08 : H + 0.72;
  const extSignCab = new THREE.Mesh(new THREE.BoxGeometry(0.22, extSignH + 0.16, extSignW + 0.16), shared.darkSteelMat);
  extSignCab.position.set(halfW + 0.14, extSignY, 0);
  const extSign = new THREE.Mesh(new THREE.PlaneGeometry(extSignW, extSignH), extSignMat);
  extSign.position.set(halfW + 0.28, extSignY, 0);
  extSign.rotation.y = Math.PI * 0.5;
  g.add(extSignCab, extSign);

  if (Array.isArray(profile.foodTenants) && profile.foodTenants.length > 0) {
    profile.foodTenants.forEach((tenant, idx) => {
      const bw = 3.9;
      const bh = 1.3;
      const badgeTex = createFittedSignTex(
        THREE,
        {
          meshWidth: bw,
          meshHeight: bh,
          bgColor: tenant.brandHeader,
          bgColor2: tenant.brandBg || tenant.brandHeader,
          accentColor: tenant.brandAccent,
          bezelColor: '#1f242c',
          textColor: tenant.textColor || '#ffffff',
          subtitleColor: tenant.brandAccent || '#fde047',
          title: tenant.name,
          subtitle: 'OPEN INSIDE · WALK IN!',
        },
        tracker
      );
      const badgeMat = new THREE.MeshStandardMaterial({
        map: badgeTex,
        color: badgeTex ? '#ffffff' : tenant.brandHeader,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: badgeTex || null,
        emissiveIntensity: 0.35,
        roughness: 0.26,
      });
      shared.matsToDispose.push(badgeMat);

      const bz = idx === 0 ? halfD - 3.0 : -halfD + 3.0;
      const bCab = new THREE.Mesh(new THREE.BoxGeometry(0.16, bh + 0.12, bw + 0.12), shared.darkSteelMat);
      bCab.position.set(halfW + 0.08, H + 0.72, bz);
      const bSign = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), badgeMat);
      bSign.position.set(halfW + 0.19, H + 0.72, bz);
      bSign.rotation.y = Math.PI * 0.5;
      g.add(bCab, bSign);
    });
  }

  const outdoorUnits = buildOutdoorIceAndPropane(THREE, shared, tracker);
  outdoorUnits.position.set(halfW + 0.55, 0.06, -halfD * 0.55);
  g.add(outdoorUnits);

  // Domed Steel Bollards w/ Reflective Safety Bands (100% clear of 3.0m automatic doorway!)
  const storeBollardMat = profile.brand === 'loves' ? shared.redBollardMat : shared.yellowBollardMat;
  addDomedBollards(
    THREE,
    g,
    [-halfD + 1.2, -halfD + 3.6, -2.55, 2.55, halfD - 3.6, halfD - 1.2].map((bz) => ({ x: halfW + 3.12, z: bz, baseY: 0.06 })),
    storeBollardMat,
    shared
  );

  // 4. HIGH-DETAIL WALK-IN C-STORE INTERIOR FURNISHINGS (ZERO FLAT BOXES!)

  // (A) REAL 3D Recessed Glass-Door Beverage Cooler Wall w/ Backlit Interior, 3D Frames, Chrome Handles & Instanced 3D Bottles/Cans!
  const coolerDoors = profile.coolerDoors || 10;
  const coolerLen = Math.min(D - 4.6, 13.8);
  const coolerDepth = 1.05;
  const coolerH = 2.74;
  const coolerZ = -0.8;
  const coolerX = -halfW + wallT + coolerDepth * 0.5 + 0.05;
  const doorFrontX = coolerX + coolerDepth * 0.5;

  const coolerShellMat = new THREE.MeshStandardMaterial({ color: '#171b22', roughness: 0.42, metalness: 0.42 });
  const coolerBackGlowMat = new THREE.MeshStandardMaterial({
    color: '#dff2fb',
    emissive: new THREE.Color('#b8e4fa'),
    emissiveIntensity: 0.68,
    roughness: 0.34,
    envMapIntensity: 0.25,
  });
  shared.matsToDispose.push(coolerShellMat, coolerBackGlowMat);

  // Deep recessed cooler cabinet (top, bottom, ends, backlit rear interior wall!)
  const coolerTop = new THREE.Mesh(new THREE.BoxGeometry(coolerDepth, 0.26, coolerLen), coolerShellMat);
  coolerTop.position.set(coolerX, floorY + coolerH - 0.13, coolerZ);
  const coolerBot = new THREE.Mesh(new THREE.BoxGeometry(coolerDepth, 0.28, coolerLen), coolerShellMat);
  coolerBot.position.set(coolerX, floorY + 0.14, coolerZ);
  const coolerEndN = new THREE.Mesh(new THREE.BoxGeometry(coolerDepth, coolerH, 0.16), coolerShellMat);
  coolerEndN.position.set(coolerX, floorY + coolerH * 0.5, coolerZ - coolerLen * 0.5 + 0.08);
  const coolerEndS = coolerEndN.clone();
  coolerEndS.position.z = coolerZ + coolerLen * 0.5 - 0.08;
  const coolerBackGlow = new THREE.Mesh(new THREE.PlaneGeometry(coolerLen - 0.34, coolerH - 0.52), coolerBackGlowMat);
  coolerBackGlow.position.set(coolerX - coolerDepth * 0.32, floorY + coolerH * 0.5, coolerZ);
  coolerBackGlow.rotation.y = Math.PI * 0.5;
  g.add(coolerTop, coolerBot, coolerEndN, coolerEndS, coolerBackGlow);

  // 4 Interior physical wire shelves + hundreds of 3D instanced colorful beverage bottles/cans!
  const shelfYLevels = [floorY + 0.42, floorY + 0.88, floorY + 1.34, floorY + 1.82];
  const cShelfTs = shelfYLevels.map((sy) => ({
    x: coolerX + 0.06,
    y: sy,
    z: coolerZ,
    sx: coolerDepth * 0.62,
    sy: 0.035,
    sz: coolerLen - 0.36,
  }));
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, cShelfTs);

  const drinkPalettes = [
    ['#16a34a', '#22c55e', '#15803d'],
    ['#2563eb', '#3b82f6', '#60a5fa'],
    ['#ea580c', '#f97316', '#facc15'],
    ['#dc2626', '#ef4444', '#f8fafc'],
    ['#7c3aed', '#a855f7', '#ec4899'],
    ['#0891b2', '#06b6d4', '#bae6fd'],
  ];
  const bottleTs = [];
  const frameTs = [];
  const handleTs = [];
  const doorStep = (coolerLen - 0.32) / coolerDoors;
  const startDoorZ = coolerZ - (coolerLen - 0.32) * 0.5;
  const rngCooler = seededRng(3400 + coolerDoors);

  for (let d = 0; d < coolerDoors; d++) {
    const dz = startDoorZ + (d + 0.5) * doorStep;
    const pal = drinkPalettes[d % drinkPalettes.length];
    // 3D anodized vertical door mullions + chrome vertical pull handle
    frameTs.push({ x: doorFrontX - 0.02, y: floorY + coolerH * 0.5, z: startDoorZ + d * doorStep, sx: 0.08, sy: coolerH - 0.48, sz: 0.065 });
    handleTs.push({ x: doorFrontX + 0.06, y: floorY + 1.32, z: dz + doorStep * 0.34, sx: 0.035, sy: 0.58, sz: 0.035 });
    // Stocked 3D beverage cylinders inside each door across all 4 shelves!
    for (let sIdx = 0; sIdx < shelfYLevels.length; sIdx++) {
      const sy = shelfYLevels[sIdx];
      const count = 4;
      for (let b = 0; b < count; b++) {
        const bz = startDoorZ + d * doorStep + 0.14 + (b + 0.5) * ((doorStep - 0.28) / count);
        const hScale = sIdx < 2 ? 1.15 : 0.85;
        bottleTs.push({
          x: coolerX + 0.14 + (rngCooler() - 0.5) * 0.08,
          y: sy + 0.13 * hScale,
          z: bz,
          sy: hScale,
          color: pal[(sIdx + b) % pal.length],
        });
      }
    }
  }
  frameTs.push({ x: doorFrontX - 0.02, y: floorY + coolerH * 0.5, z: startDoorZ + coolerDoors * doorStep, sx: 0.08, sy: coolerH - 0.48, sz: 0.065 });
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, frameTs);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, handleTs);
  addInstancedBatch(THREE, g, shared.drinkCanGeo, shared.stockWhiteMat, bottleTs);

  // Clearcoat reflective glass cooler doors (single continuous glass strip framed by the 3D mullions — also the clickable cooler interactable!)
  const coolerFace = new THREE.Mesh(new THREE.PlaneGeometry(coolerLen - 0.32, coolerH - 0.5), shared.coolerGlassMat);
  coolerFace.position.set(doorFrontX + 0.015, floorY + coolerH * 0.5, coolerZ);
  coolerFace.rotation.y = Math.PI * 0.5;
  g.add(coolerFace);

  // Dedicated Zero-Clip Backlit Cooler Header Sign (exact 8:1 plaque on full-width dark fascia valance — ZERO stretch!)
  const coolerHeaderW = Math.min(coolerLen - 0.6, 6.4);
  const coolerHeaderH = coolerHeaderW / 8.0;
  const coolerHeaderTex = createFittedSignTex(
    THREE,
    {
      width: 2048,
      height: 256,
      bgColor: '#0c233c',
      bgColor2: '#071729',
      accentColor: '#38bdf8',
      bezelColor: '#171b22',
      textColor: '#ffffff',
      subtitleColor: '#7dd3fc',
      title: 'ICE COLD BEVERAGES · 34°F · ENERGY · GATORADE · WATER · SODA',
    },
    tracker
  );
  const coolerHeaderMat = new THREE.MeshStandardMaterial({
    map: coolerHeaderTex,
    color: coolerHeaderTex ? '#ffffff' : '#0c233c',
    emissive: new THREE.Color('#e0f4ff'),
    emissiveMap: coolerHeaderTex || null,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });
  shared.matsToDispose.push(coolerHeaderMat);

  const coolerHeaderValance = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, coolerHeaderH + 0.1, coolerLen),
    coolerShellMat
  );
  coolerHeaderValance.position.set(doorFrontX - 0.04, floorY + coolerH + coolerHeaderH * 0.5 + 0.05, coolerZ);
  const coolerHeaderMesh = new THREE.Mesh(new THREE.PlaneGeometry(coolerHeaderW, coolerHeaderH), coolerHeaderMat);
  coolerHeaderMesh.position.set(doorFrontX + 0.05, floorY + coolerH + coolerHeaderH * 0.5 + 0.05, coolerZ);
  coolerHeaderMesh.rotation.y = Math.PI * 0.5;
  g.add(coolerHeaderValance, coolerHeaderMesh);

  // Zero-Clip Restrooms & Showers Hanging Sign (exact 3:1 aspect!)
  const rrW = 2.4;
  const rrH = 0.8;
  const rrTex = createFittedSignTex(
    THREE,
    {
      meshWidth: rrW,
      meshHeight: rrH,
      bgColor: '#0f2942',
      bgColor2: '#091b2e',
      accentColor: '#38bdf8',
      bezelColor: '#1e293b',
      textColor: '#ffffff',
      subtitleColor: '#fde047',
      title: 'RESTROOMS & SHOWERS →',
      subtitle: profile.id === 'quartzsite' ? 'CLEAN RESTROOMS · 5 SHOWERS · 24/7' : 'CLEAN RESTROOMS · 8 SHOWERS · 24/7',
    },
    tracker
  );
  const rrMat = new THREE.MeshStandardMaterial({
    map: rrTex,
    color: rrTex ? '#ffffff' : '#0f2942',
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: rrTex || null,
    emissiveIntensity: 0.42,
    roughness: 0.25,
  });
  shared.matsToDispose.push(rrMat);
  const rrCab = new THREE.Mesh(new THREE.BoxGeometry(0.1, rrH + 0.08, rrW + 0.08), shared.darkSteelMat);
  rrCab.position.set(-halfW + wallT + 0.08, 3.3, -halfD + 1.65);
  const rrSign = new THREE.Mesh(new THREE.PlaneGeometry(rrW, rrH), rrMat);
  rrSign.position.set(-halfW + wallT + 0.14, 3.3, -halfD + 1.65);
  rrSign.rotation.y = Math.PI * 0.5;
  g.add(rrCab, rrSign);

  // (B) Wall Mural + Timber & Honed-Stone Checkout Counter + Live POS & Love's Connect App Scanner Kiosk
  const checkZ = -halfD + 2.15;
  const checkX = halfW - 4.0;

  const muralW = profile.brand === 'loves' ? 6.6 : 7.2;
  const muralH = profile.brand === 'loves' ? 2.2 : 1.8;
  const muralMesh = new THREE.Mesh(new THREE.PlaneGeometry(muralW, muralH), extSignMat);
  muralMesh.position.set(checkX - 0.35, 2.7, -halfD + wallT + 0.09);
  g.add(muralMesh);

  const counterMat = shared.woodTimberMat;
  const topCounterMat = shared.darkBasaltMat;

  const bevX = -1.1;
  const bevZ = -halfD + 5.1;
  const bevW = 5.2;
  const bevD = 1.48;

  // Batch Checkout + Coffee Island Timber Bases, Stone Countertops & Stainless Kickplates!
  addInstancedBatch(THREE, g, shared.unitBoxGeo, counterMat, [
    { x: checkX, y: floorY + 0.49, z: checkZ, sx: 5.0, sy: 0.88, sz: 1.08 },
    { x: bevX, y: floorY + 0.48, z: bevZ, sx: bevW, sy: 0.86, sz: bevD },
  ], true, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, [
    { x: checkX, y: floorY + 0.05, z: checkZ, sx: 4.94, sy: 0.1, sz: 1.02 },
    { x: bevX, y: floorY + 0.05, z: bevZ, sx: bevW - 0.08, sy: 0.1, sz: bevD - 0.08 },
  ]);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, topCounterMat, [
    { x: checkX, y: floorY + 0.99, z: checkZ, sx: 5.18, sy: 0.09, sz: 1.24 },
    { x: bevX, y: floorY + 0.97, z: bevZ, sx: bevW + 0.16, sy: 0.09, sz: bevD + 0.16 },
  ], true, true);

  // Impulse grab-and-go candy tier mounted on front of checkout counter
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, [
    { x: checkX - 0.5, y: floorY + 0.56, z: checkZ + 0.62, sx: 3.2, sy: 0.04, sz: 0.18 },
    { x: checkX - 0.5, y: floorY + 0.32, z: checkZ + 0.62, sx: 3.2, sy: 0.04, sz: 0.18 },
  ]);

  // Detailed POS register housings + cash drawers + angled 2:1 customer displays (merged w/ station dynamic LCD!)
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, [
    { x: checkX - 1.45, y: floorY + 1.08, z: checkZ - 0.08, sx: 0.48, sy: 0.1, sz: 0.42 },
    { x: checkX, y: floorY + 1.08, z: checkZ - 0.08, sx: 0.48, sy: 0.1, sz: 0.42 },
    { x: checkX + 1.35, y: floorY + 1.08, z: checkZ - 0.08, sx: 0.48, sy: 0.1, sz: 0.42 },
    { x: checkX - 1.45, y: floorY + 1.28, z: checkZ - 0.1, sx: 0.52, sy: 0.3, sz: 0.26 },
    { x: checkX, y: floorY + 1.28, z: checkZ - 0.1, sx: 0.52, sy: 0.3, sz: 0.26 },
    { x: checkX + 1.35, y: floorY + 1.28, z: checkZ - 0.1, sx: 0.52, sy: 0.3, sz: 0.26 },
    { x: checkX + 2.12, y: floorY + 1.28, z: checkZ + 0.22, sx: 0.52, sy: 0.46, sz: 0.28 },
  ]);
  if (Array.isArray(ctx.checkoutScreenTransforms)) {
    ctx.checkoutScreenTransforms.push(
      { x: storeCenterX + checkX - 1.45, y: floorY + 1.28, z: checkZ + 0.05, sx: 0.48, sy: 0.24, sz: 1 },
      { x: storeCenterX + checkX, y: floorY + 1.28, z: checkZ + 0.05, sx: 0.48, sy: 0.24, sz: 1 },
      { x: storeCenterX + checkX + 1.35, y: floorY + 1.28, z: checkZ + 0.05, sx: 0.48, sy: 0.24, sz: 1 },
      { x: storeCenterX + checkX + 2.12, y: floorY + 1.34, z: checkZ + 0.39, sx: 0.48, sy: 0.24, sz: 1 }
    );
  }
  const scannerGlow = null;

  // (C) Coffee Brewers + Soda Fountain + Stacked Cups + Glowing Amber Hot Roller Grill + Subtle Coffee Steam!
  const rollerX = bevX + 1.95;
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, [
    { x: bevX - 2.05, y: floorY + 1.43, z: bevZ - 0.12, sx: 0.56, sy: 0.84, sz: 0.62 },
    { x: bevX - 1.25, y: floorY + 1.43, z: bevZ - 0.12, sx: 0.56, sy: 0.84, sz: 0.62 },
    { x: bevX - 0.45, y: floorY + 1.43, z: bevZ - 0.12, sx: 0.56, sy: 0.84, sz: 0.62 },
    { x: rollerX, y: floorY + 1.13, z: bevZ - 0.05, sx: 1.02, sy: 0.22, sz: 0.72 },
  ], true);
  // Dark espresso drip trays & glowing brew buttons on coffee machines
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, [
    { x: bevX - 2.05, y: floorY + 1.04, z: bevZ + 0.24, sx: 0.46, sy: 0.05, sz: 0.18 },
    { x: bevX - 1.25, y: floorY + 1.04, z: bevZ + 0.24, sx: 0.46, sy: 0.05, sz: 0.18 },
    { x: bevX - 0.45, y: floorY + 1.04, z: bevZ + 0.24, sx: 0.46, sy: 0.05, sz: 0.18 },
  ]);
  addInstancedBatch(THREE, g, shared.hopperCylGeo, shared.coffeeBeanMat, [
    { x: bevX - 2.05, y: floorY + 1.98, z: bevZ - 0.12 },
    { x: bevX - 1.25, y: floorY + 1.98, z: bevZ - 0.12 },
    { x: bevX - 0.45, y: floorY + 1.98, z: bevZ - 0.12 },
  ]);
  addInstancedBatch(THREE, g, shared.cupCylGeo, shared.whitePlasticMat, [
    { x: bevX + 1.45, y: floorY + 1.2, z: bevZ + 0.38 },
    { x: bevX + 1.61, y: floorY + 1.2, z: bevZ + 0.38 },
    { x: bevX + 1.77, y: floorY + 1.2, z: bevZ + 0.38 },
  ]);
  addInstancedBatch(
    THREE,
    g,
    shared.rollerTubeGeo,
    shared.copperRollerMat,
    [0, 1, 2, 3, 4].map((r) => ({ x: rollerX, y: floorY + 1.26, z: bevZ - 0.26 + r * 0.1, rz: Math.PI * 0.5 }))
  );

  // Subtle Rising Coffee Steam Wisps above the 3 Arabica brewers (1 single InstancedMesh — zero GC in update!)
  if (shared.steamMat) {
    const steamInst = new THREE.InstancedMesh(shared.steamGeo, shared.steamMat, 6);
    steamInst.name = `CoffeeSteamWisps_${profile.id}`;
    const dummy = new THREE.Object3D();
    const wispEntries = [];
    for (let s = 0; s < 6; s++) {
      const bx = bevX - 2.05 + (s % 3) * 0.8;
      const baseY = floorY + 1.48;
      const bz = bevZ + 0.22;
      dummy.position.set(bx, baseY, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.6, 0.6, 1);
      dummy.updateMatrix();
      steamInst.setMatrixAt(s, dummy.matrix);
      wispEntries.push({ baseX: bx, baseY, baseZ: bz, phase: s * 1.15 });
    }
    steamInst.instanceMatrix.needsUpdate = true;
    if (typeof steamInst.computeBoundingBox === 'function') steamInst.computeBoundingBox();
    if (typeof steamInst.computeBoundingSphere === 'function') steamInst.computeBoundingSphere();
    g.add(steamInst);
    if (ctx.excludeSet) ctx.excludeSet.add(steamInst);
    steamWisps.push({ stationId: profile.id, inst: steamInst, entries: wispEntries });
  }

  const fountainBody = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.96, 0.7), shared.darkSteelMat);
  fountainBody.position.set(bevX + 0.65, floorY + 1.49, bevZ - 0.12);
  // Dedicated 4:1 Fountain Dispenser Marquee (1.2m x 0.3m)
  const fMarqueeTex = createFittedSignTex(
    THREE,
    {
      width: 1024,
      height: 256,
      bgColor: '#1e1b4b',
      bgColor2: '#0f172a',
      accentColor: '#38bdf8',
      bezelColor: '#18181b',
      textColor: '#ffffff',
      subtitleColor: '#38bdf8',
      title: 'FOUNTAIN & ICEE',
      subtitle: '32 OZ · 44 OZ · ICE COLD',
    },
    tracker
  );
  const fMarqueeMat = new THREE.MeshStandardMaterial({
    map: fMarqueeTex,
    color: fMarqueeTex ? '#ffffff' : '#0ea5e9',
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: fMarqueeTex || null,
    emissiveIntensity: 0.72,
    roughness: 0.22,
  });
  // Dedicated 8:1 Hanging Overhead Coffee & Fountain Fascia (4.8m x 0.6m — ZERO clip & ZERO stretch!)
  const fHeaderTex = createFittedSignTex(
    THREE,
    {
      width: 2048,
      height: 256,
      bgColor: '#291a12',
      bgColor2: '#1a100a',
      accentColor: '#d97706',
      bezelColor: '#1c1917',
      textColor: '#fef3c7',
      subtitleColor: '#fbbf24',
      title: "LOVE'S FRESH COFFEE · FOUNTAIN & ICEE",
      subtitle: 'BEAN-TO-CUP ARABICA · HOT ROLLER BITES 2/$4 · FRESH KITCHEN',
    },
    tracker
  );
  const fHeaderMat = new THREE.MeshStandardMaterial({
    map: fHeaderTex,
    color: fHeaderTex ? '#ffffff' : '#f59e0b',
    emissive: new THREE.Color('#fff1cc'),
    emissiveMap: fHeaderTex || null,
    emissiveIntensity: 0.68,
    roughness: 0.24,
  });
  shared.matsToDispose.push(fMarqueeMat, fHeaderMat);

  const fMarquee = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), fMarqueeMat);
  fMarquee.position.set(bevX + 0.65, floorY + 1.76, bevZ + 0.26);

  // Hanging overhead fascia cabinet with two zero-clip front/back faces + ceiling suspension rods!
  const bevSignBox = new THREE.Mesh(new THREE.BoxGeometry(4.92, 0.68, 0.14), shared.darkSteelMat);
  bevSignBox.position.set(bevX, 3.36, bevZ);
  const bevSignF = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.6), fHeaderMat);
  bevSignF.position.set(bevX, 3.36, bevZ + 0.085);
  const bevSignB = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.6), fHeaderMat);
  bevSignB.position.set(bevX, 3.36, bevZ - 0.085);
  bevSignB.rotation.y = Math.PI;
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, [
    { x: bevX - 2.1, y: 3.98, z: bevZ, sx: 0.04, sy: 0.68, sz: 0.04 },
    { x: bevX + 2.1, y: 3.98, z: bevZ, sx: 0.04, sy: 0.68, sz: 0.04 },
  ]);

  const amberGlowMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    emissive: new THREE.Color('#f59e0b'),
    emissiveIntensity: 0.95,
    roughness: 0.16,
    transparent: true,
    opacity: 0.38,
  });
  shared.matsToDispose.push(amberGlowMat);
  const sneezeGuard = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.44, 0.74), amberGlowMat);
  sneezeGuard.position.set(rollerX, floorY + 1.44, bevZ - 0.05);
  g.add(fountainBody, fMarquee, bevSignBox, bevSignF, bevSignB, sneezeGuard);

  // (D) REAL 3D MULTI-SHELF STOCKED GONDOLA AISLES + HANGING AISLE MARKERS (Wide Open Walkways!)
  const aisleCount = profile.isShowpiece ? 3 : 2;
  const gondolaW = 3.8;
  const gondolaD = 0.82;
  const gondolaH = 1.62;
  const gondolaX = 0.35;
  const aisleStartZ = profile.isShowpiece ? -0.9 : 0.2;
  const aisleSpacingZ = 2.65;

  const aisleConfigs = [
    { bg: '#b91c1c', accent: '#fde047', title: 'AISLE 1 · CHIPS & BEEF JERKY', sub: 'TRAIL MIX · SUNFLOWER SEEDS' },
    { bg: '#0369a1', accent: '#7dd3fc', title: 'AISLE 2 · CANDY & ROAD SNACKS', sub: 'CHOCOLATE · GUM · NUTS' },
    { bg: '#b45309', accent: '#fef08a', title: 'AISLE 3 · MOBILE TO GO & AUTO', sub: '5W-20 OIL · USB-C · CAPS' },
  ];
  const snackPalette = [
    '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6',
    '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b', '#e2e8f0',
  ];

  const gondSpineTs = [];
  const gondBaseTs = [];
  const gondShelfTs = [];
  const gondTagRailTs = [];
  const stockBoxTs = [];
  const rngSnack = seededRng(5100 + (profile.isShowpiece ? 286 : 207));

  for (let a = 0; a < aisleCount; a++) {
    const gz = aisleStartZ + a * aisleSpacingZ;
    if (gz > halfD - 4.4) continue;

    // Central steel pegboard spine + heavy base deck + end-cap uprights
    gondSpineTs.push({ x: gondolaX, y: floorY + gondolaH * 0.5, z: gz, sx: gondolaW, sy: gondolaH, sz: 0.1 });
    gondBaseTs.push(
      { x: gondolaX, y: floorY + 0.08, z: gz, sx: gondolaW + 0.04, sy: 0.16, sz: gondolaD },
      { x: gondolaX - gondolaW * 0.5, y: floorY + gondolaH * 0.5, z: gz, sx: 0.06, sy: gondolaH, sz: gondolaD * 0.88 },
      { x: gondolaX + gondolaW * 0.5, y: floorY + gondolaH * 0.5, z: gz, sx: 0.06, sy: gondolaH, sz: gondolaD * 0.88 }
    );

    // 4 Projecting 3D shelves per side + yellow price-tag molding + stocked 3D retail items!
    const shelfLevels = [0.22, 0.56, 0.92, 1.28];
    for (let sIdx = 0; sIdx < shelfLevels.length; sIdx++) {
      const sy = floorY + shelfLevels[sIdx];
      gondShelfTs.push({ x: gondolaX, y: sy, z: gz, sx: gondolaW - 0.08, sy: 0.035, sz: gondolaD - 0.06 });
      gondTagRailTs.push(
        { x: gondolaX, y: sy - 0.005, z: gz + gondolaD * 0.47, sx: gondolaW - 0.1, sy: 0.042, sz: 0.02 },
        { x: gondolaX, y: sy - 0.005, z: gz - gondolaD * 0.47, sx: gondolaW - 0.1, sy: 0.042, sz: 0.02 }
      );
      for (const side of [-1, 1]) {
        const itemsPerShelf = 11;
        const stepX = (gondolaW - 0.34) / itemsPerShelf;
        for (let k = 0; k < itemsPerShelf; k++) {
          const ix = gondolaX - (gondolaW - 0.34) * 0.5 + (k + 0.5) * stepX;
          const bh = 0.18 + rngSnack() * 0.1;
          const bw = stepX * (0.64 + rngSnack() * 0.22);
          stockBoxTs.push({
            x: ix,
            y: sy + 0.02 + bh * 0.5,
            z: gz + side * (0.21 + (rngSnack() - 0.5) * 0.06),
            sx: bw,
            sy: bh,
            sz: 0.14 + rngSnack() * 0.06,
            color: snackPalette[Math.floor(rngSnack() * snackPalette.length)],
          });
        }
      }
    }

    // Hanging Zero-Clip Overhead Aisle Sign (2.4m x 0.48m, exact 5:1!)
    const ac = aisleConfigs[a % aisleConfigs.length];
    const aisleTex = createFittedSignTex(
      THREE,
      {
        width: 1280,
        height: 256,
        bgColor: ac.bg,
        bgColor2: '#18181b',
        accentColor: ac.accent,
        bezelColor: '#1f242c',
        textColor: '#ffffff',
        subtitleColor: ac.accent,
        title: ac.title,
        subtitle: ac.sub,
      },
      tracker
    );
    const aisleMat = new THREE.MeshStandardMaterial({
      map: aisleTex,
      color: aisleTex ? '#ffffff' : ac.bg,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: aisleTex || null,
      emissiveIntensity: 0.38,
      roughness: 0.28,
    });
    shared.matsToDispose.push(aisleMat);
    const aSignF = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.48), aisleMat);
    aSignF.position.set(gondolaX, 3.05, gz + 0.03);
    const aSignB = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.48), aisleMat);
    aSignB.position.set(gondolaX, 3.05, gz - 0.03);
    aSignB.rotation.y = Math.PI;
    const aRodL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.05, 0.03), shared.stainlessMat);
    aRodL.position.set(gondolaX - 0.95, 3.82, gz);
    const aRodR = aRodL.clone();
    aRodR.position.x = gondolaX + 0.95;
    g.add(aSignF, aSignB, aRodL, aRodR);

    addLocalCollider(
      THREE,
      colliders,
      stationWorldMatrix,
      storeCenterX + gondolaX - gondolaW * 0.5,
      storeCenterX + gondolaX + gondolaW * 0.5,
      gz - gondolaD * 0.5,
      gz + gondolaD * 0.5,
      { stationId: profile.id, kind: 'gondola' }
    );
  }

  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.hvacBodyMat, gondSpineTs, true, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, gondBaseTs, true, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.whitePlasticMat, gondShelfTs, false, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.yellowBollardMat, gondTagRailTs);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stockWhiteMat, stockBoxTs, true);

  // Sunglasses Display Carousel near front-right entry
  const carouselX = halfW - 2.35;
  const carouselZ = 2.65;
  const carouselPost = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.56, 10), shared.darkSteelMat);
  carouselPost.position.set(carouselX, floorY + 0.78, carouselZ);
  const carouselTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.14, 12), accentMat);
  carouselTop.position.set(carouselX, floorY + 1.62, carouselZ);
  g.add(carouselPost, carouselTop);

  // (E) VERIFIED ON-SITE FAST-FOOD TENANT COUNTER(S) + STAINLESS HOODS + DINING BOOTHS (South +Z Wing)
  const tenants = Array.isArray(profile.foodTenants) ? profile.foodTenants : [];
  const foodCounterAnchors = [];
  if (tenants.length > 0) {
    const fz = halfD - 2.15;
    const totalFoodW = Math.min(W - 4.0, 9.8);
    const eachW = tenants.length > 1 ? totalFoodW * 0.48 : Math.min(totalFoodW, 7.2);

    tenants.forEach((tenant, idx) => {
      const fx = tenants.length > 1 ? (idx === 0 ? -totalFoodW * 0.255 : totalFoodW * 0.255) - 0.3 : -0.4;
      const tenantMat = new THREE.MeshStandardMaterial({ color: tenant.brandHeader, roughness: 0.4, metalness: 0.1 });
      shared.matsToDispose.push(tenantMat);

      const fBase = new THREE.Mesh(new THREE.BoxGeometry(eachW, 0.98, 0.96), tenantMat);
      fBase.position.set(fx, floorY + 0.49, fz);
      fBase.castShadow = true;
      const fKick = new THREE.Mesh(new THREE.BoxGeometry(eachW - 0.06, 0.1, 0.9), shared.darkSteelMat);
      fKick.position.set(fx, floorY + 0.05, fz);
      const fTop = new THREE.Mesh(new THREE.BoxGeometry(eachW + 0.14, 0.09, 1.14), topCounterMat);
      fTop.position.set(fx, floorY + 1.03, fz);

      // Stainless commercial exhaust hood canopy above kitchen line
      const hood = new THREE.Mesh(new THREE.BoxGeometry(eachW - 0.24, 0.55, 0.85), shared.stainlessMat);
      hood.position.set(fx, H - 0.34, halfD - wallT - 0.56);

      const caseMat = new THREE.MeshStandardMaterial({
        color: tenant.id === 'chesters' ? '#fbbf24' : '#bae6fd',
        emissive: new THREE.Color(tenant.id === 'chesters' ? '#f59e0b' : '#38bdf8'),
        emissiveIntensity: tenant.id === 'chesters' ? 0.72 : 0.24,
        transparent: true,
        opacity: 0.34,
        roughness: 0.1,
      });
      shared.matsToDispose.push(caseMat);
      const glassCase = new THREE.Mesh(new THREE.BoxGeometry(eachW * 0.65, 0.46, 0.64), caseMat);
      glassCase.position.set(fx, floorY + 1.31, fz - 0.06);
      // Warm food trays inside display case
      const trayMesh = new THREE.Mesh(new THREE.BoxGeometry(eachW * 0.56, 0.08, 0.48), shared.stainlessMat);
      trayMesh.position.set(fx, floorY + 1.14, fz - 0.06);

      // Zero-Clip Digital Menu Board (exact dynamic aspect match via fitCanvasAspect!)
      const menuW = eachW - 0.3;
      const menuH = 1.5;
      const menuTex = createFastFoodMenuTex(THREE, tenant, menuW, menuH, tracker);
      const menuMat = new THREE.MeshStandardMaterial({
        map: menuTex,
        color: menuTex ? '#ffffff' : tenant.brandHeader,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: menuTex || null,
        emissiveIntensity: 0.75,
        roughness: 0.22,
      });
      shared.matsToDispose.push(menuMat);

      const menuBezel = new THREE.Mesh(new THREE.BoxGeometry(menuW + 0.12, menuH + 0.12, 0.08), shared.darkSteelMat);
      menuBezel.position.set(fx, 2.94, halfD - wallT - 0.08);
      const menuBoard = new THREE.Mesh(new THREE.PlaneGeometry(menuW, menuH), menuMat);
      menuBoard.position.set(fx, 2.94, halfD - wallT - 0.14);
      menuBoard.rotation.y = Math.PI;
      g.add(fBase, fKick, fTop, hood, glassCase, trayMesh, menuBezel, menuBoard);

      foodCounterAnchors.push({ tenant, fx, fz, targetMesh: fBase });

      addLocalCollider(
        THREE,
        colliders,
        stationWorldMatrix,
        storeCenterX + fx - eachW * 0.5,
        storeCenterX + fx + eachW * 0.5,
        fz - 0.52,
        halfD - 0.1,
        { stationId: profile.id, kind: 'food_counter' }
      );
    });

    // Detailed Dining Booths overlooking front windows (tabletops, steel pedestals, seats + backrests!)
    const boothX = halfW - 1.95;
    addInstancedBatch(
      THREE,
      g,
      shared.unitBoxGeo,
      shared.woodTimberMat,
      [halfD - 4.4, halfD - 2.3].map((bz) => ({ x: boothX, y: floorY + 0.74, z: bz, sx: 1.12, sy: 0.07, sz: 0.8 }))
    );
    addInstancedBatch(
      THREE,
      g,
      shared.unitBoxGeo,
      shared.darkSteelMat,
      [halfD - 4.4, halfD - 2.3].map((bz) => ({ x: boothX, y: floorY + 0.36, z: bz, sx: 0.14, sy: 0.72, sz: 0.14 }))
    );
    addInstancedBatch(THREE, g, shared.unitBoxGeo, trimMat, [
      { x: boothX, y: floorY + 0.24, z: halfD - 5.06, sx: 1.12, sy: 0.46, sz: 0.44 },
      { x: boothX, y: floorY + 0.62, z: halfD - 5.24, sx: 1.12, sy: 0.54, sz: 0.12 },
      { x: boothX, y: floorY + 0.24, z: halfD - 3.74, sx: 1.12, sy: 0.46, sz: 0.44 },
      { x: boothX, y: floorY + 0.62, z: halfD - 3.56, sx: 1.12, sy: 0.54, sz: 0.12 },
      { x: boothX, y: floorY + 0.24, z: halfD - 2.96, sx: 1.12, sy: 0.46, sz: 0.44 },
      { x: boothX, y: floorY + 0.62, z: halfD - 3.14, sx: 1.12, sy: 0.54, sz: 0.12 },
      { x: boothX, y: floorY + 0.24, z: halfD - 1.64, sx: 1.12, sy: 0.46, sz: 0.44 },
      { x: boothX, y: floorY + 0.62, z: halfD - 1.46, sx: 1.12, sy: 0.54, sz: 0.12 },
    ]);
  }

  stationGroup.add(g);

  // 5. SOLID WALL & COUNTER COLLIDERS (WITH WIDE OPEN 3.0m SLIDING DOORWAY!)
  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX - halfW, storeCenterX - halfW + wallT + coolerDepth, -halfD, halfD, {
    stationId: profile.id,
    kind: 'back_wall',
  });
  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX - halfW, storeCenterX + halfW, -halfD, -halfD + wallT, {
    stationId: profile.id,
    kind: 'side_wall',
  });
  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX - halfW, storeCenterX + halfW, halfD - wallT, halfD, {
    stationId: profile.id,
    kind: 'side_wall',
  });

  // Rock-solid front storefront glass window colliders leaving ONLY the 3.0m sliding doorway cleanly open!
  const doorClearHalf = doorOpenSpan * 0.5 + 0.02;
  addLocalCollider(
    THREE,
    colliders,
    stationWorldMatrix,
    storeCenterX + halfW - 0.58,
    storeCenterX + halfW + 0.16,
    -halfD,
    -doorClearHalf,
    { stationId: profile.id, kind: 'front_wall_north' }
  );
  addLocalCollider(
    THREE,
    colliders,
    stationWorldMatrix,
    storeCenterX + halfW - 0.58,
    storeCenterX + halfW + 0.16,
    doorClearHalf,
    halfD,
    { stationId: profile.id, kind: 'front_wall_south' }
  );
  addLocalCollider(
    THREE,
    colliders,
    stationWorldMatrix,
    storeCenterX + halfW + 0.05,
    storeCenterX + halfW + 1.12,
    -halfD * 0.55 - 2.45,
    -halfD * 0.55 + 2.38,
    { stationId: profile.id, kind: 'outdoor_ice_propane' }
  );

  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX + checkX - 2.5, storeCenterX + checkX + 2.5, -halfD + 0.3, checkZ + 0.6, {
    stationId: profile.id,
    kind: 'checkout',
  });
  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX + bevX - bevW * 0.5, storeCenterX + bevX + bevW * 0.5, bevZ - bevD * 0.5, bevZ + bevD * 0.5, {
    stationId: profile.id,
    kind: 'coffee_island',
  });

  // 6. REGISTER AUTOMATIC SLIDING DOOR ANIMATOR & WORLD INTERACTABLES
  const doorWorldPos = new THREE.Vector3(storeCenterX + halfW - wallT * 0.5, 0, 0).applyMatrix4(stationWorldMatrix);
  slidingDoors.push({
    stationId: profile.id,
    worldPos: doorWorldPos,
    slidingMesh: sliding.slidingMesh,
    closedLeftZ: sliding.closedLeftZ,
    closedRightZ: sliding.closedRightZ,
    slideTravel: sliding.slideTravel,
    sensorLedMat: sliding.sensorLedMat,
    openAmount: 0,
  });

  function registerInteractable(idSuffix, kind, label, prompt, localX, localY, localZ, radius, action, targetMesh) {
    const wp = new THREE.Vector3(storeCenterX + localX, localY, localZ).applyMatrix4(stationWorldMatrix);
    const item = {
      id: `${profile.id}_${idSuffix}`,
      stationId: profile.id,
      kind,
      label,
      prompt,
      x: Math.round(wp.x * 100) / 100,
      y: Math.round(wp.y * 100) / 100,
      z: Math.round(wp.z * 100) / 100,
      radius,
      action,
    };
    interactables.push(item);
    if (targetMesh) {
      targetMesh.userData.interactableId = item.id;
      targetMesh.userData.interactable = item;
      interactiveMeshes.push(targetMesh);
    }
    return item;
  }

  if (profile.brand === 'loves') {
    registerInteractable(
      'loves_app',
      'loves_app',
      `Activate Love's App (-10¢/gal → $${profile.netAppPrice.toFixed(3)} net!)`,
      `📱 Activate Love's App (-10¢/gal → $${profile.netAppPrice.toFixed(3)} net!)`,
      checkX + 1.8,
      1.3,
      checkZ + 0.85,
      3.5,
      'activate_loves_app',
      scannerGlow
    );
    registerInteractable(
      'coffee',
      'coffee',
      'Grab Desert Road Coffee',
      '☕ Grab Desert Road Coffee',
      bevX,
      1.35,
      bevZ + 0.95,
      3.4,
      'grab_coffee',
      fountainBody
    );
    registerInteractable(
      'cooler',
      'cooler',
      'Grab Cold Drink for US-60',
      '🥤 Grab Cold Drink for US-60',
      coolerX + 1.1,
      1.4,
      coolerZ,
      4.0,
      'grab_drink',
      coolerFace
    );
  } else {
    registerInteractable(
      'coffee',
      'coffee',
      'Pilot Coffee Bar (Remember: Skip E15 Pumps!)',
      "☕ Grab Coffee — Fuel Pure Reg 87 at Love's #286 Across Exit 17!",
      bevX,
      1.35,
      bevZ + 0.95,
      3.4,
      'grab_coffee',
      fountainBody
    );
    registerInteractable(
      'cooler',
      'cooler',
      'Pilot Cooler Wall',
      '🥤 Grab Cold Drink',
      coolerX + 1.1,
      1.4,
      coolerZ,
      3.8,
      'grab_drink',
      coolerFace
    );
  }

  foodCounterAnchors.forEach((fc, idx) => {
    registerInteractable(
      idx === 0 ? 'food' : `food_${fc.tenant.id}`,
      'food_counter',
      `Check ${fc.tenant.name}`,
      `🍔 ${fc.tenant.prompt}`,
      fc.fx,
      1.35,
      fc.fz - 0.85,
      3.6,
      'check_food_counter',
      fc.targetMesh
    );
  });

  return {
    doorWorldPos,
    walkSpawnLocal: new THREE.Vector3(storeCenterX + halfW + 4.4, 0, 0),
    walkInsideLocal: new THREE.Vector3(storeCenterX + halfW - 2.6, 0, 0),
  };
}

// -----------------------------------------------------------------------------
// 8. PHOTOREALISTIC COSTCO WAREHOUSE + OUTDOOR FOOD COURT + SOLAR CARPORTS
// -----------------------------------------------------------------------------
function buildCostcoWarehouseBuilding(THREE, profile, storeCenterX, stationGroup, stationWorldMatrix, ctx) {
  const { shared, pbr, tracker, colliders, interactables, interactiveMeshes, emissiveMats } = ctx;
  const g = new THREE.Group();
  g.position.set(storeCenterX, 0, 0);

  const W = profile.storeW;
  const D = profile.storeD;
  const H = profile.storeH;
  const halfW = W * 0.5;
  const halfD = D * 0.5;
  const isPalmDesert = profile.id === 'palmdesert';

  // Real Sobel Normal/Roughness/AO PBR Materials for Warehouse Walls & Base Plinth!
  const wallMat = isPalmDesert
    ? pbr.createTiledVariant('stuccoDesert', 6, 2, { color: profile.wallColor, roughness: 0.86 })
    : pbr.createTiledVariant('concreteGarage', 6, 2, { color: profile.wallColor, roughness: 0.82 });
  const wainscotMat = isPalmDesert
    ? pbr.createTiledVariant('concreteCurb', 8, 1, { color: '#d6c4aa', roughness: 0.88 })
    : pbr.createTiledVariant('concreteCurb', 8, 1, { color: '#c4c1b9', roughness: 0.86 });
  const trimRedMat = new THREE.MeshStandardMaterial({ color: profile.trimColor, roughness: 0.36, metalness: 0.14 });
  const trimBlueMat = new THREE.MeshStandardMaterial({ color: profile.accentColor, roughness: 0.36, metalness: 0.16 });
  const vestLedMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: new THREE.Color('#fff7e6'),
    emissiveIntensity: 1.55,
    roughness: 0.18,
  });
  shared.matsToDispose.push(trimRedMat, trimBlueMat, vestLedMat);

  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), wallMat);
  mainBody.position.set(0, H * 0.5, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  mainBody.userData.majorShadowCaster = true;
  g.add(mainBody);

  // Deep 3D Architectural Relief: Split-Face / Precast Concrete Wainscot Band + Vertical Tilt-Up Pilasters + Horizontal Reveal Ribbing!
  const pilasterTs = [];
  const basePlinthTs = [
    { x: 0, y: 1.15, z: 0, sx: W + 0.18, sy: 2.3, sz: D + 0.18 },
  ];
  for (let pz = -halfD + 1.2; pz <= halfD - 1.2; pz += 4.7) {
    pilasterTs.push({ x: halfW + 0.12, y: H * 0.5, z: pz, sx: 0.32, sy: H + 0.12, sz: 0.68 });
    pilasterTs.push({ x: -halfW - 0.12, y: H * 0.5, z: pz, sx: 0.32, sy: H + 0.12, sz: 0.68 });
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, wainscotMat, basePlinthTs, false, true);
  const pilasterBatch = addInstancedBatch(THREE, g, shared.unitBoxGeo, wallMat, pilasterTs, true, true);
  if (pilasterBatch) pilasterBatch.userData.majorShadowCaster = true;

  // Horizontal reveal molding & dark coping cap along roof parapet + Rooftop HVAC Units
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, [
    { x: 0, y: 2.34, z: 0, sx: W + 0.28, sy: 0.14, sz: D + 0.28 },
    { x: 0, y: H + 0.36, z: 0, sx: W + 0.54, sy: 0.12, sz: D + 0.54 },
  ]);
  addRooftopHVACUnits(
    THREE,
    g,
    H + 0.12,
    [
      { x: -1.5, z: -12.0, sx: 3.2, sy: 1.5, sz: 2.4 },
      { x: -1.5, z: 0.0, sx: 3.4, sy: 1.6, sz: 2.6 },
      { x: -1.5, z: 12.0, sx: 3.2, sy: 1.5, sz: 2.4 },
    ],
    shared
  );

  // Recessed Dark Entry Foyer Vestibule Alcove (breaks up flat front face with real depth!)
  const foyerRecess = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 3.45, 7.6),
    new THREE.MeshStandardMaterial({ color: '#171d26', roughness: 0.72 })
  );
  foyerRecess.position.set(halfW + 0.06, 1.78, -9.8);
  shared.matsToDispose.push(foyerRecess.material);
  const foyerGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.25, 7.2), shared.clearcoatGlassMat);
  foyerGlass.position.set(halfW + 0.18, 1.72, -9.8);
  const foyerHeader = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 7.8), shared.darkSteelMat);
  foyerHeader.position.set(halfW + 0.14, 3.55, -9.8);
  g.add(foyerRecess, foyerGlass, foyerHeader);

  const vestW = 4.6;
  const vestD = 14.4;
  const vestH = 4.15;

  const redTrims = [
    { x: 0, y: H - 0.65, z: 0, sx: W + 0.34, sy: 0.62, sz: D + 0.34 },
    { x: halfW + vestW * 0.5, y: vestH, z: 0, sx: vestW, sy: 0.52, sz: vestD },
  ];
  if (isPalmDesert) {
    redTrims.push({ x: 0, y: H + 0.17, z: 0, sx: W + 0.44, sy: 0.34, sz: D + 0.44 });
  } else {
    const coping = new THREE.Mesh(new THREE.BoxGeometry(W + 0.44, 0.34, D + 0.44), trimBlueMat);
    coping.position.set(0, H + 0.17, 0);
    g.add(coping);
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, trimRedMat, redTrims, true);

  // Recessed LED soffit pods under Costco vestibule canopy
  const vestLedTs = [];
  for (let vz = -vestD * 0.36; vz <= vestD * 0.36; vz += 3.4) {
    vestLedTs.push({ x: halfW + vestW * 0.52, y: vestH - 0.28, z: vz, sx: 0.72, sy: 0.04, sz: 0.72 });
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, vestLedMat, vestLedTs);

  // Giant Zero-Clip COSTCO WHOLESALE Facade Sign (16.0 x 4.0 exact 4:1 inside 3D aluminum cabinet!)
  const mainSignW = 16.0;
  const mainSignH = 4.0;
  const signTex = createCostcoWarehouseSignTex(THREE, profile.vestibuleSign, tracker);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    color: signTex ? '#ffffff' : '#f8f7f3',
    roughness: 0.28,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: signTex || null,
    emissiveIntensity: 0.28,
  });
  shared.matsToDispose.push(signMat);

  const signCab = new THREE.Mesh(new THREE.BoxGeometry(0.24, mainSignH + 0.22, mainSignW + 0.22), shared.darkSteelMat);
  signCab.position.set(halfW + 0.16, H - 3.0, 0);
  const mainSign = new THREE.Mesh(new THREE.PlaneGeometry(mainSignW, mainSignH), signMat);
  mainSign.position.set(halfW + 0.31, H - 3.0, 0);
  mainSign.rotation.y = Math.PI * 0.5;
  g.add(signCab, mainSign);

  // Structural Vestibule Columns w/ Concrete Plinths & Steel Knee Braces + Sidewalk
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.canopyColMat,
    [-vestD * 0.45, vestD * 0.45].map((vz) => ({ x: halfW + vestW - 0.38, y: vestH * 0.5, z: vz, sx: 0.44, sy: vestH, sz: 0.44 })),
    true
  );
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.islandConcreteMat,
    [-vestD * 0.45, vestD * 0.45].map((vz) => ({ x: halfW + vestW - 0.38, y: 0.48, z: vz, sx: 0.66, sy: 0.96, sz: 0.66 })),
    true
  );

  const vestFloor = new THREE.Mesh(new THREE.BoxGeometry(vestW + 2.0, 0.08, D - 2.0), shared.sidewalkMat);
  vestFloor.position.set(halfW + (vestW + 1.8) * 0.5, 0.04, 0);
  vestFloor.receiveShadow = true;
  g.add(vestFloor);

  // TWO Separate Zero-Clip Aspect-Matched Costco $1.50 Food Court Signs!
  // (1) Main Patio Backlit Menu Cabinet (6.6m x 2.2m = exact 3:1 matching 1536x512!)
  const fcPanelTex = createFittedSignTex(
    THREE,
    {
      width: 1536,
      height: 512,
      bgColor: '#f8fafc',
      bgColor2: '#eef2f6',
      accentColor: '#005daa',
      bezelColor: '#1e293b',
      textColor: '#e31837',
      subtitleColor: '#005daa',
      badge: { text: '$1.50 HOT DOG & 20 OZ SODA', bg: '#e31837', color: '#ffffff' },
      title: 'COSTCO FOOD COURT',
      subtitle: 'PIZZA SLICE $1.99 · CHICKEN BAKE $3.99',
      footer: 'RESTROOMS INSIDE · MEMBERS ONLY',
      footerBg: '#005daa',
    },
    tracker
  );
  const fcPanelMat = new THREE.MeshStandardMaterial({
    map: fcPanelTex,
    color: fcPanelTex ? '#ffffff' : '#f8fafc',
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: fcPanelTex || null,
    emissiveIntensity: 0.38,
    roughness: 0.25,
  });
  // (2) Exterior Awning Fascia Banner (9.6m x 1.2m = exact 8:1 matching 2048x256!)
  const fcAwningTex = createFittedSignTex(
    THREE,
    {
      width: 2048,
      height: 256,
      bgColor: '#f8fafc',
      bgColor2: '#eaeef4',
      accentColor: '#005daa',
      bezelColor: '#1e293b',
      textColor: '#e31837',
      subtitleColor: '#005daa',
      title: 'COSTCO FOOD COURT · $1.50 HOT DOG & SODA',
      subtitle: 'PIZZA SLICE $1.99 · RESTROOMS INSIDE · MEMBERS',
    },
    tracker
  );
  const fcAwningMat = new THREE.MeshStandardMaterial({
    map: fcAwningTex,
    color: fcAwningTex ? '#ffffff' : '#f8fafc',
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: fcAwningTex || null,
    emissiveIntensity: 0.38,
    roughness: 0.25,
  });
  shared.matsToDispose.push(fcPanelMat, fcAwningMat);

  const fcCab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.34, 6.76), shared.darkSteelMat);
  fcCab.position.set(halfW + 0.14, 1.65, 0);
  const fcPanel = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 2.2), fcPanelMat);
  fcPanel.position.set(halfW + 0.25, 1.65, 0);
  fcPanel.rotation.y = Math.PI * 0.5;

  const fcAwningCab = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.28, 9.74), shared.darkSteelMat);
  fcAwningCab.position.set(halfW + vestW + 0.08, vestH + 0.1, 0);
  const fcAwningSign = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.2), fcAwningMat);
  fcAwningSign.position.set(halfW + vestW + 0.18, vestH + 0.1, 0);
  fcAwningSign.rotation.y = Math.PI * 0.5;
  g.add(fcCab, fcPanel, fcAwningCab, fcAwningSign);

  // Outdoor Food Court Patio Tables + Umbrellas + Seating Stools
  const patioZs = [4.0, 6.6, 9.2];
  addInstancedBatch(
    THREE,
    g,
    shared.tableTopGeo,
    shared.whitePlasticMat,
    patioZs.map((tz) => ({ x: halfW + 2.9, y: 0.8, z: tz })),
    true
  );
  addInstancedBatch(
    THREE,
    g,
    shared.tablePoleGeo,
    shared.darkSteelMat,
    patioZs.map((tz) => ({ x: halfW + 2.9, y: 1.25, z: tz, sy: 3.1 }))
  );
  addInstancedBatch(
    THREE,
    g,
    shared.umbrellaGeo,
    trimRedMat,
    patioZs.map((tz) => ({ x: halfW + 2.9, y: 2.52, z: tz })),
    true
  );

  // Domed Protective Bollards along Costco sidewalk perimeter
  addDomedBollards(
    THREE,
    g,
    [-16.5, -13.0, -7.2, 7.2, 13.0, 16.5].map((bz) => ({ x: halfW + vestW + 1.55, z: bz, baseY: 0.06 })),
    shared.yellowBollardMat,
    shared
  );

  // Instanced Red Shopping Cart Corral
  const corralZ = -halfD * 0.62;
  const corralX = halfW + 2.75;
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, [
    { x: corralX, y: 0.46, z: corralZ - 1.15, sx: 3.4, sy: 0.92, sz: 0.08 },
    { x: corralX, y: 0.46, z: corralZ + 1.15, sx: 3.4, sy: 0.92, sz: 0.08 },
    { x: corralX - 0.9, y: 0.52, z: corralZ, sx: 0.95, sy: 0.72, sz: 0.62 },
    { x: corralX - 0.32, y: 0.52, z: corralZ, sx: 0.95, sy: 0.72, sz: 0.62 },
    { x: corralX + 0.26, y: 0.52, z: corralZ, sx: 0.95, sy: 0.72, sz: 0.62 },
    { x: corralX + 0.84, y: 0.52, z: corralZ, sx: 0.95, sy: 0.72, sz: 0.62 },
  ]);
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    trimRedMat,
    [0, 1, 2, 3].map((c) => ({ x: corralX - 1.35 + c * 0.58, y: 0.94, z: corralZ, sx: 0.08, sy: 0.08, sz: 0.64 }))
  );

  if (profile.hasPalms) {
    addInstancedDesertPalms(
      THREE,
      g,
      [
        { x: halfW + 5.6, z: -halfD * 0.46 },
        { x: halfW + 5.6, z: halfD * 0.46 },
      ],
      9.4,
      shared
    );
  }
  if (profile.hasSolarCarports) {
    const carport = buildSolarCarport(THREE, 8.2, 14.5, shared, tracker);
    carport.position.set(14.5, 0, 26.8);
    g.add(carport);
  }

  stationGroup.add(g);

  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX - halfW, storeCenterX + halfW, -halfD, halfD, {
    stationId: profile.id,
    kind: 'warehouse',
  });

  const wp = new THREE.Vector3(storeCenterX + halfW + 2.4, 1.4, 0).applyMatrix4(stationWorldMatrix);
  const vestItem = {
    id: `${profile.id}_vestibule`,
    stationId: profile.id,
    kind: 'warehouse_vestibule',
    label: isPalmDesert ? 'Costco Palm Desert Restrooms & $1.50 Food Court' : 'Costco Burbank $1.50 Food Court & Warehouse',
    prompt: isPalmDesert ? '🌭 Visit Costco #441 Restrooms & $1.50 Food Court' : '🏪 Check Costco #677 Burbank Food Court & Warehouse',
    x: Math.round(wp.x * 100) / 100,
    y: Math.round(wp.y * 100) / 100,
    z: Math.round(wp.z * 100) / 100,
    radius: 4.2,
    action: 'warehouse_break',
  };
  interactables.push(vestItem);
  fcPanel.userData.interactableId = vestItem.id;
  fcPanel.userData.interactable = vestItem;
  interactiveMeshes.push(fcPanel);

  return {
    walkSpawnLocal: new THREE.Vector3(storeCenterX + halfW + 5.4, 0, 0),
    walkInsideLocal: new THREE.Vector3(storeCenterX + halfW + 2.4, 0, 0),
  };
}

// -----------------------------------------------------------------------------
// 9. COMPLETE SINGLE STATION ASSEMBLER (Mounted 100% Flush on 64m x 74m Pad!)
// -----------------------------------------------------------------------------
function createLivePumpRig(THREE, profile, nozzleMat, shared, tracker) {
  const rigGroup = new THREE.Group();
  rigGroup.name = `LivePumpRig_${profile.id}`;
  rigGroup.visible = false;

  const dyn = createDynamicPumpTexture(THREE, profile, 1, tracker);
  if (dyn.tex) {
    dyn.tex.userData = { ...(dyn.tex.userData || {}), isDynamic: true };
  }
  const faceMat = new THREE.MeshStandardMaterial({
    map: dyn.tex,
    color: dyn.tex ? '#ffffff' : '#1e293b',
    roughness: 0.24,
    metalness: 0.08,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: dyn.tex || null,
    emissiveIntensity: dyn.tex ? 0.42 : 0,
  });
  shared.matsToDispose.push(faceMat);

  // Merge both live LCD faces (+0.416 and -0.416, 4mm proud of idle ±0.412 to guarantee ZERO z-fighting!) into 1 Mesh
  const mR = new THREE.Matrix4().makeRotationY(Math.PI * 0.5).setPosition(0.416, 1.42, 0);
  const mL = new THREE.Matrix4().makeRotationY(-Math.PI * 0.5).setPosition(-0.416, 1.42, 0);
  const gR = prepareGeometryForMerge(THREE, shared.pumpFaceGeo, mR);
  const gL = prepareGeometryForMerge(THREE, shared.pumpFaceGeo, mL);
  const liveFacesGeo = harmonizeAndMergeGeometries(THREE, [gR, gL], false);
  gR?.dispose?.();
  gL?.dispose?.();
  shared.geosToDispose.push(liveFacesGeo);

  const liveFacesMesh = new THREE.Mesh(liveFacesGeo, faceMat);
  liveFacesMesh.name = `LivePumpFaces_${profile.id}`;
  liveFacesMesh.castShadow = false;
  liveFacesMesh.receiveShadow = false;

  // Merge handle + brand accent band + stainless spout into 1 single vertex-colored nozzle Mesh
  const mHandle = new THREE.Matrix4();
  const mBand = new THREE.Matrix4().makeTranslation(0, 0.02, -0.01);
  const mSpout = new THREE.Matrix4().makeRotationX(Math.PI * 0.35).setPosition(0, 0.14, 0.08);
  const gHandle = prepareGeometryForMerge(THREE, shared.nozzleGeo, mHandle, {
    bakeColor: new THREE.Color('#18181b'),
  });
  const gBand = prepareGeometryForMerge(THREE, shared.nozzleAccentGeo, mBand, {
    bakeColor: (nozzleMat?.color || new THREE.Color('#eab308')).clone(),
  });
  const gSpout = prepareGeometryForMerge(THREE, shared.nozzleSpoutGeo, mSpout, {
    bakeColor: new THREE.Color('#dde3ea'),
  });
  const mergedNozzleGeo = harmonizeAndMergeGeometries(THREE, [gHandle, gBand, gSpout], false);
  gHandle?.dispose?.();
  gBand?.dispose?.();
  gSpout?.dispose?.();
  shared.geosToDispose.push(mergedNozzleGeo);

  const activeNozzle = new THREE.Mesh(mergedNozzleGeo, shared.liveNozzleMat);
  activeNozzle.name = `LiveNozzle_${profile.id}`;
  const holsterLocalPos = new THREE.Vector3(0, 1.36, 0.63);
  const hoseAnchorLocal = new THREE.Vector3(0, 2.5, 0.2);
  activeNozzle.position.copy(holsterLocalPos);
  activeNozzle.rotation.set(0.32, 0, 0);

  const dynamicHoseGeo = createDynamicHoseGeometry(THREE);
  shared.geosToDispose.push(dynamicHoseGeo);
  const dynamicHoseMesh = new THREE.Mesh(dynamicHoseGeo, shared.blackRubberMat);
  dynamicHoseMesh.name = `LiveHose_${profile.id}`;
  dynamicHoseMesh.frustumCulled = false;
  updateDynamicHoseGeometry(
    THREE,
    dynamicHoseGeo,
    hoseAnchorLocal,
    new THREE.Vector3(0, 1.94, 0.8),
    new THREE.Vector3(0, 0.96, 0.86),
    holsterLocalPos,
    0.024
  );

  rigGroup.add(liveFacesMesh, activeNozzle, dynamicHoseMesh);

  return {
    group: rigGroup,
    liveFacesMesh,
    faceMat,
    dynamicPump: dyn,
    activeNozzle,
    dynamicHoseGeo,
    dynamicHoseMesh,
    holsterLocalPos,
    hoseAnchorLocal,
    targetNozzleLocal: new THREE.Vector3(2.05, 1.08, 0.12),
    activePumpBay: null,
    hoseProgress: 0,
    hoseTarget: 0,
    pumping: false,
    externalDriven: false,
    done: false,
    doneDisplayTimer: 0,
    clunkTimer: 0,
    e15FlashTimer: 0,
    gallons: 0,
    dollars: 0,
    unitPrice: profile.priceNum,
    targetGallons: profile.id === 'quartzsite' ? 32.0 : 11.0,
    appActive: false,
    lastRedrawTime: 0,
  };
}

function buildCompleteStation(THREE, pad, ctx) {
  const profile = resolveStationProfile(pad);
  const stationKey = pad.id || profile.id;
  const {
    shared,
    tracker,
    colliders,
    pitStopZones,
    interactables,
    interactiveMeshes,
    sharedGeoSet,
  } = ctx;

  const stationGroup = new THREE.Group();
  stationGroup.name = `WalkableStation_${profile.id}`;
  stationGroup.userData.stationId = stationKey;

  const px = Number.isFinite(pad.x) ? pad.x : 0;
  const py = Number.isFinite(pad.y) ? pad.y : 0;
  const pz = Number.isFinite(pad.z) ? pad.z : 0;
  const heading = Number.isFinite(pad.heading) ? pad.heading : Math.PI * 0.5;

  stationGroup.position.set(px, py, pz);
  stationGroup.rotation.y = heading;

  const canopyX = 14.0;
  const storeX = profile.brand === 'costco' ? -20.0 : -15.0;

  // Per-station registries so hidden (> 360m) stations skip ALL animations & light work cleanly!
  const excludeSet = new Set();
  const stationRectLights = [];
  const stationPointLights = [];
  const stationSlidingDoors = [];
  const stationSteamWisps = [];
  const stationEmissiveMats = [];
  const stationStallLights = [];
  const checkoutScreenTransforms = [];
  const stationInteractiveMeshes = [];

  const stationCtx = {
    ...ctx,
    excludeSet,
    rectLights: stationRectLights,
    pointLights: stationPointLights,
    slidingDoors: stationSlidingDoors,
    steamWisps: stationSteamWisps,
    emissiveMats: stationEmissiveMats,
    checkoutScreenTransforms,
    interactiveMeshes: stationInteractiveMeshes,
  };

  // Commercial Concrete Fuel Apron Pad under Canopy (raised +0.014m cleanly above y=0.00 pad!)
  const apronSlab = new THREE.Mesh(
    new THREE.PlaneGeometry(profile.canopyW + 3.2, profile.canopyD + 4.4),
    shared.apronAsphaltMat
  );
  apronSlab.rotation.x = -Math.PI * 0.5;
  apronSlab.position.set(canopyX, 0.014, 0);
  apronSlab.receiveShadow = true;
  stationGroup.add(apronSlab);

  // Batched Crosswalk Stripes, Yellow Safety Lane Borders & One-Way Lane Arrows!
  const crossStartX = storeX + profile.storeW * 0.5 + 3.8;
  const paintTs = [];
  for (let s = 0; s < 5; s++) {
    paintTs.push({ x: crossStartX + 2.0, y: 0.026, z: -1.2 + s * 0.6, rx: -Math.PI * 0.5, sx: 3.6, sy: 0.34, sz: 1 });
  }
  for (const laneX of [13.6, 22.0]) {
    for (const az of [-15.5, 15.5]) {
      paintTs.push({ x: laneX, y: 0.026, z: az, rx: -Math.PI * 0.5, sx: 0.32, sy: 2.2, sz: 1 });
    }
  }
  addInstancedBatch(THREE, stationGroup, shared.unitPlaneGeo, shared.whitePaintMat, paintTs);

  // Crisp Painted Yellow Forecourt Safety Striping along outer canopy lanes (zero collision!)
  const yellowPaintTs = [
    { x: canopyX - profile.canopyW * 0.5 - 0.6, y: 0.024, z: 0, rx: -Math.PI * 0.5, sx: 0.16, sy: profile.canopyD + 1.2, sz: 1 },
    { x: canopyX + profile.canopyW * 0.5 + 0.6, y: 0.024, z: 0, rx: -Math.PI * 0.5, sx: 0.16, sy: profile.canopyD + 1.2, sz: 1 },
  ];
  addInstancedBatch(THREE, stationGroup, shared.unitPlaneGeo, shared.yellowPaintMat, yellowPaintTs);

  stationGroup.updateMatrixWorld(true);
  const stationWorldMatrix = stationGroup.matrixWorld.clone();

  // --- A. ILLUMINATED MULTI-LANE FUEL CANOPY (Recessed LED Pods + Real LTC RectAreaLights!) ---
  const canW = profile.canopyW;
  const canD = profile.canopyD;
  const clearY = profile.canopyClearance;
  const lowerH = 0.36;
  const midH = 0.86;
  const topH = 0.28;

  const stripeMat = new THREE.MeshStandardMaterial({
    color: profile.fasciaStripe,
    roughness: 0.32,
    metalness: 0.16,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: profile.fasciaBg, roughness: 0.34, metalness: 0.14 });
  const topBandMat = new THREE.MeshStandardMaterial({ color: profile.fasciaTop, roughness: 0.34, metalness: 0.18 });
  const soffitDeckMat = new THREE.MeshStandardMaterial({ color: '#eceef2', roughness: 0.42, metalness: 0.18 });
  const canopyLedMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: new THREE.Color('#fff7e4'),
    emissiveIntensity: 1.15,
    roughness: 0.18,
  });
  shared.matsToDispose.push(stripeMat, fasciaMat, topBandMat, soffitDeckMat, canopyLedMat);

  // Multi-tiered architectural canopy fascia w/ metal coping lip & clean painted soffit
  const bandBot = new THREE.Mesh(new THREE.BoxGeometry(canW, lowerH, canD), stripeMat);
  bandBot.position.set(canopyX, clearY + lowerH * 0.5, 0);
  bandBot.castShadow = true;
  bandBot.userData.majorShadowCaster = true;
  const bandMid = new THREE.Mesh(new THREE.BoxGeometry(canW, midH, canD), fasciaMat);
  bandMid.position.set(canopyX, clearY + lowerH + midH * 0.5 + 0.008, 0);
  bandMid.castShadow = true;
  bandMid.userData.majorShadowCaster = true;
  const bandTop = new THREE.Mesh(new THREE.BoxGeometry(canW + 0.12, topH, canD + 0.12), topBandMat);
  bandTop.position.set(canopyX, clearY + lowerH + midH + topH * 0.5 + 0.016, 0);
  bandTop.userData.majorShadowCaster = true;
  const canopyCoping = new THREE.Mesh(new THREE.BoxGeometry(canW + 0.22, 0.09, canD + 0.22), shared.darkSteelMat);
  canopyCoping.position.set(canopyX, clearY + lowerH + midH + topH + 0.065, 0);
  const canopyCeil = new THREE.Mesh(new THREE.PlaneGeometry(canW - 0.6, canD - 0.6), soffitDeckMat);
  canopyCeil.rotation.x = Math.PI * 0.5;
  canopyCeil.position.set(canopyX, clearY - 0.03, 0);
  stationGroup.add(bandBot, bandMid, bandTop, canopyCoping, canopyCeil);

  // 2x6 Recessed Canopy LED Downlight Fixture Grid (bloom-ready emissive panels inside dark housings!)
  const ledBoxTs = [];
  const ledPanelTs = [];
  for (const lx of [canopyX - canW * 0.26, canopyX + canW * 0.26]) {
    for (let i = 0; i < 6; i++) {
      const lz = -canD * 0.4 + i * ((canD * 0.8) / 5);
      ledBoxTs.push({ x: lx, y: clearY - 0.055, z: lz, sx: 1.15, sy: 0.06, sz: 0.78 });
      ledPanelTs.push({ x: lx, y: clearY - 0.09, z: lz, sx: 0.96, sy: 0.03, sz: 0.62 });
    }
  }
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, ledBoxTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, canopyLedMat, ledPanelTs);

  // 2 Wide Real LTC RectAreaLight Canopy Downlights casting glowing light pools onto the apron & F-150 paint!
  if (typeof THREE.RectAreaLight === 'function') {
    for (const lz of [-canD * 0.23, canD * 0.23]) {
      const canopyRect = new THREE.RectAreaLight('#fff7e8', 2.0, canW * 0.72, canD * 0.36);
      canopyRect.position.set(canopyX, clearY - 0.14, lz);
      canopyRect.rotation.x = -Math.PI * 0.5; // shines straight down -Y!
      stationGroup.add(canopyRect);
      stationRectLights.push({ light: canopyRect, day: 1.45, night: 3.6 });
    }
  }

  // Aspect-Matched Zero-Clip Canopy Fascia Plaques (ZERO horizontal stretch!)
  const sideSignW = 9.6;
  const endSignW = 8.0;
  const signH = 1.2;
  const signY = clearY + lowerH + midH * 0.5;

  const sideFasciaTex = createCanopyFasciaTex(THREE, profile, sideSignW, signH, tracker);
  const endFasciaTex = createCanopyFasciaTex(THREE, profile, endSignW, signH, tracker);

  const sideFasciaMat = new THREE.MeshStandardMaterial({
    map: sideFasciaTex,
    color: sideFasciaTex ? '#ffffff' : profile.fasciaBg,
    roughness: 0.28,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: sideFasciaTex || null,
    emissiveIntensity: 0.36,
  });
  const endFasciaMat = new THREE.MeshStandardMaterial({
    map: endFasciaTex,
    color: endFasciaTex ? '#ffffff' : profile.fasciaBg,
    roughness: 0.28,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: endFasciaTex || null,
    emissiveIntensity: 0.36,
  });
  shared.matsToDispose.push(sideFasciaMat, endFasciaMat);

  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, [
    { x: canopyX + canW * 0.5 + 0.08, y: signY, z: 0, sx: 0.14, sy: signH + 0.08, sz: sideSignW + 0.14 },
    { x: canopyX - canW * 0.5 - 0.08, y: signY, z: 0, sx: 0.14, sy: signH + 0.08, sz: sideSignW + 0.14 },
    { x: canopyX, y: signY, z: -canD * 0.5 - 0.08, sx: endSignW + 0.14, sy: signH + 0.08, sz: 0.14 },
    { x: canopyX, y: signY, z: canD * 0.5 + 0.08, sx: endSignW + 0.14, sy: signH + 0.08, sz: 0.14 },
  ]);
  addInstancedBatch(THREE, stationGroup, shared.unitPlaneGeo, sideFasciaMat, [
    { x: canopyX + canW * 0.5 + 0.17, y: signY, z: 0, ry: Math.PI * 0.5, sx: sideSignW, sy: signH, sz: 1 },
    { x: canopyX - canW * 0.5 - 0.17, y: signY, z: 0, ry: -Math.PI * 0.5, sx: sideSignW, sy: signH, sz: 1 },
  ]);
  addInstancedBatch(THREE, stationGroup, shared.unitPlaneGeo, endFasciaMat, [
    { x: canopyX, y: signY, z: -canD * 0.5 - 0.17, ry: Math.PI, sx: endSignW, sy: signH, sz: 1 },
    { x: canopyX, y: signY, z: canD * 0.5 + 0.17, ry: 0, sx: endSignW, sy: signH, sz: 1 },
  ]);

  // --- B. ALL FUEL DISPENSERS INTERACTIVE + 1 SHARED REUSABLE livePumpRig PER STATION ---
  const islandLen = canD - 5.2;
  const islandW = 1.48;
  const islandH = 0.22;
  const isCostco = profile.brand === 'costco';
  const isE15 = !!profile.isE15Warning;
  const bollardMat = profile.brand === 'loves' ? shared.redBollardMat : shared.yellowBollardMat;
  const pumpUpperMat = isCostco ? shared.costcoPumpMat : isE15 ? shared.pilotPumpMat : shared.lovesPumpMat;
  const pumpHoodMat = isCostco ? shared.costcoBlueMat : isE15 ? shared.pilotRedMat : shared.lovesYellowMat;
  const nozzleMat = isE15 ? shared.e15BlueNozzleMat : isCostco ? shared.blackRubberMat : shared.yellowNozzleMat;

  // ZERO-CLIP WIDENED PUMP TOPPER (1.06m x 0.40m = 2.65:1 on 1024x384 high-res canvas, >=10% side margins!)
  const sharedTopperTex = createPumpScreenTexture(THREE, {
    mode: 'topper',
    meshWidth: 1.06,
    meshHeight: 0.4,
    brand: profile.brand,
    isE15Warning: isE15,
    title: isE15 ? '⚠ [E15] TRAP' : isCostco ? 'COSTCO GAS' : "LOVE'S REG 87",
    subtitle: isE15
      ? 'NOT REG 87 · SKIP!'
      : isCostco
        ? `$${profile.priceStr}${profile.priceFrac} · TOP TIER`
        : `-10¢ APP · $${profile.priceStr}${profile.priceFrac}`,
    paddingX: 0.1,
  });
  if (sharedTopperTex && tracker) tracker.push(sharedTopperTex);
  const sharedTopperMat = new THREE.MeshStandardMaterial({
    map: sharedTopperTex,
    color: sharedTopperTex ? '#ffffff' : '#005daa',
    roughness: 0.28,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: sharedTopperTex || null,
    emissiveIntensity: 0.36,
  });
  shared.matsToDispose.push(sharedTopperMat);

  const islandTs = [];
  const islandCurbTs = [];
  const colTs = [];
  const colPlinthTs = [];
  const sleeveTs = [];
  const colBandTs = [];
  const colPipeTs = [];
  const bollardPositions = [];
  const trashBodyTs = [];
  const trashHoodTs = [];
  const trashSlotTs = [];
  const squeegeeTs = [];
  const squeegeeHandleTs = [];

  // Detailed 3D Fuel Dispenser instanced batches (merged statically after build!)
  const pumpBaseTs = [];
  const pumpUpperTs = [];
  const pumpValanceTs = [];
  const pumpBezelTs = [];
  const pumpHoodTs = [];
  const pumpLedStripTs = [];
  const pumpCardBezelTs = [];
  const pumpNfcLedTs = [];
  const pumpBtnYellowTs = [];
  const pumpBtnRedTs = [];
  const pumpBtnBlueTs = [];
  const pumpMastTs = [];
  const holsterTs = [];
  const staticNozzleTs = [];
  const staticHosePosTs = [];
  const staticHoseNegTs = [];
  const idleFaceTransforms = [];
  const topperFrameTs = [];
  const topperFaceTs = [];
  const stallOpenTs = [];
  const stallOccTs = [];
  const stallStalkTs = [];

  // Registry of EVERY SINGLE fuel dispenser bay at this station!
  const pumps = [];
  let pumpCounter = 1;
  const islandXs = profile.islandXs || [9.0, 18.2];

  for (let iIdx = 0; iIdx < islandXs.length; iIdx++) {
    const ix = islandXs[iIdx];
    const sideSign = iIdx === 0 ? -1 : 1;

    islandTs.push({ x: ix, y: islandH * 0.5, z: 0, sx: islandW, sy: islandH, sz: islandLen });
    islandCurbTs.push(
      { x: ix + islandW * 0.5 + 0.01, y: islandH * 0.5, z: 0, sx: 0.04, sy: islandH - 0.02, sz: islandLen },
      { x: ix - islandW * 0.5 - 0.01, y: islandH * 0.5, z: 0, sx: 0.04, sy: islandH - 0.02, sz: islandLen }
    );
    for (const cz of [-islandLen * 0.34, islandLen * 0.34]) {
      colTs.push({ x: ix, y: clearY * 0.5, z: cz, sx: 0.62, sy: clearY, sz: 0.62 });
      colPlinthTs.push({ x: ix, y: islandH + 0.16, z: cz, sx: 0.84, sy: 0.32, sz: 0.84 });
      sleeveTs.push({ x: ix, y: islandH + 0.72, z: cz, sx: 0.74, sy: 1.05, sz: 0.74 });
      colBandTs.push({ x: ix, y: islandH + 1.12, z: cz, sx: 0.77, sy: 0.12, sz: 0.77 });
      colPipeTs.push({ x: ix + 0.34, y: clearY * 0.52, z: cz + 0.18, sx: 0.08, sy: clearY - 0.3, sz: 0.08 });
      addLocalCollider(THREE, colliders, stationWorldMatrix, ix - 0.42, ix + 0.42, cz - 0.42, cz + 0.42, {
        stationId: profile.id,
        kind: 'canopy_column',
      });
    }
    for (const bz of [-islandLen * 0.5 - 0.45, islandLen * 0.5 + 0.45]) {
      bollardPositions.push({ x: ix - 0.34, z: bz, baseY: 0 }, { x: ix + 0.34, z: bz, baseY: 0 });
      addLocalCollider(THREE, colliders, stationWorldMatrix, ix - 0.52, ix + 0.52, bz - 0.2, bz + 0.2, {
        stationId: profile.id,
        kind: 'island_bollards',
      });
    }

    // Commercial Windshield Squeegee / Paper Towel / Trash Valet Station
    trashBodyTs.push({ x: ix, y: islandH + 0.38, z: 0, sx: 0.54, sy: 0.76, sz: 0.54 });
    trashHoodTs.push({ x: ix, y: islandH + 0.88, z: 0, sx: 0.6, sy: 0.24, sz: 0.6 });
    trashSlotTs.push(
      { x: ix + 0.285, y: islandH + 0.79, z: 0, sx: 0.06, sy: 0.16, sz: 0.38 },
      { x: ix - 0.285, y: islandH + 0.79, z: 0, sx: 0.06, sy: 0.16, sz: 0.38 }
    );
    squeegeeTs.push({ x: ix, y: islandH + 0.44, z: 0.39, sx: 0.28, sy: 0.4, sz: 0.22 });
    squeegeeHandleTs.push({ x: ix, y: islandH + 0.8, z: 0.41, sx: 0.04, sy: 0.42, sz: 0.04, rx: 0.16 });
    addLocalCollider(THREE, colliders, stationWorldMatrix, ix - 0.36, ix + 0.36, -0.34, 0.52, {
      stationId: profile.id,
      kind: 'trash_valet',
    });

    const pumpZs = [-islandLen * 0.41, -islandLen * 0.14, islandLen * 0.14, islandLen * 0.41];
    for (let pi = 0; pi < pumpZs.length; pi++) {
      const pzLocal = pumpZs[pi];
      const pyBase = islandH;

      // Multi-part 3D Fuel Dispenser Silhouette (ALL 8 dispensers identical full detail!)
      pumpBaseTs.push({ x: ix, y: pyBase + 0.48, z: pzLocal });
      pumpUpperTs.push({ x: ix, y: pyBase + 1.48, z: pzLocal });
      pumpValanceTs.push(
        { x: ix, y: pyBase + 1.48, z: pzLocal - 0.53, sx: 0.82, sy: 1.38, sz: 0.1 },
        { x: ix, y: pyBase + 1.48, z: pzLocal + 0.53, sx: 0.82, sy: 1.38, sz: 0.1 }
      );
      pumpBezelTs.push(
        { x: ix + 0.37, y: pyBase + 1.42, z: pzLocal, sx: 0.07, sy: 1.38, sz: 0.94 },
        { x: ix - 0.37, y: pyBase + 1.42, z: pzLocal, sx: 0.07, sy: 1.38, sz: 0.94 }
      );
      pumpHoodTs.push({ x: ix, y: pyBase + 2.26, z: pzLocal });
      pumpLedStripTs.push(
        { x: ix + 0.41, y: pyBase + 2.1, z: pzLocal, sx: 0.05, sy: 0.04, sz: 0.88 },
        { x: ix - 0.41, y: pyBase + 2.1, z: pzLocal, sx: 0.05, sy: 0.04, sz: 0.88 }
      );
      for (const fSign of [-1, 1]) {
        const fx = ix + fSign * 0.418;
        pumpCardBezelTs.push({ x: fx, y: pyBase + 1.35, z: pzLocal - fSign * 0.21, sx: 0.035, sy: 0.16, sz: 0.2 });
        pumpNfcLedTs.push({ x: fx + fSign * 0.014, y: pyBase + 1.39, z: pzLocal - fSign * 0.21, sx: 0.02, sy: 0.024, sz: 0.11 });
        if (isE15) {
          pumpBtnBlueTs.push({ x: fx, y: pyBase + 1.07, z: pzLocal - fSign * 0.24, sx: 0.032, sy: 0.15, sz: 0.16 });
          pumpBtnYellowTs.push({ x: fx, y: pyBase + 1.07, z: pzLocal, sx: 0.032, sy: 0.15, sz: 0.16 });
          pumpBtnRedTs.push({ x: fx, y: pyBase + 1.07, z: pzLocal + fSign * 0.24, sx: 0.032, sy: 0.15, sz: 0.16 });
        } else {
          pumpBtnYellowTs.push({ x: fx, y: pyBase + 1.07, z: pzLocal - fSign * 0.22, sx: 0.032, sy: 0.15, sz: 0.18 });
          pumpBtnRedTs.push({ x: fx, y: pyBase + 1.07, z: pzLocal + fSign * 0.22, sx: 0.032, sy: 0.15, sz: 0.18 });
        }
      }

      pumpMastTs.push({ x: ix, y: pyBase + 2.6, z: pzLocal });
      holsterTs.push({ x: ix, y: pyBase + 1.38, z: pzLocal - 0.58 }, { x: ix, y: pyBase + 1.38, z: pzLocal + 0.58 });
      staticNozzleTs.push(
        { x: ix, y: pyBase + 1.36, z: pzLocal - 0.63, rx: -0.32 },
        { x: ix, y: pyBase + 1.36, z: pzLocal + 0.63, rx: 0.32 }
      );
      staticHoseNegTs.push({ x: ix, y: pyBase, z: pzLocal });
      staticHosePosTs.push({ x: ix, y: pyBase, z: pzLocal });

      // ALL 8 pumps render idle LCD faces on both +X and -X sides (livePumpRig overlays at ±0.416 when active!)
      idleFaceTransforms.push(
        { x: ix + 0.412, y: pyBase + 1.42, z: pzLocal, ry: Math.PI * 0.5 },
        { x: ix - 0.412, y: pyBase + 1.42, z: pzLocal, ry: -Math.PI * 0.5 }
      );

      // Widened 3D Aluminum Topper Frame + Front & Back Zero-Clip Sign Planes!
      topperFrameTs.push({ x: ix, y: pyBase + 2.68, z: pzLocal });
      topperFaceTs.push(
        { x: ix + 0.075, y: pyBase + 2.68, z: pzLocal, ry: Math.PI * 0.5, sx: 1.06, sy: 0.4, sz: 1 },
        { x: ix - 0.075, y: pyBase + 2.68, z: pzLocal, ry: -Math.PI * 0.5, sx: 1.06, sy: 0.4, sz: 1 }
      );

      // REGISTER EVERY SINGLE PUMP BAY AS AN INTERACTABLE (centered at pump bay lane so BOTH sides work!)
      const pumpId = `${profile.id}_pump_${pumpCounter}`;
      const pumpLocalPos = new THREE.Vector3(ix, pyBase, pzLocal);
      const pumpWorldVec = pumpLocalPos.clone().applyMatrix4(stationWorldMatrix);
      const nozzleWorldVec = new THREE.Vector3(ix, pyBase + 1.36, pzLocal + 0.63).applyMatrix4(stationWorldMatrix);
      const hoseWorldVec = new THREE.Vector3(ix, pyBase + 2.5, pzLocal + 0.2).applyMatrix4(stationWorldMatrix);
      const interactWorldVec = new THREE.Vector3(ix, 1.35, pzLocal).applyMatrix4(stationWorldMatrix);

      const promptText = isE15
        ? '⚠️ Inspect Pilot [E15] Pump (15% Ethanol — DO NOT USE in 2009 F-150!)'
        : isCostco
          ? `💳 Scan Gold Star Card & Pump Regular 87 · $${profile.priceStr}${profile.priceFrac}`
          : `⛽ Pump Regular 87 · $${profile.priceStr}${profile.priceFrac}${profile.netAppPrice ? ` ($${profile.netAppPrice.toFixed(3)} net!)` : ''}`;

      const nozzleAnchor = {
        x: Math.round(nozzleWorldVec.x * 1000) / 1000,
        y: Math.round(nozzleWorldVec.y * 1000) / 1000,
        z: Math.round(nozzleWorldVec.z * 1000) / 1000,
      };
      const hoseAnchor = {
        x: Math.round(hoseWorldVec.x * 1000) / 1000,
        y: Math.round(hoseWorldVec.y * 1000) / 1000,
        z: Math.round(hoseWorldVec.z * 1000) / 1000,
      };
      const pumpWorldPos = {
        x: Math.round(pumpWorldVec.x * 1000) / 1000,
        y: Math.round(pumpWorldVec.y * 1000) / 1000,
        z: Math.round(pumpWorldVec.z * 1000) / 1000,
      };

      const pumpInt = {
        id: pumpId,
        pumpId,
        pumpNum: pumpCounter,
        stationId: stationKey,
        stationName: profile.shortTitle,
        brand: profile.brand,
        kind: isE15 ? 'pump_e15_warning' : isCostco ? 'costco_pump' : 'fuel_pump',
        label: isE15
          ? `Pilot [E15] Pump #${pumpCounter} (SKIP!)`
          : `${profile.shortTitle} Pump #${pumpCounter} ($${profile.priceStr}${profile.priceFrac})`,
        prompt: promptText,
        action: isE15 ? 'warn_e15' : 'refuel_pump',
        radius: 4.5,
        regularPrice: profile.priceNum,
        lovesDiscountedPrice: profile.brand === 'loves' ? Number((profile.priceNum - 0.1).toFixed(3)) : null,
        isE15Trap: Boolean(isE15),
        nozzleAnchor,
        hoseAnchor,
        pumpWorldPos,
        x: Math.round(interactWorldVec.x * 100) / 100,
        y: Math.round(interactWorldVec.y * 100) / 100,
        z: Math.round(interactWorldVec.z * 100) / 100,
      };
      interactables.push(pumpInt);

      pumps.push({
        id: pumpId,
        pumpId,
        pumpNum: pumpCounter,
        stationId: stationKey,
        profileId: profile.id,
        padId: stationKey,
        profile,
        localPos: pumpLocalPos,
        worldPos: pumpWorldVec,
        sideSign,
        nozzleAnchor,
        hoseAnchor,
        pumpWorldPos,
        interactable: pumpInt,
      });

      if (profile.hasStallLights) {
        const isOpen = pumpCounter % 3 !== 0;
        const podX = ix - sideSign * 1.4;
        const pos = { x: podX, y: clearY - 0.24, z: pzLocal };
        if (isOpen) stallOpenTs.push(pos);
        else stallOccTs.push(pos);
        // Dark-steel top housing bezel + vertical mounting stalk + soffit flange flush into canopy ceiling (clearY - 0.03)
        stallStalkTs.push(
          { x: podX, y: clearY - 0.125, z: pzLocal, sx: 0.4, sy: 0.045, sz: 0.4 },
          { x: podX, y: clearY - 0.06, z: pzLocal, sx: 0.08, sy: 0.16, sz: 0.08 },
          { x: podX, y: clearY - 0.036, z: pzLocal, sx: 0.18, sy: 0.025, sz: 0.18 }
        );
      }

      // Tight individual per-pump collider (leaves ~4.2m wide walkable gaps straight to C-store doors!)
      addLocalCollider(THREE, colliders, stationWorldMatrix, ix - 0.56, ix + 0.56, pzLocal - 0.68, pzLocal + 0.68, {
        stationId: profile.id,
        kind: 'fuel_dispenser',
      });

      pumpCounter++;
    }
  }

  // Create 1 Shared Reusable livePumpRig for this station (snaps to ANY pump bay 1..8 on demand!)
  const livePumpRig = createLivePumpRig(THREE, profile, nozzleMat, shared, tracker);
  const defaultPump = pumps[2] || pumps[0];
  if (defaultPump) {
    livePumpRig.group.position.copy(defaultPump.localPos);
    livePumpRig.activePumpBay = defaultPump;
    livePumpRig.liveFacesMesh.userData.interactableId = defaultPump.pumpId;
    livePumpRig.liveFacesMesh.userData.interactable = defaultPump.interactable;
  }
  stationGroup.add(livePumpRig.group);
  excludeSet.add(livePumpRig.group);

  // Emit Ultra-Clean Batches for Fuel Canopy & Island Complex (merged statically right after station assembly!)
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.islandConcreteMat, islandTs, false, true);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.yellowBollardMat, islandCurbTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.canopyColMat, colTs, false, true);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.islandConcreteMat, colPlinthTs, false, true);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, stripeMat, sleeveTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.reflectiveBandMat, colBandTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, colPipeTs);
  addDomedBollards(THREE, stationGroup, bollardPositions, bollardMat, shared);

  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, trashBodyTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.stainlessMat, trashHoodTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.blackRubberMat, trashSlotTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.costcoBlueMat, squeegeeTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.stainlessMat, squeegeeHandleTs);

  addInstancedBatch(THREE, stationGroup, shared.pumpBaseGeo, shared.stainlessMat, pumpBaseTs, false, true);
  addInstancedBatch(THREE, stationGroup, shared.pumpUpperGeo, pumpUpperMat, pumpUpperTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, pumpValanceTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, pumpBezelTs);
  addInstancedBatch(THREE, stationGroup, shared.pumpHoodGeo, pumpHoodMat, pumpHoodTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, canopyLedMat, pumpLedStripTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, pumpCardBezelTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.nfcGreenMat, pumpNfcLedTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.btnYellowMat, pumpBtnYellowTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.btnRedMat, pumpBtnRedTs);
  if (pumpBtnBlueTs.length) {
    addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.e15BlueNozzleMat, pumpBtnBlueTs);
  }
  addInstancedBatch(THREE, stationGroup, shared.hoseMastGeo, shared.darkSteelMat, pumpMastTs);
  addInstancedBatch(THREE, stationGroup, shared.holsterGeo, shared.stainlessMat, holsterTs);
  addInstancedBatch(THREE, stationGroup, shared.nozzleGeo, nozzleMat, staticNozzleTs);
  addInstancedBatch(THREE, stationGroup, shared.hoseGeoNeg, shared.blackRubberMat, staticHoseNegTs);
  addInstancedBatch(THREE, stationGroup, shared.hoseGeoPos, shared.blackRubberMat, staticHosePosTs);
  addInstancedBatch(THREE, stationGroup, shared.topperFrameGeo, shared.darkSteelMat, topperFrameTs);
  addInstancedBatch(THREE, stationGroup, shared.unitPlaneGeo, sharedTopperMat, topperFaceTs);

  if (profile.hasStallLights) {
    const openMat = new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: new THREE.Color('#22c55e'),
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const occMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: new THREE.Color('#ef4444'),
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    shared.matsToDispose.push(openMat, occMat);
    const openBatch = addInstancedBatch(THREE, stationGroup, shared.stallPodGeo, openMat, stallOpenTs);
    const occBatch = addInstancedBatch(THREE, stationGroup, shared.stallPodGeo, occMat, stallOccTs);
    if (stallStalkTs.length) {
      addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, stallStalkTs);
    }
    if (openBatch) excludeSet.add(openBatch);
    if (occBatch) excludeSet.add(occBatch);
    stationStallLights.push({ mat: openMat, phase: 0.5, isOpen: true }, { mat: occMat, phase: 2.1, isOpen: false });
  }

  // Costco Glass-Walled Gas Attendant Booth w/ Clearcoat Glazing, Corner Mullions & Overhang Roof!
  if (isCostco) {
    const kx = 2.6;
    const kz = -canD * 0.34;
    const kioskBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.05, 2.8), shared.costcoBlueMat);
    kioskBase.position.set(kx, 0.525, kz);
    const kioskGlass = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.35, 2.72), shared.clearcoatGlassMat);
    kioskGlass.position.set(kx, 1.72, kz);
    const kioskRoof = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.28, 3.28), shared.costcoRedMat);
    kioskRoof.position.set(kx, 2.54, kz);
    const kioskCoping = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.08, 3.34), shared.darkSteelMat);
    kioskCoping.position.set(kx, 2.7, kz);
    stationGroup.add(kioskBase, kioskGlass, kioskRoof, kioskCoping);

    addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, [
      { x: kx - 1.06, y: 1.72, z: kz - 1.36, sx: 0.1, sy: 1.4, sz: 0.1 },
      { x: kx + 1.06, y: 1.72, z: kz - 1.36, sx: 0.1, sy: 1.4, sz: 0.1 },
      { x: kx - 1.06, y: 1.72, z: kz + 1.36, sx: 0.1, sy: 1.4, sz: 0.1 },
      { x: kx + 1.06, y: 1.72, z: kz + 1.36, sx: 0.1, sy: 1.4, sz: 0.1 },
    ]);

    addLocalCollider(THREE, colliders, stationWorldMatrix, kx - 1.15, kx + 1.15, kz - 1.45, kz + 1.45, {
      stationId: profile.id,
      kind: 'attendant_kiosk',
    });
  }

  // Separate Commercial Truck Diesel Canopy on Love's & Pilot Travel Stops
  if (profile.hasTruckDieselBay) {
    const dieselBay = buildTruckDieselBay(THREE, profile, shared, tracker, stationEmissiveMats);
    dieselBay.position.set(-12.5, 0, -25.5);
    stationGroup.add(dieselBay);
  }

  // Coachella Palm Accents on Love's #207
  if (profile.hasPalms && profile.brand === 'loves') {
    addInstancedDesertPalms(
      THREE,
      stationGroup,
      [
        { x: 27.5, z: -12.0 },
        { x: 27.5, z: 14.5 },
      ],
      9.0,
      shared
    );
  }

  // --- C. TOWERING GLOWING INTERSTATE LED PRICE PYLON (EXACT 2:3 ASPECT + ZERO CLIP!) ---
  const pylonX = 28.2;
  const pylonZ = -23.5;
  const pylonH = profile.pylonH;

  const pylonPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.08, 0.85, 10), shared.islandConcreteMat);
  pylonPlinth.position.set(pylonX, 0.425, pylonZ);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.62, pylonH, 12), shared.pylonPoleMat);
  pole.position.set(pylonX, pylonH * 0.5, pylonZ);

  const faceW = isCostco ? 5.6 : 6.4;
  const faceH = isCostco ? 8.4 : 9.6;
  const cabW = faceW + 0.34;
  const cabH = faceH + 0.34;
  const cabY = pylonH - cabH * 0.34;

  const pylonHead = new THREE.Group();
  pylonHead.position.set(pylonX, cabY, pylonZ);
  pylonHead.rotation.y = isE15 ? (36 * Math.PI) / 180 : 0;

  const cabBox = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, 0.92), shared.darkSteelMat);
  const cabCap = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.2, 0.18, 1.06), shared.stainlessMat);
  cabCap.position.set(0, cabH * 0.5 + 0.09, 0);
  pylonHead.add(cabBox, cabCap);
  stationGroup.add(pylonPlinth, pole, pylonHead);

  const pylonTex = createPricePylonTex(THREE, profile, tracker);
  const pylonFaceMat = new THREE.MeshStandardMaterial({
    map: pylonTex,
    color: pylonTex ? '#ffffff' : '#1e293b',
    roughness: 0.24,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: pylonTex || null,
    emissiveIntensity: 0.55,
  });
  shared.matsToDispose.push(pylonFaceMat);

  addInstancedBatch(THREE, pylonHead, shared.unitPlaneGeo, pylonFaceMat, [
    { x: 0, y: 0, z: -0.52, ry: Math.PI, sx: faceW, sy: faceH, sz: 1 },
    { x: 0, y: 0, z: 0.52, ry: 0, sx: faceW, sy: faceH, sz: 1 },
  ]);

  addLocalCollider(THREE, colliders, stationWorldMatrix, pylonX - 0.7, pylonX + 0.7, pylonZ - 0.7, pylonZ + 0.7, {
    stationId: profile.id,
    kind: 'pylon',
  });

  // --- D. WALK-IN C-STORE OR COSTCO WAREHOUSE ---
  const anchorInfo = profile.hasWalkInCStore
    ? buildWalkInCStoreBuilding(THREE, profile, storeX, stationGroup, stationWorldMatrix, stationCtx)
    : buildCostcoWarehouseBuilding(THREE, profile, storeX, stationGroup, stationWorldMatrix, stationCtx);

  // --- D2. UNIFIED SHARED IDLE PUMP LCD (+ CHECKOUT SCREENS ON C-STORES) DYNAMIC MESH ---
  // Combines all 16 idle pump LCD faces (1024x1536) + 4 C-store checkout POS screens (1024x512)
  // into 1 single dynamic 1024x2048 CanvasTexture & 1 single Mesh so activateLovesApp() drops
  // EVERY Love's pump price ($3.099 -> $2.999) AND updates checkout screens in 1 draw call!
  const sharedIdlePumpDyn = createDynamicPumpTexture(THREE, profile, 0, tracker);
  if (sharedIdlePumpDyn.tex) {
    sharedIdlePumpDyn.tex.userData = { ...(sharedIdlePumpDyn.tex.userData || {}), isDynamic: true };
  }

  let sharedLcdTex = sharedIdlePumpDyn.tex;
  let redrawSharedLcd = (pumpPatch = null) => {
    if (pumpPatch) sharedIdlePumpDyn.redraw(pumpPatch);
  };
  let pumpUvRect = null;
  let checkoutUvRect = null;

  if (profile.hasWalkInCStore && checkoutScreenTransforms.length > 0) {
    const compBundle = makeSafeCanvas(1024, 2048);
    const compTex = compBundle.isMock
      ? sharedIdlePumpDyn.tex
      : (() => {
          const t = new THREE.CanvasTexture(compBundle.canvas);
          t.anisotropy = 16;
          if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
          if (THREE.ClampToEdgeWrapping) {
            t.wrapS = THREE.ClampToEdgeWrapping;
            t.wrapT = THREE.ClampToEdgeWrapping;
          }
          t.userData = { isDynamic: true };
          tracker.push(t);
          return t;
        })();

    const paintComposite = (appActive) => {
      if (!compBundle.isMock) {
        const c = compBundle.ctx;
        c.clearRect(0, 0, 1024, 2048);
        if (sharedIdlePumpDyn.tex?.image) {
          try {
            c.drawImage(sharedIdlePumpDyn.tex.image, 0, 0, 1024, 1536);
          } catch {}
        }
        c.save();
        c.translate(0, 1536);
        drawCheckoutScreenCanvas(c, 1024, 512, profile, appActive);
        c.restore();
        if (compTex) compTex.needsUpdate = true;
      }
    };

    paintComposite(false);
    sharedLcdTex = compTex;
    pumpUvRect = { u0: 0, u1: 1, vBot: 0.25, vTop: 1.0 };
    checkoutUvRect = { u0: 0, u1: 1, vBot: 0.0, vTop: 0.25 };
    redrawSharedLcd = (pumpPatch = null, checkoutAppActive = false) => {
      if (pumpPatch) sharedIdlePumpDyn.redraw(pumpPatch);
      paintComposite(Boolean(checkoutAppActive));
    };
  }

  const sharedIdleLcdMat = new THREE.MeshStandardMaterial({
    map: sharedLcdTex,
    color: sharedLcdTex ? '#ffffff' : '#1e293b',
    roughness: 0.24,
    metalness: 0.08,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: sharedLcdTex || null,
    emissiveIntensity: sharedLcdTex ? 0.44 : 0,
  });
  shared.matsToDispose.push(sharedIdleLcdMat);

  const lcdGeos = [];
  const dummyLcd = new THREE.Object3D();
  for (let i = 0; i < idleFaceTransforms.length; i++) {
    const t = idleFaceTransforms[i];
    dummyLcd.position.set(t.x, t.y, t.z);
    dummyLcd.rotation.set(0, t.ry || 0, 0);
    dummyLcd.scale.set(1, 1, 1);
    dummyLcd.updateMatrix();
    const gFace = prepareGeometryForMerge(THREE, shared.pumpFaceGeo, dummyLcd.matrix, {
      atlasRect: pumpUvRect,
    });
    if (gFace) lcdGeos.push(gFace);
  }
  for (let i = 0; i < checkoutScreenTransforms.length; i++) {
    const t = checkoutScreenTransforms[i];
    dummyLcd.position.set(t.x, t.y, t.z);
    dummyLcd.rotation.set(0, t.ry || 0, 0);
    dummyLcd.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    dummyLcd.updateMatrix();
    const gChk = prepareGeometryForMerge(THREE, shared.unitPlaneGeo, dummyLcd.matrix, {
      atlasRect: checkoutUvRect,
    });
    if (gChk) lcdGeos.push(gChk);
  }
  const mergedSharedLcdGeo = harmonizeAndMergeGeometries(THREE, lcdGeos, false);
  for (let i = 0; i < lcdGeos.length; i++) lcdGeos[i].dispose();
  if (mergedSharedLcdGeo) {
    shared.geosToDispose.push(mergedSharedLcdGeo);
    const sharedLcdMesh = new THREE.Mesh(mergedSharedLcdGeo, sharedIdleLcdMat);
    sharedLcdMesh.name = `SharedStationLCDs_${profile.id}`;
    sharedLcdMesh.castShadow = false;
    sharedLcdMesh.receiveShadow = false;
    if (defaultPump) {
      sharedLcdMesh.userData.interactableId = defaultPump.pumpId;
      sharedLcdMesh.userData.interactable = defaultPump.interactable;
    }
    stationGroup.add(sharedLcdMesh);
    excludeSet.add(sharedLcdMesh);
    interactiveMeshes.push(sharedLcdMesh);
  }
  interactiveMeshes.push(livePumpRig.liveFacesMesh);

  // --- D3. AGGRESSIVE PER-STATION STATIC GEOMETRY MERGING (926 -> < 120 TOTAL, < 15 PER STATION!) ---
  const disposables = {
    geos: shared.geosToDispose,
    mats: shared.matsToDispose,
    textures: tracker,
  };
  mergeStaticStationGroup(THREE, stationGroup, excludeSet, disposables, stationEmissiveMats, sharedGeoSet);

  // Register this station's RectAreaLight group for distance-based GPU gating in update()!
  const canopyWorld = new THREE.Vector3(canopyX, 0, 0).applyMatrix4(stationWorldMatrix);
  if (stationRectLights.length > 0) {
    ctx.rectLightGroups.push({
      stationId: stationKey,
      worldX: canopyWorld.x,
      worldZ: canopyWorld.z,
      lights: stationRectLights,
    });
  }

  // --- E. PIT STOP ZONES & SPAWN ANCHORS ---
  const walkWorld = anchorInfo.walkSpawnLocal.clone().applyMatrix4(stationWorldMatrix);
  const walkInsideWorld = anchorInfo.walkInsideLocal.clone().applyMatrix4(stationWorldMatrix);
  const driveWorld = new THREE.Vector3(15.2, 0, -2.0).applyMatrix4(stationWorldMatrix);
  const doorPosObj = anchorInfo.doorWorldPos
    ? { x: anchorInfo.doorWorldPos.x, y: py, z: anchorInfo.doorWorldPos.z }
    : { x: walkWorld.x, y: py, z: walkWorld.z };

  pitStopZones.push({
    id: stationKey,
    label: pad.label || profile.title,
    x: Math.round(canopyWorld.x * 100) / 100,
    z: Math.round(canopyWorld.z * 100) / 100,
    radius: 17.5,
    mile: Number.isFinite(pad.mile) ? pad.mile : 0,
    price: Number.isFinite(pad.price) ? pad.price : profile.priceNum,
    buy36: Number.isFinite(pad.buy36) ? pad.buy36 : 0,
    buy26: Number.isFinite(pad.buy26) ? pad.buy26 : 0,
    note: pad.note || profile.netNote,
    kind: pad.kind || (isE15 ? 'gas_e15_warning' : profile.id === 'quartzsite' ? 'gas_crown' : 'gas'),
  });

  ctx.stationAnchors.push({
    id: stationKey,
    profileId: profile.id,
    label: pad.label || profile.title,
    hasWalkInCStore: !!profile.hasWalkInCStore,
    canopyCenter: { x: canopyWorld.x, y: py, z: canopyWorld.z },
    walkSpawn: {
      x: Math.round(walkWorld.x * 100) / 100,
      y: py,
      z: Math.round(walkWorld.z * 100) / 100,
      yaw: stationGroup.rotation.y - Math.PI * 0.5,
    },
    walkInsidePos: {
      x: Math.round(walkInsideWorld.x * 100) / 100,
      y: py,
      z: Math.round(walkInsideWorld.z * 100) / 100,
      yaw: stationGroup.rotation.y - Math.PI * 0.5,
    },
    driveSpawn: {
      x: Math.round(driveWorld.x * 100) / 100,
      y: py,
      z: Math.round(driveWorld.z * 100) / 100,
      yaw: stationGroup.rotation.y,
    },
    doorPos: doorPosObj,
    doorWorldPos: doorPosObj,
  });

  return {
    id: stationKey,
    profileId: profile.id,
    profile,
    group: stationGroup,
    worldX: px,
    worldZ: pz,
    canopyWorldX: canopyWorld.x,
    canopyWorldZ: canopyWorld.z,
    visible: true,
    pumps,
    livePumpRig,
    redrawSharedLcd,
    rectLights: stationRectLights,
    pointLights: stationPointLights,
    slidingDoors: stationSlidingDoors,
    steamWisps: stationSteamWisps,
    emissiveMats: stationEmissiveMats,
    stallLights: stationStallLights,
  };
}

// -----------------------------------------------------------------------------
// 10. SHARED GEOMETRY & PBR MATERIAL REGISTRY
// -----------------------------------------------------------------------------
function createSharedResources(THREE, pbr, tracker) {
  const geosToDispose = [];
  const matsToDispose = [];
  const trackGeo = (g) => {
    geosToDispose.push(g);
    return g;
  };
  const trackMat = (m) => {
    matsToDispose.push(m);
    return m;
  };

  const curvePos = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 2.5, 0.2),
    new THREE.Vector3(0, 1.94, 0.74),
    new THREE.Vector3(0, 1.05, 0.8),
    new THREE.Vector3(0, 1.32, 0.62),
  ]);
  const curveNeg = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 2.5, -0.2),
    new THREE.Vector3(0, 1.94, -0.74),
    new THREE.Vector3(0, 1.05, -0.8),
    new THREE.Vector3(0, 1.32, -0.62),
  ]);

  const steamTex = createSteamWispTexture(THREE, tracker);
  const steamMat = steamTex
    ? trackMat(
        new THREE.MeshBasicMaterial({
          map: steamTex,
          color: '#f4ede1',
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      )
    : null;

  return {
    geosToDispose,
    matsToDispose,
    unitBoxGeo: trackGeo(new THREE.BoxGeometry(1, 1, 1)),
    unitPlaneGeo: trackGeo(new THREE.PlaneGeometry(1, 1)),
    pumpBaseGeo: trackGeo(new THREE.BoxGeometry(0.76, 0.96, 1.1)),
    pumpUpperGeo: trackGeo(new THREE.BoxGeometry(0.72, 1.24, 1.04)),
    pumpHoodGeo: trackGeo(new THREE.BoxGeometry(0.9, 0.34, 1.22)),
    // Exact 2:3 face aspect (0.88 x 1.32) matching 1024x1536 createPumpScreenTexture!
    pumpFaceGeo: trackGeo(new THREE.PlaneGeometry(0.88, 1.32)),
    hoseMastGeo: trackGeo(new THREE.CylinderGeometry(0.035, 0.045, 0.56, 8)),
    holsterGeo: trackGeo(new THREE.BoxGeometry(0.2, 0.34, 0.12)),
    nozzleGeo: trackGeo(new THREE.BoxGeometry(0.07, 0.22, 0.14)),
    nozzleAccentGeo: trackGeo(new THREE.BoxGeometry(0.078, 0.08, 0.11)),
    nozzleSpoutGeo: trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.22, 8)),
    hoseGeoPos: trackGeo(new THREE.TubeGeometry(curvePos, 10, 0.022, 6, false)),
    hoseGeoNeg: trackGeo(new THREE.TubeGeometry(curveNeg, 10, 0.022, 6, false)),
    // Widened 3D aluminum topper cabinet frame (1.12m wide!) so front/back zero-clip sign plates never clip!
    topperFrameGeo: trackGeo(new THREE.BoxGeometry(0.14, 0.46, 1.12)),
    bollardGeo: trackGeo(new THREE.CylinderGeometry(0.105, 0.11, 1.08, 10)),
    bollardCapGeo: trackGeo(new THREE.SphereGeometry(0.105, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    bollardBandGeo: trackGeo(new THREE.CylinderGeometry(0.112, 0.112, 0.13, 10)),
    bollardBaseGeo: trackGeo(new THREE.CylinderGeometry(0.145, 0.155, 0.08, 10)),
    hvacFanGeo: trackGeo(new THREE.CylinderGeometry(0.42, 0.44, 0.16, 10)),
    stallPodGeo: trackGeo(new THREE.BoxGeometry(0.36, 0.22, 0.36)),
    palmTrunkGeo: trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 1.0, 8)),
    palmFrondGeo: trackGeo(new THREE.BoxGeometry(2.5, 0.06, 0.54)),
    propaneCylGeo: trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.46, 8)),
    hopperCylGeo: trackGeo(new THREE.CylinderGeometry(0.13, 0.11, 0.28, 8)),
    cupCylGeo: trackGeo(new THREE.CylinderGeometry(0.06, 0.05, 0.36, 8)),
    rollerTubeGeo: trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.88, 6)),
    drinkCanGeo: trackGeo(new THREE.CylinderGeometry(0.05, 0.052, 0.24, 8)),
    tableTopGeo: trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 0.08, 12)),
    tablePoleGeo: trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.78, 8)),
    umbrellaGeo: trackGeo(new THREE.ConeGeometry(1.25, 0.46, 8)),
    steamGeo: trackGeo(new THREE.PlaneGeometry(0.28, 0.32)),

    // Real Sobel Normal/Roughness/AO PBR Materials from pbr-materials.js (consolidated into clean PBR texture families!)
    stainlessMat: pbr.createTiledVariant('brushedSteel', 1, 1, { color: '#dde3ea', roughness: 0.28, metalness: 0.84 }),
    darkSteelMat: pbr.createTiledVariant('brushedSteel', 1, 1, { color: '#2b323d', roughness: 0.44, metalness: 0.72 }),
    pylonPoleMat: pbr.createTiledVariant('brushedSteel', 1, 4, { color: '#454d58', roughness: 0.42, metalness: 0.68 }),
    copperRollerMat: pbr.createTiledVariant('brushedSteel', 2, 1, { color: '#d6824e', metalness: 0.82, roughness: 0.34 }),
    canopyColMat: pbr.createTiledVariant('concreteCurb', 1, 3, { color: '#eeebe4', roughness: 0.78 }),
    islandConcreteMat: pbr.createTiledVariant('concreteCurb', 4, 1, { color: '#a8a298', roughness: 0.86 }),
    sidewalkMat: pbr.createTiledVariant('concreteCurb', 6, 2, { color: '#d8d2c8', roughness: 0.84 }),
    apronAsphaltMat: pbr.createTiledVariant('concreteCurb', 4, 4, {
      color: '#959ba3',
      roughness: 0.9,
      envMapIntensity: 0.22,
      normalScale: 0.35,
    }),
    darkBasaltMat: pbr.createTiledVariant('concreteCurb', 2, 1, {
      color: '#464a52',
      roughness: 0.68,
      envMapIntensity: 0.26,
      normalScale: 0.35,
    }),
    woodTimberMat: trackMat(new THREE.MeshStandardMaterial({ color: '#bd9066', roughness: 0.72, metalness: 0.04 })),
    clearcoatGlassMat: pbr.get('clearcoatGlass', { opacity: 0.36, side: THREE.DoubleSide }),
    coolerGlassMat: pbr.get('clearcoatGlass', { color: '#e6f6ff', opacity: 0.22, roughness: 0.05, side: THREE.DoubleSide }),

    // Local specialized brand/accent materials (disposed cleanly by this module!)
    liveNozzleMat: trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.42, metalness: 0.35 })),
    hvacBodyMat: trackMat(new THREE.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.62, metalness: 0.35 })),
    reflectiveBandMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: new THREE.Color('#e2e8f0'),
        emissiveIntensity: 0.35,
        roughness: 0.22,
        metalness: 0.3,
      })
    ),
    nfcGreenMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#22c55e',
        emissive: new THREE.Color('#22c55e'),
        emissiveIntensity: 1.5,
        roughness: 0.2,
      })
    ),
    btnYellowMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: new THREE.Color('#eab308'),
        emissiveIntensity: 0.55,
        roughness: 0.28,
      })
    ),
    btnRedMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dc2626',
        emissive: new THREE.Color('#dc2626'),
        emissiveIntensity: 0.45,
        roughness: 0.28,
      })
    ),
    stockWhiteMat: trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.38, metalness: 0.08 })),
    whitePaintMat: trackMat(new THREE.MeshStandardMaterial({ color: '#f4f2ec', roughness: 0.78 })),
    yellowPaintMat: trackMat(new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.76 })),
    whitePlasticMat: trackMat(new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.38 })),
    blackRubberMat: trackMat(new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.88 })),
    yellowNozzleMat: trackMat(new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.36 })),
    e15BlueNozzleMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2563eb',
        roughness: 0.3,
        emissive: new THREE.Color('#1d4ed8'),
        emissiveIntensity: 0.55,
      })
    ),
    redBollardMat: trackMat(new THREE.MeshStandardMaterial({ color: '#d61a1f', roughness: 0.38, metalness: 0.24 })),
    yellowBollardMat: trackMat(new THREE.MeshStandardMaterial({ color: '#f2c200', roughness: 0.4, metalness: 0.2 })),
    costcoPumpMat: trackMat(new THREE.MeshStandardMaterial({ color: '#f3f5f8', roughness: 0.34, metalness: 0.18 })),
    costcoBlueMat: trackMat(new THREE.MeshStandardMaterial({ color: '#005daa', roughness: 0.32, metalness: 0.22 })),
    costcoRedMat: trackMat(new THREE.MeshStandardMaterial({ color: '#e31837', roughness: 0.34, metalness: 0.18 })),
    lovesPumpMat: trackMat(new THREE.MeshStandardMaterial({ color: '#d61a1f', roughness: 0.32, metalness: 0.2 })),
    lovesYellowMat: trackMat(new THREE.MeshStandardMaterial({ color: '#ffd100', roughness: 0.32, metalness: 0.14 })),
    pilotPumpMat: trackMat(new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.32, metalness: 0.2 })),
    pilotRedMat: trackMat(new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.32, metalness: 0.18 })),
    greenDieselMat: trackMat(new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.34, metalness: 0.18 })),
    propaneCageMat: trackMat(
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.55, transparent: true, opacity: 0.38 })
    ),
    coffeeBeanMat: trackMat(new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.72 })),
    palmTrunkMat: trackMat(new THREE.MeshStandardMaterial({ color: '#6e523c', roughness: 0.92 })),
    palmSkirtMat: trackMat(new THREE.MeshStandardMaterial({ color: '#8a7254', roughness: 0.96 })),
    palmFrondMat: trackMat(new THREE.MeshStandardMaterial({ color: '#3f7344', roughness: 0.72 })),
    steamMat,
  };
}

// -----------------------------------------------------------------------------
// 11. PUBLIC ENTRY POINT — export function createWalkableStations(THREE, stationPads)
// -----------------------------------------------------------------------------
export function createWalkableStations(THREE, stationPads = []) {
  if (!THREE) throw new Error('createWalkableStations requires THREE');

  const group = new THREE.Group();
  group.name = 'WalkableGasStationsGroup';

  // Shared cached PBR material library (NEVER call pbr.dispose() here — shared across world modules!)
  const pbr = createPBRMaterialLibrary(THREE);

  const tracker = [];
  const shared = createSharedResources(THREE, pbr, tracker);
  const sharedGeoSet = new Set(shared.geosToDispose);
  const colliders = [];
  const pitStopZones = [];
  const interactables = [];
  const interactiveMeshes = [];
  const stationAnchors = [];
  const rectLightGroups = [];
  const stationGroups = {};
  const stationRecords = [];
  const allPumps = [];

  const ctx = {
    shared,
    pbr,
    tracker,
    colliders,
    pitStopZones,
    interactables,
    interactiveMeshes,
    stationAnchors,
    rectLightGroups,
    sharedGeoSet,
  };

  const pads = Array.isArray(stationPads) ? stationPads : [];
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (!pad || !Number.isFinite(pad.x) || !Number.isFinite(pad.z)) continue;
    const rec = buildCompleteStation(THREE, pad, ctx);
    group.add(rec.group);
    stationGroups[rec.id] = rec.group;
    stationRecords.push(rec);
    for (let p = 0; p < rec.pumps.length; p++) {
      allPumps.push({ station: rec, pump: rec.pumps[p] });
    }
  }

  // Initial GPU RectAreaLight budget guard: before first update(dt, playerPos), keep ONLY nearest/first station active (<= 4 lights)!
  for (let i = 0; i < rectLightGroups.length; i++) {
    const active = i === 0;
    const lights = rectLightGroups[i].lights;
    for (let k = 0; k < lights.length; k++) {
      lights[k].light.visible = active;
    }
  }

  let elapsed = 0;
  let lovesAppActivated = false;
  let activeStation = null;

  const tmpVec = new THREE.Vector3();
  const tmpP1 = new THREE.Vector3();
  const tmpP2 = new THREE.Vector3();
  const tmpNozzle = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpDoorMat = new THREE.Matrix4();
  const tmpWispDummy = new THREE.Object3D();

  function matchesStationKey(rec, key) {
    if (!key || !rec) return false;
    const s = String(key).toLowerCase();
    return rec.id.toLowerCase() === s || rec.profileId.toLowerCase() === s || s.startsWith(`${rec.profileId.toLowerCase()}_`) || s.startsWith(`${rec.id.toLowerCase()}_`);
  }

  function resolveStationAndPump(stationId, refWorldPos = null, explicitPumpId = null) {
    // (a) explicitPumpId if passed
    if (explicitPumpId) {
      const targetId = String(explicitPumpId).toLowerCase();
      const hit = allPumps.find(
        (entry) =>
          entry.pump.pumpId.toLowerCase() === targetId ||
          entry.pump.id.toLowerCase() === targetId
      );
      if (hit) return hit;
    }

    // (b) stationId directly matches a specific pumpId (e.g. 'quartzsite_pump_3')
    if (stationId) {
      const targetId = String(stationId).toLowerCase();
      const exactPump = allPumps.find(
        (entry) =>
          entry.pump.pumpId.toLowerCase() === targetId ||
          entry.pump.id.toLowerCase() === targetId
      );
      if (exactPump) return exactPump;
    }

    // (c) Find matching station, then nearest pump bay to refWorldPos, else (d) default middle pump!
    const rec = stationRecords.find((r) => matchesStationKey(r, stationId));
    if (!rec || rec.pumps.length === 0) return null;

    if (refWorldPos && Number.isFinite(refWorldPos.x) && Number.isFinite(refWorldPos.z)) {
      let best = rec.pumps[0];
      let bestD = Infinity;
      for (let i = 0; i < rec.pumps.length; i++) {
        const p = rec.pumps[i];
        const d = Math.hypot(p.worldPos.x - refWorldPos.x, p.worldPos.z - refWorldPos.z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      return { station: rec, pump: best };
    }

    return { station: rec, pump: rec.pumps[2] || rec.pumps[0] };
  }

  function startPumping(stationId, truckFuelPortWorldPos = null, explicitPumpId = null) {
    const resolved = resolveStationAndPump(stationId, truckFuelPortWorldPos, explicitPumpId);
    if (!resolved) return { ok: false, blocked: false, reason: 'STATION_NOT_FOUND' };

    const { station, pump } = resolved;
    const rig = station.livePumpRig;

    // Snap this station's reusable livePumpRig cleanly onto THAT EXACT pump bay!
    rig.group.position.copy(pump.localPos);
    rig.group.visible = true;
    rig.activePumpBay = pump;
    rig.liveFacesMesh.userData.interactableId = pump.pumpId;
    rig.liveFacesMesh.userData.interactable = pump.interactable;
    station.group.updateMatrixWorld(true);
    rig.group.updateMatrixWorld(true);

    if (pump.profile.isE15Warning) {
      rig.pumping = false;
      rig.hoseProgress = 0;
      rig.hoseTarget = 0;
      rig.e15FlashTimer = 4.2;
      rig.activeNozzle.position.copy(rig.holsterLocalPos);
      rig.activeNozzle.rotation.set(0.32, 0, 0);
      updateDynamicHoseGeometry(
        THREE,
        rig.dynamicHoseGeo,
        rig.hoseAnchorLocal,
        tmpP1.set(0, 1.94, 0.8),
        tmpP2.set(0, 0.96, 0.86),
        rig.holsterLocalPos,
        0.024
      );
      rig.dynamicPump.redraw({ pumpNum: pump.pumpNum, gallons: 0, total: 0, e15Flash: true });
      return {
        ok: false,
        blocked: true,
        reason: 'E15_WARNING',
        stationId: pump.padId,
        pumpId: pump.pumpId,
        pumpNum: pump.pumpNum,
        unitPrice: pump.profile.priceNum,
        appActive: false,
        nozzleAnchor: pump.nozzleAnchor,
        hoseAnchor: pump.hoseAnchor,
        nozzleWorldPos: pump.nozzleAnchor,
        message:
          "⛔ WARNING: Pilot #328 $3.099 is Unleaded 88 [E15] (15% Ethanol) — DO NOT PUMP in 2009 F-150! Pull into Love's #286 across Exit 17 for pure Regular 87!",
      };
    }

    if (activeStation && activeStation !== station) {
      activeStation.livePumpRig.pumping = false;
      activeStation.livePumpRig.hoseTarget = 0;
    }

    activeStation = station;

    if (
      truckFuelPortWorldPos &&
      Number.isFinite(truckFuelPortWorldPos.x) &&
      Number.isFinite(truckFuelPortWorldPos.z)
    ) {
      tmpVec.set(
        truckFuelPortWorldPos.x,
        Number.isFinite(truckFuelPortWorldPos.y) ? truckFuelPortWorldPos.y : pump.worldPos.y + 1.08,
        truckFuelPortWorldPos.z
      );
      rig.group.worldToLocal(tmpVec);
      const dist = tmpVec.length();
      if (dist > 5.4) {
        tmpVec.multiplyScalar(2.6 / dist);
        tmpVec.y = 1.08;
      } else {
        tmpVec.y = Math.max(0.75, Math.min(1.65, tmpVec.y));
      }
      rig.targetNozzleLocal.copy(tmpVec);
    } else {
      rig.targetNozzleLocal.set(pump.sideSign > 0 ? -2.05 : 2.05, 1.08, 0.12);
    }

    rig.appActive = lovesAppActivated && pump.profile.brand === 'loves';
    rig.unitPrice = rig.appActive ? Number((pump.profile.priceNum - 0.1).toFixed(3)) : pump.profile.priceNum;
    rig.pumping = true;
    rig.done = false;
    rig.doneDisplayTimer = 0;
    rig.externalDriven = false;
    rig.hoseProgress = 0;
    rig.hoseTarget = 1;
    rig.gallons = 0.01;
    rig.dollars = rig.gallons * rig.unitPrice;
    rig.dynamicPump.redraw({
      pumpNum: pump.pumpNum,
      gallons: rig.gallons,
      total: rig.dollars,
      unitPrice: rig.unitPrice,
      pumping: true,
      done: false,
      appActive: rig.appActive,
    });

    // Reset hose immediately from THIS EXACT pump's hoseAnchorLocal -> holsterLocalPos
    rig.activeNozzle.position.copy(rig.holsterLocalPos);
    rig.activeNozzle.rotation.set(0.32, 0, 0);
    updateDynamicHoseGeometry(
      THREE,
      rig.dynamicHoseGeo,
      rig.hoseAnchorLocal,
      tmpP1.set(0, 1.94, 0.8),
      tmpP2.set(0, 0.96, 0.86),
      rig.holsterLocalPos,
      0.024
    );

    const nozzleWorld = rig.targetNozzleLocal.clone().applyMatrix4(rig.group.matrixWorld);
    return {
      ok: true,
      blocked: false,
      stationId: pump.padId,
      pumpId: pump.pumpId,
      pumpNum: pump.pumpNum,
      unitPrice: rig.unitPrice,
      appActive: rig.appActive,
      nozzleAnchor: pump.nozzleAnchor,
      hoseAnchor: pump.hoseAnchor,
      nozzleWorldPos: { x: nozzleWorld.x, y: nozzleWorld.y, z: nozzleWorld.z },
    };
  }

  function stopPumping(stationId = null) {
    let targetStation = null;
    if (stationId) {
      targetStation =
        stationRecords.find((r) => matchesStationKey(r, stationId) && (r.livePumpRig.pumping || r.livePumpRig.hoseTarget > 0)) ||
        (activeStation && matchesStationKey(activeStation, stationId) ? activeStation : null) ||
        activeStation;
    } else {
      targetStation = activeStation;
    }
    if (!targetStation) return { ok: true, stopped: false };

    const rig = targetStation.livePumpRig;
    rig.pumping = false;
    rig.done = true;
    rig.doneDisplayTimer = 12.0;
    rig.clunkTimer = 0.35;
    rig.hoseTarget = 0;
    rig.dynamicPump.redraw({
      pumpNum: rig.activePumpBay?.pumpNum || 1,
      gallons: rig.gallons,
      total: rig.dollars,
      unitPrice: rig.unitPrice,
      pumping: false,
      done: true,
      appActive: rig.appActive,
    });
    if (activeStation === targetStation) activeStation = null;
    return {
      ok: true,
      stopped: true,
      stationId: targetStation.id,
      pumpId: rig.activePumpBay?.pumpId || null,
      pumpNum: rig.activePumpBay?.pumpNum || null,
      gallons: rig.gallons,
      dollars: rig.dollars,
    };
  }

  function updatePumpReadout(stationId, gallons, dollars, unitPrice) {
    const targetStation =
      (activeStation && (!stationId || matchesStationKey(activeStation, stationId)) ? activeStation : null) ||
      stationRecords.find((r) => matchesStationKey(r, stationId));
    if (!targetStation) return false;

    const rig = targetStation.livePumpRig;
    rig.externalDriven = true;
    if (Number.isFinite(gallons)) rig.gallons = Math.max(0, gallons);
    if (Number.isFinite(unitPrice)) rig.unitPrice = unitPrice;
    if (Number.isFinite(dollars)) rig.dollars = Math.max(0, dollars);
    else rig.dollars = rig.gallons * rig.unitPrice;

    if (elapsed - rig.lastRedrawTime >= 0.055 || !rig.pumping) {
      rig.lastRedrawTime = elapsed;
      rig.dynamicPump.redraw({
        pumpNum: rig.activePumpBay?.pumpNum || 1,
        gallons: rig.gallons,
        total: rig.dollars,
        unitPrice: rig.unitPrice,
        pumping: rig.pumping,
        done: rig.done,
        appActive: rig.appActive,
      });
    }
    return true;
  }

  function activateLovesApp(stationId = 'quartzsite') {
    lovesAppActivated = true;
    for (let i = 0; i < stationRecords.length; i++) {
      const rec = stationRecords[i];
      if (rec.profile.brand === 'loves') {
        const discounted = Number((rec.profile.priceNum - 0.1).toFixed(3));
        // 1. Redraw shared idle pump LCD texture (+ checkout POS screens!) so EVERY Love's pump drops price simultaneously!
        rec.redrawSharedLcd(
          {
            gallons: 0,
            total: 0,
            unitPrice: discounted,
            pumping: false,
            done: false,
            appActive: true,
          },
          true
        );
        // 2. Redraw reusable livePumpRig texture too!
        const rig = rec.livePumpRig;
        rig.appActive = true;
        rig.unitPrice = discounted;
        rig.dynamicPump.redraw({
          pumpNum: rig.activePumpBay?.pumpNum || 1,
          gallons: rig.gallons,
          total: rig.gallons * rig.unitPrice,
          unitPrice: rig.unitPrice,
          pumping: rig.pumping,
          done: rig.done,
          appActive: true,
        });
      }
    }
    const isCoachella = String(stationId || '').toLowerCase().includes('coachella');
    return {
      ok: true,
      discountPerGal: 0.1,
      stationId,
      netPrice: isCoachella ? 3.989 : 2.849,
      message: isCoachella
        ? "Love's App Active! -10¢/gal unlocked → $3.989 NET w/ PayPal 5% at Love's #207 Coachella!"
        : "Love's App Active! -10¢/gal unlocked → $2.849 NET w/ PayPal 5% at Love's #286 Quartzsite!",
    };
  }

  function triggerInteractable(id, state = {}) {
    const item = interactables.find((it) => it.id === id || it.pumpId === id);
    if (!item) return null;

    if (item.action === 'activate_loves_app') return activateLovesApp(item.stationId);
    if (item.action === 'warn_e15') {
      return startPumping(item.stationId || 'pilot_e15', state?.truckFuelPortWorldPos || null, item.pumpId || item.id);
    }
    if (item.action === 'refuel_pump') {
      return startPumping(item.stationId, state?.truckFuelPortWorldPos || null, item.pumpId || item.id);
    }
    return { ok: true, action: item.action, stationId: item.stationId, message: item.prompt };
  }

  function update(dt, playerPos, state = {}) {
    const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    elapsed += step;

    const px = playerPos && Number.isFinite(playerPos.x) ? playerPos.x : null;
    const pz = playerPos && Number.isFinite(playerPos.z) ? playerPos.z : null;

    const camPos =
      state?.cameraPos && Number.isFinite(state.cameraPos.x) && Number.isFinite(state.cameraPos.z)
        ? state.cameraPos
        : px !== null && pz !== null
          ? { x: px, z: pz }
          : null;

    const nightBlend = Number.isFinite(state?.nightFactor)
      ? Math.min(Math.max(state.nightFactor, 0), 1)
      : state?.isNight
        ? 1
        : 0;

    // 0. Per-Station < 360m Distance Chunking + Skip All Animations & Hide Lights on Far Stations!
    for (let sIdx = 0; sIdx < stationRecords.length; sIdx++) {
      const st = stationRecords[sIdx];
      let visible = true;
      if (camPos !== null) {
        const distToStation = Math.hypot(camPos.x - st.worldX, camPos.z - st.worldZ);
        visible = distToStation < 360;
      }
      st.visible = visible;
      st.group.visible = visible;

      if (!visible) {
        // Ensure RectAreaLights & PointLights on hidden stations stay OFF!
        for (let k = 0; k < st.rectLights.length; k++) st.rectLights[k].light.visible = false;
        for (let k = 0; k < st.pointLights.length; k++) st.pointLights[k].light.visible = false;
        continue;
      }

      // 1. Automatic Sliding Glass Double Doors (1 InstancedMesh of 2 panels per C-store!)
      for (let i = 0; i < st.slidingDoors.length; i++) {
        const d = st.slidingDoors[i];
        let targetOpen = 0;
        if (px !== null && pz !== null) {
          const dist = Math.hypot(px - d.worldPos.x, pz - d.worldPos.z);
          if (dist < 6.2) targetOpen = 1;
          else if (dist < 7.2 && d.openAmount > 0.35) targetOpen = 1;
        }
        const prevOpen = d.openAmount;
        const speed = targetOpen > d.openAmount ? 4.2 : 2.2;
        if (d.openAmount < targetOpen) d.openAmount = Math.min(targetOpen, d.openAmount + step * speed);
        else if (d.openAmount > targetOpen) d.openAmount = Math.max(targetOpen, d.openAmount - step * speed);

        if (d.slidingMesh && Math.abs(d.openAmount - prevOpen) > 1e-5) {
          const ease = d.openAmount * d.openAmount * (3 - 2 * d.openAmount);
          tmpDoorMat.makeTranslation(0, 0, d.closedLeftZ - ease * d.slideTravel);
          d.slidingMesh.setMatrixAt(0, tmpDoorMat);
          tmpDoorMat.makeTranslation(0, 0, d.closedRightZ + ease * d.slideTravel);
          d.slidingMesh.setMatrixAt(1, tmpDoorMat);
          d.slidingMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // 2. Reusable Live 3D Nozzle, Dynamic Stretchy Rubber Hose & Live LCD for THIS Station
      const rig = st.livePumpRig;
      if (rig && rig.group.visible) {
        if (rig.e15FlashTimer > 0) {
          rig.e15FlashTimer = Math.max(0, rig.e15FlashTimer - step);
          rig.faceMat.emissiveIntensity = Math.sin(elapsed * 16) > 0 ? 1.15 : 0.35;
          if (rig.e15FlashTimer === 0) {
            rig.faceMat.emissiveIntensity = 0.42;
            rig.dynamicPump.redraw({ pumpNum: rig.activePumpBay?.pumpNum || 1, gallons: 0, total: 0, e15Flash: false });
            rig.group.visible = false;
          }
        }

        if (rig.pumping && !rig.externalDriven) {
          rig.gallons += step * 8.0;
          rig.dollars = rig.gallons * rig.unitPrice;
          if (rig.gallons >= rig.targetGallons) {
            rig.gallons = rig.targetGallons;
            rig.dollars = rig.gallons * rig.unitPrice;
            rig.pumping = false;
            rig.done = true;
            rig.doneDisplayTimer = 12.0;
            rig.clunkTimer = 0.35;
            rig.hoseTarget = 0;
            if (activeStation === st) activeStation = null;
          }
          if (elapsed - rig.lastRedrawTime >= 0.06 || !rig.pumping) {
            rig.lastRedrawTime = elapsed;
            rig.dynamicPump.redraw({
              pumpNum: rig.activePumpBay?.pumpNum || 1,
              gallons: rig.gallons,
              total: rig.dollars,
              unitPrice: rig.unitPrice,
              pumping: rig.pumping,
              done: rig.done,
              appActive: rig.appActive,
            });
          }
        }

        const prevProg = rig.hoseProgress;
        if (rig.hoseProgress < rig.hoseTarget) rig.hoseProgress = Math.min(rig.hoseTarget, rig.hoseProgress + step * 2.1);
        else if (rig.hoseProgress > rig.hoseTarget) rig.hoseProgress = Math.max(rig.hoseTarget, rig.hoseProgress - step * 1.8);
        if (rig.clunkTimer > 0) rig.clunkTimer = Math.max(0, rig.clunkTimer - step);

        if (rig.hoseProgress > 0.001 || prevProg > 0.001 || rig.clunkTimer > 0) {
          const u = rig.hoseProgress;
          const ease = u * u * (3 - 2 * u);
          const arcY = Math.sin(ease * Math.PI) * 0.34;
          const clunkJitter = rig.clunkTimer > 0 ? Math.sin(rig.clunkTimer * 48) * 0.045 : 0;

          tmpNozzle.lerpVectors(rig.holsterLocalPos, rig.targetNozzleLocal, ease);
          tmpNozzle.y += arcY + clunkJitter;
          rig.activeNozzle.position.copy(tmpNozzle);

          if (ease > 0.05) {
            tmpDir.subVectors(rig.targetNozzleLocal, rig.holsterLocalPos);
            const yaw = Math.atan2(tmpDir.x, tmpDir.z);
            rig.activeNozzle.rotation.set(0.32 * (1 - ease) + 0.12 * ease, yaw * ease, clunkJitter * 2.2);
          } else {
            rig.activeNozzle.rotation.set(0.32, 0, 0);
          }

          const sag = 0.42 + (1 - ease) * 0.38;
          tmpP1.set(
            rig.hoseAnchorLocal.x + (tmpNozzle.x - rig.hoseAnchorLocal.x) * 0.25,
            rig.hoseAnchorLocal.y - 0.58,
            rig.hoseAnchorLocal.z + (tmpNozzle.z - rig.hoseAnchorLocal.z) * 0.35 + (1 - ease) * 0.42
          );
          tmpP2.set(
            rig.hoseAnchorLocal.x + (tmpNozzle.x - rig.hoseAnchorLocal.x) * 0.68,
            Math.max(0.32, Math.min(rig.hoseAnchorLocal.y, tmpNozzle.y) - sag),
            rig.hoseAnchorLocal.z + (tmpNozzle.z - rig.hoseAnchorLocal.z) * 0.78 + (1 - ease) * 0.24
          );
          updateDynamicHoseGeometry(THREE, rig.dynamicHoseGeo, rig.hoseAnchorLocal, tmpP1, tmpP2, tmpNozzle, 0.024);
        } else if (rig.done && !rig.pumping && rig.e15FlashTimer === 0) {
          rig.doneDisplayTimer = Math.max(0, rig.doneDisplayTimer - step);
          if (rig.doneDisplayTimer === 0) {
            rig.done = false;
            rig.group.visible = false;
          }
        }
      }

      // 3. Costco Overhead Stall Availability Indicator Pulse + Instanced Coffee Steam Wisps
      for (let i = 0; i < st.stallLights.length; i++) {
        const sl = st.stallLights[i];
        sl.mat.emissiveIntensity = sl.isOpen
          ? 1.35 + Math.sin(elapsed * 2.4 + sl.phase) * 0.26
          : 1.05 + Math.sin(elapsed * 1.4 + sl.phase) * 0.16;
      }

      for (let i = 0; i < st.steamWisps.length; i++) {
        const batch = st.steamWisps[i];
        const entries = batch.entries;
        for (let k = 0; k < entries.length; k++) {
          const w = entries[k];
          const cycle = (elapsed * 0.42 + w.phase) % 1;
          tmpWispDummy.position.set(
            w.baseX + Math.sin(elapsed * 1.6 + w.phase * 2.3) * 0.06,
            w.baseY + cycle * 0.65,
            w.baseZ + Math.cos(elapsed * 1.2 + w.phase) * 0.04
          );
          const sc = 0.55 + cycle * 0.95;
          tmpWispDummy.scale.set(sc, sc, 1);
          tmpWispDummy.rotation.set(0, elapsed * 0.35 + w.phase, 0);
          tmpWispDummy.updateMatrix();
          batch.inst.setMatrixAt(k, tmpWispDummy.matrix);
        }
        batch.inst.instanceMatrix.needsUpdate = true;
      }

      // 4. Day / Dusk / Night Emissive & PointLight Scaling (visible stations only!)
      for (let i = 0; i < st.emissiveMats.length; i++) {
        const e = st.emissiveMats[i];
        const val = e.day + (e.night - e.day) * nightBlend;
        if (e.isColorScale && e.mat.color) e.mat.color.setScalar(val);
        else e.mat.emissiveIntensity = val;
      }
      for (let i = 0; i < st.pointLights.length; i++) {
        const pl = st.pointLights[i];
        pl.light.visible = true;
        pl.light.intensity = pl.day + (pl.night - pl.day) * nightBlend;
      }
    }

    // 5. Proximity-gate station RectAreaLights (visible stations <= 140m radius, strict global budget <= 8!)
    const MAX_ACTIVE_RECT_LIGHTS = 8;
    let activeRectBudget = 0;
    let closestIdx = -1;
    let closestDist = Infinity;

    if (camPos !== null) {
      for (let i = 0; i < stationRecords.length; i++) {
        const st = stationRecords[i];
        if (!st.visible || st.rectLights.length === 0) continue;
        const dist = Math.hypot(camPos.x - st.canopyWorldX, camPos.z - st.canopyWorldZ);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = i;
        }
      }
    }

    for (let i = 0; i < stationRecords.length; i++) {
      const st = stationRecords[i];
      if (!st.visible || st.rectLights.length === 0) continue;
      let shouldEnable = false;
      if (camPos !== null) {
        const dist = Math.hypot(camPos.x - st.canopyWorldX, camPos.z - st.canopyWorldZ);
        if (dist <= 140 && (i === closestIdx || activeRectBudget + st.rectLights.length <= MAX_ACTIVE_RECT_LIGHTS)) {
          shouldEnable = true;
        }
      } else {
        shouldEnable = i === 0;
      }

      for (let k = 0; k < st.rectLights.length; k++) {
        const rl = st.rectLights[k];
        if (shouldEnable && activeRectBudget < MAX_ACTIVE_RECT_LIGHTS) {
          rl.light.visible = true;
          rl.light.intensity = rl.day + (rl.night - rl.day) * nightBlend;
          activeRectBudget++;
        } else {
          rl.light.visible = false;
        }
      }
    }
  }

  function getInteractiveMeshes() {
    return interactiveMeshes;
  }

  function dispose() {
    for (let i = 0; i < tracker.length; i++) tracker[i]?.dispose?.();
    for (let i = 0; i < shared.geosToDispose.length; i++) shared.geosToDispose[i]?.dispose?.();
    for (let i = 0; i < shared.matsToDispose.length; i++) shared.matsToDispose[i]?.dispose?.();
  }

  return {
    group,
    stationGroups,
    colliders,
    pitStopZones,
    interactables,
    stationAnchors,
    getInteractiveMeshes,
    startPumping,
    stopPumping,
    updatePumpReadout,
    activateLovesApp,
    triggerInteractable,
    update,
    dispose,
  };
}

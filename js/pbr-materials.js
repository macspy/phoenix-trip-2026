/**
 * site/js/pbr-materials.js
 * AAA Procedural PBR Texture & Material Library for LA (Studio City) -> Phoenix 3D Open World
 * Target: Three.js r170 ESM (Browser + Headless Node.js compatible, 100% offline/procedural)
 *
 * Exports:
 *   - heightCanvasToNormalTexture(THREE, canvas, strength = 2.4, options = {})
 *   - createPBRMaterialLibrary(THREE, options = {})
 *
 * Features:
 *   - 100% deterministic seeded PRNG (mulberry32) & C2-continuous quintic periodic tileable FBM/Worley noise
 *   - Real 3x3 periodic Sobel height-to-tangent-space normal map synthesis (zero seams, zero NaNs)
 *   - Physically coupled Albedo (SRGBColorSpace), Normal (NoColorSpace), Roughness (NoColorSpace),
 *     Crevice/Joint Ambient Occlusion (NoColorSpace, channel = 0 for UV0), and optional Metalness /
 *     ClearcoatRoughness maps
 *   - Multi-scale anti-tiling synthesis (macro sun-fade/weathering + meso structure + micro grain)
 *   - Per-THREE WeakMap caching + VRAM-lean tiled variant reuse + clean dispose()
 *   - Lightweight 64x64 DataTexture fallback when running headless in Node.js (typeof document === 'undefined')
 */

const MATERIAL_NAMES = Object.freeze([
  'asphaltRoad',
  'asphaltLot',
  'concreteCurb',
  'concreteGarage',
  'stuccoDesert',
  'stuccoStudioCity',
  'sandstoneStriated',
  'redBrickMasonry',
  'splitFaceBlock',
  'brushedCopper',
  'brushedSteel',
  'darkBasalt',
  'darkGraphiteDash',
  'clearcoatGlass',
  'woodTimber'
]);

const LIBRARY_CACHE = new WeakMap();

// ============================================================================
// DETERMINISTIC PRNG & MATH HELPERS
// ============================================================================

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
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

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function clampByte(v) {
  return v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function quintic(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function fract(x) {
  return x - Math.floor(x);
}

function wrapInt(i, n) {
  const m = i % n;
  return m < 0 ? m + n : m;
}

function nearestPow2(v, minP = 64, maxP = 2048) {
  const clamped = clamp(Math.round(v), minP, maxP);
  let p = minP;
  while (p < maxP && p * 2 <= clamped * 1.41421356) {
    p *= 2;
  }
  return p;
}

function clampPow2Period(p, maxSize) {
  const target = clamp(Math.round(p), 1, maxSize);
  let pow = 1;
  while (pow * 2 <= target) pow *= 2;
  return pow;
}

function hashCell2D(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ============================================================================
// FAST SEAMLESS PERIODIC NOISE & TEXTURE SYNTHESIS PRIMITIVES
// ============================================================================

/**
 * Fast periodic bilinear upsample from srcSize x srcSize -> dstSize x dstSize (both powers of 2).
 */
function upsamplePeriodic(src, srcSize, dstSize) {
  const dst = new Float32Array(dstSize * dstSize);
  const mask = srcSize - 1;
  const scale = srcSize / dstSize;
  const x0 = new Int32Array(dstSize);
  const x1 = new Int32Array(dstSize);
  const fx = new Float32Array(dstSize);
  for (let x = 0; x < dstSize; x++) {
    const gx = x * scale;
    const ix = gx | 0;
    x0[x] = ix & mask;
    x1[x] = (ix + 1) & mask;
    fx[x] = gx - ix;
  }
  for (let y = 0; y < dstSize; y++) {
    const gy = y * scale;
    const iy = gy | 0;
    const fy = gy - iy;
    const r0 = (iy & mask) * srcSize;
    const r1 = ((iy + 1) & mask) * srcSize;
    const dstRow = y * dstSize;
    for (let x = 0; x < dstSize; x++) {
      const ix0 = x0[x];
      const ix1 = x1[x];
      const tx = fx[x];
      const v0 = src[r0 + ix0] + (src[r0 + ix1] - src[r0 + ix0]) * tx;
      const v1 = src[r1 + ix0] + (src[r1 + ix1] - src[r1 + ix0]) * tx;
      dst[dstRow + x] = v0 + (v1 - v0) * fy;
    }
  }
  return dst;
}

/**
 * Generates a 100% seamlessly tileable C2-continuous periodic FBM field in [0, 1].
 * Supports anisotropic periods (periodX != periodY) for brushed metals, sandstone strata,
 * broom-finished concrete, tire wear, and wood grain.
 */
function buildPeriodicFBM(size, opts = {}) {
  const {
    periodX = 4,
    periodY = 4,
    octaves = 5,
    persistence = 0.5,
    lacunarity = 2,
    seed = 1337,
    ridged = false
  } = opts;

  // Low-frequency fields (highest octave <= size / 4) synthesize identically at reduced
  // working resolution and upsample seamlessly, cutting 1024px boot time dramatically.
  const maxFreqX = periodX * Math.pow(lacunarity, Math.max(0, octaves - 1));
  const maxFreqY = periodY * Math.pow(lacunarity, Math.max(0, octaves - 1));
  const maxFreq = Math.max(maxFreqX, maxFreqY);
  let workSize = size;
  if (size >= 512 && maxFreq <= 64 && !ridged) {
    workSize = Math.min(size, Math.max(128, clampPow2Period(maxFreq * 4, size)));
  }

  const total = workSize * workSize;
  const out = new Float32Array(total);
  const rng = mulberry32(seed);

  let amp = 1.0;
  let ampSum = 0.0;
  let curPX = periodX;
  let curPY = periodY;

  const x0LUT = new Int32Array(workSize);
  const x1LUT = new Int32Array(workSize);
  const txLUT = new Float32Array(workSize);
  const y0LUT = new Int32Array(workSize);
  const y1LUT = new Int32Array(workSize);
  const tyLUT = new Float32Array(workSize);

  for (let oct = 0; oct < octaves; oct++) {
    const px = clampPow2Period(curPX, workSize);
    const py = clampPow2Period(curPY, workSize);
    const maskX = px - 1;
    const maskY = py - 1;

    const grid = new Float32Array(px * py);
    for (let i = 0; i < grid.length; i++) {
      grid[i] = rng();
    }

    const stepX = px / workSize;
    for (let x = 0; x < workSize; x++) {
      const fx = x * stepX;
      const ix = fx | 0;
      x0LUT[x] = ix & maskX;
      x1LUT[x] = (ix + 1) & maskX;
      txLUT[x] = quintic(fx - ix);
    }

    const stepY = py / workSize;
    for (let y = 0; y < workSize; y++) {
      const fy = y * stepY;
      const iy = fy | 0;
      y0LUT[y] = (iy & maskY) * px;
      y1LUT[y] = ((iy + 1) & maskY) * px;
      tyLUT[y] = quintic(fy - iy);
    }

    if (ridged) {
      for (let y = 0; y < workSize; y++) {
        const r0 = y0LUT[y];
        const r1 = y1LUT[y];
        const ty = tyLUT[y];
        const rowOff = y * workSize;
        for (let x = 0; x < workSize; x++) {
          const ix0 = x0LUT[x];
          const ix1 = x1LUT[x];
          const tx = txLUT[x];
          const g00 = grid[r0 + ix0];
          const g10 = grid[r0 + ix1];
          const g01 = grid[r1 + ix0];
          const g11 = grid[r1 + ix1];
          const v0 = g00 + (g10 - g00) * tx;
          const v1 = g01 + (g11 - g01) * tx;
          const n = v0 + (v1 - v0) * ty;
          const r = 1.0 - Math.abs(n * 2.0 - 1.0);
          out[rowOff + x] += r * r * amp;
        }
      }
    } else {
      for (let y = 0; y < workSize; y++) {
        const r0 = y0LUT[y];
        const r1 = y1LUT[y];
        const ty = tyLUT[y];
        const rowOff = y * workSize;
        for (let x = 0; x < workSize; x++) {
          const ix0 = x0LUT[x];
          const ix1 = x1LUT[x];
          const tx = txLUT[x];
          const g00 = grid[r0 + ix0];
          const g10 = grid[r0 + ix1];
          const g01 = grid[r1 + ix0];
          const g11 = grid[r1 + ix1];
          const v0 = g00 + (g10 - g00) * tx;
          const v1 = g01 + (g11 - g01) * tx;
          out[rowOff + x] += (v0 + (v1 - v0) * ty) * amp;
        }
      }
    }

    ampSum += amp;
    amp *= persistence;
    curPX *= lacunarity;
    curPY *= lacunarity;
  }

  const invSum = ampSum > 0 ? 1 / ampSum : 1;
  for (let i = 0; i < total; i++) {
    out[i] *= invSum;
  }
  return workSize === size ? out : upsamplePeriodic(out, workSize, size);
}

/**
 * Fast high-frequency Gaussian-like micro-grain field in [0, 1] (zero periodicity artifacts).
 */
function buildMicroGrain(size, seed) {
  const total = size * size;
  const out = new Float32Array(total);
  let s = (seed | 1) >>> 0;
  for (let i = 0; i < total; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const u1 = (s >>> 0) / 4294967296;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const u2 = (s >>> 0) / 4294967296;
    out[i] = (u1 + u2) * 0.5;
  }
  return out;
}

/**
 * Seamless periodic cellular (Worley / Voronoi) field on a torus.
 * Returns { f1, edge, cellVal } where f1 is nearest-center distance,
 * edge = f2 - f1 is crack/cell boundary distance, and cellVal is per-cell deterministic ID in [0, 1].
 */
function buildPeriodicWorley(size, cellsX, cellsY, seed, opts = {}) {
  const cxCount = clampPow2Period(cellsX, size);
  const cyCount = clampPow2Period(cellsY, size);
  const maskX = cxCount - 1;
  const maskY = cyCount - 1;
  const jitter = opts.jitter ?? 0.86;
  const wantEdge = Boolean(opts.edge);
  const wantCellVal = Boolean(opts.cellVal);

  const cellTotal = cxCount * cyCount;
  const ptX = new Float32Array(cellTotal);
  const ptY = new Float32Array(cellTotal);
  const cVal = wantCellVal ? new Float32Array(cellTotal) : null;
  const rng = mulberry32(seed);
  const halfOffset = (1 - jitter) * 0.5;

  for (let i = 0; i < cellTotal; i++) {
    ptX[i] = halfOffset + rng() * jitter;
    ptY[i] = halfOffset + rng() * jitter;
    if (cVal) cVal[i] = rng();
  }

  const total = size * size;
  const f1Arr = new Float32Array(total);
  const edgeArr = wantEdge ? new Float32Array(total) : null;
  const valArr = wantCellVal ? new Float32Array(total) : null;

  const scaleX = cxCount / size;
  const scaleY = cyCount / size;
  const cxMLUT = new Int32Array(size);
  const cx0LUT = new Int32Array(size);
  const cxPLUT = new Int32Array(size);
  const fxLUT = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const gx = x * scaleX;
    const ix = gx | 0;
    cxMLUT[x] = (ix - 1) & maskX;
    cx0LUT[x] = ix & maskX;
    cxPLUT[x] = (ix + 1) & maskX;
    fxLUT[x] = gx - ix;
  }

  if (!wantEdge) {
    for (let y = 0; y < size; y++) {
      const gy = y * scaleY;
      const iy = gy | 0;
      const fy = gy - iy;
      const rowOff = y * size;
      const cyM = ((iy - 1) & maskY) * cxCount;
      const cy0 = (iy & maskY) * cxCount;
      const cyP = ((iy + 1) & maskY) * cxCount;

      for (let x = 0; x < size; x++) {
        const fx = fxLUT[x];
        const cxM = cxMLUT[x];
        const cx0 = cx0LUT[x];
        const cxP = cxPLUT[x];

        let d1 = 9.0;
        let bestIdx = 0;
        let idx, dx, dy, dist;

        idx = cyM + cxM; dx = ptX[idx] - 1 - fx; dy = ptY[idx] - 1 - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }
        idx = cyM + cx0; dx = ptX[idx] - fx; dy = ptY[idx] - 1 - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }
        idx = cyM + cxP; dx = ptX[idx] + 1 - fx; dy = ptY[idx] - 1 - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }

        idx = cy0 + cxM; dx = ptX[idx] - 1 - fx; dy = ptY[idx] - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }
        idx = cy0 + cx0; dx = ptX[idx] - fx; dy = ptY[idx] - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }
        idx = cy0 + cxP; dx = ptX[idx] + 1 - fx; dy = ptY[idx] - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }

        idx = cyP + cxM; dx = ptX[idx] - 1 - fx; dy = ptY[idx] + 1 - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }
        idx = cyP + cx0; dx = ptX[idx] - fx; dy = ptY[idx] + 1 - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }
        idx = cyP + cxP; dx = ptX[idx] + 1 - fx; dy = ptY[idx] + 1 - fy; dist = dx * dx + dy * dy;
        if (dist < d1) { d1 = dist; bestIdx = idx; }

        const pIdx = rowOff + x;
        f1Arr[pIdx] = Math.sqrt(d1);
        if (valArr) valArr[pIdx] = cVal[bestIdx];
      }
    }
    return { f1: f1Arr, edge: null, cellVal: valArr };
  }

  for (let y = 0; y < size; y++) {
    const gy = y * scaleY;
    const iy = gy | 0;
    const fy = gy - iy;
    const rowOff = y * size;

    const cyM = ((iy - 1) & maskY) * cxCount;
    const cy0 = (iy & maskY) * cxCount;
    const cyP = ((iy + 1) & maskY) * cxCount;

    for (let x = 0; x < size; x++) {
      const fx = fxLUT[x];
      const cxM = cxMLUT[x];
      const cx0 = cx0LUT[x];
      const cxP = cxPLUT[x];

      let d1 = 9.0;
      let d2 = 9.0;
      let bestIdx = 0;

      // Unrolled 3x3 periodic neighbor check
      let idx, dx, dy, dist;

      // dy = -1
      idx = cyM + cxM; dx = ptX[idx] - 1 - fx; dy = ptY[idx] - 1 - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      idx = cyM + cx0; dx = ptX[idx] - fx; dy = ptY[idx] - 1 - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      idx = cyM + cxP; dx = ptX[idx] + 1 - fx; dy = ptY[idx] - 1 - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      // dy = 0
      idx = cy0 + cxM; dx = ptX[idx] - 1 - fx; dy = ptY[idx] - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      idx = cy0 + cx0; dx = ptX[idx] - fx; dy = ptY[idx] - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      idx = cy0 + cxP; dx = ptX[idx] + 1 - fx; dy = ptY[idx] - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      // dy = +1
      idx = cyP + cxM; dx = ptX[idx] - 1 - fx; dy = ptY[idx] + 1 - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      idx = cyP + cx0; dx = ptX[idx] - fx; dy = ptY[idx] + 1 - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      idx = cyP + cxP; dx = ptX[idx] + 1 - fx; dy = ptY[idx] + 1 - fy; dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; bestIdx = idx; } else if (dist < d2) { d2 = dist; }

      const r1 = Math.sqrt(d1);
      const pIdx = rowOff + x;
      f1Arr[pIdx] = r1;
      edgeArr[pIdx] = Math.sqrt(d2) - r1;
      if (valArr) valArr[pIdx] = cVal[bestIdx];
    }
  }

  return { f1: f1Arr, edge: edgeArr, cellVal: valArr };
}

/**
 * O(N) periodic separable box blur for deriving realistic micro-crevice ambient occlusion
 * from any heightfield.
 */
function periodicBoxBlur(src, size, radius) {
  const r = Math.max(1, Math.min(radius | 0, (size >> 1) - 1));
  const diam = r * 2 + 1;
  const invDiam = 1 / diam;
  const tmp = new Float32Array(size * size);
  const dst = new Float32Array(size * size);
  const isPow2 = (size & (size - 1)) === 0;
  const mask = size - 1;

  // Horizontal pass
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += src[row + (isPow2 ? (k & mask) : wrapInt(k, size))];
    }
    for (let x = 0; x < size; x++) {
      tmp[row + x] = sum * invDiam;
      const rem = isPow2 ? ((x - r) & mask) : wrapInt(x - r, size);
      const add = isPow2 ? ((x + r + 1) & mask) : wrapInt(x + r + 1, size);
      sum += src[row + add] - src[row + rem];
    }
  }

  // Vertical pass
  for (let x = 0; x < size; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += tmp[(isPow2 ? (k & mask) : wrapInt(k, size)) * size + x];
    }
    for (let y = 0; y < size; y++) {
      dst[y * size + x] = sum * invDiam;
      const rem = isPow2 ? ((y - r) & mask) : wrapInt(y - r, size);
      const add = isPow2 ? ((y + r + 1) & mask) : wrapInt(y + r + 1, size);
      sum += tmp[add * size + x] - tmp[rem * size + x];
    }
  }

  return dst;
}

/**
 * Smooths high-frequency pixel noise in a periodic heightfield (tent/Gaussian low-pass via
 * repeated separable periodic box passes) so Sobel normal maps never alias or moire at
 * oblique viewing angles while preserving 100% wrap-edge seamlessness.
 */
function smoothPeriodicHeight(height, size, passes = 1, radius = 1) {
  let cur = height;
  for (let p = 0; p < passes; p++) {
    cur = periodicBoxBlur(cur, size, radius);
  }
  return cur;
}

/**
 * Blends concavity-based crevice AO from the heightfield into an existing ao buffer.
 */
function mixHeightCreviceAO(ao, height, size, strength = 0.55, radiusScale = 1.0) {
  const radius = Math.max(2, Math.round((size / 96) * radiusScale));
  const blurred = periodicBoxBlur(height, size, radius);
  const total = size * size;
  for (let i = 0; i < total; i++) {
    const diff = blurred[i] - height[i]; // positive in recesses/cracks/joints
    if (diff > 0) {
      const occ = clamp01(1.0 - diff * strength * 2.8);
      ao[i] = clamp01(ao[i] * occ);
    }
  }
}

/**
 * Stamps a seamlessly wrapped organic wandering crack or tar-sealed seam across
 * height, roughness, ao, and albedo buffers.
 */
function stampPeriodicCrackPath(buffers, size, opts, rng) {
  const {
    startX = rng() * size,
    startY = rng() * size,
    angle = rng() * Math.PI * 2,
    steps = Math.round(size * 0.9),
    stepLen = Math.max(1.0, size / 512),
    turnJitter = 0.14,
    widthPx = Math.max(1.2, size * 0.0042),
    tarSeal = true,
    depth = 0.16,
    tarColor = [24, 26, 30],
    tarRoughness = 0.875,
    branchChance = 0.008,
    branchDepth = 0
  } = opts;

  const { albedo, height, roughness, ao } = buffers;
  let cx = startX;
  let cy = startY;
  let ang = angle;
  let angVel = 0;

  const halfR = Math.ceil(widthPx * 2.2);

  for (let s = 0; s < steps; s++) {
    const fade = Math.sin(clamp01(s / Math.max(1, steps - 1)) * Math.PI);
    const localW = widthPx * (0.45 + 0.65 * Math.pow(fade, 0.35));

    angVel = angVel * 0.78 + (rng() - 0.5) * turnJitter;
    ang += angVel;
    cx += Math.cos(ang) * stepLen;
    cy += Math.sin(ang) * stepLen;

    const ix0 = Math.floor(cx);
    const iy0 = Math.floor(cy);

    for (let dy = -halfR; dy <= halfR; dy++) {
      const py = wrapInt(iy0 + dy, size);
      const rowOff = py * size;
      const distY = (iy0 + dy) - cy;
      for (let dx = -halfR; dx <= halfR; dx++) {
        const distX = (ix0 + dx) - cx;
        const d = Math.hypot(distX, distY);
        if (d > localW * 2.1) continue;

        const px = wrapInt(ix0 + dx, size);
        const idx = rowOff + px;
        const tCore = 1.0 - smoothstep(0, localW * 0.72, d);
        const tSeal = 1.0 - smoothstep(localW * 0.45, localW * 1.95, d);

        if (tarSeal) {
          // Weathered matte-rubber tar ribbon: dark muted collar + gentle recessed seam
          const lip = smoothstep(localW * 0.35, localW * 0.95, d) * (1.0 - smoothstep(localW * 0.95, localW * 1.85, d));
          height[idx] = clamp01(height[idx] - tCore * depth * 0.55 + lip * 0.025);
          roughness[idx] = lerp(roughness[idx], tarRoughness, tSeal * 0.82);
          ao[idx] = Math.min(ao[idx], lerp(1.0, 0.52, tCore * 0.85));

          const o = idx << 2;
          const blend = tSeal * 0.78;
          albedo[o] = clampByte(lerp(albedo[o], tarColor[0], blend));
          albedo[o + 1] = clampByte(lerp(albedo[o + 1], tarColor[1], blend));
          albedo[o + 2] = clampByte(lerp(albedo[o + 2], tarColor[2], blend));
        } else {
          // Open hairline/stress crack
          height[idx] = clamp01(height[idx] - tCore * depth);
          roughness[idx] = lerp(roughness[idx], 0.94, tCore * 0.6);
          ao[idx] = Math.min(ao[idx], lerp(1.0, 0.25, tCore));
          const o = idx << 2;
          const dark = 1.0 - tCore * 0.55;
          albedo[o] = clampByte(albedo[o] * dark);
          albedo[o + 1] = clampByte(albedo[o + 1] * dark);
          albedo[o + 2] = clampByte(albedo[o + 2] * dark);
        }
      }
    }

    if (branchDepth < 2 && s > steps * 0.15 && s < steps * 0.85 && rng() < branchChance) {
      const forkSign = rng() < 0.5 ? -1 : 1;
      stampPeriodicCrackPath(
        buffers,
        size,
        {
          ...opts,
          startX: cx,
          startY: cy,
          angle: ang + forkSign * (0.45 + rng() * 0.65),
          steps: Math.round(steps * (0.25 + rng() * 0.35)),
          widthPx: widthPx * 0.72,
          branchChance: branchChance * 0.45,
          branchDepth: branchDepth + 1
        },
        rng
      );
    }
  }
}

/**
 * Stamps a soft periodic tire-turn arc (used on Central Station garage concrete deck).
 */
function stampPeriodicSkidArc(buffers, size, opts) {
  const {
    cx,
    cy,
    radius,
    startAng,
    sweepAng,
    bandW,
    opacity = 0.28,
    skidColor = [58, 59, 62]
  } = opts;

  const { albedo, roughness } = buffers;
  const steps = Math.max(48, Math.round(Math.abs(sweepAng) * radius * 1.4));
  const halfR = Math.ceil(bandW * 1.5);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const envelope = Math.sin(t * Math.PI);
    const a = startAng + sweepAng * t;
    const px0 = cx + Math.cos(a) * radius;
    const py0 = cy + Math.sin(a) * radius;
    const ix0 = Math.floor(px0);
    const iy0 = Math.floor(py0);

    for (let dy = -halfR; dy <= halfR; dy++) {
      const py = wrapInt(iy0 + dy, size);
      const rowOff = py * size;
      const distY = (iy0 + dy) - py0;
      for (let dx = -halfR; dx <= halfR; dx++) {
        const distX = (ix0 + dx) - px0;
        const d = Math.hypot(distX, distY);
        if (d > bandW) continue;
        const w = (1.0 - smoothstep(0, bandW, d)) * envelope * opacity;
        const px = wrapInt(ix0 + dx, size);
        const idx = rowOff + px;
        const o = idx << 2;
        albedo[o] = clampByte(lerp(albedo[o], skidColor[0], w * 0.32));
        albedo[o + 1] = clampByte(lerp(albedo[o + 1], skidColor[1], w * 0.32));
        albedo[o + 2] = clampByte(lerp(albedo[o + 2], skidColor[2], w * 0.32));
        roughness[idx] = lerp(roughness[idx], 0.83, w * 0.25);
      }
    }
  }
}

// ============================================================================
// TEXTURE PACKAGING & SOBEL HEIGHT-TO-NORMAL EXPORT
// ============================================================================

function configureTexture(THREE, tex, opts = {}) {
  const {
    srgb = false,
    anisotropy = 16,
    repeat = null,
    channel = null,
    flipY = true
  } = opts;

  if (THREE.RepeatWrapping !== undefined) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  if (THREE.LinearMipmapLinearFilter !== undefined) {
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  if (THREE.LinearFilter !== undefined) {
    tex.magFilter = THREE.LinearFilter;
  }
  if (srgb) {
    if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
  } else {
    if ('NoColorSpace' in THREE) tex.colorSpace = THREE.NoColorSpace;
  }
  if (typeof tex.flipY === 'boolean') {
    tex.flipY = flipY;
  }
  if (channel !== null && 'channel' in tex) {
    tex.channel = channel;
  }
  if (repeat) {
    const rx = Array.isArray(repeat) ? repeat[0] : (repeat.x ?? 1);
    const ry = Array.isArray(repeat) ? repeat[1] : (repeat.y ?? rx);
    if (tex.repeat && typeof tex.repeat.set === 'function') {
      tex.repeat.set(rx, ry);
    }
  }
  tex.needsUpdate = true;
  return tex;
}

function rgbaToTexture(THREE, rgba, width, height, opts = {}) {
  const forceData = Boolean(opts.forceDataTexture) || typeof document === 'undefined';
  if (!forceData) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imgData = ctx.createImageData(width, height);
      imgData.data.set(rgba);
      ctx.putImageData(imgData, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      return configureTexture(THREE, tex, opts);
    }
  }
  const dataCopy = rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const tex = new THREE.DataTexture(
    dataCopy,
    width,
    height,
    THREE.RGBAFormat
  );
  return configureTexture(THREE, tex, opts);
}

function scalarFieldToTexture(THREE, field, width, height, opts = {}) {
  const total = width * height;
  const rgba = new Uint8Array(total * 4);
  for (let i = 0; i < total; i++) {
    const v = Number.isFinite(field[i]) ? clampByte(field[i] * 255) : 128;
    const o = i << 2;
    rgba[o] = v;
    rgba[o + 1] = v;
    rgba[o + 2] = v;
    rgba[o + 3] = 255;
  }
  return rgbaToTexture(THREE, rgba, width, height, { ...opts, srgb: false });
}

function extractHeightBuffer(input, options = {}) {
  if (!input) {
    return { width: 2, height: 2, data: new Float32Array(4) };
  }

  // Case 1: HTMLCanvasElement / OffscreenCanvas / 2D canvas-like object
  if (typeof input.getContext === 'function' && input.width > 0 && input.height > 0) {
    const w = input.width | 0;
    const h = input.height | 0;
    const ctx = input.getContext('2d');
    const out = new Float32Array(w * h);
    if (ctx && typeof ctx.getImageData === 'function') {
      const pixels = ctx.getImageData(0, 0, w, h).data;
      const inv255 = 1 / 255;
      for (let i = 0; i < w * h; i++) {
        const o = i << 2;
        const lum = (0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2]) * inv255;
        out[i] = Number.isFinite(lum) ? lum : 0;
      }
    }
    return { width: w, height: h, data: out };
  }

  // Case 2: { width, height, data: Float32Array | Uint8ClampedArray | Uint8Array | Array }
  const w = Math.max(1, (input.width | 0) || 1);
  const h = Math.max(1, (input.height | 0) || 1);
  const src = input.data;
  const total = w * h;
  const out = new Float32Array(total);
  if (!src || !src.length) {
    return { width: w, height: h, data: out };
  }

  const isByteArray = (src instanceof Uint8ClampedArray) || (src instanceof Uint8Array);
  let invScale = (isByteArray || options.inputRange === '255') ? (1 / 255) : 1.0;

  if (!isByteArray && !(src instanceof Float32Array) && options.inputRange !== 'unit') {
    let maxAbs = 0;
    const probeLen = Math.min(src.length, 256);
    for (let i = 0; i < probeLen; i++) {
      const v = Math.abs(src[i]);
      if (Number.isFinite(v) && v > maxAbs) maxAbs = v;
    }
    if (maxAbs > 1.5) invScale = 1 / 255;
  }

  if (src.length >= total * 4) {
    for (let i = 0; i < total; i++) {
      const o = i << 2;
      const r = Number.isFinite(src[o]) ? src[o] : 0;
      const g = Number.isFinite(src[o + 1]) ? src[o + 1] : r;
      const b = Number.isFinite(src[o + 2]) ? src[o + 2] : r;
      out[i] = (0.299 * r + 0.587 * g + 0.114 * b) * invScale;
    }
  } else {
    const len = Math.min(total, src.length);
    for (let i = 0; i < len; i++) {
      const v = src[i];
      out[i] = Number.isFinite(v) ? v * invScale : 0;
    }
  }

  return { width: w, height: h, data: out };
}

/**
 * Converts a grayscale height canvas OR raw { width, height, data } height buffer into a
 * seamless tangent-space RGB normal map texture using a periodic 3x3 Sobel derivative kernel.
 *
 * Works cleanly in both browser (CanvasTexture) and headless Node.js (DataTexture).
 * Guaranteed zero NaNs.
 */
export function heightCanvasToNormalTexture(THREE, canvas, strength = 2.4, options = {}) {
  const { width: w, height: h, data: height } = extractHeightBuffer(canvas, options);
  const safeStrength = Number.isFinite(strength) ? strength : 2.4;
  // 3x3 Sobel weights sum to 4 across 2 pixels; 0.25 normalizes slope scale cleanly
  const scale = safeStrength * 0.25;
  const rgba = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const ym = (y === 0 ? h - 1 : y - 1) * w;
    const yc = y * w;
    const yp = (y === h - 1 ? 0 : y + 1) * w;

    for (let x = 0; x < w; x++) {
      const xm = x === 0 ? w - 1 : x - 1;
      const xp = x === w - 1 ? 0 : x + 1;

      const tl = height[ym + xm];
      const t = height[ym + x];
      const tr = height[ym + xp];
      const l = height[yc + xm];
      const r = height[yc + xp];
      const bl = height[yp + xm];
      const b = height[yp + x];
      const br = height[yp + xp];

      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      // OpenGL tangent-space (+X right, +Y up in UV with flipY=true, +Z out of surface)
      const dx = Number.isFinite(gx) ? -gx * scale : 0;
      const dy = Number.isFinite(gy) ? gy * scale : 0;
      const len = Math.hypot(dx, dy, 1);
      const invLen = (len > 0 && Number.isFinite(len)) ? 1 / len : 1;

      const nx = dx * invLen;
      const ny = dy * invLen;
      const nz = invLen;

      const o = (yc + x) << 2;
      rgba[o] = clampByte((nx * 0.5 + 0.5) * 255);
      rgba[o + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      rgba[o + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      rgba[o + 3] = 255;
    }
  }

  return rgbaToTexture(THREE, rgba, w, h, {
    srgb: false,
    anisotropy: options.anisotropy ?? 16,
    repeat: options.repeat ?? null,
    forceDataTexture: options.forceDataTexture,
    flipY: options.flipY ?? true
  });
}

// ============================================================================
// MATERIAL GENERATORS (ALL 15 AAA SOUTHWEST / F-150 / ARCHITECTURAL SURFACES)
// ============================================================================

function allocateBuffers(size) {
  const total = size * size;
  const ao = new Float32Array(total);
  ao.fill(1.0);
  return {
    albedo: new Uint8ClampedArray(total * 4),
    height: new Float32Array(total),
    roughness: new Float32Array(total),
    ao
  };
}

/**
 * 1. asphaltRoad (1024px)
 * Photographic Southern California / Arizona worn highway & Ventura Blvd asphalt:
 * deep weathered dark charcoal-slate base (rgb(48, 51, 56)) with organic macro repave/sun-fade
 * patches, distinct dark engine-drip & exhaust soot oil center-lane strip (u ≈ 0.50),
 * dual sun-polished / aggregate-exposed wheel tracks (u ≈ 0.25 & u ≈ 0.75), crisp non-glitter
 * granite/basalt micro-grain, matte tar-sealed cracks, subtle shoulder dust, and strict matte
 * roughness [0.87, 0.965] with 2-pass band-limited heightfield (zero specular shimmer or moire).
 */
function generateAsphaltRoad(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 4, octaves: 3, persistence: 0.55, seed: 10101 });
  const meso = buildPeriodicFBM(size, { periodX: 16, periodY: 16, octaves: 3, persistence: 0.50, seed: 10102 });
  const trackWarp = buildPeriodicFBM(size, { periodX: 4, periodY: 8, octaves: 3, persistence: 0.5, seed: 10103 });
  const micro = buildMicroGrain(size, 10104);
  const aggCells = Math.min(64, Math.max(16, size >> 4));
  const agg = buildPeriodicWorley(size, aggCells, aggCells, 10105, { cellVal: true });
  const finePeriod = Math.min(32, Math.max(8, size >> 5));
  const fineAgg = buildPeriodicFBM(size, { periodX: finePeriod, periodY: finePeriod, octaves: 2, persistence: 0.50, seed: 10106 });

  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const i = rowOff + x;
      const u = x / size;

      // Gently warped lane coordinates for authentic highway lane tonal structure
      const uJitter = u + (trackWarp[i] - 0.5) * 0.030;

      // Dual sun-polished / aggregate-exposed wheel tracks at u ≈ 0.25 & u ≈ 0.75
      const dLeft = Math.abs(uJitter - 0.25);
      const dRight = Math.abs(uJitter - 0.75);
      const wheelTrack = Math.max(
        1.0 - smoothstep(0.025, 0.115, dLeft),
        1.0 - smoothstep(0.025, 0.115, dRight)
      );

      // Distinct dark oil & exhaust-soot center-lane strip along u ≈ 0.50
      const dCenter = Math.abs(uJitter - 0.50);
      const oilStripCore = 1.0 - smoothstep(0.022, 0.125, dCenter);

      // Smooth band-limited crushed granite/basalt aggregate stones (crisp contrast, zero white glitter)
      const stoneA = 1.0 - smoothstep(0.18, 0.66, agg.f1[i]);
      const stoneB = fineAgg[i];
      const mineralVal = agg.cellVal[i];

      // Deep weathered dark charcoal-slate asphalt base rgb(48, 51, 56) + organic macro repave/sun-fade
      const sunFade = (macro[i] - 0.5) * 14;
      const repaveShift = (smoothstep(0.32, 0.68, macro[i]) - 0.5) * 6;
      const midVar = (meso[i] - 0.5) * 9;
      let r = 48 + sunFade + repaveShift + midVar;
      let g = 51 + sunFade * 0.98 + repaveShift * 0.96 + midVar * 0.98;
      let b = 56 + sunFade * 0.95 + repaveShift * 0.92 + midVar * 0.96;

      // Dual wheel tracks expose slightly lighter crushed mineral stone aggregate vs untouched bitumen
      r += wheelTrack * 9.5;
      g += wheelTrack * 9.5;
      b += wheelTrack * 9.0;

      // Crisp granite/basalt micro-grain flecks (stronger in tire-worn corridors, muted in oily center)
      const aggExposure = (1.0 + wheelTrack * 0.42) * (1.0 - oilStripCore * 0.35);
      const basaltFleck = mineralVal < 0.28 ? -6.5 * stoneA : (mineralVal > 0.72 ? 7.0 * stoneA : 0);
      const chipVar = ((mineralVal - 0.5) * 15 * stoneA + basaltFleck + (stoneB - 0.5) * 9) * aggExposure
        + (micro[i] - 0.5) * 8;
      r += chipVar;
      g += chipVar * 0.98;
      b += chipVar * 0.96;

      // Darken center-lane oil strip by ~22-28% with organic engine-drip & exhaust soot variation
      const oilDarken = oilStripCore * (0.235 + 0.06 * meso[i] + (micro[i] - 0.5) * 0.024);
      const oilMult = 1.0 - oilDarken;
      r *= oilMult;
      g *= oilMult * (1.0 - oilStripCore * 0.008);
      b *= oilMult * (1.0 - oilStripCore * 0.015);

      // Subtle roadside desert dust near shoulders (symmetric & periodic across u=0 / u=1)
      const uEdgeDist = Math.min(u, 1.0 - u);
      const shoulder = 1.0 - smoothstep(0.0, 0.075, uEdgeDist);
      if (shoulder > 0.01) {
        const dust = shoulder * (0.18 + 0.26 * meso[i]);
        r = lerp(r, 82, dust * 0.36);
        g = lerp(g, 77, dust * 0.36);
        b = lerp(b, 70, dust * 0.36);
      }

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Smooth band-limited heightfield (no single-pixel micro noise spikes -> zero moire!)
      const h = 0.48 + stoneA * 0.13 + (stoneB - 0.5) * 0.08 + (meso[i] - 0.5) * 0.10 - wheelTrack * 0.035;
      height[i] = clamp01(h);

      // Strict matte sun-baked asphalt roughness [0.87, 0.965] (zero glossy shimmer)
      let rough = 0.92 + (0.5 - meso[i]) * 0.045 + (micro[i] - 0.5) * 0.025;
      rough = lerp(rough, 0.888 + (micro[i] - 0.5) * 0.016, wheelTrack * 0.72);
      rough = lerp(rough, 0.876 + (micro[i] - 0.5) * 0.014, oilStripCore * 0.78);
      rough = lerp(rough, 0.96, shoulder * 0.52);
      roughness[i] = clamp(rough, 0.87, 0.965);

      ao[i] = clamp01(0.87 + stoneA * 0.10 + (stoneB - 0.5) * 0.04 - (1.0 - meso[i]) * 0.06 - oilStripCore * 0.05);
    }
  }

  // Stamp 4 subtle weathered matte-rubber tar-sealed highway cracks (seamless wrap)
  const rng = mulberry32(10199);
  for (let c = 0; c < 4; c++) {
    stampPeriodicCrackPath(
      buf,
      size,
      {
        startX: (0.12 + c * 0.24 + (rng() - 0.5) * 0.1) * size,
        startY: rng() * size,
        angle: (c % 2 === 0 ? Math.PI * 0.5 : 0.15) + (rng() - 0.5) * 0.6,
        steps: Math.round(size * (0.55 + rng() * 0.35)),
        widthPx: Math.max(1.2, size * (0.0028 + rng() * 0.0014)),
        tarSeal: true,
        depth: 0.14,
        tarColor: [24, 26, 30],
        tarRoughness: 0.875,
        branchChance: 0.008
      },
      rng
    );
  }

  // Enforce strict matte roughness floor [0.87, 0.965] across EVERY pixel including oil strip & tar cracks
  const total = size * size;
  for (let i = 0; i < total; i++) {
    roughness[i] = clamp(roughness[i], 0.87, 0.965);
  }

  // Band-limit heightmap via 2-pass periodic tent blur to eliminate oblique mipmap moire & glitter
  height.set(smoothPeriodicHeight(height, size, 2, Math.max(1, Math.round(size / 512))));
  mixHeightCreviceAO(ao, height, size, 0.44, 1.0);
  return {
    ...buf,
    normalStrength: 1.24,
    normalScale: 0.36,
    aoMapIntensity: 0.64,
    materialType: 'standard',
    materialProps: { metalness: 0.0, roughness: 1.0, envMapIntensity: 0.18 }
  };
}

/**
 * 2. asphaltLot (1024px)
 * Dry Southwest parking lot & gas station apron asphalt: grounded charcoal base (rgb(50, 52, 56))
 * matching asphaltRoad photographically, weathered mineral aggregate, dry oil-apron wear patina,
 * subtle sealed alligator cracks, strict matte roughness [0.87, 0.965], zero specular shimmer.
 */
function generateAsphaltLot(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 4, persistence: 0.52, seed: 20201 });
  const oilField = buildPeriodicFBM(size, { periodX: 4, periodY: 4, octaves: 4, persistence: 0.54, seed: 20202 });
  const aggCells = Math.min(64, Math.max(16, size >> 4));
  const coarseAgg = buildPeriodicWorley(size, aggCells, aggCells, 20204, { cellVal: true });
  const finePeriod = Math.min(32, Math.max(8, size >> 5));
  const fineAgg = buildPeriodicFBM(size, { periodX: finePeriod, periodY: finePeriod, octaves: 2, persistence: 0.50, seed: 20205 });
  const gatorWork = Math.min(size, 256);
  const alligatorRaw = buildPeriodicWorley(gatorWork, Math.min(8, gatorWork), Math.min(8, gatorWork), 20206, { edge: true });
  const alligatorEdge = gatorWork === size ? alligatorRaw.edge : upsamplePeriodic(alligatorRaw.edge, gatorWork, size);
  const micro = buildMicroGrain(size, 20207);

  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const i = rowOff + x;

      const stoneC = 1.0 - smoothstep(0.18, 0.68, coarseAgg.f1[i]);
      const stoneF = fineAgg[i];
      const cv = coarseAgg.cellVal[i];

      // Grounded weathered parking apron charcoal base rgb(50, 52, 56) matching asphaltRoad
      const m = (macro[i] - 0.5) * 14;
      let r = 50 + m;
      let g = 52 + m * 0.98;
      let b = 56 + m * 0.96;

      // Crisp dry granite/basalt aggregate micro-grain (zero bright white glitter specks)
      const chip = (cv - 0.5) * 16 * stoneC + (stoneF - 0.5) * 9 + (micro[i] - 0.5) * 7;
      r += chip;
      g += chip * 0.98;
      b += chip * 0.95;

      // Subtle desert dust in high-macro worn pockets
      const dustMask = smoothstep(0.64, 0.90, macro[i]) * 0.24;
      r = lerp(r, 82, dustMask);
      g = lerp(g, 77, dustMask);
      b = lerp(b, 70, dustMask);

      // Dry oil / fuel-apron grime wear stains (photographic dark soot patina, zero wet glare)
      const oilMask = smoothstep(0.64, 0.84, oilField[i]);
      if (oilMask > 0.001) {
        r = lerp(r, 31, oilMask * 0.54);
        g = lerp(g, 32, oilMask * 0.54);
        b = lerp(b, 35, oilMask * 0.54);
      }

      // Subtle weathered alligator crack network in localized aged zones
      const crackZone = smoothstep(0.58, 0.76, 1.0 - macro[i]);
      const gatorCrack = (1.0 - smoothstep(0.015, 0.055, alligatorEdge[i])) * crackZone;
      if (gatorCrack > 0.01) {
        r = lerp(r, 24, gatorCrack * 0.74);
        g = lerp(g, 25, gatorCrack * 0.74);
        b = lerp(b, 29, gatorCrack * 0.74);
      }

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Band-limited dry asphalt heightfield (no single-pixel micro noise or wet puddle seams)
      let h = 0.48 + stoneC * 0.14 + (stoneF - 0.5) * 0.08 + (macro[i] - 0.5) * 0.08;
      h -= gatorCrack * 0.12;
      height[i] = clamp01(h);

      // Strictly matte dry roughness [0.87, 0.965] with subtle dry oil/wear & dust variation
      let rough = 0.915 + (micro[i] - 0.5) * 0.03 + dustMask * 0.05;
      rough = lerp(rough, 0.876, oilMask * 0.65);
      rough = lerp(rough, 0.875, gatorCrack * 0.75);
      roughness[i] = clamp(rough, 0.87, 0.965);

      ao[i] = clamp01(0.87 + stoneC * 0.11 - gatorCrack * 0.34 - oilMask * 0.05);
    }
  }

  // Add 3 subtle matte-rubber wandering sealed lot cracks
  const rng = mulberry32(20299);
  for (let c = 0; c < 3; c++) {
    stampPeriodicCrackPath(
      buf,
      size,
      {
        startX: rng() * size,
        startY: rng() * size,
        angle: rng() * Math.PI * 2,
        steps: Math.round(size * 0.55),
        widthPx: Math.max(1.4, size * 0.0042),
        tarSeal: true,
        depth: 0.14,
        tarColor: [24, 26, 30],
        tarRoughness: 0.875,
        branchChance: 0.014
      },
      rng
    );
  }

  // Enforce strict matte roughness floor [0.87, 0.965] across every pixel
  const total = size * size;
  for (let i = 0; i < total; i++) {
    roughness[i] = clamp(roughness[i], 0.87, 0.965);
  }

  // Smooth heightmap via 2-pass periodic tent blur to eliminate oblique moire on large aprons
  height.set(smoothPeriodicHeight(height, size, 2, Math.max(1, Math.round(size / 512))));
  mixHeightCreviceAO(ao, height, size, 0.44, 1.0);
  return {
    ...buf,
    normalStrength: 1.25,
    normalScale: 0.36,
    aoMapIntensity: 0.62,
    materialType: 'standard',
    materialProps: {
      metalness: 0.0,
      roughness: 1.0,
      envMapIntensity: 0.18
    }
  };
}

/**
 * 3. concreteCurb (512px)
 * Realistic weathered Los Angeles concrete sidewalk & curb: sun-weathered warm-neutral base
 * (rgb(162, 158, 150)) with seamless slab-to-slab tonal variation, fine mineral aggregate
 * speckling, dark urban gutter grime/water-runoff & rubber tire-scuff patina along curb edge,
 * faint organic leaf-tannin/drip spots, broom grain, smoothly anti-aliased chamfered expansion
 * joints with rich crevice AO, and strict matte mineral roughness [0.83, 0.965].
 */
function generateConcreteCurb(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 4, persistence: 0.54, seed: 30301 });
  const broomY = Math.min(64, Math.max(16, size >> 3));
  const broom = buildPeriodicFBM(size, { periodX: 8, periodY: broomY, octaves: 3, persistence: 0.48, seed: 30302 });
  const poreCells = Math.min(32, Math.max(8, size >> 4));
  const pores = buildPeriodicWorley(size, poreCells, poreCells, 30303, { cellVal: true });
  const scuffNoise = buildPeriodicFBM(size, { periodX: 4, periodY: 16, octaves: 3, persistence: 0.54, seed: 30304 });
  const patinaSpots = buildPeriodicFBM(size, { periodX: 8, periodY: 8, octaves: 3, persistence: 0.56, seed: 30306 });
  const micro = buildMicroGrain(size, 30305);

  const jointW = 0.014;
  const bevelW = 0.036;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    const slabY = v < 0.5 ? 0 : 1;
    // Expansion joints at v = 0.0/1.0 and v = 0.5
    const dvJoint = Math.min(Math.abs(v - 0.5), Math.min(v, 1.0 - v));
    const vEdgeDist = Math.min(v, 1.0 - v);
    const edgeBand = 1.0 - smoothstep(0.0, 0.16, vEdgeDist);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = rowOff + x;
      const slabX = u < 0.5 ? 0 : 1;

      // Cross expansion joint at u = 0.5 (soft anti-aliased falloff -> zero dotted stipple)
      const duJoint = Math.min(Math.abs(u - 0.5), Math.min(u, 1.0 - u));
      const dJoint = Math.min(duJoint, dvJoint);
      const inJoint = 1.0 - smoothstep(jointW * 0.25, jointW * 1.35, dJoint);
      const inTrowelBand = 1.0 - smoothstep(jointW, bevelW * 2.2, dJoint);

      // Natural slab-to-slab tonal shift smoothly attenuated to 0 at joints (100% seamless wrap)
      const slabMask = smoothstep(jointW * 0.4, bevelW * 1.4, dJoint);
      const slabTone = (hashCell2D(slabX, slabY, 30377) - 0.5) * 14 * slabMask;

      // Subtle concrete aggregate pores & fine mineral sand/basalt speckling
      const poreMask = pores.cellVal[i] > 0.74 ? (1.0 - smoothstep(0.10, 0.30, pores.f1[i])) : 0;
      const aggSpeckle = (pores.cellVal[i] - 0.5) * 10 * (1.0 - inJoint);

      // Authentic weathered Los Angeles warm-neutral concrete sidewalk base rgb(162, 158, 150)
      const tone = (macro[i] - 0.5) * 20 + slabTone + aggSpeckle + (micro[i] - 0.5) * 8;
      let r = 162 + tone;
      let g = 158 + tone * 0.98;
      let b = 150 + tone * 0.94;

      // Fine broom groove highlight/shadow micro-banding
      const broomDelta = (broom[i] - 0.5) * 9 * (1.0 - inTrowelBand * 0.75);
      r += broomDelta;
      g += broomDelta;
      b += broomDelta;

      // Faint weathered urban drip / leaf-tannin sidewalk patina spots
      const spotMask = smoothstep(0.68, 0.86, patinaSpots[i]) * (0.35 + 0.65 * (1.0 - macro[i]));
      if (spotMask > 0.005) {
        r = lerp(r, 104, spotMask * 0.34);
        g = lerp(g, 98, spotMask * 0.34);
        b = lerp(b, 88, spotMask * 0.34);
      }

      // Deeper urban gutter soot & water-runoff stain along curb base edge
      const gutterGrime = edgeBand * (0.26 + 0.48 * smoothstep(0.32, 0.78, macro[i]));
      if (gutterGrime > 0.005) {
        r = lerp(r, 78, gutterGrime * 0.50);
        g = lerp(g, 76, gutterGrime * 0.50);
        b = lerp(b, 72, gutterGrime * 0.50);
      }

      // Rubber tire scuffing along curb edge
      const scuff = edgeBand * smoothstep(0.46, 0.80, scuffNoise[i]) * 0.60;
      if (scuff > 0.01) {
        r = lerp(r, 56, scuff);
        g = lerp(g, 55, scuff);
        b = lerp(b, 54, scuff);
      }

      // Smoothly darkened chamfered expansion joints & pores
      const crevice = clamp01(inJoint * 0.68 + poreMask * 0.24);
      r = lerp(r, 94, crevice * 0.62);
      g = lerp(g, 90, crevice * 0.62);
      b = lerp(b, 84, crevice * 0.62);

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Height: gentle broom texture + smooth chamfered joint bevel (zero harsh cliff aliasing)
      const bevelSlope = smoothstep(jointW * 0.35, bevelW, dJoint);
      let h = 0.60 + (broom[i] - 0.5) * 0.08 * (1.0 - inTrowelBand * 0.75) + (macro[i] - 0.5) * 0.08;
      h *= lerp(0.54, 1.0, bevelSlope);
      h -= poreMask * 0.10;
      height[i] = clamp01(h);

      // Strict matte mineral concrete roughness [0.83, 0.965] (zero plastic glare or shimmer)
      let rough = 0.885 + (micro[i] - 0.5) * 0.04 + (1.0 - broom[i]) * 0.045;
      rough = lerp(rough, 0.835, inTrowelBand * (1.0 - inJoint) * 0.60);
      rough = lerp(rough, 0.85, scuff * 0.50);
      rough = lerp(rough, 0.91, gutterGrime * 0.45 + spotMask * 0.30);
      rough = lerp(rough, 0.96, inJoint);
      roughness[i] = clamp(rough, 0.83, 0.965);

      ao[i] = clamp01(1.0 - inJoint * 0.48 - poreMask * 0.20 - gutterGrime * 0.14);
    }
  }

  height.set(smoothPeriodicHeight(height, size, 1, 1));
  mixHeightCreviceAO(ao, height, size, 0.46, 1.0);
  return {
    ...buf,
    normalStrength: 1.40,
    normalScale: 0.44,
    aoMapIntensity: 0.64,
    materialType: 'standard',
    materialProps: { metalness: 0.0, roughness: 1.0, envMapIntensity: 0.24 }
  };
}

/**
 * 4. concreteGarage (512px)
 * Central Station multi-level parking deck concrete: troweled slab swirl, softly anti-aliased
 * saw-cut control joints, subtle tire-turn skid arcs, dry oil patina & matte roughness.
 */
function generateConcreteGarage(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 4, persistence: 0.54, seed: 40401 });
  const swirl = buildPeriodicFBM(size, { periodX: 8, periodY: 8, octaves: 4, persistence: 0.50, seed: 40402 });
  const oil = buildPeriodicFBM(size, { periodX: 4, periodY: 4, octaves: 3, persistence: 0.54, seed: 40403 });
  const micro = buildMicroGrain(size, 40404);

  const sawW = 0.0085;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    const dv = Math.min(Math.abs(v - 0.5), Math.min(v, 1.0 - v));

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = rowOff + x;
      const du = Math.min(Math.abs(u - 0.5), Math.min(u, 1.0 - u));
      const dJoint = Math.min(du, dv);
      const sawCut = 1.0 - smoothstep(sawW * 0.20, sawW * 1.35, dJoint);

      // Power-trowel circular sheen swirl pattern (periodic trig swirl modulated by FBM)
      const angle = Math.atan2(Math.sin((v * 4) * Math.PI * 2), Math.cos((u * 4) * Math.PI * 2));
      const swirlBand = Math.sin(angle * 3.0 + swirl[i] * 9.0) * 0.5 + 0.5;

      // Cool structural architectural garage deck concrete
      const baseVar = (macro[i] - 0.5) * 22 + (swirlBand - 0.5) * 9 + (micro[i] - 0.5) * 7;
      let r = 148 + baseVar;
      let g = 149 + baseVar;
      let b = 151 + baseVar * 1.02;

      // Subtle dry oil drip patina in parking stalls
      const oilPatch = smoothstep(0.68, 0.85, oil[i]);
      if (oilPatch > 0.001) {
        r = lerp(r, 76, oilPatch * 0.55);
        g = lerp(g, 73, oilPatch * 0.55);
        b = lerp(b, 69, oilPatch * 0.55);
      }

      // Fine dusty crevices near saw-cut joints
      const jointDust = (1.0 - smoothstep(sawW, sawW * 5.0, dJoint)) * (0.3 + 0.5 * swirl[i]);
      r = lerp(r, 128, jointDust * 0.30);
      g = lerp(g, 124, jointDust * 0.30);
      b = lerp(b, 118, jointDust * 0.30);

      // Smoothly anti-aliased saw-cut control joints (no black dotted aliasing at oblique views)
      r = lerp(r, 96, sawCut * 0.54);
      g = lerp(g, 96, sawCut * 0.54);
      b = lerp(b, 98, sawCut * 0.54);

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Height: smooth power-trowel undulation + softly anti-aliased saw-cut recess
      let h = 0.64 + (swirlBand - 0.5) * 0.05 + (macro[i] - 0.5) * 0.07;
      h -= sawCut * 0.16;
      height[i] = clamp01(h);

      // Matte architectural garage concrete roughness strictly >= 0.825 (0.825-0.96)
      let rough = 0.85 + (0.5 - swirlBand) * 0.04 + (macro[i] - 0.5) * 0.04 + (micro[i] - 0.5) * 0.02;
      rough = lerp(rough, 0.905, jointDust * 0.6);
      rough = lerp(rough, 0.825, oilPatch * 0.7);
      rough = lerp(rough, 0.955, sawCut);
      roughness[i] = clamp(rough, 0.825, 0.96);

      ao[i] = clamp01(1.0 - sawCut * 0.42 - jointDust * 0.10);
    }
  }

  // Stamp subtle curved tire-turn skid arcs across the parking deck
  stampPeriodicSkidArc(buf, size, {
    cx: size * 0.18, cy: size * 0.22, radius: size * 0.34,
    startAng: 0.2, sweepAng: 1.15, bandW: Math.max(2.0, size * 0.022), opacity: 0.30
  });
  stampPeriodicSkidArc(buf, size, {
    cx: size * 0.18, cy: size * 0.22, radius: size * 0.44,
    startAng: 0.25, sweepAng: 1.05, bandW: Math.max(2.0, size * 0.020), opacity: 0.24
  });
  stampPeriodicSkidArc(buf, size, {
    cx: size * 0.85, cy: size * 0.78, radius: size * 0.30,
    startAng: 3.3, sweepAng: 0.95, bandW: Math.max(1.8, size * 0.018), opacity: 0.22
  });

  // Subtle hairline curing crack
  const rng = mulberry32(40499);
  stampPeriodicCrackPath(
    buf,
    size,
    {
      startX: size * 0.32, startY: size * 0.14, angle: 0.9,
      steps: Math.round(size * 0.42), widthPx: Math.max(1.0, size * 0.0024),
      tarSeal: false, depth: 0.12, branchChance: 0.007
    },
    rng
  );

  const total = size * size;
  for (let i = 0; i < total; i++) {
    roughness[i] = clamp(roughness[i], 0.825, 0.96);
  }

  height.set(smoothPeriodicHeight(height, size, 1, 1));
  mixHeightCreviceAO(ao, height, size, 0.38, 1.0);
  return {
    ...buf,
    normalStrength: 1.30,
    normalScale: 0.42,
    aoMapIntensity: 0.58,
    materialType: 'standard',
    materialProps: { metalness: 0.0, roughness: 1.0, envMapIntensity: 0.34 }
  };
}

/**
 * 5. stuccoDesert (1024px)
 * Photographic sun-baked Sonoran / Phoenix adobe plaster: earthier muted warm limestone-sand /
 * weathered adobe ochre (rgb(188, 166, 138)), rich tonal depth in skip-trowel pockets,
 * monsoon-runoff vertical weathering streaks & base dust splash patina, crisp anti-aliased
 * Sobel trowel relief, and strict matte roughness [0.82, 0.97] (zero plastic sheen).
 */
function generateStuccoDesert(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 4, persistence: 0.56, seed: 50501 });
  const trowelA = buildPeriodicFBM(size, { periodX: 8, periodY: 16, octaves: 4, persistence: 0.55, seed: 50502 });
  const trowelB = buildPeriodicFBM(size, { periodX: 16, periodY: 8, octaves: 4, persistence: 0.52, seed: 50503, ridged: true });
  const sandGrit = buildPeriodicFBM(size, { periodX: 64, periodY: 64, octaves: 3, persistence: 0.58, seed: 50504 });
  const dripNoise = buildPeriodicFBM(size, { periodX: 32, periodY: 4, octaves: 3, persistence: 0.54, seed: 50505 });
  const micro = buildMicroGrain(size, 50506);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;

    // Seamless periodic monsoon-runoff vertical weathering & base dust splash bands (peaks at v=0/1)
    const cosV = Math.cos(v * Math.PI);
    const cos2 = cosV * cosV;
    const verticalWeather = cos2 * cos2; // cos^4: reaches naturally from eaves & base
    const baseSplash = verticalWeather * verticalWeather; // cos^8: grounded splash dust

    for (let x = 0; x < size; x++) {
      const i = rowOff + x;

      // Skip-trowel plaster relief: broad raised flats separated by recessed sand pockets
      const trowelFlat = smoothstep(0.38, 0.64, trowelA[i] * 0.65 + trowelB[i] * 0.35);
      const pocket = 1.0 - trowelFlat;

      // Photographic sun-baked Arizona desert stucco: muted warm limestone-sand / weathered adobe ochre
      const ochreMottle = (macro[i] - 0.5) * 24;
      const terraShift = smoothstep(0.56, 0.86, trowelA[i]) * 7;
      let r = 188 + ochreMottle + terraShift + (sandGrit[i] - 0.5) * 14 + (micro[i] - 0.5) * 9;
      let g = 166 + ochreMottle * 0.90 + terraShift * 0.42 + (sandGrit[i] - 0.5) * 12 + (micro[i] - 0.5) * 8;
      let b = 138 + ochreMottle * 0.78 - terraShift * 0.10 + (sandGrit[i] - 0.5) * 10 + (micro[i] - 0.5) * 7;

      // Richer tonal depth & dusty mineral accumulation in recessed skip-trowel valleys
      r -= pocket * 18;
      g -= pocket * 17;
      b -= pocket * 15;

      // Deeper monsoon-runoff vertical weathering streaks
      const drip = verticalWeather * smoothstep(0.42, 0.80, dripNoise[i]) * 0.48;
      if (drip > 0.005) {
        r = lerp(r, 124, drip);
        g = lerp(g, 106, drip);
        b = lerp(b, 85, drip);
      }

      // Grounded base dust splash patina
      const splash = baseSplash * (0.25 + 0.55 * macro[i]) * 0.34;
      if (splash > 0.004) {
        r = lerp(r, 146, splash);
        g = lerp(g, 129, splash);
        b = lerp(b, 106, splash);
      }

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Height: crisp hand-troweled flats + silica sand relief
      const h = 0.34 + trowelFlat * 0.34 + sandGrit[i] * 0.14 + (trowelB[i] - 0.5) * 0.08 + (micro[i] - 0.5) * 0.012;
      height[i] = clamp01(h);

      // Roughness: strict matte sun-baked desert stucco [0.82, 0.97] (zero plastic sheen)
      let rough = lerp(0.955, 0.835, trowelFlat) + (micro[i] - 0.5) * 0.03 + drip * 0.05 + splash * 0.04;
      roughness[i] = clamp(rough, 0.822, 0.97);

      ao[i] = clamp01(0.83 + trowelFlat * 0.17 - drip * 0.18 - splash * 0.10);
    }
  }

  // Faint settlement hairline craze crack
  const rng = mulberry32(50599);
  stampPeriodicCrackPath(
    buf,
    size,
    {
      startX: size * 0.64, startY: size * 0.28, angle: 1.4,
      steps: Math.round(size * 0.35), widthPx: Math.max(0.8, size * 0.0018),
      tarSeal: false, depth: 0.14, branchChance: 0.006
    },
    rng
  );

  const total = size * size;
  for (let i = 0; i < total; i++) {
    roughness[i] = clamp(roughness[i], 0.822, 0.97);
  }

  height.set(smoothPeriodicHeight(height, size, 1, 1));
  mixHeightCreviceAO(ao, height, size, 0.48, 1.0);
  return {
    ...buf,
    normalStrength: 1.85,
    normalScale: 0.66,
    aoMapIntensity: 0.62,
    materialType: 'standard',
    materialProps: { metalness: 0.0, roughness: 1.0, envMapIntensity: 0.26 }
  };
}

/**
 * 6. stuccoStudioCity (512px)
 * Authentic weathered Southern California Ventura Blvd sand-float stucco: grounded warm
 * travertine-limestone / weathered oat-cream base (rgb(200, 192, 179)), seamless periodic
 * eaves/base splash weathering, natural sand-float relief, subtle hairline settling texture,
 * and strict matte mineral roughness [0.83, 0.96] (zero plastic shimmer).
 */
function generateStuccoStudioCity(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 4, persistence: 0.54, seed: 60601 });
  const floatWave = buildPeriodicFBM(size, { periodX: 8, periodY: 8, octaves: 3, persistence: 0.52, seed: 60602 });
  const sandPeriod = Math.min(32, Math.max(16, size >> 4));
  const sand = buildPeriodicFBM(size, { periodX: sandPeriod, periodY: sandPeriod, octaves: 3, persistence: 0.52, seed: 60603 });
  const dripNoise = buildPeriodicFBM(size, { periodX: 32, periodY: 4, octaves: 3, persistence: 0.54, seed: 60605 });
  const micro = buildMicroGrain(size, 60604);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    // Seamless periodic eaves/base splash weathering (peaks smoothly at v=0 & v=1)
    const verticalWeather = Math.pow(Math.cos(v * Math.PI), 6);

    for (let x = 0; x < size; x++) {
      const i = rowOff + x;
      const m = (macro[i] - 0.5) * 16 + (floatWave[i] - 0.5) * 9;
      const grit = (sand[i] - 0.5) * 9 + (micro[i] - 0.5) * 6;

      // Grounded weathered SoCal travertine-limestone / oat-cream plaster rgb(200, 192, 179)
      let r = 200 + m + grit;
      let g = 192 + m * 0.96 + grit * 0.96;
      let b = 179 + m * 0.90 + grit * 0.92;

      // Subtle eaves & sidewalk-base splash weathering streaks
      const drip = verticalWeather * (0.18 + 0.52 * smoothstep(0.42, 0.82, dripNoise[i])) * 0.42;
      if (drip > 0.004) {
        r = lerp(r, 148, drip);
        g = lerp(g, 140, drip);
        b = lerp(b, 128, drip);
      }

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Natural sand-float relief (smoothed so sunlit walls stay clean & matte)
      height[i] = clamp01(0.50 + (floatWave[i] - 0.5) * 0.16 + (sand[i] - 0.5) * 0.19 + (micro[i] - 0.5) * 0.015);
      roughness[i] = clamp(0.87 + (0.5 - floatWave[i]) * 0.065 + (micro[i] - 0.5) * 0.03 + drip * 0.05, 0.83, 0.96);
      ao[i] = clamp01(0.90 + (sand[i] - 0.5) * 0.09 - drip * 0.16);
    }
  }

  // Subtle hairline settling texture (seamless periodic wrap)
  const rng = mulberry32(60699);
  stampPeriodicCrackPath(
    buf,
    size,
    {
      startX: size * 0.28, startY: size * 0.62, angle: 1.75,
      steps: Math.round(size * 0.30), widthPx: Math.max(0.8, size * 0.0018),
      tarSeal: false, depth: 0.10, branchChance: 0.005
    },
    rng
  );

  const total = size * size;
  for (let i = 0; i < total; i++) {
    roughness[i] = clamp(roughness[i], 0.83, 0.96);
  }

  height.set(smoothPeriodicHeight(height, size, 1, 1));
  mixHeightCreviceAO(ao, height, size, 0.40, 0.90);
  return {
    ...buf,
    normalStrength: 1.60,
    normalScale: 0.48,
    aoMapIntensity: 0.54,
    materialType: 'standard',
    materialProps: { metalness: 0.0, roughness: 1.0, envMapIntensity: 0.26 }
  };
}

/**
 * 7. sandstoneStriated (1024px)
 * Photographic Grand Canyon / Phoenix architectural stratified sandstone:
 * muted earthy mineral strata (buff, sandstone ochre, desert terracotta, dusty travertine,
 * burnt umber, canyon rose-taupe, honey limestone), deep ashlar joints with natural weathered
 * dry-stack mortar (rgb(112, 100, 86)), crisp mineral micro-grain, and strict matte roughness [0.82, 0.97].
 */
function generateSandstoneStriated(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const warpY = buildPeriodicFBM(size, { periodX: 4, periodY: 4, octaves: 4, persistence: 0.54, seed: 70701 });
  const strataFine = buildPeriodicFBM(size, { periodX: 4, periodY: 64, octaves: 4, persistence: 0.56, seed: 70702 });
  const chisel = buildPeriodicFBM(size, { periodX: 16, periodY: 32, octaves: 4, persistence: 0.55, seed: 70703, ridged: true });
  const grain = buildPeriodicFBM(size, { periodX: 64, periodY: 64, octaves: 3, persistence: 0.56, seed: 70704 });
  const micro = buildMicroGrain(size, 70705);

  // Authentic photographic Arizona / Grand Canyon geological strata color stops
  const palette = [
    [190, 168, 140], // muted earthy mineral buff
    [172, 140, 108], // natural warm sandstone ochre
    [152, 108, 84],  // weathered desert terracotta
    [196, 180, 156], // dusty pale travertine
    [138, 106, 82],  // mineral burnt umber
    [164, 132, 114], // muted canyon rose-taupe
    [180, 156, 126]  // weathered honey limestone
  ];

  // Ashlar stone course layout (6 horizontal courses, varying block counts per course -> seamless!)
  const courses = 6;
  const colsPerRow = [3, 4, 3, 2, 4, 3];
  const rowOffsets = [0.0, 0.37, 0.18, 0.62, 0.11, 0.53];
  const jointH = 0.0085;
  const jointV = 0.0075;
  const bevelDist = 0.020;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;

    const coursePos = v * courses;
    const rowIdx = Math.floor(coursePos) % courses;
    const localV = fract(coursePos);
    const cols = colsPerRow[rowIdx];
    const rOff = rowOffsets[rowIdx];

    // Distance to horizontal mortar seam in normalized UV units
    const distH = Math.min(localV, 1.0 - localV) / courses;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = rowOff + x;

      const shiftedU = fract(u + rOff);
      const colPos = shiftedU * cols;
      const colIdx = Math.floor(colPos) % cols;
      const localU = fract(colPos);
      const distV = Math.min(localU, 1.0 - localU) / cols;

      // Per-block deterministic quarry variation (shifts strata phase & slight tone per block!)
      const blockSeed = hashCell2D(colIdx, rowIdx, 70777);
      const blockShift = (blockSeed - 0.5) * 0.42;
      const blockTint = (hashCell2D(colIdx + 17, rowIdx + 31, 70789) - 0.5) * 18;

      // Subtle hand-chiseled irregularity along ashlar edges
      const edgeJitter = (chisel[i] - 0.5) * 0.0045;
      const dH = distH + edgeJitter;
      const dV = distV + edgeJitter;
      const dEdge = Math.min(dH, dV);

      const inJoint = 1.0 - smoothstep(jointV * 0.45, jointH, dEdge);
      const bevel = smoothstep(jointH * 0.65, bevelDist, dEdge);

      // Sedimentary geological strata wave (domain-warped horizontal bands)
      const strataCoord = v * 9.0 + (warpY[i] - 0.5) * 0.85 + blockShift + (strataFine[i] - 0.5) * 0.25;
      const bandT = fract(strataCoord) * palette.length;
      const idx0 = Math.floor(bandT) % palette.length;
      const idx1 = (idx0 + 1) % palette.length;
      const fracT = smoothstep(0.0, 1.0, fract(bandT));

      let r = lerp(palette[idx0][0], palette[idx1][0], fracT);
      let g = lerp(palette[idx0][1], palette[idx1][1], fracT);
      let b = lerp(palette[idx0][2], palette[idx1][2], fracT);

      // Fine sedimentary lamination lines & crisp mineral micro-grain
      const lam = (strataFine[i] - 0.5) * 22 + (grain[i] - 0.5) * 16 + (micro[i] - 0.5) * 13 + blockTint;
      r += lam;
      g += lam * 0.91;
      b += lam * 0.82;

      // Subtle dusty highlight on chiseled edges
      const edgeWear = (1.0 - bevel) * (1.0 - inJoint) * 10;
      r += edgeWear;
      g += edgeWear * 0.92;
      b += edgeWear * 0.84;

      // Deeper natural weathered dry-stack mortar recess rgb(112, 100, 86)
      const mGrain = (grain[i] - 0.5) * 12 + (micro[i] - 0.5) * 7;
      r = lerp(r, 112 + mGrain, inJoint * 0.92);
      g = lerp(g, 100 + mGrain * 0.92, inJoint * 0.92);
      b = lerp(b, 86 + mGrain * 0.84, inJoint * 0.92);

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Height: raised ashlar block face + sedimentary bedding ledges + deeper chiseled joint recess
      const blockRelief = 0.58 + (blockSeed - 0.5) * 0.08 + (strataFine[i] - 0.5) * 0.14 + (chisel[i] - 0.5) * 0.15 + (grain[i] - 0.5) * 0.08 + (micro[i] - 0.5) * 0.01;
      const h = lerp(0.12, blockRelief, bevel);
      height[i] = clamp01(h);

      // Roughness: raw matte sandstone strictly [0.82, 0.97] (zero specular shimmer)
      let rough = 0.875 + (0.5 - chisel[i]) * 0.065 + (micro[i] - 0.5) * 0.03;
      rough = lerp(rough, 0.965, inJoint);
      roughness[i] = clamp(rough, 0.822, 0.97);

      ao[i] = clamp01(lerp(0.22, 1.0, smoothstep(jointH * 0.4, bevelDist * 1.2, dEdge)) - (1.0 - strataFine[i]) * 0.08);
    }
  }

  height.set(smoothPeriodicHeight(height, size, 1, 1));
  mixHeightCreviceAO(ao, height, size, 0.56, 1.1);
  return {
    ...buf,
    normalStrength: 2.15,
    normalScale: 0.76,
    aoMapIntensity: 0.78,
    materialType: 'standard',
    materialProps: { metalness: 0.0, roughness: 1.0, envMapIntensity: 0.24 }
  };
}

/**
 * 8. redBrickMasonry (1024px)
 * Authentic photographic kiln-fired clay brick: richer crimson-iron, earthy weathered
 * terracotta & dark clinker contrast, weathered natural grey-sand lime mortar (rgb(150, 143, 132)),
 * subtle urban soot & mineral efflorescence, strong Sobel depth & crevice AO, and strict matte
 * roughness [0.82, 0.98] (zero specular shimmer).
 */
function generateRedBrickMasonry(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 4, persistence: 0.55, seed: 80801 });
  const clay = buildPeriodicFBM(size, { periodX: 16, periodY: 32, octaves: 4, persistence: 0.55, seed: 80802 });
  const mortarGrain = buildPeriodicFBM(size, { periodX: 64, periodY: 64, octaves: 3, persistence: 0.58, seed: 80803 });
  const efflor = buildPeriodicFBM(size, { periodX: 4, periodY: 4, octaves: 4, persistence: 0.55, seed: 80804 });
  const micro = buildMicroGrain(size, 80805);

  // Classic American modular running-bond: 8 courses high x 4 stretchers wide (2:1 brick aspect!)
  const rows = 8;
  const cols = 4;
  const mortarH = 0.085; // fraction of one course height
  const mortarV = 0.042; // fraction of one brick length
  const bevelH = 0.155;
  const bevelV = 0.075;

  const brickPalette = [
    [136, 62, 48], // kiln-fired crimson-iron clay
    [118, 52, 42], // deep heritage red brick
    [148, 76, 56], // earthy weathered terracotta
    [96, 44, 38],  // dark iron-oxide brick
    [126, 58, 44], // Southwest kiln red clay
    [84, 42, 38]   // dark clinker accent brick
  ];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    const fy = v * rows;
    const row = Math.floor(fy) % rows;
    const lv = fract(fy);

    const stagger = (row & 1) === 1 ? 0.5 : 0.0;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = rowOff + x;
      const fx = fract(u + stagger / cols) * cols;
      const col = Math.floor(fx) % cols;
      const lu = fract(fx);

      // Chipped tumbled clay brick edge irregularity
      const chip = (clay[i] - 0.5) * 0.032 + (micro[i] - 0.5) * 0.012;
      const dV = Math.min(lv, 1.0 - lv) + chip;
      const dU = Math.min(lu, 1.0 - lu) + chip * 0.5;

      const maskH = smoothstep(mortarH * 0.5, bevelH, dV);
      const maskU = smoothstep(mortarV * 0.5, bevelV, dU);
      const brickMask = maskH * maskU;
      const inMortar = 1.0 - smoothstep(mortarH * 0.35, mortarH * 0.92, dV) * smoothstep(mortarV * 0.35, mortarV * 0.92, dU);

      // Per-brick deterministic kiln variation
      const bRand = hashCell2D(col, row, 80811);
      const bShift = (hashCell2D(col + 13, row + 7, 80823) - 0.5) * 18;
      const bTilt = (hashCell2D(col + 29, row + 19, 80837) - 0.5) * 0.10;
      const pIdx = Math.min(brickPalette.length - 1, Math.floor(bRand * brickPalette.length));
      const pal = brickPalette[pIdx];

      // Kiln-fired clay face with subtle scorched edge darkening & wire-cut striations
      const edgeBurn = (1.0 - smoothstep(0.08, 0.28, Math.min(dV, dU * 2.0))) * 15;
      const clayTex = (clay[i] - 0.5) * 22 + (micro[i] - 0.5) * 13 + (macro[i] - 0.5) * 16;
      let br = pal[0] + bShift + clayTex - edgeBurn;
      let bg = pal[1] + bShift * 0.65 + clayTex * 0.68 - edgeBurn * 0.7;
      let bb = pal[2] + bShift * 0.52 + clayTex * 0.56 - edgeBurn * 0.6;

      // Authentic subtle mineral efflorescence salt bloom on select bricks
      const effMask = smoothstep(0.71, 0.89, efflor[i]) * (bRand > 0.35 ? 0.36 : 0.10);
      if (effMask > 0.01) {
        br = lerp(br, 192, effMask);
        bg = lerp(bg, 186, effMask);
        bb = lerp(bb, 176, effMask);
      }

      // Authentic subtle urban soot weathering patches
      const soot = smoothstep(0.65, 0.90, 1.0 - macro[i]) * 0.28;
      br *= (1.0 - soot);
      bg *= (1.0 - soot);
      bb *= (1.0 - soot);

      // Weathered natural grey-sand lime mortar rgb(150, 143, 132)
      const mNoise = (mortarGrain[i] - 0.5) * 22 + (micro[i] - 0.5) * 12 + (macro[i] - 0.5) * 14;
      const mSoot = 1.0 - soot * 0.55;
      const mr = (150 + mNoise) * mSoot;
      const mg = (143 + mNoise * 0.96) * mSoot;
      const mb = (132 + mNoise * 0.92) * mSoot;

      const r = lerp(mr, br, 1.0 - inMortar);
      const g = lerp(mg, bg, 1.0 - inMortar);
      const b = lerp(mb, bb, 1.0 - inMortar);

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Height: proud bricks with individual thickness variation, deeply recessed concave mortar
      const brickH = 0.76 + bTilt + (clay[i] - 0.5) * 0.12 + (micro[i] - 0.5) * 0.01;
      const mortarHVal = 0.16 + (mortarGrain[i] - 0.5) * 0.08 + (micro[i] - 0.5) * 0.01;
      height[i] = clamp01(lerp(mortarHVal, brickH, brickMask));

      // Roughness: strict matte kiln-fired clay brick [0.82, 0.98] & weathered lime mortar
      const isClinker = pIdx === 3 || pIdx === 5;
      let bRough = (isClinker ? 0.835 : 0.885) + (0.5 - clay[i]) * 0.065 + (micro[i] - 0.5) * 0.03 + effMask * 0.07;
      const mRough = 0.955 + (micro[i] - 0.5) * 0.025;
      roughness[i] = clamp(lerp(mRough, bRough, 1.0 - inMortar), 0.822, 0.98);

      ao[i] = clamp01(lerp(0.24, 1.0, smoothstep(0.05, 0.85, brickMask)));
    }
  }

  height.set(smoothPeriodicHeight(height, size, 1, 1));
  mixHeightCreviceAO(ao, height, size, 0.60, 1.0);
  return {
    ...buf,
    normalStrength: 2.40,
    normalScale: 0.82,
    aoMapIntensity: 0.80,
    materialType: 'standard',
    materialProps: { metalness: 0.0, roughness: 1.0, envMapIntensity: 0.24 }
  };
}

/**
 * 9. splitFaceBlock (512px)
 * Architectural split-face CMU concrete masonry block: rough fractured stone-like face relief,
 * crisp mortar joints, commercial Southwest retail look (Costco / Love's wainscot).
 */
function generateSplitFaceBlock(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 3, persistence: 0.52, seed: 90901 });
  const fracture = buildPeriodicFBM(size, { periodX: 16, periodY: 16, octaves: 4, persistence: 0.58, seed: 90902, ridged: true });
  const rocks = buildPeriodicWorley(size, Math.min(32, size), Math.min(32, size), 90903, { edge: true, cellVal: true });
  const grit = buildPeriodicFBM(size, { periodX: 64, periodY: 64, octaves: 3, persistence: 0.58, seed: 90904 });
  const micro = buildMicroGrain(size, 90905);

  const rows = 6;
  const cols = 3;
  const mortarH = 0.065;
  const mortarV = 0.032;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    const fy = v * rows;
    const row = Math.floor(fy) % rows;
    const lv = fract(fy);
    const stagger = (row & 1) === 1 ? 0.5 : 0.0;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = rowOff + x;
      const fx = fract(u + stagger / cols) * cols;
      const col = Math.floor(fx) % cols;
      const lu = fract(fx);

      const dV = Math.min(lv, 1.0 - lv);
      const dU = Math.min(lu, 1.0 - lu);

      const blockMask = smoothstep(mortarH * 0.55, mortarH * 1.45, dV) * smoothstep(mortarV * 0.55, mortarV * 1.45, dU);
      const inMortar = 1.0 - smoothstep(mortarH * 0.40, mortarH * 0.95, dV) * smoothstep(mortarV * 0.40, mortarV * 0.95, dU);

      const bTone = (hashCell2D(col, row, 90917) - 0.5) * 18;
      // Sharp split-face fractured rock planes
      const splitRelief = fracture[i] * 0.55 + clamp01(rocks.edge[i] * 1.6) * 0.30 + grit[i] * 0.15;

      // Southwest warm architectural desert-buff CMU block
      const delta = (splitRelief - 0.5) * 34 + (macro[i] - 0.5) * 16 + (micro[i] - 0.5) * 14 + bTone;
      let br = 183 + delta;
      let bg = 172 + delta * 0.96;
      let bb = 155 + delta * 0.90;

      // Exposed light quartz/limestone aggregate chips on fractured peaks
      if (rocks.cellVal[i] > 0.78 && splitRelief > 0.55) {
        br += 18;
        bg += 16;
        bb += 14;
      }

      // Recessed grey-tan mortar joints
      const mVal = (grit[i] - 0.5) * 14 + (micro[i] - 0.5) * 10;
      const r = lerp(130 + mVal, br, 1.0 - inMortar);
      const g = lerp(124 + mVal, bg, 1.0 - inMortar);
      const b = lerp(115 + mVal, bb, 1.0 - inMortar);

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Height: craggy split-face concrete protrusion, clean recessed mortar line (anti-aliased)
      const faceH = 0.48 + splitRelief * 0.40 + (micro[i] - 0.5) * 0.01;
      const mortH = 0.16 + (grit[i] - 0.5) * 0.05;
      height[i] = clamp01(lerp(mortH, faceH, blockMask));

      // Roughness: matte porous split concrete strictly >= 0.82 (0.82-0.98)
      const rough = lerp(0.96, 0.88 + (0.5 - splitRelief) * 0.075 + (micro[i] - 0.5) * 0.03, 1.0 - inMortar);
      roughness[i] = clamp(rough, 0.822, 0.98);

      ao[i] = clamp01(lerp(0.28, 0.82 + splitRelief * 0.18, smoothstep(0.08, 0.90, blockMask)));
    }
  }

  height.set(smoothPeriodicHeight(height, size, 1, 1));
  mixHeightCreviceAO(ao, height, size, 0.56, 1.0);
  return {
    ...buf,
    normalStrength: 2.30,
    normalScale: 0.78,
    aoMapIntensity: 0.76,
    materialType: 'standard',
    materialProps: { metalness: 0.0, roughness: 1.0, envMapIntensity: 0.32 }
  };
}

/**
 * 10. brushedCopper (512px)
 * Oxidized/patinated architectural Arizona brushed copper (PCC North signature metal!):
 * metalness 0.88, anisotropic horizontal brush streaks in normal + roughness,
 * warm burnished copper with subtle verdigris/bronze oxidation edge patina.
 */
function generateBrushedCopper(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;
  const metalnessMap = new Float32Array(size * size);

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 4, octaves: 4, persistence: 0.55, seed: 10011 });
  const brushCoarse = buildPeriodicFBM(size, { periodX: 4, periodY: 64, octaves: 3, persistence: 0.55, seed: 10012 });
  const brushFine = buildPeriodicFBM(size, { periodX: 8, periodY: 256, octaves: 3, persistence: 0.60, seed: 10013 });
  const patinaNoise = buildPeriodicFBM(size, { periodX: 4, periodY: 8, octaves: 4, persistence: 0.56, seed: 10014 });
  const micro = buildMicroGrain(size, 10015);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    // Subtle architectural horizontal panel standing seam at v = 0 / 0.5
    const dSeam = Math.min(Math.abs(v - 0.5), Math.min(v, 1.0 - v));
    const seam = 1.0 - smoothstep(0.002, 0.006, dSeam);
    const edgePatinaBias = 1.0 - smoothstep(0.0, 0.09, dSeam);

    for (let x = 0; x < size; x++) {
      const i = rowOff + x;

      const streak = brushCoarse[i] * 0.45 + brushFine[i] * 0.55;
      const streakDelta = (streak - 0.5) * 30;

      // Burnished warm Arizona copper base
      let r = 204 + streakDelta + (macro[i] - 0.5) * 18 + (micro[i] - 0.5) * 6;
      let g = 128 + streakDelta * 0.72 + (macro[i] - 0.5) * 14 + (micro[i] - 0.5) * 5;
      let b = 76 + streakDelta * 0.48 + (macro[i] - 0.5) * 10 + (micro[i] - 0.5) * 4;

      // Natural bronze-brown desert oxidation bands
      const bronzeOx = smoothstep(0.54, 0.80, 1.0 - macro[i]) * 0.48;
      r = lerp(r, 126, bronzeOx);
      g = lerp(g, 78, bronzeOx);
      b = lerp(b, 48, bronzeOx);

      // Subtle turquoise verdigris patina wisps (stronger near panel seams & weather pockets)
      const verdi = smoothstep(0.68, 0.86, patinaNoise[i] + edgePatinaBias * 0.16) * 0.62;
      if (verdi > 0.005) {
        r = lerp(r, 82, verdi);
        g = lerp(g, 146, verdi);
        b = lerp(b, 128, verdi);
      }

      // Darken fine panel seam line
      r *= (1.0 - seam * 0.45);
      g *= (1.0 - seam * 0.45);
      b *= (1.0 - seam * 0.45);

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Height: crisp horizontal satin brush grooves + panel seam + crusty patina lift
      height[i] = clamp01(0.52 + (streak - 0.5) * 0.24 + (micro[i] - 0.5) * 0.05 + verdi * 0.08 - seam * 0.34);

      // Roughness: anisotropic satin brushed copper (0.21-0.37), rising sharply on oxidized/verdigris patina
      let rough = 0.27 + (0.5 - streak) * 0.14 + bronzeOx * 0.16 + (micro[i] - 0.5) * 0.04;
      rough = lerp(rough, 0.78, verdi);
      rough = lerp(rough, 0.70, seam);
      roughness[i] = clamp(rough, 0.16, 0.90);

      // Metalness map (multiplied by material.metalness = 0.88): verdigris oxide is dielectric!
      metalnessMap[i] = clamp(lerp(1.0, 0.36, verdi) - bronzeOx * 0.10, 0.28, 1.0);

      ao[i] = clamp01(1.0 - seam * 0.58 - verdi * 0.12);
    }
  }

  mixHeightCreviceAO(ao, height, size, 0.32, 0.8);
  return {
    ...buf,
    metalnessMap,
    normalStrength: 1.55,
    normalScale: 0.72,
    aoMapIntensity: 0.50,
    materialType: 'standard',
    materialProps: { metalness: 0.88, roughness: 1.0, envMapIntensity: 1.38 }
  };
}

/**
 * 11. brushedSteel (512px)
 * Commercial brushed stainless steel: metalness 0.90, crisp directional satin grain
 * in normal & roughness maps (gas pumps, bollards, trim, exhaust).
 */
function generateBrushedSteel(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 4, octaves: 3, persistence: 0.5, seed: 11021 });
  const brushA = buildPeriodicFBM(size, { periodX: 4, periodY: 64, octaves: 3, persistence: 0.54, seed: 11022 });
  const brushB = buildPeriodicFBM(size, { periodX: 8, periodY: 256, octaves: 3, persistence: 0.62, seed: 11023 });
  const micro = buildMicroGrain(size, 11024);

  const total = size * size;
  for (let i = 0; i < total; i++) {
    const streak = brushA[i] * 0.42 + brushB[i] * 0.58;
    const tone = (streak - 0.5) * 26 + (macro[i] - 0.5) * 14 + (micro[i] - 0.5) * 5;

    // Cool satin commercial 304 stainless steel
    const r = 206 + tone;
    const g = 211 + tone;
    const b = 217 + tone * 1.02;

    const o = i << 2;
    albedo[o] = clampByte(r);
    albedo[o + 1] = clampByte(g);
    albedo[o + 2] = clampByte(b);
    albedo[o + 3] = 255;

    height[i] = clamp01(0.50 + (streak - 0.5) * 0.24 + (micro[i] - 0.5) * 0.04);
    roughness[i] = clamp(0.26 + (0.5 - streak) * 0.14 + (macro[i] - 0.5) * 0.08 + (micro[i] - 0.5) * 0.03, 0.14, 0.52);
    ao[i] = clamp01(0.92 + (streak - 0.5) * 0.10);
  }

  mixHeightCreviceAO(ao, height, size, 0.24, 0.75);
  return {
    ...buf,
    normalStrength: 2.2,
    normalScale: 0.50,
    aoMapIntensity: 0.36,
    materialType: 'standard',
    materialProps: { metalness: 0.90, roughness: 1.0, envMapIntensity: 1.45 }
  };
}

/**
 * 12. darkBasalt (512px)
 * Volcanic Phoenix dark charcoal architectural basalt: refined velvety charcoal stone
 * with smooth volcanic dimples & chiseled tonal grain, matte MeshStandardMaterial
 * (zero clearcoat glare and zero white pixel sparkle specks under crimson neon light).
 */
function generateDarkBasalt(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 4, persistence: 0.54, seed: 12031 });
  const chisel = buildPeriodicFBM(size, { periodX: 8, periodY: 16, octaves: 3, persistence: 0.50, seed: 12032, ridged: true });
  const poreCells = Math.min(32, Math.max(8, size >> 4));
  const vesiclesA = buildPeriodicWorley(size, poreCells, poreCells, 12033, { cellVal: true });
  const micro = buildMicroGrain(size, 12035);

  const total = size * size;
  for (let i = 0; i < total; i++) {
    // Softly recessed volcanic gas dimples (broad gentle rims -> zero sharp 1px normal spikes)
    const pore = vesiclesA.cellVal[i] > 0.68 ? (1.0 - smoothstep(0.14, 0.38, vesiclesA.f1[i])) : 0;

    // Deep velvety volcanic charcoal basalt base (no bright white crystal fleck noise!)
    const tone = (macro[i] - 0.5) * 14 + (chisel[i] - 0.5) * 11 + (micro[i] - 0.5) * 5;
    let r = 46 + tone;
    let g = 48 + tone;
    let b = 53 + tone * 1.04;

    // Gently darken smooth volcanic pores
    r = lerp(r, 24, pore * 0.58);
    g = lerp(g, 25, pore * 0.58);
    b = lerp(b, 29, pore * 0.58);

    const o = i << 2;
    albedo[o] = clampByte(r);
    albedo[o + 1] = clampByte(g);
    albedo[o + 2] = clampByte(b);
    albedo[o + 3] = 255;

    // Smooth band-limited architectural basalt relief (no single-pixel micro or cliff pits)
    const h = 0.62 + (chisel[i] - 0.5) * 0.14 + (macro[i] - 0.5) * 0.08 - pore * 0.18;
    height[i] = clamp01(h);

    // Velvety matte volcanic basalt roughness strictly in [0.825, 0.94] (zero specular sparks)
    let rough = 0.85 + (0.5 - chisel[i]) * 0.06 + (macro[i] - 0.5) * 0.04 + (micro[i] - 0.5) * 0.02;
    rough = lerp(rough, 0.94, pore);
    roughness[i] = clamp(rough, 0.825, 0.94);

    ao[i] = clamp01(1.0 - pore * 0.45 - (1.0 - chisel[i]) * 0.08);
  }

  // Smooth heightmap via 2-pass periodic tent blur for silky-smooth neon grazing reflections
  height.set(smoothPeriodicHeight(height, size, 2, Math.max(1, Math.round(size / 256))));
  mixHeightCreviceAO(ao, height, size, 0.40, 1.0);
  return {
    ...buf,
    normalStrength: 1.15,
    normalScale: 0.38,
    aoMapIntensity: 0.65,
    materialType: 'standard',
    materialProps: {
      metalness: 0.02,
      roughness: 1.0,
      envMapIntensity: 0.24
    }
  };
}

/**
 * 13. darkGraphiteDash (512px)
 * 2009 Ford F-150 molded pebble-grain graphite dashboard & interior leatherette:
 * authentic automotive micro-pebble normal map + soft-touch matte roughness variation.
 */
function generateDarkGraphiteDash(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 3, persistence: 0.5, seed: 13041 });
  const pebble = buildPeriodicWorley(size, Math.min(64, size), Math.min(64, size), 13042, { edge: true, cellVal: true });
  const subPebble = buildPeriodicWorley(size, Math.min(128, size), Math.min(128, size), 13043, {});
  const micro = buildMicroGrain(size, 13044);

  const total = size * size;
  for (let i = 0; i < total; i++) {
    // Injection-molded rounded vinyl/leatherette pebble domes separated by tight micro-crevices
    const dome = smoothstep(0.02, 0.26, pebble.edge[i]) * (1.0 - smoothstep(0.0, 0.72, pebble.f1[i]) * 0.35);
    const fineDome = 1.0 - smoothstep(0.15, 0.62, subPebble.f1[i]);
    const cellLift = (pebble.cellVal[i] - 0.5) * 0.10;
    const grain = clamp01(dome * 0.82 + fineDome * 0.18 + cellLift);

    // 2009 Ford Flint Graphite charcoal vinyl
    const m = (macro[i] - 0.5) * 8 + (grain - 0.5) * 14 + (micro[i] - 0.5) * 4;
    const r = 47 + m;
    const g = 49 + m;
    const b = 54 + m * 1.04;

    const o = i << 2;
    albedo[o] = clampByte(r);
    albedo[o + 1] = clampByte(g);
    albedo[o + 2] = clampByte(b);
    albedo[o + 3] = 255;

    height[i] = clamp01(0.24 + grain * 0.66 + (micro[i] - 0.5) * 0.04);

    // Soft-touch satin pebble crests (0.54) vs matte crevices (0.78)
    roughness[i] = clamp(lerp(0.79, 0.54, grain) + (macro[i] - 0.5) * 0.06, 0.46, 0.88);
    ao[i] = clamp01(lerp(0.56, 1.0, smoothstep(0.05, 0.55, dome)));
  }

  mixHeightCreviceAO(ao, height, size, 0.46, 0.7);
  return {
    ...buf,
    normalStrength: 2.35,
    normalScale: 0.85,
    aoMapIntensity: 0.65,
    materialType: 'standard',
    materialProps: { metalness: 0.04, roughness: 1.0, envMapIntensity: 0.85 }
  };
}

/**
 * 14. clearcoatGlass (512px)
 * Architectural & automotive tinted clearcoat physical glass:
 * MeshPhysicalMaterial, subtle surface micro-roughness/dust edge map,
 * metalness 0.08, roughness 0.06, clearcoat 1.0, clearcoatRoughness 0.04,
 * reflectivity 0.95, transparent true, opacity 0.42, envMapIntensity 1.6.
 */
function generateClearcoatGlass(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const macroWave = buildPeriodicFBM(size, { periodX: 2, periodY: 2, octaves: 3, persistence: 0.5, seed: 14051 });
  const dustNoise = buildPeriodicFBM(size, { periodX: 16, periodY: 16, octaves: 3, persistence: 0.55, seed: 14052 });
  const micro = buildMicroGrain(size, 14053);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    const edgeV = Math.pow(Math.cos(v * Math.PI), 10);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = rowOff + x;
      const edgeU = Math.pow(Math.cos(u * Math.PI), 10);
      const edgeDust = clamp01((edgeU + edgeV) * 0.72) * (0.4 + 0.6 * dustNoise[i]);

      // Subtle architectural sky-teal/slate tinted glass albedo
      const tintVar = (macroWave[i] - 0.5) * 10;
      let r = 148 + tintVar;
      let g = 188 + tintVar;
      let b = 202 + tintVar * 0.9;

      // Ultra-subtle desert dust edge sheen
      r = lerp(r, 202, edgeDust * 0.25);
      g = lerp(g, 198, edgeDust * 0.25);
      b = lerp(b, 190, edgeDust * 0.25);

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Nearly optical-flat tempered glass with crisp 8-bit-encoded reflection ripple + edge dust micro-grain
      height[i] = clamp01(0.50 + (macroWave[i] - 0.5) * 0.34 + (dustNoise[i] - 0.5) * 0.14 * (0.35 + edgeDust) + (micro[i] - 0.5) * 0.04);

      // Roughness map acts as multiplier on material.roughness (0.06): clean glass ~0.78, dusty edges ~1.0
      roughness[i] = clamp(0.76 + edgeDust * 0.24 + (dustNoise[i] - 0.5) * 0.08, 0.65, 1.0);
      ao[i] = clamp01(1.0 - edgeDust * 0.18);
    }
  }

  return {
    ...buf,
    normalStrength: 1.45,
    normalScale: 0.14,
    aoMapIntensity: 0.35,
    materialType: 'physical',
    materialProps: {
      metalness: 0.08,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.52,
      reflectivity: 0.95,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      envMapIntensity: 1.6
    }
  };
}

/**
 * 15. woodTimber (512px)
 * Warm desert cedar / exposed architectural timber: organic wood grain planks,
 * realistic knots with deflected grain flow, beveled plank seams with AO,
 * satin oiled roughness variation.
 */
function generateWoodTimber(size) {
  const buf = allocateBuffers(size);
  const { albedo, height, roughness, ao } = buf;

  const warp = buildPeriodicFBM(size, { periodX: 4, periodY: 8, octaves: 4, persistence: 0.54, seed: 15061 });
  const fibers = buildPeriodicFBM(size, { periodX: 8, periodY: 128, octaves: 3, persistence: 0.58, seed: 15062 });
  const macro = buildPeriodicFBM(size, { periodX: 2, periodY: 4, octaves: 3, persistence: 0.52, seed: 15063 });
  const micro = buildMicroGrain(size, 15064);

  const planks = 4;
  const buttOffsets = [0.22, 0.71, 0.44, 0.88];
  const seamW = 0.022;
  const bevelW = 0.055;

  // Deterministic knot centers in periodic UV space (u, v, rx, ry, strength)
  const knots = [
    { u: 0.36, v: 0.13, rx: 0.042, ry: 0.020, plank: 0 },
    { u: 0.78, v: 0.38, rx: 0.036, ry: 0.017, plank: 1 },
    { u: 0.18, v: 0.62, rx: 0.046, ry: 0.021, plank: 2 },
    { u: 0.61, v: 0.87, rx: 0.038, ry: 0.018, plank: 3 }
  ];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    const fy = v * planks;
    const plankIdx = Math.floor(fy) % planks;
    const lv = fract(fy);

    const dSeamH = Math.min(lv, 1.0 - lv);
    const buttU = buttOffsets[plankIdx];

    // Per-plank wood board variation
    const plankShift = (hashCell2D(plankIdx, 3, 15077) - 0.5) * 26;
    const plankPhase = hashCell2D(plankIdx, 9, 15083) * 14.0;
    const knot = knots[plankIdx];

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = rowOff + x;

      // Periodic distance to 2 staggered vertical plank butt joints (zero seam at u=0/1!)
      const relU = fract(u - buttU);
      const dButtA = Math.min(relU, 1.0 - relU);
      const dButtB = Math.abs(relU - 0.5);
      const dButt = Math.min(dButtA, dButtB);
      const boardSide = relU < 0.5 ? 0 : 1;
      const sideTint = (hashCell2D(plankIdx, boardSide + 11, 15091) - 0.5) * 14;

      const seamMask = smoothstep(seamW * 0.45, bevelW, dSeamH) * smoothstep(0.0025, 0.0085, dButt);
      const inSeam = 1.0 - smoothstep(seamW * 0.30, seamW * 0.85, dSeamH) * smoothstep(0.0018, 0.0055, dButt);

      // Compute organic knot deflection (periodic wrap in u)
      let ku = u - knot.u;
      if (ku > 0.5) ku -= 1.0;
      if (ku < -0.5) ku += 1.0;
      const kv = v - knot.v;
      const kDist = Math.hypot(ku / knot.rx, kv / knot.ry);
      const knotDeflect = Math.exp(-kDist * kDist * 0.55) * 1.45;
      const knotCore = 1.0 - smoothstep(0.35, 1.05, kDist);

      // Growth rings flowing horizontally along plank with knot swirl & organic FBM warp
      const ringCoord = (lv * 7.5 + plankPhase) + (warp[i] - 0.5) * 2.8 + knotDeflect * Math.sign(kv || 1);
      const ringWave = Math.sin(ringCoord * Math.PI * 2) * 0.5 + 0.5;
      const latewood = Math.pow(ringWave, 1.85);

      // Warm Western Red Cedar / oiled architectural desert timber colors
      let r = lerp(184, 118, latewood) + plankShift + sideTint + (macro[i] - 0.5) * 16 + (fibers[i] - 0.5) * 16 + (micro[i] - 0.5) * 8;
      let g = lerp(124, 70, latewood) + plankShift * 0.72 + sideTint * 0.72 + (macro[i] - 0.5) * 12 + (fibers[i] - 0.5) * 11 + (micro[i] - 0.5) * 6;
      let b = lerp(76, 40, latewood) + plankShift * 0.48 + sideTint * 0.48 + (macro[i] - 0.5) * 8 + (fibers[i] - 0.5) * 7 + (micro[i] - 0.5) * 4;

      // Dark resinous knot core
      if (knotCore > 0.005) {
        const knotRings = Math.sin(kDist * 18.0) * 0.5 + 0.5;
        r = lerp(r, 56 + knotRings * 22, knotCore * 0.88);
        g = lerp(g, 33 + knotRings * 13, knotCore * 0.88);
        b = lerp(b, 20 + knotRings * 8, knotCore * 0.88);
      }

      // Dark V-bevel plank seam
      r = lerp(r, 34, inSeam * 0.85);
      g = lerp(g, 21, inSeam * 0.85);
      b = lerp(b, 14, inSeam * 0.85);

      const o = i << 2;
      albedo[o] = clampByte(r);
      albedo[o + 1] = clampByte(g);
      albedo[o + 2] = clampByte(b);
      albedo[o + 3] = 255;

      // Height: fibrous grain + slightly raised latewood + recessed knot check + crisp V-bevel seam
      let h = 0.64 + (fibers[i] - 0.5) * 0.18 + (latewood - 0.5) * 0.10 + (micro[i] - 0.5) * 0.05 - knotCore * 0.16;
      h = lerp(0.10, h, seamMask);
      height[i] = clamp01(h);

      // Roughness: satin oiled wood (0.44-0.62), rougher inside knots & raw plank seams
      let rough = lerp(0.56, 0.44, latewood) + (0.5 - fibers[i]) * 0.10 + (macro[i] - 0.5) * 0.06;
      rough = lerp(rough, 0.80, knotCore * 0.85);
      rough = lerp(rough, 0.90, inSeam);
      roughness[i] = clamp(rough, 0.36, 0.95);

      ao[i] = clamp01(lerp(0.22, 1.0, smoothstep(0.05, 0.92, seamMask)) - knotCore * 0.24);
    }
  }

  mixHeightCreviceAO(ao, height, size, 0.52, 0.95);
  return {
    ...buf,
    normalStrength: 2.3,
    normalScale: 0.90,
    aoMapIntensity: 0.78,
    materialType: 'standard',
    materialProps: { metalness: 0.02, roughness: 1.0, envMapIntensity: 0.85 }
  };
}

// Registry linking each material name to its hero/standard base resolution and generator
const MATERIAL_SPECS = Object.freeze({
  asphaltRoad: { baseSize: 1024, generate: generateAsphaltRoad },
  asphaltLot: { baseSize: 1024, generate: generateAsphaltLot },
  concreteCurb: { baseSize: 512, generate: generateConcreteCurb },
  concreteGarage: { baseSize: 512, generate: generateConcreteGarage },
  stuccoDesert: { baseSize: 1024, generate: generateStuccoDesert },
  stuccoStudioCity: { baseSize: 512, generate: generateStuccoStudioCity },
  sandstoneStriated: { baseSize: 1024, generate: generateSandstoneStriated },
  redBrickMasonry: { baseSize: 1024, generate: generateRedBrickMasonry },
  splitFaceBlock: { baseSize: 512, generate: generateSplitFaceBlock },
  brushedCopper: { baseSize: 512, generate: generateBrushedCopper },
  brushedSteel: { baseSize: 512, generate: generateBrushedSteel },
  darkBasalt: { baseSize: 512, generate: generateDarkBasalt },
  darkGraphiteDash: { baseSize: 512, generate: generateDarkGraphiteDash },
  clearcoatGlass: { baseSize: 512, generate: generateClearcoatGlass },
  woodTimber: { baseSize: 512, generate: generateWoodTimber }
});

// ============================================================================
// MATERIAL LIBRARY FACTORY (CACHED PER THREE INSTANCE)
// ============================================================================

function cloneTextureWithRepeat(THREE, baseTex, rx, ry) {
  if (!baseTex) return null;
  let tex;
  if (typeof baseTex.clone === 'function') {
    tex = baseTex.clone();
  } else {
    tex = Object.assign(Object.create(Object.getPrototypeOf(baseTex)), baseTex);
    if (baseTex.repeat && typeof baseTex.repeat.clone === 'function') {
      tex.repeat = baseTex.repeat.clone();
    } else {
      tex.repeat = { x: rx, y: ry, set(a, b) { this.x = a; this.y = b; } };
    }
  }
  if (THREE.RepeatWrapping !== undefined) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (tex.repeat && typeof tex.repeat.set === 'function') {
    tex.repeat.set(rx, ry);
  }
  tex.needsUpdate = true;
  return tex;
}

function buildMaterialEntry(THREE, name, spec, config) {
  const { isHeadless, resolutionScale, anisotropy, forceDataTexture } = config;
  const size = isHeadless && !config.forceFullRes
    ? 64
    : nearestPow2(spec.baseSize * resolutionScale, 64, 2048);

  const generated = spec.generate(size);
  // Keep physical bevel slope consistent when scaling resolution (e.g. mobile 0.5x)
  const slopeComp = Math.max(0.45, size / spec.baseSize);

  const map = rgbaToTexture(THREE, generated.albedo, size, size, {
    srgb: true,
    anisotropy,
    forceDataTexture
  });

  const normalMap = heightCanvasToNormalTexture(
    THREE,
    { width: size, height: size, data: generated.height },
    generated.normalStrength * slopeComp,
    { anisotropy, forceDataTexture }
  );

  const roughnessMap = scalarFieldToTexture(THREE, generated.roughness, size, size, {
    anisotropy,
    forceDataTexture
  });

  const aoMap = scalarFieldToTexture(THREE, generated.ao, size, size, {
    anisotropy,
    forceDataTexture,
    channel: 0 // Sample primary UV0 so BoxGeometry/PlaneGeometry/roads get real AO automatically
  });

  const texBundle = { map, normalMap, roughnessMap, aoMap };

  if (generated.metalnessMap) {
    texBundle.metalnessMap = scalarFieldToTexture(THREE, generated.metalnessMap, size, size, {
      anisotropy,
      forceDataTexture
    });
  }

  if (generated.clearcoatRoughness) {
    texBundle.clearcoatRoughnessMap = scalarFieldToTexture(THREE, generated.clearcoatRoughness, size, size, {
      anisotropy,
      forceDataTexture
    });
  }

  const normalScaleVal = generated.normalScale ?? 1.0;
  const normalScale = THREE.Vector2
    ? new THREE.Vector2(normalScaleVal, normalScaleVal)
    : { x: normalScaleVal, y: normalScaleVal, set(a, b) { this.x = a; this.y = b; }, clone() { return { ...this }; } };

  const matOpts = {
    name: `pbr_${name}`,
    color: 0xffffff,
    map,
    normalMap,
    normalScale,
    roughnessMap,
    aoMap,
    aoMapIntensity: generated.aoMapIntensity ?? 0.75,
    ...generated.materialProps
  };

  if (texBundle.metalnessMap) {
    matOpts.metalnessMap = texBundle.metalnessMap;
  }
  if (texBundle.clearcoatRoughnessMap) {
    matOpts.clearcoatRoughnessMap = texBundle.clearcoatRoughnessMap;
  }

  const usePhysical = generated.materialType === 'physical' && typeof THREE.MeshPhysicalMaterial === 'function';
  const material = usePhysical
    ? new THREE.MeshPhysicalMaterial(matOpts)
    : new THREE.MeshStandardMaterial(matOpts);

  return { material, textures: texBundle };
}

/**
 * Creates (or retrieves from per-THREE cache) the complete 15-material AAA procedural PBR library.
 *
 * @param {object} THREE - Three.js r170 module namespace
 * @param {object} [options]
 * @param {boolean} [options.fresh=false] - Bypass cache and construct a fresh standalone instance
 * @param {number} [options.resolutionScale=1] - Scale texture sizes (e.g. 0.5 for mobile)
 * @param {number} [options.anisotropy=16] - Max anisotropy on all textures
 * @param {boolean} [options.headless] - Force lightweight 64x64 DataTexture mode
 * @param {boolean} [options.forceFullRes=false] - Keep full 1024/512 even in headless mode
 */
export function createPBRMaterialLibrary(THREE, options = {}) {
  if (!THREE || typeof THREE !== 'object') {
    throw new Error('createPBRMaterialLibrary requires a valid THREE module object.');
  }

  const isHeadless = options.headless ?? (typeof document === 'undefined');
  const resolutionScale = (Number.isFinite(options.resolutionScale) && options.resolutionScale > 0)
    ? options.resolutionScale
    : 1.0;
  const anisotropy = Number.isFinite(options.anisotropy) ? options.anisotropy : 16;
  const forceFullRes = Boolean(options.forceFullRes);
  const forceDataTexture = Boolean(options.forceDataTexture) || isHeadless;
  const fresh = Boolean(options.fresh);

  const cacheKey = `${isHeadless ? 'h' : 'b'}|${forceFullRes ? 'full' : resolutionScale.toFixed(3)}|${anisotropy}`;

  let threeCache = null;
  if (!fresh) {
    threeCache = LIBRARY_CACHE.get(THREE);
    if (!threeCache) {
      threeCache = new Map();
      LIBRARY_CACHE.set(THREE, threeCache);
    }
    if (threeCache.has(cacheKey)) {
      return threeCache.get(cacheKey);
    }
  }

  const config = { isHeadless, resolutionScale, anisotropy, forceFullRes, forceDataTexture };
  const materials = {};
  const textures = {};
  const tiledTextureCache = new Map();
  const clonedMaterials = new Set();
  let disposed = false;

  for (let idx = 0; idx < MATERIAL_NAMES.length; idx++) {
    const name = MATERIAL_NAMES[idx];
    const entry = buildMaterialEntry(THREE, name, MATERIAL_SPECS[name], config);
    materials[name] = entry.material;
    textures[name] = entry.textures;
  }

  function getTiledTextures(name, rx, ry) {
    const key = `${name}|${rx}|${ry}`;
    let bundle = tiledTextureCache.get(key);
    if (bundle) return bundle;

    const base = textures[name];
    bundle = {};
    const keys = Object.keys(base);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      bundle[k] = cloneTextureWithRepeat(THREE, base[k], rx, ry);
    }
    tiledTextureCache.set(key, bundle);
    return bundle;
  }

  function get(name, overrides) {
    const base = materials[name];
    if (!base) {
      throw new Error(`Unknown PBR material "${name}". Available: ${MATERIAL_NAMES.join(', ')}`);
    }
    if (!overrides || typeof overrides !== 'object' || Object.keys(overrides).length === 0) {
      return base;
    }

    const mat = typeof base.clone === 'function' ? base.clone() : Object.assign({}, base);
    if (base.normalScale && typeof base.normalScale.clone === 'function') {
      mat.normalScale = base.normalScale.clone();
    }
    clonedMaterials.add(mat);

    // Handle UV repeat cleanly via cached texture clones (never mutating base textures!)
    if (overrides.repeat !== undefined && overrides.repeat !== null) {
      const rx = Array.isArray(overrides.repeat)
        ? overrides.repeat[0]
        : (typeof overrides.repeat === 'number' ? overrides.repeat : (overrides.repeat.x ?? 1));
      const ry = Array.isArray(overrides.repeat)
        ? (overrides.repeat[1] ?? rx)
        : (typeof overrides.repeat === 'number' ? overrides.repeat : (overrides.repeat.y ?? rx));

      if (Number.isFinite(rx) && Number.isFinite(ry) && (rx !== 1 || ry !== 1)) {
        const tiled = getTiledTextures(name, rx, ry);
        mat.map = tiled.map;
        mat.normalMap = tiled.normalMap;
        mat.roughnessMap = tiled.roughnessMap;
        mat.aoMap = tiled.aoMap;
        if (tiled.metalnessMap) mat.metalnessMap = tiled.metalnessMap;
        if (tiled.clearcoatRoughnessMap) mat.clearcoatRoughnessMap = tiled.clearcoatRoughnessMap;
      }
    }

    if (overrides.color !== undefined) {
      if (mat.color && typeof mat.color.set === 'function') {
        mat.color.set(overrides.color);
      } else {
        mat.color = overrides.color;
      }
    }
    if (overrides.emissive !== undefined) {
      if (mat.emissive && typeof mat.emissive.set === 'function') {
        mat.emissive.set(overrides.emissive);
      } else {
        mat.emissive = overrides.emissive;
      }
    }
    if (overrides.emissiveIntensity !== undefined) mat.emissiveIntensity = overrides.emissiveIntensity;
    if (overrides.roughness !== undefined) mat.roughness = overrides.roughness;
    if (overrides.metalness !== undefined) mat.metalness = overrides.metalness;
    if (overrides.aoMapIntensity !== undefined) mat.aoMapIntensity = overrides.aoMapIntensity;
    if (overrides.envMapIntensity !== undefined) mat.envMapIntensity = overrides.envMapIntensity;
    if (overrides.clearcoat !== undefined && 'clearcoat' in mat) mat.clearcoat = overrides.clearcoat;
    if (overrides.clearcoatRoughness !== undefined && 'clearcoatRoughness' in mat) {
      mat.clearcoatRoughness = overrides.clearcoatRoughness;
    }
    if (overrides.reflectivity !== undefined && 'reflectivity' in mat) mat.reflectivity = overrides.reflectivity;
    if (overrides.ior !== undefined && 'ior' in mat) mat.ior = overrides.ior;
    if (overrides.transmission !== undefined && 'transmission' in mat) mat.transmission = overrides.transmission;
    if (overrides.transparent !== undefined) mat.transparent = Boolean(overrides.transparent);
    if (overrides.opacity !== undefined) mat.opacity = overrides.opacity;
    if (overrides.depthWrite !== undefined) mat.depthWrite = Boolean(overrides.depthWrite);
    if (overrides.side !== undefined) mat.side = overrides.side;
    if (overrides.polygonOffset !== undefined) mat.polygonOffset = Boolean(overrides.polygonOffset);
    if (overrides.polygonOffsetFactor !== undefined) mat.polygonOffsetFactor = overrides.polygonOffsetFactor;
    if (overrides.polygonOffsetUnits !== undefined) mat.polygonOffsetUnits = overrides.polygonOffsetUnits;
    if (overrides.name !== undefined) mat.name = overrides.name;

    if (overrides.normalScale !== undefined) {
      const ns = overrides.normalScale;
      const sx = Array.isArray(ns) ? ns[0] : (typeof ns === 'number' ? ns : (ns.x ?? 1));
      const sy = Array.isArray(ns) ? (ns[1] ?? sx) : (typeof ns === 'number' ? ns : (ns.y ?? sx));
      if (mat.normalScale && typeof mat.normalScale.set === 'function') {
        mat.normalScale.set(sx, sy);
      } else if (THREE.Vector2) {
        mat.normalScale = new THREE.Vector2(sx, sy);
      }
    }

    mat.needsUpdate = true;
    return mat;
  }

  function createTiledVariant(name, repeatX = 1, repeatY = repeatX, extraProps = {}) {
    return get(name, { ...extraProps, repeat: [repeatX, repeatY] });
  }

  function boundHeightCanvasToNormalTexture(canvas, strength = 2.4, opts = {}) {
    return heightCanvasToNormalTexture(THREE, canvas, strength, {
      anisotropy,
      forceDataTexture,
      ...opts
    });
  }

  function list() {
    return MATERIAL_NAMES.slice();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    if (threeCache && threeCache.get(cacheKey) === lib) {
      threeCache.delete(cacheKey);
    }

    for (const mat of clonedMaterials) {
      if (mat && typeof mat.dispose === 'function') mat.dispose();
    }
    clonedMaterials.clear();

    for (const bundle of tiledTextureCache.values()) {
      for (const k of Object.keys(bundle)) {
        if (bundle[k] && typeof bundle[k].dispose === 'function') bundle[k].dispose();
      }
    }
    tiledTextureCache.clear();

    for (let i = 0; i < MATERIAL_NAMES.length; i++) {
      const name = MATERIAL_NAMES[i];
      const mat = materials[name];
      if (mat && typeof mat.dispose === 'function') mat.dispose();
      const bundle = textures[name];
      if (bundle) {
        for (const k of Object.keys(bundle)) {
          if (bundle[k] && typeof bundle[k].dispose === 'function') bundle[k].dispose();
        }
      }
    }
  }

  const lib = {
    materials,
    textures,
    get,
    createTiledVariant,
    heightCanvasToNormalTexture: boundHeightCanvasToNormalTexture,
    list,
    dispose
  };

  // Expose all 15 named materials directly on the returned library object
  for (let i = 0; i < MATERIAL_NAMES.length; i++) {
    const name = MATERIAL_NAMES[i];
    lib[name] = materials[name];
  }

  if (threeCache) {
    threeCache.set(cacheKey, lib);
  }

  return lib;
}

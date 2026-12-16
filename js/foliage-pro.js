// site/js/foliage-pro.js
// Photorealistic GPU-Instanced Botanical Foliage & Desert Flora Library (Three.js 0.170.0 ESM)
// Zero low-poly geometric blobs — procedural 512x512 alpha-cutout leaf/frond/needle cluster cards
// with mipmap RGB edge padding, 3x3 periodic Sobel bark/rib/rock normal maps, custom onBeforeCompile
// GPU-instanced vertex wind sway, and two-sided sunlit backlit subsurface translucency.

// ============================================================================
// 1. DETERMINISTIC PRNG & SEAMLESS PERIODIC NOISE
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

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function periodicHash2(ix, iy, px, py, seed = 0) {
  const x = ((ix % px) + px) % px;
  const y = ((iy % py) + py) % py;
  let n = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ (seed * 3266489917);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function periodicValueNoise(u, v, freqX, freqY, seed = 0) {
  const fx = u * freqX;
  const fy = v * freqY;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = periodicHash2(ix, iy, freqX, freqY, seed);
  const b = periodicHash2(ix + 1, iy, freqX, freqY, seed);
  const c = periodicHash2(ix, iy + 1, freqX, freqY, seed);
  const d = periodicHash2(ix + 1, iy + 1, freqX, freqY, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

function periodicFBM(u, v, baseFreqX, baseFreqY, octaves = 4, seed = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseFreqX;
  let fy = baseFreqY;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicValueNoise(u, v, fx, fy, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

function hash3(ix, iy, iz, seed = 0) {
  let n =
    Math.imul(ix, 374761393) ^
    Math.imul(iy, 668265263) ^
    Math.imul(iz, 2147483647) ^
    Math.imul(seed + 11, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise3D(x, y, z, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const tx = x - ix;
  const ty = y - iy;
  const tz = z - iz;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const sz = tz * tz * (3 - 2 * tz);

  const c000 = hash3(ix, iy, iz, seed);
  const c100 = hash3(ix + 1, iy, iz, seed);
  const c010 = hash3(ix, iy + 1, iz, seed);
  const c110 = hash3(ix + 1, iy + 1, iz, seed);
  const c001 = hash3(ix, iy, iz + 1, seed);
  const c101 = hash3(ix + 1, iy, iz + 1, seed);
  const c011 = hash3(ix, iy + 1, iz + 1, seed);
  const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const x00 = lerp(c000, c100, sx);
  const x10 = lerp(c010, c110, sx);
  const x01 = lerp(c001, c101, sx);
  const x11 = lerp(c011, c111, sx);
  return lerp(lerp(x00, x10, sy), lerp(x01, x11, sy), sz);
}

function fbm3D(x, y, z, octaves = 3, seed = 0) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise3D(x * freq, y * freq, z * freq, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

// ============================================================================
// 2. CANVAS / HEADLESS TEXTURE HELPERS, ALPHA PADDING & 3x3 SOBEL NORMALS
// ============================================================================

function hasDomCanvas() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function makeCanvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function configureTexture(THREE, tex, opts = {}) {
  const {
    isColor = true,
    repeat = false,
    repeatX = 1,
    repeatY = 1,
    anisotropy = 8
  } = opts;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeat && (repeatX !== 1 || repeatY !== 1)) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function makeHeadlessDataTexture(THREE, rgbaBytes, width, height, opts = {}) {
  const tex = new THREE.DataTexture(rgbaBytes, width, height, THREE.RGBAFormat);
  return configureTexture(THREE, tex, opts);
}

function makeSolidHeadlessTexture(THREE, rgba, opts = {}) {
  const size = 16;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  return makeHeadlessDataTexture(THREE, data, size, size, opts);
}

/**
 * Dilates RGB from opaque leaf pixels outward into transparent pixels (alpha stays 0)
 * so linear texture filtering and mipmaps bleed authentic leaf hues instead of dark black fringes.
 */
function padAlphaColorBleed(ctx, size, fallbackRgb = [74, 108, 54], passes = 5) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const total = size * size;
  let valid = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (d[i * 4 + 3] > 28) valid[i] = 1;
  }

  for (let pass = 0; pass < passes; pass++) {
    const nextValid = new Uint8Array(valid);
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const idx = row + x;
        if (valid[idx]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        if (x > 0 && valid[idx - 1]) {
          const o = (idx - 1) * 4;
          r += d[o];
          g += d[o + 1];
          b += d[o + 2];
          count++;
        }
        if (x < size - 1 && valid[idx + 1]) {
          const o = (idx + 1) * 4;
          r += d[o];
          g += d[o + 1];
          b += d[o + 2];
          count++;
        }
        if (y > 0 && valid[idx - size]) {
          const o = (idx - size) * 4;
          r += d[o];
          g += d[o + 1];
          b += d[o + 2];
          count++;
        }
        if (y < size - 1 && valid[idx + size]) {
          const o = (idx + size) * 4;
          r += d[o];
          g += d[o + 1];
          b += d[o + 2];
          count++;
        }
        if (count > 0) {
          const o = idx * 4;
          d[o] = (r / count) | 0;
          d[o + 1] = (g / count) | 0;
          d[o + 2] = (b / count) | 0;
          nextValid[idx] = 1;
        }
      }
    }
    valid = nextValid;
  }

  for (let i = 0; i < total; i++) {
    if (!valid[i]) {
      const o = i * 4;
      d[o] = fallbackRgb[0];
      d[o + 1] = fallbackRgb[1];
      d[o + 2] = fallbackRgb[2];
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Periodic 3x3 Sobel height-to-tangent-space normal map converter.
 * Accepts either a Float32Array heightfield or an HTMLCanvasElement.
 */
function sobelHeightToNormalTexture(THREE, heightData, width, height, strength = 2.6, opts = {}) {
  const outBytes = new Uint8Array(width * height * 4);
  const sample = (x, y) => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % height) + height) % height;
    return heightData[wy * width + wx];
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      const dx = -gx * strength;
      const dy = gy * strength;
      const dz = 1.0;
      const invLen = 1.0 / (Math.hypot(dx, dy, dz) || 1.0);

      const o = (y * width + x) * 4;
      outBytes[o] = clamp(Math.round((dx * invLen * 0.5 + 0.5) * 255), 0, 255);
      outBytes[o + 1] = clamp(Math.round((dy * invLen * 0.5 + 0.5) * 255), 0, 255);
      outBytes[o + 2] = clamp(Math.round((dz * invLen * 0.5 + 0.5) * 255), 0, 255);
      outBytes[o + 3] = 255;
    }
  }

  if (hasDomCanvas()) {
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(width, height);
    img.data.set(outBytes);
    ctx.putImageData(img, 0, 0);
    return configureTexture(THREE, new THREE.CanvasTexture(canvas), {
      isColor: false,
      repeat: opts.repeat ?? true,
      repeatX: opts.repeatX ?? 1,
      repeatY: opts.repeatY ?? 1,
      anisotropy: opts.anisotropy ?? 8
    });
  }

  return makeHeadlessDataTexture(THREE, outBytes, width, height, {
    isColor: false,
    repeat: opts.repeat ?? true,
    repeatX: opts.repeatX ?? 1,
    repeatY: opts.repeatY ?? 1,
    anisotropy: opts.anisotropy ?? 8
  });
}

function buildNormalFromHeightField(THREE, heightData, width, height, strength, externalConverter, opts = {}) {
  if (typeof externalConverter === 'function' && hasDomCanvas()) {
    const hc = makeCanvas(width, height);
    const ctx = hc.getContext('2d');
    const img = ctx.createImageData(width, height);
    for (let i = 0; i < width * height; i++) {
      const v = clamp(Math.round(heightData[i] * 255), 0, 255);
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    try {
      const texA = externalConverter(THREE, hc, strength, opts);
      if (texA && texA.isTexture) return configureTexture(THREE, texA, { ...opts, isColor: false });
    } catch (_) {
      // Fallback to bound signature (canvas, strength, opts)
    }
    try {
      const texB = externalConverter(hc, strength, opts);
      if (texB && texB.isTexture) return configureTexture(THREE, texB, { ...opts, isColor: false });
    } catch (_) {
      // Fallback to built-in Sobel generator
    }
  }
  return sobelHeightToNormalTexture(THREE, heightData, width, height, strength, opts);
}

function buildTexturePairFromPixelFn(THREE, size, pixelFn, opts = {}) {
  const {
    normalStrength = 2.8,
    anisotropy = 8,
    repeat = true,
    externalNormalFn = null,
    buildRoughness = true
  } = opts;

  const w = hasDomCanvas() ? size : 32;
  const h = w;
  const albedoBytes = new Uint8Array(w * h * 4);
  const roughBytes = buildRoughness ? new Uint8Array(w * h * 4) : null;
  const heightField = new Float32Array(w * h);
  const out = { r: 128, g: 128, b: 128, height: 0.5, rough: 0.85 };

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      pixelFn(u, v, out);
      const idx = y * w + x;
      const o = idx * 4;
      albedoBytes[o] = clamp(Math.round(out.r), 0, 255);
      albedoBytes[o + 1] = clamp(Math.round(out.g), 0, 255);
      albedoBytes[o + 2] = clamp(Math.round(out.b), 0, 255);
      albedoBytes[o + 3] = 255;
      heightField[idx] = clamp(out.height, 0, 1);
      if (roughBytes) {
        const rv = clamp(Math.round(out.rough * 255), 0, 255);
        roughBytes[o] = rv;
        roughBytes[o + 1] = rv;
        roughBytes[o + 2] = rv;
        roughBytes[o + 3] = 255;
      }
    }
  }

  let map;
  let roughnessMap = null;
  if (hasDomCanvas()) {
    const ac = makeCanvas(w, h);
    const actx = ac.getContext('2d');
    const aImg = actx.createImageData(w, h);
    aImg.data.set(albedoBytes);
    actx.putImageData(aImg, 0, 0);
    map = configureTexture(THREE, new THREE.CanvasTexture(ac), { isColor: true, repeat, anisotropy });

    if (roughBytes) {
      const rc = makeCanvas(w, h);
      const rctx = rc.getContext('2d');
      const rImg = rctx.createImageData(w, h);
      rImg.data.set(roughBytes);
      rctx.putImageData(rImg, 0, 0);
      roughnessMap = configureTexture(THREE, new THREE.CanvasTexture(rc), { isColor: false, repeat, anisotropy });
    }
  } else {
    map = makeHeadlessDataTexture(THREE, albedoBytes, w, h, { isColor: true, repeat, anisotropy });
    if (roughBytes) {
      roughnessMap = makeHeadlessDataTexture(THREE, roughBytes, w, h, { isColor: false, repeat, anisotropy });
    }
  }

  const normalMap = buildNormalFromHeightField(
    THREE,
    heightField,
    w,
    h,
    normalStrength,
    externalNormalFn,
    { repeat, anisotropy }
  );

  return { map, normalMap, roughnessMap };
}

// ============================================================================
// 3. PROCEDURAL PBR BARK, SAGUARO RIB & DESERT ROCK TEXTURE SETS
// ============================================================================

function createPalmBarkTextures(THREE, size, opts) {
  return buildTexturePairFromPixelFn(
    THREE,
    size,
    (u, v, out) => {
      // Criss-crossing diamond petiole boot scars + fibrous vertical strands
      const cols = 7;
      const rows = 14;
      const du = u * cols;
      const dv = v * rows;
      const rowIdx = Math.floor(dv);
      const stagger = (rowIdx & 1) * 0.5;
      const fx = ((du + stagger) % 1 + 1) % 1 - 0.5;
      const fy = (dv % 1 + 1) % 1 - 0.5;

      // Diamond boot silhouette with raised outer lip and recessed dark pocket
      const diamond = Math.abs(fx) * 1.45 + Math.abs(fy) * 1.18;
      const bootPlate = 1.0 - smoothstep(0.46, 0.78, diamond);
      const lipRidge = Math.exp(-Math.pow((diamond - 0.56) * 9.5, 2));
      const pocketShadow = smoothstep(0.55, 0.85, diamond);
      const ringBand = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * rows + periodicFBM(u, v, 4, 4, 2, 11) * 1.3);

      const fiber = periodicFBM(u, v, 32, 6, 3, 21);
      const macro = periodicFBM(u, v, 4, 4, 3, 31);
      const fine = periodicValueNoise(u, v, 64, 32, 41);

      const h = clamp(
        0.22 + bootPlate * 0.44 + lipRidge * 0.24 - pocketShadow * 0.22 + fiber * 0.16 + fine * 0.06,
        0,
        1
      );

      // Sun-weathered Southern California / Coachella warm grey-tan fibrous bark
      const weatherMix = clamp(macro * 0.85 + ringBand * 0.2, 0, 1);
      const baseR = lerp(112, 146, weatherMix);
      const baseG = lerp(94, 122, weatherMix);
      const baseB = lerp(74, 96, weatherMix);

      const shade = 0.58 + 0.46 * h - pocketShadow * 0.22 + lipRidge * 0.14;
      out.r = baseR * shade + (fiber - 0.5) * 24;
      out.g = baseG * shade + (fiber - 0.5) * 20;
      out.b = baseB * shade + (fiber - 0.5) * 16;
      out.height = h;
      out.rough = clamp(0.84 + pocketShadow * 0.12 - lipRidge * 0.08 + (fine - 0.5) * 0.08, 0.65, 0.98);
    },
    { ...opts, normalStrength: 3.4 }
  );
}

function createHardwoodBarkTextures(THREE, size, opts) {
  return buildTexturePairFromPixelFn(
    THREE,
    size,
    (u, v, out) => {
      // Deeply furrowed anastomosing hardwood bark (Olive / Jacaranda / Ficus / Sycamore / Cypress)
      const warp = periodicFBM(u, v, 4, 4, 3, 53) * 0.16;
      const ridge1 = Math.sin((u + warp) * Math.PI * 2 * 10);
      const ridge2 = Math.sin((u * 2 - warp * 1.4) * Math.PI * 2 * 7 + v * Math.PI * 2 * 2);
      const ridgeCombo = clamp(0.5 + 0.34 * ridge1 + 0.18 * ridge2, 0, 1);
      const fissure = smoothstep(0.18, 0.52, ridgeCombo);

      const plates = periodicFBM(u, v, 8, 24, 4, 67);
      const micro = periodicFBM(u, v, 32, 32, 2, 79);
      const lichen = smoothstep(0.68, 0.84, periodicFBM(u, v, 6, 6, 3, 91));

      const h = clamp(fissure * 0.62 + plates * 0.28 + micro * 0.1, 0, 1);

      const darkR = 54;
      const darkG = 45;
      const darkB = 38;
      const lightR = 132;
      const lightG = 117;
      const lightB = 102;

      let r = lerp(darkR, lightR, h);
      let g = lerp(darkG, lightG, h);
      let b = lerp(darkB, lightB, h);

      // Subtle pale Mediterranean bark dust / lichen mottling
      r = lerp(r, 152, lichen * 0.26);
      g = lerp(g, 150, lichen * 0.28);
      b = lerp(b, 134, lichen * 0.24);

      out.r = r;
      out.g = g;
      out.b = b;
      out.height = h;
      out.rough = clamp(0.86 + (1 - fissure) * 0.12 - micro * 0.06, 0.72, 0.99);
    },
    { ...opts, normalStrength: 3.6 }
  );
}

function createSaguaroSkinTextures(THREE, size, opts) {
  return buildTexturePairFromPixelFn(
    THREE,
    size,
    (u, v, out) => {
      // 12 vertical pleated ribs across u in [0..1] + rhythmic woolly spine areoles along rib crests
      const ribs = 12;
      const ribPhase = u * ribs * Math.PI * 2;
      const ribCos = Math.cos(ribPhase); // +1 on rib crest, -1 in recessed pleat valley
      const ribShape = 0.5 + 0.5 * ribCos;

      // Subtle horizontal seasonal growth constrictions
      const growthBand = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 6 + periodicFBM(u, v, 4, 4, 2, 101) * 0.5);

      // Spine areoles perched neatly along each rib crest (cos > 0.88)
      const uInRib = ((u * ribs) % 1 + 1) % 1;
      const duCrest = Math.min(uInRib, 1 - uInRib) * 2.0; // 0 right on crest
      const areoleRows = 28;
      const vInRow = ((v * areoleRows) % 1 + 1) % 1 - 0.5;
      const areoleDist = Math.hypot(duCrest * 3.8, vInRow * 2.4);
      const areoleBump = 1.0 - smoothstep(0.12, 0.34, areoleDist);

      // Tiny radiating spine star streaks around each areole
      const spineAng = Math.atan2(vInRow * 2.4, (uInRib > 0.5 ? uInRib - 1 : uInRib) * 7.6);
      const spineRays = Math.pow(Math.max(0, Math.cos(spineAng * 7)), 6);
      const spineHalo = (1.0 - smoothstep(0.22, 0.75, areoleDist)) * spineRays * smoothstep(0.15, 0.28, areoleDist);

      const skinGrain = periodicFBM(u, v, 16, 16, 3, 113);
      const macroMottle = periodicFBM(u, v, 4, 4, 3, 127);

      const h = clamp(
        0.18 + ribShape * 0.52 + growthBand * 0.05 + skinGrain * 0.07 + areoleBump * 0.24,
        0,
        1
      );

      // Waxy Sonoran sage-emerald green, darker in rib creases, sunlit yellow-green on crests
      let r = lerp(52, 98, ribShape) + (macroMottle - 0.5) * 18 + (skinGrain - 0.5) * 12;
      let g = lerp(84, 134, ribShape) + (macroMottle - 0.5) * 20 + (skinGrain - 0.5) * 14;
      let b = lerp(46, 74, ribShape) + (macroMottle - 0.5) * 12;

      // Woolly pale-tan areole cushions + silvery-tan radiating needle stars
      r = lerp(r, 206, areoleBump * 0.72 + spineHalo * 0.45);
      g = lerp(g, 194, areoleBump * 0.72 + spineHalo * 0.44);
      b = lerp(b, 158, areoleBump * 0.70 + spineHalo * 0.40);

      out.r = r;
      out.g = g;
      out.b = b;
      out.height = h;
      out.rough = clamp(0.68 + (1 - ribShape) * 0.16 + areoleBump * 0.22 - skinGrain * 0.06, 0.56, 0.96);
    },
    { ...opts, normalStrength: 3.2 }
  );
}

function createDesertRockTextures(THREE, size, opts) {
  return buildTexturePairFromPixelFn(
    THREE,
    size,
    (u, v, out) => {
      // Stratified Southwestern sandstone / desert-varnish granite
      const warp = periodicFBM(u, v, 4, 4, 3, 141) * 0.14;
      const strata = Math.sin((v + warp) * Math.PI * 2 * 9) * 0.5 + 0.5;
      const fineStrata = Math.sin((v + warp * 0.6) * Math.PI * 2 * 24) * 0.5 + 0.5;
      const cracks = Math.abs(periodicFBM(u, v, 6, 6, 3, 157) - 0.5) * 2.0;
      const crackLine = 1.0 - smoothstep(0.03, 0.14, cracks);
      const grit = periodicFBM(u, v, 24, 24, 3, 173);
      const mineral = periodicValueNoise(u, v, 64, 64, 191);

      const h = clamp(0.24 + strata * 0.36 + fineStrata * 0.14 + grit * 0.24 - crackLine * 0.32, 0, 1);

      // Neutral-warm pale desert sandstone base so per-instance tinting shifts effortlessly between Mojave tan & Sonoran red-ochre
      let r = lerp(152, 214, h) + (strata - 0.5) * 20;
      let g = lerp(130, 186, h) + (fineStrata - 0.5) * 14;
      let b = lerp(108, 154, h) - (strata - 0.5) * 8;

      // Dark fracture crevices + subtle desert varnish speckles
      r = lerp(r, 78, crackLine * 0.65);
      g = lerp(g, 64, crackLine * 0.65);
      b = lerp(b, 54, crackLine * 0.65);
      if (mineral > 0.86) {
        r += 16;
        g += 14;
        b += 10;
      }

      out.r = r;
      out.g = g;
      out.b = b;
      out.height = h;
      out.rough = clamp(0.84 + crackLine * 0.12 - mineral * 0.08, 0.7, 0.98);
    },
    { ...opts, normalStrength: 3.8 }
  );
}

// ============================================================================
// 4. PROCEDURAL 512x512 ALPHA-CUTOUT BOTANICAL CLUSTER & FROND TEXTURES
// ============================================================================

function makeAlphaBotanicalTexture(THREE, size, fallbackRgb, drawFn, anisotropy = 8) {
  if (!hasDomCanvas()) {
    return makeSolidHeadlessTexture(THREE, [fallbackRgb[0], fallbackRgb[1], fallbackRgb[2], 255], {
      isColor: true,
      repeat: false,
      anisotropy
    });
  }
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  drawFn(ctx, size);
  padAlphaColorBleed(ctx, size, fallbackRgb, 5);
  return configureTexture(THREE, new THREE.CanvasTexture(canvas), {
    isColor: true,
    repeat: false,
    anisotropy
  });
}

function drawLeafShape(ctx, cx, cy, len, wid, angle, fillStyle, veinStyle, curve = 0.0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(wid * 0.9, -len * 0.28, wid * 0.72 + curve * len, -len * 0.76, curve * len, -len);
  ctx.bezierCurveTo(-wid * 0.72 + curve * len, -len * 0.76, -wid * 0.9, -len * 0.28, 0, 0);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();

  if (veinStyle) {
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.06);
    ctx.quadraticCurveTo(curve * len * 0.5, -len * 0.5, curve * len * 0.94, -len * 0.92);
    ctx.strokeStyle = veinStyle;
    ctx.lineWidth = Math.max(0.8, wid * 0.13);
    ctx.stroke();
  }
  ctx.restore();
}

function createFanPalmFrondTexture(THREE, size, anisotropy) {
  return makeAlphaBotanicalTexture(
    THREE,
    size,
    [76, 114, 58],
    (ctx, s) => {
      const rand = mulberry32(4101);
      const cx = s * 0.5;
      const hastulaY = s * 0.65;

      // Woody green-ochre petiole stalk rising from bottom center (v = 0)
      const stalkGrad = ctx.createLinearGradient(cx, s * 0.99, cx, hastulaY);
      stalkGrad.addColorStop(0, '#78633d');
      stalkGrad.addColorStop(0.55, '#6a7840');
      stalkGrad.addColorStop(1, '#58783c');
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.028, s * 0.995);
      ctx.lineTo(cx - s * 0.017, hastulaY);
      ctx.lineTo(cx + s * 0.017, hastulaY);
      ctx.lineTo(cx + s * 0.028, s * 0.995);
      ctx.closePath();
      ctx.fillStyle = stalkGrad;
      ctx.fill();

      // Tiny characteristic saw-tooth petiole spines along stalk edges
      ctx.fillStyle = '#8b6a3b';
      for (let i = 0; i < 8; i++) {
        const y = lerp(s * 0.95, hastulaY + s * 0.03, i / 7);
        const hw = lerp(s * 0.026, s * 0.017, i / 7);
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + side * hw, y);
          ctx.lineTo(cx + side * (hw + s * 0.015), y - s * 0.011);
          ctx.lineTo(cx + side * hw, y - s * 0.018);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 29 radiating deeply-pleated palmate fan leaf segments spanning ~215 degrees
      const segs = 29;
      const arcSpan = Math.PI * 1.18;
      for (let i = 0; i < segs; i++) {
        const frac = i / (segs - 1);
        const centered = Math.abs(frac - 0.5) * 2; // 0 at center, 1 at outer wings
        const ang = -Math.PI * 0.5 + (frac - 0.5) * arcSpan + (rand() - 0.5) * 0.018;
        const radius = s * (0.58 - centered * 0.18) * (0.94 + rand() * 0.11);
        const halfBase = s * 0.014;
        const halfMid = s * (0.026 - centered * 0.004);
        const splitLen = radius * (0.58 + rand() * 0.14);

        ctx.save();
        ctx.translate(cx, hastulaY);
        ctx.rotate(ang + Math.PI * 0.5);

        // Two-tone pleated segment (sunlit side + shaded fold side)
        const gBase = ctx.createLinearGradient(0, 0, 0, -radius);
        const greenShift = Math.round((rand() - 0.5) * 14);
        gBase.addColorStop(0, `rgb(${62 + greenShift},${96 + greenShift},${46})`);
        gBase.addColorStop(0.68, `rgb(${78 + greenShift},${122 + greenShift},${56})`);
        gBase.addColorStop(0.92, `rgb(${112 + greenShift},${138 + greenShift},${64})`);
        gBase.addColorStop(1, '#b6a860');

        // Left half of pleated blade
        ctx.beginPath();
        ctx.moveTo(0, s * 0.01);
        ctx.lineTo(-halfMid, -splitLen);
        ctx.lineTo(-halfMid * 0.25, -radius * 0.96);
        ctx.lineTo(0, -radius);
        ctx.closePath();
        ctx.fillStyle = gBase;
        ctx.fill();

        // Right half slightly deeper shaded for crisp accordion pleat readability
        ctx.beginPath();
        ctx.moveTo(0, s * 0.01);
        ctx.lineTo(0, -radius);
        ctx.lineTo(halfMid * 0.28, -radius * 0.94);
        ctx.lineTo(halfMid, -splitLen);
        ctx.lineTo(halfBase * 0.4, 0);
        ctx.closePath();
        ctx.fillStyle = `rgba(38,68,28,0.88)`;
        ctx.fill();
        ctx.fillStyle = gBase;
        ctx.globalAlpha = 0.72;
        ctx.fill();
        ctx.globalAlpha = 1.0;

        // Bright central spine rib
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -radius * 0.95);
        ctx.strokeStyle = 'rgba(164, 186, 108, 0.55)';
        ctx.lineWidth = s * 0.0032;
        ctx.stroke();

        // Characteristic Washingtonia filifera golden curly cottony filaments near clefts
        if (i % 3 === 1 && centered < 0.8) {
          ctx.beginPath();
          ctx.moveTo(halfMid * 0.8, -splitLen * 0.92);
          ctx.quadraticCurveTo(
            halfMid * 1.9,
            -splitLen * 0.78,
            halfMid * 1.15,
            -splitLen * 0.62
          );
          ctx.strokeStyle = 'rgba(202, 184, 128, 0.75)';
          ctx.lineWidth = s * 0.0028;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Woody triangular hastula crest at center of fan
      ctx.beginPath();
      ctx.arc(cx, hastulaY, s * 0.036, 0, Math.PI * 2);
      ctx.fillStyle = '#5c723c';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.024, hastulaY + s * 0.01);
      ctx.lineTo(cx, hastulaY - s * 0.045);
      ctx.lineTo(cx + s * 0.024, hastulaY + s * 0.01);
      ctx.closePath();
      ctx.fillStyle = '#927c4e';
      ctx.fill();
    },
    anisotropy
  );
}

function createDatePalmFrondTexture(THREE, size, anisotropy) {
  return makeAlphaBotanicalTexture(
    THREE,
    size,
    [72, 106, 62],
    (ctx, s) => {
      const rand = mulberry32(4202);
      const cx = s * 0.5;

      // Central rachis stem running bottom (v = 0) to tip (v = 1)
      const rachisGrad = ctx.createLinearGradient(cx, s * 0.99, cx, s * 0.02);
      rachisGrad.addColorStop(0, '#806a44');
      rachisGrad.addColorStop(0.35, '#76844b');
      rachisGrad.addColorStop(1, '#5d7c46');

      ctx.beginPath();
      ctx.moveTo(cx - s * 0.018, s * 0.995);
      ctx.lineTo(cx - s * 0.003, s * 0.025);
      ctx.lineTo(cx + s * 0.003, s * 0.025);
      ctx.lineTo(cx + s * 0.018, s * 0.995);
      ctx.closePath();
      ctx.fillStyle = rachisGrad;
      ctx.fill();

      // 38 pairs of long feathery Phoenix dactylifera pinnate leaflets
      const pairs = 38;
      for (let i = 0; i < pairs; i++) {
        const frac = i / (pairs - 1); // 0 = base, 1 = tip
        const y = lerp(s * 0.93, s * 0.045, frac);

        // Smooth feather silhouette envelope (shorter basal spines -> wide graceful plume -> tapered spear tip)
        const env = Math.pow(Math.sin(Math.pow(frac, 0.78) * Math.PI), 0.72);
        const leafletLen = s * (0.09 + 0.39 * env) * (0.93 + rand() * 0.14);
        const leafletW = s * (0.012 + 0.010 * env);
        // Angle sweeps progressively more forward toward frond apex
        const sweepAngle = lerp(0.96, 0.34, frac);

        for (const side of [-1, 1]) {
          const jitter = (rand() - 0.5) * 0.06;
          const ang = side * (sweepAngle + jitter);
          const droopCurve = side * (0.07 + 0.05 * env);

          // Dusty glaucous blue-green Coachella date palm leaflets
          const shift = Math.round((rand() - 0.5) * 16);
          const lg = ctx.createLinearGradient(0, 0, 0, -leafletLen);
          lg.addColorStop(0, `rgb(${56 + shift},${88 + shift},${54})`);
          lg.addColorStop(0.55, `rgb(${76 + shift},${114 + shift},${72})`);
          lg.addColorStop(0.9, `rgb(${98 + shift},${128 + shift},${76})`);
          lg.addColorStop(1, '#a9b570');

          ctx.save();
          ctx.translate(cx + side * s * 0.005, y);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(
            leafletW * 1.15,
            -leafletLen * 0.38,
            droopCurve * leafletLen,
            -leafletLen
          );
          ctx.quadraticCurveTo(
            -leafletW * 0.95,
            -leafletLen * 0.42,
            0,
            s * 0.004
          );
          ctx.closePath();
          ctx.fillStyle = lg;
          ctx.fill();

          // Crisp longitudinal V-fold midrib highlight
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(
            droopCurve * leafletLen * 0.35,
            -leafletLen * 0.48,
            droopCurve * leafletLen * 0.94,
            -leafletLen * 0.94
          );
          ctx.strokeStyle = 'rgba(162, 186, 134, 0.48)';
          ctx.lineWidth = Math.max(0.9, s * 0.0024);
          ctx.stroke();
          ctx.restore();
        }
      }
    },
    anisotropy
  );
}

/**
 * Dual-zone atlas for palm petiole skirt + golden Coachella date clusters:
 *   u in [0.00 .. 0.66]: dry fibrous shredded hanging palm thatch fronds
 *   u in [0.68 .. 1.00]: hanging golden-amber date fruit panicle cluster
 */
function createPalmSkirtAndDatesTexture(THREE, size, anisotropy) {
  return makeAlphaBotanicalTexture(
    THREE,
    size,
    [138, 112, 74],
    (ctx, s) => {
      const rand = mulberry32(4303);

      // LEFT 66%: Shaggy dry weathered tan-ochre drooping thatch fronds
      const thatchW = s * 0.64;
      const strands = 42;
      for (let i = 0; i < strands; i++) {
        const frac = (i + 0.5) / strands;
        const sx = s * 0.03 + frac * (thatchW - s * 0.06);
        const topY = s * (0.01 + rand() * 0.06);
        const len = s * (0.58 + Math.sin(frac * Math.PI) * 0.34) * (0.85 + rand() * 0.2);
        const w = s * (0.016 + rand() * 0.018);
        const sway = (rand() - 0.5) * s * 0.06;

        const g = ctx.createLinearGradient(sx, topY, sx + sway, topY + len);
        const vShift = Math.round((rand() - 0.5) * 26);
        g.addColorStop(0, `rgb(${102 + vShift},${82 + vShift},${54})`);
        g.addColorStop(0.5, `rgb(${152 + vShift},${124 + vShift},${80})`);
        g.addColorStop(1, `rgb(${176 + vShift},${148 + vShift},${96})`);

        ctx.beginPath();
        ctx.moveTo(sx - w * 0.6, topY);
        ctx.quadraticCurveTo(sx + sway * 0.5 - w * 0.45, topY + len * 0.55, sx + sway, topY + len);
        ctx.quadraticCurveTo(sx + sway * 0.5 + w * 0.55, topY + len * 0.55, sx + w * 0.6, topY);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(sx, topY);
        ctx.quadraticCurveTo(sx + sway * 0.5, topY + len * 0.55, sx + sway, topY + len * 0.96);
        ctx.strokeStyle = 'rgba(72, 54, 34, 0.42)';
        ctx.lineWidth = s * 0.0024;
        ctx.stroke();
      }

      // RIGHT 32% (u in 0.69..0.98): Golden Coachella Date Fruit Panicle Cluster
      const dcx = s * 0.84;
      // Golden-ochre fruit stalk
      ctx.strokeStyle = '#c89a2c';
      ctx.lineWidth = s * 0.014;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(dcx, s * 0.04);
      ctx.lineTo(dcx, s * 0.24);
      ctx.stroke();

      // Hanging date strands + plump golden-amber dates
      const dateStrands = 12;
      for (let i = 0; i < dateStrands; i++) {
        const f = (i / (dateStrands - 1)) - 0.5;
        const endX = dcx + f * s * 0.23 + (rand() - 0.5) * s * 0.02;
        const endY = s * (0.64 + (1 - Math.abs(f) * 1.4) * 0.24);
        ctx.strokeStyle = '#b98824';
        ctx.lineWidth = s * 0.0045;
        ctx.beginPath();
        ctx.moveTo(dcx, s * 0.2);
        ctx.quadraticCurveTo(dcx + f * s * 0.16, s * 0.4, endX, endY);
        ctx.stroke();

        // Clusters of glossy amber-gold dates along each strand
        const berries = 8;
        for (let b = 0; b < berries; b++) {
          const t = 0.22 + (b / (berries - 1)) * 0.76;
          const bx = lerp(dcx, endX, t) + (rand() - 0.5) * s * 0.018;
          const by = lerp(s * 0.22, endY, t) + (rand() - 0.5) * s * 0.012;
          const rx = s * (0.013 + rand() * 0.005);
          const ry = s * (0.020 + rand() * 0.006);
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate((rand() - 0.5) * 0.5);
          const bg = ctx.createRadialGradient(-rx * 0.3, -ry * 0.3, rx * 0.1, 0, 0, ry);
          bg.addColorStop(0, '#f7cd54');
          bg.addColorStop(0.55, '#d69422');
          bg.addColorStop(1, '#8c5312');
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    },
    anisotropy
  );
}

function createLeafClusterTexture(THREE, species, size, anisotropy) {
  const specs = {
    olive: {
      seed: 5101,
      fallback: [92, 118, 76],
      twigColor: '#6d6253',
      leafCount: 118,
      leafLen: [0.068, 0.112],
      leafWid: [0.017, 0.028],
      palette: ['#4b6a3c', '#5b7a49', '#6e8c5b', '#879f78', '#3f5c34', '#98ad8a'],
      vein: 'rgba(190, 206, 174, 0.55)',
      blossomColor: null
    },
    jacaranda: {
      seed: 5202,
      fallback: [134, 102, 196],
      twigColor: '#5c524b',
      leafCount: 84,
      leafLen: [0.056, 0.092],
      leafWid: [0.014, 0.022],
      palette: ['#4c7a38', '#5c8c42', '#3f6a30', '#6c9c4c'],
      vein: 'rgba(154, 198, 114, 0.45)',
      blossomColor: ['#8c62d8', '#a67ef0', '#774ec4', '#bfa0fa', '#9b71e6'],
      blossomCount: 135
    },
    ficus: {
      seed: 5303,
      fallback: [56, 102, 48],
      twigColor: '#5c4d3e',
      leafCount: 92,
      leafLen: [0.088, 0.135],
      leafWid: [0.036, 0.056],
      palette: ['#285428', '#356831', '#427c39', '#569043', '#234a24', '#699d4a'],
      vein: 'rgba(148, 188, 108, 0.5)',
      blossomColor: null
    },
    sycamore: {
      seed: 5404,
      fallback: [108, 132, 68],
      twigColor: '#8d806e',
      leafCount: 58,
      leafLen: [0.115, 0.175],
      leafWid: [0.068, 0.098],
      palette: ['#5a7a3a', '#6d8c44', '#829c4c', '#4c6b32', '#979b4d', '#a68d46'],
      vein: 'rgba(182, 198, 122, 0.52)',
      palmate: true,
      blossomColor: null
    },
    desert_willow: {
      seed: 5505,
      fallback: [108, 128, 86],
      twigColor: '#786858',
      leafCount: 112,
      leafLen: [0.092, 0.148],
      leafWid: [0.012, 0.019],
      palette: ['#5f814c', '#73945d', '#86a270', '#507040', '#96ae7f'],
      vein: 'rgba(184, 204, 158, 0.45)',
      blossomColor: ['#d882a6', '#e6a0be', '#c66a90', '#f0bfd4'],
      blossomCount: 44
    }
  };
  const cfg = specs[species] || specs.olive;

  return makeAlphaBotanicalTexture(
    THREE,
    size,
    cfg.fallback,
    (ctx, s) => {
      const rand = mulberry32(cfg.seed);
      const twigs = [];

      // Paint radiating organic forked woody twigs from lower-center (s*0.5, s*0.92)
      const drawBranch = (x0, y0, len, ang, width, depth) => {
        const xm = x0 + Math.cos(ang) * len * 0.5 + (rand() - 0.5) * len * 0.18;
        const ym = y0 + Math.sin(ang) * len * 0.5 + (rand() - 0.5) * len * 0.18;
        const x1 = x0 + Math.cos(ang) * len;
        const y1 = y0 + Math.sin(ang) * len;

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(xm, ym, x1, y1);
        ctx.strokeStyle = cfg.twigColor;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.stroke();

        twigs.push({ x0, y0, xm, ym, x1, y1, ang });

        if (depth > 0) {
          const children = depth === 2 ? 3 : 2;
          for (let c = 0; c < children; c++) {
            const t = 0.45 + (c / Math.max(1, children - 1)) * 0.52;
            const bx = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * xm + t * t * x1;
            const by = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * ym + t * t * y1;
            const spread = (c - (children - 1) * 0.5) * 0.68 + (rand() - 0.5) * 0.25;
            drawBranch(bx, by, len * (0.58 + rand() * 0.18), ang + spread, width * 0.64, depth - 1);
          }
        }
      };

      drawBranch(s * 0.5, s * 0.92, s * 0.34, -Math.PI * 0.5 + (rand() - 0.5) * 0.16, s * 0.017, 2);
      drawBranch(s * 0.5, s * 0.86, s * 0.28, -Math.PI * 0.5 - 0.68, s * 0.012, 1);
      drawBranch(s * 0.5, s * 0.86, s * 0.28, -Math.PI * 0.5 + 0.68, s * 0.012, 1);

      // Paint dozens of individual overlapping leaves anchored along the twig network
      for (let i = 0; i < cfg.leafCount; i++) {
        const tw = twigs[Math.floor(rand() * twigs.length)];
        const t = 0.15 + rand() * 0.92;
        const bx = (1 - t) * (1 - t) * tw.x0 + 2 * (1 - t) * t * tw.xm + t * t * tw.x1;
        const by = (1 - t) * (1 - t) * tw.y0 + 2 * (1 - t) * t * tw.ym + t * t * tw.y1;

        // Keep comfortable alpha margin inside canvas edges
        const lx = clamp(bx + (rand() - 0.5) * s * 0.09, s * 0.1, s * 0.9);
        const ly = clamp(by + (rand() - 0.5) * s * 0.09, s * 0.1, s * 0.9);
        const len = s * lerp(cfg.leafLen[0], cfg.leafLen[1], rand());
        const wid = s * lerp(cfg.leafWid[0], cfg.leafWid[1], rand());
        const side = rand() < 0.5 ? -1 : 1;
        const ang = tw.ang + Math.PI * 0.5 + side * (0.35 + rand() * 0.95);
        const col = cfg.palette[Math.floor(rand() * cfg.palette.length)];

        if (cfg.palmate) {
          // 5-lobed California Sycamore maple-like leaf
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(ang);
          const lobes = [
            [-0.85, 0.52, 0.42],
            [-0.42, 0.84, 0.5],
            [0.0, 1.0, 0.54],
            [0.42, 0.84, 0.5],
            [0.85, 0.52, 0.42]
          ];
          for (const [la, lr, lw] of lobes) {
            drawLeafShape(ctx, 0, 0, len * lr, wid * lw * 0.55, la, col, cfg.vein, 0);
          }
          ctx.restore();
        } else {
          drawLeafShape(ctx, lx, ly, len, wid, ang, col, cfg.vein, (rand() - 0.5) * 0.24);
        }
      }

      // Trumpet blossom panicles for Jacaranda & Desert Willow
      if (cfg.blossomColor && cfg.blossomCount) {
        for (let i = 0; i < cfg.blossomCount; i++) {
          const tw = twigs[Math.floor(rand() * twigs.length)];
          const t = 0.28 + rand() * 0.82;
          const bx = (1 - t) * (1 - t) * tw.x0 + 2 * (1 - t) * t * tw.xm + t * t * tw.x1;
          const by = (1 - t) * (1 - t) * tw.y0 + 2 * (1 - t) * t * tw.ym + t * t * tw.y1;
          const fx = clamp(bx + (rand() - 0.5) * s * 0.14, s * 0.08, s * 0.92);
          const fy = clamp(by + (rand() - 0.5) * s * 0.14, s * 0.08, s * 0.9);
          const ang = (rand() - 0.5) * Math.PI * 2;
          const flen = s * (0.038 + rand() * 0.036);
          const fwid = s * (0.02 + rand() * 0.018);
          const col = cfg.blossomColor[Math.floor(rand() * cfg.blossomColor.length)];

          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(ang);
          // Tubular bell flower
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-fwid * 0.45, -flen * 0.45, -fwid * 0.95, -flen * 0.78, -fwid * 0.65, -flen);
          ctx.quadraticCurveTo(0, -flen * 0.86, fwid * 0.65, -flen);
          ctx.bezierCurveTo(fwid * 0.95, -flen * 0.78, fwid * 0.45, -flen * 0.45, 0, 0);
          ctx.closePath();
          ctx.fillStyle = col;
          ctx.fill();

          // Pale lilac/pink throat highlight
          ctx.beginPath();
          ctx.arc(0, -flen * 0.76, fwid * 0.34, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(244, 232, 255, 0.52)';
          ctx.fill();
          ctx.restore();
        }
      }
    },
    anisotropy
  );
}

function createCypressSprayTexture(THREE, size, anisotropy) {
  return makeAlphaBotanicalTexture(
    THREE,
    size,
    [42, 74, 44],
    (ctx, s) => {
      const rand = mulberry32(5606);

      // Central woody upward stem
      ctx.strokeStyle = '#5a4636';
      ctx.lineWidth = s * 0.018;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.95);
      ctx.quadraticCurveTo(s * 0.49, s * 0.52, s * 0.5, s * 0.1);
      ctx.stroke();

      // Layered feathery scale-leaf branchlet sprays cupping upward
      const palettes = ['#1c3a22', '#264b2a', '#315d34', '#3f6e3e', '#224528', '#4c7b46'];
      const sprays = 74;
      for (let i = 0; i < sprays; i++) {
        const frac = i / (sprays - 1);
        const y = lerp(s * 0.9, s * 0.1, frac);
        // Flame-tapered spray envelope
        const env = Math.sin(Math.pow(frac, 0.75) * Math.PI);
        const side = i % 2 === 0 ? -1 : 1;
        const spreadX = side * s * (0.04 + env * 0.28) * (0.55 + rand() * 0.6);
        const cx = s * 0.5 + spreadX * 0.55;
        const len = s * (0.08 + env * 0.15) * (0.8 + rand() * 0.35);
        const ang = side * (0.15 + (1 - frac * 0.5) * 0.42 + (rand() - 0.5) * 0.25);

        // Paint each cypress spray as a dense comb of fine upward scale-needle tufts
        ctx.save();
        ctx.translate(cx, y);
        ctx.rotate(ang);
        const col = palettes[Math.floor(rand() * palettes.length)];
        ctx.strokeStyle = col;
        ctx.fillStyle = col;

        // Branchlet rachis
        ctx.lineWidth = s * 0.014;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -len);
        ctx.stroke();

        // Fine overlapping feathery scale needles along branchlet
        const tufts = 9;
        for (let k = 0; k < tufts; k++) {
          const kf = k / (tufts - 1);
          const ky = -kf * len;
          const kLen = len * (0.38 - kf * 0.16);
          for (const ns of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(0, ky);
            ctx.quadraticCurveTo(ns * kLen * 0.55, ky - kLen * 0.45, ns * kLen * 0.45, ky - kLen);
            ctx.quadraticCurveTo(ns * kLen * 0.12, ky - kLen * 0.55, 0, ky - kLen * 0.18);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Subtle cypress woody seed cones near inner stems
      for (let c = 0; c < 6; c++) {
        const cx = s * (0.4 + rand() * 0.2);
        const cy = s * (0.35 + rand() * 0.45);
        ctx.fillStyle = '#6c5741';
        ctx.beginPath();
        ctx.ellipse(cx, cy, s * 0.016, s * 0.02, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    anisotropy
  );
}

function createCreosoteClusterTexture(THREE, size, anisotropy) {
  return makeAlphaBotanicalTexture(
    THREE,
    size,
    [114, 122, 62],
    (ctx, s) => {
      const rand = mulberry32(5707);
      const twigs = [];

      // Resinous gnarled dark Mojave/Sonoran creosote twigs radiating upward
      const drawTwig = (x0, y0, len, ang, w, depth) => {
        const xm = x0 + Math.cos(ang) * len * 0.52 + (rand() - 0.5) * len * 0.24;
        const ym = y0 + Math.sin(ang) * len * 0.52 + (rand() - 0.5) * len * 0.24;
        const x1 = x0 + Math.cos(ang) * len;
        const y1 = y0 + Math.sin(ang) * len;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(xm, ym, x1, y1);
        ctx.strokeStyle = depth === 2 ? '#594b3c' : '#6a5b46';
        ctx.lineWidth = w;
        ctx.lineCap = 'round';
        ctx.stroke();
        twigs.push({ x0, y0, xm, ym, x1, y1, ang });
        if (depth > 0) {
          for (let c = 0; c < 2; c++) {
            const t = 0.42 + c * 0.48;
            const bx = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * xm + t * t * x1;
            const by = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * ym + t * t * y1;
            const da = (c === 0 ? -1 : 1) * (0.38 + rand() * 0.42);
            drawTwig(bx, by, len * (0.6 + rand() * 0.2), ang + da, w * 0.65, depth - 1);
          }
        }
      };

      for (let b = 0; b < 5; b++) {
        const ang = -Math.PI * 0.5 + (b - 2) * 0.34 + (rand() - 0.5) * 0.12;
        drawTwig(s * 0.5, s * 0.94, s * (0.28 + rand() * 0.11), ang, s * 0.012, 2);
      }

      // Hundreds of tiny paired resinous olive-yellow-green Larrea leaflets
      const leafCols = ['#637033', '#75823d', '#868d46', '#505c2a', '#96984d', '#6d7a38'];
      for (let i = 0; i < 240; i++) {
        const tw = twigs[Math.floor(rand() * twigs.length)];
        const t = 0.12 + rand() * 0.92;
        const bx = (1 - t) * (1 - t) * tw.x0 + 2 * (1 - t) * t * tw.xm + t * t * tw.x1;
        const by = (1 - t) * (1 - t) * tw.y0 + 2 * (1 - t) * t * tw.ym + t * t * tw.y1;
        const lx = clamp(bx + (rand() - 0.5) * s * 0.055, s * 0.06, s * 0.94);
        const ly = clamp(by + (rand() - 0.5) * s * 0.055, s * 0.06, s * 0.92);
        const len = s * (0.024 + rand() * 0.022);
        const wid = s * (0.01 + rand() * 0.008);
        const ang = rand() * Math.PI * 2;
        const col = leafCols[Math.floor(rand() * leafCols.length)];
        drawLeafShape(ctx, lx, ly, len, wid, ang, col, null, 0.18);
        drawLeafShape(ctx, lx, ly, len * 0.88, wid * 0.9, ang + 0.55, col, null, -0.18);
      }

      // Tiny bright yellow 5-petal creosote desert blossoms + fuzzy silver seed puffs
      for (let f = 0; f < 22; f++) {
        const tw = twigs[Math.floor(rand() * twigs.length)];
        const t = 0.5 + rand() * 0.5;
        const fx = clamp(lerp(tw.x0, tw.x1, t) + (rand() - 0.5) * s * 0.05, s * 0.08, s * 0.92);
        const fy = clamp(lerp(tw.y0, tw.y1, t) + (rand() - 0.5) * s * 0.05, s * 0.08, s * 0.88);
        if (f % 4 === 0) {
          ctx.fillStyle = '#ddd8c4';
          ctx.beginPath();
          ctx.arc(fx, fy, s * 0.011, 0, Math.PI * 2);
          ctx.fill();
        } else {
          for (let p = 0; p < 5; p++) {
            const pa = (p / 5) * Math.PI * 2 + rand() * 0.2;
            ctx.fillStyle = '#e6c83c';
            ctx.beginPath();
            ctx.ellipse(
              fx + Math.cos(pa) * s * 0.011,
              fy + Math.sin(pa) * s * 0.011,
              s * 0.009,
              s * 0.005,
              pa,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
          ctx.fillStyle = '#c4861e';
          ctx.beginPath();
          ctx.arc(fx, fy, s * 0.005, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    anisotropy
  );
}

function createSaguaroBlossomTexture(THREE, size, anisotropy) {
  return makeAlphaBotanicalTexture(
    THREE,
    size,
    [244, 240, 224],
    (ctx, s) => {
      const rand = mulberry32(5808);
      const cx = s * 0.5;
      const cy = s * 0.5;

      // Paint a lush crown rosette of 5 waxy creamy-white Sonoran saguaro blossoms
      const flowers = [
        [0, 0, 0.24],
        [-0.22, -0.14, 0.21],
        [0.23, -0.11, 0.21],
        [-0.17, 0.21, 0.20],
        [0.19, 0.19, 0.21]
      ];

      for (const [ox, oy, rad] of flowers) {
        const fx = cx + ox * s;
        const fy = cy + oy * s;
        const r = rad * s;

        // Green scaly calyx rim
        ctx.fillStyle = '#6c844a';
        ctx.beginPath();
        ctx.arc(fx, fy, r * 0.65, 0, Math.PI * 2);
        ctx.fill();

        // Double ring of 16 creamy ivory-white waxy petals
        for (let ring = 0; ring < 2; ring++) {
          const petals = 14;
          for (let p = 0; p < petals; p++) {
            const ang = (p / petals) * Math.PI * 2 + ring * 0.22 + (rand() - 0.5) * 0.08;
            const pLen = r * (ring === 0 ? 1.0 : 0.78);
            const pWid = r * (ring === 0 ? 0.28 : 0.24);
            ctx.save();
            ctx.translate(fx, fy);
            ctx.rotate(ang);
            const pg = ctx.createLinearGradient(0, 0, 0, -pLen);
            pg.addColorStop(0, '#e8e2be');
            pg.addColorStop(0.5, '#fbf9ee');
            pg.addColorStop(1, '#ffffff');
            ctx.fillStyle = pg;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(-pWid, -pLen * 0.35, -pWid * 0.85, -pLen * 0.92, 0, -pLen);
            ctx.bezierCurveTo(pWid * 0.85, -pLen * 0.92, pWid, -pLen * 0.35, 0, 0);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }

        // Dense golden-yellow stamen ring & pistil center
        const sg = ctx.createRadialGradient(fx, fy, r * 0.04, fx, fy, r * 0.38);
        sg.addColorStop(0, '#a48a28');
        sg.addColorStop(0.55, '#f2cc48');
        sg.addColorStop(1, '#e8da88');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(fx, fy, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    anisotropy
  );
}

function createGrassTuftTexture(THREE, size, anisotropy) {
  return makeAlphaBotanicalTexture(
    THREE,
    size,
    [164, 150, 92],
    (ctx, s) => {
      const rand = mulberry32(5909);
      const blades = 44;
      for (let i = 0; i < blades; i++) {
        const frac = i / (blades - 1);
        const bx = s * (0.2 + frac * 0.6) + (rand() - 0.5) * s * 0.05;
        const lean = (frac - 0.5) * s * 0.72 + (rand() - 0.5) * s * 0.18;
        const h = s * (0.48 + Math.sin(frac * Math.PI) * 0.44) * (0.82 + rand() * 0.25);
        const w = s * (0.014 + rand() * 0.012);

        const g = ctx.createLinearGradient(bx, s * 0.99, bx + lean, s - h);
        const warm = rand();
        if (warm < 0.45) {
          g.addColorStop(0, '#5a5e34');
          g.addColorStop(0.45, '#8e8a48');
          g.addColorStop(1, '#d2bd74');
        } else if (warm < 0.8) {
          g.addColorStop(0, '#6a5b38');
          g.addColorStop(0.5, '#b69c5c');
          g.addColorStop(1, '#e2cf8e');
        } else {
          g.addColorStop(0, '#466134');
          g.addColorStop(0.5, '#728b49');
          g.addColorStop(1, '#b8b66c');
        }

        ctx.beginPath();
        ctx.moveTo(bx - w * 0.65, s * 0.995);
        ctx.quadraticCurveTo(bx + lean * 0.35 - w * 0.3, s - h * 0.58, bx + lean, s - h);
        ctx.quadraticCurveTo(bx + lean * 0.35 + w * 0.3, s - h * 0.54, bx + w * 0.65, s * 0.995);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
      }
    },
    anisotropy
  );
}

// ============================================================================
// 5. CUSTOM onBeforeCompile WIND SWAY & TWO-SIDED BACKLIT TRANSLUCENCY
// ============================================================================

function applyFoliageWindAndTranslucency(THREE, material, sharedUniforms, config = {}) {
  const {
    windMode = 0,          // 0: canopy, 1: palmCrown, 2: groundTied, 3: palmSkirt
    windAmp = 0.18,
    windFreq = 1.65,
    windBaseY = 1.2,
    windHeightRef = 4.5,
    translucencyColor = [0.98, 0.94, 0.56],
    translucencyStrength = 0.36,
    enableTranslucency = true,
    cacheTag = 'default'
  } = config;

  const localUniforms = {
    uWindTime: sharedUniforms.uWindTime,
    uWindStrength: sharedUniforms.uWindStrength,
    uSunDirection: sharedUniforms.uSunDirection,
    uWindMode: { value: windMode },
    uWindAmp: { value: windAmp },
    uWindFreq: { value: windFreq },
    uWindBaseY: { value: windBaseY },
    uWindHeightRef: { value: windHeightRef },
    uTranslucencyColor: { value: new THREE.Color(translucencyColor[0], translucencyColor[1], translucencyColor[2]) },
    uTranslucencyStrength: { value: enableTranslucency ? translucencyStrength : 0.0 }
  };

  const patchShader = (shader) => {
    Object.assign(shader.uniforms, localUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWindTime;
uniform float uWindStrength;
uniform float uWindMode;
uniform float uWindAmp;
uniform float uWindFreq;
uniform float uWindBaseY;
uniform float uWindHeightRef;
varying vec3 vFoliageWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  #ifdef USE_INSTANCING
    vec3 fInstOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
    vec3 fRootWorld = (modelMatrix * vec4(fInstOrigin, 1.0)).xyz;
  #else
    vec3 fRootWorld = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
  #endif
  float fPhase = fRootWorld.x * 0.21 + fRootWorld.z * 0.17 + fRootWorld.y * 0.07;
  float fWeight = 0.0;
  if (uWindMode < 0.5) {
    float fH = clamp((position.y - uWindBaseY) / max(uWindHeightRef, 0.5), 0.0, 1.0);
    float fR = clamp(length(position.xz) / 3.0, 0.0, 1.0);
    float fTip = 0.72;
    #ifdef USE_UV
      fTip = 0.52 + 0.48 * clamp(uv.y, 0.0, 1.0);
    #endif
    fWeight = clamp((0.22 + 0.78 * fH) * (0.55 + 0.45 * fR) * fTip, 0.0, 1.25);
  } else if (uWindMode < 1.5) {
    float fFrond = clamp(length(position.xz) / 4.2, 0.0, 1.0);
    #ifdef USE_UV
      fFrond = clamp(uv.y, 0.0, 1.0);
    #endif
    fWeight = fFrond > 0.0 ? pow(fFrond, 1.65) : 0.0;
  } else if (uWindMode < 2.5) {
    float fGroundH = clamp(position.y / max(uWindHeightRef, 0.25), 0.0, 1.0);
    fWeight = fGroundH > 0.0 ? pow(fGroundH, 1.55) : 0.0;
  } else {
    float fSkirtH = clamp(-position.y / max(uWindHeightRef, 0.5), 0.0, 1.0);
    fWeight = fSkirtH > 0.0 ? pow(fSkirtH, 1.45) : 0.0;
  }
  float fT1 = uWindTime * uWindFreq + fPhase;
  float fT2 = uWindTime * (uWindFreq * 2.45) + fPhase * 1.73 + position.x * 1.15 + position.z * 0.95;
  float fGustX = sin(fT1) + 0.36 * sin(fT1 * 0.53 + 1.35) + 0.24 * sin(fT2);
  float fGustZ = cos(fT1 * 0.87 + 0.85) + 0.26 * cos(fT2 * 1.13);
  float fAmp = uWindAmp * uWindStrength * fWeight;
  transformed.x += fGustX * fAmp;
  transformed.z += fGustZ * fAmp * 0.72;
  if (uWindMode > 0.5 && uWindMode < 1.5) {
    transformed.y += (0.45 * sin(fT1 * 1.15 + position.x * 0.55) - 0.14 * abs(fGustX)) * fAmp * 0.62;
  } else if (uWindMode < 0.5) {
    transformed.y += sin(fT2 * 1.2) * fAmp * 0.22;
  }
  #ifdef USE_INSTANCING
    vFoliageWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vFoliageWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif
}`
      );

    if (enableTranslucency) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uSunDirection;
uniform vec3 uTranslucencyColor;
uniform float uTranslucencyStrength;
varying vec3 vFoliageWorldPos;`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
{
  vec3 fViewDir = normalize(cameraPosition - vFoliageWorldPos);
  vec3 fSunDir = normalize(uSunDirection);
  float fBackLit = pow(clamp(dot(fViewDir, -fSunDir), 0.0, 1.0), 2.25);
  float fWrap = 0.24 + 0.76 * fBackLit;
  float fTwoSided = gl_FrontFacing ? 0.42 : 1.0;
  reflectedLight.directDiffuse += diffuseColor.rgb * uTranslucencyColor * (uTranslucencyStrength * fWrap * fTwoSided);
}`
        );
    }
  };

  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile(shader, renderer);
    patchShader(shader);
  };
  material.customProgramCacheKey = () => `foliage-pro-${cacheTag}-m${windMode}-t${enableTranslucency ? 1 : 0}`;
  material.userData = material.userData || {};
  material.userData.applyFoliageShader = patchShader;
  material.userData.foliageWindUniforms = localUniforms;
  return material;
}

// ============================================================================
// 6. INDEXED GEOMETRY SCULPTING PRIMITIVES
// ============================================================================

function mergeIndexedGeometries(THREE, geometries, disposeSources = true) {
  let totalVerts = 0;
  let totalIndices = 0;

  for (const g of geometries) {
    const pos = g.getAttribute('position');
    if (!pos) continue;
    totalVerts += pos.count;
    const idx = g.getIndex();
    totalIndices += idx ? idx.count : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const useUint32 = totalVerts > 65535;
  const indices = useUint32 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const g of geometries) {
    const pos = g.getAttribute('position');
    if (!pos) continue;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const col = g.getAttribute('color');
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const dst3 = (vOffset + i) * 3;
      const dst2 = (vOffset + i) * 2;
      positions[dst3] = pos.getX(i);
      positions[dst3 + 1] = pos.getY(i);
      positions[dst3 + 2] = pos.getZ(i);

      normals[dst3] = norm ? norm.getX(i) : 0;
      normals[dst3 + 1] = norm ? norm.getY(i) : 1;
      normals[dst3 + 2] = norm ? norm.getZ(i) : 0;

      uvs[dst2] = uv ? uv.getX(i) : 0;
      uvs[dst2 + 1] = uv ? uv.getY(i) : 0;

      colors[dst3] = col ? col.getX(i) : 1;
      colors[dst3 + 1] = col ? col.getY(i) : 1;
      colors[dst3 + 2] = col ? col.getZ(i) : 1;
    }

    const idx = g.getIndex();
    if (idx) {
      for (let k = 0; k < idx.count; k++) {
        indices[iOffset + k] = idx.getX(k) + vOffset;
      }
      iOffset += idx.count;
    } else {
      for (let k = 0; k < count; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += count;
    }

    vOffset += count;
    if (disposeSources) g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Parallel-transport swept organic tube along a 3D spine with optional radial ribbing/pleating,
 * smooth domed apex cap, seamless circumferential UVs, and per-vertex AO / valley darkening.
 */
function buildCurvedTubeGeometry(THREE, points, radii, radialSegs = 8, options = {}) {
  const {
    ribCount = 0,
    ribDepth = 0.0,
    uvRepeatV = 1.0,
    uvRepeatU = 1.0,
    capTop = false,
    capBottom = false,
    capDomeScale = 0.85,
    horizontalRings = false,
    baseAO = 0.72,
    topAO = 1.0,
    valleyAO = 0.68,
    crestTint = null,
    baseColor = [1, 1, 1]
  } = options;

  const spinePts = points.map((p) => (p.isVector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])));
  const spineRad = radii.slice();

  // Optionally append 3 smooth dome-cap rings along tip tangent (no intersecting sphere seams!)
  if (capTop && spinePts.length >= 2) {
    const tip = spinePts[spinePts.length - 1];
    const prev = spinePts[spinePts.length - 2];
    const dir = tip.clone().sub(prev);
    const dLen = dir.length();
    if (dLen > 1e-5) dir.divideScalar(dLen);
    else dir.set(0, 1, 0);

    const tipR = spineRad[spineRad.length - 1];
    const domeH = tipR * capDomeScale;
    const steps = [
      [0.42, 0.84],
      [0.80, 0.48],
      [1.0, 0.025]
    ];
    for (const [hFrac, rFrac] of steps) {
      spinePts.push(tip.clone().addScaledVector(dir, domeH * hFrac));
      spineRad.push(Math.max(0.004, tipR * rFrac));
    }
  }

  const ringCount = spinePts.length;
  const cols = radialSegs + 1;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  // Cumulative arc length for stretch-free V coordinates
  const arcLens = [0];
  for (let i = 1; i < ringCount; i++) {
    arcLens.push(arcLens[i - 1] + spinePts[i].distanceTo(spinePts[i - 1]));
  }
  const totalLen = Math.max(arcLens[ringCount - 1], 1e-4);

  // Parallel-transport frames (zero gimbal-lock twisting!)
  const tangents = [];
  for (let i = 0; i < ringCount; i++) {
    let t;
    if (i === 0) t = spinePts[1].clone().sub(spinePts[0]);
    else if (i === ringCount - 1) t = spinePts[i].clone().sub(spinePts[i - 1]);
    else t = spinePts[i + 1].clone().sub(spinePts[i - 1]);
    if (t.lengthSq() < 1e-10) t.set(0, 1, 0);
    else t.normalize();
    tangents.push(t);
  }

  let frameN = new THREE.Vector3(1, 0, 0);
  let frameB = new THREE.Vector3(0, 0, -1);
  if (!horizontalRings) {
    if (Math.abs(tangents[0].dot(frameN)) > 0.9) frameN.set(0, 0, 1);
    frameN.addScaledVector(tangents[0], -tangents[0].dot(frameN)).normalize();
    frameB.crossVectors(tangents[0], frameN).normalize();
  }

  for (let i = 0; i < ringCount; i++) {
    if (!horizontalRings && i > 0) {
      const axis = new THREE.Vector3().crossVectors(tangents[i - 1], tangents[i]);
      const axisLen = axis.length();
      if (axisLen > 1e-5) {
        axis.divideScalar(axisLen);
        const angle = Math.acos(clamp(tangents[i - 1].dot(tangents[i]), -1, 1));
        frameN.applyAxisAngle(axis, angle).normalize();
      }
      frameN.addScaledVector(tangents[i], -tangents[i].dot(frameN)).normalize();
      frameB.crossVectors(tangents[i], frameN).normalize();
    }

    const frac = arcLens[i] / totalLen;
    const baseR = spineRad[i];
    const ringAO = lerp(baseAO, topAO, smoothstep(0, 0.35, frac));
    // Fade rib depth smoothly near the tip dome center so the apex closes neatly
    const ribFade = capTop && i >= ringCount - 2 ? (i === ringCount - 1 ? 0.08 : 0.45) : 1.0;

    for (let j = 0; j < cols; j++) {
      const uFrac = j / radialSegs;
      const theta = uFrac * Math.PI * 2;
      const ribWave = ribCount > 0 ? Math.cos(theta * ribCount) : 0;
      const rMod = baseR * (1.0 + ribWave * ribDepth * ribFade);

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const px = spinePts[i].x + (frameN.x * cosT + frameB.x * sinT) * rMod;
      const py = spinePts[i].y + (frameN.y * cosT + frameB.y * sinT) * rMod;
      const pz = spinePts[i].z + (frameN.z * cosT + frameB.z * sinT) * rMod;

      positions.push(px, py, pz);
      uvs.push(uFrac * uvRepeatU, frac * uvRepeatV);

      const pleatAO = ribCount > 0 ? lerp(valleyAO, 1.04, 0.5 + 0.5 * ribWave) : 1.0;
      let cr = baseColor[0] * ringAO * pleatAO;
      let cg = baseColor[1] * ringAO * pleatAO;
      let cb = baseColor[2] * ringAO * pleatAO;
      if (crestTint && ribCount > 0 && ribWave > 0.55) {
        const ct = smoothstep(0.55, 1.0, ribWave) * 0.45;
        cr = lerp(cr, crestTint[0], ct);
        cg = lerp(cg, crestTint[1], ct);
        cb = lerp(cb, crestTint[2], ct);
      }
      colors.push(cr, cg, cb);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  if (capBottom && ringCount >= 1) {
    const centerIdx = positions.length / 3;
    positions.push(spinePts[0].x, spinePts[0].y, spinePts[0].z);
    uvs.push(0.5, 0);
    colors.push(baseColor[0] * baseAO, baseColor[1] * baseAO, baseColor[2] * baseAO);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(centerIdx, j, j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a subtly cupped 3D botanical leaf-cluster card (never a flat cardboard quad!).
 * Origin is at bottom-center (0, 0, 0) when pivotBottom=true, or center (0, 0, 0) otherwise.
 */
function buildCurvedLeafCard(THREE, width, height, opts = {}) {
  const {
    segsX = 2,
    segsY = 2,
    cupX = 0.14,
    cupY = 0.16,
    pivotBottom = false,
    uMin = 0,
    uMax = 1,
    vMin = 0,
    vMax = 1,
    baseTint = [1, 1, 1],
    tipTint = [1, 1, 1]
  } = opts;

  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  for (let iy = 0; iy <= segsY; iy++) {
    const fy = iy / segsY; // 0 = bottom, 1 = top
    const ny = fy * 2 - 1; // -1..1
    for (let ix = 0; ix <= segsX; ix++) {
      const fx = ix / segsX;
      const nx = fx * 2 - 1; // -1..1

      const px = nx * width * 0.5;
      const py = pivotBottom ? fy * height : ny * height * 0.5;
      const pz = -(nx * nx) * width * cupX - (ny * ny - 0.35) * height * cupY;

      positions.push(px, py, pz);
      uvs.push(lerp(uMin, uMax, fx), lerp(vMin, vMax, fy));
      colors.push(
        lerp(baseTint[0], tipTint[0], fy),
        lerp(baseTint[1], tipTint[1], fy),
        lerp(baseTint[2], tipTint[2], fy)
      );
    }
  }

  const row = segsX + 1;
  for (let iy = 0; iy < segsY; iy++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iy * row + ix;
      const b = a + 1;
      const c = (iy + 1) * row + ix;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an arched V-folded palm frond ribbon anchored strictly at (0, 0, 0) with uv.y = 0 at
 * petiole base and uv.y = 1 at frond tip so wind sway pins the base cleanly to the crown heart.
 */
function buildArchedPalmFrond(THREE, opts = {}) {
  const {
    length = 3.5,
    width = 1.3,
    rise = 0.85,
    droop = 1.05,
    vFold = 0.22,
    segsLen = 5,
    segsWid = 2,
    fanShape = false,
    yaw = 0,
    roll = 0,
    tint = [1, 1, 1]
  } = opts;

  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  for (let il = 0; il <= segsLen; il++) {
    const t = il / segsLen; // 0 = crown heart, 1 = frond tip
    // Graceful botanical arch: rises out of crown then curves smoothly downward
    const zPos = t * length;
    const yCenter = Math.sin(t * Math.PI * 0.78) * rise - Math.pow(t, 2.15) * droop;

    // Width envelope (fan palm widens dramatically near outer half; date palm tapers gently)
    let wEnv;
    if (fanShape) {
      wEnv = t < 0.34 ? lerp(0.16, 0.34, t / 0.34) : lerp(0.34, 1.0, smoothstep(0.32, 0.78, t)) * lerp(1.0, 0.82, smoothstep(0.84, 1.0, t));
    } else {
      wEnv = lerp(0.28, 1.0, smoothstep(0.0, 0.32, t)) * lerp(1.0, 0.32, smoothstep(0.68, 1.0, t));
    }

    const halfW = width * 0.5 * wEnv;
    const shade = lerp(0.76, 1.05, smoothstep(0.0, 0.75, t));

    for (let iw = 0; iw <= segsWid; iw++) {
      const fw = iw / segsWid; // 0..1
      const nw = fw * 2 - 1;   // -1..1
      const xPos = nw * halfW;
      // V-fold crest along center rachis + subtle outer cup
      const yFold = -Math.abs(nw) * halfW * vFold;
      positions.push(xPos, yCenter + yFold, zPos);
      uvs.push(fw, t);
      colors.push(tint[0] * shade, tint[1] * shade, tint[2] * shade);
    }
  }

  const row = segsWid + 1;
  for (let il = 0; il < segsLen; il++) {
    for (let iw = 0; iw < segsWid; iw++) {
      const a = il * row + iw;
      const b = a + 1;
      const c = (il + 1) * row + iw;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  if (roll !== 0) geo.rotateZ(roll);
  if (yaw !== 0) geo.rotateY(yaw);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Canopy spherical normal transfer + radial inner-crown ambient occlusion vertex coloring.
 * Eliminates harsh flat intersecting card shading so layered alpha-cutout canopies light like
 * lush volumetric crowns.
 */
function applyCanopyLightingAndNormals(THREE, geo, canopyCenter, canopyRadius, opts = {}) {
  const {
    normalBlend = 0.68,
    innerAO = 0.60,
    outerAO = 1.05,
    topBoost = 0.08
  } = opts;

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const col = geo.getAttribute('color');
  const v = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const curN = new THREE.Vector3();

  const cx = canopyCenter[0];
  const cy = canopyCenter[1];
  const cz = canopyCenter[2];
  const rx = canopyRadius[0];
  const ry = canopyRadius[1];
  const rz = canopyRadius[2];

  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    radial.set((v.x - cx) / rx, (v.y - cy) / ry, (v.z - cz) / rz);
    const dist = radial.length();
    if (dist > 1e-5) radial.divideScalar(dist);
    else radial.set(0, 1, 0);

    // Blend surface normal smoothly toward outward crown ellipsoid normal
    curN.set(norm.getX(i), norm.getY(i), norm.getZ(i));
    curN.lerp(radial, normalBlend).normalize();
    norm.setXYZ(i, curN.x, curN.y, curN.z);

    // Radial AO darkening in crown core + sunlit warmth on upper exterior crown
    const ao = lerp(innerAO, outerAO, smoothstep(0.15, 1.05, dist)) + clamp(radial.y, -0.4, 1.0) * topBoost;
    col.setXYZ(
      i,
      clamp(col.getX(i) * ao, 0.32, 1.15),
      clamp(col.getY(i) * ao, 0.32, 1.15),
      clamp(col.getZ(i) * ao, 0.32, 1.15)
    );
  }
  norm.needsUpdate = true;
  col.needsUpdate = true;
}

/**
 * Custom procedural weathered stratified desert boulder (built directly from parametric
 * longitude/latitude vertex grid with 3D FBM crags, sedimentary terrace stepping, crevice AO,
 * and a solid flared grounded earth-skirt base spanning y in [-0.45, +1.0] so boulders embed
 * deeply even on steep 35° desert hillsides with zero floating undersides).
 */
function buildStratifiedRockGeometry(THREE, seed = 8801) {
  const segsU = 16;
  const skirtSegs = 4;
  const upperSegs = 8;
  const segsV = skirtSegs + upperSegs;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const rx = 1.25;
  const ry = 0.92;
  const rz = 1.05;

  for (let iv = 0; iv <= segsV; iv++) {
    const vf = iv / segsV; // 0 = bottom of embedded skirt, 1 = upper rock crown
    const isSkirt = iv < skirtSegs;
    const ts = isSkirt ? (skirtSegs - iv) / skirtSegs : 0.0; // 0 at groundline y=0 -> 1 at skirt base y=-0.455
    const tu = isSkirt ? 0.0 : (iv - skirtSegs) / upperSegs; // 0 at groundline y=0 -> 1 at rock apex

    let sinPhi;
    let dy;
    let skirtFlare;
    if (isSkirt) {
      sinPhi = 1.0;
      dy = -ts * 0.52;
      // Gentle outward earth-skirt flare so steep 35° downhill slopes never expose an undercut gap
      skirtFlare = 1.0 + 0.11 * smoothstep(0.0, 0.85, ts) - 0.03 * smoothstep(0.85, 1.0, ts);
    } else {
      const phi = lerp(Math.PI * 0.5, Math.PI * 0.05, tu);
      sinPhi = Math.sin(phi);
      dy = Math.cos(phi);
      skirtFlare = 1.0;
    }

    for (let iu = 0; iu <= segsU; iu++) {
      const uf = iu / segsU;
      const theta = iu === segsU ? 0 : uf * Math.PI * 2;
      const dx = sinPhi * Math.cos(theta);
      const dz = sinPhi * Math.sin(theta);

      // Periodic-safe 3D sampling via continuous coordinates (seam at iu=0 and iu=segsU matches exactly)
      const nMacro = fbm3D(dx * 1.65 + 4.1, dy * 1.85 + 2.3, dz * 1.65 + 7.4, 3, seed);
      const nDetail = fbm3D(dx * 4.2 + 9.2, dy * 5.0 + 1.1, dz * 4.2 + 3.8, 2, seed + 19);
      // Horizontal sedimentary stratification ledges (continuous across ground collar into skirt)
      const strataStep = Math.sin(dy * 9.5 + nMacro * 2.2) * 0.068;
      const disp = 0.72 + nMacro * 0.42 + (nDetail - 0.5) * 0.14 + strataStep;

      const px = dx * rx * disp * skirtFlare;
      const pz = dz * rz * disp * skirtFlare;
      const py = isSkirt
        ? -0.455 * ts + strataStep * 0.12 * Math.sin(ts * Math.PI)
        : dy * ry * disp;

      positions.push(px, py, pz);
      uvs.push(uf * 2.0, vf * 1.6);

      const creviceAO = clamp(
        0.62 + 0.42 * smoothstep(0.68, 1.15, disp) + clamp(dy, -0.5, 1.0) * 0.14,
        0.44,
        1.08
      );
      const skirtDarken = isSkirt ? lerp(1.0, 0.66, smoothstep(0.0, 1.0, ts)) : 1.0;
      const ao = clamp(creviceAO * skirtDarken, 0.34, 1.08);
      const earthWarm = isSkirt ? ts * 0.05 : 0.0;
      colors.push(ao, ao * (0.98 - earthWarm * 0.35), ao * (0.95 - earthWarm));
    }
  }

  // Normalize upper exposed crown strictly into [0, 0.96] (with apex cap -> <= 1.0) regardless of seed
  let rawMaxY = 0;
  for (let i = 1; i < positions.length; i += 3) {
    if (positions[i] > rawMaxY) rawMaxY = positions[i];
  }
  if (rawMaxY > 1e-4) {
    const yUpperScale = 0.96 / rawMaxY;
    for (let i = 1; i < positions.length; i += 3) {
      if (positions[i] > 0) positions[i] *= yUpperScale;
    }
  }

  const row = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = (iv + 1) * row + iu;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Close top apex smoothly so zero pinhole appears from overhead views
  let topAvgX = 0;
  let topAvgY = 0;
  let topAvgZ = 0;
  let topAvgR = 0;
  let topAvgG = 0;
  let topAvgB = 0;
  const topRingStart = segsV * row;
  for (let iu = 0; iu < segsU; iu++) {
    const o = (topRingStart + iu) * 3;
    topAvgX += positions[o];
    topAvgY += positions[o + 1];
    topAvgZ += positions[o + 2];
    topAvgR += colors[o];
    topAvgG += colors[o + 1];
    topAvgB += colors[o + 2];
  }
  const topCenterIdx = positions.length / 3;
  positions.push(topAvgX / segsU, Math.min(1.0, topAvgY / segsU + 0.03), topAvgZ / segsU);
  uvs.push(1.0, 1.6);
  colors.push(topAvgR / segsU, topAvgG / segsU, topAvgB / segsU);
  for (let iu = 0; iu < segsU; iu++) {
    const a = topRingStart + iu;
    const b = a + 1;
    indices.push(topCenterIdx, b, a);
  }

  // Close bottom earth-skirt watertight at y = -0.46 so shadows & steep slopes stay rock-solid
  const botCenterIdx = positions.length / 3;
  positions.push(0, -0.46, 0);
  uvs.push(1.0, 0.0);
  colors.push(0.38, 0.36, 0.33);
  for (let iu = 0; iu < segsU; iu++) {
    const a = iu;
    const b = iu + 1;
    indices.push(botCenterIdx, a, b);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld seam normals across iu=0 and iu=segsU for seamless circumferential lighting
  const norm = geo.getAttribute('normal');
  for (let iv = 0; iv <= segsV; iv++) {
    const i0 = iv * row;
    const i1 = i0 + segsU;
    const nx = norm.getX(i0) + norm.getX(i1);
    const ny = norm.getY(i0) + norm.getY(i1);
    const nz = norm.getZ(i0) + norm.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1.0;
    norm.setXYZ(i0, nx / len, ny / len, nz / len);
    norm.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;

  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ============================================================================
// 7. PUBLIC FACTORY: createFoliageBuilders(THREE, options = {})
// ============================================================================

export function createFoliageBuilders(THREE, options = {}) {
  const texSize = options.textureSize ?? 512;
  const anisotropy = options.anisotropy ?? 8;
  const externalNormalFn = options.heightCanvasToNormalTexture || null;

  const sharedWindUniforms = {
    uWindTime: { value: 0 },
    uWindStrength: { value: options.windStrength ?? 1.0 },
    uSunDirection: {
      value: options.sunDirection
        ? new THREE.Vector3(options.sunDirection.x, options.sunDirection.y, options.sunDirection.z).normalize()
        : new THREE.Vector3(0.58, 0.72, 0.38).normalize()
    }
  };

  // Track all created GPU resources for spotless dispose()
  const trackedGeos = new Set();
  const trackedMats = new Set();
  const trackedTexs = new Set();

  const trackGeo = (g) => {
    if (g) trackedGeos.add(g);
    return g;
  };
  const trackMat = (m) => {
    if (m) trackedMats.add(m);
    return m;
  };
  const trackTex = (t) => {
    if (t) trackedTexs.add(t);
    return t;
  };
  const trackTexSet = (set) => {
    if (!set) return set;
    if (set.map) trackTex(set.map);
    if (set.normalMap) trackTex(set.normalMap);
    if (set.roughnessMap) trackTex(set.roughnessMap);
    return set;
  };

  // Lazy texture & builder caches (build once, reuse cleanly everywhere!)
  const texCache = {};
  const builderCache = {};

  function getPalmBarkSet() {
    if (!texCache.palmBark) {
      texCache.palmBark = trackTexSet(
        createPalmBarkTextures(THREE, texSize, { anisotropy, externalNormalFn })
      );
    }
    return texCache.palmBark;
  }

  function getHardwoodBarkSet() {
    if (!texCache.treeBark) {
      texCache.treeBark = trackTexSet(
        createHardwoodBarkTextures(THREE, texSize, { anisotropy, externalNormalFn })
      );
    }
    return texCache.treeBark;
  }

  function getSaguaroSkinSet() {
    if (!texCache.saguaroSkin) {
      texCache.saguaroSkin = trackTexSet(
        createSaguaroSkinTextures(THREE, texSize, { anisotropy, externalNormalFn })
      );
    }
    return texCache.saguaroSkin;
  }

  function getDesertRockSet() {
    if (!texCache.desertRock) {
      texCache.desertRock = trackTexSet(
        createDesertRockTextures(THREE, texSize, { anisotropy, externalNormalFn })
      );
    }
    return texCache.desertRock;
  }

  function getAlphaTex(key, creator) {
    if (!texCache[key]) texCache[key] = trackTex(creator());
    return texCache[key];
  }

  // --------------------------------------------------------------------------
  // BUILDER 1: CALIFORNIA FAN PALM (Washingtonia robusta / filifera)
  // Unit scale contract:
  //   trunkGeo: y in [-0.045, 1.0] (buried root flare below 0), top ring strictly at (0, 1.0, 0).
  //             Scale Y by desired trunk height (default 13.5m).
  //   skirtGeo: anchored at crown base (0, 0, 0), hangs down to y = -2.3m.
  //   crownGeo: anchored at crown base (0, 0, 0), 18 arched serrated fan fronds.
  // --------------------------------------------------------------------------
  function buildCaliforniaFanPalm() {
    if (builderCache.fanPalm) return builderCache.fanPalm;

    const bark = getPalmBarkSet();
    const frondTex = getAlphaTex('fanPalmFrond', () => createFanPalmFrondTexture(THREE, texSize, anisotropy));
    const skirtTex = getAlphaTex('palmSkirt', () => createPalmSkirtAndDatesTexture(THREE, texSize, anisotropy));

    // Curved slender unit-height trunk (buried root flare at y=-0.045 -> gentle mid bow -> ends dead-center at 0,1,0)
    const trunkPts = [[0, -0.045, 0]];
    const trunkRads = [(0.41 + 0.14) * 1.16];
    const segs = 8;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bow = i === segs ? 0 : Math.sin(t * Math.PI) * 0.22;
      const flare = Math.pow(1 - t, 4.5) * 0.14;
      const r = lerp(0.41, 0.21, Math.pow(t, 0.72)) + flare;
      trunkPts.push([bow, t, bow * 0.35]);
      trunkRads.push(r);
    }
    const trunkGeo = trackGeo(
      buildCurvedTubeGeometry(THREE, trunkPts, trunkRads, 9, {
        uvRepeatU: 1.0,
        uvRepeatV: 5.75,
        horizontalRings: true,
        baseAO: 0.68,
        topAO: 0.94,
        baseColor: [0.95, 0.93, 0.9]
      })
    );

    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bark.map,
        normalMap: bark.normalMap,
        normalScale: new THREE.Vector2(1.45, 1.45),
        roughnessMap: bark.roughnessMap,
        roughness: 0.92,
        metalness: 0.0,
        vertexColors: true
      })
    );

    // Fibrous drooping dead petiole skirt hanging below crown base (y: +0.15 .. -2.35)
    // Note: CanvasTexture flipY=true puts stalk attachment at uv.y=1 (+Y) and frayed tips at uv.y=0 (-Y).
    const skirtParts = [];
    const randS = mulberry32(6101);
    const skirtCount = 12;
    for (let i = 0; i < skirtCount; i++) {
      const ang = (i / skirtCount) * Math.PI * 2 + (randS() - 0.5) * 0.14;
      const tier = i % 2;
      const cardH = tier === 0 ? 2.35 : 1.75;
      const cardW = tier === 0 ? 1.12 : 0.96;
      const card = buildCurvedLeafCard(THREE, cardW, cardH, {
        segsX: 2,
        segsY: 2,
        cupX: 0.2,
        cupY: 0.06,
        pivotBottom: false,
        uMin: 0.01,
        uMax: 0.64,
        vMin: 0.0,
        vMax: 1.0,
        baseTint: [0.96, 0.92, 0.85],
        tipTint: [0.66, 0.59, 0.50]
      });
      // Slight negative X tilt tucks top (+Y) into crown heart and flares shaggy bottom (-Y) outward
      card.rotateX(-0.16 - tier * 0.05);
      const rOut = 0.34 + tier * 0.06;
      card.translate(0, -cardH * 0.44 + 0.14, rOut);
      card.rotateY(ang);
      skirtParts.push(card);
    }
    const skirtGeo = trackGeo(mergeIndexedGeometries(THREE, skirtParts));
    const skirtMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: skirtTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.94,
          metalness: 0.0,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 3,
          windAmp: 0.11,
          windFreq: 1.5,
          windHeightRef: 2.3,
          enableTranslucency: false,
          cacheTag: 'palm-skirt'
        }
      )
    );

    // 18 arched individual California Fan Palm fronds across 3 phyllotactic tiers
    const crownParts = [];
    const randC = mulberry32(6102);
    const tiers = [
      { count: 7, len: [3.1, 3.6], wid: [1.55, 1.85], rise: [0.42, 0.65], droop: [1.35, 1.85], offset: 0.0 },
      { count: 6, len: [2.85, 3.35], wid: [1.45, 1.72], rise: [1.15, 1.48], droop: [0.62, 0.98], offset: 0.48 },
      { count: 5, len: [2.35, 2.75], wid: [1.22, 1.48], rise: [1.75, 2.25], droop: [0.16, 0.38], offset: 1.02 }
    ];
    for (const tier of tiers) {
      for (let i = 0; i < tier.count; i++) {
        const yaw = (i / tier.count) * Math.PI * 2 + tier.offset + (randC() - 0.5) * 0.22;
        const fGeo = buildArchedPalmFrond(THREE, {
          length: lerp(tier.len[0], tier.len[1], randC()),
          width: lerp(tier.wid[0], tier.wid[1], randC()),
          rise: lerp(tier.rise[0], tier.rise[1], randC()),
          droop: lerp(tier.droop[0], tier.droop[1], randC()),
          vFold: 0.22,
          segsLen: 4,
          segsWid: 2,
          fanShape: true,
          yaw,
          roll: (randC() - 0.5) * 0.24,
          tint: [0.94 + randC() * 0.1, 0.96 + randC() * 0.08, 0.92 + randC() * 0.08]
        });
        crownParts.push(fGeo);
      }
    }
    const crownGeo = trackGeo(mergeIndexedGeometries(THREE, crownParts));
    const crownMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: frondTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.72,
          metalness: 0.02,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 1,
          windAmp: 0.26,
          windFreq: 1.55,
          translucencyColor: [0.96, 1.0, 0.54],
          translucencyStrength: 0.42,
          cacheTag: 'fan-palm-crown'
        }
      )
    );

    const api = {
      trunkGeo,
      trunkMat,
      skirtGeo,
      skirtMat,
      crownGeo,
      crownMat,
      defaultHeight: 13.5,
      crownAttachY: 1.0,
      createMesh(opts = {}) {
        const h = opts.height ?? 13.5;
        const crownScale = opts.crownScale ?? (0.88 + (h / 15) * 0.25);
        const castShadow = opts.castShadow ?? true;
        const receiveShadow = opts.receiveShadow ?? true;

        const grp = new THREE.Group();
        grp.name = opts.name || 'CaliforniaFanPalm';

        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.scale.set(1, h, 1);
        trunk.castShadow = castShadow;
        trunk.receiveShadow = receiveShadow;

        const skirt = new THREE.Mesh(skirtGeo, skirtMat);
        skirt.position.set(0, h, 0);
        skirt.scale.setScalar(crownScale);
        skirt.castShadow = castShadow;

        const crown = new THREE.Mesh(crownGeo, crownMat);
        crown.position.set(0, h, 0);
        crown.scale.setScalar(crownScale);
        crown.castShadow = castShadow;
        crown.receiveShadow = receiveShadow;

        grp.add(trunk, skirt, crown);
        return grp;
      }
    };

    builderCache.fanPalm = api;
    return api;
  }

  // --------------------------------------------------------------------------
  // BUILDER 2: COACHELLA DATE PALM (Phoenix dactylifera)
  // Unit scale contract:
  //   trunkGeo: y in [-0.045, 1.0] (buried root flare below 0), top ring strictly at (0, 1.0, 0).
  //   skirtGeo: anchored at (0, 0, 0), trimmed petiole collar + golden date clusters.
  //   crownGeo: anchored at (0, 0, 0), 20 sweeping feathery pinnate fronds.
  // --------------------------------------------------------------------------
  function buildDatePalm() {
    if (builderCache.datePalm) return builderCache.datePalm;

    const bark = getPalmBarkSet();
    const frondTex = getAlphaTex('datePalmFrond', () => createDatePalmFrondTexture(THREE, texSize, anisotropy));
    const skirtTex = getAlphaTex('palmSkirt', () => createPalmSkirtAndDatesTexture(THREE, texSize, anisotropy));

    // Fuller diamond-scarred trunk with buried root flare at y=-0.045 & sculpted petiole collar near crown
    const trunkPts = [[0, -0.045, 0]];
    const trunkRads = [(0.54 + 0.16) * 1.15];
    const segs = 9;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bow = i === segs ? 0 : Math.sin(t * Math.PI) * 0.14;
      const rootFlare = Math.pow(1 - t, 4.0) * 0.16;
      const crownCollar = smoothstep(0.88, 0.98, t) * 0.11;
      const r = lerp(0.54, 0.36, t) + rootFlare + crownCollar;
      trunkPts.push([bow, t, -bow * 0.25]);
      trunkRads.push(r);
    }
    const trunkGeo = trackGeo(
      buildCurvedTubeGeometry(THREE, trunkPts, trunkRads, 10, {
        uvRepeatU: 1.25,
        uvRepeatV: 4.7,
        horizontalRings: true,
        baseAO: 0.66,
        topAO: 0.96,
        baseColor: [1.0, 0.95, 0.86]
      })
    );

    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bark.map,
        normalMap: bark.normalMap,
        normalScale: new THREE.Vector2(1.7, 1.7),
        roughnessMap: bark.roughnessMap,
        roughness: 0.93,
        metalness: 0.0,
        vertexColors: true
      })
    );

    // Skirt collar (8 shorter trimmed dry fronds) + 4 golden Coachella date fruit panicles!
    const skirtParts = [];
    const randS = mulberry32(6201);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + (randS() - 0.5) * 0.16;
      const card = buildCurvedLeafCard(THREE, 1.05, 1.38, {
        segsX: 2,
        segsY: 2,
        cupX: 0.2,
        cupY: 0.05,
        uMin: 0.02,
        uMax: 0.62,
        vMin: 0.0,
        vMax: 1.0,
        baseTint: [0.95, 0.89, 0.80],
        tipTint: [0.68, 0.60, 0.48]
      });
      card.rotateX(-0.22);
      card.translate(0, -0.58, 0.48);
      card.rotateY(ang);
      skirtParts.push(card);
    }

    // 4 pairs of crossed golden date clusters hanging beneath the crown
    for (let d = 0; d < 4; d++) {
      const ang = (d / 4) * Math.PI * 2 + 0.42;
      for (const cross of [0, Math.PI * 0.5]) {
        const dc = buildCurvedLeafCard(THREE, 0.92, 1.42, {
          segsX: 1,
          segsY: 2,
          cupX: 0.06,
          cupY: 0.04,
          uMin: 0.69,
          uMax: 0.99,
          vMin: 0.0,
          vMax: 1.0,
          baseTint: [1.05, 1.02, 0.96],
          tipTint: [0.92, 0.88, 0.80]
        });
        dc.rotateY(cross);
        dc.translate(0, -0.82, 0.72);
        dc.rotateY(ang);
        skirtParts.push(dc);
      }
    }
    const skirtGeo = trackGeo(mergeIndexedGeometries(THREE, skirtParts));
    const skirtMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: skirtTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.82,
          metalness: 0.02,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 3,
          windAmp: 0.09,
          windFreq: 1.45,
          windHeightRef: 1.65,
          translucencyColor: [1.0, 0.86, 0.42],
          translucencyStrength: 0.18,
          cacheTag: 'date-palm-skirt'
        }
      )
    );

    // 20 graceful arching pinnate feathery fronds across 3 lush phyllotactic spirals
    const crownParts = [];
    const randC = mulberry32(6202);
    const tiers = [
      { count: 8, len: [4.2, 4.9], wid: [1.25, 1.5], rise: [0.85, 1.25], droop: [2.1, 2.75], offset: 0.0 },
      { count: 7, len: [3.9, 4.6], wid: [1.2, 1.42], rise: [1.75, 2.25], droop: [1.25, 1.72], offset: 0.44 },
      { count: 5, len: [3.1, 3.7], wid: [1.0, 1.22], rise: [2.55, 3.15], droop: [0.42, 0.76], offset: 0.94 }
    ];
    for (const tier of tiers) {
      for (let i = 0; i < tier.count; i++) {
        const yaw = (i / tier.count) * Math.PI * 2 + tier.offset + (randC() - 0.5) * 0.2;
        const fGeo = buildArchedPalmFrond(THREE, {
          length: lerp(tier.len[0], tier.len[1], randC()),
          width: lerp(tier.wid[0], tier.wid[1], randC()),
          rise: lerp(tier.rise[0], tier.rise[1], randC()),
          droop: lerp(tier.droop[0], tier.droop[1], randC()),
          vFold: 0.28,
          segsLen: 5,
          segsWid: 2,
          fanShape: false,
          yaw,
          roll: (randC() - 0.5) * 0.2,
          tint: [0.94 + randC() * 0.1, 0.97 + randC() * 0.08, 0.95 + randC() * 0.08]
        });
        crownParts.push(fGeo);
      }
    }
    const crownGeo = trackGeo(mergeIndexedGeometries(THREE, crownParts));
    const crownMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: frondTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.74,
          metalness: 0.02,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 1,
          windAmp: 0.31,
          windFreq: 1.4,
          translucencyColor: [0.92, 1.0, 0.58],
          translucencyStrength: 0.38,
          cacheTag: 'date-palm-crown'
        }
      )
    );

    const api = {
      trunkGeo,
      trunkMat,
      skirtGeo,
      skirtMat,
      crownGeo,
      crownMat,
      defaultHeight: 11.5,
      crownAttachY: 1.0,
      createMesh(opts = {}) {
        const h = opts.height ?? 11.5;
        const crownScale = opts.crownScale ?? (0.9 + (h / 14) * 0.24);
        const castShadow = opts.castShadow ?? true;
        const receiveShadow = opts.receiveShadow ?? true;

        const grp = new THREE.Group();
        grp.name = opts.name || 'DatePalm';

        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.scale.set(1, h, 1);
        trunk.castShadow = castShadow;
        trunk.receiveShadow = receiveShadow;

        const skirt = new THREE.Mesh(skirtGeo, skirtMat);
        skirt.position.set(0, h, 0);
        skirt.scale.setScalar(crownScale);
        skirt.castShadow = castShadow;

        const crown = new THREE.Mesh(crownGeo, crownMat);
        crown.position.set(0, h, 0);
        crown.scale.setScalar(crownScale);
        crown.castShadow = castShadow;
        crown.receiveShadow = receiveShadow;

        grp.add(trunk, skirt, crown);
        return grp;
      }
    };

    builderCache.datePalm = api;
    return api;
  }

  // --------------------------------------------------------------------------
  // BUILDER 3: LEAFY STREET TREES (olive, jacaranda, ficus, sycamore, desert_willow)
  // Unit scale contract:
  //   BOTH trunkGeo AND canopyGeo share ground-base origin (0, 0, 0)!
  //   Apply the IDENTICAL transform matrix to trunk & canopy InstancedMeshes!
  // --------------------------------------------------------------------------
  function buildLeafyStreetTree(species = 'olive') {
    const validSpecies = ['olive', 'jacaranda', 'ficus', 'sycamore', 'desert_willow'];
    const sp = validSpecies.includes(species) ? species : 'olive';
    const cacheKey = `street_${sp}`;
    if (builderCache[cacheKey]) return builderCache[cacheKey];

    const profiles = {
      olive: {
        seed: 7101,
        trunkH: 2.05,
        trunkR: [0.36, 0.22],
        multiStem: false,
        primaryCount: 4,
        primaryLen: [1.75, 2.25],
        primaryPitch: [0.48, 0.74],
        secondaryLen: [1.05, 1.45],
        cardCount: 24,
        cardSize: [1.7, 2.25],
        canopyCenter: [0, 3.9, 0],
        canopyRadius: [2.6, 1.8, 2.6],
        barkTint: [0.95, 0.93, 0.89],
        translucency: [0.94, 0.98, 0.62],
        translucencyStrength: 0.36,
        defaultHeight: 6.1
      },
      jacaranda: {
        seed: 7202,
        trunkH: 2.65,
        trunkR: [0.34, 0.21],
        multiStem: false,
        primaryCount: 4,
        primaryLen: [2.2, 2.85],
        primaryPitch: [0.56, 0.84],
        secondaryLen: [1.25, 1.7],
        cardCount: 26,
        cardSize: [2.05, 2.65],
        canopyCenter: [0, 5.1, 0],
        canopyRadius: [3.4, 2.1, 3.4],
        barkTint: [0.84, 0.82, 0.81],
        translucency: [0.94, 0.78, 1.0],
        translucencyStrength: 0.44,
        defaultHeight: 7.6
      },
      ficus: {
        seed: 7303,
        trunkH: 2.25,
        trunkR: [0.42, 0.26],
        multiStem: false,
        primaryCount: 5,
        primaryLen: [1.95, 2.45],
        primaryPitch: [0.42, 0.70],
        secondaryLen: [1.1, 1.55],
        cardCount: 26,
        cardSize: [1.85, 2.45],
        canopyCenter: [0, 4.6, 0],
        canopyRadius: [3.0, 2.25, 3.0],
        barkTint: [0.88, 0.85, 0.81],
        translucency: [0.76, 0.96, 0.46],
        translucencyStrength: 0.34,
        defaultHeight: 7.2
      },
      sycamore: {
        seed: 7404,
        trunkH: 3.1,
        trunkR: [0.40, 0.24],
        multiStem: false,
        primaryCount: 4,
        primaryLen: [2.35, 3.1],
        primaryPitch: [0.36, 0.64],
        secondaryLen: [1.3, 1.8],
        cardCount: 24,
        cardSize: [2.0, 2.6],
        canopyCenter: [0, 5.9, 0],
        canopyRadius: [3.1, 2.55, 3.1],
        barkTint: [1.08, 1.04, 0.96],
        translucency: [0.98, 0.96, 0.52],
        translucencyStrength: 0.40,
        defaultHeight: 8.8
      },
      desert_willow: {
        seed: 7505,
        trunkH: 1.45,
        trunkR: [0.22, 0.12],
        multiStem: true,
        primaryCount: 3,
        primaryLen: [1.85, 2.4],
        primaryPitch: [0.46, 0.72],
        secondaryLen: [1.05, 1.5],
        cardCount: 22,
        cardSize: [1.55, 2.05],
        canopyCenter: [0, 3.3, 0],
        canopyRadius: [2.45, 1.75, 2.45],
        barkTint: [0.92, 0.88, 0.82],
        translucency: [0.96, 0.88, 0.76],
        translucencyStrength: 0.38,
        defaultHeight: 5.2
      }
    };

    const p = profiles[sp];
    const rand = mulberry32(p.seed);
    const bark = getHardwoodBarkSet();
    const leafTex = getAlphaTex(`leaf_${sp}`, () => createLeafClusterTexture(THREE, sp, texSize, anisotropy));

    const branchGeos = [];
    const foliageAnchors = [];

    if (!p.multiStem) {
      // Sculpted root-flared organically bent main trunk (buried root collar at y = -0.35)
      const leanX = (rand() - 0.5) * 0.28;
      const leanZ = (rand() - 0.5) * 0.28;
      const forkPt = new THREE.Vector3(leanX, p.trunkH, leanZ);
      const tPts = [
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(leanX * 0.25, p.trunkH * 0.28, leanZ * 0.25),
        new THREE.Vector3(leanX * 0.65, p.trunkH * 0.66, leanZ * 0.65),
        forkPt
      ];
      const tRads = [
        p.trunkR[0] * 1.48,
        p.trunkR[0] * 1.28,
        p.trunkR[0] * 0.94,
        lerp(p.trunkR[0], p.trunkR[1], 0.55),
        p.trunkR[1]
      ];
      branchGeos.push(
        buildCurvedTubeGeometry(THREE, tPts, tRads, 7, {
          uvRepeatV: 2.45,
          baseAO: 0.62,
          topAO: 0.92,
          baseColor: p.barkTint
        })
      );

      // Primary diverging limbs + secondary branches
      for (let i = 0; i < p.primaryCount; i++) {
        const yaw = (i / p.primaryCount) * Math.PI * 2 + (rand() - 0.5) * 0.35;
        const pitch = lerp(p.primaryPitch[0], p.primaryPitch[1], rand());
        const len = lerp(p.primaryLen[0], p.primaryLen[1], rand());

        const dir = new THREE.Vector3(
          Math.sin(pitch) * Math.cos(yaw),
          Math.cos(pitch),
          Math.sin(pitch) * Math.sin(yaw)
        ).normalize();

        const start = forkPt.clone().add(new THREE.Vector3(0, -0.14 + (rand() - 0.5) * 0.14, 0));
        const mid = start
          .clone()
          .addScaledVector(dir, len * 0.54)
          .add(new THREE.Vector3((rand() - 0.5) * 0.22, 0.16, (rand() - 0.5) * 0.22));
        const end = start.clone().addScaledVector(dir, len);

        const r0 = p.trunkR[1] * 0.72;
        const r1 = r0 * 0.46;
        branchGeos.push(
          buildCurvedTubeGeometry(THREE, [start, mid, end], [r0, lerp(r0, r1, 0.52), r1], 6, {
            uvRepeatV: 1.6,
            capTop: true,
            baseAO: 0.78,
            topAO: 0.95,
            baseColor: p.barkTint
          })
        );
        foliageAnchors.push({ pos: end.clone(), dir: dir.clone(), radius: 1.0 });

        // 2 secondary twigs splitting off each primary bough
        for (let sIdx = 0; sIdx < 2; sIdx++) {
          const sYaw = yaw + (sIdx === 0 ? -0.68 : 0.68) + (rand() - 0.5) * 0.25;
          const sPitch = clamp(pitch + (sIdx === 0 ? 0.18 : -0.14) + (rand() - 0.5) * 0.18, 0.22, 1.08);
          const sLen = lerp(p.secondaryLen[0], p.secondaryLen[1], rand());
          const sDir = new THREE.Vector3(
            Math.sin(sPitch) * Math.cos(sYaw),
            Math.cos(sPitch),
            Math.sin(sPitch) * Math.sin(sYaw)
          ).normalize();
          const sStart = sIdx === 0 ? mid.clone() : mid.clone().lerp(end, 0.68);
          const sMid = sStart.clone().addScaledVector(sDir, sLen * 0.55).add(new THREE.Vector3(0, 0.1, 0));
          const sEnd = sStart.clone().addScaledVector(sDir, sLen);

          branchGeos.push(
            buildCurvedTubeGeometry(THREE, [sStart, sMid, sEnd], [r1 * 0.85, r1 * 0.55, r1 * 0.28], 5, {
              uvRepeatV: 1.1,
              capTop: true,
              baseAO: 0.82,
              topAO: 0.98,
              baseColor: p.barkTint
            })
          );
          foliageAnchors.push({ pos: sEnd.clone(), dir: sDir.clone(), radius: 0.92 });
        }
      }
    } else {
      // Multi-stemmed Desert Willow rising directly from desert wash crown
      for (let i = 0; i < p.primaryCount; i++) {
        const yaw = (i / p.primaryCount) * Math.PI * 2 + (rand() - 0.5) * 0.4;
        const pitch = lerp(p.primaryPitch[0], p.primaryPitch[1], rand());
        const len = lerp(p.primaryLen[0], p.primaryLen[1], rand()) + p.trunkH * 0.65;
        const dir = new THREE.Vector3(
          Math.sin(pitch) * Math.cos(yaw),
          Math.cos(pitch),
          Math.sin(pitch) * Math.sin(yaw)
        ).normalize();
        const sRoot = new THREE.Vector3(Math.cos(yaw) * 0.08, -0.35, Math.sin(yaw) * 0.08);
        const s0 = new THREE.Vector3(Math.cos(yaw) * 0.08, 0, Math.sin(yaw) * 0.08);
        const s1 = s0.clone().addScaledVector(dir, len * 0.45).add(new THREE.Vector3(0, 0.22, 0));
        const s2 = s0.clone().addScaledVector(dir, len);
        branchGeos.push(
          buildCurvedTubeGeometry(
            THREE,
            [sRoot, s0, s1, s2],
            [p.trunkR[0] * 1.32, p.trunkR[0], p.trunkR[0] * 0.68, p.trunkR[1] * 0.6],
            6,
            {
              uvRepeatV: 2.2,
              capTop: true,
              baseAO: 0.64,
              topAO: 0.96,
              baseColor: p.barkTint
            }
          )
        );
        foliageAnchors.push({ pos: s2.clone(), dir: dir.clone(), radius: 0.95 });

        for (let k = 0; k < 3; k++) {
          const sy = yaw + (k - 1) * 0.58 + (rand() - 0.5) * 0.25;
          const spitch = clamp(pitch + (rand() - 0.35) * 0.38, 0.24, 1.05);
          const sLen = lerp(p.secondaryLen[0], p.secondaryLen[1], rand());
          const sDir = new THREE.Vector3(
            Math.sin(spitch) * Math.cos(sy),
            Math.cos(spitch),
            Math.sin(spitch) * Math.sin(sy)
          ).normalize();
          const st = s1.clone().lerp(s2, 0.25 + k * 0.32);
          const se = st.clone().addScaledVector(sDir, sLen);
          branchGeos.push(
            buildCurvedTubeGeometry(THREE, [st, se], [p.trunkR[1] * 0.65, p.trunkR[1] * 0.24], 5, {
              uvRepeatV: 1.0,
              capTop: true,
              baseAO: 0.8,
              topAO: 0.98,
              baseColor: p.barkTint
            })
          );
          foliageAnchors.push({ pos: se.clone(), dir: sDir.clone(), radius: 0.88 });
        }
      }
    }

    const trunkGeo = trackGeo(mergeIndexedGeometries(THREE, branchGeos));
    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bark.map,
        normalMap: bark.normalMap,
        normalScale: new THREE.Vector2(1.55, 1.55),
        roughnessMap: bark.roughnessMap,
        roughness: 0.93,
        metalness: 0.0,
        vertexColors: true
      })
    );

    // Assemble 22-26 layered curved alpha-cutout foliage cards around every branch tip
    const cardParts = [];
    const crownCenterVec = new THREE.Vector3(...p.canopyCenter);
    const up = new THREE.Vector3(0, 1, 0);
    const tmpQuat = new THREE.Quaternion();
    const tmpMat = new THREE.Matrix4();

    for (let c = 0; c < p.cardCount; c++) {
      const anchor = foliageAnchors[c % foliageAnchors.length];
      const jitterR = 0.62 * anchor.radius;
      const pos = anchor.pos
        .clone()
        .add(
          new THREE.Vector3(
            (rand() - 0.5) * jitterR * 1.5,
            (rand() - 0.35) * jitterR * 1.1,
            (rand() - 0.5) * jitterR * 1.5
          )
        );
      // Add upper dome fill cards near crown apex for a continuous natural silhouette
      if (c >= foliageAnchors.length * 1.55) {
        const az = rand() * Math.PI * 2;
        const rad = (0.3 + rand() * 0.6) * p.canopyRadius[0] * 0.55;
        pos.set(
          Math.cos(az) * rad,
          p.canopyCenter[1] + (0.25 + rand() * 0.65) * p.canopyRadius[1],
          Math.sin(az) * rad
        );
      }

      const cardW = lerp(p.cardSize[0], p.cardSize[1], rand());
      const cardH = cardW * (0.86 + rand() * 0.28);
      const card = buildCurvedLeafCard(THREE, cardW, cardH, {
        segsX: 2,
        segsY: 2,
        cupX: 0.16,
        cupY: 0.16,
        pivotBottom: false,
        baseTint: [0.92 + rand() * 0.12, 0.93 + rand() * 0.12, 0.91 + rand() * 0.12],
        tipTint: [0.98 + rand() * 0.08, 0.99 + rand() * 0.08, 0.96 + rand() * 0.08]
      });

      // Orient each card organically outward + tilted so the canopy looks dense from ALL angles (including street & top-down!)
      const outDir = pos.clone().sub(crownCenterVec);
      if (outDir.lengthSq() < 1e-4) outDir.set(0, 1, 0);
      else outDir.normalize();

      const targetDir = outDir
        .clone()
        .add(new THREE.Vector3((rand() - 0.5) * 0.85, (rand() - 0.35) * 0.75, (rand() - 0.5) * 0.85));
      if (targetDir.lengthSq() < 1e-6) targetDir.set(0, 1, 0);
      else targetDir.normalize();
      tmpQuat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), targetDir);
      const spinQuat = new THREE.Quaternion().setFromAxisAngle(targetDir, (rand() - 0.5) * Math.PI * 1.6);
      tmpQuat.premultiply(spinQuat);
      tmpMat.compose(pos, tmpQuat, new THREE.Vector3(1, 1, 1));
      card.applyMatrix4(tmpMat);
      cardParts.push(card);
    }

    const canopyGeo = trackGeo(mergeIndexedGeometries(THREE, cardParts));
    applyCanopyLightingAndNormals(THREE, canopyGeo, p.canopyCenter, p.canopyRadius, {
      normalBlend: 0.68,
      innerAO: 0.60,
      outerAO: 1.05,
      topBoost: 0.08
    });

    const canopyMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: leafTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: sp === 'ficus' ? 0.62 : 0.76,
          metalness: 0.02,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 0,
          windAmp: sp === 'desert_willow' ? 0.21 : 0.16,
          windFreq: 1.75,
          windBaseY: p.trunkH * 0.7,
          windHeightRef: p.defaultHeight * 0.72,
          translucencyColor: p.translucency,
          translucencyStrength: p.translucencyStrength,
          cacheTag: `leafy-${sp}`
        }
      )
    );

    const api = {
      trunkGeo,
      trunkMat,
      canopyGeo,
      canopyMat,
      species: sp,
      defaultHeight: p.defaultHeight,
      canopyAnchorY: 0,
      createMesh(opts = {}) {
        const sc = opts.scale ?? 1.0;
        const castShadow = opts.castShadow ?? true;
        const receiveShadow = opts.receiveShadow ?? true;
        const grp = new THREE.Group();
        grp.name = opts.name || `LeafyTree_${sp}`;

        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.castShadow = castShadow;
        trunk.receiveShadow = receiveShadow;

        const canopy = new THREE.Mesh(canopyGeo, canopyMat);
        canopy.castShadow = castShadow;
        canopy.receiveShadow = receiveShadow;

        grp.add(trunk, canopy);
        if (sc !== 1.0) grp.scale.setScalar(sc);
        return grp;
      }
    };

    builderCache[cacheKey] = api;
    return api;
  }

  // --------------------------------------------------------------------------
  // BUILDER 4: MEDITERRANEAN / ITALIAN CYPRESS (Cupressus sempervirens)
  // Zero smooth cones! Sculpted woody core + 34 feathery layered needle sprays!
  // Origin: ground base (0, 0, 0) for BOTH trunkGeo and canopyGeo.
  // --------------------------------------------------------------------------
  function buildCypressTree() {
    if (builderCache.cypress) return builderCache.cypress;

    const bark = getHardwoodBarkSet();
    const sprayTex = getAlphaTex('cypressSpray', () => createCypressSprayTexture(THREE, texSize, anisotropy));

    const rand = mulberry32(7601);
    const trunkParts = [];
    // Tapered woody interior stem (buried root base at y = -0.35, visible subtly at base and through feathery needle gaps)
    trunkParts.push(
      buildCurvedTubeGeometry(
        THREE,
        [
          [0, -0.35, 0],
          [0, 0, 0],
          [0.03, 2.8, -0.02],
          [-0.02, 6.2, 0.03],
          [0, 9.4, 0]
        ],
        [0.29, 0.24, 0.16, 0.09, 0.03],
        6,
        { uvRepeatV: 4.15, capTop: true, baseAO: 0.60, topAO: 0.9, baseColor: [0.85, 0.78, 0.72] }
      )
    );
    const trunkGeo = trackGeo(mergeIndexedGeometries(THREE, trunkParts));
    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bark.map,
        normalMap: bark.normalMap,
        normalScale: new THREE.Vector2(1.4, 1.4),
        roughnessMap: bark.roughnessMap,
        roughness: 0.94,
        metalness: 0.0,
        vertexColors: true
      })
    );

    // 34 layered overlapping feathery cypress needle spray cards spiraling into a slender flame silhouette
    const cardParts = [];
    const totalHeight = 10.6;
    const tiers = [
      { y: 1.55, r: 0.72, count: 4, w: 1.48, h: 2.05, tilt: 0.16 },
      { y: 2.75, r: 0.80, count: 4, w: 1.56, h: 2.15, tilt: 0.18 },
      { y: 3.95, r: 0.76, count: 4, w: 1.50, h: 2.10, tilt: 0.17 },
      { y: 5.15, r: 0.68, count: 4, w: 1.38, h: 2.02, tilt: 0.15 },
      { y: 6.30, r: 0.56, count: 4, w: 1.24, h: 1.88, tilt: 0.13 },
      { y: 7.35, r: 0.44, count: 4, w: 1.08, h: 1.72, tilt: 0.11 },
      { y: 8.30, r: 0.30, count: 4, w: 0.90, h: 1.52, tilt: 0.09 },
      { y: 9.15, r: 0.16, count: 3, w: 0.72, h: 1.32, tilt: 0.06 }
    ];

    for (let ti = 0; ti < tiers.length; ti++) {
      const tr = tiers[ti];
      const baseYaw = ti * 0.72;
      for (let k = 0; k < tr.count; k++) {
        const yaw = baseYaw + (k / tr.count) * Math.PI * 2 + (rand() - 0.5) * 0.25;
        const card = buildCurvedLeafCard(THREE, tr.w * (0.92 + rand() * 0.16), tr.h * (0.92 + rand() * 0.16), {
          segsX: 2,
          segsY: 2,
          cupX: 0.22,
          cupY: 0.12,
          pivotBottom: false,
          baseTint: [0.86 + rand() * 0.12, 0.90 + rand() * 0.1, 0.86 + rand() * 0.12],
          tipTint: [0.96 + rand() * 0.08, 1.0, 0.94 + rand() * 0.08]
        });
        card.rotateX(-tr.tilt + (rand() - 0.5) * 0.12);
        card.rotateZ((rand() - 0.5) * 0.18);
        card.translate(0, tr.y + (rand() - 0.5) * 0.26, tr.r * (0.85 + rand() * 0.25));
        card.rotateY(yaw);
        cardParts.push(card);
      }
    }

    // 3 crossed apical flame plume sprays at the very tip (y = 9.5..10.6m)
    for (let a = 0; a < 3; a++) {
      const tipCard = buildCurvedLeafCard(THREE, 0.64, 1.45, {
        segsX: 1,
        segsY: 2,
        cupX: 0.1,
        cupY: 0.06,
        pivotBottom: true,
        baseTint: [0.92, 0.96, 0.92],
        tipTint: [1.02, 1.04, 0.98]
      });
      tipCard.rotateY((a / 3) * Math.PI);
      tipCard.translate(0, 9.2, 0);
      cardParts.push(tipCard);
    }

    const canopyGeo = trackGeo(mergeIndexedGeometries(THREE, cardParts));
    applyCanopyLightingAndNormals(THREE, canopyGeo, [0, 5.2, 0], [1.25, 4.8, 1.25], {
      normalBlend: 0.66,
      innerAO: 0.54,
      outerAO: 1.04,
      topBoost: 0.1
    });

    const canopyMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: sprayTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.82,
          metalness: 0.02,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 0,
          windAmp: 0.17,
          windFreq: 1.45,
          windBaseY: 1.0,
          windHeightRef: totalHeight * 0.85,
          translucencyColor: [0.68, 0.92, 0.46],
          translucencyStrength: 0.28,
          cacheTag: 'italian-cypress'
        }
      )
    );

    const api = {
      trunkGeo,
      trunkMat,
      canopyGeo,
      canopyMat,
      defaultHeight: totalHeight,
      createMesh(opts = {}) {
        const sc = opts.scale ?? 1.0;
        const castShadow = opts.castShadow ?? true;
        const receiveShadow = opts.receiveShadow ?? true;
        const grp = new THREE.Group();
        grp.name = opts.name || 'MediterraneanCypress';

        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.castShadow = castShadow;
        trunk.receiveShadow = receiveShadow;

        const canopy = new THREE.Mesh(canopyGeo, canopyMat);
        canopy.castShadow = castShadow;
        canopy.receiveShadow = receiveShadow;

        grp.add(trunk, canopy);
        if (sc !== 1.0) grp.scale.setScalar(sc);
        return grp;
      }
    };

    builderCache.cypress = api;
    return api;
  }

  // --------------------------------------------------------------------------
  // BUILDER 5: 12-RIBBED PLEATED SAGUARO (Carnegiea gigantea, variants 0..3)
  // Genuine vertex-level 12-ribbed vertical fluting + curved elbowed arms +
  // creamy-white Sonoran crown blossoms!
  // Origin: ground base (0, 0, 0) for BOTH geometry and flowerGeo.
  // --------------------------------------------------------------------------
  function buildRibbedSaguaro(variant = 0) {
    const v = ((Math.floor(variant) % 4) + 4) % 4;
    const cacheKey = `saguaro_${v}`;
    if (builderCache[cacheKey]) return builderCache[cacheKey];

    const skin = getSaguaroSkinSet();
    const blossomTex = getAlphaTex('saguaroBlossom', () => createSaguaroBlossomTexture(THREE, texSize, anisotropy));

    if (!builderCache._saguaroMat) {
      builderCache._saguaroMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: skin.map,
          normalMap: skin.normalMap,
          normalScale: new THREE.Vector2(1.45, 1.45),
          roughnessMap: skin.roughnessMap,
          roughness: 0.78,
          metalness: 0.02,
          vertexColors: true
        })
      );
    }
    if (!builderCache._saguaroFlowerMat) {
      builderCache._saguaroFlowerMat = trackMat(
        applyFoliageWindAndTranslucency(
          THREE,
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: blossomTex,
            alphaTest: 0.42,
            side: THREE.DoubleSide,
            roughness: 0.56,
            metalness: 0.0,
            vertexColors: true
          }),
          sharedWindUniforms,
          {
            windMode: 2,
            windAmp: 0.03,
            windFreq: 2.2,
            windHeightRef: 8.0,
            translucencyColor: [1.0, 0.96, 0.76],
            translucencyStrength: 0.34,
            cacheTag: 'saguaro-blossom'
          }
        )
      );
    }

    const specs = [
      // Variant 0: Classic balanced 2-arm Sonoran sentinel
      {
        h: 7.6,
        r: 0.40,
        arms: [
          { side: 1, yFrac: 0.43, out: 1.22, up: 2.95, yaw: 0.12, rScale: 0.76 },
          { side: -1, yFrac: 0.57, out: 1.06, up: 2.15, yaw: -0.24, rScale: 0.72 }
        ]
      },
      // Variant 1: Tall 3-arm ancient giant
      {
        h: 9.0,
        r: 0.45,
        arms: [
          { side: 1, yFrac: 0.36, out: 1.38, up: 3.45, yaw: 0.16, rScale: 0.78 },
          { side: -1, yFrac: 0.50, out: 1.24, up: 2.65, yaw: -0.34, rScale: 0.74 },
          { side: 1, yFrac: 0.63, out: 0.98, up: 1.85, yaw: 1.58, rScale: 0.68 }
        ]
      },
      // Variant 2: Sculptural 1-arm + emerging young bud arm
      {
        h: 6.6,
        r: 0.38,
        arms: [
          { side: -1, yFrac: 0.46, out: 1.08, up: 2.35, yaw: 0.14, rScale: 0.74 },
          { side: 1, yFrac: 0.60, out: 0.72, up: 0.68, yaw: -0.22, rScale: 0.62 }
        ]
      },
      // Variant 3: Majestic 4-arm candelabra patriarch
      {
        h: 8.4,
        r: 0.44,
        arms: [
          { side: 1, yFrac: 0.37, out: 1.32, up: 3.10, yaw: 0.05, rScale: 0.76 },
          { side: -1, yFrac: 0.45, out: 1.22, up: 2.75, yaw: -0.18, rScale: 0.74 },
          { side: 1, yFrac: 0.55, out: 1.05, up: 2.10, yaw: 1.45, rScale: 0.68 },
          { side: -1, yFrac: 0.64, out: 0.92, up: 1.55, yaw: 1.82, rScale: 0.64 }
        ]
      }
    ];

    const cfg = specs[v];
    const bodyParts = [];
    const crownTips = [];

    // Main 12-ribbed pleated vertical column (buried root base at y = -0.40 + organic mid-trunk swell)
    const trunkPts = [[0, -0.40, 0]];
    const trunkRads = [cfg.r * 0.98];
    const tSegs = 7;
    for (let i = 0; i <= tSegs; i++) {
      const t = i / tSegs;
      const swell = Math.sin(t * Math.PI) * 0.12;
      const rad = cfg.r * (0.88 + swell - t * 0.08);
      trunkPts.push([Math.sin(t * Math.PI) * 0.07 * (v % 2 === 0 ? 1 : -1), t * cfg.h, 0]);
      trunkRads.push(rad);
    }
    bodyParts.push(
      buildCurvedTubeGeometry(THREE, trunkPts, trunkRads, 24, {
        ribCount: 12,
        ribDepth: 0.135,
        uvRepeatU: 1.0,
        uvRepeatV: (cfg.h + 0.40) * 0.34,
        capTop: true,
        capDomeScale: 0.85,
        baseAO: 0.62,
        topAO: 1.04,
        valleyAO: 0.64,
        crestTint: [0.92, 0.96, 0.78]
      })
    );
    const topTrunkRad = trunkRads[trunkRads.length - 1];
    crownTips.push({ pos: new THREE.Vector3(0, cfg.h + topTrunkRad * 0.72, 0), r: topTrunkRad * 1.35 });

    // Gracefully curved elbowed upward-reaching ribbed arms (seamless swept curve!)
    for (const arm of cfg.arms) {
      const ay = cfg.h * arm.yFrac;
      const ar = cfg.r * arm.rScale;
      const sx = arm.side;
      const out = arm.out;
      const up = arm.up;
      const cosY = Math.cos(arm.yaw);
      const sinY = Math.sin(arm.yaw);

      const toWorld = (lx, ly, lz = 0) =>
        new THREE.Vector3(lx * cosY - lz * sinY, ly, lx * sinY + lz * cosY);

      // Authentic Sonoran saguaro elbow: starts inside trunk, dips slightly out, sweeps smoothly upward!
      const rawArm = [
        [sx * cfg.r * 0.32, ay, ar * 0.56],
        [sx * (cfg.r * 0.68 + out * 0.28), ay - 0.07, ar * 0.88],
        [sx * (cfg.r * 0.72 + out * 0.72), ay + 0.04, ar * 1.02],
        [sx * (cfg.r * 0.72 + out), ay + Math.min(0.62, up * 0.34), ar * 1.0],
        [sx * (cfg.r * 0.70 + out * 1.02), ay + up * 0.64, ar * 0.96],
        [sx * (cfg.r * 0.68 + out), ay + up, ar * 0.88]
      ];
      const armPts = rawArm.map((pt) => toWorld(pt[0], pt[1], 0));
      const armRads = rawArm.map((pt) => pt[2]);

      bodyParts.push(
        buildCurvedTubeGeometry(THREE, armPts, armRads, 16, {
          ribCount: 8,
          ribDepth: 0.13,
          uvRepeatU: 0.6667,
          uvRepeatV: (out + up) * 0.35,
          capTop: true,
          capDomeScale: 0.85,
          baseAO: 0.74,
          topAO: 1.04,
          valleyAO: 0.65,
          crestTint: [0.92, 0.96, 0.78]
        })
      );

      if (up >= 1.5) {
        const tipPt = armPts[armPts.length - 1];
        crownTips.push({ pos: tipPt.clone().add(new THREE.Vector3(0, ar * 0.68, 0)), r: ar * 1.25 });
      }
    }

    const geometry = trackGeo(mergeIndexedGeometries(THREE, bodyParts));

    // Creamy-white Sonoran crown blossom clusters perched on the apex & mature arm tips
    const flowerParts = [];
    for (const tip of crownTips) {
      // Top-facing petal crown disk + angled halo rosette so blossoms are readable from road level!
      const topDisk = buildCurvedLeafCard(THREE, tip.r * 1.65, tip.r * 1.65, {
        segsX: 2,
        segsY: 2,
        cupX: -0.14,
        cupY: -0.14,
        baseTint: [1.0, 1.0, 0.96],
        tipTint: [1.0, 1.0, 0.96]
      });
      topDisk.rotateX(-Math.PI * 0.5);
      topDisk.translate(tip.pos.x, tip.pos.y + 0.08, tip.pos.z);
      flowerParts.push(topDisk);

      for (let k = 0; k < 2; k++) {
        const halo = buildCurvedLeafCard(THREE, tip.r * 1.45, tip.r * 0.92, {
          segsX: 2,
          segsY: 1,
          cupX: 0.12,
          cupY: 0.08
        });
        halo.rotateY(k * Math.PI * 0.5 + 0.35);
        halo.translate(tip.pos.x, tip.pos.y + 0.02, tip.pos.z);
        flowerParts.push(halo);
      }
    }
    const flowerGeo = trackGeo(mergeIndexedGeometries(THREE, flowerParts));

    const api = {
      geometry,
      material: builderCache._saguaroMat,
      flowerGeo,
      flowerMat: builderCache._saguaroFlowerMat,
      variant: v,
      defaultHeight: cfg.h,
      createMesh(opts = {}) {
        const sc = opts.scale ?? 1.0;
        const castShadow = opts.castShadow ?? true;
        const receiveShadow = opts.receiveShadow ?? true;
        const showFlowers = opts.flowers ?? true;
        const grp = new THREE.Group();
        grp.name = opts.name || `RibbedSaguaro_v${v}`;

        const body = new THREE.Mesh(geometry, builderCache._saguaroMat);
        body.castShadow = castShadow;
        body.receiveShadow = receiveShadow;
        grp.add(body);

        if (showFlowers) {
          const fl = new THREE.Mesh(flowerGeo, builderCache._saguaroFlowerMat);
          fl.castShadow = false;
          grp.add(fl);
        }
        if (sc !== 1.0) grp.scale.setScalar(sc);
        return grp;
      }
    };

    builderCache[cacheKey] = api;
    return api;
  }

  // --------------------------------------------------------------------------
  // BUILDER 6: DESERT SCRUB, OCOTILLO, BARREL CACTUS, GRASS & DESERT ROCKS
  // Every asset anchored at ground base (0, 0, 0)!
  // --------------------------------------------------------------------------
  function buildDesertScrubAndRocks() {
    if (builderCache.desertScrub) return builderCache.desertScrub;

    const bark = getHardwoodBarkSet();
    const saguaroSkin = getSaguaroSkinSet();
    const rockTex = getDesertRockSet();
    const creosoteTex = getAlphaTex('creosote', () => createCreosoteClusterTexture(THREE, texSize, anisotropy));
    const grassTex = getAlphaTex('grassTuft', () => createGrassTuftTexture(THREE, texSize, anisotropy));

    // ---- 6A. MULTI-CANE ARCHED SPINY OCOTILLO + SCARLET FLAME FLOWER TIPS ----
    const ocCaneParts = [];
    const ocTipParts = [];
    const randO = mulberry32(8101);
    const caneCount = 14;
    for (let i = 0; i < caneCount; i++) {
      const yaw = (i / caneCount) * Math.PI * 2 + (randO() - 0.5) * 0.22;
      const spread = 0.72 + (i % 3) * 0.42 + randO() * 0.35;
      const height = 2.85 + (i % 3) * 0.52 + randO() * 0.55;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      const canePts = [new THREE.Vector3(cosY * 0.08, -0.25, sinY * 0.08)];
      const caneRads = [0.052];
      const cSegs = 4;
      for (let s = 0; s <= cSegs; s++) {
        const t = s / cSegs;
        // Parabolic whip-like graceful outward arch
        const rOut = 0.08 + spread * Math.pow(t, 1.38);
        const y = height * (t * 1.12 - 0.12 * t * t);
        canePts.push(new THREE.Vector3(cosY * rOut, y, sinY * rOut));
        caneRads.push(lerp(0.044, 0.015, t));
      }

      ocCaneParts.push(
        buildCurvedTubeGeometry(THREE, canePts, caneRads, 4, {
          uvRepeatV: 2.7,
          capTop: false,
          baseAO: 0.60,
          topAO: 0.96,
          baseColor: [0.64, 0.72, 0.46]
        })
      );

      // Vivid scarlet-vermilion flame blossom plume at exact tip of every cane
      const pPrev = canePts[canePts.length - 2];
      const pTip = canePts[canePts.length - 1];
      const dir = pTip.clone().sub(pPrev).normalize();
      const tipLen = 0.34 + randO() * 0.14;
      const tipPts = [
        pTip.clone().addScaledVector(dir, -0.04),
        pTip.clone().addScaledVector(dir, tipLen * 0.42),
        pTip.clone().addScaledVector(dir, tipLen)
      ];
      ocTipParts.push(
        buildCurvedTubeGeometry(THREE, tipPts, [0.024, 0.056, 0.008], 4, {
          capTop: false,
          baseAO: 0.85,
          topAO: 1.12,
          baseColor: [1.0, 0.95, 0.92]
        })
      );
    }

    const ocotilloCaneGeo = trackGeo(mergeIndexedGeometries(THREE, ocCaneParts));
    const ocotilloTipGeo = trackGeo(mergeIndexedGeometries(THREE, ocTipParts));

    // Both cane & scarlet tip share identical Mode 2 wind parameters so tips stay 100% locked to canes!
    const ocotilloCaneMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: bark.map,
          normalMap: bark.normalMap,
          normalScale: new THREE.Vector2(1.2, 1.2),
          roughness: 0.88,
          metalness: 0.0,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 2,
          windAmp: 0.24,
          windFreq: 1.9,
          windHeightRef: 3.8,
          enableTranslucency: false,
          cacheTag: 'ocotillo-cane'
        }
      )
    );
    const ocotilloTipMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xe6381c,
          emissive: 0x3b0c04,
          emissiveIntensity: 0.35,
          roughness: 0.62,
          metalness: 0.0,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 2,
          windAmp: 0.24,
          windFreq: 1.9,
          windHeightRef: 3.8,
          translucencyColor: [1.0, 0.45, 0.2],
          translucencyStrength: 0.38,
          cacheTag: 'ocotillo-tip'
        }
      )
    );

    // ---- 6B. 14-RIBBED GOLDEN BARREL CACTUS (Ferocactus cylindraceus) ----
    const barrelPts = [
      [0, -0.24, 0],
      [0, -0.12, 0]
    ];
    const barrelRads = [0.28, 0.27];
    const bSegs = 7;
    const bH = 0.96;
    for (let i = 0; i <= bSegs; i++) {
      const t = i / bSegs;
      const profile = Math.sin(lerp(0.52, Math.PI - 0.28, t));
      barrelPts.push([0, t * bH, 0]);
      barrelRads.push(0.52 * profile);
    }
    const barrelGeo = trackGeo(
      buildCurvedTubeGeometry(THREE, barrelPts, barrelRads, 28, {
        ribCount: 14,
        ribDepth: 0.145,
        uvRepeatU: 1.166,
        uvRepeatV: 0.90,
        capTop: true,
        capDomeScale: 0.48,
        baseAO: 0.60,
        topAO: 1.08,
        valleyAO: 0.60,
        crestTint: [1.14, 1.04, 0.56],
        baseColor: [0.95, 1.0, 0.86]
      })
    );
    const barrelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: saguaroSkin.map,
        normalMap: saguaroSkin.normalMap,
        normalScale: new THREE.Vector2(1.6, 1.6),
        roughnessMap: saguaroSkin.roughnessMap,
        roughness: 0.80,
        metalness: 0.02,
        vertexColors: true
      })
    );

    // ---- 6C. MULTI-CARD ALPHA-CUTOUT CREOSOTE BUSH (Larrea tridentata) ----
    const creoParts = [];
    const randCr = mulberry32(8202);
    const creoCards = 14;
    for (let i = 0; i < creoCards; i++) {
      const yaw = (i / creoCards) * Math.PI * 2 + (randCr() - 0.5) * 0.28;
      const tier = i < 9 ? 0 : 1;
      const w = tier === 0 ? 1.38 + randCr() * 0.34 : 1.12 + randCr() * 0.28;
      const h = tier === 0 ? 1.48 + randCr() * 0.32 : 1.25 + randCr() * 0.25;
      const card = buildCurvedLeafCard(THREE, w, h, {
        segsX: 2,
        segsY: 2,
        cupX: 0.18,
        cupY: 0.14,
        pivotBottom: true,
        baseTint: [0.76, 0.76, 0.72],
        tipTint: [1.02, 1.04, 0.96]
      });
      const leanOut = tier === 0 ? 0.38 + randCr() * 0.22 : 0.14 + randCr() * 0.14;
      card.rotateX(leanOut);
      card.rotateZ((randCr() - 0.5) * 0.24);
      card.translate(0, -0.16, tier === 0 ? 0.24 : 0.08);
      card.rotateY(yaw);
      creoParts.push(card);
    }
    const creosoteGeo = trackGeo(mergeIndexedGeometries(THREE, creoParts));
    applyCanopyLightingAndNormals(THREE, creosoteGeo, [0, 0.78, 0], [1.3, 0.95, 1.3], {
      normalBlend: 0.62,
      innerAO: 0.62,
      outerAO: 1.04,
      topBoost: 0.08
    });
    const creosoteMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: creosoteTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.84,
          metalness: 0.02,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 2,
          windAmp: 0.14,
          windFreq: 2.1,
          windHeightRef: 1.55,
          translucencyColor: [0.96, 0.94, 0.52],
          translucencyStrength: 0.34,
          cacheTag: 'creosote-bush'
        }
      )
    );

    // ---- 6D. CURVED CROSSED DESERT BUNCHGRASS TUFT ----
    const grassParts = [];
    const randG = mulberry32(8303);
    const grassCards = 8;
    for (let i = 0; i < grassCards; i++) {
      const yaw = (i / grassCards) * Math.PI * 2 + (randG() - 0.5) * 0.2;
      const w = 0.82 + randG() * 0.26;
      const h = 0.78 + randG() * 0.24;
      const card = buildCurvedLeafCard(THREE, w, h, {
        segsX: 2,
        segsY: 2,
        cupX: 0.14,
        cupY: -0.14,
        pivotBottom: true,
        baseTint: [0.58, 0.58, 0.54],
        tipTint: [1.06, 1.05, 0.98]
      });
      card.rotateX(0.28 + randG() * 0.22);
      card.translate(0, -0.12, 0.08 + randG() * 0.08);
      card.rotateY(yaw);
      grassParts.push(card);
    }
    const grassGeo = trackGeo(mergeIndexedGeometries(THREE, grassParts));
    const grassMat = trackMat(
      applyFoliageWindAndTranslucency(
        THREE,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: grassTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.82,
          metalness: 0.0,
          vertexColors: true
        }),
        sharedWindUniforms,
        {
          windMode: 2,
          windAmp: 0.18,
          windFreq: 2.65,
          windHeightRef: 0.85,
          translucencyColor: [1.0, 0.92, 0.56],
          translucencyStrength: 0.44,
          cacheTag: 'desert-grass'
        }
      )
    );

    // ---- 6E. WEATHERED STRATIFIED DESERT BOULDER ----
    const rockGeo = trackGeo(buildStratifiedRockGeometry(THREE, 8801));
    const rockMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: rockTex.map,
        normalMap: rockTex.normalMap,
        normalScale: new THREE.Vector2(1.65, 1.65),
        roughnessMap: rockTex.roughnessMap,
        roughness: 0.92,
        metalness: 0.02,
        vertexColors: true
      })
    );

    const api = {
      ocotillo: {
        caneGeo: ocotilloCaneGeo,
        caneMat: ocotilloCaneMat,
        tipGeo: ocotilloTipGeo,
        tipMat: ocotilloTipMat,
        createMesh(opts = {}) {
          const sc = opts.scale ?? 1.0;
          const grp = new THREE.Group();
          grp.name = opts.name || 'Ocotillo';
          const canes = new THREE.Mesh(ocotilloCaneGeo, ocotilloCaneMat);
          canes.castShadow = opts.castShadow ?? true;
          const tips = new THREE.Mesh(ocotilloTipGeo, ocotilloTipMat);
          grp.add(canes, tips);
          if (sc !== 1.0) grp.scale.setScalar(sc);
          return grp;
        }
      },
      barrelCactus: {
        geo: barrelGeo,
        mat: barrelMat,
        createMesh(opts = {}) {
          const m = new THREE.Mesh(barrelGeo, barrelMat);
          m.name = opts.name || 'BarrelCactus';
          m.castShadow = opts.castShadow ?? true;
          m.receiveShadow = opts.receiveShadow ?? true;
          if (opts.scale && opts.scale !== 1.0) m.scale.setScalar(opts.scale);
          return m;
        }
      },
      creosote: {
        geo: creosoteGeo,
        mat: creosoteMat,
        createMesh(opts = {}) {
          const m = new THREE.Mesh(creosoteGeo, creosoteMat);
          m.name = opts.name || 'CreosoteBush';
          m.castShadow = opts.castShadow ?? true;
          m.receiveShadow = opts.receiveShadow ?? true;
          if (opts.scale && opts.scale !== 1.0) m.scale.setScalar(opts.scale);
          return m;
        }
      },
      grassTuft: {
        geo: grassGeo,
        mat: grassMat,
        createMesh(opts = {}) {
          const m = new THREE.Mesh(grassGeo, grassMat);
          m.name = opts.name || 'DesertGrassTuft';
          m.castShadow = false;
          m.receiveShadow = opts.receiveShadow ?? true;
          if (opts.scale && opts.scale !== 1.0) m.scale.setScalar(opts.scale);
          return m;
        }
      },
      desertRock: {
        geo: rockGeo,
        mat: rockMat,
        createMesh(opts = {}) {
          const m = new THREE.Mesh(rockGeo, rockMat);
          m.name = opts.name || 'DesertRock';
          m.castShadow = opts.castShadow ?? true;
          m.receiveShadow = opts.receiveShadow ?? true;
          if (opts.scale && opts.scale !== 1.0) m.scale.setScalar(opts.scale);
          return m;
        }
      }
    };

    builderCache.desertScrub = api;
    return api;
  }

  // --------------------------------------------------------------------------
  // LIFECYCLE: WIND, SUN DIRECTION & CLEAN DISPOSAL
  // --------------------------------------------------------------------------
  function updateWind(elapsed, strength = 1.0, sunDirection = null) {
    if (Number.isFinite(elapsed)) {
      sharedWindUniforms.uWindTime.value = elapsed;
    }
    if (Number.isFinite(strength)) {
      sharedWindUniforms.uWindStrength.value = clamp(strength, 0, 4.0);
    }
    if (sunDirection && Number.isFinite(sunDirection.x) && Number.isFinite(sunDirection.y) && Number.isFinite(sunDirection.z)) {
      sharedWindUniforms.uSunDirection.value.set(sunDirection.x, sunDirection.y, sunDirection.z).normalize();
    }
  }

  function setSunDirection(vec3) {
    if (vec3 && Number.isFinite(vec3.x) && Number.isFinite(vec3.y) && Number.isFinite(vec3.z)) {
      sharedWindUniforms.uSunDirection.value.set(vec3.x, vec3.y, vec3.z).normalize();
    }
  }

  function dispose() {
    for (const g of trackedGeos) g.dispose();
    for (const m of trackedMats) m.dispose();
    for (const t of trackedTexs) t.dispose();
    trackedGeos.clear();
    trackedMats.clear();
    trackedTexs.clear();
    for (const k of Object.keys(texCache)) delete texCache[k];
    for (const k of Object.keys(builderCache)) delete builderCache[k];
  }

  return {
    buildCaliforniaFanPalm,
    buildDatePalm,
    buildLeafyStreetTree,
    buildCypressTree,
    buildRibbedSaguaro,
    buildDesertScrubAndRocks,
    updateWind,
    setSunDirection,
    windUniforms: sharedWindUniforms,
    dispose
  };
}

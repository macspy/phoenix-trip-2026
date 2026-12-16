/**
 * atmosphere-water.js — AAA Atmospheric Sky, Volumetric Clouds, God Rays,
 * Optical Lens Flare, Desert Heat Shimmer, Star Field / Moonlight, and
 * Custom GLSL Realistic Water System (Three.js r170 ESM).
 *
 * Designed for the LA -> Phoenix 3D open-world road trip ("The Desert Run").
 * Zero external image fetches; headless Node.js safe; zero per-frame allocations.
 */

import { Sky } from 'three/addons/objects/Sky.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';

// ============================================================================
// MATH & PHYSICAL COLOR UTILITIES (ZERO-ALLOCATION)
// ============================================================================

const DEG2RAD = Math.PI / 180;
const TOTAL_ROUTE_MILES = 406.2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-8) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

function finiteOr(val, fallback) {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function setColorSRGB(outColor, r, g, b, colorSpace = 'srgb') {
  if (!outColor || typeof outColor.setRGB !== 'function') return outColor;
  const sr = clamp(finiteOr(r, 0), 0, 1);
  const sg = clamp(finiteOr(g, 0), 0, 1);
  const sb = clamp(finiteOr(b, 0), 0, 1);
  if (colorSpace) {
    outColor.setRGB(sr, sg, sb, colorSpace);
  } else {
    outColor.setRGB(sr, sg, sb);
  }
  return outColor;
}

/**
 * Physically grounded Kelvin (1800K..12000K) to RGB conversion (Tanner Helland
 * approximation converted cleanly into Three.js linear-sRGB working space).
 */
function setColorFromKelvin(kelvin, outColor, srgbColorSpace = 'srgb') {
  const temp = clamp(finiteOr(kelvin, 5600), 1600, 14000) / 100;
  let r;
  let g;
  let b;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(Math.max(temp, 1)) - 161.1195681661;
    if (temp <= 19) {
      b = 0;
    } else {
      b = 138.5177312231 * Math.log(Math.max(temp - 10, 1)) - 305.0447927307;
    }
  } else {
    r = 329.698727446 * Math.pow(Math.max(temp - 60, 0.01), -0.1332047592);
    g = 288.1221695283 * Math.pow(Math.max(temp - 60, 0.01), -0.0755148492);
    b = 255;
  }

  return setColorSRGB(outColor, r / 255, g / 255, b / 255, srgbColorSpace);
}

/**
 * Deterministic PRNG (Mulberry32) for consistent starfields and procedural details.
 */
function createSeededRandom(seed) {
  let s = seed >>> 0;
  return function nextRand() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic 2D value noise matching the volumetric cloud shader wind drift,
 * used for zero-Z-fighting cloud-shadow intensity sampling at world (x, z).
 */
function hash2D(ix, iz) {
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
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

function fbm2D(x, z) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    sum += amp * noise2D(x * freq, z * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

function assignColorSafe(target, input) {
  if (!input) return target;
  if (input.isColor) {
    target.copy(input);
  } else if (typeof input === 'number' || typeof input === 'string') {
    target.set(input);
  } else if (Array.isArray(input) && input.length >= 3) {
    target.setRGB(finiteOr(input[0], 1), finiteOr(input[1], 1), finiteOr(input[2], 1));
  }
  return target;
}

function canUseDOMCanvas() {
  return (
    typeof document !== 'undefined' &&
    document !== null &&
    typeof document.createElement === 'function'
  );
}

/**
 * Create a CanvasTexture when a 2D browser canvas is available, or gracefully
 * build an equivalent procedural DataTexture in headless Node.js environments.
 */
function buildProceduralTexture(THREE, size, drawCanvasFn, fillPixelFn) {
  if (canUseDOMCanvas()) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        drawCanvasFn(ctx, size);
        const tex = new THREE.CanvasTexture(canvas);
        if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
      }
    } catch (_err) {
      // Fall through to DataTexture fallback.
    }
  }

  const fallbackSize = Math.min(size, 64);
  const data = new Uint8Array(fallbackSize * fallbackSize * 4);
  for (let y = 0; y < fallbackSize; y++) {
    const ny = (y + 0.5) / fallbackSize * 2 - 1;
    for (let x = 0; x < fallbackSize; x++) {
      const nx = (x + 0.5) / fallbackSize * 2 - 1;
      const idx = (y * fallbackSize + x) * 4;
      fillPixelFn(nx, ny, data, idx);
    }
  }
  const tex = new THREE.DataTexture(data, fallbackSize, fallbackSize, THREE.RGBAFormat);
  if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// PROCEDURAL OPTICAL LENS FLARE & MOON TEXTURES
// ============================================================================

function createSunStarburstTexture(THREE) {
  return buildProceduralTexture(
    THREE,
    256,
    (ctx, s) => {
      const half = s * 0.5;
      ctx.clearRect(0, 0, s, s);

      // Crisp specular solar glint core with tight photorealistic aureole
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, 'rgba(255, 255, 248, 0.96)');
      grad.addColorStop(0.06, 'rgba(255, 246, 224, 0.78)');
      grad.addColorStop(0.16, 'rgba(255, 224, 174, 0.28)');
      grad.addColorStop(0.38, 'rgba(255, 186, 118, 0.06)');
      grad.addColorStop(1.0, 'rgba(255, 150, 75, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Delicate cinema-grade 6-point optical diffraction spikes
      ctx.save();
      ctx.translate(half, half);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3 + 0.14);
        const len = i % 2 === 0 ? half * 0.88 : half * 0.62;
        const w = i % 2 === 0 ? 1.8 : 1.25;
        const sg = ctx.createLinearGradient(-len, 0, len, 0);
        sg.addColorStop(0.0, 'rgba(255, 228, 182, 0.0)');
        sg.addColorStop(0.44, 'rgba(255, 244, 218, 0.30)');
        sg.addColorStop(0.5, 'rgba(255, 255, 248, 0.74)');
        sg.addColorStop(0.56, 'rgba(255, 244, 218, 0.30)');
        sg.addColorStop(1.0, 'rgba(255, 228, 182, 0.0)');
        ctx.fillStyle = sg;
        ctx.fillRect(-len, -w * 0.5, len * 2, w);
        ctx.restore();
      }
      ctx.restore();
    },
    (nx, ny, data, idx) => {
      const r = Math.hypot(nx, ny);
      const glow = Math.exp(-r * r * 14.0) * 0.92 + Math.exp(-r * r * 4.5) * 0.16;
      const ang = Math.atan2(ny, nx);
      const spikes = Math.pow(Math.max(0, Math.abs(Math.cos(ang * 3))), 28) * Math.exp(-r * 3.6) * 0.48;
      const v = clamp(glow + spikes, 0, 1);
      data[idx] = 255;
      data[idx + 1] = Math.round(lerp(195, 252, v));
      data[idx + 2] = Math.round(lerp(130, 240, v));
      data[idx + 3] = Math.round(v * 255);
    }
  );
}

function createHexGhostTexture(THREE) {
  return buildProceduralTexture(
    THREE,
    128,
    (ctx, s) => {
      const half = s * 0.5;
      const rad = half * 0.74;
      ctx.clearRect(0, 0, s, s);

      // Subtle cinema-grade soft optical iris ghost (delicate translucent sheen, zero hard polygon sticker)
      ctx.save();
      ctx.translate(half, half);

      // Soft outer optical bokeh feather
      const outer = ctx.createRadialGradient(0, 0, rad * 0.25, 0, 0, rad * 1.15);
      outer.addColorStop(0.0, 'rgba(255, 244, 228, 0.04)');
      outer.addColorStop(0.58, 'rgba(255, 232, 202, 0.08)');
      outer.addColorStop(0.80, 'rgba(230, 218, 255, 0.14)');
      outer.addColorStop(0.92, 'rgba(255, 206, 168, 0.06)');
      outer.addColorStop(1.0, 'rgba(255, 185, 130, 0.0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Delicate softly rounded 6-blade aperture caustic hint
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a0 = (i * Math.PI) / 3 - Math.PI / 6;
        const a1 = ((i + 1) * Math.PI) / 3 - Math.PI / 6;
        const aMid = (a0 + a1) * 0.5;
        const p0x = Math.cos(a0) * rad * 0.86;
        const p0y = Math.sin(a0) * rad * 0.86;
        const ctrlX = Math.cos(aMid) * rad * 0.96;
        const ctrlY = Math.sin(aMid) * rad * 0.96;
        const p1x = Math.cos(a1) * rad * 0.86;
        const p1y = Math.sin(a1) * rad * 0.86;
        if (i === 0) ctx.moveTo(p0x, p0y);
        ctx.quadraticCurveTo(ctrlX, ctrlY, p1x, p1y);
      }
      ctx.closePath();

      const fill = ctx.createRadialGradient(0, 0, rad * 0.08, 0, 0, rad * 0.94);
      fill.addColorStop(0.0, 'rgba(255, 246, 232, 0.04)');
      fill.addColorStop(0.66, 'rgba(255, 236, 208, 0.07)');
      fill.addColorStop(0.88, 'rgba(255, 220, 182, 0.15)');
      fill.addColorStop(1.0, 'rgba(255, 195, 148, 0.0)');
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    },
    (nx, ny, data, idx) => {
      // Soft blended circular-hexagonal optical aperture bokeh
      const ax = Math.abs(nx);
      const ay = Math.abs(ny);
      const hexDist = Math.max(ax * 0.866025 + ay * 0.5, ay);
      const circDist = Math.hypot(nx, ny);
      const d = lerp(circDist, hexDist, 0.35);
      const inside = 1 - smoothstep(0.56, 0.82, d);
      const rim = Math.exp(-Math.pow((d - 0.66) * 8.5, 2)) * 0.14;
      const alpha = clamp(inside * 0.07 + rim, 0, 1);
      data[idx] = 255;
      data[idx + 1] = 236;
      data[idx + 2] = 208;
      data[idx + 3] = Math.round(alpha * 255);
    }
  );
}

function createAnamorphicHaloTexture(THREE) {
  return buildProceduralTexture(
    THREE,
    256,
    (ctx, s) => {
      const half = s * 0.5;
      ctx.clearRect(0, 0, s, s);

      // Ultra-subtle optical outer ring hint
      const ring = ctx.createRadialGradient(half, half, half * 0.58, half, half, half * 0.92);
      ring.addColorStop(0.0, 'rgba(255, 218, 168, 0.0)');
      ring.addColorStop(0.45, 'rgba(255, 224, 178, 0.08)');
      ring.addColorStop(0.72, 'rgba(195, 226, 255, 0.06)');
      ring.addColorStop(1.0, 'rgba(180, 215, 255, 0.0)');
      ctx.fillStyle = ring;
      ctx.fillRect(0, 0, s, s);

      // Soft photorealistic horizontal cinema anamorphic streak
      ctx.save();
      ctx.translate(half, half);
      ctx.scale(1.0, 0.075);
      const streak = ctx.createRadialGradient(0, 0, 0, 0, 0, half);
      streak.addColorStop(0.0, 'rgba(255, 248, 234, 0.62)');
      streak.addColorStop(0.28, 'rgba(255, 220, 170, 0.24)');
      streak.addColorStop(0.65, 'rgba(195, 225, 255, 0.07)');
      streak.addColorStop(1.0, 'rgba(180, 210, 255, 0.0)');
      ctx.fillStyle = streak;
      ctx.beginPath();
      ctx.arc(0, 0, half, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
    (nx, ny, data, idx) => {
      const r = Math.hypot(nx, ny);
      const ring = Math.exp(-Math.pow((r - 0.70) * 10.5, 2)) * 0.08;
      const streak = Math.exp(-(nx * nx * 2.8 + ny * ny * 150.0)) * 0.56;
      const a = clamp(ring + streak, 0, 1);
      data[idx] = 255;
      data[idx + 1] = 232;
      data[idx + 2] = 200;
      data[idx + 3] = Math.round(a * 255);
    }
  );
}

function createMoonTexture(THREE) {
  return buildProceduralTexture(
    THREE,
    256,
    (ctx, s) => {
      const half = s * 0.5;
      const discR = half * 0.36;
      ctx.clearRect(0, 0, s, s);

      // Cool atmospheric lunar halo
      const halo = ctx.createRadialGradient(half, half, discR * 0.7, half, half, half * 0.98);
      halo.addColorStop(0.0, 'rgba(225, 238, 255, 0.58)');
      halo.addColorStop(0.28, 'rgba(165, 196, 242, 0.22)');
      halo.addColorStop(0.62, 'rgba(115, 152, 218, 0.07)');
      halo.addColorStop(1.0, 'rgba(90, 130, 200, 0.0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, s, s);

      // Crisp lunar sphere with subtle maria and limb shading
      ctx.save();
      ctx.beginPath();
      ctx.arc(half, half, discR, 0, Math.PI * 2);
      ctx.clip();

      const disc = ctx.createRadialGradient(
        half - discR * 0.22,
        half - discR * 0.22,
        discR * 0.05,
        half,
        half,
        discR
      );
      disc.addColorStop(0.0, '#fbfdff');
      disc.addColorStop(0.65, '#e2ebfa');
      disc.addColorStop(1.0, '#aebfd8');
      ctx.fillStyle = disc;
      ctx.fillRect(half - discR, half - discR, discR * 2, discR * 2);

      // Subtle lunar maria patches
      const maria = [
        [-0.22, -0.18, 0.34, 0.20],
        [0.18, -0.26, 0.26, 0.16],
        [0.24, 0.12, 0.30, 0.18],
        [-0.10, 0.26, 0.24, 0.14],
        [-0.35, 0.14, 0.18, 0.13]
      ];
      for (const [mx, my, mr, alpha] of maria) {
        const mg = ctx.createRadialGradient(
          half + mx * discR,
          half + my * discR,
          0,
          half + mx * discR,
          half + my * discR,
          mr * discR
        );
        mg.addColorStop(0.0, `rgba(118, 136, 162, ${alpha})`);
        mg.addColorStop(1.0, 'rgba(118, 136, 162, 0.0)');
        ctx.fillStyle = mg;
        ctx.fillRect(half - discR, half - discR, discR * 2, discR * 2);
      }
      ctx.restore();
    },
    (nx, ny, data, idx) => {
      const r = Math.hypot(nx, ny);
      const disc = 1 - smoothstep(0.32, 0.37, r);
      const halo = Math.exp(-r * r * 5.0) * 0.42;
      const maria = 0.90 + 0.10 * Math.sin(nx * 9.0 + ny * 6.0);
      const a = clamp(Math.max(disc, halo), 0, 1);
      data[idx] = Math.round(lerp(155, 245 * maria, disc));
      data[idx + 1] = Math.round(lerp(188, 250 * maria, disc));
      data[idx + 2] = Math.round(lerp(240, 255, disc));
      data[idx + 3] = Math.round(a * 255);
    }
  );
}

// ============================================================================
// CUSTOM GLSL REALISTIC WATER (COLORADO RIVER & SONESTA CAMELBACK POOL/HOT TUB)
// ============================================================================

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaveScale;
  uniform float uWaveSpeed;
  uniform float uIsPool;
  uniform float uIsCircular;
  uniform float uHotTub;
  uniform vec2 uFlowDir;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;
  varying float vCrest;
  varying float vEdgeFactor;

  void accumulateGerstner(
    vec2 pos,
    vec2 dir,
    float steepness,
    float wavelength,
    float speed,
    float ampScale,
    inout vec3 disp,
    inout vec3 tangent,
    inout vec3 bitangent,
    inout float crestAccum
  ) {
    vec2 d = normalize(dir);
    float k = 6.2831853 / max(wavelength, 0.15);
    float c = sqrt(9.8 / k) * speed;
    float a = (steepness / k) * ampScale;
    float phase = k * dot(d, pos) - k * c * uTime;
    float s = sin(phase);
    float cs = cos(phase);

    // Keep steepness product safely below 1.0 to avoid loop-folding normals
    float qka = clamp(steepness * ampScale, 0.0, 0.22);

    disp.x += d.x * (qka / k) * cs;
    disp.y += a * s;
    disp.z += d.y * (qka / k) * cs;

    tangent.x += -d.x * d.x * qka * s;
    tangent.y += d.x * (k * a) * cs;
    tangent.z += -d.x * d.y * qka * s;

    bitangent.x += -d.x * d.y * qka * s;
    bitangent.y += d.y * (k * a) * cs;
    bitangent.z += -d.y * d.y * qka * s;

    crestAccum += max(0.0, s) * ampScale;
  }

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec2 xz = wp.xz;

    // Edge distance: riverbank (X) for river, 4 walls for pool, radial for circular hot tub
    float edgeFactor;
    if (uIsCircular > 0.5) {
      edgeFactor = length((uv - 0.5) * 2.0);
    } else if (uIsPool > 0.5) {
      edgeFactor = max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0;
    } else {
      edgeFactor = abs(uv.x - 0.5) * 2.0;
    }
    vEdgeFactor = edgeFactor;

    // Gently damp wave amplitude right along coping / banks to prevent hard clipping
    float edgeDamp = 1.0 - 0.65 * smoothstep(0.76, 1.0, edgeFactor);
    float ampScale = uWaveScale * edgeDamp;

    vec3 disp = vec3(0.0);
    vec3 T = vec3(1.0, 0.0, 0.0);
    vec3 B = vec3(0.0, 0.0, 1.0);
    float crestAccum = 0.0;

    vec2 f = length(uFlowDir) > 1e-5 ? normalize(uFlowDir) : vec2(0.0, 1.0);
    vec2 fPerp = vec2(-f.y, f.x);

    if (uIsPool > 0.5) {
      // Tranquil resort pool ripples (or lively bubbling turbulence for hot tub)
      float tubBoost = mix(1.0, 1.65, uHotTub);
      float spd = uWaveSpeed * mix(0.68, 1.35, uHotTub);
      accumulateGerstner(xz, normalize(vec2(0.85, 0.52)), 0.055 * tubBoost, 2.35, spd * 0.90, ampScale, disp, T, B, crestAccum);
      accumulateGerstner(xz, normalize(vec2(-0.62, 0.78)), 0.048 * tubBoost, 1.62, spd * 1.05, ampScale, disp, T, B, crestAccum);
      accumulateGerstner(xz, normalize(vec2(0.28, -0.96)), 0.040 * tubBoost, 1.12, spd * 1.18, ampScale, disp, T, B, crestAccum);
      accumulateGerstner(xz, normalize(vec2(-0.91, -0.41)), 0.034 * tubBoost, 0.76, spd * 1.32, ampScale, disp, T, B, crestAccum);
    } else {
      // Flowing Colorado River directional multi-octave Gerstner current
      float spd = uWaveSpeed;
      vec2 d0 = normalize(f * 0.94 + fPerp * 0.34);
      vec2 d1 = normalize(f * 0.88 - fPerp * 0.47);
      vec2 d2 = normalize(f * 0.62 + fPerp * 0.78);
      vec2 d3 = normalize(f * 0.54 - fPerp * 0.84);
      accumulateGerstner(xz, d0, 0.105, 16.5, spd * 0.95, ampScale, disp, T, B, crestAccum);
      accumulateGerstner(xz, d1, 0.088, 10.2, spd * 1.12, ampScale, disp, T, B, crestAccum);
      accumulateGerstner(xz, d2, 0.068, 5.8,  spd * 1.24, ampScale, disp, T, B, crestAccum);
      accumulateGerstner(xz, d3, 0.052, 3.1,  spd * 1.38, ampScale, disp, T, B, crestAccum);
    }

    wp.xyz += disp;
    vWorldPos = wp.xyz;
    // Right-handed +Y up normal from cross(Bitangent, Tangent)
    vWorldNormal = normalize(cross(B, T));
    vWaveHeight = disp.y;
    vCrest = clamp(crestAccum * 0.35, 0.0, 1.0);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uBedColor;
  uniform vec3 uAbsorption;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uCameraPos;
  uniform float uHasCameraPos;
  uniform vec2 uFlowDir;
  uniform float uIsPool;
  uniform float uIsCircular;
  uniform float uHotTub;
  uniform float uCausticStrength;
  uniform float uFoamStrength;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;
  varying float vCrest;
  varying float vEdgeFactor;

  float wHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float wNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = wHash(i);
    float b = wHash(i + vec2(1.0, 0.0));
    float c = wHash(i + vec2(0.0, 1.0));
    float d = wHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float wFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * wNoise(p);
      p = rot * p * 2.04 + vec2(11.3, 7.1);
      a *= 0.5;
    }
    return v;
  }

  // Sharp cellular / interference Voronoi caustic ridge pattern
  float voronoiCaustic(vec2 p) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float md1 = 8.0;
    float md2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = vec2(
          wHash(n + g),
          wHash(n + g + vec2(17.3, 31.7))
        );
        o = 0.5 + 0.42 * sin(uTime * 1.45 + 6.28318 * o);
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < md1) {
          md2 = md1;
          md1 = d;
        } else if (d < md2) {
          md2 = d;
        }
      }
    }
    float edge = sqrt(max(md2, 1e-5)) - sqrt(max(md1, 1e-5));
    return 1.0 - smoothstep(0.0, 0.24, edge);
  }

  // Analytical GGX normal distribution for crisp sunlit water sparkle
  float ggxDistribution(float NdotH, float roughness) {
    float a = max(roughness * roughness, 0.002);
    float a2 = a * a;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / (3.14159265 * max(denom * denom, 1e-5));
  }

  void main() {
    // Circular hot tub clipping mask
    if (uIsCircular > 0.5 && vEdgeFactor > 1.0) {
      discard;
    }

    vec3 camPos = uHasCameraPos > 0.5 ? uCameraPos : cameraPosition;
    vec3 viewVec = camPos - vWorldPos;
    float viewDist = max(length(viewVec), 0.001);
    vec3 V = viewVec / viewDist;

    vec3 L = length(uSunDir) > 1e-5 ? normalize(uSunDir) : vec3(0.0, 1.0, 0.0);
    float sunUp = smoothstep(-0.08, 0.18, L.y);

    // Dual-layer scrolling capillary micro-normal detail
    vec2 flow = length(uFlowDir) > 1e-5 ? normalize(uFlowDir) : vec2(0.0, 1.0);
    float detailFreq = mix(0.42, 2.65, uIsPool) * mix(1.0, 1.55, uHotTub);
    vec2 p1 = vWorldPos.xz * detailFreq - flow * uTime * mix(0.85, 0.22, uIsPool);
    vec2 p2 = vWorldPos.xz * (detailFreq * 1.73) + vec2(flow.y, -flow.x) * uTime * mix(0.55, 0.34, uIsPool);

    float eps = 0.08;
    float hC1 = wFbm(p1);
    float hX1 = wFbm(p1 + vec2(eps, 0.0));
    float hZ1 = wFbm(p1 + vec2(0.0, eps));
    float hC2 = wNoise(p2 * 1.4);
    float hX2 = wNoise((p2 + vec2(eps, 0.0)) * 1.4);
    float hZ2 = wNoise((p2 + vec2(0.0, eps)) * 1.4);

    float microStrength = mix(0.24, 0.16, uIsPool) * mix(1.0, 1.65, uHotTub);
    // Fade micro-ripples cleanly at far distance to avoid aliasing shimmer
    float distFade = 1.0 - smoothstep(140.0, 620.0, viewDist);
    vec2 dH = (vec2(hX1 - hC1, hZ1 - hC1) * 0.65 + vec2(hX2 - hC2, hZ2 - hC2) * 0.35) / eps;
    vec3 microN = vec3(-dH.x * microStrength * distFade, 1.0, -dH.y * microStrength * distFade);
    vec3 N = normalize(vWorldNormal + vec3(microN.x, 0.0, microN.z));

    // Depth profile (shallow at edges/banks -> deep in center) + subtle bed undulation
    float centerDepth = mix(4.6, 2.3, uIsPool) * mix(1.0, 0.52, uHotTub);
    float edgeCurve = smoothstep(0.0, 0.98, clamp(1.0 - vEdgeFactor, 0.0, 1.0));
    float bedRipple = (hC1 - 0.5) * mix(0.45, 0.12, uIsPool);
    float waterDepth = max(0.08, edgeCurve * centerDepth + bedRipple);

    // Beer-Lambert depth-based spectral absorption
    vec3 transmittance = exp(-waterDepth * uAbsorption);
    vec3 bodyColor = mix(uDeepColor, uShallowColor, clamp(transmittance.g * 0.82 + transmittance.b * 0.18, 0.0, 1.0));

    // Underwater bed color (subtle turquoise pool mosaic grid vs warm river silt)
    vec3 bedCol = uBedColor;
    if (uIsPool > 0.5) {
      vec2 tileUv = fract(vWorldPos.xz * 2.4 + N.xz * 0.35);
      float grout = step(0.93, tileUv.x) + step(0.93, tileUv.y);
      bedCol = mix(bedCol, bedCol * 0.84, clamp(grout, 0.0, 1.0) * 0.45);
    } else {
      float siltVar = wNoise(vWorldPos.xz * 0.18);
      bedCol *= 0.86 + 0.28 * siltVar;
    }

    // Animated dual-layer underwater Voronoi caustics
    float causticScale = mix(0.26, 1.35, uIsPool);
    vec2 refractUv = vWorldPos.xz * causticScale + N.xz * mix(0.65, 0.42, uIsPool);
    float cA = voronoiCaustic(refractUv - flow * uTime * mix(0.48, 0.18, uIsPool));
    float cB = voronoiCaustic(refractUv * 1.37 + vec2(4.2, -2.9) + flow * uTime * mix(0.32, 0.24, uIsPool));
    float causticPattern = pow(max(clamp(cA * 0.62 + cB * 0.58, 0.0, 1.2), 1e-5), 2.1);

    float shallowCausticMask = exp(-waterDepth * mix(0.55, 0.36, uIsPool));
    float causticLit = mix(0.28, 1.0, sunUp) * uCausticStrength * shallowCausticMask;
    vec3 causticTint = mix(vec3(0.86, 0.98, 1.0), uSunColor, 0.45);
    vec3 underwaterCol = mix(bodyColor, bedCol, transmittance * mix(0.52, 0.72, uIsPool));
    underwaterCol += causticTint * causticPattern * causticLit * mix(0.42, 0.82, uIsPool);

    // Subtle subsurface scattering glow when sun backlights wave crests
    float sssDot = pow(max(clamp(dot(V, -L + N * 0.45), 0.0, 1.0), 1e-5), 3.2);
    float sssWave = clamp(vWaveHeight * 3.5 + vCrest * 0.65, 0.0, 1.0);
    vec3 sssCol = uShallowColor * uSunColor * sssDot * sssWave * sunUp * 0.42;
    underwaterCol += sssCol;

    // Diffuse ambient / sun lighting on water volume (calibrated for balanced ~1.95 daytime sun)
    float NdotL = max(dot(N, L), 0.0);
    float volumeLight = mix(0.36, 1.0, 0.44 + 0.56 * NdotL * sunUp);
    vec3 litBody = underwaterCol * (volumeLight * mix(0.54, 1.04, clamp(uSunIntensity * 0.50, 0.25, 1.15)));

    // Resort pool underwater turquoise illumination glow (keeps pool glowing softly at twilight/night!)
    if (uIsPool > 0.5) {
      float poolGlow = mix(0.20, 0.54, 1.0 - sunUp);
      litBody += uShallowColor * poolGlow * (0.65 + 0.35 * causticPattern);
    }

    // Physical Schlick Fresnel (F0 = 0.02 for water IOR 1.333)
    float NdotV = max(dot(N, V), 0.0);
    float oneMinusNdotV = clamp(1.0 - NdotV, 0.0, 1.0);
    float oneMinus2 = oneMinusNdotV * oneMinusNdotV;
    float fresnel = 0.02 + 0.98 * (oneMinus2 * oneMinus2 * oneMinusNdotV);

    // Sky zenith/horizon reflection along R harmonized with refined photographic sky & sun glint
    vec3 R = reflect(-V, N);
    float rElev = clamp(R.y, 0.0, 1.0);
    vec3 skyRefl = mix(uHorizonColor, uSkyColor, pow(max(rElev, 1e-4), 0.52));
    float reflSun = max(dot(R, L), 0.0);
    skyRefl += uSunColor * pow(max(reflSun, 1e-4), 22.0) * 0.44 * max(sunUp, 0.25);

    // Dual-lobe GGX sun/moon specular sparkle glints (HDR bloom-safe soft shoulder)
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float specSharp = ggxDistribution(NdotH, mix(0.085, 0.068, uIsPool)) * 0.046;
    float specBroad = ggxDistribution(NdotH, 0.26) * 0.094;
    float specRaw = (specSharp + specBroad) * clamp(uSunIntensity * 0.52, 0.20, 1.45) * max(sunUp, 0.28) * (0.28 + 0.72 * fresnel);
    float specClamped = specRaw / (1.0 + specRaw * 0.36);
    vec3 specular = uSunColor * specClamped;

    vec3 color = mix(litBody, skyRefl, clamp(fresnel * mix(0.88, 0.72, uIsPool), 0.0, 0.92));
    color += specular;

    // Animated organic shoreline / tile-edge foam + wave crest foam caps
    float foamNoise = wFbm(vWorldPos.xz * mix(0.55, 3.2, uIsPool) - flow * uTime * 0.65);
    float shoreBand = smoothstep(mix(0.79, 0.84, uIsPool), 0.995, vEdgeFactor + (foamNoise - 0.5) * 0.14);
    float shoreLace = smoothstep(0.32, 0.72, foamNoise + (vEdgeFactor - 0.84) * 2.5);
    float shoreFoam = shoreBand * shoreLace * uFoamStrength;

    float crestFoam = smoothstep(0.58, 0.95, vCrest + (foamNoise - 0.5) * 0.35) * (1.0 - uIsPool) * 0.32 * uFoamStrength;

    // Hot-tub aerated jet bubble rings & swirling froth
    float bubbleFoam = 0.0;
    if (uHotTub > 0.5) {
      vec2 centered = (vUv - 0.5) * 2.0;
      float r = length(centered);
      float ang = atan(centered.y, centered.x);
      float jets = 0.5 + 0.5 * sin(ang * 5.0 + uTime * 2.2);
      float ringD = (r - 0.66) * 4.2;
      float ring = exp(-(ringD * ringD)) * jets;
      float fizz = wFbm(vWorldPos.xz * 7.5 + vec2(uTime * 1.4, -uTime * 1.1));
      bubbleFoam = clamp((ring * 0.85 + smoothstep(0.56, 0.84, fizz) * 0.42) * (1.0 - smoothstep(0.92, 1.0, r)), 0.0, 0.9);
    }

    float totalFoam = clamp(shoreFoam + crestFoam + bubbleFoam, 0.0, 0.92);
    vec3 foamColor = mix(vec3(0.93, 0.92, 0.88), vec3(0.95, 0.99, 1.0), uIsPool);
    foamColor *= mix(0.45, 1.04, clamp(uSunIntensity * 0.50, 0.30, 1.05));
    foamColor = mix(foamColor, foamColor * (0.65 + 0.35 * uSunColor), 0.5);
    color = mix(color, foamColor, totalFoam);

    // Smooth exponential distance fog integration
    if (uFogDensity > 0.000001) {
      float fd = viewDist * uFogDensity;
      float fogFactor = 1.0 - exp(-(fd * fd));
      color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));
    }

    float alpha = clamp(mix(uOpacity * 0.82, 0.98, clamp(1.0 - transmittance.r + fresnel * 0.5 + totalFoam, 0.0, 1.0)), 0.68, 0.99);
    gl_FragColor = vec4(color, alpha);
  }
`;

/**
 * Create a custom GLSL realistic water mesh (Colorado River or Sonesta Camelback
 * Resort Pool / Hot Tub).
 *
 * @param {object} THREE
 * @param {number} width
 * @param {number} depth
 * @param {'river' | 'pool'} [style='river']
 * @param {object} [options={}]
 */
export function createRealisticWater(THREE, width, depth, style = 'river', options = {}) {
  const safeW = Math.max(0.5, finiteOr(width, style === 'pool' ? 5.2 : 74));
  const safeD = Math.max(0.5, finiteOr(depth, style === 'pool' ? 5.8 : 820));
  const isPool = style === 'pool';
  const isHotTub = Boolean(options.isHotTub);
  const isCircular = options.circular !== undefined ? Boolean(options.circular) : isHotTub;

  const defaultSegX = isPool
    ? clamp(Math.round(safeW * 6), 24, 48)
    : clamp(Math.round(safeW * 0.45), 24, 56);
  const defaultSegZ = isPool
    ? clamp(Math.round(safeD * 6), 24, 48)
    : clamp(Math.round(safeD * 0.14), 48, 120);

  const segX = clamp(Math.round(finiteOr(options.segmentsX, defaultSegX)), 8, 160);
  const segZ = clamp(Math.round(finiteOr(options.segmentsZ, defaultSegZ)), 8, 180);

  const geometry = new THREE.PlaneGeometry(safeW, safeD, segX, segZ);
  geometry.rotateX(-Math.PI * 0.5);

  const flowDirX = finiteOr(options.flowDir?.x, 0.0);
  const flowDirZ = finiteOr(options.flowDir?.y ?? options.flowDir?.z, 1.0);
  const flowVec = new THREE.Vector2(flowDirX, flowDirZ);
  if (flowVec.lengthSq() < 1e-6) flowVec.set(0, 1);
  else flowVec.normalize();

  const shallowDefault = isPool ? '#36ecf0' : '#2db5aa';
  const deepDefault = isPool ? '#0a89a8' : '#0c4b5c';
  const bedDefault = isPool ? '#7ce8ee' : '#9c805a';
  const absorptionDefault = isPool
    ? new THREE.Vector3(0.56, 0.16, 0.12)
    : new THREE.Vector3(0.46, 0.24, 0.22);

  const uniforms = {
    uTime: { value: 0 },
    uWaveScale: { value: finiteOr(options.waveScale, isPool ? (isHotTub ? 0.52 : 0.34) : 1.0) },
    uWaveSpeed: { value: finiteOr(options.waveSpeed, isPool ? 0.95 : 1.05) },
    uIsPool: { value: isPool ? 1.0 : 0.0 },
    uIsCircular: { value: isCircular ? 1.0 : 0.0 },
    uHotTub: { value: isHotTub ? 1.0 : 0.0 },
    uFlowDir: { value: flowVec },
    uShallowColor: { value: assignColorSafe(new THREE.Color(shallowDefault), options.shallowColor) },
    uDeepColor: { value: assignColorSafe(new THREE.Color(deepDefault), options.deepColor) },
    uBedColor: { value: assignColorSafe(new THREE.Color(bedDefault), options.bedColor) },
    uAbsorption: { value: absorptionDefault },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    uSunColor: { value: new THREE.Color('#fff2d6') },
    uSunIntensity: { value: 2.10 },
    uSkyColor: { value: new THREE.Color('#2a64c3') },
    uHorizonColor: { value: new THREE.Color('#86add4') },
    uFogColor: { value: new THREE.Color('#b8ac9e') },
    uFogDensity: { value: finiteOr(options.fogDensity, isPool ? 0.00014 : 0.00025) },
    uCameraPos: { value: new THREE.Vector3(0, 10, 0) },
    uHasCameraPos: { value: 0.0 },
    uCausticStrength: { value: finiteOr(options.causticStrength, isPool ? 1.15 : 0.72) },
    uFoamStrength: { value: finiteOr(options.foamStrength, isPool ? (isHotTub ? 1.15 : 0.72) : 0.95) },
    uOpacity: { value: finiteOr(options.opacity, isPool ? 0.94 : 0.96) }
  };

  const material = new THREE.ShaderMaterial({
    name: isPool ? (isHotTub ? 'RealisticHotTubWaterMat' : 'RealisticPoolWaterMat') : 'RealisticRiverWaterMat',
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name || (isPool ? (isHotTub ? 'RealisticHotTubWater' : 'RealisticPoolWater') : 'RealisticRiverWater');
  mesh.receiveShadow = true;

  let elapsed = 0;

  function updateWater(dt, sunDir, sunColor, skyColor, cameraPos, extra = null) {
    const safeDt = clamp(finiteOr(dt, 0), 0, 0.1);
    elapsed += safeDt;
    uniforms.uTime.value = elapsed;

    if (sunDir && Number.isFinite(sunDir.x) && Number.isFinite(sunDir.y) && Number.isFinite(sunDir.z)) {
      const lenSq = sunDir.x * sunDir.x + sunDir.y * sunDir.y + sunDir.z * sunDir.z;
      if (lenSq > 1e-8) {
        const inv = 1 / Math.sqrt(lenSq);
        uniforms.uSunDir.value.set(sunDir.x * inv, sunDir.y * inv, sunDir.z * inv);
      }
    }

    if (sunColor) assignColorSafe(uniforms.uSunColor.value, sunColor);
    if (skyColor) assignColorSafe(uniforms.uSkyColor.value, skyColor);

    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.y) && Number.isFinite(cameraPos.z)) {
      uniforms.uCameraPos.value.set(cameraPos.x, cameraPos.y, cameraPos.z);
      uniforms.uHasCameraPos.value = 1.0;
    }

    if (extra) {
      if (Number.isFinite(extra.sunIntensity)) uniforms.uSunIntensity.value = Math.max(0, extra.sunIntensity);
      if (extra.horizonColor) assignColorSafe(uniforms.uHorizonColor.value, extra.horizonColor);
      if (extra.fogColor) assignColorSafe(uniforms.uFogColor.value, extra.fogColor);
      if (Number.isFinite(extra.fogDensity)) uniforms.uFogDensity.value = Math.max(0, extra.fogDensity);
    }
  }

  mesh.userData.isRealisticWater = true;
  mesh.userData.waterStyle = style;
  mesh.userData.isHotTub = isHotTub;
  mesh.userData.uniforms = uniforms;
  mesh.userData.updateWater = updateWater;
  mesh.userData.disposeWater = () => {
    geometry.dispose();
    material.dispose();
  };
  mesh.update = updateWater;

  return mesh;
}

// ============================================================================
// VOLUMETRIC MULTI-LAYER CLOUD DECK SHADER
// ============================================================================

const CLOUD_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalDir;
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vLocalDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uMoonDir;
  uniform vec3 uSkyZenith;
  uniform vec3 uHorizonColor;
  uniform vec3 uCameraXZ;
  uniform float uCoverage;
  uniform float uOpacity;
  uniform float uNightFactor;

  varying vec3 vLocalDir;
  varying vec3 vWorldPos;

  float cHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float cNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = cHash(i);
    float b = cHash(i + vec2(1.0, 0.0));
    float c = cHash(i + vec2(0.0, 1.0));
    float d = cHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // Rotated 5-octave FBM for organic Southwest cumulus macro cloud structure
  float cFbm5(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 5; i++) {
      v += a * cNoise(p);
      p = rot * p * 2.03 + vec2(19.7, 13.1);
      a *= 0.5;
    }
    return v;
  }

  // Fast rotated 3-octave FBM matched to cFbm5 energy for raymarching & wispy detail erosion
  float cFbm3(vec2 p) {
    float v = 0.0;
    float a = 0.56;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      v += a * cNoise(p);
      p = rot * p * 2.04 + vec2(11.3, 17.9);
      a *= 0.49;
    }
    return v;
  }

  // Billow-ridge turbulence (1.0 - abs(n * 2.0 - 1.0)) for 3D cauliflower cumulus puffs
  float cBillow3(vec2 p) {
    float v = 0.0;
    float a = 0.56;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      float n = cNoise(p);
      float ridge = 1.0 - abs(n * 2.0 - 1.0);
      v += a * (ridge * ridge);
      p = rot * p * 2.08 + vec2(7.3, 23.5);
      a *= 0.49;
    }
    return v;
  }

  // Analytical curved-Earth ray distance to spherical cloud deck at altitude h (km, R = 6371 km)
  // Rationalized exact form of sqrt(R*R*y*y + 2*R*h + h*h) - R*y for full float32 precision
  float rayDist(float y, float h) {
    float R = 6371.0;
    float ry = R * max(y, 0.0);
    float num = 2.0 * R * h + h * h;
    return num / max(sqrt(ry * ry + num) + ry, 1e-4);
  }

  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.02);
    return (1.0 - g2) / (12.5663706 * pow(denom, 1.5));
  }

  // Matched cumulus density evaluator for 4-step directional optical-depth raymarch
  float sampleCumulusDensity(vec2 uv, float threshold) {
    float base = cFbm3(uv);
    float n = cNoise(uv * 1.52 + vec2(3.7, -2.1));
    float ridge = 1.0 - abs(n * 2.0 - 1.0);
    float shape = base * 0.64 + (ridge * ridge) * 0.36;
    return smoothstep(threshold - 0.05, threshold + 0.22, shape);
  }

  void main() {
    vec3 dir = normalize(vLocalDir);
    if (dir.y < 0.008) discard;

    // Curved-Earth dual-altitude spherical projection (receding cloud streets down to dir.y ~ 0.03)
    float dLow = rayDist(dir.y, 1.8);
    float dHigh = rayDist(dir.y, 5.6);
    vec2 pLow = dir.xz * dLow;
    vec2 pHigh = dir.xz * dHigh;

    vec2 camOffsetLow = uCameraXZ.xz * 0.000155;
    vec2 camOffsetHigh = uCameraXZ.xz * 0.000055;
    vec2 windLow = vec2(uTime * 0.014, uTime * 0.0055);
    vec2 windHigh = vec2(uTime * 0.026, -uTime * 0.011);

    // ------------------------------------------------------------------------
    // Layer 1: Sculpted Volumetric Cumulus Deck (altLow = 1.8 km)
    // ------------------------------------------------------------------------
    vec2 uvCumulus = pLow * 0.155 + camOffsetLow + windLow;
    float baseFbm = cFbm5(uvCumulus);
    float billow = cBillow3(uvCumulus * 1.52 + vec2(3.7, -2.1));
    vec2 domainWarp = vec2(baseFbm - 0.48, billow - 0.44) * 0.45;
    float detail = cFbm3(uvCumulus * 3.25 + domainWarp - windLow * 1.5);

    float macroShape = baseFbm * 0.64 + billow * 0.36;
    float threshold = mix(0.62, 0.37, clamp(uCoverage, 0.0, 1.0));
    float rawCumulus = smoothstep(threshold - 0.04, threshold + 0.21, macroShape);
    float edgeErode = (detail - 0.48) * 0.46 * (1.0 - rawCumulus * 0.55);
    float cumulus = smoothstep(threshold, threshold + 0.20, macroShape + edgeErode);

    // Active directional celestial light (sun during day/golden, moon at night)
    vec3 activeLightDir = normalize(mix(uSunDir, uMoonDir, smoothstep(0.55, 0.92, uNightFactor)));
    float cosTheta = clamp(dot(dir, activeLightDir), -1.0, 1.0);
    // Dual-Lobe Henyey-Greenstein phase scattering for crisp sunlit silver-lining rims
    float dualHG = 0.72 * hgPhase(cosTheta, 0.78) + 0.28 * hgPhase(cosTheta, -0.26);

    // 4-step directional optical-depth raymarching toward activeLightDir (skipped on clear sky pixels!)
    float opticalDepth = 0.0;
    if (cumulus > 0.004) {
      float lightY = max(abs(activeLightDir.y) + 0.28, 0.32);
      vec2 sunProj = activeLightDir.xz / lightY;
      float projLen = length(sunProj);
      if (projLen > 1.75) {
        sunProj *= 1.75 / projLen;
      }
      vec2 lightStep = sunProj * 0.135;

      float s1 = sampleCumulusDensity(uvCumulus + lightStep * 0.55, threshold);
      float s2 = sampleCumulusDensity(uvCumulus + lightStep * 1.25, threshold);
      float s3 = sampleCumulusDensity(uvCumulus + lightStep * 2.25, threshold);
      float s4 = sampleCumulusDensity(uvCumulus + lightStep * 3.60, threshold);

      opticalDepth = (s1 * 0.36 + s2 * 0.30 + s3 * 0.20 + s4 * 0.14) * 1.06 + cumulus * 0.14;
    }

    // Beer-Lambert transmittance + Powder-Sugar multiple scattering
    float transmittance = exp(-opticalDepth * 2.45);
    float powder = 1.0 - exp(-cumulus * 2.6);
    float silverEdge = (1.0 - cumulus * 0.50) * (0.24 + 0.76 * transmittance);
    float silverLining = clamp(dualHG * 1.28, 0.0, 2.20) * silverEdge;

    // ------------------------------------------------------------------------
    // Layer 2: Altocumulus Mackerel Sheets & High Cirrus (altHigh = 5.6 km)
    // ------------------------------------------------------------------------
    vec2 uvAlto = pHigh * 0.056 + camOffsetHigh + windHigh;
    float altoPatch = cFbm3(uvAlto * 0.48 + vec2(4.2, -3.1));
    float altoCell = 1.0 - abs(cNoise(vec2(uvAlto.x * 2.55 + altoPatch * 1.35, uvAlto.y * 1.35 - altoPatch * 0.6)) * 2.0 - 1.0);
    float altoBand = 0.5 + 0.5 * sin(uvAlto.x * 3.4 + uvAlto.y * 1.1 + altoPatch * 4.8);
    float altocumulus = smoothstep(0.47, 0.78, altoPatch * 0.54 + altoCell * 0.30 + altoBand * 0.16)
                      * smoothstep(0.37, 0.66, altoPatch)
                      * mix(0.34, 0.62, clamp(uCoverage, 0.0, 1.0));

    vec2 uvCirrus = vec2(pHigh.x * 0.040, pHigh.y * 0.112) + camOffsetHigh * 0.7 + windHigh * 1.35;
    float cirrusShear = cNoise(uvCirrus * 0.82 + vec2(-2.5, 6.1));
    float cirrusRaw = cFbm3(uvCirrus + vec2(cirrusShear * 0.88, -cirrusShear * 0.24));
    float cirrus = smoothstep(0.55, 0.86, cirrusRaw) * 0.36;

    float highAlpha = clamp(altocumulus + cirrus * (1.0 - altocumulus * 0.58), 0.0, 0.72);

    // ------------------------------------------------------------------------
    // Dramatic Volumetric Cloud Shading (Day / Golden Hour / Moonlit Night)
    // ------------------------------------------------------------------------
    float sunsetWarmth = smoothstep(0.30, 0.015, max(uSunDir.y, -0.05)) * (1.0 - uNightFactor);

    // Crisp alabaster sunlit crests in daytime -> burning amber-copper rims at golden hour
    vec3 daySunlitTop = mix(vec3(1.24, 1.22, 1.18), uSunColor * 1.28, 0.28);
    vec3 goldenSunlitTop = mix(uSunColor * 1.36, vec3(1.44, 0.64, 0.22), 0.48);
    vec3 warmSunlitTop = mix(daySunlitTop, goldenSunlitTop, sunsetWarmth);

    // Deep sculptural cool slate-blue/indigo-grey undersides -> deep plum-slate storm bellies at golden hour
    vec3 dayCoolShadow = mix(vec3(0.082, 0.112, 0.192), uSkyZenith * 0.26 + vec3(0.052, 0.078, 0.142), 0.55);
    vec3 sunsetShadow = vec3(0.105, 0.058, 0.122);
    vec3 deepCoolShadow = mix(dayCoolShadow, sunsetShadow, sunsetWarmth * 0.88);

    // Crisp silver moonlit rims over deep midnight indigo at night
    vec3 litNight = vec3(0.21, 0.29, 0.48);
    vec3 shadowNight = vec3(0.011, 0.017, 0.040);

    vec3 litCol = mix(warmSunlitTop, litNight, uNightFactor);
    vec3 shadCol = mix(deepCoolShadow, shadowNight, uNightFactor);
    vec3 rimCol = mix(mix(vec3(1.42, 1.40, 1.34), vec3(1.46, 0.72, 0.26), sunsetWarmth), vec3(0.34, 0.44, 0.68), uNightFactor);

    // Sculpted cauliflower 3D shading: bright sunlit crowns vs deep shaded cloud bellies
    float billowCrest = smoothstep(0.30, 0.76, billow);
    float directLight = transmittance * mix(0.64, 1.42, powder);
    float crownLift = billowCrest * (0.12 + 0.42 * transmittance);
    float lightMix = clamp(directLight * 0.90 + crownLift + (1.0 - cumulus) * 0.07, 0.0, 1.0);
    lightMix = smoothstep(0.07, 0.90, lightMix);

    vec3 cumulusColor = mix(shadCol, litCol, lightMix);
    cumulusColor += rimCol * silverLining * mix(0.42, 0.26, uNightFactor);

    // Layer 2 lighting: sunlit dappled altocumulus mackerel ripples + glowing upper cirrus streaks
    float altoLit = smoothstep(0.24, 0.82, altoCell * 0.76 + 0.24 * clamp(cosTheta * 0.5 + 0.5, 0.0, 1.0));
    vec3 altoColor = mix(mix(shadCol, litCol, 0.34), litCol * 0.98, altoLit);
    vec3 cirrusColor = litCol * (0.94 + 0.22 * clamp(dualHG * 0.55, 0.0, 1.0));
    vec3 highColor = mix(cirrusColor, altoColor, clamp(altocumulus / max(highAlpha, 0.001), 0.0, 1.0));

    // Physical distance-based aerial perspective haze blending (keeps dir.y >= 0.05 crisp & sculptural!)
    float aerial = 1.0 - exp(-dLow * 0.0115);
    float aerialHigh = 1.0 - exp(-dHigh * 0.0042);
    vec3 horizonHaze = mix(uHorizonColor * 0.92, uSkyZenith * 0.28 + uHorizonColor * 0.72, 0.28);

    cumulusColor = mix(cumulusColor, horizonHaze, aerial * 0.76);
    highColor = mix(highColor, horizonHaze, aerialHigh * 0.70);

    // Porter-Duff Over composite: lower cumulus deck in front of high altocumulus & cirrus
    float cumAlpha = clamp(cumulus * 0.95, 0.0, 0.96);
    float totalAlpha = cumAlpha + highAlpha * (1.0 - cumAlpha);
    vec3 cloudColor = totalAlpha > 1e-4
      ? (cumulusColor * cumAlpha + highColor * highAlpha * (1.0 - cumAlpha)) / totalAlpha
      : horizonHaze;

    // Strictly cap linear cloud radiance <= 1.46 (safely below daytime bloomThreshold 1.62/1.65!)
    float cloudPeak = max(cloudColor.r, max(cloudColor.g, cloudColor.b));
    if (cloudPeak > 1.46) {
      cloudColor *= 1.46 / cloudPeak;
    }

    // Soft geometric horizon extinction only below dir.y = 0.052 (full crispness across driving view!)
    float horizonFade = smoothstep(0.008, 0.052, dir.y);
    float finalAlpha = totalAlpha * horizonFade * uOpacity;
    if (finalAlpha < 0.003) discard;

    gl_FragColor = vec4(cloudColor, finalAlpha);
  }
`;

// ============================================================================
// CREPUSCULAR SUN GOD-RAY SHAFTS SHADER
// ============================================================================

const GODRAY_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GODRAY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform vec3 uSunColor;

  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || uStrength <= 0.001) discard;

    float ang = atan(p.y, p.x);

    // Multi-harmonic drifting crepuscular rays radiating from solar core
    float ray1 = 0.5 + 0.5 * sin(ang * 7.0 + uTime * 0.16);
    float ray2 = 0.5 + 0.5 * sin(ang * 13.0 - uTime * 0.24 + 1.4);
    float ray3 = 0.5 + 0.5 * sin(ang * 21.0 + uTime * 0.11 - 0.7);
    float shafts = pow(max(clamp(ray1 * 0.52 + ray2 * 0.32 + ray3 * 0.24, 0.0, 1.0), 1e-5), 2.6);

    // Favor lower-hemisphere sweeping shafts fanning down toward the desert floor
    float downwardBias = mix(0.68, 1.22, smoothstep(0.35, -0.75, p.y));

    float coreGlow = exp(-r * r * 18.0) * 0.26;
    float radialFade = pow(max(1.0 - r, 1e-5), 2.15) * smoothstep(0.05, 0.22, r);

    float intensity = (coreGlow + shafts * radialFade * downwardBias * 0.52) * uStrength;
    vec3 col = uSunColor * min(intensity, 0.65);

    if (intensity < 0.002) discard;
    gl_FragColor = vec4(col, clamp(intensity, 0.0, 0.52));
  }
`;

// ============================================================================
// DESERT HEAT SHIMMER (MIRAGE) SHADER
// ============================================================================

const SHIMMER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHIMMER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform vec3 uMirageColor;

  varying vec2 vUv;

  float sHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float sNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
      mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    if (uStrength <= 0.002) discard;

    // Feather smoothly on all 4 edges so zero quad boundaries are ever visible
    float edgeX = smoothstep(0.0, 0.26, vUv.x) * (1.0 - smoothstep(0.74, 1.0, vUv.x));
    float edgeY = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));

    // Upward thermal convection shimmer waves
    float wave1 = sin(vUv.x * 46.0 + uTime * 4.2 + sNoise(vec2(vUv.x * 10.0, uTime * 1.1)) * 4.5);
    float wave2 = sin(vUv.x * 84.0 - uTime * 5.8 + vUv.y * 16.0);
    float ripple = 0.5 + 0.5 * (wave1 * 0.62 + wave2 * 0.38);

    // Subtle reflective mirage pool band hovering just above hot desert asphalt/horizon
    float bandD = (vUv.y - 0.22) * 5.6;
    float mirageBand = exp(-(bandD * bandD));
    float alpha = (mirageBand * (0.42 + 0.58 * ripple) + ripple * 0.16) * edgeX * edgeY * uStrength * 0.10;
    if (alpha < 0.002) discard;

    gl_FragColor = vec4(uMirageColor, clamp(alpha, 0.0, 0.11));
  }
`;

// ============================================================================
// CRISP TWINKLING STAR FIELD SHADER
// ============================================================================

const STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vDirY;
  varying float vSize;

  void main() {
    vColor = aColor;
    vDirY = normalize(position).y;
    vSize = aSize;

    float speed = 1.3 + fract(aPhase * 3.17) * 2.4;
    vTwinkle = 0.74 + 0.26 * sin(uTime * speed + aPhase * 6.28318);

    vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    // Keep stars pinned cleanly just inside camera far plane (in front of Sky z = w)
    clipPos.z = clipPos.w * 0.99985;
    gl_Position = clipPos;

    gl_PointSize = clamp(aSize * uPixelRatio, 1.2, 6.0);
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vDirY;
  varying float vSize;

  void main() {
    if (uOpacity <= 0.002) discard;

    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;

    float core = exp(-d * d * 24.0);
    // Tiny subtle diffraction glint on bright 1st-magnitude stars
    float glint = 0.0;
    if (vSize > 2.8) {
      float crossMask = exp(-abs(c.x) * 22.0) * exp(-abs(c.y) * 6.0) +
                        exp(-abs(c.y) * 22.0) * exp(-abs(c.x) * 6.0);
      glint = crossMask * 0.35;
    }

    float horizonMask = smoothstep(-0.01, 0.14, vDirY);
    float alpha = clamp((core + glint) * vTwinkle * horizonMask * uOpacity, 0.0, 1.0);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(vColor * (1.15 + core * 0.45), alpha);
  }
`;

// ============================================================================
// IBL GROUND BOUNCE HEMISPHERE SHADER (INSIDE skyIBLScene FOR PMREM + LIGHTPROBE)
// ============================================================================

const IBL_GROUND_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const IBL_GROUND_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform float uNightFactor;

  varying vec3 vDir;

  void main() {
    float down = clamp(-vDir.y, 0.0, 1.0);
    vec3 col = mix(uHorizonColor, uGroundColor, smoothstep(0.0, 0.38, down));
    // Gentle cool night ambient bounce so PMREM reflections stay atmospheric
    col += vec3(0.015, 0.024, 0.046) * uNightFactor;
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ============================================================================
// CALIBRATED PHYSICAL SKY SHADER PATCH (BOTH MAIN SKY & PMREM/LIGHTPROBE IBL SKY)
// ============================================================================

const SKY_CALIBRATION_UNIFORMS_GLSL = /* glsl */ `
uniform vec3 up;
uniform float uRadianceScale;
uniform vec3 uSkyZenithTint;
uniform vec3 uSkyHorizonTint;
uniform float uDayFactor;
uniform float uGoldenFactor;
uniform float uNightFactor;
`;

const SKY_CALIBRATION_BODY_GLSL = /* glsl */ `
			// Separate atmospheric sky dome from sharp solar disc so sky body NEVER blooms white
			float sundisk = smoothstep( sunAngularDiameterCos, sunAngularDiameterCos + 0.00002, cosTheta );
			float sunLimb = smoothstep( sunAngularDiameterCos - 0.00010, sunAngularDiameterCos + 0.00002, cosTheta );
			vec3 skyRaw = ( Lin + L0 ) * 0.04 + vec3( 0.0, 0.0003, 0.00075 );

			// Calibrated linear atmospheric radiance (eliminates legacy pow(1/2.4) double-gamma washout)
			float skyElev = clamp( direction.y, 0.0, 1.0 );
			vec3 retColor = pow( max( skyRaw, vec3( 1e-5 ) ), vec3( mix( 0.78, 0.92, uDayFactor ) ) );
			retColor *= uRadianceScale;

			// Soft-compress extreme horizon & forward-Mie radiance while preserving deep Rayleigh cobalt hue
			float peakC = max( retColor.r, max( retColor.g, retColor.b ) );
			float lumaCompress = 1.0 / ( 1.0 + peakC * mix( 0.32, 0.48, uDayFactor ) );
			retColor *= lumaCompress;
			retColor = retColor / ( 1.0 + retColor * 0.30 );

			// Photographic SoCal/Arizona cerulean-cobalt zenith -> crisp atmospheric horizon with soft aerial belt
			float horizonCurve = pow( max( 1.0 - skyElev, 1e-5 ), 3.8 );
			float aerialBelt = pow( max( 1.0 - skyElev, 1e-5 ), 9.5 );
			vec3 targetSkyGrad = mix( uSkyZenithTint, uSkyHorizonTint, horizonCurve );
			targetSkyGrad = mix( targetSkyGrad, uSkyHorizonTint * vec3( 1.03, 1.02, 1.00 ), aerialBelt * 0.22 * uDayFactor );
			float anchorMix = mix( 0.54, 0.74, uDayFactor );
			vec3 calibratedDay = mix( retColor, targetSkyGrad, anchorMix );

			// Physically grounded Mie aureole + tight solar corona (zero broad whiteout wash!)
			float posCosTheta = max( cosTheta, 0.0 );
			float mieWide = posCosTheta > 1e-4 ? pow( posCosTheta, 16.0 ) * ( 1.0 - uNightFactor ) : 0.0;
			float solarCorona = posCosTheta > 0.88 ? pow( posCosTheta, 220.0 ) * ( 1.0 - uNightFactor ) : 0.0;
			vec3 haloTint = mix( vec3( 0.22, 0.19, 0.11 ), vec3( 0.80, 0.38, 0.10 ), uGoldenFactor );
			vec3 coronaTint = mix( vec3( 0.78, 0.72, 0.56 ), vec3( 1.15, 0.58, 0.18 ), uGoldenFactor );
			calibratedDay += haloTint * mieWide * mix( 0.16, 0.78, uGoldenFactor );
			calibratedDay += coronaTint * solarCorona * mix( 0.46, 0.76, uGoldenFactor );

			// Dramatic golden-hour Arizona desert sunset horizon belt
			if ( uGoldenFactor > 0.005 ) {
				float sunBand = pow( max( 1.0 - skyElev, 1e-5 ), 3.4 ) * ( 0.45 + 0.55 * posCosTheta );
				calibratedDay = mix( calibratedDay, vec3( 0.94, 0.36, 0.07 ), sunBand * 0.56 * uGoldenFactor );
			}

			// Crisp deep starry desert indigo sky floor at night (zero washed-out grey sky)
			vec3 nightGrad = mix( uSkyZenithTint, uSkyHorizonTint, pow( max( 1.0 - skyElev, 1e-5 ), 2.0 ) );
			retColor = mix( calibratedDay, max( retColor * 0.26, nightGrad ), uNightFactor );

			// Strict linear HDR ceiling on sky dome body (<= 1.34, safely below daytime bloomThreshold 1.62/1.65!)
			float bodyPeak = max( retColor.r, max( retColor.g, retColor.b ) );
			if ( bodyPeak > 1.34 ) {
				retColor *= 1.34 / bodyPeak;
			}

			// Crisp specular solar disc & razor-tight limb ONLY (sparkles cleanly without blooming sky!)
			vec3 sunDiscCol = clamp( ( vSunE * 0.0046 * Fex ) * ( sundisk * 0.86 + sunLimb * 0.20 ), vec3( 0.0 ), vec3( 3.1 ) ) * ( 1.0 - uNightFactor );
			retColor += sunDiscCol;

			gl_FragColor = vec4( retColor, 1.0 );
`;

/**
 * Calibrate Three.js r170 Sky.js fragment shader radiance output in-place on both
 * the main visible Sky dome AND the IBL Sky dome (for PMREM + SH LightProbe).
 */
function calibrateSkyMaterial(THREE, skyMesh) {
  if (!skyMesh || !skyMesh.material) return skyMesh;
  const mat = skyMesh.material;
  const uniforms = mat.uniforms || {};

  uniforms.uRadianceScale = { value: 0.26 };
  uniforms.uSkyZenithTint = { value: new THREE.Color().setRGB(0.008, 0.095, 0.56) };
  uniforms.uSkyHorizonTint = { value: new THREE.Color().setRGB(0.18, 0.42, 0.78) };
  uniforms.uDayFactor = { value: 1.0 };
  uniforms.uGoldenFactor = { value: 0.0 };
  uniforms.uNightFactor = { value: 0.0 };
  mat.uniforms = uniforms;

  if (typeof mat.fragmentShader === 'string' && !mat.fragmentShader.includes('uRadianceScale')) {
    let fs = mat.fragmentShader.replace(/uniform\s+vec3\s+up\s*;/, SKY_CALIBRATION_UNIFORMS_GLSL);
    const fullSkyBlockRe =
      /float\s+sundisk\s*=\s*smoothstep[\s\S]*?gl_FragColor\s*=\s*vec4\(\s*retColor\s*,\s*1\.0\s*\)\s*;/;
    if (fullSkyBlockRe.test(fs)) {
      fs = fs.replace(fullSkyBlockRe, SKY_CALIBRATION_BODY_GLSL);
    } else {
      fs = fs.replace(
        /gl_FragColor\s*=\s*vec4\(\s*retColor\s*,\s*1\.0\s*\)\s*;/,
        `retColor *= uRadianceScale; retColor = retColor / ( 1.0 + retColor * 0.30 ); gl_FragColor = vec4( min( retColor, vec3( 1.34 ) ), 1.0 );`
      );
    }
    mat.fragmentShader = fs;
    mat.needsUpdate = true;
  }

  return skyMesh;
}

// ============================================================================
// TIME-OF-DAY PRESETS & ROUTE AUTO-PROGRESSION KEYFRAMES
// (All sRGB palette triplets are converted cleanly to Linear working space!)
// ============================================================================

const ROUTE_KEYFRAMES = [
  {
    // Studio City launch — photographic 5600K Southern California morning (deep cerulean-cobalt -> crisp #86ADD4)
    p: 0.0,
    kelvin: 5600,
    elevationDeg: 24.0,
    azimuthDeg: 18.0,
    turbidity: 2.5,
    rayleigh: 2.15,
    mieCoefficient: 0.0026,
    mieDirectionalG: 0.80,
    radianceScale: 0.26,
    sunIntensity: 2.05,
    skyColor: [0.165, 0.392, 0.765],       // sRGB #2A64C3 deep SoCal cerulean
    horizonColor: [0.525, 0.678, 0.831],   // sRGB #86ADD4 crisp photographic horizon blue
    ambientColor: [0.475, 0.455, 0.420],   // warm grounded SoCal bounce (~0.46 sRGB luma)
    fogColor: [0.525, 0.678, 0.831],       // photographic aerial haze #86ADD4
    groundBounce: [0.36, 0.35, 0.30],      // grounded neutral urban/foliage bounce
    skyZenithLin: [0.008, 0.095, 0.56],    // calibrated linear zenith -> AgX deep cerulean-cobalt
    skyHorizonLin: [0.18, 0.42, 0.78],     // calibrated linear horizon -> crisp photographic horizon blue
    fogDensity: 0.00024,
    cloudCoverage: 0.50,
    cloudOpacity: 0.94,
    godRayStrength: 0.06,
    heatBase: 0.0
  },
  {
    // Coachella Valley / Mojave — crisp 5800K high desert midday (deep desert cobalt, dramatic sculpted cumulus)
    p: 0.36,
    kelvin: 5800,
    elevationDeg: 58.0,
    azimuthDeg: 58.0,
    turbidity: 2.3,
    rayleigh: 2.20,
    mieCoefficient: 0.0024,
    mieDirectionalG: 0.80,
    radianceScale: 0.23,
    sunIntensity: 2.20,
    skyColor: [0.153, 0.376, 0.753],       // sRGB #2760C0 rich Mojave cobalt-cerulean
    horizonColor: [0.573, 0.714, 0.847],   // sRGB #92B6D8 crisp high-desert horizon
    ambientColor: [0.490, 0.455, 0.404],   // warm grounded Mojave bounce (~0.46 sRGB luma)
    fogColor: [0.573, 0.714, 0.847],       // clear desert aerial haze #92B6D8
    groundBounce: [0.48, 0.40, 0.30],      // grounded sunlit desert sand bounce
    skyZenithLin: [0.006, 0.088, 0.54],    // calibrated linear zenith -> AgX deep Mojave cerulean-cobalt
    skyHorizonLin: [0.21, 0.45, 0.80],     // calibrated linear horizon -> crisp high-desert blue
    fogDensity: 0.00022,
    cloudCoverage: 0.48,
    cloudOpacity: 0.92,
    godRayStrength: 0.04,
    heatBase: 0.36
  },
  {
    // Colorado River / Quartzsite — crisp 5750K Sonoran desert afternoon
    p: 0.60,
    kelvin: 5750,
    elevationDeg: 52.0,
    azimuthDeg: 68.0,
    turbidity: 2.6,
    rayleigh: 2.08,
    mieCoefficient: 0.0028,
    mieDirectionalG: 0.80,
    radianceScale: 0.24,
    sunIntensity: 2.15,
    skyColor: [0.173, 0.400, 0.765],       // sRGB #2C66C3 rich Arizona cerulean
    horizonColor: [0.635, 0.706, 0.788],   // crisp slightly warmed desert sky blue #A2B4C9
    ambientColor: [0.502, 0.443, 0.376],   // warm Sonoran sand bounce (~0.45 sRGB luma)
    fogColor: [0.722, 0.675, 0.620],       // warm desert aerial haze #B8AC9E
    groundBounce: [0.50, 0.39, 0.28],      // grounded Sonoran ochre bounce
    skyZenithLin: [0.009, 0.098, 0.56],    // calibrated linear zenith -> AgX deep Arizona cerulean
    skyHorizonLin: [0.26, 0.44, 0.72],     // calibrated linear horizon -> crisp sunlit Sonoran horizon
    fogDensity: 0.00025,
    cloudCoverage: 0.52,
    cloudOpacity: 0.94,
    godRayStrength: 0.06,
    heatBase: 0.44
  },
  {
    // Wickenburg / US-60 — dramatic 2950K golden hour amber Arizona desert sunset
    p: 0.82,
    kelvin: 2950,
    elevationDeg: 8.5,
    azimuthDeg: 24.0,
    turbidity: 5.8,
    rayleigh: 2.85,
    mieCoefficient: 0.0062,
    mieDirectionalG: 0.85,
    radianceScale: 0.40,
    sunIntensity: 1.85,
    skyColor: [0.188, 0.322, 0.541],       // deep sunset cobalt #30528A
    horizonColor: [0.847, 0.506, 0.255],   // glowing Arizona amber #D88141
    ambientColor: [0.494, 0.361, 0.282],   // warm terracotta sunset bounce (~0.40 sRGB luma)
    fogColor: [0.776, 0.490, 0.294],       // rich amber-copper desert haze #C67D4B
    groundBounce: [0.38, 0.24, 0.16],      // grounded warm red-rock bounce
    skyZenithLin: [0.012, 0.056, 0.24],    // deep sunset cobalt zenith
    skyHorizonLin: [0.88, 0.31, 0.06],     // glowing golden-amber horizon
    fogDensity: 0.00034,
    cloudCoverage: 0.56,
    cloudOpacity: 0.95,
    godRayStrength: 0.40,
    heatBase: 0.12
  },
  {
    // Phoenix Valley dusk / blue-hour twilight transition (3600K)
    p: 0.93,
    kelvin: 3600,
    elevationDeg: -0.8,
    azimuthDeg: 20.0,
    turbidity: 4.8,
    rayleigh: 2.15,
    mieCoefficient: 0.0052,
    mieDirectionalG: 0.82,
    radianceScale: 0.52,
    sunIntensity: 0.82,
    skyColor: [0.118, 0.165, 0.353],       // deep blue-hour cobalt #1E2A5A
    horizonColor: [0.640, 0.314, 0.260],   // warm coral dusk rim #A35042
    ambientColor: [0.247, 0.239, 0.345],   // cool twilight bounce
    fogColor: [0.184, 0.172, 0.282],       // deep blue-hour fog #2F2C48
    groundBounce: [0.14, 0.12, 0.16],
    skyZenithLin: [0.006, 0.013, 0.048],
    skyHorizonLin: [0.34, 0.10, 0.055],
    fogDensity: 0.00036,
    cloudCoverage: 0.44,
    cloudOpacity: 0.72,
    godRayStrength: 0.05,
    heatBase: 0.0
  },
  {
    // Deep Phoenix starry desert night with cool silver-blue moonlight
    p: 1.0,
    kelvin: 3600,
    elevationDeg: -4.0,
    azimuthDeg: 18.0,
    turbidity: 3.6,
    rayleigh: 1.50,
    mieCoefficient: 0.0036,
    mieDirectionalG: 0.80,
    radianceScale: 0.52,
    sunIntensity: 0.55,
    skyColor: [0.071, 0.114, 0.267],       // crisp starry indigo #121D44
    horizonColor: [0.122, 0.169, 0.314],   // deep desert night indigo #1F2B50
    ambientColor: [0.157, 0.204, 0.322],   // cool moonlit ambient #283452
    fogColor: [0.094, 0.110, 0.192],       // deep indigo night fog #181C31
    groundBounce: [0.07, 0.08, 0.13],
    skyZenithLin: [0.003, 0.007, 0.024],
    skyHorizonLin: [0.012, 0.020, 0.052],
    fogDensity: 0.00036,
    cloudCoverage: 0.36,
    cloudOpacity: 0.58,
    godRayStrength: 0.0,
    heatBase: 0.0
  }
];

const MODE_PRESETS = {
  morning: ROUTE_KEYFRAMES[0],
  noon: ROUTE_KEYFRAMES[1],
  golden: ROUTE_KEYFRAMES[3],
  night: ROUTE_KEYFRAMES[5]
};

const VALID_MODES = new Set(['auto', 'morning', 'noon', 'golden', 'night']);

function setDirectionFromElevAzim(elevationDeg, azimuthDeg, outVec) {
  const elev = elevationDeg * DEG2RAD;
  const azim = azimuthDeg * DEG2RAD;
  const cosE = Math.cos(elev);
  outVec.set(
    cosE * Math.cos(azim),
    Math.sin(elev),
    cosE * Math.sin(azim)
  );
  if (outVec.lengthSq() < 1e-8) outVec.set(0.5, 0.5, 0.5);
  return outVec.normalize();
}

function buildStarField(THREE, starCount = 1850) {
  const rand = createSeededRandom(20261216);
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const phases = new Float32Array(starCount);

  const radius = 3600;
  // Realistic stellar spectral palette (O/B blue-white, A/F white, G cream, K/M gold)
  const palette = [
    [0.72, 0.84, 1.00],
    [0.86, 0.92, 1.00],
    [0.98, 0.98, 1.00],
    [1.00, 0.95, 0.84],
    [1.00, 0.84, 0.66]
  ];

  for (let i = 0; i < starCount; i++) {
    // 25% concentrated gently along a diagonal desert Milky Way arc
    let dx;
    let dy;
    let dz;
    if (i < starCount * 0.25) {
      const u = rand() * Math.PI * 2;
      const spread = (rand() - 0.5) * 0.34 + (rand() - 0.5) * 0.22;
      const tilt = 0.58;
      const bx = Math.cos(u);
      const by = Math.sin(u) * Math.sin(tilt) + spread * Math.cos(tilt);
      const bz = Math.sin(u) * Math.cos(tilt) - spread * Math.sin(tilt);
      const len = Math.hypot(bx, by, bz) || 1;
      dx = bx / len;
      dy = Math.abs(by / len) - 0.02;
      dz = bz / len;
    } else {
      const theta = rand() * Math.PI * 2;
      const sinElev = -0.02 + Math.pow(rand(), 0.72) * 1.02;
      const cosElev = Math.sqrt(Math.max(0, 1 - sinElev * sinElev));
      dx = cosElev * Math.cos(theta);
      dy = sinElev;
      dz = cosElev * Math.sin(theta);
    }

    const nLen = Math.hypot(dx, dy, dz) || 1;
    positions[i * 3] = (dx / nLen) * radius;
    positions[i * 3 + 1] = (dy / nLen) * radius;
    positions[i * 3 + 2] = (dz / nLen) * radius;

    const specIdx = Math.min(palette.length - 1, Math.floor(rand() * palette.length));
    const tint = palette[specIdx];
    const brightness = 0.65 + 0.35 * rand();
    colors[i * 3] = tint[0] * brightness;
    colors[i * 3 + 1] = tint[1] * brightness;
    colors[i * 3 + 2] = tint[2] * brightness;

    // Power-law star magnitude distribution: crisp field + ~45 prominent bright stars
    const rMag = rand();
    sizes[i] = rMag > 0.975 ? 3.2 + rand() * 1.6 : 1.2 + Math.pow(rMag, 2.2) * 2.1;
    phases[i] = rand();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uPixelRatio: { value: typeof window !== 'undefined' ? clamp(window.devicePixelRatio || 1, 1, 2) : 1 }
  };

  const mat = new THREE.ShaderMaterial({
    name: 'DesertStarFieldMat',
    uniforms,
    vertexShader: STAR_VERTEX_SHADER,
    fragmentShader: STAR_FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'DesertStarField';
  points.frustumCulled = false;
  points.renderOrder = -960;
  return { points, uniforms, geometry: geo, material: mat };
}

// ============================================================================
// MAIN ATMOSPHERE & WATER SYSTEM FACTORY
// ============================================================================

/**
 * Create the full AAA Atmospheric Sky, Volumetric Clouds, Crepuscular God Rays,
 * Optical Lens Flare, Desert Heat Shimmer, Star Field/Moonlight, and Auto-Tracked
 * Realistic Water system.
 *
 * @param {object} THREE
 * @param {object} scene
 * @param {object} [options={}]
 */
export function createAtmosphereAndWater(THREE, scene, options = {}) {
  let timeOfDay = VALID_MODES.has(options.timeOfDay) ? options.timeOfDay : 'auto';
  let cloudsEnabled =
    options.cloudsEnabled !== undefined
      ? Boolean(options.cloudsEnabled)
      : options.clouds !== undefined
        ? Boolean(options.clouds)
        : true;
  let flareEnabled =
    options.flareEnabled !== undefined
      ? Boolean(options.flareEnabled)
      : options.flare !== undefined
        ? Boolean(options.flare)
        : true;
  let disposed = false;

  const manageFog = Boolean(options.manageFog);
  const srgbSpace = THREE && 'SRGBColorSpace' in THREE ? THREE.SRGBColorSpace : 'srgb';
  const trackedWaters = new Set();

  // Root group added to scene for clean ownership and disposal
  const atmoGroup = new THREE.Group();
  atmoGroup.name = 'AAAAtmosphereGroup';
  if (scene && typeof scene.add === 'function') {
    scene.add(atmoGroup);
  }

  // --------------------------------------------------------------------------
  // 1. PHYSICAL RAYLEIGH + MIE ATMOSPHERIC SKY (Scale 45000, Camera-Centered)
  // --------------------------------------------------------------------------
  const sky = calibrateSkyMaterial(THREE, new Sky());
  sky.name = 'PhysicalAtmosphericSky';
  sky.scale.setScalar(45000);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  sky.material.depthWrite = false;
  atmoGroup.add(sky);

  // Companion lightweight IBL Scene for PMREMGenerator (far=100) + CubeCamera (far=1000)
  const skyIBLScene = new THREE.Scene();
  skyIBLScene.name = 'AtmosphereIBLScene';

  const iblSky = calibrateSkyMaterial(THREE, new Sky());
  iblSky.name = 'IBLMirroredSky';
  iblSky.scale.setScalar(80);
  iblSky.frustumCulled = false;
  iblSky.material.depthWrite = false;
  skyIBLScene.add(iblSky);

  const iblGroundUniforms = {
    uHorizonColor: { value: new THREE.Color('#86add4') },
    uGroundColor: { value: new THREE.Color('#5c594d') },
    uNightFactor: { value: 0 }
  };
  const iblGroundGeo = new THREE.SphereGeometry(
    48,
    24,
    12,
    0,
    Math.PI * 2,
    Math.PI * 0.5,
    Math.PI * 0.5
  );
  const iblGroundMat = new THREE.ShaderMaterial({
    name: 'IBLGroundBounceMat',
    uniforms: iblGroundUniforms,
    vertexShader: IBL_GROUND_VERTEX_SHADER,
    fragmentShader: IBL_GROUND_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: true,
    fog: false
  });
  const iblGroundMesh = new THREE.Mesh(iblGroundGeo, iblGroundMat);
  iblGroundMesh.name = 'IBLGroundHemisphere';
  iblGroundMesh.frustumCulled = false;
  skyIBLScene.add(iblGroundMesh);

  // --------------------------------------------------------------------------
  // 2. VOLUMETRIC MULTI-LAYER CLOUD DECK
  // --------------------------------------------------------------------------
  const cloudUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.86, 0.41, 0.28).normalize() },
    uSunColor: { value: new THREE.Color('#fff2d6') },
    uMoonDir: { value: new THREE.Vector3(-0.62, 0.56, -0.55).normalize() },
    uSkyZenith: { value: new THREE.Color('#2a64c3') },
    uHorizonColor: { value: new THREE.Color('#86add4') },
    uCameraXZ: { value: new THREE.Vector3() },
    uCoverage: { value: 0.50 },
    uOpacity: { value: 0.94 },
    uNightFactor: { value: 0 }
  };

  const cloudGeo = new THREE.SphereGeometry(3800, 44, 22, 0, Math.PI * 2, 0, Math.PI * 0.50);
  const cloudMat = new THREE.ShaderMaterial({
    name: 'VolumetricCloudDeckMat',
    uniforms: cloudUniforms,
    vertexShader: CLOUD_VERTEX_SHADER,
    fragmentShader: CLOUD_FRAGMENT_SHADER,
    side: THREE.BackSide,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: false
  });
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  cloudMesh.name = 'VolumetricCloudDeck';
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = -920;
  cloudMesh.visible = cloudsEnabled;
  atmoGroup.add(cloudMesh);

  // --------------------------------------------------------------------------
  // 3. CRISP STAR FIELD (~1850 STARS) & GLOWING MOON BILLBOARD
  // --------------------------------------------------------------------------
  const starCount = clamp(Math.round(finiteOr(options.starCount, 1850)), 400, 4000);
  const starField = buildStarField(THREE, starCount);
  atmoGroup.add(starField.points);

  const moonTexture = createMoonTexture(THREE);
  const moonGeo = new THREE.PlaneGeometry(340, 340);
  const moonMat = new THREE.MeshBasicMaterial({
    name: 'DesertMoonMat',
    map: moonTexture,
    color: new THREE.Color('#dce9ff'),
    transparent: true,
    opacity: 0,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.name = 'DesertMoonBillboard';
  moonMesh.frustumCulled = false;
  moonMesh.renderOrder = -950;
  moonMesh.visible = false;
  atmoGroup.add(moonMesh);

  // --------------------------------------------------------------------------
  // 4. GLSL CREPUSCULAR SUN GOD-RAY SHAFTS
  // --------------------------------------------------------------------------
  const godRayUniforms = {
    uTime: { value: 0 },
    uStrength: { value: 0.06 },
    uSunColor: { value: new THREE.Color('#ffe0a8') }
  };
  const godRayGeo = new THREE.PlaneGeometry(2400, 2400);
  const godRayMat = new THREE.ShaderMaterial({
    name: 'CrepuscularGodRaysMat',
    uniforms: godRayUniforms,
    vertexShader: GODRAY_VERTEX_SHADER,
    fragmentShader: GODRAY_FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false
  });
  const godRayMesh = new THREE.Mesh(godRayGeo, godRayMat);
  godRayMesh.name = 'CrepuscularSunGodRays';
  godRayMesh.frustumCulled = false;
  godRayMesh.renderOrder = -900;
  atmoGroup.add(godRayMesh);

  // --------------------------------------------------------------------------
  // 5. OPTICAL LENS FLARE (THREE.JS Lensflare + Procedural Optical Textures)
  // --------------------------------------------------------------------------
  const sunAnchorLight = new THREE.PointLight(0xfff4dd, 0, 0);
  sunAnchorLight.name = 'SunLensflareAnchorLight';

  const texStarburst = createSunStarburstTexture(THREE);
  const texHexGhost = createHexGhostTexture(THREE);
  const texAnamorphic = createAnamorphicHaloTexture(THREE);

  const flareElements = [
    new LensflareElement(texStarburst, 260, 0.0, new THREE.Color('#d8cca8')),
    new LensflareElement(texAnamorphic, 380, 0.0, new THREE.Color('#9c8260')),
    new LensflareElement(texHexGhost, 58, 0.26, new THREE.Color('#5a4630')),
    new LensflareElement(texHexGhost, 36, 0.50, new THREE.Color('#4a3c2e')),
    new LensflareElement(texHexGhost, 26, 0.74, new THREE.Color('#344c56')),
    new LensflareElement(texHexGhost, 48, 0.98, new THREE.Color('#503b2c'))
  ];
  const flareBaseColors = flareElements.map((el) => el.color.clone());

  const lensflare = new Lensflare();
  lensflare.name = 'SunOpticalLensflare';
  for (const el of flareElements) {
    lensflare.addElement(el);
  }
  lensflare.visible = flareEnabled;
  sunAnchorLight.add(lensflare);
  atmoGroup.add(sunAnchorLight);

  // --------------------------------------------------------------------------
  // 6. DESERT HEAT SHIMMER (SUBTLE MIRAGE HORIZON LAYER)
  // --------------------------------------------------------------------------
  const shimmerUniforms = {
    uTime: { value: 0 },
    uStrength: { value: 0 },
    uMirageColor: { value: new THREE.Color('#e8dcc6') }
  };
  const shimmerGeo = new THREE.PlaneGeometry(320, 22, 16, 2);
  const shimmerMat = new THREE.ShaderMaterial({
    name: 'DesertHeatShimmerMat',
    uniforms: shimmerUniforms,
    vertexShader: SHIMMER_VERTEX_SHADER,
    fragmentShader: SHIMMER_FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false
  });
  const shimmerMesh = new THREE.Mesh(shimmerGeo, shimmerMat);
  shimmerMesh.name = 'DesertHeatShimmer';
  shimmerMesh.frustumCulled = false;
  shimmerMesh.renderOrder = 24;
  shimmerMesh.visible = false;
  atmoGroup.add(shimmerMesh);

  // --------------------------------------------------------------------------
  // PERSISTENT ZERO-ALLOCATION STATE & SCRATCH VECTORS
  // --------------------------------------------------------------------------
  const rawSunDir = new THREE.Vector3(0.86, 0.41, 0.28).normalize();
  const keyLightDir = new THREE.Vector3(0.86, 0.41, 0.28).normalize();
  const moonDir = setDirectionFromElevAzim(34.0, -36.0, new THREE.Vector3());

  const sunColor = new THREE.Color('#fff2d6');
  const kelvinColor = new THREE.Color('#fff2d6');
  const moonColor = new THREE.Color('#9ab8ee');
  const skyColor = new THREE.Color('#2a64c3');
  const horizonColor = new THREE.Color('#86add4');
  const ambientColor = new THREE.Color('#79746b');
  const fogColor = new THREE.Color('#86add4');
  const groundBounceColor = new THREE.Color('#5c594d');
  const skyZenithTint = new THREE.Color().setRGB(0.008, 0.095, 0.56);
  const skyHorizonTint = new THREE.Color().setRGB(0.18, 0.42, 0.78);

  const scratchCamPos = new THREE.Vector3(0, 8, 0);
  const scratchCamFwd = new THREE.Vector3(1, 0, 0);
  const scratchCamQuat = new THREE.Quaternion();
  const scratchTarget = new THREE.Vector3();
  const scratchSunPos400k = new THREE.Vector3();
  const scratchColA = new THREE.Color();
  const scratchColB = new THREE.Color();
  const waterExtra = {
    sunIntensity: 2.05,
    horizonColor,
    fogColor,
    fogDensity: 0.00024
  };

  let elapsed = 0;
  let currentSunIntensity = 2.05;
  let currentKelvin = 5600;
  let currentElevationDeg = 24.0;
  let currentAzimuthDeg = 18.0;
  let currentNightFactor = 0.0;
  let currentFogDensity = 0.00024;
  let currentCloudCoverage = 0.50;
  let currentCloudShadow = 1.0;

  let iblForceDirty = true;
  let lastBakedElevDeg = -999;
  let lastBakedAzimDeg = -999;
  let lastBakedNightFactor = -999;

  // Reusable return payload (zero per-frame heap allocation)
  const updateResult = {
    sunDir: keyLightDir,
    sunColor,
    sunIntensity: currentSunIntensity,
    ambientColor,
    fogColor,
    kelvin: currentKelvin,
    elevationDeg: currentElevationDeg,
    nightFactor: currentNightFactor,
    iblDirty: true,
    // Helpful supplemental readouts
    rawSunDir,
    moonDir,
    moonColor,
    moonIntensity: 0,
    skyColor,
    cloudShadow: 1.0
  };

  function getCloudShadowAt(x, z) {
    if (!cloudsEnabled) return 1.0;
    // Synchronized with Layer 1 cumulus windLow (0.014, 0.0055) and coverage threshold (0.62..0.37)
    const sx = finiteOr(x, 0) * 0.00105 + elapsed * 0.014;
    const sz = finiteOr(z, 0) * 0.00105 + elapsed * 0.0055;
    const n = fbm2D(sx, sz);
    const thresh = lerp(0.62, 0.37, clamp(currentCloudCoverage, 0, 1));
    const density = smoothstep(thresh, thresh + 0.20, n);
    return lerp(1.0, 0.78, density * (1.0 - currentNightFactor * 0.7));
  }

  function sampleRouteState(progress, out) {
    const p = clamp(finiteOr(progress, 0), 0, 1);
    let k0 = ROUTE_KEYFRAMES[0];
    let k1 = ROUTE_KEYFRAMES[ROUTE_KEYFRAMES.length - 1];
    for (let i = 0; i < ROUTE_KEYFRAMES.length - 1; i++) {
      if (p >= ROUTE_KEYFRAMES[i].p && p <= ROUTE_KEYFRAMES[i + 1].p) {
        k0 = ROUTE_KEYFRAMES[i];
        k1 = ROUTE_KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(1e-5, k1.p - k0.p);
    const a = smoothstep(0, 1, (p - k0.p) / span);

    out.kelvin = lerp(k0.kelvin, k1.kelvin, a);
    out.elevationDeg = lerp(k0.elevationDeg, k1.elevationDeg, a);
    out.azimuthDeg = lerp(k0.azimuthDeg, k1.azimuthDeg, a);
    out.turbidity = lerp(k0.turbidity, k1.turbidity, a);
    out.rayleigh = lerp(k0.rayleigh, k1.rayleigh, a);
    out.mieCoefficient = lerp(k0.mieCoefficient, k1.mieCoefficient, a);
    out.mieDirectionalG = lerp(k0.mieDirectionalG, k1.mieDirectionalG, a);
    out.radianceScale = lerp(k0.radianceScale, k1.radianceScale, a);
    out.sunIntensity = lerp(k0.sunIntensity, k1.sunIntensity, a);
    out.fogDensity = lerp(k0.fogDensity, k1.fogDensity, a);
    out.cloudCoverage = lerp(k0.cloudCoverage, k1.cloudCoverage, a);
    out.cloudOpacity = lerp(k0.cloudOpacity, k1.cloudOpacity, a);
    out.godRayStrength = lerp(k0.godRayStrength, k1.godRayStrength, a);
    out.heatBase = lerp(k0.heatBase, k1.heatBase, a);

    setColorSRGB(
      skyColor,
      lerp(k0.skyColor[0], k1.skyColor[0], a),
      lerp(k0.skyColor[1], k1.skyColor[1], a),
      lerp(k0.skyColor[2], k1.skyColor[2], a),
      srgbSpace
    );
    setColorSRGB(
      horizonColor,
      lerp(k0.horizonColor[0], k1.horizonColor[0], a),
      lerp(k0.horizonColor[1], k1.horizonColor[1], a),
      lerp(k0.horizonColor[2], k1.horizonColor[2], a),
      srgbSpace
    );
    setColorSRGB(
      ambientColor,
      lerp(k0.ambientColor[0], k1.ambientColor[0], a),
      lerp(k0.ambientColor[1], k1.ambientColor[1], a),
      lerp(k0.ambientColor[2], k1.ambientColor[2], a),
      srgbSpace
    );
    setColorSRGB(
      fogColor,
      lerp(k0.fogColor[0], k1.fogColor[0], a),
      lerp(k0.fogColor[1], k1.fogColor[1], a),
      lerp(k0.fogColor[2], k1.fogColor[2], a),
      srgbSpace
    );
    setColorSRGB(
      groundBounceColor,
      lerp(k0.groundBounce[0], k1.groundBounce[0], a),
      lerp(k0.groundBounce[1], k1.groundBounce[1], a),
      lerp(k0.groundBounce[2], k1.groundBounce[2], a),
      srgbSpace
    );
    skyZenithTint.setRGB(
      lerp(k0.skyZenithLin[0], k1.skyZenithLin[0], a),
      lerp(k0.skyZenithLin[1], k1.skyZenithLin[1], a),
      lerp(k0.skyZenithLin[2], k1.skyZenithLin[2], a)
    );
    skyHorizonTint.setRGB(
      lerp(k0.skyHorizonLin[0], k1.skyHorizonLin[0], a),
      lerp(k0.skyHorizonLin[1], k1.skyHorizonLin[1], a),
      lerp(k0.skyHorizonLin[2], k1.skyHorizonLin[2], a)
    );
  }

  function applyPresetState(preset, out) {
    out.kelvin = preset.kelvin;
    out.elevationDeg = preset.elevationDeg;
    out.azimuthDeg = preset.azimuthDeg;
    out.turbidity = preset.turbidity;
    out.rayleigh = preset.rayleigh;
    out.mieCoefficient = preset.mieCoefficient;
    out.mieDirectionalG = preset.mieDirectionalG;
    out.radianceScale = preset.radianceScale;
    out.sunIntensity = preset.sunIntensity;
    out.fogDensity = preset.fogDensity;
    out.cloudCoverage = preset.cloudCoverage;
    out.cloudOpacity = preset.cloudOpacity;
    out.godRayStrength = preset.godRayStrength;
    out.heatBase = preset.heatBase;

    setColorSRGB(skyColor, preset.skyColor[0], preset.skyColor[1], preset.skyColor[2], srgbSpace);
    setColorSRGB(horizonColor, preset.horizonColor[0], preset.horizonColor[1], preset.horizonColor[2], srgbSpace);
    setColorSRGB(ambientColor, preset.ambientColor[0], preset.ambientColor[1], preset.ambientColor[2], srgbSpace);
    setColorSRGB(fogColor, preset.fogColor[0], preset.fogColor[1], preset.fogColor[2], srgbSpace);
    setColorSRGB(groundBounceColor, preset.groundBounce[0], preset.groundBounce[1], preset.groundBounce[2], srgbSpace);
    skyZenithTint.setRGB(preset.skyZenithLin[0], preset.skyZenithLin[1], preset.skyZenithLin[2]);
    skyHorizonTint.setRGB(preset.skyHorizonLin[0], preset.skyHorizonLin[1], preset.skyHorizonLin[2]);
  }

  const sampled = {
    kelvin: 5600,
    elevationDeg: 24.0,
    azimuthDeg: 18.0,
    turbidity: 2.5,
    rayleigh: 2.15,
    mieCoefficient: 0.0026,
    mieDirectionalG: 0.80,
    radianceScale: 0.26,
    sunIntensity: 2.05,
    fogDensity: 0.00024,
    cloudCoverage: 0.50,
    cloudOpacity: 0.94,
    godRayStrength: 0.06,
    heatBase: 0.0
  };

  function resolveProgress(sunState) {
    if (!sunState || typeof sunState !== 'object') return 0;
    if (Number.isFinite(sunState.progress)) return clamp(sunState.progress, 0, 1);
    if (Number.isFinite(sunState.skyT)) return clamp(sunState.skyT, 0, 1);
    if (Number.isFinite(sunState.mile)) return clamp(sunState.mile / TOTAL_ROUTE_MILES, 0, 1);
    return 0;
  }

  function update(dt, sunState = null, camera = null, timeOfDayOverride = null) {
    if (disposed) return updateResult;

    const safeDt = clamp(finiteOr(dt, 0), 0, 0.1);
    elapsed += safeDt;

    // Resolve active time-of-day mode
    let activeMode = timeOfDay;
    if (typeof timeOfDayOverride === 'string') {
      const normalized = timeOfDayOverride.toLowerCase();
      if (VALID_MODES.has(normalized)) activeMode = normalized;
    }

    const progress = resolveProgress(sunState);
    const isIndoors = Boolean(sunState && sunState.isIndoors);

    if (activeMode === 'auto') {
      sampleRouteState(progress, sampled);
    } else {
      applyPresetState(MODE_PRESETS[activeMode] || MODE_PRESETS.morning, sampled);
    }

    // Optional explicit solar elevation / azimuth overrides from sunState
    if (sunState && Number.isFinite(sunState.elevationDeg)) {
      sampled.elevationDeg = clamp(sunState.elevationDeg, -25, 89);
    }
    if (sunState && Number.isFinite(sunState.azimuthDeg)) {
      sampled.azimuthDeg = sunState.azimuthDeg;
    }

    currentKelvin = sampled.kelvin;
    currentElevationDeg = sampled.elevationDeg;
    currentAzimuthDeg = sampled.azimuthDeg;
    currentFogDensity = sampled.fogDensity;
    currentCloudCoverage = sampled.cloudCoverage;

    // Compute physical solar direction & night/twilight transition
    setDirectionFromElevAzim(currentElevationDeg, currentAzimuthDeg, rawSunDir);
    currentNightFactor = smoothstep(5.5, -3.5, currentElevationDeg);

    // Subtle moon orbital drift across the desert night sky
    setDirectionFromElevAzim(34.0 + Math.sin(elapsed * 0.003) * 2.0, -38.0 + progress * 16.0, moonDir);

    // Compute Kelvin solar color blended cleanly into cool silver-blue moonlight at night
    setColorFromKelvin(currentKelvin, kelvinColor, srgbSpace);
    const moonBlend = smoothstep(0.45, 0.92, currentNightFactor);
    sunColor.copy(kelvinColor).lerp(moonColor, moonBlend);

    // Compute active directional key light vector (clamped low sun -> high moon at night
    // so CSM shadows never project upward through the ground)
    scratchTarget.copy(rawSunDir);
    if (scratchTarget.y < 0.11) {
      scratchTarget.y = 0.11;
      scratchTarget.normalize();
    }
    keyLightDir.copy(scratchTarget).lerp(moonDir, moonBlend).normalize();

    // Camera position, orientation & forward vector (completely safe if camera is omitted)
    let camFar = 6500;
    let hasCamQuat = false;
    if (camera && camera.position) {
      if (typeof camera.getWorldPosition === 'function') {
        camera.getWorldPosition(scratchCamPos);
      } else {
        scratchCamPos.copy(camera.position);
      }
      if (typeof camera.getWorldDirection === 'function') {
        camera.getWorldDirection(scratchCamFwd);
      } else {
        scratchCamFwd.set(1, 0, 0);
      }
      if (typeof camera.getWorldQuaternion === 'function') {
        camera.getWorldQuaternion(scratchCamQuat);
        hasCamQuat = true;
      } else if (camera.quaternion) {
        scratchCamQuat.copy(camera.quaternion);
        hasCamQuat = true;
      }
      if (Number.isFinite(camera.far) && camera.far > 50) {
        camFar = camera.far;
      }
    } else if (sunState && sunState.cameraPos) {
      scratchCamPos.set(
        finiteOr(sunState.cameraPos.x, 0),
        finiteOr(sunState.cameraPos.y, 8),
        finiteOr(sunState.cameraPos.z, 0)
      );
      scratchCamFwd.set(1, 0, 0);
    } else {
      scratchCamPos.set(0, 8, 0);
      scratchCamFwd.set(1, 0, 0);
    }

    if (!Number.isFinite(scratchCamPos.x) || !Number.isFinite(scratchCamPos.y) || !Number.isFinite(scratchCamPos.z)) {
      scratchCamPos.set(0, 8, 0);
    }
    if (scratchCamFwd.lengthSq() < 1e-8) scratchCamFwd.set(1, 0, 0);
    else scratchCamFwd.normalize();

    // Subtle rolling desert cloud shadow attenuation (zero Z-fighting!)
    currentCloudShadow = getCloudShadowAt(scratchCamPos.x, scratchCamPos.z);
    const subtleShadowMod = lerp(0.92, 1.0, (currentCloudShadow - 0.78) / 0.22);
    currentSunIntensity = Math.max(0.18, sampled.sunIntensity * subtleShadowMod);

    // ------------------------------------------------------------------------
    // Update Physical Sky & Mirrored IBL Sky Uniforms
    // ------------------------------------------------------------------------
    // Three.js Sky uses sunPosition.y / 450000 for vSunfade, so place sun at 400000
    // while keeping rayleigh >= 1.15 so rayleighCoefficient stays strictly positive at night.
    scratchSunPos400k.copy(rawSunDir).multiplyScalar(400000);
    const safeRayleigh = Math.max(1.15, sampled.rayleigh);
    const dayFactor = smoothstep(5.0, 18.0, currentElevationDeg);
    const goldenFactor =
      smoothstep(-3.0, 4.0, currentElevationDeg) * (1.0 - smoothstep(10.0, 22.0, currentElevationDeg));

    const skyU = sky.material.uniforms;
    skyU.turbidity.value = sampled.turbidity;
    skyU.rayleigh.value = safeRayleigh;
    skyU.mieCoefficient.value = sampled.mieCoefficient;
    skyU.mieDirectionalG.value = sampled.mieDirectionalG;
    skyU.sunPosition.value.copy(scratchSunPos400k);
    if (skyU.uRadianceScale) skyU.uRadianceScale.value = sampled.radianceScale;
    if (skyU.uSkyZenithTint) skyU.uSkyZenithTint.value.copy(skyZenithTint);
    if (skyU.uSkyHorizonTint) skyU.uSkyHorizonTint.value.copy(skyHorizonTint);
    if (skyU.uDayFactor) skyU.uDayFactor.value = dayFactor;
    if (skyU.uGoldenFactor) skyU.uGoldenFactor.value = goldenFactor;
    if (skyU.uNightFactor) skyU.uNightFactor.value = currentNightFactor;
    sky.position.copy(scratchCamPos);

    const iblU = iblSky.material.uniforms;
    iblU.turbidity.value = sampled.turbidity;
    iblU.rayleigh.value = safeRayleigh;
    iblU.mieCoefficient.value = sampled.mieCoefficient;
    iblU.mieDirectionalG.value = sampled.mieDirectionalG;
    iblU.sunPosition.value.copy(scratchSunPos400k);
    if (iblU.uRadianceScale) iblU.uRadianceScale.value = sampled.radianceScale;
    if (iblU.uSkyZenithTint) iblU.uSkyZenithTint.value.copy(skyZenithTint);
    if (iblU.uSkyHorizonTint) iblU.uSkyHorizonTint.value.copy(skyHorizonTint);
    if (iblU.uDayFactor) iblU.uDayFactor.value = dayFactor;
    if (iblU.uGoldenFactor) iblU.uGoldenFactor.value = goldenFactor;
    if (iblU.uNightFactor) iblU.uNightFactor.value = currentNightFactor;

    iblGroundUniforms.uHorizonColor.value.copy(skyHorizonTint);
    iblGroundUniforms.uGroundColor.value.copy(groundBounceColor);
    iblGroundUniforms.uNightFactor.value = currentNightFactor;

    // ------------------------------------------------------------------------
    // Update Volumetric Cloud Deck
    // ------------------------------------------------------------------------
    cloudMesh.visible = cloudsEnabled && !isIndoors;
    if (cloudMesh.visible) {
      cloudMesh.position.set(scratchCamPos.x, scratchCamPos.y - 36, scratchCamPos.z);
      const cloudRadiusScale = clamp((camFar * 0.62) / 3800, 0.35, 1.0);
      cloudMesh.scale.setScalar(cloudRadiusScale);

      cloudUniforms.uTime.value = elapsed;
      cloudUniforms.uSunDir.value.copy(rawSunDir);
      cloudUniforms.uSunColor.value.copy(kelvinColor);
      cloudUniforms.uMoonDir.value.copy(moonDir);
      cloudUniforms.uSkyZenith.value.copy(skyColor);
      cloudUniforms.uHorizonColor.value.copy(horizonColor);
      cloudUniforms.uCameraXZ.value.set(scratchCamPos.x, 0, scratchCamPos.z);
      cloudUniforms.uCoverage.value = sampled.cloudCoverage;
      cloudUniforms.uOpacity.value = sampled.cloudOpacity;
      cloudUniforms.uNightFactor.value = currentNightFactor;
    }

    // ------------------------------------------------------------------------
    // Update Crisp Star Field & Moon Billboard
    // ------------------------------------------------------------------------
    const starOpacity = smoothstep(10.0, -3.0, currentElevationDeg);
    starField.points.visible = starOpacity > 0.004 && !isIndoors;
    if (starField.points.visible) {
      starField.points.position.copy(scratchCamPos);
      starField.uniforms.uTime.value = elapsed;
      starField.uniforms.uOpacity.value = starOpacity;
    }

    const moonOpacity = smoothstep(8.0, -2.5, currentElevationDeg);
    moonMesh.visible = moonOpacity > 0.004 && !isIndoors;
    if (moonMesh.visible) {
      const moonDist = Math.min(4400, camFar * 0.76);
      moonMesh.position.copy(scratchCamPos).addScaledVector(moonDir, moonDist);
      moonMat.opacity = moonOpacity * 0.94;
      if (hasCamQuat) {
        moonMesh.quaternion.copy(scratchCamQuat);
      } else {
        moonMesh.lookAt(scratchCamPos);
      }
    }

    // ------------------------------------------------------------------------
    // Update GLSL Crepuscular Sun God-Ray Shafts
    // ------------------------------------------------------------------------
    const sunDotCam = clamp(scratchCamFwd.dot(rawSunDir), -1, 1);
    const facingSun = smoothstep(0.18, 0.74, sunDotCam);
    const sunAboveFade = smoothstep(-1.5, 4.5, currentElevationDeg);
    const rayStrength = sampled.godRayStrength * facingSun * sunAboveFade * (isIndoors ? 0 : 1);

    godRayMesh.visible = rayStrength > 0.004;
    if (godRayMesh.visible) {
      const rayDist = Math.min(3100, camFar * 0.64);
      godRayMesh.position.copy(scratchCamPos).addScaledVector(rawSunDir, rayDist);
      const rayScale = rayDist / 3100;
      godRayMesh.scale.setScalar(rayScale);
      if (hasCamQuat) {
        godRayMesh.quaternion.copy(scratchCamQuat);
      } else {
        godRayMesh.lookAt(scratchCamPos);
      }
      godRayUniforms.uTime.value = elapsed;
      godRayUniforms.uStrength.value = rayStrength;
      godRayUniforms.uSunColor.value.copy(kelvinColor);
    }

    // ------------------------------------------------------------------------
    // Update Optical Lens Flare (subtle cinema-grade specular glint & soft streak)
    // ------------------------------------------------------------------------
    const flareVis =
      flareEnabled && !isIndoors && currentElevationDeg > -1.0
        ? smoothstep(-1.0, 5.5, currentElevationDeg) * smoothstep(0.22, 0.65, sunDotCam)
        : 0;
    lensflare.visible = flareVis > 0.01;
    if (lensflare.visible) {
      const flareDist = Math.min(4100, camFar * 0.72);
      sunAnchorLight.position.copy(scratchCamPos).addScaledVector(rawSunDir, flareDist);

      // Tint flare warmly by current Kelvin sun temperature; keep outer ghosts ultra-delicate
      scratchColA.copy(kelvinColor).lerp(scratchColB.setRGB(1, 1, 1), 0.35);
      for (let i = 0; i < flareElements.length; i++) {
        const gain = i < 2 ? 0.36 + 0.64 * flareVis : 0.22 + 0.48 * flareVis;
        flareElements[i].color
          .copy(flareBaseColors[i])
          .multiply(scratchColA)
          .multiplyScalar(gain);
      }
    }

    // ------------------------------------------------------------------------
    // Update Subtle Desert Heat Shimmer (Mid-Desert Daytime, Outdoors)
    // ------------------------------------------------------------------------
    const desertZoneMask =
      activeMode === 'auto'
        ? smoothstep(0.22, 0.32, progress) * (1.0 - smoothstep(0.80, 0.88, progress))
        : activeMode === 'noon'
          ? 0.85
          : 0.0;
    const elevHeatMask = smoothstep(15.0, 32.0, currentElevationDeg);
    const heatStrength =
      sampled.heatBase * desertZoneMask * elevHeatMask * (1.0 - currentNightFactor) * (isIndoors ? 0 : 1);

    shimmerMesh.visible = heatStrength > 0.008;
    if (shimmerMesh.visible) {
      // Position subtly ahead along horizontal camera direction just above desert horizon
      const hx = scratchCamFwd.x;
      const hz = scratchCamFwd.z;
      const hLen = Math.hypot(hx, hz) || 1;
      const dirX = hx / hLen;
      const dirZ = hz / hLen;
      const shimmerDist = Math.min(240, camFar * 0.25);

      shimmerMesh.position.set(
        scratchCamPos.x + dirX * shimmerDist,
        Math.max(1.5, scratchCamPos.y - 2.2),
        scratchCamPos.z + dirZ * shimmerDist
      );
      shimmerMesh.lookAt(scratchCamPos.x, shimmerMesh.position.y, scratchCamPos.z);

      shimmerUniforms.uTime.value = elapsed;
      shimmerUniforms.uStrength.value = heatStrength;
      shimmerUniforms.uMirageColor.value.copy(horizonColor).lerp(fogColor, 0.45);
    }

    // ------------------------------------------------------------------------
    // Optional Fog Sync (only if explicitly enabled via options.manageFog)
    // ------------------------------------------------------------------------
    if (manageFog && scene && scene.isScene) {
      if (!scene.fog) {
        scene.fog = new THREE.FogExp2(fogColor.getHex(), currentFogDensity);
      } else if (scene.fog.isFogExp2) {
        scene.fog.color.copy(fogColor);
        scene.fog.density = currentFogDensity;
      } else if (scene.fog.isFog) {
        scene.fog.color.copy(fogColor);
      }
    }

    // ------------------------------------------------------------------------
    // Auto-Update All Tracked Realistic Water Meshes
    // ------------------------------------------------------------------------
    if (trackedWaters.size > 0) {
      const sceneFogColor = scene && scene.fog && scene.fog.color ? scene.fog.color : fogColor;
      const sceneFogDensity =
        scene && scene.fog && Number.isFinite(scene.fog.density)
          ? scene.fog.density
          : currentFogDensity;

      waterExtra.sunIntensity = currentSunIntensity;
      waterExtra.horizonColor = horizonColor;
      waterExtra.fogColor = sceneFogColor;
      waterExtra.fogDensity = sceneFogDensity;

      for (const waterMesh of trackedWaters) {
        if (waterMesh && waterMesh.userData && typeof waterMesh.userData.updateWater === 'function') {
          waterMesh.userData.updateWater(
            safeDt,
            keyLightDir,
            sunColor,
            skyColor,
            scratchCamPos,
            waterExtra
          );
        }
      }
    }

    // ------------------------------------------------------------------------
    // Check IBL Dirty Threshold (avoids unnecessary per-frame PMREM rebaking)
    // ------------------------------------------------------------------------
    const elevDelta = Math.abs(currentElevationDeg - lastBakedElevDeg);
    const azimDelta = Math.abs(currentAzimuthDeg - lastBakedAzimDeg);
    const nightDelta = Math.abs(currentNightFactor - lastBakedNightFactor);
    const iblDirty = iblForceDirty || elevDelta > 1.5 || azimDelta > 3.0 || nightDelta > 0.04;
    if (iblDirty) {
      iblForceDirty = false;
      lastBakedElevDeg = currentElevationDeg;
      lastBakedAzimDeg = currentAzimuthDeg;
      lastBakedNightFactor = currentNightFactor;
    }

    // Populate zero-allocation return object
    updateResult.sunDir = keyLightDir;
    updateResult.sunColor = sunColor;
    updateResult.sunIntensity = currentSunIntensity;
    updateResult.ambientColor = ambientColor;
    updateResult.fogColor = fogColor;
    updateResult.kelvin = currentKelvin;
    updateResult.elevationDeg = currentElevationDeg;
    updateResult.nightFactor = currentNightFactor;
    updateResult.iblDirty = iblDirty;
    updateResult.rawSunDir = rawSunDir;
    updateResult.moonDir = moonDir;
    updateResult.moonColor = moonColor;
    updateResult.moonIntensity = moonBlend * 0.55;
    updateResult.skyColor = skyColor;
    updateResult.cloudShadow = currentCloudShadow;

    return updateResult;
  }

  function boundCreateRealisticWater(width, depth, style = 'river', opts = {}) {
    const mesh = createRealisticWater(THREE, width, depth, style, opts);
    trackedWaters.add(mesh);
    return mesh;
  }

  function setTimeOfDay(mode) {
    if (typeof mode !== 'string') return;
    const normalized = mode.toLowerCase();
    if (!VALID_MODES.has(normalized)) return;
    if (normalized !== timeOfDay) {
      timeOfDay = normalized;
      iblForceDirty = true;
    }
  }

  function getTimeOfDay() {
    return timeOfDay;
  }

  function setCloudsEnabled(enabled) {
    cloudsEnabled = Boolean(enabled);
    cloudMesh.visible = cloudsEnabled;
  }

  function setFlareEnabled(enabled) {
    flareEnabled = Boolean(enabled);
    lensflare.visible = flareEnabled;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    if (atmoGroup.parent) {
      atmoGroup.parent.remove(atmoGroup);
    }

    sky.geometry.dispose();
    sky.material.dispose();

    iblSky.geometry.dispose();
    iblSky.material.dispose();
    iblGroundGeo.dispose();
    iblGroundMat.dispose();

    cloudGeo.dispose();
    cloudMat.dispose();

    starField.geometry.dispose();
    starField.material.dispose();

    moonGeo.dispose();
    moonMat.dispose();
    moonTexture.dispose();

    godRayGeo.dispose();
    godRayMat.dispose();

    shimmerGeo.dispose();
    shimmerMat.dispose();

    if (typeof lensflare.dispose === 'function') {
      lensflare.dispose();
    } else {
      texStarburst.dispose();
      texHexGhost.dispose();
      texAnamorphic.dispose();
    }

    for (const waterMesh of trackedWaters) {
      if (waterMesh && waterMesh.userData && typeof waterMesh.userData.disposeWater === 'function') {
        waterMesh.userData.disposeWater();
      }
    }
    trackedWaters.clear();
  }

  // Prime initial sky/IBL state cleanly on construction
  update(0, null, null, null);
  iblForceDirty = true;

  return {
    update,
    getSunDirection: () => keyLightDir,
    getSunColor: () => sunColor,
    getSunIntensity: () => currentSunIntensity,
    getSkyColor: () => skyColor,
    getFogColor: () => fogColor,
    getSkyObject: () => sky,
    getSkyScene: () => skyIBLScene,
    createRealisticWater: boundCreateRealisticWater,
    setTimeOfDay,
    getTimeOfDay,
    setCloudsEnabled,
    setFlareEnabled,
    getCloudShadowAt,
    dispose
  };
}

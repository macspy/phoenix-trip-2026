/**
 * Desert Run 3D — Real Three.js r170 AAA Rendering Pipeline
 *
 * Implements:
 * - Cascaded Shadow Maps (CSM) with smooth cascade fading & anti-acne / anti-peter-panning bias
 * - Real Spherical Harmonics LightProbe GI + PMREM Sky IBL with safe VRAM disposal & fallback
 * - Linearly Transformed Cosines (LTC) RectAreaLight initialization for canopies & interiors
 * - Full HDR EffectComposer Post-Processing Stack:
 *     RenderPass -> Lazy GTAOPass (half-res Poisson-denoised contact AO) -> UnrealBloomPass
 *     -> optional BokehPass (DoF) -> Custom Linear HDR Photographic Filmic Grade Pass
 *     (Eye Adaptation Auto-Exposure, Dynamic Speed Radial Motion Blur, Anti-Haze Shadow Toe,
 *      Filmic S-Curve Contrast, Photographic Split-Tone, Anti-Cartoon Chroma Control,
 *      Elliptical Cinema Lens Vignette, Zero-Banding TPDF Dither/Film Grain)
 *     -> OutputPass (AgX / ACESFilmic tone mapping + sRGB) -> SMAAPass (subpixel edge AA)
 * - 60 FPS Performance Presets ('ultra' | 'high' | 'mobile') + Automatic Dynamic Quality Governor
 * - Zero-Crash WebGL Context Loss/Restore + Render Circuit-Breaker + Bulletproof Fallback
 * - Zero per-frame heap allocations, zero NaNs
 *
 * Strictly uses importmap alias 'three/addons/...' (Three.js r170 ESM).
 */

import { CSM } from 'three/addons/csm/CSM.js';
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

let _rectAreaInitialized = false;
let _csmUidCounter = 1;

const QUALITY_PRESETS = Object.freeze({
  ultra: Object.freeze({
    pixelRatioCap: 1.5,
    cascades: 2,
    shadowMapSize: 1024,
    maxFar: 115,
    gtao: true,
    gtaoBlend: 0.44,
    gtaoHalfRes: true,
    gtaoParams: Object.freeze({
      radius: 0.34,
      distanceExponent: 1.8,
      thickness: 1.0,
      scale: 1.0,
      samples: 6,
    }),
    pdParams: Object.freeze({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 2.5,
      radiusExponent: 1,
      rings: 1,
      samples: 4,
    }),
    bloom: true,
    bloomStrength: 0.22,
    bloomStrengthNight: 0.34,
    bloomRadius: 0.40,
    bloomThreshold: 1.65,
    bloomThresholdNight: 1.08,
    csm: true,
    smaa: true,
    grade: true,
    clouds: true,
    dof: false,
  }),
  high: Object.freeze({
    pixelRatioCap: 1.0,
    cascades: 2,
    shadowMapSize: 1024,
    maxFar: 110,
    gtao: false,
    gtaoBlend: 0.42,
    gtaoHalfRes: true,
    gtaoParams: Object.freeze({
      radius: 0.32,
      distanceExponent: 1.8,
      thickness: 1.0,
      scale: 1.0,
      samples: 6,
    }),
    pdParams: Object.freeze({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 2.5,
      radiusExponent: 1,
      rings: 1,
      samples: 4,
    }),
    bloom: true,
    bloomStrength: 0.22,
    bloomStrengthNight: 0.34,
    bloomRadius: 0.38,
    bloomThreshold: 1.65,
    bloomThresholdNight: 1.08,
    csm: true,
    smaa: true,
    grade: true,
    clouds: true,
    dof: false,
  }),
  mobile: Object.freeze({
    pixelRatioCap: 1.25,
    cascades: 2,
    shadowMapSize: 1024,
    maxFar: 105,
    gtao: false,
    gtaoBlend: 0.38,
    gtaoHalfRes: true,
    gtaoParams: Object.freeze({
      radius: 0.30,
      distanceExponent: 1.8,
      thickness: 1.0,
      scale: 1.0,
      samples: 6,
    }),
    pdParams: Object.freeze({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 2.5,
      radiusExponent: 1,
      rings: 1,
      samples: 4,
    }),
    bloom: true,
    bloomStrength: 0.20,
    bloomStrengthNight: 0.32,
    bloomRadius: 0.36,
    bloomThreshold: 1.65,
    bloomThresholdNight: 1.08,
    csm: true,
    smaa: false,
    grade: true,
    clouds: true,
    dof: false,
  }),
});

/**
 * Custom Linear-HDR Photographic Filmic Grade Shader.
 * Runs immediately BEFORE OutputPass (which performs final AgX/ACES tone mapping & sRGB transfer)
 * so there is ZERO double-tonemapping.
 */
const CinematicGradeShader = {
  name: 'DesertCinematicGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1.0 },
    uSpeedFactor: { value: 0.0 },
    uMotionBlur: { value: 0.014 },
    uChromatic: { value: 0.0009 },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.014 },
    uTime: { value: 0.0 },
    uGradeMix: { value: 1.0 },
    uNightFactor: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uSpeedFactor;
    uniform float uMotionBlur;
    uniform float uChromatic;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uTime;
    uniform float uGradeMix;
    uniform float uNightFactor;

    varying vec2 vUv;

    float hash12( vec2 p ) {
      vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
      p3 += dot( p3, p3.yzx + 33.33 );
      return fract( ( p3.x + p3.y ) * p3.z );
    }

    void main() {
      vec2 centered = vUv - vec2( 0.5 );
      float distSq = dot( centered, centered );

      vec4 baseSample = texture2D( tDiffuse, vUv );
      vec3 col = baseSample.rgb;

      // 1. Dynamic Speed Radial Motion Blur (zero extra taps when parked/walking)
      float blurAmt = uSpeedFactor * uMotionBlur;
      if ( blurAmt > 0.0002 ) {
        float edgeMask = smoothstep( 0.03, 0.42, distSq );
        vec2 radialStep = centered * ( blurAmt * edgeMask );
        vec3 accum = col * 0.34;
        accum += texture2D( tDiffuse, clamp( vUv - radialStep * 0.33, 0.001, 0.999 ) ).rgb * 0.24;
        accum += texture2D( tDiffuse, clamp( vUv - radialStep * 0.66, 0.001, 0.999 ) ).rgb * 0.18;
        accum += texture2D( tDiffuse, clamp( vUv - radialStep * 1.00, 0.001, 0.999 ) ).rgb * 0.13;
        accum += texture2D( tDiffuse, clamp( vUv - radialStep * 1.35, 0.001, 0.999 ) ).rgb * 0.11;
        col = accum;
      }

      // 2. Subtle Edge-Only Chromatic Aberration
      float caStrength = ( uChromatic + uSpeedFactor * 0.00065 ) * smoothstep( 0.04, 0.48, distSq );
      if ( caStrength > 0.00005 ) {
        vec2 caOffset = centered * caStrength;
        float rSample = texture2D( tDiffuse, clamp( vUv + caOffset, 0.001, 0.999 ) ).r;
        float bSample = texture2D( tDiffuse, clamp( vUv - caOffset, 0.001, 0.999 ) ).b;
        col.r = mix( col.r, rSample, 0.65 );
        col.b = mix( col.b, bSample, 0.65 );
      }

      col = max( col, vec3( 0.0 ) );

      // 3. Auto-Exposure Eye Adaptation (linear HDR space)
      col *= uExposure;

      // 4. Photographic Filmic Color Grading (linear HDR, strictly before AgX OutputPass)
      if ( uGradeMix > 0.001 ) {
        float luma = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );

        // 4a. Anti-haze shadow toe + richer midtone-to-highlight filmic S-curve
        float toeMask = 1.0 - smoothstep( 0.0, 0.22, luma );
        float toe = mix( 1.0, 0.84, toeMask * ( 1.0 - 0.35 * uNightFactor ) );
        float softLuma = luma / ( 1.0 + luma );
        float lowGain = mix( 0.88, 0.93, uNightFactor );
        float highGain = mix( 1.15, 1.10, uNightFactor );
        float contrastGain = mix( lowGain, highGain, smoothstep( 0.05, 0.76, softLuma ) ) * toe;

        // 4b. Clean photographic split-tone: warm sunlit highlights, crisp cool slate-blue shadows
        vec3 hiTint = mix( vec3( 1.045, 1.010, 0.948 ), vec3( 1.005, 1.002, 0.998 ), uNightFactor );
        vec3 shTint = mix( vec3( 0.935, 0.972, 1.055 ), vec3( 0.925, 0.968, 1.062 ), uNightFactor );

        float hiWeight = smoothstep( 0.24, 1.25, luma );
        float shWeight = 1.0 - smoothstep( 0.0, 0.32, luma );

        vec3 graded = col * contrastGain;
        graded *= mix( vec3( 1.0 ), hiTint, hiWeight * 0.90 );
        graded *= mix( vec3( 1.0 ), shTint, shWeight * 0.75 );

        // 4c. Anti-cartoon photographic chroma control:
        // gently compress garish high-chroma tones (> 0.65) while keeping muted earthy tones crisp
        float maxC = max( graded.r, max( graded.g, graded.b ) );
        float minC = min( graded.r, min( graded.g, graded.b ) );
        float sat = ( maxC > 0.0001 ) ? clamp( ( maxC - minC ) / ( maxC + 0.0001 ), 0.0, 1.0 ) : 0.0;
        float gradedLuma = dot( graded, vec3( 0.2126, 0.7152, 0.0722 ) );
        float lowSatLift = 0.085 * ( 1.0 - smoothstep( 0.10, 0.58, sat ) ) * smoothstep( 0.015, 0.12, gradedLuma );
        float highSatExcess = smoothstep( 0.65, 1.0, sat );
        float chromaTame = mix( 0.22, 0.12, uNightFactor ) * highSatExcess;
        float satScale = 1.0 + lowSatLift - chromaTame;
        graded = mix( vec3( gradedLuma ), graded, satScale );

        col = mix( col, max( graded, vec3( 0.0 ) ), uGradeMix );
      }

      // 5. Refined Elliptical Cinema Lens Vignette (natural optical corner framing)
      vec2 vigCoord = centered * vec2( 1.06, 0.94 );
      float vigDistSq = dot( vigCoord, vigCoord );
      float vig = 1.0 - smoothstep( 0.18, 0.76, vigDistSq ) * uVignette;
      col *= vig;

      // 6. Zero-Banding TPDF Micro-Dither + Subtle Luminance-Weighted Filmic Grain
      if ( uGrain > 0.0001 ) {
        vec2 seed = gl_FragCoord.xy + vec2( fract( uTime * 1.37 ) * 517.3, fract( uTime * 0.73 ) * 389.1 );
        float tpdf = hash12( seed ) - hash12( seed + vec2( 37.1, 91.7 ) );
        float lumaNow = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
        float grainMask = smoothstep( 0.004, 0.08, lumaNow ) * ( 1.0 / ( 1.0 + lumaNow * 1.5 ) );
        float ditherAmp = 0.0018 + uGrain * ( 0.22 + 0.62 * grainMask );
        col += vec3( tpdf * ditherAmp );
        col = max( col, vec3( 0.0 ) );
      }

      gl_FragColor = vec4( col, baseSample.a );
    }
  `,
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function finiteOr(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function smoothstepJS(edge0, edge1, x) {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-6) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / denom, 0, 1);
  return t * t * (3 - 2 * t);
}

function dampAlpha(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

function detectDefaultQuality() {
  if (typeof window === 'undefined') return 'high';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  if (/iPhone|iPad|iPod|Android|Mobi/i.test(ua) || coarse || window.innerWidth < 820) {
    return 'mobile';
  }
  return 'ultra';
}

function normalizeQuality(q) {
  if (q === 'ultra' || q === 'high' || q === 'mobile') return q;
  return null;
}

function isCsmEligibleMaterial(mat) {
  if (!mat || typeof mat !== 'object') return false;
  if (
    mat.isShaderMaterial ||
    mat.isRawShaderMaterial ||
    mat.isMeshBasicMaterial ||
    mat.isPointsMaterial ||
    mat.isLineBasicMaterial ||
    mat.isLineDashedMaterial ||
    mat.isSpriteMaterial ||
    mat.isMeshDepthMaterial ||
    mat.isMeshNormalMaterial ||
    mat.isMeshMatcapMaterial ||
    mat.isShadowMaterial
  ) {
    return false;
  }
  return Boolean(
    mat.isMeshStandardMaterial ||
      mat.isMeshPhysicalMaterial ||
      mat.isMeshLambertMaterial ||
      mat.isMeshPhongMaterial
  );
}

function getDevicePixelRatio() {
  if (typeof window === 'undefined') return 1;
  const raw = Number(window.devicePixelRatio);
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

/**
 * Populate a Three.js SphericalHarmonics3 with an analytical Southwest sky/desert-ground
 * hemisphere radiance distribution (zero WebGL readback required — used at startup & as fallback).
 */
function populateHemisphereSH(THREE, sh, nightFactor) {
  if (!sh || !Array.isArray(sh.coefficients) || sh.coefficients.length < 9) return;
  const nf = clamp(finiteOr(nightFactor, 0), 0, 1);

  // Linear sky zenith, horizon, and warm desert ground bounce colors
  const zenithR = 0.24 * (1 - nf) + 0.035 * nf;
  const zenithG = 0.48 * (1 - nf) + 0.065 * nf;
  const zenithB = 0.88 * (1 - nf) + 0.16 * nf;

  const horizR = 0.72 * (1 - nf) + 0.14 * nf;
  const horizG = 0.64 * (1 - nf) + 0.12 * nf;
  const horizB = 0.56 * (1 - nf) + 0.20 * nf;

  const groundR = 0.34 * (1 - nf) + 0.045 * nf;
  const groundG = 0.25 * (1 - nf) + 0.040 * nf;
  const groundB = 0.18 * (1 - nf) + 0.055 * nf;

  for (let i = 0; i < 9; i++) {
    sh.coefficients[i].set(0, 0, 0);
  }

  const basis = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const dir = new THREE.Vector3();
  const sampleCount = 36;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const getBasisAt =
    THREE.SphericalHarmonics3 && typeof THREE.SphericalHarmonics3.getBasisAt === 'function'
      ? THREE.SphericalHarmonics3.getBasisAt
      : null;

  if (!getBasisAt) {
    // Minimal DC fallback if mock THREE omits SphericalHarmonics3.getBasisAt
    const avgR = (zenithR + horizR + groundR) * 0.55;
    const avgG = (zenithG + horizG + groundG) * 0.55;
    const avgB = (zenithB + horizB + groundB) * 0.55;
    sh.coefficients[0].set(avgR, avgG, avgB);
    return;
  }

  for (let s = 0; s < sampleCount; s++) {
    const y = 1 - ((s + 0.5) / sampleCount) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * s;
    dir.set(Math.cos(theta) * rad, y, Math.sin(theta) * rad).normalize();

    let r;
    let g;
    let b;
    if (y >= 0) {
      const t = Math.pow(y, 0.65);
      r = horizR + (zenithR - horizR) * t;
      g = horizG + (zenithG - horizG) * t;
      b = horizB + (zenithB - horizB) * t;
    } else {
      const t = Math.pow(-y, 0.55);
      r = horizR * 0.72 + (groundR - horizR * 0.72) * t;
      g = horizG * 0.72 + (groundG - horizG * 0.72) * t;
      b = horizB * 0.72 + (groundB - horizB * 0.72) * t;
    }

    getBasisAt(dir, basis);
    for (let j = 0; j < 9; j++) {
      sh.coefficients[j].x += basis[j] * r;
      sh.coefficients[j].y += basis[j] * g;
      sh.coefficients[j].z += basis[j] * b;
    }
  }

  const norm = (4 * Math.PI) / sampleCount;
  for (let j = 0; j < 9; j++) {
    sh.coefficients[j].multiplyScalar(norm);
  }
}

/**
 * Create the complete Three.js r170 AAA Post-Processing, CSM, SH LightProbe GI,
 * LTC RectAreaLight, and Adaptive Quality Rendering Pipeline.
 *
 * @param {object} THREE - Three.js r170 namespace
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 * @param {object} [options]
 */
export function createAAAPipeline(THREE, renderer, scene, camera, options = {}) {
  if (!THREE || !renderer || !scene || !camera) {
    throw new Error('createAAAPipeline requires (THREE, renderer, scene, camera)');
  }

  // 1. Initialize LTC RectAreaLight uniforms once safely
  if (!_rectAreaInitialized) {
    try {
      if (RectAreaLightUniformsLib && typeof RectAreaLightUniformsLib.init === 'function') {
        RectAreaLightUniformsLib.init();
        _rectAreaInitialized = true;
      }
    } catch (err) {
      console.warn('[aaa-pipeline] RectAreaLightUniformsLib.init skipped:', err?.message || err);
    }
  }

  // 2. Configure renderer tone mapping, sRGB output & accurate full-frame telemetry
  const baseExposure = clamp(finiteOr(options.baseExposure, 1.0), 0.5, 2.0);
  const hasRendererInfo = Boolean(renderer.info && typeof renderer.info === 'object');
  const canResetRendererInfo = Boolean(hasRendererInfo && typeof renderer.info.reset === 'function');
  const prevInfoAutoReset = hasRendererInfo ? renderer.info.autoReset : undefined;
  if (canResetRendererInfo) {
    try {
      renderer.info.autoReset = false;
    } catch {
      // Ignore read-only mock renderer.info
    }
  }
  const hasSceneEnvIntensity = 'environmentIntensity' in scene;
  const prevSceneEnvIntensity = hasSceneEnvIntensity ? scene.environmentIntensity : undefined;
  let currentEnvIntensity = 0.50;
  if (hasSceneEnvIntensity) {
    try {
      scene.environmentIntensity = currentEnvIntensity;
    } catch {
      // Ignore
    }
  }

  try {
    renderer.toneMapping =
      THREE.AgXToneMapping !== undefined ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = baseExposure;
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = true;
      if (THREE.PCFSoftShadowMap !== undefined) {
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
    }
  } catch (err) {
    console.warn('[aaa-pipeline] Renderer color/shadow configuration warning:', err?.message || err);
  }

  // Reusable scratch objects (ZERO per-frame heap allocations!)
  const _tmpSize = new THREE.Vector2(1280, 720);
  const _sunDir = new THREE.Vector3(0.45, 0.72, 0.52).normalize();
  const _tmpSunDir = new THREE.Vector3();
  const _csmLightDir = new THREE.Vector3(-0.45, -0.72, -0.52).normalize();
  const _sunColor = new THREE.Color(0xfff1d6);
  const _tmpColor = new THREE.Color();

  function getFallbackViewportWidth(currentW) {
    const domW = renderer.domElement ? Number(renderer.domElement.clientWidth) : 0;
    if (Number.isFinite(domW) && domW > 0) return Math.round(domW);
    const winW = typeof window !== 'undefined' ? Number(window.innerWidth) : 0;
    if (Number.isFinite(winW) && winW > 0) return Math.round(winW);
    if (Number.isFinite(currentW) && currentW > 0) return Math.round(currentW);
    return 1280;
  }

  function getFallbackViewportHeight(currentH) {
    const domH = renderer.domElement ? Number(renderer.domElement.clientHeight) : 0;
    if (Number.isFinite(domH) && domH > 0) return Math.round(domH);
    const winH = typeof window !== 'undefined' ? Number(window.innerHeight) : 0;
    if (Number.isFinite(winH) && winH > 0) return Math.round(winH);
    if (Number.isFinite(currentH) && currentH > 0) return Math.round(currentH);
    return 720;
  }

  function readInitialViewport() {
    let w = 0;
    let h = 0;
    const optW = finiteOr(options.width, 0);
    const optH = finiteOr(options.height, 0);
    if (optW > 0) w = Math.round(optW);
    if (optH > 0) h = Math.round(optH);

    // Prefer live canvas CSS layout dimensions over uninitialized HTML 300x150 defaults
    const domW = renderer.domElement ? Number(renderer.domElement.clientWidth) : 0;
    const domH = renderer.domElement ? Number(renderer.domElement.clientHeight) : 0;
    if (w <= 0 && Number.isFinite(domW) && domW > 0) w = Math.round(domW);
    if (h <= 0 && Number.isFinite(domH) && domH > 0) h = Math.round(domH);

    let rendererW = 0;
    let rendererH = 0;
    try {
      if (typeof renderer.getSize === 'function') {
        renderer.getSize(_tmpSize);
        if (Number.isFinite(_tmpSize.x) && _tmpSize.x > 0) rendererW = Math.round(_tmpSize.x);
        if (Number.isFinite(_tmpSize.y) && _tmpSize.y > 0) rendererH = Math.round(_tmpSize.y);
      }
    } catch {
      // Keep defaults
    }

    const winW = typeof window !== 'undefined' ? Number(window.innerWidth) : 0;
    const winH = typeof window !== 'undefined' ? Number(window.innerHeight) : 0;
    const isHtmlCanvasDefault = rendererW === 300 && rendererH === 150;

    if (w <= 0) {
      if (rendererW > 0 && !(isHtmlCanvasDefault && Number.isFinite(winW) && winW > 0)) {
        w = rendererW;
      } else if (Number.isFinite(winW) && winW > 0) {
        w = Math.round(winW);
      } else if (rendererW > 0) {
        w = rendererW;
      } else {
        w = 1280;
      }
    }
    if (h <= 0) {
      if (rendererH > 0 && !(isHtmlCanvasDefault && Number.isFinite(winH) && winH > 0)) {
        h = rendererH;
      } else if (Number.isFinite(winH) && winH > 0) {
        h = Math.round(winH);
      } else if (rendererH > 0) {
        h = rendererH;
      } else {
        h = 720;
      }
    }

    return {
      w: Math.max(32, w),
      h: Math.max(32, h),
    };
  }

  const initViewport = readInitialViewport();
  let viewportWidth = initViewport.w;
  let viewportHeight = initViewport.h;

  const initialQuality =
    normalizeQuality(options.quality) || (options.isMobile ? 'mobile' : detectDefaultQuality());
  let currentQuality = initialQuality;
  const initPreset = QUALITY_PRESETS[currentQuality];

  // Track explicit user overrides so auto day/night bloom respects manual setOptions()
  let userOverrideBloomStrength =
    options.bloomStrength !== undefined && Number.isFinite(Number(options.bloomStrength));
  let userOverrideBloomThreshold =
    options.bloomThreshold !== undefined && Number.isFinite(Number(options.bloomThreshold));

  // Runtime mutable options state
  const optsState = {
    gtao: typeof options.gtao === 'boolean' ? options.gtao : initPreset.gtao,
    bloom: typeof options.bloom === 'boolean' ? options.bloom : initPreset.bloom,
    csm: typeof options.csm === 'boolean' ? options.csm : initPreset.csm,
    dof: typeof options.dof === 'boolean' ? options.dof : initPreset.dof,
    clouds: typeof options.clouds === 'boolean' ? options.clouds : initPreset.clouds,
    grade: typeof options.grade === 'boolean' ? options.grade : initPreset.grade,
    smaa: typeof options.smaa === 'boolean' ? options.smaa : initPreset.smaa,
    bloomStrength: clamp(finiteOr(options.bloomStrength, initPreset.bloomStrength), 0, 2.5),
    bloomRadius: clamp(finiteOr(options.bloomRadius, initPreset.bloomRadius), 0, 1.5),
    bloomThreshold: clamp(finiteOr(options.bloomThreshold, initPreset.bloomThreshold), 0, 5.0),
    dofFocus: clamp(finiteOr(options.dofFocus, 6.5), 0.25, 500),
    dofAperture: clamp(finiteOr(options.dofAperture, 0.00022), 0.00001, 0.02),
    dofMaxBlur: clamp(finiteOr(options.dofMaxBlur, 0.006), 0, 0.05),
    exposureBias: clamp(finiteOr(options.exposureBias, 1.0), 0.4, 2.2),
    vignette: clamp(finiteOr(options.vignette, 0.28), 0, 0.8),
    grain: clamp(finiteOr(options.grain, 0.014), 0, 0.08),
    motionBlur: clamp(finiteOr(options.motionBlur, 0.014), 0, 0.05),
  };

  // Dynamic Quality Governor state (45-60 FPS lock — scalar fields only, zero per-frame GC)
  const GOVERNOR_PIXEL_STEPS = Object.freeze([1.0, 0.85, 0.75]);
  let governorWarmupSec = 2.5;
  let governorGtaoSuspended = false;
  let governorGtaoReenableCount = 0;
  let governorPixelStepIndex = 0;
  let governorPixelScale = GOVERNOR_PIXEL_STEPS[0];
  let governorLowGtaoSec = 0.0;
  let governorLowScaleSec = 0.0;
  let governorHighScaleSec = 0.0;
  let governorHighGtaoSec = 0.0;

  function computeEffectivePixelRatio(preset) {
    const baseRatio = Math.min(getDevicePixelRatio(), preset.pixelRatioCap);
    return Math.max(0.5, Math.round(baseRatio * governorPixelScale * 1000) / 1000);
  }

  let activeCamera = camera;
  let currentPixelRatio = computeEffectivePixelRatio(initPreset);
  let sunIntensity = 2.05;
  let derivedNightFactor = 0.0;
  let currentExposure = 0.95;
  let currentBloomStrength = optsState.bloomStrength;
  let currentBloomThreshold = optsState.bloomThreshold;
  let currentSpeedFactor = 0.0;
  let currentDofFocus = optsState.dofFocus;
  let elapsedTime = 0.0;
  let gtaoViewMode = 'normal'; // 'normal' | 'cab' | 'engine'

  let disposed = false;
  let contextLost = false;
  let useFallbackRenderer = false;
  let warnedFallback = false;
  let warnedCsm = false;
  let warnedGtao = false;
  let gtaoFailed = false;
  let consecutiveRenderErrors = 0;
  let circuitTripped = false;
  let circuitCooldownSec = 0.0;
  let warnedCircuitBreaker = false;

  // Camera frustum tracking for CSM auto-updates (debounced to avoid per-frame thrash)
  let lastCamFov = finiteOr(activeCamera.fov, 60);
  let lastCamAspect = finiteOr(activeCamera.aspect, viewportWidth / viewportHeight);
  let lastCamNear = finiteOr(activeCamera.near, 0.1);
  let lastCamFar = finiteOr(activeCamera.far, 2000);

  // ============================================================================
  // 3. SPHERICAL HARMONICS LIGHTPROBE GI + PMREM SKY IBL
  // ============================================================================
  const lightProbeIntensity = clamp(finiteOr(options.lightProbeIntensity, 0.30), 0, 2.0);
  const indoorLightProbeIntensity = Math.min(lightProbeIntensity, 0.17);
  let currentLightProbeIntensity = lightProbeIntensity;
  let lightProbe = null;
  let pmremGenerator = null;
  let currentPmremRT = null;
  let cubeRT = null;
  let cubeCamera = null;
  let iblProbeJobId = 0;
  let iblHalfFloatFailed = false;

  try {
    if (typeof THREE.LightProbe === 'function') {
      lightProbe = new THREE.LightProbe();
      lightProbe.intensity = lightProbeIntensity;
      lightProbe.name = 'AAA_SkyLightProbe';
      populateHemisphereSH(THREE, lightProbe.sh, 0);
      scene.add(lightProbe);
    }
  } catch (err) {
    console.warn('[aaa-pipeline] LightProbe init skipped:', err?.message || err);
    lightProbe = null;
  }

  function disposeIblResources() {
    if (currentPmremRT) {
      try {
        if (scene.environment === currentPmremRT.texture) {
          scene.environment = null;
        }
        currentPmremRT.dispose();
      } catch {
        // Ignore
      }
      currentPmremRT = null;
    }
    if (pmremGenerator) {
      try {
        pmremGenerator.dispose();
      } catch {
        // Ignore
      }
      pmremGenerator = null;
    }
    if (cubeRT) {
      try {
        cubeRT.dispose();
      } catch {
        // Ignore
      }
      cubeRT = null;
    }
    cubeCamera = null;
  }

  function ensureIBLResources() {
    if (disposed || contextLost) return false;
    if (!pmremGenerator && typeof THREE.PMREMGenerator === 'function') {
      try {
        pmremGenerator = new THREE.PMREMGenerator(renderer);
        if (typeof pmremGenerator.compileCubemapShader === 'function') {
          pmremGenerator.compileCubemapShader();
        }
      } catch (err) {
        console.warn('[aaa-pipeline] PMREMGenerator init failed:', err?.message || err);
        pmremGenerator = null;
      }
    }

    if (!cubeRT && typeof THREE.WebGLCubeRenderTarget === 'function' && typeof THREE.CubeCamera === 'function') {
      try {
        const texType =
          !iblHalfFloatFailed && THREE.HalfFloatType !== undefined
            ? THREE.HalfFloatType
            : THREE.UnsignedByteType;
        cubeRT = new THREE.WebGLCubeRenderTarget(64, {
          type: texType,
          generateMipmaps: false,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
        });
        if (cubeRT.texture && THREE.LinearSRGBColorSpace !== undefined) {
          cubeRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
        }
        cubeCamera = new THREE.CubeCamera(0.1, 100000, cubeRT);
      } catch (err) {
        console.warn('[aaa-pipeline] CubeCamera/CubeRT init failed:', err?.message || err);
        cubeRT = null;
        cubeCamera = null;
      }
    }
    return Boolean(pmremGenerator || cubeCamera);
  }

  function applySHCoefficientsSafe(sourceSH) {
    if (!lightProbe || !lightProbe.sh || !sourceSH || !Array.isArray(sourceSH.coefficients)) {
      return false;
    }
    const src = sourceSH.coefficients;
    const dst = lightProbe.sh.coefficients;
    if (src.length < 9 || dst.length < 9) return false;

    for (let i = 0; i < 9; i++) {
      const c = src[i];
      if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z)) {
        return false;
      }
    }

    // Soft-clamp extreme HDR sun-disc spikes so SH diffuse GI stays warm & balanced
    const maxMag = 8.0;
    for (let i = 0; i < 9; i++) {
      const c = src[i];
      dst[i].set(
        clamp(c.x, -maxMag, maxMag),
        clamp(c.y, -maxMag, maxMag),
        clamp(c.z, -maxMag, maxMag)
      );
    }
    return true;
  }

  function updateIBL(skyScene) {
    if (disposed || contextLost || !skyScene) return Promise.resolve(false);

    // Check WebGL context validity before offscreen bakes
    try {
      const gl = typeof renderer.getContext === 'function' ? renderer.getContext() : null;
      if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
        return Promise.resolve(false);
      }
    } catch {
      return Promise.resolve(false);
    }

    ensureIBLResources();

    const prevTarget = typeof renderer.getRenderTarget === 'function' ? renderer.getRenderTarget() : null;

    // 1. PMREM Environment Specular Reflection Map
    if (pmremGenerator) {
      try {
        const nextPmremRT = pmremGenerator.fromScene(skyScene, 0.02, 0.1, 100000);
        if (nextPmremRT && nextPmremRT.texture) {
          const oldRT = currentPmremRT;
          currentPmremRT = nextPmremRT;
          scene.environment = nextPmremRT.texture;
          if (oldRT && oldRT !== nextPmremRT && typeof oldRT.dispose === 'function') {
            oldRT.dispose();
          }
        }
      } catch (err) {
        console.warn('[aaa-pipeline] PMREM fromScene failed:', err?.message || err);
      }
    }

    // 2. Real Spherical Harmonics LightProbe via CubeCamera + async LightProbeGenerator
    if (
      lightProbe &&
      cubeCamera &&
      cubeRT &&
      LightProbeGenerator &&
      typeof LightProbeGenerator.fromCubeRenderTarget === 'function'
    ) {
      const jobId = ++iblProbeJobId;
      try {
        cubeCamera.position.set(0, 0, 0);
        cubeCamera.update(renderer, skyScene);
        if (typeof renderer.setRenderTarget === 'function') {
          renderer.setRenderTarget(prevTarget);
        }

        const probePromise = LightProbeGenerator.fromCubeRenderTarget(renderer, cubeRT);
        if (probePromise && typeof probePromise.then === 'function') {
          return probePromise
            .then((generatedProbe) => {
              if (disposed || contextLost || jobId !== iblProbeJobId) return false;
              if (generatedProbe && applySHCoefficientsSafe(generatedProbe.sh)) {
                return true;
              }
              populateHemisphereSH(THREE, lightProbe.sh, derivedNightFactor);
              return false;
            })
            .catch(() => {
              if (disposed) return false;
              // Retry once with UnsignedByteType on next IBL update if HalfFloat readback unsupported
              if (!iblHalfFloatFailed && cubeRT) {
                iblHalfFloatFailed = true;
                try {
                  cubeRT.dispose();
                } catch {
                  // Ignore disposal error
                }
                cubeRT = null;
                cubeCamera = null;
              }
              if (lightProbe) {
                populateHemisphereSH(THREE, lightProbe.sh, derivedNightFactor);
              }
              return false;
            });
        } else if (probePromise && probePromise.sh) {
          applySHCoefficientsSafe(probePromise.sh);
          return Promise.resolve(true);
        }
      } catch {
        if (typeof renderer.setRenderTarget === 'function') {
          try {
            renderer.setRenderTarget(prevTarget);
          } catch {
            // Ignore
          }
        }
        if (lightProbe) {
          populateHemisphereSH(THREE, lightProbe.sh, derivedNightFactor);
        }
        return Promise.resolve(false);
      }
    } else if (lightProbe) {
      populateHemisphereSH(THREE, lightProbe.sh, derivedNightFactor);
    }

    if (typeof renderer.setRenderTarget === 'function') {
      try {
        renderer.setRenderTarget(prevTarget);
      } catch {
        // Ignore
      }
    }
    return Promise.resolve(true);
  }

  // ============================================================================
  // 4. CASCADED SHADOW MAPS (CSM) & HEMISPHERE AMBIENT CALIBRATION
  // ============================================================================
  let csm = null;
  let csmFailed = false;
  let csmInstanceId = 0;
  let lastSceneChildCount = -1;
  const injectedMaterials = new Set();
  const suppressedDirLights = new Map();
  const trackedHemiLights = new Map();

  function registerHemisphereLight(obj) {
    if (!obj || !obj.isHemisphereLight) return;
    if (!trackedHemiLights.has(obj)) {
      const orig = finiteOr(obj.intensity, 0.5);
      trackedHemiLights.set(obj, { origIntensity: orig, lastApplied: orig });
    }
  }

  function calibrateHemisphereLights(isIndoors, nightFactor) {
    if (trackedHemiLights.size === 0) return;
    const outdoorCap = 0.44 * (1 - nightFactor) + 0.36 * nightFactor;
    trackedHemiLights.forEach((entry, light) => {
      if (!light) return;
      const cur = finiteOr(light.intensity, entry.origIntensity);
      if (Math.abs(cur - entry.lastApplied) > 1e-4) {
        entry.origIntensity = cur;
      }
      const targetCap = isIndoors ? 0.26 : outdoorCap;
      const desired = Math.min(entry.origIntensity, targetCap);
      if (Math.abs(cur - desired) > 1e-4) {
        light.intensity = desired;
      }
      entry.lastApplied = desired;
    });
  }

  function restoreHemisphereLights() {
    trackedHemiLights.forEach((entry, light) => {
      if (light) {
        light.intensity = entry.origIntensity;
      }
    });
    trackedHemiLights.clear();
  }

  function suppressExternalDirectionalLights(root) {
    if (!root || typeof root.traverse !== 'function') return;
    root.traverse(traverseSuppressLights);
  }

  function traverseSuppressLights(obj) {
    if (!obj) return;
    if (obj.isHemisphereLight) {
      registerHemisphereLight(obj);
      return;
    }
    if (!obj.isDirectionalLight) return;
    if (obj.userData && (obj.userData.__aaaCsmLight || obj.userData.__keepWithCsm)) return;
    if (!suppressedDirLights.has(obj)) {
      suppressedDirLights.set(obj, {
        visible: obj.visible,
        castShadow: obj.castShadow,
      });
    }
    obj.visible = false;
    obj.castShadow = false;
  }

  function restoreExternalDirectionalLights() {
    suppressedDirLights.forEach((saved, light) => {
      if (light) {
        light.visible = saved.visible;
        light.castShadow = saved.castShadow;
      }
    });
    suppressedDirLights.clear();
  }

  function applyCsmLightSettings() {
    if (!csm || !Array.isArray(csm.lights)) return;
    const enabled = Boolean(optsState.csm);
    const effectiveIntensity =
      _sunDir.y < -0.02 ? Math.min(sunIntensity, 0.65) : Math.min(sunIntensity, 2.35);

    for (let i = 0; i < csm.lights.length; i++) {
      const light = csm.lights[i];
      if (!light) continue;
      if (!light.userData) light.userData = {};
      light.userData.__aaaCsmLight = true;

      light.color.copy(_sunColor);
      light.intensity = effectiveIntensity;

      if (light.shadow) {
        light.shadow.bias = -0.0004;
        light.shadow.normalBias = 0.03;
      }

      if (enabled) {
        light.visible = true;
        light.castShadow = true;
      } else {
        // When CSM shadows are toggled OFF, keep cascade 0 as a single non-shadow sun light
        // so scene lighting stays exact 1x brightness with zero CSM shadow pass overhead.
        light.visible = i === 0;
        light.castShadow = false;
      }
    }
  }

  function injectMaterialForCsm(mat) {
    if (!csm || !isCsmEligibleMaterial(mat)) return;
    if (!mat.userData) mat.userData = {};
    if (mat.userData.__csmInjected === true && mat.userData.__csmId === csmInstanceId) {
      return;
    }

    // Preserve any existing custom own onBeforeCompile (e.g. foliage wind-sway vertex shader)
    const hasOwnOBC =
      Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile') &&
      typeof mat.onBeforeCompile === 'function';
    if (hasOwnOBC && !mat.userData.__csmPrevOnBeforeCompile) {
      mat.userData.__csmPrevOnBeforeCompile = mat.onBeforeCompile;
    }

    const prevOBC = mat.userData.__csmPrevOnBeforeCompile || null;

    csm.setupMaterial(mat);

    if (prevOBC && typeof mat.onBeforeCompile === 'function') {
      const csmOBC = mat.onBeforeCompile;
      mat.onBeforeCompile = function chainedCsmOnBeforeCompile(shader, rendererArg) {
        prevOBC.call(this, shader, rendererArg);
        csmOBC.call(this, shader, rendererArg);
      };
    }

    mat.userData.__csmInjected = true;
    mat.userData.__csmId = csmInstanceId;
    mat.needsUpdate = true;
    injectedMaterials.add(mat);
  }

  // Reusable traversal callback (ZERO per-call closure allocations)
  function traverseSyncCsm(obj) {
    if (!obj) return;
    if (obj.isHemisphereLight) {
      registerHemisphereLight(obj);
      return;
    }
    if (!csm) return;
    if (obj.isDirectionalLight) {
      traverseSuppressLights(obj);
      return;
    }
    const mat = obj.material;
    if (!mat) return;
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i++) {
        injectMaterialForCsm(mat[i]);
      }
    } else {
      injectMaterialForCsm(mat);
    }
  }

  function syncMaterials(root = scene) {
    if (disposed || !root || typeof root.traverse !== 'function') return;
    try {
      root.traverse(traverseSyncCsm);
      if (root === scene && Array.isArray(scene.children)) {
        lastSceneChildCount = scene.children.length;
      }
    } catch (err) {
      if (!warnedCsm) {
        warnedCsm = true;
        console.warn('[aaa-pipeline] syncMaterials warning:', err?.message || err);
      }
    }
  }

  function destroyCsm() {
    if (!csm) return;
    try {
      if (Array.isArray(csm.lights)) {
        for (let i = 0; i < csm.lights.length; i++) {
          const light = csm.lights[i];
          if (light && light.shadow && light.shadow.map) {
            light.shadow.map.dispose();
            light.shadow.map = null;
          }
        }
      }
      csm.remove();
      csm.dispose();
    } catch (err) {
      console.warn('[aaa-pipeline] CSM teardown warning:', err?.message || err);
    }

    // Cleanly restore any pre-existing custom onBeforeCompile & clear injection flags
    injectedMaterials.forEach((mat) => {
      if (!mat) return;
      if (mat.userData) {
        if (mat.userData.__csmPrevOnBeforeCompile) {
          mat.onBeforeCompile = mat.userData.__csmPrevOnBeforeCompile;
          delete mat.userData.__csmPrevOnBeforeCompile;
        }
        delete mat.userData.__csmInjected;
        delete mat.userData.__csmId;
      }
      mat.needsUpdate = true;
    });
    injectedMaterials.clear();
    csm = null;
  }

  function buildCsm(preset) {
    if (csmFailed || disposed) return;
    const cascades = preset.cascades;
    const shadowMapSize = preset.shadowMapSize;
    const maxFar = clamp(finiteOr(options.csmMaxFar, preset.maxFar), 40, 1200);

    // Fast path: if cascade count matches, resize shadow maps in-place with zero shader recompiles
    if (csm && csm.cascades === cascades) {
      csm.maxFar = maxFar;
      csm.lightNear = 0.5;
      csm.lightFar = 420;
      csm.lightMargin = 80;
      csm.shadowBias = -0.0004;
      for (let i = 0; i < csm.lights.length; i++) {
        const light = csm.lights[i];
        if (light && light.shadow && light.shadow.camera) {
          light.shadow.camera.near = 0.5;
          light.shadow.camera.far = 420;
        }
      }
      if (csm.shadowMapSize !== shadowMapSize) {
        csm.shadowMapSize = shadowMapSize;
        for (let i = 0; i < csm.lights.length; i++) {
          const light = csm.lights[i];
          if (light && light.shadow) {
            light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
            if (light.shadow.map) {
              light.shadow.map.dispose();
              light.shadow.map = null;
            }
          }
        }
      }
      csm.fade = true;
      csm.camera = activeCamera;
      csm.lightDirection.copy(_csmLightDir);
      applyCsmLightSettings();
      csm.updateFrustums();
      return;
    }

    destroyCsm();

    try {
      suppressExternalDirectionalLights(scene);
      csmInstanceId = _csmUidCounter++;
      csm = new CSM({
        maxFar,
        cascades,
        mode: 'practical',
        parent: scene,
        shadowMapSize,
        lightDirection: _csmLightDir.clone(),
        camera: activeCamera,
        lightIntensity: sunIntensity,
        lightNear: 0.5,
        lightFar: 420,
        lightMargin: 80,
        shadowBias: -0.0004,
      });
      csm.fade = true;
      applyCsmLightSettings();
      // Re-run updateFrustums() after setting fade = true so shadow bounds expand for fade margins
      csm.updateFrustums();
      syncMaterials(scene);
    } catch (err) {
      csmFailed = true;
      csm = null;
      restoreExternalDirectionalLights();
      syncMaterials(scene);
      if (!warnedCsm) {
        warnedCsm = true;
        console.warn('[aaa-pipeline] CSM initialization failed, using scene lights:', err?.message || err);
      }
    }
  }

  buildCsm(initPreset);

  // ============================================================================
  // 5. HDR EFFECT COMPOSER & POST-PROCESSING PASSES
  // ============================================================================
  let composer = null;
  let renderPass = null;
  let gtaoPass = null;
  let bloomPass = null;
  let bokehPass = null;
  let gradePass = null;
  let outputPass = null;
  let smaaPass = null;

  function syncRendererBackingSize() {
    try {
      if (typeof renderer.setPixelRatio === 'function') {
        renderer.setPixelRatio(currentPixelRatio);
      }
    } catch {
      // Ignore mock renderer without setPixelRatio
    }
    try {
      if (typeof renderer.setSize === 'function') {
        renderer.setSize(viewportWidth, viewportHeight, false);
      }
    } catch {
      // Ignore mock renderer without setSize
    }
  }

  function syncGtaoResolution() {
    if (!gtaoPass) return;
    const preset = QUALITY_PRESETS[currentQuality];
    const physW = Math.max(32, Math.round(viewportWidth * currentPixelRatio));
    const physH = Math.max(32, Math.round(viewportHeight * currentPixelRatio));
    const scale = preset && preset.gtaoHalfRes ? 0.5 : 1.0;
    const aoW = Math.max(32, Math.floor(physW * scale));
    const aoH = Math.max(32, Math.floor(physH * scale));
    try {
      if (typeof gtaoPass.setSize === 'function') {
        gtaoPass.setSize(aoW, aoH);
      }
    } catch {
      // Ignore
    }
  }

  function resetRenderInfo() {
    if (!canResetRendererInfo) return;
    try {
      renderer.info.reset();
    } catch {
      // Ignore
    }
  }

  function applyPresetToPasses(preset) {
    gtaoViewMode = 'normal';
    if (gtaoPass) {
      try {
        gtaoPass.blendIntensity = preset.gtaoBlend;
        gtaoPass.updateGtaoMaterial(preset.gtaoParams);
        gtaoPass.updatePdMaterial(preset.pdParams);
        gtaoPass.enabled = Boolean(optsState.gtao) && !governorGtaoSuspended && gtaoViewMode !== 'cab';
      } catch (err) {
        gtaoPass.enabled = false;
        if (!warnedGtao) {
          warnedGtao = true;
          console.warn('[aaa-pipeline] GTAO parameter update failed, disabling GTAO:', err?.message || err);
        }
      }
    }

    if (bloomPass) {
      bloomPass.strength = currentBloomStrength;
      bloomPass.radius = optsState.bloomRadius;
      bloomPass.threshold = currentBloomThreshold;
      bloomPass.enabled = Boolean(optsState.bloom);
    }

    if (bokehPass) {
      bokehPass.enabled = Boolean(optsState.dof);
      if (bokehPass.uniforms) {
        bokehPass.uniforms.focus.value = optsState.dofFocus;
        bokehPass.uniforms.aperture.value = optsState.dofAperture;
        bokehPass.uniforms.maxblur.value = optsState.dofMaxBlur;
      }
    }

    if (gradePass) {
      gradePass.enabled = Boolean(optsState.grade);
      if (gradePass.uniforms) {
        gradePass.uniforms.uVignette.value = optsState.vignette;
        gradePass.uniforms.uGrain.value = optsState.grain;
        gradePass.uniforms.uMotionBlur.value = optsState.motionBlur;
      }
    }

    if (smaaPass) {
      smaaPass.enabled = Boolean(optsState.smaa);
    }
  }

  function ensureGtaoPass() {
    if (gtaoPass) return true;
    if (disposed || contextLost || gtaoFailed || !composer || useFallbackRenderer) return false;
    try {
      const preset = QUALITY_PRESETS[currentQuality];
      const physW = Math.max(32, Math.round(viewportWidth * currentPixelRatio));
      const physH = Math.max(32, Math.round(viewportHeight * currentPixelRatio));
      const aoScale = preset.gtaoHalfRes ? 0.5 : 1.0;
      const aoW = Math.max(32, Math.floor(physW * aoScale));
      const aoH = Math.max(32, Math.floor(physH * aoScale));

      const nextGtao = new GTAOPass(scene, activeCamera, aoW, aoH);
      nextGtao.output = GTAOPass.OUTPUT.Default;
      nextGtao.blendIntensity = preset.gtaoBlend;
      nextGtao.updateGtaoMaterial(preset.gtaoParams);
      nextGtao.updatePdMaterial(preset.pdParams);
      if (nextGtao.gtaoMaterial && nextGtao.gtaoMaterial.defines) {
        const isPersp = activeCamera && activeCamera.isPerspectiveCamera ? 1 : 0;
        if (nextGtao.gtaoMaterial.defines.PERSPECTIVE_CAMERA !== isPersp) {
          nextGtao.gtaoMaterial.defines.PERSPECTIVE_CAMERA = isPersp;
          nextGtao.gtaoMaterial.needsUpdate = true;
        }
      }
      gtaoViewMode = 'normal';
      nextGtao.enabled = Boolean(optsState.gtao) && !governorGtaoSuspended;

      const insertIdx =
        Array.isArray(composer.passes) && renderPass
          ? Math.max(1, composer.passes.indexOf(renderPass) + 1)
          : 1;
      if (typeof composer.insertPass === 'function') {
        composer.insertPass(nextGtao, insertIdx);
      } else if (Array.isArray(composer.passes)) {
        composer.passes.splice(insertIdx, 0, nextGtao);
      } else {
        composer.addPass(nextGtao);
      }

      gtaoPass = nextGtao;
      // Restore half-res GTAO targets immediately (EffectComposer.insertPass sets full res)
      syncGtaoResolution();
      return true;
    } catch (err) {
      gtaoPass = null;
      gtaoFailed = true;
      if (!warnedGtao) {
        warnedGtao = true;
        console.warn('[aaa-pipeline] GTAOPass unavailable, skipping AO:', err?.message || err);
      }
      return false;
    }
  }

  function disposeComposerResources() {
    const passesToDispose = [renderPass, gtaoPass, bloomPass, bokehPass, gradePass, outputPass, smaaPass];
    for (let i = 0; i < passesToDispose.length; i++) {
      const p = passesToDispose[i];
      if (!p) continue;
      try {
        if (typeof p.dispose === 'function') {
          p.dispose();
        }
        // Clean up GTAOPass materials omitted by r170 GTAOPass.dispose()
        if (p === gtaoPass) {
          if (p.gtaoMaterial && typeof p.gtaoMaterial.dispose === 'function') p.gtaoMaterial.dispose();
          if (p.blendMaterial && typeof p.blendMaterial.dispose === 'function') p.blendMaterial.dispose();
        }
      } catch {
        // Ignore individual pass disposal errors
      }
    }
    renderPass = null;
    gtaoPass = null;
    bloomPass = null;
    bokehPass = null;
    gradePass = null;
    outputPass = null;
    smaaPass = null;

    if (composer) {
      try {
        composer.dispose();
      } catch {
        // Ignore
      }
      composer = null;
    }
  }

  function initComposer() {
    // Always sync backing WebGL canvas size FIRST so it NEVER stays stuck at HTML 300x150 default
    syncRendererBackingSize();

    try {
      const preset = QUALITY_PRESETS[currentQuality];
      const physW = Math.max(32, Math.round(viewportWidth * currentPixelRatio));
      const physH = Math.max(32, Math.round(viewportHeight * currentPixelRatio));

      const rtType =
        THREE.HalfFloatType !== undefined ? THREE.HalfFloatType : THREE.UnsignedByteType;
      let composerRT = null;
      try {
        composerRT = new THREE.WebGLRenderTarget(viewportWidth, viewportHeight, {
          type: rtType,
          samples: 0,
        });
      } catch {
        composerRT = new THREE.WebGLRenderTarget(viewportWidth, viewportHeight, {
          type: THREE.UnsignedByteType,
          samples: 0,
        });
      }

      composer = new EffectComposer(renderer, composerRT);
      composer.setPixelRatio(currentPixelRatio);
      composer.setSize(viewportWidth, viewportHeight);

      // Pass 1: Base HDR Scene Render
      renderPass = new RenderPass(scene, activeCamera);
      composer.addPass(renderPass);

      // Pass 2: Lazy Ground-Truth Ambient Occlusion — skip instantiation when disabled (saves VRAM & depth/normal RTs)
      if (optsState.gtao && !gtaoFailed) {
        try {
          const aoScale = preset.gtaoHalfRes ? 0.5 : 1.0;
          const aoW = Math.max(32, Math.floor(physW * aoScale));
          const aoH = Math.max(32, Math.floor(physH * aoScale));
          gtaoPass = new GTAOPass(scene, activeCamera, aoW, aoH);
          gtaoPass.output = GTAOPass.OUTPUT.Default;
          gtaoPass.blendIntensity = preset.gtaoBlend;
          gtaoPass.updateGtaoMaterial(preset.gtaoParams);
          gtaoPass.updatePdMaterial(preset.pdParams);
          gtaoPass.enabled = Boolean(optsState.gtao) && !governorGtaoSuspended && gtaoViewMode !== 'cab';
          composer.addPass(gtaoPass);
        } catch (err) {
          gtaoPass = null;
          gtaoFailed = true;
          console.warn('[aaa-pipeline] GTAOPass unavailable, skipping AO:', err?.message || err);
        }
      }

      // Pass 3: Crisp HDR Unreal Bloom
      try {
        bloomPass = new UnrealBloomPass(
          new THREE.Vector2(viewportWidth, viewportHeight),
          optsState.bloomStrength,
          optsState.bloomRadius,
          optsState.bloomThreshold
        );
        bloomPass.enabled = Boolean(optsState.bloom);
        composer.addPass(bloomPass);
      } catch (err) {
        bloomPass = null;
        console.warn('[aaa-pipeline] UnrealBloomPass unavailable, skipping bloom:', err?.message || err);
      }

      // Pass 4: Optional Bokeh Depth of Field (disabled by default)
      try {
        bokehPass = new BokehPass(scene, activeCamera, {
          focus: optsState.dofFocus,
          aperture: optsState.dofAperture,
          maxblur: optsState.dofMaxBlur,
        });
        bokehPass.enabled = Boolean(optsState.dof);
        composer.addPass(bokehPass);
      } catch (err) {
        bokehPass = null;
        console.warn('[aaa-pipeline] BokehPass unavailable, skipping DoF:', err?.message || err);
      }

      // Pass 5: Linear HDR Photographic Filmic Grade + Eye Adaptation + Speed Motion Blur
      try {
        gradePass = new ShaderPass(CinematicGradeShader);
        gradePass.enabled = Boolean(optsState.grade);
        gradePass.uniforms.uVignette.value = optsState.vignette;
        gradePass.uniforms.uGrain.value = optsState.grain;
        gradePass.uniforms.uMotionBlur.value = optsState.motionBlur;
        composer.addPass(gradePass);
      } catch (err) {
        gradePass = null;
        console.warn('[aaa-pipeline] CinematicGradePass unavailable:', err?.message || err);
      }

      // Pass 6: Physically Accurate AgX/ACES Tone Mapping + sRGB Output
      outputPass = new OutputPass();
      composer.addPass(outputPass);

      // Pass 7: Post-Tonemap sRGB Subpixel Morphological Anti-Aliasing (SMAA)
      if (typeof Image !== 'undefined') {
        try {
          smaaPass = new SMAAPass(physW, physH);
          smaaPass.enabled = Boolean(optsState.smaa);
          composer.addPass(smaaPass);
        } catch (err) {
          smaaPass = null;
          console.warn('[aaa-pipeline] SMAAPass unavailable, skipping SMAA:', err?.message || err);
        }
      }

      // Sync all added passes to exact physical viewport, then restore half-res GTAO targets
      composer.setPixelRatio(currentPixelRatio);
      composer.setSize(viewportWidth, viewportHeight);
      syncGtaoResolution();
      applyPresetToPasses(preset);
    } catch (err) {
      useFallbackRenderer = true;
      composer = null;
      if (!warnedFallback) {
        warnedFallback = true;
        console.warn('[aaa-pipeline] EffectComposer init failed, falling back to direct render:', err?.message || err);
      }
    }
  }

  initComposer();

  // ============================================================================
  // 6. TELEMETRY STATS & AUTOMATIC DYNAMIC QUALITY GOVERNOR (ZERO PER-FRAME GC)
  // ============================================================================
  let emaFrameMs = 16.67;
  let hasFrameSample = false;

  const _stats = {
    fps: 60,
    frameTimeMs: 16.67,
    drawCalls: 0,
    triangles: 0,
    points: 0,
    lines: 0,
    textures: 0,
    geometries: 0,
    programs: 0,
    quality: currentQuality,
    pixelRatio: currentPixelRatio,
    fallback: useFallbackRenderer,
    contextLost: contextLost,
    circuitTripped: circuitTripped,
    exposure: currentExposure,
    governor: {
      gtaoSuspended: governorGtaoSuspended,
      pixelScale: governorPixelScale,
    },
    passes: {
      csm: Boolean(csm && optsState.csm),
      gtao: Boolean(gtaoPass && gtaoPass.enabled),
      bloom: Boolean(bloomPass && bloomPass.enabled),
      dof: Boolean(bokehPass && bokehPass.enabled),
      grade: Boolean(gradePass && gradePass.enabled),
      smaa: Boolean(smaaPass && smaaPass.enabled),
      output: Boolean(outputPass && outputPass.enabled),
    },
  };

  function applyGovernorPixelScale() {
    const preset = QUALITY_PRESETS[currentQuality];
    const nextRatio = computeEffectivePixelRatio(preset);
    if (Math.abs(nextRatio - currentPixelRatio) < 1e-4) return;
    currentPixelRatio = nextRatio;
    syncRendererBackingSize();
    if (composer && !useFallbackRenderer) {
      try {
        composer.setPixelRatio(currentPixelRatio);
        composer.setSize(viewportWidth, viewportHeight);
        syncGtaoResolution();
      } catch {
        // Ignore transient resize error
      }
    }
  }

  function resetGovernorState(resetReenableCount) {
    governorGtaoSuspended = false;
    governorPixelStepIndex = 0;
    governorPixelScale = GOVERNOR_PIXEL_STEPS[0];
    governorWarmupSec = 2.5;
    governorLowGtaoSec = 0.0;
    governorLowScaleSec = 0.0;
    governorHighScaleSec = 0.0;
    governorHighGtaoSec = 0.0;
    if (resetReenableCount) {
      governorGtaoReenableCount = 0;
    }
  }

  function stepGovernor(safeDt, rollingFps) {
    if (governorWarmupSec > 0) {
      governorWarmupSec = Math.max(0, governorWarmupSec - safeDt);
      governorLowGtaoSec = 0.0;
      governorLowScaleSec = 0.0;
      governorHighScaleSec = 0.0;
      governorHighGtaoSec = 0.0;
      return;
    }

    // 1. Auto-suspend GTAOPass if FPS stays below 34 continuously for 1.6s
    const gtaoCanSuspend = Boolean(
      optsState.gtao && gtaoPass && !governorGtaoSuspended && gtaoPass.enabled && !useFallbackRenderer
    );
    if (gtaoCanSuspend) {
      if (rollingFps < 34) {
        governorLowGtaoSec += safeDt;
        if (governorLowGtaoSec >= 1.6) {
          governorGtaoSuspended = true;
          gtaoPass.enabled = false;
          governorLowGtaoSec = 0.0;
          governorLowScaleSec = 0.0;
          governorHighGtaoSec = 0.0;
          return;
        }
      } else {
        governorLowGtaoSec = 0.0;
      }
    } else {
      governorLowGtaoSec = 0.0;
    }

    // 2. Even without active GTAO, step pixel scale down (1.0 -> 0.85 -> 0.75) if FPS < 26 for 2.0s
    if (!gtaoCanSuspend && governorPixelScale > 0.78 && governorPixelStepIndex < GOVERNOR_PIXEL_STEPS.length - 1) {
      if (rollingFps < 26) {
        governorLowScaleSec += safeDt;
        if (governorLowScaleSec >= 2.0) {
          governorPixelStepIndex += 1;
          governorPixelScale = GOVERNOR_PIXEL_STEPS[governorPixelStepIndex];
          governorLowScaleSec = 0.0;
          governorHighScaleSec = 0.0;
          applyGovernorPixelScale();
          return;
        }
      } else {
        governorLowScaleSec = 0.0;
      }
    } else {
      governorLowScaleSec = 0.0;
    }

    // 3. Calm hysteresis recovery when headroom returns (> 54 FPS continuously)
    if (governorPixelScale < 1.0 && governorPixelStepIndex > 0) {
      governorHighGtaoSec = 0.0;
      if (rollingFps > 54) {
        governorHighScaleSec += safeDt;
        if (governorHighScaleSec >= 4.5) {
          governorPixelStepIndex -= 1;
          governorPixelScale = GOVERNOR_PIXEL_STEPS[governorPixelStepIndex];
          governorHighScaleSec = 0.0;
          applyGovernorPixelScale();
          return;
        }
      } else {
        governorHighScaleSec = 0.0;
      }
    } else {
      governorHighScaleSec = 0.0;
      if (
        governorGtaoSuspended &&
        optsState.gtao &&
        gtaoPass &&
        !useFallbackRenderer &&
        governorGtaoReenableCount < 2
      ) {
        if (rollingFps > 54) {
          governorHighGtaoSec += safeDt;
          if (governorHighGtaoSec >= 5.0) {
            governorGtaoSuspended = false;
            governorGtaoReenableCount += 1;
            governorHighGtaoSec = 0.0;
            governorLowGtaoSec = 0.0;
            gtaoPass.enabled = Boolean(optsState.gtao) && gtaoViewMode !== 'cab';
            return;
          }
        } else {
          governorHighGtaoSec = 0.0;
        }
      } else {
        governorHighGtaoSec = 0.0;
      }
    }
  }

  function syncStatsSnapshot() {
    _stats.quality = currentQuality;
    _stats.pixelRatio = currentPixelRatio;
    _stats.fallback = useFallbackRenderer;
    _stats.contextLost = contextLost;
    _stats.circuitTripped = circuitTripped;
    _stats.exposure = Math.round(currentExposure * 1000) / 1000;
    _stats.governor.gtaoSuspended = governorGtaoSuspended;
    _stats.governor.pixelScale = governorPixelScale;

    _stats.passes.csm = Boolean(csm && optsState.csm);
    _stats.passes.gtao = Boolean(gtaoPass && gtaoPass.enabled && !useFallbackRenderer);
    _stats.passes.bloom = Boolean(bloomPass && bloomPass.enabled && !useFallbackRenderer);
    _stats.passes.dof = Boolean(bokehPass && bokehPass.enabled && !useFallbackRenderer);
    _stats.passes.grade = Boolean(gradePass && gradePass.enabled && !useFallbackRenderer);
    _stats.passes.smaa = Boolean(smaaPass && smaaPass.enabled && !useFallbackRenderer);
    _stats.passes.output = Boolean(outputPass && outputPass.enabled && !useFallbackRenderer);
  }

  function updateStats(safeDt, allowGovernor = true) {
    const instMs = safeDt * 1000;
    if (!hasFrameSample) {
      emaFrameMs = instMs;
      hasFrameSample = true;
    } else {
      emaFrameMs = emaFrameMs * 0.9 + instMs * 0.1;
    }
    const fps = emaFrameMs > 0.001 ? 1000 / emaFrameMs : 60;

    if (allowGovernor && !contextLost && !circuitTripped) {
      stepGovernor(safeDt, fps);
    }

    _stats.frameTimeMs = Math.round(clamp(emaFrameMs, 0.1, 1000) * 100) / 100;
    _stats.fps = Math.round(clamp(fps, 0, 240) * 10) / 10;

    const info = renderer.info;
    const renderInfo = info && info.render;
    const memInfo = info && info.memory;
    _stats.drawCalls = renderInfo ? renderInfo.calls || 0 : 0;
    _stats.triangles = renderInfo ? renderInfo.triangles || 0 : 0;
    _stats.points = renderInfo ? renderInfo.points || 0 : 0;
    _stats.lines = renderInfo ? renderInfo.lines || 0 : 0;
    _stats.textures = memInfo ? memInfo.textures || 0 : 0;
    _stats.geometries = memInfo ? memInfo.geometries || 0 : 0;
    _stats.programs = info && Array.isArray(info.programs) ? info.programs.length : 0;

    syncStatsSnapshot();
  }

  // ============================================================================
  // 6b. WEBGL CONTEXT LOSS / RESTORE PROTECTION
  // ============================================================================
  function handleContextLost(event) {
    if (disposed) return;
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    contextLost = true;
    iblProbeJobId++;
    _stats.contextLost = true;
    console.warn('[aaa-pipeline] WebGL context lost — pausing rendering and IBL bakes');
    if (typeof options.onContextLost === 'function') {
      try {
        options.onContextLost(event);
      } catch (err) {
        console.warn('[aaa-pipeline] onContextLost callback error:', err?.message || err);
      }
    }
  }

  function handleContextRestored(event) {
    if (disposed) return;
    contextLost = false;
    consecutiveRenderErrors = 0;
    circuitTripped = false;
    circuitCooldownSec = 0.0;
    warnedCircuitBreaker = false;
    useFallbackRenderer = false;
    warnedFallback = false;
    csmFailed = false;
    warnedCsm = false;
    gtaoFailed = false;
    warnedGtao = false;
    iblHalfFloatFailed = false;
    governorWarmupSec = 2.5;
    governorLowGtaoSec = 0.0;
    governorLowScaleSec = 0.0;
    governorHighScaleSec = 0.0;
    governorHighGtaoSec = 0.0;
    _stats.contextLost = false;
    _stats.circuitTripped = false;
    _stats.fallback = false;

    console.warn('[aaa-pipeline] WebGL context restored — rebuilding GPU resources');
    try {
      disposeIblResources();
      disposeComposerResources();
      destroyCsm();
      restoreExternalDirectionalLights();

      try {
        renderer.toneMapping =
          THREE.AgXToneMapping !== undefined ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = baseExposure;
        if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
          renderer.outputColorSpace = THREE.SRGBColorSpace;
        }
        if (renderer.shadowMap) {
          renderer.shadowMap.enabled = true;
          if (THREE.PCFSoftShadowMap !== undefined) {
            renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          }
        }
      } catch {
        // Ignore renderer re-init warnings
      }

      const preset = QUALITY_PRESETS[currentQuality];
      currentPixelRatio = computeEffectivePixelRatio(preset);
      syncRendererBackingSize();
      buildCsm(preset);
      initComposer();
      syncMaterials(scene);
    } catch (err) {
      useFallbackRenderer = true;
      console.warn('[aaa-pipeline] Context restore rebuild warning:', err?.message || err);
    }
    syncStatsSnapshot();

    if (typeof options.onContextRestored === 'function') {
      try {
        options.onContextRestored(event);
      } catch (err) {
        console.warn('[aaa-pipeline] onContextRestored callback error:', err?.message || err);
      }
    }
  }

  const domEl =
    renderer && renderer.domElement && typeof renderer.domElement.addEventListener === 'function'
      ? renderer.domElement
      : null;
  if (domEl) {
    domEl.addEventListener('webglcontextlost', handleContextLost, false);
    domEl.addEventListener('webglcontextrestored', handleContextRestored, false);
  }

  // ============================================================================
  // 7. PUBLIC METHODS
  // ============================================================================

  function syncCamera(nextCamera) {
    if (!nextCamera || nextCamera === activeCamera) return false;
    activeCamera = nextCamera;
    if (renderPass) renderPass.camera = activeCamera;
    if (gtaoPass) {
      gtaoPass.camera = activeCamera;
      if (gtaoPass.gtaoMaterial && gtaoPass.gtaoMaterial.defines) {
        const isPersp = activeCamera.isPerspectiveCamera ? 1 : 0;
        if (gtaoPass.gtaoMaterial.defines.PERSPECTIVE_CAMERA !== isPersp) {
          gtaoPass.gtaoMaterial.defines.PERSPECTIVE_CAMERA = isPersp;
          gtaoPass.gtaoMaterial.needsUpdate = true;
        }
      }
    }
    if (bokehPass) bokehPass.camera = activeCamera;
    if (csm) csm.camera = activeCamera;
    return true;
  }

  function updateSun(sunDir, color, intensity) {
    if (disposed) return;

    // 1. Parse sunDir (convention: points TOWARD the sun, +Y when above horizon)
    if (sunDir) {
      let sx = NaN;
      let sy = NaN;
      let sz = NaN;
      if (sunDir.isVector3 || (typeof sunDir === 'object' && 'x' in sunDir)) {
        sx = Number(sunDir.x);
        sy = Number(sunDir.y);
        sz = Number(sunDir.z);
      } else if (Array.isArray(sunDir) && sunDir.length >= 3) {
        sx = Number(sunDir[0]);
        sy = Number(sunDir[1]);
        sz = Number(sunDir[2]);
      }

      if (Number.isFinite(sx) && Number.isFinite(sy) && Number.isFinite(sz)) {
        const lenSq = sx * sx + sy * sy + sz * sz;
        if (lenSq > 1e-8) {
          const invLen = 1 / Math.sqrt(lenSq);
          _sunDir.set(sx * invLen, sy * invLen, sz * invLen);
        }
      }
    }

    // Derive nightFactor smoothly from sun elevation (1.0 when sun is below horizon)
    derivedNightFactor = smoothstepJS(0.14, -0.04, _sunDir.y);

    // 2. Convert sun vector -> CSM lightDirection (FROM light TOWARD scene = -sunDir)
    // Guard horizon / below-horizon elevation so shadow frustums never blow up or shoot upward
    let lx = -_sunDir.x;
    let ly = -_sunDir.y;
    let lz = -_sunDir.z;

    if (_sunDir.y < 0.08) {
      // Twilight / night: keep elevated downward shadow vector for soft atmospheric moonlight
      ly = -Math.max(0.22, Math.abs(_sunDir.y));
    }

    // Prevent collinearity with CSM's up vector (0, 1, 0) in Matrix4.lookAt
    const horizLen = Math.hypot(lx, lz);
    if (horizLen < 0.025) {
      lx = 0.025;
      lz = 0.01;
    }

    _tmpSunDir.set(lx, ly, lz);
    if (_tmpSunDir.lengthSq() > 1e-8) {
      _csmLightDir.copy(_tmpSunDir).normalize();
    }

    // 3. Parse sun color cleanly without allocations
    if (color !== undefined && color !== null) {
      try {
        if (color.isColor) {
          _sunColor.copy(color);
        } else if (typeof color === 'number' || typeof color === 'string') {
          _tmpColor.set(color);
          _sunColor.copy(_tmpColor);
        } else if (
          typeof color === 'object' &&
          Number.isFinite(color.r) &&
          Number.isFinite(color.g) &&
          Number.isFinite(color.b)
        ) {
          _sunColor.setRGB(color.r, color.g, color.b);
        }
      } catch {
        // Keep previous valid color
      }
    }

    // 4. Parse & clamp sun intensity cleanly (balanced <= 2.35 for crisp key-to-ambient shadow contrast)
    if (intensity !== undefined && intensity !== null) {
      const parsed = Number(intensity);
      if (Number.isFinite(parsed)) {
        sunIntensity = clamp(parsed, 0, 2.35);
      }
    }

    // 5. Push into CSM lights
    if (csm) {
      csm.lightDirection.copy(_csmLightDir);
      applyCsmLightSettings();
    }
  }

  function resize(w, h) {
    if (disposed) return;
    const rawW = Number(w);
    const rawH = Number(h);
    const nw =
      Number.isFinite(rawW) && rawW > 0
        ? Math.round(rawW)
        : getFallbackViewportWidth(viewportWidth);
    const nh =
      Number.isFinite(rawH) && rawH > 0
        ? Math.round(rawH)
        : getFallbackViewportHeight(viewportHeight);

    viewportWidth = Math.max(32, nw);
    viewportHeight = Math.max(32, nh);

    const preset = QUALITY_PRESETS[currentQuality];
    currentPixelRatio = computeEffectivePixelRatio(preset);

    // ALWAYS update backing WebGLRenderer canvas size (NEVER leave stuck at 300x150!)
    syncRendererBackingSize();

    if (composer && !useFallbackRenderer) {
      try {
        composer.setPixelRatio(currentPixelRatio);
        composer.setSize(viewportWidth, viewportHeight);
        syncGtaoResolution();
      } catch (err) {
        console.warn('[aaa-pipeline] Composer resize warning:', err?.message || err);
      }
    }

    if (csm && activeCamera) {
      try {
        csm.updateFrustums();
        lastCamFov = finiteOr(activeCamera.fov, lastCamFov);
        lastCamAspect = finiteOr(activeCamera.aspect, viewportWidth / viewportHeight);
        lastCamNear = finiteOr(activeCamera.near, lastCamNear);
        lastCamFar = finiteOr(activeCamera.far, lastCamFar);
      } catch {
        // Ignore
      }
    }
    syncStatsSnapshot();
  }

  function setQuality(q) {
    if (disposed) return;
    const normalized = normalizeQuality(q);
    if (!normalized) return;

    currentQuality = normalized;
    const preset = QUALITY_PRESETS[currentQuality];

    // Respect explicit user quality switch immediately (clear governor throttling & restart warmup)
    resetGovernorState(true);

    // Apply preset defaults cleanly and resume dynamic day/night bloom modulation
    userOverrideBloomStrength = false;
    userOverrideBloomThreshold = false;
    optsState.gtao = preset.gtao;
    optsState.bloom = preset.bloom;
    optsState.bloomStrength = preset.bloomStrength;
    optsState.bloomRadius = preset.bloomRadius;
    optsState.bloomThreshold = preset.bloomThreshold;
    currentBloomStrength = preset.bloomStrength;
    currentBloomThreshold = preset.bloomThreshold;
    optsState.csm = preset.csm;
    optsState.smaa = preset.smaa;
    optsState.grade = preset.grade;
    optsState.clouds = preset.clouds;
    optsState.dof = preset.dof;

    currentPixelRatio = computeEffectivePixelRatio(preset);
    syncRendererBackingSize();

    if (composer && !useFallbackRenderer) {
      if (optsState.gtao && !gtaoPass) {
        ensureGtaoPass();
      }
      try {
        composer.setPixelRatio(currentPixelRatio);
        composer.setSize(viewportWidth, viewportHeight);
        syncGtaoResolution();
      } catch {
        // Ignore
      }
    }

    applyPresetToPasses(preset);
    buildCsm(preset);
    syncStatsSnapshot();
  }

  function setOptions(opts) {
    if (disposed || !opts || typeof opts !== 'object') return;

    if (typeof opts.gtao === 'boolean') {
      optsState.gtao = opts.gtao;
      const prevPixelScale = governorPixelScale;
      resetGovernorState(true);
      if (Math.abs(governorPixelScale - prevPixelScale) > 1e-4) {
        applyGovernorPixelScale();
      }
      if (optsState.gtao && !gtaoPass) {
        ensureGtaoPass();
      }
    }
    if (typeof opts.bloom === 'boolean') optsState.bloom = opts.bloom;
    if (typeof opts.csm === 'boolean') optsState.csm = opts.csm;
    if (typeof opts.dof === 'boolean') optsState.dof = opts.dof;
    if (typeof opts.clouds === 'boolean') optsState.clouds = opts.clouds;
    if (typeof opts.grade === 'boolean') optsState.grade = opts.grade;
    if (typeof opts.smaa === 'boolean') optsState.smaa = opts.smaa;

    if (opts.bloomStrength !== undefined && Number.isFinite(Number(opts.bloomStrength))) {
      optsState.bloomStrength = clamp(Number(opts.bloomStrength), 0, 2.5);
      currentBloomStrength = optsState.bloomStrength;
      userOverrideBloomStrength = true;
    }
    if (opts.bloomRadius !== undefined && Number.isFinite(Number(opts.bloomRadius))) {
      optsState.bloomRadius = clamp(Number(opts.bloomRadius), 0, 1.5);
    }
    if (opts.bloomThreshold !== undefined && Number.isFinite(Number(opts.bloomThreshold))) {
      optsState.bloomThreshold = clamp(Number(opts.bloomThreshold), 0, 5.0);
      currentBloomThreshold = optsState.bloomThreshold;
      userOverrideBloomThreshold = true;
    }
    if (opts.dofFocus !== undefined && Number.isFinite(Number(opts.dofFocus))) {
      optsState.dofFocus = clamp(Number(opts.dofFocus), 0.25, 500);
      currentDofFocus = optsState.dofFocus;
    }
    if (opts.dofAperture !== undefined && Number.isFinite(Number(opts.dofAperture))) {
      optsState.dofAperture = clamp(Number(opts.dofAperture), 0.00001, 0.02);
    }
    if (opts.dofMaxBlur !== undefined && Number.isFinite(Number(opts.dofMaxBlur))) {
      optsState.dofMaxBlur = clamp(Number(opts.dofMaxBlur), 0, 0.05);
    }
    if (opts.exposureBias !== undefined && Number.isFinite(Number(opts.exposureBias))) {
      optsState.exposureBias = clamp(Number(opts.exposureBias), 0.4, 2.2);
    }
    if (opts.vignette !== undefined && Number.isFinite(Number(opts.vignette))) {
      optsState.vignette = clamp(Number(opts.vignette), 0, 0.8);
    }
    if (opts.grain !== undefined && Number.isFinite(Number(opts.grain))) {
      optsState.grain = clamp(Number(opts.grain), 0, 0.08);
    }
    if (opts.motionBlur !== undefined && Number.isFinite(Number(opts.motionBlur))) {
      optsState.motionBlur = clamp(Number(opts.motionBlur), 0, 0.05);
    }

    if (gtaoPass) {
      gtaoPass.enabled = Boolean(optsState.gtao) && !governorGtaoSuspended && gtaoViewMode !== 'cab';
    }
    if (bloomPass) {
      bloomPass.enabled = Boolean(optsState.bloom);
      bloomPass.strength = currentBloomStrength;
      bloomPass.radius = optsState.bloomRadius;
      bloomPass.threshold = currentBloomThreshold;
    }
    if (bokehPass) {
      bokehPass.enabled = Boolean(optsState.dof);
      if (bokehPass.uniforms) {
        bokehPass.uniforms.focus.value = optsState.dofFocus;
        bokehPass.uniforms.aperture.value = optsState.dofAperture;
        bokehPass.uniforms.maxblur.value = optsState.dofMaxBlur;
      }
    }
    if (gradePass) {
      gradePass.enabled = Boolean(optsState.grade);
      if (gradePass.uniforms) {
        gradePass.uniforms.uVignette.value = optsState.vignette;
        gradePass.uniforms.uGrain.value = optsState.grain;
        gradePass.uniforms.uMotionBlur.value = optsState.motionBlur;
      }
    }
    if (smaaPass) smaaPass.enabled = Boolean(optsState.smaa);

    if (opts.csm !== undefined) {
      if (optsState.csm && !csm && !csmFailed) {
        buildCsm(QUALITY_PRESETS[currentQuality]);
      } else {
        applyCsmLightSettings();
        if (optsState.csm && csm) {
          syncMaterials(scene);
        }
      }
    }
    syncStatsSnapshot();
  }

  function getOptions() {
    return {
      quality: currentQuality,
      gtao: optsState.gtao,
      bloom: optsState.bloom,
      csm: optsState.csm,
      dof: optsState.dof,
      clouds: optsState.clouds,
      grade: optsState.grade,
      smaa: optsState.smaa,
      bloomStrength: optsState.bloomStrength,
      bloomRadius: optsState.bloomRadius,
      bloomThreshold: optsState.bloomThreshold,
      dofFocus: optsState.dofFocus,
      exposureBias: optsState.exposureBias,
    };
  }

  function getStats() {
    return _stats;
  }

  function getCSM() {
    return csm;
  }

  function executeFallbackRender(finalExposure) {
    try {
      if (typeof renderer.setRenderTarget === 'function') {
        renderer.setRenderTarget(null);
      }
      renderer.toneMappingExposure = baseExposure * finalExposure;
      resetRenderInfo();
      renderer.render(scene, activeCamera);
      consecutiveRenderErrors = 0;
      circuitTripped = false;
      circuitCooldownSec = 0.0;
      return true;
    } catch (fallbackErr) {
      consecutiveRenderErrors += 1;
      if (consecutiveRenderErrors >= 5) {
        circuitTripped = true;
        circuitCooldownSec = 1.5;
        if (!warnedCircuitBreaker) {
          warnedCircuitBreaker = true;
          console.warn(
            '[aaa-pipeline] Render circuit-breaker tripped after 5 consecutive errors; pausing GPU draws for 1.5s backoff:',
            fallbackErr?.message || fallbackErr
          );
        }
      }
      return false;
    }
  }

  function render(dt, state) {
    if (disposed || contextLost) {
      _stats.contextLost = contextLost;
      _stats.circuitTripped = circuitTripped;
      return;
    }

    const safeDt = clamp(finiteOr(dt, 1 / 60), 0.0005, 0.25);

    // 1. Sync active camera if swapped dynamically (e.g. chase / cab / walk / engine bay)
    const stateObj = state && typeof state === 'object' ? state : null;
    const cameraChanged = stateObj && stateObj.camera ? syncCamera(stateObj.camera) : false;

    // 2. Sync newly added scene root children ONLY when child count changes (ZERO periodic timer!)
    const childCount = Array.isArray(scene.children) ? scene.children.length : lastSceneChildCount;
    if (childCount !== lastSceneChildCount) {
      syncMaterials(scene);
    }

    // 3. Update CSM frustums ONLY on meaningful camera projection changes (avoid per-frame thrash)
    if (csm && optsState.csm) {
      try {
        const fov = finiteOr(activeCamera.fov, lastCamFov);
        const aspect = finiteOr(activeCamera.aspect, lastCamAspect);
        const near = finiteOr(activeCamera.near, lastCamNear);
        const far = finiteOr(activeCamera.far, lastCamFar);

        if (
          cameraChanged ||
          Math.abs(fov - lastCamFov) > 1.2 ||
          Math.abs(aspect - lastCamAspect) > 0.01 ||
          Math.abs(near - lastCamNear) > 0.04 ||
          Math.abs(far - lastCamFar) > 50.0
        ) {
          csm.updateFrustums();
          lastCamFov = fov;
          lastCamAspect = aspect;
          lastCamNear = near;
          lastCamFar = far;
        }

        if (typeof activeCamera.updateMatrixWorld === 'function') {
          activeCamera.updateMatrixWorld();
        }
        csm.update();
      } catch (err) {
        if (!warnedCsm) {
          warnedCsm = true;
          console.warn('[aaa-pipeline] CSM runtime update failed, disabling CSM:', err?.message || err);
        }
        destroyCsm();
        csmFailed = true;
        restoreExternalDirectionalLights();
      }
    }

    // 4. Rebalanced Lighting, Auto-Exposure, Dynamic Day/Night Bloom & View-Aware GTAO
    const preset = QUALITY_PRESETS[currentQuality];
    const isIndoors = Boolean(stateObj && stateObj.isIndoors);
    const isWalking = Boolean(stateObj && stateObj.isWalking);
    const cameraView = stateObj && typeof stateObj.cameraView === 'string' ? stateObj.cameraView : '';
    const speedMph = stateObj ? Math.abs(finiteOr(stateObj.speedMph, 0)) : 0;
    const nightFactor =
      stateObj && Number.isFinite(Number(stateObj.nightFactor))
        ? clamp(Number(stateObj.nightFactor), 0, 1)
        : derivedNightFactor;

    // 4a. Smoothly attenuate LightProbe GI, PMREM environmentIntensity & HemisphereLight indoors/outdoors
    const lightingAlpha = dampAlpha(4.5, safeDt);
    const targetProbeIntensity = isIndoors ? indoorLightProbeIntensity : lightProbeIntensity;
    currentLightProbeIntensity += (targetProbeIntensity - currentLightProbeIntensity) * lightingAlpha;
    if (lightProbe) {
      lightProbe.intensity = currentLightProbeIntensity;
    }

    const targetEnvIntensity = isIndoors
      ? 0.24
      : 0.50 * (1 - nightFactor) + 0.42 * nightFactor;
    currentEnvIntensity += (targetEnvIntensity - currentEnvIntensity) * lightingAlpha;
    if (hasSceneEnvIntensity) {
      scene.environmentIntensity = currentEnvIntensity;
    }
    calibrateHemisphereLights(isIndoors, nightFactor);

    // 4b. Auto-Exposure Eye Adaptation (crisp 0.95 outdoors / 0.90 indoors / 1.08 night — zero white blowout!)
    const targetExposure = isIndoors
      ? 0.90
      : 0.95 + nightFactor * 0.13;
    currentExposure += (targetExposure - currentExposure) * dampAlpha(3.2, safeDt);
    const finalExposure = clamp(currentExposure * optsState.exposureBias, 0.45, 2.25);

    // 4c. Dynamic Day/Night Bloom (1.65/0.22 daytime -> 1.08/0.34 night, respecting manual overrides)
    if (bloomPass) {
      const bloomAlpha = dampAlpha(4.5, safeDt);
      if (!userOverrideBloomThreshold) {
        const targetThresh =
          preset.bloomThreshold * (1 - nightFactor) + preset.bloomThresholdNight * nightFactor;
        currentBloomThreshold += (targetThresh - currentBloomThreshold) * bloomAlpha;
        bloomPass.threshold = currentBloomThreshold;
      }
      if (!userOverrideBloomStrength) {
        const targetStrength =
          preset.bloomStrength * (1 - nightFactor) + preset.bloomStrengthNight * nightFactor;
        currentBloomStrength += (targetStrength - currentBloomStrength) * bloomAlpha;
        bloomPass.strength = currentBloomStrength;
      }
    }

    // 4d. View-Aware GTAO: bypass completely in-cab (zero dash/binnacle stipple), tighten in engine bay
    if (gtaoPass) {
      const inEngine = cameraView === 'engine';
      const inCab = Boolean(
        cameraView === 'cab' ||
          (stateObj && stateObj.inCab === true) ||
          (activeCamera && finiteOr(activeCamera.near, 0.35) <= 0.12 && !isWalking && !inEngine)
      );
      const nextGtaoMode = inCab ? 'cab' : inEngine ? 'engine' : 'normal';
      if (nextGtaoMode !== gtaoViewMode) {
        gtaoViewMode = nextGtaoMode;
        if (nextGtaoMode === 'engine') {
          gtaoPass.blendIntensity = Math.min(preset.gtaoBlend, 0.32);
          if (gtaoPass.gtaoMaterial && gtaoPass.gtaoMaterial.uniforms && gtaoPass.gtaoMaterial.uniforms.radius) {
            gtaoPass.gtaoMaterial.uniforms.radius.value = 0.16;
          }
        } else if (nextGtaoMode === 'normal') {
          gtaoPass.blendIntensity = preset.gtaoBlend;
          if (gtaoPass.gtaoMaterial && gtaoPass.gtaoMaterial.uniforms && gtaoPass.gtaoMaterial.uniforms.radius) {
            gtaoPass.gtaoMaterial.uniforms.radius.value = preset.gtaoParams.radius;
          }
        }
      }
      gtaoPass.enabled = Boolean(optsState.gtao) && !inCab && !governorGtaoSuspended;
    }

    // Zero motion blur when parked or walking on foot
    const targetSpeedFactor = isWalking ? 0.0 : clamp((speedMph - 42.0) / 55.0, 0.0, 1.0);
    currentSpeedFactor += (targetSpeedFactor - currentSpeedFactor) * dampAlpha(6.5, safeDt);

    if (stateObj && Number.isFinite(Number(stateObj.time))) {
      elapsedTime = ((Number(stateObj.time) % 1000) + 1000) % 1000;
    } else {
      elapsedTime = (elapsedTime + safeDt) % 1000;
    }

    if (stateObj && Number.isFinite(Number(stateObj.dofFocus))) {
      const targetFocus = clamp(Number(stateObj.dofFocus), 0.25, 500);
      currentDofFocus += (targetFocus - currentDofFocus) * dampAlpha(8.0, safeDt);
    }

    // Sync uniforms cleanly (ZERO allocations)
    const gradeActive = Boolean(gradePass && gradePass.enabled && !useFallbackRenderer);
    if (gradeActive && gradePass.uniforms) {
      gradePass.uniforms.uExposure.value = finalExposure;
      gradePass.uniforms.uSpeedFactor.value = currentSpeedFactor;
      gradePass.uniforms.uTime.value = elapsedTime;
      gradePass.uniforms.uNightFactor.value = nightFactor;
      // Keep OutputPass toneMappingExposure neutral so exposure is applied once cleanly
      renderer.toneMappingExposure = baseExposure;
    } else {
      renderer.toneMappingExposure = baseExposure * finalExposure;
    }

    if (bokehPass && bokehPass.enabled && bokehPass.uniforms) {
      bokehPass.uniforms.focus.value = currentDofFocus;
      bokehPass.uniforms.aperture.value = optsState.dofAperture;
      bokehPass.uniforms.maxblur.value = optsState.dofMaxBlur;
    }

    // 5. Execute Post-Processing Composer (with true full-frame telemetry, circuit-breaker & fallback)
    const gl = typeof renderer.getContext === 'function' ? renderer.getContext() : null;
    if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
      updateStats(safeDt, false);
      return;
    }

    if (circuitTripped) {
      circuitCooldownSec -= safeDt;
      if (circuitCooldownSec > 0) {
        resetRenderInfo();
        updateStats(safeDt, false);
        return;
      }
      circuitCooldownSec = 0.0;
    }

    if (composer && !useFallbackRenderer) {
      try {
        resetRenderInfo();
        composer.render(safeDt);
        consecutiveRenderErrors = 0;
        circuitTripped = false;
        circuitCooldownSec = 0.0;
      } catch (err) {
        let recoveredWithComposer = false;
        // First try disabling GTAO (most common failure on limited WebGL2/mobile drivers)
        if (gtaoPass && gtaoPass.enabled) {
          gtaoPass.enabled = false;
          optsState.gtao = false;
          if (!warnedGtao) {
            warnedGtao = true;
            console.warn('[aaa-pipeline] GTAOPass failed during render, disabling AO:', err?.message || err);
          }
          try {
            resetRenderInfo();
            composer.render(safeDt);
            consecutiveRenderErrors = 0;
            circuitTripped = false;
            circuitCooldownSec = 0.0;
            recoveredWithComposer = true;
          } catch (err2) {
            err = err2;
          }
        }

        if (!recoveredWithComposer) {
          // Switch cleanly to direct renderer.render so app NEVER goes black screen
          useFallbackRenderer = true;
          if (!warnedFallback) {
            warnedFallback = true;
            console.warn(
              '[aaa-pipeline] Composer render failed, switching to direct WebGLRenderer fallback:',
              err?.message || err
            );
          }
          executeFallbackRender(finalExposure);
        }
      }
    } else {
      executeFallbackRender(finalExposure);
    }

    updateStats(safeDt, !circuitTripped);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    iblProbeJobId++;

    // Remove WebGL context loss/restore listeners cleanly
    if (domEl && typeof domEl.removeEventListener === 'function') {
      domEl.removeEventListener('webglcontextlost', handleContextLost, false);
      domEl.removeEventListener('webglcontextrestored', handleContextRestored, false);
    }

    // 0. Restore renderer.info.autoReset & scene lighting defaults
    if (canResetRendererInfo && prevInfoAutoReset !== undefined) {
      try {
        renderer.info.autoReset = prevInfoAutoReset;
      } catch {
        // Ignore
      }
    }
    if (hasSceneEnvIntensity && prevSceneEnvIntensity !== undefined) {
      try {
        scene.environmentIntensity = prevSceneEnvIntensity;
      } catch {
        // Ignore
      }
    }

    // 1. Dispose CSM and restore any suppressed scene directional/hemisphere lights
    destroyCsm();
    restoreExternalDirectionalLights();
    restoreHemisphereLights();

    // 2. Dispose IBL / PMREM / CubeRT / LightProbe
    disposeIblResources();

    if (lightProbe) {
      try {
        scene.remove(lightProbe);
        if (typeof lightProbe.dispose === 'function') {
          lightProbe.dispose();
        }
      } catch {
        // Ignore
      }
      lightProbe = null;
    }

    // 3. Dispose Post-Processing Passes & Composer
    disposeComposerResources();
  }

  return {
    render,
    resize,
    setQuality,
    setOptions,
    getOptions,
    getStats,
    updateSun,
    updateIBL,
    getCSM,
    syncMaterials,
    isContextLost: () => contextLost,
    dispose,
  };
}

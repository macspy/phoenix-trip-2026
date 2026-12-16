/**
 * Desert Run 3D — Real Three.js r170 AAA Rendering Pipeline
 *
 * Implements:
 * - Cascaded Shadow Maps (CSM) with smooth cascade fading & anti-acne / anti-peter-panning bias
 * - Real Spherical Harmonics LightProbe GI + PMREM Sky IBL with safe VRAM disposal & fallback
 * - Linearly Transformed Cosines (LTC) RectAreaLight initialization for canopies & interiors
 * - Full HDR EffectComposer Post-Processing Stack:
 *     RenderPass -> GTAOPass (Poisson-denoised contact AO) -> UnrealBloomPass
 *     -> optional BokehPass (DoF) -> Custom Linear HDR Southwest Cinematic Grade Pass
 *     (Eye Adaptation Auto-Exposure, Dynamic Speed Radial Motion Blur, Southwest Split-Tone,
 *      Selective Vibrance, Edge-Only Chromatic Aberration, Gentle Vignette, Luminance-Weighted Film Grain)
 *     -> OutputPass (AgX / ACESFilmic tone mapping + sRGB) -> SMAAPass (subpixel edge AA)
 * - Adaptive Quality Profiles ('ultra' | 'high' | 'mobile') + per-pass runtime toggles
 * - Zero per-frame heap allocations, zero NaNs, bulletproof WebGL fallback (never black screen)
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
    pixelRatioCap: 2.0,
    cascades: 3,
    shadowMapSize: 2048,
    maxFar: 260,
    gtao: true,
    gtaoBlend: 0.65,
    gtaoParams: Object.freeze({
      radius: 0.45,
      distanceExponent: 1.8,
      thickness: 1.0,
      scale: 1.0,
      samples: 16,
    }),
    pdParams: Object.freeze({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      radiusExponent: 1,
      rings: 2,
      samples: 16,
    }),
    bloom: true,
    bloomStrength: 0.34,
    bloomRadius: 0.45,
    bloomThreshold: 0.92,
    csm: true,
    smaa: true,
    grade: true,
    clouds: true,
    dof: false,
  }),
  high: Object.freeze({
    pixelRatioCap: 1.5,
    cascades: 3,
    shadowMapSize: 1024,
    maxFar: 220,
    gtao: true,
    gtaoBlend: 0.55,
    gtaoParams: Object.freeze({
      radius: 0.42,
      distanceExponent: 1.8,
      thickness: 1.0,
      scale: 1.0,
      samples: 8,
    }),
    pdParams: Object.freeze({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      radiusExponent: 1,
      rings: 2,
      samples: 8,
    }),
    bloom: true,
    bloomStrength: 0.32,
    bloomRadius: 0.42,
    bloomThreshold: 0.92,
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
    maxFar: 150,
    gtao: false,
    gtaoBlend: 0.5,
    gtaoParams: Object.freeze({
      radius: 0.4,
      distanceExponent: 1.8,
      thickness: 1.0,
      scale: 1.0,
      samples: 8,
    }),
    pdParams: Object.freeze({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      radiusExponent: 1,
      rings: 2,
      samples: 8,
    }),
    bloom: true,
    bloomStrength: 0.24,
    bloomRadius: 0.36,
    bloomThreshold: 0.95,
    csm: true,
    smaa: false,
    grade: true,
    clouds: true,
    dof: false,
  }),
});

/**
 * Custom Linear-HDR Southwest Cinematic Grade Shader.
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
    uVignette: { value: 0.24 },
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

      // 4. Subtle Southwest Color Grading (linear HDR, before AgX/ACES OutputPass)
      if ( uGradeMix > 0.001 ) {
        float luma = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );

        vec3 hiTint = mix( vec3( 1.038, 1.006, 0.962 ), vec3( 1.015, 1.010, 0.995 ), uNightFactor );
        vec3 shTint = mix( vec3( 0.958, 0.986, 1.048 ), vec3( 0.940, 0.975, 1.060 ), uNightFactor );

        float hiWeight = smoothstep( 0.28, 1.35, luma );
        float shWeight = 1.0 - smoothstep( 0.0, 0.34, luma );

        vec3 graded = col;
        graded *= mix( vec3( 1.0 ), hiTint, hiWeight * 0.85 );
        graded *= mix( vec3( 1.0 ), shTint, shWeight * 0.65 );

        // Gentle linear S-curve contrast preserving open desert shadow detail
        float softLuma = luma / ( 1.0 + luma );
        float contrastGain = mix( 0.965, 1.065, smoothstep( 0.06, 0.72, softLuma ) );
        graded *= contrastGain;

        // Subtle selective vibrance (lifts muted tones without clipping vivid neon)
        float maxC = max( graded.r, max( graded.g, graded.b ) );
        float minC = min( graded.r, min( graded.g, graded.b ) );
        float sat = ( maxC > 1e-4 ) ? ( maxC - minC ) / ( maxC + 1e-4 ) : 0.0;
        float vibBoost = 0.095 * ( 1.0 - clamp( sat, 0.0, 1.0 ) );
        float gradedLuma = dot( graded, vec3( 0.2126, 0.7152, 0.0722 ) );
        graded = mix( vec3( gradedLuma ), graded, 1.0 + vibBoost );

        col = mix( col, max( graded, vec3( 0.0 ) ), uGradeMix );
      }

      // 5. Subtle Cinematic Vignette (gentle corner framing, never claustrophobic)
      float vig = 1.0 - smoothstep( 0.22, 0.78, distSq ) * uVignette;
      col *= vig;

      // 6. Subtle Animated Luminance-Weighted Film Grain (eliminates sky banding)
      if ( uGrain > 0.0001 ) {
        vec2 seed = gl_FragCoord.xy + vec2( fract( uTime * 1.37 ) * 517.3, fract( uTime * 0.73 ) * 389.1 );
        float n = hash12( seed ) - 0.5;
        float lumaNow = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
        float grainMask = smoothstep( 0.005, 0.08, lumaNow ) * ( 1.0 / ( 1.0 + lumaNow * 1.6 ) );
        col += vec3( n * uGrain * ( 0.35 + 0.95 * grainMask ) );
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

  // 2. Configure renderer tone mapping & sRGB output (OutputPass uses these directly)
  const baseExposure = clamp(finiteOr(options.baseExposure, 1.04), 0.5, 2.0);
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

  // Read initial viewport dimensions safely
  let viewportWidth = 1280;
  let viewportHeight = 720;
  try {
    if (typeof renderer.getSize === 'function') {
      renderer.getSize(_tmpSize);
      if (Number.isFinite(_tmpSize.x) && _tmpSize.x > 0) viewportWidth = Math.round(_tmpSize.x);
      if (Number.isFinite(_tmpSize.y) && _tmpSize.y > 0) viewportHeight = Math.round(_tmpSize.y);
    }
  } catch {
    // Keep defaults
  }
  if (finiteOr(options.width, 0) > 0) viewportWidth = Math.round(options.width);
  if (finiteOr(options.height, 0) > 0) viewportHeight = Math.round(options.height);
  viewportWidth = Math.max(32, viewportWidth);
  viewportHeight = Math.max(32, viewportHeight);

  const initialQuality = normalizeQuality(options.quality) || detectDefaultQuality();
  let currentQuality = initialQuality;
  const initPreset = QUALITY_PRESETS[currentQuality];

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
    vignette: clamp(finiteOr(options.vignette, 0.24), 0, 0.8),
    grain: clamp(finiteOr(options.grain, 0.014), 0, 0.08),
    motionBlur: clamp(finiteOr(options.motionBlur, 0.014), 0, 0.05),
  };

  let activeCamera = camera;
  let currentPixelRatio = Math.min(getDevicePixelRatio(), initPreset.pixelRatioCap);
  let sunIntensity = 2.0;
  let derivedNightFactor = 0.0;
  let currentExposure = 1.0;
  let currentSpeedFactor = 0.0;
  let currentDofFocus = optsState.dofFocus;
  let elapsedTime = 0.0;

  let disposed = false;
  let useFallbackRenderer = false;
  let warnedFallback = false;
  let warnedCsm = false;
  let warnedGtao = false;

  // Camera frustum tracking for CSM auto-updates (supports dynamic speed FOV boost!)
  let lastCamFov = finiteOr(activeCamera.fov, 60);
  let lastCamAspect = finiteOr(activeCamera.aspect, viewportWidth / viewportHeight);
  let lastCamNear = finiteOr(activeCamera.near, 0.1);
  let lastCamFar = finiteOr(activeCamera.far, 2000);

  // ============================================================================
  // 3. SPHERICAL HARMONICS LIGHTPROBE GI + PMREM SKY IBL
  // ============================================================================
  const lightProbeIntensity = clamp(finiteOr(options.lightProbeIntensity, 0.65), 0, 2.0);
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

  function ensureIBLResources() {
    if (disposed) return false;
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
    if (disposed || !skyScene) return Promise.resolve(false);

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
              if (disposed || jobId !== iblProbeJobId) return false;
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
  // 4. CASCADED SHADOW MAPS (CSM)
  // ============================================================================
  let csm = null;
  let csmFailed = false;
  let csmInstanceId = 0;
  let csmSyncAccum = 0;
  let lastSceneChildCount = -1;
  const injectedMaterials = new Set();
  const suppressedDirLights = new Map();

  function suppressExternalDirectionalLights(root) {
    if (!root || typeof root.traverse !== 'function') return;
    root.traverse(traverseSuppressLights);
  }

  function traverseSuppressLights(obj) {
    if (!obj || !obj.isDirectionalLight) return;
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
      _sunDir.y < -0.02 ? Math.min(sunIntensity, 0.65) : sunIntensity;

    for (let i = 0; i < csm.lights.length; i++) {
      const light = csm.lights[i];
      if (!light) continue;
      if (!light.userData) light.userData = {};
      light.userData.__aaaCsmLight = true;

      light.color.copy(_sunColor);
      light.intensity = effectiveIntensity;

      if (light.shadow) {
        light.shadow.bias = -0.0003;
        light.shadow.normalBias = 0.038;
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
    if (disposed || !csm || !root || typeof root.traverse !== 'function') return;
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
        lightNear: 1,
        lightFar: 600,
        lightMargin: 140,
        shadowBias: -0.0003,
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

  function applyPresetToPasses(preset) {
    if (gtaoPass) {
      try {
        gtaoPass.blendIntensity = preset.gtaoBlend;
        gtaoPass.updateGtaoMaterial(preset.gtaoParams);
        gtaoPass.updatePdMaterial(preset.pdParams);
        gtaoPass.enabled = Boolean(optsState.gtao);
      } catch (err) {
        gtaoPass.enabled = false;
        if (!warnedGtao) {
          warnedGtao = true;
          console.warn('[aaa-pipeline] GTAO parameter update failed, disabling GTAO:', err?.message || err);
        }
      }
    }

    if (bloomPass) {
      bloomPass.strength = optsState.bloomStrength;
      bloomPass.radius = optsState.bloomRadius;
      bloomPass.threshold = optsState.bloomThreshold;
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

  function initComposer() {
    try {
      try {
        renderer.setPixelRatio(currentPixelRatio);
      } catch {
        // Ignore mock renderer without setPixelRatio
      }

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

      // Pass 2: Ground-Truth Ambient Occlusion (GTAO + Poisson Denoise)
      try {
        gtaoPass = new GTAOPass(scene, activeCamera, viewportWidth, viewportHeight);
        gtaoPass.output = GTAOPass.OUTPUT.Default;
        gtaoPass.blendIntensity = initPreset.gtaoBlend;
        gtaoPass.updateGtaoMaterial(initPreset.gtaoParams);
        gtaoPass.updatePdMaterial(initPreset.pdParams);
        gtaoPass.enabled = Boolean(optsState.gtao);
        composer.addPass(gtaoPass);
      } catch (err) {
        gtaoPass = null;
        console.warn('[aaa-pipeline] GTAOPass unavailable, skipping AO:', err?.message || err);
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

      // Pass 5: Linear HDR Southwest Cinematic Grade + Eye Adaptation + Speed Motion Blur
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
          const physW = Math.max(32, Math.round(viewportWidth * currentPixelRatio));
          const physH = Math.max(32, Math.round(viewportHeight * currentPixelRatio));
          smaaPass = new SMAAPass(physW, physH);
          smaaPass.enabled = Boolean(optsState.smaa);
          composer.addPass(smaaPass);
        } catch (err) {
          smaaPass = null;
          console.warn('[aaa-pipeline] SMAAPass unavailable, skipping SMAA:', err?.message || err);
        }
      }

      // Sync all added passes to exact (viewportWidth * currentPixelRatio, viewportHeight * currentPixelRatio)
      composer.setPixelRatio(currentPixelRatio);
      composer.setSize(viewportWidth, viewportHeight);
      applyPresetToPasses(initPreset);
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
  // 6. TELEMETRY STATS (PRE-ALLOCATED — ZERO PER-FRAME GC)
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
    exposure: currentExposure,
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

  function updateStats(safeDt) {
    const instMs = safeDt * 1000;
    if (!hasFrameSample) {
      emaFrameMs = instMs;
      hasFrameSample = true;
    } else {
      emaFrameMs = emaFrameMs * 0.9 + instMs * 0.1;
    }
    const fps = emaFrameMs > 0.001 ? 1000 / emaFrameMs : 60;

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

    _stats.quality = currentQuality;
    _stats.pixelRatio = currentPixelRatio;
    _stats.fallback = useFallbackRenderer;
    _stats.exposure = Math.round(currentExposure * 1000) / 1000;

    _stats.passes.csm = Boolean(csm && optsState.csm);
    _stats.passes.gtao = Boolean(gtaoPass && gtaoPass.enabled && !useFallbackRenderer);
    _stats.passes.bloom = Boolean(bloomPass && bloomPass.enabled && !useFallbackRenderer);
    _stats.passes.dof = Boolean(bokehPass && bokehPass.enabled && !useFallbackRenderer);
    _stats.passes.grade = Boolean(gradePass && gradePass.enabled && !useFallbackRenderer);
    _stats.passes.smaa = Boolean(smaaPass && smaaPass.enabled && !useFallbackRenderer);
    _stats.passes.output = Boolean(outputPass && outputPass.enabled && !useFallbackRenderer);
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

    // 4. Parse & clamp sun intensity cleanly
    if (intensity !== undefined && intensity !== null) {
      const parsed = Number(intensity);
      if (Number.isFinite(parsed)) {
        sunIntensity = clamp(parsed, 0, 8.0);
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
    const nw = Math.round(finiteOr(w, viewportWidth));
    const nh = Math.round(finiteOr(h, viewportHeight));
    if (nw <= 0 || nh <= 0) return;

    viewportWidth = Math.max(32, nw);
    viewportHeight = Math.max(32, nh);

    const preset = QUALITY_PRESETS[currentQuality];
    currentPixelRatio = Math.min(getDevicePixelRatio(), preset.pixelRatioCap);

    try {
      if (typeof renderer.setPixelRatio === 'function') {
        renderer.setPixelRatio(currentPixelRatio);
      }
    } catch {
      // Ignore
    }

    if (composer && !useFallbackRenderer) {
      try {
        composer.setPixelRatio(currentPixelRatio);
        composer.setSize(viewportWidth, viewportHeight);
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
  }

  function setQuality(q) {
    if (disposed) return;
    const normalized = normalizeQuality(q);
    if (!normalized) return;

    currentQuality = normalized;
    const preset = QUALITY_PRESETS[currentQuality];

    // Apply preset defaults cleanly
    optsState.gtao = preset.gtao;
    optsState.bloom = preset.bloom;
    optsState.bloomStrength = preset.bloomStrength;
    optsState.bloomRadius = preset.bloomRadius;
    optsState.bloomThreshold = preset.bloomThreshold;
    optsState.csm = preset.csm;
    optsState.smaa = preset.smaa;
    optsState.grade = preset.grade;
    optsState.clouds = preset.clouds;
    optsState.dof = preset.dof;

    currentPixelRatio = Math.min(getDevicePixelRatio(), preset.pixelRatioCap);
    try {
      if (typeof renderer.setPixelRatio === 'function') {
        renderer.setPixelRatio(currentPixelRatio);
      }
    } catch {
      // Ignore
    }

    if (composer && !useFallbackRenderer) {
      try {
        composer.setPixelRatio(currentPixelRatio);
        composer.setSize(viewportWidth, viewportHeight);
      } catch {
        // Ignore
      }
    }

    applyPresetToPasses(preset);
    buildCsm(preset);
  }

  function setOptions(opts) {
    if (disposed || !opts || typeof opts !== 'object') return;

    if (typeof opts.gtao === 'boolean') optsState.gtao = opts.gtao;
    if (typeof opts.bloom === 'boolean') optsState.bloom = opts.bloom;
    if (typeof opts.csm === 'boolean') optsState.csm = opts.csm;
    if (typeof opts.dof === 'boolean') optsState.dof = opts.dof;
    if (typeof opts.clouds === 'boolean') optsState.clouds = opts.clouds;
    if (typeof opts.grade === 'boolean') optsState.grade = opts.grade;
    if (typeof opts.smaa === 'boolean') optsState.smaa = opts.smaa;

    if (opts.bloomStrength !== undefined && Number.isFinite(Number(opts.bloomStrength))) {
      optsState.bloomStrength = clamp(Number(opts.bloomStrength), 0, 2.5);
    }
    if (opts.bloomRadius !== undefined && Number.isFinite(Number(opts.bloomRadius))) {
      optsState.bloomRadius = clamp(Number(opts.bloomRadius), 0, 1.5);
    }
    if (opts.bloomThreshold !== undefined && Number.isFinite(Number(opts.bloomThreshold))) {
      optsState.bloomThreshold = clamp(Number(opts.bloomThreshold), 0, 5.0);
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

    if (gtaoPass) gtaoPass.enabled = Boolean(optsState.gtao);
    if (bloomPass) {
      bloomPass.enabled = Boolean(optsState.bloom);
      bloomPass.strength = optsState.bloomStrength;
      bloomPass.radius = optsState.bloomRadius;
      bloomPass.threshold = optsState.bloomThreshold;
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

  function render(dt, state) {
    if (disposed) return;

    const safeDt = clamp(finiteOr(dt, 1 / 60), 0.0005, 0.25);

    // 1. Sync active camera if swapped dynamically (e.g. chase / cab / walk / engine bay)
    const stateObj = state && typeof state === 'object' ? state : null;
    const cameraChanged = stateObj && stateObj.camera ? syncCamera(stateObj.camera) : false;

    // 2. Update CSM frustums if camera projection changed (e.g. dynamic speed FOV boost)
    if (csm && optsState.csm) {
      try {
        const fov = finiteOr(activeCamera.fov, lastCamFov);
        const aspect = finiteOr(activeCamera.aspect, lastCamAspect);
        const near = finiteOr(activeCamera.near, lastCamNear);
        const far = finiteOr(activeCamera.far, lastCamFar);

        if (
          cameraChanged ||
          Math.abs(fov - lastCamFov) > 0.35 ||
          Math.abs(aspect - lastCamAspect) > 0.002 ||
          Math.abs(near - lastCamNear) > 0.001 ||
          Math.abs(far - lastCamFar) > 1.0
        ) {
          csm.updateFrustums();
          lastCamFov = fov;
          lastCamAspect = aspect;
          lastCamNear = near;
          lastCamFar = far;
        }

        // Periodic O(1)-fast material sync for newly streamed tiles, pedestrians, traffic, interiors
        csmSyncAccum += safeDt;
        const childCount = Array.isArray(scene.children) ? scene.children.length : lastSceneChildCount;
        if (csmSyncAccum >= 0.85 || childCount !== lastSceneChildCount) {
          csmSyncAccum = 0;
          syncMaterials(scene);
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

    // 3. Smooth Eye-Adaptation Auto-Exposure, Speed Motion Blur, Time & DoF Focus
    const isIndoors = Boolean(stateObj && stateObj.isIndoors);
    const isWalking = Boolean(stateObj && stateObj.isWalking);
    const speedMph = stateObj ? Math.abs(finiteOr(stateObj.speedMph, 0)) : 0;
    const nightFactor =
      stateObj && Number.isFinite(Number(stateObj.nightFactor))
        ? clamp(Number(stateObj.nightFactor), 0, 1)
        : derivedNightFactor;

    const targetExposure = isIndoors
      ? 1.36
      : 1.0 + nightFactor * 0.14;
    currentExposure += (targetExposure - currentExposure) * dampAlpha(2.4, safeDt);
    const finalExposure = clamp(currentExposure * optsState.exposureBias, 0.45, 2.25);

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

    // 4. Execute Post-Processing Composer (with self-healing bulletproof fallback)
    const gl = typeof renderer.getContext === 'function' ? renderer.getContext() : null;
    if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
      updateStats(safeDt);
      return;
    }

    if (composer && !useFallbackRenderer) {
      try {
        composer.render(safeDt);
      } catch (err) {
        // First try disabling GTAO (most common failure on limited WebGL2/mobile drivers)
        if (gtaoPass && gtaoPass.enabled) {
          gtaoPass.enabled = false;
          optsState.gtao = false;
          if (!warnedGtao) {
            warnedGtao = true;
            console.warn('[aaa-pipeline] GTAOPass failed during render, disabling AO:', err?.message || err);
          }
          try {
            composer.render(safeDt);
            updateStats(safeDt);
            return;
          } catch (err2) {
            err = err2;
          }
        }

        // Permanent clean fallback to direct renderer.render so app NEVER goes black screen
        useFallbackRenderer = true;
        if (!warnedFallback) {
          warnedFallback = true;
          console.warn(
            '[aaa-pipeline] Composer render failed, switching to direct WebGLRenderer fallback:',
            err?.message || err
          );
        }
        try {
          if (typeof renderer.setRenderTarget === 'function') {
            renderer.setRenderTarget(null);
          }
          renderer.toneMappingExposure = baseExposure * finalExposure;
          renderer.render(scene, activeCamera);
        } catch {
          // Swallow secondary context errors
        }
      }
    } else {
      try {
        renderer.render(scene, activeCamera);
      } catch {
        // Swallow context errors safely
      }
    }

    updateStats(safeDt);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    iblProbeJobId++;

    // 1. Dispose CSM and restore any suppressed scene directional lights
    destroyCsm();
    restoreExternalDirectionalLights();

    // 2. Dispose IBL / PMREM / CubeRT / LightProbe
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
    dispose,
  };
}

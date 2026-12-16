/**
 * Desert Run 3D — v2 Hyper-Real Free-Roam Driving Engine, Real PBR Sky Reflections,
 * First-Person 3D Cab Cockpit + Radio, On-Foot Walk Mode (Walkable Gas Stations & All 6 Phoenix Venues),
 * Real-Time Animated 3D Gas Pumping, Interactive 5.4L Triton V8 Under-Hood Inspector,
 * GTA-Style Mini-Map Radar Telemetry, Cinematic Camera Director & Procedural WebAudio Synth.
 *
 * Strictly adheres to the createDesertGame interface contract (Three.js r170 ESM).
 * Designed for buttery 60 FPS on Mac, iPad, and iPhone with zero per-frame GC.
 */

import { createCabInterior } from './cab-interior.js';
import { createEngineBay } from './engine-bay.js';
import { createWalkableStations } from './walkable-interiors.js';
import { createVenueInteriors } from './venue-interiors.js';

const DEFAULT_TOTAL_MILES = 406.2;
const LA_METRO_REG87_PRICE = 5.255;
const START_FUEL_GAL = 2.5;
const SAFETY_FLOOR_GAL = 4.0;
const LOW_FUEL_GUARD_GAL = 0.5;
const PIT_STOP_RADIUS_MILES = 6.0;

// Real 2009 Ford F-150 SuperCab 4x4 (6.5' bed, 144.5" wheelbase) dynamics
const WHEEL_BASE = 3.68;
const FRONT_AXLE_OFFSET = 1.98;
const REAR_AXLE_OFFSET = -1.69;
const TRACK_HALF = 0.86;
const HULL_FRONT_OFFSET = 1.52;
const HULL_REAR_OFFSET = -1.42;
const HULL_RADIUS = 1.08;

// On-foot FPS walker constants
const WALK_EYE_HEIGHT = 1.72;
const WALK_SPEED_MPS = 4.5;
const SPRINT_SPEED_MPS = 7.2;
const WALK_RADIUS = 0.42;
const WALK_PITCH_MIN = -1.22;
const WALK_PITCH_MAX = 1.12;

const MAX_SPEED_MPH = 78;
const REVERSE_MAX_MPH = -18;
const CRUISE_TARGET_MPH = 65;
const MPH_TO_MPS = 0.44704;

const CORRIDOR_SOFT_LIMIT = 128;
const CORRIDOR_HARD_LIMIT = 148;
const DEFAULT_CAMPUS_HALF_SIZE = 198;
const START_APRON_BACK_LIMIT = 72;

const COMPASS_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const FALLBACK_STOPS = [
  { id: 'start', mile: 0, label: 'Studio City Launch', price: null, kind: 'start' },
  {
    id: 'burbank',
    mile: 7.5,
    label: 'Costco #677 Burbank',
    price: 4.839,
    kind: 'gas',
    buy36: 11.0,
    buy26: 11.0,
    note: 'Splash 11–12 gal only! Opens 5:30 AM PT.',
  },
  {
    id: 'palmdesert',
    mile: 128.8,
    label: 'Costco #441 Palm Desert',
    price: 4.159,
    kind: 'gas',
    buy36: 9.2,
    buy26: 9.2,
    note: 'Cheapest CA Reg 87 (-30¢ vs Fontana) + restrooms!',
  },
  {
    id: 'coachella',
    mile: 142.9,
    label: "Love's #207 Coachella",
    price: 4.299,
    kind: 'gas',
    buy36: 8.6,
    buy26: 8.6,
    note: "Love's App + PayPal 5% net $3.989/gal!",
  },
  {
    id: 'boxcanyon',
    mile: 158.0,
    label: 'Box Canyon Rd — CLOSED',
    price: null,
    kind: 'hazard',
    note: 'Cyclone Rachel flood closure — stay on I-10!',
  },
  {
    id: 'border',
    mile: 240.6,
    label: 'Colorado River · AZ State Line',
    price: 3.269,
    kind: 'landmark',
    note: 'Welcome to Arizona! Instant -$1.70+ tax cliff ahead.',
  },
  {
    id: 'quartzsite',
    mile: 257.2,
    label: "Love's #286 Quartzsite (Exit 17)",
    price: 3.099,
    kind: 'gas_crown',
    buy36: 32.0,
    buy26: 22.0,
    note: 'FILL 100% FULL! Pure Reg 87 — skip Pilot [E15]!',
  },
  {
    id: 'wickenburg',
    mile: 349.8,
    label: 'Historic Wickenburg (US-60)',
    price: null,
    kind: 'scenic',
    note: 'Wide-open Sonoran saguaro country (+$4.38 vs I-10). Coffee stop only!',
  },
  {
    id: 'phoenix',
    mile: 406.2,
    label: 'Phoenix Venues & Basecamp',
    price: null,
    kind: 'finish',
    note: 'Central Station 8\'2" (BOOKED) · PCC · Sonesta · Rally III!',
  },
];

const QUICK_JUMP_MILES = {
  1: 0.0,
  2: 7.5,
  3: 128.8,
  4: 240.6,
  5: 257.2,
  6: 349.8,
  7: 406.2,
};

const VALID_MODES = new Set(['cruise', 'drive', 'walk', 'orbit', 'overview']);
const VALID_VIEWS = new Set(['chase', 'cab', 'hood', 'orbit', 'bird', 'walk', 'engine']);
const CAMERA_CYCLE_ORDER = ['chase', 'cab', 'hood', 'orbit', 'bird'];

const DEFAULT_CAB_LOOK_PRESETS = {
  windshield: { yaw: 0, pitch: -0.05 },
  radio: { yaw: -0.46, pitch: -0.26 },
  map: { yaw: -1.18, pitch: -0.46 },
  plan: { yaw: -0.82, pitch: -0.52 },
  fuel_phone: { yaw: -0.28, pitch: -0.14 },
  visor_pass: { yaw: -0.04, pitch: 0.34 },
  glovebox: { yaw: -0.82, pitch: -0.26 },
  hood_latch: { yaw: 0.45, pitch: -0.65 },
};

const CAB_YAW_MIN = -1.45;
const CAB_YAW_MAX = 1.25;
const CAB_PITCH_MIN = -0.68;
const CAB_PITCH_MAX = 0.48;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function easeInOutCubic(t) {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function dampFactor(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Compass bearing from heading (0 = +Z South, PI/2 = +X East, PI = -Z North, -PI/2 = -X West).
 * Returns { headingDeg: 0..359 (0°=N(-Z), 90°=E(+X), 180°=S(+Z), 270°=W(-X)), compassDir }.
 */
function computeCompassFromHeading(headingRad) {
  const fx = Math.sin(headingRad);
  const fz = Math.cos(headingRad);
  const rawDeg = (Math.atan2(fx, -fz) * 180) / Math.PI;
  const headingDeg = ((Math.round(rawDeg) % 360) + 360) % 360;
  const idx = Math.floor(((headingDeg + 22.5) % 360) / 45) % 8;
  return { headingDeg, compassDir: COMPASS_DIRS[idx] };
}

function toVector3(THREE, value, fallback = null) {
  if (!value) {
    return fallback ? fallback.clone() : new THREE.Vector3();
  }
  if (value.isVector3) return value.clone();
  if (Array.isArray(value) && value.length >= 3) {
    return new THREE.Vector3(Number(value[0]) || 0, Number(value[1]) || 0, Number(value[2]) || 0);
  }
  if (typeof value === 'object' && 'x' in value) {
    return new THREE.Vector3(Number(value.x) || 0, Number(value.y) || 0, Number(value.z) || 0);
  }
  return fallback ? fallback.clone() : new THREE.Vector3();
}

function formatTripClock(mile, totalMiles) {
  const progress = clamp(mile / Math.max(1, totalMiles), 0, 1);
  const inArizona = mile >= 240.6;
  const elapsedMinutes = Math.round(progress * 435);
  const baseMinutes = 6 * 60 + 30 + elapsedMinutes + (inArizona ? 60 : 0);
  const totalMinsDay = ((baseMinutes % 1440) + 1440) % 1440;
  const hour24 = Math.floor(totalMinsDay / 60);
  const mins = totalMinsDay % 60;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const mm = mins < 10 ? `0${mins}` : `${mins}`;
  return `${hour12}:${mm} ${ampm} ${inArizona ? 'MST' : 'PT'}`;
}

function getBiomeLabel(mile) {
  if (mile < 6.4) return 'Studio City · US-101 Launch';
  if (mile < 16) return 'Burbank · Costco #677';
  if (mile < 58) return 'San Gabriel Foothills · I-210 E';
  if (mile < 108) return 'San Gorgonio Pass · Windmills';
  if (mile < 150) return 'Coachella Valley · Palm Desert';
  if (mile < 185) return 'Mecca Hills · I-10 Desert Corridor';
  if (mile < 236) return 'Chuckwalla Valley · Mojave Crossing';
  if (mile < 248) return 'Colorado River · AZ State Line';
  if (mile < 274) return "Quartzsite · Love's $3.099";
  if (mile < 332) return 'Scenic US-60 · Sonoran Saguaros';
  if (mile < 366) return 'Historic Wickenburg · US-60';
  if (mile < 398) return 'Phoenix Valley Approach';
  return 'Downtown Phoenix · Free-Roam';
}

function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = (target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
}

function detectMobileDevice() {
  if (typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  return /iPhone|iPad|iPod|Android/i.test(ua) || coarse || window.innerWidth < 820;
}

/**
 * Procedural HDR Southwest Sky/Ground PMREM Environment Maps (Day + Phoenix Twilight).
 */
function createSouthwestPbrEnvironments(THREE, renderer) {
  if (!THREE || typeof THREE.PMREMGenerator !== 'function' || !renderer || !renderer.capabilities) {
    return null;
  }

  let pmrem = null;
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    if (typeof pmrem.compileCubemapShader === 'function') {
      pmrem.compileCubemapShader();
    }

    const vertexShader = /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;

    const fragmentShader = /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uNadir;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uCityAccentA;
      uniform vec3 uCityAccentB;
      uniform float uTwilight;
      varying vec3 vWorldDir;

      void main() {
        vec3 d = normalize(vWorldDir);
        float y = d.y;
        float az = atan(d.z, d.x);

        vec3 col;
        if (y >= 0.0) {
          float hBlend = pow(1.0 - clamp(y, 0.0, 1.0), 3.4);
          float zBlend = smoothstep(0.08, 0.85, y);
          col = mix(uMidSky, uZenith, zBlend);
          col = mix(col, uHorizon, hBlend);

          float cloudBand = exp(-pow((y - 0.34) * 5.2, 2.0));
          float wisps = 0.5 + 0.5 * sin(az * 5.0 + y * 14.0) * cos(az * 9.0 - y * 8.0);
          col += mix(vec3(0.24, 0.23, 0.21), vec3(0.22, 0.10, 0.14), uTwilight) * cloudBand * wisps * 0.65;

          float skyStrip = exp(-pow((y - 0.56) * 6.0, 2.0)) * (0.55 + 0.45 * cos(az - 2.2));
          col += mix(vec3(0.22, 0.34, 0.52), vec3(0.08, 0.12, 0.26), uTwilight) * skyStrip;
        } else {
          float gBlend = smoothstep(0.0, 0.55, -y);
          float hGlow = exp(-pow((-y) * 9.0, 2.0));
          col = mix(uGround, uNadir, gBlend);
          col = mix(col, uHorizon * 0.62, hGlow);
        }

        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float corona = pow(sunDot, 10.0) * 0.55 + pow(sunDot, 48.0) * 1.15;
        float disc = smoothstep(0.9965, 0.9992, sunDot) * 4.4;
        col += uSunColor * (corona + disc);

        if (uTwilight > 0.01) {
          float band = exp(-pow((y - 0.03) * 14.0, 2.0));
          float pulseA = pow(max(0.0, sin(az * 12.0 + 0.5)), 6.0);
          float pulseB = pow(max(0.0, cos(az * 17.0 - 0.9)), 6.0);
          col += (uCityAccentA * pulseA + uCityAccentB * pulseB) * band * uTwilight * 1.35;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const sphereGeo = new THREE.SphereGeometry(40, 32, 20);

    function bakePreset(uniformValues) {
      const envScene = new THREE.Scene();
      const mat = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uZenith: { value: new THREE.Color(...uniformValues.zenith) },
          uMidSky: { value: new THREE.Color(...uniformValues.midSky) },
          uHorizon: { value: new THREE.Color(...uniformValues.horizon) },
          uGround: { value: new THREE.Color(...uniformValues.ground) },
          uNadir: { value: new THREE.Color(...uniformValues.nadir) },
          uSunDir: { value: new THREE.Vector3(...uniformValues.sunDir).normalize() },
          uSunColor: { value: new THREE.Color(...uniformValues.sunColor) },
          uCityAccentA: { value: new THREE.Color(...uniformValues.cityA) },
          uCityAccentB: { value: new THREE.Color(...uniformValues.cityB) },
          uTwilight: { value: uniformValues.twilight },
        },
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      envScene.add(mesh);
      const rt = pmrem.fromScene(envScene, 0.025);
      mat.dispose();
      return rt;
    }

    const dayRT = bakePreset({
      zenith: [0.16, 0.44, 0.94],
      midSky: [0.46, 0.76, 1.06],
      horizon: [1.38, 1.08, 0.78],
      ground: [0.62, 0.41, 0.27],
      nadir: [0.22, 0.16, 0.13],
      sunDir: [0.55, 0.46, 0.69],
      sunColor: [1.35, 1.15, 0.86],
      cityA: [0, 0, 0],
      cityB: [0, 0, 0],
      twilight: 0.0,
    });

    const twilightRT = bakePreset({
      zenith: [0.06, 0.09, 0.25],
      midSky: [0.22, 0.16, 0.36],
      horizon: [1.22, 0.56, 0.34],
      ground: [0.18, 0.14, 0.16],
      nadir: [0.07, 0.06, 0.09],
      sunDir: [-0.74, 0.15, 0.65],
      sunColor: [1.32, 0.58, 0.32],
      cityA: [1.05, 0.68, 0.28],
      cityB: [0.26, 0.82, 0.98],
      twilight: 1.0,
    });

    sphereGeo.dispose();

    return {
      dayTexture: dayRT.texture,
      twilightTexture: twilightRT.texture,
      dispose() {
        dayRT.dispose();
        twilightRT.dispose();
        pmrem.dispose();
      },
    };
  } catch {
    if (pmrem && typeof pmrem.dispose === 'function') {
      try {
        pmrem.dispose();
      } catch {}
    }
    return null;
  }
}

/**
 * Procedural WebAudio 5.4L Triton V8 Rumble + Desert Wind + Live Fuel Pump + Auto-Shutoff Clunk +
 * QR Gate Beep + E15 Warning Buzz + Subtle Footstep SFX.
 */
function createDesertAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let v8Gain = null;
  let v8Filter = null;
  let oscPrimary = null;
  let oscSub = null;
  let oscBurble = null;
  let lfo = null;
  let lfoGain = null;
  let windGain = null;
  let windFilter = null;
  let pumpGain = null;
  let pumpFilter = null;
  let enabled = false;
  let initialized = false;

  function createPinkNoiseBuffer(audioCtx, durationSec = 3) {
    const sampleRate = audioCtx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = audioCtx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const output = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  function initGraph() {
    if (initialized) return true;
    const AudioCtx =
      typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return false;

    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.0001;
      masterGain.connect(ctx.destination);

      v8Filter = ctx.createBiquadFilter();
      v8Filter.type = 'lowpass';
      v8Filter.frequency.value = 140;
      v8Filter.Q.value = 1.7;

      v8Gain = ctx.createGain();
      v8Gain.gain.value = 0.24;

      oscPrimary = ctx.createOscillator();
      oscPrimary.type = 'sawtooth';
      oscPrimary.frequency.value = 34;

      oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 17;

      oscBurble = ctx.createOscillator();
      oscBurble.type = 'sawtooth';
      oscBurble.frequency.value = 51;

      const subGain = ctx.createGain();
      subGain.gain.value = 0.65;
      const burbleGain = ctx.createGain();
      burbleGain.gain.value = 0.24;

      lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 6.5;
      lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.04;
      lfo.connect(lfoGain);
      lfoGain.connect(v8Gain.gain);

      oscPrimary.connect(v8Filter);
      oscSub.connect(subGain);
      subGain.connect(v8Filter);
      oscBurble.connect(burbleGain);
      burbleGain.connect(v8Filter);

      v8Filter.connect(v8Gain);
      v8Gain.connect(masterGain);

      oscPrimary.start();
      oscSub.start();
      oscBurble.start();
      lfo.start();

      const noiseBuf = createPinkNoiseBuffer(ctx, 3);

      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = noiseBuf;
      noiseSource.loop = true;

      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 260;
      windFilter.Q.value = 0.72;

      windGain = ctx.createGain();
      windGain.gain.value = 0.03;

      noiseSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(masterGain);
      noiseSource.start();

      // Continuous gas-pump fluid flow loop (muted unless actively pumping)
      const pumpSource = ctx.createBufferSource();
      pumpSource.buffer = noiseBuf;
      pumpSource.loop = true;

      pumpFilter = ctx.createBiquadFilter();
      pumpFilter.type = 'bandpass';
      pumpFilter.frequency.value = 920;
      pumpFilter.Q.value = 1.9;

      pumpGain = ctx.createGain();
      pumpGain.gain.value = 0.0001;

      pumpSource.connect(pumpFilter);
      pumpFilter.connect(pumpGain);
      pumpGain.connect(masterGain);
      pumpSource.start();

      initialized = true;
      return true;
    } catch {
      return false;
    }
  }

  function setEnabled(nextState) {
    if (nextState) {
      if (!initGraph()) {
        enabled = false;
        return false;
      }
      enabled = true;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.28, now, 0.12);
    } else {
      enabled = false;
      if (ctx && masterGain) {
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
    }
    return enabled;
  }

  function update(speedMph, throttle, offroadDust, isPausedOrVenue, radioPlaying = false, hoodBoost = false, isWalking = false) {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const absSpeed = Math.abs(speedMph);
    const speedRatio = clamp(absSpeed / MAX_SPEED_MPH, 0, 1);
    const load = clamp(throttle, 0, 1);

    // When walking on foot, gently lower V8 to a soft nearby idle
    const venueDuck =
      (isPausedOrVenue ? 0.25 : 1.0) *
      (isWalking ? 0.16 : 1.0) *
      (radioPlaying ? 0.56 : 1.0) *
      (hoodBoost ? 1.25 : 1.0);

    const gearMod =
      absSpeed < 18
        ? (absSpeed / 18) * 18
        : absSpeed < 42
          ? 8 + ((absSpeed - 18) / 24) * 20
          : 14 + ((absSpeed - 42) / 36) * 26;

    const baseFreq = 31 + gearMod + load * (hoodBoost ? 24 : 11);
    oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.08);
    oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
    oscBurble.frequency.setTargetAtTime(baseFreq * 1.496, now, 0.08);
    lfo.frequency.setTargetAtTime(5.5 + speedRatio * 9.5 + (hoodBoost ? load * 8 : 0), now, 0.1);

    const cutoff = 115 + speedRatio * 175 + load * (hoodBoost ? 260 : 165);
    v8Filter.frequency.setTargetAtTime(cutoff, now, 0.09);

    const engineVol = clamp((0.14 + speedRatio * 0.16 + load * 0.14) * venueDuck, 0.01, 0.44);
    v8Gain.gain.setTargetAtTime(engineVol, now, 0.1);

    const windFreq = 210 + speedRatio * 430 + offroadDust * 140;
    const windVol =
      (0.02 + Math.pow(speedRatio, 1.5) * 0.18 + offroadDust * 0.09) *
      (isPausedOrVenue ? 0.65 : 1.0) *
      (isWalking ? 0.4 : 1.0) *
      (radioPlaying ? 0.65 : 1.0);
    windFilter.frequency.setTargetAtTime(windFreq, now, 0.12);
    windGain.gain.setTargetAtTime(windVol, now, 0.12);
  }

  function setPumping(active) {
    if (!initialized || !enabled || !ctx || !pumpGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    pumpGain.gain.cancelScheduledValues(now);
    pumpGain.gain.setTargetAtTime(active ? 0.22 : 0.0001, now, 0.08);
  }

  function playPumpShutoff() {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      // Mechanical auto-shutoff nozzle CLUNK (punchy low-mid thud)
      const clunkOsc = ctx.createOscillator();
      const clunkGain = ctx.createGain();
      clunkOsc.type = 'triangle';
      clunkOsc.frequency.setValueAtTime(165, now);
      clunkOsc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
      clunkGain.gain.setValueAtTime(0.32, now);
      clunkGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      clunkOsc.connect(clunkGain);
      clunkGain.connect(masterGain);
      clunkOsc.start(now);
      clunkOsc.stop(now + 0.12);

      // Satisfying completion chime right after the clunk
      playRefuelChime(0.12);
    } catch {}
  }

  function playRefuelChime(delaySec = 0) {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime + delaySec;
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const start = now + idx * 0.075;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.16, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(start);
        osc.stop(start + 0.36);
      });
    } catch {}
  }

  function playGateBeep() {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      [880, 1174.66].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = now + idx * 0.11;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.18, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(start);
        osc.stop(start + 0.15);
      });
    } catch {}
  }

  function playWarningBeep() {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      [210, 185].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        const start = now + idx * 0.16;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.18, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(start);
        osc.stop(start + 0.15);
      });
    } catch {}
  }

  function playFootstep(surface = 'lot') {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const isSoft = surface === 'sand' || surface === 'dirt';
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isSoft ? 105 : 148, now);
      osc.frequency.exponentialRampToValueAtTime(isSoft ? 48 : 66, now + 0.055);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch {}
  }

  function setSuspended(suspend) {
    if (!ctx) return;
    if (suspend && ctx.state === 'running') {
      ctx.suspend().catch(() => {});
    } else if (!suspend && enabled && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function dispose() {
    enabled = false;
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
    initialized = false;
  }

  return {
    toggle() {
      return setEnabled(!enabled);
    },
    isEnabled() {
      return enabled;
    },
    update,
    setPumping,
    playPumpShutoff,
    playRefuelChime,
    playGateBeep,
    playWarningBeep,
    playFootstep,
    setSuspended,
    dispose,
  };
}

/**
 * Normalize an AABB collider from venues.colliders, venueInteriors.colliders, stations.colliders, or world.colliders.
 */
function normalizeCollider(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (
    Number.isFinite(raw.minX) &&
    Number.isFinite(raw.maxX) &&
    Number.isFinite(raw.minZ) &&
    Number.isFinite(raw.maxZ)
  ) {
    const minX = Math.min(raw.minX, raw.maxX);
    const maxX = Math.max(raw.minX, raw.maxX);
    const minZ = Math.min(raw.minZ, raw.maxZ);
    const maxZ = Math.max(raw.minZ, raw.maxZ);
    if (maxX - minX > 0.05 && maxZ - minZ > 0.05) {
      return { minX, maxX, minZ, maxZ };
    }
  }
  if (raw.min && raw.max && Number.isFinite(raw.min.x) && Number.isFinite(raw.max.x)) {
    const minX = Math.min(raw.min.x, raw.max.x);
    const maxX = Math.max(raw.min.x, raw.max.x);
    const minZ = Math.min(raw.min.z, raw.max.z);
    const maxZ = Math.max(raw.min.z, raw.max.z);
    if (maxX - minX > 0.05 && maxZ - minZ > 0.05) {
      return { minX, maxX, minZ, maxZ };
    }
  }
  if (
    Number.isFinite(raw.x) &&
    Number.isFinite(raw.z) &&
    Number.isFinite(raw.halfW) &&
    Number.isFinite(raw.halfD)
  ) {
    return {
      minX: raw.x - Math.abs(raw.halfW),
      maxX: raw.x + Math.abs(raw.halfW),
      minZ: raw.z - Math.abs(raw.halfD),
      maxZ: raw.z + Math.abs(raw.halfD),
    };
  }
  return null;
}

export function createDesertGame({
  canvas,
  THREE,
  OrbitControls,
  world,
  truck,
  venues,
  cabInterior = null,
  engineBay: injectedEngineBay = null,
  walkableStations: injectedStations = null,
  venueInteriors: injectedVenueInteriors = null,
  onHudUpdate,
  onPitStop,
  onVenueFocus,
  onCabHover,
  onCabInteract,
  onWalkPrompt,
  onInteractPrompt,
  onWalkInteract,
  onEnginePartHover,
  onEnginePartClick,
  onPumpUpdate,
  onLocationChange,
}) {
  if (!canvas) throw new Error('createDesertGame requires a valid canvas element');
  if (!THREE) throw new Error('createDesertGame requires THREE');

  const isMobile = detectMobileDevice();
  const totalMiles = Number(world?.totalMiles) > 0 ? Number(world.totalMiles) : DEFAULT_TOTAL_MILES;
  const roadWidth = Number(world?.roadWidth) > 0 ? Number(world.roadWidth) : 14;
  const cruiseLaneOffset = roadWidth * 0.21;
  const splineLength =
    world?.spline && typeof world.spline.getLength === 'function'
      ? Math.max(400, world.spline.getLength())
      : 4800;
  const unitsPerMile = splineLength / totalMiles;

  // --- Renderer ---
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // --- Scene ---
  const scene = new THREE.Scene();

  // --- Real PBR Environment Reflections via PMREMGenerator ---
  const pbrEnvs = createSouthwestPbrEnvironments(THREE, renderer);
  if (pbrEnvs) {
    scene.environment = pbrEnvs.dayTexture;
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = 1.06;
    }
  }

  let hasWorldLights = false;
  const targetShadowSize = isMobile ? 1024 : 2048;

  if (world?.group) {
    scene.add(world.group);
    world.group.traverse((obj) => {
      if (obj.isLight) {
        hasWorldLights = true;
        if (obj.isDirectionalLight && obj.castShadow && obj.shadow && obj.shadow.mapSize) {
          const cur = Math.max(obj.shadow.mapSize.width || 0, obj.shadow.mapSize.height || 0);
          if (isMobile && cur > 1024) {
            obj.shadow.mapSize.set(1024, 1024);
          } else if (!isMobile && cur > 0 && cur < 2048) {
            obj.shadow.mapSize.set(targetShadowSize, targetShadowSize);
          }
        }
      }
    });
  }

  if (truck?.group) {
    scene.add(truck.group);
  }
  if (venues?.group) {
    scene.add(venues.group);
  }

  // --- Walkable Photo-Accurate Gas Stations & C-Store Interiors ---
  const stationPads = Array.isArray(world?.stationPads) ? world.stationPads : [];
  let stations = injectedStations || null;
  if (!stations && stationPads.length > 0 && typeof createWalkableStations === 'function') {
    try {
      stations = createWalkableStations(THREE, stationPads);
    } catch {
      stations = null;
    }
  }
  if (stations?.group) {
    scene.add(stations.group);
  }

  // --- Walkable Furnished Phoenix Venue Interiors (All 6 Buildings!) ---
  const venueAnchors = venues?.venueInteriorAnchors || null;
  let venueInteriors = injectedVenueInteriors || null;
  if (!venueInteriors && venueAnchors && typeof createVenueInteriors === 'function') {
    try {
      venueInteriors = createVenueInteriors(THREE, venueAnchors);
    } catch {
      venueInteriors = null;
    }
  }
  if (venueInteriors?.group) {
    scene.add(venueInteriors.group);
  }

  // --- Interactive 3D In-Cab Cockpit (mounted directly inside truck.group) ---
  let cab = cabInterior || null;
  if (!cab && typeof createCabInterior === 'function') {
    try {
      cab = createCabInterior(THREE);
    } catch {
      cab = null;
    }
  }
  if (cab?.group && truck?.group && cab.group.parent !== truck.group) {
    truck.group.add(cab.group);
  }
  if (cab?.group) {
    cab.group.visible = false;
  }
  if (typeof truck?.setCabMode === 'function') {
    truck.setCabMode(false);
  }

  const cabDriverEyeLocal = cab?.driverEyeLocal
    ? toVector3(THREE, cab.driverEyeLocal, new THREE.Vector3(0.42, 1.54, 0.14))
    : new THREE.Vector3(0.42, 1.54, 0.14);
  const cabLookPresets =
    cab?.lookPresets && typeof cab.lookPresets === 'object'
      ? { ...DEFAULT_CAB_LOOK_PRESETS, ...cab.lookPresets }
      : DEFAULT_CAB_LOOK_PRESETS;

  // --- Interactive 3D 2009 5.4L Triton V8 Engine Bay (mounted inside truck.group) ---
  let engineBay = injectedEngineBay || null;
  if (!engineBay && typeof createEngineBay === 'function') {
    try {
      engineBay = createEngineBay(THREE);
    } catch {
      engineBay = null;
    }
  }
  if (engineBay?.group && truck?.group && engineBay.group.parent !== truck.group) {
    truck.group.add(engineBay.group);
  }
  if (engineBay?.group) {
    engineBay.group.visible = false;
  }
  if (typeof truck?.setHoodOpen === 'function') {
    truck.setHoodOpen(false);
  }

  const engineInspectCamLocal = engineBay?.inspectCamLocal
    ? toVector3(THREE, engineBay.inspectCamLocal, new THREE.Vector3(0.0, 2.05, 3.35))
    : new THREE.Vector3(0.0, 2.05, 3.35);
  const engineInspectTargetLocal = engineBay?.inspectTargetLocal
    ? toVector3(THREE, engineBay.inspectTargetLocal, new THREE.Vector3(0.0, 0.96, 1.88))
    : new THREE.Vector3(0.0, 0.96, 1.88);

  // --- Merge highway stops, world.pitStopZones, and stations.pitStopZones ---
  const rawStops = Array.isArray(world?.stops) && world.stops.length > 0 ? world.stops : FALLBACK_STOPS;
  const pitStopZoneMap = new Map();
  const addPitZone = (z, idx) => {
    if (!z || !Number.isFinite(z.x) || !Number.isFinite(z.z)) return;
    if (z.id === 'pilot_e15' || z.kind === 'hazard' || z.kind === 'avoid') return;
    const key = z.id || `zone_${idx}`;
    pitStopZoneMap.set(key, { ...(pitStopZoneMap.get(key) || {}), ...z });
  };
  if (Array.isArray(world?.pitStopZones)) {
    world.pitStopZones.forEach(addPitZone);
  }
  if (Array.isArray(stations?.pitStopZones)) {
    stations.pitStopZones.forEach(addPitZone);
  }
  const pitStopZones = Array.from(pitStopZoneMap.values());

  const gasStopMap = new Map();
  for (let i = 0; i < rawStops.length; i++) {
    const s = rawStops[i];
    if (s && (s.kind === 'gas' || s.kind === 'gas_crown') && Number.isFinite(s.mile)) {
      gasStopMap.set(s.id || `stop_${i}`, { ...s });
    }
  }
  for (let i = 0; i < pitStopZones.length; i++) {
    const z = pitStopZones[i];
    const key = z.id || `zone_${i}`;
    const existing = gasStopMap.get(key);
    gasStopMap.set(key, {
      ...(existing || {}),
      ...z,
      kind: z.kind || existing?.kind || (key === 'quartzsite' ? 'gas_crown' : 'gas'),
      mile: Number.isFinite(z.mile) ? z.mile : existing?.mile ?? 0,
      price: Number.isFinite(z.price) ? z.price : existing?.price ?? 3.999,
    });
  }
  const gasStops = Array.from(gasStopMap.values()).sort((a, b) => a.mile - b.mile);

  const venueList = Array.isArray(venues?.venues) ? venues.venues : [];

  // Unified normalized building/station/interior AABB colliders
  const colliders = [];
  const pushColliders = (list) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i++) {
      const c = normalizeCollider(list[i]);
      if (c) colliders.push(c);
    }
  };
  pushColliders(venues?.colliders);
  pushColliders(venueInteriors?.colliders);
  pushColliders(stations?.colliders);
  pushColliders(world?.colliders);

  // Unified on-foot world interactables tagged with their owner ('station' | 'venueInterior' | 'venue')
  const worldInteractables = [];
  const pushInteractables = (list, source) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item && Number.isFinite(item.x) && Number.isFinite(item.z)) {
        worldInteractables.push({ ...item, _source: source });
      }
    }
  };
  pushInteractables(stations?.interactables, 'station');
  pushInteractables(venueInteriors?.interactables, 'venueInterior');
  pushInteractables(venues?.interactables, 'venue');

  // Fallback lights ONLY if world.group didn't provide any
  if (!hasWorldLights) {
    const hemi = new THREE.HemisphereLight(0xffeedd, 0x8a5b3c, 0.9);
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.8);
    sun.position.set(120, 160, 80);
    sun.castShadow = true;
    sun.shadow.mapSize.set(targetShadowSize, targetShadowSize);
    scene.add(hemi, sun);
  }

  // Coordinate fog gracefully with world-terrain.js
  const worldOwnsFog = Boolean(world?.fog || world?.managesFog || typeof world?.update === 'function');
  let fallbackFog = null;
  if (world?.fog) {
    scene.fog = world.fog;
  } else if (!worldOwnsFog) {
    fallbackFog = new THREE.FogExp2(0xdcb89b, 0.00052);
    scene.fog = fallbackFog;
  }

  // --- Camera & OrbitControls ---
  const EXTERIOR_NEAR = 0.35;
  const CLOSE_NEAR = 0.08;
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, EXTERIOR_NEAR, 6500);
  let controls = null;
  if (typeof OrbitControls === 'function') {
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.068;
    controls.maxPolarAngle = Math.PI * 0.475;
    controls.minPolarAngle = 0.08;
    controls.minDistance = 4.5;
    controls.maxDistance = 240;
    controls.rotateSpeed = isMobile ? 0.72 : 0.85;
    controls.zoomSpeed = 0.9;
    controls.enablePan = false;
    controls.enabled = false;
    controls.addEventListener('start', () => {
      if (controls) controls.autoRotate = false;
    });
  }

  // --- Pre-allocated Reusable Math Temporaries (Zero GC in Animation Loop) ---
  const WORLD_UP = new THREE.Vector3(0, 1, 0);
  const tmpPos = new THREE.Vector3();
  const tmpForward = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpTruckPos = new THREE.Vector3();
  const tmpPrevTruckPos = new THREE.Vector3();
  const tmpDeltaTruckPos = new THREE.Vector3();
  const tmpTruckForward = new THREE.Vector3(1, 0, 0);
  const tmpTruckLeft = new THREE.Vector3(0, 0, -1);
  const tmpTruckRight = new THREE.Vector3(0, 0, 1);
  const tmpTruckUp = new THREE.Vector3(0, 1, 0);
  const tmpBasisMat = new THREE.Matrix4();
  const tmpBaseQuat = new THREE.Quaternion();
  const tmpDesiredCamPos = new THREE.Vector3();
  const tmpDesiredLook = new THREE.Vector3();
  const tmpCurrentLook = new THREE.Vector3();
  const tmpLookDir = new THREE.Vector3();
  const tmpChaseFwd = new THREE.Vector3();
  const tmpChaseRight = new THREE.Vector3();
  const tmpCabEyeWorld = new THREE.Vector3();
  const tmpCabLocalTarget = new THREE.Vector3();
  const tmpCabWorldTarget = new THREE.Vector3();
  const tmpCabCamUp = new THREE.Vector3(0, 1, 0);
  const tmpPlayerWorldPos = new THREE.Vector3();
  const tmpFuelPortWorld = new THREE.Vector3();
  const tmpSkyFogColor = new THREE.Color();

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  const FOG_COLORS = [
    new THREE.Color(0xe6b599),
    new THREE.Color(0xbad6e0),
    new THREE.Color(0xd98752),
    new THREE.Color(0x1f2238),
  ];

  // --- Audio Engine ---
  const audio = createDesertAudioEngine();

  // --- Spline Pre-Sampled Lookup Table (Fast O(1) Local + Exact Segment Projection) ---
  const SPLINE_LUT_STEPS = 600;
  const splineLUT = new Array(SPLINE_LUT_STEPS + 1);
  let lastNearestLutIdx = 0;

  function sampleWorldAtMile(mile) {
    const clampedMile = clamp(mile, 0, totalMiles);
    const t =
      typeof world?.getTFromMile === 'function'
        ? clamp(world.getTFromMile(clampedMile), 0, 1)
        : clamp(clampedMile / totalMiles, 0, 1);

    if (typeof world?.getPointAtMile === 'function') {
      const sample = world.getPointAtMile(clampedMile);
      if (sample && sample.pos) {
        tmpPos.copy(sample.pos);
        if (sample.tangent && sample.tangent.lengthSq() > 1e-8) {
          tmpForward.copy(sample.tangent).normalize();
        } else {
          tmpForward.set(1, 0, 0);
        }
        tmpRight.crossVectors(tmpForward, WORLD_UP);
        if (tmpRight.lengthSq() < 1e-6) {
          tmpRight.set(0, 0, 1);
        } else {
          tmpRight.normalize();
        }
        tmpUp.crossVectors(tmpRight, tmpForward).normalize();
        return {
          pos: tmpPos,
          forward: tmpForward,
          right: tmpRight,
          up: tmpUp,
          t: Number.isFinite(sample.t) ? clamp(sample.t, 0, 1) : t,
        };
      }
    }

    if (world?.spline && typeof world.spline.getPointAt === 'function') {
      world.spline.getPointAt(t, tmpPos);
      world.spline.getTangentAt(t, tmpForward).normalize();
    } else {
      tmpPos.set(t * 4800, 0, 0);
      tmpForward.set(1, 0, 0);
    }

    tmpRight.crossVectors(tmpForward, WORLD_UP);
    if (tmpRight.lengthSq() < 1e-6) {
      tmpRight.set(0, 0, 1);
    } else {
      tmpRight.normalize();
    }
    tmpUp.crossVectors(tmpRight, tmpForward).normalize();
    return { pos: tmpPos, forward: tmpForward, right: tmpRight, up: tmpUp, t };
  }

  for (let i = 0; i <= SPLINE_LUT_STEPS; i++) {
    const m = (i / SPLINE_LUT_STEPS) * totalMiles;
    const s = sampleWorldAtMile(m);
    splineLUT[i] = {
      mile: m,
      t: s.t,
      x: s.pos.x,
      y: s.pos.y,
      z: s.pos.z,
      fx: s.forward.x,
      fy: s.forward.y,
      fz: s.forward.z,
      rx: s.right.x,
      rz: s.right.z,
    };
  }

  const hubOrigin = world?.phoenixHubOrigin
    ? toVector3(THREE, world.phoenixHubOrigin)
    : new THREE.Vector3(
        splineLUT[SPLINE_LUT_STEPS].x,
        splineLUT[SPLINE_LUT_STEPS].y,
        splineLUT[SPLINE_LUT_STEPS].z
      );
  const campusHalfSize =
    Number(world?.phoenixPlateauHalfSize) > 40
      ? Number(world.phoenixPlateauHalfSize) - 10
      : Number(world?.campusHalfSize) > 40
        ? Number(world.campusHalfSize) - 10
        : DEFAULT_CAMPUS_HALF_SIZE;

  const startLut = splineLUT[0];
  const startHorizLen = Math.hypot(startLut.fx, startLut.fz) || 1;
  const startDirX = startLut.fx / startHorizLen;
  const startDirZ = startLut.fz / startHorizLen;

  // Static Mini-Map Landmark Blips (Gas Stations + Phoenix Venues, with crisp GTA radar codes!)
  const RADAR_SHORT_LABELS = {
    burbank: 'GAS',
    palmdesert: 'GAS',
    coachella: 'LOV',
    quartzsite: 'LOV',
    pilot_e15: 'E15',
    pcc: 'PCC',
    garage: '8\'2',
    sonesta: 'SON',
    hie: 'HIE',
    rally: 'III',
    nightlife: 'BAR',
  };
  const staticRadarBlips = [];
  for (let i = 0; i < stationPads.length; i++) {
    const p = stationPads[i];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
      staticRadarBlips.push({
        id: p.id,
        label: RADAR_SHORT_LABELS[p.id] || 'GAS',
        fullLabel: p.label || p.id,
        kind: p.id === 'pilot_e15' ? 'hazard' : p.id === 'quartzsite' ? 'gas_crown' : p.kind || 'gas',
        x: p.x,
        z: p.z,
      });
    }
  }
  if (staticRadarBlips.length === 0) {
    for (let i = 0; i < pitStopZones.length; i++) {
      const z = pitStopZones[i];
      staticRadarBlips.push({
        id: z.id,
        label: RADAR_SHORT_LABELS[z.id] || 'GAS',
        fullLabel: z.label || z.id,
        kind: z.id === 'quartzsite' ? 'gas_crown' : z.kind || 'gas',
        x: z.x,
        z: z.z,
      });
    }
  }
  for (let i = 0; i < venueList.length; i++) {
    const v = venueList[i];
    if (v && v.id !== 'truck' && v.target) {
      const tv = toVector3(THREE, v.target, hubOrigin);
      staticRadarBlips.push({
        id: v.id,
        label: RADAR_SHORT_LABELS[v.id] || (v.id || 'PHX').slice(0, 3).toUpperCase(),
        fullLabel: v.name || v.id,
        kind:
          v.id === 'rally'
            ? 'rally'
            : v.id === 'garage'
              ? 'garage'
              : v.id === 'pcc'
                ? 'pcc'
                : 'venue',
        x: tv.x,
        z: tv.z,
      });
    }
  }

  const nearestResult = {
    mile: 0,
    t: 0,
    x: 0,
    y: 0,
    z: 0,
    fx: 1,
    fy: 0,
    fz: 0,
    rx: 0,
    rz: 1,
    signedLat: 0,
    distToRoad: 0,
    idx: 0,
  };

  function findNearestSplineSample(x, z, forceFullScan = false) {
    let bestIdx = lastNearestLutIdx;
    let bestDistSq = Infinity;

    if (!forceFullScan) {
      const lo = Math.max(0, lastNearestLutIdx - 22);
      const hi = Math.min(SPLINE_LUT_STEPS, lastNearestLutIdx + 22);
      for (let i = lo; i <= hi; i++) {
        const pt = splineLUT[i];
        const dx = x - pt.x;
        const dz = z - pt.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }

    if (forceFullScan || bestDistSq > 220 * 220) {
      bestDistSq = Infinity;
      for (let i = 0; i <= SPLINE_LUT_STEPS; i++) {
        const pt = splineLUT[i];
        const dx = x - pt.x;
        const dz = z - pt.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }

    lastNearestLutIdx = bestIdx;

    let segA = splineLUT[bestIdx];
    let segB = splineLUT[bestIdx];
    let bestU = 0;
    let bestSegDistSq = Infinity;

    const testSegment = (iA, iB) => {
      if (iA < 0 || iB > SPLINE_LUT_STEPS) return;
      const a = splineLUT[iA];
      const b = splineLUT[iB];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      const u = lenSq > 1e-8 ? clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1) : 0;
      const px = a.x + abx * u;
      const pz = a.z + abz * u;
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d2 < bestSegDistSq) {
        bestSegDistSq = d2;
        segA = a;
        segB = b;
        bestU = u;
      }
    };

    testSegment(bestIdx - 1, bestIdx);
    testSegment(bestIdx, bestIdx + 1);

    const sx = lerp(segA.x, segB.x, bestU);
    const sy = lerp(segA.y, segB.y, bestU);
    const sz = lerp(segA.z, segB.z, bestU);
    let fx = lerp(segA.fx, segB.fx, bestU);
    let fy = lerp(segA.fy, segB.fy, bestU);
    let fz = lerp(segA.fz, segB.fz, bestU);
    const fLen = Math.hypot(fx, fy, fz) || 1;
    fx /= fLen;
    fy /= fLen;
    fz /= fLen;

    let rx = -fz;
    let rz = fx;
    const rLen = Math.hypot(rx, rz) || 1;
    rx /= rLen;
    rz /= rLen;

    const dx = x - sx;
    const dz = z - sz;
    const signedLat = dx * rx + dz * rz;

    nearestResult.mile = lerp(segA.mile, segB.mile, bestU);
    nearestResult.t = lerp(segA.t, segB.t, bestU);
    nearestResult.x = sx;
    nearestResult.y = sy;
    nearestResult.z = sz;
    nearestResult.fx = fx;
    nearestResult.fy = fy;
    nearestResult.fz = fz;
    nearestResult.rx = rx;
    nearestResult.rz = rz;
    nearestResult.signedLat = signedLat;
    nearestResult.distToRoad = Math.sqrt(bestSegDistSq);
    nearestResult.idx = bestIdx;
    return nearestResult;
  }

  function isInsidePhoenixCampus(x, z, margin = 0) {
    const limit = campusHalfSize + margin;
    return Math.abs(x - hubOrigin.x) <= limit && Math.abs(z - hubOrigin.z) <= limit;
  }

  function getGroundYSafe(x, z, fallbackY = 0) {
    if (typeof world?.getGroundY === 'function') {
      const y = world.getGroundY(x, z);
      if (Number.isFinite(y)) return y;
    }
    const near = findNearestSplineSample(x, z);
    return Number.isFinite(near.y) ? near.y : fallbackY;
  }

  function getSurfaceTypeSafe(x, z) {
    if (typeof world?.getSurfaceType === 'function') {
      const s = world.getSurfaceType(x, z);
      if (typeof s === 'string' && s.length > 0) return s;
    }
    if (isInsidePhoenixCampus(x, z, -8)) return 'lot';
    const near = findNearestSplineSample(x, z);
    if (near.distToRoad <= roadWidth * 0.48) return 'asphalt';
    for (let i = 0; i < pitStopZones.length; i++) {
      const pz = pitStopZones[i];
      const r = Math.max(Number(pz.radius) || 18, 22);
      if (Math.hypot(x - pz.x, z - pz.z) <= r) return 'lot';
    }
    return near.mile < 55 ? 'dirt' : 'sand';
  }

  /**
   * Computes crisp GTA-6 Location Title Card strings for current world position.
   */
  function resolveCurrentLocation(px, pz, mile) {
    // 1. Check proximity to specific photo-accurate gas stations (<= 30m — actual station pad only!)
    for (let i = 0; i < stationPads.length; i++) {
      const p = stationPads[i];
      if (!p || !Number.isFinite(p.x)) continue;
      if (Math.hypot(px - p.x, pz - p.z) <= 30) {
        if (p.id === 'pilot_e15') {
          return {
            kicker: 'FUEL HAZARD · EXIT 17 NORTH',
            title: 'PILOT #328 QUARTZSITE — [E15] AVOID',
            sub: "15% Ethanol — Skip! Cross Exit 17 to Love's #286",
          };
        }
        const priceTxt = Number.isFinite(p.price) ? `Regular 87 · $${p.price.toFixed(3)}` : 'Fuel & Rest Stop';
        return {
          kicker: `PIT STOP · MI ${(Number(p.mile) || mile).toFixed(1)}`,
          title: (p.label || p.id).toUpperCase(),
          sub: p.note || priceTxt,
        };
      }
    }

    // 2. Check proximity to Phoenix venues (<= 46m)
    if (isInsidePhoenixCampus(px, pz, 10)) {
      let bestV = null;
      let bestD = 46;
      for (let i = 0; i < venueList.length; i++) {
        const v = venueList[i];
        if (!v || v.id === 'truck' || !v.target) continue;
        const tv = toVector3(THREE, v.target, hubOrigin);
        const d = Math.hypot(px - tv.x, pz - tv.z);
        if (d < bestD) {
          bestD = d;
          bestV = v;
        }
      }
      if (bestV) {
        return {
          kicker: bestV.badge || 'PHOENIX CAMPUS',
          title: (bestV.name || bestV.id).toUpperCase(),
          sub: bestV.subtitle || bestV.bearingNote || 'Downtown Phoenix Campus',
        };
      }
    }

    return {
      kicker: mile >= 240.6 ? 'ARIZONA · MST' : 'CALIFORNIA · PT',
      title: getBiomeLabel(mile).toUpperCase(),
      sub: `Mile ${mile.toFixed(1)} / ${totalMiles.toFixed(1)}`,
    };
  }

  // --- Core Simulation State ---
  const state = {
    mile: 0.0,
    truckX: 0,
    truckY: 0,
    truckZ: 0,
    truckHeading: Math.PI / 2,
    speedMps: 44.0 * MPH_TO_MPS,
    speedMph: 44.0,
    steerAngle: 0,
    reversing: false,
    pitchRad: 0,
    rollRad: 0,
    surfaceType: 'asphalt',
    headingDeg: 90,
    compassDir: 'E',
    fuelGal: START_FUEL_GAL,
    tankCap: 36,
    mpg: 14,
    mode: 'cruise', // 'cruise' | 'drive' | 'walk' | 'orbit' | 'overview'
    cameraView: 'chase', // 'chase' | 'cab' | 'hood' | 'orbit' | 'bird' | 'walk' | 'engine'
    activeStop: null,
    totalSpent: 0,
    savedVsLa: 0,
    activeVenueId: null,
    throttle: 0.4,
    braking: false,
    offroadDust: 0,
    roadPitch: 0,
    isNight: false,
    effectiveSkyT: 0,
    arrivedAtPhoenix: false,
    oilChecked: false,
    lovesAppActive: false,
    hoodOpen: false,
    walkX: 0,
    walkY: 0,
    walkZ: 0,
    walkYaw: Math.PI / 2,
    walkPitch: -0.04,
    walkVelX: 0,
    walkVelZ: 0,
    walkBobPhase: 0,
    walkBobY: 0,
    activeInteractable: null,
    locationTitle: 'STUDIO CITY · US-101 LAUNCH',
    locationSub: 'Mile 0.0 / 406.2',
  };

  let chaseHeading = state.truckHeading;
  let preWalkView = 'chase';
  let preEngineMode = 'drive';
  let preEngineView = 'chase';
  let engineBayHideTimer = 0;
  let engineRevThrottle = 0;
  let lastReportedInteractKey = null;
  let lastReportedLocationTitle = null;
  let lastWalkStepCycle = 0;

  // Cab first-person look state
  const cabLook = {
    yaw: cabLookPresets.windshield.yaw,
    pitch: cabLookPresets.windshield.pitch,
    targetYaw: cabLookPresets.windshield.yaw,
    targetPitch: cabLookPresets.windshield.pitch,
    animating: false,
    hoveredId: null,
    headBounceY: 0,
  };

  // Engine bay hover state
  const engineInspectState = {
    hoveredPartId: null,
  };

  // Unified pointer drag tracker for Cab look, Walk 360° look, and Engine Bay click vs orbit drag
  const pointerDrag = {
    active: false,
    kind: null,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    totalMoved: 0,
  };

  // Real-time 3D Fuel Pump Animation State (drives BOTH fuel gauge AND 3D dispenser LCD/hose!)
  const fuelAnim = {
    active: false,
    elapsed: 0,
    duration: 1.6,
    fromGal: START_FUEL_GAL,
    toGal: START_FUEL_GAL,
    addGal: 0,
    unitPrice: 3.099,
    stationId: null,
    physicalPump: false,
  };

  const refueledStopIds = new Set();
  let lastReportedStopKey = null;

  // Input State (Keyboard + Mobile Touch)
  const keys = {
    up: false,
    down: false,
    left: false,
    right: false,
    space: false,
    shift: false,
  };
  const touchKeys = {
    up: false,
    down: false,
    left: false,
    right: false,
  };

  // Camera Transition Director State
  const camTransition = {
    active: false,
    elapsed: 0,
    duration: 1.0,
    arcLift: 0,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    fromFov: 54,
    toFov: 54,
    onComplete: null,
  };

  let overviewCache = null;

  function computeOverviewBounds() {
    if (overviewCache) return overviewCache;
    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    for (let i = 0; i <= SPLINE_LUT_STEPS; i += 12) {
      const p = splineLUT[i];
      min.set(Math.min(min.x, p.x), Math.min(min.y, p.y), Math.min(min.z, p.z));
      max.set(Math.max(max.x, p.x), Math.max(max.y, p.y), Math.max(max.z, p.z));
    }
    if (!Number.isFinite(min.x)) {
      min.set(0, 0, -200);
      max.set(4800, 50, 200);
    }
    const center = min.clone().add(max).multiplyScalar(0.5);
    const span = Math.max(400, min.distanceTo(max));
    const camPos = center
      .clone()
      .add(new THREE.Vector3(-span * 0.22, span * 0.34, span * 0.46));
    overviewCache = { center, span, camPos };
    return overviewCache;
  }

  // --- 4-Wheel Continuous Terrain Grounding & Truck Transform ---
  function updateTruckGroundingAndTransform(dt, snap = false) {
    const fx = Math.sin(state.truckHeading);
    const fz = Math.cos(state.truckHeading);
    const lx = Math.cos(state.truckHeading);
    const lz = -Math.sin(state.truckHeading);

    const x = state.truckX;
    const z = state.truckZ;

    const yC = getGroundYSafe(x, z, state.truckY);
    const yFL = getGroundYSafe(x + fx * FRONT_AXLE_OFFSET + lx * TRACK_HALF, z + fz * FRONT_AXLE_OFFSET + lz * TRACK_HALF, yC);
    const yFR = getGroundYSafe(x + fx * FRONT_AXLE_OFFSET - lx * TRACK_HALF, z + fz * FRONT_AXLE_OFFSET - lz * TRACK_HALF, yC);
    const yRL = getGroundYSafe(x + fx * REAR_AXLE_OFFSET + lx * TRACK_HALF, z + fz * REAR_AXLE_OFFSET + lz * TRACK_HALF, yC);
    const yRR = getGroundYSafe(x + fx * REAR_AXLE_OFFSET - lx * TRACK_HALF, z + fz * REAR_AXLE_OFFSET - lz * TRACK_HALF, yC);

    const yAvg = 0.25 * (yFL + yFR + yRL + yRR);
    const targetY = Math.max(yAvg, yC - 0.03);

    const yFront = 0.5 * (yFL + yFR);
    const yRear = 0.5 * (yRL + yRR);
    const yLeft = 0.5 * (yFL + yRL);
    const yRight = 0.5 * (yFR + yRR);

    const targetPitch = clamp(Math.atan2(yFront - yRear, WHEEL_BASE), -0.36, 0.36);
    const targetRoll = clamp(Math.atan2(yLeft - yRight, TRACK_HALF * 2), -0.28, 0.28);

    if (snap) {
      state.truckY = targetY;
      state.pitchRad = targetPitch;
      state.rollRad = targetRoll;
    } else {
      state.truckY = lerp(state.truckY, targetY, dampFactor(24, dt));
      state.pitchRad = lerp(state.pitchRad, targetPitch, dampFactor(16, dt));
      state.rollRad = lerp(state.rollRad, targetRoll, dampFactor(16, dt));
    }

    state.roadPitch = state.pitchRad;

    const activeHeading = state.mode === 'walk' ? state.walkYaw : state.truckHeading;
    const compass = computeCompassFromHeading(activeHeading);
    state.headingDeg = compass.headingDeg;
    state.compassDir = compass.compassDir;

    const dyPitch = Math.tan(state.pitchRad) * WHEEL_BASE;
    const dyRoll = Math.tan(state.rollRad) * (TRACK_HALF * 2);

    tmpTruckForward.set(fx * WHEEL_BASE, dyPitch, fz * WHEEL_BASE).normalize();
    tmpTruckLeft.set(lx * (TRACK_HALF * 2), dyRoll, lz * (TRACK_HALF * 2));
    tmpTruckUp.crossVectors(tmpTruckForward, tmpTruckLeft);
    if (tmpTruckUp.lengthSq() < 1e-6 || tmpTruckUp.y < 0.1) {
      tmpTruckUp.set(0, 1, 0);
    } else {
      tmpTruckUp.normalize();
    }
    tmpTruckLeft.crossVectors(tmpTruckUp, tmpTruckForward).normalize();
    tmpTruckRight.copy(tmpTruckLeft).negate();

    tmpTruckPos.set(state.truckX, state.truckY, state.truckZ);

    if (truck?.group) {
      truck.group.position.copy(tmpTruckPos);
      tmpBasisMat.makeBasis(tmpTruckLeft, tmpTruckUp, tmpTruckForward);
      tmpBaseQuat.setFromRotationMatrix(tmpBasisMat);
      truck.group.quaternion.copy(tmpBaseQuat);
    }
  }

  function getTruckFuelPortWorldPos(out) {
    // 2009 F-150 driver-side (+X) fuel filler door behind SuperCab
    if (truck?.group) {
      truck.group.updateMatrixWorld(true);
      out.set(0.98, 1.08, -1.05);
      truck.group.localToWorld(out);
      return out;
    }
    const fx = Math.sin(state.truckHeading);
    const fz = Math.cos(state.truckHeading);
    const lx = Math.cos(state.truckHeading);
    const lz = -Math.sin(state.truckHeading);
    return out.set(
      state.truckX + lx * 0.98 - fx * 1.05,
      state.truckY + 1.08,
      state.truckZ + lz * 0.98 - fz * 1.05
    );
  }

  // --- Collision Helpers (Vehicle 2-Circle Hull & On-Foot Circle vs AABBs) ---
  function testCircleCollision(cx, cz, radius) {
    if (colliders.length === 0) return false;
    const rSq = radius * radius;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      const qx = clamp(cx, box.minX, box.maxX);
      const qz = clamp(cz, box.minZ, box.maxZ);
      const dx = cx - qx;
      const dz = cz - qz;
      if (dx * dx + dz * dz < rSq) return true;
    }
    return false;
  }

  function testPointHullCollision(x, z, heading, extraMargin = 0) {
    if (colliders.length === 0) return false;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const r = HULL_RADIUS + extraMargin;
    const offsets = [HULL_FRONT_OFFSET, HULL_REAR_OFFSET];

    for (let k = 0; k < 2; k++) {
      if (testCircleCollision(x + fx * offsets[k], z + fz * offsets[k], r)) {
        return true;
      }
    }
    return false;
  }

  function resolveBuildingCollisions(dt) {
    if (colliders.length === 0) return false;

    const r = HULL_RADIUS;
    const rSq = r * r;
    const offsets = [HULL_FRONT_OFFSET, HULL_REAR_OFFSET];
    let hitAny = false;

    for (let iter = 0; iter < 2; iter++) {
      const fx = Math.sin(state.truckHeading);
      const fz = Math.cos(state.truckHeading);

      for (let i = 0; i < colliders.length; i++) {
        const box = colliders[i];
        if (
          state.truckX + 3.4 < box.minX ||
          state.truckX - 3.4 > box.maxX ||
          state.truckZ + 3.4 < box.minZ ||
          state.truckZ - 3.4 > box.maxZ
        ) {
          continue;
        }

        for (let k = 0; k < 2; k++) {
          const cx = state.truckX + fx * offsets[k];
          const cz = state.truckZ + fz * offsets[k];
          const qx = clamp(cx, box.minX, box.maxX);
          const qz = clamp(cz, box.minZ, box.maxZ);
          const dx = cx - qx;
          const dz = cz - qz;
          const distSq = dx * dx + dz * dz;

          if (distSq < rSq) {
            hitAny = true;
            let nx = 0;
            let nz = 0;
            let pen = 0;

            if (distSq > 1e-8) {
              const dist = Math.sqrt(distSq);
              nx = dx / dist;
              nz = dz / dist;
              pen = r - dist;
            } else {
              const dLeft = Math.abs(cx - box.minX);
              const dRight = Math.abs(box.maxX - cx);
              const dTop = Math.abs(cz - box.minZ);
              const dBottom = Math.abs(box.maxZ - cz);
              const minD = Math.min(dLeft, dRight, dTop, dBottom);
              if (minD === dLeft) {
                nx = -1;
                pen = dLeft + r;
              } else if (minD === dRight) {
                nx = 1;
                pen = dRight + r;
              } else if (minD === dTop) {
                nz = -1;
                pen = dTop + r;
              } else {
                nz = 1;
                pen = dBottom + r;
              }
            }

            state.truckX += nx * (pen + 0.004);
            state.truckZ += nz * (pen + 0.004);

            const forwardDotN = fx * nx + fz * nz;
            const speedDir = state.speedMph >= 0 ? 1 : -1;
            const movingIntoWall = speedDir * forwardDotN < -0.05;

            if (movingIntoWall) {
              const headOn = Math.abs(forwardDotN);
              if (headOn > 0.78) {
                state.speedMph *= 0.14;
                if (Math.abs(state.speedMph) < 1.2) state.speedMph = 0;
              } else {
                state.speedMph *= clamp(1 - headOn * 0.55, 0.35, 0.92);
                const crossY = fz * nx - fx * nz;
                const deflect =
                  Math.sign(crossY || 1) * speedDir * clamp(headOn * 0.9, 0, 0.55) * dt * 2.4;
                state.truckHeading = normalizeAngle(state.truckHeading + deflect);
              }
              state.speedMps = state.speedMph * MPH_TO_MPS;
            }
          }
        }
      }
    }

    return hitAny;
  }

  function resolveWalkCollisions() {
    const r = WALK_RADIUS;
    const rSq = r * r;

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < colliders.length; i++) {
        const box = colliders[i];
        if (
          state.walkX + r + 0.2 < box.minX ||
          state.walkX - r - 0.2 > box.maxX ||
          state.walkZ + r + 0.2 < box.minZ ||
          state.walkZ - r - 0.2 > box.maxZ
        ) {
          continue;
        }
        const qx = clamp(state.walkX, box.minX, box.maxX);
        const qz = clamp(state.walkZ, box.minZ, box.maxZ);
        const dx = state.walkX - qx;
        const dz = state.walkZ - qz;
        const distSq = dx * dx + dz * dz;
        if (distSq < rSq) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const pen = r - dist;
            state.walkX += (dx / dist) * (pen + 0.002);
            state.walkZ += (dz / dist) * (pen + 0.002);
          } else {
            const dLeft = Math.abs(state.walkX - box.minX);
            const dRight = Math.abs(box.maxX - state.walkX);
            const dTop = Math.abs(state.walkZ - box.minZ);
            const dBottom = Math.abs(box.maxZ - state.walkZ);
            const minD = Math.min(dLeft, dRight, dTop, dBottom);
            if (minD === dLeft) state.walkX = box.minX - r - 0.004;
            else if (minD === dRight) state.walkX = box.maxX + r + 0.004;
            else if (minD === dTop) state.walkZ = box.minZ - r - 0.004;
            else state.walkZ = box.maxZ + r + 0.004;
          }
        }
      }

      // Walk smoothly around Jake's own parked F-150
      const tfx = Math.sin(state.truckHeading);
      const tfz = Math.cos(state.truckHeading);
      const truckHullR = 1.04 + r;
      const truckHullRSq = truckHullR * truckHullR;
      const hullOffsets = [HULL_FRONT_OFFSET, 0, HULL_REAR_OFFSET];
      for (let k = 0; k < hullOffsets.length; k++) {
        const cx = state.truckX + tfx * hullOffsets[k];
        const cz = state.truckZ + tfz * hullOffsets[k];
        const dx = state.walkX - cx;
        const dz = state.walkZ - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < truckHullRSq) {
          const dist = Math.sqrt(Math.max(d2, 1e-8));
          const pen = truckHullR - dist;
          state.walkX += (dx / dist) * (pen + 0.003);
          state.walkZ += (dz / dist) * (pen + 0.003);
        }
      }
    }
  }

  // --- Corridor & Phoenix Campus Soft Boundary ---
  function enforceWorldSoftBoundary(dt, nearest) {
    const dxHub = state.truckX - hubOrigin.x;
    const dzHub = state.truckZ - hubOrigin.z;
    const inHubZone =
      dxHub >= -campusHalfSize - 16 &&
      Math.abs(dxHub) <= campusHalfSize + 40 &&
      Math.abs(dzHub) <= campusHalfSize + 40;

    if (inHubZone && nearest.mile >= totalMiles - 24) {
      const softLim = campusHalfSize - 10;
      const hardLim = campusHalfSize;

      if (dxHub > softLim) {
        const push = clamp((dxHub - softLim) / 10, 0, 1);
        state.truckX -= push * 14 * dt;
        if (dxHub > hardLim) {
          state.truckX = hubOrigin.x + hardLim;
          if (Math.sin(state.truckHeading) * state.speedMph > 0) state.speedMph *= 0.5;
        }
      }
      if (Math.abs(dzHub) > softLim) {
        const sgn = Math.sign(dzHub);
        const push = clamp((Math.abs(dzHub) - softLim) / 10, 0, 1);
        state.truckZ -= sgn * push * 14 * dt;
        if (Math.abs(dzHub) > hardLim) {
          state.truckZ = hubOrigin.z + sgn * hardLim;
          if (Math.cos(state.truckHeading) * sgn * state.speedMph > 0) state.speedMph *= 0.5;
        }
      }
      state.speedMps = state.speedMph * MPH_TO_MPS;
      return;
    }

    if (nearest.mile <= 0.5) {
      const relX = state.truckX - startLut.x;
      const relZ = state.truckZ - startLut.z;
      const alongStart = relX * startDirX + relZ * startDirZ;
      if (alongStart < -START_APRON_BACK_LIMIT) {
        const excess = -START_APRON_BACK_LIMIT - alongStart;
        state.truckX += startDirX * excess;
        state.truckZ += startDirZ * excess;
        const movingBack =
          (Math.sin(state.truckHeading) * startDirX + Math.cos(state.truckHeading) * startDirZ) *
            state.speedMph <
          0;
        if (movingBack) {
          state.speedMph *= 0.35;
          state.speedMps = state.speedMph * MPH_TO_MPS;
        }
      }
    }

    if (nearest.distToRoad > CORRIDOR_SOFT_LIMIT) {
      const toRoadX = nearest.x - state.truckX;
      const toRoadZ = nearest.z - state.truckZ;
      const dist = Math.hypot(toRoadX, toRoadZ) || 1;
      const inX = toRoadX / dist;
      const inZ = toRoadZ / dist;

      const over = clamp(
        (dist - CORRIDOR_SOFT_LIMIT) / (CORRIDOR_HARD_LIMIT - CORRIDOR_SOFT_LIMIT),
        0,
        1
      );

      const fx = Math.sin(state.truckHeading);
      const fz = Math.cos(state.truckHeading);
      const outwardDot = -(fx * inX + fz * inZ);
      if (outwardDot > 0 && Math.abs(state.speedMph) > 0.5) {
        const targetBackHeading = Math.atan2(inX, inZ);
        const hErr = normalizeAngle(targetBackHeading - state.truckHeading);
        state.truckHeading = normalizeAngle(
          state.truckHeading + clamp(hErr, -1.2, 1.2) * over * 1.8 * dt
        );
        state.speedMph *= 1 - over * 0.45 * dt;
      }

      if (dist > CORRIDOR_HARD_LIMIT) {
        const clampDist = dist - CORRIDOR_HARD_LIMIT;
        state.truckX += inX * clampDist;
        state.truckZ += inZ * clampDist;
        if (outwardDot * Math.sign(state.speedMph) > 0) {
          state.speedMph *= 0.55;
        }
      }
      state.speedMps = state.speedMph * MPH_TO_MPS;
    }
  }

  // --- Fuel Optimizer & Live 3D Gas Pump Logic ---
  function computeStopRecommendation(stop, currentMile, currentFuel, underCanopy = false) {
    const spaceInTank = Math.max(0, state.tankCap - currentFuel);
    const isLoves = stop.id === 'quartzsite' || stop.id === 'coachella';
    const rawPrice = Number(stop.price) || 3.5;
    const price = isLoves && state.lovesAppActive ? Math.max(2.0, round2(rawPrice * 10 - 1) / 10) : rawPrice;
    const effectivePrice = isLoves && state.lovesAppActive ? Math.round((rawPrice - 0.1) * 1000) / 1000 : rawPrice;

    let gallons = 0;
    let isFullFill = false;

    if (stop.kind === 'gas_crown' || stop.id === 'quartzsite') {
      isFullFill = true;
      gallons = round1(spaceInTank);
    } else {
      const nextMajorGas = gasStops.find((g) => g.mile > stop.mile + 40);
      if (nextMajorGas) {
        const distToNext = Math.max(0, nextMajorGas.mile - Math.max(currentMile, stop.mile));
        const neededTotal = distToNext / state.mpg + SAFETY_FLOOR_GAL + 0.3;
        gallons = round1(clamp(neededTotal - currentFuel, 1.0, spaceInTank));
      } else {
        const fallbackBuy = state.tankCap >= 32 ? stop.buy36 : stop.buy26;
        gallons = round1(clamp(Number(fallbackBuy) || 10, 1.0, spaceInTank));
      }
    }

    if (underCanopy && gallons < 0.8 && spaceInTank >= 1.5) {
      gallons = round1(Math.min(spaceInTank, 6.0));
    }

    if (gallons < 0.8) {
      return null;
    }

    const usePrice = effectivePrice || price;
    const cost = round2(gallons * usePrice);
    const savedVsLa = round2(gallons * Math.max(0, LA_METRO_REG87_PRICE - usePrice));
    const actionLabel = isFullFill
      ? `★ FILL FULL ${gallons.toFixed(1)}g @ $${usePrice.toFixed(3)}!`
      : `Splash ${gallons.toFixed(1)}g ($${cost.toFixed(2)})`;

    return {
      id: stop.id,
      mile: stop.mile,
      label: stop.label,
      name: stop.label,
      price: usePrice,
      kind: stop.kind || 'gas',
      gallons,
      recommendedGallons: gallons,
      cost,
      savedVsLa,
      isFullFill,
      underCanopy,
      refueled: false,
      actionLabel,
      note: stop.note || '',
    };
  }

  function buildReserveStop() {
    const inAz = state.mile >= 240.6;
    const price = inAz ? 3.55 : 5.05;
    const spaceInTank = Math.max(0, state.tankCap - state.fuelGal);
    const gallons = round1(clamp(8.0, 1.0, spaceInTank));
    const cost = round2(gallons * price);
    const savedVsLa = round2(gallons * Math.max(0, LA_METRO_REG87_PRICE - price));
    return {
      id: 'reserve',
      mile: round1(state.mile),
      label: inAz ? 'AZ Highway Reserve Fill' : 'CA Roadside Reserve Fill',
      name: inAz ? 'AZ Highway Reserve Fill' : 'CA Roadside Reserve Fill',
      price,
      kind: 'reserve',
      gallons,
      recommendedGallons: gallons,
      cost,
      savedVsLa,
      isFullFill: false,
      underCanopy: false,
      refueled: false,
      actionLabel: `Reserve Fill +${gallons.toFixed(1)}g ($${cost.toFixed(2)})`,
      note: 'Emergency reserve splash — reach the next optimal stop cleanly!',
    };
  }

  function evaluatePitStop(forceEmit = false) {
    let candidate = null;
    const checkX = state.mode === 'walk' ? state.walkX : state.truckX;
    const checkZ = state.mode === 'walk' ? state.walkZ : state.truckZ;

    // 1. Strict physical proximity to actual station fuel canopy pad (P0-12 fix: never triggers miles early!)
    let closestZone = null;
    let closestZoneDist = Infinity;
    for (let i = 0; i < pitStopZones.length; i++) {
      const zone = pitStopZones[i];
      // Free-drive / walk: must actually pull onto the station apron/canopy (<= 25m).
      // Auto-Cruise: allow passing right alongside the exit off-ramp (<= 32m AND within 1.1 mi of exit).
      const baseR = clamp(Number(zone.radius) || 20, 18, 25);
      const triggerR = state.mode === 'cruise' ? Math.max(baseR, 32) : baseR;
      const dist = Math.hypot(checkX - zone.x, checkZ - zone.z);
      const mileOk = !Number.isFinite(zone.mile) || Math.abs(state.mile - zone.mile) <= 1.2;
      if (dist <= triggerR && mileOk && dist < closestZoneDist) {
        closestZoneDist = dist;
        closestZone = zone;
      }
    }

    if (closestZone) {
      const spaceInTank = state.tankCap - state.fuelGal;
      const isUnderCanopy = closestZoneDist <= 22;
      if (!refueledStopIds.has(closestZone.id) || (isUnderCanopy && spaceInTank >= 3.0)) {
        candidate = computeStopRecommendation(closestZone, state.mile, state.fuelGal, isUnderCanopy);
      }
    }

    // 2. Fallback milepost proximity ONLY when world provides no physical pitStopZones (legacy v1 compat)
    if (!candidate && pitStopZones.length === 0 && state.mode !== 'walk') {
      for (let i = 0; i < gasStops.length; i++) {
        const stop = gasStops[i];
        if (Math.abs(state.mile - stop.mile) <= 1.0) {
          if (!refueledStopIds.has(stop.id)) {
            candidate = computeStopRecommendation(stop, state.mile, state.fuelGal, false);
          }
          if (candidate) break;
        }
      }
    }

    if (!candidate && state.fuelGal <= LOW_FUEL_GUARD_GAL + 0.05 && !fuelAnim.active) {
      candidate = buildReserveStop();
    }

    const nextKey = candidate
      ? `${candidate.id}:${candidate.gallons.toFixed(1)}:${candidate.underCanopy ? 1 : 0}:${state.tankCap}:${state.mpg}:${state.lovesAppActive ? 1 : 0}`
      : null;

    state.activeStop = candidate;

    if (forceEmit || nextKey !== lastReportedStopKey) {
      lastReportedStopKey = nextKey;
      if (typeof onPitStop === 'function') {
        onPitStop(candidate ? { ...candidate } : null);
      }
    }
  }

  function simulateFuelStateAtMile(targetMile) {
    refueledStopIds.clear();
    if (fuelAnim.active) {
      fuelAnim.active = false;
      audio.setPumping(false);
      if (typeof stations?.stopPumping === 'function') stations.stopPumping();
      if (typeof onPumpUpdate === 'function') onPumpUpdate({ active: false });
    }

    const m = clamp(targetMile, 0, totalMiles);
    let gal = START_FUEL_GAL;
    let spent = 0;
    let saved = 0;
    let cursor = 0;

    const primaryStops = gasStops.filter((s) => s.id !== 'coachella');

    for (let i = 0; i < primaryStops.length; i++) {
      const stop = primaryStops[i];
      if (m < stop.mile - 2.5) break;

      const legToStop = Math.max(0, Math.min(m, stop.mile) - cursor);
      gal = Math.max(LOW_FUEL_GUARD_GAL, gal - legToStop / state.mpg);
      cursor = Math.min(m, stop.mile);

      if (Math.abs(m - stop.mile) <= 2.5) break;

      const rec = computeStopRecommendation(stop, stop.mile, gal, false);
      if (rec) {
        gal = Math.min(state.tankCap, gal + rec.gallons);
        spent = round2(spent + rec.cost);
        saved = round2(saved + rec.savedVsLa);
        refueledStopIds.add(stop.id);
      }
    }

    if (m > cursor) {
      gal = Math.max(LOW_FUEL_GUARD_GAL, gal - (m - cursor) / state.mpg);
    }

    state.fuelGal = clamp(gal, LOW_FUEL_GUARD_GAL, state.tankCap);
    state.totalSpent = spent;
    state.savedVsLa = saved;
  }

  // --- Camera, Cab, Walk & Engine Bay Visual Sync ---
  function syncViewVisualState() {
    const inCab = state.cameraView === 'cab';
    const inWalk = state.mode === 'walk' || state.cameraView === 'walk';
    const inEngine = state.cameraView === 'engine';

    if (cab?.group) {
      cab.group.visible = inCab;
    }
    if (typeof truck?.setCabMode === 'function') {
      truck.setCabMode(inCab);
    }

    if (engineBay?.group) {
      if (state.hoodOpen || inEngine) {
        engineBay.group.visible = true;
        engineBayHideTimer = 0;
      }
    }

    const desiredNear = inCab || inWalk || inEngine ? CLOSE_NEAR : EXTERIOR_NEAR;
    if (Math.abs(camera.near - desiredNear) > 1e-4) {
      camera.near = desiredNear;
      camera.updateProjectionMatrix();
    }

    if (!inCab && cabLook.hoveredId !== null) {
      cabLook.hoveredId = null;
      if (typeof cab?.setHoveredItem === 'function') cab.setHoveredItem(null);
      if (typeof onCabHover === 'function') onCabHover(null);
    }
    if (!inEngine && engineInspectState.hoveredPartId !== null) {
      engineInspectState.hoveredPartId = null;
      if (typeof engineBay?.setHoveredPart === 'function') engineBay.setHoveredPart(null);
      if (typeof onEnginePartHover === 'function') onEnginePartHover(null);
    }
    if (!inWalk && (state.activeInteractable !== null || lastReportedInteractKey !== null)) {
      state.activeInteractable = null;
      lastReportedInteractKey = null;
      if (typeof onWalkPrompt === 'function') onWalkPrompt(null);
      if (typeof onInteractPrompt === 'function') onInteractPrompt(null);
    }

    if (!inCab && !inWalk && !inEngine) {
      camera.up.set(0, 1, 0);
      pointerDrag.active = false;
      if (canvas?.style) canvas.style.cursor = '';
    } else if (canvas?.style && !canvas.style.cursor) {
      canvas.style.cursor = 'grab';
    }
  }

  function syncPbrEnvironmentForNight(isNight) {
    if (!pbrEnvs) return;
    const nextTex = isNight ? pbrEnvs.twilightTexture : pbrEnvs.dayTexture;
    if (scene.environment !== nextTex) {
      scene.environment = nextTex;
    }
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = isNight ? 0.86 : 1.06;
    }
  }

  function getCurrentCameraLookTarget(out) {
    if (controls && controls.enabled) {
      return out.copy(controls.target);
    }
    if (tmpCurrentLook.lengthSq() > 1e-6) {
      return out.copy(tmpCurrentLook);
    }
    camera.getWorldDirection(tmpLookDir);
    return out.copy(camera.position).addScaledVector(tmpLookDir, 15);
  }

  function getCabBaseFov() {
    const aspect = Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1.6;
    if (aspect < 0.75) {
      // Portrait iPhone/mobile: widen vertical FOV cleanly so steering wheel, gauges & Vent Phone all fit!
      return clamp(68 + (0.75 - aspect) * 24, 68, 76);
    }
    if (aspect < 1.15) {
      return lerp(68, 56, (aspect - 0.75) / 0.4);
    }
    return 56;
  }

  function getDefaultWindshieldLook() {
    const base = cabLookPresets.windshield || DEFAULT_CAB_LOOK_PRESETS.windshield;
    const aspect = Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1.6;
    const isPortrait = aspect < 0.75;
    return {
      // Slight downward pitch frames the unburied ice-blue Ford gauge cluster + CHK OIL light + road cleanly!
      yaw: (Number(base.yaw) || 0) + (isPortrait ? -0.07 : 0),
      pitch: Math.min(Number(base.pitch) || -0.05, isPortrait ? -0.09 : -0.08),
    };
  }

  function startCameraTransition({ toPos, toTarget, toFov = 54, duration = 1.0, arcLift = null, fromPosOverride = null, onComplete = null }) {
    if (fromPosOverride) {
      camera.up.set(0, 1, 0);
      camera.position.copy(fromPosOverride);
      tmpCurrentLook.copy(toTarget);
      camera.lookAt(tmpCurrentLook);
    }

    const travelDist = camera.position.distanceTo(toPos);

    camTransition.active = true;
    camTransition.elapsed = 0;
    camTransition.duration = Math.max(0.15, duration);
    camTransition.toPos.copy(toPos);
    camTransition.toTarget.copy(toTarget);
    camTransition.fromFov = camera.fov;
    camTransition.toFov = toFov;
    camTransition.onComplete = onComplete;

    if (travelDist > 220) {
      const approachDir = toPos.clone().sub(toTarget);
      const destDist = approachDir.length();
      if (destDist > 1e-4) {
        approachDir.multiplyScalar(1 / destDist);
      } else {
        approachDir.set(0.6, 0.45, 0.66).normalize();
      }
      const extraBack = clamp(destDist * 0.9, 18, 54);
      const extraLift = clamp(destDist * 0.42, 8, 22);

      camTransition.fromPos
        .copy(toTarget)
        .addScaledVector(approachDir, destDist + extraBack)
        .add(new THREE.Vector3(0, extraLift, 0));

      const minStartY = getGroundYSafe(camTransition.fromPos.x, camTransition.fromPos.z, toTarget.y) + 6;
      if (camTransition.fromPos.y < minStartY) {
        camTransition.fromPos.y = minStartY;
      }

      camTransition.fromTarget
        .copy(toTarget)
        .add(new THREE.Vector3(0, extraLift * 0.22, 0));
      camTransition.arcLift = 0;

      camera.up.set(0, 1, 0);
      camera.position.copy(camTransition.fromPos);
      tmpCurrentLook.copy(camTransition.fromTarget);
      camera.lookAt(tmpCurrentLook);
    } else {
      camTransition.fromPos.copy(camera.position);
      getCurrentCameraLookTarget(camTransition.fromTarget);
      camTransition.arcLift =
        Number.isFinite(arcLift) ? arcLift : travelDist > 25 ? clamp(travelDist * 0.14, 0, 22) : 0;
    }

    if (controls) {
      controls.enabled = false;
      controls.autoRotate = false;
    }
  }

  function resolveVenueCameraPose(venue) {
    const targetVec = toVector3(THREE, venue.target, hubOrigin);
    const rawOffset = toVector3(THREE, venue.camOffset, new THREE.Vector3(26, 18, 28));

    const distToTarget = rawOffset.distanceTo(targetVec);
    const rawLen = rawOffset.length();
    const isAbsoluteWorldPos = targetVec.length() > 120 && distToTarget < rawLen * 0.5 && distToTarget < 260;

    const camPos = isAbsoluteWorldPos ? rawOffset : targetVec.clone().add(rawOffset);
    const groundAtCam = getGroundYSafe(camPos.x, camPos.z, targetVec.y);
    if (camPos.y < Math.max(targetVec.y + 2.5, groundAtCam + 3.0)) {
      camPos.y = Math.max(targetVec.y + 12, groundAtCam + 8);
    }
    return { target: targetVec, camPos };
  }

  function getTruckOrbitPose() {
    const truckCenter = new THREE.Vector3(state.truckX, state.truckY + 1.15, state.truckZ);
    const fx = Math.sin(state.truckHeading);
    const fz = Math.cos(state.truckHeading);
    const rx = -Math.cos(state.truckHeading);
    const rz = Math.sin(state.truckHeading);
    const camPos = new THREE.Vector3(
      truckCenter.x + fx * 5.8 + rx * 5.2,
      truckCenter.y + 2.35,
      truckCenter.z + fz * 5.8 + rz * 5.2
    );
    const groundY = getGroundYSafe(camPos.x, camPos.z, state.truckY);
    if (camPos.y < groundY + 1.4) camPos.y = groundY + 1.8;
    return { target: truckCenter, camPos };
  }

  function getEngineInspectPose() {
    if (truck?.group) {
      truck.group.updateMatrixWorld(true);
      const camPos = truck.group.localToWorld(engineInspectCamLocal.clone());
      const target = truck.group.localToWorld(engineInspectTargetLocal.clone());
      return { camPos, target };
    }
    return {
      camPos: new THREE.Vector3(state.truckX, state.truckY + 2.05, state.truckZ + 3.35),
      target: new THREE.Vector3(state.truckX, state.truckY + 0.96, state.truckZ + 1.88),
    };
  }

  function configureOrbitControlsFor(kind, distHint = 35) {
    if (!controls) return;
    if (kind === 'engine') {
      controls.minDistance = 0.95;
      controls.maxDistance = 5.4;
      controls.minPolarAngle = 0.14;
      controls.maxPolarAngle = Math.PI * 0.48;
      controls.enablePan = false;
      controls.autoRotate = false;
    } else if (kind === 'truck') {
      controls.minDistance = 4.4;
      controls.maxDistance = 28;
      controls.minPolarAngle = 0.08;
      controls.maxPolarAngle = Math.PI * 0.47;
      controls.enablePan = false;
      controls.autoRotate = false;
    } else if (kind === 'overview') {
      const ov = computeOverviewBounds();
      controls.minDistance = 55;
      controls.maxDistance = Math.max(1400, ov.span * 1.45);
      controls.minPolarAngle = 0.08;
      controls.maxPolarAngle = Math.PI * 0.46;
      controls.enablePan = true;
      controls.autoRotate = false;
    } else {
      controls.minDistance = Math.max(7, Math.min(14, distHint * 0.35));
      controls.maxDistance = Math.max(110, distHint * 3.2);
      controls.minPolarAngle = 0.08;
      controls.maxPolarAngle = Math.PI * 0.475;
      controls.enablePan = true;
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.42;
    }
  }

  function updateCabCameraImmediate() {
    if (truck?.group) {
      truck.group.updateMatrixWorld(true);
      tmpCabEyeWorld.copy(cabDriverEyeLocal);
      tmpCabEyeWorld.y += cabLook.headBounceY;
      truck.group.localToWorld(tmpCabEyeWorld);

      const cosP = Math.cos(cabLook.pitch);
      const sinP = Math.sin(cabLook.pitch);
      const sinY = Math.sin(cabLook.yaw);
      const cosY = Math.cos(cabLook.yaw);

      tmpCabLocalTarget.set(
        cabDriverEyeLocal.x + cosP * sinY * 12,
        cabDriverEyeLocal.y + cabLook.headBounceY + sinP * 12,
        cabDriverEyeLocal.z + cosP * cosY * 12
      );
      tmpCabWorldTarget.copy(tmpCabLocalTarget);
      truck.group.localToWorld(tmpCabWorldTarget);

      tmpCabCamUp.copy(tmpTruckUp).lerp(WORLD_UP, 0.25).normalize();
      camera.up.copy(tmpCabCamUp);
      camera.position.copy(tmpCabEyeWorld);
      tmpCurrentLook.copy(tmpCabWorldTarget);
      camera.lookAt(tmpCabWorldTarget);
    } else {
      camera.position.set(state.truckX, state.truckY + 1.54, state.truckZ);
      const lookYaw = state.truckHeading + cabLook.yaw;
      tmpCurrentLook.set(
        state.truckX + Math.sin(lookYaw) * 12,
        state.truckY + 1.54 + Math.sin(cabLook.pitch) * 12,
        state.truckZ + Math.cos(lookYaw) * 12
      );
      camera.up.set(0, 1, 0);
      camera.lookAt(tmpCurrentLook);
    }
  }

  function updateWalkCameraImmediate() {
    const eyeY = state.walkY + WALK_EYE_HEIGHT + state.walkBobY;
    const cosP = Math.cos(state.walkPitch);
    const sinP = Math.sin(state.walkPitch);
    const sinY = Math.sin(state.walkYaw);
    const cosY = Math.cos(state.walkYaw);

    camera.up.set(0, 1, 0);
    camera.position.set(state.walkX, eyeY, state.walkZ);
    tmpCurrentLook.set(
      state.walkX + cosP * sinY * 14,
      eyeY + sinP * 14,
      state.walkZ + cosP * cosY * 14
    );
    camera.lookAt(tmpCurrentLook);
  }

  function snapDrivingCameraToTruck() {
    chaseHeading = state.truckHeading;
    const fx = Math.sin(state.truckHeading);
    const fz = Math.cos(state.truckHeading);
    const rx = -Math.cos(state.truckHeading);
    const rz = Math.sin(state.truckHeading);

    if (state.mode === 'walk' || state.cameraView === 'walk') {
      updateWalkCameraImmediate();
    } else if (state.cameraView === 'cab') {
      if (truck?.group) truck.group.updateMatrixWorld(true);
      updateCabCameraImmediate();
    } else if (state.cameraView === 'hood') {
      camera.up.set(0, 1, 0);
      camera.position
        .copy(tmpTruckPos)
        .addScaledVector(tmpTruckForward, 0.45)
        .addScaledVector(tmpTruckUp, 1.88);
      tmpCurrentLook
        .copy(tmpTruckPos)
        .addScaledVector(tmpTruckForward, 36)
        .addScaledVector(tmpTruckUp, 1.32);
      camera.lookAt(tmpCurrentLook);
    } else if (state.cameraView === 'bird') {
      camera.up.set(0, 1, 0);
      camera.position.set(
        tmpTruckPos.x - fx * 26 + rx * 12,
        tmpTruckPos.y + 34,
        tmpTruckPos.z - fz * 26 + rz * 12
      );
      tmpCurrentLook.set(tmpTruckPos.x + fx * 14, tmpTruckPos.y + 1.0, tmpTruckPos.z + fz * 14);
      camera.lookAt(tmpCurrentLook);
    } else if (state.cameraView === 'orbit' && controls) {
      const pose = getTruckOrbitPose();
      camera.up.set(0, 1, 0);
      camera.position.copy(pose.camPos);
      controls.target.copy(pose.target);
      controls.update();
    } else {
      camera.up.set(0, 1, 0);
      const camX = tmpTruckPos.x - fx * 10.6;
      const camZ = tmpTruckPos.z - fz * 10.6;
      const groundCamY = getGroundYSafe(camX, camZ, tmpTruckPos.y);
      camera.position.set(camX, Math.max(tmpTruckPos.y + 4.1, groundCamY + 2.2), camZ);
      tmpCurrentLook.set(tmpTruckPos.x + fx * 8.2, tmpTruckPos.y + 1.5, tmpTruckPos.z + fz * 8.2);
      camera.lookAt(tmpCurrentLook);
    }
  }

  // --- On-Foot Walk Mode & Engine Bay Inspection Modes ---
  function setHoodOpenInternal(open) {
    const nextOpen = Boolean(open);
    state.hoodOpen = nextOpen;
    if (typeof truck?.setHoodOpen === 'function') {
      truck.setHoodOpen(nextOpen);
    }
    if (engineBay?.group) {
      if (nextOpen) {
        engineBay.group.visible = true;
        engineBayHideTimer = 0;
      } else {
        engineBayHideTimer = 0.65;
      }
    }
  }

  function findCleanWalkStepOutPose() {
    const fx = Math.sin(state.truckHeading);
    const fz = Math.cos(state.truckHeading);
    const lx = Math.cos(state.truckHeading);
    const lz = -Math.sin(state.truckHeading);

    const candidates = [
      { x: state.truckX + lx * 2.05 + fx * 0.25, z: state.truckZ + lz * 2.05 + fz * 0.25 },
      { x: state.truckX + lx * 2.55 + fx * 0.25, z: state.truckZ + lz * 2.55 + fz * 0.25 },
      { x: state.truckX - lx * 2.05 + fx * 0.25, z: state.truckZ - lz * 2.05 + fz * 0.25 },
      { x: state.truckX - fx * 3.65, z: state.truckZ - fz * 3.65 },
      { x: state.truckX + fx * 3.85, z: state.truckZ + fz * 3.85 },
    ];
    for (let i = 0; i < candidates.length; i++) {
      if (!testCircleCollision(candidates[i].x, candidates[i].z, WALK_RADIUS + 0.15)) {
        return candidates[i];
      }
    }
    return candidates[0];
  }

  function toggleWalkMode(forceWalk) {
    const wantWalk = typeof forceWalk === 'boolean' ? forceWalk : state.mode !== 'walk';

    if (wantWalk) {
      if (state.mode !== 'walk') {
        if (
          state.cameraView === 'cab' ||
          state.cameraView === 'chase' ||
          state.cameraView === 'hood' ||
          state.cameraView === 'bird'
        ) {
          preWalkView = state.cameraView;
        }
      }
      if (state.activeVenueId) {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }

      state.speedMph = 0;
      state.speedMps = 0;
      state.reversing = false;
      state.braking = false;
      state.throttle = 0;
      state.steerAngle = 0;
      state.offroadDust = 0;

      const stepOut = findCleanWalkStepOutPose();
      state.walkX = stepOut.x;
      state.walkZ = stepOut.z;
      state.walkY = getGroundYSafe(stepOut.x, stepOut.z, state.truckY);
      state.walkYaw = state.truckHeading;
      state.walkPitch = -0.04;
      state.walkVelX = 0;
      state.walkVelZ = 0;
      state.walkBobY = 0;

      state.mode = 'walk';
      state.cameraView = 'walk';
      camTransition.active = false;
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }

      syncViewVisualState();
      camera.fov = 66;
      camera.updateProjectionMatrix();
      updateWalkCameraImmediate();
      evaluateWalkInteractables(true);
      emitHudUpdate();
      return true;
    }

    if (state.hoodOpen) {
      setHoodOpenInternal(false);
    }
    state.mode = 'drive';
    state.cameraView = preWalkView === 'walk' || preWalkView === 'engine' ? 'chase' : preWalkView;
    camTransition.active = false;
    if (controls) {
      controls.enabled = false;
      controls.autoRotate = false;
    }
    syncViewVisualState();
    camera.fov = state.cameraView === 'cab' ? 64 : state.cameraView === 'hood' ? 60 : 54;
    camera.updateProjectionMatrix();
    snapDrivingCameraToTruck();
    evaluatePitStop(true);
    emitHudUpdate();
    return false;
  }

  function toggleHoodInspect(forceOpen) {
    const wantOpen =
      typeof forceOpen === 'boolean'
        ? forceOpen
        : !(state.hoodOpen && state.cameraView === 'engine');

    if (wantOpen) {
      const wasInCab = state.cameraView === 'cab';
      if (state.cameraView !== 'engine') {
        preEngineMode = state.mode === 'orbit' || state.mode === 'overview' ? 'drive' : state.mode;
        preEngineView = state.cameraView === 'orbit' ? 'chase' : state.cameraView;
      }

      if (state.activeVenueId) {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }

      state.speedMph = 0;
      state.speedMps = 0;
      state.reversing = false;
      state.braking = false;
      state.throttle = 0;
      state.mode = 'orbit';
      state.cameraView = 'engine';
      setHoodOpenInternal(true);
      syncViewVisualState();

      const pose = getEngineInspectPose();
      // P0-10 fix: when entering from inside the cab (or very close behind the windshield),
      // stage transition start cleanly OUTSIDE & ABOVE the front hood so frame 0 NEVER jams inside the cab/dash!
      let fromPosOverride = null;
      if (wasInCab || camera.position.distanceTo(pose.target) < 3.4) {
        if (truck?.group) {
          truck.group.updateMatrixWorld(true);
          fromPosOverride = truck.group.localToWorld(new THREE.Vector3(0.55, 2.75, 4.35));
        } else {
          fromPosOverride = pose.camPos.clone().add(new THREE.Vector3(0.4, 0.75, 1.0));
        }
      }

      startCameraTransition({
        toPos: pose.camPos,
        toTarget: pose.target,
        toFov: 44,
        duration: fromPosOverride ? 0.42 : 0.58,
        arcLift: fromPosOverride ? 0.28 : 0.65,
        fromPosOverride,
        onComplete: () => {
          if (state.cameraView === 'engine' && controls) {
            const livePose = getEngineInspectPose();
            configureOrbitControlsFor('engine');
            controls.target.copy(livePose.target);
            controls.enabled = true;
            controls.update();
          }
        },
      });

      emitHudUpdate();
      return true;
    }

    setHoodOpenInternal(false);
    engineRevThrottle = 0;
    if (typeof onEnginePartHover === 'function') onEnginePartHover(null);
    if (typeof onEnginePartClick === 'function') onEnginePartClick(null);

    const restoreMode = preEngineMode === 'walk' ? 'walk' : 'drive';
    const restoreView =
      restoreMode === 'walk' ? 'walk' : preEngineView === 'engine' ? 'chase' : preEngineView;

    state.mode = restoreMode;
    state.cameraView = restoreView;
    camTransition.active = false;
    if (controls) {
      controls.enabled = false;
      controls.autoRotate = false;
    }
    syncViewVisualState();
    camera.fov = restoreView === 'walk' ? 66 : restoreView === 'cab' ? getCabBaseFov() : 54;
    camera.updateProjectionMatrix();
    snapDrivingCameraToTruck();
    emitHudUpdate();
    return false;
  }

  function inspectEnginePart(partId) {
    if (!partId || !engineBay) return false;
    if (typeof engineBay.setHoveredPart === 'function') {
      engineBay.setHoveredPart(partId);
    }
    if (typeof engineBay.triggerPartInspect === 'function') {
      engineBay.triggerPartInspect(partId);
    }
    return true;
  }

  // --- On-Foot Interactables Evaluation & Triggering ---
  function evaluateWalkInteractables(forceEmit = false) {
    if (state.mode !== 'walk') return;

    const px = state.walkX;
    const pz = state.walkZ;
    const lookX = Math.sin(state.walkYaw);
    const lookZ = Math.cos(state.walkYaw);

    let best = null;
    let bestScore = Infinity;

    const consider = (item) => {
      const dx = item.x - px;
      const dz = item.z - pz;
      const dist = Math.hypot(dx, dz);
      const r = Number(item.radius) > 0 ? Number(item.radius) : 3.2;
      if (dist > r) return;
      const dot = dist > 0.05 ? (dx * lookX + dz * lookZ) / dist : 1;
      const score = dist - dot * 1.1;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    };

    for (let i = 0; i < worldInteractables.length; i++) {
      consider(worldInteractables[i]);
    }

    // Your 2009 F-150 Doors ("Enter F-150")
    const tfx = Math.sin(state.truckHeading);
    const tfz = Math.cos(state.truckHeading);
    consider({
      id: 'enter_truck',
      kind: 'truck_door',
      label: 'Enter 2009 F-150',
      prompt: '[E] / Tap: Enter F-150 (Drive / Cab)',
      action: 'enter_truck',
      x: state.truckX + tfx * 0.25,
      y: state.truckY + 1.2,
      z: state.truckZ + tfz * 0.25,
      radius: 3.55,
    });

    // Your 2009 F-150 Grille / Hood ("Pop Hood & Inspect 5.4L V8")
    consider({
      id: 'pop_hood',
      kind: 'truck_hood',
      label: '5.4L Triton V8 Hood',
      prompt: '[E] / Tap: Pop Hood & Inspect 5.4L V8',
      action: 'pop_hood',
      x: state.truckX + tfx * 2.85,
      y: state.truckY + 1.15,
      z: state.truckZ + tfz * 2.85,
      radius: 2.85,
    });

    const nextKey = best ? `${best.id}:${best.prompt || best.label}` : null;
    state.activeInteractable = best ? { ...best } : null;

    if (forceEmit || nextKey !== lastReportedInteractKey) {
      lastReportedInteractKey = nextKey;
      const payload = state.activeInteractable ? { ...state.activeInteractable } : null;
      if (typeof onWalkPrompt === 'function') onWalkPrompt(payload);
      if (typeof onInteractPrompt === 'function') onInteractPrompt(payload);
    }
  }

  function triggerWalkInteract(overrideItem = null) {
    const item = overrideItem || state.activeInteractable;
    if (!item) return false;

    if (item.action === 'enter_truck' || item.id === 'enter_truck') {
      toggleWalkMode(false);
      return true;
    }

    if (item.action === 'pop_hood' || item.id === 'pop_hood') {
      toggleHoodInspect(true);
      return true;
    }

    // Pilot #328 [E15] hard safety warning on E15 pumps (while still allowing Taco Bell / Coffee inside!)
    const isPilotE15 =
      item.kind === 'pump_e15_warning' ||
      item.kind === 'e15_hazard' ||
      item.action === 'warn_e15' ||
      (item.stationId === 'pilot_e15' && typeof item.id === 'string' && item.id.toLowerCase().includes('pump'));

    if (isPilotE15) {
      audio.playWarningBeep();
      if (typeof stations?.triggerInteractable === 'function') {
        try {
          stations.triggerInteractable(item.id);
        } catch {}
      }
      if (typeof onWalkInteract === 'function') {
        onWalkInteract({
          ...item,
          blocked: true,
          warning:
            "DO NOT PUMP [E15] (15% Ethanol) in 2009 F-150! Cross Exit 17 to Love's #286 ($3.099 Pure Reg 87)!",
        });
      }
      return true;
    }

    // Love's Connect App (-10¢/gal instant discount activation!)
    const isLovesApp =
      item.kind === 'loves_app' ||
      item.action === 'loves_app' ||
      item.action === 'activate_loves_app' ||
      (typeof item.id === 'string' && item.id.toLowerCase().includes('loves_app'));

    if (isLovesApp) {
      state.lovesAppActive = true;
      if (typeof stations?.activateLovesApp === 'function') {
        try {
          stations.activateLovesApp(item.stationId || 'quartzsite');
        } catch {}
      }
      audio.playGateBeep();
      evaluatePitStop(true);
      if (typeof onWalkInteract === 'function') {
        onWalkInteract({ ...item, lovesAppActive: true });
      }
      emitHudUpdate();
      return true;
    }

    // Real-Time 3D Fuel Pump Interaction (nozzle lifts, hose connects to truck, LCD ticks live!)
    const isPump =
      item.kind === 'pump' ||
      item.kind === 'fuel_pump' ||
      item.kind === 'costco_pump' ||
      item.action === 'refuel' ||
      item.action === 'refuel_pump' ||
      (typeof item.id === 'string' && item.id.toLowerCase().includes('pump'));

    if (isPump) {
      const stationId = item.stationId || state.activeStop?.id || 'quartzsite';
      const matchStop =
        pitStopZones.find((z) => z.id === stationId) ||
        gasStops.find((g) => g.id === stationId);
      if (matchStop && !state.activeStop) {
        state.activeStop = computeStopRecommendation(matchStop, state.mile, state.fuelGal, true);
      }
      refuelNow({ stationId, physicalPump: true });
      if (typeof onWalkInteract === 'function') {
        onWalkInteract({ ...item, pumping: true });
      }
      return true;
    }

    // Walkable Phoenix Venue Interiors (Central Station QR Gate Arm, Hotel Desks, PCC Check-In, Nightlife, Rally III)
    if (item._source === 'venueInterior' && typeof venueInteriors?.triggerAction === 'function') {
      const actKey = item.action || item.id;
      try {
        venueInteriors.triggerAction(actKey);
      } catch {}
      if (
        actKey === 'scan_garage_qr' ||
        (typeof actKey === 'string' && actKey.toLowerCase().includes('qr'))
      ) {
        audio.playGateBeep();
      } else {
        audio.playRefuelChime();
      }
    } else {
      audio.playRefuelChime();
      if (typeof stations?.triggerInteractable === 'function') {
        try {
          stations.triggerInteractable(item.id);
        } catch {}
      } else if (typeof stations?.triggerInteract === 'function') {
        try {
          stations.triggerInteract(item.id);
        } catch {}
      }
    }

    if (typeof onWalkInteract === 'function') {
      onWalkInteract({ ...item });
    }
    emitHudUpdate();
    return true;
  }

  function triggerInteract(overrideItem = null) {
    if (state.mode === 'walk') {
      return triggerWalkInteract(overrideItem);
    }
    return refuelNow();
  }

  // --- Radio Proxy Helpers ---
  function buildRadioPayload(stationOverride = null) {
    const r = cab?.radio;
    if (!r) {
      return {
        index: 0,
        freq: 'OFF',
        name: '5.4L V8 RAW',
        playing: false,
        muted: false,
        station: null,
        stations: [],
      };
    }
    const stationsList = Array.isArray(r.stations) ? r.stations : [];
    const rawStation = stationOverride || (typeof r.getStation === 'function' ? r.getStation() : null);
    const foundIdx =
      rawStation && Number.isFinite(rawStation.index)
        ? rawStation.index
        : rawStation && Number.isFinite(rawStation.idx)
          ? rawStation.idx
          : Math.max(
              0,
              stationsList.findIndex(
                (s) =>
                  s === rawStation ||
                  (s &&
                    rawStation &&
                    ((s.freq && s.freq === rawStation.freq) ||
                      (s.name && s.name === rawStation.name)))
              )
            );
    const playing = typeof r.isPlaying === 'function' ? Boolean(r.isPlaying()) : foundIdx > 0;
    const muted = foundIdx > 0 && !playing;
    const resolvedName =
      rawStation?.name || rawStation?.title || rawStation?.shortName || (foundIdx === 0 ? '5.4L V8 RAW' : 'FORD STEREO');
    const resolvedFreq =
      rawStation?.freq || rawStation?.frequency || (foundIdx === 0 ? 'OFF' : `PRESET ${foundIdx}`);
    const enrichedStation = rawStation
      ? { ...rawStation, index: foundIdx, freq: resolvedFreq, name: resolvedName, title: resolvedName, playing, muted }
      : {
          index: foundIdx,
          freq: resolvedFreq,
          name: resolvedName,
          title: resolvedName,
          playing,
          muted,
        };
    return {
      ...enrichedStation,
      station: enrichedStation,
      stations: stationsList,
      index: foundIdx,
      playing,
      muted,
    };
  }

  function getRadioState() {
    return buildRadioPayload();
  }

  function setRadioStation(idx) {
    const r = cab?.radio;
    if (!r || typeof r.setStation !== 'function') return buildRadioPayload();
    const st = r.setStation(idx);
    const payload = buildRadioPayload(st);
    emitHudUpdate();
    return payload;
  }

  function nextRadioStation() {
    const r = cab?.radio;
    if (!r || typeof r.nextStation !== 'function') return buildRadioPayload();
    const st = r.nextStation();
    const payload = buildRadioPayload(st);
    emitHudUpdate();
    return payload;
  }

  function prevRadioStation() {
    const r = cab?.radio;
    if (!r) return buildRadioPayload();
    const info = getRadioState();
    const len = info.stations.length;
    if (len > 0 && typeof r.setStation === 'function') {
      const prevIdx = (info.index - 1 + len) % len;
      const st = r.setStation(prevIdx);
      const payload = buildRadioPayload(st);
      emitHudUpdate();
      return payload;
    }
    return nextRadioStation();
  }

  function toggleRadioMute() {
    const r = cab?.radio;
    if (!r) return false;
    if (typeof r.toggleMute === 'function') {
      const res = r.toggleMute();
      emitHudUpdate();
      return res;
    }
    return false;
  }

  // --- GTA-6 Live Mini-Map Radar Telemetry ---
  function getMiniMapState() {
    const isWalking = state.mode === 'walk';
    const px = isWalking ? state.walkX : state.truckX;
    const pz = isWalking ? state.walkZ : state.truckZ;
    const pHeading = isWalking ? state.walkYaw : state.truckHeading;

    // Sample nearby highway spine polyline (window around nearest LUT index)
    const centerIdx = clamp(lastNearestLutIdx, 0, SPLINE_LUT_STEPS);
    const lo = Math.max(0, centerIdx - 28);
    const hi = Math.min(SPLINE_LUT_STEPS, centerIdx + 28);
    const roadPoints = [];
    for (let i = lo; i <= hi; i += 2) {
      const pt = splineLUT[i];
      roadPoints.push({ x: round1(pt.x), z: round1(pt.z) });
    }

    // Collect nearby blips/landmarks within 260m (plus parked F-150 blip when walking on foot!)
    const landmarks = [];
    for (let i = 0; i < staticRadarBlips.length; i++) {
      const b = staticRadarBlips[i];
      const dist = Math.hypot(b.x - px, b.z - pz);
      if (dist <= 260) {
        landmarks.push({
          id: b.id,
          label: b.label,
          fullLabel: b.fullLabel || b.label,
          kind: b.kind,
          x: round1(b.x),
          z: round1(b.z),
          dist: round1(dist),
        });
      }
    }
    const blips = isWalking
      ? [
          {
            id: 'truck',
            label: 'F150',
            fullLabel: 'Your 2009 F-150',
            kind: 'truck',
            x: round1(state.truckX),
            z: round1(state.truckZ),
            dist: round1(Math.hypot(state.truckX - px, state.truckZ - pz)),
          },
          ...landmarks,
        ]
      : landmarks;

    return {
      x: round2(px),
      z: round2(pz),
      playerX: round2(px),
      playerZ: round2(pz),
      playerHeading: pHeading,
      headingDeg: state.headingDeg,
      compassDir: state.compassDir,
      truckX: round2(state.truckX),
      truckZ: round2(state.truckZ),
      truckHeading: state.truckHeading,
      mode: state.mode,
      isWalking,
      mile: round1(state.mile),
      totalMiles,
      locationTitle: state.locationTitle,
      locationSub: state.locationSub,
      roadPoints,
      landmarks,
      blips,
    };
  }

  // --- Public State Snapshot & HUD Throttling ---
  let hudAccum = 0;

  function buildStateSnapshot() {
    const gear = state.reversing ? 'R' : Math.abs(state.speedMph) < 0.45 ? 'P' : 'D';
    const px = state.mode === 'walk' ? state.walkX : state.truckX;
    const pz = state.mode === 'walk' ? state.walkZ : state.truckZ;
    const loc = resolveCurrentLocation(px, pz, state.mile);
    state.locationTitle = loc.title;
    state.locationSub = loc.sub;
    if (loc.title !== lastReportedLocationTitle) {
      const isInitial = lastReportedLocationTitle === null;
      lastReportedLocationTitle = loc.title;
      if (!isInitial && typeof onLocationChange === 'function') {
        onLocationChange({ kicker: loc.kicker, title: loc.title, sub: loc.sub });
      }
    }

    return {
      mile: round1(state.mile),
      speedMph: Math.round(Math.abs(state.speedMph)),
      signedSpeedMph: round1(state.speedMph),
      reversing: state.reversing,
      gear,
      headingDeg: state.headingDeg,
      compassDir: state.compassDir,
      truckX: round2(state.truckX),
      truckZ: round2(state.truckZ),
      walkX: round2(state.walkX),
      walkZ: round2(state.walkZ),
      surfaceType: state.surfaceType,
      steerAngle: round2(state.steerAngle),
      fuelGal: round2(state.fuelGal),
      tankCap: state.tankCap,
      mpg: state.mpg,
      mode: state.mode,
      cameraView: state.cameraView,
      inCab: state.cameraView === 'cab',
      isWalking: state.mode === 'walk',
      hoodOpen: state.hoodOpen,
      inEngineInspect: state.cameraView === 'engine',
      throttle: round2(state.throttle),
      braking: state.braking,
      lovesAppActive: state.lovesAppActive,
      activeInteractable: state.activeInteractable ? { ...state.activeInteractable } : null,
      nearbyInteractable: state.activeInteractable ? { ...state.activeInteractable } : null,
      activeStop: state.activeStop ? { ...state.activeStop } : null,
      totalSpent: round2(state.totalSpent),
      savedVsLa: round2(state.savedVsLa),
      activeVenueId: state.activeVenueId,
      totalMiles,
      fuelPct: clamp(state.fuelGal / Math.max(1, state.tankCap), 0, 1),
      rangeMiles: Math.round(Math.max(0, state.fuelGal * state.mpg)),
      isNight: state.isNight,
      audioEnabled: audio.isEnabled(),
      refueling: fuelAnim.active,
      oilChecked: state.oilChecked,
      radio: getRadioState(),
      clockTime: formatTripClock(state.mile, totalMiles),
      biomeLabel: getBiomeLabel(state.mile),
      locationTitle: state.locationTitle,
      locationSub: state.locationSub,
    };
  }

  function emitHudUpdate() {
    hudAccum = 0;
    if (typeof onHudUpdate === 'function') {
      onHudUpdate(buildStateSnapshot());
    }
  }

  // --- Public API Implementation ---
  function setMode(mode) {
    if (!VALID_MODES.has(mode)) return;

    if (mode === 'walk') {
      toggleWalkMode(true);
      return;
    }

    const prevMode = state.mode;
    if (state.hoodOpen) {
      setHoodOpenInternal(false);
    }
    state.mode = mode;

    if (mode === 'cruise' || mode === 'drive') {
      const wasInspectingVenue = state.activeVenueId && state.activeVenueId !== 'truck';
      if (wasInspectingVenue) {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }

      if (
        state.cameraView === 'walk' ||
        state.cameraView === 'engine' ||
        (state.cameraView === 'orbit' && (wasInspectingVenue || prevMode === 'overview')) ||
        prevMode === 'overview'
      ) {
        state.cameraView = 'chase';
      }

      if (state.cameraView !== 'orbit') {
        camTransition.active = false;
        if (controls) {
          controls.enabled = false;
          controls.autoRotate = false;
        }
      }

      syncViewVisualState();

      if (
        mode === 'cruise' &&
        state.mile >= totalMiles - 1.5 &&
        isInsidePhoenixCampus(state.truckX, state.truckZ, 20)
      ) {
        jumpToMile(0);
        return;
      }
      if (mode === 'cruise' && state.speedMph < 18) {
        state.speedMph = Math.max(state.speedMph, 22);
        state.speedMps = state.speedMph * MPH_TO_MPS;
      }
      if (prevMode === 'walk') {
        snapDrivingCameraToTruck();
      }
    } else if (mode === 'orbit') {
      state.cameraView = 'orbit';
      syncViewVisualState();
      if (!state.activeVenueId) {
        focusVenue('truck');
        return;
      }
    } else if (mode === 'overview') {
      state.cameraView = 'bird';
      syncViewVisualState();
      if (state.activeVenueId) {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }
      const ov = computeOverviewBounds();
      startCameraTransition({
        toPos: ov.camPos,
        toTarget: ov.center,
        toFov: 48,
        duration: 1.05,
        onComplete: () => {
          if (state.mode === 'overview' && controls) {
            configureOrbitControlsFor('overview');
            controls.target.copy(ov.center);
            controls.enabled = true;
            controls.update();
          }
        },
      });
    }

    emitHudUpdate();
  }

  function setCameraView(view) {
    if (!VALID_VIEWS.has(view)) return;

    if (view === 'walk') {
      toggleWalkMode(true);
      return;
    }
    if (view === 'engine') {
      toggleHoodInspect(true);
      return;
    }

    const prevView = state.cameraView;
    if (state.hoodOpen) {
      setHoodOpenInternal(false);
    }
    if (state.mode === 'walk') {
      state.mode = 'drive';
    }
    state.cameraView = view;

    if (view === 'orbit') {
      syncViewVisualState();
      if (!state.activeVenueId || state.activeVenueId === 'truck') {
        const pose = getTruckOrbitPose();
        startCameraTransition({
          toPos: pose.camPos,
          toTarget: pose.target,
          toFov: 48,
          duration: 0.75,
          onComplete: () => {
            if (
              state.cameraView === 'orbit' &&
              (!state.activeVenueId || state.activeVenueId === 'truck') &&
              controls
            ) {
              const livePose = getTruckOrbitPose();
              configureOrbitControlsFor('truck');
              controls.target.copy(livePose.target);
              controls.enabled = true;
              controls.update();
            }
          },
        });
      } else if (controls) {
        controls.enabled = true;
      }
    } else {
      if (state.activeVenueId) {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }
      if (state.mode === 'orbit' || state.mode === 'overview') {
        state.mode = view === 'cab' ? 'drive' : 'cruise';
      }
      camTransition.active = false;
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }

      if (view === 'cab' && prevView !== 'cab') {
        const winLook = getDefaultWindshieldLook();
        cabLook.targetYaw = winLook.yaw;
        cabLook.targetPitch = winLook.pitch;
        cabLook.yaw = cabLook.targetYaw;
        cabLook.pitch = cabLook.targetPitch;
        cabLook.animating = false;
      }

      syncViewVisualState();

      if (view === 'cab') {
        camera.fov = getCabBaseFov();
        camera.updateProjectionMatrix();
        updateCabCameraImmediate();
      } else if (prevView === 'cab' || prevView === 'walk' || prevView === 'engine') {
        camera.fov = view === 'bird' ? 50 : view === 'hood' ? 60 : 54;
        camera.updateProjectionMatrix();
        snapDrivingCameraToTruck();
      }
    }

    emitHudUpdate();
  }

  function lookAtCabItem(presetName = 'windshield') {
    const preset =
      presetName === 'windshield'
        ? getDefaultWindshieldLook()
        : cabLookPresets[presetName] || getDefaultWindshieldLook();
    if (state.cameraView !== 'cab') {
      setCameraView('cab');
    }
    cabLook.targetYaw = clamp(Number(preset.yaw) || 0, CAB_YAW_MIN, CAB_YAW_MAX);
    cabLook.targetPitch = clamp(Number(preset.pitch) || 0, CAB_PITCH_MIN, CAB_PITCH_MAX);
    cabLook.animating = true;
  }

  function setChecklistDone(oilChecked) {
    state.oilChecked = Boolean(oilChecked);
    emitHudUpdate();
  }

  function jumpToMile(mile) {
    const targetMile = clamp(Number(mile) || 0, 0, totalMiles);
    state.mile = targetMile;
    state.arrivedAtPhoenix = targetMile >= totalMiles - 0.25;
    state.steerAngle = 0;
    state.reversing = false;
    state.braking = false;
    state.offroadDust = 0;
    if (state.hoodOpen) setHoodOpenInternal(false);

    if (state.activeVenueId && state.activeVenueId !== 'truck') {
      state.activeVenueId = null;
      if (typeof onVenueFocus === 'function') onVenueFocus(null);
    }
    if (state.mode === 'orbit' || state.mode === 'overview' || state.mode === 'walk') {
      state.mode = 'cruise';
      if (state.cameraView !== 'cab') {
        state.cameraView = 'chase';
      }
      camTransition.active = false;
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }
      syncViewVisualState();
    }

    if (state.arrivedAtPhoenix) {
      state.speedMph = 0;
    } else if (state.mode === 'cruise') {
      state.speedMph = targetMile < 2 ? 44 : 58;
    } else {
      state.speedMph = clamp(state.speedMph, 0, MAX_SPEED_MPH);
    }
    state.speedMps = state.speedMph * MPH_TO_MPS;

    simulateFuelStateAtMile(targetMile);

    const sample = sampleWorldAtMile(state.mile);
    state.truckX = sample.pos.x + sample.right.x * cruiseLaneOffset;
    state.truckZ = sample.pos.z + sample.right.z * cruiseLaneOffset;
    state.truckHeading = Math.atan2(sample.forward.x, sample.forward.z);
    state.surfaceType = getSurfaceTypeSafe(state.truckX, state.truckZ);

    findNearestSplineSample(state.truckX, state.truckZ, true);
    updateTruckGroundingAndTransform(0.016, true);
    tmpPrevTruckPos.copy(tmpTruckPos);

    state.effectiveSkyT = sample.t;
    state.isNight = state.effectiveSkyT > 0.84;
    syncPbrEnvironmentForNight(state.isNight);
    if (typeof truck?.setHeadlights === 'function') {
      truck.setHeadlights(state.isNight);
    }

    snapDrivingCameraToTruck();
    evaluatePitStop(true);
    emitHudUpdate();
  }

  /**
   * Park F-150 cleanly at any gas station pad, then either step out on foot (`enterWalk=true`) or stay in free-roam drive.
   */
  function moveToStation(stationId, enterWalk = true) {
    const pad = stationPads.find((p) => p && p.id === stationId) || null;
    const zone = pitStopZones.find((z) => z && z.id === stationId) || null;
    const gasRec = gasStops.find((g) => g && g.id === stationId) || null;
    const source = zone || pad || gasRec;

    if (!source) {
      const fallbackStop = FALLBACK_STOPS.find((s) => s.id === stationId);
      if (fallbackStop && Number.isFinite(fallbackStop.mile)) {
        jumpToMile(fallbackStop.mile);
        if (enterWalk) toggleWalkMode(true);
      }
      return false;
    }

    const targetMile = Number.isFinite(source.mile)
      ? clamp(source.mile, 0, totalMiles)
      : Number.isFinite(pad?.mile)
        ? clamp(pad.mile, 0, totalMiles)
        : state.mile;
    const roadSample = sampleWorldAtMile(targetMile);

    // Prefer the front fuel-canopy pitStopZone anchor (local X=+14 on pad) when available
    const anchorX = Number.isFinite(zone?.x)
      ? zone.x
      : Number.isFinite(pad?.x)
        ? pad.x
        : roadSample.pos.x + roadSample.right.x * 22;
    const anchorZ = Number.isFinite(zone?.z)
      ? zone.z
      : Number.isFinite(pad?.z)
        ? pad.z
        : roadSample.pos.z + roadSample.right.z * 22;
    const padHeading = Number.isFinite(pad?.heading)
      ? pad.heading
      : Math.atan2(roadSample.forward.x, roadSample.forward.z);

    const fx = Math.sin(padHeading);
    const fz = Math.cos(padHeading);
    const rx = -Math.cos(padHeading);
    const rz = Math.sin(padHeading);

    let spawnX = anchorX;
    let spawnZ = anchorZ;
    const spawnHeading = padHeading;

    const offsets = [
      [0, 0],
      [0, 4.2],
      [0, -4.2],
      [-5.5, 4.2],
      [5.5, 4.2],
      [-5.5, -4.2],
      [5.5, -4.2],
      [0, 8.5],
      [0, -8.5],
      [-9, 0],
      [9, 0],
      [0, 13],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const cx = anchorX + fx * offsets[i][0] + rx * offsets[i][1];
      const cz = anchorZ + fz * offsets[i][0] + rz * offsets[i][1];
      if (!testPointHullCollision(cx, cz, padHeading, 0.55)) {
        spawnX = cx;
        spawnZ = cz;
        break;
      }
    }

    if (state.hoodOpen) setHoodOpenInternal(false);
    if (state.activeVenueId) {
      state.activeVenueId = null;
      if (typeof onVenueFocus === 'function') onVenueFocus(null);
    }

    simulateFuelStateAtMile(targetMile);
    state.mile = targetMile;
    state.truckX = spawnX;
    state.truckZ = spawnZ;
    state.truckHeading = spawnHeading;
    state.speedMph = 0;
    state.speedMps = 0;
    state.steerAngle = 0;
    state.reversing = false;
    state.braking = false;
    state.throttle = 0;
    state.offroadDust = 0;
    state.surfaceType = getSurfaceTypeSafe(state.truckX, state.truckZ);

    findNearestSplineSample(state.truckX, state.truckZ, true);
    updateTruckGroundingAndTransform(0.016, true);
    tmpPrevTruckPos.copy(tmpTruckPos);

    const routeT =
      typeof world?.getTFromMile === 'function'
        ? clamp(world.getTFromMile(targetMile), 0, 1)
        : clamp(targetMile / totalMiles, 0, 1);
    state.effectiveSkyT = routeT;
    state.isNight = state.effectiveSkyT > 0.84;
    syncPbrEnvironmentForNight(state.isNight);
    if (typeof truck?.setHeadlights === 'function') {
      truck.setHeadlights(state.isNight);
    }

    if (enterWalk) {
      toggleWalkMode(true);

      // P0-11 fix: spawn Jake on the STORE-FACING side of the F-150 & fuel island
      // (pad local -X direction: (-cos(padHeading), +sin(padHeading)) == (rx, rz))
      // so the F-150 is cleanly behind/beside him with a 100% unobstructed walk straight to the sliding doors!
      const storeDirX = rx;
      const storeDirZ = rz;
      const doorAimX = Number.isFinite(pad?.x) ? pad.x + storeDirX * 10.5 : anchorX + storeDirX * 22;
      const doorAimZ = Number.isFinite(pad?.z) ? pad.z + storeDirZ * 10.5 : anchorZ + storeDirZ * 22;

      const isClearOfTruck = (wx, wz) => {
        const hullOffsets = [HULL_FRONT_OFFSET, 0, HULL_REAR_OFFSET];
        for (let k = 0; k < hullOffsets.length; k++) {
          const cx = state.truckX + fx * hullOffsets[k];
          const cz = state.truckZ + fz * hullOffsets[k];
          if (Math.hypot(wx - cx, wz - cz) < 1.62) return false;
        }
        return true;
      };

      const hasClearWalkPath = (wx, wz) => {
        const dx = doorAimX - wx;
        const dz = doorAimZ - wz;
        const len = Math.hypot(dx, dz) || 1;
        const stepCount = Math.min(8, Math.floor(len));
        for (let s = 1; s <= stepCount; s++) {
          const sx = wx + (dx / len) * s;
          const sz = wz + (dz / len) * s;
          if (!isClearOfTruck(sx, sz) || testCircleCollision(sx, sz, WALK_RADIUS + 0.08)) {
            return false;
          }
        }
        return true;
      };

      // Try clean positions on the store-facing side of the parked F-150 (close to fuel pumps AND crosswalk)
      const walkCandidates = [
        [2.6, 0.0],
        [3.4, 0.0],
        [3.2, 2.2],
        [3.2, -2.2],
        [4.5, 0.0],
        [4.5, 2.8],
        [4.5, -2.8],
        [6.0, 0.0],
        [7.5, 0.0],
        [9.0, 0.0],
      ];

      let placedWalk = false;
      for (let i = 0; i < walkCandidates.length; i++) {
        const [dStore, dAlong] = walkCandidates[i];
        const wx = state.truckX + storeDirX * dStore + fx * dAlong;
        const wz = state.truckZ + storeDirZ * dStore + fz * dAlong;
        if (
          isClearOfTruck(wx, wz) &&
          !testCircleCollision(wx, wz, WALK_RADIUS + 0.18) &&
          hasClearWalkPath(wx, wz)
        ) {
          state.walkX = wx;
          state.walkZ = wz;
          state.walkY = getGroundYSafe(wx, wz, state.truckY);
          placedWalk = true;
          break;
        }
      }

      if (!placedWalk) {
        // Fallback: open crosswalk right in front of the store doors (pad center local X=0, Z=0)
        const wx = Number.isFinite(pad?.x) ? pad.x + storeDirX * 2.0 : state.truckX + storeDirX * 5.0;
        const wz = Number.isFinite(pad?.z) ? pad.z + storeDirZ * 2.0 : state.truckZ + storeDirZ * 5.0;
        if (!testCircleCollision(wx, wz, WALK_RADIUS + 0.12)) {
          state.walkX = wx;
          state.walkZ = wz;
          state.walkY = getGroundYSafe(wx, wz, state.truckY);
        }
      }

      if (Math.hypot(doorAimX - state.walkX, doorAimZ - state.walkZ) > 1.0) {
        state.walkYaw = Math.atan2(doorAimX - state.walkX, doorAimZ - state.walkZ);
        state.walkPitch = -0.02;
        updateWalkCameraImmediate();
      }
      evaluateWalkInteractables(true);
    } else {
      state.mode = 'drive';
      if (state.cameraView === 'orbit' || state.cameraView === 'walk' || state.cameraView === 'engine') {
        state.cameraView = 'chase';
      }
      camTransition.active = false;
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }
      syncViewVisualState();
      snapDrivingCameraToTruck();
    }

    evaluatePitStop(true);
    emitHudUpdate();
    return true;
  }

  function walkToStation(stationId) {
    return moveToStation(stationId, true);
  }

  function driveToStation(stationId) {
    return moveToStation(stationId, false);
  }

  function resolveVenueDriveSpawn(venue) {
    if (venue?.driveSpawn) {
      const ds = venue.driveSpawn;
      const sx = Number.isFinite(ds.x) ? ds.x : Number.isFinite(ds.pos?.x) ? ds.pos.x : null;
      const sz = Number.isFinite(ds.z) ? ds.z : Number.isFinite(ds.pos?.z) ? ds.pos.z : null;
      if (sx !== null && sz !== null) {
        const heading = Number.isFinite(venue.driveHeading)
          ? venue.driveHeading
          : Number.isFinite(ds.heading)
            ? ds.heading
            : Math.atan2((venue.target?.x ?? hubOrigin.x) - sx, (venue.target?.z ?? hubOrigin.z) - sz);
        if (!testPointHullCollision(sx, sz, heading, 0.4)) {
          return { x: sx, z: sz, heading };
        }
      }
    }

    const targetVec = toVector3(THREE, venue?.target, hubOrigin);
    const pose = resolveVenueCameraPose(venue || { target: hubOrigin, camOffset: [24, 16, 24] });

    let dirX = pose.camPos.x - targetVec.x;
    let dirZ = pose.camPos.z - targetVec.z;
    const dirLen = Math.hypot(dirX, dirZ);
    if (dirLen > 1e-3) {
      dirX /= dirLen;
      dirZ /= dirLen;
    } else {
      dirX = -1;
      dirZ = 0;
    }

    const preferredDistById = {
      garage: 23,
      pcc: 28,
      sonesta: 27,
      hie: 26,
      rally: 29,
      nightlife: 24,
    };
    const baseDist = preferredDistById[venue?.id] || 26;

    const angleTries = [0, 0.32, -0.32, 0.65, -0.65, Math.PI * 0.5, -Math.PI * 0.5];
    for (let a = 0; a < angleTries.length; a++) {
      const ang = angleTries[a];
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const rx = dirX * cosA - dirZ * sinA;
      const rz = dirX * sinA + dirZ * cosA;

      for (let dist = baseDist; dist <= baseDist + 36; dist += 4) {
        const cx = clamp(
          targetVec.x + rx * dist,
          hubOrigin.x - campusHalfSize + 10,
          hubOrigin.x + campusHalfSize - 10
        );
        const cz = clamp(
          targetVec.z + rz * dist,
          hubOrigin.z - campusHalfSize + 10,
          hubOrigin.z + campusHalfSize - 10
        );
        const heading = normalizeAngle(Math.atan2(targetVec.x - cx, targetVec.z - cz) + 0.14);
        if (!testPointHullCollision(cx, cz, heading, 0.75)) {
          return { x: cx, z: cz, heading };
        }
      }
    }

    return {
      x: hubOrigin.x - 14,
      z: hubOrigin.z + 3,
      heading: Math.PI / 2,
    };
  }

  function driveToVenue(venueId) {
    if (state.hoodOpen) setHoodOpenInternal(false);

    if (!venueId || venueId === 'truck') {
      if (state.activeVenueId) {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }
      state.mode = 'drive';
      if (state.cameraView === 'orbit' || state.cameraView === 'walk' || state.cameraView === 'engine') {
        state.cameraView = 'chase';
      }
      camTransition.active = false;
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }
      syncViewVisualState();
      snapDrivingCameraToTruck();
      emitHudUpdate();
      return;
    }

    const found = venueList.find((v) => v && v.id === venueId) || null;
    const spawn = resolveVenueDriveSpawn(found || { id: venueId, target: hubOrigin });

    const prevMile = state.mile;
    state.activeVenueId = null;
    if (typeof onVenueFocus === 'function') onVenueFocus(null);

    state.mode = 'drive';
    if (state.cameraView === 'orbit' || state.cameraView === 'walk' || state.cameraView === 'engine') {
      state.cameraView = 'chase';
    }
    camTransition.active = false;
    if (controls) {
      controls.enabled = false;
      controls.autoRotate = false;
    }
    syncViewVisualState();

    state.truckX = spawn.x;
    state.truckZ = spawn.z;
    state.truckHeading = spawn.heading;
    state.speedMph = 0;
    state.speedMps = 0;
    state.steerAngle = 0;
    state.reversing = false;
    state.braking = false;
    state.throttle = 0;
    state.offroadDust = 0;
    state.surfaceType = getSurfaceTypeSafe(state.truckX, state.truckZ);

    const near = findNearestSplineSample(state.truckX, state.truckZ, true);
    state.mile = clamp(near.mile, 0, totalMiles);
    state.arrivedAtPhoenix = true;

    if (prevMile < totalMiles - 25) {
      simulateFuelStateAtMile(state.mile);
    }

    updateTruckGroundingAndTransform(0.016, true);
    tmpPrevTruckPos.copy(tmpTruckPos);

    state.effectiveSkyT = 0.94;
    state.isNight = true;
    syncPbrEnvironmentForNight(true);
    if (typeof truck?.setHeadlights === 'function') {
      truck.setHeadlights(true);
    }

    snapDrivingCameraToTruck();
    evaluatePitStop(true);
    emitHudUpdate();
  }

  /**
   * Parks the F-150 cleanly outside ANY Phoenix venue & steps Jake out in Walk Mode facing its walk-in entrance!
   */
  function walkToVenue(venueId) {
    if (!venueId || venueId === 'truck') {
      toggleWalkMode(true);
      return true;
    }

    driveToVenue(venueId);
    toggleWalkMode(true);

    const found = venueList.find((v) => v && v.id === venueId) || null;
    if (found?.walkSpawn) {
      const ws = found.walkSpawn;
      const wx = Number.isFinite(ws.x) ? ws.x : Number.isFinite(ws.pos?.x) ? ws.pos.x : null;
      const wz = Number.isFinite(ws.z) ? ws.z : Number.isFinite(ws.pos?.z) ? ws.pos.z : null;
      if (wx !== null && wz !== null && !testCircleCollision(wx, wz, WALK_RADIUS + 0.1)) {
        state.walkX = wx;
        state.walkZ = wz;
        state.walkY = getGroundYSafe(wx, wz, state.truckY);
      }
    }

    if (Number.isFinite(found?.walkHeading)) {
      state.walkYaw = found.walkHeading;
      state.walkPitch = -0.02;
      updateWalkCameraImmediate();
    } else {
      const anchorKey = venueId === 'nightlife' ? 'cornish' : venueId;
      const anchor = venueAnchors && (venueAnchors[venueId] || venueAnchors[anchorKey]);
      const aimVec = anchor && Number.isFinite(anchor.x)
        ? { x: anchor.x, z: anchor.z }
        : found?.target
          ? toVector3(THREE, found.target, hubOrigin)
          : hubOrigin;

      if (Math.hypot(aimVec.x - state.walkX, aimVec.z - state.walkZ) > 1.0) {
        state.walkYaw = Math.atan2(aimVec.x - state.walkX, aimVec.z - state.walkZ);
        state.walkPitch = -0.02;
        updateWalkCameraImmediate();
      }
    }

    evaluateWalkInteractables(true);
    emitHudUpdate();
    return true;
  }

  function focusVenue(venueId) {
    if (!venueId) {
      state.activeVenueId = null;
      if (typeof onVenueFocus === 'function') onVenueFocus(null);
      setMode('cruise');
      return;
    }

    if (state.hoodOpen) setHoodOpenInternal(false);

    const found = venueList.find((v) => v && v.id === venueId) || null;
    const isTruck = venueId === 'truck' || Boolean(found?.isTruckFocus);

    if (isTruck) {
      state.activeVenueId = 'truck';
      state.cameraView = 'orbit';
      if (state.mode === 'overview' || state.mode === 'walk') state.mode = 'orbit';
      syncViewVisualState();

      const pose = getTruckOrbitPose();
      startCameraTransition({
        toPos: pose.camPos,
        toTarget: pose.target,
        toFov: 48,
        duration: 0.9,
        onComplete: () => {
          if (state.activeVenueId === 'truck' && state.cameraView === 'orbit' && controls) {
            const livePose = getTruckOrbitPose();
            configureOrbitControlsFor('truck');
            controls.target.copy(livePose.target);
            controls.enabled = true;
            controls.update();
          }
        },
      });

      const truckVenueObj = found || {
        id: 'truck',
        name: 'Your 2009 F-150 4×4',
        subtitle: 'XL SuperCab · Red · 5.4L V8',
        badge: 'YOUR RIG',
        isTruckFocus: true,
        description: '4×4 SuperCab ready for the 406.2-mile Sonoran desert run.',
        actions: [],
      };
      if (typeof onVenueFocus === 'function') onVenueFocus(truckVenueObj);
      emitHudUpdate();
      return;
    }

    if (!found) return;

    state.activeVenueId = found.id;
    state.mode = 'orbit';
    state.cameraView = 'orbit';
    state.speedMph = 0;
    state.speedMps = 0;
    state.reversing = false;
    syncViewVisualState();

    const pose = resolveVenueCameraPose(found);
    const dist = pose.camPos.distanceTo(pose.target);

    startCameraTransition({
      toPos: pose.camPos,
      toTarget: pose.target,
      toFov: 46,
      duration: 1.05,
      onComplete: () => {
        if (state.activeVenueId === found.id && controls) {
          configureOrbitControlsFor('venue', dist);
          controls.target.copy(pose.target);
          controls.enabled = true;
          controls.update();
        }
      },
    });

    if (typeof onVenueFocus === 'function') onVenueFocus(found);
    emitHudUpdate();
  }

  function setFuelConfig({ tankCap, mpg } = {}) {
    if (Number.isFinite(Number(tankCap)) && Number(tankCap) > 10) {
      state.tankCap = Number(tankCap);
      state.fuelGal = Math.min(state.fuelGal, state.tankCap);
    }
    if (Number.isFinite(Number(mpg)) && Number(mpg) >= 6 && Number(mpg) <= 40) {
      state.mpg = Number(mpg);
    }
    evaluatePitStop(true);
    emitHudUpdate();
  }

  function refuelNow(opts = {}) {
    const stop = state.activeStop || (state.fuelGal < state.tankCap - 1 ? buildReserveStop() : null);
    if (!stop || stop.gallons <= 0) return false;

    const addGal = Math.min(stop.gallons, Math.max(0, state.tankCap - state.fuelGal));
    if (addGal <= 0.05) return false;

    const cost = round2(addGal * stop.price);
    const saved = round2(addGal * Math.max(0, LA_METRO_REG87_PRICE - stop.price));

    state.totalSpent = round2(state.totalSpent + cost);
    state.savedVsLa = round2(state.savedVsLa + saved);

    const stationId = opts.stationId || (stop.id !== 'reserve' ? stop.id : null);
    const isNearPhysicalStation =
      Boolean(opts.physicalPump || stop.underCanopy) &&
      Boolean(stationId) &&
      typeof stations?.startPumping === 'function';

    fuelAnim.active = true;
    fuelAnim.elapsed = 0;
    fuelAnim.duration = isNearPhysicalStation
      ? clamp(1.35 + addGal * 0.045, 1.5, 2.7)
      : stop.isFullFill
        ? 1.0
        : 0.75;
    fuelAnim.fromGal = state.fuelGal;
    fuelAnim.toGal = clamp(state.fuelGal + addGal, 0, state.tankCap);
    fuelAnim.addGal = addGal;
    fuelAnim.unitPrice = stop.price;
    fuelAnim.stationId = stationId;
    fuelAnim.physicalPump = isNearPhysicalStation;

    if (stop.id && stop.id !== 'reserve') {
      refueledStopIds.add(stop.id);
    }

    if (isNearPhysicalStation) {
      getTruckFuelPortWorldPos(tmpFuelPortWorld);
      try {
        stations.startPumping(stationId, tmpFuelPortWorld);
      } catch {}
      audio.setPumping(true);
    } else {
      audio.playRefuelChime();
    }

    state.activeStop = null;
    lastReportedStopKey = null;
    if (typeof onPitStop === 'function') onPitStop(null);
    emitHudUpdate();
    return true;
  }

  /**
   * Immediately stops an active live 3D gas pump session, retracts the hose, plays shutoff clunk,
   * and reconciles fuel spend/savings to the exact gallons pumped so far (P0-11 fix).
   */
  function stopPumping() {
    const wasActive = fuelAnim.active;
    if (wasActive) {
      const actualAdded = Math.max(0, state.fuelGal - fuelAnim.fromGal);
      const unpumped = Math.max(0, fuelAnim.addGal - actualAdded);
      if (unpumped > 0.02) {
        const refundCost = round2(unpumped * fuelAnim.unitPrice);
        const refundSaved = round2(unpumped * Math.max(0, LA_METRO_REG87_PRICE - fuelAnim.unitPrice));
        state.totalSpent = Math.max(0, round2(state.totalSpent - refundCost));
        state.savedVsLa = Math.max(0, round2(state.savedVsLa - refundSaved));
      }
      fuelAnim.active = false;
      fuelAnim.physicalPump = false;
      audio.setPumping(false);
      audio.playPumpShutoff();
    } else {
      audio.setPumping(false);
    }

    if (typeof stations?.stopPumping === 'function') {
      try {
        stations.stopPumping();
      } catch {}
    }
    if (typeof onPumpUpdate === 'function') {
      onPumpUpdate({ active: false });
    }
    if (wasActive) {
      evaluatePitStop(true);
      emitHudUpdate();
    }
    return wasActive;
  }

  function setTouchInput(key, pressed) {
    const isDown = Boolean(pressed);
    const normalized =
      key === 'gas' || key === 'accelerate'
        ? 'up'
        : key === 'brake' || key === 'reverse'
          ? 'down'
          : key;

    if (!(normalized in touchKeys)) return;
    touchKeys[normalized] = isDown;

    if (
      isDown &&
      state.mode !== 'walk' &&
      state.cameraView !== 'engine' &&
      (state.mode === 'cruise' || (state.mode === 'orbit' && state.activeVenueId === 'truck'))
    ) {
      setMode('drive');
    }
  }

  function toggleAudio() {
    const nowOn = audio.toggle();
    emitHudUpdate();
    return nowOn;
  }

  function getState() {
    return buildStateSnapshot();
  }

  function resize() {
    const parent = canvas.parentElement;
    const width = Math.max(
      1,
      Math.floor(
        canvas.clientWidth ||
          (parent && parent.clientWidth) ||
          (typeof window !== 'undefined' ? window.innerWidth : 1280)
      )
    );
    const height = Math.max(
      1,
      Math.floor(
        canvas.clientHeight ||
          (parent && parent.clientHeight) ||
          (typeof window !== 'undefined' ? window.innerHeight : 720)
      )
    );
    renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    if (state.cameraView === 'cab') {
      camera.fov = getCabBaseFov();
    }
    camera.updateProjectionMatrix();
  }

  // --- 3D Raycasters & Pointer Look Handlers (Cab + Walk + 5.4L V8 Engine Bay) ---
  function extractTaggedUserData(obj, key) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData[key]) {
        return cur.userData;
      }
      cur = cur.parent;
    }
    return null;
  }

  function setRaycasterFromClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    return true;
  }

  function raycastCabAtClient(clientX, clientY) {
    if (state.cameraView !== 'cab' || !cab || typeof cab.getInteractiveMeshes !== 'function') {
      return null;
    }
    const meshes = cab.getInteractiveMeshes();
    if (!Array.isArray(meshes) || meshes.length === 0) return null;
    if (!setRaycasterFromClient(clientX, clientY)) return null;

    const hits = raycaster.intersectObjects(meshes, true);
    for (let i = 0; i < hits.length; i++) {
      const ud = extractTaggedUserData(hits[i].object, 'cabItem');
      if (ud) {
        const actUd = extractTaggedUserData(hits[i].object, 'cabAction');
        return {
          id: ud.cabItem,
          label: ud.cabLabel || ud.cabItem,
          action: actUd ? actUd.cabAction : ud.cabAction || null,
        };
      }
    }
    return null;
  }

  function raycastEngineAtClient(clientX, clientY) {
    if (
      state.cameraView !== 'engine' ||
      !engineBay ||
      typeof engineBay.getInteractiveMeshes !== 'function'
    ) {
      return null;
    }
    const meshes = engineBay.getInteractiveMeshes();
    if (!Array.isArray(meshes) || meshes.length === 0) return null;
    if (!setRaycasterFromClient(clientX, clientY)) return null;

    const hits = raycaster.intersectObjects(meshes, true);
    for (let i = 0; i < hits.length; i++) {
      const ud = extractTaggedUserData(hits[i].object, 'enginePart');
      if (ud) {
        return {
          id: ud.enginePart,
          label: ud.engineLabel || ud.enginePart,
          info: ud.engineInfo || '',
        };
      }
    }
    return null;
  }

  function handleCanvasPointerDown(e) {
    if (typeof e.button === 'number' && e.button !== 0) return;

    const kind =
      state.cameraView === 'cab'
        ? 'cab'
        : state.mode === 'walk'
          ? 'walk'
          : state.cameraView === 'engine'
            ? 'engine'
            : null;
    if (!kind) return;

    pointerDrag.active = true;
    pointerDrag.kind = kind;
    pointerDrag.pointerId = e.pointerId;
    pointerDrag.startX = e.clientX;
    pointerDrag.startY = e.clientY;
    pointerDrag.lastX = e.clientX;
    pointerDrag.lastY = e.clientY;
    pointerDrag.totalMoved = 0;

    if (kind !== 'engine' && typeof canvas.setPointerCapture === 'function' && e.pointerId !== undefined) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
    }
  }

  function handleCanvasPointerMove(e) {
    if (state.cameraView === 'cab') {
      if (
        pointerDrag.active &&
        pointerDrag.kind === 'cab' &&
        (pointerDrag.pointerId === null || e.pointerId === pointerDrag.pointerId)
      ) {
        const dx = e.clientX - pointerDrag.lastX;
        const dy = e.clientY - pointerDrag.lastY;
        pointerDrag.lastX = e.clientX;
        pointerDrag.lastY = e.clientY;
        pointerDrag.totalMoved += Math.hypot(dx, dy);

        if (pointerDrag.totalMoved >= 4) {
          cabLook.animating = false;
          const yawSens = isMobile ? 0.0062 : 0.0052;
          const pitchSens = isMobile ? 0.0052 : 0.0044;
          cabLook.targetYaw = clamp(cabLook.targetYaw + dx * yawSens, CAB_YAW_MIN, CAB_YAW_MAX);
          cabLook.targetPitch = clamp(cabLook.targetPitch + dy * pitchSens, CAB_PITCH_MIN, CAB_PITCH_MAX);
          if (canvas?.style) canvas.style.cursor = 'grabbing';
          if (cabLook.hoveredId !== null) {
            cabLook.hoveredId = null;
            if (typeof cab?.setHoveredItem === 'function') cab.setHoveredItem(null);
            if (typeof onCabHover === 'function') onCabHover(null);
          }
          return;
        }
      }

      const hit = raycastCabAtClient(e.clientX, e.clientY);
      const nextId = hit ? hit.id : null;
      if (nextId !== cabLook.hoveredId) {
        cabLook.hoveredId = nextId;
        if (typeof cab?.setHoveredItem === 'function') cab.setHoveredItem(nextId);
      }
      if (canvas?.style) canvas.style.cursor = nextId ? 'pointer' : 'grab';
      if (typeof onCabHover === 'function') {
        onCabHover(hit ? { id: hit.id, label: hit.label, screenX: e.clientX, screenY: e.clientY } : null);
      }
      return;
    }

    if (state.mode === 'walk') {
      if (
        pointerDrag.active &&
        pointerDrag.kind === 'walk' &&
        (pointerDrag.pointerId === null || e.pointerId === pointerDrag.pointerId)
      ) {
        const dx = e.clientX - pointerDrag.lastX;
        const dy = e.clientY - pointerDrag.lastY;
        pointerDrag.lastX = e.clientX;
        pointerDrag.lastY = e.clientY;
        pointerDrag.totalMoved += Math.hypot(dx, dy);

        if (pointerDrag.totalMoved >= 3) {
          const sens = isMobile ? 0.0062 : 0.0048;
          state.walkYaw = normalizeAngle(state.walkYaw + dx * sens);
          state.walkPitch = clamp(state.walkPitch + dy * sens, WALK_PITCH_MIN, WALK_PITCH_MAX);
          if (canvas?.style) canvas.style.cursor = 'grabbing';
        }
      } else if (canvas?.style) {
        canvas.style.cursor = state.activeInteractable ? 'pointer' : 'grab';
      }
      return;
    }

    if (state.cameraView === 'engine') {
      if (pointerDrag.active && pointerDrag.kind === 'engine') {
        const dx = e.clientX - pointerDrag.lastX;
        const dy = e.clientY - pointerDrag.lastY;
        pointerDrag.lastX = e.clientX;
        pointerDrag.lastY = e.clientY;
        pointerDrag.totalMoved += Math.hypot(dx, dy);
        if (pointerDrag.totalMoved >= 6) return;
      }

      const hit = raycastEngineAtClient(e.clientX, e.clientY);
      const nextPart = hit ? hit.id : null;
      if (nextPart !== engineInspectState.hoveredPartId) {
        engineInspectState.hoveredPartId = nextPart;
        if (typeof engineBay?.setHoveredPart === 'function') {
          engineBay.setHoveredPart(nextPart);
        }
      }
      if (canvas?.style) canvas.style.cursor = nextPart ? 'pointer' : 'grab';
      if (typeof onEnginePartHover === 'function') {
        onEnginePartHover(
          hit ? { id: hit.id, label: hit.label, info: hit.info, screenX: e.clientX, screenY: e.clientY } : null
        );
      }
    }
  }

  function handleCanvasPointerUp(e) {
    if (!pointerDrag.active) return;
    if (pointerDrag.pointerId !== null && e.pointerId !== undefined && e.pointerId !== pointerDrag.pointerId) {
      return;
    }

    const wasClick = pointerDrag.totalMoved < 6;
    const kind = pointerDrag.kind;
    const pid = pointerDrag.pointerId;
    pointerDrag.active = false;
    pointerDrag.kind = null;
    pointerDrag.pointerId = null;

    if (kind !== 'engine' && typeof canvas.releasePointerCapture === 'function' && pid !== null && pid !== undefined) {
      try {
        canvas.releasePointerCapture(pid);
      } catch {}
    }

    if (!wasClick) {
      if (
        canvas?.style &&
        (state.cameraView === 'cab' || state.mode === 'walk' || state.cameraView === 'engine')
      ) {
        canvas.style.cursor = 'grab';
      }
      return;
    }

    if (kind === 'cab' && state.cameraView === 'cab') {
      const hit = raycastCabAtClient(e.clientX, e.clientY);
      if (hit) {
        if (typeof cab?.triggerItemAnim === 'function') {
          cab.triggerItemAnim(hit.id);
        }
        if (hit.id === 'hood_latch') {
          toggleHoodInspect(true);
          if (typeof onCabInteract === 'function') {
            onCabInteract({ id: 'hood_latch', label: hit.label });
          }
        } else if (hit.id === 'radio' || hit.id === 'radio_next' || hit.id === 'radio_toggle') {
          const radioAct = hit.action || hit.id;
          let station = null;
          if (radioAct === 'radio_toggle' && typeof cab?.radio?.toggleMute === 'function') {
            const info = getRadioState();
            if (info.index === 0 && typeof cab?.radio?.nextStation === 'function') {
              station = cab.radio.nextStation();
            } else {
              cab.radio.toggleMute();
              station = typeof cab?.radio?.getStation === 'function' ? cab.radio.getStation() : null;
            }
          } else if (typeof cab?.radio?.nextStation === 'function') {
            station = cab.radio.nextStation();
          }
          const radioInfo = buildRadioPayload(station);
          if (typeof onCabInteract === 'function') {
            onCabInteract({
              id: 'radio',
              subId: radioAct,
              label: hit.label,
              station: radioInfo.station,
              playing: radioInfo.playing,
            });
          }
          emitHudUpdate();
        } else {
          if (typeof onCabInteract === 'function') {
            onCabInteract({ id: hit.id, label: hit.label });
          }
        }
      }
    } else if (kind === 'engine' && state.cameraView === 'engine') {
      const hit = raycastEngineAtClient(e.clientX, e.clientY);
      if (hit) {
        if (typeof engineBay?.triggerPartInspect === 'function') {
          engineBay.triggerPartInspect(hit.id);
        }
        if (typeof onEnginePartClick === 'function') {
          onEnginePartClick({ id: hit.id, label: hit.label, info: hit.info });
        }
      }
    } else if (kind === 'walk' && state.mode === 'walk') {
      if (state.activeInteractable) {
        triggerWalkInteract(state.activeInteractable);
      }
    }
  }

  function handleCanvasPointerLeave() {
    if (pointerDrag.active) return;
    if (state.cameraView === 'cab' && cabLook.hoveredId !== null) {
      cabLook.hoveredId = null;
      if (typeof cab?.setHoveredItem === 'function') cab.setHoveredItem(null);
      if (typeof onCabHover === 'function') onCabHover(null);
    }
    if (state.cameraView === 'engine' && engineInspectState.hoveredPartId !== null) {
      engineInspectState.hoveredPartId = null;
      if (typeof engineBay?.setHoveredPart === 'function') engineBay.setHoveredPart(null);
      if (typeof onEnginePartHover === 'function') onEnginePartHover(null);
    }
  }

  // --- Event Listeners (Keyboard, Pointer, ResizeObserver, Orientation, Visibility) ---
  function clearInputs() {
    keys.up = false;
    keys.down = false;
    keys.left = false;
    keys.right = false;
    keys.space = false;
    keys.shift = false;
    touchKeys.up = false;
    touchKeys.down = false;
    touchKeys.left = false;
    touchKeys.right = false;
    pointerDrag.active = false;
  }

  function triggerInstantDriveTakeover() {
    if (state.mode === 'walk' || state.cameraView === 'engine') return;
    if (state.mode === 'cruise' || (state.mode === 'orbit' && state.activeVenueId === 'truck')) {
      setMode('drive');
    }
  }

  function handleKeyDown(e) {
    if (isEditableTarget(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const code = e.code;
    const key = (e.key || '').toLowerCase();

    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      keys.shift = true;
      return;
    }

    if (code === 'KeyW' || code === 'ArrowUp') {
      keys.up = true;
      triggerInstantDriveTakeover();
      if (code === 'ArrowUp') e.preventDefault();
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      keys.down = true;
      triggerInstantDriveTakeover();
      if (code === 'ArrowDown') e.preventDefault();
    } else if (code === 'KeyA' || code === 'ArrowLeft') {
      keys.left = true;
      triggerInstantDriveTakeover();
      if (code === 'ArrowLeft') e.preventDefault();
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      keys.right = true;
      triggerInstantDriveTakeover();
      if (code === 'ArrowRight') e.preventDefault();
    } else if (code === 'Space') {
      keys.space = true;
      triggerInstantDriveTakeover();
      e.preventDefault();
    } else if (code === 'KeyF' && !e.repeat) {
      if (state.cameraView === 'engine') {
        toggleHoodInspect(false);
      } else {
        toggleWalkMode();
      }
    } else if (code === 'KeyH' && !e.repeat) {
      toggleHoodInspect();
    } else if (code === 'KeyC' && !e.repeat) {
      if (state.cameraView === 'engine') {
        toggleHoodInspect(false);
      } else if (state.mode === 'walk') {
        toggleWalkMode(false);
      } else {
        const idx = CAMERA_CYCLE_ORDER.indexOf(state.cameraView);
        const nextView = CAMERA_CYCLE_ORDER[(idx + 1) % CAMERA_CYCLE_ORDER.length];
        setCameraView(nextView);
      }
    } else if (code === 'KeyR' && !e.repeat && state.cameraView === 'cab') {
      lookAtCabItem('windshield');
    } else if (code === 'KeyE' && !e.repeat) {
      if (state.mode === 'walk') {
        if (!triggerWalkInteract()) {
          refuelNow();
        }
      } else {
        refuelNow();
      }
    } else if (code === 'KeyM' && !e.repeat) {
      toggleAudio();
    } else if (!e.repeat && key >= '1' && key <= '7') {
      const targetMile = QUICK_JUMP_MILES[Number(key)];
      if (Number.isFinite(targetMile)) {
        jumpToMile(targetMile);
      }
    }
  }

  function handleKeyUp(e) {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') keys.up = false;
    else if (code === 'KeyS' || code === 'ArrowDown') keys.down = false;
    else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = false;
    else if (code === 'KeyD' || code === 'ArrowRight') keys.right = false;
    else if (code === 'Space') keys.space = false;
    else if (code === 'ShiftLeft' || code === 'ShiftRight') keys.shift = false;
  }

  let orientationTimeout = null;
  function handleOrientationChange() {
    resize();
    if (orientationTimeout) clearTimeout(orientationTimeout);
    orientationTimeout = setTimeout(resize, 140);
  }

  function handleVisibilityChange() {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      clearInputs();
      audio.setSuspended(true);
    } else {
      audio.setSuspended(false);
    }
  }

  let resizeObserver = null;
  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', handleCanvasPointerDown);
    canvas.addEventListener('pointermove', handleCanvasPointerMove);
    canvas.addEventListener('pointerup', handleCanvasPointerUp);
    canvas.addEventListener('pointercancel', handleCanvasPointerUp);
    canvas.addEventListener('pointerleave', handleCanvasPointerLeave);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearInputs);
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', handleOrientationChange);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(canvas.parentElement || canvas);
  }

  // --- Physics & Simulation Steps ---
  function stepFuelAnimation(dt) {
    if (!fuelAnim.active) return;
    fuelAnim.elapsed += dt;
    const u = clamp(fuelAnim.elapsed / fuelAnim.duration, 0, 1);
    const eased = fuelAnim.physicalPump ? u : easeInOutCubic(u);
    state.fuelGal = lerp(fuelAnim.fromGal, fuelAnim.toGal, eased);

    // Tick the physical 3D fuel dispenser digital LCD readout + GTA Pump HUD live in real time!
    const pumpedGal = fuelAnim.addGal * u;
    const pumpedDollars = pumpedGal * fuelAnim.unitPrice;
    if (fuelAnim.physicalPump && fuelAnim.stationId && typeof stations?.updatePumpReadout === 'function') {
      try {
        stations.updatePumpReadout(fuelAnim.stationId, pumpedGal, pumpedDollars, fuelAnim.unitPrice);
      } catch {}
    }
    if (typeof onPumpUpdate === 'function') {
      onPumpUpdate({
        active: u < 1,
        gallons: pumpedGal,
        dollars: pumpedDollars,
        unitPrice: fuelAnim.unitPrice,
        stationId: fuelAnim.stationId,
      });
    }

    if (u >= 1) {
      state.fuelGal = fuelAnim.toGal;
      const wasPhysical = fuelAnim.physicalPump;
      fuelAnim.active = false;
      fuelAnim.physicalPump = false;
      if (wasPhysical) {
        audio.setPumping(false);
        audio.playPumpShutoff();
        if (typeof stations?.stopPumping === 'function') {
          try {
            stations.stopPumping();
          } catch {}
        }
      }
      if (typeof onPumpUpdate === 'function') {
        onPumpUpdate({ active: false });
      }
      evaluatePitStop(true);
      emitHudUpdate();
    }
  }

  function stepWalkPhysics(dt) {
    const moveFwd = (keys.up || touchKeys.up ? 1 : 0) - (keys.down || touchKeys.down ? 1 : 0);
    const moveLeft = (keys.left || touchKeys.left ? 1 : 0) - (keys.right || touchKeys.right ? 1 : 0);

    const maxSpeed = keys.shift ? SPRINT_SPEED_MPS : WALK_SPEED_MPS;
    const fwdX = Math.sin(state.walkYaw);
    const fwdZ = Math.cos(state.walkYaw);
    const leftX = Math.cos(state.walkYaw);
    const leftZ = -Math.sin(state.walkYaw);

    let wishX = fwdX * moveFwd + leftX * moveLeft;
    let wishZ = fwdZ * moveFwd + leftZ * moveLeft;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1e-4) {
      wishX = (wishX / wishLen) * maxSpeed;
      wishZ = (wishZ / wishLen) * maxSpeed;
    }

    const alpha = dampFactor(14, dt);
    state.walkVelX = lerp(state.walkVelX, wishX, alpha);
    state.walkVelZ = lerp(state.walkVelZ, wishZ, alpha);

    state.walkX += state.walkVelX * dt;
    state.walkZ += state.walkVelZ * dt;

    resolveWalkCollisions();

    const targetWalkY = getGroundYSafe(state.walkX, state.walkZ, state.walkY);
    state.walkY = lerp(state.walkY, targetWalkY, dampFactor(22, dt));
    state.surfaceType = getSurfaceTypeSafe(state.walkX, state.walkZ);

    const horizSpeed = Math.hypot(state.walkVelX, state.walkVelZ);
    if (horizSpeed > 0.45) {
      state.walkBobPhase += dt * (keys.shift ? 12.5 : 8.8);
      const bobTarget =
        Math.sin(state.walkBobPhase) * 0.042 * clamp(horizSpeed / WALK_SPEED_MPS, 0, 1.2);
      state.walkBobY = lerp(state.walkBobY, bobTarget, dampFactor(14, dt));

      // Subtle rhythmic footstep audio synced to stride troughs
      const stepCycle = Math.floor(state.walkBobPhase / Math.PI);
      if (stepCycle !== lastWalkStepCycle) {
        lastWalkStepCycle = stepCycle;
        audio.playFootstep(state.surfaceType);
      }
    } else {
      state.walkBobY = lerp(state.walkBobY, 0, dampFactor(10, dt));
    }

    const near = findNearestSplineSample(state.walkX, state.walkZ);
    state.mile = clamp(near.mile, 0, totalMiles);

    if (!isInsidePhoenixCampus(state.walkX, state.walkZ, 8) && near.distToRoad > CORRIDOR_HARD_LIMIT) {
      const toX = near.x - state.walkX;
      const toZ = near.z - state.walkZ;
      const dist = Math.hypot(toX, toZ) || 1;
      const pull = dist - CORRIDOR_HARD_LIMIT;
      state.walkX += (toX / dist) * pull;
      state.walkZ += (toZ / dist) * pull;
    }

    evaluateWalkInteractables(false);
    evaluatePitStop(false);
  }

  function stepDrivingPhysics(dt) {
    if (state.mode === 'walk') {
      state.throttle = 0;
      state.braking = false;
      state.reversing = false;
      state.offroadDust = lerp(state.offroadDust, 0, dampFactor(6, dt));
      stepWalkPhysics(dt);
      return;
    }

    if (state.cameraView === 'engine') {
      const revPressed = keys.up || keys.space || touchKeys.up;
      engineRevThrottle = lerp(
        engineRevThrottle,
        revPressed ? 1.0 : 0.0,
        dampFactor(revPressed ? 9 : 5, dt)
      );
      state.throttle = engineRevThrottle;
      state.braking = false;
      state.reversing = false;
      state.offroadDust = lerp(state.offroadDust, 0, dampFactor(8, dt));
      return;
    }

    const inspectingFixedVenue = Boolean(state.activeVenueId && state.activeVenueId !== 'truck');
    const isDrivingOrCruising =
      (state.mode === 'cruise' || state.mode === 'drive') && !inspectingFixedVenue;

    if (!isDrivingOrCruising) {
      state.throttle = 0;
      state.braking = false;
      state.reversing = false;
      state.offroadDust = lerp(state.offroadDust, 0, dampFactor(6, dt));
      state.steerAngle = lerp(state.steerAngle, 0, dampFactor(8, dt));
      return;
    }

    const prevX = state.truckX;
    const prevZ = state.truckZ;
    const nearest = findNearestSplineSample(state.truckX, state.truckZ);
    const surface = getSurfaceTypeSafe(state.truckX, state.truckZ);
    state.surfaceType = surface;
    const isOffPavement = surface === 'dirt' || surface === 'sand';

    const absMph = Math.abs(state.speedMph);
    const speedNorm = clamp(absMph / MAX_SPEED_MPH, 0, 1);
    const maxSteerRad = lerp(0.50, 0.13, Math.pow(speedNorm, 0.72));

    if (state.mode === 'cruise') {
      state.reversing = false;
      let targetSpeed = CRUISE_TARGET_MPH;

      for (let i = 0; i < gasStops.length; i++) {
        const stop = gasStops[i];
        if (!refueledStopIds.has(stop.id) && Math.abs(nearest.mile - stop.mile) <= 8.5) {
          targetSpeed = Math.min(targetSpeed, 42);
        }
      }

      if (nearest.mile >= 243 && nearest.mile <= 253) {
        targetSpeed = Math.min(targetSpeed, 54);
      }

      const remaining = totalMiles - nearest.mile;
      if (remaining < 10) {
        targetSpeed = clamp(remaining * 6.5, 0, targetSpeed);
      }

      const lookaheadUnits = clamp(12 + Math.max(0, state.speedMps) * 0.62, 12, 34);
      const lookaheadMile = clamp(nearest.mile + lookaheadUnits / unitsPerMile, 0, totalMiles);
      const lookSample = sampleWorldAtMile(lookaheadMile);
      const nearGas = Boolean(state.activeStop && state.activeStop.kind !== 'reserve');
      const targetLane = nearGas ? roadWidth * 0.27 : cruiseLaneOffset;

      const aimX = lookSample.pos.x + lookSample.right.x * targetLane;
      const aimZ = lookSample.pos.z + lookSample.right.z * targetLane;
      const targetHeading = Math.atan2(aimX - state.truckX, aimZ - state.truckZ);
      const headingErr = normalizeAngle(targetHeading - state.truckHeading);

      if (Math.abs(headingErr) > 0.65) {
        targetSpeed = Math.min(targetSpeed, 20);
      } else if (Math.abs(headingErr) > 0.28 || nearest.distToRoad > 14) {
        targetSpeed = Math.min(targetSpeed, 36);
      }

      const speedDiff = targetSpeed - state.speedMph;
      if (speedDiff >= 0) {
        state.speedMph += Math.min(speedDiff, 18 * dt);
        state.throttle = clamp(0.32 + speedDiff * 0.03, 0.25, 0.8);
        state.braking = false;
      } else {
        state.speedMph += Math.max(speedDiff, -28 * dt);
        state.throttle = 0.05;
        state.braking = speedDiff < -6;
      }

      const cruiseSteerTarget = clamp(headingErr * 1.15, -maxSteerRad, maxSteerRad);
      state.steerAngle = lerp(state.steerAngle, cruiseSteerTarget, dampFactor(9.0, dt));

      const speedMps = state.speedMph * MPH_TO_MPS;
      state.speedMps = speedMps;
      if (Math.abs(speedMps) > 0.02) {
        const angularVel = (speedMps / WHEEL_BASE) * Math.tan(state.steerAngle);
        state.truckHeading = normalizeAngle(state.truckHeading + angularVel * dt);
      }
      state.truckX += Math.sin(state.truckHeading) * speedMps * dt;
      state.truckZ += Math.cos(state.truckHeading) * speedMps * dt;

      if (Math.abs(headingErr) < 0.09 && nearest.distToRoad < roadWidth * 0.65 && remaining > 0.4) {
        const laneErr = targetLane - nearest.signedLat;
        const nudge = clamp(laneErr, -1.5, 1.5) * dampFactor(2.4, dt);
        state.truckX += nearest.rx * nudge;
        state.truckZ += nearest.rz * nudge;
      }

      if (remaining <= 0.12 && state.speedMph > 0) {
        state.speedMph = 0;
        state.speedMps = 0;
        if (!state.arrivedAtPhoenix) {
          state.arrivedAtPhoenix = true;
          emitHudUpdate();
        }
      } else if (remaining > 1.5) {
        state.arrivedAtPhoenix = false;
      }
    } else {
      // --- TRUE 2D FREE-ROAM CAR PHYSICS ('drive' mode — NO RAIL SLIDING!) ---
      const accelInput = keys.up || touchKeys.up ? 1 : 0;
      const brakeInput = keys.down || touchKeys.down ? 1 : 0;
      const hardBrake = keys.space ? 1 : 0;
      const steerInput =
        (keys.left || touchKeys.left ? 1 : 0) - (keys.right || touchKeys.right ? 1 : 0);

      const surfaceAccelMult = surface === 'sand' ? 0.78 : surface === 'dirt' ? 0.86 : 1.0;
      const surfaceDragExtra = surface === 'sand' ? 6.2 : surface === 'dirt' ? 3.8 : 0.0;

      if (hardBrake) {
        state.throttle = 0;
        state.braking = Math.abs(state.speedMph) > 0.4;
        if (state.speedMph > 0) {
          state.speedMph = Math.max(0, state.speedMph - 64 * dt);
        } else {
          state.speedMph = Math.min(0, state.speedMph + 48 * dt);
        }
      } else if (brakeInput) {
        state.throttle = 0;
        if (state.speedMph > 0.5) {
          state.braking = true;
          state.speedMph = Math.max(0, state.speedMph - 52 * dt);
        } else {
          state.braking = false;
          state.speedMph = Math.max(
            REVERSE_MAX_MPH,
            state.speedMph - 19 * surfaceAccelMult * dt
          );
        }
      } else if (accelInput) {
        if (state.speedMph < -0.5) {
          state.braking = true;
          state.throttle = 0.2;
          state.speedMph = Math.min(0, state.speedMph + 48 * dt);
        } else {
          state.braking = false;
          state.throttle = 1.0;
          const fwdNorm = clamp(Math.max(0, state.speedMph) / MAX_SPEED_MPH, 0, 1);
          const accelRate = lerp(28.0, 8.2, Math.pow(fwdNorm, 0.82));
          state.speedMph = Math.min(
            MAX_SPEED_MPH,
            state.speedMph + accelRate * surfaceAccelMult * dt
          );
        }
      } else {
        state.throttle = 0;
        state.braking = false;
        const drag =
          (2.8 + 0.00125 * state.speedMph * state.speedMph + surfaceDragExtra) * dt;
        if (Math.abs(state.speedMph) <= drag) {
          state.speedMph = 0;
        } else {
          state.speedMph -= Math.sign(state.speedMph) * drag;
        }
      }

      if (Math.abs(state.speedMph) > 2.0 && Math.abs(state.pitchRad) > 0.015) {
        state.speedMph = clamp(
          state.speedMph - Math.sin(state.pitchRad) * 12.0 * dt,
          REVERSE_MAX_MPH,
          MAX_SPEED_MPH
        );
      }

      state.reversing = state.speedMph < -0.25 || (brakeInput === 1 && state.speedMph <= 0.1);

      if (steerInput !== 0) {
        const targetSteer = steerInput * maxSteerRad;
        state.steerAngle = lerp(state.steerAngle, targetSteer, dampFactor(9.5, dt));
      } else {
        const centerRate = absMph > 1.5 ? 8.5 + speedNorm * 6.0 : 4.5;
        state.steerAngle = lerp(state.steerAngle, 0, dampFactor(centerRate, dt));
        if (Math.abs(state.steerAngle) < 0.0005) state.steerAngle = 0;
      }

      const speedMps = state.speedMph * MPH_TO_MPS;
      state.speedMps = speedMps;
      if (Math.abs(speedMps) > 0.02) {
        const angularVel = (speedMps / WHEEL_BASE) * Math.tan(state.steerAngle);
        state.truckHeading = normalizeAngle(state.truckHeading + angularVel * dt);
      }

      state.truckX += Math.sin(state.truckHeading) * speedMps * dt;
      state.truckZ += Math.cos(state.truckHeading) * speedMps * dt;

      resolveBuildingCollisions(dt);

      const postNear = findNearestSplineSample(state.truckX, state.truckZ);
      enforceWorldSoftBoundary(dt, postNear);
    }

    const updatedNear = findNearestSplineSample(state.truckX, state.truckZ);
    state.mile = clamp(updatedNear.mile, 0, totalMiles);

    const stepUnits = Math.hypot(state.truckX - prevX, state.truckZ - prevZ);
    const milesTraveled = stepUnits / unitsPerMile;
    if (milesTraveled > 0 && !fuelAnim.active) {
      state.fuelGal = Math.max(LOW_FUEL_GUARD_GAL, state.fuelGal - milesTraveled / state.mpg);

      if (state.mode === 'cruise' && state.fuelGal <= LOW_FUEL_GUARD_GAL + 0.02) {
        if (state.activeStop) {
          refuelNow();
        } else {
          state.fuelGal = Math.min(state.tankCap, state.fuelGal + 10.0);
        }
      }
    }

    const speedDustFactor = clamp(Math.abs(state.speedMph) / 36, 0, 1.15);
    const targetDust = isOffPavement ? speedDustFactor * (surface === 'sand' ? 1.0 : 0.72) : 0;
    state.offroadDust = lerp(state.offroadDust, targetDust, dampFactor(7.5, dt));

    evaluatePitStop(false);
  }

  // --- Camera Director Step ---
  function stepCamera(dt, timeSec) {
    if (camTransition.active) {
      camTransition.elapsed += dt;
      const u = clamp(camTransition.elapsed / camTransition.duration, 0, 1);
      const eased = easeInOutCubic(u);

      if (state.activeVenueId === 'truck' || (!state.activeVenueId && state.cameraView === 'orbit')) {
        const live = getTruckOrbitPose();
        camTransition.toTarget.copy(live.target);
        camTransition.toPos.copy(live.camPos);
      }

      camera.up.set(0, 1, 0);
      camera.position.lerpVectors(camTransition.fromPos, camTransition.toPos, eased);
      if (camTransition.arcLift > 0) {
        camera.position.y += Math.sin(u * Math.PI) * camTransition.arcLift;
      }
      tmpCurrentLook.lerpVectors(camTransition.fromTarget, camTransition.toTarget, eased);
      camera.lookAt(tmpCurrentLook);

      const nextFov = lerp(camTransition.fromFov, camTransition.toFov, eased);
      if (Math.abs(nextFov - camera.fov) > 0.02) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }

      if (u >= 1) {
        camTransition.active = false;
        const doneCb = camTransition.onComplete;
        camTransition.onComplete = null;
        if (typeof doneCb === 'function') doneCb();
      }
      return;
    }

    if (state.mode === 'walk' || state.cameraView === 'walk') {
      if (controls && controls.enabled) controls.enabled = false;
      updateWalkCameraImmediate();
      const targetFov = keys.shift && Math.hypot(state.walkVelX, state.walkVelZ) > 4.6 ? 70 : 66;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(6, dt));
        camera.updateProjectionMatrix();
      }
      return;
    }

    if (state.cameraView === 'orbit' || state.cameraView === 'engine' || state.mode === 'overview') {
      camera.up.set(0, 1, 0);
      if (controls) {
        if (
          state.cameraView !== 'engine' &&
          (!state.activeVenueId || state.activeVenueId === 'truck') &&
          state.mode !== 'overview'
        ) {
          tmpDeltaTruckPos.subVectors(tmpTruckPos, tmpPrevTruckPos);
          if (tmpDeltaTruckPos.lengthSq() > 1e-8) {
            camera.position.add(tmpDeltaTruckPos);
            controls.target.add(tmpDeltaTruckPos);
          }
        }
        controls.enabled = true;
        controls.update();
        tmpCurrentLook.copy(controls.target);
      }
      return;
    }

    if (controls && controls.enabled) {
      controls.enabled = false;
    }

    const absMph = Math.abs(state.speedMph);
    const speedRatio = clamp(absMph / MAX_SPEED_MPH, 0, 1);
    const rumble =
      state.offroadDust > 0.02 ? Math.sin(timeSec * 48) * 0.055 * state.offroadDust : 0;

    if (state.cameraView === 'cab') {
      const lookRate = cabLook.animating ? 7.5 : 16.0;
      cabLook.yaw = lerp(cabLook.yaw, cabLook.targetYaw, dampFactor(lookRate, dt));
      cabLook.pitch = lerp(cabLook.pitch, cabLook.targetPitch, dampFactor(lookRate, dt));
      if (
        cabLook.animating &&
        Math.abs(cabLook.yaw - cabLook.targetYaw) < 0.004 &&
        Math.abs(cabLook.pitch - cabLook.targetPitch) < 0.004
      ) {
        cabLook.animating = false;
      }

      const targetBounce =
        (Math.sin(timeSec * 12.5) * 0.004 + Math.sin(timeSec * 21.0) * 0.002) *
        (speedRatio * 0.7 + state.offroadDust * 1.4);
      cabLook.headBounceY = lerp(cabLook.headBounceY, targetBounce, dampFactor(14, dt));

      updateCabCameraImmediate();

      const targetFov = getCabBaseFov() + speedRatio * 4.0;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(5.5, dt));
        camera.updateProjectionMatrix();
      }
      return;
    }

    camera.up.set(0, 1, 0);

    const headingErr = normalizeAngle(state.truckHeading - chaseHeading);
    const followRate = state.reversing
      ? 2.6
      : absMph > 1.5
        ? 4.8 + speedRatio * 3.6
        : 2.2;
    chaseHeading = normalizeAngle(chaseHeading + headingErr * dampFactor(followRate, dt));

    tmpChaseFwd.set(Math.sin(chaseHeading), 0, Math.cos(chaseHeading));
    tmpChaseRight.set(-Math.cos(chaseHeading), 0, Math.sin(chaseHeading));

    if (state.cameraView === 'hood') {
      tmpDesiredCamPos
        .copy(tmpTruckPos)
        .addScaledVector(tmpTruckForward, 0.45)
        .addScaledVector(tmpTruckUp, 1.88 + rumble * 0.5);
      tmpDesiredLook
        .copy(tmpTruckPos)
        .addScaledVector(tmpTruckForward, 38)
        .addScaledVector(tmpTruckUp, 1.32)
        .addScaledVector(tmpTruckLeft, state.steerAngle * 5.2);

      camera.position.copy(tmpDesiredCamPos);
      tmpCurrentLook.copy(tmpDesiredLook);
      camera.lookAt(tmpCurrentLook);

      const targetFov = 60 + speedRatio * 7;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(6, dt));
        camera.updateProjectionMatrix();
      }
    } else if (state.cameraView === 'bird') {
      tmpDesiredCamPos
        .copy(tmpTruckPos)
        .addScaledVector(tmpChaseFwd, -26)
        .addScaledVector(WORLD_UP, 34)
        .addScaledVector(tmpChaseRight, 12);
      tmpDesiredLook
        .copy(tmpTruckPos)
        .addScaledVector(tmpChaseFwd, 15)
        .addScaledVector(WORLD_UP, 1.0);

      if (camera.position.distanceTo(tmpDesiredCamPos) > 180) {
        camera.position
          .copy(tmpDesiredCamPos)
          .addScaledVector(tmpChaseFwd, -18)
          .addScaledVector(WORLD_UP, 14);
        tmpCurrentLook.copy(tmpDesiredLook);
      } else {
        camera.position.lerp(tmpDesiredCamPos, dampFactor(4.4, dt));
        tmpCurrentLook.lerp(tmpDesiredLook, dampFactor(6.8, dt));
      }
      camera.lookAt(tmpCurrentLook);

      const targetFov = 50;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(5, dt));
        camera.updateProjectionMatrix();
      }
    } else {
      const backDist = 10.2 + speedRatio * 1.4 + (state.reversing ? 1.2 : 0);
      const heightOffset = 4.05 + speedRatio * 0.26 + (state.reversing ? 0.6 : 0);
      tmpDesiredCamPos
        .copy(tmpTruckPos)
        .addScaledVector(tmpChaseFwd, -backDist)
        .addScaledVector(WORLD_UP, heightOffset + rumble)
        .addScaledVector(tmpChaseRight, state.steerAngle * 1.9 * speedRatio);

      const camGroundY = getGroundYSafe(tmpDesiredCamPos.x, tmpDesiredCamPos.z, tmpTruckPos.y);
      const minCamY = Math.max(tmpTruckPos.y + 1.6, camGroundY + 1.8);
      if (tmpDesiredCamPos.y < minCamY) tmpDesiredCamPos.y = minCamY;

      tmpDesiredLook
        .copy(tmpTruckPos)
        .addScaledVector(tmpTruckForward, 8.2)
        .addScaledVector(WORLD_UP, 1.5);

      if (camera.position.distanceTo(tmpDesiredCamPos) > 180) {
        camera.position
          .copy(tmpDesiredCamPos)
          .addScaledVector(tmpChaseFwd, -12)
          .addScaledVector(WORLD_UP, 5.5);
        tmpCurrentLook.copy(tmpDesiredLook);
      } else {
        camera.position.lerp(tmpDesiredCamPos, dampFactor(7.2, dt));
        tmpCurrentLook.lerp(tmpDesiredLook, dampFactor(11.0, dt));
      }
      camera.lookAt(tmpCurrentLook);

      const targetFov = 52 + speedRatio * 10;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(5.5, dt));
        camera.updateProjectionMatrix();
      }
    }
  }

  function updateFallbackFog(t) {
    if (!fallbackFog || worldOwnsFog) return;
    if (t < 0.35) {
      tmpSkyFogColor.lerpColors(FOG_COLORS[0], FOG_COLORS[1], t / 0.35);
    } else if (t < 0.72) {
      tmpSkyFogColor.lerpColors(FOG_COLORS[1], FOG_COLORS[2], (t - 0.35) / 0.37);
    } else {
      tmpSkyFogColor.lerpColors(FOG_COLORS[2], FOG_COLORS[3], clamp((t - 0.72) / 0.28, 0, 1));
    }
    fallbackFog.color.copy(tmpSkyFogColor);
  }

  // --- Initial Placement (Clean Frame 1!) ---
  resize();
  {
    const initSample = sampleWorldAtMile(state.mile);
    state.truckX = initSample.pos.x + initSample.right.x * cruiseLaneOffset;
    state.truckZ = initSample.pos.z + initSample.right.z * cruiseLaneOffset;
    state.truckHeading = Math.atan2(initSample.forward.x, initSample.forward.z);
    state.surfaceType = getSurfaceTypeSafe(state.truckX, state.truckZ);
    chaseHeading = state.truckHeading;

    findNearestSplineSample(state.truckX, state.truckZ, true);
    updateTruckGroundingAndTransform(0.016, true);
    tmpPrevTruckPos.copy(tmpTruckPos);
    snapDrivingCameraToTruck();

    if (typeof world?.update === 'function') {
      world.update(0.016, initSample.t, camera.position);
    }
    evaluatePitStop(true);
    emitHudUpdate();
  }

  // --- Main Animation Loop ---
  let rafId = null;
  let lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let elapsedTimeSec = 0;
  let disposed = false;

  function tick(nowMs) {
    if (disposed) return;
    rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(tick) : null;

    const rawDt = (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.001, 0.05);
    elapsedTimeSec += dt;

    tmpPrevTruckPos.copy(tmpTruckPos);

    // 1. Step fuel/pump animation & driving / on-foot walk physics
    stepFuelAnimation(dt);
    stepDrivingPhysics(dt);

    // 2. Ground F-150 cleanly at all 4 wheels via world.getGroundY(x, z) & update transform
    updateTruckGroundingAndTransform(dt, false);

    // 3. Smoothly shift sky time-of-day (automatically twilight at Phoenix campus / venues!)
    const inspectingPhoenixVenue = Boolean(state.activeVenueId && state.activeVenueId !== 'truck');
    const activeX = state.mode === 'walk' ? state.walkX : state.truckX;
    const activeZ = state.mode === 'walk' ? state.walkZ : state.truckZ;
    const inPhoenixCampus = isInsidePhoenixCampus(activeX, activeZ, 12);
    const routeT =
      typeof world?.getTFromMile === 'function'
        ? clamp(world.getTFromMile(state.mile), 0, 1)
        : clamp(state.mile / totalMiles, 0, 1);
    const targetSkyT = inspectingPhoenixVenue ? 0.96 : inPhoenixCampus ? Math.max(routeT, 0.92) : routeT;
    state.effectiveSkyT = lerp(state.effectiveSkyT, targetSkyT, dampFactor(3.2, dt));

    // 4. Update Camera Director FIRST so world SkyDome & shadow frustum track exact live cameraPos
    if ((state.cameraView === 'cab' || state.cameraView === 'engine') && truck?.group) {
      truck.group.updateMatrixWorld(true);
    }
    stepCamera(dt, elapsedTimeSec);

    // 5. Update World, PBR Sky Environment, Headlights, Truck, Cab, Engine Bay, Stations, Venue Interiors & Venues
    if (typeof world?.update === 'function') {
      world.update(dt, state.effectiveSkyT, camera.position);
    }
    updateFallbackFog(state.effectiveSkyT);

    const worldNight =
      typeof world?.isNight === 'boolean' ? world.isNight : state.effectiveSkyT > 0.84;
    const nextNight = inspectingPhoenixVenue || worldNight || state.effectiveSkyT > 0.84;
    if (nextNight !== state.isNight) {
      state.isNight = nextNight;
      syncPbrEnvironmentForNight(state.isNight);
      if (typeof truck?.setHeadlights === 'function') {
        truck.setHeadlights(state.isNight);
      }
    }

    if (typeof truck?.update === 'function') {
      truck.update(dt, {
        speedMph: state.speedMph,
        steerAngle: state.steerAngle,
        braking: state.braking,
        reversing: state.reversing,
        throttle: state.throttle,
        roadPitch: state.roadPitch,
        isNight: state.isNight,
        offroadDust: state.offroadDust,
      });
    }

    if (state.cameraView === 'cab' && typeof cab?.update === 'function') {
      const gear = state.reversing ? 'R' : Math.abs(state.speedMph) < 0.45 ? 'P' : 'D';
      cab.update(dt, {
        speedMph: Math.abs(state.speedMph),
        signedSpeedMph: state.speedMph,
        steerAngle: state.steerAngle,
        fuelGal: state.fuelGal,
        tankCap: state.tankCap,
        fuelPct: clamp(state.fuelGal / Math.max(1, state.tankCap), 0, 1),
        mpg: state.mpg,
        mile: state.mile,
        headingDeg: state.headingDeg,
        compassDir: state.compassDir,
        reversing: state.reversing,
        braking: state.braking,
        throttle: state.throttle,
        mode: state.mode,
        gear,
        isNight: state.isNight,
        activeStop: state.activeStop,
        oilChecked: state.oilChecked,
        checklistDone: state.oilChecked,
        clockTime: formatTripClock(state.mile, totalMiles),
      });
    }

    if (engineBayHideTimer > 0) {
      engineBayHideTimer = Math.max(0, engineBayHideTimer - dt);
      if (engineBayHideTimer === 0 && !state.hoodOpen && engineBay?.group) {
        engineBay.group.visible = false;
      }
    }
    if (engineBay?.group?.visible && typeof engineBay.update === 'function') {
      engineBay.update(dt, {
        speedMph: state.speedMph,
        throttle: state.cameraView === 'engine' ? engineRevThrottle : state.throttle,
        isNight: state.isNight,
        oilChecked: state.oilChecked,
        hoodOpen: state.hoodOpen,
      });
    }

    if (state.mode === 'walk') {
      tmpPlayerWorldPos.set(state.walkX, state.walkY, state.walkZ);
    } else {
      tmpPlayerWorldPos.set(state.truckX, state.truckY, state.truckZ);
    }

    const interiorState = {
      isNight: state.isNight,
      mode: state.mode,
      mile: state.mile,
      fuelGal: state.fuelGal,
      tankCap: state.tankCap,
      lovesAppActive: state.lovesAppActive,
    };

    if (typeof stations?.update === 'function') {
      stations.update(dt, tmpPlayerWorldPos, interiorState);
    }

    if (typeof venueInteriors?.update === 'function') {
      venueInteriors.update(dt, tmpPlayerWorldPos, interiorState);
    }

    if (typeof venues?.update === 'function') {
      venues.update(dt);
    }

    const radioPlaying = Boolean(
      cab?.radio && typeof cab.radio.isPlaying === 'function' && cab.radio.isPlaying()
    );
    audio.update(
      state.speedMph,
      state.throttle,
      state.offroadDust,
      inspectingPhoenixVenue,
      radioPlaying,
      state.cameraView === 'engine',
      state.mode === 'walk'
    );

    // 6. Render frame
    renderer.render(scene, camera);

    // 7. Throttled HUD telemetry update (~15 Hz)
    hudAccum += dt;
    if (hudAccum >= 0.066) {
      emitHudUpdate();
    }
  }

  if (typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(tick);
  }

  function dispose() {
    disposed = true;
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (orientationTimeout) clearTimeout(orientationTimeout);
    if (resizeObserver) resizeObserver.disconnect();
    if (typeof canvas.removeEventListener === 'function') {
      canvas.removeEventListener('pointerdown', handleCanvasPointerDown);
      canvas.removeEventListener('pointermove', handleCanvasPointerMove);
      canvas.removeEventListener('pointerup', handleCanvasPointerUp);
      canvas.removeEventListener('pointercancel', handleCanvasPointerUp);
      canvas.removeEventListener('pointerleave', handleCanvasPointerLeave);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', clearInputs);
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', handleOrientationChange);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (controls && typeof controls.dispose === 'function') {
      controls.dispose();
    }
    if (cab && typeof cab.dispose === 'function') {
      cab.dispose();
    } else if (cab?.radio && typeof cab.radio.dispose === 'function') {
      cab.radio.dispose();
    }
    if (engineBay && typeof engineBay.dispose === 'function') {
      engineBay.dispose();
    }
    if (stations && typeof stations.dispose === 'function') {
      stations.dispose();
    }
    if (venueInteriors && typeof venueInteriors.dispose === 'function') {
      venueInteriors.dispose();
    }
    if (pbrEnvs) {
      pbrEnvs.dispose();
      scene.environment = null;
    }
    audio.dispose();
    renderer.dispose();
  }

  return {
    setMode,
    setCameraView,
    jumpToMile,
    focusVenue,
    driveToVenue,
    walkToVenue,
    walkToStation,
    driveToStation,
    toggleWalkMode,
    triggerWalkInteract,
    triggerInteract,
    toggleHoodInspect,
    inspectEnginePart,
    setFuelConfig,
    refuelNow,
    stopPumping,
    setTouchInput,
    toggleAudio,
    lookAtCabItem,
    setRadioStation,
    nextRadioStation,
    prevRadioStation,
    toggleRadioMute,
    getRadioState,
    setChecklistDone,
    getMiniMapState,
    getState,
    resize,
    dispose,
  };
}

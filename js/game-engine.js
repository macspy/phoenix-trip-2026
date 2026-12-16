/**
 * Desert Run 3D — Driving Game Engine, Cinematic Camera Director,
 * Live Fuel Simulator & Optional Procedural WebAudio Synth.
 *
 * Strictly adheres to the createDesertGame interface contract.
 * Designed for smooth 60 FPS on Mac, iPad, and iPhone (Three.js r170 ESM).
 */

const DEFAULT_TOTAL_MILES = 406.2;
const LA_METRO_REG87_PRICE = 5.255;
const START_FUEL_GAL = 2.5;
const SAFETY_FLOOR_GAL = 4.0;
const LOW_FUEL_GUARD_GAL = 0.5;
const PIT_STOP_RADIUS_MILES = 6.0;
const MAX_SPEED_MPH = 78;
const REVERSE_MAX_MPH = -10;
const CRUISE_TARGET_MPH = 65;
const MPH_TO_MPS = 0.44704;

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
    note: 'Splash 11-12 gal only! Opens 5:30 AM PT.',
  },
  {
    id: 'palmdesert',
    mile: 128.8,
    label: 'Costco #441 Palm Desert',
    price: 4.159,
    kind: 'gas',
    buy36: 9.2,
    buy26: 9.2,
    note: 'Cheapest CA Reg 87 (-30c vs Fontana) + restrooms!',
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

const VALID_MODES = new Set(['cruise', 'drive', 'orbit', 'overview']);
const VALID_VIEWS = new Set(['chase', 'hood', 'orbit', 'bird']);
const CAMERA_CYCLE_ORDER = ['chase', 'hood', 'orbit', 'bird'];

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
  // Departure 6:30 AM PT; ~6.5 hrs wheels-rolling + pit pauses; +1 hr MST after AZ border (Mi 240.6)
  const progress = clamp(mile / Math.max(1, totalMiles), 0, 1);
  const inArizona = mile >= 240.6;
  const elapsedMinutes = Math.round(progress * 435); // ~7h15m total wall duration incl. stops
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
  if (mile < 5) return 'Studio City · US-101 Launch';
  if (mile < 16) return 'Burbank · I-5 / SR-134';
  if (mile < 58) return 'San Gabriel Foothills · I-210 E';
  if (mile < 108) return 'San Gorgonio Pass · Windmills';
  if (mile < 150) return 'Coachella Valley · Palm Desert';
  if (mile < 185) return 'Mecca Hills · I-10 Desert Corridor';
  if (mile < 236) return 'Chuckwalla Valley · Mojave Crossing';
  if (mile < 248) return 'Colorado River · AZ State Line';
  if (mile < 274) return 'Quartzsite · AZ Tax Cliff';
  if (mile < 332) return 'Scenic US-60 · Sonoran Saguaros';
  if (mile < 366) return 'Historic Wickenburg · US-60';
  if (mile < 398) return 'Phoenix Valley Approach';
  return 'Phoenix Venues & Basecamp';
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
 * Procedural WebAudio V8 Rumble + Filtered Pink-Noise Desert Wind Engine.
 * Muted by default and lazy-initialized strictly on user gesture (toggleAudio).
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

      // 5.4L Triton V8 Low-Frequency Synth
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

      // Desert Wind & Tire Whoosh (Looping Stereo Pink Noise)
      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = createPinkNoiseBuffer(ctx, 3);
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

  function update(speedMph, throttle, offroadDust, isPausedOrVenue) {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const absSpeed = Math.abs(speedMph);
    const speedRatio = clamp(absSpeed / MAX_SPEED_MPH, 0, 1);
    const load = clamp(throttle, 0, 1);

    // Subtle V8 rumble lowers cleanly when inspecting a Phoenix venue
    const venueDuck = isPausedOrVenue ? 0.25 : 1.0;

    // 4-speed F-150 automatic gear-band modulation for authentic highway feel
    const gearMod =
      absSpeed < 18
        ? (absSpeed / 18) * 18
        : absSpeed < 42
          ? 8 + ((absSpeed - 18) / 24) * 20
          : 14 + ((absSpeed - 42) / 36) * 26;

    const baseFreq = 31 + gearMod + load * 11;
    oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.08);
    oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
    oscBurble.frequency.setTargetAtTime(baseFreq * 1.496, now, 0.08);
    lfo.frequency.setTargetAtTime(5.5 + speedRatio * 9.5, now, 0.1);

    const cutoff = 115 + speedRatio * 175 + load * 165;
    v8Filter.frequency.setTargetAtTime(cutoff, now, 0.09);

    const engineVol = (0.14 + speedRatio * 0.16 + load * 0.12) * venueDuck;
    v8Gain.gain.setTargetAtTime(engineVol, now, 0.1);

    // Desert wind + gravel shoulder hiss
    const windFreq = 210 + speedRatio * 430 + offroadDust * 140;
    const windVol = (0.025 + Math.pow(speedRatio, 1.5) * 0.18 + offroadDust * 0.09) * (isPausedOrVenue ? 0.65 : 1.0);
    windFilter.frequency.setTargetAtTime(windFreq, now, 0.12);
    windGain.gain.setTargetAtTime(windVol, now, 0.12);
  }

  function playRefuelChime() {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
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
    } catch {
      // Non-critical SFX
    }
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
    playRefuelChime,
    setSuspended,
    dispose,
  };
}

export function createDesertGame({
  canvas,
  THREE,
  OrbitControls,
  world,
  truck,
  venues,
  onHudUpdate,
  onPitStop,
  onVenueFocus,
}) {
  if (!canvas) throw new Error('createDesertGame requires a valid canvas element');
  if (!THREE) throw new Error('createDesertGame requires THREE');

  const isMobile = detectMobileDevice();
  const totalMiles = Number(world?.totalMiles) > 0 ? Number(world.totalMiles) : DEFAULT_TOTAL_MILES;
  const roadWidth = Number(world?.roadWidth) > 0 ? Number(world.roadWidth) : 14;
  const maxLaneOffset = roadWidth * 0.42;
  const cruiseLaneOffset = roadWidth * 0.21;
  const splineLength =
    world?.spline && typeof world.spline.getLength === 'function'
      ? Math.max(400, world.spline.getLength())
      : 4800;
  const unitsPerMile = splineLength / totalMiles;

  const rawStops = Array.isArray(world?.stops) && world.stops.length > 0 ? world.stops : FALLBACK_STOPS;
  const gasStops = rawStops
    .filter((s) => s && (s.kind === 'gas' || s.kind === 'gas_crown') && Number.isFinite(s.mile))
    .sort((a, b) => a.mile - b.mile);

  const venueList = Array.isArray(venues?.venues) ? venues.venues : [];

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

  let hasWorldLights = false;
  let worldDirectionalLight = null;
  const targetShadowSize = isMobile ? 1024 : 2048;

  if (world?.group) {
    scene.add(world.group);
    world.group.traverse((obj) => {
      if (obj.isLight) {
        hasWorldLights = true;
        if (obj.isDirectionalLight) {
          worldDirectionalLight = obj;
          if (obj.castShadow && obj.shadow && obj.shadow.mapSize) {
            // Cap mobile shadow map to 1024 so iPhone stays locked 60 FPS; 2048 on desktop
            const cur = Math.max(obj.shadow.mapSize.width || 0, obj.shadow.mapSize.height || 0);
            if (isMobile && cur > 1024) {
              obj.shadow.mapSize.set(1024, 1024);
            } else if (!isMobile && cur > 0 && cur < 2048) {
              obj.shadow.mapSize.set(targetShadowSize, targetShadowSize);
            }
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

  // Fallback lights ONLY if world.group didn't provide any
  if (!hasWorldLights) {
    const hemi = new THREE.HemisphereLight(0xffeedd, 0x8a5b3c, 0.9);
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.8);
    sun.position.set(120, 160, 80);
    sun.castShadow = true;
    sun.shadow.mapSize.set(targetShadowSize, targetShadowSize);
    scene.add(hemi, sun);
    worldDirectionalLight = sun;
  }

  // Coordinate fog gracefully with world-terrain.js (world.update manages scene.fog automatically)
  const worldOwnsFog = Boolean(world?.fog || world?.managesFog || typeof world?.update === 'function');
  let fallbackFog = null;
  if (world?.fog) {
    scene.fog = world.fog;
  } else if (!worldOwnsFog) {
    fallbackFog = new THREE.FogExp2(0xdcb89b, 0.00052);
    scene.fog = fallbackFog;
  }

  // --- Camera & OrbitControls ---
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.35, 6500);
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
      // Stop gentle auto-orbit the instant the user interacts
      if (controls) controls.autoRotate = false;
    });
  }

  // --- Pre-allocated Reusable Math Temporaries (Zero GC in Animation Loop) ---
  const WORLD_UP = new THREE.Vector3(0, 1, 0);
  const tmpPos = new THREE.Vector3();
  const tmpForward = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpLeft = new THREE.Vector3();
  const tmpTruckPos = new THREE.Vector3();
  const tmpPrevTruckPos = new THREE.Vector3();
  const tmpDeltaTruckPos = new THREE.Vector3();
  const tmpBasisMat = new THREE.Matrix4();
  const tmpBaseQuat = new THREE.Quaternion();
  const tmpYawQuat = new THREE.Quaternion();
  const tmpDesiredCamPos = new THREE.Vector3();
  const tmpDesiredLook = new THREE.Vector3();
  const tmpCurrentLook = new THREE.Vector3();
  const tmpLookDir = new THREE.Vector3();
  const tmpSkyFogColor = new THREE.Color();

  const FOG_COLORS = [
    new THREE.Color(0xe6b599), // 0.00 Rose-gold California dawn
    new THREE.Color(0xbad6e0), // 0.35 Crisp Southwest desert midday
    new THREE.Color(0xd98752), // 0.72 Golden-hour terracotta US-60 sunset
    new THREE.Color(0x1f2238), // 1.00 Desert twilight Phoenix indigo
  ];

  // --- Audio Engine ---
  const audio = createDesertAudioEngine();

  // --- Core Simulation State ---
  const state = {
    mile: 0.0,
    speedMph: 44.0, // Starts rolling smoothly out of Studio City
    fuelGal: START_FUEL_GAL,
    tankCap: 36,
    mpg: 14,
    mode: 'cruise', // 'cruise' | 'drive' | 'orbit' | 'overview'
    cameraView: 'chase', // 'chase' | 'hood' | 'orbit' | 'bird'
    activeStop: null,
    totalSpent: 0,
    savedVsLa: 0,
    activeVenueId: null,
    laneOffset: cruiseLaneOffset,
    lateralVel: 0,
    steerVisual: 0,
    throttle: 0.4,
    braking: false,
    offroadDust: 0,
    roadPitch: 0,
    isNight: false,
    effectiveSkyT: 0,
    arrivedAtPhoenix: false,
  };

  // Smooth fuel pump animation state
  const fuelAnim = {
    active: false,
    elapsed: 0,
    duration: 0.85,
    fromGal: START_FUEL_GAL,
    toGal: START_FUEL_GAL,
  };

  // Track completed gas stops on current pass (cleared if user jumps before them)
  const refueledStopIds = new Set();
  let lastReportedStopKey = null;

  // Input State (Keyboard + Mobile Touch)
  const keys = {
    up: false,
    down: false,
    left: false,
    right: false,
    space: false,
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

  // Route Bounding Box Cache for Bird's-Eye Diorama Overview
  let overviewCache = null;

  // --- World Sampling Helpers ---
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
        // Compute guaranteed right-handed orthonormal frame: right = forward x up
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

  function computeOverviewBounds() {
    if (overviewCache) return overviewCache;
    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const samples = 48;
    for (let i = 0; i <= samples; i++) {
      const m = (i / samples) * totalMiles;
      const s = sampleWorldAtMile(m);
      min.min(s.pos);
      max.max(s.pos);
    }
    if (!Number.isFinite(min.x)) {
      min.set(0, 0, -200);
      max.set(4800, 50, 200);
    }
    const center = min.clone().add(max).multiplyScalar(0.5);
    const span = Math.max(400, min.distanceTo(max));
    // Sweeping elevated diorama angle from south-southwest looking across LA -> AZ -> Phoenix
    const camPos = center
      .clone()
      .add(new THREE.Vector3(-span * 0.22, span * 0.34, span * 0.46));
    overviewCache = { center, span, camPos };
    return overviewCache;
  }

  function applyTruckTransform(sample, yawOffsetRad) {
    tmpTruckPos.copy(sample.pos).addScaledVector(sample.right, state.laneOffset);
    state.roadPitch = Math.asin(clamp(sample.forward.y, -0.5, 0.5));

    if (!truck?.group) return;

    truck.group.position.copy(tmpTruckPos);

    // Truck local +Z = forward, local +Y = up, local +X = left (-right) => det = +1
    tmpLeft.copy(sample.right).negate();
    tmpBasisMat.makeBasis(tmpLeft, sample.up, sample.forward);
    tmpBaseQuat.setFromRotationMatrix(tmpBasisMat);

    if (Math.abs(yawOffsetRad) > 1e-5) {
      tmpYawQuat.setFromAxisAngle(WORLD_UP, yawOffsetRad);
      tmpBaseQuat.multiply(tmpYawQuat);
    }
    truck.group.quaternion.copy(tmpBaseQuat);
  }

  // --- Fuel Optimizer & Pit-Stop Logic ---
  function computeStopRecommendation(stop, currentMile, currentFuel) {
    const spaceInTank = Math.max(0, state.tankCap - currentFuel);
    const price = Number(stop.price) || 3.5;
    let gallons = 0;
    let isFullFill = false;

    if (stop.kind === 'gas_crown' || stop.id === 'quartzsite') {
      isFullFill = true;
      gallons = round1(spaceInTank);
    } else {
      // Find next gas stop downstream to calculate exact optimal CA splash with 4.0 gal safety floor
      const nextGas = gasStops.find((g) => g.mile > stop.mile + 5);
      if (nextGas) {
        const distToNext = Math.max(0, nextGas.mile - Math.max(currentMile, stop.mile));
        const neededTotal = distToNext / state.mpg + SAFETY_FLOOR_GAL + 0.3;
        gallons = round1(clamp(neededTotal - currentFuel, 1.0, spaceInTank));
      } else {
        const fallbackBuy = state.tankCap >= 32 ? stop.buy36 : stop.buy26;
        gallons = round1(clamp(Number(fallbackBuy) || 10, 1.0, spaceInTank));
      }
    }

    if (gallons < 0.8) {
      return null; // Tank is already essentially full
    }

    const cost = round2(gallons * price);
    const savedVsLa = round2(gallons * Math.max(0, LA_METRO_REG87_PRICE - price));
    const actionLabel = isFullFill
      ? `★ FILL FULL ${gallons.toFixed(1)}g @ $${price.toFixed(3)}!`
      : `Splash ${gallons.toFixed(1)}g ($${cost.toFixed(2)})`;

    return {
      id: stop.id,
      mile: stop.mile,
      label: stop.label,
      name: stop.label,
      price,
      kind: stop.kind,
      gallons,
      recommendedGallons: gallons,
      cost,
      savedVsLa,
      isFullFill,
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
      refueled: false,
      actionLabel: `Reserve Fill +${gallons.toFixed(1)}g ($${cost.toFixed(2)})`,
      note: 'Emergency reserve splash — reach the next optimal stop cleanly!',
    };
  }

  function evaluatePitStop(forceEmit = false) {
    let candidate = null;

    // Check proximity to real gas stops (within ±6 miles)
    for (let i = 0; i < gasStops.length; i++) {
      const stop = gasStops[i];
      if (Math.abs(state.mile - stop.mile) <= PIT_STOP_RADIUS_MILES) {
        if (!refueledStopIds.has(stop.id)) {
          candidate = computeStopRecommendation(stop, state.mile, state.fuelGal);
        }
        break;
      }
    }

    // Low-fuel emergency guard (never permanently stranded in drive mode)
    if (!candidate && state.fuelGal <= LOW_FUEL_GUARD_GAL + 0.05 && !fuelAnim.active) {
      candidate = buildReserveStop();
    }

    const nextKey = candidate
      ? `${candidate.id}:${candidate.gallons.toFixed(1)}:${state.tankCap}:${state.mpg}`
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
    // Computes realistic optimal fuel history up to targetMile when jumping via scrubber
    refueledStopIds.clear();
    fuelAnim.active = false;

    const m = clamp(targetMile, 0, totalMiles);
    let gal = START_FUEL_GAL;
    let spent = 0;
    let saved = 0;
    let cursor = 0;

    for (let i = 0; i < gasStops.length; i++) {
      const stop = gasStops[i];
      // Stop right BEFORE refueling if user jumped directly onto this pit stop (±2.5 mi)
      if (m < stop.mile - 2.5) {
        break;
      }

      // Burn fuel up to the station
      const legToStop = Math.max(0, Math.min(m, stop.mile) - cursor);
      gal = Math.max(LOW_FUEL_GUARD_GAL, gal - legToStop / state.mpg);
      cursor = Math.min(m, stop.mile);

      // If user landed right AT the pit stop, keep it un-refueled so they can tap REFUEL!
      if (Math.abs(m - stop.mile) <= 2.5) {
        break;
      }

      // Otherwise user jumped past this stop — apply its optimal fill!
      const rec = computeStopRecommendation(stop, stop.mile, gal);
      if (rec) {
        gal = Math.min(state.tankCap, gal + rec.gallons);
        spent = round2(spent + rec.cost);
        saved = round2(saved + rec.savedVsLa);
        refueledStopIds.add(stop.id);
      }
    }

    // Burn remaining distance from last cursor to targetMile
    if (m > cursor) {
      gal = Math.max(LOW_FUEL_GUARD_GAL, gal - (m - cursor) / state.mpg);
    }

    state.fuelGal = clamp(gal, LOW_FUEL_GUARD_GAL, state.tankCap);
    state.totalSpent = spent;
    state.savedVsLa = saved;
  }

  // --- Camera Transition Helpers ---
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

  function startCameraTransition({ toPos, toTarget, toFov = 54, duration = 1.0, onComplete = null }) {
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
      // Cross-map jump (e.g. LA/Quartzsite <-> Phoenix venues or overview):
      // Stage start pose on an elevated nearby aerial approach so the camera NEVER flies underground or through mesas.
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
      camTransition.fromTarget
        .copy(toTarget)
        .add(new THREE.Vector3(0, extraLift * 0.22, 0));
      camTransition.arcLift = 0;

      // Immediately place camera at the elevated approach point so frame 0 is cleanly above ground
      camera.position.copy(camTransition.fromPos);
      tmpCurrentLook.copy(camTransition.fromTarget);
      camera.lookAt(tmpCurrentLook);
    } else {
      // Local transition (e.g. between neighboring Phoenix venues): smooth elevated arc over rooftops
      camTransition.fromPos.copy(camera.position);
      getCurrentCameraLookTarget(camTransition.fromTarget);
      camTransition.arcLift = travelDist > 25 ? clamp(travelDist * 0.14, 0, 22) : 0;
    }

    if (controls) {
      controls.enabled = false;
      controls.autoRotate = false;
    }
  }

  function resolveVenueCameraPose(venue) {
    const hubOrigin = world?.phoenixHubOrigin
      ? toVector3(THREE, world.phoenixHubOrigin)
      : sampleWorldAtMile(totalMiles).pos.clone();

    const targetVec = toVector3(THREE, venue.target, hubOrigin);
    const rawOffset = toVector3(THREE, venue.camOffset, new THREE.Vector3(26, 18, 28));

    // Support both relative offset (target + camOffset) AND absolute world coordinate camOffset
    const distToTarget = rawOffset.distanceTo(targetVec);
    const rawLen = rawOffset.length();
    const isAbsoluteWorldPos = targetVec.length() > 120 && distToTarget < rawLen * 0.5 && distToTarget < 260;

    const camPos = isAbsoluteWorldPos ? rawOffset : targetVec.clone().add(rawOffset);
    // Guarantee camera never spawns underground
    if (camPos.y < targetVec.y + 2.5) {
      camPos.y = targetVec.y + 12;
    }
    return { target: targetVec, camPos };
  }

  function getTruckOrbitPose() {
    const sample = sampleWorldAtMile(state.mile);
    const truckCenter = sample.pos
      .clone()
      .addScaledVector(sample.right, state.laneOffset)
      .add(new THREE.Vector3(0, 1.15, 0));
    // Heroic 3/4 front-quarter showcase angle
    const camPos = truckCenter
      .clone()
      .addScaledVector(sample.forward, 5.8)
      .addScaledVector(sample.right, 5.2)
      .add(new THREE.Vector3(0, 2.35, 0));
    return { target: truckCenter, camPos };
  }

  function configureOrbitControlsFor(kind, distHint = 35) {
    if (!controls) return;
    if (kind === 'truck') {
      controls.minDistance = 4.4;
      controls.maxDistance = 28;
      controls.maxPolarAngle = Math.PI * 0.47;
      controls.enablePan = false;
      controls.autoRotate = false;
    } else if (kind === 'overview') {
      const ov = computeOverviewBounds();
      controls.minDistance = 55;
      controls.maxDistance = Math.max(1400, ov.span * 1.45);
      controls.maxPolarAngle = Math.PI * 0.46;
      controls.enablePan = true;
      controls.autoRotate = false;
    } else {
      // Architectural Phoenix venue 360 inspection
      controls.minDistance = Math.max(7, Math.min(14, distHint * 0.35));
      controls.maxDistance = Math.max(110, distHint * 3.2);
      controls.maxPolarAngle = Math.PI * 0.475;
      controls.enablePan = true;
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.42;
    }
  }

  // --- Public State Snapshot & HUD Throttling ---
  let hudAccum = 0;

  function buildStateSnapshot() {
    return {
      mile: round1(state.mile),
      speedMph: Math.round(Math.max(0, state.speedMph)),
      fuelGal: round2(state.fuelGal),
      tankCap: state.tankCap,
      mpg: state.mpg,
      mode: state.mode,
      cameraView: state.cameraView,
      activeStop: state.activeStop ? { ...state.activeStop } : null,
      totalSpent: round2(state.totalSpent),
      savedVsLa: round2(state.savedVsLa),
      activeVenueId: state.activeVenueId,
      // Useful bonus telemetry (non-breaking)
      totalMiles,
      fuelPct: clamp(state.fuelGal / Math.max(1, state.tankCap), 0, 1),
      rangeMiles: Math.round(Math.max(0, state.fuelGal * state.mpg)),
      isNight: state.isNight,
      audioEnabled: audio.isEnabled(),
      refueling: fuelAnim.active,
      clockTime: formatTripClock(state.mile, totalMiles),
      biomeLabel: getBiomeLabel(state.mile),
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

    const prevMode = state.mode;
    state.mode = mode;

    if (mode === 'cruise' || mode === 'drive') {
      // Leaving a fixed Phoenix venue or overview returns cleanly to driving camera
      const wasInspectingVenue = state.activeVenueId && state.activeVenueId !== 'truck';
      if (wasInspectingVenue) {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }

      if (state.cameraView === 'orbit' && (wasInspectingVenue || prevMode === 'overview')) {
        state.cameraView = 'chase';
      } else if (prevMode === 'overview') {
        state.cameraView = 'chase';
      }

      if (state.cameraView !== 'orbit') {
        camTransition.active = false;
        if (controls) {
          controls.enabled = false;
          controls.autoRotate = false;
        }
      }

      // If starting cruise at Phoenix finish line, restart softly or resume if earlier on route
      if (mode === 'cruise' && state.mile >= totalMiles - 0.5) {
        jumpToMile(0);
        return;
      }
      if (mode === 'cruise' && state.speedMph < 20) {
        state.speedMph = 32;
      }
    } else if (mode === 'orbit') {
      state.cameraView = 'orbit';
      if (!state.activeVenueId) {
        focusVenue('truck');
        return;
      }
    } else if (mode === 'overview') {
      state.cameraView = 'bird';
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

    state.cameraView = view;

    if (view === 'orbit') {
      if (!state.activeVenueId || state.activeVenueId === 'truck') {
        // Pure camera-cycle truck orbit (keeps moving smoothly without popping venue drawer!)
        const pose = getTruckOrbitPose();
        startCameraTransition({
          toPos: pose.camPos,
          toTarget: pose.target,
          toFov: 48,
          duration: 0.75,
          onComplete: () => {
            if (state.cameraView === 'orbit' && (!state.activeVenueId || state.activeVenueId === 'truck') && controls) {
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
      // Clear any active venue focus (including 'truck') when switching back to chase/hood/bird
      if (state.activeVenueId) {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }
      if (state.mode === 'orbit' || state.mode === 'overview') {
        state.mode = 'cruise';
      }
      camTransition.active = false;
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }
    }

    emitHudUpdate();
  }

  function jumpToMile(mile) {
    const targetMile = clamp(Number(mile) || 0, 0, totalMiles);
    state.mile = targetMile;
    state.arrivedAtPhoenix = targetMile >= totalMiles - 0.25;
    state.laneOffset = cruiseLaneOffset;
    state.lateralVel = 0;
    state.steerVisual = 0;
    state.offroadDust = 0;

    // Exit Phoenix venue orbit if jumping along route
    if (state.activeVenueId && state.activeVenueId !== 'truck') {
      state.activeVenueId = null;
      if (typeof onVenueFocus === 'function') onVenueFocus(null);
    }
    if (state.mode === 'orbit' || state.mode === 'overview') {
      state.mode = 'cruise';
      state.cameraView = 'chase';
      camTransition.active = false;
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }
    }

    // Set sensible highway speed for arrival feel
    if (state.arrivedAtPhoenix) {
      state.speedMph = 0;
    } else if (state.mode === 'cruise') {
      state.speedMph = targetMile < 2 ? 44 : 58;
    }

    simulateFuelStateAtMile(targetMile);

    const sample = sampleWorldAtMile(state.mile);
    applyTruckTransform(sample, 0);
    tmpPrevTruckPos.copy(tmpTruckPos);

    // Sync sky immediately for snappy scrubber response
    state.effectiveSkyT = sample.t;
    state.isNight = state.effectiveSkyT > 0.84;

    // Place camera cleanly behind truck so scrubbing never lags across the map
    if (state.cameraView === 'chase') {
      camera.position
        .copy(tmpTruckPos)
        .addScaledVector(sample.forward, -10.8)
        .addScaledVector(WORLD_UP, 4.2);
      tmpCurrentLook.copy(tmpTruckPos).addScaledVector(sample.forward, 8.5).addScaledVector(WORLD_UP, 1.45);
      camera.lookAt(tmpCurrentLook);
    } else if (state.cameraView === 'bird') {
      camera.position
        .copy(tmpTruckPos)
        .addScaledVector(sample.forward, -28)
        .addScaledVector(WORLD_UP, 34)
        .addScaledVector(sample.right, 14);
      tmpCurrentLook.copy(tmpTruckPos).addScaledVector(sample.forward, 16);
      camera.lookAt(tmpCurrentLook);
    } else if (state.cameraView === 'orbit' && controls) {
      const pose = getTruckOrbitPose();
      camera.position.copy(pose.camPos);
      controls.target.copy(pose.target);
      controls.update();
    }

    evaluatePitStop(true);
    emitHudUpdate();
  }

  function focusVenue(venueId) {
    if (!venueId) {
      state.activeVenueId = null;
      if (typeof onVenueFocus === 'function') onVenueFocus(null);
      setMode('cruise');
      return;
    }

    const found = venueList.find((v) => v && v.id === venueId) || null;
    const isTruck = venueId === 'truck' || Boolean(found?.isTruckFocus);

    if (isTruck) {
      state.activeVenueId = 'truck';
      state.cameraView = 'orbit';
      // Keep cruising or driving if already rolling, else stay in orbit
      if (state.mode === 'overview') state.mode = 'orbit';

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
    state.speedMph = 0; // Pause truck cleanly while inspecting Phoenix venues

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

  function refuelNow() {
    // Use active pit stop if present; otherwise grant reserve top-up if low
    const stop = state.activeStop || (state.fuelGal < state.tankCap - 1 ? buildReserveStop() : null);
    if (!stop || stop.gallons <= 0) return false;

    const addGal = Math.min(stop.gallons, Math.max(0, state.tankCap - state.fuelGal));
    if (addGal <= 0.05) return false;

    const cost = round2(addGal * stop.price);
    const saved = round2(addGal * Math.max(0, LA_METRO_REG87_PRICE - stop.price));

    state.totalSpent = round2(state.totalSpent + cost);
    state.savedVsLa = round2(state.savedVsLa + saved);

    fuelAnim.active = true;
    fuelAnim.elapsed = 0;
    fuelAnim.duration = stop.isFullFill ? 1.0 : 0.75;
    fuelAnim.fromGal = state.fuelGal;
    fuelAnim.toGal = clamp(state.fuelGal + addGal, 0, state.tankCap);

    if (stop.id && stop.id !== 'reserve') {
      refueledStopIds.add(stop.id);
    }

    audio.playRefuelChime();

    // Clear prompt immediately so UI feels snappy while tank gauge rolls up
    state.activeStop = null;
    lastReportedStopKey = null;
    if (typeof onPitStop === 'function') onPitStop(null);
    emitHudUpdate();
    return true;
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

    if (isDown && state.mode === 'cruise') {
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
      Math.floor(canvas.clientWidth || (parent && parent.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 1280))
    );
    const height = Math.max(
      1,
      Math.floor(canvas.clientHeight || (parent && parent.clientHeight) || (typeof window !== 'undefined' ? window.innerHeight : 720))
    );
    renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  // --- Event Listeners (Keyboard, ResizeObserver, Orientation, Visibility) ---
  function clearInputs() {
    keys.up = false;
    keys.down = false;
    keys.left = false;
    keys.right = false;
    keys.space = false;
    touchKeys.up = false;
    touchKeys.down = false;
    touchKeys.left = false;
    touchKeys.right = false;
  }

  function handleKeyDown(e) {
    if (isEditableTarget(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const code = e.code;
    const key = (e.key || '').toLowerCase();

    if (code === 'KeyW' || code === 'ArrowUp') {
      keys.up = true;
      if (state.mode === 'cruise') setMode('drive');
      if (code === 'ArrowUp') e.preventDefault();
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      keys.down = true;
      if (state.mode === 'cruise') setMode('drive');
      if (code === 'ArrowDown') e.preventDefault();
    } else if (code === 'KeyA' || code === 'ArrowLeft') {
      keys.left = true;
      if (state.mode === 'cruise') setMode('drive');
      if (code === 'ArrowLeft') e.preventDefault();
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      keys.right = true;
      if (state.mode === 'cruise') setMode('drive');
      if (code === 'ArrowRight') e.preventDefault();
    } else if (code === 'Space') {
      keys.space = true;
      if (state.mode === 'cruise') setMode('drive');
      e.preventDefault();
    } else if (code === 'KeyC' && !e.repeat) {
      const idx = CAMERA_CYCLE_ORDER.indexOf(state.cameraView);
      const nextView = CAMERA_CYCLE_ORDER[(idx + 1) % CAMERA_CYCLE_ORDER.length];
      setCameraView(nextView);
    } else if (code === 'KeyE' && !e.repeat) {
      refuelNow();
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

  // --- Physics & Simulation Step ---
  function stepFuelAnimation(dt) {
    if (!fuelAnim.active) return;
    fuelAnim.elapsed += dt;
    const u = clamp(fuelAnim.elapsed / fuelAnim.duration, 0, 1);
    state.fuelGal = lerp(fuelAnim.fromGal, fuelAnim.toGal, easeInOutCubic(u));
    if (u >= 1) {
      state.fuelGal = fuelAnim.toGal;
      fuelAnim.active = false;
      evaluatePitStop(true);
      emitHudUpdate();
    }
  }

  function stepDrivingPhysics(dt) {
    const inspectingFixedVenue = Boolean(state.activeVenueId && state.activeVenueId !== 'truck');
    const isDrivingOrCruising =
      (state.mode === 'cruise' || state.mode === 'drive') && !inspectingFixedVenue;

    if (!isDrivingOrCruising) {
      state.throttle = 0;
      state.braking = false;
      state.offroadDust = lerp(state.offroadDust, 0, dampFactor(6, dt));
      state.steerVisual = lerp(state.steerVisual, 0, dampFactor(8, dt));
      return;
    }

    const prevMile = state.mile;

    if (state.mode === 'cruise') {
      // Smooth auto-cruise with smart slowdowns at pit stops, work zones, and Phoenix arrival
      let targetSpeed = CRUISE_TARGET_MPH;

      // Slow down cleanly near un-refueled gas pit stops so user has time to tap REFUEL
      for (let i = 0; i < gasStops.length; i++) {
        const stop = gasStops[i];
        if (!refueledStopIds.has(stop.id) && Math.abs(state.mile - stop.mile) <= 8.5) {
          targetSpeed = Math.min(targetSpeed, 42);
        }
      }

      // Dome Rock 1-lane construction corridor slowdown
      if (state.mile >= 243 && state.mile <= 253) {
        targetSpeed = Math.min(targetSpeed, 54);
      }

      // Smooth deceleration entering Phoenix hub finish
      const remaining = totalMiles - state.mile;
      if (remaining < 10) {
        targetSpeed = clamp(remaining * 6.5, 0, targetSpeed);
      }

      const speedDiff = targetSpeed - state.speedMph;
      if (speedDiff >= 0) {
        state.speedMph += Math.min(speedDiff, 16 * dt);
        state.throttle = clamp(0.32 + speedDiff * 0.03, 0.25, 0.78);
        state.braking = false;
      } else {
        state.speedMph += Math.max(speedDiff, -24 * dt);
        state.throttle = 0.05;
        state.braking = speedDiff < -6;
      }

      // Gently hold right eastbound lane (drifting slightly right near gas canopies)
      const nearGas = state.activeStop && state.activeStop.kind !== 'reserve';
      const targetLane = nearGas ? roadWidth * 0.27 : cruiseLaneOffset;
      const laneErr = targetLane - state.laneOffset;
      state.lateralVel = lerp(state.lateralVel, clamp(laneErr * 2.2, -3.5, 3.5), dampFactor(5, dt));
      state.laneOffset = clamp(state.laneOffset + state.lateralVel * dt, -maxLaneOffset, maxLaneOffset);
      state.steerVisual = lerp(state.steerVisual, clamp(state.lateralVel * 0.045, -0.22, 0.22), dampFactor(8, dt));
    } else {
      // Manual playable 'drive' mode (Keyboard + Mobile Touch)
      const accelInput = keys.up || touchKeys.up ? 1 : 0;
      const brakeInput = keys.down || touchKeys.down ? 1 : 0;
      const hardBrake = keys.space ? 1 : 0;
      const steerInput = (keys.right || touchKeys.right ? 1 : 0) - (keys.left || touchKeys.left ? 1 : 0);

      if (hardBrake) {
        state.throttle = 0;
        state.braking = state.speedMph > 0.5;
        if (state.speedMph > 0) {
          state.speedMph = Math.max(0, state.speedMph - 58 * dt);
        } else {
          state.speedMph = Math.min(0, state.speedMph + 42 * dt);
        }
      } else if (brakeInput) {
        state.throttle = 0;
        if (state.speedMph > 0.4) {
          state.braking = true;
          state.speedMph = Math.max(0, state.speedMph - 44 * dt);
        } else {
          state.braking = false;
          state.speedMph = Math.max(REVERSE_MAX_MPH, state.speedMph - 16 * dt);
        }
      } else if (accelInput) {
        state.braking = false;
        state.throttle = 1.0;
        // Realistic 5.4L V8 torque curve: punchy low end, smooth top-end highway pull
        const speedNorm = clamp(Math.max(0, state.speedMph) / MAX_SPEED_MPH, 0, 1);
        const accelRate = lerp(25, 7.5, Math.pow(speedNorm, 0.85));
        const shoulderPenalty = state.offroadDust > 0.1 ? 0.82 : 1.0;
        state.speedMph = Math.min(MAX_SPEED_MPH, state.speedMph + accelRate * shoulderPenalty * dt);
      } else {
        // Natural rolling resistance + aero drag
        state.throttle = 0;
        state.braking = false;
        const drag = (2.6 + 0.00125 * state.speedMph * state.speedMph + state.offroadDust * 5.0) * dt;
        if (Math.abs(state.speedMph) <= drag) {
          state.speedMph = 0;
        } else {
          state.speedMph -= Math.sign(state.speedMph) * drag;
        }
      }

      // Responsive 2-lane highway steering
      const speedTurnAuthority = clamp(Math.abs(state.speedMph) / 14, 0, 1);
      const maxLatSpeed = lerp(10.2, 8.4, clamp(Math.abs(state.speedMph) / MAX_SPEED_MPH, 0, 1));
      const reverseFlip = state.speedMph < -0.2 ? -1 : 1;
      const desiredLatVel = steerInput * reverseFlip * maxLatSpeed * speedTurnAuthority;

      state.lateralVel = lerp(state.lateralVel, desiredLatVel, dampFactor(8.5, dt));
      const nextLane = state.laneOffset + state.lateralVel * dt;

      if (Math.abs(nextLane) >= maxLaneOffset) {
        state.laneOffset = clamp(nextLane, -maxLaneOffset, maxLaneOffset);
        state.lateralVel *= 0.25;
      } else {
        state.laneOffset = nextLane;
      }

      const maxWheelRad = lerp(0.42, 0.22, clamp(Math.abs(state.speedMph) / MAX_SPEED_MPH, 0, 1));
      state.steerVisual = lerp(state.steerVisual, steerInput * maxWheelRad, dampFactor(11, dt));
    }

    // Advance along 406.2-mile spline at authentic physical ground speed
    const worldSpeedMps = state.speedMph * MPH_TO_MPS;
    const deltaMiles = (worldSpeedMps * dt) / unitsPerMile;
    state.mile = clamp(state.mile + deltaMiles, 0, totalMiles);

    // Stop cleanly at route boundaries
    if (state.mile >= totalMiles) {
      state.mile = totalMiles;
      if (state.speedMph > 0) state.speedMph = 0;
      if (!state.arrivedAtPhoenix) {
        state.arrivedAtPhoenix = true;
        emitHudUpdate();
      }
    } else if (state.mile <= 0 && state.speedMph < 0) {
      state.mile = 0;
      state.speedMph = 0;
    } else {
      state.arrivedAtPhoenix = false;
    }

    // Exact real fuel burn (gallons = miles / mpg)
    const milesTraveled = Math.abs(state.mile - prevMile);
    if (milesTraveled > 0 && !fuelAnim.active) {
      state.fuelGal = Math.max(LOW_FUEL_GUARD_GAL, state.fuelGal - milesTraveled / state.mpg);

      // In unattended auto-cruise mode, auto-top at pit stops or reserve so demo never starves
      if (state.mode === 'cruise' && state.fuelGal <= LOW_FUEL_GUARD_GAL + 0.02) {
        if (state.activeStop) {
          refuelNow();
        } else {
          state.fuelGal = Math.min(state.tankCap, state.fuelGal + 10.0);
        }
      }
    }

    // Shoulder dust & gentle off-pavement feedback when hugging highway edge
    const edgeRatio = clamp((Math.abs(state.laneOffset) - roadWidth * 0.33) / (roadWidth * 0.09), 0, 1);
    const speedDustFactor = clamp(Math.abs(state.speedMph) / 45, 0, 1);
    const targetDust = edgeRatio * speedDustFactor;
    state.offroadDust = lerp(state.offroadDust, targetDust, dampFactor(7, dt));

    evaluatePitStop(false);
  }

  // --- Camera Director Step ---
  function stepCamera(dt, sample, timeSec) {
    // 1. Active smooth eased camera transition (venue fly-to / overview / truck orbit intro)
    if (camTransition.active) {
      camTransition.elapsed += dt;
      const u = clamp(camTransition.elapsed / camTransition.duration, 0, 1);
      const eased = easeInOutCubic(u);

      // If flying to moving truck, continuously track its live position
      if (state.activeVenueId === 'truck' || (!state.activeVenueId && state.cameraView === 'orbit')) {
        const live = getTruckOrbitPose();
        camTransition.toTarget.copy(live.target);
        camTransition.toPos.copy(live.camPos);
      }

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

    // 2. Interactive OrbitControls ('orbit' view OR 'overview' diorama mode)
    if (state.cameraView === 'orbit' || state.mode === 'overview') {
      if (controls) {
        // When orbiting the truck while cruising/driving, move camera & target with truck displacement!
        if ((!state.activeVenueId || state.activeVenueId === 'truck') && state.mode !== 'overview') {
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

    // 3. Driving Cameras ('chase' | 'hood' | 'bird')
    if (controls && controls.enabled) {
      controls.enabled = false;
    }

    const speedRatio = clamp(Math.abs(state.speedMph) / MAX_SPEED_MPH, 0, 1);
    const rumble =
      state.offroadDust > 0.02
        ? Math.sin(timeSec * 48) * 0.055 * state.offroadDust
        : 0;

    if (state.cameraView === 'hood') {
      // Mounted over the sculpted red power-dome hood looking right down the Sonoran highway
      tmpDesiredCamPos
        .copy(tmpTruckPos)
        .addScaledVector(sample.forward, 0.45)
        .addScaledVector(sample.up, 1.88 + rumble * 0.5);
      tmpDesiredLook
        .copy(tmpTruckPos)
        .addScaledVector(sample.forward, 38)
        .addScaledVector(sample.up, 1.32)
        .addScaledVector(sample.right, state.lateralVel * 0.35);

      camera.position.copy(tmpDesiredCamPos);
      tmpCurrentLook.copy(tmpDesiredLook);
      camera.lookAt(tmpCurrentLook);

      const targetFov = 60 + speedRatio * 7;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(6, dt));
        camera.updateProjectionMatrix();
      }
    } else if (state.cameraView === 'bird') {
      // Sweeping helicopter bird's-eye tracking view above the F-150
      tmpDesiredCamPos
        .copy(tmpTruckPos)
        .addScaledVector(sample.forward, -28)
        .addScaledVector(WORLD_UP, 34)
        .addScaledVector(sample.right, 13);
      tmpDesiredLook
        .copy(tmpTruckPos)
        .addScaledVector(sample.forward, 18)
        .addScaledVector(WORLD_UP, 1.0);

      // If returning from a distant Phoenix venue (>180 units away), stage cleanly above & behind truck (never fly underground)
      if (camera.position.distanceTo(tmpDesiredCamPos) > 180) {
        camera.position
          .copy(tmpDesiredCamPos)
          .addScaledVector(sample.forward, -18)
          .addScaledVector(WORLD_UP, 14);
        tmpCurrentLook.copy(tmpDesiredLook);
      } else {
        camera.position.lerp(tmpDesiredCamPos, dampFactor(4.2, dt));
        tmpCurrentLook.lerp(tmpDesiredLook, dampFactor(6.5, dt));
      }
      camera.lookAt(tmpCurrentLook);

      const targetFov = 50;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(5, dt));
        camera.updateProjectionMatrix();
      }
    } else {
      // Default: Spring-damped cinematic Chase Cam with subtle speed FOV widen
      const backDist = 10.6 + speedRatio * 1.1;
      const heightOffset = 4.15 + speedRatio * 0.25;
      tmpDesiredCamPos
        .copy(tmpTruckPos)
        .addScaledVector(sample.forward, -backDist)
        .addScaledVector(WORLD_UP, heightOffset + rumble)
        .addScaledVector(sample.right, -state.lateralVel * 0.14);

      // Keep chase camera cleanly above road surface on crests
      const minCamY = tmpTruckPos.y + 1.5;
      if (tmpDesiredCamPos.y < minCamY) tmpDesiredCamPos.y = minCamY;

      tmpDesiredLook
        .copy(tmpTruckPos)
        .addScaledVector(sample.forward, 8.5)
        .addScaledVector(WORLD_UP, 1.48)
        .addScaledVector(sample.right, state.lateralVel * 0.08);

      // If returning from a distant Phoenix venue (>180 units away), stage cleanly behind & above truck (never fly underground)
      if (camera.position.distanceTo(tmpDesiredCamPos) > 180) {
        camera.position
          .copy(tmpDesiredCamPos)
          .addScaledVector(sample.forward, -12)
          .addScaledVector(WORLD_UP, 5.5);
        tmpCurrentLook.copy(tmpDesiredLook);
      } else {
        camera.position.lerp(tmpDesiredCamPos, dampFactor(6.8, dt));
        tmpCurrentLook.lerp(tmpDesiredLook, dampFactor(10.5, dt));
      }
      camera.lookAt(tmpCurrentLook);

      const targetFov = 52 + speedRatio * 10;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(5.5, dt));
        camera.updateProjectionMatrix();
      }
    }
  }

  // --- Dynamic Fallback Fog Color Interpolation ---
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
    applyTruckTransform(initSample, 0);
    tmpPrevTruckPos.copy(tmpTruckPos);
    camera.position
      .copy(tmpTruckPos)
      .addScaledVector(initSample.forward, -10.8)
      .addScaledVector(WORLD_UP, 4.2);
    tmpCurrentLook.copy(tmpTruckPos).addScaledVector(initSample.forward, 8.5).addScaledVector(WORLD_UP, 1.45);
    camera.lookAt(tmpCurrentLook);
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

    // 1. Step fuel animation & driving physics
    stepFuelAnimation(dt);
    stepDrivingPhysics(dt);

    // 2. Sample highway frame & position F-150
    const sample = sampleWorldAtMile(state.mile);
    const bodyYaw = clamp(-state.lateralVel * 0.022, -0.22, 0.22);
    applyTruckTransform(sample, bodyYaw);

    // 3. Smoothly shift sky time-of-day (automatically twilight when inspecting Phoenix venues!)
    const inspectingPhoenixVenue = Boolean(state.activeVenueId && state.activeVenueId !== 'truck');
    const targetSkyT = inspectingPhoenixVenue ? 0.96 : sample.t;
    state.effectiveSkyT = lerp(state.effectiveSkyT, targetSkyT, dampFactor(3.2, dt));

    // 4. Update Camera Director FIRST so world SkyDome & shadow frustum track exact live cameraPos
    stepCamera(dt, sample, elapsedTimeSec);

    // 5. Update 3D World, then sync headlights/night state, Truck, Venues & Audio
    if (typeof world?.update === 'function') {
      world.update(dt, state.effectiveSkyT, camera.position);
    }
    updateFallbackFog(state.effectiveSkyT);

    const worldNight =
      typeof world?.isNight === 'boolean' ? world.isNight : state.effectiveSkyT > 0.84;
    const nextNight = inspectingPhoenixVenue || worldNight || state.effectiveSkyT > 0.84;
    if (nextNight !== state.isNight) {
      state.isNight = nextNight;
      if (typeof truck?.setHeadlights === 'function') {
        truck.setHeadlights(state.isNight);
      }
    }

    if (typeof truck?.update === 'function') {
      // Negative steerVisual rotates local +Z front wheels toward -X (driver's right)
      truck.update(dt, {
        speedMph: state.speedMph,
        steerAngle: -state.steerVisual,
        braking: state.braking,
        throttle: state.throttle,
        roadPitch: state.roadPitch,
        isNight: state.isNight,
        offroadDust: state.offroadDust,
      });
    }

    if (typeof venues?.update === 'function') {
      venues.update(dt);
    }

    audio.update(state.speedMph, state.throttle, state.offroadDust, inspectingPhoenixVenue);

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
    audio.dispose();
    renderer.dispose();
  }

  return {
    setMode,
    setCameraView,
    jumpToMile,
    focusVenue,
    setFuelConfig,
    refuelNow,
    setTouchInput,
    toggleAudio,
    getState,
    resize,
    dispose,
  };
}

// site/js/spatial-audio.js
// Procedural 3D HRTF Spatial Audio, Acoustic Reverb Zones, Surface Footsteps,
// Layered Geographic Ambient Soundscapes & Tactile Game-Feel Audio.
// 100% WebAudio synthesis — zero external audio asset fetches, headless-safe, zero PII.

const MASTER_VOLUME = 0.68;
const MIN_GAIN = 0.0001;
const PASSBY_GLOBAL_COOLDOWN_SEC = 0.42;
const PASSBY_CAR_COOLDOWN_SEC = 4.0;
const PASSBY_MAX_VOICES = 3;
const FOOTSTEP_MIN_INTERVAL_SEC = 0.24;
const CURB_MIN_INTERVAL_SEC = 0.14;
const CAMERA_MIN_INTERVAL_SEC = 0.06;

const REVERB_PRESETS = {
  outdoor: { dry: 1.0, garage: MIN_GAIN, tile: MIN_GAIN, lounge: 0.018, indoorDuck: 1.0, roomTone: MIN_GAIN, roomFreq: 180 },
  garage: { dry: 0.86, garage: 0.74, tile: MIN_GAIN, lounge: MIN_GAIN, indoorDuck: 0.26, roomTone: 0.016, roomFreq: 118 },
  tile: { dry: 0.92, garage: MIN_GAIN, tile: 0.52, lounge: MIN_GAIN, indoorDuck: 0.24, roomTone: 0.012, roomFreq: 210 },
  lounge: { dry: 0.95, garage: MIN_GAIN, tile: MIN_GAIN, lounge: 0.38, indoorDuck: 0.2, roomTone: 0.01, roomFreq: 155 },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finite(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolveReverbZone(zoneOrInterior) {
  if (zoneOrInterior === null || zoneOrInterior === undefined || zoneOrInterior === false) {
    return 'outdoor';
  }
  const raw = String(zoneOrInterior).trim().toLowerCase();
  if (!raw || raw === 'outdoor' || raw === 'highway' || raw === 'desert' || raw === 'street' || raw === 'exterior' || raw === 'none') {
    return 'outdoor';
  }
  if (raw === 'garage' || raw.includes('garage') || raw.includes('central_station') || raw.includes('parking')) {
    return 'garage';
  }
  if (
    raw === 'tile' ||
    raw === 'cstore' ||
    raw === 'c_store' ||
    raw.includes('cstore') ||
    raw.includes('store') ||
    raw.includes('atrium') ||
    raw.includes('pcc') ||
    raw.includes('loves') ||
    raw.includes('coachella') ||
    raw.includes('quartzsite') ||
    raw.includes('costco') ||
    raw.includes('burbank') ||
    raw.includes('palmdesert') ||
    raw.includes('pilot') ||
    raw.includes('subway') ||
    raw.includes('chesters') ||
    raw.includes('carlsjr') ||
    raw.includes('tacobell') ||
    raw.includes('vestibule')
  ) {
    return 'tile';
  }
  if (
    raw === 'lounge' ||
    raw.includes('lounge') ||
    raw.includes('sonesta') ||
    raw.includes('hie') ||
    raw.includes('hotel') ||
    raw.includes('lobby') ||
    raw.includes('cornish') ||
    raw.includes('valley') ||
    raw.includes('bar') ||
    raw.includes('pub') ||
    raw.includes('rally') ||
    raw.includes('indoor') ||
    raw.includes('cab')
  ) {
    return 'lounge';
  }
  return 'outdoor';
}

function normalizeSurface(surface, activeReverbZone) {
  if (surface === null || surface === undefined || surface === '' || surface === 'auto') {
    if (activeReverbZone === 'tile') return 'tile';
    if (activeReverbZone === 'garage') return 'concrete';
    if (activeReverbZone === 'lounge') return 'wood';
    return 'asphalt';
  }
  const s = String(surface).trim().toLowerCase();
  if (s === 'asphalt' || s === 'road' || s === 'street' || s === 'highway' || s === 'ramp') return 'asphalt';
  if (s === 'concrete' || s === 'lot' || s === 'sidewalk' || s === 'garage' || s === 'pavement' || s === 'pad') return 'concrete';
  if (s === 'tile' || s === 'marble' || s === 'terrazzo' || s === 'linoleum' || s === 'cstore' || s === 'atrium') return 'tile';
  if (s === 'sand' || s === 'dune') return 'sand';
  if (s === 'dirt' || s === 'gravel' || s === 'desert' || s === 'dust' || s === 'shoulder') return 'dirt';
  if (s === 'grass' || s === 'turf' || s === 'lawn') return 'grass';
  if (s === 'wood' || s === 'deck' || s === 'planks' || s === 'pub' || s === 'bar') return 'wood';
  if (s === 'carpet' || s === 'rug' || s === 'fabric' || s === 'hotel') return 'carpet';
  return 'asphalt';
}

function readVec3(src, fallbackX, fallbackY, fallbackZ) {
  if (!src) return { x: fallbackX, y: fallbackY, z: fallbackZ };
  if (Array.isArray(src)) {
    return {
      x: finite(src[0], fallbackX),
      y: finite(src[1], fallbackY),
      z: finite(src[2], fallbackZ),
    };
  }
  return {
    x: finite(src.x, fallbackX),
    y: finite(src.y, fallbackY),
    z: finite(src.z, fallbackZ),
  };
}

function normalizeVec3(v, fx, fy, fz) {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len < 1e-5) return { x: fx, y: fy, z: fz };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function crossVec3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function getAudioContextCtor(options) {
  if (options && typeof options.AudioContext === 'function') {
    return options.AudioContext;
  }
  if (typeof window !== 'undefined') {
    const winCtor = window.AudioContext || window.webkitAudioContext;
    if (typeof winCtor === 'function') return winCtor;
  }
  if (typeof globalThis !== 'undefined') {
    const globalCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof globalCtor === 'function') return globalCtor;
  }
  return null;
}

function createPinkNoiseBuffer(audioCtx, durationSec = 4, seed = 0x51f15e) {
  const sampleRate = clamp(finite(audioCtx.sampleRate, 44100), 8000, 192000);
  const length = Math.max(128, Math.floor(sampleRate * durationSec));
  const buffer = audioCtx.createBuffer(2, length, sampleRate);
  const rand = createMulberry32(seed);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = rand() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      out[i] = Number.isFinite(sample) ? clamp(sample, -1, 1) : 0;
    }
  }
  return buffer;
}

function createWhiteNoiseBuffer(audioCtx, durationSec = 1.5, seed = 0x9e3779b9) {
  const sampleRate = clamp(finite(audioCtx.sampleRate, 44100), 8000, 192000);
  const length = Math.max(128, Math.floor(sampleRate * durationSec));
  const buffer = audioCtx.createBuffer(1, length, sampleRate);
  const rand = createMulberry32(seed);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    out[i] = rand() * 2 - 1;
  }
  return buffer;
}

/**
 * Procedurally synthesize stereo acoustic impulse response buffers for ConvolverNode:
 * - 'garage': Central Station concrete garage (~2.35s, strong concrete early slap reflections + deep resonant decay)
 * - 'tile':   Love's C-store / PCC North Atrium (~1.15s, bright crisp reflective tiled early slaps + upper-mid sheen)
 * - 'lounge': Sonesta / HIE / Cornish Pasty / Valley Bar (~0.72s, warm damped wood/fabric decay)
 */
function createImpulseResponseBuffer(audioCtx, zoneName) {
  const sampleRate = clamp(finite(audioCtx.sampleRate, 44100), 8000, 192000);

  const specs = {
    garage: {
      duration: 2.35,
      decayRate: 2.85,
      earlyTapsL: [
        [0.011, 0.62],
        [0.023, -0.51],
        [0.039, 0.44],
        [0.058, -0.36],
        [0.081, 0.29],
        [0.112, -0.22],
      ],
      earlyTapsR: [
        [0.014, -0.58],
        [0.028, 0.48],
        [0.044, -0.41],
        [0.067, 0.34],
        [0.092, -0.27],
        [0.124, 0.19],
      ],
      lpStart: 4200,
      lpEnd: 950,
      hpFreq: 68,
      brightMix: 0.0,
      tailGain: 0.56,
      seed: 0x6a9a6e01,
    },
    tile: {
      duration: 1.15,
      decayRate: 5.1,
      earlyTapsL: [
        [0.006, 0.64],
        [0.013, -0.52],
        [0.022, 0.43],
        [0.033, -0.33],
        [0.047, 0.24],
      ],
      earlyTapsR: [
        [0.008, -0.61],
        [0.016, 0.49],
        [0.026, -0.39],
        [0.038, 0.29],
        [0.052, -0.21],
      ],
      lpStart: 8600,
      lpEnd: 2900,
      hpFreq: 210,
      brightMix: 0.28,
      tailGain: 0.48,
      seed: 0x711e5002,
    },
    lounge: {
      duration: 0.72,
      decayRate: 7.8,
      earlyTapsL: [
        [0.005, 0.48],
        [0.012, -0.35],
        [0.021, 0.26],
        [0.032, -0.18],
      ],
      earlyTapsR: [
        [0.007, -0.46],
        [0.015, 0.33],
        [0.025, -0.24],
        [0.036, 0.16],
      ],
      lpStart: 2400,
      lpEnd: 680,
      hpFreq: 95,
      brightMix: 0.0,
      tailGain: 0.42,
      seed: 0x10046e03,
    },
  };

  const spec = specs[zoneName] || specs.lounge;
  const length = Math.max(256, Math.floor(sampleRate * spec.duration));
  const buffer = audioCtx.createBuffer(2, length, sampleRate);
  const rand = createMulberry32(spec.seed);

  const hpCoeff = Math.exp((-2 * Math.PI * clamp(spec.hpFreq, 20, sampleRate * 0.2)) / sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    const taps = ch === 0 ? spec.earlyTapsL : spec.earlyTapsR;

    // 1. Diffuse exponentially decaying stereo tail with time-varying air absorption
    let lpState = 0;
    let lpState2 = 0;
    let hpPrevIn = 0;
    let hpPrevOut = 0;
    let prevWhite = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const frac = i / length;

      // Smooth fade-in over first 4ms so early reflections sit cleanly ahead of the diffuse tail
      const onset = Math.min(1, t / 0.008);
      const env = onset * Math.exp(-t * spec.decayRate);

      // Sum 2 independent uniform draws for smoother Gaussian-like room diffusion
      const white = (rand() + rand() - 1.0);
      const highSheen = white - prevWhite;
      prevWhite = white;

      const raw = white + spec.brightMix * highSheen;

      // Time-varying one-pole lowpass damping (higher frequencies decay faster than lows)
      const cutoff = clamp(
        spec.lpStart * Math.pow(spec.lpEnd / spec.lpStart, frac),
        200,
        sampleRate * 0.42
      );
      const lpAlpha = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
      lpState += lpAlpha * (raw - lpState);
      // Second gentle damping pole for warm lounge / deep concrete body
      lpState2 += lpAlpha * (lpState - lpState2);
      const damped = zoneName === 'tile' ? lpState : lpState2;

      // Subtle DC / rumble blocker
      hpPrevOut = hpCoeff * (hpPrevOut + damped - hpPrevIn);
      hpPrevIn = damped;

      out[i] = hpPrevOut * env * spec.tailGain;
    }

    // 2. Inject crisp discrete early wall/ceiling/floor reflections with tiny diffusion smear
    for (let k = 0; k < taps.length; k++) {
      const [tapSec, amp] = taps[k];
      const idx = Math.floor(tapSec * sampleRate);
      if (idx >= 0 && idx < length) {
        out[idx] += amp;
        if (idx + 1 < length) out[idx + 1] += amp * (zoneName === 'tile' ? 0.35 : 0.48);
        if (idx + 2 < length) out[idx + 2] += amp * (zoneName === 'lounge' ? 0.28 : 0.16);
      }
    }

    // 3. Peak + RMS safety normalization so convolver output is consistent and NaN-free
    let peak = 0;
    let sumSq = 0;
    for (let i = 0; i < length; i++) {
      const s = Number.isFinite(out[i]) ? out[i] : 0;
      out[i] = s;
      const a = Math.abs(s);
      if (a > peak) peak = a;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / length);
    const normScale = peak > 0.001 ? Math.min(0.85 / peak, 0.18 / Math.max(rms, 0.015)) : 1;
    for (let i = 0; i < length; i++) {
      // Soft final fade-out over the last 30ms to avoid truncation click
      const fadeSamples = Math.min(Math.floor(sampleRate * 0.03), length);
      const tailFade = i > length - fadeSamples ? (length - i) / fadeSamples : 1;
      const val = out[i] * normScale * tailFade;
      out[i] = Number.isFinite(val) ? clamp(val, -1, 1) : 0;
    }
  }

  return buffer;
}

function createSpatialPanner(audioCtx) {
  if (!audioCtx || typeof audioCtx.createPanner !== 'function') return null;
  const panner = audioCtx.createPanner();
  try {
    panner.panningModel = 'HRTF';
  } catch {
    try {
      panner.panningModel = 'equalpower';
    } catch {}
  }
  try {
    panner.distanceModel = 'inverse';
    panner.refDistance = 3.2;
    panner.maxDistance = 120;
    panner.rolloffFactor = 1.1;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    panner.coneOuterGain = 0;
  } catch {}
  return panner;
}

function setPannerPosition(panner, x, y, z, atTime) {
  if (!panner) return;
  const px = finite(x, 0);
  const py = finite(y, 0);
  const pz = finite(z, 0);
  try {
    if (panner.positionX && typeof panner.positionX.setValueAtTime === 'function') {
      panner.positionX.setValueAtTime(px, atTime);
      panner.positionY.setValueAtTime(py, atTime);
      panner.positionZ.setValueAtTime(pz, atTime);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(px, py, pz);
    }
  } catch {}
}

function rampPannerPosition(panner, x, y, z, endTime) {
  if (!panner) return;
  const px = finite(x, 0);
  const py = finite(y, 0);
  const pz = finite(z, 0);
  try {
    if (panner.positionX && typeof panner.positionX.linearRampToValueAtTime === 'function') {
      panner.positionX.linearRampToValueAtTime(px, endTime);
      panner.positionY.linearRampToValueAtTime(py, endTime);
      panner.positionZ.linearRampToValueAtTime(pz, endTime);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(px, py, pz);
    }
  } catch {}
}

function safeParamTarget(param, value, now, tau) {
  if (!param) return;
  const v = finite(value, MIN_GAIN);
  const t = finite(now, 0);
  const tc = Math.max(0.005, finite(tau, 0.05));
  try {
    if (typeof param.setTargetAtTime === 'function') {
      param.setTargetAtTime(v, t, tc);
    } else if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(v, t);
    } else if ('value' in param) {
      param.value = v;
    }
  } catch {}
}

function safeParamSet(param, value, time) {
  if (!param) return;
  const v = finite(value, 0);
  const t = finite(time, 0);
  try {
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(v, t);
    } else if ('value' in param) {
      param.value = v;
    }
  } catch {}
}

function safeParamExpRamp(param, value, endTime) {
  if (!param) return;
  const v = Math.max(MIN_GAIN, finite(value, MIN_GAIN));
  const t = finite(endTime, 0.01);
  try {
    if (typeof param.exponentialRampToValueAtTime === 'function') {
      param.exponentialRampToValueAtTime(v, t);
    } else if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(v, t);
    } else if ('value' in param) {
      param.value = v;
    }
  } catch {}
}

function safeParamLinRamp(param, value, endTime) {
  if (!param) return;
  const v = finite(value, 0);
  const t = finite(endTime, 0.01);
  try {
    if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(v, t);
    } else if ('value' in param) {
      param.value = v;
    }
  } catch {}
}

export function createSpatialAudio(options = null) {
  let ctx = null;
  let initialized = false;
  let disposed = false;
  let muted = false;
  let currentReverbZone = 'outdoor';

  // Core routing nodes
  let masterGain = null;
  let masterLimiter = null;
  let dryBus = null;
  let reverbSendBus = null;
  let garageConvolver = null;
  let tileConvolver = null;
  let loungeConvolver = null;
  let garageWetGain = null;
  let tileWetGain = null;
  let loungeWetGain = null;
  let ambientBus = null;
  let ambientSpatialPanner = null;

  // Shared synthesized audio buffers
  let pinkNoiseBuf = null;
  let whiteNoiseBuf = null;

  // Persistent ambient generators & modulation nodes
  const persistentSources = [];
  const persistentNodes = [];
  let freewayFilter = null;
  let freewayGain = null;
  let desertLowFilter = null;
  let desertLowGain = null;
  let desertHighFilter = null;
  let desertHighGain = null;
  let cityLowFilter = null;
  let cityLowGain = null;
  let cityAirFilter = null;
  let cityAirGain = null;
  let roomToneFilter = null;
  let roomToneGain = null;

  // Listener pose state (updated every frame so spatial pass-bys & birds stay ear-relative)
  let listenerPos = { x: 0, y: 1.7, z: 0 };
  let listenerForward = { x: 0, y: 0, z: -1 };
  let listenerUp = { x: 0, y: 1, z: 0 };
  let listenerRight = { x: 1, y: 0, z: 0 };

  // Dynamic timers, voice tracking & cooldowns
  let clockSec = 0;
  let activePassByCount = 0;
  let lastPassByTime = -10;
  let lastFootstepTime = -10;
  let lastCurbTime = -10;
  let lastCameraTime = -10;
  let footParity = 0;
  let stridePhase = 0;
  let birdTimer = 1.6;
  let cricketTimer = 1.2;
  let windPhaseA = 0.7;
  let windPhaseB = 2.4;
  let pruneCounter = 0;
  const passingCarState = new Map();

  function getNow() {
    return ctx && Number.isFinite(ctx.currentTime) ? ctx.currentTime : clockSec;
  }

  function isAudioReady() {
    if (disposed || !initialized || !ctx || muted) return false;
    if (ctx.state && ctx.state !== 'running') return false;
    return true;
  }

  function getNyquistCap() {
    const sr = ctx ? finite(ctx.sampleRate, 44100) : 44100;
    return clamp(sr * 0.44, 3000, 18000);
  }

  function applyReverbMix(zone, tau = 0.16) {
    if (!initialized || !ctx || disposed) return;
    const preset = REVERB_PRESETS[zone] || REVERB_PRESETS.outdoor;
    const now = getNow();
    safeParamTarget(dryBus.gain, preset.dry, now, tau);
    safeParamTarget(garageWetGain.gain, preset.garage, now, tau);
    safeParamTarget(tileWetGain.gain, preset.tile, now, tau);
    safeParamTarget(loungeWetGain.gain, preset.lounge, now, tau);
    if (roomToneFilter) {
      safeParamTarget(roomToneFilter.frequency, clamp(preset.roomFreq, 60, getNyquistCap()), now, 0.25);
    }
    if (roomToneGain) {
      safeParamTarget(roomToneGain.gain, preset.roomTone, now, 0.25);
    }
  }

  function initGraph() {
    if (disposed) return false;
    if (initialized && ctx) return true;

    const AudioCtx = getAudioContextCtor(options);
    if (!AudioCtx) return false;

    try {
      ctx = new AudioCtx();

      // Master stage: limiter -> masterGain -> destination (mute cleanly silences everything)
      masterLimiter = ctx.createDynamicsCompressor();
      safeParamSet(masterLimiter.threshold, -10, 0);
      safeParamSet(masterLimiter.knee, 12, 0);
      safeParamSet(masterLimiter.ratio, 6, 0);
      safeParamSet(masterLimiter.attack, 0.004, 0);
      safeParamSet(masterLimiter.release, 0.16, 0);

      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? MIN_GAIN : MASTER_VOLUME;

      masterLimiter.connect(masterGain);
      masterGain.connect(ctx.destination);

      // Dry & Parallel Acoustic Reverb Convolver Bus
      dryBus = ctx.createGain();
      dryBus.gain.value = 1.0;
      dryBus.connect(masterLimiter);

      reverbSendBus = ctx.createGain();
      reverbSendBus.gain.value = 1.0;

      garageConvolver = ctx.createConvolver();
      garageConvolver.buffer = createImpulseResponseBuffer(ctx, 'garage');
      garageWetGain = ctx.createGain();
      garageWetGain.gain.value = MIN_GAIN;
      reverbSendBus.connect(garageConvolver);
      garageConvolver.connect(garageWetGain);
      garageWetGain.connect(masterLimiter);

      tileConvolver = ctx.createConvolver();
      tileConvolver.buffer = createImpulseResponseBuffer(ctx, 'tile');
      tileWetGain = ctx.createGain();
      tileWetGain.gain.value = MIN_GAIN;
      reverbSendBus.connect(tileConvolver);
      tileConvolver.connect(tileWetGain);
      tileWetGain.connect(masterLimiter);

      loungeConvolver = ctx.createConvolver();
      loungeConvolver.buffer = createImpulseResponseBuffer(ctx, 'lounge');
      loungeWetGain = ctx.createGain();
      loungeWetGain.gain.value = 0.018;
      reverbSendBus.connect(loungeConvolver);
      loungeConvolver.connect(loungeWetGain);
      loungeWetGain.connect(masterLimiter);

      // Shared procedural noise buffers
      pinkNoiseBuf = createPinkNoiseBuffer(ctx, 4.0, 0x51f15e);
      whiteNoiseBuf = createWhiteNoiseBuffer(ctx, 1.5, 0x9e3779b9);

      // Ambient Soundscape Bus + persistent HRTF panner for spatialized birds/crickets
      ambientBus = ctx.createGain();
      ambientBus.gain.value = 1.0;
      ambientBus.connect(masterLimiter);

      ambientSpatialPanner = createSpatialPanner(ctx);
      if (ambientSpatialPanner) {
        setPannerPosition(ambientSpatialPanner, 0, 3.5, -8, 0);
        ambientSpatialPanner.connect(ambientBus);
      }

      // Layer A: Studio City distant LA freeway murmur
      const freewaySrc = ctx.createBufferSource();
      freewaySrc.buffer = pinkNoiseBuf;
      freewaySrc.loop = true;
      freewayFilter = ctx.createBiquadFilter();
      freewayFilter.type = 'bandpass';
      freewayFilter.frequency.value = 235;
      freewayFilter.Q.value = 0.65;
      const freewayLP = ctx.createBiquadFilter();
      freewayLP.type = 'lowpass';
      freewayLP.frequency.value = 640;
      freewayGain = ctx.createGain();
      freewayGain.gain.value = MIN_GAIN;
      freewaySrc.connect(freewayFilter);
      freewayFilter.connect(freewayLP);
      freewayLP.connect(freewayGain);
      freewayGain.connect(ambientBus);
      freewaySrc.start(0);

      // Layer B: Open Desert dual-bandpass modulated wind gusts
      const desertSrc = ctx.createBufferSource();
      desertSrc.buffer = pinkNoiseBuf;
      desertSrc.loop = true;

      desertLowFilter = ctx.createBiquadFilter();
      desertLowFilter.type = 'bandpass';
      desertLowFilter.frequency.value = 310;
      desertLowFilter.Q.value = 1.55;
      desertLowGain = ctx.createGain();
      desertLowGain.gain.value = MIN_GAIN;
      desertSrc.connect(desertLowFilter);
      desertLowFilter.connect(desertLowGain);
      desertLowGain.connect(ambientBus);

      desertHighFilter = ctx.createBiquadFilter();
      desertHighFilter.type = 'bandpass';
      desertHighFilter.frequency.value = 1220;
      desertHighFilter.Q.value = 1.1;
      desertHighGain = ctx.createGain();
      desertHighGain.gain.value = MIN_GAIN;
      desertSrc.connect(desertHighFilter);
      desertHighFilter.connect(desertHighGain);
      desertHighGain.connect(ambientBus);
      desertSrc.start(0, 0.7);

      // Layer C: Phoenix Downtown evening urban ambience + indoor room-tone murmur
      const citySrc = ctx.createBufferSource();
      citySrc.buffer = pinkNoiseBuf;
      citySrc.loop = true;

      cityLowFilter = ctx.createBiquadFilter();
      cityLowFilter.type = 'bandpass';
      cityLowFilter.frequency.value = 155;
      cityLowFilter.Q.value = 0.85;
      cityLowGain = ctx.createGain();
      cityLowGain.gain.value = MIN_GAIN;
      citySrc.connect(cityLowFilter);
      cityLowFilter.connect(cityLowGain);
      cityLowGain.connect(ambientBus);

      cityAirFilter = ctx.createBiquadFilter();
      cityAirFilter.type = 'bandpass';
      cityAirFilter.frequency.value = 490;
      cityAirFilter.Q.value = 0.72;
      cityAirGain = ctx.createGain();
      cityAirGain.gain.value = MIN_GAIN;
      citySrc.connect(cityAirFilter);
      cityAirFilter.connect(cityAirGain);
      cityAirGain.connect(ambientBus);

      roomToneFilter = ctx.createBiquadFilter();
      roomToneFilter.type = 'bandpass';
      roomToneFilter.frequency.value = 180;
      roomToneFilter.Q.value = 1.4;
      roomToneGain = ctx.createGain();
      roomToneGain.gain.value = MIN_GAIN;
      citySrc.connect(roomToneFilter);
      roomToneFilter.connect(roomToneGain);
      roomToneGain.connect(ambientBus);
      citySrc.start(0, 1.4);

      persistentSources.push(freewaySrc, desertSrc, citySrc);
      persistentNodes.push(
        masterLimiter,
        masterGain,
        dryBus,
        reverbSendBus,
        garageConvolver,
        garageWetGain,
        tileConvolver,
        tileWetGain,
        loungeConvolver,
        loungeWetGain,
        ambientBus,
        ambientSpatialPanner,
        freewayFilter,
        freewayLP,
        freewayGain,
        desertLowFilter,
        desertLowGain,
        desertHighFilter,
        desertHighGain,
        cityLowFilter,
        cityLowGain,
        cityAirFilter,
        cityAirGain,
        roomToneFilter,
        roomToneGain
      );

      initialized = true;
      applyReverbMix(currentReverbZone, 0.05);
      return true;
    } catch {
      ctx = null;
      initialized = false;
      return false;
    }
  }

  function unlock() {
    if (disposed) return false;
    if (!initGraph() || !ctx) return false;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      const now = getNow();
      if (masterGain && masterGain.gain) {
        if (typeof masterGain.gain.cancelScheduledValues === 'function') {
          masterGain.gain.cancelScheduledValues(now);
        }
        safeParamTarget(masterGain.gain, muted ? MIN_GAIN : MASTER_VOLUME, now, 0.06);
      }
      return true;
    } catch {
      return false;
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (disposed || !initialized || !ctx || !masterGain) return muted;
    try {
      if (!muted && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      const now = getNow();
      if (typeof masterGain.gain.cancelScheduledValues === 'function') {
        masterGain.gain.cancelScheduledValues(now);
      }
      safeParamTarget(masterGain.gain, muted ? MIN_GAIN : MASTER_VOLUME, now, muted ? 0.035 : 0.065);
    } catch {}
    return muted;
  }

  function isMuted() {
    return muted;
  }

  function setReverbZone(zone) {
    const resolved = resolveReverbZone(zone);
    if (resolved === currentReverbZone && initialized) return currentReverbZone;
    currentReverbZone = resolved;
    applyReverbMix(currentReverbZone, 0.16);
    return currentReverbZone;
  }

  function updateAudioListener(state, now) {
    if (!state || typeof state !== 'object') return;

    const rawPos = state.listenerPos || state.cameraPos || state.playerPos || state.position;
    if (rawPos) {
      listenerPos = readVec3(rawPos, listenerPos.x, listenerPos.y, listenerPos.z);
    }

    const rawFwd = state.listenerForward || state.cameraForward || state.forward;
    if (rawFwd) {
      listenerForward = normalizeVec3(readVec3(rawFwd, 0, 0, -1), 0, 0, -1);
    } else if (
      typeof state.listenerYaw === 'number' ||
      typeof state.cameraYaw === 'number' ||
      typeof state.yaw === 'number' ||
      typeof state.heading === 'number'
    ) {
      const yaw = finite(
        state.listenerYaw ?? state.cameraYaw ?? state.yaw ?? state.heading,
        0
      );
      listenerForward = normalizeVec3({ x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, 0, 0, -1);
    }

    const rawUp = state.listenerUp || state.cameraUp || state.up;
    if (rawUp) {
      listenerUp = normalizeVec3(readVec3(rawUp, 0, 1, 0), 0, 1, 0);
    }

    listenerRight = normalizeVec3(crossVec3(listenerForward, listenerUp), 1, 0, 0);

    if (!ctx || !ctx.listener) return;
    const listener = ctx.listener;
    try {
      if (listener.positionX && typeof listener.positionX.setTargetAtTime === 'function') {
        safeParamTarget(listener.positionX, listenerPos.x, now, 0.02);
        safeParamTarget(listener.positionY, listenerPos.y, now, 0.02);
        safeParamTarget(listener.positionZ, listenerPos.z, now, 0.02);
      } else if (typeof listener.setPosition === 'function') {
        listener.setPosition(listenerPos.x, listenerPos.y, listenerPos.z);
      }

      if (listener.forwardX && typeof listener.forwardX.setTargetAtTime === 'function') {
        safeParamTarget(listener.forwardX, listenerForward.x, now, 0.02);
        safeParamTarget(listener.forwardY, listenerForward.y, now, 0.02);
        safeParamTarget(listener.forwardZ, listenerForward.z, now, 0.02);
        safeParamTarget(listener.upX, listenerUp.x, now, 0.02);
        safeParamTarget(listener.upY, listenerUp.y, now, 0.02);
        safeParamTarget(listener.upZ, listenerUp.z, now, 0.02);
      } else if (typeof listener.setOrientation === 'function') {
        listener.setOrientation(
          listenerForward.x,
          listenerForward.y,
          listenerForward.z,
          listenerUp.x,
          listenerUp.y,
          listenerUp.z
        );
      }
    } catch {}
  }

  function routeOneShot(node, dryLevel = 1.0, wetLevel = 1.0) {
    if (!node || !dryBus || !reverbSendBus) return [];
    const created = [];
    if (dryLevel > 0.001) {
      if (Math.abs(dryLevel - 1.0) < 0.01) {
        node.connect(dryBus);
      } else {
        const dg = ctx.createGain();
        dg.gain.value = clamp(dryLevel, MIN_GAIN, 2.0);
        node.connect(dg);
        dg.connect(dryBus);
        created.push(dg);
      }
    }
    if (wetLevel > 0.001) {
      if (Math.abs(wetLevel - 1.0) < 0.01) {
        node.connect(reverbSendBus);
      } else {
        const wg = ctx.createGain();
        wg.gain.value = clamp(wetLevel, MIN_GAIN, 2.0);
        node.connect(wg);
        wg.connect(reverbSendBus);
        created.push(wg);
      }
    }
    return created;
  }

  function playStudioCityBird(weight) {
    if (!isAudioReady() || weight < 0.12) return;
    try {
      const now = getNow();
      const nyq = getNyquistCap();
      const dest = ambientSpatialPanner || ambientBus;
      if (ambientSpatialPanner) {
        const side = (Math.random() * 2 - 1) * 14;
        const depth = (Math.random() * 2 - 1) * 14;
        const elev = 4.5 + Math.random() * 6.5;
        setPannerPosition(
          ambientSpatialPanner,
          listenerPos.x + listenerRight.x * side + listenerForward.x * depth,
          listenerPos.y + elev,
          listenerPos.z + listenerRight.z * side + listenerForward.z * depth,
          now
        );
      }

      const motif = Math.floor(Math.random() * 3);
      const notes = motif === 0 ? 2 : motif === 1 ? 3 : 2;
      const baseFreq = 2650 + Math.random() * 1450;

      for (let i = 0; i < notes; i++) {
        const start = now + i * (0.095 + Math.random() * 0.045);
        const dur = 0.065 + Math.random() * 0.055;
        const carrier = ctx.createOscillator();
        const mod = ctx.createOscillator();
        const modGain = ctx.createGain();
        const env = ctx.createGain();

        carrier.type = 'sine';
        mod.type = 'sine';

        const fStart = clamp(baseFreq * (motif === 1 ? 1.12 - i * 0.09 : 0.96 + i * 0.12), 1400, nyq);
        const fEnd = clamp(fStart * (motif === 2 ? 1.24 : 0.82), 1200, nyq);

        safeParamSet(carrier.frequency, fStart, start);
        safeParamExpRamp(carrier.frequency, fEnd, start + dur);

        safeParamSet(mod.frequency, 28 + Math.random() * 26, start);
        safeParamSet(modGain.gain, 90 + Math.random() * 110, start);

        const peakGain = clamp(0.018 * weight * (0.75 + Math.random() * 0.45), MIN_GAIN, 0.032);
        safeParamSet(env.gain, MIN_GAIN, start);
        safeParamLinRamp(env.gain, peakGain, start + dur * 0.22);
        safeParamExpRamp(env.gain, MIN_GAIN, start + dur);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(env);
        env.connect(dest);

        carrier.start(start);
        mod.start(start);
        carrier.stop(start + dur + 0.02);
        mod.stop(start + dur + 0.02);
      }
    } catch {}
  }

  function playDesertCricket(weight) {
    if (!isAudioReady() || weight < 0.1) return;
    try {
      const now = getNow();
      const nyq = getNyquistCap();
      const dest = ambientSpatialPanner || ambientBus;
      if (ambientSpatialPanner) {
        const side = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 11);
        const depth = (Math.random() * 2 - 1) * 12;
        setPannerPosition(
          ambientSpatialPanner,
          listenerPos.x + listenerRight.x * side + listenerForward.x * depth,
          listenerPos.y - 0.6,
          listenerPos.z + listenerRight.z * side + listenerForward.z * depth,
          now
        );
      }

      const pulses = 3 + Math.floor(Math.random() * 3);
      const freq = clamp(4150 + Math.random() * 420, 2600, nyq);
      const pulseStep = 0.024;
      const peakGain = clamp(0.015 * weight * (0.7 + Math.random() * 0.45), MIN_GAIN, 0.024);

      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      safeParamSet(osc.frequency, freq, now);
      safeParamSet(env.gain, MIN_GAIN, now);

      for (let i = 0; i < pulses; i++) {
        const t0 = now + i * pulseStep;
        safeParamLinRamp(env.gain, peakGain, t0 + 0.005);
        safeParamExpRamp(env.gain, MIN_GAIN, t0 + pulseStep - 0.004);
      }

      const end = now + pulses * pulseStep + 0.02;
      osc.connect(env);
      env.connect(dest);
      osc.start(now);
      osc.stop(end);
    } catch {}
  }

  function disconnectAll(nodes) {
    if (!nodes) return;
    for (let i = 0; i < nodes.length; i++) {
      if (!nodes[i]) continue;
      try {
        nodes[i].disconnect();
      } catch {}
    }
  }

  function playPassBy(relSpeed = 28, pan = -0.6, isSemi = false) {
    if (!isAudioReady()) return false;
    const now = getNow();
    if (now - lastPassByTime < PASSBY_GLOBAL_COOLDOWN_SEC) return false;
    if (activePassByCount >= PASSBY_MAX_VOICES) return false;

    let rawSpeed = relSpeed;
    let rawPan = pan;
    let rawSemi = isSemi;
    if (relSpeed && typeof relSpeed === 'object') {
      rawSpeed = relSpeed.relSpeed ?? relSpeed.speedMps ?? 28;
      rawPan = relSpeed.pan ?? -0.6;
      rawSemi = Boolean(relSpeed.isSemi || relSpeed.type === 'semi' || relSpeed.type === 'truck_semi');
    }

    const speed = clamp(Math.abs(finite(rawSpeed, 28)), 6, 85);
    let panSigned = clamp(finite(rawPan, -0.6), -1, 1);
    if (Math.abs(panSigned) < 0.14) {
      panSigned = panSigned < 0 ? -0.22 : 0.22;
    }
    const semi = Boolean(rawSemi);

    lastPassByTime = now;
    activePassByCount += 1;

    try {
      const nyq = getNyquistCap();
      const cSound = 343;
      // Slightly heightened acoustic Doppler velocity for unmistakably vivid highway pass-bys
      const vEff = clamp(speed * 1.28, 8, 92);
      const dopplerHi = clamp(cSound / Math.max(120, cSound - vEff), 1.04, 1.52);
      const dopplerLo = clamp(cSound / (cSound + vEff), 0.62, 0.96);

      const dur = clamp(
        semi ? 1.58 - speed * 0.009 : 1.12 - speed * 0.0075,
        semi ? 0.88 : 0.56,
        semi ? 1.78 : 1.32
      );
      const tPeak = now + dur * 0.44;
      const tEnd = now + dur;

      // 3D HRTF spatializer sweeping from front-side -> close ear -> rear-side
      const panner = createSpatialPanner(ctx);
      const busOut = ctx.createGain();
      const intensity = clamp(0.45 + (speed / 55) * 0.55, 0.4, 1.0);
      const masterLevel = (semi ? 0.44 : 0.3) * intensity;

      const lateralDist = (semi ? 3.8 : 3.2) + (1 - Math.abs(panSigned)) * 3.8;
      const side = Math.sign(panSigned) * lateralDist;
      const approachDist = clamp(speed * dur * 0.48, 12, 36);
      const departDist = clamp(speed * dur * 0.54, 14, 42);

      let sendNodes = [];
      if (panner) {
        const startX = listenerPos.x + listenerRight.x * side + listenerForward.x * approachDist;
        const startY = listenerPos.y + 0.35;
        const startZ = listenerPos.z + listenerRight.z * side + listenerForward.z * approachDist;

        const peakX = listenerPos.x + listenerRight.x * (side * 0.72);
        const peakY = listenerPos.y + 0.25;
        const peakZ = listenerPos.z + listenerRight.z * (side * 0.72);

        const endX = listenerPos.x + listenerRight.x * (side * 1.12) - listenerForward.x * departDist;
        const endY = listenerPos.y + 0.15;
        const endZ = listenerPos.z + listenerRight.z * (side * 1.12) - listenerForward.z * departDist;

        setPannerPosition(panner, startX, startY, startZ, now);
        rampPannerPosition(panner, peakX, peakY, peakZ, tPeak);
        rampPannerPosition(panner, endX, endY, endZ, tEnd);

        busOut.connect(panner);
        sendNodes = routeOneShot(panner, 1.0, 0.35);
      } else {
        sendNodes = routeOneShot(busOut, 1.0, 0.35);
      }

      // Layer 1: Aerodynamic filtered tire/wind whoosh sweeping smoothly down in pitch
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = pinkNoiseBuf;
      noiseSrc.loop = true;

      const whooshBand = ctx.createBiquadFilter();
      whooshBand.type = 'bandpass';
      whooshBand.Q.value = semi ? 1.35 : 1.65;
      const fBodyMid = semi ? 340 : 540;
      safeParamSet(whooshBand.frequency, clamp(fBodyMid * dopplerHi * 1.45, 90, nyq), now);
      safeParamExpRamp(whooshBand.frequency, clamp(fBodyMid, 80, nyq), tPeak);
      safeParamExpRamp(whooshBand.frequency, clamp(fBodyMid * dopplerLo * 0.62, 65, nyq), tEnd);

      const whooshAir = ctx.createBiquadFilter();
      whooshAir.type = 'bandpass';
      whooshAir.Q.value = 0.85;
      const fAirMid = semi ? 1180 : 1780;
      safeParamSet(whooshAir.frequency, clamp(fAirMid * dopplerHi, 300, nyq), now);
      safeParamExpRamp(whooshAir.frequency, clamp(fAirMid * dopplerLo * 0.72, 220, nyq), tEnd);

      const whooshEnv = ctx.createGain();
      safeParamSet(whooshEnv.gain, MIN_GAIN, now);
      safeParamExpRamp(whooshEnv.gain, Math.max(MIN_GAIN, masterLevel), tPeak);
      safeParamExpRamp(whooshEnv.gain, MIN_GAIN, tEnd);

      const airGain = ctx.createGain();
      airGain.gain.value = semi ? 0.34 : 0.44;

      noiseSrc.connect(whooshBand);
      noiseSrc.connect(whooshAir);
      whooshBand.connect(whooshEnv);
      whooshAir.connect(airGain);
      airGain.connect(whooshEnv);
      whooshEnv.connect(busOut);

      noiseSrc.start(now, Math.random() * 2.5);
      noiseSrc.stop(tEnd + 0.05);

      // Layer 2: Resonant engine + tire tone undergoing true Doppler pitch drop
      const engOsc = ctx.createOscillator();
      const engSub = ctx.createOscillator();
      engOsc.type = 'sawtooth';
      engSub.type = 'triangle';

      const baseTone = semi ? 66 : 114 + Math.random() * 26;
      safeParamSet(engOsc.frequency, clamp(baseTone * dopplerHi, 30, nyq), now);
      safeParamExpRamp(engOsc.frequency, clamp(baseTone * 0.98, 28, nyq), tPeak);
      safeParamExpRamp(engOsc.frequency, clamp(baseTone * dopplerLo, 24, nyq), tEnd);

      safeParamSet(engSub.frequency, clamp(baseTone * 0.5 * dopplerHi, 20, nyq), now);
      safeParamExpRamp(engSub.frequency, clamp(baseTone * 0.5 * dopplerLo, 18, nyq), tEnd);

      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.Q.value = semi ? 2.1 : 1.5;
      safeParamSet(engFilter.frequency, clamp((semi ? 320 : 520) * dopplerHi, 90, nyq), now);
      safeParamExpRamp(engFilter.frequency, clamp((semi ? 150 : 230) * dopplerLo, 70, nyq), tEnd);

      const engEnv = ctx.createGain();
      safeParamSet(engEnv.gain, MIN_GAIN, now);
      safeParamExpRamp(engEnv.gain, Math.max(MIN_GAIN, masterLevel * (semi ? 0.52 : 0.34)), tPeak);
      safeParamExpRamp(engEnv.gain, MIN_GAIN, tEnd);

      engOsc.connect(engFilter);
      engSub.connect(engFilter);
      engFilter.connect(engEnv);
      engEnv.connect(busOut);

      engOsc.start(now);
      engSub.start(now);
      engOsc.stop(tEnd + 0.05);
      engSub.stop(tEnd + 0.05);

      // Layer 3 (18-Wheeler Semi Only): Heavy aerodynamic bow-wave sub-bass air-blast thump
      if (semi) {
        const blastTime = Math.max(now + 0.02, tPeak - 0.035);
        const blastDur = 0.34;

        const subOsc = ctx.createOscillator();
        subOsc.type = 'sine';
        safeParamSet(subOsc.frequency, 74, blastTime);
        safeParamExpRamp(subOsc.frequency, 26, blastTime + blastDur);

        const subEnv = ctx.createGain();
        safeParamSet(subEnv.gain, MIN_GAIN, blastTime);
        safeParamLinRamp(subEnv.gain, clamp(0.46 * intensity, 0.14, 0.52), blastTime + 0.028);
        safeParamExpRamp(subEnv.gain, MIN_GAIN, blastTime + blastDur);

        subOsc.connect(subEnv);
        subEnv.connect(busOut);
        subOsc.start(blastTime);
        subOsc.stop(blastTime + blastDur + 0.03);

        // Low air-pressure gust punch
        const gustSrc = ctx.createBufferSource();
        gustSrc.buffer = pinkNoiseBuf;
        const gustLP = ctx.createBiquadFilter();
        gustLP.type = 'lowpass';
        gustLP.frequency.value = 135;
        gustLP.Q.value = 1.4;
        const gustEnv = ctx.createGain();
        safeParamSet(gustEnv.gain, MIN_GAIN, blastTime);
        safeParamLinRamp(gustEnv.gain, clamp(0.42 * intensity, 0.12, 0.48), blastTime + 0.025);
        safeParamExpRamp(gustEnv.gain, MIN_GAIN, blastTime + 0.28);

        gustSrc.connect(gustLP);
        gustLP.connect(gustEnv);
        gustEnv.connect(busOut);
        gustSrc.start(blastTime, Math.random() * 2.0);
        gustSrc.stop(blastTime + 0.31);
      }

      let cleaned = false;
      const releaseVoice = () => {
        if (cleaned) return;
        cleaned = true;
        activePassByCount = Math.max(0, activePassByCount - 1);
        disconnectAll([busOut, panner, ...sendNodes]);
      };
      noiseSrc.onended = releaseVoice;
      return true;
    } catch {
      activePassByCount = Math.max(0, activePassByCount - 1);
      return false;
    }
  }

  function playFootstep(surface = 'asphalt') {
    if (!isAudioReady()) return false;
    const now = getNow();
    if (now - lastFootstepTime < FOOTSTEP_MIN_INTERVAL_SEC * 0.72) return false;
    lastFootstepTime = now;
    stridePhase = 0;

    const surf = normalizeSurface(surface, currentReverbZone);
    footParity = 1 - footParity;

    // Subtle organic variation per step so walking feels alive
    const pitchJitter = 0.92 + Math.random() * 0.16 + (footParity ? 0.025 : -0.025);
    const gainJitter = 0.88 + Math.random() * 0.24;
    const nyq = getNyquistCap();

    const profiles = {
      asphalt: {
        heelStart: 148,
        heelEnd: 56,
        heelDur: 0.048,
        heelGain: 0.145,
        gritFreq: 1750,
        gritQ: 1.45,
        gritDur: 0.042,
        gritGain: 0.135,
        toeDelay: 0.048,
        toeFreq: 2450,
        toeQ: 1.5,
        toeDur: 0.036,
        toeGain: 0.075,
        softAttack: 0.003,
        wetSend: 0.95,
      },
      concrete: {
        heelStart: 196,
        heelEnd: 72,
        heelDur: 0.038,
        heelGain: 0.165,
        gritFreq: 2350,
        gritQ: 2.1,
        gritDur: 0.03,
        gritGain: 0.155,
        toeDelay: 0.044,
        toeFreq: 3150,
        toeQ: 2.2,
        toeDur: 0.024,
        toeGain: 0.085,
        softAttack: 0.002,
        wetSend: 1.0,
      },
      tile: {
        heelStart: 420,
        heelEnd: 175,
        heelDur: 0.026,
        heelGain: 0.13,
        gritFreq: 3650,
        gritQ: 3.1,
        gritDur: 0.022,
        gritGain: 0.17,
        toeDelay: 0.042,
        toeFreq: 4300,
        toeQ: 2.8,
        toeDur: 0.019,
        toeGain: 0.09,
        softAttack: 0.0015,
        wetSend: 1.0,
      },
      dirt: {
        heelStart: 102,
        heelEnd: 44,
        heelDur: 0.056,
        heelGain: 0.125,
        gritFreq: 1180,
        gritQ: 1.05,
        gritDur: 0.082,
        gritGain: 0.155,
        toeDelay: 0.054,
        toeFreq: 2650,
        toeQ: 1.2,
        toeDur: 0.068,
        toeGain: 0.09,
        softAttack: 0.009,
        wetSend: 0.65,
      },
      sand: {
        heelStart: 84,
        heelEnd: 38,
        heelDur: 0.064,
        heelGain: 0.105,
        gritFreq: 2450,
        gritQ: 0.8,
        gritDur: 0.115,
        gritGain: 0.145,
        toeDelay: 0.062,
        toeFreq: 1850,
        toeQ: 0.9,
        toeDur: 0.095,
        toeGain: 0.095,
        softAttack: 0.016,
        wetSend: 0.55,
      },
      grass: {
        heelStart: 90,
        heelEnd: 42,
        heelDur: 0.052,
        heelGain: 0.095,
        gritFreq: 3250,
        gritQ: 0.85,
        gritDur: 0.078,
        gritGain: 0.105,
        toeDelay: 0.055,
        toeFreq: 2800,
        toeQ: 1.0,
        toeDur: 0.062,
        toeGain: 0.065,
        softAttack: 0.012,
        wetSend: 0.5,
      },
      wood: {
        heelStart: 172,
        heelEnd: 76,
        heelDur: 0.064,
        heelGain: 0.165,
        gritFreq: 1380,
        gritQ: 1.9,
        gritDur: 0.028,
        gritGain: 0.11,
        toeDelay: 0.048,
        toeFreq: 2150,
        toeQ: 1.7,
        toeDur: 0.024,
        toeGain: 0.065,
        softAttack: 0.0025,
        wetSend: 0.95,
      },
      carpet: {
        heelStart: 80,
        heelEnd: 38,
        heelDur: 0.046,
        heelGain: 0.095,
        gritFreq: 740,
        gritQ: 0.72,
        gritDur: 0.052,
        gritGain: 0.075,
        toeDelay: 0.052,
        toeFreq: 980,
        toeQ: 0.85,
        toeDur: 0.042,
        toeGain: 0.048,
        softAttack: 0.011,
        wetSend: 0.75,
      },
    };

    const p = profiles[surf] || profiles.asphalt;

    try {
      const stepBus = ctx.createGain();
      stepBus.gain.value = 1.0;

      // Subtle alternating stereo L/R width for left/right shoe
      let outNode = stepBus;
      if (typeof ctx.createStereoPanner === 'function') {
        const sp = ctx.createStereoPanner();
        sp.pan.value = footParity ? 0.09 : -0.09;
        stepBus.connect(sp);
        outNode = sp;
      }
      const sendNodes = routeOneShot(outNode, 1.0, p.wetSend);

      // 1. Heel impact body transient
      const heelOsc = ctx.createOscillator();
      const heelGain = ctx.createGain();
      heelOsc.type = surf === 'tile' ? 'sine' : 'triangle';
      safeParamSet(heelOsc.frequency, clamp(p.heelStart * pitchJitter, 35, nyq), now);
      safeParamExpRamp(heelOsc.frequency, clamp(p.heelEnd * pitchJitter, 24, nyq), now + p.heelDur);
      safeParamSet(heelGain.gain, MIN_GAIN, now);
      safeParamLinRamp(heelGain.gain, p.heelGain * gainJitter, now + p.softAttack);
      safeParamExpRamp(heelGain.gain, MIN_GAIN, now + p.heelDur + 0.012);
      heelOsc.connect(heelGain);
      heelGain.connect(stepBus);
      heelOsc.start(now);
      heelOsc.stop(now + p.heelDur + 0.025);

      // Optional hollow wood deck harmonic resonance
      if (surf === 'wood') {
        const woodRes = ctx.createOscillator();
        const woodGain = ctx.createGain();
        woodRes.type = 'sine';
        safeParamSet(woodRes.frequency, clamp(288 * pitchJitter, 100, nyq), now);
        safeParamExpRamp(woodRes.frequency, clamp(195 * pitchJitter, 80, nyq), now + 0.055);
        safeParamSet(woodGain.gain, 0.065 * gainJitter, now);
        safeParamExpRamp(woodGain.gain, MIN_GAIN, now + 0.06);
        woodRes.connect(woodGain);
        woodGain.connect(stepBus);
        woodRes.start(now);
        woodRes.stop(now + 0.07);
      }

      // 2. Heel surface texture grit/click burst
      const gritSrc = ctx.createBufferSource();
      gritSrc.buffer = surf === 'tile' || surf === 'sand' ? whiteNoiseBuf : pinkNoiseBuf;
      const gritFilter = ctx.createBiquadFilter();
      gritFilter.type = 'bandpass';
      gritFilter.frequency.value = clamp(p.gritFreq * pitchJitter, 120, nyq);
      gritFilter.Q.value = p.gritQ;
      const gritGain = ctx.createGain();
      safeParamSet(gritGain.gain, MIN_GAIN, now);
      safeParamLinRamp(gritGain.gain, p.gritGain * gainJitter, now + p.softAttack);
      safeParamExpRamp(gritGain.gain, MIN_GAIN, now + p.gritDur);

      gritSrc.connect(gritFilter);
      gritFilter.connect(gritGain);
      gritGain.connect(stepBus);
      gritSrc.start(now, Math.random() * 0.9);
      gritSrc.stop(now + p.gritDur + 0.02);

      // 3. Toe roll / push-off secondary transient
      const toeStart = now + p.toeDelay * (0.9 + Math.random() * 0.2);
      const toeSrc = ctx.createBufferSource();
      toeSrc.buffer = surf === 'tile' || surf === 'sand' || surf === 'dirt' ? whiteNoiseBuf : pinkNoiseBuf;
      const toeFilter = ctx.createBiquadFilter();
      toeFilter.type = 'bandpass';
      toeFilter.frequency.value = clamp(p.toeFreq * pitchJitter, 180, nyq);
      toeFilter.Q.value = p.toeQ;
      const toeGain = ctx.createGain();
      safeParamSet(toeGain.gain, MIN_GAIN, toeStart);
      safeParamLinRamp(toeGain.gain, p.toeGain * gainJitter, toeStart + p.softAttack * 1.1);
      safeParamExpRamp(toeGain.gain, MIN_GAIN, toeStart + p.toeDur);

      toeSrc.connect(toeFilter);
      toeFilter.connect(toeGain);
      toeGain.connect(stepBus);
      toeSrc.start(toeStart, Math.random() * 0.9);
      toeSrc.stop(toeStart + p.toeDur + 0.02);

      toeSrc.onended = () => {
        disconnectAll([stepBus, outNode !== stepBus ? outNode : null, ...sendNodes]);
      };
      return true;
    } catch {
      return false;
    }
  }

  function playDoorThunk(opening = false) {
    if (!isAudioReady()) return false;
    try {
      const now = getNow();
      const nyq = getNyquistCap();
      const bus = ctx.createGain();
      bus.gain.value = 1.0;
      const sendNodes = routeOneShot(bus, 1.0, 0.88);

      if (opening) {
        // Opening heavy 2009 F-150 door: crisp dual metallic latch-release click + hollow seal unstick
        const clickTimes = [now, now + 0.036];
        clickTimes.forEach((t, idx) => {
          const nSrc = ctx.createBufferSource();
          nSrc.buffer = whiteNoiseBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = clamp(idx === 0 ? 2350 : 3250, 400, nyq);
          bp.Q.value = idx === 0 ? 3.2 : 4.1;
          const g = ctx.createGain();
          safeParamSet(g.gain, MIN_GAIN, t);
          safeParamLinRamp(g.gain, idx === 0 ? 0.22 : 0.27, t + 0.002);
          safeParamExpRamp(g.gain, MIN_GAIN, t + 0.018);
          nSrc.connect(bp);
          bp.connect(g);
          g.connect(bus);
          nSrc.start(t, Math.random() * 0.8);
          nSrc.stop(t + 0.024);

          const ring = ctx.createOscillator();
          const rg = ctx.createGain();
          ring.type = 'triangle';
          safeParamSet(ring.frequency, clamp(idx === 0 ? 1140 : 1620, 200, nyq), t);
          safeParamExpRamp(ring.frequency, clamp(idx === 0 ? 640 : 920, 140, nyq), t + 0.022);
          safeParamSet(rg.gain, idx === 0 ? 0.09 : 0.11, t);
          safeParamExpRamp(rg.gain, MIN_GAIN, t + 0.025);
          ring.connect(rg);
          rg.connect(bus);
          ring.start(t);
          ring.stop(t + 0.03);
        });

        // Door weatherstrip release + light steel body resonance
        const tBody = now + 0.058;
        const bodyOsc = ctx.createOscillator();
        const bodyGain = ctx.createGain();
        bodyOsc.type = 'sine';
        safeParamSet(bodyOsc.frequency, 118, tBody);
        safeParamExpRamp(bodyOsc.frequency, 52, tBody + 0.095);
        safeParamSet(bodyGain.gain, MIN_GAIN, tBody);
        safeParamLinRamp(bodyGain.gain, 0.2, tBody + 0.006);
        safeParamExpRamp(bodyGain.gain, MIN_GAIN, tBody + 0.11);
        bodyOsc.connect(bodyGain);
        bodyGain.connect(bus);
        bodyOsc.start(tBody);
        bodyOsc.stop(tBody + 0.125);

        bodyOsc.onended = () => {
          disconnectAll([bus, ...sendNodes]);
        };

        const airSrc = ctx.createBufferSource();
        airSrc.buffer = pinkNoiseBuf;
        const airBP = ctx.createBiquadFilter();
        airBP.type = 'bandpass';
        airBP.frequency.value = 420;
        airBP.Q.value = 1.1;
        const airGain = ctx.createGain();
        safeParamSet(airGain.gain, MIN_GAIN, tBody);
        safeParamLinRamp(airGain.gain, 0.11, tBody + 0.015);
        safeParamExpRamp(airGain.gain, MIN_GAIN, tBody + 0.095);
        airSrc.connect(airBP);
        airBP.connect(airGain);
        airGain.connect(bus);
        airSrc.start(tBody, Math.random() * 1.5);
        airSrc.stop(tBody + 0.115);
      } else {
        // Closing heavy 2009 F-150 steel truck door: striker tick + deep rubber-sealed cabin THUNK
        const strikerSrc = ctx.createBufferSource();
        strikerSrc.buffer = whiteNoiseBuf;
        const strikerBP = ctx.createBiquadFilter();
        strikerBP.type = 'bandpass';
        strikerBP.frequency.value = clamp(1950, 300, nyq);
        strikerBP.Q.value = 3.0;
        const strikerG = ctx.createGain();
        safeParamSet(strikerG.gain, 0.16, now);
        safeParamExpRamp(strikerG.gain, MIN_GAIN, now + 0.015);
        strikerSrc.connect(strikerBP);
        strikerBP.connect(strikerG);
        strikerG.connect(bus);
        strikerSrc.start(now, Math.random() * 0.8);
        strikerSrc.stop(now + 0.02);

        const tThud = now + 0.014;
        // Deep cabin air-compression sub-thunk
        const subOsc = ctx.createOscillator();
        const subLP = ctx.createBiquadFilter();
        subLP.type = 'lowpass';
        subLP.frequency.value = 240;
        const subGain = ctx.createGain();
        subOsc.type = 'sine';
        safeParamSet(subOsc.frequency, 96, tThud);
        safeParamExpRamp(subOsc.frequency, 34, tThud + 0.155);
        safeParamSet(subGain.gain, MIN_GAIN, tThud);
        safeParamLinRamp(subGain.gain, 0.42, tThud + 0.005);
        safeParamExpRamp(subGain.gain, MIN_GAIN, tThud + 0.175);
        subOsc.connect(subLP);
        subLP.connect(subGain);
        subGain.connect(bus);
        subOsc.start(tThud);
        subOsc.stop(tThud + 0.19);

        // Heavy damped steel door skin resonance
        const steelOsc = ctx.createOscillator();
        const steelGain = ctx.createGain();
        steelOsc.type = 'triangle';
        safeParamSet(steelOsc.frequency, 186, tThud);
        safeParamExpRamp(steelOsc.frequency, 66, tThud + 0.088);
        safeParamSet(steelGain.gain, MIN_GAIN, tThud);
        safeParamLinRamp(steelGain.gain, 0.22, tThud + 0.004);
        safeParamExpRamp(steelGain.gain, MIN_GAIN, tThud + 0.105);
        steelOsc.connect(steelGain);
        steelGain.connect(bus);
        steelOsc.start(tThud);
        steelOsc.stop(tThud + 0.12);

        // Tight weatherstrip compression puff + final latch lock snap
        const sealSrc = ctx.createBufferSource();
        sealSrc.buffer = pinkNoiseBuf;
        const sealBP = ctx.createBiquadFilter();
        sealBP.type = 'bandpass';
        sealBP.frequency.value = 310;
        sealBP.Q.value = 1.6;
        const sealG = ctx.createGain();
        safeParamSet(sealG.gain, 0.24, tThud);
        safeParamExpRamp(sealG.gain, MIN_GAIN, tThud + 0.068);
        sealSrc.connect(sealBP);
        sealBP.connect(sealG);
        sealG.connect(bus);
        sealSrc.start(tThud, Math.random() * 1.5);
        sealSrc.stop(tThud + 0.08);

        const tLock = tThud + 0.016;
        const lockSrc = ctx.createBufferSource();
        lockSrc.buffer = whiteNoiseBuf;
        const lockBP = ctx.createBiquadFilter();
        lockBP.type = 'bandpass';
        lockBP.frequency.value = clamp(2480, 400, nyq);
        lockBP.Q.value = 3.6;
        const lockG = ctx.createGain();
        safeParamSet(lockG.gain, 0.14, tLock);
        safeParamExpRamp(lockG.gain, MIN_GAIN, tLock + 0.016);
        lockSrc.connect(lockBP);
        lockBP.connect(lockG);
        lockG.connect(bus);
        lockSrc.start(tLock, Math.random() * 0.8);
        lockSrc.stop(tLock + 0.022);

        subOsc.onended = () => {
          disconnectAll([bus, ...sendNodes]);
        };
      }
      return true;
    } catch {
      return false;
    }
  }

  function playCurbThump(intensity = 0.6) {
    if (!isAudioReady()) return false;
    const now = getNow();
    if (now - lastCurbTime < CURB_MIN_INTERVAL_SEC) return false;
    lastCurbTime = now;

    const amp = clamp(finite(intensity, 0.6), 0.12, 1.0);
    const pitchVar = 0.93 + Math.random() * 0.14;

    try {
      const bus = ctx.createGain();
      bus.gain.value = 1.0;
      const sendNodes = routeOneShot(bus, 1.0, 0.65);

      // 1. Primary rubber tire / axle curb thud
      const tireOsc = ctx.createOscillator();
      const tireGain = ctx.createGain();
      tireOsc.type = 'sine';
      safeParamSet(tireOsc.frequency, 92 * pitchVar, now);
      safeParamExpRamp(tireOsc.frequency, 33 * pitchVar, now + 0.11);
      safeParamSet(tireGain.gain, MIN_GAIN, now);
      safeParamLinRamp(tireGain.gain, 0.34 * amp, now + 0.006);
      safeParamExpRamp(tireGain.gain, MIN_GAIN, now + 0.13);
      tireOsc.connect(tireGain);
      tireGain.connect(bus);
      tireOsc.start(now);
      tireOsc.stop(now + 0.145);

      // Low-frequency chassis thump noise
      const bumpSrc = ctx.createBufferSource();
      bumpSrc.buffer = pinkNoiseBuf;
      const bumpLP = ctx.createBiquadFilter();
      bumpLP.type = 'lowpass';
      bumpLP.frequency.value = 185 + amp * 90;
      bumpLP.Q.value = 1.3;
      const bumpG = ctx.createGain();
      safeParamSet(bumpG.gain, 0.24 * amp, now);
      safeParamExpRamp(bumpG.gain, MIN_GAIN, now + 0.075);
      bumpSrc.connect(bumpLP);
      bumpLP.connect(bumpG);
      bumpG.connect(bus);
      bumpSrc.start(now, Math.random() * 2.0);
      bumpSrc.stop(now + 0.09);

      // 2. Damped F-150 coil/leaf-spring suspension rebound
      const tRebound = now + 0.056;
      const springOsc = ctx.createOscillator();
      const springGain = ctx.createGain();
      springOsc.type = 'triangle';
      safeParamSet(springOsc.frequency, 60 * pitchVar, tRebound);
      safeParamExpRamp(springOsc.frequency, 36 * pitchVar, tRebound + 0.14);
      safeParamSet(springGain.gain, MIN_GAIN, tRebound);
      safeParamLinRamp(springGain.gain, 0.14 * amp, tRebound + 0.014);
      safeParamExpRamp(springGain.gain, MIN_GAIN, tRebound + 0.155);
      springOsc.connect(springGain);
      springGain.connect(bus);
      springOsc.start(tRebound);
      springOsc.stop(tRebound + 0.17);

      springOsc.onended = () => {
        disconnectAll([bus, ...sendNodes]);
      };
      return true;
    } catch {
      return false;
    }
  }

  function playCameraClick() {
    if (!isAudioReady()) return false;
    const now = getNow();
    if (now - lastCameraTime < CAMERA_MIN_INTERVAL_SEC) return false;
    lastCameraTime = now;

    try {
      const nyq = getNyquistCap();
      const bus = ctx.createGain();
      bus.gain.value = 1.0;
      const sendNodes = routeOneShot(bus, 1.0, 0.12);

      // Primary crisp mechanical shutter snap
      const snapSrc = ctx.createBufferSource();
      snapSrc.buffer = whiteNoiseBuf;
      const snapBP = ctx.createBiquadFilter();
      snapBP.type = 'bandpass';
      snapBP.frequency.value = clamp(4250, 800, nyq);
      snapBP.Q.value = 2.8;
      const snapG = ctx.createGain();
      safeParamSet(snapG.gain, 0.2, now);
      safeParamExpRamp(snapG.gain, MIN_GAIN, now + 0.012);
      snapSrc.connect(snapBP);
      snapBP.connect(snapG);
      snapG.connect(bus);
      snapSrc.start(now, Math.random() * 0.7);
      snapSrc.stop(now + 0.016);

      const tickOsc = ctx.createOscillator();
      const tickG = ctx.createGain();
      tickOsc.type = 'sine';
      safeParamSet(tickOsc.frequency, clamp(1950, 400, nyq), now);
      safeParamExpRamp(tickOsc.frequency, clamp(860, 200, nyq), now + 0.01);
      safeParamSet(tickG.gain, 0.08, now);
      safeParamExpRamp(tickG.gain, MIN_GAIN, now + 0.011);
      tickOsc.connect(tickG);
      tickG.connect(bus);
      tickOsc.start(now);
      tickOsc.stop(now + 0.014);

      // Secondary shutter curtain settle detent
      const t2 = now + 0.022;
      const detSrc = ctx.createBufferSource();
      detSrc.buffer = whiteNoiseBuf;
      const detBP = ctx.createBiquadFilter();
      detBP.type = 'bandpass';
      detBP.frequency.value = clamp(2450, 500, nyq);
      detBP.Q.value = 2.2;
      const detG = ctx.createGain();
      safeParamSet(detG.gain, 0.11, t2);
      safeParamExpRamp(detG.gain, MIN_GAIN, t2 + 0.015);
      detSrc.connect(detBP);
      detBP.connect(detG);
      detG.connect(bus);
      detSrc.start(t2, Math.random() * 0.7);
      detSrc.stop(t2 + 0.02);

      detSrc.onended = () => {
        disconnectAll([bus, ...sendNodes]);
      };
      return true;
    } catch {
      return false;
    }
  }

  function maybeTriggerAutoPassBy(car, now) {
    if (!car || typeof car !== 'object') return;
    const dist = finite(car.distance, Infinity);
    const isSemi = Boolean(car.isSemi || car.type === 'semi' || car.type === 'truck_semi');
    const relSpeed = Math.abs(finite(car.relSpeed ?? car.speedMps, 0));
    const id = car.id !== undefined && car.id !== null ? String(car.id) : '__nearest__';
    const triggerRadius = isSemi ? 24 : 18;
    const resetRadius = triggerRadius + 14;

    let rec = passingCarState.get(id);
    if (!rec) {
      rec = { lastDist: dist, triggeredThisPass: false, lastTriggeredAt: -10, lastSeenAt: now };
      passingCarState.set(id, rec);
    }

    if (dist > resetRadius) {
      rec.triggeredThisPass = false;
    }

    const approachingOrPassing = dist <= rec.lastDist + 1.0;
    if (
      !rec.triggeredThisPass &&
      dist <= triggerRadius &&
      relSpeed >= 7.0 &&
      approachingOrPassing &&
      now - rec.lastTriggeredAt >= PASSBY_CAR_COOLDOWN_SEC
    ) {
      let pan = car.pan;
      if (!Number.isFinite(pan) && car.position) {
        const cp = readVec3(car.position, 0, 0, 0);
        const dx = cp.x - listenerPos.x;
        const dy = cp.y - listenerPos.y;
        const dz = cp.z - listenerPos.z;
        const rightDot = dx * listenerRight.x + dy * listenerRight.y + dz * listenerRight.z;
        pan = clamp(rightDot / Math.max(4, dist), -1, 1);
      }
      if (playPassBy(relSpeed, finite(pan, -0.6), isSemi)) {
        rec.triggeredThisPass = true;
        rec.lastTriggeredAt = now;
      }
    }

    rec.lastDist = dist;
    rec.lastSeenAt = now;

    pruneCounter += 1;
    if (pruneCounter >= 90) {
      pruneCounter = 0;
      for (const [key, entry] of passingCarState.entries()) {
        if (now - entry.lastSeenAt > 12) passingCarState.delete(key);
      }
    }
  }

  function update(dt, state = null) {
    if (disposed) return;
    const safeDt = clamp(finite(dt, 0), 0, 0.25);
    clockSec += safeDt;

    const s = state && typeof state === 'object' ? state : {};

    // Sync acoustic reverb zone from explicit reverbZone or interiorId
    if (s.reverbZone !== undefined && s.reverbZone !== null && s.reverbZone !== '') {
      setReverbZone(s.reverbZone);
    } else if (s.interiorId !== undefined) {
      setReverbZone(s.interiorId || 'outdoor');
    }

    const now = getNow();
    updateAudioListener(s, now);

    if (!isAudioReady()) return;

    const mile = clamp(finite(s.mile, 0), 0, 500);
    const speedMph = Math.abs(finite(s.speedMph, 0));
    const speedRatio = clamp(speedMph / 75, 0, 1);
    const isNight = Boolean(
      s.isNight ||
        s.timeOfDay === 'night' ||
        (typeof s.sunElevation === 'number' && s.sunElevation < 0.04)
    );
    const isGolden = s.timeOfDay === 'golden';
    const radioDuck = s.radioPlaying ? 0.52 : 1.0;
    const cabDuck = !s.onFoot && s.cameraView === 'cab' ? 0.65 : 1.0;
    const preset = REVERB_PRESETS[currentReverbZone] || REVERB_PRESETS.outdoor;
    const indoorMult = preset.indoorDuck;
    const isIndoors = currentReverbZone !== 'outdoor';
    const envScale = indoorMult * radioDuck * cabDuck;

    // Smooth geographic soundscape crossfade weights
    const studioWeight = 1 - smoothstep(14, 22, mile);
    const phoenixWeight = smoothstep(362, 378, mile);
    const desertWeight = clamp(1 - studioWeight - phoenixWeight, 0, 1);

    // 1. Studio City: distant LA freeway murmur + procedural morning birds
    windPhaseA += safeDt * 0.42;
    windPhaseB += safeDt * 0.27;
    const nyq = getNyquistCap();

    const freewayVol =
      studioWeight * (0.045 + 0.012 * Math.sin(windPhaseB * 0.7)) * (1 - speedRatio * 0.45) * envScale;
    safeParamTarget(freewayGain.gain, Math.max(MIN_GAIN, freewayVol), now, 0.25);

    if (studioWeight > 0.14 && !isNight && !isIndoors && speedMph < 32) {
      birdTimer -= safeDt;
      if (birdTimer <= 0) {
        playStudioCityBird(studioWeight * radioDuck * (1 - speedRatio * 0.7));
        birdTimer = 1.45 + Math.random() * 2.85;
      }
    }

    // 2. Desert Highway (18 <= mile < 375): slowly modulated dual-bandpass desert wind gusts
    const gustA = 0.5 + 0.5 * Math.sin(windPhaseA + 0.4 * Math.sin(windPhaseB));
    const gustB = 0.5 + 0.5 * Math.sin(windPhaseB * 1.13 + 1.2);
    const openTerrainFactor = desertWeight + (1 - desertWeight) * 0.18;

    const desertLowFreq = clamp(245 + gustA * 185 + speedRatio * 140, 120, nyq);
    const desertHighFreq = clamp(920 + gustB * 860 + speedRatio * 420, 400, nyq);
    const desertBaseVol = openTerrainFactor * (0.024 + gustA * 0.036 + speedRatio * 0.034) * envScale;
    const desertAirVol = openTerrainFactor * (0.012 + gustB * 0.024 + speedRatio * 0.026) * envScale;

    safeParamTarget(desertLowFilter.frequency, desertLowFreq, now, 0.22);
    safeParamTarget(desertLowGain.gain, Math.max(MIN_GAIN, desertBaseVol), now, 0.25);
    safeParamTarget(desertHighFilter.frequency, desertHighFreq, now, 0.22);
    safeParamTarget(desertHighGain.gain, Math.max(MIN_GAIN, desertAirVol), now, 0.25);

    // 3. Phoenix Downtown (mile >= 375 or isNight): warm evening urban hum + desert night crickets
    const urbanPresence = Math.max(phoenixWeight, isNight ? 0.35 : 0);
    const cityLowVol = urbanPresence * (0.042 + (isNight ? 0.012 : 0)) * envScale;
    const cityAirVol = phoenixWeight * (0.018 + 0.006 * Math.sin(windPhaseA * 0.5)) * envScale;
    safeParamTarget(cityLowGain.gain, Math.max(MIN_GAIN, cityLowVol), now, 0.28);
    safeParamTarget(cityAirGain.gain, Math.max(MIN_GAIN, cityAirVol), now, 0.28);

    const cricketWeight =
      (isNight ? 0.95 : isGolden ? 0.55 : phoenixWeight * 0.42) *
      (1 - studioWeight * 0.65) *
      (1 - speedRatio * 0.78);
    if (cricketWeight > 0.12 && !isIndoors && speedMph < 38) {
      cricketTimer -= safeDt;
      if (cricketTimer <= 0) {
        playDesertCricket(cricketWeight * radioDuck);
        cricketTimer = (isNight ? 0.75 : 1.35) + Math.random() * 1.95;
      }
    }

    // 4. Optional automatic stride-synced footstep triggering
    const walkSpeed = finite(s.walkSpeed, 0);
    if (s.onFoot && walkSpeed > 0.4 && s.autoFootsteps !== false) {
      const stepsPerSec = clamp(1.35 + walkSpeed * 0.24, 1.4, 3.25);
      stridePhase += safeDt * stepsPerSec;
      if (stridePhase >= 1.0) {
        stridePhase -= Math.floor(stridePhase);
        if (now - lastFootstepTime >= FOOTSTEP_MIN_INTERVAL_SEC) {
          playFootstep(s.surface || s.surfaceType || 'auto');
        }
      }
    } else if (!s.onFoot || walkSpeed <= 0.4) {
      stridePhase = Math.min(stridePhase, 0.5);
    }

    // 5. Optional automatic Doppler pass-by trigger when state.passingCar passes close
    if (s.passingCar && s.autoPassBy !== false) {
      maybeTriggerAutoPassBy(s.passingCar, now);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    initialized = false;
    passingCarState.clear();
    activePassByCount = 0;

    for (let i = 0; i < persistentSources.length; i++) {
      try {
        persistentSources[i].stop();
      } catch {}
      try {
        persistentSources[i].disconnect();
      } catch {}
    }
    persistentSources.length = 0;

    for (let i = 0; i < persistentNodes.length; i++) {
      if (!persistentNodes[i]) continue;
      try {
        persistentNodes[i].disconnect();
      } catch {}
    }
    persistentNodes.length = 0;

    if (ctx) {
      try {
        if (typeof ctx.close === 'function') {
          const p = ctx.close();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch {}
      ctx = null;
    }

    masterGain = null;
    masterLimiter = null;
    dryBus = null;
    reverbSendBus = null;
    garageConvolver = null;
    tileConvolver = null;
    loungeConvolver = null;
    garageWetGain = null;
    tileWetGain = null;
    loungeWetGain = null;
    ambientBus = null;
    ambientSpatialPanner = null;
    pinkNoiseBuf = null;
    whiteNoiseBuf = null;
    freewayFilter = null;
    freewayGain = null;
    desertLowFilter = null;
    desertLowGain = null;
    desertHighFilter = null;
    desertHighGain = null;
    cityLowFilter = null;
    cityLowGain = null;
    cityAirFilter = null;
    cityAirGain = null;
    roomToneFilter = null;
    roomToneGain = null;
  }

  return {
    unlock,
    setMuted,
    isMuted,
    update,
    playFootstep,
    playDoorThunk,
    playCurbThump,
    playPassBy,
    playCameraClick,
    setReverbZone,
    dispose,
  };
}

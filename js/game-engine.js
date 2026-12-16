/**
 * Desert Run 3D — AAA Open-World Driving Engine, HDR EffectComposer + CSM + GTAO + Bloom + SH GI,
 * Physical Rayleigh/Mie Sky & Volumetric Clouds, First-Class Live Google Earth 3D Tiles Mode,
 * Living AI Pedestrians & Traffic, 3D HRTF Spatial Audio & Reverb Zones,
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
import { createAAAPipeline } from './aaa-pipeline.js';
import { createAtmosphereAndWater } from './atmosphere-water.js';
import { createPedestrianSystem } from './pedestrians.js';
import { createAITraffic } from './ai-traffic.js';
import { createSpatialAudio } from './spatial-audio.js';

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
const REAL3D_SOFT_RADIUS = 520;
const REAL3D_HARD_RADIUS = 600;
const DEFAULT_REAL_ATTRIBUTION = '© Google · Photorealistic 3D Tiles';

const VALID_QUALITY_PRESETS = new Set(['ultra', 'high', 'mobile']);
const VALID_TIME_OF_DAY = new Set(['auto', 'morning', 'noon', 'golden', 'night']);

const QUALITY_OPTION_DEFAULTS = Object.freeze({
  ultra: Object.freeze({ gtao: true, bloom: true, clouds: true, dof: false, csm: true, grade: true }),
  high: Object.freeze({ gtao: true, bloom: true, clouds: true, dof: false, csm: true, grade: true }),
  mobile: Object.freeze({ gtao: false, bloom: true, clouds: true, dof: false, csm: true, grade: true }),
});

const FALLBACK_REAL_LOCATIONS = Object.freeze([
  Object.freeze({
    id: 'studio_city',
    name: 'Studio City · Ventura Blvd & Laurel Canyon',
    lat: 34.14344,
    lon: -118.39682,
    elev: 192,
    heading: 84,
    mile: 0.0,
    tag: 'STUDIO CITY, CA',
  }),
  Object.freeze({
    id: 'burbank',
    name: 'Costco #677 Burbank · I-5 Exit 146B',
    lat: 34.18521,
    lon: -118.32360,
    elev: 175,
    heading: 330,
    mile: 7.5,
    tag: 'BURBANK, CA · $4.839',
  }),
  Object.freeze({
    id: 'gorgonio',
    name: 'San Gorgonio Pass · Wind Farm',
    lat: 33.91611,
    lon: -116.61452,
    elev: 365,
    heading: 104,
    mile: 105.0,
    tag: 'I-10 SAN GORGONIO',
  }),
  Object.freeze({
    id: 'palmdesert',
    name: 'Costco #441 Palm Desert · Exit 131',
    lat: 33.80339,
    lon: -116.38959,
    elev: 75,
    heading: 0,
    mile: 128.8,
    tag: 'PALM DESERT, CA · $4.159',
  }),
  Object.freeze({
    id: 'coachella',
    name: "Love's #207 Coachella · Exit 146",
    lat: 33.71708,
    lon: -116.17044,
    elev: -20,
    heading: 300,
    mile: 142.9,
    tag: 'COACHELLA, CA · $3.989*',
  }),
  Object.freeze({
    id: 'quartzsite',
    name: "Love's #286 Quartzsite · Exit 17",
    lat: 33.66163,
    lon: -114.24131,
    elev: 268,
    heading: 170,
    mile: 257.2,
    tag: 'QUARTZSITE, AZ · $2.849*',
  }),
  Object.freeze({
    id: 'wickenburg',
    name: 'Historic Wickenburg · US-60 & Frontier St',
    lat: 33.96885,
    lon: -112.73009,
    elev: 635,
    heading: 48,
    mile: 349.8,
    tag: 'WICKENBURG, AZ · US-60',
  }),
  Object.freeze({
    id: 'garage',
    name: 'Central Station Garage · 300 N Central Ave',
    lat: 33.45242,
    lon: -112.07388,
    elev: 331,
    heading: 195,
    mile: 406.2,
    tag: "CENTRAL STATION · 8'2\" BOOKED",
  }),
  Object.freeze({
    id: 'pcc',
    name: 'Phoenix Convention Center North · 100 N 3rd St',
    lat: 33.44985,
    lon: -112.06995,
    elev: 331,
    heading: 180,
    mile: 406.2,
    tag: 'AMERICAFEST 2026',
  }),
  Object.freeze({
    id: 'sonesta',
    name: 'Sonesta Select Camelback · 2101 E Camelback',
    lat: 33.50927,
    lon: -112.03779,
    elev: 365,
    heading: 90,
    mile: 406.2,
    tag: '#1 BASECAMP · CAMELBACK',
  }),
  Object.freeze({
    id: 'hie',
    name: 'Holiday Inn Express Airport North · 800 N 44th St',
    lat: 33.45792,
    lon: -111.98704,
    elev: 348,
    heading: 180,
    mile: 406.2,
    tag: '#2 BASECAMP · AIRPORT N',
  }),
]);

const REAL_LOCATION_ALIASES = Object.freeze({
  start: 'studio_city',
  studiocity: 'studio_city',
  'studio-city': 'studio_city',
  sangorgonio: 'gorgonio',
  'san-gorgonio': 'gorgonio',
  'palm-desert': 'palmdesert',
  boxcanyon: 'coachella',
  border: 'quartzsite',
  phoenix: 'garage',
  nightlife: 'garage',
  rally: 'pcc',
  central_station: 'garage',
  'central-station': 'garage',
  camelback: 'sonesta',
  airport: 'hie',
});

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

// True GTA V chase free-orbit clamps & auto-recenter timing
const CHASE_PITCH_MIN = -0.18;
const CHASE_PITCH_MAX = 0.62;
const CHASE_RECENTER_DELAY = 2.4;
const PAYPAL_CASHBACK_RATE = 0.05;
const LOVES_APP_DISCOUNT = 0.1;

// Canonical metadata for all 5 interactive highway gas stations (Pay & Pump Terminal)
const STATION_TERMINAL_CATALOG = Object.freeze({
  burbank: Object.freeze({
    stationId: 'burbank',
    stationName: 'Costco #677 Burbank',
    brand: 'costco',
    regularPrice: 4.839,
    lovesDiscountedPrice: null,
    isE15Trap: false,
    mile: 7.5,
    defaultSplash: 11.0,
  }),
  palmdesert: Object.freeze({
    stationId: 'palmdesert',
    stationName: 'Costco #441 Palm Desert',
    brand: 'costco',
    regularPrice: 4.159,
    lovesDiscountedPrice: null,
    isE15Trap: false,
    mile: 128.8,
    defaultSplash: 9.2,
  }),
  coachella: Object.freeze({
    stationId: 'coachella',
    stationName: "Love's #207 Coachella",
    brand: 'loves',
    regularPrice: 4.299,
    lovesDiscountedPrice: 4.199,
    isE15Trap: false,
    mile: 142.9,
    defaultSplash: 8.6,
  }),
  quartzsite: Object.freeze({
    stationId: 'quartzsite',
    stationName: "Love's #286 Quartzsite (Exit 17)",
    brand: 'loves',
    regularPrice: 3.099,
    lovesDiscountedPrice: 2.999,
    isE15Trap: false,
    mile: 257.2,
    defaultSplash: 32.0,
  }),
  pilot_e15: Object.freeze({
    stationId: 'pilot_e15',
    stationName: 'Pilot #328 Quartzsite [E15]',
    brand: 'pilot',
    regularPrice: 3.099,
    lovesDiscountedPrice: null,
    isE15Trap: true,
    mile: 257.2,
    defaultSplash: 0,
  }),
});

const STATION_ID_ALIASES = Object.freeze({
  burbank: 'burbank',
  costco_677: 'burbank',
  costco677: 'burbank',
  costco_burbank: 'burbank',
  palmdesert: 'palmdesert',
  palm_desert: 'palmdesert',
  'palm-desert': 'palmdesert',
  costco_441: 'palmdesert',
  costco441: 'palmdesert',
  coachella: 'coachella',
  loves_207: 'coachella',
  loves207: 'coachella',
  loves_coachella: 'coachella',
  quartzsite: 'quartzsite',
  loves_286: 'quartzsite',
  loves286: 'quartzsite',
  loves_quartzsite: 'quartzsite',
  pilot_e15: 'pilot_e15',
  pilot: 'pilot_e15',
  pilot_328: 'pilot_e15',
  pilot328: 'pilot_e15',
  pilot_quartzsite: 'pilot_e15',
});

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

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function normalizeStationKey(rawId) {
  if (!rawId) return null;
  const key = String(rawId).trim().toLowerCase().replace(/\s+/g, '_');
  if (STATION_ID_ALIASES[key]) return STATION_ID_ALIASES[key];
  if (key.includes('pilot') || key.includes('e15')) return 'pilot_e15';
  if (key.includes('quartzsite') || key.includes('286')) return 'quartzsite';
  if (key.includes('coachella') || key.includes('207')) return 'coachella';
  if (key.includes('palm') || key.includes('441')) return 'palmdesert';
  if (key.includes('burbank') || key.includes('677')) return 'burbank';
  return null;
}

function getFallbackHighwayInfo(mile) {
  const m = Number.isFinite(mile) ? mile : 0;
  if (m < 5.8) {
    return {
      shield: 'VENTURA BLVD',
      name: 'Ventura Blvd · Studio City',
      nextExit: 'US-101 E / SR-134 E On-Ramp (Mi 5.8)',
    };
  }
  if (m < 7.0) {
    return {
      shield: 'US-101 E',
      name: 'Ventura Fwy · Studio City → Burbank',
      nextExit: 'I-5 N Exit 146B · Costco #677 (Mi 7.5)',
    };
  }
  if (m < 18.0) {
    return {
      shield: 'I-5 N',
      name: 'Golden State Fwy · Burbank',
      nextExit: 'SR-134 E → I-210 E Pasadena (Mi 18.0)',
    };
  }
  if (m < 42.0) {
    return {
      shield: 'SR-134 E',
      name: 'Ventura Fwy · Glendale → Pasadena',
      nextExit: 'I-210 E Foothill Fwy (Mi 42.0)',
    };
  }
  if (m < 68.0) {
    return {
      shield: 'I-210 E',
      name: 'Foothill Fwy · Inland Empire',
      nextExit: 'I-10 E Redlands / Palm Springs (Mi 68.0)',
    };
  }
  if (m < 126.5) {
    return {
      shield: 'I-10 E',
      name: 'San Bernardino Fwy · San Gorgonio Pass',
      nextExit: 'Exit 131 Monterey Ave · Costco #441 (Mi 128.8)',
    };
  }
  if (m < 141.0) {
    return {
      shield: 'I-10 E',
      name: 'I-10 East · Coachella Valley',
      nextExit: "Exit 146 Dillon Rd · Love's #207 (Mi 142.9)",
    };
  }
  if (m < 239.5) {
    return {
      shield: 'I-10 E',
      name: 'I-10 East · Colorado Desert',
      nextExit: 'Colorado River Bridge · Arizona Line (Mi 240.6)',
    };
  }
  if (m < 272.0) {
    return {
      shield: 'I-10 E',
      name: 'I-10 East · Quartzsite, AZ',
      nextExit: "Exit 17 Love's #286 · US-60 E Exit 31",
    };
  }
  if (m < 382.0) {
    return {
      shield: 'US-60 E',
      name: 'US-60 Scenic · Salome → Wickenburg',
      nextExit: 'Historic Wickenburg · Loop 303 (Mi 349.8)',
    };
  }
  if (m < 401.0) {
    return {
      shield: 'I-10 E',
      name: 'I-10 East · Phoenix Metro',
      nextExit: 'Exit 145A 7th St · Central Station (Mi 401.0)',
    };
  }
  return {
    shield: 'DOWNTOWN PHX',
    name: 'Downtown Phoenix · Central Station & PCC',
    nextExit: 'Central Station 8\'2" · PCC North · Sonesta',
  };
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

function detectInitialGraphicsQuality(isMobile, renderer) {
  const maxTex = Number(renderer?.capabilities?.maxTextureSize) || 4096;
  const isWebGL2 = renderer?.capabilities?.isWebGL2 !== false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isPhone = /iPhone|iPod|Android.*Mobile/i.test(ua) || (typeof window !== 'undefined' && window.innerWidth < 680);
  const isTablet = isMobile && !isPhone && typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) >= 720;
  const cores = typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
    ? navigator.hardwareConcurrency
    : 8;
  const devMem = typeof navigator !== 'undefined' && Number.isFinite(navigator.deviceMemory)
    ? navigator.deviceMemory
    : 8;

  if (!isWebGL2 || maxTex < 4096 || isPhone || devMem <= 2) {
    return 'mobile';
  }
  if (isTablet || isMobile || cores <= 4 || devMem <= 4) {
    return 'high';
  }
  return 'ultra';
}

/**
 * Converts a compass bearing in degrees (0°=N(-Z), 90°=E(+X), 180°=S(+Z), 270°=W(-X))
 * into game-engine heading radians (where forward = (sin(h), 0, cos(h))).
 */
function compassDegToHeadingRad(deg) {
  const rad = ((Number.isFinite(Number(deg)) ? Number(deg) : 90) * Math.PI) / 180;
  return normalizeAngle(Math.PI - rad);
}

function resolveRealLocationRecord(locOrId, locationsList = FALLBACK_REAL_LOCATIONS, fallbackId = 'studio_city') {
  const list = Array.isArray(locationsList) && locationsList.length > 0 ? locationsList : FALLBACK_REAL_LOCATIONS;
  const fallback = list.find((l) => l.id === fallbackId) || list[0];
  if (typeof locOrId === 'string') {
    const raw = locOrId.trim().toLowerCase();
    const mapped = REAL_LOCATION_ALIASES[raw] || raw;
    return list.find((l) => l.id === mapped) || fallback;
  }
  if (locOrId && typeof locOrId === 'object' && typeof locOrId.id === 'string') {
    return resolveRealLocationRecord(locOrId.id, list, fallbackId);
  }
  return fallback;
}

function findClosestRealLocationForContext(mile, activeVenueId, locationsList = FALLBACK_REAL_LOCATIONS) {
  const list = Array.isArray(locationsList) && locationsList.length > 0 ? locationsList : FALLBACK_REAL_LOCATIONS;
  if (activeVenueId && activeVenueId !== 'truck') {
    const mapped = REAL_LOCATION_ALIASES[String(activeVenueId).toLowerCase()] || String(activeVenueId).toLowerCase();
    const venueMatch = list.find((l) => l.id === mapped);
    if (venueMatch) return venueMatch;
  }
  const m = Number.isFinite(mile) ? mile : 0;
  // P1-4: Snap anywhere in Studio City (< 5.2 mi) cleanly to 'studio_city' (never Burbank!)
  if (m < 5.2) {
    const studioCity = list.find((l) => l.id === 'studio_city');
    if (studioCity) return studioCity;
  }
  let best = list[0];
  let bestDist = Infinity;
  for (let i = 0; i < list.length; i++) {
    const loc = list[i];
    const d = Math.abs((Number.isFinite(loc.mile) ? loc.mile : 0) - m);
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  return best || list[0];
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

  function playFuelDoorLatch(opening = true) {
    if (!initialized || !enabled || !ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      // Crisp mechanical spring latch click + cap twist/snap
      const freqs = opening ? [420, 660, 290] : [310, 185];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 0 ? 'square' : 'triangle';
        const start = now + idx * 0.042;
        osc.frequency.setValueAtTime(f, start);
        osc.frequency.exponentialRampToValueAtTime(Math.max(70, f * 0.58), start + 0.038);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.13, start + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.044);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(start);
        osc.stop(start + 0.05);
      });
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
    playFuelDoorLatch,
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
  aaaPipeline: injectedAaaPipeline = null,
  atmosphere: injectedAtmosphere = null,
  google3DWorld: injectedGoogle3DWorld = null,
  pedestrians: injectedPedestrians = null,
  aiTraffic: injectedAiTraffic = null,
  spatialAudio: injectedSpatialAudio = null,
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
  onOpenPumpTerminal,
  onPointerLockChange,
  onWebGLStatus,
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

  // --- Renderer (P0-1: Always set pixelRatio AND backing canvas size BEFORE createAAAPipeline!) ---
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  const initViewport = getViewportSize();
  const initDeviceDpr =
    typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1;
  renderer.setPixelRatio(Math.min(Math.max(initDeviceDpr, 1), 2));
  renderer.setSize(initViewport.width, initViewport.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // --- Scene ---
  const scene = new THREE.Scene();

  // --- Camera & OrbitControls (created early so AAA Pipeline, Sky & Real Earth 3D bind directly) ---
  const EXTERIOR_NEAR = 0.35;
  const CLOSE_NEAR = 0.08;
  const camera = new THREE.PerspectiveCamera(
    54,
    initViewport.width / Math.max(1, initViewport.height),
    EXTERIOR_NEAR,
    6500
  );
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

  // --- Auto-Detected AAA Graphics State ---
  const initialQuality = detectInitialGraphicsQuality(isMobile, renderer);
  const initialQualityPreset = QUALITY_OPTION_DEFAULTS[initialQuality] || QUALITY_OPTION_DEFAULTS.high;
  const graphicsOptions = {
    quality: initialQuality,
    gtao: initialQualityPreset.gtao,
    bloom: initialQualityPreset.bloom,
    clouds: initialQualityPreset.clouds,
    dof: initialQualityPreset.dof,
    living: true,
    csm: initialQualityPreset.csm,
    grade: initialQualityPreset.grade,
    timeOfDay: 'auto',
  };

  // --- World Mode ('custom' | 'real3d') & Lazy Google 3D Tiles State ---
  let worldMode = 'custom';
  let realLocationId = 'studio_city';
  let realLocationsList = FALLBACK_REAL_LOCATIONS.map((loc) => ({ ...loc }));
  let google3d = injectedGoogle3DWorld || null;
  let google3dLoadPromise = null;
  let google3dModuleFailed = false;
  let real3dRequestSeq = 0;
  let real3dCalibratedSettled = false;
  let real3dSettleTimer = 0;
  let lastReal3dCalibGen = -1;
  let customRestoreState = null;

  if (google3d?.locations && typeof google3d.locations === 'object') {
    const vals = Object.values(google3d.locations);
    if (vals.length > 0) {
      realLocationsList = vals.map((loc) => ({ ...loc }));
    }
  }
  if (google3d?.group) {
    google3d.group.visible = false;
    scene.add(google3d.group);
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

  // --- Living World: Articulated AI Pedestrians & Highway/City Traffic ---
  let pedestrians = injectedPedestrians || null;
  if (!pedestrians && typeof createPedestrianSystem === 'function') {
    try {
      pedestrians = createPedestrianSystem(THREE, world, venues);
    } catch {
      pedestrians = null;
    }
  }
  if (pedestrians?.group) {
    pedestrians.group.visible = graphicsOptions.living;
    scene.add(pedestrians.group);
  }

  let aiTraffic = injectedAiTraffic || null;
  if (!aiTraffic && typeof createAITraffic === 'function') {
    try {
      aiTraffic = createAITraffic(THREE, world, venues);
    } catch {
      aiTraffic = null;
    }
  }
  if (aiTraffic?.group) {
    aiTraffic.group.visible = graphicsOptions.living;
    scene.add(aiTraffic.group);
  }

  // --- Physical Rayleigh/Mie Atmosphere, Volumetric Clouds, God Rays, Flare & Star Field ---
  let atmosphere = injectedAtmosphere || null;
  if (!atmosphere && typeof createAtmosphereAndWater === 'function') {
    try {
      atmosphere = createAtmosphereAndWater(THREE, scene, {
        quality: initialQuality,
        manageFog: true,
        clouds: graphicsOptions.clouds,
        flare: graphicsOptions.bloom,
        timeOfDay: graphicsOptions.timeOfDay,
      });
    } catch {
      atmosphere = null;
    }
  }
  if (atmosphere) {
    if (typeof world?.setLegacySkyVisible === 'function') {
      world.setLegacySkyVisible(false);
    } else if (world?.skyMesh) {
      world.skyMesh.visible = false;
    }
  }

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

  // Dedicated Scene-Level Fill Lighting for Real Earth 3D Mode (active when world.group is hidden!)
  const real3dHemiLight = new THREE.HemisphereLight(0xa8d0ea, 0x6b5c4d, 0.48);
  real3dHemiLight.visible = false;
  const real3dAmbientLight = new THREE.AmbientLight(0x525866, 0.12);
  real3dAmbientLight.visible = false;
  const real3dSunLight = new THREE.DirectionalLight(0xfff1d6, 1.95);
  real3dSunLight.position.set(120, 160, 80);
  real3dSunLight.castShadow = false;
  real3dSunLight.visible = false;
  scene.add(real3dHemiLight, real3dAmbientLight, real3dSunLight, real3dSunLight.target);

  // --- AAA Rendering Pipeline (EffectComposer + CSM + GTAO + Bloom + Grade + SMAA + Bokeh + LightProbe + RectAreaLightUniformsLib) ---
  let aaaPipeline = injectedAaaPipeline || null;
  let aaaPipelineFailed = false;
  if (!aaaPipeline && typeof createAAAPipeline === 'function') {
    try {
      aaaPipeline = createAAAPipeline(THREE, renderer, scene, camera, {
        quality: initialQuality,
        isMobile,
      });
    } catch {
      aaaPipeline = null;
    }
  }
  if (aaaPipeline) {
    try {
      const pipeOpts = typeof aaaPipeline.getOptions === 'function' ? aaaPipeline.getOptions() : null;
      if (pipeOpts && typeof pipeOpts === 'object') {
        graphicsOptions.quality = pipeOpts.quality || initialQuality;
        graphicsOptions.gtao = Boolean(pipeOpts.gtao);
        graphicsOptions.bloom = Boolean(pipeOpts.bloom);
        graphicsOptions.clouds = Boolean(pipeOpts.clouds);
        graphicsOptions.dof = Boolean(pipeOpts.dof);
        graphicsOptions.csm = Boolean(pipeOpts.csm);
        graphicsOptions.grade = Boolean(pipeOpts.grade);
      }
      if (typeof aaaPipeline.syncMaterials === 'function') {
        aaaPipeline.syncMaterials(scene);
      }
    } catch {
      // Keep default options safely
    }
  }

  // Legacy PMREM Fallback Environment ONLY if AAA pipeline or physical sky IBL is unavailable
  const pbrEnvs = !aaaPipeline || !atmosphere ? createSouthwestPbrEnvironments(THREE, renderer) : null;
  if (pbrEnvs) {
    scene.environment = pbrEnvs.dayTexture;
    if ('environmentIntensity' in scene && (!aaaPipeline || aaaPipelineFailed)) {
      scene.environmentIntensity = 0.58;
    }
  }

  // Coordinate fog gracefully with atmosphere-water.js & world-terrain.js
  const worldOwnsFog = Boolean(atmosphere || world?.fog || world?.managesFog || typeof world?.update === 'function');
  let fallbackFog = null;
  if (world?.fog && !atmosphere) {
    scene.fog = world.fog;
  } else if (!worldOwnsFog) {
    fallbackFog = new THREE.FogExp2(0xdcb89b, 0.00052);
    scene.fog = fallbackFog;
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
  const tmpTruckVel = new THREE.Vector3();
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
  const tmpCamFwd = new THREE.Vector3(1, 0, 0);
  const tmpChaseFwd = new THREE.Vector3();
  const tmpChaseRight = new THREE.Vector3();
  const tmpCabEyeWorld = new THREE.Vector3();
  const tmpCabLocalTarget = new THREE.Vector3();
  const tmpCabWorldTarget = new THREE.Vector3();
  const tmpCabCamUp = new THREE.Vector3(0, 1, 0);
  const tmpPlayerWorldPos = new THREE.Vector3();
  const tmpFuelPortWorld = new THREE.Vector3();
  const tmpSkyFogColor = new THREE.Color();
  const tmpClipOrigin = new THREE.Vector3();
  const tmpClipCandidate = new THREE.Vector3();
  const tmpClipResult = new THREE.Vector3();
  const tmpOrbitOffset = new THREE.Vector3();
  const tmpOrbitSpherical = new THREE.Spherical();
  const tmpCenterNdc = new THREE.Vector2(0, 0);
  const tmpStationWorldPos = new THREE.Vector3();
  let real3dClipRatio = 1;

  // Zero-GC reusable state bags for AAA subsystems
  const atmoSunState = { progress: 0, skyT: 0, mile: 0, isIndoors: false, cameraPos: camera.position };
  const venuesEnvState = {
    sunDir: null,
    sunColor: null,
    skyColor: null,
    sunIntensity: 2.0,
    fogColor: null,
    cameraPos: camera.position,
    nightFactor: 0,
  };
  const trafficTruckState = {
    pos: tmpTruckPos,
    position: tmpTruckPos,
    heading: Math.PI / 2,
    speedMph: 0,
    velocity: tmpTruckVel,
  };
  const trafficListenerOpt = { heading: Math.PI / 2, velocity: tmpTruckVel };
  const spatialAudioState = {
    listenerPos: camera.position,
    listenerForward: tmpCamFwd,
    listenerUp: camera.up,
    mile: 0,
    speedMph: 0,
    isNight: false,
    timeOfDay: 'auto',
    radioPlaying: false,
    cameraView: 'chase',
    onFoot: false,
    walkSpeed: 0,
    surface: 'asphalt',
    autoFootsteps: false,
    reverbZone: 'outdoor',
    interiorId: null,
    passingCar: null,
    autoPassBy: true,
  };
  const aaaRenderState = {
    camera,
    cameraView: 'chase',
    inCab: false,
    isIndoors: false,
    isWalking: false,
    speedMph: 0,
    nightFactor: 0,
    time: 0,
    dofFocus: 14,
    focusDistance: 14,
  };
  const interiorZoneResult = { isIndoors: false, reverbZone: 'outdoor', interiorId: null };
  const renderStatsOut = {
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    quality: graphicsOptions.quality,
    worldMode: 'custom',
    realLocationId: 'studio_city',
    realAttribution: DEFAULT_REAL_ATTRIBUTION,
    pedCount: 0,
    trafficCount: 0,
  };

  let iblRefreshCooldown = 0;
  let forceIblRefresh = true;
  let smoothedFps = 60;
  let lastGroundSampleY = 0;
  let hasGroundSampleY = false;
  let curbThumpCooldown = 0;
  let prevSpeedMphForFeel = 0;
  let chaseSpringLag = 0;
  let chaseSpringLagVel = 0;
  let chaseLookAheadLat = 0;
  let roadShakeSmoothY = 0;
  let roadShakeSmoothX = 0;

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  const FOG_COLORS = [
    new THREE.Color(0xe6b599),
    new THREE.Color(0xbad6e0),
    new THREE.Color(0xd98752),
    new THREE.Color(0x1f2238),
  ];

  // --- Audio Engine + 3D HRTF Spatial Audio ---
  const audio = createDesertAudioEngine();
  let spatialAudio = injectedSpatialAudio || null;
  if (!spatialAudio && typeof createSpatialAudio === 'function') {
    try {
      spatialAudio = createSpatialAudio({ muted: true });
    } catch {
      spatialAudio = null;
    }
  }
  let spatialAudioGestureUnlocked = false;
  function unlockSpatialAudioOnGesture() {
    if (spatialAudioGestureUnlocked || !spatialAudio) return;
    spatialAudioGestureUnlocked = true;
    try {
      if (typeof spatialAudio.unlock === 'function') {
        spatialAudio.unlock();
      }
      if (typeof spatialAudio.setMuted === 'function') {
        spatialAudio.setMuted(!audio.isEnabled());
      }
    } catch {}
  }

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

  // --- World Partition Distance Streaming Registry (Zero-GC per-frame visibility culling!) ---
  const studioCitySample = sampleWorldAtMile(Math.min(3.0, totalMiles * 0.05));
  const studioCityOriginX = studioCitySample.pos.x;
  const studioCityOriginZ = studioCitySample.pos.z;
  const studioCityGroup =
    world?.studioCityGroup ||
    world?.group?.getObjectByName?.('StudioCityCorridor') ||
    null;

  // Map each of the 5 gas station child groups to its world anchor for strict <= 360m camera culling
  const stationPartitionChunks = [];
  if (stations?.group) {
    const sgMap = stations.stationGroups;
    const anchors = Array.isArray(stations.stationAnchors) ? stations.stationAnchors : [];
    const seenObjs = new Set();

    const registerStationChunk = (id, obj, fallbackX, fallbackZ) => {
      if (!obj || seenObjs.has(obj)) return;
      seenObjs.add(obj);
      const normId = normalizeStationKey(id) || id || obj.name || `station_${stationPartitionChunks.length}`;
      const matchAnchor =
        anchors.find((a) => a && (a.id === id || normalizeStationKey(a.id) === normId)) ||
        stationPads.find((p) => p && (p.id === id || normalizeStationKey(p.id) === normId)) ||
        null;
      let cx = Number.isFinite(matchAnchor?.x) ? matchAnchor.x : fallbackX;
      let cz = Number.isFinite(matchAnchor?.z) ? matchAnchor.z : fallbackZ;
      if (!Number.isFinite(cx) || !Number.isFinite(cz)) {
        obj.updateMatrixWorld(true);
        obj.getWorldPosition(tmpStationWorldPos);
        cx = tmpStationWorldPos.x;
        cz = tmpStationWorldPos.z;
      }
      stationPartitionChunks.push({ id: normId, obj, x: cx, z: cz });
    };

    if (sgMap && typeof sgMap === 'object') {
      if (sgMap instanceof Map) {
        sgMap.forEach((obj, id) => registerStationChunk(id, obj, NaN, NaN));
      } else {
        Object.keys(sgMap).forEach((id) => registerStationChunk(id, sgMap[id], NaN, NaN));
      }
    }
    if (Array.isArray(stations.group.children)) {
      for (let i = 0; i < stations.group.children.length; i++) {
        const child = stations.group.children[i];
        if (!child || seenObjs.has(child)) continue;
        const padHint = stationPads[i] || anchors[i] || null;
        registerStationChunk(
          child.userData?.stationId || child.name || padHint?.id || `station_${i}`,
          child,
          Number.isFinite(padHint?.x) ? padHint.x : child.position?.x,
          Number.isFinite(padHint?.z) ? padHint.z : child.position?.z
        );
      }
    }
  }

  let worldPartitionPhoenixVisible = true;
  let worldPartitionAnyStationVisible = true;

  function updateWorldPartitionCulling(camX, camZ) {
    if (worldMode === 'real3d') return;
    const cx = Number.isFinite(camX) ? camX : camera.position.x;
    const cz = Number.isFinite(camZ) ? camZ : camera.position.z;

    const distToPhoenix = Math.hypot(cx - hubOrigin.x, cz - hubOrigin.z);
    const distToStudioCity = Math.hypot(cx - studioCityOriginX, cz - studioCityOriginZ);

    // 1. Phoenix Hub Partition (> 480m hides 2,373+ Phoenix exterior & interior meshes!)
    const showPhoenix = distToPhoenix <= 480;
    worldPartitionPhoenixVisible = showPhoenix;
    if (venues?.group) venues.group.visible = showPhoenix;
    if (venueInteriors?.group) venueInteriors.group.visible = showPhoenix;

    // 2. Studio City Partition (hidden when inside Phoenix < 350m OR far down desert corridor!)
    if (studioCityGroup) {
      studioCityGroup.visible =
        distToPhoenix >= 350 && (state.mode === 'overview' || distToStudioCity <= 850);
    }

    // 3. Per-Station Partition (strict <= 360m from active camera, hidden in Phoenix < 350m!)
    let anyStationVis = false;
    if (stationPartitionChunks.length > 0) {
      for (let i = 0; i < stationPartitionChunks.length; i++) {
        const ch = stationPartitionChunks[i];
        const d = Math.hypot(cx - ch.x, cz - ch.z);
        const vis = distToPhoenix >= 350 && d <= 360;
        ch.obj.visible = vis;
        if (vis) anyStationVis = true;
      }
      if (stations?.group) stations.group.visible = anyStationVis;
    } else if (stations?.group) {
      anyStationVis = distToPhoenix >= 350;
      stations.group.visible = anyStationVis;
    }
    worldPartitionAnyStationVisible = anyStationVis;

    // 4. Engine Bay & Cab Interior strict visibility guards
    if (engineBay?.group) {
      engineBay.group.visible = Boolean(
        state.hoodOpen || state.cameraView === 'engine' || engineBayHideTimer > 0
      );
    }
    if (cab?.group) {
      cab.group.visible = state.cameraView === 'cab';
    }
  }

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

  function getGroundYSafe(x, z, fallbackY = 0, allowLargeSnap = false) {
    const safeFallback = Number.isFinite(fallbackY) ? fallbackY : 0;
    if (worldMode === 'real3d') {
      if (google3d && typeof google3d.sampleTileGroundY === 'function' && google3d.isActive?.()) {
        const y = google3d.sampleTileGroundY(x, z, safeFallback);
        if (Number.isFinite(y)) {
          if (allowLargeSnap) {
            // P0-R3D-2: Accept any finite calibrated street height (safe sanity bounds [-160, +160]) so large LOD-0 -> fine-tile jumps snap cleanly
            return clamp(y, -160, 160);
          }
          // Guard against transient streaming voids or sudden building-roof spikes
          return clamp(y, safeFallback - 10.0, safeFallback + 5.5);
        }
      }
      return safeFallback;
    }
    if (typeof world?.getGroundY === 'function') {
      const y = world.getGroundY(x, z);
      if (Number.isFinite(y)) return y;
    }
    const near = findNearestSplineSample(x, z);
    return Number.isFinite(near.y) ? near.y : safeFallback;
  }

  function getSurfaceTypeSafe(x, z) {
    if (worldMode === 'real3d') {
      return 'asphalt';
    }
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
   * Zero-GC detector for whether player/truck is inside a walk-in C-store, garage, atrium, or hotel/bar lounge.
   * Drives HDR eye-adaptation exposure, outdoor sky occlusion, and 3D spatial reverb zones.
   */
  function detectInteriorZone(px, pz) {
    interiorZoneResult.isIndoors = false;
    interiorZoneResult.reverbZone = 'outdoor';
    interiorZoneResult.interiorId = null;

    if (worldMode === 'real3d' || !Number.isFinite(px) || !Number.isFinite(pz)) {
      return interiorZoneResult;
    }

    // 1. Check all 7 Phoenix venue interiors (Central Station Garage, PCC Atrium, Sonesta, HIE, Cornish, Valley Bar, Rally III)
    if (venueAnchors && isInsidePhoenixCampus(px, pz, 24)) {
      const keysArr = Object.keys(venueAnchors);
      for (let i = 0; i < keysArr.length; i++) {
        const key = keysArr[i];
        const a = venueAnchors[key];
        if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.z)) continue;
        const dx = px - a.x;
        const dz = pz - a.z;
        const w = Number(a.width) || 14;
        const d = Number(a.depth) || 12;
        if (Math.abs(dx) > w + d || Math.abs(dz) > w + d) continue;
        const rot = Number(a.rotY) || 0;
        const cosR = Math.cos(-rot);
        const sinR = Math.sin(-rot);
        const lx = dx * cosR + dz * sinR;
        const lz = -dx * sinR + dz * cosR;
        if (Math.abs(lx) <= w * 0.52 && Math.abs(lz) <= d * 0.52) {
          interiorZoneResult.isIndoors = true;
          interiorZoneResult.interiorId = key;
          if (key === 'garage') {
            interiorZoneResult.reverbZone = 'garage';
          } else if (key === 'pcc') {
            interiorZoneResult.reverbZone = 'cstore';
          } else {
            interiorZoneResult.reverbZone = 'lounge';
          }
          return interiorZoneResult;
        }
      }
    }

    // 2. Check gas station walk-in C-store buildings on station pads (local -X rear store footprint)
    for (let i = 0; i < stationPads.length; i++) {
      const pad = stationPads[i];
      if (!pad || !Number.isFinite(pad.x) || !Number.isFinite(pad.z)) continue;
      const dx = px - pad.x;
      const dz = pz - pad.z;
      if (dx * dx + dz * dz > 55 * 55) continue;
      const rot = Number.isFinite(pad.heading) ? pad.heading : Math.PI * 0.5;
      const cosR = Math.cos(-rot);
      const sinR = Math.sin(-rot);
      const lx = dx * cosR + dz * sinR;
      const lz = -dx * sinR + dz * cosR;
      const isCstore = pad.id === 'quartzsite' || pad.id === 'coachella' || pad.id === 'pilot_e15';
      if (isCstore && lx >= -24.5 && lx <= -6.6 && Math.abs(lz) <= 11.2) {
        interiorZoneResult.isIndoors = true;
        interiorZoneResult.reverbZone = 'cstore';
        interiorZoneResult.interiorId = pad.id;
        return interiorZoneResult;
      }
    }

    return interiorZoneResult;
  }

  /**
   * Computes crisp GTA-6 Location Title Card strings for current world position.
   */
  function resolveCurrentLocation(px, pz, mile) {
    if (worldMode === 'real3d') {
      const loc = resolveRealLocationRecord(realLocationId, realLocationsList);
      const latStr = Number.isFinite(loc.lat) ? `${loc.lat.toFixed(4)}°N` : '';
      const lonStr = Number.isFinite(loc.lon) ? `${Math.abs(loc.lon).toFixed(4)}°W` : '';
      const coordTxt = latStr && lonStr ? `${latStr}, ${lonStr} · ` : '';
      return {
        kicker: `LIVE GOOGLE EARTH 3D · ${loc.tag || 'PHOTOREALISTIC TILES'}`,
        title: (loc.name || loc.id || 'Real Earth 3D').toUpperCase(),
        sub: `${coordTxt}Photorealistic 3D Tiles`,
      };
    }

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
    fuelDoorOpen: false,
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
  let chaseYawOffset = 0;
  let chasePitchOffset = 0;
  let chaseOrbitIdleTimer = 0;
  let pointerLocked = false;
  let webglContextLost = false;
  let lastDriverVisible = null;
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

  // Interactive Pay & Pump Terminal Session State (tracks authorization, discounts & live receipt)
  const pumpSession = {
    terminalOpen: false,
    stationId: null,
    pumpId: null,
    pumpNum: null,
    brand: null,
    authorized: false,
    useLovesApp: false,
    useCostcoCard: false,
    usePayPal5: false,
    regularPrice: 3.099,
    pumpPrice: 3.099,
    cashbackRate: 0,
    sessionGallons: 0,
    mode: null,
  };

  // Real-time 3D Fuel Pump Animation State (drives BOTH fuel gauge AND 3D dispenser LCD/hose!)
  const fuelAnim = {
    active: false,
    elapsed: 0,
    duration: 1.6,
    fromGal: START_FUEL_GAL,
    toGal: START_FUEL_GAL,
    addGal: 0,
    lastDeltaGal: 0,
    sessionStartGal: 0,
    unitPrice: 3.099,
    cashbackRate: 0,
    stationId: null,
    pumpId: null,
    mode: 'splash',
    physicalPump: false,
    isTerminalSession: false,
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
  function updateTruckGroundingAndTransform(dt, immediate = false, allowLargeSnap = immediate) {
    const fx = Math.sin(state.truckHeading);
    const fz = Math.cos(state.truckHeading);
    const lx = Math.cos(state.truckHeading);
    const lz = -Math.sin(state.truckHeading);

    const x = state.truckX;
    const z = state.truckZ;
    const inReal3d = worldMode === 'real3d';
    const useLargeSnap = Boolean(inReal3d && (immediate || allowLargeSnap));
    const snap = Boolean(immediate || useLargeSnap);

    const yC = getGroundYSafe(x, z, useLargeSnap ? 0 : state.truckY, useLargeSnap);
    const yFL = getGroundYSafe(x + fx * FRONT_AXLE_OFFSET + lx * TRACK_HALF, z + fz * FRONT_AXLE_OFFSET + lz * TRACK_HALF, yC, false);
    const yFR = getGroundYSafe(x + fx * FRONT_AXLE_OFFSET - lx * TRACK_HALF, z + fz * FRONT_AXLE_OFFSET - lz * TRACK_HALF, yC, false);
    const yRL = getGroundYSafe(x + fx * REAR_AXLE_OFFSET + lx * TRACK_HALF, z + fz * REAR_AXLE_OFFSET + lz * TRACK_HALF, yC, false);
    const yRR = getGroundYSafe(x + fx * REAR_AXLE_OFFSET - lx * TRACK_HALF, z + fz * REAR_AXLE_OFFSET - lz * TRACK_HALF, yC, false);

    const yAvg = 0.25 * (yFL + yFR + yRL + yRR);
    const targetY = Math.max(yAvg, yC - 0.03);

    const yFront = 0.5 * (yFL + yFR);
    const yRear = 0.5 * (yRL + yRR);
    const yLeft = 0.5 * (yFL + yRL);
    const yRight = 0.5 * (yFR + yRR);

    const pitchLimit = inReal3d ? 0.26 : 0.36;
    const rollLimit = inReal3d ? 0.22 : 0.28;
    const targetPitch = clamp(Math.atan2(yFront - yRear, WHEEL_BASE), -pitchLimit, pitchLimit);
    const targetRoll = clamp(Math.atan2(yLeft - yRight, TRACK_HALF * 2), -rollLimit, rollLimit);

    // Trigger tactile suspension curb/ramp thump on sudden vertical elevation steps while driving
    if (curbThumpCooldown > 0) {
      curbThumpCooldown = Math.max(0, curbThumpCooldown - dt);
    }
    if (!snap && hasGroundSampleY && state.mode !== 'walk' && Math.abs(state.speedMph) > 4.0) {
      const dyStep = Math.abs(targetY - lastGroundSampleY);
      const pitchDelta = Math.abs(targetPitch - state.pitchRad);
      if ((dyStep > 0.14 || pitchDelta > 0.085) && curbThumpCooldown <= 0) {
        const speedWeight = clamp(Math.abs(state.speedMph) / 38, 0.35, 1.0);
        const bumpIntensity = clamp((dyStep * 2.4 + pitchDelta * 3.0) * speedWeight, 0.25, 1.0);
        if (spatialAudio && typeof spatialAudio.playCurbThump === 'function') {
          spatialAudio.playCurbThump(bumpIntensity);
        }
        curbThumpCooldown = 0.32;
      }
    }
    lastGroundSampleY = targetY;
    hasGroundSampleY = true;

    if (snap) {
      state.truckY = targetY;
      state.pitchRad = targetPitch;
      state.rollRad = targetRoll;
    } else {
      const yRate = inReal3d ? 14 : 24;
      const angRate = inReal3d ? 11 : 16;
      state.truckY = lerp(state.truckY, targetY, dampFactor(yRate, dt));
      state.pitchRad = lerp(state.pitchRad, targetPitch, dampFactor(angRate, dt));
      state.rollRad = lerp(state.rollRad, targetRoll, dampFactor(angRate, dt));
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
    if (worldMode === 'real3d' || colliders.length === 0) return false;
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
    if (worldMode === 'real3d' || colliders.length === 0) return false;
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
    if (worldMode === 'real3d' || colliders.length === 0) return false;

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
    const checkBuildings = worldMode !== 'real3d';

    for (let iter = 0; iter < 2; iter++) {
      if (checkBuildings) {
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

  // --- Corridor & Phoenix Campus Soft Boundary (or Radial Neighborhood Boundary in Real Earth 3D) ---
  function enforceWorldSoftBoundary(dt, nearest) {
    if (worldMode === 'real3d') {
      const dist = Math.hypot(state.truckX, state.truckZ);
      if (dist > REAL3D_SOFT_RADIUS) {
        const inX = -state.truckX / (dist || 1);
        const inZ = -state.truckZ / (dist || 1);
        const over = clamp((dist - REAL3D_SOFT_RADIUS) / (REAL3D_HARD_RADIUS - REAL3D_SOFT_RADIUS), 0, 1);
        const fx = Math.sin(state.truckHeading);
        const fz = Math.cos(state.truckHeading);
        const outwardDot = -(fx * inX + fz * inZ);
        if (outwardDot > 0 && Math.abs(state.speedMph) > 0.5) {
          state.speedMph *= 1 - over * 0.65 * dt;
        }
        if (dist > REAL3D_HARD_RADIUS) {
          const clampDist = dist - REAL3D_HARD_RADIUS;
          state.truckX += inX * clampDist;
          state.truckZ += inZ * clampDist;
          if (outwardDot * Math.sign(state.speedMph) > 0) {
            state.speedMph *= 0.4;
          }
        }
        state.speedMps = state.speedMph * MPH_TO_MPS;
      }
      return;
    }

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
    if (worldMode === 'real3d') {
      state.activeStop = null;
      if (forceEmit || lastReportedStopKey !== null) {
        lastReportedStopKey = null;
        if (typeof onPitStop === 'function') {
          onPitStop(null);
        }
      }
      return;
    }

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

    // Kill the driver clone: empty driver seat whenever Jake steps out on foot!
    const wantDriverVisible = !inWalk;
    if (wantDriverVisible !== lastDriverVisible) {
      lastDriverVisible = wantDriverVisible;
      if (typeof truck?.applySpec === 'function') {
        truck.applySpec({ driverVisible: wantDriverVisible });
      }
    }

    if (engineBay?.group) {
      if (state.hoodOpen || inEngine) {
        engineBay.group.visible = true;
        engineBayHideTimer = 0;
      } else if (engineBayHideTimer <= 0) {
        engineBay.group.visible = false;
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

    const inChase = state.cameraView === 'chase' && !inWalk && !inCab && !inEngine;
    if (!inCab && !inWalk && !inEngine && !inChase) {
      camera.up.set(0, 1, 0);
      pointerDrag.active = false;
      if (canvas?.style) canvas.style.cursor = '';
    } else if (canvas?.style && !canvas.style.cursor) {
      canvas.style.cursor = 'grab';
    }
  }

  function syncPbrEnvironmentForNight(isNight) {
    // When AAA Pipeline owns live PMREM/SH IBL & environmentIntensity, NEVER clobber scene.environmentIntensity
    if (aaaPipeline && !aaaPipelineFailed) return;
    if (!pbrEnvs) return;
    const nextTex = isNight ? pbrEnvs.twilightTexture : pbrEnvs.dayTexture;
    if (scene.environment !== nextTex) {
      scene.environment = nextTex;
    }
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = isNight ? 0.46 : 0.58;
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
    if (worldMode !== 'real3d') {
      updateWorldPartitionCulling(camera.position.x, camera.position.z);
    }
  }

  /**
   * P0-3: Real Earth 3D Camera Occlusion Pull-In against live Photorealistic 3D Tiles.
   * Defensively supports BOTH in-place mutation of `desiredCamPos` AND a returned Vector3/{x,y,z}.
   * Instant wall-safe pull-in prevents clipping inside photogrammetry walls; smooth ease-out avoids pop.
   */
  function applyReal3DCameraClip(originPos, desiredPos, dt = 0.016, immediate = false) {
    if (
      worldMode !== 'real3d' ||
      !google3d ||
      typeof google3d.clipCameraToTiles !== 'function'
    ) {
      real3dClipRatio = 1;
      return false;
    }
    const unoccludedDist = originPos.distanceTo(desiredPos);
    if (!Number.isFinite(unoccludedDist) || unoccludedDist < 0.35) {
      real3dClipRatio = 1;
      return false;
    }

    tmpClipOrigin.copy(originPos);
    tmpClipCandidate.copy(desiredPos);

    let clippedVec = tmpClipCandidate;
    try {
      const res = google3d.clipCameraToTiles(tmpClipOrigin, tmpClipCandidate);
      if (
        res &&
        typeof res === 'object' &&
        Number.isFinite(res.x) &&
        Number.isFinite(res.y) &&
        Number.isFinite(res.z)
      ) {
        clippedVec = tmpClipResult.set(res.x, res.y, res.z);
      }
    } catch {
      return false;
    }

    if (
      !Number.isFinite(clippedVec.x) ||
      !Number.isFinite(clippedVec.y) ||
      !Number.isFinite(clippedVec.z)
    ) {
      return false;
    }

    const movedSq = clippedVec.distanceToSquared(desiredPos);
    if (immediate) {
      if (movedSq > 1e-4) {
        desiredPos.copy(clippedVec);
        return true;
      }
      return false;
    }

    if (movedSq > 1e-4) {
      const clippedDist = originPos.distanceTo(clippedVec);
      const targetRatio = clamp(clippedDist / unoccludedDist, 0.08, 1);
      if (targetRatio >= 0.995) {
        desiredPos.copy(clippedVec);
        real3dClipRatio = targetRatio;
        return true;
      }
      if (targetRatio <= real3dClipRatio) {
        // Pull in immediately so the camera never penetrates a photogrammetry building wall
        real3dClipRatio = targetRatio;
        desiredPos.copy(clippedVec);
      } else {
        // Smoothly ease back out as wall recedes, strictly bounded by wall clearance
        real3dClipRatio = Math.min(targetRatio, lerp(real3dClipRatio, targetRatio, dampFactor(6.5, dt)));
        if (targetRatio - real3dClipRatio < 0.01) {
          real3dClipRatio = targetRatio;
          desiredPos.copy(clippedVec);
        } else {
          const blend = clamp(real3dClipRatio / Math.max(1e-4, targetRatio), 0, 1);
          desiredPos.lerpVectors(originPos, clippedVec, blend);
        }
      }
      return true;
    }

    if (real3dClipRatio < 0.999) {
      real3dClipRatio = lerp(real3dClipRatio, 1, dampFactor(6.0, dt));
      if (real3dClipRatio > 0.995) real3dClipRatio = 1;
      desiredPos.lerpVectors(originPos, desiredPos, real3dClipRatio);
    } else {
      real3dClipRatio = 1;
    }
    return false;
  }

  function snapDrivingCameraToTruck() {
    chaseHeading = state.truckHeading;
    chaseYawOffset = 0;
    chasePitchOffset = 0;
    chaseOrbitIdleTimer = 0;
    const fx = Math.sin(state.truckHeading);
    const fz = Math.cos(state.truckHeading);
    const rx = -Math.cos(state.truckHeading);
    const rz = Math.sin(state.truckHeading);

    if (state.mode === 'walk' || state.cameraView === 'walk') {
      real3dClipRatio = 1;
      updateWalkCameraImmediate();
    } else if (state.cameraView === 'cab') {
      real3dClipRatio = 1;
      if (truck?.group) truck.group.updateMatrixWorld(true);
      updateCabCameraImmediate();
    } else if (state.cameraView === 'hood') {
      real3dClipRatio = 1;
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
      if (worldMode === 'real3d') {
        tmpDesiredLook.set(tmpTruckPos.x, tmpTruckPos.y + 1.85, tmpTruckPos.z);
        applyReal3DCameraClip(tmpDesiredLook, camera.position, 0.016, true);
      }
      tmpCurrentLook.set(tmpTruckPos.x + fx * 14, tmpTruckPos.y + 1.0, tmpTruckPos.z + fz * 14);
      camera.lookAt(tmpCurrentLook);
    } else if (state.cameraView === 'orbit' && controls) {
      const pose = getTruckOrbitPose();
      camera.up.set(0, 1, 0);
      camera.position.copy(pose.camPos);
      controls.target.copy(pose.target);
      if (worldMode === 'real3d') {
        applyReal3DCameraClip(controls.target, camera.position, 0.016, true);
      }
      controls.update();
    } else {
      camera.up.set(0, 1, 0);
      const camX = tmpTruckPos.x - fx * 10.6;
      const camZ = tmpTruckPos.z - fz * 10.6;
      const groundCamY = getGroundYSafe(camX, camZ, tmpTruckPos.y);
      camera.position.set(camX, Math.max(tmpTruckPos.y + 4.1, groundCamY + 2.2), camZ);
      if (worldMode === 'real3d') {
        tmpDesiredLook.set(tmpTruckPos.x, tmpTruckPos.y + 1.85, tmpTruckPos.z);
        applyReal3DCameraClip(tmpDesiredLook, camera.position, 0.016, true);
      }
      tmpCurrentLook.set(tmpTruckPos.x + fx * 8.2, tmpTruckPos.y + 1.5, tmpTruckPos.z + fz * 8.2);
      camera.lookAt(tmpCurrentLook);
    }
    if (worldMode !== 'real3d') {
      updateWorldPartitionCulling(camera.position.x, camera.position.z);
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
    const wasWalking = state.mode === 'walk';

    if (wantWalk) {
      if (!wasWalking && spatialAudio && typeof spatialAudio.playDoorThunk === 'function') {
        spatialAudio.playDoorThunk(true);
      }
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

      // Immediately hide in-cab driver figure when Jake steps out of the F-150!
      lastDriverVisible = false;
      if (typeof truck?.applySpec === 'function') {
        truck.applySpec({ driverVisible: false });
      }

      syncViewVisualState();
      camera.fov = 66;
      camera.updateProjectionMatrix();
      updateWalkCameraImmediate();
      evaluateWalkInteractables(true);
      emitHudUpdate();
      return true;
    }

    if (wasWalking && spatialAudio && typeof spatialAudio.playDoorThunk === 'function') {
      spatialAudio.playDoorThunk(false);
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
    // Restore driver in cab when stepping back into the F-150!
    lastDriverVisible = true;
    if (typeof truck?.applySpec === 'function') {
      truck.applySpec({ driverVisible: true });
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

  // --- Articulated F-150 Fuel Door & Interactive GTA Pay-at-Pump Terminal API ---
  function openTruckFuelDoor(open) {
    const nextOpen = typeof open === 'boolean' ? open : !state.fuelDoorOpen;
    const changed = state.fuelDoorOpen !== nextOpen;
    state.fuelDoorOpen = nextOpen;
    if (typeof truck?.setFuelDoorOpen === 'function') {
      truck.setFuelDoorOpen(nextOpen);
    }
    if (changed) {
      audio.playFuelDoorLatch(nextOpen);
      if (state.mode === 'walk') {
        evaluateWalkInteractables(true);
      }
      emitHudUpdate();
    }
    return state.fuelDoorOpen;
  }

  function isTruckFuelDoorOpen() {
    if (typeof truck?.isFuelDoorOpen === 'function') {
      return Boolean(truck.isFuelDoorOpen());
    }
    return Boolean(state.fuelDoorOpen);
  }

  function resolveStationMeta(stationIdHint) {
    const norm = normalizeStationKey(stationIdHint);
    if (norm && STATION_TERMINAL_CATALOG[norm]) {
      return STATION_TERMINAL_CATALOG[norm];
    }
    // Fallback: pick closest station pad to player/truck
    const px = state.mode === 'walk' ? state.walkX : state.truckX;
    const pz = state.mode === 'walk' ? state.walkZ : state.truckZ;
    let bestPad = null;
    let bestDist = Infinity;
    for (let i = 0; i < stationPads.length; i++) {
      const p = stationPads[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      const d = Math.hypot(px - p.x, pz - p.z);
      if (d < bestDist) {
        bestDist = d;
        bestPad = p;
      }
    }
    const padKey = normalizeStationKey(bestPad?.id);
    if (padKey && STATION_TERMINAL_CATALOG[padKey]) {
      return STATION_TERMINAL_CATALOG[padKey];
    }
    return STATION_TERMINAL_CATALOG.quartzsite;
  }

  function computeTargetSplashForStation(meta) {
    const spaceInTank = Math.max(0, state.tankCap - state.fuelGal);
    if (!meta || meta.isE15Trap || spaceInTank <= 0.1) return 0;
    const matchStop =
      pitStopZones.find((z) => normalizeStationKey(z.id) === meta.stationId) ||
      gasStops.find((g) => normalizeStationKey(g.id) === meta.stationId) ||
      null;
    if (matchStop) {
      const rec = computeStopRecommendation(matchStop, state.mile, state.fuelGal, true);
      if (rec && Number.isFinite(rec.gallons) && rec.gallons > 0) {
        return round1(Math.min(spaceInTank, rec.gallons));
      }
    }
    if (meta.stationId === 'quartzsite') return round1(spaceInTank);
    return round1(clamp(meta.defaultSplash || 10.0, 1.0, spaceInTank));
  }

  function buildPumpReceipt(gallons, pumpPrice, cashbackRate = PAYPAL_CASHBACK_RATE) {
    const g = Math.max(0, round3(Number(gallons) || 0));
    const unit = Number.isFinite(pumpPrice) ? round3(pumpPrice) : 3.099;
    const cbRate = clamp(Number(cashbackRate) || 0, 0, 0.25);
    const pumpTotal = round2(g * unit);
    const cashback5 = round2(pumpTotal * cbRate);
    const netTotal = round2(Math.max(0, pumpTotal - cashback5));
    const savedVsLa = round2(Math.max(0, g * LA_METRO_REG87_PRICE - netTotal));
    return {
      gallons: round2(g),
      gallonsPrecise: g,
      pumpPrice: unit,
      pumpTotal,
      cashback5,
      netTotal,
      savedVsLa,
    };
  }

  function findNearestStationPump(stationId, refWorldPos = null) {
    const normId = normalizeStationKey(stationId);
    if (!normId || !Array.isArray(worldInteractables) || worldInteractables.length === 0) {
      return null;
    }
    const ref = refWorldPos || getTruckFuelPortWorldPos(tmpFuelPortWorld);
    let best = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < worldInteractables.length; i++) {
      const it = worldInteractables[i];
      if (!it || normalizeStationKey(it.stationId) !== normId) continue;
      const isPumpKind =
        it.kind === 'pump' ||
        it.kind === 'fuel_pump' ||
        it.kind === 'costco_pump' ||
        it.kind === 'pump_e15_warning' ||
        it.action === 'refuel_pump' ||
        it.action === 'warn_e15' ||
        Boolean(it.pumpId);
      if (!isPumpKind) continue;
      const px = Number.isFinite(it.pumpWorldPos?.x) ? it.pumpWorldPos.x : it.x;
      const pz = Number.isFinite(it.pumpWorldPos?.z) ? it.pumpWorldPos.z : it.z;
      if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
      const dx = px - ref.x;
      const dz = pz - ref.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = it;
      }
    }
    if (!best) return null;
    return {
      pumpId: best.pumpId || best.id || null,
      pumpNum: Number.isFinite(best.pumpNum) ? best.pumpNum : null,
    };
  }

  function buildPumpTerminalInfo(stationIdHint, pumpId = null, pumpNum = null) {
    const meta = resolveStationMeta(stationIdHint);
    const lovesApplied = meta.brand === 'loves' && state.lovesAppActive;
    const effectivePrice = lovesApplied
      ? round3(meta.regularPrice - LOVES_APP_DISCOUNT)
      : meta.regularPrice;

    let resolvedPumpId = pumpId || null;
    let resolvedPumpNum = Number.isFinite(pumpNum) ? pumpNum : null;
    if (!resolvedPumpId) {
      const nearest = findNearestStationPump(meta.stationId, getTruckFuelPortWorldPos(tmpFuelPortWorld));
      if (nearest) {
        resolvedPumpId = nearest.pumpId;
        if (resolvedPumpNum === null && nearest.pumpNum !== null) {
          resolvedPumpNum = nearest.pumpNum;
        }
      }
    }

    const targetSplash = computeTargetSplashForStation(meta);
    return {
      stationId: meta.stationId,
      stationName: meta.stationName,
      brand: meta.brand,
      pumpId: resolvedPumpId,
      pumpNum: resolvedPumpNum,
      regularPrice: meta.regularPrice,
      lovesDiscountedPrice: meta.lovesDiscountedPrice,
      effectivePrice,
      lovesAppActive: Boolean(state.lovesAppActive),
      costcoCardActive: Boolean(pumpSession.useCostcoCard && pumpSession.stationId === meta.stationId),
      usePayPal5: Boolean(pumpSession.usePayPal5),
      isE15Trap: Boolean(meta.isE15Trap),
      fuelGal: round2(state.fuelGal),
      tankCap: state.tankCap,
      targetSplash,
      fuelDoorOpen: isTruckFuelDoorOpen(),
      authorized: Boolean(pumpSession.authorized && pumpSession.stationId === meta.stationId),
    };
  }

  function openPumpTerminal(stationIdOrOpts = null, pumpIdArg = null) {
    exitPointerLock();
    const opts =
      stationIdOrOpts && typeof stationIdOrOpts === 'object'
        ? stationIdOrOpts
        : { stationId: stationIdOrOpts, pumpId: pumpIdArg };
    const meta = resolveStationMeta(opts.stationId || state.activeStop?.id);

    // P1-PUMP-PAYPAL fix: Reset session toggles cleanly on any fresh terminal open so PayPal 5% starts OFF
    // and tapping "Tap PayPal Debit (5% Cashback)" activates the 5% discount on click #1!
    if (!pumpSession.terminalOpen || pumpSession.stationId !== meta.stationId) {
      pumpSession.authorized = false;
      pumpSession.sessionGallons = 0;
      pumpSession.useCostcoCard = false;
      pumpSession.usePayPal5 = false;
      pumpSession.cashbackRate = 0;
      pumpSession.pumpId = null;
      pumpSession.pumpNum = null;
    }

    const info = buildPumpTerminalInfo(meta.stationId, opts.pumpId || pumpIdArg || null, opts.pumpNum);

    pumpSession.terminalOpen = true;
    pumpSession.stationId = info.stationId;
    pumpSession.pumpId = info.pumpId;
    pumpSession.pumpNum = info.pumpNum;
    pumpSession.brand = info.brand;
    pumpSession.regularPrice = info.regularPrice;
    pumpSession.pumpPrice = info.effectivePrice;

    if (info.isE15Trap) {
      audio.playWarningBeep();
      if (typeof stations?.startPumping === 'function') {
        try {
          stations.startPumping('pilot_e15', getTruckFuelPortWorldPos(tmpFuelPortWorld), info.pumpId || null);
        } catch {}
      }
    }

    if (typeof onOpenPumpTerminal === 'function') {
      onOpenPumpTerminal(info);
    }
    emitHudUpdate();
    return info;
  }

  function payAtPump({
    stationId = null,
    pumpId = null,
    useLovesApp = false,
    useCostcoCard = false,
    usePayPal5,
  } = {}) {
    const meta = resolveStationMeta(stationId || pumpSession.stationId || state.activeStop?.id);
    let resolvedPumpId = pumpId || (pumpSession.stationId === meta.stationId ? pumpSession.pumpId : null) || null;
    let resolvedPumpNum = pumpSession.stationId === meta.stationId ? pumpSession.pumpNum : null;
    if (!resolvedPumpId) {
      const nearest = findNearestStationPump(meta.stationId, getTruckFuelPortWorldPos(tmpFuelPortWorld));
      if (nearest) {
        resolvedPumpId = nearest.pumpId;
        if (resolvedPumpNum === null && nearest.pumpNum !== null) resolvedPumpNum = nearest.pumpNum;
      }
    }

    if (meta.isE15Trap) {
      audio.playWarningBeep();
      if (typeof stations?.startPumping === 'function') {
        try {
          stations.startPumping('pilot_e15', getTruckFuelPortWorldPos(tmpFuelPortWorld), resolvedPumpId || null);
        } catch {}
      }
      return {
        ok: false,
        blocked: true,
        authorized: false,
        isE15Trap: true,
        reason: 'E15_WARNING',
        stationId: meta.stationId,
        stationName: meta.stationName,
        brand: meta.brand,
        pumpId: resolvedPumpId,
        pumpNum: resolvedPumpNum,
        message:
          "DO NOT PUMP [E15] (15% Ethanol) in 2009 F-150! Drive across Exit 17 to Love's #286 for pure Regular 87!",
      };
    }

    const applyLoves = meta.brand === 'loves' && (Boolean(useLovesApp) || state.lovesAppActive);
    if (meta.brand === 'loves' && useLovesApp) {
      state.lovesAppActive = true;
      if (typeof stations?.activateLovesApp === 'function') {
        try {
          stations.activateLovesApp(meta.stationId);
        } catch {}
      }
    }

    const pumpPrice = applyLoves
      ? round3(meta.regularPrice - LOVES_APP_DISCOUNT)
      : meta.regularPrice;
    const payPalEnabled = typeof usePayPal5 === 'boolean' ? usePayPal5 : Boolean(pumpSession.usePayPal5);
    const cashbackRate = payPalEnabled ? PAYPAL_CASHBACK_RATE : 0;
    const netPrice = round3(pumpPrice * (1 - cashbackRate));

    if (pumpSession.stationId !== meta.stationId || !pumpSession.authorized) {
      pumpSession.sessionGallons = 0;
    }
    pumpSession.terminalOpen = true;
    pumpSession.stationId = meta.stationId;
    pumpSession.pumpId = resolvedPumpId;
    pumpSession.pumpNum = resolvedPumpNum;
    pumpSession.brand = meta.brand;
    pumpSession.authorized = true;
    pumpSession.useLovesApp = applyLoves;
    pumpSession.useCostcoCard = meta.brand === 'costco' ? Boolean(useCostcoCard || pumpSession.useCostcoCard) : false;
    pumpSession.usePayPal5 = payPalEnabled;
    pumpSession.regularPrice = meta.regularPrice;
    pumpSession.pumpPrice = pumpPrice;
    pumpSession.cashbackRate = cashbackRate;

    // Immediately sync unit price on the 3D dispenser LCD
    if (typeof stations?.updatePumpReadout === 'function') {
      try {
        stations.updatePumpReadout(
          meta.stationId,
          pumpSession.sessionGallons,
          pumpSession.sessionGallons * pumpPrice,
          pumpPrice
        );
      } catch {}
    }

    audio.playGateBeep();
    evaluatePitStop(true);
    emitHudUpdate();

    return {
      ok: true,
      blocked: false,
      authorized: true,
      isE15Trap: false,
      stationId: meta.stationId,
      stationName: meta.stationName,
      brand: meta.brand,
      pumpId: resolvedPumpId,
      pumpNum: resolvedPumpNum,
      regularPrice: meta.regularPrice,
      pumpPrice,
      netPrice,
      cashbackRate,
      lovesAppActive: Boolean(state.lovesAppActive),
      useCostcoCard: pumpSession.useCostcoCard,
      usePayPal5: payPalEnabled,
    };
  }

  function startAuthorizedPump({
    stationId = null,
    pumpId = null,
    mode = 'splash',
    targetGallons = null,
  } = {}) {
    const meta = resolveStationMeta(stationId || pumpSession.stationId || state.activeStop?.id);
    let resolvedPumpId = pumpId || (pumpSession.stationId === meta.stationId ? pumpSession.pumpId : null) || null;
    let resolvedPumpNum = pumpSession.stationId === meta.stationId ? pumpSession.pumpNum : null;
    if (!resolvedPumpId) {
      const nearest = findNearestStationPump(meta.stationId, getTruckFuelPortWorldPos(tmpFuelPortWorld));
      if (nearest) {
        resolvedPumpId = nearest.pumpId;
        if (resolvedPumpNum === null && nearest.pumpNum !== null) resolvedPumpNum = nearest.pumpNum;
      }
    }

    if (meta.isE15Trap) {
      audio.playWarningBeep();
      if (typeof stations?.startPumping === 'function') {
        try {
          stations.startPumping('pilot_e15', getTruckFuelPortWorldPos(tmpFuelPortWorld), resolvedPumpId || null);
        } catch {}
      }
      return {
        ok: false,
        blocked: true,
        pumping: false,
        reason: 'E15_WARNING',
        stationId: meta.stationId,
        pumpId: resolvedPumpId,
        pumpNum: resolvedPumpNum,
        receipt: buildPumpReceipt(0, meta.regularPrice, 0),
        message:
          "DO NOT PUMP [E15] (15% Ethanol) in 2009 F-150! Drive across Exit 17 to Love's #286 for pure Regular 87!",
      };
    }

    // Auto-authorize if caller starts pumping directly after opening terminal
    if (!pumpSession.authorized || pumpSession.stationId !== meta.stationId) {
      payAtPump({
        stationId: meta.stationId,
        pumpId: resolvedPumpId,
        useLovesApp: meta.brand === 'loves' && state.lovesAppActive,
        useCostcoCard: meta.brand === 'costco',
        usePayPal5: Boolean(pumpSession.usePayPal5),
      });
    }

    // Auto-open F-150 fuel filler door & unscrew gas cap if still closed!
    if (!state.fuelDoorOpen) {
      openTruckFuelDoor(true);
    }

    const spaceInTank = Math.max(0, state.tankCap - state.fuelGal);
    const pumpPrice =
      meta.brand === 'loves' && state.lovesAppActive
        ? round3(meta.regularPrice - LOVES_APP_DISCOUNT)
        : meta.regularPrice;
    pumpSession.pumpPrice = pumpPrice;
    pumpSession.pumpId = resolvedPumpId;
    pumpSession.pumpNum = resolvedPumpNum;
    pumpSession.mode = mode || 'splash';

    if (spaceInTank <= 0.02) {
      audio.playPumpShutoff();
      const fullReceipt = buildPumpReceipt(
        pumpSession.sessionGallons,
        pumpPrice,
        pumpSession.cashbackRate
      );
      return {
        ok: false,
        pumping: false,
        tankFull: true,
        reason: 'TANK_FULL',
        stationId: meta.stationId,
        pumpId: resolvedPumpId,
        pumpNum: resolvedPumpNum,
        fuelDoorOpen: state.fuelDoorOpen,
        receipt: fullReceipt,
      };
    }

    const reqMode =
      mode === 'hold' || mode === 'auto' || mode === 'splash' || mode === 'full'
        ? mode
        : 'splash';
    let addGal = 0;
    if (reqMode === 'full') {
      addGal = spaceInTank;
    } else if (reqMode === 'hold') {
      const capGal = Number(targetGallons) > 0 ? Number(targetGallons) : spaceInTank;
      addGal = Math.min(spaceInTank, capGal);
    } else {
      const desired =
        Number(targetGallons) > 0
          ? Number(targetGallons)
          : computeTargetSplashForStation(meta) || spaceInTank;
      addGal = Math.min(spaceInTank, Math.max(0.5, desired));
    }

    const durationSec =
      reqMode === 'hold'
        ? Math.max(0.25, addGal / 3.2) // ~3.2 gal/sec responsive hold-to-pump flow
        : reqMode === 'full'
          ? clamp(1.6 + addGal * 0.085, 1.8, 3.8)
          : clamp(1.35 + addGal * 0.075, 1.5, 2.9);

    fuelAnim.active = true;
    fuelAnim.elapsed = 0;
    fuelAnim.duration = durationSec;
    fuelAnim.fromGal = state.fuelGal;
    fuelAnim.toGal = clamp(state.fuelGal + addGal, 0, state.tankCap);
    fuelAnim.addGal = addGal;
    fuelAnim.lastDeltaGal = 0;
    fuelAnim.sessionStartGal = pumpSession.sessionGallons;
    fuelAnim.unitPrice = pumpPrice;
    fuelAnim.cashbackRate = pumpSession.cashbackRate;
    fuelAnim.stationId = meta.stationId;
    fuelAnim.pumpId = resolvedPumpId;
    fuelAnim.mode = reqMode;
    fuelAnim.physicalPump = true;
    fuelAnim.isTerminalSession = true;

    refueledStopIds.add(meta.stationId);

    // Connect 3D rubber hose from THAT EXACT (or nearest!) pump bay straight into the open F-150 fuel neck!
    let connectedPumpId = resolvedPumpId;
    let connectedPumpNum = resolvedPumpNum;
    if (typeof stations?.startPumping === 'function') {
      getTruckFuelPortWorldPos(tmpFuelPortWorld);
      try {
        const res = stations.startPumping(meta.stationId, tmpFuelPortWorld, resolvedPumpId || null);
        if (res && res.pumpId) connectedPumpId = res.pumpId;
        if (res && Number.isFinite(res.pumpNum)) connectedPumpNum = res.pumpNum;
      } catch {}
    }
    fuelAnim.pumpId = connectedPumpId;
    pumpSession.pumpId = connectedPumpId;
    pumpSession.pumpNum = connectedPumpNum;
    audio.setPumping(true);

    const projectedReceipt = buildPumpReceipt(
      pumpSession.sessionGallons + addGal,
      pumpPrice,
      pumpSession.cashbackRate
    );

    if (typeof onPumpUpdate === 'function') {
      onPumpUpdate({
        active: true,
        done: false,
        mode: reqMode,
        stationId: meta.stationId,
        pumpId: connectedPumpId,
        pumpNum: connectedPumpNum,
        gallons: pumpSession.sessionGallons,
        dollars: round2(pumpSession.sessionGallons * pumpPrice),
        unitPrice: pumpPrice,
        fuelGal: round2(state.fuelGal),
        tankCap: state.tankCap,
        receipt: buildPumpReceipt(pumpSession.sessionGallons, pumpPrice, pumpSession.cashbackRate),
      });
    }

    state.activeStop = null;
    lastReportedStopKey = null;
    if (typeof onPitStop === 'function') onPitStop(null);
    emitHudUpdate();

    return {
      ok: true,
      blocked: false,
      pumping: true,
      stationId: meta.stationId,
      stationName: meta.stationName,
      pumpId: connectedPumpId,
      pumpNum: connectedPumpNum,
      mode: reqMode,
      targetGallons: round2(addGal),
      pumpPrice,
      netPrice: round3(pumpPrice * (1 - pumpSession.cashbackRate)),
      fuelDoorOpen: state.fuelDoorOpen,
      receipt: projectedReceipt,
    };
  }

  function pauseAuthorizedPump() {
    const wasActive = fuelAnim.active;
    if (wasActive) {
      fuelAnim.active = false;
      audio.setPumping(false);
      if (fuelAnim.lastDeltaGal > 0.02) {
        audio.playPumpShutoff();
      }
    }
    const receipt = buildPumpReceipt(
      pumpSession.sessionGallons,
      pumpSession.pumpPrice,
      pumpSession.cashbackRate
    );
    if (typeof onPumpUpdate === 'function') {
      onPumpUpdate({
        active: false,
        done: false,
        paused: true,
        mode: fuelAnim.mode,
        stationId: pumpSession.stationId,
        pumpId: pumpSession.pumpId,
        gallons: receipt.gallonsPrecise,
        dollars: receipt.pumpTotal,
        unitPrice: receipt.pumpPrice,
        fuelGal: round2(state.fuelGal),
        tankCap: state.tankCap,
        receipt,
      });
    }
    emitHudUpdate();
    return { ok: true, paused: wasActive, receipt };
  }

  function finishPumpSession() {
    if (fuelAnim.active) {
      fuelAnim.active = false;
      fuelAnim.physicalPump = false;
      audio.setPumping(false);
      audio.playPumpShutoff();
    } else {
      audio.setPumping(false);
    }

    if (typeof stations?.stopPumping === 'function') {
      try {
        stations.stopPumping(pumpSession.stationId || undefined);
      } catch {}
    }

    // Close the articulated F-150 fuel filler door & screw cap back on!
    if (state.fuelDoorOpen) {
      openTruckFuelDoor(false);
    }

    const receipt = buildPumpReceipt(
      pumpSession.sessionGallons,
      pumpSession.pumpPrice,
      pumpSession.cashbackRate
    );
    const finishedStationId = pumpSession.stationId;
    const finishedPumpId = pumpSession.pumpId;

    pumpSession.terminalOpen = false;
    pumpSession.authorized = false;
    pumpSession.useCostcoCard = false;
    pumpSession.usePayPal5 = false;
    pumpSession.cashbackRate = 0;
    pumpSession.sessionGallons = 0;
    pumpSession.pumpId = null;
    pumpSession.pumpNum = null;
    pumpSession.mode = null;
    fuelAnim.isTerminalSession = false;

    if (typeof onPumpUpdate === 'function') {
      onPumpUpdate({
        active: false,
        done: true,
        finished: true,
        stationId: finishedStationId,
        pumpId: finishedPumpId,
        gallons: receipt.gallonsPrecise,
        dollars: receipt.pumpTotal,
        unitPrice: receipt.pumpPrice,
        fuelGal: round2(state.fuelGal),
        tankCap: state.tankCap,
        receipt,
      });
    }

    evaluatePitStop(true);
    emitHudUpdate();

    return {
      ok: true,
      stationId: finishedStationId,
      pumpId: finishedPumpId,
      fuelDoorOpen: state.fuelDoorOpen,
      receipt,
    };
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

    const consider = (item, priorityBias = 0) => {
      const dx = item.x - px;
      const dz = item.z - pz;
      const dist = Math.hypot(dx, dz);
      const r = Number(item.radius) > 0 ? Number(item.radius) : 3.2;
      if (dist > r) return;
      const dot = dist > 0.05 ? (dx * lookX + dz * lookZ) / dist : 1;
      const score = dist - dot * 1.1 + priorityBias;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    };

    if (worldMode !== 'real3d') {
      for (let i = 0; i < worldInteractables.length; i++) {
        consider(worldInteractables[i]);
      }
    }

    // Your 2009 F-150 Driver-Side Rear Fuel Filler Door & Gas Cap ("Open Fuel Door & Gas Cap")
    getTruckFuelPortWorldPos(tmpFuelPortWorld);
    const fuelDoorDist = Math.hypot(tmpFuelPortWorld.x - px, tmpFuelPortWorld.z - pz);
    consider(
      {
        id: 'truck_fuel_door',
        kind: 'truck_fuel_door',
        label: state.fuelDoorOpen ? 'Close Fuel Door' : 'Open Fuel Door & Gas Cap',
        prompt: state.fuelDoorOpen ? 'Close Fuel Door' : 'Open Fuel Door & Gas Cap',
        action: 'toggle_fuel_door',
        x: tmpFuelPortWorld.x,
        y: tmpFuelPortWorld.y,
        z: tmpFuelPortWorld.z,
        radius: 2.6,
      },
      fuelDoorDist <= 1.85 ? -0.45 : -0.1
    );

    // Your 2009 F-150 Doors ("Enter F-150")
    const tfx = Math.sin(state.truckHeading);
    const tfz = Math.cos(state.truckHeading);
    consider({
      id: 'enter_truck',
      kind: 'truck_door',
      label: 'Enter 2009 F-150',
      prompt: 'Enter F-150 (Drive / Cab)',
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
      prompt: 'Pop Hood & Inspect 5.4L V8',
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

    if (
      item.action === 'toggle_fuel_door' ||
      item.id === 'truck_fuel_door' ||
      item.kind === 'truck_fuel_door'
    ) {
      const nowOpen = openTruckFuelDoor(!state.fuelDoorOpen);
      if (typeof onWalkInteract === 'function') {
        onWalkInteract({
          ...item,
          fuelDoorOpen: nowOpen,
          label: nowOpen ? '🔓 F-150 Fuel Door & Gas Cap Opened' : '🔒 F-150 Fuel Door Closed',
        });
      }
      return true;
    }

    // Pilot #328 [E15] hard safety warning -> open Pay & Pump Terminal in E15 Hazard Lockout mode!
    const isPilotE15 =
      item.kind === 'pump_e15_warning' ||
      item.kind === 'e15_hazard' ||
      item.action === 'warn_e15' ||
      (normalizeStationKey(item.stationId) === 'pilot_e15' &&
        typeof item.id === 'string' &&
        item.id.toLowerCase().includes('pump'));

    if (isPilotE15) {
      exitPointerLock();
      audio.playWarningBeep();
      if (typeof stations?.triggerInteractable === 'function') {
        try {
          stations.triggerInteractable(item.id);
        } catch {}
      }
      if (typeof onOpenPumpTerminal === 'function') {
        openPumpTerminal({
          stationId: 'pilot_e15',
          pumpId: item.pumpId || item.id,
          pumpNum: item.pumpNum,
        });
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

    // Real-Time Interactive GTA Pay & Pump Terminal for ANY fuel dispenser at all 5 stations!
    const isPump =
      item.kind === 'pump' ||
      item.kind === 'fuel_pump' ||
      item.kind === 'costco_pump' ||
      item.action === 'refuel' ||
      item.action === 'refuel_pump' ||
      (typeof item.id === 'string' && item.id.toLowerCase().includes('pump'));

    if (isPump) {
      const stationId = normalizeStationKey(item.stationId) || item.stationId || state.activeStop?.id || 'quartzsite';
      const pumpId = item.pumpId || item.id || null;
      if (typeof onOpenPumpTerminal === 'function') {
        openPumpTerminal({
          stationId,
          pumpId,
          pumpNum: item.pumpNum,
          stationName: item.stationName,
          brand: item.brand,
          regularPrice: item.regularPrice,
          lovesDiscountedPrice: item.lovesDiscountedPrice,
          isE15Trap: item.isE15Trap,
        });
        return true;
      }
      // Legacy fallback when UI doesn't register onOpenPumpTerminal
      const matchStop =
        pitStopZones.find((z) => z.id === stationId) ||
        gasStops.find((g) => g.id === stationId);
      if (matchStop && !state.activeStop) {
        state.activeStop = computeStopRecommendation(matchStop, state.mile, state.fuelGal, true);
      }
      refuelNow({ stationId, pumpId, physicalPump: true });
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
    // When parked under or near a gas station canopy, open the interactive Pay & Pump Terminal!
    if (typeof onOpenPumpTerminal === 'function' && worldMode !== 'real3d') {
      if (state.activeStop?.underCanopy && state.activeStop.id && state.activeStop.id !== 'reserve') {
        openPumpTerminal({ stationId: state.activeStop.id });
        return true;
      }
      for (let i = 0; i < stationPads.length; i++) {
        const p = stationPads[i];
        if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
        if (Math.hypot(state.truckX - p.x, state.truckZ - p.z) <= 36) {
          openPumpTerminal({ stationId: p.id });
          return true;
        }
      }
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
    const inReal3d = worldMode === 'real3d';

    // Sample nearby highway spine polyline (custom world only)
    const roadPoints = [];
    if (!inReal3d) {
      const centerIdx = clamp(lastNearestLutIdx, 0, SPLINE_LUT_STEPS);
      const lo = Math.max(0, centerIdx - 28);
      const hi = Math.min(SPLINE_LUT_STEPS, centerIdx + 28);
      for (let i = lo; i <= hi; i += 2) {
        const pt = splineLUT[i];
        roadPoints.push({ x: round1(pt.x), z: round1(pt.z) });
      }
    }

    // Collect nearby blips/landmarks within 260m (custom world only; parked F-150 blip always shown when walking!)
    const landmarks = [];
    if (!inReal3d) {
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

    const hwyInfo =
      typeof world?.getHighwayInfo === 'function'
        ? world.getHighwayInfo(state.mile) || getFallbackHighwayInfo(state.mile)
        : getFallbackHighwayInfo(state.mile);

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
      fuelDoorOpen: state.fuelDoorOpen,
      pointerLocked,
      webglContextLost,
      chaseYawOffset: round2(chaseYawOffset),
      chasePitchOffset: round2(chasePitchOffset),
      highwayShield: hwyInfo.shield || 'I-10 E',
      highwayName: hwyInfo.name || state.locationTitle,
      nextExit: hwyInfo.nextExit || '',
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
      worldMode,
      realLocationId,
      realAttribution: getRealAttribution(),
      graphicsQuality: graphicsOptions.quality,
      timeOfDay: graphicsOptions.timeOfDay,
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
    // Real Earth 3D uses free-roam drive/walk/orbit rather than custom highway spline cruise or corridor overview
    const effectiveMode =
      worldMode === 'real3d' && (mode === 'cruise' || mode === 'overview') ? 'drive' : mode;
    state.mode = effectiveMode;

    if (effectiveMode === 'cruise' || effectiveMode === 'drive') {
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
        effectiveMode === 'cruise' &&
        worldMode !== 'real3d' &&
        state.mile >= totalMiles - 1.5 &&
        isInsidePhoenixCampus(state.truckX, state.truckZ, 20)
      ) {
        jumpToMile(0);
        return;
      }
      if (effectiveMode === 'cruise' && state.speedMph < 18) {
        state.speedMph = Math.max(state.speedMph, 22);
        state.speedMps = state.speedMph * MPH_TO_MPS;
      }
      if (prevMode === 'walk') {
        snapDrivingCameraToTruck();
      }
    } else if (effectiveMode === 'orbit') {
      state.cameraView = 'orbit';
      syncViewVisualState();
      if (!state.activeVenueId) {
        focusVenue('truck');
        return;
      }
    } else if (effectiveMode === 'overview') {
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
    if (view !== prevView && spatialAudio && typeof spatialAudio.playCameraClick === 'function') {
      spatialAudio.playCameraClick();
    }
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
        state.mode = worldMode === 'real3d' || view === 'cab' ? 'drive' : 'cruise';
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
    if (worldMode === 'real3d') {
      setWorldMode('custom', null, { skipRestorePose: true });
    }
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
    if (worldMode === 'real3d') {
      setWorldMode('custom', null, { skipRestorePose: true });
    }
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

    if (worldMode === 'real3d') {
      setWorldMode('custom', null, { skipRestorePose: true });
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
   * Parks the F-150 cleanly outside ANY Phoenix venue & steps driver out in Walk Mode facing its walk-in entrance!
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

    if (worldMode === 'real3d') {
      setWorldMode('custom', null, { skipRestorePose: true });
    }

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
    fuelAnim.lastDeltaGal = 0;
    fuelAnim.sessionStartGal = 0;
    fuelAnim.unitPrice = stop.price;
    fuelAnim.cashbackRate = PAYPAL_CASHBACK_RATE;
    fuelAnim.stationId = stationId;
    fuelAnim.pumpId = opts.pumpId || null;
    fuelAnim.mode = stop.isFullFill ? 'full' : 'splash';
    fuelAnim.physicalPump = isNearPhysicalStation;
    fuelAnim.isTerminalSession = false;

    if (stop.id && stop.id !== 'reserve') {
      refueledStopIds.add(stop.id);
    }

    if (isNearPhysicalStation) {
      if (!state.fuelDoorOpen) openTruckFuelDoor(true);
      getTruckFuelPortWorldPos(tmpFuelPortWorld);
      try {
        stations.startPumping(stationId, tmpFuelPortWorld, opts.pumpId || undefined);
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
  function stopPumping(opts = {}) {
    const wasActive = fuelAnim.active;
    const wasTerminal = fuelAnim.isTerminalSession;
    const keepNozzle = Boolean(opts && opts.keepNozzle);

    if (wasActive) {
      if (!wasTerminal) {
        const actualAdded = Math.max(0, state.fuelGal - fuelAnim.fromGal);
        const unpumped = Math.max(0, fuelAnim.addGal - actualAdded);
        if (unpumped > 0.02) {
          const refundCost = round2(unpumped * fuelAnim.unitPrice);
          const refundSaved = round2(unpumped * Math.max(0, LA_METRO_REG87_PRICE - fuelAnim.unitPrice));
          state.totalSpent = Math.max(0, round2(state.totalSpent - refundCost));
          state.savedVsLa = Math.max(0, round2(state.savedVsLa - refundSaved));
        }
      }
      fuelAnim.active = false;
      fuelAnim.physicalPump = false;
      audio.setPumping(false);
      if (!keepNozzle || fuelAnim.lastDeltaGal > 0.03) {
        audio.playPumpShutoff();
      }
    } else {
      audio.setPumping(false);
    }

    // Always holster the 3D hose/nozzle cleanly on stopPumping() (e.g. closing #pump-terminal via X mid-pump)
    // unless caller explicitly requests keepNozzle (pauseAuthorizedPump handles Hold-to-Pump pause!).
    if (!keepNozzle && typeof stations?.stopPumping === 'function') {
      try {
        stations.stopPumping(fuelAnim.stationId || pumpSession.stationId || undefined);
      } catch {}
    }

    const receipt = wasTerminal
      ? buildPumpReceipt(pumpSession.sessionGallons, pumpSession.pumpPrice, pumpSession.cashbackRate)
      : buildPumpReceipt(Math.max(0, state.fuelGal - fuelAnim.fromGal), fuelAnim.unitPrice, fuelAnim.cashbackRate);

    if (typeof onPumpUpdate === 'function') {
      onPumpUpdate({
        active: false,
        done: !keepNozzle,
        paused: keepNozzle,
        mode: fuelAnim.mode,
        stationId: fuelAnim.stationId || pumpSession.stationId,
        pumpId: fuelAnim.pumpId || pumpSession.pumpId,
        pumpNum: pumpSession.pumpNum,
        gallons: receipt.gallonsPrecise,
        dollars: receipt.pumpTotal,
        unitPrice: receipt.pumpPrice,
        fuelGal: round2(state.fuelGal),
        tankCap: state.tankCap,
        receipt,
      });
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

  // --- Real Earth 3D Mode (Lazy Google Photorealistic 3D Tiles) & AAA Graphics Controls ---
  function syncWorldModeVisibility() {
    const inReal3d = worldMode === 'real3d';
    const showLiving = Boolean(graphicsOptions.living) && !inReal3d;

    if (world?.group) world.group.visible = !inReal3d;
    if (venues?.group) venues.group.visible = !inReal3d;
    if (stations?.group) stations.group.visible = !inReal3d;
    if (venueInteriors?.group) venueInteriors.group.visible = !inReal3d;
    if (pedestrians?.group) pedestrians.group.visible = showLiving;
    if (aiTraffic?.group) aiTraffic.group.visible = showLiving;
    if (google3d?.group) google3d.group.visible = inReal3d;

    // P1-R3D-3: Hide custom-world planar ChassisContactShadow card in Real Earth 3D so no pale rectangle floats over photogrammetry streets
    const contactShadow = truck?.group?.getObjectByName?.('ChassisContactShadow');
    if (contactShadow) {
      contactShadow.visible = !inReal3d;
    }

    const csmActive = Boolean(aaaPipeline && !aaaPipelineFailed && graphicsOptions.csm && aaaPipeline.getCSM?.());
    real3dHemiLight.visible = inReal3d;
    real3dAmbientLight.visible = inReal3d;
    real3dSunLight.visible = inReal3d && !csmActive;

    if (!inReal3d) {
      updateWorldPartitionCulling(camera.position.x, camera.position.z);
    }
  }

  function getViewportSize() {
    const parent = canvas.parentElement;
    const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
    const rawW =
      (canvas.clientWidth > 0 ? canvas.clientWidth : 0) ||
      (rect && rect.width > 0 ? rect.width : 0) ||
      (parent && parent.clientWidth > 0 ? parent.clientWidth : 0) ||
      (typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280);
    const rawH =
      (canvas.clientHeight > 0 ? canvas.clientHeight : 0) ||
      (rect && rect.height > 0 ? rect.height : 0) ||
      (parent && parent.clientHeight > 0 ? parent.clientHeight : 0) ||
      (typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720);
    const width = Math.max(1, Math.floor(rawW));
    const height = Math.max(1, Math.floor(rawH));
    return { width, height };
  }

  function placeAtRealLocationPose(loc) {
    const headingRad = compassDegToHeadingRad(loc?.heading ?? 90);
    const wasWalking = state.mode === 'walk';

    state.truckX = 0;
    state.truckZ = 0;
    state.truckY = getGroundYSafe(0, 0, 0, true);
    state.truckHeading = headingRad;
    state.speedMph = 0;
    state.speedMps = 0;
    state.steerAngle = 0;
    state.reversing = false;
    state.braking = false;
    state.throttle = 0;
    state.offroadDust = 0;
    state.surfaceType = 'asphalt';
    state.mile = Number.isFinite(loc?.mile) ? clamp(loc.mile, 0, totalMiles) : 0;

    // Daytime-friendly sky in Real Earth 3D unless user selected a specific timeOfDay preset
    const routeProgress = clamp(state.mile / Math.max(1, totalMiles), 0, 1);
    state.effectiveSkyT = routeProgress >= 0.92 ? 0.68 : clamp(routeProgress * 0.72, 0.08, 0.68);
    forceIblRefresh = true;
    hasGroundSampleY = false;
    real3dCalibratedSettled = false;
    real3dSettleTimer = 6.5;
    lastReal3dCalibGen = -1;
    real3dClipRatio = 1;

    updateTruckGroundingAndTransform(0.016, true);
    tmpPrevTruckPos.copy(tmpTruckPos);

    if (wasWalking) {
      const stepOut = findCleanWalkStepOutPose();
      state.walkX = stepOut.x;
      state.walkZ = stepOut.z;
      state.walkY = getGroundYSafe(stepOut.x, stepOut.z, state.truckY, true);
      state.walkYaw = headingRad;
      state.walkPitch = -0.04;
      state.walkVelX = 0;
      state.walkVelZ = 0;
      state.walkBobY = 0;
      updateWalkCameraImmediate();
      evaluateWalkInteractables(true);
    } else {
      if (state.mode === 'cruise' || state.mode === 'overview') {
        state.mode = 'drive';
        if (state.cameraView === 'orbit' || state.cameraView === 'bird') {
          state.cameraView = 'chase';
        }
      }
      camTransition.active = false;
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }
      syncViewVisualState();
      snapDrivingCameraToTruck();
    }
  }

  function applyGoogle3DActivation(locId) {
    if (!google3d || disposed || worldMode !== 'real3d') return;
    try {
      if (google3d.group && google3d.group.parent !== scene) {
        scene.add(google3d.group);
      }
      if (typeof google3d.setQuality === 'function') {
        google3d.setQuality(graphicsOptions.quality);
      }
      const { width, height } = getViewportSize();
      if (typeof google3d.resize === 'function') {
        google3d.resize(width, height);
      }
      if (google3d.isActive?.()) {
        if (typeof google3d.jumpToLocation === 'function') {
          google3d.jumpToLocation(locId);
        } else if (typeof google3d.activate === 'function') {
          google3d.activate(locId);
        }
      } else if (typeof google3d.activate === 'function') {
        google3d.activate(locId);
      }
      if (google3d.locations && typeof google3d.locations === 'object') {
        const vals = Object.values(google3d.locations);
        if (vals.length > 0) {
          realLocationsList = vals.map((l) => ({ ...l }));
        }
      }
      const cur = typeof google3d.getCurrentLocation === 'function' ? google3d.getCurrentLocation() : null;
      if (cur && cur.id) {
        realLocationId = cur.id;
      }
      if (google3d.group) {
        google3d.group.visible = true;
      }
      real3dCalibratedSettled = false;
      real3dSettleTimer = 6.5;
      lastReal3dCalibGen = -1;
      real3dClipRatio = 1;
      if (aaaPipeline && !aaaPipelineFailed && typeof aaaPipeline.syncMaterials === 'function' && google3d.group) {
        aaaPipeline.syncMaterials(google3d.group);
      }
      syncWorldModeVisibility();
    } catch (err) {
      console.warn('[game-engine] Real Earth 3D activation failed, returning to custom world:', err?.message || err);
      setWorldMode('custom');
    }
  }

  function ensureGoogle3DReady(locId, reqSeq) {
    if (google3d) {
      applyGoogle3DActivation(locId);
      return;
    }
    if (google3dModuleFailed) {
      setWorldMode('custom');
      return;
    }
    if (!google3dLoadPromise) {
      google3dLoadPromise = import('./google-3d-world.js')
        .then((mod) => {
          if (disposed) return null;
          if (!mod || typeof mod.createGoogle3DWorld !== 'function') {
            throw new Error('createGoogle3DWorld export missing');
          }
          if (mod.REAL_LOCATIONS && typeof mod.REAL_LOCATIONS === 'object') {
            const vals = Object.values(mod.REAL_LOCATIONS);
            if (vals.length > 0) {
              realLocationsList = vals.map((l) => ({ ...l }));
            }
          }
          google3d = mod.createGoogle3DWorld(THREE, renderer, camera, {
            quality: graphicsOptions.quality,
            isMobile,
          });
          if (google3d?.group && google3d.group.parent !== scene) {
            google3d.group.visible = false;
            scene.add(google3d.group);
          }
          return google3d;
        })
        .catch((err) => {
          google3dModuleFailed = true;
          google3dLoadPromise = null;
          console.warn('[game-engine] Could not load google-3d-world.js:', err?.message || err);
          if (!disposed && worldMode === 'real3d') {
            setWorldMode('custom');
          }
          return null;
        });
    }

    google3dLoadPromise.then((inst) => {
      if (!inst || disposed || worldMode !== 'real3d') return;
      // Always activate the latest requested realLocationId (handles rapid location clicks while loading)
      const targetId = reqSeq === real3dRequestSeq ? locId : realLocationId;
      applyGoogle3DActivation(targetId);
      emitHudUpdate();
    });
  }

  function setWorldMode(mode, optionalLocationId = null, internalOpts = null) {
    const nextMode = mode === 'real3d' ? 'real3d' : 'custom';

    if (nextMode === 'real3d') {
      if (google3dModuleFailed && !google3d) {
        worldMode = 'custom';
        syncWorldModeVisibility();
        emitHudUpdate();
        return 'custom';
      }

      const wasCustom = worldMode !== 'real3d';
      if (wasCustom) {
        customRestoreState = {
          truckX: state.truckX,
          truckY: state.truckY,
          truckZ: state.truckZ,
          truckHeading: state.truckHeading,
          mile: state.mile,
          mode: state.mode === 'overview' ? 'drive' : state.mode,
          cameraView: state.cameraView,
          walkX: state.walkX,
          walkY: state.walkY,
          walkZ: state.walkZ,
          walkYaw: state.walkYaw,
          walkPitch: state.walkPitch,
          effectiveSkyT: state.effectiveSkyT,
        };
      }

      if (fuelAnim.active) {
        stopPumping();
      }
      const prevActiveVenueId = state.activeVenueId;
      if (state.activeVenueId && state.activeVenueId !== 'truck') {
        state.activeVenueId = null;
        if (typeof onVenueFocus === 'function') onVenueFocus(null);
      }

      const chosenLoc =
        optionalLocationId !== null && optionalLocationId !== undefined && optionalLocationId !== ''
          ? resolveRealLocationRecord(optionalLocationId, realLocationsList, realLocationId)
          : wasCustom
            ? findClosestRealLocationForContext(state.mile, prevActiveVenueId, realLocationsList)
            : resolveRealLocationRecord(realLocationId, realLocationsList);

      worldMode = 'real3d';
      realLocationId = chosenLoc.id;
      real3dRequestSeq += 1;

      syncWorldModeVisibility();
      evaluatePitStop(true);
      placeAtRealLocationPose(chosenLoc);
      ensureGoogle3DReady(chosenLoc.id, real3dRequestSeq);
      emitHudUpdate();
      return 'real3d';
    }

    // Deactivate Real Earth 3D cleanly and restore custom open world
    const wasReal3d = worldMode === 'real3d';
    worldMode = 'custom';
    real3dSettleTimer = 0;
    lastReal3dCalibGen = -1;
    real3dCalibratedSettled = false;
    real3dClipRatio = 1;
    if (google3d && typeof google3d.deactivate === 'function') {
      try {
        google3d.deactivate();
      } catch {}
    }

    syncWorldModeVisibility();

    if (wasReal3d && !internalOpts?.skipRestorePose) {
      const saved = customRestoreState;
      customRestoreState = null;
      if (saved && Number.isFinite(saved.truckX) && Number.isFinite(saved.truckZ)) {
        state.truckX = saved.truckX;
        state.truckZ = saved.truckZ;
        state.truckHeading = saved.truckHeading;
        state.mile = saved.mile;
        state.effectiveSkyT = saved.effectiveSkyT;
        state.speedMph = 0;
        state.speedMps = 0;
        state.steerAngle = 0;
        state.reversing = false;
        state.braking = false;
        state.throttle = 0;
        state.surfaceType = getSurfaceTypeSafe(state.truckX, state.truckZ);
        findNearestSplineSample(state.truckX, state.truckZ, true);
        updateTruckGroundingAndTransform(0.016, true);
        tmpPrevTruckPos.copy(tmpTruckPos);
        if (state.mode === 'walk') {
          state.walkX = saved.walkX;
          state.walkZ = saved.walkZ;
          state.walkY = getGroundYSafe(saved.walkX, saved.walkZ, state.truckY, true);
          state.walkYaw = saved.walkYaw;
          state.walkPitch = saved.walkPitch;
          updateWalkCameraImmediate();
          evaluateWalkInteractables(true);
        } else {
          snapDrivingCameraToTruck();
        }
      } else {
        jumpToMile(state.mile);
        return 'custom';
      }
      forceIblRefresh = true;
      evaluatePitStop(true);
      emitHudUpdate();
    }
    return 'custom';
  }

  function getWorldMode() {
    return worldMode;
  }

  function jumpRealLocation(id) {
    const loc = resolveRealLocationRecord(id, realLocationsList, realLocationId);
    if (worldMode !== 'real3d') {
      setWorldMode('real3d', loc.id);
      return loc;
    }
    realLocationId = loc.id;
    real3dRequestSeq += 1;
    placeAtRealLocationPose(loc);
    ensureGoogle3DReady(loc.id, real3dRequestSeq);
    emitHudUpdate();
    return loc;
  }

  function getRealLocations() {
    if (google3d?.locations && typeof google3d.locations === 'object') {
      const vals = Object.values(google3d.locations);
      if (vals.length > 0) {
        realLocationsList = vals.map((l) => ({ ...l }));
      }
    }
    return realLocationsList.map((loc) => ({
      id: loc.id,
      name: loc.name,
      lat: loc.lat,
      lon: loc.lon,
      elev: loc.elev,
      heading: loc.heading,
      mile: loc.mile,
      tag: loc.tag,
    }));
  }

  function getRealAttribution() {
    if (google3d && typeof google3d.getAttribution === 'function') {
      try {
        const attr = google3d.getAttribution();
        if (typeof attr === 'string' && attr.trim().length > 0) {
          return attr.trim();
        }
      } catch {}
    }
    return DEFAULT_REAL_ATTRIBUTION;
  }

  function setGraphicsQuality(preset) {
    const raw = typeof preset === 'string' ? preset.trim().toLowerCase() : '';
    const normalized = VALID_QUALITY_PRESETS.has(raw) ? raw : graphicsOptions.quality;
    graphicsOptions.quality = normalized;

    const defaults = QUALITY_OPTION_DEFAULTS[normalized] || QUALITY_OPTION_DEFAULTS.high;
    graphicsOptions.gtao = defaults.gtao;
    graphicsOptions.bloom = defaults.bloom;
    graphicsOptions.clouds = defaults.clouds;
    graphicsOptions.dof = defaults.dof;
    graphicsOptions.csm = defaults.csm;
    graphicsOptions.grade = defaults.grade;

    if (aaaPipeline && !aaaPipelineFailed && typeof aaaPipeline.setQuality === 'function') {
      try {
        aaaPipeline.setQuality(normalized);
        const liveOpts = typeof aaaPipeline.getOptions === 'function' ? aaaPipeline.getOptions() : null;
        if (liveOpts && typeof liveOpts === 'object') {
          graphicsOptions.quality = liveOpts.quality || normalized;
          graphicsOptions.gtao = Boolean(liveOpts.gtao);
          graphicsOptions.bloom = Boolean(liveOpts.bloom);
          graphicsOptions.clouds = Boolean(liveOpts.clouds);
          graphicsOptions.dof = Boolean(liveOpts.dof);
          graphicsOptions.csm = Boolean(liveOpts.csm);
          graphicsOptions.grade = Boolean(liveOpts.grade);
        }
      } catch {}
    }

    if (google3d && typeof google3d.setQuality === 'function') {
      try {
        google3d.setQuality(normalized);
      } catch {}
    }

    if (atmosphere) {
      if (typeof atmosphere.setCloudsEnabled === 'function') {
        atmosphere.setCloudsEnabled(graphicsOptions.clouds);
      }
      if (typeof atmosphere.setFlareEnabled === 'function') {
        atmosphere.setFlareEnabled(graphicsOptions.bloom);
      }
    }

    syncWorldModeVisibility();
    resize();
    emitHudUpdate();
    return getGraphicsOptions();
  }

  function setGraphicsOptions(opts) {
    if (!opts || typeof opts !== 'object') return getGraphicsOptions();

    if (typeof opts.gtao === 'boolean') graphicsOptions.gtao = opts.gtao;
    if (typeof opts.bloom === 'boolean') graphicsOptions.bloom = opts.bloom;
    if (typeof opts.clouds === 'boolean') graphicsOptions.clouds = opts.clouds;
    if (typeof opts.dof === 'boolean') graphicsOptions.dof = opts.dof;
    if (typeof opts.living === 'boolean') graphicsOptions.living = opts.living;
    if (typeof opts.csm === 'boolean') graphicsOptions.csm = opts.csm;
    if (typeof opts.grade === 'boolean') graphicsOptions.grade = opts.grade;

    if (typeof opts.timeOfDay === 'string') {
      setTimeOfDay(opts.timeOfDay);
    }

    if (aaaPipeline && !aaaPipelineFailed && typeof aaaPipeline.setOptions === 'function') {
      try {
        aaaPipeline.setOptions({
          gtao: graphicsOptions.gtao,
          bloom: graphicsOptions.bloom,
          clouds: graphicsOptions.clouds,
          dof: graphicsOptions.dof,
          csm: graphicsOptions.csm,
          grade: graphicsOptions.grade,
        });
      } catch {}
    }

    if (atmosphere) {
      if (typeof opts.clouds === 'boolean' && typeof atmosphere.setCloudsEnabled === 'function') {
        atmosphere.setCloudsEnabled(graphicsOptions.clouds);
      }
      if (typeof opts.bloom === 'boolean' && typeof atmosphere.setFlareEnabled === 'function') {
        atmosphere.setFlareEnabled(graphicsOptions.bloom);
      }
    }

    syncWorldModeVisibility();
    emitHudUpdate();
    return getGraphicsOptions();
  }

  function getGraphicsOptions() {
    return {
      quality: graphicsOptions.quality,
      gtao: graphicsOptions.gtao,
      bloom: graphicsOptions.bloom,
      clouds: graphicsOptions.clouds,
      dof: graphicsOptions.dof,
      living: graphicsOptions.living,
      csm: graphicsOptions.csm,
      grade: graphicsOptions.grade,
      timeOfDay: graphicsOptions.timeOfDay,
    };
  }

  function setTimeOfDay(tod) {
    const raw = typeof tod === 'string' ? tod.trim().toLowerCase() : '';
    if (!VALID_TIME_OF_DAY.has(raw)) return graphicsOptions.timeOfDay;
    graphicsOptions.timeOfDay = raw;
    if (atmosphere && typeof atmosphere.setTimeOfDay === 'function') {
      try {
        atmosphere.setTimeOfDay(raw);
      } catch {}
    }
    forceIblRefresh = true;
    emitHudUpdate();
    return graphicsOptions.timeOfDay;
  }

  function getRenderStats() {
    const pipeStats =
      aaaPipeline && !aaaPipelineFailed && typeof aaaPipeline.getStats === 'function'
        ? aaaPipeline.getStats()
        : null;
    const rRender = renderer?.info?.render;
    const rMem = renderer?.info?.memory;
    const showLiving = Boolean(graphicsOptions.living) && worldMode === 'custom';

    renderStatsOut.fps =
      pipeStats && Number.isFinite(pipeStats.fps) && pipeStats.fps > 0
        ? Math.round(pipeStats.fps)
        : Math.round(smoothedFps);
    const pipeCalls =
      pipeStats && Number.isFinite(pipeStats.drawCalls) ? Math.round(pipeStats.drawCalls) : null;
    const pipeTris =
      pipeStats && Number.isFinite(pipeStats.triangles) ? Math.round(pipeStats.triangles) : null;
    const fallbackCalls = Number(rRender?.calls) || 0;
    const fallbackTris = Number(rRender?.triangles) || 0;
    renderStatsOut.drawCalls = pipeCalls !== null && pipeCalls > 0 ? pipeCalls : fallbackCalls;
    renderStatsOut.triangles = pipeTris !== null && pipeTris > 0 ? pipeTris : fallbackTris;
    renderStatsOut.geometries =
      pipeStats && Number.isFinite(pipeStats.geometries) && pipeStats.geometries > 0
        ? Math.round(pipeStats.geometries)
        : Number(rMem?.geometries) || 0;
    renderStatsOut.textures =
      pipeStats && Number.isFinite(pipeStats.textures) && pipeStats.textures > 0
        ? Math.round(pipeStats.textures)
        : Number(rMem?.textures) || 0;
    renderStatsOut.quality = graphicsOptions.quality;
    renderStatsOut.worldMode = worldMode;
    renderStatsOut.realLocationId = realLocationId;
    renderStatsOut.realAttribution = getRealAttribution();
    renderStatsOut.pedCount = showLiving && pedestrians ? Number(pedestrians.getCount?.()) || 0 : 0;
    renderStatsOut.trafficCount =
      showLiving && aiTraffic ? Number(aiTraffic.group?.children?.length) || 0 : 0;

    return { ...renderStatsOut };
  }

  function toggleAudio() {
    const nowOn = audio.toggle();
    if (spatialAudio) {
      try {
        if (nowOn && typeof spatialAudio.unlock === 'function') {
          spatialAudio.unlock();
          spatialAudioGestureUnlocked = true;
        }
        if (typeof spatialAudio.setMuted === 'function') {
          spatialAudio.setMuted(!nowOn);
        }
      } catch {}
    }
    emitHudUpdate();
    return nowOn;
  }

  function getState() {
    return buildStateSnapshot();
  }

  function resize(optWidth, optHeight) {
    const vp = getViewportSize();
    const width =
      typeof optWidth === 'number' && Number.isFinite(optWidth) && optWidth >= 1
        ? Math.floor(optWidth)
        : vp.width;
    const height =
      typeof optHeight === 'number' && Number.isFinite(optHeight) && optHeight >= 1
        ? Math.floor(optHeight)
        : vp.height;

    camera.aspect = width / Math.max(1, height);
    if (state.cameraView === 'cab') {
      camera.fov = getCabBaseFov();
    }
    camera.updateProjectionMatrix();

    // P0-1: UNCONDITIONALLY size WebGLRenderer backing canvas (NEVER skip when aaaPipeline.resize succeeds!)
    const deviceDpr =
      typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
        ? window.devicePixelRatio
        : 1;
    const dprCap =
      aaaPipeline && !aaaPipelineFailed
        ? graphicsOptions.quality === 'high'
          ? 1.0
          : 1.25
        : 2.0;
    renderer.setPixelRatio(Math.min(Math.max(deviceDpr, 1), dprCap));
    renderer.setSize(width, height, false);

    if (aaaPipeline && !aaaPipelineFailed && typeof aaaPipeline.resize === 'function') {
      try {
        aaaPipeline.resize(width, height);
      } catch {
        renderer.setPixelRatio(Math.min(Math.max(deviceDpr, 1), 2));
        renderer.setSize(width, height, false);
      }
    }

    if (google3d && typeof google3d.resize === 'function') {
      try {
        google3d.resize(width, height);
      } catch {}
    }
  }

  // --- 3D Raycasters, True GTA Pointer Lock & Unified Drag-Orbit Handlers ---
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

  function isOverlayBlockingPointerLock() {
    if (pumpSession.terminalOpen) return true;
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return false;
    try {
      const pumpTerm = document.getElementById('pump-terminal');
      if (pumpTerm && !pumpTerm.hidden && pumpTerm.style?.display !== 'none') return true;
      const openOverlay = document.querySelector(
        '.modal:not([hidden]), .drawer.open, .sheet.open, [data-overlay-open="true"], #trip-drawer:not([hidden]), #fast-travel-panel:not([hidden])'
      );
      if (openOverlay && !openOverlay.hidden) {
        const cls = openOverlay.className || '';
        if (typeof cls === 'string' && (cls.includes('open') || cls.includes('active'))) return true;
      }
    } catch {}
    return false;
  }

  function isPointerLocked() {
    if (typeof document !== 'undefined' && 'pointerLockElement' in document) {
      return document.pointerLockElement === canvas;
    }
    return pointerLocked;
  }

  function requestPointerLock() {
    if (isMobile || webglContextLost || isOverlayBlockingPointerLock()) return false;
    if (isPointerLocked()) return true;
    if (!canvas || typeof canvas.requestPointerLock !== 'function') return false;
    try {
      const maybePromise = canvas.requestPointerLock();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  function exitPointerLock() {
    if (typeof document !== 'undefined' && typeof document.exitPointerLock === 'function') {
      if (document.pointerLockElement === canvas || pointerLocked) {
        try {
          document.exitPointerLock();
        } catch {}
      }
    }
    if (pointerLocked && (typeof document === 'undefined' || document.pointerLockElement !== canvas)) {
      pointerLocked = false;
      if (typeof onPointerLockChange === 'function') {
        onPointerLockChange(false);
      }
      emitHudUpdate();
    }
  }

  function handlePointerLockChange() {
    const nextLocked =
      typeof document !== 'undefined' && document.pointerLockElement === canvas;
    if (nextLocked === pointerLocked) return;
    pointerLocked = nextLocked;
    if (pointerLocked) {
      pointerDrag.active = false;
      if (controls) controls.autoRotate = false;
    }
    if (typeof onPointerLockChange === 'function') {
      onPointerLockChange(pointerLocked);
    }
    emitHudUpdate();
  }

  function handlePointerLockError() {
    if (pointerLocked) {
      pointerLocked = false;
      if (typeof onPointerLockChange === 'function') {
        onPointerLockChange(false);
      }
      emitHudUpdate();
    }
  }

  function setRaycasterFromClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    return true;
  }

  function raycastCabAtNdc(ndcVec) {
    if (state.cameraView !== 'cab' || !cab || typeof cab.getInteractiveMeshes !== 'function') {
      return null;
    }
    const meshes = cab.getInteractiveMeshes();
    if (!Array.isArray(meshes) || meshes.length === 0) return null;
    raycaster.setFromCamera(ndcVec, camera);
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

  function raycastCabAtClient(clientX, clientY) {
    if (state.cameraView !== 'cab' || !cab || typeof cab.getInteractiveMeshes !== 'function') {
      return null;
    }
    if (!setRaycasterFromClient(clientX, clientY)) return null;
    return raycastCabAtNdc(pointerNdc);
  }

  function raycastEngineAtNdc(ndcVec) {
    if (
      state.cameraView !== 'engine' ||
      !engineBay ||
      typeof engineBay.getInteractiveMeshes !== 'function'
    ) {
      return null;
    }
    const meshes = engineBay.getInteractiveMeshes();
    if (!Array.isArray(meshes) || meshes.length === 0) return null;
    raycaster.setFromCamera(ndcVec, camera);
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

  function raycastEngineAtClient(clientX, clientY) {
    if (
      state.cameraView !== 'engine' ||
      !engineBay ||
      typeof engineBay.getInteractiveMeshes !== 'function'
    ) {
      return null;
    }
    if (!setRaycasterFromClient(clientX, clientY)) return null;
    return raycastEngineAtNdc(pointerNdc);
  }

  function executeCabHit(hit) {
    if (!hit) return false;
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
    } else if (typeof onCabInteract === 'function') {
      onCabInteract({ id: hit.id, label: hit.label });
    }
    return true;
  }

  function applyPointerLockOrbitDelta(mx, my) {
    if (!controls) return;
    controls.autoRotate = false;
    tmpOrbitOffset.copy(camera.position).sub(controls.target);
    if (tmpOrbitOffset.lengthSq() < 1e-5) return;
    tmpOrbitSpherical.setFromVector3(tmpOrbitOffset);
    const sens = 0.0032;
    tmpOrbitSpherical.theta -= mx * sens;
    tmpOrbitSpherical.phi = clamp(
      tmpOrbitSpherical.phi - my * sens,
      Number.isFinite(controls.minPolarAngle) ? controls.minPolarAngle : 0.08,
      Number.isFinite(controls.maxPolarAngle) ? controls.maxPolarAngle : Math.PI * 0.475
    );
    tmpOrbitOffset.setFromSpherical(tmpOrbitSpherical);
    camera.position.copy(controls.target).add(tmpOrbitOffset);
    camera.lookAt(controls.target);
    tmpCurrentLook.copy(controls.target);
  }

  function handlePointerLockMouseMove(e) {
    if (!isPointerLocked()) return;
    if (e.__agyPlHandled) return;
    e.__agyPlHandled = true;

    const mx = clamp(Number(e.movementX) || 0, -180, 180);
    const my = clamp(Number(e.movementY) || 0, -180, 180);

    if (state.mode === 'walk' || state.cameraView === 'walk') {
      const sens = 0.0024;
      state.walkYaw = normalizeAngle(state.walkYaw - mx * sens);
      state.walkPitch = clamp(state.walkPitch - my * sens, WALK_PITCH_MIN, WALK_PITCH_MAX);
      return;
    }

    if (state.cameraView === 'cab') {
      cabLook.animating = false;
      const yawSens = 0.0026;
      const pitchSens = 0.0022;
      cabLook.targetYaw = clamp(cabLook.targetYaw - mx * yawSens, CAB_YAW_MIN, CAB_YAW_MAX);
      cabLook.targetPitch = clamp(cabLook.targetPitch - my * pitchSens, CAB_PITCH_MIN, CAB_PITCH_MAX);

      // Centered crosshair raycast while Pointer Locked in Cab mode!
      const hit = raycastCabAtNdc(tmpCenterNdc);
      const nextId = hit ? hit.id : null;
      if (nextId !== cabLook.hoveredId) {
        cabLook.hoveredId = nextId;
        if (typeof cab?.setHoveredItem === 'function') cab.setHoveredItem(nextId);
      }
      if (typeof onCabHover === 'function') {
        const vp = getViewportSize();
        onCabHover(
          hit ? { id: hit.id, label: hit.label, screenX: vp.width * 0.5, screenY: vp.height * 0.5 } : null
        );
      }
      return;
    }

    if (state.cameraView === 'orbit' || state.cameraView === 'engine' || state.mode === 'overview') {
      applyPointerLockOrbitDelta(mx, my);
      if (state.cameraView === 'engine') {
        const hit = raycastEngineAtNdc(tmpCenterNdc);
        const nextPart = hit ? hit.id : null;
        if (nextPart !== engineInspectState.hoveredPartId) {
          engineInspectState.hoveredPartId = nextPart;
          if (typeof engineBay?.setHoveredPart === 'function') {
            engineBay.setHoveredPart(nextPart);
          }
        }
        if (typeof onEnginePartHover === 'function') {
          const vp = getViewportSize();
          onEnginePartHover(
            hit
              ? { id: hit.id, label: hit.label, info: hit.info, screenX: vp.width * 0.5, screenY: vp.height * 0.5 }
              : null
          );
        }
      }
      return;
    }

    // Chase / Hood / Bird modes: true GTA V 360° free-orbit around the 2009 F-150!
    const sensX = 0.0032;
    const sensY = 0.0026;
    if (mx !== 0 || my !== 0) {
      chaseYawOffset = normalizeAngle(chaseYawOffset - mx * sensX);
      chasePitchOffset = clamp(chasePitchOffset + my * sensY, CHASE_PITCH_MIN, CHASE_PITCH_MAX);
      chaseOrbitIdleTimer = 0;
    }
  }

  function handleCanvasPointerDown(e) {
    unlockSpatialAudioOnGesture();
    if (typeof e.button === 'number' && e.button !== 0) return;

    // While Pointer Locked, left-clicking interacts cleanly via centered reticle (Cab / Engine / Walk)!
    if (isPointerLocked()) {
      if (state.cameraView === 'cab') {
        const hit = raycastCabAtNdc(tmpCenterNdc);
        if (hit) executeCabHit(hit);
      } else if (state.cameraView === 'engine') {
        const hit = raycastEngineAtNdc(tmpCenterNdc);
        if (hit) {
          if (typeof engineBay?.triggerPartInspect === 'function') {
            engineBay.triggerPartInspect(hit.id);
          }
          if (typeof onEnginePartClick === 'function') {
            onEnginePartClick({ id: hit.id, label: hit.label, info: hit.info });
          }
        }
      } else if (state.mode === 'walk' && state.activeInteractable) {
        triggerWalkInteract(state.activeInteractable);
      }
      return;
    }

    const kind =
      state.cameraView === 'cab'
        ? 'cab'
        : state.mode === 'walk'
          ? 'walk'
          : state.cameraView === 'engine'
            ? 'engine'
            : state.cameraView === 'orbit' || state.mode === 'overview'
              ? 'orbit'
              : 'chase';

    pointerDrag.active = true;
    pointerDrag.kind = kind;
    pointerDrag.pointerId = e.pointerId;
    pointerDrag.startX = e.clientX;
    pointerDrag.startY = e.clientY;
    pointerDrag.lastX = e.clientX;
    pointerDrag.lastY = e.clientY;
    pointerDrag.totalMoved = 0;

    if (
      kind !== 'engine' &&
      kind !== 'orbit' &&
      typeof canvas.setPointerCapture === 'function' &&
      e.pointerId !== undefined
    ) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
    }
  }

  function handleCanvasPointerMove(e) {
    if (isPointerLocked()) return;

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
      return;
    }

    if (pointerDrag.active && pointerDrag.kind === 'orbit') {
      const dx = e.clientX - pointerDrag.lastX;
      const dy = e.clientY - pointerDrag.lastY;
      pointerDrag.lastX = e.clientX;
      pointerDrag.lastY = e.clientY;
      pointerDrag.totalMoved += Math.hypot(dx, dy);
      return;
    }

    // Unlocked Click-and-Drag Orbit in Chase / Hood / Bird Mode!
    if (
      pointerDrag.active &&
      pointerDrag.kind === 'chase' &&
      (pointerDrag.pointerId === null || e.pointerId === pointerDrag.pointerId)
    ) {
      const dx = e.clientX - pointerDrag.lastX;
      const dy = e.clientY - pointerDrag.lastY;
      pointerDrag.lastX = e.clientX;
      pointerDrag.lastY = e.clientY;
      pointerDrag.totalMoved += Math.hypot(dx, dy);

      if (pointerDrag.totalMoved >= 3) {
        const sensX = isMobile ? 0.0068 : 0.0054;
        const sensY = isMobile ? 0.0052 : 0.0042;
        chaseYawOffset = normalizeAngle(chaseYawOffset - dx * sensX);
        chasePitchOffset = clamp(chasePitchOffset + dy * sensY, CHASE_PITCH_MIN, CHASE_PITCH_MAX);
        chaseOrbitIdleTimer = 0;
        if (canvas?.style) canvas.style.cursor = 'grabbing';
      }
    } else if (canvas?.style && state.cameraView === 'chase') {
      canvas.style.cursor = 'grab';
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

    if (
      kind !== 'engine' &&
      kind !== 'orbit' &&
      typeof canvas.releasePointerCapture === 'function' &&
      pid !== null &&
      pid !== undefined
    ) {
      try {
        canvas.releasePointerCapture(pid);
      } catch {}
    }

    if (!wasClick) {
      if (
        canvas?.style &&
        (state.cameraView === 'cab' ||
          state.mode === 'walk' ||
          state.cameraView === 'engine' ||
          state.cameraView === 'chase')
      ) {
        canvas.style.cursor = 'grab';
      }
      return;
    }

    const isMouseDesktop = !isMobile && e.pointerType !== 'touch';
    let interacted = false;

    if (kind === 'cab' && state.cameraView === 'cab') {
      const hit = raycastCabAtClient(e.clientX, e.clientY);
      if (hit) {
        interacted = executeCabHit(hit);
      }
    } else if (kind === 'engine' && state.cameraView === 'engine') {
      const hit = raycastEngineAtClient(e.clientX, e.clientY);
      if (hit) {
        interacted = true;
        if (typeof engineBay?.triggerPartInspect === 'function') {
          engineBay.triggerPartInspect(hit.id);
        }
        if (typeof onEnginePartClick === 'function') {
          onEnginePartClick({ id: hit.id, label: hit.label, info: hit.info });
        }
      }
    } else if (kind === 'walk' && state.mode === 'walk') {
      if (state.activeInteractable) {
        interacted = Boolean(triggerWalkInteract(state.activeInteractable));
      }
    }

    // Clean click on empty 3D canvas on desktop engages True GTA Pointer Lock mouse look!
    if (!interacted && isMouseDesktop && !isPointerLocked() && !isOverlayBlockingPointerLock()) {
      requestPointerLock();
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
    unlockSpatialAudioOnGesture();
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
          triggerInteract();
        }
      } else {
        triggerInteract();
      }
    } else if (code === 'KeyL' && !e.repeat) {
      if (isPointerLocked()) {
        exitPointerLock();
      } else {
        requestPointerLock();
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
      if (spatialAudio && typeof spatialAudio.setMuted === 'function') {
        try {
          spatialAudio.setMuted(true);
        } catch {}
      }
    } else {
      audio.setSuspended(false);
      if (spatialAudio && typeof spatialAudio.setMuted === 'function') {
        try {
          spatialAudio.setMuted(!audio.isEnabled());
        } catch {}
      }
    }
  }

  // --- WebGL Context-Lost & Restored Crash Protection ---
  function handleWebGLContextLost(e) {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    webglContextLost = true;
    clearInputs();
    exitPointerLock();
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    audio.setSuspended(true);
    if (typeof onWebGLStatus === 'function') {
      onWebGLStatus('lost', { reason: 'webglcontextlost' });
    }
    emitHudUpdate();
  }

  function handleWebGLContextRestored() {
    webglContextLost = false;
    try {
      resize();
      if (aaaPipeline && !aaaPipelineFailed && typeof aaaPipeline.syncMaterials === 'function') {
        aaaPipeline.syncMaterials(scene);
      }
      syncWorldModeVisibility();
      if (worldMode !== 'real3d') {
        updateWorldPartitionCulling(camera.position.x, camera.position.z);
      }
    } catch {}
    audio.setSuspended(false);
    if (typeof onWebGLStatus === 'function') {
      onWebGLStatus('restored', { reason: 'webglcontextrestored' });
    }
    if (!disposed && rafId === null && typeof requestAnimationFrame === 'function') {
      lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      rafId = requestAnimationFrame(tick);
    }
    emitHudUpdate();
  }

  let resizeObserver = null;
  const webglDomEl = renderer?.domElement || canvas;
  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', handleCanvasPointerDown);
    canvas.addEventListener('pointermove', handleCanvasPointerMove);
    canvas.addEventListener('pointerup', handleCanvasPointerUp);
    canvas.addEventListener('pointercancel', handleCanvasPointerUp);
    canvas.addEventListener('pointerleave', handleCanvasPointerLeave);
    canvas.addEventListener('mousemove', handlePointerLockMouseMove);
  }
  if (webglDomEl && typeof webglDomEl.addEventListener === 'function') {
    webglDomEl.addEventListener('webglcontextlost', handleWebGLContextLost, false);
    webglDomEl.addEventListener('webglcontextrestored', handleWebGLContextRestored, false);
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
    document.addEventListener('pointerlockchange', handlePointerLockChange);
    document.addEventListener('pointerlockerror', handlePointerLockError);
    document.addEventListener('mousemove', handlePointerLockMouseMove);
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

    const pumpedBurstGal = fuelAnim.addGal * eased;
    const deltaGal = Math.max(0, pumpedBurstGal - fuelAnim.lastDeltaGal);
    fuelAnim.lastDeltaGal = pumpedBurstGal;

    if (fuelAnim.isTerminalSession) {
      pumpSession.sessionGallons += deltaGal;
      const netUnit = fuelAnim.unitPrice * (1 - fuelAnim.cashbackRate);
      state.totalSpent += deltaGal * netUnit;
      state.savedVsLa += deltaGal * Math.max(0, LA_METRO_REG87_PRICE - netUnit);
    }

    const displayGal = fuelAnim.isTerminalSession ? pumpSession.sessionGallons : pumpedBurstGal;
    const displayDollars = displayGal * fuelAnim.unitPrice;
    const liveReceipt = buildPumpReceipt(displayGal, fuelAnim.unitPrice, fuelAnim.cashbackRate);

    // Tick the physical 3D fuel dispenser digital LCD readout + GTA Pump HUD live in real time!
    if (fuelAnim.physicalPump && fuelAnim.stationId && typeof stations?.updatePumpReadout === 'function') {
      try {
        stations.updatePumpReadout(fuelAnim.stationId, displayGal, displayDollars, fuelAnim.unitPrice);
      } catch {}
    }
    if (typeof onPumpUpdate === 'function') {
      onPumpUpdate({
        active: u < 1,
        done: u >= 1,
        mode: fuelAnim.mode,
        stationId: fuelAnim.stationId,
        pumpId: fuelAnim.pumpId,
        pumpNum: pumpSession.pumpNum,
        gallons: displayGal,
        dollars: displayDollars,
        unitPrice: fuelAnim.unitPrice,
        fuelGal: round2(state.fuelGal),
        tankCap: state.tankCap,
        receipt: liveReceipt,
      });
    }

    if (u >= 1) {
      state.fuelGal = fuelAnim.toGal;
      const wasPhysical = fuelAnim.physicalPump;
      const wasTerminal = fuelAnim.isTerminalSession;
      fuelAnim.active = false;
      fuelAnim.physicalPump = false;
      if (wasPhysical) {
        audio.setPumping(false);
        audio.playPumpShutoff();
        if (!wasTerminal && typeof stations?.stopPumping === 'function') {
          try {
            stations.stopPumping();
          } catch {}
        }
      }
      if (typeof onPumpUpdate === 'function') {
        onPumpUpdate({
          active: false,
          done: true,
          mode: fuelAnim.mode,
          stationId: fuelAnim.stationId,
          pumpId: fuelAnim.pumpId,
          gallons: displayGal,
          dollars: displayDollars,
          unitPrice: fuelAnim.unitPrice,
          fuelGal: round2(state.fuelGal),
          tankCap: state.tankCap,
          receipt: liveReceipt,
        });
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
    state.walkY = lerp(state.walkY, targetWalkY, dampFactor(worldMode === 'real3d' ? 14 : 22, dt));
    state.surfaceType = getSurfaceTypeSafe(state.walkX, state.walkZ);

    const horizSpeed = Math.hypot(state.walkVelX, state.walkVelZ);
    if (horizSpeed > 0.45) {
      state.walkBobPhase += dt * (keys.shift ? 12.5 : 8.8);
      const bobTarget =
        Math.sin(state.walkBobPhase) * 0.042 * clamp(horizSpeed / WALK_SPEED_MPS, 0, 1.2);
      state.walkBobY = lerp(state.walkBobY, bobTarget, dampFactor(14, dt));

      // Surface-aware rhythmic footstep audio synced to stride troughs (HRTF spatial reverb + legacy fallback)
      const stepCycle = Math.floor(state.walkBobPhase / Math.PI);
      if (stepCycle !== lastWalkStepCycle) {
        lastWalkStepCycle = stepCycle;
        const zone = detectInteriorZone(state.walkX, state.walkZ);
        const footSurface =
          zone.reverbZone === 'cstore'
            ? 'tile'
            : zone.reverbZone === 'garage'
              ? 'concrete'
              : zone.reverbZone === 'lounge'
                ? 'wood'
                : state.surfaceType;
        if (spatialAudio && typeof spatialAudio.playFootstep === 'function' && audio.isEnabled()) {
          spatialAudio.playFootstep(footSurface);
        } else {
          audio.playFootstep(state.surfaceType);
        }
      }
    } else {
      state.walkBobY = lerp(state.walkBobY, 0, dampFactor(10, dt));
    }

    if (worldMode === 'real3d') {
      const rDist = Math.hypot(state.walkX, state.walkZ);
      if (rDist > REAL3D_HARD_RADIUS) {
        const s = REAL3D_HARD_RADIUS / rDist;
        state.walkX *= s;
        state.walkZ *= s;
      }
    } else {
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
    const inReal3d = worldMode === 'real3d';
    const nearest = inReal3d ? nearestResult : findNearestSplineSample(state.truckX, state.truckZ);
    const surface = getSurfaceTypeSafe(state.truckX, state.truckZ);
    state.surfaceType = surface;
    const isOffPavement = !inReal3d && (surface === 'dirt' || surface === 'sand');

    const absMph = Math.abs(state.speedMph);
    const speedNorm = clamp(absMph / MAX_SPEED_MPH, 0, 1);
    const maxSteerRad = lerp(0.50, 0.13, Math.pow(speedNorm, 0.72));

    if (state.mode === 'cruise' && !inReal3d) {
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

      const postNear = inReal3d ? nearestResult : findNearestSplineSample(state.truckX, state.truckZ);
      enforceWorldSoftBoundary(dt, postNear);
    }

    if (!inReal3d) {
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
      if (
        worldMode === 'real3d' &&
        state.cameraView !== 'cab' &&
        state.cameraView !== 'engine' &&
        state.cameraView !== 'walk'
      ) {
        applyReal3DCameraClip(tmpCurrentLook, camera.position, dt, true);
      }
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
      real3dClipRatio = 1;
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
      if (state.cameraView === 'engine') {
        real3dClipRatio = 1;
      }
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
        if (worldMode === 'real3d' && state.cameraView !== 'engine') {
          applyReal3DCameraClip(controls.target, camera.position, dt, true);
          camera.lookAt(controls.target);
        }
        tmpCurrentLook.copy(controls.target);
      }
      return;
    }

    if (controls && controls.enabled) {
      controls.enabled = false;
    }

    const absMph = Math.abs(state.speedMph);
    const speedRatio = clamp(absMph / MAX_SPEED_MPH, 0, 1);
    const speedFovRatio = clamp(absMph / 75.0, 0, 1);

    // Longitudinal acceleration spring lag for tactile chase-cam weight
    const accelMphPerSec = (state.speedMph - prevSpeedMphForFeel) / Math.max(dt, 0.005);
    prevSpeedMphForFeel = state.speedMph;
    const springTargetLag =
      absMph > 1.2
        ? clamp(accelMphPerSec * 0.032 + (state.braking ? -0.45 : state.throttle * 0.35), -0.85, 1.15)
        : 0;
    const springStiff = 28.0;
    const springDamp = 10.2;
    chaseSpringLagVel += ((springTargetLag - chaseSpringLag) * springStiff - chaseSpringLagVel * springDamp) * dt;
    chaseSpringLag = clamp(chaseSpringLag + chaseSpringLagVel * dt, -1.0, 1.35);

    // Subtle steering turn look-ahead (smoothly anticipates turns in Chase & Hood views)
    const targetLookAhead =
      absMph > 1.5 ? clamp(state.steerAngle * 4.4 * (0.35 + speedFovRatio * 0.65), -2.4, 2.4) : 0;
    chaseLookAheadLat = lerp(chaseLookAheadLat, targetLookAhead, dampFactor(7.0, dt));

    // Subtle road-surface micro camera shake (smooth asphalt micro-hum vs dirt/sand shoulder; ZERO when parked/cab/engine!)
    const isOffRoadSurf = state.surfaceType === 'dirt' || state.surfaceType === 'sand';
    const shakeAmp =
      absMph > 1.5 && (state.cameraView === 'chase' || state.cameraView === 'hood')
        ? isOffRoadSurf
          ? 0.032 * speedFovRatio + 0.044 * state.offroadDust
          : 0.0085 * speedFovRatio
        : 0;
    const rawShakeY =
      shakeAmp > 0
        ? (Math.sin(timeSec * 37.0) * 0.6 + Math.sin(timeSec * 61.3) * 0.4) * shakeAmp
        : 0;
    const rawShakeX =
      shakeAmp > 0 ? Math.sin(timeSec * 29.7 + 1.1) * 0.38 * shakeAmp : 0;
    roadShakeSmoothY = lerp(roadShakeSmoothY, rawShakeY, dampFactor(26, dt));
    roadShakeSmoothX = lerp(roadShakeSmoothX, rawShakeX, dampFactor(26, dt));

    if (state.cameraView === 'cab') {
      real3dClipRatio = 1;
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

      // Strictly zero micro-shake when stationary or inspecting inside cab
      const targetBounce =
        absMph > 1.5
          ? (Math.sin(timeSec * 12.5) * 0.0035 + Math.sin(timeSec * 21.0) * 0.0018) *
            (speedFovRatio * 0.65 + state.offroadDust * 1.35)
          : 0;
      cabLook.headBounceY = lerp(cabLook.headBounceY, targetBounce, dampFactor(14, dt));

      updateCabCameraImmediate();

      const targetFov = getCabBaseFov() + speedFovRatio * 4.5;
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
        ? 4.6 + speedRatio * 3.6
        : 2.2;
    chaseHeading = normalizeAngle(chaseHeading + headingErr * dampFactor(followRate, dt));

    tmpChaseFwd.set(Math.sin(chaseHeading), 0, Math.cos(chaseHeading));
    tmpChaseRight.set(-Math.cos(chaseHeading), 0, Math.sin(chaseHeading));

    if (state.cameraView === 'hood') {
      tmpDesiredCamPos
        .copy(tmpTruckPos)
        .addScaledVector(tmpTruckForward, 0.45)
        .addScaledVector(tmpTruckUp, 1.88 + roadShakeSmoothY * 0.65)
        .addScaledVector(tmpTruckRight, roadShakeSmoothX * 0.5);
      tmpDesiredLook
        .copy(tmpTruckPos)
        .addScaledVector(tmpTruckForward, 38)
        .addScaledVector(tmpTruckUp, 1.32)
        .addScaledVector(tmpTruckLeft, chaseLookAheadLat * 2.4);

      camera.position.copy(tmpDesiredCamPos);
      tmpCurrentLook.copy(tmpDesiredLook);
      camera.lookAt(tmpCurrentLook);

      // Dynamic speed FOV boost: +0° at 0 mph -> +8° at 75+ mph
      const targetFov = 60 + speedFovRatio * 8.0;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(5.8, dt));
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

      let birdClipped = false;
      if (worldMode === 'real3d') {
        tmpPos.set(tmpTruckPos.x, tmpTruckPos.y + 1.85, tmpTruckPos.z);
        birdClipped = applyReal3DCameraClip(tmpPos, tmpDesiredCamPos, dt, false);
      }

      if (camera.position.distanceTo(tmpDesiredCamPos) > 180) {
        camera.position.copy(tmpDesiredCamPos);
        if (!birdClipped) {
          camera.position
            .addScaledVector(tmpChaseFwd, -18)
            .addScaledVector(WORLD_UP, 14);
        }
        tmpCurrentLook.copy(tmpDesiredLook);
      } else {
        camera.position.lerp(tmpDesiredCamPos, dampFactor(birdClipped ? 22.0 : 4.4, dt));
        if (birdClipped) {
          applyReal3DCameraClip(tmpPos, camera.position, dt, true);
        }
        tmpCurrentLook.lerp(tmpDesiredLook, dampFactor(6.8, dt));
      }
      camera.lookAt(tmpCurrentLook);

      const targetFov = 50;
      if (Math.abs(targetFov - camera.fov) > 0.04) {
        camera.fov = lerp(camera.fov, targetFov, dampFactor(5, dt));
        camera.updateProjectionMatrix();
      }
    } else {
      // True GTA V 360° Free-Orbit Chase Camera (Pointer Lock + Unlocked Drag-Orbit)
      // Gently re-centers behind the F-150 ONLY after 2.4s of driving with zero mouse movement!
      const isDraggingChase = pointerDrag.active && pointerDrag.kind === 'chase';
      if (!isDraggingChase && absMph > 2.5) {
        chaseOrbitIdleTimer += dt;
        if (chaseOrbitIdleTimer >= CHASE_RECENTER_DELAY) {
          const recenterRate = dampFactor(2.4, dt);
          chaseYawOffset = normalizeAngle(chaseYawOffset * (1 - recenterRate));
          chasePitchOffset = lerp(chasePitchOffset, 0, recenterRate);
          if (Math.abs(chaseYawOffset) < 0.002) chaseYawOffset = 0;
          if (Math.abs(chasePitchOffset) < 0.002) chasePitchOffset = 0;
        }
      } else if (isDraggingChase) {
        chaseOrbitIdleTimer = 0;
      }

      const backDist = 10.2 + speedRatio * 1.2 + chaseSpringLag + (state.reversing ? 1.2 : 0);
      const heightOffset = 4.05 + speedRatio * 0.24 + (state.reversing ? 0.6 : 0);
      const pivotY = 1.65;
      const baseHeightDelta = heightOffset - pivotY;
      const orbitDist = Math.hypot(backDist, baseHeightDelta);
      const baseElev = Math.atan2(baseHeightDelta, backDist);
      const effElev = clamp(baseElev + chasePitchOffset, 0.05, 1.05);
      const horizDist = orbitDist * Math.cos(effElev);
      const vertOffset = pivotY + orbitDist * Math.sin(effElev);

      const effHeading = normalizeAngle(chaseHeading + chaseYawOffset);
      tmpChaseFwd.set(Math.sin(effHeading), 0, Math.cos(effHeading));
      tmpChaseRight.set(-Math.cos(effHeading), 0, Math.sin(effHeading));

      const orbitBlend = clamp(
        (Math.abs(chaseYawOffset) + Math.abs(chasePitchOffset)) * 2.5,
        0,
        1
      );
      const steerLateral = state.steerAngle * 1.85 * speedRatio * (1 - orbitBlend);

      tmpDesiredCamPos
        .copy(tmpTruckPos)
        .addScaledVector(tmpChaseFwd, -horizDist)
        .addScaledVector(WORLD_UP, vertOffset + roadShakeSmoothY)
        .addScaledVector(tmpChaseRight, steerLateral + roadShakeSmoothX);

      const camGroundY = getGroundYSafe(tmpDesiredCamPos.x, tmpDesiredCamPos.z, tmpTruckPos.y);
      const minCamY = Math.max(tmpTruckPos.y + 1.15, camGroundY + 1.35);
      if (tmpDesiredCamPos.y < minCamY) tmpDesiredCamPos.y = minCamY;

      const lookFwdDist = lerp(8.2, 1.2, orbitBlend);
      tmpDesiredLook
        .copy(tmpTruckPos)
        .addScaledVector(tmpChaseFwd, lookFwdDist)
        .addScaledVector(tmpTruckLeft, chaseLookAheadLat * (1 - orbitBlend))
        .addScaledVector(WORLD_UP, lerp(1.5, 1.55, orbitBlend));

      let chaseClipped = false;
      if (worldMode === 'real3d') {
        tmpPos.set(tmpTruckPos.x, tmpTruckPos.y + 1.85, tmpTruckPos.z);
        chaseClipped = applyReal3DCameraClip(tmpPos, tmpDesiredCamPos, dt, false);
      }

      if (camera.position.distanceTo(tmpDesiredCamPos) > 180) {
        camera.position.copy(tmpDesiredCamPos);
        if (!chaseClipped) {
          camera.position
            .addScaledVector(tmpChaseFwd, -12)
            .addScaledVector(WORLD_UP, 5.5);
        }
        tmpCurrentLook.copy(tmpDesiredLook);
      } else {
        const posFollowRate = chaseClipped ? 22.0 : isDraggingChase || isPointerLocked() ? 16.0 : 6.8;
        camera.position.lerp(tmpDesiredCamPos, dampFactor(posFollowRate, dt));
        if (chaseClipped) {
          // Guarantee camera.position itself never lingers behind a clipped photogrammetry building wall
          applyReal3DCameraClip(tmpPos, camera.position, dt, true);
        }
        tmpCurrentLook.lerp(tmpDesiredLook, dampFactor(isDraggingChase || isPointerLocked() ? 18.0 : 10.5, dt));
      }
      camera.lookAt(tmpCurrentLook);

      // Dynamic speed FOV boost: +0° at 0 mph -> +8° at 75+ mph, damped cleanly
      const targetFov = 52 + speedFovRatio * 8.0;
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

  // Zero-GC reusable interior state bag passed to stations & venueInteriors
  const interiorState = {
    isNight: false,
    nightFactor: 0,
    mode: 'cruise',
    mile: 0,
    fuelGal: START_FUEL_GAL,
    tankCap: 36,
    lovesAppActive: false,
    cameraPos: camera.position,
  };

  function syncAtmosphereAndLighting(dt, isIndoors) {
    let atmoRes = null;
    if (atmosphere && typeof atmosphere.update === 'function') {
      atmoSunState.progress = state.effectiveSkyT;
      atmoSunState.skyT = state.effectiveSkyT;
      atmoSunState.mile = state.mile;
      atmoSunState.isIndoors = isIndoors;
      atmoSunState.cameraPos = camera.position;
      try {
        atmoRes = atmosphere.update(dt, atmoSunState, camera, graphicsOptions.timeOfDay);
      } catch {
        atmoRes = null;
      }
    }

    if (atmoRes) {
      if (aaaPipeline && !aaaPipelineFailed) {
        try {
          if (typeof aaaPipeline.updateSun === 'function') {
            aaaPipeline.updateSun(atmoRes.sunDir, atmoRes.sunColor, atmoRes.sunIntensity);
          }
          if (iblRefreshCooldown > 0) {
            iblRefreshCooldown = Math.max(0, iblRefreshCooldown - dt);
          }
          if ((atmoRes.iblDirty || forceIblRefresh) && iblRefreshCooldown <= 0 && typeof aaaPipeline.updateIBL === 'function') {
            const skyScene = typeof atmosphere.getSkyScene === 'function' ? atmosphere.getSkyScene() : null;
            if (skyScene) {
              aaaPipeline.updateIBL(skyScene);
              forceIblRefresh = false;
              iblRefreshCooldown = 0.45;
            }
          }
        } catch {}
      }

      // Sync ambient fill & fallback directional lights with physical Kelvin sun/sky
      // (Rebalanced to stay crisp under AAA pipeline LightProbe + envMap + CSM!)
      const nf = clamp(Number(atmoRes.nightFactor) || 0, 0, 1);
      const aaaActive = Boolean(aaaPipeline && !aaaPipelineFailed);
      if (worldMode === 'real3d') {
        if (atmoRes.skyColor) real3dHemiLight.color.copy(atmoRes.skyColor);
        if (atmoRes.ambientColor) real3dHemiLight.groundColor.copy(atmoRes.ambientColor);
        real3dHemiLight.intensity = aaaActive ? lerp(0.48, 0.34, nf) : lerp(0.72, 0.44, nf);
        real3dAmbientLight.intensity = aaaActive ? lerp(0.10, 0.16, nf) : lerp(0.18, 0.24, nf);
        if (real3dSunLight.visible && atmoRes.sunDir) {
          real3dSunLight.color.copy(atmoRes.sunColor);
          real3dSunLight.intensity = atmoRes.sunIntensity;
          real3dSunLight.target.position.copy(tmpPlayerWorldPos);
          real3dSunLight.position
            .copy(tmpPlayerWorldPos)
            .addScaledVector(atmoRes.sunDir, 180);
          real3dSunLight.target.updateMatrixWorld();
        }
      } else {
        if (world?.hemiLight) {
          if (atmoRes.skyColor) world.hemiLight.color.copy(atmoRes.skyColor);
          if (atmoRes.ambientColor) world.hemiLight.groundColor.copy(atmoRes.ambientColor);
          const baseHemi = aaaActive ? lerp(0.48, 0.36, nf) : lerp(0.75, 0.48, nf);
          world.hemiLight.intensity = isIndoors ? Math.min(baseHemi, 0.28) : baseHemi;
        }
        const csmActive = Boolean(aaaActive && graphicsOptions.csm && aaaPipeline.getCSM?.());
        if (!csmActive && world?.sunLight && world.sunLight.visible && atmoRes.sunDir) {
          world.sunLight.color.copy(atmoRes.sunColor);
          world.sunLight.intensity = atmoRes.sunIntensity;
          world.sunLight.target.position.copy(tmpPlayerWorldPos);
          world.sunLight.position
            .copy(tmpPlayerWorldPos)
            .addScaledVector(atmoRes.sunDir, 165);
          world.sunLight.target.updateMatrixWorld();
        }
        if (world?.foliage && typeof world.foliage.setSunDirection === 'function' && atmoRes.sunDir) {
          world.foliage.setSunDirection(atmoRes.sunDir);
        }
      }
    }

    return atmoRes;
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
    tmpPlayerWorldPos.copy(tmpTruckPos);
    snapDrivingCameraToTruck();

    if (typeof world?.update === 'function') {
      world.update(0.016, initSample.t, camera.position);
    }
    syncAtmosphereAndLighting(0.016, false);
    if (aaaPipeline && !aaaPipelineFailed && typeof aaaPipeline.syncMaterials === 'function') {
      try {
        aaaPipeline.syncMaterials(scene);
      } catch {}
    }
    syncWorldModeVisibility();
    evaluatePitStop(true);
    emitHudUpdate();
  }

  function applyReal3DCameraVerticalSnap(deltaY, postTileUpdate = false) {
    if (!Number.isFinite(deltaY) || Math.abs(deltaY) < 1e-4) return;
    if (Math.abs(deltaY) > 1.5) {
      camera.position.y += deltaY;
      tmpCurrentLook.y += deltaY;
      if (controls?.target) {
        controls.target.y += deltaY;
      }
      if (camTransition.active) {
        camTransition.fromPos.y += deltaY;
        camTransition.toPos.y += deltaY;
        camTransition.fromTarget.y += deltaY;
        camTransition.toTarget.y += deltaY;
      }
      real3dClipRatio = 1;
      if (postTileUpdate) {
        if (state.mode === 'walk' || state.cameraView === 'walk') {
          updateWalkCameraImmediate();
        } else if (state.cameraView === 'cab') {
          if (truck?.group) truck.group.updateMatrixWorld(true);
          updateCabCameraImmediate();
        } else {
          camera.lookAt(tmpCurrentLook);
          if (controls && controls.enabled) {
            controls.update();
          }
        }
        camera.updateMatrixWorld(true);
      }
    } else if (state.cameraView === 'orbit' && controls?.target) {
      camera.position.y += deltaY;
      controls.target.y += deltaY;
      tmpCurrentLook.y += deltaY;
      if (postTileUpdate && controls.enabled) {
        controls.update();
        camera.updateMatrixWorld(true);
      }
    } else if (postTileUpdate) {
      if (state.mode === 'walk' || state.cameraView === 'walk') {
        updateWalkCameraImmediate();
        camera.updateMatrixWorld(true);
      } else if (state.cameraView === 'cab') {
        if (truck?.group) truck.group.updateMatrixWorld(true);
        updateCabCameraImmediate();
        camera.updateMatrixWorld(true);
      } else if (state.cameraView === 'hood') {
        camera.position.y += deltaY;
        tmpCurrentLook.y += deltaY;
        camera.lookAt(tmpCurrentLook);
        camera.updateMatrixWorld(true);
      }
    }
  }

  // --- Main Animation Loop ---
  let rafId = null;
  let lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let elapsedTimeSec = 0;
  let disposed = false;

  function tick(nowMs) {
    if (disposed || webglContextLost) return;
    rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(tick) : null;

    const rawDt = (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.001, 0.05);
    elapsedTimeSec += dt;
    smoothedFps = lerp(smoothedFps, clamp(1 / Math.max(dt, 0.001), 1, 144), 0.12);

    tmpPrevTruckPos.copy(tmpTruckPos);
    const inReal3d = worldMode === 'real3d';

    // 1. Step fuel/pump animation & driving / on-foot walk physics
    stepFuelAnimation(dt);
    stepDrivingPhysics(dt);

    // 2. Ground F-150 cleanly at all 4 wheels via world.getGroundY or Google 3D Tiles raycast
    if (inReal3d) {
      const calibrating = Boolean(google3d?.isCalibrating?.());
      const calibGen =
        typeof google3d?.getCalibrationGeneration === 'function'
          ? google3d.getCalibrationGeneration()
          : lastReal3dCalibGen;
      const genChanged = calibGen !== lastReal3dCalibGen;
      const settlingParked = real3dSettleTimer > 0 && Math.abs(state.speedMph) < 0.8;
      const gStats =
        !real3dCalibratedSettled && google3d && typeof google3d.getStats === 'function'
          ? google3d.getStats()
          : null;
      const firstStatsCalibrated = Boolean(gStats && gStats.groundCalibrated);

      if (calibrating || genChanged || settlingParked || firstStatsCalibrated) {
        const prevTruckY = state.truckY;
        const prevWalkY = state.walkY;
        lastReal3dCalibGen = calibGen;
        if (firstStatsCalibrated && !calibrating) {
          real3dCalibratedSettled = true;
        }
        updateTruckGroundingAndTransform(dt, true, true);
        if (state.mode === 'walk') {
          state.walkY = getGroundYSafe(state.walkX, state.walkZ, 0, true);
        }
        tmpPrevTruckPos.y = state.truckY;
        const deltaY = state.mode === 'walk' ? state.walkY - prevWalkY : state.truckY - prevTruckY;
        applyReal3DCameraVerticalSnap(deltaY, false);
      } else {
        updateTruckGroundingAndTransform(dt, false, false);
      }

      if (real3dSettleTimer > 0) {
        real3dSettleTimer = Math.max(0, real3dSettleTimer - dt);
      }
    } else {
      updateTruckGroundingAndTransform(dt, false, false);
    }

    if (state.mode === 'walk') {
      tmpPlayerWorldPos.set(state.walkX, state.walkY, state.walkZ);
    } else {
      tmpPlayerWorldPos.set(state.truckX, state.truckY, state.truckZ);
    }

    // 3. Smoothly shift sky time-of-day (automatically twilight at Phoenix campus / venues in custom mode)
    const inspectingPhoenixVenue = !inReal3d && Boolean(state.activeVenueId && state.activeVenueId !== 'truck');
    const activeX = tmpPlayerWorldPos.x;
    const activeZ = tmpPlayerWorldPos.z;
    const inPhoenixCampus = !inReal3d && isInsidePhoenixCampus(activeX, activeZ, 12);
    const routeT =
      typeof world?.getTFromMile === 'function'
        ? clamp(world.getTFromMile(state.mile), 0, 1)
        : clamp(state.mile / totalMiles, 0, 1);
    const targetSkyT = inReal3d
      ? state.effectiveSkyT
      : inspectingPhoenixVenue
        ? 0.96
        : inPhoenixCampus
          ? Math.max(routeT, 0.92)
          : routeT;
    state.effectiveSkyT = lerp(state.effectiveSkyT, targetSkyT, dampFactor(3.2, dt));

    // 4. Update Camera Director FIRST so Sky, World Partition, CSM shadow frustum & 3D Tiles track exact live camera
    if ((state.cameraView === 'cab' || state.cameraView === 'engine') && truck?.group) {
      truck.group.updateMatrixWorld(true);
    }
    stepCamera(dt, elapsedTimeSec);

    // 4b. True World Partition Visibility Culling every frame (slashes draw calls from 10,160 -> <600!)
    if (!inReal3d) {
      updateWorldPartitionCulling(camera.position.x, camera.position.z);
    }

    // 5. Stream Live Google Earth 3D Tiles when in 'real3d' mode, or update Custom World when in 'custom' mode
    const interiorZone = detectInteriorZone(activeX, activeZ);

    if (inReal3d) {
      if (google3d && typeof google3d.update === 'function') {
        try {
          google3d.update(dt, camera);
        } catch {}
      }
      // P0-R3D-2: If google3d.update() just updated its vertical street calibration on this frame,
      // re-snap truck, walk pose & camera immediately before rendering (zero 1-frame underground/sky flash)
      if (typeof google3d?.getCalibrationGeneration === 'function') {
        const postCalibGen = google3d.getCalibrationGeneration();
        if (postCalibGen !== lastReal3dCalibGen) {
          const prevTruckY = state.truckY;
          const prevWalkY = state.walkY;
          lastReal3dCalibGen = postCalibGen;
          updateTruckGroundingAndTransform(dt, true, true);
          if (state.mode === 'walk') {
            state.walkY = getGroundYSafe(state.walkX, state.walkZ, 0, true);
            tmpPlayerWorldPos.set(state.walkX, state.walkY, state.walkZ);
          } else {
            tmpPlayerWorldPos.set(state.truckX, state.truckY, state.truckZ);
          }
          tmpPrevTruckPos.y = state.truckY;
          const deltaY = state.mode === 'walk' ? state.walkY - prevWalkY : state.truckY - prevTruckY;
          applyReal3DCameraVerticalSnap(deltaY, true);
        }
      }
    } else {
      if (typeof world?.update === 'function') {
        world.update(dt, state.effectiveSkyT, camera.position);
      }
    }

    // Physical Sky, Volumetric Clouds, God Rays, Lens Flare, Stars, Fog, CSM Sun & SH LightProbe IBL
    const atmoRes = syncAtmosphereAndLighting(dt, interiorZone.isIndoors);
    if (!atmosphere) {
      updateFallbackFog(state.effectiveSkyT);
    }

    const liveNightFactor = atmoRes && Number.isFinite(atmoRes.nightFactor)
      ? clamp(atmoRes.nightFactor, 0, 1)
      : state.effectiveSkyT > 0.84
        ? 1
        : 0;
    const worldNight =
      typeof world?.isNight === 'boolean' ? world.isNight : state.effectiveSkyT > 0.84;
    const nextNight = atmoRes
      ? liveNightFactor > 0.55
      : inspectingPhoenixVenue || worldNight || state.effectiveSkyT > 0.84;
    if (nextNight !== state.isNight) {
      state.isNight = nextNight;
      syncPbrEnvironmentForNight(state.isNight);
      if (typeof truck?.setHeadlights === 'function') {
        truck.setHeadlights(state.isNight);
      }
    }

    // 6. Update F-150 Truck, Cab Cockpit & 5.4L V8 Engine Bay (100% active in BOTH Custom & Real Earth 3D!)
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

    // 7. Update Custom Walk-In Stations, Phoenix Venue Interiors, Venues GLSL Water & Living World Crowds/Traffic
    let passingCar = null;
    if (!inReal3d) {
      interiorState.isNight = state.isNight;
      interiorState.nightFactor = liveNightFactor;
      interiorState.mode = state.mode;
      interiorState.mile = state.mile;
      interiorState.fuelGal = state.fuelGal;
      interiorState.tankCap = state.tankCap;
      interiorState.lovesAppActive = state.lovesAppActive;
      interiorState.cameraPos = camera.position;

      if ((worldPartitionAnyStationVisible || fuelAnim.active) && typeof stations?.update === 'function') {
        stations.update(dt, tmpPlayerWorldPos, interiorState);
      }

      if (worldPartitionPhoenixVisible && typeof venueInteriors?.update === 'function') {
        venueInteriors.update(dt, tmpPlayerWorldPos, interiorState);
      }

      if (worldPartitionPhoenixVisible && typeof venues?.update === 'function') {
        venuesEnvState.sunDir = atmoRes?.sunDir || null;
        venuesEnvState.sunColor = atmoRes?.sunColor || null;
        venuesEnvState.skyColor = atmoRes?.skyColor || null;
        venuesEnvState.sunIntensity = atmoRes?.sunIntensity ?? 2.0;
        venuesEnvState.fogColor = atmoRes?.fogColor || null;
        venuesEnvState.cameraPos = camera.position;
        venuesEnvState.nightFactor = liveNightFactor;
        venues.update(dt, venuesEnvState);
      }

      const showLiving = Boolean(graphicsOptions.living);
      if (pedestrians) {
        if (pedestrians.group) pedestrians.group.visible = showLiving;
        if (showLiving && typeof pedestrians.update === 'function') {
          try {
            pedestrians.update(dt, tmpPlayerWorldPos, tmpTruckPos, camera.position);
          } catch {}
        }
      }

      if (aiTraffic) {
        if (aiTraffic.group) aiTraffic.group.visible = showLiving;
        if (showLiving && typeof aiTraffic.update === 'function') {
          tmpTruckVel.set(
            Math.sin(state.truckHeading) * state.speedMps,
            0,
            Math.cos(state.truckHeading) * state.speedMps
          );
          trafficTruckState.pos = tmpTruckPos;
          trafficTruckState.position = tmpTruckPos;
          trafficTruckState.heading = state.truckHeading;
          trafficTruckState.speedMph = state.speedMph;
          trafficTruckState.velocity = tmpTruckVel;
          try {
            aiTraffic.update(dt, trafficTruckState, camera.position);
            if (typeof aiTraffic.getNearestPassingCar === 'function') {
              trafficListenerOpt.heading = state.mode === 'walk' ? state.walkYaw : state.truckHeading;
              trafficListenerOpt.velocity = tmpTruckVel;
              passingCar = aiTraffic.getNearestPassingCar(tmpPlayerWorldPos, trafficListenerOpt);
            }
          } catch {}
        }
      }
    }

    // 8. Update 5.4L V8 Audio + 3D HRTF Spatial Audio (Reverb Zones, Doppler Pass-Bys & Ambient Soundscapes)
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

    if (spatialAudio && typeof spatialAudio.update === 'function') {
      camera.getWorldDirection(tmpCamFwd);
      spatialAudioState.listenerPos = camera.position;
      spatialAudioState.listenerForward = tmpCamFwd;
      spatialAudioState.listenerUp = camera.up;
      spatialAudioState.mile = state.mile;
      spatialAudioState.speedMph = Math.abs(state.speedMph);
      spatialAudioState.isNight = state.isNight;
      spatialAudioState.timeOfDay = graphicsOptions.timeOfDay;
      spatialAudioState.radioPlaying = radioPlaying;
      spatialAudioState.cameraView = state.cameraView;
      spatialAudioState.onFoot = state.mode === 'walk';
      spatialAudioState.walkSpeed =
        state.mode === 'walk' ? Math.hypot(state.walkVelX, state.walkVelZ) : 0;
      spatialAudioState.surface = state.surfaceType;
      spatialAudioState.reverbZone = interiorZone.reverbZone;
      spatialAudioState.interiorId = interiorZone.interiorId;
      spatialAudioState.passingCar = passingCar;
      try {
        spatialAudio.update(dt, spatialAudioState);
      } catch {}
    }

    // 9. Render frame via AAA EffectComposer Pipeline (with bulletproof direct WebGL fallback)
    if (aaaPipeline && !aaaPipelineFailed && typeof aaaPipeline.render === 'function') {
      const rawFocus =
        state.cameraView === 'engine'
          ? 2.4
          : state.cameraView === 'cab'
            ? 8.5
            : clamp(camera.position.distanceTo(tmpCurrentLook), 4.0, 120.0);
      const safeFocus = Number.isFinite(rawFocus) ? rawFocus : 14.0;
      aaaRenderState.camera = camera;
      aaaRenderState.cameraView = state.cameraView;
      aaaRenderState.inCab = state.cameraView === 'cab';
      aaaRenderState.isIndoors = Boolean(interiorZone.isIndoors);
      aaaRenderState.isWalking = state.mode === 'walk';
      aaaRenderState.speedMph = Math.abs(state.speedMph);
      aaaRenderState.nightFactor = liveNightFactor;
      aaaRenderState.time = elapsedTimeSec;
      aaaRenderState.dofFocus = safeFocus;
      aaaRenderState.focusDistance = safeFocus;
      try {
        aaaPipeline.render(dt, aaaRenderState);
      } catch (err) {
        aaaPipelineFailed = true;
        console.warn('[game-engine] AAA pipeline render failed, falling back to WebGLRenderer:', err?.message || err);
        syncWorldModeVisibility();
        renderer.render(scene, camera);
      }
    } else {
      try {
        renderer.render(scene, camera);
      } catch (err) {
        console.warn('[game-engine] WebGL render error:', err?.message || err);
      }
    }

    // 10. Throttled HUD telemetry update (~15 Hz)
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
      canvas.removeEventListener('mousemove', handlePointerLockMouseMove);
    }
    if (webglDomEl && typeof webglDomEl.removeEventListener === 'function') {
      webglDomEl.removeEventListener('webglcontextlost', handleWebGLContextLost);
      webglDomEl.removeEventListener('webglcontextrestored', handleWebGLContextRestored);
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
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      document.removeEventListener('pointerlockerror', handlePointerLockError);
      document.removeEventListener('mousemove', handlePointerLockMouseMove);
    }
    exitPointerLock();
    if (controls && typeof controls.dispose === 'function') {
      controls.dispose();
    }
    if (aaaPipeline && typeof aaaPipeline.dispose === 'function') {
      try {
        aaaPipeline.dispose();
      } catch {}
    }
    if (atmosphere && typeof atmosphere.dispose === 'function') {
      try {
        atmosphere.dispose();
      } catch {}
    }
    if (google3d && typeof google3d.dispose === 'function') {
      try {
        google3d.dispose();
      } catch {}
    }
    if (pedestrians && typeof pedestrians.dispose === 'function') {
      try {
        pedestrians.dispose();
      } catch {}
    }
    if (aiTraffic && typeof aiTraffic.dispose === 'function') {
      try {
        aiTraffic.dispose();
      } catch {}
    }
    if (spatialAudio && typeof spatialAudio.dispose === 'function') {
      try {
        spatialAudio.dispose();
      } catch {}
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
    scene.remove(real3dHemiLight, real3dAmbientLight, real3dSunLight, real3dSunLight.target);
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
    openTruckFuelDoor,
    isTruckFuelDoorOpen,
    openPumpTerminal,
    payAtPump,
    startAuthorizedPump,
    pauseAuthorizedPump,
    finishPumpSession,
    requestPointerLock,
    exitPointerLock,
    isPointerLocked,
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
    setWorldMode,
    getWorldMode,
    jumpRealLocation,
    getRealLocations,
    getRealAttribution,
    setGraphicsQuality,
    setGraphicsOptions,
    getGraphicsOptions,
    setTimeOfDay,
    getRenderStats,
    resize,
    dispose,
  };
}

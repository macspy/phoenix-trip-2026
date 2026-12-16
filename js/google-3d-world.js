/**
 * Google Maps Platform Photorealistic 3D Tiles World Engine
 * Powered by 3d-tiles-renderer@0.4.7 + Three.js r170 ESM + Draco 1.5.7
 *
 * Streams live real-world 3D photogrammetry buildings, streets, and terrain
 * across all 11 LA -> Scenic US-60 -> Phoenix GPS anchors using a SINGLE
 * lazy-initialized TilesRenderer session (1 billable root request per visit).
 *
 * Verified 3d-tiles-renderer@0.4.7 APIs:
 *  - `3d-tiles-renderer`: TilesRenderer
 *  - `3d-tiles-renderer/plugins`: GoogleCloudAuthPlugin, GLTFExtensionsPlugin,
 *    ReorientationPlugin, TileCompressionPlugin
 *  - ReorientationPlugin uses lat/lon in RADIANS and OBJECT_FRAME (+X=West, +Y=Up, +Z=North).
 *    Wrapping `tiles.group` in `northAlignGroup` (rotation.y = Math.PI) aligns the exported
 *    world group cleanly to standard Three.js coordinates: +Y = UP, -Z = NORTH, +X = EAST.
 */

import { TilesRenderer } from '3d-tiles-renderer';
import {
  GoogleCloudAuthPlugin,
  GLTFExtensionsPlugin,
  ReorientationPlugin,
  TileCompressionPlugin,
} from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// Verified HTTP-referrer-locked & tile.googleapis.com-only API key (overrideable via options.apiKey)
const DEFAULT_API_KEY = 'AIzaSyB1sRt4sN3o9gyfQQR0tske_smekWp1SkA';
const DEFAULT_DRACO_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const DEFAULT_ATTRIBUTION = '© Google · Photorealistic 3D Tiles';

const DEG2RAD = Math.PI / 180;
const MB = 1024 * 1024;

// Ground raycast & auto-calibration tuning
const RAY_MIN_ORIGIN_Y = 450;
const RAY_HEADROOM_Y = 180;
const RAY_DEPTH_BELOW_ZERO = 650;
const MAX_STEP_UP_M = 3.2;      // Climbs ramps, curbs & hills without snapping onto 4m+ awnings/roofs
const MAX_STEP_DOWN_M = 8.0;    // Smooth descent on embankments & highway off-ramps
const MAX_DROP_BELOW_M = 45.0;  // Allows landing from high spawn without locking onto corrupted pit meshes
const HIT_DEDUP_EPS_M = 0.25;
const GROUND_CACHE_SCALE = 3;   // ~0.33 m spatial grid cells
const GROUND_CACHE_TTL_FRAMES = 10;
const GROUND_CACHE_MAX_ENTRIES = 512;

// Tight 5-point street calibration cross around (0, 0) in meters (strictly inside open roadway)
const CALIBRATION_OFFSETS = [
  [0, 0],
  [3.5, 0],
  [-3.5, 0],
  [0, 3.5],
  [0, -3.5],
];

// Camera wall-occlusion padding against 3D photogrammetry buildings
const CAM_WALL_PADDING_M = 0.85;
const CAM_MIN_DIST_M = 1.4;
const CAM_RAY_NEAR_M = 0.65;
const CAM_MIN_GROUND_CLEARANCE_M = 0.65;

const QUALITY_PROFILES = Object.freeze({
  ultra: Object.freeze({
    tileFar: 1350,
    errorTarget: 16,
    maxDepth: 28,
    lruMinSize: 2000,
    lruMaxSize: 3000,
    lruMinBytes: 240 * MB,
    lruMaxBytes: 380 * MB,
    downloadMaxJobs: 24,
    parseMaxJobs: 8,
    castShadow: true,
    anisotropy: 4,
  }),
  high: Object.freeze({
    tileFar: 1200,
    errorTarget: 18,
    maxDepth: 26,
    lruMinSize: 1600,
    lruMaxSize: 2400,
    lruMinBytes: 180 * MB,
    lruMaxBytes: 300 * MB,
    downloadMaxJobs: 18,
    parseMaxJobs: 6,
    castShadow: true,
    anisotropy: 4,
  }),
  mobile: Object.freeze({
    tileFar: 950,
    errorTarget: 20,
    maxDepth: 24,
    lruMinSize: 1000,
    lruMaxSize: 1600,
    lruMinBytes: 130 * MB,
    lruMaxBytes: 220 * MB,
    downloadMaxJobs: 12,
    parseMaxJobs: 4,
    castShadow: false,
    anisotropy: 2,
  }),
});

/**
 * All 11 OSM-verified open-sky roadway/lot GPS anchors along the LA -> Phoenix Desert Run corridor.
 * Every anchor is audited clear of building footprints (>= 14.5m–999m clearance) so F-150 & chase camera
 * always spawn under open sky on real streets or parking aprons.
 */
export const REAL_LOCATIONS = Object.freeze({
  studio_city: Object.freeze({
    id: 'studio_city',
    name: 'Studio City · Ventura Blvd & Laurel Canyon',
    lat: 34.14344,
    lon: -118.39682,
    elev: 192,
    heading: 84,
    mile: 0.0,
    tag: 'STUDIO CITY, CA',
  }),
  burbank: Object.freeze({
    id: 'burbank',
    name: 'Costco #677 Burbank · I-5 Exit 146B',
    lat: 34.18521,
    lon: -118.32360,
    elev: 175,
    heading: 330,
    mile: 7.5,
    tag: 'BURBANK, CA · $4.839',
  }),
  gorgonio: Object.freeze({
    id: 'gorgonio',
    name: 'San Gorgonio Pass · Wind Farm',
    lat: 33.91611,
    lon: -116.61452,
    elev: 365,
    heading: 104,
    mile: 105.0,
    tag: 'I-10 SAN GORGONIO',
  }),
  palmdesert: Object.freeze({
    id: 'palmdesert',
    name: 'Costco #441 Palm Desert · Exit 131',
    lat: 33.80339,
    lon: -116.38959,
    elev: 75,
    heading: 0,
    mile: 128.8,
    tag: 'PALM DESERT, CA · $4.159',
  }),
  coachella: Object.freeze({
    id: 'coachella',
    name: "Love's #207 Coachella · Exit 146",
    lat: 33.71708,
    lon: -116.17044,
    elev: -20,
    heading: 300,
    mile: 142.9,
    tag: 'COACHELLA, CA · $3.989*',
  }),
  quartzsite: Object.freeze({
    id: 'quartzsite',
    name: "Love's #286 Quartzsite · Exit 17",
    lat: 33.66163,
    lon: -114.24131,
    elev: 268,
    heading: 170,
    mile: 257.2,
    tag: 'QUARTZSITE, AZ · $2.849*',
  }),
  wickenburg: Object.freeze({
    id: 'wickenburg',
    name: 'Historic Wickenburg · US-60 & Frontier St',
    lat: 33.96885,
    lon: -112.73009,
    elev: 635,
    heading: 48,
    mile: 349.8,
    tag: 'WICKENBURG, AZ · US-60',
  }),
  garage: Object.freeze({
    id: 'garage',
    name: 'Central Station Garage · 300 N Central Ave',
    lat: 33.45235,
    lon: -112.07383,
    elev: 331,
    heading: 180,
    mile: 406.2,
    tag: "CENTRAL STATION · 8'2\" BOOKED",
  }),
  pcc: Object.freeze({
    id: 'pcc',
    name: 'Phoenix Convention Center North · 100 N 3rd St',
    lat: 33.44985,
    lon: -112.06995,
    elev: 331,
    heading: 180,
    mile: 406.2,
    tag: 'AMERICAFEST 2026',
  }),
  sonesta: Object.freeze({
    id: 'sonesta',
    name: 'Sonesta Select Camelback · 2101 E Camelback',
    lat: 33.50927,
    lon: -112.03779,
    elev: 365,
    heading: 90,
    mile: 406.2,
    tag: 'BOOKED BASECAMP · CAMELBACK',
  }),
  hie: Object.freeze({
    id: 'hie',
    name: 'Holiday Inn Express Airport North · 800 N 44th St',
    lat: 33.45792,
    lon: -111.98704,
    elev: 348,
    heading: 180,
    mile: 406.2,
    tag: '#2 BASECAMP · AIRPORT N',
  }),
});

const LOCATION_ALIASES = Object.freeze({
  start: 'studio_city',
  studiocity: 'studio_city',
  'studio-city': 'studio_city',
  sangorgonio: 'gorgonio',
  'san-gorgonio': 'gorgonio',
  'palm-desert': 'palmdesert',
  phoenix: 'pcc',
  central_station: 'garage',
  'central-station': 'garage',
  camelback: 'sonesta',
  airport: 'hie',
});

// Floating 3D destination landmark beacon layout & callouts (sibling of northAlignGroup; never raycasted)
// Calibrated for default Chase camera (FOV 54°, pitch -7.9°, 10.2m back) so badges sit cleanly in the upper-middle sky!
const BEACON_DISTANCE_M = 30.0;
const BEACON_RING_Y = 0.25;
const BEACON_PILLAR_BOTTOM_Y = 0.3;
const BEACON_PILLAR_TOP_Y = 9.6;
const BEACON_PILLAR_HEIGHT = BEACON_PILLAR_TOP_Y - BEACON_PILLAR_BOTTOM_Y;
const BEACON_PILLAR_CENTER_Y = (BEACON_PILLAR_BOTTOM_Y + BEACON_PILLAR_TOP_Y) * 0.5;
const BEACON_PIN_BASE_Y = 10.2;
const BEACON_BADGE_BASE_Y = 11.8;
const BEACON_BADGE_CANVAS_W = 1024;
const BEACON_BADGE_CANVAS_H = 256;
const BEACON_BADGE_SCALE_X = 10.4;
const BEACON_BADGE_SCALE_Y = 2.6;
const BEACON_ANIM_PERIOD = Math.PI * 20;

const LANDMARK_BEACON_META = Object.freeze({
  studio_city: Object.freeze({
    title: 'STUDIO CITY · VENTURA BLVD',
    sub: 'LAUREL CANYON LAUNCH · MI 0.0',
    accent: '#10b981',
  }),
  burbank: Object.freeze({
    title: 'COSTCO #677 GAS',
    sub: 'I-5 EXIT 146B · $4.839 · SPLASH 11G',
    accent: '#e31837',
  }),
  gorgonio: Object.freeze({
    title: 'SAN GORGONIO PASS',
    sub: 'I-10 EAST · WIND FARM · MI 105',
    accent: '#38bdf8',
  }),
  palmdesert: Object.freeze({
    title: 'COSTCO #441 GAS',
    sub: 'EXIT 131 MONTEREY · $4.159 REG 87',
    accent: '#e31837',
  }),
  coachella: Object.freeze({
    title: "LOVE'S #207 COACHELLA",
    sub: 'EXIT 146 DILLON · $3.989 NET W/ APP',
    accent: '#facc15',
  }),
  quartzsite: Object.freeze({
    title: "LOVE'S #286 QUARTZSITE",
    sub: 'EXIT 17 · $3.099 ($2.849 NET) · FILL FULL',
    accent: '#facc15',
  }),
  wickenburg: Object.freeze({
    title: 'HISTORIC WICKENBURG',
    sub: 'US-60 SCENIC CORRIDOR · FRONTIER ST',
    accent: '#f59e0b',
  }),
  garage: Object.freeze({
    title: "CENTRAL STATION 8'2\"",
    sub: '300 N CENTRAL AVE · BOOKED GARAGE',
    accent: '#10b981',
  }),
  pcc: Object.freeze({
    title: 'PHOENIX CONVENTION CTR',
    sub: '100 N 3RD ST · AMERICAFEST 2026',
    accent: '#ef4444',
  }),
  sonesta: Object.freeze({
    title: 'SONESTA CAMELBACK',
    sub: '2101 E CAMELBACK · #1 BASECAMP',
    accent: '#3b82f6',
  }),
  hie: Object.freeze({
    title: 'HOLIDAY INN EXPRESS',
    sub: '800 N 44TH ST · AIRPORT NORTH',
    accent: '#22c55e',
  }),
});

function parseHexRgb(hex) {
  const cleaned = typeof hex === 'string' ? hex.trim().replace(/^#/, '') : '';
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const n = parseInt(cleaned, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return [16, 185, 129];
}

function getLandmarkBeaconMeta(loc) {
  if (loc && typeof loc.id === 'string' && Object.prototype.hasOwnProperty.call(LANDMARK_BEACON_META, loc.id)) {
    return LANDMARK_BEACON_META[loc.id];
  }
  return {
    title: (loc && loc.name ? String(loc.name) : 'DESTINATION').toUpperCase(),
    sub: (loc && loc.tag ? String(loc.tag) : 'REAL EARTH 3D').toUpperCase(),
    accent: '#10b981',
  };
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  if (typeof ctx.arcTo === 'function') {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.arcTo(x + w, y, x + w, y + radius, radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
    ctx.lineTo(x + radius, y + h);
    ctx.arcTo(x, y + h, x, y + h - radius, radius);
    ctx.lineTo(x, y + radius);
    ctx.arcTo(x, y, x + radius, y, radius);
    ctx.closePath();
  } else {
    ctx.rect(x, y, w, h);
  }
}

function fitBadgeFontSize(ctx, text, startSize, minSize, weight, maxWidth) {
  let size = startSize;
  const family = "'Inter', 'SF Pro Display', 'Segoe UI', system-ui, -apple-system, sans-serif";
  ctx.font = `${weight} ${size}px ${family}`;
  if (typeof ctx.measureText === 'function') {
    while (size > minSize && ctx.measureText(text).width > maxWidth) {
      size -= 2;
      ctx.font = `${weight} ${size}px ${family}`;
    }
  }
  return size;
}

function detectIsMobile(options) {
  if (typeof options?.isMobile === 'boolean') {
    return options.isMobile;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string') {
    return /Mobi|Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }
  return false;
}

function normalizeQuality(q, isMobileDefault) {
  if (typeof q === 'string') {
    const key = q.trim().toLowerCase();
    if (key === 'ultra' || key === 'max') return 'ultra';
    if (key === 'high' || key === 'desktop' || key === 'medium') return 'high';
    if (key === 'mobile' || key === 'low' || key === 'performance') return 'mobile';
  }
  return isMobileDefault ? 'mobile' : 'high';
}

function resolveLocation(locationId, fallbackLocation = REAL_LOCATIONS.studio_city) {
  if (typeof locationId === 'string') {
    const raw = locationId.trim().toLowerCase();
    const mapped = LOCATION_ALIASES[raw] || raw;
    if (Object.prototype.hasOwnProperty.call(REAL_LOCATIONS, mapped)) {
      return REAL_LOCATIONS[mapped];
    }
  } else if (locationId && typeof locationId === 'object' && typeof locationId.id === 'string') {
    return resolveLocation(locationId.id, fallbackLocation);
  }
  return fallbackLocation || REAL_LOCATIONS.studio_city;
}

/**
 * Estimates WGS84 ellipsoidal height (HAE) from orthometric elevation (MSL) across the
 * SoCal -> Phoenix corridor using the EGM96 geoid undulation gradient (~ -35.2 m in LA to -31.0 m in PHX).
 * Gets street meshes within ~1-2 m of y = 0 immediately, before fine raycast calibration settles.
 */
function estimateEllipsoidalHeight(loc) {
  const elev = Number.isFinite(loc.elev) ? loc.elev : 0;
  const lon = Number.isFinite(loc.lon) ? loc.lon : -115.0;
  const geoidUndulation = -33.0 + (lon + 115.0) * 0.72;
  const clampedGeoid = Math.max(-38, Math.min(-26, geoidUndulation));
  return elev + clampedGeoid;
}

function formatAttributions(rawEntries) {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    return DEFAULT_ATTRIBUTION;
  }

  const seen = new Set();
  const credits = [];
  let hasGoogle = false;

  for (let i = 0; i < rawEntries.length; i++) {
    const entry = rawEntries[i];
    const str =
      typeof entry === 'string'
        ? entry
        : entry && entry.type === 'string' && typeof entry.value === 'string'
          ? entry.value
          : '';
    if (!str) continue;

    const parts = str.split(/[;|\u00b7]+/);
    for (let j = 0; j < parts.length; j++) {
      let token = parts[j].trim().replace(/\s+/g, ' ');
      if (!token) continue;
      const lower = token.toLowerCase();
      if (lower === 'google' || lower === '© google' || lower === 'copyright google') {
        hasGoogle = true;
        token = '© Google';
      } else if (lower.includes('google')) {
        hasGoogle = true;
      }
      const dedupKey = token.toLowerCase().replace(/^©\s*/, '');
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      credits.push(token);
    }
  }

  if (credits.length === 0) {
    return DEFAULT_ATTRIBUTION;
  }

  if (!hasGoogle) {
    credits.unshift('© Google');
  } else {
    // Keep Google attribution cleanly at the front
    const gIdx = credits.findIndex((c) => c.toLowerCase().includes('google'));
    if (gIdx > 0) {
      const [gToken] = credits.splice(gIdx, 1);
      credits.unshift(gToken);
    }
  }

  return credits.join(' · ');
}

/**
 * Selects the best street/ground elevation from a sorted ascending list of vertical hit Y values.
 */
function selectSurfaceY(sortedYs, refY, isGrounded) {
  const count = sortedYs.length;
  if (count === 0) return refY;

  // Before the initial street level is calibrated, pick the lowest street-level surface hit
  // rather than a building roof or tree canopy.
  if (!isGrounded) {
    return sortedYs[0];
  }

  // 1. Prefer the hit closest to refY within sensible driving/walking step bounds
  //    (climbs real hills & highway ramps while ignoring 4m+ canopies/awnings & 40m rooftops).
  let bestInWindow = null;
  let bestDelta = Infinity;
  const minStepY = refY - MAX_STEP_DOWN_M;
  const maxStepY = refY + MAX_STEP_UP_M;

  for (let i = 0; i < count; i++) {
    const y = sortedYs[i];
    if (y >= minStepY && y <= maxStepY) {
      const d = Math.abs(y - refY);
      if (d < bestDelta) {
        bestDelta = d;
        bestInWindow = y;
      }
    }
  }
  if (bestInWindow !== null) {
    return bestInWindow;
  }

  // 2. If no hit sits inside the immediate step band, allow dropping onto a valid road/ground
  //    surface below refY (e.g., descending off an overpass or high camera spawn) without
  //    snapping into corrupted underground pits.
  let highestBelow = null;
  const minDropY = refY - MAX_DROP_BELOW_M;
  for (let i = count - 1; i >= 0; i--) {
    const y = sortedYs[i];
    if (y < minStepY && y >= minDropY) {
      highestBelow = y;
      break;
    }
  }
  if (highestBelow !== null) {
    return highestBelow;
  }

  // 3. All hits are far above refY (e.g., driving right next to a 40 m building wall/rooftop)
  //    or far below -> stay smoothly at refY instead of teleporting onto a roof.
  return refY;
}

/**
 * Creates a lazy-initialized Google Maps Platform Photorealistic 3D Tiles world controller.
 *
 * @param {object} THREE - Three.js module namespace
 * @param {object|null} renderer - THREE.WebGLRenderer (optional in headless Node checks)
 * @param {object|null} camera - THREE.Camera (optional; can also be supplied via update(dt, camera))
 * @param {object} [options] - Configuration overrides (apiKey, isMobile, quality, dracoDecoderPath, callbacks)
 */
export function createGoogle3DWorld(THREE, renderer = null, camera = null, options = {}) {
  if (!THREE || typeof THREE.Group !== 'function') {
    throw new Error('createGoogle3DWorld: a valid THREE namespace is required.');
  }

  const isMobileDefault = detectIsMobile(options);
  const resolvedApiKey =
    typeof options.apiKey === 'string' && options.apiKey.trim().length > 0
      ? options.apiKey.trim()
      : DEFAULT_API_KEY;
  const dracoDecoderPath =
    typeof options.dracoDecoderPath === 'string' && options.dracoDecoderPath.trim().length > 0
      ? options.dracoDecoderPath.trim()
      : DEFAULT_DRACO_PATH;

  // Root world group (identity transform: +Y = UP, -Z = NORTH, +X = EAST)
  const group = new THREE.Group();
  group.name = 'Google3DWorld';
  group.visible = false;

  // Inner alignment rig: rotates ReorientationPlugin's OBJECT_FRAME (+X=West, +Z=North)
  // by 180° around +Y so world coordinates are strictly +X=East, +Y=Up, -Z=North.
  // Also carries the smooth vertical ground-calibration offset so (0, 0) sits flush at y = 0.
  const northAlignGroup = new THREE.Group();
  northAlignGroup.name = 'Google3DNorthAlign';
  northAlignGroup.rotation.y = Math.PI;
  group.add(northAlignGroup);

  // Floating 3D destination landmark beacon (direct child of `group`, NOT inside `northAlignGroup` /
  // `tiles.group` so it NEVER interferes with `raycastVerticalColumn` or `clipCameraToTiles`).
  let landmarkBeaconGroup = new THREE.Group();
  landmarkBeaconGroup.name = 'Google3DLandmarkBeacon';
  landmarkBeaconGroup.visible = false;
  group.add(landmarkBeaconGroup);

  let beaconRingGeo = new THREE.RingGeometry(1.55, 2.25, 48);
  let beaconRingMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
  });
  let beaconRing = new THREE.Mesh(beaconRingGeo, beaconRingMat);
  beaconRing.name = 'LandmarkBeaconRing';
  beaconRing.rotation.x = -Math.PI * 0.5;
  beaconRing.position.set(0, BEACON_RING_Y, 0);
  beaconRing.castShadow = false;
  beaconRing.receiveShadow = false;
  beaconRing.renderOrder = 4;
  landmarkBeaconGroup.add(beaconRing);

  let beaconPillarGeo = new THREE.CylinderGeometry(0.14, 0.52, BEACON_PILLAR_HEIGHT, 20, 8, true);
  {
    const pos = beaconPillarGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const halfH = BEACON_PILLAR_HEIGHT * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, (pos.getY(i) + halfH) / BEACON_PILLAR_HEIGHT));
      const bottomGlow = Math.pow(1 - t, 3.0) * 0.58;
      const topGlow = Math.pow(t, 4.0) * 0.44;
      const intensity = Math.min(1, 0.36 + bottomGlow + topGlow);
      const o = i * 3;
      colors[o] = intensity;
      colors[o + 1] = intensity;
      colors[o + 2] = intensity;
    }
    beaconPillarGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  let beaconPillarMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    vertexColors: true,
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  let beaconPillar = new THREE.Mesh(beaconPillarGeo, beaconPillarMat);
  beaconPillar.name = 'LandmarkBeaconPillar';
  beaconPillar.position.set(0, BEACON_PILLAR_CENTER_Y, 0);
  beaconPillar.castShadow = false;
  beaconPillar.receiveShadow = false;
  beaconPillar.renderOrder = 4;
  landmarkBeaconGroup.add(beaconPillar);

  let beaconPinGeo = new THREE.OctahedronGeometry(0.85, 0);
  if (beaconPinGeo.index && typeof beaconPinGeo.toNonIndexed === 'function') {
    const nonIdx = beaconPinGeo.toNonIndexed();
    beaconPinGeo.dispose();
    beaconPinGeo = nonIdx;
  }
  {
    const pos = beaconPinGeo.attributes.position;
    const pinColors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const isUpper = cy >= 0;
      const isAlt = cx * cz >= 0;
      const shade = isUpper ? (isAlt ? 1.0 : 0.88) : (isAlt ? 0.72 : 0.60);
      for (let v = 0; v < 3; v++) {
        const o = (i + v) * 3;
        pinColors[o] = shade;
        pinColors[o + 1] = shade;
        pinColors[o + 2] = shade;
      }
    }
    beaconPinGeo.setAttribute('color', new THREE.BufferAttribute(pinColors, 3));
  }
  let beaconPinMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    fog: false,
    toneMapped: false,
  });
  let beaconPin = new THREE.Mesh(beaconPinGeo, beaconPinMat);
  beaconPin.name = 'LandmarkBeaconPin';
  beaconPin.position.set(0, BEACON_PIN_BASE_Y, 0);
  beaconPin.scale.set(0.42, 0.58, 0.42);
  beaconPin.castShadow = false;
  beaconPin.receiveShadow = false;
  beaconPin.renderOrder = 5;
  landmarkBeaconGroup.add(beaconPin);

  let beaconBadgeCanvas = null;
  let beaconBadgeCtx = null;
  let beaconFallbackData = null;
  let beaconBadgeTexture = null;

  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = BEACON_BADGE_CANVAS_W;
      canvas.height = BEACON_BADGE_CANVAS_H;
      const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      if (ctx) {
        beaconBadgeCanvas = canvas;
        beaconBadgeCtx = ctx;
        beaconBadgeTexture = new THREE.CanvasTexture(canvas);
        beaconBadgeTexture.minFilter = THREE.LinearMipmapLinearFilter;
        beaconBadgeTexture.magFilter = THREE.LinearFilter;
        beaconBadgeTexture.anisotropy = Math.min(4, getMaxAnisotropy());
      }
    } catch {
      beaconBadgeCanvas = null;
      beaconBadgeCtx = null;
      beaconBadgeTexture = null;
    }
  }

  if (!beaconBadgeTexture) {
    beaconFallbackData = new Uint8Array(4 * 4 * 4);
    beaconBadgeTexture = new THREE.DataTexture(beaconFallbackData, 4, 4, THREE.RGBAFormat);
    beaconBadgeTexture.minFilter = THREE.LinearFilter;
    beaconBadgeTexture.magFilter = THREE.LinearFilter;
  }
  if ('SRGBColorSpace' in THREE) {
    beaconBadgeTexture.colorSpace = THREE.SRGBColorSpace;
  }
  beaconBadgeTexture.needsUpdate = true;

  let beaconBadgeMat = new THREE.SpriteMaterial({
    map: beaconBadgeTexture,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: false,
  });
  let beaconBadge = new THREE.Sprite(beaconBadgeMat);
  beaconBadge.name = 'LandmarkBeaconBadge';
  beaconBadge.position.set(0, BEACON_BADGE_BASE_Y, 0);
  beaconBadge.scale.set(BEACON_BADGE_SCALE_X, BEACON_BADGE_SCALE_Y, 1);
  beaconBadge.renderOrder = 6;
  landmarkBeaconGroup.add(beaconBadge);

  let beaconAnimTime = 0;
  let beaconLastRenderedId = null;

  // Scratch objects reused every frame (zero GC in hot paths)
  const _raycaster = new THREE.Raycaster();
  const _rayOrigin = new THREE.Vector3();
  const _rayDown = new THREE.Vector3(0, -1, 0);
  const _hits = [];
  const _camRaycaster = new THREE.Raycaster();
  const _camTarget = new THREE.Vector3();
  const _camDesired = new THREE.Vector3();
  const _camDir = new THREE.Vector3();
  const _camHits = [];
  const _probeYs = [];
  const _attrScratch = [];

  // Lifecycle & tile engine state (strictly lazy-initialized on first activate())
  let tiles = null;
  let authPlugin = null;
  let gltfPlugin = null;
  let compressionPlugin = null;
  let reorientationPlugin = null;
  let dracoLoader = null;

  let active = false;
  let disposed = false;
  let rootLoaded = false;
  let activeCamera = camera || null;
  let currentLocation = resolveLocation(options.initialLocation || 'studio_city');
  let currentQuality = normalizeQuality(options.quality, isMobileDefault);
  let currentProfile = QUALITY_PROFILES[currentQuality];

  let viewportWidth =
    typeof window !== 'undefined' && Number.isFinite(window.innerWidth) && window.innerWidth > 0
      ? window.innerWidth
      : 1280;
  let viewportHeight =
    typeof window !== 'undefined' && Number.isFinite(window.innerHeight) && window.innerHeight > 0
      ? window.innerHeight
      : 720;

  // Smooth ground auto-calibration state for each jumped location
  let groundYOffset = 0;
  let targetGroundYOffset = 0;
  let groundCalibrated = false;
  let calibrationLocked = false;
  let calibrationSamples = 0;
  let stableCalibrationCount = 0;
  let calibrationElapsed = 0;
  let calibrationProbeCooldown = 0;
  let needsGroundCalibrationProbe = false;
  let calibrationGeneration = 0;

  // Attribution & error tracking
  let cachedAttribution = DEFAULT_ATTRIBUTION;
  let attributionDirty = true;
  let lastErrorMessage = '';
  let lastErrorObj = null;

  // Spatial raycast cache: key -> { frame: number, ys: number[] }
  const groundCache = new Map();
  let frameIndex = 0;

  // Bound listener references for clean disposal
  let onLoadTileSetHandler = null;
  let onLoadModelHandler = null;
  let onTileVisibilityHandler = null;
  let onLoadErrorHandler = null;

  function getMaxAnisotropy() {
    try {
      if (renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function') {
        const v = renderer.capabilities.getMaxAnisotropy();
        if (Number.isFinite(v) && v >= 1) return v;
      }
    } catch {
      // Headless or mock renderer
    }
    return 1;
  }

  function getPixelRatio() {
    try {
      if (renderer && typeof renderer.getPixelRatio === 'function') {
        const dpr = renderer.getPixelRatio();
        if (Number.isFinite(dpr) && dpr > 0) return dpr;
      }
    } catch {
      // Headless or mock renderer
    }
    if (typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0) {
      return Math.min(window.devicePixelRatio, 2);
    }
    return 1;
  }

  function invalidateGroundCache() {
    if (groundCache.size > 0) {
      groundCache.clear();
    }
  }

  /**
   * Forces matrixWorld sync across group -> northAlignGroup -> tiles.group -> loaded tile scenes.
   * Works around 3d-tiles-renderer@0.4.7 TilesGroup.updateMatrixWorld calling child.updateMatrixWorld()
   * without `force = true` after parent transform changes.
   */
  function syncGroupMatrices() {
    group.updateMatrixWorld(true);
    if (tiles && tiles.group) {
      tiles.group.updateMatrixWorld(true);
      const children = tiles.group.children;
      for (let i = 0; i < children.length; i++) {
        children[i].updateMatrixWorld(true);
      }
    }
  }

  function renderLandmarkBadge(meta) {
    if (!beaconBadgeTexture || !meta) return;
    const [r, g, b] = parseHexRgb(meta.accent);

    if (beaconBadgeCtx && beaconBadgeCanvas) {
      const ctx = beaconBadgeCtx;
      const w = BEACON_BADGE_CANVAS_W;
      const h = BEACON_BADGE_CANVAS_H;
      const px = 18;
      const py = 18;
      const pw = w - px * 2;
      const ph = h - py * 2;
      const pr = 30;

      ctx.clearRect(0, 0, w, h);

      // Dark slate glass pill with soft drop shadow
      ctx.save();
      ctx.shadowColor = 'rgba(2, 6, 23, 0.72)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 6;
      const bgGrad = ctx.createLinearGradient(0, py, 0, py + ph);
      bgGrad.addColorStop(0, 'rgba(15, 23, 42, 0.94)');
      bgGrad.addColorStop(1, 'rgba(7, 11, 22, 0.92)');
      drawRoundedRectPath(ctx, px, py, pw, ph, pr);
      ctx.fillStyle = bgGrad;
      ctx.fill();
      ctx.restore();

      // Clipped interior glass sheen + colored top & left accent stripes
      ctx.save();
      drawRoundedRectPath(ctx, px, py, pw, ph, pr);
      ctx.clip();

      const sheenGrad = ctx.createLinearGradient(0, py, 0, py + ph * 0.55);
      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(px, py, pw, ph * 0.55);

      const glowGrad = ctx.createLinearGradient(px, 0, px + 260, 0);
      glowGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.22)`);
      glowGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.0)`);
      ctx.fillStyle = glowGrad;
      ctx.fillRect(px, py, 260, ph);

      // Top accent stripe
      ctx.fillStyle = meta.accent;
      ctx.fillRect(px, py, pw, 8);

      // Left accent stripe
      ctx.fillStyle = meta.accent;
      ctx.fillRect(px, py, 16, ph);
      ctx.restore();

      // Crisp pill border
      drawRoundedRectPath(ctx, px + 1, py + 1, pw - 2, ph - 2, pr - 1);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
      ctx.stroke();

      // Auto-fitted zero-clip bold typography via measureText
      const textX = px + 48;
      const maxTextW = pw - 84;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      fitBadgeFontSize(ctx, meta.title, 66, 28, 800, maxTextW);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(meta.title, textX, 102, maxTextW);
      ctx.restore();

      // Subtle divider hairline
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(textX, 144, Math.min(maxTextW, 760), 2);

      fitBadgeFontSize(ctx, meta.sub, 38, 20, 600, maxTextW);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(meta.sub, textX, 184, maxTextW);
      ctx.restore();

      beaconBadgeTexture.needsUpdate = true;
      return;
    }

    // Headless-safe fallback DataTexture update (zero allocations)
    if (beaconFallbackData) {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const idx = (row * 4 + col) * 4;
          const isAccent = row === 3 || col === 0;
          beaconFallbackData[idx] = isAccent ? r : 15;
          beaconFallbackData[idx + 1] = isAccent ? g : 23;
          beaconFallbackData[idx + 2] = isAccent ? b : 42;
          beaconFallbackData[idx + 3] = isAccent ? 255 : 235;
        }
      }
      beaconBadgeTexture.needsUpdate = true;
    }
  }

  function updateLandmarkBeacon(loc) {
    if (disposed || !landmarkBeaconGroup || !loc) return;
    const headingDeg = Number.isFinite(loc.heading) ? loc.heading : 0;
    const headingRad = headingDeg * DEG2RAD;
    const dirX = Math.sin(headingRad);
    const dirZ = -Math.cos(headingRad);

    landmarkBeaconGroup.position.set(dirX * BEACON_DISTANCE_M, 0, dirZ * BEACON_DISTANCE_M);

    const meta = getLandmarkBeaconMeta(loc);
    if (beaconRingMat) beaconRingMat.color.set(meta.accent);
    if (beaconPillarMat) beaconPillarMat.color.set(meta.accent);
    if (beaconPinMat) beaconPinMat.color.set(meta.accent);

    const renderKey = `${loc.id || ''}|${meta.title}|${meta.sub}|${meta.accent}`;
    if (renderKey !== beaconLastRenderedId) {
      beaconLastRenderedId = renderKey;
      renderLandmarkBadge(meta);
    }

    if (beaconBadge) {
      beaconBadge.userData.title = meta.title;
      beaconBadge.userData.sub = meta.sub;
      beaconBadge.userData.accent = meta.accent;
    }
    landmarkBeaconGroup.userData.locationId = loc.id || null;
  }

  function syncCameraResolution(cam) {
    if (!tiles || !cam) return;
    if (renderer && typeof renderer.getSize === 'function' && typeof renderer.getPixelRatio === 'function') {
      try {
        tiles.setResolutionFromRenderer(cam, renderer);
        return;
      } catch {
        // Fall through to explicit viewport dimensions
      }
    }
    const dpr = getPixelRatio();
    const w = Math.max(1, Math.round(viewportWidth * dpr));
    const h = Math.max(1, Math.round(viewportHeight * dpr));
    tiles.setResolution(cam, w, h);
  }

  function styleTileModel(scene) {
    if (!scene || typeof scene.traverse !== 'function') return;
    const maxAniso = getMaxAnisotropy();
    const targetAniso = Math.min(currentProfile.anisotropy, maxAniso);
    const castShadow = Boolean(currentProfile.castShadow);

    scene.traverse((child) => {
      if (!child.isMesh) return;
      child.receiveShadow = true;
      child.castShadow = castShadow;

      const matProp = child.material;
      if (!matProp) return;
      const mats = Array.isArray(matProp) ? matProp : [matProp];
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!mat) continue;
        // Preserve baked Google photogrammetry albedo while integrating smoothly with scene fog & tone mapping
        mat.fog = true;
        mat.toneMapped = true;
        if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
          if (typeof mat.envMapIntensity === 'number') {
            mat.envMapIntensity = Math.min(mat.envMapIntensity, 0.35);
          }
          if (typeof mat.roughness === 'number' && mat.roughness < 0.88) {
            mat.roughness = 0.88;
          }
        }
        if (mat.map && mat.map.isTexture) {
          mat.map.anisotropy = targetAniso;
        }
      }
    });
  }

  function applyQualityToTiles() {
    if (!tiles) return;
    const p = currentProfile;
    tiles.errorTarget = p.errorTarget;
    tiles.maxDepth = p.maxDepth;
    if (tiles.lruCache) {
      tiles.lruCache.minSize = p.lruMinSize;
      tiles.lruCache.maxSize = p.lruMaxSize;
      tiles.lruCache.minBytesSize = p.lruMinBytes;
      tiles.lruCache.maxBytesSize = p.lruMaxBytes;
      tiles.lruCache.unloadPercent = 0.25;
    }
    if (tiles.downloadQueue) {
      tiles.downloadQueue.maxJobs = p.downloadMaxJobs;
    }
    if (tiles.parseQueue) {
      tiles.parseQueue.maxJobs = p.parseMaxJobs;
    }
    if (typeof tiles.forEachLoadedModel === 'function') {
      tiles.forEachLoadedModel((scene) => {
        styleTileModel(scene);
      });
    }
  }

  /**
   * Pauses background tile fetches and trims cached sub-tile geometry/textures from GPU VRAM
   * when exiting Real Earth 3D mode, while preserving `tiles.root` and the 3-hour Google session
   * token so re-entering Real Earth 3D never triggers a second `root.json` request.
   */
  function trimTilesForBackground() {
    if (!tiles) return;
    try {
      if (tiles.downloadQueue) {
        tiles.downloadQueue.autoUpdate = false;
      }
      if (tiles.parseQueue) {
        tiles.parseQueue.autoUpdate = false;
      }
      if (Array.isArray(tiles.queuedTiles)) {
        tiles.queuedTiles.length = 0;
      }

      const lru = tiles.lruCache;
      if (lru) {
        if (
          typeof lru.unloadingHandle === 'number' &&
          lru.unloadingHandle !== -1 &&
          typeof cancelAnimationFrame === 'function'
        ) {
          cancelAnimationFrame(lru.unloadingHandle);
          lru.unloadingHandle = -1;
        }
        if (tiles.usedSet && typeof tiles.usedSet.forEach === 'function') {
          tiles.usedSet.forEach((tile) => {
            try {
              lru.markUnused(tile);
            } catch {
              // Ignore individual markUnused errors
            }
          });
          tiles.usedSet.clear();
        }
        if (typeof lru.markAllUnused === 'function') {
          lru.markAllUnused();
        }

        // Remove cached sub-tiles directly via lru.remove() instead of zero-bound unloadUnusedContent(),
        // avoiding an infinite loop in 3d-tiles-renderer@0.4.7 when IEEE-754 float drift leaves
        // cachedBytes slightly > 0 after unloading all items. Keep tiles.root + 3-hour Google session intact.
        if (Array.isArray(lru.itemList) && typeof lru.remove === 'function') {
          const snapshot = lru.itemList.slice();
          for (let i = 0; i < snapshot.length; i++) {
            const tile = snapshot[i];
            if (!tile || tile === tiles.root) continue;
            try {
              lru.remove(tile);
            } catch {
              // Ignore individual tile removal errors
            }
          }
          if (lru.itemList.length === 0) {
            lru.cachedBytes = 0;
          }
        }
      }

      if (tiles.visibleTiles && typeof tiles.visibleTiles.clear === 'function') {
        tiles.visibleTiles.clear();
      }
      if (tiles.activeTiles && typeof tiles.activeTiles.clear === 'function') {
        tiles.activeTiles.clear();
      }
    } catch {
      // Non-fatal teardown trim guard
    }
  }

  function resetGroundCalibration() {
    groundYOffset = 0;
    targetGroundYOffset = 0;
    northAlignGroup.position.y = 0;
    groundCalibrated = false;
    calibrationLocked = false;
    calibrationSamples = 0;
    stableCalibrationCount = 0;
    calibrationElapsed = 0;
    calibrationProbeCooldown = 0;
    needsGroundCalibrationProbe = true;
    calibrationGeneration++;
  }

  function applyLocationOrientation(loc, resetCalibration = true) {
    if (!tiles || !reorientationPlugin || !loc) return;
    const latRad = loc.lat * DEG2RAD;
    const lonRad = loc.lon * DEG2RAD;
    const initialHae = estimateEllipsoidalHeight(loc);

    // Keep plugin properties synced so any pending initial load-tile-set callback uses the latest target
    reorientationPlugin.lat = latRad;
    reorientationPlugin.lon = lonRad;
    reorientationPlugin.height = initialHae;

    if (resetCalibration) {
      resetGroundCalibration();
    }

    reorientationPlugin.transformLatLonHeightToOrigin(latRad, lonRad, initialHae);
    syncGroupMatrices();
    invalidateGroundCache();
    attributionDirty = true;
  }

  /**
   * Executes a downward vertical raycast against tiles.group and returns a compact sorted
   * ascending list of deduplicated finite Y intersections (in worldGroup space).
   */
  function raycastVerticalColumn(x, z, startY) {
    if (!tiles || !tiles.group || !tiles.root) return null;

    const originY = Number.isFinite(startY) ? Math.max(startY, RAY_MIN_ORIGIN_Y) : RAY_MIN_ORIGIN_Y;
    _rayOrigin.set(x, originY, z);
    _raycaster.set(_rayOrigin, _rayDown);
    _raycaster.near = 0;
    _raycaster.far = originY + RAY_DEPTH_BELOW_ZERO;
    _raycaster.firstHitOnly = false;

    _hits.length = 0;
    _raycaster.intersectObject(tiles.group, true, _hits);

    if (_hits.length === 0) return null;

    // Collect finite hit Y coordinates (distance sorted ascending => Y descending)
    const ys = [];
    for (let i = 0; i < _hits.length; i++) {
      const pt = _hits[i].point;
      if (!pt || !Number.isFinite(pt.y)) continue;
      ys.push(pt.y);
    }
    _hits.length = 0;
    if (ys.length === 0) return null;

    ys.sort((a, b) => a - b);

    // Deduplicate hits within HIT_DEDUP_EPS_M so close duplicate triangles collapse cleanly
    const dedup = [ys[0]];
    for (let i = 1; i < ys.length; i++) {
      if (ys[i] - dedup[dedup.length - 1] >= HIT_DEDUP_EPS_M) {
        dedup.push(ys[i]);
      }
    }
    return dedup;
  }

  /**
   * Probes a 5-point street cross around (0, 0) as tiles stream in after a location jump,
   * aligning the local road surface cleanly to y = 0 without locking onto rooftops or trees.
   */
  function runGroundCalibrationProbe(cam) {
    if (!tiles || !tiles.root || calibrationLocked) return;

    // If the player/camera has already driven far away from the spawn origin, freeze calibration
    // so the world never shifts underfoot mid-drive.
    if (cam && cam.position && Number.isFinite(cam.position.x) && Number.isFinite(cam.position.z)) {
      if (Math.hypot(cam.position.x, cam.position.z) > 45 && groundCalibrated && calibrationElapsed >= 1.5) {
        calibrationLocked = true;
        return;
      }
    }

    _probeYs.length = 0;
    for (let i = 0; i < CALIBRATION_OFFSETS.length; i++) {
      const [ox, oz] = CALIBRATION_OFFSETS[i];
      const ys = raycastVerticalColumn(ox, oz, RAY_MIN_ORIGIN_Y);
      if (!ys || ys.length === 0) continue;
      // Lowest hit at each probe point represents open street/terrain rather than canopies/roofs
      const lowY = ys[0];
      if (Number.isFinite(lowY) && lowY > -140 && lowY < 140) {
        _probeYs.push(lowY);
      }
    }

    if (_probeYs.length === 0) return;

    _probeYs.sort((a, b) => a - b);

    // Guard against a single outlier photogrammetry pit while still preferring lowest open-street surface
    let streetWorldY = _probeYs[0];
    if (_probeYs.length >= 3 && _probeYs[1] - _probeYs[0] > 12) {
      streetWorldY = _probeYs[1];
    }

    const rawGroundY = streetWorldY - groundYOffset;
    const desiredOffset = Math.max(-140, Math.min(140, -rawGroundY));
    if (!Number.isFinite(desiredOffset)) return;

    const delta = Math.abs(desiredOffset - targetGroundYOffset);
    const snapDelta = Math.abs(desiredOffset - groundYOffset);

    if (calibrationSamples === 0 || snapDelta > 2.5) {
      // Snap immediately on first ground arrival OR whenever refined street-level tiles replace
      // a coarse LOD-0 mesh (never reject ±40m refinements while !calibrationLocked!)
      groundYOffset = desiredOffset;
      targetGroundYOffset = desiredOffset;
      northAlignGroup.position.y = groundYOffset;
      calibrationGeneration++;
      syncGroupMatrices();
      invalidateGroundCache();
      groundCalibrated = true;
      calibrationSamples++;
      stableCalibrationCount = 0;
    } else {
      targetGroundYOffset = desiredOffset;
      calibrationSamples++;
      if (delta < 0.12) {
        stableCalibrationCount++;
      } else {
        stableCalibrationCount = 0;
      }
    }

    const visibleCount = tiles.visibleTiles ? tiles.visibleTiles.size : 0;
    const tilesIdle =
      Boolean(tiles.stats) &&
      tiles.stats.downloading === 0 &&
      tiles.stats.parsing === 0 &&
      visibleCount >= 8;

    if ((stableCalibrationCount >= 3 && tilesIdle && calibrationElapsed >= 1.5) || calibrationElapsed >= 6.5) {
      calibrationLocked = true;
    }
  }

  /**
   * Strictly lazy one-time initialization of TilesRenderer + plugins on first activate().
   */
  function ensureTilesInitialized() {
    if (tiles || disposed) return;

    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoDecoderPath);
    if (typeof window !== 'undefined' && typeof dracoLoader.preload === 'function') {
      try {
        dracoLoader.preload();
      } catch {
        // Non-fatal in restricted/headless environments
      }
    }

    tiles = new TilesRenderer();
    tiles.displayActiveTiles = false;

    // 1. Google Maps Platform Photorealistic 3D Tiles Auth (single root session for all 11 locations)
    //    autoRefreshToken starts false so an initial referrer/auth error never duplicates root requests;
    //    enabled automatically once root tile set loads cleanly so 3+ hour sessions refresh seamlessly.
    authPlugin = new GoogleCloudAuthPlugin({
      apiToken: resolvedApiKey,
      autoRefreshToken: false,
      useRecommendedSettings: false,
    });
    tiles.registerPlugin(authPlugin);

    // 2. glTF extensions + Google Draco 1.5.7 mesh decompression
    //    autoDispose: false avoids 0.4.7 dispose() calling ktxLoader.dispose() when ktxLoader is null;
    //    we dispose dracoLoader cleanly in our own dispose().
    gltfPlugin = new GLTFExtensionsPlugin({
      dracoLoader,
      autoDispose: false,
      metadata: true,
      rtc: true,
    });
    tiles.registerPlugin(gltfPlugin);

    // 3. Index buffer compression (keeps mipmaps enabled so low-angle driving asphalt stays shimmer-free)
    compressionPlugin = new TileCompressionPlugin({
      disableMipmaps: false,
      compressIndex: true,
      compressUvs: false,
      compressNormals: false,
      compressPosition: false,
    });
    tiles.registerPlugin(compressionPlugin);

    // 4. WGS84 ReorientationPlugin (lat/lon in RADIANS; height in ellipsoidal meters)
    reorientationPlugin = new ReorientationPlugin({
      lat: currentLocation.lat * DEG2RAD,
      lon: currentLocation.lon * DEG2RAD,
      height: estimateEllipsoidalHeight(currentLocation),
      recenter: true,
    });
    tiles.registerPlugin(reorientationPlugin);

    // Apply quality settings AFTER plugin registration so errorTarget & LRU sizes are exact
    applyQualityToTiles();

    northAlignGroup.add(tiles.group);

    if (activeCamera) {
      tiles.setCamera(activeCamera);
      syncCameraResolution(activeCamera);
    }

    onLoadTileSetHandler = (ev) => {
      if (!rootLoaded) {
        rootLoaded = true;
        if (authPlugin) {
          authPlugin.autoRefreshToken = true;
        }
      }
      // Ensure world matrices stay aligned with northAlignGroup after plugin callback
      syncGroupMatrices();
      needsGroundCalibrationProbe = true;
      if (typeof options.onLoadTileSet === 'function') {
        options.onLoadTileSet(ev);
      }
    };

    onLoadModelHandler = (ev) => {
      if (ev && ev.scene) {
        styleTileModel(ev.scene);
        ev.scene.updateMatrixWorld(true);
      }
      invalidateGroundCache();
      if (!calibrationLocked) {
        needsGroundCalibrationProbe = true;
      }
      if (typeof options.onLoadModel === 'function') {
        options.onLoadModel(ev);
      }
    };

    onTileVisibilityHandler = () => {
      attributionDirty = true;
      invalidateGroundCache();
      if (!calibrationLocked) {
        needsGroundCalibrationProbe = true;
      }
    };

    onLoadErrorHandler = (ev) => {
      const err = ev && ev.error ? ev.error : new Error('3D Tiles load error');
      lastErrorObj = err;
      const msg = err && err.message ? String(err.message) : String(err);
      if (msg !== lastErrorMessage) {
        lastErrorMessage = msg;
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn('[Google3DWorld] 3D Tiles load error:', msg);
        }
      }
      if (typeof options.onError === 'function') {
        options.onError(ev);
      }
    };

    tiles.addEventListener('load-tile-set', onLoadTileSetHandler);
    tiles.addEventListener('load-model', onLoadModelHandler);
    tiles.addEventListener('tile-visibility-change', onTileVisibilityHandler);
    tiles.addEventListener('load-error', onLoadErrorHandler);

    // Immediately orient tiles.group to currentLocation so the very first update() requests the right region
    applyLocationOrientation(currentLocation, true);
  }

  // ==========================================================================
  // PUBLIC API
  // ==========================================================================

  function activate(locationId) {
    if (disposed) return null;

    const targetLoc =
      locationId !== undefined && locationId !== null
        ? resolveLocation(locationId, currentLocation)
        : currentLocation;
    const locationChanged = targetLoc.id !== currentLocation.id;
    currentLocation = targetLoc;

    const wasUninitialized = tiles === null;
    ensureTilesInitialized();

    if (tiles) {
      if (tiles.downloadQueue) tiles.downloadQueue.autoUpdate = true;
      if (tiles.parseQueue) tiles.parseQueue.autoUpdate = true;
      applyQualityToTiles();
    }

    if (!wasUninitialized && (locationChanged || locationId !== undefined || !active)) {
      applyLocationOrientation(currentLocation, true);
    }

    active = true;
    group.visible = true;
    updateLandmarkBeacon(currentLocation);
    if (landmarkBeaconGroup) {
      landmarkBeaconGroup.visible = true;
    }
    syncGroupMatrices();
    attributionDirty = true;

    return currentLocation;
  }

  function jumpToLocation(locationId) {
    if (disposed) return null;
    const targetLoc = resolveLocation(locationId, currentLocation);
    currentLocation = targetLoc;

    // Reuse the single TilesRenderer instance — NEVER re-create it on location jumps!
    if (tiles && reorientationPlugin) {
      if (Array.isArray(tiles.queuedTiles)) {
        tiles.queuedTiles.length = 0;
      }
      applyLocationOrientation(currentLocation, true);
    }

    updateLandmarkBeacon(currentLocation);
    if (landmarkBeaconGroup) {
      landmarkBeaconGroup.visible = active;
      landmarkBeaconGroup.updateMatrixWorld(true);
    }

    return currentLocation;
  }

  function deactivate() {
    active = false;
    group.visible = false;
    if (landmarkBeaconGroup) {
      landmarkBeaconGroup.visible = false;
    }
    invalidateGroundCache();
    // Pause pending downloads and flush cached sub-tile GPU VRAM cleanly so Custom World
    // runs lean & fast, while retaining `tiles.root` + the 3-hour Google auth session token
    // so re-activating Real Earth 3D never triggers a second root request.
    trimTilesForBackground();
  }

  function isActive() {
    return active && !disposed;
  }

  function getCurrentLocation() {
    return currentLocation;
  }

  function getAttribution() {
    if (!tiles || !active || disposed) {
      return DEFAULT_ATTRIBUTION;
    }
    if (!attributionDirty) {
      return cachedAttribution;
    }
    try {
      _attrScratch.length = 0;
      tiles.getAttributions(_attrScratch);
      cachedAttribution = formatAttributions(_attrScratch);
      _attrScratch.length = 0;
      attributionDirty = false;
    } catch {
      cachedAttribution = DEFAULT_ATTRIBUTION;
    }
    return cachedAttribution;
  }

  function sampleTileGroundY(x, z, fallbackY = 0) {
    const safeFallback = Number.isFinite(fallbackY) ? fallbackY : 0;
    if (!active || disposed || !tiles || !tiles.root) {
      return safeFallback;
    }
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      return safeFallback;
    }

    const qx = Math.round(x * GROUND_CACHE_SCALE);
    const qz = Math.round(z * GROUND_CACHE_SCALE);
    const cacheKey = `${qx},${qz}`;
    const cached = groundCache.get(cacheKey);

    if (cached && frameIndex - cached.frame <= GROUND_CACHE_TTL_FRAMES) {
      const y = selectSurfaceY(cached.ys, safeFallback, calibrationLocked);
      return Number.isFinite(y) ? y : safeFallback;
    }

    const startY = Math.max(safeFallback + RAY_HEADROOM_Y, RAY_MIN_ORIGIN_Y);
    const ys = raycastVerticalColumn(x, z, startY);

    if (ys && ys.length > 0) {
      if (groundCache.size >= GROUND_CACHE_MAX_ENTRIES) {
        groundCache.clear();
      }
      groundCache.set(cacheKey, { frame: frameIndex, ys });
      const chosen = selectSurfaceY(ys, safeFallback, calibrationLocked);
      return Number.isFinite(chosen) ? chosen : safeFallback;
    }

    // If the ray missed because the camera temporarily looked away from the ground tile,
    // gracefully reuse a recent valid cell entry if available, otherwise stay at safeFallback.
    if (cached && frameIndex - cached.frame <= GROUND_CACHE_TTL_FRAMES * 8) {
      const y = selectSurfaceY(cached.ys, safeFallback, calibrationLocked);
      return Number.isFinite(y) ? y : safeFallback;
    }

    return safeFallback;
  }

  /**
   * Raycasts from `targetPos` (truck/player focus) toward `desiredCamPos` against loaded 3D tile
   * meshes, pulling the chase camera cleanly in front of any photogrammetry building wall and
   * keeping it above the local street surface. Zero-GC in the hot loop.
   *
   * Mutates `out` (if provided) or `desiredCamPos` in-place AND returns the clipped vector so
   * both in-place (`clipCameraToTiles(target, pos)`) and return-value call styles work seamlessly.
   */
  function clipCameraToTiles(targetPos, desiredCamPos, out = null) {
    const dest = out || desiredCamPos;
    if (!targetPos || !desiredCamPos) return dest;

    const tx = targetPos.x;
    const ty = targetPos.y;
    const tz = targetPos.z;
    const dx0 = desiredCamPos.x;
    const dy0 = desiredCamPos.y;
    const dz0 = desiredCamPos.z;
    if (
      !Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz) ||
      !Number.isFinite(dx0) || !Number.isFinite(dy0) || !Number.isFinite(dz0)
    ) {
      return dest;
    }

    let outX = dx0;
    let outY = dy0;
    let outZ = dz0;

    if (active && !disposed && tiles && tiles.group && tiles.root) {
      _camTarget.set(tx, ty, tz);
      _camDesired.set(dx0, dy0, dz0);
      _camDir.subVectors(_camDesired, _camTarget);
      const dist = _camDir.length();

      if (Number.isFinite(dist) && dist > CAM_RAY_NEAR_M + 0.1) {
        _camDir.multiplyScalar(1 / dist);
        _camRaycaster.set(_camTarget, _camDir);
        _camRaycaster.near = CAM_RAY_NEAR_M;
        _camRaycaster.far = dist + 0.35;
        _camRaycaster.firstHitOnly = true;

        _camHits.length = 0;
        _camRaycaster.intersectObject(tiles.group, true, _camHits);

        if (_camHits.length > 0) {
          let closestHitDist = Infinity;
          for (let i = 0; i < _camHits.length; i++) {
            const hd = _camHits[i].distance;
            if (Number.isFinite(hd) && hd >= CAM_RAY_NEAR_M && hd < closestHitDist) {
              closestHitDist = hd;
            }
          }
          _camHits.length = 0;

          if (closestHitDist < dist) {
            const safeDist = Math.min(dist, Math.max(CAM_MIN_DIST_M, closestHitDist - CAM_WALL_PADDING_M));
            outX = tx + _camDir.x * safeDist;
            outY = ty + _camDir.y * safeDist;
            outZ = tz + _camDir.z * safeDist;
          }
        }

        // Prevent chase camera from dipping beneath undulating street photogrammetry
        const gY = sampleTileGroundY(outX, outZ, outY);
        if (Number.isFinite(gY) && gY - outY < 4.5) {
          const minCamY = gY + CAM_MIN_GROUND_CLEARANCE_M;
          if (outY < minCamY) {
            outY = minCamY;
          }
        }
      }
    }

    if (dest) {
      if (typeof dest.set === 'function') {
        dest.set(outX, outY, outZ);
      } else {
        dest.x = outX;
        dest.y = outY;
        dest.z = outZ;
      }
    }
    return dest;
  }

  function setQuality(q) {
    const normalized = normalizeQuality(q, isMobileDefault);
    currentQuality = normalized;
    currentProfile = QUALITY_PROFILES[normalized];
    applyQualityToTiles();
    return currentQuality;
  }

  function resize(w, h) {
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      viewportWidth = w;
      viewportHeight = h;
    }
    if (tiles && activeCamera) {
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        const dpr = getPixelRatio();
        tiles.setResolution(activeCamera, Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)));
      } else {
        syncCameraResolution(activeCamera);
      }
    }
  }

  function update(dt, cam) {
    if (!active || disposed || !tiles) return;

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0.016;
    frameIndex++;

    // Gently animate the floating destination landmark beacon (zero GC allocations)
    if (landmarkBeaconGroup && landmarkBeaconGroup.visible) {
      beaconAnimTime += safeDt;
      if (beaconAnimTime > BEACON_ANIM_PERIOD) {
        beaconAnimTime -= BEACON_ANIM_PERIOD;
      }
      const pulsePhase = Math.sin(beaconAnimTime * 2.4);
      const ringScale = 1 + 0.14 * pulsePhase;
      beaconRing.scale.set(ringScale, ringScale, 1);
      beaconRingMat.opacity = 0.42 + 0.24 * (0.5 + 0.5 * pulsePhase);

      beaconPillarMat.opacity = 0.34 + 0.10 * Math.sin(beaconAnimTime * 2.4 + 0.8);

      const bobOffset = Math.sin(beaconAnimTime * 2.1) * 0.20;
      beaconPin.position.y = BEACON_PIN_BASE_Y + bobOffset;
      beaconPin.rotation.y = (beaconPin.rotation.y + safeDt * 1.15) % (Math.PI * 2);

      beaconBadge.position.y = BEACON_BADGE_BASE_Y + bobOffset * 0.65;
    }

    const targetCam = cam || activeCamera;
    if (targetCam) {
      if (targetCam !== activeCamera) {
        if (activeCamera && tiles.hasCamera(activeCamera)) {
          tiles.deleteCamera(activeCamera);
        }
        activeCamera = targetCam;
        tiles.setCamera(activeCamera);
        syncCameraResolution(activeCamera);
      } else if (!tiles.hasCamera(activeCamera)) {
        tiles.setCamera(activeCamera);
        syncCameraResolution(activeCamera);
      }

      if (typeof activeCamera.updateMatrixWorld === 'function') {
        activeCamera.updateMatrixWorld();
      }
    }

    // Smoothly apply small LOD ground-height refinements during initial settling window
    if (Math.abs(targetGroundYOffset - groundYOffset) > 0.002) {
      const alpha = 1 - Math.exp(-8.0 * safeDt);
      groundYOffset += (targetGroundYOffset - groundYOffset) * alpha;
      if (Math.abs(targetGroundYOffset - groundYOffset) < 0.005) {
        groundYOffset = targetGroundYOffset;
      }
      if (Number.isFinite(groundYOffset)) {
        northAlignGroup.position.y = groundYOffset;
        calibrationGeneration++;
        syncGroupMatrices();
        invalidateGroundCache();
      }
    }

    if (tiles.cameras && tiles.cameras.length > 0) {
      // Temporarily clamp tile-frustum far plane so distant horizon tiles do not saturate the LRU
      // before street-level photogrammetry (depth 22-26) loads, restoring full camera.far immediately.
      const cam0 = tiles.cameras[0];
      const maxTileFar = currentProfile.tileFar || 1350;
      const canClampFar =
        cam0 &&
        typeof cam0.far === 'number' &&
        Number.isFinite(cam0.far) &&
        cam0.far > maxTileFar &&
        typeof cam0.updateProjectionMatrix === 'function';
      const prevFar = canClampFar ? cam0.far : 0;
      if (canClampFar) {
        cam0.far = maxTileFar;
        cam0.updateProjectionMatrix();
      }
      try {
        tiles.update();
      } finally {
        if (canClampFar) {
          cam0.far = prevFar;
          cam0.updateProjectionMatrix();
        }
      }
    }

    // Run throttled street-level auto-calibration probes as initial tiles stream in
    if (!calibrationLocked && tiles.root) {
      calibrationElapsed += safeDt;
      calibrationProbeCooldown -= safeDt;
      if (needsGroundCalibrationProbe || calibrationProbeCooldown <= 0) {
        needsGroundCalibrationProbe = false;
        calibrationProbeCooldown = 0.25;
        runGroundCalibrationProbe(targetCam);
      }
    }
  }

  function isCalibrating() {
    return active && !disposed && !calibrationLocked;
  }

  function getCalibrationGeneration() {
    return calibrationGeneration;
  }

  function getStats() {
    const s = tiles && tiles.stats ? tiles.stats : null;
    return {
      active: active && !disposed,
      initialized: tiles !== null,
      rootLoaded,
      quality: currentQuality,
      locationId: currentLocation ? currentLocation.id : null,
      groundCalibrated,
      calibrationLocked,
      calibrationGeneration,
      groundYOffset,
      visibleTiles: tiles && tiles.visibleTiles ? tiles.visibleTiles.size : 0,
      activeTiles: tiles && tiles.activeTiles ? tiles.activeTiles.size : 0,
      downloading: s ? s.downloading : 0,
      parsing: s ? s.parsing : 0,
      inCache: s ? s.inCache : 0,
      failed: s ? s.failed : 0,
      error: lastErrorObj ? lastErrorMessage : null,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active = false;
    group.visible = false;
    if (landmarkBeaconGroup) {
      landmarkBeaconGroup.visible = false;
      if (landmarkBeaconGroup.parent) {
        landmarkBeaconGroup.parent.remove(landmarkBeaconGroup);
      }
    }
    try {
      if (beaconRingGeo) beaconRingGeo.dispose();
      if (beaconRingMat) beaconRingMat.dispose();
      if (beaconPillarGeo) beaconPillarGeo.dispose();
      if (beaconPillarMat) beaconPillarMat.dispose();
      if (beaconPinGeo) beaconPinGeo.dispose();
      if (beaconPinMat) beaconPinMat.dispose();
      if (beaconBadgeTexture) beaconBadgeTexture.dispose();
      if (beaconBadgeMat) beaconBadgeMat.dispose();
    } catch {
      // Ignore beacon teardown errors
    }
    landmarkBeaconGroup = null;
    beaconRingGeo = null;
    beaconRingMat = null;
    beaconRing = null;
    beaconPillarGeo = null;
    beaconPillarMat = null;
    beaconPillar = null;
    beaconPinGeo = null;
    beaconPinMat = null;
    beaconPin = null;
    beaconBadgeCanvas = null;
    beaconBadgeCtx = null;
    beaconFallbackData = null;
    beaconBadgeTexture = null;
    beaconBadgeMat = null;
    beaconBadge = null;
    beaconLastRenderedId = null;

    invalidateGroundCache();

    if (tiles) {
      try {
        if (onLoadTileSetHandler) tiles.removeEventListener('load-tile-set', onLoadTileSetHandler);
        if (onLoadModelHandler) tiles.removeEventListener('load-model', onLoadModelHandler);
        if (onTileVisibilityHandler) tiles.removeEventListener('tile-visibility-change', onTileVisibilityHandler);
        if (onLoadErrorHandler) tiles.removeEventListener('load-error', onLoadErrorHandler);
      } catch {
        // Ignore teardown listener errors
      }
      try {
        if (tiles.group && tiles.group.parent) {
          tiles.group.parent.remove(tiles.group);
        }
        tiles.dispose();
      } catch {
        // Ignore TilesRenderer dispose edge cases
      }
    }

    if (dracoLoader && typeof dracoLoader.dispose === 'function') {
      try {
        dracoLoader.dispose();
      } catch {
        // Ignore Draco worker teardown errors
      }
    }

    if (group.parent) {
      group.parent.remove(group);
    }

    tiles = null;
    authPlugin = null;
    gltfPlugin = null;
    compressionPlugin = null;
    reorientationPlugin = null;
    dracoLoader = null;
    activeCamera = null;
    onLoadTileSetHandler = null;
    onLoadModelHandler = null;
    onTileVisibilityHandler = null;
    onLoadErrorHandler = null;
  }

  return {
    group,
    locations: REAL_LOCATIONS,
    activate,
    jumpToLocation,
    deactivate,
    isActive,
    isCalibrating,
    getCalibrationGeneration,
    getCurrentLocation,
    getAttribution,
    sampleTileGroundY,
    clipCameraToTiles,
    setQuality,
    resize,
    update,
    dispose,
    getStats,
  };
}

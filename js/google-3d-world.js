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

// 5-point street calibration cross around (0, 0) in meters
const CALIBRATION_OFFSETS = [
  [0, 0],
  [7, 0],
  [-7, 0],
  [0, 7],
  [0, -7],
];

const QUALITY_PROFILES = Object.freeze({
  ultra: Object.freeze({
    errorTarget: 4,
    maxDepth: 28,
    lruMinSize: 800,
    lruMaxSize: 1300,
    lruMinBytes: 256 * MB,
    lruMaxBytes: 420 * MB,
    downloadMaxJobs: 24,
    parseMaxJobs: 10,
    castShadow: true,
    anisotropy: 8,
  }),
  high: Object.freeze({
    errorTarget: 8,
    maxDepth: 24,
    lruMinSize: 600,
    lruMaxSize: 1000,
    lruMinBytes: 180 * MB,
    lruMaxBytes: 300 * MB,
    downloadMaxJobs: 20,
    parseMaxJobs: 8,
    castShadow: true,
    anisotropy: 4,
  }),
  mobile: Object.freeze({
    errorTarget: 14,
    maxDepth: 18,
    lruMinSize: 300,
    lruMaxSize: 500,
    lruMinBytes: 90 * MB,
    lruMaxBytes: 160 * MB,
    downloadMaxJobs: 12,
    parseMaxJobs: 4,
    castShadow: false,
    anisotropy: 2,
  }),
});

/**
 * All 11 verified real-world GPS anchors along the LA -> Phoenix Desert Run corridor.
 */
export const REAL_LOCATIONS = Object.freeze({
  studio_city: Object.freeze({
    id: 'studio_city',
    name: 'Studio City · Ventura Blvd & Laurel Canyon',
    lat: 34.1431,
    lon: -118.3965,
    elev: 192,
    heading: 90,
    mile: 0.0,
    tag: 'STUDIO CITY, CA',
  }),
  burbank: Object.freeze({
    id: 'burbank',
    name: 'Costco #677 Burbank · I-5 Exit 146B',
    lat: 34.1795,
    lon: -118.3204,
    elev: 175,
    heading: 130,
    mile: 7.5,
    tag: 'BURBANK, CA · $4.839',
  }),
  gorgonio: Object.freeze({
    id: 'gorgonio',
    name: 'San Gorgonio Pass · Wind Farm',
    lat: 33.9182,
    lon: -116.5881,
    elev: 365,
    heading: 105,
    mile: 105.0,
    tag: 'I-10 SAN GORGONIO',
  }),
  palmdesert: Object.freeze({
    id: 'palmdesert',
    name: 'Costco #441 Palm Desert · Exit 131',
    lat: 33.7768,
    lon: -116.3948,
    elev: 75,
    heading: 110,
    mile: 128.8,
    tag: 'PALM DESERT, CA · $4.159',
  }),
  coachella: Object.freeze({
    id: 'coachella',
    name: "Love's #207 Coachella · Exit 146",
    lat: 33.7136,
    lon: -116.1707,
    elev: -20,
    heading: 100,
    mile: 142.9,
    tag: 'COACHELLA, CA · $3.989*',
  }),
  quartzsite: Object.freeze({
    id: 'quartzsite',
    name: "Love's #286 Quartzsite · Exit 17",
    lat: 33.6609,
    lon: -114.2368,
    elev: 268,
    heading: 90,
    mile: 257.2,
    tag: 'QUARTZSITE, AZ · $2.849*',
  }),
  wickenburg: Object.freeze({
    id: 'wickenburg',
    name: 'Historic Wickenburg · US-60 & Frontier St',
    lat: 33.9686,
    lon: -112.7296,
    elev: 635,
    heading: 145,
    mile: 349.8,
    tag: 'WICKENBURG, AZ · US-60',
  }),
  garage: Object.freeze({
    id: 'garage',
    name: 'Central Station Garage · 300 N Central Ave',
    lat: 33.4519,
    lon: -112.0742,
    elev: 331,
    heading: 180,
    mile: 406.2,
    tag: "CENTRAL STATION · 8'2\" BOOKED",
  }),
  pcc: Object.freeze({
    id: 'pcc',
    name: 'Phoenix Convention Center North · 100 N 3rd St',
    lat: 33.4496,
    lon: -112.0710,
    elev: 331,
    heading: 90,
    mile: 406.2,
    tag: 'AMERICAFEST 2026',
  }),
  sonesta: Object.freeze({
    id: 'sonesta',
    name: 'Sonesta Select Camelback · 2101 E Camelback',
    lat: 33.5089,
    lon: -112.0380,
    elev: 365,
    heading: 45,
    mile: 406.2,
    tag: '#1 BASECAMP · CAMELBACK',
  }),
  hie: Object.freeze({
    id: 'hie',
    name: 'Holiday Inn Express Airport North · 800 N 44th St',
    lat: 33.4581,
    lon: -111.9866,
    elev: 348,
    heading: 90,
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

  // Scratch objects reused every frame (zero GC in hot paths)
  const _raycaster = new THREE.Raycaster();
  const _rayOrigin = new THREE.Vector3();
  const _rayDown = new THREE.Vector3(0, -1, 0);
  const _hits = [];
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
            mat.envMapIntensity = Math.min(mat.envMapIntensity, 0.75);
          }
          if (typeof mat.roughness === 'number' && mat.roughness < 0.75) {
            mat.roughness = 0.85;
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
      if (Math.hypot(cam.position.x, cam.position.z) > 45 && groundCalibrated) {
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
      if (Number.isFinite(lowY) && lowY > -120 && lowY < 120) {
        _probeYs.push(lowY);
      }
    }

    if (_probeYs.length === 0) return;

    _probeYs.sort((a, b) => a - b);

    // Guard against a single outlier photogrammetry pit while still preferring lowest street surface
    let streetWorldY = _probeYs[0];
    if (_probeYs.length >= 3 && _probeYs[1] - _probeYs[0] > 12) {
      streetWorldY = _probeYs[1];
    }

    const rawGroundY = streetWorldY - groundYOffset;
    const desiredOffset = Math.max(-120, Math.min(120, -rawGroundY));
    if (!Number.isFinite(desiredOffset)) return;

    if (calibrationSamples === 0) {
      // Snap immediately on first ground arrival so F-150 starts flush on asphalt
      groundYOffset = desiredOffset;
      targetGroundYOffset = desiredOffset;
      northAlignGroup.position.y = groundYOffset;
      syncGroupMatrices();
      invalidateGroundCache();
      groundCalibrated = true;
      calibrationSamples = 1;
      stableCalibrationCount = 0;
    } else {
      const delta = Math.abs(desiredOffset - targetGroundYOffset);
      if (delta < 12.0) {
        targetGroundYOffset = desiredOffset;
        calibrationSamples++;
        if (delta < 0.08) {
          stableCalibrationCount++;
        } else {
          stableCalibrationCount = 0;
        }
      }
    }

    const tilesIdle =
      tiles.stats &&
      tiles.stats.downloading === 0 &&
      tiles.stats.parsing === 0 &&
      tiles.visibleTiles &&
      tiles.visibleTiles.size > 0;

    if ((stableCalibrationCount >= 3 && tilesIdle && calibrationElapsed >= 1.2) || calibrationElapsed >= 5.0) {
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

    if (!wasUninitialized && (locationChanged || locationId !== undefined)) {
      applyLocationOrientation(currentLocation, true);
    }

    active = true;
    group.visible = true;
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
      applyLocationOrientation(currentLocation, true);
    }

    return currentLocation;
  }

  function deactivate() {
    active = false;
    group.visible = false;
    // Intentionally retain the TilesRenderer instance & LRU cache so re-activating
    // reuses the same 3-hour Google session without incurring a second root request.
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
      const y = selectSurfaceY(cached.ys, safeFallback, groundCalibrated);
      return Number.isFinite(y) ? y : safeFallback;
    }

    const startY = Math.max(safeFallback + RAY_HEADROOM_Y, RAY_MIN_ORIGIN_Y);
    const ys = raycastVerticalColumn(x, z, startY);

    if (ys && ys.length > 0) {
      if (groundCache.size >= GROUND_CACHE_MAX_ENTRIES) {
        groundCache.clear();
      }
      groundCache.set(cacheKey, { frame: frameIndex, ys });
      const chosen = selectSurfaceY(ys, safeFallback, groundCalibrated);
      return Number.isFinite(chosen) ? chosen : safeFallback;
    }

    // If the ray missed because the camera temporarily looked away from the ground tile,
    // gracefully reuse a recent valid cell entry if available, otherwise stay at safeFallback.
    if (cached && frameIndex - cached.frame <= GROUND_CACHE_TTL_FRAMES * 8) {
      const y = selectSurfaceY(cached.ys, safeFallback, groundCalibrated);
      return Number.isFinite(y) ? y : safeFallback;
    }

    return safeFallback;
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
        syncGroupMatrices();
        invalidateGroundCache();
      }
    }

    if (tiles.cameras && tiles.cameras.length > 0) {
      tiles.update();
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
    getCurrentLocation,
    getAttribution,
    sampleTileGroundY,
    setQuality,
    resize,
    update,
    dispose,
    getStats,
  };
}

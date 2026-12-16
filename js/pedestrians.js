// =============================================================================
// site/js/pedestrians.js
// High-Craft Articulated Animated Pedestrian System (Three.js 0.170.0 ESM)
//
// Populates ~98 articulated, animated pedestrians across every active zone:
//   1. Studio City (Mi 0-5, Ventura Blvd sidewalks, cafes & crosswalks): 24 locals
//      (incl. 4 dog-walkers with animated mini dogs on leashes, coffee cups, joggers)
//   2. Costco #677 Burbank (Mi ~7.5) & Costco #441 Palm Desert (Mi ~128.8): 12 shoppers
//      (pushing red Costco shopping carts + dining/chatting at $1.50 food court patio)
//   3. Love's #286 Quartzsite (Mi ~257.2) & Love's #207 Coachella (Mi ~142.9): 14 people
//      (travelers walking fuel pumps <-> sliding doors, indoor aisle/cooler/coffee shoppers, cashiers, Subway/Chester's/Carl's Jr. staff)
//   4. Central Station Plaza & PCC North (100 N 3rd St): 25 people
//      (AmericaFest attendees walking glowing 6-min Polk->3rd St route w/ translucent clear totes + check-in staff)
//   5. Sonesta Camelback & Holiday Inn Express Airport North: 11 people
//      (pool-deck loungers & strollers, breakfast bar guests, front-desk concierges)
//   6. Downtown Nightlife (Cornish Pasty / Valley Bar) & Fuentes Rally III: 12 people
//      (evening strollers on Monroe/Central, pub/speakeasy staff & patrons, Rally III red-carpet crowd)
//
// Performance & Safety Guarantees:
//   - Aggressive geometry & material sharing -> total scene triangle budget < 18,000 tris
//   - Distance culling (> 160m from cameraPos/truckPos/playerPos -> visible = false & skip animation)
//   - Smooth player/truck avoidance (~4.5m sidestep/pause & face away)
//   - 100% Headless Three.js 0.170.0 safe (zero DOM/window dependencies), 0 NaNs, 0 PII
// =============================================================================

const CULL_DISTANCE = 160.0;
const CULL_DISTANCE_SQ = CULL_DISTANCE * CULL_DISTANCE;

const PLAYER_AVOID_RADIUS = 4.5;
const TRUCK_AVOID_RADIUS = 5.2;

const DEFAULT_HUB = { x: 4720, y: 14.0, z: -90 };

// -----------------------------------------------------------------------------
// 1. DETERMINISTIC PRNG & MATH HELPERS
// -----------------------------------------------------------------------------
function createRng(seed = 20261217) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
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

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAngle(current, target, alpha) {
  const diff = wrapAngle(target - current);
  return current + diff * clamp(alpha, 0, 1);
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

// -----------------------------------------------------------------------------
// 2. SCULPTED LOW-POLY SHARED GEOMETRY BUILDERS (TRIANGLES STRICTLY BUDGETED!)
// -----------------------------------------------------------------------------

/**
 * Merges an array of simple BufferGeometries into one compact non-indexed BufferGeometry
 * (disposing source inputs). Guarantees valid position & normal attributes.
 */
function mergeSimpleGeos(THREE, geos) {
  const expanded = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (let i = 0; i < expanded.length; i++) {
    totalVerts += expanded[i].getAttribute('position').count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (let i = 0; i < expanded.length; i++) {
    const g = expanded[i];
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    positions.set(pos.array, offset * 3);
    normals.set(norm.array, offset * 3);
    offset += pos.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Builds a sleek, tapered, oval-section limb or torso anchored cleanly at a pivot.
 * Polygon-fan caps cost only (sides - 2) triangles instead of Three.js's (sides) triangles.
 *   sides = 4, capTop = true, capBot = false -> 10 tris!
 *   sides = 6, capTop = true, capBot = true  -> 20 tris!
 */
function createSculptedPrismGeo(THREE, {
  topRx,
  topRz,
  botRx,
  botRz,
  length,
  sides = 4,
  capTop = true,
  capBot = true,
  pivot = 'top', // 'top' (0..-length), 'center' (-length/2..+length/2), 'bottom' (0..+length)
  angleOffset = Math.PI * 0.25,
  topShiftZ = 0,
  botShiftZ = 0,
}) {
  const yTop = pivot === 'top' ? 0 : pivot === 'bottom' ? length : length * 0.5;
  const yBot = yTop - length;

  const verts = [];
  const norms = [];
  const indices = [];

  // Ring 0 (top) & Ring 1 (bottom) with smooth radial side normals
  for (let i = 0; i < sides; i++) {
    const theta = angleOffset + (i / sides) * Math.PI * 2;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);

    const nx = ct;
    const nz = st;

    // Top vertex
    verts.push(ct * topRx, yTop, st * topRz + topShiftZ);
    norms.push(nx, 0.08, nz);

    // Bottom vertex
    verts.push(ct * botRx, yBot, st * botRz + botShiftZ);
    norms.push(nx, -0.08, nz);
  }

  // Normalize side normals
  for (let i = 0; i < norms.length; i += 3) {
    const l = Math.hypot(norms[i], norms[i + 1], norms[i + 2]) || 1;
    norms[i] /= l;
    norms[i + 1] /= l;
    norms[i + 2] /= l;
  }

  // Side quads (2 tris per side, outward CCW winding)
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    const t0 = i * 2;
    const b0 = i * 2 + 1;
    const t1 = next * 2;
    const b1 = next * 2 + 1;
    indices.push(t0, b0, b1);
    indices.push(t0, b1, t1);
  }

  // Top cap polygon fan (sides - 2 tris, upward normal)
  if (capTop && sides >= 3) {
    const baseIdx = verts.length / 3;
    for (let i = 0; i < sides; i++) {
      const theta = angleOffset + (i / sides) * Math.PI * 2;
      verts.push(Math.cos(theta) * topRx, yTop, Math.sin(theta) * topRz + topShiftZ);
      norms.push(0, 1, 0);
    }
    for (let i = 1; i < sides - 1; i++) {
      indices.push(baseIdx, baseIdx + i + 1, baseIdx + i);
    }
  }

  // Bottom cap polygon fan (sides - 2 tris, downward normal)
  if (capBot && sides >= 3) {
    const baseIdx = verts.length / 3;
    for (let i = 0; i < sides; i++) {
      const theta = angleOffset + (i / sides) * Math.PI * 2;
      verts.push(Math.cos(theta) * botRx, yBot, Math.sin(theta) * botRz + botShiftZ);
      norms.push(0, -1, 0);
    }
    for (let i = 1; i < sides - 1; i++) {
      indices.push(baseIdx, baseIdx + i, baseIdx + i + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Smooth-shaded, anatomically contoured human head ellipsoid (exact 20 triangles!).
 * Uses welded icosahedron topology with subtle chin/jaw sculpting & smooth ellipsoid normals.
 */
function createSculptedHeadGeo(THREE) {
  const phi = (1 + Math.sqrt(5)) * 0.5;
  const rawVerts = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ];
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const rx = 0.105;
  const ry = 0.128;
  const rz = 0.112;

  const positions = new Float32Array(rawVerts.length * 3);
  const normals = new Float32Array(rawVerts.length * 3);

  for (let i = 0; i < rawVerts.length; i++) {
    const [vx, vy, vz] = rawVerts[i];
    const inv = 1 / Math.hypot(vx, vy, vz);
    let nx = vx * inv;
    let ny = vy * inv;
    let nz = vz * inv;

    // Gentle anatomical jaw taper on lower half + slightly fuller cranium
    const jawScale = ny < 0 ? 0.87 : 1.02;
    const px = nx * rx * jawScale;
    const py = ny * ry;
    const pz = nz * rz * (ny < -0.25 && nz > 0 ? 0.94 : 1.0);

    positions[i * 3] = px;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = pz;

    const nl = Math.hypot(nx / rx, ny / ry, nz / rz) || 1;
    normals[i * 3] = (nx / rx) / nl;
    normals[i * 3 + 1] = (ny / ry) / nl;
    normals[i * 3 + 2] = (nz / rz) / nl;
  }

  const indices = [];
  for (let i = 0; i < faces.length; i++) {
    indices.push(faces[i][0], faces[i][1], faces[i][2]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Sleek sculpted sneaker / shoe wedge (10 tris, omitting hidden top cap under ankle).
 * Bottom sole sits cleanly at local y = 0.00 so every pedestrian stands flush on ground.
 */
function createSculptedShoeGeo(THREE) {
  const geo = createSculptedPrismGeo(THREE, {
    topRx: 0.044,
    topRz: 0.075,
    botRx: 0.050,
    botRz: 0.118,
    length: 0.088,
    sides: 4,
    capTop: false,
    capBot: true,
    pivot: 'bottom',
    angleOffset: Math.PI * 0.25,
    topShiftZ: 0.012,
    botShiftZ: 0.042,
  });
  return geo;
}

/**
 * Creates 5 distinct sculpted hair / cap / sun-hat BufferGeometries (each 10-16 tris).
 */
function createHeadwearGeometries(THREE) {
  // 1. Short cropped sculpted hair cap (10 tris)
  const shortHair = createSculptedPrismGeo(THREE, {
    topRx: 0.095,
    topRz: 0.105,
    botRx: 0.116,
    botRz: 0.122,
    length: 0.11,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'bottom',
    topShiftZ: -0.012,
    botShiftZ: -0.015,
  });
  shortHair.translate(0, 0.038, 0);

  // 2. Shoulder-length styled hair drape (16 tris: crown + back/side drape)
  const longTop = createSculptedPrismGeo(THREE, {
    topRx: 0.104,
    topRz: 0.112,
    botRx: 0.124,
    botRz: 0.124,
    length: 0.11,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'bottom',
    topShiftZ: -0.010,
    botShiftZ: -0.014,
  });
  longTop.translate(0, 0.036, 0);
  const longBack = createSculptedPrismGeo(THREE, {
    topRx: 0.116,
    topRz: 0.068,
    botRx: 0.128,
    botRz: 0.058,
    length: 0.21,
    sides: 3,
    capTop: false,
    capBot: false,
    pivot: 'top',
    angleOffset: Math.PI * 0.5,
    topShiftZ: -0.055,
    botShiftZ: -0.072,
  });
  longBack.translate(0, 0.065, 0);
  const longHair = mergeSimpleGeos(THREE, [longTop, longBack]); // 16 tris

  // 3. Hair cap with top/back bun (16 tris)
  const bunBase = createSculptedPrismGeo(THREE, {
    topRx: 0.098,
    topRz: 0.106,
    botRx: 0.118,
    botRz: 0.122,
    length: 0.105,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'bottom',
    topShiftZ: -0.012,
    botShiftZ: -0.015,
  });
  bunBase.translate(0, 0.038, 0);
  const bunKnot = createSculptedPrismGeo(THREE, {
    topRx: 0.036,
    topRz: 0.036,
    botRx: 0.056,
    botRz: 0.056,
    length: 0.075,
    sides: 3,
    capTop: true,
    capBot: false,
    pivot: 'center',
  }); // 7 tris
  bunKnot.translate(0, 0.125, -0.095);
  const bunHair = mergeSimpleGeos(THREE, [bunBase, bunKnot]); // 17 tris

  // 4. Baseball cap with forward visor brim (15 tris)
  const capCrown = createSculptedPrismGeo(THREE, {
    topRx: 0.092,
    topRz: 0.098,
    botRx: 0.118,
    botRz: 0.124,
    length: 0.105,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'bottom',
    topShiftZ: -0.005,
    botShiftZ: 0.0,
  });
  capCrown.translate(0, 0.044, 0);
  const capBrim = createSculptedPrismGeo(THREE, {
    topRx: 0.095,
    topRz: 0.088,
    botRx: 0.098,
    botRz: 0.092,
    length: 0.018,
    sides: 3,
    capTop: true,
    capBot: false,
    pivot: 'bottom',
    angleOffset: Math.PI * 0.5,
  }); // 7 tris -> total 17 tris
  capBrim.translate(0, 0.044, 0.112);
  const baseballCap = mergeSimpleGeos(THREE, [capCrown, capBrim]);

  // 5. Resort Sun Hat (Sonesta pool deck / Ventura Blvd sunny stroll — 18 tris)
  const sunCrown = createSculptedPrismGeo(THREE, {
    topRx: 0.092,
    topRz: 0.098,
    botRx: 0.114,
    botRz: 0.118,
    length: 0.095,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'bottom',
  });
  sunCrown.translate(0, 0.068, 0);
  const sunBrim = createSculptedPrismGeo(THREE, {
    topRx: 0.23,
    topRz: 0.23,
    botRx: 0.24,
    botRz: 0.24,
    length: 0.018,
    sides: 5,
    capTop: true,
    capBot: false,
    pivot: 'bottom',
  });
  sunBrim.translate(0, 0.056, 0);
  const sunHat = mergeSimpleGeos(THREE, [sunCrown, sunBrim]); // 10 + 13 = 23 tris

  return {
    short: shortHair,
    long: longHair,
    bun: bunHair,
    cap: baseballCap,
    sunhat: sunHat,
  };
}

/**
 * Shared prop geometries (animated dogs, red Costco shopping carts, translucent
 * stadium clear totes, coffee/soda cups, food court hot dogs).
 */
function createPropGeometries(THREE) {
  // Mini Dog parts (animated legs + wagging tail!)
  const dogBody = createSculptedPrismGeo(THREE, {
    topRx: 0.11,
    topRz: 0.23,
    botRx: 0.10,
    botRz: 0.22,
    length: 0.18,
    sides: 4,
    capTop: true,
    capBot: true,
    pivot: 'center',
  }); // 12 tris
  const dogHeadPart = createSculptedPrismGeo(THREE, {
    topRx: 0.085,
    topRz: 0.10,
    botRx: 0.082,
    botRz: 0.115,
    length: 0.13,
    sides: 4,
    capTop: true,
    capBot: true,
    pivot: 'center',
  });
  const dogSnout = createSculptedPrismGeo(THREE, {
    topRx: 0.044,
    topRz: 0.068,
    botRx: 0.038,
    botRz: 0.068,
    length: 0.065,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'center',
  });
  dogSnout.translate(0, -0.02, 0.105);
  const earL = createSculptedPrismGeo(THREE, {
    topRx: 0.020, topRz: 0.028, botRx: 0.016, botRz: 0.026, length: 0.085, sides: 3, capTop: false, capBot: false, pivot: 'center',
  });
  earL.translate(0.085, 0.01, -0.01);
  const earR = createSculptedPrismGeo(THREE, {
    topRx: 0.020, topRz: 0.028, botRx: 0.016, botRz: 0.026, length: 0.085, sides: 3, capTop: false, capBot: false, pivot: 'center',
  });
  earR.translate(-0.085, 0.01, -0.01);
  const dogHead = mergeSimpleGeos(THREE, [dogHeadPart, dogSnout, earL, earR]); // 34 tris
  const dogLeg = createSculptedPrismGeo(THREE, {
    topRx: 0.028,
    topRz: 0.030,
    botRx: 0.022,
    botRz: 0.026,
    length: 0.21,
    sides: 4,
    capTop: false,
    capBot: false,
    pivot: 'top',
  }); // 8 tris
  const dogTail = createSculptedPrismGeo(THREE, {
    topRx: 0.016,
    topRz: 0.016,
    botRx: 0.026,
    botRz: 0.026,
    length: 0.18,
    sides: 3,
    capTop: true,
    capBot: false,
    pivot: 'bottom',
  }); // 7 tris
  const leashGeo = new THREE.CylinderGeometry(0.008, 0.008, 1.0, 3, 1, true); // 6 tris
  leashGeo.rotateX(Math.PI * 0.5);

  // Red Costco Shopping Cart (2 merged meshes: red basket/handle + chrome frame/wheels)
  const cartBasket = createSculptedPrismGeo(THREE, {
    topRx: 0.30,
    topRz: 0.44,
    botRx: 0.26,
    botRz: 0.36,
    length: 0.36,
    sides: 4,
    capTop: false,
    capBot: true,
    pivot: 'bottom',
  });
  cartBasket.translate(0, 0.56, 0.06);
  const cartHandle = createSculptedPrismGeo(THREE, {
    topRx: 0.28, topRz: 0.025, botRx: 0.28, botRz: 0.025, length: 0.04, sides: 4, capTop: true, capBot: false, pivot: 'center',
  });
  cartHandle.translate(0, 0.96, -0.34);
  const cartRedGeo = mergeSimpleGeos(THREE, [cartBasket, cartHandle]); // 20 tris

  const cartTray = createSculptedPrismGeo(THREE, {
    topRx: 0.25, topRz: 0.36, botRx: 0.25, botRz: 0.36, length: 0.04, sides: 4, capTop: true, capBot: false, pivot: 'center',
  });
  cartTray.translate(0, 0.20, 0.02);
  const strutBL = new THREE.CylinderGeometry(0.018, 0.018, 0.78, 3, 1, true);
  strutBL.translate(0.24, 0.58, -0.32);
  const strutBR = new THREE.CylinderGeometry(0.018, 0.018, 0.78, 3, 1, true);
  strutBR.translate(-0.24, 0.58, -0.32);
  const strutFL = new THREE.CylinderGeometry(0.018, 0.018, 0.44, 3, 1, true);
  strutFL.translate(0.22, 0.42, 0.32);
  const strutFR = new THREE.CylinderGeometry(0.018, 0.018, 0.44, 3, 1, true);
  strutFR.translate(-0.22, 0.42, 0.32);
  const wheelFL = new THREE.CylinderGeometry(0.055, 0.055, 0.045, 4, 1, true);
  wheelFL.rotateZ(Math.PI * 0.5);
  wheelFL.translate(0.22, 0.06, 0.30);
  const wheelFR = new THREE.CylinderGeometry(0.055, 0.055, 0.045, 4, 1, true);
  wheelFR.rotateZ(Math.PI * 0.5);
  wheelFR.translate(-0.22, 0.06, 0.30);
  const wheelBL = new THREE.CylinderGeometry(0.055, 0.055, 0.045, 4, 1, true);
  wheelBL.rotateZ(Math.PI * 0.5);
  wheelBL.translate(0.22, 0.06, -0.28);
  const wheelBR = new THREE.CylinderGeometry(0.055, 0.055, 0.045, 4, 1, true);
  wheelBR.rotateZ(Math.PI * 0.5);
  wheelBR.translate(-0.22, 0.06, -0.28);
  const cartFrameGeo = mergeSimpleGeos(THREE, [
    cartTray, strutFL, strutFR, strutBL, strutBR, wheelFL, wheelFR, wheelBL, wheelBR,
  ]); // 66 tris

  const cartGoodsGeo = createSculptedPrismGeo(THREE, {
    topRx: 0.21, topRz: 0.26, botRx: 0.21, botRz: 0.26, length: 0.22, sides: 4, capTop: true, capBot: false, pivot: 'bottom',
  }); // 10 tris
  cartGoodsGeo.translate(0.0, 0.80, 0.08);

  // Translucent Stadium Clear Tote Bag (<= 12"x6"x12" -> 0.30m x 0.15m x 0.30m!)
  const clearBagShell = createSculptedPrismGeo(THREE, {
    topRx: 0.085, topRz: 0.165, botRx: 0.082, botRz: 0.155, length: 0.28, sides: 4, capTop: false, capBot: true, pivot: 'top',
  }); // 10 tris
  clearBagShell.translate(0, -0.08, 0);

  const handleArch = createSculptedPrismGeo(THREE, {
    topRx: 0.052, topRz: 0.082, botRx: 0.052, botRz: 0.082, length: 0.075, sides: 4, capTop: false, capBot: false, pivot: 'top',
  }); // 8 tris
  handleArch.translate(0, -0.01, 0);
  const pouchInner = createSculptedPrismGeo(THREE, {
    topRx: 0.048, topRz: 0.088, botRx: 0.048, botRz: 0.088, length: 0.15, sides: 4, capTop: true, capBot: false, pivot: 'top',
  }); // 10 tris
  pouchInner.translate(0, -0.18, 0.01);
  const clearBagAccent = mergeSimpleGeos(THREE, [handleArch, pouchInner]); // 18 tris

  // Coffee Cup / Costco Soda Cup (10 tris)
  const cupGeo = createSculptedPrismGeo(THREE, {
    topRx: 0.044,
    topRz: 0.044,
    botRx: 0.032,
    botRz: 0.032,
    length: 0.14,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'center',
  }); // 10 tris

  return {
    dogBody,
    dogHead,
    dogLeg,
    dogTail,
    leashGeo,
    cartRedGeo,
    cartFrameGeo,
    cartGoodsGeo,
    clearBagShell,
    clearBagAccent,
    cupGeo,
  };
}

/**
 * Shared geometry & material registry — aggressively reused across all ~94 characters!
 */
function createSharedAssets(THREE) {
  const geos = [];
  const mats = [];

  const trackGeo = (g) => {
    geos.push(g);
    return g;
  };
  const trackMat = (m) => {
    mats.push(m);
    return m;
  };

  const headGeo = trackGeo(createSculptedHeadGeo(THREE)); // 20 tris
  const headwear = createHeadwearGeometries(THREE);
  Object.values(headwear).forEach(trackGeo);

  // Sculpted tapered torso (broad shoulders tapering cleanly to waist, 6 sides, 20 tris)
  const torsoGeo = trackGeo(createSculptedPrismGeo(THREE, {
    topRx: 0.21,
    topRz: 0.118,
    botRx: 0.142,
    botRz: 0.096,
    length: 0.45,
    sides: 6,
    capTop: true,
    capBot: true,
    pivot: 'bottom',
    angleOffset: 0,
  }));

  // Pelvis / hip band (4 sides, 10 tris)
  const pelvisGeo = trackGeo(createSculptedPrismGeo(THREE, {
    topRx: 0.145,
    topRz: 0.098,
    botRx: 0.156,
    botRz: 0.104,
    length: 0.16,
    sides: 4,
    capTop: false,
    capBot: true,
    pivot: 'center',
  }));

  // Pivoting limbs (all 4-sided smooth oval cross-sections, 10 tris each!)
  const upperArmGeo = trackGeo(createSculptedPrismGeo(THREE, {
    topRx: 0.052,
    topRz: 0.052,
    botRx: 0.042,
    botRz: 0.042,
    length: 0.28,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'top',
  }));

  const forearmGeo = trackGeo(createSculptedPrismGeo(THREE, {
    topRx: 0.041,
    topRz: 0.041,
    botRx: 0.032,
    botRz: 0.036,
    length: 0.26,
    sides: 4,
    capTop: false,
    capBot: true,
    pivot: 'top',
  }));

  const thighGeo = trackGeo(createSculptedPrismGeo(THREE, {
    topRx: 0.076,
    topRz: 0.080,
    botRx: 0.056,
    botRz: 0.058,
    length: 0.45,
    sides: 4,
    capTop: false,
    capBot: false,
    pivot: 'top',
  }));

  const calfGeo = trackGeo(createSculptedPrismGeo(THREE, {
    topRx: 0.055,
    topRz: 0.057,
    botRx: 0.038,
    botRz: 0.040,
    length: 0.40,
    sides: 4,
    capTop: true,
    capBot: false,
    pivot: 'top',
  }));

  const shoeGeo = trackGeo(createSculptedShoeGeo(THREE)); // 10 tris

  const props = createPropGeometries(THREE);
  Object.values(props).forEach(trackGeo);

  // Material Palettes (all shared MeshStandardMaterials)
  const makeMat = (color, roughness = 0.78, metalness = 0.04, extra = null) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...(extra || {}) }));

  const skinMats = [
    makeMat(0xf2cfb6, 0.68, 0.02), // warm ivory
    makeMat(0xe2b28f, 0.68, 0.02), // peach tan
    makeMat(0xcfa07a, 0.66, 0.02), // golden olive
    makeMat(0xb27c56, 0.66, 0.02), // warm caramel
    makeMat(0x8a5a3c, 0.64, 0.02), // rich chestnut
    makeMat(0x5e3b28, 0.64, 0.02), // deep espresso
  ];

  const hairMats = [
    makeMat(0x1c1816, 0.82, 0.04), // espresso black
    makeMat(0x3a271c, 0.80, 0.04), // dark brown
    makeMat(0x634029, 0.78, 0.04), // chestnut
    makeMat(0xb8935c, 0.76, 0.04), // sandy blonde
    makeMat(0x7b3b24, 0.78, 0.04), // auburn
    makeMat(0x9a9b9e, 0.75, 0.05), // silver gray
  ];

  const hatMats = {
    navy: makeMat(0x1d3557, 0.76),
    crimson: makeMat(0xb91c1c, 0.76),
    straw: makeMat(0xdfd0ad, 0.88),
    cream: makeMat(0xefe8d8, 0.82),
    subwayGreen: makeMat(0x007a22, 0.74),
    lovesYellow: makeMat(0xf5c400, 0.70),
    charcoal: makeMat(0x272a30, 0.78),
  };

  const outfitTops = {
    // Studio City / California casual
    sageLinen: makeMat(0x6b8e78, 0.84),
    terracotta: makeMat(0xc46444, 0.82),
    creamKnit: makeMat(0xebe2d2, 0.86),
    denimBlue: makeMat(0x3b628c, 0.82),
    coralTank: makeMat(0xe06858, 0.78),
    tealSport: makeMat(0x1f8a8c, 0.76),
    mustardTee: makeMat(0xd49b38, 0.82),
    oliveJacket: makeMat(0x4f5d42, 0.82),
    // AmericaFest / Smart casual / Patriot palette
    navyBlazer: makeMat(0x1b2e4d, 0.74),
    crispWhite: makeMat(0xf2f0eb, 0.80),
    amfestRed: makeMat(0xb8222a, 0.78),
    skyPolo: makeMat(0x4c82b8, 0.78),
    staffRoyal: makeMat(0x104da1, 0.72),
    // Resort / Hotel
    resortTurquoise: makeMat(0x28b8c0, 0.78),
    resortCoral: makeMat(0xee7862, 0.80),
    sandLinen: makeMat(0xdcc9ac, 0.86),
    conciergeCharcoal: makeMat(0x232730, 0.68, 0.08),
    // Gas Station / Retail Staff
    lovesPolo: makeMat(0xf2c200, 0.74),
    subwayPolo: makeMat(0x007a22, 0.74),
    chestersPolo: makeMat(0xc8102e, 0.74),
    carlsPolo: makeMat(0x1e1f24, 0.74),
    costcoVest: makeMat(0xd41a32, 0.74),
    // Nightlife / Rally III Noir
    noirBlack: makeMat(0x18191e, 0.72, 0.08),
    burgundyCoat: makeMat(0x6b1d28, 0.76),
    slateJacket: makeMat(0x3b424d, 0.76),
    camelCoat: makeMat(0xb88b5a, 0.80),
  };

  const pantsMats = {
    darkDenim: makeMat(0x28384d, 0.86),
    lightDenim: makeMat(0x557599, 0.86),
    khaki: makeMat(0xbaa684, 0.84),
    charcoalSlacks: makeMat(0x2c3038, 0.80),
    navyChinos: makeMat(0x1f2d42, 0.82),
    blackPants: makeMat(0x1a1c20, 0.82),
    oliveShorts: makeMat(0x546148, 0.84),
    swimTurquoise: makeMat(0x1ca3b5, 0.76),
    swimCoral: makeMat(0xd45848, 0.76),
  };

  const shoeMats = [
    makeMat(0xf0eee9, 0.74), // crisp white sneakers
    makeMat(0x222428, 0.66, 0.08), // dark loafers/boots
    makeMat(0x6b4a34, 0.72), // brown leather shoes
    makeMat(0x3a526e, 0.76), // navy athletic shoes
  ];

  const dogCoatMats = [
    makeMat(0xd4a45a, 0.88), // golden retriever
    makeMat(0x5b3a24, 0.88), // chocolate lab
    makeMat(0xeae0cf, 0.90), // cream terrier
    makeMat(0x262426, 0.86), // black spaniel
  ];

  const propMats = {
    leash: makeMat(0x9e2a2b, 0.78),
    cartRed: makeMat(0xe31837, 0.38, 0.16),
    cartChrome: makeMat(0xc0c7d0, 0.28, 0.76),
    cartGoods: makeMat(0xd8a866, 0.78),
    clearBagGlass: trackMat(new THREE.MeshStandardMaterial({
      color: 0xdff6ff,
      roughness: 0.08,
      metalness: 0.14,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
    })),
    clearBagTrim: makeMat(0x1b2432, 0.72),
    coffeeCup: makeMat(0xf4eee4, 0.56),
    costcoSodaCup: makeMat(0xe31837, 0.44),
  };

  return {
    geos,
    mats,
    headGeo,
    headwear,
    torsoGeo,
    pelvisGeo,
    upperArmGeo,
    forearmGeo,
    thighGeo,
    calfGeo,
    shoeGeo,
    props,
    skinMats,
    hairMats,
    hatMats,
    outfitTops,
    pantsMats,
    shoeMats,
    dogCoatMats,
    propMats,
  };
}

// -----------------------------------------------------------------------------
// 3. ARTICULATED CHARACTER RIG BUILDER
// -----------------------------------------------------------------------------

function buildArticulatedPedestrian(THREE, assets, spec) {
  const root = new THREE.Group();
  root.name = `Ped_${spec.zone}_${spec.id}`;

  const scaleH = spec.scaleH || 1.0;
  const scaleW = spec.scaleW || 1.0;

  // Inner rig scaled subtly per person so crowds look naturally varied in height & build
  const rig = new THREE.Group();
  rig.scale.set(scaleW, scaleH, scaleW);
  root.add(rig);

  const skinMat = assets.skinMats[spec.skinIdx % assets.skinMats.length];
  const hairMat = spec.hatMat || assets.hairMats[spec.hairIdx % assets.hairMats.length];
  const topMat = spec.topMat;
  const forearmMat = spec.shortSleeve ? skinMat : topMat;
  const pantsMat = spec.pantsMat;
  const calfMat = spec.shorts ? skinMat : pantsMat;
  const shoeMat = assets.shoeMats[spec.shoeIdx % assets.shoeMats.length];

  // Anatomical hierarchy:
  //   rig -> hips (y = 0.91)
  //            ├─ pelvisMesh
  //            ├─ thighPivotL/R (y = -0.02, x = ±0.095) -> thigh -> calfPivot (y = -0.43) -> calf -> shoe (y = -0.46)
  //            └─ torso (y = +0.06)
  //                 ├─ torsoMesh
  //                 ├─ headGroup (y = +0.57) -> headMesh + hair/hat
  //                 └─ armPivotL/R (x = ±0.215, y = +0.41) -> upperArm -> forearmPivot (y = -0.26) -> forearm (+ prop)

  const baseHipY = 0.91;
  const hips = new THREE.Group();
  hips.position.set(0, baseHipY, 0);
  rig.add(hips);

  const pelvisMesh = new THREE.Mesh(assets.pelvisGeo, pantsMat);
  pelvisMesh.castShadow = false;
  hips.add(pelvisMesh);

  // Legs
  function makeLeg(sideSign) {
    const thighPivot = new THREE.Group();
    thighPivot.position.set(sideSign * 0.094, -0.02, 0);
    hips.add(thighPivot);

    const thighMesh = new THREE.Mesh(assets.thighGeo, pantsMat);
    thighPivot.add(thighMesh);

    const calfPivot = new THREE.Group();
    calfPivot.position.set(0, -0.43, 0);
    thighPivot.add(calfPivot);

    const calfMesh = new THREE.Mesh(assets.calfGeo, calfMat);
    calfPivot.add(calfMesh);

    const shoeMesh = new THREE.Mesh(assets.shoeGeo, shoeMat);
    shoeMesh.position.set(0, -0.46, 0); // Sole rests cleanly at y = 0.91 - 0.02 - 0.43 - 0.46 = 0.00!
    calfPivot.add(shoeMesh);

    return { thighPivot, calfPivot };
  }

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // Torso (child of hips for smooth counter-twist & lean)
  const torso = new THREE.Group();
  torso.position.set(0, 0.06, 0);
  hips.add(torso);

  const torsoMesh = new THREE.Mesh(assets.torsoGeo, topMat);
  torso.add(torsoMesh);

  // Head + Hair/Cap/Sunhat
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.58, 0.01);
  torso.add(headGroup);

  const headMesh = new THREE.Mesh(assets.headGeo, skinMat);
  headGroup.add(headMesh);

  const hwGeo = assets.headwear[spec.hairStyle] || assets.headwear.short;
  const hwMesh = new THREE.Mesh(hwGeo, hairMat);
  headGroup.add(hwMesh);

  // Arms (hung slightly outward at shoulders so NEVER T-posing or clipping torso)
  function makeArm(sideSign) {
    const armPivot = new THREE.Group();
    armPivot.position.set(sideSign * 0.222, 0.405, 0);
    armPivot.rotation.z = sideSign * 0.065;
    torso.add(armPivot);

    const upperArmMesh = new THREE.Mesh(assets.upperArmGeo, topMat);
    armPivot.add(upperArmMesh);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.26, 0);
    armPivot.add(forearmPivot);

    const forearmMesh = new THREE.Mesh(assets.forearmGeo, forearmMat);
    forearmPivot.add(forearmMesh);

    return { armPivot, forearmPivot };
  }

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Optional Zone-Authentic Props
  let propRef = null;

  if (spec.prop === 'coffee' || spec.prop === 'soda') {
    const cup = new THREE.Mesh(
      assets.props.cupGeo,
      spec.prop === 'soda' ? assets.propMats.costcoSodaCup : assets.propMats.coffeeCup
    );
    cup.position.set(0, -0.26, 0.055);
    cup.rotation.x = Math.PI * 0.5;
    armR.forearmPivot.add(cup);
    propRef = { type: spec.prop, mesh: cup };
  } else if (spec.prop === 'clearbag') {
    const bagGroup = new THREE.Group();
    bagGroup.position.set(-0.04, -0.25, 0.02);
    const shell = new THREE.Mesh(assets.props.clearBagShell, assets.propMats.clearBagGlass);
    const accent = new THREE.Mesh(assets.props.clearBagAccent, assets.propMats.clearBagTrim);
    bagGroup.add(shell, accent);
    armR.forearmPivot.add(bagGroup);
    propRef = { type: 'clearbag', group: bagGroup };
  } else if (spec.prop === 'cart') {
    const cartGroup = new THREE.Group();
    cartGroup.position.set(0, 0, 0.74);
    const redShell = new THREE.Mesh(assets.props.cartRedGeo, assets.propMats.cartRed);
    const frame = new THREE.Mesh(assets.props.cartFrameGeo, assets.propMats.cartChrome);
    const goods = new THREE.Mesh(assets.props.cartGoodsGeo, assets.propMats.cartGoods);
    cartGroup.add(redShell, frame, goods);
    root.add(cartGroup);
    propRef = { type: 'cart', group: cartGroup };
  } else if (spec.prop === 'dog') {
    const dogCoat = assets.dogCoatMats[(spec.dogIdx || 0) % assets.dogCoatMats.length];
    const dogGroup = new THREE.Group();
    dogGroup.position.set(0.36, 0, 1.05);

    const dogBodyGroup = new THREE.Group();
    dogBodyGroup.position.set(0, 0.28, 0);
    dogGroup.add(dogBodyGroup);

    const bodyM = new THREE.Mesh(assets.props.dogBody, dogCoat);
    dogBodyGroup.add(bodyM);

    const headM = new THREE.Mesh(assets.props.dogHead, dogCoat);
    headM.position.set(0, 0.11, 0.23);
    dogBodyGroup.add(headM);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.05, -0.22);
    tailPivot.rotation.x = -0.75;
    const tailM = new THREE.Mesh(assets.props.dogTail, dogCoat);
    tailPivot.add(tailM);
    dogBodyGroup.add(tailPivot);

    const dogLegs = [];
    const legCoords = [
      [0.072, -0.07, 0.15],
      [-0.072, -0.07, 0.15],
      [0.072, -0.07, -0.15],
      [-0.072, -0.07, -0.15],
    ];
    for (let li = 0; li < legCoords.length; li++) {
      const lp = new THREE.Group();
      lp.position.set(legCoords[li][0], legCoords[li][1], legCoords[li][2]);
      lp.add(new THREE.Mesh(assets.props.dogLeg, dogCoat));
      dogBodyGroup.add(lp);
      dogLegs.push(lp);
    }

    // Visual leash connecting owner's left hand ~(0.24, 0.88, 0.25) to dog collar ~(0.36, 0.36, 1.24)
    const leash = new THREE.Mesh(assets.props.leashGeo, assets.propMats.leash);
    const lx0 = 0.24;
    const ly0 = 0.88 * scaleH;
    const lz0 = 0.24;
    const lx1 = 0.36;
    const ly1 = 0.36;
    const lz1 = 1.22;
    const dx = lx1 - lx0;
    const dy = ly1 - ly0;
    const dz = lz1 - lz0;
    const lLen = Math.hypot(dx, dy, dz) || 1;
    leash.position.set((lx0 + lx1) * 0.5, (ly0 + ly1) * 0.5, (lz0 + lz1) * 0.5);
    leash.scale.set(1, 1, lLen);
    leash.lookAt(lx1, ly1, lz1);

    root.add(dogGroup, leash);
    propRef = {
      type: 'dog',
      group: dogGroup,
      body: dogBodyGroup,
      head: headM,
      tail: tailPivot,
      legs: dogLegs,
    };
  }

  return {
    root,
    rig,
    hips,
    torso,
    headGroup,
    legL,
    legR,
    armL,
    armR,
    baseHipY,
    propRef,
  };
}

// -----------------------------------------------------------------------------
// 4. WORLD & VENUE ANCHOR COORDINATE HELPERS (WITH DEFENSIVE FALLBACKS)
// -----------------------------------------------------------------------------

function createWorldHelpers(THREE, world, venues) {
  const UP = new THREE.Vector3(0, 1, 0);
  const roadWidth = Number.isFinite(world?.roadWidth) ? world.roadWidth : 14.0;
  const halfRoad = roadWidth * 0.5;
  const totalMiles = Number.isFinite(world?.totalMiles) ? world.totalMiles : 406.2;
  const totalLen = world?.spline && typeof world.spline.getLength === 'function'
    ? world.spline.getLength()
    : 4840;

  function safePointAtMile(mile) {
    if (world && typeof world.getPointAtMile === 'function') {
      const f = world.getPointAtMile(mile);
      if (f && f.pos && f.tangent && f.right) return f;
    }
    const x = (mile / totalMiles) * totalLen;
    return {
      pos: new THREE.Vector3(x, 7.0, 0),
      tangent: new THREE.Vector3(1, 0, 0),
      right: new THREE.Vector3(0, 0, 1),
      t: clamp(mile / totalMiles, 0, 1),
    };
  }

  const startFrame = safePointAtMile(0);
  const startFlatTan = new THREE.Vector3(startFrame.tangent.x, 0, startFrame.tangent.z);
  if (startFlatTan.lengthSq() < 1e-6) startFlatTan.set(1, 0, 0);
  startFlatTan.normalize();
  const startFlatRight = new THREE.Vector3().crossVectors(startFlatTan, UP).normalize();

  function safeGroundY(x, z, fallbackY = 7.0) {
    if (world && typeof world.getGroundY === 'function') {
      const gy = world.getGroundY(x, z);
      if (Number.isFinite(gy)) return gy;
    }
    return fallbackY;
  }

  function getStudioCityPoint(distMeters, lateralOffset, surface = 'sidewalk') {
    let f;
    if (distMeters < 0) {
      f = {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, distMeters),
        tangent: startFlatTan,
        right: startFlatRight,
      };
    } else {
      const mile = clamp((distMeters / totalLen) * totalMiles, 0, totalMiles);
      f = safePointAtMile(mile);
    }
    const wx = f.pos.x + f.right.x * lateralOffset;
    const wz = f.pos.z + f.right.z * lateralOffset;
    const gy = safeGroundY(wx, wz, f.pos.y);

    // Sidewalk concrete slab top sits at frame.pos.y + 0.11 along Ventura Blvd
    let wy = gy;
    if (surface === 'sidewalk') {
      wy = Math.max(gy, f.pos.y + 0.11);
    } else if (surface === 'road') {
      wy = f.pos.y + 0.01;
    }
    const roadYaw = Math.atan2(f.tangent.x, f.tangent.z);
    return { x: wx, y: wy, z: wz, roadYaw };
  }

  function resolveStationPad(id, fallbackMile) {
    const pads = Array.isArray(world?.stationPads) ? world.stationPads : [];
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p) continue;
      const pid = String(p.id || '').toLowerCase();
      if (pid === id || pid.includes(id)) {
        return {
          id: p.id,
          x: Number.isFinite(p.x) ? p.x : 0,
          y: Number.isFinite(p.y) ? p.y : 7.0,
          z: Number.isFinite(p.z) ? p.z : 0,
          heading: Number.isFinite(p.heading) ? p.heading : Math.PI * 0.5,
        };
      }
    }
    // Defensive synthesis if stationPads absent
    const f = safePointAtMile(fallbackMile);
    const lat = halfRoad + 8 + 32; // +47m right side
    return {
      id,
      x: f.pos.x + f.right.x * lat,
      y: f.pos.y + 0.02,
      z: f.pos.z + f.right.z * lat,
      heading: Math.atan2(f.tangent.x, f.tangent.z),
    };
  }

  function padToWorld(pad, lx, ly, lz) {
    const c = Math.cos(pad.heading);
    const s = Math.sin(pad.heading);
    return {
      x: pad.x + lx * c + lz * s,
      y: pad.y + ly,
      z: pad.z - lx * s + lz * c,
    };
  }

  // Phoenix hub origin & defensive venue/anchor lookups
  const hubRaw = world?.phoenixHubOrigin;
  const hub = {
    x: Number.isFinite(hubRaw?.x) ? hubRaw.x : DEFAULT_HUB.x,
    y: Number.isFinite(hubRaw?.y) ? hubRaw.y : DEFAULT_HUB.y,
    z: Number.isFinite(hubRaw?.z) ? hubRaw.z : DEFAULT_HUB.z,
  };

  function hubToWorld(hx, hy, hz) {
    return { x: hub.x + hx, y: hub.y + hy, z: hub.z + hz };
  }

  // Index venues.venues defensively in case venueInteriorAnchors is partial
  const venueEntryMap = {};
  if (Array.isArray(venues?.venues)) {
    for (let i = 0; i < venues.venues.length; i++) {
      const v = venues.venues[i];
      if (v && v.id) venueEntryMap[v.id] = v;
    }
  }

  const rawAnchors = venues?.venueInteriorAnchors || {};

  function resolveInteriorAnchor(key, fallback) {
    const raw = rawAnchors[key];
    if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.z)) {
      return {
        x: raw.x,
        y: Number.isFinite(raw.y) ? raw.y : fallback.y,
        z: raw.z,
        rotY: Number.isFinite(raw.rotY) ? raw.rotY : fallback.rotY,
        width: Number.isFinite(raw.width) ? raw.width : fallback.width,
        depth: Number.isFinite(raw.depth) ? raw.depth : fallback.depth,
      };
    }
    // Secondary fallback from venues.venues walkSpawn if available
    const vEntry = venueEntryMap[key];
    if (vEntry?.walkSpawn && Number.isFinite(vEntry.walkSpawn.x) && Number.isFinite(vEntry.walkSpawn.z)) {
      return {
        ...fallback,
        y: Number.isFinite(vEntry.walkSpawn.y) ? vEntry.walkSpawn.y + 0.24 : fallback.y,
      };
    }
    return { ...fallback };
  }

  const anchors = {
    pcc: resolveInteriorAnchor('pcc', {
      x: hub.x + 26.0, y: hub.y + 0.24, z: hub.z - 19.0, rotY: 0, width: 19.2, depth: 12.4,
    }),
    garage: resolveInteriorAnchor('garage', {
      x: hub.x - 23.0, y: hub.y + 0.02, z: hub.z - 38.0, rotY: Math.PI, width: 15.6, depth: 14.4,
    }),
    sonesta: resolveInteriorAnchor('sonesta', {
      x: hub.x + 58.0, y: hub.y + 0.24, z: hub.z - 142.6, rotY: 0, width: 13.6, depth: 9.6,
    }),
    hie: resolveInteriorAnchor('hie', {
      x: hub.x + 145.2, y: hub.y + 0.24, z: hub.z + 8.0, rotY: -Math.PI * 0.5, width: 17.6, depth: 9.6,
    }),
    cornish: resolveInteriorAnchor('cornish', {
      x: hub.x - 20.8, y: hub.y + 0.24, z: hub.z + 19.1, rotY: Math.PI, width: 8.4, depth: 8.0,
    }),
    valleybar: resolveInteriorAnchor('valleybar', {
      x: hub.x - 11.4, y: hub.y + 0.24, z: hub.z + 19.1, rotY: Math.PI, width: 8.4, depth: 8.0,
    }),
    rally: resolveInteriorAnchor('rally', {
      x: hub.x + 110.0, y: hub.y + 0.24, z: hub.z + 122.2, rotY: Math.PI, width: 22.0, depth: 13.6,
    }),
  };

  function anchorToWorld(anchor, lx, ly, lz) {
    const c = Math.cos(anchor.rotY);
    const s = Math.sin(anchor.rotY);
    return {
      x: anchor.x + lx * c + lz * s,
      y: anchor.y + ly,
      z: anchor.z - lx * s + lz * c,
    };
  }

  function venueLocalToWorld(pos, rotY, lx, ly, lz) {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    return {
      x: hub.x + pos[0] + lx * c + lz * s,
      y: hub.y + pos[1] + ly,
      z: hub.z + pos[2] - lx * s + lz * c,
    };
  }

  return {
    halfRoad,
    getStudioCityPoint,
    resolveStationPad,
    padToWorld,
    hub,
    hubToWorld,
    anchors,
    anchorToWorld,
    venueLocalToWorld,
  };
}

// -----------------------------------------------------------------------------
// 5. ZONE POPULATION PLANS (~94 PEDESTRIANS ACROSS ALL 6 ACTIVE ZONES)
// -----------------------------------------------------------------------------

function buildPedestrianSpecs(rng, assets, helpers) {
  const specs = [];
  const zoneCounts = {};
  const T = assets.outfitTops;
  const P = assets.pantsMats;
  const H = assets.hatMats;

  let nextId = 1;

  function addPed(cfg) {
    const id = nextId++;
    const zKey = cfg.zone;
    zoneCounts[zKey] = (zoneCounts[zKey] || 0) + 1;
    specs.push({
      id,
      zone: zKey,
      mode: cfg.mode || 'walk', // 'walk' | 'jog' | 'idle_staff' | 'idle_chat' | 'seated'
      loopType: cfg.loopType || 'pingpong', // 'pingpong' | 'cycle'
      waypoints: cfg.waypoints || [],
      pos: cfg.pos || (cfg.waypoints && cfg.waypoints[0]) || { x: 0, y: 0, z: 0 },
      yaw: Number.isFinite(cfg.yaw) ? cfg.yaw : 0,
      speed: Number.isFinite(cfg.speed) ? cfg.speed : (cfg.mode === 'jog' ? 3.0 : 1.32),
      startProgress: Number.isFinite(cfg.startProgress) ? cfg.startProgress : rng(),
      phase: rng() * Math.PI * 2,
      skinIdx: Number.isFinite(cfg.skinIdx) ? cfg.skinIdx : Math.floor(rng() * assets.skinMats.length),
      hairIdx: Number.isFinite(cfg.hairIdx) ? cfg.hairIdx : Math.floor(rng() * assets.hairMats.length),
      hairStyle: cfg.hairStyle || pick(rng, ['short', 'long', 'bun', 'cap']),
      hatMat: cfg.hatMat || null,
      topMat: cfg.topMat || T.sageLinen,
      pantsMat: cfg.pantsMat || P.darkDenim,
      shortSleeve: cfg.shortSleeve !== undefined ? cfg.shortSleeve : rng() < 0.48,
      shorts: cfg.shorts !== undefined ? cfg.shorts : false,
      shoeIdx: Number.isFinite(cfg.shoeIdx) ? cfg.shoeIdx : Math.floor(rng() * assets.shoeMats.length),
      scaleH: cfg.scaleH || (0.94 + rng() * 0.13),
      scaleW: cfg.scaleW || (0.94 + rng() * 0.12),
      prop: cfg.prop || null,
      dogIdx: cfg.dogIdx || 0,
      seatStyle: cfg.seatStyle || 'chair', // 'lounger' | 'chair'
      avoidable: cfg.avoidable !== undefined ? cfg.avoidable : (cfg.mode === 'walk' || cfg.mode === 'jog' || cfg.mode === 'idle_chat'),
    });
  }

  // ===========================================================================
  // ZONE 1: STUDIO CITY (Mi 0-5, Ventura Blvd sidewalks, cafes & crosswalks) -> 24 locals
  // ===========================================================================
  const scCasualTops = [T.sageLinen, T.terracotta, T.creamKnit, T.denimBlue, T.mustardTee, T.oliveJacket, T.crispWhite, T.skyPolo];
  const scJogTops = [T.coralTank, T.tealSport, T.crispWhite, T.amfestRed];
  const scPants = [P.darkDenim, P.lightDenim, P.khaki, P.charcoalSlacks, P.oliveShorts];

  // Sidewalk centerline lateral offsets match world-terrain.js: ±(halfRoad + 6.95) = ±13.95
  const swLeft = -(helpers.halfRoad + 6.95);
  const swRight = +(helpers.halfRoad + 6.95);

  // 1A. 4 Dog Walkers with animated mini dogs on leashes!
  const dogRoutes = [
    { d0: -80, d1: -14, lat: swLeft - 0.35, dogIdx: 0 },
    { d0: -60, d1: 12, lat: swRight + 0.35, dogIdx: 1 },
    { d0: -12, d1: 38, lat: swLeft + 0.30, dogIdx: 2 },
    { d0: 8, d1: 49, lat: swLeft - 0.35, dogIdx: 3 },
  ];
  dogRoutes.forEach((dr, i) => {
    const wpA = helpers.getStudioCityPoint(dr.d0, dr.lat, 'sidewalk');
    const wpB = helpers.getStudioCityPoint(dr.d1, dr.lat, 'sidewalk');
    addPed({
      zone: 'studio_city',
      mode: 'walk',
      waypoints: [wpA, wpB],
      speed: 1.22 + i * 0.06,
      startProgress: 0.18 + i * 0.21,
      prop: 'dog',
      dogIdx: dr.dogIdx,
      topMat: scCasualTops[i % scCasualTops.length],
      pantsMat: scPants[i % scPants.length],
      hairStyle: i % 2 === 0 ? 'cap' : 'bun',
      hatMat: i % 2 === 0 ? H.navy : null,
      shortSleeve: true,
    });
  });

  // 1B. 4 Athletic Joggers along Ventura Blvd sidewalks
  const jogRoutes = [
    { d0: -95, d1: 34, lat: swLeft + 0.55 },
    { d0: -78, d1: 16, lat: swRight - 0.55 },
    { d0: -28, d1: 48, lat: swLeft + 0.45 },
    { d0: -52, d1: 15, lat: swRight + 0.45 },
  ];
  jogRoutes.forEach((jr, i) => {
    addPed({
      zone: 'studio_city',
      mode: 'jog',
      waypoints: [
        helpers.getStudioCityPoint(jr.d0, jr.lat, 'sidewalk'),
        helpers.getStudioCityPoint(jr.d1, jr.lat, 'sidewalk'),
      ],
      speed: 2.85 + (i % 3) * 0.18,
      startProgress: 0.15 + i * 0.22,
      topMat: scJogTops[i % scJogTops.length],
      pantsMat: P.blackPants,
      shortSleeve: true,
      shorts: true,
      hairStyle: i % 2 === 0 ? 'cap' : 'bun',
      hatMat: i % 2 === 0 ? H.charcoal : null,
      shoeIdx: 0,
    });
  });

  // 1C. 6 Locals carrying coffee cups (3 strolling + 3 chatting outside Ventura cafes)
  const coffeeStrolls = [
    { d0: -88, d1: -20, lat: swRight - 0.3 },
    { d0: -54, d1: 18, lat: swLeft - 0.4 },
    { d0: -18, d1: 16, lat: swRight + 0.2 },
  ];
  coffeeStrolls.forEach((cs, i) => {
    addPed({
      zone: 'studio_city',
      mode: 'walk',
      waypoints: [
        helpers.getStudioCityPoint(cs.d0, cs.lat, 'sidewalk'),
        helpers.getStudioCityPoint(cs.d1, cs.lat, 'sidewalk'),
      ],
      speed: 1.18 + i * 0.08,
      startProgress: 0.25 + i * 0.25,
      prop: 'coffee',
      topMat: scCasualTops[(i + 3) % scCasualTops.length],
      pantsMat: scPants[(i + 1) % scPants.length],
      hairStyle: i === 1 ? 'long' : 'short',
    });
  });

  // 3 Cafe patio/storefront coffee chatters (Ventura Coffee Roasters d=-86 R, Bakery d=-56 L, Tujunga Espresso d=+16 R)
  const cafeChatSpots = [
    { d: -85.5, lat: swRight + 0.9, yawOff: Math.PI * 0.72, prop: 'coffee' },
    { d: -55.5, lat: swLeft - 0.9, yawOff: -Math.PI * 0.25, prop: 'coffee' },
    { d: 15.2, lat: swRight + 0.85, yawOff: Math.PI * 0.65, prop: 'coffee' },
  ];
  cafeChatSpots.forEach((cc, i) => {
    const pt = helpers.getStudioCityPoint(cc.d, cc.lat, 'sidewalk');
    addPed({
      zone: 'studio_city',
      mode: 'idle_chat',
      pos: pt,
      yaw: pt.roadYaw + cc.yawOff,
      prop: cc.prop,
      topMat: scCasualTops[(i + 5) % scCasualTops.length],
      pantsMat: scPants[(i + 2) % scPants.length],
      hairStyle: i === 0 ? 'sunhat' : 'long',
      hatMat: i === 0 ? H.straw : null,
    });
  });

  // 1D. 2 Crosswalk walkers crossing Ventura Blvd (yield smoothly for oncoming F-150!)
  const crosswalkDs = [-36, 11];
  crosswalkDs.forEach((cd, i) => {
    const pLeft = helpers.getStudioCityPoint(cd, swLeft + 1.0, 'sidewalk');
    const pEdgeL = helpers.getStudioCityPoint(cd, -(helpers.halfRoad - 0.4), 'road');
    const pEdgeR = helpers.getStudioCityPoint(cd, +(helpers.halfRoad - 0.4), 'road');
    const pRight = helpers.getStudioCityPoint(cd, swRight - 1.0, 'sidewalk');
    addPed({
      zone: 'studio_city',
      mode: 'walk',
      waypoints: [pLeft, pEdgeL, pEdgeR, pRight],
      speed: 1.38,
      startProgress: i === 0 ? 0.22 : 0.78,
      prop: i === 1 ? 'coffee' : null,
      topMat: i === 0 ? T.denimBlue : T.terracotta,
      pantsMat: i === 0 ? P.khaki : P.darkDenim,
      hairStyle: i === 0 ? 'short' : 'bun',
    });
  });

  // 1E. 8 Studio City locals strolling & chatting by Ventura storefronts (Market, Studio Plaza, Colfax, Radford, Studios)
  const scChatPairs = [
    { d: -84.0, lat: swRight + 0.9, yawOff: -Math.PI * 0.28 }, // chatting w/ Ventura Coffee Roasters coffee drinker
    { d: -54.1, lat: swLeft - 0.9, yawOff: Math.PI * 0.75 },   // chatting w/ Bakery cafe drinker
    { d: -23.8, lat: swLeft - 0.8, yawOff: Math.PI * 0.15 },   // Ventura Blvd Market
    { d: -22.2, lat: swLeft - 0.8, yawOff: -Math.PI * 0.85 },  // Ventura Blvd Market partner
    { d: 13.8, lat: swRight + 0.85, yawOff: -Math.PI * 0.35 }, // chatting w/ Tujunga Espresso drinker
  ];
  scChatPairs.forEach((cp, i) => {
    const pt = helpers.getStudioCityPoint(cp.d, cp.lat, 'sidewalk');
    addPed({
      zone: 'studio_city',
      mode: 'idle_chat',
      pos: pt,
      yaw: pt.roadYaw + cp.yawOff,
      topMat: scCasualTops[(i + 1) % scCasualTops.length],
      pantsMat: scPants[(i + 3) % scPants.length],
      hairStyle: pick(rng, ['short', 'long', 'bun', 'cap']),
    });
  });

  const scExtraStrolls = [
    { d0: -96, d1: -42, lat: swLeft + 0.25 },
    { d0: -40, d1: 16, lat: swRight - 0.25 },
    { d0: 6, d1: 52, lat: swLeft + 0.25 },
  ];
  scExtraStrolls.forEach((es, i) => {
    addPed({
      zone: 'studio_city',
      mode: 'walk',
      waypoints: [
        helpers.getStudioCityPoint(es.d0, es.lat, 'sidewalk'),
        helpers.getStudioCityPoint(es.d1, es.lat, 'sidewalk'),
      ],
      speed: 1.24 + i * 0.08,
      startProgress: 0.3 + i * 0.2,
      topMat: scCasualTops[(i + 4) % scCasualTops.length],
      pantsMat: scPants[i % scPants.length],
      hairStyle: i === 2 ? 'sunhat' : 'short',
      hatMat: i === 2 ? H.cream : null,
      shortSleeve: i !== 1,
    });
  });

  // ===========================================================================
  // ZONE 2: COSTCO #677 BURBANK (Mi ~7.5) & COSTCO #441 PALM DESERT (Mi ~128.8) -> 12 shoppers
  // ===========================================================================
  const costcoPads = [
    { key: 'costco_burbank', id: 'burbank', mile: 7.5 },
    { key: 'costco_palmdesert', id: 'palmdesert', mile: 128.8 },
  ];

  costcoPads.forEach((cp, cIdx) => {
    const pad = helpers.resolveStationPad(cp.id, cp.mile);
    // In Costco pad local space:
    //   Warehouse front wall = -12.5, vestibule sidewalk = x in [-12.5, -6.3] (y = 0.07)
    //   Food court patio tables at (-9.7, z=4.2) & (-9.7, z=6.4); pillars at (-8.45, ±6.3)
    //   Cart corral at (-9.9, z=-11.2); open cart promenade at x in [-5.8, -2.5], z in [-14, +15]

    // 2 shoppers pushing RED COSTCO SHOPPING CARTS!
    const cartRoutes = [
      [helpers.padToWorld(pad, -5.2, 0.0, -8.2), helpers.padToWorld(pad, -5.2, 0.0, 12.6)],
      [helpers.padToWorld(pad, -3.0, 0.0, 11.4), helpers.padToWorld(pad, -3.0, 0.0, -7.2)],
    ];
    cartRoutes.forEach((wps, i) => {
      addPed({
        zone: cp.key,
        mode: 'walk',
        waypoints: wps,
        speed: 1.12 + i * 0.08,
        startProgress: 0.25 + i * 0.42,
        prop: 'cart',
        topMat: i === 0 ? T.skyPolo : (cIdx === 0 ? T.oliveJacket : T.sandLinen),
        pantsMat: i === 0 ? P.darkDenim : P.khaki,
        shorts: cIdx === 1 && i === 1,
        shortSleeve: true,
        hairStyle: i === 0 ? 'cap' : 'long',
        hatMat: i === 0 ? H.navy : null,
      });
    });

    // 3 shoppers eating & chatting at the $1.50 Food Court Patio tables (-9.7, 4.2) & (-9.7, 6.4)!
    const patioDiners = [
      { lx: -10.85, lz: 4.2, localYaw: Math.PI * 0.5, prop: 'soda' },
      { lx: -8.65, lz: 4.1, localYaw: -Math.PI * 0.5, prop: 'soda' },
      { lx: -10.80, lz: 6.4, localYaw: Math.PI * 0.5, prop: 'soda' },
    ];
    patioDiners.forEach((pd, i) => {
      addPed({
        zone: cp.key,
        mode: 'idle_chat',
        pos: helpers.padToWorld(pad, pd.lx, 0.07, pd.lz),
        yaw: pad.heading + pd.localYaw,
        prop: pd.prop,
        topMat: [T.crispWhite, T.terracotta, T.sageLinen][i],
        pantsMat: [P.khaki, P.lightDenim, P.oliveShorts][i],
        shorts: cIdx === 1 || i === 2,
        shortSleeve: true,
        hairStyle: i === 1 ? 'bun' : 'short',
      });
    });

    // 1 Costco vestibule / crosswalk attendant or shopper walking near entrance
    addPed({
      zone: cp.key,
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -7.4, 0.07, -4.5),
        helpers.padToWorld(pad, -7.4, 0.07, 1.8),
        helpers.padToWorld(pad, -1.8, 0.0, 0.4),
      ],
      loopType: 'pingpong',
      speed: 1.25,
      startProgress: 0.4,
      topMat: T.costcoVest,
      pantsMat: P.charcoalSlacks,
      shortSleeve: true,
      hairStyle: 'cap',
      hatMat: H.crimson,
    });
  });

  // ===========================================================================
  // ZONE 3: LOVE'S #286 QUARTZSITE (Mi ~257.2) & LOVE'S #207 COACHELLA (Mi ~142.9) -> 11 people
  // ===========================================================================
  // 3A. Love's #286 Quartzsite (W=16 -> halfW=8, D=20 -> halfD=10, storeX=-15, floorY=0.05)
  {
    const pad = helpers.resolveStationPad('quartzsite', 257.2);

    // Checkout cashier behind counter (store local checkX=+4.0 -> padX=-11.0, checkZ=-7.85 -> behind at -9.02)
    addPed({
      zone: 'loves_quartzsite',
      mode: 'idle_staff',
      pos: helpers.padToWorld(pad, -11.0, 0.05, -9.02),
      yaw: pad.heading + 0, // facing +Z into C-store
      topMat: T.lovesPolo,
      pantsMat: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatMat: H.crimson,
      avoidable: false,
    });

    // Subway staff behind Subway counter (padX=-17.80, fz=+7.85 -> behind at +9.02)
    addPed({
      zone: 'loves_quartzsite',
      mode: 'idle_staff',
      pos: helpers.padToWorld(pad, -17.80, 0.05, 9.02),
      yaw: pad.heading + Math.PI, // facing -Z into C-store
      topMat: T.subwayPolo,
      pantsMat: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatMat: H.subwayGreen,
      avoidable: false,
    });

    // Chester's Chicken staff behind Chester's counter (padX=-12.80, behind at +9.02)
    addPed({
      zone: 'loves_quartzsite',
      mode: 'idle_staff',
      pos: helpers.padToWorld(pad, -12.80, 0.05, 9.02),
      yaw: pad.heading + Math.PI,
      topMat: T.chestersPolo,
      pantsMat: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatMat: H.lovesYellow,
      avoidable: false,
    });

    // 2 Travelers walking between fuel pumps (padX=+6.4) & sliding glass doors (padX=-5.4)!
    addPed({
      zone: 'loves_quartzsite',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, 6.4, 0.0, -1.6),
        helpers.padToWorld(pad, -4.8, 0.07, -0.6),
        helpers.padToWorld(pad, -9.2, 0.05, -0.5),
      ],
      speed: 1.32,
      startProgress: 0.35,
      prop: 'coffee',
      topMat: T.denimBlue,
      pantsMat: P.darkDenim,
      hairStyle: 'cap',
      hatMat: H.charcoal,
    });
    addPed({
      zone: 'loves_quartzsite',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -5.0, 0.07, 1.0),
        helpers.padToWorld(pad, 6.2, 0.0, 2.2),
      ],
      speed: 1.38,
      startProgress: 0.65,
      topMat: T.terracotta,
      pantsMat: P.khaki,
      shortSleeve: true,
      hairStyle: 'long',
    });

    // 1 Traveler browsing inside C-store between coffee bar & Subway/Chester's (wide clear east aisle padX=-10.8)
    addPed({
      zone: 'loves_quartzsite',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -11.0, 0.05, -4.2),
        helpers.padToWorld(pad, -11.0, 0.05, 5.4),
        helpers.padToWorld(pad, -15.4, 0.05, 5.6),
      ],
      speed: 1.08,
      startProgress: 0.5,
      prop: 'coffee',
      topMat: T.oliveJacket,
      pantsMat: P.darkDenim,
      hairStyle: 'short',
    });

    // 3 Lively indoor C-store shoppers browsing snack aisle, cooler wall & coffee island (strictly clear of all colliders!)
    // (a) Snack Aisle 1 center browser (gondola 1 Z:[-1.31,-0.49], gondola 2 Z:[1.34,2.16] -> Z=+0.42 has 0.91m clearance each side!)
    addPed({
      zone: 'loves_quartzsite',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -12.1, 0.05, 0.42),
        helpers.padToWorld(pad, -16.7, 0.05, 0.42),
      ],
      loopType: 'pingpong',
      speed: 0.90,
      startProgress: 0.36,
      topMat: T.amfestRed,
      pantsMat: P.darkDenim,
      shortSleeve: true,
      hairStyle: 'short',
    });

    // (b) 12-door Cold Beverage Cooler Wall shopper (back wall X=-21.61, gondolas X=-16.55 -> X=-19.8 has 1.8m+ clearance!)
    addPed({
      zone: 'loves_quartzsite',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -19.8, 0.05, -2.0),
        helpers.padToWorld(pad, -19.8, 0.05, 2.6),
      ],
      loopType: 'pingpong',
      speed: 0.86,
      startProgress: 0.48,
      topMat: T.tealSport,
      pantsMat: P.khaki,
      shortSleeve: true,
      hairStyle: 'long',
    });

    // (c) Coffee & Roller-Grill Island shopper (coffee_island Z:[-5.64,-4.16], gondola 1 Z:[-1.31,-0.49] -> Z=-3.05 clear by 1.1m+!)
    addPed({
      zone: 'loves_quartzsite',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -14.2, 0.05, -3.05),
        helpers.padToWorld(pad, -17.4, 0.05, -3.05),
      ],
      loopType: 'pingpong',
      speed: 0.82,
      startProgress: 0.35,
      prop: 'coffee',
      topMat: T.mustardTee,
      pantsMat: P.charcoalSlacks,
      hairStyle: 'cap',
      hatMat: H.charcoal,
    });
  }

  // 3B. Love's #207 Coachella (W=15 -> halfW=7.5, D=18 -> halfD=9, storeX=-15, floorY=0.05)
  {
    const pad = helpers.resolveStationPad('coachella', 142.9);

    // Checkout cashier behind counter (padX=-11.5, behind at -8.02)
    addPed({
      zone: 'loves_coachella',
      mode: 'idle_staff',
      pos: helpers.padToWorld(pad, -11.5, 0.05, -8.02),
      yaw: pad.heading + 0,
      topMat: T.lovesPolo,
      pantsMat: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatMat: H.crimson,
      avoidable: false,
    });

    // Carl's Jr. food counter staff (padX=-15.4, behind at +8.02)
    addPed({
      zone: 'loves_coachella',
      mode: 'idle_staff',
      pos: helpers.padToWorld(pad, -15.4, 0.05, 8.02),
      yaw: pad.heading + Math.PI,
      topMat: T.carlsPolo,
      pantsMat: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatMat: H.crimson,
      avoidable: false,
    });

    // 2 Travelers walking between fuel pumps & sliding glass doors
    addPed({
      zone: 'loves_coachella',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, 6.6, 0.0, -1.8),
        helpers.padToWorld(pad, -5.2, 0.07, -0.4),
        helpers.padToWorld(pad, -9.6, 0.05, -0.4),
      ],
      speed: 1.30,
      startProgress: 0.25,
      prop: 'coffee',
      topMat: T.mustardTee,
      pantsMat: P.lightDenim,
      shortSleeve: true,
      hairStyle: 'short',
    });
    addPed({
      zone: 'loves_coachella',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -5.4, 0.07, 1.1),
        helpers.padToWorld(pad, 6.4, 0.0, 2.5),
      ],
      speed: 1.36,
      startProgress: 0.72,
      topMat: T.skyPolo,
      pantsMat: P.khaki,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'bun',
    });

    // 1 Traveler strolling exterior sidewalk near Coachella palms & sliding doors
    addPed({
      zone: 'loves_coachella',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -5.0, 0.07, -6.4),
        helpers.padToWorld(pad, -5.0, 0.07, 6.8),
      ],
      speed: 1.16,
      startProgress: 0.55,
      topMat: T.sandLinen,
      pantsMat: P.oliveShorts,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'sunhat',
      hatMat: H.straw,
    });
  }

  // ===========================================================================
  // ZONE 4: CENTRAL STATION PLAZA & PCC NORTH (100 N 3rd St) -> 25 people
  // ===========================================================================
  const amfestTops = [T.navyBlazer, T.crispWhite, T.amfestRed, T.skyPolo, T.creamKnit, T.slateJacket, T.sageLinen];
  const amfestPants = [P.navyChinos, P.khaki, P.darkDenim, P.charcoalSlacks];

  // 4A. 12 AmericaFest Attendees walking the glowing 6-minute Polk -> 3rd St route carrying CLEAR BAGS!
  // Strictly routes along glowing turquoise walkway & around PCC East Tower (never clipping walls!)
  const walkRouteEastbound = [
    helpers.hubToWorld(-12.5, 0.075, -45.8),
    helpers.hubToWorld(-7.5, 0.075, -46.0),
    helpers.hubToWorld(45.5, 0.075, -46.0),
    helpers.hubToWorld(45.5, 0.075, -16.2),
    helpers.hubToWorld(45.5, 0.075, -10.4),
    helpers.hubToWorld(32.0, 0.24, -10.4),
  ];
  const walkRouteWestbound = [
    helpers.hubToWorld(30.5, 0.24, -9.4),
    helpers.hubToWorld(44.8, 0.075, -9.4),
    helpers.hubToWorld(44.8, 0.075, -16.8),
    helpers.hubToWorld(44.8, 0.075, -44.8),
    helpers.hubToWorld(-8.5, 0.075, -44.8),
    helpers.hubToWorld(-13.5, 0.075, -44.8),
  ];

  for (let i = 0; i < 12; i++) {
    const eastbound = i % 2 === 0;
    addPed({
      zone: 'pcc_central_station',
      mode: 'walk',
      waypoints: eastbound ? walkRouteEastbound : walkRouteWestbound,
      loopType: 'pingpong',
      speed: 1.24 + (i % 4) * 0.09,
      startProgress: (i / 12) + 0.04,
      prop: 'clearbag',
      topMat: amfestTops[i % amfestTops.length],
      pantsMat: amfestPants[i % amfestPants.length],
      shortSleeve: i % 3 === 0,
      hairStyle: ['short', 'long', 'bun', 'cap'][i % 4],
      hatMat: i % 4 === 3 ? (i % 8 === 3 ? H.navy : H.crimson) : null,
    });
  }

  // 4B. 4 Attendees chatting & strolling on PCC North front sunlit plaza (y = hub.y + 0.24)
  const pccPlazaPeds = [
    { mode: 'idle_chat', pt: helpers.hubToWorld(20.5, 0.24, -9.2), yaw: 1.15, prop: 'clearbag' },
    { mode: 'idle_chat', pt: helpers.hubToWorld(22.1, 0.24, -8.8), yaw: -1.95, prop: 'clearbag' },
    { mode: 'walk', wps: [helpers.hubToWorld(15.5, 0.24, -10.6), helpers.hubToWorld(35.5, 0.24, -10.6)], prop: 'clearbag' },
    { mode: 'walk', wps: [helpers.hubToWorld(34.5, 0.24, -8.8), helpers.hubToWorld(16.5, 0.24, -8.8)], prop: 'clearbag' },
  ];
  pccPlazaPeds.forEach((pp, i) => {
    addPed({
      zone: 'pcc_central_station',
      mode: pp.mode,
      pos: pp.pt,
      waypoints: pp.wps,
      yaw: pp.yaw || 0,
      speed: 1.22,
      startProgress: 0.2 + i * 0.2,
      prop: pp.prop,
      topMat: amfestTops[(i + 2) % amfestTops.length],
      pantsMat: amfestPants[(i + 1) % amfestPants.length],
      hairStyle: i % 2 === 0 ? 'long' : 'short',
    });
  });

  // 4C. 2 Attendees / Commuters at Central Station Civic Plaza & Valley Metro Shelter
  addPed({
    zone: 'pcc_central_station',
    mode: 'walk',
    waypoints: [
      helpers.hubToWorld(-32.0, 0.24, -14.2),
      helpers.hubToWorld(-11.0, 0.24, -14.2),
    ],
    speed: 1.28,
    startProgress: 0.38,
    prop: 'clearbag',
    topMat: T.navyBlazer,
    pantsMat: P.khaki,
    hairStyle: 'short',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_chat',
    pos: helpers.hubToWorld(-7.4, 0.04, -27.6), // right beside Valley Metro Light Rail shelter!
    yaw: Math.PI * 0.5,
    prop: 'clearbag',
    topMat: T.amfestRed,
    pantsMat: P.darkDenim,
    hairStyle: 'bun',
  });

  // 4D. 3 PCC North Lobby Check-In & Security Staff (inside PCC Glass Atrium!)
  const pccA = helpers.anchors.pcc;
  // 2 Check-in staff cleanly behind AmericaFest Registration counter (regX = +7.17 -> behind at +8.35, facing -X)
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_staff',
    pos: helpers.anchorToWorld(pccA, 8.35, 0.04, -1.65),
    yaw: pccA.rotY - Math.PI * 0.5,
    topMat: T.staffRoyal,
    pantsMat: P.charcoalSlacks,
    shortSleeve: true,
    hairStyle: 'short',
    avoidable: false,
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_staff',
    pos: helpers.anchorToWorld(pccA, 8.35, 0.04, 0.45),
    yaw: pccA.rotY - Math.PI * 0.5,
    topMat: T.staffRoyal,
    pantsMat: P.charcoalSlacks,
    shortSleeve: true,
    hairStyle: 'bun',
    avoidable: false,
  });
  // 1 Clear-Bag Security & Atrium Greeter standing between the magnetometer portals (lx=0, lz=+2.35, facing +Z)
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_staff',
    pos: helpers.anchorToWorld(pccA, 0.0, 0.04, 2.35),
    yaw: pccA.rotY + 0,
    topMat: T.conciergeCharcoal,
    pantsMat: P.blackPants,
    shortSleeve: false,
    hairStyle: 'short',
    avoidable: false,
  });

  // 4E. 4 AmericaFest Attendees inside PCC North Glass Atrium (checking in & strolling concourse)
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_chat',
    pos: helpers.anchorToWorld(pccA, 5.2, 0.04, -1.5),
    yaw: pccA.rotY + Math.PI * 0.5,
    prop: 'clearbag',
    topMat: T.crispWhite,
    pantsMat: P.navyChinos,
    hairStyle: 'long',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_chat',
    pos: helpers.anchorToWorld(pccA, 5.1, 0.04, 0.55),
    yaw: pccA.rotY + Math.PI * 0.5,
    prop: 'clearbag',
    topMat: T.amfestRed,
    pantsMat: P.khaki,
    hairStyle: 'short',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'walk',
    waypoints: [
      helpers.anchorToWorld(pccA, -2.25, 0.04, 4.4),
      helpers.anchorToWorld(pccA, -2.25, 0.04, -2.8),
      helpers.anchorToWorld(pccA, 2.25, 0.04, -2.8),
      helpers.anchorToWorld(pccA, 2.25, 0.04, 4.4),
    ],
    loopType: 'cycle',
    speed: 1.12,
    startProgress: 0.15,
    prop: 'clearbag',
    topMat: T.navyBlazer,
    pantsMat: P.darkDenim,
    hairStyle: 'short',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'walk',
    waypoints: [
      helpers.anchorToWorld(pccA, 2.25, 0.04, -2.6),
      helpers.anchorToWorld(pccA, -2.25, 0.04, -2.6),
      helpers.anchorToWorld(pccA, -2.25, 0.04, 4.2),
      helpers.anchorToWorld(pccA, 2.25, 0.04, 4.2),
    ],
    loopType: 'cycle',
    speed: 1.18,
    startProgress: 0.62,
    prop: 'clearbag',
    topMat: T.skyPolo,
    pantsMat: P.charcoalSlacks,
    hairStyle: 'long',
  });

  // ===========================================================================
  // ZONE 5: SONESTA CAMELBACK & HOLIDAY INN EXPRESS AIRPORT NORTH -> 11 people
  // ===========================================================================
  // 5A. Sonesta Select Camelback (6 people)
  {
    const sA = helpers.anchors.sonesta;
    // Derive Sonesta venue origin cleanly from anchor (anchor local is [8.0, 0.24, -8.6] with rotY=0)
    const sOriginX = sA.x - 8.0;
    const sOriginY = sA.y - 0.24;
    const sOriginZ = sA.z + 8.6;
    const sonestaPt = (lx, ly, lz) => ({ x: sOriginX + lx, y: sOriginY + ly, z: sOriginZ + lz });

    // Front-Desk Concierge behind walnut reception counter (anchor local deskX=+1.65, deskZ=-2.87 -> behind at -3.92)
    addPed({
      zone: 'hotels',
      mode: 'idle_staff',
      pos: helpers.anchorToWorld(sA, 1.65, 0.04, -3.92),
      yaw: sA.rotY + 0,
      topMat: T.conciergeCharcoal,
      pantsMat: P.blackPants,
      shortSleeve: false,
      hairStyle: 'short',
      avoidable: false,
    });

    // Lobby guest walking near The Commons bar & lobby
    addPed({
      zone: 'hotels',
      mode: 'walk',
      waypoints: [
        helpers.anchorToWorld(sA, 2.1, 0.04, 2.4),
        helpers.anchorToWorld(sA, 2.1, 0.04, -0.8),
        helpers.anchorToWorld(sA, -3.8, 0.04, -0.2),
      ],
      speed: 1.05,
      startProgress: 0.4,
      prop: 'coffee',
      topMat: T.sandLinen,
      pantsMat: P.khaki,
      shortSleeve: true,
      hairStyle: 'long',
    });

    // 2 Lounging guests relaxing on resort poolside loungers by the turquoise pool deck!
    // Loungers sit at (-10.4 + 0.82 = -9.58, -8.2) & (-5.2 + 0.82 = -4.38, +3.8), top y = 0.72!
    addPed({
      zone: 'hotels',
      mode: 'seated',
      seatStyle: 'lounger',
      pos: sonestaPt(-9.58, 0.72, -8.2),
      yaw: 0, // legs stretched along +Z on lounger
      topMat: T.resortTurquoise,
      pantsMat: P.swimCoral,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'sunhat',
      hatMat: H.straw,
      avoidable: false,
    });
    addPed({
      zone: 'hotels',
      mode: 'seated',
      seatStyle: 'lounger',
      pos: sonestaPt(-4.38, 0.72, 3.8),
      yaw: Math.PI, // facing turquoise pool & hot tub
      topMat: T.resortCoral,
      pantsMat: P.swimTurquoise,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'sunhat',
      hatMat: H.cream,
      avoidable: false,
    });

    // 2 Poolside guests strolling sunlit travertine pool deck (y = 0.36) & chatting by fire pit!
    addPed({
      zone: 'hotels',
      mode: 'walk',
      waypoints: [
        sonestaPt(-1.4, 0.36, -10.8),
        sonestaPt(-1.4, 0.36, -3.6),
        sonestaPt(0.4, 0.36, -3.6),
        sonestaPt(0.4, 0.36, -10.8),
      ],
      loopType: 'cycle',
      speed: 1.04,
      startProgress: 0.25,
      topMat: T.crispWhite,
      pantsMat: P.oliveShorts,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'cap',
      hatMat: H.navy,
    });
    addPed({
      zone: 'hotels',
      mode: 'idle_chat',
      pos: sonestaPt(-4.7, 0.36, 0.4), // beside glowing courtyard fire pit!
      yaw: -Math.PI * 0.5,
      prop: 'coffee',
      topMat: T.sageLinen,
      pantsMat: P.khaki,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'bun',
    });
  }

  // 5B. Holiday Inn Express Airport North (5 people)
  {
    const hA = helpers.anchors.hie;

    // Front-Desk Concierge behind curved cobalt-blue IHG desk (anchor local deskX=-6.37 -> behind at -7.75, facing +X)
    addPed({
      zone: 'hotels',
      mode: 'idle_staff',
      pos: helpers.anchorToWorld(hA, -7.75, 0.04, -0.4),
      yaw: hA.rotY + Math.PI * 0.5,
      topMat: T.staffRoyal,
      pantsMat: P.charcoalSlacks,
      shortSleeve: false,
      hairStyle: 'bun',
      avoidable: false,
    });

    // 2 Guests at the Express Start Hot Breakfast Bar (bfastX=+1.65, bfastZ=-3.47 -> standing at z=-1.95 facing -Z)
    addPed({
      zone: 'hotels',
      mode: 'idle_chat',
      pos: helpers.anchorToWorld(hA, 1.45, 0.04, -1.95),
      yaw: hA.rotY + Math.PI,
      prop: 'coffee',
      topMat: T.creamKnit,
      pantsMat: P.darkDenim,
      hairStyle: 'short',
    });
    addPed({
      zone: 'hotels',
      mode: 'walk',
      waypoints: [
        helpers.anchorToWorld(hA, 4.1, 0.04, -2.0),
        helpers.anchorToWorld(hA, 3.2, 0.04, 1.2),
        helpers.anchorToWorld(hA, -2.2, 0.04, 0.8),
      ],
      speed: 1.06,
      startProgress: 0.48,
      prop: 'coffee',
      topMat: T.skyPolo,
      pantsMat: P.khaki,
      shortSleeve: true,
      hairStyle: 'long',
    });

    // 1 Guest seated at Formula Blue breakfast dining booth (booth bench at lx=+6.47, lz=-1.32, seat top y=0.50)
    addPed({
      zone: 'hotels',
      mode: 'seated',
      seatStyle: 'chair',
      pos: helpers.anchorToWorld(hA, 6.47, 0.50, -1.32),
      yaw: hA.rotY + 0, // facing +Z toward dining table
      prop: 'coffee',
      topMat: T.terracotta,
      pantsMat: P.navyChinos,
      hairStyle: 'short',
      avoidable: false,
    });

    // 1 Guest strolling outside HIE near patio pool & porte-cochère (venue pos=[138, 0, 6], rotY=-PI/2)
    addPed({
      zone: 'hotels',
      mode: 'walk',
      waypoints: [
        helpers.venueLocalToWorld([138, 0, 6], -Math.PI * 0.5, 7.2, 0.02, 1.6),
        helpers.venueLocalToWorld([138, 0, 6], -Math.PI * 0.5, 7.2, 0.02, 6.4),
      ],
      speed: 1.15,
      startProgress: 0.3,
      topMat: T.resortTurquoise,
      pantsMat: P.khaki,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'cap',
      hatMat: H.cream,
    });
  }

  // ===========================================================================
  // ZONE 6: DOWNTOWN NIGHTLIFE (Cornish Pasty / Valley Bar) & FUENTES RALLY III -> 12 people
  // ===========================================================================
  // 6A. Downtown Nightlife — Cornish Pasty Co (7 W Monroe) & Valley Bar (130 N Central) -> 6 people
  {
    const nlPos = [-24, 0, 16.5];
    const nlRot = Math.PI;
    const nlPt = (lx, ly, lz) => helpers.venueLocalToWorld(nlPos, nlRot, lx, ly, lz);

    // 4 Evening crowd pedestrians strolling & chatting under the bistro lights on Monroe / Central promenade!
    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      waypoints: [nlPt(-15.2, 0.24, 3.6), nlPt(13.8, 0.24, 3.6)],
      speed: 1.18,
      startProgress: 0.18,
      topMat: T.burgundyCoat,
      pantsMat: P.blackPants,
      hairStyle: 'long',
    });
    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      waypoints: [nlPt(12.8, 0.24, 5.4), nlPt(-14.6, 0.24, 5.4)],
      speed: 1.24,
      startProgress: 0.62,
      topMat: T.camelCoat,
      pantsMat: P.darkDenim,
      hairStyle: 'short',
    });
    addPed({
      zone: 'nightlife_rally',
      mode: 'idle_chat',
      pos: nlPt(-11.8, 0.24, 4.4), // outside Valley Bar yellow neon alley!
      yaw: nlRot + 1.25,
      topMat: T.noirBlack,
      pantsMat: P.charcoalSlacks,
      hairStyle: 'bun',
    });
    addPed({
      zone: 'nightlife_rally',
      mode: 'idle_chat',
      pos: nlPt(-10.4, 0.24, 4.6),
      yaw: nlRot - 1.85,
      topMat: T.slateJacket,
      pantsMat: P.darkDenim,
      hairStyle: 'short',
    });

    // 1 Bartender behind Cornish Pasty Co pub bar (barZ=-2.37, behind bar at z=-3.08, facing +Z)
    const cpA = helpers.anchors.cornish;
    addPed({
      zone: 'nightlife_rally',
      mode: 'idle_staff',
      pos: helpers.anchorToWorld(cpA, 0.0, 0.04, -3.08),
      yaw: cpA.rotY + 0,
      topMat: T.noirBlack,
      pantsMat: P.blackPants,
      shortSleeve: true,
      hairStyle: 'short',
      avoidable: false,
    });

    // 1 Speakeasy patron inside Valley Bar enjoying the Rose Room & neon desert mural!
    const vbA = helpers.anchors.valleybar;
    addPed({
      zone: 'nightlife_rally',
      mode: 'idle_chat',
      pos: helpers.anchorToWorld(vbA, -0.35, 0.04, 0.65),
      yaw: vbA.rotY + Math.PI * 0.85,
      topMat: T.burgundyCoat,
      pantsMat: P.blackPants,
      hairStyle: 'long',
    });
  }

  // 6B. Fuentes Rally III (Obsidian Plaza & Crimson Red Carpet) -> 6 people
  {
    const rPos = [110, 0, 118];
    const rRot = Math.PI;
    const rPt = (lx, ly, lz) => helpers.venueLocalToWorld(rPos, rRot, lx, ly, lz);

    // 4 VIP/GA evening crowd lining BOTH sides of the Rally III red carpet outside velvet ropes (x=±4.0)
    const carpetCrowd = [
      { lx: -5.25, lz: 9.2, localYaw: Math.PI * 0.48, top: T.noirBlack },
      { lx: -5.25, lz: 13.6, localYaw: Math.PI * 0.54, top: T.burgundyCoat },
      { lx: 5.25, lz: 10.4, localYaw: -Math.PI * 0.52, top: T.slateJacket },
      { lx: 5.25, lz: 14.8, localYaw: -Math.PI * 0.46, top: T.noirBlack },
    ];
    carpetCrowd.forEach((cc, i) => {
      addPed({
        zone: 'nightlife_rally',
        mode: 'idle_chat',
        pos: rPt(cc.lx, 0.24, cc.lz),
        yaw: rRot + cc.localYaw,
        topMat: cc.top,
        pantsMat: P.blackPants,
        shortSleeve: false,
        hairStyle: i % 2 === 0 ? 'short' : 'long',
        shoeIdx: 1,
      });
    });

    // 2 Attendees walking down the crimson red carpet & through the twin 3.3m crimson III monolith aisles!
    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      waypoints: [
        rPt(-2.45, 0.30, 16.4),
        rPt(-2.45, 0.30, 6.6),
        rPt(-2.45, 0.24, 3.0),
      ],
      speed: 1.20,
      startProgress: 0.25,
      topMat: T.navyBlazer,
      pantsMat: P.blackPants,
      shortSleeve: false,
      hairStyle: 'short',
      shoeIdx: 1,
    });
    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      waypoints: [
        rPt(2.45, 0.24, 3.0),
        rPt(2.45, 0.30, 6.6),
        rPt(2.45, 0.30, 16.4),
      ],
      speed: 1.26,
      startProgress: 0.58,
      topMat: T.amfestRed,
      pantsMat: P.charcoalSlacks,
      shortSleeve: false,
      hairStyle: 'bun',
      shoeIdx: 1,
    });
  }

  return { specs, zoneCounts };
}

// -----------------------------------------------------------------------------
// 6. PATH SAMPLER & PROCEDURAL SKELETAL ANIMATOR
// -----------------------------------------------------------------------------

function buildPathData(waypoints, loopType) {
  if (!waypoints || waypoints.length < 2) {
    return null;
  }
  const pts = waypoints.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  const segLens = [];
  let totalLen = 0;

  const segCount = loopType === 'cycle' ? pts.length : pts.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    segLens.push(Math.max(l, 0.001));
    totalLen += Math.max(l, 0.001);
  }

  return { pts, segLens, totalLen: Math.max(totalLen, 0.001), loopType };
}

function samplePath(path, dist, dir) {
  let d = dist;
  let headingFlip = 1;

  if (path.loopType === 'cycle') {
    d = ((d % path.totalLen) + path.totalLen) % path.totalLen;
  } else {
    const span = path.totalLen * 2;
    let m = ((d % span) + span) % span;
    if (m > path.totalLen) {
      m = span - m;
      headingFlip = -1;
    }
    d = m;
  }

  let acc = 0;
  for (let i = 0; i < path.segLens.length; i++) {
    const segL = path.segLens[i];
    if (d <= acc + segL || i === path.segLens.length - 1) {
      const t = clamp((d - acc) / segL, 0, 1);
      const a = path.pts[i];
      const b = path.pts[(i + 1) % path.pts.length];
      const x = lerp(a.x, b.x, t);
      const y = lerp(a.y, b.y, t);
      const z = lerp(a.z, b.z, t);
      const dx = (b.x - a.x) * headingFlip * dir;
      const dz = (b.z - a.z) * headingFlip * dir;
      const yaw = Math.atan2(dx, dz);
      return { x, y, z, yaw };
    }
    acc += segL;
  }
  const p0 = path.pts[0];
  return { x: p0.x, y: p0.y, z: p0.z, yaw: 0 };
}

/**
 * Applies smooth procedural skeletal walk, jog, idle, or seated animation.
 * Right-hand rule (+Z forward, +Y up, +X character-left):
 *   - Negative rotation.x swings a hanging limb FORWARD (+Z)
 *   - Positive rotation.x swings a hanging limb BACKWARD (-Z) -> knees bend positive, elbows bend negative!
 */
function applyCharacterPose(agent, dt, elapsed) {
  const { rig, mode, prop, seatStyle } = agent;
  const phase = agent.stridePhase;
  const blend = agent.moveBlend; // 0 = standing idle, 1 = full stride

  if (mode === 'seated') {
    const breathe = Math.sin(elapsed * 2.1 + agent.idleSeed);
    const look = Math.sin(elapsed * 0.55 + agent.idleSeed * 1.7);

    if (seatStyle === 'lounger') {
      // Relaxed reclined sun-lounger pose on Sonesta pool deck
      rig.hips.position.y = 0.14;
      rig.hips.rotation.set(0, 0, 0);
      rig.torso.rotation.set(-0.62 + breathe * 0.015, 0, 0);
      rig.headGroup.rotation.set(0.32, look * 0.24, 0);

      rig.legL.thighPivot.rotation.x = -1.32;
      rig.legR.thighPivot.rotation.x = -1.26;
      rig.legL.calfPivot.rotation.x = 0.24;
      rig.legR.calfPivot.rotation.x = 0.34;

      rig.armL.armPivot.rotation.x = -0.18;
      rig.armL.forearmPivot.rotation.x = -0.35;
      rig.armR.armPivot.rotation.x = -0.22;
      rig.armR.forearmPivot.rotation.x = -0.45 + Math.sin(elapsed * 1.2 + agent.idleSeed) * 0.08;
    } else {
      // Upright seated pose in HIE breakfast booth
      rig.hips.position.y = 0.08;
      rig.hips.rotation.set(0, 0, 0);
      rig.torso.rotation.set(0.05 + breathe * 0.015, 0, 0);
      rig.headGroup.rotation.set(0.04, look * 0.22, 0);

      rig.legL.thighPivot.rotation.x = -1.48;
      rig.legR.thighPivot.rotation.x = -1.48;
      rig.legL.calfPivot.rotation.x = 1.42;
      rig.legR.calfPivot.rotation.x = 1.42;

      rig.armL.armPivot.rotation.x = -0.32;
      rig.armL.forearmPivot.rotation.x = -0.78;
      const sip = Math.max(0, Math.sin(elapsed * 0.85 + agent.idleSeed)) * 0.22;
      rig.armR.armPivot.rotation.x = -0.38 - sip * 0.5;
      rig.armR.forearmPivot.rotation.x = -1.05 - sip;
    }
    return;
  }

  const isJog = mode === 'jog';
  const breathe = Math.sin(elapsed * 2.3 + agent.idleSeed);
  const idleSway = Math.sin(elapsed * 1.15 + agent.idleSeed * 1.3);
  const gesture = Math.sin(elapsed * 2.2 + agent.idleSeed * 2.1);
  const headScan = Math.sin(elapsed * 0.72 + agent.idleSeed * 1.9);

  // Stride amplitudes scale smoothly with moveBlend so stopping/avoiding never freezes mid-step
  const thighAmp = (isJog ? 0.82 : 0.50) * blend;
  const kneeAmp = (isJog ? 1.15 : 0.62) * blend;
  const armAmp = (isJog ? 0.78 : 0.44) * blend;
  const bounceAmp = (isJog ? 0.052 : 0.026) * blend;

  const sL = Math.sin(phase);
  const sR = Math.sin(phase + Math.PI);

  // Legs: thigh swings forward (negative X) & backward (positive X); knee bends backward (positive X)
  rig.legL.thighPivot.rotation.x = -sL * thighAmp;
  rig.legR.thighPivot.rotation.x = -sR * thighAmp;
  rig.legL.calfPivot.rotation.x = Math.max(0, Math.sin(phase - 0.65)) * kneeAmp;
  rig.legR.calfPivot.rotation.x = Math.max(0, Math.sin(phase + Math.PI - 0.65)) * kneeAmp;

  // Hips vertical bounce + subtle side sway
  rig.hips.position.y = rig.baseHipY + Math.abs(Math.cos(phase)) * bounceAmp + breathe * 0.005 * (1 - blend);
  rig.hips.rotation.z = sL * 0.036 * blend + idleSway * 0.018 * (1 - blend);

  // Torso forward lean & counter-twist against hip rotation
  rig.torso.rotation.x = (isJog ? 0.14 : 0.03) * blend + breathe * 0.015 * (1 - blend);
  rig.torso.rotation.y = -sL * 0.075 * blend + idleSway * 0.05 * (1 - blend);

  // Head subtle stabilization + natural gaze scan
  rig.headGroup.rotation.y = headScan * (mode === 'idle_staff' ? 0.28 : 0.18) * (1 - blend * 0.65);
  rig.headGroup.rotation.x = Math.sin(elapsed * 1.5 + agent.idleSeed) * 0.05 * (1 - blend * 0.6);

  // Base opposite-arm swing
  let armLRx = sL * armAmp;
  let armRRx = sR * armAmp;
  let foreLRx = -(isJog ? 1.25 : 0.28) * blend - Math.max(0, -sL) * (isJog ? 0.35 : 0.24) * blend - 0.10 * (1 - blend);
  let foreRRx = -(isJog ? 1.25 : 0.28) * blend - Math.max(0, -sR) * (isJog ? 0.35 : 0.24) * blend - 0.10 * (1 - blend);

  // Lively idle gestures for cashiers, concierges & chatting crowds
  if (blend < 0.35) {
    const idleW = 1 - blend / 0.35;
    if (mode === 'idle_staff') {
      const waveCycle = Math.max(0, Math.sin(elapsed * 0.9 + agent.idleSeed));
      armRRx = lerp(armRRx, -0.34 - waveCycle * 0.26, idleW);
      foreRRx = lerp(foreRRx, -0.68 - Math.sin(elapsed * 3.2 + agent.idleSeed) * 0.16 * waveCycle, idleW);
      armLRx = lerp(armLRx, -0.18 + gesture * 0.06, idleW);
      foreLRx = lerp(foreLRx, -0.52, idleW);
    } else if (mode === 'idle_chat') {
      armLRx = lerp(armLRx, -0.20 + gesture * 0.14, idleW);
      foreLRx = lerp(foreLRx, -0.58 - Math.abs(gesture) * 0.22, idleW);
      armRRx = lerp(armRRx, -0.16 - gesture * 0.10, idleW);
      foreRRx = lerp(foreRRx, -0.48, idleW);
    }
  }

  // Prop-specific natural arm overrides
  if (prop === 'cart') {
    // Both hands pushing Costco red shopping cart handlebar cleanly!
    armLRx = -0.64 + Math.sin(phase) * 0.03 * blend;
    armRRx = -0.64 - Math.sin(phase) * 0.03 * blend;
    foreLRx = -0.42;
    foreRRx = -0.42;
  } else if (prop === 'coffee' || prop === 'soda') {
    const sip = Math.max(0, Math.sin(elapsed * 0.8 + agent.idleSeed)) * (1 - blend * 0.7) * 0.25;
    armRRx = -0.24 - sip * 0.6;
    foreRRx = -1.16 - sip;
  } else if (prop === 'clearbag') {
    // Carrying translucent clear stadium tote in right hand
    armRRx = -0.12 + sR * 0.14 * blend;
    foreRRx = -0.28;
    if (rig.propRef?.group) {
      rig.propRef.group.rotation.x = -sR * 0.16 * blend;
    }
  } else if (prop === 'dog') {
    // Holding dog leash in left hand
    armLRx = -0.30 + sL * 0.10 * blend;
    foreLRx = -0.44;
    if (rig.propRef?.type === 'dog') {
      const dog = rig.propRef;
      const dPhase = phase * 1.85;
      const dAmp = 0.56 * blend;
      dog.legs[0].rotation.x = -Math.sin(dPhase) * dAmp;
      dog.legs[1].rotation.x = -Math.sin(dPhase + Math.PI) * dAmp;
      dog.legs[2].rotation.x = -Math.sin(dPhase + Math.PI) * dAmp;
      dog.legs[3].rotation.x = -Math.sin(dPhase) * dAmp;
      dog.body.position.y = 0.28 + Math.abs(Math.sin(dPhase)) * 0.022 * blend;
      dog.head.rotation.x = Math.sin(dPhase * 0.5) * 0.08;
      dog.tail.rotation.z = Math.sin(elapsed * 9.2 + agent.idleSeed) * 0.46;
    }
  }

  rig.armL.armPivot.rotation.x = armLRx;
  rig.armR.armPivot.rotation.x = armRRx;
  rig.armL.forearmPivot.rotation.x = foreLRx;
  rig.armR.forearmPivot.rotation.x = foreRRx;
}

// -----------------------------------------------------------------------------
// 7. PUBLIC EXPORT: createPedestrianSystem(THREE, world, venues)
// -----------------------------------------------------------------------------

export function createPedestrianSystem(THREE, world = null, venues = null) {
  if (!THREE) {
    throw new Error('createPedestrianSystem requires THREE');
  }

  const group = new THREE.Group();
  group.name = 'LivingWorldPedestrians';

  const rng = createRng(20261217);
  const assets = createSharedAssets(THREE);
  const helpers = createWorldHelpers(THREE, world, venues);
  const { specs, zoneCounts } = buildPedestrianSpecs(rng, assets, helpers);

  const agents = [];

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const rig = buildArticulatedPedestrian(THREE, assets, spec);
    const path = (spec.mode === 'walk' || spec.mode === 'jog')
      ? buildPathData(spec.waypoints, spec.loopType)
      : null;

    let initX = spec.pos.x;
    let initY = spec.pos.y;
    let initZ = spec.pos.z;
    let initYaw = spec.yaw;
    let pathDist = 0;

    if (path) {
      pathDist = spec.startProgress * path.totalLen;
      const sample = samplePath(path, pathDist, 1);
      initX = sample.x;
      initY = sample.y;
      initZ = sample.z;
      initYaw = sample.yaw;
    }

    rig.root.position.set(initX, initY, initZ);
    rig.root.rotation.y = initYaw;
    group.add(rig.root);

    const agent = {
      id: spec.id,
      zone: spec.zone,
      mode: spec.mode,
      prop: spec.prop,
      seatStyle: spec.seatStyle,
      avoidable: spec.avoidable,
      rig,
      path,
      pathDist,
      speed: spec.speed,
      baseX: initX,
      baseY: initY,
      baseZ: initZ,
      baseYaw: initYaw,
      curX: initX,
      curY: initY,
      curZ: initZ,
      curYaw: initYaw,
      avoidX: 0,
      avoidZ: 0,
      stridePhase: spec.phase,
      idleSeed: spec.phase * 1.37 + i * 0.71,
      moveBlend: (spec.mode === 'walk' || spec.mode === 'jog') ? 1 : 0,
    };

    // Initialize in a natural articulated pose immediately (zero T-pose!)
    applyCharacterPose(agent, 0.016, 0);
    agents.push(agent);
  }

  let elapsed = 0;
  let disposed = false;

  function update(dt, playerPos = null, truckPos = null, cameraPos = null) {
    if (disposed) return;

    const safeDt = (Number.isFinite(dt) && dt > 0) ? Math.min(dt, 0.1) : 0;
    elapsed += safeDt;

    // Determine active culling reference: cameraPos -> truckPos -> playerPos
    let refPos = null;
    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z)) {
      refPos = cameraPos;
    } else if (truckPos && Number.isFinite(truckPos.x) && Number.isFinite(truckPos.z)) {
      refPos = truckPos;
    } else if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z)) {
      refPos = playerPos;
    }

    const hasPlayer = Boolean(playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z));
    const hasTruck = Boolean(truckPos && Number.isFinite(truckPos.x) && Number.isFinite(truckPos.z));

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];

      // 1. Distance culling (> 160m -> hidden & skip all animation math!)
      if (refPos) {
        const cdx = a.curX - refPos.x;
        const cdz = a.curZ - refPos.z;
        if (cdx * cdx + cdz * cdz > CULL_DISTANCE_SQ) {
          if (a.rig.root.visible) a.rig.root.visible = false;
          continue;
        }
      }
      if (!a.rig.root.visible) a.rig.root.visible = true;

      // 2. Player & Truck Avoidance (~4.5m sidestep/pause & face away!)
      let targetAvoidX = 0;
      let targetAvoidZ = 0;
      let speedScale = 1.0;
      let avoidActive = false;
      let awayYaw = a.curYaw;

      if (a.avoidable && (hasPlayer || hasTruck)) {
        let bestHazX = 0;
        let bestHazZ = 0;
        let bestRatio = 1.0;

        if (hasTruck) {
          const dx = a.curX - truckPos.x;
          const dz = a.curZ - truckPos.z;
          const d = Math.hypot(dx, dz);
          if (d < TRUCK_AVOID_RADIUS) {
            const ratio = d / TRUCK_AVOID_RADIUS;
            if (ratio < bestRatio) {
              bestRatio = ratio;
              bestHazX = truckPos.x;
              bestHazZ = truckPos.z;
              avoidActive = true;
            }
          }
        }
        if (hasPlayer) {
          const dx = a.curX - playerPos.x;
          const dz = a.curZ - playerPos.z;
          const d = Math.hypot(dx, dz);
          if (d < PLAYER_AVOID_RADIUS) {
            const ratio = d / PLAYER_AVOID_RADIUS;
            if (ratio < bestRatio) {
              bestRatio = ratio;
              bestHazX = playerPos.x;
              bestHazZ = playerPos.z;
              avoidActive = true;
            }
          }
        }

        if (avoidActive) {
          const ox = a.curX - bestHazX;
          const oz = a.curZ - bestHazZ;
          const dist = Math.hypot(ox, oz);
          const nx = dist > 0.001 ? ox / dist : Math.cos(a.idleSeed);
          const nz = dist > 0.001 ? oz / dist : Math.sin(a.idleSeed);

          // Push strength scales smoothly up to 1.25m sidestep away from hazard
          const push = clamp((1.0 - bestRatio) * 1.45, 0, 1.25);
          targetAvoidX = nx * push;
          targetAvoidZ = nz * push;

          // Smoothly pause when player or truck is very close (< 65% of avoid radius)
          speedScale = clamp((bestRatio - 0.45) / 0.45, 0, 1);
          awayYaw = Math.atan2(nx, nz);
        }
      }

      // 3. Waypoint Looping & Smooth Position / Heading Integration
      const damp = safeDt > 0 ? 1 - Math.exp(-5.5 * safeDt) : 0;
      a.avoidX = lerp(a.avoidX, targetAvoidX, damp);
      a.avoidZ = lerp(a.avoidZ, targetAvoidZ, damp);

      let targetYaw = a.baseYaw;
      let actualSpeed = 0;

      if (a.path) {
        actualSpeed = a.speed * speedScale;
        a.pathDist += actualSpeed * safeDt;
        const sample = samplePath(a.path, a.pathDist, 1);
        a.baseX = sample.x;
        a.baseY = sample.y;
        a.baseZ = sample.z;
        a.baseYaw = sample.yaw;
        targetYaw = avoidActive && speedScale < 0.35 ? awayYaw : sample.yaw;
      } else if (avoidActive) {
        targetYaw = awayYaw;
      }

      a.curX = a.baseX + a.avoidX;
      a.curY = a.baseY;
      a.curZ = a.baseZ + a.avoidZ;
      a.curYaw = safeDt > 0 ? lerpAngle(a.curYaw, targetYaw, 1 - Math.exp(-7.0 * safeDt)) : targetYaw;

      a.rig.root.position.set(a.curX, a.curY, a.curZ);
      a.rig.root.rotation.y = a.curYaw;

      // 4. Procedural Skeletal Animation Phase
      const targetBlend = a.path ? clamp(actualSpeed / Math.max(a.speed * 0.45, 0.2), 0, 1) : 0;
      a.moveBlend = safeDt > 0 ? lerp(a.moveBlend, targetBlend, 1 - Math.exp(-8.0 * safeDt)) : targetBlend;

      if (a.path && actualSpeed > 0.02) {
        const strideRate = a.mode === 'jog' ? 3.2 : 4.25;
        a.stridePhase += actualSpeed * strideRate * safeDt;
      }

      applyCharacterPose(a, safeDt, elapsed);
    }
  }

  function getCount() {
    return agents.length;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    for (let i = 0; i < agents.length; i++) {
      group.remove(agents[i].rig.root);
    }
    agents.length = 0;

    for (let i = 0; i < assets.geos.length; i++) {
      if (assets.geos[i] && typeof assets.geos[i].dispose === 'function') {
        assets.geos[i].dispose();
      }
    }
    assets.geos.length = 0;

    for (let i = 0; i < assets.mats.length; i++) {
      if (assets.mats[i] && typeof assets.mats[i].dispose === 'function') {
        assets.mats[i].dispose();
      }
    }
    assets.mats.length = 0;
  }

  // Expose zoneCounts non-destructively on group.userData for diagnostics
  group.userData.zoneCounts = { ...zoneCounts };

  return {
    group,
    update,
    getCount,
    dispose,
  };
}

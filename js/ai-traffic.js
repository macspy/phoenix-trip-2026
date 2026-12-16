// site/js/ai-traffic.js
// High-Craft Multi-Part PBR AI Highway & Phoenix City Traffic System (Three.js 0.170.0 ESM)
// 50 Realistic Multi-Part Vehicles:
//   - 34 Highway Vehicles (Studio City US-101/SR-134, I-10 Palm Desert/Quartzsite, US-60 Wickenburg)
//     incl. Sedans, Crossovers/SUVs, Pickup Trucks, White Delivery Vans, and 7 Classic 18-Wheeler Freight Semis
//   - 16 Phoenix Downtown City Vehicles cruising N Central Ave, E Washington St, E Jefferson St, & SR-51 North
// Features:
//   - Sculpted tapered hulls, sloped dark-tinted glass, clearcoat/metallic fleet paint, spinning spoked wheels,
//     tandem 18-wheel semis with ribbed 53' trailers & amber clearance/marker lights, bright white headlights,
//     and dynamic multi-level red brake lights
//   - Safe-distance braking behind the player's F-150 & AI-to-AI spacing
//   - Real-time world position & velocity (m/s) + Doppler pass-by hook getNearestPassingCar(pos, listenerOpt)
//   - Shared geometries & materials (< 22,000 total scene triangles), > 260m distance culling, 0 NaNs, headless-safe
//
// Public contract:
//   export function createAITraffic(THREE, world, venues) ->
//     { group, update(dt, truckState, cameraPos), getNearestPassingCar(pos, listenerOpt), dispose }

const MPH_TO_MPS = 0.44704;
const CULL_DISTANCE = 260;
const CULL_DIST_SQ = CULL_DISTANCE * CULL_DISTANCE;
const PASSING_RANGE_DEFAULT = 60;
const TRUCK_HALF_LENGTH = 2.95;
const TRUCK_HALF_WIDTH = 1.02;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function dampFactor(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

// ============================================================================
// HEADLESS-SAFE PROCEDURAL PBR TEXTURES
// ============================================================================

function makeCanvasTexture(THREE, width, height, drawFn, opts = {}) {
  if (typeof document === 'undefined') {
    const data = new Uint8Array(opts.fallbackRGBA || [215, 215, 218, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawFn(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  if (!opts.linear && THREE.SRGBColorSpace) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (opts.repeatX || opts.repeatY) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeatX || 1, opts.repeatY || 1);
  }
  tex.anisotropy = opts.anisotropy || 4;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(THREE) {
  return makeCanvasTexture(
    THREE,
    128,
    128,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.14, w * 0.5, h * 0.5, w * 0.49);
      grad.addColorStop(0.0, 'rgba(6, 7, 10, 0.72)');
      grad.addColorStop(0.55, 'rgba(8, 9, 12, 0.46)');
      grad.addColorStop(0.82, 'rgba(10, 11, 14, 0.14)');
      grad.addColorStop(1.0, 'rgba(10, 11, 14, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
    { fallbackRGBA: [10, 10, 12, 90] }
  );
}

function createTrailerRibTexture(THREE, stripeHex = '#1e5b8c', accentHex = '#d47c2a') {
  return makeCanvasTexture(
    THREE,
    512,
    256,
    (ctx, w, h) => {
      // Brushed corrugated aluminum 53' dry-van trailer panels
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0.0, '#f4f5f6');
      bgGrad.addColorStop(0.55, '#e5e7ea');
      bgGrad.addColorStop(1.0, '#cfd4da');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Fine vertical sheet-metal corrugation & rivet seams
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.40)';
        ctx.fillRect(x, 12, 3, h - 24);
        ctx.fillStyle = 'rgba(42, 48, 56, 0.16)';
        ctx.fillRect(x + 4, 12, 3, h - 24);
      }

      // Upper & lower extruded aluminum rail bands
      ctx.fillStyle = '#bfc6ce';
      ctx.fillRect(0, 0, w, 14);
      ctx.fillRect(0, h - 20, w, 20);
      ctx.fillStyle = 'rgba(30, 35, 42, 0.28)';
      ctx.fillRect(0, 14, w, 3);
      ctx.fillRect(0, h - 22, w, 3);

      // Clean Southwest freight livery stripe (zero real trademarks or PII)
      ctx.fillStyle = stripeHex;
      ctx.fillRect(0, Math.round(h * 0.42), w, 26);
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, Math.round(h * 0.42) + 26, w, 9);

      // Authentic red/white alternating DOT reflective conspicuity tape along bottom rail
      const tapeY = h - 16;
      for (let x = 8; x < w - 8; x += 28) {
        ctx.fillStyle = '#d4201c';
        ctx.fillRect(x, tapeY, 13, 8);
        ctx.fillStyle = '#f8f9fa';
        ctx.fillRect(x + 13, tapeY, 13, 8);
      }
    },
    { anisotropy: 4, fallbackRGBA: [232, 234, 238, 255] }
  );
}

// ============================================================================
// LOW-POLY HIGH-CRAFT PROCEDURAL GEOMETRY BUILDERS (STRICT CCW WINDING)
// ============================================================================

function createGeoBuilder() {
  return {
    pos: [],
    norm: [],
    uv: [],
    idx: [],
    vCount: 0
  };
}

function finalizeBuilder(THREE, b, groups = null) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geo.setIndex(b.idx);
  if (groups) {
    for (let i = 0; i < groups.length; i++) {
      const gr = groups[i];
      geo.addGroup(gr.start, gr.count, gr.materialIndex);
    }
  }
  geo.computeBoundingSphere();
  return geo;
}

function pushTri(b, ax, ay, az, bx, by, bz, cx, cy, cz, ua = 0, va = 0, ub = 1, vb = 0, uc = 1, vc = 1) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  let nx = aby * acz - abz * acy;
  let ny = abz * acx - abx * acz;
  let nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  const base = b.vCount;
  b.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  b.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.uv.push(ua, va, ub, vb, uc, vc);
  b.idx.push(base, base + 1, base + 2);
  b.vCount += 3;
}

function pushQuad(b, p0, p1, p2, p3, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  const abx = p1[0] - p0[0];
  const aby = p1[1] - p0[1];
  const abz = p1[2] - p0[2];
  const acx = p2[0] - p0[0];
  const acy = p2[1] - p0[1];
  const acz = p2[2] - p0[2];
  let nx = aby * acz - abz * acy;
  let ny = abz * acx - abx * acz;
  let nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  const base = b.vCount;
  b.pos.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  );
  b.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  b.vCount += 4;
}

/**
 * Adds a selective-face box centered at (cx, cy, cz) with dimensions (sx, sy, sz).
 * Omitting unseen faces (e.g. bottom/back) keeps triangle budgets ultra-lean!
 */
function pushBox(b, cx, cy, cz, sx, sy, sz, faces = {}) {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const x0 = cx - hx;
  const x1 = cx + hx;
  const y0 = cy - hy;
  const y1 = cy + hy;
  const z0 = cz - hz;
  const z1 = cz + hz;

  if (faces.front !== false) {
    // +Z
    pushQuad(b, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  }
  if (faces.back !== false) {
    // -Z
    pushQuad(b, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  }
  if (faces.left !== false) {
    // +X
    pushQuad(b, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  }
  if (faces.right !== false) {
    // -X
    pushQuad(b, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  }
  if (faces.top !== false) {
    // +Y
    pushQuad(b, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]);
  }
  if (faces.bottom === true) {
    // -Y (omitted by default on grounded/flush parts)
    pushQuad(b, [x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]);
  }
}

/**
 * Sculpted lofted car hull along Z (stations ordered front +Z to rear -Z).
 * Each station: { z, yBot, yTop, wBot, wTop } (half-widths at bottom & top -> real tumblehome!).
 */
function pushLoftedHull(b, stations, opts = {}) {
  const n = stations.length;
  if (n < 2) return;
  const capFront = opts.capFront !== false;
  const capBack = opts.capBack !== false;
  const includeSides = opts.sides !== false;
  const includeTop = opts.top !== false;

  for (let i = 0; i < n - 1; i++) {
    const s0 = stations[i];
    const s1 = stations[i + 1];
    const u0 = i / (n - 1);
    const u1 = (i + 1) / (n - 1);

    if (includeTop) {
      pushQuad(
        b,
        [-s0.wTop, s0.yTop, s0.z],
        [s0.wTop, s0.yTop, s0.z],
        [s1.wTop, s1.yTop, s1.z],
        [-s1.wTop, s1.yTop, s1.z],
        0, u0, 1, u1
      );
    }
    if (includeSides) {
      // +X left side
      pushQuad(
        b,
        [s0.wBot, s0.yBot, s0.z],
        [s1.wBot, s1.yBot, s1.z],
        [s1.wTop, s1.yTop, s1.z],
        [s0.wTop, s0.yTop, s0.z],
        u0, 0, u1, 1
      );
      // -X right side
      pushQuad(
        b,
        [-s1.wBot, s1.yBot, s1.z],
        [-s0.wBot, s0.yBot, s0.z],
        [-s0.wTop, s0.yTop, s0.z],
        [-s1.wTop, s1.yTop, s1.z],
        u0, 0, u1, 1
      );
    }
  }

  if (capFront) {
    const f = stations[0];
    pushQuad(
      b,
      [-f.wBot, f.yBot, f.z],
      [f.wBot, f.yBot, f.z],
      [f.wTop, f.yTop, f.z],
      [-f.wTop, f.yTop, f.z]
    );
  }
  if (capBack) {
    const r = stations[n - 1];
    pushQuad(
      b,
      [r.wBot, r.yBot, r.z],
      [-r.wBot, r.yBot, r.z],
      [-r.wTop, r.yTop, r.z],
      [r.wTop, r.yTop, r.z]
    );
  }
}

/**
 * Adds a sleek tapered glass greenhouse inset slightly along front/rear/side window planes.
 */
function pushGreenhouseGlass(b, g) {
  const eps = g.eps ?? 0.016;
  // Front sloped windshield (+Z/+Y outward)
  pushQuad(
    b,
    [-g.wBotF, g.yBotF, g.zBotF + eps],
    [g.wBotF, g.yBotF, g.zBotF + eps],
    [g.wTopF, g.yTopF, g.zTopF + eps],
    [-g.wTopF, g.yTopF, g.zTopF + eps]
  );
  // Rear sloped window (-Z/+Y outward)
  if (!g.noRear) {
    pushQuad(
      b,
      [g.wBotR, g.yBotR, g.zBotR - eps],
      [-g.wBotR, g.yBotR, g.zBotR - eps],
      [-g.wTopR, g.yTopR, g.zTopR - eps],
      [g.wTopR, g.yTopR, g.zTopR - eps]
    );
  }
  // Left (+X) side glass
  pushQuad(
    b,
    [g.wSideBot + eps, g.ySideBot, g.zSideBotF],
    [g.wSideBot + eps, g.ySideBot, g.zSideBotR],
    [g.wSideTop + eps, g.ySideTop, g.zSideTopR],
    [g.wSideTop + eps, g.ySideTop, g.zSideTopF]
  );
  // Right (-X) side glass
  pushQuad(
    b,
    [-(g.wSideBot + eps), g.ySideBot, g.zSideBotR],
    [-(g.wSideBot + eps), g.ySideBot, g.zSideBotF],
    [-(g.wSideTop + eps), g.ySideTop, g.zSideTopF],
    [-(g.wSideTop + eps), g.ySideTop, g.zSideTopR]
  );
}

/**
 * Single multi-material spinning wheel (group 0 = matte rubber tire, group 1 = metallic alloy hub + spokes).
 * Axis along X so rotation.x += dSpin rolls cleanly forward (+Z) on BOTH left (+1) and right (-1) sides!
 * Triangle count: 44 tris (8-seg tread 16 + outer/inner discs 16 + metallic hub 8 + spin-visible cross spokes 4).
 */
function buildSingleWheelGeo(THREE, radius, width, sideSign = 1) {
  const b = createGeoBuilder();
  const segs = 8;
  const hw = width * 0.5;
  const xOut = sideSign * hw;
  const xIn = -sideSign * hw;

  // Group 0: Tire tread + outer & inner sidewalls
  const tireStart = b.idx.length;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const y0 = Math.cos(a0) * radius;
    const z0 = Math.sin(a0) * radius;
    const y1 = Math.cos(a1) * radius;
    const z1 = Math.sin(a1) * radius;

    // Outer tread quad (radial outward normal)
    pushQuad(b, [-hw, y0, z0], [hw, y0, z0], [hw, y1, z1], [-hw, y1, z1]);

    // Outer sidewall triangle fan
    if (sideSign > 0) {
      pushTri(b, xOut, 0, 0, xOut, y1, z1, xOut, y0, z0);
      pushTri(b, xIn, 0, 0, xIn, y0, z0, xIn, y1, z1);
    } else {
      pushTri(b, xOut, 0, 0, xOut, y0, z0, xOut, y1, z1);
      pushTri(b, xIn, 0, 0, xIn, y1, z1, xIn, y0, z0);
    }
  }
  const tireCount = b.idx.length - tireStart;

  // Group 1: Metallic alloy rim disc + proud spin-visible twin cross bars
  const rimStart = b.idx.length;
  const rimR = radius * 0.62;
  const rimX = sideSign * (hw + 0.008);
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const y0 = Math.cos(a0) * rimR;
    const z0 = Math.sin(a0) * rimR;
    const y1 = Math.cos(a1) * rimR;
    const z1 = Math.sin(a1) * rimR;
    if (sideSign > 0) {
      pushTri(b, rimX, 0, 0, rimX, y1, z1, rimX, y0, z0);
    } else {
      pushTri(b, rimX, 0, 0, rimX, y0, z0, rimX, y1, z1);
    }
  }
  // Cross spoke highlight strips (clearly visible spinning as wheel rolls!)
  const spX = sideSign * (hw + 0.015);
  const spLen = rimR * 0.88;
  const spW = rimR * 0.16;
  if (sideSign > 0) {
    pushQuad(b, [spX, -spLen, spW], [spX, -spLen, -spW], [spX, spLen, -spW], [spX, spLen, spW]);
    pushQuad(b, [spX, -spW, spLen], [spX, -spW, -spLen], [spX, spW, -spLen], [spX, spW, spLen]);
  } else {
    pushQuad(b, [spX, -spLen, -spW], [spX, -spLen, spW], [spX, spLen, spW], [spX, spLen, -spW]);
    pushQuad(b, [spX, -spW, -spLen], [spX, -spW, spLen], [spX, spW, spLen], [spX, spW, -spLen]);
  }
  const rimCount = b.idx.length - rimStart;

  return finalizeBuilder(THREE, b, [
    { start: tireStart, count: tireCount, materialIndex: 0 },
    { start: rimStart, count: rimCount, materialIndex: 1 }
  ]);
}

/**
 * Classic 18-wheeler tandem DUAL wheel assembly (twin tires + recessed deep-dish steel/chrome hub).
 * 2 tires per assembly -> 4 assemblies on tractor drive + 4 on trailer tandem + 2 steer = 18 tires!
 * Triangle count: 52 tris per dual assembly.
 */
function buildDualWheelGeo(THREE, radius, singleW, gap, sideSign = 1) {
  const b = createGeoBuilder();
  const segs = 8;
  const totalHalf = singleW + gap * 0.5;
  const outA = sideSign * (gap * 0.5);
  const outB = sideSign * totalHalf;
  const inA = -sideSign * totalHalf;
  const inB = -sideSign * (gap * 0.5);

  const oMin = Math.min(outA, outB);
  const oMax = Math.max(outA, outB);
  const iMin = Math.min(inA, inB);
  const iMax = Math.max(inA, inB);
  const xOuterFace = sideSign * totalHalf;
  const xInnerFace = -sideSign * totalHalf;

  const tireStart = b.idx.length;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const y0 = Math.cos(a0) * radius;
    const z0 = Math.sin(a0) * radius;
    const y1 = Math.cos(a1) * radius;
    const z1 = Math.sin(a1) * radius;

    // Outer twin tire tread + inner twin tire tread
    pushQuad(b, [oMin, y0, z0], [oMax, y0, z0], [oMax, y1, z1], [oMin, y1, z1]);
    pushQuad(b, [iMin, y0, z0], [iMax, y0, z0], [iMax, y1, z1], [iMin, y1, z1]);

    // Outer sidewall & innermost sidewall
    if (sideSign > 0) {
      pushTri(b, xOuterFace, 0, 0, xOuterFace, y1, z1, xOuterFace, y0, z0);
      pushTri(b, xInnerFace, 0, 0, xInnerFace, y0, z0, xInnerFace, y1, z1);
    } else {
      pushTri(b, xOuterFace, 0, 0, xOuterFace, y0, z0, xOuterFace, y1, z1);
      pushTri(b, xInnerFace, 0, 0, xInnerFace, y1, z1, xInnerFace, y0, z0);
    }
  }
  const tireCount = b.idx.length - tireStart;

  const rimStart = b.idx.length;
  const rimR = radius * 0.58;
  const rimX = sideSign * (totalHalf + 0.009);
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const y0 = Math.cos(a0) * rimR;
    const z0 = Math.sin(a0) * rimR;
    const y1 = Math.cos(a1) * rimR;
    const z1 = Math.sin(a1) * rimR;
    if (sideSign > 0) {
      pushTri(b, rimX, 0, 0, rimX, y1, z1, rimX, y0, z0);
    } else {
      pushTri(b, rimX, 0, 0, rimX, y0, z0, rimX, y1, z1);
    }
  }
  const spX = sideSign * (totalHalf + 0.016);
  const spLen = rimR * 0.85;
  const spW = rimR * 0.17;
  if (sideSign > 0) {
    pushQuad(b, [spX, -spLen, spW], [spX, -spLen, -spW], [spX, spLen, -spW], [spX, spLen, spW]);
  } else {
    pushQuad(b, [spX, -spLen, -spW], [spX, -spLen, spW], [spX, spLen, spW], [spX, spLen, -spW]);
  }
  const rimCount = b.idx.length - rimStart;

  return finalizeBuilder(THREE, b, [
    { start: tireStart, count: tireCount, materialIndex: 0 },
    { start: rimStart, count: rimCount, materialIndex: 1 }
  ]);
}

// ============================================================================
// SHARED MULTI-PART VEHICLE TEMPLATE GEOMETRIES (5 VEHICLE ARCHETYPES)
// ============================================================================

function buildSedanTemplates(THREE) {
  // Modern mid-size sedan: 4.68m L x 1.84m W x 1.44m H, wheelR = 0.33m
  const bodyB = createGeoBuilder();
  // Sculpted lower body hull with tapered nose, sloping hood, gentle beltline rise, rear trunk deck
  pushLoftedHull(bodyB, [
    { z: 2.30, yBot: 0.28, yTop: 0.68, wBot: 0.78, wTop: 0.74 },
    { z: 1.98, yBot: 0.24, yTop: 0.84, wBot: 0.90, wTop: 0.86 },
    { z: 0.92, yBot: 0.22, yTop: 0.92, wBot: 0.92, wTop: 0.88 },
    { z: -1.48, yBot: 0.23, yTop: 0.95, wBot: 0.92, wTop: 0.88 },
    { z: -2.26, yBot: 0.29, yTop: 0.89, wBot: 0.82, wTop: 0.76 }
  ]);
  // Tapered upper cabin / greenhouse shell (inward tumblehome!)
  pushLoftedHull(bodyB, [
    { z: 0.96, yBot: 0.91, yTop: 0.92, wBot: 0.85, wTop: 0.83 },
    { z: 0.36, yBot: 0.91, yTop: 1.43, wBot: 0.85, wTop: 0.68 },
    { z: -0.82, yBot: 0.92, yTop: 1.42, wBot: 0.85, wTop: 0.66 },
    { z: -1.60, yBot: 0.93, yTop: 0.95, wBot: 0.84, wTop: 0.80 }
  ], { capFront: false, capBack: false });
  // Painted wing mirror caps
  pushBox(bodyB, 0.97, 0.96, 0.66, 0.16, 0.10, 0.14, { right: false });
  pushBox(bodyB, -0.97, 0.96, 0.66, 0.16, 0.10, 0.14, { left: false });

  const glassB = createGeoBuilder();
  pushGreenhouseGlass(glassB, {
    wBotF: 0.76, yBotF: 0.95, zBotF: 0.92,
    wTopF: 0.63, yTopF: 1.38, zTopF: 0.38,
    wBotR: 0.74, yBotR: 0.97, zBotR: -1.55,
    wTopR: 0.61, yTopR: 1.37, zTopR: -0.85,
    wSideBot: 0.84, ySideBot: 0.96, zSideBotF: 0.72, zSideBotR: -1.24,
    wSideTop: 0.68, ySideTop: 1.37, zSideTopF: 0.30, zSideTopR: -0.82
  });

  const trimB = createGeoBuilder();
  // Front bumper lip + dark honeycomb grille surround + rear diffuser bumper
  pushBox(trimB, 0, 0.34, 2.31, 1.66, 0.24, 0.12, { back: false });
  pushBox(trimB, 0, 0.58, 2.31, 0.96, 0.24, 0.08, { back: false });
  pushBox(trimB, 0, 0.36, -2.28, 1.70, 0.26, 0.12, { front: false });
  // Dark rocker side sills
  pushBox(trimB, 0.91, 0.23, 0.0, 0.05, 0.10, 2.20, { right: false });
  pushBox(trimB, -0.91, 0.23, 0.0, 0.05, 0.10, 2.20, { left: false });

  const chromeB = createGeoBuilder();
  pushBox(chromeB, 0, 0.61, 2.35, 0.84, 0.05, 0.03, { back: false, top: false, left: false, right: false });
  pushBox(chromeB, 0, 0.54, 2.35, 0.72, 0.04, 0.03, { back: false, top: false, left: false, right: false });

  const headB = createGeoBuilder();
  pushBox(headB, 0.64, 0.66, 2.28, 0.34, 0.13, 0.14, { back: false, top: false, right: false });
  pushBox(headB, -0.64, 0.66, 2.28, 0.34, 0.13, 0.14, { back: false, top: false, left: false });

  const brakeB = createGeoBuilder();
  pushBox(brakeB, 0.64, 0.74, -2.26, 0.38, 0.13, 0.10, { front: false, top: false, right: false });
  pushBox(brakeB, -0.64, 0.74, -2.26, 0.38, 0.13, 0.10, { front: false, top: false, left: false });
  // Center CHMSL third brake light strip
  pushBox(brakeB, 0, 1.35, -0.96, 0.36, 0.05, 0.06, { front: false, top: false, left: false, right: false });

  return {
    body: finalizeBuilder(THREE, bodyB),
    glass: finalizeBuilder(THREE, glassB),
    trim: finalizeBuilder(THREE, trimB),
    chrome: finalizeBuilder(THREE, chromeB),
    headlights: finalizeBuilder(THREE, headB),
    brakeLights: finalizeBuilder(THREE, brakeB),
    wheelR: 0.33,
    halfLength: 2.34,
    halfWidth: 0.92,
    shadowSize: [2.15, 4.95],
    wheels: [
      { x: 0.81, y: 0.33, z: 1.40, side: 1, dual: false },
      { x: -0.81, y: 0.33, z: 1.40, side: -1, dual: false },
      { x: 0.81, y: 0.33, z: -1.36, side: 1, dual: false },
      { x: -0.81, y: 0.33, z: -1.36, side: -1, dual: false }
    ]
  };
}

function buildSUVTemplates(THREE) {
  // Crossover / SUV: 4.82m L x 1.92m W x 1.74m H, wheelR = 0.37m
  const bodyB = createGeoBuilder();
  pushLoftedHull(bodyB, [
    { z: 2.38, yBot: 0.34, yTop: 0.88, wBot: 0.84, wTop: 0.80 },
    { z: 2.04, yBot: 0.30, yTop: 1.04, wBot: 0.95, wTop: 0.91 },
    { z: 0.98, yBot: 0.28, yTop: 1.10, wBot: 0.96, wTop: 0.92 },
    { z: -2.08, yBot: 0.30, yTop: 1.12, wBot: 0.95, wTop: 0.90 },
    { z: -2.38, yBot: 0.36, yTop: 1.06, wBot: 0.86, wTop: 0.82 }
  ]);
  // Tall tapered SUV greenhouse with wagon D-pillar & roof spoiler
  pushLoftedHull(bodyB, [
    { z: 1.02, yBot: 1.08, yTop: 1.10, wBot: 0.90, wTop: 0.87 },
    { z: 0.44, yBot: 1.08, yTop: 1.72, wBot: 0.90, wTop: 0.74 },
    { z: -1.86, yBot: 1.10, yTop: 1.70, wBot: 0.89, wTop: 0.72 },
    { z: -2.28, yBot: 1.06, yTop: 1.08, wBot: 0.85, wTop: 0.81 }
  ], { capFront: false, capBack: false });
  pushBox(bodyB, 1.02, 1.16, 0.72, 0.17, 0.11, 0.15, { right: false });
  pushBox(bodyB, -1.02, 1.16, 0.72, 0.17, 0.11, 0.15, { left: false });

  const glassB = createGeoBuilder();
  pushGreenhouseGlass(glassB, {
    wBotF: 0.81, yBotF: 1.13, zBotF: 0.98,
    wTopF: 0.69, yTopF: 1.66, zTopF: 0.47,
    wBotR: 0.76, yBotR: 1.12, zBotR: -2.25,
    wTopR: 0.66, yTopR: 1.65, zTopR: -1.89,
    wSideBot: 0.89, ySideBot: 1.13, zSideBotF: 0.76, zSideBotR: -2.02,
    wSideTop: 0.74, ySideTop: 1.65, zSideTopF: 0.38, zSideTopR: -1.80
  });

  const trimB = createGeoBuilder();
  // Rugged SUV bumpers, lower cladding, & roof rack rails
  pushBox(trimB, 0, 0.40, 2.38, 1.76, 0.28, 0.14, { back: false });
  pushBox(trimB, 0, 0.72, 2.38, 1.08, 0.30, 0.08, { back: false });
  pushBox(trimB, 0, 0.42, -2.38, 1.78, 0.28, 0.14, { front: false });
  pushBox(trimB, 0.64, 1.76, -0.72, 0.06, 0.07, 1.95, { bottom: false });
  pushBox(trimB, -0.64, 1.76, -0.72, 0.06, 0.07, 1.95, { bottom: false });

  const chromeB = createGeoBuilder();
  pushBox(chromeB, 0, 0.76, 2.42, 0.94, 0.06, 0.03, { back: false, top: false, left: false, right: false });
  pushBox(chromeB, 0, 0.66, 2.42, 0.86, 0.05, 0.03, { back: false, top: false, left: false, right: false });

  const headB = createGeoBuilder();
  pushBox(headB, 0.68, 0.80, 2.36, 0.34, 0.15, 0.14, { back: false, top: false, right: false });
  pushBox(headB, -0.68, 0.80, 2.36, 0.34, 0.15, 0.14, { back: false, top: false, left: false });

  const brakeB = createGeoBuilder();
  pushBox(brakeB, 0.70, 0.96, -2.36, 0.34, 0.22, 0.10, { front: false, top: false, right: false });
  pushBox(brakeB, -0.70, 0.96, -2.36, 0.34, 0.22, 0.10, { front: false, top: false, left: false });
  pushBox(brakeB, 0, 1.66, -1.94, 0.42, 0.06, 0.06, { front: false, top: false, left: false, right: false });

  return {
    body: finalizeBuilder(THREE, bodyB),
    glass: finalizeBuilder(THREE, glassB),
    trim: finalizeBuilder(THREE, trimB),
    chrome: finalizeBuilder(THREE, chromeB),
    headlights: finalizeBuilder(THREE, headB),
    brakeLights: finalizeBuilder(THREE, brakeB),
    wheelR: 0.37,
    halfLength: 2.41,
    halfWidth: 0.96,
    shadowSize: [2.25, 5.10],
    wheels: [
      { x: 0.85, y: 0.37, z: 1.44, side: 1, dual: false },
      { x: -0.85, y: 0.37, z: 1.44, side: -1, dual: false },
      { x: 0.85, y: 0.37, z: -1.42, side: 1, dual: false },
      { x: -0.85, y: 0.37, z: -1.42, side: -1, dual: false }
    ]
  };
}

function buildPickupTemplates(THREE) {
  // Full-size crew/extended cab pickup truck: 5.56m L x 1.96m W x 1.86m H, wheelR = 0.39m
  const bodyB = createGeoBuilder();
  // Front hood & cab lower hull (z = +2.74 down to -0.46)
  pushLoftedHull(bodyB, [
    { z: 2.74, yBot: 0.42, yTop: 1.14, wBot: 0.90, wTop: 0.86 },
    { z: 2.44, yBot: 0.36, yTop: 1.24, wBot: 0.98, wTop: 0.94 },
    { z: 1.20, yBot: 0.36, yTop: 1.26, wBot: 0.98, wTop: 0.94 },
    { z: -0.46, yBot: 0.36, yTop: 1.26, wBot: 0.98, wTop: 0.94 }
  ]);
  // Tapered pickup cab greenhouse
  pushLoftedHull(bodyB, [
    { z: 1.24, yBot: 1.24, yTop: 1.26, wBot: 0.92, wTop: 0.88 },
    { z: 0.72, yBot: 1.24, yTop: 1.86, wBot: 0.92, wTop: 0.78 },
    { z: -0.34, yBot: 1.24, yTop: 1.85, wBot: 0.92, wTop: 0.78 },
    { z: -0.46, yBot: 1.24, yTop: 1.26, wBot: 0.92, wTop: 0.88 }
  ], { capFront: false, capBack: false });
  // Open pickup cargo bed walls (left bedside, right bedside, tailgate — recessed bed!)
  pushBox(bodyB, 0.88, 0.84, -1.62, 0.18, 0.90, 2.26);
  pushBox(bodyB, -0.88, 0.84, -1.62, 0.18, 0.90, 2.26);
  pushBox(bodyB, 0, 0.84, -2.68, 1.72, 0.90, 0.14);
  // Wing mirrors
  pushBox(bodyB, 1.06, 1.32, 0.96, 0.18, 0.14, 0.14, { right: false });
  pushBox(bodyB, -1.06, 1.32, 0.96, 0.18, 0.14, 0.14, { left: false });

  const glassB = createGeoBuilder();
  pushGreenhouseGlass(glassB, {
    wBotF: 0.83, yBotF: 1.29, zBotF: 1.20,
    wTopF: 0.73, yTopF: 1.80, zTopF: 0.75,
    wBotR: 0.76, yBotR: 1.32, zBotR: -0.44,
    wTopR: 0.71, yTopR: 1.79, zTopR: -0.36,
    wSideBot: 0.91, ySideBot: 1.30, zSideBotF: 0.98, zSideBotR: -0.32,
    wSideTop: 0.78, ySideTop: 1.79, zSideTopF: 0.66, zSideTopR: -0.32
  });

  const trimB = createGeoBuilder();
  // Dark spray-in bed floor + front/rear heavy bumpers + grille
  pushBox(trimB, 0, 0.60, -1.60, 1.62, 0.14, 2.18, { left: false, right: false, front: false, back: false });
  pushBox(trimB, 0, 0.46, 2.75, 1.92, 0.28, 0.16, { back: false });
  pushBox(trimB, 0, 0.90, 2.75, 1.18, 0.42, 0.08, { back: false });
  pushBox(trimB, 0, 0.46, -2.75, 1.92, 0.26, 0.16, { front: false });

  const chromeB = createGeoBuilder();
  pushBox(chromeB, 0, 0.96, 2.79, 1.04, 0.07, 0.03, { back: false, top: false, left: false, right: false });
  pushBox(chromeB, 0, 0.82, 2.79, 1.04, 0.06, 0.03, { back: false, top: false, left: false, right: false });

  const headB = createGeoBuilder();
  pushBox(headB, 0.74, 0.94, 2.73, 0.30, 0.24, 0.12, { back: false, top: false, right: false });
  pushBox(headB, -0.74, 0.94, 2.73, 0.30, 0.24, 0.12, { back: false, top: false, left: false });

  const brakeB = createGeoBuilder();
  pushBox(brakeB, 0.82, 0.96, -2.74, 0.22, 0.34, 0.08, { front: false, top: false, right: false });
  pushBox(brakeB, -0.82, 0.96, -2.74, 0.22, 0.34, 0.08, { front: false, top: false, left: false });
  pushBox(brakeB, 0, 1.84, -0.38, 0.34, 0.06, 0.06, { front: false, top: false, left: false, right: false });

  return {
    body: finalizeBuilder(THREE, bodyB),
    glass: finalizeBuilder(THREE, glassB),
    trim: finalizeBuilder(THREE, trimB),
    chrome: finalizeBuilder(THREE, chromeB),
    headlights: finalizeBuilder(THREE, headB),
    brakeLights: finalizeBuilder(THREE, brakeB),
    wheelR: 0.39,
    halfLength: 2.78,
    halfWidth: 0.98,
    shadowSize: [2.35, 5.85],
    wheels: [
      { x: 0.87, y: 0.39, z: 1.82, side: 1, dual: false },
      { x: -0.87, y: 0.39, z: 1.82, side: -1, dual: false },
      { x: 0.87, y: 0.39, z: -1.64, side: 1, dual: false },
      { x: -0.87, y: 0.39, z: -1.64, side: -1, dual: false }
    ]
  };
}

function buildDeliveryVanTemplates(THREE) {
  // High-roof white commercial delivery van (Sprinter / Transit): 5.70m L x 2.04m W x 2.48m H
  const bodyB = createGeoBuilder();
  // Lower sculpted van body with short sloped nose
  pushLoftedHull(bodyB, [
    { z: 2.82, yBot: 0.36, yTop: 1.10, wBot: 0.92, wTop: 0.88 },
    { z: 2.42, yBot: 0.32, yTop: 1.32, wBot: 1.00, wTop: 0.96 },
    { z: 1.62, yBot: 0.32, yTop: 1.38, wBot: 1.02, wTop: 0.98 },
    { z: -2.78, yBot: 0.34, yTop: 1.38, wBot: 1.02, wTop: 0.98 }
  ]);
  // High-roof cargo box + sloped cab windshield arch
  pushLoftedHull(bodyB, [
    { z: 2.38, yBot: 1.30, yTop: 1.34, wBot: 0.96, wTop: 0.92 },
    { z: 1.56, yBot: 1.34, yTop: 2.46, wBot: 0.98, wTop: 0.86 },
    { z: -2.68, yBot: 1.34, yTop: 2.46, wBot: 0.98, wTop: 0.86 },
    { z: -2.78, yBot: 1.34, yTop: 2.38, wBot: 0.98, wTop: 0.86 }
  ], { capFront: false, capBack: true });

  const glassB = createGeoBuilder();
  pushGreenhouseGlass(glassB, {
    wBotF: 0.86, yBotF: 1.36, zBotF: 2.32,
    wTopF: 0.78, yTopF: 2.26, zTopF: 1.62,
    noRear: true,
    wSideBot: 0.97, ySideBot: 1.38, zSideBotF: 2.06, zSideBotR: 0.86,
    wSideTop: 0.88, ySideTop: 2.18, zSideTopF: 1.58, zSideTopR: 0.86
  });

  const trimB = createGeoBuilder();
  // Heavy black plastic commercial bumpers, grille, side rub strips, mirrors, & rear door seam
  pushBox(trimB, 0, 0.46, 2.83, 1.90, 0.30, 0.14, { back: false });
  pushBox(trimB, 0, 0.84, 2.83, 1.14, 0.34, 0.08, { back: false });
  pushBox(trimB, 0, 0.44, -2.81, 1.98, 0.26, 0.14, { front: false });
  pushBox(trimB, 1.09, 1.52, 1.88, 0.16, 0.24, 0.12, { right: false });
  pushBox(trimB, -1.09, 1.52, 1.88, 0.16, 0.24, 0.12, { left: false });
  // Commercial side accent rub rail
  pushBox(trimB, 1.02, 0.72, -0.35, 0.04, 0.12, 3.80, { right: false });
  pushBox(trimB, -1.02, 0.72, -0.35, 0.04, 0.12, 3.80, { left: false });

  const chromeB = createGeoBuilder();
  pushBox(chromeB, 0, 0.86, 2.87, 0.96, 0.06, 0.03, { back: false, top: false, left: false, right: false });

  const headB = createGeoBuilder();
  pushBox(headB, 0.72, 0.84, 2.80, 0.30, 0.24, 0.14, { back: false, top: false, right: false });
  pushBox(headB, -0.72, 0.84, 2.80, 0.30, 0.24, 0.14, { back: false, top: false, left: false });

  const brakeB = createGeoBuilder();
  pushBox(brakeB, 0.86, 1.08, -2.80, 0.20, 0.46, 0.08, { front: false, top: false, right: false });
  pushBox(brakeB, -0.86, 1.08, -2.80, 0.20, 0.46, 0.08, { front: false, top: false, left: false });
  pushBox(brakeB, 0, 2.38, -2.79, 0.40, 0.07, 0.06, { front: false, top: false, left: false, right: false });

  return {
    body: finalizeBuilder(THREE, bodyB),
    glass: finalizeBuilder(THREE, glassB),
    trim: finalizeBuilder(THREE, trimB),
    chrome: finalizeBuilder(THREE, chromeB),
    headlights: finalizeBuilder(THREE, headB),
    brakeLights: finalizeBuilder(THREE, brakeB),
    wheelR: 0.37,
    halfLength: 2.85,
    halfWidth: 1.02,
    shadowSize: [2.40, 6.00],
    wheels: [
      { x: 0.89, y: 0.37, z: 1.84, side: 1, dual: false },
      { x: -0.89, y: 0.37, z: 1.84, side: -1, dual: false },
      { x: 0.89, y: 0.37, z: -1.78, side: 1, dual: false },
      { x: -0.89, y: 0.37, z: -1.78, side: -1, dual: false }
    ]
  };
}

function buildSemiTruckTemplates(THREE) {
  // Classic 18-Wheeler Freight Semi: 16.4m L x 2.42m W x 3.95m H, wheelR = 0.50m
  // Tractor spans z = [+1.15, +8.18]; 53' Ribbed Trailer spans z = [-8.18, +3.20]
  const tractorB = createGeoBuilder();
  // Long-nose aerodynamic tractor hood
  pushLoftedHull(tractorB, [
    { z: 8.10, yBot: 0.92, yTop: 2.18, wBot: 0.72, wTop: 0.68 },
    { z: 7.45, yBot: 0.92, yTop: 2.34, wBot: 0.82, wTop: 0.78 },
    { z: 5.45, yBot: 0.92, yTop: 2.46, wBot: 0.94, wTop: 0.90 }
  ], { capBack: false });
  // Sculpted front steer fenders
  pushBox(tractorB, 0.98, 1.32, 6.95, 0.42, 0.54, 1.56);
  pushBox(tractorB, -0.98, 1.32, 6.95, 0.42, 0.54, 1.56);
  // Tall Class-8 sleeper cab + roof aero fairing sweeping cleanly up to trailer roof (3.92m)!
  pushLoftedHull(tractorB, [
    { z: 5.48, yBot: 0.96, yTop: 2.46, wBot: 1.14, wTop: 1.10 },
    { z: 5.10, yBot: 0.96, yTop: 3.40, wBot: 1.16, wTop: 1.06 },
    { z: 3.45, yBot: 0.96, yTop: 3.90, wBot: 1.16, wTop: 1.08 }
  ], { capFront: false, capBack: true });

  const glassB = createGeoBuilder();
  pushGreenhouseGlass(glassB, {
    wBotF: 0.96, yBotF: 2.48, zBotF: 5.44,
    wTopF: 0.92, yTopF: 3.24, zTopF: 5.16,
    noRear: true,
    wSideBot: 1.14, ySideBot: 2.46, zSideBotF: 5.24, zSideBotR: 4.30,
    wSideTop: 1.08, ySideTop: 3.22, zSideTopF: 5.04, zSideTopR: 4.30
  });

  const trimB = createGeoBuilder();
  // Heavy steel tractor frame rails, 5th wheel deck, rear mudflaps, trailer chassis, landing gear & ICC guard
  pushBox(trimB, 0, 0.86, 3.65, 1.06, 0.34, 4.90);
  pushBox(trimB, 0, 1.16, -2.50, 1.85, 0.24, 10.60);
  // Trailer landing gear legs (z = +0.55)
  pushBox(trimB, 0.78, 0.82, 0.55, 0.18, 0.78, 0.22);
  pushBox(trimB, -0.78, 0.82, 0.55, 0.18, 0.78, 0.22);
  // Rear ICC underride bumper guard & mudflaps
  pushBox(trimB, 0, 0.58, -8.14, 2.24, 0.16, 0.14, { front: false });
  pushBox(trimB, 0.96, 0.42, -7.42, 0.52, 0.54, 0.06);
  pushBox(trimB, -0.96, 0.42, -7.42, 0.52, 0.54, 0.06);
  // West Coast heavy semi side mirrors
  pushBox(trimB, 1.32, 2.66, 5.20, 0.10, 0.48, 0.14);
  pushBox(trimB, -1.32, 2.66, 5.20, 0.10, 0.48, 0.14);

  const chromeB = createGeoBuilder();
  // Heavy gleaming chrome front bumper, tall Peterbilt/Freightliner radiator grille, twin vertical stacks & saddle tanks!
  pushBox(chromeB, 0, 0.66, 8.16, 2.34, 0.46, 0.20, { back: false });
  pushBox(chromeB, 0, 1.54, 8.13, 1.24, 1.18, 0.08, { back: false });
  // Cab sun visor
  pushBox(chromeB, 0, 3.34, 5.28, 2.16, 0.18, 0.24, { back: false });
  // Twin vertical chrome exhaust stacks behind sleeper cab
  pushBox(chromeB, 1.18, 2.52, 3.55, 0.16, 2.86, 0.16);
  pushBox(chromeB, -1.18, 2.52, 3.55, 0.16, 2.86, 0.16);
  // Twin brushed-aluminum saddle fuel tanks under cab doors
  pushBox(chromeB, 1.06, 0.72, 4.42, 0.44, 0.48, 1.64, { right: false });
  pushBox(chromeB, -1.06, 0.72, 4.42, 0.44, 0.48, 1.64, { left: false });

  // Ribbed 53-Foot Dry Van Freight Trailer (textured box + 6 bold 3D exterior structural side ribs per side!)
  const trailerB = createGeoBuilder();
  // Main trailer hull (UV-mapped nicely along sides!)
  const tx = 1.21;
  const ty0 = 1.28;
  const ty1 = 3.95;
  const tz0 = -8.18;
  const tz1 = 3.20;
  // Left side (+X)
  pushQuad(trailerB, [tx, ty0, tz1], [tx, ty0, tz0], [tx, ty1, tz0], [tx, ty1, tz1], 0, 0, 1, 1);
  // Right side (-X)
  pushQuad(trailerB, [-tx, ty0, tz0], [-tx, ty0, tz1], [-tx, ty1, tz1], [-tx, ty1, tz0], 0, 0, 1, 1);
  // Roof (+Y)
  pushQuad(trailerB, [-tx, ty1, tz0], [-tx, ty1, tz1], [tx, ty1, tz1], [tx, ty1, tz0], 0, 0, 1, 0.08);
  // Front nose (+Z)
  pushQuad(trailerB, [-tx, ty0, tz1], [tx, ty0, tz1], [tx, ty1, tz1], [-tx, ty1, tz1], 0, 0, 0.35, 1);
  // Rear doors (-Z)
  pushQuad(trailerB, [tx, ty0, tz0], [-tx, ty0, tz0], [-tx, ty1, tz0], [tx, ty1, tz0], 0, 0, 0.35, 1);

  // 6 sculpted 3D structural aluminum vertical ribs per side (omitting hidden inner/top/bottom faces -> 6 tris each)
  for (let i = 0; i < 6; i++) {
    const rz = lerp(tz0 + 0.95, tz1 - 0.95, i / 5);
    pushBox(trailerB, tx + 0.025, (ty0 + ty1) * 0.5, rz, 0.05, ty1 - ty0 - 0.14, 0.12, {
      right: false, top: false, bottom: false
    });
    pushBox(trailerB, -(tx + 0.025), (ty0 + ty1) * 0.5, rz, 0.05, ty1 - ty0 - 0.14, 0.12, {
      left: false, top: false, bottom: false
    });
  }

  // Bright emissive white headlights on front tractor fenders
  const headB = createGeoBuilder();
  pushBox(headB, 0.98, 1.12, 7.75, 0.28, 0.18, 0.10, { back: false, top: false, right: false });
  pushBox(headB, -0.98, 1.12, 7.75, 0.28, 0.18, 0.10, { back: false, top: false, left: false });

  // Iconic amber roof clearance lights (5 across tractor cab brow) + amber trailer side marker lights!
  const amberB = createGeoBuilder();
  const cabLightXs = [-0.76, -0.38, 0, 0.38, 0.76];
  for (let i = 0; i < cabLightXs.length; i++) {
    pushBox(amberB, cabLightXs[i], 3.44, 5.20, 0.14, 0.09, 0.06, {
      back: false, bottom: false, left: false, right: false
    });
  }
  const sideMarkerZs = [2.65, -2.50, -7.65];
  for (let i = 0; i < sideMarkerZs.length; i++) {
    const mz = sideMarkerZs[i];
    // Upper & lower amber marker LEDs along both trailer sides (crisp outward glowing face!)
    pushBox(amberB, tx + 0.03, 3.84, mz, 0.05, 0.10, 0.20, {
      right: false, bottom: false, top: false, front: false, back: false
    });
    pushBox(amberB, -(tx + 0.03), 3.84, mz, 0.05, 0.10, 0.20, {
      left: false, bottom: false, top: false, front: false, back: false
    });
    pushBox(amberB, tx + 0.03, 1.38, mz, 0.05, 0.10, 0.20, {
      right: false, bottom: false, top: false, front: false, back: false
    });
    pushBox(amberB, -(tx + 0.03), 1.38, mz, 0.05, 0.10, 0.20, {
      left: false, bottom: false, top: false, front: false, back: false
    });
  }

  // Red rear trailer brake lights + top 3-light DOT clearance bar
  const brakeB = createGeoBuilder();
  pushBox(brakeB, 0.92, 1.20, -8.19, 0.42, 0.18, 0.08, { front: false, top: false, right: false });
  pushBox(brakeB, -0.92, 1.20, -8.19, 0.42, 0.18, 0.08, { front: false, top: false, left: false });
  pushBox(brakeB, 0, 3.86, -8.19, 0.72, 0.10, 0.08, { front: false, top: false, left: false, right: false });

  return {
    body: finalizeBuilder(THREE, tractorB),
    trailer: finalizeBuilder(THREE, trailerB),
    glass: finalizeBuilder(THREE, glassB),
    trim: finalizeBuilder(THREE, trimB),
    chrome: finalizeBuilder(THREE, chromeB),
    headlights: finalizeBuilder(THREE, headB),
    amberMarkers: finalizeBuilder(THREE, amberB),
    brakeLights: finalizeBuilder(THREE, brakeB),
    wheelR: 0.50,
    halfLength: 8.20,
    halfWidth: 1.22,
    shadowSize: [3.00, 17.0],
    // 2 steer wheels + 4 tractor drive duals (8 tires) + 4 trailer tandem duals (8 tires) = 18 wheels!
    wheels: [
      { x: 1.06, y: 0.50, z: 6.95, side: 1, dual: false },
      { x: -1.06, y: 0.50, z: 6.95, side: -1, dual: false },
      { x: 0.96, y: 0.50, z: 2.85, side: 1, dual: true },
      { x: -0.96, y: 0.50, z: 2.85, side: -1, dual: true },
      { x: 0.96, y: 0.50, z: 1.65, side: 1, dual: true },
      { x: -0.96, y: 0.50, z: 1.65, side: -1, dual: true },
      { x: 0.96, y: 0.50, z: -5.55, side: 1, dual: true },
      { x: -0.96, y: 0.50, z: -5.55, side: -1, dual: true },
      { x: 0.96, y: 0.50, z: -6.75, side: 1, dual: true },
      { x: -0.96, y: 0.50, z: -6.75, side: -1, dual: true }
    ]
  };
}

// ============================================================================
// CLOSED FILLETED 2D CITY STREET LOOP BUILDER (ZERO KINKS, EXACT LANES!)
// ============================================================================

/**
 * Compiles a closed 2D waypoint loop [{ x, z, r? }, ...] into a C1-smooth arc-length
 * parameterized polyline with circular corner fillets so Phoenix vehicles carve smooth turns.
 */
function buildFilletedCityLoop(waypoints, defaultRadius = 3.8) {
  const n = waypoints.length;
  const pts = [];

  for (let i = 0; i < n; i++) {
    const prev = waypoints[(i - 1 + n) % n];
    const curr = waypoints[i];
    const next = waypoints[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1z = prev.z - curr.z;
    const len1 = Math.hypot(v1x, v1z) || 1;
    const v2x = next.x - curr.x;
    const v2z = next.z - curr.z;
    const len2 = Math.hypot(v2x, v2z) || 1;

    const u1x = v1x / len1;
    const u1z = v1z / len1;
    const u2x = v2x / len2;
    const u2z = v2z / len2;

    const dot = clamp(u1x * u2x + u1z * u2z, -0.999, 0.999);
    const angle = Math.acos(dot);
    const halfAng = angle * 0.5;
    const tanHalf = Math.tan(halfAng);

    const maxTrim = Math.min(len1, len2) * 0.46;
    const reqR = curr.r ?? defaultRadius;
    const trim = tanHalf > 1e-4 ? Math.min(reqR / tanHalf, maxTrim) : 0;

    if (trim < 0.25 || Math.abs(Math.PI - angle) < 0.05) {
      pts.push({ x: curr.x, z: curr.z, turn: 0 });
      continue;
    }

    const pStartX = curr.x + u1x * trim;
    const pStartZ = curr.z + u1z * trim;
    const pEndX = curr.x + u2x * trim;
    const pEndZ = curr.z + u2z * trim;

    // Sample smooth quadratic Bezier fillet along the corner (6 sub-segments)
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const omt = 1 - t;
      const qx = omt * omt * pStartX + 2 * omt * t * curr.x + t * t * pEndX;
      const qz = omt * omt * pStartZ + 2 * omt * t * curr.z + t * t * pEndZ;
      const turnWeight = Math.sin(t * Math.PI);
      pts.push({ x: qx, z: qz, turn: turnWeight });
    }
  }

  // Build cumulative arc-length LUT around closed loop
  const m = pts.length;
  const segs = [];
  let totalLen = 0;
  for (let i = 0; i < m; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % m];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    segs.push({
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      tx: dx / len,
      tz: dz / len,
      len,
      s0: totalLen,
      s1: totalLen + len,
      turn: Math.max(a.turn, b.turn)
    });
    totalLen += len;
  }

  function sampleAtDist(dist, out) {
    let s = dist % totalLen;
    if (s < 0) s += totalLen;

    // Binary search segment containing s
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (segs[mid].s1 < s) lo = mid + 1;
      else hi = mid;
    }
    const seg = segs[lo];
    const alpha = seg.len > 1e-5 ? clamp((s - seg.s0) / seg.len, 0, 1) : 0;
    out.x = seg.ax + (seg.bx - seg.ax) * alpha;
    out.z = seg.az + (seg.bz - seg.az) * alpha;
    // Smooth tangent interpolation across adjacent segments to prevent heading snap
    const nextSeg = segs[(lo + 1) % segs.length];
    const blend = alpha > 0.7 ? (alpha - 0.7) / 0.3 : 0;
    let tx = lerp(seg.tx, nextSeg.tx, blend * 0.5);
    let tz = lerp(seg.tz, nextSeg.tz, blend * 0.5);
    const tLen = Math.hypot(tx, tz) || 1;
    out.tx = tx / tLen;
    out.tz = tz / tLen;
    out.turn = seg.turn;
    return out;
  }

  return { totalLen, sampleAtDist };
}

// ============================================================================
// PRE-SAMPLED HIGHWAY SPLINE FRAME TABLE (O(1) ZERO-ALLOC LOOKUPS!)
// ============================================================================

function buildHighwayTable(THREE, world) {
  const totalMiles = Number(world?.totalMiles) > 0 ? Number(world.totalMiles) : 406.2;
  const roadWidth = Number(world?.roadWidth) > 0 ? Number(world.roadWidth) : 14.0;
  const spline = world?.spline || null;
  const samples = 960;
  const UP = new THREE.Vector3(0, 1, 0);

  let totalLen = 4840;
  if (spline && typeof spline.getLength === 'function') {
    const l = spline.getLength();
    if (Number.isFinite(l) && l > 10) totalLen = l;
  }

  const px = new Float32Array(samples + 1);
  const py = new Float32Array(samples + 1);
  const pz = new Float32Array(samples + 1);
  const tx = new Float32Array(samples + 1);
  const ty = new Float32Array(samples + 1);
  const tz = new Float32Array(samples + 1);
  const rx = new Float32Array(samples + 1);
  const rz = new Float32Array(samples + 1);

  const tmpR = new THREE.Vector3();

  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    let p;
    let t;
    let r;

    if (spline && typeof spline.getPointAt === 'function' && typeof spline.getTangentAt === 'function') {
      p = spline.getPointAt(u);
      t = spline.getTangentAt(u).normalize();
      r = tmpR.crossVectors(t, UP).normalize();
    } else if (typeof world?.getPointAtMile === 'function') {
      const f = world.getPointAtMile(u * totalMiles);
      p = f.pos;
      t = f.tangent;
      r = f.right;
    } else {
      // Defensive straight fallback if world is minimal in unit tests
      p = { x: u * totalLen, y: 7.0, z: 0 };
      t = { x: 1, y: 0, z: 0 };
      r = { x: 0, y: 0, z: 1 };
    }

    px[i] = Number.isFinite(p.x) ? p.x : 0;
    py[i] = Number.isFinite(p.y) ? p.y : 0;
    pz[i] = Number.isFinite(p.z) ? p.z : 0;
    tx[i] = Number.isFinite(t.x) ? t.x : 1;
    ty[i] = Number.isFinite(t.y) ? t.y : 0;
    tz[i] = Number.isFinite(t.z) ? t.z : 0;
    const rLen = Math.hypot(r.x, r.z) || 1;
    rx[i] = (Number.isFinite(r.x) ? r.x : 0) / rLen;
    rz[i] = (Number.isFinite(r.z) ? r.z : 1) / rLen;
  }

  function sampleAtU(u, out) {
    const uc = clamp(u, 0, 1);
    const fIdx = uc * samples;
    const i0 = Math.min(samples - 1, Math.floor(fIdx));
    const i1 = i0 + 1;
    const a = fIdx - i0;

    out.x = px[i0] + (px[i1] - px[i0]) * a;
    out.y = py[i0] + (py[i1] - py[i0]) * a;
    out.z = pz[i0] + (pz[i1] - pz[i0]) * a;

    let dtx = tx[i0] + (tx[i1] - tx[i0]) * a;
    let dty = ty[i0] + (ty[i1] - ty[i0]) * a;
    let dtz = tz[i0] + (tz[i1] - tz[i0]) * a;
    const tLen = Math.hypot(dtx, dty, dtz) || 1;
    out.tx = dtx / tLen;
    out.ty = dty / tLen;
    out.tz = dtz / tLen;

    let drx = rx[i0] + (rx[i1] - rx[i0]) * a;
    let drz = rz[i0] + (rz[i1] - rz[i0]) * a;
    const rLen = Math.hypot(drx, drz) || 1;
    out.rx = drx / rLen;
    out.rz = drz / rLen;
    return out;
  }

  function mileToU(mile) {
    if (typeof world?.getTFromMile === 'function') {
      const u = world.getTFromMile(mile);
      if (Number.isFinite(u)) return clamp(u, 0, 1);
    }
    return clamp(mile / totalMiles, 0, 1);
  }

  return { totalMiles, roadWidth, totalLen, sampleAtU, mileToU };
}

// ============================================================================
// MAIN EXPORT: createAITraffic(THREE, world, venues)
// ============================================================================

export function createAITraffic(THREE, world, venues) {
  const group = new THREE.Group();
  group.name = 'AITrafficSystem';

  const hwy = buildHighwayTable(THREE, world);
  const roadW = hwy.roadWidth;

  const hubOrigin = world?.phoenixHubOrigin
    ? {
        x: Number.isFinite(world.phoenixHubOrigin.x) ? world.phoenixHubOrigin.x : 4720,
        y: Number.isFinite(world.phoenixHubOrigin.y) ? world.phoenixHubOrigin.y : 14.0,
        z: Number.isFinite(world.phoenixHubOrigin.z) ? world.phoenixHubOrigin.z : -90
      }
    : { x: 4720, y: 14.0, z: -90 };

  const getGroundY = typeof world?.getGroundY === 'function'
    ? (x, z, fallbackY) => {
        const y = world.getGroundY(x, z);
        return Number.isFinite(y) ? y : fallbackY;
      }
    : (_x, _z, fallbackY) => fallbackY;

  // Track every resource for spotless dispose()
  const disposableGeos = [];
  const disposableMats = [];
  const disposableTexes = [];

  function trackGeo(g) {
    disposableGeos.push(g);
    return g;
  }
  function trackMat(m) {
    disposableMats.push(m);
    return m;
  }
  function trackTex(t) {
    disposableTexes.push(t);
    return t;
  }

  // --------------------------------------------------------------------------
  // 1. SHARED PBR MATERIALS & PROCEDURAL TEXTURES
  // --------------------------------------------------------------------------
  const PaintMatClass = typeof THREE.MeshPhysicalMaterial === 'function'
    ? THREE.MeshPhysicalMaterial
    : THREE.MeshStandardMaterial;

  function makePaintMat(hex, metalness = 0.36, roughness = 0.24, clearcoat = 0.82) {
    const opts = {
      color: hex,
      metalness,
      roughness,
      envMapIntensity: 0.92
    };
    if (PaintMatClass === THREE.MeshPhysicalMaterial) {
      opts.clearcoat = clearcoat;
      opts.clearcoatRoughness = 0.14;
    }
    return trackMat(new PaintMatClass(opts));
  }

  // Realistic Southwest fleet clearcoat/metallic palette
  const fleetPaints = [
    makePaintMat(0xecebe6, 0.20, 0.24, 0.86), // Pearl White
    makePaintMat(0xb2b9c2, 0.56, 0.22, 0.84), // Sonic Silver Metallic
    makePaintMat(0x414852, 0.50, 0.25, 0.80), // Magnetic Charcoal
    makePaintMat(0x1b2028, 0.44, 0.24, 0.88), // Midnight Obsidian
    makePaintMat(0x1f4978, 0.46, 0.24, 0.84), // Deep Pacific Blue
    makePaintMat(0xc3ab8a, 0.34, 0.28, 0.78), // Desert Sand Metallic
    makePaintMat(0xa12326, 0.38, 0.24, 0.86), // Sunset Crimson
    makePaintMat(0x6c4c3a, 0.42, 0.27, 0.78), // Mesa Bronze
    makePaintMat(0x205a55, 0.44, 0.25, 0.82), // Sonoran Teal
    makePaintMat(0xb78834, 0.42, 0.26, 0.80)  // Canyon Gold
  ];

  const vanWhitePaint = makePaintMat(0xf1f2ef, 0.12, 0.32, 0.65);

  const semiTractorPaints = [
    makePaintMat(0x9c1b20, 0.38, 0.24, 0.86), // Classic Freight Crimson
    makePaintMat(0x193f73, 0.42, 0.24, 0.84), // Interstate Cobalt
    makePaintMat(0xebeae4, 0.18, 0.26, 0.80), // Fleet Glacier White
    makePaintMat(0x1e523a, 0.40, 0.25, 0.82), // Pine Freight Green
    makePaintMat(0x272b33, 0.46, 0.23, 0.86), // Midnight Peterbilt Black
    makePaintMat(0xa85224, 0.44, 0.25, 0.82)  // Arizona Copper Metallic
  ];

  // Ribbed freight trailer materials (3 subtle Southwest livery variants)
  const trailerTex1 = trackTex(createTrailerRibTexture(THREE, '#1e5484', '#d88228'));
  const trailerTex2 = trackTex(createTrailerRibTexture(THREE, '#8e2422', '#e0a43a'));
  const trailerTex3 = trackTex(createTrailerRibTexture(THREE, '#285a46', '#c89e48'));
  const trailerMats = [trailerTex1, trailerTex2, trailerTex3].map((tex) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        color: 0xffffff,
        metalness: 0.36,
        roughness: 0.42
      })
    )
  );

  // Dark tinted reflective automotive glass
  const glassOpts = {
    color: 0x101924,
    metalness: 0.28,
    roughness: 0.08,
    envMapIntensity: 1.25
  };
  if (PaintMatClass === THREE.MeshPhysicalMaterial) {
    glassOpts.clearcoat = 1.0;
    glassOpts.clearcoatRoughness = 0.06;
  }
  const glassMat = trackMat(new PaintMatClass(glassOpts));

  const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.78, metalness: 0.14 }));
  const chromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.18, metalness: 0.90 }));
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.88, metalness: 0.06 }));
  const alloyRimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbcc4ce, roughness: 0.26, metalness: 0.84 }));
  const semiRimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4dbe3, roughness: 0.20, metalness: 0.88 }));

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff8e8,
      emissive: 0xfff2cc,
      emissiveIntensity: 1.85,
      roughness: 0.15,
      metalness: 0.1
    })
  );

  const amberMarkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb326,
      emissive: 0xff8c00,
      emissiveIntensity: 1.75,
      roughness: 0.22,
      metalness: 0.1
    })
  );

  // 5 shared stepped red taillight / brake-light materials (zero per-car material clones!)
  // Index 0 = cruising taillight, 1..4 = progressive bright braking glow (blooms crisply under HDR!)
  const brakeDayIntensities = [0.62, 1.45, 2.50, 3.65, 4.90];
  const brakeNightIntensities = [1.25, 2.05, 3.10, 4.25, 5.40];
  const brakeMats = brakeDayIntensities.map((intensity, idx) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: idx === 0 ? 0x8f1210 : 0xff281c,
        emissive: 0xff160e,
        emissiveIntensity: intensity,
        roughness: 0.20,
        metalness: 0.12
      })
    )
  );

  const shadowTex = trackTex(createContactShadowTexture(THREE));
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  const shadowPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  shadowPlaneGeo.rotateX(-Math.PI * 0.5);

  // --------------------------------------------------------------------------
  // 2. SHARED VEHICLE TEMPLATES & SPINNING WHEEL GEOMETRIES
  // --------------------------------------------------------------------------
  const templates = {
    sedan: buildSedanTemplates(THREE),
    suv: buildSUVTemplates(THREE),
    pickup: buildPickupTemplates(THREE),
    van: buildDeliveryVanTemplates(THREE),
    semi: buildSemiTruckTemplates(THREE)
  };

  Object.values(templates).forEach((tpl) => {
    trackGeo(tpl.body);
    if (tpl.trailer) trackGeo(tpl.trailer);
    trackGeo(tpl.glass);
    trackGeo(tpl.trim);
    trackGeo(tpl.chrome);
    trackGeo(tpl.headlights);
    if (tpl.amberMarkers) trackGeo(tpl.amberMarkers);
    trackGeo(tpl.brakeLights);
  });

  // Shared spinning wheel geometries per archetype (left & right hub orientations)
  const wheelGeos = {
    sedan: {
      L: trackGeo(buildSingleWheelGeo(THREE, 0.33, 0.22, 1)),
      R: trackGeo(buildSingleWheelGeo(THREE, 0.33, 0.22, -1))
    },
    suv: {
      L: trackGeo(buildSingleWheelGeo(THREE, 0.37, 0.25, 1)),
      R: trackGeo(buildSingleWheelGeo(THREE, 0.37, 0.25, -1))
    },
    pickup: {
      L: trackGeo(buildSingleWheelGeo(THREE, 0.39, 0.27, 1)),
      R: trackGeo(buildSingleWheelGeo(THREE, 0.39, 0.27, -1))
    },
    van: {
      L: trackGeo(buildSingleWheelGeo(THREE, 0.37, 0.24, 1)),
      R: trackGeo(buildSingleWheelGeo(THREE, 0.37, 0.24, -1))
    },
    semi: {
      L: trackGeo(buildSingleWheelGeo(THREE, 0.50, 0.29, 1)),
      R: trackGeo(buildSingleWheelGeo(THREE, 0.50, 0.29, -1)),
      dualL: trackGeo(buildDualWheelGeo(THREE, 0.50, 0.26, 0.08, 1)),
      dualR: trackGeo(buildDualWheelGeo(THREE, 0.50, 0.26, 0.08, -1))
    }
  };

  const carWheelMats = [tireMat, alloyRimMat];
  const semiWheelMats = [tireMat, semiRimMat];

  // --------------------------------------------------------------------------
  // 3. VEHICLE FACTORY (LOW DRAW CALLS, ZERO DUPLICATED GEOMETRIES)
  // --------------------------------------------------------------------------
  function buildVehicleMesh(type, paintIndex, trailerIndex = 0) {
    const tpl = templates[type];
    const root = new THREE.Group();
    root.rotation.order = 'YXZ';

    let paintMat;
    if (type === 'van') {
      paintMat = vanWhitePaint;
    } else if (type === 'semi') {
      paintMat = semiTractorPaints[paintIndex % semiTractorPaints.length];
    } else {
      paintMat = fleetPaints[paintIndex % fleetPaints.length];
    }

    const bodyMesh = new THREE.Mesh(tpl.body, paintMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    root.add(bodyMesh);

    if (tpl.trailer) {
      const trailerMesh = new THREE.Mesh(tpl.trailer, trailerMats[trailerIndex % trailerMats.length]);
      trailerMesh.castShadow = true;
      trailerMesh.receiveShadow = true;
      root.add(trailerMesh);
    }

    const glassMesh = new THREE.Mesh(tpl.glass, glassMat);
    root.add(glassMesh);

    const trimMesh = new THREE.Mesh(tpl.trim, trimMat);
    root.add(trimMesh);

    const chromeMesh = new THREE.Mesh(tpl.chrome, chromeMat);
    root.add(chromeMesh);

    const headMesh = new THREE.Mesh(tpl.headlights, headlightMat);
    root.add(headMesh);

    if (tpl.amberMarkers) {
      const amberMesh = new THREE.Mesh(tpl.amberMarkers, amberMarkerMat);
      root.add(amberMesh);
    }

    const brakeMesh = new THREE.Mesh(tpl.brakeLights, brakeMats[0]);
    root.add(brakeMesh);

    const shadowMesh = new THREE.Mesh(shadowPlaneGeo, shadowMat);
    shadowMesh.scale.set(tpl.shadowSize[0], 1, tpl.shadowSize[1]);
    shadowMesh.position.y = 0.032;
    root.add(shadowMesh);

    const wSet = wheelGeos[type];
    const wMats = type === 'semi' ? semiWheelMats : carWheelMats;
    const wheelMeshes = [];
    for (let i = 0; i < tpl.wheels.length; i++) {
      const wd = tpl.wheels[i];
      let geo;
      if (wd.dual) {
        geo = wd.side > 0 ? wSet.dualL : wSet.dualR;
      } else {
        geo = wd.side > 0 ? wSet.L : wSet.R;
      }
      const wm = new THREE.Mesh(geo, wMats);
      wm.position.set(wd.x, wd.y, wd.z);
      root.add(wm);
      wheelMeshes.push(wm);
    }

    return {
      root,
      brakeMesh,
      wheelMeshes,
      wheelR: tpl.wheelR,
      halfLength: tpl.halfLength,
      halfWidth: tpl.halfWidth
    };
  }

  // --------------------------------------------------------------------------
  // 4. POPULATE 34 HIGHWAY VEHICLES ACROSS 3 ROUTE ZONES
  // --------------------------------------------------------------------------
  const vehicles = [];
  const highwayVehicles = [];
  const cityVehicles = [];

  // Multi-lane offsets calibrated to world.roadWidth (14m -> fog lines at ±5.91m):
  //   Inner fast lane: ±0.145 * roadW (±2.03m)
  //   Outer cruise/truck lane: ±0.325 * roadW (±4.55m)
  const INNER_LANE = roadW * 0.145;
  const OUTER_LANE = roadW * 0.325;

  const highwaySpecs = [
    // ZONE A: Studio City US-101 / SR-134 -> Inland Empire -> San Gorgonio Pass (Mi 1.5 .. 116.0) — 12 vehicles
    // Eastbound (dir = +1)
    { id: 'hwy_la_eb_01', zone: 'la', type: 'sedan', dir: 1, lane: 0, mile: 3.2, minM: 1.5, maxM: 116.0, mph: 68, paint: 1 },
    { id: 'hwy_la_eb_02', zone: 'la', type: 'suv', dir: 1, lane: 1, mile: 12.8, minM: 1.5, maxM: 116.0, mph: 60, paint: 0 },
    { id: 'hwy_la_eb_03', zone: 'la', type: 'van', dir: 1, lane: 1, mile: 31.0, minM: 1.5, maxM: 116.0, mph: 58, paint: 0 },
    { id: 'hwy_la_eb_04', zone: 'la', type: 'pickup', dir: 1, lane: 1, mile: 52.5, minM: 1.5, maxM: 116.0, mph: 63, paint: 2 },
    { id: 'hwy_la_eb_05', zone: 'la', type: 'sedan', dir: 1, lane: 0, mile: 74.0, minM: 1.5, maxM: 116.0, mph: 72, paint: 4 },
    { id: 'hwy_la_eb_06', zone: 'la', type: 'suv', dir: 1, lane: 1, mile: 97.5, minM: 1.5, maxM: 116.0, mph: 62, paint: 6 },
    // Westbound (dir = -1)
    { id: 'hwy_la_wb_01', zone: 'la', type: 'sedan', dir: -1, lane: 0, mile: 6.4, minM: 1.5, maxM: 116.0, mph: 70, paint: 3 },
    { id: 'hwy_la_wb_02', zone: 'la', type: 'van', dir: -1, lane: 1, mile: 21.5, minM: 1.5, maxM: 116.0, mph: 59, paint: 0 },
    { id: 'hwy_la_wb_03', zone: 'la', type: 'suv', dir: -1, lane: 0, mile: 41.0, minM: 1.5, maxM: 116.0, mph: 67, paint: 5 },
    { id: 'hwy_la_wb_04', zone: 'la', type: 'semi', dir: -1, lane: 1, mile: 64.0, minM: 1.5, maxM: 116.0, mph: 56, paint: 1, trailer: 0 },
    { id: 'hwy_la_wb_05', zone: 'la', type: 'pickup', dir: -1, lane: 1, mile: 85.0, minM: 1.5, maxM: 116.0, mph: 64, paint: 7 },
    { id: 'hwy_la_wb_06', zone: 'la', type: 'sedan', dir: -1, lane: 0, mile: 105.0, minM: 1.5, maxM: 116.0, mph: 71, paint: 8 },

    // ZONE B: I-10 Palm Desert / Coachella / Mojave / Colorado River / Quartzsite (Mi 116.0 .. 272.0) — 12 vehicles
    // Eastbound (dir = +1)
    { id: 'hwy_i10_eb_01', zone: 'i10', type: 'semi', dir: 1, lane: 1, mile: 124.0, minM: 116.0, maxM: 272.0, mph: 58, paint: 0, trailer: 1 },
    { id: 'hwy_i10_eb_02', zone: 'i10', type: 'sedan', dir: 1, lane: 0, mile: 147.0, minM: 116.0, maxM: 272.0, mph: 74, paint: 1 },
    { id: 'hwy_i10_eb_03', zone: 'i10', type: 'suv', dir: 1, lane: 0, mile: 174.0, minM: 116.0, maxM: 272.0, mph: 70, paint: 9 },
    { id: 'hwy_i10_eb_04', zone: 'i10', type: 'van', dir: 1, lane: 1, mile: 201.0, minM: 116.0, maxM: 272.0, mph: 62, paint: 0 },
    { id: 'hwy_i10_eb_05', zone: 'i10', type: 'semi', dir: 1, lane: 1, mile: 230.0, minM: 116.0, maxM: 272.0, mph: 57, paint: 2, trailer: 2 },
    { id: 'hwy_i10_eb_06', zone: 'i10', type: 'pickup', dir: 1, lane: 1, mile: 256.0, minM: 116.0, maxM: 272.0, mph: 65, paint: 4 },
    // Westbound (dir = -1)
    { id: 'hwy_i10_wb_01', zone: 'i10', type: 'sedan', dir: -1, lane: 0, mile: 132.0, minM: 116.0, maxM: 272.0, mph: 73, paint: 0 },
    { id: 'hwy_i10_wb_02', zone: 'i10', type: 'semi', dir: -1, lane: 1, mile: 158.0, minM: 116.0, maxM: 272.0, mph: 58, paint: 3, trailer: 0 },
    { id: 'hwy_i10_wb_03', zone: 'i10', type: 'pickup', dir: -1, lane: 1, mile: 185.0, minM: 116.0, maxM: 272.0, mph: 66, paint: 5 },
    { id: 'hwy_i10_wb_04', zone: 'i10', type: 'suv', dir: -1, lane: 0, mile: 213.0, minM: 116.0, maxM: 272.0, mph: 71, paint: 2 },
    { id: 'hwy_i10_wb_05', zone: 'i10', type: 'semi', dir: -1, lane: 1, mile: 241.0, minM: 116.0, maxM: 272.0, mph: 59, paint: 4, trailer: 1 },
    { id: 'hwy_i10_wb_06', zone: 'i10', type: 'sedan', dir: -1, lane: 0, mile: 265.0, minM: 116.0, maxM: 272.0, mph: 72, paint: 6 },

    // ZONE C: Scenic US-60 Brenda -> Aguila -> Wickenburg -> Phoenix Valley Entry (Mi 272.0 .. 390.0) — 10 vehicles
    // Eastbound (dir = +1)
    { id: 'hwy_us60_eb_01', zone: 'us60', type: 'pickup', dir: 1, lane: 1, mile: 282.0, minM: 272.0, maxM: 390.0, mph: 64, paint: 7 },
    { id: 'hwy_us60_eb_02', zone: 'us60', type: 'semi', dir: 1, lane: 1, mile: 306.0, minM: 272.0, maxM: 390.0, mph: 56, paint: 5, trailer: 2 },
    { id: 'hwy_us60_eb_03', zone: 'us60', type: 'sedan', dir: 1, lane: 0, mile: 332.0, minM: 272.0, maxM: 390.0, mph: 69, paint: 8 },
    { id: 'hwy_us60_eb_04', zone: 'us60', type: 'suv', dir: 1, lane: 0, mile: 356.0, minM: 272.0, maxM: 390.0, mph: 66, paint: 1 },
    { id: 'hwy_us60_eb_05', zone: 'us60', type: 'van', dir: 1, lane: 1, mile: 378.0, minM: 272.0, maxM: 390.0, mph: 60, paint: 0 },
    // Westbound (dir = -1)
    { id: 'hwy_us60_wb_01', zone: 'us60', type: 'sedan', dir: -1, lane: 0, mile: 290.0, minM: 272.0, maxM: 390.0, mph: 68, paint: 3 },
    { id: 'hwy_us60_wb_02', zone: 'us60', type: 'suv', dir: -1, lane: 0, mile: 316.0, minM: 272.0, maxM: 390.0, mph: 65, paint: 0 },
    { id: 'hwy_us60_wb_03', zone: 'us60', type: 'semi', dir: -1, lane: 1, mile: 342.0, minM: 272.0, maxM: 390.0, mph: 55, paint: 0, trailer: 0 },
    { id: 'hwy_us60_wb_04', zone: 'us60', type: 'pickup', dir: -1, lane: 1, mile: 364.0, minM: 272.0, maxM: 390.0, mph: 63, paint: 9 },
    { id: 'hwy_us60_wb_05', zone: 'us60', type: 'sedan', dir: -1, lane: 0, mile: 384.0, minM: 272.0, maxM: 390.0, mph: 67, paint: 4 }
  ];

  for (let i = 0; i < highwaySpecs.length; i++) {
    const sp = highwaySpecs[i];
    const built = buildVehicleMesh(sp.type, sp.paint, sp.trailer || 0);
    built.root.name = sp.id;
    group.add(built.root);

    const baseLane = sp.dir * (sp.lane === 0 ? INNER_LANE : OUTER_LANE);
    const cruiseMps = sp.mph * MPH_TO_MPS;
    const minU = hwy.mileToU(sp.minM);
    const maxU = hwy.mileToU(sp.maxM);
    const startU = hwy.mileToU(sp.mile);

    const v = {
      id: sp.id,
      kind: 'highway',
      zone: sp.zone,
      type: sp.type,
      isSemi: sp.type === 'semi',
      dir: sp.dir,
      laneIdx: sp.lane,
      baseLaneOffset: baseLane,
      yieldOffset: 0,
      u: startU,
      minU,
      maxU,
      cruiseSpeed: cruiseMps,
      speed: cruiseMps,
      heading: sp.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
      pitch: 0,
      brakeLevel: 0,
      brakeIntensity: 0,
      wheelSpin: (i * 1.13) % (Math.PI * 2),
      visible: true,
      pos: { x: 0, y: 0, z: 0 },
      vel: { x: 0, y: 0, z: 0 },
      fwd: { x: sp.dir, y: 0, z: 0 },
      right: { x: 0, y: 0, z: sp.dir },
      root: built.root,
      brakeMesh: built.brakeMesh,
      wheelMeshes: built.wheelMeshes,
      wheelR: built.wheelR,
      halfLength: built.halfLength,
      halfWidth: built.halfWidth,
      stopTimer: 0
    };
    vehicles.push(v);
    highwayVehicles.push(v);
  }

  // --------------------------------------------------------------------------
  // 5. POPULATE 16 PHOENIX DOWNTOWN CITY VEHICLES ON REAL PAINTED STREETS
  //    (N Central Ave, E Washington St, E Jefferson St, SR-51 North + Polk/3rd/1st)
  // --------------------------------------------------------------------------
  // Every waypoint is in Phoenix hub-local coordinates matching venues-3d.js street grid!
  const cityLoops = {
    // Loop 1: Downtown Core Clockwise — N Central Ave NB (east of light rail) -> E Polk EB -> N 3rd SB -> E Jefferson WB
    coreCW: buildFilletedCityLoop(
      [
        { x: 2.95, z: 27.45, r: 4.0 },
        { x: 2.95, z: -49.45, r: 4.0 },
        { x: 49.35, z: -49.45, r: 4.0 },
        { x: 49.35, z: 27.45, r: 4.0 }
      ],
      4.0
    ),
    // Loop 2: Downtown Core Counter-Clockwise — N Central Ave SB (west of light rail) -> E Jefferson EB -> N 3rd NB -> E Polk WB
    coreCCW: buildFilletedCityLoop(
      [
        { x: -2.95, z: -54.55, r: 4.2 },
        { x: -2.95, z: 32.55, r: 4.2 },
        { x: 54.65, z: 32.55, r: 4.2 },
        { x: 54.65, z: -54.55, r: 4.2 }
      ],
      4.2
    ),
    // Loop 3A: E Washington St East Corridor (out toward 44th St / HIE & back past PCC & N Central Ave!)
    washingtonEast: buildFilletedCityLoop(
      [
        { x: 2.95, z: -2.65, r: 3.6 },
        { x: 2.95, z: -49.45, r: 4.0 },
        { x: 49.35, z: -49.45, r: 4.0 },
        { x: 49.35, z: 2.65, r: 3.6 },
        { x: 106.0, z: 2.65, r: 2.55 },
        { x: 106.0, z: -2.65, r: 2.55 }
      ],
      3.6
    ),
    // Loop 3B: E Washington St Central & E/W Jefferson St Loop (across Arrival Compass & past Arena + Nightlife!)
    washingtonSouth: buildFilletedCityLoop(
      [
        { x: -44.5, z: 2.65, r: 3.6 },
        { x: 49.35, z: 2.65, r: 3.6 },
        { x: 49.35, z: 27.45, r: 3.6 },
        { x: -44.5, z: 27.45, r: 3.6 }
      ],
      3.6
    ),
    // Loop 4: SR-51 North / N 3rd St Boulevard (under SR-51 NORTH gantry up toward Sonesta Camelback & back!)
    sr51North: buildFilletedCityLoop(
      [
        { x: 54.65, z: 55.0, r: 2.55 },
        { x: 54.65, z: -106.0, r: 2.55 },
        { x: 49.35, z: -106.0, r: 2.55 },
        { x: 49.35, z: 55.0, r: 2.55 }
      ],
      2.55
    )
  };

  const citySpecs = [
    // N Central Ave / E Polk / N 3rd / E Jefferson (CW, 4 vehicles)
    { id: 'city_central_cw_01', loopKey: 'coreCW', frac: 0.05, type: 'sedan', mph: 27, paint: 0 },
    { id: 'city_central_cw_02', loopKey: 'coreCW', frac: 0.30, type: 'suv', mph: 26, paint: 4 },
    { id: 'city_central_cw_03', loopKey: 'coreCW', frac: 0.55, type: 'van', mph: 24, paint: 0 },
    { id: 'city_central_cw_04', loopKey: 'coreCW', frac: 0.80, type: 'sedan', mph: 28, paint: 6 },

    // N Central Ave / E Jefferson / N 3rd / E Polk (CCW, 4 vehicles)
    { id: 'city_central_ccw_01', loopKey: 'coreCCW', frac: 0.10, type: 'sedan', mph: 27, paint: 1 },
    { id: 'city_central_ccw_02', loopKey: 'coreCCW', frac: 0.35, type: 'pickup', mph: 25, paint: 2 },
    { id: 'city_central_ccw_03', loopKey: 'coreCCW', frac: 0.60, type: 'suv', mph: 26, paint: 5 },
    { id: 'city_central_ccw_04', loopKey: 'coreCCW', frac: 0.85, type: 'sedan', mph: 28, paint: 3 },

    // E Washington St East & Central + E Jefferson St (4 vehicles)
    { id: 'city_wash_e_01', loopKey: 'washingtonEast', frac: 0.15, type: 'sedan', mph: 30, paint: 8 },
    { id: 'city_wash_e_02', loopKey: 'washingtonEast', frac: 0.65, type: 'suv', mph: 29, paint: 9 },
    { id: 'city_wash_s_01', loopKey: 'washingtonSouth', frac: 0.12, type: 'sedan', mph: 26, paint: 7 },
    { id: 'city_wash_s_02', loopKey: 'washingtonSouth', frac: 0.62, type: 'pickup', mph: 25, paint: 0 },

    // SR-51 North / N 3rd St Boulevard (4 vehicles)
    { id: 'city_sr51_01', loopKey: 'sr51North', frac: 0.08, type: 'sedan', mph: 35, paint: 1 },
    { id: 'city_sr51_02', loopKey: 'sr51North', frac: 0.33, type: 'suv', mph: 34, paint: 3 },
    { id: 'city_sr51_03', loopKey: 'sr51North', frac: 0.58, type: 'van', mph: 31, paint: 0 },
    { id: 'city_sr51_04', loopKey: 'sr51North', frac: 0.83, type: 'sedan', mph: 36, paint: 4 }
  ];

  for (let i = 0; i < citySpecs.length; i++) {
    const sp = citySpecs[i];
    const loop = cityLoops[sp.loopKey];
    const built = buildVehicleMesh(sp.type, sp.paint, 0);
    built.root.name = sp.id;
    group.add(built.root);

    const cruiseMps = sp.mph * MPH_TO_MPS;
    const v = {
      id: sp.id,
      kind: 'city',
      loopKey: sp.loopKey,
      loop,
      type: sp.type,
      isSemi: false,
      sDist: sp.frac * loop.totalLen,
      cruiseSpeed: cruiseMps,
      speed: cruiseMps,
      heading: 0,
      pitch: 0,
      brakeLevel: 0,
      brakeIntensity: 0,
      wheelSpin: (i * 0.91) % (Math.PI * 2),
      visible: true,
      pos: { x: hubOrigin.x, y: hubOrigin.y, z: hubOrigin.z },
      vel: { x: 0, y: 0, z: 0 },
      fwd: { x: 0, y: 0, z: 1 },
      right: { x: -1, y: 0, z: 0 },
      root: built.root,
      brakeMesh: built.brakeMesh,
      wheelMeshes: built.wheelMeshes,
      wheelR: built.wheelR,
      halfLength: built.halfLength,
      halfWidth: built.halfWidth,
      stopTimer: 0
    };
    vehicles.push(v);
    cityVehicles.push(v);
  }

  // --------------------------------------------------------------------------
  // 6. PRE-ALLOCATED SCRATCH OBJECTS (ZERO PER-FRAME HEAP ALLOCATIONS!)
  // --------------------------------------------------------------------------
  const scratchFrame = { x: 0, y: 0, z: 0, tx: 1, ty: 0, tz: 0, rx: 0, rz: 1 };
  const scratchCity = { x: 0, z: 0, tx: 0, tz: 1, turn: 0 };

  const playerInfo = {
    valid: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    fx: 1,
    fz: 0,
    hasHeading: false,
    heading: Math.PI * 0.5,
    speedMps: 0
  };
  const prevPlayerPos = { valid: false, x: 0, y: 0, z: 0 };

  // Pre-allocated return envelope for getNearestPassingCar (copied into clean plain object on hit)
  const listenerScratch = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    rz: 1
  };

  let isNightCache = false;
  let disposed = false;

  function parseTruckState(truckState, dt) {
    playerInfo.valid = false;
    if (!truckState || typeof truckState !== 'object') {
      prevPlayerPos.valid = false;
      return;
    }

    // Defensive extraction supporting THREE.Vector3, { pos }, { position }, { truckX, truckZ }, { x, y, z }
    let px;
    let py;
    let pz;
    if (truckState.position && Number.isFinite(truckState.position.x)) {
      px = truckState.position.x;
      py = Number.isFinite(truckState.position.y) ? truckState.position.y : 0;
      pz = Number.isFinite(truckState.position.z) ? truckState.position.z : 0;
    } else if (truckState.pos && Number.isFinite(truckState.pos.x)) {
      px = truckState.pos.x;
      py = Number.isFinite(truckState.pos.y) ? truckState.pos.y : 0;
      pz = Number.isFinite(truckState.pos.z) ? truckState.pos.z : 0;
    } else if (Number.isFinite(truckState.truckX) && Number.isFinite(truckState.truckZ)) {
      px = truckState.truckX;
      py = Number.isFinite(truckState.truckY) ? truckState.truckY : 0;
      pz = truckState.truckZ;
    } else if (Number.isFinite(truckState.x) && Number.isFinite(truckState.z)) {
      px = truckState.x;
      py = Number.isFinite(truckState.y) ? truckState.y : 0;
      pz = truckState.z;
    } else {
      prevPlayerPos.valid = false;
      return;
    }

    playerInfo.valid = true;
    playerInfo.x = px;
    playerInfo.y = py;
    playerInfo.z = pz;

    // Heading (0 = +Z South, PI/2 = +X East, matching game-engine.js)
    const rawHeading = Number.isFinite(truckState.heading)
      ? truckState.heading
      : Number.isFinite(truckState.truckHeading)
        ? truckState.truckHeading
        : null;

    let hasVel = false;
    const velObj = truckState.velocity || truckState.vel || null;
    if (velObj && Number.isFinite(velObj.x) && Number.isFinite(velObj.z)) {
      playerInfo.vx = velObj.x;
      playerInfo.vy = Number.isFinite(velObj.y) ? velObj.y : 0;
      playerInfo.vz = velObj.z;
      playerInfo.speedMps = Math.hypot(playerInfo.vx, playerInfo.vz);
      hasVel = true;
    } else if (Number.isFinite(truckState.speedMps) || Number.isFinite(truckState.speedMph)) {
      const sp = Number.isFinite(truckState.speedMps)
        ? truckState.speedMps
        : truckState.speedMph * MPH_TO_MPS;
      playerInfo.speedMps = Math.abs(sp);
      if (rawHeading !== null) {
        playerInfo.vx = Math.sin(rawHeading) * sp;
        playerInfo.vy = 0;
        playerInfo.vz = Math.cos(rawHeading) * sp;
        hasVel = true;
      }
    }

    if (!hasVel && prevPlayerPos.valid && dt > 1e-4) {
      const dx = px - prevPlayerPos.x;
      const dy = py - prevPlayerPos.y;
      const dz = pz - prevPlayerPos.z;
      const dist = Math.hypot(dx, dz);
      // Guard against fast-travel teleports producing huge artificial velocity spikes
      if (dist < 120 * dt + 6) {
        playerInfo.vx = dx / dt;
        playerInfo.vy = dy / dt;
        playerInfo.vz = dz / dt;
        playerInfo.speedMps = dist / dt;
      } else {
        playerInfo.vx = 0;
        playerInfo.vy = 0;
        playerInfo.vz = 0;
        playerInfo.speedMps = 0;
      }
    } else if (!hasVel) {
      playerInfo.vx = 0;
      playerInfo.vy = 0;
      playerInfo.vz = 0;
      playerInfo.speedMps = 0;
    }

    if (rawHeading !== null) {
      playerInfo.hasHeading = true;
      playerInfo.heading = rawHeading;
      playerInfo.fx = Math.sin(rawHeading);
      playerInfo.fz = Math.cos(rawHeading);
    } else if (playerInfo.speedMps > 0.5) {
      playerInfo.hasHeading = true;
      playerInfo.fx = playerInfo.vx / playerInfo.speedMps;
      playerInfo.fz = playerInfo.vz / playerInfo.speedMps;
      playerInfo.heading = Math.atan2(playerInfo.fx, playerInfo.fz);
    } else {
      playerInfo.hasHeading = false;
    }

    prevPlayerPos.valid = true;
    prevPlayerPos.x = px;
    prevPlayerPos.y = py;
    prevPlayerPos.z = pz;
  }

  function syncNightEmissives() {
    const night = Boolean(world?.isNight);
    if (night === isNightCache) return;
    isNightCache = night;
    headlightMat.emissiveIntensity = night ? 3.25 : 1.85;
    amberMarkerMat.emissiveIntensity = night ? 2.85 : 1.75;
    const arr = night ? brakeNightIntensities : brakeDayIntensities;
    for (let i = 0; i < brakeMats.length; i++) {
      brakeMats[i].emissiveIntensity = arr[i];
    }
  }

  function applyBrakeMaterial(v) {
    const b = clamp(v.brakeIntensity, 0, 1);
    const level = b < 0.08 ? 0 : b < 0.30 ? 1 : b < 0.55 ? 2 : b < 0.80 ? 3 : 4;
    if (level !== v.brakeLevel) {
      v.brakeLevel = level;
      v.brakeMesh.material = brakeMats[level];
    }
  }

  /**
   * Computes exact highway world position/orientation for vehicle v at current v.u.
   */
  function evaluateHighwayPose(v, computeGroundAndPitch) {
    hwy.sampleAtU(v.u, scratchFrame);
    const lat = v.baseLaneOffset + v.yieldOffset;
    const wx = scratchFrame.x + scratchFrame.rx * lat;
    const wz = scratchFrame.z + scratchFrame.rz * lat;

    let wy = scratchFrame.y;
    if (computeGroundAndPitch) {
      wy = getGroundY(wx, wz, scratchFrame.y);
    }

    const dir = v.dir;
    const fx = scratchFrame.tx * dir;
    const fy = scratchFrame.ty * dir;
    const fz = scratchFrame.tz * dir;
    const hLen = Math.hypot(fx, fz) || 1;
    const hfx = fx / hLen;
    const hfz = fz / hLen;

    v.pos.x = wx;
    v.pos.y = wy;
    v.pos.z = wz;
    v.root.position.set(wx, wy, wz);

    v.fwd.x = hfx;
    v.fwd.y = fy;
    v.fwd.z = hfz;
    // Vehicle right vector in XZ: fwd x UP = (-hfz, 0, hfx)
    v.right.x = -hfz;
    v.right.y = 0;
    v.right.z = hfx;

    v.vel.x = fx * v.speed;
    v.vel.y = fy * v.speed;
    v.vel.z = fz * v.speed;

    if (computeGroundAndPitch) {
      v.heading = Math.atan2(hfx, hfz);
      v.pitch = Math.asin(clamp(fy, -0.35, 0.35));
      v.root.rotation.set(-v.pitch, v.heading, 0);
    }
  }

  /**
   * Computes exact Phoenix city street world position/orientation for vehicle v at current v.sDist.
   */
  function evaluateCityPose(v, computeTransform) {
    v.loop.sampleAtDist(v.sDist, scratchCity);
    const wx = hubOrigin.x + scratchCity.x;
    const wz = hubOrigin.z + scratchCity.z;
    const wy = getGroundY(wx, wz, hubOrigin.y) + 0.026;

    const fx = scratchCity.tx;
    const fz = scratchCity.tz;

    v.pos.x = wx;
    v.pos.y = wy;
    v.pos.z = wz;
    v.root.position.set(wx, wy, wz);

    v.fwd.x = fx;
    v.fwd.y = 0;
    v.fwd.z = fz;
    v.right.x = -fz;
    v.right.y = 0;
    v.right.z = fx;

    v.vel.x = fx * v.speed;
    v.vel.y = 0;
    v.vel.z = fz * v.speed;

    if (computeTransform) {
      v.heading = Math.atan2(fx, fz);
      v.pitch = 0;
      v.root.rotation.set(0, v.heading, 0);
    }
    return scratchCity.turn;
  }

  // Initial placement so every vehicle has valid world coordinates immediately on frame 0!
  for (let i = 0; i < highwayVehicles.length; i++) {
    evaluateHighwayPose(highwayVehicles[i], true);
  }
  for (let i = 0; i < cityVehicles.length; i++) {
    evaluateCityPose(cityVehicles[i], true);
  }

  // --------------------------------------------------------------------------
  // 7. FRAME UPDATE LOOP (ZERO GC, DISTANCE CULLING, SAFE BRAKING)
  // --------------------------------------------------------------------------
  function update(dt, truckState = null, cameraPos = null) {
    if (disposed) return;
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0.016;

    syncNightEmissives();
    parseTruckState(truckState, safeDt);

    // Resolve active camera reference for 260m visibility culling
    let camX = 0;
    let camY = 0;
    let camZ = 0;
    let hasCam = false;
    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z)) {
      camX = cameraPos.x;
      camY = Number.isFinite(cameraPos.y) ? cameraPos.y : 0;
      camZ = cameraPos.z;
      hasCam = true;
    } else if (playerInfo.valid) {
      camX = playerInfo.x;
      camY = playerInfo.y;
      camZ = playerInfo.z;
      hasCam = true;
    }

    const invTotalLen = 1 / hwy.totalLen;

    // --- A. UPDATE 34 HIGHWAY VEHICLES ---
    for (let i = 0; i < highwayVehicles.length; i++) {
      const v = highwayVehicles[i];
      let targetSpeed = v.cruiseSpeed;
      let targetYield = 0;
      let forceBrake = 0;

      // 1. Safe-distance braking behind the player's F-150 (18..28m following envelope, extended when closing fast on stopped truck)
      if (playerInfo.valid) {
        const dx = playerInfo.x - v.pos.x;
        const dy = playerInfo.y - v.pos.y;
        const dz = playerInfo.z - v.pos.z;
        const distSq = dx * dx + dz * dz;

        if (distSq < 4900 && Math.abs(dy) < 5.0) {
          const longDist = dx * v.fwd.x + dz * v.fwd.z;
          const latSigned = dx * v.right.x + dz * v.right.z;
          const latAbs = Math.abs(latSigned);
          const corridor = v.halfWidth + TRUCK_HALF_WIDTH + 0.55;

          const playerFwdDot = playerInfo.hasHeading
            ? playerInfo.fx * v.fwd.x + playerInfo.fz * v.fwd.z
            : 1;
          const sameDirOrStopped = playerFwdDot > 0.35 || playerInfo.speedMps < 1.8;

          // Bumper-to-bumper gap when player's F-150 is AHEAD of this AI vehicle
          const gapAhead = longDist - v.halfLength - TRUCK_HALF_LENGTH;
          const playerAlongSpeed = Math.max(0, playerInfo.vx * v.fwd.x + playerInfo.vz * v.fwd.z);
          const closingSpeed = Math.max(0, v.speed - playerAlongSpeed);
          const brakeWindow = Math.max(28.0, 14.0 + closingSpeed * 1.15);

          if (sameDirOrStopped && latAbs < corridor && gapAhead > -2.5 && gapAhead < brakeWindow) {
            if (gapAhead <= 10.0) {
              targetSpeed = Math.min(targetSpeed, playerAlongSpeed < 1.5 ? 0 : Math.max(0, playerAlongSpeed - 2.0));
              forceBrake = 1.0;
            } else {
              const followFrac = clamp((gapAhead - 10.0) / Math.max(12.0, brakeWindow - 10.0), 0, 1);
              const matchSpeed = lerp(Math.max(0, playerAlongSpeed - 0.8), v.cruiseSpeed, followFrac * followFrac);
              if (matchSpeed < targetSpeed) {
                targetSpeed = matchSpeed;
                forceBrake = Math.max(forceBrake, 1.0 - followFrac * 0.68);
              }
            }
          }

          // Courteous lateral yield if faster player F-150 is overtaking this slower Eastbound car from behind
          const gapBehind = -longDist - v.halfLength - TRUCK_HALF_LENGTH;
          if (
            v.dir > 0 &&
            sameDirOrStopped &&
            gapBehind > -1.5 &&
            gapBehind < 24.0 &&
            latAbs < corridor &&
            playerInfo.speedMps > v.speed + 1.0
          ) {
            // Outer lane yields slightly right (staying on paved shoulder < 6.4m), inner lane yields slightly left
            if (v.laneIdx === 1) {
              targetYield = Math.min(0.85, Math.max(0, roadW * 0.45 - v.baseLaneOffset));
            } else {
              targetYield = -Math.min(0.65, Math.max(0, v.baseLaneOffset - 1.15));
            }
          }
        }
      }

      // 2. AI-to-AI highway following spacing (same zone, direction & lane)
      for (let j = 0; j < highwayVehicles.length; j++) {
        if (i === j) continue;
        const o = highwayVehicles[j];
        if (o.zone !== v.zone || o.dir !== v.dir || o.laneIdx !== v.laneIdx) continue;
        const du = (o.u - v.u) * v.dir;
        if (du <= 0) continue;
        const distM = du * hwy.totalLen;
        const gap = distM - v.halfLength - o.halfLength;
        if (gap < 28.0) {
          const frac = clamp((gap - 8.0) / 20.0, 0, 1);
          const capSpeed = lerp(Math.max(0, o.speed - 1.2), v.cruiseSpeed, frac);
          if (capSpeed < targetSpeed) {
            targetSpeed = capSpeed;
            forceBrake = Math.max(forceBrake, 1.0 - frac * 0.72);
          }
        }
      }

      // Smooth longitudinal dynamics + dynamic brake-light signal
      const prevSpeed = v.speed;
      if (targetSpeed < v.speed) {
        const decel = forceBrake > 0.85 ? 21.0 : forceBrake > 0.55 ? 14.5 : 9.5;
        v.speed = Math.max(targetSpeed, v.speed - decel * safeDt);
      } else {
        v.speed = Math.min(targetSpeed, v.speed + 4.8 * safeDt);
      }
      const decelRate = safeDt > 1e-4 ? (prevSpeed - v.speed) / safeDt : 0;
      const desiredBrake = Math.max(
        forceBrake,
        decelRate > 1.2 ? clamp((decelRate - 1.0) / 7.0, 0, 1) : 0,
        v.speed < 1.2 && targetSpeed < 1.2 ? 0.9 : 0
      );
      v.brakeIntensity = lerp(v.brakeIntensity, desiredBrake, dampFactor(11.0, safeDt));
      v.yieldOffset = lerp(v.yieldOffset, targetYield, dampFactor(3.2, safeDt));

      // Advance along spline & cleanly wrap within highway zone
      v.u += v.dir * (v.speed * safeDt) * invTotalLen;
      const span = v.maxU - v.minU;
      if (span > 1e-5) {
        if (v.dir > 0 && v.u > v.maxU) {
          v.u = v.minU + ((v.u - v.minU) % span);
        } else if (v.dir < 0 && v.u < v.minU) {
          v.u = v.maxU - ((v.maxU - v.u) % span);
        }
      }

      // Cheap O(1) position update first for distance-cull test (> 260m hidden, still patrolling!)
      evaluateHighwayPose(v, false);
      let isVisible = true;
      if (hasCam) {
        const cdx = v.pos.x - camX;
        const cdy = v.pos.y - camY;
        const cdz = v.pos.z - camZ;
        isVisible = cdx * cdx + cdy * cdy + cdz * cdz <= CULL_DIST_SQ;
      }

      if (v.visible !== isVisible) {
        v.visible = isVisible;
        v.root.visible = isVisible;
      }

      if (isVisible) {
        evaluateHighwayPose(v, true);
        applyBrakeMaterial(v);
        v.wheelSpin = (v.wheelSpin + (v.speed * safeDt) / v.wheelR) % (Math.PI * 200);
        const wms = v.wheelMeshes;
        for (let w = 0; w < wms.length; w++) {
          wms[w].rotation.x = v.wheelSpin;
        }
      }
    }

    // --- B. UPDATE 16 PHOENIX CITY VEHICLES ---
    // Quick Phoenix hub distance check: if camera is > 460m from hubOrigin, cull all city vehicles cheaply!
    let hubNear = true;
    if (hasCam) {
      const hdx = hubOrigin.x - camX;
      const hdz = hubOrigin.z - camZ;
      hubNear = hdx * hdx + hdz * hdz <= (CULL_DISTANCE + 200) * (CULL_DISTANCE + 200);
    }

    for (let i = 0; i < cityVehicles.length; i++) {
      const v = cityVehicles[i];
      const turnWeight = evaluateCityPose(v, false);

      // Slow realistically into street corners & turnarounds (and light brake lights!)
      let targetSpeed = v.cruiseSpeed * (1.0 - turnWeight * 0.56);
      let forceBrake = turnWeight > 0.35 && v.speed > targetSpeed + 0.8 ? 0.55 : 0;

      // 1. Safe-distance braking behind the player's F-150 in Phoenix Downtown
      if (hubNear && playerInfo.valid) {
        const dx = playerInfo.x - v.pos.x;
        const dy = playerInfo.y - v.pos.y;
        const dz = playerInfo.z - v.pos.z;
        const distSq = dx * dx + dz * dz;

        if (distSq < 1200 && Math.abs(dy) < 4.5) {
          const longDist = dx * v.fwd.x + dz * v.fwd.z;
          const latAbs = Math.abs(dx * v.right.x + dz * v.right.z);
          const corridor = v.halfWidth + TRUCK_HALF_WIDTH + 0.65;
          const gapAhead = longDist - v.halfLength - TRUCK_HALF_LENGTH;

          const playerFwdDot = playerInfo.hasHeading
            ? playerInfo.fx * v.fwd.x + playerInfo.fz * v.fwd.z
            : 1;
          const relevantObstacle = playerFwdDot > -0.25 || playerInfo.speedMps < 2.2;

          if (relevantObstacle && latAbs < corridor && gapAhead > -1.5 && gapAhead < 22.0) {
            const playerAlong = Math.max(0, playerInfo.vx * v.fwd.x + playerInfo.vz * v.fwd.z);
            if (gapAhead <= 6.5) {
              targetSpeed = 0;
              forceBrake = 1.0;
            } else {
              const frac = clamp((gapAhead - 6.5) / 15.5, 0, 1);
              const cap = lerp(Math.max(0, playerAlong - 0.8), targetSpeed, frac * frac);
              if (cap < targetSpeed) {
                targetSpeed = cap;
                forceBrake = Math.max(forceBrake, 1.0 - frac * 0.7);
              }
            }
          }
        }
      }

      // 2. City AI-to-AI spacing & intersection courtesy yield (with anti-deadlock timer)
      if (hubNear) {
        for (let j = 0; j < cityVehicles.length; j++) {
          if (i === j) continue;
          const o = cityVehicles[j];
          const dx = o.pos.x - v.pos.x;
          const dz = o.pos.z - v.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > 484) continue; // > 22m

          const longDist = dx * v.fwd.x + dz * v.fwd.z;
          if (longDist <= 0.5) continue;
          const latAbs = Math.abs(dx * v.right.x + dz * v.right.z);
          if (latAbs > v.halfWidth + o.halfWidth + 0.55) continue;

          const gap = longDist - v.halfLength - o.halfLength;
          if (gap < 14.0) {
            // Tie-breaker so two crossing cars never mutually deadlock forever
            const mutualStop = v.stopTimer > 2.2 && i < j;
            if (!mutualStop) {
              if (gap <= 4.5) {
                targetSpeed = 0;
                forceBrake = 1.0;
              } else {
                const frac = clamp((gap - 4.5) / 9.5, 0, 1);
                const cap = lerp(Math.max(0, o.speed * 0.85), targetSpeed, frac);
                if (cap < targetSpeed) {
                  targetSpeed = cap;
                  forceBrake = Math.max(forceBrake, 1.0 - frac * 0.72);
                }
              }
            }
          }
        }
      }

      const prevSpeed = v.speed;
      if (targetSpeed < v.speed) {
        const decel = forceBrake > 0.75 ? 12.5 : 8.0;
        v.speed = Math.max(targetSpeed, v.speed - decel * safeDt);
      } else {
        v.speed = Math.min(targetSpeed, v.speed + 5.0 * safeDt);
      }

      if (v.speed < 0.35) {
        v.stopTimer += safeDt;
      } else {
        v.stopTimer = 0;
      }

      const decelRate = safeDt > 1e-4 ? (prevSpeed - v.speed) / safeDt : 0;
      const desiredBrake = Math.max(
        forceBrake,
        decelRate > 1.0 ? clamp((decelRate - 0.8) / 6.0, 0, 1) : 0,
        v.speed < 0.8 ? 0.92 : 0
      );
      v.brakeIntensity = lerp(v.brakeIntensity, desiredBrake, dampFactor(11.0, safeDt));

      v.sDist = (v.sDist + v.speed * safeDt) % v.loop.totalLen;
      if (v.sDist < 0) v.sDist += v.loop.totalLen;

      evaluateCityPose(v, false);
      let isVisible = hubNear;
      if (isVisible && hasCam) {
        const cdx = v.pos.x - camX;
        const cdy = v.pos.y - camY;
        const cdz = v.pos.z - camZ;
        isVisible = cdx * cdx + cdy * cdy + cdz * cdz <= CULL_DIST_SQ;
      }

      if (v.visible !== isVisible) {
        v.visible = isVisible;
        v.root.visible = isVisible;
      }

      if (isVisible) {
        evaluateCityPose(v, true);
        applyBrakeMaterial(v);
        v.wheelSpin = (v.wheelSpin + (v.speed * safeDt) / v.wheelR) % (Math.PI * 200);
        const wms = v.wheelMeshes;
        for (let w = 0; w < wms.length; w++) {
          wms[w].rotation.x = v.wheelSpin;
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 8. DOPPLER PASS-BY HOOK: getNearestPassingCar(pos, listenerOpt)
  // --------------------------------------------------------------------------
  function getNearestPassingCar(pos, listenerOpt = null) {
    if (disposed || !pos || typeof pos !== 'object') return null;

    // Accept THREE.Vector3, { x, y, z }, or a truckState-like { pos / position, heading, velocity }
    let lx;
    let ly;
    let lz;
    if (Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
      lx = pos.x;
      ly = Number.isFinite(pos.y) ? pos.y : 0;
      lz = pos.z;
    } else if (pos.position && Number.isFinite(pos.position.x)) {
      lx = pos.position.x;
      ly = Number.isFinite(pos.position.y) ? pos.position.y : 0;
      lz = Number.isFinite(pos.position.z) ? pos.position.z : 0;
    } else if (pos.pos && Number.isFinite(pos.pos.x)) {
      lx = pos.pos.x;
      ly = Number.isFinite(pos.pos.y) ? pos.pos.y : 0;
      lz = Number.isFinite(pos.pos.z) ? pos.pos.z : 0;
    } else {
      return null;
    }

    let maxRange = PASSING_RANGE_DEFAULT;
    let heading = null;
    let lvx = 0;
    let lvy = 0;
    let lvz = 0;
    let hasVel = false;

    // Extract optional listener heading / velocity from listenerOpt OR from pos if it's a state object
    if (typeof listenerOpt === 'number' && Number.isFinite(listenerOpt)) {
      heading = listenerOpt;
    } else if (listenerOpt && typeof listenerOpt === 'object') {
      if (Number.isFinite(listenerOpt.maxRange) && listenerOpt.maxRange > 0) {
        maxRange = listenerOpt.maxRange;
      }
      if (Number.isFinite(listenerOpt.heading)) {
        heading = listenerOpt.heading;
      } else if (Number.isFinite(listenerOpt.truckHeading)) {
        heading = listenerOpt.truckHeading;
      }
      const vObj = listenerOpt.velocity || listenerOpt.vel || null;
      if (vObj && Number.isFinite(vObj.x) && Number.isFinite(vObj.z)) {
        lvx = vObj.x;
        lvy = Number.isFinite(vObj.y) ? vObj.y : 0;
        lvz = vObj.z;
        hasVel = true;
      } else if (Number.isFinite(listenerOpt.speedMps) && heading !== null) {
        lvx = Math.sin(heading) * listenerOpt.speedMps;
        lvz = Math.cos(heading) * listenerOpt.speedMps;
        hasVel = true;
      } else if (Number.isFinite(listenerOpt.speedMph) && heading !== null) {
        const sp = listenerOpt.speedMph * MPH_TO_MPS;
        lvx = Math.sin(heading) * sp;
        lvz = Math.cos(heading) * sp;
        hasVel = true;
      }
    }

    if (heading === null && Number.isFinite(pos.heading)) {
      heading = pos.heading;
    }
    if (!hasVel && pos.velocity && Number.isFinite(pos.velocity.x) && Number.isFinite(pos.velocity.z)) {
      lvx = pos.velocity.x;
      lvy = Number.isFinite(pos.velocity.y) ? pos.velocity.y : 0;
      lvz = pos.velocity.z;
      hasVel = true;
    }

    // Fall back to cached player truck heading & velocity when listener is near the truck
    if (playerInfo.valid) {
      const pdx = lx - playerInfo.x;
      const pdz = lz - playerInfo.z;
      if (pdx * pdx + pdz * pdz < 400) {
        if (heading === null && playerInfo.hasHeading) heading = playerInfo.heading;
        if (!hasVel) {
          lvx = playerInfo.vx;
          lvy = playerInfo.vy;
          lvz = playerInfo.vz;
          hasVel = true;
        }
      }
    }

    if (heading === null) {
      if (hasVel && Math.hypot(lvx, lvz) > 0.5) {
        heading = Math.atan2(lvx, lvz);
      } else {
        heading = Math.PI * 0.5; // Default Eastbound highway reference
      }
    }

    // Listener horizontal RIGHT vector: fwd(sin h, 0, cos h) x UP(0, 1, 0) = (-cos h, 0, +sin h)
    listenerScratch.x = lx;
    listenerScratch.y = ly;
    listenerScratch.z = lz;
    listenerScratch.vx = lvx;
    listenerScratch.vy = lvy;
    listenerScratch.vz = lvz;
    listenerScratch.rx = -Math.cos(heading);
    listenerScratch.rz = Math.sin(heading);

    const maxRangeSq = maxRange * maxRange;
    let best = null;
    let bestDistSq = maxRangeSq;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!v.visible || v.speed <= 0.5) continue;
      const dx = v.pos.x - lx;
      const dy = v.pos.y - ly;
      const dz = v.pos.z - lz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = v;
      }
    }

    if (!best) return null;

    const distance = Math.sqrt(bestDistSq);
    const dx = best.pos.x - lx;
    const dz = best.pos.z - lz;
    const hDist = Math.hypot(dx, dz);
    const pan = hDist > 1e-4
      ? clamp((dx * listenerScratch.rx + dz * listenerScratch.rz) / hDist, -1, 1)
      : 0;

    const rvx = best.vel.x - listenerScratch.vx;
    const rvy = best.vel.y - listenerScratch.vy;
    const rvz = best.vel.z - listenerScratch.vz;
    const relSpeed = Math.hypot(rvx, rvy, rvz);

    return {
      id: best.id,
      type: best.type,
      isSemi: best.isSemi,
      distance,
      speedMps: best.speed,
      position: { x: best.pos.x, y: best.pos.y, z: best.pos.z },
      velocity: { x: best.vel.x, y: best.vel.y, z: best.vel.z },
      relSpeed,
      pan
    };
  }

  // --------------------------------------------------------------------------
  // 9. CLEAN DISPOSAL
  // --------------------------------------------------------------------------
  function dispose() {
    if (disposed) return;
    disposed = true;

    for (let i = 0; i < vehicles.length; i++) {
      group.remove(vehicles[i].root);
    }
    vehicles.length = 0;
    highwayVehicles.length = 0;
    cityVehicles.length = 0;

    for (let i = 0; i < disposableGeos.length; i++) {
      disposableGeos[i].dispose();
    }
    disposableGeos.length = 0;

    for (let i = 0; i < disposableMats.length; i++) {
      disposableMats[i].dispose();
    }
    disposableMats.length = 0;

    for (let i = 0; i < disposableTexes.length; i++) {
      disposableTexes[i].dispose();
    }
    disposableTexes.length = 0;
  }

  return {
    group,
    update,
    getNearestPassingCar,
    dispose
  };
}

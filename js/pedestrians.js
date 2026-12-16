// =============================================================================
// site/js/pedestrians.js
// High-Craft GPU-Instanced Articulated Pedestrian System (Three.js 0.170.0 ESM)
//
// Visual & Architectural Highlights:
//   - Smooth stylized human anatomy: SphereGeometry(0.115, 12, 10) contoured
//     head, tapered neck, sculpted rounded-shoulder torso, seamless pelvis,
//     rounded ball-capped CapsuleGeometry limbs + hands + sculpted sneakers
//     (ZERO stick-figure detachment gaps, ZERO floating facial boxes).
//   - Snugly fitted skull-hugging hair & headwear built directly on the exact
//     1.06x head surface: short crop cap, smooth contoured medium/bob cap,
//     fitted cap + curved ponytail, fitted cap + neat bun, curved baseball cap
//     with curved visor brim, curved resort sunhat, plus sleek sunglasses (~40%
//     of outdoor pedestrians).
//   - Rich lifelike behaviors: sidewalk strollers, athletic joggers, dog-walkers
//     with smooth animated mini-dogs & live-tracked leashes, coffee-shop patio
//     sitters (bent seated posture on café chairs sipping coffee), storefront
//     window-browsers (slow pause, torso/head turn toward storefront, checking
//     smartphone), face-to-face chatting pairs (alternating hand gestures &
//     head nods), resort loungers, Costco cart shoppers, and venue/retail staff.
//   - Expanded Studio City Ventura Blvd crowd spanning all the way through
//     Mi 0.1 – Mi 6.4 (plus launch corridor), Costco #677 Burbank & #441 Palm
//     Desert, Love's #207 Coachella & #286 Quartzsite, Central Station & PCC
//     North, Sonesta Camelback & Holiday Inn Express, Downtown Nightlife
//     (Cornish Pasty / Valley Bar) & Rally III red-carpet crowd.
//   - Hard Performance Architecture:
//       * <= 32 THREE.InstancedMesh draw calls TOTAL across the 406-mile world
//       * 0 shadow-casting meshes (castShadow = false on EVERY InstancedMesh)
//       * Single soft radial-gradient ground shadow disc per pedestrian
//       * Strict 110m distance culling & per-frame compact instance packing
//       * Zero per-frame heap allocations in update()
//       * 100% Headless Node.js safe, 0 NaNs, 0 PII
// =============================================================================

const CULL_DISTANCE = 110.0;
const CULL_DISTANCE_SQ = CULL_DISTANCE * CULL_DISTANCE;

const PLAYER_AVOID_RADIUS = 4.5;
const TRUCK_AVOID_RADIUS = 5.2;

const DEFAULT_HUB = { x: 4720, y: 14.0, z: -90 };

// -----------------------------------------------------------------------------
// 1. DETERMINISTIC PRNG & MATH HELPERS
// -----------------------------------------------------------------------------
function createRng(seed = 20261218) {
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

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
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
// 2. SHARED GEOMETRY BUILDERS (CLEAN SMOOTH ANATOMY, FITTED HAIR & PROPS)
// -----------------------------------------------------------------------------

/**
 * Merges an array of BufferGeometries into one compact non-indexed BufferGeometry
 * (disposing source inputs). Guarantees valid finite position & normal attributes.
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
 * Shared skull-contour deformation function used by BOTH the head AND every
 * fitted hair cap / hat so headwear hugs the skull uniformly at 1.06x with
 * ZERO clipping and ZERO floating gaps.
 */
function deformSkullPoint(ux, uy, uz, radius = 0.115) {
  // Subtle organic human cranium proportions (slightly oval vertically, gentle jaw taper)
  const jawTaper = uy < -0.12 ? 1.0 - 0.13 * smoothstep(-0.12, -0.88, uy) : 1.0;
  const craniumFull = uy > 0.10 ? 1.0 + 0.03 * smoothstep(0.10, 0.70, uy) : 1.0;
  const rx = radius * 0.93 * jawTaper * craniumFull;
  const ry = radius * 1.07;
  const rz = radius * 0.99 * (uy < -0.20 ? 1.0 - 0.08 * smoothstep(-0.20, -0.90, uy) : craniumFull);
  const chinForward = (uy < -0.25 && uz > 0.20) ? 0.007 * smoothstep(-0.25, -0.75, uy) * smoothstep(0.20, 0.85, uz) : 0;
  return [ux * rx, uy * ry, uz * rz + chinForward];
}

/**
 * Smooth spherical human head built from SphereGeometry(0.115, 12, 10)
 * with subtle organic cranium & jawline contouring.
 */
function createSmoothHeadGeo(THREE) {
  const geo = new THREE.SphereGeometry(0.115, 12, 10);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const inv = 1.0 / (Math.hypot(x, y, z) || 1.0);
    const [dx, dy, dz] = deformSkullPoint(x * inv, y * inv, z * inv, 0.115);
    pos.setXYZ(i, dx, dy, dz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const norm = geo.getAttribute('normal');
  for (let i = 0; i < norm.count; i++) {
    const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
    if (Math.hypot(nx, ny, nz) < 0.5) {
      norm.setXYZ(i, 0, pos.getY(i) >= 0 ? 1 : -1, 0);
    }
  }
  norm.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a snug skull-hugging hair cap directly on the 1.06x skull surface
 * using an anatomically contoured hairline (high across forehead, softly
 * curving over temples & down to nape) plus a closed inner rim so it never
 * appears hollow or detached from any camera angle.
 */
function createFittedSkullCapGeo(THREE, {
  scale = 1.065,
  crownBoost = 0.035,
  frontTheta = 0.36 * Math.PI,
  sideTheta = 0.54 * Math.PI,
  backTheta = 0.72 * Math.PI,
  segU = 12,
  segV = 5,
  partDip = 0.0,
} = {}) {
  const baseR = 0.115 * scale;
  const verts = [];
  const indices = [];

  // Ring 0 = top crown apex (single welded pole or tiny ring for clean normals)
  // Rings 0..segV = outer skull-hugging hair dome; Ring segV+1 = tucked inner rim
  const totalRings = segV + 2;

  for (let r = 0; r < totalRings; r++) {
    const isInnerRim = r === totalRings - 1;
    const vFrac = isInnerRim ? 1.0 : r / segV;

    for (let u = 0; u <= segU; u++) {
      // az = 0 -> front (+Z), az = +-PI/2 -> sides (+-X), az = PI -> back (-Z)
      const az = (u / segU) * Math.PI * 2;
      const cosAz = Math.cos(az); // +1 front, -1 back
      const sinAz = Math.sin(az);

      // Smooth hairline polar angle as a function of azimuth
      let maxTheta;
      if (cosAz >= 0) {
        // Front forehead -> temple transition
        const fBlend = smoothstep(0.0, 1.0, cosAz);
        maxTheta = lerp(sideTheta, frontTheta, fBlend);
      } else {
        // Temple -> back nape transition
        const bBlend = smoothstep(0.0, 1.0, -cosAz);
        maxTheta = lerp(sideTheta, backTheta, bBlend);
      }

      // Optional subtle asymmetric forehead sweep/part
      if (partDip !== 0 && cosAz > 0.2) {
        maxTheta += partDip * Math.sin(az + 0.35) * smoothstep(0.2, 0.9, cosAz);
      }

      const theta = Math.max(0.015, vFrac * maxTheta);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      const ux = sinT * sinAz;
      const uy = cosT;
      const uz = sinT * cosAz;

      // Subtle volume fullness on upper crown tapering cleanly to hairline edge
      const edgeTaper = 1.0 - 0.025 * smoothstep(0.75, 1.0, vFrac);
      const crownVol = 1.0 + crownBoost * smoothstep(0.2, 1.0, cosT);
      const localR = isInnerRim ? 0.115 * 0.96 : baseR * crownVol * edgeTaper;

      const [px, py, pz] = deformSkullPoint(ux, uy, uz, localR);
      verts.push(px, py, pz);
    }
  }

  const stride = segU + 1;
  for (let r = 0; r < totalRings - 1; r++) {
    for (let u = 0; u < segU; u++) {
      const a = r * stride + u;
      const b = a + 1;
      const c = (r + 1) * stride + u;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Smooth contoured medium / layered bob hair cap:
 * Hugs skull cleanly at 1.07x on crown and sweeps gracefully around the sides
 * and back down to chin/neck level while staying 100% clear of the face.
 */
function createMediumBobHairGeo(THREE) {
  const segU = 14;
  const segV = 7;
  const baseR = 0.115 * 1.075;
  const verts = [];
  const indices = [];

  const totalRings = segV + 2; // last ring tucks cleanly inward underneath

  for (let r = 0; r < totalRings; r++) {
    const isInner = r === totalRings - 1;
    const v = isInner ? 1.0 : r / segV;

    for (let u = 0; u <= segU; u++) {
      const az = (u / segU) * Math.PI * 2;
      const cosAz = Math.cos(az); // +1 front face, -1 back of head
      const sinAz = Math.sin(az);

      // Face opening mask: 0 over forehead/face, smoothly ramps to 1 past temples & back
      const drapeMask = smoothstep(0.52, -0.15, cosAz);
      const frontLimit = 0.34 * Math.PI + 0.035 * Math.sin(az + 0.45) * Math.max(0, cosAz);

      // Path A (skull-hugging cap across all rings 0..segV, monotonic so zero degenerate triangles!)
      const capTheta = Math.max(0.015, v * frontLimit);
      const uxA = Math.sin(capTheta) * sinAz;
      const uyA = Math.cos(capTheta);
      const uzA = Math.sin(capTheta) * cosAz;
      const radA = isInner ? 0.115 * 0.95 : baseR * (1.0 + 0.04 * smoothstep(0.2, 1.0, uyA));
      const [ax, ay, azPos] = deformSkullPoint(uxA, uyA, uzA, radA);

      // Path B (crown dome for v <= 0.55, then flowing curved bob drape for v > 0.55)
      let bx, by, bz;
      if (v <= 0.55) {
        const vf = v / 0.55;
        const thetaB = Math.max(0.015, vf * 0.56 * Math.PI);
        const uxB = Math.sin(thetaB) * sinAz;
        const uyB = Math.cos(thetaB);
        const uzB = Math.sin(thetaB) * cosAz;
        const radB = baseR * (1.0 + 0.04 * smoothstep(0.2, 1.0, uyB));
        [bx, by, bz] = deformSkullPoint(uxB, uyB, uzB, radB);
      } else {
        const dFrac = (v - 0.55) / 0.45;
        const theta0 = 0.56 * Math.PI;
        const [x0, y0, z0] = deformSkullPoint(Math.sin(theta0) * sinAz, Math.cos(theta0), Math.sin(theta0) * cosAz, baseR);
        const dropLen = 0.145 + 0.035 * Math.max(0, -cosAz);
        const swell = Math.sin(dFrac * Math.PI) * 0.022 - dFrac * dFrac * 0.014;
        const innerTuck = isInner ? -0.026 : 0.0;
        const radialOut = swell + innerTuck;
        bx = x0 + sinAz * radialOut;
        by = y0 - dFrac * dropLen + (isInner ? 0.015 : 0);
        bz = z0 + cosAz * radialOut - dFrac * 0.018;
      }

      const px = lerp(ax, bx, drapeMask);
      const py = lerp(ay, by, drapeMask);
      const pz = lerp(azPos, bz, drapeMask);
      verts.push(px, py, pz);
    }
  }

  const stride = segU + 1;
  for (let r = 0; r < totalRings - 1; r++) {
    for (let u = 0; u < segU; u++) {
      const a = r * stride + u;
      const b = a + 1;
      const c = (r + 1) * stride + u;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Fitted hair cap + smooth sculpted curved ponytail sweeping cleanly
 * out and downward behind the head.
 */
function createPonytailHairGeo(THREE) {
  const cap = createFittedSkullCapGeo(THREE, {
    scale: 1.06,
    crownBoost: 0.025,
    frontTheta: 0.35 * Math.PI,
    sideTheta: 0.52 * Math.PI,
    backTheta: 0.68 * Math.PI,
    segU: 12,
    segV: 5,
  });

  // Curved smooth tapered ponytail tube built along a natural parabolic arc
  const segR = 8;
  const rings = 6;
  const pts = [
    { y: 0.042, z: -0.105, rx: 0.022, ry: 0.022 },
    { y: 0.044, z: -0.140, rx: 0.035, ry: 0.032 },
    { y: 0.008, z: -0.175, rx: 0.045, ry: 0.039 },
    { y: -0.065, z: -0.188, rx: 0.042, ry: 0.036 },
    { y: -0.142, z: -0.186, rx: 0.026, ry: 0.024 },
    { y: -0.194, z: -0.178, rx: 0.006, ry: 0.006 },
  ];

  const verts = [];
  const indices = [];
  for (let i = 0; i < rings; i++) {
    const cur = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(rings - 1, i + 1)];
    let ty = next.y - prev.y;
    let tz = next.z - prev.z;
    const tl = Math.hypot(ty, tz) || 1;
    ty /= tl;
    tz /= tl;
    // Normal in YZ plane perpendicular to tangent
    const ny = -tz;
    const nz = ty;

    for (let j = 0; j <= segR; j++) {
      const a = (j / segR) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = ca * cur.rx;
      const py = cur.y + sa * cur.ry * ny;
      const pz = cur.z + sa * cur.ry * nz;
      verts.push(px, py, pz);
    }
  }

  const stride = segR + 1;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const tailGeo = new THREE.BufferGeometry();
  tailGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  tailGeo.setIndex(indices);
  tailGeo.computeVertexNormals();

  return mergeSimpleGeos(THREE, [cap, tailGeo]);
}

/**
 * Fitted hair cap + neat smooth rounded chignon bun.
 */
function createBunHairGeo(THREE) {
  const cap = createFittedSkullCapGeo(THREE, {
    scale: 1.06,
    crownBoost: 0.025,
    frontTheta: 0.35 * Math.PI,
    sideTheta: 0.52 * Math.PI,
    backTheta: 0.68 * Math.PI,
    segU: 12,
    segV: 5,
  });

  const bun = new THREE.SphereGeometry(0.055, 8, 6);
  bun.scale(1.06, 0.90, 0.94);
  bun.translate(0, 0.072, -0.098);

  return mergeSimpleGeos(THREE, [cap, bun]);
}

/**
 * Curved baseball cap: snug fitted hemispherical crown + top button + genuinely
 * curved solid 3D forward visor brim (ZERO flat triangle beak!).
 */
function createBaseballCapGeo(THREE) {
  const crown = createFittedSkullCapGeo(THREE, {
    scale: 1.085,
    crownBoost: 0.04,
    frontTheta: 0.45 * Math.PI,
    sideTheta: 0.48 * Math.PI,
    backTheta: 0.54 * Math.PI,
    segU: 12,
    segV: 5,
  });

  const button = new THREE.SphereGeometry(0.013, 6, 4);
  button.scale(1.0, 0.55, 1.0);
  button.translate(0, 0.138, 0.0);

  // Curved 3D visor brim (solid top + bottom + front rim lip)
  const cols = 6;
  const rows = 2;
  const topVerts = [];
  const botVerts = [];
  const thick = 0.011;

  for (let r = 0; r <= rows; r++) {
    const f = r / rows; // 0 = attached at crown rim, 1 = front visor tip
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1; // -1..+1 across brim width
      const az = u * 0.43 * Math.PI;
      const baseTheta = 0.46 * Math.PI;
      const ux = Math.sin(baseTheta) * Math.sin(az);
      const uy = Math.cos(baseTheta);
      const uz = Math.sin(baseTheta) * Math.cos(az);
      const [bx, by, bz] = deformSkullPoint(ux, uy, uz, 0.115 * 1.08);

      // Visor projects forward smoothly (longest at center, tapers cleanly to sides)
      const reach = (0.098 * (1.0 - 0.34 * u * u)) * f;
      const archDrop = -0.024 * u * u * f - 0.014 * f;
      const vx = bx * (1.0 + 0.03 * f);
      const vy = by + archDrop;
      const vz = bz + reach;

      topVerts.push(vx, vy + thick * 0.5, vz);
      botVerts.push(vx, vy - thick * 0.5, vz);
    }
  }

  const stride = cols + 1;
  const topCount = (rows + 1) * stride;
  const allVerts = topVerts.concat(botVerts);
  const brimIndices = [];

  // Top surface (upward normals)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const c0 = (r + 1) * stride + c;
      const d = c0 + 1;
      brimIndices.push(a, b, c0);
      brimIndices.push(b, d, c0);
    }
  }
  // Bottom surface (downward normals)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = topCount + r * stride + c;
      const b = a + 1;
      const c0 = topCount + (r + 1) * stride + c;
      const d = c0 + 1;
      brimIndices.push(a, c0, b);
      brimIndices.push(b, c0, d);
    }
  }
  // Front edge stitch
  for (let c = 0; c < cols; c++) {
    const t0 = rows * stride + c;
    const t1 = t0 + 1;
    const b0 = topCount + rows * stride + c;
    const b1 = b0 + 1;
    brimIndices.push(t0, t1, b0);
    brimIndices.push(t1, b1, b0);
  }

  const brim = new THREE.BufferGeometry();
  brim.setAttribute('position', new THREE.Float32BufferAttribute(allVerts, 3));
  brim.setIndex(brimIndices);
  brim.computeVertexNormals();

  return mergeSimpleGeos(THREE, [crown, button, brim]);
}

/**
 * Curved resort sunhat: snug dome crown + wide gracefully drooping solid circular brim.
 */
function createSunhatGeo(THREE) {
  const crown = createFittedSkullCapGeo(THREE, {
    scale: 1.09,
    crownBoost: 0.06,
    frontTheta: 0.42 * Math.PI,
    sideTheta: 0.42 * Math.PI,
    backTheta: 0.42 * Math.PI,
    segU: 14,
    segV: 4,
  });

  // Wide curved double-sided solid brim built as a closed lathe ring
  const segU = 14;
  const profile = [
    { r: 0.114, y: 0.044 },
    { r: 0.180, y: 0.042 },
    { r: 0.252, y: 0.016 },
    { r: 0.250, y: 0.008 },
    { r: 0.180, y: 0.034 },
    { r: 0.112, y: 0.036 },
  ];

  const verts = [];
  const indices = [];
  for (let p = 0; p < profile.length; p++) {
    const pr = profile[p].r;
    const py = profile[p].y;
    for (let u = 0; u <= segU; u++) {
      const a = (u / segU) * Math.PI * 2;
      // Gentle organic sunhat wave along outer rim
      const outerW = smoothstep(0.14, 0.25, pr);
      const wave = Math.cos(a * 2) * 0.008 * outerW;
      verts.push(Math.sin(a) * pr, py + wave, Math.cos(a) * pr);
    }
  }

  const stride = segU + 1;
  for (let p = 0; p < profile.length - 1; p++) {
    for (let u = 0; u < segU; u++) {
      const a = p * stride + u;
      const b = a + 1;
      const c = (p + 1) * stride + u;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const brim = new THREE.BufferGeometry();
  brim.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  brim.setIndex(indices);
  brim.computeVertexNormals();

  return mergeSimpleGeos(THREE, [crown, brim]);
}

/**
 * Sleek wraparound sunglasses (curved dual lenses + slim nose bridge + temple arms)
 * positioned cleanly at eye level on the contoured head.
 */
function createSunglassesGeo(THREE) {
  const parts = [];

  const lensL = new THREE.BoxGeometry(0.052, 0.030, 0.010);
  lensL.rotateY(0.22);
  lensL.translate(0.044, 0.012, 0.106);
  parts.push(lensL);

  const lensR = new THREE.BoxGeometry(0.052, 0.030, 0.010);
  lensR.rotateY(-0.22);
  lensR.translate(-0.044, 0.012, 0.106);
  parts.push(lensR);

  const bridge = new THREE.BoxGeometry(0.044, 0.009, 0.009);
  bridge.translate(0, 0.019, 0.113);
  parts.push(bridge);

  const armL = new THREE.BoxGeometry(0.008, 0.009, 0.108);
  armL.rotateY(-0.08);
  armL.translate(0.098, 0.017, 0.052);
  parts.push(armL);

  const armR = new THREE.BoxGeometry(0.008, 0.009, 0.108);
  armR.rotateY(0.08);
  armR.translate(-0.098, 0.017, 0.052);
  parts.push(armR);

  return mergeSimpleGeos(THREE, parts);
}

/**
 * Smooth sculpted rounded-shoulder human torso (shirt/jacket silhouette)
 * extending from y = -0.04 (tucked cleanly into pelvis) to y = +0.475 (collar).
 */
function createSmoothTorsoGeo(THREE) {
  const segU = 10;
  const rings = [
    { y: -0.040, rx: 0.125, rz: 0.082 }, // tucked smoothly inside pelvis
    { y: 0.040, rx: 0.148, rz: 0.096 },  // waist hem
    { y: 0.220, rx: 0.172, rz: 0.108 },  // mid-chest
    { y: 0.415, rx: 0.204, rz: 0.106 },  // broad rounded shoulders
    { y: 0.462, rx: 0.140, rz: 0.084 },  // trapezius slope
    { y: 0.480, rx: 0.066, rz: 0.062 },  // collar base around neck
  ];

  const verts = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let u = 0; u <= segU; u++) {
      const a = (u / segU) * Math.PI * 2;
      const sx = Math.sin(a);
      const cz = Math.cos(a);
      // Gentle anatomical chest fullness on +Z and slight shoulder rounding
      const chestBias = (r === 3 && cz > 0) ? 0.012 * cz : 0;
      verts.push(sx * ring.rx, ring.y, cz * ring.rz + chestBias);
    }
  }

  const stride = segU + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let u = 0; u < segU; u++) {
      const a = r * stride + u;
      const b = a + 1;
      const c = (r + 1) * stride + u;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Cap top collar & bottom tucked base
  const topCenter = verts.length / 3;
  verts.push(0, 0.482, 0);
  const topStart = (rings.length - 1) * stride;
  for (let u = 0; u < segU; u++) {
    indices.push(topStart + u, topStart + u + 1, topCenter);
  }

  const botCenter = verts.length / 3;
  verts.push(0, -0.042, 0);
  for (let u = 0; u < segU; u++) {
    indices.push(u + 1, u, botCenter);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Smooth rounded oval pelvis/hips mesh enveloping both hip sockets seamlessly.
 */
function createSmoothPelvisGeo(THREE) {
  const geo = new THREE.SphereGeometry(0.11, 8, 5);
  geo.scale(1.52, 0.86, 0.98);
  return geo;
}

/**
 * Tapered smooth ball-capped limb capsule whose TOP hemisphere center sits
 * cleanly at (0, 0, 0) (the joint pivot!) and BOTTOM hemisphere center sits at
 * (0, -length, 0) so swinging or bending joints NEVER expose gaps.
 */
function createTaperedCapsuleLimbGeo(THREE, rTop, rBot, spanLength, radialSegs = 7) {
  const capSteps = 2;
  const ringProfile = [];

  // Top hemisphere (centered at y = 0, radius = rTop)
  for (let i = 0; i <= capSteps; i++) {
    const phi = (i / capSteps) * (Math.PI * 0.5);
    ringProfile.push({
      y: Math.cos(phi) * rTop,
      r: Math.max(0.001, Math.sin(phi) * rTop),
    });
  }
  // Bottom hemisphere (centered at y = -spanLength, radius = rBot)
  for (let i = 0; i <= capSteps; i++) {
    const phi = (Math.PI * 0.5) + (i / capSteps) * (Math.PI * 0.5);
    ringProfile.push({
      y: -spanLength + Math.cos(phi) * rBot,
      r: Math.max(0.001, Math.sin(phi) * rBot),
    });
  }

  const verts = [];
  const indices = [];
  for (let i = 0; i < ringProfile.length; i++) {
    const rp = ringProfile[i];
    for (let u = 0; u <= radialSegs; u++) {
      const a = (u / radialSegs) * Math.PI * 2;
      verts.push(Math.sin(a) * rp.r, rp.y, Math.cos(a) * rp.r);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < ringProfile.length - 1; i++) {
    for (let u = 0; u < radialSegs; u++) {
      const a = i * stride + u;
      const b = a + 1;
      const c = (i + 1) * stride + u;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Smooth sculpted sneaker / shoe: rounded toe-box upper + flat rubber sole
 * resting flush at local y = 0.00 with ankle socket at y = 0.085.
 */
function createSmoothSneakerGeo(THREE) {
  const upper = new THREE.SphereGeometry(0.056, 8, 5);
  const pos = upper.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.92;
    let y = pos.getY(i);
    let z = pos.getZ(i) * 1.98;
    // Flatten underside cleanly onto sole & contour toe-box lower in front
    if (y < 0) y *= 0.35;
    if (z > 0.02 && y > 0) y *= lerp(1.0, 0.58, smoothstep(0.02, 0.11, z));
    pos.setXYZ(i, x, y + 0.044, z + 0.036);
  }
  pos.needsUpdate = true;
  upper.computeVertexNormals();

  const sole = new THREE.CylinderGeometry(0.052, 0.054, 0.022, 8);
  sole.scale(0.96, 1.0, 2.02);
  sole.translate(0, 0.011, 0.038);

  return mergeSimpleGeos(THREE, [upper, sole]);
}

/**
 * Smooth cute mini-dog body + rounded head + snout + floppy ears (merged so
 * coat color matches uniformly while legs & wagging tail animate separately!).
 */
function createCuteDogBodyGeo(THREE) {
  const torso = new THREE.CapsuleGeometry(0.084, 0.22, 2, 8);
  torso.rotateX(Math.PI * 0.5);
  torso.scale(0.95, 1.02, 1.0);

  const neck = new THREE.CylinderGeometry(0.048, 0.062, 0.09, 7, 1, true);
  neck.rotateX(0.35);
  neck.translate(0, 0.075, 0.17);

  const head = new THREE.SphereGeometry(0.078, 8, 6);
  head.scale(0.96, 0.94, 1.05);
  head.translate(0, 0.135, 0.215);

  const snout = new THREE.CapsuleGeometry(0.032, 0.042, 2, 6);
  snout.rotateX(Math.PI * 0.5);
  snout.translate(0, 0.112, 0.292);

  const earL = new THREE.CapsuleGeometry(0.020, 0.058, 2, 5);
  earL.rotateZ(0.28);
  earL.rotateX(0.12);
  earL.translate(0.072, 0.112, 0.198);

  const earR = new THREE.CapsuleGeometry(0.020, 0.058, 2, 5);
  earR.rotateZ(-0.28);
  earR.rotateX(0.12);
  earR.translate(-0.072, 0.112, 0.198);

  return mergeSimpleGeos(THREE, [torso, neck, head, snout, earL, earR]);
}

/**
 * Shared prop geometries (cups, smartphones, clear totes, Costco carts, dogs,
 * café patio chairs & tables, soft shadow disc).
 */
function createPropGeometries(THREE) {
  // Smooth tapered coffee / Costco soda cup with snapped travel lid
  const cupBody = new THREE.CylinderGeometry(0.036, 0.026, 0.118, 10);
  const cupLid = new THREE.CylinderGeometry(0.039, 0.039, 0.014, 10);
  cupLid.translate(0, 0.062, 0);
  const cupGeo = mergeSimpleGeos(THREE, [cupBody, cupLid]);

  // Slim smartphone
  const phoneGeo = new THREE.BoxGeometry(0.058, 0.115, 0.009);

  // Translucent stadium clear tote bag (<= 12"x6"x12")
  const clearBagShell = new THREE.BoxGeometry(0.145, 0.27, 0.29);
  clearBagShell.translate(0, -0.20, 0);

  const strapL = new THREE.BoxGeometry(0.016, 0.10, 0.15);
  strapL.translate(0.066, -0.04, 0);
  const strapR = new THREE.BoxGeometry(0.016, 0.10, 0.15);
  strapR.translate(-0.066, -0.04, 0);
  const rimTrim = new THREE.BoxGeometry(0.154, 0.022, 0.298);
  rimTrim.translate(0, -0.07, 0);
  const pouchInner = new THREE.BoxGeometry(0.088, 0.14, 0.16);
  pouchInner.translate(0, -0.23, 0.01);
  const clearBagTrim = mergeSimpleGeos(THREE, [strapL, strapR, rimTrim, pouchInner]);

  // Red Costco Shopping Cart (red basket + handle, chrome frame + wheels, warehouse goods)
  const basketF = new THREE.BoxGeometry(0.56, 0.34, 0.03);
  basketF.translate(0, 0.72, 0.44);
  const basketB = new THREE.BoxGeometry(0.54, 0.32, 0.03);
  basketB.translate(0, 0.72, -0.32);
  const basketL = new THREE.BoxGeometry(0.03, 0.34, 0.76);
  basketL.translate(0.275, 0.72, 0.06);
  const basketR = new THREE.BoxGeometry(0.03, 0.34, 0.76);
  basketR.translate(-0.275, 0.72, 0.06);
  const basketBot = new THREE.BoxGeometry(0.54, 0.03, 0.74);
  basketBot.translate(0, 0.56, 0.06);
  const cartHandle = new THREE.CylinderGeometry(0.020, 0.020, 0.56, 8);
  cartHandle.rotateZ(Math.PI * 0.5);
  cartHandle.translate(0, 0.94, -0.34);
  const cartRedGeo = mergeSimpleGeos(THREE, [basketF, basketB, basketL, basketR, basketBot, cartHandle]);

  const cartTray = new THREE.BoxGeometry(0.48, 0.035, 0.68);
  cartTray.translate(0, 0.19, 0.03);
  const strutBL = new THREE.CylinderGeometry(0.015, 0.015, 0.78, 6);
  strutBL.translate(0.24, 0.57, -0.32);
  const strutBR = new THREE.CylinderGeometry(0.015, 0.015, 0.78, 6);
  strutBR.translate(-0.24, 0.57, -0.32);
  const strutFL = new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6);
  strutFL.translate(0.23, 0.38, 0.34);
  const strutFR = new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6);
  strutFR.translate(-0.23, 0.38, 0.34);
  const wheelCoords = [
    [0.23, 0.055, 0.30],
    [-0.23, 0.055, 0.30],
    [0.23, 0.055, -0.28],
    [-0.23, 0.055, -0.28],
  ];
  const frameParts = [cartTray, strutBL, strutBR, strutFL, strutFR];
  for (let i = 0; i < wheelCoords.length; i++) {
    const w = new THREE.CylinderGeometry(0.055, 0.055, 0.042, 8);
    w.rotateZ(Math.PI * 0.5);
    w.translate(wheelCoords[i][0], wheelCoords[i][1], wheelCoords[i][2]);
    frameParts.push(w);
  }
  const cartFrameGeo = mergeSimpleGeos(THREE, frameParts);

  const boxA = new THREE.BoxGeometry(0.36, 0.20, 0.34);
  boxA.translate(-0.04, 0.68, 0.16);
  const boxB = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  boxB.translate(0.08, 0.72, -0.10);
  const cartGoodsGeo = mergeSimpleGeos(THREE, [boxA, boxB]);

  // Smooth cute mini-dog geometries
  const dogBodyGeo = createCuteDogBodyGeo(THREE);
  const dogLegGeo = createTaperedCapsuleLimbGeo(THREE, 0.025, 0.019, 0.18, 6);
  const dogTailGeo = createTaperedCapsuleLimbGeo(THREE, 0.020, 0.012, 0.13, 6);
  dogTailGeo.rotateX(Math.PI); // extends upward (+Y) from base pivot at (0,0,0)

  // Slim leash unit cylinder centered along +Y (length = 1.0)
  const leashGeo = new THREE.CylinderGeometry(0.006, 0.006, 1.0, 6);

  // Café patio bistro chair (seat top cleanly at y = 0.44m, flush legs at y = 0.00m)
  const chSeat = new THREE.CylinderGeometry(0.22, 0.21, 0.036, 10);
  chSeat.translate(0, 0.422, 0);
  const chBackPostL = new THREE.CylinderGeometry(0.014, 0.014, 0.44, 6);
  chBackPostL.translate(0.15, 0.64, -0.18);
  const chBackPostR = new THREE.CylinderGeometry(0.014, 0.014, 0.44, 6);
  chBackPostR.translate(-0.15, 0.64, -0.18);
  const chBackRest = new THREE.BoxGeometry(0.34, 0.16, 0.032);
  chBackRest.translate(0, 0.78, -0.19);
  const chParts = [chSeat, chBackPostL, chBackPostR, chBackRest];
  const chLegCoords = [
    [0.15, 0.21, 0.14],
    [-0.15, 0.21, 0.14],
    [0.15, 0.21, -0.15],
    [-0.15, 0.21, -0.15],
  ];
  for (let i = 0; i < chLegCoords.length; i++) {
    const leg = new THREE.CylinderGeometry(0.014, 0.012, 0.42, 6);
    leg.translate(chLegCoords[i][0], chLegCoords[i][1], chLegCoords[i][2]);
    chParts.push(leg);
  }
  const cafeChairGeo = mergeSimpleGeos(THREE, chParts);

  // Small round sidewalk bistro table (top at y = 0.74m, flush base at y = 0.00m)
  const tblTop = new THREE.CylinderGeometry(0.38, 0.38, 0.036, 14);
  tblTop.translate(0, 0.722, 0);
  const tblPost = new THREE.CylinderGeometry(0.032, 0.040, 0.70, 8);
  tblPost.translate(0, 0.36, 0);
  const tblBase = new THREE.CylinderGeometry(0.18, 0.22, 0.036, 10);
  tblBase.translate(0, 0.018, 0);
  const cafeTableGeo = mergeSimpleGeos(THREE, [tblTop, tblPost, tblBase]);

  // Ground contact shadow disc (lies flat in XZ plane at y = 0)
  const shadowDiscGeo = new THREE.CircleGeometry(0.46, 14);
  shadowDiscGeo.rotateX(-Math.PI * 0.5);

  return {
    cupGeo,
    phoneGeo,
    clearBagShell,
    clearBagTrim,
    cartRedGeo,
    cartFrameGeo,
    cartGoodsGeo,
    dogBodyGeo,
    dogLegGeo,
    dogTailGeo,
    leashGeo,
    cafeChairGeo,
    cafeTableGeo,
    shadowDiscGeo,
  };
}

/**
 * Creates a soft radial-gradient ground shadow disc texture.
 * 100% headless Node.js safe: uses CanvasTexture in browser when available,
 * and falls back cleanly to a procedural RGBA DataTexture in headless Node.js.
 */
function createSoftShadowTexture(THREE) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
        grad.addColorStop(0.0, 'rgba(10, 12, 16, 0.72)');
        grad.addColorStop(0.45, 'rgba(10, 12, 16, 0.36)');
        grad.addColorStop(0.80, 'rgba(10, 12, 16, 0.10)');
        grad.addColorStop(1.0, 'rgba(10, 12, 16, 0.00)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 64, 64);
        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
      }
    } catch {
      // Fall through to procedural DataTexture
    }
  }

  // Pure procedural RGBA DataTexture fallback (works in headless Node.js & WebGL!)
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x - half) / half;
      const ny = (y - half) / half;
      const r = Math.hypot(nx, ny);
      const falloff = r >= 1.0 ? 0.0 : Math.pow(1.0 - r * r, 2.0);
      const idx = (y * size + x) * 4;
      data[idx] = 12;
      data[idx + 1] = 14;
      data[idx + 2] = 18;
      data[idx + 3] = Math.round(falloff * 185);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

// -----------------------------------------------------------------------------
// 3. REALISTIC PHOTOGRAPHIC COLOR PALETTES (NO NEON CARTOON SATURATION!)
// -----------------------------------------------------------------------------

function createColorPalettes(THREE) {
  const C = (hex) => new THREE.Color(hex);

  const skin = [
    C(0xf0cbb0), // warm porcelain
    C(0xe6b896), // sun-kissed ivory
    C(0xd9a47e), // golden olive
    C(0xc99168), // California tan
    C(0xb47b53), // warm caramel
    C(0x996340), // rich bronze
    C(0x784a30), // deep chestnut
    C(0x543423), // warm espresso
  ];

  const hair = [
    C(0x1a1614), // espresso black
    C(0x2c1f18), // dark coffee
    C(0x462f21), // rich walnut
    C(0x64402a), // chestnut brown
    C(0x7f4428), // warm auburn
    C(0xa8875a), // sunlit honey blonde
    C(0xc5a876), // sandy blonde
    C(0x94979c), // silver gray
  ];

  const hat = {
    navy: C(0x1f3450),
    crimson: C(0xa3222b),
    straw: C(0xd7c6a3),
    cream: C(0xe6decd),
    subwayGreen: C(0x14682b),
    lovesYellow: C(0xdcb014),
    charcoal: C(0x2a2d33),
    olive: C(0x4a553e),
  };

  const glasses = [
    C(0x14161a), // obsidian dark
    C(0x2b1e17), // warm tortoise espresso
    C(0x1b2632), // cool slate aviator
  ];

  const tops = {
    // Studio City / SoCal muted photographic casual
    sageLinen: C(0x657f6c),
    terracotta: C(0xb05d44),
    creamKnit: C(0xe2d8c7),
    denimBlue: C(0x3f5e7f),
    coralTank: C(0xc66658),
    tealSport: C(0x267679),
    mustardTee: C(0xc2903c),
    oliveJacket: C(0x4d5841),
    oatmealTee: C(0xd3c7b5),
    slateHenley: C(0x48525e),
    // AmericaFest / Smart casual
    navyBlazer: C(0x1e2e46),
    crispWhite: C(0xe8e5de),
    amfestRed: C(0xa42830),
    skyPolo: C(0x4b749f),
    staffRoyal: C(0x1a4d94),
    // Resort / Hotel
    resortTurquoise: C(0x309aa2),
    resortCoral: C(0xd47460),
    sandLinen: C(0xd2bfa2),
    conciergeCharcoal: C(0x252932),
    // Retail / Travel Stop Staff
    lovesPolo: C(0xdeb216),
    subwayPolo: C(0x14682b),
    chestersPolo: C(0xb61c2e),
    carlsPolo: C(0x202227),
    costcoVest: C(0xc41e33),
    // Nightlife / Rally III
    noirBlack: C(0x1a1c21),
    burgundyCoat: C(0x63212c),
    slateJacket: C(0x3b414c),
    camelCoat: C(0xab8257),
  };

  const pants = {
    darkDenim: C(0x29374a),
    lightDenim: C(0x56718f),
    khaki: C(0xb19d7d),
    charcoalSlacks: C(0x2d3138),
    navyChinos: C(0x212f42),
    blackPants: C(0x1c1e23),
    oliveShorts: C(0x525d47),
    swimTurquoise: C(0x248c9c),
    swimCoral: C(0xc2584a),
  };

  const shoes = [
    C(0xe6e3dc), // crisp white sneakers
    C(0x24262b), // dark loafers / boots
    C(0x684a36), // tan leather shoes
    C(0x3b4f68), // navy runners
    C(0x525458), // heather charcoal trainers
  ];

  const dogs = [
    C(0xc99a56), // golden retriever
    C(0x583924), // chocolate lab
    C(0xe0d6c4), // cream terrier
    C(0x272528), // black spaniel
    C(0xb87a46), // corgi caramel
  ];

  const props = {
    coffeeCup: C(0xebe3d5),
    costcoSodaCup: C(0xcf2035),
    phoneDark: C(0x242b38),
    clearBagTrimDark: C(0x1d2634),
    clearBagTrimRed: C(0x8e242c),
    cartRed: C(0xd91d36),
    cartChrome: C(0xb8c0ca),
    cartGoodsCardboard: C(0xc99c62),
    cartGoodsBlue: C(0x3a6494),
    leashLeather: C(0x7c2c28),
    cafeChairDark: C(0x3d3028),
    cafeTableWood: C(0x6e4b32),
  };

  return { skin, hair, hat, glasses, tops, pants, shoes, dogs, props };
}

// -----------------------------------------------------------------------------
// 4. WORLD & VENUE ANCHOR COORDINATE HELPERS (DEFENSIVE & MULTI-API)
// -----------------------------------------------------------------------------

function createWorldHelpers(THREE, world, venues) {
  const UP = new THREE.Vector3(0, 1, 0);
  const roadWidth = Number.isFinite(world?.roadWidth) ? world.roadWidth : 14.0;
  const halfRoad = Number.isFinite(world?.halfRoad) ? world.halfRoad : roadWidth * 0.5;
  const totalMiles = Number.isFinite(world?.totalMiles) ? world.totalMiles : 406.2;
  const totalLen = world?.spline && typeof world.spline.getLength === 'function'
    ? world.spline.getLength()
    : 4762.8;

  /**
   * Samples road centerline frame at a given mile.
   * Supports world.getRoadPoint(mile), world.roadPointAtMile(mile),
   * world.getPointAtMile(mile), or deterministic curve fallback.
   */
  function sampleRawRoadPos(mile) {
    const m = clamp(mile, 0, totalMiles);
    if (world && typeof world.getRoadPoint === 'function') {
      const r = world.getRoadPoint(m);
      if (r) {
        if (r.pos && Number.isFinite(r.pos.x)) return r;
        if (Number.isFinite(r.x) && Number.isFinite(r.z)) {
          return { pos: new THREE.Vector3(r.x, Number.isFinite(r.y) ? r.y : 7.0, r.z), tangent: r.tangent, right: r.right };
        }
      }
    }
    if (world && typeof world.roadPointAtMile === 'function') {
      const r = world.roadPointAtMile(m);
      if (r) {
        if (r.pos && Number.isFinite(r.pos.x)) return r;
        if (Number.isFinite(r.x) && Number.isFinite(r.z)) {
          return { pos: new THREE.Vector3(r.x, Number.isFinite(r.y) ? r.y : 7.0, r.z), tangent: r.tangent, right: r.right };
        }
      }
    }
    if (world && typeof world.getPointAtMile === 'function') {
      const r = world.getPointAtMile(m);
      if (r && r.pos && Number.isFinite(r.pos.x)) return r;
    }
    const x = (m / totalMiles) * totalLen;
    return {
      pos: new THREE.Vector3(x, 7.0, 0),
      tangent: new THREE.Vector3(1, 0, 0),
      right: new THREE.Vector3(0, 0, 1),
    };
  }

  function safePointAtMile(mile) {
    const m = clamp(mile, 0, totalMiles);
    const f = sampleRawRoadPos(m);
    const pos = f.pos.clone ? f.pos.clone() : new THREE.Vector3(f.pos.x, f.pos.y, f.pos.z);

    let tangent;
    if (f.tangent && Number.isFinite(f.tangent.x) && Number.isFinite(f.tangent.z)) {
      tangent = new THREE.Vector3(f.tangent.x, 0, f.tangent.z);
    } else {
      const mNext = clamp(m + 0.05, 0, totalMiles);
      const mPrev = clamp(m - 0.05, 0, totalMiles);
      const fA = sampleRawRoadPos(mPrev);
      const fB = sampleRawRoadPos(mNext);
      tangent = new THREE.Vector3(fB.pos.x - fA.pos.x, 0, fB.pos.z - fA.pos.z);
    }
    if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
    tangent.normalize();

    let right;
    if (f.right && Number.isFinite(f.right.x) && Number.isFinite(f.right.z)) {
      right = new THREE.Vector3(f.right.x, 0, f.right.z);
      if (right.lengthSq() < 1e-6) right.crossVectors(tangent, UP);
      right.normalize();
    } else {
      right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
    }

    return { pos, tangent, right, mile: m };
  }

  const startFrame = safePointAtMile(0);
  const startFlatTan = startFrame.tangent.clone();
  const startFlatRight = startFrame.right.clone();

  function safeGroundY(x, z, fallbackY = 7.0) {
    if (world && typeof world.getGroundY === 'function') {
      const gy = world.getGroundY(x, z);
      if (Number.isFinite(gy)) return gy;
    }
    return fallbackY;
  }

  function safeSurfaceType(x, z) {
    if (world && typeof world.getSurfaceType === 'function') {
      try {
        return world.getSurfaceType(x, z);
      } catch {
        return 'lot';
      }
    }
    return 'lot';
  }

  function computeSidewalkPoint(f, lateralOffset, surface = 'sidewalk') {
    const wx = f.pos.x + f.right.x * lateralOffset;
    const wz = f.pos.z + f.right.z * lateralOffset;
    const gy = safeGroundY(wx, wz, f.pos.y);

    let wy = gy;
    if (surface === 'sidewalk') {
      const surf = safeSurfaceType(wx, wz);
      // On Studio City paved concrete sidewalks, slab top sits at roadY + 0.16;
      // on natural shoulder ground outside slab, plant flush at getGroundY!
      wy = surf === 'lot' ? Math.max(gy, f.pos.y + 0.15) : gy;
    } else if (surface === 'road') {
      wy = f.pos.y + 0.01;
    }
    const roadYaw = Math.atan2(f.tangent.x, f.tangent.z);
    return { x: wx, y: wy, z: wz, roadYaw, mile: f.mile };
  }

  function getStudioCityPoint(distMeters, lateralOffset, surface = 'sidewalk') {
    let f;
    if (distMeters < 0) {
      f = {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, distMeters),
        tangent: startFlatTan,
        right: startFlatRight,
        mile: (distMeters / totalLen) * totalMiles,
      };
    } else if (world && typeof world.getFrameAtT === 'function') {
      const u = clamp(distMeters / totalLen, 0, 1);
      const raw = world.getFrameAtT(u);
      if (raw && raw.pos && raw.tangent && raw.right) {
        const m = typeof world.getMileFromT === 'function' ? world.getMileFromT(u) : u * totalMiles;
        f = { pos: raw.pos, tangent: raw.tangent, right: raw.right, mile: m };
      } else {
        f = safePointAtMile(clamp((distMeters / totalLen) * totalMiles, 0, totalMiles));
      }
    } else {
      const mile = clamp((distMeters / totalLen) * totalMiles, 0, totalMiles);
      f = safePointAtMile(mile);
    }
    return computeSidewalkPoint(f, lateralOffset, surface);
  }

  function getStudioCityMilePoint(mile, lateralOffset, surface = 'sidewalk') {
    const f = safePointAtMile(mile);
    return computeSidewalkPoint(f, lateralOffset, surface);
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
    const f = safePointAtMile(fallbackMile);
    const lat = halfRoad + 8 + 32;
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

  const hubRaw = world?.phoenixHubOrigin;
  const hub = {
    x: Number.isFinite(hubRaw?.x) ? hubRaw.x : DEFAULT_HUB.x,
    y: Number.isFinite(hubRaw?.y) ? hubRaw.y : DEFAULT_HUB.y,
    z: Number.isFinite(hubRaw?.z) ? hubRaw.z : DEFAULT_HUB.z,
  };

  function hubToWorld(hx, hy, hz) {
    return { x: hub.x + hx, y: hub.y + hy, z: hub.z + hz };
  }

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
    getStudioCityMilePoint,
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
// 5. ZONE POPULATION PLANS (~131 LIFELIKE PEDESTRIANS ACROSS ALL 6 ZONES)
// -----------------------------------------------------------------------------

function buildPedestrianSpecs(rng, palettes, helpers) {
  const specs = [];
  const cafeTables = []; // Grounded café bistro tables accompanying outdoor Studio City patio pairs
  const zoneCounts = {};
  const T = palettes.tops;
  const P = palettes.pants;
  const H = palettes.hat;

  let nextId = 1;
  let nextChatGroup = 1;

  function addPed(cfg) {
    const id = nextId++;
    const zKey = cfg.zone;
    zoneCounts[zKey] = (zoneCounts[zKey] || 0) + 1;

    const isOutdoor = cfg.outdoor !== undefined ? cfg.outdoor : true;
    const sunglasses = cfg.sunglasses !== undefined
      ? cfg.sunglasses
      : (isOutdoor && rng() < 0.42);

    const hairStyle = cfg.hairStyle || pick(rng, ['short', 'medium', 'ponytail', 'bun', 'cap']);
    const hatColor = cfg.hatColor || (hairStyle === 'cap' ? pick(rng, [H.navy, H.charcoal, H.crimson, H.olive]) : (hairStyle === 'sunhat' ? H.straw : null));

    specs.push({
      id,
      zone: zKey,
      mode: cfg.mode || 'walk', // 'walk' | 'jog' | 'window_browse' | 'idle_chat' | 'idle_staff' | 'seated'
      loopType: cfg.loopType || 'pingpong',
      waypoints: cfg.waypoints || [],
      pos: cfg.pos || (cfg.waypoints && cfg.waypoints[0]) || { x: 0, y: 0, z: 0 },
      yaw: Number.isFinite(cfg.yaw) ? cfg.yaw : 0,
      browseLookYaw: Number.isFinite(cfg.browseLookYaw) ? cfg.browseLookYaw : null,
      speed: Number.isFinite(cfg.speed)
        ? cfg.speed
        : (cfg.mode === 'jog' ? 2.95 : cfg.mode === 'window_browse' ? 0.72 : 1.28),
      startProgress: Number.isFinite(cfg.startProgress) ? cfg.startProgress : rng(),
      phase: rng() * Math.PI * 2,
      skinColor: cfg.skinColor || palettes.skin[Math.floor(rng() * palettes.skin.length)],
      hairColor: cfg.hairColor || palettes.hair[Math.floor(rng() * palettes.hair.length)],
      hairStyle,
      hatColor,
      sunglasses,
      glassesColor: palettes.glasses[Math.floor(rng() * palettes.glasses.length)],
      topColor: cfg.topColor || T.sageLinen,
      pantsColor: cfg.pantsColor || P.darkDenim,
      shortSleeve: cfg.shortSleeve !== undefined ? cfg.shortSleeve : rng() < 0.52,
      shorts: cfg.shorts !== undefined ? cfg.shorts : false,
      shoeColor: cfg.shoeColor || palettes.shoes[Math.floor(rng() * palettes.shoes.length)],
      scaleH: cfg.scaleH || (0.94 + rng() * 0.13),
      scaleW: cfg.scaleW || (0.94 + rng() * 0.12),
      prop: cfg.prop || null, // null | 'coffee' | 'soda' | 'phone' | 'clearbag' | 'cart' | 'dog'
      dogColor: palettes.dogs[(cfg.dogIdx || 0) % palettes.dogs.length],
      seatStyle: cfg.seatStyle || 'chair', // 'chair' | 'lounger'
      withCafeChair: Boolean(cfg.withCafeChair),
      chatRole: cfg.chatRole || 0, // 0 or 1 alternating turn-taking conversation
      chatGroupSeed: Number.isFinite(cfg.chatGroupSeed) ? cfg.chatGroupSeed : rng() * 20,
      avoidable: cfg.avoidable !== undefined
        ? cfg.avoidable
        : (cfg.mode === 'walk' || cfg.mode === 'jog' || cfg.mode === 'window_browse' || cfg.mode === 'idle_chat'),
    });
  }

  // Helper to spawn a lifelike face-to-face chatting pair with synchronized turn-taking
  function addChatPair(zone, ptA, ptB, optA = {}, optB = {}) {
    const groupSeed = (nextChatGroup++) * 2.71;
    const dx = ptB.x - ptA.x;
    const dz = ptB.z - ptA.z;
    const yawAB = Math.atan2(dx, dz);
    const yawBA = Math.atan2(-dx, -dz);

    addPed({
      zone,
      mode: 'idle_chat',
      pos: ptA,
      yaw: yawAB + 0.14,
      chatRole: 0,
      chatGroupSeed: groupSeed,
      ...optA,
    });
    addPed({
      zone,
      mode: 'idle_chat',
      pos: ptB,
      yaw: yawBA - 0.14,
      chatRole: 1,
      chatGroupSeed: groupSeed,
      ...optB,
    });
  }

  // Helper to spawn a cozy Studio City café patio pair seated on bistro chairs across a table
  function addCafePatioPair(ptCenter, roadYaw, outdoorTable, optA = {}, optB = {}) {
    const groupSeed = (nextChatGroup++) * 3.13;
    const tx = Math.sin(roadYaw);
    const tz = Math.cos(roadYaw);
    const sep = 0.66; // cozy distance from table center

    const ptA = { x: ptCenter.x - tx * sep, y: ptCenter.y, z: ptCenter.z - tz * sep };
    const ptB = { x: ptCenter.x + tx * sep, y: ptCenter.y, z: ptCenter.z + tz * sep };

    if (outdoorTable) {
      cafeTables.push({ x: ptCenter.x, y: ptCenter.y, z: ptCenter.z, yaw: roadYaw });
    }

    addPed({
      zone: 'studio_city',
      mode: 'seated',
      seatStyle: 'chair',
      withCafeChair: true,
      pos: { x: ptA.x, y: ptA.y + 0.44, z: ptA.z },
      yaw: roadYaw + 0.08, // facing companion across café table
      prop: 'coffee',
      chatRole: 0,
      chatGroupSeed: groupSeed,
      avoidable: false,
      ...optA,
    });
    addPed({
      zone: 'studio_city',
      mode: 'seated',
      seatStyle: 'chair',
      withCafeChair: true,
      pos: { x: ptB.x, y: ptB.y + 0.44, z: ptB.z },
      yaw: roadYaw + Math.PI - 0.08,
      prop: optB.prop !== undefined ? optB.prop : 'coffee',
      chatRole: 1,
      chatGroupSeed: groupSeed,
      avoidable: false,
      ...optB,
    });
  }

  // ===========================================================================
  // ZONE 1: EXPANDED STUDIO CITY — VENTURA BLVD (-95m through Mi 0.1 – Mi 6.4!)
  // ===========================================================================
  const scCasualTops = [
    T.sageLinen, T.terracotta, T.creamKnit, T.denimBlue,
    T.mustardTee, T.oliveJacket, T.crispWhite, T.skyPolo, T.oatmealTee, T.slateHenley,
  ];
  const scJogTops = [T.coralTank, T.tealSport, T.crispWhite, T.amfestRed, T.oatmealTee, T.skyPolo];
  const scPants = [P.darkDenim, P.lightDenim, P.khaki, P.charcoalSlacks, P.oliveShorts];

  // Sidewalk centerline & patio lateral offsets adapt cleanly to world.halfRoad
  const swLeft = -(helpers.halfRoad + 6.95);
  const swRight = +(helpers.halfRoad + 6.95);
  const patioLeft = -(helpers.halfRoad + 9.2);
  const patioRight = +(helpers.halfRoad + 9.2);
  const shopLeft = -(helpers.halfRoad + 8.3);
  const shopRight = +(helpers.halfRoad + 8.3);

  // 1A. Sidewalk Strollers spanning Ventura Blvd launch (-92m) all the way to Mi 6.4 (both sides!)
  const scStrollSpecs = [
    { a: helpers.getStudioCityPoint(-92, swLeft + 0.25), b: helpers.getStudioCityPoint(-38, swLeft + 0.25), prop: 'coffee', style: 'medium' },
    { a: helpers.getStudioCityPoint(-80, swRight - 0.25), b: helpers.getStudioCityPoint(-16, swRight - 0.25), prop: 'coffee', style: 'short' },
    { a: helpers.getStudioCityMilePoint(0.10, swLeft + 0.30), b: helpers.getStudioCityMilePoint(2.25, swLeft + 0.30), prop: null, style: 'ponytail' },
    { a: helpers.getStudioCityMilePoint(0.15, swRight - 0.30), b: helpers.getStudioCityMilePoint(1.55, swRight - 0.30), prop: 'coffee', style: 'short' },
    { a: helpers.getStudioCityMilePoint(1.80, swLeft - 0.25), b: helpers.getStudioCityMilePoint(4.25, swLeft - 0.25), prop: 'phone', style: 'bun' },
    { a: helpers.getStudioCityMilePoint(3.10, swRight + 0.25), b: helpers.getStudioCityMilePoint(5.40, swRight + 0.25), prop: 'coffee', style: 'cap' },
    { a: helpers.getStudioCityMilePoint(3.65, swLeft + 0.30), b: helpers.getStudioCityMilePoint(6.35, swLeft + 0.30), prop: null, style: 'sunhat' },
    { a: helpers.getStudioCityMilePoint(4.45, swRight - 0.25), b: helpers.getStudioCityMilePoint(6.40, swRight - 0.25), prop: null, style: 'medium' },
  ];
  scStrollSpecs.forEach((st, i) => {
    addPed({
      zone: 'studio_city',
      mode: 'walk',
      waypoints: [st.a, st.b],
      speed: 1.18 + (i % 4) * 0.08,
      startProgress: (i * 0.17 + 0.14) % 1,
      prop: st.prop,
      topColor: scCasualTops[i % scCasualTops.length],
      pantsColor: scPants[i % scPants.length],
      hairStyle: st.style,
      hatColor: st.style === 'sunhat' ? H.cream : (st.style === 'cap' ? H.navy : null),
      shortSleeve: i % 3 !== 1,
    });
  });

  // 2 Zebra Crosswalk Walkers (Laurel Canyon d=+22m & Radford Ave d=+96m — yield for truck!)
  [22, 96].forEach((cd, i) => {
    const pLeft = helpers.getStudioCityPoint(cd, swLeft + 1.0, 'sidewalk');
    const pEdgeL = helpers.getStudioCityPoint(cd, -(helpers.halfRoad - 0.4), 'road');
    const pEdgeR = helpers.getStudioCityPoint(cd, +(helpers.halfRoad - 0.4), 'road');
    const pRight = helpers.getStudioCityPoint(cd, swRight - 1.0, 'sidewalk');
    addPed({
      zone: 'studio_city',
      mode: 'walk',
      waypoints: [pLeft, pEdgeL, pEdgeR, pRight],
      speed: 1.36,
      startProgress: i === 0 ? 0.22 : 0.78,
      prop: i === 1 ? 'coffee' : null,
      topColor: i === 0 ? T.denimBlue : T.terracotta,
      pantsColor: i === 0 ? P.khaki : P.darkDenim,
      hairStyle: i === 0 ? 'short' : 'ponytail',
    });
  });

  // 1B. 6 Athletic Joggers along Ventura Blvd (-90m through Mi 6.35)
  const jogRoutes = [
    [helpers.getStudioCityPoint(-90, swLeft + 0.60), helpers.getStudioCityPoint(28, swLeft + 0.60)],
    [helpers.getStudioCityPoint(-74, swRight - 0.60), helpers.getStudioCityPoint(15, swRight - 0.60)],
    [helpers.getStudioCityMilePoint(0.20, swLeft + 0.55), helpers.getStudioCityMilePoint(3.40, swLeft + 0.55)],
    [helpers.getStudioCityMilePoint(3.05, swLeft + 0.55), helpers.getStudioCityMilePoint(6.35, swLeft + 0.55)],
    [helpers.getStudioCityMilePoint(3.15, swRight - 0.55), helpers.getStudioCityMilePoint(6.25, swRight - 0.55)],
    [helpers.getStudioCityMilePoint(0.12, swRight + 0.45), helpers.getStudioCityMilePoint(1.50, swRight + 0.45)],
  ];
  jogRoutes.forEach((wps, i) => {
    addPed({
      zone: 'studio_city',
      mode: 'jog',
      waypoints: wps,
      speed: 2.82 + (i % 3) * 0.18,
      startProgress: (i * 0.19 + 0.12) % 1,
      topColor: scJogTops[i % scJogTops.length],
      pantsColor: P.blackPants,
      shortSleeve: true,
      shorts: true,
      hairStyle: i % 2 === 0 ? 'cap' : 'ponytail',
      hatColor: i % 2 === 0 ? H.charcoal : null,
      shoeColor: palettes.shoes[0],
      sunglasses: i % 2 === 0,
    });
  });

  // 1C. 6 Dog-Walkers with smooth animated mini-dogs on live leashes (-78m through Mi 6.35)
  const dogWalks = [
    { a: helpers.getStudioCityPoint(-78, swLeft - 0.30), b: helpers.getStudioCityPoint(-14, swLeft - 0.30), dogIdx: 0 },
    { a: helpers.getStudioCityPoint(-58, swRight + 0.30), b: helpers.getStudioCityPoint(12, swRight + 0.30), dogIdx: 1 },
    { a: helpers.getStudioCityMilePoint(0.25, swLeft + 0.25), b: helpers.getStudioCityMilePoint(2.80, swLeft + 0.25), dogIdx: 2 },
    { a: helpers.getStudioCityMilePoint(2.55, swLeft - 0.30), b: helpers.getStudioCityMilePoint(5.10, swLeft - 0.30), dogIdx: 3 },
    { a: helpers.getStudioCityMilePoint(3.35, swRight + 0.25), b: helpers.getStudioCityMilePoint(6.15, swRight + 0.25), dogIdx: 4 },
    { a: helpers.getStudioCityMilePoint(4.20, swLeft + 0.25), b: helpers.getStudioCityMilePoint(6.35, swLeft + 0.25), dogIdx: 0 },
  ];
  dogWalks.forEach((dw, i) => {
    addPed({
      zone: 'studio_city',
      mode: 'walk',
      waypoints: [dw.a, dw.b],
      speed: 1.18 + (i % 3) * 0.06,
      startProgress: (i * 0.21 + 0.16) % 1,
      prop: 'dog',
      dogIdx: dw.dogIdx,
      topColor: scCasualTops[(i + 2) % scCasualTops.length],
      pantsColor: scPants[(i + 1) % scPants.length],
      hairStyle: ['cap', 'bun', 'ponytail', 'short', 'medium', 'cap'][i],
      hatColor: i === 0 ? H.navy : (i === 5 ? H.olive : null),
      shortSleeve: true,
    });
  });

  // 1D. 10 Coffee-Shop Patio Sitters (5 cozy seated café pairs spanning -92m to Mi 5.45!)
  //     Bent seated posture on café chairs, sipping coffee cups & chatting!
  const patioSpots = [
    { pt: helpers.getStudioCityPoint(-90, patioRight), table: true, styles: ['sunhat', 'short'], tops: [T.creamKnit, T.denimBlue] },
    { pt: helpers.getStudioCityPoint(-15, patioLeft), table: true, styles: ['medium', 'cap'], tops: [T.sageLinen, T.terracotta] },
    { pt: helpers.getStudioCityMilePoint(0.18, patioRight), table: true, styles: ['ponytail', 'short'], tops: [T.oatmealTee, T.oliveJacket] },
    { pt: helpers.getStudioCityMilePoint(2.75, patioLeft), table: true, styles: ['bun', 'medium'], tops: [T.skyPolo, T.mustardTee] },
    { pt: helpers.getStudioCityMilePoint(5.45, patioLeft), table: true, styles: ['cap', 'sunhat'], tops: [T.slateHenley, T.creamKnit] },
  ];
  patioSpots.forEach((ps, i) => {
    addCafePatioPair(
      ps.pt,
      ps.pt.roadYaw,
      ps.table,
      {
        hairStyle: ps.styles[0],
        hatColor: ps.styles[0] === 'sunhat' ? H.straw : (ps.styles[0] === 'cap' ? H.navy : null),
        topColor: ps.tops[0],
        pantsColor: scPants[i % scPants.length],
        sunglasses: i % 2 === 0,
      },
      {
        hairStyle: ps.styles[1],
        hatColor: ps.styles[1] === 'sunhat' ? H.cream : (ps.styles[1] === 'cap' ? H.charcoal : null),
        topColor: ps.tops[1],
        pantsColor: scPants[(i + 2) % scPants.length],
        prop: i % 2 === 1 ? 'phone' : 'coffee',
        sunglasses: i % 2 === 1,
      }
    );
  });

  // 1E. 8 Storefront Window-Browsers (slow stroll, pause, torso/head turn toward storefront, check phone!)
  const browseSpecs = [
    { a: helpers.getStudioCityPoint(-66, shopLeft), b: helpers.getStudioCityPoint(-54, shopLeft), side: -1, prop: null, style: 'medium' },
    { a: helpers.getStudioCityPoint(-62, shopRight), b: helpers.getStudioCityPoint(-50, shopRight), side: 1, prop: 'phone', style: 'ponytail' },
    { a: helpers.getStudioCityMilePoint(0.55, shopRight), b: helpers.getStudioCityMilePoint(1.30, shopRight), side: 1, prop: 'coffee', style: 'short' },
    { a: helpers.getStudioCityMilePoint(1.55, shopLeft), b: helpers.getStudioCityMilePoint(2.45, shopLeft), side: -1, prop: 'phone', style: 'bun' },
    { a: helpers.getStudioCityMilePoint(3.30, shopRight), b: helpers.getStudioCityMilePoint(4.15, shopRight), side: 1, prop: 'phone', style: 'medium' },
    { a: helpers.getStudioCityMilePoint(4.30, shopLeft), b: helpers.getStudioCityMilePoint(5.15, shopLeft), side: -1, prop: 'coffee', style: 'cap' },
    { a: helpers.getStudioCityMilePoint(5.25, shopRight), b: helpers.getStudioCityMilePoint(6.05, shopRight), side: 1, prop: 'phone', style: 'ponytail' },
    { a: helpers.getStudioCityMilePoint(5.65, shopLeft), b: helpers.getStudioCityMilePoint(6.38, shopLeft), side: -1, prop: null, style: 'short' },
  ];
  browseSpecs.forEach((bs, i) => {
    // Facing outward away from Ventura Blvd toward the storefront glass windows!
    const lookStorefrontYaw = bs.a.roadYaw + (bs.side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
    addPed({
      zone: 'studio_city',
      mode: 'window_browse',
      waypoints: [bs.a, bs.b],
      browseLookYaw: lookStorefrontYaw,
      speed: 0.68 + (i % 3) * 0.08,
      startProgress: (i * 0.23 + 0.1) % 1,
      prop: bs.prop,
      topColor: scCasualTops[(i + 4) % scCasualTops.length],
      pantsColor: scPants[(i + 3) % scPants.length],
      hairStyle: bs.style,
      hatColor: bs.style === 'cap' ? H.olive : null,
      shortSleeve: i % 2 === 0,
    });
  });

  // 1F. 4 Chatting Pairs (8 locals facing each other 1.42m apart with alternating gestures & head nods, up to Mi 6.35!)
  const chatPairsSC = [
    { a: helpers.getStudioCityPoint(-24.0, swLeft - 0.85), propA: 'coffee', propB: null },
    { a: helpers.getStudioCityMilePoint(1.12, swRight + 0.85), propA: 'coffee', propB: 'phone' },
    { a: helpers.getStudioCityMilePoint(3.85, swLeft - 0.80), propA: null, propB: 'coffee' },
    { a: helpers.getStudioCityMilePoint(6.32, swLeft - 0.80), propA: 'coffee', propB: null },
  ];
  chatPairsSC.forEach((cp, i) => {
    const sep = 1.42;
    const ptB = {
      x: cp.a.x + Math.sin(cp.a.roadYaw) * sep,
      y: cp.a.y,
      z: cp.a.z + Math.cos(cp.a.roadYaw) * sep,
      roadYaw: cp.a.roadYaw,
    };
    addChatPair(
      'studio_city',
      cp.a,
      ptB,
      {
        prop: cp.propA,
        topColor: scCasualTops[(i * 2) % scCasualTops.length],
        pantsColor: scPants[i % scPants.length],
        hairStyle: ['medium', 'short', 'ponytail', 'bun'][i],
      },
      {
        prop: cp.propB,
        topColor: scCasualTops[(i * 2 + 3) % scCasualTops.length],
        pantsColor: scPants[(i + 2) % scPants.length],
        hairStyle: ['short', 'bun', 'cap', 'medium'][i],
        hatColor: i === 2 ? H.navy : null,
      }
    );
  });

  // ===========================================================================
  // ZONE 2: COSTCO #677 BURBANK (Mi ~7.5) & COSTCO #441 PALM DESERT (Mi ~128.8) -> 14 shoppers
  // ===========================================================================
  const costcoPads = [
    { key: 'costco_burbank', id: 'burbank', mile: 7.5 },
    { key: 'costco_palmdesert', id: 'palmdesert', mile: 128.8 },
  ];

  costcoPads.forEach((cp, cIdx) => {
    const pad = helpers.resolveStationPad(cp.id, cp.mile);

    // 2 shoppers pushing RED COSTCO SHOPPING CARTS
    const cartRoutes = [
      [helpers.padToWorld(pad, -5.2, 0.0, -8.2), helpers.padToWorld(pad, -5.2, 0.0, 12.6)],
      [helpers.padToWorld(pad, -3.0, 0.0, 11.4), helpers.padToWorld(pad, -3.0, 0.0, -7.2)],
    ];
    cartRoutes.forEach((wps, i) => {
      addPed({
        zone: cp.key,
        mode: 'walk',
        waypoints: wps,
        speed: 1.10 + i * 0.08,
        startProgress: 0.25 + i * 0.42,
        prop: 'cart',
        topColor: i === 0 ? T.skyPolo : (cIdx === 0 ? T.oliveJacket : T.sandLinen),
        pantsColor: i === 0 ? P.darkDenim : P.khaki,
        shorts: cIdx === 1 && i === 1,
        shortSleeve: true,
        hairStyle: i === 0 ? 'cap' : 'medium',
        hatColor: i === 0 ? H.navy : null,
      });
    });

    // 2 Seated $1.50 Food-Court Patio diners sipping Costco soda cups!
    const foodGroupSeed = (nextChatGroup++) * 2.5;
    addPed({
      zone: cp.key,
      mode: 'seated',
      seatStyle: 'chair',
      withCafeChair: true,
      pos: helpers.padToWorld(pad, -10.65, 0.51, 4.2),
      yaw: pad.heading + Math.PI * 0.5,
      prop: 'soda',
      topColor: T.crispWhite,
      pantsColor: P.khaki,
      shorts: cIdx === 1,
      shortSleeve: true,
      hairStyle: 'short',
      chatRole: 0,
      chatGroupSeed: foodGroupSeed,
      avoidable: false,
    });
    addPed({
      zone: cp.key,
      mode: 'seated',
      seatStyle: 'chair',
      withCafeChair: true,
      pos: helpers.padToWorld(pad, -8.75, 0.51, 4.2),
      yaw: pad.heading - Math.PI * 0.5,
      prop: 'soda',
      topColor: T.terracotta,
      pantsColor: P.lightDenim,
      shorts: cIdx === 1,
      shortSleeve: true,
      hairStyle: 'ponytail',
      chatRole: 1,
      chatGroupSeed: foodGroupSeed,
      avoidable: false,
    });

    // 2 Chatting shoppers standing at second $1.50 Food Court patio table
    addChatPair(
      cp.key,
      helpers.padToWorld(pad, -10.80, 0.07, 6.4),
      helpers.padToWorld(pad, -8.90, 0.07, 6.4),
      { prop: 'soda', topColor: T.sageLinen, pantsColor: P.oliveShorts, shorts: true, shortSleeve: true, hairStyle: 'bun' },
      { prop: 'phone', topColor: T.oatmealTee, pantsColor: P.darkDenim, shortSleeve: true, hairStyle: 'cap', hatColor: H.charcoal }
    );

    // 1 Costco vestibule attendant patrolling near entrance
    addPed({
      zone: cp.key,
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -7.4, 0.07, -4.5),
        helpers.padToWorld(pad, -7.4, 0.07, 1.8),
        helpers.padToWorld(pad, -1.8, 0.0, 0.4),
      ],
      loopType: 'pingpong',
      speed: 1.24,
      startProgress: 0.4,
      topColor: T.costcoVest,
      pantsColor: P.charcoalSlacks,
      shortSleeve: true,
      hairStyle: 'cap',
      hatColor: H.crimson,
    });
  });

  // ===========================================================================
  // ZONE 3: LOVE'S #286 QUARTZSITE (Mi ~257.2) & LOVE'S #207 COACHELLA (Mi ~142.9) -> 16 people
  // ===========================================================================
  // 3A. Love's #286 Quartzsite (9 people)
  {
    const pad = helpers.resolveStationPad('quartzsite', 257.2);

    // Checkout cashier behind counter
    addPed({
      zone: 'loves_quartzsite',
      mode: 'idle_staff',
      outdoor: false,
      pos: helpers.padToWorld(pad, -11.0, 0.05, -9.02),
      yaw: pad.heading,
      topColor: T.lovesPolo,
      pantsColor: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatColor: H.crimson,
      avoidable: false,
    });

    // Subway staff behind counter
    addPed({
      zone: 'loves_quartzsite',
      mode: 'idle_staff',
      outdoor: false,
      pos: helpers.padToWorld(pad, -17.80, 0.05, 9.02),
      yaw: pad.heading + Math.PI,
      topColor: T.subwayPolo,
      pantsColor: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatColor: H.subwayGreen,
      avoidable: false,
    });

    // Chester's Chicken staff behind counter
    addPed({
      zone: 'loves_quartzsite',
      mode: 'idle_staff',
      outdoor: false,
      pos: helpers.padToWorld(pad, -12.80, 0.05, 9.02),
      yaw: pad.heading + Math.PI,
      topColor: T.chestersPolo,
      pantsColor: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatColor: H.lovesYellow,
      avoidable: false,
    });

    // 2 Travelers walking between fuel pumps & sliding glass doors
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
      topColor: T.denimBlue,
      pantsColor: P.darkDenim,
      hairStyle: 'cap',
      hatColor: H.charcoal,
    });
    addPed({
      zone: 'loves_quartzsite',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -5.0, 0.07, 1.0),
        helpers.padToWorld(pad, 6.2, 0.0, 2.2),
      ],
      speed: 1.36,
      startProgress: 0.65,
      topColor: T.terracotta,
      pantsColor: P.khaki,
      shortSleeve: true,
      hairStyle: 'medium',
    });

    // 1 Traveler browsing inside C-store east aisle
    addPed({
      zone: 'loves_quartzsite',
      mode: 'walk',
      outdoor: false,
      waypoints: [
        helpers.padToWorld(pad, -11.0, 0.05, -4.2),
        helpers.padToWorld(pad, -11.0, 0.05, 5.4),
        helpers.padToWorld(pad, -15.4, 0.05, 5.6),
      ],
      speed: 1.06,
      startProgress: 0.5,
      prop: 'coffee',
      topColor: T.oliveJacket,
      pantsColor: P.darkDenim,
      hairStyle: 'short',
    });

    // 3 Indoor C-store shelf/cooler/coffee browsers (pausing cleanly to inspect merchandise!)
    addPed({
      zone: 'loves_quartzsite',
      mode: 'window_browse',
      outdoor: false,
      waypoints: [
        helpers.padToWorld(pad, -12.1, 0.05, 0.42),
        helpers.padToWorld(pad, -16.7, 0.05, 0.42),
      ],
      browseLookYaw: pad.heading + Math.PI,
      speed: 0.78,
      startProgress: 0.36,
      topColor: T.amfestRed,
      pantsColor: P.darkDenim,
      shortSleeve: true,
      hairStyle: 'short',
    });
    addPed({
      zone: 'loves_quartzsite',
      mode: 'window_browse',
      outdoor: false,
      waypoints: [
        helpers.padToWorld(pad, -19.8, 0.05, -2.0),
        helpers.padToWorld(pad, -19.8, 0.05, 2.6),
      ],
      browseLookYaw: pad.heading - Math.PI * 0.5,
      speed: 0.76,
      startProgress: 0.48,
      topColor: T.tealSport,
      pantsColor: P.khaki,
      shortSleeve: true,
      hairStyle: 'ponytail',
    });
    addPed({
      zone: 'loves_quartzsite',
      mode: 'window_browse',
      outdoor: false,
      waypoints: [
        helpers.padToWorld(pad, -14.2, 0.05, -3.05),
        helpers.padToWorld(pad, -17.4, 0.05, -3.05),
      ],
      browseLookYaw: pad.heading + Math.PI,
      speed: 0.74,
      startProgress: 0.35,
      prop: 'coffee',
      topColor: T.mustardTee,
      pantsColor: P.charcoalSlacks,
      hairStyle: 'cap',
      hatColor: H.charcoal,
    });
  }

  // 3B. Love's #207 Coachella (7 people)
  {
    const pad = helpers.resolveStationPad('coachella', 142.9);

    // Checkout cashier behind counter
    addPed({
      zone: 'loves_coachella',
      mode: 'idle_staff',
      outdoor: false,
      pos: helpers.padToWorld(pad, -11.5, 0.05, -8.02),
      yaw: pad.heading,
      topColor: T.lovesPolo,
      pantsColor: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatColor: H.crimson,
      avoidable: false,
    });

    // Carl's Jr. food counter staff
    addPed({
      zone: 'loves_coachella',
      mode: 'idle_staff',
      outdoor: false,
      pos: helpers.padToWorld(pad, -15.4, 0.05, 8.02),
      yaw: pad.heading + Math.PI,
      topColor: T.carlsPolo,
      pantsColor: P.blackPants,
      shortSleeve: true,
      hairStyle: 'cap',
      hatColor: H.crimson,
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
      topColor: T.mustardTee,
      pantsColor: P.lightDenim,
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
      topColor: T.skyPolo,
      pantsColor: P.khaki,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'bun',
    });

    // 1 Traveler strolling exterior sidewalk near Coachella palms
    addPed({
      zone: 'loves_coachella',
      mode: 'walk',
      waypoints: [
        helpers.padToWorld(pad, -5.0, 0.07, -6.4),
        helpers.padToWorld(pad, -5.0, 0.07, 6.8),
      ],
      speed: 1.16,
      startProgress: 0.55,
      topColor: T.sandLinen,
      pantsColor: P.oliveShorts,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'sunhat',
      hatColor: H.straw,
      sunglasses: true,
    });

    // 2 Indoor Coachella C-store browsers (coffee bar & snacks)
    addPed({
      zone: 'loves_coachella',
      mode: 'window_browse',
      outdoor: false,
      waypoints: [
        helpers.padToWorld(pad, -11.4, 0.05, -3.4),
        helpers.padToWorld(pad, -11.4, 0.05, 3.6),
      ],
      browseLookYaw: pad.heading - Math.PI * 0.5,
      speed: 0.80,
      startProgress: 0.42,
      prop: 'coffee',
      topColor: T.sageLinen,
      pantsColor: P.khaki,
      shortSleeve: true,
      hairStyle: 'medium',
    });
    addPed({
      zone: 'loves_coachella',
      mode: 'window_browse',
      outdoor: false,
      waypoints: [
        helpers.padToWorld(pad, -18.8, 0.05, -2.2),
        helpers.padToWorld(pad, -18.8, 0.05, 2.2),
      ],
      browseLookYaw: pad.heading - Math.PI * 0.5,
      speed: 0.76,
      startProgress: 0.65,
      topColor: T.denimBlue,
      pantsColor: P.darkDenim,
      shortSleeve: true,
      hairStyle: 'short',
    });
  }

  // ===========================================================================
  // ZONE 4: CENTRAL STATION PLAZA & PCC NORTH (100 N 3rd St) -> 26 people
  // ===========================================================================
  const amfestTops = [T.navyBlazer, T.crispWhite, T.amfestRed, T.skyPolo, T.creamKnit, T.slateJacket, T.sageLinen];
  const amfestPants = [P.navyChinos, P.khaki, P.darkDenim, P.charcoalSlacks];

  // 4A. 12 AmericaFest Attendees walking the 6-minute Polk -> 3rd St route w/ clear totes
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
    const hStyle = ['short', 'medium', 'ponytail', 'cap', 'bun'][i % 5];
    addPed({
      zone: 'pcc_central_station',
      mode: 'walk',
      waypoints: eastbound ? walkRouteEastbound : walkRouteWestbound,
      loopType: 'pingpong',
      speed: 1.24 + (i % 4) * 0.09,
      startProgress: (i / 12) + 0.04,
      prop: 'clearbag',
      topColor: amfestTops[i % amfestTops.length],
      pantsColor: amfestPants[i % amfestPants.length],
      shortSleeve: i % 3 === 0,
      hairStyle: hStyle,
      hatColor: hStyle === 'cap' ? (i % 2 === 0 ? H.navy : H.crimson) : null,
    });
  }

  // 4B. 4 Attendees chatting & strolling on PCC North front sunlit plaza
  addChatPair(
    'pcc_central_station',
    helpers.hubToWorld(20.5, 0.24, -9.2),
    helpers.hubToWorld(22.0, 0.24, -8.9),
    { prop: 'clearbag', topColor: T.amfestRed, pantsColor: P.khaki, hairStyle: 'medium' },
    { prop: 'clearbag', topColor: T.navyBlazer, pantsColor: P.navyChinos, hairStyle: 'short' }
  );
  addPed({
    zone: 'pcc_central_station',
    mode: 'walk',
    waypoints: [helpers.hubToWorld(15.5, 0.24, -10.6), helpers.hubToWorld(35.5, 0.24, -10.6)],
    speed: 1.22,
    startProgress: 0.28,
    prop: 'clearbag',
    topColor: T.crispWhite,
    pantsColor: P.darkDenim,
    hairStyle: 'ponytail',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'walk',
    waypoints: [helpers.hubToWorld(34.5, 0.24, -8.8), helpers.hubToWorld(16.5, 0.24, -8.8)],
    speed: 1.20,
    startProgress: 0.72,
    prop: 'clearbag',
    topColor: T.skyPolo,
    pantsColor: P.charcoalSlacks,
    hairStyle: 'short',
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
    topColor: T.navyBlazer,
    pantsColor: P.khaki,
    hairStyle: 'short',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_chat',
    pos: helpers.hubToWorld(-7.4, 0.04, -27.6),
    yaw: Math.PI * 0.5,
    prop: 'phone',
    topColor: T.amfestRed,
    pantsColor: P.darkDenim,
    hairStyle: 'bun',
  });

  // 4D. 3 PCC North Lobby Check-In & Security Staff (inside PCC Glass Atrium)
  const pccA = helpers.anchors.pcc;
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_staff',
    outdoor: false,
    pos: helpers.anchorToWorld(pccA, 8.35, 0.04, -1.65),
    yaw: pccA.rotY - Math.PI * 0.5,
    topColor: T.staffRoyal,
    pantsColor: P.charcoalSlacks,
    shortSleeve: true,
    hairStyle: 'short',
    avoidable: false,
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_staff',
    outdoor: false,
    pos: helpers.anchorToWorld(pccA, 8.35, 0.04, 0.45),
    yaw: pccA.rotY - Math.PI * 0.5,
    topColor: T.staffRoyal,
    pantsColor: P.charcoalSlacks,
    shortSleeve: true,
    hairStyle: 'bun',
    avoidable: false,
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_staff',
    outdoor: false,
    pos: helpers.anchorToWorld(pccA, 0.0, 0.04, 2.35),
    yaw: pccA.rotY,
    topColor: T.conciergeCharcoal,
    pantsColor: P.blackPants,
    shortSleeve: false,
    hairStyle: 'short',
    avoidable: false,
  });

  // 4E. 5 AmericaFest Attendees inside PCC North Glass Atrium
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_chat',
    outdoor: false,
    pos: helpers.anchorToWorld(pccA, 5.2, 0.04, -1.5),
    yaw: pccA.rotY + Math.PI * 0.5,
    prop: 'clearbag',
    topColor: T.crispWhite,
    pantsColor: P.navyChinos,
    hairStyle: 'medium',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'idle_chat',
    outdoor: false,
    pos: helpers.anchorToWorld(pccA, 5.1, 0.04, 0.55),
    yaw: pccA.rotY + Math.PI * 0.5,
    prop: 'clearbag',
    topColor: T.amfestRed,
    pantsColor: P.khaki,
    hairStyle: 'short',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'walk',
    outdoor: false,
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
    topColor: T.navyBlazer,
    pantsColor: P.darkDenim,
    hairStyle: 'short',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'walk',
    outdoor: false,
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
    topColor: T.skyPolo,
    pantsColor: P.charcoalSlacks,
    hairStyle: 'ponytail',
  });
  addPed({
    zone: 'pcc_central_station',
    mode: 'window_browse',
    outdoor: false,
    waypoints: [
      helpers.anchorToWorld(pccA, -5.2, 0.04, 3.2),
      helpers.anchorToWorld(pccA, -5.2, 0.04, -1.8),
    ],
    browseLookYaw: pccA.rotY - Math.PI * 0.5,
    speed: 0.78,
    startProgress: 0.45,
    prop: 'phone',
    topColor: T.creamKnit,
    pantsColor: P.darkDenim,
    hairStyle: 'medium',
  });

  // ===========================================================================
  // ZONE 5: SONESTA CAMELBACK & HOLIDAY INN EXPRESS AIRPORT NORTH -> 13 people
  // ===========================================================================
  // 5A. Sonesta Select Camelback (7 people)
  {
    const sA = helpers.anchors.sonesta;
    const sOriginX = sA.x - 8.0;
    const sOriginY = sA.y - 0.24;
    const sOriginZ = sA.z + 8.6;
    const sonestaPt = (lx, ly, lz) => ({ x: sOriginX + lx, y: sOriginY + ly, z: sOriginZ + lz });

    // Front-Desk Concierge behind walnut reception counter
    addPed({
      zone: 'hotels',
      mode: 'idle_staff',
      outdoor: false,
      pos: helpers.anchorToWorld(sA, 1.65, 0.04, -3.92),
      yaw: sA.rotY,
      topColor: T.conciergeCharcoal,
      pantsColor: P.blackPants,
      shortSleeve: false,
      hairStyle: 'short',
      avoidable: false,
    });

    // Lobby guest walking near The Commons bar
    addPed({
      zone: 'hotels',
      mode: 'walk',
      outdoor: false,
      waypoints: [
        helpers.anchorToWorld(sA, 2.1, 0.04, 2.4),
        helpers.anchorToWorld(sA, 2.1, 0.04, -0.8),
        helpers.anchorToWorld(sA, -3.8, 0.04, -0.2),
      ],
      speed: 1.05,
      startProgress: 0.4,
      prop: 'coffee',
      topColor: T.sandLinen,
      pantsColor: P.khaki,
      shortSleeve: true,
      hairStyle: 'medium',
    });

    // 2 Lounging guests relaxing on resort poolside loungers (sunhats + sunglasses!)
    addPed({
      zone: 'hotels',
      mode: 'seated',
      seatStyle: 'lounger',
      pos: sonestaPt(-9.58, 0.72, -8.2),
      yaw: 0,
      topColor: T.resortTurquoise,
      pantsColor: P.swimCoral,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'sunhat',
      hatColor: H.straw,
      sunglasses: true,
      avoidable: false,
    });
    addPed({
      zone: 'hotels',
      mode: 'seated',
      seatStyle: 'lounger',
      pos: sonestaPt(-4.38, 0.72, 3.8),
      yaw: Math.PI,
      topColor: T.resortCoral,
      pantsColor: P.swimTurquoise,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'sunhat',
      hatColor: H.cream,
      sunglasses: true,
      avoidable: false,
    });

    // 1 Poolside guest strolling sunlit travertine pool deck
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
      topColor: T.crispWhite,
      pantsColor: P.oliveShorts,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'cap',
      hatColor: H.navy,
      sunglasses: true,
    });

    // 2 Poolside guests chatting beside courtyard fire pit
    addChatPair(
      'hotels',
      sonestaPt(-4.7, 0.36, 0.2),
      sonestaPt(-4.7, 0.36, 1.6),
      { prop: 'coffee', topColor: T.sageLinen, pantsColor: P.khaki, shorts: true, shortSleeve: true, hairStyle: 'bun', sunglasses: true },
      { prop: 'coffee', topColor: T.resortTurquoise, pantsColor: P.khaki, shorts: true, shortSleeve: true, hairStyle: 'short', sunglasses: true }
    );
  }

  // 5B. Holiday Inn Express Airport North (6 people)
  {
    const hA = helpers.anchors.hie;

    // Front-Desk Concierge behind curved cobalt IHG desk
    addPed({
      zone: 'hotels',
      mode: 'idle_staff',
      outdoor: false,
      pos: helpers.anchorToWorld(hA, -7.75, 0.04, -0.4),
      yaw: hA.rotY + Math.PI * 0.5,
      topColor: T.staffRoyal,
      pantsColor: P.charcoalSlacks,
      shortSleeve: false,
      hairStyle: 'bun',
      avoidable: false,
    });

    // 2 Guests at Express Start Hot Breakfast Bar
    addPed({
      zone: 'hotels',
      mode: 'idle_chat',
      outdoor: false,
      pos: helpers.anchorToWorld(hA, 1.45, 0.04, -1.95),
      yaw: hA.rotY + Math.PI,
      prop: 'coffee',
      topColor: T.creamKnit,
      pantsColor: P.darkDenim,
      hairStyle: 'short',
    });
    addPed({
      zone: 'hotels',
      mode: 'walk',
      outdoor: false,
      waypoints: [
        helpers.anchorToWorld(hA, 4.1, 0.04, -2.0),
        helpers.anchorToWorld(hA, 3.2, 0.04, 1.2),
        helpers.anchorToWorld(hA, -2.2, 0.04, 0.8),
      ],
      speed: 1.06,
      startProgress: 0.48,
      prop: 'coffee',
      topColor: T.skyPolo,
      pantsColor: P.khaki,
      shortSleeve: true,
      hairStyle: 'medium',
    });

    // 2 Guests seated at Formula Blue breakfast dining booth (sipping coffee!)
    const hieSeed = (nextChatGroup++) * 2.1;
    addPed({
      zone: 'hotels',
      mode: 'seated',
      seatStyle: 'chair',
      outdoor: false,
      pos: helpers.anchorToWorld(hA, 6.47, 0.50, -1.32),
      yaw: hA.rotY,
      prop: 'coffee',
      topColor: T.terracotta,
      pantsColor: P.navyChinos,
      hairStyle: 'short',
      chatRole: 0,
      chatGroupSeed: hieSeed,
      avoidable: false,
    });
    addPed({
      zone: 'hotels',
      mode: 'seated',
      seatStyle: 'chair',
      outdoor: false,
      pos: helpers.anchorToWorld(hA, 6.47, 0.50, 0.92),
      yaw: hA.rotY + Math.PI,
      prop: 'coffee',
      topColor: T.sageLinen,
      pantsColor: P.darkDenim,
      hairStyle: 'ponytail',
      chatRole: 1,
      chatGroupSeed: hieSeed,
      avoidable: false,
    });

    // 1 Guest strolling outside HIE near patio pool & porte-cochere
    addPed({
      zone: 'hotels',
      mode: 'walk',
      waypoints: [
        helpers.venueLocalToWorld([138, 0, 6], -Math.PI * 0.5, 7.2, 0.02, 1.6),
        helpers.venueLocalToWorld([138, 0, 6], -Math.PI * 0.5, 7.2, 0.02, 6.4),
      ],
      speed: 1.15,
      startProgress: 0.3,
      topColor: T.resortTurquoise,
      pantsColor: P.khaki,
      shorts: true,
      shortSleeve: true,
      hairStyle: 'cap',
      hatColor: H.cream,
      sunglasses: true,
    });
  }

  // ===========================================================================
  // ZONE 6: DOWNTOWN NIGHTLIFE (Cornish Pasty / Valley Bar) & RALLY III -> 14 people
  // ===========================================================================
  // 6A. Downtown Nightlife (7 people)
  {
    const nlPos = [-24, 0, 16.5];
    const nlRot = Math.PI;
    const nlPt = (lx, ly, lz) => helpers.venueLocalToWorld(nlPos, nlRot, lx, ly, lz);

    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      outdoor: false,
      waypoints: [nlPt(-15.2, 0.24, 3.6), nlPt(13.8, 0.24, 3.6)],
      speed: 1.18,
      startProgress: 0.18,
      topColor: T.burgundyCoat,
      pantsColor: P.blackPants,
      hairStyle: 'medium',
    });
    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      outdoor: false,
      waypoints: [nlPt(12.8, 0.24, 5.4), nlPt(-14.6, 0.24, 5.4)],
      speed: 1.24,
      startProgress: 0.62,
      topColor: T.camelCoat,
      pantsColor: P.darkDenim,
      hairStyle: 'short',
    });

    // Evening chatting pair outside Valley Bar neon alley
    addChatPair(
      'nightlife_rally',
      nlPt(-11.8, 0.24, 4.4),
      nlPt(-10.4, 0.24, 4.6),
      { outdoor: false, topColor: T.noirBlack, pantsColor: P.charcoalSlacks, hairStyle: 'bun' },
      { outdoor: false, topColor: T.slateJacket, pantsColor: P.darkDenim, hairStyle: 'short' }
    );

    // Cornish Pasty Co pub bartender
    const cpA = helpers.anchors.cornish;
    addPed({
      zone: 'nightlife_rally',
      mode: 'idle_staff',
      outdoor: false,
      pos: helpers.anchorToWorld(cpA, 0.0, 0.04, -3.08),
      yaw: cpA.rotY,
      topColor: T.noirBlack,
      pantsColor: P.blackPants,
      shortSleeve: true,
      hairStyle: 'short',
      avoidable: false,
    });

    // 2 Valley Bar speakeasy patrons chatting inside Rose Room
    const vbA = helpers.anchors.valleybar;
    addChatPair(
      'nightlife_rally',
      helpers.anchorToWorld(vbA, -0.55, 0.04, 0.65),
      helpers.anchorToWorld(vbA, 0.75, 0.04, 0.85),
      { outdoor: false, topColor: T.burgundyCoat, pantsColor: P.blackPants, hairStyle: 'medium' },
      { outdoor: false, topColor: T.navyBlazer, pantsColor: P.charcoalSlacks, hairStyle: 'short' }
    );
  }

  // 6B. Rally III Obsidian Plaza & Crimson Red Carpet (7 people)
  {
    const rPos = [110, 0, 118];
    const rRot = Math.PI;
    const rPt = (lx, ly, lz) => helpers.venueLocalToWorld(rPos, rRot, lx, ly, lz);

    // 4 VIP/GA crowd lining BOTH sides of the red carpet outside velvet ropes
    const carpetCrowd = [
      { lx: -5.25, lz: 9.2, localYaw: Math.PI * 0.48, top: T.noirBlack, style: 'short', prop: null },
      { lx: -5.25, lz: 13.6, localYaw: Math.PI * 0.54, top: T.burgundyCoat, style: 'medium', prop: 'phone' },
      { lx: 5.25, lz: 10.4, localYaw: -Math.PI * 0.52, top: T.slateJacket, style: 'ponytail', prop: null },
      { lx: 5.25, lz: 14.8, localYaw: -Math.PI * 0.46, top: T.noirBlack, style: 'short', prop: 'phone' },
    ];
    carpetCrowd.forEach((cc, i) => {
      addPed({
        zone: 'nightlife_rally',
        mode: 'idle_chat',
        outdoor: false,
        pos: rPt(cc.lx, 0.24, cc.lz),
        yaw: rRot + cc.localYaw,
        prop: cc.prop,
        topColor: cc.top,
        pantsColor: P.blackPants,
        shortSleeve: false,
        hairStyle: cc.style,
        shoeColor: palettes.shoes[1],
        chatRole: i % 2,
      });
    });

    // 3 Attendees strolling down the crimson red carpet & monolith aisles
    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      outdoor: false,
      waypoints: [
        rPt(-2.45, 0.30, 16.4),
        rPt(-2.45, 0.30, 6.6),
        rPt(-2.45, 0.24, 3.0),
      ],
      speed: 1.20,
      startProgress: 0.25,
      topColor: T.navyBlazer,
      pantsColor: P.blackPants,
      shortSleeve: false,
      hairStyle: 'short',
      shoeColor: palettes.shoes[1],
    });
    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      outdoor: false,
      waypoints: [
        rPt(2.45, 0.24, 3.0),
        rPt(2.45, 0.30, 6.6),
        rPt(2.45, 0.30, 16.4),
      ],
      speed: 1.26,
      startProgress: 0.58,
      topColor: T.amfestRed,
      pantsColor: P.charcoalSlacks,
      shortSleeve: false,
      hairStyle: 'bun',
      shoeColor: palettes.shoes[1],
    });
    addPed({
      zone: 'nightlife_rally',
      mode: 'walk',
      outdoor: false,
      waypoints: [
        rPt(0.0, 0.30, 15.8),
        rPt(0.0, 0.30, 7.2),
      ],
      speed: 1.08,
      startProgress: 0.42,
      prop: 'phone',
      topColor: T.camelCoat,
      pantsColor: P.blackPants,
      shortSleeve: false,
      hairStyle: 'medium',
      shoeColor: palettes.shoes[1],
    });
  }

  return { specs, cafeTables, zoneCounts };
}

// -----------------------------------------------------------------------------
// 6. PATH SAMPLER (ZERO-ALLOCATION OUT-OBJECT PATTERN)
// -----------------------------------------------------------------------------

function buildPathData(waypoints, loopType) {
  if (!waypoints || waypoints.length < 2) return null;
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

function samplePathInto(path, dist, dir, out) {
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
      out.x = lerp(a.x, b.x, t);
      out.y = lerp(a.y, b.y, t);
      out.z = lerp(a.z, b.z, t);
      const dx = (b.x - a.x) * headingFlip * dir;
      const dz = (b.z - a.z) * headingFlip * dir;
      out.yaw = Math.atan2(dx, dz);
      return;
    }
    acc += segL;
  }
  const p0 = path.pts[0];
  out.x = p0.x;
  out.y = p0.y;
  out.z = p0.z;
  out.yaw = 0;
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

  const rng = createRng(20261218);
  const palettes = createColorPalettes(THREE);
  const helpers = createWorldHelpers(THREE, world, venues);
  const { specs, cafeTables, zoneCounts } = buildPedestrianSpecs(rng, palettes, helpers);

  // Track resources for clean dispose()
  const geos = [];
  const mats = [];
  const texs = [];
  const trackGeo = (g) => { geos.push(g); return g; };
  const trackMat = (m) => { mats.push(m); return m; };
  const trackTex = (t) => { texs.push(t); return t; };

  // Build shared smooth stylized human & prop geometries
  const headGeo = trackGeo(createSmoothHeadGeo(THREE));
  const neckGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.056, 0.115, 8, 1, true));
  const torsoGeo = trackGeo(createSmoothTorsoGeo(THREE));
  const pelvisGeo = trackGeo(createSmoothPelvisGeo(THREE));
  const upperArmGeo = trackGeo(createTaperedCapsuleLimbGeo(THREE, 0.048, 0.039, 0.255, 7));
  const forearmGeo = trackGeo(createTaperedCapsuleLimbGeo(THREE, 0.038, 0.030, 0.240, 7));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.035, 6, 4));
  handGeo.scale(0.84, 1.12, 0.96);
  const thighGeo = trackGeo(createTaperedCapsuleLimbGeo(THREE, 0.070, 0.052, 0.390, 7));
  const calfGeo = trackGeo(createTaperedCapsuleLimbGeo(THREE, 0.051, 0.037, 0.350, 7));
  const shoeGeo = trackGeo(createSmoothSneakerGeo(THREE));

  // Snug skull-hugging hair & headwear geometries
  const hairShortGeo = trackGeo(createFittedSkullCapGeo(THREE));
  const hairMediumGeo = trackGeo(createMediumBobHairGeo(THREE));
  const hairPonytailGeo = trackGeo(createPonytailHairGeo(THREE));
  const hairBunGeo = trackGeo(createBunHairGeo(THREE));
  const hatCapGeo = trackGeo(createBaseballCapGeo(THREE));
  const hatSunhatGeo = trackGeo(createSunhatGeo(THREE));
  const sunglassesGeo = trackGeo(createSunglassesGeo(THREE));

  // Props & shadow disc geometries
  const props = createPropGeometries(THREE);
  Object.values(props).forEach(trackGeo);

  // Shared InstancedMesh materials (white base color so per-instance setColorAt renders true!)
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, metalness: 0.02 }));
  const fabricMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.03 }));
  const hairMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.05 }));
  const shoeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.05 }));
  const glassesMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.14, metalness: 0.52 }));
  const cupMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.04 }));
  const phoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.20, metalness: 0.45 }));
  const clearBagGlassMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xdff4ff,
    roughness: 0.10,
    metalness: 0.12,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const cartRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd91d36, roughness: 0.36, metalness: 0.16 }));
  const cartChromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbac2cc, roughness: 0.26, metalness: 0.76 }));
  const furMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.02 }));
  const cafeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.10 }));
  const shadowTex = trackTex(createSoftShadowTexture(THREE));
  const shadowDiscMat = trackMat(new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  }));

  // Compute exact tight capacities per InstancedMesh bucket
  const totalPeds = specs.length;
  let capShort = 0, capMedium = 0, capPonytail = 0, capBun = 0, capCap = 0, capSunhat = 0;
  let capGlasses = 0, capCup = 0, capPhone = 0, capClearBag = 0, capCart = 0, capDog = 0, capCafeChair = 0;

  for (let i = 0; i < totalPeds; i++) {
    const s = specs[i];
    if (s.hairStyle === 'short') capShort++;
    else if (s.hairStyle === 'medium') capMedium++;
    else if (s.hairStyle === 'ponytail') capPonytail++;
    else if (s.hairStyle === 'bun') capBun++;
    else if (s.hairStyle === 'cap') { capCap++; capShort++; } // natural hair under cap
    else if (s.hairStyle === 'sunhat') { capSunhat++; capMedium++; } // natural hair under sunhat

    if (s.sunglasses) capGlasses++;
    if (s.prop === 'coffee' || s.prop === 'soda') capCup++;
    if (s.prop === 'phone') capPhone++;
    if (s.prop === 'clearbag') capClearBag++;
    if (s.prop === 'cart') capCart++;
    if (s.prop === 'dog') capDog++;
    if (s.withCafeChair) capCafeChair++;
  }

  // Factory for lean GPU-InstancedMesh buckets (castShadow = false ALWAYS!)
  const buckets = [];
  const initMat = new THREE.Matrix4();
  const initCol = new THREE.Color(0xffffff);

  function createBucket(name, geo, mat, capacity, useColor = true) {
    const cap = Math.max(1, capacity);
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    // Pre-initialize identity matrices & instanceColor buffer once so update() allocates ZERO heap memory!
    for (let i = 0; i < cap; i++) {
      mesh.setMatrixAt(i, initMat);
      if (useColor) mesh.setColorAt(i, initCol);
    }
    mesh.count = 0;
    mesh.visible = false;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);

    const bucket = { name, mesh, capacity: cap, count: 0, useColor };
    buckets.push(bucket);
    return bucket;
  }

  // --- 31 TOTAL InstancedMesh Draw Calls (< 45 budget, 0 shadow casters!) ---
  // Core Anatomy (10)
  const bHead = createBucket('Ped_Head', headGeo, skinMat, totalPeds, true);
  const bNeck = createBucket('Ped_Neck', neckGeo, skinMat, totalPeds, true);
  const bTorso = createBucket('Ped_Torso', torsoGeo, fabricMat, totalPeds, true);
  const bPelvis = createBucket('Ped_Pelvis', pelvisGeo, fabricMat, totalPeds, true);
  const bUpperArm = createBucket('Ped_UpperArm', upperArmGeo, fabricMat, totalPeds * 2, true);
  const bForearm = createBucket('Ped_Forearm', forearmGeo, fabricMat, totalPeds * 2, true);
  const bHand = createBucket('Ped_Hand', handGeo, skinMat, totalPeds * 2, true);
  const bThigh = createBucket('Ped_Thigh', thighGeo, fabricMat, totalPeds * 2, true);
  const bCalf = createBucket('Ped_Calf', calfGeo, fabricMat, totalPeds * 2, true);
  const bShoe = createBucket('Ped_Shoe', shoeGeo, shoeMat, totalPeds * 2, true);

  // Fitted Hair, Hats & Sunglasses (7)
  const bHairShort = createBucket('Ped_HairShort', hairShortGeo, hairMat, capShort, true);
  const bHairMedium = createBucket('Ped_HairMedium', hairMediumGeo, hairMat, capMedium, true);
  const bHairPonytail = createBucket('Ped_HairPonytail', hairPonytailGeo, hairMat, capPonytail, true);
  const bHairBun = createBucket('Ped_HairBun', hairBunGeo, hairMat, capBun, true);
  const bHatCap = createBucket('Ped_HatCap', hatCapGeo, fabricMat, capCap, true);
  const bHatSunhat = createBucket('Ped_HatSunhat', hatSunhatGeo, fabricMat, capSunhat, true);
  const bSunglasses = createBucket('Ped_Sunglasses', sunglassesGeo, glassesMat, capGlasses, true);

  // Zone-Authentic Props, Café Furniture & Dogs (13)
  const bCup = createBucket('Ped_PropCup', props.cupGeo, cupMat, capCup, true);
  const bPhone = createBucket('Ped_PropPhone', props.phoneGeo, phoneMat, capPhone, true);
  const bClearBagShell = createBucket('Ped_ClearBagShell', props.clearBagShell, clearBagGlassMat, capClearBag, false);
  const bClearBagTrim = createBucket('Ped_ClearBagTrim', props.clearBagTrim, fabricMat, capClearBag, true);
  const bCartRed = createBucket('Ped_CartRed', props.cartRedGeo, cartRedMat, capCart, false);
  const bCartFrame = createBucket('Ped_CartFrame', props.cartFrameGeo, cartChromeMat, capCart, false);
  const bCartGoods = createBucket('Ped_CartGoods', props.cartGoodsGeo, fabricMat, capCart, true);
  const bDogBody = createBucket('Ped_DogBody', props.dogBodyGeo, furMat, capDog, true);
  const bDogLeg = createBucket('Ped_DogLeg', props.dogLegGeo, furMat, capDog * 4, true);
  const bDogTail = createBucket('Ped_DogTail', props.dogTailGeo, furMat, capDog, true);
  const bLeash = createBucket('Ped_DogLeash', props.leashGeo, fabricMat, capDog, true);
  const bCafeChair = createBucket('Ped_CafeChair', props.cafeChairGeo, cafeMat, capCafeChair, true);
  const bCafeTable = createBucket('Ped_CafeTable', props.cafeTableGeo, cafeMat, cafeTables.length, true);

  // Soft Ground Contact Shadow Disc (1) -> Grand Total = 31 InstancedMeshes!
  const bShadow = createBucket('Ped_GroundShadow', props.shadowDiscGeo, shadowDiscMat, totalPeds + capDog + capCart, false);
  bShadow.mesh.renderOrder = 1;

  // Build runtime pedestrian agent array (zero Three.js Object3D overhead per person!)
  const agents = [];
  const initSample = { x: 0, y: 0, z: 0, yaw: 0 };

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const hasPath = (spec.mode === 'walk' || spec.mode === 'jog' || spec.mode === 'window_browse');
    const path = hasPath ? buildPathData(spec.waypoints, spec.loopType) : null;

    let initX = spec.pos.x;
    let initY = spec.pos.y;
    let initZ = spec.pos.z;
    let initYaw = spec.yaw;
    let pathDist = 0;

    if (path) {
      pathDist = spec.startProgress * path.totalLen;
      samplePathInto(path, pathDist, 1, initSample);
      initX = initSample.x;
      initY = initSample.y;
      initZ = initSample.z;
      initYaw = initSample.yaw;
    }

    const forearmColor = spec.shortSleeve ? spec.skinColor : spec.topColor;
    const calfColor = spec.shorts ? spec.skinColor : spec.pantsColor;

    agents.push({
      id: spec.id,
      zone: spec.zone,
      mode: spec.mode,
      prop: spec.prop,
      seatStyle: spec.seatStyle,
      withCafeChair: spec.withCafeChair,
      avoidable: spec.avoidable,
      path,
      pathDist,
      speed: spec.speed,
      baseX: initX,
      baseY: initY,
      baseZ: initZ,
      baseYaw: initYaw,
      browseLookYaw: spec.browseLookYaw,
      curX: initX,
      curY: initY,
      curZ: initZ,
      curYaw: initYaw,
      avoidX: 0,
      avoidZ: 0,
      stridePhase: spec.phase,
      idleSeed: spec.phase * 1.37 + i * 0.71,
      chatRole: spec.chatRole,
      chatGroupSeed: spec.chatGroupSeed,
      moveBlend: hasPath ? 1 : 0,
      scaleH: spec.scaleH,
      scaleW: spec.scaleW,
      skinColor: spec.skinColor,
      hairColor: spec.hairColor,
      hairStyle: spec.hairStyle,
      hatColor: spec.hatColor,
      sunglasses: spec.sunglasses,
      glassesColor: spec.glassesColor,
      topColor: spec.topColor,
      forearmColor,
      pantsColor: spec.pantsColor,
      calfColor,
      shoeColor: spec.shoeColor,
      dogColor: spec.dogColor,
      cupColor: spec.prop === 'soda' ? palettes.props.costcoSodaCup : palettes.props.coffeeCup,
      clearBagTrimColor: i % 3 === 0 ? palettes.props.clearBagTrimRed : palettes.props.clearBagTrimDark,
      cartGoodsColor: i % 2 === 0 ? palettes.props.cartGoodsCardboard : palettes.props.cartGoodsBlue,
    });
  }

  // ---------------------------------------------------------------------------
  // ZERO-ALLOCATION SCRATCH MATH OBJECTS FOR PER-FRAME FK & PACKING
  // ---------------------------------------------------------------------------
  const _mRoot = new THREE.Matrix4();
  const _mRig = new THREE.Matrix4();
  const _mHips = new THREE.Matrix4();
  const _mTorso = new THREE.Matrix4();
  const _mHead = new THREE.Matrix4();
  const _mLimbA = new THREE.Matrix4();
  const _mLimbB = new THREE.Matrix4();
  const _mEnd = new THREE.Matrix4();
  const _mLocal = new THREE.Matrix4();
  const _mExtra = new THREE.Matrix4();
  const _mDogRoot = new THREE.Matrix4();
  const _mDogBody = new THREE.Matrix4();

  const _vPos = new THREE.Vector3();
  const _vScale = new THREE.Vector3();
  const _vDir = new THREE.Vector3();
  const _vUp = new THREE.Vector3(0, 1, 0);
  const _qRot = new THREE.Quaternion();
  const _eRot = new THREE.Euler(0, 0, 0, 'YXZ');
  const _sampleOut = { x: 0, y: 0, z: 0, yaw: 0 };

  function composeLocal(out, px, py, pz, rx, ry, rz, sx, sy, sz) {
    _eRot.set(rx, ry, rz, 'YXZ');
    _qRot.setFromEuler(_eRot);
    _vPos.set(px, py, pz);
    _vScale.set(sx, sy, sz);
    out.compose(_vPos, _qRot, _vScale);
  }

  function pushInst(bucket, mat4, colorObj) {
    const idx = bucket.count;
    if (idx >= bucket.capacity) return;
    bucket.mesh.setMatrixAt(idx, mat4);
    if (bucket.useColor && colorObj) {
      bucket.mesh.setColorAt(idx, colorObj);
    }
    bucket.count = idx + 1;
  }

  const BASE_HIP_Y = 0.85;
  const DOG_LEG_OFFSETS = [
    [0.064, -0.055, 0.135],
    [-0.064, -0.055, 0.135],
    [0.064, -0.055, -0.135],
    [-0.064, -0.055, -0.135],
  ];

  /**
   * Computes articulated hierarchical pose in world space and writes all parts
   * directly into the compacted GPU InstancedMesh buffers (ZERO heap allocations).
   */
  function emitAgentInstances(a, elapsed) {
    const phase = a.stridePhase;
    const blend = a.moveBlend;
    const mode = a.mode;
    const prop = a.prop;
    const isJog = mode === 'jog';

    // 1. Root world matrix (position + heading yaw)
    composeLocal(_mRoot, a.curX, a.curY, a.curZ, 0, a.curYaw, 0, 1, 1, 1);

    // 2. Scaled inner rig
    composeLocal(_mRig, 0, 0, 0, 0, 0, 0, a.scaleW, a.scaleH, a.scaleW);
    _mRig.premultiply(_mRoot);

    // Soft ground contact shadow disc underneath pedestrian
    const shadowGroundY = (mode === 'seated' && a.withCafeChair)
      ? (a.curY - 0.44 + 0.015)
      : (mode === 'seated' ? a.curY - 0.46 : a.curY + 0.015);
    if (mode !== 'seated' || a.withCafeChair) {
      composeLocal(_mLocal, a.curX, shadowGroundY, a.curZ, 0, 0, 0, a.scaleW, 1, a.scaleW);
      pushInst(bShadow, _mLocal, null);
    }

    // Café bistro chair grounded directly under outdoor patio sitters
    if (a.withCafeChair) {
      composeLocal(_mLocal, a.curX, a.curY - 0.44, a.curZ, 0, a.curYaw, 0, 1, 1, 1);
      pushInst(bCafeChair, _mLocal, palettes.props.cafeChairDark);
    }

    // 3. Procedural Skeletal Joint Angles
    let hipY = BASE_HIP_Y;
    let hipRz = 0;
    let torsoRx = 0;
    let torsoRy = 0;
    let headRx = 0;
    let headRy = 0;
    let headRz = 0;
    let thighLRx = 0, thighRRx = 0;
    let calfLRx = 0, calfRRx = 0;
    let armLRx = 0, armLRy = 0, armLRz = 0.075;
    let armRRx = 0, armRRy = 0, armRRz = -0.075;
    let foreLRx = -0.10, foreRRx = -0.10;

    const breathe = Math.sin(elapsed * 2.1 + a.idleSeed);
    const sway = Math.sin(elapsed * 1.15 + a.idleSeed * 1.3);
    const headScan = Math.sin(elapsed * 0.68 + a.idleSeed * 1.9);

    if (mode === 'seated') {
      if (a.seatStyle === 'lounger') {
        hipY = 0.14;
        torsoRx = -0.62 + breathe * 0.015;
        headRx = 0.30;
        headRy = headScan * 0.24;
        thighLRx = -1.32;
        thighRRx = -1.26;
        calfLRx = 0.22;
        calfRRx = 0.30;
        armLRx = -0.16;
        foreLRx = -0.34;
        armRRx = -0.20;
        foreRRx = -0.42 + Math.sin(elapsed * 1.2 + a.idleSeed) * 0.08;
      } else {
        // Upright seated café / breakfast booth posture (thighs forward, shins down, sipping coffee!)
        hipY = 0.065;
        const turnWave = Math.sin(elapsed * 0.42 + a.chatGroupSeed);
        const speaking = a.chatRole === 0 ? smoothstep(-0.15, 0.35, turnWave) : smoothstep(0.15, -0.35, turnWave);
        const listening = 1.0 - speaking;
        const talkGest = Math.sin(elapsed * 2.8 + a.idleSeed);
        const nod = Math.sin(elapsed * 3.1 + a.idleSeed * 1.4) * Math.max(0, Math.sin(elapsed * 0.9 + a.idleSeed));

        torsoRx = 0.05 + breathe * 0.014 + speaking * 0.04;
        torsoRy = sway * 0.06;
        headRx = 0.03 + nod * 0.12 * listening;
        headRy = headScan * 0.18;
        headRz = sway * 0.04;

        thighLRx = -1.48;
        thighRRx = -1.46;
        calfLRx = 1.44;
        calfRRx = 1.42;

        // Left hand relaxes near table / gestures expressively when speaking
        armLRx = -0.36 - speaking * (0.14 + talkGest * 0.10);
        armLRy = -0.18;
        foreLRx = -0.82 - speaking * (0.18 + Math.abs(talkGest) * 0.16);

        // Right hand holds coffee / soda cup (periodic smooth sip!) or smartphone
        if (prop === 'coffee' || prop === 'soda') {
          const sipWave = Math.max(0, Math.sin(elapsed * 0.62 + a.idleSeed) - 0.55) / 0.45;
          const sip = sipWave * sipWave;
          armRRx = -0.34 - sip * 0.42;
          armRRy = 0.16 + sip * 0.18;
          foreRRx = -0.96 - sip * 0.62;
          headRx -= sip * 0.10;
        } else if (prop === 'phone') {
          armRRx = -0.44;
          armRRy = 0.24;
          foreRRx = -1.08;
          headRx = 0.22;
        } else {
          armRRx = -0.32;
          armRRy = 0.16;
          foreRRx = -0.76;
        }
      }
    } else {
      // Standing / Walking / Jogging / Window-Browsing / Chatting / Staff
      const thighAmp = (isJog ? 0.80 : 0.48) * blend;
      const kneeAmp = (isJog ? 1.12 : 0.58) * blend;
      const armAmp = (isJog ? 0.74 : 0.42) * blend;
      const bounceAmp = (isJog ? 0.048 : 0.022) * blend;

      const sL = Math.sin(phase);
      const sR = Math.sin(phase + Math.PI);

      thighLRx = -sL * thighAmp;
      thighRRx = -sR * thighAmp;
      calfLRx = Math.max(0, Math.sin(phase - 0.65)) * kneeAmp;
      calfRRx = Math.max(0, Math.sin(phase + Math.PI - 0.65)) * kneeAmp;

      hipY = BASE_HIP_Y + Math.abs(Math.cos(phase)) * bounceAmp + breathe * 0.004 * (1 - blend);
      hipRz = sL * 0.032 * blend + sway * 0.016 * (1 - blend);

      torsoRx = (isJog ? 0.13 : 0.03) * blend + breathe * 0.014 * (1 - blend);
      torsoRy = -sL * 0.072 * blend + sway * 0.045 * (1 - blend);

      headRy = headScan * (mode === 'idle_staff' ? 0.28 : 0.18) * (1 - blend * 0.6);
      headRx = Math.sin(elapsed * 1.4 + a.idleSeed) * 0.045 * (1 - blend * 0.6);

      // Opposite arm swing
      armLRx = sL * armAmp;
      armRRx = sR * armAmp;
      foreLRx = -(isJog ? 1.22 : 0.26) * blend - Math.max(0, -sL) * (isJog ? 0.34 : 0.22) * blend - 0.10 * (1 - blend);
      foreRRx = -(isJog ? 1.22 : 0.26) * blend - Math.max(0, -sR) * (isJog ? 0.34 : 0.22) * blend - 0.10 * (1 - blend);

      // Rich lifelike idle / conversation / browsing animations when slowed or stopped
      if (blend < 0.40) {
        const idleW = 1.0 - blend / 0.40;
        if (mode === 'idle_staff') {
          const waveCycle = Math.max(0, Math.sin(elapsed * 0.85 + a.idleSeed));
          armRRx = lerp(armRRx, -0.34 - waveCycle * 0.28, idleW);
          foreRRx = lerp(foreRRx, -0.68 - Math.sin(elapsed * 3.1 + a.idleSeed) * 0.16 * waveCycle, idleW);
          armLRx = lerp(armLRx, -0.18 + sway * 0.06, idleW);
          foreLRx = lerp(foreLRx, -0.50, idleW);
        } else if (mode === 'idle_chat') {
          // Alternating turn-taking conversation: speaker gestures naturally, listener nods!
          const turnWave = Math.sin(elapsed * 0.46 + a.chatGroupSeed);
          const speaking = a.chatRole === 0 ? smoothstep(-0.15, 0.35, turnWave) : smoothstep(0.15, -0.35, turnWave);
          const listening = 1.0 - speaking;
          const g1 = Math.sin(elapsed * 2.5 + a.idleSeed * 1.7);
          const g2 = Math.sin(elapsed * 1.9 + a.idleSeed * 2.3);
          const nod = Math.sin(elapsed * 3.4 + a.idleSeed) * Math.max(0, Math.sin(elapsed * 0.95 + a.idleSeed));

          armLRx = lerp(armLRx, -0.22 - speaking * (0.18 + g1 * 0.16), idleW);
          armLRy = lerp(0, -0.14 * speaking, idleW);
          foreLRx = lerp(foreLRx, -0.54 - speaking * (0.28 + Math.abs(g1) * 0.24), idleW);
          armRRx = lerp(armRRx, -0.18 - speaking * (0.14 + g2 * 0.12), idleW);
          armRRy = lerp(0, 0.12 * speaking, idleW);
          foreRRx = lerp(foreRRx, -0.46 - speaking * (0.22 + Math.abs(g2) * 0.18), idleW);
          headRx = lerp(headRx, nod * 0.14 * listening + g1 * 0.04 * speaking, idleW);
          headRz = lerp(headRz, sway * 0.05, idleW);
        } else if (mode === 'window_browse') {
          // Gently leaning & turning torso/head to inspect storefront display
          torsoRy = lerp(torsoRy, Math.sin(elapsed * 0.7 + a.idleSeed) * 0.22, idleW);
          headRy = lerp(headRy, Math.sin(elapsed * 0.85 + a.idleSeed) * 0.34, idleW);
          headRx = lerp(headRx, -0.05 + Math.sin(elapsed * 0.6 + a.idleSeed) * 0.08, idleW);
          armLRx = lerp(armLRx, -0.12, idleW);
          foreLRx = lerp(foreLRx, -0.36, idleW);
        }
      }

      // Prop-specific natural arm overrides
      if (prop === 'cart') {
        armLRx = -0.64 + Math.sin(phase) * 0.025 * blend;
        armRRx = -0.64 - Math.sin(phase) * 0.025 * blend;
        foreLRx = -0.42;
        foreRRx = -0.42;
      } else if (prop === 'coffee' || prop === 'soda') {
        const sipWave = Math.max(0, Math.sin(elapsed * 0.68 + a.idleSeed) - 0.55) / 0.45;
        const sip = sipWave * sipWave * (1.0 - blend * 0.72);
        armRRx = -0.24 - sip * 0.46;
        armRRy = 0.14 + sip * 0.16;
        foreRRx = -1.06 - sip * 0.52;
      } else if (prop === 'phone') {
        // Checking smartphone naturally when paused/browsing or walking slowly
        const glanceW = 1.0 - blend * 0.55;
        armRRx = lerp(armRRx, -0.46, glanceW);
        armRRy = lerp(armRRy, 0.24, glanceW);
        foreRRx = lerp(foreRRx, -1.06, glanceW);
        headRx = lerp(headRx, 0.24, glanceW * 0.85);
      } else if (prop === 'clearbag') {
        armRRx = -0.10 + sR * 0.12 * blend;
        foreRRx = -0.26;
      } else if (prop === 'dog') {
        armLRx = -0.30 + sL * 0.09 * blend;
        foreLRx = -0.42;
      }
    }

    // 4. Hips / Pelvis
    composeLocal(_mLocal, 0, hipY, 0, 0, 0, hipRz, 1, 1, 1);
    _mHips.multiplyMatrices(_mRig, _mLocal);
    pushInst(bPelvis, _mHips, a.pantsColor);

    // 5. Left & Right Legs (Seamless rounded ball-capped capsules!)
    // Left Leg (+X = +0.090)
    composeLocal(_mLocal, 0.090, -0.025, 0, thighLRx, 0, 0, 1, 1, 1);
    _mLimbA.multiplyMatrices(_mHips, _mLocal);
    pushInst(bThigh, _mLimbA, a.pantsColor);

    composeLocal(_mLocal, 0, -0.390, 0, calfLRx, 0, 0, 1, 1, 1);
    _mLimbB.multiplyMatrices(_mLimbA, _mLocal);
    pushInst(bCalf, _mLimbB, a.calfColor);

    composeLocal(_mLocal, 0, -0.435, 0, 0, 0, 0, 1, 1, 1);
    _mEnd.multiplyMatrices(_mLimbB, _mLocal);
    pushInst(bShoe, _mEnd, a.shoeColor);

    // Right Leg (-X = -0.090)
    composeLocal(_mLocal, -0.090, -0.025, 0, thighRRx, 0, 0, 1, 1, 1);
    _mLimbA.multiplyMatrices(_mHips, _mLocal);
    pushInst(bThigh, _mLimbA, a.pantsColor);

    composeLocal(_mLocal, 0, -0.390, 0, calfRRx, 0, 0, 1, 1, 1);
    _mLimbB.multiplyMatrices(_mLimbA, _mLocal);
    pushInst(bCalf, _mLimbB, a.calfColor);

    composeLocal(_mLocal, 0, -0.435, 0, 0, 0, 0, 1, 1, 1);
    _mEnd.multiplyMatrices(_mLimbB, _mLocal);
    pushInst(bShoe, _mEnd, a.shoeColor);

    // 6. Torso + Neck
    composeLocal(_mLocal, 0, 0.040, 0, torsoRx, torsoRy, 0, 1, 1, 1);
    _mTorso.multiplyMatrices(_mHips, _mLocal);
    pushInst(bTorso, _mTorso, a.topColor);

    composeLocal(_mLocal, 0, 0.505, 0.006, 0, 0, 0, 1, 1, 1);
    _mExtra.multiplyMatrices(_mTorso, _mLocal);
    pushInst(bNeck, _mExtra, a.skinColor);

    // 7. Smooth Contoured Head + Fitted Skull-Hugging Hair / Hat + Sleek Sunglasses
    composeLocal(_mLocal, 0, 0.605, 0.012, headRx, headRy, headRz, 1, 1, 1);
    _mHead.multiplyMatrices(_mTorso, _mLocal);
    pushInst(bHead, _mHead, a.skinColor);

    if (a.hairStyle === 'short') {
      pushInst(bHairShort, _mHead, a.hairColor);
    } else if (a.hairStyle === 'medium') {
      pushInst(bHairMedium, _mHead, a.hairColor);
    } else if (a.hairStyle === 'ponytail') {
      pushInst(bHairPonytail, _mHead, a.hairColor);
    } else if (a.hairStyle === 'bun') {
      pushInst(bHairBun, _mHead, a.hairColor);
    } else if (a.hairStyle === 'cap') {
      pushInst(bHatCap, _mHead, a.hatColor);
      // Natural hair peeking neatly beneath back & sides of baseball cap
      composeLocal(_mLocal, 0, -0.004, -0.002, 0, 0, 0, 0.985, 0.96, 0.985);
      _mExtra.multiplyMatrices(_mHead, _mLocal);
      pushInst(bHairShort, _mExtra, a.hairColor);
    } else if (a.hairStyle === 'sunhat') {
      pushInst(bHatSunhat, _mHead, a.hatColor);
      // Natural styled hair flowing cleanly under the resort sunhat
      composeLocal(_mLocal, 0, -0.005, 0, 0, 0, 0, 0.985, 0.96, 0.985);
      _mExtra.multiplyMatrices(_mHead, _mLocal);
      pushInst(bHairMedium, _mExtra, a.hairColor);
    }

    if (a.sunglasses) {
      pushInst(bSunglasses, _mHead, a.glassesColor);
    }

    // 8. Left Arm (+X = +0.205) + Hand (tracks exact hand pos for live dog leash!)
    composeLocal(_mLocal, 0.205, 0.400, 0, armLRx, armLRy, armLRz, 1, 1, 1);
    _mLimbA.multiplyMatrices(_mTorso, _mLocal);
    pushInst(bUpperArm, _mLimbA, a.topColor);

    composeLocal(_mLocal, 0, -0.255, 0, foreLRx, 0, 0, 1, 1, 1);
    _mLimbB.multiplyMatrices(_mLimbA, _mLocal);
    pushInst(bForearm, _mLimbB, a.forearmColor);

    composeLocal(_mLocal, 0, -0.260, 0.004, 0, 0, 0, 1, 1, 1);
    _mEnd.multiplyMatrices(_mLimbB, _mLocal);
    pushInst(bHand, _mEnd, a.skinColor);

    // Save exact world position of left hand for live dog leash attachment
    const handLX = _mEnd.elements[12];
    const handLY = _mEnd.elements[13];
    const handLZ = _mEnd.elements[14];

    // 9. Right Arm (-X = -0.205) + Hand + Held Props (Coffee, Soda, Phone, Clear Tote)
    composeLocal(_mLocal, -0.205, 0.400, 0, armRRx, armRRy, armRRz, 1, 1, 1);
    _mLimbA.multiplyMatrices(_mTorso, _mLocal);
    pushInst(bUpperArm, _mLimbA, a.topColor);

    composeLocal(_mLocal, 0, -0.255, 0, foreRRx, 0, 0, 1, 1, 1);
    _mLimbB.multiplyMatrices(_mLimbA, _mLocal);
    pushInst(bForearm, _mLimbB, a.forearmColor);

    composeLocal(_mLocal, 0, -0.260, 0.004, 0, 0, 0, 1, 1, 1);
    _mEnd.multiplyMatrices(_mLimbB, _mLocal);
    pushInst(bHand, _mEnd, a.skinColor);

    if (prop === 'coffee' || prop === 'soda') {
      composeLocal(_mLocal, 0, -0.265, 0.052, Math.PI * 0.5, 0, 0, 1, 1, 1);
      _mExtra.multiplyMatrices(_mLimbB, _mLocal);
      pushInst(bCup, _mExtra, a.cupColor);
    } else if (prop === 'phone') {
      composeLocal(_mLocal, 0.015, -0.275, 0.042, 1.15, 0, 0.15, 1, 1, 1);
      _mExtra.multiplyMatrices(_mLimbB, _mLocal);
      pushInst(bPhone, _mExtra, palettes.props.phoneDark);
    } else if (prop === 'clearbag') {
      const bagSwing = -Math.sin(phase + Math.PI) * 0.14 * blend;
      composeLocal(_mLocal, -0.04, -0.255, 0.015, bagSwing, 0, 0, 1, 1, 1);
      _mExtra.multiplyMatrices(_mLimbB, _mLocal);
      pushInst(bClearBagShell, _mExtra, null);
      pushInst(bClearBagTrim, _mExtra, a.clearBagTrimColor);
    }

    // 10. Grounded Companion Props (Costco Red Shopping Cart / Cute Mini-Dog + Live Leash)
    if (prop === 'cart') {
      composeLocal(_mLocal, 0, 0, 0.74, 0, 0, 0, 1, 1, 1);
      _mExtra.multiplyMatrices(_mRoot, _mLocal);
      pushInst(bCartRed, _mExtra, null);
      pushInst(bCartFrame, _mExtra, null);
      pushInst(bCartGoods, _mExtra, a.cartGoodsColor);

      // Soft shadow disc beneath shopping cart
      composeLocal(_mLocal, _mExtra.elements[12], a.curY + 0.014, _mExtra.elements[14], 0, 0, 0, 1.15, 1, 1.35);
      pushInst(bShadow, _mLocal, null);
    } else if (prop === 'dog') {
      const dPhase = phase * 1.9;
      const dAmp = 0.54 * blend;
      const dBounce = Math.abs(Math.sin(dPhase)) * 0.020 * blend;

      composeLocal(_mLocal, 0.36, 0, 1.04, 0, 0, 0, 1, 1, 1);
      _mDogRoot.multiplyMatrices(_mRoot, _mLocal);

      // Soft shadow disc beneath mini-dog
      composeLocal(_mLocal, _mDogRoot.elements[12], a.curY + 0.014, _mDogRoot.elements[14], 0, 0, 0, 0.62, 1, 0.78);
      pushInst(bShadow, _mLocal, null);

      composeLocal(_mLocal, 0, 0.255 + dBounce, 0, Math.sin(dPhase * 0.5) * 0.04 * blend, 0, 0, 1, 1, 1);
      _mDogBody.multiplyMatrices(_mDogRoot, _mLocal);
      pushInst(bDogBody, _mDogBody, a.dogColor);

      // 4 Smooth animated trotting dog legs
      for (let li = 0; li < 4; li++) {
        const off = DOG_LEG_OFFSETS[li];
        const legRx = (li === 0 || li === 3) ? -Math.sin(dPhase) * dAmp : -Math.sin(dPhase + Math.PI) * dAmp;
        composeLocal(_mLocal, off[0], off[1], off[2], legRx, 0, 0, 1, 1, 1);
        _mExtra.multiplyMatrices(_mDogBody, _mLocal);
        pushInst(bDogLeg, _mExtra, a.dogColor);
      }

      // Happy wagging tail
      const wag = Math.sin(elapsed * 9.5 + a.idleSeed) * 0.48;
      composeLocal(_mLocal, 0, 0.045, -0.195, -0.68, 0, wag, 1, 1, 1);
      _mExtra.multiplyMatrices(_mDogBody, _mLocal);
      pushInst(bDogTail, _mExtra, a.dogColor);

      // Live leash connecting owner's exact left hand to dog's collar!
      composeLocal(_mLocal, 0, 0.095, 0.185, 0, 0, 0, 1, 1, 1);
      _mExtra.multiplyMatrices(_mDogBody, _mLocal);
      const collarX = _mExtra.elements[12];
      const collarY = _mExtra.elements[13];
      const collarZ = _mExtra.elements[14];

      const ldx = collarX - handLX;
      const ldy = collarY - handLY;
      const ldz = collarZ - handLZ;
      const lLen = Math.hypot(ldx, ldy, ldz);
      if (lLen > 0.02) {
        _vDir.set(ldx / lLen, ldy / lLen, ldz / lLen);
        _qRot.setFromUnitVectors(_vUp, _vDir);
        _vPos.set((handLX + collarX) * 0.5, (handLY + collarY) * 0.5, (handLZ + collarZ) * 0.5);
        _vScale.set(1, lLen, 1);
        _mExtra.compose(_vPos, _qRot, _vScale);
        pushInst(bLeash, _mExtra, palettes.props.leashLeather);
      }
    }
  }

  let elapsed = 0;
  let disposed = false;

  function flushBuckets() {
    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      b.mesh.count = b.count;
      b.mesh.visible = b.count > 0;
      if (b.count > 0) {
        b.mesh.instanceMatrix.needsUpdate = true;
        if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  function update(dt, playerPos = null, truckPos = null, cameraPos = null) {
    if (disposed) return;

    const safeDt = (Number.isFinite(dt) && dt > 0) ? Math.min(dt, 0.1) : 0;
    elapsed += safeDt;

    // Determine culling center: cameraPos || playerPos || truckPos
    let refPos = null;
    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z)) {
      refPos = cameraPos;
    } else if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z)) {
      refPos = playerPos;
    } else if (truckPos && Number.isFinite(truckPos.x) && Number.isFinite(truckPos.z)) {
      refPos = truckPos;
    }

    const hasPlayer = Boolean(playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z));
    const hasTruck = Boolean(truckPos && Number.isFinite(truckPos.x) && Number.isFinite(truckPos.z));

    // Reset all compacted bucket counts
    for (let i = 0; i < buckets.length; i++) {
      buckets[i].count = 0;
    }

    // Emit café patio bistro tables within 110m
    for (let i = 0; i < cafeTables.length; i++) {
      const ct = cafeTables[i];
      if (refPos) {
        const dx = ct.x - refPos.x;
        const dz = ct.z - refPos.z;
        if (dx * dx + dz * dz > CULL_DISTANCE_SQ) continue;
      }
      composeLocal(_mLocal, ct.x, ct.y, ct.z, 0, ct.yaw, 0, 1, 1, 1);
      pushInst(bCafeTable, _mLocal, palettes.props.cafeTableWood);
    }

    const dampAvoid = safeDt > 0 ? 1 - Math.exp(-5.5 * safeDt) : 0;
    const dampYaw = safeDt > 0 ? 1 - Math.exp(-6.5 * safeDt) : 1;
    const dampBlend = safeDt > 0 ? 1 - Math.exp(-7.5 * safeDt) : 1;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];

      // 1. Strict 110m distance culling (skip ALL animation & instance emission!)
      if (refPos) {
        const cdx = a.curX - refPos.x;
        const cdz = a.curZ - refPos.z;
        if (cdx * cdx + cdz * cdz > CULL_DISTANCE_SQ) {
          continue;
        }
      }

      // 2. Smooth Player & Truck Avoidance (~4.5m / 5.2m sidestep & yield)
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
          const push = clamp((1.0 - bestRatio) * 1.45, 0, 1.25);
          targetAvoidX = nx * push;
          targetAvoidZ = nz * push;
          speedScale = clamp((bestRatio - 0.45) / 0.45, 0, 1);
          awayYaw = Math.atan2(nx, nz);
        }
      }

      a.avoidX = lerp(a.avoidX, targetAvoidX, dampAvoid);
      a.avoidZ = lerp(a.avoidZ, targetAvoidZ, dampAvoid);

      // 3. Natural Lifelike Behavior Speed Modulation (window-browsing pauses & casual strolls!)
      let behaviorSpeedMult = 1.0;
      let isWindowPaused = false;
      if (a.mode === 'window_browse') {
        // Alternates between ~4.5s browsing pause (facing storefront) and ~5.5s slow stroll
        const cycle = Math.sin(elapsed * 0.58 + a.idleSeed);
        if (cycle < 0.08) {
          behaviorSpeedMult = 0.0;
          isWindowPaused = true;
        } else {
          behaviorSpeedMult = smoothstep(0.08, 0.35, cycle);
        }
      } else if (a.mode === 'walk' && a.prop !== 'cart') {
        // Occasional natural brief glance pause so walkers don't look robotic
        const glanceCycle = Math.sin(elapsed * 0.24 + a.idleSeed * 1.9);
        if (glanceCycle > 0.93) {
          behaviorSpeedMult = 0.0;
        }
      }

      // 4. Waypoint Integration & Smooth Heading
      let targetYaw = a.baseYaw;
      let actualSpeed = 0;

      if (a.path) {
        actualSpeed = a.speed * speedScale * behaviorSpeedMult;
        a.pathDist += actualSpeed * safeDt;
        samplePathInto(a.path, a.pathDist, 1, _sampleOut);
        a.baseX = _sampleOut.x;
        a.baseY = _sampleOut.y;
        a.baseZ = _sampleOut.z;
        a.baseYaw = _sampleOut.yaw;

        if (avoidActive && speedScale < 0.35) {
          targetYaw = awayYaw;
        } else if (isWindowPaused && a.browseLookYaw !== null) {
          targetYaw = a.browseLookYaw;
        } else {
          targetYaw = _sampleOut.yaw;
        }
      } else if (avoidActive) {
        targetYaw = awayYaw;
      }

      a.curX = a.baseX + a.avoidX;
      a.curY = a.baseY;
      a.curZ = a.baseZ + a.avoidZ;
      a.curYaw = safeDt > 0 ? lerpAngle(a.curYaw, targetYaw, dampYaw) : targetYaw;

      // 5. Smooth Stride Blend & Phase Integration
      const targetBlend = a.path ? clamp(actualSpeed / Math.max(a.speed * 0.45, 0.2), 0, 1) : 0;
      a.moveBlend = safeDt > 0 ? lerp(a.moveBlend, targetBlend, dampBlend) : targetBlend;

      if (a.path && actualSpeed > 0.02) {
        const strideRate = a.mode === 'jog' ? 3.2 : 4.25;
        a.stridePhase += actualSpeed * strideRate * safeDt;
      }

      // 6. Emit compacted GPU-instanced body parts, hair, sunglasses & props
      emitAgentInstances(a, elapsed);
    }

    flushBuckets();
  }

  // Initial pose pack (un-culled so scene is ready before first camera frame)
  update(0, null, null, null);

  function getCount() {
    return agents.length;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    for (let i = 0; i < buckets.length; i++) {
      const m = buckets[i].mesh;
      group.remove(m);
      if (typeof m.dispose === 'function') m.dispose();
    }
    buckets.length = 0;
    agents.length = 0;

    for (let i = 0; i < geos.length; i++) {
      if (geos[i] && typeof geos[i].dispose === 'function') geos[i].dispose();
    }
    geos.length = 0;

    for (let i = 0; i < mats.length; i++) {
      if (mats[i] && typeof mats[i].dispose === 'function') mats[i].dispose();
    }
    mats.length = 0;

    for (let i = 0; i < texs.length; i++) {
      if (texs[i] && typeof texs[i].dispose === 'function') texs[i].dispose();
    }
    texs.length = 0;
  }

  group.userData.zoneCounts = { ...zoneCounts };

  return {
    group,
    update,
    getCount,
    dispose,
  };
}

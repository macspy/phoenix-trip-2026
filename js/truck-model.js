/**
 * 2009 Ford F-150 XL SuperCab 4x4 — Modular Procedural 3D Vehicle (Three.js 0.170.0 ESM)
 *
 * Authentic 12th-Gen (2009 MY) Ford F-150 XL SuperCab 4x4 5.4L V8 Styleside:
 *   - Default Paint: Ford E4 Vermilion Red (#C4211D) w/ live applySpec() toggle to Royal Red Metallic (#7B171E)
 *   - Utilitarian XL Trim: Matte-black (#1E1E1E) 3-bar horizontal grille w/ honeycomb backing & Ford blue oval,
 *     matte-black steel front & rear bumpers, front 4x4 tow hooks, manual-fold XL mirrors & handles,
 *     17" grey styled-steel 6-lug wheels (#8B9096) w/ black center caps & chunky P265/70R17 AT tires
 *   - Open recessed spray-in bedliner pickup bed w/ road-trip cargo, spare tire under rear bed, DESERT 26 plate
 *
 * Coordinate convention:
 *   +Z = forward (nose/grille), -Z = rear (tailgate/bumper), +Y = up
 *   +X = driver side (left, LHD), -X = passenger side (right, whip antenna)
 *   Bottom of all 4 tires sits at EXACT y = 0.
 *
 * Public contract:
 *   export function createF150Truck(THREE, spec = {}) -> {
 *     group,
 *     update(dt, state),
 *     setHeadlights(on),
 *     applySpec(spec),
 *     dimensions: { length, width, height }
 *   }
 */

const PAINT_PRESETS = {
  vermilion: { paintColor: '#c4211d', paintMetalness: 0.22, paintRoughness: 0.34, paintClearcoat: 0.58 },
  royal: { paintColor: '#7b171e', paintMetalness: 0.42, paintRoughness: 0.28, paintClearcoat: 0.72 }
};

const DEFAULT_SPEC = {
  paintColor: '#c4211d',        // 2009 Ford E4 Vermilion Red (live toggleable to Royal Red #7B171E)
  paintMetalness: 0.22,
  paintRoughness: 0.34,
  paintClearcoat: 0.58,
  bedLength: 6.5,               // 6.5' (5.89m) default or 8.0' (6.35m)
  grilleFinish: 'matte-black',  // 'matte-black' | 'chrome' | 'body'
  bumperFinish: 'matte-black',  // 'matte-black' | 'dark-gray' | 'chrome' | 'body'
  flareFinish: 'matte-black',   // 'matte-black' | 'body'
  wheelStyle: 'steel',          // 'steel' (17" XL #8B9096 grey steel) | 'alloy'
  headlightStyle: 'chrome',     // 'chrome' | 'black'
  runningBoards: false,         // clean rugged XL rocker sill by default
  tonneauCover: false,          // false = open recessed spray-in bed w/ road-trip gear
  cargoVisible: true,
  driverVisible: true,
  plateText: 'DESERT 26',
  antennaHeight: 2.12
};

// Realistic 2009 F-150 SuperCab 4x4 meter constants
const TIRE_RADIUS = 0.40;       // ~31.5" P265/70R17 AT tire -> bottom of tires at EXACT y = 0
const TIRE_WIDTH = 0.275;
const RIM_RADIUS = 0.226;       // 17" wheel rim + bead lip
const TRACK_HALF = 0.855;       // 67.3" track; outer tire face ±0.992
const FRONT_AXLE_Z = 1.98;
const BASE_REAR_AXLE_Z = -1.69; // 3.67m (144.5") wheelbase for 6.5' bed SuperCab
const WHEEL_ARCH_R = 0.505;
const WHEEL_ARCH_Y = 0.43;
const BODY_HALF_W = 0.99;       // 1.98m body, ~2.02m across wheel-arch flares
const CAB_BACK_Z = -0.45;
const BED_FRONT_Z = -0.51;      // 6cm authentic cab-to-bed separation
const REAR_SECTION_FRONT_LOCAL_Z = 0.52; // Rigid front edge of rear wheel-arch bedside section
const SPRUNG_PIVOT_Y = 0.56;
const SPRUNG_PIVOT_Z = 0.15;
const STOCK_4X4_RAKE = 0.007;   // Subtle factory 4x4 rear-high stance rake (radians)

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(THREE, canvas, { repeatX = 1, repeatY = 1, srgb = true, anisotropy = 4 } = {}) {
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb && 'SRGBColorSpace' in THREE) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// Procedural Canvas Textures (Zero external image requests, crisp at 60 FPS)
// ============================================================================

function createFordOvalTexture(THREE) {
  const c = makeCanvas(256, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);

  // Outer chrome bezel oval
  ctx.beginPath();
  ctx.ellipse(128, 64, 122, 56, 0, 0, Math.PI * 2);
  const chromeGrad = ctx.createLinearGradient(0, 8, 0, 120);
  chromeGrad.addColorStop(0, '#f4f7fb');
  chromeGrad.addColorStop(0.45, '#9ea8b6');
  chromeGrad.addColorStop(0.55, '#596370');
  chromeGrad.addColorStop(1, '#dce3ec');
  ctx.fillStyle = chromeGrad;
  ctx.fill();

  // Heritage Ford Blue interior gradient
  ctx.beginPath();
  ctx.ellipse(128, 64, 112, 47, 0, 0, Math.PI * 2);
  const blueGrad = ctx.createRadialGradient(128, 42, 12, 128, 64, 116);
  blueGrad.addColorStop(0, '#1e66c7');
  blueGrad.addColorStop(0.55, '#0c3b85');
  blueGrad.addColorStop(1, '#061f4d');
  ctx.fillStyle = blueGrad;
  ctx.fill();

  // Inner silver pinstripe ring
  ctx.beginPath();
  ctx.ellipse(128, 64, 104, 40, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(235, 242, 252, 0.88)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Gloss specular crescent
  ctx.beginPath();
  ctx.ellipse(128, 44, 88, 18, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fill();

  // Stylized Ford script
  ctx.fillStyle = '#f6f9ff';
  ctx.font = 'italic 700 54px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillText('Ford', 128, 66);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createHoneycombTexture(THREE) {
  const c = makeCanvas(128, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Deep radiator shadow cavity behind honeycomb ribs
  ctx.fillStyle = '#0c0d0f';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#2b2e34';
  ctx.lineWidth = 3.2;
  const r = 12;
  const dx = r * 1.732;
  const dy = r * 1.5;

  for (let row = -1; row < 10; row++) {
    for (let col = -1; col < 10; col++) {
      const cx = col * dx + (row % 2 ? dx * 0.5 : 0);
      const cy = row * dy;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k + Math.PI / 6;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  return finalizeTexture(THREE, c, { repeatX: 4, repeatY: 1.8, srgb: true });
}

function createF150BadgeTexture(THREE) {
  const c = makeCanvas(256, 88);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 88);

  // Classic 12th-gen trapezoidal chrome/black fender emblem
  ctx.beginPath();
  ctx.moveTo(14, 10);
  ctx.lineTo(246, 10);
  ctx.lineTo(234, 78);
  ctx.lineTo(6, 78);
  ctx.closePath();
  ctx.fillStyle = '#cfd6de';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(20, 16);
  ctx.lineTo(239, 16);
  ctx.lineTo(229, 72);
  ctx.lineTo(13, 72);
  ctx.closePath();
  ctx.fillStyle = '#181b20';
  ctx.fill();

  ctx.fillStyle = '#eef2f7';
  ctx.font = '800 40px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('F-150', 26, 44);

  ctx.fillStyle = '#b9c2ce';
  ctx.font = '700 22px Arial, sans-serif';
  ctx.fillText('XL', 182, 46);

  return finalizeTexture(THREE, c, { srgb: true });
}

function create4x4DecalTexture(THREE) {
  const c = makeCanvas(256, 96);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);

  ctx.save();
  ctx.translate(128, 52);
  ctx.transform(1, 0, -0.22, 1, 0, 0);

  ctx.font = '900 58px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(235, 238, 244, 0.92)';
  ctx.strokeText('4x4', 0, 0);

  const grad = ctx.createLinearGradient(0, -28, 0, 28);
  grad.addColorStop(0, '#3a404a');
  grad.addColorStop(0.5, '#191c22');
  grad.addColorStop(1, '#585f6b');
  ctx.fillStyle = grad;
  ctx.fillText('4x4', 0, 0);

  ctx.fillStyle = '#e3e7ee';
  ctx.fillRect(-74, 28, 148, 5);
  ctx.fillStyle = '#d44d2e';
  ctx.fillRect(30, 28, 44, 5);
  ctx.restore();

  return finalizeTexture(THREE, c, { srgb: true });
}

function createLicensePlateTexture(THREE, plateText = 'DESERT 26') {
  const c = makeCanvas(256, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Southwest AZ/CA sunset plate (stylized — zero PII!)
  const sky = ctx.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#312648');
  sky.addColorStop(0.32, '#8b4156');
  sky.addColorStop(0.62, '#e2814c');
  sky.addColorStop(0.84, '#f5c378');
  sky.addColorStop(1, '#df9a5e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 128);

  // Sonoran mesa & saguaro silhouette along bottom
  ctx.fillStyle = '#3b2429';
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(0, 102);
  ctx.lineTo(34, 96);
  ctx.lineTo(50, 86);
  ctx.lineTo(94, 86);
  ctx.lineTo(108, 99);
  ctx.lineTo(164, 97);
  ctx.lineTo(182, 88);
  ctx.lineTo(222, 90);
  ctx.lineTo(256, 100);
  ctx.lineTo(256, 128);
  ctx.closePath();
  ctx.fill();

  ctx.fillRect(28, 78, 4, 22);
  ctx.fillRect(23, 84, 5, 3);
  ctx.fillRect(23, 79, 3, 6);
  ctx.fillRect(228, 76, 4, 24);
  ctx.fillRect(232, 82, 5, 3);
  ctx.fillRect(235, 77, 3, 6);

  ctx.strokeStyle = '#f6ebd8';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = '#fff5e4';
  ctx.font = '700 16px "Trebuchet MS", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SOUTHWEST · I-10', 128, 25);

  ctx.fillStyle = '#f3d158';
  ctx.fillRect(204, 14, 34, 14);
  ctx.fillStyle = '#1f1c18';
  ctx.font = '700 10px monospace';
  ctx.fillText('DEC 26', 221, 24);

  ctx.font = '900 40px "Arial Narrow", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255, 246, 232, 0.88)';
  ctx.strokeText(plateText, 128, 69);
  ctx.fillStyle = '#1d1624';
  ctx.fillText(plateText, 128, 69);

  ctx.fillStyle = '#f8e6cc';
  ctx.font = '700 12px Arial, sans-serif';
  ctx.fillText('PHOENIX RUN', 128, 113);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createBedlinerTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1c1d20';
  ctx.fillRect(0, 0, 256, 256);

  // Stamped longitudinal bed-floor ribs
  for (let x = 0; x < 256; x += 32) {
    const grad = ctx.createLinearGradient(x, 0, x + 32, 0);
    grad.addColorStop(0, '#141518');
    grad.addColorStop(0.25, '#26282c');
    grad.addColorStop(0.5, '#2b2d32');
    grad.addColorStop(0.75, '#1f2125');
    grad.addColorStop(1, '#141518');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 32, 256);
  }

  // Deterministic polyurethane spray-in bedliner pebble grain
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3600; i++) {
    const px = Math.floor(rand() * 256);
    const py = Math.floor(rand() * 256);
    const v = 18 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(px, py, 2, 2);
  }

  return finalizeTexture(THREE, c, { repeatX: 2, repeatY: 3, srgb: true });
}

function createTireTreadTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1a1b1e';
  ctx.fillRect(0, 0, 256, 256);

  // Chunky staggered P265/70R17 all-terrain tread blocks
  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const shift = (r % 2) * 16;

    ctx.fillStyle = '#2d3035';
    ctx.fillRect(4, y + 3, 52, rowH - 8);
    ctx.fillRect(200, y + 3 + (r % 2 ? 4 : -2), 52, rowH - 8);

    ctx.fillStyle = '#272a2f';
    ctx.fillRect(66, y + 4 + (shift ? 4 : 0), 54, rowH - 9);
    ctx.fillRect(136, y + 4 + (shift ? 0 : 4), 54, rowH - 9);

    ctx.fillStyle = '#121316';
    ctx.fillRect(12, y + rowH * 0.45, 36, 2);
    ctx.fillRect(208, y + rowH * 0.45, 36, 2);
  }

  ctx.fillStyle = '#101114';
  ctx.fillRect(58, 0, 7, 256);
  ctx.fillRect(123, 0, 10, 256);
  ctx.fillRect(191, 0, 7, 256);

  return finalizeTexture(THREE, c, { repeatX: 1, repeatY: 4, srgb: false });
}

function createHeadlightMainTexture(THREE, darkHousing = false) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  if (darkHousing) {
    bg.addColorStop(0, '#2c313a');
    bg.addColorStop(0.5, '#181b20');
    bg.addColorStop(1, '#303640');
  } else {
    bg.addColorStop(0, '#e8eef5');
    bg.addColorStop(0.5, '#9ea8b6');
    bg.addColorStop(1, '#d3dce6');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Upper parabolic high/low beam reflector bowl
  const upperGrad = ctx.createRadialGradient(128, 92, 14, 128, 92, 96);
  upperGrad.addColorStop(0, '#ffffff');
  upperGrad.addColorStop(0.3, '#eef4fb');
  upperGrad.addColorStop(0.68, '#8d97a6');
  upperGrad.addColorStop(1, '#4c5460');
  ctx.fillStyle = upperGrad;
  ctx.fillRect(14, 14, 228, 142);

  // Central halogen bulb shield cap
  ctx.fillStyle = '#c8d2de';
  ctx.beginPath();
  ctx.arc(128, 86, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5f6875';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Stacked lower reflector bay (classic 2009 square-cut F-150 optics)
  const lowerGrad = ctx.createLinearGradient(14, 168, 14, 242);
  lowerGrad.addColorStop(0, '#dae2ec');
  lowerGrad.addColorStop(0.5, '#7e8896');
  lowerGrad.addColorStop(1, '#c6d0dc');
  ctx.fillStyle = lowerGrad;
  ctx.fillRect(14, 168, 228, 74);

  // Subtle horizontal divider & dark housing perimeter gasket
  ctx.fillStyle = darkHousing ? '#121418' : '#58606d';
  ctx.fillRect(14, 156, 228, 10);

  ctx.strokeStyle = '#181a1e';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createTaillightTexture(THREE) {
  const c = makeCanvas(128, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Deep 12th-gen ruby red tall vertical taillight housing
  const redGrad = ctx.createLinearGradient(0, 0, 128, 0);
  redGrad.addColorStop(0, '#5c080c');
  redGrad.addColorStop(0.45, '#b81018');
  redGrad.addColorStop(0.85, '#920a10');
  redGrad.addColorStop(1, '#4c0609');
  ctx.fillStyle = redGrad;
  ctx.fillRect(0, 0, 128, 256);

  const topBulb = ctx.createRadialGradient(64, 62, 8, 64, 62, 52);
  topBulb.addColorStop(0, '#ff4838');
  topBulb.addColorStop(0.55, '#c4141c');
  topBulb.addColorStop(1, '#7a090f');
  ctx.fillStyle = topBulb;
  ctx.fillRect(10, 14, 108, 96);

  // Central clear reverse-light bar
  const revGrad = ctx.createLinearGradient(12, 118, 12, 154);
  revGrad.addColorStop(0, '#cbd4df');
  revGrad.addColorStop(0.5, '#f2f6fa');
  revGrad.addColorStop(1, '#adb7c4');
  ctx.fillStyle = revGrad;
  ctx.fillRect(14, 118, 100, 34);

  const lowBulb = ctx.createRadialGradient(64, 202, 8, 64, 202, 50);
  lowBulb.addColorStop(0, '#ef3228');
  lowBulb.addColorStop(0.6, '#aa0e16');
  lowBulb.addColorStop(1, '#68080c');
  ctx.fillStyle = lowBulb;
  ctx.fillRect(10, 160, 108, 82);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  for (let y = 18; y < 242; y += 10) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(116, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#17171a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 248);

  return finalizeTexture(THREE, c, { srgb: true });
}

// ============================================================================
// Geometry Helpers (Watertight, Zero Negative-Scale, Outward Normals)
// ============================================================================

/**
 * Extrudes a 2D side-profile Shape (shape X -> +Z, shape Y -> +Y) with thickness running inward from outerX.
 */
function createSideExtrudedMesh(THREE, shape, thickness, bevel, material, side, outerX = BODY_HALF_W) {
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 18
  });
  const mesh = new THREE.Mesh(geom, material);
  mesh.rotation.y = -Math.PI / 2; // local +X -> +Z, local +Y -> +Y, local +Z -> -X
  if (side > 0) {
    mesh.position.x = outerX - bevel;
  } else {
    mesh.position.x = -(outerX - bevel - thickness);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createQuadGeometry(THREE, p0, p1, p2, p3) {
  const positions = new Float32Array([
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p0[0], p0[1], p0[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

function createPolyGeometry(THREE, pts) {
  const pos = [];
  for (let i = 1; i < pts.length - 1; i++) {
    pos.push(
      pts[0][0], pts[0][1], pts[0][2],
      pts[i][0], pts[i][1], pts[i][2],
      pts[i + 1][0], pts[i + 1][1], pts[i + 1][2]
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function createStrut(THREE, pA, pB, width, depth, material, castShadow = true) {
  const vA = new THREE.Vector3(pA[0], pA[1], pA[2]);
  const vB = new THREE.Vector3(pB[0], pB[1], pB[2]);
  const dir = new THREE.Vector3().subVectors(vB, vA);
  const len = dir.length();
  const geom = new THREE.BoxGeometry(width, len, depth);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.addVectors(vA, vB).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Perfectly circular 12th-gen wheel-arch lip flare (baked geometry so X-flattening never distorts the ZY circle!).
 */
function createWheelArchFlare(THREE, centerZ, centerY, radius, material, side) {
  const arcGeom = new THREE.TorusGeometry(radius + 0.012, 0.044, 8, 24, Math.PI * 1.04);
  arcGeom.rotateZ(-0.02 * Math.PI); // Center symmetrically over +Y
  arcGeom.rotateY(Math.PI / 2);     // Place circular arch cleanly in the ZY plane
  arcGeom.scale(0.68, 1.0, 1.0);    // Flatten X protrusion ONLY (keeps ZY arch 100% circular!)
  const mesh = new THREE.Mesh(arcGeom, material);
  mesh.position.set(side * (BODY_HALF_W - 0.008), centerY, centerZ);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Recessed dark inner wheelhouse arch liner arching cleanly over +Y above each wheel.
 */
function createWheelWellLiner(THREE, centerZ, centerY, radius, material, side) {
  // CylinderGeometry: x = R sin(theta), z = R cos(theta).
  // theta in [0, PI] => x >= 0. After rotateZ(PI/2): y' = +x >= 0, arching cleanly over +Y!
  const linerGeom = new THREE.CylinderGeometry(
    radius - 0.012,
    radius - 0.012,
    0.35,
    20,
    1,
    true,
    -0.02 * Math.PI,
    1.04 * Math.PI
  );
  linerGeom.rotateZ(Math.PI / 2);
  const mesh = new THREE.Mesh(linerGeom, material);
  mesh.position.set(side * (BODY_HALF_W - 0.19), centerY, centerZ);
  return mesh;
}

/**
 * Builds shared wheel geometries once (reused across all 4 wheels to minimize GPU memory).
 */
function createSharedWheelGeometries(THREE) {
  const halfW = TIRE_WIDTH * 0.5;
  const pts = [
    new THREE.Vector2(RIM_RADIUS - 0.008, -halfW * 0.84),
    new THREE.Vector2(RIM_RADIUS + 0.024, -halfW * 0.96),
    new THREE.Vector2(TIRE_RADIUS - 0.075, -halfW * 1.02),
    new THREE.Vector2(TIRE_RADIUS - 0.024, -halfW * 0.97),
    new THREE.Vector2(TIRE_RADIUS - 0.004, -halfW * 0.82),
    new THREE.Vector2(TIRE_RADIUS, -halfW * 0.45),
    new THREE.Vector2(TIRE_RADIUS, halfW * 0.45),
    new THREE.Vector2(TIRE_RADIUS - 0.004, halfW * 0.82),
    new THREE.Vector2(TIRE_RADIUS - 0.024, halfW * 0.97),
    new THREE.Vector2(TIRE_RADIUS - 0.075, halfW * 1.02),
    new THREE.Vector2(RIM_RADIUS + 0.024, halfW * 0.96),
    new THREE.Vector2(RIM_RADIUS - 0.008, halfW * 0.84)
  ];
  const tireGeom = new THREE.LatheGeometry(pts, 28);
  tireGeom.rotateZ(Math.PI / 2);

  const lugGeom = new THREE.BoxGeometry(TIRE_WIDTH * 0.94, 0.024, 0.064);

  const barrelGeom = new THREE.CylinderGeometry(RIM_RADIUS, RIM_RADIUS, TIRE_WIDTH * 0.78, 22, 1, true);
  barrelGeom.rotateZ(Math.PI / 2);

  const lipGeom = new THREE.TorusGeometry(RIM_RADIUS - 0.006, 0.014, 8, 24);
  lipGeom.rotateY(Math.PI / 2);

  const faceGeom = new THREE.CylinderGeometry(RIM_RADIUS - 0.012, RIM_RADIUS - 0.012, 0.022, 22);
  faceGeom.rotateZ(Math.PI / 2);

  const slotGeom = new THREE.BoxGeometry(0.012, 0.044, 0.056);
  const spokeGeom = new THREE.BoxGeometry(0.026, RIM_RADIUS * 0.78, 0.044);

  const hubCapGeom = new THREE.CylinderGeometry(0.066, 0.075, 0.054, 16);
  hubCapGeom.rotateZ(Math.PI / 2);

  const lugNutGeom = new THREE.CylinderGeometry(0.011, 0.012, 0.022, 6);
  lugNutGeom.rotateZ(Math.PI / 2);

  const rotorGeom = new THREE.CylinderGeometry(0.165, 0.165, 0.018, 18);
  rotorGeom.rotateZ(Math.PI / 2);

  return { tireGeom, lugGeom, barrelGeom, lipGeom, faceGeom, slotGeom, spokeGeom, hubCapGeom, lugNutGeom, rotorGeom };
}

/**
 * Sculpted 4x4 All-Terrain Wheel (P265/70R17 AT tire + 17" XL grey styled-steel / optional alloy rim + 6 lugs + rotor).
 * Uses shared geometries + InstancedMesh for lugs, cooling slots, spokes, and lug nuts for mobile 60 FPS!
 * Spins around local X; lowest point sits at local y = -TIRE_RADIUS.
 */
function createAllTerrainWheel(THREE, materials, geoms, side) {
  const spinGroup = new THREE.Group();
  const halfW = TIRE_WIDTH * 0.5;
  const dummy = new THREE.Object3D();

  const tireMesh = new THREE.Mesh(geoms.tireGeom, materials.tire);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // 18 chunky outer AT shoulder tread lugs (1 draw call)
  const lugCount = 18;
  const lugInst = new THREE.InstancedMesh(geoms.lugGeom, materials.tireLug, lugCount);
  for (let i = 0; i < lugCount; i++) {
    const a = (i / lugCount) * Math.PI * 2;
    const r = TIRE_RADIUS - 0.0125;
    dummy.position.set(0, Math.cos(a) * r, Math.sin(a) * r);
    dummy.rotation.set(a, 0, 0);
    dummy.updateMatrix();
    lugInst.setMatrixAt(i, dummy.matrix);
  }
  lugInst.instanceMatrix.needsUpdate = true;
  spinGroup.add(lugInst);

  // Rim barrel, outer bead lip & 17" XL Grey Styled-Steel face
  spinGroup.add(new THREE.Mesh(geoms.barrelGeom, materials.rim));

  const lipMesh = new THREE.Mesh(geoms.lipGeom, materials.rim);
  lipMesh.position.x = side * (halfW * 0.78);
  spinGroup.add(lipMesh);

  const faceMesh = new THREE.Mesh(geoms.faceGeom, materials.rim);
  faceMesh.position.x = side * (halfW * 0.44);
  spinGroup.add(faceMesh);

  // 7 authentic XL styled-steel radial cooling slots (1 draw call)
  const steelSlotsInst = new THREE.InstancedMesh(geoms.slotGeom, materials.matteBlack, 7);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const r = RIM_RADIUS * 0.68;
    dummy.position.set(side * (halfW * 0.51), Math.cos(a) * r, Math.sin(a) * r);
    dummy.rotation.set(a, 0, 0);
    dummy.updateMatrix();
    steelSlotsInst.setMatrixAt(i, dummy.matrix);
  }
  steelSlotsInst.instanceMatrix.needsUpdate = true;
  spinGroup.add(steelSlotsInst);

  // Optional 6-spoke machined aluminum alloy overlay (1 draw call, hidden unless wheelStyle === 'alloy')
  const alloySpokesInst = new THREE.InstancedMesh(geoms.spokeGeom, materials.rim, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = RIM_RADIUS * 0.46;
    dummy.position.set(side * (halfW * 0.58), Math.cos(a) * r, Math.sin(a) * r);
    dummy.rotation.set(a, 0, 0);
    dummy.updateMatrix();
    alloySpokesInst.setMatrixAt(i, dummy.matrix);
  }
  alloySpokesInst.instanceMatrix.needsUpdate = true;
  alloySpokesInst.visible = false;
  spinGroup.add(alloySpokesInst);

  // Black XL center hub cap
  const hubCap = new THREE.Mesh(geoms.hubCapGeom, materials.hubCap);
  hubCap.position.x = side * (halfW * 0.62);
  spinGroup.add(hubCap);

  // 6 chrome/steel lug nuts — authentic Ford 6x135mm pattern (1 draw call)
  const lugNutsInst = new THREE.InstancedMesh(geoms.lugNutGeom, materials.chrome, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = 0.095;
    dummy.position.set(side * (halfW * 0.55), Math.cos(a) * r, Math.sin(a) * r);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    lugNutsInst.setMatrixAt(i, dummy.matrix);
  }
  lugNutsInst.instanceMatrix.needsUpdate = true;
  spinGroup.add(lugNutsInst);

  // Visible vented brake rotor disc tucked inside rim barrel
  const rotor = new THREE.Mesh(geoms.rotorGeom, materials.brakeRotor);
  rotor.position.x = side * (-halfW * 0.14);
  spinGroup.add(rotor);

  return { spinGroup, steelSlotsGroup: steelSlotsInst, alloySpokesGroup: alloySpokesInst };
}

/**
 * 1-draw-call pooled GPU desert dust puff system behind rear tires.
 */
function createDesertDustSystem(THREE) {
  const COUNT = 44;
  const positions = new Float32Array(COUNT * 3);
  const sizes = new Float32Array(COUNT);
  const alphas = new Float32Array(COUNT);
  const colors = new Float32Array(COUNT * 3);

  const particles = [];
  for (let i = 0; i < COUNT; i++) {
    particles.push({
      active: false,
      age: 0,
      life: 1,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      sizeStart: 0.4,
      sizeEnd: 2.0,
      maxAlpha: 0.35
    });
    positions[i * 3 + 1] = -10;
    sizes[i] = 0;
    alphas[i] = 0;
    colors[i * 3] = 0.84;
    colors[i * 3 + 1] = 0.68;
    colors[i * 3 + 2] = 0.52;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {},
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = clamp(aSize * (340.0 / dist), 1.0, 90.0);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 p = gl_PointCoord - vec2(0.5);
        float d = length(p);
        if (d > 0.5) discard;
        float puff = smoothstep(0.5, 0.08, d);
        float core = smoothstep(0.32, 0.0, d) * 0.16;
        gl_FragColor = vec4(vColor + vec3(core), puff * puff * vAlpha);
      }
    `
  });

  const points = new THREE.Points(geom, mat);
  points.frustumCulled = false;

  let spawnCursor = 0;
  let spawnAccum = 0;
  let wheelSideToggle = 1;

  function spawn(rearAxleZ, speedMps, steerAngle, offroadDust, isNight) {
    const idxSlot = spawnCursor;
    const p = particles[idxSlot];
    spawnCursor = (spawnCursor + 1) % COUNT;
    wheelSideToggle = -wheelSideToggle;

    const jitterX = (Math.random() - 0.5) * 0.18;
    const jitterY = Math.random() * 0.08;
    const boost = clamp(offroadDust, 0, 1.5);

    p.active = true;
    p.age = 0;
    p.life = 0.45 + Math.random() * 0.42 + boost * 0.25;
    p.x = wheelSideToggle * TRACK_HALF + jitterX;
    p.y = 0.12 + jitterY;
    p.z = rearAxleZ - 0.34 - Math.random() * 0.18;

    p.vx = (Math.random() - 0.5) * (0.45 + boost * 0.8) - steerAngle * speedMps * 0.14;
    p.vy = 0.38 + Math.random() * 0.55 + boost * 0.55;
    p.vz = -Math.max(4.0, speedMps * 0.85) - Math.random() * 1.4;

    p.sizeStart = 0.38 + boost * 0.28;
    p.sizeEnd = 1.55 + Math.random() * 0.95 + boost * 1.15;
    p.maxAlpha = clamp(0.11 + (speedMps / 40) * 0.14 + boost * 0.32, 0.08, 0.54);

    const cIdx = idxSlot * 3;
    if (isNight) {
      colors[cIdx] = 0.44 + Math.random() * 0.08;
      colors[cIdx + 1] = 0.37 + Math.random() * 0.06;
      colors[cIdx + 2] = 0.34 + Math.random() * 0.05;
    } else {
      colors[cIdx] = 0.83 + Math.random() * 0.09;
      colors[cIdx + 1] = 0.65 + Math.random() * 0.08;
      colors[cIdx + 2] = 0.47 + Math.random() * 0.07;
    }
  }

  function update(dt, rearAxleZ, speedMph, steerAngle, offroadDust, isNight) {
    const absSpeedMph = Math.abs(speedMph);
    const speedMps = absSpeedMph * 0.44704;
    const boost = clamp(offroadDust || 0, 0, 1.5);

    if (absSpeedMph > 5 || boost > 0.15) {
      const rate = clamp(absSpeedMph * 0.42 + boost * 28, 0, 46);
      spawnAccum += dt * rate;
      while (spawnAccum >= 1) {
        spawnAccum -= 1;
        spawn(rearAxleZ, speedMps, steerAngle, boost, isNight);
      }
    }

    for (let i = 0; i < COUNT; i++) {
      const p = particles[i];
      if (!p.active) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        alphas[i] = 0;
        sizes[i] = 0;
        positions[i * 3 + 1] = -10;
        continue;
      }
      const u = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt * (1 - u * 0.45);
      p.z += p.vz * dt;
      p.vx *= 1 - dt * 1.4;
      p.vz *= 1 - dt * 0.55;

      positions[i * 3] = p.x;
      positions[i * 3 + 1] = Math.max(0.06, p.y);
      positions[i * 3 + 2] = p.z;
      sizes[i] = p.sizeStart + (p.sizeEnd - p.sizeStart) * Math.pow(u, 0.72);
      const fadeIn = Math.min(1, u * 5.5);
      const fadeOut = Math.pow(1 - u, 1.45);
      alphas[i] = p.maxAlpha * fadeIn * fadeOut;
    }

    geom.attributes.position.needsUpdate = true;
    geom.attributes.aSize.needsUpdate = true;
    geom.attributes.aAlpha.needsUpdate = true;
    geom.attributes.aColor.needsUpdate = true;
  }

  return { points, update };
}

/**
 * Volumetric additive headlight beam-cone shader (soft lengthwise & radial Fresnel fade).
 */
function createHeadlightConeMaterial(THREE) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#ffe5b4') },
      uOpacity: { value: 0.0 }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity <= 0.002) discard;
        float along = pow(clamp(vUv.y, 0.0, 1.0), 1.65);
        float tipFade = smoothstep(1.0, 0.88, vUv.y);
        float edge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.35);
        float alpha = along * tipFade * edge * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });
}

// ============================================================================
// Main Factory: createF150Truck(THREE, spec = {})
// ============================================================================

export function createF150Truck(THREE, spec = {}) {
  const activeSpec = { ...DEFAULT_SPEC, ...spec };
  if (spec && spec.paintPreset && PAINT_PRESETS[spec.paintPreset]) {
    Object.assign(activeSpec, PAINT_PRESETS[spec.paintPreset]);
  }

  let bedExtra = activeSpec.bedLength >= 7.5 ? 0.45 : 0.0;
  let rearAxleZ = BASE_REAR_AXLE_Z - bedExtra;

  const dimensions = {
    length: Number((5.89 + bedExtra).toFixed(2)),
    width: 2.02,
    height: 1.95
  };

  // Root container: facing +Z forward, bottom of tires at EXACT y = 0
  const rootGroup = new THREE.Group();
  rootGroup.name = 'F150_2009_XL_SuperCab_4x4';

  // ---- Shared Procedural Textures ----
  const texFordOval = createFordOvalTexture(THREE);
  const texHoneycomb = createHoneycombTexture(THREE);
  const texF150Badge = createF150BadgeTexture(THREE);
  const tex4x4Decal = create4x4DecalTexture(THREE);
  const texPlate = createLicensePlateTexture(THREE, activeSpec.plateText);
  const texBedliner = createBedlinerTexture(THREE);
  const texTireTread = createTireTreadTexture(THREE);
  const texHeadlightChrome = createHeadlightMainTexture(THREE, false);
  const texHeadlightBlack = createHeadlightMainTexture(THREE, true);
  const texTaillight = createTaillightTexture(THREE);

  // ---- Shared PBR Materials ----
  const paintMat = ('MeshPhysicalMaterial' in THREE)
    ? new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(activeSpec.paintColor),
        metalness: activeSpec.paintMetalness,
        roughness: activeSpec.paintRoughness,
        clearcoat: activeSpec.paintClearcoat,
        clearcoatRoughness: 0.16
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(activeSpec.paintColor),
        metalness: activeSpec.paintMetalness,
        roughness: activeSpec.paintRoughness
      });

  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1e1e1e,
    roughness: 0.86,
    metalness: 0.08
  });

  const wheelLinerMat = new THREE.MeshStandardMaterial({
    color: 0x151618,
    roughness: 0.94,
    metalness: 0.04,
    side: THREE.DoubleSide
  });

  const darkGrayTrimMat = new THREE.MeshStandardMaterial({
    color: 0x2d3138,
    roughness: 0.68,
    metalness: 0.24
  });

  const grilleMat = matteBlackMat.clone();
  const bumperMat = matteBlackMat.clone();
  const flareMat = matteBlackMat.clone();

  const honeycombMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texHoneycomb,
    roughness: 0.88,
    metalness: 0.12
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce3ec,
    metalness: 0.88,
    roughness: 0.18
  });

  const chassisSteelMat = new THREE.MeshStandardMaterial({
    color: 0x23262b,
    metalness: 0.42,
    roughness: 0.72
  });

  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0x9aa2ab,
    metalness: 0.76,
    roughness: 0.34
  });

  const bedlinerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texBedliner,
    bumpMap: texBedliner,
    bumpScale: 0.015,
    roughness: 0.92,
    metalness: 0.06
  });

  const windshieldGlassMat = new THREE.MeshStandardMaterial({
    color: 0x121921,
    roughness: 0.08,
    metalness: 0.34,
    transparent: true,
    opacity: 0.62,
    side: THREE.FrontSide // Outward reflective tint outside; crystal-clear unobstructed Hood Cam inside!
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x121921,
    roughness: 0.08,
    metalness: 0.32,
    transparent: true,
    opacity: 0.64,
    side: THREE.DoubleSide
  });

  const privacyGlassMat = new THREE.MeshStandardMaterial({
    color: 0x0d1218,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide
  });

  const mirrorGlassMat = new THREE.MeshStandardMaterial({
    color: 0xd9e4f0,
    metalness: 0.94,
    roughness: 0.08
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x25272b,
    map: texTireTread,
    bumpMap: texTireTread,
    bumpScale: 0.025,
    roughness: 0.88,
    metalness: 0.04
  });

  const tireLugMat = new THREE.MeshStandardMaterial({
    color: 0x1e2024,
    roughness: 0.9,
    metalness: 0.03
  });

  // Authentic 2009 XL 17" painted grey styled-steel wheel finish (#8B9096)
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x8b9096,
    metalness: 0.56,
    roughness: 0.38
  });

  const hubCapMat = new THREE.MeshStandardMaterial({
    color: 0x1e1e1e,
    metalness: 0.18,
    roughness: 0.66
  });

  const brakeRotorMat = new THREE.MeshStandardMaterial({
    color: 0x868d96,
    metalness: 0.78,
    roughness: 0.36
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: activeSpec.headlightStyle === 'black' ? texHeadlightBlack : texHeadlightChrome,
    roughness: 0.14,
    metalness: 0.28,
    emissive: new THREE.Color('#fff0cf'),
    emissiveIntensity: 0.0
  });

  const headlightAmberMat = new THREE.MeshStandardMaterial({
    color: 0xf48212,
    roughness: 0.22,
    metalness: 0.12,
    emissive: new THREE.Color('#ff7b00'),
    emissiveIntensity: 0.08
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texTaillight,
    roughness: 0.18,
    metalness: 0.16,
    emissive: new THREE.Color('#ff1c14'),
    emissiveIntensity: 0.08
  });

  const chmslRedMat = new THREE.MeshStandardMaterial({
    color: 0x9c0e14,
    roughness: 0.22,
    metalness: 0.1,
    emissive: new THREE.Color('#ff1b12'),
    emissiveIntensity: 0.05
  });

  const chmslCargoMat = new THREE.MeshStandardMaterial({
    color: 0xdde3eb,
    roughness: 0.25,
    emissive: new THREE.Color('#fff5e0'),
    emissiveIntensity: 0.0
  });

  const fordOvalMat = new THREE.MeshStandardMaterial({
    map: texFordOval,
    transparent: true,
    roughness: 0.22,
    metalness: 0.45
  });

  const f150BadgeMat = new THREE.MeshStandardMaterial({
    map: texF150Badge,
    transparent: true,
    roughness: 0.32,
    metalness: 0.55
  });

  const decal4x4Mat = new THREE.MeshStandardMaterial({
    map: tex4x4Decal,
    transparent: true,
    roughness: 0.4,
    metalness: 0.22,
    polygonOffset: true,
    polygonOffsetFactor: -2
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: texPlate,
    roughness: 0.42,
    metalness: 0.18,
    emissive: new THREE.Color('#ffdfb0'),
    emissiveIntensity: 0.0
  });

  const wheelMaterials = {
    tire: tireMat,
    tireLug: tireLugMat,
    rim: rimMat,
    hubCap: hubCapMat,
    chrome: chromeMat,
    matteBlack: matteBlackMat,
    brakeRotor: brakeRotorMat
  };

  // ============================================================================
  // 1. UNSPRUNG AXLES & 4x4 WHEELS (Tires grounded at EXACT y = 0!)
  // ============================================================================
  const axlesGroup = new THREE.Group();
  rootGroup.add(axlesGroup);

  // --- Front 4x4 Axle & Steering Knuckles ---
  const frontAxleGroup = new THREE.Group();
  frontAxleGroup.position.set(0, TIRE_RADIUS, FRONT_AXLE_Z);
  axlesGroup.add(frontAxleGroup);

  const frontDiff = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), chassisSteelMat);
  frontDiff.position.set(0.14, -0.02, -0.02);
  frontAxleGroup.add(frontDiff);

  const frontHalfShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, TRACK_HALF * 1.72, 10),
    chassisSteelMat
  );
  frontHalfShaft.rotation.z = Math.PI / 2;
  frontHalfShaft.position.set(0, -0.01, 0);
  frontAxleGroup.add(frontHalfShaft);

  for (const side of [1, -1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.42, 10), darkGrayTrimMat);
    strut.position.set(side * 0.56, 0.20, 0.0);
    strut.rotation.z = side * 0.12;
    frontAxleGroup.add(strut);
  }

  const wheelPivotFL = new THREE.Group();
  wheelPivotFL.position.set(TRACK_HALF, 0, 0);
  frontAxleGroup.add(wheelPivotFL);

  const wheelPivotFR = new THREE.Group();
  wheelPivotFR.position.set(-TRACK_HALF, 0, 0);
  frontAxleGroup.add(wheelPivotFR);

  // Brake calipers attached to steering knuckles (turn with steerAngle, stay stationary on spin)
  for (const [pivot, side] of [[wheelPivotFL, 1], [wheelPivotFR, -1]]) {
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.08), darkGrayTrimMat);
    caliper.position.set(-side * 0.03, 0.04, -0.14);
    pivot.add(caliper);
  }

  const sharedWheelGeoms = createSharedWheelGeometries(THREE);

  const wheelFL = createAllTerrainWheel(THREE, wheelMaterials, sharedWheelGeoms, 1);
  const wheelFR = createAllTerrainWheel(THREE, wheelMaterials, sharedWheelGeoms, -1);
  wheelPivotFL.add(wheelFL.spinGroup);
  wheelPivotFR.add(wheelFR.spinGroup);

  // --- Rear Solid 4x4 Axle & Wheels ---
  const rearAxleGroup = new THREE.Group();
  rearAxleGroup.position.set(0, TIRE_RADIUS, rearAxleZ);
  axlesGroup.add(rearAxleGroup);

  const rearAxleTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, TRACK_HALF * 1.88, 12),
    chassisSteelMat
  );
  rearAxleTube.rotation.z = Math.PI / 2;
  rearAxleGroup.add(rearAxleTube);

  const rearDiff = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), chassisSteelMat);
  rearDiff.scale.set(1.05, 0.96, 1.15);
  rearAxleGroup.add(rearDiff);

  for (const side of [1, -1]) {
    const leafSpring = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 1.24), chassisSteelMat);
    leafSpring.position.set(side * 0.57, 0.07, 0);
    rearAxleGroup.add(leafSpring);

    const shock = createStrut(
      THREE,
      [side * 0.52, -0.02, -0.10],
      [side * 0.44, 0.34, -0.26],
      0.045,
      0.045,
      darkGrayTrimMat,
      false
    );
    rearAxleGroup.add(shock);
  }

  const wheelRL = createAllTerrainWheel(THREE, wheelMaterials, sharedWheelGeoms, 1);
  const wheelRR = createAllTerrainWheel(THREE, wheelMaterials, sharedWheelGeoms, -1);
  wheelRL.spinGroup.position.set(TRACK_HALF, 0, 0);
  wheelRR.spinGroup.position.set(-TRACK_HALF, 0, 0);
  rearAxleGroup.add(wheelRL.spinGroup);
  rearAxleGroup.add(wheelRR.spinGroup);

  const allWheelObjects = [wheelFL, wheelFR, wheelRL, wheelRR];

  // ============================================================================
  // 2. SPRUNG BODY GROUP (Dynamic pitch, roll, heave & subtle 4x4 rake!)
  // ============================================================================
  const sprungPivot = new THREE.Group();
  sprungPivot.position.set(0, SPRUNG_PIVOT_Y, SPRUNG_PIVOT_Z);
  sprungPivot.rotation.x = STOCK_4X4_RAKE;
  rootGroup.add(sprungPivot);

  const bodyOrigin = new THREE.Group();
  bodyOrigin.position.set(0, -SPRUNG_PIVOT_Y, -SPRUNG_PIVOT_Z);
  sprungPivot.add(bodyOrigin);

  // ---- 2A. LADDER FRAME, 36-GAL FUEL TANK, DRIVESHAFT & EXHAUST ----
  const frameGroup = new THREE.Group();
  bodyOrigin.add(frameGroup);

  const frameRails = [];
  for (const side of [1, -1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 5.45), chassisSteelMat);
    rail.position.set(side * 0.46, 0.44, 0.05);
    frameGroup.add(rail);
    frameRails.push(rail);
  }

  const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.04, 0.72), chassisSteelMat);
  skidPlate.position.set(0, 0.38, 2.34);
  skidPlate.rotation.x = -0.28;
  frameGroup.add(skidPlate);

  // Driver-side (+X) extended-range 36-gallon underbody fuel tank!
  const fuelTank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 1.72), matteBlackMat);
  fuelTank.position.set(0.28, 0.46, -0.30);
  frameGroup.add(fuelTank);

  const driveshaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.95, 10), exhaustMat);
  driveshaft.rotation.x = Math.PI / 2;
  driveshaft.position.set(0, 0.46, -0.68);
  frameGroup.add(driveshaft);

  const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.68, 10), exhaustMat);
  muffler.rotation.x = Math.PI / 2;
  muffler.position.set(-0.28, 0.44, -0.82);
  frameGroup.add(muffler);

  // ============================================================================
  // 2B. FRONT CLIP — SCULPTED FENDERS, POWER-DOME HOOD, 3-BAR XL GRILLE & BUMPER
  // ============================================================================
  const frontClipGroup = new THREE.Group();
  bodyOrigin.add(frontClipGroup);

  // Exact arch intersection angles for seamless circular wheel-arch cutout
  const fArchStartAngle = Math.PI - Math.asin((0.50 - WHEEL_ARCH_Y) / WHEEL_ARCH_R);
  const fArchEndAngle = Math.asin((0.58 - WHEEL_ARCH_Y) / WHEEL_ARCH_R);
  const fArchRearZ = FRONT_AXLE_Z + Math.cos(fArchStartAngle) * WHEEL_ARCH_R;

  // Front fender starts at z=1.345 (with 0.02 bevel reaches z=1.325, crisp 5mm door gap from cab!)
  const frontFenderShape = new THREE.Shape();
  frontFenderShape.moveTo(1.345, 0.50);
  frontFenderShape.lineTo(fArchRearZ, 0.50);
  frontFenderShape.absarc(FRONT_AXLE_Z, WHEEL_ARCH_Y, WHEEL_ARCH_R, fArchStartAngle, fArchEndAngle, true);
  frontFenderShape.lineTo(2.77, 0.58);
  frontFenderShape.lineTo(2.77, 1.22);
  frontFenderShape.lineTo(2.68, 1.25);
  frontFenderShape.lineTo(1.345, 1.31);
  frontFenderShape.closePath();

  for (const side of [1, -1]) {
    const fender = createSideExtrudedMesh(THREE, frontFenderShape, 0.16, 0.02, paintMat, side, BODY_HALF_W);
    frontClipGroup.add(fender);

    frontClipGroup.add(createWheelArchFlare(THREE, FRONT_AXLE_Z, WHEEL_ARCH_Y, WHEEL_ARCH_R, flareMat, side));
    frontClipGroup.add(createWheelWellLiner(THREE, FRONT_AXLE_Z, WHEEL_ARCH_Y, WHEEL_ARCH_R, wheelLinerMat, side));

    // Classic 12th-gen F-150 XL front fender badge
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.082), f150BadgeMat);
    badge.position.set(side * (BODY_HALF_W + 0.005), 1.11, 1.48);
    badge.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    frontClipGroup.add(badge);
  }

  // Dark engine-bay core behind fascia
  const engineCore = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.72, 1.32), matteBlackMat);
  engineCore.position.set(0, 0.88, 2.02);
  frontClipGroup.add(engineCore);

  // Sculpted Hood Deck
  const hoodBaseShape = new THREE.Shape();
  hoodBaseShape.moveTo(1.34, 1.21);
  hoodBaseShape.lineTo(2.74, 1.15);
  hoodBaseShape.lineTo(2.77, 1.21);
  hoodBaseShape.lineTo(2.68, 1.26);
  hoodBaseShape.lineTo(1.34, 1.32);
  hoodBaseShape.closePath();

  const hoodDeckGeom = new THREE.ExtrudeGeometry(hoodBaseShape, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  const hoodDeck = new THREE.Mesh(hoodDeckGeom, paintMat);
  hoodDeck.rotation.y = -Math.PI / 2;
  hoodDeck.position.x = 0.83;
  hoodDeck.castShadow = true;
  hoodDeck.receiveShadow = true;
  frontClipGroup.add(hoodDeck);

  // Iconic 12th-Gen Raised Power-Dome Center Bulge on Hood!
  const powerDomeShape = new THREE.Shape();
  powerDomeShape.moveTo(1.38, 1.30);
  powerDomeShape.lineTo(2.66, 1.24);
  powerDomeShape.lineTo(2.58, 1.308);
  powerDomeShape.lineTo(1.42, 1.368);
  powerDomeShape.closePath();

  const powerDomeGeom = new THREE.ExtrudeGeometry(powerDomeShape, {
    depth: 0.96,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.025,
    bevelSegments: 2
  });
  const powerDome = new THREE.Mesh(powerDomeGeom, paintMat);
  powerDome.rotation.y = -Math.PI / 2;
  powerDome.position.x = 0.48;
  powerDome.castShadow = true;
  powerDome.receiveShadow = true;
  frontClipGroup.add(powerDome);

  for (const side of [1, -1]) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 1.34), matteBlackMat);
    seam.position.set(side * 0.84, 1.292, 2.04);
    seam.rotation.x = 0.044;
    frontClipGroup.add(seam);
  }

  // Matte-black windshield cowl vent panel & twin wipers
  const cowlPanel = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 0.16), matteBlackMat);
  cowlPanel.position.set(0, 1.315, 1.35);
  frontClipGroup.add(cowlPanel);

  for (const wx of [0.36, -0.26]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.018, 0.022), matteBlackMat);
    wiper.position.set(wx, 1.345, 1.29);
    wiper.rotation.z = -0.08;
    wiper.rotation.y = 0.06;
    frontClipGroup.add(wiper);
  }

  // ---- Iconic 2009 F-150 Recessed 3-Bar Matte-Black XL Grille Bay ----
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 0.97, 2.775);
  frontClipGroup.add(grilleGroup);

  const gTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.065, 0.085), grilleMat);
  gTop.position.set(0, 0.21, 0.01);
  grilleGroup.add(gTop);

  const gBot = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.055, 0.085), grilleMat);
  gBot.position.set(0, -0.20, 0.015);
  grilleGroup.add(gBot);

  for (const side of [1, -1]) {
    const gSide = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.44, 0.088), grilleMat);
    gSide.position.set(side * 0.56, 0.005, 0.01);
    gSide.rotation.z = -side * 0.11;
    grilleGroup.add(gSide);
  }

  // Recessed procedural honeycomb radiator mesh behind the 3 horizontal XL bars!
  const grilleBacking = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.39), honeycombMat);
  grilleBacking.position.set(0, 0.005, -0.024);
  grilleGroup.add(grilleBacking);

  // THE 3 ICONIC HORIZONTAL MATTE-BLACK XL GRILLE BARS
  const barSpecs = [
    { y: 0.115, h: 0.044, w: 1.07 },
    { y: 0.005, h: 0.064, w: 1.05 }, // Bold center bar with Ford Blue Oval
    { y: -0.105, h: 0.044, w: 1.02 }
  ];
  for (const b of barSpecs) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, 0.064), grilleMat);
    bar.position.set(0, b.y, 0.012);
    bar.castShadow = true;
    grilleGroup.add(bar);
  }

  // Centered Ford Blue Oval Badge
  const grilleOvalBacking = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.12, 0.024, 24), chromeMat);
  grilleOvalBacking.rotation.x = Math.PI / 2;
  grilleOvalBacking.scale.set(1.12, 1.0, 0.48);
  grilleOvalBacking.position.set(0, 0.005, 0.048);
  grilleGroup.add(grilleOvalBacking);

  const grilleOvalFace = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.115), fordOvalMat);
  grilleOvalFace.position.set(0, 0.005, 0.062);
  grilleGroup.add(grilleOvalFace);

  // ---- Stacked 2009 Square-Cut Headlights + True 3D Outboard Amber Corner Reflectors ----
  for (const side of [1, -1]) {
    // Inboard main stacked dual-reflector headlight module
    const hlMain = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.36, 0.16), headlightMat);
    hlMain.position.set(side * 0.74, 0.97, 2.71);
    frontClipGroup.add(hlMain);

    // Distinct outboard vertical amber turn-signal / corner reflector wrapping the fender corner!
    const hlAmberFront = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.34, 0.17), headlightAmberMat);
    hlAmberFront.position.set(side * 0.925, 0.97, 2.695);
    frontClipGroup.add(hlAmberFront);

    const hlAmberWrap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.32, 0.17), headlightAmberMat);
    hlAmberWrap.position.set(side * 0.982, 0.97, 2.665);
    frontClipGroup.add(hlAmberWrap);

    // Body-colored lower headlight filler trim
    const hlFiller = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.065, 0.12), paintMat);
    hlFiller.position.set(side * 0.78, 0.755, 2.73);
    frontClipGroup.add(hlFiller);
  }

  // ---- Matte-Black / Steel Front Bumper, Lower Air Dam & Dual 4x4 Front Tow Hooks ----
  const frontBumperGroup = new THREE.Group();
  frontClipGroup.add(frontBumperGroup);

  const fBumperMain = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.25, 0.22), bumperMat);
  fBumperMain.position.set(0, 0.60, 2.84);
  fBumperMain.castShadow = true;
  fBumperMain.receiveShadow = true;
  frontBumperGroup.add(fBumperMain);

  for (const side of [1, -1]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.245, 0.24), bumperMat);
    corner.position.set(side * 0.94, 0.60, 2.76);
    corner.rotation.y = side * 0.22;
    frontBumperGroup.add(corner);

    // Sculpted front bumper pad inserts flanking center intercooler opening
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.045), darkGrayTrimMat);
    pad.position.set(side * 0.56, 0.60, 2.945);
    frontBumperGroup.add(pad);
  }

  const bumperIntake = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.15, 0.05), matteBlackMat);
  bumperIntake.position.set(0, 0.59, 2.935);
  frontBumperGroup.add(bumperIntake);

  const fBumperTopTrim = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.036, 0.22), darkGrayTrimMat);
  fBumperTopTrim.position.set(0, 0.725, 2.82);
  frontBumperGroup.add(fBumperTopTrim);

  // Lower matte-black chin air dam / valance
  const frontValance = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.12, 0.16), matteBlackMat);
  frontValance.position.set(0, 0.43, 2.79);
  frontClipGroup.add(frontValance);

  // Dual Forged-Steel 4x4 Front Tow Hooks
  for (const side of [1, -1]) {
    const hookLoop = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.017, 8, 14), chassisSteelMat);
    hookLoop.rotation.x = Math.PI / 2;
    hookLoop.scale.set(0.85, 1.35, 1.0);
    hookLoop.position.set(side * 0.42, 0.435, 2.89);
    frontClipGroup.add(hookLoop);
  }

  // ---- Right-Front Fender Flexible Steel Whip Antenna (Passenger side = -X!) ----
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(-0.885, 1.305, 1.40);
  frontClipGroup.add(antennaPivot);

  const antBase = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.04, 10), matteBlackMat);
  antBase.position.y = 0.015;
  antennaPivot.add(antBase);

  const antennaLen = clamp((activeSpec.antennaHeight || 2.12) - 1.31, 0.65, 0.95);
  const antRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0055, antennaLen, 6), chromeMat);
  antRod.position.y = antennaLen * 0.5 + 0.02;
  antennaPivot.add(antRod);

  const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), chromeMat);
  antTip.position.y = antennaLen + 0.02;
  antennaPivot.add(antTip);

  // ============================================================================
  // 2C. SUPERCAB BODY, DIPPED BELTLINE, GREENHOUSE, MIRRORS & DRIVER SILHOUETTE
  // ============================================================================
  const cabGroup = new THREE.Group();
  bodyOrigin.add(cabGroup);

  // Ends at z=1.300 (with 0.02 bevel reaches z=1.320, leaving crisp zero-overlap 5mm door seam!)
  const cabSideShape = new THREE.Shape();
  cabSideShape.moveTo(CAB_BACK_Z, 0.50);
  cabSideShape.lineTo(1.30, 0.50);
  cabSideShape.lineTo(1.30, 1.245); // Authentic 12th-gen F-150 dipped front mirror beltline!
  cabSideShape.lineTo(0.93, 1.245);
  cabSideShape.lineTo(0.78, 1.31);
  cabSideShape.lineTo(CAB_BACK_Z, 1.31);
  cabSideShape.closePath();

  for (const side of [1, -1]) {
    const cabFlank = createSideExtrudedMesh(THREE, cabSideShape, 0.12, 0.02, paintMat, side, BODY_HALF_W);
    cabGroup.add(cabFlank);

    // Clean rugged matte-black lower rocker trim
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.062, 1.76), matteBlackMat);
    rocker.position.set(side * (BODY_HALF_W - 0.015), 0.508, 0.43);
    cabGroup.add(rocker);

    // Front full door & SuperCab reverse-hinged rear half-door panel seams
    const frontSeam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.74, 0.016), matteBlackMat);
    frontSeam.position.set(side * (BODY_HALF_W - 0.002), 0.87, 1.322);
    cabGroup.add(frontSeam);

    const midSeam = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.79, 0.016), matteBlackMat);
    midSeam.position.set(side * (BODY_HALF_W + 0.003), 0.90, 0.16);
    cabGroup.add(midSeam);

    // Matte-black XL Exterior Front Door Handle + Recessed Bezel
    const handleBezel = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.11, 0.21), matteBlackMat);
    handleBezel.position.set(side * (BODY_HALF_W + 0.004), 1.15, 0.34);
    cabGroup.add(handleBezel);

    const handlePull = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.038, 0.16), darkGrayTrimMat);
    handlePull.position.set(side * (BODY_HALF_W + 0.02), 1.16, 0.34);
    cabGroup.add(handlePull);

    // Manual-Fold Matte-Black XL Side Mirrors on dual stalks at A-pillar sail panel
    const mirrorGroup = new THREE.Group();
    mirrorGroup.position.set(side * 0.98, 1.31, 1.12);
    cabGroup.add(mirrorGroup);

    const sailMount = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.17), matteBlackMat);
    sailMount.position.set(0, 0.02, 0.02);
    mirrorGroup.add(sailMount);

    for (const ay of [-0.035, 0.045]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.042), matteBlackMat);
      arm.position.set(side * 0.08, ay, -0.02);
      mirrorGroup.add(arm);
    }

    const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.195, 0.085), matteBlackMat);
    mHead.position.set(side * 0.18, 0.04, -0.05);
    mHead.castShadow = true;
    mirrorGroup.add(mHead);

    const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.185, 0.165), mirrorGlassMat);
    mGlass.position.set(side * 0.18, 0.04, -0.094);
    mGlass.rotation.y = Math.PI;
    mirrorGroup.add(mGlass);
  }

  // Cab floor pan & lower cab rear bulkhead
  const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 1.76), matteBlackMat);
  cabFloor.position.set(0, 0.56, 0.43);
  cabGroup.add(cabFloor);

  const cabBackLower = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.81, 0.09), paintMat);
  cabBackLower.position.set(0, 0.905, CAB_BACK_Z + 0.04);
  cabBackLower.castShadow = true;
  cabBackLower.receiveShadow = true;
  cabGroup.add(cabBackLower);

  // ---- Sculpted Tapered SuperCab Greenhouse Pillars & Crowned Roof ----
  const ROOF_FRONT_Z = 0.72;
  const ROOF_REAR_Z = -0.40;
  const ROOF_Y = 1.945;
  const ROOF_HALF_W = 0.805;

  const roofMain = new THREE.Mesh(
    new THREE.BoxGeometry(ROOF_HALF_W * 2.02, 0.042, ROOF_FRONT_Z - ROOF_REAR_Z + 0.04),
    paintMat
  );
  roofMain.position.set(0, ROOF_Y, (ROOF_FRONT_Z + ROOF_REAR_Z) * 0.5);
  roofMain.castShadow = true;
  roofMain.receiveShadow = true;
  cabGroup.add(roofMain);

  const roofCrown = new THREE.Mesh(
    new THREE.BoxGeometry(ROOF_HALF_W * 1.56, 0.026, ROOF_FRONT_Z - ROOF_REAR_Z - 0.06),
    paintMat
  );
  roofCrown.position.set(0, ROOF_Y + 0.022, (ROOF_FRONT_Z + ROOF_REAR_Z) * 0.5);
  cabGroup.add(roofCrown);

  for (const rx of [-0.36, 0.36]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.012, 0.96), paintMat);
    rib.position.set(rx, ROOF_Y + 0.036, (ROOF_FRONT_Z + ROOF_REAR_Z) * 0.5);
    cabGroup.add(rib);
  }

  for (const side of [1, -1]) {
    // Sloped A-pillar
    cabGroup.add(createStrut(
      THREE,
      [side * 0.945, 1.245, 1.31],
      [side * ROOF_HALF_W, ROOF_Y, ROOF_FRONT_Z],
      0.085,
      0.095,
      paintMat
    ));

    // Matte-black B-pillar divider between full front door glass & SuperCab rear half-door glass
    cabGroup.add(createStrut(
      THREE,
      [side * 0.95, 1.30, 0.16],
      [side * ROOF_HALF_W, ROOF_Y - 0.01, 0.16],
      0.06,
      0.095,
      matteBlackMat
    ));

    // Solid C-pillar
    cabGroup.add(createStrut(
      THREE,
      [side * 0.935, 1.30, -0.39],
      [side * ROOF_HALF_W, ROOF_Y - 0.01, -0.37],
      0.105,
      0.145,
      paintMat
    ));

    // Roof cant rail
    cabGroup.add(createStrut(
      THREE,
      [side * ROOF_HALF_W, ROOF_Y - 0.01, ROOF_FRONT_Z],
      [side * ROOF_HALF_W, ROOF_Y - 0.01, ROOF_REAR_Z],
      0.075,
      0.075,
      paintMat
    ));
  }

  const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(ROOF_HALF_W * 2.02, 0.046, 0.075), paintMat);
  frontHeader.position.set(0, ROOF_Y - 0.002, ROOF_FRONT_Z);
  cabGroup.add(frontHeader);

  const rearHeader = new THREE.Mesh(new THREE.BoxGeometry(ROOF_HALF_W * 2.02, 0.09, 0.085), paintMat);
  rearHeader.position.set(0, ROOF_Y - 0.025, ROOF_REAR_Z - 0.01);
  cabGroup.add(rearHeader);

  // Cab High-Mount Third Brake Light (CHMSL) + Cargo Lamps
  const chmslHousing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.058, 0.045), matteBlackMat);
  chmslHousing.position.set(0, ROOF_Y - 0.032, ROOF_REAR_Z - 0.05);
  cabGroup.add(chmslHousing);

  const chmslBrakeLens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.018), chmslRedMat);
  chmslBrakeLens.position.set(0, ROOF_Y - 0.032, ROOF_REAR_Z - 0.068);
  cabGroup.add(chmslBrakeLens);

  for (const cx of [-0.14, 0.14]) {
    const cargoLens = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.04, 0.016), chmslCargoMat);
    cargoLens.position.set(cx, ROOF_Y - 0.032, ROOF_REAR_Z - 0.068);
    cabGroup.add(cargoLens);
  }

  // ---- Flush Dark-Tinted Reflective Cab Glass ----
  const windshieldGeom = createQuadGeometry(
    THREE,
    [-0.90, 1.28, 1.295],
    [0.90, 1.28, 1.295],
    [ROOF_HALF_W - 0.03, ROOF_Y - 0.025, ROOF_FRONT_Z + 0.01],
    [-(ROOF_HALF_W - 0.03), ROOF_Y - 0.025, ROOF_FRONT_Z + 0.01]
  );
  cabGroup.add(new THREE.Mesh(windshieldGeom, windshieldGlassMat));

  for (const side of [1, -1]) {
    const xBot = side * 0.935;
    const xTop = side * (ROOF_HALF_W + 0.005);

    const fwPts = [
      [xBot, 1.255, 1.24],
      [xBot, 1.255, 0.93],
      [xBot, 1.315, 0.78],
      [xBot, 1.315, 0.19],
      [xTop, ROOF_Y - 0.035, 0.19],
      [xTop, ROOF_Y - 0.035, ROOF_FRONT_Z + 0.01]
    ];
    cabGroup.add(new THREE.Mesh(createPolyGeometry(THREE, side > 0 ? fwPts : fwPts.slice().reverse()), glassMat));

    const rwPts = [
      [xBot, 1.315, 0.12],
      [xBot, 1.315, -0.33],
      [xTop, ROOF_Y - 0.035, -0.32],
      [xTop, ROOF_Y - 0.035, 0.12]
    ];
    cabGroup.add(new THREE.Mesh(createPolyGeometry(THREE, side > 0 ? rwPts : rwPts.slice().reverse()), privacyGlassMat));
  }

  const rearGlassGeom = createQuadGeometry(
    THREE,
    [0.86, 1.32, CAB_BACK_Z + 0.015],
    [-0.86, 1.32, CAB_BACK_Z + 0.015],
    [-(ROOF_HALF_W - 0.05), ROOF_Y - 0.05, ROOF_REAR_Z - 0.02],
    [ROOF_HALF_W - 0.05, ROOF_Y - 0.05, ROOF_REAR_Z - 0.02]
  );
  cabGroup.add(new THREE.Mesh(rearGlassGeom, privacyGlassMat));

  // ---- Cab Interior & Stylized Driver Silhouette (dark cap, sunglasses, jacket — zero PII!) ----
  const interiorGroup = new THREE.Group();
  cabGroup.add(interiorGroup);

  const interiorDarkMat = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.88 });
  const interiorSeatMat = new THREE.MeshStandardMaterial({ color: 0x35383f, roughness: 0.9 });

  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.28, 0.42), interiorDarkMat);
  dash.position.set(0, 1.16, 1.04);
  interiorGroup.add(dash);

  const gaugePod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.24), interiorDarkMat);
  gaugePod.position.set(0.44, 1.32, 0.98);
  interiorGroup.add(gaugePod);

  const interiorMirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.036, 0.028), matteBlackMat);
  interiorMirror.position.set(0, 1.915, 0.77);
  interiorGroup.add(interiorMirror);

  for (const sx of [0.44, -0.44]) {
    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.52), interiorSeatMat);
    seatCushion.position.set(sx, 0.84, 0.44);
    interiorGroup.add(seatCushion);

    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.14), interiorSeatMat);
    seatBack.position.set(sx, 1.22, 0.20);
    seatBack.rotation.x = -0.16;
    interiorGroup.add(seatBack);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.11), interiorSeatMat);
    headrest.position.set(sx, 1.62, 0.14);
    interiorGroup.add(headrest);
  }

  const steeringColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.34, 8), interiorDarkMat);
  steeringColumn.rotation.x = Math.PI / 2 - 0.36;
  steeringColumn.position.set(0.44, 1.24, 0.88);
  interiorGroup.add(steeringColumn);

  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(0.44, 1.29, 0.74);
  steeringWheelGroup.rotation.x = -0.36;
  interiorGroup.add(steeringWheelGroup);

  steeringWheelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 8, 18), interiorDarkMat));
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 10), interiorDarkMat);
  wheelHub.rotation.x = Math.PI / 2;
  steeringWheelGroup.add(wheelHub);
  steeringWheelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.02), interiorDarkMat));

  const driverGroup = new THREE.Group();
  driverGroup.position.set(0.44, 0.92, 0.38);
  driverGroup.visible = activeSpec.driverVisible !== false;
  interiorGroup.add(driverGroup);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.86 });
  const skinSilhouetteMat = new THREE.MeshStandardMaterial({ color: 0xc29372, roughness: 0.72 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.86 });
  const shadesMat = new THREE.MeshStandardMaterial({ color: 0x0a0c10, metalness: 0.82, roughness: 0.12 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.44, 0.22), jacketMat);
  torso.position.set(0, 0.24, -0.02);
  torso.rotation.x = -0.10;
  driverGroup.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 10), skinSilhouetteMat);
  head.scale.set(0.92, 1.08, 1.0);
  head.position.set(0, 0.58, 0.02);
  driverGroup.add(head);

  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.114, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    capMat
  );
  capDome.position.set(0, 0.60, 0.015);
  driverGroup.add(capDome);

  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.11), capMat);
  capBrim.position.set(0, 0.615, 0.125);
  capBrim.rotation.x = 0.08;
  driverGroup.add(capBrim);

  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.042, 0.04), shadesMat);
  shades.position.set(0, 0.575, 0.102);
  driverGroup.add(shades);

  for (const ax of [-0.18, 0.18]) {
    driverGroup.add(createStrut(
      THREE,
      [ax, 0.36, 0.0],
      [ax * 0.82, 0.36, 0.34],
      0.075,
      0.075,
      jacketMat,
      false
    ));
  }

  // Optional Running Boards / Step Bars (OFF by default per authentic 2009 XL spec!)
  const runningBoardsGroup = new THREE.Group();
  runningBoardsGroup.visible = Boolean(activeSpec.runningBoards);
  cabGroup.add(runningBoardsGroup);
  for (const side of [1, -1]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 1.84), matteBlackMat);
    board.position.set(side * (BODY_HALF_W + 0.06), 0.42, 0.44);
    board.castShadow = true;
    runningBoardsGroup.add(board);

    for (const bz of [-0.15, 1.02]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.06), chassisSteelMat);
      bracket.position.set(side * (BODY_HALF_W - 0.08), 0.42, bz);
      runningBoardsGroup.add(bracket);
    }
  }

  // ============================================================================
  // 2D. OPEN RECESSED PICKUP BED (6.5' default, cleanly extendable to 8.0'!)
  // ============================================================================
  const bedGroup = new THREE.Group();
  bodyOrigin.add(bedGroup);

  const bedFrontBayGroup = new THREE.Group();
  bedGroup.add(bedFrontBayGroup);

  const bedRearSectionGroup = new THREE.Group();
  bedRearSectionGroup.position.z = rearAxleZ;
  bedGroup.add(bedRearSectionGroup);

  // Zero-overlap flush junction between forward bed bay and rigid rear wheel-arch section:
  // Rear section bevel (0.015) reaches local z = REAR_SECTION_FRONT_LOCAL_Z + 0.015 = +0.535 -> world z = -1.155
  const baseFrontBayLen = BED_FRONT_Z - (BASE_REAR_AXLE_Z + REAR_SECTION_FRONT_LOCAL_Z + 0.015); // 0.645m

  const frontBulkheadOuter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.81, 0.06), paintMat);
  frontBulkheadOuter.position.set(0, 0.905, BED_FRONT_Z - 0.03);
  frontBulkheadOuter.castShadow = true;
  bedFrontBayGroup.add(frontBulkheadOuter);

  const frontBulkheadInner = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.56, 0.04), bedlinerMat);
  frontBulkheadInner.position.set(0, 1.02, BED_FRONT_Z - 0.07);
  bedFrontBayGroup.add(frontBulkheadInner);

  const bedFrontStretch = new THREE.Group();
  bedFrontStretch.position.z = BED_FRONT_Z;
  bedFrontBayGroup.add(bedFrontStretch);

  for (const side of [1, -1]) {
    const fwdWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.81, baseFrontBayLen), paintMat);
    fwdWall.position.set(side * (BODY_HALF_W - 0.08), 0.905, -baseFrontBayLen * 0.5);
    fwdWall.castShadow = true;
    fwdWall.receiveShadow = true;
    bedFrontStretch.add(fwdWall);

    const fwdInner = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, baseFrontBayLen), bedlinerMat);
    fwdInner.position.set(side * 0.825, 1.02, -baseFrontBayLen * 0.5);
    bedFrontStretch.add(fwdInner);

    const fwdCap = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.03, baseFrontBayLen), matteBlackMat);
    fwdCap.position.set(side * (BODY_HALF_W - 0.08), 1.32, -baseFrontBayLen * 0.5);
    bedFrontStretch.add(fwdCap);
  }

  const fwdFloor = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, baseFrontBayLen + 0.02), bedlinerMat);
  fwdFloor.position.set(0, 0.72, -baseFrontBayLen * 0.5);
  fwdFloor.receiveShadow = true;
  bedFrontStretch.add(fwdFloor);

  // Recessed circular fuel filler door on driver (+X) forward bedside
  const fuelDoorRing = new THREE.Mesh(new THREE.RingGeometry(0.082, 0.092, 18), matteBlackMat);
  fuelDoorRing.position.set(BODY_HALF_W + 0.004, 1.03, -0.32);
  fuelDoorRing.rotation.y = Math.PI / 2;
  bedFrontStretch.add(fuelDoorRing);

  // ---- Rear Bed Section (Local Z = 0 is EXACT rearAxleZ!) ----
  const rArchAngle = Math.asin((0.50 - WHEEL_ARCH_Y) / WHEEL_ARCH_R);
  const rArchStartAngle = Math.PI - rArchAngle;
  const rArchEndAngle = rArchAngle;
  const rArchRearZ = Math.cos(rArchStartAngle) * WHEEL_ARCH_R;

  const rearBedSideShape = new THREE.Shape();
  rearBedSideShape.moveTo(-1.06, 0.52);
  rearBedSideShape.lineTo(rArchRearZ, 0.50);
  rearBedSideShape.absarc(0, WHEEL_ARCH_Y, WHEEL_ARCH_R, rArchStartAngle, rArchEndAngle, true);
  rearBedSideShape.lineTo(REAR_SECTION_FRONT_LOCAL_Z, 0.50);
  rearBedSideShape.lineTo(REAR_SECTION_FRONT_LOCAL_Z, 1.31);
  rearBedSideShape.lineTo(-1.06, 1.31);
  rearBedSideShape.closePath();

  const rearSpanLen = REAR_SECTION_FRONT_LOCAL_Z + 1.06;
  const rearSpanCenterZ = (REAR_SECTION_FRONT_LOCAL_Z - 1.06) * 0.5;

  for (const side of [1, -1]) {
    const rearSide = createSideExtrudedMesh(THREE, rearBedSideShape, 0.16, 0.015, paintMat, side, BODY_HALF_W);
    bedRearSectionGroup.add(rearSide);

    bedRearSectionGroup.add(createWheelArchFlare(THREE, 0, WHEEL_ARCH_Y, WHEEL_ARCH_R, flareMat, side));
    bedRearSectionGroup.add(createWheelWellLiner(THREE, 0, WHEEL_ARCH_Y, WHEEL_ARCH_R, wheelLinerMat, side));

    const rearInnerWall = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, rearSpanLen - 0.06), bedlinerMat);
    rearInnerWall.position.set(side * 0.825, 1.02, rearSpanCenterZ + 0.03);
    bedRearSectionGroup.add(rearInnerWall);

    // Interior bed wheelhouse humps protruding cleanly inside the open cargo box
    const wheelHump = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 0.78), bedlinerMat);
    wheelHump.position.set(side * 0.74, 0.85, 0.0);
    bedRearSectionGroup.add(wheelHump);

    const rearCap = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.03, rearSpanLen + 0.015), matteBlackMat);
    rearCap.position.set(side * (BODY_HALF_W - 0.08), 1.32, rearSpanCenterZ + 0.007);
    bedRearSectionGroup.add(rearCap);

    // Classic 2009 F-150 4x4 Rear Bedside Decal
    const decal4x4 = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.155), decal4x4Mat);
    decal4x4.position.set(side * (BODY_HALF_W + 0.005), 1.15, -0.64);
    decal4x4.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    bedRearSectionGroup.add(decal4x4);
  }

  const rearBedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, rearSpanLen - 0.04), bedlinerMat);
  rearBedFloor.position.set(0, 0.72, rearSpanCenterZ + 0.03);
  rearBedFloor.receiveShadow = true;
  bedRearSectionGroup.add(rearBedFloor);

  for (const [cx, cz] of [[0.79, -0.92], [-0.79, -0.92], [0.79, 0.42], [-0.79, 0.42]]) {
    const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.07), chassisSteelMat);
    cleat.position.set(cx, 0.82, cz);
    bedRearSectionGroup.add(cleat);
  }

  // ---- Tailgate, Handle, Ford Blue Oval, F-150 Badge & Tall Vertical 12th-Gen Taillights ----
  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.58, 0.095), paintMat);
  tailgate.position.set(0, 1.02, -1.03);
  tailgate.castShadow = true;
  tailgate.receiveShadow = true;
  bedRearSectionGroup.add(tailgate);

  const tailgateInner = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.54, 0.02), bedlinerMat);
  tailgateInner.position.set(0, 1.02, -0.98);
  bedRearSectionGroup.add(tailgateInner);

  const tailgateCap = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.045, 0.115), matteBlackMat);
  tailgateCap.position.set(0, 1.32, -1.03);
  bedRearSectionGroup.add(tailgateCap);

  const tailgateCrease = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.025, 0.018), paintMat);
  tailgateCrease.position.set(0, 1.13, -1.08);
  bedRearSectionGroup.add(tailgateCrease);

  const tgHandleBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.028), matteBlackMat);
  tgHandleBezel.position.set(0, 1.21, -1.08);
  bedRearSectionGroup.add(tgHandleBezel);

  const tgHandlePull = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.036, 0.036), darkGrayTrimMat);
  tgHandlePull.position.set(0, 1.22, -1.09);
  bedRearSectionGroup.add(tgHandlePull);

  const tgOvalBase = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.10, 0.02, 20), chromeMat);
  tgOvalBase.rotation.x = Math.PI / 2;
  tgOvalBase.scale.set(1.12, 1.0, 0.48);
  tgOvalBase.position.set(0, 1.01, -1.08);
  bedRearSectionGroup.add(tgOvalBase);

  const tgOvalFace = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.096), fordOvalMat);
  tgOvalFace.position.set(0, 1.01, -1.092);
  tgOvalFace.rotation.y = Math.PI;
  bedRearSectionGroup.add(tgOvalFace);

  const tgF150 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.075), f150BadgeMat);
  tgF150.position.set(0.58, 0.85, -1.082);
  tgF150.rotation.y = Math.PI;
  bedRearSectionGroup.add(tgF150);

  for (const side of [1, -1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.47, 0.13), taillightMat);
    tl.position.set(side * 0.90, 1.04, -1.025);
    bedRearSectionGroup.add(tl);
  }

  // ---- Rear Step Bumper, Tow Hitch Receiver, DESERT 26 Plate & Under-Bed Spare Tire ----
  for (const side of [1, -1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.22), bumperMat);
    wing.position.set(side * 0.65, 0.56, -1.16);
    wing.castShadow = true;
    wing.receiveShadow = true;
    bedRearSectionGroup.add(wing);

    const stepPad = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.032, 0.21), darkGrayTrimMat);
    stepPad.position.set(side * 0.65, 0.675, -1.16);
    bedRearSectionGroup.add(stepPad);
  }

  const centerBumper = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.16, 0.16), bumperMat);
  centerBumper.position.set(0, 0.51, -1.13);
  bedRearSectionGroup.add(centerBumper);

  const centerStepPad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.032, 0.16), darkGrayTrimMat);
  centerStepPad.position.set(0, 0.60, -1.13);
  bedRearSectionGroup.add(centerStepPad);

  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.175, 0.018), matteBlackMat);
  plateFrame.position.set(0, 0.54, -1.215);
  bedRearSectionGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.16), plateMat);
  plateMesh.position.set(0, 0.54, -1.226);
  plateMesh.rotation.y = Math.PI;
  bedRearSectionGroup.add(plateMesh);

  // Class IV 2" Square Tow Hitch Receiver under rear bumper
  const hitchBeam = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.08), chassisSteelMat);
  hitchBeam.position.set(0, 0.39, -1.10);
  bedRearSectionGroup.add(hitchBeam);

  const hitchReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.16), matteBlackMat);
  hitchReceiver.position.set(0, 0.37, -1.18);
  bedRearSectionGroup.add(hitchReceiver);

  const hitchHole = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.056, 0.02),
    new THREE.MeshBasicMaterial({ color: 0x050506 })
  );
  hitchHole.position.set(0, 0.37, -1.255);
  bedRearSectionGroup.add(hitchHole);

  // Visible Full-Size Spare Tire tucked horizontally underneath the rear bed!
  const spareGroup = new THREE.Group();
  spareGroup.position.set(0, 0.45, -0.60);
  bedRearSectionGroup.add(spareGroup);

  const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.23, 20), tireMat);
  spareTire.castShadow = true;
  spareGroup.add(spareTire);

  const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.24, 14), chassisSteelMat);
  spareGroup.add(spareRim);

  // Passenger-side angled exhaust tailpipe exiting behind the rear wheel
  bedRearSectionGroup.add(createStrut(
    THREE,
    [-0.36, 0.46, -0.15],
    [-0.92, 0.41, -0.66],
    0.068,
    0.068,
    exhaustMat,
    false
  ));

  // Optional Tonneau Cover (hidden by default so recessed open bed & road-trip gear shine)
  const tonneauMesh = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.04, 2.20), matteBlackMat);
  tonneauMesh.position.set(0, 1.335, -1.62);
  tonneauMesh.visible = Boolean(activeSpec.tonneauCover);
  bedGroup.add(tonneauMesh);

  // ============================================================================
  // 2E. CLEAN ROAD-TRIP CARGO INSIDE THE OPEN PICKUP BED
  // ============================================================================
  const cargoGroup = new THREE.Group();
  cargoGroup.visible = activeSpec.cargoVisible !== false && !activeSpec.tonneauCover;
  bedGroup.add(cargoGroup);

  // 1. Classic Red & White Desert Cooler
  const coolerGroup = new THREE.Group();
  coolerGroup.position.set(-0.42, 0.75, -0.92);
  coolerGroup.rotation.y = 0.06;
  cargoGroup.add(coolerGroup);

  const coolerRedMat = new THREE.MeshStandardMaterial({ color: 0xc93524, roughness: 0.44, metalness: 0.06 });
  const coolerWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.36, metalness: 0.05 });

  const coolerBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.42), coolerRedMat);
  coolerBody.position.y = 0.17;
  coolerBody.castShadow = true;
  coolerBody.receiveShadow = true;
  coolerGroup.add(coolerBody);

  const coolerLid = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.075, 0.44), coolerWhiteMat);
  coolerLid.position.y = 0.37;
  coolerLid.castShadow = true;
  coolerGroup.add(coolerLid);

  for (const lx of [-0.20, 0.20]) {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.03), matteBlackMat);
    latch.position.set(lx, 0.33, -0.22);
    coolerGroup.add(latch);
  }
  for (const hx of [-0.355, 0.355]) {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.14), coolerWhiteMat);
    handle.position.set(hx, 0.24, 0);
    coolerGroup.add(handle);
  }

  // 2. Rugged Desert-Olive Canvas Duffel Bag w/ leather straps
  const duffelGroup = new THREE.Group();
  duffelGroup.position.set(0.36, 0.75, -0.94);
  duffelGroup.rotation.y = -0.14;
  cargoGroup.add(duffelGroup);

  const duffelMat = new THREE.MeshStandardMaterial({ color: 0x5c6348, roughness: 0.92 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6b4328, roughness: 0.65 });

  const duffelBody = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.64, 12), duffelMat);
  duffelBody.rotation.z = Math.PI / 2;
  duffelBody.scale.set(1.0, 1.0, 0.92);
  duffelBody.position.y = 0.16;
  duffelBody.castShadow = true;
  duffelGroup.add(duffelBody);

  for (const sx of [-0.14, 0.14]) {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.015, 6, 14), leatherMat);
    strap.rotation.y = Math.PI / 2;
    strap.position.set(sx, 0.16, 0);
    duffelGroup.add(strap);
  }

  // 3. Road-Trip Mechanic Tool Kit + 2 Spare Quarts of 5W-20 Oil
  const toolKit = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.21, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x9e1f1c, roughness: 0.55, metalness: 0.2 })
  );
  toolKit.position.set(-0.44, 0.855, -1.42);
  toolKit.rotation.y = -0.08;
  toolKit.castShadow = true;
  cargoGroup.add(toolKit);

  const toolHandle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), matteBlackMat);
  toolHandle.position.set(-0.44, 0.975, -1.42);
  cargoGroup.add(toolHandle);

  const oilBottleMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.42 });
  for (const ox of [-0.14, -0.05]) {
    const bottle = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.21, 0.095), oilBottleMat);
    bottle.position.set(ox, 0.855, -1.40);
    cargoGroup.add(bottle);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 8), matteBlackMat);
    cap.position.set(ox, 0.975, -1.40);
    cargoGroup.add(cap);
  }

  // 4. Neatly Draped Suit Garment Bag (tailored charcoal fabric + brass hook!)
  const suitGroup = new THREE.Group();
  suitGroup.position.set(0.24, 0.82, -1.78);
  suitGroup.rotation.y = 0.08;
  cargoGroup.add(suitGroup);

  const suitBagMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.86 });
  const suitMain = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.095, 0.96), suitBagMat);
  suitMain.castShadow = true;
  suitMain.receiveShadow = true;
  suitGroup.add(suitMain);

  const suitZip = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.94), exhaustMat);
  suitZip.position.y = 0.05;
  suitGroup.add(suitZip);

  const suitHook = new THREE.Mesh(
    new THREE.TorusGeometry(0.032, 0.006, 6, 10, Math.PI * 1.3),
    new THREE.MeshStandardMaterial({ color: 0xd9b35f, metalness: 0.82, roughness: 0.25 })
  );
  suitHook.rotation.x = Math.PI / 2;
  suitHook.position.set(0, 0.04, 0.50);
  suitGroup.add(suitHook);

  const strapMat = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.72 });
  cargoGroup.add(createStrut(THREE, [-0.80, 0.84, -0.72], [0.80, 0.84, -1.16], 0.018, 0.018, strapMat, false));
  cargoGroup.add(createStrut(THREE, [0.80, 0.84, -0.72], [-0.80, 0.84, -1.16], 0.018, 0.018, strapMat, false));

  // ============================================================================
  // 3. HEADLIGHT SPOTLIGHTS, VOLUMETRIC CONES & BRAKE GLOW
  // ============================================================================
  const lightsGroup = new THREE.Group();
  bodyOrigin.add(lightsGroup);

  const spotLights = [];
  const beamCones = [];
  const beamConeMat = createHeadlightConeMaterial(THREE);

  const beamLen = 15.5;
  const beamGeom = new THREE.ConeGeometry(2.55, beamLen, 20, 1, true);
  beamGeom.translate(0, -beamLen * 0.5, 0);
  beamGeom.rotateX(-Math.PI / 2);

  for (const side of [1, -1]) {
    const spot = new THREE.SpotLight(0xffe6b8, 0, 42, Math.PI * 0.23, 0.68, 1.35);
    spot.castShadow = false;
    spot.position.set(side * 0.74, 0.96, 2.82);

    const target = new THREE.Object3D();
    target.position.set(side * 0.95, 0.05, 19.0);
    lightsGroup.add(target);
    spot.target = target;
    lightsGroup.add(spot);
    spotLights.push(spot);

    const cone = new THREE.Mesh(beamGeom, beamConeMat);
    cone.position.set(side * 0.74, 0.96, 2.80);
    cone.rotation.x = 0.085;
    cone.rotation.y = side * 0.03;
    cone.visible = false;
    lightsGroup.add(cone);
    beamCones.push(cone);
  }

  const brakeGlowLight = new THREE.PointLight(0xff2218, 0, 5.5, 2.0);
  brakeGlowLight.position.set(0, 0.98, -1.36);
  bedRearSectionGroup.add(brakeGlowLight);

  // ============================================================================
  // 4. DESERT DUST PARTICLE SYSTEM (1-draw-call pooled shader points)
  // ============================================================================
  const dustSystem = createDesertDustSystem(THREE);
  rootGroup.add(dustSystem.points);

  // ============================================================================
  // 5. LIVE SPEC APPLICATION (`applySpec`) & HEADLIGHT CONTROL (`setHeadlights`)
  // ============================================================================
  let headlightsOn = false;
  let lastIsNight = null;

  function applyFinish(mat, finish, paintColorObj) {
    if (finish === 'chrome') {
      mat.color.setHex(0xdde4ee);
      mat.metalness = 0.88;
      mat.roughness = 0.18;
    } else if (finish === 'body') {
      mat.color.copy(paintColorObj);
      mat.metalness = activeSpec.paintMetalness;
      mat.roughness = activeSpec.paintRoughness;
    } else if (finish === 'dark-gray') {
      mat.color.setHex(0x3a3f47);
      mat.metalness = 0.35;
      mat.roughness = 0.56;
    } else {
      // Matte-black (#1E1E1E) utilitarian 2009 XL trim
      mat.color.setHex(0x1e1e1e);
      mat.metalness = 0.10;
      mat.roughness = 0.84;
    }
    mat.needsUpdate = true;
  }

  function applyBedLength(newBedLen) {
    const isLong = newBedLen >= 7.5 || newBedLen === '8' || newBedLen === '8.0';
    bedExtra = isLong ? 0.45 : 0.0;
    rearAxleZ = BASE_REAR_AXLE_Z - bedExtra;

    rearAxleGroup.position.z = rearAxleZ;
    bedRearSectionGroup.position.z = rearAxleZ;

    const desiredFrontLen = baseFrontBayLen + bedExtra;
    bedFrontStretch.scale.z = desiredFrontLen / baseFrontBayLen;

    const frameScale = (5.45 + bedExtra) / 5.45;
    for (const rail of frameRails) {
      rail.scale.z = frameScale;
      rail.position.z = 0.05 - bedExtra * 0.5;
    }
    driveshaft.scale.y = (1.95 + bedExtra) / 1.95;
    driveshaft.position.z = -0.68 - bedExtra * 0.5;

    tonneauMesh.scale.z = (2.20 + bedExtra) / 2.20;
    tonneauMesh.position.z = -1.62 - bedExtra * 0.5;

    dimensions.length = Number((5.89 + bedExtra).toFixed(2));
  }

  function applySpec(newSpec = {}) {
    if (!newSpec || typeof newSpec !== 'object') return;
    if (newSpec.paintPreset && PAINT_PRESETS[newSpec.paintPreset]) {
      Object.assign(activeSpec, PAINT_PRESETS[newSpec.paintPreset]);
    }
    Object.assign(activeSpec, newSpec);

    if (activeSpec.paintColor) {
      paintMat.color.set(activeSpec.paintColor);
    }
    if (typeof activeSpec.paintMetalness === 'number') {
      paintMat.metalness = activeSpec.paintMetalness;
    }
    if (typeof activeSpec.paintRoughness === 'number') {
      paintMat.roughness = activeSpec.paintRoughness;
    }
    if ('clearcoat' in paintMat && typeof activeSpec.paintClearcoat === 'number') {
      paintMat.clearcoat = activeSpec.paintClearcoat;
    }
    paintMat.needsUpdate = true;

    applyFinish(grilleMat, activeSpec.grilleFinish, paintMat.color);
    applyFinish(bumperMat, activeSpec.bumperFinish, paintMat.color);
    applyFinish(flareMat, activeSpec.flareFinish, paintMat.color);

    const isAlloy = activeSpec.wheelStyle === 'alloy';
    rimMat.color.setHex(isAlloy ? 0xd2d8e0 : 0x8b9096);
    rimMat.metalness = isAlloy ? 0.82 : 0.56;
    rimMat.roughness = isAlloy ? 0.22 : 0.38;
    rimMat.needsUpdate = true;
    for (const w of allWheelObjects) {
      w.steelSlotsGroup.visible = !isAlloy;
      w.alloySpokesGroup.visible = isAlloy;
    }

    const hlTex = activeSpec.headlightStyle === 'black' ? texHeadlightBlack : texHeadlightChrome;
    if (hlTex && headlightMat.map !== hlTex) {
      headlightMat.map = hlTex;
      headlightMat.needsUpdate = true;
    }

    runningBoardsGroup.visible = Boolean(activeSpec.runningBoards);
    tonneauMesh.visible = Boolean(activeSpec.tonneauCover);
    cargoGroup.visible = activeSpec.cargoVisible !== false && !activeSpec.tonneauCover;
    driverGroup.visible = activeSpec.driverVisible !== false;

    if (newSpec.plateText && typeof newSpec.plateText === 'string') {
      const updatedPlate = createLicensePlateTexture(THREE, newSpec.plateText.slice(0, 12));
      if (updatedPlate) {
        if (plateMat.map) plateMat.map.dispose();
        plateMat.map = updatedPlate;
        plateMat.needsUpdate = true;
      }
    }

    applyBedLength(activeSpec.bedLength);
  }

  function setHeadlights(on) {
    headlightsOn = Boolean(on);

    headlightMat.emissiveIntensity = headlightsOn ? 2.4 : 0.0;
    headlightAmberMat.emissiveIntensity = headlightsOn ? 1.45 : 0.08;
    plateMat.emissiveIntensity = headlightsOn ? 0.52 : 0.0;
    chmslCargoMat.emissiveIntensity = headlightsOn ? 0.25 : 0.0;

    for (const spot of spotLights) {
      spot.intensity = headlightsOn ? 22.0 : 0.0;
    }
    beamConeMat.uniforms.uOpacity.value = headlightsOn ? 0.22 : 0.0;
    for (const cone of beamCones) {
      cone.visible = headlightsOn;
    }
  }

  applySpec(activeSpec);
  setHeadlights(false);

  // ============================================================================
  // 6. REAL-TIME ANIMATION LOOP (`update(dt, state)`)
  // ============================================================================
  let wheelSpinAngle = 0;
  let smoothSteer = 0;

  let pitch = STOCK_4X4_RAKE;
  let pitchVel = 0;
  let roll = 0;
  let rollVel = 0;
  let heave = 0;
  let heaveVel = 0;

  let antPitch = 0;
  let antPitchVel = 0;
  let antRoll = 0;
  let antRollVel = 0;
  let prevSpeedMph = 0;
  let simTime = 0;
  let smoothBrake = 0;

  function update(dt, state = {}) {
    const safeDt = clamp(dt || 0, 0, 0.08);
    simTime += safeDt;

    const speedMph = Number.isFinite(state.speedMph) ? state.speedMph : 0;
    const steerTarget = clamp(Number.isFinite(state.steerAngle) ? state.steerAngle : 0, -0.55, 0.55);
    const braking = Boolean(state.braking);
    const throttle = clamp(Number.isFinite(state.throttle) ? state.throttle : 0, 0, 1);
    const roadPitch = Number.isFinite(state.roadPitch) ? state.roadPitch : 0;
    const offroadDust = clamp(Number.isFinite(state.offroadDust) ? state.offroadDust : 0, 0, 1.5);

    if (typeof state.isNight === 'boolean' && state.isNight !== lastIsNight) {
      lastIsNight = state.isNight;
      setHeadlights(state.isNight);
    }

    // 1. Physically accurate wheel spin from speedMph
    const speedMps = speedMph * 0.44704;
    wheelSpinAngle = (wheelSpinAngle + (speedMps / TIRE_RADIUS) * safeDt) % (Math.PI * 2);
    for (const w of allWheelObjects) {
      w.spinGroup.rotation.x = wheelSpinAngle;
    }

    // 2. Smooth front wheel steering (Ackermann inner gain) + steering wheel turn
    const steerLerp = 1 - Math.exp(-12 * safeDt);
    smoothSteer += (steerTarget - smoothSteer) * steerLerp;
    const ackFL = smoothSteer > 0 ? smoothSteer * 1.07 : smoothSteer * 0.94;
    const ackFR = smoothSteer < 0 ? smoothSteer * 1.07 : smoothSteer * 0.94;
    wheelPivotFL.rotation.y = ackFL;
    wheelPivotFR.rotation.y = ackFR;
    steeringWheelGroup.rotation.z = -smoothSteer * 3.1;

    // 3. Dynamic 4x4 Spring Suspension (nose lifts on throttle, dips on brake, rolls in turns!)
    const accelMphPerSec = safeDt > 0.0005 ? clamp((speedMph - prevSpeedMph) / safeDt, -35, 35) : 0;
    prevSpeedMph = speedMph;

    const speedFactor = clamp(Math.abs(speedMph) / 55, 0, 1.25);

    const throttleLift = -throttle * 0.026 - Math.max(0, accelMphPerSec) * 0.0008;
    const brakeDive = (braking ? 0.036 * Math.min(1, Math.abs(speedMph) / 14 + 0.35) : 0)
      + Math.max(0, -accelMphPerSec) * 0.0011;
    const gradeTransfer = clamp(-roadPitch * 0.14, -0.024, 0.024);
    const targetPitch = STOCK_4X4_RAKE + clamp(throttleLift + brakeDive + gradeTransfer, -0.055, 0.065);

    const targetRoll = clamp(smoothSteer * speedFactor * 0.145, -0.09, 0.09);

    const roadRipple =
      (Math.sin(simTime * 11.5) * 0.0045 + Math.sin(simTime * 19.3) * 0.0025) *
      (Math.min(1, Math.abs(speedMph) / 40) + offroadDust * 1.8);
    const targetHeave = roadRipple - (braking ? 0.012 : 0) + throttle * 0.008;

    pitchVel += ((targetPitch - pitch) * 46 - pitchVel * 9.5) * safeDt;
    pitch += pitchVel * safeDt;

    rollVel += ((targetRoll - roll) * 42 - rollVel * 8.8) * safeDt;
    roll += rollVel * safeDt;

    heaveVel += ((targetHeave - heave) * 72 - heaveVel * 12.5) * safeDt;
    heave += heaveVel * safeDt;

    sprungPivot.rotation.x = pitch;
    sprungPivot.rotation.z = roll;
    sprungPivot.position.y = SPRUNG_PIVOT_Y + heave;

    // 4. Flexible Steel Whip Antenna Sway (wind drag + inertial whip)
    const windBend = -clamp((speedMph * speedMph) / 14500, 0, 0.34);
    const inertiaBend = clamp(-accelMphPerSec * 0.0075, -0.18, 0.18);
    const targetAntPitch = windBend + inertiaBend + Math.sin(simTime * 7.4) * 0.014 * speedFactor;
    const targetAntRoll = clamp(smoothSteer * speedFactor * 0.28, -0.22, 0.22);

    antPitchVel += ((targetAntPitch - antPitch) * 68 - antPitchVel * 4.8) * safeDt;
    antPitch += antPitchVel * safeDt;
    antRollVel += ((targetAntRoll - antRoll) * 62 - antRollVel * 4.6) * safeDt;
    antRoll += antRollVel * safeDt;

    antennaPivot.rotation.x = antPitch;
    antennaPivot.rotation.z = antRoll;

    // 5. Taillights, CHMSL 3rd Brake Light & Rear Brake Glow Flare
    const brakeTarget = braking ? 1.0 : 0.0;
    smoothBrake += (brakeTarget - smoothBrake) * (1 - Math.exp(-18 * safeDt));

    const baseTailEmissive = headlightsOn ? 0.85 : 0.08;
    taillightMat.emissiveIntensity = baseTailEmissive + smoothBrake * 2.55;
    chmslRedMat.emissiveIntensity = (headlightsOn ? 0.12 : 0.04) + smoothBrake * 2.85;
    brakeGlowLight.intensity = smoothBrake * (headlightsOn ? 3.2 : 1.6);

    // 6. Desert Dust Particle System behind rear tires
    dustSystem.update(safeDt, rearAxleZ, speedMph, smoothSteer, offroadDust, headlightsOn);
  }

  return {
    group: rootGroup,
    update,
    setHeadlights,
    applySpec,
    dimensions
  };
}

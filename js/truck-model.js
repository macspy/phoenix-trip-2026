/**
 * 2009 Ford F-150 XL SuperCab 4x4 — Showroom PBR Procedural 3D Vehicle (Three.js 0.170.0 ESM)
 *
 * Authentic 12th-Gen (2009 MY) Ford F-150 XL SuperCab 4x4 5.4L V8 Styleside:
 *   - Automotive Clearcoat PBR Paint: Ford E4 Vermilion Red (#C4211D, clearcoat 1.0, clearcoatRoughness 0.07)
 *     w/ live applySpec() toggle to Royal Red Metallic (#7B171E)
 *   - Utilitarian XL Trim: Grained matte-black (#1D1F23) 3-bar horizontal grille w/ beveled honeycomb mesh
 *     & 3D-framed Ford Blue Oval, matte-black steel front & rear bumpers, front 4x4 tow hooks,
 *     recessed matte-black door handles, rubber window seals, manual-fold XL mirrors,
 *     17" grey styled-steel 6-lug wheels (#8B9096) w/ black hub caps, vented brake rotors & calipers,
 *     and chunky P265/70R17 AT tires w/ procedural tread & sidewall bump/roughness maps
 *   - Multi-element crystal 2009 square-cut headlights & 12th-gen taillights w/ independent white reverse lamps
 *   - Grounded soft radial contact shadow decal (y = 0.015), open spray-in bedliner cargo box,
 *     visible cabin interior (seats, dash, glowing gauge cluster, steering wheel, driver),
 *     and setCabMode(inCab) hook for seamless first-person in-cab cockpit integration
 *
 * Coordinate convention:
 *   +Z = forward (nose/grille), -Z = rear (tailgate/bumper), +Y = up
 *   +X = driver side (left, LHD), -X = passenger side (right, whip antenna)
 *   Bottom of all 4 tires sits at EXACT y = 0.000.
 *
 * Public contract:
 *   export function createF150Truck(THREE, spec = {}) -> {
 *     group,
 *     update(dt, state),
 *     setHeadlights(on),
 *     applySpec(spec),
 *     setCabMode(inCab),
 *     setHoodOpen(open, instant),
 *     setFuelDoorOpen(open, instant),
 *     isFuelDoorOpen(),
 *     dimensions: { length, width, height },
 *     dispose()
 *   }
 */

import { createPBRMaterialLibrary, heightCanvasToNormalTexture } from './pbr-materials.js';

const PAINT_PRESETS = {
  vermilion: {
    paintColor: '#b81c18',
    paintMetalness: 0.24,
    paintRoughness: 0.28,
    paintClearcoat: 0.72,
    paintClearcoatRoughness: 0.14,
    paintSpecularIntensity: 0.65,
    paintEnvMapIntensity: 0.78
  },
  royal: {
    paintColor: '#72151c',
    paintMetalness: 0.36,
    paintRoughness: 0.26,
    paintClearcoat: 0.76,
    paintClearcoatRoughness: 0.12,
    paintSpecularIntensity: 0.68,
    paintEnvMapIntensity: 0.85
  }
};

const DEFAULT_SPEC = {
  paintColor: '#b81c18',        // 2009 Ford E4 Vermilion Red (calibrated for HDR PMREM + ACESFilmic!)
  paintMetalness: 0.24,
  paintRoughness: 0.28,
  paintClearcoat: 0.72,
  paintClearcoatRoughness: 0.14,
  paintSpecularIntensity: 0.65,
  paintEnvMapIntensity: 0.78,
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
  antennaHeight: 2.12,
  lift: 0.0                     // Optional suspension lift in meters (0 = authentic factory 4x4 stance)
};

// Realistic 2009 F-150 SuperCab 4x4 meter constants
const TIRE_RADIUS = 0.40;       // ~31.5" P265/70R17 AT tire -> bottom of tires at EXACT y = 0.000
const TIRE_WIDTH = 0.275;
const RIM_RADIUS = 0.226;       // 17" wheel rim + bead lip
const TRACK_HALF = 0.855;       // 67.3" track; outer tire face ±0.992
const FRONT_AXLE_Z = 1.98;
const BASE_REAR_AXLE_Z = -1.69; // 3.67m (144.5") wheelbase for 6.5' bed SuperCab
const WHEEL_ARCH_R = 0.515;     // Generous 4x4 clearance even at full ±0.52 rad lock + brake dive
const WHEEL_ARCH_Y = 0.445;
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

function finalizeTexture(THREE, canvas, { repeatX = 1, repeatY = 1, srgb = true, anisotropy = 8 } = {}) {
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb && 'SRGBColorSpace' in THREE) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function makePrng(seedInit) {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Converts a grayscale height canvas into a seamless tangent-space RGB normal texture
 * using `heightCanvasToNormalTexture` from `./pbr-materials.js` (headless-safe).
 */
function buildNormalFromHeightCanvas(THREE, canvas, strength = 2.4, { repeatX = 1, repeatY = 1, anisotropy = 16 } = {}) {
  if (!canvas) return null;
  const opts = { anisotropy };
  if (repeatX !== 1 || repeatY !== 1) {
    opts.repeat = [repeatX, repeatY];
  }
  return heightCanvasToNormalTexture(THREE, canvas, strength, opts);
}

// ============================================================================
// High-Res Procedural PBR CanvasTextures (512px–1024px, Zero External Fetches)
// ============================================================================

function createFordOvalTexture(THREE) {
  const c = makeCanvas(512, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);

  // Outer polished chrome bezel oval
  ctx.beginPath();
  ctx.ellipse(256, 128, 246, 114, 0, 0, Math.PI * 2);
  const chromeGrad = ctx.createLinearGradient(0, 12, 0, 244);
  chromeGrad.addColorStop(0, '#ffffff');
  chromeGrad.addColorStop(0.28, '#cfd8e4');
  chromeGrad.addColorStop(0.48, '#6f7c8e');
  chromeGrad.addColorStop(0.56, '#434d5b');
  chromeGrad.addColorStop(0.82, '#c8d2df');
  chromeGrad.addColorStop(1, '#f4f8fd');
  ctx.fillStyle = chromeGrad;
  ctx.fill();

  // Inner bezel shadow groove
  ctx.beginPath();
  ctx.ellipse(256, 128, 232, 101, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#071b40';
  ctx.fill();

  // Deep heritage Ford Blue enamel dome gradient
  ctx.beginPath();
  ctx.ellipse(256, 128, 224, 94, 0, 0, Math.PI * 2);
  const blueGrad = ctx.createRadialGradient(256, 86, 22, 256, 128, 235);
  blueGrad.addColorStop(0, '#2a78df');
  blueGrad.addColorStop(0.45, '#0e479e');
  blueGrad.addColorStop(0.82, '#072a66');
  blueGrad.addColorStop(1, '#041940');
  ctx.fillStyle = blueGrad;
  ctx.fill();

  // Crisp inner silver pinstripe ring
  ctx.beginPath();
  ctx.ellipse(256, 128, 208, 80, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(240, 247, 255, 0.94)';
  ctx.lineWidth = 5.5;
  ctx.stroke();

  // Gloss clear-dome upper highlight
  ctx.beginPath();
  ctx.ellipse(256, 84, 178, 38, 0, Math.PI, Math.PI * 2);
  const sheen = ctx.createLinearGradient(0, 44, 0, 96);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.30)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
  ctx.fillStyle = sheen;
  ctx.fill();

  // Stylized Ford script with metallic drop shadow
  ctx.fillStyle = '#f8fbff';
  ctx.font = 'italic 700 112px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(2, 10, 28, 0.65)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;
  ctx.fillText('Ford', 256, 133);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createMoldedTrimTextures(THREE, heightToNormal = buildNormalFromHeightCanvas) {
  const cBump = makeCanvas(512, 512);
  const cRough = makeCanvas(512, 512);
  if (!cBump || !cRough) return { bumpMap: null, normalMap: null, roughnessMap: null };

  const bCtx = cBump.getContext('2d');
  const rCtx = cRough.getContext('2d');

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = 'rgb(208,208,208)';
  rCtx.fillRect(0, 0, 512, 512);

  const rand = makePrng(7331);
  // Multi-scale molded polypropylene pebble grain (macro dimples + crisp fine automotive stipple)
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rand() * 512);
    const y = Math.floor(rand() * 512);
    const rad = 1.5 + rand() * 2.5;
    const bv = 104 + Math.floor(rand() * 56);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.65)`;
    bCtx.beginPath();
    bCtx.arc(x, y, rad, 0, Math.PI * 2);
    bCtx.fill();
  }
  for (let i = 0; i < 18000; i++) {
    const x = Math.floor(rand() * 512);
    const y = Math.floor(rand() * 512);
    const sz = rand() > 0.7 ? 3 : 2;
    const bv = 86 + Math.floor(rand() * 88);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, sz, sz);

    const rv = 186 + Math.floor(rand() * 48);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, sz, sz);
  }

  return {
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 6, repeatY: 6, srgb: false }),
    normalMap: heightToNormal(THREE, cBump, 1.9, { repeatX: 6, repeatY: 6, anisotropy: 16 }),
    roughnessMap: finalizeTexture(THREE, cRough, { repeatX: 6, repeatY: 6, srgb: false })
  };
}

function createHoneycombTextures(THREE, heightToNormal = buildNormalFromHeightCanvas) {
  const cMap = makeCanvas(512, 512);
  const cBump = makeCanvas(512, 512);
  if (!cMap || !cBump) return { map: null, bumpMap: null, normalMap: null };

  const ctx = cMap.getContext('2d');
  const bCtx = cBump.getContext('2d');

  // Deep radiator cavity with subtle metallic aluminum condenser core fins behind honeycomb
  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(138, 152, 168, 0.11)';
  for (let y = 0; y < 512; y += 7) {
    ctx.fillRect(0, y, 512, 2);
  }
  ctx.fillStyle = 'rgba(180, 194, 210, 0.06)';
  for (let x = 0; x < 512; x += 28) {
    ctx.fillRect(x, 0, 3, 512);
  }

  bCtx.fillStyle = '#060606';
  bCtx.fillRect(0, 0, 512, 512);

  const r = 24;
  const dx = r * Math.sqrt(3);
  const dy = r * 1.5;

  const drawHexGrid = (targetCtx, strokeStyle, lineWidth, offsetY = 0) => {
    targetCtx.strokeStyle = strokeStyle;
    targetCtx.lineWidth = lineWidth;
    targetCtx.lineJoin = 'miter';
    for (let row = -1; row < 16; row++) {
      for (let col = -1; col < 15; col++) {
        const cx = col * dx + (row % 2 ? dx * 0.5 : 0);
        const cy = row * dy + offsetY;
        targetCtx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k + Math.PI / 6;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (k === 0) targetCtx.moveTo(px, py);
          else targetCtx.lineTo(px, py);
        }
        targetCtx.closePath();
        targetCtx.stroke();
      }
    }
  };

  // Multi-pass beveled 3D honeycomb mesh walls
  drawHexGrid(ctx, '#17191e', 11.0, 1.5);
  drawHexGrid(ctx, '#3e434d', 5.0, -1.0);
  drawHexGrid(ctx, '#262a31', 3.0, 0.0);

  drawHexGrid(bCtx, '#6c6c6c', 12.0, 0);
  drawHexGrid(bCtx, '#bcbcbc', 7.5, 0);
  drawHexGrid(bCtx, '#f8f8f8', 3.5, 0);

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 3.4, repeatY: 1.4, srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 3.4, repeatY: 1.4, srgb: false }),
    normalMap: heightToNormal(THREE, cBump, 3.0, { repeatX: 3.4, repeatY: 1.4, anisotropy: 16 })
  };
}

function createF150BadgeTexture(THREE) {
  const c = makeCanvas(512, 192);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 192);

  // Classic 12th-gen trapezoidal chrome-bezel fender/tailgate emblem
  const outerGrad = ctx.createLinearGradient(0, 14, 0, 178);
  outerGrad.addColorStop(0, '#f4f8fc');
  outerGrad.addColorStop(0.45, '#b6c0ce');
  outerGrad.addColorStop(0.55, '#687382');
  outerGrad.addColorStop(1, '#dce3ec');

  ctx.beginPath();
  ctx.moveTo(28, 16);
  ctx.lineTo(494, 16);
  ctx.lineTo(468, 176);
  ctx.lineTo(12, 176);
  ctx.closePath();
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // Inner satin-black enameled plaque
  ctx.beginPath();
  ctx.moveTo(42, 30);
  ctx.lineTo(476, 30);
  ctx.lineTo(454, 162);
  ctx.lineTo(28, 162);
  ctx.closePath();
  const innerGrad = ctx.createLinearGradient(0, 30, 0, 162);
  innerGrad.addColorStop(0, '#22262d');
  innerGrad.addColorStop(0.5, '#121519');
  innerGrad.addColorStop(1, '#1d2128');
  ctx.fillStyle = innerGrad;
  ctx.fill();

  // Divider bar between F-150 & XL trim
  ctx.fillStyle = '#aeb8c6';
  ctx.fillRect(354, 42, 4, 108);

  // Embossed chrome F-150 lettering
  const textGrad = ctx.createLinearGradient(0, 52, 0, 144);
  textGrad.addColorStop(0, '#ffffff');
  textGrad.addColorStop(0.52, '#d2dbe6');
  textGrad.addColorStop(1, '#8c97a6');
  ctx.fillStyle = textGrad;
  ctx.font = '900 88px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 3;
  ctx.fillText('F-150', 48, 98);

  ctx.fillStyle = '#cfd8e4';
  ctx.font = '800 50px Arial, sans-serif';
  ctx.fillText('XL', 374, 100);

  return finalizeTexture(THREE, c, { srgb: true });
}

function create4x4DecalTexture(THREE) {
  const c = makeCanvas(512, 224);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 224);

  ctx.save();
  ctx.translate(256, 114);
  ctx.transform(1, 0, -0.22, 1, 0, 0);

  ctx.font = '900 124px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Crisp outer silver-metallic decal outline
  ctx.lineWidth = 18;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(238, 242, 248, 0.94)';
  ctx.strokeText('4x4', 0, 0);

  // Dark brushed metallic charcoal interior fill
  const grad = ctx.createLinearGradient(0, -60, 0, 60);
  grad.addColorStop(0, '#4a5260');
  grad.addColorStop(0.45, '#191d24');
  grad.addColorStop(0.55, '#11141a');
  grad.addColorStop(1, '#687180');
  ctx.fillStyle = grad;
  ctx.fillText('4x4', 0, 0);

  // Crisp underline bar w/ authentic red off-road accent tip
  ctx.fillStyle = '#e5eaf2';
  ctx.fillRect(-162, 64, 324, 11);
  ctx.fillStyle = '#dc3a26';
  ctx.fillRect(68, 64, 94, 11);
  ctx.restore();

  return finalizeTexture(THREE, c, { srgb: true });
}

function createLicensePlateTexture(THREE, plateText = 'DESERT 26') {
  const c = makeCanvas(512, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Southwest sunset gradient plate (stylized — zero PII!)
  const sky = ctx.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#2c2246');
  sky.addColorStop(0.32, '#8b3e56');
  sky.addColorStop(0.62, '#e27f48');
  sky.addColorStop(0.84, '#f6c57a');
  sky.addColorStop(1, '#df995b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 256);

  // Sonoran mesa & saguaro silhouette along horizon
  ctx.fillStyle = '#361f26';
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(0, 204);
  ctx.lineTo(68, 192);
  ctx.lineTo(100, 172);
  ctx.lineTo(188, 172);
  ctx.lineTo(216, 198);
  ctx.lineTo(328, 194);
  ctx.lineTo(364, 176);
  ctx.lineTo(444, 180);
  ctx.lineTo(512, 200);
  ctx.lineTo(512, 256);
  ctx.closePath();
  ctx.fill();

  // Twin saguaro silhouettes
  ctx.fillRect(56, 156, 8, 44);
  ctx.fillRect(46, 168, 10, 6);
  ctx.fillRect(46, 158, 6, 12);
  ctx.fillRect(456, 152, 8, 48);
  ctx.fillRect(464, 164, 10, 6);
  ctx.fillRect(470, 154, 6, 12);

  // Embossed perimeter rim
  ctx.strokeStyle = '#f8eedc';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 240);

  // Top & bottom mounting bolt dots
  ctx.fillStyle = '#9aa3b0';
  for (const [bx, by] of [[116, 26], [396, 26], [116, 230], [396, 230]]) {
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#fff6e6';
  ctx.font = '700 30px "Trebuchet MS", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SOUTHWEST · I-10', 256, 48);

  // Registration tag sticker
  ctx.fillStyle = '#f3d158';
  ctx.fillRect(410, 26, 70, 28);
  ctx.fillStyle = '#1f1c18';
  ctx.font = '700 18px monospace';
  ctx.fillText('DEC 26', 445, 45);

  // Stamped bold plate lettering
  ctx.font = '900 84px "Arial Narrow", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255, 246, 232, 0.9)';
  ctx.strokeText(plateText, 256, 138);
  ctx.fillStyle = '#1b1424';
  ctx.fillText(plateText, 256, 138);

  ctx.fillStyle = '#f8e7ce';
  ctx.font = '700 22px Arial, sans-serif';
  ctx.fillText('PHOENIX RUN', 256, 224);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createBedlinerTextures(THREE, heightToNormal = buildNormalFromHeightCanvas) {
  const cMap = makeCanvas(512, 512);
  const cBump = makeCanvas(512, 512);
  const cRough = makeCanvas(512, 512);
  if (!cMap || !cBump || !cRough) return { map: null, bumpMap: null, normalMap: null, roughnessMap: null };

  const ctx = cMap.getContext('2d');
  const bCtx = cBump.getContext('2d');
  const rCtx = cRough.getContext('2d');

  ctx.fillStyle = '#1b1d20';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = 'rgb(228,228,228)';
  rCtx.fillRect(0, 0, 512, 512);

  // Stamped longitudinal F-150 cargo floor ribs
  for (let x = 0; x < 512; x += 64) {
    const grad = ctx.createLinearGradient(x, 0, x + 64, 0);
    grad.addColorStop(0, '#111316');
    grad.addColorStop(0.22, '#272a2f');
    grad.addColorStop(0.5, '#303339');
    grad.addColorStop(0.78, '#202227');
    grad.addColorStop(1, '#111316');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 64, 512);

    const bGrad = bCtx.createLinearGradient(x, 0, x + 64, 0);
    bGrad.addColorStop(0, '#1e1e1e');
    bGrad.addColorStop(0.24, '#c8c8c8');
    bGrad.addColorStop(0.5, '#e2e2e2');
    bGrad.addColorStop(0.76, '#b4b4b4');
    bGrad.addColorStop(1, '#1e1e1e');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(x, 0, 64, 512);

    const rGrad = rCtx.createLinearGradient(x, 0, x + 64, 0);
    rGrad.addColorStop(0, 'rgb(245,245,245)');
    rGrad.addColorStop(0.5, 'rgb(206,206,206)');
    rGrad.addColorStop(1, 'rgb(245,245,245)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(x, 0, 64, 512);
  }

  // Spray-in polyurethane pebble texture
  const rand = makePrng(4219);
  for (let i = 0; i < 16000; i++) {
    const px = Math.floor(rand() * 512);
    const py = Math.floor(rand() * 512);
    const v = 16 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(px, py, 2, 2);

    const bv = 64 + Math.floor(rand() * 155);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.42)`;
    bCtx.fillRect(px, py, 2, 2);
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 2, repeatY: 3, srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 2, repeatY: 3, srgb: false }),
    normalMap: heightToNormal(THREE, cBump, 2.8, { repeatX: 2, repeatY: 3, anisotropy: 16 }),
    roughnessMap: finalizeTexture(THREE, cRough, { repeatX: 2, repeatY: 3, srgb: false })
  };
}

/**
 * High-res 1024x512 All-Terrain Tire Albedo + Tangent-Space NormalMap + RoughnessMap.
 * Aligned 100% with LatheGeometry UVs:
 *   u (X: 0..1024) = around tire circumference (360°)
 *   v (Y: 0..512)  = across profile from inner bead -> sidewall -> tread crown -> sidewall -> outer bead!
 */
function createTireTextures(THREE, heightToNormal = buildNormalFromHeightCanvas) {
  const W = 1024;
  const H = 512;
  const cMap = makeCanvas(W, H);
  const cHeight = makeCanvas(W, H);
  const cRough = makeCanvas(W, H);
  if (!cMap || !cHeight || !cRough) {
    return { map: null, bumpMap: null, normalMap: null, roughnessMap: null };
  }

  const mCtx = cMap.getContext('2d');
  const hCtx = cHeight.getContext('2d');
  const rCtx = cRough.getContext('2d');

  // Base vulcanized dark charcoal rubber (never crushed pure black so 3D form reads clearly!)
  mCtx.fillStyle = '#202328';
  mCtx.fillRect(0, 0, W, H);

  hCtx.fillStyle = '#4a4a4a';
  hCtx.fillRect(0, 0, W, H);

  rCtx.fillStyle = 'rgb(218,218,218)';
  rCtx.fillRect(0, 0, W, H);

  // Subtle molded rubber grain noise across whole tire
  const rand = makePrng(9001);
  for (let i = 0; i < 16000; i++) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H);
    const g = 25 + Math.floor(rand() * 18);
    mCtx.fillStyle = `rgb(${g},${g + 1},${g + 3})`;
    mCtx.fillRect(x, y, 2, 2);

    const hv = 66 + Math.floor(rand() * 20);
    hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.35)`;
    hCtx.fillRect(x, y, 2, 2);
  }

  // ---- TREAD BAND (Y: 160..352 -> v: 0.312..0.688, matches Lathe tread points!) ----
  mCtx.fillStyle = '#0e1013';
  mCtx.fillRect(0, 162, W, 188);
  hCtx.fillStyle = '#0b0b0b';
  hCtx.fillRect(0, 162, W, 188);
  rCtx.fillStyle = 'rgb(248,248,248)';
  rCtx.fillRect(0, 162, W, 188);

  // 28 staggered aggressive P265/70R17 All-Terrain circumferential pitch blocks w/ beveled walls & zigzag sipes!
  const pitchCount = 28;
  const pitchW = W / pitchCount;

  for (let i = 0; i < pitchCount; i++) {
    const x0 = i * pitchW;
    const alt = i % 2;
    const shift = alt ? pitchW * 0.38 : 0;

    const drawBeveledLug = (lx, ly, lw, lh, isShoulder = false, slant = 0) => {
      const drawOne = (ox) => {
        const drawPoly = (targetCtx, inset, fill) => {
          const xL = ox + inset;
          const xR = ox + lw - inset;
          const yT = ly + inset;
          const yB = ly + lh - inset;
          if (xR <= xL || yB <= yT) return;
          targetCtx.fillStyle = fill;
          targetCtx.beginPath();
          targetCtx.moveTo(xL + slant, yT);
          targetCtx.lineTo(xR + slant, yT);
          targetCtx.lineTo(xR - slant, yB);
          targetCtx.lineTo(xL - slant, yB);
          targetCtx.closePath();
          targetCtx.fill();
        };

        // Albedo lug block w/ road-worn lighter contact crown & dark desert-dust edge bevel
        drawPoly(mCtx, 0, isShoulder ? '#26292f' : '#2c3037');
        drawPoly(mCtx, 2.2, '#383c44');
        // Zigzag traction sipe cut across lug
        mCtx.strokeStyle = '#111316';
        mCtx.lineWidth = 2.0;
        mCtx.beginPath();
        mCtx.moveTo(ox + lw * 0.45 + slant * 0.4, ly + 3);
        mCtx.lineTo(ox + lw * 0.56, ly + lh * 0.5);
        mCtx.lineTo(ox + lw * 0.44 - slant * 0.4, ly + lh - 3);
        mCtx.stroke();

        // Stepped 3-tier beveled heightmap for ultra-crisp Sobel tangent-space normals!
        drawPoly(hCtx, 0, '#7c7c7c');
        drawPoly(hCtx, 1.5, '#c2c2c2');
        drawPoly(hCtx, 3.0, '#f4f4f4');
        hCtx.strokeStyle = '#242424';
        hCtx.lineWidth = 2.2;
        hCtx.beginPath();
        hCtx.moveTo(ox + lw * 0.45 + slant * 0.4, ly + 3);
        hCtx.lineTo(ox + lw * 0.56, ly + lh * 0.5);
        hCtx.lineTo(ox + lw * 0.44 - slant * 0.4, ly + lh - 3);
        hCtx.stroke();

        // Calibrated roughness map (polished rubber block crown ~0.76 vs dusty grooves ~0.97)
        drawPoly(rCtx, 1.5, 'rgb(190,190,190)');
      };
      drawOne(lx);
      if (lx + lw + Math.abs(slant) > W) drawOne(lx - W);
      if (lx - Math.abs(slant) < 0) drawOne(lx + W);
    };

    // Aggressive outer shoulder AT blocks
    drawBeveledLug(x0 + 2.5, 165, pitchW - 6.5, 35, true, 3.0);
    drawBeveledLug(x0 + 2.5 + (alt ? 5.5 : -2.5), 312, pitchW - 6.5, 35, true, -3.0);

    // Interlocking intermediate AT traction blocks
    drawBeveledLug(x0 + 3.5 + shift * 0.45, 207, pitchW - 7.5, 36, false, -2.5);
    drawBeveledLug(x0 + 3.5 + (alt ? 0 : pitchW * 0.28), 268, pitchW - 7.5, 36, false, 2.5);

    // Center interlocking zigzag spine blocks
    drawBeveledLug(x0 + 4.0 + (alt ? 7 : 0), 247, pitchW - 8.0, 17, false, alt ? 2.0 : -2.0);

    // Sculpted sidewall shoulder armor buttress cleats transitioning cleanly onto sidewall!
    const bx = x0 + 4.5;
    const bw = pitchW * 0.60;
    const drawButtress = (by, bh) => {
      mCtx.fillStyle = '#282c32';
      mCtx.fillRect(bx, by, bw, bh);
      hCtx.fillStyle = '#8e8e8e';
      hCtx.fillRect(bx, by, bw, bh);
      hCtx.fillStyle = '#d4d4d4';
      hCtx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
      rCtx.fillStyle = 'rgb(202,202,202)';
      rCtx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
    };
    drawButtress(126, 36);
    drawButtress(350, 36);
  }

  // Deep circumferential water-evacuation grooves (sharp recessed normal channels)
  for (const gy of [201, 243, 263, 305]) {
    mCtx.fillStyle = '#0c0d10';
    mCtx.fillRect(0, gy, W, 5);
    hCtx.fillStyle = '#080808';
    hCtx.fillRect(0, gy, W, 5);
    rCtx.fillStyle = 'rgb(250,250,250)';
    rCtx.fillRect(0, gy, W, 5);
  }

  // ---- SIDEWALLS (Inner: Y 18..124, Outer: Y 388..494) ----
  const drawSidewall = (yBase, flipText) => {
    const ringYs = flipText ? [yBase + 14, yBase + 84, yBase + 96] : [yBase + 92, yBase + 22, yBase + 10];
    for (const ry of ringYs) {
      mCtx.fillStyle = '#2a2e35';
      mCtx.fillRect(0, ry, W, 4);
      hCtx.fillStyle = '#b4b4b4';
      hCtx.fillRect(0, ry, W, 4);
      rCtx.fillStyle = 'rgb(200,200,200)';
      rCtx.fillRect(0, ry, W, 4);
    }

    // Crisp diagonal sidewall micro-serration ribs
    for (let x = 0; x < W; x += 5) {
      hCtx.fillStyle = 'rgba(155,155,155,0.45)';
      hCtx.fillRect(x, yBase + 24, 2, 16);
      hCtx.fillRect(x, yBase + 64, 2, 16);
    }

    // Raised molded sidewall lettering (4 crisp quadrants)
    const labels = ['ALL-TERRAIN  4x4', 'P265/70R17  M+S', 'ALL-TERRAIN  4x4', 'P265/70R17  M+S'];
    for (let q = 0; q < 4; q++) {
      const cx = (q + 0.5) * (W / 4);
      const cy = yBase + 52;
      for (const [targetCtx, color] of [[mCtx, '#484e5a'], [hCtx, '#eaeaea']]) {
        targetCtx.save();
        targetCtx.translate(cx, cy);
        if (flipText) targetCtx.scale(1, -1);
        targetCtx.fillStyle = color;
        targetCtx.font = '800 18px "Arial Narrow", Arial, sans-serif';
        targetCtx.textAlign = 'center';
        targetCtx.textBaseline = 'middle';
        targetCtx.fillText(labels[q], 0, 0);
        targetCtx.restore();
      }
    }
  };

  drawSidewall(18, false);
  drawSidewall(388, true);

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: 16 }),
    bumpMap: finalizeTexture(THREE, cHeight, { repeatX: 1, repeatY: 1, srgb: false, anisotropy: 16 }),
    normalMap: heightToNormal(THREE, cHeight, 3.4, { repeatX: 1, repeatY: 1, anisotropy: 16 }),
    roughnessMap: finalizeTexture(THREE, cRough, { repeatX: 1, repeatY: 1, srgb: false, anisotropy: 16 })
  };
}

/**
 * 17" Ford XL Styled-Steel / Alloy Wheel Face Albedo + Tangent-Space Normal Map (512x512).
 */
function createRimFaceTextures(THREE, heightToNormal = buildNormalFromHeightCanvas) {
  const cMap = makeCanvas(512, 512);
  const cBump = makeCanvas(512, 512);
  if (!cMap || !cBump) return { map: null, bumpMap: null, normalMap: null };

  const ctx = cMap.getContext('2d');
  const bCtx = cBump.getContext('2d');

  // Radial spun steel dish shading
  const rad = ctx.createRadialGradient(256, 256, 30, 256, 256, 254);
  rad.addColorStop(0, '#727880');
  rad.addColorStop(0.32, '#a4aab3');
  rad.addColorStop(0.42, '#7d838c');
  rad.addColorStop(0.68, '#acb2bb');
  rad.addColorStop(0.86, '#848a92');
  rad.addColorStop(0.95, '#c8ced6');
  rad.addColorStop(1, '#585e66');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  const bRad = bCtx.createRadialGradient(256, 256, 24, 256, 256, 254);
  bRad.addColorStop(0, '#484848');
  bRad.addColorStop(0.32, '#cecece');
  bRad.addColorStop(0.44, '#848484');
  bRad.addColorStop(0.70, '#d8d8d8');
  bRad.addColorStop(0.90, '#6c6c6c');
  bRad.addColorStop(0.96, '#f4f4f4');
  bRad.addColorStop(1, '#3c3c3c');
  bCtx.fillStyle = bRad;
  bCtx.fillRect(0, 0, 512, 512);

  // Subtle concentric lathe machining rings
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1.5;
  for (let r = 46; r < 246; r += 7) {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crisp beveled stamp outlines around the 7 XL vent slot locations
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const cx = 256 + Math.cos(a) * 168;
    const cy = 256 + Math.sin(a) * 168;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(20, 22, 26, 0.58)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 238, 246, 0.48)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    bCtx.save();
    bCtx.translate(cx, cy);
    bCtx.rotate(a);
    bCtx.fillStyle = '#181818';
    bCtx.beginPath();
    bCtx.ellipse(0, 0, 28, 36, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.strokeStyle = '#ececec';
    bCtx.lineWidth = 5;
    bCtx.stroke();
    bCtx.restore();
  }

  // 6-lug center pocket recess ring
  ctx.strokeStyle = 'rgba(24, 28, 34, 0.52)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(256, 256, 114, 0, Math.PI * 2);
  ctx.stroke();

  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 9;
  bCtx.beginPath();
  bCtx.arc(256, 256, 114, 0, Math.PI * 2);
  bCtx.stroke();

  return {
    map: finalizeTexture(THREE, cMap, { srgb: true, anisotropy: 16 }),
    bumpMap: finalizeTexture(THREE, cBump, { srgb: false, anisotropy: 16 }),
    normalMap: heightToNormal(THREE, cBump, 2.2, { repeatX: 1, repeatY: 1, anisotropy: 16 })
  };
}

function createBrakeRotorTexture(THREE) {
  const c = makeCanvas(512, 512);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Brushed machined cast-iron disc gradient
  const grad = ctx.createRadialGradient(256, 256, 70, 256, 256, 252);
  grad.addColorStop(0, '#3a3e44');
  grad.addColorStop(0.42, '#454a52');
  grad.addColorStop(0.46, '#9ba3ad');
  grad.addColorStop(0.74, '#b8c0ca');
  grad.addColorStop(0.96, '#878f9a');
  grad.addColorStop(1, '#4c525a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Concentric brake-pad scoring rings
  for (let r = 122; r < 246; r += 3) {
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(30,34,40,0.16)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle directional cooling slots
  ctx.strokeStyle = 'rgba(26, 28, 32, 0.55)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 145, 256 + Math.sin(a) * 145);
    ctx.lineTo(256 + Math.cos(a + 0.14) * 234, 256 + Math.sin(a + 0.14) * 234);
    ctx.stroke();
  }

  return finalizeTexture(THREE, c, { srgb: true });
}

function createHeadlightMainTexture(THREE, darkHousing = false) {
  const c = makeCanvas(512, 512);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Metallic surround housing
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  if (darkHousing) {
    bg.addColorStop(0, '#2a2f38');
    bg.addColorStop(0.5, '#14171c');
    bg.addColorStop(1, '#2c323c');
  } else {
    bg.addColorStop(0, '#edf3fa');
    bg.addColorStop(0.48, '#9da7b6');
    bg.addColorStop(0.54, '#6d7786');
    bg.addColorStop(1, '#d8e1ec');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Upper parabolic crystal high/low reflector bowl
  const upperGrad = ctx.createRadialGradient(256, 178, 22, 256, 178, 196);
  upperGrad.addColorStop(0, '#ffffff');
  upperGrad.addColorStop(0.24, '#f5f9ff');
  upperGrad.addColorStop(0.56, '#aeb9c8');
  upperGrad.addColorStop(0.84, '#626c7a');
  upperGrad.addColorStop(1, darkHousing ? '#1e222a' : '#4a5360');
  ctx.fillStyle = upperGrad;
  ctx.fillRect(28, 28, 456, 286);

  // Faceted crystal reflector spokes radiating from bulb center
  ctx.save();
  ctx.beginPath();
  ctx.rect(28, 28, 456, 286);
  ctx.clip();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.34)' : 'rgba(40,48,60,0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(256, 178);
    ctx.lineTo(256 + Math.cos(a) * 260, 178 + Math.sin(a) * 260);
    ctx.stroke();
  }
  ctx.restore();

  // Central halogen bulb shield ring
  ctx.fillStyle = '#dce5f0';
  ctx.beginPath();
  ctx.arc(256, 178, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4e5866';
  ctx.lineWidth = 7;
  ctx.stroke();

  // Horizontal shelf divider
  ctx.fillStyle = darkHousing ? '#101216' : '#535c6a';
  ctx.fillRect(26, 314, 460, 20);

  // Lower stacked park/turn reflector chamber
  const lowerGrad = ctx.createRadialGradient(256, 408, 18, 256, 408, 170);
  lowerGrad.addColorStop(0, '#ffffff');
  lowerGrad.addColorStop(0.35, '#cfd8e4');
  lowerGrad.addColorStop(0.75, '#7a8492');
  lowerGrad.addColorStop(1, darkHousing ? '#1f232b' : '#4e5764');
  ctx.fillStyle = lowerGrad;
  ctx.fillRect(28, 336, 456, 148);

  // Fine horizontal optical flutes in lower chamber
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  for (let y = 348; y < 476; y += 12) {
    ctx.beginPath();
    ctx.moveTo(32, y);
    ctx.lineTo(480, y);
    ctx.stroke();
  }

  // Crisp perimeter black weather-seal gasket
  ctx.strokeStyle = '#15171b';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 494, 494);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createAmberMarkerTexture(THREE) {
  const c = makeCanvas(256, 512);
  if (!c) return null;
  const ctx = c.getContext('2d');

  const base = ctx.createLinearGradient(0, 0, 256, 0);
  base.addColorStop(0, '#b84905');
  base.addColorStop(0.35, '#ff8e16');
  base.addColorStop(0.7, '#ff7708');
  base.addColorStop(1, '#9f3d04');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 512);

  // Bright amber bulb hotspot
  const glow = ctx.createRadialGradient(128, 256, 12, 128, 256, 148);
  glow.addColorStop(0, 'rgba(255, 224, 140, 0.72)');
  glow.addColorStop(0.55, 'rgba(255, 136, 18, 0.25)');
  glow.addColorStop(1, 'rgba(140, 42, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 512);

  // Horizontal Fresnel prism ribs + micro vertical facets
  for (let y = 14; y < 498; y += 14) {
    ctx.fillStyle = 'rgba(255, 240, 200, 0.22)';
    ctx.fillRect(10, y, 236, 3);
    ctx.fillStyle = 'rgba(90, 24, 0, 0.28)';
    ctx.fillRect(10, y + 5, 236, 2);
  }
  for (let x = 24; x < 236; x += 24) {
    ctx.fillStyle = 'rgba(255, 210, 130, 0.14)';
    ctx.fillRect(x, 12, 2, 488);
  }

  ctx.strokeStyle = '#19191d';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 498);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createTaillightRedTexture(THREE) {
  const c = makeCanvas(512, 512);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Deep sculpted 12th-gen ruby red acrylic chamber
  const base = ctx.createLinearGradient(0, 0, 512, 0);
  base.addColorStop(0, '#5a070b');
  base.addColorStop(0.45, '#be1019');
  base.addColorStop(0.82, '#9a0c12');
  base.addColorStop(1, '#4c0609');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Parabolic internal crimson reflector hotspot
  const bulb = ctx.createRadialGradient(256, 256, 24, 256, 256, 224);
  bulb.addColorStop(0, '#ff5240');
  bulb.addColorStop(0.38, '#d4161f');
  bulb.addColorStop(0.78, '#8a0a10');
  bulb.addColorStop(1, '#500508');
  ctx.fillStyle = bulb;
  ctx.fillRect(20, 20, 472, 472);

  // Crisp horizontal Fresnel optical flutes + diamond grid shimmer
  for (let y = 26; y < 486; y += 18) {
    ctx.fillStyle = 'rgba(255, 220, 215, 0.22)';
    ctx.fillRect(22, y, 468, 3);
    ctx.fillStyle = 'rgba(42, 2, 5, 0.28)';
    ctx.fillRect(22, y + 6, 468, 3);
  }
  for (let x = 44; x < 476; x += 36) {
    ctx.fillStyle = 'rgba(255, 190, 180, 0.10)';
    ctx.fillRect(x, 22, 3, 468);
  }

  ctx.strokeStyle = '#17171b';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 494, 494);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createReverseLampTexture(THREE) {
  const c = makeCanvas(512, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Clear crystal reverse-lamp parabolic silver reflector
  const base = ctx.createRadialGradient(256, 128, 16, 256, 128, 220);
  base.addColorStop(0, '#ffffff');
  base.addColorStop(0.35, '#eef3f9');
  base.addColorStop(0.75, '#b8c3d0');
  base.addColorStop(1, '#8591a0');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 256);

  // Diamond-cut reverse lens micro-prisms
  ctx.strokeStyle = 'rgba(92, 104, 120, 0.28)';
  ctx.lineWidth = 3;
  for (let x = 20; x < 492; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 244);
    ctx.stroke();
  }
  for (let y = 20; y < 240; y += 22) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(498, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#1c1e22';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 242);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createGaugeClusterTexture(THREE) {
  const c = makeCanvas(512, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0d1014';
  ctx.fillRect(0, 0, 512, 256);

  const drawDial = (cx, cy, r, needleAngle, ticks = 12) => {
    // Chrome bezel ring
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fillStyle = '#9aa5b4';
    ctx.fill();

    // Deep dark dial face
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#111820';
    ctx.fill();

    // Ice-blue Ford backlit perimeter arc
    ctx.strokeStyle = '#38d8c8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 8, Math.PI * 0.78, Math.PI * 2.22);
    ctx.stroke();

    // Tick marks
    for (let i = 0; i <= ticks; i++) {
      const a = Math.PI * 0.78 + (i / ticks) * Math.PI * 1.44;
      const inner = i % 2 === 0 ? r - 20 : r - 14;
      ctx.strokeStyle = i >= ticks - 2 ? '#ff4a38' : '#b8f7ef';
      ctx.lineWidth = i % 2 === 0 ? 3.5 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
      ctx.stroke();
    }

    // Glowing orange-red pointer needle
    ctx.strokeStyle = '#ff5432';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleAngle) * (r - 16), cy + Math.sin(needleAngle) * (r - 16));
    ctx.stroke();

    ctx.fillStyle = '#cfd8e3';
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  };

  // Large Tachometer (left) + Speedometer (right)
  drawDial(142, 134, 82, Math.PI * 1.18, 14);
  drawDial(370, 134, 82, Math.PI * 1.48, 16);

  // Top auxiliary mini-dials (Fuel & Coolant Temp)
  drawDial(256, 68, 34, Math.PI * 1.85, 6);

  // Center digital odometer / gear info LCD
  ctx.fillStyle = '#092420';
  ctx.fillRect(216, 152, 80, 44);
  ctx.strokeStyle = '#2dc4b2';
  ctx.lineWidth = 2;
  ctx.strokeRect(216, 152, 80, 44);
  ctx.fillStyle = '#6cf7e6';
  ctx.font = '700 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('P R N D', 256, 174);
  ctx.fillStyle = '#f6c860';
  ctx.font = '700 13px monospace';
  ctx.fillText('4x4  E→F', 256, 190);

  return finalizeTexture(THREE, c, { srgb: true });
}

/**
 * Soft grounded radial ambient-occlusion & tire contact shadow decal (512x512).
 * Zero hard border — feathers cleanly to alpha 0.0 inside edges.
 */
function createContactShadowTexture(THREE) {
  const c = makeCanvas(512, 512);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  // Broad soft chassis ambient occlusion shadow
  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(0.84, 1.0);
  const broad = ctx.createRadialGradient(0, 0, 48, 0, 0, 232);
  broad.addColorStop(0.0, 'rgba(5, 6, 8, 0.72)');
  broad.addColorStop(0.48, 'rgba(6, 7, 10, 0.56)');
  broad.addColorStop(0.78, 'rgba(8, 9, 12, 0.22)');
  broad.addColorStop(1.0, 'rgba(8, 9, 12, 0.0)');
  ctx.fillStyle = broad;
  ctx.beginPath();
  ctx.arc(0, 0, 232, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Concentrated under-body core umbra matching F-150 rectangular cab/bed footprint
  ctx.save();
  ctx.filter = 'blur(18px)';
  ctx.fillStyle = 'rgba(4, 5, 8, 0.52)';
  ctx.fillRect(142, 74, 228, 364);
  ctx.restore();

  // Four crisp concentrated tire contact patch ovals (aligned w/ front & rear axle tracks)
  const patches = [
    [130, 124], [382, 124],
    [130, 382], [382, 382]
  ];
  for (const [px, py] of patches) {
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(0.68, 1.0);
    const pg = ctx.createRadialGradient(0, 0, 8, 0, 0, 54);
    pg.addColorStop(0.0, 'rgba(2, 3, 5, 0.82)');
    pg.addColorStop(0.55, 'rgba(4, 5, 8, 0.42)');
    pg.addColorStop(1.0, 'rgba(4, 5, 8, 0.0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(0, 0, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return finalizeTexture(THREE, c, { srgb: true });
}

// ============================================================================
// Geometry Helpers (Sculpted Automotive Surfaces, Watertight, Outward Normals)
// ============================================================================

/**
 * Shared 2009 12th-Gen Ford F-150 automotive body-side vertical contour X(y).
 * Applies continuous lower rocker tuck, lower sculpt groove, muscular mid-flank crown,
 * crisp upper shoulder character crease (~y=1.168), and beltline tumblehome roll-in
 * across front fenders, cab doors, forward bed walls, and rear bedsides!
 */
function bodySideX(y) {
  const t = clamp((y - 0.50) / 0.81, 0, 1);
  const rockerTuck = t < 0.22 ? -0.026 * Math.pow(1 - t / 0.22, 1.85) : 0;
  const lowerCrease = -Math.exp(-Math.pow((t - 0.25) / 0.045, 2)) * 0.0055;
  const belly = Math.sin(t * Math.PI) * 0.014;
  const shoulderRidge = Math.exp(-Math.pow((t - 0.825) / 0.055, 2)) * 0.0115;
  const topRoll = t > 0.86 ? -0.012 * Math.pow((t - 0.86) / 0.14, 1.5) : 0;
  return BODY_HALF_W - 0.006 + rockerTuck + lowerCrease + belly + shoulderRidge + topRoll;
}

function createRoundedRectShape(THREE, w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, hw * 0.9, hh * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + rr, -hh);
  s.lineTo(hw - rr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  s.lineTo(hw, hh - rr);
  s.quadraticCurveTo(hw, hh, hw - rr, hh);
  s.lineTo(-hw + rr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  s.lineTo(-hw, -hh + rr);
  s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  return s;
}

function createTrapezoidShape(THREE, topW, botW, h, r) {
  const tw = topW * 0.5;
  const bw = botW * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, bw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-bw + rr, -hh);
  s.lineTo(bw - rr, -hh);
  s.quadraticCurveTo(bw, -hh, bw + (tw - bw) * (rr / h), -hh + rr);
  s.lineTo(tw - (tw - bw) * (rr / h), hh - rr);
  s.quadraticCurveTo(tw, hh, tw - rr, hh);
  s.lineTo(-tw + rr, hh);
  s.quadraticCurveTo(-tw, hh, -tw + (tw - bw) * (rr / h), hh - rr);
  s.lineTo(-bw - (tw - bw) * (rr / h), -hh + rr);
  s.quadraticCurveTo(-bw, -hh, -bw + rr, -hh);
  return s;
}

function createTrapezoidHolePath(THREE, topW, botW, h, r) {
  const tw = topW * 0.5;
  const bw = botW * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, bw * 0.45, hh * 0.45);
  // Clockwise winding for hole inside CCW outer shape
  const p = new THREE.Path();
  p.moveTo(-bw + rr, -hh);
  p.quadraticCurveTo(-bw, -hh, -bw - (tw - bw) * (rr / h), -hh + rr);
  p.lineTo(-tw + (tw - bw) * (rr / h), hh - rr);
  p.quadraticCurveTo(-tw, hh, -tw + rr, hh);
  p.lineTo(tw - rr, hh);
  p.quadraticCurveTo(tw, hh, tw - (tw - bw) * (rr / h), hh - rr);
  p.lineTo(bw + (tw - bw) * (rr / h), -hh + rr);
  p.quadraticCurveTo(bw, -hh, bw - rr, -hh);
  p.lineTo(-bw + rr, -hh);
  return p;
}

/**
 * Builds a watertight sculpted 3D contoured automotive body-side panel with smooth outward
 * sheet-metal normals, optional circular wheel-arch cutout & radial fender blister, and crisp
 * non-shared top/bottom/front/rear return lips so clearcoat reflections sweep cleanly.
 */
function createContouredBodyPanelGeometry(THREE, {
  zSamples,
  yBotFn,
  yTopFn,
  outerXFn,
  innerX,
  side,
  ny = 16
}) {
  const nz = zSamples.length - 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  const zMin = zSamples[0];
  const zMax = zSamples[nz];
  const zSpan = Math.max(0.001, zMax - zMin);

  // Helper to push a vertex and return its index
  const pushV = (x, y, z, u, v) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    uvs.push(u, v);
    return idx;
  };

  // Precompute grid coordinates
  const gridOuter = [];
  const gridInner = [];
  for (let iz = 0; iz <= nz; iz++) {
    const z = zSamples[iz];
    const yb = yBotFn(z);
    const yt = Math.max(yb + 0.004, yTopFn(z));
    const colO = [];
    const colI = [];
    for (let iy = 0; iy <= ny; iy++) {
      const fy = iy / ny;
      const y = yb + (yt - yb) * fy;
      const ox = outerXFn(z, y, fy, iz, nz);
      colO.push([side * ox, y, z, (z - zMin) / zSpan, fy]);
      colI.push([side * innerX, y, z, (z - zMin) / zSpan, fy]);
    }
    gridOuter.push(colO);
    gridInner.push(colI);
  }

  // 1. Smoothly shaded outer contoured skin (shared vertices across outer sheet metal ONLY!)
  const outerBase = positions.length / 3;
  for (let iz = 0; iz <= nz; iz++) {
    for (let iy = 0; iy <= ny; iy++) {
      const v = gridOuter[iz][iy];
      pushV(v[0], v[1], v[2], v[3], v[4]);
    }
  }
  const stride = ny + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      const p00 = outerBase + iz * stride + iy;
      const p10 = outerBase + (iz + 1) * stride + iy;
      const p01 = outerBase + iz * stride + (iy + 1);
      const p11 = outerBase + (iz + 1) * stride + (iy + 1);
      if (side > 0) {
        indices.push(p00, p01, p11, p00, p11, p10);
      } else {
        indices.push(p00, p11, p01, p00, p10, p11);
      }
    }
  }

  // 2. Inner backing panel (opposite winding -> inward facing)
  const innerBase = positions.length / 3;
  for (let iz = 0; iz <= nz; iz++) {
    for (let iy = 0; iy <= ny; iy++) {
      const v = gridInner[iz][iy];
      pushV(v[0], v[1], v[2], v[3], v[4]);
    }
  }
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      const p00 = innerBase + iz * stride + iy;
      const p10 = innerBase + (iz + 1) * stride + iy;
      const p01 = innerBase + iz * stride + (iy + 1);
      const p11 = innerBase + (iz + 1) * stride + (iy + 1);
      if (side > 0) {
        indices.push(p00, p11, p01, p00, p10, p11);
      } else {
        indices.push(p00, p01, p11, p00, p11, p10);
      }
    }
  }

  // Helper to emit a sharp-edged quad strip between two point sequences A[] and B[]
  const addQuadStrip = (ptsA, ptsB, flip) => {
    const base = positions.length / 3;
    const count = ptsA.length;
    for (let i = 0; i < count; i++) {
      const u = i / Math.max(1, count - 1);
      pushV(ptsA[i][0], ptsA[i][1], ptsA[i][2], u, 0);
      pushV(ptsB[i][0], ptsB[i][1], ptsB[i][2], u, 1);
    }
    for (let i = 0; i < count - 1; i++) {
      const a0 = base + i * 2;
      const b0 = a0 + 1;
      const a1 = base + (i + 1) * 2;
      const b1 = a1 + 1;
      if (!flip) {
        indices.push(a0, a1, b1, a0, b1, b0);
      } else {
        indices.push(a0, b1, a1, a0, b0, b1);
      }
    }
  };

  // 3. Top lip (inner -> outer along +Z; normal +Y)
  const topInner = [];
  const topOuter = [];
  const botInner = [];
  const botOuter = [];
  for (let iz = 0; iz <= nz; iz++) {
    topInner.push(gridInner[iz][ny]);
    topOuter.push(gridOuter[iz][ny]);
    botInner.push(gridInner[iz][0]);
    botOuter.push(gridOuter[iz][0]);
  }
  addQuadStrip(topInner, topOuter, side < 0);

  // 4. Bottom lip + circular wheel-arch return lip (normal -Y / radially inward into wheel well)
  addQuadStrip(botInner, botOuter, side > 0);

  // 5. Front cap (iz = nz; normal +Z) & Rear cap (iz = 0; normal -Z)
  const frontInner = [];
  const frontOuter = [];
  const rearInner = [];
  const rearOuter = [];
  for (let iy = 0; iy <= ny; iy++) {
    frontInner.push(gridInner[nz][iy]);
    frontOuter.push(gridOuter[nz][iy]);
    rearInner.push(gridInner[0][iy]);
    rearOuter.push(gridOuter[0][iy]);
  }
  // For side > 0: A=inner, B=outer along +Y -> (A1-A0) x (B0-A0) = (+Y) x (+X) = -Z, so flip=true gives +Z!
  addQuadStrip(frontInner, frontOuter, side > 0);
  addQuadStrip(rearInner, rearOuter, side < 0);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Generates sorted Z-samples spanning [zMin, zMax] with dense cosine clustering around a wheel arch.
 */
function buildArchZSamples(zMin, zMax, archZ, archR, archSteps = 22) {
  const raw = [];
  const archBack = archZ - archR;
  const archFront = archZ + archR;

  // Rear straight segment
  const rearSegs = Math.max(3, Math.round((archBack - zMin) / 0.14));
  for (let i = 0; i < rearSegs; i++) {
    raw.push(zMin + ((archBack - zMin) * i) / rearSegs);
  }
  // Cosine-clustered circular arch span from theta = PI -> 0
  for (let i = 0; i <= archSteps; i++) {
    const theta = Math.PI * (1 - i / archSteps);
    raw.push(archZ + Math.cos(theta) * archR);
  }
  // Front straight segment
  const frontSegs = Math.max(3, Math.round((zMax - archFront) / 0.14));
  for (let i = 1; i <= frontSegs; i++) {
    raw.push(archFront + ((zMax - archFront) * i) / frontSegs);
  }

  // Deduplicate closely spaced samples cleanly
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const z = clamp(raw[i], zMin, zMax);
    if (out.length === 0 || Math.abs(z - out[out.length - 1]) > 0.0025) {
      out.push(z);
    }
  }
  if (Math.abs(out[out.length - 1] - zMax) > 0.0005) out.push(zMax);
  return out;
}

/**
 * Crisp dark stamped body-panel shutline seam strip conforming flush to outerXFn(z, y).
 */
function createPanelSeamStrip(THREE, zFn, yStart, yEnd, steps, seamWidth, material, side, outerXFn, outOff = 0.0026) {
  const positions = [];
  const indices = [];
  const halfW = seamWidth * 0.5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = yStart + (yEnd - yStart) * t;
    const z = typeof zFn === 'function' ? zFn(t, y) : zFn;
    const x = side * (outerXFn(z, y) + outOff);
    positions.push(x, y, z - halfW);
    positions.push(x, y, z + halfW);
  }
  for (let i = 0; i < steps; i++) {
    const a0 = i * 2;
    const b0 = a0 + 1;
    const a1 = (i + 1) * 2;
    const b1 = a1 + 1;
    if (side > 0) {
      indices.push(a0, a1, b1, a0, b1, b0);
    } else {
      indices.push(a0, b1, a1, a0, b0, b1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  return mesh;
}

/**
 * Horizontal body-side seam / molding ribbon conforming flush to bodySideX(y).
 */
function createHorizontalContouredStrip(THREE, zStart, zEnd, yCenter, height, depthOut, material, side, steps = 6) {
  const yBot = yCenter - height * 0.5;
  const yTop = yCenter + height * 0.5;
  const xBot = bodySideX(yBot);
  const xMid = bodySideX(yCenter);
  const xTop = bodySideX(yTop);
  const s = new THREE.Shape();
  // Cross-section in (x, y) extruded along Z
  if (side > 0) {
    s.moveTo(xBot - 0.004, yBot);
    s.lineTo(xBot + depthOut * 0.72, yBot + height * 0.14);
    s.lineTo(xMid + depthOut, yCenter);
    s.lineTo(xTop + depthOut * 0.72, yTop - height * 0.14);
    s.lineTo(xTop - 0.004, yTop);
    s.closePath();
  } else {
    s.moveTo(-(xBot - 0.004), yBot);
    s.lineTo(-(xTop - 0.004), yTop);
    s.lineTo(-(xTop + depthOut * 0.72), yTop - height * 0.14);
    s.lineTo(-(xMid + depthOut), yCenter);
    s.lineTo(-(xBot + depthOut * 0.72), yBot + height * 0.14);
    s.closePath();
  }
  const len = Math.max(0.01, zEnd - zStart);
  const geom = new THREE.ExtrudeGeometry(s, {
    depth: len,
    steps: Math.max(1, steps),
    bevelEnabled: true,
    bevelThickness: Math.min(0.004, len * 0.1),
    bevelSize: 0.0025,
    bevelSegments: 2
  });
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.z = zStart;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Double-curved sculpted 2009 Ford F-150 power-dome hood shell (local to hoodPivot!).
 * Smooth transverse crown, twin longitudinal character creases, tapered center power-dome,
 * rolled waterfall nose brow meeting the grille, and watertight chamfered perimeter + underside.
 */
function createSculptedHoodGeometry(THREE, hingeY, hingeZ) {
  const nx = 30;
  const nz = 24;
  const halfW = 0.802;
  const zRear = 1.334;
  const zFront = 2.785;

  function evalHoodTop(x, z) {
    const uz = clamp((z - zRear) / (zFront - zRear), 0, 1);
    const ux = clamp(Math.abs(x) / halfW, 0, 1);

    // Match front-fender top profile smoothly so hood lip sits 100% flush across the clean 8mm shutline!
    const fenderY = z <= 2.66
      ? 1.310 - clamp((z - 1.328) / (2.66 - 1.328), 0, 1) * 0.052
      : 1.258 - Math.pow(clamp((z - 2.66) / (2.788 - 2.66), 0, 1), 2) * 0.036;

    // Gentle transverse automotive crown rising inward from flush fender edge + crisp 4mm beveled lip
    let y = fenderY + (1 - ux * ux) * 0.014;
    if (ux > 0.92) {
      const edgeT = (ux - 0.92) / 0.08;
      y -= edgeT * edgeT * 0.004;
    }

    // Smooth rolled waterfall front brow over the grille aperture (fades smoothly to 0 at fender seam)
    if (uz > 0.86) {
      const noseT = (uz - 0.86) / 0.14;
      const centerMask = Math.max(0, 1 - ux * ux);
      y -= noseT * noseT * 0.018 * centerMask;
    }

    // Iconic 12th-Gen F-150 trapezoidal raised center power-dome & twin crisp creases
    const domeHalfW = 0.46 - uz * 0.075;
    const domeFadeZ = Math.sin(clamp((uz - 0.03) / 0.90, 0, 1) * Math.PI);
    const domeLenEnv = Math.pow(clamp(domeFadeZ, 0, 1), 0.45);
    const distDome = Math.abs(x) / domeHalfW;
    if (distDome < 1.15 && domeLenEnv > 0.001) {
      // Smooth S-step rise into raised plateau
      const s = clamp((1.12 - distDome) / 0.34, 0, 1);
      const smoothStep = s * s * (3 - 2 * s);
      const domeHeight = (0.042 - uz * 0.009) * domeLenEnv;
      // Subtle center crown on power dome + crisp shoulder ridge highlight
      const shoulderCrease = Math.exp(-Math.pow((distDome - 0.86) / 0.09, 2)) * 0.005 * domeLenEnv;
      const centerArch = Math.max(0, 1 - distDome * distDome) * 0.008 * domeLenEnv;
      y += smoothStep * domeHeight + shoulderCrease + centerArch;
    }

    return y;
  }

  function evalHoodBot(x, z) {
    const uz = clamp((z - zRear) / (zFront - zRear), 0, 1);
    const ux = clamp(Math.abs(x) / halfW, 0, 1);
    // Preserves generous clearance above 5.4L Triton V8 engine bay!
    let y = 1.274 - uz * 0.056 - ux * ux * 0.014;
    if (uz > 0.90) {
      const noseT = (uz - 0.90) / 0.10;
      y -= noseT * noseT * 0.022;
    }
    return Math.min(y, evalHoodTop(x, z) - 0.010);
  }

  const positions = [];
  const uvs = [];
  const indices = [];
  const pushV = (x, y, z, u, v) => {
    const idx = positions.length / 3;
    positions.push(x, y - hingeY, z - hingeZ);
    uvs.push(u, v);
    return idx;
  };

  // Top curved skin (shared vertices for silky-smooth clearcoat highlights)
  const topBase = positions.length / 3;
  const topGrid = [];
  const botGrid = [];
  for (let iz = 0; iz <= nz; iz++) {
    const vz = iz / nz;
    const z = zRear + (zFront - zRear) * vz;
    const rowT = [];
    const rowB = [];
    for (let ix = 0; ix <= nx; ix++) {
      const vx = ix / nx;
      const x = -halfW + halfW * 2 * vx;
      const yt = evalHoodTop(x, z);
      const yb = evalHoodBot(x, z);
      rowT.push([x, yt, z, vx, vz]);
      rowB.push([x, yb, z, vx, vz]);
      pushV(x, yt, z, vx, vz);
    }
    topGrid.push(rowT);
    botGrid.push(rowB);
  }

  const stride = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const p00 = topBase + iz * stride + ix;
      const p10 = topBase + iz * stride + (ix + 1);
      const p01 = topBase + (iz + 1) * stride + ix;
      const p11 = topBase + (iz + 1) * stride + (ix + 1);
      indices.push(p00, p01, p11, p00, p11, p10);
    }
  }

  // Bottom skin (reversed winding -> normal -Y)
  const botBase = positions.length / 3;
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const v = botGrid[iz][ix];
      pushV(v[0], v[1], v[2], v[3], v[4]);
    }
  }
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const p00 = botBase + iz * stride + ix;
      const p10 = botBase + iz * stride + (ix + 1);
      const p01 = botBase + (iz + 1) * stride + ix;
      const p11 = botBase + (iz + 1) * stride + (ix + 1);
      indices.push(p00, p11, p01, p00, p10, p11);
    }
  }

  // Perimeter watertight skirt edges (separate vertices for crisp hood edge highlight)
  const addSkirt = (topEdge, botEdge, flip) => {
    const base = positions.length / 3;
    const n = topEdge.length;
    for (let i = 0; i < n; i++) {
      const u = i / Math.max(1, n - 1);
      pushV(topEdge[i][0], topEdge[i][1], topEdge[i][2], u, 1);
      pushV(botEdge[i][0], botEdge[i][1], botEdge[i][2], u, 0);
    }
    for (let i = 0; i < n - 1; i++) {
      const t0 = base + i * 2;
      const b0 = t0 + 1;
      const t1 = base + (i + 1) * 2;
      const b1 = t1 + 1;
      if (!flip) indices.push(t0, b0, b1, t0, b1, t1);
      else indices.push(t0, b1, b0, t0, t1, b1);
    }
  };

  // Front nose lip (+Z): x increases -halfW -> +halfW; (b0-t0) x (t1-t0) = (-Y) x (+X) = +Z -> flip=false!
  addSkirt(topGrid[nz], botGrid[nz], false);
  // Rear cowl lip (-Z): flip=true!
  addSkirt(topGrid[0], botGrid[0], true);
  // Right edge (+X, ix = nx): z increases rear -> front; (b0-t0) x (t1-t0) = (-Y) x (+Z) = -X -> flip=true gives +X!
  addSkirt(topGrid.map((r) => r[nx]), botGrid.map((r) => r[nx]), true);
  // Left edge (-X, ix = 0): flip=false gives -X!
  addSkirt(topGrid.map((r) => r[0]), botGrid.map((r) => r[0]), false);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Smooth double-curved crowned SuperCab roof shell with integrated stamped stiffening ribs.
 */
function createSculptedRoofGeometry(THREE, roofFrontZ, roofRearZ, roofY, roofHalfW) {
  const nx = 22;
  const nz = 14;
  const zMin = roofRearZ - 0.025;
  const zMax = roofFrontZ + 0.025;
  const halfW = roofHalfW + 0.016;

  const evalRoofTop = (x, z) => {
    const ux = clamp(Math.abs(x) / halfW, 0, 1);
    const uz = clamp((z - zMin) / (zMax - zMin), 0, 1);
    // Smooth lateral & longitudinal crown
    const latArch = Math.cos(ux * Math.PI * 0.5) * 0.044;
    const lonArch = Math.sin(uz * Math.PI) * 0.016;
    // Twin subtle stamped longitudinal roof stiffening ribs
    const rib = Math.exp(-Math.pow((Math.abs(x) - 0.36) / 0.036, 2)) * Math.sin(uz * Math.PI) * 0.008;
    // Slight cant-rail edge drop
    const cantDrop = ux > 0.85 ? -Math.pow((ux - 0.85) / 0.15, 1.8) * 0.020 : 0;
    return roofY - 0.008 + latArch + lonArch + rib + cantDrop;
  };

  const positions = [];
  const uvs = [];
  const indices = [];
  const pushV = (x, y, z, u, v) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    uvs.push(u, v);
    return idx;
  };

  const topGrid = [];
  const botGrid = [];
  const topBase = positions.length / 3;
  for (let iz = 0; iz <= nz; iz++) {
    const vz = iz / nz;
    const z = zMin + (zMax - zMin) * vz;
    const rT = [];
    const rB = [];
    for (let ix = 0; ix <= nx; ix++) {
      const vx = ix / nx;
      const x = -halfW + halfW * 2 * vx;
      const yt = evalRoofTop(x, z);
      const yb = yt - 0.026;
      rT.push([x, yt, z, vx, vz]);
      rB.push([x, yb, z, vx, vz]);
      pushV(x, yt, z, vx, vz);
    }
    topGrid.push(rT);
    botGrid.push(rB);
  }
  const stride = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const p00 = topBase + iz * stride + ix;
      const p10 = topBase + iz * stride + (ix + 1);
      const p01 = topBase + (iz + 1) * stride + ix;
      const p11 = topBase + (iz + 1) * stride + (ix + 1);
      indices.push(p00, p01, p11, p00, p11, p10);
    }
  }

  const botBase = positions.length / 3;
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const v = botGrid[iz][ix];
      pushV(v[0], v[1], v[2], v[3], v[4]);
    }
  }
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const p00 = botBase + iz * stride + ix;
      const p10 = botBase + iz * stride + (ix + 1);
      const p01 = botBase + (iz + 1) * stride + ix;
      const p11 = botBase + (iz + 1) * stride + (ix + 1);
      indices.push(p00, p11, p01, p00, p10, p11);
    }
  }

  const addSkirt = (topEdge, botEdge, flip) => {
    const base = positions.length / 3;
    const n = topEdge.length;
    for (let i = 0; i < n; i++) {
      const u = i / Math.max(1, n - 1);
      pushV(topEdge[i][0], topEdge[i][1], topEdge[i][2], u, 1);
      pushV(botEdge[i][0], botEdge[i][1], botEdge[i][2], u, 0);
    }
    for (let i = 0; i < n - 1; i++) {
      const t0 = base + i * 2;
      const b0 = t0 + 1;
      const t1 = base + (i + 1) * 2;
      const b1 = t1 + 1;
      if (!flip) indices.push(t0, b0, b1, t0, b1, t1);
      else indices.push(t0, b1, b0, t0, t1, b1);
    }
  };
  addSkirt(topGrid[nz], botGrid[nz], false);
  addSkirt(topGrid[0], botGrid[0], true);
  addSkirt(topGrid.map((r) => r[nx]), botGrid.map((r) => r[nx]), true);
  addSkirt(topGrid.map((r) => r[0]), botGrid.map((r) => r[0]), false);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Laterally curved exterior automotive windshield geometry (graceful arched sky reflections!).
 */
function createCurvedWindshieldGeometry(THREE, roofFrontZ, roofY, roofHalfW, segX = 12, segY = 4) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const hw = 0.90 + (roofHalfW - 0.03 - 0.90) * v;
    const yBase = 1.28 + (roofY - 0.025 - 1.28) * v;
    const zBase = 1.295 + (roofFrontZ + 0.01 - 1.295) * v;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const nx = u * 2 - 1; // -1..+1
      const x = nx * hw;
      const curveFactor = 1 - nx * nx;
      const z = zBase + curveFactor * 0.036;
      const y = yBase + curveFactor * 0.018 * v;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const p00 = iy * stride + ix;
      const p10 = iy * stride + (ix + 1);
      const p01 = (iy + 1) * stride + ix;
      const p11 = (iy + 1) * stride + (ix + 1);
      // Outward normal points +Z / +Y: (+X) x (+Y - Z) = (+Z, +Y) -> (p00, p10, p11) & (p00, p11, p01)
      indices.push(p00, p10, p11, p00, p11, p01);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Curved glossy polycarbonate headlight outer lens cover wrapping seamlessly onto fender corner.
 */
function createCurvedHeadlightLensGeometry(THREE, side, width = 0.392, height = 0.368, segX = 12, segY = 6) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const ny = v * 2 - 1; // -1..+1
    const y = ny * height * 0.5;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX; // 0 = inboard (near grille), 1 = outboard (fender corner)
      const localX = (u - 0.5) * width * side;
      // Gentle convex crown + smooth aerodynamic wrap-back at outer fender corner
      const outerWrap = Math.pow(u, 2.3) * 0.068;
      const vCrown = (1 - ny * ny) * 0.014;
      const uCrown = Math.sin(u * Math.PI) * 0.012;
      const z = uCrown + vCrown - outerWrap;
      positions.push(localX, y, z);
      uvs.push(u, v);
    }
  }
  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const p00 = iy * stride + ix;
      const p10 = iy * stride + (ix + 1);
      const p01 = (iy + 1) * stride + ix;
      const p11 = (iy + 1) * stride + (ix + 1);
      if (side > 0) {
        indices.push(p00, p10, p11, p00, p11, p01);
      } else {
        indices.push(p00, p11, p10, p00, p01, p11);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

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
    curveSegments: 20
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
 * Sculpted OEM 12th-Gen beveled wheel-arch lip flare sweeping cleanly around the arch
 * and conforming directly to outerXFn(z, y) so zero floating gaps appear at any angle!
 */
function createSculptedWheelArchFlare(THREE, centerZ, centerY, radius, material, side, outerXFn = null) {
  const segs = 32;
  const startA = -0.025 * Math.PI;
  const endA = 1.025 * Math.PI;

  // Profile in (outwardXFromBody, radialOutwardFromArchR): inner return -> outer bevel -> crowned lip -> body seal
  const profile = [
    [-0.032, -0.008],
    [0.030, -0.006],
    [0.042, 0.012],
    [0.039, 0.036],
    [0.024, 0.056],
    [-0.008, 0.064]
  ];
  const np = profile.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let it = 0; it <= segs; it++) {
    const ft = it / segs;
    const theta = startA + (endA - startA) * ft;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const zBase = centerZ + cosT * radius;
    const yBase = centerY + sinT * radius;
    const bodyX = outerXFn ? outerXFn(zBase, yBase) : bodySideX(yBase);

    // Taper flare protrusion cleanly near the bottom rocker ends
    const endTaper = Math.min(1, Math.min(ft * 6.5, (1 - ft) * 6.5));
    const scaleX = 0.65 + 0.35 * endTaper;

    for (let k = 0; k < np; k++) {
      const dx = profile[k][0] * scaleX;
      const dr = profile[k][1];
      const r = radius + dr;
      const z = centerZ + cosT * r;
      const y = centerY + sinT * r;
      const x = side * (bodyX + dx);
      positions.push(x, y, z);
      uvs.push(ft, k / (np - 1));
    }
  }

  for (let it = 0; it < segs; it++) {
    for (let k = 0; k < np - 1; k++) {
      const v00 = it * np + k;
      const v10 = (it + 1) * np + k;
      const v01 = it * np + (k + 1);
      const v11 = (it + 1) * np + (k + 1);
      if (side > 0) {
        indices.push(v00, v10, v11, v00, v11, v01);
      } else {
        indices.push(v00, v11, v10, v00, v01, v11);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Recessed dark inner wheelhouse arch liner + closed inner splash shield so zero sky peeks through
 * while leaving generous steering-lock clearance (radius 0.503m vs turned tire max radius 0.402m).
 */
function createWheelWellLiner(THREE, centerZ, centerY, radius, material, side) {
  const group = new THREE.Group();

  // CylinderGeometry: x = R sin(theta), z = R cos(theta).
  // theta in [0, PI] => x >= 0. After rotateZ(PI/2): y' = +x >= 0, arching cleanly over +Y!
  const linerR = radius - 0.012;
  const linerGeom = new THREE.CylinderGeometry(
    linerR,
    linerR,
    0.44,
    20,
    1,
    true,
    -0.02 * Math.PI,
    1.04 * Math.PI
  );
  linerGeom.rotateZ(Math.PI / 2);
  const archMesh = new THREE.Mesh(linerGeom, material);
  archMesh.position.set(side * 0.75, centerY, centerZ);
  group.add(archMesh);

  // Inner wheelhouse splash shield wall cleanly inside the frame rail plane (x = ±0.525)
  const shieldGeom = new THREE.CircleGeometry(linerR, 18, 0, Math.PI);
  const shieldMesh = new THREE.Mesh(shieldGeom, material);
  shieldMesh.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  shieldMesh.position.set(side * 0.525, centerY, centerZ);
  group.add(shieldMesh);

  return group;
}

/**
 * Builds shared showroom wheel geometries once (reused across all 4 wheels to stay fast on iPhone).
 * Tire profile points are evenly distributed along v ∈ [0, 1] so the 1024x512 tire texture maps:
 *   indices 0..4  (v: 0.00..0.31) -> inner sidewall
 *   indices 5..8  (v: 0.38..0.62) -> flat/crowned AT tread (exact radius TIRE_RADIUS = 0.4000!)
 *   indices 9..13 (v: 0.69..1.00) -> outer sidewall
 */
function createSharedWheelGeometries(THREE) {
  const halfW = TIRE_WIDTH * 0.5;
  const pts = [
    new THREE.Vector2(RIM_RADIUS - 0.008, -halfW * 0.80),   // 0: inner bead (v=0.00)
    new THREE.Vector2(RIM_RADIUS + 0.014, -halfW * 0.90),   // 1: inner rim-guard bead ring
    new THREE.Vector2(RIM_RADIUS + 0.042, -halfW * 0.97),   // 2: inner lower sidewall
    new THREE.Vector2(RIM_RADIUS + 0.078, -halfW * 1.01),   // 3: inner mid sidewall crown
    new THREE.Vector2(TIRE_RADIUS - 0.062, -halfW * 1.005), // 4: inner upper sidewall
    new THREE.Vector2(TIRE_RADIUS - 0.022, -halfW * 0.94),  // 5: inner shoulder armor buttress
    new THREE.Vector2(TIRE_RADIUS - 0.005, -halfW * 0.82),  // 6: inner tread shoulder
    new THREE.Vector2(TIRE_RADIUS - 0.001, -halfW * 0.60),  // 7: inner tread flat
    new THREE.Vector2(TIRE_RADIUS, -halfW * 0.25),          // 8: tread crown L (EXACT 0.4000)
    new THREE.Vector2(TIRE_RADIUS, halfW * 0.25),           // 9: tread crown R (EXACT 0.4000)
    new THREE.Vector2(TIRE_RADIUS - 0.001, halfW * 0.60),   // 10: outer tread flat
    new THREE.Vector2(TIRE_RADIUS - 0.005, halfW * 0.82),   // 11: outer tread shoulder
    new THREE.Vector2(TIRE_RADIUS - 0.022, halfW * 0.94),   // 12: outer shoulder armor buttress
    new THREE.Vector2(TIRE_RADIUS - 0.062, halfW * 1.005),  // 13: outer upper sidewall
    new THREE.Vector2(RIM_RADIUS + 0.078, halfW * 1.01),    // 14: outer mid sidewall crown
    new THREE.Vector2(RIM_RADIUS + 0.042, halfW * 0.97),    // 15: outer lower sidewall
    new THREE.Vector2(RIM_RADIUS + 0.014, halfW * 0.90),    // 16: outer rim-guard bead ring
    new THREE.Vector2(RIM_RADIUS - 0.008, halfW * 0.80)     // 17: outer bead (v=1.00)
  ];
  const tireGeom = new THREE.LatheGeometry(pts, 48);
  tireGeom.rotateZ(Math.PI / 2);

  // Sculpted beveled shoulder AT bite blocks (tucked strictly inside r <= 0.3992 so minY stays EXACT 0.0000!)
  const lugGeom = new THREE.BoxGeometry(TIRE_WIDTH * 0.86, 0.017, 0.048);

  const barrelGeom = new THREE.CylinderGeometry(RIM_RADIUS, RIM_RADIUS, TIRE_WIDTH * 0.78, 32, 1, true);
  barrelGeom.rotateZ(Math.PI / 2);

  // Sculpted rolled outer wheel flange lip (stepped bead ring)
  const lipGeom = new THREE.TorusGeometry(RIM_RADIUS - 0.005, 0.0155, 10, 36);
  lipGeom.rotateY(Math.PI / 2);

  // Sculpted concave steel/alloy wheel dish backing (LatheGeometry replaces flat cylinder!)
  const dishPts = [
    new THREE.Vector2(0.055, 0.012),
    new THREE.Vector2(0.105, 0.002),
    new THREE.Vector2(0.145, -0.010),
    new THREE.Vector2(0.195, -0.004),
    new THREE.Vector2(RIM_RADIUS - 0.010, 0.024)
  ];
  const faceBackingGeom = new THREE.LatheGeometry(dishPts, 32);
  faceBackingGeom.rotateZ(-Math.PI / 2);

  // Textured circular steel wheel face disc
  const faceDiscGeom = new THREE.CircleGeometry(RIM_RADIUS - 0.012, 32);

  // Recessed XL vent slots & tapered sculpted 6-spoke alloy overlay bars
  const slotGeom = new THREE.BoxGeometry(0.014, 0.044, 0.056);
  const spokeGeom = new THREE.BoxGeometry(0.026, RIM_RADIUS * 0.80, 0.040);

  // Center XL black hub cap + chrome beauty ring
  const hubCapGeom = new THREE.CylinderGeometry(0.062, 0.075, 0.054, 24);
  hubCapGeom.rotateZ(Math.PI / 2);

  const hubRingGeom = new THREE.TorusGeometry(0.061, 0.0048, 8, 24);
  hubRingGeom.rotateY(Math.PI / 2);

  const hubBadgeGeom = new THREE.PlaneGeometry(0.054, 0.026);

  // Chamfered 6-lug hex nuts + conical lug-seat washers (authentic Ford 6x135mm bolt circle)
  const lugNutGeom = new THREE.CylinderGeometry(0.0095, 0.0128, 0.026, 6);
  lugNutGeom.rotateZ(Math.PI / 2);
  const lugWasherGeom = new THREE.CylinderGeometry(0.0155, 0.0165, 0.006, 12);
  lugWasherGeom.rotateZ(Math.PI / 2);

  // Authentic rubber/brass tire valve stem tucked inside rim barrel lip
  const valveStemGeom = new THREE.CylinderGeometry(0.0042, 0.0055, 0.026, 8);

  // Vented disc brake rotor + textured outer face
  const rotorGeom = new THREE.CylinderGeometry(0.170, 0.170, 0.018, 24);
  rotorGeom.rotateZ(Math.PI / 2);
  const rotorFaceGeom = new THREE.CircleGeometry(0.169, 24);

  return {
    tireGeom,
    lugGeom,
    barrelGeom,
    lipGeom,
    faceDiscGeom,
    faceBackingGeom,
    slotGeom,
    spokeGeom,
    hubCapGeom,
    hubRingGeom,
    hubBadgeGeom,
    lugNutGeom,
    lugWasherGeom,
    valveStemGeom,
    rotorGeom,
    rotorFaceGeom
  };
}

/**
 * Sculpted 4x4 All-Terrain Wheel (P265/70R17 AT tire + 17" XL styled-steel / alloy rim + 6 lugs + vented rotor).
 * Uses shared geometries + InstancedMesh for mobile 60 FPS!
 * Spins around local X; lowest point sits at EXACT local y = -TIRE_RADIUS (-0.4000).
 */
function createAllTerrainWheel(THREE, materials, geoms, side) {
  const spinGroup = new THREE.Group();
  const halfW = TIRE_WIDTH * 0.5;
  const dummy = new THREE.Object3D();

  const tireMesh = new THREE.Mesh(geoms.tireGeom, materials.tire);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // 22 sculpted outer AT shoulder tread lugs (r + halfH = 0.3885 + 0.0085 = 0.3970; corner = 0.3978 < 0.4000!)
  const lugCount = 22;
  const lugInst = new THREE.InstancedMesh(geoms.lugGeom, materials.tireLug, lugCount);
  for (let i = 0; i < lugCount; i++) {
    const a = (i / lugCount) * Math.PI * 2;
    const r = TIRE_RADIUS - 0.012; // max outer corner radius 0.3978 <= TIRE_RADIUS (EXACT y = 0.0000!)
    dummy.position.set(0, Math.cos(a) * r, Math.sin(a) * r);
    dummy.rotation.set(a, 0, 0);
    dummy.updateMatrix();
    lugInst.setMatrixAt(i, dummy.matrix);
  }
  lugInst.instanceMatrix.needsUpdate = true;
  spinGroup.add(lugInst);

  // Rim barrel, outer bead lip & stamped sculpted-dish 17" XL Grey Styled-Steel face
  spinGroup.add(new THREE.Mesh(geoms.barrelGeom, materials.rim));

  const lipMesh = new THREE.Mesh(geoms.lipGeom, materials.rim);
  lipMesh.position.x = side * (halfW * 0.78);
  spinGroup.add(lipMesh);

  const faceBack = new THREE.Mesh(geoms.faceBackingGeom, materials.rim);
  faceBack.position.x = side * (halfW * 0.50);
  if (side < 0) faceBack.rotation.y = Math.PI;
  spinGroup.add(faceBack);

  const faceDisc = new THREE.Mesh(geoms.faceDiscGeom, materials.rimFace);
  faceDisc.position.x = side * (halfW * 0.515);
  faceDisc.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  spinGroup.add(faceDisc);

  // 7 authentic XL styled-steel recessed radial cooling slots (1 draw call)
  const steelSlotsInst = new THREE.InstancedMesh(geoms.slotGeom, materials.matteBlack, 7);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const r = RIM_RADIUS * 0.66;
    dummy.position.set(side * (halfW * 0.52), Math.cos(a) * r, Math.sin(a) * r);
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

  // Black XL center hub cap + chrome beauty accent ring + center Ford emblem
  const hubCap = new THREE.Mesh(geoms.hubCapGeom, materials.matteBlack);
  hubCap.position.x = side * (halfW * 0.62);
  spinGroup.add(hubCap);

  const hubRing = new THREE.Mesh(geoms.hubRingGeom, materials.chrome);
  hubRing.position.x = side * (halfW * 0.80);
  spinGroup.add(hubRing);

  const hubBadge = new THREE.Mesh(geoms.hubBadgeGeom, materials.fordOval);
  hubBadge.position.x = side * (halfW * 0.825);
  hubBadge.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  spinGroup.add(hubBadge);

  // 6 chrome hex lug nuts + recessed lug-seat collars — authentic Ford 6x135mm pattern
  // Built as static child meshes so per-wheel spinGroup batching merges them into hubRing/valveStem!
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = 0.095;
    const cy = Math.cos(a) * r;
    const cz = Math.sin(a) * r;

    const lugNut = new THREE.Mesh(geoms.lugNutGeom, materials.chrome);
    lugNut.position.set(side * (halfW * 0.59), cy, cz);
    spinGroup.add(lugNut);

    const lugWasher = new THREE.Mesh(geoms.lugWasherGeom, materials.matteBlack);
    lugWasher.position.set(side * (halfW * 0.525), cy, cz);
    spinGroup.add(lugWasher);
  }

  // Authentic rubber valve stem sitting neatly inside outer rim lip
  const valveStem = new THREE.Mesh(geoms.valveStemGeom, materials.matteBlack);
  valveStem.position.set(side * (halfW * 0.66), RIM_RADIUS - 0.026, 0);
  valveStem.rotation.z = side * -0.28;
  spinGroup.add(valveStem);

  // Visible vented brake rotor disc tucked inside rim barrel w/ radial brushed face
  const rotor = new THREE.Mesh(geoms.rotorGeom, materials.brakeRotor);
  rotor.position.x = side * (-halfW * 0.12);
  spinGroup.add(rotor);

  const rotorFace = new THREE.Mesh(geoms.rotorFaceGeom, materials.brakeRotorFace);
  rotorFace.position.x = side * (-halfW * 0.04);
  rotorFace.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  spinGroup.add(rotorFace);

  return { spinGroup, steelSlotsGroup: steelSlotsInst, alloySpokesGroup: alloySpokesInst };
}

/**
 * 1-draw-call pooled GPU desert dust puff system behind rear tires.
 * Strictly emits sand/dust puffs ONLY when driving off pavement (offroadDust > 0.04)!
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
      y: 0.05,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      sizeStart: 0.4,
      sizeEnd: 2.0,
      maxAlpha: 0.35
    });
    positions[i * 3 + 1] = 0.05;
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

  function spawn(rearAxleZ, signedSpeedMps, steerAngle, offroadDust, isNight) {
    const idxSlot = spawnCursor;
    const p = particles[idxSlot];
    spawnCursor = (spawnCursor + 1) % COUNT;
    wheelSideToggle = -wheelSideToggle;

    const absSpeedMps = Math.abs(signedSpeedMps);
    const travelSign = signedSpeedMps < -0.1 ? -1 : 1;
    const jitterX = (Math.random() - 0.5) * 0.18;
    const jitterY = Math.random() * 0.08;
    const boost = clamp(offroadDust, 0, 1.5);

    p.active = true;
    p.age = 0;
    p.life = 0.45 + Math.random() * 0.42 + boost * 0.25;
    p.x = wheelSideToggle * TRACK_HALF + jitterX;
    p.y = 0.12 + jitterY;
    p.z = rearAxleZ - travelSign * (0.34 + Math.random() * 0.18);

    p.vx = (Math.random() - 0.5) * (0.45 + boost * 0.8) - steerAngle * absSpeedMps * 0.14;
    p.vy = 0.36 + Math.random() * 0.52 + boost * 0.5;
    p.vz = -travelSign * (Math.max(3.2, absSpeedMps * 0.82) + Math.random() * 1.2);

    p.sizeStart = 0.36 + boost * 0.26;
    p.sizeEnd = 1.45 + Math.random() * 0.90 + boost * 1.1;
    p.maxAlpha = clamp(0.08 + boost * 0.34 + (absSpeedMps / 45) * 0.12, 0.06, 0.54);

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

  function update(dt, rearAxleZ, signedSpeedMph, steerAngle, offroadDust, isNight) {
    const absSpeedMph = Math.abs(signedSpeedMph);
    const signedSpeedMps = signedSpeedMph * 0.44704;
    const boost = clamp(offroadDust || 0, 0, 1.5);

    // Strictly emit dust puffs ONLY when driving off pavement (offroadDust > 0.04)!
    if (boost > 0.04 && absSpeedMph > 1.5) {
      const speedNorm = clamp(absSpeedMph / 24, 0.22, 1.5);
      const rate = clamp(boost * 28 * speedNorm, 0, 44);
      spawnAccum += dt * rate;
      while (spawnAccum >= 1) {
        spawnAccum -= 1;
        spawn(rearAxleZ, signedSpeedMps, steerAngle, boost, isNight);
      }
    } else {
      spawnAccum = 0;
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
        positions[i * 3 + 1] = 0.05;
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
 * 1-draw-call pooled GPU warm exhaust vapor & subtle heat-shimmer particle system
 * emitting from the dual rear chrome exhaust tips (36 bounded particles, zero per-frame allocs, zero NaNs).
 * Mounted directly inside bedRearSectionGroup so it tracks both 6.5' & 8.0' beds and suspension pitch!
 */
function createExhaustVaporSystem(THREE) {
  const COUNT = 36;
  const positions = new Float32Array(COUNT * 3);
  const sizes = new Float32Array(COUNT);
  const alphas = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);

  const particles = [];
  for (let i = 0; i < COUNT; i++) {
    particles.push({
      active: false,
      age: 0,
      life: 0.9,
      x: 0,
      y: 0.365,
      z: -1.24,
      vx: 0,
      vy: 0,
      vz: 0,
      sizeStart: 0.09,
      sizeEnd: 0.42,
      maxAlpha: 0.14
    });
    positions[i * 3] = 0;
    positions[i * 3 + 1] = 0.365;
    positions[i * 3 + 2] = -1.24;
    sizes[i] = 0;
    alphas[i] = 0;
    phases[i] = (i * 1.618) % 6.283;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color('#efe7dc') }
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aPhase;
      uniform float uTime;
      varying float vAlpha;
      varying float vPhase;
      void main() {
        vAlpha = aAlpha;
        vPhase = aPhase + uTime * 3.8;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(0.8, -mvPosition.z);
        gl_PointSize = clamp(aSize * (290.0 / dist), 1.0, 64.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTint;
      varying float vAlpha;
      varying float vPhase;
      void main() {
        if (vAlpha <= 0.002) discard;
        vec2 p = gl_PointCoord - vec2(0.5);
        // Subtle heat-shimmer organic wave distortion on vapor puff silhouette
        float shimmer = sin(p.y * 14.0 + vPhase) * 0.045 + cos(p.x * 11.0 - vPhase * 1.3) * 0.035;
        float d = length(p) + shimmer;
        if (d > 0.5) discard;
        float wisp = smoothstep(0.5, 0.06, d);
        float coreGlow = smoothstep(0.28, 0.0, d) * 0.14;
        gl_FragColor = vec4(uTint + vec3(coreGlow, coreGlow * 0.85, coreGlow * 0.65), wisp * wisp * vAlpha);
      }
    `
  });

  const points = new THREE.Points(geom, mat);
  points.name = 'DualExhaustVapor';
  points.frustumCulled = false;

  const rand = makePrng(5403);
  let cursor = 0;
  let accum = 0;
  let tipToggle = 1;

  function spawn(signedSpeedMps, throttle, isNight, simTime) {
    const slot = cursor;
    const p = particles[slot];
    cursor = (cursor + 1) % COUNT;
    tipToggle = -tipToggle;

    const absSpeed = Math.abs(signedSpeedMps);
    const idlePulse = 0.85 + 0.15 * Math.sin(simTime * 15.0 + tipToggle);
    const thrust = 0.45 + throttle * 1.35 + Math.min(absSpeed * 0.18, 2.2);

    p.active = true;
    p.age = 0;
    p.life = clamp(0.68 + rand() * 0.42 - Math.min(absSpeed * 0.015, 0.35), 0.28, 1.15);
    p.x = tipToggle * 0.64 + (rand() - 0.5) * 0.025;
    p.y = 0.365 + (rand() - 0.5) * 0.02;
    p.z = -1.245;

    p.vx = (rand() - 0.5) * 0.16 + tipToggle * 0.04;
    p.vy = (0.28 + rand() * 0.18 + (absSpeed < 2 ? 0.14 : 0)) * idlePulse;
    p.vz = -(thrust + absSpeed * 0.38 + rand() * 0.22);

    p.sizeStart = 0.085 + throttle * 0.04;
    p.sizeEnd = 0.36 + rand() * 0.22 + throttle * 0.18;
    // Crisp subtle warm mist in cool night desert air; ultra-subtle heat shimmer in bright daytime!
    const nightBoost = isNight ? 1.55 : 0.85;
    p.maxAlpha = clamp((0.085 + throttle * 0.075) * nightBoost, 0.04, 0.22);
  }

  function update(dt, signedSpeedMph, throttle, isNight, simTime) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.08);
    const safeSpeedMph = Number.isFinite(signedSpeedMph) ? signedSpeedMph : 0;
    const safeThrottle = clamp(Number.isFinite(throttle) ? throttle : 0, 0, 1);
    const signedSpeedMps = safeSpeedMph * 0.44704;

    mat.uniforms.uTime.value = Number.isFinite(simTime) ? simTime : 0;
    if (isNight) {
      mat.uniforms.uTint.value.setRGB(0.84, 0.88, 0.94);
    } else {
      mat.uniforms.uTint.value.setRGB(0.95, 0.91, 0.85);
    }

    // Gentle V8 idle cadence (~14 wisps/s) rising smoothly to ~28 wisps/s under throttle
    const rate = 14 + safeThrottle * 14 + Math.min(Math.abs(safeSpeedMph) * 0.12, 8);
    accum += safeDt * rate;
    let spawnedThisTick = 0;
    while (accum >= 1 && spawnedThisTick < 4) {
      accum -= 1;
      spawn(signedSpeedMps, safeThrottle, isNight, simTime);
      spawnedThisTick++;
    }
    if (accum > 4) accum = 0;

    for (let i = 0; i < COUNT; i++) {
      const p = particles[i];
      if (!p.active) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }
      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }
      const u = clamp(p.age / Math.max(0.05, p.life), 0, 1);
      // Warm vapor curls gently upward while trailing behind the bumper
      const curl = Math.sin(simTime * 5.2 + phases[i]) * 0.14;
      p.x += (p.vx + curl * u) * safeDt;
      p.y += p.vy * safeDt * (1 + u * 0.35);
      p.z += p.vz * safeDt;
      p.vz *= Math.max(0.1, 1 - safeDt * 1.4);

      positions[i * 3] = p.x;
      positions[i * 3 + 1] = Math.max(0.06, p.y);
      positions[i * 3 + 2] = p.z;
      sizes[i] = p.sizeStart + (p.sizeEnd - p.sizeStart) * Math.pow(u, 0.72);
      const fadeIn = Math.min(1, u * 6.0);
      const fadeOut = Math.pow(1 - u, 1.55);
      alphas[i] = p.maxAlpha * fadeIn * fadeOut;
    }

    geom.attributes.position.needsUpdate = true;
    geom.attributes.aSize.needsUpdate = true;
    geom.attributes.aAlpha.needsUpdate = true;
  }

  return { points, update, geometry: geom, material: mat };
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
// Safe Local Static Geometry Merging & Draw-Call Batching (Zero External Addons)
// ============================================================================

function flipNonIndexedWinding(geom) {
  const posAttr = geom.getAttribute('position');
  if (!posAttr) return;
  const vertCount = posAttr.count;
  const attrNames = Object.keys(geom.attributes);
  for (let a = 0; a < attrNames.length; a++) {
    const attr = geom.getAttribute(attrNames[a]);
    if (!attr) continue;
    const itemSize = attr.itemSize;
    for (let i = 0; i + 2 < vertCount; i += 3) {
      const v1 = i + 1;
      const v2 = i + 2;
      if (itemSize === 3) {
        const x1 = attr.getX(v1);
        const y1 = attr.getY(v1);
        const z1 = attr.getZ(v1);
        attr.setXYZ(v1, attr.getX(v2), attr.getY(v2), attr.getZ(v2));
        attr.setXYZ(v2, x1, y1, z1);
      } else if (itemSize === 2) {
        const x1 = attr.getX(v1);
        const y1 = attr.getY(v1);
        attr.setXY(v1, attr.getX(v2), attr.getY(v2));
        attr.setXY(v2, x1, y1);
      } else if (itemSize === 4) {
        const x1 = attr.getX(v1);
        const y1 = attr.getY(v1);
        const z1 = attr.getZ(v1);
        const w1 = attr.getW(v1);
        attr.setXYZW(v1, attr.getX(v2), attr.getY(v2), attr.getZ(v2), attr.getW(v2));
        attr.setXYZW(v2, x1, y1, z1, w1);
      } else if (itemSize === 1) {
        const x1 = attr.getX(v1);
        attr.setX(v1, attr.getX(v2));
        attr.setX(v2, x1);
      }
    }
    attr.needsUpdate = true;
  }
}

function copyAttributeIntoFloat32(attr, dst, vertOffset, itemSize) {
  const count = attr.count;
  if (!attr.isInterleavedBufferAttribute && attr.array instanceof Float32Array && attr.array.length >= count * itemSize) {
    dst.set(attr.array.subarray(0, count * itemSize), vertOffset * itemSize);
    return;
  }
  let p = vertOffset * itemSize;
  if (itemSize === 3) {
    for (let i = 0; i < count; i++) {
      dst[p++] = attr.getX(i);
      dst[p++] = attr.getY(i);
      dst[p++] = attr.getZ(i);
    }
  } else if (itemSize === 2) {
    for (let i = 0; i < count; i++) {
      dst[p++] = attr.getX(i);
      dst[p++] = attr.getY(i);
    }
  }
}

/**
 * Merges an array of already-transformed BufferGeometries into a single non-indexed
 * BufferGeometry with normalized position, normal, uv, and uv1 attributes.
 */
function mergeGeometriesLocal(THREE, geos) {
  if (!geos || geos.length === 0) return null;

  const normalized = [];
  const tempOwned = [];
  let totalVerts = 0;
  let hasUV = false;
  let hasUV1 = false;
  let hasColor = false;

  for (let i = 0; i < geos.length; i++) {
    const src = geos[i];
    if (!src) continue;
    const pos = src.getAttribute('position');
    if (!pos || pos.count === 0) continue;

    let g = src;
    if (src.index) {
      g = src.toNonIndexed();
      tempOwned.push(g);
    } else if (!src.getAttribute('normal')) {
      g = src.clone();
      tempOwned.push(g);
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const gPos = g.getAttribute('position');
    if (!gPos || gPos.count === 0) continue;

    if (g.getAttribute('uv')) hasUV = true;
    if (g.getAttribute('uv1')) hasUV1 = true;
    if (g.getAttribute('color')) hasColor = true;
    totalVerts += gPos.count;
    normalized.push(g);
  }

  if (normalized.length === 0 || totalVerts === 0) {
    for (let i = 0; i < tempOwned.length; i++) tempOwned[i].dispose();
    return null;
  }

  const posOut = new Float32Array(totalVerts * 3);
  const nrmOut = new Float32Array(totalVerts * 3);
  const uvOut = hasUV ? new Float32Array(totalVerts * 2) : null;
  const uv1Out = hasUV1 ? new Float32Array(totalVerts * 2) : null;
  const colOut = hasColor ? new Float32Array(totalVerts * 3) : null;

  let vertOffset = 0;
  for (let i = 0; i < normalized.length; i++) {
    const g = normalized[i];
    const posAttr = g.getAttribute('position');
    const nrmAttr = g.getAttribute('normal');
    const count = posAttr.count;

    copyAttributeIntoFloat32(posAttr, posOut, vertOffset, 3);
    if (nrmAttr && nrmAttr.count === count) {
      copyAttributeIntoFloat32(nrmAttr, nrmOut, vertOffset, 3);
    } else {
      for (let v = 0; v < count; v++) {
        nrmOut[(vertOffset + v) * 3 + 1] = 1;
      }
    }

    if (uvOut) {
      const uvAttr = g.getAttribute('uv');
      if (uvAttr && uvAttr.count === count) {
        copyAttributeIntoFloat32(uvAttr, uvOut, vertOffset, 2);
      }
    }
    if (uv1Out) {
      const uv1Attr = g.getAttribute('uv1');
      if (uv1Attr && uv1Attr.count === count) {
        copyAttributeIntoFloat32(uv1Attr, uv1Out, vertOffset, 2);
      }
    }
    if (colOut) {
      const colAttr = g.getAttribute('color');
      if (colAttr && colAttr.count === count) {
        copyAttributeIntoFloat32(colAttr, colOut, vertOffset, 3);
      } else {
        for (let v = 0; v < count; v++) {
          const c3 = (vertOffset + v) * 3;
          colOut[c3] = 1;
          colOut[c3 + 1] = 1;
          colOut[c3 + 2] = 1;
        }
      }
    }

    vertOffset += count;
  }

  for (let i = 0; i < tempOwned.length; i++) tempOwned[i].dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nrmOut, 3));
  if (uvOut) merged.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
  if (uv1Out) merged.setAttribute('uv1', new THREE.BufferAttribute(uv1Out, 2));
  if (colOut) merged.setAttribute('color', new THREE.BufferAttribute(colOut, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Merges a list of untextured solid-color static meshes inside `parentGroup` into a single
 * vertex-colored mesh, preserving each mesh's exact linear albedo color while cutting draw calls.
 */
function batchVertexColoredMeshes(
  THREE,
  parentGroup,
  meshes,
  targetMaterial,
  replacedGeomsOut = null,
  replacedMatsOut = null,
  batchName = 'VertexColorBatch'
) {
  if (!parentGroup || !meshes || meshes.length < 2) return null;

  parentGroup.updateWorldMatrix(true, true);
  const invParent = new THREE.Matrix4().copy(parentGroup.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();
  const preparedGeos = [];
  const mergedOriginals = [];

  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    if (!m || !m.isMesh || !m.geometry || !m.material || Array.isArray(m.material)) continue;
    relMatrix.multiplyMatrices(invParent, m.matrixWorld);
    const det = relMatrix.determinant();
    if (!Number.isFinite(det) || Math.abs(det) < 1e-10) continue;

    const cloned = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    if (!cloned.getAttribute('normal')) cloned.computeVertexNormals();
    cloned.applyMatrix4(relMatrix);
    if (det < 0) flipNonIndexedWinding(cloned);

    const posAttr = cloned.getAttribute('position');
    const colArr = new Float32Array(posAttr.count * 3);
    const c = m.material.color;
    const r = c ? c.r : 1;
    const g = c ? c.g : 1;
    const b = c ? c.b : 1;
    for (let v = 0; v < posAttr.count; v++) {
      const idx = v * 3;
      colArr[idx] = r;
      colArr[idx + 1] = g;
      colArr[idx + 2] = b;
    }
    cloned.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    preparedGeos.push(cloned);
    mergedOriginals.push(m);
  }

  if (preparedGeos.length < 2) {
    for (let i = 0; i < preparedGeos.length; i++) preparedGeos[i].dispose();
    return null;
  }

  const mergedGeom = mergeGeometriesLocal(THREE, preparedGeos);
  for (let i = 0; i < preparedGeos.length; i++) preparedGeos[i].dispose();
  if (!mergedGeom) return null;

  const batchedMesh = new THREE.Mesh(mergedGeom, targetMaterial);
  batchedMesh.name = batchName;
  batchedMesh.castShadow = false;
  batchedMesh.receiveShadow = true;
  parentGroup.add(batchedMesh);

  for (let i = 0; i < mergedOriginals.length; i++) {
    const orig = mergedOriginals[i];
    if (replacedGeomsOut && orig.geometry) replacedGeomsOut.add(orig.geometry);
    if (replacedMatsOut && orig.material) replacedMatsOut.add(orig.material);
    if (orig.parent) orig.parent.remove(orig);
  }

  return batchedMesh;
}

/**
 * Safely merges static same-material non-protected meshes inside `parentGroup`,
 * preserving exact material identity, castShadow, receiveShadow, and renderOrder.
 * Returns any original geometries removed from merged meshes so the caller can dispose
 * unreferenced geometries once all subtrees finish batching.
 */
function batchStaticChildren(THREE, parentGroup, protectedSet, replacedGeomsOut = null) {
  if (!parentGroup) return 0;
  const protectedNodes = protectedSet instanceof Set ? protectedSet : new Set();

  parentGroup.updateWorldMatrix(true, true);
  const invParent = new THREE.Matrix4().copy(parentGroup.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const buckets = new Map();

  function collect(node) {
    const children = node.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!child || protectedNodes.has(child)) continue;
      if (!child.visible) continue;

      if (child.isMesh) {
        if (child.isInstancedMesh || child.isSkinnedMesh) continue;
        if (!child.geometry || !child.material || Array.isArray(child.material)) continue;
        if (child.children && child.children.length > 0) {
          // Only batch leaf meshes safely so child hierarchies remain intact
          collect(child);
          continue;
        }

        relMatrix.multiplyMatrices(invParent, child.matrixWorld);
        const det = relMatrix.determinant();
        if (!Number.isFinite(det) || Math.abs(det) < 1e-10) continue;

        const key = `${child.material.uuid}|${child.castShadow ? 1 : 0}|${child.receiveShadow ? 1 : 0}|${child.renderOrder || 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = [];
          buckets.set(key, bucket);
        }
        bucket.push({
          mesh: child,
          matrix: relMatrix.clone(),
          det
        });
      } else if (child.isGroup || child.type === 'Object3D') {
        collect(child);
      }
    }
  }

  collect(parentGroup);

  let mergedMeshReduction = 0;
  let batchIdx = 0;

  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;

    const preparedGeos = [];
    for (let i = 0; i < bucket.length; i++) {
      const entry = bucket[i];
      const srcGeom = entry.mesh.geometry;
      const cloned = srcGeom.index ? srcGeom.toNonIndexed() : srcGeom.clone();
      if (!cloned.getAttribute('normal')) {
        cloned.computeVertexNormals();
      }
      cloned.applyMatrix4(entry.matrix);
      if (entry.det < 0) {
        flipNonIndexedWinding(cloned);
      }
      preparedGeos.push(cloned);
    }

    const mergedGeom = mergeGeometriesLocal(THREE, preparedGeos);
    for (let i = 0; i < preparedGeos.length; i++) preparedGeos[i].dispose();
    if (!mergedGeom) continue;

    const firstMesh = bucket[0].mesh;
    const batchedMesh = new THREE.Mesh(mergedGeom, firstMesh.material);
    batchedMesh.name = `${parentGroup.name || 'StaticSubtree'}_Batch_${batchIdx++}`;
    batchedMesh.castShadow = firstMesh.castShadow;
    batchedMesh.receiveShadow = firstMesh.receiveShadow;
    batchedMesh.renderOrder = firstMesh.renderOrder || 0;
    parentGroup.add(batchedMesh);

    for (let i = 0; i < bucket.length; i++) {
      const origMesh = bucket[i].mesh;
      if (replacedGeomsOut && origMesh.geometry) {
        replacedGeomsOut.add(origMesh.geometry);
      }
      if (origMesh.parent) {
        origMesh.parent.remove(origMesh);
      }
    }
    mergedMeshReduction += bucket.length - 1;
  }

  // Prune now-empty non-protected intermediate groups inside parentGroup
  function pruneEmptyGroups(node) {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i];
      if (!child || protectedNodes.has(child)) continue;
      if (child.isGroup) {
        pruneEmptyGroups(child);
        if (child.children.length === 0) {
          node.remove(child);
        }
      }
    }
  }
  pruneEmptyGroups(parentGroup);

  return mergedMeshReduction;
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

  // Root container: facing +Z forward, bottom of tires at EXACT y = 0.000
  const rootGroup = new THREE.Group();
  rootGroup.name = 'F150_2009_XL_SuperCab_4x4';

  // ---- Shared AAA PBR Material Library (cached per THREE instance — never disposed by truck!) ----
  let pbrLib = null;
  try {
    pbrLib = createPBRMaterialLibrary(THREE);
  } catch {
    pbrLib = null;
  }
  const pbrBrushedSteel = pbrLib?.textures?.brushedSteel || null;
  const pbrDashTex = pbrLib?.textures?.darkGraphiteDash || null;

  // ---- High-Res Shared Procedural PBR Textures (512px–1024px) ----
  const texFordOval = createFordOvalTexture(THREE);
  const texMoldedTrim = createMoldedTrimTextures(THREE);
  const texHoneycomb = createHoneycombTextures(THREE);
  const texF150Badge = createF150BadgeTexture(THREE);
  const tex4x4Decal = create4x4DecalTexture(THREE);
  const texPlate = createLicensePlateTexture(THREE, activeSpec.plateText);
  const texBedliner = createBedlinerTextures(THREE);
  const texTire = createTireTextures(THREE);
  const texRimFace = createRimFaceTextures(THREE);
  const texBrakeRotor = createBrakeRotorTexture(THREE);
  const texHeadlightChrome = createHeadlightMainTexture(THREE, false);
  const texHeadlightBlack = createHeadlightMainTexture(THREE, true);
  const texAmberMarker = createAmberMarkerTexture(THREE);
  const texTaillightRed = createTaillightRedTexture(THREE);
  const texReverseLamp = createReverseLampTexture(THREE);
  const texGaugeCluster = createGaugeClusterTexture(THREE);
  const texContactShadow = createContactShadowTexture(THREE);

  // ---- Showroom Automotive PBR Materials ----
  const hasPhysical = 'MeshPhysicalMaterial' in THREE;

  const paintMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(activeSpec.paintColor),
        metalness: activeSpec.paintMetalness,
        roughness: activeSpec.paintRoughness,
        clearcoat: activeSpec.paintClearcoat,
        clearcoatRoughness: activeSpec.paintClearcoatRoughness,
        specularIntensity: activeSpec.paintSpecularIntensity ?? 0.65,
        envMapIntensity: activeSpec.paintEnvMapIntensity
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(activeSpec.paintColor),
        metalness: activeSpec.paintMetalness,
        roughness: activeSpec.paintRoughness,
        envMapIntensity: activeSpec.paintEnvMapIntensity
      });

  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1d1f23,
    roughness: 0.84,
    metalness: 0.06,
    normalMap: texMoldedTrim.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: texMoldedTrim.roughnessMap,
    envMapIntensity: 0.52
  });

  const rubberSealMat = new THREE.MeshStandardMaterial({
    color: 0x121316,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.22
  });

  const seamShadowMat = new THREE.MeshStandardMaterial({
    color: 0x090a0c,
    roughness: 0.98,
    metalness: 0.0,
    envMapIntensity: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  const wheelLinerMat = new THREE.MeshStandardMaterial({
    color: 0x131417,
    roughness: 0.95,
    metalness: 0.04,
    side: THREE.DoubleSide
  });

  const darkGrayTrimMat = new THREE.MeshStandardMaterial({
    color: 0x2d323a,
    roughness: 0.58,
    metalness: 0.30,
    normalMap: texMoldedTrim.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: texMoldedTrim.roughnessMap,
    envMapIntensity: 0.98
  });

  const grilleMat = matteBlackMat.clone();
  const bumperMat = matteBlackMat.clone();
  const flareMat = matteBlackMat.clone();

  // Satin-chrome horizontal accent trim bar material (subtle satin metallic glint on XL, mirror chrome on chrome spec!)
  const grilleBarAccentMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b2,
    metalness: 0.86,
    roughness: 0.24,
    envMapIntensity: 1.45
  });

  const honeycombMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texHoneycomb.map,
    normalMap: texHoneycomb.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.78,
    metalness: 0.20,
    envMapIntensity: 0.92
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xedf2f8,
    metalness: 0.96,
    roughness: 0.09,
    envMapIntensity: 1.85
  });

  // High-reflectance interior parabolic headlight reflector bowl chrome
  const reflectorChromeMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    metalness: 0.98,
    roughness: 0.06,
    envMapIntensity: 2.1,
    side: THREE.DoubleSide
  });

  const chassisSteelMat = new THREE.MeshStandardMaterial({
    color: 0x22252b,
    metalness: 0.48,
    roughness: 0.68,
    envMapIntensity: 0.85
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0x4b515b,
    metalness: 0.66,
    roughness: 0.42,
    envMapIntensity: 1.1
  });

  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0xa6aeb8,
    metalness: 0.86,
    roughness: 0.24,
    normalMap: pbrBrushedSteel?.normalMap || null,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: pbrBrushedSteel?.roughnessMap || null,
    envMapIntensity: 1.4
  });

  const exhaustChromeTipMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0xf0f5fb,
        metalness: 0.97,
        roughness: 0.08,
        clearcoat: 0.6,
        clearcoatRoughness: 0.06,
        envMapIntensity: 2.0,
        side: THREE.DoubleSide
      })
    : new THREE.MeshStandardMaterial({
        color: 0xf0f5fb,
        metalness: 0.96,
        roughness: 0.10,
        envMapIntensity: 1.9,
        side: THREE.DoubleSide
      });

  const exhaustSootMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c0e,
    roughness: 0.98,
    metalness: 0.08,
    side: THREE.DoubleSide
  });

  const bedlinerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texBedliner.map,
    normalMap: texBedliner.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: texBedliner.roughnessMap,
    roughness: 0.92,
    metalness: 0.06,
    envMapIntensity: 0.55
  });

  // Reflective tinted cabin glass (MeshPhysicalMaterial catching PMREMGenerator sky reflections!)
  const windshieldGlassMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0x16222c,
        roughness: 0.05,
        metalness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.9,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        side: THREE.FrontSide // Outward sky tint outside; crystal-clear unobstructed Hood Cam inside!
      })
    : new THREE.MeshStandardMaterial({
        color: 0x16222c,
        roughness: 0.06,
        metalness: 0.34,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        side: THREE.FrontSide
      });

  const glassMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0x141f29,
        roughness: 0.05,
        metalness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.85,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    : new THREE.MeshStandardMaterial({
        color: 0x141f29,
        roughness: 0.07,
        metalness: 0.32,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        side: THREE.DoubleSide
      });

  const privacyGlassMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0x0b1117,
        roughness: 0.05,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.9,
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    : new THREE.MeshStandardMaterial({
        color: 0x0b1117,
        roughness: 0.07,
        metalness: 0.35,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        side: THREE.DoubleSide
      });

  const crystalLensCoverMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0xf8fcff,
        roughness: 0.03,
        metalness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        reflectivity: 1.0,
        ior: 1.52,
        specularIntensity: 1.0,
        envMapIntensity: 2.25,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      })
    : new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.05,
        metalness: 0.2,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      });

  const projectorLensMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0xe8f3ff,
        roughness: 0.02,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        reflectivity: 1.0,
        ior: 1.62,
        envMapIntensity: 2.3,
        emissive: new THREE.Color('#fff4db'),
        emissiveIntensity: 0.22
      })
    : new THREE.MeshStandardMaterial({
        color: 0xe8f3ff,
        roughness: 0.05,
        metalness: 0.25,
        emissive: new THREE.Color('#fff4db'),
        emissiveIntensity: 0.22
      });

  const amberDrlMat = new THREE.MeshStandardMaterial({
    color: 0xffa020,
    roughness: 0.14,
    metalness: 0.12,
    emissive: new THREE.Color('#ff8408'),
    emissiveIntensity: 0.45
  });

  const mirrorGlassMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0x9cb0c4,
        metalness: 0.96,
        roughness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        reflectivity: 1.0,
        envMapIntensity: 2.2
      })
    : new THREE.MeshStandardMaterial({
        color: 0x8ea2b8,
        metalness: 0.92,
        roughness: 0.07,
        envMapIntensity: 1.6
      });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texTire.map,
    normalMap: texTire.normalMap,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: texTire.roughnessMap,
    roughness: 0.90,
    metalness: 0.04,
    envMapIntensity: 0.62
  });

  const tireLugMat = new THREE.MeshStandardMaterial({
    color: 0x202227,
    roughness: 0.90,
    metalness: 0.04,
    envMapIntensity: 0.55
  });

  // Authentic 2009 XL 17" painted grey styled-steel wheel finish (#8B9096)
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x8b9096,
    metalness: 0.68,
    roughness: 0.32,
    envMapIntensity: 1.35
  });

  const rimFaceMat = new THREE.MeshStandardMaterial({
    color: 0xcfd4dc,
    map: texRimFace.map,
    normalMap: texRimFace.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    metalness: 0.68,
    roughness: 0.32,
    envMapIntensity: 1.35
  });

  const hubCapMat = new THREE.MeshStandardMaterial({
    color: 0x1c1e22,
    metalness: 0.20,
    roughness: 0.62,
    envMapIntensity: 0.9
  });

  const brakeRotorMat = new THREE.MeshStandardMaterial({
    color: 0x7c848e,
    metalness: 0.80,
    roughness: 0.34,
    envMapIntensity: 1.15
  });

  const brakeRotorFaceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texBrakeRotor,
    metalness: 0.82,
    roughness: 0.32,
    envMapIntensity: 1.2
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: activeSpec.headlightStyle === 'black' ? texHeadlightBlack : texHeadlightChrome,
    roughness: 0.14,
    metalness: 0.42,
    envMapIntensity: 1.45,
    emissive: new THREE.Color('#fff1d2'),
    emissiveIntensity: 0.0
  });

  const headlightBulbMat = new THREE.MeshStandardMaterial({
    color: 0xf8fbff,
    roughness: 0.08,
    metalness: 0.25,
    emissive: new THREE.Color('#fff4d8'),
    emissiveIntensity: 0.15
  });

  const headlightAmberMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texAmberMarker,
    roughness: 0.16,
    metalness: 0.16,
    envMapIntensity: 1.25,
    emissive: new THREE.Color('#ff8208'),
    emissiveIntensity: 0.10
  });

  const taillightRedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texTaillightRed,
    roughness: 0.16,
    metalness: 0.18,
    envMapIntensity: 1.35,
    emissive: new THREE.Color('#ff1c14'),
    emissiveIntensity: 0.08
  });

  // Independent crisp white reverse-lamp material (glows bright pure white when reversing === true!)
  const reverseLampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texReverseLamp,
    roughness: 0.14,
    metalness: 0.22,
    envMapIntensity: 1.35,
    emissive: new THREE.Color('#f4f9ff'),
    emissiveIntensity: 0.02
  });

  const chmslRedMat = new THREE.MeshStandardMaterial({
    color: 0xa40f16,
    roughness: 0.18,
    metalness: 0.12,
    emissive: new THREE.Color('#ff1b12'),
    emissiveIntensity: 0.05
  });

  const chmslCargoMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    emissive: new THREE.Color('#fff5e0'),
    emissiveIntensity: 0.0
  });

  const fordOvalMat = new THREE.MeshStandardMaterial({
    map: texFordOval,
    transparent: true,
    roughness: 0.16,
    metalness: 0.42,
    envMapIntensity: 1.35
  });

  const f150BadgeMat = new THREE.MeshStandardMaterial({
    map: texF150Badge,
    transparent: true,
    roughness: 0.26,
    metalness: 0.62,
    envMapIntensity: 1.4
  });

  const decal4x4Mat = new THREE.MeshStandardMaterial({
    map: tex4x4Decal,
    transparent: true,
    roughness: 0.34,
    metalness: 0.26,
    polygonOffset: true,
    polygonOffsetFactor: -2
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: texPlate,
    roughness: 0.38,
    metalness: 0.22,
    emissive: new THREE.Color('#ffe5be'),
    emissiveIntensity: 0.0
  });

  const gaugeClusterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texGaugeCluster,
    roughness: 0.18,
    metalness: 0.1,
    emissive: new THREE.Color('#5ef0e0'),
    emissiveMap: texGaugeCluster,
    emissiveIntensity: 0.95
  });

  const wheelMaterials = {
    tire: tireMat,
    tireLug: tireLugMat,
    rim: rimMat,
    rimFace: rimFaceMat,
    hubCap: matteBlackMat,
    chrome: chromeMat,
    fordOval: fordOvalMat,
    matteBlack: matteBlackMat,
    brakeRotor: brakeRotorMat,
    brakeRotorFace: brakeRotorFaceMat
  };

  // ============================================================================
  // 0. GROUNDED SOFT RADIAL CONTACT SHADOW DECAL (y = 0.015, depthWrite: false)
  // ============================================================================
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: texContactShadow,
    color: 0x050608,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const contactShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.22, 6.86), contactShadowMat);
  contactShadowMesh.name = 'ChassisContactShadow';
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.set(0, 0.015, 0.13);
  contactShadowMesh.renderOrder = 1;
  rootGroup.add(contactShadowMesh);

  // ============================================================================
  // 1. UNSPRUNG AXLES & 4x4 WHEELS (Tires grounded at EXACT y = 0.000!)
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
    // Coilover strut tucked cleanly inside full steering-lock tire envelope (x = ±0.525)
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.042, 0.42, 10), darkGrayTrimMat);
    strut.position.set(side * 0.525, 0.21, 0.0);
    strut.rotation.z = side * 0.10;
    frontAxleGroup.add(strut);

    // Lower A-arm control link
    frontAxleGroup.add(createStrut(
      THREE,
      [side * 0.34, -0.04, 0.0],
      [side * 0.74, -0.02, 0.0],
      0.045,
      0.075,
      chassisSteelMat,
      false
    ));
  }

  const wheelPivotFL = new THREE.Group();
  wheelPivotFL.position.set(TRACK_HALF, 0, 0);
  frontAxleGroup.add(wheelPivotFL);

  const wheelPivotFR = new THREE.Group();
  wheelPivotFR.position.set(-TRACK_HALF, 0, 0);
  frontAxleGroup.add(wheelPivotFR);

  // Sculpted 2-piece front brake calipers attached to steering knuckles (turn w/ steerAngle)
  for (const [pivot, side] of [[wheelPivotFL, 1], [wheelPivotFR, -1]]) {
    const caliperBody = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.125, 0.088), caliperMat);
    caliperBody.position.set(-side * 0.024, 0.035, -0.14);
    pivot.add(caliperBody);

    const caliperBridge = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.056, 0.046), caliperMat);
    caliperBridge.position.set(-side * 0.020, 0.035, -0.155);
    pivot.add(caliperBridge);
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

    // Rear disc brake caliper tucked cleanly inside wheel barrel
    const rearCaliper = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.11, 0.08), caliperMat);
    rearCaliper.position.set(side * (TRACK_HALF - 0.024), 0.03, 0.135);
    rearAxleGroup.add(rearCaliper);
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
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.14, 5.45), chassisSteelMat);
    rail.position.set(side * 0.455, 0.44, 0.05);
    frameGroup.add(rail);
    frameRails.push(rail);
  }

  const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 0.70), chassisSteelMat);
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

  // Sculpted contoured front fender outerX(z, y): shared bodySideX(y) + muscular wheel-arch blister + gentle nose wrap!
  const frontFenderOuterX = (z, y) => {
    let x = bodySideX(y);
    // Subtle muscular fender-arch flare blister hugging the circular wheel arch
    const dArch = Math.hypot(z - FRONT_AXLE_Z, y - WHEEL_ARCH_Y);
    if (dArch >= WHEEL_ARCH_R - 0.015 && dArch < WHEEL_ARCH_R + 0.16) {
      const u = clamp((dArch - WHEEL_ARCH_R) / 0.16, 0, 1);
      x += Math.sin(u * Math.PI) * 0.016;
    }
    // Aerodynamic front nose corner wrap-in meeting the wrapped headlight glass
    if (z > 2.50) {
      const nt = clamp((z - 2.50) / 0.29, 0, 1);
      x -= nt * nt * 0.020;
    }
    // Subtle crisp 3mm bevel roll-in at door shutline (z=1.328)
    if (z < 1.355) {
      const dt = clamp((1.355 - z) / 0.027, 0, 1);
      x -= dt * dt * 0.004;
    }
    return x;
  };

  const frontFenderZSamples = buildArchZSamples(1.328, 2.788, FRONT_AXLE_Z, WHEEL_ARCH_R, 24);
  const frontFenderYBot = (z) => {
    const baseBot = z > FRONT_AXLE_Z ? 0.585 : 0.500;
    const dz = z - FRONT_AXLE_Z;
    if (Math.abs(dz) < WHEEL_ARCH_R) {
      const yArch = WHEEL_ARCH_Y + Math.sqrt(Math.max(0, WHEEL_ARCH_R * WHEEL_ARCH_R - dz * dz));
      return Math.max(baseBot, yArch);
    }
    return baseBot;
  };
  const frontFenderYTop = (z) => {
    if (z <= 2.66) {
      const t = clamp((z - 1.328) / (2.66 - 1.328), 0, 1);
      return 1.310 - t * 0.052;
    }
    const nt = clamp((z - 2.66) / (2.788 - 2.66), 0, 1);
    return 1.258 - nt * nt * 0.036;
  };

  for (const side of [1, -1]) {
    // Contoured sculpted front fender (outer bodySideX(y) w/ shoulder crease & arch blister, inner x=0.810!)
    const fenderGeom = createContouredBodyPanelGeometry(THREE, {
      zSamples: frontFenderZSamples,
      yBotFn: frontFenderYBot,
      yTopFn: frontFenderYTop,
      outerXFn: frontFenderOuterX,
      innerX: 0.810,
      side,
      ny: 16
    });
    const fender = new THREE.Mesh(fenderGeom, paintMat);
    fender.castShadow = true;
    fender.receiveShadow = true;
    frontClipGroup.add(fender);

    frontClipGroup.add(createSculptedWheelArchFlare(
      THREE, FRONT_AXLE_Z, WHEEL_ARCH_Y, WHEEL_ARCH_R, flareMat, side, frontFenderOuterX
    ));
    frontClipGroup.add(createWheelWellLiner(THREE, FRONT_AXLE_Z, WHEEL_ARCH_Y, WHEEL_ARCH_R, wheelLinerMat, side));

    // Contoured front fender lower beltline accent molding (behind front wheel arch)
    frontClipGroup.add(createHorizontalContouredStrip(THREE, 1.335, 1.465, 0.72, 0.028, 0.012, matteBlackMat, side, 2));

    // Classic 12th-gen F-150 XL 3D-backed front fender emblem conforming to sculpted flank
    const badgeX = frontFenderOuterX(1.48, 1.11);
    const badgeBack = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.082, 0.236), chromeMat);
    badgeBack.position.set(side * (badgeX + 0.003), 1.11, 1.48);
    frontClipGroup.add(badgeBack);

    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.242, 0.086), f150BadgeMat);
    badge.position.set(side * (badgeX + 0.0095), 1.11, 1.48);
    badge.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    frontClipGroup.add(badge);

    // Conformal curved recessed dark hood-to-fender shutline backing channel (tucked 11mm BELOW fender/hood top -> ZERO z-fighting!)
    {
      const steps = 18;
      const z0 = 1.336;
      const z1 = 2.776;
      const xIn = side * 0.799;
      const xOut = side * 0.813;
      const posArr = [];
      const idxArr = [];
      for (let i = 0; i <= steps; i++) {
        const z = z0 + ((z1 - z0) * i) / steps;
        const y = frontFenderYTop(z) - 0.011;
        posArr.push(xIn, y, z, xOut, y, z);
      }
      for (let i = 0; i < steps; i++) {
        const a0 = i * 2;
        const b0 = a0 + 1;
        const a1 = (i + 1) * 2;
        const b1 = a1 + 1;
        if (side > 0) {
          idxArr.push(a0, a1, b1, a0, b1, b0);
        } else {
          idxArr.push(a0, b1, a1, a0, b0, b1);
        }
      }
      const gapGeom = new THREE.BufferGeometry();
      gapGeom.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      gapGeom.setIndex(idxArr);
      gapGeom.computeVertexNormals();
      const hoodGapStrip = new THREE.Mesh(gapGeom, seamShadowMat);
      hoodGapStrip.castShadow = false;
      hoodGapStrip.receiveShadow = true;
      frontClipGroup.add(hoodGapStrip);
    }
  }

  // Hollow recessed engine bay compartment (x: -0.78..+0.78, y: 0.56..1.28, z: +1.12..+2.68)
  // kept 100% OPEN for @engine-bay-artist's 5.4L Triton V8 3V! Only a low under-belly splash pan
  // sits underneath at y = 0.48 so low angles never look hollow while never intersecting the V8!
  const underEnginePan = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.035, 1.38), chassisSteelMat);
  underEnginePan.position.set(0, 0.48, 1.98);
  frontClipGroup.add(underEnginePan);

  // Inner fender apron ledges outside x = ±0.795 framing the open engine compartment cleanly
  for (const side of [1, -1]) {
    const apronLip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 1.34), matteBlackMat);
    apronLip.position.set(side * 0.805, 1.248, 2.02);
    apronLip.rotation.x = 0.042;
    frontClipGroup.add(apronLip);
  }

  // ---- Hinged Double-Curved Sculpted Vermilion Red Power-Dome Hood (0° ↔ 48° on twin struts!) ----
  const HOOD_HINGE_Y = 1.302;
  const HOOD_HINGE_Z = 1.325;
  const HOOD_OPEN_ANGLE = -(48 * Math.PI) / 180; // Negative X-rotation lifts +Z nose cleanly upward!

  const hoodPivot = new THREE.Group();
  hoodPivot.name = 'HingedHoodPivot';
  hoodPivot.position.set(0, HOOD_HINGE_Y, HOOD_HINGE_Z);
  frontClipGroup.add(hoodPivot);

  // Single continuous double-curved sculpted automotive power-dome hood shell (zero boxy steps!)
  const sculptedHoodGeom = createSculptedHoodGeometry(THREE, HOOD_HINGE_Y, HOOD_HINGE_Z);
  const sculptedHood = new THREE.Mesh(sculptedHoodGeom, paintMat);
  sculptedHood.name = 'SculptedPowerDomeHood';
  sculptedHood.castShadow = true;
  sculptedHood.receiveShadow = true;
  hoodPivot.add(sculptedHood);

  // Stamped inner hood structural reinforcement ribs + molded fiberglass sound-insulation blanket (visible when open!)
  const hoodLinerPad = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.016, 1.10), rubberSealMat);
  hoodLinerPad.position.set(0, -0.066, 0.70);
  hoodLinerPad.rotation.x = 0.042;
  hoodPivot.add(hoodLinerPad);

  for (const side of [1, -1]) {
    hoodPivot.add(createStrut(
      THREE,
      [side * 0.66, -0.052, 0.14],
      [-side * 0.62, -0.094, 1.24],
      0.038,
      0.014,
      paintMat,
      false
    ));
  }

  const hoodLatchLoop = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 8, 16), chromeMat);
  hoodLatchLoop.rotation.y = Math.PI / 2;
  hoodLatchLoop.position.set(0, -0.098, 1.375);
  hoodPivot.add(hoodLatchLoop);

  // Twin dynamically telescoping hydraulic hood-prop struts (anchor on inner fenders -> underside of hood!)
  const hoodStruts = [];
  const strutCylGeom = new THREE.CylinderGeometry(0.011, 0.011, 1.0, 10);
  const strutRodGeom = new THREE.CylinderGeometry(0.0055, 0.0055, 1.0, 10);
  for (const side of [1, -1]) {
    const baseAnchor = new THREE.Vector3(side * 0.79, 1.16, 1.98);
    const hoodAttachLocal = new THREE.Vector3(side * 0.75, -0.052, 0.62);

    const cyl = new THREE.Mesh(strutCylGeom, matteBlackMat);
    const rod = new THREE.Mesh(strutRodGeom, chromeMat);
    cyl.visible = false;
    rod.visible = false;
    frontClipGroup.add(cyl);
    frontClipGroup.add(rod);
    hoodStruts.push({ baseAnchor, hoodAttachLocal, cyl, rod });
  }

  // Matte-black windshield cowl vent panel & twin articulated wipers (strictly behind hood hinge!)
  const cowlPanel = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.044, 0.08), matteBlackMat);
  cowlPanel.position.set(0, 1.298, 1.298);
  frontClipGroup.add(cowlPanel);

  for (const wx of [0.36, -0.26]) {
    const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.016, 0.020), rubberSealMat);
    wiperArm.position.set(wx, 1.328, 1.292);
    wiperArm.rotation.z = -0.075;
    wiperArm.rotation.y = 0.06;
    frontClipGroup.add(wiperArm);
  }

  // ---- Iconic 2009 F-150 Sculpted Beveled Trapezoidal 3-Bar Grille + Honeycomb + Domed Ford Oval ----
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 0.97, 2.775);
  frontClipGroup.add(grilleGroup);

  // Single-piece chamfered/beveled trapezoidal surround frame (ExtrudeGeometry w/ punched inner aperture!)
  const grilleOuterShape = createTrapezoidShape(THREE, 1.21, 1.09, 0.466, 0.040);
  grilleOuterShape.holes.push(createTrapezoidHolePath(THREE, 1.055, 0.955, 0.342, 0.028));
  const grilleSurroundGeom = new THREE.ExtrudeGeometry(grilleOuterShape, {
    depth: 0.064,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 4,
    curveSegments: 16
  });
  const grilleSurround = new THREE.Mesh(grilleSurroundGeom, grilleMat);
  grilleSurround.position.set(0, 0.005, -0.022);
  grilleSurround.castShadow = true;
  grilleSurround.receiveShadow = true;
  grilleGroup.add(grilleSurround);

  // Deep dark inner radiator cavity housing box behind grille surround so side angles never leak light
  const grilleCavity = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.40, 0.08), seamShadowMat);
  grilleCavity.position.set(0, 0.005, -0.062);
  grilleGroup.add(grilleCavity);

  // Recessed normal-mapped honeycomb radiator mesh backing behind the 3 bold horizontal bars
  const grilleBacking = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.37), honeycombMat);
  grilleBacking.position.set(0, 0.005, -0.018);
  grilleGroup.add(grilleBacking);

  // THE 3 SCULPTED AERODYNAMIC HORIZONTAL BARS (chamfered extruded airfoil profiles + satin/chrome accent ribs!)
  const buildSculptedBar = (w, h, d, yPos, accentScale = 0.36) => {
    const barProfile = new THREE.Shape();
    const hh = h * 0.5;
    barProfile.moveTo(-d * 0.5, -hh);
    barProfile.lineTo(d * 0.25, -hh);
    barProfile.quadraticCurveTo(d * 0.52, -hh * 0.72, d * 0.52, 0);
    barProfile.quadraticCurveTo(d * 0.52, hh * 0.72, d * 0.25, hh);
    barProfile.lineTo(-d * 0.5, hh);
    barProfile.closePath();

    const gBar = new THREE.ExtrudeGeometry(barProfile, {
      depth: w,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.005,
      bevelSegments: 3
    });
    gBar.rotateY(Math.PI / 2);
    gBar.translate(-w * 0.5, 0, 0);
    const barMesh = new THREE.Mesh(gBar, grilleMat);
    barMesh.position.set(0, yPos, 0.022);
    barMesh.castShadow = true;
    barMesh.receiveShadow = true;
    grilleGroup.add(barMesh);

    // Crisp recessed satin-chrome leading-edge accent trim strip catching sunlight across each bar!
    const trimGeom = new THREE.BoxGeometry(w - 0.03, h * accentScale, 0.012);
    const trimMesh = new THREE.Mesh(trimGeom, grilleBarAccentMat);
    trimMesh.position.set(0, yPos, 0.022 + d * 0.52);
    grilleGroup.add(trimMesh);
  };

  buildSculptedBar(1.04, 0.044, 0.068, 0.114, 0.34); // Top horizontal bar
  buildSculptedBar(1.02, 0.068, 0.076, 0.005, 0.28); // Bold center bar cradling Ford Blue Oval
  buildSculptedBar(0.99, 0.044, 0.068, -0.104, 0.34); // Bottom horizontal bar

  // Authentic 2009 F-150 twin vertical strut dividers framing outer ends of the 3 horizontal bars
  for (const side of [1, -1]) {
    const vDiv = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.35, 0.048), grilleMat);
    vDiv.position.set(side * 0.425, 0.005, 0.012);
    vDiv.rotation.z = -side * 0.11;
    grilleGroup.add(vDiv);
  }

  // Authentic 3D-Domed Chrome-Framed Ford Blue Oval Badge
  const ovalPlinthShape = new THREE.Shape();
  ovalPlinthShape.absellipse(0, 0, 0.136, 0.062, 0, Math.PI * 2, false, 0);
  const ovalPlinthGeom = new THREE.ExtrudeGeometry(ovalPlinthShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 3,
    curveSegments: 28
  });
  const grilleOvalPlinth = new THREE.Mesh(ovalPlinthGeom, grilleMat);
  grilleOvalPlinth.position.set(0, 0.005, 0.042);
  grilleGroup.add(grilleOvalPlinth);

  const grilleOvalFrameGeom = new THREE.TorusGeometry(0.118, 0.0105, 10, 32);
  grilleOvalFrameGeom.scale(1.12, 0.48, 0.90);
  const grilleOvalFrame = new THREE.Mesh(grilleOvalFrameGeom, chromeMat);
  grilleOvalFrame.position.set(0, 0.005, 0.071);
  grilleGroup.add(grilleOvalFrame);

  // Subtle curved 3D oval enamel dome (instead of flat plane!)
  const grilleOvalFaceGeom = new THREE.PlaneGeometry(0.248, 0.114, 10, 6);
  const gOvalPos = grilleOvalFaceGeom.attributes.position;
  for (let i = 0; i < gOvalPos.count; i++) {
    const ox = gOvalPos.getX(i) / 0.124;
    const oy = gOvalPos.getY(i) / 0.057;
    const r2 = Math.min(1, ox * ox + oy * oy);
    gOvalPos.setZ(i, (1 - r2) * 0.012);
  }
  grilleOvalFaceGeom.computeVertexNormals();
  const grilleOvalFace = new THREE.Mesh(grilleOvalFaceGeom, fordOvalMat);
  grilleOvalFace.position.set(0, 0.005, 0.073);
  grilleGroup.add(grilleOvalFace);

  // ---- Deep Recessed Multi-Chamber 2009 Projector Headlights (Parabolic Bowls + Amber DRL + Curved Glass) ----
  // Shared concave parabolic chrome reflector bowl (LatheGeometry opening toward +Z!)
  const upperBowlPts = [
    new THREE.Vector2(0.016, -0.056),
    new THREE.Vector2(0.042, -0.048),
    new THREE.Vector2(0.068, -0.030),
    new THREE.Vector2(0.086, -0.006),
    new THREE.Vector2(0.092, 0.008)
  ];
  const upperParabolicBowlGeom = new THREE.LatheGeometry(upperBowlPts, 28);
  upperParabolicBowlGeom.rotateX(Math.PI / 2);

  // Stepped chrome projector shroud collar + crystal convex glass projector optic dome
  const projShroudPts = [
    new THREE.Vector2(0.036, 0.018),
    new THREE.Vector2(0.048, 0.014),
    new THREE.Vector2(0.058, 0.002),
    new THREE.Vector2(0.066, -0.018)
  ];
  const projShroudGeom = new THREE.LatheGeometry(projShroudPts, 24);
  projShroudGeom.rotateX(Math.PI / 2);

  const projDomeGeom = new THREE.SphereGeometry(0.036, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  projDomeGeom.rotateX(Math.PI / 2);

  // Lower stacked turn/DRL recessed parabolic bowl
  const lowerBowlPts = [
    new THREE.Vector2(0.012, -0.038),
    new THREE.Vector2(0.034, -0.028),
    new THREE.Vector2(0.054, -0.008),
    new THREE.Vector2(0.060, 0.004)
  ];
  const lowerParabolicBowlGeom = new THREE.LatheGeometry(lowerBowlPts, 24);
  lowerParabolicBowlGeom.rotateX(Math.PI / 2);

  const hlBulbDotGeom = new THREE.SphereGeometry(0.024, 14, 10);
  const hlLowDotGeom = new THREE.SphereGeometry(0.019, 12, 8);

  // Sculpted rounded outer headlight housing shell (ExtrudeGeometry w/ smooth corner bevels!)
  const hlOuterFrameShape = createRoundedRectShape(THREE, 0.398, 0.382, 0.032);
  const hlOuterFrameGeom = new THREE.ExtrudeGeometry(hlOuterFrameShape, {
    depth: 0.135,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 3
  });

  const hlReflectorBackShape = createRoundedRectShape(THREE, 0.280, 0.354, 0.022);
  const hlReflectorBackGeom = new THREE.ExtrudeGeometry(hlReflectorBackShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2
  });

  for (const side of [1, -1]) {
    const hlGroup = new THREE.Group();
    frontClipGroup.add(hlGroup);

    // Sculpted dark recessed weather-sealed headlight bucket housing
    const hlHousing = new THREE.Mesh(hlOuterFrameGeom, rubberSealMat);
    hlHousing.position.set(side * 0.790, 0.972, 2.635);
    hlGroup.add(hlHousing);

    // Deep recessed optical reflector backplate (respects chrome vs black headlightStyle!)
    const hlMain = new THREE.Mesh(hlReflectorBackGeom, headlightMat);
    hlMain.position.set(side * 0.735, 0.972, 2.695);
    hlGroup.add(hlMain);

    // Internal horizontal chrome optical shelf separating upper projector & lower DRL chambers
    const hlShelf = new THREE.Mesh(new THREE.BoxGeometry(0.268, 0.014, 0.072), reflectorChromeMat);
    hlShelf.position.set(side * 0.735, 0.935, 2.742);
    hlGroup.add(hlShelf);

    // Upper Main Chamber: deep 3D concave chrome parabolic reflector bowl + projector shroud + crystal optic dome!
    const upperBowl = new THREE.Mesh(upperParabolicBowlGeom, reflectorChromeMat);
    upperBowl.position.set(side * 0.736, 1.045, 2.758);
    hlGroup.add(upperBowl);

    const upperShroud = new THREE.Mesh(projShroudGeom, chromeMat);
    upperShroud.position.set(side * 0.736, 1.045, 2.752);
    hlGroup.add(upperShroud);

    const upperBulbCore = new THREE.Mesh(hlBulbDotGeom, headlightBulbMat);
    upperBulbCore.position.set(side * 0.736, 1.045, 2.748);
    hlGroup.add(upperBulbCore);

    const upperProjLens = new THREE.Mesh(projDomeGeom, projectorLensMat);
    upperProjLens.position.set(side * 0.736, 1.045, 2.756);
    hlGroup.add(upperProjLens);

    // Lower Stacked Chamber: recessed 3D oval parabolic chrome reflector bowl + glowing warm bulb
    const lowerBowl = new THREE.Mesh(lowerParabolicBowlGeom, reflectorChromeMat);
    lowerBowl.scale.set(1.42, 0.74, 1.0);
    lowerBowl.position.set(side * 0.736, 0.866, 2.758);
    hlGroup.add(lowerBowl);

    const lowerBulb = new THREE.Mesh(hlLowDotGeom, headlightBulbMat);
    lowerBulb.scale.set(1.22, 0.82, 0.70);
    lowerBulb.position.set(side * 0.736, 0.866, 2.748);
    hlGroup.add(lowerBulb);

    // Outboard Amber Corner DRL / Turn-Signal Prism Housing wrapping smoothly around fender corner!
    const hlAmberFront = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.340, 0.135), headlightAmberMat);
    hlAmberFront.position.set(side * 0.922, 0.972, 2.705);
    hlGroup.add(hlAmberFront);

    const hlAmberWrap = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.324, 0.175), headlightAmberMat);
    hlAmberWrap.position.set(side * 0.974, 0.972, 2.668);
    hlGroup.add(hlAmberWrap);

    // Crisp glowing amber LED DRL/turn accent light-pipe bars inside corner chamber (reads brilliantly day & night!)
    const amberDrlStrip = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.305, 0.022), amberDrlMat);
    amberDrlStrip.position.set(side * 0.946, 0.972, 2.764);
    hlGroup.add(amberDrlStrip);

    const amberDrlLower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.016), amberDrlMat);
    amberDrlLower.position.set(side * 0.76, 0.806, 2.770);
    hlGroup.add(amberDrlLower);

    // Curved Glossy Polycarbonate Outer Glass Lens Canopy (MeshPhysicalMaterial clearcoat!)
    const hlGlassCover = new THREE.Mesh(
      createCurvedHeadlightLensGeometry(THREE, side, 0.396, 0.372, 12, 6),
      crystalLensCoverMat
    );
    hlGlassCover.position.set(side * 0.788, 0.972, 2.788);
    hlGroup.add(hlGlassCover);

    // Sculpted body-colored lower headlight filler trim bridging seamlessly to front bumper
    const hlFiller = new THREE.Mesh(new THREE.BoxGeometry(0.388, 0.068, 0.125), paintMat);
    hlFiller.position.set(side * 0.784, 0.752, 2.728);
    hlGroup.add(hlFiller);
  }

  // ---- Sculpted Swept-Wrap Steel Front Bumper, Lower Honeycomb Intake, Fog Pockets & 4x4 Tow Hooks ----
  const frontBumperGroup = new THREE.Group();
  frontClipGroup.add(frontBumperGroup);

  // Top-down curved V-sweep bumper bar extruded vertically w/ generous top & bottom automotive bevels!
  const fBumperPlan = new THREE.Shape();
  fBumperPlan.moveTo(-0.985, -0.05);
  fBumperPlan.quadraticCurveTo(-0.995, 0.12, -0.84, 0.175);
  fBumperPlan.quadraticCurveTo(0, 0.245, 0.84, 0.175);
  fBumperPlan.quadraticCurveTo(0.995, 0.12, 0.985, -0.05);
  fBumperPlan.lineTo(0.86, -0.06);
  fBumperPlan.lineTo(-0.86, -0.06);
  fBumperPlan.closePath();

  const fBumperGeom = new THREE.ExtrudeGeometry(fBumperPlan, {
    depth: 0.218,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 3,
    curveSegments: 16
  });
  fBumperGeom.rotateX(-Math.PI / 2); // Shape X -> X, Shape Y -> +Z, Depth -> +Y!
  const fBumperMain = new THREE.Mesh(fBumperGeom, bumperMat);
  fBumperMain.position.set(0, 0.495, 2.735);
  fBumperMain.castShadow = true;
  fBumperMain.receiveShadow = true;
  frontBumperGroup.add(fBumperMain);

  // Molded contoured upper bumper step pad trim conforming to front bumper sweep
  const fBumperTopGeom = new THREE.ExtrudeGeometry(fBumperPlan, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 16
  });
  fBumperTopGeom.rotateX(-Math.PI / 2);
  const fBumperTopTrim = new THREE.Mesh(fBumperTopGeom, darkGrayTrimMat);
  fBumperTopTrim.position.set(0, 0.718, 2.725);
  frontBumperGroup.add(fBumperTopTrim);

  // Recessed center intercooler air-intake opening w/ honeycomb grille mesh & dark bevel frame
  const bumperIntakeFrame = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.146, 0.044), rubberSealMat);
  bumperIntakeFrame.position.set(0, 0.598, 2.942);
  frontBumperGroup.add(bumperIntakeFrame);

  const bumperIntakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.118), honeycombMat);
  bumperIntakeMesh.position.set(0, 0.598, 2.966);
  frontBumperGroup.add(bumperIntakeMesh);

  for (const side of [1, -1]) {
    // Beveled sculpted front bumper pad inserts flanking center intercooler opening
    const padShape = createRoundedRectShape(THREE, 0.34, 0.148, 0.022);
    const padGeom = new THREE.ExtrudeGeometry(padShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.008,
      bevelSegments: 2
    });
    const pad = new THREE.Mesh(padGeom, darkGrayTrimMat);
    pad.position.set(side * 0.54, 0.598, 2.936);
    pad.rotation.y = -side * 0.06;
    frontBumperGroup.add(pad);

    // Deep recessed outer fog-lamp housing + chrome reflector bezel ring!
    const fogPocket = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.032, 18), rubberSealMat);
    fogPocket.rotation.x = Math.PI / 2;
    fogPocket.position.set(side * 0.805, 0.596, 2.918);
    fogPocket.rotation.z = side * 0.14;
    frontBumperGroup.add(fogPocket);

    const fogRing = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.006, 8, 20), chromeMat);
    fogRing.position.set(side * 0.808, 0.596, 2.936);
    fogRing.rotation.y = -side * 0.16;
    frontBumperGroup.add(fogRing);
  }

  // Swept lower aerodynamic matte-black chin air dam / valance
  const fValanceGeom = new THREE.ExtrudeGeometry(fBumperPlan, {
    depth: 0.095,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 14
  });
  fValanceGeom.rotateX(-Math.PI / 2);
  const frontValance = new THREE.Mesh(fValanceGeom, matteBlackMat);
  frontValance.scale.set(0.95, 1.0, 0.84);
  frontValance.position.set(0, 0.392, 2.715);
  frontClipGroup.add(frontValance);

  // Dual Forged-Steel 4x4 Front Tow Hooks
  for (const side of [1, -1]) {
    const hookLoop = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.017, 10, 18), chassisSteelMat);
    hookLoop.rotation.x = Math.PI / 2;
    hookLoop.scale.set(0.85, 1.35, 1.0);
    hookLoop.position.set(side * 0.42, 0.435, 2.905);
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
  // 2C. SUPERCAB BODY, BELTLINE TRIM, WINDOW SEALS, MIRRORS & EXTERIOR CAB GLASS
  // ============================================================================
  const cabGroup = new THREE.Group();
  bodyOrigin.add(cabGroup);

  // Sculpted contoured SuperCab flanks sharing bodySideX(y) w/ crisp upper shoulder crease & lower rocker tuck!
  // Lean inner face at x = ±0.905 stays 100% clear of cab-interior.js!
  const cabZSamples = [
    CAB_BACK_Z - 0.012, -0.30, -0.10, 0.145, 0.160, 0.175, 0.36, 0.58,
    0.78, 0.855, 0.93, 1.05, 1.18, 1.295, 1.320
  ];
  const cabYTop = (z) => {
    if (z >= 0.93) return 1.245;
    if (z >= 0.78) {
      const t = (0.93 - z) / 0.15;
      return 1.245 + t * 0.065;
    }
    return 1.310;
  };
  const cabOuterX = (z, y) => {
    let x = bodySideX(y);
    // Subtle crisp 3mm bevel roll-in along front/rear cab edges & mid B-pillar door shutline!
    const dMid = Math.abs(z - 0.160);
    if (dMid < 0.018) {
      x -= (1 - dMid / 0.018) * 0.0032;
    }
    if (z > 1.295) {
      const ft = clamp((z - 1.295) / 0.025, 0, 1);
      x -= ft * ft * 0.004;
    } else if (z < CAB_BACK_Z + 0.014) {
      const rt = clamp((CAB_BACK_Z + 0.014 - z) / 0.026, 0, 1);
      x -= rt * rt * 0.004;
    }
    return x;
  };

  // Shared beveled aerodynamic mirror shell geometry (ExtrudeGeometry rounded housing!)
  const mirrorHeadShape = createRoundedRectShape(THREE, 0.188, 0.172, 0.032);
  const mirrorHeadGeom = new THREE.ExtrudeGeometry(mirrorHeadShape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.016,
    bevelSegments: 4
  });

  // Aerodynamic triangular sail-mount base shape
  const sailShape = new THREE.Shape();
  sailShape.moveTo(-0.075, -0.075);
  sailShape.lineTo(0.088, -0.075);
  sailShape.quadraticCurveTo(0.068, 0.04, -0.065, 0.095);
  sailShape.quadraticCurveTo(-0.085, 0.04, -0.075, -0.075);
  const sailGeom = new THREE.ExtrudeGeometry(sailShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2
  });
  sailGeom.rotateY(Math.PI / 2);

  // Streamlined airfoil-section mirror arm profile
  const mirrorArmShape = new THREE.Shape();
  mirrorArmShape.moveTo(-0.024, 0);
  mirrorArmShape.quadraticCurveTo(-0.010, 0.013, 0.022, 0.009);
  mirrorArmShape.quadraticCurveTo(0.028, 0, 0.022, -0.009);
  mirrorArmShape.quadraticCurveTo(-0.010, -0.013, -0.024, 0);
  const mirrorArmGeom = new THREE.ExtrudeGeometry(mirrorArmShape, {
    depth: 0.155,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2
  });
  mirrorArmGeom.rotateY(Math.PI / 2);

  for (const side of [1, -1]) {
    const cabFlankGeom = createContouredBodyPanelGeometry(THREE, {
      zSamples: cabZSamples,
      yBotFn: () => 0.500,
      yTopFn: cabYTop,
      outerXFn: cabOuterX,
      innerX: 0.905,
      side,
      ny: 16
    });
    const cabFlank = new THREE.Mesh(cabFlankGeom, paintMat);
    cabFlank.castShadow = true;
    cabFlank.receiveShadow = true;
    cabGroup.add(cabFlank);

    // Clean rugged matte-black lower rocker sill conforming to tucked rocker contour
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.056, 1.77), matteBlackMat);
    rocker.position.set(side * (bodySideX(0.515) - 0.006), 0.508, 0.43);
    cabGroup.add(rocker);

    // Contoured beveled side body protective molding flush along front & SuperCab half-door
    cabGroup.add(createHorizontalContouredStrip(THREE, -0.42, 1.29, 0.72, 0.028, 0.012, matteBlackMat, side, 6));

    // Clean rubber beltline window sill weatherstrips (front dipped sill + rear SuperCab sill)
    const sillX = bodySideX(1.27) - 0.010;
    const frontSillLower = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.36), rubberSealMat);
    frontSillLower.position.set(side * sillX, 1.252, 1.11);
    cabGroup.add(frontSillLower);

    const frontSillRamp = createStrut(
      THREE,
      [side * sillX, 1.252, 0.935],
      [side * sillX, 1.314, 0.78],
      0.026,
      0.024,
      rubberSealMat,
      false
    );
    cabGroup.add(frontSillRamp);

    const mainSillStrip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 1.20), rubberSealMat);
    mainSillStrip.position.set(side * sillX, 1.314, 0.18);
    cabGroup.add(mainSillStrip);

    // Crisp contoured dark stamped panel shutline seams conforming to curved bodySideX(y)!
    // 1) Front fender-to-door vertical shutline
    cabGroup.add(createPanelSeamStrip(THREE, 1.324, 0.512, 1.242, 14, 0.011, seamShadowMat, side, cabOuterX, 0.0032));
    // 2) Front full-door to SuperCab rear half-door vertical shutline
    cabGroup.add(createPanelSeamStrip(THREE, 0.160, 0.512, 1.304, 14, 0.011, seamShadowMat, side, cabOuterX, 0.0034));
    // 3) SuperCab rear half-door vertical shutline along cab-bed junction
    cabGroup.add(createPanelSeamStrip(THREE, CAB_BACK_Z - 0.008, 0.512, 1.304, 14, 0.012, seamShadowMat, side, cabOuterX, 0.0032));
    // 4) Horizontal lower door-sill shutline gap above rocker trim
    cabGroup.add(createHorizontalContouredStrip(THREE, -0.44, 1.31, 0.548, 0.008, 0.0035, seamShadowMat, side, 4));

    // Refined Recessed Matte-Black XL Exterior Door Handle seated cleanly on curved shoulder!
    const hX = cabOuterX(0.34, 1.15);
    const handleBezel = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.114, 0.216), matteBlackMat);
    handleBezel.position.set(side * (hX + 0.002), 1.15, 0.34);
    cabGroup.add(handleBezel);

    const handlePocket = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.068, 0.148), rubberSealMat);
    handlePocket.position.set(side * (hX + 0.007), 1.148, 0.34);
    cabGroup.add(handlePocket);

    const handlePull = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.032, 0.164), darkGrayTrimMat);
    handlePull.position.set(side * (hX + 0.019), 1.160, 0.34);
    cabGroup.add(handlePull);

    const keyLock = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.010, 12), chromeMat);
    keyLock.rotation.z = Math.PI / 2;
    keyLock.position.set(side * (hX + 0.010), 1.112, 0.27);
    cabGroup.add(keyLock);

    // Sculpted Aerodynamic Side Mirrors (sail mount + twin airfoil arms + beveled housing + amber LED strip + clearcoat glass!)
    const mirrorGroup = new THREE.Group();
    mirrorGroup.position.set(side * 0.968, 1.31, 1.115);
    cabGroup.add(mirrorGroup);

    const sailMount = new THREE.Mesh(sailGeom, matteBlackMat);
    sailMount.position.set(side > 0 ? -0.012 : -0.012, 0.015, 0.018);
    mirrorGroup.add(sailMount);

    // Twin streamlined airfoil-profiled mirror arms w/ folding knuckle collars
    for (const [ay, az, tiltZ] of [[-0.034, -0.012, 0.04], [0.046, -0.008, -0.06]]) {
      const arm = new THREE.Mesh(mirrorArmGeom, matteBlackMat);
      arm.position.set(side > 0 ? 0.005 : -0.160, ay, az);
      arm.rotation.y = side * -0.18;
      arm.rotation.z = side * tiltZ;
      arm.castShadow = true;
      mirrorGroup.add(arm);

      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.032, 10), darkGrayTrimMat);
      knuckle.position.set(side * 0.058, ay, az - 0.010);
      mirrorGroup.add(knuckle);
    }

    // Beveled aerodynamic mirror head assembly (swept gently backward for realistic aerodynamics!)
    const mHeadPivot = new THREE.Group();
    mHeadPivot.position.set(side * 0.192, 0.042, -0.048);
    mHeadPivot.rotation.y = side * -0.12;
    mirrorGroup.add(mHeadPivot);

    const mHead = new THREE.Mesh(mirrorHeadGeom, matteBlackMat);
    mHead.position.set(0, 0, -0.022);
    mHead.castShadow = true;
    mHead.receiveShadow = true;
    mHeadPivot.add(mHead);

    // Recessed inner dark mirror bezel framing the reflective mirror glass
    const mBezelInset = new THREE.Mesh(new THREE.BoxGeometry(0.194, 0.176, 0.014), rubberSealMat);
    mBezelInset.position.set(0, 0, -0.040);
    mHeadPivot.add(mBezelInset);

    // High-reflectivity physical clearcoat main mirror glass
    const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.182, 0.164), mirrorGlassMat);
    mGlass.position.set(0, 0, -0.0485);
    mGlass.rotation.y = Math.PI;
    mHeadPivot.add(mGlass);

    // Convex lower-outer blind-spot spotter mirror inset + clean divider strip
    const spotterLine = new THREE.Mesh(new THREE.BoxGeometry(0.180, 0.005, 0.004), rubberSealMat);
    spotterLine.position.set(0, -0.044, -0.0495);
    mHeadPivot.add(spotterLine);

    const spotterInset = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.046), mirrorGlassMat);
    spotterInset.position.set(side * 0.050, -0.056, -0.050);
    spotterInset.rotation.y = Math.PI - side * 0.10;
    mHeadPivot.add(spotterInset);

    // Integrated glowing Amber LED turn-signal strip wrapped cleanly across outer forward mirror edge!
    const signalStrip = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.016, 0.014), amberDrlMat);
    signalStrip.position.set(side * 0.016, -0.010, 0.048);
    mHeadPivot.add(signalStrip);

    const signalWrap = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.052), amberDrlMat);
    signalWrap.position.set(side * 0.104, -0.010, 0.020);
    mHeadPivot.add(signalWrap);
  }

  // Cab floor pan (top at y = 0.60, clear below in-cab floor y = 0.65; ends cleanly at firewall z = 1.15)
  const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 1.60), matteBlackMat);
  cabFloor.position.set(0, 0.56, 0.35);
  cabGroup.add(cabFloor);

  const cabBackLower = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.81, 0.05), paintMat);
  cabBackLower.position.set(0, 0.905, CAB_BACK_Z + 0.025);
  cabBackLower.castShadow = true;
  cabBackLower.receiveShadow = true;
  cabGroup.add(cabBackLower);

  // Recessed matte-black cab-to-bed shadow baffle (eliminates daylight bleed through cab-bed gap!)
  const cabBedShadowBaffle = new THREE.Mesh(new THREE.BoxGeometry(1.93, 0.79, 0.095), seamShadowMat);
  cabBedShadowBaffle.position.set(0, 0.905, -0.482);
  cabGroup.add(cabBedShadowBaffle);

  // ---- Sculpted Double-Curved Crowned SuperCab Roof, Greenhouse Pillars & Rubber Drip Rails ----
  const ROOF_FRONT_Z = 0.72;
  const ROOF_REAR_Z = -0.40;
  const ROOF_Y = 1.945;
  const ROOF_HALF_W = 0.805;

  const sculptedRoof = new THREE.Mesh(
    createSculptedRoofGeometry(THREE, ROOF_FRONT_Z, ROOF_REAR_Z, ROOF_Y, ROOF_HALF_W),
    paintMat
  );
  sculptedRoof.name = 'SculptedCrownedRoof';
  sculptedRoof.castShadow = true;
  sculptedRoof.receiveShadow = true;
  cabGroup.add(sculptedRoof);

  // Exterior windshield/side-window frame pillars & seals hidden cleanly during setCabMode(true)
  // so cab-interior.js's interior A-pillars & headliner frame the view with ZERO doubled-pillar bleed!
  const exteriorCabFrameHideGroup = new THREE.Group();
  exteriorCabFrameHideGroup.name = 'ExteriorCabFrame';
  cabGroup.add(exteriorCabFrameHideGroup);

  for (const side of [1, -1]) {
    // Conformal curved black rubber roof drip-rail strips following sculptedRoof arch (ZERO roof z-fighting!)
    {
      const rSteps = 14;
      const rZMin = ROOF_REAR_Z - 0.025;
      const rZMax = ROOF_FRONT_Z + 0.025;
      const rHalfW = ROOF_HALF_W + 0.016;
      const railX = side * (ROOF_HALF_W - 0.14);
      const railHalfW = 0.010;
      const ux = clamp(Math.abs(railX) / rHalfW, 0, 1);
      const latArch = Math.cos(ux * Math.PI * 0.5) * 0.044;
      const cantDrop = ux > 0.85 ? -Math.pow((ux - 0.85) / 0.15, 1.8) * 0.020 : 0;
      const ribFactor = Math.exp(-Math.pow((Math.abs(railX) - 0.36) / 0.036, 2)) * 0.008;
      const zStart = ROOF_REAR_Z + 0.02;
      const zEnd = ROOF_FRONT_Z - 0.02;
      const posArr = [];
      const idxArr = [];
      for (let i = 0; i <= rSteps; i++) {
        const z = zStart + ((zEnd - zStart) * i) / rSteps;
        const uz = clamp((z - rZMin) / (rZMax - rZMin), 0, 1);
        const roofTopY = ROOF_Y - 0.008 + latArch + Math.sin(uz * Math.PI) * (0.016 + ribFactor) + cantDrop;
        const y = roofTopY + 0.0038;
        posArr.push(railX - railHalfW, y, z, railX + railHalfW, y, z);
      }
      for (let i = 0; i < rSteps; i++) {
        const a0 = i * 2;
        const b0 = a0 + 1;
        const a1 = (i + 1) * 2;
        const b1 = a1 + 1;
        idxArr.push(a0, a1, b1, a0, b1, b0);
      }
      const railGeom = new THREE.BufferGeometry();
      railGeom.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      railGeom.setIndex(idxArr);
      railGeom.computeVertexNormals();
      const dripRail = new THREE.Mesh(railGeom, rubberSealMat);
      dripRail.castShadow = false;
      dripRail.receiveShadow = true;
      cabGroup.add(dripRail);
    }

    // Sloped exterior A-pillar (hidden in-cab!)
    exteriorCabFrameHideGroup.add(createStrut(
      THREE,
      [side * 0.945, 1.245, 1.31],
      [side * ROOF_HALF_W, ROOF_Y, ROOF_FRONT_Z],
      0.072,
      0.088,
      paintMat
    ));

    // Clean black rubber windshield side gasket along A-pillar (hidden in-cab!)
    exteriorCabFrameHideGroup.add(createStrut(
      THREE,
      [side * 0.905, 1.275, 1.31],
      [side * (ROOF_HALF_W - 0.035), ROOF_Y - 0.012, ROOF_FRONT_Z + 0.022],
      0.020,
      0.022,
      rubberSealMat,
      false
    ));

    // Matte-black B-pillar divider between full front door glass & SuperCab rear half-door glass (hidden in-cab!)
    exteriorCabFrameHideGroup.add(createStrut(
      THREE,
      [side * 0.955, 1.30, 0.16],
      [side * (ROOF_HALF_W + 0.008), ROOF_Y - 0.01, 0.16],
      0.048,
      0.092,
      matteBlackMat
    ));

    // Solid watertight C-pillar flush w/ roof rear & overlapping rear glass edge (zero sky slivers!)
    cabGroup.add(createStrut(
      THREE,
      [side * 0.922, 1.30, -0.39],
      [side * 0.795, ROOF_Y - 0.01, -0.375],
      0.132,
      0.118,
      paintMat
    ));

    // Roof cant rail + upper window weatherstrip seal (hidden in-cab!)
    exteriorCabFrameHideGroup.add(createStrut(
      THREE,
      [side * ROOF_HALF_W, ROOF_Y - 0.01, ROOF_FRONT_Z],
      [side * ROOF_HALF_W, ROOF_Y - 0.01, ROOF_REAR_Z],
      0.072,
      0.072,
      paintMat
    ));
    exteriorCabFrameHideGroup.add(createStrut(
      THREE,
      [side * (ROOF_HALF_W + 0.012), ROOF_Y - 0.044, ROOF_FRONT_Z - 0.01],
      [side * (ROOF_HALF_W + 0.012), ROOF_Y - 0.044, ROOF_REAR_Z + 0.06],
      0.020,
      0.022,
      rubberSealMat,
      false
    ));
  }

  const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(ROOF_HALF_W * 2.02, 0.046, 0.075), paintMat);
  frontHeader.position.set(0, ROOF_Y - 0.002, ROOF_FRONT_Z);
  exteriorCabFrameHideGroup.add(frontHeader);

  const windshieldTopSeal = new THREE.Mesh(new THREE.BoxGeometry(ROOF_HALF_W * 1.92, 0.022, 0.024), rubberSealMat);
  windshieldTopSeal.position.set(0, ROOF_Y - 0.026, ROOF_FRONT_Z + 0.028);
  exteriorCabFrameHideGroup.add(windshieldTopSeal);

  const rearHeader = new THREE.Mesh(new THREE.BoxGeometry(ROOF_HALF_W * 2.02, 0.082, 0.082), paintMat);
  rearHeader.position.set(0, ROOF_Y - 0.022, ROOF_REAR_Z - 0.01);
  cabGroup.add(rearHeader);

  const rearGlassTopSeal = new THREE.Mesh(new THREE.BoxGeometry(ROOF_HALF_W * 1.88, 0.020, 0.024), rubberSealMat);
  rearGlassTopSeal.position.set(0, ROOF_Y - 0.058, ROOF_REAR_Z - 0.024);
  cabGroup.add(rearGlassTopSeal);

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

  // ---- Flush Curved Reflective Tinted Exterior Cab Glass (hidden cleanly during setCabMode(true)!) ----
  const exteriorCabGlassGroup = new THREE.Group();
  exteriorCabGlassGroup.name = 'ExteriorCabGlass';
  cabGroup.add(exteriorCabGlassGroup);

  const windshieldGeom = createCurvedWindshieldGeometry(THREE, ROOF_FRONT_Z, ROOF_Y, ROOF_HALF_W, 12, 4);
  exteriorCabGlassGroup.add(new THREE.Mesh(windshieldGeom, windshieldGlassMat));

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
    exteriorCabGlassGroup.add(new THREE.Mesh(createPolyGeometry(THREE, side > 0 ? fwPts : fwPts.slice().reverse()), glassMat));

    const rwPts = [
      [xBot, 1.315, 0.12],
      [xBot, 1.315, -0.33],
      [xTop, ROOF_Y - 0.035, -0.32],
      [xTop, ROOF_Y - 0.035, 0.12]
    ];
    exteriorCabGlassGroup.add(new THREE.Mesh(createPolyGeometry(THREE, side > 0 ? rwPts : rwPts.slice().reverse()), privacyGlassMat));
  }

  const rearGlassGeom = createQuadGeometry(
    THREE,
    [0.86, 1.32, CAB_BACK_Z + 0.015],
    [-0.86, 1.32, CAB_BACK_Z + 0.015],
    [-(ROOF_HALF_W - 0.05), ROOF_Y - 0.05, ROOF_REAR_Z - 0.02],
    [ROOF_HALF_W - 0.05, ROOF_Y - 0.05, ROOF_REAR_Z - 0.02]
  );
  exteriorCabGlassGroup.add(new THREE.Mesh(rearGlassGeom, privacyGlassMat));

  // ---- Visible Cabin Interior (Seats, Dash, Glowing Gauge Cluster, Steering Wheel & Stylized Driver) ----
  // Entire interiorGroup hides cleanly when setCabMode(true) hands over to cab-interior.js!
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'ExteriorCabInterior';
  cabGroup.add(interiorGroup);

  const interiorDarkMat = new THREE.MeshStandardMaterial({
    color: 0x202328,
    roughness: 0.86,
    normalMap: pbrDashTex?.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: pbrDashTex?.roughnessMap || null
  });
  const interiorSeatMat = new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.90 });
  const interiorInsertMat = new THREE.MeshStandardMaterial({ color: 0x505560, roughness: 0.92 });
  const centerStackMat = new THREE.MeshStandardMaterial({
    color: 0x626a76,
    metalness: 0.52,
    roughness: 0.38,
    normalMap: pbrBrushedSteel?.normalMap || null,
    normalScale: new THREE.Vector2(0.35, 0.35)
  });

  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.28, 0.30), interiorDarkMat);
  dash.position.set(0, 1.15, 0.96); // Front edge at z = 1.11 -> strictly behind engine bay firewall (z = 1.12)!
  interiorGroup.add(dash);

  // Satin-silver 2009 F-150 center stack bezel + glowing stereo LCD strip
  const centerStack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.06), centerStackMat);
  centerStack.position.set(0, 1.16, 0.82);
  interiorGroup.add(centerStack);

  const radioGlowStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(0.20, 0.048),
    new THREE.MeshStandardMaterial({
      color: 0x102826,
      emissive: new THREE.Color('#3cf2de'),
      emissiveIntensity: 0.9
    })
  );
  radioGlowStrip.position.set(0, 1.22, 0.788);
  radioGlowStrip.rotation.y = Math.PI;
  interiorGroup.add(radioGlowStrip);

  // Sculpted instrument binnacle hood + Glowing 512x256 Ford Gauge Cluster!
  const gaugePod = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.15, 0.26), interiorDarkMat);
  gaugePod.position.set(0.44, 1.32, 0.96);
  interiorGroup.add(gaugePod);

  const gaugeFace = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.13), gaugeClusterMat);
  gaugeFace.position.set(0.44, 1.315, 0.828);
  gaugeFace.rotation.y = Math.PI;
  gaugeFace.rotation.x = 0.14;
  interiorGroup.add(gaugeFace);

  // Interior rearview mirror tucked flush near roof header (never blocks Hood Cam!)
  const interiorMirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.036, 0.028), interiorDarkMat);
  interiorMirror.position.set(0, 1.908, 0.76);
  interiorGroup.add(interiorMirror);

  // Contoured two-tone XL seats + center armrest console + rear SuperCab jump bench
  const interiorSeatMeshes = [];
  for (const sx of [0.44, -0.44]) {
    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.52), interiorSeatMat);
    seatCushion.position.set(sx, 0.84, 0.44);
    interiorGroup.add(seatCushion);
    interiorSeatMeshes.push(seatCushion);

    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.14), interiorSeatMat);
    seatBack.position.set(sx, 1.22, 0.20);
    seatBack.rotation.x = -0.16;
    interiorGroup.add(seatBack);
    interiorSeatMeshes.push(seatBack);

    const seatInsert = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.025), interiorInsertMat);
    seatInsert.position.set(sx, 1.22, 0.265);
    seatInsert.rotation.x = -0.16;
    interiorGroup.add(seatInsert);
    interiorSeatMeshes.push(seatInsert);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.11), interiorSeatMat);
    headrest.position.set(sx, 1.62, 0.14);
    interiorGroup.add(headrest);
    interiorSeatMeshes.push(headrest);
  }

  const centerArmrest = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.22, 0.46), interiorDarkMat);
  centerArmrest.position.set(0, 0.94, 0.36);
  interiorGroup.add(centerArmrest);

  // Rear SuperCab folding bench seat (visible through SuperCab half-door windows!)
  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 0.34), interiorSeatMat);
  rearBench.position.set(0, 0.85, -0.18);
  interiorGroup.add(rearBench);
  interiorSeatMeshes.push(rearBench);

  const rearBenchBack = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.52, 0.10), interiorSeatMat);
  rearBenchBack.position.set(0, 1.18, -0.34);
  interiorGroup.add(rearBenchBack);
  interiorSeatMeshes.push(rearBenchBack);

  const steeringColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.34, 8), interiorDarkMat);
  steeringColumn.rotation.x = Math.PI / 2 - 0.36;
  steeringColumn.position.set(0.44, 1.24, 0.88);
  interiorGroup.add(steeringColumn);

  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(0.44, 1.29, 0.74);
  steeringWheelGroup.rotation.x = -0.36;
  interiorGroup.add(steeringWheelGroup);

  steeringWheelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 8, 20), interiorDarkMat));
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.03, 12), interiorDarkMat);
  wheelHub.rotation.x = Math.PI / 2;
  steeringWheelGroup.add(wheelHub);
  steeringWheelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.02), interiorDarkMat));
  steeringWheelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.16, 0.02), interiorDarkMat).translateY(-0.08));

  const wheelEmblem = new THREE.Mesh(new THREE.PlaneGeometry(0.046, 0.022), fordOvalMat);
  wheelEmblem.position.set(0, 0, -0.018);
  wheelEmblem.rotation.y = Math.PI;
  steeringWheelGroup.add(wheelEmblem);

  // Clean stylized driver silhouette (dark cap, aviator shades, collared jacket — zero PII!)
  const driverGroup = new THREE.Group();
  driverGroup.name = 'DriverSilhouette';
  driverGroup.position.set(0.44, 0.92, 0.38);
  driverGroup.visible = activeSpec.driverVisible !== false;
  interiorGroup.add(driverGroup);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x222a35, roughness: 0.86 });
  const skinSilhouetteMat = new THREE.MeshStandardMaterial({ color: 0xc29372, roughness: 0.72 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.86 });
  const shadesMat = new THREE.MeshStandardMaterial({ color: 0x0a0c10, metalness: 0.86, roughness: 0.10 });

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
      0.074,
      0.074,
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

  // Articulated Vermilion Red Fuel Door + Recessed Filler Pocket + Tethered Screw-Off Gas Cap
  // Mounted cleanly on unscaled bedFrontBayGroup at driver (+X) fuel port (fuelDoorX, 1.08, -1.05)!
  const FUEL_DOOR_OPEN_ANGLE = -(85 * Math.PI) / 180; // Negative Y-rotation swings rear edge outward toward +X!
  const fuelDoorX = bodySideX(1.08);
  const fuelDoorAssembly = new THREE.Group();
  fuelDoorAssembly.name = 'FuelDoorAssembly';
  fuelDoorAssembly.position.set(fuelDoorX, 1.08, -1.05);
  bedFrontBayGroup.add(fuelDoorAssembly);

  const fuelPocketDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c0f,
    roughness: 0.95,
    metalness: 0.06,
    envMapIntensity: 0.18
  });
  const fillerNeckDarkMat = new THREE.MeshStandardMaterial({
    color: 0x22262d,
    metalness: 0.72,
    roughness: 0.42,
    envMapIntensity: 0.95
  });
  const brushedLipMat = new THREE.MeshStandardMaterial({
    color: 0xc8d0da,
    metalness: 0.90,
    roughness: 0.22,
    normalMap: pbrBrushedSteel?.normalMap || null,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: pbrBrushedSteel?.roughnessMap || null,
    envMapIntensity: 1.5
  });
  const capAccentMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    roughness: 0.34,
    metalness: 0.45,
    envMapIntensity: 0.9
  });

  // Flush perimeter shutline ring + tapered bezel wall hugging curved bedside sheet metal (zero gap, clear of ridge)
  const fuelDoorRing = new THREE.Mesh(new THREE.RingGeometry(0.084, 0.095, 32), seamShadowMat);
  fuelDoorRing.position.set(0.0085, 0, 0);
  fuelDoorRing.rotation.y = Math.PI / 2;
  fuelDoorAssembly.add(fuelDoorRing);

  const fuelPocketRimWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.014, 32, 1, true),
    seamShadowMat
  );
  fuelPocketRimWall.rotation.z = Math.PI / 2;
  fuelPocketRimWall.position.set(0.0015, 0, 0);
  fuelDoorAssembly.add(fuelPocketRimWall);

  // Recessed dark fuel-neck pocket interior (hidden when closed so ZERO bleed-through or distance Z-fighting!)
  const fuelPocketRecessGroup = new THREE.Group();
  fuelPocketRecessGroup.name = 'FuelPocketRecess';
  fuelPocketRecessGroup.visible = false;
  fuelDoorAssembly.add(fuelPocketRecessGroup);

  const pocketBackDisc = new THREE.Mesh(new THREE.CircleGeometry(0.085, 32), fuelPocketDarkMat);
  pocketBackDisc.position.set(0.0084, 0, 0);
  pocketBackDisc.rotation.y = Math.PI / 2;
  fuelPocketRecessGroup.add(pocketBackDisc);

  const pocketInnerWallGeom = new THREE.TorusGeometry(0.081, 0.0042, 8, 32);
  pocketInnerWallGeom.rotateY(Math.PI / 2);
  pocketInnerWallGeom.scale(0.55, 1, 1);
  const pocketInnerWall = new THREE.Mesh(pocketInnerWallGeom, rubberSealMat);
  pocketInnerWall.position.set(0.0092, 0, 0);
  fuelPocketRecessGroup.add(pocketInnerWall);

  const pocketDrainLip = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.006, 0.052), rubberSealMat);
  pocketDrainLip.position.set(0.0094, -0.066, 0);
  fuelPocketRecessGroup.add(pocketDrainLip);

  // Dark metallic open-ended filler neck sleeve + deep dark throat + brushed-metal lip collar
  const fillerNeckOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.046, 0.0036, 24, 1, true),
    fillerNeckDarkMat
  );
  fillerNeckOuter.rotation.z = Math.PI / 2;
  fillerNeckOuter.position.set(0.0102, 0, 0);
  fuelPocketRecessGroup.add(fillerNeckOuter);

  const fillerNeckBore = new THREE.Mesh(new THREE.CircleGeometry(0.030, 24), exhaustSootMat);
  fillerNeckBore.position.set(0.0096, 0, 0);
  fillerNeckBore.rotation.y = Math.PI / 2;
  fuelPocketRecessGroup.add(fillerNeckBore);

  const fillerFlapDoor = new THREE.Mesh(new THREE.CircleGeometry(0.015, 18), chassisSteelMat);
  fillerFlapDoor.position.set(0.0105, 0, 0);
  fillerFlapDoor.rotation.y = Math.PI / 2;
  fuelPocketRecessGroup.add(fillerFlapDoor);

  const fillerLipCollarGeom = new THREE.TorusGeometry(0.031, 0.0042, 10, 28);
  fillerLipCollarGeom.rotateY(Math.PI / 2);
  fillerLipCollarGeom.scale(0.65, 1, 1);
  const fillerLipCollar = new THREE.Mesh(fillerLipCollarGeom, brushedLipMat);
  fillerLipCollar.position.set(0.0114, 0, 0);
  fuelPocketRecessGroup.add(fillerLipCollar);

  const tetherAnchorPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0045, 0.0055, 0.006, 10),
    rubberSealMat
  );
  tetherAnchorPin.rotation.z = Math.PI / 2;
  tetherAnchorPin.position.set(0.0095, -0.056, -0.032);
  fuelPocketRecessGroup.add(tetherAnchorPin);

  // Hinged Vermilion Red circular fuel door pivoted cleanly at forward vertical edge (z = -1.05 + 0.088 = -0.962)
  const fuelDoorPivot = new THREE.Group();
  fuelDoorPivot.name = 'FuelDoorPivot';
  fuelDoorPivot.position.set(0.005, 0, 0.088);
  fuelDoorAssembly.add(fuelDoorPivot);

  const hingePivotPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0045, 0.0045, 0.044, 10),
    matteBlackMat
  );
  hingePivotPin.position.set(0.001, 0, 0);
  fuelDoorPivot.add(hingePivotPin);

  const hingeArm = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.028, 0.058), matteBlackMat);
  hingeArm.position.set(0.003, 0, -0.028);
  fuelDoorPivot.add(hingeArm);

  const hingeSpringClip = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.016, 0.010), chromeMat);
  hingeSpringClip.position.set(0.0025, 0, -0.006);
  fuelDoorPivot.add(hingeSpringClip);

  const fuelDoorLidGroup = new THREE.Group();
  fuelDoorLidGroup.name = 'FuelDoorLid';
  fuelDoorLidGroup.position.set(0, 0, -0.088);
  fuelDoorPivot.add(fuelDoorLidGroup);

  const fuelDoorLidShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0835, 0.0845, 0.0036, 32),
    paintMat
  );
  fuelDoorLidShell.rotation.z = Math.PI / 2;
  fuelDoorLidShell.position.set(0.0054, 0, 0);
  fuelDoorLidGroup.add(fuelDoorLidShell);

  const fuelDoorLidInner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.080, 0.080, 0.0016, 28),
    matteBlackMat
  );
  fuelDoorLidInner.rotation.z = Math.PI / 2;
  fuelDoorLidInner.position.set(0.0028, 0, 0);
  fuelDoorLidGroup.add(fuelDoorLidInner);

  const fuelDoorInnerLatch = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.018, 0.014), matteBlackMat);
  fuelDoorInnerLatch.position.set(0.001, 0, -0.068);
  fuelDoorLidGroup.add(fuelDoorInnerLatch);

  const fuelDoorNotch = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.032, 0.012), seamShadowMat);
  fuelDoorNotch.position.set(0.0070, 0, -0.074);
  fuelDoorLidGroup.add(fuelDoorNotch);

  // Ribbed matte-black screw-off gas cap (unscrews outward & hangs cleanly below pocket on flexible tether!)
  const fuelCapGroup = new THREE.Group();
  fuelCapGroup.name = 'FuelCapGroup';
  fuelCapGroup.visible = false;
  fuelDoorAssembly.add(fuelCapGroup);

  const capBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.033, 0.035, 0.015, 24),
    matteBlackMat
  );
  capBody.rotation.z = Math.PI / 2;
  capBody.position.set(0.0075, 0, 0);
  fuelCapGroup.add(capBody);

  const capInnerStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.024, 0.016, 18),
    rubberSealMat
  );
  capInnerStem.rotation.z = Math.PI / 2;
  capInnerStem.position.set(-0.006, 0, 0);
  fuelCapGroup.add(capInnerStem);

  const capGripBar = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.013, 0.056), rubberSealMat);
  capGripBar.position.set(0.018, 0, 0);
  fuelCapGroup.add(capGripBar);

  const capAccentRingGeom = new THREE.TorusGeometry(0.027, 0.0018, 6, 24);
  capAccentRingGeom.rotateY(Math.PI / 2);
  const capAccentRing = new THREE.Mesh(capAccentRingGeom, capAccentMat);
  capAccentRing.position.set(0.0152, 0, 0);
  fuelCapGroup.add(capAccentRing);

  const capKnurlRingGeom = new THREE.TorusGeometry(0.0335, 0.0028, 6, 20);
  capKnurlRingGeom.rotateY(Math.PI / 2);
  const capKnurlRing = new THREE.Mesh(capKnurlRingGeom, rubberSealMat);
  capKnurlRing.position.set(0.0135, 0, 0);
  fuelCapGroup.add(capKnurlRing);

  const capTetherRingGeom = new THREE.TorusGeometry(0.0275, 0.0032, 6, 18);
  capTetherRingGeom.rotateY(Math.PI / 2);
  const capTetherRing = new THREE.Mesh(capTetherRingGeom, rubberSealMat);
  capTetherRing.position.set(0.001, 0, 0);
  fuelCapGroup.add(capTetherRing);

  // Curved flexible black rubber tether updated in-place with ZERO per-frame allocations!
  const TETHER_SEGS = 14;
  const TETHER_RAD = 6;
  const TETHER_RADIUS = 0.0032;
  const tetherVertCount = (TETHER_SEGS + 1) * (TETHER_RAD + 1);
  const tetherPosArr = new Float32Array(tetherVertCount * 3);
  const tetherNrmArr = new Float32Array(tetherVertCount * 3);
  const tetherIdxArr = [];
  for (let i = 0; i < TETHER_SEGS; i++) {
    for (let j = 0; j < TETHER_RAD; j++) {
      const a = i * (TETHER_RAD + 1) + j;
      const b = (i + 1) * (TETHER_RAD + 1) + j;
      const c = b + 1;
      const d = a + 1;
      tetherIdxArr.push(a, b, d, b, c, d);
    }
  }
  const fuelTetherGeom = new THREE.BufferGeometry();
  const fuelTetherPosAttr = new THREE.BufferAttribute(tetherPosArr, 3);
  const fuelTetherNrmAttr = new THREE.BufferAttribute(tetherNrmArr, 3);
  fuelTetherGeom.setAttribute('position', fuelTetherPosAttr);
  fuelTetherGeom.setAttribute('normal', fuelTetherNrmAttr);
  fuelTetherGeom.setIndex(tetherIdxArr);
  fuelTetherGeom.boundingBox = new THREE.Box3(
    new THREE.Vector3(-0.08, -0.26, -0.14),
    new THREE.Vector3(0.18, 0.08, 0.12)
  );
  fuelTetherGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.04, -0.09, -0.02), 0.28);

  const fuelTetherMesh = new THREE.Mesh(fuelTetherGeom, rubberSealMat);
  fuelTetherMesh.name = 'FuelCapTether';
  fuelTetherMesh.visible = false;
  fuelDoorAssembly.add(fuelTetherMesh);

  const bedFrontStretch = new THREE.Group();
  bedFrontStretch.position.z = BED_FRONT_Z;
  bedFrontBayGroup.add(bedFrontStretch);

  // Uniform-Z contoured forward bed walls (scales seamlessly along Z for 6.5' ↔ 8.0' beds!)
  const fwdBedZSamples = [-baseFrontBayLen, -baseFrontBayLen * 0.5, 0];
  const bedSidePlainOuterX = (_z, y) => bodySideX(y);

  for (const side of [1, -1]) {
    const fwdWallGeom = createContouredBodyPanelGeometry(THREE, {
      zSamples: fwdBedZSamples,
      yBotFn: () => 0.500,
      yTopFn: () => 1.310,
      outerXFn: bedSidePlainOuterX,
      innerX: 0.830,
      side,
      ny: 16
    });
    const fwdWall = new THREE.Mesh(fwdWallGeom, paintMat);
    fwdWall.castShadow = true;
    fwdWall.receiveShadow = true;
    bedFrontStretch.add(fwdWall);

    const fwdInner = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, baseFrontBayLen), bedlinerMat);
    fwdInner.position.set(side * 0.825, 1.02, -baseFrontBayLen * 0.5);
    bedFrontStretch.add(fwdInner);

    const fwdCap = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.03, baseFrontBayLen), matteBlackMat);
    fwdCap.position.set(side * (BODY_HALF_W - 0.086), 1.32, -baseFrontBayLen * 0.5);
    bedFrontStretch.add(fwdCap);

    // Matching contoured bedside beltline molding strip
    bedFrontStretch.add(createHorizontalContouredStrip(THREE, -baseFrontBayLen, 0, 0.72, 0.028, 0.012, matteBlackMat, side, 2));

    // Crisp vertical cab-to-bed leading panel seam lip
    bedFrontBayGroup.add(createPanelSeamStrip(
      THREE, BED_FRONT_Z - 0.004, 0.512, 1.304, 14, 0.011, seamShadowMat, side, bedSidePlainOuterX, 0.0032
    ));
  }

  const fwdFloor = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, baseFrontBayLen + 0.02), bedlinerMat);
  fwdFloor.position.set(0, 0.72, -baseFrontBayLen * 0.5);
  fwdFloor.receiveShadow = true;
  bedFrontStretch.add(fwdFloor);

  // ---- Rear Bed Section (Local Z = 0 is EXACT rearAxleZ!) ----
  const rearSpanLen = REAR_SECTION_FRONT_LOCAL_Z + 1.06;
  const rearSpanCenterZ = (REAR_SECTION_FRONT_LOCAL_Z - 1.06) * 0.5;

  const rearBedZSamples = buildArchZSamples(-1.075, REAR_SECTION_FRONT_LOCAL_Z + 0.015, 0, WHEEL_ARCH_R, 24);
  const rearBedYBot = (z) => {
    const baseBot = z < -0.52 ? 0.525 : 0.500;
    if (Math.abs(z) < WHEEL_ARCH_R) {
      const yArch = WHEEL_ARCH_Y + Math.sqrt(Math.max(0, WHEEL_ARCH_R * WHEEL_ARCH_R - z * z));
      return Math.max(baseBot, yArch);
    }
    return baseBot;
  };
  const rearBedOuterX = (z, y) => {
    let x = bodySideX(y);
    // Muscular rear wheel-arch quarter-panel blister flare
    const dArch = Math.hypot(z, y - WHEEL_ARCH_Y);
    if (dArch >= WHEEL_ARCH_R - 0.015 && dArch < WHEEL_ARCH_R + 0.16) {
      const u = clamp((dArch - WHEEL_ARCH_R) / 0.16, 0, 1);
      x += Math.sin(u * Math.PI) * 0.016;
    }
    // Gentle rear corner tuck around taillights
    if (z < -0.92) {
      const rt = clamp((-0.92 - z) / 0.155, 0, 1);
      x -= rt * rt * 0.014;
    }
    return x;
  };

  for (const side of [1, -1]) {
    const rearSideGeom = createContouredBodyPanelGeometry(THREE, {
      zSamples: rearBedZSamples,
      yBotFn: rearBedYBot,
      yTopFn: () => 1.310,
      outerXFn: rearBedOuterX,
      innerX: 0.830,
      side,
      ny: 16
    });
    const rearSide = new THREE.Mesh(rearSideGeom, paintMat);
    rearSide.castShadow = true;
    rearSide.receiveShadow = true;
    bedRearSectionGroup.add(rearSide);

    bedRearSectionGroup.add(createSculptedWheelArchFlare(
      THREE, 0, WHEEL_ARCH_Y, WHEEL_ARCH_R, flareMat, side, rearBedOuterX
    ));
    bedRearSectionGroup.add(createWheelWellLiner(THREE, 0, WHEEL_ARCH_Y, WHEEL_ARCH_R, wheelLinerMat, side));

    const rearInnerWall = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, rearSpanLen - 0.06), bedlinerMat);
    rearInnerWall.position.set(side * 0.825, 1.02, rearSpanCenterZ + 0.03);
    bedRearSectionGroup.add(rearInnerWall);

    // Interior bed wheelhouse humps protruding cleanly inside the open cargo box
    const wheelHump = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 0.78), bedlinerMat);
    wheelHump.position.set(side * 0.74, 0.85, 0.0);
    bedRearSectionGroup.add(wheelHump);

    const rearCap = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.03, rearSpanLen + 0.015), matteBlackMat);
    rearCap.position.set(side * (BODY_HALF_W - 0.086), 1.32, rearSpanCenterZ + 0.007);
    bedRearSectionGroup.add(rearCap);

    // Classic 2009 F-150 4x4 Rear Bedside Decal flush on sculpted quarter panel
    const decalX = rearBedOuterX(-0.62, 1.14);
    const decal4x4 = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.175), decal4x4Mat);
    decal4x4.position.set(side * (decalX + 0.004), 1.14, -0.62);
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

  // ---- Sculpted Beveled Tailgate, Dark Panel Shutlines, 3D Domed Ford Oval & Multi-Element Taillights ----
  const tailgateShape = createRoundedRectShape(THREE, 1.65, 0.56, 0.018);
  const tailgateGeom = new THREE.ExtrudeGeometry(tailgateShape, {
    depth: 0.078,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 3
  });
  const tailgate = new THREE.Mesh(tailgateGeom, paintMat);
  tailgate.position.set(0, 1.02, -1.072);
  tailgate.castShadow = true;
  tailgate.receiveShadow = true;
  bedRearSectionGroup.add(tailgate);

  // Crisp dark stamped tailgate perimeter shutline seams (left, right, and lower sill gap!)
  for (const side of [1, -1]) {
    const tgSideGap = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.585, 0.020), seamShadowMat);
    tgSideGap.position.set(side * 0.838, 1.02, -1.078);
    bedRearSectionGroup.add(tgSideGap);
  }
  const tgBotGap = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.014, 0.020), seamShadowMat);
  tgBotGap.position.set(0, 0.728, -1.078);
  bedRearSectionGroup.add(tgBotGap);

  const tailgateInner = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.54, 0.02), bedlinerMat);
  tailgateInner.position.set(0, 1.02, -0.982);
  bedRearSectionGroup.add(tailgateInner);

  // Sculpted beveled tailgate top spoiler cap lip
  const tailgateCap = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.046, 0.120), matteBlackMat);
  tailgateCap.position.set(0, 1.322, -1.032);
  bedRearSectionGroup.add(tailgateCap);

  // Sculpted horizontal stamped shoulder crease across tailgate matching body-side character line
  const tailgateCrease = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.028, 0.018), paintMat);
  tailgateCrease.position.set(0, 1.155, -1.084);
  bedRearSectionGroup.add(tailgateCrease);

  const tgHandleBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.112, 0.024), matteBlackMat);
  tgHandleBezel.position.set(0, 1.21, -1.084);
  bedRearSectionGroup.add(tgHandleBezel);

  const tgHandlePocket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.062, 0.012), rubberSealMat);
  tgHandlePocket.position.set(0, 1.208, -1.094);
  bedRearSectionGroup.add(tgHandlePocket);

  const tgHandlePull = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.034, 0.032), darkGrayTrimMat);
  tgHandlePull.position.set(0, 1.22, -1.099);
  bedRearSectionGroup.add(tgHandlePull);

  // 3D-Domed Tailgate Ford Blue Oval
  const tgOvalBase = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.102, 0.020, 24), chromeMat);
  tgOvalBase.rotation.x = Math.PI / 2;
  tgOvalBase.scale.set(1.12, 1.0, 0.48);
  tgOvalBase.position.set(0, 1.01, -1.086);
  bedRearSectionGroup.add(tgOvalBase);

  const tgOvalFrameGeom = new THREE.TorusGeometry(0.096, 0.0085, 8, 28);
  tgOvalFrameGeom.scale(1.12, 0.48, 0.85);
  const tgOvalFrame = new THREE.Mesh(tgOvalFrameGeom, chromeMat);
  tgOvalFrame.position.set(0, 1.01, -1.094);
  bedRearSectionGroup.add(tgOvalFrame);

  const tgOvalFace = new THREE.Mesh(new THREE.PlaneGeometry(0.208, 0.096), fordOvalMat);
  tgOvalFace.position.set(0, 1.01, -1.100);
  tgOvalFace.rotation.y = Math.PI;
  bedRearSectionGroup.add(tgOvalFace);

  // 3D-Backed Tailgate F-150 XL Badge
  const tgF150Back = new THREE.Mesh(new THREE.BoxGeometry(0.216, 0.072, 0.009), chromeMat);
  tgF150Back.position.set(0.58, 0.85, -1.084);
  bedRearSectionGroup.add(tgF150Back);

  const tgF150 = new THREE.Mesh(new THREE.PlaneGeometry(0.222, 0.078), f150BadgeMat);
  tgF150.position.set(0.58, 0.85, -1.091);
  tgF150.rotation.y = Math.PI;
  bedRearSectionGroup.add(tgF150);

  // Multi-Element 12th-Gen Stacked Taillights (Upper Red + Independent White Reverse Band + Lower Red + Glass Cover!)
  for (const side of [1, -1]) {
    const tlGroup = new THREE.Group();
    tlGroup.position.set(side * 0.902, 1.04, -1.032);
    bedRearSectionGroup.add(tlGroup);

    const tlFrame = new THREE.Mesh(new THREE.BoxGeometry(0.186, 0.478, 0.132), rubberSealMat);
    tlGroup.add(tlFrame);

    const tlUpper = new THREE.Mesh(new THREE.BoxGeometry(0.166, 0.175, 0.118), taillightRedMat);
    tlUpper.position.set(0, 0.135, -0.012);
    tlGroup.add(tlUpper);

    const tlReverse = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.072, 0.116), reverseLampMat);
    tlReverse.position.set(0, 0.002, -0.013);
    tlGroup.add(tlReverse);

    const tlLower = new THREE.Mesh(new THREE.BoxGeometry(0.166, 0.165, 0.118), taillightRedMat);
    tlLower.position.set(0, -0.132, -0.012);
    tlGroup.add(tlLower);

    const tlCover = new THREE.Mesh(new THREE.BoxGeometry(0.178, 0.464, 0.014), crystalLensCoverMat);
    tlCover.position.set(0, 0, -0.074);
    tlGroup.add(tlCover);

    const tlSideWrap = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.44, 0.105), taillightRedMat);
    tlSideWrap.position.set(side * 0.088, 0, 0.002);
    tlGroup.add(tlSideWrap);
  }

  // ---- Sculpted Beveled Rear Step Bumper, Tow Hitch, Plate Lamps & Dual Chrome Exhaust Tips ----
  const rWingShape = createRoundedRectShape(THREE, 0.66, 0.195, 0.024);
  const rWingGeom = new THREE.ExtrudeGeometry(rWingShape, {
    depth: 0.20,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 3
  });

  for (const side of [1, -1]) {
    const wing = new THREE.Mesh(rWingGeom, bumperMat);
    wing.position.set(side * 0.65, 0.56, -1.258);
    wing.castShadow = true;
    wing.receiveShadow = true;
    bedRearSectionGroup.add(wing);

    const stepPad = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.032, 0.21), darkGrayTrimMat);
    stepPad.position.set(side * 0.65, 0.678, -1.16);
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

  // Twin recessed license-plate lamp housings flanking rear plate
  for (const px of [-0.21, 0.21]) {
    const pLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.022, 10), matteBlackMat);
    pLamp.rotation.x = Math.PI / 2;
    pLamp.position.set(px, 0.555, -1.218);
    bedRearSectionGroup.add(pLamp);
  }

  // Class IV 2" Square Tow Hitch Receiver under rear bumper
  const hitchBeam = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.08), chassisSteelMat);
  hitchBeam.position.set(0, 0.39, -1.10);
  bedRearSectionGroup.add(hitchBeam);

  const hitchReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.16), matteBlackMat);
  hitchReceiver.position.set(0, 0.37, -1.18);
  bedRearSectionGroup.add(hitchReceiver);

  const hitchHole = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.056, 0.02), exhaustSootMat);
  hitchHole.position.set(0, 0.37, -1.255);
  bedRearSectionGroup.add(hitchHole);

  // Visible Full-Size Spare Tire tucked horizontally underneath the rear bed!
  const spareGroup = new THREE.Group();
  spareGroup.position.set(0, 0.45, -0.60);
  bedRearSectionGroup.add(spareGroup);

  const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.23, 20), rubberSealMat);
  spareGroup.add(spareTire);

  const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.24, 14), chassisSteelMat);
  spareGroup.add(spareRim);

  // ---- Dual Polished Stainless/Chrome Rear Exhaust Tips + Mandrel-Bent Tailpipes ----
  // Rolled double-wall 4" polished stainless exhaust tip geometry (LatheGeometry opening toward -Z!)
  const tipProfile = [
    new THREE.Vector2(0.032, 0.14),   // inlet collar
    new THREE.Vector2(0.044, 0.07),   // flared megaphone body
    new THREE.Vector2(0.046, -0.05),  // polished outer barrel
    new THREE.Vector2(0.048, -0.062), // rolled beveled outer lip
    new THREE.Vector2(0.041, -0.064), // rolled lip crown
    new THREE.Vector2(0.036, -0.045), // inner lip return
    new THREE.Vector2(0.034, 0.04)    // inner throat
  ];
  const chromeTipGeom = new THREE.LatheGeometry(tipProfile, 24);
  chromeTipGeom.rotateX(Math.PI / 2);

  const sootBoreGeom = new THREE.CircleGeometry(0.035, 18);

  for (const side of [1, -1]) {
    // Mandrel-bent stainless rear exhaust pipe feeding cleanly out from under rear axle
    bedRearSectionGroup.add(createStrut(
      THREE,
      [side * 0.34, 0.45, -0.18],
      [side * 0.64, 0.372, -1.04],
      0.056,
      0.056,
      exhaustMat,
      false
    ));

    // Dual rear polished chrome rolled-edge exhaust tip exiting below rear bumper wings
    const tipMesh = new THREE.Mesh(chromeTipGeom, exhaustChromeTipMat);
    tipMesh.position.set(side * 0.64, 0.365, -1.168);
    tipMesh.rotation.x = 0.06; // subtle crisp downward exhaust pitch
    tipMesh.castShadow = true;
    bedRearSectionGroup.add(tipMesh);

    // Deep dark soot-lined inner exhaust bore disc
    const boreMesh = new THREE.Mesh(sootBoreGeom, exhaustSootMat);
    boreMesh.position.set(side * 0.64, 0.367, -1.188);
    boreMesh.rotation.y = Math.PI;
    bedRearSectionGroup.add(boreMesh);
  }

  // Animated Warm Exhaust Vapor & Heat-Shimmer Particle System (emitting cleanly from BOTH chrome tips!)
  const exhaustVaporSystem = createExhaustVaporSystem(THREE);
  bedRearSectionGroup.add(exhaustVaporSystem.points);

  // Optional Tonneau Cover (hidden by default so recessed open bed & road-trip gear shine)
  const tonneauMesh = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.04, 2.20), matteBlackMat);
  tonneauMesh.position.set(0, 1.335, -1.62);
  tonneauMesh.visible = Boolean(activeSpec.tonneauCover);
  bedGroup.add(tonneauMesh);

  // ============================================================================
  // 2E. CLEAN ROAD-TRIP CARGO (Solidly Grounded on Bedliner Floor y = 0.750, Zero Clip!)
  // ============================================================================
  const cargoGroup = new THREE.Group();
  cargoGroup.visible = activeSpec.cargoVisible !== false && !activeSpec.tonneauCover;
  bedGroup.add(cargoGroup);

  // 1. Classic Red & White Desert Cooler (exact bottom y = 0.750, well clear of bed walls & humps)
  const coolerGroup = new THREE.Group();
  coolerGroup.position.set(-0.42, 0.75, -0.92);
  coolerGroup.rotation.y = 0.06;
  cargoGroup.add(coolerGroup);

  const coolerRedMat = new THREE.MeshStandardMaterial({ color: 0xc93524, roughness: 0.42, metalness: 0.06 });
  const coolerWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.34, metalness: 0.05 });

  const coolerBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.42), coolerRedMat);
  coolerBody.position.y = 0.17;
  coolerBody.castShadow = true;
  coolerBody.receiveShadow = true;
  coolerGroup.add(coolerBody);

  const coolerLid = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.075, 0.44), coolerWhiteMat);
  coolerLid.position.y = 0.375;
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

  // 2. Rugged Desert-Olive Canvas Duffel Bag w/ leather straps (bottom + straps sit at EXACT y = 0.750!)
  const duffelGroup = new THREE.Group();
  duffelGroup.position.set(0.36, 0.75, -0.94);
  duffelGroup.rotation.y = -0.14;
  cargoGroup.add(duffelGroup);

  const duffelMat = new THREE.MeshStandardMaterial({ color: 0x5c6348, roughness: 0.92 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6b4328, roughness: 0.64 });

  const duffelBody = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.62, 14), duffelMat);
  duffelBody.rotation.z = Math.PI / 2;
  duffelBody.position.y = 0.165; // strap outer radius 0.157 + 0.008 = 0.165 -> exact bottom y = 0.750!
  duffelBody.castShadow = true;
  duffelBody.receiveShadow = true;
  duffelGroup.add(duffelBody);

  for (const sx of [-0.14, 0.14]) {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.157, 0.008, 6, 16), leatherMat);
    strap.rotation.y = Math.PI / 2;
    strap.position.set(sx, 0.165, 0);
    duffelGroup.add(strap);
  }

  // 3. Road-Trip Mechanic Tool Kit + 2 Spare Quarts of 5W-20 Oil (x = -0.39 -> 4.2cm clear of wheel hump!)
  const toolKit = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.21, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x9e1f1c, roughness: 0.52, metalness: 0.22 })
  );
  toolKit.position.set(-0.39, 0.855, -1.46); // bottom = 0.855 - 0.105 = 0.750 EXACT!
  toolKit.rotation.y = -0.06;
  toolKit.castShadow = true;
  cargoGroup.add(toolKit);

  const toolHandle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), matteBlackMat);
  toolHandle.position.set(-0.39, 0.975, -1.46);
  cargoGroup.add(toolHandle);

  const oilBottleMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.42 });
  for (const ox of [-0.10, -0.01]) {
    const bottle = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.21, 0.095), oilBottleMat);
    bottle.position.set(ox, 0.855, -1.44); // bottom = 0.750 EXACT!
    cargoGroup.add(bottle);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 8), matteBlackMat);
    cap.position.set(ox, 0.975, -1.44);
    cargoGroup.add(cap);
  }

  // 4. Neatly Draped Suit Garment Bag (exact bottom y = 0.7975 - 0.0475 = 0.750, clear of wheel hump & tailgate!)
  const suitGroup = new THREE.Group();
  suitGroup.position.set(0.24, 0.7975, -1.82);
  suitGroup.rotation.y = 0.08;
  cargoGroup.add(suitGroup);

  const suitBagMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.86 });
  const suitMain = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.095, 0.94), suitBagMat);
  suitMain.castShadow = true;
  suitMain.receiveShadow = true;
  suitGroup.add(suitMain);

  const suitZip = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.92), exhaustMat);
  suitZip.position.y = 0.052;
  suitGroup.add(suitZip);

  const suitHook = new THREE.Mesh(
    new THREE.TorusGeometry(0.032, 0.006, 6, 10, Math.PI * 1.3),
    new THREE.MeshStandardMaterial({ color: 0xd9b35f, metalness: 0.82, roughness: 0.25 })
  );
  suitHook.rotation.x = Math.PI / 2;
  suitHook.position.set(0, 0.032, 0.49);
  suitGroup.add(suitHook);

  // Clean non-clipping ratchet tie-down strap routed cleanly OVER the cooler & duffel top to side walls!
  const strapMat = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.72 });
  const strapPath = [
    [-0.80, 0.84, -0.92],
    [-0.76, 1.17, -0.92],
    [-0.07, 1.17, -0.92],
    [0.06, 1.09, -0.94],
    [0.68, 1.09, -0.94],
    [0.80, 0.84, -0.94]
  ];
  for (let i = 0; i < strapPath.length - 1; i++) {
    cargoGroup.add(createStrut(THREE, strapPath[i], strapPath[i + 1], 0.022, 0.008, strapMat, false));
  }

  // ============================================================================
  // 3. HEADLIGHT SPOTLIGHTS, VOLUMETRIC CONES, BRAKE GLOW & REVERSE LAMP GLOW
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

  const reverseGlowLight = new THREE.PointLight(0xf2f7ff, 0, 6.5, 2.0);
  reverseGlowLight.position.set(0, 0.92, -1.42);
  bedRearSectionGroup.add(reverseGlowLight);

  // ============================================================================
  // 4. DESERT DUST PARTICLE SYSTEM (1-draw-call pooled shader points, off-road ONLY)
  // ============================================================================
  const dustSystem = createDesertDustSystem(THREE);
  rootGroup.add(dustSystem.points);

  // Restrict CSM castShadow strictly to major exterior silhouette casters (<= 30 visible casters total!)
  // so 2x CSM avoids ~280 wasted shadow-pass draw calls per frame on tiny trim/interior/wheel-detail bits.
  const beamConeSet = new Set(beamCones);
  const majorSilhouetteMatSet = new Set([paintMat, bumperMat, grilleMat, flareMat, tireMat]);
  const majorSilhouetteMeshSet = new Set([tonneauMesh, ...frameRails]);
  const noShadowSubtreeSet = new Set([fuelDoorAssembly, interiorGroup, cargoGroup, exteriorCabGlassGroup]);

  function isInSubtreeSet(node, set) {
    let cur = node;
    while (cur && cur !== rootGroup) {
      if (set.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  }

  function isDescendantOf(node, ancestor) {
    let cur = node;
    while (cur && cur !== rootGroup) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  rootGroup.traverse((obj) => {
    if (!obj || !obj.isMesh) return;
    if (obj === contactShadowMesh || beamConeSet.has(obj)) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      return;
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const isTransparentOrAdditive = mats.some(
      (m) => m && (m.transparent || m.opacity < 0.98 || m.depthWrite === false || m.blending === THREE.AdditiveBlending)
    );
    if (isTransparentOrAdditive) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      return;
    }
    if (isInSubtreeSet(obj, noShadowSubtreeSet)) {
      obj.castShadow = false;
      obj.receiveShadow = true;
      return;
    }
    const isSeamOrDecal =
      mats.some((m) => m === seamShadowMat) ||
      obj.geometry?.type === 'PlaneGeometry' ||
      obj.geometry?.type === 'RingGeometry' ||
      obj.geometry?.type === 'CircleGeometry';
    if (isSeamOrDecal) {
      obj.castShadow = false;
      obj.receiveShadow = true;
      return;
    }
    const isRunningBoardStep = isDescendantOf(obj, runningBoardsGroup) && obj.material === matteBlackMat;
    const isMajorCaster =
      majorSilhouetteMatSet.has(obj.material) ||
      majorSilhouetteMeshSet.has(obj) ||
      isRunningBoardStep;
    obj.castShadow = isMajorCaster;
    obj.receiveShadow = true;
  });

  // ============================================================================
  // 4B. SAFE STATIC SUB-MESH BATCHING (Cuts draw calls dramatically w/ zero behavior change!)
  // ============================================================================
  bodyOrigin.name = 'SprungBodyOrigin';
  frameGroup.name = 'ChassisFrame';
  frontClipGroup.name = 'FrontClip';
  cabGroup.name = 'SuperCabBody';
  bedFrontBayGroup.name = 'BedFrontBay';
  bedFrontStretch.name = 'BedFrontStretch';
  bedRearSectionGroup.name = 'BedRearSection';
  cargoGroup.name = 'BedCargo';
  frontAxleGroup.name = 'FrontAxle';
  rearAxleGroup.name = 'RearAxle';
  wheelPivotFL.name = 'WheelPivotFL';
  wheelPivotFR.name = 'WheelPivotFR';
  steeringWheelGroup.name = 'SteeringWheel';
  antennaPivot.name = 'WhipAntenna';
  runningBoardsGroup.name = 'RunningBoards';

  const replacedStaticGeoms = new Set();
  const replacedStaticMats = new Set();

  // Merge untextured two-tone cabin seats into 1 vertex-colored mesh inside interiorGroup
  const interiorSeatsMergedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0
  });
  batchVertexColoredMeshes(
    THREE,
    interiorGroup,
    interiorSeatMeshes,
    interiorSeatsMergedMat,
    replacedStaticGeoms,
    replacedStaticMats,
    'ExteriorCabInterior_SeatsVC'
  );

  // Merge untextured solid-color road-trip bed cargo props into 2 vertex-colored meshes (matte + metallic)
  const cargoMatteMeshes = [];
  const cargoMetalMeshes = [];
  cargoGroup.traverse((o) => {
    if (!o || !o.isMesh || !o.material || Array.isArray(o.material)) return;
    if ((o.material.metalness || 0) >= 0.6) {
      cargoMetalMeshes.push(o);
    } else {
      cargoMatteMeshes.push(o);
    }
  });
  const cargoMatteVCMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.08
  });
  const cargoMetalVCMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.25,
    metalness: 0.84,
    envMapIntensity: 1.35
  });
  batchVertexColoredMeshes(
    THREE,
    cargoGroup,
    cargoMatteMeshes,
    cargoMatteVCMat,
    replacedStaticGeoms,
    replacedStaticMats,
    'BedCargo_MatteVC'
  );
  batchVertexColoredMeshes(
    THREE,
    cargoGroup,
    cargoMetalMeshes,
    cargoMetalVCMat,
    replacedStaticGeoms,
    replacedStaticMats,
    'BedCargo_MetalVC'
  );

  const protectedBatchNodes = new Set([
    contactShadowMesh,
    axlesGroup,
    frontAxleGroup,
    rearAxleGroup,
    wheelPivotFL,
    wheelPivotFR,
    hoodPivot,
    antennaPivot,
    exteriorCabGlassGroup,
    exteriorCabFrameHideGroup,
    interiorGroup,
    runningBoardsGroup,
    steeringWheelGroup,
    driverGroup,
    bedFrontStretch,
    fuelDoorAssembly,
    fuelPocketRecessGroup,
    fuelDoorPivot,
    fuelDoorLidGroup,
    fuelCapGroup,
    fuelTetherMesh,
    bedRearSectionGroup,
    tonneauMesh,
    cargoGroup,
    lightsGroup,
    brakeGlowLight,
    reverseGlowLight,
    dustSystem.points,
    exhaustVaporSystem.points,
    driveshaft,
    ...frameRails,
    ...beamCones,
    ...spotLights
  ]);
  for (let i = 0; i < hoodStruts.length; i++) {
    protectedBatchNodes.add(hoodStruts[i].cyl);
    protectedBatchNodes.add(hoodStruts[i].rod);
  }
  for (let i = 0; i < allWheelObjects.length; i++) {
    protectedBatchNodes.add(allWheelObjects[i].spinGroup);
    protectedBatchNodes.add(allWheelObjects[i].steelSlotsGroup);
    protectedBatchNodes.add(allWheelObjects[i].alloySpokesGroup);
  }

  // Batch unified static sprung body (frame static + frontClip + cab + bedFrontBay) while protecting all dynamic subtrees
  batchStaticChildren(THREE, bodyOrigin, protectedBatchNodes, replacedStaticGeoms);
  // Batch internal static children inside each independent dynamic/toggled/scaled subtree
  batchStaticChildren(THREE, hoodPivot, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, antennaPivot, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, exteriorCabFrameHideGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, exteriorCabGlassGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, interiorGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, steeringWheelGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, driverGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, runningBoardsGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, bedFrontStretch, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, bedRearSectionGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, cargoGroup, protectedBatchNodes, replacedStaticGeoms);
  // Batch static same-material sub-parts inside FuelDoorAssembly subtrees (preserving pivots/groups!)
  batchStaticChildren(THREE, fuelDoorAssembly, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, fuelPocketRecessGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, fuelDoorPivot, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, fuelDoorLidGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, fuelCapGroup, protectedBatchNodes, replacedStaticGeoms);
  // Batch static axle & per-wheel spinGroup hardware (keeping steelSlotsGroup & alloySpokesGroup untouched!)
  batchStaticChildren(THREE, frontAxleGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, rearAxleGroup, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, wheelPivotFL, protectedBatchNodes, replacedStaticGeoms);
  batchStaticChildren(THREE, wheelPivotFR, protectedBatchNodes, replacedStaticGeoms);
  for (let i = 0; i < allWheelObjects.length; i++) {
    allWheelObjects[i].spinGroup.name = `WheelSpin_${i}`;
    batchStaticChildren(THREE, allWheelObjects[i].spinGroup, protectedBatchNodes, replacedStaticGeoms);
  }

  // Dispose replaced geometries & temporary inline materials only if no remaining mesh still uses them
  const stillReferencedGeoms = new Set();
  const stillReferencedMats = new Set();
  rootGroup.traverse((obj) => {
    if (!obj) return;
    if (obj.geometry) stillReferencedGeoms.add(obj.geometry);
    if (obj.material) {
      const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mList.length; i++) stillReferencedMats.add(mList[i]);
    }
  });
  for (const g of replacedStaticGeoms) {
    if (g && !stillReferencedGeoms.has(g) && typeof g.dispose === 'function') {
      g.dispose();
    }
  }
  replacedStaticMats.add(hubCapMat);
  for (const m of replacedStaticMats) {
    if (m && !stillReferencedMats.has(m) && typeof m.dispose === 'function') {
      m.dispose();
    }
  }

  // ============================================================================
  // 5. LIVE SPEC APPLICATION (`applySpec`), `setCabMode(inCab)`, `setHoodOpen`, `setFuelDoorOpen`
  // ============================================================================
  let headlightsOn = false;
  let lastIsNight = null;
  let cabModeActive = false;
  let hoodOpenTarget = 0; // 0 = closed, 1 = open (48°)
  let hoodOpenProgress = 0;
  let fuelDoorTarget = 0; // 0 = closed, 1 = open (-85° door + unscrewed hanging gas cap)
  let fuelDoorProgress = 0;

  const _strutTip = new THREE.Vector3();
  const _strutDir = new THREE.Vector3();
  const _strutMid = new THREE.Vector3();
  const _upY = new THREE.Vector3(0, 1, 0);

  // Pre-allocated scratch vectors for zero-allocation curved rubber tether updates
  const _tP0 = new THREE.Vector3();
  const _tP1 = new THREE.Vector3();
  const _tP2 = new THREE.Vector3();
  const _tP3 = new THREE.Vector3();
  const _tPt = new THREE.Vector3();
  const _tTan = new THREE.Vector3();
  const _tNrm = new THREE.Vector3();
  const _tBin = new THREE.Vector3();
  const _tRef = new THREE.Vector3();

  function updateFuelTetherCurve(capX, capY, capZ, hE) {
    // Anchor on lower-rear inside rim of pocket -> sweeping J-curve into hanging cap collar
    _tP0.set(0.0095, -0.056, -0.032);
    _tP3.set(
      capX + 0.002,
      capY + 0.024 * hE - 0.020 * (1 - hE),
      capZ - 0.008 * (1 - hE)
    );
    _tP1.set(0.026 + 0.020 * hE, -0.072 - 0.020 * hE, -0.038);
    _tP2.set(capX + 0.016, capY - 0.026 * (1 - hE) + 0.048 * hE, capZ - 0.012);

    const posArr = fuelTetherPosAttr.array;
    const nrmArr = fuelTetherNrmAttr.array;

    for (let i = 0; i <= TETHER_SEGS; i++) {
      const t = i / TETHER_SEGS;
      const it = 1 - t;
      const b0 = it * it * it;
      const b1 = 3 * it * it * t;
      const b2 = 3 * it * t * t;
      const b3 = t * t * t;

      _tPt.set(
        b0 * _tP0.x + b1 * _tP1.x + b2 * _tP2.x + b3 * _tP3.x,
        b0 * _tP0.y + b1 * _tP1.y + b2 * _tP2.y + b3 * _tP3.y,
        b0 * _tP0.z + b1 * _tP1.z + b2 * _tP2.z + b3 * _tP3.z
      );

      const d0 = 3 * it * it;
      const d1 = 6 * it * t;
      const d2 = 3 * t * t;
      _tTan.set(
        d0 * (_tP1.x - _tP0.x) + d1 * (_tP2.x - _tP1.x) + d2 * (_tP3.x - _tP2.x),
        d0 * (_tP1.y - _tP0.y) + d1 * (_tP2.y - _tP1.y) + d2 * (_tP3.y - _tP2.y),
        d0 * (_tP1.z - _tP0.z) + d1 * (_tP2.z - _tP1.z) + d2 * (_tP3.z - _tP2.z)
      );
      if (_tTan.lengthSq() < 1e-10) {
        _tTan.set(0, -1, 0);
      } else {
        _tTan.normalize();
      }

      if (Math.abs(_tTan.z) < 0.9) {
        _tRef.set(0, 0, 1);
      } else {
        _tRef.set(1, 0, 0);
      }
      _tNrm.crossVectors(_tTan, _tRef).normalize();
      _tBin.crossVectors(_tTan, _tNrm).normalize();

      const ringBase = i * (TETHER_RAD + 1);
      for (let j = 0; j <= TETHER_RAD; j++) {
        const ang = (j / TETHER_RAD) * Math.PI * 2;
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        const nx = cs * _tNrm.x + sn * _tBin.x;
        const ny = cs * _tNrm.y + sn * _tBin.y;
        const nz = cs * _tNrm.z + sn * _tBin.z;

        const idx3 = (ringBase + j) * 3;
        posArr[idx3] = _tPt.x + nx * TETHER_RADIUS;
        posArr[idx3 + 1] = _tPt.y + ny * TETHER_RADIUS;
        posArr[idx3 + 2] = _tPt.z + nz * TETHER_RADIUS;

        nrmArr[idx3] = nx;
        nrmArr[idx3 + 1] = ny;
        nrmArr[idx3 + 2] = nz;
      }
    }

    fuelTetherPosAttr.needsUpdate = true;
    fuelTetherNrmAttr.needsUpdate = true;
  }

  function syncFuelDoorGeometry(progress) {
    const p = clamp(progress, 0, 1);
    const doorP = clamp(p / 0.60, 0, 1);
    const doorEase = doorP * doorP * (3 - 2 * doorP);
    fuelDoorPivot.rotation.y = doorEase * FUEL_DOOR_OPEN_ANGLE;

    // Keep pocket interior & seated gas cap hidden until door clears them (zero bleed-through at any frame!)
    fuelPocketRecessGroup.visible = doorEase > 0.08;
    const showCap = doorEase > 0.24;
    fuelCapGroup.visible = showCap;
    fuelTetherMesh.visible = showCap;

    const capP = clamp((p - 0.30) / 0.70, 0, 1);
    const unscrewP = clamp(capP / 0.42, 0, 1);
    const uE = unscrewP * unscrewP * (3 - 2 * unscrewP);
    const hangP = clamp((capP - 0.36) / 0.64, 0, 1);
    const hE = hangP * hangP * (3 - 2 * hangP);

    const capX = 0.0125 + uE * 0.045 + Math.sin(hE * Math.PI) * 0.024 - hE * 0.014;
    const capY = -0.145 * hE;
    const capZ = -0.032 * hE;

    fuelCapGroup.position.set(capX, capY, capZ);
    fuelCapGroup.rotation.set(uE * Math.PI * 4.25, hE * 0.28, -hE * 0.42);

    if (showCap) {
      updateFuelTetherCurve(capX, capY, capZ, hE);
    }
  }

  function setFuelDoorOpen(open, instant = false) {
    fuelDoorTarget = open ? 1 : 0;
    if (instant) {
      fuelDoorProgress = fuelDoorTarget;
      syncFuelDoorGeometry(fuelDoorProgress);
    }
  }

  function isFuelDoorOpen() {
    return fuelDoorTarget > 0.5;
  }

  function syncHoodGeometry(progress) {
    const p = clamp(progress, 0, 1);
    hoodPivot.rotation.x = p * HOOD_OPEN_ANGLE;
    const showStruts = p > 0.04;
    const cosA = Math.cos(hoodPivot.rotation.x);
    const sinA = Math.sin(hoodPivot.rotation.x);

    for (let i = 0; i < hoodStruts.length; i++) {
      const s = hoodStruts[i];
      s.cyl.visible = showStruts;
      s.rod.visible = showStruts;
      if (!showStruts) continue;

      // Exact tip position in frontClipGroup coordinates after X-rotation around hoodPivot
      const ly = s.hoodAttachLocal.y;
      const lz = s.hoodAttachLocal.z;
      _strutTip.set(
        s.hoodAttachLocal.x,
        HOOD_HINGE_Y + ly * cosA - lz * sinA,
        HOOD_HINGE_Z + ly * sinA + lz * cosA
      );

      _strutDir.subVectors(_strutTip, s.baseAnchor);
      const totalLen = _strutDir.length();
      if (totalLen < 0.05) continue;
      _strutDir.divideScalar(totalLen);

      const cylLen = Math.min(0.32, totalLen * 0.56);
      const rodLen = Math.max(0.04, totalLen - cylLen * 0.72);

      // Outer black hydraulic cylinder anchored on inner fender
      _strutMid.copy(s.baseAnchor).addScaledVector(_strutDir, cylLen * 0.5);
      s.cyl.position.copy(_strutMid);
      s.cyl.scale.set(1, cylLen, 1);
      s.cyl.quaternion.setFromUnitVectors(_upY, _strutDir);

      // Inner chrome piston rod extending smoothly into hood bracket
      _strutMid.copy(_strutTip).addScaledVector(_strutDir, -rodLen * 0.5);
      s.rod.position.copy(_strutMid);
      s.rod.scale.set(1, rodLen, 1);
      s.rod.quaternion.setFromUnitVectors(_upY, _strutDir);
    }
  }

  function setHoodOpen(open, instant = false) {
    hoodOpenTarget = open ? 1 : 0;
    if (instant) {
      hoodOpenProgress = hoodOpenTarget;
      syncHoodGeometry(hoodOpenProgress);
    }
  }

  function setCabMode(inCab) {
    cabModeActive = Boolean(inCab);
    // Hide exterior interior blocks (seats/dash/gauges/driver), tinted exterior cab glass, AND
    // exterior A/B-pillars & windshield-frame headers so cab-interior.js sees cleanly over the
    // glossy red hood & mirrors with ZERO double-glass haze or doubled red A-pillar bleed!
    interiorGroup.visible = !cabModeActive;
    exteriorCabGlassGroup.visible = !cabModeActive;
    exteriorCabFrameHideGroup.visible = !cabModeActive;
    driverGroup.visible = activeSpec.driverVisible !== false;
  }

  function applyFinish(mat, finish, paintColorObj) {
    if (finish === 'chrome') {
      mat.color.setHex(0xe4ebf4);
      mat.metalness = 0.92;
      mat.roughness = 0.12;
      mat.envMapIntensity = 1.6;
    } else if (finish === 'body') {
      mat.color.copy(paintColorObj);
      mat.metalness = activeSpec.paintMetalness;
      mat.roughness = activeSpec.paintRoughness;
      mat.envMapIntensity = activeSpec.paintEnvMapIntensity || 1.35;
    } else if (finish === 'dark-gray') {
      mat.color.setHex(0x3a4048);
      mat.metalness = 0.36;
      mat.roughness = 0.54;
      mat.envMapIntensity = 1.0;
    } else {
      // Matte-black (#1D1F23) utilitarian 2009 XL trim
      mat.color.setHex(0x1d1f23);
      mat.metalness = 0.08;
      mat.roughness = 0.82;
      mat.envMapIntensity = 0.78;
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

    // Keep grounded contact shadow decal aligned neatly under all 4 tires for both 6.5' & 8.0' beds
    contactShadowMesh.scale.y = (6.86 + bedExtra) / 6.86;
    contactShadowMesh.position.z = 0.13 - bedExtra * 0.5;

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
    if ('clearcoatRoughness' in paintMat && typeof activeSpec.paintClearcoatRoughness === 'number') {
      paintMat.clearcoatRoughness = activeSpec.paintClearcoatRoughness;
    }
    if ('specularIntensity' in paintMat && typeof activeSpec.paintSpecularIntensity === 'number') {
      paintMat.specularIntensity = activeSpec.paintSpecularIntensity;
    }
    if (typeof activeSpec.paintEnvMapIntensity === 'number') {
      paintMat.envMapIntensity = activeSpec.paintEnvMapIntensity;
    }
    paintMat.needsUpdate = true;

    applyFinish(grilleMat, activeSpec.grilleFinish, paintMat.color);
    applyFinish(bumperMat, activeSpec.bumperFinish, paintMat.color);
    applyFinish(flareMat, activeSpec.flareFinish, paintMat.color);

    // Coordinate horizontal grille bar accent ribs cleanly w/ grilleFinish
    if (activeSpec.grilleFinish === 'chrome') {
      grilleBarAccentMat.color.setHex(0xf2f7fd);
      grilleBarAccentMat.metalness = 0.96;
      grilleBarAccentMat.roughness = 0.09;
    } else if (activeSpec.grilleFinish === 'body') {
      grilleBarAccentMat.color.setHex(0xd6dee8);
      grilleBarAccentMat.metalness = 0.90;
      grilleBarAccentMat.roughness = 0.16;
    } else {
      grilleBarAccentMat.color.setHex(0x8a94a2);
      grilleBarAccentMat.metalness = 0.84;
      grilleBarAccentMat.roughness = 0.26;
    }
    grilleBarAccentMat.needsUpdate = true;

    const isAlloy = activeSpec.wheelStyle === 'alloy';
    rimMat.color.setHex(isAlloy ? 0xd6dce4 : 0x8b9096);
    rimMat.metalness = isAlloy ? 0.86 : 0.68;
    rimMat.roughness = isAlloy ? 0.18 : 0.32;
    rimMat.envMapIntensity = isAlloy ? 1.55 : 1.35;
    rimMat.needsUpdate = true;

    rimFaceMat.color.setHex(isAlloy ? 0xe4e9f0 : 0xcfd4dc);
    rimFaceMat.metalness = isAlloy ? 0.86 : 0.68;
    rimFaceMat.roughness = isAlloy ? 0.18 : 0.32;
    rimFaceMat.envMapIntensity = isAlloy ? 1.55 : 1.35;
    rimFaceMat.needsUpdate = true;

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

    const liftMeters = clamp(Number.isFinite(activeSpec.lift) ? activeSpec.lift : 0, 0, 0.25);
    activeSpec.lift = liftMeters;
    dimensions.height = Number((1.95 + liftMeters).toFixed(2));
    sprungPivot.position.y = SPRUNG_PIVOT_Y + liftMeters;

    applyBedLength(activeSpec.bedLength);
  }

  function setHeadlights(on) {
    headlightsOn = Boolean(on);

    headlightMat.emissiveIntensity = headlightsOn ? 2.2 : 0.0;
    headlightBulbMat.emissiveIntensity = headlightsOn ? 4.2 : 0.18;
    projectorLensMat.emissiveIntensity = headlightsOn ? 2.6 : 0.22;
    headlightAmberMat.emissiveIntensity = headlightsOn ? 1.65 : 0.14;
    amberDrlMat.emissiveIntensity = headlightsOn ? 2.2 : 0.45;
    plateMat.emissiveIntensity = headlightsOn ? 0.55 : 0.0;
    chmslCargoMat.emissiveIntensity = headlightsOn ? 0.25 : 0.0;
    gaugeClusterMat.emissiveIntensity = headlightsOn ? 1.65 : 0.95;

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
  syncFuelDoorGeometry(0);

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
  let prevSignedSpeedMph = 0;
  let simTime = 0;
  let smoothBrake = 0;
  let smoothReverse = 0;

  function update(dt, state = {}) {
    const safeDt = clamp(dt || 0, 0, 0.08);
    simTime += safeDt;

    const rawSpeedMph = Number.isFinite(state.speedMph) ? state.speedMph : 0;
    const explicitReverse = typeof state.reversing === 'boolean' ? state.reversing : null;
    const isReversing = explicitReverse !== null ? explicitReverse : rawSpeedMph < -0.25;
    // Support both conventions: { speedMph: -12, reversing: true } AND { speedMph: 12, reversing: true }
    const signedSpeedMph = (explicitReverse === true && rawSpeedMph > 0) ? -rawSpeedMph : rawSpeedMph;
    const absSpeedMph = Math.abs(signedSpeedMph);

    const steerTarget = clamp(Number.isFinite(state.steerAngle) ? state.steerAngle : 0, -0.52, 0.52);
    const braking = Boolean(state.braking);
    const throttle = clamp(Number.isFinite(state.throttle) ? state.throttle : 0, 0, 1);
    const roadPitch = Number.isFinite(state.roadPitch) ? state.roadPitch : 0;
    const offroadDust = clamp(Number.isFinite(state.offroadDust) ? state.offroadDust : 0, 0, 1.5);

    if (typeof state.isNight === 'boolean' && state.isNight !== lastIsNight) {
      lastIsNight = state.isNight;
      setHeadlights(state.isNight);
    }

    // 1. Physically accurate wheel spin (forward OR reverse!) from signedSpeedMph
    const signedSpeedMps = signedSpeedMph * 0.44704;
    wheelSpinAngle = (wheelSpinAngle + (signedSpeedMps / TIRE_RADIUS) * safeDt) % (Math.PI * 2);
    for (const w of allWheelObjects) {
      w.spinGroup.rotation.x = wheelSpinAngle;
    }

    // 2. Smooth front wheel steering (Ackermann inner gain, zero fender clip even at ±0.52 rad!)
    const steerLerp = 1 - Math.exp(-12 * safeDt);
    smoothSteer += (steerTarget - smoothSteer) * steerLerp;
    const ackFL = smoothSteer > 0 ? smoothSteer * 1.07 : smoothSteer * 0.94;
    const ackFR = smoothSteer < 0 ? smoothSteer * 1.07 : smoothSteer * 0.94;
    wheelPivotFL.rotation.y = ackFL;
    wheelPivotFR.rotation.y = ackFR;
    steeringWheelGroup.rotation.z = -smoothSteer * 3.1;

    // 3. Dynamic 4x4 Spring Suspension (clamped cleanly so wheels never clip wheel arches!)
    const accelMphPerSec = safeDt > 0.0005 ? clamp((signedSpeedMph - prevSignedSpeedMph) / safeDt, -35, 35) : 0;
    prevSignedSpeedMph = signedSpeedMph;

    const speedFactor = clamp(absSpeedMph / 55, 0, 1.25);
    const travelDir = signedSpeedMph < -0.25 ? -1 : 1;

    const throttleLift = -throttle * travelDir * 0.024 - accelMphPerSec * 0.00075;
    const brakeDive = braking ? (travelDir * 0.030 * Math.min(1, absSpeedMph / 14 + 0.35)) : 0;
    const gradeTransfer = clamp(-roadPitch * 0.14, -0.022, 0.022);
    const targetPitch = STOCK_4X4_RAKE + clamp(throttleLift + brakeDive + gradeTransfer, -0.042, 0.048);

    const targetRoll = clamp(smoothSteer * travelDir * speedFactor * 0.14, -0.085, 0.085);

    const roadRipple =
      (Math.sin(simTime * 11.5) * 0.004 + Math.sin(simTime * 19.3) * 0.0022) *
      (Math.min(1, absSpeedMph / 40) + offroadDust * 1.6);
    const targetHeave = clamp(roadRipple - (braking ? 0.010 : 0) + throttle * 0.006, -0.022, 0.024);

    pitchVel += ((targetPitch - pitch) * 46 - pitchVel * 9.5) * safeDt;
    pitch += pitchVel * safeDt;

    rollVel += ((targetRoll - roll) * 42 - rollVel * 8.8) * safeDt;
    roll += rollVel * safeDt;

    heaveVel += ((targetHeave - heave) * 72 - heaveVel * 12.5) * safeDt;
    heave += heaveVel * safeDt;

    sprungPivot.rotation.x = pitch;
    sprungPivot.rotation.z = roll;
    sprungPivot.position.y = SPRUNG_PIVOT_Y + (activeSpec.lift || 0) + heave;

    // 4. Flexible Steel Whip Antenna Sway (wind drag + inertial whip)
    const windBend = -travelDir * clamp((signedSpeedMph * signedSpeedMph) / 14500, 0, 0.34);
    const inertiaBend = clamp(-accelMphPerSec * 0.0075, -0.18, 0.18);
    const targetAntPitch = windBend + inertiaBend + Math.sin(simTime * 7.4) * 0.014 * speedFactor;
    const targetAntRoll = clamp(smoothSteer * travelDir * speedFactor * 0.28, -0.22, 0.22);

    antPitchVel += ((targetAntPitch - antPitch) * 68 - antPitchVel * 4.8) * safeDt;
    antPitch += antPitchVel * safeDt;
    antRollVel += ((targetAntRoll - antRoll) * 62 - antRollVel * 4.6) * safeDt;
    antRoll += antRollVel * safeDt;

    antennaPivot.rotation.x = antPitch;
    antennaPivot.rotation.z = antRoll;

    // 5. Layered Rear Taillights, Independent White Reverse Lamps & CHMSL 3rd Brake Flare
    const brakeTarget = braking ? 1.0 : 0.0;
    smoothBrake += (brakeTarget - smoothBrake) * (1 - Math.exp(-18 * safeDt));

    const reverseTarget = isReversing ? 1.0 : 0.0;
    smoothReverse += (reverseTarget - smoothReverse) * (1 - Math.exp(-20 * safeDt));

    const baseTailEmissive = headlightsOn ? 0.90 : 0.08;
    taillightRedMat.emissiveIntensity = baseTailEmissive + smoothBrake * 2.75;
    chmslRedMat.emissiveIntensity = (headlightsOn ? 0.14 : 0.04) + smoothBrake * 2.95;
    brakeGlowLight.intensity = smoothBrake * (headlightsOn ? 3.4 : 1.7);

    // Bright pure white reverse lamp band + subtle rear white reverse ground glow!
    reverseLampMat.emissiveIntensity = 0.02 + smoothReverse * 3.4;
    reverseGlowLight.intensity = smoothReverse * (headlightsOn ? 3.2 : 1.8);

    // 6. Smooth Hinged Hood Swing (0° ↔ 48° on Twin Telescoping Hydraulic Struts!)
    if (Math.abs(hoodOpenTarget - hoodOpenProgress) > 0.0005) {
      const hoodRate = 1 - Math.exp(-7.5 * safeDt);
      hoodOpenProgress += (hoodOpenTarget - hoodOpenProgress) * hoodRate;
      if (Math.abs(hoodOpenTarget - hoodOpenProgress) <= 0.001) {
        hoodOpenProgress = hoodOpenTarget;
      }
      syncHoodGeometry(hoodOpenProgress);
    }

    // 6B. Smooth Articulated Vermilion Red Fuel Door Swing (0° ↔ -85°) + Tethered Screw-Off Gas Cap!
    if (Math.abs(fuelDoorTarget - fuelDoorProgress) > 0.0005) {
      const fuelRate = 1 - Math.exp(-5.5 * safeDt);
      fuelDoorProgress += (fuelDoorTarget - fuelDoorProgress) * fuelRate;
      if (Math.abs(fuelDoorTarget - fuelDoorProgress) <= 0.001) {
        fuelDoorProgress = fuelDoorTarget;
      }
      syncFuelDoorGeometry(fuelDoorProgress);
    }

    // 7. Off-Road Desert Dust Particle System (STRICTLY emits only when off pavement!)
    dustSystem.update(safeDt, rearAxleZ, signedSpeedMph, smoothSteer, offroadDust, headlightsOn);

    // 8. Dual Chrome Exhaust Heat-Shimmer & Warm Vapor Plumes
    exhaustVaporSystem.update(safeDt, signedSpeedMph, throttle, headlightsOn, simTime);
  }

  function dispose() {
    const ownedTextures = [
      texFordOval,
      texMoldedTrim.bumpMap,
      texMoldedTrim.normalMap,
      texMoldedTrim.roughnessMap,
      texHoneycomb.map,
      texHoneycomb.bumpMap,
      texHoneycomb.normalMap,
      texF150Badge,
      tex4x4Decal,
      plateMat.map,
      texBedliner.map,
      texBedliner.bumpMap,
      texBedliner.normalMap,
      texBedliner.roughnessMap,
      texTire.map,
      texTire.bumpMap,
      texTire.normalMap,
      texTire.roughnessMap,
      texRimFace.map,
      texRimFace.bumpMap,
      texRimFace.normalMap,
      texBrakeRotor,
      texHeadlightChrome,
      texHeadlightBlack,
      texAmberMarker,
      texTaillightRed,
      texReverseLamp,
      texGaugeCluster,
      texContactShadow
    ];
    for (const t of ownedTextures) {
      if (t && typeof t.dispose === 'function') t.dispose();
    }
    const disposedGeoms = new Set();
    const disposedMats = new Set();
    rootGroup.traverse((obj) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function' && !disposedGeoms.has(obj.geometry)) {
        disposedGeoms.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of list) {
          if (m && typeof m.dispose === 'function' && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });
  }

  return {
    group: rootGroup,
    update,
    setHeadlights,
    applySpec,
    setCabMode,
    setHoodOpen,
    setFuelDoorOpen,
    isFuelDoorOpen,
    dimensions,
    dispose
  };
}

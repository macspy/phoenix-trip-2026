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
 *     setHoodOpen(open),
 *     dimensions: { length, width, height }
 *   }
 */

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
  antennaHeight: 2.12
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

function createMoldedTrimTextures(THREE) {
  const cBump = makeCanvas(512, 512);
  const cRough = makeCanvas(512, 512);
  if (!cBump || !cRough) return { bumpMap: null, roughnessMap: null };

  const bCtx = cBump.getContext('2d');
  const rCtx = cRough.getContext('2d');

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = 'rgb(212,212,212)';
  rCtx.fillRect(0, 0, 512, 512);

  const rand = makePrng(7331);
  for (let i = 0; i < 16000; i++) {
    const x = Math.floor(rand() * 512);
    const y = Math.floor(rand() * 512);
    const sz = rand() > 0.72 ? 3 : 2;
    const bv = 92 + Math.floor(rand() * 72);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, sz, sz);

    const rv = 194 + Math.floor(rand() * 38);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, sz, sz);
  }

  return {
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 6, repeatY: 6, srgb: false }),
    roughnessMap: finalizeTexture(THREE, cRough, { repeatX: 6, repeatY: 6, srgb: false })
  };
}

function createHoneycombTextures(THREE) {
  const cMap = makeCanvas(512, 512);
  const cBump = makeCanvas(512, 512);
  if (!cMap || !cBump) return { map: null, bumpMap: null };

  const ctx = cMap.getContext('2d');
  const bCtx = cBump.getContext('2d');

  // Deep radiator cavity with faint aluminum core fins behind the honeycomb
  ctx.fillStyle = '#08090b';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(130, 142, 156, 0.08)';
  for (let y = 0; y < 512; y += 8) {
    ctx.fillRect(0, y, 512, 2);
  }

  bCtx.fillStyle = '#080808';
  bCtx.fillRect(0, 0, 512, 512);

  const r = 24;
  const dx = r * Math.sqrt(3);
  const dy = r * 1.5;

  const drawHexGrid = (targetCtx, strokeStyle, lineWidth, offsetY = 0) => {
    targetCtx.strokeStyle = strokeStyle;
    targetCtx.lineWidth = lineWidth;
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

  // Multi-pass beveled honeycomb ribs
  drawHexGrid(ctx, '#1b1d22', 9.5, 1.5);
  drawHexGrid(ctx, '#353942', 4.5, -1.0);
  drawHexGrid(ctx, '#24272d', 3.0, 0.0);

  drawHexGrid(bCtx, '#909090', 9.5, 0);
  drawHexGrid(bCtx, '#f0f0f0', 4.5, 0);

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 3.4, repeatY: 1.4, srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 3.4, repeatY: 1.4, srgb: false })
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

function createBedlinerTextures(THREE) {
  const cMap = makeCanvas(512, 512);
  const cBump = makeCanvas(512, 512);
  if (!cMap || !cBump) return { map: null, bumpMap: null };

  const ctx = cMap.getContext('2d');
  const bCtx = cBump.getContext('2d');

  ctx.fillStyle = '#1b1d20';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, 512, 512);

  // Stamped longitudinal F-150 cargo floor ribs
  for (let x = 0; x < 512; x += 64) {
    const grad = ctx.createLinearGradient(x, 0, x + 64, 0);
    grad.addColorStop(0, '#121417');
    grad.addColorStop(0.22, '#272a2f');
    grad.addColorStop(0.5, '#2e3137');
    grad.addColorStop(0.78, '#202227');
    grad.addColorStop(1, '#121417');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 64, 512);

    const bGrad = bCtx.createLinearGradient(x, 0, x + 64, 0);
    bGrad.addColorStop(0, '#222222');
    bGrad.addColorStop(0.25, '#c8c8c8');
    bGrad.addColorStop(0.5, '#dcdcdc');
    bGrad.addColorStop(0.75, '#b0b0b0');
    bGrad.addColorStop(1, '#222222');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(x, 0, 64, 512);
  }

  // Spray-in polyurethane pebble texture
  const rand = makePrng(4219);
  for (let i = 0; i < 14000; i++) {
    const px = Math.floor(rand() * 512);
    const py = Math.floor(rand() * 512);
    const v = 16 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(px, py, 2, 2);

    const bv = 70 + Math.floor(rand() * 140);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fillRect(px, py, 2, 2);
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 2, repeatY: 3, srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 2, repeatY: 3, srgb: false })
  };
}

/**
 * High-res 1024x512 All-Terrain Tire Albedo + Bump + Roughness Maps.
 * Aligned 100% with LatheGeometry UVs:
 *   u (X: 0..1024) = around tire circumference (360°)
 *   v (Y: 0..512)  = across profile from inner bead -> sidewall -> tread crown -> sidewall -> outer bead!
 */
function createTireTextures(THREE) {
  const W = 1024;
  const H = 512;
  const cMap = makeCanvas(W, H);
  const cBump = makeCanvas(W, H);
  const cRough = makeCanvas(W, H);
  if (!cMap || !cBump || !cRough) {
    return { map: null, bumpMap: null, roughnessMap: null };
  }

  const mCtx = cMap.getContext('2d');
  const bCtx = cBump.getContext('2d');
  const rCtx = cRough.getContext('2d');

  // Base vulcanized dark charcoal rubber (never crushed pure black so 3D form reads clearly!)
  mCtx.fillStyle = '#202226';
  mCtx.fillRect(0, 0, W, H);

  bCtx.fillStyle = '#484848';
  bCtx.fillRect(0, 0, W, H);

  rCtx.fillStyle = 'rgb(220,220,220)';
  rCtx.fillRect(0, 0, W, H);

  // Subtle rubber grain noise across whole tire
  const rand = makePrng(9001);
  for (let i = 0; i < 12000; i++) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H);
    const g = 26 + Math.floor(rand() * 16);
    mCtx.fillStyle = `rgb(${g},${g + 1},${g + 3})`;
    mCtx.fillRect(x, y, 2, 2);
  }

  // ---- TREAD BAND (Y: 162..350 -> v: 0.316..0.684, matches Lathe tread points!) ----
  // Deep void cavity base inside tread region
  mCtx.fillStyle = '#101215';
  mCtx.fillRect(0, 166, W, 180);
  bCtx.fillStyle = '#121212';
  bCtx.fillRect(0, 166, W, 180);
  rCtx.fillStyle = 'rgb(246,246,246)';
  rCtx.fillRect(0, 166, W, 180);

  // 24 staggered P265/70R17 All-Terrain circumferential pitch rows
  const pitchCount = 24;
  const pitchW = W / pitchCount;

  for (let i = 0; i < pitchCount; i++) {
    const x0 = i * pitchW;
    const alt = i % 2;
    const shift = alt ? pitchW * 0.36 : 0;

    // Helper to draw beveled rubber tread lug on albedo, bump, and roughness canvases
    const drawLug = (lx, ly, lw, lh, isShoulder = false) => {
      const drawOne = (ox) => {
        // Albedo lug block
        mCtx.fillStyle = isShoulder ? '#2a2d33' : '#2f3238';
        mCtx.fillRect(ox, ly, lw, lh);
        // Subtle light-grey road contact patina on block center
        mCtx.fillStyle = '#363a41';
        mCtx.fillRect(ox + 2, ly + 2, Math.max(2, lw - 4), Math.max(2, lh - 4));
        // Thin traction sipe cut across lug
        mCtx.fillStyle = '#121417';
        mCtx.fillRect(ox + lw * 0.48, ly + 3, 2, Math.max(2, lh - 6));

        // Bump map raised block w/ crisp bevel
        bCtx.fillStyle = '#a8a8a8';
        bCtx.fillRect(ox, ly, lw, lh);
        bCtx.fillStyle = '#ececec';
        bCtx.fillRect(ox + 2, ly + 2, Math.max(2, lw - 4), Math.max(2, lh - 4));
        bCtx.fillStyle = '#323232';
        bCtx.fillRect(ox + lw * 0.48, ly + 3, 2, Math.max(2, lh - 6));

        // Roughness map (tread block crown slightly smoother than deep dusty void)
        rCtx.fillStyle = 'rgb(192,192,192)';
        rCtx.fillRect(ox + 1, ly + 1, Math.max(2, lw - 2), Math.max(2, lh - 2));
      };
      drawOne(lx);
      if (lx + lw > W) drawOne(lx - W);
      if (lx < 0) drawOne(lx + W);
    };

    // Outer shoulder AT blocks (top & bottom of tread band)
    drawLug(x0 + 3, 168, pitchW - 8, 34, true);
    drawLug(x0 + 3 + (alt ? 6 : -3), 310, pitchW - 8, 34, true);

    // Intermediate interlocking AT blocks
    drawLug(x0 + 4 + shift * 0.45, 209, pitchW - 9, 36, false);
    drawLug(x0 + 4 + (alt ? 0 : pitchW * 0.25), 267, pitchW - 9, 36, false);

    // Center zigzag spine blocks
    drawLug(x0 + 5 + (alt ? 8 : 0), 248, pitchW - 10, 16, false);

    // Sidewall shoulder buttress ribs transitioning into sidewall
    const buttressX = x0 + 6;
    mCtx.fillStyle = '#282b30';
    mCtx.fillRect(buttressX, 134, pitchW * 0.56, 30);
    mCtx.fillRect(buttressX, 348, pitchW * 0.56, 30);

    bCtx.fillStyle = '#b4b4b4';
    bCtx.fillRect(buttressX, 134, pitchW * 0.56, 30);
    bCtx.fillRect(buttressX, 348, pitchW * 0.56, 30);
  }

  // Deep circumferential water channels (keep sharp unbroken grooves)
  for (const gy of [203, 245, 264, 304]) {
    mCtx.fillStyle = '#0d0e11';
    mCtx.fillRect(0, gy, W, 5);
    bCtx.fillStyle = '#0c0c0c';
    bCtx.fillRect(0, gy, W, 5);
    rCtx.fillStyle = 'rgb(248,248,248)';
    rCtx.fillRect(0, gy, W, 5);
  }

  // ---- SIDEWALLS (Inner: Y 22..132, Outer: Y 380..490) ----
  const drawSidewall = (yBase, flipText) => {
    // Concentric rim-guard bead rings
    const ringYs = flipText ? [yBase + 16, yBase + 86, yBase + 98] : [yBase + 92, yBase + 22, yBase + 10];
    for (const ry of ringYs) {
      mCtx.fillStyle = '#292c32';
      mCtx.fillRect(0, ry, W, 4);
      bCtx.fillStyle = '#a0a0a0';
      bCtx.fillRect(0, ry, W, 4);
      rCtx.fillStyle = 'rgb(204,204,204)';
      rCtx.fillRect(0, ry, W, 4);
    }

    // Fine diagonal sidewall micro-ribbing bands
    for (let x = 0; x < W; x += 6) {
      bCtx.fillStyle = 'rgba(135,135,135,0.35)';
      bCtx.fillRect(x, yBase + 26, 2, 14);
      bCtx.fillRect(x, yBase + 66, 2, 14);
    }

    // Embossed molded sidewall lettering (4 clean quadrants around wheel!)
    const labels = ['ALL-TERRAIN  4x4', 'P265/70R17  M+S', 'ALL-TERRAIN  4x4', 'P265/70R17  M+S'];
    for (let q = 0; q < 4; q++) {
      const cx = (q + 0.5) * (W / 4);
      const cy = yBase + 54;
      for (const [targetCtx, color] of [[mCtx, '#424752'], [bCtx, '#d8d8d8']]) {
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

  drawSidewall(22, false);
  drawSidewall(380, true);

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 1, repeatY: 1, srgb: false }),
    roughnessMap: finalizeTexture(THREE, cRough, { repeatX: 1, repeatY: 1, srgb: false })
  };
}

/**
 * 17" Ford XL Styled-Steel Wheel Face Albedo + Bump Maps (512x512).
 */
function createRimFaceTextures(THREE) {
  const cMap = makeCanvas(512, 512);
  const cBump = makeCanvas(512, 512);
  if (!cMap || !cBump) return { map: null, bumpMap: null };

  const ctx = cMap.getContext('2d');
  const bCtx = cBump.getContext('2d');

  // Radial spun steel dish shading
  const rad = ctx.createRadialGradient(256, 256, 30, 256, 256, 254);
  rad.addColorStop(0, '#727880');
  rad.addColorStop(0.32, '#9fa5ad');
  rad.addColorStop(0.42, '#7d838c');
  rad.addColorStop(0.68, '#a6acb4');
  rad.addColorStop(0.86, '#848a92');
  rad.addColorStop(0.95, '#c2c8d0');
  rad.addColorStop(1, '#585e66');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  const bRad = bCtx.createRadialGradient(256, 256, 24, 256, 256, 254);
  bRad.addColorStop(0, '#505050');
  bRad.addColorStop(0.32, '#c8c8c8');
  bRad.addColorStop(0.44, '#888888');
  bRad.addColorStop(0.70, '#d0d0d0');
  bRad.addColorStop(0.90, '#707070');
  bRad.addColorStop(0.96, '#f0f0f0');
  bRad.addColorStop(1, '#404040');
  bCtx.fillStyle = bRad;
  bCtx.fillRect(0, 0, 512, 512);

  // Subtle concentric lathe rings
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1.5;
  for (let r = 46; r < 246; r += 8) {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle recessed stamp outlines around the 7 XL vent slot locations
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const cx = 256 + Math.cos(a) * 168;
    const cy = 256 + Math.sin(a) * 168;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(22, 24, 28, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(225, 232, 240, 0.42)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    bCtx.save();
    bCtx.translate(cx, cy);
    bCtx.rotate(a);
    bCtx.fillStyle = '#202020';
    bCtx.beginPath();
    bCtx.ellipse(0, 0, 28, 36, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  }

  // 6-lug center pocket recess ring
  ctx.strokeStyle = 'rgba(28, 32, 38, 0.48)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(256, 256, 114, 0, Math.PI * 2);
  ctx.stroke();

  return {
    map: finalizeTexture(THREE, cMap, { srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { srgb: false })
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
 * Perfectly circular 12th-gen wheel-arch lip flare (baked geometry so X-flattening never distorts the ZY circle!).
 */
function createWheelArchFlare(THREE, centerZ, centerY, radius, material, side) {
  const arcGeom = new THREE.TorusGeometry(radius + 0.012, 0.042, 8, 24, Math.PI * 1.04);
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
    new THREE.Vector2(RIM_RADIUS - 0.008, -halfW * 0.80),  // 0: inner bead (v=0.00)
    new THREE.Vector2(RIM_RADIUS + 0.026, -halfW * 0.94),  // 1: inner lower sidewall
    new THREE.Vector2(RIM_RADIUS + 0.068, -halfW * 1.00),  // 2: inner mid sidewall
    new THREE.Vector2(TIRE_RADIUS - 0.066, -halfW * 1.01), // 3: inner upper sidewall
    new THREE.Vector2(TIRE_RADIUS - 0.020, -halfW * 0.95), // 4: inner shoulder buttress (v=0.31)
    new THREE.Vector2(TIRE_RADIUS - 0.003, -halfW * 0.78), // 5: inner tread edge (v=0.38)
    new THREE.Vector2(TIRE_RADIUS, -halfW * 0.30),         // 6: tread crown L (EXACT 0.4000)
    new THREE.Vector2(TIRE_RADIUS, halfW * 0.30),          // 7: tread crown R (EXACT 0.4000)
    new THREE.Vector2(TIRE_RADIUS - 0.003, halfW * 0.78),  // 8: outer tread edge (v=0.62)
    new THREE.Vector2(TIRE_RADIUS - 0.020, halfW * 0.95),  // 9: outer shoulder buttress (v=0.69)
    new THREE.Vector2(TIRE_RADIUS - 0.066, halfW * 1.01),  // 10: outer upper sidewall
    new THREE.Vector2(RIM_RADIUS + 0.068, halfW * 1.00),   // 11: outer mid sidewall
    new THREE.Vector2(RIM_RADIUS + 0.026, halfW * 0.94),   // 12: outer lower sidewall
    new THREE.Vector2(RIM_RADIUS - 0.008, halfW * 0.80)    // 13: outer bead (v=1.00)
  ];
  const tireGeom = new THREE.LatheGeometry(pts, 32);
  tireGeom.rotateZ(Math.PI / 2);

  // Sculpted shoulder AT bite blocks (tucked strictly inside r <= 0.3992 so minY stays EXACT 0.0000!)
  const lugGeom = new THREE.BoxGeometry(TIRE_WIDTH * 0.86, 0.018, 0.052);

  const barrelGeom = new THREE.CylinderGeometry(RIM_RADIUS, RIM_RADIUS, TIRE_WIDTH * 0.76, 24, 1, true);
  barrelGeom.rotateZ(Math.PI / 2);

  const lipGeom = new THREE.TorusGeometry(RIM_RADIUS - 0.006, 0.015, 8, 24);
  lipGeom.rotateY(Math.PI / 2);

  // Textured circular steel wheel face disc
  const faceDiscGeom = new THREE.CircleGeometry(RIM_RADIUS - 0.012, 24);
  const faceBackingGeom = new THREE.CylinderGeometry(RIM_RADIUS - 0.013, RIM_RADIUS - 0.013, 0.022, 22);
  faceBackingGeom.rotateZ(Math.PI / 2);

  // Recessed XL vent slots & optional 6-spoke alloy bars
  const slotGeom = new THREE.BoxGeometry(0.014, 0.044, 0.056);
  const spokeGeom = new THREE.BoxGeometry(0.026, RIM_RADIUS * 0.78, 0.044);

  // Center XL black hub cap + chrome beauty ring
  const hubCapGeom = new THREE.CylinderGeometry(0.064, 0.074, 0.052, 16);
  hubCapGeom.rotateZ(Math.PI / 2);

  const hubRingGeom = new THREE.TorusGeometry(0.062, 0.0045, 6, 16);
  hubRingGeom.rotateY(Math.PI / 2);

  const hubBadgeGeom = new THREE.PlaneGeometry(0.054, 0.026);

  // Chamfered 6-lug nuts (authentic Ford 6x135mm bolt circle)
  const lugNutGeom = new THREE.CylinderGeometry(0.010, 0.0125, 0.024, 6);
  lugNutGeom.rotateZ(Math.PI / 2);

  // Vented disc brake rotor + textured outer face
  const rotorGeom = new THREE.CylinderGeometry(0.168, 0.168, 0.018, 20);
  rotorGeom.rotateZ(Math.PI / 2);
  const rotorFaceGeom = new THREE.CircleGeometry(0.167, 20);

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

  // 18 sculpted outer AT shoulder tread lugs (r + halfH = 0.3885 + 0.009 = 0.3975; corner = 0.3983 < 0.4000!)
  const lugCount = 18;
  const lugInst = new THREE.InstancedMesh(geoms.lugGeom, materials.tireLug, lugCount);
  for (let i = 0; i < lugCount; i++) {
    const a = (i / lugCount) * Math.PI * 2;
    const r = TIRE_RADIUS - 0.012; // max outer corner radius 0.3983 <= TIRE_RADIUS (EXACT y = 0.0000!)
    dummy.position.set(0, Math.cos(a) * r, Math.sin(a) * r);
    dummy.rotation.set(a, 0, 0);
    dummy.updateMatrix();
    lugInst.setMatrixAt(i, dummy.matrix);
  }
  lugInst.instanceMatrix.needsUpdate = true;
  spinGroup.add(lugInst);

  // Rim barrel, outer bead lip & stamped 17" XL Grey Styled-Steel face
  spinGroup.add(new THREE.Mesh(geoms.barrelGeom, materials.rim));

  const lipMesh = new THREE.Mesh(geoms.lipGeom, materials.rim);
  lipMesh.position.x = side * (halfW * 0.78);
  spinGroup.add(lipMesh);

  const faceBack = new THREE.Mesh(geoms.faceBackingGeom, materials.rim);
  faceBack.position.x = side * (halfW * 0.42);
  spinGroup.add(faceBack);

  const faceDisc = new THREE.Mesh(geoms.faceDiscGeom, materials.rimFace);
  faceDisc.position.x = side * (halfW * 0.51);
  faceDisc.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  spinGroup.add(faceDisc);

  // 7 authentic XL styled-steel recessed radial cooling slots (1 draw call)
  const steelSlotsInst = new THREE.InstancedMesh(geoms.slotGeom, materials.matteBlack, 7);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const r = RIM_RADIUS * 0.66;
    dummy.position.set(side * (halfW * 0.515), Math.cos(a) * r, Math.sin(a) * r);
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
  const hubCap = new THREE.Mesh(geoms.hubCapGeom, materials.hubCap);
  hubCap.position.x = side * (halfW * 0.62);
  spinGroup.add(hubCap);

  const hubRing = new THREE.Mesh(geoms.hubRingGeom, materials.chrome);
  hubRing.position.x = side * (halfW * 0.80);
  spinGroup.add(hubRing);

  const hubBadge = new THREE.Mesh(geoms.hubBadgeGeom, materials.fordOval);
  hubBadge.position.x = side * (halfW * 0.825);
  hubBadge.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  spinGroup.add(hubBadge);

  // 6 chrome/steel lug nuts — authentic Ford 6x135mm pattern (1 draw call)
  const lugNutsInst = new THREE.InstancedMesh(geoms.lugNutGeom, materials.chrome, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = 0.095;
    dummy.position.set(side * (halfW * 0.58), Math.cos(a) * r, Math.sin(a) * r);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    lugNutsInst.setMatrixAt(i, dummy.matrix);
  }
  lugNutsInst.instanceMatrix.needsUpdate = true;
  spinGroup.add(lugNutsInst);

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

  // Root container: facing +Z forward, bottom of tires at EXACT y = 0.000
  const rootGroup = new THREE.Group();
  rootGroup.name = 'F150_2009_XL_SuperCab_4x4';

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
    bumpMap: texMoldedTrim.bumpMap,
    bumpScale: 0.004,
    roughnessMap: texMoldedTrim.roughnessMap,
    envMapIntensity: 0.48
  });

  const rubberSealMat = new THREE.MeshStandardMaterial({
    color: 0x121316,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.22
  });

  const seamShadowMat = new THREE.MeshStandardMaterial({
    color: 0x0d0e11,
    roughness: 0.98,
    metalness: 0.0,
    envMapIntensity: 0.10
  });

  const wheelLinerMat = new THREE.MeshStandardMaterial({
    color: 0x131417,
    roughness: 0.95,
    metalness: 0.04,
    side: THREE.DoubleSide
  });

  const darkGrayTrimMat = new THREE.MeshStandardMaterial({
    color: 0x2d323a,
    roughness: 0.62,
    metalness: 0.28,
    bumpMap: texMoldedTrim.bumpMap,
    bumpScale: 0.003,
    envMapIntensity: 0.95
  });

  const grilleMat = matteBlackMat.clone();
  const bumperMat = matteBlackMat.clone();
  const flareMat = matteBlackMat.clone();

  const honeycombMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texHoneycomb.map,
    bumpMap: texHoneycomb.bumpMap,
    bumpScale: 0.012,
    roughness: 0.82,
    metalness: 0.16,
    envMapIntensity: 0.85
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6ecf4,
    metalness: 0.94,
    roughness: 0.11,
    envMapIntensity: 1.65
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
    metalness: 0.84,
    roughness: 0.26,
    envMapIntensity: 1.35
  });

  const bedlinerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texBedliner.map,
    bumpMap: texBedliner.bumpMap,
    bumpScale: 0.018,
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
        color: 0xffffff,
        roughness: 0.04,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.95,
        transparent: true,
        opacity: 0.22,
        depthWrite: false
      })
    : new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.06,
        metalness: 0.2,
        transparent: true,
        opacity: 0.22,
        depthWrite: false
      });

  const mirrorGlassMat = new THREE.MeshStandardMaterial({
    color: 0x6c7c8e,
    metalness: 0.86,
    roughness: 0.12,
    envMapIntensity: 1.02
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texTire.map,
    bumpMap: texTire.bumpMap,
    bumpScale: 0.028,
    roughnessMap: texTire.roughnessMap,
    roughness: 0.92,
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
    bumpMap: texRimFace.bumpMap,
    bumpScale: 0.008,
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
    hubCap: hubCapMat,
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

    const caliperBridge = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.056, 0.046), darkGrayTrimMat);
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

  // Exact circular arch cutout angles (bevel = 0.018 -> outer bottom 0.500, outer top 1.310!)
  const fArchStartAngle = Math.PI - Math.asin((0.518 - WHEEL_ARCH_Y) / WHEEL_ARCH_R);
  const fArchEndAngle = Math.asin((0.598 - WHEEL_ARCH_Y) / WHEEL_ARCH_R);
  const fArchRearZ = FRONT_AXLE_Z + Math.cos(fArchStartAngle) * WHEEL_ARCH_R;

  // Front fender spans z = 1.343..2.772 (with 0.018 bevel: z = 1.325..2.790 -> crisp 5mm door gap!)
  const frontFenderShape = new THREE.Shape();
  frontFenderShape.moveTo(1.343, 0.518);
  frontFenderShape.lineTo(fArchRearZ, 0.518);
  frontFenderShape.absarc(FRONT_AXLE_Z, WHEEL_ARCH_Y, WHEEL_ARCH_R, fArchStartAngle, fArchEndAngle, true);
  frontFenderShape.lineTo(2.772, 0.598);
  frontFenderShape.lineTo(2.772, 1.215);
  frontFenderShape.lineTo(2.68, 1.242);
  frontFenderShape.lineTo(1.343, 1.292);
  frontFenderShape.closePath();

  for (const side of [1, -1]) {
    // Fender thickness 0.144 + 2*0.018 bevel = 0.180 -> outer x=0.990, inner x=0.810
    const fender = createSideExtrudedMesh(THREE, frontFenderShape, 0.144, 0.018, paintMat, side, BODY_HALF_W);
    frontClipGroup.add(fender);

    frontClipGroup.add(createWheelArchFlare(THREE, FRONT_AXLE_Z, WHEEL_ARCH_Y, WHEEL_ARCH_R, flareMat, side));
    frontClipGroup.add(createWheelWellLiner(THREE, FRONT_AXLE_Z, WHEEL_ARCH_Y, WHEEL_ARCH_R, wheelLinerMat, side));

    // Crisp front fender lower beltline accent trim (behind front wheel arch)
    const fenderTrim = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.024, 0.14), matteBlackMat);
    fenderTrim.position.set(side * (BODY_HALF_W + 0.002), 0.72, 1.40);
    frontClipGroup.add(fenderTrim);

    // Classic 12th-gen F-150 XL 3D-backed front fender emblem
    const badgeBack = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.082, 0.236), chromeMat);
    badgeBack.position.set(side * (BODY_HALF_W + 0.003), 1.11, 1.48);
    frontClipGroup.add(badgeBack);

    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.242, 0.086), f150BadgeMat);
    badge.position.set(side * (BODY_HALF_W + 0.0095), 1.11, 1.48);
    badge.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    frontClipGroup.add(badge);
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

  // ---- Hinged Vermilion Red Power-Dome Hood (pivots cleanly at rear cowl up to 48°!) ----
  const HOOD_HINGE_Y = 1.302;
  const HOOD_HINGE_Z = 1.325;
  const HOOD_OPEN_ANGLE = -(48 * Math.PI) / 180; // Negative X-rotation lifts +Z nose cleanly upward!

  const hoodPivot = new THREE.Group();
  hoodPivot.name = 'HingedHoodPivot';
  hoodPivot.position.set(0, HOOD_HINGE_Y, HOOD_HINGE_Z);
  frontClipGroup.add(hoodPivot);

  // Sculpted Gloss Clearcoat Hood Deck (local to hoodPivot; width 1.56 + 2*0.018 bevel -> ±0.798,
  // crisp dark shutline against fender inner edges at ±0.810!)
  const hoodBaseShape = new THREE.Shape();
  hoodBaseShape.moveTo(1.345 - HOOD_HINGE_Z, 1.258 - HOOD_HINGE_Y);
  hoodBaseShape.lineTo(2.74 - HOOD_HINGE_Z, 1.202 - HOOD_HINGE_Y);
  hoodBaseShape.lineTo(2.77 - HOOD_HINGE_Z, 1.224 - HOOD_HINGE_Y);
  hoodBaseShape.lineTo(2.68 - HOOD_HINGE_Z, 1.258 - HOOD_HINGE_Y);
  hoodBaseShape.lineTo(1.345 - HOOD_HINGE_Z, 1.308 - HOOD_HINGE_Y);
  hoodBaseShape.closePath();

  const hoodDeckGeom = new THREE.ExtrudeGeometry(hoodBaseShape, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2
  });
  const hoodDeck = new THREE.Mesh(hoodDeckGeom, paintMat);
  hoodDeck.rotation.y = -Math.PI / 2;
  hoodDeck.position.x = 0.78;
  hoodDeck.castShadow = true;
  hoodDeck.receiveShadow = true;
  hoodPivot.add(hoodDeck);

  // Iconic 12th-Gen Raised Power-Dome Center Bulge on Hood!
  const powerDomeShape = new THREE.Shape();
  powerDomeShape.moveTo(1.39 - HOOD_HINGE_Z, 1.292 - HOOD_HINGE_Y);
  powerDomeShape.lineTo(2.66 - HOOD_HINGE_Z, 1.236 - HOOD_HINGE_Y);
  powerDomeShape.lineTo(2.58 - HOOD_HINGE_Z, 1.304 - HOOD_HINGE_Y);
  powerDomeShape.lineTo(1.42 - HOOD_HINGE_Z, 1.362 - HOOD_HINGE_Y);
  powerDomeShape.closePath();

  const powerDomeGeom = new THREE.ExtrudeGeometry(powerDomeShape, {
    depth: 0.94,
    bevelEnabled: true,
    bevelThickness: 0.052,
    bevelSize: 0.024,
    bevelSegments: 3
  });
  const powerDome = new THREE.Mesh(powerDomeGeom, paintMat);
  powerDome.rotation.y = -Math.PI / 2;
  powerDome.position.x = 0.47;
  powerDome.castShadow = true;
  powerDome.receiveShadow = true;
  hoodPivot.add(powerDome);

  // Molded charcoal fiberglass under-hood insulation blanket & chrome striker latch loop (visible when open!)
  const hoodLinerPad = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.018, 1.12), rubberSealMat);
  hoodLinerPad.position.set(0, -0.072, 0.70);
  hoodLinerPad.rotation.x = 0.042;
  hoodPivot.add(hoodLinerPad);

  const hoodLatchLoop = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 6, 12), chromeMat);
  hoodLatchLoop.rotation.y = Math.PI / 2;
  hoodLatchLoop.position.set(0, -0.102, 1.37);
  hoodPivot.add(hoodLatchLoop);

  // Twin dynamically telescoping hydraulic hood-prop struts (anchor on inner fenders -> underside of hood!)
  const hoodStruts = [];
  const strutCylGeom = new THREE.CylinderGeometry(0.011, 0.011, 1.0, 8);
  const strutRodGeom = new THREE.CylinderGeometry(0.0055, 0.0055, 1.0, 8);
  for (const side of [1, -1]) {
    const baseAnchor = new THREE.Vector3(side * 0.79, 1.16, 1.98);
    const hoodAttachLocal = new THREE.Vector3(side * 0.75, -0.055, 0.62);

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

  // ---- Iconic 2009 F-150 Recessed 3-Bar Matte-Black XL Grille + 3D-Framed Ford Blue Oval ----
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 0.97, 2.775);
  frontClipGroup.add(grilleGroup);

  const gTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.064, 0.088), grilleMat);
  gTop.position.set(0, 0.21, 0.01);
  grilleGroup.add(gTop);

  const gBot = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.056, 0.088), grilleMat);
  gBot.position.set(0, -0.20, 0.014);
  grilleGroup.add(gBot);

  for (const side of [1, -1]) {
    const gSide = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.44, 0.090), grilleMat);
    gSide.position.set(side * 0.56, 0.005, 0.01);
    gSide.rotation.z = -side * 0.11;
    grilleGroup.add(gSide);
  }

  // Recessed high-res honeycomb radiator mesh behind the 3 horizontal XL bars
  const grilleBacking = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.39), honeycombMat);
  grilleBacking.position.set(0, 0.005, -0.022);
  grilleGroup.add(grilleBacking);

  // THE 3 ICONIC HORIZONTAL MATTE-BLACK XL GRILLE BARS (stepped sculpted profile)
  const barSpecs = [
    { y: 0.115, h: 0.044, w: 1.07, d: 0.068 },
    { y: 0.005, h: 0.068, w: 1.05, d: 0.074 }, // Bold center bar cradling Ford Blue Oval
    { y: -0.105, h: 0.044, w: 1.02, d: 0.068 }
  ];
  for (const b of barSpecs) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), grilleMat);
    bar.position.set(0, b.y, 0.012);
    bar.castShadow = true;
    grilleGroup.add(bar);
  }

  // Authentic 3D-Framed Ford Blue Oval Badge (chrome outer bezel torus + backing + enamel dome)
  const grilleOvalBacking = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.122, 0.022, 24), chromeMat);
  grilleOvalBacking.rotation.x = Math.PI / 2;
  grilleOvalBacking.scale.set(1.12, 1.0, 0.48);
  grilleOvalBacking.position.set(0, 0.005, 0.052);
  grilleGroup.add(grilleOvalBacking);

  const grilleOvalFrameGeom = new THREE.TorusGeometry(0.116, 0.010, 8, 28);
  grilleOvalFrameGeom.scale(1.12, 0.48, 0.85);
  const grilleOvalFrame = new THREE.Mesh(grilleOvalFrameGeom, chromeMat);
  grilleOvalFrame.position.set(0, 0.005, 0.061);
  grilleGroup.add(grilleOvalFrame);

  const grilleOvalFace = new THREE.Mesh(new THREE.PlaneGeometry(0.246, 0.114), fordOvalMat);
  grilleOvalFace.position.set(0, 0.005, 0.067);
  grilleGroup.add(grilleOvalFace);

  // ---- Crystal Multi-Element 2009 Square-Cut Headlights (3D Reflectors + Amber Corners + Glass Cover) ----
  const hlBulbRingGeom = new THREE.TorusGeometry(0.058, 0.010, 8, 18);
  const hlBulbDotGeom = new THREE.SphereGeometry(0.028, 12, 10);
  const hlLowDotGeom = new THREE.SphereGeometry(0.020, 10, 8);

  for (const side of [1, -1]) {
    const hlGroup = new THREE.Group();
    frontClipGroup.add(hlGroup);

    // Dark recessed perimeter housing frame
    const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.376, 0.13), rubberSealMat);
    hlHousing.position.set(side * 0.79, 0.97, 2.71);
    hlGroup.add(hlHousing);

    // Textured chrome/black dual-parabolic reflector backplate
    const hlMain = new THREE.Mesh(new THREE.BoxGeometry(0.274, 0.354, 0.08), headlightMat);
    hlMain.position.set(side * 0.738, 0.97, 2.735);
    hlGroup.add(hlMain);

    // Real 3D chrome circular projector/halogen reflector shroud + upper crystal bulb dot
    const upperBowlRing = new THREE.Mesh(hlBulbRingGeom, chromeMat);
    upperBowlRing.position.set(side * 0.738, 1.035, 2.778);
    hlGroup.add(upperBowlRing);

    const upperBulb = new THREE.Mesh(hlBulbDotGeom, headlightBulbMat);
    upperBulb.scale.set(1.0, 1.0, 0.65);
    upperBulb.position.set(side * 0.738, 1.035, 2.782);
    hlGroup.add(upperBulb);

    // Lower stacked halogen bulb reflector dot
    const lowerBulb = new THREE.Mesh(hlLowDotGeom, headlightBulbMat);
    lowerBulb.scale.set(1.25, 0.85, 0.65);
    lowerBulb.position.set(side * 0.738, 0.875, 2.780);
    hlGroup.add(lowerBulb);

    // Crisp 3D outboard vertical amber turn-signal / side-marker Fresnel prism wrapping fender corner
    const hlAmberFront = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.344, 0.14), headlightAmberMat);
    hlAmberFront.position.set(side * 0.924, 0.97, 2.712);
    hlGroup.add(hlAmberFront);

    const hlAmberWrap = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.326, 0.175), headlightAmberMat);
    hlAmberWrap.position.set(side * 0.982, 0.97, 2.676);
    hlGroup.add(hlAmberWrap);

    // Smooth crystal polycarbonate outer headlight lens cover catching sky reflections!
    const hlGlassCover = new THREE.Mesh(new THREE.BoxGeometry(0.382, 0.358, 0.016), crystalLensCoverMat);
    hlGlassCover.position.set(side * 0.79, 0.97, 2.796);
    hlGroup.add(hlGlassCover);

    // Body-colored lower headlight filler trim
    const hlFiller = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.066, 0.12), paintMat);
    hlFiller.position.set(side * 0.785, 0.752, 2.735);
    hlGroup.add(hlFiller);
  }

  // ---- Matte-Black Steel Front Bumper, Lower Air Dam & Dual 4x4 Front Tow Hooks ----
  const frontBumperGroup = new THREE.Group();
  frontClipGroup.add(frontBumperGroup);

  const fBumperMain = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.248, 0.22), bumperMat);
  fBumperMain.position.set(0, 0.60, 2.84);
  fBumperMain.castShadow = true;
  fBumperMain.receiveShadow = true;
  frontBumperGroup.add(fBumperMain);

  for (const side of [1, -1]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.244, 0.24), bumperMat);
    corner.position.set(side * 0.94, 0.60, 2.76);
    corner.rotation.y = side * 0.22;
    frontBumperGroup.add(corner);

    // Sculpted front bumper pad inserts flanking center intercooler opening
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.044), darkGrayTrimMat);
    pad.position.set(side * 0.56, 0.60, 2.948);
    frontBumperGroup.add(pad);

    // Recessed matte XL fog-lamp blanking bezels on outer bumper corners
    const fogPocket = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.025, 14), rubberSealMat);
    fogPocket.rotation.x = Math.PI / 2;
    fogPocket.position.set(side * 0.81, 0.59, 2.944);
    frontBumperGroup.add(fogPocket);
  }

  const bumperIntake = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.15, 0.05), rubberSealMat);
  bumperIntake.position.set(0, 0.59, 2.938);
  frontBumperGroup.add(bumperIntake);

  const fBumperTopTrim = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.036, 0.22), darkGrayTrimMat);
  fBumperTopTrim.position.set(0, 0.726, 2.82);
  frontBumperGroup.add(fBumperTopTrim);

  // Lower matte-black chin air dam / valance
  const frontValance = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.115, 0.16), matteBlackMat);
  frontValance.position.set(0, 0.432, 2.79);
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
  // 2C. SUPERCAB BODY, BELTLINE TRIM, WINDOW SEALS, MIRRORS & EXTERIOR CAB GLASS
  // ============================================================================
  const cabGroup = new THREE.Group();
  bodyOrigin.add(cabGroup);

  // Flush continuous automotive beltline (with 0.016 bevel: bottom = 0.500, top = 1.310, front z = 1.320 -> 5mm door gap!)
  // Rear edge reaches z = CAB_BACK_Z - 0.015 (-0.465) leaving a crisp 3cm recessed dark shadow channel to the bed!
  // Lean 0.056m shell thickness keeps inner face at x = ±0.902 for clean in-cab cockpit integration!
  const cabSideShape = new THREE.Shape();
  cabSideShape.moveTo(CAB_BACK_Z + 0.001, 0.516);
  cabSideShape.lineTo(1.304, 0.516);
  cabSideShape.lineTo(1.304, 1.229); // Authentic 12th-gen F-150 dipped front mirror beltline!
  cabSideShape.lineTo(0.93, 1.229);
  cabSideShape.lineTo(0.78, 1.294);
  cabSideShape.lineTo(CAB_BACK_Z + 0.001, 1.294);
  cabSideShape.closePath();

  for (const side of [1, -1]) {
    const cabFlank = createSideExtrudedMesh(THREE, cabSideShape, 0.056, 0.016, paintMat, side, BODY_HALF_W);
    cabGroup.add(cabFlank);

    // Clean rugged matte-black lower rocker trim
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.058, 1.76), matteBlackMat);
    rocker.position.set(side * (BODY_HALF_W - 0.012), 0.506, 0.43);
    cabGroup.add(rocker);

    // Crisp side body beltline protective molding across front & SuperCab half-door
    const beltMolding = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.028, 1.66), matteBlackMat);
    beltMolding.position.set(side * (BODY_HALF_W + 0.002), 0.72, 0.43);
    cabGroup.add(beltMolding);

    // Clean rubber beltline window sill weatherstrips (front dipped sill + rear SuperCab sill)
    const frontSillLower = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.36), rubberSealMat);
    frontSillLower.position.set(side * (BODY_HALF_W - 0.018), 1.252, 1.11);
    cabGroup.add(frontSillLower);

    const frontSillRamp = createStrut(
      THREE,
      [side * (BODY_HALF_W - 0.018), 1.252, 0.935],
      [side * (BODY_HALF_W - 0.018), 1.314, 0.78],
      0.026,
      0.024,
      rubberSealMat,
      false
    );
    cabGroup.add(frontSillRamp);

    const mainSillStrip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 1.20), rubberSealMat);
    mainSillStrip.position.set(side * (BODY_HALF_W - 0.018), 1.314, 0.18);
    cabGroup.add(mainSillStrip);

    // Front full door & SuperCab reverse-hinged rear half-door panel shutlines
    const frontSeam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.74, 0.014), rubberSealMat);
    frontSeam.position.set(side * (BODY_HALF_W - 0.002), 0.87, 1.322);
    cabGroup.add(frontSeam);

    const midSeam = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.79, 0.014), rubberSealMat);
    midSeam.position.set(side * (BODY_HALF_W + 0.002), 0.90, 0.16);
    cabGroup.add(midSeam);

    // Refined Recessed Matte-Black XL Exterior Door Handle (bezel + dark pocket + pull bar + key lock!)
    const handleBezel = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.116, 0.218), matteBlackMat);
    handleBezel.position.set(side * (BODY_HALF_W + 0.003), 1.15, 0.34);
    cabGroup.add(handleBezel);

    const handlePocket = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.068, 0.148), rubberSealMat);
    handlePocket.position.set(side * (BODY_HALF_W + 0.008), 1.148, 0.34);
    cabGroup.add(handlePocket);

    const handlePull = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.034, 0.164), darkGrayTrimMat);
    handlePull.position.set(side * (BODY_HALF_W + 0.020), 1.160, 0.34);
    cabGroup.add(handlePull);

    const keyLock = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.010, 10), chromeMat);
    keyLock.rotation.z = Math.PI / 2;
    keyLock.position.set(side * (BODY_HALF_W + 0.011), 1.112, 0.27);
    cabGroup.add(keyLock);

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

    const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.20, 0.086), matteBlackMat);
    mHead.position.set(side * 0.185, 0.04, -0.05);
    mHead.castShadow = true;
    mirrorGroup.add(mHead);

    const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.188, 0.170), mirrorGlassMat);
    mGlass.position.set(side * 0.185, 0.04, -0.095);
    mGlass.rotation.y = Math.PI;
    mirrorGroup.add(mGlass);

    // Authentic lower blind-spot spotter mirror divider line
    const spotterLine = new THREE.Mesh(new THREE.BoxGeometry(0.186, 0.005, 0.004), rubberSealMat);
    spotterLine.position.set(side * 0.185, -0.008, -0.096);
    mirrorGroup.add(spotterLine);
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

  // Recessed matte-black cab-to-bed shadow baffle (eliminates P0-9 daylight/cream bleed through cab-bed gap!)
  const cabBedShadowBaffle = new THREE.Mesh(new THREE.BoxGeometry(1.93, 0.79, 0.095), seamShadowMat);
  cabBedShadowBaffle.position.set(0, 0.905, -0.482);
  cabGroup.add(cabBedShadowBaffle);

  // ---- Sculpted Tapered SuperCab Greenhouse Pillars, Rubber Drip Rails & Crowned Roof ----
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

  // Exterior windshield/side-window frame pillars & seals hidden cleanly during setCabMode(true)
  // so cab-interior.js's interior A-pillars & headliner frame the view with ZERO doubled-pillar bleed!
  const exteriorCabFrameHideGroup = new THREE.Group();
  exteriorCabFrameHideGroup.name = 'ExteriorCabFrame';
  cabGroup.add(exteriorCabFrameHideGroup);

  for (const side of [1, -1]) {
    // Black rubber roof drip-rail channel strips (kept on outer roof)
    const dripRail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.014, 1.06), rubberSealMat);
    dripRail.position.set(side * (ROOF_HALF_W - 0.14), ROOF_Y + 0.026, (ROOF_FRONT_Z + ROOF_REAR_Z) * 0.5);
    cabGroup.add(dripRail);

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

  // ---- Flush Reflective Tinted Exterior Cab Glass (hidden cleanly during setCabMode(true)!) ----
  const exteriorCabGlassGroup = new THREE.Group();
  exteriorCabGlassGroup.name = 'ExteriorCabGlass';
  cabGroup.add(exteriorCabGlassGroup);

  const windshieldGeom = createQuadGeometry(
    THREE,
    [-0.90, 1.28, 1.295],
    [0.90, 1.28, 1.295],
    [ROOF_HALF_W - 0.03, ROOF_Y - 0.025, ROOF_FRONT_Z + 0.01],
    [-(ROOF_HALF_W - 0.03), ROOF_Y - 0.025, ROOF_FRONT_Z + 0.01]
  );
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

  const interiorDarkMat = new THREE.MeshStandardMaterial({ color: 0x202328, roughness: 0.86 });
  const interiorSeatMat = new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.90 });
  const interiorInsertMat = new THREE.MeshStandardMaterial({ color: 0x505560, roughness: 0.92 });
  const centerStackMat = new THREE.MeshStandardMaterial({ color: 0x5c636e, metalness: 0.45, roughness: 0.42 });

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
  const interiorMirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.036, 0.028), matteBlackMat);
  interiorMirror.position.set(0, 1.908, 0.76);
  interiorGroup.add(interiorMirror);

  // Contoured two-tone XL seats + center armrest console + rear SuperCab jump bench
  for (const sx of [0.44, -0.44]) {
    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.52), interiorSeatMat);
    seatCushion.position.set(sx, 0.84, 0.44);
    interiorGroup.add(seatCushion);

    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.14), interiorSeatMat);
    seatBack.position.set(sx, 1.22, 0.20);
    seatBack.rotation.x = -0.16;
    interiorGroup.add(seatBack);

    const seatInsert = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.025), interiorInsertMat);
    seatInsert.position.set(sx, 1.22, 0.265);
    seatInsert.rotation.x = -0.16;
    interiorGroup.add(seatInsert);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.11), interiorSeatMat);
    headrest.position.set(sx, 1.62, 0.14);
    interiorGroup.add(headrest);
  }

  const centerArmrest = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.22, 0.46), interiorDarkMat);
  centerArmrest.position.set(0, 0.94, 0.36);
  interiorGroup.add(centerArmrest);

  // Rear SuperCab folding bench seat (visible through SuperCab half-door windows!)
  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 0.34), interiorSeatMat);
  rearBench.position.set(0, 0.85, -0.18);
  interiorGroup.add(rearBench);

  const rearBenchBack = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.52, 0.10), interiorSeatMat);
  rearBenchBack.position.set(0, 1.18, -0.34);
  interiorGroup.add(rearBenchBack);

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

  // Unscaled Vermilion Red circular fuel filler door on driver (+X) forward bedside
  // Aligned cleanly to game-engine.js getTruckFuelPortWorldPos (0.98, 1.08, -1.05) w/ dark satin recess!
  const fuelDoorRing = new THREE.Mesh(new THREE.RingGeometry(0.084, 0.096, 24), seamShadowMat);
  fuelDoorRing.position.set(BODY_HALF_W + 0.0035, 1.08, -1.05);
  fuelDoorRing.rotation.y = Math.PI / 2;
  bedFrontBayGroup.add(fuelDoorRing);

  const fuelDoorLid = new THREE.Mesh(new THREE.CircleGeometry(0.084, 24), paintMat);
  fuelDoorLid.position.set(BODY_HALF_W + 0.005, 1.08, -1.05);
  fuelDoorLid.rotation.y = Math.PI / 2;
  bedFrontBayGroup.add(fuelDoorLid);

  const fuelDoorNotch = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.032, 0.012), seamShadowMat);
  fuelDoorNotch.position.set(BODY_HALF_W + 0.006, 1.08, -1.125);
  bedFrontBayGroup.add(fuelDoorNotch);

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

    // Matching bedside beltline molding strip
    const fwdTrim = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.028, baseFrontBayLen), matteBlackMat);
    fwdTrim.position.set(side * (BODY_HALF_W + 0.002), 0.72, -baseFrontBayLen * 0.5);
    bedFrontStretch.add(fwdTrim);
  }

  const fwdFloor = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, baseFrontBayLen + 0.02), bedlinerMat);
  fwdFloor.position.set(0, 0.72, -baseFrontBayLen * 0.5);
  fwdFloor.receiveShadow = true;
  bedFrontStretch.add(fwdFloor);

  // ---- Rear Bed Section (Local Z = 0 is EXACT rearAxleZ!) ----
  // Bevel = 0.015 -> shape Y spans [0.515, 1.295] so outer box is EXACT [0.500, 1.310] flush with fwdWall!
  const rArchAngle = Math.asin((0.515 - WHEEL_ARCH_Y) / WHEEL_ARCH_R);
  const rArchStartAngle = Math.PI - rArchAngle;
  const rArchEndAngle = rArchAngle;
  const rArchRearZ = Math.cos(rArchStartAngle) * WHEEL_ARCH_R;

  const rearBedSideShape = new THREE.Shape();
  rearBedSideShape.moveTo(-1.06, 0.535);
  rearBedSideShape.lineTo(rArchRearZ, 0.515);
  rearBedSideShape.absarc(0, WHEEL_ARCH_Y, WHEEL_ARCH_R, rArchStartAngle, rArchEndAngle, true);
  rearBedSideShape.lineTo(REAR_SECTION_FRONT_LOCAL_Z, 0.515);
  rearBedSideShape.lineTo(REAR_SECTION_FRONT_LOCAL_Z, 1.295);
  rearBedSideShape.lineTo(-1.06, 1.295);
  rearBedSideShape.closePath();

  const rearSpanLen = REAR_SECTION_FRONT_LOCAL_Z + 1.06;
  const rearSpanCenterZ = (REAR_SECTION_FRONT_LOCAL_Z - 1.06) * 0.5;

  for (const side of [1, -1]) {
    const rearSide = createSideExtrudedMesh(THREE, rearBedSideShape, 0.13, 0.015, paintMat, side, BODY_HALF_W);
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

    // Classic 2009 F-150 4x4 Rear Bedside Decal (crisp 512px)
    const decal4x4 = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.175), decal4x4Mat);
    decal4x4.position.set(side * (BODY_HALF_W + 0.005), 1.14, -0.62);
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

  // ---- Tailgate, Recessed Handle, 3D-Framed Ford Blue Oval, F-150 Badge & Multi-Element Taillights ----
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

  const tgHandleBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.112, 0.024), matteBlackMat);
  tgHandleBezel.position.set(0, 1.21, -1.08);
  bedRearSectionGroup.add(tgHandleBezel);

  const tgHandlePocket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.062, 0.012), rubberSealMat);
  tgHandlePocket.position.set(0, 1.208, -1.090);
  bedRearSectionGroup.add(tgHandlePocket);

  const tgHandlePull = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.034, 0.032), darkGrayTrimMat);
  tgHandlePull.position.set(0, 1.22, -1.095);
  bedRearSectionGroup.add(tgHandlePull);

  // 3D-Framed Tailgate Ford Blue Oval
  const tgOvalBase = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.102, 0.020, 22), chromeMat);
  tgOvalBase.rotation.x = Math.PI / 2;
  tgOvalBase.scale.set(1.12, 1.0, 0.48);
  tgOvalBase.position.set(0, 1.01, -1.082);
  bedRearSectionGroup.add(tgOvalBase);

  const tgOvalFrameGeom = new THREE.TorusGeometry(0.096, 0.0085, 8, 24);
  tgOvalFrameGeom.scale(1.12, 0.48, 0.85);
  const tgOvalFrame = new THREE.Mesh(tgOvalFrameGeom, chromeMat);
  tgOvalFrame.position.set(0, 1.01, -1.090);
  bedRearSectionGroup.add(tgOvalFrame);

  const tgOvalFace = new THREE.Mesh(new THREE.PlaneGeometry(0.208, 0.096), fordOvalMat);
  tgOvalFace.position.set(0, 1.01, -1.096);
  tgOvalFace.rotation.y = Math.PI;
  bedRearSectionGroup.add(tgOvalFace);

  // 3D-Backed Tailgate F-150 XL Badge
  const tgF150Back = new THREE.Mesh(new THREE.BoxGeometry(0.216, 0.072, 0.009), chromeMat);
  tgF150Back.position.set(0.58, 0.85, -1.080);
  bedRearSectionGroup.add(tgF150Back);

  const tgF150 = new THREE.Mesh(new THREE.PlaneGeometry(0.222, 0.078), f150BadgeMat);
  tgF150.position.set(0.58, 0.85, -1.087);
  tgF150.rotation.y = Math.PI;
  bedRearSectionGroup.add(tgF150);

  // Multi-Element 12th-Gen Stacked Taillights (Upper Red + Independent White Reverse Band + Lower Red + Glass Cover!)
  for (const side of [1, -1]) {
    const tlGroup = new THREE.Group();
    tlGroup.position.set(side * 0.902, 1.04, -1.032);
    bedRearSectionGroup.add(tlGroup);

    // Matte-black perimeter gasket housing wrapping rear corner
    const tlFrame = new THREE.Mesh(new THREE.BoxGeometry(0.186, 0.478, 0.132), rubberSealMat);
    tlGroup.add(tlFrame);

    // Upper ruby-red Fresnel brake/tail chamber
    const tlUpper = new THREE.Mesh(new THREE.BoxGeometry(0.166, 0.175, 0.118), taillightRedMat);
    tlUpper.position.set(0, 0.135, -0.012);
    tlGroup.add(tlUpper);

    // Center crystal-white independent reverse-lamp band (blazes bright white when reversing === true!)
    const tlReverse = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.072, 0.116), reverseLampMat);
    tlReverse.position.set(0, 0.002, -0.013);
    tlGroup.add(tlReverse);

    // Lower ruby-red Fresnel brake/tail chamber
    const tlLower = new THREE.Mesh(new THREE.BoxGeometry(0.166, 0.165, 0.118), taillightRedMat);
    tlLower.position.set(0, -0.132, -0.012);
    tlGroup.add(tlLower);

    // Smooth glossy outer polycarbonate clear cover shell catching sky reflections
    const tlCover = new THREE.Mesh(new THREE.BoxGeometry(0.178, 0.464, 0.014), crystalLensCoverMat);
    tlCover.position.set(0, 0, -0.074);
    tlGroup.add(tlCover);

    // Side-wrap ruby red marker glow visible from side profile
    const tlSideWrap = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.44, 0.105), taillightRedMat);
    tlSideWrap.position.set(side * 0.088, 0, 0.002);
    tlGroup.add(tlSideWrap);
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

  const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.23, 20), tireLugMat);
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

  // ============================================================================
  // 5. LIVE SPEC APPLICATION (`applySpec`), `setCabMode(inCab)`, `setHoodOpen(open)` & HEADLIGHTS
  // ============================================================================
  let headlightsOn = false;
  let lastIsNight = null;
  let cabModeActive = false;
  let hoodOpenTarget = 0; // 0 = closed, 1 = open (48°)
  let hoodOpenProgress = 0;

  const _strutTip = new THREE.Vector3();
  const _strutDir = new THREE.Vector3();
  const _strutMid = new THREE.Vector3();
  const _upY = new THREE.Vector3(0, 1, 0);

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

    applyBedLength(activeSpec.bedLength);
  }

  function setHeadlights(on) {
    headlightsOn = Boolean(on);

    headlightMat.emissiveIntensity = headlightsOn ? 2.2 : 0.0;
    headlightBulbMat.emissiveIntensity = headlightsOn ? 3.8 : 0.15;
    headlightAmberMat.emissiveIntensity = headlightsOn ? 1.55 : 0.10;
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
    sprungPivot.position.y = SPRUNG_PIVOT_Y + heave;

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

    // 7. Off-Road Desert Dust Particle System (STRICTLY emits only when off pavement!)
    dustSystem.update(safeDt, rearAxleZ, signedSpeedMph, smoothSteer, offroadDust, headlightsOn);
  }

  return {
    group: rootGroup,
    update,
    setHeadlights,
    applySpec,
    setCabMode,
    setHoodOpen,
    dimensions
  };
}

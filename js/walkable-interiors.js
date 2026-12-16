// =============================================================================
// site/js/walkable-interiors.js
// Hyper-Realistic Photo-Accurate 3D Gas Stations, Walk-In C-Store Interiors
// & Real-Time Dynamic 3D Nozzle/Hose Fuel Pumping (Three.js 0.170.0 ESM)
//
// Locked 100% to:
//   - research/09-hyperreal-site-photo-recon.md (exact facades, canopies, food tenants!)
//   - site/js/world-terrain.js stationPads (64m x 74m dead-flat pads, local +X = highway,
//     local Y = 0.00 top surface, sweeping ramp enters at local X = +21.5, pitStop at X = +14)
//   - Zero external image fetches · Zero PII · >= 0.04m sign stand-off · Instanced 60 FPS
//
// Stations:
//   1. Costco #677 Burbank     (1051 W Burbank Blvd · Exit 146B · $4.839 Reg 87)
//   2. Costco #441 Palm Desert (72800 Dinah Shore Dr · Exit 131 · $4.159 Reg 87 + Solar Carports)
//   3. Love's #207 Coachella   (45761 Dillon Rd · Exit 146 · $4.299/$3.989 · Walk-In + Carl's Jr.)
//   4. Love's #286 Quartzsite  (760 S Quartzsite Blvd · Exit 17 · $3.099/$2.849 · SHOWPIECE Walk-In + Subway + Chester's!)
//   5. Pilot #328 Quartzsite   (1201 W Main St · Opposite Exit 17 · $3.099 [E15] TRAP + Taco Bell!)
// =============================================================================

// -----------------------------------------------------------------------------
// 1. VERIFIED PHOTO-ACCURATE ARCHITECTURAL PROFILES
// -----------------------------------------------------------------------------
const STATION_PROFILES = {
  burbank: {
    id: 'burbank',
    brand: 'costco',
    title: 'COSTCO #677 BURBANK',
    shortTitle: 'Costco Burbank',
    address: '1051 W Burbank Blvd · I-5 Exit 146B',
    priceStr: '4.83',
    priceFrac: '9',
    priceNum: 4.839,
    altPriceLabel: 'PREM 91 · $5.19⁹',
    netNote: 'MEMBERS ONLY · VISA / PIN DEBIT · LAUNCH SPLASH 11–12 GAL',
    canopyClearance: 5.5,
    canopyW: 21.0,
    canopyD: 32.0,
    islandXs: [9.0, 18.2],
    pumpsPerIsland: 4, // 8 double-sided dispensers = 16 fueling positions (exact photo-recon!)
    storeW: 15.0,
    storeD: 40.0,
    storeH: 9.6,
    wallStyle: 'tiltup_concrete',
    wallColor: '#d8d6d0',
    wallBandColor: '#c4c2bc',
    trimColor: '#e31837',
    accentColor: '#005daa',
    fasciaBg: '#eceeef',
    fasciaStripe: '#e31837',
    fasciaTop: '#005daa',
    pylonH: 15.5,
    hasWalkInCStore: false,
    hasPalms: false,
    hasSolarCarports: false,
    hasStallLights: true,
    vestibuleSign: 'WAREHOUSE ENTRANCE · TIRE CENTER · $1.50 FOOD COURT',
    vestibulePrompt: 'Check Costco #677 Burbank Outdoor Food Court & Warehouse Entrance',
    foodTenants: null,
  },
  palmdesert: {
    id: 'palmdesert',
    brand: 'costco',
    title: 'COSTCO #441 PALM DESERT',
    shortTitle: 'Costco Palm Desert',
    address: '72800 Dinah Shore Dr · I-10 Exit 131',
    priceStr: '4.15',
    priceFrac: '9',
    priceNum: 4.159,
    altPriceLabel: 'PREM 91 · $4.49⁹',
    netNote: 'CHEAPEST CA REG 87 · SPLASH 9–11 GAL + RESTROOMS (REST AREAS CLOSED!)',
    canopyClearance: 5.5,
    canopyW: 21.0,
    canopyD: 32.0,
    islandXs: [9.0, 18.2],
    pumpsPerIsland: 4,
    storeW: 15.0,
    storeD: 40.0,
    storeH: 9.4,
    wallStyle: 'desert_stucco',
    wallColor: '#ddd0bc',
    wallBandColor: '#cbbba2',
    trimColor: '#b85536',
    accentColor: '#005daa',
    fasciaBg: '#f0efea',
    fasciaStripe: '#e31837',
    fasciaTop: '#005daa',
    pylonH: 16.0,
    hasWalkInCStore: false,
    hasPalms: true,
    hasSolarCarports: true,
    hasStallLights: true,
    vestibuleSign: 'RESTROOMS · OUTDOOR FOOD COURT $1.50 HOT DOG · WAREHOUSE',
    vestibulePrompt: 'Visit Costco #441 Palm Desert Restrooms & $1.50 Food Court Patio',
    foodTenants: null,
  },
  coachella: {
    id: 'coachella',
    brand: 'loves',
    title: "LOVE'S #207 COACHELLA",
    shortTitle: "Love's Coachella",
    address: '45761 Dillon Rd · I-10 Exit 146',
    priceStr: '4.29',
    priceFrac: '9',
    priceNum: 4.299,
    netAppPrice: 3.989,
    dieselStr: '5.19⁹',
    altPriceLabel: 'DSL $5.19⁹ · -10¢ APP → $3.98⁹ NET',
    netNote: "24/7 NON-MEMBER · LOVE'S APP -10¢ + PAYPAL 5% = $3.989 NET!",
    canopyClearance: 6.0,
    canopyW: 20.0,
    canopyD: 28.0,
    islandXs: [9.2, 18.2],
    pumpsPerIsland: 4,
    storeW: 15.0,
    storeD: 18.0,
    storeH: 4.35,
    parapetH: 1.55,
    wallStyle: 'loves_remodel',
    wallColor: '#d8c3a5',
    wainscotColor: '#45484e',
    trimColor: '#d61a1f',
    accentColor: '#ffd100',
    fasciaBg: '#ffd100',
    fasciaStripe: '#d61a1f',
    fasciaTop: '#ffffff',
    pylonH: 24.5,
    hasWalkInCStore: true,
    hasTruckDieselBay: true,
    hasPalms: true,
    isShowpiece: false,
    coolerDoors: 10,
    muralSubtitle: "COACHELLA #207 · I-10 EXIT 146 · CARL'S JR. INSIDE · 24/7",
    pylonFooter: "CARL'S JR. · FRESH COFFEE · 24/7",
    foodTenants: [
      {
        id: 'carlsjr',
        name: "CARL'S JR.",
        tagline: 'CHARBROILED BURGERS · HAPPY STAR',
        brandBg: '#18181b',
        brandHeader: '#d61a1f',
        brandAccent: '#ffd100',
        textColor: '#ffffff',
        hasStarLogo: true,
        items: [
          'FAMOUS STAR W/ CHEESE COMBO · $10.49',
          'WESTERN BACON CHEESEBURGER · $11.29',
          'CRISPY CHICKEN TENDERS (5 PC) · $8.99',
          'CRISSCUT FRIES & HAND-SCOOPED SHAKE · 24/7',
        ],
        prompt: "Check Carl's Jr. Walk-Up Counter inside Love's #207 Coachella",
      },
    ],
  },
  quartzsite: {
    id: 'quartzsite',
    brand: 'loves',
    title: "LOVE'S #286 QUARTZSITE",
    shortTitle: "Love's Quartzsite",
    address: '760 S Quartzsite Blvd · I-10 Exit 17',
    priceStr: '3.09',
    priceFrac: '9',
    priceNum: 3.099,
    netAppPrice: 2.849,
    dieselStr: '3.49⁹',
    altPriceLabel: 'DSL $3.49⁹ · -10¢ APP → $2.84⁹ NET!',
    netNote: "CROWN STOP · PURE REG 87 (NO E15!) · FILL TO 36 GAL · $2.849 NET!",
    canopyClearance: 6.2,
    canopyW: 21.0,
    canopyD: 30.0,
    islandXs: [9.0, 18.2],
    pumpsPerIsland: 4,
    storeW: 16.0,
    storeD: 20.0,
    storeH: 4.45,
    parapetH: 1.65,
    wallStyle: 'loves_remodel',
    wallColor: '#dcc6a8',
    wainscotColor: '#42454b',
    trimColor: '#d61a1f',
    accentColor: '#ffd100',
    fasciaBg: '#ffd100',
    fasciaStripe: '#d61a1f',
    fasciaTop: '#ffffff',
    pylonH: 27.0,
    hasWalkInCStore: true,
    hasTruckDieselBay: true,
    hasPalms: false,
    isShowpiece: true,
    coolerDoors: 12,
    muralSubtitle: "QUARTZSITE #286 · EXIT 17 · SUBWAY & CHESTER'S INSIDE · 24/7",
    pylonFooter: "SUBWAY · CHESTER'S CHICKEN · 24/7",
    foodTenants: [
      {
        id: 'subway',
        name: 'SUBWAY',
        tagline: 'FRESHLY MADE FOOTLONGS · EAT FRESH',
        brandBg: '#005b16',
        brandHeader: '#008c15',
        brandAccent: '#ffc600',
        textColor: '#ffffff',
        items: [
          'ITALIAN B.M.T. FOOTLONG · $9.99',
          'STEAK & CHEESE TOASTED · $10.99',
          'TURKEY BREAST + CHIPS & DRINK · $11.49',
        ],
        prompt: "Check Subway & Chester's Chicken Food Court inside Love's #286",
      },
      {
        id: 'chesters',
        name: "CHESTER'S CHICKEN",
        tagline: 'HOT CRISPY TENDERS · POTATO WEDGES',
        brandBg: '#8c0c1f',
        brandHeader: '#c8102e',
        brandAccent: '#ffcc00',
        textColor: '#ffffff',
        items: [
          '4-PC CRISPY CHICKEN TENDERS · $8.49',
          '2-PC BONE-IN + POTATO WEDGES · $7.99',
          'HONEY BUTTER BISCUIT + GRAVY · $2.49',
        ],
        prompt: "Check Chester's Chicken Hot Case inside Love's #286 Quartzsite",
      },
    ],
  },
  pilot_e15: {
    id: 'pilot_e15',
    brand: 'pilot',
    title: 'PILOT #328 QUARTZSITE [E15]',
    shortTitle: 'Pilot #328 [E15]',
    address: '1201 W Main St · North of I-10 Exit 17',
    priceStr: '3.09',
    priceFrac: '9',
    priceNum: 3.099,
    altPriceLabel: '⚠ UNL 88 [E15] · NOT REG 87!',
    netNote: "DO NOT USE IN 2009 F-150! $3.099 IS E15 (15% ETHANOL) — USE LOVE'S #286!",
    canopyClearance: 6.0,
    canopyW: 19.5,
    canopyD: 26.0,
    islandXs: [9.2, 18.2],
    pumpsPerIsland: 4,
    storeW: 14.0,
    storeD: 17.0,
    storeH: 4.3,
    parapetH: 1.5,
    wallStyle: 'pilot_stucco',
    wallColor: '#dfd3c1',
    wainscotColor: '#5c5855',
    trimColor: '#c8102e',
    accentColor: '#ffcc00',
    fasciaBg: '#f5f5f5',
    fasciaStripe: '#c8102e',
    fasciaTop: '#ffcc00',
    pylonH: 24.0,
    hasWalkInCStore: true,
    hasTruckDieselBay: true,
    hasPalms: false,
    isShowpiece: false,
    isE15Warning: true,
    coolerDoors: 8,
    muralSubtitle: 'PILOT #328 · ⚠ $3.09⁹ IS E15 (15% ETHANOL) — SKIP FOR 2009 F-150!',
    pylonFooter: 'TACO BELL · ⚠ $3.09⁹ IS [E15]!',
    foodTenants: [
      {
        id: 'tacobell',
        name: 'TACO BELL',
        tagline: 'LIVE MÁS · WALK-UP COUNTER',
        brandBg: '#3b0764',
        brandHeader: '#702082',
        brandAccent: '#ec4899',
        textColor: '#ffffff',
        items: [
          '⚠ REMINDER: $3.09⁹ PUMP OUTSIDE IS [E15]!',
          'CRUNCHWRAP SUPREME COMBO · $9.49',
          'CHEESY GORDITA CRUNCH · $4.99',
          "BAJA BLAST FREEZE · FUEL AT LOVE'S #286!",
        ],
        prompt: "Inspect Pilot #328 & Taco Bell — Reminder: Pump Reg 87 at Love's #286!",
      },
    ],
  },
};

function resolveStationProfile(pad) {
  const rawId = String(pad?.id || '').toLowerCase();
  if (rawId.includes('burbank') || rawId === 'costco_burbank') return STATION_PROFILES.burbank;
  if (rawId.includes('palm') || rawId === 'costco_palmdesert') return STATION_PROFILES.palmdesert;
  if (rawId.includes('coachella') || rawId === 'loves_coachella') return STATION_PROFILES.coachella;
  if (rawId.includes('pilot') || rawId.includes('e15')) return STATION_PROFILES.pilot_e15;
  if (rawId.includes('quartzsite') || rawId.includes('loves')) return STATION_PROFILES.quartzsite;
  return STATION_PROFILES.quartzsite;
}

// -----------------------------------------------------------------------------
// 2. INSTANCED MESH BATCH HELPER (Cuts Draw Calls by ~5× for Locked 60 FPS!)
// -----------------------------------------------------------------------------
function addInstancedBatch(THREE, parent, geo, mat, transforms, castShadow = false, receiveShadow = false) {
  if (!transforms || transforms.length === 0) return null;
  const inst = new THREE.InstancedMesh(geo, mat, transforms.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    dummy.position.set(t.x || 0, t.y || 0, t.z || 0);
    dummy.rotation.set(t.rx || 0, t.ry || 0, t.rz || 0);
    dummy.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (typeof inst.computeBoundingBox === 'function') inst.computeBoundingBox();
  if (typeof inst.computeBoundingSphere === 'function') inst.computeBoundingSphere();
  inst.castShadow = castShadow;
  inst.receiveShadow = receiveShadow;
  parent.add(inst);
  return inst;
}

// -----------------------------------------------------------------------------
// 3. HEADLESS-SAFE CANVAS & PROCEDURAL PBR TEXTURE ENGINE
// -----------------------------------------------------------------------------
function makeCanvas2D(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext && c.getContext('2d');
  if (!ctx) return null;
  return { canvas: c, ctx };
}

function toTexture(THREE, bundle, { repeatX = 1, repeatY = 1, srgb = true } = {}, tracker = null) {
  if (!bundle || !bundle.canvas) return null;
  const tex = new THREE.CanvasTexture(bundle.canvas);
  tex.anisotropy = 4;
  if (srgb && THREE.SRGBColorSpace) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  if (tracker) tracker.push(tex);
  return tex;
}

function seededRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawLovesEchoHeart(ctx, cx, cy, size) {
  ctx.save();
  ctx.translate(cx, cy);
  const pathHeart = (s) => {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.38);
    ctx.bezierCurveTo(-s * 0.6, -s * 0.04, -s * 0.56, -s * 0.52, -s * 0.24, -s * 0.52);
    ctx.bezierCurveTo(-s * 0.08, -s * 0.52, 0, -s * 0.36, 0, -s * 0.23);
    ctx.bezierCurveTo(0, -s * 0.36, s * 0.08, -s * 0.52, s * 0.24, -s * 0.52);
    ctx.bezierCurveTo(s * 0.56, -s * 0.52, s * 0.6, -s * 0.04, 0, s * 0.38);
    ctx.closePath();
  };
  pathHeart(size * 1.18);
  ctx.fillStyle = '#ffd100';
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.045);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  pathHeart(size * 0.98);
  ctx.fillStyle = '#f97316';
  ctx.fill();

  pathHeart(size * 0.78);
  ctx.fillStyle = '#d61a1f';
  ctx.fill();
  ctx.restore();
}

function drawStarIcon(ctx, cx, cy, rOuter, rInner, fill) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function createTiltUpConcreteTextures(THREE, baseHex, bandHex, tracker) {
  const bMap = makeCanvas2D(512, 512);
  const bBump = makeCanvas2D(512, 512);
  if (!bMap || !bBump) return { map: null, bumpMap: null };

  const rng = seededRng(677);
  const ctx = bMap.ctx;
  const btx = bBump.ctx;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  btx.fillStyle = '#888888';
  btx.fillRect(0, 0, 512, 512);

  const cols = 4;
  const cw = 512 / cols;
  for (let c = 0; c < cols; c++) {
    const shade = (rng() - 0.5) * 14;
    ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade / 255})` : `rgba(25,25,30,${-shade / 255})`;
    ctx.fillRect(c * cw + 2, 0, cw - 4, 512);
    ctx.fillStyle = 'rgba(70,70,74,0.35)';
    ctx.fillRect(c * cw, 0, 3, 512);
    btx.fillStyle = '#383838';
    btx.fillRect(c * cw, 0, 3, 512);
  }
  ctx.fillStyle = bandHex;
  ctx.fillRect(0, 360, 512, 152);
  for (const ry of [120, 240, 356, 434]) {
    ctx.fillStyle = 'rgba(65,64,62,0.42)';
    ctx.fillRect(0, ry, 512, 5);
    btx.fillStyle = '#2e2e2e';
    btx.fillRect(0, ry, 512, 5);
  }
  for (let i = 0; i < 2800; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(35,35,38,0.06)';
    ctx.fillRect(px, py, 2, 2);
    btx.fillStyle = rng() > 0.5 ? 'rgba(205,205,205,0.2)' : 'rgba(70,70,70,0.2)';
    btx.fillRect(px, py, 2, 2);
  }

  return {
    map: toTexture(THREE, bMap, { repeatX: 4, repeatY: 1, srgb: true }, tracker),
    bumpMap: toTexture(THREE, bBump, { repeatX: 4, repeatY: 1, srgb: false }, tracker),
  };
}

function createStuccoMasonryTextures(THREE, wallHex, wainscotHex, repeatX, tracker) {
  const bMap = makeCanvas2D(512, 512);
  const bBump = makeCanvas2D(512, 512);
  if (!bMap || !bBump) return { map: null, bumpMap: null };

  const rng = seededRng(2861);
  const ctx = bMap.ctx;
  const btx = bBump.ctx;

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 512, 512);
  btx.fillStyle = '#868686';
  btx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3600; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    const sz = 1 + rng() * 3;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.065)' : 'rgba(80,60,40,0.065)';
    ctx.fillRect(px, py, sz, sz);
    btx.fillStyle = rng() > 0.5 ? 'rgba(185,185,185,0.22)' : 'rgba(95,95,95,0.22)';
    btx.fillRect(px, py, sz, sz);
  }

  if (wainscotHex) {
    const wy = 372;
    ctx.fillStyle = '#c8bfb2';
    ctx.fillRect(0, wy - 9, 512, 10);
    ctx.fillStyle = wainscotHex;
    ctx.fillRect(0, wy, 512, 512 - wy);

    const rows = 7;
    const cols = 10;
    const rh = (512 - wy) / rows;
    const cw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * cw + off;
        const by = wy + r * rh;
        const delta = (rng() - 0.5) * 28;
        ctx.fillStyle = delta > 0 ? `rgba(255,255,255,${delta / 255})` : `rgba(10,12,16,${-delta / 255})`;
        ctx.fillRect(bx + 2, by + 2, cw - 3, rh - 3);
        ctx.strokeStyle = 'rgba(205,205,210,0.34)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx + 1, by + 1, cw - 2, rh - 2);
        btx.fillStyle = '#bdbdbd';
        btx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
      }
    }
  }

  return {
    map: toTexture(THREE, bMap, { repeatX, repeatY: 1, srgb: true }, tracker),
    bumpMap: toTexture(THREE, bBump, { repeatX, repeatY: 1, srgb: false }, tracker),
  };
}

function createCStoreTileTexture(THREE, tracker) {
  const b = makeCanvas2D(512, 512);
  if (!b) return null;
  const { ctx } = b;
  const rng = seededRng(909);

  ctx.fillStyle = '#e7dfd2';
  ctx.fillRect(0, 0, 512, 512);
  const n = 4;
  const step = 512 / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ebe3d6' : '#e0d7c8';
      ctx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);
    }
  }
  const flecks = ['#c5baa9', '#a59a89', '#f7f3eb', '#887f72', '#d2c2aa'];
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = flecks[Math.floor(rng() * flecks.length)];
    const sz = 1 + rng() * 2.4;
    ctx.fillRect(rng() * 512, rng() * 512, sz, sz);
  }
  ctx.strokeStyle = 'rgba(105,98,88,0.42)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(512, i * step);
    ctx.stroke();
  }
  return toTexture(THREE, b, { repeatX: 7, repeatY: 7, srgb: true }, tracker);
}

function createAcousticCeilingTexture(THREE, tracker) {
  const b = makeCanvas2D(512, 512);
  if (!b) return null;
  const { ctx } = b;
  ctx.fillStyle = '#ecebe6';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#c8c6be';
  ctx.lineWidth = 4;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  return toTexture(THREE, b, { repeatX: 4, repeatY: 4, srgb: true }, tracker);
}

function createInteriorPanelTexture(THREE, accentHex, tracker) {
  const b = makeCanvas2D(512, 512);
  if (!b) return null;
  const { ctx } = b;
  ctx.fillStyle = '#f5f0e6';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#ddd4c5';
  ctx.fillRect(0, 352, 512, 160);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 82, 512, 16);
  ctx.fillStyle = '#b9afa0';
  ctx.fillRect(0, 344, 512, 8);
  ctx.fillStyle = '#333230';
  ctx.fillRect(0, 492, 512, 20);
  return toTexture(THREE, b, { repeatX: 3, repeatY: 1, srgb: true }, tracker);
}

function createSolarPanelTexture(THREE, tracker) {
  const b = makeCanvas2D(256, 256);
  if (!b) return null;
  const { ctx } = b;
  ctx.fillStyle = '#122645';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  return toTexture(THREE, b, { repeatX: 4, repeatY: 2, srgb: true }, tracker);
}

function createCostcoWarehouseSignTex(THREE, subtitle, tracker) {
  const b = makeCanvas2D(1024, 256);
  if (!b) return null;
  const { ctx } = b;
  ctx.fillStyle = '#f8f7f3';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#e31837';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 1008, 240);

  ctx.font = 'italic 900 116px "Space Grotesk", Arial, sans-serif';
  ctx.fillStyle = '#e31837';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('COSTCO', 512, 84);

  ctx.fillStyle = '#005daa';
  ctx.font = '900 52px "Space Grotesk", Arial, sans-serif';
  ctx.fillText('WHOLESALE', 512, 160);

  ctx.fillStyle = '#e31837';
  ctx.fillRect(184, 142, 108, 8);
  ctx.fillRect(184, 156, 108, 8);
  ctx.fillRect(184, 170, 108, 8);
  ctx.fillRect(732, 142, 108, 8);
  ctx.fillRect(732, 156, 108, 8);
  ctx.fillRect(732, 170, 108, 8);

  ctx.fillStyle = '#1e293b';
  ctx.font = '800 22px "Inter", Arial, sans-serif';
  ctx.fillText(subtitle, 512, 218);
  return toTexture(THREE, b, { srgb: true }, tracker);
}

function createCanopyFasciaTex(THREE, profile, tracker) {
  const b = makeCanvas2D(1024, 192);
  if (!b) return null;
  const { ctx } = b;

  if (profile.brand === 'costco') {
    ctx.fillStyle = '#eceeef';
    ctx.fillRect(0, 0, 1024, 192);
    ctx.fillStyle = '#005daa';
    ctx.fillRect(0, 0, 1024, 24);
    ctx.fillStyle = '#e31837';
    ctx.fillRect(0, 162, 1024, 30);

    ctx.font = 'italic 900 72px "Space Grotesk", Arial, sans-serif';
    ctx.fillStyle = '#e31837';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('COSTCO', 48, 94);

    ctx.fillStyle = '#005daa';
    ctx.font = '900 54px "Space Grotesk", Arial, sans-serif';
    ctx.fillText('GASOLINE', 362, 96);

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 32px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`REG 87 · $${profile.priceStr}${profile.priceFrac}`, 976, 96);
  } else if (profile.brand === 'loves') {
    ctx.fillStyle = '#ffd100';
    ctx.fillRect(0, 0, 1024, 192);
    ctx.fillStyle = '#d61a1f';
    ctx.fillRect(0, 148, 1024, 44);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 138, 1024, 10);

    drawLovesEchoHeart(ctx, 114, 76, 86);
    drawLovesEchoHeart(ctx, 910, 76, 86);

    ctx.font = 'italic 900 84px "Space Grotesk", Arial, sans-serif';
    ctx.fillStyle = '#d61a1f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText("Love's", 330, 74);

    ctx.fillStyle = '#1d1916';
    ctx.font = '900 35px "Space Grotesk", Arial, sans-serif';
    ctx.fillText(
      profile.id === 'quartzsite' ? 'PURE REG 87 · NO E15!' : 'TRAVEL STOP · GAS & C-STORE',
      650,
      76
    );

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.fillText(
      `UNL REG 87 $${profile.priceStr}${profile.priceFrac} · -10¢ LOVE'S APP → $${profile.netAppPrice.toFixed(3)} NET · 24/7`,
      512,
      171
    );
  } else {
    ctx.fillStyle = '#f5f5f5';
    ctx.fillRect(0, 0, 1024, 192);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(0, 0, 1024, 138);
    ctx.fillStyle = '#ffcc00';
    ctx.fillRect(0, 138, 1024, 54);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(178, 70, 128, 48, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffcc00';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#c8102e';
    ctx.font = 'italic 900 60px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Pilot', 178, 72);
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 42px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('TRAVEL CENTER #328 · [E15]', 336, 70);

    ctx.fillStyle = '#18181b';
    ctx.font = '900 26px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText("⚠ $3.09⁹ IS E15 (15% ETHANOL) — SKIP FOR 2009 F-150! USE LOVE'S #286!", 512, 166);
  }

  return toTexture(THREE, b, { srgb: true }, tracker);
}

function createPricePylonTex(THREE, profile, tracker) {
  const b = makeCanvas2D(512, 768);
  if (!b) return null;
  const { ctx } = b;

  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, 512, 768);

  if (profile.brand === 'loves') {
    ctx.fillStyle = '#ffd100';
    ctx.fillRect(14, 14, 484, 192);
    drawLovesEchoHeart(ctx, 102, 108, 92);
    ctx.fillStyle = '#d61a1f';
    ctx.font = 'italic 900 94px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText("Love's", 174, 102);
    ctx.fillStyle = '#1f1a16';
    ctx.font = '800 22px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(profile.shortTitle.toUpperCase(), 256, 178);
  } else if (profile.brand === 'costco') {
    ctx.fillStyle = '#f8f7f3';
    ctx.fillRect(14, 14, 484, 192);
    ctx.fillStyle = '#e31837';
    ctx.font = 'italic 900 84px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('COSTCO', 256, 84);
    ctx.fillStyle = '#005daa';
    ctx.font = '900 44px "Space Grotesk", Arial, sans-serif';
    ctx.fillText('GASOLINE', 256, 152);
  } else {
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(14, 14, 484, 192);
    ctx.beginPath();
    ctx.ellipse(256, 92, 168, 62, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffcc00';
    ctx.fill();
    ctx.fillStyle = '#c8102e';
    ctx.font = 'italic 900 76px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Pilot', 256, 94);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px "Inter", Arial, sans-serif';
    ctx.fillText('TRAVEL CENTER #328 · QUARTZSITE', 256, 180);
  }

  ctx.fillStyle = '#0b0e13';
  ctx.fillRect(22, 224, 468, 210);
  ctx.strokeStyle = profile.isE15Warning ? '#ef4444' : '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 224, 468, 210);

  ctx.fillStyle = profile.isE15Warning ? '#fde047' : '#e2e8f0';
  ctx.font = '900 29px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(profile.isE15Warning ? '⚠ UNLEADED 88 [E15]' : 'UNLEADED REGULAR 87', 256, 260);

  ctx.fillStyle = profile.isE15Warning ? '#f87171' : profile.brand === 'loves' ? '#4ade80' : '#fbbf24';
  ctx.font = '900 124px "JetBrains Mono", monospace';
  ctx.fillText(profile.priceStr, 224, 358);
  ctx.font = '900 58px "JetBrains Mono", monospace';
  ctx.fillText(profile.priceFrac, 424, 326);

  ctx.fillStyle = profile.isE15Warning ? '#450a0a' : '#111827';
  ctx.fillRect(22, 450, 468, 166);
  ctx.strokeStyle = profile.isE15Warning ? '#facc15' : profile.brand === 'loves' ? '#ffd100' : '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 450, 468, 166);

  if (profile.isE15Warning) {
    ctx.fillStyle = '#fde047';
    ctx.font = '900 34px "Space Grotesk", Arial, sans-serif';
    ctx.fillText('E15 — NOT REG 87!', 256, 496);
    ctx.fillStyle = '#fca5a5';
    ctx.font = '800 24px "Inter", Arial, sans-serif';
    ctx.fillText('15% ETHANOL · SKIP FOR 2009 F-150', 256, 542);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 20px "JetBrains Mono", monospace';
    ctx.fillText("USE LOVE'S #286 SOUTH OF EXIT 17", 256, 584);
  } else if (profile.brand === 'loves') {
    ctx.fillStyle = '#ffd100';
    ctx.font = '900 32px "Space Grotesk", Arial, sans-serif';
    ctx.fillText(`DSL ${profile.dieselStr} · -10¢ APP`, 256, 492);
    ctx.fillStyle = '#4ade80';
    ctx.font = '900 44px "JetBrains Mono", monospace';
    ctx.fillText(`$${profile.netAppPrice.toFixed(3)} NET*`, 256, 546);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 20px "Inter", Arial, sans-serif';
    ctx.fillText("*LOVE'S APP + PAYPAL DEBIT 5%", 256, 592);
  } else {
    ctx.fillStyle = '#93c5fd';
    ctx.font = '800 30px "Space Grotesk", Arial, sans-serif';
    ctx.fillText(profile.altPriceLabel, 256, 502);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 23px "Inter", Arial, sans-serif';
    ctx.fillText('KIRKLAND TOP TIER™ GAS', 256, 552);
    ctx.fillStyle = '#fde047';
    ctx.font = '700 20px "Inter", Arial, sans-serif';
    ctx.fillText('MEMBERS ONLY · VISA / PIN DEBIT', 256, 592);
  }

  const footerBg =
    profile.id === 'coachella'
      ? '#18181b'
      : profile.id === 'quartzsite'
        ? '#008c15'
        : profile.isE15Warning
          ? '#702082'
          : '#005daa';
  ctx.fillStyle = footerBg;
  ctx.fillRect(22, 634, 468, 114);
  if (profile.id === 'coachella') {
    drawStarIcon(ctx, 74, 690, 32, 14, '#ffd100');
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 28px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(
    profile.pylonFooter || (profile.id === 'palmdesert' ? 'WAREHOUSE · RESTROOMS' : 'WAREHOUSE · FOOD COURT'),
    profile.id === 'coachella' ? 286 : 256,
    676
  );
  ctx.fillStyle = '#fef08a';
  ctx.font = '800 21px "Inter", Arial, sans-serif';
  ctx.fillText(
    profile.brand === 'costco' ? 'ONE-WAY LANES · LONG-REACH HOSES' : 'WALK-IN TRAVEL CENTER · OPEN 24/7',
    256,
    720
  );

  return toTexture(THREE, b, { srgb: true }, tracker);
}

// --- Live Dynamic Fuel Dispenser LCD Renderer ---

function drawPumpDisplayCanvas(
  ctx,
  profile,
  pumpNum,
  { gallons = 0, total = 0, unitPrice = null, pumping = false, done = false, appActive = false, e15Flash = false } = {}
) {
  const w = 512;
  const h = 768;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = profile.brand === 'costco' ? '#eef2f6' : '#f2f0eb';
  ctx.fillRect(0, 0, w, h);

  const hdrBg = profile.brand === 'loves' ? '#ffd100' : profile.brand === 'pilot' ? '#c8102e' : '#005daa';
  ctx.fillStyle = hdrBg;
  ctx.fillRect(0, 0, w, 124);

  if (profile.brand === 'loves') {
    drawLovesEchoHeart(ctx, 64, 62, 50);
    ctx.fillStyle = '#d61a1f';
    ctx.font = 'italic 900 50px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText("Love's", 112, 52);
    ctx.fillStyle = '#1f1a16';
    ctx.font = '800 20px "JetBrains Mono", monospace';
    ctx.fillText(pumpNum ? `PUMP #${pumpNum} · PURE REG 87` : 'PURE REGULAR 87 · TOP TIER', 114, 96);
  } else if (profile.brand === 'costco') {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 46px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('COSTCO GAS', 26, 50);
    ctx.fillStyle = '#fde047';
    ctx.font = '800 20px "JetBrains Mono", monospace';
    ctx.fillText(pumpNum ? `POS #${pumpNum} · KIRKLAND TOP TIER` : 'KIRKLAND TOP TIER · 87 / 91', 26, 96);
  } else {
    ctx.fillStyle = '#ffcc00';
    ctx.font = 'italic 900 46px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Pilot #328', 26, 50);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px "JetBrains Mono", monospace';
    ctx.fillText(pumpNum ? `PUMP #${pumpNum} · ⚠ [E15] TRAP` : '⚠ [E15] 15% ETHANOL TRAP', 26, 96);
  }

  drawRoundedRect(ctx, 26, 144, 460, 184, 14);
  ctx.fillStyle = e15Flash ? '#7f1d1d' : '#0c1420';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = e15Flash ? '#facc15' : pumping ? '#22c55e' : done ? '#38bdf8' : profile.isE15Warning ? '#ef4444' : '#334155';
  ctx.stroke();

  const effPrice =
    Number.isFinite(unitPrice)
      ? unitPrice
      : appActive && profile.brand === 'loves'
        ? profile.priceNum - 0.1
        : profile.priceNum;

  const statusText = e15Flash
    ? '⛔ E15 BLOCKED — DO NOT PUMP!'
    : pumping
      ? '⛽ PUMPING REGULAR 87 ▸▸▸'
      : done
        ? '✓ AUTO-SHUTOFF · TANK FULL!'
        : 'THIS SALE $';

  ctx.fillStyle = e15Flash ? '#fde047' : pumping ? '#4ade80' : done ? '#38bdf8' : '#94a3b8';
  ctx.font = '800 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(statusText, 44, 174);

  ctx.fillStyle = e15Flash ? '#fca5a5' : pumping ? '#4ade80' : '#f8fafc';
  ctx.font = '900 54px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`$${Math.max(0, total).toFixed(2)}`, 466, 214);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "Inter", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('GALLONS', 44, 258);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 42px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.max(0, gallons).toFixed(3)}`, 466, 282);

  ctx.fillStyle = appActive && profile.brand === 'loves' ? '#4ade80' : '#fbbf24';
  ctx.font = '800 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    profile.isE15Warning
      ? 'UNL 88 E15: $3.099 (15% ETHANOL!)'
      : `PRICE/GAL: $${effPrice.toFixed(3)}${appActive ? ' (APP -10¢!)' : ''}`,
    44,
    312
  );

  drawRoundedRect(ctx, 26, 346, 216, 150, 10);
  ctx.fillStyle = appActive && profile.brand === 'loves' ? '#064e3b' : '#1e293b';
  ctx.fill();
  ctx.fillStyle = appActive && profile.brand === 'loves' ? '#4ade80' : '#38bdf8';
  ctx.font = '800 17px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    profile.brand === 'costco'
      ? 'TAP GOLD STAR CARD'
      : profile.brand === 'loves'
        ? appActive
          ? "✓ LOVE'S APP ACTIVE!"
          : "SCAN LOVE'S APP"
        : 'PILOT MYREWARDS',
    134,
    376
  );
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(60, 398, 148, 20);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(66, 405, 136, 6);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 16px "Inter", Arial, sans-serif';
  ctx.fillText(profile.brand === 'costco' ? 'VISA / PIN DEBIT ONLY' : 'PAYPAL DEBIT 5% GAS', 134, 450);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px "Inter", Arial, sans-serif';
  ctx.fillText('NFC TAP · INSERT · RECEIPT', 134, 478);

  drawRoundedRect(ctx, 260, 346, 226, 150, 10);
  ctx.fillStyle = '#cbd5e1';
  ctx.fill();
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = r === 3 && c === 0 ? '#dc2626' : r === 3 && c === 2 ? '#16a34a' : '#334155';
      ctx.fillRect(280 + c * 64, 360 + r * 32, 52, 24);
    }
  }

  if (profile.brand === 'costco') {
    const grades = [
      { x: 26, w: 220, bg: '#facc15', fg: '#0f172a', oct: '87', name: 'REGULAR', price: `$${profile.priceStr}${profile.priceFrac}` },
      { x: 266, w: 220, bg: '#dc2626', fg: '#ffffff', oct: '91', name: 'PREMIUM', price: profile.id === 'burbank' ? '$5.19⁹' : '$4.49⁹' },
    ];
    for (const g of grades) {
      drawRoundedRect(ctx, g.x, 516, g.w, 152, 12);
      ctx.fillStyle = g.bg;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
      ctx.fillStyle = g.fg;
      ctx.textAlign = 'center';
      ctx.font = '900 52px "Space Grotesk", Arial, sans-serif';
      ctx.fillText(g.oct, g.x + g.w * 0.5, 564);
      ctx.font = '800 22px "Space Grotesk", Arial, sans-serif';
      ctx.fillText(g.name, g.x + g.w * 0.5, 608);
      ctx.font = '800 24px "JetBrains Mono", monospace';
      ctx.fillText(g.price, g.x + g.w * 0.5, 646);
    }
  } else if (profile.isE15Warning) {
    const grades = [
      { x: 24, w: 154, bg: '#1d4ed8', fg: '#ffffff', oct: '88', name: 'E15 15%', price: '$3.09⁹' },
      { x: 186, w: 142, bg: '#facc15', fg: '#0f172a', oct: '87', name: 'PLUS', price: '$3.69⁹' },
      { x: 336, w: 152, bg: '#dc2626', fg: '#ffffff', oct: '91', name: 'SUPER', price: '$4.19⁹' },
    ];
    for (const g of grades) {
      drawRoundedRect(ctx, g.x, 516, g.w, 146, 10);
      ctx.fillStyle = g.bg;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
      ctx.fillStyle = g.fg;
      ctx.textAlign = 'center';
      ctx.font = '900 44px "Space Grotesk", Arial, sans-serif';
      ctx.fillText(g.oct, g.x + g.w * 0.5, 560);
      ctx.font = '800 18px "Space Grotesk", Arial, sans-serif';
      ctx.fillText(g.name, g.x + g.w * 0.5, 600);
      ctx.font = '800 20px "JetBrains Mono", monospace';
      ctx.fillText(g.price, g.x + g.w * 0.5, 636);
    }
  } else {
    const fmtBtnPrice = (val) => `$${(Math.floor(val * 100 + 1e-6) / 100).toFixed(2)}⁹`;
    const grades = [
      { x: 24, w: 148, bg: '#facc15', fg: '#0f172a', oct: '87', name: 'REGULAR', price: fmtBtnPrice(effPrice) },
      { x: 182, w: 148, bg: '#e2e8f0', fg: '#0f172a', oct: '89', name: 'MIDGRADE', price: fmtBtnPrice(effPrice + 0.25) },
      { x: 340, w: 148, bg: '#dc2626', fg: '#ffffff', oct: '91', name: 'PREMIUM', price: fmtBtnPrice(effPrice + 0.45) },
    ];
    for (const g of grades) {
      drawRoundedRect(ctx, g.x, 516, g.w, 148, 10);
      ctx.fillStyle = g.bg;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
      ctx.fillStyle = g.fg;
      ctx.textAlign = 'center';
      ctx.font = '900 46px "Space Grotesk", Arial, sans-serif';
      ctx.fillText(g.oct, g.x + g.w * 0.5, 562);
      ctx.font = '800 18px "Space Grotesk", Arial, sans-serif';
      ctx.fillText(g.name, g.x + g.w * 0.5, 602);
      ctx.font = '800 20px "JetBrains Mono", monospace';
      ctx.fillText(g.price, g.x + g.w * 0.5, 638);
    }
  }

  ctx.fillStyle = profile.isE15Warning ? '#b91c1c' : '#1e293b';
  ctx.fillRect(0, 686, w, 82);
  ctx.fillStyle = profile.isE15Warning ? '#fde047' : '#e2e8f0';
  ctx.font = '800 19px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    profile.isE15Warning
      ? "⚠ E15 — NOT REG 87! SKIP FOR 2009 F-150 · GO TO LOVE'S!"
      : profile.brand === 'loves'
        ? 'PURE REGULAR 87 (≤10% ETHANOL) · F-150 5.4L SAFE'
        : 'EXTRA-LONG REACH HOSE · FITS BOTH SIDES OF F-150',
    w * 0.5,
    728
  );
}

function createDynamicPumpTexture(THREE, profile, pumpNum, tracker) {
  const b = makeCanvas2D(512, 768);
  if (!b) return { tex: null, redraw: () => {} };
  drawPumpDisplayCanvas(b.ctx, profile, pumpNum, {});
  const tex = toTexture(THREE, b, { srgb: true }, tracker);
  return {
    tex,
    redraw(params) {
      drawPumpDisplayCanvas(b.ctx, profile, pumpNum, params);
      if (tex) tex.needsUpdate = true;
    },
  };
}

function createStoreMuralTex(THREE, profile, tracker) {
  const b = makeCanvas2D(1024, 384);
  if (!b) return null;
  const { ctx } = b;

  if (profile.brand === 'loves') {
    const grad = ctx.createLinearGradient(0, 0, 1024, 384);
    grad.addColorStop(0, '#ffd100');
    grad.addColorStop(0.55, '#ffdf3b');
    grad.addColorStop(1, '#f5b800');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 384);

    ctx.fillStyle = '#d61a1f';
    ctx.fillRect(0, 0, 1024, 44);
    ctx.fillRect(0, 326, 1024, 58);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 44, 1024, 10);
    ctx.fillRect(0, 316, 1024, 10);

    drawLovesEchoHeart(ctx, 206, 184, 174);

    ctx.fillStyle = '#d61a1f';
    ctx.font = 'italic 900 148px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText("Love's", 342, 166);

    ctx.fillStyle = '#241c17';
    ctx.font = '800 30px "Space Grotesk", Arial, sans-serif';
    ctx.fillText('TRAVEL STOPS & COUNTRY STORES', 348, 258);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 25px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(profile.muralSubtitle, 512, 356);
  } else {
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(0, 0, 1024, 384);
    ctx.fillStyle = '#ffcc00';
    ctx.fillRect(0, 324, 1024, 60);
    ctx.beginPath();
    ctx.ellipse(230, 168, 165, 74, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c8102e';
    ctx.font = 'italic 900 94px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Pilot', 230, 172);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "Space Grotesk", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('TRAVEL CENTER #328', 432, 146);
    ctx.fillStyle = '#fde047';
    ctx.font = '800 28px "Inter", Arial, sans-serif';
    ctx.fillText('TACO BELL INSIDE · ⚠ $3.09⁹ IS [E15]', 432, 212);

    ctx.fillStyle = '#18181b';
    ctx.font = '900 23px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(profile.muralSubtitle, 512, 355);
  }
  return toTexture(THREE, b, { srgb: true }, tracker);
}

function createCoolerWallTex(THREE, doorsCount, tracker) {
  const b = makeCanvas2D(1024, 512);
  if (!b) return null;
  const { ctx } = b;
  const rng = seededRng(3400 + doorsCount);

  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#e0f2fe');
  bg.addColorStop(0.5, '#cbd5e1');
  bg.addColorStop(1, '#94a3b8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  ctx.fillStyle = '#0f2942';
  ctx.fillRect(0, 0, 1024, 62);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 56, 1024, 6);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 31px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ICE COLD BEVERAGES · 34°F · ENERGY · GATORADE · WATER · SODA', 512, 30);

  const drinkPalettes = [
    ['#16a34a', '#22c55e', '#111827'],
    ['#2563eb', '#60a5fa', '#e0f2fe'],
    ['#ea580c', '#f97316', '#fde047'],
    ['#dc2626', '#ef4444', '#ffffff'],
    ['#7c3aed', '#a855f7', '#ec4899'],
    ['#0891b2', '#06b6d4', '#f0fdfa'],
    ['#ca8a04', '#eab308', '#fef9c3'],
    ['#334155', '#475569', '#f59e0b'],
  ];

  const doorW = 1024 / doorsCount;
  const shelfRows = 5;
  const startY = 76;
  const shelfH = (500 - startY) / shelfRows;

  for (let d = 0; d < doorsCount; d++) {
    const dx = d * doorW;
    const pal = drinkPalettes[d % drinkPalettes.length];
    for (let r = 0; r < shelfRows; r++) {
      const sy = startY + r * shelfH;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(dx + 6, sy + shelfH - 11, doorW - 12, 9);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(dx + 10, sy + shelfH - 9, Math.min(28, doorW * 0.3), 5);

      const cols = 5;
      const itemW = (doorW - 16) / cols;
      for (let c = 0; c < cols; c++) {
        const bx = dx + 8 + c * itemW;
        const isBottle = r >= 2;
        const bh = isBottle ? shelfH - 22 : shelfH - 28;
        const by = sy + shelfH - 11 - bh;
        ctx.fillStyle = pal[(r + c) % pal.length];
        drawRoundedRect(ctx, bx + 1.5, by, itemW - 3, bh, isBottle ? 4 : 2);
        ctx.fill();
        if (isBottle) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(bx + itemW * 0.3, by - 5, itemW * 0.4, 6);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.fillRect(bx + 2, by + bh * 0.34, itemW - 4, bh * 0.22);
        ctx.fillStyle = `rgba(255,255,255,${0.16 + rng() * 0.14})`;
        ctx.fillRect(bx + 2, by + 2, 2.5, bh - 4);
      }
    }
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 8;
    ctx.strokeRect(dx + 4, 66, doorW - 8, 440);
    ctx.fillStyle = 'rgba(255,255,255,0.11)';
    ctx.beginPath();
    ctx.moveTo(dx + 12, 74);
    ctx.lineTo(dx + 34, 74);
    ctx.lineTo(dx + 14, 496);
    ctx.lineTo(dx + 8, 496);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(dx + doorW - 14, 224, 5, 128);
  }
  return toTexture(THREE, b, { srgb: true }, tracker);
}

function createSnackGondolaTex(THREE, aisleIdx, tracker) {
  const b = makeCanvas2D(512, 512);
  if (!b) return null;
  const { ctx } = b;
  const rng = seededRng(5100 + aisleIdx * 97);

  ctx.fillStyle = '#e8e4dc';
  ctx.fillRect(0, 0, 512, 512);
  const headers = [
    { bg: '#dc2626', txt: 'CHIPS · BEEF JERKY · TRAIL MIX' },
    { bg: '#0284c7', txt: 'CANDY · NUTS · ROAD SNACKS' },
    { bg: '#d97706', txt: 'MOBILE TO GO · 5W-20 OIL · CAPS' },
  ];
  const hdr = headers[aisleIdx % headers.length];
  ctx.fillStyle = hdr.bg;
  ctx.fillRect(0, 0, 512, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(hdr.txt, 256, 25);

  const bagColors = [
    '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6',
    '#8b5cf6', '#ec4899', '#14b8a6', '#78350f', '#1e293b',
  ];
  const shelves = 5;
  const topY = 58;
  const sh = (492 - topY) / shelves;
  for (let r = 0; r < shelves; r++) {
    const sy = topY + r * sh;
    ctx.fillStyle = '#334155';
    ctx.fillRect(6, sy + sh - 10, 500, 9);
    for (let t = 0; t < 4; t++) {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(24 + t * 124, sy + sh - 9, 44, 7);
    }
    const items = 9;
    const iw = 492 / items;
    for (let c = 0; c < items; c++) {
      const ix = 10 + c * iw;
      const ih = sh - 18 - rng() * 10;
      const iy = sy + sh - 10 - ih;
      ctx.fillStyle = bagColors[Math.floor(rng() * bagColors.length)];
      drawRoundedRect(ctx, ix + 3, iy, iw - 6, ih, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(ix + 7, iy + ih * 0.25, iw - 14, ih * 0.26);
      ctx.fillStyle = 'rgba(15,23,42,0.75)';
      ctx.fillRect(ix + 10, iy + ih * 0.34, iw - 20, 5);
    }
  }
  return toTexture(THREE, b, { srgb: true }, tracker);
}

function createCoffeeAndFountainHeaderTex(THREE, tracker) {
  const b = makeCanvas2D(1024, 256);
  if (!b) return null;
  const { ctx } = b;
  ctx.fillStyle = '#291c15';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, 0, 1024, 18);
  ctx.fillRect(0, 238, 1024, 18);
  ctx.fillStyle = '#fef3c7';
  ctx.font = '900 54px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText("LOVE'S FRESH COFFEE · FOUNTAIN & ICEE", 512, 92);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '800 28px "JetBrains Mono", monospace';
  ctx.fillText('BEAN-TO-CUP ARABICA · HOT ROLLER BITES 2/$4 · FRESH KITCHEN', 512, 174);
  return toTexture(THREE, b, { srgb: true }, tracker);
}

function createFastFoodMenuTex(THREE, tenant, tracker) {
  const b = makeCanvas2D(1024, 384);
  if (!b) return null;
  const { ctx } = b;
  ctx.fillStyle = tenant.brandBg || '#18181b';
  ctx.fillRect(0, 0, 1024, 384);

  ctx.fillStyle = tenant.brandHeader || '#d61a1f';
  ctx.fillRect(12, 12, 1000, 112);
  ctx.fillStyle = tenant.brandAccent || '#ffd100';
  ctx.fillRect(12, 118, 1000, 10);

  if (tenant.hasStarLogo) {
    drawStarIcon(ctx, 112, 68, 42, 18, '#ffd100');
    drawStarIcon(ctx, 912, 68, 42, 18, '#ffd100');
  }

  ctx.fillStyle = tenant.textColor || '#ffffff';
  ctx.font = '900 56px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tenant.name, 512, 54);
  ctx.fillStyle = tenant.brandAccent || '#fde047';
  ctx.font = '800 22px "Inter", Arial, sans-serif';
  ctx.fillText(tenant.tagline || '', 512, 98);

  ctx.textAlign = 'left';
  const items = tenant.items || [];
  const rowH = Math.min(58, 224 / Math.max(1, items.length));
  for (let i = 0; i < items.length; i++) {
    const rowY = 166 + i * rowH;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.34)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(28, rowY - rowH * 0.4, 968, rowH * 0.8);
    ctx.fillStyle = i === 0 ? '#fde047' : '#f8fafc';
    ctx.font = '800 27px "JetBrains Mono", monospace';
    ctx.fillText(`▸  ${items[i]}`, 46, rowY + 2);
  }
  return toTexture(THREE, b, { srgb: true }, tracker);
}

function drawCheckoutScreenCanvas(ctx, profile, appActive) {
  ctx.fillStyle = appActive && profile.brand === 'loves' ? '#052e16' : '#0f172a';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = appActive && profile.brand === 'loves' ? '#4ade80' : profile.brand === 'loves' ? '#ffd100' : '#ef4444';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = appActive && profile.brand === 'loves' ? '#86efac' : profile.brand === 'loves' ? '#ffd100' : '#fde047';
  ctx.font = '900 34px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    profile.brand === 'loves'
      ? appActive
        ? "✓ LOVE'S APP ACTIVATED!"
        : "LOVE'S CONNECT APP"
      : 'PILOT MYREWARDS',
    256,
    62
  );

  ctx.fillStyle = '#4ade80';
  ctx.font = '900 44px "JetBrains Mono", monospace';
  ctx.fillText(profile.brand === 'loves' ? '-10¢ / GAL INSTANT' : '⚠ SKIP E15 AT PUMP!', 256, 134);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 22px "Inter", Arial, sans-serif';
  ctx.fillText(
    profile.brand === 'loves'
      ? `STACK W/ PAYPAL 5% → $${profile.netAppPrice.toFixed(3)} NET`
      : "USE LOVE'S #286 REG 87 ACROSS EXIT 17",
    256,
    202
  );
}

function createDynamicCheckoutScreenTex(THREE, profile, tracker) {
  const b = makeCanvas2D(512, 256);
  if (!b) return { tex: null, redraw: () => {} };
  drawCheckoutScreenCanvas(b.ctx, profile, false);
  const tex = toTexture(THREE, b, { srgb: true }, tracker);
  return {
    tex,
    redraw(appActive) {
      drawCheckoutScreenCanvas(b.ctx, profile, appActive);
      if (tex) tex.needsUpdate = true;
    },
  };
}

function createSmallSignTex(THREE, { bg, fg, border, line1, line2 = '', w = 512, h = 160 }, tracker) {
  const b = makeCanvas2D(w, h);
  if (!b) return null;
  const { ctx } = b;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (line2) {
    ctx.font = `900 ${Math.floor(h * 0.27)}px "Space Grotesk", Arial, sans-serif`;
    ctx.fillText(line1, w * 0.5, h * 0.36);
    ctx.font = `800 ${Math.floor(h * 0.19)}px "JetBrains Mono", monospace`;
    ctx.fillText(line2, w * 0.5, h * 0.72);
  } else {
    ctx.font = `900 ${Math.floor(h * 0.33)}px "Space Grotesk", Arial, sans-serif`;
    ctx.fillText(line1, w * 0.5, h * 0.52);
  }
  return toTexture(THREE, b, { srgb: true }, tracker);
}

// -----------------------------------------------------------------------------
// 4. ZERO-GC REAL-TIME DYNAMIC 3D RUBBER FUEL HOSE GEOMETRY ENGINE
// -----------------------------------------------------------------------------
const HOSE_TUBULAR_SEGS = 14;
const HOSE_RADIAL_SEGS = 6;

function createDynamicHoseGeometry(THREE) {
  const ringVerts = HOSE_RADIAL_SEGS + 1;
  const vertCount = (HOSE_TUBULAR_SEGS + 1) * ringVerts;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indices = [];

  for (let i = 0; i < HOSE_TUBULAR_SEGS; i++) {
    for (let j = 0; j < HOSE_RADIAL_SEGS; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function updateDynamicHoseGeometry(THREE, geo, p0, p1, p2, p3, radius = 0.024) {
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  const posArr = posAttr.array;
  const normArr = normAttr.array;
  const ringVerts = HOSE_RADIAL_SEGS + 1;

  const evalPt = (t, out) => {
    const it = 1 - t;
    const b0 = it * it * it;
    const b1 = 3 * it * it * t;
    const b2 = 3 * it * t * t;
    const b3 = t * t * t;
    out.set(
      b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
      b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
      b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z
    );
  };

  const pt = new THREE.Vector3();
  const nextPt = new THREE.Vector3();
  const prevPt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const upRef = new THREE.Vector3(0, 1, 0);
  const altRef = new THREE.Vector3(1, 0, 0);
  const binorm = new THREE.Vector3();
  const norm = new THREE.Vector3();

  for (let i = 0; i <= HOSE_TUBULAR_SEGS; i++) {
    const t = i / HOSE_TUBULAR_SEGS;
    evalPt(t, pt);
    evalPt(Math.min(1, t + 0.02), nextPt);
    evalPt(Math.max(0, t - 0.02), prevPt);
    tan.subVectors(nextPt, prevPt);
    if (tan.lengthSq() < 1e-6) tan.set(0, -1, 0);
    else tan.normalize();

    const ref = Math.abs(tan.y) > 0.92 ? altRef : upRef;
    binorm.crossVectors(tan, ref).normalize();
    norm.crossVectors(binorm, tan).normalize();

    for (let j = 0; j <= HOSE_RADIAL_SEGS; j++) {
      const a = (j / HOSE_RADIAL_SEGS) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = norm.x * ca + binorm.x * sa;
      const ny = norm.y * ca + binorm.y * sa;
      const nz = norm.z * ca + binorm.z * sa;

      const idx = (i * ringVerts + j) * 3;
      posArr[idx] = pt.x + nx * radius;
      posArr[idx + 1] = pt.y + ny * radius;
      posArr[idx + 2] = pt.z + nz * radius;

      normArr[idx] = nx;
      normArr[idx + 1] = ny;
      normArr[idx + 2] = nz;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  geo.computeBoundingSphere();
}

// -----------------------------------------------------------------------------
// 5. WORLD-SPACE SUBDIVIDED COLLIDER HELPER (Doorways 100% Unblocked!)
// -----------------------------------------------------------------------------
function addLocalCollider(THREE, colliders, matrixWorld, minX, maxX, minZ, maxZ, meta = {}) {
  const lx0 = Math.min(minX, maxX);
  const lx1 = Math.max(minX, maxX);
  const lz0 = Math.min(minZ, maxZ);
  const lz1 = Math.max(minZ, maxZ);
  const spanX = lx1 - lx0;
  const spanZ = lz1 - lz0;
  if (spanX < 0.05 || spanZ < 0.05) return;

  const e = matrixWorld.elements;
  const rotSinCos = Math.abs(e[0] * e[2]);
  const needsSubdiv = rotSinCos > 0.04;

  const chunksX = needsSubdiv && spanX > 1.1 && spanX > spanZ * 1.3 ? Math.ceil(spanX / 0.95) : 1;
  const chunksZ = needsSubdiv && spanZ > 1.1 && spanZ > spanX * 1.3 ? Math.ceil(spanZ / 0.95) : 1;

  const dx = spanX / chunksX;
  const dz = spanZ / chunksZ;
  const v = new THREE.Vector3();

  for (let ix = 0; ix < chunksX; ix++) {
    for (let iz = 0; iz < chunksZ; iz++) {
      const cx0 = lx0 + ix * dx;
      const cx1 = cx0 + dx;
      const cz0 = lz0 + iz * dz;
      const cz1 = cz0 + dz;

      let wMinX = Infinity;
      let wMaxX = -Infinity;
      let wMinZ = Infinity;
      let wMaxZ = -Infinity;

      const corners = [
        [cx0, cz0],
        [cx1, cz0],
        [cx0, cz1],
        [cx1, cz1],
      ];
      for (let k = 0; k < 4; k++) {
        v.set(corners[k][0], 0, corners[k][1]).applyMatrix4(matrixWorld);
        if (v.x < wMinX) wMinX = v.x;
        if (v.x > wMaxX) wMaxX = v.x;
        if (v.z < wMinZ) wMinZ = v.z;
        if (v.z > wMaxZ) wMaxZ = v.z;
      }

      colliders.push({
        minX: Math.round(wMinX * 1000) / 1000,
        maxX: Math.round(wMaxX * 1000) / 1000,
        minZ: Math.round(wMinZ * 1000) / 1000,
        maxZ: Math.round(wMaxZ * 1000) / 1000,
        stationId: meta.stationId || '',
        kind: meta.kind || 'wall',
      });
    }
  }
}

// -----------------------------------------------------------------------------
// 6. REUSABLE ARCHITECTURAL ASSEMBLIES (Instanced for Crisp 60 FPS!)
// -----------------------------------------------------------------------------

function buildAutomaticSlidingDoorAssembly(THREE, { width = 5.6, doorOpenSpan = 3.0, height = 2.65, frameColor = '#22262e', accentColor = '#d61a1f' }, shared) {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.36, metalness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#9fd0e6',
    roughness: 0.08,
    metalness: 0.22,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
  });
  const decalMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4 });
  const sensorLedMat = new THREE.MeshStandardMaterial({
    color: '#7f1d1d',
    emissive: new THREE.Color('#991b1b'),
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  shared.matsToDispose.push(frameMat, glassMat, decalMat, sensorLedMat);

  const halfW = width * 0.5;
  const halfOpen = doorOpenSpan * 0.5;
  const sideliteW = Math.max(0.6, halfW - halfOpen);

  const header = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, width + 0.2), frameMat);
  header.position.set(0, height + 0.12, 0);
  g.add(header);

  const sensorBox = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.44), shared.darkSteelMat);
  sensorBox.position.set(0.18, height + 0.14, 0);
  const sensorLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.1), sensorLedMat);
  sensorLed.position.set(0.25, height + 0.14, 0);
  g.add(sensorBox, sensorLed);

  for (const s of [-1, 1]) {
    const cz = s * (halfOpen + sideliteW * 0.5);
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.18, height, 0.1), frameMat);
    jamb.position.set(0, height * 0.5, s * halfW);
    const sGlass = new THREE.Mesh(new THREE.BoxGeometry(0.03, height - 0.18, sideliteW - 0.12), glassMat);
    sGlass.position.set(-0.04, height * 0.5, cz);
    const kick = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, sideliteW), frameMat);
    kick.position.set(-0.04, 0.12, cz);
    g.add(jamb, sGlass, kick);
  }

  const panelW = halfOpen + 0.02;
  function makeSlidingPanel() {
    const p = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.035, height - 0.24, panelW - 0.1), glassMat);
    pane.position.set(0.05, height * 0.5, 0);
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, panelW), frameMat);
    topRail.position.set(0.05, height - 0.06, 0);
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, panelW), frameMat);
    botRail.position.set(0.05, 0.11, 0);
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, panelW - 0.06), frameMat);
    midBar.position.set(0.05, 1.08, 0);
    const safetyStripe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, panelW - 0.12), decalMat);
    safetyStripe.position.set(0.05, 1.38, 0);
    const stileL = new THREE.Mesh(new THREE.BoxGeometry(0.07, height, 0.07), frameMat);
    stileL.position.set(0.05, height * 0.5, -panelW * 0.5 + 0.035);
    const stileR = stileL.clone();
    stileR.position.z = panelW * 0.5 - 0.035;
    p.add(pane, topRail, botRail, midBar, safetyStripe, stileL, stileR);
    return p;
  }

  const leftDoor = makeSlidingPanel();
  const rightDoor = makeSlidingPanel();
  const closedLeftZ = -panelW * 0.5;
  const closedRightZ = panelW * 0.5;
  leftDoor.position.set(0, 0, closedLeftZ);
  rightDoor.position.set(0, 0, closedRightZ);
  g.add(leftDoor, rightDoor);

  return {
    group: g,
    leftDoor,
    rightDoor,
    closedLeftZ,
    closedRightZ,
    slideTravel: Math.min(panelW * 0.92, sideliteW + 0.2),
    sensorLedMat,
  };
}

function buildOutdoorIceAndPropane(THREE, shared, tracker) {
  const g = new THREE.Group();

  const iceTex = createSmallSignTex(
    THREE,
    { bg: '#f8fafc', fg: '#0284c7', border: '#0284c7', line1: 'PACKAGED ICE', line2: '7 LB · 20 LB BAGS', w: 512, h: 224 },
    tracker
  );
  const iceBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 1.82, 2.05),
    new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: 0.34, metalness: 0.18 })
  );
  iceBody.position.set(0, 0.91, -1.35);
  iceBody.castShadow = true;
  const iceSignMat = new THREE.MeshStandardMaterial({ map: iceTex, color: iceTex ? '#ffffff' : '#0284c7', roughness: 0.32 });
  shared.matsToDispose.push(iceBody.material, iceSignMat);
  const iceFace = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.86), iceSignMat);
  iceFace.position.set(0.52, 1.12, -1.35);
  iceFace.rotation.y = Math.PI * 0.5;
  g.add(iceBody, iceFace);

  const cageFrame = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.72, 1.9), shared.propaneCageMat);
  cageFrame.position.set(0, 0.86, 1.35);
  cageFrame.castShadow = true;
  g.add(cageFrame);

  const tankTransforms = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      tankTransforms.push({ x: 0.05, y: 0.38 + row * 0.68, z: 0.82 + col * 0.52 });
    }
  }
  addInstancedBatch(THREE, g, shared.propaneCylGeo, shared.whitePlasticMat, tankTransforms);

  const propTex = createSmallSignTex(
    THREE,
    { bg: '#0c4a6e', fg: '#ffffff', border: '#38bdf8', line1: 'PROPANE EXCHANGE', line2: '20 LB TANKS · CASHIER', w: 512, h: 152 },
    tracker
  );
  const propSignMat = new THREE.MeshStandardMaterial({ map: propTex, color: propTex ? '#ffffff' : '#0c4a6e', roughness: 0.35 });
  shared.matsToDispose.push(propSignMat);
  const propSign = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 0.44), propSignMat);
  propSign.position.set(0.49, 1.56, 1.35);
  propSign.rotation.y = Math.PI * 0.5;
  g.add(propSign);

  return g;
}

function addInstancedDesertPalms(THREE, parent, positions, height, shared) {
  if (!positions || positions.length === 0) return;
  const trunkTs = [];
  const frondTs = [];
  for (const pos of positions) {
    trunkTs.push({ x: pos.x, y: height * 0.5, z: pos.z, sy: height });
    for (let f = 0; f < 8; f++) {
      const a = (f / 8) * Math.PI * 2;
      frondTs.push({
        x: pos.x + Math.cos(a) * 1.12,
        y: height - 0.12,
        z: pos.z + Math.sin(a) * 1.12,
        ry: -a,
        rz: -0.36,
      });
    }
  }
  addInstancedBatch(THREE, parent, shared.palmTrunkGeo, shared.palmTrunkMat, trunkTs, true);
  addInstancedBatch(THREE, parent, shared.palmFrondGeo, shared.palmFrondMat, frondTs);
}

function buildSolarCarport(THREE, width, length, shared, tracker) {
  const g = new THREE.Group();
  const solarTex = createSolarPanelTexture(THREE, tracker);
  const panelMat = new THREE.MeshStandardMaterial({
    map: solarTex,
    color: solarTex ? '#ffffff' : '#122645',
    roughness: 0.24,
    metalness: 0.58,
  });
  shared.matsToDispose.push(panelMat);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, length), panelMat);
  roof.position.set(0, 3.6, 0);
  roof.rotation.z = 0.12;
  roof.castShadow = true;
  g.add(roof);

  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.darkSteelMat,
    [-length * 0.36, 0, length * 0.36].map((cz) => ({ x: 0, y: 1.8, z: cz, sx: 0.32, sy: 3.6, sz: 0.32 })),
    true
  );
  return g;
}

function buildTruckDieselBay(THREE, profile, shared, tracker) {
  const g = new THREE.Group();
  const isLoves = profile.brand === 'loves';
  const canW = 14.0;
  const canD = 11.5;
  const clearY = 5.6;

  const fasciaMat = new THREE.MeshStandardMaterial({ color: isLoves ? '#ffd100' : '#c8102e', roughness: 0.38 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: isLoves ? '#d61a1f' : '#ffcc00', roughness: 0.36 });
  const dieselCeilMat = new THREE.MeshStandardMaterial({
    color: '#fffbf0',
    emissive: new THREE.Color('#fff1d4'),
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });
  shared.matsToDispose.push(fasciaMat, stripeMat, dieselCeilMat);

  // Strict non-overlapping vertical stack (ZERO underside Z-fighting!)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(canW + 0.06, 0.28, canD + 0.06), stripeMat);
  stripe.position.set(0, clearY + 0.14, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(canW, 0.78, canD), fasciaMat);
  roof.position.set(0, clearY + 0.28 + 0.39 + 0.008, 0);
  roof.castShadow = true;
  const underCeil = new THREE.Mesh(new THREE.PlaneGeometry(canW - 0.8, canD - 0.8), dieselCeilMat);
  underCeil.rotation.x = Math.PI * 0.5;
  underCeil.position.set(0, clearY - 0.05, 0);
  g.add(stripe, roof, underCeil);

  const dSignTex = createSmallSignTex(
    THREE,
    {
      bg: isLoves ? '#166534' : '#7f1d1d',
      fg: '#ffffff',
      border: '#ffd100',
      line1: 'COMMERCIAL DIESEL · BULK DEF',
      line2: isLoves ? "CAT SCALES · LOVE'S TRUCK CARE" : 'TRUCK LANES · SOUTHERN TIRE MART',
      w: 512,
      h: 128,
    },
    tracker
  );
  const dSignMat = new THREE.MeshStandardMaterial({ map: dSignTex, color: dSignTex ? '#ffffff' : '#166534', roughness: 0.35 });
  shared.matsToDispose.push(dSignMat);
  const dSign = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 0.96), dSignMat);
  dSign.position.set(canW * 0.5 + 0.13, clearY + 0.62, 0);
  dSign.rotation.y = Math.PI * 0.5;
  g.add(dSign);

  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.canopyColMat,
    [-4.2, 4.2].map((sx) => ({ x: sx, y: clearY * 0.5, z: 0, sx: 0.55, sy: clearY, sz: 0.55 }))
  );
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.islandConcreteMat,
    [-4.2, 4.2].map((sx) => ({ x: sx, y: 0.11, z: 0, sx: 1.4, sy: 0.22, sz: 8.6 }))
  );
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.greenDieselMat, [
    { x: -4.2, y: 1.22, z: -2.4, sx: 0.75, sy: 2.0, sz: 1.0 },
    { x: -4.2, y: 1.22, z: 2.4, sx: 0.75, sy: 2.0, sz: 1.0 },
    { x: 4.2, y: 1.22, z: -2.4, sx: 0.75, sy: 2.0, sz: 1.0 },
    { x: 4.2, y: 1.22, z: 2.4, sx: 0.75, sy: 2.0, sz: 1.0 },
  ]);
  return g;
}

// -----------------------------------------------------------------------------
// 7. FULL WALK-IN C-STORE INTERIOR BUILDER (Love's #286, Love's #207, Pilot #328)
// -----------------------------------------------------------------------------
function buildWalkInCStoreBuilding(THREE, profile, storeCenterX, stationGroup, stationWorldMatrix, ctx) {
  const {
    shared,
    tracker,
    colliders,
    interactables,
    interactiveMeshes,
    slidingDoors,
    emissiveMats,
    pointLights,
    checkoutScreens,
  } = ctx;
  const g = new THREE.Group();
  g.position.set(storeCenterX, 0, 0);

  const W = profile.storeW;
  const D = profile.storeD;
  const H = profile.storeH;
  const halfW = W * 0.5;
  const halfD = D * 0.5;
  const wallT = 0.34;
  const doorOpenSpan = 3.0;
  const doorH = 2.65;
  const floorY = 0.05;

  const extWallTex = createStuccoMasonryTextures(THREE, profile.wallColor, profile.wainscotColor, 4, tracker);
  const extWallMat = new THREE.MeshStandardMaterial({
    map: extWallTex.map,
    bumpMap: extWallTex.bumpMap,
    bumpScale: 0.14,
    color: extWallTex.map ? '#ffffff' : profile.wallColor,
    roughness: 0.84,
    metalness: 0.03,
  });
  // Clean pure-stucco upper material (ZERO floating brick strip above glass windows & ZERO stretched corner UVs!)
  const extUpperTex = createStuccoMasonryTextures(THREE, profile.wallColor, null, 2, tracker);
  const extUpperMat = new THREE.MeshStandardMaterial({
    map: extUpperTex.map,
    bumpMap: extUpperTex.bumpMap,
    bumpScale: 0.1,
    color: extUpperTex.map ? '#ffffff' : profile.wallColor,
    roughness: 0.84,
    metalness: 0.03,
  });
  const extBaseStoneMat = new THREE.MeshStandardMaterial({
    color: profile.wainscotColor || '#45484e',
    roughness: 0.88,
    metalness: 0.05,
  });
  const intWallTex = createInteriorPanelTexture(THREE, profile.trimColor, tracker);
  const intWallMat = new THREE.MeshStandardMaterial({
    map: intWallTex,
    color: intWallTex ? '#ffffff' : '#f4efe6',
    roughness: 0.72,
  });
  const floorTex = createCStoreTileTexture(THREE, tracker);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    color: floorTex ? '#ffffff' : '#e6e0d5',
    roughness: 0.28,
    metalness: 0.06,
  });
  const ceilTex = createAcousticCeilingTexture(THREE, tracker);
  const ceilMat = new THREE.MeshStandardMaterial({
    map: ceilTex,
    color: ceilTex ? '#ffffff' : '#ecebe6',
    roughness: 0.85,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#56595f', roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: profile.trimColor, roughness: 0.38, metalness: 0.1 });
  const accentMat = new THREE.MeshStandardMaterial({ color: profile.accentColor, roughness: 0.36, metalness: 0.1 });
  const storefrontGlassMat = new THREE.MeshStandardMaterial({
    color: '#8ecae6',
    roughness: 0.08,
    metalness: 0.22,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
  });
  shared.matsToDispose.push(extWallMat, extUpperMat, extBaseStoneMat, intWallMat, floorMat, ceilMat, roofMat, trimMat, accentMat, storefrontGlassMat);

  // 1. Flush Interior Tile Floor (strict y >= 0.00!) + Exterior Concrete Sidewalk + Entry Mat
  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.05, D - 0.1), floorMat);
  floorMesh.position.set(0, 0.025, 0);
  floorMesh.receiveShadow = true;
  g.add(floorMesh);

  const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.07, D + 2.4), shared.sidewalkMat);
  sidewalk.position.set(halfW + 1.65, 0.035, 0);
  sidewalk.receiveShadow = true;
  g.add(sidewalk);

  const matMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 0.02, 3.1),
    new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.95 })
  );
  matMesh.position.set(halfW - 1.25, floorY + 0.015, 0);
  shared.matsToDispose.push(matMesh.material);
  g.add(matMesh);

  // 2. Hollow Walkable Architectural Shell + Central Raised Love's Entrance Tower
  const totalWallH = H + (profile.parapetH || 1.55);
  const doorAsmW = 5.6;
  const frontWingD = Math.max(2.0, (D - doorAsmW) * 0.5);

  // Full-height back & side walls wear stucco+brick wainscot; front upper headers, raised tower & corner pilasters wear clean unstretched stucco + stone plinth!
  const extWallBoxes = [
    { x: -halfW + wallT * 0.5, y: totalWallH * 0.5, z: 0, sx: wallT, sy: totalWallH, sz: D },
    { x: 0, y: totalWallH * 0.5, z: -(halfD - wallT * 0.5), sx: W, sy: totalWallH, sz: wallT },
    { x: 0, y: totalWallH * 0.5, z: halfD - wallT * 0.5, sx: W, sy: totalWallH, sz: wallT },
  ];
  const extUpperBoxes = [
    { x: halfW - wallT * 0.5, y: doorH + (totalWallH - doorH) * 0.5, z: 0, sx: wallT, sy: totalWallH - doorH, sz: doorAsmW },
  ];
  const extStoneBoxes = [];
  const glassBoxes = [];
  const mullionBoxes = [];

  for (const s of [-1, 1]) {
    const wingCenterZ = s * (doorAsmW * 0.5 + frontWingD * 0.5);
    extStoneBoxes.push(
      { x: halfW - wallT * 0.5, y: 0.48, z: wingCenterZ, sx: wallT, sy: 0.96, sz: frontWingD },
      { x: halfW - wallT * 0.5, y: 0.58, z: s * (halfD - 0.28), sx: wallT + 0.14, sy: 1.16, sz: 0.58 }
    );
    extUpperBoxes.push(
      { x: halfW - wallT * 0.5, y: doorH + (totalWallH - doorH) * 0.5, z: wingCenterZ, sx: wallT, sy: totalWallH - doorH, sz: frontWingD },
      { x: halfW - wallT * 0.5, y: 1.16 + (totalWallH - 1.16) * 0.5, z: s * (halfD - 0.28), sx: wallT + 0.12, sy: totalWallH - 1.16, sz: 0.56 }
    );
    glassBoxes.push({ x: halfW - wallT * 0.5, y: 1.82, z: wingCenterZ, sx: 0.05, sy: 1.72, sz: frontWingD - 0.4 });
    mullionBoxes.push({ x: halfW - wallT * 0.5, y: 1.82, z: wingCenterZ, sx: 0.16, sy: 1.72, sz: 0.1 });
  }
  if (profile.brand === 'loves') {
    extUpperBoxes.push({ x: halfW - 1.15, y: totalWallH + 1.15, z: 0, sx: 2.6, sy: 2.35, sz: 7.6 });
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, extWallMat, extWallBoxes, true, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, extUpperMat, extUpperBoxes, true, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, extBaseStoneMat, extStoneBoxes, true, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, storefrontGlassMat, glassBoxes);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, mullionBoxes);

  // Crisp Interior Gypsum Wall Paneling
  const backWallInt = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.4, H), intWallMat);
  backWallInt.position.set(-halfW + wallT + 0.045, H * 0.5, 0);
  backWallInt.rotation.y = Math.PI * 0.5;
  const northInt = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, H), intWallMat);
  northInt.position.set(0, H * 0.5, -halfD + wallT + 0.045);
  const southInt = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, H), intWallMat);
  southInt.position.set(0, H * 0.5, halfD - wallT - 0.045);
  southInt.rotation.y = Math.PI;
  g.add(backWallInt, northInt, southInt);

  // Automatic Sliding Glass Double Doors
  const sliding = buildAutomaticSlidingDoorAssembly(
    THREE,
    { width: doorAsmW, doorOpenSpan, height: doorH, frameColor: '#22262e', accentColor: profile.trimColor },
    shared
  );
  sliding.group.position.set(halfW - wallT * 0.5, 0, 0);
  g.add(sliding.group);

  // Shaded Front Entry Awning + Parapet Trim + Tower Coping (batched!)
  const trimBoxes = [
    { x: halfW + 1.38, y: 3.24, z: 0, sx: 2.8, sy: 0.36, sz: D + 0.4 },
    { x: 0, y: totalWallH + 0.22, z: 0, sx: W + 0.28, sy: 0.44, sz: D + 0.28 },
  ];
  const accentBoxes = [
    { x: halfW + 1.38, y: 3.49, z: 0, sx: 2.9, sy: 0.14, sz: D + 0.5 },
    { x: 0, y: totalWallH + 0.54, z: 0, sx: W + 0.38, sy: 0.2, sz: D + 0.38 },
  ];
  if (profile.brand === 'loves') {
    trimBoxes.push({ x: halfW - 1.15, y: totalWallH + 2.08, z: 0, sx: 2.8, sy: 0.28, sz: 7.9 });
    accentBoxes.push({ x: halfW - 1.15, y: totalWallH + 2.42, z: 0, sx: 2.9, sy: 0.36, sz: 8.0 });
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, trimMat, trimBoxes, true);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, accentMat, accentBoxes);

  // Roof + Interior Acoustic Ceiling + Instanced Overhead LED Troffers
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.32, D - 0.2), roofMat);
  roofSlab.position.set(0, H + 0.18, 0);
  const intCeiling = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, D - 0.5), ceilMat);
  intCeiling.position.set(0, H - 0.04, 0);
  intCeiling.rotation.x = Math.PI * 0.5;
  g.add(roofSlab, intCeiling);

  const trofferMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: new THREE.Color('#fff9ee'),
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });
  shared.matsToDispose.push(trofferMat);
  emissiveMats.push({ mat: trofferMat, day: 1.15, night: 1.65 });

  const trofferTs = [];
  for (let tx = -halfW + 2.6; tx <= halfW - 2.4; tx += 3.8) {
    for (let tz = -halfD + 2.6; tz <= halfD - 2.4; tz += 4.2) {
      trofferTs.push({ x: tx, y: H - 0.09, z: tz, sx: 0.65, sy: 0.04, sz: 1.35 });
    }
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, trofferMat, trofferTs);

  // Warm & Cold Interior PointLights
  const mainLight = new THREE.PointLight('#fff6e5', 1.5, 24, 1.35);
  mainLight.position.set(1.2, H - 0.45, 0);
  const coolerLight = new THREE.PointLight('#d6f0ff', 0.95, 18, 1.4);
  coolerLight.position.set(-halfW + 3.0, H - 0.75, -1.0);
  g.add(mainLight, coolerLight);
  pointLights.push({ light: mainLight, day: 1.35, night: 2.2 }, { light: coolerLight, day: 0.85, night: 1.4 });

  // 3. Exterior Brand Sign + Exterior Food Tenant Facade Badges + Outdoor Ice/Propane + Bollards
  const extSignTex = createStoreMuralTex(THREE, profile, tracker);
  const extSignMat = new THREE.MeshStandardMaterial({
    map: extSignTex,
    color: extSignTex ? '#ffffff' : profile.accentColor,
    roughness: 0.3,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: extSignTex || null,
    emissiveIntensity: 0.36,
  });
  shared.matsToDispose.push(extSignMat);
  emissiveMats.push({ mat: extSignMat, day: 0.25, night: 0.98 });

  const extSignY = profile.brand === 'loves' ? totalWallH + 0.92 : H + 0.62;
  const extSign = new THREE.Mesh(new THREE.PlaneGeometry(profile.brand === 'loves' ? 7.2 : 11.2, 2.0), extSignMat);
  extSign.position.set(halfW + 0.24, extSignY, 0);
  extSign.rotation.y = Math.PI * 0.5;
  g.add(extSign);

  if (Array.isArray(profile.foodTenants) && profile.foodTenants.length > 0) {
    profile.foodTenants.forEach((tenant, idx) => {
      const badgeTex = createSmallSignTex(
        THREE,
        {
          bg: tenant.brandHeader,
          fg: tenant.textColor,
          border: tenant.brandAccent,
          line1: tenant.name,
          line2: 'OPEN INSIDE · WALK IN!',
          w: 384,
          h: 128,
        },
        tracker
      );
      const badgeMat = new THREE.MeshStandardMaterial({
        map: badgeTex,
        color: badgeTex ? '#ffffff' : tenant.brandHeader,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: badgeTex || null,
        emissiveIntensity: 0.35,
      });
      shared.matsToDispose.push(badgeMat);
      emissiveMats.push({ mat: badgeMat, day: 0.26, night: 0.95 });
      const bSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.3), badgeMat);
      const bz = idx === 0 ? halfD - 3.0 : -halfD + 3.0;
      bSign.position.set(halfW + 0.12, H + 0.65, bz);
      bSign.rotation.y = Math.PI * 0.5;
      g.add(bSign);
    });
  }

  const outdoorUnits = buildOutdoorIceAndPropane(THREE, shared, tracker);
  outdoorUnits.position.set(halfW + 0.55, 0.06, -halfD * 0.55);
  g.add(outdoorUnits);

  const storeBollardMat = profile.brand === 'loves' ? shared.redBollardMat : shared.yellowBollardMat;
  addInstancedBatch(
    THREE,
    g,
    shared.bollardGeo,
    storeBollardMat,
    [-halfD + 1.2, -halfD + 3.6, -2.55, 2.55, halfD - 3.6, halfD - 1.2].map((bz) => ({ x: halfW + 3.1, y: 0.58, z: bz })),
    true
  );

  // 4. HIGH-DETAIL WALK-IN C-STORE INTERIOR FURNISHINGS

  // (A) Illuminated Glass-Door Beverage Cooler Wall (Rear -X Wall)
  const coolerDoors = profile.coolerDoors || 10;
  const coolerLen = Math.min(D - 4.6, 13.8);
  const coolerDepth = 1.05;
  const coolerH = 2.7;
  const coolerZ = -0.8;
  const coolerX = -halfW + wallT + coolerDepth * 0.5 + 0.05;

  const coolerCabinet = new THREE.Mesh(
    new THREE.BoxGeometry(coolerDepth, coolerH, coolerLen),
    new THREE.MeshStandardMaterial({ color: '#181c22', roughness: 0.42, metalness: 0.35 })
  );
  coolerCabinet.position.set(coolerX, floorY + coolerH * 0.5, coolerZ);
  shared.matsToDispose.push(coolerCabinet.material);
  g.add(coolerCabinet);

  const coolerTex = createCoolerWallTex(THREE, coolerDoors, tracker);
  const coolerFaceMat = new THREE.MeshStandardMaterial({
    map: coolerTex,
    color: coolerTex ? '#ffffff' : '#bae6fd',
    roughness: 0.16,
    metalness: 0.18,
    emissive: new THREE.Color('#e0f4ff'),
    emissiveMap: coolerTex || null,
    emissiveIntensity: 0.62,
  });
  shared.matsToDispose.push(coolerFaceMat);
  emissiveMats.push({ mat: coolerFaceMat, day: 0.52, night: 0.94 });

  const coolerFace = new THREE.Mesh(new THREE.PlaneGeometry(coolerLen - 0.12, coolerH - 0.12), coolerFaceMat);
  coolerFace.position.set(coolerX + coolerDepth * 0.5 + 0.045, floorY + coolerH * 0.5, coolerZ);
  coolerFace.rotation.y = Math.PI * 0.5;
  g.add(coolerFace);

  const rrTex = createSmallSignTex(
    THREE,
    {
      bg: '#0f2942',
      fg: '#ffffff',
      border: '#38bdf8',
      line1: 'RESTROOMS & SHOWERS →',
      line2: profile.id === 'quartzsite' ? 'CLEAN RESTROOMS · 5 SHOWERS · 24/7' : 'CLEAN RESTROOMS · 8 SHOWERS · 24/7',
      w: 384,
      h: 128,
    },
    tracker
  );
  const rrMat = new THREE.MeshStandardMaterial({
    map: rrTex,
    color: rrTex ? '#ffffff' : '#0f2942',
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: rrTex || null,
    emissiveIntensity: 0.36,
  });
  shared.matsToDispose.push(rrMat);
  const rrSign = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.68), rrMat);
  rrSign.position.set(-halfW + wallT + 0.1, 3.25, -halfD + 1.55);
  rrSign.rotation.y = Math.PI * 0.5;
  g.add(rrSign);

  // (B) Love's Heart Wall Mural + Checkout Counter + Live Love's Connect App Scanner Kiosk
  const checkZ = -halfD + 2.15;
  const checkX = halfW - 4.0;

  const muralMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.25), extSignMat);
  muralMesh.position.set(checkX - 0.35, 2.65, -halfD + wallT + 0.09);
  g.add(muralMesh);

  const counterMat = new THREE.MeshStandardMaterial({ color: '#443227', roughness: 0.55 });
  const topCounterMat = new THREE.MeshStandardMaterial({ color: '#d8d1c4', roughness: 0.25, metalness: 0.08 });
  shared.matsToDispose.push(counterMat, topCounterMat);

  const bevX = -1.1;
  const bevZ = -halfD + 5.1;
  const bevW = 5.2;
  const bevD = 1.48;

  // Batch Checkout + Beverage Counter Bases & Countertops
  addInstancedBatch(THREE, g, shared.unitBoxGeo, counterMat, [
    { x: checkX, y: floorY + 0.48, z: checkZ, sx: 5.0, sy: 0.96, sz: 1.08 },
    { x: bevX, y: floorY + 0.47, z: bevZ, sx: bevW, sy: 0.94, sz: bevD },
  ]);
  addInstancedBatch(THREE, g, shared.unitBoxGeo, topCounterMat, [
    { x: checkX, y: floorY + 1.0, z: checkZ, sx: 5.16, sy: 0.08, sz: 1.22 },
    { x: bevX, y: floorY + 0.98, z: bevZ, sx: bevW + 0.14, sy: 0.08, sz: bevD + 0.14 },
  ]);

  const dynCheckScreen = createDynamicCheckoutScreenTex(THREE, profile, tracker);
  const regScreenMat = new THREE.MeshStandardMaterial({
    map: dynCheckScreen.tex,
    color: dynCheckScreen.tex ? '#ffffff' : '#38bdf8',
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: dynCheckScreen.tex || null,
    emissiveIntensity: 0.72,
    roughness: 0.2,
  });
  shared.matsToDispose.push(regScreenMat);
  checkoutScreens.push({ stationId: profile.id, profile, redraw: dynCheckScreen.redraw });

  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.darkSteelMat, [
    { x: checkX - 1.45, y: floorY + 1.22, z: checkZ - 0.1, sx: 0.42, sy: 0.38, sz: 0.34 },
    { x: checkX, y: floorY + 1.22, z: checkZ - 0.1, sx: 0.42, sy: 0.38, sz: 0.34 },
    { x: checkX + 1.35, y: floorY + 1.22, z: checkZ - 0.1, sx: 0.42, sy: 0.38, sz: 0.34 },
    { x: checkX + 2.1, y: floorY + 1.26, z: checkZ + 0.24, sx: 0.36, sy: 0.48, sz: 0.28 },
  ]);
  addInstancedBatch(THREE, g, shared.unitPlaneGeo, regScreenMat, [
    { x: checkX - 1.45, y: floorY + 1.24, z: checkZ + 0.12, sx: 0.42, sy: 0.24, sz: 1 },
    { x: checkX, y: floorY + 1.24, z: checkZ + 0.12, sx: 0.42, sy: 0.24, sz: 1 },
    { x: checkX + 1.35, y: floorY + 1.24, z: checkZ + 0.12, sx: 0.42, sy: 0.24, sz: 1 },
  ]);
  const scannerGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.24), regScreenMat);
  scannerGlow.position.set(checkX + 2.1, floorY + 1.34, checkZ + 0.42);
  g.add(scannerGlow);

  // (C) Coffee Brewers + Soda Fountain + Stacked Cups + Glowing Amber Hot Roller Grill
  const rollerX = bevX + 1.95;
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, [
    { x: bevX - 2.05, y: floorY + 1.43, z: bevZ - 0.12, sx: 0.56, sy: 0.82, sz: 0.62 },
    { x: bevX - 1.25, y: floorY + 1.43, z: bevZ - 0.12, sx: 0.56, sy: 0.82, sz: 0.62 },
    { x: bevX - 0.45, y: floorY + 1.43, z: bevZ - 0.12, sx: 0.56, sy: 0.82, sz: 0.62 },
    { x: rollerX, y: floorY + 1.13, z: bevZ - 0.05, sx: 1.0, sy: 0.22, sz: 0.72 },
  ]);
  addInstancedBatch(THREE, g, shared.hopperCylGeo, shared.coffeeBeanMat, [
    { x: bevX - 2.05, y: floorY + 1.98, z: bevZ - 0.12 },
    { x: bevX - 1.25, y: floorY + 1.98, z: bevZ - 0.12 },
    { x: bevX - 0.45, y: floorY + 1.98, z: bevZ - 0.12 },
  ]);
  addInstancedBatch(THREE, g, shared.cupCylGeo, shared.whitePlasticMat, [
    { x: bevX + 1.45, y: floorY + 1.2, z: bevZ + 0.38 },
    { x: bevX + 1.61, y: floorY + 1.2, z: bevZ + 0.38 },
    { x: bevX + 1.77, y: floorY + 1.2, z: bevZ + 0.38 },
  ]);
  addInstancedBatch(
    THREE,
    g,
    shared.rollerTubeGeo,
    shared.copperRollerMat,
    [0, 1, 2, 3, 4].map((r) => ({ x: rollerX, y: floorY + 1.26, z: bevZ - 0.26 + r * 0.1, rz: Math.PI * 0.5 }))
  );

  const fountainBody = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.94, 0.68), shared.darkSteelMat);
  fountainBody.position.set(bevX + 0.65, floorY + 1.49, bevZ - 0.12);
  const fHeaderTex = createCoffeeAndFountainHeaderTex(THREE, tracker);
  const fHeaderMat = new THREE.MeshStandardMaterial({
    map: fHeaderTex,
    color: fHeaderTex ? '#ffffff' : '#f59e0b',
    emissive: new THREE.Color('#fff1cc'),
    emissiveMap: fHeaderTex || null,
    emissiveIntensity: 0.68,
    roughness: 0.25,
  });
  shared.matsToDispose.push(fHeaderMat);
  const fMarquee = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.34), fHeaderMat);
  fMarquee.position.set(bevX + 0.65, floorY + 1.72, bevZ + 0.27);
  const bevSign = new THREE.Mesh(new THREE.BoxGeometry(bevW, 0.52, 0.12), fHeaderMat);
  bevSign.position.set(bevX, 3.35, bevZ);

  const amberGlowMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    emissive: new THREE.Color('#f59e0b'),
    emissiveIntensity: 0.92,
    roughness: 0.22,
    transparent: true,
    opacity: 0.42,
  });
  shared.matsToDispose.push(amberGlowMat);
  const sneezeGuard = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.44, 0.74), amberGlowMat);
  sneezeGuard.position.set(rollerX, floorY + 1.44, bevZ - 0.05);
  g.add(fountainBody, fMarquee, bevSign, sneezeGuard);

  // (D) Road-Trip Snack & Mobile To Go Gondola Aisles (Wide Open Walkways!)
  const aisleCount = profile.isShowpiece ? 3 : 2;
  const gondolaW = 3.8;
  const gondolaD = 0.78;
  const gondolaH = 1.62;
  const gondolaX = 0.35;
  const aisleStartZ = profile.isShowpiece ? -0.9 : 0.2;
  const aisleSpacingZ = 2.65;

  for (let a = 0; a < aisleCount; a++) {
    const gz = aisleStartZ + a * aisleSpacingZ;
    if (gz > halfD - 4.4) continue;

    const gondFrame = new THREE.Mesh(
      new THREE.BoxGeometry(gondolaW, gondolaH, gondolaD),
      new THREE.MeshStandardMaterial({ color: '#d8d2c6', roughness: 0.72 })
    );
    gondFrame.position.set(gondolaX, floorY + gondolaH * 0.5, gz);
    gondFrame.castShadow = true;
    shared.matsToDispose.push(gondFrame.material);
    g.add(gondFrame);

    const shelfTex = createSnackGondolaTex(THREE, a, tracker);
    const shelfMat = new THREE.MeshStandardMaterial({ map: shelfTex, color: shelfTex ? '#ffffff' : '#e2e8f0', roughness: 0.52 });
    shared.matsToDispose.push(shelfMat);

    const facePos = new THREE.Mesh(new THREE.PlaneGeometry(gondolaW - 0.08, gondolaH - 0.08), shelfMat);
    facePos.position.set(gondolaX, floorY + gondolaH * 0.5, gz + gondolaD * 0.5 + 0.045);
    const faceNeg = new THREE.Mesh(new THREE.PlaneGeometry(gondolaW - 0.08, gondolaH - 0.08), shelfMat);
    faceNeg.position.set(gondolaX, floorY + gondolaH * 0.5, gz - gondolaD * 0.5 - 0.045);
    faceNeg.rotation.y = Math.PI;
    g.add(facePos, faceNeg);

    addLocalCollider(
      THREE,
      colliders,
      stationWorldMatrix,
      storeCenterX + gondolaX - gondolaW * 0.5,
      storeCenterX + gondolaX + gondolaW * 0.5,
      gz - gondolaD * 0.5,
      gz + gondolaD * 0.5,
      { stationId: profile.id, kind: 'gondola' }
    );
  }

  // Sunglasses Display Carousel near front-right entry
  const carouselX = halfW - 2.35;
  const carouselZ = 2.65;
  const carouselPost = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.56, 8), shared.darkSteelMat);
  carouselPost.position.set(carouselX, floorY + 0.78, carouselZ);
  const carouselTop = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.14, 10), accentMat);
  carouselTop.position.set(carouselX, floorY + 1.62, carouselZ);
  g.add(carouselPost, carouselTop);

  // (E) VERIFIED ON-SITE FAST-FOOD TENANT COUNTER(S) + DINING BOOTHS (South +Z Wing)
  const tenants = Array.isArray(profile.foodTenants) ? profile.foodTenants : [];
  const foodCounterAnchors = [];
  if (tenants.length > 0) {
    const fz = halfD - 2.15;
    const totalFoodW = Math.min(W - 4.0, 9.8);
    const eachW = tenants.length > 1 ? totalFoodW * 0.48 : Math.min(totalFoodW, 7.2);

    tenants.forEach((tenant, idx) => {
      const fx = tenants.length > 1 ? (idx === 0 ? -totalFoodW * 0.255 : totalFoodW * 0.255) - 0.3 : -0.4;
      const tenantMat = new THREE.MeshStandardMaterial({ color: tenant.brandHeader, roughness: 0.42 });
      shared.matsToDispose.push(tenantMat);

      const fBase = new THREE.Mesh(new THREE.BoxGeometry(eachW, 1.0, 0.96), tenantMat);
      fBase.position.set(fx, floorY + 0.5, fz);
      const fTop = new THREE.Mesh(new THREE.BoxGeometry(eachW + 0.12, 0.08, 1.12), topCounterMat);
      fTop.position.set(fx, floorY + 1.04, fz);

      const caseMat = new THREE.MeshStandardMaterial({
        color: tenant.id === 'chesters' ? '#fbbf24' : '#bae6fd',
        emissive: new THREE.Color(tenant.id === 'chesters' ? '#f59e0b' : '#38bdf8'),
        emissiveIntensity: tenant.id === 'chesters' ? 0.65 : 0.22,
        transparent: true,
        opacity: 0.36,
        roughness: 0.12,
      });
      shared.matsToDispose.push(caseMat);
      const glassCase = new THREE.Mesh(new THREE.BoxGeometry(eachW * 0.65, 0.44, 0.62), caseMat);
      glassCase.position.set(fx, floorY + 1.3, fz - 0.06);

      const menuTex = createFastFoodMenuTex(THREE, tenant, tracker);
      const menuMat = new THREE.MeshStandardMaterial({
        map: menuTex,
        color: menuTex ? '#ffffff' : tenant.brandHeader,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: menuTex || null,
        emissiveIntensity: 0.72,
        roughness: 0.24,
      });
      shared.matsToDispose.push(menuMat);
      emissiveMats.push({ mat: menuMat, day: 0.58, night: 1.08 });

      const menuBoard = new THREE.Mesh(new THREE.PlaneGeometry(eachW - 0.2, 1.48), menuMat);
      menuBoard.position.set(fx, 2.92, halfD - wallT - 0.12);
      menuBoard.rotation.y = Math.PI;
      g.add(fBase, fTop, glassCase, menuBoard);

      foodCounterAnchors.push({ tenant, fx, fz, targetMesh: fBase });

      addLocalCollider(
        THREE,
        colliders,
        stationWorldMatrix,
        storeCenterX + fx - eachW * 0.5,
        storeCenterX + fx + eachW * 0.5,
        fz - 0.52,
        halfD - 0.1,
        { stationId: profile.id, kind: 'food_counter' }
      );
    });

    // Instanced Dining Booths overlooking front windows
    const boothX = halfW - 1.95;
    addInstancedBatch(
      THREE,
      g,
      shared.unitBoxGeo,
      topCounterMat,
      [halfD - 4.4, halfD - 2.3].map((bz) => ({ x: boothX, y: floorY + 0.39, z: bz, sx: 1.1, sy: 0.78, sz: 0.78 }))
    );
    addInstancedBatch(THREE, g, shared.unitBoxGeo, trimMat, [
      { x: boothX, y: floorY + 0.23, z: halfD - 5.06, sx: 1.1, sy: 0.46, sz: 0.42 },
      { x: boothX, y: floorY + 0.23, z: halfD - 3.74, sx: 1.1, sy: 0.46, sz: 0.42 },
      { x: boothX, y: floorY + 0.23, z: halfD - 2.96, sx: 1.1, sy: 0.46, sz: 0.42 },
      { x: boothX, y: floorY + 0.23, z: halfD - 1.64, sx: 1.1, sy: 0.46, sz: 0.42 },
    ]);
  }

  stationGroup.add(g);

  // 5. SOLID WALL & COUNTER COLLIDERS (WITH WIDE OPEN 3.0m SLIDING DOORWAY!)
  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX - halfW, storeCenterX - halfW + wallT + coolerDepth, -halfD, halfD, {
    stationId: profile.id,
    kind: 'back_wall',
  });
  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX - halfW, storeCenterX + halfW, -halfD, -halfD + wallT, {
    stationId: profile.id,
    kind: 'side_wall',
  });
  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX - halfW, storeCenterX + halfW, halfD - wallT, halfD, {
    stationId: profile.id,
    kind: 'side_wall',
  });

  // Rock-solid front storefront glass window colliders (0.74m thick — impossible to clip through glass!),
  // leaving ONLY the 3.0m automatic sliding doorway (z in [-1.52, +1.52]) cleanly open!
  const doorClearHalf = doorOpenSpan * 0.5 + 0.02;
  addLocalCollider(
    THREE,
    colliders,
    stationWorldMatrix,
    storeCenterX + halfW - 0.58,
    storeCenterX + halfW + 0.16,
    -halfD,
    -doorClearHalf,
    { stationId: profile.id, kind: 'front_wall_north' }
  );
  addLocalCollider(
    THREE,
    colliders,
    stationWorldMatrix,
    storeCenterX + halfW - 0.58,
    storeCenterX + halfW + 0.16,
    doorClearHalf,
    halfD,
    { stationId: profile.id, kind: 'front_wall_south' }
  );
  // Solid collider for outdoor Packaged Ice Merchandiser & Propane Exchange Cage along north sidewalk!
  addLocalCollider(
    THREE,
    colliders,
    stationWorldMatrix,
    storeCenterX + halfW + 0.05,
    storeCenterX + halfW + 1.12,
    -halfD * 0.55 - 2.45,
    -halfD * 0.55 + 2.38,
    { stationId: profile.id, kind: 'outdoor_ice_propane' }
  );

  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX + checkX - 2.5, storeCenterX + checkX + 2.5, -halfD + 0.3, checkZ + 0.6, {
    stationId: profile.id,
    kind: 'checkout',
  });
  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX + bevX - bevW * 0.5, storeCenterX + bevX + bevW * 0.5, bevZ - bevD * 0.5, bevZ + bevD * 0.5, {
    stationId: profile.id,
    kind: 'coffee_island',
  });

  // 6. REGISTER AUTOMATIC SLIDING DOOR ANIMATOR & WORLD INTERACTABLES
  const doorWorldPos = new THREE.Vector3(storeCenterX + halfW - wallT * 0.5, 0, 0).applyMatrix4(stationWorldMatrix);
  slidingDoors.push({
    stationId: profile.id,
    worldPos: doorWorldPos,
    leftDoor: sliding.leftDoor,
    rightDoor: sliding.rightDoor,
    closedLeftZ: sliding.closedLeftZ,
    closedRightZ: sliding.closedRightZ,
    slideTravel: sliding.slideTravel,
    sensorLedMat: sliding.sensorLedMat,
    openAmount: 0,
  });

  function registerInteractable(idSuffix, kind, label, prompt, localX, localY, localZ, radius, action, targetMesh) {
    const wp = new THREE.Vector3(storeCenterX + localX, localY, localZ).applyMatrix4(stationWorldMatrix);
    const item = {
      id: `${profile.id}_${idSuffix}`,
      stationId: profile.id,
      kind,
      label,
      prompt,
      x: Math.round(wp.x * 100) / 100,
      y: Math.round(wp.y * 100) / 100,
      z: Math.round(wp.z * 100) / 100,
      radius,
      action,
    };
    interactables.push(item);
    if (targetMesh) {
      targetMesh.userData.interactableId = item.id;
      targetMesh.userData.interactable = item;
      interactiveMeshes.push(targetMesh);
    }
    return item;
  }

  if (profile.brand === 'loves') {
    registerInteractable(
      'loves_app',
      'loves_app',
      `Activate Love's App (-10¢/gal → $${profile.netAppPrice.toFixed(3)} net!)`,
      `📱 Activate Love's App (-10¢/gal → $${profile.netAppPrice.toFixed(3)} net!)`,
      checkX + 1.8,
      1.3,
      checkZ + 0.85,
      3.5,
      'activate_loves_app',
      scannerGlow
    );
    registerInteractable(
      'coffee',
      'coffee',
      'Grab Desert Road Coffee',
      '☕ Grab Desert Road Coffee',
      bevX,
      1.35,
      bevZ + 0.95,
      3.4,
      'grab_coffee',
      fountainBody
    );
    registerInteractable(
      'cooler',
      'cooler',
      'Grab Cold Drink for US-60',
      '🥤 Grab Cold Drink for US-60',
      coolerX + 1.1,
      1.4,
      coolerZ,
      4.0,
      'grab_drink',
      coolerFace
    );
  } else {
    registerInteractable(
      'coffee',
      'coffee',
      'Pilot Coffee Bar (Remember: Skip E15 Pumps!)',
      "☕ Grab Coffee — Fuel Pure Reg 87 at Love's #286 Across Exit 17!",
      bevX,
      1.35,
      bevZ + 0.95,
      3.4,
      'grab_coffee',
      fountainBody
    );
    registerInteractable(
      'cooler',
      'cooler',
      'Pilot Cooler Wall',
      '🥤 Grab Cold Drink',
      coolerX + 1.1,
      1.4,
      coolerZ,
      3.8,
      'grab_drink',
      coolerFace
    );
  }

  foodCounterAnchors.forEach((fc, idx) => {
    registerInteractable(
      idx === 0 ? 'food' : `food_${fc.tenant.id}`,
      'food_counter',
      `Check ${fc.tenant.name}`,
      `🍔 ${fc.tenant.prompt}`,
      fc.fx,
      1.35,
      fc.fz - 0.85,
      3.6,
      'check_food_counter',
      fc.targetMesh
    );
  });

  return {
    doorWorldPos,
    walkSpawnLocal: new THREE.Vector3(storeCenterX + halfW + 4.4, 0, 0),
    walkInsideLocal: new THREE.Vector3(storeCenterX + halfW - 2.6, 0, 0),
  };
}

// -----------------------------------------------------------------------------
// 8. PHOTO-ACCURATE COSTCO WAREHOUSE + OUTDOOR FOOD COURT + SOLAR CARPORTS
// -----------------------------------------------------------------------------
function buildCostcoWarehouseBuilding(THREE, profile, storeCenterX, stationGroup, stationWorldMatrix, ctx) {
  const { shared, tracker, colliders, interactables, interactiveMeshes, emissiveMats } = ctx;
  const g = new THREE.Group();
  g.position.set(storeCenterX, 0, 0);

  const W = profile.storeW;
  const D = profile.storeD;
  const H = profile.storeH;
  const halfW = W * 0.5;
  const halfD = D * 0.5;
  const isPalmDesert = profile.id === 'palmdesert';

  const wallTex = isPalmDesert
    ? createStuccoMasonryTextures(THREE, profile.wallColor, '#cbbba2', 5, tracker)
    : createTiltUpConcreteTextures(THREE, profile.wallColor, profile.wallBandColor, tracker);

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex.map,
    bumpMap: wallTex.bumpMap,
    bumpScale: isPalmDesert ? 0.14 : 0.22,
    color: wallTex.map ? '#ffffff' : profile.wallColor,
    roughness: 0.82,
    metalness: 0.04,
  });
  const trimRedMat = new THREE.MeshStandardMaterial({ color: profile.trimColor, roughness: 0.4 });
  const trimBlueMat = new THREE.MeshStandardMaterial({ color: profile.accentColor, roughness: 0.4 });
  shared.matsToDispose.push(wallMat, trimRedMat, trimBlueMat);

  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), wallMat);
  mainBody.position.set(0, H * 0.5, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  g.add(mainBody);

  const vestW = 4.4;
  const vestD = 14.0;
  const vestH = 4.0;

  const redTrims = [
    { x: 0, y: H - 0.65, z: 0, sx: W + 0.34, sy: 0.62, sz: D + 0.34 },
    { x: halfW + vestW * 0.5, y: vestH, z: 0, sx: vestW, sy: 0.48, sz: vestD },
  ];
  if (isPalmDesert) {
    redTrims.push({ x: 0, y: H + 0.17, z: 0, sx: W + 0.44, sy: 0.34, sz: D + 0.44 });
  } else {
    const coping = new THREE.Mesh(new THREE.BoxGeometry(W + 0.44, 0.34, D + 0.44), trimBlueMat);
    coping.position.set(0, H + 0.17, 0);
    g.add(coping);
  }
  addInstancedBatch(THREE, g, shared.unitBoxGeo, trimRedMat, redTrims, true);

  // Giant COSTCO WHOLESALE Facade Sign
  const signTex = createCostcoWarehouseSignTex(THREE, profile.vestibuleSign, tracker);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    color: signTex ? '#ffffff' : '#f8f7f3',
    roughness: 0.32,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: signTex || null,
    emissiveIntensity: 0.26,
  });
  shared.matsToDispose.push(signMat);
  emissiveMats.push({ mat: signMat, day: 0.2, night: 0.88 });

  const mainSign = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 4.4), signMat);
  mainSign.position.set(halfW + 0.1, H - 3.0, 0);
  mainSign.rotation.y = Math.PI * 0.5;
  g.add(mainSign);

  // Vestibule Pillars & Sidewalk
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    shared.whitePlasticMat,
    [-vestD * 0.45, vestD * 0.45].map((vz) => ({ x: halfW + vestW - 0.35, y: vestH * 0.5, z: vz, sx: 0.42, sy: vestH, sz: 0.42 })),
    true
  );

  const vestFloor = new THREE.Mesh(new THREE.BoxGeometry(vestW + 1.8, 0.07, D - 2.0), shared.sidewalkMat);
  vestFloor.position.set(halfW + (vestW + 1.6) * 0.5, 0.035, 0);
  vestFloor.receiveShadow = true;
  g.add(vestFloor);

  // Outdoor Costco $1.50 Food Court Menu & Patio Tables
  const fcTex = createSmallSignTex(
    THREE,
    {
      bg: '#f8fafc',
      fg: '#e31837',
      border: '#005daa',
      line1: 'COSTCO FOOD COURT · $1.50 HOT DOG & SODA',
      line2: 'PIZZA SLICE $1.99 · RESTROOMS INSIDE · MEMBERS',
      w: 512,
      h: 160,
    },
    tracker
  );
  const fcMat = new THREE.MeshStandardMaterial({
    map: fcTex,
    color: fcTex ? '#ffffff' : '#f8fafc',
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: fcTex || null,
    emissiveIntensity: 0.36,
  });
  shared.matsToDispose.push(fcMat);
  const fcPanel = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.2), fcMat);
  fcPanel.position.set(halfW + 0.09, 1.55, 0);
  fcPanel.rotation.y = Math.PI * 0.5;
  // Unobstructed exterior Food Court banner mounted cleanly on front face of vestibule awning (+0.10m clear of awning edge!)
  const fcAwningSign = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 1.05), fcMat);
  fcAwningSign.position.set(halfW + vestW + 0.1, vestH + 0.08, 0);
  fcAwningSign.rotation.y = Math.PI * 0.5;
  g.add(fcPanel, fcAwningSign);

  addInstancedBatch(
    THREE,
    g,
    shared.tableTopGeo,
    shared.whitePlasticMat,
    [4.2, 6.4].map((tz) => ({ x: halfW + 2.8, y: 0.78, z: tz }))
  );
  addInstancedBatch(
    THREE,
    g,
    shared.tablePoleGeo,
    shared.darkSteelMat,
    [4.2, 6.4].map((tz) => ({ x: halfW + 2.8, y: 0.39, z: tz }))
  );

  // Instanced Red Shopping Cart Corral
  const corralZ = -halfD * 0.56;
  const corralX = halfW + 2.6;
  addInstancedBatch(THREE, g, shared.unitBoxGeo, shared.stainlessMat, [
    { x: corralX, y: 0.46, z: corralZ - 1.15, sx: 3.4, sy: 0.92, sz: 0.08 },
    { x: corralX, y: 0.46, z: corralZ + 1.15, sx: 3.4, sy: 0.92, sz: 0.08 },
    { x: corralX - 0.9, y: 0.52, z: corralZ, sx: 0.95, sy: 0.72, sz: 0.62 },
    { x: corralX - 0.32, y: 0.52, z: corralZ, sx: 0.95, sy: 0.72, sz: 0.62 },
    { x: corralX + 0.26, y: 0.52, z: corralZ, sx: 0.95, sy: 0.72, sz: 0.62 },
    { x: corralX + 0.84, y: 0.52, z: corralZ, sx: 0.95, sy: 0.72, sz: 0.62 },
  ]);
  addInstancedBatch(
    THREE,
    g,
    shared.unitBoxGeo,
    trimRedMat,
    [0, 1, 2, 3].map((c) => ({ x: corralX - 1.35 + c * 0.58, y: 0.94, z: corralZ, sx: 0.08, sy: 0.08, sz: 0.64 }))
  );

  if (profile.hasPalms) {
    addInstancedDesertPalms(
      THREE,
      g,
      [
        { x: halfW + 5.2, z: -halfD * 0.44 },
        { x: halfW + 5.2, z: halfD * 0.44 },
      ],
      9.2,
      shared
    );
  }
  if (profile.hasSolarCarports) {
    const carport = buildSolarCarport(THREE, 8.2, 14.5, shared, tracker);
    carport.position.set(14.5, 0, 26.8);
    g.add(carport);
  }

  stationGroup.add(g);

  addLocalCollider(THREE, colliders, stationWorldMatrix, storeCenterX - halfW, storeCenterX + halfW, -halfD, halfD, {
    stationId: profile.id,
    kind: 'warehouse',
  });

  const wp = new THREE.Vector3(storeCenterX + halfW + 2.4, 1.4, 0).applyMatrix4(stationWorldMatrix);
  const vestItem = {
    id: `${profile.id}_vestibule`,
    stationId: profile.id,
    kind: 'warehouse_vestibule',
    label: isPalmDesert ? 'Costco Palm Desert Restrooms & $1.50 Food Court' : 'Costco Burbank $1.50 Food Court & Warehouse',
    prompt: isPalmDesert ? '🌭 Visit Costco #441 Restrooms & $1.50 Food Court' : '🏪 Check Costco #677 Burbank Food Court & Warehouse',
    x: Math.round(wp.x * 100) / 100,
    y: Math.round(wp.y * 100) / 100,
    z: Math.round(wp.z * 100) / 100,
    radius: 4.2,
    action: 'warehouse_break',
  };
  interactables.push(vestItem);
  fcPanel.userData.interactableId = vestItem.id;
  fcPanel.userData.interactable = vestItem;
  interactiveMeshes.push(fcPanel);

  return {
    walkSpawnLocal: new THREE.Vector3(storeCenterX + halfW + 5.4, 0, 0),
    walkInsideLocal: new THREE.Vector3(storeCenterX + halfW + 2.4, 0, 0),
  };
}

// -----------------------------------------------------------------------------
// 9. COMPLETE SINGLE STATION ASSEMBLER (Mounted 100% Flush on 64m x 74m Pad!)
// -----------------------------------------------------------------------------
function buildCompleteStation(THREE, pad, ctx) {
  const profile = resolveStationProfile(pad);
  const {
    shared,
    tracker,
    colliders,
    pitStopZones,
    interactables,
    interactiveMeshes,
    emissiveMats,
    animatedPumps,
    stallLights,
  } = ctx;

  const stationGroup = new THREE.Group();
  stationGroup.name = `WalkableStation_${profile.id}`;

  const px = Number.isFinite(pad.x) ? pad.x : 0;
  const py = Number.isFinite(pad.y) ? pad.y : 0;
  const pz = Number.isFinite(pad.z) ? pad.z : 0;
  const heading = Number.isFinite(pad.heading) ? pad.heading : Math.PI * 0.5;

  stationGroup.position.set(px, py, pz);
  stationGroup.rotation.y = heading;

  const canopyX = 14.0;
  const storeX = profile.brand === 'costco' ? -20.0 : -15.0;

  // Batched Crosswalk Stripes & One-Way Lane Arrows (1 InstancedMesh total per station!)
  const crossStartX = storeX + profile.storeW * 0.5 + 3.8;
  const paintTs = [];
  for (let s = 0; s < 5; s++) {
    paintTs.push({ x: crossStartX + 2.0, y: 0.024, z: -1.2 + s * 0.6, rx: -Math.PI * 0.5, sx: 3.6, sy: 0.34, sz: 1 });
  }
  for (const laneX of [13.6, 22.0]) {
    for (const az of [-15.5, 15.5]) {
      paintTs.push({ x: laneX, y: 0.024, z: az, rx: -Math.PI * 0.5, sx: 0.32, sy: 2.2, sz: 1 });
    }
  }
  addInstancedBatch(THREE, stationGroup, shared.unitPlaneGeo, shared.whitePaintMat, paintTs);

  stationGroup.updateMatrixWorld(true);
  const stationWorldMatrix = stationGroup.matrixWorld.clone();

  // --- A. ILLUMINATED MULTI-LANE FUEL CANOPY ---
  const canW = profile.canopyW;
  const canD = profile.canopyD;
  const clearY = profile.canopyClearance;
  const lowerH = 0.36;
  const midH = 0.8;
  const topH = 0.28;
  const fasciaMidY = clearY + lowerH + midH * 0.5;

  const stripeMat = new THREE.MeshStandardMaterial({
    color: profile.fasciaStripe,
    roughness: 0.34,
    emissive: new THREE.Color(profile.fasciaStripe),
    emissiveIntensity: 0.24,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: profile.fasciaBg, roughness: 0.38, metalness: 0.1 });
  const topBandMat = new THREE.MeshStandardMaterial({ color: profile.fasciaTop, roughness: 0.38, metalness: 0.12 });
  const underCeilingMat = new THREE.MeshStandardMaterial({
    color: '#fffbf0',
    emissive: new THREE.Color('#fff1d4'),
    emissiveIntensity: 0.78,
    roughness: 0.24,
  });
  shared.matsToDispose.push(stripeMat, fasciaMat, topBandMat, underCeilingMat);
  emissiveMats.push({ mat: stripeMat, day: 0.18, night: 0.68 });
  emissiveMats.push({ mat: underCeilingMat, day: 0.48, night: 1.5 });

  const bandBot = new THREE.Mesh(new THREE.BoxGeometry(canW, lowerH, canD), stripeMat);
  bandBot.position.set(canopyX, clearY + lowerH * 0.5, 0);
  bandBot.castShadow = true;
  const bandMid = new THREE.Mesh(new THREE.BoxGeometry(canW, midH, canD), fasciaMat);
  bandMid.position.set(canopyX, clearY + lowerH + midH * 0.5 + 0.008, 0);
  bandMid.castShadow = true;
  const bandTop = new THREE.Mesh(new THREE.BoxGeometry(canW + 0.08, topH, canD + 0.08), topBandMat);
  bandTop.position.set(canopyX, clearY + lowerH + midH + topH * 0.5 + 0.016, 0);
  const canopyCeil = new THREE.Mesh(new THREE.PlaneGeometry(canW - 1.2, canD - 1.2), underCeilingMat);
  canopyCeil.rotation.x = Math.PI * 0.5;
  canopyCeil.position.set(canopyX, clearY - 0.06, 0);
  stationGroup.add(bandBot, bandMid, bandTop, canopyCeil);

  const fasciaSignTex = createCanopyFasciaTex(THREE, profile, tracker);
  const fasciaSignMat = new THREE.MeshStandardMaterial({
    map: fasciaSignTex,
    color: fasciaSignTex ? '#ffffff' : profile.fasciaBg,
    roughness: 0.3,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: fasciaSignTex || null,
    emissiveIntensity: 0.34,
  });
  shared.matsToDispose.push(fasciaSignMat);
  emissiveMats.push({ mat: fasciaSignMat, day: 0.24, night: 0.96 });

  // Strict +0.14m stand-off (+0.10m clear of bandTop overhang!) & 1.14m height framed cleanly -> ZERO diagonal Z-fighting!
  const sideSignW = Math.min(canD - 3.0, 23.0);
  const endSignW = Math.min(canW - 2.0, 16.0);
  const signH = 1.14;
  const signY = clearY + lowerH + midH * 0.5 - 0.02;
  addInstancedBatch(THREE, stationGroup, shared.unitPlaneGeo, fasciaSignMat, [
    { x: canopyX + canW * 0.5 + 0.14, y: signY, z: 0, ry: Math.PI * 0.5, sx: sideSignW, sy: signH, sz: 1 },
    { x: canopyX - canW * 0.5 - 0.14, y: signY, z: 0, ry: -Math.PI * 0.5, sx: sideSignW, sy: signH, sz: 1 },
    { x: canopyX, y: signY, z: -canD * 0.5 - 0.14, ry: Math.PI, sx: endSignW, sy: signH, sz: 1 },
    { x: canopyX, y: signY, z: canD * 0.5 + 0.14, ry: 0, sx: endSignW, sy: signH, sz: 1 },
  ]);

  // --- B. INSTANCED FUEL ISLANDS, COLUMNS, BOLLARDS & LIVE-ANIMATED DISPENSERS ---
  const islandLen = canD - 5.2;
  const islandW = 1.48;
  const islandH = 0.22;
  const isCostco = profile.brand === 'costco';
  const isE15 = !!profile.isE15Warning;
  const bollardMat = profile.brand === 'loves' ? shared.redBollardMat : shared.yellowBollardMat;
  const pumpUpperMat = isCostco ? shared.costcoPumpMat : isE15 ? shared.pilotPumpMat : shared.lovesPumpMat;
  const pumpHoodMat = isCostco ? shared.costcoBlueMat : isE15 ? shared.pilotRedMat : shared.lovesYellowMat;
  const nozzleMat = isE15 ? shared.e15BlueNozzleMat : isCostco ? shared.blackRubberMat : shared.yellowNozzleMat;

  // Shared static pump face texture & topper for outer pumps (saves 20 redundant 512x768 GPU textures!)
  const sharedOuterPumpDyn = createDynamicPumpTexture(THREE, profile, 0, tracker);
  const sharedOuterFaceMat = new THREE.MeshStandardMaterial({
    map: sharedOuterPumpDyn.tex,
    color: sharedOuterPumpDyn.tex ? '#ffffff' : '#1e293b',
    roughness: 0.28,
    metalness: 0.08,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: sharedOuterPumpDyn.tex || null,
    emissiveIntensity: sharedOuterPumpDyn.tex ? 0.34 : 0,
  });
  const sharedTopperTex = createSmallSignTex(
    THREE,
    {
      bg: isCostco ? '#005daa' : isE15 ? '#facc15' : '#d61a1f',
      fg: isE15 ? '#18181b' : '#ffffff',
      border: isE15 ? '#c8102e' : '#ffffff',
      line1: isE15 ? '⚠ [E15] TRAP' : isCostco ? 'COSTCO GAS' : "LOVE'S REG 87",
      line2: isE15 ? 'NOT REG 87 · SKIP!' : isCostco ? `$${profile.priceStr}${profile.priceFrac} · TOP TIER` : `-10¢ APP · $${profile.priceStr}${profile.priceFrac}`,
      w: 256,
      h: 128,
    },
    tracker
  );
  const sharedTopperMat = new THREE.MeshStandardMaterial({
    map: sharedTopperTex,
    color: sharedTopperTex ? '#ffffff' : '#005daa',
    roughness: 0.32,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: sharedTopperTex || null,
    emissiveIntensity: 0.3,
  });
  shared.matsToDispose.push(sharedOuterFaceMat, sharedTopperMat);

  const islandTs = [];
  const colTs = [];
  const sleeveTs = [];
  const bollardTs = [];
  const trashBodyTs = [];
  const trashHoodTs = [];
  const trashSlotTs = [];
  const squeegeeTs = [];
  const pumpBaseTs = [];
  const pumpUpperTs = [];
  const pumpHoodTs = [];
  const pumpMastTs = [];
  const holsterTs = [];
  const staticNozzleTs = [];
  const staticHosePosTs = [];
  const staticHoseNegTs = [];
  const outerFaceTs = [];
  const topperTs = [];
  const stallOpenTs = [];
  const stallOccTs = [];

  let pumpCounter = 1;
  const islandXs = profile.islandXs || [9.0, 18.2];

  for (let iIdx = 0; iIdx < islandXs.length; iIdx++) {
    const ix = islandXs[iIdx];
    const sideSign = iIdx === 0 ? -1 : 1;

    islandTs.push({ x: ix, y: islandH * 0.5, z: 0, sx: islandW, sy: islandH, sz: islandLen });
    for (const cz of [-islandLen * 0.34, islandLen * 0.34]) {
      colTs.push({ x: ix, y: clearY * 0.5, z: cz, sx: 0.62, sy: clearY, sz: 0.62 });
      sleeveTs.push({ x: ix, y: 0.58 + islandH, z: cz, sx: 0.72, sy: 1.15, sz: 0.72 });
      // Tight individual steel canopy column collider (leaves wide walkable paths between pumps & columns!)
      addLocalCollider(THREE, colliders, stationWorldMatrix, ix - 0.42, ix + 0.42, cz - 0.42, cz + 0.42, {
        stationId: profile.id,
        kind: 'canopy_column',
      });
    }
    for (const bz of [-islandLen * 0.5 - 0.45, islandLen * 0.5 + 0.45]) {
      bollardTs.push({ x: ix - 0.34, y: 0.58, z: bz }, { x: ix + 0.34, y: 0.58, z: bz });
      addLocalCollider(THREE, colliders, stationWorldMatrix, ix - 0.52, ix + 0.52, bz - 0.2, bz + 0.2, {
        stationId: profile.id,
        kind: 'island_bollards',
      });
    }
    // Detailed commercial fuel-island trash valet w/ stainless dome hood, recessed waste slots & blue squeegee bucket!
    trashBodyTs.push({ x: ix, y: islandH + 0.36, z: 0, sx: 0.52, sy: 0.72, sz: 0.52 });
    trashHoodTs.push({ x: ix, y: islandH + 0.84, z: 0, sx: 0.58, sy: 0.22, sz: 0.58 });
    trashSlotTs.push(
      { x: ix + 0.275, y: islandH + 0.76, z: 0, sx: 0.06, sy: 0.16, sz: 0.36 },
      { x: ix - 0.275, y: islandH + 0.76, z: 0, sx: 0.06, sy: 0.16, sz: 0.36 }
    );
    squeegeeTs.push({ x: ix, y: islandH + 0.44, z: 0.38, sx: 0.26, sy: 0.38, sz: 0.2 });
    addLocalCollider(THREE, colliders, stationWorldMatrix, ix - 0.36, ix + 0.36, -0.34, 0.52, {
      stationId: profile.id,
      kind: 'trash_valet',
    });

    const pumpZs = [-islandLen * 0.41, -islandLen * 0.14, islandLen * 0.14, islandLen * 0.41];
    for (let pi = 0; pi < pumpZs.length; pi++) {
      const pzLocal = pumpZs[pi];
      const pyBase = islandH;
      const isHeroPump = pi === 1 || pi === 2;

      // Batch all static dispenser body geometry into InstancedMeshes!
      pumpBaseTs.push({ x: ix, y: pyBase + 0.48, z: pzLocal });
      pumpUpperTs.push({ x: ix, y: pyBase + 1.48, z: pzLocal });
      pumpHoodTs.push({ x: ix, y: pyBase + 2.26, z: pzLocal });
      pumpMastTs.push({ x: ix, y: pyBase + 2.58, z: pzLocal });
      holsterTs.push({ x: ix, y: pyBase + 1.38, z: pzLocal - 0.54 }, { x: ix, y: pyBase + 1.38, z: pzLocal + 0.54 });
      staticNozzleTs.push({ x: ix, y: pyBase + 1.36, z: pzLocal - 0.59, rx: -0.32 });
      staticHoseNegTs.push({ x: ix, y: pyBase, z: pzLocal });
      topperTs.push({ x: ix, y: pyBase + 2.7, z: pzLocal });

      if (isHeroPump) {
        // LIVE ANIMATED HERO DISPENSER: Independent LCD + Animated 3D Nozzle + Real-Time Stretchy Rubber Hose!
        const pumpGroup = new THREE.Group();
        pumpGroup.position.set(ix, pyBase, pzLocal);

        const dyn = createDynamicPumpTexture(THREE, profile, pumpCounter, tracker);
        const faceMat = new THREE.MeshStandardMaterial({
          map: dyn.tex,
          color: dyn.tex ? '#ffffff' : '#1e293b',
          roughness: 0.28,
          metalness: 0.08,
          emissive: new THREE.Color('#ffffff'),
          emissiveMap: dyn.tex || null,
          emissiveIntensity: dyn.tex ? 0.36 : 0,
        });
        shared.matsToDispose.push(faceMat);

        const faceR = new THREE.Mesh(shared.pumpFaceGeo, faceMat);
        faceR.position.set(0.41, 1.42, 0);
        faceR.rotation.y = Math.PI * 0.5;
        const faceL = new THREE.Mesh(shared.pumpFaceGeo, faceMat);
        faceL.position.set(-0.41, 1.42, 0);
        faceL.rotation.y = -Math.PI * 0.5;

        const activeNozzle = new THREE.Group();
        const handleMesh = new THREE.Mesh(shared.nozzleGeo, shared.blackRubberMat);
        const accentBand = new THREE.Mesh(shared.nozzleAccentGeo, nozzleMat);
        accentBand.position.set(0, 0.02, -0.01);
        const spoutMesh = new THREE.Mesh(shared.nozzleSpoutGeo, shared.stainlessMat);
        spoutMesh.rotation.x = Math.PI * 0.35;
        spoutMesh.position.set(0, 0.14, 0.08);
        activeNozzle.add(handleMesh, accentBand, spoutMesh);

        const holsterLocalPos = new THREE.Vector3(0, 1.36, 0.6);
        const hoseAnchorLocal = new THREE.Vector3(0, 2.48, 0.2);
        activeNozzle.position.copy(holsterLocalPos);
        activeNozzle.rotation.set(0.32, 0, 0);

        const dynamicHoseGeo = createDynamicHoseGeometry(THREE);
        shared.geosToDispose.push(dynamicHoseGeo);
        const dynamicHoseMesh = new THREE.Mesh(dynamicHoseGeo, shared.blackRubberMat);
        dynamicHoseMesh.frustumCulled = false;
        updateDynamicHoseGeometry(
          THREE,
          dynamicHoseGeo,
          hoseAnchorLocal,
          new THREE.Vector3(0, 1.92, 0.78),
          new THREE.Vector3(0, 0.96, 0.84),
          holsterLocalPos,
          0.024
        );

        pumpGroup.add(faceR, faceL, activeNozzle, dynamicHoseMesh);
        stationGroup.add(pumpGroup);
        pumpGroup.updateMatrixWorld(true);

        const pumpWorldPos = new THREE.Vector3(ix, pyBase, pzLocal).applyMatrix4(stationWorldMatrix);
        const pumpEntry = {
          id: `${profile.id}_pump_${pumpCounter}`,
          stationId: profile.id,
          padId: pad.id || profile.id,
          profile,
          pumpNum: pumpCounter,
          group: pumpGroup,
          worldPos: pumpWorldPos,
          sideSign,
          dynamicPump: dyn,
          faceMat,
          activeNozzle,
          dynamicHoseGeo,
          holsterLocalPos,
          hoseAnchorLocal,
          targetNozzleLocal: new THREE.Vector3(sideSign > 0 ? -1.95 : 1.95, 1.08, 0.15),
          hoseProgress: 0,
          hoseTarget: 0,
          pumping: false,
          externalDriven: false,
          done: false,
          clunkTimer: 0,
          e15FlashTimer: 0,
          gallons: 0,
          dollars: 0,
          unitPrice: profile.priceNum,
          targetGallons: profile.id === 'quartzsite' ? 32.0 : 11.0,
          appActive: false,
          lastRedrawTime: 0,
        };
        animatedPumps.push(pumpEntry);

        const wp = new THREE.Vector3(ix - sideSign * 1.15, 1.35, pzLocal).applyMatrix4(stationWorldMatrix);
        const promptText = isE15
          ? '⚠️ Inspect Pilot [E15] Pump (15% Ethanol — DO NOT USE in 2009 F-150!)'
          : isCostco
            ? `💳 Scan Gold Star Card & Pump Regular 87 · $${profile.priceStr}${profile.priceFrac}`
            : `⛽ Pump Regular 87 · $${profile.priceStr}${profile.priceFrac}${profile.netAppPrice ? ` ($${profile.netAppPrice.toFixed(3)} net!)` : ''}`;

        const pumpInt = {
          id: pumpEntry.id,
          stationId: pad.id || profile.id,
          kind: isE15 ? 'pump_e15_warning' : isCostco ? 'costco_pump' : 'fuel_pump',
          label: isE15
            ? `Pilot [E15] Pump #${pumpCounter} (SKIP!)`
            : `${profile.shortTitle} Pump #${pumpCounter} ($${profile.priceStr}${profile.priceFrac})`,
          prompt: promptText,
          x: Math.round(wp.x * 100) / 100,
          y: Math.round(wp.y * 100) / 100,
          z: Math.round(wp.z * 100) / 100,
          radius: 3.6,
          action: isE15 ? 'warn_e15' : 'refuel_pump',
          pumpNum: pumpCounter,
        };
        interactables.push(pumpInt);
        faceR.userData.interactableId = pumpInt.id;
        faceR.userData.interactable = pumpInt;
        faceL.userData.interactableId = pumpInt.id;
        faceL.userData.interactable = pumpInt;
        interactiveMeshes.push(faceR, faceL);
      } else {
        // Outer dispensers batched with zero extra draw calls or VRAM!
        outerFaceTs.push(
          { x: ix + 0.41, y: pyBase + 1.42, z: pzLocal, ry: Math.PI * 0.5 },
          { x: ix - 0.41, y: pyBase + 1.42, z: pzLocal, ry: -Math.PI * 0.5 }
        );
        staticNozzleTs.push({ x: ix, y: pyBase + 1.36, z: pzLocal + 0.59, rx: 0.32 });
        staticHosePosTs.push({ x: ix, y: pyBase, z: pzLocal });
      }

      if (profile.hasStallLights) {
        const isOpen = pumpCounter % 3 !== 0;
        const pos = { x: ix - sideSign * 1.4, y: clearY - 0.24, z: pzLocal };
        if (isOpen) stallOpenTs.push(pos);
        else stallOccTs.push(pos);
      }

      // Tight individual per-pump collider (leaves ~4.2m wide walkable gaps between pumps straight to C-store doors!)
      addLocalCollider(THREE, colliders, stationWorldMatrix, ix - 0.56, ix + 0.56, pzLocal - 0.68, pzLocal + 0.68, {
        stationId: profile.id,
        kind: 'fuel_dispenser',
      });

      pumpCounter++;
    }
  }

  // Emit ultra-clean InstancedMesh batches for the entire fuel canopy & island complex!
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.islandConcreteMat, islandTs, true, true);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.canopyColMat, colTs, true);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, stripeMat, sleeveTs);
  addInstancedBatch(THREE, stationGroup, shared.bollardGeo, bollardMat, bollardTs, true);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.darkSteelMat, trashBodyTs, true);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.stainlessMat, trashHoodTs, true);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.blackRubberMat, trashSlotTs);
  addInstancedBatch(THREE, stationGroup, shared.unitBoxGeo, shared.costcoBlueMat, squeegeeTs);
  addInstancedBatch(THREE, stationGroup, shared.pumpBaseGeo, shared.stainlessMat, pumpBaseTs, true, true);
  addInstancedBatch(THREE, stationGroup, shared.pumpUpperGeo, pumpUpperMat, pumpUpperTs, true);
  addInstancedBatch(THREE, stationGroup, shared.pumpHoodGeo, pumpHoodMat, pumpHoodTs, true);
  addInstancedBatch(THREE, stationGroup, shared.hoseMastGeo, shared.darkSteelMat, pumpMastTs);
  addInstancedBatch(THREE, stationGroup, shared.holsterGeo, shared.darkSteelMat, holsterTs);
  addInstancedBatch(THREE, stationGroup, shared.nozzleGeo, nozzleMat, staticNozzleTs);
  addInstancedBatch(THREE, stationGroup, shared.hoseGeoNeg, shared.blackRubberMat, staticHoseNegTs);
  addInstancedBatch(THREE, stationGroup, shared.hoseGeoPos, shared.blackRubberMat, staticHosePosTs);
  addInstancedBatch(THREE, stationGroup, shared.pumpFaceGeo, sharedOuterFaceMat, outerFaceTs);
  addInstancedBatch(THREE, stationGroup, shared.topperGeo, sharedTopperMat, topperTs);

  if (profile.hasStallLights) {
    const openMat = new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: new THREE.Color('#22c55e'),
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const occMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: new THREE.Color('#ef4444'),
      emissiveIntensity: 1.05,
      roughness: 0.2,
    });
    shared.matsToDispose.push(openMat, occMat);
    addInstancedBatch(THREE, stationGroup, shared.stallPodGeo, openMat, stallOpenTs);
    addInstancedBatch(THREE, stationGroup, shared.stallPodGeo, occMat, stallOccTs);
    stallLights.push({ mat: openMat, phase: 0.5, isOpen: true }, { mat: occMat, phase: 2.1, isOpen: false });
  }

  // Costco Glass-Walled Gas Attendant Booth
  if (isCostco) {
    const kx = 2.6;
    const kz = -canD * 0.34;
    const kioskBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.05, 2.8), shared.costcoBlueMat);
    kioskBase.position.set(kx, 0.525, kz);
    const kioskGlass = new THREE.Mesh(
      new THREE.BoxGeometry(2.12, 1.35, 2.72),
      new THREE.MeshStandardMaterial({ color: '#93c5fd', roughness: 0.1, metalness: 0.25, transparent: true, opacity: 0.42 })
    );
    kioskGlass.position.set(kx, 1.72, kz);
    const kioskRoof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 3.2), shared.costcoRedMat);
    kioskRoof.position.set(kx, 2.52, kz);
    shared.matsToDispose.push(kioskGlass.material);
    stationGroup.add(kioskBase, kioskGlass, kioskRoof);

    addLocalCollider(THREE, colliders, stationWorldMatrix, kx - 1.15, kx + 1.15, kz - 1.45, kz + 1.45, {
      stationId: profile.id,
      kind: 'attendant_kiosk',
    });
  }

  // Separate Commercial Truck Diesel Canopy on Love's & Pilot Travel Stops
  if (profile.hasTruckDieselBay) {
    const dieselBay = buildTruckDieselBay(THREE, profile, shared, tracker);
    dieselBay.position.set(-12.5, 0, -25.5);
    stationGroup.add(dieselBay);
  }

  // Coachella Palm Accents on Love's #207
  if (profile.hasPalms && profile.brand === 'loves') {
    addInstancedDesertPalms(
      THREE,
      stationGroup,
      [
        { x: 27.5, z: -12.0 },
        { x: 27.5, z: 14.5 },
      ],
      8.8,
      shared
    );
  }

  // --- C. TOWERING GLOWING INTERSTATE LED PRICE PYLON ---
  const pylonX = 28.2;
  const pylonZ = -23.5;
  const pylonH = profile.pylonH;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.62, pylonH, 10), shared.pylonPoleMat);
  pole.position.set(pylonX, pylonH * 0.5, pylonZ);
  pole.castShadow = true;

  const cabW = isCostco ? 5.8 : 7.0;
  const cabH = isCostco ? 8.0 : 10.0;
  const cabY = pylonH - cabH * 0.34;
  const cabBox = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, 0.86), shared.darkSteelMat);
  cabBox.position.set(pylonX, cabY, pylonZ);
  cabBox.castShadow = true;
  stationGroup.add(pole, cabBox);

  const pylonTex = createPricePylonTex(THREE, profile, tracker);
  const pylonFaceMat = new THREE.MeshStandardMaterial({
    map: pylonTex,
    color: pylonTex ? '#ffffff' : '#1e293b',
    roughness: 0.26,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: pylonTex || null,
    emissiveIntensity: 0.48,
  });
  shared.matsToDispose.push(pylonFaceMat);
  emissiveMats.push({ mat: pylonFaceMat, day: 0.38, night: 1.15 });

  addInstancedBatch(THREE, stationGroup, shared.unitPlaneGeo, pylonFaceMat, [
    { x: pylonX, y: cabY, z: pylonZ - 0.51, ry: Math.PI, sx: cabW - 0.24, sy: cabH - 0.24, sz: 1 },
    { x: pylonX, y: cabY, z: pylonZ + 0.51, ry: 0, sx: cabW - 0.24, sy: cabH - 0.24, sz: 1 },
  ]);

  addLocalCollider(THREE, colliders, stationWorldMatrix, pylonX - 0.7, pylonX + 0.7, pylonZ - 0.7, pylonZ + 0.7, {
    stationId: profile.id,
    kind: 'pylon',
  });

  // --- D. WALK-IN C-STORE OR COSTCO WAREHOUSE ---
  const anchorInfo = profile.hasWalkInCStore
    ? buildWalkInCStoreBuilding(THREE, profile, storeX, stationGroup, stationWorldMatrix, ctx)
    : buildCostcoWarehouseBuilding(THREE, profile, storeX, stationGroup, stationWorldMatrix, ctx);

  // --- E. PIT STOP ZONES & SPAWN ANCHORS ---
  const canopyWorld = new THREE.Vector3(canopyX, 0, 0).applyMatrix4(stationWorldMatrix);
  const walkWorld = anchorInfo.walkSpawnLocal.clone().applyMatrix4(stationWorldMatrix);
  const walkInsideWorld = anchorInfo.walkInsideLocal.clone().applyMatrix4(stationWorldMatrix);
  const driveWorld = new THREE.Vector3(15.2, 0, -2.0).applyMatrix4(stationWorldMatrix);

  pitStopZones.push({
    id: pad.id || profile.id,
    label: pad.label || profile.title,
    x: Math.round(canopyWorld.x * 100) / 100,
    z: Math.round(canopyWorld.z * 100) / 100,
    radius: 17.5,
    mile: Number.isFinite(pad.mile) ? pad.mile : 0,
    price: Number.isFinite(pad.price) ? pad.price : profile.priceNum,
    buy36: Number.isFinite(pad.buy36) ? pad.buy36 : 0,
    buy26: Number.isFinite(pad.buy26) ? pad.buy26 : 0,
    note: pad.note || profile.netNote,
    kind: pad.kind || (isE15 ? 'gas_e15_warning' : profile.id === 'quartzsite' ? 'gas_crown' : 'gas'),
  });

  ctx.stationAnchors.push({
    id: pad.id || profile.id,
    profileId: profile.id,
    label: pad.label || profile.title,
    hasWalkInCStore: !!profile.hasWalkInCStore,
    canopyCenter: { x: canopyWorld.x, y: py, z: canopyWorld.z },
    walkSpawn: {
      x: Math.round(walkWorld.x * 100) / 100,
      y: py,
      z: Math.round(walkWorld.z * 100) / 100,
      yaw: stationGroup.rotation.y - Math.PI * 0.5,
    },
    walkInsidePos: {
      x: Math.round(walkInsideWorld.x * 100) / 100,
      y: py,
      z: Math.round(walkInsideWorld.z * 100) / 100,
      yaw: stationGroup.rotation.y - Math.PI * 0.5,
    },
    driveSpawn: {
      x: Math.round(driveWorld.x * 100) / 100,
      y: py,
      z: Math.round(driveWorld.z * 100) / 100,
      yaw: stationGroup.rotation.y,
    },
    doorPos: anchorInfo.doorWorldPos
      ? { x: anchorInfo.doorWorldPos.x, y: py, z: anchorInfo.doorWorldPos.z }
      : { x: walkWorld.x, y: py, z: walkWorld.z },
  });

  return stationGroup;
}

// -----------------------------------------------------------------------------
// 10. SHARED GEOMETRY & MATERIAL REGISTRY
// -----------------------------------------------------------------------------
function createSharedResources(THREE) {
  const geosToDispose = [];
  const matsToDispose = [];
  const trackGeo = (g) => {
    geosToDispose.push(g);
    return g;
  };
  const trackMat = (m) => {
    matsToDispose.push(m);
    return m;
  };

  const curvePos = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 2.48, 0.2),
    new THREE.Vector3(0, 1.92, 0.72),
    new THREE.Vector3(0, 1.05, 0.78),
    new THREE.Vector3(0, 1.32, 0.58),
  ]);
  const curveNeg = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 2.48, -0.2),
    new THREE.Vector3(0, 1.92, -0.72),
    new THREE.Vector3(0, 1.05, -0.78),
    new THREE.Vector3(0, 1.32, -0.58),
  ]);

  return {
    geosToDispose,
    matsToDispose,
    unitBoxGeo: trackGeo(new THREE.BoxGeometry(1, 1, 1)),
    unitPlaneGeo: trackGeo(new THREE.PlaneGeometry(1, 1)),
    pumpBaseGeo: trackGeo(new THREE.BoxGeometry(0.76, 0.96, 1.06)),
    pumpUpperGeo: trackGeo(new THREE.BoxGeometry(0.72, 1.24, 1.02)),
    pumpHoodGeo: trackGeo(new THREE.BoxGeometry(0.86, 0.34, 1.18)),
    pumpFaceGeo: trackGeo(new THREE.PlaneGeometry(0.86, 1.34)),
    hoseMastGeo: trackGeo(new THREE.CylinderGeometry(0.035, 0.045, 0.52, 8)),
    holsterGeo: trackGeo(new THREE.BoxGeometry(0.18, 0.32, 0.1)),
    nozzleGeo: trackGeo(new THREE.BoxGeometry(0.07, 0.22, 0.14)),
    nozzleAccentGeo: trackGeo(new THREE.BoxGeometry(0.078, 0.08, 0.11)),
    nozzleSpoutGeo: trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.22, 8)),
    hoseGeoPos: trackGeo(new THREE.TubeGeometry(curvePos, 10, 0.022, 6, false)),
    hoseGeoNeg: trackGeo(new THREE.TubeGeometry(curveNeg, 10, 0.022, 6, false)),
    topperGeo: trackGeo(new THREE.BoxGeometry(0.12, 0.44, 0.92)),
    bollardGeo: trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 1.14, 8)),
    stallPodGeo: trackGeo(new THREE.BoxGeometry(0.36, 0.22, 0.36)),
    palmTrunkGeo: trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 1.0, 7)),
    palmFrondGeo: trackGeo(new THREE.BoxGeometry(2.5, 0.06, 0.54)),
    propaneCylGeo: trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.46, 8)),
    hopperCylGeo: trackGeo(new THREE.CylinderGeometry(0.13, 0.11, 0.28, 8)),
    cupCylGeo: trackGeo(new THREE.CylinderGeometry(0.06, 0.05, 0.36, 8)),
    rollerTubeGeo: trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.88, 6)),
    tableTopGeo: trackGeo(new THREE.CylinderGeometry(0.72, 0.72, 0.08, 10)),
    tablePoleGeo: trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.78, 6)),

    stainlessMat: trackMat(new THREE.MeshStandardMaterial({ color: '#c4cad2', roughness: 0.28, metalness: 0.72 })),
    darkSteelMat: trackMat(new THREE.MeshStandardMaterial({ color: '#242932', roughness: 0.48, metalness: 0.45 })),
    pylonPoleMat: trackMat(new THREE.MeshStandardMaterial({ color: '#3b414a', roughness: 0.44, metalness: 0.58 })),
    canopyColMat: trackMat(new THREE.MeshStandardMaterial({ color: '#ece9e2', roughness: 0.42, metalness: 0.18 })),
    islandConcreteMat: trackMat(new THREE.MeshStandardMaterial({ color: '#8e8a82', roughness: 0.86 })),
    sidewalkMat: trackMat(new THREE.MeshStandardMaterial({ color: '#d0cac0', roughness: 0.85 })),
    whitePaintMat: trackMat(new THREE.MeshStandardMaterial({ color: '#f4f2ec', roughness: 0.75 })),
    whitePlasticMat: trackMat(new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.4 })),
    blackRubberMat: trackMat(new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.88 })),
    yellowNozzleMat: trackMat(new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.38 })),
    e15BlueNozzleMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2563eb',
        roughness: 0.32,
        emissive: new THREE.Color('#1d4ed8'),
        emissiveIntensity: 0.4,
      })
    ),
    redBollardMat: trackMat(new THREE.MeshStandardMaterial({ color: '#d61a1f', roughness: 0.42, metalness: 0.22 })),
    yellowBollardMat: trackMat(new THREE.MeshStandardMaterial({ color: '#f2c200', roughness: 0.44, metalness: 0.18 })),
    costcoPumpMat: trackMat(new THREE.MeshStandardMaterial({ color: '#f3f5f8', roughness: 0.36, metalness: 0.14 })),
    costcoBlueMat: trackMat(new THREE.MeshStandardMaterial({ color: '#005daa', roughness: 0.35, metalness: 0.18 })),
    costcoRedMat: trackMat(new THREE.MeshStandardMaterial({ color: '#e31837', roughness: 0.36, metalness: 0.14 })),
    lovesPumpMat: trackMat(new THREE.MeshStandardMaterial({ color: '#d61a1f', roughness: 0.34, metalness: 0.18 })),
    lovesYellowMat: trackMat(new THREE.MeshStandardMaterial({ color: '#ffd100', roughness: 0.34, metalness: 0.12 })),
    pilotPumpMat: trackMat(new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.34, metalness: 0.18 })),
    pilotRedMat: trackMat(new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.34, metalness: 0.16 })),
    greenDieselMat: trackMat(new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.36, metalness: 0.16 })),
    propaneCageMat: trackMat(
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.55, transparent: true, opacity: 0.48 })
    ),
    coffeeBeanMat: trackMat(new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.72 })),
    copperRollerMat: trackMat(new THREE.MeshStandardMaterial({ color: '#c26938', roughness: 0.36, metalness: 0.55 })),
    palmTrunkMat: trackMat(new THREE.MeshStandardMaterial({ color: '#6e523c', roughness: 0.92 })),
    palmFrondMat: trackMat(new THREE.MeshStandardMaterial({ color: '#3f7344', roughness: 0.72 })),
  };
}

// -----------------------------------------------------------------------------
// 11. PUBLIC ENTRY POINT — export function createWalkableStations(THREE, stationPads)
// -----------------------------------------------------------------------------
export function createWalkableStations(THREE, stationPads = []) {
  if (!THREE) throw new Error('createWalkableStations requires THREE');

  const group = new THREE.Group();
  group.name = 'WalkableGasStationsGroup';

  const shared = createSharedResources(THREE);
  const tracker = [];
  const colliders = [];
  const pitStopZones = [];
  const interactables = [];
  const interactiveMeshes = [];
  const stationAnchors = [];
  const slidingDoors = [];
  const emissiveMats = [];
  const pointLights = [];
  const animatedPumps = [];
  const stallLights = [];
  const checkoutScreens = [];

  const ctx = {
    shared,
    tracker,
    colliders,
    pitStopZones,
    interactables,
    interactiveMeshes,
    stationAnchors,
    slidingDoors,
    emissiveMats,
    pointLights,
    animatedPumps,
    stallLights,
    checkoutScreens,
  };

  const pads = Array.isArray(stationPads) ? stationPads : [];
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (!pad || !Number.isFinite(pad.x) || !Number.isFinite(pad.z)) continue;
    const builtStation = buildCompleteStation(THREE, pad, ctx);
    group.add(builtStation);
  }

  let elapsed = 0;
  let lovesAppActivated = false;
  let activePump = null;

  const tmpVec = new THREE.Vector3();
  const tmpP1 = new THREE.Vector3();
  const tmpP2 = new THREE.Vector3();
  const tmpNozzle = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  function matchesStationId(pump, stationId) {
    if (!stationId) return false;
    const s = String(stationId).toLowerCase();
    return pump.stationId === s || pump.padId === s || pump.id === stationId || pump.id.startsWith(`${s}_`);
  }

  function findBestPumpForStation(stationId, refWorldPos) {
    const candidates = animatedPumps.filter((p) => matchesStationId(p, stationId));
    if (candidates.length === 0) return null;
    if (refWorldPos && Number.isFinite(refWorldPos.x) && Number.isFinite(refWorldPos.z)) {
      let best = candidates[0];
      let bestD = Infinity;
      for (let i = 0; i < candidates.length; i++) {
        const p = candidates[i];
        const d = Math.hypot(p.worldPos.x - refWorldPos.x, p.worldPos.z - refWorldPos.z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      return best;
    }
    return candidates[2] || candidates[0];
  }

  function startPumping(stationId, truckFuelPortWorldPos = null) {
    const pump = findBestPumpForStation(stationId, truckFuelPortWorldPos);
    if (!pump) return { ok: false, reason: 'STATION_NOT_FOUND' };

    if (pump.profile.isE15Warning) {
      const pilotPumps = animatedPumps.filter((p) => p.profile.isE15Warning);
      for (let i = 0; i < pilotPumps.length; i++) {
        pilotPumps[i].e15FlashTimer = 4.2;
        pilotPumps[i].dynamicPump.redraw({ gallons: 0, total: 0, e15Flash: true });
      }
      return {
        ok: false,
        blocked: true,
        reason: 'E15_WARNING',
        stationId: pump.padId,
        message:
          "⛔ WARNING: Pilot #328 $3.099 is Unleaded 88 [E15] (15% Ethanol) — DO NOT PUMP in 2009 F-150! Pull into Love's #286 across Exit 17 for pure Regular 87!",
      };
    }

    if (activePump && activePump !== pump) {
      activePump.pumping = false;
      activePump.hoseTarget = 0;
    }

    activePump = pump;
    pump.group.updateMatrixWorld(true);

    if (
      truckFuelPortWorldPos &&
      Number.isFinite(truckFuelPortWorldPos.x) &&
      Number.isFinite(truckFuelPortWorldPos.z)
    ) {
      tmpVec.set(
        truckFuelPortWorldPos.x,
        Number.isFinite(truckFuelPortWorldPos.y) ? truckFuelPortWorldPos.y : pump.worldPos.y + 1.08,
        truckFuelPortWorldPos.z
      );
      pump.group.worldToLocal(tmpVec);
      const dist = tmpVec.length();
      if (dist > 5.4) {
        tmpVec.multiplyScalar(2.6 / dist);
        tmpVec.y = 1.08;
      } else {
        tmpVec.y = Math.max(0.75, Math.min(1.65, tmpVec.y));
      }
      pump.targetNozzleLocal.copy(tmpVec);
    } else {
      pump.targetNozzleLocal.set(pump.sideSign > 0 ? -2.05 : 2.05, 1.08, 0.12);
    }

    pump.appActive = lovesAppActivated && pump.profile.brand === 'loves';
    pump.unitPrice = pump.appActive ? pump.profile.priceNum - 0.1 : pump.profile.priceNum;
    pump.pumping = true;
    pump.done = false;
    pump.externalDriven = false;
    pump.hoseTarget = 1;
    pump.gallons = 0.01;
    pump.dollars = pump.gallons * pump.unitPrice;
    pump.dynamicPump.redraw({
      gallons: pump.gallons,
      total: pump.dollars,
      unitPrice: pump.unitPrice,
      pumping: true,
      appActive: pump.appActive,
    });

    const nozzleWorld = pump.targetNozzleLocal.clone().applyMatrix4(pump.group.matrixWorld);
    return {
      ok: true,
      blocked: false,
      stationId: pump.padId,
      pumpId: pump.id,
      pumpNum: pump.pumpNum,
      unitPrice: pump.unitPrice,
      appActive: pump.appActive,
      nozzleWorldPos: { x: nozzleWorld.x, y: nozzleWorld.y, z: nozzleWorld.z },
    };
  }

  function stopPumping(stationId = null) {
    const target = stationId
      ? animatedPumps.find((p) => matchesStationId(p, stationId) && p.hoseTarget > 0) || activePump
      : activePump;
    if (!target) return { ok: true, stopped: false };

    target.pumping = false;
    target.done = true;
    target.clunkTimer = 0.35;
    target.hoseTarget = 0;
    target.dynamicPump.redraw({
      gallons: target.gallons,
      total: target.dollars,
      unitPrice: target.unitPrice,
      pumping: false,
      done: true,
      appActive: target.appActive,
    });
    if (activePump === target) activePump = null;
    return { ok: true, stopped: true, stationId: target.padId, gallons: target.gallons, dollars: target.dollars };
  }

  function updatePumpReadout(stationId, gallons, dollars, unitPrice) {
    const pump =
      (activePump && (!stationId || matchesStationId(activePump, stationId)) ? activePump : null) ||
      findBestPumpForStation(stationId, null);
    if (!pump) return false;

    pump.externalDriven = true;
    if (Number.isFinite(gallons)) pump.gallons = Math.max(0, gallons);
    if (Number.isFinite(unitPrice)) pump.unitPrice = unitPrice;
    if (Number.isFinite(dollars)) pump.dollars = Math.max(0, dollars);
    else pump.dollars = pump.gallons * pump.unitPrice;

    if (elapsed - pump.lastRedrawTime >= 0.055 || !pump.pumping) {
      pump.lastRedrawTime = elapsed;
      pump.dynamicPump.redraw({
        gallons: pump.gallons,
        total: pump.dollars,
        unitPrice: pump.unitPrice,
        pumping: pump.pumping,
        done: pump.done,
        appActive: pump.appActive,
      });
    }
    return true;
  }

  function activateLovesApp(stationId = 'quartzsite') {
    lovesAppActivated = true;
    for (let i = 0; i < animatedPumps.length; i++) {
      const p = animatedPumps[i];
      if (p.profile.brand === 'loves') {
        p.appActive = true;
        p.unitPrice = p.profile.priceNum - 0.1;
        p.dynamicPump.redraw({
          gallons: p.gallons,
          total: p.gallons * p.unitPrice,
          unitPrice: p.unitPrice,
          pumping: p.pumping,
          done: p.done,
          appActive: true,
        });
      }
    }
    for (let i = 0; i < checkoutScreens.length; i++) {
      if (checkoutScreens[i].profile.brand === 'loves') {
        checkoutScreens[i].redraw(true);
      }
    }
    const isCoachella = String(stationId || '').toLowerCase().includes('coachella');
    return {
      ok: true,
      discountPerGal: 0.1,
      stationId,
      netPrice: isCoachella ? 3.989 : 2.849,
      message: isCoachella
        ? "Love's App Active! -10¢/gal unlocked → $3.989 NET w/ PayPal 5% at Love's #207 Coachella!"
        : "Love's App Active! -10¢/gal unlocked → $2.849 NET w/ PayPal 5% at Love's #286 Quartzsite!",
    };
  }

  function triggerInteractable(id, state = {}) {
    const item = interactables.find((it) => it.id === id);
    if (!item) return null;

    if (item.action === 'activate_loves_app') return activateLovesApp(item.stationId);
    if (item.action === 'warn_e15') return startPumping('pilot_e15', null);
    if (item.action === 'refuel_pump') return startPumping(item.id, state?.truckFuelPortWorldPos || null);
    return { ok: true, action: item.action, stationId: item.stationId, message: item.prompt };
  }

  function update(dt, playerPos, state = {}) {
    const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    elapsed += step;

    // 1. Automatic Sliding Glass Double Doors (generous 6.2m approach sensor + vivid green LED only when open!)
    const px = playerPos && Number.isFinite(playerPos.x) ? playerPos.x : null;
    const pz = playerPos && Number.isFinite(playerPos.z) ? playerPos.z : null;

    for (let i = 0; i < slidingDoors.length; i++) {
      const d = slidingDoors[i];
      let targetOpen = 0;
      if (px !== null && pz !== null) {
        const dist = Math.hypot(px - d.worldPos.x, pz - d.worldPos.z);
        if (dist < 6.2) targetOpen = 1;
        else if (dist < 7.2 && d.openAmount > 0.35) targetOpen = 1;
      }
      const speed = targetOpen > d.openAmount ? 4.2 : 2.2;
      if (d.openAmount < targetOpen) d.openAmount = Math.min(targetOpen, d.openAmount + step * speed);
      else if (d.openAmount > targetOpen) d.openAmount = Math.max(targetOpen, d.openAmount - step * speed);

      const ease = d.openAmount * d.openAmount * (3 - 2 * d.openAmount);
      d.leftDoor.position.z = d.closedLeftZ - ease * d.slideTravel;
      d.rightDoor.position.z = d.closedRightZ + ease * d.slideTravel;
      if (targetOpen > 0.5) {
        d.sensorLedMat.color.set('#22c55e');
        d.sensorLedMat.emissive.set('#22c55e');
        d.sensorLedMat.emissiveIntensity = 2.2;
      } else {
        d.sensorLedMat.color.set('#7f1d1d');
        d.sensorLedMat.emissive.set('#991b1b');
        d.sensorLedMat.emissiveIntensity = 0.35;
      }
    }

    // 2. Live Animated 3D Nozzles, Dynamic Stretchy Rubber Hoses & Live LCDs
    for (let i = 0; i < animatedPumps.length; i++) {
      const p = animatedPumps[i];

      if (p.e15FlashTimer > 0) {
        p.e15FlashTimer = Math.max(0, p.e15FlashTimer - step);
        p.faceMat.emissiveIntensity = Math.sin(elapsed * 16) > 0 ? 1.15 : 0.35;
        if (p.e15FlashTimer === 0) {
          p.faceMat.emissiveIntensity = 0.36;
          p.dynamicPump.redraw({ gallons: 0, total: 0, e15Flash: false });
        }
      }

      if (p.pumping && !p.externalDriven) {
        p.gallons += step * 8.0;
        p.dollars = p.gallons * p.unitPrice;
        if (p.gallons >= p.targetGallons) {
          p.gallons = p.targetGallons;
          p.dollars = p.gallons * p.unitPrice;
          p.pumping = false;
          p.done = true;
          p.clunkTimer = 0.35;
          p.hoseTarget = 0;
          if (activePump === p) activePump = null;
        }
        if (elapsed - p.lastRedrawTime >= 0.06 || !p.pumping) {
          p.lastRedrawTime = elapsed;
          p.dynamicPump.redraw({
            gallons: p.gallons,
            total: p.dollars,
            unitPrice: p.unitPrice,
            pumping: p.pumping,
            done: p.done,
            appActive: p.appActive,
          });
        }
      }

      const prevProg = p.hoseProgress;
      if (p.hoseProgress < p.hoseTarget) p.hoseProgress = Math.min(p.hoseTarget, p.hoseProgress + step * 2.1);
      else if (p.hoseProgress > p.hoseTarget) p.hoseProgress = Math.max(p.hoseTarget, p.hoseProgress - step * 1.8);
      if (p.clunkTimer > 0) p.clunkTimer = Math.max(0, p.clunkTimer - step);

      if (p.hoseProgress > 0.001 || prevProg > 0.001 || p.clunkTimer > 0) {
        const u = p.hoseProgress;
        const ease = u * u * (3 - 2 * u);
        const arcY = Math.sin(ease * Math.PI) * 0.34;
        const clunkJitter = p.clunkTimer > 0 ? Math.sin(p.clunkTimer * 48) * 0.045 : 0;

        tmpNozzle.lerpVectors(p.holsterLocalPos, p.targetNozzleLocal, ease);
        tmpNozzle.y += arcY + clunkJitter;
        p.activeNozzle.position.copy(tmpNozzle);

        if (ease > 0.05) {
          tmpDir.subVectors(p.targetNozzleLocal, p.holsterLocalPos);
          const yaw = Math.atan2(tmpDir.x, tmpDir.z);
          p.activeNozzle.rotation.set(0.32 * (1 - ease) + 0.12 * ease, yaw * ease, clunkJitter * 2.2);
        } else {
          p.activeNozzle.rotation.set(0.32, 0, 0);
        }

        const sag = 0.42 + (1 - ease) * 0.38;
        tmpP1.set(
          p.hoseAnchorLocal.x + (tmpNozzle.x - p.hoseAnchorLocal.x) * 0.25,
          p.hoseAnchorLocal.y - 0.58,
          p.hoseAnchorLocal.z + (tmpNozzle.z - p.hoseAnchorLocal.z) * 0.35 + (1 - ease) * 0.42
        );
        tmpP2.set(
          p.hoseAnchorLocal.x + (tmpNozzle.x - p.hoseAnchorLocal.x) * 0.68,
          Math.max(0.32, Math.min(p.hoseAnchorLocal.y, tmpNozzle.y) - sag),
          p.hoseAnchorLocal.z + (tmpNozzle.z - p.hoseAnchorLocal.z) * 0.78 + (1 - ease) * 0.24
        );
        updateDynamicHoseGeometry(THREE, p.dynamicHoseGeo, p.hoseAnchorLocal, tmpP1, tmpP2, tmpNozzle, 0.024);
      }
    }

    // 3. Costco Overhead Stall Availability Indicator Pulse
    for (let i = 0; i < stallLights.length; i++) {
      const sl = stallLights[i];
      sl.mat.emissiveIntensity = sl.isOpen
        ? 1.12 + Math.sin(elapsed * 2.4 + sl.phase) * 0.24
        : 0.95 + Math.sin(elapsed * 1.4 + sl.phase) * 0.15;
    }

    // 4. Day / Dusk / Night Emissive & Interior PointLight Scaling
    const nightBlend = Number.isFinite(state?.nightFactor)
      ? Math.min(Math.max(state.nightFactor, 0), 1)
      : state?.isNight
        ? 1
        : 0;

    for (let i = 0; i < emissiveMats.length; i++) {
      const e = emissiveMats[i];
      e.mat.emissiveIntensity = e.day + (e.night - e.day) * nightBlend;
    }
    for (let i = 0; i < pointLights.length; i++) {
      const pl = pointLights[i];
      pl.light.intensity = pl.day + (pl.night - pl.day) * nightBlend;
    }
  }

  function getInteractiveMeshes() {
    return interactiveMeshes;
  }

  function dispose() {
    for (let i = 0; i < tracker.length; i++) tracker[i]?.dispose?.();
    for (let i = 0; i < shared.geosToDispose.length; i++) shared.geosToDispose[i]?.dispose?.();
    for (let i = 0; i < shared.matsToDispose.length; i++) shared.matsToDispose[i]?.dispose?.();
  }

  return {
    group,
    colliders,
    pitStopZones,
    interactables,
    stationAnchors,
    getInteractiveMeshes,
    startPumping,
    stopPumping,
    updatePumpReadout,
    activateLovesApp,
    triggerInteractable,
    update,
    dispose,
  };
}

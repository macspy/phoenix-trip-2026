/**
 * 2009 Ford F-150 5.4L Triton V8 3-Valve — Hyper-Realistic Animated Interactive 3D Engine Bay
 * (Three.js 0.170.0 ESM)
 *
 * Mounted directly inside `truck.group` (site/js/truck-model.js coordinate space):
 *   +Z = forward (nose/grille/radiator), -Z = rear (firewall/cowl)
 *   +X = driver side (left, LHD),        -X = passenger side (right)
 *   +Y = up (engine bay envelope: x -0.78..+0.78, y 0.56..1.28, z +1.12..+2.68)
 *
 * Authentic 12th-Gen (2009 MY) Ford F-150 5.4L 3V Triton V8 Under-Hood Architecture:
 *   - Hydroformed matte steel frame rails, stamped satin inner fender aprons (#181A1E),
 *     curved wheelhouse domes, rear firewall w/ embossed quilted aluminum heat-shield foil,
 *     finned aluminum PCM & A/C firewall lines, hood hinge brackets & twin hydraulic prop struts
 *   - Crossflow aluminum radiator + A/C condenser core w/ high-res procedural fin textures,
 *     molded black fan shroud, upper radiator core support & VECI yellow/black belt-routing decal
 *   - 90° V8 Triton 5.4L 3V block, sand-cast aluminum cylinder heads, twin ribbed 3V valve covers
 *     w/ VCT solenoids, sculpted composite upper intake plenum w/ `5.4L TRITON · 3V` Ford oval badge,
 *     8 individual 2009 brown-boot Coil-On-Plug (COP) ignition coils, twin stainless fuel rails,
 *     8 injectors, braided fuel crossover line, red/black wiring looms & heat-patina exhaust manifolds
 *   - Real-time animated front accessory drive: 11-blade mechanical cooling fan, ventilated 110A
 *     alternator (exposed copper stator windings), crank/water-pump/P-S/A-C/tensioner/idler pulleys,
 *     and UV-scrolling routed serpentine belt — RPM smoothly synced to speedMph & throttle with
 *     authentic longitudinal V8 idle lope & torque rock!
 *   - Authentic peripherals & 6 clickable interactive hotspots with hover highlights & physical animations:
 *       'triton_v8'    -> 5.4L Triton V8 3V (throttle-blip rev pulse & torque kick)
 *       'oil_dipstick' -> Oil Dipstick & 5W-20 Cap (yellow ring smoothly pulls graduated blade out/in!)
 *       'fuse_27'      -> Battery Junction Box · Fuse #27 (lid hinges open 102° revealing glowing F27!)
 *       'intake'       -> Cold Air Intake & Throttle Body (driver-side airbox, MAF, corrugated snorkel)
 *       'battery'      -> Motorcraft 12V Battery (passenger-side 650 CCA battery, red + boot & cables)
 *       'coolant'      -> Coolant Degas Tank (16 PSI translucent bottle, glowing amber coolant & hoses)
 *
 * Public contract:
 *   export function createEngineBay(THREE) -> {
 *     group,
 *     inspectCamLocal,
 *     inspectTargetLocal,
 *     getInteractiveMeshes,
 *     setHoveredPart,
 *     triggerPartInspect,
 *     update(dt, state),
 *     dispose
 *   }
 */

const ENGINE_PART_META = {
  triton_v8: {
    id: 'triton_v8',
    label: '5.4L Triton V8 3V',
    info: '310 hp · 365 lb-ft · 13–14 MPG hwy · 36-gal tank = 468–504 mi range',
    hoverColor: 0xef4444
  },
  oil_dipstick: {
    id: 'oil_dipstick',
    label: 'Oil Dipstick & 5W-20 Cap',
    info: 'Last receipt Jan 9, 2026 (11+ mo ago) — check/change oil before Studio City launch!',
    hoverColor: 0xfacc15
  },
  fuse_27: {
    id: 'fuse_27',
    label: 'Battery Junction Box · Fuse #27',
    info: 'Ford TSB 15-0137: 2009–2014 F-150 fuel pump relay fuse can melt on long desert runs — pack spare 20A fuses or relocate kit!',
    hoverColor: 0xf97316
  },
  intake: {
    id: 'intake',
    label: 'Cold Air Intake & Throttle Body',
    info: 'Pure Regular 87 Octane ONLY — skip Pilot Quartzsite [E15] pumps!',
    hoverColor: 0x38bdf8
  },
  battery: {
    id: 'battery',
    label: 'Motorcraft 12V Battery',
    info: 'Check terminals & cold-cranking health before 30°F–40°F desert nights!',
    hoverColor: 0x4ade80
  },
  coolant: {
    id: 'coolant',
    label: 'Coolant Degas Tank (16 PSI)',
    info: 'Inspect level before San Gorgonio climb & US-60 desert run!',
    hoverColor: 0xfbbf24
  }
};

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dampFactor(lambda, dt) {
  return 1 - Math.exp(-lambda * dt);
}

function makePrng(seedInit) {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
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

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawFordOval(ctx, cx, cy, rx, ry) {
  ctx.save();
  // Chrome rim
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  const rimGrad = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
  rimGrad.addColorStop(0, '#ffffff');
  rimGrad.addColorStop(0.45, '#b8c4d4');
  rimGrad.addColorStop(0.55, '#596575');
  rimGrad.addColorStop(1, '#e8eef5');
  ctx.fillStyle = rimGrad;
  ctx.fill();

  // Heritage Ford Blue field
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.90, ry * 0.84, 0, 0, Math.PI * 2);
  const blueGrad = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
  blueGrad.addColorStop(0, '#1e63b8');
  blueGrad.addColorStop(0.5, '#0b3c7d');
  blueGrad.addColorStop(1, '#06234e');
  ctx.fillStyle = blueGrad;
  ctx.fill();

  // Inner silver pinstripe
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.83, ry * 0.74, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(232, 240, 250, 0.85)';
  ctx.lineWidth = Math.max(1.5, ry * 0.06);
  ctx.stroke();

  // Stylized italic script wordmark
  ctx.fillStyle = '#f8fafc';
  ctx.font = `italic 700 ${Math.round(ry * 1.18)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Ford', cx, cy + ry * 0.04);
  ctx.restore();
}

// ============================================================================
// Procedural High-Res PBR CanvasTextures (Zero External Assets, Zero PII)
// ============================================================================

function createCastAluminumTextures(THREE) {
  const cMap = makeCanvas(256, 256);
  const cBump = makeCanvas(256, 256);
  if (!cMap || !cBump) return { map: null, bumpMap: null };

  const ctxM = cMap.getContext('2d');
  const ctxB = cBump.getContext('2d');
  const rand = makePrng(31054);

  ctxM.fillStyle = '#b4bbc2';
  ctxM.fillRect(0, 0, 256, 256);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, 256, 256);

  // Sand-cast micro-grain pores & alloy speckles
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const sz = 1 + rand() * 2.1;
    const v = Math.floor(150 + (rand() - 0.5) * 64);
    ctxM.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctxM.fillRect(x, y, sz, sz);
    const bv = Math.floor(128 + (rand() - 0.5) * 95);
    ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxB.fillRect(x, y, sz, sz);
  }

  // Subtle cast parting lines and machined streaks
  ctxM.strokeStyle = 'rgba(235, 242, 248, 0.25)';
  ctxM.lineWidth = 1.5;
  for (let y = 16; y < 256; y += 32) {
    ctxM.beginPath();
    ctxM.moveTo(0, y);
    ctxM.lineTo(256, y);
    ctxM.stroke();
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 2, repeatY: 2, srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 2, repeatY: 2, srgb: false })
  };
}

function createQuiltedFoilTextures(THREE) {
  const cMap = makeCanvas(512, 256);
  const cBump = makeCanvas(512, 256);
  if (!cMap || !cBump) return { map: null, bumpMap: null };

  const ctxM = cMap.getContext('2d');
  const ctxB = cBump.getContext('2d');
  const rand = makePrng(90954);

  const grad = ctxM.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#adb5be');
  grad.addColorStop(0.35, '#d4dce4');
  grad.addColorStop(0.65, '#9ea7b0');
  grad.addColorStop(1, '#c8d0d8');
  ctxM.fillStyle = grad;
  ctxM.fillRect(0, 0, 512, 256);

  ctxB.fillStyle = '#909090';
  ctxB.fillRect(0, 0, 512, 256);

  // Embossed diamond thermal waffle quilting
  const step = 16;
  for (let y = -step; y < 256 + step; y += step) {
    for (let x = -step; x < 512 + step; x += step) {
      const shade = 165 + Math.floor((rand() - 0.5) * 32);
      ctxM.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 8}, 0.35)`;
      ctxM.beginPath();
      ctxM.moveTo(x, y - step * 0.45);
      ctxM.lineTo(x + step * 0.45, y);
      ctxM.lineTo(x, y + step * 0.45);
      ctxM.lineTo(x - step * 0.45, y);
      ctxM.closePath();
      ctxM.fill();

      ctxB.fillStyle = '#d8d8d8';
      ctxB.beginPath();
      ctxB.moveTo(x, y - step * 0.36);
      ctxB.lineTo(x + step * 0.36, y);
      ctxB.lineTo(x, y + step * 0.36);
      ctxB.lineTo(x - step * 0.36, y);
      ctxB.closePath();
      ctxB.fill();
    }
  }

  // Diagonal crease grooves
  ctxM.strokeStyle = 'rgba(55, 62, 72, 0.38)';
  ctxM.lineWidth = 1.2;
  ctxB.strokeStyle = '#383838';
  ctxB.lineWidth = 1.6;
  for (let d = -256; d < 768; d += step) {
    ctxM.beginPath();
    ctxM.moveTo(d, 0);
    ctxM.lineTo(d + 256, 256);
    ctxM.stroke();
    ctxM.beginPath();
    ctxM.moveTo(d, 256);
    ctxM.lineTo(d + 256, 0);
    ctxM.stroke();

    ctxB.beginPath();
    ctxB.moveTo(d, 0);
    ctxB.lineTo(d + 256, 256);
    ctxB.stroke();
    ctxB.beginPath();
    ctxB.moveTo(d, 256);
    ctxB.lineTo(d + 256, 0);
    ctxB.stroke();
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 2, repeatY: 1, srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 2, repeatY: 1, srgb: false })
  };
}

function createRadiatorFinTextures(THREE) {
  const cMap = makeCanvas(512, 512);
  const cBump = makeCanvas(512, 512);
  if (!cMap || !cBump) return { map: null, bumpMap: null };

  const ctxM = cMap.getContext('2d');
  const ctxB = cBump.getContext('2d');

  ctxM.fillStyle = '#1b1f25';
  ctxM.fillRect(0, 0, 512, 512);
  ctxB.fillStyle = '#202020';
  ctxB.fillRect(0, 0, 512, 512);

  // Horizontal aluminum coolant tubes & dense vertical louvered cooling fins
  const rowH = 16;
  for (let y = 0; y < 512; y += rowH) {
    // Tube ribbon
    ctxM.fillStyle = '#9ea8b3';
    ctxM.fillRect(0, y, 512, 4);
    ctxM.fillStyle = '#d3dbe3';
    ctxM.fillRect(0, y + 1, 512, 1.5);
    ctxB.fillStyle = '#e5e5e5';
    ctxB.fillRect(0, y, 512, 4);

    // Dense accordion fin louvers between tubes
    for (let x = 0; x < 512; x += 6) {
      ctxM.fillStyle = (x % 12 === 0) ? '#6e7782' : '#4a525c';
      ctxM.fillRect(x, y + 4, 2.5, rowH - 4);
      ctxB.fillStyle = (x % 12 === 0) ? '#b5b5b5' : '#656565';
      ctxB.fillRect(x, y + 4, 2.5, rowH - 4);
    }
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 2, repeatY: 1, srgb: true }),
    bumpMap: finalizeTexture(THREE, cBump, { repeatX: 2, repeatY: 1, srgb: false })
  };
}

function createExhaustPatinaTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rand = makePrng(54321);

  ctx.fillStyle = '#47362c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4800; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 1 + rand() * 3.5;
    const pick = rand();
    if (pick < 0.42) {
      ctx.fillStyle = 'rgba(118, 68, 42, 0.34)';
    } else if (pick < 0.78) {
      ctx.fillStyle = 'rgba(54, 46, 42, 0.42)';
    } else {
      ctx.fillStyle = 'rgba(154, 98, 58, 0.25)';
    }
    ctx.fillRect(x, y, r, r);
  }
  return finalizeTexture(THREE, c, { repeatX: 2, repeatY: 2, srgb: true });
}

function createCompositeGrainTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rand = makePrng(77123);

  ctx.fillStyle = '#1f2228';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 5000; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const v = Math.floor(24 + rand() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }
  return finalizeTexture(THREE, c, { repeatX: 3, repeatY: 3, srgb: true });
}

function createTritonBadgeTexture(THREE) {
  const c = makeCanvas(512, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Brushed gunmetal aluminum dress plate
  const bg = ctx.createLinearGradient(0, 0, 512, 256);
  bg.addColorStop(0, '#2a2f38');
  bg.addColorStop(0.5, '#1b1f26');
  bg.addColorStop(1, '#262b33');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle horizontal brushed metallic streaks
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let y = 4; y < 256; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Outer silver milled border
  drawRoundedRect(ctx, 12, 12, 488, 232, 18);
  ctx.strokeStyle = '#9aa6b4';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Inner crimson performance stripe
  drawRoundedRect(ctx, 22, 22, 468, 212, 12);
  ctx.strokeStyle = 'rgba(208, 38, 34, 0.72)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Ford Blue Oval centered top
  drawFordOval(ctx, 256, 70, 68, 30);

  // Crisp 5.4L TRITON · 3V embossing
  ctx.fillStyle = '#f1f5f9';
  ctx.font = '800 50px "Space Grotesk", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('5.4L TRITON', 208, 146);

  // Red 3V badge box
  drawRoundedRect(ctx, 370, 118, 86, 54, 9);
  ctx.fillStyle = '#c4211d';
  ctx.fill();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 36px "Space Grotesk", "Inter", sans-serif';
  ctx.fillText('3V', 413, 147);

  // Bottom technical spec line
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('SOHC V8 · 3-VALVE · FFV · 310 HP', 256, 206);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createMotorcraftBatteryTexture(THREE) {
  const c = makeCanvas(512, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Black battery top casing
  ctx.fillStyle = '#181b20';
  ctx.fillRect(0, 0, 512, 256);

  // Crisp white/red Motorcraft decal sticker
  drawRoundedRect(ctx, 24, 24, 464, 208, 12);
  ctx.fillStyle = '#f5f6f8';
  ctx.fill();

  // Signature Motorcraft crimson header band
  drawRoundedRect(ctx, 24, 24, 464, 72, 12);
  ctx.fillStyle = '#c41e1e';
  ctx.fill();
  ctx.fillRect(24, 72, 464, 24);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px "Space Grotesk", "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Motorcraft', 44, 62);

  // 12V Pill badge
  drawRoundedRect(ctx, 366, 38, 104, 44, 8);
  ctx.fillStyle = '#14171c';
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.font = '800 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('12V', 418, 61);

  // Spec body
  ctx.fillStyle = '#111827';
  ctx.font = '800 26px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TESTED TOUGH MAX · GROUP 65', 44, 130);

  ctx.fillStyle = '#b91c1c';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText('650 CCA  |  810 CA  |  130 MIN RC', 44, 168);

  // Caution footer bar
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(40, 194, 432, 26);
  ctx.fillStyle = '#fde047';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('DANGER: SHIELD EYES · EXPLOSIVE GASES · SULFURIC ACID', 256, 208);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createOilCapTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1a1c20';
  ctx.fillRect(0, 0, 256, 256);

  // Outer knurled rim
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.strokeStyle = '#363b44';
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(128, 128, 100, 0, Math.PI * 2);
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Bold white SAE 5W-20 typography
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 32px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SAE', 128, 78);
  ctx.fillStyle = '#fde047';
  ctx.font = '800 48px "Space Grotesk", "Inter", sans-serif';
  ctx.fillText('5W-20', 128, 130);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 18px "Inter", sans-serif';
  ctx.fillText('ENGINE OIL', 128, 178);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createCoolantCapTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f2c212';
  ctx.fillRect(0, 0, 256, 256);

  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(128, 128, 96, 0, Math.PI * 2);
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#111113';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 44px "Space Grotesk", "Inter", sans-serif';
  ctx.fillText('16 PSI', 128, 96);

  ctx.fillStyle = '#b91c1c';
  ctx.font = '900 22px "Inter", sans-serif';
  ctx.fillText('DO NOT OPEN', 128, 146);
  ctx.fillText('HOT', 128, 174);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createCoolantGaugeTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal plastic mold seam
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 126, 256, 6);

  // MAX / MIN cold fill markings
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(42, 74);
  ctx.lineTo(132, 74);
  ctx.moveTo(42, 166);
  ctx.lineTo(132, 166);
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.font = '800 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('MAX', 144, 81);
  ctx.fillText('MIN', 144, 173);

  ctx.fillStyle = '#374151';
  ctx.font = '700 18px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('COLD FILL RANGE', 128, 114);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createWasherCapTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1976d2';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  // Windshield trapezoid icon
  ctx.beginPath();
  ctx.moveTo(64, 164);
  ctx.lineTo(84, 88);
  ctx.quadraticCurveTo(128, 72, 172, 88);
  ctx.lineTo(192, 164);
  ctx.quadraticCurveTo(128, 146, 64, 164);
  ctx.stroke();

  // Spray fountain arcs
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 160);
  ctx.lineTo(128, 110);
  ctx.moveTo(128, 110);
  ctx.quadraticCurveTo(106, 98, 96, 118);
  ctx.moveTo(128, 110);
  ctx.quadraticCurveTo(150, 98, 160, 118);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASHER FLUID', 128, 206);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createFuseBoxLidTexture(THREE) {
  const c = makeCanvas(512, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Satin matte-black molded ABS cover
  ctx.fillStyle = '#1b1e24';
  ctx.fillRect(0, 0, 512, 256);

  // Embossed outer panel frame
  drawRoundedRect(ctx, 14, 14, 484, 228, 12);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Header
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 24px "Space Grotesk", "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('BATTERY JUNCTION BOX (BJB)', 32, 48);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('POWER DISTRIBUTION · CLICK LID TO INSPECT', 32, 72);

  // Schematic relay blocks left side
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  const relays = ['R01 PCM', 'R02 STRT', 'R03 BLWR', 'R05 FUEL'];
  for (let i = 0; i < 4; i++) {
    const rx = 32 + i * 74;
    drawRoundedRect(ctx, rx, 94, 64, 52, 5);
    ctx.fillStyle = i === 3 ? 'rgba(249, 115, 22, 0.25)' : '#262b33';
    ctx.fill();
    ctx.strokeStyle = i === 3 ? '#fb923c' : '#64748b';
    ctx.stroke();
    ctx.fillStyle = i === 3 ? '#fdba74' : '#cbd5e1';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(relays[i], rx + 32, 124);
  }

  // Highlighted Fuse #27 callout box on right
  drawRoundedRect(ctx, 336, 90, 144, 134, 8);
  ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
  ctx.fill();
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#fb923c';
  ctx.font = '900 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('F27 · 20A', 408, 128);
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 15px "Inter", sans-serif';
  ctx.fillText('FUEL PUMP', 408, 156);
  ctx.fillStyle = '#fed7aa';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText('TSB 15-0137', 408, 180);
  ctx.fillText('RELOCATE -> #70', 408, 202);

  // Lower fuse grid diagram
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      const fx = 34 + col * 36;
      const fy = 162 + row * 30;
      ctx.fillStyle = (row === 0 && col === 6) ? '#f97316' : '#334155';
      ctx.fillRect(fx, fy, 28, 20);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(row === 0 && col === 6 ? '27' : `${10 + row * 12 + col}`, fx + 14, fy + 14);
    }
  }

  return finalizeTexture(THREE, c, { srgb: true });
}

function createVeciDecalTexture(THREE) {
  const c = makeCanvas(512, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Black technical sticker with bright safety-yellow caution header
  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#facc15';
  ctx.fillRect(10, 10, 492, 54);
  ctx.fillStyle = '#111113';
  ctx.font = '900 22px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CAUTION · FAN MAY START AT ANY TIME', 256, 44);

  // Left: Belt Routing Schematic
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 3;
  const pts = [
    [130, 102], [72, 138], [62, 188], [130, 212], [202, 188], [186, 138]
  ];
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.closePath();
  ctx.stroke();

  for (const [px, py, r] of [[130, 104, 14], [130, 152, 18], [130, 208, 22], [68, 184, 16], [194, 184, 16]]) {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Right: 2009 5.4L V8 Specs
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.font = '800 20px "Space Grotesk", "Inter", sans-serif';
  ctx.fillText('2009 5.4L 3V TRITON V8', 246, 108);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('OIL: 7.0 QT SAE 5W-20', 246, 142);
  ctx.fillText('FUEL: REGULAR 87 OCT', 246, 170);
  ctx.fillText('FIRING: 1-3-7-2-6-5-4-8', 246, 198);
  ctx.fillStyle = '#facc15';
  ctx.fillText('BELT: 6-RIB SERPENTINE', 246, 226);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createSerpentineBeltTexture(THREE) {
  const c = makeCanvas(128, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rand = makePrng(40499);

  ctx.fillStyle = '#181a1e';
  ctx.fillRect(0, 0, 128, 256);

  // Subtle woven EPDM rubber backing bands
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = (y % 16 === 0) ? '#23262c' : '#14161a';
    ctx.fillRect(0, y, 128, 4);
  }
  for (let i = 0; i < 600; i++) {
    const v = 20 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(rand() * 128, rand() * 256, 2, 2);
  }

  // Crisp faint white belt stamp (visibly moves as belt runs!)
  ctx.save();
  ctx.translate(64, 128);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MOTORCRAFT 6K1031', 0, 0);
  ctx.restore();

  return finalizeTexture(THREE, c, { repeatX: 1, repeatY: 6, srgb: true });
}

function createDipstickBladeTexture(THREE) {
  const c = makeCanvas(128, 512);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Brushed spring-steel shaft
  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, '#94a3b8');
  grad.addColorStop(0.5, '#e2e8f0');
  grad.addColorStop(1, '#7c8796');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 512);

  // Cross-hatched SAFE OIL ZONE near bottom tip
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  for (let y = 310; y < 445; y += 16) {
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(108, y + 14);
    ctx.moveTo(108, y);
    ctx.lineTo(20, y + 14);
    ctx.stroke();
  }

  // MAX / MIN stamped holes & text
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(64, 300, 9, 0, Math.PI * 2);
  ctx.arc(64, 456, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '800 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('MAX', 64, 276);
  ctx.fillText('MIN', 64, 488);

  // Glossy dark-amber 5W-20 oil film coating the lower reading area
  const oilGrad = ctx.createLinearGradient(0, 385, 0, 512);
  oilGrad.addColorStop(0, 'rgba(138, 72, 12, 0.0)');
  oilGrad.addColorStop(0.18, 'rgba(120, 62, 10, 0.72)');
  oilGrad.addColorStop(1, 'rgba(68, 34, 6, 0.88)');
  ctx.fillStyle = oilGrad;
  ctx.fillRect(0, 385, 128, 127);

  return finalizeTexture(THREE, c, { srgb: true });
}

// ============================================================================
// Geometry Builders (Closed Serpentine Belt Ribbon & Flexible Hoses/Cables)
// ============================================================================

function createSerpentineBeltGeometry(THREE, pts2d, zCenter, beltWidth = 0.022, beltThick = 0.0055, segments = 72) {
  const curvePts = pts2d.map(([x, y]) => new THREE.Vector3(x, y, zCenter));
  const curve = new THREE.CatmullRomCurve3(curvePts, true, 'centripetal', 0.28);
  const sampled = curve.getSpacedPoints(segments);

  // Compute centroid to ensure outward normal points away from belt interior
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < segments; i++) {
    cx += sampled[i].x;
    cy += sampled[i].y;
  }
  cx /= segments;
  cy /= segments;

  const halfW = beltWidth * 0.5;
  const positions = [];
  const uvs = [];
  const indices = [];

  // Build 4-ring rectangular belt strip (outer back face + inner ribbed face + 2 side edges)
  // Ring order per station i: 0=outer-front, 1=outer-back, 2=inner-back, 3=inner-front
  let accumLen = 0;
  const totalLen = Math.max(0.001, curve.getLength());

  for (let i = 0; i <= segments; i++) {
    const p = sampled[i % segments];
    const pPrev = sampled[(i - 1 + segments) % segments];
    const pNext = sampled[(i + 1) % segments];
    if (i > 0) {
      accumLen += p.distanceTo(pPrev);
    }

    const tx = pNext.x - pPrev.x;
    const ty = pNext.y - pPrev.y;
    const tLen = Math.hypot(tx, ty) || 1;
    // Candidate 2D normal
    let nx = -ty / tLen;
    let ny = tx / tLen;
    // Ensure consistent outward orientation (using signed cross with radial fallback)
    if (i === 0) {
      const dot = nx * (p.x - cx) + ny * (p.y - cy);
      if (dot < 0) {
        nx = -nx;
        ny = -ny;
      }
    }
    // Keep normal orientation locked to clockwise curve winding
    // For our ordered loop (Crank -> A/C -> Tensioner -> Alt -> WP -> Idler -> P/S -> Crank),
    // winding is CW in XY, so (-ty, tx) points INWARD and (ty, -tx) points OUTWARD!
    nx = ty / tLen;
    ny = -tx / tLen;

    const ox = p.x + nx * beltThick;
    const oy = p.y + ny * beltThick;
    const ix = p.x;
    const iy = p.y;
    const vCoord = accumLen / totalLen;

    // 4 vertices per cross-section
    positions.push(
      ox, oy, zCenter + halfW,
      ox, oy, zCenter - halfW,
      ix, iy, zCenter - halfW,
      ix, iy, zCenter + halfW
    );
    uvs.push(
      0, vCoord,
      1, vCoord,
      0, vCoord,
      1, vCoord
    );
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    for (let s = 0; s < 4; s++) {
      const sNext = (s + 1) % 4;
      const v0 = a + s;
      const v1 = a + sNext;
      const v2 = b + sNext;
      const v3 = b + s;
      indices.push(v0, v1, v2, v0, v2, v3);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function createTubeFromPoints(THREE, points, radius, tubularSegments, radialSegments, material) {
  const vecs = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.45);
  const geom = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, curve };
}

function createStrutBetween(THREE, pA, pB, radius, material, radialSegments = 8) {
  const vA = new THREE.Vector3(pA[0], pA[1], pA[2]);
  const vB = new THREE.Vector3(pB[0], pB[1], pB[2]);
  const dir = new THREE.Vector3().subVectors(vB, vA);
  const len = Math.max(0.002, dir.length());
  const geom = new THREE.CylinderGeometry(radius, radius, len, radialSegments);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.addVectors(vA, vB).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ============================================================================
// Main Export: createEngineBay(THREE)
// ============================================================================

export function createEngineBay(THREE) {
  const group = new THREE.Group();
  group.name = 'Ford54TritonV8EngineBay';

  // Camera anchors in truck.group local coordinates for cinematic showroom inspection
  const inspectCamLocal = new THREE.Vector3(0.0, 2.05, 3.35);
  const inspectTargetLocal = new THREE.Vector3(0.0, 0.96, 1.88);

  // ---- Interactive Part Registry (strictly isolated materials per part for clean hover glow!) ----
  const interactiveMeshes = [];
  const partMaterials = new Map();
  const hoverLevel = {};
  for (const id of Object.keys(ENGINE_PART_META)) {
    partMaterials.set(id, []);
    hoverLevel[id] = 0;
  }

  function trackPartMaterial(partId, mat) {
    const arr = partMaterials.get(partId);
    if (arr && mat && !arr.includes(mat)) {
      arr.push(mat);
    }
    return mat;
  }

  function registerInteractive(mesh, partId) {
    const meta = ENGINE_PART_META[partId];
    if (!meta || !mesh) return mesh;
    mesh.userData.enginePart = meta.id;
    mesh.userData.engineLabel = meta.label;
    mesh.userData.engineInfo = meta.info;
    interactiveMeshes.push(mesh);

    if (Array.isArray(mesh.material)) {
      for (const m of mesh.material) trackPartMaterial(partId, m);
    } else if (mesh.material) {
      trackPartMaterial(partId, mesh.material);
    }
    return mesh;
  }

  // ---- Generate Procedural Textures ----
  const castAluTex = createCastAluminumTextures(THREE);
  const quiltedFoilTex = createQuiltedFoilTextures(THREE);
  const radFinTex = createRadiatorFinTextures(THREE);
  const exhaustPatinaTex = createExhaustPatinaTexture(THREE);
  const compositeGrainTex = createCompositeGrainTexture(THREE);
  const tritonBadgeTex = createTritonBadgeTexture(THREE);
  const batteryLabelTex = createMotorcraftBatteryTexture(THREE);
  const oilCapTex = createOilCapTexture(THREE);
  const coolantCapTex = createCoolantCapTexture(THREE);
  const coolantGaugeTex = createCoolantGaugeTexture(THREE);
  const washerCapTex = createWasherCapTexture(THREE);
  const fuseBoxLidTex = createFuseBoxLidTexture(THREE);
  const veciDecalTex = createVeciDecalTexture(THREE);
  const beltTex = createSerpentineBeltTexture(THREE);
  const dipstickBladeTex = createDipstickBladeTexture(THREE);

  const allTextures = [
    castAluTex.map, castAluTex.bumpMap,
    quiltedFoilTex.map, quiltedFoilTex.bumpMap,
    radFinTex.map, radFinTex.bumpMap,
    exhaustPatinaTex, compositeGrainTex, tritonBadgeTex,
    batteryLabelTex, oilCapTex, coolantCapTex, coolantGaugeTex,
    washerCapTex, fuseBoxLidTex, veciDecalTex, beltTex, dipstickBladeTex
  ];

  // ---- Core Non-Interactive Structural Materials ----
  const bayApronMat = new THREE.MeshStandardMaterial({
    color: 0x181a1e,
    roughness: 0.72,
    metalness: 0.28
  });

  const frameSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1f2329,
    roughness: 0.64,
    metalness: 0.55
  });

  const heatFoilMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8e0,
    map: quiltedFoilTex.map,
    bumpMap: quiltedFoilTex.bumpMap,
    bumpScale: 0.008,
    roughness: 0.34,
    metalness: 0.86
  });

  const radiatorCoreMat = new THREE.MeshStandardMaterial({
    color: 0xc2ccd6,
    map: radFinTex.map,
    bumpMap: radFinTex.bumpMap,
    bumpScale: 0.012,
    roughness: 0.38,
    metalness: 0.78
  });

  const condenserCoreMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b0,
    map: radFinTex.map,
    roughness: 0.44,
    metalness: 0.74
  });

  const shroudMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c21,
    map: compositeGrainTex,
    roughness: 0.78,
    metalness: 0.08
  });

  const chromeHardwareMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ed,
    roughness: 0.22,
    metalness: 0.92
  });

  const castAluStructMat = new THREE.MeshStandardMaterial({
    color: 0xc2c9d1,
    map: castAluTex.map,
    bumpMap: castAluTex.bumpMap,
    bumpScale: 0.006,
    roughness: 0.44,
    metalness: 0.82
  });

  const blackRubberMat = new THREE.MeshStandardMaterial({
    color: 0x17191d,
    roughness: 0.88,
    metalness: 0.04
  });

  const copperLineMat = new THREE.MeshStandardMaterial({
    color: 0xb87344,
    roughness: 0.36,
    metalness: 0.86
  });

  const redWireMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.52,
    metalness: 0.08
  });

  const veciDecalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: veciDecalTex,
    roughness: 0.48,
    metalness: 0.06
  });

  const washerTankMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6eff8,
    roughness: 0.32,
    metalness: 0.02,
    transparent: true,
    opacity: 0.72,
    depthWrite: false
  });

  const washerFluidMat = new THREE.MeshStandardMaterial({
    color: 0x2299ee,
    emissive: 0x0d4f8b,
    emissiveIntensity: 0.18,
    roughness: 0.22,
    metalness: 0.05
  });

  const washerCapMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: washerCapTex,
    roughness: 0.42,
    metalness: 0.05
  });

  const brakeFluidMat = new THREE.MeshStandardMaterial({
    color: 0xded6b8,
    roughness: 0.36,
    metalness: 0.04
  });

  const hoodStrutBodyMat = new THREE.MeshStandardMaterial({
    color: 0x15171b,
    roughness: 0.42,
    metalness: 0.52
  });

  // ---- Dedicated Per-Part Materials (Zero Hover Glow Bleed Across Parts!) ----

  // 1. triton_v8 materials
  const v8BlockIronMat = new THREE.MeshStandardMaterial({
    color: 0x333840,
    roughness: 0.68,
    metalness: 0.62
  });
  const v8CastAluMat = new THREE.MeshStandardMaterial({
    color: 0xc5ccd4,
    map: castAluTex.map,
    bumpMap: castAluTex.bumpMap,
    bumpScale: 0.007,
    roughness: 0.40,
    metalness: 0.84
  });
  const v8IntakeCompositeMat = new THREE.MeshStandardMaterial({
    color: 0x23262d,
    map: compositeGrainTex,
    roughness: 0.56,
    metalness: 0.14
  });
  const v8ValveCoverMat = new THREE.MeshStandardMaterial({
    color: 0x2a2e36,
    map: compositeGrainTex,
    roughness: 0.50,
    metalness: 0.28
  });
  const v8BadgePlateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tritonBadgeTex,
    roughness: 0.30,
    metalness: 0.48
  });
  const v8CopBootMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e2e, // Iconic 2009 MY brown-boot one-piece COP ignition coil
    roughness: 0.54,
    metalness: 0.10
  });
  const v8CopHeadMat = new THREE.MeshStandardMaterial({
    color: 0x1d2026,
    roughness: 0.46,
    metalness: 0.22
  });
  const v8FuelRailMat = new THREE.MeshStandardMaterial({
    color: 0xd2dae2,
    roughness: 0.24,
    metalness: 0.90
  });
  const v8ExhaustMat = new THREE.MeshStandardMaterial({
    color: 0x856652,
    map: exhaustPatinaTex,
    roughness: 0.78,
    metalness: 0.54
  });
  const v8CopperWindingMat = new THREE.MeshStandardMaterial({
    color: 0xc76b2c,
    roughness: 0.34,
    metalness: 0.86
  });
  const v8PulleySteelMat = new THREE.MeshStandardMaterial({
    color: 0x262a31,
    roughness: 0.34,
    metalness: 0.78
  });
  const v8FanBladeMat = new THREE.MeshStandardMaterial({
    color: 0x191b20,
    roughness: 0.62,
    metalness: 0.12
  });
  const v8BeltMat = new THREE.MeshStandardMaterial({
    color: 0x24262b,
    map: beltTex,
    roughness: 0.86,
    metalness: 0.06
  });
  const v8OilFilterMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.36,
    metalness: 0.12
  });

  // 2. oil_dipstick materials
  const dipstickYellowMat = new THREE.MeshStandardMaterial({
    color: 0xf5c400,
    roughness: 0.34,
    metalness: 0.08
  });
  const dipstickTubeMat = new THREE.MeshStandardMaterial({
    color: 0x23262c,
    roughness: 0.48,
    metalness: 0.62
  });
  const dipstickBladeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: dipstickBladeTex,
    roughness: 0.26,
    metalness: 0.82
  });
  const oilCapSideMat = new THREE.MeshStandardMaterial({
    color: 0x1c1f24,
    roughness: 0.50,
    metalness: 0.12
  });
  const oilCapTopMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: oilCapTex,
    roughness: 0.42,
    metalness: 0.10
  });

  // 3. fuse_27 materials (100% isolated — zero hover glow bleed to core support or brake booster!)
  const bjbBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1c1f25,
    map: compositeGrainTex,
    roughness: 0.62,
    metalness: 0.12
  });
  const bjbDeckMat = new THREE.MeshStandardMaterial({
    color: 0x20242b,
    roughness: 0.66,
    metalness: 0.42
  });
  const bjbRelayMat = new THREE.MeshStandardMaterial({
    color: 0x17191f,
    map: compositeGrainTex,
    roughness: 0.54,
    metalness: 0.16
  });
  const bjbLidTopMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: fuseBoxLidTex,
    roughness: 0.46,
    metalness: 0.12
  });
  const fuse27GlowMat = new THREE.MeshStandardMaterial({
    color: 0xffb020,
    emissive: new THREE.Color(0xff6b00),
    emissiveIntensity: 1.35,
    roughness: 0.24,
    metalness: 0.18
  });
  const fuse27HaloMat = new THREE.MeshBasicMaterial({
    color: 0xff8c1a,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // 4. intake materials
  const airboxMat = new THREE.MeshStandardMaterial({
    color: 0x1e2127,
    map: compositeGrainTex,
    roughness: 0.64,
    metalness: 0.10
  });
  const snorkelRubberMat = new THREE.MeshStandardMaterial({
    color: 0x191b20,
    roughness: 0.80,
    metalness: 0.06
  });
  const throttleBodyAluMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7df,
    map: castAluTex.map,
    roughness: 0.30,
    metalness: 0.88
  });
  const clampSteelMat = new THREE.MeshStandardMaterial({
    color: 0xd8e0e8,
    roughness: 0.24,
    metalness: 0.92
  });

  // 5. battery materials
  const batteryCaseMat = new THREE.MeshStandardMaterial({
    color: 0x181a1f,
    roughness: 0.66,
    metalness: 0.10
  });
  const batteryLabelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: batteryLabelTex,
    roughness: 0.42,
    metalness: 0.08
  });
  const batteryRedBootMat = new THREE.MeshStandardMaterial({
    color: 0xd62420,
    roughness: 0.42,
    metalness: 0.06
  });
  const batteryClampMat = new THREE.MeshStandardMaterial({
    color: 0x9ca5b0,
    roughness: 0.34,
    metalness: 0.85
  });

  // 6. coolant materials
  const degasTankShellMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f4f0,
    map: coolantGaugeTex,
    roughness: 0.28,
    metalness: 0.02,
    transparent: true,
    opacity: 0.64,
    depthWrite: false
  });
  const coolantLiquidMat = new THREE.MeshStandardMaterial({
    color: 0xe69f17,
    emissive: new THREE.Color(0xc47306),
    emissiveIntensity: 0.42,
    roughness: 0.22,
    metalness: 0.04
  });
  const coolantCapSideMat = new THREE.MeshStandardMaterial({
    color: 0xf2c212,
    roughness: 0.36,
    metalness: 0.06
  });
  const coolantCapTopMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: coolantCapTex,
    roughness: 0.34,
    metalness: 0.06
  });
  const degasNeckMat = new THREE.MeshStandardMaterial({
    color: 0xe2dcc6,
    roughness: 0.38,
    metalness: 0.04
  });
  const radHoseMat = new THREE.MeshStandardMaterial({
    color: 0x181b20,
    roughness: 0.82,
    metalness: 0.05
  });

  // Subtle warm under-hood inspection light (no shadow map overhead, makes V8 pop day & night!)
  const bayWorkLight = new THREE.PointLight(0xfff1dc, 0.72, 2.8, 2.0);
  bayWorkLight.position.set(0.0, 1.42, 2.05);
  group.add(bayWorkLight);

  // ==========================================================================
  // 1. ENGINE BAY TUB, FRAME RAILS, INNER FENDER APRONS, FIREWALL & RADIATOR
  // ==========================================================================
  const bayStructGroup = new THREE.Group();
  bayStructGroup.name = 'EngineBayStructure';
  group.add(bayStructGroup);

  // Twin hydroformed steel frame rails (strictly inside x = ±0.45 for full steering-lock tire clearance!)
  for (const side of [1, -1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.11, 1.44), frameSteelMat);
    rail.position.set(side * 0.41, 0.615, 1.90);
    rail.receiveShadow = true;
    bayStructGroup.add(rail);

    // Engine mount perch bracket
    const mountPerch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.14), frameSteelMat);
    mountPerch.position.set(side * 0.33, 0.68, 1.92);
    mountPerch.rotation.z = side * 0.35;
    bayStructGroup.add(mountPerch);

    // Inner fender apron upper side wall (above wheel arch clearance, y = 0.94..1.18, x = ±0.745)
    const upperApron = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.24, 1.38), bayApronMat);
    upperApron.position.set(side * 0.742, 1.06, 1.92);
    upperApron.receiveShadow = true;
    bayStructGroup.add(upperApron);

    // Stamped upper horizontal apron rail ledge w/ M8 fender flange bolts
    const apronLedge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 1.36), bayApronMat);
    apronLedge.position.set(side * 0.69, 1.175, 1.92);
    apronLedge.rotation.x = 0.035;
    apronLedge.receiveShadow = true;
    bayStructGroup.add(apronLedge);

    // Curved inner wheelhouse dome shelf separating front tire arch from upper peripherals
    const wheelHouse = new THREE.Mesh(
      new THREE.CylinderGeometry(0.41, 0.41, 0.25, 10, 1, false, 0, Math.PI),
      bayApronMat
    );
    wheelHouse.rotation.z = Math.PI / 2;
    wheelHouse.position.set(side * 0.615, 0.562, 1.98);
    wheelHouse.scale.set(1.0, 1.0, 0.92);
    wheelHouse.receiveShadow = true;
    bayStructGroup.add(wheelHouse);

    // Horizontal component mounting deck atop wheelhouse
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.022, 1.24), bayApronMat);
    shelf.position.set(side * 0.60, 0.945, 1.92);
    shelf.receiveShadow = true;
    bayStructGroup.add(shelf);

    // Lower matte-black inner apron splash shield closing gap between frame rail & wheelhouse
    const splashShield = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.34, 1.32), bayApronMat);
    splashShield.position.set(side * 0.455, 0.775, 1.88);
    splashShield.receiveShadow = true;
    bayStructGroup.add(splashShield);

    // 5 Stainless fender apron bolts per side
    for (let b = 0; b < 5; b++) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6), chromeHardwareMat);
      bolt.position.set(side * 0.725, 1.192 - b * 0.008, 1.40 + b * 0.27);
      bayStructGroup.add(bolt);
    }

    // Rear cowl hood-hinge scissor linkage + lower hydraulic hood-prop strut anchor brackets
    // (meets truck-model.js telescoping hydraulic struts cleanly at (±0.76, 1.16, 1.98), stays <= 1.21m under closed hood!)
    const hingeBracket = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.068, 0.14), frameSteelMat);
    hingeBracket.position.set(side * 0.72, 1.175, 1.35);
    bayStructGroup.add(hingeBracket);

    const hingeLinkArm = createStrutBetween(
      THREE,
      [side * 0.728, 1.165, 1.38],
      [side * 0.735, 1.188, 1.66],
      0.011,
      hoodStrutBodyMat,
      8
    );
    bayStructGroup.add(hingeLinkArm);

    const strutMountPlate = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.042, 0.072), frameSteelMat);
    strutMountPlate.position.set(side * 0.742, 1.158, 1.98);
    bayStructGroup.add(strutMountPlate);

    const strutBallStud = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), chromeHardwareMat);
    strutBallStud.position.set(side * 0.762, 1.16, 1.98);
    bayStructGroup.add(strutBallStud);
  }

  // Front crossmember beneath radiator
  const frontCrossmember = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.070, 0.12), frameSteelMat);
  frontCrossmember.position.set(0, 0.60, 2.52);
  bayStructGroup.add(frontCrossmember);

  // Rear Firewall Bulkhead (`z = 1.155`) + Embossed Brushed Aluminum Heat-Shield Foil (`z = 1.175`, +0.020 spacing!)
  const firewallWall = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.66, 0.024), bayApronMat);
  firewallWall.position.set(0, 0.895, 1.152);
  firewallWall.receiveShadow = true;
  bayStructGroup.add(firewallWall);

  const heatShieldFoil = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.52, 0.012), heatFoilMat);
  heatShieldFoil.position.set(0, 0.90, 1.176); // Clear +0.012 gap in front of firewall face (1.164 -> 1.170)
  heatShieldFoil.receiveShadow = true;
  bayStructGroup.add(heatShieldFoil);

  // Stamped circular foil fastener retainers
  for (const [fx, fy] of [[-0.44, 1.08], [0.0, 1.10], [0.44, 1.08], [-0.36, 0.76], [0.36, 0.76]]) {
    const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 10), chromeHardwareMat);
    washer.rotation.x = Math.PI / 2;
    washer.position.set(fx, fy, 1.188);
    bayStructGroup.add(washer);
  }

  // Rubber cowl-to-hood weatherstrip seal along top of firewall
  const cowlSeal = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.028, 0.036), blackRubberMat);
  cowlSeal.position.set(0, 1.224, 1.225);
  bayStructGroup.add(cowlSeal);

  // Passenger-side firewall PCM (Powertrain Control Module) ECU + 3 heavy harness plugs
  const pcmHousing = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.16, 0.038), castAluStructMat);
  pcmHousing.position.set(-0.46, 1.04, 1.205);
  pcmHousing.castShadow = true;
  bayStructGroup.add(pcmHousing);

  for (let p = 0; p < 3; p++) {
    const plug = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.052, 0.034), blackRubberMat);
    plug.position.set(-0.52 + p * 0.06, 1.04, 1.238);
    bayStructGroup.add(plug);
  }

  // Passenger-side A/C evaporator & heater core firewall lines terminated cleanly into molded rubber firewall grommets!
  const acLine1 = createTubeFromPoints(
    THREE,
    [[-0.28, 1.02, 1.155], [-0.28, 1.02, 1.22], [-0.32, 1.01, 1.44], [-0.40, 0.94, 1.98], [-0.54, 0.94, 2.48]],
    0.010, 14, 6, chromeHardwareMat
  );
  bayStructGroup.add(acLine1.mesh);

  // Molded black rubber firewall bulkhead grommet + brushed aluminum A/C spring-lock collar (zero floating line tip!)
  const acFirewallGrommet = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.028, 12), blackRubberMat);
  acFirewallGrommet.rotation.x = Math.PI / 2;
  acFirewallGrommet.position.set(-0.28, 1.02, 1.186);
  bayStructGroup.add(acFirewallGrommet);

  const acSpringLockCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.024, 10), chromeHardwareMat);
  acSpringLockCollar.rotation.x = Math.PI / 2;
  acSpringLockCollar.position.set(-0.28, 1.02, 1.206);
  bayStructGroup.add(acSpringLockCollar);

  // Companion black rubber heater-core firewall hose + grommet right beside A/C evaporator line
  const heaterCoreHose = createTubeFromPoints(
    THREE,
    [[-0.215, 0.995, 1.155], [-0.215, 0.995, 1.25], [-0.23, 0.95, 1.45], [-0.18, 0.94, 1.58]],
    0.011, 10, 6, blackRubberMat
  );
  bayStructGroup.add(heaterCoreHose.mesh);

  const heaterGrommet = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.027, 0.024, 10), blackRubberMat);
  heaterGrommet.rotation.x = Math.PI / 2;
  heaterGrommet.position.set(-0.215, 0.995, 1.185);
  bayStructGroup.add(heaterGrommet);

  const acAccumulator = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.18, 10), castAluStructMat);
  acAccumulator.position.set(-0.56, 0.92, 2.49);
  bayStructGroup.add(acAccumulator);

  // ---- Front Aluminum Radiator, A/C Condenser Core, Fan Shroud & Upper Core Support ----
  const radCore = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.47, 0.044), radiatorCoreMat);
  radCore.position.set(0, 0.875, 2.548);
  radCore.receiveShadow = true;
  bayStructGroup.add(radCore);

  // Molded matte-black side end tanks on crossflow radiator
  for (const side of [1, -1]) {
    const endTank = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.49, 0.064), shroudMat);
    endTank.position.set(side * 0.546, 0.875, 2.548);
    bayStructGroup.add(endTank);
  }

  // Front A/C Condenser Core (spaced +0.042m ahead of radiator core!)
  const condenserCore = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.42, 0.024), condenserCoreMat);
  condenserCore.position.set(0, 0.865, 2.615);
  bayStructGroup.add(condenserCore);

  // Molded black radiator fan shroud funnel (`z = 2.465`)
  const shroudRing = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.036, 6, 18), shroudMat);
  shroudRing.position.set(0, 0.865, 2.455);
  bayStructGroup.add(shroudRing);

  for (const side of [1, -1]) {
    const shroudWing = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.44, 0.052), shroudMat);
    shroudWing.position.set(side * 0.375, 0.87, 2.49);
    bayStructGroup.add(shroudWing);
  }

  // Upper Radiator Core Support Tie-Bar (`y = 1.132, z = 2.555`)
  const coreSupportBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.046, 0.165), shroudMat);
  coreSupportBar.position.set(0, 1.126, 2.555);
  coreSupportBar.castShadow = true;
  coreSupportBar.receiveShadow = true;
  bayStructGroup.add(coreSupportBar);

  // Hood safety latch striker catch pocket (front center)
  const latchCatch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.042), frameSteelMat);
  latchCatch.position.set(0, 1.138, 2.642);
  bayStructGroup.add(latchCatch);

  // VECI Yellow/Black Fan Caution & Belt Routing Plate on driver-side core support (+0.013m raised!)
  const veciPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.013, 0.115),
    [shroudMat, shroudMat, veciDecalMat, shroudMat, shroudMat, shroudMat]
  );
  veciPlate.position.set(0.45, 1.156, 2.555);
  bayStructGroup.add(veciPlate);

  // ==========================================================================
  // 2. CENTERPIECE: 5.4L TRITON V8 3-VALVE ENGINE BLOCK & ACCESSORY DRIVE
  //    (Mounted in engineBlockPivot for realistic idle vibration & torque rock!)
  // ==========================================================================
  const ENGINE_PIVOT_Y = 0.72;
  const ENGINE_PIVOT_Z = 1.92;
  const engineBlockPivot = new THREE.Group();
  engineBlockPivot.name = 'Triton54V8Pivot';
  engineBlockPivot.position.set(0, ENGINE_PIVOT_Y, ENGINE_PIVOT_Z);
  group.add(engineBlockPivot);

  // Helper to place coordinates in truck.group space directly inside engineBlockPivot
  function setEnginePos(obj, x, y, z) {
    obj.position.set(x, y - ENGINE_PIVOT_Y, z - ENGINE_PIVOT_Z);
    return obj;
  }

  // Deep 90° V8 Lower Engine Block & Oil Pan Sump
  const lowerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.72), v8BlockIronMat);
  setEnginePos(lowerBlock, 0, 0.74, 1.88);
  lowerBlock.castShadow = true;
  lowerBlock.receiveShadow = true;
  engineBlockPivot.add(lowerBlock);

  const oilPan = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.095, 0.64), frameSteelMat);
  setEnginePos(oilPan, 0, 0.612, 1.88);
  engineBlockPivot.add(oilPan);

  // 6R80 Bellhousing flange tapering cleanly rearward toward firewall tunnel
  const bellhousing = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.16, 0.18, 10), v8CastAluMat);
  bellhousing.rotation.x = Math.PI / 2;
  setEnginePos(bellhousing, 0, 0.73, 1.44);
  engineBlockPivot.add(bellhousing);

  // Die-Cast Aluminum Front Timing Chain Cover (`z = 2.26`)
  const timingCover = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.068), v8CastAluMat);
  setEnginePos(timingCover, 0, 0.82, 2.26);
  timingCover.castShadow = true;
  engineBlockPivot.add(timingCover);

  // Motorcraft FL-820S White Spin-On Oil Filter tucked on driver-side front lower block
  const oilFilter = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.11, 12), v8OilFilterMat);
  oilFilter.rotation.z = 0.65;
  oilFilter.rotation.x = 0.35;
  setEnginePos(oilFilter, 0.25, 0.67, 2.22);
  engineBlockPivot.add(oilFilter);

  // Twin 90° Angled Cylinder Heads, Ribbed 3V Cam/Valve Covers, 8 COP Coils, Fuel Rails & Exhaust Manifolds!
  const copBootGeom = new THREE.CylinderGeometry(0.017, 0.014, 0.072, 8);
  const copHeadGeom = new THREE.BoxGeometry(0.042, 0.026, 0.048);
  const boltHeadGeom = new THREE.CylinderGeometry(0.007, 0.007, 0.012, 6);
  const injectorGeom = new THREE.CylinderGeometry(0.011, 0.009, 0.056, 8);

  const bankZPositions = [1.63, 1.79, 1.95, 2.11];

  for (const side of [1, -1]) {
    const bankTilt = -side * (Math.PI / 4); // Authentic 90° V-angle (±45° outward!)

    // Sand-cast aluminum 3-valve cylinder head
    const cylHead = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.13, 0.68), v8CastAluMat);
    setEnginePos(cylHead, side * 0.21, 0.85, 1.88);
    cylHead.rotation.z = bankTilt;
    cylHead.castShadow = true;
    cylHead.receiveShadow = true;
    registerInteractive(cylHead, 'triton_v8');
    engineBlockPivot.add(cylHead);

    // Sculpted dark-composite 3V Valve / Cam Cover
    const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.092, 0.66), v8ValveCoverMat);
    setEnginePos(valveCover, side * 0.275, 0.945, 1.88);
    valveCover.rotation.z = bankTilt;
    valveCover.castShadow = true;
    valveCover.receiveShadow = true;
    registerInteractive(valveCover, 'triton_v8');
    engineBlockPivot.add(valveCover);

    // Molded longitudinal stiffening ribs on valve covers
    for (const rOff of [-0.042, 0.042]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.60), v8ValveCoverMat);
      const rx = side * 0.275 + Math.cos(bankTilt) * rOff + Math.sin(-bankTilt) * 0.052;
      const ry = 0.945 + Math.sin(bankTilt) * rOff + Math.cos(-bankTilt) * 0.052;
      setEnginePos(rib, rx, ry, 1.88);
      rib.rotation.z = bankTilt;
      engineBlockPivot.add(rib);
    }

    // Front VCT (Variable Cam Timing) Solenoid Boss on front of each valve cover
    const vctSolenoid = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.052, 10), v8CastAluMat);
    setEnginePos(vctSolenoid, side * 0.26, 1.005, 2.18);
    vctSolenoid.rotation.z = bankTilt * 0.7;
    engineBlockPivot.add(vctSolenoid);

    // Brushed Stainless Fuel Rail running along inner cylinder bank (`x = ±0.165`)
    const fuelRail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 10), v8FuelRailMat);
    fuelRail.rotation.x = Math.PI / 2;
    setEnginePos(fuelRail, side * 0.162, 1.028, 1.88);
    registerInteractive(fuelRail, 'triton_v8');
    engineBlockPivot.add(fuelRail);

    // 4 Individual 2009 Brown-Boot Coil-On-Plug (COP) Ignition Packs + 4 Fuel Injectors per bank!
    for (let c = 0; c < 4; c++) {
      const cz = bankZPositions[c];

      // Brown-boot COP ignition coil seated down into cam cover
      const copGroup = new THREE.Group();
      setEnginePos(copGroup, side * 0.285, 0.995, cz);
      copGroup.rotation.z = bankTilt * 0.82;

      const boot = new THREE.Mesh(copBootGeom, v8CopBootMat);
      boot.position.y = -0.01;
      copGroup.add(boot);

      const head = new THREE.Mesh(copHeadGeom, v8CopHeadMat);
      head.position.y = 0.028;
      registerInteractive(head, 'triton_v8');
      copGroup.add(head);

      const holdBolt = new THREE.Mesh(boltHeadGeom, chromeHardwareMat);
      holdBolt.position.set(side * 0.018, 0.036, 0.016);
      copGroup.add(holdBolt);

      engineBlockPivot.add(copGroup);

      // Fuel injector seated between stainless fuel rail and intake port
      const inj = new THREE.Mesh(injectorGeom, v8CopHeadMat);
      setEnginePos(inj, side * 0.166, 0.992, cz);
      inj.rotation.z = bankTilt * 0.45;
      engineBlockPivot.add(inj);
    }

    // Corrugated Red & Black COP/Injector Wiring Loom snaking along each bank back to firewall
    const loomBlack = createTubeFromPoints(
      THREE,
      [
        [side * 0.24, 1.03 - ENGINE_PIVOT_Y, 2.15 - ENGINE_PIVOT_Z],
        [side * 0.25, 1.04 - ENGINE_PIVOT_Y, 1.86 - ENGINE_PIVOT_Z],
        [side * 0.23, 1.05 - ENGINE_PIVOT_Y, 1.56 - ENGINE_PIVOT_Z],
        [side * 0.20, 1.04 - ENGINE_PIVOT_Y, 1.32 - ENGINE_PIVOT_Z]
      ],
      0.012, 10, 5, blackRubberMat
    );
    engineBlockPivot.add(loomBlack.mesh);

    const loomRed = createTubeFromPoints(
      THREE,
      [
        [side * 0.215, 1.036 - ENGINE_PIVOT_Y, 2.12 - ENGINE_PIVOT_Z],
        [side * 0.222, 1.046 - ENGINE_PIVOT_Y, 1.84 - ENGINE_PIVOT_Z],
        [side * 0.205, 1.055 - ENGINE_PIVOT_Y, 1.54 - ENGINE_PIVOT_Z]
      ],
      0.0065, 8, 5, redWireMat
    );
    engineBlockPivot.add(loomRed.mesh);

    // Cast-Iron Exhaust Manifold (4 primary runners -> swept log collector w/ heat patina PBR!)
    const exhaustLog = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.58, 10), v8ExhaustMat);
    exhaustLog.rotation.x = Math.PI / 2;
    setEnginePos(exhaustLog, side * 0.375, 0.775, 1.84);
    exhaustLog.castShadow = true;
    engineBlockPivot.add(exhaustLog);

    for (let c = 0; c < 4; c++) {
      const primary = createStrutBetween(
        THREE,
        [side * 0.295, 0.835 - ENGINE_PIVOT_Y, bankZPositions[c] - ENGINE_PIVOT_Z],
        [side * 0.375, 0.785 - ENGINE_PIVOT_Y, bankZPositions[c] - 0.02 - ENGINE_PIVOT_Z],
        0.021,
        v8ExhaustMat,
        8
      );
      engineBlockPivot.add(primary);
    }

    // Downpipe collector sweeping rearward
    const downPipe = createStrutBetween(
      THREE,
      [side * 0.375, 0.775 - ENGINE_PIVOT_Y, 1.56 - ENGINE_PIVOT_Z],
      [side * 0.32, 0.62 - ENGINE_PIVOT_Y, 1.38 - ENGINE_PIVOT_Z],
      0.034,
      v8ExhaustMat,
      8
    );
    engineBlockPivot.add(downPipe);
  }

  // Braided Stainless Steel Fuel Crossover Line bridging both fuel rails at front & rear
  for (const cz of [2.17, 1.57]) {
    const crossLine = createTubeFromPoints(
      THREE,
      [
        [-0.162, 1.028 - ENGINE_PIVOT_Y, cz - ENGINE_PIVOT_Z],
        [-0.08, 1.062 - ENGINE_PIVOT_Y, (cz + (cz > 2 ? 0.03 : -0.02)) - ENGINE_PIVOT_Z],
        [0.08, 1.062 - ENGINE_PIVOT_Y, (cz + (cz > 2 ? 0.03 : -0.02)) - ENGINE_PIVOT_Z],
        [0.162, 1.028 - ENGINE_PIVOT_Y, cz - ENGINE_PIVOT_Z]
      ],
      0.0085, 8, 5, v8FuelRailMat
    );
    engineBlockPivot.add(crossLine.mesh);
  }

  // ---- Sculpted Black Ribbed 5.4L Triton 3V Composite Upper Intake Plenum ----
  const intakePlenum = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.115, 0.62), v8IntakeCompositeMat);
  setEnginePos(intakePlenum, 0, 1.068, 1.88);
  intakePlenum.castShadow = true;
  intakePlenum.receiveShadow = true;
  registerInteractive(intakePlenum, 'triton_v8');
  engineBlockPivot.add(intakePlenum);

  // 8 Sculpted Arched Transverse Intake Runners feeding both banks from central plenum
  for (let r = 0; r < 4; r++) {
    const rz = bankZPositions[r];
    for (const side of [1, -1]) {
      const runner = createTubeFromPoints(
        THREE,
        [
          [side * 0.05, 1.115 - ENGINE_PIVOT_Y, rz - ENGINE_PIVOT_Z],
          [side * 0.145, 1.092 - ENGINE_PIVOT_Y, rz - ENGINE_PIVOT_Z],
          [side * 0.188, 1.005 - ENGINE_PIVOT_Y, rz - ENGINE_PIVOT_Z]
        ],
        0.026, 6, 6, v8IntakeCompositeMat
      );
      registerInteractive(runner.mesh, 'triton_v8');
      engineBlockPivot.add(runner.mesh);
    }
  }

  // Crisp Raised Top Dress Plaque: `5.4L TRITON · 3V` + Ford Blue Oval (+0.016m raised above plenum -> ZERO Z-fighting!)
  const badgePlaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.255, 0.016, 0.155),
    [
      v8IntakeCompositeMat, v8IntakeCompositeMat,
      v8BadgePlateMat,
      v8IntakeCompositeMat, v8IntakeCompositeMat, v8IntakeCompositeMat
    ]
  );
  setEnginePos(badgePlaque, 0, 1.136, 1.88);
  badgePlaque.castShadow = true;
  registerInteractive(badgePlaque, 'triton_v8');
  engineBlockPivot.add(badgePlaque);

  // Rear intake plenum acoustic cover ribs
  for (let i = 0; i < 3; i++) {
    const topRib = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.014, 0.022), v8IntakeCompositeMat);
    setEnginePos(topRib, 0, 1.132, 1.64 + i * 0.052);
    engineBlockPivot.add(topRib);
  }

  // ==========================================================================
  // 3. REAL-TIME ANIMATED FRONT ACCESSORY DRIVE (FAN, 110A ALTERNATOR, PULLEYS, BELT)
  // ==========================================================================
  const PULLEY_Z = 2.332;
  const spinningPulleys = [];

  function addPulley(x, y, radius, width, ratioToCrank, zPos = PULLEY_Z, hubColorMat = chromeHardwareMat) {
    const pGroup = new THREE.Group();
    setEnginePos(pGroup, x, y, zPos);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 12), v8PulleySteelMat);
    drum.rotation.x = Math.PI / 2;
    pGroup.add(drum);

    // Front pulley flange rim
    const rimF = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.0045, 5, 12), v8PulleySteelMat);
    rimF.position.z = width * 0.48;
    pGroup.add(rimF);

    // Center bolt + visual spoke tick so spinning rotation reads unmistakably at all RPMs!
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, width + 0.014, 6), hubColorMat);
    bolt.rotation.x = Math.PI / 2;
    pGroup.add(bolt);

    const spokeMark = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.45, 0.008, 0.006), hubColorMat);
    spokeMark.position.z = width * 0.5 + 0.004;
    pGroup.add(spokeMark);

    engineBlockPivot.add(pGroup);
    spinningPulleys.push({ group: pGroup, ratio: ratioToCrank });
    return pGroup;
  }

  // 3A. Crankshaft Harmonic Balancer Pulley (`x: 0, y: 0.67`)
  addPulley(0.0, 0.67, 0.072, 0.032, 1.0);

  // 3B. Water Pump Pulley + 11-Blade Mechanical Radiator Cooling Fan (`x: 0, y: 0.855`)
  addPulley(0.0, 0.855, 0.052, 0.028, -1.35);

  const coolingFanGroup = new THREE.Group();
  setEnginePos(coolingFanGroup, 0.0, 0.855, 2.405);
  engineBlockPivot.add(coolingFanGroup);

  // Finned Cast-Aluminum Thermal Fan Clutch Hub
  const fanClutch = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.074, 0.044, 14), v8CastAluMat);
  fanClutch.rotation.x = Math.PI / 2;
  coolingFanGroup.add(fanClutch);

  const fanBladeGeom = new THREE.BoxGeometry(0.054, 0.175, 0.008);
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2;
    const bladeHolder = new THREE.Group();
    bladeHolder.rotation.z = angle;

    const blade = new THREE.Mesh(fanBladeGeom, v8FanBladeMat);
    blade.position.y = 0.145;
    blade.rotation.y = 0.46; // Authentic aerodynamic 2009 5.4L 11-blade cooling pitch!
    blade.castShadow = true;
    bladeHolder.add(blade);
    coolingFanGroup.add(bladeHolder);
  }

  // 3C. Top-Center 110A Ventilated Ribbed Aluminum Alternator (iconic 5.4L V8 front-top perch!)
  const altGroup = new THREE.Group();
  setEnginePos(altGroup, 0.0, 1.01, 2.255);
  engineBlockPivot.add(altGroup);

  const altShell = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.074, 0.112, 14), v8CastAluMat);
  altShell.rotation.x = Math.PI / 2;
  altShell.castShadow = true;
  registerInteractive(altShell, 'triton_v8');
  altGroup.add(altShell);

  // Visible exposed copper stator winding ring inside alternator ventilation slots!
  const altCopper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.032, 14), v8CopperWindingMat);
  altCopper.rotation.x = Math.PI / 2;
  altGroup.add(altCopper);

  // 6 cast-aluminum external cooling ribs bridging the copper core
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.105), v8CastAluMat);
    rib.position.set(Math.cos(a) * 0.073, Math.sin(a) * 0.073, 0);
    rib.rotation.z = a;
    altGroup.add(rib);
  }

  // Rear B+ red insulated terminal boot on alternator
  const altRedBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.028, 8), redWireMat);
  altRedBoot.position.set(-0.068, 0.042, -0.045);
  altRedBoot.rotation.z = 0.8;
  altGroup.add(altRedBoot);

  // High-speed 6-rib alternator pulley (`2.25×` crank speed!)
  addPulley(0.0, 1.01, 0.034, 0.028, 2.25);

  // 3D. Power Steering Pump & Pulley (driver lower `+X`)
  const psPumpBody = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.11, 10), v8CastAluMat);
  psPumpBody.rotation.x = Math.PI / 2;
  setEnginePos(psPumpBody, 0.23, 0.73, 2.25);
  engineBlockPivot.add(psPumpBody);
  addPulley(0.23, 0.73, 0.052, 0.026, 1.38);

  // 3E. A/C Compressor & Clutch Pulley (passenger lower `-X`)
  const acCompBody = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.15, 12), v8CastAluMat);
  acCompBody.rotation.x = Math.PI / 2;
  setEnginePos(acCompBody, -0.23, 0.72, 2.22);
  engineBlockPivot.add(acCompBody);
  addPulley(-0.23, 0.72, 0.054, 0.028, 1.33);

  // 3F. Spring-Loaded Tensioner (passenger upper-mid `-X`) & Smooth Idler (driver upper-mid `+X`)
  addPulley(-0.15, 0.90, 0.032, 0.026, 2.15);
  const tensionerArm = createStrutBetween(
    THREE,
    [-0.15, 0.90 - ENGINE_PIVOT_Y, 2.29 - ENGINE_PIVOT_Z],
    [-0.08, 0.82 - ENGINE_PIVOT_Y, 2.28 - ENGINE_PIVOT_Z],
    0.016,
    v8CastAluMat,
    6
  );
  engineBlockPivot.add(tensionerArm);

  addPulley(0.14, 0.875, 0.030, 0.026, -2.35);

  // 3G. Continuous Non-Crossing Routed Serpentine Belt (UV-scrolled in real time!)
  const beltWaypointsLocalXY = [
    [0.00, 0.596 - ENGINE_PIVOT_Y],    // Crank bottom
    [-0.23, 0.665 - ENGINE_PIVOT_Y],   // A/C bottom
    [-0.285, 0.720 - ENGINE_PIVOT_Y],  // A/C outer-left
    [-0.22, 0.775 - ENGINE_PIVOT_Y],   // A/C top
    [-0.184, 0.900 - ENGINE_PIVOT_Y],  // Tensioner outer
    [-0.150, 0.934 - ENGINE_PIVOT_Y],  // Tensioner top
    [-0.036, 1.015 - ENGINE_PIVOT_Y],  // Alternator left
    [0.00, 1.046 - ENGINE_PIVOT_Y],    // Alternator top
    [0.036, 1.015 - ENGINE_PIVOT_Y],   // Alternator right
    [0.054, 0.855 - ENGINE_PIVOT_Y],   // Water Pump right
    [0.034, 0.805 - ENGINE_PIVOT_Y],   // Water Pump lower-right kiss
    [0.118, 0.896 - ENGINE_PIVOT_Y],   // Driver Idler top-left
    [0.148, 0.906 - ENGINE_PIVOT_Y],   // Driver Idler top
    [0.172, 0.876 - ENGINE_PIVOT_Y],   // Driver Idler right
    [0.248, 0.780 - ENGINE_PIVOT_Y],   // P/S top
    [0.284, 0.730 - ENGINE_PIVOT_Y],   // P/S outer-right
    [0.228, 0.676 - ENGINE_PIVOT_Y],   // P/S bottom
    [0.062, 0.620 - ENGINE_PIVOT_Y]    // Crank lower-right
  ];
  const beltGeom = createSerpentineBeltGeometry(
    THREE,
    beltWaypointsLocalXY,
    PULLEY_Z - ENGINE_PIVOT_Z,
    0.022,
    0.0055,
    72
  );
  const serpentineBeltMesh = new THREE.Mesh(beltGeom, v8BeltMat);
  serpentineBeltMesh.castShadow = true;
  engineBlockPivot.add(serpentineBeltMesh);

  // ==========================================================================
  // 4. INTERACTIVE HOTSPOT #2: OIL FILLER NECK (`SAE 5W-20`) & PULLABLE DIPSTICK
  // ==========================================================================
  // Authentic 2009 5.4L 3V: Oil filler neck on passenger-side (`-X`) front valve cover,
  // bright yellow oil dipstick ring on driver-side (`+X`) mid-rear engine block!
  const oilFillerNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.092, 12), oilCapSideMat);
  setEnginePos(oilFillerNeck, -0.285, 1.045, 2.03);
  oilFillerNeck.rotation.z = 0.24;
  registerInteractive(oilFillerNeck, 'oil_dipstick');
  engineBlockPivot.add(oilFillerNeck);

  // Oil Cap w/ crisp `SAE 5W-20` printed top face
  const oilCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, 0.024, 16),
    [oilCapSideMat, oilCapTopMat, oilCapSideMat]
  );
  setEnginePos(oilCap, -0.296, 1.096, 2.03);
  oilCap.rotation.z = 0.24;
  oilCap.castShadow = true;
  registerInteractive(oilCap, 'oil_dipstick');
  engineBlockPivot.add(oilCap);

  // Dipstick Guide Tube & Pullable Bright-Yellow Loop + Graduated Spring-Steel Blade!
  const dipstickAnchor = new THREE.Group();
  setEnginePos(dipstickAnchor, 0.365, 1.035, 1.76);
  dipstickAnchor.rotation.z = -0.28; // Angles comfortably outward toward driver side
  dipstickAnchor.rotation.x = 0.14;  // Tilts subtly toward front camera for effortless inspection!
  engineBlockPivot.add(dipstickAnchor);

  const dipstickTube = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.011, 0.32, 8), dipstickTubeMat);
  dipstickTube.position.y = -0.15;
  registerInteractive(dipstickTube, 'oil_dipstick');
  dipstickAnchor.add(dipstickTube);

  const dipstickCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.013, 0.022, 10), dipstickTubeMat);
  dipstickCollar.position.y = 0.012;
  registerInteractive(dipstickCollar, 'oil_dipstick');
  dipstickAnchor.add(dipstickCollar);

  // Sliding Dipstick Rod + Iconic Yellow Pull Ring (slides +0.24m along local +Y when clicked!)
  const dipstickSlideGroup = new THREE.Group();
  dipstickAnchor.add(dipstickSlideGroup);

  const dipstickPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.010, 0.028, 10), dipstickYellowMat);
  dipstickPlug.position.y = 0.032;
  registerInteractive(dipstickPlug, 'oil_dipstick');
  dipstickSlideGroup.add(dipstickPlug);

  const dipstickRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0075, 8, 18), dipstickYellowMat);
  dipstickRing.position.y = 0.068;
  dipstickRing.castShadow = true;
  registerInteractive(dipstickRing, 'oil_dipstick');
  dipstickSlideGroup.add(dipstickRing);

  // Slender spring-steel graduated oil dipstick blade (starts hidden inside tube, revealed cleanly when pulled!)
  const dipstickBlade = new THREE.Mesh(new THREE.BoxGeometry(0.0085, 0.25, 0.0024), dipstickBladeMat);
  dipstickBlade.position.y = -0.105;
  dipstickBlade.visible = false; // Toggles visible as soon as pullLift > 0.008 so bottom never pokes below pan!
  registerInteractive(dipstickBlade, 'oil_dipstick');
  dipstickSlideGroup.add(dipstickBlade);

  // ==========================================================================
  // 5. INTERACTIVE HOTSPOT #3: BATTERY JUNCTION BOX (BJB) & GLOWING FUSE #27!
  //    Mounted front-center on top of Radiator Core Support (authentic 2009 F-150!)
  // ==========================================================================
  const bjbGroup = new THREE.Group();
  bjbGroup.name = 'BatteryJunctionBox';
  bjbGroup.position.set(0.0, 1.158, 2.535);
  group.add(bjbGroup);

  // Lower molded charcoal ABS fuse tray housing
  const bjbLower = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.052, 0.135), bjbBodyMat);
  bjbLower.castShadow = true;
  bjbLower.receiveShadow = true;
  registerInteractive(bjbLower, 'fuse_27');
  bjbGroup.add(bjbLower);

  // Recessed internal fuse & relay deck inside BJB (dedicated material — zero hover bleed!)
  const bjbInnerDeck = new THREE.Mesh(new THREE.BoxGeometry(0.326, 0.012, 0.114), bjbDeckMat);
  bjbInnerDeck.position.set(0, 0.022, 0);
  registerInteractive(bjbInnerDeck, 'fuse_27');
  bjbGroup.add(bjbInnerDeck);

  // 5 Black Square Micro-Relays (R01–R05) on left half of BJB (dedicated relay material!)
  const relayGeom = new THREE.BoxGeometry(0.028, 0.022, 0.028);
  for (let r = 0; r < 5; r++) {
    const relayMat = (r === 3) ? bjbBodyMat : bjbRelayMat;
    const relay = new THREE.Mesh(relayGeom, relayMat);
    relay.position.set(-0.135 + r * 0.036, 0.034, -0.022);
    registerInteractive(relay, 'fuse_27');
    bjbGroup.add(relay);
  }

  // 14 Color-Coded Miniature Blade Fuses (10A red, 15A blue, 20A yellow, 30A green)
  const fusePalette = [0xdc2626, 0x2563eb, 0xeab308, 0x16a34a, 0xdc2626, 0x2563eb, 0x16a34a];
  const fuseMats = fusePalette.map((hex) => new THREE.MeshStandardMaterial({
    color: hex,
    roughness: 0.35,
    metalness: 0.12
  }));
  const miniFuseGeom = new THREE.BoxGeometry(0.014, 0.016, 0.010);

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 7; col++) {
      // Reserve (row 0, col 5) for our hero glowing Fuse #27!
      if (row === 0 && col === 5) continue;
      const fm = fuseMats[(row * 3 + col) % fuseMats.length];
      const fMesh = new THREE.Mesh(miniFuseGeom, fm);
      fMesh.position.set(-0.125 + col * 0.034, 0.033, 0.016 + row * 0.022);
      bjbGroup.add(fMesh);
    }
  }

  // HERO HIGHLIGHT: Fuse #27 (20A Fuel Pump Relay — Ford TSB 15-0137) w/ pulsing amber glow + ring!
  const fuse27Mesh = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.024, 0.016), fuse27GlowMat);
  fuse27Mesh.position.set(0.088, 0.038, 0.016);
  registerInteractive(fuse27Mesh, 'fuse_27');
  bjbGroup.add(fuse27Mesh);

  const fuse27Halo = new THREE.Mesh(new THREE.RingGeometry(0.016, 0.026, 18), fuse27HaloMat);
  fuse27Halo.rotation.x = -Math.PI / 2;
  fuse27Halo.position.set(0.088, 0.041, 0.016); // +0.013m cleanly above deck
  bjbGroup.add(fuse27Halo);

  // Subtle amber point glow inside Fuse #27 (ramps up when BJB lid opens!)
  const fuse27Light = new THREE.PointLight(0xff7b1a, 0.0, 0.55, 2.0);
  fuse27Light.position.set(0.088, 0.095, 0.016);
  bjbGroup.add(fuse27Light);

  // Hinged BJB Lid (hinged at rear `-Z` edge `z = -0.068` so swinging `-102°` opens cleanly toward camera!)
  const fuseLidPivot = new THREE.Group();
  fuseLidPivot.position.set(0, 0.028, -0.068);
  bjbGroup.add(fuseLidPivot);

  const fuseLidMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.354, 0.018, 0.138),
    [bjbBodyMat, bjbBodyMat, bjbLidTopMat, bjbLidTopMat, bjbBodyMat, bjbBodyMat]
  );
  fuseLidMesh.position.set(0, 0.009, 0.068);
  fuseLidMesh.castShadow = true;
  registerInteractive(fuseLidMesh, 'fuse_27');
  fuseLidPivot.add(fuseLidMesh);

  // Front snap-latches on BJB lid
  for (const lx of [-0.11, 0.11]) {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.014), bjbBodyMat);
    latch.position.set(lx, -0.004, 0.141);
    registerInteractive(latch, 'fuse_27');
    fuseLidPivot.add(latch);
  }

  // ==========================================================================
  // 6. INTERACTIVE HOTSPOT #4: DRIVER-SIDE (`+X`) COLD AIR INTAKE & THROTTLE BODY
  // ==========================================================================
  const intakeGroup = new THREE.Group();
  intakeGroup.name = 'ColdAirIntakeSystem';
  group.add(intakeGroup);

  // Molded Driver-Side Cold Air Filter Box (`x = +0.58, y = 1.035, z = 2.24`)
  const airboxLower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.30), airboxMat);
  airboxLower.position.set(0.58, 1.03, 2.24);
  airboxLower.castShadow = true;
  airboxLower.receiveShadow = true;
  registerInteractive(airboxLower, 'intake');
  intakeGroup.add(airboxLower);

  // Ribbed top air filter lid w/ 2 stainless snap clips
  const airboxLid = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.034, 0.31), airboxMat);
  airboxLid.position.set(0.58, 1.125, 2.24);
  registerInteractive(airboxLid, 'intake');
  intakeGroup.add(airboxLid);

  for (let r = 0; r < 4; r++) {
    const lidRib = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.016), airboxMat);
    lidRib.position.set(0.58, 1.148, 2.13 + r * 0.072);
    intakeGroup.add(lidRib);
  }
  for (const cz of [2.16, 2.32]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.036, 0.022), clampSteelMat);
    clip.position.set(0.452, 1.11, cz);
    intakeGroup.add(clip);
  }

  // Fresh air fender intake scoop duct
  const intakeScoop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.065, 0.11), airboxMat);
  intakeScoop.position.set(0.695, 1.05, 2.38);
  intakeGroup.add(intakeScoop);

  // MAF (Mass Air Flow) Sensor housing & 6-pin electrical harness plug
  const mafHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.075, 12), airboxMat);
  mafHousing.rotation.z = Math.PI / 2;
  mafHousing.position.set(0.435, 1.095, 2.25);
  registerInteractive(mafHousing, 'intake');
  intakeGroup.add(mafHousing);

  const mafSensorTop = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, 0.046), snorkelRubberMat);
  mafSensorTop.position.set(0.435, 1.145, 2.25);
  registerInteractive(mafSensorTop, 'intake');
  intakeGroup.add(mafSensorTop);

  // Curved Corrugated Black Rubber Intake Snorkel routing from Driver Airbox -> Central Throttle Body!
  const snorkelCurvePts = [
    [0.425, 1.095, 2.25],
    [0.31, 1.118, 2.30],
    [0.16, 1.124, 2.31],
    [0.035, 1.102, 2.26],
    [0.00, 1.088, 2.21]
  ];
  const snorkelTube = createTubeFromPoints(THREE, snorkelCurvePts, 0.042, 16, 8, snorkelRubberMat);
  registerInteractive(snorkelTube.mesh, 'intake');
  intakeGroup.add(snorkelTube.mesh);

  // Molded accordion bellows rings along corrugated snorkel + 2 stainless worm-drive hose clamps!
  for (const t of [0.18, 0.28, 0.38, 0.76]) {
    const pt = snorkelTube.curve.getPoint(t);
    const tan = snorkelTube.curve.getTangent(t);
    const bellow = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0065, 5, 10), snorkelRubberMat);
    bellow.position.copy(pt);
    bellow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    intakeGroup.add(bellow);
  }
  for (const t of [0.06, 0.92]) {
    const pt = snorkelTube.curve.getPoint(t);
    const tan = snorkelTube.curve.getTangent(t);
    const clampBand = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.0055, 5, 10), clampSteelMat);
    clampBand.position.copy(pt);
    clampBand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    intakeGroup.add(clampBand);
  }

  // Helmholtz intake acoustic resonator side-chamber branching off snorkel
  const resonator = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.095), airboxMat);
  resonator.position.set(0.24, 1.085, 2.365);
  resonator.rotation.y = -0.18;
  registerInteractive(resonator, 'intake');
  intakeGroup.add(resonator);

  // Cast-Aluminum Electronic Throttle Body mounted cleanly at front of 5.4L intake plenum
  const throttleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.050, 0.088, 14), throttleBodyAluMat);
  throttleBody.rotation.x = Math.PI / 2;
  throttleBody.position.set(0.0, 1.085, 2.185);
  throttleBody.castShadow = true;
  registerInteractive(throttleBody, 'intake');
  intakeGroup.add(throttleBody);

  const tpsMotorHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.056, 10), airboxMat);
  tpsMotorHousing.rotation.z = Math.PI / 2;
  tpsMotorHousing.position.set(-0.062, 1.095, 2.185);
  registerInteractive(tpsMotorHousing, 'intake');
  intakeGroup.add(tpsMotorHousing);

  // ==========================================================================
  // 7. INTERACTIVE HOTSPOT #5: MOTORCRAFT 12V BATTERY (PASSENGER FRONT `-X`)
  // ==========================================================================
  const batteryGroup = new THREE.Group();
  batteryGroup.name = 'Motorcraft12VBattery';
  batteryGroup.position.set(-0.57, 1.04, 2.26);
  group.add(batteryGroup);

  // Molded polypropylene battery tray
  const batTray = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.026, 0.21), shroudMat);
  batTray.position.y = -0.096;
  batteryGroup.add(batTray);

  // Ribbed black Group 65 12V Battery Case
  const batBody = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.175, 0.185), batteryCaseMat);
  batBody.castShadow = true;
  batBody.receiveShadow = true;
  registerInteractive(batBody, 'battery');
  batteryGroup.add(batBody);

  // Crisp Raised Top `Motorcraft · 12V · 650 CCA` Spec Label Plate (+0.013m raised -> ZERO Z-fighting, 100% unobstructed!)
  const batLabelPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.242, 0.013, 0.122),
    [batteryCaseMat, batteryCaseMat, batteryLabelMat, batteryCaseMat, batteryCaseMat, batteryCaseMat]
  );
  batLabelPlate.position.set(0, 0.094, 0.024);
  registerInteractive(batLabelPlate, 'battery');
  batteryGroup.add(batLabelPlate);

  // Authentic Group 65 rear-lip steel hold-down wedge & bracket (cleanly behind top decal — NEVER clips "Motorcraft" text!)
  const holdStrap = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.016, 0.022), batteryClampMat);
  holdStrap.position.set(0.0, 0.096, -0.088);
  registerInteractive(holdStrap, 'battery');
  batteryGroup.add(holdStrap);

  const holdBaseWedge = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.028, 0.030), batteryClampMat);
  holdBaseWedge.position.set(0.0, -0.072, 0.098);
  registerInteractive(holdBaseWedge, 'battery');
  batteryGroup.add(holdBaseWedge);

  // Positive (`+`) Terminal Post + Bright Red Protective Boot (`+` side toward inner/front BJB!)
  const posPost = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.026, 10), batteryClampMat);
  posPost.position.set(0.092, 0.098, -0.062);
  batteryGroup.add(posPost);

  const redPosBoot = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.038, 0.044), batteryRedBootMat);
  redPosBoot.position.set(0.092, 0.108, -0.062);
  redPosBoot.castShadow = true;
  registerInteractive(redPosBoot, 'battery');
  batteryGroup.add(redPosBoot);

  // Negative (`-`) Terminal Post & Clamped Ground Lead
  const negPost = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.026, 10), batteryClampMat);
  negPost.position.set(-0.092, 0.098, -0.062);
  batteryGroup.add(negPost);

  const negClamp = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.034), batteryClampMat);
  negClamp.position.set(-0.092, 0.102, -0.062);
  registerInteractive(negClamp, 'battery');
  batteryGroup.add(negClamp);

  // Heavy 2-AWG Red Positive Cable routing from Battery `+` boot directly to Front BJB!
  const posCable = createTubeFromPoints(
    THREE,
    [
      [-0.478, 1.145, 2.20],
      [-0.36, 1.142, 2.34],
      [-0.24, 1.148, 2.48],
      [-0.175, 1.152, 2.535]
    ],
    0.010, 10, 6, batteryRedBootMat
  );
  registerInteractive(posCable.mesh, 'battery');
  group.add(posCable.mesh);

  // Heavy Black Negative Ground Cable bolted to passenger inner fender apron
  const negCable = createTubeFromPoints(
    THREE,
    [
      [-0.662, 1.142, 2.20],
      [-0.715, 1.135, 2.15],
      [-0.728, 1.158, 2.04]
    ],
    0.0095, 8, 5, blackRubberMat
  );
  group.add(negCable.mesh);

  // ==========================================================================
  // 8. INTERACTIVE HOTSPOT #6: TRANSLUCENT COOLANT DEGAS TANK (16 PSI) & HOSES
  // ==========================================================================
  // Passenger-side mid-rear (`x = -0.56, y = 1.055, z = 1.66`)
  const coolantGroup = new THREE.Group();
  coolantGroup.name = 'CoolantDegasTank';
  group.add(coolantGroup);

  // Glowing Amber/Gold Ford Coolant Fluid Core inside translucent tank (drawn before outer translucent shell!)
  const coolantFluid = new THREE.Mesh(new THREE.SphereGeometry(0.104, 12, 9), coolantLiquidMat);
  coolantFluid.scale.set(1.06, 0.68, 1.24);
  coolantFluid.position.set(-0.555, 1.028, 1.66);
  registerInteractive(coolantFluid, 'coolant');
  coolantGroup.add(coolantFluid);

  // Translucent Pressurized Molded Degas Expansion Tank Shell w/ Cold Fill Gauge markings
  const degasShell = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 10), degasTankShellMat);
  degasShell.scale.set(1.08, 0.88, 1.28);
  degasShell.rotation.y = -0.35;
  degasShell.position.set(-0.555, 1.055, 1.66);
  degasShell.renderOrder = 2;
  registerInteractive(degasShell, 'coolant');
  coolantGroup.add(degasShell);

  // Equatorial molded plastic weld flange seam around degas tank
  const degasFlange = new THREE.Mesh(new THREE.TorusGeometry(0.130, 0.008, 5, 14), brakeFluidMat);
  degasFlange.rotation.x = Math.PI / 2;
  degasFlange.scale.set(1.0, 1.18, 1.0);
  degasFlange.position.set(-0.555, 1.055, 1.66);
  coolantGroup.add(degasFlange);

  // Threaded filler neck + Bright Yellow `16 PSI · DO NOT OPEN HOT` Pressurized Cap! (dedicated material — zero hover bleed!)
  const degasNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.042, 10), degasNeckMat);
  degasNeck.position.set(-0.555, 1.158, 1.69);
  registerInteractive(degasNeck, 'coolant');
  coolantGroup.add(degasNeck);

  const coolantCapPivot = new THREE.Group();
  coolantCapPivot.position.set(-0.555, 1.186, 1.69);
  coolantGroup.add(coolantCapPivot);

  const coolantCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.040, 0.042, 0.026, 12),
    [coolantCapSideMat, coolantCapTopMat, coolantCapSideMat]
  );
  coolantCap.castShadow = true;
  registerInteractive(coolantCap, 'coolant');
  coolantCapPivot.add(coolantCap);

  // Molded Thick Black EPDM Upper Radiator Hose (thermostat housing -> passenger-side radiator upper inlet!)
  const upperRadHose = createTubeFromPoints(
    THREE,
    [
      [-0.08, 1.005, 2.22],
      [-0.24, 1.02, 2.34],
      [-0.38, 1.045, 2.44],
      [-0.51, 1.035, 2.515]
    ],
    0.024, 12, 7, radHoseMat
  );
  registerInteractive(upperRadHose.mesh, 'coolant');
  coolantGroup.add(upperRadHose.mesh);

  // Stainless worm-drive clamps on upper radiator hose
  for (const t of [0.08, 0.92]) {
    const pt = upperRadHose.curve.getPoint(t);
    const tan = upperRadHose.curve.getTangent(t);
    const hoseClamp = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 5, 10), clampSteelMat);
    hoseClamp.position.copy(pt);
    hoseClamp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    coolantGroup.add(hoseClamp);
  }

  // Thick Lower Radiator Return Hose (radiator lower outlet -> water pump housing)
  const lowerRadHose = createTubeFromPoints(
    THREE,
    [
      [0.48, 0.72, 2.51],
      [0.34, 0.70, 2.42],
      [0.14, 0.76, 2.34],
      [0.04, 0.82, 2.26]
    ],
    0.024, 12, 7, radHoseMat
  );
  registerInteractive(lowerRadHose.mesh, 'coolant');
  coolantGroup.add(lowerRadHose.mesh);

  // Degas expansion bleed & overflow hoses connecting tank -> upper radiator & water pump
  const degasBleedHose = createTubeFromPoints(
    THREE,
    [
      [-0.50, 1.11, 1.79],
      [-0.44, 1.08, 2.08],
      [-0.45, 1.05, 2.46]
    ],
    0.009, 10, 5, radHoseMat
  );
  coolantGroup.add(degasBleedHose.mesh);

  const degasSupplyHose = createTubeFromPoints(
    THREE,
    [
      [-0.54, 0.96, 1.72],
      [-0.44, 0.86, 1.96],
      [-0.24, 0.82, 2.24]
    ],
    0.015, 10, 5, radHoseMat
  );
  coolantGroup.add(degasSupplyHose.mesh);

  // ==========================================================================
  // 9. AUTHENTIC DRIVER-SIDE FIREWALL BRAKE BOOSTER, MASTER CYLINDER, ABS & WASHER TANK
  // ==========================================================================
  const driverPeriphGroup = new THREE.Group();
  driverPeriphGroup.name = 'DriverSidePeripherals';
  group.add(driverPeriphGroup);

  // Stamped Black Vacuum Brake Booster Drum bolted to driver-side (`+X`) firewall
  const brakeBooster = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.122, 0.082, 14), shroudMat);
  brakeBooster.rotation.x = Math.PI / 2;
  brakeBooster.position.set(0.50, 1.05, 1.225);
  brakeBooster.castShadow = true;
  driverPeriphGroup.add(brakeBooster);

  // Cast-Aluminum Tandem Brake Master Cylinder projecting forward from booster
  const masterCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.034, 0.145, 10), castAluStructMat);
  masterCyl.rotation.x = Math.PI / 2;
  masterCyl.position.set(0.50, 1.055, 1.335);
  driverPeriphGroup.add(masterCyl);

  // Translucent White DOT-3 Brake Fluid Reservoir & Black Cap
  const brakeRes = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.068, 0.115), brakeFluidMat);
  brakeRes.position.set(0.50, 1.115, 1.335);
  driverPeriphGroup.add(brakeRes);

  const brakeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.020, 10), blackRubberMat);
  brakeCap.position.set(0.50, 1.158, 1.335);
  driverPeriphGroup.add(brakeCap);

  // Twin Coiled Copper-Nickel Brake Lines descending cleanly into ABS Hydraulic Control Unit
  for (const offset of [-0.018, 0.018]) {
    const bLine = createTubeFromPoints(
      THREE,
      [
        [0.465, 1.05 + offset, 1.34 + offset],
        [0.44, 0.99, 1.44 + offset],
        [0.48, 0.94, 1.56 + offset]
      ],
      0.0045, 8, 5, copperLineMat
    );
    driverPeriphGroup.add(bLine.mesh);
  }

  // ABS Hydraulic Control Module (aluminum valve block + black motor)
  const absBlock = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.078, 0.095), castAluStructMat);
  absBlock.position.set(0.51, 0.94, 1.56);
  driverPeriphGroup.add(absBlock);

  // Windshield Washer Fluid Reservoir (driver side mid-rear, translucent tank + sky-blue fluid + BLUE cap!)
  const washerFluidInner = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.11, 0.18), washerFluidMat);
  washerFluidInner.position.set(0.625, 1.005, 1.76);
  driverPeriphGroup.add(washerFluidInner);

  const washerShell = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.155, 0.21), washerTankMat);
  washerShell.position.set(0.625, 1.028, 1.76);
  washerShell.renderOrder = 2;
  driverPeriphGroup.add(washerShell);

  const washerNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.056, 10), brakeFluidMat);
  washerNeck.position.set(0.62, 1.125, 1.81);
  driverPeriphGroup.add(washerNeck);

  const washerCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.018, 14),
    [washerFluidMat, washerCapMat, washerFluidMat]
  );
  washerCap.position.set(0.62, 1.158, 1.81);
  driverPeriphGroup.add(washerCap);

  // Power Steering Fluid Reservoir (driver inner fender behind airbox)
  const psRes = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.042, 0.115, 12), shroudMat);
  psRes.position.set(0.41, 0.985, 2.02);
  driverPeriphGroup.add(psRes);

  const psResCap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.022, 12), blackRubberMat);
  psResCap.position.set(0.41, 1.052, 2.02);
  driverPeriphGroup.add(psResCap);

  // ==========================================================================
  // 10. REAL-TIME ANIMATION & INTERACTION STATE MACHINE
  // ==========================================================================
  let hoveredPartId = null;
  let dipstickPulled = false;
  let dipstickLift = 0; // 0..1
  let fuseLidOpen = false;
  let fuseLidAngle = 0; // 0..1 (maps to 0..-102 deg)

  let revPulse = 0;
  let intakePulse = 0;
  let batteryPulse = 0;
  let coolantPulse = 0;

  let smoothRpm = 650;
  let crankAngle = 0;
  let beltScrollV = 0;
  let simTime = 0;

  // Torque-rock spring damper around longitudinal +Z crank axis
  let torqueRoll = 0;
  let torqueRollVel = 0;
  let prevRpm = 650;

  function getInteractiveMeshes() {
    return interactiveMeshes;
  }

  function setHoveredPart(partId) {
    hoveredPartId = (partId && ENGINE_PART_META[partId]) ? partId : null;
  }

  function triggerPartInspect(partId) {
    const meta = ENGINE_PART_META[partId];
    if (!meta) return null;

    if (partId === 'oil_dipstick') {
      dipstickPulled = !dipstickPulled;
    } else if (partId === 'fuse_27') {
      fuseLidOpen = !fuseLidOpen;
    } else if (partId === 'triton_v8') {
      revPulse = 1.0;
    } else if (partId === 'intake') {
      intakePulse = 1.0;
      revPulse = Math.max(revPulse, 0.55);
    } else if (partId === 'battery') {
      batteryPulse = 1.0;
    } else if (partId === 'coolant') {
      coolantPulse = 1.0;
    }

    return {
      id: meta.id,
      label: meta.label,
      info: meta.info,
      dipstickPulled,
      fuseLidOpen
    };
  }

  function update(dt, state = {}) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.08);
    simTime += safeDt;

    const rawSpeed = Number.isFinite(state.speedMph) ? Math.abs(state.speedMph) : 0;
    const throttle = clamp(Number.isFinite(state.throttle) ? state.throttle : 0, 0, 1);
    const isNight = Boolean(state.isNight);

    // Decay interactive inspect pulses
    revPulse = Math.max(0, revPulse - safeDt * 0.75);
    intakePulse = Math.max(0, intakePulse - safeDt * 1.4);
    batteryPulse = Math.max(0, batteryPulse - safeDt * 1.5);
    coolantPulse = Math.max(0, coolantPulse - safeDt * 1.2);

    // 1. Authentic 5.4L Triton V8 RPM computation (~650 RPM warm idle, revs cleanly on throttle/speed/click!)
    const revBlipRpm = Math.sin(revPulse * Math.PI) * 2900;
    const roadRpm = rawSpeed > 1 ? Math.min(2800, 720 + rawSpeed * 30) : 0;
    const targetRpm = clamp(650 + throttle * 2650 + roadRpm * 0.65 + revBlipRpm, 620, 5200);
    smoothRpm = lerp(smoothRpm, targetRpm, dampFactor(6.5, safeDt));

    const rpmRate = safeDt > 0.0005 ? clamp((smoothRpm - prevRpm) / safeDt, -5000, 5000) : 0;
    prevRpm = smoothRpm;

    // 2. Real-time Pulley, Cooling Fan & UV-Scrolling Serpentine Belt Rotation
    // Visual angular rate scaled cleanly so spinning spokes & 7 fan blades stay readable without aliasing
    const visualCrankRadPerSec = (smoothRpm / 650) * 8.4;
    crankAngle = (crankAngle + visualCrankRadPerSec * safeDt) % (Math.PI * 200);

    for (let i = 0; i < spinningPulleys.length; i++) {
      const p = spinningPulleys[i];
      p.group.rotation.z = crankAngle * p.ratio;
    }
    coolingFanGroup.rotation.z = -crankAngle * 1.35;

    // Scroll serpentine belt texture in sync with linear rim velocity
    beltScrollV = (beltScrollV + visualCrankRadPerSec * 0.072 * safeDt * 1.35) % 1;
    if (beltTex) {
      beltTex.offset.y = beltScrollV;
    }

    // 3. Subtle Realistic 5.4L V8 Idle Vibration & Longitudinal Throttle Torque Rock!
    const idleFreq = 18.0 + (smoothRpm / 650) * 9.5;
    const idleVibration = Math.sin(simTime * idleFreq) * 0.0019 + Math.sin(simTime * idleFreq * 1.73) * 0.0009;
    const torqueImpulse = clamp(rpmRate * 0.000014 + throttle * 0.015, -0.024, 0.036);
    const targetRoll = torqueImpulse + idleVibration;

    torqueRollVel += ((targetRoll - torqueRoll) * 120 - torqueRollVel * 11.5) * safeDt;
    torqueRoll = clamp(torqueRoll + torqueRollVel * safeDt, -0.042, 0.048);

    engineBlockPivot.rotation.z = torqueRoll;
    engineBlockPivot.position.y = ENGINE_PIVOT_Y + Math.sin(simTime * idleFreq * 1.5) * 0.0009;

    // 4. Physical Oil Dipstick Pull-Out / Push-In Spring Animation!
    const targetLift = dipstickPulled ? 1.0 : (hoveredPartId === 'oil_dipstick' ? 0.07 : 0.0);
    dipstickLift = lerp(dipstickLift, targetLift, dampFactor(9.5, safeDt));
    dipstickSlideGroup.position.y = dipstickLift * 0.24;
    dipstickBlade.visible = dipstickLift > 0.025;

    // 5. Physical Battery Junction Box Lid Flip Animation & Pulsing Fuse #27 Warning Glow!
    const targetLid = fuseLidOpen ? 1.0 : (hoveredPartId === 'fuse_27' ? 0.08 : 0.0);
    fuseLidAngle = lerp(fuseLidAngle, targetLid, dampFactor(8.5, safeDt));
    fuseLidPivot.rotation.x = -fuseLidAngle * (108 * Math.PI / 180);

    const fusePulseWave = 0.55 + 0.45 * Math.sin(simTime * 5.2);
    fuse27GlowMat.emissiveIntensity = (fuseLidOpen ? 1.65 : 0.75) + fusePulseWave * 0.95;
    fuse27HaloMat.opacity = (fuseLidOpen ? 0.78 : 0.22) * (0.65 + 0.35 * fusePulseWave);
    fuse27Halo.scale.setScalar(0.94 + fusePulseWave * 0.16);
    fuse27Light.intensity = fuseLidAngle * (0.85 + fusePulseWave * 0.45);

    // 6. Subtle Coolant Cap Twist & Fluid Shimmer + Under-Hood Work-Light Adaptation
    coolantCapPivot.rotation.y = Math.sin(coolantPulse * Math.PI * 2) * 0.32;
    coolantLiquidMat.emissiveIntensity = 0.38 + Math.sin(simTime * 2.4) * 0.06 + coolantPulse * 0.42 + hoverLevel.coolant * 0.28;
    bayWorkLight.intensity = isNight ? 1.25 : 0.62;

    // 7. Smooth Per-Part Hover Emissive Highlighting (strictly isolated per part!)
    for (const partId of Object.keys(ENGINE_PART_META)) {
      const targetH = hoveredPartId === partId ? 1.0 : 0.0;
      hoverLevel[partId] = lerp(hoverLevel[partId], targetH, dampFactor(14, safeDt));
      const h = hoverLevel[partId];
      const mats = partMaterials.get(partId);
      const col = ENGINE_PART_META[partId].hoverColor;

      let extraPulse = 0;
      if (partId === 'intake') extraPulse = intakePulse * 0.26;
      else if (partId === 'battery') extraPulse = batteryPulse * 0.30;
      else if (partId === 'triton_v8') extraPulse = revPulse * 0.18;

      if (mats) {
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!m || !m.emissive) continue;
          if (m === fuse27GlowMat || m === coolantLiquidMat) continue;
          m.emissive.setHex(col);
          m.emissiveIntensity = h * 0.30 + extraPulse;
        }
      }
    }
  }

  function dispose() {
    for (const t of allTextures) {
      if (t && typeof t.dispose === 'function') t.dispose();
    }
    const seenGeom = new Set();
    const seenMat = new Set();
    group.traverse((obj) => {
      if (obj.geometry && !seenGeom.has(obj.geometry)) {
        seenGeom.add(obj.geometry);
        if (typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
      }
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of list) {
          if (m && !seenMat.has(m)) {
            seenMat.add(m);
            if (typeof m.dispose === 'function') m.dispose();
          }
        }
      }
    });
  }

  return {
    group,
    inspectCamLocal,
    inspectTargetLocal,
    getInteractiveMeshes,
    setHoveredPart,
    triggerPartInspect,
    update,
    dispose
  };
}

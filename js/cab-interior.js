/**
 * 2009 Ford F-150 XL SuperCab — First-Person 3D Interior Cockpit & Multi-Station WebAudio Radio
 *
 * Authentic 12th-Gen (2009 MY) Ford F-150 XL SuperCab Interior:
 *   - Sculpted dark-charcoal dash pad, twin-arch instrument cluster hood, satin-silver center stack,
 *     4 chrome-ringed round HVAC vents, 4x4 rotary switch, lower climate dials, steering column & stalks,
 *     column gear shifter (P/R/N/D), animated 4-spoke Ford Blue Oval steering wheel
 *   - Live 1024x384 2009 Ford ice-blue/teal instrument cluster (speedometer, tach, fuel/temp/oil/volt,
 *     odometer, compass, gear strip, amber CHK OIL -> green OIL OK tell-tale)
 *   - Open crystal-clear windshield & side windows framing the glossy Vermilion Red hood, mirrors & highway
 *   - Rearview mirror with physics-swaying Sonoran pine air freshener + SuperCab rear bench
 *   - 7 interactive clickable 3D diegetic props with hover highlights & tactile spring animations:
 *       'radio'      -> 2009 Ford AM/FM/CD/SIRIUS stereo w/ live EQ LCD + 5-station WebAudio synth
 *       'map'        -> Unfolded Southwest Road Atlas resting across the passenger seat
 *       'plan'       -> Stitched leather road-trip clipboard on the center console
 *       'fuel_phone' -> Dash vent-mounted iPhone GPS & live fuel computer
 *       'visor_pass' -> Driver sun visor w/ clipped Central Station 8'2" pass & mini WPA poster
 *       'glovebox'   -> Hinged passenger glovebox w/ peeking Sonesta keycard & Hotels folder
 *       'hood_latch' -> Lower-left under-dash hood release handle (Inspect 5.4L Triton V8!)
 *
 * Coordinate System (100% matched to site/js/truck-model.js):
 *   +Z = forward (windshield / hood / road ahead), -Z = rear (SuperCab bench / bed)
 *   +Y = up, tires grounded at y = 0
 *   +X = driver side (left, LHD), -X = passenger side (right)
 *   driverEyeLocal = (0.42, 1.54, 0.14)
 *
 * Public contract:
 *   export function createCabInterior(THREE) -> {
 *     group,
 *     driverEyeLocal,
 *     lookPresets,
 *     getInteractiveMeshes,
 *     setHoveredItem,
 *     triggerItemAnim,
 *     update(dt, state),
 *     radio,
 *     dispose
 *   }
 */

import { createPBRMaterialLibrary, heightCanvasToNormalTexture } from './pbr-materials.js';

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dampFactor(lambda, dt) {
  return 1 - Math.exp(-lambda * dt);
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

function buildNormalMap(THREE, canvas, strength = 2.2, { repeatX = 1, repeatY = 1, anisotropy = 8 } = {}) {
  if (!canvas) return null;
  const opts = { anisotropy };
  if (repeatX !== 1 || repeatY !== 1) opts.repeat = [repeatX, repeatY];
  return heightCanvasToNormalTexture(THREE, canvas, strength, opts);
}

function createStrut(THREE, pA, pB, width, depth, material) {
  const vA = new THREE.Vector3(pA[0], pA[1], pA[2]);
  const vB = new THREE.Vector3(pB[0], pB[1], pB[2]);
  const dir = new THREE.Vector3().subVectors(vB, vA);
  const len = Math.max(0.001, dir.length());
  const geom = new THREE.BoxGeometry(width, len, depth);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.addVectors(vA, vB).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.receiveShadow = true;
  return mesh;
}

// ============================================================================
// Procedural Static CanvasTextures (Tactile 2009 F-150 Materials & Props)
// ============================================================================

function createDashGrainTexture(THREE) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#25272b';
  ctx.fillRect(0, 0, 256, 256);

  let seed = 8191;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 256);
    const v = 28 + Math.floor(rand() * 22);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }
  return finalizeTexture(THREE, c, { repeatX: 4, repeatY: 4, srgb: true });
}

function createSeatClothTextures(THREE) {
  const W = 512;
  const H = 512;
  const cMap = makeCanvas(W, H);
  const cHeight = makeCanvas(W, H);
  const cRough = makeCanvas(W, H);
  if (!cMap || !cHeight || !cRough) return { map: null, normalMap: null, roughnessMap: null };

  const ctx = cMap.getContext('2d');
  const hCtx = cHeight.getContext('2d');
  const rCtx = cRough.getContext('2d');

  ctx.fillStyle = '#474b52';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = 'rgb(228,228,228)';
  rCtx.fillRect(0, 0, W, H);

  // Heavy-duty 2009 Ford Medium Stone / Graphite woven twill fabric pattern
  for (let y = 0; y < H; y += 4) {
    for (let x = 0; x < W; x += 4) {
      const twill = ((x / 4) + (y / 4)) % 4;
      const bright = twill === 0 || twill === 1;
      ctx.fillStyle = bright ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.085)';
      ctx.fillRect(x, y, 4, 2);

      const hv = bright ? 168 : 96;
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, 4, 2);

      const rv = bright ? 214 : 240;
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 4, 2);
    }
  }

  // Ribbed bolster stitching channels + stitched thread pips
  for (let x = 64; x < W; x += 96) {
    ctx.fillStyle = 'rgba(14,16,20,0.34)';
    ctx.fillRect(x - 2, 0, 5, H);
    hCtx.fillStyle = '#242424';
    hCtx.fillRect(x - 3, 0, 7, H);
    rCtx.fillStyle = 'rgb(246,246,246)';
    rCtx.fillRect(x - 2, 0, 5, H);

    // Subtle light-grey French stitch marks flanking each channel
    ctx.fillStyle = 'rgba(182,190,202,0.42)';
    hCtx.fillStyle = '#dadada';
    for (let y = 4; y < H; y += 14) {
      ctx.fillRect(x - 8, y, 2, 7);
      ctx.fillRect(x + 7, y, 2, 7);
      hCtx.fillRect(x - 8, y, 2, 7);
      hCtx.fillRect(x + 7, y, 2, 7);
    }
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 2, repeatY: 2, srgb: true, anisotropy: 8 }),
    normalMap: buildNormalMap(THREE, cHeight, 2.5, { repeatX: 2, repeatY: 2, anisotropy: 8 }),
    roughnessMap: finalizeTexture(THREE, cRough, { repeatX: 2, repeatY: 2, srgb: false, anisotropy: 8 })
  };
}

/**
 * Stitched perforated automotive leather texture set for the 2009 F-150 steering wheel rim.
 * Torus UVs: u = around wheel circumference, v = around grip tube cross-section!
 */
function createStitchedLeatherRimTextures(THREE) {
  const W = 512;
  const H = 256;
  const cMap = makeCanvas(W, H);
  const cHeight = makeCanvas(W, H);
  const cRough = makeCanvas(W, H);
  if (!cMap || !cHeight || !cRough) return { map: null, normalMap: null, roughnessMap: null };

  const ctx = cMap.getContext('2d');
  const hCtx = cHeight.getContext('2d');
  const rCtx = cRough.getContext('2d');

  ctx.fillStyle = '#1b1d22';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = 'rgb(162,162,162)';
  rCtx.fillRect(0, 0, W, H);

  // Fine pebbled automotive steering-wheel leather grain
  let seed = 49157;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 9500; i++) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H);
    const sz = rand() > 0.72 ? 3 : 2;
    const g = 22 + Math.floor(rand() * 18);
    ctx.fillStyle = `rgb(${g},${g + 1},${g + 3})`;
    ctx.fillRect(x, y, sz, sz);

    const hv = 92 + Math.floor(rand() * 76);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, sz, sz);

    const rv = 138 + Math.floor(rand() * 54);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, sz, sz);
  }

  // Authentic inner seam groove + crisp baseball cross-stitching around the inner steering wheel rim (v ≈ 0.5)
  const seamY = Math.floor(H * 0.5);
  ctx.fillStyle = '#0d0e11';
  ctx.fillRect(0, seamY - 3, W, 6);
  hCtx.fillStyle = '#1c1c1c';
  hCtx.fillRect(0, seamY - 4, W, 8);
  rCtx.fillStyle = 'rgb(228,228,228)';
  rCtx.fillRect(0, seamY - 3, W, 6);

  ctx.strokeStyle = '#6c7482';
  ctx.lineWidth = 2.0;
  hCtx.strokeStyle = '#ececec';
  hCtx.lineWidth = 2.4;
  for (let x = 0; x < W; x += 12) {
    for (const target of [ctx, hCtx]) {
      target.beginPath();
      target.moveTo(x, seamY - 8);
      target.lineTo(x + 7, seamY + 8);
      target.moveTo(x + 6, seamY - 8);
      target.lineTo(x - 1, seamY + 8);
      target.stroke();
    }
  }

  // Subtle 4 wrap-panel join grooves around the wheel circumference
  for (const jx of [64, 192, 320, 448]) {
    ctx.fillStyle = 'rgba(8,9,12,0.65)';
    ctx.fillRect(jx - 1, 0, 3, H);
    hCtx.fillStyle = '#262626';
    hCtx.fillRect(jx - 2, 0, 4, H);
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 2, repeatY: 1, srgb: true, anisotropy: 8 }),
    normalMap: buildNormalMap(THREE, cHeight, 2.4, { repeatX: 2, repeatY: 1, anisotropy: 8 }),
    roughnessMap: finalizeTexture(THREE, cRough, { repeatX: 2, repeatY: 1, srgb: false, anisotropy: 8 })
  };
}

/**
 * Soft-touch padded vinyl/leatherette with twin French-stitched seam ridges for center console lid & armrests.
 */
function createConsoleLeatheretteTextures(THREE) {
  const W = 512;
  const H = 512;
  const cMap = makeCanvas(W, H);
  const cHeight = makeCanvas(W, H);
  const cRough = makeCanvas(W, H);
  if (!cMap || !cHeight || !cRough) return { map: null, normalMap: null, roughnessMap: null };

  const ctx = cMap.getContext('2d');
  const hCtx = cHeight.getContext('2d');
  const rCtx = cRough.getContext('2d');

  ctx.fillStyle = '#24272d';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = 'rgb(184,184,184)';
  rCtx.fillRect(0, 0, W, H);

  let seed = 23173;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 12000; i++) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H);
    const g = 30 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${g},${g + 1},${g + 3})`;
    ctx.fillRect(x, y, 2, 2);
    const hv = 96 + Math.floor(rand() * 68);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
    const rv = 165 + Math.floor(rand() * 44);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 2, 2);
  }

  // Twin perimeter French-stitch seam borders along left & right edges of console lid
  for (const sx of [56, W - 56]) {
    ctx.fillStyle = '#111317';
    ctx.fillRect(sx - 2, 0, 4, H);
    hCtx.fillStyle = '#222222';
    hCtx.fillRect(sx - 3, 0, 6, H);
    ctx.fillStyle = '#7c8594';
    hCtx.fillStyle = '#e8e8e8';
    for (let y = 8; y < H; y += 16) {
      ctx.fillRect(sx - 9, y, 2, 8);
      ctx.fillRect(sx + 7, y, 2, 8);
      hCtx.fillRect(sx - 9, y, 2, 8);
      hCtx.fillRect(sx + 7, y, 2, 8);
    }
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: 8 }),
    normalMap: buildNormalMap(THREE, cHeight, 2.2, { repeatX: 1, repeatY: 1, anisotropy: 8 }),
    roughnessMap: finalizeTexture(THREE, cRough, { repeatX: 1, repeatY: 1, srgb: false, anisotropy: 8 })
  };
}

/**
 * Recessed door speaker perforated acoustic mesh grille textures (map + normalMap).
 */
function createSpeakerGrilleTextures(THREE) {
  const S = 256;
  const cMap = makeCanvas(S, S);
  const cHeight = makeCanvas(S, S);
  if (!cMap || !cHeight) return { map: null, normalMap: null };

  const ctx = cMap.getContext('2d');
  const hCtx = cHeight.getContext('2d');
  ctx.fillStyle = '#21242a';
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#c8c8c8';
  hCtx.fillRect(0, 0, S, S);

  for (let row = 0; row < 28; row++) {
    for (let col = 0; col < 28; col++) {
      const cx = col * 9.5 + (row % 2 ? 4.75 : 0);
      const cy = row * 9.5;
      ctx.fillStyle = '#090a0d';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
      ctx.fill();

      hCtx.fillStyle = '#181818';
      hCtx.beginPath();
      hCtx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      hCtx.fill();
    }
  }

  return {
    map: finalizeTexture(THREE, cMap, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: 8 }),
    normalMap: buildNormalMap(THREE, cHeight, 2.6, { repeatX: 1, repeatY: 1, anisotropy: 8 })
  };
}

/**
 * Subtle automotive ceramic black frit dot-matrix border for top rearview-mirror visor shade band
 * (transparent in center so driver sightline through windshield stays 100% unobstructed!).
 */
function createWindshieldFritTexture(THREE) {
  const W = 512;
  const H = 128;
  const c = makeCanvas(W, H);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Solid ceramic top edge strip tapering cleanly into classic Ford dot-matrix fade
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, 'rgba(10, 14, 18, 0.72)');
  grad.addColorStop(0.28, 'rgba(12, 22, 30, 0.36)');
  grad.addColorStop(0.68, 'rgba(12, 26, 36, 0.14)');
  grad.addColorStop(1.0, 'rgba(12, 26, 36, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Center ceramic frit dot-matrix third-visor zone behind the rearview mirror stalk
  ctx.fillStyle = 'rgba(10, 12, 16, 0.78)';
  for (let y = 10; y < 92; y += 7) {
    const t = y / 92;
    const halfSpan = 58 * (1 - t * 0.45);
    const dotR = Math.max(1.0, 2.6 * (1 - t * 0.65));
    for (let x = 256 - halfSpan; x <= 256 + halfSpan; x += 7) {
      ctx.beginPath();
      ctx.arc(x, y, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeTexture(THREE, c, { srgb: true, anisotropy: 4 });
}

function createFordOvalTexture(THREE) {
  const c = makeCanvas(256, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);

  ctx.beginPath();
  ctx.ellipse(128, 64, 120, 54, 0, 0, Math.PI * 2);
  const chrome = ctx.createLinearGradient(0, 10, 0, 118);
  chrome.addColorStop(0, '#f3f7fc');
  chrome.addColorStop(0.45, '#9ea7b4');
  chrome.addColorStop(0.55, '#596370');
  chrome.addColorStop(1, '#dce3ed');
  ctx.fillStyle = chrome;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(128, 64, 110, 45, 0, 0, Math.PI * 2);
  const blue = ctx.createRadialGradient(128, 42, 10, 128, 64, 114);
  blue.addColorStop(0, '#1f6ad0');
  blue.addColorStop(0.55, '#0b3c88');
  blue.addColorStop(1, '#061f4e');
  ctx.fillStyle = blue;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(128, 64, 102, 38, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(235,243,255,0.88)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#f5f9ff';
  ctx.font = 'italic 700 52px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Ford', 128, 66);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createAirFreshenerTexture(THREE) {
  const c = makeCanvas(128, 192);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 192);

  // Classic evergreen pine-tree silhouette
  ctx.fillStyle = '#1b6d46';
  ctx.strokeStyle = '#d9f2dd';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 10);
  ctx.lineTo(94, 58);
  ctx.lineTo(78, 56);
  ctx.lineTo(108, 102);
  ctx.lineTo(86, 100);
  ctx.lineTo(118, 152);
  ctx.lineTo(74, 152);
  ctx.lineTo(74, 180);
  ctx.lineTo(54, 180);
  ctx.lineTo(54, 152);
  ctx.lineTo(10, 152);
  ctx.lineTo(42, 100);
  ctx.lineTo(20, 102);
  ctx.lineTo(50, 56);
  ctx.lineTo(34, 58);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Warm desert sunset medallion inside tree
  ctx.fillStyle = '#f3a447';
  ctx.beginPath();
  ctx.arc(64, 96, 20, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#173827';
  ctx.fillRect(61, 86, 6, 22);
  ctx.fillRect(54, 94, 7, 4);
  ctx.fillRect(54, 88, 4, 8);
  ctx.fillRect(67, 92, 7, 4);
  ctx.fillRect(70, 86, 4, 8);

  ctx.fillStyle = '#f6fff7';
  ctx.font = '700 13px "Arial Narrow", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SONORAN', 64, 134);
  ctx.fillText('PINE', 64, 148);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createRearviewMirrorTexture(THREE) {
  const c = makeCanvas(256, 64);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Smoked electrochromic dark-glass rear-view sky + Sonoran horizon + F-150 tailgate reflection
  const sky = ctx.createLinearGradient(0, 0, 0, 42);
  sky.addColorStop(0, '#132234');
  sky.addColorStop(0.55, '#2b4764');
  sky.addColorStop(1, '#587182');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 42);

  // Subtle distant mountain / desert ridge silhouette in reflection
  ctx.fillStyle = '#252932';
  ctx.beginPath();
  ctx.moveTo(0, 42);
  ctx.lineTo(36, 33);
  ctx.lineTo(78, 37);
  ctx.lineTo(132, 31);
  ctx.lineTo(184, 36);
  ctx.lineTo(224, 32);
  ctx.lineTo(256, 38);
  ctx.lineTo(256, 46);
  ctx.lineTo(0, 46);
  ctx.closePath();
  ctx.fill();

  // Highway asphalt receding behind truck + subtle Vermilion Red bed-rail hint at lower corners
  ctx.fillStyle = '#1c1f25';
  ctx.fillRect(0, 42, 256, 22);
  ctx.fillStyle = '#5a2320';
  ctx.fillRect(0, 54, 46, 10);
  ctx.fillRect(210, 54, 46, 10);

  // Subtle dashed road center stripe in reflection
  ctx.fillStyle = 'rgba(210, 178, 96, 0.45)';
  ctx.fillRect(126, 45, 4, 5);
  ctx.fillRect(125, 53, 6, 8);

  // Diagonal subtle smoked-glass specular sheen
  const sheen = ctx.createLinearGradient(0, 0, 256, 64);
  sheen.addColorStop(0, 'rgba(180, 220, 255, 0.14)');
  sheen.addColorStop(0.42, 'rgba(255, 255, 255, 0.03)');
  sheen.addColorStop(0.58, 'rgba(180, 220, 255, 0.10)');
  sheen.addColorStop(1, 'rgba(10, 14, 20, 0.20)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 256, 64);

  // Dark auto-dimming inner mirror gasket border + tiny green power LED
  ctx.strokeStyle = '#0c1015';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(238, 54, 2.5, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTexture(THREE, c, { srgb: true });
}

function createRoadAtlasTexture(THREE) {
  const c = makeCanvas(512, 384);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Warm vintage Southwest paper atlas background
  const paper = ctx.createLinearGradient(0, 0, 512, 384);
  paper.addColorStop(0, '#f4e9cf');
  paper.addColorStop(0.48, '#efe1bf');
  paper.addColorStop(0.5, '#d2c09a'); // center book crease shadow
  paper.addColorStop(0.52, '#f2e6c8');
  paper.addColorStop(1, '#eadab2');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 512, 384);

  // Pacific ocean corner on bottom-left
  ctx.fillStyle = '#9ec7d8';
  ctx.beginPath();
  ctx.moveTo(0, 210);
  ctx.quadraticCurveTo(64, 245, 96, 384);
  ctx.lineTo(0, 384);
  ctx.closePath();
  ctx.fill();

  // Mojave & Sonoran desert topographic elevation patches
  ctx.fillStyle = 'rgba(218, 168, 108, 0.34)';
  ctx.beginPath();
  ctx.ellipse(235, 190, 95, 68, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(204, 128, 86, 0.28)';
  ctx.beginPath();
  ctx.ellipse(395, 225, 102, 78, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Subtle topo contour lines & lat/lon grid
  ctx.strokeStyle = 'rgba(130, 105, 76, 0.20)';
  ctx.lineWidth = 1;
  for (let x = 48; x < 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 48);
    ctx.lineTo(x, 360);
    ctx.stroke();
  }
  for (let y = 64; y < 384; y += 56) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(496, y);
    ctx.stroke();
  }

  // CA / AZ Colorado River border line
  ctx.strokeStyle = '#4e91b8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(290, 52);
  ctx.quadraticCurveTo(278, 145, 286, 224);
  ctx.quadraticCurveTo(294, 290, 274, 365);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(165, 58, 42, 0.45)';
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);

  // I-10 Escape Hatch route (amber dashed)
  ctx.strokeStyle = '#d4822a';
  ctx.lineWidth = 4;
  ctx.setLineDash([9, 5]);
  ctx.beginPath();
  ctx.moveTo(304, 212);
  ctx.quadraticCurveTo(372, 248, 434, 240);
  ctx.stroke();
  ctx.setLineDash([]);

  // Primary Route: Studio City LA -> Palm Desert -> Quartzsite -> Scenic US-60 Wickenburg -> Phoenix!
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(64, 178);
  ctx.lineTo(132, 198);
  ctx.lineTo(192, 222);
  ctx.lineTo(304, 212);
  ctx.lineTo(366, 152);
  ctx.lineTo(404, 168);
  ctx.lineTo(436, 238);
  ctx.stroke();

  ctx.strokeStyle = '#c82d22';
  ctx.lineWidth = 5.5;
  ctx.stroke();

  // Scenic US-60 highlight segment
  ctx.strokeStyle = '#12858c';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(304, 212);
  ctx.lineTo(366, 152);
  ctx.lineTo(404, 168);
  ctx.lineTo(436, 238);
  ctx.stroke();

  // Waypoint markers
  const pins = [
    { x: 64, y: 178, name: 'STUDIO CITY', sub: 'MI 0', col: '#1f4e8c', dx: 6, dy: -22 },
    { x: 192, y: 222, name: 'PALM DESERT', sub: 'COSTCO $4.15', col: '#2b6cb0', dx: -44, dy: 28 },
    { x: 304, y: 212, name: 'QUARTZSITE', sub: "LOVE'S $2.85*", col: '#198754', dx: -48, dy: 28 },
    { x: 382, y: 156, name: 'US-60 WICKENBURG', sub: 'SCENIC', col: '#0f766e', dx: -30, dy: -20 },
    { x: 436, y: 238, name: 'PHOENIX', sub: 'AMFEST / PCC', col: '#c82d22', dx: -52, dy: 30 }
  ];
  for (const p of pins) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.col;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#241c15';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(p.name, p.x + p.dx, p.y + p.dy);
    ctx.fillStyle = p.col;
    ctx.font = '700 10px monospace';
    ctx.fillText(p.sub, p.x + p.dx, p.y + p.dy + 12);
  }

  // Interstate 10 & US-60 route shields
  const drawShield = (x, y, txt, bg) => {
    drawRoundedRect(ctx, x - 20, y - 10, 40, 20, 5);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, x, y + 1);
  };
  drawShield(140, 178, 'I-10', '#1d4ed8');
  drawShield(354, 180, 'US-60', '#0f766e');

  // Top banner header
  ctx.fillStyle = '#2a2018';
  ctx.fillRect(14, 12, 484, 34);
  ctx.fillStyle = '#f3b74c';
  ctx.fillRect(14, 43, 484, 3);
  ctx.fillStyle = '#fcf4e3';
  ctx.font = '800 19px "Trebuchet MS", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ROAD ATLAS · LA TO PHX', 26, 29);

  ctx.fillStyle = '#f3c16a';
  ctx.font = '700 12px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('406.2 MI SCENIC · DEC 2026', 486, 29);

  // Compass rose (bottom-right)
  const cx = 462;
  const cy = 334;
  ctx.strokeStyle = '#3a2d22';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#c82d22';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 20);
  ctx.lineTo(cx + 6, cy);
  ctx.lineTo(cx - 6, cy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2e241b';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 20);
  ctx.lineTo(cx + 6, cy);
  ctx.lineTo(cx - 6, cy);
  ctx.closePath();
  ctx.fill();
  ctx.font = '800 11px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - 28);

  // Border frame & center spine crease
  ctx.strokeStyle = '#5c4631';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 504, 376);
  ctx.fillStyle = 'rgba(40,28,16,0.16)';
  ctx.fillRect(253, 6, 6, 372);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createClipboardPaperCanvas() {
  const c = makeCanvas(384, 512);
  return c;
}

function renderClipboardPaper(ctx, oilChecked) {
  const W = 384;
  const H = 512;

  // Warm cream lined field-notebook sheet
  ctx.fillStyle = '#f8f2e1';
  ctx.fillRect(0, 0, W, H);

  // Subtle horizontal notebook rules
  ctx.strokeStyle = 'rgba(72, 118, 168, 0.18)';
  ctx.lineWidth = 1.2;
  for (let y = 104; y < H - 16; y += 26) {
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(W - 18, y);
    ctx.stroke();
  }
  // Vertical margin rule
  ctx.strokeStyle = 'rgba(196, 68, 56, 0.24)';
  ctx.beginPath();
  ctx.moveTo(48, 86);
  ctx.lineTo(48, H - 14);
  ctx.stroke();

  // Top Header Strip
  ctx.fillStyle = '#261e19';
  ctx.fillRect(16, 22, W - 32, 62);
  ctx.fillStyle = '#d97724';
  ctx.fillRect(16, 80, W - 32, 4);

  ctx.fillStyle = '#fff5e2';
  ctx.font = '800 22px "Trebuchet MS", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AMFEST · RALLY III', W * 0.5, 44);
  ctx.fillStyle = '#f5bf63';
  ctx.font = '700 14px monospace';
  ctx.fillText('WED–MON · DEC 16–21, 2026', W * 0.5, 67);

  // Daily Run Sheet
  const rows = [
    { day: 'WED 16', desc: 'LA → Costco → Quartzsite → US-60 → PHX', col: '#b8421f' },
    { day: 'THU 17', desc: 'Central Stn 8\'2" · AmFest Day 1', col: '#1c5d7a' },
    { day: 'FRI 18', desc: 'PCC Expo · Evening Rally / Live Music', col: '#1c5d7a' },
    { day: 'SAT 19', desc: 'Main Stage · Rally III Showcase', col: '#8c2f39' },
    { day: 'SUN 20', desc: 'Closing Sessions · Camelback Sunset', col: '#1c5d7a' },
    { day: 'MON 21', desc: 'Quartzsite Top-Up → I-210 Bypass Home', col: '#2b6e44' }
  ];
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let y = 124;
  for (const r of rows) {
    drawRoundedRect(ctx, 20, y - 16, 66, 20, 4);
    ctx.fillStyle = r.col;
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.font = '800 11px monospace';
    ctx.fillText(r.day, 28, y - 2);

    ctx.fillStyle = '#251e18';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText(r.desc, 94, y - 2);
    y += 34;
  }

  // Pre-Trip Checklist section
  ctx.fillStyle = '#332820';
  ctx.font = '800 14px monospace';
  ctx.fillText('PRE-TRIP F-150 CHECKLIST:', 24, 344);

  const checks = [
    { label: '5.4L V8 Oil Change & Fluids', done: Boolean(oilChecked) },
    { label: 'Central Station 8\'2" Pass Printed', done: true },
    { label: 'Costco Card + Love\'s App (-10¢)', done: true },
    { label: 'Spare Tire + 36-Gal Range Check', done: true }
  ];
  let cy = 374;
  for (const item of checks) {
    ctx.strokeStyle = item.done ? '#187a4a' : '#b85c14';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(26, cy - 14, 16, 16);
    if (item.done) {
      ctx.fillStyle = '#187a4a';
      ctx.fillRect(28, cy - 12, 12, 12);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(30, cy - 6);
      ctx.lineTo(34, cy - 2);
      ctx.lineTo(39, cy - 10);
      ctx.stroke();
    }
    ctx.fillStyle = item.done ? '#1d4d35' : '#8a350d';
    ctx.font = '700 14px Arial, sans-serif';
    ctx.fillText(item.label, 54, cy);
    cy += 30;
  }

  // Bottom stamp
  ctx.strokeStyle = '#b93822';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, 224, 466, 142, 30, 5);
  ctx.stroke();
  ctx.fillStyle = '#b93822';
  ctx.font = '800 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TAP TO OPEN PLAN', 295, 485);
}

function createParkingPassTexture(THREE) {
  const c = makeCanvas(384, 224);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Crisp white/cream laminated hang-pass card
  ctx.fillStyle = '#f9faf7';
  ctx.fillRect(0, 0, 384, 224);

  // Bold emerald top header
  ctx.fillStyle = '#0f6b4b';
  ctx.fillRect(0, 0, 384, 62);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(0, 58, 384, 5);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 26px "Trebuchet MS", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CENTRAL STATION', 18, 28);

  ctx.fillStyle = '#bbf7d0';
  ctx.font = '700 13px monospace';
  ctx.fillText('300 N CENTRAL AVE · PHOENIX, AZ', 18, 49);

  // BOOKED badge
  drawRoundedRect(ctx, 274, 14, 94, 32, 6);
  ctx.fillStyle = '#fef08a';
  ctx.fill();
  ctx.fillStyle = '#14532d';
  ctx.font = '900 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('BOOKED', 321, 31);

  // Clearance callout
  ctx.fillStyle = '#14201a';
  ctx.font = '900 44px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText("8'2\"", 18, 114);

  ctx.fillStyle = '#0f6b4b';
  ctx.font = '800 17px Arial, sans-serif';
  ctx.fillText('F-150 4x4 CLEARS', 112, 102);
  ctx.fillStyle = '#475569';
  ctx.font = '700 14px monospace';
  ctx.fillText('4 × 24 HR · THU–SUN', 112, 126);

  ctx.fillStyle = '#1e293b';
  ctx.font = '700 13px monospace';
  ctx.fillText('QUAD-FOLD QR PASS · $115.44', 18, 168);
  ctx.fillStyle = '#0f6b4b';
  ctx.font = '700 12px Arial, sans-serif';
  ctx.fillText('CLICK VISOR FOR PASS & POSTER', 18, 198);

  // Stylized decorative QR matrix (pure geometric pattern, zero real data!)
  const qx = 282;
  const qy = 86;
  ctx.fillStyle = '#111827';
  ctx.fillRect(qx, qy, 82, 82);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qx + 4, qy + 4, 74, 74);
  ctx.fillStyle = '#111827';
  const drawFinder = (fx, fy) => {
    ctx.fillRect(fx, fy, 20, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(fx + 4, fy + 4, 12, 12);
    ctx.fillStyle = '#111827';
    ctx.fillRect(fx + 7, fy + 7, 6, 6);
  };
  drawFinder(qx + 7, qy + 7);
  drawFinder(qx + 55, qy + 7);
  drawFinder(qx + 7, qy + 55);
  for (let r = 0; r < 6; r++) {
    for (let col = 0; col < 6; col++) {
      if ((r * 7 + col * 3) % 2 === 0 && !(r < 2 && col < 2)) {
        ctx.fillRect(qx + 30 + col * 7, qy + 30 + r * 7, 5, 5);
      }
    }
  }

  ctx.strokeStyle = '#0f6b4b';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 378, 218);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createMiniPosterTexture(THREE) {
  const c = makeCanvas(192, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // Vintage WPA Sonoran sunset poster
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#2a1d3d');
  bg.addColorStop(0.35, '#9d3b32');
  bg.addColorStop(0.65, '#e58638');
  bg.addColorStop(1, '#f3ca74');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 192, 256);

  // Desert sun disc
  ctx.fillStyle = '#fde6a2';
  ctx.beginPath();
  ctx.arc(96, 118, 42, 0, Math.PI * 2);
  ctx.fill();

  // Camelback mountain silhouette
  ctx.fillStyle = '#4a1f28';
  ctx.beginPath();
  ctx.moveTo(0, 180);
  ctx.lineTo(36, 140);
  ctx.lineTo(74, 126);
  ctx.lineTo(118, 138);
  ctx.lineTo(156, 118);
  ctx.lineTo(192, 152);
  ctx.lineTo(192, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();

  // Foreground saguaro silhouettes
  ctx.fillStyle = '#221218';
  ctx.fillRect(26, 138, 10, 62);
  ctx.fillRect(16, 154, 10, 6);
  ctx.fillRect(16, 142, 6, 16);
  ctx.fillRect(156, 134, 10, 66);
  ctx.fillRect(166, 150, 10, 6);
  ctx.fillRect(170, 138, 6, 16);

  // Cream WPA frame & title
  ctx.strokeStyle = '#f8ecd4';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 180, 244);

  ctx.fillStyle = '#f8ecd4';
  ctx.fillRect(12, 196, 168, 48);
  ctx.fillStyle = '#2b1815';
  ctx.font = '900 20px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DESERT RUN', 96, 219);
  ctx.fillStyle = '#b43d25';
  ctx.font = '700 11px monospace';
  ctx.fillText('PHOENIX · DEC 2026', 96, 236);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createHotelKeycardTexture(THREE) {
  const c = makeCanvas(256, 160);
  if (!c) return null;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 256, 160);
  g.addColorStop(0, '#0d7377');
  g.addColorStop(0.55, '#14a3a8');
  g.addColorStop(1, '#0a4f59');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 160);

  ctx.fillStyle = 'rgba(255, 245, 224, 0.14)';
  ctx.beginPath();
  ctx.arc(212, 34, 68, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f4c96b';
  ctx.fillRect(0, 118, 256, 42);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px "Trebuchet MS", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SONESTA', 18, 42);
  ctx.font = '700 13px monospace';
  ctx.fillStyle = '#d4fbfc';
  ctx.fillText('PHOENIX CAMELBACK · 5 NT', 18, 66);
  ctx.fillText('FREE SURFACE LOT · $552.50', 18, 92);

  ctx.fillStyle = '#1b2b30';
  ctx.font = '800 15px monospace';
  ctx.fillText('HOTELS & STAY FOLDER', 18, 144);

  return finalizeTexture(THREE, c, { srgb: true });
}

function createHoodLatchTexture(THREE) {
  const c = makeCanvas(256, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1a1d22';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle Ford red safety accent bar along top edge
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 16);

  // Open-hood truck silhouette icon (crisp white line art)
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(30, 82);
  ctx.lineTo(74, 82);
  ctx.lineTo(94, 52);
  ctx.lineTo(148, 52);
  ctx.lineTo(164, 72);
  ctx.lineTo(222, 72);
  ctx.lineTo(222, 84);
  ctx.stroke();

  // Raised open hood line + pull arrow
  ctx.strokeStyle = '#f87171';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(164, 70);
  ctx.lineTo(212, 38);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 26px "Trebuchet MS", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOOD · 5.4L V8', 128, 114);

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 122);

  return finalizeTexture(THREE, c, { srgb: true });
}

// ============================================================================
// Dynamic 2009 Ford F-150 Instrument Cluster Renderer (1024 x 384)
// ============================================================================

function drawAnalogDial(ctx, cx, cy, radius, {
  minVal,
  maxVal,
  value,
  majorStep,
  minorDivs,
  label,
  unit,
  redlineFrom = Infinity,
  startDeg = 135,
  endDeg = 405,
  isNight = false
}) {
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const sweep = endRad - startRad;

  // Satin chrome bezel ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
  const rim = ctx.createLinearGradient(cx, cy - radius, cx, cy + radius);
  rim.addColorStop(0, '#c8d4e0');
  rim.addColorStop(0.5, '#596573');
  rim.addColorStop(1, '#aebac6');
  ctx.fillStyle = rim;
  ctx.fill();

  // Deep dark dial face
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  const face = ctx.createRadialGradient(cx, cy - radius * 0.2, radius * 0.1, cx, cy, radius);
  face.addColorStop(0, '#131d26');
  face.addColorStop(0.75, '#0b1016');
  face.addColorStop(1, '#06090d');
  ctx.fillStyle = face;
  ctx.fill();

  // Subtle signature 2009 Ford ice-blue perimeter glow
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2);
  ctx.strokeStyle = isNight ? 'rgba(42, 224, 255, 0.65)' : 'rgba(56, 214, 245, 0.38)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Redline arc if present
  if (redlineFrom < maxVal) {
    const t0 = clamp((redlineFrom - minVal) / (maxVal - minVal), 0, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 14, startRad + t0 * sweep, endRad);
    ctx.strokeStyle = '#ef3b2d';
    ctx.lineWidth = 8;
    ctx.stroke();
  }

  // Major & minor ticks + glowing ice-blue numerals
  const totalMajors = Math.round((maxVal - minVal) / majorStep);
  const totalTicks = totalMajors * minorDivs;
  for (let i = 0; i <= totalTicks; i++) {
    const frac = i / totalTicks;
    const val = minVal + frac * (maxVal - minVal);
    const ang = startRad + frac * sweep;
    const isMajor = i % minorDivs === 0;
    const inRed = val >= redlineFrom;

    const rOuter = radius - 8;
    const rInner = isMajor ? radius - 26 : radius - 17;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
    ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
    ctx.strokeStyle = inRed ? '#ff4a3a' : (isMajor ? '#6bf0ff' : '#3d8fa3');
    ctx.lineWidth = isMajor ? 3.2 : 1.6;
    ctx.stroke();

    if (isMajor) {
      const rTxt = radius - 45;
      ctx.fillStyle = inRed ? '#ff6454' : '#d6fbff';
      ctx.font = '700 22px "Space Grotesk", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(val)), cx + Math.cos(ang) * rTxt, cy + Math.sin(ang) * rTxt);
    }
  }

  // Dial label & units
  ctx.fillStyle = '#7adceb';
  ctx.font = '700 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy - radius * 0.30);
  if (unit) {
    ctx.fillStyle = '#9db7c4';
    ctx.font = '700 13px monospace';
    ctx.fillText(unit, cx, cy + radius * 0.48);
  }

  // Sweeping illuminated needle (classic 2009 Ford ice-blue / crisp orange-white pointer)
  const frac = clamp((value - minVal) / (maxVal - minVal), 0, 1.03);
  const needleAng = startRad + frac * sweep;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(needleAng);

  ctx.shadowColor = isNight ? '#38e8ff' : '#ff6b35';
  ctx.shadowBlur = isNight ? 12 : 6;
  ctx.fillStyle = '#ff5a2a';
  ctx.beginPath();
  ctx.moveTo(-22, -4.5);
  ctx.lineTo(radius - 16, -2);
  ctx.lineTo(radius - 16, 2);
  ctx.lineTo(-22, 4.5);
  ctx.closePath();
  ctx.fill();

  // Bright needle core highlight
  ctx.fillStyle = '#ffe2cf';
  ctx.fillRect(-10, -1, radius - 14, 2);
  ctx.restore();

  // Center brushed-silver needle cap
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fillStyle = '#252c34';
  ctx.fill();
  ctx.strokeStyle = '#9aa8b8';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.restore();
}

function drawMiniGauge(ctx, cx, cy, r, frac, leftLbl, rightLbl, title, warn = false) {
  ctx.save();
  const sRad = Math.PI * 0.85;
  const eRad = Math.PI * 2.15;

  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.fillStyle = '#0a1016';
  ctx.fill();
  ctx.strokeStyle = '#6f7e8d';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Scale arc
  ctx.beginPath();
  ctx.arc(cx, cy, r - 6, sRad, eRad);
  ctx.strokeStyle = '#338ea3';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Low/warning end red tick
  ctx.beginPath();
  ctx.arc(cx, cy, r - 6, sRad, sRad + 0.42);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Needle
  const ang = sRad + clamp(frac, 0, 1) * (eRad - sRad);
  ctx.strokeStyle = warn ? '#ff3b30' : '#ff6b35';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(ang) * (r - 8), cy + Math.sin(ang) * (r - 8));
  ctx.stroke();

  ctx.fillStyle = '#8b99a8';
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = warn ? '#ffb347' : '#80e9f7';
  ctx.font = '700 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(title, cx, cy + r - 6);
  ctx.fillStyle = '#d4f6ff';
  ctx.font = '700 11px monospace';
  ctx.fillText(leftLbl, cx - r * 0.56, cy + r * 0.42);
  ctx.fillText(rightLbl, cx + r * 0.56, cy + r * 0.42);
  ctx.restore();
}

function renderGaugeCluster(ctx, data) {
  const W = 1024;
  const H = 384;

  ctx.fillStyle = '#070a0f';
  ctx.fillRect(0, 0, W, H);

  // Brushed dark inner bezel framing
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#141920');
  bg.addColorStop(0.5, '#0b0e13');
  bg.addColorStop(1, '#12161d');
  ctx.fillStyle = bg;
  drawRoundedRect(ctx, 8, 8, W - 16, H - 16, 22);
  ctx.fill();
  ctx.strokeStyle = '#3c4652';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Left Pod: Tachometer (0-7 RPM x1000)
  drawAnalogDial(ctx, 198, 200, 152, {
    minVal: 0,
    maxVal: 7,
    value: data.rpmK,
    majorStep: 1,
    minorDivs: 4,
    label: 'RPM ×1000',
    unit: '5.4L V8 TRITON',
    redlineFrom: 5.5,
    isNight: data.isNight
  });

  // Right Pod: Speedometer (0-100 MPH)
  drawAnalogDial(ctx, 826, 200, 152, {
    minVal: 0,
    maxVal: 100,
    value: data.speedMph,
    majorStep: 10,
    minorDivs: 2,
    label: 'MPH',
    unit: 'FORD F-150 XL',
    isNight: data.isNight
  });

  // Center Top: 4 Mini Gauges (Fuel, Temp, Oil, Volt)
  const lowFuel = data.fuelPct < 0.17;
  drawMiniGauge(ctx, 412, 92, 44, data.fuelPct, 'E', 'F', 'FUEL', lowFuel);
  drawMiniGauge(ctx, 512, 82, 40, 0.48, 'C', 'H', 'TEMP', false);
  drawMiniGauge(ctx, 612, 92, 44, 0.62, 'L', 'H', 'OIL', false);

  // Center Lower: 2009 Ford Digital Message Center LCD
  drawRoundedRect(ctx, 376, 158, 272, 188, 12);
  ctx.fillStyle = '#06191e';
  ctx.fill();
  ctx.strokeStyle = '#2c6678';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Gear indicator strip: P R N D 3 2 1
  const gears = ['P', 'R', 'N', 'D', '3', '2', '1'];
  ctx.font = '800 20px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < gears.length; i++) {
    const gx = 398 + i * 38;
    const gy = 185;
    const active = gears[i] === data.gear;
    if (active) {
      drawRoundedRect(ctx, gx - 14, gy - 14, 28, 28, 5);
      ctx.fillStyle = '#38e8ff';
      ctx.fill();
      ctx.fillStyle = '#041216';
    } else {
      ctx.fillStyle = '#2d6878';
    }
    ctx.fillText(gears[i], gx, gy + 1);
  }

  // Odometer & Compass readout (warm 2009 Ford amber + ice-blue)
  ctx.fillStyle = '#ffc15e';
  ctx.font = '800 30px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`MI ${data.mile.toFixed(1).padStart(5, '0')}`, 392, 234);

  ctx.fillStyle = '#6cf2ff';
  ctx.font = '700 20px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(data.compassText, 634, 234);

  // Fuel gallons + Range sub-bar
  const rangeMi = Math.round(data.fuelGal * data.mpg);
  ctx.fillStyle = lowFuel ? '#ff8b4d' : '#9ee7f5';
  ctx.font = '700 17px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${data.fuelGal.toFixed(1)} GAL · ${rangeMi} MI TO E`, 392, 272);

  // Tell-Tale Indicator Row: CHK OIL (amber -> green OIL OK!) + 4x2/4H + LOW FUEL
  const oilOk = Boolean(data.oilChecked);
  const pulse = 0.68 + 0.32 * Math.sin(data.time * 4.5);
  drawRoundedRect(ctx, 392, 294, 126, 36, 7);
  ctx.fillStyle = oilOk ? '#0d4f32' : `rgba(184, 96, 12, ${pulse.toFixed(2)})`;
  ctx.fill();
  ctx.strokeStyle = oilOk ? '#34d399' : '#fbbf24';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = oilOk ? '#a7f3d0' : '#fff3c4';
  ctx.font = '800 17px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(oilOk ? 'OIL OK ✓' : 'CHK OIL', 455, 313);

  // Second tell-tale pill (LOW FUEL or 4x4 READY)
  drawRoundedRect(ctx, 528, 294, 104, 36, 7);
  ctx.fillStyle = lowFuel ? '#7f1d1d' : '#0b2c3b';
  ctx.fill();
  ctx.strokeStyle = lowFuel ? '#f87171' : '#38bdf8';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = lowFuel ? '#fecaca' : '#bae6fd';
  ctx.font = '800 15px monospace';
  ctx.fillText(lowFuel ? 'LOW FUEL' : '2H · 4x4', 580, 313);
}

// ============================================================================
// Dynamic 2009 Ford AM/FM/CD/SIRIUS Stereo LCD Renderer (512 x 192)
// ============================================================================

function renderRadioLcd(ctx, radioInfo, time) {
  const W = 512;
  const H = 192;

  ctx.fillStyle = '#05151a';
  ctx.fillRect(0, 0, W, H);

  // Subtle recessed VFD glass bevel
  ctx.strokeStyle = '#1d5668';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, W - 6, H - 6);

  const st = radioInfo.station;
  const playing = radioInfo.playing;
  const staticAmt = radioInfo.staticLevel;

  // Top status strip
  ctx.fillStyle = '#4adff5';
  ctx.font = '700 15px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(st.index === 0 ? 'AUX / ENGINE' : 'FM1 · STEREO', 16, 22);

  ctx.fillStyle = playing ? '#5eead4' : '#f59e0b';
  ctx.textAlign = 'center';
  ctx.fillText(staticAmt > 0.1 ? 'SEEKING...' : (playing ? '● ON AIR' : 'MUTED / V8'), W * 0.5, 22);

  ctx.fillStyle = '#7cd7e8';
  ctx.textAlign = 'right';
  ctx.fillText(`VOL ${Math.round(radioInfo.volume * 100)}%`, W - 16, 22);

  ctx.fillStyle = 'rgba(74, 223, 245, 0.28)';
  ctx.fillRect(14, 36, W - 28, 2);

  // Station Frequency & Title
  ctx.fillStyle = playing ? '#b8fbff' : '#4a8594';
  ctx.font = '900 38px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(st.freq, 18, 74);

  ctx.fillStyle = '#ffc96b';
  ctx.font = '800 21px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(st.title, 18, 114);

  // Live 12-band Equalizer Spectrum on right side
  const eqX = 330;
  const eqBaseY = 128;
  const barW = 10;
  const gap = 4;
  for (let i = 0; i < 12; i++) {
    const level = clamp(radioInfo.eq[i] || 0, 0.04, 1);
    const barH = Math.round(level * 72);
    const bx = eqX + i * (barW + gap);
    // Segmented VFD blocks
    const segs = Math.max(1, Math.floor(barH / 8));
    for (let s = 0; s < segs; s++) {
      const sy = eqBaseY - (s + 1) * 8;
      ctx.fillStyle = s >= 7 ? '#ff9f43' : (s >= 5 ? '#38f2d8' : '#26d6f5');
      ctx.fillRect(bx, sy, barW, 6);
    }
  }

  // Static snow flicker during FM station switching
  if (staticAmt > 0.05) {
    ctx.fillStyle = `rgba(180, 248, 255, ${(staticAmt * 0.32).toFixed(2)})`;
    for (let k = 0; k < 28; k++) {
      const rx = ((Math.sin(time * 91 + k * 13.7) * 0.5 + 0.5) * (W - 36)) + 16;
      const ry = ((Math.cos(time * 73 + k * 7.3) * 0.5 + 0.5) * 86) + 42;
      ctx.fillRect(rx, ry, 18, 2);
    }
  }

  // Bottom Preset Row: [1] [2] [3] [4] [5]
  const presets = ['[1] V8', '[2] 95.5', '[3] 101.7', '[4] 104.3', '[5] 88.9'];
  for (let i = 0; i < 5; i++) {
    const px = 16 + i * 97;
    const active = i === st.index;
    drawRoundedRect(ctx, px, 146, 90, 32, 6);
    ctx.fillStyle = active ? '#38e8ff' : '#0b2b36';
    ctx.fill();
    ctx.strokeStyle = active ? '#c8fbff' : '#235c6e';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = active ? '#041419' : '#7ac8d9';
    ctx.font = '800 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(presets[i], px + 45, 163);
  }
}

// ============================================================================
// Dynamic Dash-Mounted iPhone GPS & Fuel Computer Renderer (256 x 448)
// ============================================================================

function getNextStopSummary(mile) {
  if (mile < 10) {
    return { name: 'COSTCO #677 BURBANK', price: '$4.839', dist: Math.max(0, 7.5 - mile), tag: 'LAUNCH SPLASH' };
  }
  if (mile < 133) {
    return { name: 'COSTCO #441 PALM DESERT', price: '$4.159', dist: Math.max(0, 128.8 - mile), tag: 'CHEAPEST CA' };
  }
  if (mile < 263) {
    return { name: "LOVE'S #286 QUARTZSITE", price: '$2.849*', dist: Math.max(0, 257.2 - mile), tag: 'AZ PRICE CLIFF' };
  }
  if (mile < 394) {
    return { name: 'SONESTA CAMELBACK', price: 'FREE LOT', dist: Math.max(0, 406.2 - mile), tag: 'US-60 SCENIC' };
  }
  return { name: 'CENTRAL STATION 8\'2"', price: 'BOOKED', dist: 0, tag: 'PHOENIX BASECAMP' };
}

function renderFuelPhone(ctx, data) {
  const W = 256;
  const H = 448;

  // Sleek iOS dark telemetry UI
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f1722');
  bg.addColorStop(1, '#181412');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Dynamic Island notch & status bar
  drawRoundedRect(ctx, 84, 12, 88, 20, 10);
  ctx.fillStyle = '#030508';
  ctx.fill();

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('I-10', 18, 27);
  ctx.textAlign = 'right';
  ctx.fillText('5G 98%', W - 18, 27);

  // App header
  ctx.fillStyle = '#f59e0b';
  ctx.font = '800 13px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('DESERT RUN · FUEL GPS', W * 0.5, 58);

  // Speedometer hero card
  drawRoundedRect(ctx, 16, 74, W - 32, 108, 16);
  ctx.fillStyle = '#162231';
  ctx.fill();
  ctx.strokeStyle = '#2d445c';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 58px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(Math.abs(data.speedMph))), W * 0.5, 134);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 14px monospace';
  ctx.fillText(`MPH · MILE ${data.mile.toFixed(1)}`, W * 0.5, 164);

  // Live Fuel Tank Gauge Card
  drawRoundedRect(ctx, 16, 196, W - 32, 102, 16);
  ctx.fillStyle = '#15201c';
  ctx.fill();
  ctx.strokeStyle = data.fuelPct < 0.18 ? '#ef4444' : '#10b981';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('TANK REMAINING', 30, 220);

  ctx.fillStyle = data.fuelPct < 0.18 ? '#fca5a5' : '#6ee7b7';
  ctx.font = '900 28px "JetBrains Mono", monospace';
  ctx.fillText(`${data.fuelGal.toFixed(1)} GAL`, 30, 254);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 14px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(data.fuelGal * data.mpg)} MI`, W - 30, 252);

  // Mini green/amber fuel bar
  drawRoundedRect(ctx, 30, 270, W - 60, 14, 7);
  ctx.fillStyle = '#0a1210';
  ctx.fill();
  const barW = Math.max(10, Math.round((W - 60) * clamp(data.fuelPct, 0, 1)));
  drawRoundedRect(ctx, 30, 270, barW, 14, 7);
  ctx.fillStyle = data.fuelPct < 0.18 ? '#ef4444' : (data.fuelPct < 0.35 ? '#f59e0b' : '#22c55e');
  ctx.fill();

  // Next Pit Stop Card
  const stop = getNextStopSummary(data.mile);
  drawRoundedRect(ctx, 16, 312, W - 32, 92, 16);
  ctx.fillStyle = '#241b12';
  ctx.fill();
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#fbbf24';
  ctx.font = '800 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`NEXT · ${stop.tag}`, 30, 334);

  ctx.fillStyle = '#fff7ed';
  ctx.font = '800 15px Arial, sans-serif';
  ctx.fillText(stop.name, 30, 358);

  ctx.fillStyle = '#4ade80';
  ctx.font = '900 20px monospace';
  ctx.fillText(stop.price, 30, 388);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 14px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(stop.dist > 0 ? `${stop.dist.toFixed(0)} MI` : 'ARRIVED', W - 30, 388);

  // Tap action cue
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TAP FOR LIVE FUEL STUDIO', W * 0.5, 428);
}

// ============================================================================
// Real Multi-Station Procedural WebAudio Radio Synthesizer (Zero External MP3s!)
// ============================================================================

const RADIO_STATIONS = [
  { index: 0, id: 'off', freq: 'OFF', title: '5.4L V8 RAW', shortName: 'V8 RAW', bpm: 0 },
  { index: 1, id: 'dead_jam', freq: '95.5 FM', title: 'DEAD DESERT JAM', shortName: 'DEAD JAM', bpm: 108 },
  { index: 2, id: 'outlaw', freq: '101.7 FM', title: 'WICKENBURG OUTLAW', shortName: 'OUTLAW', bpm: 116 },
  { index: 3, id: 'classic_rock', freq: '104.3 FM', title: 'I-10 CLASSIC ROCK', shortName: 'CLASSIC ROCK', bpm: 122 },
  { index: 4, id: 'sonoran_lofi', freq: '88.9 FM', title: 'SONORAN LO-FI', shortName: 'SONORAN LO-FI', bpm: 82 }
];

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createCabRadioSynth() {
  let ctx = null;
  let masterGain = null;
  let musicBus = null;
  let delayNode = null;
  let delayFeedback = null;
  let noiseBuffer = null;
  let softClipCurve = null;

  let currentIndex = 0;
  let volume = 0.38;
  let muted = false;
  let disposed = false;

  let schedulerTimer = null;
  let nextStepTime = 0;
  let stepIndex = 0;
  let staticTimer = 0;
  const eqBands = new Float32Array(12);

  function ensureAudioContext() {
    if (disposed) return false;
    if (typeof window === 'undefined') return false;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0.0001 : volume;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.16;

        musicBus = ctx.createGain();
        musicBus.gain.value = 1.0;

        // Warm subtle desert slapback echo bus
        delayNode = ctx.createDelay(0.6);
        delayNode.delayTime.value = 0.24;
        delayFeedback = ctx.createGain();
        delayFeedback.gain.value = 0.22;
        const delayFilter = ctx.createBiquadFilter();
        delayFilter.type = 'lowpass';
        delayFilter.frequency.value = 1900;
        const delayWet = ctx.createGain();
        delayWet.gain.value = 0.20;

        musicBus.connect(compressor);
        musicBus.connect(delayNode);
        delayNode.connect(delayFilter);
        delayFilter.connect(delayFeedback);
        delayFeedback.connect(delayNode);
        delayFilter.connect(delayWet);
        delayWet.connect(compressor);

        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        // Pre-build 1s white noise buffer for FM static bursts + snare/hats
        const len = Math.floor(ctx.sampleRate * 1.0);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) {
          ch[i] = Math.random() * 2 - 1;
        }

        // Warm tube-style overdrive waveshaper curve for Classic Rock
        softClipCurve = new Float32Array(256);
        for (let i = 0; i < 256; i++) {
          const x = (i * 2) / 255 - 1;
          softClipCurve[i] = Math.tanh(x * 3.2);
        }
      } catch (_err) {
        return false;
      }
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  function bumpEq(bandLow, bandHigh, energy) {
    for (let i = bandLow; i <= bandHigh; i++) {
      if (i >= 0 && i < 12) {
        eqBands[i] = Math.max(eqBands[i], clamp(energy, 0, 1));
      }
    }
  }

  function playStaticBurst(durationSec = 0.18) {
    staticTimer = durationSec;
    for (let i = 0; i < 12; i++) {
      eqBands[i] = 0.45 + ((i * 37) % 5) * 0.11;
    }
    if (!ensureAudioContext() || !ctx || !noiseBuffer || muted) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    bp.frequency.exponentialRampToValueAtTime(3400, now + durationSec * 0.55);
    bp.frequency.exponentialRampToValueAtTime(1600, now + durationSec);
    bp.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    src.start(now);
    src.stop(now + durationSec + 0.02);
  }

  // --- Shared Synth Voice Helpers ---
  function playBassNote(time, midi, dur, gainLvl = 0.24, bright = 520) {
    if (!ctx || !musicBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToHz(midi), time);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(bright, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainLvl, time + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(flt);
    flt.connect(g);
    g.connect(musicBus);
    osc.start(time);
    osc.stop(time + dur + 0.03);
    bumpEq(0, 3, gainLvl * 3.1);
  }

  function playPluck(time, midi, dur, gainLvl = 0.16, type = 'sawtooth', cutoff = 2100) {
    if (!ctx || !musicBus) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(midiToHz(midi), time);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(cutoff, time);
    flt.frequency.exponentialRampToValueAtTime(520, time + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainLvl, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(flt);
    flt.connect(g);
    g.connect(musicBus);
    osc.start(time);
    osc.stop(time + dur + 0.03);
    bumpEq(4, 9, gainLvl * 4.5);
  }

  function playKick(time, gainLvl = 0.28) {
    if (!ctx || !musicBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.12);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainLvl, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

    osc.connect(g);
    g.connect(musicBus);
    osc.start(time);
    osc.stop(time + 0.18);
    bumpEq(0, 2, gainLvl * 3.2);
  }

  function playSnareOrHat(time, isSnare, gainLvl = 0.12) {
    if (!ctx || !musicBus || !noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const flt = ctx.createBiquadFilter();
    flt.type = isSnare ? 'bandpass' : 'highpass';
    flt.frequency.setValueAtTime(isSnare ? 1900 : 6200, time);
    flt.Q.value = isSnare ? 0.9 : 0.7;

    const dur = isSnare ? 0.12 : 0.045;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainLvl, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(musicBus);
    src.start(time);
    src.stop(time + dur + 0.02);
    bumpEq(isSnare ? 5 : 9, 11, gainLvl * 5.2);
  }

  function playPowerChord(time, rootMidi, dur, gainLvl = 0.14) {
    if (!ctx || !musicBus || !softClipCurve) return;
    const shaper = ctx.createWaveShaper();
    shaper.curve = softClipCurve;

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1750, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainLvl, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    for (const offset of [0, 7, 12]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(rootMidi + offset), time);
      osc.detune.value = offset === 7 ? 5 : -4;
      osc.connect(shaper);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }

    shaper.connect(flt);
    flt.connect(g);
    g.connect(musicBus);
    bumpEq(3, 8, gainLvl * 5.5);
  }

  function playSlideSwell(time, fromMidi, toMidi, dur, gainLvl = 0.12) {
    if (!ctx || !musicBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToHz(fromMidi), time);
    osc.frequency.exponentialRampToValueAtTime(midiToHz(toMidi), time + dur * 0.35);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1400, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainLvl, time + dur * 0.28);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(flt);
    flt.connect(g);
    g.connect(musicBus);
    osc.start(time);
    osc.stop(time + dur + 0.04);
    bumpEq(5, 9, gainLvl * 5.0);
  }

  function playRhodesChord(time, midis, dur, gainLvl = 0.08) {
    if (!ctx || !musicBus) return;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainLvl, time + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1600, time);
    flt.connect(g);
    g.connect(musicBus);

    for (const m of midis) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToHz(m), time);
      osc.connect(flt);
      osc.start(time);
      osc.stop(time + dur + 0.04);

      // Gentle bell tine overtone
      const tine = ctx.createOscillator();
      tine.type = 'triangle';
      tine.frequency.setValueAtTime(midiToHz(m + 12), time);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(gainLvl * 0.25, time);
      tg.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
      tine.connect(tg);
      tg.connect(flt);
      tine.start(time);
      tine.stop(time + 0.16);
    }
    bumpEq(3, 8, gainLvl * 7.5);
  }

  // --- Per-Station 16th-Note Groove Sequencer ---
  function scheduleStep(stationIdx, s, time, stepDur) {
    const barStep = s % 16;
    const bar = Math.floor(s / 16) % 4;

    if (stationIdx === 1) {
      // 95.5 FM: DEAD DESERT JAM (Warm G Mixolydian jam + walking bass + bouncy guitar)
      const bassWalk = [
        43, 47, 50, 52, 53, 52, 50, 47, // G Mixolydian walk
        48, 52, 55, 52, 50, 48, 45, 43  // C -> D -> G turnaround
      ];
      if (barStep % 2 === 0) {
        const bIdx = (bar % 2) * 8 + (barStep / 2);
        playBassNote(time, bassWalk[bIdx], stepDur * 1.9, 0.22, 600);
      }
      const jamLine = [
        67, 0, 71, 74, 0, 72, 71, 69, 67, 0, 65, 67, 69, 0, 71, 0,
        72, 0, 76, 74, 0, 72, 71, 69, 67, 69, 71, 0, 74, 72, 71, 67
      ];
      const note = jamLine[(bar % 2) * 16 + barStep];
      if (note > 0) {
        playPluck(time, note, stepDur * 1.65, 0.13, 'triangle', 2600);
      }
      if (barStep === 0 || barStep === 8) {
        const chord = (bar % 2 === 0) ? [55, 59, 62, 65] : [57, 60, 64, 67];
        playRhodesChord(time, chord, stepDur * 7.5, 0.045);
      }
      if (barStep === 0 || barStep === 10) playKick(time, 0.20);
      if (barStep === 4 || barStep === 12) playSnareOrHat(time, true, 0.08);
      if (barStep % 2 === 1) playSnareOrHat(time, false, 0.045);
    } else if (stationIdx === 2) {
      // 101.7 FM: WICKENBURG OUTLAW (Boom-chicka country bass + twang + pedal steel slide!)
      const roots = [40, 40, 45, 47]; // E, E, A, B
      const root = roots[bar];
      if (barStep === 0 || barStep === 8) {
        playBassNote(time, root, stepDur * 3.2, 0.24, 480);
        playKick(time, 0.20);
      } else if (barStep === 4 || barStep === 12) {
        playBassNote(time, root + 7, stepDur * 3.0, 0.22, 480);
        playSnareOrHat(time, true, 0.10);
      }
      if (barStep % 4 === 2) playSnareOrHat(time, false, 0.055);

      const twangOffsets = [12, 16, 19, 21, 19, 16, 14, 16];
      if (barStep % 2 === 0 && (barStep !== 6)) {
        const n = root + 12 + twangOffsets[(barStep / 2) % twangOffsets.length];
        playPluck(time, n, stepDur * 1.3, 0.11, 'sawtooth', 2400);
      }
      if (barStep === 0) {
        playSlideSwell(time, root + 22, root + 24, stepDur * 10, 0.09);
        playSlideSwell(time, root + 26, root + 28, stepDur * 10, 0.075);
      }
    } else if (stationIdx === 3) {
      // 104.3 FM: I-10 CLASSIC ROCK (Driving highway power-chord riff + punchy backbeat!)
      const riffBars = [45, 43, 38, 40]; // A, G, D, E
      const r = riffBars[bar];
      if (barStep % 2 === 0) {
        playBassNote(time, r, stepDur * 1.6, 0.24, 680);
      }
      if (barStep === 0 || barStep === 3 || barStep === 6 || barStep === 10 || barStep === 12) {
        const chordRoot = (barStep === 12) ? r + 3 : r;
        playPowerChord(time, chordRoot + 12, stepDur * 2.5, 0.12);
      }
      if (barStep === 0 || barStep === 6 || barStep === 8) playKick(time, 0.28);
      if (barStep === 4 || barStep === 12) playSnareOrHat(time, true, 0.14);
      if (barStep % 2 === 0) playSnareOrHat(time, false, 0.05);
    } else if (stationIdx === 4) {
      // 88.9 FM: SONORAN LO-FI (Lush sunset Rhodes 7th chords + mellow desert chill!)
      const chords = [
        [53, 57, 60, 64, 67], // Fmaj9
        [52, 55, 59, 62, 64], // Em7
        [50, 53, 57, 60, 64], // Dm9
        [48, 52, 55, 59, 62]  // Cmaj9
      ];
      const bassNotes = [41, 40, 38, 36];
      if (barStep === 0) {
        playRhodesChord(time, chords[bar], stepDur * 13.5, 0.085);
        playBassNote(time, bassNotes[bar], stepDur * 9.0, 0.22, 360);
      }
      if (barStep === 10) {
        playRhodesChord(time, chords[bar].slice(1), stepDur * 5.0, 0.055);
        playBassNote(time, bassNotes[bar] + 7, stepDur * 4.5, 0.17, 360);
      }
      if (barStep === 0 || barStep === 9) playKick(time, 0.20);
      if (barStep === 4 || barStep === 12) playSnareOrHat(time, true, 0.065);
      if (barStep % 4 === 2) playSnareOrHat(time, false, 0.032);
    }
  }

  function runScheduler() {
    if (disposed || currentIndex === 0 || muted || !ctx || ctx.state !== 'running') return;
    const st = RADIO_STATIONS[currentIndex];
    const stepDur = (60 / st.bpm) / 4; // 16th note
    const lookahead = 0.12;

    if (nextStepTime < ctx.currentTime - 0.1) {
      nextStepTime = ctx.currentTime + 0.04;
    }
    while (nextStepTime < ctx.currentTime + lookahead) {
      scheduleStep(currentIndex, stepIndex, nextStepTime, stepDur);
      nextStepTime += stepDur;
      stepIndex = (stepIndex + 1) % 64;
    }
  }

  function startScheduler() {
    if (schedulerTimer !== null) return;
    if (typeof setInterval === 'function') {
      schedulerTimer = setInterval(runScheduler, 40);
    }
  }

  function stopScheduler() {
    if (schedulerTimer !== null) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  function setStation(idx) {
    const normalized = ((Math.floor(Number(idx) || 0) % RADIO_STATIONS.length) + RADIO_STATIONS.length) % RADIO_STATIONS.length;
    const changed = normalized !== currentIndex;
    currentIndex = normalized;

    if (currentIndex === 0) {
      if (changed) playStaticBurst(0.11);
      stopScheduler();
    } else {
      muted = false;
      ensureAudioContext();
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
      }
      playStaticBurst(0.18);
      if (ctx) {
        nextStepTime = ctx.currentTime + 0.16;
      }
      stepIndex = 0;
      startScheduler();
    }
    return getStation();
  }

  function nextStation() {
    return setStation((currentIndex + 1) % RADIO_STATIONS.length);
  }

  function prevStation() {
    return setStation((currentIndex - 1 + RADIO_STATIONS.length) % RADIO_STATIONS.length);
  }

  function toggleMute() {
    if (currentIndex === 0) {
      return setStation(1);
    }
    muted = !muted;
    if (!muted) {
      ensureAudioContext();
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
      }
      if (ctx) nextStepTime = ctx.currentTime + 0.05;
      startScheduler();
    } else {
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02);
      }
      stopScheduler();
    }
    return isPlaying();
  }

  function setVolume(v) {
    volume = clamp(Number(v) || 0, 0, 1);
    if (masterGain && ctx && !muted) {
      masterGain.gain.setTargetAtTime(Math.max(0.0001, volume), ctx.currentTime, 0.02);
    }
    return volume;
  }

  function isPlaying() {
    return currentIndex > 0 && !muted;
  }

  function getStation() {
    const st = RADIO_STATIONS[currentIndex];
    return {
      ...st,
      playing: isPlaying(),
      muted,
      volume
    };
  }

  function stepVisuals(dt, time) {
    staticTimer = Math.max(0, staticTimer - dt);
    const decay = Math.exp(-8.5 * dt);
    const active = isPlaying();
    for (let i = 0; i < 12; i++) {
      eqBands[i] *= decay;
      if (staticTimer > 0.01) {
        eqBands[i] = Math.max(eqBands[i], 0.3 + 0.55 * Math.abs(Math.sin(time * 42 + i * 2.1)));
      } else if (active) {
        // Gentle harmonic floor so EQ stays lively even in headless or between beats
        const st = RADIO_STATIONS[currentIndex];
        const beatPhase = time * (st.bpm / 60) * Math.PI * 2;
        const shape = Math.sin(beatPhase * (i < 4 ? 1 : 2) + i * 0.7) * 0.5 + 0.5;
        const bandWeight = 1 - Math.abs(i - 4.5) / 8.5;
        eqBands[i] = Math.max(eqBands[i], 0.14 + shape * bandWeight * 0.52);
      }
    }
    return {
      station: RADIO_STATIONS[currentIndex],
      playing: active,
      muted,
      volume,
      staticLevel: clamp(staticTimer / 0.18, 0, 1),
      eq: eqBands
    };
  }

  function dispose() {
    disposed = true;
    stopScheduler();
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
    }
    ctx = null;
  }

  return {
    stations: RADIO_STATIONS.map((s) => ({ ...s })),
    getStation,
    setStation,
    nextStation,
    prevStation,
    toggleMute,
    setVolume,
    isPlaying,
    _stepVisuals: stepVisuals,
    dispose
  };
}

// ============================================================================
// Main Factory: createCabInterior(THREE)
// ============================================================================

export function createCabInterior(THREE) {
  const group = new THREE.Group();
  group.name = 'F150CabInterior';

  const driverEyeLocal = new THREE.Vector3(0.42, 1.54, 0.14);

  // Exact head-glance presets (radians from forward +Z; negative yaw = RIGHT toward -X, positive pitch = UP)
  const lookPresets = {
    windshield: { yaw: 0, pitch: -0.08 },
    radio: { yaw: -0.49, pitch: -0.34 },
    map: { yaw: -1.18, pitch: -0.46 },
    plan: { yaw: -0.82, pitch: -0.52 },
    fuel_phone: { yaw: -0.22, pitch: -0.10 },
    visor_pass: { yaw: -0.04, pitch: 0.38 },
    glovebox: { yaw: -0.86, pitch: -0.34 },
    hood_latch: { yaw: 0.45, pitch: -0.65 }
  };

  const radio = createCabRadioSynth();

  // --- Shared AAA PBR Material Library (cached per THREE instance — never disposed here!) ---
  let pbrLib = null;
  try {
    pbrLib = createPBRMaterialLibrary(THREE);
  } catch {
    pbrLib = null;
  }
  const pbrDashTex = pbrLib?.textures?.darkGraphiteDash || null;
  const pbrBrushedSteel = pbrLib?.textures?.brushedSteel || null;
  const hasPhysical = 'MeshPhysicalMaterial' in THREE;

  // --- Shared Procedural PBR Textures ---
  const texDashGrain = createDashGrainTexture(THREE);
  const texSeatCloth = createSeatClothTextures(THREE);
  const texSteeringLeather = createStitchedLeatherRimTextures(THREE);
  const texConsoleLeather = createConsoleLeatheretteTextures(THREE);
  const texSpeakerGrille = createSpeakerGrilleTextures(THREE);
  const texWindshieldFrit = createWindshieldFritTexture(THREE);
  const texFordOval = createFordOvalTexture(THREE);
  const texAirFresh = createAirFreshenerTexture(THREE);
  const texRearMirror = createRearviewMirrorTexture(THREE);
  const texRoadAtlas = createRoadAtlasTexture(THREE);
  const texParkingPass = createParkingPassTexture(THREE);
  const texMiniPoster = createMiniPosterTexture(THREE);
  const texHotelCard = createHotelKeycardTexture(THREE);
  const texHoodLatch = createHoodLatchTexture(THREE);

  // Dynamic Canvases & Textures
  const gaugeCanvas = makeCanvas(1024, 384);
  const gaugeCtx = gaugeCanvas ? gaugeCanvas.getContext('2d') : null;
  const gaugeTex = finalizeTexture(THREE, gaugeCanvas, { srgb: true, anisotropy: 4 });

  const radioCanvas = makeCanvas(512, 192);
  const radioCtx = radioCanvas ? radioCanvas.getContext('2d') : null;
  const radioTex = finalizeTexture(THREE, radioCanvas, { srgb: true, anisotropy: 4 });

  const phoneCanvas = makeCanvas(256, 448);
  const phoneCtx = phoneCanvas ? phoneCanvas.getContext('2d') : null;
  const phoneTex = finalizeTexture(THREE, phoneCanvas, { srgb: true, anisotropy: 4 });

  const clipboardCanvas = createClipboardPaperCanvas();
  const clipboardCtx = clipboardCanvas ? clipboardCanvas.getContext('2d') : null;
  if (clipboardCtx) renderClipboardPaper(clipboardCtx, false);
  const clipboardTex = finalizeTexture(THREE, clipboardCanvas, { srgb: true, anisotropy: 4 });

  // --- Authentic 2009 Ford F-150 XL Interior PBR Materials (Real Tangent-Space Normal & Roughness Maps!) ---
  const dashPadMat = new THREE.MeshStandardMaterial({
    color: 0x26292f,
    map: texDashGrain,
    normalMap: pbrDashTex?.normalMap || null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: pbrDashTex?.roughnessMap || null,
    roughness: 0.84,
    metalness: 0.05
  });
  const lowerPlasticMat = new THREE.MeshStandardMaterial({
    color: 0x353940,
    map: texDashGrain,
    normalMap: pbrDashTex?.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: pbrDashTex?.roughnessMap || null,
    roughness: 0.80,
    metalness: 0.06
  });
  const stoneTrimMat = new THREE.MeshStandardMaterial({
    color: 0x72757a,
    normalMap: pbrDashTex?.normalMap || null,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.86,
    metalness: 0.04
  });
  const headlinerMat = new THREE.MeshStandardMaterial({
    color: 0x9fa19d,
    roughness: 0.94,
    metalness: 0.02
  });
  const satinSilverMat = new THREE.MeshStandardMaterial({
    color: 0xa2abb7,
    normalMap: pbrBrushedSteel?.normalMap || null,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughnessMap: pbrBrushedSteel?.roughnessMap || null,
    roughness: 0.32,
    metalness: 0.74
  });
  const chromeRingMat = new THREE.MeshStandardMaterial({
    color: 0xe2eaf4,
    roughness: 0.14,
    metalness: 0.92
  });
  const darkRubberMat = new THREE.MeshStandardMaterial({
    color: 0x191b1f,
    normalMap: pbrDashTex?.normalMap || null,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.90,
    metalness: 0.04
  });
  const steeringLeatherMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texSteeringLeather.map,
    normalMap: texSteeringLeather.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: texSteeringLeather.roughnessMap,
    roughness: 0.72,
    metalness: 0.06
  });
  const consoleLeatherMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texConsoleLeather.map,
    normalMap: texConsoleLeather.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: texConsoleLeather.roughnessMap,
    roughness: 0.76,
    metalness: 0.05
  });
  const seatClothMat = new THREE.MeshStandardMaterial({
    color: 0x5c606a,
    map: texSeatCloth.map,
    normalMap: texSeatCloth.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: texSeatCloth.roughnessMap,
    roughness: 0.92,
    metalness: 0.03
  });
  const seatBolsterMat = new THREE.MeshStandardMaterial({
    color: 0x3b3f47,
    map: texSeatCloth.map,
    normalMap: texSeatCloth.normalMap,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap: texSeatCloth.roughnessMap,
    roughness: 0.88,
    metalness: 0.04
  });
  const speakerGrilleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texSpeakerGrille.map,
    normalMap: texSpeakerGrille.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.78,
    metalness: 0.16
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x5a3420,
    normalMap: pbrDashTex?.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.60,
    metalness: 0.08
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc99c4a,
    roughness: 0.28,
    metalness: 0.82
  });
  const mirrorMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0xc0d2e4,
        map: texRearMirror,
        emissive: new THREE.Color(0x1b2b3a),
        emissiveMap: texRearMirror,
        emissiveIntensity: 0.36,
        roughness: 0.08,
        metalness: 0.62,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        reflectivity: 1.0
      })
    : new THREE.MeshStandardMaterial({
        color: 0xb6c8da,
        map: texRearMirror,
        emissive: new THREE.Color(0x1b2b3a),
        emissiveMap: texRearMirror,
        emissiveIntensity: 0.38,
        roughness: 0.12,
        metalness: 0.58
      });
  const clusterGlassMat = hasPhysical
    ? new THREE.MeshPhysicalMaterial({
        color: 0xf4fbff,
        roughness: 0.04,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        transparent: true,
        opacity: 0.06,
        depthWrite: false
      })
    : new THREE.MeshStandardMaterial({
        color: 0xf4fbff,
        roughness: 0.08,
        transparent: true,
        opacity: 0.05,
        depthWrite: false
      });
  const sunStripMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: texWindshieldFrit,
    roughness: 0.16,
    metalness: 0.08,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const switchBacklightMat = new THREE.MeshStandardMaterial({
    color: 0x38d9f0,
    emissive: new THREE.Color(0x28d6f0),
    emissiveIntensity: 0.75,
    roughness: 0.25
  });

  // Interactive Highlight Registry (each item gets dedicated hoverable emissive material clones!)
  const interactiveMeshes = [];
  const itemMaterials = new Map();
  const ITEM_META = {
    radio: { label: 'Tune 2009 Ford Radio', hoverColor: 0x22d3ee },
    map: { label: 'Grab 2D Southwest Road Atlas', hoverColor: 0xf59e0b },
    plan: { label: 'Open Road-Trip Clipboard Plan', hoverColor: 0xf97316 },
    fuel_phone: { label: 'Open Dash GPS & Fuel Studio', hoverColor: 0x34d399 },
    visor_pass: { label: 'Flip Visor · 8\'2" Parking Pass', hoverColor: 0x4ade80 },
    glovebox: { label: 'Open Glovebox · Hotels & Stay', hoverColor: 0x2dd4bf },
    hood_latch: { label: '🔧 Pull Hood Release · Inspect 5.4L V8', hoverColor: 0xf87171 }
  };

  function registerInteractive(mesh, itemId, labelOverride = null) {
    mesh.userData.cabItem = itemId;
    mesh.userData.cabLabel = labelOverride || (ITEM_META[itemId] ? ITEM_META[itemId].label : itemId);
    interactiveMeshes.push(mesh);

    if (mesh.material) {
      let arr = itemMaterials.get(itemId);
      if (!arr) {
        arr = [];
        itemMaterials.set(itemId, arr);
      }
      if (!arr.includes(mesh.material)) {
        arr.push(mesh.material);
      }
    }
    return mesh;
  }

  // Warm cab interior lighting: overhead dome + forward dash/glovebox bounce fill so glovebox, atlas & console read crisply!
  const domeLight = new THREE.PointLight(0xffe7c2, 0.55, 3.2, 1.5);
  domeLight.position.set(0.0, 1.80, 0.44);
  group.add(domeLight);

  const dashBounceLight = new THREE.PointLight(0xfff1dc, 0.62, 2.6, 1.4);
  dashBounceLight.position.set(-0.22, 1.46, 0.52);
  group.add(dashBounceLight);

  // ============================================================================
  // 1. ARCHITECTURAL SHELL (Floor, Firewall, Door Panels, Pillars, Headliner, Mirror)
  // ============================================================================
  const shellGroup = new THREE.Group();
  shellGroup.name = 'CabShell';
  group.add(shellGroup);

  // Molded dark XL vinyl floor pan & transmission hump
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.036, 1.56), darkRubberMat);
  floorPan.position.set(0, 0.625, 0.40);
  floorPan.receiveShadow = true;
  shellGroup.add(floorPan);

  const transTunnel = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 1.48), lowerPlasticMat);
  transTunnel.position.set(0, 0.69, 0.42);
  shellGroup.add(transTunnel);

  // Lower firewall / footwell bulkhead (stops at y = 1.06 so windshield stays 100% open!)
  const firewall = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.46, 0.06), darkRubberMat);
  firewall.position.set(0, 0.85, 1.15);
  shellGroup.add(firewall);

  // Driver gas & brake pedals
  const brakePedal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.025), darkRubberMat);
  brakePedal.position.set(0.36, 0.78, 1.04);
  brakePedal.rotation.x = -0.35;
  shellGroup.add(brakePedal);

  const gasPedal = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.12, 0.022), darkRubberMat);
  gasPedal.position.set(0.24, 0.76, 1.05);
  gasPedal.rotation.x = -0.42;
  shellGroup.add(gasPedal);

  // SuperCab Rear Bulkhead Trim (stops cleanly at y = 1.30 so rear window looks into the red pickup bed!)
  const rearBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.66, 0.05), lowerPlasticMat);
  rearBulkhead.position.set(0, 0.96, -0.34);
  shellGroup.add(rearBulkhead);

  // SuperCab Rear Bench Cushion & Backrest
  const rearSeatBench = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 0.34), seatClothMat);
  rearSeatBench.position.set(0, 0.86, -0.14);
  shellGroup.add(rearSeatBench);

  const rearSeatBack = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.46, 0.09), seatClothMat);
  rearSeatBack.position.set(0, 1.12, -0.29);
  rearSeatBack.rotation.x = 0.08;
  shellGroup.add(rearSeatBack);

  // Helper for compact static InstancedMeshes (keeps draw calls & mesh count ultra-lean for mobile 60 FPS!)
  const instDummy = new THREE.Object3D();
  function addInstancedSet(parent, geom, mat, transforms) {
    const inst = new THREE.InstancedMesh(geom, mat, transforms.length);
    for (let i = 0; i < transforms.length; i++) {
      const tr = transforms[i];
      instDummy.position.set(tr.pos[0], tr.pos[1], tr.pos[2]);
      if (tr.rot) instDummy.rotation.set(tr.rot[0], tr.rot[1], tr.rot[2]);
      else instDummy.rotation.set(0, 0, 0);
      if (tr.scale) instDummy.scale.set(tr.scale[0], tr.scale[1], tr.scale[2]);
      else instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      inst.setMatrixAt(i, instDummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  // Sculpted Left (+X Driver) & Right (-X Passenger) Interior Door Cards (Armrests, Switch Pods, Handles, Speakers!)
  addInstancedSet(shellGroup, new THREE.BoxGeometry(0.055, 0.63, 1.54), lowerPlasticMat, [
    { pos: [0.82, 0.945, 0.42] },
    { pos: [-0.82, 0.945, 0.42] }
  ]);
  // Contoured upper door bolster sills (pebbled dashPadMat)
  addInstancedSet(shellGroup, new THREE.BoxGeometry(0.09, 0.058, 1.14), dashPadMat, [
    { pos: [0.83, 1.265, 0.22] },
    { pos: [-0.83, 1.265, 0.22] }
  ]);
  addInstancedSet(shellGroup, new THREE.BoxGeometry(0.09, 0.052, 0.40), dashPadMat, [
    { pos: [0.83, 1.24, 0.98] },
    { pos: [-0.83, 1.24, 0.98] }
  ]);
  // Sculpted padded leatherette door armrests + recessed grab-pull pockets
  const armrestShape = createRoundedRectShape(THREE, 0.56, 0.058, 0.018);
  const armrestGeom = new THREE.ExtrudeGeometry(armrestShape, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  armrestGeom.rotateY(Math.PI / 2);
  addInstancedSet(shellGroup, armrestGeom, consoleLeatherMat, [
    { pos: [0.715, 1.032, 0.48] },
    { pos: [-0.790, 1.032, 0.48] }
  ]);
  // Window / mirror switch bezel plate + backlit ice-blue switch indicator dots
  addInstancedSet(shellGroup, new THREE.BoxGeometry(0.052, 0.012, 0.16), satinSilverMat, [
    { pos: [0.758, 1.072, 0.62], rot: [0.10, 0, 0] },
    { pos: [-0.758, 1.072, 0.62], rot: [0.10, 0, 0] }
  ]);
  addInstancedSet(shellGroup, new THREE.BoxGeometry(0.014, 0.006, 0.016), switchBacklightMat, [
    { pos: [0.755, 1.080, 0.65] },
    { pos: [0.755, 1.080, 0.61] },
    { pos: [-0.755, 1.080, 0.63] }
  ]);
  // Recessed interior chrome door release handles + dark backing cups
  addInstancedSet(shellGroup, new THREE.BoxGeometry(0.016, 0.068, 0.155), darkRubberMat, [
    { pos: [0.785, 1.142, 0.72] },
    { pos: [-0.785, 1.142, 0.72] }
  ]);
  addInstancedSet(shellGroup, new THREE.BoxGeometry(0.024, 0.028, 0.118), chromeRingMat, [
    { pos: [0.770, 1.144, 0.72] },
    { pos: [-0.770, 1.144, 0.72] }
  ]);
  // Lower door perforated acoustic speakers w/ satin surround trim rings + lower map pocket lip
  const speakerDiscGeom = new THREE.CylinderGeometry(0.072, 0.072, 0.014, 24);
  speakerDiscGeom.rotateZ(Math.PI / 2);
  addInstancedSet(shellGroup, speakerDiscGeom, speakerGrilleMat, [
    { pos: [0.786, 0.805, 0.84] },
    { pos: [-0.786, 0.805, 0.84] }
  ]);
  const speakerRingGeom = new THREE.TorusGeometry(0.074, 0.0055, 8, 24);
  speakerRingGeom.rotateY(Math.PI / 2);
  addInstancedSet(shellGroup, speakerRingGeom, satinSilverMat, [
    { pos: [0.780, 0.805, 0.84] },
    { pos: [-0.780, 0.805, 0.84] }
  ]);
  addInstancedSet(shellGroup, new THREE.BoxGeometry(0.042, 0.11, 0.44), lowerPlasticMat, [
    { pos: [0.776, 0.78, 0.44] },
    { pos: [-0.776, 0.78, 0.44] }
  ]);

  for (const side of [1, -1]) {
    // Sculpted Interior A-Pillar Trim (frames open windshield cleanly with zero exterior red double-pillar bleed!)
    shellGroup.add(createStrut(
      THREE,
      [side * 0.855, 1.245, 1.21],
      [side * 0.775, 1.885, 0.70],
      0.072,
      0.086,
      stoneTrimMat
    ));

    // Iconic 2009 F-150 A-Pillar Grab Assist Handle!
    shellGroup.add(createStrut(
      THREE,
      [side * 0.775, 1.38, 1.00],
      [side * 0.745, 1.66, 0.80],
      0.028,
      0.032,
      dashPadMat
    ));

    // Interior B-Pillar Trim (between front & SuperCab rear glass)
    shellGroup.add(createStrut(
      THREE,
      [side * 0.825, 1.25, 0.16],
      [side * 0.765, 1.88, 0.16],
      0.055,
      0.085,
      stoneTrimMat
    ));

    // Interior C-Pillar Trim
    shellGroup.add(createStrut(
      THREE,
      [side * 0.82, 1.26, -0.34],
      [side * 0.765, 1.88, -0.32],
      0.075,
      0.085,
      stoneTrimMat
    ));
  }

  // Soft Stone Headliner Roof (cleanly below exterior roof at y = 1.924)
  const headliner = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.036, 1.06), headlinerMat);
  headliner.position.set(0, 1.888, 0.17);
  shellGroup.add(headliner);

  const frontWindshieldHeader = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.05, 0.08), headlinerMat);
  frontWindshieldHeader.position.set(0, 1.865, 0.69);
  shellGroup.add(frontWindshieldHeader);

  // Overhead Dome Light / Sunglass Bin Console
  const overheadConsole = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.28), stoneTrimMat);
  overheadConsole.position.set(0, 1.855, 0.50);
  shellGroup.add(overheadConsole);

  // Subtle Top Windshield Ceramic Frit Dot-Matrix Visor Shade Band ONLY (Main windshield opening stays 100% OPEN & CLEAR!)
  const sunStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 0.13), sunStripMat);
  sunStrip.position.set(0, 1.812, 0.768);
  sunStrip.rotation.x = 0.74;
  sunStrip.rotation.y = Math.PI;
  shellGroup.add(sunStrip);

  // Subtle ceramic perimeter edge seal strips tucked flush against interior A-pillars (zero sightline block!)
  for (const side of [1, -1]) {
    shellGroup.add(createStrut(
      THREE,
      [side * 0.818, 1.265, 1.195],
      [side * 0.742, 1.855, 0.715],
      0.016,
      0.014,
      darkRubberMat
    ));
  }

  // Sculpted Auto-Dimming Rearview Mirror (windshield mount button + ball-joint stalk + beveled housing + clearcoat glass!)
  const mirrorButton = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.012, 12), darkRubberMat);
  mirrorButton.rotation.x = Math.PI * 0.5 - 0.74;
  mirrorButton.position.set(0, 1.832, 0.748);
  shellGroup.add(mirrorButton);

  const mirrorStalk = createStrut(THREE, [0, 1.832, 0.745], [0, 1.706, 0.742], 0.015, 0.018, darkRubberMat);
  shellGroup.add(mirrorStalk);

  const mirrorBallJoint = new THREE.Mesh(new THREE.SphereGeometry(0.015, 12, 10), darkRubberMat);
  mirrorBallJoint.position.set(0, 1.706, 0.746);
  shellGroup.add(mirrorBallJoint);

  // Tapered beveled automotive rearview mirror housing
  const rvShape = createRoundedRectShape(THREE, 0.214, 0.052, 0.016);
  const rvHousingGeom = new THREE.ExtrudeGeometry(rvShape, {
    depth: 0.020,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 3
  });
  const mirrorHousing = new THREE.Mesh(rvHousingGeom, darkRubberMat);
  mirrorHousing.position.set(0, 1.70, 0.730);
  shellGroup.add(mirrorHousing);

  // Auto-dimming clearcoat reflective face flush inside beveled bezel
  const mirrorFace = new THREE.Mesh(new THREE.PlaneGeometry(0.204, 0.045), mirrorMat);
  mirrorFace.position.set(0, 1.70, 0.7205);
  mirrorFace.rotation.y = Math.PI;
  shellGroup.add(mirrorFace);

  // Hanging Pine-Tree Desert Air Freshener Pivot (swings with steering G-force, FrontSide rotated PI to read "SONORAN PINE" right-side-up!)
  const freshenerPivot = new THREE.Group();
  freshenerPivot.position.set(0, 1.672, 0.74);
  shellGroup.add(freshenerPivot);

  const freshenerCord = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.062, 6), headlinerMat);
  freshenerCord.position.set(0, -0.031, 0);
  freshenerPivot.add(freshenerCord);

  const freshenerMat = new THREE.MeshStandardMaterial({
    map: texAirFresh,
    transparent: true,
    alphaTest: 0.25,
    roughness: 0.85,
    side: THREE.FrontSide
  });
  // Driver-facing front plane (rotated PI around Y so canvas reads left-to-right "SONORAN PINE"!)
  const freshenerCardFront = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.102), freshenerMat);
  freshenerCardFront.position.set(0, -0.105, -0.001);
  freshenerCardFront.rotation.y = Math.PI;
  freshenerPivot.add(freshenerCardFront);

  // Windshield-facing back plane
  const freshenerCardBack = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.102), freshenerMat);
  freshenerCardBack.position.set(0, -0.105, 0.001);
  freshenerPivot.add(freshenerCardBack);

  // ============================================================================
  // 2. SCULPTED 2009 12TH-GEN FORD F-150 DASHBOARD, CLUSTER, WHEEL & SHIFTER
  // ============================================================================
  const dashGroup = new THREE.Group();
  dashGroup.name = 'F150Dashboard';
  group.add(dashGroup);

  // Main Sculpted Anti-Glare Upper Dash Pad (sits cleanly BEHIND gauge/radio face at z = 0.94..1.24 so ZERO clipping!)
  const dashTopPad = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.048, 0.30), dashPadMat);
  dashTopPad.position.set(0, 1.326, 1.09);
  dashTopPad.receiveShadow = true;
  dashGroup.add(dashTopPad);

  // Sculpted Center-Stack & Passenger Upper Dash Brow (strictly above Radio LCD top y=1.31 & glovebox y=1.22!)
  const dashCenterBrow = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.030, 0.12), dashPadMat);
  dashCenterBrow.position.set(-0.30, 1.334, 0.90);
  dashGroup.add(dashCenterBrow);

  // Recessed Center Top Dash Storage Tray
  const dashTray = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.16), darkRubberMat);
  dashTray.position.set(0, 1.352, 1.02);
  dashGroup.add(dashTray);

  // Mid & Lower Dashboard Core (cleanly BELOW gauge cluster y <= 1.18 so gauges are 100% unobstructed!)
  const dashDriverBody = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.24), lowerPlasticMat);
  dashDriverBody.position.set(0.51, 1.085, 0.99);
  dashGroup.add(dashDriverBody);

  const dashKneeBolster = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.15, 0.14), lowerPlasticMat);
  dashKneeBolster.position.set(0.51, 0.95, 0.90);
  dashKneeBolster.rotation.x = 0.22;
  dashGroup.add(dashKneeBolster);

  const dashPassUpper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.095, 0.24), lowerPlasticMat);
  dashPassUpper.position.set(-0.52, 1.265, 1.01);
  dashGroup.add(dashPassUpper);

  // Sculpted Twin-Arch Contoured 2009 F-150 Instrument Cluster Binnacle Hood (arched ExtrudeGeometry cleanly ABOVE gaugeScreen!)
  const binnacleArchShape = new THREE.Shape();
  binnacleArchShape.moveTo(-0.228, -0.092);
  binnacleArchShape.lineTo(-0.228, 0.036);
  binnacleArchShape.quadraticCurveTo(-0.222, 0.095, -0.115, 0.100);
  binnacleArchShape.quadraticCurveTo(0, 0.092, 0.115, 0.100);
  binnacleArchShape.quadraticCurveTo(0.222, 0.095, 0.228, 0.036);
  binnacleArchShape.lineTo(0.228, -0.092);
  binnacleArchShape.lineTo(0.202, -0.092);
  binnacleArchShape.lineTo(0.202, 0.032);
  binnacleArchShape.quadraticCurveTo(0.198, 0.072, 0.115, 0.076);
  binnacleArchShape.quadraticCurveTo(0, 0.068, -0.115, 0.076);
  binnacleArchShape.quadraticCurveTo(-0.198, 0.072, -0.202, 0.032);
  binnacleArchShape.lineTo(-0.202, -0.092);
  binnacleArchShape.closePath();

  const binnacleGeom = new THREE.ExtrudeGeometry(binnacleArchShape, {
    depth: 0.155,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 20
  });
  const clusterHoodArch = new THREE.Mesh(binnacleGeom, dashPadMat);
  clusterHoodArch.position.set(0.425, 1.312, 0.822);
  clusterHoodArch.rotation.x = -0.04;
  dashGroup.add(clusterHoodArch);

  // Live Working 2009 F-150 Instrument Gauge Cluster Screen (100% UNOBSTRUCTED above steering wheel rim!)
  const gaugeBacking = new THREE.Mesh(new THREE.BoxGeometry(0.405, 0.158, 0.02), darkRubberMat);
  gaugeBacking.position.set(0.425, 1.302, 0.888);
  gaugeBacking.rotation.x = 0.16;
  dashGroup.add(gaugeBacking);

  const gaugeMat = new THREE.MeshStandardMaterial({
    map: gaugeTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: gaugeTex,
    emissiveIntensity: 0.88,
    roughness: 0.20,
    metalness: 0.06
  });
  const gaugeScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.392, 0.148), gaugeMat);
  gaugeScreen.position.set(0.425, 1.302, 0.865);
  gaugeScreen.rotation.y = Math.PI;
  gaugeScreen.rotation.x = -0.16; // Under XYZ Euler: Rx(-0.16) then Ry(PI) points normal (-Z, +Y) straight at driver eye!
  dashGroup.add(gaugeScreen);

  // REAL 3D Beveled Satin-Chrome Gauge Cluster Rings locked mathematically to the live Tach & Speedo pods!
  // Mounted as children of gaugeScreen so +Z protrudes straight toward the driver eye without clipping any numeral!
  const gaugeBezelPts = [
    new THREE.Vector2(0.0586, 0.000),
    new THREE.Vector2(0.0592, 0.011),
    new THREE.Vector2(0.0628, 0.013),
    new THREE.Vector2(0.0652, 0.008),
    new THREE.Vector2(0.0658, 0.000)
  ];
  const gaugeBezelGeom = new THREE.LatheGeometry(gaugeBezelPts, 36);
  gaugeBezelGeom.rotateX(Math.PI / 2);

  for (const gx of [-0.1202, 0.1202]) {
    const bezelRing = new THREE.Mesh(gaugeBezelGeom, chromeRingMat);
    bezelRing.position.set(gx, -0.0031, 0.001);
    gaugeScreen.add(bezelRing);
  }
  // Delicate brushed satin-chrome mini-gauge top brow rings + clear anti-glare lens pane
  const miniRingGeom = new THREE.TorusGeometry(0.0165, 0.0018, 8, 22);
  for (const [mx, my] of [[-0.0383, 0.0385], [0.0, 0.0424], [0.0383, 0.0385]]) {
    const miniRing = new THREE.Mesh(miniRingGeom, satinSilverMat);
    miniRing.position.set(mx, my, 0.0025);
    gaugeScreen.add(miniRing);
  }
  const clusterCoverGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.396, 0.150), clusterGlassMat);
  clusterCoverGlass.position.set(0, 0, 0.0155);
  gaugeScreen.add(clusterCoverGlass);

  // Iconic 2009 F-150 Beveled Brushed Satin-Silver Center Stack Rails (framing Radio & HVAC!)
  const centerStackCore = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.39, 0.22), lowerPlasticMat);
  centerStackCore.position.set(0, 1.125, 0.975);
  dashGroup.add(centerStackCore);

  const stackRailShape = createRoundedRectShape(THREE, 0.036, 0.382, 0.010);
  const stackRailGeom = new THREE.ExtrudeGeometry(stackRailShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 3
  });
  addInstancedSet(dashGroup, stackRailGeom, satinSilverMat, [
    { pos: [0.196, 1.125, 0.836], rot: [-0.04, 0, 0] },
    { pos: [-0.196, 1.125, 0.836], rot: [-0.04, 0, 0] }
  ]);

  // 4 Iconic Multi-Element Chrome-Bezel Round 2009 F-150 HVAC Air Vents w/ Individual Directional Louver Blades!
  const ventBezelPts = [
    new THREE.Vector2(0.032, 0.016),
    new THREE.Vector2(0.033, -0.006),
    new THREE.Vector2(0.039, -0.011),
    new THREE.Vector2(0.045, -0.007),
    new THREE.Vector2(0.046, 0.012)
  ];
  const ventBezelGeom = new THREE.LatheGeometry(ventBezelPts, 28);
  ventBezelGeom.rotateX(Math.PI / 2);

  const ventCoreGeom = new THREE.CylinderGeometry(0.032, 0.032, 0.024, 20);
  ventCoreGeom.rotateX(Math.PI / 2);

  const ventPositions = [
    [0.245, 1.185, 0.856],
    [-0.248, 1.185, 0.856],
    [0.72, 1.225, 0.892],
    [-0.72, 1.225, 0.892]
  ];
  addInstancedSet(dashGroup, ventBezelGeom, chromeRingMat, ventPositions.map((p) => ({ pos: p })));
  addInstancedSet(dashGroup, ventCoreGeom, darkRubberMat, ventPositions.map((p) => ({ pos: [p[0], p[1], p[2] + 0.016] })));

  // 4 horizontal angled louver blades + center vertical vane + satin directional thumb-tab per vent (3 batched draw calls!)
  const louverTransforms = [];
  const vaneTransforms = [];
  const tabTransforms = [];
  for (const p of ventPositions) {
    for (const [ly, lw] of [[-0.020, 0.046], [-0.007, 0.060], [0.007, 0.060], [0.020, 0.046]]) {
      louverTransforms.push({ pos: [p[0], p[1] + ly, p[2] - 0.001], rot: [0.22, 0, 0], scale: [lw / 0.060, 1, 1] });
    }
    vaneTransforms.push({ pos: [p[0], p[1], p[2] + 0.004] });
    tabTransforms.push({ pos: [p[0], p[1] + 0.007, p[2] - 0.007] });
  }
  addInstancedSet(dashGroup, new THREE.BoxGeometry(0.060, 0.0032, 0.014), lowerPlasticMat, louverTransforms);
  addInstancedSet(dashGroup, new THREE.BoxGeometry(0.0038, 0.056, 0.012), darkRubberMat, vaneTransforms);
  addInstancedSet(dashGroup, new THREE.BoxGeometry(0.012, 0.007, 0.009), satinSilverMat, tabTransforms);

  // Lower HVAC Climate Control Cluster (3 tactile knurled rotary dials w/ chrome bezels + 4x4 rotary switch!)
  const hvacFace = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.115, 0.03), darkRubberMat);
  hvacFace.position.set(0, 1.005, 0.862);
  dashGroup.add(hvacFace);

  const dialCenters = [
    { pos: [-0.102, 1.005, 0.838], scale: 1.0, tickRot: -0.45 },
    { pos: [0, 1.005, 0.838], scale: 1.06, tickRot: 0.15 },
    { pos: [0.102, 1.005, 0.838], scale: 1.0, tickRot: 0.55 },
    { pos: [0.248, 1.095, 0.855], scale: 0.82, tickRot: -0.35 } // Authentic 2009 F-150 4x4 Selector (2H / 4H / 4L)
  ];
  const hvacKnobBodyGeom = new THREE.CylinderGeometry(0.0195, 0.0225, 0.024, 24);
  hvacKnobBodyGeom.rotateX(Math.PI / 2);
  const hvacKnobRingGeom = new THREE.TorusGeometry(0.022, 0.0032, 8, 24);
  const hvacKnobTickGeom = new THREE.BoxGeometry(0.0036, 0.014, 0.004);

  addInstancedSet(dashGroup, hvacKnobBodyGeom, dashPadMat, dialCenters.map((d) => ({
    pos: d.pos, scale: [d.scale, d.scale, 1]
  })));
  addInstancedSet(dashGroup, hvacKnobRingGeom, chromeRingMat, dialCenters.map((d) => ({
    pos: [d.pos[0], d.pos[1], d.pos[2] - 0.009], scale: [d.scale, d.scale, 1]
  })));
  addInstancedSet(dashGroup, hvacKnobTickGeom, switchBacklightMat, dialCenters.map((d) => ({
    pos: [d.pos[0] + Math.sin(d.tickRot) * 0.009 * d.scale, d.pos[1] + Math.cos(d.tickRot) * 0.009 * d.scale, d.pos[2] - 0.0125],
    rot: [0, 0, -d.tickRot],
    scale: [d.scale, d.scale, 1]
  })));

  // Steering Column Shroud, Multifunction Stalk & Animated Column Gear Shifter (P/R/N/D!)
  const columnShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.28, 18), dashPadMat);
  columnShroud.rotation.x = Math.PI * 0.5 - 0.34;
  columnShroud.position.set(0.42, 1.095, 0.71);
  dashGroup.add(columnShroud);

  // Left Turn-Signal Stalk
  const signalStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.010, 0.135, 10), darkRubberMat);
  signalStalk.rotation.z = Math.PI * 0.5 - 0.18;
  signalStalk.position.set(0.525, 1.135, 0.66);
  dashGroup.add(signalStalk);

  // Right Column Gear Shifter Pivot (rotates visibly between P, R, N, D!)
  const shifterPivot = new THREE.Group();
  shifterPivot.position.set(0.36, 1.125, 0.67);
  dashGroup.add(shifterPivot);

  const shifterArm = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.010, 0.175, 10), darkRubberMat);
  shifterArm.rotation.z = -Math.PI * 0.5 + 0.32;
  shifterArm.position.set(-0.08, 0.032, -0.01);
  shifterPivot.add(shifterArm);

  const shifterHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0135, 0.068, 14), steeringLeatherMat);
  shifterHandle.rotation.z = -Math.PI * 0.5 + 0.32;
  shifterHandle.position.set(-0.165, 0.06, -0.015);
  shifterPivot.add(shifterHandle);

  const towHaulTip = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.012, 12), chromeRingMat);
  towHaulTip.rotation.z = -Math.PI * 0.5 + 0.32;
  towHaulTip.position.set(-0.198, 0.072, -0.017);
  shifterPivot.add(towHaulTip);

  // Animated Stitched-Leather 4-Spoke 2009 F-150 Steering Wheel w/ Satin-Silver Spokes!
  const steeringTiltGroup = new THREE.Group();
  steeringTiltGroup.position.set(0.42, 1.145, 0.555);
  steeringTiltGroup.rotation.x = 0.36;
  dashGroup.add(steeringTiltGroup);

  const steeringSpinGroup = new THREE.Group();
  steeringTiltGroup.add(steeringSpinGroup);

  // Hand-stitched pebbled leather steering wheel rim (normalMap + roughnessMap!)
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.019, 18, 48), steeringLeatherMat);
  steeringSpinGroup.add(wheelRim);

  // Sculpted ergonomic 10-and-2 upper rim thumb bolsters
  const thumbBolsterGeom = new THREE.SphereGeometry(0.0205, 12, 10);
  for (const side of [1, -1]) {
    const ang = side > 0 ? 0.52 : Math.PI - 0.52;
    const thumbPad = new THREE.Mesh(thumbBolsterGeom, steeringLeatherMat);
    thumbPad.scale.set(1.0, 1.45, 0.92);
    thumbPad.position.set(Math.cos(ang) * 0.162, Math.sin(ang) * 0.162, -0.002);
    thumbPad.rotation.z = ang - Math.PI * 0.5;
    steeringSpinGroup.add(thumbPad);
  }

  // Sculpted 4 Spokes w/ Brushed Satin-Silver Metallic Trim Bezels & Tactile Cruise/Audio Switch Pods!
  const spokeHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.312, 0.042, 0.022), dashPadMat);
  spokeHoriz.position.set(0, 0.004, 0.008);
  steeringSpinGroup.add(spokeHoriz);

  for (const side of [1, -1]) {
    // Brushed satin-silver horizontal spoke inlay plate framing tactile switches
    const silverHorizTrim = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.036, 0.014), satinSilverMat);
    silverHorizTrim.position.set(side * 0.106, 0.005, -0.005);
    steeringSpinGroup.add(silverHorizTrim);

    // Tactile dark cruise-control (left) / SYNC-audio (right) button pads on silver spoke
    const switchFace = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.024, 0.008), darkRubberMat);
    switchFace.position.set(side * 0.104, 0.005, -0.012);
    steeringSpinGroup.add(switchFace);

    // Angled lower spoke core + sculpted brushed satin-silver accent strip!
    const lowerSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.136, 0.020), dashPadMat);
    lowerSpoke.position.set(side * 0.050, -0.088, 0.008);
    lowerSpoke.rotation.z = side * 0.34;
    steeringSpinGroup.add(lowerSpoke);

    const silverLowerTrim = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.118, 0.012), satinSilverMat);
    silverLowerTrim.position.set(side * 0.050, -0.088, -0.003);
    silverLowerTrim.rotation.z = side * 0.34;
    steeringSpinGroup.add(silverLowerTrim);
  }

  // Beveled Center Airbag Horn Pad + Chrome Oval Ring + Crisp Ford Blue Oval Emblem
  const hornPadPts = [
    new THREE.Vector2(0.001, -0.020),
    new THREE.Vector2(0.068, -0.020),
    new THREE.Vector2(0.080, -0.013),
    new THREE.Vector2(0.086, 0.002),
    new THREE.Vector2(0.088, 0.018)
  ];
  const hornPadGeom = new THREE.LatheGeometry(hornPadPts, 28);
  hornPadGeom.rotateX(Math.PI * 0.5);
  const hornPad = new THREE.Mesh(hornPadGeom, dashPadMat);
  hornPad.position.set(0, 0.002, -0.004);
  steeringSpinGroup.add(hornPad);

  const wheelOvalRingGeom = new THREE.TorusGeometry(0.038, 0.0032, 8, 24);
  wheelOvalRingGeom.scale(1.12, 0.48, 0.85);
  const wheelOvalRing = new THREE.Mesh(wheelOvalRingGeom, chromeRingMat);
  wheelOvalRing.position.set(0, 0.004, -0.0255);
  steeringSpinGroup.add(wheelOvalRing);

  const wheelOvalMat = new THREE.MeshStandardMaterial({
    map: texFordOval,
    transparent: true,
    roughness: 0.18,
    metalness: 0.52
  });
  const wheelOval = new THREE.Mesh(new THREE.PlaneGeometry(0.082, 0.038), wheelOvalMat);
  wheelOval.position.set(0, 0.004, -0.0275);
  wheelOval.rotation.y = Math.PI;
  steeringSpinGroup.add(wheelOval);

  // ============================================================================
  // 3. CONTOURED WOVEN-CLOTH BUCKET SEATS, STITCHED CONSOLE LID & ICED COFFEE CUP
  // ============================================================================
  const seatsGroup = new THREE.Group();
  seatsGroup.name = 'SeatsAndConsole';
  group.add(seatsGroup);

  // Contoured bucket seat cushions (center woven cloth insert + raised sculpted thigh bolsters!)
  // Keeps exact cushion top plane (y ≈ 0.95) so Road Atlas on passenger seat rests cleanly w/ zero clip!
  addInstancedSet(seatsGroup, new THREE.BoxGeometry(0.36, 0.135, 0.50), seatClothMat, [
    { pos: [0.44, 0.878, 0.40], rot: [-0.05, 0, 0] },
    { pos: [-0.44, 0.878, 0.40], rot: [-0.05, 0, 0] }
  ]);
  const thighBolsterGeom = new THREE.BoxGeometry(0.095, 0.155, 0.49);
  addInstancedSet(seatsGroup, thighBolsterGeom, seatBolsterMat, [
    { pos: [0.645, 0.892, 0.40], rot: [-0.05, 0, 0.14] },
    { pos: [0.235, 0.892, 0.40], rot: [-0.05, 0, -0.14] },
    { pos: [-0.235, 0.892, 0.40], rot: [-0.05, 0, 0.14] },
    { pos: [-0.645, 0.892, 0.40], rot: [-0.05, 0, -0.14] }
  ]);

  // Contoured bucket seat backrests (woven twill center + angled lateral torso bolsters!)
  addInstancedSet(seatsGroup, new THREE.BoxGeometry(0.35, 0.58, 0.125), seatClothMat, [
    { pos: [0.44, 1.22, 0.13], rot: [-0.18, 0, 0] },
    { pos: [-0.44, 1.22, 0.13], rot: [-0.18, 0, 0] }
  ]);
  const torsoBolsterGeom = new THREE.BoxGeometry(0.095, 0.55, 0.148);
  addInstancedSet(seatsGroup, torsoBolsterGeom, seatBolsterMat, [
    { pos: [0.635, 1.215, 0.155], rot: [-0.18, -0.18, 0] },
    { pos: [0.245, 1.215, 0.155], rot: [-0.18, 0.18, 0] },
    { pos: [-0.245, 1.215, 0.155], rot: [-0.18, -0.18, 0] },
    { pos: [-0.635, 1.215, 0.155], rot: [-0.18, 0.18, 0] }
  ]);

  // Beveled contoured headrests + twin brushed-chrome headrest guide posts!
  const headrestShape = createRoundedRectShape(THREE, 0.22, 0.15, 0.036);
  const headrestGeom = new THREE.ExtrudeGeometry(headrestShape, {
    depth: 0.088,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 3
  });
  headrestGeom.translate(0, 0, -0.044);
  addInstancedSet(seatsGroup, headrestGeom, seatBolsterMat, [
    { pos: [0.44, 1.60, 0.06], rot: [-0.06, 0, 0] },
    { pos: [-0.44, 1.60, 0.06], rot: [-0.06, 0, 0] }
  ]);
  const headrestPostGeom = new THREE.CylinderGeometry(0.006, 0.006, 0.075, 8);
  addInstancedSet(seatsGroup, headrestPostGeom, chromeRingMat, [
    { pos: [0.385, 1.505, 0.078], rot: [-0.12, 0, 0] },
    { pos: [0.495, 1.505, 0.078], rot: [-0.12, 0, 0] },
    { pos: [-0.385, 1.505, 0.078], rot: [-0.12, 0, 0] },
    { pos: [-0.495, 1.505, 0.078], rot: [-0.12, 0, 0] }
  ]);

  // Center Fold-Down Console / French-Stitched Beveled Armrest Lid + Chrome-Rimmed Twin Cupholders + Iced Coffee Cup
  const consoleBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.62), lowerPlasticMat);
  consoleBase.position.set(0, 0.86, 0.42);
  seatsGroup.add(consoleBase);

  const consoleLidShape = createRoundedRectShape(THREE, 0.285, 0.395, 0.032);
  const consoleLidGeom = new THREE.ExtrudeGeometry(consoleLidShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3
  });
  consoleLidGeom.rotateX(-Math.PI / 2); // Shape X -> X, Shape Y -> +Z, Depth -> +Y
  const consoleLid = new THREE.Mesh(consoleLidGeom, consoleLeatherMat);
  consoleLid.position.set(0, 0.974, 0.34);
  consoleLid.receiveShadow = true;
  seatsGroup.add(consoleLid);

  const consoleLatch = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.016, 0.014), satinSilverMat);
  consoleLatch.position.set(0, 0.992, 0.556);
  seatsGroup.add(consoleLatch);

  // Forward cupholder tray w/ twin chrome-bezel cupholder wells
  const cupTray = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.04, 0.22), darkRubberMat);
  cupTray.position.set(0, 0.99, 0.64);
  seatsGroup.add(cupTray);

  const cupRingGeom = new THREE.TorusGeometry(0.043, 0.004, 8, 22);
  cupRingGeom.rotateX(Math.PI / 2);
  addInstancedSet(seatsGroup, cupRingGeom, satinSilverMat, [
    { pos: [0.075, 1.012, 0.65] },
    { pos: [-0.075, 1.012, 0.65] }
  ]);

  // Iced Coffee Cup sitting in passenger-side front cupholder!
  const coffeeCupMat = new THREE.MeshStandardMaterial({
    color: 0xb67b4b,
    roughness: 0.25,
    metalness: 0.04
  });
  const coffeeLidMat = new THREE.MeshStandardMaterial({
    color: 0xf4f6f8,
    roughness: 0.35
  });
  const coffeeStrawMat = new THREE.MeshStandardMaterial({
    color: 0x168049,
    roughness: 0.4
  });
  const coffeeCup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.125, 16), coffeeCupMat);
  coffeeCup.position.set(-0.075, 1.065, 0.65);
  seatsGroup.add(coffeeCup);

  const coffeeLid = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.014, 16), coffeeLidMat);
  coffeeLid.position.set(-0.075, 1.132, 0.65);
  seatsGroup.add(coffeeLid);

  const coffeeStraw = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.085, 8), coffeeStrawMat);
  coffeeStraw.position.set(-0.075, 1.168, 0.65);
  coffeeStraw.rotation.z = 0.14;
  seatsGroup.add(coffeeStraw);

  // ============================================================================
  // 4. SEVEN (7) INTERACTIVE CLICKABLE 3D DIEGETIC CAB PROPS!
  // ============================================================================

  // ---- PROP 1: 'radio' — 2009 Ford AM/FM/CD/SIRIUS Center-Stack Stereo ----
  // Positioned cleanly below dashCenterBrow (y=1.32) & in front of dashTopPad (z=0.94) so 100% of LCD & EQ bars are unobstructed!
  const radioGroup = new THREE.Group();
  radioGroup.position.set(0.0, 1.195, 0.848);
  group.add(radioGroup);

  const radioFaceMat = new THREE.MeshStandardMaterial({
    color: 0x1e2127,
    roughness: 0.52,
    metalness: 0.24
  });
  const radioFace = new THREE.Mesh(new THREE.BoxGeometry(0.345, 0.215, 0.036), radioFaceMat);
  registerInteractive(radioFace, 'radio', '2009 Ford Stereo · Tune Radio');
  radioGroup.add(radioFace);

  // Dynamic Live Equalizer + Frequency LCD (separated 0.022m proud of center face!)
  const radioLcdMat = new THREE.MeshStandardMaterial({
    map: radioTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: radioTex,
    emissiveIntensity: 0.90,
    roughness: 0.16,
    metalness: 0.10
  });
  const radioLcd = new THREE.Mesh(new THREE.PlaneGeometry(0.292, 0.112), radioLcdMat);
  radioLcd.position.set(0, 0.040, -0.022);
  radioLcd.rotation.y = Math.PI;
  registerInteractive(radioLcd, 'radio', '2009 Ford Stereo · Click to Tune');
  radioGroup.add(radioLcd);

  // Tactile Volume/Power Knob (+X) & Tune Knob (-X) w/ brushed steel texture & chrome outer bezel rings!
  const cdSlotBezel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.008), satinSilverMat);
  cdSlotBezel.position.set(0, -0.025, -0.020);
  radioGroup.add(cdSlotBezel);
  const cdSlotDark = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.005, 0.004), darkRubberMat);
  cdSlotDark.position.set(0, -0.025, -0.0235);
  radioGroup.add(cdSlotDark);

  const radioKnobMat = new THREE.MeshStandardMaterial({
    color: 0x9aa5b4,
    normalMap: pbrBrushedSteel?.normalMap || null,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: pbrBrushedSteel?.roughnessMap || null,
    roughness: 0.26,
    metalness: 0.78
  });
  const radioKnobGeom = new THREE.CylinderGeometry(0.0175, 0.021, 0.025, 22);
  radioKnobGeom.rotateX(Math.PI / 2);
  const radioKnobRingGeom = new THREE.TorusGeometry(0.0195, 0.0026, 8, 22);

  const volKnob = new THREE.Mesh(radioKnobGeom, radioKnobMat);
  volKnob.position.set(0.145, -0.056, -0.026);
  volKnob.userData.cabAction = 'radio_toggle';
  registerInteractive(volKnob, 'radio', 'Radio Power / Volume');
  radioGroup.add(volKnob);

  const volRing = new THREE.Mesh(radioKnobRingGeom, chromeRingMat);
  volRing.position.set(0, 0, -0.011);
  volKnob.add(volRing);

  const tuneKnob = new THREE.Mesh(radioKnobGeom, radioKnobMat);
  tuneKnob.position.set(-0.145, -0.056, -0.026);
  tuneKnob.userData.cabAction = 'radio_next';
  registerInteractive(tuneKnob, 'radio', 'Tune Next FM Station');
  radioGroup.add(tuneKnob);

  const tuneRing = new THREE.Mesh(radioKnobRingGeom, chromeRingMat);
  tuneRing.position.set(0, 0, -0.011);
  tuneKnob.add(tuneRing);

  // 5 Glowing Physical Preset Buttons [1..5]
  const radioPresetMeshes = [];
  const presetBtnGeom = new THREE.BoxGeometry(0.038, 0.022, 0.016);
  for (let i = 0; i < 5; i++) {
    const btnMat = new THREE.MeshStandardMaterial({
      color: 0x26323c,
      emissive: new THREE.Color(0x1bdbf5),
      emissiveIntensity: i === 0 ? 0.55 : 0.12,
      roughness: 0.35,
      metalness: 0.3
    });
    const btn = new THREE.Mesh(presetBtnGeom, btnMat);
    btn.position.set(0.092 - i * 0.046, -0.056, -0.024);
    btn.userData.cabAction = 'radio_next';
    btn.userData.radioPreset = i;
    registerInteractive(btn, 'radio', `Radio Preset ${i + 1} · ${RADIO_STATIONS[i].freq}`);
    radioGroup.add(btn);
    radioPresetMeshes.push(btn);
  }

  // ---- PROP 2: 'map' — Unfolded Southwest Road Atlas on Passenger Seat ----
  // Note: BoxGeometry +Y face has u=0 at -X and v=1 at -Z; YXZ Euler w/ y = Math.PI - 0.55 orients
  // canvas TOP (+V) away from driver and LEFT->RIGHT (+U) reading naturally from driverEyeLocal!
  const mapPivot = new THREE.Group();
  const mapBasePos = new THREE.Vector3(-0.44, 1.02, 0.42);
  const mapBaseRot = new THREE.Euler(0.32, Math.PI - 0.62, 0.0, 'YXZ');
  mapPivot.position.copy(mapBasePos);
  mapPivot.rotation.copy(mapBaseRot);
  group.add(mapPivot);

  const atlasStackMat = new THREE.MeshStandardMaterial({
    color: 0xdccdb0,
    roughness: 0.88,
    metalness: 0.02
  });
  const atlasCoverMat = new THREE.MeshStandardMaterial({
    map: texRoadAtlas,
    roughness: 0.68,
    metalness: 0.04
  });
  const atlasBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.022, 0.31),
    [atlasStackMat, atlasStackMat, atlasCoverMat, atlasStackMat, atlasStackMat, atlasStackMat]
  );
  atlasBody.castShadow = true;
  atlasBody.receiveShadow = true;
  registerInteractive(atlasBody, 'map', 'Grab 2D Southwest Road Atlas');
  mapPivot.add(atlasBody);

  // ---- PROP 3: 'plan' — Leather Road-Trip Clipboard ("WED–MON PLAN") on Center Console ----
  const planPivot = new THREE.Group();
  const planBasePos = new THREE.Vector3(-0.04, 1.135, 0.52);
  const planBaseRot = new THREE.Euler(0.46, Math.PI - 0.52, 0.0, 'YXZ');
  planPivot.position.copy(planBasePos);
  planPivot.rotation.copy(planBaseRot);
  group.add(planPivot);

  const clipboardBoardMat = leatherMat.clone();
  const clipboardBoard = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.018, 0.31), clipboardBoardMat);
  clipboardBoard.castShadow = true;
  registerInteractive(clipboardBoard, 'plan', 'Open Trip Clipboard (Wed–Mon Plan)');
  planPivot.add(clipboardBoard);

  // Crisp ruled cream paper sheet cleanly separated by 0.016m above board center
  const clipboardPaperMat = new THREE.MeshStandardMaterial({
    map: clipboardTex,
    roughness: 0.78,
    metalness: 0.02
  });
  const clipboardSheet = new THREE.Mesh(
    new THREE.BoxGeometry(0.202, 0.012, 0.268),
    [atlasStackMat, atlasStackMat, clipboardPaperMat, atlasStackMat, atlasStackMat, atlasStackMat]
  );
  clipboardSheet.position.set(0, 0.016, 0.008);
  registerInteractive(clipboardSheet, 'plan', 'Open Trip Clipboard (Wed–Mon Plan)');
  planPivot.add(clipboardSheet);

  // Brushed brass spring clip at top edge (local -Z = world +Z top of clipboard!)
  const brassClipMat = brassMat.clone();
  const brassClip = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.022, 0.032), brassClipMat);
  brassClip.position.set(0, 0.024, -0.128);
  registerInteractive(brassClip, 'plan', 'Open Trip Clipboard (Wed–Mon Plan)');
  planPivot.add(brassClip);

  // ---- PROP 4: 'fuel_phone' — Dash Vent-Mounted iPhone GPS & Fuel Computer ----
  // Framed 100% cleanly inside narrow iPhone portrait FOV (68 deg) while 100% clear of the gauge cluster & Radio LCD!
  const phonePivot = new THREE.Group();
  const phoneBasePos = new THREE.Vector3(0.248, 1.462, 0.915);
  // Rx(+0.10) tilts -Z face gently UP toward driver eye; Ry(-0.22) turns -Z face LEFT (+X) toward driver!
  const phoneBaseRot = new THREE.Euler(0.10, -0.22, 0, 'YXZ');
  phonePivot.position.copy(phoneBasePos);
  phonePivot.rotation.copy(phoneBaseRot);
  group.add(phonePivot);

  // Vent mount arm anchoring cleanly down to dash
  const phoneArm = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.10, 10), darkRubberMat);
  phoneArm.position.set(0, -0.082, 0.022);
  phoneArm.rotation.x = 0.25;
  phonePivot.add(phoneArm);

  // Sleek dark aluminum iPhone chassis
  const phoneBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    roughness: 0.28,
    metalness: 0.78
  });
  const phoneChassis = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.146, 0.014), phoneBodyMat);
  registerInteractive(phoneChassis, 'fuel_phone', 'Open Dash GPS & Fuel Studio');
  phonePivot.add(phoneChassis);

  // Live glowing Fuel & Speed screen on -Z face
  const phoneScreenMat = new THREE.MeshStandardMaterial({
    map: phoneTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: phoneTex,
    emissiveIntensity: 0.82,
    roughness: 0.16,
    metalness: 0.08
  });
  const phoneScreen = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.134, 0.008), [
    phoneBodyMat, phoneBodyMat, phoneBodyMat, phoneBodyMat, phoneBodyMat, phoneScreenMat
  ]);
  phoneScreen.position.set(0, 0, -0.008);
  registerInteractive(phoneScreen, 'fuel_phone', 'Open Dash GPS & Fuel Studio');
  phonePivot.add(phoneScreen);

  // ---- PROP 5: 'visor_pass' — Overhead Driver Sun Visor + 4-Day Parking Pass + Mini WPA Poster ----
  const visorHinge = new THREE.Group();
  visorHinge.position.set(0.36, 1.872, 0.67);
  // Tucked cleanly against upper header when stowed (-1.00 rad) for panoramic sky view; flips down to -0.18 rad on click!
  const VISOR_CLOSED_RX = -1.00;
  const VISOR_OPEN_RX = -0.18;
  visorHinge.rotation.x = VISOR_CLOSED_RX;
  group.add(visorHinge);

  const visorClothMat = new THREE.MeshStandardMaterial({
    color: 0x8f908c,
    roughness: 0.92,
    metalness: 0.02
  });
  const visorBlade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.165, 0.020), visorClothMat);
  visorBlade.position.set(0, -0.088, 0);
  registerInteractive(visorBlade, 'visor_pass', 'Flip Visor · Central Station 8\'2" Pass');
  visorHinge.add(visorBlade);

  const visorStrap = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.018, 0.024), darkRubberMat);
  visorStrap.position.set(0, -0.088, -0.004);
  visorHinge.add(visorStrap);

  const passCardMat = new THREE.MeshStandardMaterial({
    map: texParkingPass,
    roughness: 0.45,
    metalness: 0.04
  });
  const passCard = new THREE.Mesh(
    new THREE.BoxGeometry(0.20, 0.118, 0.008),
    [atlasStackMat, atlasStackMat, atlasStackMat, atlasStackMat, atlasStackMat, passCardMat]
  );
  passCard.position.set(0.072, -0.095, -0.016);
  passCard.rotation.z = -0.05;
  registerInteractive(passCard, 'visor_pass', 'Booked Central Station 8\'2" Parking Pass');
  visorHinge.add(passCard);

  const posterCardMat = new THREE.MeshStandardMaterial({
    map: texMiniPoster,
    roughness: 0.52,
    metalness: 0.04
  });
  const posterCard = new THREE.Mesh(
    new THREE.BoxGeometry(0.095, 0.128, 0.008),
    [atlasStackMat, atlasStackMat, atlasStackMat, atlasStackMat, atlasStackMat, posterCardMat]
  );
  posterCard.position.set(-0.11, -0.098, -0.016);
  posterCard.rotation.z = 0.08;
  registerInteractive(posterCard, 'visor_pass', 'Flip Visor · Parking Pass & WPA Poster');
  visorHinge.add(posterCard);

  // ---- PROP 6: 'glovebox' — Passenger-Side Hinged Glovebox ("HOTELS & STAY") ----
  const gloveboxGroup = new THREE.Group();
  gloveboxGroup.position.set(-0.48, 1.095, 0.875);
  group.add(gloveboxGroup);

  const gloveBin = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.19, 0.22), darkRubberMat);
  gloveBin.position.set(0, 0.01, 0.11);
  gloveboxGroup.add(gloveBin);

  // Turquoise Sonesta Keycard & Hotels Travel Folder positioned cleanly at glovebox center (x=-0.46 world, 100% clear of center bolster & dash lip!)
  const hotelCardMat = new THREE.MeshStandardMaterial({
    map: texHotelCard,
    emissive: new THREE.Color(0x0d7377),
    emissiveMap: texHotelCard,
    emissiveIntensity: 0.18,
    roughness: 0.34,
    metalness: 0.10
  });
  const hotelCardPivot = new THREE.Group();
  hotelCardPivot.position.set(0.02, 0.148, -0.024);
  gloveboxGroup.add(hotelCardPivot);

  const hotelCardMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.185, 0.115, 0.010),
    [satinSilverMat, satinSilverMat, hotelCardMat, hotelCardMat, hotelCardMat, hotelCardMat]
  );
  hotelCardMesh.rotation.set(0.24, -0.34, -0.04, 'YXZ');
  registerInteractive(hotelCardMesh, 'glovebox', 'Open Glovebox · Hotels & Stay');
  hotelCardPivot.add(hotelCardMesh);

  // Hinged Molded Glovebox Door (pivots smoothly open from bottom hinge!)
  const gloveDoorHinge = new THREE.Group();
  gloveDoorHinge.position.set(0, -0.095, -0.016);
  gloveboxGroup.add(gloveDoorHinge);

  const gloveDoorMat = new THREE.MeshStandardMaterial({
    color: 0x3f434a,
    map: texDashGrain,
    normalMap: pbrDashTex?.normalMap || null,
    normalScale: new THREE.Vector2(0.60, 0.60),
    roughnessMap: pbrDashTex?.roughnessMap || null,
    roughness: 0.78,
    metalness: 0.06
  });
  const gloveDoor = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.20, 0.028), gloveDoorMat);
  gloveDoor.position.set(0, 0.10, 0);
  registerInteractive(gloveDoor, 'glovebox', 'Open Glovebox · Hotels & Stay');
  gloveDoorHinge.add(gloveDoor);

  const gloveLatchMat = satinSilverMat.clone();
  const gloveLatch = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.028, 0.018), gloveLatchMat);
  gloveLatch.position.set(0.06, 0.168, -0.018);
  registerInteractive(gloveLatch, 'glovebox', 'Open Glovebox · Hotels & Stay');
  gloveDoorHinge.add(gloveLatch);

  // ---- PROP 7: 'hood_latch' — Lower-Left Under-Dash Hood Release Lever (Inspect 5.4L V8!) ----
  const hoodLatchGroup = new THREE.Group();
  const hoodLatchBasePos = new THREE.Vector3(0.76, 0.94, 0.84);
  hoodLatchGroup.position.copy(hoodLatchBasePos);
  hoodLatchGroup.rotation.set(0.18, 0.36, 0, 'YXZ');
  group.add(hoodLatchGroup);

  // Recessed kick-panel housing bracket
  const hoodBracket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.072, 0.030), darkRubberMat);
  hoodBracket.position.set(0, 0, 0.022);
  hoodLatchGroup.add(hoodBracket);

  // Tactile pullable red-accented T-handle w/ crisp HOOD 5.4L V8 face graphic!
  const hoodPullPivot = new THREE.Group();
  hoodLatchGroup.add(hoodPullPivot);

  const hoodHandleMat = new THREE.MeshStandardMaterial({
    color: 0x242830,
    roughness: 0.48,
    metalness: 0.25
  });
  const hoodLabelMat = new THREE.MeshStandardMaterial({
    map: texHoodLatch,
    roughness: 0.38,
    metalness: 0.18
  });
  const hoodHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.102, 0.056, 0.022),
    [hoodHandleMat, hoodHandleMat, hoodHandleMat, hoodHandleMat, hoodHandleMat, hoodLabelMat]
  );
  registerInteractive(hoodHandle, 'hood_latch', '🔧 Pull Hood Release · Inspect 5.4L V8');
  hoodPullPivot.add(hoodHandle);

  // ============================================================================
  // 5. INTERACTION, HOVER GLOW, SPRING ANIMATIONS & LIVE 15 Hz UPDATE LOOP
  // ============================================================================

  let hoveredId = null;
  const hoverLevel = {
    radio: 0,
    map: 0,
    plan: 0,
    fuel_phone: 0,
    visor_pass: 0,
    glovebox: 0,
    hood_latch: 0
  };

  // Tactile spring / impulse animation state for each interactive prop
  const animState = {
    radioPulse: 0,
    radioKnobAngle: 0,
    mapGrab: 0,
    planGrab: 0,
    phoneTap: 0,
    visorOpen: false,
    visorAngle: VISOR_CLOSED_RX,
    gloveOpen: false,
    gloveAngle: 0,
    hoodPull: 0
  };

  function setHoveredItem(id) {
    hoveredId = id && ITEM_META[id] ? id : null;
  }

  function triggerItemAnim(id) {
    if (id === 'radio' || id === 'radio_next' || id === 'radio_toggle') {
      animState.radioPulse = 1.0;
      animState.radioKnobAngle += id === 'radio_toggle' ? 0.55 : 0.9;
    } else if (id === 'map') {
      animState.mapGrab = 1.0;
    } else if (id === 'plan') {
      animState.planGrab = 1.0;
    } else if (id === 'fuel_phone') {
      animState.phoneTap = 1.0;
    } else if (id === 'visor_pass') {
      animState.visorOpen = !animState.visorOpen;
    } else if (id === 'glovebox') {
      animState.gloveOpen = !animState.gloveOpen;
    } else if (id === 'hood_latch') {
      animState.hoodPull = 1.0;
    }
  }

  function getInteractiveMeshes() {
    return interactiveMeshes;
  }

  // Smooth internal physics / display state
  let simTime = 0;
  let gaugeAccum = 1; // force initial paint on first update
  let radioAccum = 1;
  let phoneAccum = 1;
  let smoothSteer = 0;
  let smoothSpeed = 0;
  let smoothRpmK = 0.78;
  let smoothShifter = 0;
  let freshenerAngle = 0;
  let freshenerVel = 0;
  let lastOilChecked = false;

  // Initial render of dynamic displays so Frame 1 looks crisp even before first update()
  if (gaugeCtx) {
    renderGaugeCluster(gaugeCtx, {
      speedMph: 0,
      rpmK: 0.78,
      fuelPct: 0.5,
      fuelGal: 18,
      mpg: 14,
      mile: 0,
      gear: 'P',
      compassText: 'E 096°',
      oilChecked: false,
      isNight: false,
      time: 0
    });
    if (gaugeTex) gaugeTex.needsUpdate = true;
  }
  if (radioCtx) {
    renderRadioLcd(radioCtx, radio._stepVisuals(0.016, 0), 0);
    if (radioTex) radioTex.needsUpdate = true;
  }
  if (phoneCtx) {
    renderFuelPhone(phoneCtx, { speedMph: 0, mile: 0, fuelGal: 18, fuelPct: 0.5, mpg: 14 });
    if (phoneTex) phoneTex.needsUpdate = true;
  }

  function formatCompass(headingDeg) {
    const h = ((Math.round(headingDeg) % 360) + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardinal = dirs[Math.round(h / 45) % 8];
    return `${cardinal} ${String(h).padStart(3, '0')}°`;
  }

  function update(dt, state = {}) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.06);
    simTime += safeDt;

    const rawSpeed = Number.isFinite(state.speedMph) ? state.speedMph : 0;
    const absSpeed = Math.abs(rawSpeed);
    const reversing = Boolean(state.reversing || rawSpeed < -0.5);
    const steerTarget = clamp(Number.isFinite(state.steerAngle) ? state.steerAngle : 0, -0.6, 0.6);
    const throttle = clamp(Number.isFinite(state.throttle) ? state.throttle : 0, 0, 1);
    const mile = Number.isFinite(state.mile) ? Math.max(0, state.mile) : 0;
    const tankCap = Number.isFinite(state.tankCap) && state.tankCap > 1 ? state.tankCap : 36;
    const fuelGal = Number.isFinite(state.fuelGal) ? clamp(state.fuelGal, 0, tankCap) : tankCap * 0.5;
    const fuelPct = Number.isFinite(state.fuelPct) ? clamp(state.fuelPct, 0, 1) : clamp(fuelGal / tankCap, 0, 1);
    const mpg = Number.isFinite(state.mpg) && state.mpg > 1 ? state.mpg : 14;
    const isNight = Boolean(state.isNight);
    const oilChecked = Boolean(state.oilChecked ?? state.checklistDone);
    const headingDeg = Number.isFinite(state.headingDeg)
      ? state.headingDeg
      : (Number.isFinite(state.heading) ? state.heading : 96 + Math.sin(mile * 0.04) * 14);

    // 1. Smooth Steering Wheel Rotation (-steerAngle * 6.5 rad so turning left turns top of wheel toward +X!)
    smoothSteer = lerp(smoothSteer, steerTarget, dampFactor(13, safeDt));
    steeringSpinGroup.rotation.z = -smoothSteer * 6.5;

    // 2. Column Gear Shifter Angle (P / R / N / D)
    let gear = 'P';
    let targetShifter = 0.24; // Park (upward)
    if (reversing) {
      gear = 'R';
      targetShifter = 0.08;
    } else if (absSpeed > 0.6 || throttle > 0.08) {
      gear = 'D';
      targetShifter = -0.22; // Drive (downward)
    } else if (state.mode === 'drive' || state.mode === 'cruise') {
      gear = 'D';
      targetShifter = -0.22;
    }
    smoothShifter = lerp(smoothShifter, targetShifter, dampFactor(10, safeDt));
    shifterPivot.rotation.x = smoothShifter;

    // 3. Hanging Desert Pine-Tree Air Freshener Pendulum Physics (sways with steering G-force + road bumps!)
    const latForce = -smoothSteer * clamp(absSpeed / 22, 0.25, 2.2) * 1.15;
    const roadJitter = Math.sin(simTime * 6.4) * 0.03 * clamp(absSpeed / 35, 0.1, 1.2);
    const targetFreshener = clamp(latForce + roadJitter, -0.58, 0.58);
    freshenerVel += ((targetFreshener - freshenerAngle) * 26 - freshenerVel * 4.2) * safeDt;
    freshenerAngle = clamp(freshenerAngle + freshenerVel * safeDt, -0.68, 0.68);
    freshenerPivot.rotation.z = freshenerAngle;
    freshenerPivot.rotation.x = Math.sin(simTime * 3.1) * 0.04 * clamp(absSpeed / 40, 0.1, 1);

    // 4. Smooth Engine RPM Model (6-speed auto shifts for authentic 5.4L V8 tach sweep!)
    smoothSpeed = lerp(smoothSpeed, absSpeed, dampFactor(10, safeDt));
    let targetRpm = 0.72 + throttle * 0.85;
    if (smoothSpeed > 1) {
      const gearSpeed = smoothSpeed < 16 ? smoothSpeed / 16
        : smoothSpeed < 30 ? (smoothSpeed - 12) / 18
        : smoothSpeed < 46 ? (smoothSpeed - 24) / 22
        : smoothSpeed < 64 ? (smoothSpeed - 38) / 26
        : (smoothSpeed - 46) / 48;
      targetRpm = clamp(1.15 + gearSpeed * 2.55 + throttle * 1.35, 0.75, 5.4);
    }
    smoothRpmK = lerp(smoothRpmK, targetRpm, dampFactor(7, safeDt));

    // 5. Night/Day Cab Ambience & Emissive Adaptation
    domeLight.intensity = isNight ? 0.78 : 0.52;
    dashBounceLight.intensity = isNight ? 0.72 : 0.58;
    gaugeMat.emissiveIntensity = isNight ? 1.10 : 0.84;
    radioLcdMat.emissiveIntensity = isNight ? 1.10 : 0.90;
    phoneScreenMat.emissiveIntensity = isNight ? 0.98 : 0.82;

    // 6. Interactive Hover Glow & Physical Spring Animations
    for (const key of Object.keys(hoverLevel)) {
      const tgt = hoveredId === key ? 1 : 0;
      hoverLevel[key] = lerp(hoverLevel[key], tgt, dampFactor(14, safeDt));
      const mats = itemMaterials.get(key);
      if (mats) {
        const col = ITEM_META[key].hoverColor;
        const h = hoverLevel[key];
        for (const m of mats) {
          if (m === radioLcdMat || m === phoneScreenMat || m === gaugeMat) continue;
          if (m.emissive) {
            m.emissive.setHex(col);
            m.emissiveIntensity = h * 0.28;
          }
        }
      }
    }

    // Map lift-and-tilt grab animation
    animState.mapGrab = Math.max(0, animState.mapGrab - safeDt * 1.85);
    const mapLift = Math.sin(animState.mapGrab * Math.PI) * 0.14 + hoverLevel.map * 0.022;
    mapPivot.position.set(mapBasePos.x + mapLift * 0.35, mapBasePos.y + mapLift, mapBasePos.z);
    mapPivot.rotation.set(
      mapBaseRot.x + mapLift * 0.65,
      mapBaseRot.y - mapLift * 0.35,
      mapBaseRot.z,
      'YXZ'
    );

    // Clipboard lift-and-angle grab animation
    animState.planGrab = Math.max(0, animState.planGrab - safeDt * 1.9);
    const planLift = Math.sin(animState.planGrab * Math.PI) * 0.12 + hoverLevel.plan * 0.018;
    planPivot.position.set(planBasePos.x + planLift * 0.25, planBasePos.y + planLift, planBasePos.z);
    planPivot.rotation.set(planBaseRot.x + planLift * 0.65, planBaseRot.y, planBaseRot.z, 'YXZ');

    // Phone tap bounce
    animState.phoneTap = Math.max(0, animState.phoneTap - safeDt * 3.5);
    const phonePress = Math.sin(animState.phoneTap * Math.PI) * 0.012;
    phonePivot.position.set(phoneBasePos.x, phoneBasePos.y + hoverLevel.fuel_phone * 0.008, phoneBasePos.z + phonePress);

    // Radio knob twist + button press animation + active preset button LED glow
    animState.radioPulse = Math.max(0, animState.radioPulse - safeDt * 4.2);
    tuneKnob.rotation.z = lerp(tuneKnob.rotation.z, animState.radioKnobAngle, dampFactor(16, safeDt));
    const activeStIdx = radio.getStation().index;
    for (let i = 0; i < radioPresetMeshes.length; i++) {
      const btn = radioPresetMeshes[i];
      const isAct = i === activeStIdx;
      const pressZ = isAct ? Math.sin(animState.radioPulse * Math.PI) * 0.006 : 0;
      btn.position.z = -0.024 + pressZ;
      if (btn.material && btn.material.emissive) {
        btn.material.emissive.setHex(isAct ? 0x38e8ff : (hoveredId === 'radio' ? 0x22d3ee : 0x104a5a));
        btn.material.emissiveIntensity = isAct ? 0.72 : (0.14 + hoverLevel.radio * 0.22);
      }
    }

    // Sun Visor smooth spring flip down / back up!
    const targetVisorRx = animState.visorOpen ? VISOR_OPEN_RX : (VISOR_CLOSED_RX + hoverLevel.visor_pass * 0.14);
    animState.visorAngle = lerp(animState.visorAngle, targetVisorRx, dampFactor(9, safeDt));
    visorHinge.rotation.x = animState.visorAngle;

    // Passenger Glovebox smooth door swing open + keycard slide!
    const targetGloveRx = animState.gloveOpen ? -0.78 : (-hoverLevel.glovebox * 0.08);
    animState.gloveAngle = lerp(animState.gloveAngle, targetGloveRx, dampFactor(9, safeDt));
    gloveDoorHinge.rotation.x = animState.gloveAngle;
    hotelCardPivot.position.z = lerp(
      hotelCardPivot.position.z,
      animState.gloveOpen ? -0.062 : (-0.022 - hoverLevel.glovebox * 0.012),
      dampFactor(9, safeDt)
    );

    // Hood release latch physical pull-out animation!
    animState.hoodPull = Math.max(0, animState.hoodPull - safeDt * 2.4);
    const hoodPullDist = Math.sin(animState.hoodPull * Math.PI) * 0.045 + hoverLevel.hood_latch * 0.010;
    hoodPullPivot.position.z = -hoodPullDist;
    hoodPullPivot.rotation.x = -hoodPullDist * 4.5;

    // Update clipboard paper checkmark dynamically if oilChecked state toggles!
    if (oilChecked !== lastOilChecked) {
      lastOilChecked = oilChecked;
      if (clipboardCtx) {
        renderClipboardPaper(clipboardCtx, oilChecked);
        if (clipboardTex) clipboardTex.needsUpdate = true;
      }
    }

    // 7. Throttled Dynamic CanvasTexture Redraws (~15 Hz Gauges & Radio LCD, ~8 Hz Fuel Phone)
    const radioVis = radio._stepVisuals(safeDt, simTime);

    gaugeAccum += safeDt;
    if (gaugeAccum >= 0.066) {
      gaugeAccum = 0;
      if (gaugeCtx) {
        renderGaugeCluster(gaugeCtx, {
          speedMph: smoothSpeed,
          rpmK: smoothRpmK,
          fuelPct,
          fuelGal,
          mpg,
          mile,
          gear,
          compassText: formatCompass(headingDeg),
          oilChecked,
          isNight,
          time: simTime
        });
        if (gaugeTex) gaugeTex.needsUpdate = true;
      }
    }

    radioAccum += safeDt;
    if (radioAccum >= 0.066) {
      radioAccum = 0;
      if (radioCtx) {
        renderRadioLcd(radioCtx, radioVis, simTime);
        if (radioTex) radioTex.needsUpdate = true;
      }
    }

    phoneAccum += safeDt;
    if (phoneAccum >= 0.125) {
      phoneAccum = 0;
      if (phoneCtx) {
        renderFuelPhone(phoneCtx, {
          speedMph: smoothSpeed,
          mile,
          fuelGal,
          fuelPct,
          mpg
        });
        if (phoneTex) phoneTex.needsUpdate = true;
      }
    }
  }

  function dispose() {
    radio.dispose();
    // Dispose ONLY cab-owned textures (never shared cached textures owned by pbr-materials.js!)
    const textures = [
      texDashGrain,
      texSeatCloth.map, texSeatCloth.normalMap, texSeatCloth.roughnessMap,
      texSteeringLeather.map, texSteeringLeather.normalMap, texSteeringLeather.roughnessMap,
      texConsoleLeather.map, texConsoleLeather.normalMap, texConsoleLeather.roughnessMap,
      texSpeakerGrille.map, texSpeakerGrille.normalMap,
      texWindshieldFrit,
      texFordOval, texAirFresh, texRearMirror, texRoadAtlas,
      texParkingPass, texMiniPoster, texHotelCard, texHoodLatch,
      gaugeTex, radioTex, phoneTex, clipboardTex
    ];
    for (const t of textures) {
      if (t && typeof t.dispose === 'function') t.dispose();
    }
    const disposedGeoms = new Set();
    const disposedMats = new Set();
    group.traverse((obj) => {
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
    group,
    driverEyeLocal,
    lookPresets,
    getInteractiveMeshes,
    setHoveredItem,
    triggerItemAnim,
    update,
    radio,
    dispose
  };
}

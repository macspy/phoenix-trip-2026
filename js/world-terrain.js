// site/js/world-terrain.js
// 406.2-mile LA -> Phoenix Continuous 3D Southwest Desert World (Three.js 0.170.0 ESM)
// Warm vintage WPA Southwest poster aesthetic · Locked 60 FPS via InstancedMesh & custom shaders

const TOTAL_MILES = 406.2;
const ROAD_WIDTH = 14;

const STOPS = [
  { id: 'start', mile: 0, label: 'Studio City Launch', price: null, kind: 'start' },
  {
    id: 'burbank',
    mile: 7.5,
    label: 'Costco #677 Burbank',
    price: 4.839,
    kind: 'gas',
    buy36: 11.0,
    buy26: 11.0,
    note: 'Splash 11–12 gal only! Opens 5:30 AM PT.'
  },
  {
    id: 'palmdesert',
    mile: 128.8,
    label: 'Costco #441 Palm Desert',
    price: 4.159,
    kind: 'gas',
    buy36: 9.2,
    buy26: 9.2,
    note: 'Cheapest CA Reg 87 (-30¢ vs Fontana) + restrooms!'
  },
  {
    id: 'boxcanyon',
    mile: 158.0,
    label: 'Box Canyon Rd — CLOSED',
    price: null,
    kind: 'hazard',
    note: 'Cyclone Rachel flood closure — stay on I-10!'
  },
  {
    id: 'border',
    mile: 240.6,
    label: 'Colorado River · AZ State Line',
    price: 3.269,
    kind: 'landmark',
    note: 'Welcome to Arizona! Instant -$1.70+ tax cliff ahead.'
  },
  {
    id: 'quartzsite',
    mile: 257.2,
    label: "Love's #286 Quartzsite (Exit 17)",
    price: 3.099,
    kind: 'gas_crown',
    buy36: 32.0,
    buy26: 22.0,
    note: 'FILL 100% FULL! Pure Reg 87 — skip Pilot [E15]!'
  },
  {
    id: 'wickenburg',
    mile: 349.8,
    label: 'Historic Wickenburg (US-60)',
    price: null,
    kind: 'scenic',
    note: 'Wide-open Sonoran saguaro country (+$4.38 vs I-10). Coffee stop only!'
  },
  {
    id: 'phoenix',
    mile: 406.2,
    label: 'Phoenix Venues & Basecamp',
    price: null,
    kind: 'finish',
    note: 'Central Station 8\'2" (BOOKED) · PCC · Sonesta · Rally III!'
  }
];

// Deterministic fast PRNG so terrain, cacti & rocks look curated and repeatable
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Smooth 2D value noise for desert dunes, strata, canyons and mesas
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

function fbm2D(x, z, octaves = 3) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2D(x * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return v / norm;
}

function ridgedNoise2D(x, z) {
  const n = noise2D(x, z);
  const r = 1 - Math.abs(n * 2 - 1);
  return r * r;
}

// Self-contained BufferGeometry merger (zero external addons dependency)
function mergeGeometries(THREE, geometries) {
  const nonIndexed = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  let hasUv = true;
  let hasNormal = true;
  let hasColor = false;

  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    totalVerts += pos.count;
    if (!g.getAttribute('uv')) hasUv = false;
    if (!g.getAttribute('normal')) hasNormal = false;
    if (g.getAttribute('color')) hasColor = true;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = hasNormal ? new Float32Array(totalVerts * 3) : null;
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;
  const colors = hasColor ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    const count = pos.count;
    positions.set(pos.array, offset * 3);

    if (normals) {
      const n = g.getAttribute('normal');
      normals.set(n.array, offset * 3);
    }
    if (uvs) {
      const u = g.getAttribute('uv');
      uvs.set(u.array, offset * 2);
    }
    if (colors) {
      const c = g.getAttribute('color');
      if (c) {
        colors.set(c.array, offset * 3);
      } else {
        for (let i = 0; i < count * 3; i++) {
          colors[offset * 3 + i] = 1;
        }
      }
    }
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (normals) {
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  } else {
    merged.computeVertexNormals();
  }
  if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

function makeCanvasTexture(THREE, width, height, drawFn, options = {}) {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([220, 200, 175, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (options.repeatX || options.repeatY) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeatX || 1, options.repeatY || 1);
  }
  tex.anisotropy = options.anisotropy || 4;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// PROCEDURAL TEXTURES (Highway Asphalt, Desert Grain, Crisp Signage, Windows)
// ============================================================================

function createAsphaltTexture(THREE) {
  return makeCanvasTexture(
    THREE,
    512,
    512,
    (ctx, w, h) => {
      // Warm weathered Southwest charcoal asphalt (matching WPA poster)
      ctx.fillStyle = '#3f3a37';
      ctx.fillRect(0, 0, w, h);

      // Sandy desert shoulder edges (left & right 6% of ribbon)
      const leftGrad = ctx.createLinearGradient(0, 0, w * 0.08, 0);
      leftGrad.addColorStop(0, '#c68a58');
      leftGrad.addColorStop(0.55, '#7c5d46');
      leftGrad.addColorStop(1, 'rgba(63,58,55,0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, w * 0.08, h);

      const rightGrad = ctx.createLinearGradient(w, 0, w * 0.92, 0);
      rightGrad.addColorStop(0, '#c68a58');
      rightGrad.addColorStop(0.55, '#7c5d46');
      rightGrad.addColorStop(1, 'rgba(63,58,55,0)');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(w * 0.92, 0, w * 0.08, h);

      // Subtle darker worn tire ruts in both lanes
      ctx.fillStyle = 'rgba(26, 23, 21, 0.24)';
      ctx.fillRect(w * 0.21, 0, w * 0.09, h);
      ctx.fillRect(w * 0.35, 0, w * 0.08, h);
      ctx.fillRect(w * 0.57, 0, w * 0.08, h);
      ctx.fillRect(w * 0.70, 0, w * 0.09, h);

      // Mineral aggregate asphalt grain
      const rand = mulberry32(90210);
      for (let i = 0; i < 6500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const bright = rand() > 0.5 ? 210 : 35;
        const alpha = 0.04 + rand() * 0.09;
        ctx.fillStyle = `rgba(${bright},${bright - 8},${bright - 16},${alpha.toFixed(3)})`;
        ctx.fillRect(x, y, 1.5, 1.5);
      }

      // Subtle weathered tar patches
      ctx.strokeStyle = 'rgba(24, 21, 19, 0.32)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        const sy = rand() * h;
        ctx.moveTo(w * 0.14 + rand() * w * 0.72, sy);
        ctx.lineTo(w * 0.14 + rand() * w * 0.72, sy + 24 + rand() * 50);
        ctx.stroke();
      }

      // Crisp bone-white highway edge lines
      ctx.fillStyle = '#f3ede0';
      ctx.fillRect(w * 0.095, 0, w * 0.022, h);
      ctx.fillRect(w * 0.883, 0, w * 0.022, h);

      // Subtle shoulder rumble strip marks
      ctx.fillStyle = 'rgba(28, 24, 22, 0.42)';
      for (let y = 0; y < h; y += 24) {
        ctx.fillRect(w * 0.068, y, w * 0.018, 7);
        ctx.fillRect(w * 0.914, y, w * 0.018, 7);
      }

      // Golden-amber dashed centerline (WPA Southwest palette)
      ctx.fillStyle = '#eab14c';
      const dashLen = 88;
      const gapLen = 82;
      for (let y = 16; y < h; y += dashLen + gapLen) {
        ctx.fillRect(w * 0.489, y, w * 0.022, dashLen);
      }
    },
    { repeatX: 1, repeatY: 1, anisotropy: 8 }
  );
}

function createDesertGrainTexture(THREE) {
  return makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(4062);
      // Warm sedimentary horizontal micro-ripples & desert sand grain
      for (let y = 0; y < h; y += 3) {
        const shade = 236 + Math.floor((rand() - 0.5) * 26);
        ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
        ctx.fillRect(0, y, w, 3);
      }
      for (let i = 0; i < 4200; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const v = rand() > 0.5 ? 255 : 196;
        ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.18)`;
        ctx.fillRect(x, y, 2, 2);
      }
    },
    { repeatX: 48, repeatY: 220, anisotropy: 4 }
  );
}

function createSignTexture(THREE, cfg) {
  const w = cfg.width || 512;
  const h = cfg.height || 256;
  return makeCanvasTexture(
    THREE,
    w,
    h,
    (ctx) => {
      // Background fill
      ctx.fillStyle = cfg.bg || '#145a3c';
      ctx.fillRect(0, 0, w, h);

      // Optional header band
      if (cfg.headerBg) {
        ctx.fillStyle = cfg.headerBg;
        ctx.fillRect(0, 0, w, h * (cfg.headerRatio || 0.28));
      }

      // Optional diagonal hazard stripes
      if (cfg.stripes) {
        ctx.save();
        ctx.fillStyle = cfg.stripeColor || '#c82824';
        for (let x = -h; x < w + h; x += 44) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + 22, 0);
          ctx.lineTo(x + 22 - h * 0.5, h);
          ctx.lineTo(x - h * 0.5, h);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        if (cfg.innerPlate) {
          ctx.fillStyle = cfg.innerPlate;
          ctx.fillRect(w * 0.08, h * 0.14, w * 0.84, h * 0.72);
        }
      }

      // Border
      if (cfg.border !== false) {
        ctx.strokeStyle = cfg.borderColor || '#faf4e6';
        ctx.lineWidth = cfg.borderWidth || 10;
        const pad = (cfg.borderWidth || 10) * 0.9;
        ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
      }

      // Optional custom emblem callback
      if (cfg.drawExtra) cfg.drawExtra(ctx, w, h);

      // Text lines
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const line of cfg.lines || []) {
        ctx.fillStyle = line.color || '#faf6ee';
        ctx.font = line.font || 'bold 48px "Space Grotesk", "Inter", system-ui, sans-serif';
        ctx.fillText(line.text, w * (line.x ?? 0.5), h * (line.y ?? 0.5));
      }
    },
    { anisotropy: 4 }
  );
}

function createSkyscraperWindowTexture(THREE) {
  return makeCanvasTexture(
    THREE,
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#0c0d14';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(2026);
      const cols = 12;
      const rows = 36;
      const cw = w / cols;
      const rh = h / rows;
      for (let r = 1; r < rows - 1; r++) {
        const floorLit = rand();
        for (let c = 1; c < cols - 1; c++) {
          if (rand() < 0.34 + floorLit * 0.25) {
            const warm = rand();
            if (warm < 0.65) ctx.fillStyle = '#ffd999';
            else if (warm < 0.88) ctx.fillStyle = '#f2a45c';
            else ctx.fillStyle = '#9dd4e8';
            ctx.fillRect(c * cw + 3, r * rh + 3, cw - 6, rh - 6);
          }
        }
      }
    },
    { repeatX: 1, repeatY: 1, anisotropy: 4 }
  );
}

// ============================================================================
// DYNAMIC SKY DOME SHADER (4 Moods + WPA Sunburst + Clouds + Twilight Stars)
// ============================================================================

function createDynamicSkyDome(THREE) {
  const uniforms = {
    uZenithColor: { value: new THREE.Color('#23415c') },
    uMidColor: { value: new THREE.Color('#a86472') },
    uHorizonColor: { value: new THREE.Color('#f6b07b') },
    uGroundColor: { value: new THREE.Color('#4a3028') },
    uSunColor: { value: new THREE.Color('#ffe0a8') },
    uSunDir: { value: new THREE.Vector3(0.95, 0.2, 0.1).normalize() },
    uRayStrength: { value: 0.24 },
    uStarStrength: { value: 0.0 },
    uCloudTint: { value: new THREE.Color('#f5a66c') },
    uCloudOpacity: { value: 0.45 },
    uTime: { value: 0 }
  };

  const vertexShader = /* glsl */ `
    varying vec3 vWorldDir;
    void main() {
      vWorldDir = normalize(position);
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform vec3 uZenithColor;
    uniform vec3 uMidColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uGroundColor;
    uniform vec3 uSunColor;
    uniform vec3 uSunDir;
    uniform float uRayStrength;
    uniform float uStarStrength;
    uniform vec3 uCloudTint;
    uniform float uCloudOpacity;
    uniform float uTime;

    varying vec3 vWorldDir;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      float h = dir.y;

      // Multi-band WPA Southwest gradient
      vec3 sky;
      if (h >= 0.0) {
        float tLow = smoothstep(0.0, 0.26, h);
        float tHigh = smoothstep(0.18, 0.82, h);
        sky = mix(uHorizonColor, uMidColor, tLow);
        sky = mix(sky, uZenithColor, tHigh);
      } else {
        sky = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.35, h));
      }

      // Sun disc, warm corona & vintage WPA sunburst rays
      vec3 sunD = normalize(uSunDir);
      float sunDot = max(dot(dir, sunD), 0.0);
      float horizonGlow = pow(sunDot, 5.0) * smoothstep(-0.15, 0.35, h);
      sky += uSunColor * horizonGlow * 0.42;

      // Stylized diagonal WPA sunburst beams radiating from the sun
      if (uRayStrength > 0.001 && h > -0.04) {
        vec3 upRef = vec3(0.0, 1.0, 0.0);
        vec3 sunRight = normalize(cross(upRef, sunD));
        vec3 sunUp = normalize(cross(sunD, sunRight));
        vec3 delta = dir - sunD * sunDot;
        float ang = atan(dot(delta, sunUp), dot(delta, sunRight));
        float rays = pow(0.5 + 0.5 * cos(ang * 12.0), 3.0);
        float rayMask = smoothstep(0.25, 0.96, sunDot) * smoothstep(-0.02, 0.08, h) * (1.0 - smoothstep(0.55, 0.92, h));
        sky += uSunColor * rays * rayMask * uRayStrength * 0.36;
      }

      // Crisp sun disc (only visible when sun above horizon)
      float sunVis = smoothstep(-0.04, 0.05, sunD.y);
      float disc = smoothstep(0.9985, 0.9994, sunDot) * sunVis;
      float halo = pow(sunDot, 85.0) * 0.65 * sunVis;
      sky += uSunColor * (disc * 1.45 + halo);

      // Stylized layered desert cloud streaks (horizontal WPA poster bands)
      if (h > 0.02 && h < 0.65 && uCloudOpacity > 0.01) {
        vec2 uv = dir.xz / (h + 0.14);
        vec2 cUv = vec2(uv.x * 0.42 + uTime * 0.004, uv.y * 1.35);
        float c1 = vnoise(cUv * 1.8);
        float c2 = vnoise(cUv * 3.8 + vec2(4.2, -1.7));
        float cloud = smoothstep(0.56, 0.78, c1 * 0.68 + c2 * 0.32);
        float bandFade = smoothstep(0.03, 0.14, h) * (1.0 - smoothstep(0.32, 0.60, h));
        vec3 litCloud = mix(uCloudTint, uSunColor, pow(sunDot, 3.0) * 0.6);
        sky = mix(sky, litCloud, cloud * bandFade * uCloudOpacity);
      }

      // Crisp desert twilight stars
      if (uStarStrength > 0.01 && h > 0.08) {
        vec2 starGrid = floor((dir.xz / (h + 0.35)) * 115.0);
        float sHash = hash(starGrid);
        if (sHash > 0.992) {
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + sHash * 220.0);
          float sMask = smoothstep(0.08, 0.42, h) * uStarStrength;
          sky += vec3(0.96, 0.95, 1.0) * twinkle * sMask * 0.9;
        }
      }

      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  const geo = new THREE.SphereGeometry(240, 32, 20);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  mesh.name = 'DynamicSkyDome';
  return { mesh, uniforms };
}

// ============================================================================
// SHIMMERING COLORADO RIVER SHADER
// ============================================================================

function createRiverWaterMaterial(THREE) {
  const uniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color('#136f7d') },
    uShallowColor: { value: new THREE.Color('#2fb5b2') },
    uSunColor: { value: new THREE.Color('#fff1c4') },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() }
  };

  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorldPos;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uSunColor;
    uniform vec3 uSunDir;

    varying vec2 vUv;
    varying vec3 vWorldPos;

    void main() {
      float edgeDist = abs(vUv.x - 0.5) * 2.0;
      float w1 = sin(vWorldPos.z * 0.16 + uTime * 1.9 + sin(vWorldPos.x * 0.08));
      float w2 = sin(vWorldPos.x * 0.24 - vWorldPos.z * 0.11 + uTime * 2.6);
      float ripple = (w1 + w2) * 0.5;

      vec3 col = mix(uDeepColor, uShallowColor, smoothstep(0.35, 0.96, edgeDist) * 0.65 + ripple * 0.14);

      // Sunlit specular sparkle streaks along river flow
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      vec3 n = normalize(vec3(w1 * 0.09, 1.0, w2 * 0.09));
      vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
      float spec = pow(max(dot(n, halfVec), 0.0), 42.0);
      col += uSunColor * spec * 0.75;

      // Subtle foam line near sandy riverbanks
      float foam = smoothstep(0.84, 0.98, edgeDist + ripple * 0.04);
      col = mix(col, vec3(0.92, 0.90, 0.82), foam * 0.55);

      gl_FragColor = vec4(col, 0.95);
    }
  `;

  return {
    material: new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true
    }),
    uniforms
  };
}

// ============================================================================
// INSTANCED ORGANIC GEOMETRIES (Saguaros, Palms, Prickly Pear, Mesas, Turbines)
// ============================================================================

function buildSaguaroGeometry(THREE, variant = 0) {
  const parts = [];
  const trunkH = variant === 0 ? 7.4 : variant === 1 ? 8.8 : 6.4;
  const trunkR = variant === 1 ? 0.44 : 0.38;

  // Smooth fluted trunk + rounded dome cap (mobile-friendly low polycount)
  const trunk = new THREE.CylinderGeometry(trunkR * 0.86, trunkR, trunkH, 7, 1);
  trunk.translate(0, trunkH * 0.5, 0);
  parts.push(trunk);

  const cap = new THREE.SphereGeometry(trunkR * 0.86, 6, 4);
  cap.translate(0, trunkH, 0);
  parts.push(cap);

  const addArm = (side, attachY, outLen, upLen, yaw = 0) => {
    const r = trunkR * 0.72;
    const horiz = new THREE.CylinderGeometry(r * 0.92, r, outLen, 5, 1);
    horiz.rotateZ(Math.PI * 0.5);
    horiz.translate(side * (outLen * 0.5 + trunkR * 0.5), attachY, 0);
    if (yaw !== 0) horiz.rotateY(yaw);
    parts.push(horiz);

    const elbow = new THREE.SphereGeometry(r * 0.96, 5, 4);
    elbow.translate(side * (outLen + trunkR * 0.48), attachY, 0);
    if (yaw !== 0) elbow.rotateY(yaw);
    parts.push(elbow);

    const vert = new THREE.CylinderGeometry(r * 0.84, r * 0.94, upLen, 5, 1);
    vert.translate(side * (outLen + trunkR * 0.48), attachY + upLen * 0.5, 0);
    if (yaw !== 0) vert.rotateY(yaw);
    parts.push(vert);

    const tip = new THREE.SphereGeometry(r * 0.84, 5, 4);
    tip.translate(side * (outLen + trunkR * 0.48), attachY + upLen, 0);
    if (yaw !== 0) tip.rotateY(yaw);
    parts.push(tip);
  };

  if (variant === 0) {
    // Classic iconic 2-arm asymmetric saguaro (straight from WPA poster)
    addArm(1, trunkH * 0.44, 1.15, 2.7, 0.08);
    addArm(-1, trunkH * 0.58, 1.05, 2.1, -0.18);
  } else if (variant === 1) {
    // Majestic tall 3-arm matriarch saguaro
    addArm(1, trunkH * 0.38, 1.3, 3.2, 0.15);
    addArm(-1, trunkH * 0.52, 1.2, 2.5, -0.35);
    addArm(1, trunkH * 0.62, 0.95, 1.75, 1.65);
  } else {
    // Sculptural 1-arm younger saguaro
    addArm(-1, trunkH * 0.48, 1.0, 2.15, 0.1);
  }

  return mergeGeometries(THREE, parts);
}

function buildPricklyPearGeometry(THREE) {
  const parts = [];
  const pads = [
    [0, 0.45, 0, 0.55, 0.65, 0.16, 0, 0, 0.1],
    [-0.45, 0.95, 0.12, 0.48, 0.55, 0.14, 0.1, 0.5, 0.45],
    [0.44, 0.98, -0.1, 0.46, 0.56, 0.14, -0.1, -0.4, -0.38],
    [0.12, 1.38, 0.2, 0.36, 0.44, 0.12, 0.2, 0.9, 0.12],
    [-0.62, 0.48, -0.22, 0.44, 0.52, 0.14, 0.15, 1.2, -0.25],
    [0.58, 0.42, 0.26, 0.42, 0.48, 0.13, -0.1, 0.7, 0.3]
  ];
  for (const [x, y, z, sx, sy, sz, rx, ry, rz] of pads) {
    const pad = new THREE.SphereGeometry(1, 5, 4);
    pad.scale(sx, sy, sz);
    pad.rotateX(rx);
    pad.rotateY(ry);
    pad.rotateZ(rz);
    pad.translate(x, y, z);
    parts.push(pad);
  }
  return mergeGeometries(THREE, parts);
}

function buildAgaveGeometry(THREE) {
  const parts = [];
  const blades = 11;
  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2;
    const tilt = i % 2 === 0 ? 0.72 : 1.05;
    const len = i % 2 === 0 ? 1.55 : 1.2;
    const cone = new THREE.ConeGeometry(0.18, len, 4, 1);
    cone.translate(0, len * 0.5, 0);
    cone.rotateZ(tilt);
    cone.rotateY(ang);
    parts.push(cone);
  }
  return mergeGeometries(THREE, parts);
}

function buildPalmCrownGeometry(THREE, datePalm = false) {
  const parts = [];
  const frondCount = datePalm ? 11 : 9;
  for (let i = 0; i < frondCount; i++) {
    const ang = (i / frondCount) * Math.PI * 2;
    const droop = datePalm ? 0.55 + (i % 2) * 0.28 : 0.42 + (i % 2) * 0.34;
    const len = datePalm ? 4.4 : 3.2;
    const width = datePalm ? 0.95 : 1.25;

    const inner = new THREE.ConeGeometry(width * 0.5, len * 0.55, 3, 1);
    inner.scale(1, 1, 0.18);
    inner.rotateZ(-Math.PI * 0.5 + 0.35);
    inner.translate(len * 0.26, 0.35, 0);
    inner.rotateY(ang);
    parts.push(inner);

    const outer = new THREE.ConeGeometry(width * 0.46, len * 0.65, 3, 1);
    outer.scale(1, 1, 0.16);
    outer.rotateZ(-Math.PI * 0.5 - droop);
    outer.translate(len * 0.68, 0.1 - droop * 0.75, 0);
    outer.rotateY(ang);
    parts.push(outer);
  }
  return mergeGeometries(THREE, parts);
}

function buildTurbineRotorGeometry(THREE) {
  const parts = [];
  const hub = new THREE.ConeGeometry(0.95, 2.2, 10);
  hub.rotateX(Math.PI * 0.5);
  hub.translate(0, 0, 0.8);
  parts.push(hub);

  for (let i = 0; i < 3; i++) {
    const blade = new THREE.BoxGeometry(0.55, 13.5, 0.16);
    // Taper tip slightly by scaling vertices
    const pos = blade.getAttribute('position');
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const frac = (y + 6.75) / 13.5;
      const taper = lerp(1.0, 0.24, frac);
      pos.setX(v, pos.getX(v) * taper);
      pos.setZ(v, pos.getZ(v) * lerp(1.0, 0.4, frac));
    }
    blade.translate(0, 7.1, 0.35);
    blade.rotateZ((i / 3) * Math.PI * 2);
    parts.push(blade);
  }
  return mergeGeometries(THREE, parts);
}

// Layered red-rock terraced Southwest mesa (WPA poster signature)
function buildMesaGeometry(THREE, variant = 0) {
  const parts = [];
  const tiers = variant === 0
    ? [
        { rTop: 22, rBot: 36, h: 16, y: 0, segs: 9, col: [0.46, 0.31, 0.34] },   // shadowed plum-sienna base
        { rTop: 15, rBot: 21, h: 15, y: 15, segs: 9, col: [0.74, 0.34, 0.21] },  // burnt terracotta cliff
        { rTop: 11, rBot: 14.5, h: 9, y: 29, segs: 9, col: [0.87, 0.51, 0.29] }  // warm sunlit ochre cap
      ]
    : [
        { rTop: 28, rBot: 44, h: 14, y: 0, segs: 11, col: [0.44, 0.29, 0.33] },
        { rTop: 19, rBot: 27, h: 18, y: 13, segs: 11, col: [0.72, 0.32, 0.20] },
        { rTop: 12, rBot: 18, h: 12, y: 30, segs: 10, col: [0.84, 0.46, 0.26] },
        { rTop: 7, rBot: 11, h: 7, y: 41, segs: 9, col: [0.91, 0.62, 0.36] }
      ];

  const rand = mulberry32(variant === 0 ? 7711 : 8822);
  for (const tier of tiers) {
    const g = new THREE.CylinderGeometry(tier.rTop, tier.rBot, tier.h, tier.segs, 1);
    g.translate(0, tier.y + tier.h * 0.5, 0);
    const pos = g.getAttribute('position');
    const colArr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const warp = 0.84 + 0.28 * Math.sin(ang * 3 + variant * 1.7) + 0.14 * Math.cos(ang * 5 - 0.8);
      pos.setX(i, vx * warp);
      pos.setZ(i, vz * warp);
      const jitter = (rand() - 0.5) * 0.05;
      const topBoost = vy > tier.y + tier.h * 0.8 ? 0.08 : 0;
      colArr[i * 3] = clamp(tier.col[0] + jitter + topBoost, 0, 1);
      colArr[i * 3 + 1] = clamp(tier.col[1] + jitter + topBoost * 0.8, 0, 1);
      colArr[i * 3 + 2] = clamp(tier.col[2] + jitter + topBoost * 0.5, 0, 1);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(THREE, parts);
}

function buildMountainRangeMesh(THREE, opts) {
  const { width, depth, peaks, baseColor, midColor, topColor, seed } = opts;
  const segX = 42;
  const segZ = 22;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(baseColor);
  const cMid = new THREE.Color(midColor);
  const cTop = new THREE.Color(topColor);
  const tmp = new THREE.Color();

  let maxH = 1;
  const heights = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / (width * 0.5);
    const nz = z / (depth * 0.5);
    const edgeMask = clamp(1 - nx * nx, 0, 1) * clamp(1 - nz * nz, 0, 1);
    let h = 0;
    for (const p of peaks) {
      const dx = (x - p.x) / p.rx;
      const dz = (z - p.z) / p.rz;
      const d2 = dx * dx + dz * dz;
      const ridge = Math.exp(-d2 * 1.45) * p.h;
      h = Math.max(h, ridge);
    }
    const detail = ridgedNoise2D(x * 0.014 + seed, z * 0.014 - seed) * 28 + fbm2D(x * 0.032, z * 0.032, 3) * 14;
    h = Math.max(0, (h + detail * Math.min(1, h / 32)) * smoothstep(0, 0.22, edgeMask));
    heights[i] = h;
    if (h > maxH) maxH = h;
    pos.setY(i, h - 3);
  }

  for (let i = 0; i < pos.count; i++) {
    const frac = clamp(heights[i] / maxH, 0, 1);
    if (frac < 0.55) {
      tmp.copy(cBase).lerp(cMid, frac / 0.55);
    } else {
      tmp.copy(cMid).lerp(cTop, (frac - 0.55) / 0.45);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// ============================================================================
// ARCHITECTURAL ROADSIDE LANDMARKS (Gas Canopies, Arches, Signs, Barricades)
// ============================================================================

function orientOnRoad(obj, frame, lateralOffset, yOffset = 0, yawExtra = 0) {
  obj.position.copy(frame.pos);
  obj.position.addScaledVector(frame.right, lateralOffset);
  obj.position.y += yOffset;
  const heading = Math.atan2(frame.tangent.x, frame.tangent.z);
  obj.rotation.y = heading + yawExtra;
}

function buildOverheadHighwayGantry(THREE, signTex, spanWidth = 22, clearanceY = 9.2) {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: '#9aa3aa', metalness: 0.55, roughness: 0.42 });

  const poleGeo = new THREE.CylinderGeometry(0.32, 0.38, clearanceY + 2.4, 8);
  const leftPole = new THREE.Mesh(poleGeo, steelMat);
  leftPole.position.set(-spanWidth * 0.5, (clearanceY + 2.4) * 0.5, 0);
  const rightPole = leftPole.clone();
  rightPole.position.x = spanWidth * 0.5;
  g.add(leftPole, rightPole);

  const beam = new THREE.Mesh(new THREE.BoxGeometry(spanWidth + 1.0, 0.45, 0.45), steelMat);
  beam.position.set(0, clearanceY + 1.6, 0);
  const beam2 = beam.clone();
  beam2.position.y = clearanceY + 0.35;
  g.add(beam, beam2);

  // Mount sign boards cleanly outside the truss beams (z = +-0.225) so crossbars NEVER slice through sign text!
  const signBackMat = new THREE.MeshStandardMaterial({ color: '#2b3438', roughness: 0.6, metalness: 0.3 });
  const signBackFront = new THREE.Mesh(new THREE.BoxGeometry(11.6, 3.6, 0.24), signBackMat);
  signBackFront.position.set(0, clearanceY + 1.0, -0.38);
  const signBackRear = new THREE.Mesh(new THREE.BoxGeometry(11.6, 3.6, 0.16), signBackMat);
  signBackRear.position.set(0, clearanceY + 1.0, 0.34);
  g.add(signBackFront, signBackRear);

  const signFaceMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.42,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: signTex,
    emissiveIntensity: 0.16
  });
  // Faces oncoming driver (-Z local when object faces along tangent)
  const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 3.45), signFaceMat);
  frontFace.position.set(0, clearanceY + 1.0, -0.52);
  frontFace.rotation.y = Math.PI;
  const backFace = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 3.45), signFaceMat);
  backFace.position.set(0, clearanceY + 1.0, 0.44);
  g.add(frontFace, backFace);

  return g;
}

function buildGasStation(THREE, cfg, emissiveMats) {
  // Note: under orientOnRoad (rotation.y = atan2(tx, tz)), local +Z = forward tangent,
  // local -X = +frame.right (away from highway on the RIGHT shoulder), local +X = toward highway!
  const g = new THREE.Group();
  const isLoves = cfg.brand === 'loves';

  // Concrete pull-off apron pad seamlessly connecting from right shoulder outward (-X), flush beneath road surface
  const padW = isLoves ? 46 : 36;
  const padD = isLoves ? 52 : 42;
  const padMat = new THREE.MeshStandardMaterial({ color: '#aba499', roughness: 0.88, metalness: 0.04 });
  const pad = new THREE.Mesh(new THREE.BoxGeometry(padW, 0.24, padD), padMat);
  pad.position.set(-(padW * 0.5 - 3.0), -0.14, 0);
  pad.receiveShadow = true;
  g.add(pad);

  // Canopy roof & brand fascia (extends into -X, completely clear of highway!)
  const canW = isLoves ? 20 : 17;
  const canD = isLoves ? 28 : 22;
  const canH = 7.4;
  const centerX = isLoves ? -15 : -13;

  const fasciaColor = isLoves ? '#f3b722' : '#f4f2ec';
  const stripeColor = isLoves ? '#cc2424' : '#c9232c';
  const accentColor = isLoves ? '#ffffff' : '#1254a0';

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(canW, 1.35, canD),
    new THREE.MeshStandardMaterial({ color: fasciaColor, roughness: 0.42, metalness: 0.1 })
  );
  roof.position.set(centerX, canH, 0);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Brand top/bottom fascia stripes
  const stripeMat = new THREE.MeshStandardMaterial({
    color: stripeColor,
    roughness: 0.35,
    emissive: new THREE.Color(stripeColor),
    emissiveIntensity: 0.18
  });
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(canW + 0.18, 0.36, canD + 0.18), stripeMat);
  stripe.position.set(centerX, canH - 0.34, 0);
  g.add(stripe);

  const accentStripe = new THREE.Mesh(
    new THREE.BoxGeometry(canW + 0.16, 0.24, canD + 0.16),
    new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.38 })
  );
  accentStripe.position.set(centerX, canH + 0.44, 0);
  g.add(accentStripe);

  // Glowing under-canopy ceiling panel
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#fff6e0',
    emissive: new THREE.Color('#ffe8bc'),
    emissiveIntensity: 0.65,
    roughness: 0.3
  });
  emissiveMats.push({ mat: glowMat, day: 0.35, night: 1.35 });
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(canW - 1.2, canD - 1.2), glowMat);
  ceiling.rotation.x = Math.PI * 0.5;
  ceiling.position.set(centerX, canH - 0.69, 0);
  g.add(ceiling);

  // Canopy sign board facing the highway (+X normal) & oncoming drivers (-Z normal)
  const fasciaTex = createSignTexture(THREE, {
    width: 512,
    height: 128,
    bg: isLoves ? '#f3b722' : '#f7f5f0',
    borderColor: isLoves ? '#cc2424' : '#1254a0',
    borderWidth: 8,
    lines: [
      {
        text: cfg.canopyTitle,
        y: 0.52,
        color: isLoves ? '#b91c1c' : '#c9232c',
        font: '900 44px "Space Grotesk", system-ui, sans-serif'
      }
    ]
  });
  const fasciaSignMat = new THREE.MeshStandardMaterial({
    map: fasciaTex,
    roughness: 0.35,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: fasciaTex,
    emissiveIntensity: 0.3
  });
  emissiveMats.push({ mat: fasciaSignMat, day: 0.2, night: 0.85 });

  const roadFaceSign = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 2.2), fasciaSignMat);
  roadFaceSign.position.set(centerX + canW * 0.5 + 0.14, canH + 0.05, 0);
  roadFaceSign.rotation.y = Math.PI * 0.5;
  g.add(roadFaceSign);

  const approachSign = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 2.0), fasciaSignMat);
  approachSign.position.set(centerX, canH + 0.05, -canD * 0.5 - 0.14);
  approachSign.rotation.y = Math.PI;
  g.add(approachSign);

  // Support columns & fuel pump islands (merged by material for crisp mobile draw-call budget!)
  const colMat = new THREE.MeshStandardMaterial({ color: '#e5e0d6', roughness: 0.5 });
  const islandMat = new THREE.MeshStandardMaterial({ color: '#78726a', roughness: 0.85 });
  const pumpMat = new THREE.MeshStandardMaterial({ color: isLoves ? '#d93228' : '#16529c', roughness: 0.35 });
  const pumpTopMat = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.4 });

  const colParts = [];
  const islandParts = [];
  const pumpParts = [];
  const hoodParts = [];
  const islandCount = isLoves ? 4 : 3;
  for (let i = 0; i < islandCount; i++) {
    const zOff = (i - (islandCount - 1) * 0.5) * 6.4;
    const colG = new THREE.BoxGeometry(0.75, canH - 0.7, 0.75);
    colG.translate(centerX, (canH - 0.7) * 0.5, zOff);
    colParts.push(colG);

    const islG = new THREE.BoxGeometry(8.5, 0.35, 1.45);
    islG.translate(centerX, 0.18, zOff);
    islandParts.push(islG);

    for (const dx of [-2.4, 2.4]) {
      const pG = new THREE.BoxGeometry(1.15, 2.1, 0.85);
      pG.translate(centerX + dx, 1.35, zOff);
      pumpParts.push(pG);
      const hG = new THREE.BoxGeometry(1.22, 0.42, 0.92);
      hG.translate(centerX + dx, 2.48, zOff);
      hoodParts.push(hG);
    }
  }
  const colsMesh = new THREE.Mesh(mergeGeometries(THREE, colParts), colMat);
  colsMesh.castShadow = true;
  g.add(
    colsMesh,
    new THREE.Mesh(mergeGeometries(THREE, islandParts), islandMat),
    new THREE.Mesh(mergeGeometries(THREE, pumpParts), pumpMat),
    new THREE.Mesh(mergeGeometries(THREE, hoodParts), pumpTopMat)
  );

  // Convenience Store / Restrooms Pavilion further outward (-X) behind canopy
  const storeW = isLoves ? 12 : 9.5;
  const storeD = isLoves ? 24 : 14;
  const storeH = isLoves ? 6.2 : 4.8;
  const storeX = centerX - canW * 0.5 - storeW * 0.5 - 3.2;
  const store = new THREE.Mesh(
    new THREE.BoxGeometry(storeW, storeH, storeD),
    new THREE.MeshStandardMaterial({ color: isLoves ? '#efe5d3' : '#e6e3dc', roughness: 0.72 })
  );
  store.position.set(storeX, storeH * 0.5, 0);
  store.castShadow = true;
  store.receiveShadow = true;
  g.add(store);

  const storeTrim = new THREE.Mesh(
    new THREE.BoxGeometry(storeW + 0.3, 0.65, storeD + 0.3),
    new THREE.MeshStandardMaterial({ color: stripeColor, roughness: 0.45 })
  );
  storeTrim.position.set(storeX, storeH - 0.4, 0);
  g.add(storeTrim);

  // Towering Glowing Roadside Price Pylon Sign (positioned just off right shoulder, ahead of canopy)
  const pylonH = isLoves ? 22 : 16;
  const pylonX = -3.4;
  const pylonZ = -canD * 0.5 - 5.5;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.62, pylonH, 8),
    new THREE.MeshStandardMaterial({ color: '#464a50', metalness: 0.5, roughness: 0.45 })
  );
  pole.position.set(pylonX, pylonH * 0.5, pylonZ);
  pole.castShadow = true;
  g.add(pole);

  const pylonTex = createSignTexture(THREE, {
    width: 384,
    height: 512,
    bg: isLoves ? '#1c1816' : '#122238',
    headerBg: isLoves ? '#f3b722' : '#c9232c',
    headerRatio: 0.28,
    borderColor: isLoves ? '#f3b722' : '#f4f0e6',
    borderWidth: 12,
    lines: [
      {
        text: cfg.pylonBrand,
        y: 0.14,
        color: isLoves ? '#b91c1c' : '#ffffff',
        font: '900 44px "Space Grotesk", system-ui, sans-serif'
      },
      {
        text: cfg.pylonPrice,
        y: 0.52,
        color: isLoves ? '#4ade80' : '#fbbf24',
        font: '900 94px "JetBrains Mono", monospace'
      },
      {
        text: cfg.pylonSub1,
        y: 0.74,
        color: '#faf6ee',
        font: '800 30px "Space Grotesk", system-ui, sans-serif'
      },
      {
        text: cfg.pylonSub2,
        y: 0.87,
        color: isLoves ? '#f3b722' : '#93c5fd',
        font: '700 24px "Inter", system-ui, sans-serif'
      }
    ]
  });

  const pylonBoxW = isLoves ? 7.6 : 6.2;
  const pylonBoxH = isLoves ? 9.8 : 7.8;
  const pylonFrame = new THREE.Mesh(
    new THREE.BoxGeometry(pylonBoxW, pylonBoxH, 0.9),
    new THREE.MeshStandardMaterial({ color: '#262930', roughness: 0.5, metalness: 0.3 })
  );
  pylonFrame.position.set(pylonX, pylonH - pylonBoxH * 0.35, pylonZ);
  g.add(pylonFrame);

  const pylonFaceMat = new THREE.MeshStandardMaterial({
    map: pylonTex,
    roughness: 0.3,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: pylonTex,
    emissiveIntensity: 0.45
  });
  emissiveMats.push({ mat: pylonFaceMat, day: 0.38, night: 1.05 });

  // Two faces facing oncoming traffic (-Z) and departing traffic (+Z)
  const pFront = new THREE.Mesh(new THREE.PlaneGeometry(pylonBoxW - 0.25, pylonBoxH - 0.25), pylonFaceMat);
  pFront.position.set(pylonX, pylonFrame.position.y, pylonZ - 0.47);
  pFront.rotation.y = Math.PI;
  const pBack = new THREE.Mesh(new THREE.PlaneGeometry(pylonBoxW - 0.25, pylonBoxH - 0.25), pylonFaceMat);
  pBack.position.set(pylonX, pylonFrame.position.y, pylonZ + 0.47);
  g.add(pFront, pBack);

  return g;
}

function buildArizonaWelcomeArch(THREE, emissiveMats) {
  const g = new THREE.Group();
  const copperMat = new THREE.MeshStandardMaterial({ color: '#b55635', roughness: 0.48, metalness: 0.45 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#c48155', roughness: 0.88 });

  const span = 21;
  // Twin sandstone piers on either shoulder
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.2, 2.6), stoneMat);
    base.position.set(side * (span * 0.5), 2.6, 0);
    base.castShadow = true;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 8.6, 1.5), copperMat);
    pillar.position.set(side * (span * 0.5), 9.0, 0);
    pillar.castShadow = true;
    g.add(base, pillar);
  }

  // Sweeping copper overhead truss beam cleanly ABOVE the sign board (zero overlap!)
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(span + 2.2, 1.15, 1.2), copperMat);
  topBeam.position.set(0, 13.3, 0);
  topBeam.castShadow = true;
  g.add(topBeam);

  // Decorative terracotta-gold rising half-sunburst crest above beam
  const crestGeo = new THREE.CylinderGeometry(3.2, 3.2, 0.38, 16, 1, false, -Math.PI * 0.5, Math.PI);
  crestGeo.rotateX(-Math.PI * 0.5);
  const crest = new THREE.Mesh(
    crestGeo,
    new THREE.MeshStandardMaterial({
      color: '#e59a3c',
      emissive: new THREE.Color('#c96a24'),
      emissiveIntensity: 0.25,
      roughness: 0.45,
      metalness: 0.35
    })
  );
  crest.position.set(0, 13.85, 0);
  g.add(crest);

  const azTex = createSignTexture(THREE, {
    width: 768,
    height: 224,
    bg: '#1c3e52',
    headerBg: '#b84b2c',
    headerRatio: 0.32,
    borderColor: '#f3c368',
    borderWidth: 10,
    lines: [
      {
        text: 'WELCOME TO ARIZONA',
        y: 0.56,
        color: '#faf4e6',
        font: '900 58px "Space Grotesk", system-ui, sans-serif'
      },
      {
        text: 'THE GRAND CANYON STATE  ·  -$1.70+ FUEL TAX CLIFF AHEAD',
        y: 0.84,
        color: '#f5c76b',
        font: '700 22px "Inter", system-ui, sans-serif'
      },
      {
        text: '★  COLORADO RIVER STATE LINE  ★',
        y: 0.17,
        color: '#fde6b2',
        font: '800 24px "Space Grotesk", system-ui, sans-serif'
      }
    ]
  });

  const faceMat = new THREE.MeshStandardMaterial({
    map: azTex,
    roughness: 0.38,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: azTex,
    emissiveIntensity: 0.24
  });
  emissiveMats.push({ mat: faceMat, day: 0.2, night: 0.85 });

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(15.2, 4.2, 0.45),
    new THREE.MeshStandardMaterial({ color: '#4d2b22', roughness: 0.7 })
  );
  board.position.set(0, 10.35, 0);
  g.add(board);

  const front = new THREE.Mesh(new THREE.PlaneGeometry(14.8, 3.95), faceMat);
  front.position.set(0, 10.35, -0.25);
  front.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14.8, 3.95), faceMat);
  back.position.set(0, 10.35, 0.25);
  g.add(front, back);

  return g;
}

function buildWickenburgWesternArch(THREE, emissiveMats) {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4228', roughness: 0.9 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#472a18', roughness: 0.92 });
  const span = 20;

  for (const side of [-1, 1]) {
    // Timber A-frame ranch towers on each side
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 11.8, 7), woodMat);
    p1.position.set(side * (span * 0.5), 5.9, -0.8);
    p1.castShadow = true;
    const p2 = p1.clone();
    p2.position.z = 0.8;
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 2.2), darkWoodMat);
    brace.position.set(side * (span * 0.5), 10.2, 0);
    g.add(p1, p2, brace);
  }

  // Overhead rustic cross-log cleanly ABOVE the wooden plaque (zero overlap!)
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, span + 2.6, 8), woodMat);
  beam.rotation.z = Math.PI * 0.5;
  beam.position.set(0, 11.45, 0);
  g.add(beam);

  const signTex = createSignTexture(THREE, {
    width: 768,
    height: 192,
    bg: '#4e2e1b',
    borderColor: '#e8b35e',
    borderWidth: 10,
    lines: [
      {
        text: 'HISTORIC WICKENBURG · US-60',
        y: 0.44,
        color: '#faf2de',
        font: '900 44px "Space Grotesk", system-ui, sans-serif'
      },
      {
        text: 'SONORAN SAGUARO SCENIC CORRIDOR  ·  COFFEE STOP ONLY',
        y: 0.77,
        color: '#f2bf6c',
        font: '700 22px "Inter", system-ui, sans-serif'
      }
    ]
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.55,
    emissive: new THREE.Color('#ffcf86'),
    emissiveMap: signTex,
    emissiveIntensity: 0.22
  });
  emissiveMats.push({ mat: signMat, day: 0.16, night: 0.75 });

  const plaque = new THREE.Mesh(new THREE.BoxGeometry(14.0, 3.3, 0.36), darkWoodMat);
  plaque.position.set(0, 9.2, 0);
  g.add(plaque);

  const f = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 3.0), signMat);
  f.position.set(0, 9.2, -0.2);
  f.rotation.y = Math.PI;
  const b = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 3.0), signMat);
  b.position.set(0, 9.2, 0.2);
  g.add(f, b);

  // Warm hanging western lanterns
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#ffe099',
    emissive: new THREE.Color('#ffaa38'),
    emissiveIntensity: 0.9
  });
  emissiveMats.push({ mat: lanternMat, day: 0.45, night: 1.6 });
  for (const x of [-8.2, 8.2]) {
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), lanternMat);
    lantern.position.set(x, 8.4, 0);
    g.add(lantern);
  }

  // Charming Western Adobe Coffee Roaster Outpost on the right shoulder (-X = +frame.right)
  const adobeMat = new THREE.MeshStandardMaterial({ color: '#d7a174', roughness: 0.88 });
  const shop = new THREE.Mesh(new THREE.BoxGeometry(10, 5.2, 12), adobeMat);
  shop.position.set(-18.5, 2.6, 5);
  shop.castShadow = true;
  shop.receiveShadow = true;
  const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.28, 12.2), darkWoodMat);
  porchRoof.position.set(-12.2, 3.6, 5);
  porchRoof.rotation.z = -0.14;
  g.add(shop, porchRoof);

  return g;
}

function buildClosedDetourBarricade(THREE, title, subtitle, flashingMats) {
  // Extends outward into local -X (+frame.right, away from highway!)
  const g = new THREE.Group();

  // Branching closed spur road strip extending right (-X)
  const spur = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 9),
    new THREE.MeshStandardMaterial({ color: '#5c5249', roughness: 0.92 })
  );
  spur.rotation.x = -Math.PI * 0.5;
  spur.position.set(-14, 0.04, 0);
  g.add(spur);

  // Striped Type-III barricades blocking the side road
  const stripeTex = createSignTexture(THREE, {
    width: 256,
    height: 64,
    bg: '#f8f5ee',
    stripes: true,
    stripeColor: '#d43026',
    border: false
  });
  const barMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.5 });
  const legMat = new THREE.MeshStandardMaterial({ color: '#45484d', roughness: 0.6 });
  const flashMat = new THREE.MeshStandardMaterial({
    color: '#ff9b19',
    emissive: new THREE.Color('#ff8000'),
    emissiveIntensity: 1.5
  });
  flashingMats.push(flashMat);

  for (let i = -1; i <= 1; i++) {
    const bg = new THREE.Group();
    bg.position.set(-5.2, 0, i * 3.1);
    bg.rotation.y = Math.PI * 0.5 + i * 0.12;
    const plank1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 0.14), barMat);
    plank1.position.y = 1.45;
    const plank2 = plank1.clone();
    plank2.position.y = 0.85;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.75, 0.14), legMat);
    legL.position.set(-1.05, 0.88, 0);
    const legR = legL.clone();
    legR.position.x = 1.05;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), flashMat);
    beacon.position.set(0, 1.82, 0);
    bg.add(plank1, plank2, legL, legR, beacon);
    g.add(bg);
  }

  // Bold Roadside CLOSED Warning Board facing oncoming traffic (-Z)
  const boardTex = createSignTexture(THREE, {
    width: 512,
    height: 256,
    bg: '#faf5eb',
    headerBg: '#cc2424',
    headerRatio: 0.36,
    borderColor: '#cc2424',
    borderWidth: 12,
    lines: [
      {
        text: 'ROAD CLOSED',
        y: 0.19,
        color: '#ffffff',
        font: '900 46px "Space Grotesk", system-ui, sans-serif'
      },
      {
        text: title,
        y: 0.58,
        color: '#1e1a16',
        font: '900 36px "Space Grotesk", system-ui, sans-serif'
      },
      {
        text: subtitle,
        y: 0.82,
        color: '#b91c1c',
        font: '700 24px "Inter", system-ui, sans-serif'
      }
    ]
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: boardTex,
    roughness: 0.4,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: boardTex,
    emissiveIntensity: 0.25
  });
  const signPosts = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.4, 0.24), legMat);
  signPosts.position.set(-3.2, 2.7, -5.2);
  const signPosts2 = signPosts.clone();
  signPosts2.position.x = -7.4;
  const board = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.8, 0.24), new THREE.MeshStandardMaterial({ color: '#333' }));
  board.position.set(-5.3, 4.6, -5.2);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 3.6), signMat);
  face.position.set(-5.3, 4.6, -5.34);
  face.rotation.y = Math.PI;
  g.add(signPosts, signPosts2, board, face);

  return g;
}

function buildRoadsideBillboard(THREE, cfg, emissiveMats) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: '#4d5056', metalness: 0.4, roughness: 0.55 });
  const w = cfg.boardW || 9.2;
  const h = cfg.boardH || 4.4;
  const yCenter = cfg.yCenter || 5.4;

  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, yCenter, 7), postMat);
  p1.position.set(-w * 0.32, yCenter * 0.5, 0);
  const p2 = p1.clone();
  p2.position.x = w * 0.32;
  g.add(p1, p2);

  const tex = createSignTexture(THREE, cfg);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.38,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: tex,
    emissiveIntensity: 0.28
  });
  if (emissiveMats) emissiveMats.push({ mat, day: 0.22, night: 0.85 });

  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, 0.26),
    new THREE.MeshStandardMaterial({ color: '#2b2d32', roughness: 0.6 })
  );
  backing.position.set(0, yCenter, 0);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.16, h - 0.16), mat);
  front.position.set(0, yCenter, -0.15);
  front.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.16, h - 0.16), mat);
  back.position.set(0, yCenter, 0.15);
  g.add(backing, front, back);

  return g;
}

// ============================================================================
// MAIN EXPORT: createDesertWorld(THREE)
// ============================================================================

export function createDesertWorld(THREE) {
  const group = new THREE.Group();
  group.name = 'SouthwestDesertWorld';

  const UP = new THREE.Vector3(0, 1, 0);

  // --------------------------------------------------------------------------
  // 1. CONTINUOUS 406.2-MILE HIGHWAY SPLINE (~4800 world units, gentle curves)
  //    Terminates straight along +X into phoenixHubOrigin (4720, 14, -90)
  // --------------------------------------------------------------------------
  const controlPts = [
    new THREE.Vector3(0, 7.0, 0),          // Studio City Launch (Mi 0)
    new THREE.Vector3(165, 7.4, 8),        // Burbank / Costco #677 corridor
    new THREE.Vector3(335, 9.0, 24),       // Glendale / Pasadena
    new THREE.Vector3(505, 11.2, 48),      // San Gabriel Valley
    new THREE.Vector3(675, 14.5, 74),      // Ontario / Inland Empire
    new THREE.Vector3(845, 19.0, 100),     // Fontana / Redlands climb
    new THREE.Vector3(1015, 25.5, 122),    // Beaumont climb
    new THREE.Vector3(1185, 31.5, 138),    // Banning / San Gorgonio Pass summit
    new THREE.Vector3(1355, 21.5, 148),    // San Gorgonio Wind Farm valley
    new THREE.Vector3(1525, 11.0, 152),    // Palm Desert / Costco #441 (~Mi 128.8)
    new THREE.Vector3(1695, 9.5, 150),     // Indio / Coachella basin
    new THREE.Vector3(1865, 14.5, 142),    // Box Canyon Rd junction (~Mi 158)
    new THREE.Vector3(2035, 22.0, 128),    // Chiriaco Summit plateau
    new THREE.Vector3(2205, 24.5, 114),    // Desert Center / Mojave
    new THREE.Vector3(2375, 22.5, 100),    // Chuckwalla Valley
    new THREE.Vector3(2545, 18.5, 90),     // Mesa Verde descent
    new THREE.Vector3(2705, 13.5, 84),     // Blythe / Colorado River approach
    new THREE.Vector3(2850, 12.0, 82),     // Colorado River Bridge (~Mi 240.6)
    new THREE.Vector3(2995, 13.8, 80),     // AZ State Line / Dome Rock
    new THREE.Vector3(3145, 16.5, 70),     // Quartzsite / Love's #286 (~Mi 257.2)
    new THREE.Vector3(3295, 19.8, 46),     // Brenda / US-60 NE turnoff
    new THREE.Vector3(3445, 24.5, 10),     // Salome / Harcuvar Mtns
    new THREE.Vector3(3595, 28.0, -34),    // Hope / Sonoran saguaro flats
    new THREE.Vector3(3745, 29.5, -78),    // Aguila / Vulture Peak red mesas
    new THREE.Vector3(3900, 26.0, -110),   // Approaching Wickenburg
    new THREE.Vector3(4060, 21.5, -120),   // Historic Wickenburg (~Mi 349.8)
    new THREE.Vector3(4220, 17.5, -108),   // Surprise / Phoenix Valley entry
    new THREE.Vector3(4365, 14.8, -94),    // West Valley sweep
    new THREE.Vector3(4490, 14.0, -90),    // Straight +X Phoenix boulevard start
    new THREE.Vector3(4605, 14.0, -90),    // Straight +X Phoenix boulevard mid
    new THREE.Vector3(4720, 14.0, -90)     // phoenixHubOrigin (Mi 406.2, pure +X!)
  ];

  const spline = new THREE.CatmullRomCurve3(controlPts, false, 'catmullrom', 0.45);
  spline.arcLengthDivisions = 900;

  function getTFromMile(mile) {
    return clamp(mile / TOTAL_MILES, 0, 1);
  }

  function getMileFromT(t) {
    return clamp(t, 0, 1) * TOTAL_MILES;
  }

  function getFrameAtT(t) {
    const u = clamp(t, 0, 1);
    const pos = spline.getPointAt(u);
    const tangent = spline.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
    return { pos, tangent, right, t: u };
  }

  function getPointAtMile(mile) {
    return getFrameAtT(getTFromMile(mile));
  }

  const endFrame = getFrameAtT(1.0);
  const phoenixHubOrigin = endFrame.pos.clone();
  const phoenixEntryHeading = endFrame.tangent.clone().normalize(); // Pure (+1, 0, 0)

  const borderT = getTFromMile(240.6);
  const borderFrame = getFrameAtT(borderT);

  // Stop flattening zones (so gas canopies sit on dead-flat concrete aprons)
  const flatPads = [
    { t: getTFromMile(7.5), halfT: 0.008, side: 1 },     // Burbank Costco
    { t: getTFromMile(128.8), halfT: 0.009, side: 1 },   // Palm Desert Costco
    { t: getTFromMile(158.0), halfT: 0.006, side: 1 },   // Box Canyon spur
    { t: getTFromMile(257.2), halfT: 0.011, side: 1 },   // Quartzsite Love's
    { t: getTFromMile(349.8), halfT: 0.009, side: 1 }    // Wickenburg coffee outpost
  ];

  // Helper to evaluate terrain elevation at (worldX, worldZ) given nearest spline frame & lateral offset s
  function evaluateTerrainHeight(wx, wz, u, roadY, s) {
    const absS = Math.abs(s);

    // Distance to Phoenix Hub plateau (keep generous ±165 unit campus dead flat at hubY - 0.06!)
    const dxHub = wx - phoenixHubOrigin.x;
    const dzHub = wz - phoenixHubOrigin.z;
    const distHub = Math.hypot(dxHub, dzHub);
    const hubFlatten = 1 - smoothstep(148, 225, distHub);

    // Colorado River Canyon carve right around mile 240.6 (bridge crosses at y=12, river at y=0)
    const mile = u * TOTAL_MILES;
    const riverDist = Math.abs(mile - 240.6);
    const riverChannel = 1 - smoothstep(1.2, 3.6, riverDist);
    const riverValley = 1 - smoothstep(3.0, 9.5, riverDist);

    // If inside the Colorado River bridge channel, carve down below water (y = -2.2) even under road!
    if (riverChannel > 0.001) {
      const riverBedY = -2.4 + Math.min(absS * 0.008, 1.5);
      const roadFloorY = roadY - 0.16;
      const baseUnder = lerp(roadFloorY, riverBedY, riverChannel);
      if (absS <= 10.5) {
        return lerp(baseUnder, phoenixHubOrigin.y - 0.06, hubFlatten);
      }
    }

    // Road corridor clearance: GUARANTEES terrain NEVER pokes through the 14-unit asphalt!
    if (absS <= 9.2) {
      const roadSub = roadY - 0.16;
      return lerp(roadSub, phoenixHubOrigin.y - 0.06, hubFlatten);
    }

    // Check gas station / landmark pull-off flattening pads on +right shoulder
    let padFlat = 0;
    if (s > 0 && s < 66) {
      for (const p of flatPads) {
        const dtPad = Math.abs(u - p.t);
        if (dtPad < p.halfT * 1.8) {
          const longFade = 1 - smoothstep(p.halfT * 0.7, p.halfT * 1.8, dtPad);
          const latFade = 1 - smoothstep(46, 66, s);
          padFlat = Math.max(padFlat, longFade * latFade);
        }
      }
    }

    // Smooth lateral blend from shoulder edge (9.2) out to full canyon hills (65+)
    const shoulderBlend = smoothstep(9.2, 42, absS);
    const farRise = smoothstep(45, 290, absS);

    // Biome-specific relief profile
    const n1 = fbm2D(wx * 0.0055, wz * 0.0055, 3);
    const n2 = ridgedNoise2D(wx * 0.011 + 13.7, wz * 0.011 - 9.2);
    let relief = 0;

    if (mile < 60) {
      // LA / Burbank: flat valley floor to the south, San Gabriel foothills rising north (s < 0)
      const northBoost = s < 0 ? 1.55 : 0.42;
      relief = (n1 * 22 + n2 * 28 * farRise) * northBoost;
    } else if (mile < 120) {
      // San Gorgonio Pass: dramatic canyon foothills on both sides!
      relief = n1 * 34 + n2 * 64 * farRise;
    } else if (mile < 185) {
      // Coachella Valley & Mojave alluvial hills
      const southBoost = s > 0 ? 1.2 : 0.9;
      relief = (n1 * 18 + n2 * 38 * farRise) * southBoost;
    } else if (mile < 270) {
      // Colorado River valley & Dome Rock ridges
      relief = (n1 * 24 + n2 * 44 * farRise) * (1 - riverValley * 0.72);
    } else if (mile < 368) {
      // Scenic US-60 Sonoran Desert: rolling red-rock washes & stepped desert ridges
      const stepN = Math.floor(n1 * 4.5) / 4.5;
      relief = lerp(n1, stepN, 0.42) * 32 + n2 * 52 * farRise;
    } else {
      // Phoenix Valley approach: broad open desert basin with gentle valley rim
      relief = (n1 * 14 + n2 * 26 * farRise) * (1 - smoothstep(375, 400, mile) * 0.65);
    }

    // Subtle roadside drainage ditch dip right beside shoulder (s ~ 11..15)
    const swale = Math.sin(clamp((absS - 9.2) / 7.5, 0, 1) * Math.PI) * -0.45;
    let h = roadY - 0.16 + swale + relief * shoulderBlend;

    // Carve Colorado River channel across the whole cross-section near mile 240.6
    if (riverChannel > 0.001) {
      const bankH = lerp(h, -2.5, riverChannel);
      h = bankH;
    }

    // Apply flat grading for pull-off aprons and Phoenix campus plateau
    h = lerp(h, roadY - 0.08, padFlat);
    h = lerp(h, phoenixHubOrigin.y - 0.06, hubFlatten);

    return h;
  }

  // Biome vertex color palette (directly harmonized with WPA poster!)
  const tmpColor = new THREE.Color();
  const cLaValley = new THREE.Color('#9a8a63');
  const cLaChaparral = new THREE.Color('#6f7b4f');
  const cPassSand = new THREE.Color('#c8a274');
  const cPassRock = new THREE.Color('#8e6e5d');
  const cCoachella = new THREE.Color('#d8b17c');
  const cMojaveOchre = new THREE.Color('#c78952');
  const cRiverGreen = new THREE.Color('#5f8356');
  const cSonoranEarth = new THREE.Color('#c97745');
  const cSonoranRed = new THREE.Color('#b45434');
  const cSonoranGold = new THREE.Color('#dfa060');
  const cPhoenixSand = new THREE.Color('#cfa072');
  const cShadowPlum = new THREE.Color('#634955');

  function evaluateTerrainColor(outColor, wx, wz, u, h, roadY, s) {
    const mile = u * TOTAL_MILES;
    const n = fbm2D(wx * 0.013 + 3.1, wz * 0.013 - 5.4, 2);

    if (mile < 58) {
      const t = smoothstep(20, 58, mile);
      outColor.copy(cLaValley).lerp(cLaChaparral, clamp(n * 1.1, 0, 1));
      outColor.lerp(cPassSand, t * 0.65);
    } else if (mile < 125) {
      const t = smoothstep(58, 125, mile);
      outColor.copy(cPassSand).lerp(cCoachella, t);
      if (h > roadY + 14) outColor.lerp(cPassRock, smoothstep(14, 48, h - roadY));
    } else if (mile < 225) {
      const t = smoothstep(125, 225, mile);
      outColor.copy(cCoachella).lerp(cMojaveOchre, t);
      outColor.lerp(cSonoranGold, n * 0.25);
    } else if (mile < 270) {
      const riverNear = 1 - smoothstep(1.5, 8.0, Math.abs(mile - 240.6));
      outColor.copy(cMojaveOchre).lerp(cSonoranEarth, smoothstep(240, 270, mile));
      if (riverNear > 0.01) {
        outColor.lerp(cRiverGreen, riverNear * smoothstep(-1, 5, h) * 0.68);
      }
    } else if (mile < 368) {
      // Iconic WPA golden-terracotta Sonoran Desert!
      outColor.copy(cSonoranEarth).lerp(cSonoranGold, smoothstep(0.35, 0.78, n) * 0.55);
      const ridgeFactor = smoothstep(8, 34, h - roadY);
      outColor.lerp(cSonoranRed, ridgeFactor * 0.78);
      if (h > roadY + 26) outColor.lerp(cShadowPlum, smoothstep(26, 62, h - roadY) * 0.45);
    } else {
      const t = smoothstep(368, 396, mile);
      outColor.copy(cSonoranEarth).lerp(cPhoenixSand, t);
    }

    // Subtle warm sunlit shoulder gravel right next to highway
    const shoulderProx = 1 - smoothstep(8.5, 16, Math.abs(s));
    if (shoulderProx > 0.01) {
      outColor.lerp(cCoachella, shoulderProx * 0.28);
    }
    return outColor;
  }

  // --------------------------------------------------------------------------
  // 2. ROAD-CONFORMING CONTINUOUS TERRAIN CORRIDOR MESH (1 Draw Call!)
  //    Includes seamless 168-unit Studio City launch apron behind t = 0 so Chase/Orbit
  //    cameras never see a blunt slab cutoff at Mi 0.0!
  // --------------------------------------------------------------------------
  const startFrame = getFrameAtT(0);
  const startFlatTan = new THREE.Vector3(startFrame.tangent.x, 0, startFrame.tangent.z).normalize();
  const startFlatRight = new THREE.Vector3().crossVectors(startFlatTan, UP).normalize();
  const totalLen = spline.getLength();

  const lateralOffsets = [
    -310, -225, -155, -102, -64, -38, -22, -13.5, -9.2, -6.5,
    0,
    6.5, 9.2, 13.5, 22, 38, 64, 102, 155, 225, 310
  ];
  const nLeadT = 12; // 12 backward slices * 14 units = 168-unit seamless approach behind t = 0
  const leadStepT = 14;
  const nLen = 380;
  const totalSlicesT = nLeadT + nLen;
  const nCross = lateralOffsets.length;
  const vertCount = (totalSlicesT + 1) * nCross;
  const tPos = new Float32Array(vertCount * 3);
  const tUv = new Float32Array(vertCount * 2);
  const tCol = new Float32Array(vertCount * 3);
  const tIdx = [];

  for (let si = 0; si <= totalSlicesT; si++) {
    let frame;
    let u;
    let vCoord;
    if (si < nLeadT) {
      const distBack = (nLeadT - si) * leadStepT;
      frame = {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, -distBack),
        right: startFlatRight
      };
      u = 0;
      vCoord = -distBack / totalLen;
    } else {
      u = (si - nLeadT) / nLen;
      frame = getFrameAtT(u);
      vCoord = u;
    }

    for (let j = 0; j < nCross; j++) {
      const s = lateralOffsets[j];
      const wx = frame.pos.x + frame.right.x * s;
      const wz = frame.pos.z + frame.right.z * s;
      const wy = evaluateTerrainHeight(wx, wz, u, frame.pos.y, s);

      const idx = si * nCross + j;
      tPos[idx * 3] = wx;
      tPos[idx * 3 + 1] = wy;
      tPos[idx * 3 + 2] = wz;

      tUv[idx * 2] = (s + 310) / 620;
      tUv[idx * 2 + 1] = vCoord;

      evaluateTerrainColor(tmpColor, wx, wz, u, wy, frame.pos.y, s);
      tCol[idx * 3] = tmpColor.r;
      tCol[idx * 3 + 1] = tmpColor.g;
      tCol[idx * 3 + 2] = tmpColor.b;
    }
  }

  for (let i = 0; i < totalSlicesT; i++) {
    for (let j = 0; j < nCross - 1; j++) {
      const a = i * nCross + j;
      const b = a + 1;
      const c = a + nCross;
      const d = c + 1;
      // Upward-facing winding (+Y normal)
      tIdx.push(a, b, c);
      tIdx.push(b, d, c);
    }
  }

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  terrainGeo.setIndex(tIdx);
  terrainGeo.computeVertexNormals();

  const desertGrainTex = createDesertGrainTexture(THREE);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: desertGrainTex,
    roughness: 0.93,
    metalness: 0.02
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'DesertTerrainCorridor';
  group.add(terrainMesh);

  // Distant desert basin floor plane far underneath (prevents any void edge in bird's-eye view)
  const basinFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(7600, 3200),
    new THREE.MeshStandardMaterial({ color: '#b87f52', roughness: 0.96, metalness: 0 })
  );
  basinFloor.rotation.x = -Math.PI * 0.5;
  basinFloor.position.set(2400, -4.5, 0);
  basinFloor.receiveShadow = true;
  group.add(basinFloor);

  // Spacious Flat Phoenix Architectural Plateau centered at phoenixHubOrigin (~340 x 340 flat stage!)
  const plateauGeo = new THREE.CylinderGeometry(168, 225, 19, 32, 1);
  const plateauMat = new THREE.MeshStandardMaterial({
    color: '#cfb08a',
    map: desertGrainTex,
    roughness: 0.9,
    metalness: 0.02
  });
  const plateauMesh = new THREE.Mesh(plateauGeo, plateauMat);
  plateauMesh.position.set(phoenixHubOrigin.x, phoenixHubOrigin.y - 9.56, phoenixHubOrigin.z);
  plateauMesh.receiveShadow = true;
  plateauMesh.name = 'PhoenixHubPlateau';
  group.add(plateauMesh);

  // --------------------------------------------------------------------------
  // 3. CONTINUOUS ASPHALT HIGHWAY RIBBON + EMBANKMENT SKIRTS (incl. 144u launch apron!)
  // --------------------------------------------------------------------------
  const nLeadR = 16; // 16 backward slices * 9 units = 144-unit seamless asphalt behind Mi 0.0
  const leadStepR = 9;
  const nRoad = 680;
  const totalSlicesR = nLeadR + nRoad;
  const halfRoad = ROAD_WIDTH * 0.5; // 7.0
  // 4-point cross-section: left skirt (-8.4, -0.36), left edge (-7, 0), right edge (+7, 0), right skirt (+8.4, -0.36)
  const rProfileS = [-halfRoad - 1.4, -halfRoad, halfRoad, halfRoad + 1.4];
  const rProfileY = [-0.36, 0.0, 0.0, -0.36];
  const rProfileU = [0.0, 0.03, 0.97, 1.0];

  const rVerts = (totalSlicesR + 1) * 4;
  const rPos = new Float32Array(rVerts * 3);
  const rUv = new Float32Array(rVerts * 2);
  const rIdx = [];

  for (let si = 0; si <= totalSlicesR; si++) {
    let frame;
    let vCoord;
    if (si < nLeadR) {
      const distBack = (nLeadR - si) * leadStepR;
      frame = {
        pos: startFrame.pos.clone().addScaledVector(startFlatTan, -distBack),
        right: startFlatRight
      };
      vCoord = -distBack / 22;
    } else {
      const u = (si - nLeadR) / nRoad;
      frame = getFrameAtT(u);
      vCoord = (u * totalLen) / 22; // 1 texture tile every 22 world units
    }
    for (let j = 0; j < 4; j++) {
      const idx = si * 4 + j;
      rPos[idx * 3] = frame.pos.x + frame.right.x * rProfileS[j];
      rPos[idx * 3 + 1] = frame.pos.y + rProfileY[j];
      rPos[idx * 3 + 2] = frame.pos.z + frame.right.z * rProfileS[j];
      rUv[idx * 2] = rProfileU[j];
      rUv[idx * 2 + 1] = vCoord;
    }
  }

  for (let i = 0; i < totalSlicesR; i++) {
    for (let j = 0; j < 3; j++) {
      const a = i * 4 + j;
      const b = a + 1;
      const c = a + 4;
      const d = c + 1;
      rIdx.push(a, b, c);
      rIdx.push(b, d, c);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2));
  roadGeo.setIndex(rIdx);
  roadGeo.computeVertexNormals();

  const asphaltTex = createAsphaltTexture(THREE);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.84,
    metalness: 0.04
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'HighwayAsphaltRibbon';
  group.add(roadMesh);

  // --------------------------------------------------------------------------
  // 4. COLORADO RIVER + I-10 CONCRETE & STEEL BRIDGE (Mi 240.6)
  // --------------------------------------------------------------------------
  const riverShader = createRiverWaterMaterial(THREE);
  const riverLen = 780;
  const riverWidth = 74;
  const riverGeo = new THREE.PlaneGeometry(riverWidth, riverLen, 16, 48);
  riverGeo.rotateX(-Math.PI * 0.5);
  // Natural winding meander in X along Z
  const rvPos = riverGeo.getAttribute('position');
  for (let i = 0; i < rvPos.count; i++) {
    const z = rvPos.getZ(i);
    const bend = Math.sin(z * 0.011) * 26 + Math.cos(z * 0.005) * 14;
    rvPos.setX(i, rvPos.getX(i) + bend);
  }
  riverGeo.computeVertexNormals();
  const riverMesh = new THREE.Mesh(riverGeo, riverShader.material);
  riverMesh.position.set(borderFrame.pos.x, 0.0, borderFrame.pos.z);
  riverMesh.rotation.y = Math.atan2(borderFrame.right.x, borderFrame.right.z);
  riverMesh.name = 'ColoradoRiver';
  group.add(riverMesh);

  // I-10 Colorado River Bridge structure spanning Mi 238.6 -> 242.6 (merged into 2 draw calls!)
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#c4bcb0', roughness: 0.82 });
  const steelBlueMat = new THREE.MeshStandardMaterial({ color: '#45687a', roughness: 0.45, metalness: 0.55 });
  const bridgeStartM = 238.6;
  const bridgeEndM = 242.6;
  const bridgeSegs = 12;
  const bridgeConcreteParts = [];
  const bridgeSteelParts = [];
  const segMat4 = new THREE.Matrix4();
  const segQuat = new THREE.Quaternion();
  const segScale = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < bridgeSegs; i++) {
    const mA = lerp(bridgeStartM, bridgeEndM, i / bridgeSegs);
    const mB = lerp(bridgeStartM, bridgeEndM, (i + 1) / bridgeSegs);
    const fA = getPointAtMile(mA);
    const fB = getPointAtMile(mB);
    const mid = fA.pos.clone().add(fB.pos).multiplyScalar(0.5);
    const segLen = fA.pos.distanceTo(fB.pos);
    const heading = Math.atan2(fB.pos.x - fA.pos.x, fB.pos.z - fA.pos.z);

    segQuat.setFromAxisAngle(UP, heading);
    segMat4.compose(mid, segQuat, segScale);

    const pushBridgePart = (list, geo) => {
      geo.applyMatrix4(segMat4);
      list.push(geo);
    };

    const deck = new THREE.BoxGeometry(ROAD_WIDTH + 1.8, 1.4, segLen + 0.4);
    deck.translate(0, -0.75, 0);
    pushBridgePart(bridgeConcreteParts, deck);

    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.55, 1.15, segLen + 0.2);
      rail.translate(side * (halfRoad + 0.55), 0.58, 0);
      pushBridgePart(bridgeConcreteParts, rail);

      const girder = new THREE.BoxGeometry(0.32, 0.35, segLen + 0.2);
      girder.translate(side * (halfRoad + 0.65), 1.65, 0);
      pushBridgePart(bridgeSteelParts, girder);

      const post = new THREE.BoxGeometry(0.28, 1.2, 0.28);
      post.translate(side * (halfRoad + 0.65), 1.1, 0);
      pushBridgePart(bridgeSteelParts, post);
    }

    if (i % 2 === 1 && i < bridgeSegs - 1) {
      for (const side of [-4.2, 4.2]) {
        const pier = new THREE.CylinderGeometry(0.85, 1.15, 14.5, 8);
        pier.translate(side, -8.2, 0);
        pushBridgePart(bridgeConcreteParts, pier);
      }
      const capBeam = new THREE.BoxGeometry(11.6, 1.1, 1.8);
      capBeam.translate(0, -1.7, 0);
      pushBridgePart(bridgeConcreteParts, capBeam);
    }
  }
  const bridgeConcreteMesh = new THREE.Mesh(mergeGeometries(THREE, bridgeConcreteParts), concreteMat);
  bridgeConcreteMesh.castShadow = true;
  bridgeConcreteMesh.receiveShadow = true;
  bridgeConcreteMesh.name = 'ColoradoRiverBridgeConcrete';
  const bridgeSteelMesh = new THREE.Mesh(mergeGeometries(THREE, bridgeSteelParts), steelBlueMat);
  bridgeSteelMesh.name = 'ColoradoRiverBridgeSteel';
  group.add(bridgeConcreteMesh, bridgeSteelMesh);

  // --------------------------------------------------------------------------
  // 5. MAJESTIC SCULPTED MOUNTAIN MASSIFS (San Gabriel, San Jacinto, Camelback!)
  // --------------------------------------------------------------------------
  // San Gabriel Mountains north (-Z) of LA / Burbank
  const sanGabriel = buildMountainRangeMesh(THREE, {
    width: 980,
    depth: 360,
    peaks: [
      { x: -240, z: -20, rx: 140, rz: 95, h: 118 },
      { x: -30, z: 10, rx: 165, rz: 105, h: 145 },
      { x: 210, z: -15, rx: 155, rz: 100, h: 132 }
    ],
    baseColor: '#786858',
    midColor: '#5c5560',
    topColor: '#9b97a0',
    seed: 11.4
  });
  sanGabriel.position.set(420, 4, -275);
  group.add(sanGabriel);

  // Mt. San Gorgonio (North of Banning Pass)
  const sanGorgonio = buildMountainRangeMesh(THREE, {
    width: 680,
    depth: 320,
    peaks: [
      { x: -90, z: 0, rx: 140, rz: 100, h: 175 },
      { x: 110, z: -25, rx: 130, rz: 95, h: 150 }
    ],
    baseColor: '#96765c',
    midColor: '#695965',
    topColor: '#d9d3ce', // subtle cool alpine crest
    seed: 22.8
  });
  sanGorgonio.position.set(1180, 10, -195);
  group.add(sanGorgonio);

  // Mt. San Jacinto (South of Palm Springs / Banning Pass — dramatic wall!)
  const sanJacinto = buildMountainRangeMesh(THREE, {
    width: 660,
    depth: 320,
    peaks: [
      { x: -70, z: -10, rx: 145, rz: 100, h: 192 },
      { x: 120, z: 25, rx: 130, rz: 90, h: 158 }
    ],
    baseColor: '#a87556',
    midColor: '#735159',
    topColor: '#c9b4a8',
    seed: 33.1
  });
  sanJacinto.position.set(1360, 8, 455);
  group.add(sanJacinto);

  // Harcuvar & Vulture Peak Red-Rock Ridge (Scenic US-60 iconic WPA backdrop!)
  const harcuvar = buildMountainRangeMesh(THREE, {
    width: 820,
    depth: 320,
    peaks: [
      { x: -210, z: 0, rx: 115, rz: 85, h: 138 },
      { x: 0, z: -20, rx: 120, rz: 80, h: 152 },
      { x: 220, z: 15, rx: 105, rz: 80, h: 128 }
    ],
    baseColor: '#9c4c34',
    midColor: '#c65c36',
    topColor: '#e5954b',
    seed: 60.5
  });
  harcuvar.position.set(3640, 14, -365);
  group.add(harcuvar);

  // Iconic Camelback Mountain Silhouette behind Phoenix NE (well outside ±165 campus!)
  const camelback = buildMountainRangeMesh(THREE, {
    width: 460,
    depth: 220,
    peaks: [
      { x: -110, z: 12, rx: 46, rz: 42, h: 66 },  // "Camel Head" (west end)
      { x: -10, z: 0, rx: 92, rz: 64, h: 124 },   // Iconic Camel Hump summit
      { x: 105, z: -8, rx: 75, rz: 58, h: 86 }    // East tail ridge
    ],
    baseColor: '#8a4636',
    midColor: '#ba5a3a',
    topColor: '#df8c52',
    seed: 88.2
  });
  camelback.position.set(phoenixHubOrigin.x + 115, phoenixHubOrigin.y - 4, phoenixHubOrigin.z - 335);
  camelback.rotation.y = -0.18;
  camelback.name = 'CamelbackMountain';
  group.add(camelback);

  // --------------------------------------------------------------------------
  // 6. ICONIC ROADSIDE LANDMARKS, GAS CANOPIES, ARCHES & DETOURS
  // --------------------------------------------------------------------------
  const emissiveMats = [];
  const flashingMats = [];

  // (a) Overhead Green California Freeway Sign (Mi 3.2)
  const fwyTex = createSignTexture(THREE, {
    width: 640,
    height: 192,
    bg: '#136040',
    borderColor: '#f6f3ea',
    borderWidth: 10,
    drawExtra: (ctx, w, h) => {
      // Classic Interstate 10 shield on the left
      ctx.fillStyle = '#c82428';
      ctx.fillRect(36, 36, 86, 26);
      ctx.fillStyle = '#184b8e';
      ctx.fillRect(36, 62, 86, 78);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 36, 86, 104);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '900 44px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('10', 79, 108);
    },
    lines: [
      {
        text: 'I-10 EAST · PHOENIX 386',
        x: 0.57,
        y: 0.42,
        color: '#faf6ee',
        font: '900 38px "Space Grotesk", system-ui, sans-serif'
      },
      {
        text: 'BURBANK  ·  PALM DESERT  ·  QUARTZSITE',
        x: 0.57,
        y: 0.74,
        color: '#d8f3e4',
        font: '700 20px "Inter", system-ui, sans-serif'
      }
    ]
  });
  const fwySign = buildOverheadHighwayGantry(THREE, fwyTex, 21, 9.0);
  orientOnRoad(fwySign, getPointAtMile(3.2), 0, 0);
  group.add(fwySign);

  // (b) Costco #677 Burbank (Mi 7.5, right shoulder)
  const costcoBurbank = buildGasStation(
    THREE,
    {
      brand: 'costco',
      canopyTitle: 'COSTCO GAS #677 · BURBANK',
      pylonBrand: 'COSTCO #677',
      pylonPrice: '$4.839',
      pylonSub1: 'REG 87 · SPLASH 11G',
      pylonSub2: 'OPENS 5:30 AM PT'
    },
    emissiveMats
  );
  orientOnRoad(costcoBurbank, getPointAtMile(7.5), ROAD_WIDTH * 0.5 + 4.5, 0);
  costcoBurbank.name = 'CostcoBurbank';
  group.add(costcoBurbank);

  // (c) Whitewater Rest Area CLOSED (Mi 106, right shoulder)
  const whitewaterClosed = buildClosedDetourBarricade(
    THREE,
    'WHITEWATER REST AREA',
    'CLOSED · USE PALM DESERT COSTCO',
    flashingMats
  );
  orientOnRoad(whitewaterClosed, getPointAtMile(106.0), ROAD_WIDTH * 0.5 + 1.5, 0);
  group.add(whitewaterClosed);

  // (d) Costco #441 Palm Desert (Mi 128.8, right shoulder)
  const costcoPalmDesert = buildGasStation(
    THREE,
    {
      brand: 'costco',
      canopyTitle: 'COSTCO GAS #441 · PALM DESERT',
      pylonBrand: 'COSTCO #441',
      pylonPrice: '$4.159',
      pylonSub1: 'CHEAPEST CA REG 87',
      pylonSub2: '-30¢ VS FONTANA + RESTROOMS'
    },
    emissiveMats
  );
  orientOnRoad(costcoPalmDesert, getPointAtMile(128.8), ROAD_WIDTH * 0.5 + 4.5, 0);
  costcoPalmDesert.name = 'CostcoPalmDesert';
  group.add(costcoPalmDesert);

  // (e) Box Canyon Rd — CLOSED (Mi 158.0, right shoulder)
  const boxCanyonClosed = buildClosedDetourBarricade(
    THREE,
    'BOX CANYON RD — CLOSED',
    'CYCLONE RACHEL FLOOD · STAY ON I-10!',
    flashingMats
  );
  orientOnRoad(boxCanyonClosed, getPointAtMile(158.0), ROAD_WIDTH * 0.5 + 1.5, 0);
  boxCanyonClosed.name = 'BoxCanyonClosed';
  group.add(boxCanyonClosed);

  // (f) Iconic WELCOME TO ARIZONA Arch (Mi 242.4, east end of Colorado River Bridge!)
  const azArch = buildArizonaWelcomeArch(THREE, emissiveMats);
  orientOnRoad(azArch, getPointAtMile(242.5), 0, 0);
  azArch.name = 'WelcomeToArizonaArch';
  group.add(azArch);

  // (g) Dome Rock Construction Advisory Sign (Mi 245.5, left shoulder)
  const domeRockSign = buildRoadsideBillboard(
    THREE,
    {
      width: 512,
      height: 256,
      bg: '#f28b1d',
      borderColor: '#1b1815',
      borderWidth: 12,
      boardW: 7.4,
      boardH: 3.7,
      yCenter: 4.5,
      lines: [
        { text: 'DOME ROCK WORK ZONE', y: 0.35, color: '#1b1815', font: '900 34px "Space Grotesk", sans-serif' },
        { text: '1-LANE MERGE AHEAD', y: 0.68, color: '#1b1815', font: '800 32px "Space Grotesk", sans-serif' }
      ]
    },
    emissiveMats
  );
  orientOnRoad(domeRockSign, getPointAtMile(245.2), -(ROAD_WIDTH * 0.5 + 5.5), 0);
  group.add(domeRockSign);

  // (h) Warning Sign: PILOT [E15] — SKIP! (Mi 253.8, right shoulder)
  const pilotSkipSign = buildRoadsideBillboard(
    THREE,
    {
      width: 512,
      height: 256,
      bg: '#1c1816',
      headerBg: '#d43628',
      headerRatio: 0.34,
      borderColor: '#f5b83d',
      borderWidth: 10,
      boardW: 9.2,
      boardH: 4.6,
      yCenter: 5.4,
      lines: [
        { text: '⚠ FUEL ALERT · EXIT 17', y: 0.18, color: '#ffffff', font: '900 32px "Space Grotesk", sans-serif' },
        { text: 'PILOT [E15] — SKIP!', y: 0.55, color: '#fbbf24', font: '900 44px "Space Grotesk", sans-serif' },
        { text: "LOVE'S #286 PURE REG 87 · 3 MI AHEAD", y: 0.82, color: '#faf6ee', font: '700 22px "Inter", sans-serif' }
      ]
    },
    emissiveMats
  );
  orientOnRoad(pilotSkipSign, getPointAtMile(253.8), ROAD_WIDTH * 0.5 + 6.5, 0);
  group.add(pilotSkipSign);

  // (i) Crown Jewel: Love's #286 Quartzsite Travel Center (Mi 257.2, right shoulder)
  const lovesQuartzsite = buildGasStation(
    THREE,
    {
      brand: 'loves',
      canopyTitle: "LOVE'S #286 · QUARTZSITE · EXIT 17",
      pylonBrand: "LOVE'S #286",
      pylonPrice: '$3.099',
      pylonSub1: 'PURE REG 87 ★ FILL 100%',
      pylonSub2: 'BEST PRICE · SKIP PILOT E15'
    },
    emissiveMats
  );
  orientOnRoad(lovesQuartzsite, getPointAtMile(257.2), ROAD_WIDTH * 0.5 + 4.8, 0);
  lovesQuartzsite.name = 'LovesQuartzsite';
  group.add(lovesQuartzsite);

  // (j) Historic Wickenburg Western Welcome Arch (Mi 349.8)
  const wickenburgArch = buildWickenburgWesternArch(THREE, emissiveMats);
  orientOnRoad(wickenburgArch, getPointAtMile(349.8), 0, 0);
  wickenburgArch.name = 'HistoricWickenburgArch';
  group.add(wickenburgArch);

  // (k) Phoenix Gateway Overhead Sign (Mi 396.5)
  const phxTex = createSignTexture(THREE, {
    width: 640,
    height: 192,
    bg: '#135742',
    borderColor: '#f6f2e8',
    borderWidth: 10,
    lines: [
      { text: 'DOWNTOWN PHOENIX · BASECAMP', y: 0.40, color: '#faf6ee', font: '900 36px "Space Grotesk", sans-serif' },
      { text: 'CENTRAL STATION 8\'2"  ·  PCC AMERICAFEST  ·  SONESTA', y: 0.74, color: '#f5cb75', font: '700 20px "Inter", sans-serif' }
    ]
  });
  const phxSign = buildOverheadHighwayGantry(THREE, phxTex, 21, 9.2);
  orientOnRoad(phxSign, getPointAtMile(396.5), 0, 0);
  group.add(phxSign);

  // --------------------------------------------------------------------------
  // 7. INSTANCED BIOME ASSETS (60 FPS! Palms, Wind Turbines, Saguaros, Mesas, Cones)
  // --------------------------------------------------------------------------
  const rand = mulberry32(20261216);
  const dummy = new THREE.Object3D();
  const instColor = new THREE.Color();

  // Helper to place an instance safely outside road width & outside Phoenix hub center
  function sampleCorridorSpot(minMile, maxMile, minLat, maxLat, sideChoice = 0) {
    const mile = lerp(minMile, maxMile, rand());
    const u = getTFromMile(mile);
    const frame = getFrameAtT(u);
    const side = sideChoice !== 0 ? sideChoice : rand() < 0.5 ? -1 : 1;
    const lat = side * lerp(minLat, maxLat, rand());
    const wx = frame.pos.x + frame.right.x * lat;
    const wz = frame.pos.z + frame.right.z * lat;

    // Keep clear of gas station pull-offs and Phoenix campus center
    if (Math.hypot(wx - phoenixHubOrigin.x, wz - phoenixHubOrigin.z) < 158) return null;
    if (Math.abs(mile - 240.6) < 4.5) return null; // keep out of Colorado River water
    if (side > 0 && Math.abs(lat) < 62) {
      for (const p of flatPads) {
        if (Math.abs(u - p.t) < p.halfT * 1.4) return null;
      }
    }

    const wy = evaluateTerrainHeight(wx, wz, u, frame.pos.y, lat);
    return { wx, wy, wz, u, mile, frame, lat };
  }

  // 7A. SAN GORGONIO SPINNING WIND TURBINES (36 turbines, 3 InstancedMeshes!)
  const turbineCount = 36;
  const turbineData = [];
  const towerGeo = new THREE.CylinderGeometry(0.42, 1.05, 30, 8);
  towerGeo.translate(0, 15, 0);
  const nacelleGeo = new THREE.BoxGeometry(1.5, 1.5, 3.8);
  const rotorGeo = buildTurbineRotorGeometry(THREE);

  const turbineWhiteMat = new THREE.MeshStandardMaterial({ color: '#f3f1eb', roughness: 0.42, metalness: 0.12 });
  const turbineTowers = new THREE.InstancedMesh(towerGeo, turbineWhiteMat, turbineCount);
  const turbineNacelles = new THREE.InstancedMesh(nacelleGeo, turbineWhiteMat, turbineCount);
  const turbineRotors = new THREE.InstancedMesh(rotorGeo, turbineWhiteMat, turbineCount);
  turbineTowers.castShadow = true;

  let tIdxCount = 0;
  for (let i = 0; i < turbineCount; i++) {
    const mile = lerp(80, 114, i / (turbineCount - 1)) + (rand() - 0.5) * 1.6;
    const u = getTFromMile(mile);
    const frame = getFrameAtT(u);
    const side = i % 2 === 0 ? -1 : 1;
    const lat = side * (28 + (i % 4) * 26 + rand() * 18);
    const wx = frame.pos.x + frame.right.x * lat;
    const wz = frame.pos.z + frame.right.z * lat;
    const wy = evaluateTerrainHeight(wx, wz, u, frame.pos.y, lat);
    const scale = 0.85 + rand() * 0.42;
    const yaw = -Math.PI * 0.45 + (rand() - 0.5) * 0.25; // Facing prevailing San Gorgonio pass wind

    dummy.position.set(wx, wy - 0.8, wz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    turbineTowers.setMatrixAt(tIdxCount, dummy.matrix);

    const hubY = wy - 0.8 + 30 * scale;
    dummy.position.set(wx, hubY, wz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    turbineNacelles.setMatrixAt(tIdxCount, dummy.matrix);

    const spinPhase = rand() * Math.PI * 2;
    const spinSpeed = 1.45 + rand() * 0.95;
    turbineData.push({ x: wx, y: hubY, z: wz, yaw, scale, phase: spinPhase, speed: spinSpeed });

    // Initial rotor matrix
    dummy.position.set(wx + Math.sin(yaw) * 1.9 * scale, hubY, wz + Math.cos(yaw) * 1.9 * scale);
    dummy.rotation.set(0, yaw, spinPhase);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    turbineRotors.setMatrixAt(tIdxCount, dummy.matrix);

    tIdxCount++;
  }
  turbineTowers.instanceMatrix.needsUpdate = true;
  turbineNacelles.instanceMatrix.needsUpdate = true;
  turbineRotors.instanceMatrix.needsUpdate = true;
  group.add(turbineTowers, turbineNacelles, turbineRotors);

  // 7B. CALIFORNIA FAN PALMS (Studio City launch apron + LA / Burbank) + DATE PALMS (Palm Desert + Phoenix Boulevard!)
  const palmSpots = [];
  // Studio City launch lead-in palms behind Mi 0.0 so Chase/Orbit views look lush in all 360°
  for (let d = 14; d <= 112; d += 19.5) {
    for (const side of [-1, 1]) {
      const lat = side * (ROAD_WIDTH * 0.5 + 6.5 + rand() * 8);
      const wx = startFrame.pos.x - startFlatTan.x * d + startFlatRight.x * lat;
      const wz = startFrame.pos.z - startFlatTan.z * d + startFlatRight.z * lat;
      const wy = evaluateTerrainHeight(wx, wz, 0, startFrame.pos.y, lat);
      palmSpots.push({ wx, wy, wz, h: 12.5 + rand() * 5, lean: (rand() - 0.5) * 0.1 });
    }
  }
  // LA / Burbank fan palms
  for (let i = 0; i < 85; i++) {
    const sp = sampleCorridorSpot(0.5, 56, 12, 65);
    if (sp) palmSpots.push({ ...sp, h: 12 + rand() * 7, lean: (rand() - 0.5) * 0.14 });
  }
  // Palm Desert / Coachella palms
  for (let i = 0; i < 55; i++) {
    const sp = sampleCorridorSpot(115, 146, 13, 68);
    if (sp) palmSpots.push({ ...sp, h: 10 + rand() * 6, lean: (rand() - 0.5) * 0.12 });
  }
  // Phoenix Palm-Lined Boulevard Entry (neat symmetrical avenue Mi 386 -> 402.5!)
  for (let m = 385; m <= 401.5; m += 1.65) {
    const frame = getPointAtMile(m);
    for (const side of [-1, 1]) {
      const lat = side * (ROAD_WIDTH * 0.5 + 5.2);
      const wx = frame.pos.x + frame.right.x * lat;
      const wz = frame.pos.z + frame.right.z * lat;
      palmSpots.push({ wx, wy: frame.pos.y - 0.1, wz, h: 12.5, lean: side * 0.04 });
    }
  }

  const palmTrunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 1, 7);
  palmTrunkGeo.translate(0, 0.5, 0);
  const palmCrownGeo = buildPalmCrownGeometry(THREE, true);
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: '#7d634d', roughness: 0.92 });
  const palmCrownMat = new THREE.MeshStandardMaterial({ color: '#4c7542', roughness: 0.78 });

  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmSpots.length);
  const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmSpots.length);
  palmTrunks.castShadow = true;

  palmSpots.forEach((p, idx) => {
    const yaw = rand() * Math.PI * 2;
    dummy.position.set(p.wx, p.wy - 0.2, p.wz);
    dummy.rotation.set(p.lean, yaw, p.lean * 0.5);
    dummy.scale.set(1, p.h, 1);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.wx + Math.sin(p.lean * 0.5) * p.h * 0.1, p.wy - 0.2 + p.h, p.wz + Math.sin(p.lean) * p.h * 0.1);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(0.85 + (p.h / 16) * 0.35);
    dummy.updateMatrix();
    palmCrowns.setMatrixAt(idx, dummy.matrix);
  });
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmCrowns.instanceMatrix.needsUpdate = true;
  group.add(palmTrunks, palmCrowns);

  // 7C. HUNDREDS OF MULTI-ARMED 3D SAGUARO CACTI (3 Variants via InstancedMesh!)
  const saguaroMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84, metalness: 0.02 });
  const saguaroPalette = ['#4b7340', '#587f47', '#3f6538', '#66874a'];

  for (let variant = 0; variant < 3; variant++) {
    const count = variant === 0 ? 185 : variant === 1 ? 140 : 125; // 450 iconic Saguaros!
    const spots = [];
    let guard = 0;
    while (spots.length < count && guard < count * 4) {
      guard++;
      // Concentrated heavily along Scenic US-60 Sonoran Desert (Mi 265..388), with early scouts near Quartzsite
      const minM = rand() < 0.12 ? 248 : 268;
      const maxM = 386;
      const sp = sampleCorridorSpot(minM, maxM, 11.5, 165);
      if (sp) spots.push(sp);
    }

    const sGeo = buildSaguaroGeometry(THREE, variant);
    const sMesh = new THREE.InstancedMesh(sGeo, saguaroMat, spots.length);
    sMesh.castShadow = true;

    spots.forEach((sp, i) => {
      const sc = 0.72 + rand() * 0.68;
      dummy.position.set(sp.wx, sp.wy - 0.35, sp.wz);
      dummy.rotation.set((rand() - 0.5) * 0.07, rand() * Math.PI * 2, (rand() - 0.5) * 0.07);
      dummy.scale.set(sc * (0.92 + rand() * 0.16), sc, sc * (0.92 + rand() * 0.16));
      dummy.updateMatrix();
      sMesh.setMatrixAt(i, dummy.matrix);

      instColor.set(saguaroPalette[i % saguaroPalette.length]);
      sMesh.setColorAt(i, instColor);
    });
    sMesh.instanceMatrix.needsUpdate = true;
    if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
    group.add(sMesh);
  }

  // 7D. PRICKLY PEAR CLUSTERS & AGAVE ROSETTES (Sonoran / Mojave foreground texture!)
  const ppSpots = [];
  for (let i = 0; i < 240; i++) {
    const sp = sampleCorridorSpot(135, 385, 10.5, 72);
    if (sp) ppSpots.push(sp);
  }
  const ppMesh = new THREE.InstancedMesh(
    buildPricklyPearGeometry(THREE),
    new THREE.MeshStandardMaterial({ color: '#5c844a', roughness: 0.85 }),
    ppSpots.length
  );
  ppSpots.forEach((sp, i) => {
    const sc = 0.7 + rand() * 0.75;
    dummy.position.set(sp.wx, sp.wy - 0.1, sp.wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    ppMesh.setMatrixAt(i, dummy.matrix);
  });
  ppMesh.instanceMatrix.needsUpdate = true;
  group.add(ppMesh);

  const agaveSpots = [];
  for (let i = 0; i < 260; i++) {
    const sp = sampleCorridorSpot(55, 388, 10.5, 85);
    if (sp) agaveSpots.push(sp);
  }
  const agaveMesh = new THREE.InstancedMesh(
    buildAgaveGeometry(THREE),
    new THREE.MeshStandardMaterial({ color: '#4f765a', roughness: 0.82 }),
    agaveSpots.length
  );
  agaveSpots.forEach((sp, i) => {
    const sc = 0.65 + rand() * 0.85;
    dummy.position.set(sp.wx, sp.wy - 0.12, sp.wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    agaveMesh.setMatrixAt(i, dummy.matrix);
  });
  agaveMesh.instanceMatrix.needsUpdate = true;
  group.add(agaveMesh);

  // 7E. DESERT SCRUB & COLORADO RIVER TAMARISK GREENERY
  const scrubSpots = [];
  for (let i = 0; i < 340; i++) {
    const sp = sampleCorridorSpot(8, 392, 10.5, 115);
    if (sp) scrubSpots.push({ ...sp, river: false });
  }
  // Extra lush riverbanks right alongside the Colorado River!
  for (let i = 0; i < 65; i++) {
    const zOff = (rand() - 0.5) * 340;
    const bankSide = rand() < 0.5 ? -1 : 1;
    const xBank = bankSide * (riverWidth * 0.5 + 4 + rand() * 24);
    const rot = Math.atan2(borderFrame.right.x, borderFrame.right.z);
    const wx = borderFrame.pos.x + xBank * Math.cos(rot) + zOff * Math.sin(rot);
    const wz = borderFrame.pos.z - xBank * Math.sin(rot) + zOff * Math.cos(rot);
    if (Math.abs(zOff) > 12) {
      scrubSpots.push({ wx, wy: 0.4 + rand() * 1.4, wz, river: true });
    }
  }
  const scrubGeo = new THREE.DodecahedronGeometry(1.15, 0);
  scrubGeo.scale(1.25, 0.72, 1.15);
  const scrubMesh = new THREE.InstancedMesh(
    scrubGeo,
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }),
    scrubSpots.length
  );
  scrubSpots.forEach((sp, i) => {
    const sc = sp.river ? 1.4 + rand() * 1.8 : 0.55 + rand() * 1.05;
    dummy.position.set(sp.wx, sp.wy + sc * 0.25, sp.wz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.75 + rand() * 0.4), sc);
    dummy.updateMatrix();
    scrubMesh.setMatrixAt(i, dummy.matrix);
    instColor.set(sp.river ? '#3f7646' : i % 2 === 0 ? '#747f4d' : '#8d8354');
    scrubMesh.setColorAt(i, instColor);
  });
  scrubMesh.instanceMatrix.needsUpdate = true;
  if (scrubMesh.instanceColor) scrubMesh.instanceColor.needsUpdate = true;
  group.add(scrubMesh);

  // 7F. LAYERED RED-ROCK TERRACOTTA MESAS (2 Variants via InstancedMesh!)
  const mesaMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true
  });
  for (let variant = 0; variant < 2; variant++) {
    const mesaSpots = [];
    const target = variant === 0 ? 22 : 16;
    let guard = 0;
    while (mesaSpots.length < target && guard < 120) {
      guard++;
      // Iconic red mesas mostly from Coachella/Mojave through US-60 Sonoran Desert!
      const minM = rand() < 0.22 ? 150 : 255;
      const maxM = 376;
      const sp = sampleCorridorSpot(minM, maxM, 92, 245);
      if (sp) mesaSpots.push(sp);
    }
    const mesaGeo = buildMesaGeometry(THREE, variant);
    const mesaInst = new THREE.InstancedMesh(mesaGeo, mesaMat, mesaSpots.length);
    mesaInst.castShadow = true;
    mesaInst.receiveShadow = true;

    mesaSpots.forEach((sp, i) => {
      const sx = 0.8 + rand() * 1.15;
      const sy = 0.7 + rand() * 1.25;
      const sz = 0.8 + rand() * 1.15;
      dummy.position.set(sp.wx, sp.wy - 4.0, sp.wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesaInst.setMatrixAt(i, dummy.matrix);
    });
    mesaInst.instanceMatrix.needsUpdate = true;
    group.add(mesaInst);
  }

  // 7G. DESERT BOULDERS (InstancedMesh)
  const boulderSpots = [];
  for (let i = 0; i < 220; i++) {
    const sp = sampleCorridorSpot(35, 385, 11, 130);
    if (sp) boulderSpots.push(sp);
  }
  const boulderGeo = new THREE.DodecahedronGeometry(1.5, 0);
  const boulderMesh = new THREE.InstancedMesh(
    boulderGeo,
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true }),
    boulderSpots.length
  );
  boulderSpots.forEach((sp, i) => {
    const sc = 0.55 + rand() * 2.1;
    dummy.position.set(sp.wx, sp.wy + sc * 0.25, sp.wz);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.set(sc * 1.2, sc * 0.72, sc);
    dummy.updateMatrix();
    boulderMesh.setMatrixAt(i, dummy.matrix);
    instColor.set(sp.mile > 260 ? '#b26240' : '#9c8369');
    boulderMesh.setColorAt(i, instColor);
  });
  boulderMesh.instanceMatrix.needsUpdate = true;
  if (boulderMesh.instanceColor) boulderMesh.instanceColor.needsUpdate = true;
  group.add(boulderMesh);

  // 7H. DOME ROCK ORANGE 1-LANE CONSTRUCTION CONES (Mi 245.5 -> 250.5, InstancedMesh!)
  const coneCount = 46;
  const coneParts = [];
  const coneBase = new THREE.BoxGeometry(0.75, 0.12, 0.75);
  coneBase.translate(0, 0.06, 0);
  const coneBody = new THREE.ConeGeometry(0.32, 1.15, 8);
  coneBody.translate(0, 0.65, 0);
  coneParts.push(coneBase, coneBody);
  const coneGeo = mergeGeometries(THREE, coneParts);
  const coneMesh = new THREE.InstancedMesh(
    coneGeo,
    new THREE.MeshStandardMaterial({
      color: '#ff5e14',
      roughness: 0.45,
      emissive: new THREE.Color('#ff4800'),
      emissiveIntensity: 0.18
    }),
    coneCount
  );
  for (let i = 0; i < coneCount; i++) {
    const frac = i / (coneCount - 1);
    const mile = lerp(245.6, 250.8, frac);
    const frame = getPointAtMile(mile);
    // Smooth taper from left shoulder (-6.2) into centerline (-0.8) and back out, leaving right lane wide open!
    const taper = smoothstep(0, 0.16, frac) * (1 - smoothstep(0.84, 1.0, frac));
    const lat = lerp(-6.2, -0.7, taper);
    dummy.position.set(frame.pos.x + frame.right.x * lat, frame.pos.y, frame.pos.z + frame.right.z * lat);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    coneMesh.setMatrixAt(i, dummy.matrix);
  }
  coneMesh.instanceMatrix.needsUpdate = true;
  group.add(coneMesh);

  // 7I. PHOENIX BOULEVARD WARM STREETLAMPS (Mi 386 -> 401.5, 2 InstancedMeshes!)
  const lampList = [];
  for (let m = 386; m <= 401.5; m += 2.6) {
    const frame = getPointAtMile(m);
    for (const side of [-1, 1]) {
      lampList.push({ frame, side });
    }
  }
  const lampPoleGeo = new THREE.CylinderGeometry(0.12, 0.18, 8.6, 6);
  lampPoleGeo.translate(0, 4.3, 0);
  const lampPoleMesh = new THREE.InstancedMesh(
    lampPoleGeo,
    new THREE.MeshStandardMaterial({ color: '#393c42', metalness: 0.6, roughness: 0.4 }),
    lampList.length
  );
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe3a3',
    emissive: new THREE.Color('#ffad42'),
    emissiveIntensity: 0.6
  });
  emissiveMats.push({ mat: lampBulbMat, day: 0.1, night: 2.2 });
  const lampBulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 7, 5), lampBulbMat, lampList.length);

  lampList.forEach(({ frame, side }, i) => {
    const lat = side * (ROAD_WIDTH * 0.5 + 1.8);
    const wx = frame.pos.x + frame.right.x * lat;
    const wz = frame.pos.z + frame.right.z * lat;
    dummy.position.set(wx, frame.pos.y, wz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lampPoleMesh.setMatrixAt(i, dummy.matrix);

    const inLat = side * (ROAD_WIDTH * 0.5 + 0.8);
    dummy.position.set(frame.pos.x + frame.right.x * inLat, frame.pos.y + 8.5, frame.pos.z + frame.right.z * inLat);
    dummy.updateMatrix();
    lampBulbMesh.setMatrixAt(i, dummy.matrix);
  });
  lampPoleMesh.instanceMatrix.needsUpdate = true;
  lampBulbMesh.instanceMatrix.needsUpdate = true;
  group.add(lampPoleMesh, lampBulbMesh);

  // --------------------------------------------------------------------------
  // 8. DISTANT ILLUMINATED PHOENIX DOWNTOWN SKYLINE (Outside ±230 campus!)
  // --------------------------------------------------------------------------
  const skylineGroup = new THREE.Group();
  skylineGroup.name = 'DistantPhoenixSkyline';
  const winTex = createSkyscraperWindowTexture(THREE);
  const towerMat = new THREE.MeshStandardMaterial({
    color: '#2c2c3c',
    roughness: 0.55,
    metalness: 0.35,
    emissive: new THREE.Color('#ffcf87'),
    emissiveMap: winTex,
    emissiveIntensity: 0.35
  });
  emissiveMats.push({ mat: towerMat, day: 0.08, night: 1.35 });

  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#ff3b30',
    emissive: new THREE.Color('#ff2211'),
    emissiveIntensity: 1.8
  });
  flashingMats.push(beaconMat);

  // Arranged as an atmospheric skyline crescent east/southeast/northeast of Phoenix Hub (radius 255..370)
  // Merged into 3 draw calls (towers, spires, aviation beacons) for effortless 60 FPS!
  const skylineSpecs = [
    [265, -145, 22, 78, 20],
    [295, -95, 26, 118, 24],
    [275, -45, 24, 96, 22],
    [310, 5, 28, 134, 26],   // Tallest Chase Tower-style silhouette!
    [285, 55, 24, 108, 22],
    [305, 108, 25, 88, 24],
    [260, 158, 22, 68, 20],
    [340, -55, 22, 86, 20],
    [345, 38, 24, 94, 22],
    [215, -210, 20, 62, 18],
    [225, 205, 22, 66, 20]
  ];
  const towerParts = [];
  const spireParts = [];
  const beaconParts = [];
  for (const [dx, dz, bw, bh, bd] of skylineSpecs) {
    const tx = phoenixHubOrigin.x + dx;
    const ty = phoenixHubOrigin.y - 4 + bh * 0.5;
    const tz = phoenixHubOrigin.z + dz;
    const tg = new THREE.BoxGeometry(bw, bh, bd);
    tg.translate(tx, ty, tz);
    towerParts.push(tg);

    if (bh >= 95) {
      const sg = new THREE.CylinderGeometry(0.3, 0.8, 16, 6);
      sg.translate(tx, ty + bh * 0.5 + 8, tz);
      spireParts.push(sg);
      const bg = new THREE.SphereGeometry(1.1, 6, 5);
      bg.translate(tx, ty + bh * 0.5 + 16, tz);
      beaconParts.push(bg);
    }
  }
  skylineGroup.add(
    new THREE.Mesh(mergeGeometries(THREE, towerParts), towerMat),
    new THREE.Mesh(
      mergeGeometries(THREE, spireParts),
      new THREE.MeshStandardMaterial({ color: '#58606e', metalness: 0.6, roughness: 0.4 })
    ),
    new THREE.Mesh(mergeGeometries(THREE, beaconParts), beaconMat)
  );
  group.add(skylineGroup);

  // --------------------------------------------------------------------------
  // 9. DYNAMIC SKY DOME, SUN DIRECTIONAL LIGHT & HEMISPHERE LIGHT
  // --------------------------------------------------------------------------
  const sky = createDynamicSkyDome(THREE);
  group.add(sky.mesh);

  const hemiLight = new THREE.HemisphereLight('#f3b391', '#7a5344', 1.0);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#ffd29d', 1.8);
  sunLight.castShadow = true;
  const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const shadowSz = isMobile ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSz, shadowSz);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 420;
  const frustum = 95;
  sunLight.shadow.camera.left = -frustum;
  sunLight.shadow.camera.right = frustum;
  sunLight.shadow.camera.top = frustum;
  sunLight.shadow.camera.bottom = -frustum;
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.04;
  group.add(sunLight);
  group.add(sunLight.target);

  // Subtle warm ambient fill so deep shadow faces stay painterly (WPA vibe, never crushed pitch black)
  const ambientFill = new THREE.AmbientLight('#4d3b38', 0.22);
  group.add(ambientFill);

  // 4 Time-of-Day Keyframes: Dawn (0.0) -> Midday Desert (0.35) -> WPA Golden Hour (0.72) -> Phoenix Twilight (1.0)
  const moodKeyframes = [
    {
      t: 0.0,
      zenith: new THREE.Color('#23415c'),
      mid: new THREE.Color('#a86472'),
      horizon: new THREE.Color('#f6b07b'),
      ground: new THREE.Color('#4a3028'),
      sunColor: new THREE.Color('#ffe0a8'),
      lightColor: new THREE.Color('#ffd099'),
      lightInt: 1.75,
      hemiSky: new THREE.Color('#f2b494'),
      hemiGnd: new THREE.Color('#7a5344'),
      hemiInt: 0.95,
      fogColor: new THREE.Color('#e3a788'),
      fogDensity: 0.00072,
      cloudTint: new THREE.Color('#f7b585'),
      cloudOpacity: 0.42,
      rays: 0.24,
      stars: 0.0,
      sunElev: 0.20,
      sunAzim: 0.14
    },
    {
      t: 0.35,
      zenith: new THREE.Color('#1a5c82'),
      mid: new THREE.Color('#4b9cb3'),
      horizon: new THREE.Color('#d9e2ce'),
      ground: new THREE.Color('#8c6848'),
      sunColor: new THREE.Color('#fff6db'),
      lightColor: new THREE.Color('#fff4d8'),
      lightInt: 2.15,
      hemiSky: new THREE.Color('#8ecce0'),
      hemiGnd: new THREE.Color('#c28755'),
      hemiInt: 1.12,
      fogColor: new THREE.Color('#d8c7ad'),
      fogDensity: 0.00050,
      cloudTint: new THREE.Color('#faf6ed'),
      cloudOpacity: 0.28,
      rays: 0.10,
      stars: 0.0,
      sunElev: 0.92,
      sunAzim: 0.78
    },
    {
      t: 0.72,
      zenith: new THREE.Color('#204a5e'),
      mid: new THREE.Color('#c85c3a'),
      horizon: new THREE.Color('#f8ba62'),
      ground: new THREE.Color('#5a2f26'),
      sunColor: new THREE.Color('#ffe394'),
      lightColor: new THREE.Color('#ffa852'),
      lightInt: 2.1,
      hemiSky: new THREE.Color('#ef8e54'),
      hemiGnd: new THREE.Color('#6b362b'),
      hemiInt: 0.96,
      fogColor: new THREE.Color('#e39356'),
      fogDensity: 0.00066,
      cloudTint: new THREE.Color('#f08243'),
      cloudOpacity: 0.56,
      rays: 0.46,
      stars: 0.0,
      sunElev: 0.24,
      sunAzim: 0.32
    },
    {
      t: 1.0,
      zenith: new THREE.Color('#0d152b'),
      mid: new THREE.Color('#2c2346'),
      horizon: new THREE.Color('#c4534b'),
      ground: new THREE.Color('#1c1522'),
      sunColor: new THREE.Color('#ff8066'),
      lightColor: new THREE.Color('#8c9fd9'),
      lightInt: 0.85,
      hemiSky: new THREE.Color('#50548c'),
      hemiGnd: new THREE.Color('#2d212b'),
      hemiInt: 0.74,
      fogColor: new THREE.Color('#1f1d34'),
      fogDensity: 0.00064,
      cloudTint: new THREE.Color('#783a4b'),
      cloudOpacity: 0.34,
      rays: 0.0,
      stars: 0.96,
      sunElev: -0.06,
      sunAzim: 0.18
    }
  ];

  const skyFogColor = new THREE.Color('#e3a788');
  const sunDirVec = new THREE.Vector3(1, 0.2, 0.15).normalize();
  let elapsed = 0;

  function getIsNight(t) {
    return t > 0.85;
  }

  // --------------------------------------------------------------------------
  // 10. FRAME UPDATE LOOP (Sky, Lights, Fog, Spinning Turbines, River, Beacons)
  // --------------------------------------------------------------------------
  const worldApi = {
    group,
    spline,
    totalMiles: TOTAL_MILES,
    roadWidth: ROAD_WIDTH,
    getPointAtMile,
    getTFromMile,
    getMileFromT,
    stops: STOPS,
    phoenixHubOrigin,
    phoenixEntryHeading,
    isNight: false,
    getIsNight,
    skyFogColor,

    update(dt, t = 0, cameraPos = null) {
      const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
      elapsed += safeDt;
      const clampedT = clamp(t, 0, 1);
      worldApi.isNight = clampedT > 0.85;

      // 1. Interpolate Time-of-Day atmosphere
      let k0 = moodKeyframes[0];
      let k1 = moodKeyframes[moodKeyframes.length - 1];
      for (let i = 0; i < moodKeyframes.length - 1; i++) {
        if (clampedT >= moodKeyframes[i].t && clampedT <= moodKeyframes[i + 1].t) {
          k0 = moodKeyframes[i];
          k1 = moodKeyframes[i + 1];
          break;
        }
      }
      const spanT = Math.max(0.0001, k1.t - k0.t);
      const localAlpha = smoothstep(0, 1, (clampedT - k0.t) / spanT);

      sky.uniforms.uZenithColor.value.copy(k0.zenith).lerp(k1.zenith, localAlpha);
      sky.uniforms.uMidColor.value.copy(k0.mid).lerp(k1.mid, localAlpha);
      sky.uniforms.uHorizonColor.value.copy(k0.horizon).lerp(k1.horizon, localAlpha);
      sky.uniforms.uGroundColor.value.copy(k0.ground).lerp(k1.ground, localAlpha);
      sky.uniforms.uSunColor.value.copy(k0.sunColor).lerp(k1.sunColor, localAlpha);
      sky.uniforms.uCloudTint.value.copy(k0.cloudTint).lerp(k1.cloudTint, localAlpha);
      sky.uniforms.uCloudOpacity.value = lerp(k0.cloudOpacity, k1.cloudOpacity, localAlpha);
      sky.uniforms.uRayStrength.value = lerp(k0.rays, k1.rays, localAlpha);
      sky.uniforms.uStarStrength.value = lerp(k0.stars, k1.stars, localAlpha);
      sky.uniforms.uTime.value = elapsed;

      const elev = lerp(k0.sunElev, k1.sunElev, localAlpha);
      const azim = lerp(k0.sunAzim, k1.sunAzim, localAlpha);
      sunDirVec.set(
        Math.cos(elev) * Math.cos(azim),
        Math.sin(elev),
        Math.cos(elev) * Math.sin(azim)
      ).normalize();
      sky.uniforms.uSunDir.value.copy(sunDirVec);

      // Update Lights
      sunLight.color.copy(k0.lightColor).lerp(k1.lightColor, localAlpha);
      sunLight.intensity = lerp(k0.lightInt, k1.lightInt, localAlpha);
      hemiLight.color.copy(k0.hemiSky).lerp(k1.hemiSky, localAlpha);
      hemiLight.groundColor.copy(k0.hemiGnd).lerp(k1.hemiGnd, localAlpha);
      hemiLight.intensity = lerp(k0.hemiInt, k1.hemiInt, localAlpha);

      // Keep SkyDome & Shadow Camera anchored seamlessly to active cameraPos
      const anchor = cameraPos || getFrameAtT(clampedT).pos;
      sky.mesh.position.copy(anchor);

      // Keep shadow light direction above horizon even at twilight so shadows remain soft & valid
      const lightDirY = Math.max(sunDirVec.y, 0.34);
      sunLight.target.position.set(anchor.x, Math.min(anchor.y, 28), anchor.z);
      sunLight.position.set(
        anchor.x + sunDirVec.x * 165,
        Math.min(anchor.y, 28) + lightDirY * 165,
        anchor.z + sunDirVec.z * 165
      );
      sunLight.target.updateMatrixWorld();

      // Sync parent scene fog smoothly if attached to a Three.js Scene (ease density gently at high overview altitudes)
      skyFogColor.copy(k0.fogColor).lerp(k1.fogColor, localAlpha);
      const altitudeEase = lerp(1.0, 0.3, smoothstep(120, 480, anchor.y));
      const fogDensity = lerp(k0.fogDensity, k1.fogDensity, localAlpha) * altitudeEase;
      const parentScene = group.parent;
      if (parentScene && parentScene.isScene) {
        if (!parentScene.fog) {
          parentScene.fog = new THREE.FogExp2(skyFogColor.getHex(), fogDensity);
        } else if (parentScene.fog.isFogExp2) {
          parentScene.fog.color.copy(skyFogColor);
          parentScene.fog.density = fogDensity;
        } else if (parentScene.fog.isFog) {
          parentScene.fog.color.copy(skyFogColor);
        }
      }

      // 2. Smoothly illuminate twilight signs, gas canopies, streetlights & Phoenix skyline
      const nightGlow = smoothstep(0.72, 0.94, clampedT);
      for (let i = 0; i < emissiveMats.length; i++) {
        const entry = emissiveMats[i];
        entry.mat.emissiveIntensity = lerp(entry.day, entry.night, nightGlow);
      }

      // 3. Pulse Box Canyon / Whitewater detour beacons & skyline rooftop lights
      const flash = 0.55 + 1.35 * (0.5 + 0.5 * Math.sin(elapsed * 5.2));
      for (let i = 0; i < flashingMats.length; i++) {
        flashingMats[i].emissiveIntensity = flash;
      }

      // 4. Spin San Gorgonio Pass Wind Turbines smoothly
      for (let i = 0; i < turbineData.length; i++) {
        const td = turbineData[i];
        td.phase += td.speed * safeDt;
        const offsetFwd = 1.9 * td.scale;
        dummy.position.set(
          td.x + Math.sin(td.yaw) * offsetFwd,
          td.y,
          td.z + Math.cos(td.yaw) * offsetFwd
        );
        dummy.rotation.set(0, td.yaw, td.phase);
        dummy.scale.setScalar(td.scale);
        dummy.updateMatrix();
        turbineRotors.setMatrixAt(i, dummy.matrix);
      }
      turbineRotors.instanceMatrix.needsUpdate = true;

      // 5. Shimmer Colorado River water shader
      riverShader.uniforms.uTime.value = elapsed;
      riverShader.uniforms.uSunColor.value.copy(sky.uniforms.uSunColor.value);
      riverShader.uniforms.uSunDir.value.copy(sunDirVec);
    }
  };

  // Initialize dawn lighting & atmosphere immediately
  worldApi.update(0.016, 0, getPointAtMile(0).pos);

  return worldApi;
}

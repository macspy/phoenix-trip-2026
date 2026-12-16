// =============================================================================
// sign-factory.js — Ultra-Crisp, Zero-Clip Procedural Signage & Typography Engine
// High-resolution (1024–2048px, anisotropy 16, sRGB) architectural signage,
// interstate fuel pylons, and fuel dispenser topper/LCD/grade/footer textures.
// Safe in both Browser Canvas 2D and Headless Node.js verification (0 NaNs).
// =============================================================================

const DEFAULT_SANS = '"Space Grotesk", "Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
const DEFAULT_BODY = '"Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
const DEFAULT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

const SUPERSCRIPT_MAP = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
};

const SUPERSCRIPT_RE = /[⁰¹²³⁴⁵⁶⁷⁸⁹]/;

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return n < lo ? lo : n > hi ? hi : n;
}

function finiteOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function seededRng(seed) {
  let s = (Math.floor(finiteOr(seed, 1337)) >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  const s = String(str || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// -----------------------------------------------------------------------------
// 1. FONT METRIC ESTIMATOR & HEADLESS-SAFE CANVAS FACTORY
// -----------------------------------------------------------------------------

function parseFontSpec(fontStr) {
  const raw = String(fontStr || '');
  const sizeMatch = raw.match(/(\d+(?:\.\d+)?)px/);
  const fontPx = sizeMatch ? finiteOr(parseFloat(sizeMatch[1]), 24) : 24;
  const isMono = /mono|courier|consolas|menlo|monaco/i.test(raw);
  const isBold = /\b(bold|[789]00)\b/i.test(raw);
  const isItalic = /\bitalic\b/i.test(raw);
  return { fontPx, isMono, isBold, isItalic };
}

function estimateTextWidthPx(text, fontPx, fontFamily = '', weight = '700', style = '') {
  const str = String(text || '');
  if (!str.length) return 0;
  const px = Math.max(1, finiteOr(fontPx, 16));
  const isMono = /mono|courier|consolas|menlo|monaco/i.test(String(fontFamily));
  const isBold = /bold|[789]00/i.test(String(weight));
  const isItalic = /italic/i.test(String(style));

  if (isMono) {
    let w = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (/[⚠⛽⛔✓★▸→↗↖↓↑←]/.test(ch)) w += px * 0.9;
      else if (SUPERSCRIPT_RE.test(ch)) w += px * 0.44;
      else w += px * 0.615;
    }
    return isItalic ? w + px * 0.14 : w;
  }

  let w = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === ' ') w += px * 0.29;
    else if (/[IJil1|!.:;,'·`"]/.test(ch)) w += px * 0.34;
    else if (/[MW@#%&]/.test(ch)) w += px * 0.88;
    else if (/[⚠⛽⛔✓★▸→↗↖↓↑←]/.test(ch)) w += px * 0.92;
    else if (/[—–]/.test(ch)) w += px * 0.84;
    else if (/[A-Z]/.test(ch)) w += px * 0.67;
    else if (/[0-9$¢£€]/.test(ch)) w += px * 0.62;
    else if (SUPERSCRIPT_RE.test(ch)) w += px * 0.4;
    else w += px * 0.57;
  }
  const boldMult = isBold ? 1.07 : 1.0;
  return w * boldMult + (isItalic ? px * 0.16 : 0);
}

function createMockGradient() {
  return { addColorStop() {} };
}

function createMockContext2D(width, height) {
  const stateStack = [];
  const ctx = {
    canvas: { width, height },
    fillStyle: '#ffffff',
    strokeStyle: '#ffffff',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: `800 24px ${DEFAULT_SANS}`,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'rgba(0,0,0,0)',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save() {
      stateStack.push({
        fillStyle: this.fillStyle,
        strokeStyle: this.strokeStyle,
        lineWidth: this.lineWidth,
        globalAlpha: this.globalAlpha,
        font: this.font,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
        shadowColor: this.shadowColor,
        shadowBlur: this.shadowBlur,
        shadowOffsetX: this.shadowOffsetX,
        shadowOffsetY: this.shadowOffsetY,
      });
    },
    restore() {
      const prev = stateStack.pop();
      if (prev) Object.assign(this, prev);
    },
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    arcTo() {},
    ellipse() {},
    rect() {},
    fill() {},
    stroke() {},
    clip() {},
    translate() {},
    scale() {},
    rotate() {},
    setTransform() {},
    setLineDash() {},
    fillText() {},
    strokeText() {},
    drawImage() {},
    createLinearGradient: createMockGradient,
    createRadialGradient: createMockGradient,
    measureText(str) {
      const spec = parseFontSpec(this.font);
      const w = estimateTextWidthPx(
        str,
        spec.fontPx,
        spec.isMono ? 'monospace' : 'sans-serif',
        spec.isBold ? '800' : '500',
        spec.isItalic ? 'italic' : ''
      );
      return {
        width: w,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: w,
        actualBoundingBoxAscent: spec.fontPx * 0.78,
        actualBoundingBoxDescent: spec.fontPx * 0.22,
      };
    },
  };
  return ctx;
}

function makeSafeCanvas(width, height) {
  const w = Math.max(16, Math.round(finiteOr(width, 1024)));
  const h = Math.max(16, Math.round(finiteOr(height, 256)));
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (ctx) {
      return { canvas, ctx, width: w, height: h, isMock: false };
    }
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (ctx) return { canvas, ctx, width: w, height: h, isMock: false };
    } catch {
      // Fall back to headless mock canvas
    }
  }
  const ctx = createMockContext2D(w, h);
  const canvas = {
    width: w,
    height: h,
    getContext() {
      return ctx;
    },
  };
  ctx.canvas = canvas;
  return { canvas, ctx, width: w, height: h, isMock: true };
}

function finalizeTexture(THREE, canvas, meta = {}) {
  if (!THREE || typeof THREE.CanvasTexture !== 'function') {
    return {
      image: canvas,
      anisotropy: 16,
      needsUpdate: true,
      userData: { ...meta },
      dispose() {},
    };
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  if (THREE.SRGBColorSpace) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (THREE.ClampToEdgeWrapping) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), ...meta };
  return tex;
}

/**
 * Computes crisp canvas dimensions matching a 3D mesh's aspect ratio so signage
 * textures NEVER stretch or squash on planes/boxes.
 */
function fitCanvasAspect(meshWidth, meshHeight, opts = {}) {
  const mw = Math.max(0.01, finiteOr(meshWidth, 4));
  const mh = Math.max(0.01, finiteOr(meshHeight, 1));
  const maxDim = clamp(opts.maxDim ?? 2048, 256, 2048);
  const minDim = clamp(opts.minDim ?? 256, 64, maxDim);
  const baseLong = clamp(opts.targetLong ?? 1536, 512, maxDim);
  const snap = Math.max(2, Math.round(finiteOr(opts.snap, 16)));
  const ar = mw / mh;

  let w;
  let h;
  if (ar >= 1) {
    w = Math.min(maxDim, Math.max(1024, baseLong));
    h = w / ar;
    if (h < minDim) {
      h = minDim;
      w = Math.min(maxDim, h * ar);
    }
  } else {
    h = Math.min(maxDim, Math.max(1024, baseLong));
    w = h * ar;
    if (w < minDim) {
      w = minDim;
      h = Math.min(maxDim, w / ar);
    }
  }

  w = Math.max(minDim, Math.min(maxDim, Math.round(w / snap) * snap));
  h = Math.max(minDim, Math.min(maxDim, Math.round(h / snap) * snap));
  return { width: w, height: h, aspect: w / h };
}

// -----------------------------------------------------------------------------
// 2. SUPERSCRIPT PRICING TOKENIZER & STRICT AUTO-FIT TEXT ENGINE
// -----------------------------------------------------------------------------

function formatFontString(style, weight, px, fontFamily) {
  const parts = [];
  if (style) parts.push(String(style).trim());
  if (weight !== undefined && weight !== null && String(weight).trim() !== '') {
    parts.push(String(weight).trim());
  }
  parts.push(`${Math.max(1, finiteOr(px, 16)).toFixed(2)}px`);
  parts.push(fontFamily || DEFAULT_SANS);
  return parts.join(' ');
}

/**
 * Splits text into normal and superscript runs.
 * Handles explicit `opts.sup`, inline Unicode superscripts (`⁹`, `⁰`–`⁸`), and
 * optional `autoPriceSuperscript` (`$4.839` -> `$4.83` + sup `9`).
 */
function parsePriceTokens(text, opts = {}) {
  let raw = String(text ?? '');
  const runs = [];

  if (opts.autoPriceSuperscript && !opts.sup && !SUPERSCRIPT_RE.test(raw)) {
    // Convert 3-decimal gas prices like $4.839 or 3.099 into base + 9/10 superscript
    const re = /(\$?\d+\.\d{2})(\d)(?!\d)/g;
    let last = 0;
    let m;
    while ((m = re.exec(raw)) !== null) {
      if (m.index > last) runs.push({ text: raw.slice(last, m.index), isSup: false });
      runs.push({ text: m[1], isSup: false });
      runs.push({ text: m[2], isSup: true });
      last = m.index + m[0].length;
    }
    if (last < raw.length) runs.push({ text: raw.slice(last), isSup: false });
    if (runs.length === 0) runs.push({ text: raw, isSup: false });
    return runs;
  }

  let buf = '';
  let inSup = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const mapped = SUPERSCRIPT_MAP[ch];
    if (mapped !== undefined) {
      if (!inSup && buf.length) {
        runs.push({ text: buf, isSup: false });
        buf = '';
      }
      inSup = true;
      buf += mapped;
    } else {
      if (inSup && buf.length) {
        runs.push({ text: buf, isSup: true });
        buf = '';
      }
      inSup = false;
      buf += ch;
    }
  }
  if (buf.length) {
    runs.push({ text: buf, isSup: inSup });
  }

  if (opts.sup !== undefined && opts.sup !== null && String(opts.sup).length > 0) {
    const cleanSup = String(opts.sup).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => SUPERSCRIPT_MAP[c] || c);
    runs.push({ text: cleanSup, isSup: true });
  }

  return runs.length ? runs : [{ text: '', isSup: false }];
}

function measurePlainRun(ctx, text, px, fontFamily, weight, style, letterSpacing = 0) {
  if (!text) return 0;
  const font = formatFontString(style, weight, px, fontFamily);
  let measured = 0;

  if (ctx && typeof ctx.measureText === 'function') {
    ctx.font = font;
    if (letterSpacing > 0 && text.length > 1) {
      for (let i = 0; i < text.length; i++) {
        const m = ctx.measureText(text[i]);
        const adv = finiteOr(m?.width, 0);
        const bbox =
          Number.isFinite(m?.actualBoundingBoxLeft) && Number.isFinite(m?.actualBoundingBoxRight)
            ? m.actualBoundingBoxLeft + m.actualBoundingBoxRight
            : 0;
        const cw = Math.max(adv, i === text.length - 1 ? bbox : adv);
        measured += cw > 0 ? cw : estimateTextWidthPx(text[i], px, fontFamily, weight, style);
        if (i < text.length - 1) measured += letterSpacing;
      }
      return measured;
    }
    const m = ctx.measureText(text);
    const adv = finiteOr(m?.width, 0);
    const bbox =
      Number.isFinite(m?.actualBoundingBoxLeft) && Number.isFinite(m?.actualBoundingBoxRight)
        ? m.actualBoundingBoxLeft + m.actualBoundingBoxRight
        : 0;
    measured = Math.max(adv, bbox);
  }

  if (!Number.isFinite(measured) || measured <= 0) {
    measured = estimateTextWidthPx(text, px, fontFamily, weight, style) + Math.max(0, text.length - 1) * letterSpacing;
  }
  return measured;
}

function measureRunsWidth(ctx, runs, basePx, opts) {
  const fontFamily = opts.fontFamily || DEFAULT_SANS;
  const weight = opts.weight ?? '800';
  const style = opts.style || '';
  const supScale = clamp(opts.supScale ?? 0.56, 0.35, 0.8);
  const strokePad = Math.max(0, finiteOr(opts.strokeWidth, 0));
  const rawLs = Math.max(0, finiteOr(opts.letterSpacing, 0));
  const maxFontPx = Math.max(1, finiteOr(opts.maxFontPx, basePx));
  const scaledLs = rawLs * Math.min(1, basePx / maxFontPx);

  let total = 0;
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const px = run.isSup ? basePx * supScale : basePx;
    const ls = run.isSup ? scaledLs * 0.45 : scaledLs;
    if (run.isSup && i > 0) {
      // Crisp micro-gap before superscript digit so bold italic strokes never collide
      total += Math.max(1, basePx * 0.035);
    }
    total += measurePlainRun(ctx, run.text, px, fontFamily, weight, style, ls);
    if (run.isSup && i < runs.length - 1) {
      total += Math.max(1, basePx * 0.025);
    }
  }
  return total + strokePad;
}

function wrapTextToLines(ctx, text, maxWidth, fontPx, maxLines, opts) {
  const raw = String(text ?? '').trim();
  if (!raw) return [''];
  const explicit = raw.split(/\r?\n/);
  if (maxLines <= 1) return [raw.replace(/\s+/g, ' ')];

  const out = [];
  for (const para of explicit) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      const candRuns = parsePriceTokens(candidate, { autoPriceSuperscript: opts.autoPriceSuperscript });
      if (measureRunsWidth(ctx, candRuns, fontPx, opts) <= maxWidth) {
        current = candidate;
      } else {
        out.push(current);
        current = words[i];
      }
    }
    out.push(current);
  }

  if (out.length <= maxLines) return out;

  // Balance word split evenly across exactly maxLines so ZERO text is dropped or ellipsized
  const allWords = raw.replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (allWords.length <= maxLines) return allWords;
  const totalChars = allWords.reduce((a, b) => a + b.length, 0);
  const targetChars = totalChars / maxLines;
  const balanced = [];
  let acc = [];
  let accLen = 0;
  for (let i = 0; i < allWords.length; i++) {
    const w = allWords[i];
    const remainingWords = allWords.length - i;
    const remainingSlots = maxLines - balanced.length;
    if (acc.length > 0 && remainingSlots > 1 && accLen + w.length * 0.5 > targetChars && remainingWords >= remainingSlots) {
      balanced.push(acc.join(' '));
      acc = [w];
      accLen = w.length;
    } else {
      acc.push(w);
      accLen += w.length + 1;
    }
  }
  if (acc.length) balanced.push(acc.join(' '));
  return balanced;
}

/**
 * Computes the largest font size `<= maxFontPx` where every line of `text`
 * (including superscript runs, strokes, and letterSpacing) fits strictly inside
 * `maxWidth` (and optional `opts.maxHeight`).
 */
function measureFittedFontSize(ctx, text, maxWidth, maxFontPx, opts = {}) {
  const safeMaxW = Math.max(8, finiteOr(maxWidth, 256));
  const safeMaxPx = Math.max(4, finiteOr(maxFontPx, 48));
  const minFontPx = clamp(opts.minFontPx ?? 8, 4, safeMaxPx);
  const maxLines = Math.max(1, Math.floor(finiteOr(opts.maxLines, 1)));
  const lineHeight = clamp(opts.lineHeight ?? 1.18, 0.95, 2.0);
  const maxHeight = opts.maxHeight ? Math.max(8, finiteOr(opts.maxHeight, 10000)) : null;

  const measureOpts = { ...opts, maxFontPx: safeMaxPx };

  const fitLines = (linesArr, startPx) => {
    let px = startPx;
    if (maxHeight !== null) {
      const capByHeight = maxHeight / (linesArr.length * lineHeight);
      if (Number.isFinite(capByHeight) && capByHeight > 0) {
        px = Math.min(px, capByHeight);
      }
    }
    px = Math.max(4, px);

    const measureWidest = (testPx) => {
      let widest = 0;
      for (let i = 0; i < linesArr.length; i++) {
        const isLast = i === linesArr.length - 1;
        const runs = parsePriceTokens(linesArr[i], {
          sup: isLast ? opts.sup : null,
          autoPriceSuperscript: opts.autoPriceSuperscript,
        });
        const w = measureRunsWidth(ctx, runs, testPx, measureOpts);
        if (w > widest) widest = w;
      }
      return widest;
    };

    let widest = measureWidest(px);
    if (widest > safeMaxW && widest > 0) {
      // Proportional fast-path estimate
      px = Math.max(4, px * (safeMaxW / widest) * 0.985);
      widest = measureWidest(px);
      // Strict convergence refinement loop — GUARANTEES widest <= safeMaxW!
      let guard = 0;
      while (widest > safeMaxW && px > 4 && guard < 24) {
        const ratio = safeMaxW / widest;
        const nextPx = Math.min(px - 0.35, px * ratio * 0.985);
        px = Math.max(4, nextPx);
        widest = measureWidest(px);
        guard++;
      }
    }
    return {
      fontSize: px,
      width: widest,
      height: linesArr.length * px * lineHeight,
      lines: linesArr,
    };
  };

  if (maxLines <= 1) {
    return fitLines([String(text ?? '')], safeMaxPx);
  }

  // Multi-line: try single line first if it fits comfortably (>= 72% of maxFontPx),
  // otherwise cleanly word-wrap and auto-fit every wrapped line!
  const single = fitLines([String(text ?? '')], safeMaxPx);
  if (single.fontSize >= Math.max(minFontPx, safeMaxPx * 0.72) && !String(text ?? '').includes('\n')) {
    return single;
  }

  let best = single;
  for (const probeRatio of [1.0, 0.85, 0.72, 0.6]) {
    const probePx = Math.max(minFontPx, safeMaxPx * probeRatio);
    const wrapped = wrapTextToLines(ctx, text, safeMaxW, probePx, maxLines, measureOpts);
    const res = fitLines(wrapped, probePx);
    if (res.fontSize > best.fontSize * 1.04) {
      best = res;
    }
  }
  return best;
}

function drawPlainRun(ctx, text, x, y, px, fontFamily, weight, style, letterSpacing, doStroke, doFill) {
  if (!text) return 0;
  ctx.font = formatFontString(style, weight, px, fontFamily);
  ctx.textAlign = 'left';

  if (letterSpacing > 0 && text.length > 1) {
    let cursor = x;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (doStroke) ctx.strokeText(ch, cursor, y);
      if (doFill) ctx.fillText(ch, cursor, y);
      cursor += measurePlainRun(ctx, ch, px, fontFamily, weight, style, 0) + letterSpacing;
    }
    return cursor - x - letterSpacing;
  }

  if (doStroke) ctx.strokeText(text, x, y);
  if (doFill) ctx.fillText(text, x, y);
  return measurePlainRun(ctx, text, px, fontFamily, weight, style, 0);
}

/**
 * Draws crisp auto-fitted text (single-line or word-wrapped multi-line) with
 * superscript pricing support so rendered width NEVER exceeds `maxWidth`.
 */
function drawFittedText(ctx, text, cx, cy, maxWidth, maxFontPx, opts = {}) {
  const str = String(text ?? '');
  if (!ctx || (!str.length && !opts.sup)) {
    return { fontSize: 0, width: 0, height: 0, lines: [] };
  }

  const safeCx = finiteOr(cx, 0);
  const safeCy = finiteOr(cy, 0);
  const safeMaxW = Math.max(8, finiteOr(maxWidth, 256));
  const safeMaxPx = Math.max(4, finiteOr(maxFontPx, 48));

  const fontFamily = opts.fontFamily || DEFAULT_SANS;
  const weight = opts.weight ?? '800';
  const style = opts.style || '';
  const color = opts.color || '#ffffff';
  const align = opts.align || 'center';
  const baseline = opts.baseline || 'middle';
  const supScale = clamp(opts.supScale ?? 0.56, 0.35, 0.8);
  const supLift = clamp(opts.supLift ?? 0.24, 0.05, 0.5);
  const lineHeight = clamp(opts.lineHeight ?? 1.18, 0.95, 2.0);
  const rawLs = Math.max(0, finiteOr(opts.letterSpacing, 0));

  ctx.save();
  const fitted = measureFittedFontSize(ctx, str, safeMaxW, safeMaxPx, opts);
  const px = fitted.fontSize;
  const scaledLs = rawLs * Math.min(1, px / safeMaxPx);
  const stepY = px * lineHeight;

  const lines = fitted.lines;
  const totalBlockH = lines.length * stepY;

  let firstLineY = safeCy;
  if (lines.length > 1) {
    if (baseline === 'top') {
      firstLineY = safeCy + px * 0.5;
    } else if (baseline === 'bottom') {
      firstLineY = safeCy - totalBlockH + stepY * 0.5;
    } else {
      firstLineY = safeCy - ((lines.length - 1) * stepY) * 0.5;
    }
  }

  ctx.textBaseline = lines.length > 1 ? 'middle' : baseline;
  ctx.fillStyle = color;

  const hasShadow = Boolean(opts.shadowColor) && (finiteOr(opts.shadowBlur, 0) > 0 || finiteOr(opts.shadowOffsetY, 0) !== 0 || finiteOr(opts.shadowOffsetX, 0) !== 0);
  if (hasShadow) {
    ctx.shadowColor = opts.shadowColor;
    ctx.shadowBlur = Math.max(0, finiteOr(opts.shadowBlur, 0));
    ctx.shadowOffsetX = finiteOr(opts.shadowOffsetX, 0);
    ctx.shadowOffsetY = finiteOr(opts.shadowOffsetY, 0);
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }

  const strokeW = Math.max(0, finiteOr(opts.strokeWidth, 0));
  const doStroke = Boolean(opts.strokeColor) && strokeW > 0;
  if (doStroke) {
    ctx.strokeStyle = opts.strokeColor;
    ctx.lineWidth = strokeW;
    ctx.lineJoin = 'round';
  }

  const measureOpts = { ...opts, maxFontPx: safeMaxPx };

  for (let i = 0; i < lines.length; i++) {
    const isLast = i === lines.length - 1;
    const runs = parsePriceTokens(lines[i], {
      sup: isLast ? opts.sup : null,
      autoPriceSuperscript: opts.autoPriceSuperscript,
    });
    const lineW = Math.max(0, measureRunsWidth(ctx, runs, px, measureOpts) - strokeW);
    const ly = firstLineY + i * stepY;

    let startX = safeCx;
    if (align === 'center') startX = safeCx - lineW * 0.5;
    else if (align === 'right' || align === 'end') startX = safeCx - lineW;

    let cursor = startX;
    for (let r = 0; r < runs.length; r++) {
      const run = runs[r];
      const runPx = run.isSup ? px * supScale : px;
      const runLs = run.isSup ? scaledLs * 0.45 : scaledLs;
      if (run.isSup && r > 0) cursor += Math.max(1, px * 0.035);
      const runY = run.isSup ? ly - px * supLift : ly;

      // Draw stroke first without double-shadow muddiness, then crisp fill
      if (doStroke) {
        drawPlainRun(ctx, run.text, cursor, runY, runPx, fontFamily, weight, style, runLs, true, false);
      }
      const advance = drawPlainRun(ctx, run.text, cursor, runY, runPx, fontFamily, weight, style, runLs, false, true);
      cursor += advance;
      if (run.isSup && r < runs.length - 1) cursor += Math.max(1, px * 0.025);
    }
  }

  ctx.restore();
  return fitted;
}

// -----------------------------------------------------------------------------
// 3. ARCHITECTURAL DRAWING PRIMITIVES (BEZELS, MICRO-GRAIN, SHEEN, BRAND MARKS)
// -----------------------------------------------------------------------------

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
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

function drawMicroGrain(ctx, w, h, seed = 404, strength = 0.032) {
  if (strength <= 0) return;
  const rng = seededRng(seed);
  ctx.save();
  // Subtle horizontal brushed-metal / anodized micro-streaks
  const streakCount = Math.min(260, Math.max(48, Math.round(h * 0.35)));
  for (let i = 0; i < streakCount; i++) {
    const y = rng() * h;
    const alpha = (rng() * 0.7 + 0.3) * strength;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${alpha.toFixed(4)})` : `rgba(0,0,0,${(alpha * 1.1).toFixed(4)})`;
    ctx.fillRect(0, y, w, Math.max(1, h * 0.0028));
  }
  // Fine surface micro-speckle
  const dots = Math.min(700, Math.round((w * h) / 720));
  for (let i = 0; i < dots; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const sz = 1 + rng() * 2;
    const alpha = rng() * strength * 0.9;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${alpha.toFixed(4)})` : `rgba(0,0,0,${alpha.toFixed(4)})`;
    ctx.fillRect(x, y, sz, sz);
  }
  ctx.restore();
}

function drawSpecularSheen(ctx, w, h, opacity = 0.085) {
  if (opacity <= 0) return;
  ctx.save();
  // Diagonal acrylic/glass sheen band
  const diag = ctx.createLinearGradient(0, 0, w * 0.72, h * 0.95);
  diag.addColorStop(0, `rgba(255,255,255,${(opacity * 1.15).toFixed(4)})`);
  diag.addColorStop(0.32, `rgba(255,255,255,${(opacity * 0.38).toFixed(4)})`);
  diag.addColorStop(0.54, 'rgba(255,255,255,0)');
  diag.addColorStop(0.76, `rgba(255,255,255,${(opacity * 0.16).toFixed(4)})`);
  diag.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = diag;
  ctx.fillRect(0, 0, w, h);

  // Crisp top specular rim catchlight
  const rimH = Math.max(4, Math.round(h * 0.032));
  const topRim = ctx.createLinearGradient(0, 0, 0, rimH);
  topRim.addColorStop(0, `rgba(255,255,255,${(opacity * 1.6).toFixed(4)})`);
  topRim.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = topRim;
  ctx.fillRect(0, 0, w, rimH);
  ctx.restore();
}

function drawArchitecturalBezel(ctx, w, h, opts = {}) {
  const bezelW = Math.max(0, finiteOr(opts.bezelWidth, Math.round(Math.min(w, h) * 0.035)));
  if (bezelW <= 0) return;
  const bezelColor = opts.bezelColor || '#262d38';
  const accentColor = opts.accentColor || null;
  const cornerHardware = opts.cornerHardware !== false;

  ctx.save();
  // Outer brushed-metal frame border
  ctx.strokeStyle = bezelColor;
  ctx.lineWidth = bezelW * 2;
  ctx.strokeRect(0, 0, w, h);

  // Subtle top/left metallic bevel highlight & bottom/right shadow
  const bevelHi = ctx.createLinearGradient(0, 0, w, h);
  bevelHi.addColorStop(0, 'rgba(255,255,255,0.28)');
  bevelHi.addColorStop(0.45, 'rgba(255,255,255,0.04)');
  bevelHi.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.strokeStyle = bevelHi;
  ctx.lineWidth = Math.max(2, bezelW * 0.55);
  ctx.strokeRect(bezelW * 0.35, bezelW * 0.35, w - bezelW * 0.7, h - bezelW * 0.7);

  // Dark recessed reveal seam inside bezel
  ctx.strokeStyle = 'rgba(0,0,0,0.52)';
  ctx.lineWidth = Math.max(2, Math.round(bezelW * 0.28));
  ctx.strokeRect(bezelW + 1, bezelW + 1, w - (bezelW + 1) * 2, h - (bezelW + 1) * 2);

  // Crisp inner accent pinstripe (well outside the 10% safe text margin)
  if (accentColor) {
    const inset = bezelW + Math.max(4, Math.round(Math.min(w, h) * 0.018));
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(2, Math.round(Math.min(w, h) * 0.012));
    drawRoundedRectPath(ctx, inset, inset, w - inset * 2, h - inset * 2, Math.max(4, Math.round(bezelW * 0.5)));
    ctx.stroke();
  }

  // Subtle machined corner rivets / standoff bolts
  if (cornerHardware && Math.min(w, h) >= 160) {
    const r = Math.max(3, Math.min(8, Math.round(bezelW * 0.34)));
    const off = Math.max(r + 3, Math.round(bezelW * 0.54));
    const pts = [
      [off, off],
      [w - off, off],
      [off, h - off],
      [w - off, h - off],
    ];
    for (const [bx, by] of pts) {
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx + r * 0.12, by + r * 0.14, r * 0.72, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10,14,20,0.48)';
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPillBadge(ctx, text, x, cy, maxW, heightPx, opts = {}) {
  const padX = Math.max(10, heightPx * 0.45);
  const fontPx = heightPx * 0.58;
  const fontFamily = opts.fontFamily || DEFAULT_SANS;
  const weight = opts.weight || '900';
  const align = opts.align || 'center';

  const fitted = measureFittedFontSize(ctx, text, Math.max(16, maxW - padX * 2), fontPx, {
    fontFamily,
    weight,
    autoPriceSuperscript: opts.autoPriceSuperscript,
  });
  const pillW = Math.min(maxW, Math.max(heightPx * 1.4, fitted.width + padX * 2));
  const rx = align === 'left' ? x : align === 'right' ? x - pillW : x - pillW * 0.5;
  const ry = cy - heightPx * 0.5;
  const pillCx = rx + pillW * 0.5;

  ctx.save();
  drawRoundedRectPath(ctx, rx, ry, pillW, heightPx, heightPx * 0.42);
  ctx.fillStyle = opts.bg || '#e59a3c';
  ctx.fill();
  if (opts.borderColor) {
    ctx.strokeStyle = opts.borderColor;
    ctx.lineWidth = Math.max(2, heightPx * 0.075);
    ctx.stroke();
  }
  ctx.restore();

  drawFittedText(ctx, text, pillCx, cy + heightPx * 0.02, pillW - padX * 1.6, fontPx, {
    fontFamily,
    weight,
    color: opts.color || '#0f172a',
    align: 'center',
    baseline: 'middle',
    autoPriceSuperscript: opts.autoPriceSuperscript,
  });
  return { width: pillW, height: heightPx, x: rx };
}

function drawLovesEchoHeart(ctx, cx, cy, size) {
  ctx.save();
  const drawHeart = (s, fill, stroke, lw) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.42);
    ctx.bezierCurveTo(cx - s * 0.56, cy + s * 0.08, cx - s * 0.58, cy - s * 0.44, cx, cy - s * 0.12);
    ctx.bezierCurveTo(cx + s * 0.58, cy - s * 0.44, cx + s * 0.56, cy + s * 0.08, cx, cy + s * 0.42);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  };
  drawHeart(size * 1.0, '#d61a1f', '#ffffff', Math.max(2, size * 0.06));
  drawHeart(size * 0.66, '#ffd100', null, 0);
  drawHeart(size * 0.42, '#d61a1f', null, 0);
  ctx.restore();
}

function drawPilotOval(ctx, cx, cy, rx, ry) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffcc00';
  ctx.fill();
  ctx.lineWidth = Math.max(4, ry * 0.11);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  drawFittedText(ctx, 'Pilot', cx, cy + ry * 0.04, rx * 1.56, ry * 1.32, {
    fontFamily: DEFAULT_SANS,
    weight: '900',
    style: 'italic',
    color: '#c8102e',
    shadowColor: 'rgba(110,8,20,0.25)',
    shadowBlur: 4,
    shadowOffsetY: 2,
  });
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 4. ARCHITECTURAL SIGN TEXTURE BUILDER
// -----------------------------------------------------------------------------

function parseCssShorthandFont(fontStr) {
  if (!fontStr || typeof fontStr !== 'string') return null;
  const m = fontStr.match(/^(.*?)\b(\d+(?:\.\d+)?)px\s+(.+)$/i);
  if (!m) return null;
  const prefix = m[1].trim();
  const px = parseFloat(m[2]);
  const family = m[3].trim();
  const isItalic = /\bitalic\b/i.test(prefix);
  const weightMatch = prefix.match(/\b(bold|[1-9]00)\b/i);
  return {
    style: isItalic ? 'italic' : '',
    weight: weightMatch ? weightMatch[1] : null,
    maxFontPx: Number.isFinite(px) ? px : null,
    fontFamily: family || null,
  };
}

function normalizeLineEntry(entry, defaultColor) {
  if (typeof entry === 'string') {
    return { text: entry, color: defaultColor };
  }
  const parsedFont = parseCssShorthandFont(entry?.font);
  return {
    text: String(entry?.text ?? ''),
    color: entry?.color || defaultColor,
    fontFamily: entry?.fontFamily || parsedFont?.fontFamily || (!parsedFont ? entry?.font : null) || null,
    weight: entry?.weight ?? parsedFont?.weight ?? null,
    style: entry?.style || parsedFont?.style || '',
    maxFontPx: entry?.maxFontPx ?? entry?.size ?? parsedFont?.maxFontPx ?? null,
    minFontPx: entry?.minFontPx ?? 10,
    align: entry?.align || 'center',
    x: entry?.x ?? null,
    y: entry?.y ?? null,
    glow: entry?.glow === true ? (entry?.glowColor || entry?.color || defaultColor) : entry?.glow || null,
    glowBlur: entry?.glowBlur ?? 18,
    shadowColor: entry?.shadowColor ?? null,
    shadowBlur: entry?.shadowBlur ?? 0,
    shadowOffsetY: entry?.shadowOffsetY ?? 0,
    strokeColor: entry?.strokeColor ?? null,
    strokeWidth: entry?.strokeWidth ?? 0,
    letterSpacing: entry?.letterSpacing ?? 0,
    sup: entry?.sup ?? null,
    autoPriceSuperscript: entry?.autoPriceSuperscript ?? false,
    maxLines: entry?.maxLines ?? 1,
    badge: entry?.badge || null,
  };
}

/**
 * Builds an ultra-crisp 1024–2048px architectural marquee, fascia, monument,
 * highway gantry, or interior plaque CanvasTexture with brushed-metal bezel,
 * micro-grain, specular sheen, and strict >= 8% (default 10%) padded auto-fit text.
 */
function createArchitecturalSignTexture(THREE, config = {}) {
  const cfg = config || {};
  let width = cfg.width;
  let height = cfg.height;
  if ((!width || !height) && cfg.meshWidth && cfg.meshHeight) {
    const fitted = fitCanvasAspect(cfg.meshWidth, cfg.meshHeight, {
      targetLong: cfg.targetLong || 1536,
      maxDim: 2048,
      minDim: 256,
    });
    width = fitted.width;
    height = fitted.height;
  }
  width = clamp(width ?? 1024, 256, 2048);
  height = clamp(height ?? 384, 128, 2048);

  const padX = clamp(cfg.paddingX ?? 0.1, 0.08, 0.25);
  const padY = clamp(cfg.paddingY ?? 0.1, 0.08, 0.25);

  const bundle = makeSafeCanvas(width, height);
  const { ctx, canvas } = bundle;

  const bgColor = cfg.bgColor || cfg.bg || '#111824';
  const bgColor2 = cfg.bgColor2 || cfg.bg2 || null;
  const accentColor = cfg.accentColor || cfg.border || '#e59a3c';
  const textColor = cfg.textColor || '#f8fafc';
  const subtitleColor = cfg.subtitleColor || accentColor || '#cbd5e1';
  const bezelColor = cfg.bezelColor || '#262e3a';
  const emissive = Boolean(cfg.emissive);
  const seed = hashString(`${cfg.title || ''}|${cfg.subtitle || ''}|${bgColor}|${width}x${height}`);

  // 1. Background surface gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (bgColor2) {
    grad.addColorStop(0, bgColor);
    grad.addColorStop(1, bgColor2);
  } else {
    grad.addColorStop(0, bgColor);
    grad.addColorStop(1, bgColor);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural lighting depth wash (brighter upper edge, richer base)
  const depthWash = ctx.createLinearGradient(0, 0, 0, height);
  depthWash.addColorStop(0, 'rgba(255,255,255,0.06)');
  depthWash.addColorStop(0.45, 'rgba(255,255,255,0)');
  depthWash.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = depthWash;
  ctx.fillRect(0, 0, width, height);

  // Optional header band (e.g., warning headers, two-tone highway/monument signs)
  const headerRatio = cfg.headerBg ? clamp(cfg.headerRatio ?? 0.3, 0.12, 0.5) : 0;
  if (cfg.headerBg) {
    ctx.fillStyle = cfg.headerBg;
    ctx.fillRect(0, 0, width, height * headerRatio);
  }

  // Optional subtle diagonal safety stripes (e.g., clearance bars / hazard plaques)
  if (cfg.stripes) {
    ctx.save();
    ctx.fillStyle = cfg.stripeColor || '#c82824';
    const step = Math.max(36, Math.round(height * 0.22));
    for (let sx = -height; sx < width + height; sx += step) {
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + step * 0.48, 0);
      ctx.lineTo(sx + step * 0.48 - height * 0.45, height);
      ctx.lineTo(sx - height * 0.45, height);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (cfg.innerPlate) {
      ctx.fillStyle = cfg.innerPlate;
      ctx.fillRect(width * 0.07, height * 0.12, width * 0.86, height * 0.76);
    }
  }

  // Subtle surface micro-grain / brushed finish
  drawMicroGrain(ctx, width, height, seed, cfg.grainStrength ?? 0.028);

  // Optional architectural top bar or left accent bar
  const bezelW = cfg.bezel === false ? 0 : Math.max(0, finiteOr(cfg.bezelWidth, Math.round(Math.min(width, height) * 0.032)));
  if (cfg.topBarColor) {
    ctx.fillStyle = cfg.topBarColor;
    ctx.fillRect(bezelW, bezelW, width - bezelW * 2, Math.max(8, Math.round(height * (cfg.topBarRatio ?? 0.07))));
  }

  const leftBarExtra = cfg.accentBarColor ? Math.max(16, Math.round(width * 0.024)) : 0;
  if (cfg.accentBarColor) {
    const barInset = bezelW + Math.max(8, Math.round(Math.min(width, height) * 0.024));
    ctx.fillStyle = cfg.accentBarColor;
    ctx.fillRect(barInset, barInset, Math.max(10, Math.round(width * 0.014)), height - barInset * 2);
  }

  // Optional horizontal hairline divider
  if (cfg.hairlineY !== undefined && cfg.hairlineY !== null) {
    const hy = height * clamp(cfg.hairlineY, 0.1, 0.9);
    ctx.fillStyle = cfg.hairlineColor || 'rgba(255,255,255,0.22)';
    ctx.fillRect(width * padX, hy, width * (1 - 2 * padX), Math.max(2, Math.round(height * 0.008)));
  }

  // Safe interior rect (strictly >= 8%, default 10% horizontal padding on BOTH sides!)
  const extraLeft = Math.max(leftBarExtra, finiteOr(cfg.leftInsetPx, 0));
  const extraRight = Math.max(0, finiteOr(cfg.rightInsetPx, 0));
  const safeLeft = Math.max(width * padX, width * padX + extraLeft * 0.6);
  const safeRight = width - Math.max(width * padX, width * padX + extraRight * 0.6);
  const safeWidth = Math.max(32, safeRight - safeLeft);
  const safeCenterX = (safeLeft + safeRight) * 0.5;

  const hasFooter = Boolean(cfg.footer);
  const footerH = hasFooter ? Math.round(height * clamp(cfg.footerRatio ?? 0.22, 0.14, 0.3)) : 0;
  const safeTop = height * padY;
  const safeBottom = height - (hasFooter ? footerH + height * 0.04 : height * padY);
  const safeHeight = Math.max(24, safeBottom - safeTop);
  const safeRect = { x: safeLeft, y: safeTop, width: safeWidth, height: safeHeight, cx: safeCenterX };

  if (typeof cfg.drawUnderlay === 'function') {
    ctx.save();
    cfg.drawUnderlay(ctx, width, height, safeRect);
    ctx.restore();
  }

  // 2. Footer band (drawn before bezel so frame sits cleanly around it)
  if (hasFooter) {
    const fObj = typeof cfg.footer === 'string' ? { text: cfg.footer } : cfg.footer;
    const fy = height - footerH;
    ctx.fillStyle = fObj.bg || cfg.footerBg || 'rgba(0,0,0,0.38)';
    ctx.fillRect(0, fy, width, footerH);
    ctx.fillStyle = fObj.borderColor || accentColor || 'rgba(255,255,255,0.25)';
    ctx.fillRect(0, fy, width, Math.max(2, Math.round(height * 0.01)));
    drawFittedText(ctx, fObj.text || '', width * 0.5, fy + footerH * 0.52, width * (1 - 2 * padX), footerH * 0.54, {
      fontFamily: fObj.fontFamily || DEFAULT_MONO,
      weight: fObj.weight || '800',
      color: fObj.color || '#fef08a',
      shadowColor: 'rgba(0,0,0,0.55)',
      shadowBlur: 4,
      shadowOffsetY: 2,
      autoPriceSuperscript: fObj.autoPriceSuperscript ?? true,
    });
  }

  // 3. Optional Badge pill at top of safe area
  let contentTop = safeTop;
  if (cfg.badge) {
    const bObj = typeof cfg.badge === 'string' ? { text: cfg.badge } : cfg.badge;
    const pillH = Math.max(24, Math.min(safeHeight * 0.26, height * 0.16));
    const pillY = contentTop + pillH * 0.5;
    drawPillBadge(ctx, bObj.text || '', safeCenterX, pillY, safeWidth * 0.86, pillH, {
      bg: bObj.bg || accentColor || '#e59a3c',
      color: bObj.color || '#0f172a',
      borderColor: bObj.borderColor || null,
      fontFamily: bObj.fontFamily || DEFAULT_SANS,
      weight: bObj.weight || '900',
      autoPriceSuperscript: bObj.autoPriceSuperscript ?? true,
    });
    contentTop += pillH + Math.max(8, safeHeight * 0.06);
  }

  const contentH = Math.max(24, safeBottom - contentTop);

  // 4. Assemble typography rows (supports both structured title/subtitle/lines AND explicit lines[])
  const rows = [];
  if (cfg.title) {
    const t = normalizeLineEntry(cfg.title, textColor);
    t._role = 'title';
    rows.push(t);
  }
  if (cfg.subtitle) {
    const s = normalizeLineEntry(cfg.subtitle, subtitleColor);
    s._role = 'subtitle';
    rows.push(s);
  }
  if (Array.isArray(cfg.lines)) {
    for (let i = 0; i < cfg.lines.length; i++) {
      const ln = normalizeLineEntry(cfg.lines[i], i === 0 && !cfg.title ? textColor : textColor);
      ln._role = !cfg.title && i === 0 ? 'title' : 'line';
      rows.push(ln);
    }
  }

  // Compute balanced weights for rows without explicit `y`
  const autoRows = rows.filter((r) => r.y === null || r.y === undefined);
  const weightSum = autoRows.reduce((sum, r) => sum + (r._role === 'title' ? 1.55 : 1.0), 0) || 1;
  let cursorY = contentTop;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const isTitle = row._role === 'title';
    const isExplicitY = row.y !== null && row.y !== undefined;

    let slotH;
    let cy;
    if (isExplicitY) {
      cy = clamp(height * row.y, safeTop + 8, height - height * 0.06);
      slotH = Math.min(safeHeight * (isTitle ? 0.48 : 0.34), height * 0.44);
    } else {
      const share = (isTitle ? 1.55 : 1.0) / weightSum;
      slotH = contentH * share;
      cy = cursorY + slotH * 0.5;
      cursorY += slotH;
    }

    const defaultMaxPx =
      rows.length === 1
        ? Math.min(slotH * 0.78, safeWidth * 0.16)
        : isTitle
          ? Math.min(slotH * 0.76, safeWidth * 0.14)
          : Math.min(slotH * 0.68, safeWidth * 0.09);

    // If caller explicitly passed a pixel size, honor it as an UPPER bound (still auto-shrunk if it overflows!)
    const maxPx = row.maxFontPx ? Math.min(row.maxFontPx, slotH * 0.92) : defaultMaxPx;

    let cx = safeCenterX;
    let maxW = safeWidth;
    if (row.x !== null && row.x !== undefined) {
      cx = width * clamp(row.x, padX, 1 - padX);
      if (row.align === 'left') maxW = Math.max(32, safeRight - cx);
      else if (row.align === 'right') maxW = Math.max(32, cx - safeLeft);
      else maxW = Math.max(32, Math.min(cx - safeLeft, safeRight - cx) * 2);
    } else if (row.align === 'left') {
      cx = safeLeft;
    } else if (row.align === 'right') {
      cx = safeRight;
    }

    const shadowColor = row.glow || row.shadowColor || (emissive ? null : 'rgba(0,0,0,0.48)');
    const shadowBlur = row.glow ? finiteOr(row.glowBlur, 16) : finiteOr(row.shadowBlur, emissive ? 0 : 6);
    const shadowOffsetY = row.glow ? 0 : finiteOr(row.shadowOffsetY, emissive ? 0 : Math.max(2, Math.round(maxPx * 0.06)));

    // Double-pass crisp neon/marquee glow when requested
    if (row.glow) {
      drawFittedText(ctx, row.text, cx, cy, maxW, maxPx, {
        fontFamily: row.fontFamily || (isTitle ? DEFAULT_SANS : DEFAULT_BODY),
        weight: row.weight || (isTitle ? '900' : '700'),
        style: row.style,
        color: row.color,
        align: row.align,
        baseline: 'middle',
        shadowColor: row.glow,
        shadowBlur,
        shadowOffsetY: 0,
        letterSpacing: row.letterSpacing,
        sup: row.sup,
        autoPriceSuperscript: row.autoPriceSuperscript,
        minFontPx: row.minFontPx,
        maxLines: row.maxLines,
        maxHeight: slotH * 0.92,
      });
    }

    drawFittedText(ctx, row.text, cx, cy, maxW, maxPx, {
      fontFamily: row.fontFamily || (isTitle ? DEFAULT_SANS : DEFAULT_BODY),
      weight: row.weight || (isTitle ? '900' : '700'),
      style: row.style,
      color: row.color,
      align: row.align,
      baseline: 'middle',
      shadowColor: row.glow ? 'rgba(0,0,0,0.35)' : shadowColor,
      shadowBlur: row.glow ? 4 : shadowBlur,
      shadowOffsetY: row.glow ? 1 : shadowOffsetY,
      strokeColor: row.strokeColor,
      strokeWidth: row.strokeWidth,
      letterSpacing: row.letterSpacing,
      sup: row.sup,
      autoPriceSuperscript: row.autoPriceSuperscript,
      minFontPx: row.minFontPx,
      maxLines: row.maxLines,
      maxHeight: slotH * 0.92,
    });
  }

  // Optional custom overlay (e.g., highway route shields, brand emblems)
  if (typeof cfg.drawOverlay === 'function') {
    ctx.save();
    cfg.drawOverlay(ctx, width, height, safeRect);
    ctx.restore();
  }

  // 5. Architectural anodized bezel + inset seam + corner hardware
  if (cfg.bezel !== false) {
    drawArchitecturalBezel(ctx, width, height, {
      bezelWidth: bezelW,
      bezelColor,
      accentColor: cfg.innerBorder === false ? null : accentColor,
      cornerHardware: cfg.cornerHardware !== false,
    });
  }

  // 6. Subtle diagonal glass/acrylic sheen
  if (cfg.sheen !== false) {
    drawSpecularSheen(ctx, width, height, cfg.sheenOpacity ?? 0.08);
  }

  return finalizeTexture(THREE, canvas, {
    width,
    height,
    aspect: width / height,
    paddingX: padX,
    paddingY: padY,
    emissive,
    kind: 'architectural-sign',
  });
}

// -----------------------------------------------------------------------------
// 5. INTERSTATE GAS-STATION PRICE PYLON TEXTURE BUILDER
// -----------------------------------------------------------------------------

function formatPylonPrice(rawPrice, rawSup) {
  if (rawPrice === undefined || rawPrice === null) return { base: '$0.00', sup: '9' };
  if (typeof rawPrice === 'number' && Number.isFinite(rawPrice)) {
    const fixed = rawPrice.toFixed(3);
    return { base: `$${fixed.slice(0, -1)}`, sup: rawSup ?? fixed.slice(-1) };
  }
  const str = String(rawPrice).trim();
  if (rawSup !== undefined && rawSup !== null && String(rawSup).length > 0) {
    const base = str.startsWith('$') ? str : `$${str}`;
    return { base, sup: String(rawSup) };
  }
  if (SUPERSCRIPT_RE.test(str)) {
    const base = str.startsWith('$') ? str : `$${str}`;
    return { base, sup: null };
  }
  const m = str.match(/^(\$?\d+\.\d{2})(\d)$/);
  if (m) {
    return { base: m[1].startsWith('$') ? m[1] : `$${m[1]}`, sup: m[2] };
  }
  return { base: str.startsWith('$') ? str : `$${str}`, sup: null };
}

/**
 * Builds an ultra-crisp illuminated highway gas-station price pylon texture
 * (default 1024x1536, >= 10% safe side margins on every single row & footer)
 * with brand header, recessed LED fuel-grade rows + octane/ethanol pills +
 * superscript ⁹ pricing, optional promo/warning panel, and footer banner.
 */
function createPylonTexture(THREE, config = {}) {
  const cfg = config?.profile ? { ...config.profile, ...config } : (config || {});
  let width = cfg.width;
  let height = cfg.height;
  if ((!width || !height) && cfg.meshWidth && cfg.meshHeight) {
    const fitted = fitCanvasAspect(cfg.meshWidth, cfg.meshHeight, { targetLong: 1536, maxDim: 2048 });
    width = fitted.width;
    height = fitted.height;
  }
  width = clamp(width ?? 1024, 512, 2048);
  height = clamp(height ?? 1536, 512, 2048);

  const padX = clamp(cfg.paddingX ?? 0.1, 0.1, 0.2);
  const safeLeft = width * padX;
  const safeW = width * (1 - 2 * padX);
  const cx = width * 0.5;

  const brand = String(cfg.brand || 'generic').toLowerCase();
  const isWarning = Boolean(cfg.isE15Warning || cfg.warning);
  const bundle = makeSafeCanvas(width, height);
  const { ctx, canvas } = bundle;

  // 1. Dark anodized steel pylon cabinet housing
  const cabGrad = ctx.createLinearGradient(0, 0, width, height);
  cabGrad.addColorStop(0, cfg.cabinetColor || '#1a1f28');
  cabGrad.addColorStop(0.5, '#12161e');
  cabGrad.addColorStop(1, '#0d1016');
  ctx.fillStyle = cabGrad;
  ctx.fillRect(0, 0, width, height);
  drawMicroGrain(ctx, width, height, hashString(`${brand}|${cfg.title || ''}|pylon`), 0.03);

  // Outer panel margin (inset inside cabinet bezel, while text strictly observes padX >= 10%)
  const panelInsetX = Math.round(width * 0.045);
  const panelW = width - panelInsetX * 2;

  // 2. Brand Header Banner (top ~24%)
  const hdrY = Math.round(height * 0.032);
  const hdrH = Math.round(height * 0.23);

  ctx.save();
  drawRoundedRectPath(ctx, panelInsetX, hdrY, panelW, hdrH, Math.round(width * 0.02));
  if (brand === 'loves') {
    const g = ctx.createLinearGradient(panelInsetX, hdrY, panelInsetX, hdrY + hdrH);
    g.addColorStop(0, '#ffe033');
    g.addColorStop(1, '#f5c400');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#d61a1f';
    ctx.lineWidth = Math.max(5, Math.round(width * 0.008));
    ctx.stroke();
    ctx.restore();

    const heartSize = Math.min(hdrH * 0.44, safeW * 0.2);
    const heartX = safeLeft + heartSize * 0.62;
    const heartY = hdrY + hdrH * 0.42;
    drawLovesEchoHeart(ctx, heartX, heartY, heartSize);

    const textStartX = heartX + heartSize * 0.72;
    const wordMaxW = safeLeft + safeW - textStartX;
    drawFittedText(ctx, cfg.brandName || "Love's", textStartX + wordMaxW * 0.5, hdrY + hdrH * 0.41, wordMaxW, hdrH * 0.52, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      style: 'italic',
      color: '#d61a1f',
      shadowColor: 'rgba(110,12,15,0.22)',
      shadowBlur: 6,
      shadowOffsetY: 3,
    });
    if (cfg.brandSubtitle || cfg.subtitle) {
      drawFittedText(ctx, cfg.brandSubtitle || cfg.subtitle, cx, hdrY + hdrH * 0.82, safeW, hdrH * 0.17, {
        fontFamily: DEFAULT_SANS,
        weight: '800',
        color: '#1f1a16',
      });
    }
  } else if (brand === 'costco') {
    const g = ctx.createLinearGradient(panelInsetX, hdrY, panelInsetX, hdrY + hdrH);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#edf1f5');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#005daa';
    ctx.lineWidth = Math.max(5, Math.round(width * 0.008));
    ctx.stroke();
    ctx.restore();

    drawFittedText(ctx, cfg.brandName || 'COSTCO', cx, hdrY + hdrH * 0.36, safeW, hdrH * 0.46, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      style: 'italic',
      color: '#e31837',
      shadowColor: 'rgba(0,0,0,0.14)',
      shadowBlur: 4,
      shadowOffsetY: 3,
    });
    // Classic Costco red accent bars flanking GASOLINE
    const subY = hdrY + hdrH * 0.74;
    drawFittedText(ctx, cfg.brandSubtitle || cfg.subtitle || 'GASOLINE', cx, subY, safeW * 0.78, hdrH * 0.26, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      color: '#005daa',
    });
    const barW = safeW * 0.12;
    ctx.fillStyle = '#e31837';
    for (let k = -1; k <= 1; k++) {
      ctx.fillRect(safeLeft, subY + k * (hdrH * 0.048) - 3, barW, 5);
      ctx.fillRect(safeLeft + safeW - barW, subY + k * (hdrH * 0.048) - 3, barW, 5);
    }
  } else if (brand === 'pilot') {
    const g = ctx.createLinearGradient(panelInsetX, hdrY, panelInsetX, hdrY + hdrH);
    g.addColorStop(0, '#d81534');
    g.addColorStop(1, '#a90c26');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#ffcc00';
    ctx.lineWidth = Math.max(5, Math.round(width * 0.008));
    ctx.stroke();
    ctx.restore();

    drawPilotOval(ctx, cx, hdrY + hdrH * 0.41, Math.min(safeW * 0.36, hdrH * 0.88), hdrH * 0.3);
    if (cfg.brandSubtitle || cfg.subtitle) {
      drawFittedText(ctx, cfg.brandSubtitle || cfg.subtitle, cx, hdrY + hdrH * 0.84, safeW, hdrH * 0.16, {
        fontFamily: DEFAULT_SANS,
        weight: '800',
        color: '#ffffff',
      });
    }
  } else {
    ctx.fillStyle = cfg.headerBg || '#1e3a5f';
    ctx.fill();
    ctx.strokeStyle = cfg.accentColor || '#fbbf24';
    ctx.lineWidth = Math.max(5, Math.round(width * 0.008));
    ctx.stroke();
    ctx.restore();

    drawFittedText(ctx, cfg.brandName || cfg.title || 'FUEL CENTER', cx, hdrY + hdrH * 0.42, safeW, hdrH * 0.44, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      color: cfg.headerTextColor || '#ffffff',
    });
    if (cfg.brandSubtitle || cfg.subtitle) {
      drawFittedText(ctx, cfg.brandSubtitle || cfg.subtitle, cx, hdrY + hdrH * 0.8, safeW, hdrH * 0.18, {
        fontFamily: DEFAULT_BODY,
        weight: '700',
        color: cfg.accentColor || '#fde047',
      });
    }
  }

  // 3. Fuel Grade LED Rows + Optional Promo/Warning Box + Footer Layout
  const hasFooter = Boolean(cfg.footer || cfg.footerSub);
  const footerH = hasFooter ? Math.round(height * 0.155) : 0;
  const footerY = height - footerH - Math.round(height * 0.03);

  const promoLines = Array.isArray(cfg.promoLines) ? cfg.promoLines : [];
  const hasPromo = promoLines.length > 0;
  const promoH = hasPromo ? Math.round(height * 0.18) : 0;

  const gapY = Math.round(height * 0.02);
  const rowsTop = hdrY + hdrH + gapY;
  const rowsBottom = (hasFooter ? footerY : height - Math.round(height * 0.035)) - (hasPromo ? promoH + gapY : 0) - gapY;
  const rowsAvailH = Math.max(120, rowsBottom - rowsTop);

  // Normalize rows from either `cfg.rows` / `cfg.grades` OR single hero price config
  let rows = Array.isArray(cfg.rows) ? cfg.rows : Array.isArray(cfg.grades) ? cfg.grades : [];
  if (!rows.length) {
    rows = [
      {
        label: cfg.gradeLabel || (isWarning ? '⚠ UNLEADED 88' : 'UNLEADED REGULAR 87'),
        badge: cfg.gradeBadge || (isWarning ? 'E15' : brand === 'costco' ? 'TOP TIER' : 'UNL 87'),
        badgeBg: isWarning ? '#dc2626' : brand === 'costco' ? '#005daa' : '#15803d',
        badgeColor: '#ffffff',
        price: cfg.price ?? '$3.09',
        sup: cfg.priceFrac ?? cfg.sup ?? '9',
        ledColor: isWarning ? '#f87171' : brand === 'loves' ? '#4ade80' : '#fbbf24',
        warning: isWarning,
      },
    ];
  }

  const rowGap = rows.length > 1 ? Math.round(height * 0.016) : 0;
  const rowH = Math.max(80, (rowsAvailH - rowGap * (rows.length - 1)) / rows.length);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const ry = rowsTop + i * (rowH + rowGap);
    const rowWarn = Boolean(r.warning || (i === 0 && isWarning));

    // Recessed dark LED display bay
    ctx.save();
    drawRoundedRectPath(ctx, panelInsetX, ry, panelW, rowH, Math.round(width * 0.018));
    ctx.fillStyle = rowWarn ? '#1c0a0d' : '#080c12';
    ctx.fill();
    ctx.strokeStyle = r.borderColor || (rowWarn ? '#ef4444' : '#334155');
    ctx.lineWidth = Math.max(4, Math.round(width * 0.006));
    ctx.stroke();

    // Subtle LED scanline louvers inside display bay
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let sy = ry; sy < ry + rowH; sy += 8) {
      ctx.fillRect(panelInsetX, sy, panelW, 2);
    }
    ctx.restore();

    const innerLeft = safeLeft;
    const innerW = safeW;
    const ledColor = r.ledColor || (rowWarn ? '#f87171' : i === 0 && brand === 'loves' ? '#4ade80' : '#fbbf24');
    const priceFmt = formatPylonPrice(r.price, r.sup ?? r.priceFrac);

    if (rows.length === 1 || rowH >= height * 0.24) {
      // Hero stacked LED layout: top grade + pill badge, big glowing LED price centered below!
      const headerRowY = ry + rowH * 0.22;
      const badgeText = r.badge || r.pill || '';
      if (badgeText) {
        const pillH = Math.min(rowH * 0.2, 58);
        const pillMaxW = innerW * 0.32;
        const labelMaxW = innerW - pillMaxW - 18;
        drawFittedText(ctx, r.label || 'REGULAR 87', innerLeft, headerRowY, labelMaxW, rowH * 0.16, {
          fontFamily: DEFAULT_SANS,
          weight: '900',
          color: rowWarn ? '#fde047' : '#e2e8f0',
          align: 'left',
        });
        drawPillBadge(ctx, badgeText, innerLeft + innerW, headerRowY, pillMaxW, pillH, {
          align: 'right',
          bg: r.badgeBg || (rowWarn ? '#dc2626' : '#1d4ed8'),
          color: r.badgeColor || '#ffffff',
          borderColor: rowWarn ? '#fde047' : 'rgba(255,255,255,0.35)',
        });
      } else {
        drawFittedText(ctx, r.label || 'REGULAR 87', cx, headerRowY, innerW, rowH * 0.17, {
          fontFamily: DEFAULT_SANS,
          weight: '900',
          color: rowWarn ? '#fde047' : '#e2e8f0',
        });
      }

      const priceY = r.note ? ry + rowH * 0.56 : ry + rowH * 0.62;
      drawFittedText(ctx, priceFmt.base, cx, priceY, innerW * 0.94, rowH * 0.46, {
        fontFamily: DEFAULT_MONO,
        weight: '900',
        color: ledColor,
        sup: priceFmt.sup,
        supScale: 0.54,
        supLift: 0.22,
        shadowColor: ledColor,
        shadowBlur: 18,
      });

      if (r.note) {
        drawFittedText(ctx, r.note, cx, ry + rowH * 0.87, innerW, rowH * 0.13, {
          fontFamily: DEFAULT_MONO,
          weight: '800',
          color: r.noteColor || (rowWarn ? '#fca5a5' : '#cbd5e1'),
          autoPriceSuperscript: true,
        });
      }
    } else {
      // Multi-grade compact LED row: left grade + octane/ethanol pill, right glowing LED price!
      const leftZoneW = innerW * 0.46;
      const rightZoneW = innerW * 0.5;
      const badgeText = r.badge || r.pill || '';

      if (badgeText) {
        drawFittedText(ctx, r.label || 'REGULAR', innerLeft, ry + rowH * 0.34, leftZoneW, rowH * 0.27, {
          fontFamily: DEFAULT_SANS,
          weight: '900',
          color: rowWarn ? '#fde047' : '#f1f5f9',
          align: 'left',
        });
        const pillH = Math.min(rowH * 0.34, 46);
        const pillWMax = leftZoneW * 0.88;
        drawPillBadge(ctx, badgeText, innerLeft, ry + rowH * 0.72, pillWMax, pillH, {
          align: 'left',
          bg: r.badgeBg || (rowWarn ? '#dc2626' : '#1e40af'),
          color: r.badgeColor || '#ffffff',
          borderColor: rowWarn ? '#fde047' : 'rgba(255,255,255,0.28)',
        });
      } else {
        drawFittedText(ctx, r.label || 'REGULAR', innerLeft, ry + rowH * 0.5, leftZoneW, rowH * 0.32, {
          fontFamily: DEFAULT_SANS,
          weight: '900',
          color: rowWarn ? '#fde047' : '#f1f5f9',
          align: 'left',
        });
      }

      drawFittedText(ctx, priceFmt.base, innerLeft + innerW, ry + rowH * 0.53, rightZoneW, rowH * 0.62, {
        fontFamily: DEFAULT_MONO,
        weight: '900',
        color: ledColor,
        align: 'right',
        sup: priceFmt.sup,
        supScale: 0.54,
        supLift: 0.22,
        shadowColor: ledColor,
        shadowBlur: 14,
      });
    }
  }

  // 4. Optional Promo / Net Price / E15 Warning Panel
  if (hasPromo) {
    const py = rowsBottom + gapY;
    ctx.save();
    drawRoundedRectPath(ctx, panelInsetX, py, panelW, promoH, Math.round(width * 0.018));
    ctx.fillStyle = cfg.promoBg || (isWarning ? '#450a0a' : '#101827');
    ctx.fill();
    ctx.strokeStyle = cfg.promoBorder || (isWarning ? '#facc15' : brand === 'loves' ? '#ffd100' : '#38bdf8');
    ctx.lineWidth = Math.max(4, Math.round(width * 0.006));
    ctx.stroke();
    ctx.restore();

    const pPadY = promoH * 0.12;
    const pUsableH = promoH - pPadY * 2;
    const step = pUsableH / promoLines.length;
    for (let i = 0; i < promoLines.length; i++) {
      const ln = normalizeLineEntry(promoLines[i], i === 0 ? '#fde047' : '#e2e8f0');
      drawFittedText(ctx, ln.text, cx, py + pPadY + step * (i + 0.5), safeW, ln.maxFontPx || step * 0.72, {
        fontFamily: ln.fontFamily || (i === 1 ? DEFAULT_MONO : DEFAULT_SANS),
        weight: ln.weight || '900',
        color: ln.color,
        autoPriceSuperscript: ln.autoPriceSuperscript ?? true,
      });
    }
  }

  // 5. Bottom Tenant / Amenity Footer Banner
  if (hasFooter) {
    ctx.save();
    drawRoundedRectPath(ctx, panelInsetX, footerY, panelW, footerH, Math.round(width * 0.018));
    ctx.fillStyle = cfg.footerBg || (isWarning ? '#702082' : brand === 'loves' ? '#008c15' : '#005daa');
    ctx.fill();
    ctx.strokeStyle = cfg.footerBorder || 'rgba(255,255,255,0.28)';
    ctx.lineWidth = Math.max(3, Math.round(width * 0.005));
    ctx.stroke();
    ctx.restore();

    if (cfg.footer && cfg.footerSub) {
      drawFittedText(ctx, cfg.footer, cx, footerY + footerH * 0.36, safeW, footerH * 0.32, {
        fontFamily: DEFAULT_SANS,
        weight: '900',
        color: cfg.footerColor || '#ffffff',
        autoPriceSuperscript: true,
        shadowColor: 'rgba(0,0,0,0.45)',
        shadowBlur: 5,
        shadowOffsetY: 2,
      });
      drawFittedText(ctx, cfg.footerSub, cx, footerY + footerH * 0.74, safeW, footerH * 0.22, {
        fontFamily: DEFAULT_BODY,
        weight: '800',
        color: cfg.footerSubColor || '#fef08a',
        autoPriceSuperscript: true,
      });
    } else {
      drawFittedText(ctx, cfg.footer || cfg.footerSub, cx, footerY + footerH * 0.52, safeW, footerH * 0.38, {
        fontFamily: DEFAULT_SANS,
        weight: '900',
        color: cfg.footerColor || '#ffffff',
        autoPriceSuperscript: true,
      });
    }
  }

  // 6. Pylon bezel framing & subtle specular glass sheen
  drawArchitecturalBezel(ctx, width, height, {
    bezelWidth: Math.round(width * 0.022),
    bezelColor: '#252c37',
    accentColor: null,
    cornerHardware: true,
  });
  if (cfg.sheen !== false) {
    drawSpecularSheen(ctx, width, height, cfg.sheenOpacity ?? 0.075);
  }

  return finalizeTexture(THREE, canvas, {
    width,
    height,
    aspect: width / height,
    paddingX: padX,
    kind: 'pylon',
    brand,
  });
}

// -----------------------------------------------------------------------------
// 6. FUEL DISPENSER TOPPER / LCD / GRADE / COMPLIANCE FOOTER TEXTURE BUILDER
// -----------------------------------------------------------------------------

function renderPumpTopper(ctx, w, h, cfg) {
  const padX = clamp(cfg.paddingX ?? 0.1, 0.1, 0.22);
  const safeW = w * (1 - 2 * padX);
  const cx = w * 0.5;
  const brand = String(cfg.brand || 'generic').toLowerCase();
  const isWarning = Boolean(cfg.isE15Warning || cfg.warning);

  const bg = cfg.bgColor || cfg.bg || (isWarning ? '#facc15' : brand === 'costco' ? '#005daa' : brand === 'loves' ? '#d61a1f' : '#1e293b');
  const bg2 = cfg.bgColor2 || (isWarning ? '#eab308' : brand === 'costco' ? '#00427c' : brand === 'loves' ? '#a61115' : '#0f172a');
  const fg = cfg.textColor || (isWarning ? '#18181b' : '#ffffff');
  const subFg = cfg.subtitleColor || (isWarning ? '#7f1d1d' : '#fef08a');
  const border = cfg.accentColor || cfg.border || (isWarning ? '#c8102e' : '#ffffff');

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, bg);
  g.addColorStop(1, bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  drawMicroGrain(ctx, w, h, hashString(`${brand}|topper|${cfg.title || ''}`), 0.025);

  const line1 = cfg.title || cfg.line1 || (isWarning ? '⚠ [E15] TRAP' : brand === 'costco' ? 'COSTCO GAS' : "LOVE'S REG 87");
  const line2 = cfg.subtitle || cfg.line2 || '';

  if (line2) {
    drawFittedText(ctx, line1, cx, h * 0.35, safeW, h * 0.32, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      style: brand === 'costco' ? 'italic' : '',
      color: fg,
      shadowColor: isWarning ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.42)',
      shadowBlur: 6,
      shadowOffsetY: 3,
      autoPriceSuperscript: true,
    });
    // Subtle divider bar
    ctx.fillStyle = isWarning ? 'rgba(24,24,27,0.22)' : 'rgba(255,255,255,0.25)';
    ctx.fillRect(w * padX, h * 0.54, safeW, Math.max(2, Math.round(h * 0.01)));

    drawFittedText(ctx, line2, cx, h * 0.74, safeW, h * 0.25, {
      fontFamily: DEFAULT_MONO,
      weight: '900',
      color: subFg,
      shadowColor: isWarning ? null : 'rgba(0,0,0,0.45)',
      shadowBlur: 5,
      shadowOffsetY: 2,
      autoPriceSuperscript: true,
    });
  } else {
    drawFittedText(ctx, line1, cx, h * 0.52, safeW, h * 0.42, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      color: fg,
      autoPriceSuperscript: true,
    });
  }

  drawArchitecturalBezel(ctx, w, h, {
    bezelWidth: Math.round(Math.min(w, h) * 0.045),
    bezelColor: '#1f2630',
    accentColor: border,
    cornerHardware: true,
  });
  if (cfg.sheen !== false) drawSpecularSheen(ctx, w, h, 0.09);
}

function renderPumpFooter(ctx, w, h, cfg) {
  const padX = clamp(cfg.paddingX ?? 0.1, 0.1, 0.22);
  const safeW = w * (1 - 2 * padX);
  const isWarning = Boolean(cfg.isE15Warning || cfg.warning);
  const bg = cfg.bgColor || (isWarning ? '#991b1b' : '#182230');
  const fg = cfg.textColor || (isWarning ? '#fde047' : '#f1f5f9');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  drawMicroGrain(ctx, w, h, hashString(`footer|${cfg.footer || cfg.text || ''}`), 0.025);

  const primary = cfg.footer || cfg.title || cfg.text || 'PURE REGULAR 87 (≤10% ETHANOL) · F-150 SAFE';
  const secondary = cfg.subtitle || cfg.line2 || '';

  if (secondary) {
    drawFittedText(ctx, primary, w * 0.5, h * 0.36, safeW, h * 0.3, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      color: fg,
      autoPriceSuperscript: true,
    });
    drawFittedText(ctx, secondary, w * 0.5, h * 0.72, safeW, h * 0.22, {
      fontFamily: DEFAULT_MONO,
      weight: '800',
      color: cfg.subtitleColor || '#cbd5e1',
      autoPriceSuperscript: true,
    });
  } else {
    drawFittedText(ctx, primary, w * 0.5, h * 0.52, safeW, h * 0.38, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      color: fg,
      autoPriceSuperscript: true,
    });
  }

  drawArchitecturalBezel(ctx, w, h, {
    bezelWidth: Math.round(Math.min(w, h) * 0.05),
    bezelColor: '#0f172a',
    accentColor: cfg.accentColor || (isWarning ? '#facc15' : '#38bdf8'),
    cornerHardware: false,
  });
  if (cfg.sheen !== false) drawSpecularSheen(ctx, w, h, 0.06);
}

function renderPumpGradeDecal(ctx, w, h, cfg) {
  const padX = clamp(cfg.paddingX ?? 0.1, 0.1, 0.2);
  const safeW = w * (1 - 2 * padX);
  const bg = cfg.bgColor || '#facc15';
  const fg = cfg.textColor || '#0f172a';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  drawMicroGrain(ctx, w, h, hashString(`grade|${cfg.octane || '87'}`), 0.02);

  drawFittedText(ctx, String(cfg.octane || '87'), w * 0.5, h * 0.36, safeW, h * 0.42, {
    fontFamily: DEFAULT_SANS,
    weight: '900',
    color: fg,
  });
  drawFittedText(ctx, cfg.gradeName || 'REGULAR', w * 0.5, h * 0.64, safeW, h * 0.15, {
    fontFamily: DEFAULT_SANS,
    weight: '900',
    color: fg,
  });
  if (cfg.price) {
    const p = formatPylonPrice(cfg.price, cfg.sup);
    drawFittedText(ctx, p.base, w * 0.5, h * 0.83, safeW, h * 0.16, {
      fontFamily: DEFAULT_MONO,
      weight: '900',
      color: fg,
      sup: p.sup,
    });
  }

  drawArchitecturalBezel(ctx, w, h, {
    bezelWidth: Math.round(Math.min(w, h) * 0.045),
    bezelColor: '#0f172a',
    accentColor: 'rgba(255,255,255,0.45)',
    cornerHardware: false,
  });
  if (cfg.sheen !== false) drawSpecularSheen(ctx, w, h, 0.1);
}

function renderFullPumpDispenser(ctx, w, h, state) {
  const padX = clamp(state.paddingX ?? 0.1, 0.1, 0.18);
  const safeLeft = w * padX;
  const safeW = w * (1 - 2 * padX);
  const cx = w * 0.5;

  const brand = String(state.brand || 'loves').toLowerCase();
  const isWarning = Boolean(state.isE15Warning || state.warning);
  const pumpNum = state.pumpNum || 0;
  const gallons = Math.max(0, finiteOr(state.gallons, 0));
  const total = Math.max(0, finiteOr(state.total ?? state.sale, 0));
  const basePriceNum = finiteOr(state.priceNum ?? state.unitPrice, 3.099);
  const appActive = Boolean(state.appActive);
  const pumping = Boolean(state.pumping);
  const done = Boolean(state.done);
  const e15Flash = Boolean(state.e15Flash);
  const effPrice = Number.isFinite(Number(state.unitPrice))
    ? Number(state.unitPrice)
    : appActive && brand === 'loves'
      ? Math.max(0.01, basePriceNum - 0.1)
      : basePriceNum;

  // 1. Dispenser faceplate housing (brushed metallic off-white / light slate)
  const plateGrad = ctx.createLinearGradient(0, 0, 0, h);
  plateGrad.addColorStop(0, brand === 'costco' ? '#edf2f7' : '#f3f1ec');
  plateGrad.addColorStop(1, brand === 'costco' ? '#dce4ec' : '#e2dfd7');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(0, 0, w, h);
  drawMicroGrain(ctx, w, h, hashString(`pump|${brand}|${pumpNum}`), 0.022);

  // 2. Brand Header Band (0..15.5% height)
  const hdrH = Math.round(h * 0.155);
  const hdrBg = brand === 'loves' ? '#ffd100' : brand === 'pilot' ? '#c8102e' : '#005daa';
  ctx.fillStyle = hdrBg;
  ctx.fillRect(0, 0, w, hdrH);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, hdrH - 6, w, 6);

  if (brand === 'loves') {
    const hSize = hdrH * 0.54;
    const hx = safeLeft + hSize * 0.5;
    drawLovesEchoHeart(ctx, hx, hdrH * 0.48, hSize);
    const tx = hx + hSize * 0.68;
    const tw = safeLeft + safeW - tx;
    drawFittedText(ctx, "Love's", tx, hdrH * 0.36, tw, hdrH * 0.44, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      style: 'italic',
      color: '#d61a1f',
      align: 'left',
    });
    drawFittedText(
      ctx,
      state.headerSub || (pumpNum ? `PUMP #${pumpNum} · PURE REG 87` : 'PURE REGULAR 87 · TOP TIER'),
      tx,
      hdrH * 0.74,
      tw,
      hdrH * 0.2,
      { fontFamily: DEFAULT_MONO, weight: '800', color: '#1f1a16', align: 'left' }
    );
  } else if (brand === 'costco') {
    drawFittedText(ctx, state.headerTitle || 'COSTCO GAS', safeLeft, hdrH * 0.36, safeW, hdrH * 0.42, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      style: 'italic',
      color: '#ffffff',
      align: 'left',
    });
    drawFittedText(
      ctx,
      state.headerSub || (pumpNum ? `POS #${pumpNum} · KIRKLAND TOP TIER` : 'KIRKLAND TOP TIER · 87 / 91'),
      safeLeft,
      hdrH * 0.75,
      safeW,
      hdrH * 0.2,
      { fontFamily: DEFAULT_MONO, weight: '800', color: '#fde047', align: 'left' }
    );
  } else {
    drawFittedText(ctx, state.headerTitle || 'Pilot #328', safeLeft, hdrH * 0.36, safeW, hdrH * 0.42, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      style: 'italic',
      color: '#ffcc00',
      align: 'left',
    });
    drawFittedText(
      ctx,
      state.headerSub || (pumpNum ? `PUMP #${pumpNum} · ⚠ [E15] TRAP` : '⚠ [E15] 15% ETHANOL TRAP'),
      safeLeft,
      hdrH * 0.75,
      safeW,
      hdrH * 0.2,
      { fontFamily: DEFAULT_MONO, weight: '900', color: '#ffffff', align: 'left' }
    );
  }

  // 3. Recessed Backlit LCD Readout Window (18%..43% height)
  const lcdX = Math.round(w * 0.06);
  const lcdY = Math.round(h * 0.18);
  const lcdW = w - lcdX * 2;
  const lcdH = Math.round(h * 0.25);

  ctx.save();
  // Outer recessed dark metallic bezel
  drawRoundedRectPath(ctx, lcdX - 8, lcdY - 8, lcdW + 16, lcdH + 16, 22);
  ctx.fillStyle = '#1f2733';
  ctx.fill();

  drawRoundedRectPath(ctx, lcdX, lcdY, lcdW, lcdH, 16);
  const lcdGrad = ctx.createLinearGradient(lcdX, lcdY, lcdX, lcdY + lcdH);
  if (e15Flash) {
    lcdGrad.addColorStop(0, '#7f1d1d');
    lcdGrad.addColorStop(1, '#450a0a');
  } else {
    lcdGrad.addColorStop(0, '#0f1b2d');
    lcdGrad.addColorStop(1, '#08101c');
  }
  ctx.fillStyle = lcdGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(5, Math.round(w * 0.008));
  ctx.strokeStyle = e15Flash ? '#facc15' : pumping ? '#22c55e' : done ? '#38bdf8' : isWarning ? '#ef4444' : '#334155';
  ctx.stroke();

  // Subtle LCD scanlines & glass backlight polish
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.032)';
  for (let sy = lcdY; sy < lcdY + lcdH; sy += 6) {
    ctx.fillRect(lcdX, sy, lcdW, 2);
  }
  ctx.restore();

  // LCD inner safe zone (>= 10% horizontal padding from canvas edge!)
  const lcdInnerLeft = safeLeft;
  const lcdInnerRight = w - safeLeft;
  const lcdInnerW = safeW;

  const statusText = e15Flash
    ? '⛔ E15 BLOCKED — DO NOT PUMP!'
    : pumping
      ? '⛽ PUMPING REGULAR 87 ▸▸▸'
      : done
        ? '✓ AUTO-SHUTOFF · TANK FULL!'
        : 'THIS SALE $';

  drawFittedText(ctx, statusText, lcdInnerLeft, lcdY + lcdH * 0.16, lcdInnerW * 0.96, lcdH * 0.12, {
    fontFamily: DEFAULT_MONO,
    weight: '800',
    color: e15Flash ? '#fde047' : pumping ? '#4ade80' : done ? '#38bdf8' : '#94a3b8',
    align: 'left',
  });

  drawFittedText(ctx, `$${total.toFixed(2)}`, lcdInnerRight, lcdY + lcdH * 0.37, lcdInnerW * 0.66, lcdH * 0.28, {
    fontFamily: DEFAULT_MONO,
    weight: '900',
    color: e15Flash ? '#fca5a5' : pumping ? '#4ade80' : '#f8fafc',
    align: 'right',
    shadowColor: pumping ? '#22c55e' : '#38bdf8',
    shadowBlur: 12,
  });

  drawFittedText(ctx, 'GALLONS', lcdInnerLeft, lcdY + lcdH * 0.63, lcdInnerW * 0.34, lcdH * 0.12, {
    fontFamily: DEFAULT_SANS,
    weight: '800',
    color: '#94a3b8',
    align: 'left',
  });

  drawFittedText(ctx, gallons.toFixed(3), lcdInnerRight, lcdY + lcdH * 0.66, lcdInnerW * 0.62, lcdH * 0.24, {
    fontFamily: DEFAULT_MONO,
    weight: '900',
    color: '#38bdf8',
    align: 'right',
    shadowColor: '#38bdf8',
    shadowBlur: 10,
  });

  // Price per gallon bottom strip inside LCD
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(lcdInnerLeft, lcdY + lcdH * 0.8, lcdInnerW, 2);
  const priceLine =
    state.priceLine ||
    (isWarning
      ? `UNL 88 [E15]: $${effPrice.toFixed(3)} (15% ETHANOL!)`
      : `PRICE/GAL: $${effPrice.toFixed(3)}${appActive ? ' (APP -10¢!)' : ''}`);
  drawFittedText(ctx, priceLine, lcdInnerLeft, lcdY + lcdH * 0.9, lcdInnerW, lcdH * 0.115, {
    fontFamily: DEFAULT_MONO,
    weight: '800',
    color: appActive && brand === 'loves' ? '#4ade80' : '#fbbf24',
    align: 'left',
    autoPriceSuperscript: true,
  });

  // 4. Card Reader + PIN Keypad Deck (45.5%..64.5% height)
  const deckY = Math.round(h * 0.455);
  const deckH = Math.round(h * 0.19);
  const deckGap = Math.round(w * 0.032);
  const modW = (w - lcdX * 2 - deckGap) * 0.5;

  // Left: Card / NFC reader module
  ctx.save();
  drawRoundedRectPath(ctx, lcdX, deckY, modW, deckH, 14);
  ctx.fillStyle = appActive && brand === 'loves' ? '#064e3b' : '#1e293b';
  ctx.fill();
  ctx.strokeStyle = appActive && brand === 'loves' ? '#4ade80' : '#475569';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  const cardCx = lcdX + modW * 0.5;
  const cardSafeW = modW * 0.82;
  const cardPrompt =
    state.cardPrompt ||
    (brand === 'costco'
      ? 'TAP GOLD STAR CARD'
      : brand === 'loves'
        ? appActive
          ? "✓ LOVE'S APP ACTIVE!"
          : "SCAN LOVE'S APP"
        : 'PILOT MYREWARDS');
  drawFittedText(ctx, cardPrompt, cardCx, deckY + deckH * 0.2, cardSafeW, deckH * 0.16, {
    fontFamily: DEFAULT_SANS,
    weight: '800',
    color: appActive && brand === 'loves' ? '#4ade80' : '#38bdf8',
  });
  // Glowing green card insertion slot
  const slotW = modW * 0.66;
  const slotH = deckH * 0.13;
  ctx.fillStyle = '#090f19';
  ctx.fillRect(cardCx - slotW * 0.5, deckY + deckH * 0.37, slotW, slotH);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(cardCx - slotW * 0.44, deckY + deckH * 0.415, slotW * 0.88, Math.max(4, slotH * 0.3));

  drawFittedText(
    ctx,
    state.paymentNote || (brand === 'costco' ? 'VISA / PIN DEBIT ONLY' : 'PAYPAL DEBIT 5% GAS'),
    cardCx,
    deckY + deckH * 0.68,
    cardSafeW,
    deckH * 0.13,
    { fontFamily: DEFAULT_BODY, weight: '800', color: '#e2e8f0' }
  );
  drawFittedText(ctx, 'NFC TAP · INSERT · RECEIPT', cardCx, deckY + deckH * 0.86, cardSafeW, deckH * 0.11, {
    fontFamily: DEFAULT_MONO,
    weight: '700',
    color: '#94a3b8',
  });

  // Right: Tactile metallic PIN keypad
  const padBoxX = lcdX + modW + deckGap;
  ctx.save();
  drawRoundedRectPath(ctx, padBoxX, deckY, modW, deckH, 14);
  ctx.fillStyle = '#cbd5e1';
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  const keys = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['CLR', '0', 'ENT'],
  ];
  const kpPad = modW * 0.08;
  const kpGap = modW * 0.04;
  const keyW = (modW - kpPad * 2 - kpGap * 2) / 3;
  const keyH = (deckH - kpPad * 2 - kpGap * 3) / 4;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const kx = padBoxX + kpPad + c * (keyW + kpGap);
      const ky = deckY + kpPad + r * (keyH + kpGap);
      ctx.save();
      drawRoundedRectPath(ctx, kx, ky, keyW, keyH, 6);
      ctx.fillStyle = r === 3 && c === 0 ? '#dc2626' : r === 3 && c === 2 ? '#16a34a' : '#334155';
      ctx.fill();
      ctx.restore();
      drawFittedText(ctx, keys[r][c], kx + keyW * 0.5, ky + keyH * 0.52, keyW * 0.78, keyH * 0.56, {
        fontFamily: DEFAULT_MONO,
        weight: '800',
        color: '#ffffff',
      });
    }
  }

  // 5. Fuel Grade Selector Buttons (67%..86.5% height)
  const gradeY = Math.round(h * 0.67);
  const gradeH = Math.round(h * 0.195);
  let grades = Array.isArray(state.grades) && state.grades.length ? state.grades : null;
  if (!grades) {
    if (brand === 'costco') {
      grades = [
        { octane: '87', name: 'REGULAR', bg: '#facc15', fg: '#0f172a', price: effPrice },
        { octane: '91', name: 'PREMIUM', bg: '#dc2626', fg: '#ffffff', price: state.premiumPrice ?? effPrice + 0.36 },
      ];
    } else if (isWarning) {
      grades = [
        { octane: '88', name: 'E15 15%', bg: '#1d4ed8', fg: '#ffffff', price: effPrice },
        { octane: '87', name: 'PLUS', bg: '#facc15', fg: '#0f172a', price: effPrice + 0.6 },
        { octane: '91', name: 'SUPER', bg: '#dc2626', fg: '#ffffff', price: effPrice + 1.1 },
      ];
    } else {
      grades = [
        { octane: '87', name: 'REGULAR', bg: '#facc15', fg: '#0f172a', price: effPrice },
        { octane: '89', name: 'MIDGRADE', bg: '#e2e8f0', fg: '#0f172a', price: effPrice + 0.25 },
        { octane: '91', name: 'PREMIUM', bg: '#dc2626', fg: '#ffffff', price: effPrice + 0.45 },
      ];
    }
  }

  const gGap = Math.round(w * 0.026);
  const btnW = (w - lcdX * 2 - gGap * (grades.length - 1)) / grades.length;
  for (let i = 0; i < grades.length; i++) {
    const gr = grades[i];
    const bx = lcdX + i * (btnW + gGap);
    const bcx = bx + btnW * 0.5;
    const bSafeW = btnW * 0.8;

    ctx.save();
    drawRoundedRectPath(ctx, bx, gradeY, btnW, gradeH, 16);
    ctx.fillStyle = gr.bg || '#facc15';
    ctx.fill();
    ctx.lineWidth = Math.max(4, Math.round(w * 0.007));
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();

    const pFmt = formatPylonPrice(gr.price, gr.sup);
    drawFittedText(ctx, String(gr.octane || '87'), bcx, gradeY + gradeH * 0.3, bSafeW, gradeH * 0.38, {
      fontFamily: DEFAULT_SANS,
      weight: '900',
      color: gr.fg || '#0f172a',
    });
    drawFittedText(ctx, gr.name || 'REGULAR', bcx, gradeY + gradeH * 0.6, bSafeW, gradeH * 0.155, {
      fontFamily: DEFAULT_SANS,
      weight: '800',
      color: gr.fg || '#0f172a',
    });
    drawFittedText(ctx, pFmt.base, bcx, gradeY + gradeH * 0.83, bSafeW, gradeH * 0.175, {
      fontFamily: DEFAULT_MONO,
      weight: '900',
      color: gr.fg || '#0f172a',
      sup: pFmt.sup,
    });
  }

  // 6. Bottom Compliance Footer Band (89%..100% height — strictly >= 10% side margins!)
  const ftrY = Math.round(h * 0.89);
  const ftrH = h - ftrY;
  ctx.fillStyle = isWarning ? '#b91c1c' : '#1e293b';
  ctx.fillRect(0, ftrY, w, ftrH);
  ctx.fillStyle = isWarning ? '#fde047' : '#38bdf8';
  ctx.fillRect(0, ftrY, w, 5);

  const footerText =
    state.footer ||
    (isWarning
      ? "⚠ E15 — NOT REG 87! SKIP FOR 2009 F-150 · GO TO LOVE'S!"
      : brand === 'loves'
        ? 'PURE REGULAR 87 (≤10% ETHANOL) · F-150 SAFE'
        : 'EXTRA-LONG REACH HOSE · FITS BOTH SIDES OF F-150');

  drawFittedText(ctx, footerText, cx, ftrY + ftrH * 0.52, safeW, ftrH * 0.36, {
    fontFamily: DEFAULT_SANS,
    weight: '800',
    color: isWarning ? '#fde047' : '#f1f5f9',
    autoPriceSuperscript: true,
    maxLines: 2,
    maxHeight: ftrH * 0.82,
  });

  // Subtle glass faceplate specular sheen
  if (state.sheen !== false) {
    drawSpecularSheen(ctx, w, h, state.sheenOpacity ?? 0.065);
  }
}

/**
 * Builds crisp fuel dispenser signage textures:
 *  - `mode: 'full'` (default, 1024x1536): complete interactive dispenser face w/
 *    brand header, backlit LCD readout, payment deck, grade buttons, and >=10%
 *    padded compliance footer — exposes `tex.userData.redraw(patch)` for live pumping!
 *  - `mode: 'topper'` (1024x512): pump canopy topper (`COSTCO GAS` / `$4.83⁹ · TOP TIER`)
 *  - `mode: 'footer'` (1024x224): standalone compliance footer decal
 *  - `mode: 'grade'`  (512x512): standalone octane selector button decal
 */
function createPumpScreenTexture(THREE, config = {}) {
  const baseCfg = config?.profile ? { ...config.profile, ...config } : { ...(config || {}) };
  const mode = String(baseCfg.mode || 'full').toLowerCase();

  let defaultW = 1024;
  let defaultH = 1536;
  if (mode === 'topper') {
    defaultW = 1024;
    defaultH = 512;
  } else if (mode === 'footer') {
    defaultW = 1024;
    defaultH = 224;
  } else if (mode === 'grade') {
    defaultW = 512;
    defaultH = 512;
  }

  let width = baseCfg.width;
  let height = baseCfg.height;
  if ((!width || !height) && baseCfg.meshWidth && baseCfg.meshHeight) {
    const fitted = fitCanvasAspect(baseCfg.meshWidth, baseCfg.meshHeight, {
      targetLong: mode === 'full' ? 1536 : 1024,
      maxDim: 2048,
      minDim: 224,
    });
    width = fitted.width;
    height = fitted.height;
  }
  width = clamp(width ?? defaultW, 256, 2048);
  height = clamp(height ?? defaultH, 128, 2048);

  const bundle = makeSafeCanvas(width, height);
  const { ctx, canvas } = bundle;
  let currentState = { ...baseCfg };

  const renderCurrent = () => {
    ctx.clearRect(0, 0, width, height);
    if (mode === 'topper') renderPumpTopper(ctx, width, height, currentState);
    else if (mode === 'footer') renderPumpFooter(ctx, width, height, currentState);
    else if (mode === 'grade') renderPumpGradeDecal(ctx, width, height, currentState);
    else renderFullPumpDispenser(ctx, width, height, currentState);
  };

  renderCurrent();

  const tex = finalizeTexture(THREE, canvas, {
    width,
    height,
    aspect: width / height,
    paddingX: clamp(baseCfg.paddingX ?? 0.1, 0.1, 0.22),
    mode,
    kind: 'pump-screen',
  });

  tex.userData.redraw = (patch = {}) => {
    currentState = { ...currentState, ...(patch || {}) };
    renderCurrent();
    tex.needsUpdate = true;
    return tex;
  };

  return tex;
}

export {
  drawFittedText,
  createArchitecturalSignTexture,
  createPylonTexture,
  createPumpScreenTexture,
  measureFittedFontSize,
  fitCanvasAspect,
  parsePriceTokens,
  makeSafeCanvas,
};

// =============================================================================
// Phoenix AmericaFest & Fuentes Rally III 2026 — Live Interactive Charts & Drawers
// Exports: mountFuelStudio, mountTopoMap, mountItinerary, mountBasecamp
// Zero PII / VIN / plate / personal identifiers. Crisp tabular numerals only.
// =============================================================================

import {
  ROUTES,
  FUEL_MATRIX,
  STATIONS,
  SAVINGS_MODES,
  GASBUDDY_VERDICT,
  DAYS,
  CHECKS,
  HOTELS,
  PARK_COST,
  START_FUEL_GAL,
  SAFETY_FLOOR_GAL,
  EXTERNAL_LINKS,
  MAP_CORE_STOPS,
  MAP_EXTRAS,
  BASECAMP_CARDS,
  getSavingsMode,
  getEffectiveStationPrice,
  computeFuelScenario
} from "./trip-data.js";

const CHECKLIST_STORAGE_KEY = "desert_run_checks_v3";

// -----------------------------------------------------------------------------
// Scoped Self-Contained Design System (Warm Southwest Editorial + Tabular Mono)
// -----------------------------------------------------------------------------
function ensureStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById("lc-drawer-styles")) return;
  const style = document.createElement("style");
  style.id = "lc-drawer-styles";
  style.textContent = `
    .lc-root {
      --lc-paper: #FAF5EB;
      --lc-card: #FFFDF8;
      --lc-sand: #EFE6D6;
      --lc-line: #E2D6C1;
      --lc-line-strong: #CBBAA0;
      --lc-ink: #1E1A16;
      --lc-soft: #594F45;
      --lc-mute: #827668;
      --lc-terra: #D44D2E;
      --lc-terra-dark: #B0391D;
      --lc-amber: #C97E1D;
      --lc-pine: #217A5E;
      --lc-pine-soft: #EAF5F0;
      --lc-red: #C6302C;
      --lc-night: #5A418E;
      --lc-obsidian: #1A1715;
      --lc-display: 'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif;
      --lc-sans: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      --lc-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;

      font-family: var(--lc-sans);
      color: var(--lc-ink);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .lc-root *, .lc-root *::before, .lc-root *::after { box-sizing: border-box; }
    .lc-mono { font-family: var(--lc-mono); font-variant-numeric: tabular-nums; }
    .lc-display { font-family: var(--lc-display); font-variant-numeric: tabular-nums; }

    /* Buttons */
    .lc-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 13px;
      min-height: 36px;
      border-radius: 999px;
      font-family: var(--lc-sans);
      font-size: 12.5px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid var(--lc-line-strong);
      background: var(--lc-card);
      color: var(--lc-ink);
      transition: transform .14s ease, background .14s ease, border-color .14s ease;
      white-space: nowrap;
    }
    .lc-btn:hover { border-color: var(--lc-ink); background: #FFFFFF; transform: translateY(-1px); }
    .lc-btn:active { transform: translateY(0); }
    .lc-btn-primary {
      background: var(--lc-terra);
      border-color: var(--lc-terra);
      color: #FFFDF8;
    }
    .lc-btn-primary:hover { background: var(--lc-terra-dark); border-color: var(--lc-terra-dark); color: #FFFDF8; }
    .lc-btn-pine {
      background: var(--lc-pine);
      border-color: var(--lc-pine);
      color: #FFFDF8;
    }
    .lc-btn-pine:hover { background: #19624B; border-color: #19624B; color: #FFFDF8; }
    .lc-btn-3d {
      background: rgba(212, 77, 46, 0.10);
      border-color: rgba(212, 77, 46, 0.35);
      color: var(--lc-terra-dark);
      font-weight: 700;
    }
    .lc-btn-3d:hover { background: var(--lc-terra); border-color: var(--lc-terra); color: #FFFDF8; }
    .lc-btn-dark {
      background: rgba(255, 255, 255, 0.10);
      border-color: rgba(245, 228, 198, 0.25);
      color: #FAF6EE;
    }
    .lc-btn-dark:hover { background: rgba(255, 255, 255, 0.20); border-color: #E59A3C; color: #FFFFFF; }

    /* Controls Bar */
    .lc-controls {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 14px;
      padding: 14px;
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 14px;
      margin-bottom: 14px;
    }
    .lc-ctrl-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }
    .lc-ctrl-group.full { flex: 1 1 100%; }
    .lc-ctrl-lbl {
      font-family: var(--lc-mono);
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--lc-mute);
    }
    .lc-seg-wrap {
      display: inline-flex;
      flex-wrap: wrap;
      background: var(--lc-sand);
      padding: 3px;
      border-radius: 10px;
      gap: 3px;
    }
    .lc-seg {
      border: none;
      background: transparent;
      padding: 7px 11px;
      min-height: 34px;
      border-radius: 7px;
      font-family: var(--lc-sans);
      font-size: 12px;
      font-weight: 600;
      color: var(--lc-soft);
      cursor: pointer;
      transition: all .14s ease;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .lc-seg:hover { color: var(--lc-ink); }
    .lc-seg.active {
      background: var(--lc-card);
      color: var(--lc-ink);
      box-shadow: 0 1px 4px rgba(30, 26, 22, 0.10);
    }
    .lc-seg.active-pine {
      background: var(--lc-pine);
      color: #FFFDF8;
      box-shadow: 0 1px 5px rgba(33, 122, 94, 0.25);
    }

    /* KPI Strip */
    .lc-kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }
    .lc-kpi {
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 13px;
      padding: 13px 14px;
    }
    .lc-kpi.hero {
      background: var(--lc-obsidian);
      border-color: var(--lc-obsidian);
      color: #FAF6EE;
    }
    .lc-kpi-k {
      font-family: var(--lc-mono);
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--lc-mute);
      margin-bottom: 4px;
    }
    .lc-kpi.hero .lc-kpi-k { color: #CBBAA0; }
    .lc-kpi-v {
      font-family: var(--lc-display);
      font-size: clamp(20px, 2.4vw, 25px);
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
      color: var(--lc-ink);
    }
    .lc-kpi.hero .lc-kpi-v { color: #FAF6EE; }
    .lc-kpi-v.pine { color: var(--lc-pine); }
    .lc-kpi-v.terra { color: var(--lc-terra); }
    .lc-kpi-s {
      font-size: 11.5px;
      color: var(--lc-soft);
      margin-top: 4px;
      font-variant-numeric: tabular-nums;
    }
    .lc-kpi.hero .lc-kpi-s { color: #B9ADA0; }

    /* Chart Card */
    .lc-panel {
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 15px;
      padding: 16px;
      margin-bottom: 14px;
      position: relative;
    }
    .lc-panel-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }
    .lc-panel-title {
      font-family: var(--lc-display);
      font-size: 16px;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: var(--lc-ink);
    }
    .lc-panel-sub {
      font-size: 12px;
      color: var(--lc-soft);
      margin-top: 2px;
    }
    .lc-pill-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-family: var(--lc-mono);
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.04em;
      background: var(--lc-sand);
      color: var(--lc-ink);
      white-space: nowrap;
    }
    .lc-pill-badge.pine { background: var(--lc-pine-soft); color: var(--lc-pine); }
    .lc-pill-badge.terra { background: rgba(212, 77, 46, 0.12); color: var(--lc-terra-dark); }
    .lc-pill-badge.amber { background: rgba(201, 126, 29, 0.14); color: #9A5F10; }
    .lc-pill-badge.red { background: rgba(198, 48, 44, 0.12); color: var(--lc-red); }

    /* Sawtooth SVG Wrapper & Tooltip */
    .lc-svg-wrap {
      position: relative;
      width: 100%;
      user-select: none;
    }
    .lc-svg-wrap svg {
      width: 100%;
      height: auto;
      display: block;
      overflow: visible;
    }
    .lc-dot-hit { cursor: pointer; }
    .lc-tooltip {
      position: absolute;
      z-index: 20;
      pointer-events: none;
      background: rgba(26, 23, 21, 0.96);
      color: #FAF6EE;
      border: 1px solid rgba(245, 228, 198, 0.24);
      border-radius: 11px;
      padding: 10px 12px;
      min-width: 195px;
      max-width: 260px;
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.28);
      font-size: 12px;
      line-height: 1.4;
      opacity: 0;
      transform: translateY(4px);
      transition: opacity .14s ease, transform .14s ease;
    }
    .lc-tooltip.show { opacity: 1; transform: translateY(0); }
    .lc-tt-k {
      font-family: var(--lc-mono);
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #E59A3C;
      margin-bottom: 2px;
    }
    .lc-tt-t { font-family: var(--lc-display); font-size: 13.5px; font-weight: 700; margin-bottom: 4px; color: #FFFFFF; }
    .lc-tt-grid {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 2px 10px;
      font-family: var(--lc-mono);
      font-size: 11px;
      color: #DDD4C7;
    }
    .lc-tt-grid strong { color: #FFFFFF; text-align: right; }

    /* Price Cliff Horizontal Bar Chart */
    .lc-cliff { display: flex; flex-direction: column; gap: 7px; }
    .lc-cliff-row {
      display: grid;
      grid-template-columns: 164px 1fr 86px;
      align-items: center;
      gap: 10px;
      padding: 6px 8px;
      border-radius: 9px;
      cursor: pointer;
      transition: background .12s ease;
      border: 1px solid transparent;
    }
    .lc-cliff-row:hover, .lc-cliff-row.selected {
      background: var(--lc-paper);
      border-color: var(--lc-line);
    }
    .lc-cliff-row.crown {
      background: var(--lc-pine-soft);
      border-color: rgba(33, 122, 94, 0.30);
    }
    .lc-cliff-row.e15 {
      background: rgba(198, 48, 44, 0.05);
      border: 1px dashed rgba(198, 48, 44, 0.35);
    }
    .lc-cliff-name {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--lc-ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lc-cliff-role {
      font-family: var(--lc-mono);
      font-size: 9.5px;
      color: var(--lc-mute);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .lc-cliff-row.crown .lc-cliff-name { color: #145440; font-weight: 700; }
    .lc-cliff-row.crown .lc-cliff-role { color: var(--lc-pine); font-weight: 600; }
    .lc-cliff-track {
      position: relative;
      height: 18px;
      background: var(--lc-sand);
      border-radius: 6px;
      overflow: hidden;
    }
    .lc-cliff-ghost {
      position: absolute;
      inset: 0 auto 0 0;
      background: rgba(33, 122, 94, 0.22);
      border-right: 1.5px dashed var(--lc-pine);
      border-radius: 6px;
      transition: width .28s ease;
    }
    .lc-cliff-bar {
      position: absolute;
      inset: 0 auto 0 0;
      border-radius: 6px;
      transition: width .28s cubic-bezier(.22,1,.36,1);
    }
    .lc-cliff-bar.ca { background: linear-gradient(90deg, #D97A42, #D44D2E); }
    .lc-cliff-bar.bench { background: #8E7F70; }
    .lc-cliff-bar.az { background: linear-gradient(90deg, #3A9D7D, #217A5E); }
    .lc-cliff-bar.crown { background: linear-gradient(90deg, #279974, #176149); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.2); }
    .lc-cliff-bar.e15 {
      background: repeating-linear-gradient(
        -45deg,
        rgba(198, 48, 44, 0.25),
        rgba(198, 48, 44, 0.25) 6px,
        rgba(198, 48, 44, 0.10) 6px,
        rgba(198, 48, 44, 0.10) 12px
      );
      border: 1px solid rgba(198, 48, 44, 0.45);
    }
    .lc-cliff-price {
      text-align: right;
      font-family: var(--lc-mono);
      font-size: 12.5px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--lc-ink);
    }
    .lc-cliff-strike {
      display: block;
      font-size: 10px;
      font-weight: 500;
      color: var(--lc-mute);
      text-decoration: line-through;
    }
    .lc-cliff-e15tag {
      display: inline-block;
      font-family: var(--lc-mono);
      font-size: 9.5px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 4px;
      background: var(--lc-red);
      color: #FFFDF8;
      margin-left: 4px;
      vertical-align: middle;
    }
    .lc-cliff-wintag {
      display: inline-block;
      font-family: var(--lc-mono);
      font-size: 9px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 4px;
      background: var(--lc-pine);
      color: #FFFDF8;
      margin-left: 4px;
      vertical-align: middle;
    }
    .lc-border-divider {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 4px 0;
      font-family: var(--lc-mono);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: var(--lc-pine);
      text-transform: uppercase;
    }
    .lc-border-divider::before, .lc-border-divider::after {
      content: "";
      flex: 1;
      height: 1.5px;
      background: repeating-linear-gradient(90deg, var(--lc-pine) 0 6px, transparent 6px 10px);
      opacity: 0.55;
    }
    .lc-cliff-detail {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--lc-paper);
      border: 1px solid var(--lc-line);
      font-size: 12px;
      color: var(--lc-soft);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .lc-cliff-detail strong { color: var(--lc-ink); }

    /* Boarding-Pass Fuel Stop Cards */
    .lc-stops-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }
    .lc-pass {
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-left: 4px solid var(--lc-terra);
      border-radius: 13px;
      padding: 13px 14px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      position: relative;
    }
    .lc-pass.crown {
      border-color: rgba(33, 122, 94, 0.45);
      border-left: 4px solid var(--lc-pine);
      background: #F4FAF7;
    }
    .lc-pass.phx { border-left-color: var(--lc-amber); }
    .lc-pass-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
    }
    .lc-pass-leg {
      font-family: var(--lc-mono);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--lc-mute);
    }
    .lc-pass.crown .lc-pass-leg { color: var(--lc-pine); }
    .lc-pass-mi {
      font-family: var(--lc-mono);
      font-size: 10.5px;
      color: var(--lc-soft);
      background: var(--lc-sand);
      padding: 2px 7px;
      border-radius: 999px;
    }
    .lc-pass-name {
      font-family: var(--lc-display);
      font-size: 14.5px;
      font-weight: 700;
      line-height: 1.25;
      color: var(--lc-ink);
      margin-top: 4px;
    }
    .lc-pass-mid {
      padding: 8px 0;
      border-top: 1px dashed var(--lc-line);
      border-bottom: 1px dashed var(--lc-line);
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
    }
    .lc-pass-buy {
      font-family: var(--lc-display);
      font-size: 21px;
      font-weight: 700;
      color: var(--lc-terra);
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .lc-pass.crown .lc-pass-buy { color: var(--lc-pine); }
    .lc-pass-cost {
      font-family: var(--lc-mono);
      font-size: 13px;
      font-weight: 700;
      color: var(--lc-ink);
      text-align: right;
    }
    .lc-pass-foot {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      font-family: var(--lc-mono);
      font-size: 10.5px;
      color: var(--lc-soft);
    }

    /* GasBuddy / Love's Connect Verdict Card */
    .lc-verdict {
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 15px;
      padding: 16px;
    }
    .lc-verdict-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
      margin-top: 12px;
    }
    .lc-v-item {
      background: var(--lc-paper);
      border: 1px solid var(--lc-line);
      border-radius: 11px;
      padding: 12px;
    }
    .lc-v-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      margin-bottom: 6px;
      flex-wrap: wrap;
    }
    .lc-v-title { font-size: 12.5px; font-weight: 700; color: var(--lc-ink); }
    .lc-v-text { font-size: 12px; color: var(--lc-soft); line-height: 1.48; }

    /* Topo Map Drawer */
    .lc-map-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 10px;
    }
    .lc-pill-row { display: flex; flex-wrap: wrap; gap: 6px; }
    .lc-map-pill {
      background: var(--lc-card);
      border: 1px solid var(--lc-line-strong);
      color: var(--lc-soft);
      padding: 6px 12px;
      min-height: 34px;
      border-radius: 999px;
      font-family: var(--lc-sans);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: all .14s ease;
    }
    .lc-map-pill:hover { border-color: var(--lc-ink); color: var(--lc-ink); }
    .lc-map-pill.active { background: var(--lc-obsidian); color: #FAF6EE; border-color: var(--lc-obsidian); }
    .lc-map-pill.on { background: rgba(212, 77, 46, 0.14); border-color: var(--lc-terra); color: var(--lc-terra-dark); }
    .lc-map-frame {
      width: 100%;
      height: 390px;
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid var(--lc-line-strong);
      background: #EAE2D3;
      position: relative;
      z-index: 1;
    }
    .lc-map-pin {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: #D44D2E;
      color: #FFFDF8;
      border: 2.5px solid #FFFDF8;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.32);
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      font-weight: 700;
    }
    .lc-map-pin.pine { background: #217A5E; }
    .lc-map-pin.gold { background: #C97E1D; width: 32px; height: 32px; font-size: 13px; }
    .lc-map-pin.warn { background: #C6302C; width: 24px; height: 24px; font-size: 11px; }
    .lc-map-pin.night { background: #5A418E; width: 24px; height: 24px; font-size: 10px; }
    .lc-stop-rail {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
      margin-top: 10px;
    }
    .lc-stop-btn {
      text-align: left;
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 10px;
      padding: 9px 10px;
      cursor: pointer;
      transition: all .14s ease;
    }
    .lc-stop-btn:hover { border-color: var(--lc-terra); transform: translateY(-1px); }
    .lc-stop-num { font-family: var(--lc-mono); font-size: 9.5px; font-weight: 700; color: var(--lc-terra); letter-spacing: 0.06em; }
    .lc-stop-nm { font-family: var(--lc-display); font-size: 12.5px; font-weight: 700; color: var(--lc-ink); margin-top: 2px; }
    .lc-stop-mt { font-size: 11px; color: var(--lc-soft); margin-top: 1px; font-variant-numeric: tabular-nums; }
    .lc-map-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .lc-map-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      margin-top: 10px;
      font-size: 11.5px;
      color: var(--lc-soft);
    }
    .lc-leg-i { display: inline-flex; align-items: center; gap: 6px; }
    .lc-leg-l { width: 18px; height: 3px; border-radius: 2px; display: inline-block; }

    /* Itinerary Tabs & Timeline */
    .lc-day-tabs {
      display: flex;
      gap: 7px;
      overflow-x: auto;
      padding-bottom: 6px;
      margin-bottom: 14px;
      scrollbar-width: none;
    }
    .lc-day-tabs::-webkit-scrollbar { display: none; }
    .lc-day-tab {
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 11px;
      padding: 9px 13px;
      min-width: 96px;
      text-align: left;
      cursor: pointer;
      transition: all .14s ease;
      flex-shrink: 0;
    }
    .lc-day-tab:hover { border-color: var(--lc-ink); }
    .lc-day-tab.active {
      background: var(--lc-obsidian);
      border-color: var(--lc-obsidian);
      color: #FAF6EE;
    }
    .lc-dt-k {
      font-family: var(--lc-mono);
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--lc-mute);
    }
    .lc-day-tab.active .lc-dt-k { color: #E59A3C; }
    .lc-dt-v {
      font-family: var(--lc-display);
      font-size: 13px;
      font-weight: 700;
      margin-top: 2px;
      color: var(--lc-ink);
    }
    .lc-day-tab.active .lc-dt-v { color: #FAF6EE; }

    .lc-day-stage {
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 15px;
      padding: 18px;
    }
    .lc-day-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      flex-wrap: wrap;
      padding-bottom: 14px;
      margin-bottom: 16px;
      border-bottom: 1px solid var(--lc-line);
    }
    .lc-day-head h3 {
      font-family: var(--lc-display);
      font-size: 19px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--lc-ink);
      margin: 0;
    }
    .lc-tl { display: flex; flex-direction: column; gap: 15px; }
    .lc-tl-row {
      display: grid;
      grid-template-columns: 140px 1fr;
      gap: 14px;
      padding-bottom: 15px;
      border-bottom: 1px dashed var(--lc-line);
      align-items: start;
    }
    .lc-tl-row:last-child { border-bottom: none; padding-bottom: 0; }
    .lc-tl-time {
      font-family: var(--lc-mono);
      font-size: 12.5px;
      font-weight: 700;
      color: var(--lc-terra);
      font-variant-numeric: tabular-nums;
    }
    .lc-tl-sub {
      font-family: var(--lc-mono);
      font-size: 10.5px;
      color: var(--lc-mute);
      margin-top: 2px;
    }
    .lc-tl-title {
      font-family: var(--lc-display);
      font-size: 15px;
      font-weight: 700;
      color: var(--lc-ink);
      margin-bottom: 3px;
    }
    .lc-tl-desc { font-size: 13px; color: var(--lc-soft); line-height: 1.5; }
    .lc-tl-actions { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 9px; }

    /* Checklist */
    .lc-prog-bar {
      width: 100%;
      height: 8px;
      border-radius: 999px;
      background: var(--lc-sand);
      overflow: hidden;
      margin-bottom: 14px;
    }
    .lc-prog-fill {
      height: 100%;
      background: linear-gradient(90deg, var(--lc-amber), var(--lc-pine));
      transition: width .24s ease;
    }
    .lc-chk-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 10px;
    }
    .lc-chk {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px 13px;
      border-radius: 11px;
      background: var(--lc-paper);
      border: 1px solid var(--lc-line);
      cursor: pointer;
      transition: all .14s ease;
    }
    .lc-chk:hover { border-color: var(--lc-line-strong); }
    .lc-chk.done { opacity: 0.56; }
    .lc-chk.done .lc-chk-t { text-decoration: line-through; }
    .lc-chk input {
      margin-top: 2px;
      width: 17px;
      height: 17px;
      accent-color: var(--lc-pine);
      cursor: pointer;
      flex-shrink: 0;
    }
    .lc-chk-t { font-size: 13px; font-weight: 700; color: var(--lc-ink); }
    .lc-chk-s { font-size: 12px; color: var(--lc-soft); margin-top: 2px; line-height: 1.42; }

    /* Basecamp Cards */
    .lc-base-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    .lc-bcard {
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 15px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 14px;
    }
    .lc-bcard.pine { border-color: rgba(33, 122, 94, 0.45); background: #F5FAF7; }
    .lc-bcard.terra { border-color: rgba(212, 77, 46, 0.35); }
    .lc-bcard.obsidian {
      background: linear-gradient(155deg, #1E1A18 0%, #141214 60%, #241518 100%);
      border-color: rgba(212, 77, 46, 0.45);
      color: #FAF6EE;
    }
    .lc-bcard-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }
    .lc-bcard h3 {
      font-family: var(--lc-display);
      font-size: 18px;
      font-weight: 700;
      letter-spacing: -0.015em;
      margin: 8px 0 4px;
      color: var(--lc-ink);
    }
    .lc-bcard.obsidian h3 { color: #FAF6EE; }
    .lc-bcard-price {
      text-align: right;
      flex-shrink: 0;
    }
    .lc-bcard-pv {
      font-family: var(--lc-display);
      font-size: 21px;
      font-weight: 700;
      color: var(--lc-terra);
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
    }
    .lc-bcard.pine .lc-bcard-pv { color: var(--lc-pine); }
    .lc-bcard.obsidian .lc-bcard-pv { color: #E59A3C; font-size: 16px; }
    .lc-bcard-ps {
      font-family: var(--lc-mono);
      font-size: 10px;
      color: var(--lc-mute);
      margin-top: 2px;
    }
    .lc-bcard.obsidian .lc-bcard-ps { color: #B9ADA0; }
    .lc-bcard-meta { font-size: 12.5px; color: var(--lc-soft); line-height: 1.48; margin: 0 0 10px; }
    .lc-bcard.obsidian .lc-bcard-meta { color: #D4C8BA; }
    .lc-pass-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 7px;
    }
    .lc-pass-slot {
      background: #FFFDF8;
      border: 1px solid #CCE2D7;
      border-radius: 8px;
      padding: 7px 9px;
      font-family: var(--lc-mono);
      font-size: 10.5px;
      color: var(--lc-ink);
      font-variant-numeric: tabular-nums;
    }
    .lc-pass-slot span {
      display: block;
      font-size: 9.5px;
      font-weight: 700;
      color: var(--lc-pine);
      margin-bottom: 1px;
    }
    .lc-bullets {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 12px;
      color: var(--lc-soft);
    }
    .lc-bcard.obsidian .lc-bullets { color: #D4C8BA; }
    .lc-bullets li::before {
      content: "▸ ";
      color: var(--lc-terra);
      font-weight: 700;
    }
    .lc-bcard.obsidian .lc-bullets li::before { color: #E59A3C; }
    .lc-bcard-foot {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      align-items: center;
      justify-content: space-between;
      padding-top: 10px;
      border-top: 1px solid var(--lc-line);
    }
    .lc-bcard.obsidian .lc-bcard-foot { border-top-color: rgba(245, 228, 198, 0.16); }
    .lc-bcard-links { display: flex; flex-wrap: wrap; gap: 6px; }
    .lc-quick-3d {
      margin-top: 14px;
      padding: 13px 15px;
      background: var(--lc-card);
      border: 1px solid var(--lc-line);
      border-radius: 13px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .lc-quick-3d-lbl {
      font-family: var(--lc-mono);
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--lc-mute);
    }

    /* Responsive Mobile (390px iPhone!) */
    @media (max-width: 720px) {
      .lc-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .lc-base-grid { grid-template-columns: 1fr; }
      .lc-tl-row { grid-template-columns: 1fr; gap: 5px; }
      .lc-stop-rail { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .lc-cliff-row { grid-template-columns: 132px 1fr 72px; gap: 7px; padding: 6px 5px; }
      .lc-cliff-name { font-size: 11.5px; }
      .lc-cliff-price { font-size: 11.5px; }
      .lc-map-frame { height: 320px; }
      .lc-day-stage { padding: 14px; }
      .lc-panel { padding: 13px; }
    }
  `;
  document.head.appendChild(style);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// =============================================================================
// 1. LIVE INTERACTIVE FUEL STUDIO (Sawtooth SVG + CA->AZ Price Cliff + Verdict)
// =============================================================================
export function mountFuelStudio(containerEl, onConfigChange) {
  if (!containerEl) return null;
  ensureStyles();

  const state = {
    tank: 36,
    mpg: 14,
    route: "Scenic_B1_US60",
    hotelId: "sonesta",
    paymentId: "loves_connect_pp",
    selectedCliffId: "loves_quartzsite"
  };

  const root = document.createElement("div");
  root.className = "lc-root lc-fuel-studio";
  containerEl.innerHTML = "";
  containerEl.appendChild(root);

  function getHotel() {
    return HOTELS.find(h => h.id === state.hotelId) || HOTELS[0];
  }

  function renderSawtoothSVG(scen) {
    const f = scen.base;
    const cap = state.tank;
    const maxMi = f.total_miles;
    const W = 760;
    const H = 290;
    const padL = 46;
    const padR = 24;
    const padT = 38;
    const padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xOf = mi => padL + (Math.max(0, Math.min(maxMi, mi)) / maxMi) * plotW;
    const yOf = gal => padT + (1 - Math.max(0, Math.min(cap, gal)) / cap) * plotH;

    // Build exact sawtooth points + interactive stops
    const polyPts = [];
    const nodes = [];

    polyPts.push([xOf(0), yOf(START_FUEL_GAL)]);
    nodes.push({
      id: "start",
      kind: "start",
      mile: 0,
      gal: START_FUEL_GAL,
      title: "Studio City Launch",
      eyebrow: "START · MI 0.0",
      rows: [
        ["Starting Tank", `${START_FUEL_GAL.toFixed(1)} gal`],
        ["Tank Capacity", `${cap} gal @ ${state.mpg} MPG`],
        ["Route", state.route === "Scenic_B1_US60" ? "Scenic US-60" : "Direct I-10"]
      ]
    });

    scen.stops.forEach((sp, i) => {
      const sx = xOf(sp.mile);
      const yArr = yOf(sp.arr);
      const yDep = yOf(sp.dep);
      polyPts.push([sx, yArr]);
      polyPts.push([sx, yDep]);
      const cleanName = sp.name.replace(/\s*\([^)]*\)/, "");
      const isQZ = sp.isLoves;
      const discLine = sp.discount > 0
        ? [`Net (${scen.mode.shortLabel})`, `$${sp.effPrice.toFixed(3)}/g (-$${sp.discount.toFixed(2)})`]
        : ["Rate", `$${sp.price.toFixed(3)}/gal (Sticker)`];
      nodes.push({
        id: `stop_${i}`,
        kind: isQZ ? "crown" : (sp.leg.startsWith("PHX") ? "phx" : "ca"),
        mile: sp.mile,
        arr: sp.arr,
        gal: sp.dep,
        buy: sp.buy,
        title: cleanName,
        eyebrow: `${sp.leg} · MI ${sp.mile.toFixed(1)}`,
        rows: [
          ["Pump Sticker", `$${sp.price.toFixed(3)}/gal`],
          discLine,
          ["Tank Level", `${sp.arr.toFixed(1)}g → ${sp.dep.toFixed(1)}g`],
          ["Fuel Added", `+${sp.buy.toFixed(1)} gal ($${sp.effCost.toFixed(2)})`]
        ]
      });
    });

    polyPts.push([xOf(maxMi), yOf(f.end_gal)]);
    nodes.push({
      id: "home",
      kind: "home",
      mile: maxMi,
      gal: f.end_gal,
      title: "Studio City Arrival (Home)",
      eyebrow: `FINISH · MI ${maxMi.toFixed(1)}`,
      rows: [
        ["AZ Fuel Left", `${f.end_gal.toFixed(1)} gal ($3.099 gas!)`],
        ["Net Extra Fuel", `+${(f.end_gal - START_FUEL_GAL).toFixed(1)} gal vs start`],
        ["LA Value Credit", `+$${f.home_credit.toFixed(2)} (@ $4.839)`],
        ["CA Return Stops", "ZERO stops needed"]
      ]
    });

    const lineD = polyPts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${xOf(maxMi).toFixed(1)},${yOf(0).toFixed(1)} L${xOf(0).toFixed(1)},${yOf(0).toFixed(1)} Z`;

    const yTicks = cap === 36 ? [0, 4, 12, 24, 36] : [0, 4, 10, 18, 26];
    const xTicks = [0, 200, 400, 600, 800, Math.round(maxMi)];
    const yFloor = yOf(SAFETY_FLOOR_GAL);
    const phxStartX = xOf(f.out_mi);
    const phxEndX = xOf(f.out_mi + 130);
    const borderOutX = xOf(240.6);
    const borderRetX = xOf(f.out_mi + 130 + 146.5);

    const homeX = xOf(maxMi);
    const homeY = yOf(f.end_gal);
    const badgeW = 192;
    const badgeX = Math.min(W - padR - badgeW, Math.max(padL, homeX - badgeW - 10));
    const badgeY = Math.max(padT + 6, Math.min(yFloor - 30, homeY - 26));

    return {
      nodes,
      svg: `
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tank level sawtooth chart across ${Math.round(maxMi)} trip miles">
          <defs>
            <linearGradient id="lcSawFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#217A5E" stop-opacity="0.26"/>
              <stop offset="72%" stop-color="#E59A3C" stop-opacity="0.10"/>
              <stop offset="100%" stop-color="#D44D2E" stop-opacity="0.02"/>
            </linearGradient>
          </defs>

          <!-- Phoenix Local Stay Zone -->
          <rect x="${phxStartX.toFixed(1)}" y="${padT}" width="${(phxEndX - phxStartX).toFixed(1)}" height="${plotH}" fill="rgba(229, 154, 60, 0.11)" rx="4"/>
          <text x="${((phxStartX + phxEndX) / 2).toFixed(1)}" y="${padT + 13}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700" fill="#9A5F10">PHX STAY (130 mi)</text>

          <!-- Below 4.0-gal Safety Floor Band -->
          <rect x="${padL}" y="${yFloor.toFixed(1)}" width="${plotW}" height="${(yOf(0) - yFloor).toFixed(1)}" fill="rgba(198, 48, 44, 0.08)"/>

          <!-- Horizontal Gridlines -->
          ${yTicks.map(g => {
            const y = yOf(g);
            const isFloor = g === SAFETY_FLOOR_GAL;
            return `
              <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"
                stroke="${isFloor ? "#C6302C" : "#E6DCCB"}"
                stroke-width="${isFloor ? "1.6" : "1"}"
                stroke-dasharray="${isFloor ? "6 4" : "none"}" />
              <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end"
                font-family="JetBrains Mono, monospace" font-size="10.5"
                font-weight="${isFloor ? "700" : "500"}"
                fill="${isFloor ? "#C6302C" : "#7B6F62"}">${g}g</text>
            `;
          }).join("")}

          <!-- CA | AZ Border Vertical Markers -->
          <line x1="${borderOutX.toFixed(1)}" y1="${padT}" x2="${borderOutX.toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="#217A5E" stroke-width="1" stroke-dasharray="3 4" opacity="0.55"/>
          <text x="${(borderOutX - 5).toFixed(1)}" y="18" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700" fill="#217A5E">CA | AZ</text>

          <line x1="${borderRetX.toFixed(1)}" y1="${padT}" x2="${borderRetX.toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="#217A5E" stroke-width="1" stroke-dasharray="3 4" opacity="0.55"/>
          <text x="${(borderRetX + 5).toFixed(1)}" y="18" text-anchor="start" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700" fill="#217A5E">AZ | CA</text>

          <!-- Safety Floor Inline Label (positioned cleanly below red dashed line in open mid-corridor) -->
          <text x="${xOf(maxMi * 0.56).toFixed(1)}" y="${(yFloor + 14.5).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700" fill="#C6302C">4.0-GAL SAFETY FLOOR (NEVER CROSSED)</text>

          <!-- Sawtooth Area & Path -->
          <path d="${areaD}" fill="url(#lcSawFill)"/>
          <path d="${lineD}" fill="none" stroke="#1E1A16" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>

          <!-- Vertical Refill Accent Strokes -->
          ${scen.stops.map(sp => {
            const sx = xOf(sp.mile);
            const col = sp.isLoves ? "#217A5E" : (sp.leg.startsWith("PHX") ? "#C97E1D" : "#D44D2E");
            return `<line x1="${sx.toFixed(1)}" y1="${yOf(sp.arr).toFixed(1)}" x2="${sx.toFixed(1)}" y2="${yOf(sp.dep).toFixed(1)}" stroke="${col}" stroke-width="3.6" stroke-linecap="round"/>`;
          }).join("")}

          <!-- Home AZ Fuel Highlight Callout -->
          <g>
            <rect x="${badgeX.toFixed(1)}" y="${badgeY.toFixed(1)}" width="${badgeW}" height="24" rx="12" fill="#217A5E"/>
            <text x="${(badgeX + badgeW / 2).toFixed(1)}" y="${(badgeY + 15.5).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10.2" font-weight="700" fill="#FFFDF8">${f.end_gal.toFixed(1)} gal AZ fuel brought home!</text>
          </g>

          <!-- Interactive Nodes -->
          ${nodes.map((n, idx) => {
            const cx = xOf(n.mile);
            const cy = yOf(n.gal);
            const col = n.kind === "crown" ? "#217A5E" : n.kind === "home" ? "#217A5E" : n.kind === "phx" ? "#C97E1D" : n.kind === "start" ? "#594F45" : "#D44D2E";
            const r = (n.kind === "crown" || n.kind === "home") ? 6.5 : 5.2;
            const arrDot = typeof n.arr === "number"
              ? `<circle cx="${cx.toFixed(1)}" cy="${yOf(n.arr).toFixed(1)}" r="3.4" fill="#FFFDF8" stroke="${col}" stroke-width="2"/>`
              : "";
            const shortLbl = n.kind === "crown" ? (n.mile < 400 ? "QZ Out" : "QZ Ret") : n.kind === "ca" ? (n.mile < 40 ? "Burbank" : "Palm Dst") : n.kind === "phx" ? "PHX" : "";
            let lblX = cx;
            let lblY = cy - 13;
            let lblAnchor = "middle";
            if (n.kind === "crown") {
              if (n.mile < 400) {
                lblX = cx + 13;
                lblY = cy - 2;
                lblAnchor = "start";
              } else {
                lblX = cx - 13;
                lblY = cy - 2;
                lblAnchor = "end";
              }
            } else if (n.kind === "ca" && n.mile < 40) {
              lblX = cx + 10;
              lblY = cy - 9;
              lblAnchor = "start";
            }
            return `
              <g class="lc-dot-hit" data-node="${idx}">
                ${arrDot}
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r + 4}" fill="${col}" opacity="0.18"/>
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${col}" stroke="#FFFDF8" stroke-width="2"/>
                ${shortLbl ? `<text x="${lblX.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="${lblAnchor}" font-family="Space Grotesk, sans-serif" font-size="10.5" font-weight="700" fill="${col}">${shortLbl}</text>` : ""}
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="19" fill="transparent"/>
              </g>
            `;
          }).join("")}

          <!-- X-Axis Ticks -->
          ${xTicks.map(m => {
            const x = xOf(m);
            return `
              <line x1="${x.toFixed(1)}" y1="${yOf(0).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(yOf(0) + 5).toFixed(1)}" stroke="#CBBAA0" stroke-width="1"/>
              <text x="${x.toFixed(1)}" y="${(yOf(0) + 19).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" fill="#7B6F62">${m} mi</text>
            `;
          }).join("")}
          <text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" fill="#827668">TRIP ODOMETER (OUTBOUND + 130 MI LOCAL PHX + RETURN)</text>
        </svg>
      `
    };
  }

  function renderPriceCliff() {
    const maxPrice = 5.45;
    const caStations = STATIONS.filter(s => s.state === "CA");
    const azStations = STATIONS.filter(s => s.state === "AZ");
    const quartzsite = STATIONS.find(s => s.id === "loves_quartzsite");
    const laAaa = STATIONS.find(s => s.id === "la_aaa");
    const effQz = getEffectiveStationPrice(quartzsite, state.paymentId);
    const totalDrop = laAaa.price - effQz;
    const selectedStation = STATIONS.find(s => s.id === state.selectedCliffId) || quartzsite;
    const selEff = getEffectiveStationPrice(selectedStation, state.paymentId);

    const rowHtml = s => {
      const eff = getEffectiveStationPrice(s, state.paymentId);
      const hasDisc = !s.isE15Excluded && eff < s.price - 0.001;
      const pctSticker = Math.min(100, (s.price / maxPrice) * 100);
      const pctEff = Math.min(100, (eff / maxPrice) * 100);
      const isCaUpset = s.id === "loves_coachella" && eff < 4.159;
      const beatCents = isCaUpset ? ((4.159 - eff) * 100).toFixed(0) : "";
      const barCls = s.isE15Excluded ? "e15" : s.isCrown ? "crown" : isCaUpset ? "az" : s.brand === "benchmark" ? "bench" : s.state === "CA" ? "ca" : "az";
      const rowCls = `${s.isCrown ? "crown" : ""} ${s.isE15Excluded ? "e15" : ""} ${s.id === state.selectedCliffId ? "selected" : ""}`;
      return `
        <div class="lc-cliff-row ${rowCls}" data-station="${s.id}" tabindex="0" role="button" aria-label="${escapeHtml(s.name)} $${eff.toFixed(3)} per gallon">
          <div>
            <div class="lc-cliff-name">${escapeHtml(s.shortName)}${s.isE15Excluded ? '<span class="lc-cliff-e15tag">E15</span>' : ""}</div>
            <div class="lc-cliff-role">${escapeHtml(isCaUpset ? `Beats Costco -${beatCents}¢` : s.role)}${isCaUpset ? '<span class="lc-cliff-wintag">24/7 WIN</span>' : ""}</div>
          </div>
          <div class="lc-cliff-track">
            ${hasDisc ? `<div class="lc-cliff-ghost" style="width:${pctSticker.toFixed(1)}%"></div>` : ""}
            <div class="lc-cliff-bar ${barCls}" style="width:${pctEff.toFixed(1)}%"></div>
          </div>
          <div class="lc-cliff-price">
            ${hasDisc ? `<span class="lc-cliff-strike">$${s.price.toFixed(3)}</span>` : ""}
            <span style="color:${s.isE15Excluded ? "var(--lc-red)" : s.isCrown ? "var(--lc-pine)" : "inherit"}">$${eff.toFixed(3)}</span>
          </div>
        </div>
      `;
    };

    return `
      <div class="lc-panel">
        <div class="lc-panel-head">
          <div>
            <div class="lc-panel-title">CA → AZ Regular 87 Price Cliff</div>
            <div class="lc-panel-sub">Verified Dec 15 Regular 87 prices (tap/hover any station) · Pilot [E15] excluded</div>
          </div>
          <span class="lc-pill-badge pine">-$${totalDrop.toFixed(3)}/gal vs LA AAA</span>
        </div>
        <div class="lc-cliff">
          ${caStations.map(rowHtml).join("")}
          <div class="lc-border-divider">CA  |  AZ BORDER · INSTANT TAX CLIFF</div>
          ${azStations.map(rowHtml).join("")}
        </div>
        <div class="lc-cliff-detail" id="lc-cliff-detail">
          <div>
            <strong>${escapeHtml(selectedStation.name)}</strong> (${selectedStation.state} · ${escapeHtml(selectedStation.hours)}) —
            ${escapeHtml(selectedStation.note)}
          </div>
          <div class="lc-mono" style="font-weight:700; color:${selectedStation.isE15Excluded ? "var(--lc-red)" : "var(--lc-pine)"}; white-space:nowrap;">
            ${selectedStation.isE15Excluded ? "[E15] EXCLUDED" : `$${selEff.toFixed(3)}/gal · Saves $${(laAaa.price - selEff).toFixed(3)}/g vs LA`}
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    const hotel = getHotel();
    const scen = computeFuelScenario({
      route: state.route,
      tank: state.tank,
      mpg: state.mpg,
      hotelCost: hotel.cost,
      paymentId: state.paymentId
    });
    const saw = renderSawtoothSVG(scen);
    const headwindWatch = state.tank === 26 && state.mpg === 12;

    root.innerHTML = `
      <!-- Interactive Segmented Toggles -->
      <div class="lc-controls">
        <div class="lc-ctrl-group">
          <span class="lc-ctrl-lbl">Tank Size</span>
          <div class="lc-seg-wrap">
            <button class="lc-seg ${state.tank === 36 ? "active" : ""}" data-k="tank" data-v="36">36 gal</button>
            <button class="lc-seg ${state.tank === 26 ? "active" : ""}" data-k="tank" data-v="26">26 gal</button>
          </div>
        </div>
        <div class="lc-ctrl-group">
          <span class="lc-ctrl-lbl">MPG</span>
          <div class="lc-seg-wrap">
            <button class="lc-seg ${state.mpg === 14 ? "active" : ""}" data-k="mpg" data-v="14">14 MPG</button>
            <button class="lc-seg ${state.mpg === 13 ? "active" : ""}" data-k="mpg" data-v="13">13 MPG</button>
            <button class="lc-seg ${state.mpg === 12 ? "active" : ""}" data-k="mpg" data-v="12">12 MPG</button>
          </div>
        </div>
        <div class="lc-ctrl-group">
          <span class="lc-ctrl-lbl">Outbound Route</span>
          <div class="lc-seg-wrap">
            <button class="lc-seg ${state.route === "Scenic_B1_US60" ? "active" : ""}" data-k="route" data-v="Scenic_B1_US60">Scenic US-60</button>
            <button class="lc-seg ${state.route === "Direct_I10" ? "active" : ""}" data-k="route" data-v="Direct_I10">Direct I-10</button>
          </div>
        </div>
        <div class="lc-ctrl-group">
          <span class="lc-ctrl-lbl">Hotel (5 Nights)</span>
          <div class="lc-seg-wrap">
            ${HOTELS.map(h => `<button class="lc-seg ${state.hotelId === h.id ? "active" : ""}" data-k="hotelId" data-v="${h.id}">${escapeHtml(h.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lc-ctrl-group full">
          <span class="lc-ctrl-lbl">Payment &amp; Rewards Stack</span>
          <div class="lc-seg-wrap">
            ${SAVINGS_MODES.map(m => `<button class="lc-seg ${state.paymentId === m.id ? (m.id === "loves_connect_pp" ? "active-pine" : "active") : ""}" data-k="paymentId" data-v="${m.id}">${escapeHtml(m.label)}</button>`).join("")}
          </div>
        </div>
      </div>

      <!-- KPI Strip -->
      <div class="lc-kpis">
        <div class="lc-kpi hero">
          <div class="lc-kpi-k">Est. Trip Total (Net)</div>
          <div class="lc-kpi-v">$${scen.totalNet.toFixed(2)}</div>
          <div class="lc-kpi-s">${escapeHtml(hotel.shortLabel)} + Parking ($${PARK_COST.toFixed(2)}) + Net Fuel</div>
        </div>
        <div class="lc-kpi">
          <div class="lc-kpi-k">Net Fuel (${escapeHtml(scen.mode.shortLabel)})</div>
          <div class="lc-kpi-v">$${scen.netFuel.toFixed(2)}</div>
          <div class="lc-kpi-s">Pump cash outlay: $${scen.cashFuel.toFixed(2)}</div>
        </div>
        <div class="lc-kpi">
          <div class="lc-kpi-k">Saved vs. LA Fill</div>
          <div class="lc-kpi-v pine">$${scen.savedVsNaive.toFixed(2)}</div>
          <div class="lc-kpi-s">${scen.savedVsSticker > 0 ? `Includes -$${scen.savedVsSticker.toFixed(2)} stack savings` : "Tank-neutral arbitrage"}</div>
        </div>
        <div class="lc-kpi">
          <div class="lc-kpi-k">AZ Fuel Brought Home</div>
          <div class="lc-kpi-v terra">${scen.base.end_gal.toFixed(1)} gal</div>
          <div class="lc-kpi-s">+$${scen.base.home_credit.toFixed(2)} LA value · 0 CA ret. stops</div>
        </div>
      </div>

      <!-- Chart 1: Live Sawtooth SVG -->
      <div class="lc-panel">
        <div class="lc-panel-head">
          <div>
            <div class="lc-panel-title">Live Tank-Level Sawtooth Curve</div>
            <div class="lc-panel-sub">${scen.base.total_miles.toFixed(1)} mi total (${scen.stops.length} stops) · Hover or tap any dot for exact gallons &amp; cost</div>
          </div>
          <span class="lc-pill-badge ${headwindWatch ? "amber" : "pine"}">
            ${headwindWatch ? "⚠ 4.2g Home · Wind Watch" : `✓ Floor ≥ ${scen.base.min_gal.toFixed(1)} gal SAFE`}
          </span>
        </div>
        <div class="lc-svg-wrap" id="lc-saw-wrap">
          ${saw.svg}
          <div class="lc-tooltip" id="lc-saw-tt"></div>
        </div>
      </div>

      <!-- Chart 2: Live CA -> AZ Price Cliff -->
      ${renderPriceCliff()}

      <!-- 4-Stop / 5-Stop Boarding-Pass Cards -->
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin:14px 2px 8px;">
        <div class="lc-display" style="font-size:15px;font-weight:700;">Exact Stop-by-Stop Pump Boarding Passes (${scen.stops.length} Stops)</div>
        <div class="lc-mono" style="font-size:11px;color:var(--lc-mute);">Total bought: ${scen.base.gal_bought.toFixed(1)} gal</div>
      </div>
      <div class="lc-stops-grid">
        ${scen.stops.map((sp, idx) => {
          const isFull = sp.buy >= (state.tank - 6.0);
          const cls = sp.isLoves ? "crown" : (sp.leg.startsWith("PHX") ? "phx" : "");
          const legLbl = sp.leg.startsWith("OUT") ? `OUTBOUND · STOP 0${idx + 1}` : sp.leg.startsWith("RET") ? "MONDAY RETURN · FINAL FILL" : "PHOENIX TOP-UP";
          const cleanName = sp.name.replace(/\s*\([^)]*\)/, "");
          const stationObj = STATIONS.find(s => cleanName.toLowerCase().includes(s.shortName.replace(" ★", "").toLowerCase().split(" ")[1] || "___"));
          return `
            <div class="lc-pass ${cls}">
              <div>
                <div class="lc-pass-top">
                  <span class="lc-pass-leg">${sp.isLoves ? "★ " : ""}${legLbl}</span>
                  <span class="lc-pass-mi">MI ${sp.mile.toFixed(1)}</span>
                </div>
                <div class="lc-pass-name">${escapeHtml(cleanName)}</div>
              </div>
              <div class="lc-pass-mid">
                <div class="lc-pass-buy">${isFull ? `FILL FULL` : `${sp.buy.toFixed(1)} gal`}</div>
                <div class="lc-pass-cost">
                  $${sp.effCost.toFixed(2)}
                  <div style="font-size:10px;font-weight:500;color:${sp.discount > 0 ? "var(--lc-pine)" : "var(--lc-mute)"};">
                    ${sp.discount > 0 ? `$${sp.effPrice.toFixed(3)}/g (-$${sp.discount.toFixed(2)})` : `$${sp.price.toFixed(3)}/g`}
                  </div>
                </div>
              </div>
              <div class="lc-pass-foot">
                <span>${sp.arr.toFixed(1)}g → ${sp.dep.toFixed(1)}g (${sp.buy.toFixed(1)}g)</span>
                ${stationObj && stationObj.mapsUrl
                  ? `<a href="${stationObj.mapsUrl}" target="_blank" rel="noopener" style="color:var(--lc-terra-dark);font-weight:700;text-decoration:none;">Maps ↗</a>`
                  : `<span>${escapeHtml(sp.hours)}</span>`}
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <!-- GasBuddy & Love's Connect Practical Verdict Card -->
      <div class="lc-verdict">
        <div class="lc-panel-head" style="margin-bottom:4px;">
          <div>
            <div class="lc-panel-title">${escapeHtml(GASBUDDY_VERDICT.headline)}</div>
            <div class="lc-panel-sub">${escapeHtml(scen.mode.summary)}</div>
          </div>
          <span class="lc-pill-badge pine">${escapeHtml(GASBUDDY_VERDICT.verdictBadge)}</span>
        </div>
        <div class="lc-verdict-list">
          ${GASBUDDY_VERDICT.points.map(pt => `
            <div class="lc-v-item">
              <div class="lc-v-top">
                <span class="lc-v-title">${escapeHtml(pt.title)}</span>
                <span class="lc-pill-badge ${pt.tone === "warn" ? "red" : pt.tone === "pine" ? "pine" : "amber"}">${escapeHtml(pt.status)}</span>
              </div>
              <div class="lc-v-text">${escapeHtml(pt.text)}</div>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    // Wire segmented controls
    root.querySelectorAll(".lc-seg").forEach(btn => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.k;
        const v = btn.dataset.v;
        state[k] = (k === "tank" || k === "mpg") ? Number(v) : v;
        render();
        if ((k === "tank" || k === "mpg") && typeof onConfigChange === "function") {
          onConfigChange({ tankCap: state.tank, mpg: state.mpg });
        }
      });
    });

    // Wire Sawtooth SVG interactive hover + mobile tap tooltips
    const sawWrap = root.querySelector("#lc-saw-wrap");
    const tt = root.querySelector("#lc-saw-tt");
    let pinnedNode = null;

    function showTooltip(nodeIdx, ev) {
      const n = saw.nodes[nodeIdx];
      if (!n || !tt || !sawWrap) return;
      tt.innerHTML = `
        <div class="lc-tt-k">${escapeHtml(n.eyebrow)}</div>
        <div class="lc-tt-t">${escapeHtml(n.title)}</div>
        <div class="lc-tt-grid">
          ${n.rows.map(([k, v]) => `<span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong>`).join("")}
        </div>
      `;
      tt.classList.add("show");
      const wrapRect = sawWrap.getBoundingClientRect();
      const targetRect = ev.currentTarget.getBoundingClientRect();
      const relX = (targetRect.left + targetRect.width / 2) - wrapRect.left;
      const relY = (targetRect.top + targetRect.height / 2) - wrapRect.top;
      const ttW = tt.offsetWidth || 215;
      const ttH = tt.offsetHeight || 110;
      const left = Math.max(6, Math.min(wrapRect.width - ttW - 6, relX - ttW / 2));
      const top = relY > ttH + 18 ? (relY - ttH - 14) : (relY + 18);
      tt.style.left = `${left}px`;
      tt.style.top = `${Math.max(4, top)}px`;
    }

    function hideTooltip() {
      if (tt) tt.classList.remove("show");
    }

    root.querySelectorAll(".lc-dot-hit").forEach(el => {
      const idx = Number(el.dataset.node);
      el.addEventListener("mouseenter", ev => {
        pinnedNode = null;
        showTooltip(idx, ev);
      });
      el.addEventListener("mouseleave", () => {
        if (pinnedNode === null) hideTooltip();
      });
      el.addEventListener("click", ev => {
        ev.stopPropagation();
        if (pinnedNode === idx) {
          pinnedNode = null;
          hideTooltip();
        } else {
          pinnedNode = idx;
          showTooltip(idx, ev);
        }
      });
    });

    if (sawWrap) {
      sawWrap.addEventListener("click", () => {
        pinnedNode = null;
        hideTooltip();
      });
    }

    // Wire Price Cliff bar selection (hover & mobile tap)
    root.querySelectorAll(".lc-cliff-row").forEach(row => {
      const sid = row.dataset.station;
      const selectBar = () => {
        if (state.selectedCliffId === sid) return;
        state.selectedCliffId = sid;
        root.querySelectorAll(".lc-cliff-row").forEach(r => r.classList.toggle("selected", r.dataset.station === sid));
        const st = STATIONS.find(s => s.id === sid);
        const laAaa = STATIONS.find(s => s.id === "la_aaa");
        const detail = root.querySelector("#lc-cliff-detail");
        if (st && detail) {
          const eff = getEffectiveStationPrice(st, state.paymentId);
          detail.innerHTML = `
            <div>
              <strong>${escapeHtml(st.name)}</strong> (${st.state} · ${escapeHtml(st.hours)}) —
              ${escapeHtml(st.note)}
            </div>
            <div class="lc-mono" style="font-weight:700; color:${st.isE15Excluded ? "var(--lc-red)" : "var(--lc-pine)"}; white-space:nowrap;">
              ${st.isE15Excluded ? "[E15] EXCLUDED" : `$${eff.toFixed(3)}/gal · Saves $${(laAaa.price - eff).toFixed(3)}/g vs LA`}
            </div>
          `;
        }
      };
      row.addEventListener("click", selectBar);
      row.addEventListener("mouseenter", selectBar);
      row.addEventListener("keydown", ev => {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); selectBar(); }
      });
    });
  }

  render();

  return {
    getConfig: () => ({ tankCap: state.tank, mpg: state.mpg, route: state.route, hotelId: state.hotelId, paymentId: state.paymentId }),
    setConfig: ({ tankCap, mpg }) => {
      let changed = false;
      if (tankCap && (tankCap === 36 || tankCap === 26) && state.tank !== tankCap) { state.tank = tankCap; changed = true; }
      if (mpg && [14, 13, 12].includes(mpg) && state.mpg !== mpg) { state.mpg = mpg; changed = true; }
      if (changed) render();
    }
  };
}

// =============================================================================
// 2. INTERACTIVE ESRI WORLD TOPO LEAFLET MAP DRAWER
// =============================================================================
export function mountTopoMap(containerEl) {
  if (!containerEl) return { invalidateSize() {} };
  ensureStyles();

  const root = document.createElement("div");
  root.className = "lc-root lc-topo-wrap";
  root.innerHTML = `
    <div class="lc-map-bar">
      <div class="lc-pill-row" data-role="views">
        <button class="lc-map-pill active" data-view="full">Full Route</button>
        <button class="lc-map-pill" data-view="border">CA / AZ Border</button>
        <button class="lc-map-pill" data-view="hotels">Phoenix Basecamp</button>
        <button class="lc-map-pill" data-view="downtown">Downtown Parking</button>
      </div>
      <div class="lc-pill-row" data-role="layers">
        <button class="lc-map-pill" data-layer="parking">+ Hotels &amp; Parking</button>
        <button class="lc-map-pill" data-layer="nightlife">+ Nightlife</button>
        <button class="lc-map-pill" data-layer="hazards">+ Road Closures</button>
      </div>
    </div>

    <div class="lc-map-frame" id="lc-leaflet-canvas"></div>

    <div class="lc-stop-rail">
      ${MAP_CORE_STOPS.map((s, idx) => `
        <button class="lc-stop-btn" data-stop-idx="${idx}">
          <div class="lc-stop-num">${s.num === "★" ? "★ CROWN JEWEL" : `STOP 0${idx + 1}`} · MI ${s.mile}</div>
          <div class="lc-stop-nm">${escapeHtml(s.short)}</div>
          <div class="lc-stop-mt">${escapeHtml(s.sub)}</div>
        </button>
      `).join("")}
    </div>

    <div class="lc-map-actions">
      <a class="lc-btn lc-btn-primary" href="${EXTERNAL_LINKS.wedScenicNav}" target="_blank" rel="noopener">Start Wed Scenic Nav (Google Maps) →</a>
      <a class="lc-btn lc-btn-pine" href="${EXTERNAL_LINKS.monReturnNav}" target="_blank" rel="noopener">Mon I-210 Return Nav →</a>
      <a class="lc-btn" href="${EXTERNAL_LINKS.myMapViewer}" target="_blank" rel="noopener">Saved 4-Layer Google My Map ↗</a>
    </div>

    <div class="lc-map-legend">
      <span class="lc-leg-i"><span class="lc-leg-l" style="background:#D44D2E"></span> Outbound Scenic US-60 (406.2 mi)</span>
      <span class="lc-leg-i"><span class="lc-leg-l" style="background:#217A5E"></span> Mon Return + I-210 Bypass (390.7 mi)</span>
      <span class="lc-leg-i"><span class="lc-leg-l" style="border-top:2.5px dashed #C97E1D; height:0;"></span> Direct I-10 Escape Hatch (-40m)</span>
    </div>
  `;

  containerEl.innerHTML = "";
  containerEl.appendChild(root);

  const mapEl = root.querySelector("#lc-leaflet-canvas");
  if (typeof window === "undefined" || typeof window.L === "undefined") {
    mapEl.innerHTML = `<div style="padding:36px 20px;text-align:center;color:var(--lc-soft);font-size:13px;">Interactive map tiles require an internet connection — use the 1-tap Google Maps buttons below.</div>`;
    return { invalidateSize() {} };
  }

  const L = window.L;
  const map = L.map(mapEl, { scrollWheelZoom: true, zoomControl: true }).setView([33.76, -115.20], 7);

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
    attribution: "Tiles &copy; Esri &mdash; World Topographic Map",
    maxZoom: 18
  }).addTo(map);

  // Core Route Polylines
  L.polyline(ROUTES.outbound_scenic_us60, { color: "#D44D2E", weight: 4.5, opacity: 0.92 }).addTo(map);
  L.polyline(ROUTES.return_i210_bypass, { color: "#217A5E", weight: 3.4, opacity: 0.85 }).addTo(map);
  L.polyline(ROUTES.i10_escape_hatch, { color: "#C97E1D", weight: 2.5, dashArray: "7 7", opacity: 0.78 }).addTo(map);

  const makePin = (label, cls = "") => L.divIcon({
    className: "",
    html: `<div class="lc-map-pin ${cls}">${label}</div>`,
    iconSize: cls === "gold" ? [32, 32] : [28, 28],
    iconAnchor: cls === "gold" ? [16, 16] : [14, 14]
  });

  const popHtml = (k, t, b) => `
    <div style="font-family:Inter,sans-serif;min-width:190px;max-width:265px;">
      <div style="font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;color:#D44D2E;">${k}</div>
      <div style="font-family:'Space Grotesk',sans-serif;font-size:15px;font-weight:700;color:#1E1A16;margin:2px 0 5px;">${t}</div>
      <div style="font-size:12px;line-height:1.45;color:#594F45;">${b}</div>
    </div>
  `;

  const coreMarkers = MAP_CORE_STOPS.map(s =>
    L.marker([s.lat, s.lon], { icon: makePin(s.num, s.cls) })
      .bindPopup(popHtml(s.k, s.t, s.b))
      .addTo(map)
  );

  const extraLayers = {
    parking: L.layerGroup([
      L.polyline(ROUTES.sonesta_to_pcc, { color: "#217A5E", weight: 2.6, dashArray: "5 5", opacity: 0.8 }),
      L.polyline(ROUTES.hie_to_pcc, { color: "#C97E1D", weight: 2.4, dashArray: "5 5", opacity: 0.75 }),
      ...MAP_EXTRAS.parking.map(p => L.marker([p.lat, p.lon], { icon: makePin(p.num, p.cls) }).bindPopup(popHtml(p.k, p.t, p.b)))
    ]),
    nightlife: L.layerGroup(
      MAP_EXTRAS.nightlife.map(p => L.marker([p.lat, p.lon], { icon: makePin(p.num, p.cls) }).bindPopup(popHtml(p.k, p.t, p.b)))
    ),
    hazards: L.layerGroup([
      L.polyline(ROUTES.box_canyon_closed, { color: "#C6302C", weight: 4, dashArray: "5 6", opacity: 0.9 })
        .bindPopup(popHtml("CLOSED — FLOOD", "Box Canyon Rd (Mecca Hills)", "Closed since Oct 21 Cyclone Rachel flood damage. Stay on I-10!")),
      ...MAP_EXTRAS.hazards.map(p => L.marker([p.lat, p.lon], { icon: makePin(p.num, p.cls) }).bindPopup(popHtml(p.k, p.t, p.b)))
    ])
  };

  function toggleLayer(key) {
    const btn = root.querySelector(`[data-layer="${key}"]`);
    if (!extraLayers[key]) return;
    if (map.hasLayer(extraLayers[key])) {
      map.removeLayer(extraLayers[key]);
      if (btn) btn.classList.remove("on");
    } else {
      extraLayers[key].addTo(map);
      if (btn) btn.classList.add("on");
    }
  }

  function focusView(view) {
    root.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === view));
    if (view === "full") map.flyTo([33.76, -115.20], 7, { duration: 0.75 });
    if (view === "border") map.flyTo([33.65, -114.42], 10, { duration: 0.75 });
    if (view === "hotels") {
      if (!map.hasLayer(extraLayers.parking)) toggleLayer("parking");
      map.flyTo([33.48, -112.03], 12, { duration: 0.75 });
    }
    if (view === "downtown") {
      if (!map.hasLayer(extraLayers.parking)) toggleLayer("parking");
      if (!map.hasLayer(extraLayers.nightlife)) toggleLayer("nightlife");
      map.flyTo([33.4495, -112.0725], 15, { duration: 0.75 });
    }
  }

  function flyToStop(idx) {
    const s = MAP_CORE_STOPS[idx];
    if (!s) return;
    map.flyTo([s.lat, s.lon], s.zoom, { duration: 0.75 });
    setTimeout(() => coreMarkers[idx]?.openPopup(), 420);
  }

  root.querySelectorAll("[data-view]").forEach(btn => {
    btn.addEventListener("click", () => focusView(btn.dataset.view));
  });
  root.querySelectorAll("[data-layer]").forEach(btn => {
    btn.addEventListener("click", () => toggleLayer(btn.dataset.layer));
  });
  root.querySelectorAll("[data-stop-idx]").forEach(btn => {
    btn.addEventListener("click", () => flyToStop(Number(btn.dataset.stopIdx)));
  });

  function invalidateSize() {
    requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    setTimeout(() => map.invalidateSize({ pan: false }), 240);
  }

  return { invalidateSize, focusView, flyToStop, map };
}

// =============================================================================
// 3. CRISP DAY-BY-DAY ITINERARY + LOCALSTORAGE CHECKLIST
// =============================================================================
export function mountItinerary(containerEl, onFlyTo) {
  if (!containerEl) return null;
  ensureStyles();

  const dayKeys = ["wed", "thu", "fri", "sat", "sun", "mon", "prep"];
  let activeKey = "wed";

  const root = document.createElement("div");
  root.className = "lc-root lc-itinerary";
  containerEl.innerHTML = "";
  containerEl.appendChild(root);

  function getChecks() {
    try {
      return JSON.parse(localStorage.getItem(CHECKLIST_STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveChecks(obj) {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(obj));
    } catch {}
  }

  function render() {
    const d = DAYS[activeKey] || DAYS.wed;
    const checksState = getChecks();
    const doneCount = CHECKS.filter(c => checksState[c[0]]).length;
    const pct = Math.round((doneCount / CHECKS.length) * 100);

    let stageHtml = "";
    if (d.isChecklist) {
      stageHtml = `
        <div class="lc-day-head">
          <div>
            <h3>${escapeHtml(d.title)}</h3>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="lc-pill-badge pine">${doneCount} / ${CHECKS.length} Ready (${pct}%)</span>
            <button class="lc-btn" style="min-height:30px;padding:4px 10px;font-size:11.5px;" data-reset-checks>Reset</button>
          </div>
        </div>
        <div class="lc-prog-bar"><div class="lc-prog-fill" style="width:${pct}%"></div></div>
        <div class="lc-chk-grid">
          ${CHECKS.map(([id, title, sub]) => `
            <label class="lc-chk ${checksState[id] ? "done" : ""}">
              <input type="checkbox" data-chk-id="${id}" ${checksState[id] ? "checked" : ""}/>
              <div>
                <div class="lc-chk-t">${escapeHtml(title)}</div>
                <div class="lc-chk-s">${escapeHtml(sub)}</div>
              </div>
            </label>
          `).join("")}
        </div>
      `;
    } else {
      stageHtml = `
        <div class="lc-day-head">
          <h3>${escapeHtml(d.title)}</h3>
          <span class="lc-pill-badge pine">${escapeHtml(d.weather)}</span>
        </div>
        <div class="lc-tl">
          ${d.rows.map((r, idx) => `
            <div class="lc-tl-row">
              <div>
                <div class="lc-tl-time">${escapeHtml(r.t)}</div>
                <div class="lc-tl-sub">${escapeHtml(r.st)}</div>
              </div>
              <div>
                <div class="lc-tl-title">${escapeHtml(r.title)}</div>
                <div class="lc-tl-desc">${escapeHtml(r.desc)}</div>
                <div class="lc-tl-actions">
                  ${(r.actions || []).map(a => `
                    <a class="lc-btn ${a.primary ? "lc-btn-primary" : ""}" href="${a.href}" target="_blank" rel="noopener">${escapeHtml(a.label)}</a>
                  `).join("")}
                  ${r.flyTo !== undefined ? `
                    <button class="lc-btn lc-btn-3d" data-fly-idx="${idx}">${escapeHtml(r.flyLabel || "View in 3D →")}</button>
                  ` : ""}
                </div>
              </div>
            </div>
          `).join("")}
        </div>
      `;
    }

    root.innerHTML = `
      <div class="lc-day-tabs" role="tablist">
        ${dayKeys.map(k => {
          const item = DAYS[k];
          return `
            <button class="lc-day-tab ${k === activeKey ? "active" : ""}" data-day="${k}" role="tab" aria-selected="${k === activeKey}">
              <div class="lc-dt-k">${escapeHtml(item.shortDay)}</div>
              <div class="lc-dt-v">${escapeHtml(item.label)}</div>
            </button>
          `;
        }).join("")}
      </div>
      <div class="lc-day-stage">${stageHtml}</div>
    `;

    root.querySelectorAll("[data-day]").forEach(btn => {
      btn.addEventListener("click", () => {
        activeKey = btn.dataset.day;
        render();
      });
    });

    root.querySelectorAll("[data-fly-idx]").forEach(btn => {
      btn.addEventListener("click", () => {
        const row = d.rows[Number(btn.dataset.flyIdx)];
        if (row && row.flyTo !== undefined && typeof onFlyTo === "function") {
          onFlyTo(row.flyTo);
        }
      });
    });

    root.querySelectorAll("[data-chk-id]").forEach(inp => {
      inp.addEventListener("change", () => {
        const cur = getChecks();
        cur[inp.dataset.chkId] = inp.checked;
        saveChecks(cur);
        render();
      });
    });

    const resetBtn = root.querySelector("[data-reset-checks]");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        saveChecks({});
        render();
      });
    }
  }

  render();

  return {
    selectDay: key => {
      if (DAYS[key]) {
        activeKey = key;
        render();
      }
    }
  };
}

// =============================================================================
// 4. BASECAMP, LOCKED-IN PARKING & CLASSIFIED RALLY III DRAWER
// =============================================================================
export function mountBasecamp(containerEl, onInspect3D) {
  if (!containerEl) return null;
  ensureStyles();

  const root = document.createElement("div");
  root.className = "lc-root lc-basecamp";

  root.innerHTML = `
    <div class="lc-base-grid">
      ${BASECAMP_CARDS.map(card => {
        const isDark = card.tone === "obsidian";
        const badgeCls = card.tone === "pine" ? "pine" : card.tone === "terra" ? "terra" : card.tone === "amber" ? "amber" : "red";
        return `
          <article class="lc-bcard ${card.tone}">
            <div>
              <div class="lc-bcard-top">
                <div>
                  <span class="lc-pill-badge ${badgeCls}">${escapeHtml(card.badge)}</span>
                  <h3>${escapeHtml(card.title)}</h3>
                </div>
                <div class="lc-bcard-price">
                  <div class="lc-bcard-pv">${escapeHtml(card.price)}</div>
                  <div class="lc-bcard-ps">${escapeHtml(card.priceSub)}</div>
                </div>
              </div>
              <p class="lc-bcard-meta">${escapeHtml(card.meta)}</p>
              ${card.passes ? `
                <div class="lc-pass-grid">
                  ${card.passes.map(p => `<div class="lc-pass-slot"><span>${escapeHtml(p.k)}</span>${escapeHtml(p.v)}</div>`).join("")}
                </div>
              ` : ""}
              ${card.bullets ? `
                <ul class="lc-bullets">
                  ${card.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join("")}
                </ul>
              ` : ""}
            </div>
            <div class="lc-bcard-foot">
              <div class="lc-bcard-links">
                ${(card.actions || []).map(a => `
                  <a class="lc-btn ${a.primary ? "lc-btn-primary" : (isDark ? "lc-btn-dark" : "")}" href="${a.href}" target="_blank" rel="noopener">${escapeHtml(a.label)}</a>
                `).join("")}
              </div>
              ${card.inspect3d === false ? "" : `<button class="lc-btn ${isDark ? "lc-btn-primary" : "lc-btn-3d"}" data-inspect="${card.id}">Inspect in 3D →</button>`}
            </div>
          </article>
        `;
      }).join("")}
    </div>

    <div class="lc-quick-3d">
      <span class="lc-quick-3d-lbl">More 3D Campus Spots</span>
      <div class="lc-pill-row">
        <button class="lc-btn lc-btn-3d" data-inspect="pcc">PCC AmericaFest 3D →</button>
        <button class="lc-btn lc-btn-3d" data-inspect="nightlife">Downtown Nightlife 3D →</button>
        <button class="lc-btn lc-btn-3d" data-inspect="truck">Your 2009 F-150 3D →</button>
      </div>
    </div>
  `;

  containerEl.innerHTML = "";
  containerEl.appendChild(root);

  root.querySelectorAll("[data-inspect]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (typeof onInspect3D === "function") {
        onInspect3D(btn.dataset.inspect);
      }
    });
  });

  return { root };
}

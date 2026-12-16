// =============================================================================
// DESERT RUN — v6 Live GPS + Recalculated Valley Village Fuel Math · Zero PII
// Scenic US-60 Default · Real Geolocation Relay · Moving F-150 · Topo Map
// =============================================================================

import {
  ROUTES,
  STATIONS,
  EXTERNAL_LINKS,
  MAP_CORE_STOPS,
  MAP_EXTRAS,
  getEffectiveStationPrice
} from "./trip-data.js";

const STOPS_KEY = "desert_run_stops_v2";
const PACK_KEY = "desert_run_pack_tiles_v4";
const GAME_OIL_KEY = "desert_run_checks_v3";
const THEME_KEY = "desert_run_copilot_theme";
const TOPIC_KEY = "desert_run_track_topic_v1";
const TELEM_KEY = "desert_run_telem_state_v1";

// Baseline from Valley Village live fill (Wed Dec 16, 2:11 PM PT)
const BASE_START = {
  lat: 34.1650,
  lon: -118.3960,
  odo: 74920.7,
  fuelGal: 9.34, // $50 @ $5.995 = 8.3403 gal + ~1.0 gal est
  dashRange: 115,
  mpg: 13.0
};

// 6 Recalculated Scenic US-60 Corridor Stops
const HIGHWAY_STOPS = [
  {
    id: "valley_village",
    x: 52, y: 148,
    lat: 34.1650, lon: -118.3960, mile: 0,
    pin: "START ✓",
    val: "9.3g",
    doneDefault: true,
    k: "DONE · ODO 74,920.7 · 2:15 PM PT",
    name: "Valley Village Fill ($50)",
    stat: "8.34g @ $5.995 + ~1g est · Dash 115m @ 13 MPG",
    nav: EXTERNAL_LINKS.wedScenicNav
  },
  {
    id: "costco_sb",
    x: 168, y: 125,
    lat: 34.0653, lon: -117.2654, mile: 74,
    pin: "FUEL!",
    val: "$4.50",
    urgent: true,
    k: "REQUIRED BEFORE PASS · I-10 EX 74 (~74m)",
    name: "Costco #690 San Bernardino",
    stat: "Splash 7–8g ($32–36) + dump trash! (16g to skip Coachella gas)",
    nav: EXTERNAL_LINKS.costcoSanBernardinoNav
  },
  {
    id: "coachella",
    x: 292, y: 130,
    lat: 33.7188, lon: -116.1684, mile: 143,
    pin: "TIRES",
    val: "$3.99*",
    k: "I-10 EX 146 · 24/7 (~143m)",
    name: "Love's #207 Coachella",
    stat: "Tire air (cold placard PSI) + splash 10g @ $3.99* net",
    copy: "45-761 Dillon Rd, Coachella, CA 92236",
    nav: EXTERNAL_LINKS.lovesCoachellaNav
  },
  {
    id: "quartzsite",
    x: 438, y: 136,
    lat: 33.6573, lon: -114.2412, mile: 257,
    pin: "FILL ★",
    val: "$2.85*",
    crown: true,
    k: "CROWN STOP · I-10 EX 17 (~257m)",
    name: "Love's #286 Quartzsite ★",
    stat: "FILL 100% Pure 87 (SKIP Pilot E15) → Ex 31 Scenic US-60!",
    nav: "https://www.google.com/maps/dir/?api=1&destination=760+S+Quartzsite+Ave,+Quartzsite,+AZ+85346&travelmode=driving"
  },
  {
    id: "wickenburg",
    x: 568, y: 91,
    lat: 33.9700, lon: -112.7315, mile: 350,
    pin: "US-60 🌵",
    val: "MI 350",
    k: "SCENIC US-60 · NIGHT DRIVE NOTE",
    name: "Historic Wickenburg",
    stat: "2-lane desert hwy after dark · Stretch only (no gas)",
    nav: "https://www.google.com/maps/dir/?api=1&destination=Wickenburg,+AZ+85390&travelmode=driving"
  },
  {
    id: "phoenix",
    x: 668, y: 114,
    lat: 33.5094, lon: -112.0365, mile: 406,
    pin: "PHX",
    val: "WASH",
    k: "SONESTA 24H DESK + JACKSONS WASH (0.3m)",
    name: "Sonesta Select + PHX Wash",
    stat: "Call (602) 955-5200 if >11p · Wash 8a–10p Thu · Badge Thu 9:45a",
    tel: "+16029555200",
    nav: EXTERNAL_LINKS.sonestaNav
  }
];

const ROUTE_MODES = {
  scenic: { meta: "406 MI · ~7H 25M", cta: "START SCENIC US-60 IN MAPS", href: EXTERNAL_LINKS.wedScenicNav },
  scenic_suit: { meta: "408 MI · US-60 + EX 59", cta: "START SCENIC US-60 + ONTARIO SUIT", href: EXTERNAL_LINKS.wedScenicSuitNav },
  direct: { meta: "386 MI · I-10 (-40M)", cta: "START DIRECT I-10 IN MAPS", href: EXTERNAL_LINKS.wedDirectNav }
};

const WEEK = {
  wed: {
    d: "WED", n: "16", wx: "66–76°F Clear · Night Desert 44°F",
    items: [
      { t: "2:15p PT", name: "Valley Village Fill ✓", tag: "Odo 74,920.7 · 9.34g est · 115m dash", tone: "pine" },
      { t: "~3:30p PT", name: "Costco San Bernardino (REQUIRED)", tag: "Ex 74 · $4.50 · Splash 7–8g + trash", tone: "", href: EXTERNAL_LINKS.costcoSanBernardinoNav, btn: "Nav" },
      { t: "~4:45p PT", name: "Love's Coachella — Tires & 10g", tag: "Ex 146 · $3.99* Net · Cold door PSI", tone: "pine", href: EXTERNAL_LINKS.lovesCoachellaNav, btn: "Nav" },
      { t: "~7:30p PHX", name: "Love's Quartzsite ★ Fill 100%", tag: "Ex 17 · $2.85* · Then Ex 31 Scenic US-60", tone: "amber" },
      { t: "~10:30p PHX", name: "Sonesta Select Check-In", tag: "Call desk if >11p · Wash Thu 8a (0.3m)", tone: "pine", href: "tel:+16029555200", btn: "Call" }
    ]
  },
  thu: {
    d: "THU", n: "17", wx: "71° / 43°F Sunny",
    pass: "🅿️ Central Station 8'2\" · 9:30a → Fri 9:30a",
    items: [
      { t: "8:00a", name: "Jacksons Car Wash (0.3m)", tag: "1954 E Highland · Right by Sonesta", tone: "pine", href: EXTERNAL_LINKS.jacksonsPhxWashNav, btn: "Nav" },
      { t: "9:45a", name: "PCC Badge Pickup", tag: "Photo ID + PDF · Beats 10a open", tone: "pine", href: EXTERNAL_LINKS.quadFoldQrPdf, btn: "QR" },
      { t: "11:00a", name: "Nick's / Brothers Tailors", tag: "Suit Backup · Scottsdale 4.8m E", tone: "amber", href: "tel:+14809707610", btn: "Call" },
      { t: "4:00p", name: "AmFest Opening Session", tag: "PCC North · Clear Bag ≤12×6×12", tone: "" },
      { t: "8:00p", name: "Delphica & Passage Mixer", tag: "$26.88 · 2m from garage", tone: "amber", href: EXTERNAL_LINKS.delphicaLuma, btn: "RSVP" }
    ]
  },
  fri: {
    d: "FRI", n: "18", wx: "72° / 44°F Clear",
    pass: "🅿️ Central Station 8'2\" · 8:30a → Sat 8:30a",
    items: [
      { t: "9:00a", name: "AmFest Breakouts", tag: "PCC North Lower Level", tone: "" },
      { t: "11:00a", name: "General Session (Till 7p)", tag: "50% off pizza @ Copper Blues", tone: "" },
      { t: "8:00p", name: "Llama (Phish Tribute)", tag: "Last Exit Live · Or Valley Bar", tone: "amber", href: EXTERNAL_LINKS.lastExitLive, btn: "Tix" }
    ]
  },
  sat: {
    d: "SAT", n: "19", wx: "72° / 45°F · Arena Surge",
    pass: "🅿️ Central Station 8'2\" · 7:30a → Sun 7:30a (Zero Surge!)",
    items: [
      { t: "7:30a", name: "AmFest Day 3 + Arena Surge", tag: "Slip out 6:15p if rally is out of downtown", tone: "amber" },
      { t: "8:00p", name: "Fuentes Rally III · NAVY + RED TIE", tag: "Watch Gmail & Wallet · Gov ID · Pockets only", tone: "" },
      { t: "12:00a", name: "Cornish Pasty Co (Till 2 AM)", tag: "7 W Monroe · 3m walk from garage", tone: "pine" }
    ]
  },
  sun: {
    d: "SUN", n: "20", wx: "74° / 48°F Warmest",
    pass: "🅿️ Central Station 8'2\" · 7:30a → Exit by Noon",
    items: [
      { t: "8:00a", name: "AmFest Closing (Ends Noon)", tag: "Exit promptly before 1p Nutcracker", tone: "" },
      { t: "Evening", name: "Prep F-150 for 8:30a Return", tag: "Check wipers for Mon LA rain", tone: "pine" }
    ]
  },
  mon: {
    d: "MON", n: "21", wx: "AZ 74° · LA Light Rain",
    items: [
      { t: "8:30a", name: "Roll West on I-10 (7:30a PT)", tag: "Beats dark & evening rain", tone: "pine", href: EXTERNAL_LINKS.monReturnNav, btn: "Go ↗" },
      { t: "10:40a", name: "Love's Quartzsite ★ Fill Full", tag: "$2.85* · 261 mi non-stop home", tone: "amber" },
      { t: "1:30p", name: "EXIT → I-210 W at Redlands", tag: "Mandatory Tippecanoe bypass", tone: "" }
    ]
  }
};

const SUITS = [
  { k: "1ST · I-10 EX 59 (1.1m)", p: "$139+", n: "King Fashion", m: "Open till 8p · Call for hem", tel: "+13237474157", nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving" },
  { k: "BACKUP · ONTARIO MILLS", p: "$199+", n: "Suit Emporium", m: "Open till 8p · In-house tailor", tel: "+19094837848", nav: "https://www.google.com/maps/dir/?api=1&destination=1+Mills+Cir+Suite+112,+Ontario,+CA+91764&travelmode=driving" },
  { k: "THU · 4.8m E OF SONESTA", p: "$260–500", n: "Nick's Menswear", m: "Scottsdale Sq · Confirm Fri", tel: "+14809707610", nav: "https://www.google.com/maps/dir/?api=1&destination=7014+E+Camelback+Rd,+Scottsdale,+AZ+85251&travelmode=driving" },
  { k: "SAME-DAY HEMS · PHX", p: "SAME-DAY", n: "Brothers Tailors", m: "M–F 10a–5p · Sat 10a–3:30p", tel: "+16024947736", nav: "https://www.google.com/maps/dir/?api=1&destination=13843+N+Tatum+Blvd+%2321,+Phoenix,+AZ+85032&travelmode=driving" }
];

const PACK_TILES = [
  ["id", "🪪", "Photo ID + Cards"],
  ["qr", "🖨️", "Printed QR Pass"],
  ["bag", "🛍️", "Clear Bag 12×6×12"],
  ["pants", "👖", "Black & Navy Pants"],
  ["jackets", "🧥", "Both Jackets"],
  ["tees", "👕", "Tees + Socks"],
  ["shoes", "👞", "Dress Shoes + Belt"],
  ["tie", "👔", "Red Tie + Ties"],
  ["meds", "💊", "Meds + Inhaler"],
  ["oil", "🛢️", "5W-20 Oil Check"],
  ["tires", "🛞", "Coachella Tire PSI"],
  ["maps", "🗺️", "Offline Maps + PDF"]
];

// =============================================================================
// STATE & LIVE TELEMETRY
// =============================================================================
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "{}"); } catch { return {}; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

function readTrackTopic() {
  const hash = window.location.hash || "";
  const m = hash.match(/t=([a-zA-Z0-9_-]{8,64})/);
  if (m) {
    localStorage.setItem(TOPIC_KEY, m[1]);
    return m[1];
  }
  return localStorage.getItem(TOPIC_KEY) || "";
}

const savedTelem = load(TELEM_KEY);
const state = {
  tab: "route",
  routeMode: "scenic",
  selectedStop: "costco_sb",
  day: detectToday(),
  fuelStacked: true,
  mapMounted: false,
  leaflet: null,
  liveMarker: null,
  topic: readTrackTopic(),
  gpsWatchId: null,
  lastPingAt: 0,
  telem: {
    lat: savedTelem.lat ?? BASE_START.lat,
    lon: savedTelem.lon ?? BASE_START.lon,
    speedMph: savedTelem.speedMph ?? 0,
    odo: savedTelem.odo ?? BASE_START.odo,
    tripMi: savedTelem.tripMi ?? 0,
    fuelGal: savedTelem.fuelGal ?? BASE_START.fuelGal,
    mpg: savedTelem.mpg ?? BASE_START.mpg,
    lastFillOdo: savedTelem.lastFillOdo ?? BASE_START.odo,
    lastFillFuel: savedTelem.lastFillFuel ?? BASE_START.fuelGal,
    gpsActive: false
  }
};

function detectToday() {
  const d = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  return ({ "2026-12-16": "wed", "2026-12-17": "thu", "2026-12-18": "fri", "2026-12-19": "sat", "2026-12-20": "sun", "2026-12-21": "mon" })[d] || "wed";
}

function haversineMi(lat1, lon1, lat2, lon2) {
  const R = 3958.8;
  const toR = (d) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1);
  const dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function getNextActiveStop() {
  const doneMap = load(STOPS_KEY);
  return HIGHWAY_STOPS.find((s) => !s.doneDefault && !doneMap[s.id]) || HIGHWAY_STOPS[HIGHWAY_STOPS.length - 1];
}

let toastT;
function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove("show"), 2000);
}

// =============================================================================
// LIVE GPS BROADCASTER (Posts to private ntfy.sh topic every 25s)
// =============================================================================
async function pushTelemetryPing(note = "") {
  if (!state.topic) return;
  const next = getNextActiveStop();
  const distNext = Math.round(haversineMi(state.telem.lat, state.telem.lon, next.lat, next.lon) * 1.15);
  const rangeMi = Math.max(0, Math.round(state.telem.fuelGal * state.telem.mpg));
  const payload = {
    lat: Number(state.telem.lat.toFixed(5)),
    lon: Number(state.telem.lon.toFixed(5)),
    speed_mph: Math.round(state.telem.speedMph),
    odo_est: Number(state.telem.odo.toFixed(1)),
    trip_mi: Number(state.telem.tripMi.toFixed(1)),
    fuel_est_gal: Number(state.telem.fuelGal.toFixed(2)),
    mpg: Number(state.telem.mpg.toFixed(1)),
    range_est_mi: rangeMi,
    route: state.routeMode,
    next_stop: next.name,
    dist_next_mi: distNext,
    note,
    ts: new Date().toISOString()
  };
  try {
    await fetch(`https://ntfy.sh/${encodeURIComponent(state.topic)}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(payload)
    });
    state.lastPingAt = Date.now();
  } catch {}
}

function toggleGps() {
  if (state.gpsWatchId !== null) {
    navigator.geolocation.clearWatch(state.gpsWatchId);
    state.gpsWatchId = null;
    state.telem.gpsActive = false;
    updateLiveStrip();
    toast("GPS paused");
    return;
  }
  if (!navigator.geolocation) {
    toast("GPS unavailable in this browser");
    return;
  }
  if (!state.topic) {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    state.topic = "dr26-" + Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(TOPIC_KEY, state.topic);
  }
  toast("Starting live GPS…");
  state.gpsWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      const { latitude, longitude, speed } = pos.coords;
      const prevLat = state.telem.lat;
      const prevLon = state.telem.lon;
      const deltaMi = state.telem.gpsActive ? haversineMi(prevLat, prevLon, latitude, longitude) : 0;
      if (deltaMi > 0.02 && deltaMi < 20) {
        state.telem.tripMi += deltaMi;
        state.telem.odo += deltaMi;
        state.telem.fuelGal = Math.max(0.2, state.telem.fuelGal - deltaMi / state.telem.mpg);
      }
      state.telem.lat = latitude;
      state.telem.lon = longitude;
      state.telem.speedMph = Number.isFinite(speed) && speed >= 0 ? speed * 2.23694 : 0;
      state.telem.gpsActive = true;
      save(TELEM_KEY, state.telem);
      updateLiveStrip();
      updateLiveMapPin();
      if (Date.now() - state.lastPingAt > 25000) {
        pushTelemetryPing("gps");
      }
    },
    () => toast("Allow Location in Safari settings"),
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
  );
}

function updateLiveStrip() {
  const gpsBtn = document.getElementById("btn-gps");
  const dot = document.getElementById("live-dot");
  const stPill = document.getElementById("ls-status");
  const fuelEl = document.getElementById("ls-fuel");
  const nextEl = document.getElementById("ls-next");

  const live = state.telem.gpsActive;
  gpsBtn?.classList.toggle("gps-live", live);
  if (gpsBtn) gpsBtn.textContent = live ? "📡 LIVE" : "📡 GPS";
  dot?.classList.toggle("live", live);

  if (stPill) {
    stPill.classList.toggle("live", live);
    stPill.textContent = live
      ? `LIVE · ${Math.round(state.telem.speedMph)} MPH · ODO ${state.telem.odo.toFixed(1)}`
      : `ODO ${state.telem.odo.toFixed(1)}`;
  }

  const rng = Math.max(0, Math.round(state.telem.fuelGal * state.telem.mpg));
  if (fuelEl) fuelEl.innerHTML = `⛽ <b>~${state.telem.fuelGal.toFixed(1)}g</b> (~${rng}m)`;

  const next = getNextActiveStop();
  const dist = Math.round(haversineMi(state.telem.lat, state.telem.lon, next.lat, next.lon) * 1.15);
  if (nextEl) nextEl.innerHTML = `→ ${next.pin} <b>${dist}m</b>`;
}

function updateLiveMapPin() {
  if (!state.leaflet || typeof window.L === "undefined") return;
  const L = window.L;
  if (!state.liveMarker) {
    state.liveMarker = L.circleMarker([state.telem.lat, state.telem.lon], {
      radius: 8, color: "#FFFFFF", weight: 2.5, fillColor: "#3B82F6", fillOpacity: 1
    }).addTo(state.leaflet).bindPopup("<strong>Your F-150 (Live GPS)</strong>");
  } else {
    state.liveMarker.setLatLng([state.telem.lat, state.telem.lon]);
  }
}

// =============================================================================
// CLOCKS & THEME
// =============================================================================
function tickClocks() {
  const now = new Date();
  const fmt = (tz) => now.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true });
  document.querySelectorAll("[data-pt]").forEach((e) => (e.textContent = fmt("America/Los_Angeles")));
  document.querySelectorAll("[data-phx]").forEach((e) => (e.textContent = fmt("America/Phoenix")));
}

function initTheme() {
  if (localStorage.getItem(THEME_KEY) === "sun") document.documentElement.setAttribute("data-theme", "sun");
  const btn = document.getElementById("btn-theme");
  const sync = () => {
    const sun = document.documentElement.getAttribute("data-theme") === "sun";
    if (btn) btn.textContent = sun ? "🌙" : "☀️";
  };
  sync();
  btn?.addEventListener("click", () => {
    const sun = document.documentElement.getAttribute("data-theme") === "sun";
    if (sun) { document.documentElement.removeAttribute("data-theme"); localStorage.setItem(THEME_KEY, "dark"); }
    else { document.documentElement.setAttribute("data-theme", "sun"); localStorage.setItem(THEME_KEY, "sun"); }
    sync();
  });
}

// =============================================================================
// RENDER ROUTE SVG + MOVING F-150 + FOCUS CARD + FUEL CLIFF
// =============================================================================
function renderRoute() {
  const rm = ROUTE_MODES[state.routeMode] || ROUTE_MODES.scenic;
  document.getElementById("road-meta").textContent = rm.meta;
  const goBtn = document.getElementById("btn-go-maps");
  goBtn.href = rm.href;
  goBtn.querySelector("span").textContent = rm.cta;
  document.querySelectorAll("[data-rm]").forEach((b) => b.classList.toggle("active", b.dataset.rm === state.routeMode));

  const doneMap = load(STOPS_KEY);
  const svgG = document.getElementById("road-nodes");
  if (svgG) {
    svgG.innerHTML = HIGHWAY_STOPS.map((s) => {
      const active = state.selectedStop === s.id;
      const done = Boolean(s.doneDefault || doneMap[s.id]);
      const cls = `node-g ${active ? "is-active" : ""} ${s.crown ? "is-crown" : ""} ${done ? "is-done" : ""}`;
      return `
        <g class="${cls}" data-pin="${s.id}" transform="translate(${s.x}, ${s.y})">
          <circle class="node-hit" r="28" />
          <circle class="node-ring" r="${active ? 10 : 7.5}" />
          <text class="node-val" y="${active ? -31 : -19}">${done && !active ? "✓" : s.val}</text>
          <text class="node-lbl" y="27">${s.pin}</text>
        </g>
      `;
    }).join("");

    svgG.querySelectorAll("[data-pin]").forEach((g) => g.addEventListener("click", () => {
      state.selectedStop = g.dataset.pin;
      renderRoute();
    }));
  }

  const cur = HIGHWAY_STOPS.find((s) => s.id === state.selectedStop) || HIGHWAY_STOPS[1];
  const truck = document.getElementById("f150-marker");
  if (truck) truck.setAttribute("transform", `translate(${cur.x}, ${cur.y - 6})`);

  const isDone = Boolean(cur.doneDefault || doneMap[cur.id]);
  const fc = document.getElementById("focus-card");
  if (fc) {
    fc.innerHTML = `
      <div class="fc-left">
        <div class="fc-k">${cur.k}</div>
        <div class="fc-name">${cur.name}</div>
        <div class="fc-stat">${cur.stat}</div>
      </div>
      <div class="fc-btns">
        ${cur.tel ? `<a class="act-btn pine" href="tel:${cur.tel}">📞 Call</a>` : ""}
        ${cur.copy ? `<button type="button" class="act-btn" id="btn-copy-stop">📋 Addr</button>` : ""}
        <a class="act-btn primary" href="${cur.nav}" target="_blank" rel="noopener">Nav ↗</a>
        ${!cur.doneDefault ? `<button type="button" class="act-btn ${isDone ? "done" : ""}" id="btn-done-stop">${isDone ? "✓ Done" : "✓"}</button>` : ""}
      </div>
    `;
    document.getElementById("btn-done-stop")?.addEventListener("click", () => {
      const m = load(STOPS_KEY);
      m[cur.id] = !m[cur.id];
      save(STOPS_KEY, m);
      if (m[cur.id]) {
        const idx = HIGHWAY_STOPS.findIndex((x) => x.id === cur.id);
        if (idx >= 0 && idx < HIGHWAY_STOPS.length - 1) state.selectedStop = HIGHWAY_STOPS[idx + 1].id;
        toast("Stop checked ✓");
      }
      renderRoute();
      updateLiveStrip();
    });
    document.getElementById("btn-copy-stop")?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(cur.copy); toast("Copied Coachella addr"); } catch {}
    });
  }

  renderFuelCliff();
  updateLiveStrip();
}

function renderFuelCliff() {
  const modeId = state.fuelStacked ? "loves_connect_pp" : "sticker";
  const btn = document.getElementById("btn-fuel-stack");
  if (btn) {
    btn.classList.toggle("active", state.fuelStacked);
    btn.textContent = state.fuelStacked ? "Love's -10¢ + PP 5%" : "Sticker Prices";
  }

  const picks = [
    { lbl: "Valley Vlg ✓", price: 5.995, cls: "ca" },
    { id: "costco_sanbernardino", lbl: "Costco SB!", cls: "ca" },
    { id: "loves_coachella", lbl: "Coachella", cls: "mid" },
    { id: "loves_quartzsite", lbl: "Quartzsite ★", cls: "az", crown: true }
  ];

  const barsEl = document.getElementById("cliff-bars");
  if (barsEl) {
    barsEl.innerHTML = picks.map((p) => {
      const eff = p.price ?? getEffectiveStationPrice(STATIONS.find((x) => x.id === p.id), modeId);
      const pct = Math.max(22, Math.min(100, Math.round((eff / 6.05) * 100)));
      return `
        <div class="cb-row ${p.crown ? "crown" : ""}">
          <span class="cb-lbl">${p.lbl}</span>
          <div class="cb-track"><div class="cb-fill ${p.cls}" style="width:${pct}%"></div></div>
          <span class="cb-val">$${eff.toFixed(2)}</span>
        </div>
      `;
    }).join("");
  }
}

// =============================================================================
// LIVE LEAFLET CORRIDOR MAP
// =============================================================================
function initMap() {
  const el = document.getElementById("live-map");
  if (!el || typeof window.L === "undefined") return;
  state.mapMounted = true;
  const L = window.L;
  const map = L.map(el, { scrollWheelZoom: true, zoomControl: true }).setView([33.76, -115.20], 6);
  state.leaflet = map;

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
    attribution: "&copy; Esri World Topo", maxZoom: 18
  }).addTo(map);

  L.polyline(ROUTES.outbound_scenic_us60, { color: "#D44D2E", weight: 4.5, opacity: 0.94 }).addTo(map);
  L.polyline(ROUTES.return_i210_bypass, { color: "#2E9B76", weight: 3.2, opacity: 0.85 }).addTo(map);
  L.polyline(ROUTES.i10_escape_hatch, { color: "#E59A3C", weight: 2.6, dashArray: "6 6", opacity: 0.85 }).addTo(map);
  L.polyline(ROUTES.box_canyon_closed, { color: "#D94848", weight: 4, dashArray: "4 5", opacity: 0.9 }).addTo(map);

  const pin = (txt, cls = "") => L.divIcon({
    className: "",
    html: `<div class="cp-pin ${cls}">${txt}</div>`,
    iconSize: cls === "gold" ? [30, 30] : [26, 26],
    iconAnchor: cls === "gold" ? [15, 15] : [13, 13]
  });

  MAP_CORE_STOPS.forEach((s) => L.marker([s.lat, s.lon], { icon: pin(s.num, s.cls) }).bindPopup(`<strong>${s.t}</strong><br>${s.b}`).addTo(map));
  L.marker([33.9700, -112.7315], { icon: pin("60", "pine") }).bindPopup("<strong>Historic Wickenburg · Scenic US-60</strong>").addTo(map);
  MAP_EXTRAS.parking.forEach((p) => L.marker([p.lat, p.lon], { icon: pin(p.num, p.cls) }).bindPopup(`<strong>${p.t}</strong>`).addTo(map));
  updateLiveMapPin();

  document.querySelectorAll("[data-mv]").forEach((btn) => btn.addEventListener("click", () => {
    document.querySelectorAll("[data-mv]").forEach((b) => b.classList.toggle("active", b === btn));
    const v = btn.dataset.mv;
    if (v === "full") map.flyTo([33.76, -115.20], 6, { duration: 0.55 });
    if (v === "sb") map.flyTo([34.0653, -117.2654], 10, { duration: 0.55 });
    if (v === "border") map.flyTo([33.66, -114.95], 8, { duration: 0.55 });
    if (v === "wickenburg") map.flyTo([33.89, -112.95], 9, { duration: 0.55 });
    if (v === "phx") map.flyTo([33.48, -112.02], 11, { duration: 0.55 });
  }));
}

// =============================================================================
// WEEK, SUITS & PACK
// =============================================================================
function renderWeek() {
  const strip = document.getElementById("day-strip");
  strip.innerHTML = Object.entries(WEEK).map(([k, v]) => `
    <button type="button" class="day-btn ${state.day === k ? "active" : ""}" data-dk="${k}">
      <b>${v.d}</b><strong>${v.n}</strong>
    </button>
  `).join("");
  strip.querySelectorAll("[data-dk]").forEach((b) => b.addEventListener("click", () => { state.day = b.dataset.dk; renderWeek(); }));

  const cur = WEEK[state.day] || WEEK.wed;
  const ps = document.getElementById("pass-strip");
  if (cur.pass) { ps.textContent = cur.pass; ps.hidden = false; } else { ps.hidden = true; }
  document.getElementById("wx-strip").textContent = cur.wx;

  document.getElementById("day-pins").innerHTML = cur.items.map((it) => `
    <div class="pin-row ${it.tone || ""}">
      <div class="pr-l">
        <div class="pr-t">${it.t}</div>
        <div>
          <div class="pr-name">${it.name}</div>
          <div class="pr-tag">${it.tag}</div>
        </div>
      </div>
      ${it.href ? `<a class="act-btn ${it.btn === "Go ↗" || it.btn === "QR" ? "primary" : ""}" href="${it.href}" ${it.href.startsWith("http") ? 'target="_blank" rel="noopener"' : ""}>${it.btn}</a>` : ""}
    </div>
  `).join("");
}

function renderSuits() {
  document.getElementById("suit-list").innerHTML = SUITS.map((s) => `
    <div class="suit-row">
      <div>
        <div class="sr-top"><span class="sr-k">${s.k}</span><span class="sr-p">${s.p}</span></div>
        <div class="sr-n">${s.n}</div>
        <div class="sr-m">${s.m}</div>
      </div>
      <div class="fc-btns">
        <a class="act-btn pine" href="tel:${s.tel}" style="flex:1;">📞 Call</a>
        <a class="act-btn" href="${s.nav}" target="_blank" rel="noopener" style="flex:1;">Nav ↗</a>
      </div>
    </div>
  `).join("");
}

function renderPack() {
  const m = load(PACK_KEY);
  const done = PACK_TILES.filter(([id]) => m[id]).length;
  document.getElementById("pack-stat").textContent = `${done} / ${PACK_TILES.length}`;
  document.getElementById("pack-fill").style.width = `${Math.round((done / PACK_TILES.length) * 100)}%`;

  const grid = document.getElementById("pack-grid");
  grid.innerHTML = PACK_TILES.map(([id, ic, lbl]) => `
    <button type="button" class="pack-tile ${m[id] ? "done" : ""}" data-pk="${id}">
      <span class="pi">${ic}</span><span class="pl">${lbl}</span>
    </button>
  `).join("");

  grid.querySelectorAll("[data-pk]").forEach((b) => b.addEventListener("click", () => {
    const cur = load(PACK_KEY);
    cur[b.dataset.pk] = !cur[b.dataset.pk];
    save(PACK_KEY, cur);
    if (b.dataset.pk === "oil") {
      const g = load(GAME_OIL_KEY);
      g.oil = cur.oil;
      save(GAME_OIL_KEY, g);
    }
    renderPack();
  }));
}

// =============================================================================
// BOOT & MODAL WIRING
// =============================================================================
initTheme();
tickClocks();
setInterval(tickClocks, 1000);

document.getElementById("btn-gps")?.addEventListener("click", toggleGps);

document.getElementById("btn-copy-track")?.addEventListener("click", async () => {
  if (!state.topic) {
    toast("Open with your private #t= link first");
    return;
  }
  const url = `https://macspy.github.io/phoenix-trip-2026/track.html#t=${state.topic}`;
  try { await navigator.clipboard.writeText(url); toast("Live tracker link copied!"); }
  catch { toast(url); }
});

const fillModal = document.getElementById("fill-modal");
document.getElementById("btn-log-fill")?.addEventListener("click", () => {
  document.getElementById("inp-odo").value = state.telem.odo.toFixed(1);
  document.getElementById("inp-gal").value = "";
  document.getElementById("inp-rng").value = "";
  fillModal.hidden = false;
});
document.getElementById("btn-fill-close")?.addEventListener("click", () => { fillModal.hidden = true; });
document.getElementById("btn-fill-save")?.addEventListener("click", async () => {
  const newOdo = parseFloat(document.getElementById("inp-odo").value);
  const addGal = parseFloat(document.getElementById("inp-gal").value);
  const newRng = parseFloat(document.getElementById("inp-rng").value);
  if (Number.isFinite(newOdo) && newOdo >= state.telem.odo) {
    const driven = newOdo - state.telem.odo;
    state.telem.tripMi += driven;
    state.telem.odo = newOdo;
    state.telem.fuelGal = Math.max(0.5, state.telem.fuelGal - driven / state.telem.mpg);
  }
  if (Number.isFinite(addGal) && addGal > 0) {
    state.telem.fuelGal = Math.min(36, state.telem.fuelGal + addGal);
  }
  if (Number.isFinite(newRng) && newRng > 10 && state.telem.fuelGal > 1) {
    state.telem.mpg = Math.max(8, Math.min(22, newRng / state.telem.fuelGal));
  }
  save(TELEM_KEY, state.telem);
  fillModal.hidden = true;
  updateLiveStrip();
  await pushTelemetryPing(`Logged fill +${addGal || 0}g @ odo ${state.telem.odo.toFixed(1)}`);
  toast("Fill logged & synced!");
});

document.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { state.routeMode = b.dataset.rm; renderRoute(); }));
document.getElementById("btn-fuel-stack")?.addEventListener("click", () => { state.fuelStacked = !state.fuelStacked; renderFuelCliff(); });
document.getElementById("btn-copy-tire-chip")?.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText("45-761 Dillon Rd, Coachella, CA 92236"); toast("Copied Coachella addr"); } catch {}
});

document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => {
  state.tab = b.dataset.tab;
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${state.tab}`));
  document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("active", x.dataset.tab === state.tab));
  window.scrollTo({ top: 0, behavior: "instant" });
  if (state.tab === "map") {
    if (!state.mapMounted) initMap();
    else if (state.leaflet) setTimeout(() => state.leaflet.invalidateSize({ pan: false }), 120);
  }
}));

document.getElementById("btn-pack-reset")?.addEventListener("click", () => { save(PACK_KEY, {}); renderPack(); toast("Reset"); });

renderRoute();
renderWeek();
renderSuits();
renderPack();

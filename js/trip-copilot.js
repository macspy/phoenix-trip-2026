// =============================================================================
// DESERT RUN · CO-PILOT — Ultra-Clean Glanceable Driving Controller
// Minimal words, big numbers, 1-tap actions · Zero PII
// =============================================================================

import {
  ROUTES,
  STATIONS,
  EXTERNAL_LINKS,
  MAP_CORE_STOPS,
  MAP_EXTRAS,
  getEffectiveStationPrice,
  computeFuelScenario
} from "./trip-data.js";

const CHECKLIST_STORAGE_KEY = "desert_run_checks_v3"; // Synced w/ 3D F-150 oil light
const STOPS_STORAGE_KEY = "desert_run_stops_v1";
const THEME_STORAGE_KEY = "desert_run_copilot_theme";

// =============================================================================
// GLANCEABLE CORRIDOR STOPS (Max 5–8 words per line!)
// =============================================================================
const CORRIDOR_STOPS = [
  {
    id: "sudsup",
    mi: "4",
    lbl: "WASH",
    name: "Sud's Up Express Wash",
    badge: "REQUIRED",
    badgeCls: "terra",
    rowCls: "is-required",
    sub: "Van Nuys · 7a–8p · Wash, vac + 5W-20 oil check",
    nav: EXTERNAL_LINKS.sudsUpNav
  },
  {
    id: "burbank",
    mi: "8",
    lbl: "OPT",
    name: "Costco #677 Burbank",
    badge: "$4.839",
    badgeCls: "",
    rowCls: "",
    sub: "Optional fuel splash only (11–12g)",
    nav: "https://www.google.com/maps/dir/?api=1&destination=1051+W+Burbank+Blvd,+Burbank,+CA+91506&travelmode=driving"
  },
  {
    id: "ontario_suit",
    mi: "55",
    lbl: "SUIT",
    name: "King Fashion · Ontario",
    badge: "CALL FIRST · ≤$500",
    badgeCls: "amber",
    rowCls: "",
    sub: "I-10 Ex 59 · 11a–8p · Confirm hem before exit",
    tel: "+13237474157",
    nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving"
  },
  {
    id: "coachella",
    mi: "143",
    lbl: "TIRES",
    name: "Love's #207 Coachella",
    badge: "$3.989* + TIRES",
    badgeCls: "pine",
    rowCls: "",
    sub: "I-10 Ex 146 · 24/7 · Fuel, food & cold tire PSI",
    nav: EXTERNAL_LINKS.lovesCoachellaNav
  },
  {
    id: "quartzsite",
    mi: "257",
    lbl: "★ AZ",
    name: "Love's #286 Quartzsite ★",
    badge: "FILL FULL · $2.849*",
    badgeCls: "amber",
    rowCls: "is-crown",
    sub: "Ex 17 Pure 87 · Skip Pilot E15 · Check ETA → US-60?",
    nav: "https://www.google.com/maps/dir/?api=1&destination=760+S+Quartzsite+Ave,+Quartzsite,+AZ+85346&travelmode=driving"
  },
  {
    id: "wickenburg",
    mi: "350",
    lbl: "OPT",
    name: "Wickenburg (US-60)",
    badge: "OPTIONAL",
    badgeCls: "",
    rowCls: "",
    sub: "Skip if scenic ETA > 6 PM PHX · Coffee only",
    nav: "https://www.google.com/maps/dir/?api=1&destination=Wickenburg,+AZ+85390&travelmode=driving"
  },
  {
    id: "phoenix",
    mi: "406",
    lbl: "PHX",
    name: "Sonesta / PCC Badge",
    badge: "BOOKED ✓",
    badgeCls: "pine",
    rowCls: "",
    sub: "PCC bonus till 7p PHX · Sonesta in 4p",
    nav: EXTERNAL_LINKS.sonestaNav
  }
];

const LAUNCH_ROUTES = {
  direct: {
    label: "Direct I-10",
    sub: "Fastest · ~6h 45m",
    cta: "🚀 Start Direct I-10 in Maps ↗",
    href: EXTERNAL_LINKS.wedDirectNav
  },
  suit: {
    label: "+ Ontario Suit",
    sub: "Adds Ex 59 stop",
    cta: "👔 Start w/ Ontario Suit in Maps ↗",
    href: EXTERNAL_LINKS.wedKingSuitNav
  },
  scenic: {
    label: "Scenic US-60",
    sub: "+Wickenburg (+40m)",
    cta: "🌵 Start Scenic US-60 in Maps ↗",
    href: EXTERNAL_LINKS.wedScenicNav
  }
};

// Crisp Day-by-Day Glance Cards (5–10 words max per row!)
const GLANCE_DAYS = {
  wed: {
    short: "WED 16",
    tag: "Drive",
    weather: "66–76°F Sunny",
    rows: [
      { t: "8:15a PT", title: "Dryer → Pack → Shower", sub: "Rest more if tired" },
      { t: "9:30a PT", title: "Sud's Up Wash + Oil Check", sub: "Van Nuys · 7a–8p · Level-ground 5W-20", a: [{ l: "Nav", h: EXTERNAL_LINKS.sudsUpNav }] },
      { t: "~11:15a PT", title: "King Fashion Suit (Optional)", sub: "I-10 Ex 59 · Call first · ≤$500", a: [{ l: "📞 Call", h: "tel:+13237474157", p: true }] },
      { t: "~12:30p PT", title: "Love's Coachella — Fuel & Tires", sub: "Ex 146 · $3.989* Net · Cold door-placard PSI", a: [{ l: "Nav", h: EXTERNAL_LINKS.lovesCoachellaNav }] },
      { t: "~3:15p PHX", title: "Love's Quartzsite ★ Fill Full", sub: "Ex 17 · $2.849* Net · ETA > 6p? Stay I-10" },
      { t: "5:30–7p PHX", title: "PCC Badge (Bonus) → Sonesta", sub: "Ends 7p · Else check in & go Thu 9:45a", a: [{ l: "Sonesta Nav", h: EXTERNAL_LINKS.sonestaNav, p: true }] }
    ]
  },
  thu: {
    short: "THU 17",
    tag: "Open",
    weather: "71°/43°F",
    pass: "Pass #1: 9:30a Thu → 9:30a Fri · Central Station 8'2\"",
    rows: [
      { t: "9:30a PHX", title: "Park Central Station → 9:45a Badge", sub: "Beats 10a open & 4p rush · Bring ID + PDF", a: [{ l: "QR PDF", h: EXTERNAL_LINKS.quadFoldQrPdf, p: true }] },
      { t: "10:30a–2p", title: "Suit Backup: Nick's / Brothers", sub: "Scottsdale 4.8m E · Same-day hem option", a: [{ l: "📞 Nick's", h: "tel:+14809707610" }, { l: "📞 Brothers", h: "tel:+16024947736" }] },
      { t: "4:00–8:00p", title: "AmFest Opening Session", sub: "PCC North · Clear bag ≤12×6×12 ONLY" },
      { t: "8:00–11:30p", title: "Delphica & Passage Happy Hour", sub: "Downtown · 2m from garage · $26.88", a: [{ l: "Luma RSVP", h: EXTERNAL_LINKS.delphicaLuma, p: true }] }
    ]
  },
  fri: {
    short: "FRI 18",
    tag: "AmFest",
    weather: "72°/44°F",
    pass: "Pass #2: 8:30a Fri → 8:30a Sat · Central Station 8'2\"",
    rows: [
      { t: "9:00–10:45a", title: "Breakout Sessions", sub: "PCC North Lower Level" },
      { t: "11:00a–7:00p", title: "Friday General Session", sub: "50% off pizza @ Copper Blues w/ badge" },
      { t: "8:00p PHX", title: "Llama (Phish Tribute) · Last Exit Live", sub: "717 S Central · $10–$26 · Or Valley Bar", a: [{ l: "Tickets", h: EXTERNAL_LINKS.lastExitLive, p: true }] }
    ]
  },
  sat: {
    short: "SAT 19",
    tag: "Rally III",
    weather: "72°/45°F · Arena Surge",
    pass: "Pass #3: 7:30a Sat → 7:30a Sun · Zero Surge!",
    rows: [
      { t: "7:30a–7:00p", title: "AmFest Day 3 + Arena Surge", sub: "2 basketball games + protest · Slip out 6:15p if rally is out of downtown" },
      { t: "8:00–11:59p", title: "Fuentes Rally III · NAVY SUIT + RED TIE", sub: "Watch Gmail + Apple Wallet · Gov ID · Pockets only" },
      { t: "12:00–2:00a", title: "Cornish Pasty Co (Till 2 AM)", sub: "7 W Monroe · 3 min walk from garage" }
    ]
  },
  sun: {
    short: "SUN 20",
    tag: "Close",
    weather: "74°/48°F",
    pass: "Pass #4: 7:30a Sun → 7:30a Mon · Exit by Noon",
    rows: [
      { t: "8:00a–12:00p", title: "AmFest Closing Session", sub: "Exit promptly at Noon (1p Nutcracker traffic)" },
      { t: "Evening", title: "Prep F-150 for 8:30a Return", sub: "Check wipers (LA Mon rain) · 36g needs zero PHX gas" }
    ]
  },
  mon: {
    short: "MON 21",
    tag: "Home",
    weather: "AZ 74° · LA Light Rain",
    rows: [
      { t: "8:30a PHX", title: "Roll West on I-10 (7:30a PT)", sub: "Beats 4:48p dark & LA rain", a: [{ l: "Mon Return Nav", h: EXTERNAL_LINKS.monReturnNav, p: true }] },
      { t: "10:40a PHX", title: "Love's Quartzsite ★ Fill Full", sub: "$2.849* Net · 261 mi non-stop home" },
      { t: "1:30p PT", title: "EXIT → I-210 W at Redlands", sub: "Skips WB I-10 Tippecanoe 1-lane closure" },
      { t: "~3:00p PT", title: "Home in Studio City", sub: "Zero CA return gas!" }
    ]
  }
};

const SUIT_SHOPS = [
  {
    priority: "1ST · I-10 EX 59 (1.1m)",
    tone: "amber",
    name: "King Fashion · Ontario",
    price: "$139+",
    sub: "M–F 11a–8p (some 10a) · Bundles $199 · Call for while-u-wait hem",
    tel: "+13237474157",
    telFmt: "(323) 747-4157",
    nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving"
  },
  {
    priority: "BACKUP · ONTARIO MILLS",
    tone: "",
    name: "Suit Emporium",
    price: "$199+",
    sub: "M–Sat 10a–8p · In-house tailor · 0.4m from King Fashion",
    tel: "+19094837848",
    telFmt: "(909) 483-7848",
    nav: "https://www.google.com/maps/dir/?api=1&destination=1+Mills+Cir+Suite+112,+Ontario,+CA+91764&travelmode=driving"
  },
  {
    priority: "THU · 4.8m E OF SONESTA",
    tone: "",
    name: "Nick's · Scottsdale Sq",
    price: "$260–500",
    sub: "M–Thu 10a–8p · Off-the-rack · Confirm Fri pickup (~$50 rush fee)",
    tel: "+14809707610",
    telFmt: "(480) 970-7610",
    nav: "https://www.google.com/maps/dir/?api=1&destination=7014+E+Camelback+Rd,+Scottsdale,+AZ+85251&travelmode=driving"
  },
  {
    priority: "SAME-DAY HEMS · PHX",
    tone: "pine",
    name: "Brothers Tailors",
    price: "SAME-DAY",
    sub: "M–F 10a–5p · Sat 10a–3:30p · Simple hems & waist",
    tel: "+16024947736",
    telFmt: "(602) 494-7736",
    nav: "https://www.google.com/maps/dir/?api=1&destination=13843+N+Tatum+Blvd+%2321,+Phoenix,+AZ+85032&travelmode=driving"
  }
];

const PACK_ITEMS = [
  ["docs", "Docs & Event Bag", ["Photo ID", "Cards", "Reg + Ins", "Sonesta Conf", "AmFest PDF", "Rally Tix", "Printed QR Pass", "Clear Bag ≤12×6×12"]],
  ["dryer", "Dryer Clothes", ["Black Pants", "Navy Pants", "4–5 Black Tees", "1–2 Button-Ups", "6 Underwear & Socks", "Hoodie/Jacket", "Laundry Bag"]],
  ["dress", "Dress & Fitting", ["Black Jacket", "Navy Jacket", "Dress Shoes", "Belt", "2–3 Ties (Red for Sat)", "Test Black Match"]],
  ["buy", "Buy Separately", ["2 White Dress Shirts", "2 Dark Dress Socks", "Optional Suit ≤$500"]],
  ["health", "Health & Toiletries", ["Toothbrush/Paste", "Deodorant", "Hair/Face/Razor", "Sunscreen", "Meds (Orig Bottles)", "Inhaler"]],
  ["oil", "Truck, Wash & Oil", ["Charger + Mount", "Water + Snacks", "Tire Gauge + Rag", "Trash Bag", "Sud's Up Wash", "5W-20 Oil", "Fuse #27"]],
  ["tires", "Coachella Reminder", ["Reminders → Custom", "45-761 Dillon Rd", "Arriving ON", "Cold Door PSI"]],
  ["door", "At the Door", ["Empty Dryer", "Both Pants + Jackets", "Keys / Wallet / Meds / Inhaler", "Offline Passes Open"]]
];

// =============================================================================
// STATE & HELPERS
// =============================================================================
const state = {
  view: "overview",
  routeMode: "direct",
  activeDay: detectTodayKey(),
  fuelPayment: "loves_connect_pp",
  fuelTank: 36,
  fuelMpg: 14,
  mapMounted: false,
  leafletMap: null
};

function detectTodayKey() {
  const iso = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  return ({ "2026-12-16": "wed", "2026-12-17": "thu", "2026-12-18": "fri", "2026-12-19": "sat", "2026-12-20": "sun", "2026-12-21": "mon" })[iso] || "wed";
}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function loadJson(k) { try { return JSON.parse(localStorage.getItem(k) || "{}"); } catch { return {}; } }
function saveJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("cp-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
}

// =============================================================================
// CLOCKS, THEME & NAV
// =============================================================================
function updateClocks() {
  const now = new Date();
  const fmt = (tz) => now.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true });
  const pt = fmt("America/Los_Angeles");
  const phx = fmt("America/Phoenix");
  document.querySelectorAll("[data-clock-pt]").forEach((el) => { el.textContent = pt; });
  document.querySelectorAll("[data-clock-phx]").forEach((el) => { el.textContent = phx; });
}

function initTheme() {
  if (localStorage.getItem(THEME_STORAGE_KEY) === "sun") document.documentElement.setAttribute("data-theme", "sun");
  syncThemeBtn();
}

function syncThemeBtn() {
  const sun = document.documentElement.getAttribute("data-theme") === "sun";
  const btn = document.getElementById("btn-theme");
  if (btn) btn.textContent = sun ? "🌙 Dark" : "☀️ Sun";
}

function toggleTheme() {
  const sun = document.documentElement.getAttribute("data-theme") === "sun";
  if (sun) {
    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
  } else {
    document.documentElement.setAttribute("data-theme", "sun");
    localStorage.setItem(THEME_STORAGE_KEY, "sun");
  }
  syncThemeBtn();
}

function setView(v) {
  state.view = v;
  document.querySelectorAll(".view-pane").forEach((p) => p.classList.toggle("active", p.id === `view-${v}`));
  document.querySelectorAll("[data-nav]").forEach((b) => b.classList.toggle("active", b.dataset.nav === v));
  window.scrollTo({ top: 0, behavior: "instant" });
  if (v === "gas") {
    if (!state.mapMounted) initMap();
    else if (state.leafletMap) setTimeout(() => state.leafletMap.invalidateSize({ pan: false }), 120);
  }
}

// =============================================================================
// RENDERERS
// =============================================================================
function renderOverview() {
  const r = LAUNCH_ROUTES[state.routeMode] || LAUNCH_ROUTES.direct;
  const sw = document.getElementById("route-switcher");
  if (sw) {
    sw.innerHTML = Object.entries(LAUNCH_ROUTES).map(([id, item]) => `
      <button type="button" class="route-opt ${state.routeMode === id ? "active" : ""}" data-route-opt="${id}">
        <strong>${esc(item.label)}</strong>
        <span>${esc(item.sub)}</span>
      </button>
    `).join("");
    sw.querySelectorAll("[data-route-opt]").forEach((b) => b.addEventListener("click", () => {
      state.routeMode = b.dataset.routeOpt;
      renderOverview();
    }));
  }

  const cta = document.getElementById("hero-launch-cta");
  if (cta) { cta.href = r.href; cta.textContent = r.cta; }

  const doneMap = loadJson(STOPS_STORAGE_KEY);
  const doneCount = CORRIDOR_STOPS.filter((s) => doneMap[s.id]).length;
  const badge = document.getElementById("corridor-progress-badge");
  if (badge) badge.textContent = `${doneCount} / ${CORRIDOR_STOPS.length}`;

  const list = document.getElementById("corridor-list");
  if (list) {
    list.innerHTML = CORRIDOR_STOPS.map((s) => {
      const done = Boolean(doneMap[s.id]);
      return `
        <article class="stop-row ${s.rowCls} ${done ? "is-done" : ""}">
          <button type="button" class="stop-check" data-stop-toggle="${s.id}" aria-pressed="${done}">
            <span class="sc-mi">${done ? "✓" : esc(s.mi)}</span>
            <span class="sc-lbl">${done ? "DONE" : esc(s.lbl)}</span>
          </button>
          <div class="stop-main">
            <div class="stop-head">
              <span class="stop-name">${esc(s.name)}</span>
              <span class="pill-badge ${s.badgeCls}">${esc(s.badge)}</span>
            </div>
            <p class="stop-desc">${esc(s.sub)}</p>
          </div>
          <div class="stop-btns">
            ${s.tel ? `<a class="btn btn-sm btn-pine" href="tel:${s.tel}">Call</a>` : ""}
            <a class="btn btn-sm" href="${s.nav}" target="_blank" rel="noopener">Nav</a>
          </div>
        </article>
      `;
    }).join("");
    list.querySelectorAll("[data-stop-toggle]").forEach((btn) => btn.addEventListener("click", () => {
      const cur = loadJson(STOPS_STORAGE_KEY);
      cur[btn.dataset.stopToggle] = !cur[btn.dataset.stopToggle];
      saveJson(STOPS_STORAGE_KEY, cur);
      renderOverview();
    }));
  }
}

function renderGas() {
  const scen = computeFuelScenario({
    route: state.routeMode === "scenic" ? "Scenic_B1_US60" : "Direct_I10",
    tank: state.fuelTank,
    mpg: state.fuelMpg,
    hotelCost: 561.28,
    paymentId: state.fuelPayment
  });

  const controls = document.getElementById("gas-controls");
  if (controls) {
    controls.innerHTML = `
      <div class="seg-group">
        <button type="button" class="seg-btn ${state.fuelPayment === "loves_connect_pp" ? "active-pine" : ""}" data-gas-k="fuelPayment" data-gas-v="loves_connect_pp">Love's -10¢ + PP 5%</button>
        <button type="button" class="seg-btn ${state.fuelPayment === "sticker" ? "active" : ""}" data-gas-k="fuelPayment" data-gas-v="sticker">Sticker</button>
      </div>
      <div class="seg-group">
        <button type="button" class="seg-btn ${state.fuelTank === 36 ? "active" : ""}" data-gas-k="fuelTank" data-gas-v="36">36g</button>
        <button type="button" class="seg-btn ${state.fuelTank === 26 ? "active" : ""}" data-gas-k="fuelTank" data-gas-v="26">26g</button>
      </div>
      <div class="seg-group">
        <button type="button" class="seg-btn ${state.fuelMpg === 14 ? "active" : ""}" data-gas-k="fuelMpg" data-gas-v="14">14</button>
        <button type="button" class="seg-btn ${state.fuelMpg === 13 ? "active" : ""}" data-gas-k="fuelMpg" data-gas-v="13">13</button>
        <button type="button" class="seg-btn ${state.fuelMpg === 12 ? "active" : ""}" data-gas-k="fuelMpg" data-gas-v="12">12 MPG</button>
      </div>
    `;
    controls.querySelectorAll("[data-gas-k]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.gasK;
      state[k] = (k === "fuelTank" || k === "fuelMpg") ? Number(b.dataset.gasV) : b.dataset.gasV;
      renderGas();
    }));
  }

  const qEff = getEffectiveStationPrice(STATIONS.find((s) => s.id === "loves_quartzsite"), state.fuelPayment);
  const kpis = document.getElementById("gas-kpis");
  if (kpis) {
    kpis.innerHTML = `
      <div class="kpi-box"><div class="kpi-k">Net Fuel</div><div class="kpi-v pine mono">$${scen.netFuel.toFixed(0)}</div></div>
      <div class="kpi-box"><div class="kpi-k">Quartzsite</div><div class="kpi-v amber mono">$${qEff.toFixed(3)}</div></div>
      <div class="kpi-box"><div class="kpi-k">Saved vs LA</div><div class="kpi-v pine mono">+$${scen.savedVsNaive.toFixed(0)}</div></div>
    `;
  }

  const ids = ["costco_burbank", "loves_coachella", "costco_palmdesert", "loves_quartzsite", "pilot_quartzsite_e15"];
  const priceList = document.getElementById("gas-price-list");
  if (priceList) {
    priceList.innerHTML = ids.map((id) => {
      const s = STATIONS.find((x) => x.id === id);
      if (!s) return "";
      const eff = getEffectiveStationPrice(s, state.fuelPayment);
      const disc = !s.isE15Excluded && eff < s.price - 0.001;
      return `
        <div class="price-row ${s.isCrown ? "crown" : s.isE15Excluded ? "e15" : ""}">
          <div>
            <div class="pr-name">${esc(s.shortName)}</div>
            <div class="pr-sub">${esc(s.hours)} · ${esc(s.role)}</div>
          </div>
          <div class="pr-val">
            ${disc ? `<span class="pr-strike">$${s.price.toFixed(3)}</span>` : ""}
            <span class="pr-num" style="color:${s.isE15Excluded ? "var(--crimson)" : s.isCrown ? "var(--pine)" : "var(--ink)"}">${s.isE15Excluded ? "⛔ E15" : `$${eff.toFixed(3)}`}</span>
          </div>
        </div>
      `;
    }).join("");
  }
}

function initMap() {
  const el = document.getElementById("cp-map");
  if (!el || typeof window.L === "undefined") return;
  state.mapMounted = true;
  const L = window.L;
  const map = L.map(el, { scrollWheelZoom: true, zoomControl: true }).setView([33.76, -115.20], 6);
  state.leafletMap = map;

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
    attribution: "&copy; Esri",
    maxZoom: 18
  }).addTo(map);

  L.polyline(ROUTES.outbound_scenic_us60, { color: "#D44D2E", weight: 4, opacity: 0.9 }).addTo(map);
  L.polyline(ROUTES.return_i210_bypass, { color: "#2E9B76", weight: 3, opacity: 0.85 }).addTo(map);
  L.polyline(ROUTES.i10_escape_hatch, { color: "#E59A3C", weight: 2.5, dashArray: "6 6", opacity: 0.85 }).addTo(map);
  L.polyline(ROUTES.box_canyon_closed, { color: "#D94848", weight: 4, dashArray: "4 5", opacity: 0.9 }).addTo(map);

  const pin = (txt, cls = "") => L.divIcon({
    className: "",
    html: `<div class="cp-pin ${cls}">${txt}</div>`,
    iconSize: cls === "gold" ? [32, 32] : [26, 26],
    iconAnchor: cls === "gold" ? [16, 16] : [13, 13]
  });

  MAP_CORE_STOPS.forEach((s) => L.marker([s.lat, s.lon], { icon: pin(s.num, s.cls) }).bindPopup(`<strong>${s.t}</strong>`).addTo(map));
  MAP_EXTRAS.parking.forEach((p) => L.marker([p.lat, p.lon], { icon: pin(p.num, p.cls) }).bindPopup(`<strong>${p.t}</strong>`).addTo(map));

  document.querySelectorAll("[data-map-view]").forEach((btn) => btn.addEventListener("click", () => {
    document.querySelectorAll("[data-map-view]").forEach((b) => b.classList.toggle("active", b === btn));
    const v = btn.dataset.mapView;
    if (v === "full") map.flyTo([33.76, -115.20], 6, { duration: 0.5 });
    if (v === "la") map.flyTo([34.12, -117.95], 9, { duration: 0.5 });
    if (v === "border") map.flyTo([33.66, -114.95], 8, { duration: 0.5 });
    if (v === "phx") map.flyTo([33.48, -112.02], 11, { duration: 0.5 });
  }));
}

function renderSchedule() {
  const keys = ["wed", "thu", "fri", "sat", "sun", "mon"];
  const rail = document.getElementById("day-rail");
  if (rail) {
    rail.innerHTML = keys.map((k) => `
      <button type="button" class="day-pill ${state.activeDay === k ? "active" : ""}" data-day-key="${k}">
        <div class="dp-k">${GLANCE_DAYS[k].short}</div>
        <div class="dp-v">${GLANCE_DAYS[k].tag}</div>
      </button>
    `).join("");
    rail.querySelectorAll("[data-day-key]").forEach((b) => b.addEventListener("click", () => {
      state.activeDay = b.dataset.dayKey;
      renderSchedule();
    }));
  }

  const d = GLANCE_DAYS[state.activeDay] || GLANCE_DAYS.wed;
  const stage = document.getElementById("day-stage");
  if (!stage) return;

  stage.innerHTML = `
    <div class="day-banner">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <h2>${esc(d.short)} · ${esc(d.tag)}</h2>
        ${d.pass ? `<span class="pill-badge pine">🅿️ ${esc(d.pass)}</span>` : ""}
      </div>
      <span class="pill-badge amber">${esc(d.weather)}</span>
    </div>
    <div class="sched-list">
      ${d.rows.map((r) => `
        <article class="sched-item">
          <div class="sched-time">${esc(r.t)}</div>
          <div class="sched-body">
            <div>
              <div class="sched-title">${esc(r.title)}</div>
              <div class="sched-desc">${esc(r.sub)}</div>
            </div>
            ${r.a ? `<div class="sched-acts">${r.a.map((x) => `<a class="btn btn-sm ${x.p ? "btn-primary" : ""}" href="${x.h}" ${x.h.startsWith("http") ? 'target="_blank" rel="noopener"' : ""}>${esc(x.l)}</a>`).join("")}</div>` : ""}
          </div>
        </article>
      `).join("")}
    </div>
  `;
}

function renderSuits() {
  const g = document.getElementById("suit-grid");
  if (!g) return;
  g.innerHTML = SUIT_SHOPS.map((s) => `
    <article class="info-card ${s.tone}">
      <div>
        <div class="ic-head">
          <div>
            <span class="pill-badge ${s.tone === "amber" ? "amber" : s.tone === "pine" ? "pine" : ""}">${esc(s.priority)}</span>
            <h3 class="ic-title">${esc(s.name)}</h3>
          </div>
          <div class="ic-pv mono">${esc(s.price)}</div>
        </div>
        <p class="ic-meta">${esc(s.sub)}</p>
      </div>
      <div class="ic-foot">
        <a class="btn btn-sm btn-pine" href="tel:${s.tel}">📞 ${esc(s.telFmt)}</a>
        <a class="btn btn-sm" href="${s.nav}" target="_blank" rel="noopener">Nav</a>
      </div>
    </article>
  `).join("");
}

function renderPack() {
  const checks = loadJson(CHECKLIST_STORAGE_KEY);
  const done = PACK_ITEMS.filter((c) => checks[c[0]]).length;
  const pct = Math.round((done / PACK_ITEMS.length) * 100);
  const b = document.getElementById("pack-progress-badge");
  const f = document.getElementById("pack-progress-fill");
  if (b) b.textContent = `${done} / ${PACK_ITEMS.length}`;
  if (f) f.style.width = `${pct}%`;

  const list = document.getElementById("pack-list");
  if (!list) return;
  list.innerHTML = PACK_ITEMS.map(([id, title, tags]) => {
    const isDone = Boolean(checks[id]);
    return `
      <label class="pack-card ${isDone ? "done" : ""}">
        <input type="checkbox" data-pack-id="${id}" ${isDone ? "checked" : ""} />
        <div>
          <div class="pack-title">${esc(title)}</div>
          <div class="tag-row">${tags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join("")}</div>
        </div>
      </label>
    `;
  }).join("");

  list.querySelectorAll("[data-pack-id]").forEach((inp) => inp.addEventListener("change", () => {
    const cur = loadJson(CHECKLIST_STORAGE_KEY);
    cur[inp.dataset.packId] = inp.checked;
    saveJson(CHECKLIST_STORAGE_KEY, cur);
    renderPack();
    if (inp.dataset.packId === "oil" && inp.checked) showToast("Oil ✓ synced to 3D dash");
  }));
}

function boot() {
  initTheme();
  updateClocks();
  setInterval(updateClocks, 1000);

  document.getElementById("btn-theme")?.addEventListener("click", toggleTheme);
  document.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.nav)));

  document.getElementById("btn-copy-loves-addr")?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText("45-761 Dillon Rd, Coachella, CA 92236"); showToast("Address copied"); }
    catch { showToast("45-761 Dillon Rd, Coachella, CA 92236"); }
  });

  document.getElementById("btn-reset-pack")?.addEventListener("click", () => { saveJson(CHECKLIST_STORAGE_KEY, {}); renderPack(); });
  document.getElementById("btn-reset-stops")?.addEventListener("click", () => { saveJson(STOPS_STORAGE_KEY, {}); renderOverview(); });

  renderOverview();
  renderGas();
  renderSchedule();
  renderSuits();
  renderPack();
}

boot();

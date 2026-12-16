// =============================================================================
// DESERT RUN · CO-PILOT — Glanceable Mobile/Desktop Trip Overview Controller
// Imports single source of truth from ./trip-data.js · Zero PII
// =============================================================================

import {
  ROUTES,
  STATIONS,
  DAYS,
  CHECKS,
  EXTERNAL_LINKS,
  MAP_CORE_STOPS,
  MAP_EXTRAS,
  getEffectiveStationPrice,
  computeFuelScenario
} from "./trip-data.js";

const CHECKLIST_STORAGE_KEY = "desert_run_checks_v3"; // Shared with 3D Game!
const STOPS_STORAGE_KEY = "desert_run_stops_v1";
const THEME_STORAGE_KEY = "desert_run_copilot_theme";

// =============================================================================
// CORRIDOR WAYPOINTS (Glanceable & Checkable Drive Progression)
// =============================================================================
const CORRIDOR_STOPS = [
  {
    id: "sudsup",
    mi: "MI 4",
    lbl: "WASH",
    name: "Sud's Up Express Car Wash",
    badge: "REQUIRED",
    badgeCls: "terra",
    rowCls: "is-required",
    desc: "7157 Sepulveda Blvd, Van Nuys (7a–8p) · Wash, trash out, free vacuum & level-ground 5W-20 oil check (25–35 min).",
    nav: EXTERNAL_LINKS.sudsUpNav
  },
  {
    id: "burbank",
    mi: "MI 8",
    lbl: "OPT",
    name: "Costco #677 Burbank",
    badge: "OPTIONAL · $4.839",
    badgeCls: "",
    rowCls: "",
    desc: "1051 W Burbank Blvd (5:30a–10p) · Optional fuel-only splash (~11–12g) if gauge calls for it — not the tire stop.",
    nav: "https://www.google.com/maps/dir/?api=1&destination=1051+W+Burbank+Blvd,+Burbank,+CA+91506&travelmode=driving"
  },
  {
    id: "ontario_suit",
    mi: "MI 55",
    lbl: "SUIT",
    name: "Men's Suits King Fashion (Ontario)",
    badge: "CALL FIRST · ≤$500",
    badgeCls: "amber",
    rowCls: "",
    desc: "~1.1 mi off I-10 Ex 59 · M–F 11a–8p (some 10a) · Call BEFORE exiting to confirm navy/charcoal stock + while-you-wait hem.",
    tel: "+13237474157",
    telLabel: "(323) 747-4157",
    nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving"
  },
  {
    id: "coachella",
    mi: "MI 143",
    lbl: "TIRES",
    name: "Love's #207 Coachella",
    badge: "FUEL $3.989* + TIRES",
    badgeCls: "pine",
    rowCls: "",
    desc: "45-761 Dillon Rd · I-10 Exit 146 (24/7) · Fuel, food, restroom & tire PSI (cold door-placard PSI — don't bleed warm tires!).",
    nav: EXTERNAL_LINKS.lovesCoachellaNav
  },
  {
    id: "quartzsite",
    mi: "MI 257",
    lbl: "★ AZ",
    name: "Love's #286 Quartzsite ★",
    badge: "FILL FULL · $2.849*",
    badgeCls: "amber",
    rowCls: "is-crown",
    desc: "I-10 Exit 17 Pure Reg 87 (SKIP Pilot [E15]!). Fill 100% FULL & check live ETA: US-60 Wickenburg if timing fits, else stay on I-10.",
    nav: "https://www.google.com/maps/dir/?api=1&destination=760+S+Quartzsite+Ave,+Quartzsite,+AZ+85346&travelmode=driving"
  },
  {
    id: "wickenburg",
    mi: "MI 350",
    lbl: "OPT",
    name: "Historic Wickenburg (US-60)",
    badge: "OPTIONAL SCENIC",
    badgeCls: "",
    rowCls: "",
    desc: "+19.8 mi / ~40 min vs I-10. Skip if chasing Wed badge and scenic ETA is past 6:00 PM Phoenix. Coffee only — no gas here.",
    nav: "https://www.google.com/maps/dir/?api=1&destination=Wickenburg,+AZ+85390&travelmode=driving"
  },
  {
    id: "phoenix",
    mi: "MI 406",
    lbl: "PHX",
    name: "Sonesta Select / PCC North",
    badge: "BOOKED ✓",
    badgeCls: "pine",
    rowCls: "",
    desc: "Wed badge bonus ends 7 PM PHX (separate Wed parking). Otherwise check right into Sonesta (4 PM check-in) & grab badge Thu 9:45 AM.",
    nav: EXTERNAL_LINKS.sonestaNav
  }
];

const LAUNCH_ROUTES = {
  direct: {
    label: "Direct I-10",
    sub: "Wash → Coachella → Quartzsite",
    cta: "🚀 Launch Direct I-10 in Google Maps ↗",
    href: EXTERNAL_LINKS.wedDirectNav
  },
  suit: {
    label: "I-10 + Ontario Suit",
    sub: "Adds King Fashion Ex 59",
    cta: "👔 Launch I-10 + Ontario Suit in Maps ↗",
    href: EXTERNAL_LINKS.wedKingSuitNav
  },
  scenic: {
    label: "Scenic US-60",
    sub: "Adds Salome & Wickenburg",
    cta: "🌵 Launch Scenic US-60 in Maps ↗",
    href: EXTERNAL_LINKS.wedScenicNav
  }
};

const SUIT_SHOPS = [
  {
    priority: "1ST ON-ROUTE · ~1.1 MI OFF I-10 EX 59",
    tone: "amber",
    name: "Men's Suits King Fashion",
    price: "$139+",
    priceSub: "Bundles $199.99+",
    address: "4323 Mills Cir #103, Ontario, CA 91764",
    hours: "M–F 11:00 AM–8:00 PM (some listings 10 AM)",
    note: "Call BEFORE exiting I-10 to confirm navy/charcoal stock in your size, ≤$500 price, and a while-you-wait trouser hem (or plan Brothers Tailors in Phoenix).",
    tel: "+13237474157",
    telFmt: "(323) 747-4157",
    nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving",
    web: EXTERNAL_LINKS.kingFashion
  },
  {
    priority: "NEARBY BACKUP · SAME ONTARIO MILLS LOOP",
    tone: "",
    name: "Suit Emporium (Ontario Mills)",
    price: "$199.99+",
    priceSub: "In-house tailor",
    address: "1 Mills Cir #112, Ontario, CA 91764",
    hours: "M–Sat 10:00 AM–8:00/9:00 PM · Sun 11a–7p",
    note: "0.4 mi from King Fashion if fit or price misses. Call ahead to confirm ≤$500 matching navy/charcoal & while-you-wait hem.",
    tel: "+19094837848",
    telFmt: "(909) 483-7848",
    nav: "https://www.google.com/maps/dir/?api=1&destination=1+Mills+Cir+Suite+112,+Ontario,+CA+91764&travelmode=driving",
    web: EXTERNAL_LINKS.suitEmporium
  },
  {
    priority: "THU PHOENIX OPTION · 4.8 MI E OF SONESTA",
    tone: "",
    name: "Nick's Menswear (Scottsdale)",
    price: "$260–$500+",
    priceSub: "Off-the-rack only",
    address: "Scottsdale Fashion Sq · 7014 E Camelback Rd",
    hours: "M–Thu 10:00 AM–8:00 PM · Fri–Sat 10a–9p",
    note: "10–12 min straight east from Sonesta! Skip $1k+ custom. Heads-up: standard alterations take ~1 wk; expedited/next-day depends on capacity & can add ~$50+ rush fee.",
    tel: "+14809707610",
    telFmt: "(480) 970-7610",
    nav: "https://www.google.com/maps/dir/?api=1&destination=7014+E+Camelback+Rd,+Scottsdale,+AZ+85251&travelmode=driving",
    web: EXTERNAL_LINKS.nicksMenswear
  },
  {
    priority: "SAME-DAY HEM TAILOR · PHOENIX",
    tone: "pine",
    name: "Brothers Tailors & Clothing",
    price: "SAME-DAY",
    priceSub: "Hems & waist",
    address: "13843 N Tatum Blvd #21, Phoenix, AZ 85032",
    hours: "M–F 10:00 AM–5:00 PM · Sat 10a–3:30p",
    note: "Ideal if you buy an unhemmed suit in Ontario OR only need your existing black trousers adjusted. Call ahead for same-day workload (no same-day jacket rebuilds).",
    tel: "+16024947736",
    telFmt: "(602) 494-7736",
    nav: "https://www.google.com/maps/dir/?api=1&destination=13843+N+Tatum+Blvd+%2321,+Phoenix,+AZ+85032&travelmode=driving",
    web: EXTERNAL_LINKS.brothersTailors
  }
];

const PACK_TAGS = {
  docs: ["Photo ID", "Cards", "Truck Reg + Ins", "Sonesta Conf", "AmFest PDF", "Rally Ticket", "Printed Garage QR", "Clear Bag ≤12×6×12"],
  dryer: ["Black Pants", "Navy Pants", "4–5 Black Tees", "1–2 Button-Ups", "6 Underwear & Socks", "Hoodie/Jacket", "Laundry Bag"],
  dress: ["Black Jacket", "Navy Jacket", "Dress Shoes (for fitting!)", "Belt", "2–3 Ties (Red for Sat)", "Daylight Black Match"],
  buy: ["2 White Dress Shirts", "2 Dark Dress Socks", "Optional Suit ≤$500"],
  health: ["Toothbrush/Paste", "Deodorant", "Hair/Face/Razor", "Sunscreen", "Meds (Orig. Bottles)", "Inhaler"],
  oil: ["Car Charger + Mount", "Water + Snacks", "Tire Gauge + Rag", "Sud's Up Wash/Vac", "5W-20 Oil Check", "Fuse #27"],
  tires: ["Reminders → Custom", "45-761 Dillon Rd", "Arriving Trigger ON", "Door-Placard Cold PSI"],
  door: ["Empty Dryer", "Both Pants + Jackets", "Keys/Wallet/Meds/Inhaler", "Offline Passes Open"]
};

const PASS_BY_DAY = {
  thu: "BOOKED Garage Pass #1 Active: Thu 9:30 AM → Fri 9:30 AM (Central Station 8'2\")",
  fri: "BOOKED Garage Pass #2 Active: Fri 8:30 AM → Sat 8:30 AM (Central Station 8'2\")",
  sat: "BOOKED Garage Pass #3 Active: Sat 7:30 AM → Sun 7:30 AM (Covers Rally III — Zero Surge!)",
  sun: "BOOKED Garage Pass #4 Active: Sun 7:30 AM → Mon 7:30 AM (Exit by Noon to beat Nutcracker)"
};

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
  const map = {
    "2026-12-16": "wed",
    "2026-12-17": "thu",
    "2026-12-18": "fri",
    "2026-12-19": "sat",
    "2026-12-20": "sun",
    "2026-12-21": "mon"
  };
  return map[iso] || "wed";
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || "{}"); }
  catch { return {}; }
}

function saveJson(key, obj) {
  try { localStorage.setItem(key, JSON.stringify(obj)); } catch {}
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("cp-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

// =============================================================================
// LIVE DUAL-TIMEZONE CLOCKS (LA PT & PHX MST)
// =============================================================================
function updateClocks() {
  const now = new Date();
  const fmt = (tz) =>
    now.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true });
  const pt = fmt("America/Los_Angeles");
  const phx = fmt("America/Phoenix");
  document.querySelectorAll("[data-clock-pt]").forEach((el) => { el.textContent = pt; });
  document.querySelectorAll("[data-clock-phx]").forEach((el) => { el.textContent = phx; });
}

// =============================================================================
// THEME TOGGLE (Obsidian Cab Dark ↔ Desert Paper Sun Mode)
// =============================================================================
function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "sun") document.documentElement.setAttribute("data-theme", "sun");
  syncThemeButton();
}

function syncThemeButton() {
  const isSun = document.documentElement.getAttribute("data-theme") === "sun";
  const btn = document.getElementById("btn-theme");
  if (btn) btn.textContent = isSun ? "🌙 Cab Dark" : "☀️ Sun Mode";
}

function toggleTheme() {
  const isSun = document.documentElement.getAttribute("data-theme") === "sun";
  if (isSun) {
    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    showToast("Obsidian Cab Dark Mode");
  } else {
    document.documentElement.setAttribute("data-theme", "sun");
    localStorage.setItem(THEME_STORAGE_KEY, "sun");
    showToast("High-Contrast Desert Sun Mode");
  }
  syncThemeButton();
}

// =============================================================================
// VIEW SWITCHER
// =============================================================================
function setView(viewId) {
  state.view = viewId;
  document.querySelectorAll(".view-pane").forEach((p) => {
    p.classList.toggle("active", p.id === `view-${viewId}`);
  });
  document.querySelectorAll("[data-nav]").forEach((b) => {
    b.classList.toggle("active", b.dataset.nav === viewId);
  });
  window.scrollTo({ top: 0, behavior: "instant" });

  if (viewId === "gas") {
    if (!state.mapMounted) {
      initMap();
    } else if (state.leafletMap) {
      setTimeout(() => state.leafletMap.invalidateSize({ pan: false }), 120);
    }
  }
}

// =============================================================================
// RENDER: OVERVIEW (Hero + Route Toggle + 4 Glance Cards + Checkable Corridor)
// =============================================================================
function renderOverview() {
  const r = LAUNCH_ROUTES[state.routeMode] || LAUNCH_ROUTES.direct;
  const switcher = document.getElementById("route-switcher");
  if (switcher) {
    switcher.innerHTML = Object.entries(LAUNCH_ROUTES).map(([id, item]) => `
      <button type="button" class="route-opt ${state.routeMode === id ? "active" : ""}" data-route-opt="${id}">
        <strong>${escapeHtml(item.label)}</strong>
        <span>${escapeHtml(item.sub)}</span>
      </button>
    `).join("");
    switcher.querySelectorAll("[data-route-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.routeMode = btn.dataset.routeOpt;
        renderOverview();
      });
    });
  }

  const cta = document.getElementById("hero-launch-cta");
  if (cta) {
    cta.href = r.href;
    cta.textContent = r.cta;
  }

  // Corridor Progress Tracker
  const doneMap = loadJson(STOPS_STORAGE_KEY);
  const doneCount = CORRIDOR_STOPS.filter((s) => doneMap[s.id]).length;
  const badge = document.getElementById("corridor-progress-badge");
  if (badge) badge.textContent = `${doneCount} / ${CORRIDOR_STOPS.length} STOPS PASSED`;

  const list = document.getElementById("corridor-list");
  if (list) {
    list.innerHTML = CORRIDOR_STOPS.map((s) => {
      const done = Boolean(doneMap[s.id]);
      return `
        <article class="stop-row ${s.rowCls} ${done ? "is-done" : ""}">
          <button type="button" class="stop-check" data-stop-toggle="${s.id}" title="Mark stop complete" aria-pressed="${done}">
            <span class="sc-mi">${done ? "✓" : escapeHtml(s.mi)}</span>
            <span class="sc-lbl">${done ? "DONE" : escapeHtml(s.lbl)}</span>
          </button>
          <div class="stop-main">
            <div class="stop-head">
              <span class="stop-name">${escapeHtml(s.name)}</span>
              <span class="pill-badge ${s.badgeCls}">${escapeHtml(s.badge)}</span>
            </div>
            <p class="stop-desc">${escapeHtml(s.desc)}</p>
          </div>
          <div class="stop-btns">
            ${s.tel ? `<a class="btn btn-sm btn-pine" href="tel:${s.tel}">📞 Call</a>` : ""}
            <a class="btn btn-sm" href="${s.nav}" target="_blank" rel="noopener">🗺️ Nav</a>
          </div>
        </article>
      `;
    }).join("");

    list.querySelectorAll("[data-stop-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cur = loadJson(STOPS_STORAGE_KEY);
        cur[btn.dataset.stopToggle] = !cur[btn.dataset.stopToggle];
        saveJson(STOPS_STORAGE_KEY, cur);
        renderOverview();
      });
    });
  }
}

// =============================================================================
// RENDER: GAS & MAP
// =============================================================================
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
      <div class="seg-group" role="group" aria-label="Fuel Payment Stack">
        <button type="button" class="seg-btn ${state.fuelPayment === "loves_connect_pp" ? "active-pine" : ""}" data-gas-k="fuelPayment" data-gas-v="loves_connect_pp">Love's -10¢ + PayPal 5%</button>
        <button type="button" class="seg-btn ${state.fuelPayment === "sticker" ? "active" : ""}" data-gas-k="fuelPayment" data-gas-v="sticker">Sticker Price</button>
      </div>
      <div class="seg-group" role="group" aria-label="Tank Capacity">
        <button type="button" class="seg-btn ${state.fuelTank === 36 ? "active" : ""}" data-gas-k="fuelTank" data-gas-v="36">36 Gal</button>
        <button type="button" class="seg-btn ${state.fuelTank === 26 ? "active" : ""}" data-gas-k="fuelTank" data-gas-v="26">26 Gal</button>
      </div>
      <div class="seg-group" role="group" aria-label="Highway MPG">
        <button type="button" class="seg-btn ${state.fuelMpg === 14 ? "active" : ""}" data-gas-k="fuelMpg" data-gas-v="14">14 MPG</button>
        <button type="button" class="seg-btn ${state.fuelMpg === 13 ? "active" : ""}" data-gas-k="fuelMpg" data-gas-v="13">13 MPG</button>
        <button type="button" class="seg-btn ${state.fuelMpg === 12 ? "active" : ""}" data-gas-k="fuelMpg" data-gas-v="12">12 MPG</button>
      </div>
    `;
    controls.querySelectorAll("[data-gas-k]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.gasK;
        const v = btn.dataset.gasV;
        state[k] = (k === "fuelTank" || k === "fuelMpg") ? Number(v) : v;
        renderGas();
      });
    });
  }

  const qStation = STATIONS.find((s) => s.id === "loves_quartzsite");
  const qEff = getEffectiveStationPrice(qStation, state.fuelPayment);

  const kpis = document.getElementById("gas-kpis");
  if (kpis) {
    kpis.innerHTML = `
      <div class="kpi-box">
        <div class="kpi-k">Trip Net Fuel</div>
        <div class="kpi-v pine mono">$${scen.netFuel.toFixed(2)}</div>
        <div class="kpi-s">Tank-neutral (${state.fuelTank}g @ ${state.fuelMpg} MPG)</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-k">Quartzsite Reg 87</div>
        <div class="kpi-v amber mono">$${qEff.toFixed(3)}/g</div>
        <div class="kpi-s">Fill 100% FULL both ways</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-k">Saved vs LA Fill</div>
        <div class="kpi-v pine mono">+$${scen.savedVsNaive.toFixed(2)}</div>
        <div class="kpi-s">Hotel + Park + Fuel: $${scen.totalNet.toFixed(0)}</div>
      </div>
    `;
  }

  const showIds = ["costco_burbank", "loves_coachella", "costco_palmdesert", "loves_quartzsite", "pilot_quartzsite_e15"];
  const priceList = document.getElementById("gas-price-list");
  if (priceList) {
    priceList.innerHTML = showIds.map((id) => {
      const s = STATIONS.find((x) => x.id === id);
      if (!s) return "";
      const eff = getEffectiveStationPrice(s, state.fuelPayment);
      const discounted = !s.isE15Excluded && eff < s.price - 0.001;
      const cls = s.isCrown ? "crown" : s.isE15Excluded ? "e15" : "";
      return `
        <div class="price-row ${cls}">
          <div>
            <div class="pr-name">${escapeHtml(s.name)} <span class="pill-badge ${s.isCrown ? "pine" : s.isE15Excluded ? "crimson" : ""}" style="margin-left:4px;">${escapeHtml(s.role)}</span></div>
            <div class="pr-sub">${escapeHtml(s.address)} · ${escapeHtml(s.hours)}</div>
          </div>
          <div class="pr-val">
            ${discounted ? `<span class="pr-strike">$${s.price.toFixed(3)}</span>` : ""}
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
    attribution: "&copy; Esri World Topo",
    maxZoom: 18
  }).addTo(map);

  L.polyline(ROUTES.outbound_scenic_us60, { color: "#D44D2E", weight: 4, opacity: 0.9 }).addTo(map);
  L.polyline(ROUTES.return_i210_bypass, { color: "#2E9B76", weight: 3.2, opacity: 0.85 }).addTo(map);
  L.polyline(ROUTES.i10_escape_hatch, { color: "#E59A3C", weight: 2.8, dashArray: "6 6", opacity: 0.85 }).addTo(map);
  L.polyline(ROUTES.box_canyon_closed, { color: "#D94848", weight: 4, dashArray: "4 5", opacity: 0.9 }).addTo(map);

  const pin = (txt, cls = "") =>
    L.divIcon({
      className: "",
      html: `<div class="cp-pin ${cls}">${txt}</div>`,
      iconSize: cls === "gold" ? [32, 32] : [28, 28],
      iconAnchor: cls === "gold" ? [16, 16] : [14, 14]
    });

  MAP_CORE_STOPS.forEach((s) => {
    L.marker([s.lat, s.lon], { icon: pin(s.num, s.cls) })
      .bindPopup(`<strong>${s.t}</strong><br><span style="font-size:12px;">${s.b}</span>`)
      .addTo(map);
  });

  MAP_EXTRAS.parking.forEach((p) => {
    L.marker([p.lat, p.lon], { icon: pin(p.num, p.cls) })
      .bindPopup(`<strong>${p.t}</strong><br><span style="font-size:12px;">${p.b}</span>`)
      .addTo(map);
  });

  document.querySelectorAll("[data-map-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-map-view]").forEach((b) => b.classList.toggle("active", b === btn));
      const v = btn.dataset.mapView;
      if (v === "full") map.flyTo([33.76, -115.20], 6, { duration: 0.6 });
      if (v === "la") map.flyTo([34.12, -117.95], 9, { duration: 0.6 });
      if (v === "border") map.flyTo([33.66, -114.95], 8, { duration: 0.6 });
      if (v === "phx") map.flyTo([33.48, -112.02], 11, { duration: 0.6 });
    });
  });
}

// =============================================================================
// RENDER: SCHEDULE (Wed–Mon)
// =============================================================================
function renderSchedule() {
  const keys = ["wed", "thu", "fri", "sat", "sun", "mon"];
  const rail = document.getElementById("day-rail");
  if (rail) {
    rail.innerHTML = keys.map((k) => {
      const d = DAYS[k];
      return `
        <button type="button" class="day-pill ${state.activeDay === k ? "active" : ""}" data-day-key="${k}">
          <div class="dp-k">${escapeHtml(d.shortDay)}</div>
          <div class="dp-v">${escapeHtml(d.label)}</div>
        </button>
      `;
    }).join("");
    rail.querySelectorAll("[data-day-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeDay = btn.dataset.dayKey;
        renderSchedule();
      });
    });
  }

  const d = DAYS[state.activeDay] || DAYS.wed;
  const stage = document.getElementById("day-stage");
  if (!stage) return;

  const passNote = PASS_BY_DAY[state.activeDay];
  stage.innerHTML = `
    <div class="day-banner">
      <div>
        <h2>${escapeHtml(d.title)}</h2>
        ${passNote ? `<div style="margin-top:6px;"><span class="pill-badge pine">🅿️ ${escapeHtml(passNote)}</span></div>` : ""}
      </div>
      <span class="pill-badge amber">${escapeHtml(d.weather)}</span>
    </div>
    <div class="sched-list">
      ${d.rows.map((r) => `
        <article class="sched-item">
          <div>
            <div class="sched-time">${escapeHtml(r.t)}</div>
            <div class="sched-sub">${escapeHtml(r.st)}</div>
          </div>
          <div>
            <div class="sched-title">${escapeHtml(r.title)}</div>
            <p class="sched-desc">${escapeHtml(r.desc)}</p>
            ${r.actions && r.actions.length ? `
              <div class="sched-acts">
                ${r.actions.map((a) => `
                  <a class="btn btn-sm ${a.primary ? "btn-primary" : ""}" href="${a.href}" target="_blank" rel="noopener">${escapeHtml(a.label)}</a>
                `).join("")}
              </div>
            ` : ""}
          </div>
        </article>
      `).join("")}
    </div>
  `;
}

// =============================================================================
// RENDER: SUITS & STAY
// =============================================================================
function renderSuitsAndStay() {
  const suitGrid = document.getElementById("suit-grid");
  if (!suitGrid) return;
  suitGrid.innerHTML = SUIT_SHOPS.map((s) => `
    <article class="info-card ${s.tone}">
      <div>
        <div class="ic-head">
          <div>
            <span class="pill-badge ${s.tone === "amber" ? "amber" : s.tone === "pine" ? "pine" : ""}">${escapeHtml(s.priority)}</span>
            <h3 class="ic-title">${escapeHtml(s.name)}</h3>
          </div>
          <div class="ic-price">
            <div class="ic-pv mono">${escapeHtml(s.price)}</div>
            <div class="ic-ps">${escapeHtml(s.priceSub)}</div>
          </div>
        </div>
        <p class="ic-meta">
          <strong>${escapeHtml(s.address)}</strong><br/>
          <span class="mono" style="font-size:11.5px;color:var(--amber);">${escapeHtml(s.hours)}</span><br/>
          ${escapeHtml(s.note)}
        </p>
      </div>
      <div class="ic-foot">
        <a class="btn btn-sm btn-pine" href="tel:${s.tel}">📞 ${escapeHtml(s.telFmt)}</a>
        <a class="btn btn-sm" href="${s.nav}" target="_blank" rel="noopener">🗺️ Nav</a>
        <a class="btn btn-sm" href="${s.web}" target="_blank" rel="noopener">Site ↗</a>
      </div>
    </article>
  `).join("");
}

// =============================================================================
// RENDER: PACKING CHECKLIST (Synced with 3D Game!)
// =============================================================================
function renderPack() {
  const checks = loadJson(CHECKLIST_STORAGE_KEY);
  const done = CHECKS.filter((c) => checks[c[0]]).length;
  const pct = Math.round((done / CHECKS.length) * 100);

  const badge = document.getElementById("pack-progress-badge");
  const fill = document.getElementById("pack-progress-fill");
  if (badge) badge.textContent = `${done} / ${CHECKS.length} READY (${pct}%)`;
  if (fill) fill.style.width = `${pct}%`;

  const list = document.getElementById("pack-list");
  if (!list) return;
  list.innerHTML = CHECKS.map(([id, title, desc]) => {
    const isDone = Boolean(checks[id]);
    const tags = PACK_TAGS[id] || [];
    return `
      <label class="pack-card ${isDone ? "done" : ""}">
        <input type="checkbox" data-pack-id="${id}" ${isDone ? "checked" : ""} />
        <div>
          <div class="pack-title">${escapeHtml(title)}</div>
          <div class="pack-desc">${escapeHtml(desc)}</div>
          ${tags.length ? `<div class="tag-row">${tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join("")}</div>` : ""}
        </div>
      </label>
    `;
  }).join("");

  list.querySelectorAll("[data-pack-id]").forEach((inp) => {
    inp.addEventListener("change", () => {
      const cur = loadJson(CHECKLIST_STORAGE_KEY);
      cur[inp.dataset.packId] = inp.checked;
      saveJson(CHECKLIST_STORAGE_KEY, cur);
      renderPack();
      if (inp.dataset.packId === "oil" && inp.checked) {
        showToast("Oil checked ✓ (synced to 3D F-150 dash!)");
      }
    });
  });
}

// =============================================================================
// BOOT
// =============================================================================
function boot() {
  initTheme();
  updateClocks();
  setInterval(updateClocks, 1000);

  document.getElementById("btn-theme")?.addEventListener("click", toggleTheme);

  document.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.nav));
  });

  document.getElementById("btn-copy-loves-addr")?.addEventListener("click", async () => {
    const addr = "45-761 Dillon Rd, Coachella, CA 92236";
    try {
      await navigator.clipboard.writeText(addr);
      showToast("Copied Love's Coachella address!");
    } catch {
      showToast(addr);
    }
  });

  document.getElementById("btn-reset-pack")?.addEventListener("click", () => {
    saveJson(CHECKLIST_STORAGE_KEY, {});
    renderPack();
    showToast("Packing checklist reset");
  });

  document.getElementById("btn-reset-stops")?.addEventListener("click", () => {
    saveJson(STOPS_STORAGE_KEY, {});
    renderOverview();
    showToast("Route progress reset");
  });

  renderOverview();
  renderGas();
  renderSchedule();
  renderSuitsAndStay();
  renderPack();
}

boot();

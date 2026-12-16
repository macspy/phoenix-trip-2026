// =============================================================================
// DESERT RUN — v5 Scenic US-60 Visual Co-Pilot · Zero PII
// Scenic US-60 Default · Moving Red F-150 Marker · Fuel Cliff · Live Topo Map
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

const STOPS_KEY = "desert_run_stops_v1";
const PACK_KEY = "desert_run_pack_tiles_v4";
const GAME_OIL_KEY = "desert_run_checks_v3";
const THEME_KEY = "desert_run_copilot_theme";

// 6 Scenic US-60 Corridor Stops plotted along the SVG desert spline
const HIGHWAY_STOPS = [
  {
    id: "sudsup",
    x: 52, y: 152,
    pin: "WASH",
    val: "MI 4",
    k: "REQUIRED · 7a–8p · VAN NUYS",
    name: "Sud's Up Express Wash + Oil",
    stat: "Free vac · Level-ground 5W-20 oil check (25–35m)",
    nav: EXTERNAL_LINKS.sudsUpNav
  },
  {
    id: "ontario_suit",
    x: 162, y: 130,
    pin: "SUIT?",
    val: "≤$500",
    k: "OPTIONAL · I-10 EX 59 (1.1m)",
    name: "King Fashion · Ontario",
    stat: "11a–8p · Call before exit for while-u-wait hem",
    tel: "+13237474157",
    nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving"
  },
  {
    id: "coachella",
    x: 290, y: 133,
    pin: "TIRES",
    val: "$3.99*",
    k: "I-10 EX 146 · 24/7",
    name: "Love's #207 Coachella",
    stat: "Fuel + food + cold door-placard tire PSI",
    copy: "45-761 Dillon Rd, Coachella, CA 92236",
    nav: EXTERNAL_LINKS.lovesCoachellaNav
  },
  {
    id: "quartzsite",
    x: 438, y: 140,
    pin: "FILL ★",
    val: "$2.85*",
    crown: true,
    k: "CROWN STOP · I-10 EX 17",
    name: "Love's #286 Quartzsite ★",
    stat: "Fill 100% Pure 87 · Exit 31 → Scenic US-60 E!",
    nav: "https://www.google.com/maps/dir/?api=1&destination=760+S+Quartzsite+Ave,+Quartzsite,+AZ+85346&travelmode=driving"
  },
  {
    id: "wickenburg",
    x: 568, y: 95,
    pin: "US-60 🌵",
    val: "MI 350",
    k: "SCENIC HIGHLIGHT · SAGUARO COUNTRY",
    name: "Historic Wickenburg",
    stat: "Coffee stretch only · Do not refuel here (+$4.38 vs I-10)",
    nav: "https://www.google.com/maps/dir/?api=1&destination=Wickenburg,+AZ+85390&travelmode=driving"
  },
  {
    id: "phoenix",
    x: 668, y: 118,
    pin: "PHX",
    val: "4 PM",
    k: "BOOKED ✓ · DELUXE KING",
    name: "Sonesta Select Camelback",
    stat: "2101 E Camelback · PCC badge bonus till 7p (or Thu 9:45a)",
    tel: "+16029555200",
    nav: EXTERNAL_LINKS.sonestaNav
  }
];

const ROUTE_MODES = {
  scenic: {
    meta: "406 MI · ~7H 25M",
    cta: "START SCENIC US-60 IN MAPS",
    href: EXTERNAL_LINKS.wedScenicNav
  },
  scenic_suit: {
    meta: "408 MI · US-60 + EX 59",
    cta: "START SCENIC US-60 + ONTARIO SUIT",
    href: EXTERNAL_LINKS.wedScenicSuitNav
  },
  direct: {
    meta: "386 MI · I-10 (-40M)",
    cta: "START DIRECT I-10 IN MAPS",
    href: EXTERNAL_LINKS.wedDirectNav
  }
};

const WEEK = {
  wed: {
    d: "WED", n: "16", wx: "66–76°F Sunny · 10/10 Scenic Day",
    items: [
      { t: "9:30a PT", name: "Sud's Up Wash + Oil Check", tag: "Van Nuys · 7a–8p", tone: "", href: EXTERNAL_LINKS.sudsUpNav, btn: "Nav" },
      { t: "11:15a PT", name: "King Fashion (Optional)", tag: "I-10 Ex 59 · Call first · ≤$500", tone: "amber", href: "tel:+13237474157", btn: "Call" },
      { t: "12:30p PT", name: "Love's Coachella — Fuel & Tires", tag: "Ex 146 · $3.99* · Cold PSI", tone: "pine", href: EXTERNAL_LINKS.lovesCoachellaNav, btn: "Nav" },
      { t: "3:15p PHX", name: "Love's Quartzsite ★ → Scenic US-60", tag: "Fill 100% ($2.85*) · Exit 31 Salome/Wickenburg", tone: "amber" },
      { t: "5:15p PHX", name: "Historic Wickenburg Stretch", tag: "Coffee only · Saguaro highway", tone: "pine" },
      { t: "6:15p PHX", name: "Sonesta Select (or PCC till 7p)", tag: "Check-in 4p · Thu 9:45a badge fallback", tone: "pine", href: EXTERNAL_LINKS.sonestaNav, btn: "Nav" }
    ]
  },
  thu: {
    d: "THU", n: "17", wx: "71° / 43°F Sunny",
    pass: "🅿️ Central Station 8'2\" · 9:30a → Fri 9:30a",
    items: [
      { t: "9:45a", name: "PCC Badge Pickup", tag: "Photo ID + PDF · Beats 4p rush", tone: "pine", href: EXTERNAL_LINKS.quadFoldQrPdf, btn: "QR" },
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
  { k: "1ST · I-10 EX 59 (1.1m)", p: "$139+", n: "King Fashion", m: "M–F 11a–8p · Call for hem", tel: "+13237474157", nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving" },
  { k: "BACKUP · ONTARIO MILLS", p: "$199+", n: "Suit Emporium", m: "10a–8p · In-house tailor", tel: "+19094837848", nav: "https://www.google.com/maps/dir/?api=1&destination=1+Mills+Cir+Suite+112,+Ontario,+CA+91764&travelmode=driving" },
  { k: "THU · 4.8m E OF SONESTA", p: "$260–500", n: "Nick's Menswear", m: "Scottsdale Sq · Confirm Fri", tel: "+14809707610", nav: "https://www.google.com/maps/dir/?api=1&destination=7014+E+Camelback+Rd,+Scottsdale,+AZ+85251&travelmode=driving" },
  { k: "SAME-DAY HEMS · PHX", p: "SAME-DAY", n: "Brothers Tailors", m: "M–F 10a–5p · Sat 10a–3:30p", tel: "+16024947736", nav: "https://www.google.com/maps/dir/?api=1&destination=13843+N+Tatum+Blvd+%2321,+Phoenix,+AZ+85032&travelmode=driving" }
];

const PACK_TILES = [
  ["id", "🪪", "Photo ID + Cards"],
  ["qr", "🖨️", "Printed QR Pass"],
  ["bag", "🛍️", "Clear Bag 12×6×12"],
  ["pants", "👖", "Black & Navy Pants"],
  ["jackets", "🧥", "Both Jackets"],
  ["tees", "👕", "Tees + Socks (Dryer)"],
  ["shoes", "👞", "Dress Shoes + Belt"],
  ["tie", "👔", "Red Tie + Ties"],
  ["meds", "💊", "Meds + Inhaler"],
  ["oil", "🛢️", "5W-20 Oil + Wash"],
  ["tires", "🛞", "Coachella Reminder"],
  ["maps", "🗺️", "Offline Maps + PDF"]
];

// =============================================================================
// STATE (Scenic US-60 Default!)
// =============================================================================
const state = {
  tab: "route",
  routeMode: "scenic",
  selectedStop: "sudsup",
  day: detectToday(),
  fuelStacked: true,
  mapMounted: false,
  leaflet: null
};

function detectToday() {
  const d = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  return ({ "2026-12-16": "wed", "2026-12-17": "thu", "2026-12-18": "fri", "2026-12-19": "sat", "2026-12-20": "sun", "2026-12-21": "mon" })[d] || "wed";
}

const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "{}"); } catch { return {}; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let toastT;
function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove("show"), 1700);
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
      const done = Boolean(doneMap[s.id]);
      const cls = `node-g ${active ? "is-active" : ""} ${s.crown ? "is-crown" : ""} ${done ? "is-done" : ""}`;
      return `
        <g class="${cls}" data-pin="${s.id}" transform="translate(${s.x}, ${s.y})">
          <circle class="node-hit" r="28" />
          <circle class="node-ring" r="${active ? 10 : 7.5}" />
          <text class="node-val" y="${active ? -31 : -19}">${done ? "✓" : s.val}</text>
          <text class="node-lbl" y="27">${s.pin}</text>
        </g>
      `;
    }).join("");

    svgG.querySelectorAll("[data-pin]").forEach((g) => {
      g.addEventListener("click", () => {
        state.selectedStop = g.dataset.pin;
        renderRoute();
      });
    });
  }

  const cur = HIGHWAY_STOPS.find((s) => s.id === state.selectedStop) || HIGHWAY_STOPS[0];
  const truck = document.getElementById("f150-marker");
  if (truck) truck.setAttribute("transform", `translate(${cur.x}, ${cur.y - 6})`);

  const isDone = Boolean(doneMap[cur.id]);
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
        <button type="button" class="act-btn ${isDone ? "done" : ""}" id="btn-done-stop">${isDone ? "✓ Done" : "✓"}</button>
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
    });
    document.getElementById("btn-copy-stop")?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(cur.copy); toast("Copied Coachella address"); } catch {}
    });
  }

  renderFuelCliff();
}

function renderFuelCliff() {
  const modeId = state.fuelStacked ? "loves_connect_pp" : "sticker";
  const btn = document.getElementById("btn-fuel-stack");
  if (btn) {
    btn.classList.toggle("active", state.fuelStacked);
    btn.textContent = state.fuelStacked ? "Love's -10¢ + PP 5%" : "Sticker Prices";
  }

  const picks = [
    { id: "la_aaa", lbl: "LA Avg", cls: "ca" },
    { id: "costco_burbank", lbl: "Burbank", cls: "ca" },
    { id: "loves_coachella", lbl: "Coachella", cls: "mid" },
    { id: "loves_quartzsite", lbl: "Quartzsite ★", cls: "az", crown: true }
  ];

  const barsEl = document.getElementById("cliff-bars");
  if (barsEl) {
    barsEl.innerHTML = picks.map((p) => {
      const st = STATIONS.find((x) => x.id === p.id);
      const eff = getEffectiveStationPrice(st, modeId);
      const pct = Math.max(22, Math.min(100, Math.round((eff / 5.35) * 100)));
      return `
        <div class="cb-row ${p.crown ? "crown" : ""}">
          <span class="cb-lbl">${p.lbl}</span>
          <div class="cb-track"><div class="cb-fill ${p.cls}" style="width:${pct}%"></div></div>
          <span class="cb-val">$${eff.toFixed(2)}</span>
        </div>
      `;
    }).join("");
  }

  const scen = computeFuelScenario({
    route: state.routeMode === "direct" ? "Direct_I10" : "Scenic_B1_US60",
    tank: 36,
    mpg: 14,
    hotelCost: 561.28,
    paymentId: modeId
  });
  const netEl = document.getElementById("fcc-net");
  if (netEl) {
    netEl.innerHTML = `Net Trip: <b>$${scen.netFuel.toFixed(0)}</b> · Saves <b>$${scen.savedVsNaive.toFixed(0)}</b>`;
  }
}

// =============================================================================
// LIVE LEAFLET CORRIDOR MAP (Tab 2)
// =============================================================================
function initMap() {
  const el = document.getElementById("live-map");
  if (!el || typeof window.L === "undefined") return;
  state.mapMounted = true;
  const L = window.L;
  const map = L.map(el, { scrollWheelZoom: true, zoomControl: true }).setView([33.76, -115.20], 6);
  state.leaflet = map;

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
    attribution: "&copy; Esri World Topo",
    maxZoom: 18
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

  MAP_CORE_STOPS.forEach((s) => L.marker([s.lat, s.lon], { icon: pin(s.num, s.cls) }).bindPopup(`<strong>${s.t}</strong>`).addTo(map));
  L.marker([33.9700, -112.7315], { icon: pin("60", "pine") }).bindPopup("<strong>Historic Wickenburg · Scenic US-60</strong>").addTo(map);
  MAP_EXTRAS.parking.forEach((p) => L.marker([p.lat, p.lon], { icon: pin(p.num, p.cls) }).bindPopup(`<strong>${p.t}</strong>`).addTo(map));

  document.querySelectorAll("[data-mv]").forEach((btn) => btn.addEventListener("click", () => {
    document.querySelectorAll("[data-mv]").forEach((b) => b.classList.toggle("active", b === btn));
    const v = btn.dataset.mv;
    if (v === "full") map.flyTo([33.76, -115.20], 6, { duration: 0.55 });
    if (v === "la") map.flyTo([34.12, -117.95], 9, { duration: 0.55 });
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
  strip.querySelectorAll("[data-dk]").forEach((b) => b.addEventListener("click", () => {
    state.day = b.dataset.dk;
    renderWeek();
  }));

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
      <span class="pi">${ic}</span>
      <span class="pl">${lbl}</span>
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
// BOOT
// =============================================================================
initTheme();
tickClocks();
setInterval(tickClocks, 1000);

document.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => {
  state.routeMode = b.dataset.rm;
  renderRoute();
}));

document.getElementById("btn-fuel-stack")?.addEventListener("click", () => {
  state.fuelStacked = !state.fuelStacked;
  renderFuelCliff();
});

document.getElementById("btn-copy-tire-chip")?.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText("45-761 Dillon Rd, Coachella, CA 92236"); toast("Copied Love's Coachella addr"); } catch {}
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

document.getElementById("btn-pack-reset")?.addEventListener("click", () => {
  save(PACK_KEY, {});
  renderPack();
  toast("Reset");
});

renderRoute();
renderWeek();
renderSuits();
renderPack();

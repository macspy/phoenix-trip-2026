// =============================================================================
// DESERT RUN — Visual Low-Text Co-Pilot (v4) · Zero PII
// Interactive SVG Highway + 1 Active Focus Card + Minimal Icon Grids
// =============================================================================

import { EXTERNAL_LINKS } from "./trip-data.js";

const STOPS_KEY = "desert_run_stops_v1";
const PACK_KEY = "desert_run_pack_tiles_v4";
const GAME_OIL_KEY = "desert_run_checks_v3";
const THEME_KEY = "desert_run_copilot_theme";

// 6 Interactive Stops plotted right onto the SVG desert highway curve
const HIGHWAY_STOPS = [
  {
    id: "sudsup",
    x: 56, y: 131,
    pin: "WASH",
    val: "MI 4",
    k: "REQUIRED · 7a–8p",
    name: "Sud's Up Wash + Oil",
    stat: "Van Nuys · Vac + 5W-20 level check",
    nav: EXTERNAL_LINKS.sudsUpNav
  },
  {
    id: "ontario_suit",
    x: 174, y: 111,
    pin: "SUIT?",
    val: "≤$500",
    k: "OPTIONAL · I-10 EX 59",
    name: "King Fashion",
    stat: "11a–8p · Call first for hem",
    tel: "+13237474157",
    nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving"
  },
  {
    id: "coachella",
    x: 296, y: 103,
    pin: "TIRES",
    val: "$3.99*",
    k: "I-10 EX 146 · 24/7",
    name: "Love's Coachella",
    stat: "Fuel + Cold Door-Placard PSI",
    copy: "45-761 Dillon Rd, Coachella, CA 92236",
    nav: EXTERNAL_LINKS.lovesCoachellaNav
  },
  {
    id: "quartzsite",
    x: 422, y: 112,
    pin: "FILL ★",
    val: "$2.85*",
    crown: true,
    k: "CROWN STOP · EX 17",
    name: "Love's Quartzsite ★",
    stat: "Fill 100% · Pure 87 · Check ETA → US-60?",
    nav: "https://www.google.com/maps/dir/?api=1&destination=760+S+Quartzsite+Ave,+Quartzsite,+AZ+85346&travelmode=driving"
  },
  {
    id: "wickenburg",
    x: 534, y: 90,
    pin: "US-60",
    val: "OPT",
    k: "OPTIONAL SCENIC",
    name: "Wickenburg",
    stat: "Skip if ETA > 6 PM PHX",
    nav: "https://www.google.com/maps/dir/?api=1&destination=Wickenburg,+AZ+85390&travelmode=driving"
  },
  {
    id: "phoenix",
    x: 628, y: 88,
    pin: "PHX",
    val: "4 PM",
    k: "BOOKED ✓",
    name: "Sonesta Select",
    stat: "2101 E Camelback · PCC bonus till 7p",
    tel: "+16029555200",
    nav: EXTERNAL_LINKS.sonestaNav
  }
];

const ROUTE_MODES = {
  direct: { meta: "386 MI · 6H 45M", href: EXTERNAL_LINKS.wedDirectNav },
  suit: { meta: "388 MI · +EX 59", href: EXTERNAL_LINKS.wedKingSuitNav },
  scenic: { meta: "406 MI · +US-60", href: EXTERNAL_LINKS.wedScenicNav }
};

const WEEK = {
  wed: {
    d: "WED", n: "16",
    items: [
      { t: "9:30a", name: "Sud's Up Wash + Oil", tag: "Van Nuys", href: EXTERNAL_LINKS.sudsUpNav, btn: "Nav" },
      { t: "11:15a", name: "King Fashion", tag: "Ex 59 · Call first", href: "tel:+13237474157", btn: "Call" },
      { t: "12:30p", name: "Love's Coachella", tag: "$3.99* + Tires", href: EXTERNAL_LINKS.lovesCoachellaNav, btn: "Nav" },
      { t: "3:15p", name: "Love's Quartzsite ★", tag: "$2.85* · Fill Full" },
      { t: "5–7p", name: "Sonesta / PCC Badge", tag: "Check-in 4p PHX", href: EXTERNAL_LINKS.sonestaNav, btn: "Nav" }
    ]
  },
  thu: {
    d: "THU", n: "17",
    pass: "🅿️ Central Station 8'2\" · 9:30a → Fri 9:30a",
    items: [
      { t: "9:45a", name: "PCC Badge Pickup", tag: "Photo ID + PDF", href: EXTERNAL_LINKS.quadFoldQrPdf, btn: "QR" },
      { t: "11:00a", name: "Nick's / Brothers", tag: "Suit Backup", href: "tel:+14809707610", btn: "Call" },
      { t: "4:00p", name: "AmFest Opening", tag: "Clear Bag ≤12×6×12" },
      { t: "8:00p", name: "Delphica Mixer", tag: "$26.88 · Downtown", href: EXTERNAL_LINKS.delphicaLuma, btn: "RSVP" }
    ]
  },
  fri: {
    d: "FRI", n: "18",
    pass: "🅿️ Central Station 8'2\" · 8:30a → Sat 8:30a",
    items: [
      { t: "9:00a", name: "AmFest Breakouts", tag: "PCC North" },
      { t: "11:00a", name: "General Session", tag: "Until 7:00p" },
      { t: "8:00p", name: "Llama (Phish Tribute)", tag: "Last Exit Live", href: EXTERNAL_LINKS.lastExitLive, btn: "Tix" }
    ]
  },
  sat: {
    d: "SAT", n: "19",
    pass: "🅿️ Central Station 8'2\" · 7:30a → Sun 7:30a (Zero Surge!)",
    items: [
      { t: "7:30a", name: "AmFest Day 3", tag: "Arena Surge · Leave 6:15p?" },
      { t: "8:00p", name: "Fuentes Rally III", tag: "NAVY SUIT + RED TIE · Watch Wallet" },
      { t: "12:00a", name: "Cornish Pasty Co", tag: "Open till 2 AM · 3m walk" }
    ]
  },
  sun: {
    d: "SUN", n: "20",
    pass: "🅿️ Central Station 8'2\" · 7:30a → Exit Noon",
    items: [
      { t: "8:00a", name: "AmFest Closing", tag: "Ends 12:00p" },
      { t: "Evening", name: "Rest + Wipers Check", tag: "Mon LA Rain" }
    ]
  },
  mon: {
    d: "MON", n: "21",
    items: [
      { t: "8:30a", name: "Roll West on I-10", tag: "7:30a PT", href: EXTERNAL_LINKS.monReturnNav, btn: "Go ↗" },
      { t: "10:40a", name: "Love's Quartzsite ★", tag: "Fill Full → Home" },
      { t: "1:30p", name: "I-210 W at Redlands", tag: "Tippecanoe Bypass" }
    ]
  }
};

const SUITS = [
  { k: "1ST · I-10 EX 59", n: "King Fashion", m: "11a–8p · $139+", tel: "+13237474157", nav: "https://www.google.com/maps/dir/?api=1&destination=4323+Mills+Cir+Suite+103,+Ontario,+CA+91764&travelmode=driving" },
  { k: "BACKUP · ONTARIO", n: "Suit Emporium", m: "10a–8p · $199+", tel: "+19094837848", nav: "https://www.google.com/maps/dir/?api=1&destination=1+Mills+Cir+Suite+112,+Ontario,+CA+91764&travelmode=driving" },
  { k: "THU · SCOTTSDALE", n: "Nick's Menswear", m: "10a–8p · $260–500", tel: "+14809707610", nav: "https://www.google.com/maps/dir/?api=1&destination=7014+E+Camelback+Rd,+Scottsdale,+AZ+85251&travelmode=driving" },
  { k: "SAME-DAY HEMS", n: "Brothers Tailors", m: "10a–5p · Phoenix", tel: "+16024947736", nav: "https://www.google.com/maps/dir/?api=1&destination=13843+N+Tatum+Blvd+%2321,+Phoenix,+AZ+85032&travelmode=driving" }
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
// STATE
// =============================================================================
const state = {
  tab: "route",
  routeMode: "direct",
  selectedStop: "sudsup",
  day: detectToday()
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
  toastT = setTimeout(() => el.classList.remove("show"), 1600);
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
// RENDER ROUTE SVG + FOCUS CARD
// =============================================================================
function renderRoute() {
  const rm = ROUTE_MODES[state.routeMode] || ROUTE_MODES.direct;
  document.getElementById("road-meta").textContent = rm.meta;
  document.getElementById("btn-go-maps").href = rm.href;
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
          <circle class="node-ring" r="${active ? 11 : 8}" />
          <text class="node-val" y="-17">${done ? "✓" : s.val}</text>
          <text class="node-lbl" y="28">${s.pin}</text>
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
      try { await navigator.clipboard.writeText(cur.copy); toast("Copied address"); } catch {}
    });
  }
}

// =============================================================================
// RENDER WEEK, SUITS & PACK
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
  if (cur.pass) { ps.textContent = cur.pass; ps.hidden = false; }
  else { ps.hidden = true; }

  document.getElementById("day-pins").innerHTML = cur.items.map((it) => `
    <div class="pin-row">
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
        <div class="sr-k">${s.k}</div>
        <div class="sr-n">${s.n}</div>
        <div class="sr-m">${s.m}</div>
      </div>
      <div class="fc-btns">
        <a class="act-btn pine" href="tel:${s.tel}">📞 Call</a>
        <a class="act-btn" href="${s.nav}" target="_blank" rel="noopener">Nav ↗</a>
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

document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => {
  state.tab = b.dataset.tab;
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${state.tab}`));
  document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("active", x.dataset.tab === state.tab));
  window.scrollTo({ top: 0, behavior: "instant" });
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

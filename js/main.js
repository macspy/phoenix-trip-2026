import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createF150Truck } from './truck-model.js';
import { createDesertWorld } from './world-terrain.js';
import { createVenues } from './venues-3d.js';
import { createDesertGame } from './game-engine.js';
import * as tripData from './trip-data.js';
import {
  mountFuelStudio,
  mountTopoMap,
  mountItinerary,
  mountBasecamp
} from './live-charts.js';

// ============================================================================
// CONSTANTS & METADATA
// ============================================================================

const TOTAL_MILES = 406.2;
const BORDER_MILE = 240.6;
const CAMERA_CYCLE = ['chase', 'hood', 'orbit', 'bird'];
const CAMERA_LABELS = {
  chase: 'Chase',
  hood: 'Hood',
  orbit: 'Orbit',
  bird: 'Bird'
};

const STOP_MILES = {
  start: 0,
  studiocity: 0,
  burbank: 7.5,
  palmdesert: 128.8,
  boxcanyon: 158.0,
  border: 240.6,
  quartzsite: 257.2,
  wickenburg: 349.8,
  phoenix: 406.2
};

const DRAWER_META = {
  fuel: { eyebrow: 'LIVE FUEL STUDIO', title: 'Fuel Arbitrage & Budget' },
  map: { eyebrow: 'ESRI TOPOGRAPHIC CORRIDOR', title: 'Interactive 2D Route Map' },
  plan: { eyebrow: 'WED DEC 16 – MON DEC 21', title: 'Itinerary & Checklist' },
  stay: { eyebrow: 'PHOENIX BASECAMP', title: 'Parking, Hotels & Rally III' },
  poster: { eyebrow: 'GALLERY PRINT ARCHIVE', title: 'Vintage Poster & Plates' }
};

const POSTER_PLATES = [
  {
    src: 'visuals/00-trip-poster.png',
    portrait: true,
    title: 'The Desert Run · Dec 16–21, 2026',
    cap: 'Uncropped 3:4 Vintage WPA Southwest Poster · Tap artwork to expand fullscreen.'
  },
  {
    src: 'visuals/01-scenic-route-map.png',
    portrait: false,
    title: 'Scenic Desert Hybrid Corridor',
    cap: 'Outbound US-60 (406.2 mi), Monday I-210 bypass, road closures & verified Regular 87 stops.'
  },
  {
    src: 'visuals/02-fuel-arbitrage-dashboard.png',
    portrait: false,
    title: 'CA → AZ Fuel Arbitrage Reference Plate',
    cap: 'Border tax cliff, mile-by-mile tank curve (4.0-gal floor), and roundtrip savings summary.'
  },
  {
    src: 'visuals/03-phoenix-weekend-battlemap.png',
    portrait: false,
    title: 'Phoenix Weekend Tactical Battlemap',
    cap: 'Downtown F-150 garage clearances, hotels, arena surge zones & Wed–Mon timing.'
  }
];

const FALLBACK_VENUES = [
  {
    id: 'truck',
    name: 'Your 2009 F-150 4×4',
    subtitle: 'XL SuperCab · Red · 5.4L V8',
    badge: 'YOUR RIG',
    description: '12th-gen SuperCab 4×4 outfitted for 406 miles of open Sonoran highway and 8\'2" downtown Phoenix clearance.',
    actions: []
  },
  {
    id: 'pcc',
    name: 'Phoenix Convention Center North',
    subtitle: 'AmericaFest 2026 · Dec 17–20',
    badge: 'MAIN VENUE',
    description: '100 N 3rd St · Lower Level North Building · Clear bags ≤12"×6"×12" ONLY (no bag check). Early badge pickup Wed 2–7 PM MST.',
    actions: [{ label: 'AmFest Portal →', url: 'https://tpevents.tpusa.com/e/americafest-2026', primary: true }]
  },
  {
    id: 'garage',
    name: 'Central Station Garage (8\'2")',
    subtitle: '300 N Central Ave · BOOKED 4×24 hr',
    badge: 'BOOKED ✓',
    description: 'Locked-in covered F-150 garage 6 min from PCC. Enter down-ramp on south side of W Polk St. Avoid 6\'4" Chase/Regency decks.',
    actions: [
      { label: 'Quad-Fold QR PDF (Drive) →', url: 'https://drive.google.com/file/d/1Pztr30t9GfMkhxDhq1U2PeNLJL0jOW7T/view', primary: true },
      { label: 'Navigate to Ramp', url: 'https://www.google.com/maps/dir/?api=1&destination=300+N+Central+Ave,+Phoenix,+AZ+85004&travelmode=driving' }
    ]
  },
  {
    id: 'sonesta',
    name: 'Sonesta Select Camelback',
    subtitle: '#1 Hotel Pick · $552.50 · Free F-150 Lot',
    badge: '#1 PICK',
    description: '2101 E Camelback Rd (Biltmore/Arcadia) · 9.0 Cleanliness · Free well-lit open-air lot · 12 min cruise straight down SR-51 S.',
    actions: [
      { label: 'Check Priceline ($552.50) →', url: 'https://www.priceline.com/relax/at/45038/from/20261216/to/20261221/rooms/1/adults/1', primary: true },
      { label: 'Sonesta Direct', url: 'https://www.sonesta.com/hotels/az3328-sonesta-select-phoenix-camelback' }
    ]
  },
  {
    id: 'hie',
    name: 'Holiday Inn Express Airport North',
    subtitle: '#2 Upgrade · $669 · Free Breakfast',
    badge: '#2 PICK',
    description: '800 N 44th St · 4.5★ · Free hot breakfast buffet + free open-air F-150 surface lot · 10 min straight into downtown.',
    actions: [
      { label: 'Check IHG Direct ($669) →', url: 'https://www.ihg.com/holidayinnexpress/hotels/us/en/phoenix/phxne/hoteldetail', primary: true }
    ]
  },
  {
    id: 'rally',
    name: 'Fuentes Rally III (Classified)',
    subtitle: 'Sat Dec 19 · 8:00–11:59 PM MST',
    badge: 'CLASSIFIED',
    description: 'Order confirmed · Exact Phoenix venue drops 24–72 hrs prior. Gov photo ID required; go bag-free / pockets-only.',
    actions: []
  },
  {
    id: 'nightlife',
    name: 'Downtown Nightlife & Side Events',
    subtitle: 'Delphica HH · Last Exit Live · Cornish Pasty 2 AM',
    badge: 'AFTER HOURS',
    description: 'Thu 8 PM Delphica & Passage Press Mixer (2 min from Central Stn), Fri 8 PM Phish Tribute at Last Exit Live, and 2 AM pasties post-Rally.',
    actions: [
      { label: 'RSVP Delphica Thu →', url: 'https://luma.com/delphica-ysni', primary: true },
      { label: 'Last Exit Live Fri', url: 'https://www.eventbrite.com/e/llama-tickets-2003694216339' }
    ]
  }
];

// ============================================================================
// DOM REFERENCES
// ============================================================================

const $ = (id) => document.getElementById(id);

const els = {
  canvas: $('scene3d'),
  bootScreen: $('boot-screen'),
  bootBarFill: $('boot-bar-fill'),
  bootStatus: $('boot-status'),
  webglFallback: $('webgl-fallback'),
  webglFallbackMsg: $('webgl-fallback-msg'),

  hudBrandPill: $('hud-brand-pill'),
  hudMile: $('hud-mile'),
  hudZone: $('hud-zone'),
  hudClock: $('hud-clock'),
  hudClockLg: $('hud-clock-lg'),
  hudSpeed: $('hud-speed'),
  hudFuelFill: $('hud-fuel-fill'),
  hudFuelText: $('hud-fuel-text'),
  btnFuelPill: $('btn-fuel-pill'),

  btnMode: $('btn-mode'),
  btnModeLabel: $('btn-mode-label'),
  btnCam: $('btn-cam'),
  btnCamLabel: $('btn-cam-label'),
  btnTouchToggle: $('btn-touch-toggle'),
  btnAudio: $('btn-audio'),
  btnHelp: $('btn-help'),
  helpPopover: $('help-popover'),
  statusToast: $('status-toast'),

  pitstopToast: $('pitstop-toast'),
  pitstopTag: $('pitstop-tag'),
  pitstopPrice: $('pitstop-price'),
  pitstopTitle: $('pitstop-title'),
  pitstopNote: $('pitstop-note'),
  btnRefuel: $('btn-refuel'),
  btnRefuelLabel: $('btn-refuel-label'),
  btnPitstopDismiss: $('btn-pitstop-dismiss'),

  venueCard: $('venue-card'),
  venueBadge: $('venue-badge'),
  venueName: $('venue-name'),
  venueSubtitle: $('venue-subtitle'),
  venueDesc: $('venue-desc'),
  venueActions: $('venue-actions'),
  venueCounter: $('venue-counter'),
  btnVenueToggle: $('btn-venue-toggle'),
  btnVenueClose: $('btn-venue-close'),
  btnVenuePrev: $('btn-venue-prev'),
  btnVenueNext: $('btn-venue-next'),
  btnBackDrive: $('btn-back-drive'),

  touchPad: $('touch-pad'),
  venueStrip: $('venue-strip'),
  routeScrubber: $('route-scrubber'),
  scrubberRail: $('scrubber-rail'),
  scrubberFill: $('scrubber-fill'),
  scrubberThumb: $('scrubber-thumb'),

  drawerBackdrop: $('drawer-backdrop'),
  appDrawer: $('app-drawer'),
  drawerBody: $('drawer-body'),
  drawerEyebrow: $('drawer-eyebrow'),
  drawerTitle: $('drawer-title'),
  btnDrawerClose: $('btn-drawer-close'),
  paneFuel: $('pane-fuel'),
  paneMap: $('pane-map'),
  panePlan: $('pane-plan'),
  paneStay: $('pane-stay'),
  panePoster: $('pane-poster'),

  posterMat: $('poster-mat'),
  posterImg: $('poster-img'),
  posterPlateTitle: $('poster-plate-title'),
  posterPlateCap: $('poster-plate-cap'),
  btnPosterZoom: $('btn-poster-zoom'),

  lightbox: $('lightbox'),
  lbImg: $('lb-img'),
  btnLbClose: $('btn-lb-close')
};

// ============================================================================
// APP STATE
// ============================================================================

const isTouchCapable = () =>
  window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

const app = {
  game: null,
  world: null,
  truck: null,
  venues: null,
  venueList: FALLBACK_VENUES,
  activeVenueId: null,
  venueStripOpen: false,
  openDrawer: null,
  mounted: { fuel: false, map: false, plan: false, stay: false },
  mapController: null,
  currentPosterSrc: POSTER_PLATES[0].src,
  activePitStop: null,
  dismissedStopId: null,
  touchPadManual: null, // null = auto, true = force on, false = force off
  audioOn: false,
  truckPaint: 'vermilion',
  truckBed: 6.5,
  toastTimer: null,
  lastState: {
    mile: 0,
    speedMph: 65,
    fuelGal: 2.5,
    tankCap: 36,
    mpg: 14,
    mode: 'cruise',
    cameraView: 'chase',
    totalSpent: 0,
    savedVsLa: 0
  },
  domCache: {}
};

// ============================================================================
// HELPERS: ZONE NAME, CLOCK INTERPOLATION, TOASTS
// ============================================================================

function getZoneLabel(mile) {
  if (mile < 5) return 'Studio City';
  if (mile < 22) return 'Burbank · Costco';
  if (mile < 78) return 'Inland Empire · I-10 E';
  if (mile < 116) return 'San Gorgonio Wind Pass';
  if (mile < 146) return 'Palm Desert · Costco';
  if (mile < 180) return 'Coachella Valley';
  if (mile < 232) return 'Mojave Corridor';
  if (mile < 248) return 'Colorado River · AZ Line';
  if (mile < 276) return "Quartzsite · Love's $3.099";
  if (mile < 334) return 'Scenic US-60 · Salome';
  if (mile < 368) return 'Historic Wickenburg';
  if (mile < 396) return 'Sonoran Approach';
  return 'Phoenix Venues';
}

function formatTripClock(mile) {
  // 6:30 AM PT (390 min) at mile 0 -> 8h drive = 480 min (2:30 PM PT / 3:30 PM MST)
  const frac = Math.max(0, Math.min(1, mile / TOTAL_MILES));
  const ptMinutes = Math.round(390 + frac * 480);
  const inArizona = mile >= BORDER_MILE;
  const displayMin = inArizona ? ptMinutes + 60 : ptMinutes;
  const h24 = Math.floor(displayMin / 60) % 24;
  const mins = displayMin % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const tz = inArizona ? 'MST' : 'PT';
  return `${h12}:${String(mins).padStart(2, '0')} ${ampm} ${tz}`;
}

function setTextCached(el, key, value) {
  if (!el || app.domCache[key] === value) return;
  app.domCache[key] = value;
  el.textContent = value;
}

function showStatusToast(msg, tone = '') {
  if (!els.statusToast) return;
  els.statusToast.textContent = msg;
  els.statusToast.className = `status-toast${tone ? ' tone-' + tone : ''}`;
  els.statusToast.hidden = false;
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => {
    els.statusToast.hidden = true;
  }, 2800);
}

// ============================================================================
// HUD & VISIBILITY SYNCHRONIZATION
// ============================================================================

function syncBottomChrome() {
  const mode = app.lastState.mode || 'cruise';
  const inVenueMode = Boolean(app.activeVenueId) || app.venueStripOpen || mode === 'orbit';
  const shouldShowTouch =
    !app.openDrawer &&
    !inVenueMode &&
    (app.touchPadManual === true ||
      (app.touchPadManual === null && isTouchCapable() && mode === 'drive'));

  els.touchPad.hidden = !shouldShowTouch;
  document.body.classList.toggle('touch-pad-open', shouldShowTouch);
  els.btnTouchToggle.classList.toggle('is-active', shouldShowTouch);
  els.btnTouchToggle.setAttribute('aria-pressed', String(shouldShowTouch));

  // Keep bottom screen airy: never stack scrubber under touch pad or venue strip
  els.venueStrip.hidden = !inVenueMode || Boolean(app.openDrawer);
  els.routeScrubber.hidden = inVenueMode || shouldShowTouch || Boolean(app.openDrawer);

  // Sync dock active state
  document.querySelectorAll('.dock-btn').forEach((btn) => {
    const key = btn.dataset.dock;
    let active = false;
    if (app.openDrawer) {
      active = key === app.openDrawer;
    } else if (inVenueMode) {
      active = key === 'venues';
    } else {
      active = key === 'drive';
    }
    btn.classList.toggle('active', active);
  });

  // Sync mode pill (compact clear label visible at all viewport widths)
  const isManual = mode === 'drive';
  const compactScreen = window.innerWidth <= 520;
  els.btnMode.classList.toggle('is-active', isManual);
  setTextCached(
    els.btnModeLabel,
    'modeLbl',
    isManual
      ? (compactScreen ? 'Drive' : 'Driving')
      : mode === 'orbit'
        ? (compactScreen ? 'Orbit' : 'Inspecting')
        : (compactScreen ? 'Auto' : 'Auto-Cruise')
  );
  setTextCached(
    $('dock-drive-lbl'),
    'dockDriveLbl',
    isManual ? 'Manual' : 'Drive'
  );
}

function handleHudUpdate(state = {}) {
  const mile = Number.isFinite(state.mile) ? state.mile : app.lastState.mile;
  const speed = Number.isFinite(state.speedMph) ? state.speedMph : app.lastState.speedMph;
  const fuel = Number.isFinite(state.fuelGal) ? state.fuelGal : app.lastState.fuelGal;
  const tankCap = Number.isFinite(state.tankCap) && state.tankCap > 0 ? state.tankCap : app.lastState.tankCap;
  const mode = state.mode || app.lastState.mode;
  const camView = state.cameraView || app.lastState.cameraView;

  const prevMode = app.lastState.mode;
  const prevArrived = Boolean(app.lastState.arrivedAtPhoenix);
  const arrivedNow = mile >= TOTAL_MILES - 0.25;
  app.lastState = {
    ...app.lastState,
    ...state,
    mile,
    speedMph: speed,
    fuelGal: fuel,
    tankCap,
    mode,
    cameraView: camView,
    arrivedAtPhoenix: arrivedNow
  };

  setTextCached(els.hudMile, 'mile', `MI ${mile.toFixed(1)} / ${TOTAL_MILES.toFixed(1)}`);
  setTextCached(els.hudZone, 'zone', state.biomeLabel || getZoneLabel(mile));

  const clockStr = state.clockTime || formatTripClock(mile);
  setTextCached(els.hudClock, 'clock', clockStr);
  setTextCached(els.hudClockLg, 'clockLg', clockStr);

  // Keep audio button synced if toggled via keyboard shortcut (M)
  if (typeof state.audioEnabled === 'boolean' && state.audioEnabled !== app.audioOn) {
    app.audioOn = state.audioEnabled;
    els.btnAudio.classList.toggle('is-active', app.audioOn);
    els.btnAudio.setAttribute('aria-pressed', String(app.audioOn));
  }

  if (arrivedNow && !prevArrived && !app.activeVenueId) {
    app.venueStripOpen = true;
    showStatusToast('Arrived Phoenix! Tap any 3D venue below to explore', 'amber');
    syncBottomChrome();
  }

  setTextCached(els.hudSpeed, 'speed', String(Math.max(0, Math.round(speed))));

  // Fuel gauge bar & color class
  const fuelPct = Math.max(0, Math.min(100, (fuel / tankCap) * 100));
  const pctStr = `${fuelPct.toFixed(1)}%`;
  if (app.domCache.fuelPct !== pctStr) {
    app.domCache.fuelPct = pctStr;
    els.hudFuelFill.style.width = pctStr;
  }
  const fuelClass = fuelPct > 35 ? 'fuel-ok' : fuelPct > 18 ? 'fuel-mid' : 'fuel-low';
  if (app.domCache.fuelClass !== fuelClass) {
    app.domCache.fuelClass = fuelClass;
    els.hudFuelFill.className = `fuel-bar-fill ${fuelClass}`;
  }
  setTextCached(els.hudFuelText, 'fuelTxt', `${fuel.toFixed(1)} / ${tankCap.toFixed(1)} gal`);

  // Camera label
  setTextCached(els.btnCamLabel, 'camLbl', CAMERA_LABELS[camView] || 'Chase');

  // Route scrubber progress
  const routePct = Math.max(0, Math.min(100, (mile / TOTAL_MILES) * 100));
  const routePctStr = `${routePct.toFixed(2)}%`;
  if (app.domCache.routePct !== routePctStr) {
    app.domCache.routePct = routePctStr;
    els.scrubberFill.style.width = routePctStr;
    els.scrubberThumb.style.left = routePctStr;
    els.scrubberRail.setAttribute('aria-valuenow', mile.toFixed(1));
  }

  // Active stop pill highlight
  let nearestIdx = 0;
  let bestDist = Infinity;
  const stopButtons = els.routeScrubber.querySelectorAll('.sstop');
  stopButtons.forEach((btn, idx) => {
    const m = parseFloat(btn.dataset.mile);
    const d = Math.abs(mile - m);
    if (d < bestDist) {
      bestDist = d;
      nearestIdx = idx;
    }
  });
  if (app.domCache.nearestStop !== nearestIdx) {
    app.domCache.nearestStop = nearestIdx;
    stopButtons.forEach((btn, idx) => btn.classList.toggle('active', idx === nearestIdx));
  }

  // Keep Venue Card synced if camera cycled out of truck orbit (e.g. via C key) or game cleared venue focus
  if (app.activeVenueId === 'truck' && camView !== 'orbit') {
    app.venueStripOpen = false;
    renderVenueCard(null);
  } else if (app.activeVenueId && state.activeVenueId === null) {
    app.venueStripOpen = false;
    renderVenueCard(null);
  }

  if (prevMode !== mode) {
    syncBottomChrome();
  }
}

// ============================================================================
// PIT-STOP FLOATING TOAST
// ============================================================================

function handlePitStop(stopObj) {
  if (!stopObj) {
    app.activePitStop = null;
    app.dismissedStopId = null;
    els.pitstopToast.hidden = true;
    return;
  }

  const stopId = stopObj.id || stopObj.label || 'stop';
  app.activePitStop = stopObj;

  if (app.dismissedStopId === stopId || app.openDrawer || app.activeVenueId) {
    els.pitstopToast.hidden = true;
    return;
  }

  const tankCap = app.lastState.tankCap || 36;
  const fuelGal = app.lastState.fuelGal || 0;
  const isCrown = stopObj.kind === 'gas_crown' || stopId === 'quartzsite' || Boolean(stopObj.isFullFill);
  const buyGal =
    stopObj.gallons ??
    stopObj.recommendedGallons ??
    stopObj.buyGal ??
    (tankCap <= 28 ? stopObj.buy26 : stopObj.buy36) ??
    Math.max(4, tankCap - fuelGal);
  const price = Number.isFinite(stopObj.price) ? stopObj.price : null;

  els.pitstopToast.classList.toggle('is-crown', isCrown);
  els.pitstopTag.textContent = isCrown ? '★ CROWN PIT STOP' : stopObj.kind === 'reserve' ? 'LOW RESERVE' : 'PIT STOP';
  els.pitstopPrice.textContent = price ? `$${price.toFixed(3)}/gal` : 'Reserve Top-Up';
  els.pitstopTitle.textContent = stopObj.label || stopObj.name || 'Desert Fuel Stop';
  els.pitstopNote.textContent = stopObj.note || 'Tap to refuel and continue east.';
  els.btnRefuelLabel.textContent =
    stopObj.actionLabel ||
    (isCrown
      ? `Fill Full ${Number(buyGal).toFixed(1)} gal`
      : `Refuel ${Number(buyGal).toFixed(1)} gal`);

  els.pitstopToast.hidden = false;
}

function triggerRefuel() {
  if (!app.game) return;
  const stop = app.activePitStop;
  const ok = app.game.refuelNow?.();
  if (!ok) return;
  els.pitstopToast.hidden = true;
  if (stop) {
    app.dismissedStopId = stop.id || stop.label || 'stop';
    const galVal = stop.gallons ?? stop.recommendedGallons;
    const galStr = Number.isFinite(galVal) ? `+${Number(galVal).toFixed(1)} gal ` : '';
    const priceStr = Number.isFinite(stop.price) ? `@ $${stop.price.toFixed(3)}` : '';
    const savedStr = Number.isFinite(stop.savedVsLa) && stop.savedVsLa >= 1 ? ` · Saved $${stop.savedVsLa.toFixed(2)} vs LA` : '';
    showStatusToast(`✓ Filled ${galStr}${priceStr}${savedStr}`, 'pine');
  } else {
    showStatusToast('✓ Fuel tank topped up', 'pine');
  }
}

// ============================================================================
// 3D VENUE / F-150 INSPECTION CARD & QUICK STRIP
// ============================================================================

function getVenueBadgeClass(venue) {
  const id = (venue.id || '').toLowerCase();
  const badge = (venue.badge || '').toUpperCase();
  if (id === 'garage' || badge.includes('BOOKED')) return 'badge-pine';
  if (id === 'rally' || badge.includes('CLASSIFIED')) return 'badge-crimson';
  if (id === 'truck' || id === 'nightlife' || badge.includes('AFTER')) return 'badge-amber';
  return '';
}

function renderVenueCard(venue) {
  if (!venue) {
    app.activeVenueId = null;
    els.venueCard.hidden = true;
    document.querySelectorAll('.vchip').forEach((c) => c.classList.remove('active'));
    syncBottomChrome();
    return;
  }

  app.activeVenueId = venue.id;
  app.venueStripOpen = true;
  els.pitstopToast.hidden = true;

  const idx = app.venueList.findIndex((v) => v.id === venue.id);
  const badgeCls = getVenueBadgeClass(venue);

  els.venueBadge.textContent = venue.badge || '3D VENUE';
  els.venueBadge.className = `venue-badge${badgeCls ? ' ' + badgeCls : ''}`;
  els.venueName.textContent = venue.name || 'Phoenix Landmark';
  els.venueSubtitle.textContent = venue.subtitle || '';
  els.venueDesc.textContent = venue.description || '';
  els.venueCounter.textContent = `${idx >= 0 ? idx + 1 : 1} / ${app.venueList.length}`;

  // Action links (accepts { label, url|href, primary })
  const fallback = FALLBACK_VENUES.find((v) => v.id === venue.id);
  const actions = Array.isArray(venue.actions) && venue.actions.length > 0
    ? venue.actions
    : (fallback?.actions || []);

  els.venueActions.innerHTML = '';
  if (venue.id === 'truck' && app.truck?.applySpec) {
    const paintBtn = document.createElement('button');
    paintBtn.type = 'button';
    paintBtn.className = 'vact-link is-primary';
    paintBtn.textContent = app.truckPaint === 'vermilion' ? 'Paint: Vermilion Red (Switch)' : 'Paint: Royal Red (Switch)';
    paintBtn.addEventListener('click', () => {
      app.truckPaint = app.truckPaint === 'vermilion' ? 'royal' : 'vermilion';
      app.truck.applySpec({ paintPreset: app.truckPaint });
      paintBtn.textContent = app.truckPaint === 'vermilion' ? 'Paint: Vermilion Red (Switch)' : 'Paint: Royal Red (Switch)';
      showStatusToast(app.truckPaint === 'vermilion' ? 'Ford E4 Vermilion Red' : 'Ford UK Royal Red Metallic');
    });
    els.venueActions.appendChild(paintBtn);

    const bedBtn = document.createElement('button');
    bedBtn.type = 'button';
    bedBtn.className = 'vact-link';
    bedBtn.textContent = app.truckBed === 6.5 ? "Bed: 6.5' (Try 8.0')" : "Bed: 8.0' (Try 6.5')";
    bedBtn.addEventListener('click', () => {
      app.truckBed = app.truckBed === 6.5 ? 8.0 : 6.5;
      app.truck.applySpec({ bedLength: app.truckBed });
      bedBtn.textContent = app.truckBed === 6.5 ? "Bed: 6.5' (Try 8.0')" : "Bed: 8.0' (Try 6.5')";
      showStatusToast(`F-150 Styleside Bed: ${app.truckBed.toFixed(1)} ft`);
    });
    els.venueActions.appendChild(bedBtn);
  }

  actions.forEach((act, aIdx) => {
    const href = act.url || act.href;
    if (!href) return;
    const a = document.createElement('a');
    a.className = `vact-link${act.primary || (aIdx === 0 && act.primary !== false) ? ' is-primary' : ''}`;
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = act.label || 'Open Link →';
    els.venueActions.appendChild(a);
  });

  els.venueCard.classList.remove('is-collapsed');
  els.btnVenueToggle.textContent = '▾';
  els.venueCard.hidden = false;

  document.querySelectorAll('.vchip').forEach((chip) => {
    const isMatch = chip.dataset.venue === venue.id;
    chip.classList.toggle('active', isMatch);
    if (isMatch) {
      chip.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  });

  syncBottomChrome();
}

function handleVenueFocus(venueOrId) {
  if (!venueOrId) {
    app.venueStripOpen = false;
    renderVenueCard(null);
    return;
  }
  const venueObj =
    typeof venueOrId === 'string'
      ? app.venueList.find((v) => v.id === venueOrId) || FALLBACK_VENUES.find((v) => v.id === venueOrId)
      : venueOrId;
  renderVenueCard(venueObj || null);
}

function focusVenueById(venueId) {
  if (!venueId) return;
  closeDrawer();
  app.venueStripOpen = true;
  if (app.game?.focusVenue) {
    app.game.focusVenue(venueId);
  }
  const found = app.venueList.find((v) => v.id === venueId) || FALLBACK_VENUES.find((v) => v.id === venueId);
  if (found) renderVenueCard(found);
}

function stepVenue(delta) {
  if (!app.venueList.length) return;
  const curIdx = app.venueList.findIndex((v) => v.id === app.activeVenueId);
  const nextIdx = (curIdx < 0 ? 0 : curIdx + delta + app.venueList.length) % app.venueList.length;
  focusVenueById(app.venueList[nextIdx].id);
}

function exitVenueMode(targetMode = 'cruise') {
  app.activeVenueId = null;
  app.venueStripOpen = false;
  els.venueCard.hidden = true;
  document.querySelectorAll('.vchip').forEach((c) => c.classList.remove('active'));
  if (app.game) {
    app.game.setMode?.(targetMode);
    app.game.setCameraView?.('chase');
  }
  syncBottomChrome();
}

// ============================================================================
// DRAWER & LAZY MODULE MOUNTING
// ============================================================================

function handleFlyTo(target) {
  closeDrawer();
  if (target == null) return;

  if (typeof target === 'number' && Number.isFinite(target)) {
    exitVenueMode('cruise');
    app.game?.jumpToMile?.(target);
    showStatusToast(`Jumped to Mile ${target.toFixed(1)} · ${getZoneLabel(target)}`, 'amber');
    return;
  }

  if (typeof target === 'string') {
    const key = target.trim().toLowerCase();
    if (app.venueList.some((v) => v.id === key)) {
      focusVenueById(key);
      return;
    }
    if (key in STOP_MILES) {
      const m = STOP_MILES[key];
      exitVenueMode('cruise');
      app.game?.jumpToMile?.(m);
      showStatusToast(`Jumped to ${getZoneLabel(m)} (Mi ${m.toFixed(1)})`, 'amber');
      return;
    }
    const parsed = parseFloat(key);
    if (Number.isFinite(parsed)) {
      exitVenueMode('cruise');
      app.game?.jumpToMile?.(parsed);
    }
    return;
  }

  if (typeof target === 'object') {
    const venueId = target.venueId || target.venue || (app.venueList.some((v) => v.id === target.id) ? target.id : null);
    if (venueId) {
      focusVenueById(venueId);
      return;
    }
    if (Number.isFinite(target.mile)) {
      exitVenueMode('cruise');
      app.game?.jumpToMile?.(target.mile);
      showStatusToast(`Jumped to Mile ${target.mile.toFixed(1)}`, 'amber');
      return;
    }
    if (target.stop && target.stop in STOP_MILES) {
      handleFlyTo(STOP_MILES[target.stop]);
    }
  }
}

function handleInspect3D(venueId) {
  handleFlyTo(venueId);
}

function ensureDrawerMounted(key) {
  if (key === 'fuel' && !app.mounted.fuel) {
    app.mounted.fuel = true;
    try {
      mountFuelStudio(els.paneFuel, (cfg) => {
        if (cfg && app.game?.setFuelConfig) {
          const tankCap = Number(cfg.tankCap ?? cfg.tank ?? 36);
          const mpg = Number(cfg.mpg ?? 14);
          app.game.setFuelConfig({ tankCap, mpg });
          showStatusToast(`3D F-150 synced: ${tankCap} gal · ${mpg} MPG`, 'pine');
        }
      });
    } catch (err) {
      console.error('mountFuelStudio error:', err);
      els.paneFuel.innerHTML = `<p style="padding:16px;color:#544B42;">Could not load Live Fuel Studio.</p>`;
    }
  }

  if (key === 'map' && !app.mounted.map) {
    app.mounted.map = true;
    try {
      app.mapController = mountTopoMap(els.paneMap);
    } catch (err) {
      console.error('mountTopoMap error:', err);
      els.paneMap.innerHTML = `<p style="padding:16px;color:#544B42;">Could not load 2D Topographic Map.</p>`;
    }
  }

  if (key === 'plan' && !app.mounted.plan) {
    app.mounted.plan = true;
    try {
      mountItinerary(els.panePlan, handleFlyTo);
    } catch (err) {
      console.error('mountItinerary error:', err);
      els.panePlan.innerHTML = `<p style="padding:16px;color:#544B42;">Could not load Itinerary.</p>`;
    }
  }

  if (key === 'stay' && !app.mounted.stay) {
    app.mounted.stay = true;
    try {
      mountBasecamp(els.paneStay, handleInspect3D);
    } catch (err) {
      console.error('mountBasecamp error:', err);
      els.paneStay.innerHTML = `<p style="padding:16px;color:#544B42;">Could not load Stay &amp; Park.</p>`;
    }
  }
}

function openDrawer(key) {
  if (!DRAWER_META[key]) return;
  if (app.openDrawer === key) {
    closeDrawer();
    return;
  }

  els.helpPopover.hidden = true;
  els.btnHelp?.setAttribute('aria-expanded', 'false');
  app.openDrawer = key;

  const meta = DRAWER_META[key];
  els.drawerEyebrow.textContent = meta.eyebrow;
  els.drawerTitle.textContent = meta.title;

  document.querySelectorAll('.drawer-pane').forEach((p) => p.classList.remove('active'));
  const targetPane = $(`pane-${key}`);
  if (targetPane) targetPane.classList.add('active');

  els.drawerBackdrop.hidden = false;
  els.appDrawer.hidden = false;
  els.pitstopToast.hidden = true;

  ensureDrawerMounted(key);

  if (els.drawerBody) {
    els.drawerBody.scrollTop = 0;
  }

  if (key === 'map') {
    requestAnimationFrame(() => app.mapController?.invalidateSize?.());
    setTimeout(() => app.mapController?.invalidateSize?.(), 280);
  }

  syncBottomChrome();
}

function closeDrawer() {
  if (!app.openDrawer) return;
  app.openDrawer = null;
  els.drawerBackdrop.hidden = true;
  els.appDrawer.hidden = true;
  syncBottomChrome();
  if (app.activePitStop && !app.activeVenueId) {
    handlePitStop(app.activePitStop);
  }
}

// ============================================================================
// POSTER GALLERY & FULLSCREEN LIGHTBOX
// ============================================================================

function selectPosterPlate(idx) {
  const plate = POSTER_PLATES[idx] || POSTER_PLATES[0];
  app.currentPosterSrc = plate.src;
  els.posterImg.src = plate.src;
  els.posterImg.alt = plate.title;
  els.posterImg.classList.toggle('is-portrait', plate.portrait);
  els.posterPlateTitle.textContent = plate.title;
  els.posterPlateCap.textContent = plate.cap;
  document.querySelectorAll('.ptab').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.art) === idx);
  });
}

function openLightbox(src) {
  els.lbImg.src = src || app.currentPosterSrc;
  els.lightbox.hidden = false;
}

function closeLightbox() {
  els.lightbox.hidden = true;
}

// ============================================================================
// INTERACTIVE CONTROLS WIRING
// ============================================================================

function wireTouchDrivingPad() {
  const activePointers = new Map(); // pointerId -> { btn, key }

  const releasePointer = (pid) => {
    const entry = activePointers.get(pid);
    if (!entry) return;
    activePointers.delete(pid);
    entry.btn.classList.remove('pressed');
    // Only release key if no other finger is holding same key
    const stillHeld = Array.from(activePointers.values()).some((e) => e.key === entry.key);
    if (!stillHeld) {
      app.game?.setTouchInput?.(entry.key, false);
    }
  };

  const releaseAll = () => {
    ['up', 'down', 'left', 'right'].forEach((k) => app.game?.setTouchInput?.(k, false));
    activePointers.forEach(({ btn }) => btn.classList.remove('pressed'));
    activePointers.clear();
  };

  els.touchPad.querySelectorAll('.touch-btn').forEach((btn) => {
    const key = btn.dataset.key;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (app.lastState.mode !== 'drive') {
        app.game?.setMode?.('drive');
      }
      try { btn.setPointerCapture(e.pointerId); } catch {}
      activePointers.set(e.pointerId, { btn, key });
      btn.classList.add('pressed');
      app.game?.setTouchInput?.(key, true);
    });

    btn.addEventListener('pointerup', (e) => releasePointer(e.pointerId));
    btn.addEventListener('pointercancel', (e) => releasePointer(e.pointerId));
    btn.addEventListener('lostpointercapture', (e) => releasePointer(e.pointerId));
  });

  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });
}

function wireRouteScrubber() {
  // Fast-travel milestone buttons
  els.routeScrubber.querySelectorAll('.sstop').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mile = parseFloat(btn.dataset.mile);
      if (!Number.isFinite(mile)) return;
      exitVenueMode('cruise');
      app.game?.jumpToMile?.(mile);
      if (btn.dataset.phoenix === '1') {
        app.venueStripOpen = true;
        syncBottomChrome();
        showStatusToast('Arrived Phoenix Campus · Pick any 3D venue below', 'amber');
      } else {
        showStatusToast(`${getZoneLabel(mile)} · Mi ${mile.toFixed(1)}`);
      }
    });
  });

  // Interactive scrub bar drag
  let dragging = false;
  const scrubFromClientX = (clientX) => {
    const rect = els.scrubberRail.getBoundingClientRect();
    if (!rect.width) return;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const mile = pct * TOTAL_MILES;
    app.game?.jumpToMile?.(mile);
  };

  els.scrubberRail.addEventListener('pointerdown', (e) => {
    dragging = true;
    try { els.scrubberRail.setPointerCapture(e.pointerId); } catch {}
    scrubFromClientX(e.clientX);
  });
  els.scrubberRail.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    scrubFromClientX(e.clientX);
  });
  const endDrag = () => { dragging = false; };
  els.scrubberRail.addEventListener('pointerup', endDrag);
  els.scrubberRail.addEventListener('pointercancel', endDrag);
}

function wireEvents() {
  // Top HUD controls
  els.hudBrandPill.addEventListener('click', () => {
    closeDrawer();
    exitVenueMode('cruise');
    app.game?.jumpToMile?.(0);
    showStatusToast('Studio City Launch · Mi 0.0');
  });

  els.btnFuelPill.addEventListener('click', () => openDrawer('fuel'));

  els.btnMode.addEventListener('click', () => {
    closeDrawer();
    if (app.activeVenueId || app.venueStripOpen || app.lastState.mode === 'orbit') {
      exitVenueMode('drive');
      showStatusToast('Manual Drive Mode · WASD / Touch Pedals');
      return;
    }
    const next = app.lastState.mode === 'drive' ? 'cruise' : 'drive';
    app.game?.setMode?.(next);
    showStatusToast(next === 'drive' ? 'Manual Drive Mode Active' : 'Auto-Cruise Enabled');
    syncBottomChrome();
  });

  els.btnCam.addEventListener('click', () => {
    const cur = app.lastState.cameraView || 'chase';
    const idx = CAMERA_CYCLE.indexOf(cur);
    const next = CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length];
    app.game?.setCameraView?.(next);
    setTextCached(els.btnCamLabel, 'camLbl', CAMERA_LABELS[next]);
    showStatusToast(`Camera: ${CAMERA_LABELS[next]}`);
  });

  els.btnTouchToggle.addEventListener('click', () => {
    const currentlyShown = !els.touchPad.hidden;
    app.touchPadManual = !currentlyShown;
    if (app.touchPadManual) {
      closeDrawer();
      if (app.activeVenueId || app.venueStripOpen) exitVenueMode('drive');
      else if (app.lastState.mode !== 'drive') app.game?.setMode?.('drive');
    }
    syncBottomChrome();
  });

  els.btnAudio.addEventListener('click', () => {
    if (!app.game?.toggleAudio) return;
    app.audioOn = Boolean(app.game.toggleAudio());
    els.btnAudio.classList.toggle('is-active', app.audioOn);
    els.btnAudio.setAttribute('aria-pressed', String(app.audioOn));
    showStatusToast(app.audioOn ? '5.4L V8 Audio ON' : 'Audio Muted');
  });

  els.btnHelp?.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = els.helpPopover.hidden;
    els.helpPopover.hidden = !willOpen;
    els.btnHelp.setAttribute('aria-expanded', String(willOpen));
  });

  document.addEventListener('click', (e) => {
    if (!els.helpPopover.hidden && !els.helpPopover.contains(e.target) && e.target !== els.btnHelp) {
      els.helpPopover.hidden = true;
      els.btnHelp?.setAttribute('aria-expanded', 'false');
    }
  });

  // Pit-Stop buttons
  els.btnRefuel.addEventListener('click', triggerRefuel);
  els.btnPitstopDismiss.addEventListener('click', () => {
    if (app.activePitStop) {
      app.dismissedStopId = app.activePitStop.id || app.activePitStop.label || 'stop';
    }
    els.pitstopToast.hidden = true;
  });

  // Venue Card & Quick Strip
  els.btnVenueToggle.addEventListener('click', () => {
    const collapsed = els.venueCard.classList.toggle('is-collapsed');
    els.btnVenueToggle.textContent = collapsed ? '▴' : '▾';
  });
  els.btnVenueClose.addEventListener('click', () => exitVenueMode('cruise'));
  els.btnBackDrive.addEventListener('click', () => exitVenueMode('cruise'));
  els.btnVenuePrev.addEventListener('click', () => stepVenue(-1));
  els.btnVenueNext.addEventListener('click', () => stepVenue(1));

  els.venueStrip.querySelectorAll('.vchip').forEach((chip) => {
    chip.addEventListener('click', () => focusVenueById(chip.dataset.venue));
  });

  // Bottom App Dock
  document.querySelectorAll('.dock-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dockKey = btn.dataset.dock;
      if (dockKey === 'drive') {
        if (app.openDrawer) {
          closeDrawer();
          return;
        }
        if (app.activeVenueId || app.venueStripOpen || app.lastState.mode === 'orbit') {
          exitVenueMode('cruise');
          showStatusToast('Highway View · Auto-Cruise');
          return;
        }
        const next = app.lastState.mode === 'drive' ? 'cruise' : 'drive';
        app.game?.setMode?.(next);
        showStatusToast(next === 'drive' ? 'Manual Drive Mode' : 'Auto-Cruise Mode');
        syncBottomChrome();
        return;
      }

      if (dockKey === 'venues') {
        closeDrawer();
        if (app.venueStripOpen && app.activeVenueId) {
          exitVenueMode('cruise');
          return;
        }
        app.venueStripOpen = true;
        focusVenueById(app.activeVenueId || 'pcc');
        return;
      }

      openDrawer(dockKey);
    });
  });

  // Drawer close controls
  els.btnDrawerClose.addEventListener('click', closeDrawer);
  els.drawerBackdrop.addEventListener('click', closeDrawer);

  // Poster gallery controls
  document.querySelectorAll('.ptab').forEach((btn) => {
    btn.addEventListener('click', () => selectPosterPlate(Number(btn.dataset.art)));
  });
  els.posterMat.addEventListener('click', () => openLightbox(app.currentPosterSrc));
  els.btnPosterZoom.addEventListener('click', () => openLightbox(app.currentPosterSrc));
  els.lightbox.addEventListener('click', closeLightbox);
  els.btnLbClose.addEventListener('click', (e) => {
    e.stopPropagation();
    closeLightbox();
  });

  // Escape key closes overlays cleanly without conflicting with game-engine driving keys
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!els.lightbox.hidden) {
      closeLightbox();
    } else if (!els.helpPopover.hidden) {
      els.helpPopover.hidden = true;
      els.btnHelp?.setAttribute('aria-expanded', 'false');
    } else if (app.openDrawer) {
      closeDrawer();
    } else if (app.activeVenueId || app.venueStripOpen) {
      exitVenueMode('cruise');
    }
  });

  wireTouchDrivingPad();
  wireRouteScrubber();
  window.addEventListener('resize', syncBottomChrome);
}

// ============================================================================
// BOOTSTRAP 3D WORLD & ENGINE
// ============================================================================

function hideBootScreen() {
  if (!els.bootScreen) return;
  els.bootBarFill.style.width = '100%';
  els.bootScreen.classList.add('fade-out');
  setTimeout(() => {
    els.bootScreen.hidden = true;
  }, 480);
}

function bootstrap() {
  wireEvents();

  // Reference verified tripData export gracefully
  if (tripData?.STATIONS?.length) {
    els.bootStatus.textContent = 'Building 406.2-mile Sonoran corridor & F-150…';
  }
  els.bootBarFill.style.width = '55%';

  try {
    const world = createDesertWorld(THREE);
    els.bootBarFill.style.width = '72%';
    els.bootStatus.textContent = 'Assembling 2009 Ford F-150 & Phoenix 3D venues…';

    const truck = createF150Truck(THREE);
    const venues = createVenues(THREE, world.phoenixHubOrigin);

    app.world = world;
    app.truck = truck;
    app.venues = venues;
    if (Array.isArray(venues?.venues) && venues.venues.length > 0) {
      app.venueList = venues.venues;
    }

    els.bootBarFill.style.width = '90%';
    els.bootStatus.textContent = 'Starting 3D driving engine…';

    app.game = createDesertGame({
      canvas: els.canvas,
      THREE,
      OrbitControls,
      world,
      truck,
      venues,
      onHudUpdate: handleHudUpdate,
      onPitStop: handlePitStop,
      onVenueFocus: handleVenueFocus
    });

    const initialState = app.game?.getState?.();
    if (initialState) handleHudUpdate(initialState);
    syncBottomChrome();

    requestAnimationFrame(() => {
      requestAnimationFrame(hideBootScreen);
    });
  } catch (err) {
    console.error('3D initialization error:', err);
    els.bootScreen.hidden = true;
    els.webglFallback.hidden = false;
    els.webglFallbackMsg.textContent =
      'WebGL could not initialize on this browser. All Live Fuel charts, 2D Topo Map, Itinerary, Stay & Park, and Poster drawers are ready below.';
    syncBottomChrome();
  }
}

bootstrap();

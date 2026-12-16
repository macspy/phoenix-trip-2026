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
// CONSTANTS & VERIFIED WORLD METADATA
// ============================================================================

const TOTAL_MILES = 406.2;
const BORDER_MILE = 240.6;
const LA_METRO_REG87_PRICE = 5.255;
const CAMERA_CYCLE = ['chase', 'cab', 'hood', 'orbit', 'bird'];
const CAMERA_LABELS = {
  chase: 'Chase',
  cab: 'In-Cab',
  hood: 'Hood',
  engine: '5.4L V8',
  orbit: 'Orbit',
  bird: 'Bird'
};
const CHECKLIST_STORAGE_KEY = 'desert_run_checks_v3';
const COMPASS_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const STOP_MILES = {
  start: 0,
  studiocity: 0,
  studio_city: 0,
  burbank: 7.5,
  gorgonio: 102.0,
  sangorgonio: 102.0,
  palmdesert: 128.8,
  coachella: 142.9,
  boxcanyon: 158.0,
  border: 240.6,
  quartzsite: 257.2,
  wickenburg: 349.8,
  phoenix: 406.2
};

const REAL_LOCATION_SHORT_LABELS = {
  studio_city: 'Studio City',
  burbank: 'Costco Burbank',
  gorgonio: 'San Gorgonio',
  palmdesert: 'Costco Palm Desert',
  coachella: "Love's Coachella",
  quartzsite: "Love's Quartzsite",
  wickenburg: 'Wickenburg',
  garage: 'Central Station',
  pcc: 'PCC North',
  sonesta: 'Sonesta Camelback',
  hie: 'HIE Airport N'
};

const FALLBACK_REAL_LOCATIONS = [
  { id: 'studio_city', name: 'Studio City — Ventura Blvd', lat: 34.1436, lon: -118.3965, elev: 194, heading: 90, mile: 0.0, tag: 'LAUNCH · LA' },
  { id: 'burbank', name: 'Costco #677 Burbank', lat: 34.1835, lon: -118.3278, elev: 186, heading: 90, mile: 7.5, tag: 'STOP 01 · CA' },
  { id: 'gorgonio', name: 'San Gorgonio Wind Pass', lat: 33.9258, lon: -116.6480, elev: 396, heading: 105, mile: 102.0, tag: 'SCENIC PASS' },
  { id: 'palmdesert', name: 'Costco #441 Palm Desert', lat: 33.7997, lon: -116.3924, elev: 85, heading: 110, mile: 128.8, tag: 'STOP 02 · CA' },
  { id: 'coachella', name: "Love's #207 Coachella", lat: 33.7042, lon: -116.1704, elev: -22, heading: 115, mile: 142.9, tag: '24/7 CA UPSET' },
  { id: 'quartzsite', name: "Love's #286 Quartzsite", lat: 33.6584, lon: -114.2298, elev: 268, heading: 90, mile: 257.2, tag: '★ CROWN STOP · AZ' },
  { id: 'wickenburg', name: 'Historic Wickenburg, AZ', lat: 33.9686, lon: -112.7296, elev: 639, heading: 135, mile: 349.8, tag: 'SCENIC US-60' },
  { id: 'garage', name: "Central Station Garage (8'2\")", lat: 33.4517, lon: -112.0740, elev: 331, heading: 180, mile: 406.2, tag: 'BOOKED GARAGE' },
  { id: 'pcc', name: 'Phoenix Convention Center North', lat: 33.4494, lon: -112.0695, elev: 331, heading: 90, mile: 406.2, tag: 'AMERICAFEST 2026' },
  { id: 'sonesta', name: 'Sonesta Select Camelback', lat: 33.5091, lon: -112.0372, elev: 360, heading: 90, mile: 406.2, tag: 'BOOKED HOTEL ✓' },
  { id: 'hie', name: 'Holiday Inn Express Airport N', lat: 33.4566, lon: -111.9866, elev: 350, heading: 270, mile: 406.2, tag: 'RUNNER-UP' }
];

const TOD_LABELS = {
  auto: 'Auto',
  morning: 'Morning',
  noon: 'Noon',
  golden: 'Golden Hour',
  night: 'Night'
};

const FAST_TRAVEL_STATIONS = [
  {
    id: 'burbank',
    mile: 7.5,
    badge: 'OPTIONAL LA SPLASH · EXIT 146B',
    title: 'Costco #677 Burbank',
    price: '$4.839 Reg 87',
    sub: '1051 W Burbank Blvd · Optional fuel-only top-up (not the tire stop) · Splash 11–12g.'
  },
  {
    id: 'palmdesert',
    mile: 128.8,
    badge: 'ALT CA FUEL · I-10 EXIT 131',
    title: 'Costco #441 Palm Desert',
    price: '$4.159 Reg 87',
    sub: '72800 Dinah Shore Dr · Cheapest CA Reg 87 (-30¢ vs IE) · Solar carports & restrooms.'
  },
  {
    id: 'coachella',
    mile: 142.9,
    badge: 'PRIMARY CA FUEL + TIRES · EX 146',
    title: "Love's #207 Coachella",
    price: '$3.989* Net',
    sub: "45-761 Dillon Rd · 24/7 fuel, food, restroom & tire PSI check (air pump listed) · Love's App + PayPal 5%!"
  },
  {
    id: 'quartzsite',
    mile: 257.2,
    badge: '★ CROWN STOP · I-10 EXIT 17',
    title: "Love's #286 Quartzsite, AZ",
    price: '$2.849* Net',
    crown: true,
    sub: "760 S Quartzsite Blvd · Pure Reg 87 (NO E15!) · Walk-in C-store, Subway & Chester's · Fill 100%!"
  }
];

const PUMP_STATION_CATALOG = {
  burbank: {
    stationId: 'burbank',
    brand: 'costco',
    brandBadge: 'COSTCO GASOLINE',
    stationName: 'Costco #677 Burbank',
    address: '1051 W Burbank Blvd · I-5 Exit 146B',
    regularPrice: 4.839,
    lovesDiscountedPrice: 4.839,
    targetSplash36: 11.0,
    targetSplash26: 11.0,
    isE15Trap: false
  },
  palmdesert: {
    stationId: 'palmdesert',
    brand: 'costco',
    brandBadge: 'COSTCO GASOLINE',
    stationName: 'Costco #441 Palm Desert',
    address: '72800 Dinah Shore Dr · I-10 Exit 131',
    regularPrice: 4.159,
    lovesDiscountedPrice: 4.159,
    targetSplash36: 9.2,
    targetSplash26: 9.2,
    isE15Trap: false
  },
  coachella: {
    stationId: 'coachella',
    brand: 'loves',
    brandBadge: "LOVE'S TRAVEL STOP",
    stationName: "Love's #207 Coachella",
    address: '45761 Dillon Rd · I-10 Exit 146',
    regularPrice: 4.299,
    lovesDiscountedPrice: 4.199,
    targetSplash36: 10.0,
    targetSplash26: 10.0,
    isE15Trap: false
  },
  quartzsite: {
    stationId: 'quartzsite',
    brand: 'loves',
    brandBadge: "LOVE'S TRAVEL STOP ★",
    stationName: "Love's #286 Quartzsite",
    address: '760 S Quartzsite Blvd · I-10 Exit 17',
    regularPrice: 3.099,
    lovesDiscountedPrice: 2.999,
    targetSplash36: 32.0,
    targetSplash26: 22.0,
    isE15Trap: false,
    isCrown: true
  },
  pilot_e15: {
    stationId: 'pilot_e15',
    brand: 'pilot',
    brandBadge: 'PILOT #328 · [E15] LOCKOUT',
    stationName: 'Pilot #328 Quartzsite',
    address: '1201 W Main St · I-10 Exit 17',
    regularPrice: 3.090,
    lovesDiscountedPrice: 3.090,
    targetSplash36: 0,
    targetSplash26: 0,
    isE15Trap: true
  }
};

const FALLBACK_HIGHWAY_SEGMENTS = [
  { maxMile: 5.5, shield: 'VENTURA BLVD', name: 'Ventura Blvd · Studio City', nextExit: 'US-101 / SR-134 E ON-RAMP' },
  { maxMile: 6.8, shield: 'US-101 E', name: 'US-101 Ventura Freeway', nextExit: 'SR-134 E / I-5 N BURBANK' },
  { maxMile: 12.0, shield: 'I-5 N', name: 'Golden State Fwy · Burbank', nextExit: 'EXIT 146B · COSTCO #677' },
  { maxMile: 24.0, shield: 'SR-134 E', name: 'Ventura Fwy · Glendale / Pasadena', nextExit: 'I-210 E FOOTHILL FWY' },
  { maxMile: 65.0, shield: 'I-210 E', name: 'Foothill Fwy · San Gabriel Valley', nextExit: 'I-10 E SAN BERNARDINO' },
  { maxMile: 132.0, shield: 'I-10 E', name: 'I-10 East · San Gorgonio / Desert', nextExit: 'EXIT 131 · COSTCO #441' },
  { maxMile: 148.0, shield: 'I-10 E', name: 'I-10 East · Coachella Valley', nextExit: "EXIT 146 · LOVE'S #207" },
  { maxMile: 240.6, shield: 'I-10 E', name: 'I-10 East · Mojave / Blythe', nextExit: 'COLORADO RIVER · AZ LINE' },
  { maxMile: 270.0, shield: 'I-10 E', name: 'I-10 East · Quartzsite, AZ', nextExit: "EXIT 17 · LOVE'S #286" },
  { maxMile: 382.0, shield: 'US-60 E', name: 'Scenic US-60 · Salome / Wickenburg', nextExit: 'HISTORIC WICKENBURG / LOOP 303' },
  { maxMile: 400.5, shield: 'I-10 E', name: 'I-10 East · Valley of the Sun', nextExit: 'EXIT 145A · 7TH ST / CENTRAL' },
  { maxMile: 999, shield: 'DOWNTOWN PHX', name: 'Downtown Phoenix · Central Ave', nextExit: "CENTRAL STATION 8'2\" / PCC N" }
];

const LOCATION_ZONES = [
  { maxMile: 5.2, id: 'studiocity', kicker: 'LOS ANGELES COUNTY · CA', title: 'STUDIO CITY — VENTURA BLVD', sub: '2009 F-150 4×4 · US-101 / SR-134 East Launch', short: 'Studio City' },
  { maxMile: 14.5, id: 'burbank', kicker: 'I-5 EXIT 146B · BURBANK, CA', title: 'COSTCO GAS #677 — BURBANK', sub: 'Regular 87 · $4.839 · Splash 11–12 gal only', short: 'Burbank' },
  { maxMile: 74, id: 'ie', kicker: 'I-210 / I-10 EAST · CALIFORNIA', title: 'SAN GABRIEL FOOTHILLS & IE', sub: 'Heading east toward San Gorgonio Wind Pass', short: 'Inland Empire' },
  { maxMile: 118, id: 'sangorgonio', kicker: 'I-10 EAST · ELEV 2,600 FT', title: 'SAN GORGONIO WIND PASS', sub: 'Mt. San Jacinto · Whitewater Rest Area CLOSED', short: 'Wind Pass' },
  { maxMile: 136, id: 'palmdesert', kicker: 'I-10 EXIT 131 · DINAH SHORE DR', title: 'COSTCO GAS #441 — PALM DESERT', sub: 'Cheapest CA Regular 87 · $4.159 · Restrooms', short: 'Palm Desert' },
  { maxMile: 152, id: 'coachella', kicker: 'I-10 EXIT 146 · DILLON RD', title: "LOVE'S TRAVEL STOP #207 — COACHELLA", sub: "Regular 87 · $4.299 ($3.989 Net) · Walk-In + Carl's Jr.", short: 'Coachella' },
  { maxMile: 234, id: 'mojave', kicker: 'I-10 EAST · COLORADO DESERT', title: 'MECCA HILLS & MOJAVE CORRIDOR', sub: 'Box Canyon Rd CLOSED (flood) · Stay on I-10 E', short: 'Mojave I-10' },
  { maxMile: 249, id: 'border', kicker: 'CALIFORNIA / ARIZONA STATE LINE', title: 'COLORADO RIVER — ENTERING ARIZONA', sub: 'Instant -$1.70/gal Tax Cliff Ahead · MST (+1 Hr)', short: 'AZ Border' },
  { maxMile: 274, id: 'quartzsite', kicker: 'I-10 EXIT 17 · QUARTZSITE, AZ', title: "LOVE'S TRAVEL STOP #286 — QUARTZSITE", sub: "★ Crown Stop · $3.099 ($2.849 Net) · Skip Pilot [E15]!", short: 'Quartzsite' },
  { maxMile: 334, id: 'us60', kicker: 'I-10 EXIT 31 BRENDA · SCENIC US-60', title: 'SONORAN SAGUARO HIGHWAY — US-60', sub: 'Salome & Aguila · Stratified Mesas (+$4.38 vs I-10)', short: 'Scenic US-60' },
  { maxMile: 368, id: 'wickenburg', kicker: 'US-60 / US-93 · MARICOPA COUNTY', title: 'HISTORIC WICKENBURG, AZ', sub: 'Western Brick Strip · Coffee Stop Only (Do Not Refuel)', short: 'Wickenburg' },
  { maxMile: 398, id: 'approach', kicker: 'US-60 / I-10 EAST · PHOENIX METRO', title: 'VALLEY OF THE SUN APPROACH', sub: 'Exit 145A 7th St → Polk St → Central Station 8\'2"', short: 'PHX Approach' },
  { maxMile: 999, id: 'phoenix', kicker: 'DOWNTOWN PHOENIX · ARIZONA', title: 'PHOENIX CAMPUS & BASECAMP', sub: 'Central Station 8\'2" (Booked) · PCC North · Sonesta · Rally III', short: 'Phoenix' }
];

const DRAWER_META = {
  travel: {
    icon: '📍',
    eyebrow: 'OPEN-WORLD FAST TRAVEL',
    title: 'Gas Stations, Route & Phoenix',
    submeta: 'DRIVE UNDER ANY CANOPY OR WALK INSIDE EVERY BUILDING',
    artifact: 'travel',
    paneKey: 'travel'
  },
  fuel: {
    icon: '📱',
    eyebrow: 'DASH VENT · IPHONE FUEL COMPUTER',
    title: 'Fuel Arbitrage & GasBuddy',
    submeta: "COSTCO #677 · COSTCO #441 · LOVE'S #286 ($2.849 NET)",
    artifact: 'fuel',
    paneKey: 'fuel'
  },
  map: {
    icon: '🗺️',
    eyebrow: 'PASSENGER SEAT · ROAD ATLAS',
    title: 'Southwest Route Atlas (LA → PHX)',
    submeta: '34°08′N 118°24′W → 33°27′N 112°04′W · SCENIC US-60',
    artifact: 'map',
    paneKey: 'map'
  },
  plan: {
    icon: '📋',
    eyebrow: 'CENTER CONSOLE · FIELD CLIPBOARD',
    title: 'Wed–Mon Plan & F-150 Checklist',
    submeta: 'DEC 16–21, 2026 · LIVE 3D DASHBOARD OIL SYNC',
    artifact: 'plan',
    paneKey: 'plan'
  },
  stay: {
    icon: '🏨',
    eyebrow: 'GLOVEBOX FOLDER · PHOENIX BASECAMP',
    title: 'Hotels, Booked Garage & Rally III',
    submeta: 'CENTRAL STATION 8′2″ BOOKED · SONESTA SELECT BOOKED · SUITS',
    artifact: 'stay',
    paneKey: 'stay'
  },
  visor: {
    icon: '🅿️',
    eyebrow: 'OVERHEAD SUN VISOR · BOOKED PASS',
    title: 'Central Station 8′2″ Pass & Basecamp',
    submeta: 'QUAD-FOLD 4×24 HR QR PASS · 300 N CENTRAL AVE',
    artifact: 'visor',
    paneKey: 'stay'
  },
  poster: {
    icon: '🖼️',
    eyebrow: 'SUN-VISOR PRINT PORTFOLIO',
    title: 'Vintage WPA Poster & Plates',
    submeta: 'UNCROPPED 3:4 PRINT + 3 TACTICAL PLATES',
    artifact: 'poster',
    paneKey: 'poster'
  }
};

const CAB_HOVER_LABELS = {
  radio: 'Click to Tune 2009 Ford Stereo',
  radio_next: 'Click to Tune Next FM Station',
  radio_toggle: 'Click to Toggle Ford Stereo',
  map: 'Grab 2D Southwest Road Atlas',
  plan: 'Grab Leather Trip Clipboard',
  fuel_phone: 'Open Dash Vent Fuel Phone',
  visor_pass: 'Flip Down Visor Parking Pass',
  glovebox: 'Open Glovebox Hotels Folder',
  hood_latch: 'Pull Hood Release · Inspect 5.4L V8'
};

const CAB_LOOK_TO_DRAWER = {
  map: { drawer: 'map', tip: 'Looking at Road Atlas · Click it (or tap Atlas again) to unfold' },
  plan: { drawer: 'plan', tip: 'Looking at Clipboard · Click it (or tap Clipboard again) to open' },
  fuel_phone: { drawer: 'fuel', tip: 'Looking at Dash Phone · Click it (or tap Fuel again) to open' },
  visor_pass: { drawer: 'visor', tip: 'Looking at Sun Visor · Click it (or tap Visor again) to flip down' },
  glovebox: { drawer: 'stay', tip: 'Looking at Glovebox · Click it (or tap Glovebox again) to open' }
};

const ENGINE_PART_CATALOG = {
  triton_v8: {
    title: '5.4L Triton V8 3-Valve',
    info: '310 hp · 365 lb-ft · 13–14 MPG hwy · 36-gal tank = 468–504 mi range across the Sonoran desert.'
  },
  oil_dipstick: {
    title: 'Oil Dipstick & SAE 5W-20 Cap',
    info: '11+ months since last recorded oil service — critical for 5.4L 3V cam phasers. Verify level & pack 2 spare quarts of 5W-20 before Studio City launch!'
  },
  fuse_27: {
    title: 'Battery Junction Box · Fuse #27 (20A)',
    info: 'Ford TSB 15-0137: 2009–2014 F-150 fuel-pump relay fuse can overheat/melt on long highway runs. Inspect slot for browning & pack spare 20A fuses or relocate kit!'
  },
  intake: {
    title: 'Cold Air Intake & Throttle Body',
    info: "Pure Regular 87 Octane ONLY — skip Pilot #328 Quartzsite [E15] pumps and fill 100% full at Love's #286 across Exit 17!"
  },
  battery: {
    title: 'Motorcraft Group 65 12V Battery',
    info: '650 CCA — inspect terminals & cold-cranking health before 30°F–40°F desert nights in Quartzsite and Phoenix.'
  },
  coolant: {
    title: 'Coolant Degas Tank (16 PSI)',
    info: 'Verify Motorcraft Gold coolant level before the San Gorgonio climb and wide-open Scenic US-60 desert stretch!'
  }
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
    id: 'garage',
    name: "Central Station Garage (8'2\")",
    subtitle: '300 N Central Ave · BOOKED 4×24 hr',
    badge: 'BOOKED ✓',
    booked: true,
    bearingNote: 'NW Downtown Core (Central Ave & W Polk St) · 6-min walk W of PCC',
    description: 'Paid covered F-150 garage 6 min from PCC. Drive down the W Polk St south ramp or walk up to scan the animated QR entry gate.',
    actions: [
      { label: 'Quad-Fold QR PDF (Drive) →', url: 'https://drive.google.com/file/d/1Pztr30t9GfMkhxDhq1U2PeNLJL0jOW7T/view', primary: true },
      { label: 'Google Maps Ramp', url: 'https://www.google.com/maps/dir/?api=1&destination=300+N+Central+Ave,+Phoenix,+AZ+85004&travelmode=driving' }
    ]
  },
  {
    id: 'pcc',
    name: 'Phoenix Convention Center North',
    subtitle: 'AmericaFest 2026 · Dec 17–20',
    badge: 'MAIN VENUE',
    bearingNote: '2 blocks E & 1 block S of Central Station · 6-min walk',
    description: '100 N 3rd St · Walk straight inside the glass North Atrium for Clear-Bag security lanes (≤12"×6"×12") & early badge check-in.',
    actions: [{ label: 'AmFest Portal →', url: 'https://tpevents.tpusa.com/e/americafest-2026', primary: true }]
  },
  {
    id: 'sonesta',
    name: 'Sonesta Select Camelback',
    subtitle: 'BOOKED ✓ · Deluxe King · $561.28 incl. tax',
    badge: 'BOOKED ✓',
    booked: true,
    bearingNote: '6.3 mi NNE of Downtown via SR-51 N · 12-min cruise',
    description: '2101 E Camelback Rd (Biltmore) · Check-in Wed 4 PM / Out Mon 11 AM · Walk inside the travertine lobby, Commons Bar & turquoise courtyard pool!',
    actions: [
      { label: 'Navigate to Sonesta →', url: 'https://www.google.com/maps/dir/?api=1&destination=Sonesta+Select+Phoenix+Camelback,+2101+E+Camelback+Rd,+Phoenix,+AZ+85016&travelmode=driving', primary: true },
      { label: 'Hotel Info', url: 'https://www.sonesta.com/sonesta-select/az/phoenix/sonesta-select-phoenix-camelback' }
    ]
  },
  {
    id: 'hie',
    name: 'Holiday Inn Express Airport North',
    subtitle: '#2 Upgrade · $669 · Free Hot Breakfast',
    badge: '#2 PICK',
    bearingNote: '5.8 mi due E of Downtown via E Washington St · 10-min cruise',
    description: '800 N 44th St · 4.5★ · Walk into the Formula Blue lobby & Express Start hot breakfast bar + free open-air F-150 lot.',
    actions: [
      { label: 'IHG Direct ($669) →', url: 'https://www.ihg.com/holidayinnexpress/hotels/us/en/phoenix/phxne/hoteldetail', primary: true }
    ]
  },
  {
    id: 'nightlife',
    name: 'Downtown Nightlife & Arena',
    subtitle: 'Cornish Pasty 2 AM · Valley Bar · Last Exit Live',
    badge: 'AFTER HOURS',
    bearingNote: '1–2 blocks S/SW of Central Station · Arena 2 blocks S of PCC',
    description: 'Walk inside Cornish Pasty pub (7 W Monroe, till 2 AM) & Valley Bar neon alley speakeasy (130 N Central) right beside Central Station.',
    actions: [
      { label: 'RSVP Delphica Thu →', url: 'https://luma.com/delphica-ysni', primary: true },
      { label: 'Last Exit Live Fri', url: 'https://www.eventbrite.com/e/llama-tickets-2003694216339' }
    ]
  },
  {
    id: 'rally',
    name: 'Fuentes Rally III (Classified)',
    subtitle: 'Sat Dec 19 · 8:00–11:59 PM MST',
    badge: 'CLASSIFIED',
    bearingNote: 'SE Metro Phoenix · Exact venue drops 24–72 hrs prior',
    description: 'Order confirmed · Walk between the 3 crimson monoliths into the obsidian VIP entry hall. Gov photo ID required; pockets-only.',
    actions: []
  },
  {
    id: 'truck',
    name: 'Your 2009 F-150 4×4',
    subtitle: 'XL SuperCab · Vermilion Red · 5.4L V8',
    badge: 'YOUR RIG',
    bearingNote: 'Free-Roam 4×4 · Sit inside cab, pop hood, or drive anywhere',
    description: '12th-gen SuperCab 4×4 outfitted for 406 miles of open Sonoran highway and 8\'2" downtown Phoenix clearance.',
    actions: []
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
  webglRecoveryToast: $('webgl-recovery-toast'),
  webglRecoveryText: $('webgl-recovery-text'),
  btnWebglReload: $('btn-webgl-reload'),

  btnMode: $('btn-mode'),
  btnModeLabel: $('btn-mode-label'),
  btnCab: $('btn-cab'),
  btnCabLabel: $('btn-cab-label'),
  btnWalk: $('btn-walk'),
  btnWalkLabel: $('btn-walk-label'),
  btnHood: $('btn-hood'),
  btnHoodLabel: $('btn-hood-label'),
  btnTravel: $('btn-travel'),
  btnTravelLabel: $('btn-travel-label'),
  btnReal3d: $('btn-real3d'),
  btnReal3dLabel: $('btn-real3d-label'),

  real3dLocBar: $('real3d-loc-bar'),
  real3dLocChips: $('real3d-loc-chips'),
  real3dAttribution: $('real3d-attribution'),
  real3dAttributionText: $('real3d-attribution-text'),

  btnPhone: $('btn-phone'),
  btnCam: $('btn-cam'),
  btnCamLabel: $('btn-cam-label'),
  btnGraphics: $('btn-graphics'),
  btnGraphicsLabel: $('btn-graphics-label'),
  btnPointerLock: $('btn-pointer-lock'),
  btnPointerLockLabel: $('btn-pointer-lock-label'),
  btnAudio: $('btn-audio'),
  btnTouchToggle: $('btn-touch-toggle'),
  btnHelp: $('btn-help'),
  helpPopover: $('help-popover'),

  graphicsPopover: $('graphics-popover'),
  gfxQualityBadge: $('gfx-quality-badge'),
  gfxStatsReadout: $('gfx-stats-readout'),
  btnGraphicsClose: $('btn-graphics-close'),

  radioTuner: $('radio-tuner'),
  radioFreq: $('radio-freq'),
  radioName: $('radio-name'),
  btnRadioPrev: $('btn-radio-prev'),
  btnRadioNext: $('btn-radio-next'),
  btnRadioOff: $('btn-radio-off'),

  locationBanner: $('location-banner'),
  locKicker: $('loc-kicker'),
  locTitle: $('loc-title'),
  locSub: $('loc-sub'),
  statusToast: $('status-toast'),
  drivePrompt: $('drive-prompt'),
  drivePromptText: $('drive-prompt-text'),
  cabHoverPill: $('cab-hover-pill'),
  cabHoverLabel: $('cab-hover-label'),
  pointerLockReticle: $('pointer-lock-reticle'),
  pointerLockPill: $('pointer-lock-pill'),

  minimapWrap: $('minimap-wrap'),
  minimapCanvas: $('minimap-canvas'),
  minimapZone: $('minimap-zone'),
  hudCompassDir: $('hud-compass-dir'),
  hudCompassDeg: $('hud-compass-deg'),

  hudBr: $('hud-br'),
  telSpeedPill: $('tel-speed-pill'),
  hudSpeed: $('hud-speed'),
  hudSpeedUnit: $('hud-speed-unit'),
  hudGears: $('hud-gears'),
  btnFuelPill: $('btn-fuel-pill'),
  hudFuelFill: $('hud-fuel-fill'),
  hudFuelText: $('hud-fuel-text'),
  hudHwyRow: $('hud-hwy-row'),
  hudHwyShield: $('hud-hwy-shield'),
  hudNextExit: $('hud-next-exit'),
  hudZone: $('hud-zone'),
  hudMile: $('hud-mile'),
  hudClock: $('hud-clock'),

  pumpHud: $('pump-hud'),
  pumpDollars: $('pump-dollars'),
  pumpGallons: $('pump-gallons'),
  pumpUnitPrice: $('pump-unit-price'),
  btnPumpStop: $('btn-pump-stop'),

  walkInteractPill: $('walk-interact-pill'),
  walkInteractKey: $('walk-interact-key'),
  walkInteractText: $('walk-interact-text'),

  pitstopToast: $('pitstop-toast'),
  pitstopTag: $('pitstop-tag'),
  pitstopPrice: $('pitstop-price'),
  pitstopTitle: $('pitstop-title'),
  pitstopNote: $('pitstop-note'),
  btnRefuel: $('btn-refuel'),
  btnRefuelLabel: $('btn-refuel-label'),
  btnPitWalk: $('btn-pit-walk'),
  btnPitstopDismiss: $('btn-pitstop-dismiss'),

  cabStrip: $('cab-strip'),

  venueCard: $('venue-card'),
  venueBadge: $('venue-badge'),
  venueName: $('venue-name'),
  venueSubtitle: $('venue-subtitle'),
  venueBearing: $('venue-bearing'),
  venueBearingText: $('venue-bearing-text'),
  venueDesc: $('venue-desc'),
  venueActions: $('venue-actions'),
  venueCounter: $('venue-counter'),
  btnVenueToggle: $('btn-venue-toggle'),
  btnVenueClose: $('btn-venue-close'),
  btnVenuePrev: $('btn-venue-prev'),
  btnVenueNext: $('btn-venue-next'),
  btnBackDrive: $('btn-back-drive'),

  engineCard: $('engine-card'),
  engineRpm: $('engine-rpm'),
  enginePartTitle: $('engine-part-title'),
  enginePartInfo: $('engine-part-info'),
  enginePartChips: $('engine-part-chips'),
  btnEngineClose: $('btn-engine-close'),
  btnEngineRev: $('btn-engine-rev'),
  btnEngineOilCheck: $('btn-engine-oil-check'),
  btnEngineCloseHood: $('btn-engine-close-hood'),

  touchPad: $('touch-pad'),
  touchBrakeLbl: $('touch-brake-lbl'),
  touchBrakeSub: $('touch-brake-sub'),
  touchGasLbl: $('touch-gas-lbl'),

  phoneBackdrop: $('phone-backdrop'),
  tripPhone: $('trip-phone'),
  phoneClock: $('phone-clock'),
  btnPhoneClose: $('btn-phone-close'),
  btnPhoneTravel: $('btn-phone-travel'),
  btnPhoneRadio: $('btn-phone-radio'),

  drawerBackdrop: $('drawer-backdrop'),
  appDrawer: $('app-drawer'),
  drawerBody: $('drawer-body'),
  artifactBadgeIc: $('artifact-badge-ic'),
  drawerEyebrow: $('drawer-eyebrow'),
  drawerTitle: $('drawer-title'),
  drawerSubmeta: $('drawer-submeta'),
  drawerCloseLbl: $('drawer-close-lbl'),
  btnDrawerClose: $('btn-drawer-close'),

  paneTravel: $('pane-travel'),
  ftMileReadout: $('ft-mile-readout'),
  scrubberRail: $('scrubber-rail'),
  scrubberFill: $('scrubber-fill'),
  scrubberThumb: $('scrubber-thumb'),
  ftStationsGrid: $('ft-stations-grid'),
  ftVenuesGrid: $('ft-venues-grid'),

  paneFuel: $('pane-fuel'),
  paneMap: $('pane-map'),
  panePlan: $('pane-plan'),
  panePlanContent: $('pane-plan-content'),
  planOilBanner: $('plan-oil-banner'),
  planOilText: $('plan-oil-text'),
  btnJumpChecklist: $('btn-jump-checklist'),
  paneStay: $('pane-stay'),
  paneStayContent: $('pane-stay-content'),
  visorPassHero: $('visor-pass-hero'),
  btnVisorDriveGarage: $('btn-visor-drive-garage'),
  btnVisorWalkGarage: $('btn-visor-walk-garage'),
  btnVisorOpenPoster: $('btn-visor-open-poster'),
  panePoster: $('pane-poster'),

  posterMat: $('poster-mat'),
  posterImg: $('poster-img'),
  posterPlateTitle: $('poster-plate-title'),
  posterPlateCap: $('poster-plate-cap'),
  btnPosterZoom: $('btn-poster-zoom'),

  lightbox: $('lightbox'),
  lbImg: $('lb-img'),
  btnLbClose: $('btn-lb-close'),

  pumpTerminalBackdrop: $('pump-terminal-backdrop'),
  pumpTerminal: $('pump-terminal'),
  ptBrandBadge: $('pt-brand-badge'),
  ptPumpBay: $('pt-pump-bay'),
  ptStationName: $('pt-station-name'),
  ptStationAddr: $('pt-station-addr'),
  ptTankChip: $('pt-tank-chip'),
  btnPtClose: $('btn-pt-close'),
  ptE15Lockout: $('pt-e15-lockout'),
  btnPtDriveLoves: $('btn-pt-drive-loves'),
  btnPtE15Close: $('btn-pt-e15-close'),
  ptNormalFlow: $('pt-normal-flow'),
  ptStep1: $('pt-step-1'),
  ptCapStatus: $('pt-cap-status'),
  ptCapStatusText: $('pt-cap-status-text'),
  btnPtFuelCap: $('btn-pt-fuel-cap'),
  ptStep2: $('pt-step-2'),
  ptPayBadge: $('pt-pay-badge'),
  ptRewardsCostco: $('pt-rewards-costco'),
  btnPtCostcoCard: $('btn-pt-costco-card'),
  ptCostcoCardSub: $('pt-costco-card-sub'),
  btnPtPaypalCostco: $('btn-pt-paypal-costco'),
  ptPaypalCostcoSub: $('pt-paypal-costco-sub'),
  ptRewardsLoves: $('pt-rewards-loves'),
  btnPtLovesApp: $('btn-pt-loves-app'),
  ptLovesAppSub: $('pt-loves-app-sub'),
  btnPtPaypalLoves: $('btn-pt-paypal-loves'),
  ptPaypalLovesSub: $('pt-paypal-loves-sub'),
  ptStripPump: $('pt-strip-pump'),
  ptStripNet: $('pt-strip-net'),
  ptStep3: $('pt-step-3'),
  ptLcd: $('pt-lcd'),
  ptLcdSale: $('pt-lcd-sale'),
  ptLcdGallons: $('pt-lcd-gallons'),
  ptLcdPrice: $('pt-lcd-price'),
  ptLcdTankFill: $('pt-lcd-tank-fill'),
  ptLcdTankText: $('pt-lcd-tank-text'),
  ptLcdStatus: $('pt-lcd-status'),
  ptPumpControls: $('pt-pump-controls'),
  btnPtHoldPump: $('btn-pt-hold-pump'),
  ptHoldLabel: $('pt-hold-label'),
  btnPtFillSplash: $('btn-pt-fill-splash'),
  btnPtFillFull: $('btn-pt-fill-full'),
  ptActiveRow: $('pt-active-row'),
  btnPtStopPump: $('btn-pt-stop-pump'),
  btnPtPrintReceipt: $('btn-pt-print-receipt'),
  ptStep4: $('pt-step-4'),
  ptRecStation: $('pt-rec-station'),
  ptRecMeta: $('pt-rec-meta'),
  ptRecGallons: $('pt-rec-gallons'),
  ptRecUnit: $('pt-rec-unit'),
  ptRecTotal: $('pt-rec-total'),
  ptRecCashback: $('pt-rec-cashback'),
  ptRecNet: $('pt-rec-net'),
  ptRecSaved: $('pt-rec-saved'),
  btnPtHangup: $('btn-pt-hangup'),
  btnPtPumpMore: $('btn-pt-pump-more')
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
  openDrawer: null,
  phoneOpen: false,
  mounted: { fuel: false, map: false, plan: false, stay: false },
  mapController: null,
  planController: null,
  currentPosterSrc: POSTER_PLATES[0].src,
  activePitStop: null,
  dismissedStopId: null,
  touchPadManual: null,
  audioOn: false,
  truckPaint: 'vermilion',
  truckBed: 6.5,
  toastTimer: null,
  locBannerTimer: null,
  locBannerFadeTimer: null,
  lastZoneId: null,
  drivePromptDismissed: false,
  driveEnteredAt: 0,
  drivePromptFadeTimer: null,
  drivePromptAutoFadeTimer: null,
  cabInteractTimer: null,
  activeCabLook: 'windshield',
  activeEnginePart: 'triton_v8',
  nearbyInteractable: null,
  preVenueMode: 'cruise',
  radioState: { index: 0, count: 5, freq: 'OFF', name: '5.4L V8 RAW', playing: false },
  worldMode: 'custom',
  realLocations: FALLBACK_REAL_LOCATIONS,
  realLocationId: 'studio_city',
  graphicsOpen: false,
  pointerLocked: false,
  webglLost: false,
  webglReloadTimer: null,
  pumpTerminalOpen: false,
  pumpSession: null,
  graphicsOpts: {
    quality: 'ultra',
    timeOfDay: 'auto',
    gtao: true,
    bloom: true,
    clouds: true,
    dof: false,
    living: true
  },
  liveSyncTimer: null,
  minimapRaf: null,
  minimapLastDraw: 0,
  lastState: {
    mile: 0,
    speedMph: 65,
    fuelGal: 2.5,
    tankCap: 36,
    mpg: 14,
    mode: 'cruise',
    cameraView: 'chase',
    hoodOpen: false,
    throttle: 0,
    headingDeg: 90,
    compassDir: 'E',
    steerAngle: 0,
    reversing: false,
    pumping: false,
    totalSpent: 0,
    savedVsLa: 0
  },
  domCache: {}
};

// ============================================================================
// HELPERS: ZONE LOOKUP, CLOCK, COMPASS, GTA BANNERS & TOASTS
// ============================================================================

function getZoneRecord(mile) {
  for (const z of LOCATION_ZONES) {
    if (mile < z.maxMile) return z;
  }
  return LOCATION_ZONES[LOCATION_ZONES.length - 1];
}

function formatTripClock(mile) {
  const frac = Math.max(0, Math.min(1, mile / TOTAL_MILES));
  const ptMinutes = Math.round(600 + frac * 450); // 10:00 AM PT launch → ~6:30 PM MST Phoenix
  const inArizona = mile >= BORDER_MILE;
  const displayMin = inArizona ? ptMinutes + 60 : ptMinutes;
  const h24 = Math.floor(displayMin / 60) % 24;
  const mins = displayMin % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${ampm} ${inArizona ? 'MST' : 'PT'}`;
}

function setTextCached(el, key, value) {
  if (!el || app.domCache[key] === value) return;
  app.domCache[key] = value;
  el.textContent = value;
}

function normalizeCompass(headingDeg, compassDir) {
  const deg = Number.isFinite(headingDeg)
    ? ((Math.round(headingDeg) % 360) + 360) % 360
    : 90;
  const dir = typeof compassDir === 'string' && compassDir.trim()
    ? compassDir.trim().toUpperCase()
    : COMPASS_DIRS[Math.round(deg / 45) % 8];
  const degStr = `${String(deg).padStart(3, '0')}°`;
  return { deg, dir, degStr };
}

function hideLocationBanner() {
  if (!els.locationBanner) return;
  clearTimeout(app.locBannerTimer);
  clearTimeout(app.locBannerFadeTimer);
  els.locationBanner.classList.remove('is-fading');
  els.locationBanner.hidden = true;
  document.body.classList.remove('has-loc-banner');
  syncDrivePromptVisibility();
}

function showLocationBanner(kicker, title, sub, durationMs = 3600) {
  if (!els.locationBanner || app.openDrawer || app.phoneOpen || app.graphicsOpen) return;
  if (els.locKicker) els.locKicker.textContent = kicker || 'THE DESERT RUN';
  if (els.locTitle) els.locTitle.textContent = title || '';
  if (els.locSub) els.locSub.textContent = sub || '';

  clearTimeout(app.locBannerTimer);
  clearTimeout(app.locBannerFadeTimer);
  els.locationBanner.classList.remove('is-fading');
  els.locationBanner.hidden = false;
  document.body.classList.add('has-loc-banner');
  syncDrivePromptVisibility();

  app.locBannerTimer = setTimeout(() => {
    els.locationBanner.classList.add('is-fading');
    app.locBannerFadeTimer = setTimeout(() => {
      els.locationBanner.hidden = true;
      els.locationBanner.classList.remove('is-fading');
      document.body.classList.remove('has-loc-banner');
      syncDrivePromptVisibility();
    }, 660);
  }, durationMs);
}

function showStatusToast(msg, tone = '') {
  if (!els.statusToast) return;
  els.statusToast.textContent = msg;
  els.statusToast.className = `status-toast${tone ? ' tone-' + tone : ''}`;
  els.statusToast.hidden = false;
  document.body.classList.add('has-status-toast');
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => {
    els.statusToast.hidden = true;
    document.body.classList.remove('has-status-toast');
  }, 2600);
}

// ============================================================================
// AUTO-FADING CONTEXTUAL DRIVING / CAB / WALK HINT
// ============================================================================

function syncDrivePromptText() {
  if (!els.drivePromptText) return;
  const mode = app.lastState.mode || 'cruise';
  const inCab = app.lastState.cameraView === 'cab';
  const touchVisible = !els.touchPad.hidden || isTouchCapable();
  let text;
  if (mode === 'walk') {
    text = touchVisible
      ? 'On Foot · Drag to look 360° · Walk up to any gas pump or inside any building'
      : 'On Foot · WASD to walk (Shift: Sprint) · Click or L: 360° Mouse Look · E: Pump / Interact · F: Enter F-150';
  } else if (inCab) {
    text = touchVisible
      ? 'In-Cab · Drag to look around F-150 · Tap Radio, Atlas, Clipboard, Visor or Glovebox'
      : 'In-Cab · Drag or L: 360° Look · Click Radio, Atlas, Clipboard, Visor, Glovebox or Hood Latch';
  } else {
    text = touchVisible
      ? 'Free Drive · Steer anywhere & pull under gas canopies · Tap Walk to step out'
      : 'WASD / Arrows to drive · Drag or L: 360° Mouse Look · Pull under gas canopies · F: Step Out';
  }
  setTextCached(els.drivePromptText, 'drivePromptText', text);
}

function syncDrivePromptVisibility() {
  if (!els.drivePrompt) return;
  const mode = app.lastState.mode || 'cruise';
  const inCab = app.lastState.cameraView === 'cab';
  const inEngine = app.lastState.cameraView === 'engine' || Boolean(app.lastState.hoodOpen);
  const locBannerVisible = Boolean(els.locationBanner && !els.locationBanner.hidden);
  const canShow =
    (mode === 'drive' || mode === 'walk' || inCab) &&
    !inEngine &&
    !app.drivePromptDismissed &&
    !app.openDrawer &&
    !app.phoneOpen &&
    !app.pumpTerminalOpen &&
    !app.graphicsOpen &&
    !locBannerVisible &&
    !app.activeVenueId;
  if (!canShow) {
    els.drivePrompt.hidden = true;
    return;
  }
  syncDrivePromptText();
  els.drivePrompt.classList.remove('is-fading');
  els.drivePrompt.hidden = false;
}

function showDrivePrompt() {
  if (!els.drivePrompt) return;
  app.drivePromptDismissed = false;
  app.driveEnteredAt = performance.now();
  clearTimeout(app.drivePromptFadeTimer);
  clearTimeout(app.drivePromptAutoFadeTimer);
  syncDrivePromptVisibility();
}

function dismissDrivePrompt(immediate = false) {
  if (!els.drivePrompt) return;
  clearTimeout(app.drivePromptAutoFadeTimer);
  if (immediate) {
    app.drivePromptDismissed = true;
    clearTimeout(app.drivePromptFadeTimer);
    els.drivePrompt.classList.remove('is-fading');
    els.drivePrompt.hidden = true;
    return;
  }
  if (app.drivePromptDismissed || els.drivePrompt.hidden) return;
  app.drivePromptDismissed = true;
  els.drivePrompt.classList.add('is-fading');
  clearTimeout(app.drivePromptFadeTimer);
  app.drivePromptFadeTimer = setTimeout(() => {
    if (app.drivePromptDismissed) els.drivePrompt.hidden = true;
  }, 580);
}

function noteUserSteeringInput() {
  const mode = app.lastState.mode;
  const inCab = app.lastState.cameraView === 'cab';
  if ((mode !== 'drive' && mode !== 'walk' && !inCab) || app.drivePromptDismissed) return;
  const elapsed = performance.now() - app.driveEnteredAt;
  if (elapsed >= 400) {
    dismissDrivePrompt(false);
  } else {
    clearTimeout(app.drivePromptAutoFadeTimer);
    app.drivePromptAutoFadeTimer = setTimeout(() => dismissDrivePrompt(false), 1150);
  }
}

// ============================================================================
// GTA-6 LIVE ROTATING MINI-MAP RADAR (Canvas2D ~30 FPS)
// ============================================================================

function buildFallbackRadarData() {
  const mile = app.lastState.mile || 0;
  const headingDeg = Number.isFinite(app.lastState.headingDeg) ? app.lastState.headingDeg : 90;
  let px = 0;
  let pz = 0;
  if (app.world?.getPointAtMile) {
    const sample = app.world.getPointAtMile(mile);
    if (sample?.pos) {
      px = sample.pos.x;
      pz = sample.pos.z;
    }
  }
  const landmarks = [];
  if (Array.isArray(app.world?.stationPads)) {
    app.world.stationPads.forEach((pad) => {
      landmarks.push({
        id: pad.id,
        x: pad.x,
        z: pad.z,
        kind: pad.id === 'pilot_e15' ? 'hazard' : pad.id === 'quartzsite' ? 'gas_crown' : 'gas',
        label: pad.id === 'pilot_e15' ? 'E15' : '⛽'
      });
    });
  }
  if (Array.isArray(app.venues?.venues)) {
    app.venues.venues.forEach((v) => {
      if (v.id === 'truck' || !v.target) return;
      const t = v.target;
      landmarks.push({
        id: v.id,
        x: t.x ?? t[0] ?? 0,
        z: t.z ?? t[2] ?? 0,
        kind: v.id === 'garage' ? 'garage' : v.id === 'rally' ? 'rally' : v.id === 'pcc' ? 'pcc' : 'venue',
        label: v.id === 'garage' ? 'P' : v.id === 'pcc' ? 'AF' : v.id === 'rally' ? 'III' : v.id === 'sonesta' || v.id === 'hie' ? 'H' : '♪'
      });
    });
  }
  return {
    x: px,
    z: pz,
    headingDeg,
    mode: app.lastState.mode || 'cruise',
    landmarks
  };
}

function drawMiniMapFrame(ts) {
  app.minimapRaf = requestAnimationFrame(drawMiniMapFrame);
  if (!els.minimapCanvas || els.minimapWrap?.hidden || app.openDrawer) return;
  if (ts - app.minimapLastDraw < 33) return; // ~30 FPS crisp & battery-friendly
  app.minimapLastDraw = ts;

  const ctx = els.minimapCanvas.getContext('2d');
  if (!ctx) return;

  const W = els.minimapCanvas.width;
  const H = els.minimapCanvas.height;
  const cx = W * 0.5;
  const cy = H * 0.5;

  const mm = app.game?.getMiniMapState?.() || buildFallbackRadarData();
  const px = Number.isFinite(mm.x) ? mm.x : 0;
  const pz = Number.isFinite(mm.z) ? mm.z : 0;
  const headingDeg = Number.isFinite(mm.headingDeg)
    ? mm.headingDeg
    : (Number.isFinite(app.lastState.headingDeg) ? app.lastState.headingDeg : 90);
  const headingRad = (headingDeg * Math.PI) / 180;
  const inWalk = (mm.mode || app.lastState.mode) === 'walk';
  const hub = app.world?.phoenixHubOrigin;
  const inPhoenix = hub && Math.hypot(px - hub.x, pz - hub.z) < 260;

  // Dynamic zoom: closer on foot or in Downtown Phoenix, wider on highway
  const scale = inWalk ? 2.4 : inPhoenix ? 0.92 : 0.72;

  // Helper: transform world (wx, wz) into heading-up radar screen space
  // 0 deg = North (-Z), 90 deg = East (+X), 180 deg = South (+Z), 270 deg = West (-X)
  const sinH = Math.sin(headingRad);
  const cosH = Math.cos(headingRad);
  const toRadar = (wx, wz) => {
    const dx = wx - px;
    const dz = wz - pz;
    // Forward unit vector in world: (sinH, -cosH); Right unit vector: (cosH, sinH)
    const fwd = dx * sinH - dz * cosH;
    const right = dx * cosH + dz * sinH;
    return [cx + right * scale, cy - fwd * scale];
  };

  // Background desert tactical slate
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, W * 0.65);
  bg.addColorStop(0, inPhoenix ? '#23201E' : '#1D1B18');
  bg.addColorStop(1, '#100F0D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle rotating world grid lines
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 228, 198, 0.06)';
  ctx.lineWidth = 1;
  const gridStep = inWalk ? 20 : 60;
  const gx0 = Math.floor((px - 360) / gridStep) * gridStep;
  const gz0 = Math.floor((pz - 360) / gridStep) * gridStep;
  for (let gx = gx0; gx <= px + 360; gx += gridStep) {
    const [x1, y1] = toRadar(gx, pz - 360);
    const [x2, y2] = toRadar(gx, pz + 360);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  for (let gz = gz0; gz <= pz + 360; gz += gridStep) {
    const [x1, y1] = toRadar(px - 360, gz);
    const [x2, y2] = toRadar(px + 360, gz);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();

  // Draw Phoenix Downtown street grid & boulevards when near Phoenix
  if (hub && Math.hypot(px - hub.x, pz - hub.z) < 420) {
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 122, 114, 0.55)';
    ctx.lineWidth = Math.max(4, 9 * scale);
    ctx.lineCap = 'round';
    const streets = [
      // Central Ave (N-S)
      [hub.x - 18, hub.z - 150, hub.x - 18, hub.z + 90],
      // N 3rd St (N-S)
      [hub.x + 26, hub.z - 80, hub.x + 26, hub.z + 90],
      // W Polk St (E-W)
      [hub.x - 110, hub.z - 24, hub.x + 90, hub.z - 24],
      // E Washington St -> HIE (E-W)
      [hub.x - 90, hub.z + 8, hub.x + 150, hub.z + 8],
      // SR-51 North -> Sonesta
      [hub.x + 46, hub.z + 8, hub.x + 46, hub.z - 145],
      // SE road -> Rally III
      [hub.x + 26, hub.z + 42, hub.x + 125, hub.z + 120]
    ];
    for (const [ax, az, bx, bz] of streets) {
      const [sx1, sy1] = toRadar(ax, az);
      const [sx2, sy2] = toRadar(bx, bz);
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw nearby highway spline ribbon using game-engine's pre-sampled roadPoints (or fallback)
  if (Array.isArray(mm.roadPoints) && mm.roadPoints.length > 1) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < mm.roadPoints.length; i++) {
      const pt = mm.roadPoints[i];
      const [rx, ry] = toRadar(pt.x, pt.z);
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.strokeStyle = 'rgba(110, 102, 95, 0.72)';
    ctx.lineWidth = Math.max(7, 13 * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#D44D2E';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  } else if (app.world?.getPointAtMile) {
    const curMile = app.lastState.mile || 0;
    const minM = Math.max(0, curMile - 24);
    const maxM = Math.min(TOTAL_MILES, curMile + 24);
    const steps = 28;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const m = minM + ((maxM - minM) * i) / steps;
      const sample = app.world.getPointAtMile(m);
      if (!sample?.pos) continue;
      const [rx, ry] = toRadar(sample.pos.x, sample.pos.z);
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.strokeStyle = 'rgba(110, 102, 95, 0.72)';
    ctx.lineWidth = Math.max(7, 13 * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#D44D2E';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // Draw Landmarks (gas stations, venues, parked truck)
  const landmarks = Array.isArray(mm.landmarks) ? mm.landmarks : [];
  for (const lm of landmarks) {
    if (!Number.isFinite(lm.x) || !Number.isFinite(lm.z)) continue;
    const [rx, ry] = toRadar(lm.x, lm.z);
    if (rx < -18 || rx > W + 18 || ry < -18 || ry > H + 18) continue;

    let fill = '#E59A3C';
    if (lm.kind === 'garage') fill = '#2E8B6E';
    else if (lm.kind === 'pcc') fill = '#D44D2E';
    else if (lm.kind === 'rally' || lm.kind === 'hazard') fill = '#C93B3B';
    else if (lm.kind === 'gas_crown') fill = '#F2B544';
    else if (lm.kind === 'venue') fill = '#4FB2CC';

    ctx.beginPath();
    ctx.arc(rx, ry, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#141210';
    ctx.stroke();

    if (lm.label) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(lm.label).slice(0, 3), rx, ry + 0.5);
    }
  }

  // If on foot and truck position is reported, draw parked red F-150 blip!
  if (inWalk && Number.isFinite(mm.truckX) && Number.isFinite(mm.truckZ)) {
    const [tx, ty] = toRadar(mm.truckX, mm.truckZ);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.fillStyle = '#E55E3E';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-6, -9, 12, 18, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Orbiting North ('N') Indicator on Radar Perimeter
  const northAng = -headingRad - Math.PI * 0.5;
  const nr = W * 0.42;
  const nx = cx + Math.cos(northAng) * nr;
  const ny = cy + Math.sin(northAng) * nr;
  ctx.beginPath();
  ctx.arc(nx, ny, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#C93B3B';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#FAF6EE';
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 10px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', nx, ny + 0.5);

  // Center Player / F-150 Directional Arrow
  ctx.save();
  ctx.translate(cx, cy);
  if (inWalk) {
    // Subtle view cone when walking on foot
    const cone = ctx.createRadialGradient(0, 0, 2, 0, -24, 34);
    cone.addColorStop(0, 'rgba(103, 232, 226, 0.42)');
    cone.addColorStop(1, 'rgba(103, 232, 226, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 34, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#67E8E2';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  } else {
    // Crisp GTA directional vehicle chevron
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(10, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fillStyle = '#FAF6EE';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#D44D2E';
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// RADIO MINI-TUNER, 3D HOVER RETICLE, CHECKLIST SYNC & BASECAMP ENHANCEMENT
// ============================================================================

function normalizeRadioPayload(raw) {
  if (!raw) return null;
  const station = raw.station && typeof raw.station === 'object' ? raw.station : raw;
  const index = Number.isFinite(station.index)
    ? station.index
    : Number.isFinite(station.idx)
      ? station.idx
      : Number.isFinite(raw.index)
        ? raw.index
        : 0;
  const count = Array.isArray(raw.stations) && raw.stations.length > 0
    ? raw.stations.length
    : (app.radioState.count || 5);
  const rawFreq = station.freq || station.frequency || '';
  const rawName = station.name || station.title || station.label || '';
  const muted = Boolean(raw.muted || station.muted);
  const playing =
    typeof raw.playing === 'boolean'
      ? raw.playing
      : typeof raw.isPlaying === 'boolean'
        ? raw.isPlaying
        : index > 0 && !muted;
  let freq = rawFreq;
  let name = rawName;
  if (!freq && rawName.includes('·')) {
    const parts = rawName.split('·');
    freq = parts[0].trim();
    name = parts.slice(1).join('·').trim();
  }
  return {
    index,
    count,
    freq: freq || (index === 0 ? 'OFF' : `PRESET ${index}`),
    name: name || (index === 0 ? '5.4L V8 RAW' : 'FORD STEREO'),
    playing: Boolean(playing && index > 0),
    muted
  };
}

function syncRadioTuner(raw) {
  const next = normalizeRadioPayload(raw || app.game?.getRadioState?.());
  if (!next) return;
  app.radioState = next;
  if (!els.radioTuner) return;

  const shouldShow = next.index > 0 && !app.openDrawer;
  els.radioTuner.hidden = !shouldShow;
  els.radioTuner.classList.toggle('is-muted', !next.playing || next.muted);
  document.body.classList.toggle('radio-active', shouldShow);
  if (shouldShow) {
    setTextCached(els.radioFreq, 'radioFreq', next.freq);
    setTextCached(els.radioName, 'radioName', next.name);
  }
}

function setActiveCabChip(preset) {
  app.activeCabLook = preset || 'windshield';
  els.cabStrip?.querySelectorAll('.cab-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.cabLook === app.activeCabLook);
  });
}

function enterCabView(lookPreset = 'windshield') {
  closeOverlays();
  app.activeVenueId = null;
  els.venueCard.hidden = true;
  if (app.lastState.mode === 'walk') {
    app.game?.toggleWalkMode?.();
    app.lastState.mode = 'drive';
  }
  if (app.lastState.hoodOpen || app.lastState.cameraView === 'engine') {
    app.game?.toggleHoodInspect?.(false);
    app.lastState.hoodOpen = false;
  }

  if (app.game?.lookAtCabItem) {
    app.game.lookAtCabItem(lookPreset);
  } else {
    app.game?.setCameraView?.('cab');
  }
  app.lastState.cameraView = 'cab';
  setActiveCabChip(lookPreset);
  showDrivePrompt();
  syncHudChrome();
}

function toggleCabView() {
  if (app.lastState.cameraView === 'cab' && !app.openDrawer && !app.activeVenueId) {
    app.game?.setCameraView?.('chase');
    app.lastState.cameraView = 'chase';
    handleCabHover(null);
    dismissDrivePrompt(true);
    syncHudChrome();
    showStatusToast('Camera: Exterior Chase');
    return;
  }
  enterCabView('windshield');
}

function handleCabHover(hoverInfo) {
  if (!els.cabHoverPill || !els.cabHoverLabel) return;
  const canHover =
    app.lastState.cameraView === 'cab' ||
    app.lastState.cameraView === 'engine' ||
    Boolean(app.lastState.hoodOpen);
  if (!hoverInfo || (!hoverInfo.id && !hoverInfo.label) || app.openDrawer || app.phoneOpen || !canHover) {
    els.cabHoverPill.hidden = true;
    return;
  }
  const label =
    CAB_HOVER_LABELS[hoverInfo.id] ||
    hoverInfo.label ||
    ENGINE_PART_CATALOG[hoverInfo.id]?.title ||
    'Click to Interact';
  setTextCached(els.cabHoverLabel, 'cabHoverLbl', label);
  const rawX = Number.isFinite(hoverInfo.screenX) ? hoverInfo.screenX : window.innerWidth * 0.5;
  const rawY = Number.isFinite(hoverInfo.screenY) ? hoverInfo.screenY : window.innerHeight * 0.5;
  const cx = Math.max(96, Math.min(window.innerWidth - 96, rawX));
  const cy = Math.max(76, Math.min(window.innerHeight - 96, rawY));
  els.cabHoverPill.style.left = `${cx}px`;
  els.cabHoverPill.style.top = `${cy}px`;
  els.cabHoverPill.hidden = false;
}

function handleCabInteract(payload) {
  handleCabHover(null);
  dismissDrivePrompt(false);
  const id = typeof payload === 'string' ? payload : payload?.id;
  if (!id) return;

  if (id === 'hood_latch') {
    toggleHoodInspect(true);
    return;
  }

  if (id === 'radio' || id === 'radio_next' || id === 'radio_toggle') {
    const radioInfo = payload?.station || app.game?.getRadioState?.();
    syncRadioTuner(radioInfo);
    setActiveCabChip('radio');
    const st = app.radioState;
    showStatusToast(st.index > 0 ? `📻 ${st.freq} · ${st.name}` : '📻 Radio OFF · 5.4L V8 Raw', st.index > 0 ? 'pine' : '');
    return;
  }

  clearTimeout(app.cabInteractTimer);
  const openMap = {
    map: { key: 'map', delay: 230 },
    plan: { key: 'plan', delay: 230 },
    fuel_phone: { key: 'fuel', delay: 160 },
    visor_pass: { key: 'visor', delay: 230 },
    glovebox: { key: 'stay', delay: 230 }
  };
  const target = openMap[id];
  if (target) {
    setActiveCabChip(id);
    app.cabInteractTimer = setTimeout(() => openDrawer(target.key), target.delay);
  }
}

function readOilCheckState() {
  try {
    const raw = JSON.parse(localStorage.getItem(CHECKLIST_STORAGE_KEY) || '{}');
    return Boolean(raw && raw.oil);
  } catch {
    return false;
  }
}

function syncOilChecklistToDash() {
  const oilChecked = readOilCheckState();
  app.game?.setChecklistDone?.(oilChecked);
  if (els.planOilBanner && els.planOilText) {
    els.planOilBanner.classList.toggle('is-verified', oilChecked);
    els.planOilText.textContent = oilChecked
      ? '5W-20 oil dipstick verified ✓ — 3D F-150 dash CHK OIL light is now GREEN!'
      : 'Tick off 5W-20 oil dipstick on Checklist to turn the 3D F-150 dash light green.';
  }
}

function enhanceBasecampWithDriveAndWalk() {
  if (!els.paneStayContent) return;
  els.paneStayContent.querySelectorAll('.lc-bcard').forEach((card) => {
    const inspectBtn = card.querySelector('[data-inspect]');
    const foot = card.querySelector('.lc-bcard-foot');
    if (!inspectBtn || !foot || foot.querySelector('.lc-btn-drive-here')) return;
    const venueId = inspectBtn.dataset.inspect;
    const title = card.querySelector('h3')?.textContent?.trim() || venueId;

    const driveBtn = document.createElement('button');
    driveBtn.type = 'button';
    driveBtn.className = 'lc-btn lc-btn-drive-here';
    driveBtn.textContent = '🚗 Drive Here';
    driveBtn.addEventListener('click', () => driveToVenueById(venueId, title));

    const walkBtn = document.createElement('button');
    walkBtn.type = 'button';
    walkBtn.className = 'lc-btn lc-btn-walk-here';
    walkBtn.textContent = '🚶 Walk Inside';
    walkBtn.addEventListener('click', () => walkToVenueById(venueId, title));

    foot.insertBefore(driveBtn, inspectBtn);
    foot.insertBefore(walkBtn, inspectBtn);
  });
}

// ============================================================================
// ON-FOOT WALK MODE, LIVE GAS PUMP TICKER & 5.4L TRITON V8 INSPECTOR
// ============================================================================

function toggleWalkMode(forceState) {
  closeOverlays();
  app.activeVenueId = null;
  els.venueCard.hidden = true;
  if (app.lastState.hoodOpen || app.lastState.cameraView === 'engine') {
    app.game?.toggleHoodInspect?.(false);
    app.lastState.hoodOpen = false;
  }

  const currentlyWalking = app.lastState.mode === 'walk';
  const targetWalk = typeof forceState === 'boolean' ? forceState : !currentlyWalking;
  if (app.game?.toggleWalkMode) {
    if (targetWalk !== currentlyWalking) app.game.toggleWalkMode();
  } else {
    app.game?.setMode?.(targetWalk ? 'walk' : 'drive');
  }

  app.lastState.mode = targetWalk ? 'walk' : 'drive';
  if (targetWalk) {
    showDrivePrompt();
    showStatusToast('🚶 Stepped Out · Walk inside any gas station or Phoenix lobby', 'pine');
  } else {
    handleWalkInteractPrompt(null);
    showDrivePrompt();
    showStatusToast('🚗 Back behind the wheel of your 2009 F-150', 'amber');
  }
  syncHudChrome();
}

function driveToStationById(stationId) {
  const st = FAST_TRAVEL_STATIONS.find((s) => s.id === stationId);
  if (!st) return;
  closeOverlays();
  if (app.worldMode === 'real3d') {
    const realId = resolveRealLocationId(stationId);
    jumpToRealLocationById(realId);
    return;
  }
  exitVenueMode('drive');
  if (app.game?.driveToStation) {
    app.game.driveToStation(stationId);
  } else {
    app.game?.jumpToMile?.(st.mile);
    app.game?.setMode?.('drive');
  }
  app.lastState.mode = 'drive';
  showDrivePrompt();
  syncHudChrome();
  showLocationBanner(st.badge, st.title, `${st.price} · Pull under the canopy or press F to step out`);
}

function walkToStationById(stationId) {
  const st = FAST_TRAVEL_STATIONS.find((s) => s.id === stationId);
  closeOverlays();
  returnToCustomWorldForInterior();
  app.activeVenueId = null;
  els.venueCard.hidden = true;
  if (app.lastState.hoodOpen || app.lastState.cameraView === 'engine') {
    app.game?.toggleHoodInspect?.(false);
    app.lastState.hoodOpen = false;
  }

  if (app.game?.walkToStation) {
    app.game.walkToStation(stationId);
  } else {
    if (st) app.game?.jumpToMile?.(st.mile);
    if (app.lastState.mode !== 'walk') app.game?.toggleWalkMode?.();
  }
  app.lastState.mode = 'walk';
  showDrivePrompt();
  syncHudChrome();
  if (st) {
    showLocationBanner(`ON FOOT · ${st.badge}`, st.title, `${st.price} · Walk up to pumps or through sliding glass doors!`);
  }
}

function walkToVenueById(venueId, venueName) {
  closeOverlays();
  returnToCustomWorldForInterior();
  app.activeVenueId = null;
  els.venueCard.hidden = true;
  if (app.lastState.hoodOpen || app.lastState.cameraView === 'engine') {
    app.game?.toggleHoodInspect?.(false);
    app.lastState.hoodOpen = false;
  }

  if (app.game?.walkToVenue) {
    app.game.walkToVenue(venueId);
  } else if (app.game?.driveToVenue) {
    app.game.driveToVenue(venueId);
    if (app.lastState.mode !== 'walk') app.game?.toggleWalkMode?.();
  }
  app.lastState.mode = 'walk';
  showDrivePrompt();
  syncHudChrome();
  const found = app.venueList.find((v) => v.id === venueId) || FALLBACK_VENUES.find((v) => v.id === venueId);
  showLocationBanner(
    `ON FOOT · ${found?.badge || 'PHOENIX VENUE'}`,
    (venueName || found?.name || 'Phoenix Building').toUpperCase(),
    found?.bearingNote || 'Walk inside through the entry doors · E: Interact'
  );
}

function driveToVenueById(venueId, venueName) {
  closeOverlays();
  if (app.worldMode === 'real3d') {
    const realId = resolveRealLocationId(venueId);
    jumpToRealLocationById(realId);
    return;
  }
  app.activeVenueId = null;
  els.venueCard.hidden = true;
  els.pitstopToast.hidden = true;
  if (app.lastState.mode === 'walk') {
    app.game?.toggleWalkMode?.();
  }
  if (app.lastState.hoodOpen || app.lastState.cameraView === 'engine') {
    app.game?.toggleHoodInspect?.(false);
    app.lastState.hoodOpen = false;
  }

  if (app.game?.driveToVenue) {
    app.game.driveToVenue(venueId);
  } else {
    app.game?.setMode?.('drive');
    app.game?.setCameraView?.('chase');
  }
  app.lastState.mode = 'drive';
  app.lastState.cameraView = 'chase';
  showDrivePrompt();
  syncHudChrome();
  const found = app.venueList.find((v) => v.id === venueId) || FALLBACK_VENUES.find((v) => v.id === venueId);
  showLocationBanner(
    `FREE DRIVE · ${found?.badge || 'PHOENIX'}`,
    (venueName || found?.name || 'Phoenix Street').toUpperCase(),
    found?.bearingNote || 'WASD to drive Phoenix streets · F to step out & walk inside'
  );
}

function handleWalkInteractPrompt(interactable) {
  app.nearbyInteractable = interactable || null;
  if (!els.walkInteractPill || !els.walkInteractText) return;
  const shouldShow =
    Boolean(interactable) &&
    !app.lastState.pumping &&
    !app.openDrawer &&
    !app.phoneOpen &&
    !app.pumpTerminalOpen;
  els.walkInteractPill.hidden = !shouldShow;
  document.body.classList.toggle('has-walk-interact', shouldShow);
  if (shouldShow) {
    const label = interactable.prompt || interactable.label || 'Interact';
    const keyChar = interactable.key || 'E';
    setTextCached(els.walkInteractKey, 'walkInteractKey', keyChar);
    setTextCached(els.walkInteractText, 'walkInteractLbl', label);
  }
}

function triggerCurrentWalkInteract() {
  if (app.game?.triggerInteract) {
    app.game.triggerInteract();
    return;
  }
  if (app.game?.triggerWalkInteract) {
    app.game.triggerWalkInteract();
    return;
  }
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', bubbles: true }));
}

function syncPumpHud(pumpState) {
  const active = Boolean(pumpState && pumpState.active);
  app.lastState.pumping = active;

  // Feed live pump updates directly into the Interactive Pay-at-Pump Terminal when open!
  if (app.pumpTerminalOpen && app.pumpSession) {
    updatePumpTerminalFromEngine(pumpState);
  }

  if (!els.pumpHud) return;
  const showFloatingTicker = active && !app.openDrawer && !app.pumpTerminalOpen;
  els.pumpHud.hidden = !showFloatingTicker;
  document.body.classList.toggle('has-pump-hud', showFloatingTicker);
  if (active) {
    const dollars = Number.isFinite(pumpState.dollars) ? pumpState.dollars : 0;
    const gallons = Number.isFinite(pumpState.gallons) ? pumpState.gallons : 0;
    const unit = Number.isFinite(pumpState.unitPrice) ? pumpState.unitPrice : 3.099;
    setTextCached(els.pumpDollars, 'pumpDollars', `$${dollars.toFixed(2)}`);
    setTextCached(els.pumpGallons, 'pumpGallons', gallons.toFixed(3));
    setTextCached(els.pumpUnitPrice, 'pumpUnit', `$${unit.toFixed(3)}`);
    if (els.walkInteractPill) {
      els.walkInteractPill.hidden = true;
      document.body.classList.remove('has-walk-interact');
    }
  }
}

// ============================================================================
// POINTER-LOCK MOUSE LOOK, HIGHWAY SHIELD TELEMETRY & WEBGL RECOVERY
// ============================================================================

function classifyHighwayShieldType(shield) {
  const s = String(shield || '').trim().toUpperCase();
  if (/^I-\d+/.test(s)) return 'interstate';
  if (/^(SR|CA|AZ)-?\d+/.test(s)) return 'ca-sr';
  if (/^US-?\d+/.test(s)) return 'us';
  if (s.includes('PHX') || s.includes('PHOENIX')) return 'phx';
  return 'blvd';
}

function getFallbackHighwayInfo(mile) {
  const m = Number.isFinite(mile) ? mile : 0;
  for (const seg of FALLBACK_HIGHWAY_SEGMENTS) {
    if (m < seg.maxMile) return seg;
  }
  return FALLBACK_HIGHWAY_SEGMENTS[FALLBACK_HIGHWAY_SEGMENTS.length - 1];
}

function syncHighwayShieldTelemetry(state = {}) {
  if (!els.hudHwyShield) return;
  const mile = Number.isFinite(state.mile) ? state.mile : app.lastState.mile;
  let worldInfo = null;
  if (!state.highwayShield && typeof app.world?.getHighwayInfo === 'function') {
    try {
      worldInfo = app.world.getHighwayInfo(mile);
    } catch {}
  }
  const fallback = getFallbackHighwayInfo(mile);
  const shieldRaw = state.highwayShield || worldInfo?.shield || fallback.shield || 'VENTURA BLVD';
  const shieldText = String(shieldRaw).trim().toUpperCase();
  const shieldType = classifyHighwayShieldType(shieldText);

  setTextCached(els.hudHwyShield, 'hwyShield', shieldText);
  if (app.domCache.hwyShieldType !== shieldType) {
    app.domCache.hwyShieldType = shieldType;
    els.hudHwyShield.dataset.shieldType = shieldType;
  }

  if (els.hudNextExit) {
    const rawExit = state.nextExit || worldInfo?.nextExit || fallback.nextExit || '';
    const exitText = rawExit
      ? (/^NEXT[:\s]/i.test(rawExit) ? rawExit : `NEXT: ${rawExit}`)
      : '';
    setTextCached(els.hudNextExit, 'nextExit', exitText);
    els.hudNextExit.hidden = !exitText;
  }
}

function syncPointerLockUI(locked) {
  const isLocked = Boolean(locked);
  app.pointerLocked = isLocked;
  const overlayOpen = Boolean(app.openDrawer) || app.phoneOpen || app.pumpTerminalOpen || app.graphicsOpen;
  const showActiveUi = isLocked && !overlayOpen && !isTouchCapable();

  document.body.classList.toggle('pointer-locked', showActiveUi);
  if (els.btnPointerLock) {
    els.btnPointerLock.classList.toggle('is-active', isLocked);
    els.btnPointerLock.setAttribute('aria-pressed', String(isLocked));
  }
  setTextCached(els.btnPointerLockLabel, 'pointerLockLbl', isLocked ? 'Locked' : 'Mouse Look');
  if (els.pointerLockReticle) els.pointerLockReticle.hidden = !showActiveUi;
  if (els.pointerLockPill) els.pointerLockPill.hidden = !showActiveUi;
}

function requestPointerLockSafe() {
  if (isTouchCapable()) return;
  if (app.openDrawer || app.phoneOpen || app.pumpTerminalOpen || app.graphicsOpen) return;
  if (typeof app.game?.requestPointerLock === 'function') {
    try {
      app.game.requestPointerLock();
      return;
    } catch {}
  }
  try {
    els.canvas?.requestPointerLock?.();
  } catch {}
}

function exitPointerLockSafe() {
  if (typeof app.game?.exitPointerLock === 'function') {
    try {
      app.game.exitPointerLock();
    } catch {}
  }
  try {
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  } catch {}
  if (app.pointerLocked) syncPointerLockUI(false);
}

function togglePointerLock() {
  const locked = Boolean(
    (typeof app.game?.isPointerLocked === 'function' && app.game.isPointerLocked()) ||
    document.pointerLockElement === els.canvas ||
    app.pointerLocked
  );
  if (locked) {
    exitPointerLockSafe();
    showStatusToast('🖱️ Mouse Unlocked');
  } else {
    requestPointerLockSafe();
  }
}

function handleWebGLStatus(status) {
  if (!els.webglRecoveryToast) return;
  const key = String(status || '').toLowerCase();
  if (key === 'lost') {
    app.webglLost = true;
    exitPointerLockSafe();
    if (els.webglRecoveryText) {
      els.webglRecoveryText.textContent = 'Graphics context interrupted — recovering 3D viewport…';
    }
    if (els.btnWebglReload) els.btnWebglReload.hidden = true;
    els.webglRecoveryToast.hidden = false;
    clearTimeout(app.webglReloadTimer);
    app.webglReloadTimer = setTimeout(() => {
      if (app.webglLost && els.btnWebglReload) {
        els.btnWebglReload.hidden = false;
        if (els.webglRecoveryText) {
          els.webglRecoveryText.textContent = '3D graphics context reset by GPU driver — tap Reload 3D.';
        }
      }
    }, 3500);
  } else if (key === 'restored') {
    app.webglLost = false;
    clearTimeout(app.webglReloadTimer);
    els.webglRecoveryToast.hidden = true;
    showStatusToast('✅ 3D Graphics Restored — Back on the Desert Run!', 'pine');
  }
}

// ============================================================================
// INTERACTIVE GTA PAY-AT-PUMP COMMERCIAL FUEL DISPENSER TERMINAL
// ============================================================================

function resolvePumpStationKey(rawId, brandHint) {
  const s = String(rawId || '').trim().toLowerCase();
  if (s.includes('pilot') || s.includes('e15') || s.includes('328')) return 'pilot_e15';
  if (s.includes('burbank') || s.includes('677')) return 'burbank';
  if (s.includes('palm') || s.includes('441')) return 'palmdesert';
  if (s.includes('coachella') || s.includes('207')) return 'coachella';
  if (s.includes('quartzsite') || s.includes('286')) return 'quartzsite';
  const b = String(brandHint || '').trim().toLowerCase();
  if (b === 'pilot') return 'pilot_e15';
  // Fall back to nearest corridor station by current mile
  const mile = app.lastState.mile || 0;
  if (mile < 65) return 'burbank';
  if (mile < 136) return 'palmdesert';
  if (mile < 195) return 'coachella';
  return 'quartzsite';
}

function getEffectivePumpPricing(session) {
  if (!session) return { pumpPrice: 3.099, netPrice: 3.099 };
  const base = Number.isFinite(session.regularPrice) ? session.regularPrice : 3.099;
  const lovesDisc = Number.isFinite(session.lovesDiscountedPrice)
    ? session.lovesDiscountedPrice
    : Math.max(0.5, base - 0.10);
  const pumpPrice = session.brand === 'loves' && session.useLovesApp ? lovesDisc : base;
  const netPrice = session.usePayPal5 ? pumpPrice * 0.95 : pumpPrice;
  return { pumpPrice, netPrice };
}

function cancelLocalPumpFallback() {
  if (app.pumpSession?.localFallbackRaf) {
    cancelAnimationFrame(app.pumpSession.localFallbackRaf);
    app.pumpSession.localFallbackRaf = null;
  }
}

function buildPumpReceipt(session, engineReceipt = null) {
  const { pumpPrice } = getEffectivePumpPricing(session);
  const rawGal = Number.isFinite(engineReceipt?.gallonsPrecise)
    ? engineReceipt.gallonsPrecise
    : Number.isFinite(engineReceipt?.gallons)
      ? engineReceipt.gallons
      : Math.max(0, session.sessionGallons || 0);
  const gallons = Number(Math.max(0, rawGal).toFixed(3));
  const unitPrice = Number.isFinite(engineReceipt?.pumpPrice)
    ? engineReceipt.pumpPrice
    : pumpPrice;
  const pumpTotal = Number.isFinite(engineReceipt?.pumpTotal)
    ? Number(engineReceipt.pumpTotal.toFixed(2))
    : Number((gallons * unitPrice).toFixed(2));
  const cashback5 = Number.isFinite(engineReceipt?.cashback5)
    ? Number(engineReceipt.cashback5.toFixed(2))
    : Number((session.usePayPal5 ? pumpTotal * 0.05 : 0).toFixed(2));
  const netTotal = Number.isFinite(engineReceipt?.netTotal)
    ? Number(engineReceipt.netTotal.toFixed(2))
    : Number(Math.max(0, pumpTotal - cashback5).toFixed(2));
  const savedVsLa = Number.isFinite(engineReceipt?.savedVsLa)
    ? Number(engineReceipt.savedVsLa.toFixed(2))
    : Number(Math.max(0, gallons * LA_METRO_REG87_PRICE - netTotal).toFixed(2));
  return {
    gallons,
    pumpPrice: unitPrice,
    pumpTotal,
    cashback5,
    netTotal,
    savedVsLa
  };
}

function finalizePumpReceipt(session, engineReceipt = null) {
  const rec = buildPumpReceipt(session, engineReceipt);
  session.receipt = rec;
  session.sessionGallons = rec.gallons;
  session.sessionDollars = rec.pumpTotal;
  return rec;
}

function syncResolvedPumpIdentity(session, payload) {
  if (!session || !payload || typeof payload !== 'object') return;
  if (typeof payload.pumpId === 'string' && payload.pumpId.trim()) {
    session.pumpId = payload.pumpId;
  }
  if (Number.isFinite(payload.pumpNum)) {
    session.pumpNum = payload.pumpNum;
  } else if (typeof payload.pumpId === 'string') {
    const m = payload.pumpId.match(/(\d+)$/);
    if (m) session.pumpNum = Number(m[1]);
  }
}

function openPumpTerminal(rawInfo = {}) {
  if (!els.pumpTerminal) return;
  exitPointerLockSafe();
  closeTripPhone();
  closeDrawer();
  closeGraphicsPopover();
  hideLocationBanner();
  handleCabHover(null);
  if (els.helpPopover) {
    els.helpPopover.hidden = true;
    els.btnHelp?.setAttribute('aria-expanded', 'false');
  }
  cancelLocalPumpFallback();

  const stationKey = resolvePumpStationKey(
    rawInfo.stationId || rawInfo.id || app.activePitStop?.id,
    rawInfo.brand
  );
  const catalog = PUMP_STATION_CATALOG[stationKey] || PUMP_STATION_CATALOG.quartzsite;
  const brand = rawInfo.isE15Trap || catalog.isE15Trap
    ? 'pilot'
    : (rawInfo.brand || catalog.brand || 'loves').toLowerCase();
  const tankCap = Number.isFinite(rawInfo.tankCap) && rawInfo.tankCap > 0
    ? rawInfo.tankCap
    : (app.lastState.tankCap || 36);
  const fuelGal = Number.isFinite(rawInfo.fuelGal)
    ? rawInfo.fuelGal
    : (app.lastState.fuelGal || 2.5);
  const regularPrice = Number.isFinite(rawInfo.regularPrice)
    ? rawInfo.regularPrice
    : Number.isFinite(rawInfo.price)
      ? rawInfo.price
      : catalog.regularPrice;
  const lovesDiscountedPrice = Number.isFinite(rawInfo.lovesDiscountedPrice)
    ? rawInfo.lovesDiscountedPrice
    : (brand === 'loves' ? Number((regularPrice - 0.10).toFixed(3)) : regularPrice);
  const defaultSplash = tankCap <= 28 ? catalog.targetSplash26 : catalog.targetSplash36;
  const targetSplash = Number.isFinite(rawInfo.targetSplash) && rawInfo.targetSplash > 0
    ? rawInfo.targetSplash
    : defaultSplash;
  const fuelDoorOpen = typeof rawInfo.fuelDoorOpen === 'boolean'
    ? rawInfo.fuelDoorOpen
    : typeof app.truck?.isFuelDoorOpen === 'function'
      ? Boolean(app.truck.isFuelDoorOpen())
      : Boolean(app.lastState.fuelDoorOpen);

  app.pumpSession = {
    stationId: rawInfo.stationId || catalog.stationId,
    stationKey,
    stationName: rawInfo.stationName || rawInfo.name || catalog.stationName,
    address: rawInfo.address || catalog.address,
    brand,
    brandBadge: catalog.brandBadge,
    pumpId: rawInfo.pumpId || null,
    pumpNum: Number.isFinite(rawInfo.pumpNum) ? rawInfo.pumpNum : null,
    regularPrice,
    lovesDiscountedPrice,
    isE15Trap: Boolean(rawInfo.isE15Trap || catalog.isE15Trap || brand === 'pilot'),
    fuelDoorOpen,
    useCostcoCard: Boolean(rawInfo.costcoCardActive),
    useLovesApp: Boolean(rawInfo.lovesAppActive),
    usePayPal5: Boolean(rawInfo.usePayPal5 && rawInfo.authorized),
    authorized: Boolean(rawInfo.authorized),
    pumping: false,
    holding: false,
    pumpMode: null,
    startFuelGal: fuelGal,
    fuelGal,
    tankCap,
    targetSplash,
    sessionGallons: 0,
    sessionDollars: 0,
    receipt: null,
    localFallbackRaf: null,
    lastLocalTs: 0
  };

  app.pumpTerminalOpen = true;
  els.pumpTerminal.dataset.brand = brand;
  els.pumpTerminalBackdrop.hidden = false;
  els.pumpTerminal.hidden = false;
  els.pitstopToast.hidden = true;
  document.body.classList.remove('has-pitstop-toast');
  document.body.classList.add('pump-terminal-open');

  renderPumpTerminal();
  syncHudChrome();
}

function renderPumpTerminal() {
  const s = app.pumpSession;
  if (!s || !els.pumpTerminal) return;

  const { pumpPrice, netPrice } = getEffectivePumpPricing(s);
  const remaining = Math.max(0, s.tankCap - s.fuelGal);
  const pumpNumMatch = String(s.pumpId || '').match(/(\d+)$/);
  const bayNum = Number.isFinite(s.pumpNum) ? String(s.pumpNum) : (pumpNumMatch ? pumpNumMatch[1] : null);

  // Header
  if (els.ptBrandBadge) els.ptBrandBadge.textContent = s.brandBadge;
  if (els.ptPumpBay) {
    els.ptPumpBay.textContent = s.isE15Trap
      ? '⛔ E15 HAZARD'
      : bayNum
        ? `PUMP #${bayNum} · REG 87`
        : 'AUTO BAY · REG 87';
  }
  if (els.ptStationName) els.ptStationName.textContent = s.stationName;
  if (els.ptStationAddr) els.ptStationAddr.textContent = s.address;
  if (els.ptTankChip) els.ptTankChip.textContent = `${s.fuelGal.toFixed(1)} / ${s.tankCap.toFixed(0)}g`;

  // Pilot #328 [E15] Hazard Lockout vs Normal Flow
  if (els.ptE15Lockout) els.ptE15Lockout.hidden = !s.isE15Trap;
  if (els.ptNormalFlow) els.ptNormalFlow.hidden = s.isE15Trap;
  if (s.isE15Trap) return;

  // Step 1: F-150 Fuel Cap Status
  if (els.ptStep1) els.ptStep1.classList.toggle('is-complete', s.fuelDoorOpen);
  if (els.ptCapStatus) els.ptCapStatus.classList.toggle('is-open', s.fuelDoorOpen);
  if (els.ptCapStatusText) els.ptCapStatusText.textContent = s.fuelDoorOpen ? 'OPEN ✓' : 'CLOSED';
  if (els.btnPtFuelCap) {
    els.btnPtFuelCap.classList.toggle('is-open', s.fuelDoorOpen);
    els.btnPtFuelCap.textContent = s.fuelDoorOpen ? '🔒 Fuel Cap Open ✓' : '🔓 Open Fuel Cap';
  }

  // Step 2: Rewards & Payment
  const isCostco = s.brand === 'costco';
  if (els.ptRewardsCostco) els.ptRewardsCostco.hidden = !isCostco;
  if (els.ptRewardsLoves) els.ptRewardsLoves.hidden = isCostco;
  if (els.ptStep2) els.ptStep2.classList.toggle('is-complete', s.authorized);
  if (els.ptPayBadge) {
    els.ptPayBadge.classList.toggle('is-auth', s.authorized);
    els.ptPayBadge.textContent = s.authorized
      ? 'AUTHORIZED ✓'
      : isCostco && s.useCostcoCard
        ? 'MEMBER OK · TAP PAY'
        : !isCostco && s.useLovesApp
          ? '-10¢ APPLIED · TAP PAY'
          : 'TAP TO AUTHORIZE';
  }

  if (isCostco) {
    els.btnPtCostcoCard?.classList.toggle('is-selected', s.useCostcoCard);
    if (els.ptCostcoCardSub) {
      els.ptCostcoCardSub.textContent = s.useCostcoCard
        ? 'Gold Star Membership verified ✓'
        : 'Required for Costco Gas';
    }
    els.btnPtPaypalCostco?.classList.toggle('is-selected', s.usePayPal5);
    if (els.ptPaypalCostcoSub) {
      els.ptPaypalCostcoSub.textContent = s.usePayPal5
        ? `Authorized ✓ · $${(s.regularPrice * 0.95).toFixed(3)}/gal net`
        : `PIN Debit · $${(s.regularPrice * 0.95).toFixed(3)}/gal net (-5%)`;
    }
  } else {
    els.btnPtLovesApp?.classList.toggle('is-selected', s.useLovesApp);
    if (els.ptLovesAppSub) {
      els.ptLovesAppSub.textContent = s.useLovesApp
        ? `Active ✓ · Dropped $${s.regularPrice.toFixed(3)} → $${s.lovesDiscountedPrice.toFixed(3)}`
        : `Drops $${s.regularPrice.toFixed(3)} → $${s.lovesDiscountedPrice.toFixed(3)} pump!`;
    }
    els.btnPtPaypalLoves?.classList.toggle('is-selected', s.usePayPal5);
    if (els.ptPaypalLovesSub) {
      const previewNet = (s.useLovesApp ? s.lovesDiscountedPrice : s.regularPrice) * 0.95;
      els.ptPaypalLovesSub.textContent = s.usePayPal5
        ? `Authorized ✓ · $${previewNet.toFixed(3)}/gal net`
        : `Drops to $${previewNet.toFixed(3)}/gal net after 5% back`;
    }
  }

  // Price comparison strip
  if (els.ptStripPump) {
    if (s.brand === 'loves' && s.useLovesApp) {
      els.ptStripPump.innerHTML = `<s>$${s.regularPrice.toFixed(3)}</s>$${pumpPrice.toFixed(3)}`;
    } else {
      els.ptStripPump.textContent = `$${pumpPrice.toFixed(3)}`;
    }
  }
  if (els.ptStripNet) {
    els.ptStripNet.textContent = `$${netPrice.toFixed(3)}`;
  }

  // Step 3: Digital LCD & Pumping Controls
  if (els.ptLcd) els.ptLcd.classList.toggle('is-pumping', s.pumping);
  if (els.ptLcdSale) els.ptLcdSale.textContent = `$${s.sessionDollars.toFixed(2).padStart(5, '0')}`;
  if (els.ptLcdGallons) els.ptLcdGallons.textContent = s.sessionGallons.toFixed(3).padStart(6, '0');
  if (els.ptLcdPrice) els.ptLcdPrice.textContent = `$${pumpPrice.toFixed(3)}`;

  const tankPct = Math.max(0, Math.min(100, (s.fuelGal / s.tankCap) * 100));
  if (els.ptLcdTankFill) els.ptLcdTankFill.style.width = `${tankPct.toFixed(1)}%`;
  if (els.ptLcdTankText) {
    els.ptLcdTankText.textContent = `TANK: ${s.fuelGal.toFixed(1)} / ${s.tankCap.toFixed(0)} GAL`;
  }
  if (els.ptLcdStatus) {
    els.ptLcdStatus.textContent = s.pumping
      ? 'PUMPING 87 REG…'
      : remaining < 0.08
        ? 'TANK FULL ✓'
        : s.sessionGallons > 0.01
          ? 'PAUSED'
          : s.authorized
            ? 'READY TO PUMP'
            : 'HOLD OR QUICK FILL';
  }

  const splashAmt = Math.min(remaining, Math.max(1, s.targetSplash || 10));
  const showReceiptStep = Boolean(s.receipt);
  if (els.ptStep3) els.ptStep3.classList.toggle('is-complete', showReceiptStep);
  if (els.ptPumpControls) els.ptPumpControls.hidden = showReceiptStep;

  if (els.btnPtHoldPump) {
    els.btnPtHoldPump.classList.toggle('is-holding', s.holding);
    els.btnPtHoldPump.disabled = remaining < 0.05 || (s.pumping && !s.holding);
  }
  if (els.ptHoldLabel) {
    els.ptHoldLabel.textContent = s.holding
      ? 'Pumping 87 Regular… (Release to Pause)'
      : remaining < 0.05
        ? 'Tank 100% Full ✓'
        : 'Hold to Pump 87 Regular';
  }
  if (els.btnPtFillSplash) {
    const canSplash = remaining > 0.25 && splashAmt < remaining - 0.4;
    els.btnPtFillSplash.hidden = !canSplash;
    els.btnPtFillSplash.disabled = s.pumping;
    els.btnPtFillSplash.textContent = `⚡ Fill ${splashAmt.toFixed(1)}g Splash`;
  }
  if (els.btnPtFillFull) {
    els.btnPtFillFull.disabled = s.pumping || remaining < 0.05;
    els.btnPtFillFull.textContent = `🔋 Fill Tank Full (${s.tankCap.toFixed(0)}g)`;
  }

  const showStop = s.pumping && !s.holding;
  const showPrint = !s.pumping && s.sessionGallons > 0.01 && !showReceiptStep;
  if (els.ptActiveRow) els.ptActiveRow.hidden = !(showStop || showPrint);
  if (els.btnPtStopPump) els.btnPtStopPump.hidden = !showStop;
  if (els.btnPtPrintReceipt) els.btnPtPrintReceipt.hidden = !showPrint;

  // Step 4: Digital Receipt
  if (els.ptStep4) els.ptStep4.hidden = !showReceiptStep;
  if (showReceiptStep && s.receipt) {
    const r = s.receipt;
    if (els.ptRecStation) els.ptRecStation.textContent = s.stationName.toUpperCase();
    if (els.ptRecMeta) {
      const lovesTag = s.brand === 'loves' && s.useLovesApp ? " · LOVE'S APP -10¢" : '';
      const bayTag = bayNum ? `PUMP #${bayNum}` : 'REG 87 BAY';
      els.ptRecMeta.textContent = `${bayTag} · REGULAR 87${lovesTag}`;
    }
    if (els.ptRecGallons) els.ptRecGallons.textContent = `${r.gallons.toFixed(3)} GAL`;
    if (els.ptRecUnit) els.ptRecUnit.textContent = `$${r.pumpPrice.toFixed(3)} / gal`;
    if (els.ptRecTotal) els.ptRecTotal.textContent = `$${r.pumpTotal.toFixed(2)}`;
    if (els.ptRecCashback) {
      els.ptRecCashback.textContent = r.cashback5 > 0.005 ? `-$${r.cashback5.toFixed(2)}` : '$0.00';
    }
    if (els.ptRecNet) {
      const effPerGal = r.gallons > 0.001 ? r.netTotal / r.gallons : r.pumpPrice;
      els.ptRecNet.textContent = `$${r.netTotal.toFixed(2)} ($${effPerGal.toFixed(3)}/g)`;
    }
    if (els.ptRecSaved) {
      els.ptRecSaved.textContent = `SAVED $${r.savedVsLa.toFixed(2)} vs LA ($${LA_METRO_REG87_PRICE.toFixed(3)}/gal)`;
    }
    if (els.btnPtPumpMore) {
      els.btnPtPumpMore.hidden = remaining < 0.2;
    }
  }
}

function togglePumpFuelDoor(forceOpen) {
  const s = app.pumpSession;
  if (!s) return;
  const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !s.fuelDoorOpen;
  s.fuelDoorOpen = nextOpen;
  if (typeof app.game?.openTruckFuelDoor === 'function') {
    try {
      app.game.openTruckFuelDoor(nextOpen);
    } catch {}
  } else if (typeof app.truck?.setFuelDoorOpen === 'function') {
    try {
      app.truck.setFuelDoorOpen(nextOpen);
    } catch {}
  }
  renderPumpTerminal();
}

function syncPumpPaymentToEngine() {
  const s = app.pumpSession;
  if (!s || s.isE15Trap) return;
  const authReady = s.brand === 'costco'
    ? (s.useCostcoCard && s.usePayPal5) || s.usePayPal5
    : s.usePayPal5;
  if (authReady) s.authorized = true;
  if (typeof app.game?.payAtPump === 'function') {
    try {
      const res = app.game.payAtPump({
        stationId: s.stationId,
        pumpId: s.pumpId,
        useLovesApp: s.useLovesApp,
        useCostcoCard: s.useCostcoCard,
        usePayPal5: s.usePayPal5
      });
      if (res && res.ok) {
        syncResolvedPumpIdentity(s, res);
        if (s.brand === 'loves' && res.lovesAppActive) s.useLovesApp = true;
      }
    } catch {}
  }
  renderPumpTerminal();
}

function ensurePumpAuthorizedAndCapOpen() {
  const s = app.pumpSession;
  if (!s || s.isE15Trap) return;
  if (!s.fuelDoorOpen) {
    togglePumpFuelDoor(true);
  }
  if (!s.authorized) {
    if (s.brand === 'costco') s.useCostcoCard = true;
    s.usePayPal5 = true;
    s.authorized = true;
    syncPumpPaymentToEngine();
  }
}

function runLocalPumpFallback(mode, targetGallons) {
  const s = app.pumpSession;
  if (!s) return;
  cancelLocalPumpFallback();
  const startSessGal = s.sessionGallons;
  const goalSessGal = startSessGal + Math.max(0, targetGallons);
  s.lastLocalTs = performance.now();

  const step = (now) => {
    if (!app.pumpSession || !app.pumpSession.pumping) return;
    const dt = Math.min(0.1, Math.max(0.008, (now - s.lastLocalTs) / 1000));
    s.lastLocalTs = now;
    const rateGps = mode === 'hold' ? 3.2 : 5.5;
    const add = rateGps * dt;
    const nextSess = Math.min(goalSessGal, s.sessionGallons + add);
    const delta = nextSess - s.sessionGallons;
    const { pumpPrice } = getEffectivePumpPricing(s);
    s.sessionGallons = nextSess;
    s.sessionDollars = s.sessionGallons * pumpPrice;
    s.fuelGal = Math.min(s.tankCap, s.startFuelGal + s.sessionGallons);
    app.lastState.fuelGal = s.fuelGal;
    renderPumpTerminal();

    if (s.sessionGallons >= goalSessGal - 0.002 || s.fuelGal >= s.tankCap - 0.01) {
      s.pumping = false;
      s.holding = false;
      cancelLocalPumpFallback();
      app.game?.refuelNow?.();
      finalizePumpReceipt(s);
      renderPumpTerminal();
      return;
    }
    s.localFallbackRaf = requestAnimationFrame(step);
  };
  s.localFallbackRaf = requestAnimationFrame(step);
}

function startTerminalPump(mode) {
  const s = app.pumpSession;
  if (!s || s.isE15Trap) return;
  const remaining = Math.max(0, s.tankCap - s.fuelGal);
  if (remaining < 0.05) {
    showStatusToast('✓ 2009 F-150 tank is already 100% full!', 'pine');
    return;
  }

  ensurePumpAuthorizedAndCapOpen();
  s.receipt = null;
  s.pumping = true;
  s.holding = mode === 'hold';
  s.pumpMode = mode;

  const targetGallons = mode === 'splash'
    ? Math.min(remaining, Math.max(1, s.targetSplash || 10))
    : remaining;
  const { pumpPrice } = getEffectivePumpPricing(s);

  renderPumpTerminal();

  if (typeof app.game?.startAuthorizedPump === 'function') {
    try {
      const res = app.game.startAuthorizedPump({
        stationId: s.stationId,
        pumpId: s.pumpId,
        mode,
        targetGallons,
        useLovesApp: s.useLovesApp,
        useCostcoCard: s.useCostcoCard,
        usePayPal5: s.usePayPal5,
        unitPrice: pumpPrice
      });
      if (res && typeof res === 'object') {
        syncResolvedPumpIdentity(s, res);
      }
      if (res && typeof res.then === 'function') {
        res.then((receipt) => {
          if (app.pumpSession !== s) return;
          if (receipt && typeof receipt === 'object' && (Number.isFinite(receipt.gallons) || Number.isFinite(receipt.gallonsPrecise))) {
            s.pumping = false;
            s.holding = false;
            finalizePumpReceipt(s, receipt);
            renderPumpTerminal();
          }
        }).catch(() => {});
      } else if (res && typeof res === 'object' && (Number.isFinite(res.gallons) || Number.isFinite(res.gallonsPrecise)) && res.done) {
        s.pumping = false;
        s.holding = false;
        finalizePumpReceipt(s, res);
        renderPumpTerminal();
      } else {
        renderPumpTerminal();
      }
      return;
    } catch (err) {
      console.warn('startAuthorizedPump fallback:', err);
    }
  }
  runLocalPumpFallback(mode, targetGallons);
}

function stopTerminalPump({ showReceiptIfDone = false } = {}) {
  const s = app.pumpSession;
  if (!s) return;
  const wasPumping = s.pumping;
  s.pumping = false;
  s.holding = false;
  cancelLocalPumpFallback();

  if (wasPumping) {
    if (s.pumpMode === 'hold' && typeof app.game?.pauseAuthorizedPump === 'function') {
      try {
        app.game.pauseAuthorizedPump();
      } catch {}
    } else if (typeof app.game?.stopPumping === 'function') {
      try {
        app.game.stopPumping();
      } catch {}
    }
  }

  const tankFull = s.fuelGal >= s.tankCap - 0.08;
  if ((showReceiptIfDone || tankFull) && s.sessionGallons > 0.01) {
    finalizePumpReceipt(s);
  }
  renderPumpTerminal();
}

function updatePumpTerminalFromEngine(pumpState) {
  const s = app.pumpSession;
  if (!s || !pumpState) return;
  if (pumpState.finished) return;
  syncResolvedPumpIdentity(s, pumpState);
  const { pumpPrice } = getEffectivePumpPricing(s);
  const active = Boolean(pumpState.active);
  const isPaused = Boolean(pumpState.paused);

  if (Number.isFinite(pumpState.gallons)) {
    s.sessionGallons = Math.max(s.sessionGallons, pumpState.gallons);
  }
  if (Number.isFinite(pumpState.dollars)) {
    s.sessionDollars = Math.max(s.sessionDollars, pumpState.dollars);
  } else {
    s.sessionDollars = s.sessionGallons * pumpPrice;
  }
  if (Number.isFinite(pumpState.fuelGal)) {
    s.fuelGal = pumpState.fuelGal;
  } else if (Number.isFinite(app.lastState.fuelGal)) {
    s.fuelGal = app.lastState.fuelGal;
  }

  const finishedAuto =
    (Boolean(pumpState.done) && !active && !isPaused) ||
    (s.pumping && !active && !isPaused && s.pumpMode !== 'hold' && s.sessionGallons > 0.01);

  if (finishedAuto) {
    s.pumping = false;
    s.holding = false;
    finalizePumpReceipt(s, pumpState.receipt || null);
  } else if (active) {
    s.pumping = true;
  } else if (!s.holding || isPaused) {
    s.pumping = false;
    s.holding = false;
    if (s.fuelGal >= s.tankCap - 0.08 && s.sessionGallons > 0.01) {
      finalizePumpReceipt(s, pumpState.receipt || null);
    }
  }
  renderPumpTerminal();
}

function hangUpAndClosePumpTerminal({ quiet = false } = {}) {
  const s = app.pumpSession;
  if (!app.pumpTerminalOpen) return;
  cancelLocalPumpFallback();

  if (s?.pumping) {
    s.pumping = false;
    s.holding = false;
    try { app.game?.stopPumping?.(); } catch {}
  }

  let receipt = s?.receipt || null;
  if (!receipt && s && s.sessionGallons > 0.01) {
    receipt = buildPumpReceipt(s);
  }

  if (typeof app.game?.finishPumpSession === 'function') {
    try {
      const engineRes = app.game.finishPumpSession();
      const engineRec = engineRes?.receipt || engineRes;
      const engGal = Number.isFinite(engineRec?.gallonsPrecise) ? engineRec.gallonsPrecise : engineRec?.gallons;
      if (engineRec && typeof engineRec === 'object' && Number.isFinite(engGal) && engGal > 0) {
        receipt = buildPumpReceipt(s, engineRec);
      }
    } catch {}
  } else {
    app.game?.stopPumping?.();
    if (s?.fuelDoorOpen) {
      app.game?.openTruckFuelDoor?.(false);
      app.truck?.setFuelDoorOpen?.(false);
    }
  }

  if (receipt && receipt.gallons > 0.05 && app.activePitStop) {
    app.dismissedStopId = app.activePitStop.id || app.activePitStop.label || 'stop';
  }

  app.pumpTerminalOpen = false;
  app.pumpSession = null;
  els.pumpTerminalBackdrop.hidden = true;
  els.pumpTerminal.hidden = true;
  document.body.classList.remove('pump-terminal-open');
  syncHudChrome();

  if (!quiet && receipt && receipt.gallons > 0.05) {
    showStatusToast(
      `✅ +${receipt.gallons.toFixed(1)}g · Net $${receipt.netTotal.toFixed(2)} · Saved $${receipt.savedVsLa.toFixed(2)} vs LA`,
      'pine'
    );
  }
}

function selectEnginePart(partOrId) {
  const id = typeof partOrId === 'string'
    ? partOrId
    : (partOrId?.id || partOrId?.partId || partOrId?.enginePart || 'triton_v8');
  app.activeEnginePart = id;
  const fallback = ENGINE_PART_CATALOG[id] || ENGINE_PART_CATALOG.triton_v8;
  const title = (typeof partOrId === 'object' && (partOrId?.label || partOrId?.title || partOrId?.engineLabel)) || fallback.title;
  const info = (typeof partOrId === 'object' && (partOrId?.info || partOrId?.description || partOrId?.engineInfo)) || fallback.info;

  if (els.enginePartTitle) els.enginePartTitle.textContent = title;
  if (els.enginePartInfo) els.enginePartInfo.textContent = info;
  if (els.btnEngineOilCheck) {
    const oilDone = readOilCheckState();
    els.btnEngineOilCheck.hidden = id !== 'oil_dipstick';
    els.btnEngineOilCheck.textContent = oilDone ? '✓ Oil Verified (Dash Green)' : '✓ Mark Oil Checked';
  }
  els.enginePartChips?.querySelectorAll('.ep-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.epart === id);
  });
}

function toggleHoodInspect(forceOpen) {
  closeOverlays();
  app.activeVenueId = null;
  els.venueCard.hidden = true;
  handleCabHover(null);
  handleWalkInteractPrompt(null);

  const isCurrentlyOpen = app.lastState.cameraView === 'engine' || Boolean(app.lastState.hoodOpen);
  const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !isCurrentlyOpen;

  if (app.game?.toggleHoodInspect) {
    if (nextOpen !== isCurrentlyOpen) app.game.toggleHoodInspect();
  } else {
    app.game?.setCameraView?.(nextOpen ? 'engine' : 'chase');
  }

  app.lastState.hoodOpen = nextOpen;
  app.lastState.cameraView = nextOpen ? 'engine' : 'chase';
  if (nextOpen) {
    selectEnginePart(app.activeEnginePart || 'triton_v8');
    dismissDrivePrompt(true);
    showLocationBanner('2009 FORD F-150 XL 4×4', '5.4L TRITON V8 · 3-VALVE ENGINE BAY', 'Click glowing parts: Oil Dipstick · Fuse #27 TSB · Intake · Battery · Coolant');
  } else {
    showStatusToast('Hood Closed · Back to Truck');
  }
  syncHudChrome();
}

function markOilCheckedFromEngine() {
  try {
    const cur = JSON.parse(localStorage.getItem(CHECKLIST_STORAGE_KEY) || '{}');
    cur.oil = true;
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(cur));
  } catch {}
  syncOilChecklistToDash();
  selectEnginePart('oil_dipstick');
  showStatusToast('✓ 5W-20 Oil Checked · 3D Cab Dash Lamp is now GREEN!', 'pine');
}

// ============================================================================
// REAL EARTH 3D TILES & AAA GRAPHICS POPOVER CONTROLLERS
// ============================================================================

function formatTriangles(n) {
  if (!Number.isFinite(n) || n < 0) return '--';
  if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M`;
  if (n >= 10000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

function resolveRealLocationId(target) {
  const locs = Array.isArray(app.realLocations) && app.realLocations.length > 0
    ? app.realLocations
    : FALLBACK_REAL_LOCATIONS;

  if (typeof target === 'string') {
    const key = target.trim().toLowerCase();
    const exact = locs.find((l) => l.id === key);
    if (exact) return exact.id;
    const aliasMap = {
      start: 'studio_city',
      studiocity: 'studio_city',
      studio_city: 'studio_city',
      burbank: 'burbank',
      sangorgonio: 'gorgonio',
      gorgonio: 'gorgonio',
      palmdesert: 'palmdesert',
      coachella: 'coachella',
      boxcanyon: 'coachella',
      border: 'quartzsite',
      quartzsite: 'quartzsite',
      wickenburg: 'wickenburg',
      garage: 'garage',
      nightlife: 'garage',
      phoenix: 'garage',
      pcc: 'pcc',
      rally: 'pcc',
      sonesta: 'sonesta',
      hie: 'hie'
    };
    const mapped = aliasMap[key];
    if (mapped && locs.some((l) => l.id === mapped)) return mapped;
  }

  const mile = typeof target === 'number' && Number.isFinite(target)
    ? target
    : Number.isFinite(app.lastState.mile)
      ? app.lastState.mile
      : 0;
  if (mile < 5.2 && locs.some((l) => l.id === 'studio_city')) {
    return 'studio_city';
  }
  let best = locs[0];
  let bestDist = Infinity;
  for (const loc of locs) {
    const d = Math.abs((Number.isFinite(loc.mile) ? loc.mile : 0) - mile);
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  return best?.id || 'studio_city';
}

function getRealLocationRecord(locId) {
  const locs = Array.isArray(app.realLocations) && app.realLocations.length > 0
    ? app.realLocations
    : FALLBACK_REAL_LOCATIONS;
  return locs.find((l) => l.id === locId) || locs[0];
}

function setActiveRealLocationChip(locId, scrollIntoView = false) {
  if (!locId) return;
  app.realLocationId = locId;
  els.real3dLocChips?.querySelectorAll('.real3d-chip').forEach((btn) => {
    const active = btn.dataset.realLoc === locId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-current', active ? 'location' : 'false');
    if (active && scrollIntoView) {
      try {
        btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      } catch {}
    }
  });
}

function populateRealLocationBar() {
  if (typeof app.game?.getRealLocations === 'function') {
    const live = app.game.getRealLocations();
    if (Array.isArray(live) && live.length > 0) {
      app.realLocations = live;
    }
  }
  if (!els.real3dLocChips) return;
  els.real3dLocChips.innerHTML = '';
  app.realLocations.forEach((loc) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `real3d-chip${loc.id === app.realLocationId ? ' active' : ''}`;
    btn.dataset.realLoc = loc.id;
    btn.textContent = REAL_LOCATION_SHORT_LABELS[loc.id] || loc.short || loc.name || loc.id;
    const tagStr = loc.tag ? ` · ${loc.tag}` : '';
    const mileStr = Number.isFinite(loc.mile) ? ` · MI ${loc.mile.toFixed(1)}` : '';
    btn.title = `${loc.name || btn.textContent}${tagStr}${mileStr}`;
    btn.addEventListener('click', () => jumpToRealLocationById(loc.id));
    els.real3dLocChips.appendChild(btn);
  });
}

function refreshRealAttribution(overrideText) {
  if (!els.real3dAttributionText) return;
  let raw = typeof overrideText === 'string' ? overrideText : '';
  if (!raw && typeof app.game?.getRealAttribution === 'function') {
    try {
      raw = app.game.getRealAttribution() || '';
    } catch {}
  }
  const clean = String(raw || '').trim();
  const display = clean || 'Map data ©2026 Google · Photorealistic 3D Tiles';
  setTextCached(els.real3dAttributionText, 'realAttrText', display);
}

function ensureLiveSyncTimer() {
  const needsTimer = app.graphicsOpen || app.worldMode === 'real3d';
  if (needsTimer && !app.liveSyncTimer) {
    app.liveSyncTimer = setInterval(refreshRenderStatsAndAttribution, 500);
  } else if (!needsTimer && app.liveSyncTimer) {
    clearInterval(app.liveSyncTimer);
    app.liveSyncTimer = null;
  }
}

function refreshRenderStatsAndAttribution() {
  let stats = null;
  if (typeof app.game?.getRenderStats === 'function') {
    try {
      stats = app.game.getRenderStats();
    } catch {}
  }

  // Keep worldMode synced if engine switched modes internally (e.g., interior walk or fallback)
  let engineMode = stats?.worldMode;
  if (!engineMode && typeof app.game?.getWorldMode === 'function') {
    try {
      engineMode = app.game.getWorldMode();
    } catch {}
  }
  if ((engineMode === 'real3d' || engineMode === 'custom') && engineMode !== app.worldMode) {
    app.worldMode = engineMode;
    syncHudChrome();
  }

  if (app.worldMode === 'real3d') {
    if (stats?.realLocationId && stats.realLocationId !== app.realLocationId) {
      setActiveRealLocationChip(stats.realLocationId, false);
    }
    refreshRealAttribution(stats?.realAttribution);
  }

  if (app.graphicsOpen && els.gfxStatsReadout) {
    const fps = Number.isFinite(stats?.fps) ? Math.round(stats.fps) : '--';
    const draws = Number.isFinite(stats?.drawCalls) ? Math.round(stats.drawCalls) : '--';
    const tris = formatTriangles(stats?.triangles);
    setTextCached(els.gfxStatsReadout, 'gfxStats', `${fps} FPS · ${draws} draws · ${tris} tris`);
    if (stats?.quality && stats.quality !== app.graphicsOpts.quality) {
      syncGraphicsControlsFromEngine();
    }
  }

  ensureLiveSyncTimer();
}

function returnToCustomWorldForInterior() {
  if (app.worldMode !== 'real3d') return;
  if (typeof app.game?.setWorldMode === 'function') {
    try {
      app.game.setWorldMode('custom');
    } catch {}
  }
  app.worldMode = 'custom';
  ensureLiveSyncTimer();
  syncHudChrome();
}

function setWorldMode(nextMode, optionalLocationId, { silent = false } = {}) {
  const targetMode = nextMode === 'real3d' ? 'real3d' : 'custom';
  closeOverlays();
  closeGraphicsPopover();
  if (els.helpPopover) {
    els.helpPopover.hidden = true;
    els.btnHelp?.setAttribute('aria-expanded', 'false');
  }

  if (targetMode === 'real3d') {
    if (app.activeVenueId) {
      app.activeVenueId = null;
      els.venueCard.hidden = true;
    }
    const locId = optionalLocationId || resolveRealLocationId(app.lastState.mile);
    if (typeof app.game?.setWorldMode === 'function') {
      try {
        app.game.setWorldMode('real3d', locId);
      } catch (err) {
        console.error('setWorldMode(real3d) error:', err);
      }
    }
    const confirmedMode = typeof app.game?.getWorldMode === 'function'
      ? app.game.getWorldMode()
      : 'real3d';

    if (confirmedMode !== 'real3d') {
      app.worldMode = 'custom';
      ensureLiveSyncTimer();
      syncHudChrome();
      if (!silent) showStatusToast('Real Earth 3D tiles unavailable on this session', 'amber');
      return;
    }

    app.worldMode = 'real3d';
    const liveStats = typeof app.game?.getRenderStats === 'function' ? app.game.getRenderStats() : null;
    const activeId = liveStats?.realLocationId || locId;
    setActiveRealLocationChip(activeId, true);
    refreshRealAttribution(liveStats?.realAttribution);
    ensureLiveSyncTimer();
    syncHudChrome();

    if (!silent) {
      const loc = getRealLocationRecord(activeId);
      showLocationBanner(
        `LIVE GOOGLE EARTH 3D · ${loc?.tag || 'PHOTOREALISTIC TILES'}`,
        (loc?.name || 'Real Earth 3D').toUpperCase(),
        'Real 3D Tiles · Drive your 2009 F-150 or press F to walk · Pick any GPS stop above',
        4000
      );
    }
    return;
  }

  if (typeof app.game?.setWorldMode === 'function') {
    try {
      app.game.setWorldMode('custom');
    } catch (err) {
      console.error('setWorldMode(custom) error:', err);
    }
  }
  app.worldMode = 'custom';
  ensureLiveSyncTimer();
  syncHudChrome();
  if (!silent) {
    showStatusToast('🏜️ Custom Walk-In World Active', 'pine');
  }
}

function jumpToRealLocationById(locId) {
  if (!locId) return;
  const resolvedId = resolveRealLocationId(locId);
  const loc = getRealLocationRecord(resolvedId);
  closeOverlays();
  if (app.activeVenueId) {
    app.activeVenueId = null;
    els.venueCard.hidden = true;
  }

  if (app.worldMode !== 'real3d') {
    setWorldMode('real3d', resolvedId, { silent: true });
    if (app.worldMode !== 'real3d') return;
  } else if (typeof app.game?.jumpRealLocation === 'function') {
    try {
      app.game.jumpRealLocation(resolvedId);
    } catch (err) {
      console.error('jumpRealLocation error:', err);
    }
  }

  setActiveRealLocationChip(resolvedId, true);
  refreshRealAttribution();
  syncHudChrome();
  if (loc) {
    const coordStr = Number.isFinite(loc.lat) && Number.isFinite(loc.lon)
      ? `${loc.lat.toFixed(4)}°N, ${Math.abs(loc.lon).toFixed(4)}°W`
      : 'Photorealistic 3D Tiles';
    const mileStr = Number.isFinite(loc.mile) ? ` · MI ${loc.mile.toFixed(1)}` : '';
    showLocationBanner(
      `LIVE GOOGLE EARTH 3D · ${loc.tag || 'GPS ANCHOR'}`,
      (loc.name || resolvedId).toUpperCase(),
      `${coordStr}${mileStr} · Streaming Google 3D Mesh`,
      3400
    );
  }
}

function syncGraphicsControlsFromEngine() {
  if (typeof app.game?.getGraphicsOptions === 'function') {
    try {
      const live = app.game.getGraphicsOptions();
      if (live && typeof live === 'object') {
        app.graphicsOpts = { ...app.graphicsOpts, ...live };
      }
    } catch {}
  }

  const quality = String(app.graphicsOpts.quality || 'ultra').toLowerCase();
  const tod = String(app.graphicsOpts.timeOfDay || 'auto').toLowerCase();

  setTextCached(els.gfxQualityBadge, 'gfxBadge', quality.toUpperCase());

  els.graphicsPopover?.querySelectorAll('[data-gfx-quality]').forEach((btn) => {
    const active = btn.dataset.gfxQuality === quality;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  els.graphicsPopover?.querySelectorAll('[data-gfx-tod]').forEach((btn) => {
    const active = btn.dataset.gfxTod === tod;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  els.graphicsPopover?.querySelectorAll('[data-gfx-opt]').forEach((btn) => {
    const key = btn.dataset.gfxOpt;
    const isOn = Boolean(app.graphicsOpts[key]);
    btn.classList.toggle('is-on', isOn);
    btn.setAttribute('aria-checked', String(isOn));
  });
}

function openGraphicsPopover() {
  if (!els.graphicsPopover) return;
  exitPointerLockSafe();
  closeTripPhone();
  closeDrawer();
  hangUpAndClosePumpTerminal({ quiet: true });
  if (els.helpPopover) {
    els.helpPopover.hidden = true;
    els.btnHelp?.setAttribute('aria-expanded', 'false');
  }
  app.graphicsOpen = true;
  document.body.classList.add('graphics-open');
  hideLocationBanner();
  els.graphicsPopover.hidden = false;
  syncGraphicsControlsFromEngine();
  refreshRenderStatsAndAttribution();
  ensureLiveSyncTimer();
  syncHudChrome();
  syncDrivePromptVisibility();
}

function closeGraphicsPopover() {
  if (!app.graphicsOpen) return;
  app.graphicsOpen = false;
  document.body.classList.remove('graphics-open');
  if (els.graphicsPopover) els.graphicsPopover.hidden = true;
  ensureLiveSyncTimer();
  syncHudChrome();
  syncDrivePromptVisibility();
}

function toggleGraphicsPopover() {
  if (app.graphicsOpen) closeGraphicsPopover();
  else openGraphicsPopover();
}

// ============================================================================
// HUD CHROME SYNCHRONIZATION (ZERO OVERLAP, CLEAN GAME VIEWPORT)
// ============================================================================

function syncHudChrome() {
  const mode = app.lastState.mode || 'cruise';
  const camView = app.lastState.cameraView || 'chase';
  const inWalk = mode === 'walk';
  const inEngine = camView === 'engine' || Boolean(app.lastState.hoodOpen);
  const inCab = camView === 'cab' && !inWalk && !inEngine && !app.activeVenueId && mode !== 'orbit';
  const inOrbit = Boolean(app.activeVenueId) || mode === 'orbit';
  const inReal3d = app.worldMode === 'real3d';
  const overlayOpen = Boolean(app.openDrawer) || app.phoneOpen || app.pumpTerminalOpen;
  const compact = window.innerWidth <= 640;

  // Mode Switcher Active States
  const isDrivingMode = (mode === 'drive' || mode === 'cruise') && !inCab && !inEngine && !inOrbit;
  els.btnMode.classList.toggle('active', isDrivingMode);
  els.btnMode.classList.toggle('is-freedrive', mode === 'drive' && !inWalk);
  setTextCached(
    els.btnModeLabel,
    'modeLbl',
    inWalk
      ? (compact ? 'F-150' : 'Enter F-150')
      : mode === 'drive'
        ? (compact ? 'Free' : 'Free Drive')
        : (compact ? 'Auto' : 'Auto-Cruise')
  );

  els.btnCab.classList.toggle('active', inCab);
  setTextCached(els.btnCabLabel, 'cabLbl', compact ? 'Cab' : 'In-Cab');

  els.btnWalk.classList.toggle('active', inWalk);
  setTextCached(els.btnWalkLabel, 'walkLbl', inWalk ? 'On Foot' : 'Walk');

  els.btnHood.classList.toggle('active', inEngine);
  setTextCached(els.btnHoodLabel, 'hoodLbl', inEngine ? 'Close' : (compact ? 'V8' : '5.4L V8'));

  els.btnTravel.classList.toggle('active', app.openDrawer === 'travel');
  setTextCached(els.btnTravelLabel, 'travelLbl', compact ? 'Travel' : 'Fast Travel');

  els.btnReal3d?.classList.toggle('active', inReal3d);
  els.btnReal3d?.setAttribute('aria-pressed', String(inReal3d));
  setTextCached(els.btnReal3dLabel, 'real3dLbl', compact ? 'Earth' : 'Real Earth 3D');

  els.btnGraphics?.classList.toggle('is-active', app.graphicsOpen);
  els.btnGraphics?.setAttribute('aria-expanded', String(app.graphicsOpen));
  setTextCached(els.btnGraphicsLabel, 'gfxLbl', compact ? 'GFX' : 'Graphics');

  if (els.btnPointerLock) {
    els.btnPointerLock.hidden = isTouchCapable() || compact;
  }

  els.btnPhone?.classList.toggle('is-active', app.phoneOpen);

  // Real Earth 3D GPS Location Bar & Mandatory Bottom-Center Google Attribution
  if (els.real3dLocBar) els.real3dLocBar.hidden = !inReal3d || overlayOpen;
  if (els.real3dAttribution) els.real3dAttribution.hidden = !inReal3d || overlayOpen;
  document.body.classList.toggle('real3d-mode', inReal3d && !overlayOpen);
  document.body.classList.toggle('in-engine-view', inEngine && !overlayOpen);
  document.body.classList.toggle('in-venue-view', inOrbit && !overlayOpen);

  // Touch Pad visibility (auto on coarse-pointer touch screens in exterior drive or walk; off by default in-cab so props/chips stay unobstructed unless manually toggled!)
  const shouldShowTouch =
    !overlayOpen &&
    !inOrbit &&
    !inEngine &&
    (app.touchPadManual === true ||
      (app.touchPadManual === null && isTouchCapable() && !inCab && (mode === 'drive' || inWalk)));
  els.touchPad.hidden = !shouldShowTouch;
  document.body.classList.toggle('touch-pad-open', shouldShowTouch);
  document.body.classList.toggle('in-cab-view', inCab && !overlayOpen);
  els.btnTouchToggle.classList.toggle('is-active', shouldShowTouch);
  els.btnTouchToggle.setAttribute('aria-pressed', String(shouldShowTouch));
  setTextCached(els.touchGasLbl, 'touchGasLbl', inWalk ? 'FWD' : 'GAS');
  setTextCached(els.touchBrakeLbl, 'touchBrakeLbl', inWalk ? 'BACK' : 'BRAKE');
  setTextCached(els.touchBrakeSub, 'touchBrakeSub', inWalk ? 'STEP' : 'HOLD REV');

  // Contextual Bottom-Center & Corner Cards (never overlap radar!)
  els.cabStrip.hidden = !inCab || overlayOpen;
  els.engineCard.hidden = !inEngine || overlayOpen;
  els.venueCard.hidden = !app.activeVenueId || overlayOpen;
  if (overlayOpen || inWalk || inEngine || app.activeVenueId) {
    els.pitstopToast.hidden = true;
  }
  document.body.classList.toggle('has-pitstop-toast', !els.pitstopToast.hidden);

  const hideRadar = inEngine || Boolean(app.activeVenueId) || overlayOpen;
  els.minimapWrap.hidden = hideRadar;
  els.hudBr.hidden = overlayOpen;

  if (els.radioTuner) {
    const showRadio = app.radioState.index > 0 && !app.openDrawer;
    els.radioTuner.hidden = !showRadio;
    document.body.classList.toggle('radio-active', showRadio);
  }
  if ((!inCab && !inEngine) || overlayOpen) {
    handleCabHover(null);
  }
  if (overlayOpen || app.lastState.pumping) {
    if (els.walkInteractPill) els.walkInteractPill.hidden = true;
    document.body.classList.remove('has-walk-interact');
  } else if (app.nearbyInteractable && els.walkInteractPill) {
    els.walkInteractPill.hidden = false;
    document.body.classList.add('has-walk-interact');
  }

  syncPointerLockUI(app.pointerLocked);
  syncDrivePromptVisibility();
}

function updateGearDisplay(mode, speedMph, reversing) {
  if (!els.hudGears) return;
  let gear = 'D';
  if (mode === 'walk' || mode === 'orbit' || app.lastState.hoodOpen) {
    gear = 'P';
  } else if (reversing || speedMph < -0.5) {
    gear = 'R';
  } else if (Math.abs(speedMph) < 0.6) {
    gear = mode === 'drive' ? 'N' : 'P';
  } else {
    gear = 'D';
  }
  if (app.domCache.gear === gear) return;
  app.domCache.gear = gear;
  els.hudGears.querySelectorAll('[data-gear]').forEach((el) => {
    el.classList.toggle('active', el.dataset.gear === gear);
  });
}

function handleHudUpdate(state = {}) {
  const mile = Number.isFinite(state.mile) ? state.mile : app.lastState.mile;
  const speed = Number.isFinite(state.speedMph) ? state.speedMph : app.lastState.speedMph;
  const fuel = Number.isFinite(state.fuelGal) ? state.fuelGal : app.lastState.fuelGal;
  const tankCap = Number.isFinite(state.tankCap) && state.tankCap > 0 ? state.tankCap : app.lastState.tankCap;
  const mode = state.mode || app.lastState.mode;
  const camView = state.cameraView || app.lastState.cameraView;
  const hoodOpen = typeof state.hoodOpen === 'boolean' ? state.hoodOpen : camView === 'engine';
  const throttle = Number.isFinite(state.throttle) ? state.throttle : app.lastState.throttle;
  const headingDeg = Number.isFinite(state.headingDeg) ? state.headingDeg : app.lastState.headingDeg;
  const compassDir = typeof state.compassDir === 'string' ? state.compassDir : app.lastState.compassDir;
  const steerAngle = Number.isFinite(state.steerAngle) ? state.steerAngle : 0;
  const reversing = Boolean(state.reversing) || speed < -0.5;

  const prevMode = app.lastState.mode;
  const prevCamView = app.lastState.cameraView;
  const prevHoodOpen = Boolean(app.lastState.hoodOpen);

  app.lastState = {
    ...app.lastState,
    ...state,
    mile,
    speedMph: speed,
    fuelGal: fuel,
    tankCap,
    mode,
    cameraView: camView,
    hoodOpen,
    throttle,
    headingDeg,
    compassDir,
    steerAngle,
    reversing
  };

  // Compass readout on radar top badge
  const { dir, degStr } = normalizeCompass(headingDeg, compassDir);
  setTextCached(els.hudCompassDir, 'compassDir', dir);
  setTextCached(els.hudCompassDeg, 'compassDeg', degStr);

  // Zone, road name, milepost, highway shield, clock & GTA Location Title Card
  syncHighwayShieldTelemetry(state);
  const zoneRec = getZoneRecord(mile);
  const roadLabel = state.interiorName || state.locationTitle || state.streetName || state.biomeLabel || zoneRec.title;
  setTextCached(els.hudZone, 'zone', roadLabel);
  setTextCached(els.minimapZone, 'mmZone', state.interiorShort || (state.locationTitle ? state.locationTitle.split('—')[0].trim().slice(0, 18) : zoneRec.short));
  setTextCached(els.hudMile, 'mile', `MI ${mile.toFixed(1)} / ${TOTAL_MILES.toFixed(1)}`);
  setTextCached(els.ftMileReadout, 'ftMile', `MI ${mile.toFixed(1)} / ${TOTAL_MILES.toFixed(1)}`);

  const clockStr = state.clockTime || formatTripClock(mile);
  setTextCached(els.hudClock, 'clock', clockStr);
  setTextCached(els.phoneClock, 'phoneClock', clockStr.replace(/\s*(PT|MST)$/, ''));

  const zoneKey = state.locationKey || state.locationTitle || state.interiorName || zoneRec.id;
  if (!state.locationTitle && app.lastZoneId && app.lastZoneId !== zoneKey && !app.openDrawer && !app.activeVenueId) {
    showLocationBanner(zoneRec.kicker, zoneRec.title, zoneRec.sub);
  }
  app.lastZoneId = zoneKey;

  // Audio button sync
  if (typeof state.audioEnabled === 'boolean' && state.audioEnabled !== app.audioOn) {
    app.audioOn = state.audioEnabled;
    els.btnAudio.classList.toggle('is-active', app.audioOn);
    els.btnAudio.setAttribute('aria-pressed', String(app.audioOn));
  }

  // Seamless mode / view transitions
  if (prevMode !== 'drive' && mode === 'drive') {
    if (app.activeVenueId) renderVenueCard(null);
    showDrivePrompt();
  } else if (prevMode === 'drive' && mode !== 'drive' && mode !== 'walk' && camView !== 'cab') {
    dismissDrivePrompt(true);
  }

  if (prevMode !== 'walk' && mode === 'walk') {
    showDrivePrompt();
  } else if (prevMode === 'walk' && mode !== 'walk') {
    handleWalkInteractPrompt(null);
  }

  if (prevCamView !== 'cab' && camView === 'cab') {
    setActiveCabChip('windshield');
    showDrivePrompt();
  } else if (prevCamView === 'cab' && camView !== 'cab' && camView !== 'engine') {
    handleCabHover(null);
    if (mode !== 'drive' && mode !== 'walk') dismissDrivePrompt(true);
  }

  if ('nearbyInteractable' in state) {
    handleWalkInteractPrompt(state.nearbyInteractable);
  }
  if ('pumpState' in state) {
    syncPumpHud(state.pumpState);
  }
  if (state.radio) {
    syncRadioTuner(state.radio);
  }

  if (mode === 'drive' && !app.drivePromptDismissed && Math.abs(steerAngle) > 0.08) {
    noteUserSteeringInput();
  }

  // Speedometer, Unit & Gear P/R/N/D
  const inWalk = mode === 'walk';
  const displaySpeed = inWalk ? Math.round(Math.abs(speed)) : Math.round(Math.abs(speed));
  setTextCached(els.hudSpeed, 'speed', String(displaySpeed));
  setTextCached(els.hudSpeedUnit, 'speedUnit', inWalk ? 'WALK' : reversing ? 'REV' : 'MPH');
  els.telSpeedPill?.classList.toggle('is-reverse', !inWalk && reversing);
  els.telSpeedPill?.classList.toggle('is-walk', inWalk);
  updateGearDisplay(mode, speed, reversing);

  // Fuel gauge bar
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
  setTextCached(els.hudFuelText, 'fuelTxt', `${fuel.toFixed(1)} / ${tankCap.toFixed(0)}g`);

  // Keep open Pay-at-Pump Terminal synced with live tank & fuel door state
  if (app.pumpTerminalOpen && app.pumpSession) {
    let changed = false;
    if (Math.abs(app.pumpSession.fuelGal - fuel) > 0.01) {
      app.pumpSession.fuelGal = fuel;
      changed = true;
    }
    if (typeof state.fuelDoorOpen === 'boolean' && state.fuelDoorOpen !== app.pumpSession.fuelDoorOpen) {
      app.pumpSession.fuelDoorOpen = state.fuelDoorOpen;
      changed = true;
    }
    if (changed) renderPumpTerminal();
  }

  // Camera label
  setTextCached(els.btnCamLabel, 'camLbl', CAMERA_LABELS[camView] || 'Chase');

  // Engine RPM readout when hood is open
  if ((hoodOpen || camView === 'engine') && els.engineRpm) {
    const estRpm = Math.round(680 + Math.max(0, throttle) * 2850 + Math.abs(speed) * 28);
    setTextCached(els.engineRpm, 'engineRpm', `${estRpm} RPM`);
  }

  // Fast Travel scrubber sync
  const routePct = `${Math.max(0, Math.min(100, (mile / TOTAL_MILES) * 100)).toFixed(2)}%`;
  if (app.domCache.routePct !== routePct) {
    app.domCache.routePct = routePct;
    els.scrubberFill.style.width = routePct;
    els.scrubberThumb.style.left = routePct;
    els.scrubberRail.setAttribute('aria-valuenow', mile.toFixed(1));
  }

  if (app.activeVenueId === 'truck' && camView !== 'orbit') {
    renderVenueCard(null);
  } else if (app.activeVenueId && state.activeVenueId === null) {
    renderVenueCard(null);
  }

  if (state.worldMode && (state.worldMode === 'real3d' || state.worldMode === 'custom') && state.worldMode !== app.worldMode) {
    app.worldMode = state.worldMode;
    ensureLiveSyncTimer();
    syncHudChrome();
  }
  if (state.realLocationId && state.realLocationId !== app.realLocationId) {
    setActiveRealLocationChip(state.realLocationId, false);
  }
  if (typeof state.realAttribution === 'string' && state.realAttribution.trim()) {
    refreshRealAttribution(state.realAttribution);
  }

  if (prevMode !== mode || prevCamView !== camView || prevHoodOpen !== hoodOpen) {
    syncHudChrome();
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
    document.body.classList.remove('has-pitstop-toast');
    return;
  }

  const stopId = stopObj.id || stopObj.label || 'stop';
  app.activePitStop = stopObj;

  if (app.dismissedStopId === stopId || app.openDrawer || app.phoneOpen || app.pumpTerminalOpen || app.activeVenueId || app.lastState.mode === 'walk' || app.lastState.hoodOpen) {
    els.pitstopToast.hidden = true;
    document.body.classList.remove('has-pitstop-toast');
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
  els.pitstopNote.textContent = stopObj.note || 'Open Pay-at-Pump terminal or step out to walk inside.';
  els.btnRefuelLabel.textContent = isCrown
    ? `⛽ Pay & Pump (${Number(buyGal).toFixed(0)}g)`
    : `⛽ Pay & Pump`;

  els.pitstopToast.hidden = false;
  document.body.classList.add('has-pitstop-toast');
}

function triggerRefuel() {
  const stop = app.activePitStop;
  const stationKey = resolvePumpStationKey(stop?.id || stop?.stationId || stop?.label);
  const catalog = PUMP_STATION_CATALOG[stationKey] || PUMP_STATION_CATALOG.quartzsite;

  if (typeof app.game?.openPumpTerminal === 'function') {
    app.game.openPumpTerminal(catalog.stationId);
    return;
  }

  const tankCap = app.lastState.tankCap || 36;
  const fuelGal = app.lastState.fuelGal || 0;
  const targetSplash =
    stop?.gallons ??
    stop?.recommendedGallons ??
    stop?.buyGal ??
    (tankCap <= 28 ? catalog.targetSplash26 : catalog.targetSplash36);

  openPumpTerminal({
    stationId: catalog.stationId,
    stationName: stop?.label || stop?.name || catalog.stationName,
    brand: catalog.brand,
    pumpId: null,
    regularPrice: Number.isFinite(stop?.price) ? stop.price : catalog.regularPrice,
    lovesDiscountedPrice: catalog.lovesDiscountedPrice,
    isE15Trap: catalog.isE15Trap,
    fuelGal,
    tankCap,
    targetSplash,
    fuelDoorOpen: typeof app.truck?.isFuelDoorOpen === 'function' ? app.truck.isFuelDoorOpen() : Boolean(app.lastState.fuelDoorOpen)
  });
}

// ============================================================================
// 3D VENUE ORBIT CARD (With Spatial Bearing + Drive Here + Walk Inside!)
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
    syncHudChrome();
    return;
  }

  app.activeVenueId = venue.id;
  els.pitstopToast.hidden = true;

  const idx = app.venueList.findIndex((v) => v.id === venue.id);
  const badgeCls = getVenueBadgeClass(venue);
  const fallback = FALLBACK_VENUES.find((v) => v.id === venue.id);

  els.venueBadge.textContent = venue.badge || '3D VENUE';
  els.venueBadge.className = `venue-badge${badgeCls ? ' ' + badgeCls : ''}`;
  els.venueName.textContent = venue.name || 'Phoenix Landmark';
  els.venueSubtitle.textContent = venue.subtitle || '';

  const bearingText = venue.bearingNote || fallback?.bearingNote || '';
  if (els.venueBearing && els.venueBearingText) {
    els.venueBearingText.textContent = bearingText;
    els.venueBearing.hidden = !bearingText;
  }

  els.venueDesc.textContent = venue.description || '';
  els.venueCounter.textContent = `${idx >= 0 ? idx + 1 : 1} / ${app.venueList.length}`;

  const actions = Array.isArray(venue.actions) && venue.actions.length > 0
    ? venue.actions
    : (fallback?.actions || []);

  els.venueActions.innerHTML = '';

  if (venue.id === 'truck') {
    const driveNowBtn = document.createElement('button');
    driveNowBtn.type = 'button';
    driveNowBtn.className = 'vact-link is-drive-here';
    driveNowBtn.textContent = '🚗 Free Drive';
    driveNowBtn.addEventListener('click', () => exitVenueMode('drive'));
    els.venueActions.appendChild(driveNowBtn);

    const hoodBtn = document.createElement('button');
    hoodBtn.type = 'button';
    hoodBtn.className = 'vact-link is-walk-in';
    hoodBtn.textContent = '🔧 Pop Hood (V8)';
    hoodBtn.addEventListener('click', () => toggleHoodInspect(true));
    els.venueActions.appendChild(hoodBtn);

    if (app.truck?.applySpec) {
      const paintBtn = document.createElement('button');
      paintBtn.type = 'button';
      paintBtn.className = 'vact-link is-primary';
      paintBtn.textContent = app.truckPaint === 'vermilion' ? 'Paint: Vermilion' : 'Paint: Royal Red';
      paintBtn.addEventListener('click', () => {
        app.truckPaint = app.truckPaint === 'vermilion' ? 'royal' : 'vermilion';
        app.truck.applySpec({ paintPreset: app.truckPaint });
        paintBtn.textContent = app.truckPaint === 'vermilion' ? 'Paint: Vermilion' : 'Paint: Royal Red';
      });
      els.venueActions.appendChild(paintBtn);
    }
  } else {
    const driveHereBtn = document.createElement('button');
    driveHereBtn.type = 'button';
    driveHereBtn.className = 'vact-link is-drive-here';
    driveHereBtn.textContent = '🚗 Drive Here';
    driveHereBtn.addEventListener('click', () => driveToVenueById(venue.id, venue.name));
    els.venueActions.appendChild(driveHereBtn);

    const walkInBtn = document.createElement('button');
    walkInBtn.type = 'button';
    walkInBtn.className = 'vact-link is-walk-in';
    walkInBtn.textContent = '🚶 Walk Inside';
    walkInBtn.addEventListener('click', () => walkToVenueById(venue.id, venue.name));
    els.venueActions.appendChild(walkInBtn);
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
  syncHudChrome();
}

function handleVenueFocus(venueOrId) {
  if (!venueOrId) {
    renderVenueCard(null);
    return;
  }
  const venueObj = typeof venueOrId === 'string'
    ? app.venueList.find((v) => v.id === venueOrId) || FALLBACK_VENUES.find((v) => v.id === venueOrId)
    : venueOrId;
  renderVenueCard(venueObj || null);
}

function focusVenueById(venueId) {
  if (!venueId) return;
  closeOverlays();
  if (venueId !== 'truck') {
    returnToCustomWorldForInterior();
  }
  if (app.lastState.mode === 'drive' || app.lastState.mode === 'cruise') {
    app.preVenueMode = app.lastState.mode;
  }
  if (app.lastState.hoodOpen || app.lastState.cameraView === 'engine') {
    app.game?.toggleHoodInspect?.(false);
    app.lastState.hoodOpen = false;
  }
  app.game?.focusVenue?.(venueId);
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
  els.venueCard.hidden = true;
  if (app.game) {
    app.game.setMode?.(targetMode);
    app.game.setCameraView?.('chase');
  }
  app.lastState.mode = targetMode;
  app.lastState.cameraView = 'chase';
  if (targetMode === 'drive') showDrivePrompt();
  else dismissDrivePrompt(true);
  syncHudChrome();
}

// ============================================================================
// FAST TRAVEL WORLD SELECTOR, TRIP PHONE & DIEGETIC ARTIFACT DRAWERS
// ============================================================================

function populateFastTravelPane() {
  if (els.ftStationsGrid) {
    els.ftStationsGrid.innerHTML = '';
    FAST_TRAVEL_STATIONS.forEach((st) => {
      const card = document.createElement('article');
      card.className = `ft-card${st.crown ? ' is-crown' : ''}`;
      card.innerHTML = `
        <div>
          <div class="ft-card-top">
            <span class="ft-card-badge">${st.badge}</span>
            <span class="ft-card-price">${st.price}</span>
          </div>
          <div class="ft-card-title">${st.title}</div>
          <div class="ft-card-sub">${st.sub}</div>
        </div>
        <div class="ft-card-actions">
          <button type="button" class="ft-act is-drive" data-ft-drive-st="${st.id}">🚗 Drive Here</button>
          <button type="button" class="ft-act is-walk" data-ft-walk-st="${st.id}">🚶 Walk Inside</button>
        </div>
      `;
      els.ftStationsGrid.appendChild(card);
    });
    els.ftStationsGrid.querySelectorAll('[data-ft-drive-st]').forEach((b) => {
      b.addEventListener('click', () => driveToStationById(b.dataset.ftDriveSt));
    });
    els.ftStationsGrid.querySelectorAll('[data-ft-walk-st]').forEach((b) => {
      b.addEventListener('click', () => walkToStationById(b.dataset.ftWalkSt));
    });
  }

  if (els.ftVenuesGrid) {
    els.ftVenuesGrid.innerHTML = '';
    const merged = FALLBACK_VENUES.map((fv) => {
      const live = app.venueList.find((v) => v.id === fv.id);
      return live ? { ...fv, ...live, bearingNote: live.bearingNote || fv.bearingNote } : fv;
    });
    merged.forEach((v) => {
      const card = document.createElement('article');
      card.className = `ft-card${v.booked ? ' is-booked' : ''}`;
      const isTruck = v.id === 'truck';
      card.innerHTML = `
        <div>
          <div class="ft-card-top">
            <span class="ft-card-badge">${v.badge || 'PHOENIX'}</span>
            <span class="ft-card-price">${v.subtitle?.split('·')[0]?.trim() || ''}</span>
          </div>
          <div class="ft-card-title">${v.name}</div>
          <div class="ft-card-sub">${v.bearingNote || v.description}</div>
        </div>
        <div class="ft-card-actions">
          ${isTruck
            ? `<button type="button" class="ft-act is-drive" data-ft-cab="1">🪟 Sit In Cab</button>
               <button type="button" class="ft-act is-walk" data-ft-hood="1">🔧 Pop 5.4L V8 Hood</button>
               <button type="button" class="ft-act" data-ft-orbit="truck">🔭 360° Orbit</button>`
            : `<button type="button" class="ft-act is-drive" data-ft-drive-v="${v.id}">🚗 Drive Here</button>
               <button type="button" class="ft-act is-walk" data-ft-walk-v="${v.id}">🚶 Walk Inside</button>
               <button type="button" class="ft-act" data-ft-orbit="${v.id}">🔭 3D Orbit</button>`
          }
        </div>
      `;
      els.ftVenuesGrid.appendChild(card);
    });

    els.ftVenuesGrid.querySelectorAll('[data-ft-drive-v]').forEach((b) => {
      b.addEventListener('click', () => driveToVenueById(b.dataset.ftDriveV));
    });
    els.ftVenuesGrid.querySelectorAll('[data-ft-walk-v]').forEach((b) => {
      b.addEventListener('click', () => walkToVenueById(b.dataset.ftWalkV));
    });
    els.ftVenuesGrid.querySelectorAll('[data-ft-orbit]').forEach((b) => {
      b.addEventListener('click', () => focusVenueById(b.dataset.ftOrbit));
    });
    els.ftVenuesGrid.querySelectorAll('[data-ft-cab]').forEach((b) => {
      b.addEventListener('click', () => enterCabView('windshield'));
    });
    els.ftVenuesGrid.querySelectorAll('[data-ft-hood]').forEach((b) => {
      b.addEventListener('click', () => toggleHoodInspect(true));
    });
  }
}

function openTripPhone() {
  if (app.phoneOpen) {
    closeTripPhone();
    return;
  }
  exitPointerLockSafe();
  closeDrawer();
  closeGraphicsPopover();
  hangUpAndClosePumpTerminal({ quiet: true });
  hideLocationBanner();
  els.helpPopover.hidden = true;
  els.btnHelp?.setAttribute('aria-expanded', 'false');
  app.phoneOpen = true;
  els.phoneBackdrop.hidden = false;
  els.tripPhone.hidden = false;
  syncHudChrome();
}

function closeTripPhone() {
  if (!app.phoneOpen) return;
  app.phoneOpen = false;
  els.phoneBackdrop.hidden = true;
  els.tripPhone.hidden = true;
  syncHudChrome();
}

function closeOverlays() {
  closeTripPhone();
  closeDrawer();
  closeGraphicsPopover();
  hangUpAndClosePumpTerminal({ quiet: true });
}

function handleFlyTo(target) {
  closeOverlays();
  if (target == null) return;

  if (typeof target === 'number' && Number.isFinite(target)) {
    if (app.worldMode === 'real3d') {
      jumpToRealLocationById(resolveRealLocationId(target));
      return;
    }
    exitVenueMode('drive');
    app.game?.jumpToMile?.(target);
    const z = getZoneRecord(target);
    showLocationBanner(z.kicker, z.title, z.sub);
    return;
  }

  if (typeof target === 'string') {
    const key = target.trim().toLowerCase();
    if (app.worldMode === 'real3d' && (key in STOP_MILES || app.realLocations.some((l) => l.id === key))) {
      jumpToRealLocationById(resolveRealLocationId(key));
      return;
    }
    if (app.venueList.some((v) => v.id === key) || FALLBACK_VENUES.some((v) => v.id === key)) {
      if (app.worldMode === 'real3d' && key !== 'truck') {
        jumpToRealLocationById(resolveRealLocationId(key));
        return;
      }
      focusVenueById(key);
      return;
    }
    if (key in STOP_MILES) {
      handleFlyTo(STOP_MILES[key]);
      return;
    }
    const parsed = parseFloat(key);
    if (Number.isFinite(parsed)) handleFlyTo(parsed);
    return;
  }

  if (typeof target === 'object') {
    const venueId = target.venueId || target.venue || (app.venueList.some((v) => v.id === target.id) ? target.id : null);
    if (venueId) {
      if (app.worldMode === 'real3d' && venueId !== 'truck') {
        jumpToRealLocationById(resolveRealLocationId(venueId));
        return;
      }
      focusVenueById(venueId);
      return;
    }
    if (Number.isFinite(target.mile)) {
      handleFlyTo(target.mile);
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
      app.planController = mountItinerary(els.panePlanContent || els.panePlan, handleFlyTo);
      syncOilChecklistToDash();
    } catch (err) {
      console.error('mountItinerary error:', err);
      (els.panePlanContent || els.panePlan).innerHTML = `<p style="padding:16px;color:#544B42;">Could not load Itinerary.</p>`;
    }
  }

  if ((key === 'stay' || key === 'visor') && !app.mounted.stay) {
    app.mounted.stay = true;
    try {
      mountBasecamp(els.paneStayContent || els.paneStay, handleInspect3D);
      enhanceBasecampWithDriveAndWalk();
    } catch (err) {
      console.error('mountBasecamp error:', err);
      (els.paneStayContent || els.paneStay).innerHTML = `<p style="padding:16px;color:#544B42;">Could not load Stay &amp; Park.</p>`;
    }
  }
}

function openDrawer(key) {
  const meta = DRAWER_META[key];
  if (!meta) return;
  if (app.openDrawer === key) {
    closeDrawer();
    return;
  }

  exitPointerLockSafe();
  closeTripPhone();
  closeGraphicsPopover();
  hangUpAndClosePumpTerminal({ quiet: true });
  hideLocationBanner();
  clearTimeout(app.cabInteractTimer);
  handleCabHover(null);
  els.helpPopover.hidden = true;
  els.btnHelp?.setAttribute('aria-expanded', 'false');
  app.openDrawer = key;

  els.appDrawer.dataset.artifact = meta.artifact || key;
  if (els.artifactBadgeIc) els.artifactBadgeIc.textContent = meta.icon || '📋';
  els.drawerEyebrow.textContent = meta.eyebrow;
  els.drawerTitle.textContent = meta.title;
  if (els.drawerSubmeta) {
    els.drawerSubmeta.textContent = meta.submeta || '';
    els.drawerSubmeta.hidden = !meta.submeta;
  }
  if (els.drawerCloseLbl) {
    els.drawerCloseLbl.textContent = app.lastState.cameraView === 'cab' ? 'Back to Cab' : 'Back to World';
  }

  document.querySelectorAll('.drawer-pane').forEach((p) => p.classList.remove('active'));
  const targetPane = $(`pane-${meta.paneKey || key}`);
  if (targetPane) targetPane.classList.add('active');

  if (els.visorPassHero) els.visorPassHero.hidden = key !== 'visor';

  els.drawerBackdrop.hidden = false;
  els.appDrawer.hidden = false;
  els.pitstopToast.hidden = true;

  ensureDrawerMounted(key);
  if (key === 'plan') syncOilChecklistToDash();

  if (els.drawerBody) els.drawerBody.scrollTop = 0;

  if (key === 'map') {
    requestAnimationFrame(() => app.mapController?.invalidateSize?.());
    setTimeout(() => app.mapController?.invalidateSize?.(), 280);
  }

  syncHudChrome();
}

function closeDrawer() {
  if (!app.openDrawer) return;
  app.openDrawer = null;
  els.drawerBackdrop.hidden = true;
  els.appDrawer.hidden = true;
  syncHudChrome();
  if (app.activePitStop && !app.activeVenueId && app.lastState.mode !== 'walk') {
    handlePitStop(app.activePitStop);
  }
}

// ============================================================================
// POSTER GALLERY & LIGHTBOX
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

function wireTouchPad() {
  const activePointers = new Map();

  const releasePointer = (pid) => {
    const entry = activePointers.get(pid);
    if (!entry) return;
    activePointers.delete(pid);
    entry.btn.classList.remove('pressed');
    const stillHeld = Array.from(activePointers.values()).some((e) => e.key === entry.key);
    if (!stillHeld) app.game?.setTouchInput?.(entry.key, false);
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
      if (app.lastState.mode !== 'drive' && app.lastState.mode !== 'walk') {
        app.game?.setMode?.('drive');
      }
      try { btn.setPointerCapture(e.pointerId); } catch {}
      activePointers.set(e.pointerId, { btn, key });
      btn.classList.add('pressed');
      app.game?.setTouchInput?.(key, true);
      if (key === 'left' || key === 'right') noteUserSteeringInput();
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

function wireFastTravelScrubber() {
  let dragging = false;
  let lastScrubRealId = null;
  const scrubFromClientX = (clientX) => {
    const rect = els.scrubberRail.getBoundingClientRect();
    if (!rect.width) return;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const mile = pct * TOTAL_MILES;
    if (app.worldMode === 'real3d') {
      const nearestId = resolveRealLocationId(mile);
      if (nearestId !== lastScrubRealId) {
        lastScrubRealId = nearestId;
        if (typeof app.game?.jumpRealLocation === 'function') {
          app.game.jumpRealLocation(nearestId);
        }
        setActiveRealLocationChip(nearestId, true);
      }
    } else {
      app.game?.jumpToMile?.(mile);
    }
    setTextCached(els.ftMileReadout, 'ftMile', `MI ${mile.toFixed(1)} / ${TOTAL_MILES.toFixed(1)}`);
  };

  els.scrubberRail?.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastScrubRealId = null;
    try { els.scrubberRail.setPointerCapture(e.pointerId); } catch {}
    scrubFromClientX(e.clientX);
  });
  els.scrubberRail?.addEventListener('pointermove', (e) => {
    if (dragging) scrubFromClientX(e.clientX);
  });
  const endDrag = () => { dragging = false; lastScrubRealId = null; };
  els.scrubberRail?.addEventListener('pointerup', endDrag);
  els.scrubberRail?.addEventListener('pointercancel', endDrag);

  document.querySelectorAll('[data-jump-mile]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mile = parseFloat(btn.dataset.jumpMile);
      if (!Number.isFinite(mile)) return;
      closeOverlays();
      if (app.worldMode === 'real3d') {
        jumpToRealLocationById(resolveRealLocationId(mile));
        return;
      }
      const keepMode = app.lastState.mode === 'drive' ? 'drive' : 'cruise';
      exitVenueMode(keepMode);
      app.game?.jumpToMile?.(mile);
      const z = getZoneRecord(mile);
      showLocationBanner(z.kicker, z.title, z.sub);
    });
  });
}

function wireEvents() {
  // Top-Left GTA-6 Mode Switcher
  els.btnMode.addEventListener('click', () => {
    closeOverlays();
    if (app.lastState.mode === 'walk') {
      toggleWalkMode(false);
      return;
    }
    if (app.lastState.hoodOpen || app.lastState.cameraView === 'engine') {
      toggleHoodInspect(false);
      return;
    }
    if (app.activeVenueId || app.lastState.mode === 'orbit') {
      exitVenueMode('drive');
      return;
    }
    if (app.lastState.cameraView === 'cab') {
      app.game?.setCameraView?.('chase');
      app.lastState.cameraView = 'chase';
      syncHudChrome();
      return;
    }
    const next = app.lastState.mode === 'drive' ? 'cruise' : 'drive';
    app.game?.setMode?.(next);
    app.lastState.mode = next;
    if (next === 'drive') {
      showDrivePrompt();
    } else {
      dismissDrivePrompt(true);
      showStatusToast('Auto-Cruise · Hands-Free Scenic Ride');
    }
    syncHudChrome();
  });

  els.btnCab.addEventListener('click', toggleCabView);
  els.btnWalk.addEventListener('click', () => toggleWalkMode());
  els.btnHood.addEventListener('click', () => toggleHoodInspect());
  els.btnTravel.addEventListener('click', () => openDrawer('travel'));
  els.btnReal3d?.addEventListener('click', () => {
    setWorldMode(app.worldMode === 'real3d' ? 'custom' : 'real3d');
  });

  // AAA Graphics & Lighting Popover
  els.btnGraphics?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleGraphicsPopover();
  });
  els.btnGraphicsClose?.addEventListener('click', closeGraphicsPopover);
  els.graphicsPopover?.addEventListener('click', (e) => e.stopPropagation());

  // Pointer-Lock Mouse Look HUD Toggle & Native Pointer-Lock Sync
  els.btnPointerLock?.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePointerLock();
  });
  document.addEventListener('pointerlockchange', () => {
    syncPointerLockUI(Boolean(document.pointerLockElement));
  });
  document.addEventListener('pointerlockerror', () => {
    syncPointerLockUI(false);
  });

  // WebGL Context-Lost Recovery Listeners
  els.canvas?.addEventListener('webglcontextlost', () => handleWebGLStatus('lost'));
  els.canvas?.addEventListener('webglcontextrestored', () => handleWebGLStatus('restored'));
  els.btnWebglReload?.addEventListener('click', () => window.location.reload());

  // Interactive GTA Pay-at-Pump Terminal Controls
  els.btnPtClose?.addEventListener('click', () => hangUpAndClosePumpTerminal());
  els.pumpTerminalBackdrop?.addEventListener('click', () => hangUpAndClosePumpTerminal());
  els.btnPtE15Close?.addEventListener('click', () => hangUpAndClosePumpTerminal({ quiet: true }));
  els.btnPtDriveLoves?.addEventListener('click', () => {
    hangUpAndClosePumpTerminal({ quiet: true });
    driveToStationById('quartzsite');
    showStatusToast("★ Driven across Exit 17 to Love's #286 (Pure Reg 87 · $2.849* Net!)", 'pine');
  });

  els.btnPtFuelCap?.addEventListener('click', () => {
    togglePumpFuelDoor();
    if (app.pumpSession?.fuelDoorOpen) {
      showStatusToast('🔓 2009 F-150 Fuel Door & Tethered Cap Opened!', 'pine');
    }
  });

  els.btnPtCostcoCard?.addEventListener('click', () => {
    if (!app.pumpSession) return;
    app.pumpSession.useCostcoCard = !app.pumpSession.useCostcoCard;
    syncPumpPaymentToEngine();
    if (app.pumpSession.useCostcoCard) {
      showStatusToast('💳 Costco Gold Star Membership Verified!', 'pine');
    }
  });

  els.btnPtPaypalCostco?.addEventListener('click', () => {
    if (!app.pumpSession) return;
    app.pumpSession.useCostcoCard = true;
    app.pumpSession.usePayPal5 = !app.pumpSession.usePayPal5;
    app.pumpSession.authorized = app.pumpSession.usePayPal5;
    syncPumpPaymentToEngine();
    if (app.pumpSession.usePayPal5) {
      showStatusToast('💳 PayPal Debit (5% Cashback) Authorized!', 'pine');
    }
  });

  els.btnPtLovesApp?.addEventListener('click', () => {
    if (!app.pumpSession) return;
    app.pumpSession.useLovesApp = !app.pumpSession.useLovesApp;
    syncPumpPaymentToEngine();
    if (app.pumpSession.useLovesApp) {
      const s = app.pumpSession;
      const netPreview = (s.lovesDiscountedPrice * 0.95).toFixed(3);
      showStatusToast(
        `📱 Love's App -10¢/gal Active! $${s.regularPrice.toFixed(3)} → $${s.lovesDiscountedPrice.toFixed(3)} ($${netPreview} net w/ PayPal 5%)`,
        'pine'
      );
    }
  });

  els.btnPtPaypalLoves?.addEventListener('click', () => {
    if (!app.pumpSession) return;
    app.pumpSession.usePayPal5 = !app.pumpSession.usePayPal5;
    app.pumpSession.authorized = app.pumpSession.usePayPal5;
    syncPumpPaymentToEngine();
    if (app.pumpSession.usePayPal5) {
      const { netPrice } = getEffectivePumpPricing(app.pumpSession);
      showStatusToast(`💳 PayPal 5% Authorized · Net $${netPrice.toFixed(3)}/gal!`, 'pine');
    }
  });

  // Press-and-Hold Real Pumping Button
  const beginHoldPump = (e) => {
    e.preventDefault();
    if (!app.pumpSession || app.pumpSession.pumping) return;
    try { els.btnPtHoldPump?.setPointerCapture?.(e.pointerId); } catch {}
    startTerminalPump('hold');
  };
  const endHoldPump = () => {
    if (app.pumpSession?.holding) {
      stopTerminalPump({ showReceiptIfDone: false });
    }
  };
  els.btnPtHoldPump?.addEventListener('pointerdown', beginHoldPump);
  els.btnPtHoldPump?.addEventListener('pointerup', endHoldPump);
  els.btnPtHoldPump?.addEventListener('pointercancel', endHoldPump);
  els.btnPtHoldPump?.addEventListener('lostpointercapture', endHoldPump);
  els.btnPtHoldPump?.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      if (!app.pumpSession?.pumping) startTerminalPump('hold');
    }
  });
  els.btnPtHoldPump?.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      endHoldPump();
    }
  });

  els.btnPtFillSplash?.addEventListener('click', () => startTerminalPump('splash'));
  els.btnPtFillFull?.addEventListener('click', () => startTerminalPump('full'));
  els.btnPtStopPump?.addEventListener('click', () => stopTerminalPump({ showReceiptIfDone: false }));
  els.btnPtPrintReceipt?.addEventListener('click', () => {
    if (!app.pumpSession) return;
    stopTerminalPump({ showReceiptIfDone: true });
  });
  els.btnPtHangup?.addEventListener('click', () => hangUpAndClosePumpTerminal());
  els.btnPtPumpMore?.addEventListener('click', () => {
    if (!app.pumpSession) return;
    app.pumpSession.receipt = null;
    renderPumpTerminal();
  });

  els.graphicsPopover?.querySelectorAll('[data-gfx-quality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.gfxQuality;
      if (!preset) return;
      app.graphicsOpts.quality = preset;
      if (typeof app.game?.setGraphicsQuality === 'function') {
        try {
          app.game.setGraphicsQuality(preset);
        } catch (err) {
          console.error('setGraphicsQuality error:', err);
        }
      }
      syncGraphicsControlsFromEngine();
      refreshRenderStatsAndAttribution();
      showStatusToast(`⚙️ Graphics Preset: ${preset.toUpperCase()}`, 'pine');
    });
  });

  els.graphicsPopover?.querySelectorAll('[data-gfx-tod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tod = btn.dataset.gfxTod;
      if (!tod) return;
      app.graphicsOpts.timeOfDay = tod;
      if (typeof app.game?.setTimeOfDay === 'function') {
        try {
          app.game.setTimeOfDay(tod);
        } catch (err) {
          console.error('setTimeOfDay error:', err);
        }
      }
      syncGraphicsControlsFromEngine();
      showStatusToast(`☀️ Time of Day: ${TOD_LABELS[tod] || tod}`, 'amber');
    });
  });

  els.graphicsPopover?.querySelectorAll('[data-gfx-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.gfxOpt;
      if (!key) return;
      const nextVal = !Boolean(app.graphicsOpts[key]);
      app.graphicsOpts[key] = nextVal;
      if (typeof app.game?.setGraphicsOptions === 'function') {
        try {
          app.game.setGraphicsOptions({ [key]: nextVal });
        } catch (err) {
          console.error('setGraphicsOptions error:', err);
        }
      }
      syncGraphicsControlsFromEngine();
    });
  });

  // Subtle Utilities
  els.btnPhone.addEventListener('click', openTripPhone);
  els.btnPhoneClose.addEventListener('click', closeTripPhone);
  els.phoneBackdrop.addEventListener('click', closeTripPhone);

  document.querySelectorAll('[data-phone-app]').forEach((btn) => {
    btn.addEventListener('click', () => openDrawer(btn.dataset.phoneApp));
  });
  els.btnPhoneTravel.addEventListener('click', () => openDrawer('travel'));
  els.btnPhoneRadio.addEventListener('click', () => {
    closeTripPhone();
    const st = app.game?.nextRadioStation?.() || app.game?.getRadioState?.();
    syncRadioTuner(st);
    showStatusToast(
      app.radioState.index > 0
        ? `📻 ${app.radioState.freq} · ${app.radioState.name}`
        : '📻 Radio OFF · 5.4L V8 Raw',
      app.radioState.index > 0 ? 'pine' : ''
    );
  });

  els.btnCam.addEventListener('click', () => {
    const cur = app.lastState.cameraView || 'chase';
    const idx = CAMERA_CYCLE.indexOf(cur);
    const next = CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length];
    if (next === 'cab') {
      enterCabView('windshield');
    } else {
      app.game?.setCameraView?.(next);
      app.lastState.cameraView = next;
      setTextCached(els.btnCamLabel, 'camLbl', CAMERA_LABELS[next]);
      syncHudChrome();
      showStatusToast(`Camera: ${CAMERA_LABELS[next]}`);
    }
  });

  els.btnAudio.addEventListener('click', () => {
    if (!app.game?.toggleAudio) return;
    app.audioOn = Boolean(app.game.toggleAudio());
    els.btnAudio.classList.toggle('is-active', app.audioOn);
    els.btnAudio.setAttribute('aria-pressed', String(app.audioOn));
    showStatusToast(app.audioOn ? '5.4L V8 Audio ON' : 'Audio Muted');
  });

  els.btnTouchToggle.addEventListener('click', () => {
    const currentlyShown = !els.touchPad.hidden;
    app.touchPadManual = !currentlyShown;
    if (app.touchPadManual) {
      closeOverlays();
      if (app.activeVenueId) exitVenueMode('drive');
      else if (app.lastState.mode !== 'drive' && app.lastState.mode !== 'walk') app.game?.setMode?.('drive');
    }
    syncHudChrome();
  });

  els.btnHelp?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeGraphicsPopover();
    const willOpen = els.helpPopover.hidden;
    els.helpPopover.hidden = !willOpen;
    els.btnHelp.setAttribute('aria-expanded', String(willOpen));
  });

  document.addEventListener('click', (e) => {
    if (!els.helpPopover.hidden && !els.helpPopover.contains(e.target) && !els.btnHelp?.contains(e.target)) {
      els.helpPopover.hidden = true;
      els.btnHelp?.setAttribute('aria-expanded', 'false');
    }
    if (app.graphicsOpen && !els.graphicsPopover?.contains(e.target) && !els.btnGraphics?.contains(e.target)) {
      closeGraphicsPopover();
    }
  });

  // Live Radar click -> Unfold Southwest Paper Road Atlas!
  els.minimapWrap.addEventListener('click', () => openDrawer('map'));
  // Fuel Bar click -> Dash Vent Fuel Computer!
  els.btnFuelPill.addEventListener('click', () => openDrawer('fuel'));

  // Live Ford Stereo Mini-Tuner controls
  els.btnRadioNext?.addEventListener('click', () => {
    syncRadioTuner(app.game?.nextRadioStation?.() || app.game?.getRadioState?.());
  });
  els.btnRadioPrev?.addEventListener('click', () => {
    if (app.game?.prevRadioStation) {
      syncRadioTuner(app.game.prevRadioStation());
      return;
    }
    const count = app.radioState.count || 5;
    const prevIdx = (app.radioState.index - 1 + count) % count;
    syncRadioTuner(app.game?.setRadioStation?.(prevIdx) || app.game?.getRadioState?.());
  });
  els.btnRadioOff?.addEventListener('click', () => {
    syncRadioTuner(app.game?.setRadioStation?.(0) || { index: 0, playing: false });
    showStatusToast('📻 Radio OFF · 5.4L V8 Raw');
  });

  // Contextual Interactions: Pump Stop, Walk Interact, Pit-Stop
  els.btnPumpStop?.addEventListener('click', () => {
    app.game?.stopPumping?.();
    syncPumpHud({ active: false });
    showStatusToast('⛽ Fuel pump stopped');
  });
  els.walkInteractPill?.addEventListener('click', triggerCurrentWalkInteract);
  els.btnRefuel.addEventListener('click', triggerRefuel);
  els.btnPitWalk?.addEventListener('click', () => {
    els.pitstopToast.hidden = true;
    document.body.classList.remove('has-pitstop-toast');
    toggleWalkMode(true);
  });
  els.btnPitstopDismiss.addEventListener('click', () => {
    if (app.activePitStop) app.dismissedStopId = app.activePitStop.id || app.activePitStop.label || 'stop';
    els.pitstopToast.hidden = true;
    document.body.classList.remove('has-pitstop-toast');
  });

  // In-Cab Quick-Glance Strip
  els.cabStrip.querySelectorAll('.cab-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const preset = chip.dataset.cabLook;
      if (!preset) return;
      dismissDrivePrompt(false);

      if (preset === 'windshield') {
        app.game?.lookAtCabItem?.('windshield');
        setActiveCabChip('windshield');
        return;
      }
      if (preset === 'hood_latch') {
        toggleHoodInspect(true);
        return;
      }
      if (preset === 'radio') {
        app.game?.lookAtCabItem?.('radio');
        const nextSt = app.game?.nextRadioStation?.() || app.game?.getRadioState?.();
        syncRadioTuner(nextSt);
        setActiveCabChip('radio');
        showStatusToast(
          app.radioState.index > 0
            ? `📻 ${app.radioState.freq} · ${app.radioState.name}`
            : '📻 Radio OFF · 5.4L V8 Raw',
          app.radioState.index > 0 ? 'pine' : ''
        );
        return;
      }

      const mapInfo = CAB_LOOK_TO_DRAWER[preset];
      if (mapInfo && app.activeCabLook === preset) {
        openDrawer(mapInfo.drawer);
        return;
      }
      app.game?.lookAtCabItem?.(preset);
      setActiveCabChip(preset);
      if (mapInfo) showStatusToast(mapInfo.tip, 'amber');
    });
  });

  // 5.4L V8 Engine Inspector Card controls
  els.btnEngineClose.addEventListener('click', () => toggleHoodInspect(false));
  els.btnEngineCloseHood.addEventListener('click', () => toggleHoodInspect(false));
  els.btnEngineOilCheck.addEventListener('click', markOilCheckedFromEngine);
  els.enginePartChips.querySelectorAll('.ep-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectEnginePart(btn.dataset.epart);
      app.game?.inspectEnginePart?.(btn.dataset.epart);
    });
  });
  const startRev = (e) => { e.preventDefault(); app.game?.setTouchInput?.('up', true); };
  const stopRev = () => { app.game?.setTouchInput?.('up', false); };
  els.btnEngineRev.addEventListener('pointerdown', startRev);
  els.btnEngineRev.addEventListener('pointerup', stopRev);
  els.btnEngineRev.addEventListener('pointercancel', stopRev);
  els.btnEngineRev.addEventListener('pointerleave', stopRev);

  // Venue Card controls
  els.btnVenueToggle.addEventListener('click', () => {
    const collapsed = els.venueCard.classList.toggle('is-collapsed');
    els.btnVenueToggle.textContent = collapsed ? '▴' : '▾';
  });
  els.btnVenueClose.addEventListener('click', () => exitVenueMode(app.preVenueMode || 'cruise'));
  els.btnBackDrive.addEventListener('click', () => exitVenueMode(app.preVenueMode || 'cruise'));
  els.btnVenuePrev.addEventListener('click', () => stepVenue(-1));
  els.btnVenueNext.addEventListener('click', () => stepVenue(1));

  // Clipboard Dash Oil Sync & Sun-Visor Pass Hero
  els.panePlan.addEventListener('change', () => setTimeout(syncOilChecklistToDash, 20));
  els.panePlan.addEventListener('click', (e) => {
    if (e.target?.closest?.('[data-reset-checks]')) setTimeout(syncOilChecklistToDash, 20);
  });
  els.btnJumpChecklist?.addEventListener('click', () => {
    app.planController?.selectDay?.('prep');
    syncOilChecklistToDash();
  });
  els.btnVisorDriveGarage?.addEventListener('click', () => driveToVenueById('garage', "Central Station Garage (8'2\")"));
  els.btnVisorWalkGarage?.addEventListener('click', () => walkToVenueById('garage', "Central Station Garage (8'2\")"));
  els.btnVisorOpenPoster?.addEventListener('click', () => openDrawer('poster'));

  // Drawer & Poster Lightbox
  els.btnDrawerClose.addEventListener('click', closeDrawer);
  els.drawerBackdrop.addEventListener('click', closeDrawer);
  els.drivePrompt?.addEventListener('click', () => dismissDrivePrompt(false));

  document.querySelectorAll('.ptab').forEach((btn) => {
    btn.addEventListener('click', () => selectPosterPlate(Number(btn.dataset.art)));
  });
  els.posterMat.addEventListener('click', () => openLightbox(app.currentPosterSrc));
  els.btnPosterZoom.addEventListener('click', () => openLightbox(app.currentPosterSrc));
  els.lightbox.addEventListener('click', closeLightbox);
  els.btnLbClose.addEventListener('click', (e) => { e.stopPropagation(); closeLightbox(); });

  // Dismiss in-cab / walk look prompt when dragging canvas
  let dragStart = null;
  els.canvas?.addEventListener('pointerdown', (e) => {
    if (app.lastState.cameraView === 'cab' || app.lastState.mode === 'walk') {
      dragStart = { x: e.clientX, y: e.clientY };
    }
  });
  els.canvas?.addEventListener('pointermove', (e) => {
    if (!dragStart) return;
    if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 16) {
      dragStart = null;
      dismissDrivePrompt(false);
    }
  });
  els.canvas?.addEventListener('pointerup', () => { dragStart = null; });
  els.canvas?.addEventListener('pointercancel', () => { dragStart = null; });

  // Keyboard Shortcuts: L (Pointer Lock), Escape & steering-prompt dismissal
  window.addEventListener('keydown', (e) => {
    const tag = (e.target?.tagName || '').toUpperCase();
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!isTyping && (e.code === 'KeyA' || e.code === 'KeyD' || e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
      noteUserSteeringInput();
    }
    if (!isTyping && !e.metaKey && !e.ctrlKey && !e.altKey && e.code === 'KeyL') {
      if (app.openDrawer || app.phoneOpen || app.pumpTerminalOpen || app.graphicsOpen) {
        // Block engine's KeyL handler while any UI modal/drawer/terminal is open
        e.preventDefault();
        e.stopImmediatePropagation();
      } else if (typeof app.game?.requestPointerLock !== 'function') {
        e.preventDefault();
        togglePointerLock();
      }
      return;
    }
    if (e.key !== 'Escape') return;
    if (!els.lightbox.hidden) closeLightbox();
    else if (app.pumpTerminalOpen) hangUpAndClosePumpTerminal();
    else if (app.graphicsOpen) closeGraphicsPopover();
    else if (!els.helpPopover.hidden) {
      els.helpPopover.hidden = true;
      els.btnHelp?.setAttribute('aria-expanded', 'false');
    } else if (app.openDrawer) closeDrawer();
    else if (app.phoneOpen) closeTripPhone();
    else if (app.lastState.hoodOpen || app.lastState.cameraView === 'engine') toggleHoodInspect(false);
    else if (app.activeVenueId) exitVenueMode(app.preVenueMode || 'cruise');
  });

  wireTouchPad();
  wireFastTravelScrubber();
  window.addEventListener('resize', syncHudChrome);
}

// ============================================================================
// BOOTSTRAP 3D OPEN WORLD & GTA-6 HUD
// ============================================================================

function hideBootScreen() {
  if (!els.bootScreen) return;
  els.bootBarFill.style.width = '100%';
  els.bootScreen.classList.add('fade-out');
  setTimeout(() => {
    els.bootScreen.hidden = true;
    // Welcome GTA location title card for Studio City Launch!
    const z = getZoneRecord(app.lastState.mile || 0);
    app.lastZoneId = z.id;
    showLocationBanner(z.kicker, z.title, z.sub, 3400);
  }, 460);
}

function bootstrap() {
  wireEvents();

  if (tripData?.STATIONS?.length) {
    els.bootStatus.textContent = 'Building 406.2-mile LA → Phoenix world & walk-in gas stations…';
  }
  els.bootBarFill.style.width = '50%';

  try {
    const world = createDesertWorld(THREE);
    els.bootBarFill.style.width = '72%';
    els.bootStatus.textContent = 'Assembling 2009 F-150 5.4L V8, cockpit & Phoenix interiors…';

    const truck = createF150Truck(THREE);
    const venues = createVenues(THREE, world.phoenixHubOrigin);

    app.world = world;
    app.truck = truck;
    app.venues = venues;
    if (Array.isArray(venues?.venues) && venues.venues.length > 0) {
      app.venueList = venues.venues;
    }

    populateFastTravelPane();

    els.bootBarFill.style.width = '90%';
    els.bootStatus.textContent = 'Launching Free-Roam Driving & Walk Engine…';

    app.game = createDesertGame({
      canvas: els.canvas,
      THREE,
      OrbitControls,
      world,
      truck,
      venues,
      onHudUpdate: handleHudUpdate,
      onPitStop: handlePitStop,
      onVenueFocus: handleVenueFocus,
      onCabHover: handleCabHover,
      onCabInteract: handleCabInteract,
      onEnginePartClick: (part) => {
        if (!part) return;
        selectEnginePart(part);
        const title = part.label || part.engineLabel || ENGINE_PART_CATALOG[part.id]?.title;
        if (title) showStatusToast(`🔧 ${title}`, 'amber');
      },
      onEnginePartHover: handleCabHover,
      onInteractPrompt: handleWalkInteractPrompt,
      onWalkInteract: (item) => {
        if (!item) return;
        if (item.openPumpTerminal && !app.pumpTerminalOpen) {
          openPumpTerminal(item);
          return;
        }
        if (typeof item.fuelDoorOpen === 'boolean') {
          app.lastState.fuelDoorOpen = item.fuelDoorOpen;
          showStatusToast(
            item.fuelDoorOpen ? '🔓 F-150 Fuel Door & Tethered Cap Opened' : '🔒 F-150 Fuel Door Closed',
            item.fuelDoorOpen ? 'pine' : ''
          );
          return;
        }
        if (item.blocked && item.warning) {
          showStatusToast(`⚠️ ${item.warning}`, 'amber');
          return;
        }
        if (item.lovesAppActive) {
          showStatusToast("✓ Love's App Activated (-10¢/gal → $2.849 net w/ PayPal 5%!)", 'pine');
          return;
        }
        if (item.pumping) {
          showStatusToast('⛽ Nozzle connected · Pumping pure Regular 87!', 'pine');
          return;
        }
        const actKey = String(item.action || item.id || '').toLowerCase();
        if (actKey.includes('scan_garage_qr') || actKey.includes('qr')) {
          showStatusToast('✅ Central Station 8\'2" QR Pass Verified — Gate Lifting!', 'pine');
          return;
        }
        if (item.label || item.prompt) {
          showStatusToast(item.label || item.prompt, 'pine');
        }
      },
      onPumpUpdate: syncPumpHud,
      onOpenPumpTerminal: openPumpTerminal,
      onPointerLockChange: syncPointerLockUI,
      onWebGLStatus: handleWebGLStatus,
      onLocationChange: (loc) => {
        if (loc && loc.title) showLocationBanner(loc.kicker, loc.title, loc.sub);
      }
    });

    const initialState = app.game?.getState?.();
    if (initialState) handleHudUpdate(initialState);
    if (typeof app.game?.getWorldMode === 'function') {
      const initMode = app.game.getWorldMode();
      if (initMode === 'real3d' || initMode === 'custom') app.worldMode = initMode;
    }
    populateRealLocationBar();
    syncGraphicsControlsFromEngine();
    refreshRealAttribution();
    syncOilChecklistToDash();
    syncRadioTuner(app.game?.getRadioState?.());
    ensureLiveSyncTimer();
    syncHudChrome();

    // Start live rotating GTA-6 Mini-Map Radar loop
    app.minimapRaf = requestAnimationFrame(drawMiniMapFrame);

    requestAnimationFrame(() => {
      requestAnimationFrame(hideBootScreen);
    });
  } catch (err) {
    console.error('3D initialization error:', err);
    populateFastTravelPane();
    els.bootScreen.hidden = true;
    els.webglFallback.hidden = false;
    els.webglFallbackMsg.textContent =
      'WebGL could not initialize on this browser. Use Trip Phone or Fast Travel at the top-left to access the Road Atlas, Plan, Fuel Studio, Stay & Park, and Poster.';
    syncHudChrome();
  }
}

bootstrap();

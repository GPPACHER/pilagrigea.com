/* Market Clock — 24h analog dial, venue rings + world-time dots.
 *
 * Design notes (read before editing):
 * - Dial frame is DISPLAY timezone time, defaulting to the device clock.
 *   Session constants below are UTC+8 wall times (WINTER). They are shifted
 *   into the display frame at boot and when the timezone selector changes.
 * - 18 thin venue rings match Market24hClock: BMF, CHI, TSX, NYSE, JSE,
 *   FWB, SIX, LSE, MOEX, RIY, DFM, NSE, SGX, HKEX, SSE, JPX, ASX, NZX.
 *   Lunch breaks are dimmed sub-arcs, not gaps.
 * - DST ghosts: ±1h offset arcs at reduced opacity for DST-observing venues.
 *   TODO(DST): real DST-aware windows; ghosts are static approximations and
 *   are wrong for 1-3 weeks around US/EU DST transitions.
 * - Now-dots sit ON each ring at that venue's local time-of-day. The dial's
 *   numerals are the viewer's selected timezone hour; each dot is the venue's hour.
 * - The outer yellow track marks recurring volatility windows, not co-open
 *   sessions and not dated macro events; those live in the alerted events feed.
 * - ?t=HH:MM[:SS] pins the dial for screenshot tests.
 */
'use strict';

// =======================================================
// Guard: skip main-page boot if running on /watchface page
// =======================================================
if (/\/watchface(\.html)?$/.test(location.pathname)) {
  // Minimal exports needed by watchface.js
  window.storedTimezone = function() { try { return localStorage.getItem('marketClock.timezone') || 'device'; } catch { return 'device'; } };
  window.storedTheme = function() { try { return localStorage.getItem('marketClock.theme') || 'system'; } catch { return 'system'; } };
  window.applyTheme = function(theme) { const resolved = theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme; document.documentElement.setAttribute('data-theme', resolved); };
  window.tzOffsetMinutes = function(tz, date = new Date()) { if (!tz || tz === 'device') return -date.getTimezoneOffset(); const fixed = /^UTC([+-])(\d{2}):(\d{2})$/.exec(tz); if (fixed) { const value = (+fixed[2]) * 60 + (+fixed[3]); return fixed[1] === '-' ? -value : value }; try { const dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); const parts = Object.fromEntries(dtf.formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, p.value])); const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second); return Math.round((asUTC - Math.floor(date.getTime() / 1000) * 1000) / 60000); } catch { return -date.getTimezoneOffset(); } };
  window.formatTzOffset = function(min) { const sign = min < 0 ? '-' : '+'; const abs = Math.abs(min); return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`; };
  window.RING_W = 4; window.RING_GAP = 2; window.RING_OUT = 256; window.R_FACE = 298; window.CX = 300; window.CY = 300;
  window.UTC_OFFSET_CHOICES = ['UTC-12:00','UTC-11:00','UTC-10:00','UTC-09:30','UTC-09:00','UTC-08:00','UTC-07:00','UTC-06:00','UTC-05:00','UTC-04:00','UTC-03:30','UTC-03:00','UTC-02:00','UTC-01:00','UTC+00:00','UTC+01:00','UTC+02:00','UTC+03:00','UTC+03:30','UTC+04:00','UTC+04:30','UTC+05:00','UTC+05:30','UTC+05:45','UTC+06:00','UTC+06:30','UTC+07:00','UTC+08:00','UTC+08:45','UTC+09:00','UTC+09:30','UTC+10:00','UTC+10:30','UTC+11:00','UTC+12:00','UTC+12:45','UTC+13:00','UTC+14:00'];
  window.M = h => Math.round(h * 60);
  window.sh = mins => { const s = mins + (tzOffsetMinutes(storedTimezone()) - 8 * 60); return s < 0 ? s + 1440 : s; };
  window.TZ8 = 8 * 60;
  window.DEV_OFF = tzOffsetMinutes(storedTimezone());
  window.TRACK_VISIBLE = { attention: true, dots: true, labels: true, dst: false };
  // Add default venue visibility (all true)
  const defaultVenues = ['BMF','CHI','TSX','NYSE','JSE','FWB','SIX','LSE','MOEX','RIY','DFM','NSE','SGX','HKEX','SSE','JPX','ASX','NZX'];
  defaultVenues.forEach(id => { window.TRACK_VISIBLE[id] = true; });
  // Override with localStorage if available
  try { const stored = JSON.parse(localStorage.getItem('marketClock.tracks.v1') || '{}'); Object.assign(window.TRACK_VISIBLE, stored); } catch {}
  window.VENUES = [
    { id: 'BMF',   label: 'BMF · SÃO PAULO',        color: '#e05a4e', off: -180,
      segs: [[21*60, 28*60]], lunch: null, ghosts: [] },
    { id: 'CHI',   label: 'NYSE · CHICAGO',         color: '#d97845', off: -360,
      segs: [[23.5*60, 30*60]], lunch: null,
      ghosts: [[22.5*60, 23.5*60], [29*60, 30*60]] },
    { id: 'TSX',   label: 'TSE · TORONTO',          color: '#c76556', off: -300,
      segs: [[21.5*60, 28*60]], lunch: null,
      ghosts: [[20.5*60, 21.5*60], [28*60, 29*60]] },
    { id: 'NYSE',  label: 'NYSE · NASDAQ NEW YORK', color: '#e8712e', off: -300,
      segs: [[21.5*60, 28*60]], lunch: null,
      ghosts: [[20.5*60, 21.5*60], [28*60, 29*60]] },
    { id: 'JSE',   label: 'JSE · JOHANNESBURG',     color: '#c2a14d', off: 120,
      segs: [[15*60, 23*60]], lunch: null, ghosts: [] },
    { id: 'FWB',   label: 'FWB · FRANKFURT',        color: '#2aa9a0', off: 60,
      segs: [[16*60, 24.5*60]], lunch: null,
      ghosts: [[15*60, 16*60], [24.5*60, 25.5*60]] },
    { id: 'SIX',   label: 'SIX · ZURICH',           color: '#67a86f', off: 60,
      segs: [[16*60, 24.5*60]], lunch: null,
      ghosts: [[15*60, 16*60], [24.5*60, 25.5*60]] },
    { id: 'LSE',   label: 'LSE · LONDON',           color: '#35c46f', off: 0,
      segs: [[16*60, 24.5*60]], lunch: null,
      ghosts: [[15*60, 16*60], [24.5*60, 25.5*60]] },
    { id: 'MOEX',  label: 'MOEX · MOSCOW',          color: '#b85f6b', off: 180,
      segs: [[14*60, 23.75*60]], lunch: null, ghosts: [] },
    { id: 'RIY',   label: 'TADAWUL · RIYADH',       color: '#bf7462', off: 180,
      segs: [[15*60, 20*60]], lunch: null, ghosts: [] },
    { id: 'DFM',   label: 'DFM · DUBAI',            color: '#c78b4f', off: 240,
      segs: [[14*60, 19*60]], lunch: null, ghosts: [] },
    { id: 'NSE',   label: 'NSE · MUMBAI',           color: '#d98a62', off: 330,
      segs: [[11.75*60, 18*60]], lunch: null, ghosts: [] },
    { id: 'SGX',   label: 'SGX · SINGAPORE',        color: '#4fb6a4', off: 480,
      segs: [[9*60, 17*60]], lunch: null, ghosts: [] },
    { id: 'HKEX',  label: 'HKEX · HONG KONG',       color: '#5f8dff', off: 480,
      segs: [[9*60, 12*60], [13*60, 16*60]], lunch: [12*60, 13*60], ghosts: [] },
    { id: 'SSE',   label: 'SSE · SHANGHAI',         color: '#6f7fbf', off: 480,
      segs: [[9.5*60, 15*60]], lunch: null, ghosts: [] },
    { id: 'JPX',   label: 'JPX · TOKYO',            color: '#8b7bff', off: 540,
      segs: [[8*60, 10.5*60], [11.5*60, 14*60]], lunch: [10.5*60, 11.5*60], ghosts: [] },
    { id: 'ASX',   label: 'ASX · SYDNEY',           color: '#5aa9e6', off: 600,
      segs: [[8*60, 14*60]], lunch: null,
      ghosts: [[7*60, 8*60], [13*60, 14*60]] },
    { id: 'NZX',   label: 'NZX · WELLINGTON',       color: '#9b8cff', off: 720,
      segs: [[6*60, 13*60]], lunch: null,
      ghosts: [[5*60, 6*60], [12*60, 13*60]] },
  ];
  window.ATTENTION = [
    // Asia
    { s: 8*60,     e: 9*60,    lvl: 'reg',    txt: '08:00–09:00 Asia opens — funds positioning' },
    { s: 10*60,    e: 10.5*60, lvl: 'reg',    txt: '10:00–10:30 JPX pre-lunch positioning' },
    { s: 11.5*60,  e: 12*60,   lvl: 'reg',    txt: '11:30–12:00 JPX re-open, pre-HK lunch' },
    { s: 13*60,    e: 13.5*60, lvl: 'reg',    txt: '13:00–13:30 HK/SSE post-lunch re-open' },
    { s: 14.5*60,  e: 15*60,   lvl: 'reg',    txt: '14:30–15:00 China cash close' },
    { s: 16*60,    e: 16.5*60, lvl: 'reg',    txt: '16:00–16:30 Europe opens, HK close' },
    // US / ET
    { s: 21.5*60,  e: 21.75*60,lvl: 'bright', us: 1, txt: '21:30–21:45 8:30 ET macro data drop' },
    { s: 22.5*60,  e: 23*60,   lvl: 'bright', us: 1, txt: '22:30–23:00 9:30 ET cash open / opening range' },
    { s: 23*60,    e: 23.167*60,lvl:'reg',    us: 1, txt: '23:00–23:10 10:00 ET data cluster' },
    { s: 28*60,    e: 28.5*60, lvl: 'reg',    us: 1, txt: '04:00–04:30 15:00 ET power hour starts' },
    { s: 28.667*60,e: 29.167*60,lvl:'bright', us: 1, txt: '04:40–05:10 15:40 ET MOC imbalance to close' },
  ];
  window.CAUT_BAND = [296, 292];
  window.R_TICK_OUT = 293; window.R_TICK_MAJOR = 285; window.R_NUM = 275;
  window.CAUTION_COLOR = '#f5c518';
  window.pt = (r, min) => { const a = (min / 1440) * 2 * Math.PI - Math.PI / 2; return [CX + r * Math.cos(a), CY + r * Math.sin(a)]; };
  window.arcPath = (band, start, end) => { const [ro, ri] = band; const [x1, y1] = pt(ro, start), [x2, y2] = pt(ro, end); const [x3, y3] = pt(ri, end), [x4, y4] = pt(ri, start); const large = (end - start) > 720 ? 1 : 0; return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${ro} ${ro} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}L${x3.toFixed(2)} ${y3.toFixed(2)}A${ri} ${ri} 0 ${large} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}Z`; };
  document.write = () => {}; // Prevent DOM write attempts
} else {

const TZ8 = 8 * 60;                       // session constants are +8 wall time
const UTC_OFFSET_CHOICES = [
  'UTC-12:00', 'UTC-11:00', 'UTC-10:00', 'UTC-09:30', 'UTC-09:00',
  'UTC-08:00', 'UTC-07:00', 'UTC-06:00', 'UTC-05:00', 'UTC-04:00',
  'UTC-03:30', 'UTC-03:00', 'UTC-02:00', 'UTC-01:00', 'UTC+00:00',
  'UTC+01:00', 'UTC+02:00', 'UTC+03:00', 'UTC+03:30', 'UTC+04:00',
  'UTC+04:30', 'UTC+05:00', 'UTC+05:30', 'UTC+05:45', 'UTC+06:00',
  'UTC+06:30', 'UTC+07:00', 'UTC+08:00', 'UTC+08:45', 'UTC+09:00',
  'UTC+09:30', 'UTC+10:00', 'UTC+10:30', 'UTC+11:00', 'UTC+12:00',
  'UTC+12:45', 'UTC+13:00', 'UTC+14:00',
];

function storedTimezone() {
  try { return localStorage.getItem('marketClock.timezone') || 'device'; }
  catch { return 'device'; }
}
function storedTheme() {
  try { return localStorage.getItem('marketClock.theme') || 'system'; }
  catch { return 'system'; }
}
function applyTheme(theme) {
  if (theme === 'system') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
}
function tzOffsetMinutes(tz, date = new Date()) {
  if (!tz || tz === 'device') return -date.getTimezoneOffset();
  const fixed = /^UTC([+-])(\d{2}):(\d{2})$/.exec(tz);
  if (fixed) {
    const value = (+fixed[2]) * 60 + (+fixed[3]);
    return fixed[1] === '-' ? -value : value;
  }
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const parts = Object.fromEntries(dtf.formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
    const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    return Math.round((asUTC - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  } catch {
    return -date.getTimezoneOffset();
  }
}
function formatTzOffset(min) {
  const sign = min < 0 ? '-' : '+';
  const abs = Math.abs(min);
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}
let USER_TZ = storedTimezone();
let DEV_OFF = tzOffsetMinutes(USER_TZ);   // selected display offset from UTC
let SHIFT = DEV_OFF - TZ8;                // +8 minutes -> display minutes

const CX = 300, CY = 300;
const R_FACE = 298;
const R_TICK_OUT = 293, R_TICK_MAJOR = 285;
const R_NUM = 275;
const CAUT_BAND = [296, 292];             // attention track outside ticks and numerals
const RING_W = 4, RING_GAP = 2, RING_OUT = 256; // 18 thin tracks, 6px pitch

const M = h => Math.round(h * 60);
const C = {
  bmf: '#e05a4e', chi: '#d97845', tsx: '#c76556', nyse: '#e8712e',
  jse: '#c2a14d', fra: '#2aa9a0', swx: '#67a86f', ldn: '#35c46f',
  moex: '#b85f6b', riy: '#bf7462', dub: '#c78b4f', nse: '#d98a62',
  sgx: '#4fb6a4', hkex: '#5f8dff', sse: '#6f7fbf', jpx: '#8b7bff',
  asx: '#5aa9e6', nzx: '#9b8cff',
};
const CAUTION_COLOR = '#f5c518';

/* Session spans are UTC+8 wall minutes; wrap past midnight allowed.
 * off = venue UTC offset in minutes (standard time; ghosts cover DST). */
const VENUES = [
  { id: 'BMF',   label: 'BMF · SÃO PAULO',        color: C.bmf,   off: -180,
    segs: [[M(21), M(28)]], lunch: null, ghosts: [] },
  { id: 'CHI',   label: 'NYSE · CHICAGO',         color: C.chi,   off: -360,
    segs: [[M(23.5), M(30)]], lunch: null,
    ghosts: [[M(22.5), M(23.5)], [M(29), M(30)]] },
  { id: 'TSX',   label: 'TSE · TORONTO',          color: C.tsx,   off: -300,
    segs: [[M(21.5), M(28)]], lunch: null,
    ghosts: [[M(20.5), M(21.5)], [M(28), M(29)]] },
  { id: 'NYSE',  label: 'NYSE · NASDAQ NEW YORK', color: C.nyse,  off: -300,
    segs: [[M(21.5), M(28)]], lunch: null,
    ghosts: [[M(20.5), M(21.5)], [M(28), M(29)]] },
  { id: 'JSE',   label: 'JSE · JOHANNESBURG',     color: C.jse,   off: 120,
    segs: [[M(15), M(23)]], lunch: null, ghosts: [] },
  { id: 'FWB',   label: 'FWB · FRANKFURT',        color: C.fra,   off: 60,
    segs: [[M(16), M(24.5)]], lunch: null,
    ghosts: [[M(15), M(16)], [M(24.5), M(25.5)]] },
  { id: 'SIX',   label: 'SIX · ZURICH',           color: C.swx,   off: 60,
    segs: [[M(16), M(24.5)]], lunch: null,
    ghosts: [[M(15), M(16)], [M(24.5), M(25.5)]] },
  { id: 'LSE',   label: 'LSE · LONDON',           color: C.ldn,   off: 0,
    segs: [[M(16), M(24.5)]], lunch: null,
    ghosts: [[M(15), M(16)], [M(24.5), M(25.5)]] },
  { id: 'MOEX',  label: 'MOEX · MOSCOW',          color: C.moex,  off: 180,
    segs: [[M(14), M(23.75)]], lunch: null, ghosts: [] },
  { id: 'RIY',   label: 'TADAWUL · RIYADH',       color: C.riy,   off: 180,
    segs: [[M(15), M(20)]], lunch: null, ghosts: [] },
  { id: 'DFM',   label: 'DFM · DUBAI',            color: C.dub,   off: 240,
    segs: [[M(14), M(19)]], lunch: null, ghosts: [] },
  { id: 'NSE',   label: 'NSE · MUMBAI',           color: C.nse,   off: 330,
    segs: [[M(11.75), M(18)]], lunch: null, ghosts: [] },
  { id: 'SGX',   label: 'SGX · SINGAPORE',        color: C.sgx,   off: 480,
    segs: [[M(9), M(17)]], lunch: null, ghosts: [] },
  { id: 'HKEX',  label: 'HKEX · HONG KONG',       color: C.hkex,  off: 480,
    segs: [[M(9), M(12)], [M(13), M(16)]], lunch: [M(12), M(13)], ghosts: [] },
  { id: 'SSE',   label: 'SSE · SHANGHAI',         color: C.sse,   off: 480,
    segs: [[M(9.5), M(15)]], lunch: null, ghosts: [] },
  { id: 'JPX',   label: 'JPX · TOKYO',            color: C.jpx,   off: 540,
    segs: [[M(8), M(10.5)], [M(11.5), M(14)]], lunch: [M(10.5), M(11.5)], ghosts: [] },
  { id: 'ASX',   label: 'ASX · SYDNEY',           color: C.asx,   off: 600,
    segs: [[M(8), M(14)]], lunch: null,
    ghosts: [[M(7), M(8)], [M(13), M(14)]] },
  { id: 'NZX',   label: 'NZX · WELLINGTON',       color: C.nzx,   off: 720,
    segs: [[M(6), M(13)]], lunch: null,
    ghosts: [[M(5), M(6)], [M(12), M(13)]] },
];

function defaultTrackVisibility() {
  const state = { attention: true, dots: true, labels: true };
  for (const v of VENUES) state[v.id] = true;
  return state;
}
function loadTrackVisibility() {
  const fallback = defaultTrackVisibility();
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem('marketClock.tracks.v1')) || {}) };
  } catch {
    return fallback;
  }
}
function persistTrackVisibility() {
  try { localStorage.setItem('marketClock.tracks.v1', JSON.stringify(TRACK_VISIBLE)); } catch {}
}
let TRACK_VISIBLE = loadTrackVisibility();

/* DST season variant: toggles ghost arcs between winter/summer DST states. */
function applyDstVariant() {
  const enable = TRACK_VISIBLE.dst;
  VENUES.forEach(v => {
    v.lghosts = enable ? v.ghosts.map(([s, e]) => [sh(s), sh(e)]) : [];
  });
  buildRings();
  const label = document.getElementById('dst-label');
  if (label) label.textContent = enable ? 'Summer (EDT)' : 'Winter (EST)';
}

/* Attention track: recurring volatility windows (+8 winter frame).
 * bright = stand aside; reg = trade small. US slots are ET->+8 and get
 * -1h faded ghosts for summer (EDT); Asia has no DST, so no ghosts there.
 * Dated macro events (FOMC/CPI/NFP) stay in the alerted events feed. */
const ATTENTION = [
  // Asia
  { s: M(8),     e: M(9),    lvl: 'reg',    txt: '08:00–09:00 Asia opens — funds positioning' },
  { s: M(10),    e: M(10.5), lvl: 'reg',    txt: '10:00–10:30 JPX pre-lunch positioning' },
  { s: M(11.5),  e: M(12),   lvl: 'reg',    txt: '11:30–12:00 JPX re-open, pre-HK lunch' },
  { s: M(13),    e: M(13.5), lvl: 'reg',    txt: '13:00–13:30 HK/SSE post-lunch re-open' },
  { s: M(14.5),  e: M(15),   lvl: 'reg',    txt: '14:30–15:00 China cash close' },
  { s: M(16),    e: M(16.5), lvl: 'reg',    txt: '16:00–16:30 Europe opens, HK close' },
  // US / ET
  { s: M(21.5),  e: M(21.75),lvl: 'bright', us: 1, txt: '21:30–21:45 8:30 ET macro data drop' },
  { s: M(22.5),  e: M(23),   lvl: 'bright', us: 1, txt: '22:30–23:00 9:30 ET cash open / opening range' },
  { s: M(23),    e: M(23.167),lvl:'reg',    us: 1, txt: '23:00–23:10 10:00 ET data cluster' },
  { s: M(28),    e: M(28.5), lvl: 'reg',    us: 1, txt: '04:00–04:30 15:00 ET power hour starts' },
  { s: M(28.667),e: M(29.167),lvl:'bright', us: 1, txt: '04:40–05:10 15:40 ET MOC imbalance to close' },
];

/* ---------- time helpers ---------- */
const PARAM_T = (() => {
  const m = new URLSearchParams(location.search).get('t');
  if (!m) return null;
  const p = m.split(':').map(Number);
  return (p[0] || 0) * 60 + (p[1] || 0) + (p[2] || 0) / 60;
})();
function localMinutes() { // display-timezone minutes of day
  if (PARAM_T !== null) return PARAM_T;
  const d = new Date();
  const off = tzOffsetMinutes(USER_TZ, d);
  const t = new Date(d.getTime() + off * 60000);
  return t.getUTCHours() * 60 + t.getUTCMinutes() + t.getUTCSeconds() / 60 + t.getUTCMilliseconds() / 60000;
}
const sh = mins => { const s = mins + SHIFT; return s < 0 ? s + 1440 : s; }; // +8 -> local
const inSpan = (now, s, e) => now >= s && now < e;
const wrap = m => ((m % 1440) + 1440) % 1440;

/* ---------- geometry ---------- */
function pt(r, min) { // minutes of day -> xy, 00:00 at top, clockwise
  const a = (min / 1440) * 2 * Math.PI - Math.PI / 2;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
}
const svgEl = (tag, attrs) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
};
function arcPath(band, start, end) { // closed annular sector
  const [ro, ri] = band;
  const [x1, y1] = pt(ro, start), [x2, y2] = pt(ro, end);
  const [x3, y3] = pt(ri, end),   [x4, y4] = pt(ri, start);
  const large = (end - start) > 720 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${ro} ${ro} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}` +
         `L${x3.toFixed(2)} ${y3.toFixed(2)}A${ri} ${ri} 0 ${large} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}Z`;
}
const arcLine = (r, start, end) => { // open arc along center radius (for textPath)
  const [x1, y1] = pt(r, start), [x2, y2] = pt(r, end);
  const large = (end - start) > 720 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

/* ---------- static layers (built once) ---------- */
function buildRim() {
  const ticks = document.getElementById('ticks');
  const nums = document.getElementById('numerals');
  for (let h = 0; h < 24; h++) {
    const min = h * 60;
    const major = h % 6 === 0;
    const [x1, y1] = pt(major ? R_TICK_MAJOR : R_TICK_OUT - 5, min);
    const [x2, y2] = pt(R_TICK_OUT, min);
    ticks.appendChild(svgEl('line', { x1, y1, x2, y2, class: major ? 'major' : 'minor' }));
    const [tx, ty] = pt(R_NUM, min);
    const t = svgEl('text', { x: tx, y: ty });
    t.textContent = String(h).padStart(2, '0');
    nums.appendChild(t);
  }
}

function buildRings() {
  const g = document.getElementById('rings');
  const defs = document.getElementById('dial-defs');
  g.textContent = '';
  defs.querySelectorAll('path[id^="lbl-"]').forEach(node => node.remove());
  VENUES.forEach((v, i) => {
    const band = [RING_OUT - i * (RING_W + RING_GAP), RING_OUT - i * (RING_W + RING_GAP) - RING_W];
    const rc = (band[0] + band[1]) / 2;
    v.band = band; v.rc = rc;
    v.lsegs = v.segs.map(([s, e]) => [sh(s), sh(e)]);
    v.lunchSeg = v.lunch ? [sh(v.lunch[0]), sh(v.lunch[1])] : null;
    v.lghosts = v.ghosts.map(([s, e]) => [sh(s), sh(e)]);
    v.lunchEl = null;
    v.live = false;
    if (!TRACK_VISIBLE[v.id]) return;

    const mk = ([s, e], cls, track) => {
      const el = svgEl('path', {
        d: arcPath(band, s, e), fill: v.color,
        class: 'arc ' + cls, 'data-v': v.id, 'data-s': s, 'data-e': e,
      });
      (track || g).appendChild(el);
      return el;
    };
    v.lsegs.forEach(seg => mk(seg, 'main'));
    if (v.lunchSeg) v.lunchEl = mk(v.lunchSeg, 'lunch');
    v.lghosts.forEach(seg => mk(seg, 'ghost'));

    if (TRACK_VISIBLE.labels) {
      const longest = v.lsegs.reduce((a, b) => (b[1] - b[0]) > (a[1] - a[0]) ? b : a);
      if (longest[1] - longest[0] >= M(2.5)) {
        const pid = 'lbl-' + v.id;
        defs.appendChild(svgEl('path', { id: pid, d: arcLine(rc, longest[0], longest[1]), fill: 'none' }));
        const t = svgEl('text', { class: 'ring-label' });
        const tp = svgEl('textPath', { href: '#' + pid, startOffset: '50%', 'text-anchor': 'middle' });
        tp.textContent = v.label;
        t.appendChild(tp);
        g.appendChild(t);
        const arcLen = (longest[1] - longest[0]) / 1440 * 2 * Math.PI * rc;
        const natural = t.getComputedTextLength();
        if (natural > arcLen * 0.86) {
          t.setAttribute('textLength', (arcLen * 0.86).toFixed(1));
          t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
      }
    }
  });

  if (TRACK_VISIBLE.attention) {
    for (const a of ATTENTION) {
      g.appendChild(svgEl('path', {
        d: arcPath(CAUT_BAND, sh(a.s), sh(a.e)), fill: CAUTION_COLOR,
        class: 'arc att-' + a.lvl,
      }));
      if (a.us) {
        g.appendChild(svgEl('path', {
          d: arcPath(CAUT_BAND, sh(a.s - 60), sh(a.e - 60)), fill: CAUTION_COLOR,
          class: 'arc att-ghost',
        }));
      }
    }
  }

}

function buildHands() {
  const g = document.getElementById('hands');
  // 24h hour hand: long, clean triangle taper, short tail — no bent segments
  const hour = svgEl('polygon', {
    points: `${CX - 2.4},${CY + 24} ${CX},${CY - 170} ${CX + 2.4},${CY + 24}`,
    id: 'hand-hour',
  });
  // minute hand: shorter, thin, small tail
  const minute = svgEl('line', {
    x1: CX, y1: CY + 16, x2: CX, y2: CY - 140, id: 'hand-minute',
  });
  // second hand: very thin + counterweight tail
  const second = svgEl('line', {
    x1: CX, y1: CY + 34, x2: CX, y2: CY - 232, id: 'hand-second',
  });
  const hub = svgEl('circle', { cx: CX, cy: CY, r: 6.5, id: 'hand-hub' });
  const pin = svgEl('circle', { cx: CX, cy: CY, r: 2.2, id: 'hand-pin' });
  g.append(hour, minute, second, hub, pin);
  return { hour, minute, second };
}

function buildDots() {
  const g = document.getElementById('dots');
  g.textContent = '';
  for (const v of VENUES) {
    v.halo = null;
    v.dot = null;
    if (!TRACK_VISIBLE.dots || !TRACK_VISIBLE[v.id]) continue;
    v.halo = svgEl('circle', { r: 6, class: 'dot-halo', fill: v.color, cx: CX, cy: CY });
    v.dot = svgEl('circle', { r: 3.2, class: 'dot', fill: v.color, cx: CX, cy: CY });
    g.append(v.halo, v.dot);
  }
}

/* ---------- live layer (rAF; only transform/position writes) ---------- */
let HANDS;
function tick() {
  const now = localMinutes();
  const deg = (now / 1440) * 360;
  HANDS.hour.setAttribute('transform', `rotate(${deg.toFixed(4)} ${CX} ${CY})`);
  HANDS.minute.setAttribute('transform', `rotate(${(deg * 24).toFixed(4)} ${CX} ${CY})`);
  HANDS.second.setAttribute('transform', `rotate(${(deg * 1440).toFixed(4)} ${CX} ${CY})`);
  for (const v of VENUES) {
    if (!v.dot || !v.halo) continue;
    const m = wrap(now + (v.off - DEV_OFF)); // venue wall minutes on the display dial
    const [x, y] = pt(v.rc, m);
    v.dot.setAttribute('cx', x.toFixed(2)); v.dot.setAttribute('cy', y.toFixed(2));
    v.halo.setAttribute('cx', x.toFixed(2)); v.halo.setAttribute('cy', y.toFixed(2));
    const live = v.lsegs.some(([s, e]) => inSpan(now, s, e));
    if (live !== v.live) {
      v.live = live;
      v.dot.classList.toggle('live', live);
      v.halo.classList.toggle('live', live);
      for (const el of document.querySelectorAll(`.arc.main[data-v="${v.id}"]`)) {
        el.classList.toggle('active', live);
      }
      if (v.lunchEl) v.lunchEl.classList.toggle('active', live);
    }
  }
  requestAnimationFrame(tick);
}

/* ---------- events: ICS plus season-derived rows ---------- */
const FLAGS = { USD: '🇺🇸', EUR: '🇪🇺', JPY: '🇯🇵', GBP: '🇬🇧', CNY: '🇨🇳', AUD: '🇦🇺', NZD: '🇳🇿', CAD: '🇨🇦', CHF: '🇨🇭', BRL: '🇧🇷', HKD: '🇭🇰', ALL: '🌐' };
const notified = new Set();
let eventsToday = [];

function parseIcs(text) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const out = [];
  const re = /BEGIN:VEVENT([\s\S]*?)END:VEVENT/g;
  let m;
  while ((m = re.exec(unfolded))) {
    const b = m[1];
    const get = k => { const mm = b.match(new RegExp('^' + k + '(?:;[^:]*)?:(.*)$', 'm')); return mm ? mm[1].trim() : null; };
    const dt = get('DTSTART');
    if (!dt) continue;
    const dm = dt.match(/T(\d{2})(\d{2})/);
    const dayM = dt.match(/(\d{4})(\d{2})(\d{2})/);
    if (!dm || !dayM) continue;
    const utcEpoch = Math.floor(Date.UTC(+dayM[1], +dayM[2] - 1, +dayM[3], +dm[1], +dm[2]) / 1000);
    const epoch = /Z\s*$/.test(dt) ? utcEpoch : utcEpoch - TZ8 * 60;
    const t8 = new Date((epoch + TZ8 * 60) * 1000);
    const day = `${t8.getUTCFullYear()}-${String(t8.getUTCMonth() + 1).padStart(2, '0')}-${String(t8.getUTCDate()).padStart(2, '0')}`;
    const mins = t8.getUTCHours() * 60 + t8.getUTCMinutes();
    out.push({
      uid: get('UID') || get('SUMMARY') + dt,
      impact: get('X-IMPACT') || 'HIGH',
      epoch, date: day, mins,
      title: (get('SUMMARY') || '').replace(/\\,/g, ','),
      desc: (get('DESCRIPTION') || '').replace(/\\,/g, ',').replace(/\\n/g, ' | '),
      cat: 'economic',
      rrule: get('RRULE'),
    });
  }
  return out;
}

let eventFilter = 'economic';
const EVENT_FILTER_LABELS = {
  all: 'all events',
  economic: 'economic',
  earnings: 'earnings',
  preview: 'earnings preview',
  dividends: 'dividend',
};

function todayStr(offsetMin = 0) {
  const d = new Date(Date.now() + offsetMin * 60000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function displayOffsetMinutes() {
  return tzOffsetMinutes(USER_TZ);
}

function tzTimeParts(epoch, offsetMin = displayOffsetMinutes()) {
  const d = new Date((epoch + offsetMin * 60) * 1000);
  return {
    date: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`,
    mins: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

function seasonRowsFor(filter) {
  if (filter === 'all' || typeof seasonCache === 'undefined') return [];
  const today = todayStr(displayOffsetMinutes());
  const rows = [];
  if (filter === 'economic' && seasonCache.economic) {
    for (const e of seasonCache.economic.entries || []) {
      const t = tzTimeParts(e.epoch || 0);
      if (t.date !== today) continue;
      rows.push({
        uid: `tv-${e.event}-${e.epoch}`,
        cat: 'economic', impact: e.importance === 3 ? 'HIGH' : 'MEDIUM',
        mins: t.mins, title: e.event || 'Economic event',
        desc: [e.category, `Impact ${e.importance || 0}/3`].filter(Boolean).join(' · '),
        flag: 'TV', season: true,
      });
    }
  }
  if (filter === 'earnings' && seasonCache.earnings) {
    for (const e of seasonCache.earnings.entries || []) {
      const t = tzTimeParts(e.epoch || 0);
      if (t.date !== today) continue;
      rows.push({
        uid: `earn-${e.ticker}-${e.epoch}`,
        cat: 'earnings', impact: 'MEDIUM', mins: t.mins,
        title: `${e.ticker} · ${e.company || 'Earnings'}`,
        desc: `EPS est ${e.epsEstimate ?? '—'} · actual ${e.epsActual ?? '—'}`,
        flag: e.ticker || 'EPS', season: true,
      });
    }
  }
  if (filter === 'preview' && seasonCache.preview) {
    for (const e of seasonCache.preview.entries || []) {
      if (String(e.date).slice(0, 10) !== today) continue;
      rows.push({
        uid: `prev-${e.ticker}-${e.date}`,
        cat: 'preview', impact: 'MEDIUM', allday: true,
        title: `${e.ticker} · ${e.company || 'Earnings preview'}`,
        desc: `EPS est ${e.epsEstimate ?? '—'}${e.marketCap != null ? ' · Mkt cap ' + e.marketCap : ''}`,
        flag: e.ticker || 'EST', season: true,
      });
    }
  }
  if (filter === 'dividends' && seasonCache.dividends) {
    const items = (seasonCache.dividends.entries || [])
      .filter(e => String(e.exdate).slice(0, 10) === today)
      .sort((a, b) => (b.yield ?? -Infinity) - (a.yield ?? -Infinity))
      .slice(0, 10);
    for (const e of items) {
      rows.push({
        uid: `div-${e.ticker}-${e.exdate}`,
        cat: 'dividends', impact: e.special ? 'HIGH' : 'MEDIUM', allday: true,
        title: `${e.ticker} · ${e.company || 'Ex-dividend'}`,
        desc: `Dividend ${e.ordinary ?? '—'}${e.special ? ' · Special ' + e.special : ''}${e.yield != null ? ' · Yield ' + e.yield.toFixed(2) + '%' : ''}`,
        flag: e.ticker || 'DIV', season: true,
      });
    }
  }
  return rows;
}

function sortEventRows(a, b) {
  if (Boolean(a.allday) !== Boolean(b.allday)) return a.allday ? -1 : 1;
  return (a.mins ?? -1) - (b.mins ?? -1);
}

function renderEvents() {
  const list = document.getElementById('event-list');
  const summary = document.getElementById('event-summary');
  const displayOff = displayOffsetMinutes();
  const today = todayStr(displayOff);
  const now = PARAM_T !== null ? PARAM_T : localMinutes();
  const icsRows = eventsToday
    .map(e => ({ ...e, ...tzTimeParts(e.epoch, displayOff) }))
    .filter(e => e.date === today);
  const seasonRows = seasonRowsFor(eventFilter);
  const rows = [...icsRows, ...seasonRows].sort(sortEventRows);
  const matching = eventFilter === 'all' ? rows : rows.filter(e => e.cat === eventFilter);
  const label = EVENT_FILTER_LABELS[eventFilter] || eventFilter;
  list.textContent = '';

  if (!rows.length) {
    if (summary) summary.textContent = 'No events scheduled';
    const li = document.createElement('li');
    li.className = 'empty';
    li.innerHTML = 'No events today. <button id="refresh-events" class="refresh-btn" aria-label="Refresh events">Refresh</button>';
    list.appendChild(li);
    li.querySelector('#refresh-events').addEventListener('click', () => {
      refreshIcs();
    });
    return;
  }

  if (summary) {
    if (eventFilter === 'all') {
      const high = rows.filter(e => e.impact === 'HIGH').length;
      summary.textContent = `${rows.length} events · ${high} high impact · ${rows.length - high} info`;
    } else {
      summary.textContent = `${matching.length} ${label} shown · ${rows.length - matching.length} dimmed`;
    }
  }

  if (eventFilter !== 'all' && matching.length === 0) {
    const notice = document.createElement('li');
    notice.className = 'empty';
    notice.innerHTML = `No ${label} entries for today. <button id="refresh-events-filtered" class="refresh-btn" aria-label="Refresh events">Refresh</button>`;
    list.appendChild(notice);
    notice.querySelector('#refresh-events-filtered').addEventListener('click', () => {
      refreshIcs();
    });
  }

  for (const e of rows) {
    const dimmed = eventFilter !== 'all' && e.cat !== eventFilter;
    const li = document.createElement('li');
    if (dimmed) li.classList.add('ev-dim');
    if (!dimmed && e.impact !== 'HIGH') li.classList.add('med');
    if (!dimmed && !e.allday && e.mins >= now && e.mins - now <= 60) li.classList.add('hot');
    const cur = e.flag || (e.title.match(/\b([A-Z]{3})\b/) || [null, 'ALL'])[1];
    const timeText = e.allday ? 'All-day' : `${String(Math.floor(e.mins / 60) % 24).padStart(2, '0')}:${String(Math.floor(e.mins % 60)).padStart(2, '0')}`;
    li.innerHTML = `<span class="ev-time${e.allday ? ' all-day' : ''}"></span>` +
      `<span class="ev-flag${e.season ? ' season' : ''}"></span>` +
      `<span class="ev-title"></span>` +
      (e.desc ? `<span class="ev-fc"></span>` : '');
    li.querySelector('.ev-time').textContent = timeText;
    li.querySelector('.ev-flag').textContent = cur;
    li.querySelector('.ev-title').textContent = e.title;
    if (e.desc) li.querySelector('.ev-fc').textContent = e.desc;
    list.appendChild(li);
  }
}

async function ensureSeasonData(filter) {
  if (filter === 'all' || typeof seasonCache === 'undefined' || seasonCache[filter]) return;
  const r = await fetch(SEASON_TABS[filter].file, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  seasonCache[filter] = await r.json();
}

async function setEventFilter(filter, reveal = false) {
  eventFilter = filter;
  document.querySelectorAll('#event-filter-chips button').forEach(button => {
    const active = button.dataset.filter === filter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  try {
    await ensureSeasonData(filter);
  } catch (err) {
    const summary = document.getElementById('event-summary');
    if (summary) summary.textContent = `Unable to load ${EVENT_FILTER_LABELS[filter] || filter} data`;
  }
  renderEvents();
  if (reveal) {
    if (window.showEventsPanel) window.showEventsPanel();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('events').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
}

function checkNotifications() {
  const nowMs = Date.now();
  const today = todayStr(displayOffsetMinutes());
  const displayOff = displayOffsetMinutes();
  for (const e of eventsToday) {
    if (tzTimeParts(e.epoch, displayOff).date !== today) continue;
    if (e.impact !== 'HIGH') continue; // Medium = info only, never alert
    const until = e.epoch * 1000 - nowMs;
    for (const [win, label] of [[20, 'in 20 min'], [1, 'in 1 min']]) {
      const key = e.uid + ':' + win;
      if (until > (win - 0.5) * 60000 && until <= (win + 0.5) * 60000 && !notified.has(key)) {
        notified.add(key);
        if (Notification.permission === 'granted') {
          new Notification('Market Clock', { body: `${e.title} — ${label}` });
        }
      }
    }
  }
}

async function refreshIcs() {
  const st = document.getElementById('ics-status');
  try {
    const r = await fetch('market-events.ics', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let evs = parseIcs(await r.text());
    // expand simple daily repeats into the selected display timezone
    const displayOff = displayOffsetMinutes();
    const today = todayStr(displayOff);
    for (const e of evs) {
      if (e.rrule && e.rrule.includes('FREQ=DAILY') && tzTimeParts(e.epoch, displayOff).date !== today) {
        evs.push(Object.assign({}, e, { epoch: e.epoch + (tzTimeParts(e.epoch, displayOff).date < today ? 86400 : -86400) }));
      }
    }
    eventsToday = evs;
    st.textContent = 'Updated ' + new Date().toTimeString().slice(0, 5);
    renderEvents();
  } catch (err) {
    st.textContent = 'Refresh failed';
  }
}

function timezoneChoices() {
  return ['device', ...UTC_OFFSET_CHOICES];
}

function populateTimezoneSelect() {
  const select = document.getElementById('timezone-select');
  if (!select) return;
  select.textContent = '';
  const choices = timezoneChoices();
  if (!choices.includes(USER_TZ)) choices.push(USER_TZ);
  for (const tz of choices) {
    const option = document.createElement('option');
    option.value = tz;
    option.textContent = tz === 'device'
      ? `Device · ${formatTzOffset(tzOffsetMinutes('device'))}`
      : tz.replaceAll('_', ' ');
    select.appendChild(option);
  }
  select.value = USER_TZ;
}

function populateThemeSelect() {
  const select = document.getElementById('theme-select');
  if (!select) return;
  select.textContent = '';
  const themes = [
    { value: 'system', label: 'System' },
    { value: 'dark', label: 'Dark' },
    { value: 'light', label: 'Light' }
  ];
  for (const t of themes) {
    const option = document.createElement('option');
    option.value = t.value;
    option.textContent = t.label;
    select.appendChild(option);
  }
  select.value = storedTheme();
  applyTheme(select.value);
}

function setDisplayTimezone(tz) {
  USER_TZ = tz || 'device';
  try { localStorage.setItem('marketClock.timezone', USER_TZ); } catch {}
  DEV_OFF = tzOffsetMinutes(USER_TZ);
  SHIFT = DEV_OFF - TZ8;
  buildRings();
  renderEvents();
}

function renderTrackOptions() {
  const box = document.getElementById('venue-track-options');
  if (!box) return;
  box.textContent = '';
  document.getElementById('legend').scrollLeft = 0;
  for (const v of VENUES) {
    const label = document.createElement('label');
    label.className = 'check-row';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.venue = v.id;
    input.checked = Boolean(TRACK_VISIBLE[v.id]);
    const span = document.createElement('span');
    span.textContent = v.label;
    label.append(input, span);
    box.appendChild(label);
  }
}

function syncTrackControls() {
  document.querySelectorAll('#venue-track-options input[data-venue]').forEach(input => {
    input.checked = Boolean(TRACK_VISIBLE[input.dataset.venue]);
  });
  document.querySelectorAll('#configuration input[data-track]').forEach(input => {
    input.checked = Boolean(TRACK_VISIBLE[input.dataset.track]);
  });
  const label = document.getElementById('dst-label');
  if (label) label.textContent = TRACK_VISIBLE.dst ? 'Summer (EDT)' : 'Winter (EST)';
}

function rebuildVisibleTracks() {
  buildRings();
  buildDots();
}

function setTrackVisible(key, value) {
  TRACK_VISIBLE[key] = Boolean(value);
  persistTrackVisibility();
  rebuildVisibleTracks();
}

function setAllVenueTracks(value) {
  for (const v of VENUES) TRACK_VISIBLE[v.id] = Boolean(value);
  persistTrackVisibility();
  syncTrackControls();
  rebuildVisibleTracks();
}

/* ---------- boot ---------- */
buildRim();
buildRings();
buildDots();
HANDS = buildHands();
requestAnimationFrame(tick);

document.getElementById('event-filter-chips').addEventListener('click', event => {
  const button = event.target.closest('button[data-filter]');
  if (button) setEventFilter(button.dataset.filter);
});
populateTimezoneSelect();
populateThemeSelect();
document.getElementById('timezone-select').addEventListener('change', event => {
  setDisplayTimezone(event.target.value);
});
document.getElementById('theme-select').addEventListener('change', event => {
  const theme = event.target.value;
  try { localStorage.setItem('marketClock.theme', theme); } catch {}
  applyTheme(theme);
});
renderTrackOptions();
syncTrackControls();
document.getElementById('configuration').addEventListener('change', event => {
  const venue = event.target.closest('input[data-venue]');
  if (venue) setTrackVisible(venue.dataset.venue, venue.checked);
  const track = event.target.closest('input[data-track]');
  if (track) {
    setTrackVisible(track.dataset.track, track.checked);
    if (track.dataset.track === 'dst') {
      applyDstVariant();
    }
  }
});
document.getElementById('tracks-all').addEventListener('click', () => setAllVenueTracks(true));
document.getElementById('tracks-none').addEventListener('click', () => setAllVenueTracks(false));
document.getElementById('watchface-create').addEventListener('click', () => {
  location.href = 'watchface.html';
});
document.getElementById('watchface-toggle')?.addEventListener('click', () => {
  location.href = 'watchface.html';
});
window.setEventFilter = setEventFilter;
refreshIcs();
setInterval(refreshIcs, 30 * 60 * 1000);   // ICS auto-refresh
setInterval(checkNotifications, 20 * 1000); // alert 20 min + 1 min before
}

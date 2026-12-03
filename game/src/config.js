// Senja Circuit v2 — tuning, track shape, drivers and dusk palettes.
// One canvas, top-down, one closed loop around the lake of Telaga Senja.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 2600;
export const WORLD_H = 1800;
export const TRACK_HALF = 56; // asphalt half-width in world pixels
export const LAPS = 3;
export const SEG_SAMPLES = 48; // spline samples per control segment

// The loop, clockwise as seen on screen, starting on the market straight.
// Point index 1 is the start/finish line. The lake sits inside the loop.
export const CONTROL_POINTS = [
  [620, 1470], // market straight, west end
  [1080, 1500], // START / FINISH gantry, past the market stalls
  [1560, 1500], // market straight, east end
  [1980, 1440], // turn one, diving for the lake
  [2280, 1220], // lakeside approach
  [2400, 900], // long lakeside straight, water on the left
  [2340, 580], // lakeside straight, north end
  [2080, 400], // first S, rice paddies
  [1720, 470], // second S
  [1380, 360], // top of the loop
  [1020, 380], // hairpin approach
  [700, 470], // THE HAIRPIN, mosque corner — tight
  [540, 760], // hairpin exit
  [500, 1080], // palm grove, west side
  [540, 1330], // palm grove, home straight
];

export const LAKE = { x: 1450, y: 920, rx: 560, ry: 330 };
export const MOSQUE = { x: 660, y: 300 };
export const MARKET = { x0: 880, x1: 1750, y: 1600 };
export const PADDIES = { x: 1850, y: 560, w: 420, h: 260 };
export const PALMS = { x: 300, y: 950, w: 180, h: 420 };

// Boost strips sit on the straights, as fractions of the lap.
export const BOOST_PADS = [0.3, 0.62, 0.88];

// The four drivers. Rani is the player. Each rival has a way of driving.
export const DRIVERS = [
  {
    name: 'Rani', short: 'RANI', color: '#f7c948', dark: '#a67c00',
    number: '7', style: 'player', topSpeed: 545, accel: 470, grip: 9.0,
  },
  {
    name: 'Bimo', short: 'BIMO', color: '#3b82f6', dark: '#1d4ed8',
    number: '12', style: 'steady', topSpeed: 505, accel: 430, grip: 9.5,
    line: 0, // never leaves the racing line, never risks anything
  },
  {
    name: 'Sari', short: 'SARI', color: '#ef4444', dark: '#991b1b',
    number: '23', style: 'late-braker', topSpeed: 522, accel: 455, grip: 8.2,
    line: 26, // dives inside at the hairpin, sometimes too far
  },
  {
    name: 'Pak Darto', short: 'DARTO', color: '#22c55e', dark: '#166534',
    number: '5', style: 'smooth', topSpeed: 512, accel: 440, grip: 10.0,
    line: -18, // the smoothest line; fastest as the light fades
  },
];

// Dusk keyframes, t = 0 (lap 1, sun on the water) to 1 (lap 3, dark glass).
export const DUSK_KEYS = [
  {
    t: 0.0, skyTop: '#3d4a8f', skyLow: '#ffb347', sun: '#ffd27a',
    grass: '#5d8a3c', grassDark: '#4c732f', lake: '#c97a2e', lakeDeep: '#8a4a1a',
    road: '#3d3d47', ambient: 1.0, lightGlow: 0.25, sunY: 0.30,
  },
  {
    t: 0.5, skyTop: '#2c2350', skyLow: '#e86a4a', sun: '#ff9a5c',
    grass: '#4a6e35', grassDark: '#3c5a2b', lake: '#7a4a52', lakeDeep: '#4e2e3e',
    road: '#33333d', ambient: 0.86, lightGlow: 0.6, sunY: 0.55,
  },
  {
    t: 1.0, skyTop: '#120e2e', skyLow: '#c65a3a', sun: '#ff7a4a',
    grass: '#33482a', grassDark: '#29391f', lake: '#241a3a', lakeDeep: '#17122a',
    road: '#26262e', ambient: 0.68, lightGlow: 1.0, sunY: 0.82,
  },
];

export const PHYSICS = {
  brake: 820, // px/s^2
  reverseMax: 170,
  steerRate: 2.7, // rad/s at full lock
  drag: 0.22, // rolling drag, 1/s
  grassDrag: 1.15, // extra drag off the asphalt
  grassTop: 0.55, // top-speed fraction on grass
  carRadius: 25,
  fenceGive: 78, // how far past the edge a car may run before the fence stops it
};

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Angle difference wrapped to [-PI, PI].
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  const c = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

// Interpolated dusk palette at t in [0, 1].
export function duskPalette(t) {
  const keys = DUSK_KEYS;
  let a = keys[0];
  let b = keys[keys.length - 1];
  let f = 0;
  for (let i = 0; i < keys.length - 1; i++) {
    if (t >= keys[i].t && t <= keys[i + 1].t) {
      a = keys[i];
      b = keys[i + 1];
      f = (t - a.t) / (b.t - a.t || 1);
      break;
    }
  }
  const out = { t };
  for (const k of Object.keys(a)) {
    if (k === 't') continue;
    if (typeof a[k] === 'string' && a[k].startsWith('#')) {
      const ca = hexToRgb(a[k]);
      const cb = hexToRgb(b[k]);
      out[k] = rgbToHex(lerp(ca[0], cb[0], f), lerp(ca[1], cb[1], f), lerp(ca[2], cb[2], f));
    } else {
      out[k] = lerp(a[k], b[k], f);
    }
  }
  return out;
}

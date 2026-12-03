// Senja Circuit v2 — the world: the loop around the lake, the four cars,
// the race itself. No DOM here, so a headless test can drive a whole race.

import {
  CONTROL_POINTS, SEG_SAMPLES, TRACK_HALF, LAPS, LAKE, BOOST_PADS,
  DRIVERS, PHYSICS, clamp, angleDiff,
} from './config.js';
import { makeRng } from './random.js';

// ---------------------------------------------------------------- the track

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < SEG_SAMPLES; j++) {
      const t = j / SEG_SAMPLES;
      raw.push({ x: catmull(p0[0], p1[0], p2[0], p3[0], t), y: catmull(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  // Rotate so sample 0 is the start/finish line (control point index 1).
  const start = SEG_SAMPLES;
  const samples = raw.slice(start).concat(raw.slice(0, start));
  // Cumulative length and tangent per sample.
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    a.s = total;
    a.tx = dx / (len || 1);
    a.ty = dy / (len || 1);
    total += len;
  }
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const next = samples[(i + 1) % samples.length];
    const a0 = Math.atan2(samples[i].y - prev.y, samples[i].x - prev.x);
    const a1 = Math.atan2(next.y - samples[i].y, next.x - samples[i].x);
    const seg = total / samples.length;
    samples[i].curve = angleDiff(a1, a0) / seg; // 1/px, signed
  }
  return { samples, total, count: samples.length };
}

// Binary search for the sample at arc length s.
export function sampleAt(track, s) {
  const { samples, total } = track;
  let t = ((s % total) + total) % total;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= t) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const span = (b.s > a.s ? b.s - a.s : total - a.s);
  const f = span > 0 ? clamp((t - a.s) / span, 0, 1) : 0;
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    tx: a.tx, ty: a.ty,
    angle: Math.atan2(a.ty, a.tx),
    curve: a.curve,
    index: lo,
  };
}

// Nearest sample to (x, y), searching a window around a hint index.
export function nearestOnTrack(track, hint, x, y) {
  const { samples } = track;
  const n = samples.length;
  const W = 40;
  let best = hint;
  let bestD = Infinity;
  for (let k = -W; k <= W; k++) {
    const i = (((hint + k) % n) + n) % n;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const s = samples[best];
  // Signed lateral offset: positive is left of the direction of travel.
  const lateral = (x - s.x) * -s.ty + (y - s.y) * s.tx;
  return { index: best, dist: Math.sqrt(bestD), lateral, s: s.s };
}

// ---------------------------------------------------------------- the cars

export function makeCar(driver, gridSlot) {
  return {
    driver,
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0, speed: 0,
    s: 0, lateral: 0, trackIndex: 0,
    lap: 0, checkpoints: 0, progress: 0,
    lapStart: 0, lastLap: 0, bestLap: 0,
    finished: false, finishTime: 0,
    boostTime: 0, boostCharge: 1, // 1 = full nitro
    nitroUsed: false,
    offTrack: false, drifting: false,
    steer: 0, throttle: 0,
    mistakeUntil: 0, wobble: 0,
    gridSlot,
    // AI personality state
    targetLat: driver.line || 0,
    padCooldown: 0,
  };
}

function placeOnGrid(world, car) {
  // Two rows behind the line: row 0 at s = -36, row 1 at s = -84.
  const row = car.gridSlot >= 2 ? 1 : 0;
  const col = car.gridSlot % 2; // 0 left, 1 right
  const s = world.track.total - (row === 0 ? 36 : 84);
  const p = sampleAt(world.track, s);
  const lat = col === 0 ? -30 : 30;
  car.s = s;
  car.trackIndex = p.index;
  car.x = p.x + -p.ty * lat;
  car.y = p.y + p.tx * lat;
  car.angle = p.angle;
  car.lateral = lat;
  car.progress = s - world.track.total; // negative until the line
}

// ---------------------------------------------------------------- the world

export function createWorld(seed = 20261203) {
  const track = buildTrack();
  const rng = makeRng(seed);
  const world = {
    track,
    seed,
    time: 0,
    state: 'title', // title | countdown | race | finished
    countdown: 0,
    raceTime: 0,
    cars: DRIVERS.map((d, i) => makeCar(d, i)),
    particles: [],
    skids: [],
    messages: [], // { text, sub, until }
    results: null,
    boostPads: BOOST_PADS.map((f) => ({ s: f * track.total, lit: 0 })),
    decor: buildDecor(rng),
    camera: { x: 1300, y: 900 },
    flash: 0, // gantry flash on the finish
    cheer: 0,
  };
  for (const car of world.cars) placeOnGrid(world, car);
  return world;
}

function buildDecor(rng) {
  const decor = { palms: [], crowd: [], stalls: [], grassTufts: [], shimmer: [] };
  // Palm grove, west side.
  for (let i = 0; i < 26; i++) {
    decor.palms.push({
      x: rng.range(90, 430), y: rng.range(700, 1420),
      r: rng.range(9, 15), lean: rng.range(-0.25, 0.25),
    });
  }
  // A few palms near the top, by the S-curves.
  for (let i = 0; i < 8; i++) {
    decor.palms.push({
      x: rng.range(1150, 2050), y: rng.range(180, 300),
      r: rng.range(9, 14), lean: rng.range(-0.25, 0.25),
    });
  }
  // Crowd dots behind the fence, densest on the market straight.
  for (let i = 0; i < 340; i++) {
    const f = rng.next();
    const s = f * 1.0;
    decor.crowd.push({ s, side: rng.chance(0.5) ? 1 : -1, jitter: rng.range(-14, 14), hue: rng.pick(['#f472b6', '#60a5fa', '#facc15', '#a78bfa', '#34d399', '#f87171']) });
  }
  // Market stalls south of the start straight.
  const stallColors = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#ec4899', '#f97316'];
  for (let i = 0; i < 7; i++) {
    decor.stalls.push({
      x: 900 + i * 118, y: 1620 + rng.range(-8, 8),
      w: 92, color: stallColors[i % stallColors.length],
    });
  }
  // Grass tufts scattered outside the loop.
  for (let i = 0; i < 220; i++) {
    decor.grassTufts.push({ x: rng.range(40, 2560), y: rng.range(40, 1760), r: rng.range(2, 5) });
  }
  // Shimmer points on the lake.
  for (let i = 0; i < 60; i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = Math.sqrt(rng.next());
    decor.shimmer.push({
      x: LAKE.x + Math.cos(a) * rr * LAKE.rx * 0.92,
      y: LAKE.y + Math.sin(a) * rr * LAKE.ry * 0.9,
      len: rng.range(14, 42), phase: rng.range(0, Math.PI * 2),
    });
  }
  return decor;
}

// ---------------------------------------------------------------- race flow

export function startRace(world) {
  for (const car of world.cars) {
    car.vx = 0; car.vy = 0; car.speed = 0;
    car.lap = 0; car.checkpoints = 0; car.progress = 0;
    car.lapStart = 0; car.lastLap = 0; car.bestLap = 0;
    car.finished = false; car.finishTime = 0;
    car.boostTime = 0; car.boostCharge = 1;
    car.mistakeUntil = 0;
    placeOnGrid(world, car);
  }
  world.particles = [];
  world.skids = [];
  world.messages = [];
  world.results = null;
  world.raceTime = 0;
  world.time = 0;
  world.state = 'countdown';
  world.countdown = 3.4; // three red lights, then green
  world.flash = 0;
  world.cheer = 0;
}

const CHECKPOINTS = [0.25, 0.5, 0.75];

function crossCheckpoint(world, car, prevS) {
  const L = world.track.total;
  for (let i = 0; i < CHECKPOINTS.length; i++) {
    const at = CHECKPOINTS[i] * L;
    if (prevS < at && car.s >= at) car.checkpoints |= (1 << i);
  }
  // Crossed the line: s wrapped from near L to near 0.
  if (prevS > L * 0.9 && car.s < L * 0.1) {
    if (car.checkpoints === 0b111) {
      car.lap += 1;
      const lapTime = world.raceTime - car.lapStart;
      car.lapStart = world.raceTime;
      car.lastLap = lapTime;
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
      car.checkpoints = 0;
      if (car.driver.style === 'player') {
        if (car.lap === LAPS) {
          finishCar(world, car);
        } else {
          const label = car.lap === LAPS - 1 ? 'FINAL LAP' : `LAP ${car.lap + 1}/${LAPS}`;
          world.messages.push({ text: label, sub: `Lap ${car.lap} — ${formatTime(lapTime)}`, until: world.time + 2.2 });
        }
      } else if (car.lap === LAPS) {
        finishCar(world, car);
      }
    }
    car.checkpoints = car.checkpoints; // keep partial progress if short-cut
  }
}

function finishCar(world, car) {
  car.finished = true;
  car.finishTime = world.raceTime;
  if (car.driver.style === 'player') {
    world.state = 'finished';
    world.flash = 1;
    world.cheer = 2.5;
    world.results = computeResults(world);
    world.messages.push({ text: 'FINISH', sub: `Total ${formatTime(world.raceTime)}`, until: world.time + 3 });
  }
}

export function computeResults(world) {
  const order = [...world.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  return order.map((car, i) => ({
    place: i + 1,
    name: car.driver.name,
    color: car.driver.color,
    time: car.finished ? car.finishTime : null,
    bestLap: car.bestLap || null,
    player: car.driver.style === 'player',
  }));
}

export function playerPosition(world) {
  const order = [...world.cars].sort((a, b) => b.progress - a.progress);
  return order.findIndex((c) => c.driver.style === 'player') + 1;
}

export function formatTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

// ---------------------------------------------------------------- driving

function driveCar(world, car, dt, control) {
  const d = car.driver;
  const boosting = car.boostTime > 0;
  let top = d.topSpeed * (car.offTrack ? PHYSICS.grassTop : 1);
  if (boosting) top *= 1.5;
  // Pak Darto wakes up as the light fades.
  if (d.style === 'smooth') top *= 1 + 0.02 * car.lap;

  // Forward speed along the heading.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let fwd = car.vx * fx + car.vy * fy;
  let latX = car.vx - fx * fwd;
  let latY = car.vy - fy * fwd;

  if (control.throttle > 0) {
    fwd += d.accel * (boosting ? 1.6 : 1) * control.throttle * dt * (car.offTrack ? 0.6 : 1);
  } else if (control.throttle < 0) {
    if (fwd > 20) fwd -= PHYSICS.brake * dt;
    else fwd = Math.max(fwd - d.accel * 0.7 * dt, -PHYSICS.reverseMax);
  }
  // Rolling drag, heavier on grass.
  const drag = PHYSICS.drag + (car.offTrack ? PHYSICS.grassDrag : 0);
  fwd -= fwd * drag * dt * (control.throttle > 0 ? 0.4 : 1);
  if (fwd > top) fwd = Math.max(top, fwd - 900 * dt);
  if (fwd < -PHYSICS.reverseMax) fwd = -PHYSICS.reverseMax;

  // Steering: less bite at very low speed, less at very high speed.
  const speedFactor = clamp(Math.abs(fwd) / 230, 0.3, 1) * (1 - clamp(Math.abs(fwd) / 1100, 0, 0.42));
  const steerDir = fwd >= 0 ? 1 : -1;
  car.angle += control.steer * PHYSICS.steerRate * speedFactor * steerDir * dt;
  car.steer = control.steer;

  // Drift: hard steering at speed breaks the rear loose.
  car.drifting = Math.abs(control.steer) > 0.72 && Math.abs(fwd) > 300 && control.throttle > 0;
  const grip = car.drifting ? 3.1 : d.grip;
  const damp = Math.exp(-grip * dt);
  latX *= damp;
  latY *= damp;

  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * fwd + latX;
  car.vy = nfy * fwd + latY;
  car.speed = fwd;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Skid marks and smoke while drifting.
  if (car.drifting) {
    const bx = car.x - nfx * 16;
    const by = car.y - nfy * 16;
    const px = -nfy;
    const py = nfx;
    world.skids.push({ x1: bx + px * 9, y1: by + py * 9, x2: bx + px * 9 - car.vx * dt, y2: by + py * 9 - car.vy * dt, life: 5 });
    world.skids.push({ x1: bx - px * 9, y1: by - py * 9, x2: bx - px * 9 - car.vx * dt, y2: by - py * 9 - car.vy * dt, life: 5 });
    if (Math.random() < 0.6) {
      world.particles.push({ x: bx, y: by, vx: -car.vx * 0.08, vy: -car.vy * 0.08, life: 0.7, max: 0.7, size: 7, kind: 'smoke' });
    }
  }

  // Boost recharge.
  if (car.boostTime > 0) car.boostTime -= dt;
  else car.boostCharge = Math.min(1, car.boostCharge + dt / 6);

  // Track position, checkpoints, laps.
  const prevS = car.s;
  const near = nearestOnTrack(world.track, car.trackIndex, car.x, car.y);
  car.trackIndex = near.index;
  car.s = near.s;
  car.lateral = near.lateral;
  car.offTrack = Math.abs(near.lateral) > TRACK_HALF + 6;
  car.progress = car.lap * world.track.total + car.s - (car.lap === 0 && car.s > world.track.total * 0.9 ? world.track.total : 0);
  crossCheckpoint(world, car, prevS);

  // Boost pads: a glowing strip across the road.
  if (car.padCooldown > 0) car.padCooldown -= dt;
  else {
    for (const pad of world.boostPads) {
      const ds = Math.abs(car.s - pad.s);
      if (ds < 26 && Math.abs(car.lateral) < TRACK_HALF) {
        car.boostTime = Math.max(car.boostTime, 1.1);
        car.padCooldown = 2;
        pad.lit = 1;
        for (let i = 0; i < 10; i++) {
          world.particles.push({ x: car.x, y: car.y, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120, life: 0.5, max: 0.5, size: 4, kind: 'spark' });
        }
        break;
      }
    }
  }

  // The fence: a soft wall past the grass.
  if (Math.abs(near.lateral) > TRACK_HALF + PHYSICS.fenceGive) {
    const over = Math.abs(near.lateral) - (TRACK_HALF + PHYSICS.fenceGive);
    const sign = near.lateral > 0 ? 1 : -1;
    const p = sampleAt(world.track, car.s);
    car.x = p.x + -p.ty * (TRACK_HALF + PHYSICS.fenceGive) * sign;
    car.y = p.y + p.tx * (TRACK_HALF + PHYSICS.fenceGive) * sign;
    // Kill the outward velocity, keep the rest.
    const nx = -p.ty * sign;
    const ny = p.tx * sign;
    const out = car.vx * nx + car.vy * ny;
    if (out > 0) {
      car.vx -= nx * out * 1.6;
      car.vy -= ny * out * 1.6;
    }
    car.speed *= 0.72;
    if (over > 2 && Math.random() < 0.3) {
      world.particles.push({ x: car.x, y: car.y, vx: 0, vy: 0, life: 0.3, max: 0.3, size: 10, kind: 'thud' });
    }
  }
}

function collideCars(world) {
  const cars = world.cars;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PHYSICS.carRadius * 2 - 4;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        // Swap a little speed along the contact normal.
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const imp = -rel * 0.5;
          a.vx -= nx * imp; a.vy -= ny * imp;
          b.vx += nx * imp; b.vy += ny * imp;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- the rivals

function aiControl(world, car, dt) {
  const d = car.driver;
  const L = world.track.total;
  // Rubber band: a rival far behind the player gets a little help, one far
  // ahead gets a little less. The field stays close for a whole race.
  const player = world.cars[0];
  const gap = player.progress - car.progress;
  const band = clamp(gap / 1600, -0.05, 0.07);

  // Look ahead for the corner speed: the tighter the bend, the slower.
  let cornerSpeed = 9999;
  for (const ahead of [90, 200, 340]) {
    const p = sampleAt(world.track, car.s + ahead);
    const k = Math.abs(p.curve);
    if (k > 0.0004) cornerSpeed = Math.min(cornerSpeed, Math.sqrt(950 / k));
  }
  let target = d.topSpeed * (1 + band);
  if (d.style === 'late-braker') target *= 1.03; // Sari carries more speed in
  if (d.style === 'smooth') target *= 1 + 0.02 * car.lap;
  target = Math.min(target, cornerSpeed * (d.style === 'late-braker' ? 1.12 : 0.98));

  // A mistake: Sari brakes too late at the hairpin and runs wide; Bimo
  // never does; Pak Darto almost never does.
  if (world.time > car.mistakeUntil && !car.finished) {
    const hairpinS = 0.66 * L; // the mosque corner lives two thirds round the lap
    const nearHairpin = Math.abs(car.s - hairpinS) < 500;
    const p = d.style === 'late-braker' ? 0.5 : d.style === 'smooth' ? 0.08 : 0.0;
    if (nearHairpin && Math.random() < p * dt * 2) {
      car.mistakeUntil = world.time + 1.4;
    }
  }
  const mistaken = world.time < car.mistakeUntil;

  // Racing line: aim at a point ahead, offset to this driver's line.
  const look = 60 + Math.abs(car.speed) * 0.42;
  let lat = d.line || 0;
  if (mistaken) lat = 48; // runs wide onto the grass
  // Sari dives inside when she is close behind another car.
  if (d.style === 'late-braker') {
    for (const other of world.cars) {
      if (other === car) continue;
      const gapS = other.progress - car.progress;
      if (gapS > 0 && gapS < 130) lat = -34;
    }
  }
  const aim = sampleAt(world.track, car.s + look);
  const tx = aim.x + -aim.ty * lat;
  const ty = aim.y + aim.tx * lat;
  const want = Math.atan2(ty - car.y, tx - car.x);
  const diff = angleDiff(want, car.angle);
  const steer = clamp(diff * 2.4, -1, 1);

  let throttle = 1;
  if (car.speed > target) throttle = 0;
  if (mistaken && car.speed > target * 0.55) throttle = -0.6;
  // A rival ahead is not a wall: lift a touch instead of ramming.
  for (const other of world.cars) {
    if (other === car) continue;
    const gapS = other.progress - car.progress;
    if (gapS > 0 && gapS < 46 && Math.abs(other.lateral - car.lateral) < 34) {
      if (car.speed > other.speed + 20) throttle = Math.min(throttle, 0.25);
    }
  }
  // Rivals use the boost pads too, on the lakeside straight.
  if (car.s > 0.26 * L && car.s < 0.34 * L && car.boostCharge > 0.9 && Math.abs(car.lateral) < 30) {
    car.boostTime = Math.max(car.boostTime, 1.0);
    car.boostCharge = 0;
  }
  return { steer, throttle };
}

// ---------------------------------------------------------------- the step

export function stepWorld(world, input, dt) {
  world.time += dt;
  if (world.flash > 0) world.flash = Math.max(0, world.flash - dt * 0.7);
  if (world.cheer > 0) world.cheer -= dt;
  for (const pad of world.boostPads) if (pad.lit > 0) pad.lit = Math.max(0, pad.lit - dt * 2);
  world.messages = world.messages.filter((m) => m.until > world.time);

  if (world.state === 'countdown') {
    world.countdown -= dt;
    if (world.countdown <= 0) {
      world.state = 'race';
      world.messages.push({ text: 'GO!', sub: 'Balapan dimulai — gas!', until: world.time + 1.4 });
    }
    return;
  }
  if (world.state !== 'race') return;

  world.raceTime += dt;

  // The player.
  const player = world.cars[0];
  if (!player.finished) {
    const control = { steer: (input.right ? 1 : 0) - (input.left ? 1 : 0), throttle: (input.up ? 1 : 0) - (input.down ? 1 : 0) };
    if (input.boostPressed && player.boostCharge >= 1 && player.boostTime <= 0) {
      player.boostTime = 1.6;
      player.boostCharge = 0;
      player.nitroUsed = true;
    }
    driveCar(world, player, dt, control);
  }

  // The rivals.
  for (let i = 1; i < world.cars.length; i++) {
    const car = world.cars[i];
    if (car.finished) continue;
    driveCar(world, car, dt, aiControl(world, car, dt));
  }

  collideCars(world);

  // Particles and skid marks age out.
  for (const p of world.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const s of world.skids) s.life -= dt;
  world.skids = world.skids.filter((s) => s.life > 0);

  // Camera follows the player, a little ahead of the car.
  const look = 90;
  const tx = player.x + Math.cos(player.angle) * look;
  const ty = player.y + Math.sin(player.angle) * look;
  world.camera.x += (tx - world.camera.x) * Math.min(1, dt * 4);
  world.camera.y += (ty - world.camera.y) * Math.min(1, dt * 4);

  // If everyone has finished, the results are already up.
  if (world.cars.every((c) => c.finished) && !world.results) {
    world.results = computeResults(world);
  }
}

// Dusk deepens with the player's lap: 0 at the green light, 1 at the finish.
export function duskT(world) {
  const player = world.cars[0];
  const lapFrac = clamp(player.lap + player.s / world.track.total, 0, LAPS);
  return clamp(lapFrac / LAPS, 0, 1);
}

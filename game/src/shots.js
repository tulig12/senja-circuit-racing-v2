// Screenshot presets: four frozen moments of the race, staged by driving
// the real simulation for a few seconds — never a mock render.
//   cover    the grid at dusk, four cars under the gantry, string lights on
//   hairpin  Rani drifting the mosque corner, Sari on her bumper
//   straight full speed down the lakeside straight, nitro lit
//   finish   crossing the gantry on the last lap, results on screen

import { startRace, stepWorld, sampleAt, computeResults } from './world.js';

// A scripted driver for the shot set-ups: full throttle, a set steering
// pattern, nitro when told.
function scriptedInput(steps) {
  let i = 0;
  return {
    get up() { return true; },
    get down() { return false; },
    get left() { return i < steps.length ? steps[i][0] < 0 : false; },
    get right() { return i < steps.length ? steps[i][0] > 0 : false; },
    get boostPressed() { return i < steps.length ? steps[i][1] : false; },
    tick() { i++; },
  };
}

// An input that actually drives: full throttle, steering at a point ahead
// on the racing line, so a staged car stays on the road.
function followInput(world, car) {
  return {
    get up() { return true; },
    get down() { return false; },
    get left() { return this._steer < -0.08; },
    get right() { return this._steer > 0.08; },
    get boostPressed() { return false; },
    _steer: 0,
    tick() {
      const look = 60 + Math.abs(car.speed) * 0.45;
      const aim = sampleAt(world.track, car.s + look);
      const want = Math.atan2(aim.y - car.y, aim.x - car.x);
      let d = want - car.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this._steer = Math.max(-1, Math.min(1, d * 2.4));
    },
  };
}

function runSteps(world, input, seconds, dt = 1 / 60) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    if (input && input.tick) input.tick();
    stepWorld(world, input, dt);
  }
}

// Put a car at an arc position with a speed, heading along the road.
function placeCar(world, car, s, speed, lateral = 0, lap = 1) {
  const p = sampleAt(world.track, s);
  car.s = s;
  car.trackIndex = p.index;
  car.x = p.x + -p.ty * lateral;
  car.y = p.y + p.tx * lateral;
  car.angle = p.angle;
  car.vx = Math.cos(p.angle) * speed;
  car.vy = Math.sin(p.angle) * speed;
  car.speed = speed;
  car.lateral = lateral;
  car.progress = lap * world.track.total + s;
  car.lap = lap;
  car.checkpoints = 0b111;
  car.lapStart = world.raceTime;
}

export function applyShot(world, name, seed = 7) {
  void seed;
  const L = world.track.total;
  if (name === 'cover') {
    // The grid, all three lights red, the lake glowing behind the gantry.
    startRace(world);
    world.state = 'countdown';
    world.countdown = 0.3;
    world.camera.x = world.cars[0].x + 220;
    world.camera.y = world.cars[0].y - 40;
    return;
  }
  if (name === 'hairpin') {
    // Lap 2, dusk turning purple. Rani is mid-drift through the mosque
    // corner — placed at the apex already sliding — with Sari diving
    // inside right behind her.
    startRace(world);
    world.state = 'race';
    world.raceTime = 35.8;
    world.time = 35.8;
    const player = world.cars[0];
    const apex = 0.665 * L;
    placeCar(world, player, apex, 380, 6, 1);
    player.bestLap = 21.4;
    // A drift angle: nose past the road's direction, tail out.
    player.angle += 0.38;
    // Skid marks curving into the apex, laid down by the slide itself.
    for (let k = 0; k < 14; k++) {
      const back = sampleAt(world.track, apex - 30 - k * 14);
      const px = -back.ty;
      const py = back.tx;
      const wob = Math.sin(k * 0.7) * 4;
      world.skids.push({
        x1: back.x + px * (10 + wob), y1: back.y + py * (10 + wob),
        x2: back.x + px * (10 + wob) - back.tx * 14, y2: back.y + py * (10 + wob) - back.ty * 14,
        life: 5,
      });
      world.skids.push({
        x1: back.x - px * (10 - wob), y1: back.y - py * (10 - wob),
        x2: back.x - px * (10 - wob) - back.tx * 14, y2: back.y - py * (10 - wob) - back.ty * 14,
        life: 5,
      });
    }
    const sari = world.cars[2];
    placeCar(world, sari, apex - 85, 395, -26, 1);
    sari.bestLap = 21.9;
    // Let the slide settle for half a second: left steer, full throttle.
    const input = scriptedInput(Array(30).fill([-1, false]));
    runSteps(world, input, 0.5);
    // Hold the camera on the corner, not on the car's nose.
    const corner = sampleAt(world.track, apex);
    world.camera.x = corner.x - 60;
    world.camera.y = corner.y - 40;
    return;
  }
  if (name === 'straight') {
    // Lap 2, lakeside straight, nitro burning, the lake on the left.
    startRace(world);
    world.state = 'race';
    world.raceTime = 22.6;
    world.time = 22.6;
    const player = world.cars[0];
    placeCar(world, player, 0.30 * L, 520, -8, 1);
    player.bestLap = 20.9;
    player.boostTime = 1.2;
    player.boostCharge = 0;
    runSteps(world, followInput(world, player), 0.6);
    // Camera biased west, toward the water, so road and lake share the frame.
    world.camera.x = player.x - 380;
    world.camera.y = player.y;
    return;
  }
  if (name === 'finish') {
    // The last lap, crossing the gantry in P1, results on screen.
    startRace(world);
    world.state = 'race';
    world.raceTime = 61.4;
    world.time = 61.4;
    const player = world.cars[0];
    placeCar(world, player, L - 60, 500, 0, 2);
    player.bestLap = 19.8;
    player.lastLap = 20.1;
    player.lapStart = 41.2;
    // Rivals a little behind, mid lap 3.
    const spots = [L - 260, L - 420, L - 640];
    for (let i = 1; i < 4; i++) {
      const car = world.cars[i];
      placeCar(world, car, spots[i - 1], 470, i % 2 ? -20 : 22, 2);
      car.bestLap = 20.4 + i * 0.3;
    }
    const input = scriptedInput(Array(30).fill([0, false]));
    runSteps(world, input, 0.5);
    // Everyone's race is done on this frame: the rivals cross just behind.
    const finishBase = world.raceTime;
    for (let i = 1; i < 4; i++) {
      const car = world.cars[i];
      car.finished = true;
      car.finishTime = finishBase + 2.4 + (i - 1) * 2.3;
    }
    world.results = computeResults(world);
    return;
  }
  // Unknown shot name: the title screen.
  world.state = 'title';
}

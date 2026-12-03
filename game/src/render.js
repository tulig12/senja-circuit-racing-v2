// Senja Circuit v2 — everything the eye sees, drawn on one canvas in a
// flat painterly style: dusk over the lake, the ribbon of road, four cars,
// and a HUD that stays off the road.

import {
  VIEW_W, VIEW_H, WORLD_W, WORLD_H, TRACK_HALF, LAPS, LAKE, MOSQUE,
  MARKET, PADDIES, PALMS, clamp, lerp, duskPalette,
} from './config.js';
import { formatTime, playerPosition, duskT, sampleAt } from './world.js';

const TAU = Math.PI * 2;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- the world

function drawGround(ctx, world, pal, cam) {
  // Grass, two tones so the paddies and the grove read as places.
  ctx.fillStyle = pal.grass;
  ctx.fillRect(cam.x - VIEW_W / 2 - 40, cam.y - VIEW_H / 2 - 40, VIEW_W + 80, VIEW_H + 80);
  ctx.fillStyle = pal.grassDark;
  for (const t of world.decor.grassTufts) {
    if (Math.abs(t.x - cam.x) > VIEW_W / 2 + 20 || Math.abs(t.y - cam.y) > VIEW_H / 2 + 20) continue;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, TAU);
    ctx.fill();
  }

  // Rice paddies: flooded stripes that catch the sunset.
  ctx.save();
  ctx.translate(PADDIES.x, PADDIES.y);
  ctx.fillStyle = pal.grassDark;
  ctx.fillRect(0, 0, PADDIES.w, PADDIES.h);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? pal.lake : pal.grass;
    ctx.globalAlpha = i % 2 ? 0.75 : 0.9;
    ctx.fillRect(6, 8 + i * 42, PADDIES.w - 12, 30);
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // The lake: dark glass with the last orange band on it. A shoreline rim
  // keeps the water from reading as a mound of dirt.
  ctx.strokeStyle = pal.grassDark;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx + 4, LAKE.ry + 4, 0, 0, TAU);
  ctx.stroke();
  const lg = ctx.createRadialGradient(LAKE.x, LAKE.y, 40, LAKE.x, LAKE.y, LAKE.rx);
  lg.addColorStop(0, pal.lake);
  lg.addColorStop(0.75, pal.lake);
  lg.addColorStop(1, pal.lakeDeep);
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, TAU);
  ctx.fill();
  // The sun's band across the water, and shimmer that moves with time.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, TAU);
  ctx.clip();
  const bandY = LAKE.y + (pal.sunY - 0.5) * LAKE.ry * 1.4;
  const band = ctx.createLinearGradient(0, bandY - 46, 0, bandY + 46);
  band.addColorStop(0, 'rgba(255,170,80,0)');
  band.addColorStop(0.5, `rgba(255,185,95,${0.95 - pal.t * 0.4})`);
  band.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = band;
  ctx.fillRect(LAKE.x - LAKE.rx, bandY - 46, LAKE.rx * 2, 92);
  ctx.strokeStyle = `rgba(255,220,150,${0.5 - pal.t * 0.25})`;
  ctx.lineWidth = 2;
  for (const s of world.decor.shimmer) {
    const wob = Math.sin(world.time * 1.4 + s.phase) * 4;
    ctx.beginPath();
    ctx.moveTo(s.x - s.len / 2, s.y + wob);
    ctx.lineTo(s.x + s.len / 2, s.y + wob);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTrack(ctx, world, pal) {
  const { samples } = world.track;
  const path = (offset) => {
    ctx.beginPath();
    for (let i = 0; i <= samples.length; i++) {
      const s = samples[i % samples.length];
      const x = s.x + -s.ty * offset;
      const y = s.y + s.tx * offset;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  // Kerbs on the tight corners: red and white dashes hugging the edge.
  ctx.lineWidth = 10;
  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    if (Math.abs(s.curve) < 0.0016) continue;
    const k = Math.floor(i / 2) % 2 === 0;
    ctx.strokeStyle = k ? '#e5e5e5' : '#d23b2e';
    ctx.beginPath();
    const a = samples[i];
    const b = samples[(i + 2) % samples.length];
    const side = s.curve > 0 ? 1 : -1; // kerb on the outside of the bend
    ctx.moveTo(a.x + -a.ty * TRACK_HALF * side, a.y + a.tx * TRACK_HALF * side);
    ctx.lineTo(b.x + -b.ty * TRACK_HALF * side, b.y + b.tx * TRACK_HALF * side);
    ctx.stroke();
  }

  // Asphalt.
  ctx.strokeStyle = pal.road;
  ctx.lineWidth = TRACK_HALF * 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  path(0);
  ctx.stroke();

  // Edge lines.
  ctx.strokeStyle = 'rgba(240,240,230,0.85)';
  ctx.lineWidth = 3;
  path(TRACK_HALF - 5);
  ctx.stroke();
  path(-TRACK_HALF + 5);
  ctx.stroke();

  // Centre dashes.
  ctx.strokeStyle = 'rgba(240,240,230,0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  path(0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Boost pads: glowing strips across the road.
  for (const pad of world.boostPads) {
    const p = sampleAt(world.track, pad.s);
    const glow = 0.55 + pad.lit * 0.45 + Math.sin(world.time * 5) * 0.12;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = `rgba(45,212,191,${glow})`;
    ctx.fillRect(-14, -TRACK_HALF + 4, 28, (TRACK_HALF - 4) * 2);
    ctx.fillStyle = `rgba(255,255,255,${glow * 0.8})`;
    ctx.fillRect(-4, -TRACK_HALF + 4, 8, (TRACK_HALF - 4) * 2);
    ctx.restore();
  }

  // Start/finish: checkers across the road, and the gantry over it.
  const start = sampleAt(world.track, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  for (let r = -2; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f5f5f0';
      ctx.fillRect(-10 + r * 5, -TRACK_HALF + c * (TRACK_HALF / 4), 5, TRACK_HALF / 4);
    }
  }
  ctx.restore();
  drawGantry(ctx, start, world, pal);
}

function drawGantry(ctx, start, world, pal) {
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  // Posts.
  ctx.fillStyle = '#2b2b33';
  ctx.fillRect(-6, -TRACK_HALF - 26, 12, 26);
  ctx.fillRect(-6, TRACK_HALF, 12, 26);
  // Checkered banner.
  for (let c = 0; c < 14; c++) {
    ctx.fillStyle = c % 2 === 0 ? '#111' : '#f5f5f0';
    ctx.fillRect(-8, -TRACK_HALF - 22 + c * ((TRACK_HALF + 22) * 2 / 14), 16, (TRACK_HALF + 22) * 2 / 14);
  }
  // Flags.
  const wave = Math.sin(world.time * 6) * 3;
  ctx.fillStyle = '#f7c948';
  ctx.beginPath();
  ctx.moveTo(8, -TRACK_HALF - 22);
  ctx.lineTo(30, -TRACK_HALF - 14 + wave);
  ctx.lineTo(8, -TRACK_HALF - 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(8, TRACK_HALF + 22);
  ctx.lineTo(30, TRACK_HALF + 14 - wave);
  ctx.lineTo(8, TRACK_HALF + 6);
  ctx.closePath();
  ctx.fill();
  // Finish flash.
  if (world.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${world.flash * 0.5})`;
    ctx.fillRect(-10, -TRACK_HALF - 26, 20, (TRACK_HALF + 26) * 2);
  }
  ctx.restore();
}

function drawScenery(ctx, world, pal) {
  // The mosque by the hairpin: a dome and a minaret, pale against the dusk.
  ctx.save();
  ctx.translate(MOSQUE.x, MOSQUE.y);
  ctx.fillStyle = '#e8dcc8';
  ctx.fillRect(-34, -6, 68, 34);
  ctx.beginPath();
  ctx.arc(0, -6, 26, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#3b82f6';
  ctx.fillRect(40, -58, 10, 86);
  ctx.beginPath();
  ctx.moveTo(40, -58);
  ctx.lineTo(45, -76);
  ctx.lineTo(50, -58);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `rgba(255,214,120,${0.35 + pal.lightGlow * 0.65})`;
  ctx.beginPath();
  ctx.arc(0, -32, 4, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Market stalls south of the start straight, awnings striped.
  for (const stall of world.decor.stalls) {
    ctx.save();
    ctx.translate(stall.x, stall.y);
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(-stall.w / 2, 0, stall.w, 26);
    ctx.fillStyle = stall.color;
    ctx.beginPath();
    ctx.moveTo(-stall.w / 2 - 6, 2);
    ctx.lineTo(stall.w / 2 + 6, 2);
    ctx.lineTo(stall.w / 2, -16);
    ctx.lineTo(-stall.w / 2, -16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = -2; i <= 2; i += 2) {
      ctx.fillRect((i * stall.w) / 6 - 6, -16, 12, 18);
    }
    ctx.restore();
  }

  // String lights over the market: poles, a sagging wire, warm bulbs.
  const glow = 0.25 + pal.lightGlow * 0.75;
  ctx.strokeStyle = 'rgba(40,30,25,0.8)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const x0 = MARKET.x0 + i * 140;
    const x1 = x0 + 140;
    ctx.beginPath();
    ctx.moveTo(x0, MARKET.y - 34);
    ctx.quadraticCurveTo((x0 + x1) / 2, MARKET.y - 6, x1, MARKET.y - 34);
    ctx.stroke();
    ctx.fillStyle = '#3a2c1e';
    ctx.fillRect(x0 - 2, MARKET.y - 40, 4, 40);
    for (let b = 0; b <= 6; b++) {
      const bx = x0 + (b / 6) * 140;
      const by = MARKET.y - 34 + Math.sin((b / 6) * Math.PI) * 26;
      ctx.fillStyle = `rgba(255,205,110,${glow})`;
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(255,205,110,${glow * 0.25})`;
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, TAU);
      ctx.fill();
    }
  }

  // Palms: a trunk leaning a little, five fronds.
  for (const palm of world.decor.palms) {
    ctx.save();
    ctx.translate(palm.x, palm.y);
    ctx.rotate(palm.lean);
    ctx.strokeStyle = '#5d4126';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -palm.r * 1.6);
    ctx.stroke();
    ctx.fillStyle = pal.t > 0.5 ? '#2c4a22' : '#4a8a34';
    for (let f = 0; f < 6; f++) {
      const a = (f / 6) * TAU + 0.3;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * palm.r * 0.8, -palm.r * 1.6 + Math.sin(a) * palm.r * 0.6, palm.r * 1.25, 6, a, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = pal.t > 0.5 ? '#3a5c2a' : '#5da03e';
    ctx.beginPath();
    ctx.arc(0, -palm.r * 1.6, palm.r * 0.55, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // The crowd: tiny figures behind the fence, densest by the market.
  for (const fan of world.decor.crowd) {
    const p = sampleAt(world.track, fan.s * world.track.total);
    const off = (TRACK_HALF + 34 + fan.jitter) * fan.side;
    const x = p.x + -p.ty * off;
    const y = p.y + p.tx * off;
    if (Math.abs(x - world.camera.x) > VIEW_W / 2 + 10 || Math.abs(y - world.camera.y) > VIEW_H / 2 + 10) continue;
    ctx.fillStyle = fan.hue;
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2b2118';
    ctx.beginPath();
    ctx.arc(x, y - 4.5, 2.2, 0, TAU);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- the cars

function drawCar(ctx, car, pal, world) {
  const d = car.driver;
  ctx.save();
  ctx.translate(car.x, car.y);
  // Shadow, long in the evening light.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(4 + pal.t * 10, 6 + pal.t * 8, 26, 15, 0, 0, TAU);
  ctx.fill();
  ctx.rotate(car.angle);
  // Headlight cones once dusk has deepened.
  if (pal.t > 0.5) {
    const cone = ctx.createLinearGradient(18, 0, 150, 0);
    cone.addColorStop(0, `rgba(255,240,180,${0.34 * pal.t})`);
    cone.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(16, -8);
    ctx.lineTo(150, -34);
    ctx.lineTo(150, 34);
    ctx.lineTo(16, 8);
    ctx.closePath();
    ctx.fill();
  }
  // Body.
  ctx.fillStyle = d.color;
  rr(ctx, -24, -13, 48, 26, 8);
  ctx.fill();
  ctx.strokeStyle = d.dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Nose stripe and roof.
  ctx.fillStyle = d.dark;
  ctx.fillRect(14, -13, 5, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  rr(ctx, -8, -9, 16, 18, 5);
  ctx.fill();
  // Number on the roof.
  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(d.number, 0, 0.5);
  // Windshield.
  ctx.fillStyle = 'rgba(20,30,50,0.75)';
  ctx.fillRect(8, -10, 6, 20);
  // Headlights and tail lights.
  ctx.fillStyle = pal.t > 0.4 ? '#fff6c8' : '#ffe98a';
  ctx.fillRect(22, -11, 3, 5);
  ctx.fillRect(22, 6, 3, 5);
  ctx.fillStyle = pal.t > 0.4 ? '#ff3b30' : '#b91c1c';
  ctx.fillRect(-25, -11, 3, 5);
  ctx.fillRect(-25, 6, 3, 5);
  if (pal.t > 0.5) {
    ctx.fillStyle = `rgba(255,60,50,${0.35 * pal.t})`;
    ctx.beginPath();
    ctx.arc(-26, 0, 10, 0, TAU);
    ctx.fill();
  }
  // Nitro flame.
  if (car.boostTime > 0) {
    const fl = 12 + Math.sin(world.time * 40) * 5;
    ctx.fillStyle = 'rgba(45,212,191,0.9)';
    ctx.beginPath();
    ctx.moveTo(-24, -7);
    ctx.lineTo(-24 - fl, 0);
    ctx.lineTo(-24, 7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- HUD

function drawMinimap(ctx, world) {
  const mw = 216;
  const mh = 150;
  const x0 = 18;
  const y0 = VIEW_H - mh - 16;
  const sx = mw / WORLD_W;
  const sy = mh / WORLD_H;
  ctx.save();
  ctx.fillStyle = 'rgba(10,10,18,0.62)';
  rr(ctx, x0, y0, mw, mh, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // The loop.
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 4;
  ctx.beginPath();
  const { samples } = world.track;
  for (let i = 0; i <= samples.length; i += 4) {
    const s = samples[i % samples.length];
    const px = x0 + s.x * sx;
    const py = y0 + s.y * sy;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  // Start tick.
  const st = sampleAt(world.track, 0);
  ctx.strokeStyle = '#f7c948';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0 + st.x * sx - 5, y0 + st.y * sy);
  ctx.lineTo(x0 + st.x * sx + 5, y0 + st.y * sy);
  ctx.stroke();
  // Dots.
  for (const car of world.cars) {
    ctx.fillStyle = car.driver.color;
    ctx.beginPath();
    ctx.arc(x0 + car.x * sx, y0 + car.y * sy, car.driver.style === 'player' ? 5 : 4, 0, TAU);
    ctx.fill();
    if (car.driver.style === 'player') {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSpeedo(ctx, world) {
  const player = world.cars[0];
  const kmh = Math.round(Math.abs(player.speed) * 0.62);
  const x0 = VIEW_W - 210;
  const y0 = VIEW_H - 118;
  ctx.save();
  ctx.fillStyle = 'rgba(10,10,18,0.62)';
  rr(ctx, x0, y0, 192, 100, 12);
  ctx.fill();
  // Needle gauge.
  const cx = x0 + 46;
  const cy = y0 + 56;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 32, Math.PI * 0.85, Math.PI * 2.15);
  ctx.stroke();
  const frac = clamp(kmh / 340, 0, 1);
  ctx.strokeStyle = player.boostTime > 0 ? '#2dd4bf' : '#f7c948';
  ctx.beginPath();
  ctx.arc(cx, cy, 32, Math.PI * 0.85, Math.PI * 0.85 + frac * Math.PI * 1.3);
  ctx.stroke();
  const na = Math.PI * 0.85 + frac * Math.PI * 1.3;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * 28, cy + Math.sin(na) * 28);
  ctx.stroke();
  // Big number.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(String(kmh), x0 + 92, y0 + 58);
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('km/h', x0 + 92, y0 + 78);
  // Nitro bar.
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  rr(ctx, x0 + 92, y0 + 86, 84, 7, 3);
  ctx.fill();
  ctx.fillStyle = player.boostCharge >= 1 ? '#2dd4bf' : '#f7c948';
  rr(ctx, x0 + 92, y0 + 86, 84 * player.boostCharge, 7, 3);
  ctx.fill();
  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('NITRO [SPACE]', x0 + 12, y0 + 14);
  ctx.restore();
}

function drawHud(ctx, world, pal) {
  const player = world.cars[0];
  const pos = playerPosition(world);
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  // Lap + position, top-left.
  ctx.fillStyle = 'rgba(10,10,18,0.62)';
  rr(ctx, 16, 14, 250, 84, 12);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap + 1, LAPS)}/${LAPS}`, 30, 50);
  ctx.fillStyle = pos === 1 ? '#f7c948' : '#fff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`P${pos}`, 196, 50);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(formatTime(world.raceTime), 30, 76);
  ctx.fillText(player.bestLap ? `Best ${formatTime(player.bestLap)}` : 'Best --:--.---', 130, 76);

  // Last-lap flash / messages, centre.
  for (const m of world.messages) {
    const age = m.until - world.time;
    const alpha = clamp(age / 0.5, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 52px sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(m.text, VIEW_W / 2, 150);
    ctx.shadowBlur = 0;
    if (m.sub) {
      ctx.font = 'bold 20px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(m.sub, VIEW_W / 2, 182);
    }
    ctx.globalAlpha = 1;
  }

  // Countdown lights, top centre.
  if (world.state === 'countdown') {
    const lit = world.countdown > 2.4 ? 0 : world.countdown > 1.4 ? 1 : world.countdown > 0.4 ? 2 : 3;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < lit ? '#ff3b30' : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(VIEW_W / 2 - 56 + i * 56, 84, 22, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  drawMinimap(ctx, world);
  drawSpeedo(ctx, world);
  ctx.restore();
}

// ---------------------------------------------------------------- screens

function drawTitle(ctx, world, pal) {
  ctx.save();
  ctx.fillStyle = 'rgba(12,8,28,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 84px sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 18;
  ctx.fillText('SENJA CIRCUIT', VIEW_W / 2, 250);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff';
  ctx.font = 'italic 26px sans-serif';
  ctx.fillText('Balapan senja di tepi danau', VIEW_W / 2, 296);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText('↑ / W gas   ↓ / S rem   ← → / A D belok   SPACE / klik nitro', VIEW_W / 2, 380);
  ctx.fillText('Lewati strip hijau untuk boost gratis — jangan potong lewat rumput!', VIEW_W / 2, 412);
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#2dd4bf';
  ctx.fillText('Kamu Rani, si Kancil Kuning #7 — lawan Bimo, Sari dan Pak Darto, 3 lap.', VIEW_W / 2, 452);
  const blink = 0.6 + 0.4 * Math.sin(world.time * 4);
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('Tekan ENTER atau klik untuk balapan', VIEW_W / 2, 530);
  ctx.globalAlpha = 1;
  ctx.font = '15px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('P jeda   ·   M bisu', VIEW_W / 2, 580);
  ctx.restore();
}

function drawResults(ctx, world) {
  const res = world.results || [];
  const player = res.find((r) => r.player);
  ctx.save();
  ctx.fillStyle = 'rgba(12,8,28,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(player && player.place === 1 ? 'MENANG!' : 'FINISH!', VIEW_W / 2, 150);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`Total ${formatTime(world.raceTime)}    ·    Lap terbaik ${formatTime(world.cars[0].bestLap)}`, VIEW_W / 2, 200);
  // Standings.
  let y = 268;
  ctx.font = 'bold 26px sans-serif';
  for (const r of res) {
    ctx.textAlign = 'left';
    ctx.fillStyle = r.color;
    ctx.fillText(`P${r.place}`, VIEW_W / 2 - 260, y);
    ctx.fillStyle = '#fff';
    ctx.fillText(r.name + (r.player ? '  (kamu)' : ''), VIEW_W / 2 - 200, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(r.time ? formatTime(r.time) : 'belum finis', VIEW_W / 2 + 260, y);
    y += 44;
  }
  const blink = 0.6 + 0.4 * Math.sin(world.time * 4);
  ctx.globalAlpha = blink;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Tekan R atau klik untuk balapan lagi', VIEW_W / 2, y + 30);
  ctx.restore();
}

function drawPaused(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(12,8,28,0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 56px sans-serif';
  ctx.fillText('JEDA', VIEW_W / 2, VIEW_H / 2);
  ctx.font = '20px sans-serif';
  ctx.fillText('Tekan P untuk lanjut', VIEW_W / 2, VIEW_H / 2 + 44);
  ctx.restore();
}

// ---------------------------------------------------------------- the frame

export function renderFrame(ctx, world, opts = {}) {
  const pal = duskPalette(duskT(world));
  const cam = world.camera;

  ctx.save();
  // World space.
  ctx.translate(VIEW_W / 2 - cam.x, VIEW_H / 2 - cam.y);
  drawGround(ctx, world, pal, cam);
  // Skid marks fade under the asphalt's edge.
  ctx.strokeStyle = 'rgba(20,16,12,0.5)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const s of world.skids) {
    ctx.globalAlpha = clamp(s.life / 5, 0, 1) * 0.6;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  drawTrack(ctx, world, pal);
  drawScenery(ctx, world, pal);
  // Smoke and sparks.
  for (const p of world.particles) {
    const a = clamp(p.life / p.max, 0, 1);
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(220,220,220,${a * 0.5})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, TAU);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(45,212,191,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, TAU);
      ctx.fill();
    }
  }
  // Cars, slowest first so the leader draws on top.
  const order = [...world.cars].sort((a, b) => a.progress - b.progress);
  for (const car of order) drawCar(ctx, car, pal, world);
  ctx.restore();

  // Dusk vignette: the evening closes in as the laps go by.
  const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vg.addColorStop(0, 'rgba(20,10,40,0)');
  vg.addColorStop(1, `rgba(20,10,40,${0.12 + pal.t * 0.3})`);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Speed lines at the screen edge while boosting.
  const player = world.cars[0];
  if (player.boostTime > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const y = ((i * 97 + world.time * 900) % (VIEW_H + 80)) - 40;
      ctx.beginPath();
      ctx.moveTo(6, y);
      ctx.lineTo(6 + 46, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(VIEW_W - 6, y + 40);
      ctx.lineTo(VIEW_W - 52, y + 40);
      ctx.stroke();
    }
  }

  if (world.state === 'title') drawTitle(ctx, world, pal);
  else if (world.state === 'finished') drawResults(ctx, world);
  else drawHud(ctx, world, pal);
  if (opts.paused) drawPaused(ctx);
}

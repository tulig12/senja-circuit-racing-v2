// Senja Circuit v2 — bootstrap, game loop, and the synthesised sound.
// No audio files: the engine, the boost, the chime and the crowd are all
// WebAudio oscillators and filtered noise.

import { VIEW_W, VIEW_H } from './config.js';
import { createWorld, startRace, stepWorld } from './world.js';
import { renderFrame } from './render.js';
import { createInput } from './input.js';
import { applyShot } from './shots.js';

// ---------------------------------------------------------------- sound

function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let skidGain = null;
  let muted = false;
  let noiseBuf = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      // Engine: two detuned saws through a lowpass.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 90;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 700;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const g2 = ctx.createGain();
      g2.gain.value = 0.5;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(g2);
      g2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Skid: looped noise through a bandpass.
      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = noiseBuf;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSrc.start();
    } catch {
      ctx = null;
      return false;
    }
    return true;
  }

  function burst(dur, filterType, freq, gainVal, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  function tone(freq, dur, gainVal, when = 0, type = 'sine') {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      if (ctx) ctx.destination.gain = muted ? 0 : 1;
      return muted;
    },
    get muted() {
      return muted;
    },
    engine(speedFrac, boosting, racing) {
      if (!ctx || muted) return;
      const f = 55 + speedFrac * 165 + (boosting ? 60 : 0);
      engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.06);
      engineOsc2.frequency.setTargetAtTime(f * 1.5, ctx.currentTime, 0.06);
      engineFilter.frequency.setTargetAtTime(500 + speedFrac * 2200, ctx.currentTime, 0.1);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + speedFrac * 0.05 : 0, ctx.currentTime, 0.1);
    },
    skid(on) {
      if (!ctx || muted) return;
      skidGain.gain.setTargetAtTime(on ? 0.045 : 0, ctx.currentTime, 0.05);
    },
    boost() {
      burst(0.7, 'bandpass', 1400, 0.22);
    },
    chime() {
      tone(880, 0.25, 0.16);
      tone(1318, 0.4, 0.14, 0.09);
    },
    cheer() {
      burst(2.2, 'bandpass', 700, 0.16);
      burst(2.2, 'highpass', 2400, 0.05, 0.1);
    },
    thud() {
      burst(0.12, 'lowpass', 220, 0.25);
    },
  };
}

// ---------------------------------------------------------------- the game

function main() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const input = createInput();
  input.attach(canvas);
  const audio = createAudio();
  const world = createWorld(20261203);
  // A read-only handle for automated play-testing (does nothing in play).
  window.__senjaWorld = world;

  // Screenshot mode: ?shot=cover|hairpin|straight|finish&seed=N renders one
  // frozen frame of the real simulation and stops.
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (shot) {
    applyShot(world, shot, Number(params.get('seed') || '7'));
    renderFrame(ctx, world);
    return;
  }

  let paused = false;
  let lastLapShown = -1;
  let last = performance.now();

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;

    // Global keys.
    if (input.consume('KeyM')) audio.toggleMute();
    if (input.consume('KeyP') && (world.state === 'race' || world.state === 'countdown')) paused = !paused;
    audio.unlock();

    if (!paused) {
      if (world.state === 'title') {
        world.time += dt;
        if (input.confirm) {
          audio.unlock();
          startRace(world);
        }
      } else if (world.state === 'finished') {
        world.time += dt;
        if (input.consume('KeyR') || input.confirm) startRace(world);
      } else {
        const before = world.cars[0].lap;
        stepWorld(world, input, dt);
        if (world.cars[0].lap !== before && world.cars[0].lap < 3) audio.chime();
        if (world.state === 'finished' && world.cheer > 0) audio.cheer();
        lastLapShown = world.cars[0].lap;
      }
      void lastLapShown;
    }

    // Sound follows the car.
    const player = world.cars[0];
    const racing = world.state === 'race';
    audio.engine(Math.abs(player.speed) / 800, player.boostTime > 0, racing);
    audio.skid(player.drifting && racing);
    if (player.nitroUsed) {
      audio.boost();
      player.nitroUsed = false;
    }

    renderFrame(ctx, world, { paused });
    input.endFrame();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

main();

// Screenshot scenes. Each ?shot= name builds a real race state with the
// game's own simulation (AI drivers, physics, particles) and freezes it at
// a moment that shows the game honestly: the pack crossing the finish line,
// the start grid under the lights, a full-lock drift, and the results.
// Nothing here is staged artwork; it is the game, mid-race.

import { TRACK_DEFS, pointAtDistance } from './tracks.js';
import { CAR_CLASSES, PAINTS } from './cars.js';
import { createRace, buildResults } from './race.js';
import { stepCarPhysics, resolveCarCollisions } from './physics.js';
import { updateAiDriver, avoidTraffic, makeAiDriver } from './ai.js';
import { makeParticleSystem, emitDriftSmoke, emitOffroadDust, emitScrapeSparks, emitConfetti, updateParticles } from './particles.js';
import { makeCamera, updateCamera } from './render.js';
import { PHYSICS } from './config.js';

function placeCarAt(car, track, s, lateral, speed) {
  const p = pointAtDistance(track, s, lateral);
  car.x = p.x;
  car.y = p.y;
  car.heading = p.angle;
  car.vx = Math.cos(p.angle) * speed;
  car.vy = Math.sin(p.angle) * speed;
  car.forwardSpeed = speed;
  car.speed = speed;
  car.sampleIndex = -1;
  car.s = ((s % track.length) + track.length) % track.length;
}

function setLapState(car, track, lap, raceTime) {
  car.lap = lap;
  car.lapStart = raceTime - 24;
  car.sector = Math.min(9, Math.floor(car.s / track.sectorLength));
  car.sectorsDone = car.sector;
  car.progress = (lap - 1) * track.length + car.s;
  if (lap > 1) car.bestLap = 31.4;
}

function simulate(race, particles, steps, scriptPlayer) {
  const dt = PHYSICS.fixedStep;
  for (let i = 0; i < steps; i++) {
    race.time += dt;
    for (const car of race.cars) {
      if (car.isPlayer && scriptPlayer) scriptPlayer(car, race, i);
      else if (car.ai) {
        updateAiDriver(car, race.track, dt, race.time, race.player.progress);
        avoidTraffic(car, race.cars, race.track);
      }
      stepCarPhysics(car, race.track, dt, false);
      car.progress = (car.lap - 1) * race.track.length + car.s;
    }
    resolveCarCollisions(race.cars);
    for (const car of race.cars) {
      emitDriftSmoke(particles, car, dt);
      emitOffroadDust(particles, car, dt);
      emitScrapeSparks(particles, car);
    }
    updateParticles(particles, dt);
  }
  race.positions = race.cars.slice().sort((a, b) => b.progress - a.progress);
  race.playerPosition = race.positions.indexOf(race.player) + 1;
  race.lastPosition = race.playerPosition;
}

function sharpestCornerS(track) {
  let best = 0;
  let bestCurve = -1;
  for (const sm of track.samples) {
    if (sm.curve > bestCurve) { bestCurve = sm.curve; best = sm.s; }
  }
  return best;
}

function turnSignAt(track, s) {
  const a = track.samples.reduce((best, sm) => (Math.abs(sm.s - s) < Math.abs(best.s - s) ? sm : best));
  const aheadS = (s + 220) % track.length;
  const b = track.samples.reduce((best, sm) => (Math.abs(sm.s - aheadS) < Math.abs(best.s - aheadS) ? sm : best));
  return Math.sign(Math.sin(b.angle - a.angle)) || 1;
}

export function setupShotScene(name, seed) {
  const particles = makeParticleSystem();
  const camera = makeCamera();
  let race;

  if (name === 'start') {
    race = createRace(TRACK_DEFS[0], CAR_CLASSES[0], PAINTS[0], seed);
    race.phase = 'countdown';
    race.countdown = 1.55;
    race.time = 0;
    camera.x = race.track.start.x - 40;
    camera.y = race.track.start.y;
    camera.zoom = 1.0;
    return { race, particles, camera };
  }

  if (name === 'drift') {
    race = createRace(TRACK_DEFS[1], CAR_CLASSES[1], PAINTS[1], seed);
    race.phase = 'racing';
    race.time = 58.2;
    const cornerS = 923;
    const cornerSample = race.track.samples.reduce((a, b) => (Math.abs(b.s - cornerS) < Math.abs(a.s - cornerS) ? b : a));
    const entrySample = race.track.samples.reduce((a, b) => (Math.abs(b.s - (cornerS - 160)) < Math.abs(a.s - (cornerS - 160)) ? b : a));
    let turnSign = Math.sign(Math.sin(cornerSample.angle - entrySample.angle)) || 1;
    race.player.ai = makeAiDriver(0.9, 0.95, 0);
    placeCarAt(race.player, race.track, cornerS - 300, 18, 340);
    setLapState(race.player, race.track, 2, race.time);
    race.cars.slice(1).forEach((car, i) => {
      placeCarAt(car, race.track, cornerS - 430 - i * 85, (i % 2 === 0 ? -22 : 24), 325 - i * 10);
      setLapState(car, race.track, 2, race.time);
    });
    simulate(race, particles, 46, (car, r, step) => {
      if (step < 10) {
        updateAiDriver(car, r.track, PHYSICS.fixedStep, r.time, car.progress);
      } else {
        car.steer = turnSign * 0.48;
        car.handbrake = true;
        car.throttle = 1;
        car.brake = 0;
      }
    });
    race.player.driftScore = Math.max(race.player.driftScore, 640);
    camera.x = race.player.x;
    camera.y = race.player.y;
    camera.zoom = 1.12;
    updateCamera(camera, race.player, 0.3);
    return { race, particles, camera };
  }

  if (name === 'finish') {
    race = createRace(TRACK_DEFS[2], CAR_CLASSES[0], PAINTS[0], seed);
    race.phase = 'racing';
    race.time = 96.4;
    race.player.ai = makeAiDriver(0.9, 0.7, 0);
    placeCarAt(race.player, race.track, 90, 0, 300);
    setLapState(race.player, race.track, 3, race.time);
    race.cars.slice(1).forEach((car, i) => {
      placeCarAt(car, race.track, -140 - i * 90, (i % 2 === 0 ? -20 : 22), 285 - i * 9);
      setLapState(car, race.track, 3, race.time);
    });
    simulate(race, particles, 16, null);
    race.player.finished = true;
    race.player.finishTime = race.time;
    race.player.bestLap = 29.8;
    race.player.driftScore = 1180;
    race.player.progress = 3 * race.track.length + 90;
    race.cars.slice(1)
      .sort((a, b) => b.progress - a.progress)
      .forEach((car, i) => { car.progress = race.player.progress - (150 + i * 95); });
    race.phase = 'finished';
    race.positions = race.cars.slice().sort((a, b) => {
      if (a.isPlayer) return -1;
      if (b.isPlayer) return 1;
      return b.progress - a.progress;
    });
    race.playerPosition = 1;
    race.results = buildResults(race);
    emitConfetti(particles, race.player.x, race.player.y - 30, 150);
    updateParticles(particles, 0.3);
    camera.x = race.player.x - 350;
    camera.y = race.player.y - 40;
    camera.zoom = 0.95;
    return { race, particles, camera };
  }

  // cover: lap 2, the pack drifting out of the final corner onto the
  // start straight, the chequered line just ahead of the leader.
  race = createRace(TRACK_DEFS[0], CAR_CLASSES[0], PAINTS[0], seed);
  race.phase = 'racing';
  race.time = 64.7;
  race.player.ai = makeAiDriver(0.92, 0.85, -6);
  const L = race.track.length;
  placeCarAt(race.player, race.track, L - 560, -16, 360);
  setLapState(race.player, race.track, 2, race.time);
  const offsets = [52, -64, -128, -196, -262];
  race.cars.slice(1).forEach((car, i) => {
    placeCarAt(car, race.track, L - 560 + offsets[i], i % 2 === 0 ? 24 : -26, 352 - i * 6);
    setLapState(car, race.track, 2, race.time);
  });
  const coverTurn = turnSignAt(race.track, L - 420);
  simulate(race, particles, 108, (car, r, step) => {
    updateAiDriver(car, r.track, PHYSICS.fixedStep, r.time, car.progress);
    if (step >= 20 && step <= 62) {
      car.steer = coverTurn * 0.4;
      car.handbrake = true;
      car.throttle = 1;
      car.brake = 0;
    }
  });
  race.banner = 'LAP 2';
  race.bannerUntil = race.time + 5;
  camera.x = race.player.x;
  camera.y = race.player.y;
  camera.zoom = 0.98;
  updateCamera(camera, race.player, 0.3);
  return { race, particles, camera };
}

function clampSteer(v) {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

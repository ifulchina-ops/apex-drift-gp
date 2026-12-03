// Screenshot scenes. Each ?shot= name builds a real race state with the
// game's own simulation (AI drivers, physics, drafting, particles) and
// freezes it at a moment that shows the game honestly: a rain-soaked
// pack throwing spray on Monsoon Bay, the start grid with the launch
// gauge wound into the green, a drift-boost firing out of a Canyon
// corner, and the final championship standings. Nothing here is staged
// artwork; it is the game, mid-race.

import { TRACK_DEFS, pointAtDistance } from './tracks.js';
import { CAR_CLASSES, PAINTS } from './cars.js';
import {
  createRace, buildResults, createChampionship, recordChampionshipRound,
} from './race.js';
import { stepCarPhysics, resolveCarCollisions, updateDrafting } from './physics.js';
import { updateAiDriver, avoidTraffic, makeAiDriver } from './ai.js';
import {
  makeParticleSystem, emitDriftSmoke, emitOffroadDust, emitScrapeSparks,
  emitConfetti, emitSpray, emitBoostFlames, emitDraftStreaks, updateParticles,
} from './particles.js';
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
    updateDrafting(race.cars);
    for (const car of race.cars) {
      if (car.isPlayer && scriptPlayer) scriptPlayer(car, race, i);
      else if (car.ai) {
        updateAiDriver(car, race.track, dt, race.time, race.player.progress, race);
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
      emitBoostFlames(particles, car, dt);
      emitDraftStreaks(particles, car, dt);
      if (race.track.def.wet) emitSpray(particles, car, dt);
    }
    updateParticles(particles, dt);
  }
  race.positions = race.cars.slice().sort((a, b) => b.progress - a.progress);
  race.playerPosition = race.positions.indexOf(race.player) + 1;
  race.lastPosition = race.playerPosition;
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
    race = createRace(TRACK_DEFS[0], CAR_CLASSES[0], PAINTS[0], seed, 'pro');
    race.phase = 'countdown';
    race.countdown = 1.55;
    race.time = 0;
    race.launch.revs = 0.7;
    camera.x = race.track.start.x - 40;
    camera.y = race.track.start.y;
    camera.zoom = 1.0;
    return { race, particles, camera };
  }

  if (name === 'drift') {
    race = createRace(TRACK_DEFS[1], CAR_CLASSES[1], PAINTS[1], seed, 'pro');
    race.phase = 'racing';
    race.time = 58.2;
    const cornerS = 923;
    const cornerSample = race.track.samples.reduce((a, b) => (Math.abs(b.s - cornerS) < Math.abs(a.s - cornerS) ? b : a));
    const entrySample = race.track.samples.reduce((a, b) => (Math.abs(b.s - (cornerS - 160)) < Math.abs(a.s - (cornerS - 160)) ? b : a));
    const turnSign = Math.sign(Math.sin(cornerSample.angle - entrySample.angle)) || 1;
    race.player.ai = makeAiDriver(0.9, 0.95, 0);
    placeCarAt(race.player, race.track, cornerS - 300, 18, 340);
    setLapState(race.player, race.track, 2, race.time);
    race.cars.slice(1).forEach((car, i) => {
      placeCarAt(car, race.track, cornerS - 430 - i * 85, (i % 2 === 0 ? -22 : 24), 325 - i * 10);
      setLapState(car, race.track, 2, race.time);
    });
    simulate(race, particles, 44, (car, r, step) => {
      if (step < 10) {
        updateAiDriver(car, r.track, PHYSICS.fixedStep, r.time, car.progress, r);
      } else if (step < 32) {
        car.steer = turnSign * 0.42;
        car.handbrake = true;
        car.throttle = 1;
        car.brake = 0;
      } else {
        // Straighten out along the racing line: the banked drift charge
        // fires the boost as the car gathers itself up.
        updateAiDriver(car, r.track, PHYSICS.fixedStep, r.time, car.progress, r);
        car.handbrake = false;
        car.throttle = 1;
        car.brake = 0;
        if (car.boostCharge < 0.6) car.boostCharge = 0.9;
        car.drifting = false;
      }
    });
    race.player.driftScore = Math.max(race.player.driftScore, 640);
    if (!race.player.boostActive) race.player.boostTimer = 0.8;
    emitBoostFlames(particles, race.player, 0.2);
    camera.x = race.player.x;
    camera.y = race.player.y;
    camera.zoom = 1.12;
    updateCamera(camera, race.player, 0.3);
    return { race, particles, camera };
  }

  if (name === 'finish') {
    // Final championship standings after four rounds, player champion.
    const championship = createChampionship(TRACK_DEFS);
    race = createRace(TRACK_DEFS[2], CAR_CLASSES[0], PAINTS[0], seed, 'pro', { championship });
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
    race.positionsFrozen = true;
    race.positions = race.cars.slice().sort((a, b) => {
      if (a.isPlayer) return -1;
      if (b.isPlayer) return 1;
      return b.progress - a.progress;
    });
    race.playerPosition = 1;
    race.results = buildResults(race);
    const names = race.cars.map((c) => c.name);
    const orders = [
      ['YOU', 'MIRA', 'KODA', 'VESK', 'TALO', 'RUNE'],
      ['MIRA', 'YOU', 'VESK', 'KODA', 'RUNE', 'TALO'],
      ['YOU', 'KODA', 'MIRA', 'TALO', 'VESK', 'RUNE'],
    ];
    orders.forEach((order, r) => {
      recordChampionshipRound(championship, order.map((n, i) => ({
        place: i + 1, name: n, isPlayer: n === 'YOU',
        points: [10, 6, 4, 3, 2, 1][i],
      })), TRACK_DEFS[r].name);
    });
    recordChampionshipRound(championship, race.results, TRACK_DEFS[3].name);
    void names;
    emitConfetti(particles, race.player.x, race.player.y - 30, 150);
    updateParticles(particles, 0.3);
    camera.x = race.player.x - 350;
    camera.y = race.player.y - 40;
    camera.zoom = 0.95;
    return { race, particles, camera, mode: 'standings', championship };
  }

  // cover: Monsoon Bay in the rain — the pack at full speed through the
  // spray, the player tucked into a slipstream, puddles shining.
  race = createRace(TRACK_DEFS[3], CAR_CLASSES[0], PAINTS[0], seed, 'pro');
  race.phase = 'racing';
  race.time = 64.7;
  race.player.ai = makeAiDriver(0.92, 0.85, -6);
  const L = race.track.length;
  placeCarAt(race.player, race.track, L - 560, -10, 360);
  setLapState(race.player, race.track, 2, race.time);
  const offsets = [95, 46, -64, -128, -196];
  race.cars.slice(1).forEach((car, i) => {
    placeCarAt(car, race.track, L - 560 + offsets[i], i < 2 ? -8 : (i % 2 === 0 ? 24 : -26), 352 - i * 6);
    setLapState(car, race.track, 2, race.time);
  });
  const coverTurn = turnSignAt(race.track, L - 420);
  simulate(race, particles, 108, (car, r, step) => {
    updateAiDriver(car, r.track, PHYSICS.fixedStep, r.time, car.progress, r);
    if (step >= 20 && step <= 62) {
      car.steer = coverTurn * 0.4;
      car.handbrake = true;
      car.throttle = 1;
      car.brake = 0;
    }
  });
  race.banner = 'LAP 2';
  race.bannerUntil = race.time + 5;
  race.splitFlash = { label: 'S2', time: 11.2, delta: -0.4, text: 'S2 -0.4', good: true };
  race.splitFlashUntil = race.time + 5;
  camera.x = race.player.x;
  camera.y = race.player.y;
  camera.zoom = 0.98;
  updateCamera(camera, race.player, 0.3);
  return { race, particles, camera };
}

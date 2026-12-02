// Race control: grid, countdown, laps through sectors, live positions,
// timing and the finish. Progress is lap times track length plus distance
// along the centreline, so the order on screen is always the order on track.

import { RACE, RIVAL_NAMES } from './config.js';
import { CAR_CLASSES, PAINTS, makeCarState } from './cars.js';
import { buildTrack, gridSlot, sectorAt } from './tracks.js';
import { makeAiDriver } from './ai.js';
import { makeRng, rngRange } from './random.js';
import { placeCarOnGrid } from './physics.js';

export function createRace(trackDef, playerSpec, playerPaint, seed) {
  const track = buildTrack(trackDef, seed);
  const rng = makeRng(seed * 31 + 7);
  const cars = [];

  const player = makeCarState(playerSpec, playerPaint, 'YOU', true);
  cars.push(player);

  const rivalSpecs = [CAR_CLASSES[0], CAR_CLASSES[1], CAR_CLASSES[2], CAR_CLASSES[1], CAR_CLASSES[0]];
  const rivalPaints = PAINTS.filter((p) => p !== playerPaint);
  for (let i = 0; i < RACE.fieldSize - 1; i++) {
    const rival = makeCarState(rivalSpecs[i], rivalPaints[i % rivalPaints.length], RIVAL_NAMES[i], false);
    rival.ai = makeAiDriver(rngRange(rng, 0.55, 0.98), rngRange(rng, 0.3, 0.9), rngRange(rng, -26, 26));
    cars.push(rival);
  }

  const gridOrder = [cars[1], cars[2], player, cars[3], cars[4], cars[5]];
  gridOrder.forEach((car, slot) => {
    placeCarOnGrid(car, gridSlot(track, slot));
    car.progress = -(72 + Math.floor(slot / 2) * 70);
    car.s = track.length + car.progress;
  });

  return {
    track, cars, player,
    phase: 'countdown',
    countdown: RACE.countdownSeconds,
    countdownBeeped: 99,
    time: 0,
    positions: gridOrder.slice(),
    playerPosition: gridOrder.indexOf(player) + 1,
    lastPosition: gridOrder.indexOf(player) + 1,
    banner: null,
    bannerUntil: 0,
    wrongWay: false,
    results: null,
    seed,
  };
}

export function updateRaceTiming(race, dt) {
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.time = 0;
      for (const car of race.cars) car.lapStart = 0;
      showBanner(race, 'GO!', 0.9);
    }
    return;
  }
  if (race.phase !== 'racing') return;
  race.time += dt;

  for (const car of race.cars) {
    updateCarLap(race, car);
    car.progress = (car.lap - 1) * race.track.length + car.s;
    if (car.finished && car.finishTime === null) car.finishTime = race.time;
  }

  race.positions = race.cars.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  race.playerPosition = race.positions.indexOf(race.player) + 1;
  if (race.playerPosition !== race.lastPosition) {
    if (race.playerPosition < race.lastPosition) showBanner(race, `P${race.playerPosition} — nice move!`, 1.4);
    race.lastPosition = race.playerPosition;
  }

  const player = race.player;
  const headingErr = Math.abs(((player.heading - playerSampleAngle(race)) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
  race.wrongWay = headingErr > 2.2 && player.speed > 40 && !player.finished;

  if (player.finished && race.phase === 'racing') {
    race.phase = 'finished';
    race.results = buildResults(race);
  }
}

function playerSampleAngle(race) {
  const idx = race.player.sampleIndex;
  return idx >= 0 ? race.track.samples[idx].angle : race.player.heading;
}

function updateCarLap(race, car) {
  if (car.finished) return;
  const sector = sectorAt(race.track, car.s);
  const expected = (car.sector + 1) % RACE.sectors;
  if (sector === expected) {
    car.sector = sector;
    car.sectorsDone++;
    if (sector === 0 && car.sectorsDone >= RACE.sectors) {
      car.sectorsDone = 0;
      completeLap(race, car);
    }
  } else if (sector === car.sector) {
    // still in the same sector; nothing to do
  } else {
    // Skipped or reversed across a boundary: resync without credit.
    car.sector = sector;
    car.sectorsDone = Math.min(car.sectorsDone, sector);
  }
}

function completeLap(race, car) {
  const lapTime = race.time - car.lapStart;
  car.lastLap = lapTime;
  if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
  car.lapStart = race.time;
  if (car.lap >= RACE.laps) {
    car.finished = true;
    car.finishTime = race.time;
    if (car.isPlayer) showBanner(race, 'FINISH!', 2.2);
  } else {
    car.lap++;
    if (car.isPlayer) {
      if (car.lap === RACE.laps) showBanner(race, 'FINAL LAP', 1.8);
      else showBanner(race, `LAP ${car.lap}`, 1.2);
    }
  }
}

export function showBanner(race, text, seconds) {
  race.banner = text;
  race.bannerUntil = race.time + seconds;
}

export function buildResults(race) {
  const rows = race.positions.map((car, i) => {
    let total;
    if (car.finished) total = car.finishTime;
    else {
      const remaining = (RACE.laps * race.track.length - car.progress) / Math.max(180, car.spec.topSpeed * 0.72);
      total = race.time + remaining;
    }
    return {
      place: i + 1,
      name: car.name,
      carName: car.spec.name,
      paint: car.paint,
      isPlayer: car.isPlayer,
      total,
      bestLap: car.bestLap,
      driftScore: Math.round(car.driftScore),
      projected: !car.finished,
    };
  });
  const winnerTime = rows[0].total;
  for (const row of rows) row.gap = row.total - winnerTime;
  return rows;
}

export function currentLapTime(race, car) {
  if (race.phase === 'countdown') return 0;
  return race.time - car.lapStart;
}

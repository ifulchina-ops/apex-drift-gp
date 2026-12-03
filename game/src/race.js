// Race control: grid, launch-controlled countdown, laps through sectors,
// three timing splits per lap with live deltas, positions, gaps to the
// cars ahead and behind, a recorded ghost of the player's best lap, and
// the finish — which now keeps timing every rival to the line instead of
// projecting their times. Progress is lap times track length plus
// distance along the centreline, so the order on screen is the order on
// track. Championship helpers turn a set of round results into standings.

import { RACE, RIVAL_NAMES, DIFFICULTIES, CHAMPIONSHIP_POINTS, formatDelta } from './config.js';
import { CAR_CLASSES, PAINTS, makeCarState } from './cars.js';
import { buildTrack, gridSlot, sectorAt } from './tracks.js';
import { makeAiDriver } from './ai.js';
import { makeRng, rngRange, clamp } from './random.js';
import { placeCarOnGrid } from './physics.js';

export const keepsTimingAfterPlayerFinish = true;

export function difficultyById(id) {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1];
}

export function createRace(trackDef, playerSpec, playerPaint, seed, difficultyId = 'pro', options = {}) {
  const track = buildTrack(trackDef, seed);
  const rng = makeRng(seed * 31 + 7);
  const difficulty = difficultyById(difficultyId);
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
    difficulty,
    championship: options.championship ?? null,
    launch: { revs: 0, judged: false, verdict: null },
    splitFlash: null,
    splitFlashUntil: 0,
    gapAhead: null,
    gapBehind: null,
    ghost: options.ghost ?? null,
    ghostRecording: [],
    ghostRecordTimer: 0,
    ghostLap: [],
    finishedAt: null,
    positionsFrozen: false,
  };
}

export function updateRaceTiming(race, dt) {
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.time = 0;
      for (const car of race.cars) {
        car.lapStart = 0;
        car.splitStart = 0;
        car.splitIndex = 0;
        car.splitTimes = [];
      }
      judgeLaunch(race);
      showBanner(race, race.launch.verdict === 'perfect' ? 'PERFECT START!' : 'GO!', 0.9);
    }
    return;
  }
  if (race.phase !== 'racing' && race.phase !== 'finished') return;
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
  if (race.phase === 'racing' && race.playerPosition !== race.lastPosition) {
    if (race.playerPosition < race.lastPosition) showBanner(race, `P${race.playerPosition} — nice move!`, 1.4);
    race.lastPosition = race.playerPosition;
  }

  updateGaps(race);
  updateSplits(race);
  recordGhost(race, dt);

  const player = race.player;
  const headingErr = Math.abs(((player.heading - playerSampleAngle(race)) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
  race.wrongWay = headingErr > 2.2 && player.speed > 40 && !player.finished;

  if (player.finished && race.phase === 'racing') {
    race.phase = 'finished';
    race.finishedAt = race.time;
    race.results = buildResults(race);
  }
  if (race.phase === 'finished') {
    // Keep timing the rest of the field to the line; refresh the table
    // as each rival crosses, and stop after a grace period.
    race.results = buildResults(race);
    const allDone = race.cars.every((c) => c.finished);
    if (allDone || race.time - race.finishedAt > RACE.finishGraceSeconds) {
      race.positionsFrozen = true;
    }
  }
}

// Launch control: holding the throttle through the countdown winds the
// revs up. In the green band at lights-out the car launches with a boost;
// pinned flat it wheelspins and bogs down; idle is a plain start.
export function updateLaunch(race, throttle, dt) {
  if (race.phase !== 'countdown') return;
  const launch = race.launch;
  if (throttle > 0) launch.revs = clamp(launch.revs + dt * 0.9, 0, 1);
  else launch.revs = clamp(launch.revs - dt * 1.6, 0, 1);
}

function judgeLaunch(race) {
  const launch = race.launch;
  launch.judged = true;
  if (launch.revs >= 0.55 && launch.revs <= 0.85) {
    launch.verdict = 'perfect';
    race.player.boostTimer = 1.1;
  } else if (launch.revs > 0.85) {
    launch.verdict = 'wheelspin';
    race.player.boostTimer = 0;
    race.player.vx *= 0.4;
    race.player.vy *= 0.4;
  } else {
    launch.verdict = 'plain';
  }
}

function updateGaps(race) {
  const idx = race.positions.indexOf(race.player);
  const toSeconds = (a, b) => Math.abs(a.progress - b.progress) / Math.max(200, ((a.speed + b.speed) / 2) || 260);
  race.gapAhead = idx > 0 ? toSeconds(race.positions[idx - 1], race.player) : null;
  race.gapBehind = idx < race.positions.length - 1 ? toSeconds(race.player, race.positions[idx + 1]) : null;
}

function updateSplits(race) {
  const player = race.player;
  if (player.finished || race.phase !== 'racing') return;
  const frac = ((player.s % race.track.length) + race.track.length) % race.track.length / race.track.length;
  const splitNow = Math.min(RACE.splitSectors - 1, Math.floor(frac * RACE.splitSectors));
  if (splitNow !== player.splitIndex) {
    const splitTime = race.time - player.splitStart;
    const doneIndex = player.splitIndex;
    player.splitTimes[doneIndex] = splitTime;
    const best = player.bestSplits[doneIndex];
    const delta = best === null ? null : splitTime - best;
    race.splitFlash = {
      label: `S${doneIndex + 1}`,
      time: splitTime,
      delta,
      text: delta === null ? `S${doneIndex + 1} ${splitTime.toFixed(1)}` : `S${doneIndex + 1} ${formatDelta(delta)}`,
      good: delta !== null && delta < 0,
    };
    race.splitFlashUntil = race.time + 2.4;
    player.splitStart = race.time;
    player.splitIndex = splitNow;
  }
}

function recordGhost(race, dt) {
  const player = race.player;
  if (race.phase !== 'racing' || player.finished) return;
  race.ghostRecordTimer += dt;
  if (race.ghostRecordTimer < 0.1) return;
  race.ghostRecordTimer = 0;
  race.ghostRecording.push({
    t: +(race.time - player.lapStart).toFixed(2),
    x: Math.round(player.x), y: Math.round(player.y),
    h: +player.heading.toFixed(3),
  });
  if (race.ghostRecording.length > 1200) race.ghostRecording.shift();
}

export function ghostPositionAt(race) {
  const ghost = race.ghost;
  if (!ghost || !ghost.frames || ghost.frames.length < 2 || race.phase !== 'racing') return null;
  const t = race.time - race.player.lapStart;
  const frames = ghost.frames;
  if (t > frames[frames.length - 1].t) return null;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (frames[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  const a = frames[lo];
  const b = frames[Math.min(frames.length - 1, lo + 1)];
  const span = Math.max(0.001, b.t - a.t);
  const f = clamp((t - a.t) / span, 0, 1);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, heading: a.h + (b.h - a.h) * f };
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
  const isBest = car.bestLap === null || lapTime < car.bestLap;
  if (isBest) {
    car.bestLap = lapTime;
    for (let i = 0; i < RACE.splitSectors; i++) {
      if (car.splitTimes[i] !== undefined) car.bestSplits[i] = car.splitTimes[i];
    }
    if (car.isPlayer && race.ghostRecording.length > 20) {
      race.ghostLap = race.ghostRecording.slice();
      race.ghost = { trackId: race.track.def.id, lapTime, frames: race.ghostLap };
    }
  }
  if (car.isPlayer) {
    race.ghostRecording = [];
    car.splitTimes = [];
    car.splitIndex = 0;
    car.splitStart = race.time;
    if (isBest && car.lap > 1) showBanner(race, `BEST LAP ${lapTime.toFixed(1)}`, 1.6);
  }
  car.lapStart = race.time;
  if (car.lap >= RACE.laps) {
    car.finished = true;
    car.finishTime = race.time;
    if (car.isPlayer) showBanner(race, 'FINISH!', 2.2);
  } else {
    car.lap++;
    if (car.isPlayer) {
      if (car.lap === RACE.laps) showBanner(race, 'FINAL LAP', 1.8);
      else if (!isBest) showBanner(race, `LAP ${car.lap}`, 1.2);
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
      points: CHAMPIONSHIP_POINTS[i] ?? 0,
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

// --- Championship: a series across every circuit, points per round.

export function createChampionship(trackDefs) {
  return {
    rounds: trackDefs.map((d) => d.id),
    roundIndex: 0,
    standings: new Map(),
    roundResults: [],
    complete: false,
  };
}

export function recordChampionshipRound(championship, results, trackName) {
  championship.roundResults.push({ trackName, results });
  for (const row of results) {
    const entry = championship.standings.get(row.name) ?? { name: row.name, points: 0, wins: 0, podiums: 0, isPlayer: row.isPlayer };
    entry.points += row.points;
    if (row.place === 1) entry.wins++;
    if (row.place <= 3) entry.podiums++;
    championship.standings.set(row.name, entry);
  }
  championship.roundIndex++;
  championship.complete = championship.roundIndex >= championship.rounds.length;
  return championship;
}

export function championshipTable(championship) {
  return [...championship.standings.values()].sort((a, b) =>
    b.points - a.points || b.wins - a.wins || b.podiums - a.podiums);
}

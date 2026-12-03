// Rival drivers. Each AI follows the racing line with a personal lane
// bias, brakes early for curvature it can see coming, and keeps the field
// close with a rubber band toward the player whose strength the chosen
// difficulty sets. On top of that line-following, rivals now race each
// other: they pick an overtaking lane and commit to it, sit in a
// slipstream to build a pass, defend the inside once when a car looms
// behind, brake later in the dry and earlier in the wet — and sometimes
// simply get a corner wrong, run wide, and have to gather it back up.

import { clamp, angleWrap } from './random.js';
import { racingPointAt, curvatureAhead } from './tracks.js';
import { DIFFICULTIES, WET } from './config.js';

export function makeAiDriver(skill, aggression, laneBias) {
  return {
    skill, aggression, laneBias,
    wobblePhase: skill * 17.3,
    targetSpeed: 0,
    overtakeLane: 0, overtakeTimer: 0, overtakeTarget: null,
    defendTimer: 0, defendCooldown: 0,
    mistakeTimer: 0, mistakeCooldown: 4 + skill * 6,
    mistakeSteer: 0,
    rngState: (Math.floor(skill * 1e6) + Math.floor(aggression * 1e4) + 977) >>> 0 || 1,
  };
}

function aiRandom(ai) {
  ai.rngState ^= ai.rngState << 13;
  ai.rngState ^= ai.rngState >>> 17;
  ai.rngState ^= ai.rngState << 5;
  ai.rngState >>>= 0;
  return ai.rngState / 4294967296;
}

function difficultyOf(race) {
  if (race && race.difficulty) return race.difficulty;
  return DIFFICULTIES[1];
}

export function updateAiDriver(car, track, dt, raceTime, playerProgress, race) {
  const ai = car.ai;
  if (!ai) return;
  const spec = car.spec;
  const diff = difficultyOf(race);
  const wet = Boolean(track.def.wet);

  const gap = playerProgress - car.progress;
  const band = clamp(gap / 2600, diff.bandDown, diff.bandUp);
  const pace = (0.9 + ai.skill * 0.13) * diff.aiPace * (1 + band);

  const look = 90 + car.speed * 0.55;
  const curve = curvatureAhead(track, car.s + 30, look + 160);
  const wetFactor = wet ? WET.aiCornerFactor : 1;
  const cornerSpeed = spec.topSpeed * clamp(1.12 - curve * 1.55, 0.3, 1) * wetFactor * diff.cornerFactor;
  ai.targetSpeed = Math.min(spec.topSpeed * pace, cornerSpeed * (0.92 + ai.skill * 0.14));

  // --- mistakes: now and then a rival brakes a beat late or turns in
  // greedy, runs wide, and loses a chunk of time recovering.
  ai.mistakeCooldown -= dt;
  if (ai.mistakeTimer > 0) {
    ai.mistakeTimer -= dt;
    ai.targetSpeed *= 1.12;
  } else if (ai.mistakeCooldown <= 0 && car.speed > 260 && curve > 0.34) {
    const chance = diff.mistakeRate * (1.15 - ai.skill) * (wet ? 1.5 : 1);
    if (aiRandom(ai) < chance) {
      ai.mistakeTimer = 0.7 + aiRandom(ai) * 0.6;
      ai.mistakeSteer = (aiRandom(ai) < 0.5 ? -1 : 1) * 0.35;
      ai.mistakeCooldown = 7 + aiRandom(ai) * 10;
    } else {
      ai.mistakeCooldown = 1.5 + aiRandom(ai) * 2;
    }
  }

  // --- traffic decisions: overtake, defend, draft.
  let laneOffset = ai.laneBias + Math.sin(raceTime * 0.35 + ai.wobblePhase) * 9;
  if (race && race.cars) {
    laneOffset = trafficLane(car, race, dt, laneOffset, diff);
  }

  const target = racingPointAt(track, car.s + look, laneOffset);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  const err = angleWrap(want - car.heading);
  car.steer = clamp(err * 2.4, -1, 1);
  if (ai.mistakeTimer > 0) car.steer = clamp(car.steer + ai.mistakeSteer, -1, 1);

  // In a slipstream, hold full throttle a touch longer: the tow is the pass.
  if (car.drafting && car.draftStrength > 0.3) {
    ai.targetSpeed = Math.min(spec.topSpeed * 1.08, ai.targetSpeed + 34);
  }

  const speedErr = ai.targetSpeed - car.forwardSpeed;
  if (speedErr > 6) {
    car.throttle = clamp(speedErr / 90, 0.25, 1);
    car.brake = 0;
  } else if (speedErr < -14) {
    car.throttle = 0;
    car.brake = clamp(-speedErr / 130, 0.2, 1);
  } else {
    car.throttle = 0.55;
    car.brake = 0;
  }

  const brave = ai.aggression * diff.aggressionScale > 0.5;
  const showman = ai.aggression * diff.aggressionScale > 0.78;
  // Drift the tight ones: full steering demand into a hard corner means
  // the handbrake comes on, and the slide is held while it builds so
  // boost charge banks for the exit straight. The most aggressive
  // rivals throw the car in earlier and sideways for the spectacle.
  const hardCorner = curve > 0.44 && car.speed > (showman ? 195 : 240);
  car.handbrake = hardCorner && brave && (Math.abs(car.steer) > 0.55 || Math.abs(err) > 0.3 || (car.handbrake && car.slipAngle > 0.2 && curve > 0.34));

  if (car.offroad) {
    car.throttle = Math.max(car.throttle, 0.8);
    car.brake = 0;
    car.handbrake = false;
  }
}

// Chooses the lateral offset the car aims for this step: the racing line
// by default, a committed overtaking lane beside a slower car ahead, or
// one defensive move toward the inside when a rival is close behind.
function trafficLane(car, race, dt, baseLane, diff) {
  const ai = car.ai;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const halfLane = race.track.def.width * 0.34;

  ai.defendCooldown = Math.max(0, ai.defendCooldown - dt);
  ai.overtakeTimer = Math.max(0, ai.overtakeTimer - dt);
  ai.defendTimer = Math.max(0, ai.defendTimer - dt);

  let aheadCar = null;
  let aheadDist = Infinity;
  let behindCar = null;
  let behindDist = Infinity;
  for (const other of race.cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * fx + dy * fy;
    const side = -dx * fy + dy * fx;
    if (ahead > 10 && ahead < 170 && Math.abs(side) < 46 && ahead < aheadDist) {
      aheadCar = other; aheadDist = ahead;
    }
    if (ahead < -10 && ahead > -120 && Math.abs(side) < 40 && -ahead < behindDist) {
      behindCar = other; behindDist = -ahead;
    }
  }

  // Commit to a pass: pick the side with room and hold it until clear.
  if (aheadCar && car.speed > aheadCar.speed - 12) {
    if (ai.overtakeTimer <= 0 || ai.overtakeTarget !== aheadCar) {
      const side = -((aheadCar.x - car.x) * fy) + (aheadCar.y - car.y) * fx;
      const roomRight = side <= 0;
      const brave = ai.aggression * diff.aggressionScale;
      if (aheadDist < 70 + brave * 70) {
        ai.overtakeLane = clamp((roomRight ? 1 : -1) * halfLane * 0.9, -halfLane, halfLane);
        ai.overtakeTimer = 2.2;
        ai.overtakeTarget = aheadCar;
      }
    }
  }
  if (ai.overtakeTimer > 0 && ai.overtakeTarget) {
    const t = ai.overtakeTarget;
    const stillAhead = (t.x - car.x) * fx + (t.y - car.y) * fy > -30;
    if (stillAhead) return ai.overtakeLane;
    ai.overtakeTimer = 0;
    ai.overtakeTarget = null;
  }

  // One defensive move: cover the inside when a rival is in the mirrors.
  if (behindCar && behindDist < 78 && ai.defendCooldown <= 0 && ai.defendTimer <= 0) {
    ai.defendTimer = 1.1;
    ai.defendCooldown = 6;
  }
  if (ai.defendTimer > 0) {
    const inside = baseLane >= 0 ? halfLane * 0.55 : -halfLane * 0.55;
    return inside;
  }

  return baseLane;
}

export function avoidTraffic(car, cars, track) {
  if (!car.ai) return;
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.heading) + dy * Math.sin(car.heading);
    if (ahead < 8 || ahead > 84) continue;
    const side = -dx * Math.sin(car.heading) + dy * Math.cos(car.heading);
    if (Math.abs(side) > 30) continue;
    car.steer = clamp(car.steer + (side > 0 ? -0.5 : 0.5), -1, 1);
    if (ahead < 44 && !(car.ai && car.ai.overtakeTimer > 0)) car.throttle = Math.min(car.throttle, 0.35);
  }
  void track;
}

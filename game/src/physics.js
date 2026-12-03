// Arcade car physics: one fixed-step integrator for the player and every
// rival. Velocity is split into forward and lateral parts; grip eats the
// lateral part, the handbrake lets it live, and that gap is the drift.
// Steering is smoothed through a rack rate so binary keys still turn the
// car progressively, wet tarmac and standing water cut grip and braking,
// a slipstream behind another car sheds drag, and a long held drift
// charges a short boost that fires as the car straightens. Off-road drag,
// barrier scrapes and car-to-car bumps feed the renderer and the sound
// engine through flags on the car state.

import { PHYSICS, DRIFT, DRAFT, WET } from './config.js';
import { clamp, angleWrap } from './random.js';
import { nearestSample, inPuddle } from './tracks.js';

export function placeCarOnGrid(car, slot) {
  car.x = slot.x;
  car.y = slot.y;
  car.heading = slot.angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.forwardSpeed = 0;
  car.steerActual = 0;
  car.boostCharge = 0;
  car.boostTimer = 0;
  car.boostActive = false;
  car.drafting = false;
  car.sampleIndex = -1;
}

// Slipstream: a car tucked behind another inside a narrow cone sheds drag
// and gains a little top speed, so a tow down the straight is a real way
// past. Strength fades with distance and lateral offset.
export function updateDrafting(cars) {
  for (const car of cars) {
    car.drafting = false;
    car.draftStrength = 0;
    car.draftTarget = null;
    if (car.speed < DRAFT.minSpeed || car.finished) continue;
    const fx = Math.cos(car.heading);
    const fy = Math.sin(car.heading);
    let best = 0;
    let bestTarget = null;
    for (const other of cars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const ahead = dx * fx + dy * fy;
      if (ahead < 24 || ahead > DRAFT.range) continue;
      const lateral = Math.abs(-dx * fy + dy * fx);
      if (lateral > DRAFT.lateralMax) continue;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const cos = ahead / Math.max(1, dist);
      if (cos < DRAFT.coneCos) continue;
      const strength = (1 - ahead / DRAFT.range) * (1 - lateral / DRAFT.lateralMax) * cos;
      if (strength > best) { best = strength; bestTarget = other; }
    }
    if (bestTarget && best > 0.12) {
      car.drafting = true;
      car.draftStrength = clamp(best, 0, 1);
      car.draftTarget = bestTarget;
    }
  }
}

export function stepCarPhysics(car, track, dt, locked) {
  const spec = car.spec;
  const wet = Boolean(track.def.wet);

  const near = nearestSample(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  car.s = near.s;
  car.lateral = near.lateral;
  const halfWidth = track.def.width / 2;
  car.offroad = Math.abs(near.lateral) > halfWidth;
  car.inPuddle = wet && !car.offroad && inPuddle(track, car.x, car.y);

  if (!locked) {
    // Steering rack: the wheel chases the driver's target at a finite
    // rate, faster back to centre than out to lock, so taps make small
    // corrections and held keys wind on smoothly instead of snapping.
    const steerTarget = clamp(car.steer, -1, 1);
    const returning = Math.abs(steerTarget) < Math.abs(car.steerActual);
    const rate = returning ? PHYSICS.steerReturn : PHYSICS.steerResponse;
    const maxStep = rate * dt;
    car.steerActual += clamp(steerTarget - car.steerActual, -maxStep, maxStep);

    const speedNow = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
    const speedFactor = clamp(Math.abs(speedNow) / 140, 0, 1);
    const yawBoost = car.handbrake ? 1.38 : 1;
    const wetYaw = wet ? 0.94 : 1;
    const turn = car.steerActual * spec.steerRate * yawBoost * wetYaw * speedFactor * (speedNow < 0 ? -1 : 1);
    car.heading += turn * dt;
  } else {
    car.steerActual = 0;
  }

  // Decompose velocity in the (possibly just-turned) heading basis. Steering
  // creates a lateral component; grip eats it. That gap is the drift: with
  // the handbrake down, grip drops and the car slides at an angle.
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = -fy;
  const ry = fx;
  let forward = car.vx * fx + car.vy * fy;
  let lateral = car.vx * rx + car.vy * ry;

  const draft = car.drafting && !locked ? car.draftStrength : 0;
  car.boostActive = car.boostTimer > 0 && !locked;
  if (car.boostTimer > 0) car.boostTimer -= dt;

  if (!locked) {
    if (car.throttle > 0) {
      let topNow = spec.topSpeed;
      if (car.offroad) topNow *= PHYSICS.offroadTopSpeedFactor;
      else {
        topNow *= 1 + (DRAFT.topSpeedFactor - 1) * draft;
        if (car.boostActive) topNow *= DRIFT.boostTopSpeedFactor;
      }
      const headroom = clamp(1 - Math.max(0, forward) / topNow, 0, 1);
      const wetAccel = wet && !car.offroad ? WET.accelFactor : 1;
      forward += spec.accel * wetAccel * car.throttle * (0.35 + 0.65 * headroom) * dt;
      forward += DRAFT.accelBonus * draft * car.throttle * dt;
      if (car.boostActive) forward += DRIFT.boostAccel * dt;
    }
    if (car.brake > 0) {
      const brakeNow = spec.brake * (wet && !car.offroad ? WET.brakeFactor : 1);
      if (forward > 8) forward -= brakeNow * car.brake * dt;
      else forward = Math.max(forward - 130 * car.brake * dt, -95);
    }
    car.braking = car.brake > 0.1 && forward > 30;
  } else {
    car.braking = false;
  }

  let gripNow = car.handbrake && !locked ? spec.driftGrip : spec.grip;
  if (wet && !car.offroad) gripNow *= WET.gripFactor;
  if (car.inPuddle) gripNow *= WET.puddleGripFactor;
  lateral *= Math.exp(-gripNow * dt);
  if (car.handbrake && !locked) forward *= Math.exp(-0.55 * dt);

  const baseDrag = car.offroad ? PHYSICS.offroadDrag : 0.12;
  const drag = baseDrag * (1 - (1 - DRAFT.dragKeep) * draft);
  forward *= Math.exp(-drag * dt * clamp(Math.abs(forward) / 300, 0.25, 1));

  car.vx = fx * forward + rx * lateral;
  car.vy = fy * forward + ry * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  car.forwardSpeed = forward;
  car.speed = Math.sqrt(car.vx * car.vx + car.vy * car.vy);
  car.slip = Math.abs(lateral);
  car.slipAngle = Math.atan2(Math.abs(lateral), Math.max(1, Math.abs(forward)));
  const wasDrifting = car.drifting;
  car.drifting = car.slipAngle > 0.42 && car.speed > DRIFT.minSpeedForDrift;
  // Boost charge banks during any committed slide: a full drift, or a
  // handbrake slide already building slip. It fires when the slide ends
  // and the car straightens with speed still on.
  const sliding = !locked && car.speed > 170 && car.slipAngle > 0.28 && (car.drifting || car.handbrake);
  if (car.drifting && !locked) {
    car.driftChain += dt;
    car.driftScore += DRIFT.scorePerSecond * dt * (1 + Math.min(2, car.driftChain * 0.25));
  } else {
    car.driftChain = Math.max(0, car.driftChain - dt * 2);
  }
  if (sliding) {
    car.boostCharge = clamp(car.boostCharge + DRIFT.boostChargeRate * dt * (0.7 + car.slipAngle), 0, 1);
  } else if (!locked && car.boostCharge >= DRIFT.boostMinCharge && car.forwardSpeed > 120 && car.slipAngle < 0.3 && !car.handbrake) {
    car.boostTimer = DRIFT.boostSeconds * (0.5 + car.boostCharge * 0.8);
    car.boostCharge = 0;
  } else if (!car.drifting && car.slipAngle < 0.15) {
    // Charge only bleeds away once the car is fully settled; while it is
    // still gathering itself up the banked boost stays ready to fire.
    car.boostCharge = Math.max(0, car.boostCharge - dt * 0.12);
  }
  void wasDrifting;

  car.scraping = false;
  const after = nearestSample(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = after.index;
  car.s = after.s;
  car.lateral = after.lateral;
  const limit = halfWidth + PHYSICS.barrierMargin;
  if (Math.abs(after.lateral) > limit) {
    const sm = after.sample;
    const nx = -Math.sin(sm.angle);
    const ny = Math.cos(sm.angle);
    const sign = after.lateral > 0 ? 1 : -1;
    car.x = sm.x + nx * sign * limit;
    car.y = sm.y + ny * sign * limit;
    const vn = car.vx * nx + car.vy * ny;
    if (vn * sign > 0) {
      car.vx -= nx * vn * 1.25;
      car.vy -= ny * vn * 1.25;
      // A real impact scrubs speed once; sliding along the barrier after
      // that only costs a little friction, so a scrape is survivable.
      if (vn * sign > 46) {
        car.vx *= PHYSICS.scrapeSpeedKeep;
        car.vy *= PHYSICS.scrapeSpeedKeep;
      } else {
        const friction = Math.exp(-1.1 * dt);
        car.vx *= friction;
        car.vy *= friction;
      }
    }
    car.heading += angleWrap(sm.angle - car.heading) * 0.22;
    car.scraping = car.speed > 60;
    car.driftChain = 0;
    car.boostCharge = 0;
  }
  return car;
}

export function resolveCarCollisions(cars) {
  const minDist = PHYSICS.carRadius * 2;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 === 0 || d2 >= minDist * minDist) continue;
      const d = Math.sqrt(d2);
      const push = ((minDist - d) / d) * PHYSICS.collisionPush;
      a.x -= dx * push * 0.5;
      a.y -= dy * push * 0.5;
      b.x += dx * push * 0.5;
      b.y += dy * push * 0.5;
      const rel = (b.vx - a.vx) * (dx / d) + (b.vy - a.vy) * (dy / d);
      if (rel < 0) {
        const impulse = -rel * 0.42;
        a.vx -= (dx / d) * impulse;
        a.vy -= (dy / d) * impulse;
        b.vx += (dx / d) * impulse;
        b.vy += (dy / d) * impulse;
        a.bumped = true;
        b.bumped = true;
      }
    }
  }
}

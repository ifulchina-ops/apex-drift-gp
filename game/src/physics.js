// Arcade car physics: one fixed-step integrator for the player and every
// rival. Velocity is split into forward and lateral parts; grip eats the
// lateral part, the handbrake lets it live, and that gap is the drift.
// Off-road drag, barrier scrapes and car-to-car bumps all feed the renderer
// and the sound engine through flags on the car state.

import { PHYSICS, DRIFT } from './config.js';
import { clamp, angleWrap } from './random.js';
import { nearestSample } from './tracks.js';

export function placeCarOnGrid(car, slot) {
  car.x = slot.x;
  car.y = slot.y;
  car.heading = slot.angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.forwardSpeed = 0;
  car.sampleIndex = -1;
}

export function stepCarPhysics(car, track, dt, locked) {
  const spec = car.spec;

  const near = nearestSample(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  car.s = near.s;
  car.lateral = near.lateral;
  const halfWidth = track.def.width / 2;
  car.offroad = Math.abs(near.lateral) > halfWidth;

  if (!locked) {
    const steerTarget = clamp(car.steer, -1, 1);
    const speedNow = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
    const speedFactor = clamp(Math.abs(speedNow) / 140, 0, 1);
    const yawBoost = car.handbrake ? 1.38 : 1;
    const turn = steerTarget * spec.steerRate * yawBoost * speedFactor * (speedNow < 0 ? -1 : 1);
    car.heading += turn * dt;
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

  if (!locked) {
    if (car.throttle > 0) {
      const topNow = car.offroad ? spec.topSpeed * PHYSICS.offroadTopSpeedFactor : spec.topSpeed;
      const headroom = clamp(1 - Math.max(0, forward) / topNow, 0, 1);
      forward += spec.accel * car.throttle * (0.35 + 0.65 * headroom) * dt;
    }
    if (car.brake > 0) {
      if (forward > 8) forward -= spec.brake * car.brake * dt;
      else forward = Math.max(forward - 130 * car.brake * dt, -95);
    }
    car.braking = car.brake > 0.1 && forward > 30;
  } else {
    car.braking = false;
  }

  const gripNow = car.handbrake && !locked ? spec.driftGrip : spec.grip;
  lateral *= Math.exp(-gripNow * dt);
  if (car.handbrake && !locked) forward *= Math.exp(-0.55 * dt);

  const drag = car.offroad ? PHYSICS.offroadDrag : 0.12;
  forward *= Math.exp(-drag * dt * clamp(Math.abs(forward) / 300, 0.25, 1));

  car.vx = fx * forward + rx * lateral;
  car.vy = fy * forward + ry * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  car.forwardSpeed = forward;
  car.speed = Math.sqrt(car.vx * car.vx + car.vy * car.vy);
  car.slip = Math.abs(lateral);
  car.slipAngle = Math.atan2(Math.abs(lateral), Math.max(1, Math.abs(forward)));
  car.drifting = car.slipAngle > 0.42 && car.speed > DRIFT.minSpeedForDrift;
  if (car.drifting && !locked) {
    car.driftChain += dt;
    car.driftScore += DRIFT.scorePerSecond * dt * (1 + Math.min(2, car.driftChain * 0.25));
  } else {
    car.driftChain = Math.max(0, car.driftChain - dt * 2);
  }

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

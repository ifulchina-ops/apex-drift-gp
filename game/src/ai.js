// Rival drivers. Each AI follows the racing line with a personal lane bias,
// brakes early for curvature it can see coming, and keeps the field close
// with a gentle rubber band toward the player: corners reward braking, and
// nobody disappears into the distance for a whole race.

import { clamp, angleWrap } from './random.js';
import { racingPointAt, curvatureAhead } from './tracks.js';

export function makeAiDriver(skill, aggression, laneBias) {
  return { skill, aggression, laneBias, wobblePhase: skill * 17.3, targetSpeed: 0 };
}

export function updateAiDriver(car, track, dt, raceTime, playerProgress) {
  const ai = car.ai;
  if (!ai) return;
  const spec = car.spec;

  const gap = playerProgress - car.progress;
  const band = clamp(gap / 2600, -0.045, 0.055);
  const pace = (0.9 + ai.skill * 0.13) * (1 + band);

  const look = 90 + car.speed * 0.55;
  const curve = curvatureAhead(track, car.s + 30, look + 160);
  const cornerSpeed = spec.topSpeed * clamp(1.12 - curve * 1.55, 0.3, 1);
  ai.targetSpeed = Math.min(spec.topSpeed * pace, cornerSpeed * (0.92 + ai.skill * 0.14));

  const wobble = Math.sin(raceTime * 0.35 + ai.wobblePhase) * 9;
  const target = racingPointAt(track, car.s + look, ai.laneBias + wobble);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  const err = angleWrap(want - car.heading);
  car.steer = clamp(err * 2.4, -1, 1);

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

  const hardCorner = curve > 0.5 && car.speed > 240;
  car.handbrake = hardCorner && ai.aggression > 0.55 && Math.abs(err) > 0.35;

  if (car.offroad) {
    car.throttle = Math.max(car.throttle, 0.8);
    car.brake = 0;
    car.handbrake = false;
  }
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
    if (ahead < 44) car.throttle = Math.min(car.throttle, 0.35);
  }
  void track;
}

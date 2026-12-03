// Track definitions and circuit geometry. Each circuit is a closed
// Catmull-Rom spline through hand-placed control points; buildTrack samples
// it into a centreline with tangents and curvature, precomputes the racing
// line offsets and scatters seeded trackside dressing. The physics, the AI
// and the renderer all read the same samples, so what you see is what you drive.

import { WORLD, RACE } from './config.js';
import { makeRng, rngRange, rngInt, clamp, angleWrap, distance } from './random.js';

export const TRACK_DEFS = [
  {
    id: 'harbor',
    name: 'Harbor Loop',
    blurb: 'Coastal sweepers and one tight harbour hairpin. Brake late, drift out.',
    width: 154,
    theme: {
      ground: '#3f7d4e', groundAlt: '#478a57', runoff: '#c9b489', asphalt: '#3a3f47',
      asphaltAlt: '#424852', curbA: '#e8e8e8', curbB: '#d8402e', line: '#f5f7fa',
      water: '#2e7fb8', decor: 'palm', night: false,
    },
    points: [
      [520, 1420], [1050, 1480], [1580, 1440], [2030, 1220], [2190, 880],
      [2040, 560], [1720, 430], [1460, 610], [1120, 470], [720, 520],
      [430, 820], [420, 1160],
    ],
  },
  {
    id: 'canyon',
    name: 'Canyon Run',
    blurb: 'Narrow red-rock switchbacks. The gravel punishes greed; patience wins.',
    width: 132,
    theme: {
      ground: '#b07a45', groundAlt: '#bd874f', runoff: '#8a5a33', asphalt: '#4a4038',
      asphaltAlt: '#54483e', curbA: '#f0e2c8', curbB: '#b5502a', line: '#f7ecd4',
      water: '#7a4a28', decor: 'rock', night: false,
    },
    points: [
      [480, 1380], [980, 1460], [1400, 1300], [1720, 1420], [2080, 1180],
      [1960, 820], [1620, 760], [1500, 460], [1120, 380], [760, 560],
      [520, 430], [360, 760], [420, 1080],
    ],
  },
  {
    id: 'neon',
    name: 'Neon Night GP',
    blurb: 'Floodlit city circuit: fast chicanes, glowing curbs, headlights on.',
    width: 164,
    theme: {
      ground: '#1a2340', groundAlt: '#212c4e', runoff: '#31406b', asphalt: '#3d4663',
      asphaltAlt: '#475273', curbA: '#39e6ff', curbB: '#ff4fd8', line: '#eaf6ff',
      water: '#0d1220', decor: 'lamp', night: true,
    },
    points: [
      [500, 1400], [1080, 1470], [1660, 1410], [2140, 1160], [2220, 760],
      [1920, 500], [1520, 560], [1240, 360], [820, 420], [520, 640],
      [380, 980], [430, 1240],
    ],
  },
  {
    id: 'monsoon',
    name: 'Monsoon Bay',
    blurb: 'Rain-soaked bay circuit. Wet grip, standing water, long braking zones.',
    width: 158,
    wet: true,
    theme: {
      ground: '#33523f', groundAlt: '#3a5c47', runoff: '#6f7a68', asphalt: '#2f3644',
      asphaltAlt: '#394154', curbA: '#dfe6ee', curbB: '#3f6fb5', line: '#eef3f8',
      water: '#274b63', decor: 'palm', night: false, rain: true,
    },
    points: [
      [540, 1440], [1120, 1500], [1700, 1400], [2100, 1150], [2260, 780],
      [2050, 470], [1660, 420], [1400, 640], [1060, 430], [700, 470],
      [430, 700], [380, 1080], [450, 1300],
    ],
  },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function sampleCentreline(points) {
  const samples = [];
  const perSegment = 28;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < perSegment; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / perSegment);
      samples.push({ x, y, s: 0, angle: 0, curve: 0, line: 0 });
    }
  }
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.s = total;
    total += distance(a.x, a.y, b.x, b.y);
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 3 + samples.length) % samples.length];
    const next = samples[(i + 3) % samples.length];
    samples[i].curve = Math.abs(angleWrap(next.angle - prev.angle));
  }
  return { samples, length: total };
}

// Racing line: drift toward the inside before a corner, swing wide on exit.
// A cheap curvature-following offset, smoothed so AI cars flow instead of jitter.
function computeRacingLine(samples, halfWidth) {
  const n = samples.length;
  const raw = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let turn = 0;
    for (let k = 0; k < 14; k++) {
      const a = samples[(i + k) % n];
      const b = samples[(i + k + 3) % n];
      turn += angleWrap(b.angle - a.angle);
    }
    raw[i] = clamp(-turn * halfWidth * 0.55, -halfWidth * 0.62, halfWidth * 0.62);
  }
  for (let pass = 0; pass < 3; pass++) {
    const prev = raw.slice();
    for (let i = 0; i < n; i++) {
      raw[i] = (prev[(i - 2 + n) % n] + prev[(i - 1 + n) % n] + prev[i] * 2 + prev[(i + 1) % n] + prev[(i + 2) % n]) / 6;
    }
  }
  for (let i = 0; i < n; i++) samples[i].line = raw[i];
}

function scatterDecorations(track, seed) {
  const rng = makeRng(seed * 7919 + 13);
  const decor = [];
  const half = track.def.width / 2;
  let guard = 0;
  while (decor.length < 240 && guard < 6000) {
    guard++;
    const x = rngRange(rng, 30, WORLD.width - 30);
    const y = rngRange(rng, 30, WORLD.height - 30);
    const near = nearestSample(track, x, y, -1);
    if (near.dist < half + 46) continue;
    const kind = track.def.theme.decor;
    decor.push({
      x, y, kind,
      size: rngRange(rng, 12, 30),
      shade: rng(),
      lean: rngRange(rng, -0.3, 0.3),
      far: near.dist > half + 380,
    });
  }
  // Tyre stacks guard the outside of the sharpest corners.
  const stacks = [];
  for (let i = 0; i < track.samples.length; i += 6) {
    const sm = track.samples[i];
    if (sm.curve < 0.42) continue;
    const side = sm.line >= 0 ? -1 : 1;
    const nx = -Math.sin(sm.angle) * side;
    const ny = Math.cos(sm.angle) * side;
    stacks.push({ x: sm.x + nx * (half + 20), y: sm.y + ny * (half + 20), size: rngRange(rng, 9, 13) });
  }
  return { decor, stacks };
}

function rotateSamplesToStart(samples, startOffset) {
  let idx = 0;
  while (idx < samples.length - 1 && samples[idx].s < startOffset) idx++;
  const rotated = samples.slice(idx).concat(samples.slice(0, idx));
  let total = 0;
  for (let i = 0; i < rotated.length; i++) {
    const a = rotated[i];
    const b = rotated[(i + 1) % rotated.length];
    a.s = total;
    total += distance(a.x, a.y, b.x, b.y);
  }
  return rotated;
}

export function buildTrack(def, seed) {
  const sampled = sampleCentreline(def.points);
  // Rotate the centreline so the start line sits on the opening straight:
  // the grid then forms up on tarmac, not around the final corner.
  const samples = rotateSamplesToStart(sampled.samples, 320);
  const length = sampled.length;
  computeRacingLine(samples, def.width / 2);
  const track = { def, samples, length, sectorLength: length / RACE.sectors };
  const { decor, stacks } = scatterDecorations(track, seed);
  track.decor = decor;
  track.stacks = stacks;
  track.start = samples[0];
  track.puddles = def.wet ? makePuddles(track, seed) : [];
  return track;
}

// Standing-water patches on the wet circuit: seeded zones of the lap where
// grip falls away again. Physics and the renderer read the same list, so a
// puddle you can see is a puddle you can aquaplane on.
function makePuddles(track, seed) {
  const rng = makeRng(seed * 104729 + 31);
  const puddles = [];
  const half = track.def.width / 2;
  for (let i = 0; i < 9; i++) {
    const s = rngRange(rng, 0.08, 0.95) * track.length;
    const lateral = rngRange(rng, -half * 0.45, half * 0.45);
    const p = pointAtDistance(track, s, lateral);
    puddles.push({ s, lateral, x: p.x, y: p.y, rx: rngRange(rng, 55, 105), ry: rngRange(rng, 26, 48), angle: p.angle });
  }
  return puddles;
}

export function inPuddle(track, x, y) {
  for (const p of track.puddles) {
    const dx = x - p.x;
    const dy = y - p.y;
    const c = Math.cos(-p.angle);
    const sn = Math.sin(-p.angle);
    const lx = dx * c - dy * sn;
    const ly = dx * sn + dy * c;
    if ((lx * lx) / (p.rx * p.rx) + (ly * ly) / (p.ry * p.ry) <= 1) return true;
  }
  return false;
}

export function sampleAtDistance(track, s) {
  const wrapped = ((s % track.length) + track.length) % track.length;
  const samples = track.samples;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  return samples[lo];
}

export function pointAtDistance(track, s, lateral = 0) {
  const sm = sampleAtDistance(track, s);
  const nx = -Math.sin(sm.angle);
  const ny = Math.cos(sm.angle);
  return { x: sm.x + nx * lateral, y: sm.y + ny * lateral, angle: sm.angle, sample: sm };
}

export function racingPointAt(track, s, laneBias = 0) {
  const sm = sampleAtDistance(track, s);
  return pointAtDistance(track, s, clamp(sm.line + laneBias, -track.def.width * 0.36, track.def.width * 0.36));
}

export function nearestSample(track, x, y, hintIndex) {
  const samples = track.samples;
  const n = samples.length;
  let best = -1;
  let bestDist = Infinity;
  const consider = (i) => {
    const d = distance(x, y, samples[i].x, samples[i].y);
    if (d < bestDist) { bestDist = d; best = i; }
  };
  if (hintIndex >= 0) {
    for (let k = -40; k <= 40; k++) consider((hintIndex + k + n * 2) % n);
    if (bestDist > 260) { best = -1; bestDist = Infinity; }
  }
  if (best === -1) {
    for (let i = 0; i < n; i += 4) consider(i);
    const coarse = best;
    for (let k = -4; k <= 4; k++) consider((coarse + k + n) % n);
  }
  const sm = samples[best];
  const nx = -Math.sin(sm.angle);
  const ny = Math.cos(sm.angle);
  const lateral = (x - sm.x) * nx + (y - sm.y) * ny;
  return { index: best, sample: sm, dist: bestDist, lateral, s: sm.s };
}

export function curvatureAhead(track, s, lookDistance) {
  let worst = 0;
  const steps = 8;
  for (let k = 0; k <= steps; k++) {
    const sm = sampleAtDistance(track, s + (lookDistance * k) / steps);
    if (sm.curve > worst) worst = sm.curve;
  }
  return worst;
}

export function sectorAt(track, s) {
  const wrapped = ((s % track.length) + track.length) % track.length;
  return Math.min(RACE.sectors - 1, Math.floor(wrapped / track.sectorLength));
}

export function gridSlot(track, slotIndex) {
  const back = 72 + Math.floor(slotIndex / 2) * 70;
  const side = slotIndex % 2 === 0 ? -1 : 1;
  return pointAtDistance(track, -back, side * track.def.width * 0.22);
}

export { rngInt };

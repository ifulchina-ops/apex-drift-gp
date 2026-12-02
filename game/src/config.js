// Apex Drift GP tuning: canvas size, race format, physics scales and the
// colour language shared by the renderer and the HUD. One place to balance
// the game without hunting numbers through the simulation code.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2600, height: 1800 };

export const RACE = {
  laps: 3,
  fieldSize: 6,
  countdownSeconds: 3.2,
  sectors: 10,
};

export const PHYSICS = {
  fixedStep: 1 / 60,
  maxFrameSteps: 5,
  kmhPerPixelSecond: 0.46,
  carRadius: 17,
  barrierMargin: 26,
  offroadDrag: 1.9,
  offroadTopSpeedFactor: 0.42,
  scrapeSpeedKeep: 0.62,
  collisionPush: 0.55,
};

export const DRIFT = {
  minSpeedForDrift: 150,
  scorePerSecond: 90,
  smokePerSecond: 26,
};

export const COLOURS = {
  ink: '#10141d',
  panel: 'rgba(10, 14, 22, 0.78)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  text: '#f4f7ff',
  dim: '#aeb9cf',
  accent: '#ffd23e',
  good: '#53e08a',
  bad: '#ff5d5d',
  playerRing: '#ffffff',
};

export const RIVAL_NAMES = ['MIRA', 'KODA', 'VESK', 'TALO', 'RUNE'];

export function formatRaceTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.-';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10);
  return `${minutes}:${String(whole).padStart(2, '0')}.${tenth}`;
}

export function formatGap(seconds) {
  if (!Number.isFinite(seconds)) return '+--.-';
  return `+${seconds.toFixed(1)}`;
}

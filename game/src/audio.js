// Synthesized sound: engine hum pitched by speed, tyre noise while sliding,
// countdown beeps and a finish jingle. No audio files; everything is built
// from WebAudio oscillators and one noise buffer. Starts on first input,
// as browsers require, and M mutes it.

export function makeAudioEngine() {
  return { ctx: null, engine: null, engineGain: null, skidGain: null, muted: false, started: false };
}

export function startAudio(audio) {
  if (audio.started) return;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  const ctx = new Ctor();
  audio.ctx = ctx;

  const engine = ctx.createOscillator();
  engine.type = 'sawtooth';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 700;
  const engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engine.connect(filter).connect(engineGain).connect(ctx.destination);
  engine.start();
  audio.engine = engine;
  audio.engineGain = engineGain;
  audio.filter = filter;

  const noiseLength = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 900;
  const skidGain = ctx.createGain();
  skidGain.gain.value = 0;
  noise.connect(band).connect(skidGain).connect(ctx.destination);
  noise.start();
  audio.skidGain = skidGain;

  // Rain patter and boost whoosh share a second, softer noise voice.
  const rainNoise = ctx.createBufferSource();
  rainNoise.buffer = buffer;
  rainNoise.loop = true;
  rainNoise.playbackRate.value = 0.6;
  const rainFilter = ctx.createBiquadFilter();
  rainFilter.type = 'lowpass';
  rainFilter.frequency.value = 1600;
  const rainGain = ctx.createGain();
  rainGain.gain.value = 0;
  rainNoise.connect(rainFilter).connect(rainGain).connect(ctx.destination);
  rainNoise.start();
  audio.rainGain = rainGain;
  audio.started = true;
}

export function updateAudio(audio, player, racing, wet = false) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  const target = audio.muted ? 0 : 1;
  const rpm = racing ? 55 + Math.abs(player.forwardSpeed) * 0.42 + player.throttle * 26 : 0;
  audio.engine.frequency.setTargetAtTime(Math.max(40, rpm), t, 0.05);
  audio.filter.frequency.setTargetAtTime(420 + Math.abs(player.forwardSpeed) * 2.4, t, 0.08);
  audio.engineGain.gain.setTargetAtTime(racing ? 0.045 * target : 0, t, 0.08);
  const skid = player.drifting || player.scraping ? Math.min(0.11, player.slip / 1600) : 0;
  audio.skidGain.gain.setTargetAtTime(skid * target, t, 0.05);
  if (audio.rainGain) {
    const rainLevel = wet ? 0.028 : 0;
    const boostWhoosh = player.boostActive ? 0.05 : player.drafting ? 0.018 : 0;
    audio.rainGain.gain.setTargetAtTime((rainLevel + boostWhoosh) * target, t, 0.09);
  }
}

export function beep(audio, frequency, seconds = 0.16, gain = 0.12) {
  if (!audio.started || audio.muted) return;
  const ctx = audio.ctx;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = frequency;
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
  osc.connect(g).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + seconds);
}

export function playFinishJingle(audio) {
  if (!audio.started || audio.muted) return;
  const notes = [523, 659, 784, 1047];
  notes.forEach((freq, i) => {
    window.setTimeout(() => beep(audio, freq, 0.22, 0.1), i * 130);
  });
}

export function toggleMute(audio) {
  audio.muted = !audio.muted;
  return audio.muted;
}

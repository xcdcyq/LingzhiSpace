// Fully procedural ambient bed: no audio files to ship. Wind and water are
// filtered noise; sparse glass chimes use a pentatonic set with a delay echo.
const CHIME_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export function createAudio() {
  let ctx = null;
  let master = null;
  let windGain = null;
  let waterGain = null;
  let chimeBus = null;
  let windFilter = null;
  let enabled = false;
  let nextChime = 2.4;
  let elapsed = 0;
  let built = false;

  function makeNoiseBuffer(context, seconds = 4) {
    const length = Math.floor(context.sampleRate * seconds);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      // A touch of brown-ish smoothing keeps the wind from sounding hissy.
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 1.8;
    }
    return buffer;
  }

  function build() {
    if (built) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    built = true;

    master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);

    const noise = makeNoiseBuffer(ctx);

    // Wind: low-passed noise with a slow gain LFO.
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noise;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 360;
    windFilter.Q.value = 0.4;
    windGain = ctx.createGain();
    windGain.gain.value = 0.12;
    windSrc.connect(windFilter).connect(windGain).connect(master);
    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.085;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 0.045;
    windLfo.connect(windLfoGain).connect(windGain.gain);
    windLfo.start();
    windSrc.start();

    // Water: two narrow band-passed noise layers for a flowing-brook texture.
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = noise;
    waterSrc.loop = true;
    const waterBandA = ctx.createBiquadFilter();
    waterBandA.type = 'bandpass';
    waterBandA.frequency.value = 880;
    waterBandA.Q.value = 0.9;
    const waterBandB = ctx.createBiquadFilter();
    waterBandB.type = 'bandpass';
    waterBandB.frequency.value = 2300;
    waterBandB.Q.value = 1.4;
    waterGain = ctx.createGain();
    waterGain.gain.value = 0.035;
    const waterLfo = ctx.createOscillator();
    waterLfo.frequency.value = 0.21;
    const waterLfoGain = ctx.createGain();
    waterLfoGain.gain.value = 0.012;
    waterLfo.connect(waterLfoGain).connect(waterGain.gain);
    waterLfo.start();
    waterSrc.connect(waterBandA).connect(waterGain);
    waterSrc.connect(waterBandB).connect(waterGain);
    waterGain.connect(master);
    waterSrc.start(0, 1.3);

    // Echo bus for soft glass chimes.
    chimeBus = ctx.createGain();
    chimeBus.gain.value = 0.9;
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.36;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    chimeBus.connect(master);
    chimeBus.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(master);
  }

  function chime() {
    if (!ctx || !enabled) return;
    const t = ctx.currentTime;
    const freq = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)];
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.045 + Math.random() * 0.025, t + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    gain.connect(chimeBus);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + 4.0);
    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.value = freq * 2.004;
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.0001, t);
    overtoneGain.gain.exponentialRampToValueAtTime(0.012, t + 0.012);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    overtone.connect(overtoneGain).connect(chimeBus);
    overtone.start(t);
    overtone.stop(t + 2.1);
  }

  function setEnabled(next) {
    build();
    if (!ctx) return false;
    enabled = next;
    const now = ctx.currentTime;
    const target = enabled ? 0.62 : 0.0001;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
    master.gain.exponentialRampToValueAtTime(target, now + (enabled ? 1.1 : 0.45));
    if (enabled) {
      nextChime = 1.6;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } else {
      window.setTimeout(() => {
        if (!enabled && ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
      }, 520);
    }
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  function update(dt, nightness = 0) {
    if (!ctx) return;
    elapsed += dt;
    if (enabled) {
      nextChime -= dt;
      if (nextChime <= 0) {
        chime();
        // Double chimes sometimes: a tiny answering note.
        if (Math.random() < 0.3) {
          const delay = 0.48 + Math.random() * 0.25;
          nextChime = 1.6 + Math.random() * 1.2;
          window.setTimeout(() => chime(), delay * 1000);
        }
        nextChime = 3.4 + Math.random() * 4.8;
      }
    }
    if (windGain && windFilter) {
      const t = ctx.currentTime;
      windFilter.frequency.setTargetAtTime(330 + nightness * 190 + Math.sin(elapsed * 0.13) * 55, t, 0.8);
    }
  }

  function dispose() {
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
      built = false;
      enabled = false;
    }
  }

  return {
    toggle,
    setEnabled,
    update,
    dispose,
    get enabled() {
      return enabled;
    },
    get context() {
      return ctx;
    },
  };
}

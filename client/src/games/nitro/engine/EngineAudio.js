/**
 * Procedural Web Audio Engine Synthesizer for PlayPal Nitro
 * Adapted from Nordschleife Racer (MIT - Yassin Soliman).
 *
 * Synthesizes engine tones (idle, mid, high harmonics), transmission gear shift pops,
 * road rumble, wind rush, and tire slip noise entirely via Web Audio API.
 * Requires ZERO external audio sample files or network assets.
 */

// Gear thresholds in m/s (approx 0-36 km/h, 30-65 km/h, 60-100 km/h, 95-135 km/h, 130-165 km/h, 160+ km/h)
const GEAR_SPEED_RANGES = [
  { minSpeed: 0, maxSpeed: 10, minRpm: 950, maxRpm: 7200 },   // Gear 1
  { minSpeed: 8, maxSpeed: 18, minRpm: 3200, maxRpm: 7400 },  // Gear 2
  { minSpeed: 16, maxSpeed: 28, minRpm: 3400, maxRpm: 7600 }, // Gear 3
  { minSpeed: 25, maxSpeed: 38, minRpm: 3600, maxRpm: 7800 }, // Gear 4
  { minSpeed: 35, maxSpeed: 48, minRpm: 3800, maxRpm: 8000 }, // Gear 5
  { minSpeed: 45, maxSpeed: 65, minRpm: 4000, maxRpm: 8400 }, // Gear 6
];

export class EngineAudio {
  constructor(options = {}) {
    this.masterVolume = typeof options.volume === 'number' ? options.volume : 0.85;
    this.muted = Boolean(options.muted);
    this.raceActive = false;
    this.paused = false;

    this.context = null;
    this.initialized = false;
    this.currentGear = 1;
    this.lastGear = 1;
    this.simulatedRpm = 950;

    // Node references
    this.masterGain = null;
    this.engineGain = null;
    this.effectsGain = null;

    this.idleGain = null;
    this.lowGain = null;
    this.highGain = null;
    this.idleOsc = null;
    this.lowOsc = null;
    this.highOsc = null;
    this.idleFilter = null;
    this.lowFilter = null;
    this.highFilter = null;

    this.windGain = null;
    this.roadGain = null;
    this.tireGain = null;
    this.windFilter = null;
    this.roadFilter = null;
    this.tireFilter = null;
    this.windNoise = null;
    this.roadNoise = null;
    this.tireNoise = null;

    this.compressor = null;
    this.finalLowPass = null;

    // Autoplay unlock handler on first user interaction
    this.unlockHandler = () => {
      this.unlock();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.unlockHandler, { passive: true });
      window.addEventListener('keydown', this.unlockHandler, { passive: true });
      window.addEventListener('touchstart', this.unlockHandler, { passive: true });
    }
  }

  unlock() {
    if (!this.context) {
      this.ensureContext();
    }
    if (this.context && this.context.state === 'suspended') {
      this.context.resume().catch(() => {});
    }
  }

  createNoiseSource(amplitude = 0.6) {
    if (!this.context) return null;
    const sampleRate = this.context.sampleRate;
    const bufferSize = sampleRate * 2; // 2-second loopable noise buffer
    const buffer = this.context.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * amplitude;
    }

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    return source;
  }

  ensureContext() {
    if (this.initialized) return;
    if (typeof window === 'undefined') return;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    try {
      this.context = new AudioContextClass();

      // Master and Submix Gains
      this.masterGain = this.context.createGain();
      this.engineGain = this.context.createGain();
      this.effectsGain = this.context.createGain();

      this.idleGain = this.context.createGain();
      this.lowGain = this.context.createGain();
      this.highGain = this.context.createGain();

      this.windGain = this.context.createGain();
      this.roadGain = this.context.createGain();
      this.tireGain = this.context.createGain();

      // Biquad Filters for realistic engine character
      this.idleFilter = this.context.createBiquadFilter();
      this.lowFilter = this.context.createBiquadFilter();
      this.highFilter = this.context.createBiquadFilter();

      this.windFilter = this.context.createBiquadFilter();
      this.roadFilter = this.context.createBiquadFilter();
      this.tireFilter = this.context.createBiquadFilter();

      this.idleFilter.type = 'lowpass';
      this.idleFilter.frequency.value = 240;
      this.idleFilter.Q.value = 0.5;

      this.lowFilter.type = 'bandpass';
      this.lowFilter.frequency.value = 520;
      this.lowFilter.Q.value = 0.75;

      this.highFilter.type = 'highpass';
      this.highFilter.frequency.value = 1100;
      this.highFilter.Q.value = 0.4;

      this.windFilter.type = 'highpass';
      this.windFilter.frequency.value = 650;
      this.windFilter.Q.value = 0.3;

      this.roadFilter.type = 'bandpass';
      this.roadFilter.frequency.value = 170;
      this.roadFilter.Q.value = 0.95;

      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.value = 1600;
      this.tireFilter.Q.value = 2.8;

      // Dynamics Compressor and Final Lowpass Master
      this.compressor = this.context.createDynamicsCompressor();
      this.compressor.threshold.value = -22;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 2.2;
      this.compressor.attack.value = 0.012;
      this.compressor.release.value = 0.18;

      this.finalLowPass = this.context.createBiquadFilter();
      this.finalLowPass.type = 'lowpass';
      this.finalLowPass.frequency.value = 5400;
      this.finalLowPass.Q.value = 0.45;

      // Initial gain targets
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.engineGain.gain.value = 0;
      this.effectsGain.gain.value = 0;
      this.idleGain.gain.value = 0.16;
      this.lowGain.gain.value = 0;
      this.highGain.gain.value = 0;
      this.windGain.gain.value = 0;
      this.roadGain.gain.value = 0;
      this.tireGain.gain.value = 0;

      // Oscillators (Harmonics of engine combustion cycle)
      this.idleOsc = this.context.createOscillator();
      this.lowOsc = this.context.createOscillator();
      this.highOsc = this.context.createOscillator();

      this.idleOsc.type = 'sine';
      this.idleOsc.frequency.value = 26; // 26 Hz low rumble

      this.lowOsc.type = 'triangle';
      this.lowOsc.frequency.value = 42; // 42 Hz midrange throaty growl

      this.highOsc.type = 'sine';
      this.highOsc.frequency.value = 76; // 76 Hz high combustion buzz

      // Looping environmental noise sources
      this.windNoise = this.createNoiseSource(0.5);
      this.roadNoise = this.createNoiseSource(0.4);
      this.tireNoise = this.createNoiseSource(0.6);

      // Connect Engine Submix
      this.idleOsc.connect(this.idleFilter);
      this.idleFilter.connect(this.idleGain);
      this.idleGain.connect(this.engineGain);

      this.lowOsc.connect(this.lowFilter);
      this.lowFilter.connect(this.lowGain);
      this.lowGain.connect(this.engineGain);

      this.highOsc.connect(this.highFilter);
      this.highFilter.connect(this.highGain);
      this.highGain.connect(this.engineGain);

      // Connect Effects Submix
      if (this.windNoise) {
        this.windNoise.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.effectsGain);
      }
      if (this.roadNoise) {
        this.roadNoise.connect(this.roadFilter);
        this.roadFilter.connect(this.roadGain);
        this.roadGain.connect(this.effectsGain);
      }
      if (this.tireNoise) {
        this.tireNoise.connect(this.tireFilter);
        this.tireFilter.connect(this.tireGain);
        this.tireGain.connect(this.effectsGain);
      }

      // Connect to Master Graph
      this.engineGain.connect(this.compressor);
      this.effectsGain.connect(this.compressor);
      this.compressor.connect(this.finalLowPass);
      this.finalLowPass.connect(this.masterGain);
      this.masterGain.connect(this.context.destination);

      // Start all continuous tone generators
      this.idleOsc.start();
      this.lowOsc.start();
      this.highOsc.start();
      if (this.windNoise) this.windNoise.start();
      if (this.roadNoise) this.roadNoise.start();
      if (this.tireNoise) this.tireNoise.start();

      this.initialized = true;
      this.applyMasterMix();
    } catch (e) {
      console.warn('[EngineAudio] Could not initialize Web Audio context:', e);
    }
  }

  setRaceActive(active) {
    this.raceActive = Boolean(active);
    this.applyMasterMix();
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    this.applyMasterMix();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.applyMasterMix();
  }

  applyMasterMix() {
    if (!this.context || !this.masterGain || !this.engineGain || !this.effectsGain) return;
    const now = this.context.currentTime;
    const masterTarget = this.muted ? 0 : this.masterVolume;
    const isPlaying = this.raceActive && !this.paused;
    const engineTarget = isPlaying ? 0.85 : 0;
    const effectsTarget = isPlaying ? 0.75 : 0;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.05);

    this.engineGain.gain.cancelScheduledValues(now);
    this.engineGain.gain.setTargetAtTime(engineTarget, now, 0.08);

    this.effectsGain.gain.cancelScheduledValues(now);
    this.effectsGain.gain.setTargetAtTime(effectsTarget, now, 0.1);
  }

  triggerShiftTransient(nextGear) {
    if (!this.context || !this.engineGain || !this.raceActive || this.paused) return;
    try {
      const now = this.context.currentTime;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      const filter = this.context.createBiquadFilter();

      const isUpshift = nextGear > this.lastGear;
      filter.type = 'bandpass';
      filter.frequency.value = isUpshift ? 880 : 740;
      filter.Q.value = 2.4;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isUpshift ? 260 : 210, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.16);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.024, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.engineGain);

      osc.start(now);
      osc.stop(now + 0.24);
    } catch {}
  }

  smoothStep(edge0, edge1, value) {
    const t = Math.min(1, Math.max(0, (value - edge0) / Math.max(1e-6, edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  calculateGearAndRpm(speedMps, throttle, isNitroActive) {
    const speed = Math.abs(speedMps || 0);

    // Determine current gear based on vehicle speed
    let gear = 1;
    for (let i = GEAR_SPEED_RANGES.length - 1; i >= 0; i--) {
      if (speed >= GEAR_SPEED_RANGES[i].minSpeed) {
        gear = i + 1;
        break;
      }
    }

    const range = GEAR_SPEED_RANGES[gear - 1];
    const speedRange = Math.max(0.1, range.maxSpeed - range.minSpeed);
    const speedFraction = Math.min(1, Math.max(0, (speed - range.minSpeed) / speedRange));

    // Base RPM from road speed
    let targetRpm = range.minRpm + speedFraction * (range.maxRpm - range.minRpm);

    // Throttle flare at low speed / stationary launch
    if (speed < 4.0 && throttle > 0.05) {
      targetRpm = Math.max(targetRpm, 1000 + throttle * 5500);
    }

    // Nitro screams the engine to maximum redline
    if (isNitroActive) {
      targetRpm = Math.min(9600, targetRpm * 1.15 + 1200);
    }

    return { gear, rpm: targetRpm };
  }

  /**
   * Main audio telemetry update loop
   * @param {Object} telemetry
   * @param {number} deltaSeconds
   */
  update(telemetry = {}, deltaSeconds = 0.016) {
    if (!this.initialized) {
      this.ensureContext();
      if (!this.initialized) return;
    }

    if (this.context.state === 'suspended' && this.raceActive && !this.muted) {
      this.context.resume().catch(() => {});
    }

    const dt = Math.min(0.1, Math.max(0.001, deltaSeconds));
    const speedMps = Math.abs(telemetry.speedMps || 0);
    const throttle = Math.min(1, Math.max(0, telemetry.throttle || 0));
    const isDrifting = Boolean(telemetry.isDrifting);
    const lateralSpeed = Math.abs(telemetry.lateralSpeed || 0);
    const isNitroActive = Boolean(telemetry.isNitroActive);

    // Dynamic gear and RPM synthesis
    const { gear, rpm: targetRpm } = this.calculateGearAndRpm(speedMps, throttle, isNitroActive);
    if (gear !== this.currentGear) {
      this.triggerShiftTransient(gear);
      this.lastGear = this.currentGear;
      this.currentGear = gear;
    }

    // Smooth RPM interpolation
    const rpmSmoothing = 1 - Math.pow(1 - 0.22, dt * 60);
    this.simulatedRpm += (targetRpm - this.simulatedRpm) * rpmSmoothing;
    const clampedRpm = Math.max(900, Math.min(10000, this.simulatedRpm));
    const rpmNorm = (clampedRpm - 900) / (8500 - 900);
    const rpmClamped = Math.min(1, Math.max(0, rpmNorm));

    const now = this.context.currentTime;
    const smoothing = Math.min(0.12, Math.max(0.035, dt * 0.7));

    // Base combustion frequency: Fundamental engine firing frequency (f = RPM / 60 * numCylinders / 2)
    const fundamentalHz = (clampedRpm / 60) * 1.05;
    const idleFreq = 26 + fundamentalHz * 0.35;
    const lowFreq = 42 + fundamentalHz * 0.82;
    const highFreq = 76 + fundamentalHz * 1.45 * (isNitroActive ? 1.15 : 1.0);

    this.idleOsc.frequency.setTargetAtTime(Math.max(18, idleFreq), now, smoothing);
    this.lowOsc.frequency.setTargetAtTime(Math.max(25, lowFreq), now, smoothing);
    this.highOsc.frequency.setTargetAtTime(Math.max(55, highFreq), now, smoothing);

    // Cross-fade gain across RPM curve
    const idleFadeOut = 1 - this.smoothStep(0.12, 0.58, rpmClamped);
    const lowFadeIn = this.smoothStep(0.06, 0.42, rpmClamped);
    const highFadeIn = this.smoothStep(0.44, 0.95, rpmClamped);

    const idleTarget = 0.16 * idleFadeOut * (0.92 - throttle * 0.2);
    const lowTarget = 0.18 * lowFadeIn * (1 - highFadeIn * 0.5) * (0.55 + throttle * 0.7);
    const highTarget = 0.11 * highFadeIn * (0.2 + throttle * 0.9) * (isNitroActive ? 1.4 : 1.0);

    this.idleGain.gain.setTargetAtTime(Math.max(0, idleTarget), now, smoothing);
    this.lowGain.gain.setTargetAtTime(Math.max(0, lowTarget), now, smoothing);
    this.highGain.gain.setTargetAtTime(Math.max(0, highTarget), now, smoothing);

    // Filter frequency tracking
    this.idleFilter.frequency.setTargetAtTime(170 + rpmClamped * 230 + throttle * 120, now, smoothing);
    this.lowFilter.frequency.setTargetAtTime(340 + rpmClamped * 780 + throttle * 190, now, smoothing);
    this.highFilter.frequency.setTargetAtTime(760 + rpmClamped * 2300 + throttle * 440, now, smoothing);
    this.finalLowPass.frequency.setTargetAtTime(3800 + rpmClamped * 2200 + throttle * 600, now, 0.1);

    // Environmental sound layers (Road, Wind, Tire slip)
    if (this.windGain && this.roadGain && this.tireGain) {
      const speedNorm = Math.min(1, speedMps / 55); // 0 to ~200 km/h
      const driftIntensity = isDrifting ? Math.min(1.0, lateralSpeed / 7.0) : 0;

      const roadTarget = (0.018 + speedNorm * 0.08) * (0.4 + throttle * 0.6);
      const windTarget = Math.max(0, speedNorm - 0.2) * 0.18;
      const tireTarget = driftIntensity * 0.38 + (speedNorm > 0.4 && isDrifting ? 0.15 : 0);

      this.roadGain.gain.setTargetAtTime(roadTarget, now, 0.08);
      this.windGain.gain.setTargetAtTime(windTarget, now, 0.12);
      this.tireGain.gain.setTargetAtTime(tireTarget, now, 0.04);

      if (this.windFilter) {
        this.windFilter.frequency.setTargetAtTime(560 + speedNorm * 2400, now, 0.1);
      }
      if (this.roadFilter) {
        this.roadFilter.frequency.setTargetAtTime(120 + speedNorm * 380, now, 0.09);
      }
      if (this.tireFilter) {
        this.tireFilter.frequency.setTargetAtTime(1200 + driftIntensity * 1200, now, 0.04);
      }
    }
  }

  dispose() {
    if (typeof window !== 'undefined' && this.unlockHandler) {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
      window.removeEventListener('touchstart', this.unlockHandler);
    }

    try {
      if (this.idleOsc) {
        this.idleOsc.stop();
        this.idleOsc.disconnect();
      }
      if (this.lowOsc) {
        this.lowOsc.stop();
        this.lowOsc.disconnect();
      }
      if (this.highOsc) {
        this.highOsc.stop();
        this.highOsc.disconnect();
      }
      if (this.windNoise) {
        this.windNoise.stop();
        this.windNoise.disconnect();
      }
      if (this.roadNoise) {
        this.roadNoise.stop();
        this.roadNoise.disconnect();
      }
      if (this.tireNoise) {
        this.tireNoise.stop();
        this.tireNoise.disconnect();
      }

      if (this.idleGain) this.idleGain.disconnect();
      if (this.lowGain) this.lowGain.disconnect();
      if (this.highGain) this.highGain.disconnect();
      if (this.engineGain) this.engineGain.disconnect();
      if (this.effectsGain) this.effectsGain.disconnect();
      if (this.masterGain) this.masterGain.disconnect();

      if (this.context && this.context.state !== 'closed') {
        this.context.close().catch(() => {});
      }
    } catch {}

    this.context = null;
    this.initialized = false;
  }
}

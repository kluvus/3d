export const BIOME_AUDIO_PRESETS = {
  conifer: { ocean: 0.05, wind: 0.48, rain: 0.0, birds: 0.65, fire: 0.0 },
  ocean:   { ocean: 0.78, wind: 0.42, rain: 0.0, birds: 0.45, fire: 0.0 },
  jungle:  { ocean: 0.0,  wind: 0.22, rain: 0.72, birds: 0.58, fire: 0.0 },
  starry:  { ocean: 0.0,  wind: 0.28, rain: 0.0, birds: 0.25, fire: 0.74 },
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.isInitialized = false;
    this.isMuted = false;

    this.masterGain = null;
    this.compressor = null;
    this.analyser = null;
    this.freqData = null;

    this.layers = {
      ocean: { gain: null, volume: 0.05 },
      wind:  { gain: null, volume: 0.48 },
      rain:  { gain: null, volume: 0.0 },
      birds: { gain: null, volume: 0.65 },
      fire:  { gain: null, volume: 0.0 },
    };

    this.currentBiome = 'conifer';
    this.timers = [];
  }

  _notifyError(prefix, err) {
    if (typeof window.__showPortalError === 'function') {
      window.__showPortalError(`${prefix}: ${err?.message || err}`);
    }
  }

  resume() {
    try {
      if (this.ctx && this.ctx.state === 'suspended') {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch (err) {
      this._notifyError('Ошибка возобновления звука', err);
    }
  }

  init() {
    if (this.isInitialized) {
      this.resume();
      return;
    }

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.resume();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.01;
      this.compressor.release.value = 0.25;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.85;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.82;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      const pinkBuffer = this._createPinkNoiseBuffer(6);
      const whiteBuffer = this._createWhiteNoiseBuffer(4);

      this._buildOceanLayer(pinkBuffer);
      this._buildWindLayer(pinkBuffer);
      this._buildRainLayer(pinkBuffer, whiteBuffer);
      this._buildFireLayer(pinkBuffer);
      this._buildBirdsLayer();

      this.isInitialized = true;
      this.applyPreset(this.currentBiome);
    } catch (err) {
      this._notifyError('Web Audio недоступен', err);
    }
  }

  _createPinkNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, this.ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  _createWhiteNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.25;
      }
    }
    return buffer;
  }

  _createLoopSource(buffer, playbackRate = 1.0) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = playbackRate;
    src.start(0);
    return src;
  }

  _buildOceanLayer(pinkBuffer) {
    const layerGain = this.ctx.createGain();
    layerGain.gain.value = this.layers.ocean.volume;

    const src = this._createLoopSource(pinkBuffer, 0.92);

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 420;
    lowpass.Q.value = 0.7;

    const waveEnvelope = this.ctx.createGain();
    waveEnvelope.gain.value = 0.55;

    const lfo1 = this.ctx.createOscillator();
    lfo1.type = 'sine';
    lfo1.frequency.value = 0.11;

    const lfoGainAmp = this.ctx.createGain();
    lfoGainAmp.gain.value = 0.36;
    lfo1.connect(lfoGainAmp);
    lfoGainAmp.connect(waveEnvelope.gain);

    const lfoGainFreq = this.ctx.createGain();
    lfoGainFreq.gain.value = 340;
    lfo1.connect(lfoGainFreq);
    lfoGainFreq.connect(lowpass.frequency);

    const lfo2 = this.ctx.createOscillator();
    lfo2.type = 'sine';
    lfo2.frequency.value = 0.043;
    const lfo2Gain = this.ctx.createGain();
    lfo2Gain.gain.value = 0.16;
    lfo2.connect(lfo2Gain);
    lfo2Gain.connect(waveEnvelope.gain);

    lfo1.start();
    lfo2.start();

    src.connect(lowpass);
    lowpass.connect(waveEnvelope);
    waveEnvelope.connect(layerGain);
    layerGain.connect(this.compressor);

    this.layers.ocean.gain = layerGain;
  }

  _buildWindLayer(pinkBuffer) {
    const layerGain = this.ctx.createGain();
    layerGain.gain.value = this.layers.wind.volume;

    const src = this._createLoopSource(pinkBuffer, 1.08);

    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 460;
    bandpass.Q.value = 1.65;

    const gustGain = this.ctx.createGain();
    gustGain.gain.value = 0.65;

    const windLfo = this.ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.085;

    const freqMod = this.ctx.createGain();
    freqMod.gain.value = 210;
    windLfo.connect(freqMod);
    freqMod.connect(bandpass.frequency);

    const ampMod = this.ctx.createGain();
    ampMod.gain.value = 0.28;
    windLfo.connect(ampMod);
    ampMod.connect(gustGain.gain);

    windLfo.start();

    src.connect(bandpass);
    bandpass.connect(gustGain);
    gustGain.connect(layerGain);
    layerGain.connect(this.compressor);

    this.layers.wind.gain = layerGain;
  }

  _buildRainLayer(pinkBuffer, whiteBuffer) {
    const layerGain = this.ctx.createGain();
    layerGain.gain.value = this.layers.rain.volume;

    const srcRain = this._createLoopSource(whiteBuffer, 1.0);
    const highpass = this.ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 1650;

    const srcBody = this._createLoopSource(pinkBuffer, 1.25);
    const bodyFilter = this.ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.value = 850;
    bodyFilter.Q.value = 0.8;

    const rainBalance = this.ctx.createGain();
    rainBalance.gain.value = 0.55;

    srcRain.connect(highpass);
    highpass.connect(rainBalance);
    srcBody.connect(bodyFilter);
    bodyFilter.connect(rainBalance);

    rainBalance.connect(layerGain);
    layerGain.connect(this.compressor);

    this.layers.rain.gain = layerGain;

    const scheduleDroplet = () => {
      if (this.ctx && this.ctx.state === 'running' && this.layers.rain.volume > 0.08 && !this.isMuted) {
        this._triggerRaindrop();
      }
      const delay = 70 + Math.random() * 260;
      const t = setTimeout(scheduleDroplet, delay);
      this.timers.push(t);
    };
    scheduleDroplet();
  }

  _triggerRaindrop() {
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      const baseFreq = 900 + Math.random() * 1900;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.035);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.025 + Math.random() * 0.03, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

      osc.connect(gain);
      gain.connect(this.layers.rain.gain);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch (_) {}
  }

  _buildFireLayer(pinkBuffer) {
    const layerGain = this.ctx.createGain();
    layerGain.gain.value = this.layers.fire.volume;

    const src = this._createLoopSource(pinkBuffer, 0.78);
    const rumbleFilter = this.ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 180;

    const rumbleGain = this.ctx.createGain();
    rumbleGain.gain.value = 0.9;

    src.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(layerGain);
    layerGain.connect(this.compressor);

    this.layers.fire.gain = layerGain;

    const scheduleCrackle = () => {
      if (this.ctx && this.ctx.state === 'running' && this.layers.fire.volume > 0.05 && !this.isMuted) {
        this._triggerFireCrackle();
      }
      const delay = 60 + Math.random() * 340;
      const t = setTimeout(scheduleCrackle, delay);
      this.timers.push(t);
    };
    scheduleCrackle();
  }

  _triggerFireCrackle() {
    try {
      const now = this.ctx.currentTime;
      const dur = 0.012 + Math.random() * 0.025;
      const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ch.length * 0.25));
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800 + Math.random() * 3400;
      bp.Q.value = 2.5;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.22 + Math.random() * 0.35;

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.layers.fire.gain);
      src.start(now);
    } catch (_) {}
  }

  _buildBirdsLayer() {
    const layerGain = this.ctx.createGain();
    layerGain.gain.value = this.layers.birds.volume;
    layerGain.connect(this.compressor);
    this.layers.birds.gain = layerGain;

    const scheduleBirdSong = () => {
      if (this.ctx && this.ctx.state === 'running' && this.layers.birds.volume > 0.04 && !this.isMuted) {
        if (this.currentBiome === 'ocean') {
          this.playBirdCall('seagull', 0.45);
        } else if (this.currentBiome === 'starry') {
          this.playBirdCall('owl', 0.55);
        } else if (this.currentBiome === 'jungle') {
          this._playTropicalTrill();
        } else {
          this._playForestSong();
        }
      }
      const nextDelay = 1600 + Math.random() * 3600;
      const t = setTimeout(scheduleBirdSong, nextDelay);
      this.timers.push(t);
    };
    setTimeout(scheduleBirdSong, 900);
  }

  _playFMNote({ startTime, duration, fStart, fEnd, modFreq, modDepth, gainPeak, type = 'sine', pan = 0 }) {
    if (!this.ctx || !this.layers.birds.gain) return;
    try {
      const carrier = this.ctx.createOscillator();
      const modulator = this.ctx.createOscillator();
      const modGain = this.ctx.createGain();
      const env = this.ctx.createGain();

      carrier.type = type;
      carrier.frequency.setValueAtTime(fStart, startTime);
      carrier.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), startTime + duration);

      modulator.type = 'sine';
      modulator.frequency.setValueAtTime(modFreq, startTime);
      modGain.gain.setValueAtTime(modDepth, startTime);

      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(gainPeak, startTime + duration * 0.16);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      modulator.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env);

      if (typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(pan, startTime);
        env.connect(panner);
        panner.connect(this.layers.birds.gain);
      } else {
        env.connect(this.layers.birds.gain);
      }

      carrier.start(startTime);
      modulator.start(startTime);
      carrier.stop(startTime + duration + 0.02);
      modulator.stop(startTime + duration + 0.02);
    } catch (_) {}
  }

  _playForestSong() {
    const now = this.ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.75;
    const notes = 3 + Math.floor(Math.random() * 4);
    let cursor = now;

    for (let i = 0; i < notes; i++) {
      const base = 2400 + Math.random() * 1800;
      const dur = 0.08 + Math.random() * 0.12;
      this._playFMNote({
        startTime: cursor,
        duration: dur,
        fStart: base,
        fEnd: base * (0.85 + Math.random() * 0.45),
        modFreq: 28 + Math.random() * 45,
        modDepth: 160 + Math.random() * 240,
        gainPeak: 0.14,
        pan,
      });
      cursor += dur + 0.04 + Math.random() * 0.07;
    }
  }

  _playTropicalTrill() {
    const now = this.ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.8;
    const base = 1800 + Math.random() * 2200;
    for (let i = 0; i < 6; i++) {
      this._playFMNote({
        startTime: now + i * 0.065,
        duration: 0.055,
        fStart: base + (i % 2 === 0 ? 320 : -180),
        fEnd: base + 120,
        modFreq: 65,
        modDepth: 280,
        gainPeak: 0.13,
        pan,
      });
    }
  }

  playBirdCall(speciesId, strength = 0.8) {
    try {
      if (!this.isInitialized) this.init();
      if (!this.ctx) return;
      this.resume();

      const now = this.ctx.currentTime;
      const pan = (Math.random() * 2 - 1) * 0.35;

      if (speciesId === 'falcon') {
        for (let i = 0; i < 3; i++) {
          this._playFMNote({
            startTime: now + i * 0.24,
            duration: 0.19,
            fStart: 3200 - i * 140,
            fEnd: 2150,
            modFreq: 52,
            modDepth: 360,
            gainPeak: 0.24 * strength,
            type: 'triangle',
            pan,
          });
        }
      } else if (speciesId === 'hummingbird') {
        for (let i = 0; i < 5; i++) {
          this._playFMNote({
            startTime: now + i * 0.075,
            duration: 0.06,
            fStart: 5400 + Math.random() * 900,
            fEnd: 6200,
            modFreq: 95,
            modDepth: 420,
            gainPeak: 0.16 * strength,
            pan,
          });
        }
      } else if (speciesId === 'seagull') {
        this._playFMNote({
          startTime: now,
          duration: 0.42,
          fStart: 1350,
          fEnd: 2250,
          modFreq: 22,
          modDepth: 110,
          gainPeak: 0.2 * strength,
          type: 'triangle',
          pan,
        });
        this._playFMNote({
          startTime: now + 0.44,
          duration: 0.38,
          fStart: 2100,
          fEnd: 1150,
          modFreq: 18,
          modDepth: 95,
          gainPeak: 0.17 * strength,
          type: 'triangle',
          pan,
        });
      } else if (speciesId === 'owl') {
        this._playFMNote({
          startTime: now,
          duration: 0.55,
          fStart: 390,
          fEnd: 350,
          modFreq: 5.5,
          modDepth: 14,
          gainPeak: 0.28 * strength,
          pan,
        });
        this._playFMNote({
          startTime: now + 0.78,
          duration: 0.28,
          fStart: 410,
          fEnd: 375,
          modFreq: 6,
          modDepth: 12,
          gainPeak: 0.24 * strength,
          pan,
        });
        this._playFMNote({
          startTime: now + 1.12,
          duration: 0.48,
          fStart: 380,
          fEnd: 325,
          modFreq: 5,
          modDepth: 16,
          gainPeak: 0.26 * strength,
          pan,
        });
      }
    } catch (err) {
      this._notifyError('Ошибка воспроизведения голоса', err);
    }
  }

  setLayerVolume(layerName, value) {
    const clamped = Math.max(0, Math.min(1, value));
    if (!this.layers[layerName]) return;
    this.layers[layerName].volume = clamped;

    try {
      if (this.isInitialized && this.ctx && this.layers[layerName].gain) {
        const now = this.ctx.currentTime;
        this.layers[layerName].gain.gain.cancelScheduledValues(now);
        this.layers[layerName].gain.gain.setTargetAtTime(clamped, now, 0.08);
      }
    } catch (_) {}
  }

  applyPreset(biomeId) {
    this.currentBiome = biomeId;
    const preset = BIOME_AUDIO_PRESETS[biomeId];
    if (!preset) return preset;

    for (const [key, val] of Object.entries(preset)) {
      this.setLayerVolume(key, val);
    }
    return preset;
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    try {
      if (this.isInitialized && this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.85, now, 0.06);
      }
    } catch (_) {}
    return this.isMuted;
  }

  getFrequencyData() {
    try {
      if (!this.isInitialized || !this.analyser || !this.freqData) return null;
      this.analyser.getByteFrequencyData(this.freqData);
      return this.freqData;
    } catch (_) {
      return null;
    }
  }
}

/**
 * Tiny WebAudio synth: no assets needed.
 * Engine / prop drone, wind rush, crash noise and UI blips.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 1; // 0-1 master volume
    this.music = 1; // 0-1 music bus
    this.effects = 1; // 0-1 effects bus
    this.engine = 1; // 0-1 engine/wind/prop sub-bus
    this.musicNodes = null;
    this.ready = false;
    this.state = { mode: 'intro', kind: 'plane', throttle: 0, speed: 0 };
  }

  setVolume(v) {
    const vol = Math.max(0, Math.min(1, Number(v)));
    this.volume = Number.isFinite(vol) ? vol : 1;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  unlock() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this._build();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  _noiseBuffer(seconds = 2) {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(ctx.destination);

    // Buses separados: música y efectos, cada uno colgando del volumen general.
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.music;
    this.musicGain.connect(this.master);
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.effects;
    this.sfxGain.connect(this.master);
    // Sonido continuo de motor, viento y hélices: canal propio dentro de efectos.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = this.engine;
    this.engineGain.connect(this.sfxGain);

    // Engine drone: two oscillators -> lowpass -> gain
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 900;
    this.engFilter.Q.value = 1.2;
    this.oscA = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscA.frequency.value = 70;
    this.oscB = ctx.createOscillator();
    this.oscB.type = 'square';
    this.oscB.frequency.value = 141;
    this.oscBGain = ctx.createGain();
    this.oscBGain.gain.value = 0.22;
    this.oscA.connect(this.engFilter);
    this.oscB.connect(this.oscBGain).connect(this.engFilter);
    this.engFilter.connect(this.engGain).connect(this.engineGain);
    this.oscA.start();
    this.oscB.start();

    // LFO for combustion/prop wobble
    this.lfo = ctx.createOscillator();
    this.lfo.type = 'sine';
    this.lfo.frequency.value = 18;
    this.lfoGain = ctx.createGain();
    // Arranca en 0: la modulación se activa solo mientras el motor suena en vuelo.
    this.lfoGain.gain.value = 0;
    this.lfo.connect(this.lfoGain).connect(this.engGain.gain);
    this.lfo.start();

    // Wind noise
    const noiseBuf = this._noiseBuffer(2.5);
    this.noiseSrc = ctx.createBufferSource();
    this.noiseSrc.buffer = noiseBuf;
    this.noiseSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 650;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.noiseSrc.connect(this.windFilter).connect(this.windGain).connect(this.engineGain);
    this.noiseSrc.start();

    // Second noise path for motor buzz / propeller roar
    this.motorSrc = ctx.createBufferSource();
    this.motorSrc.buffer = noiseBuf;
    this.motorSrc.loop = true;
    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'bandpass';
    this.motorFilter.frequency.value = 1400;
    this.motorFilter.Q.value = 2.6;
    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorSrc.playbackRate.value = 1.3;
    this.motorSrc.connect(this.motorFilter).connect(this.motorGain).connect(this.engineGain);
    this.motorSrc.start();

    this.ready = true;
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  /** Update continuous sounds. */
  update(state) {
    this.state = state;
    if (!this.ready || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const isQuad = state.kind === 'quad';
    const mode = state.activeAircraft ? state.mode : 'silent';
    const thr = Math.max(0, Math.min(1, state.throttle || 0));
    const speed = Math.max(0, state.speed || 0);

    const flying = mode === 'flight' && !state.paused;
    if (flying) {
      if (isQuad) {
        const f = 120 + thr * 520;
        const base = 0.035 + thr * 0.11;
        this.oscA.frequency.setTargetAtTime(f, t, 0.05);
        this.oscB.frequency.setTargetAtTime(f * 2.02, t, 0.05);
        this.engFilter.frequency.setTargetAtTime(700 + thr * 2500, t, 0.08);
        this.engGain.gain.setTargetAtTime(base, t, 0.07);
        this.oscBGain.gain.setTargetAtTime(0.28, t, 0.1);
        this.lfo.frequency.setTargetAtTime(24 + thr * 40, t, 0.08);
        this.lfoGain.gain.setTargetAtTime(base * 0.35, t, 0.1);
        this.motorFilter.frequency.setTargetAtTime(900 + thr * 2200, t, 0.08);
        this.motorGain.gain.setTargetAtTime(0.03 + thr * 0.1, t, 0.08);
        this.motorSrc.playbackRate.setTargetAtTime(0.9 + thr * 0.9, t, 0.1);
        this.windGain.gain.setTargetAtTime(Math.min(0.14, speed * 0.007), t, 0.15);
        this.windFilter.frequency.setTargetAtTime(500 + speed * 22, t, 0.15);
      } else {
        const f = 42 + thr * 110 + speed * 0.9;
        const base = 0.025 + thr * 0.12;
        this.oscA.frequency.setTargetAtTime(f, t, 0.06);
        this.oscB.frequency.setTargetAtTime(f * 2.01, t, 0.06);
        this.engFilter.frequency.setTargetAtTime(380 + thr * 1300 + speed * 12, t, 0.1);
        this.engGain.gain.setTargetAtTime(base, t, 0.08);
        this.oscBGain.gain.setTargetAtTime(0.3 + thr * 0.25, t, 0.1);
        this.lfo.frequency.setTargetAtTime(10 + thr * 36 + speed * 0.4, t, 0.1);
        this.lfoGain.gain.setTargetAtTime(base * (0.3 + thr * 0.2), t, 0.1);
        this.motorFilter.frequency.setTargetAtTime(500 + thr * 900, t, 0.1);
        this.motorGain.gain.setTargetAtTime(0.008 + thr * 0.035, t, 0.1);
        this.motorSrc.playbackRate.setTargetAtTime(0.6 + thr * 0.5, t, 0.12);
        this.windGain.gain.setTargetAtTime(Math.min(0.2, speed * 0.008), t, 0.15);
        this.windFilter.frequency.setTargetAtTime(420 + speed * 26, t, 0.15);
      }
    } else {
      // En tierra / pausa / intro: silencio total (sin zumbido de motor ni viento de fondo).
      this.engGain.gain.setTargetAtTime(0, t, 0.12);
      this.lfoGain.gain.setTargetAtTime(0, t, 0.12);
      this.motorGain.gain.setTargetAtTime(0, t, 0.12);
      this.windGain.gain.setTargetAtTime(0, t, 0.15);
      this.windFilter.frequency.setTargetAtTime(350, t, 0.3);
    }
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, 0.06);
  }

  blip(freq = 640, duration = 0.07, type = 'sine', vol = 0.12) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.min(vol * this.volume, 1), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + duration + 0.03);
  }

  setMusicVolume(v) {
    const vol = Math.max(0, Math.min(1, Number(v)));
    this.music = Number.isFinite(vol) ? vol : 1;
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(this.music, this.ctx.currentTime, 0.04);
  }

  setEffectsVolume(v) {
    const vol = Math.max(0, Math.min(1, Number(v)));
    this.effects = Number.isFinite(vol) ? vol : 1;
    if (this.sfxGain && this.ctx) this.sfxGain.gain.setTargetAtTime(this.effects, this.ctx.currentTime, 0.04);
  }

  setEngineVolume(v) {
    const vol = Math.max(0, Math.min(1, Number(v)));
    this.engine = Number.isFinite(vol) ? vol : 1;
    if (this.engineGain && this.ctx) this.engineGain.gain.setTargetAtTime(this.engine, this.ctx.currentTime, 0.04);
  }

  /** Pad ambiental suave para el menú (canal de música). */
  startMusic() {
    if (!this.ctx) return;
    if (!this.musicNodes) {
      const ctx = this.ctx;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.7;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      [110, 164.81, 220, 277.18].forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = i % 2 ? 'sine' : 'triangle';
        o.frequency.value = f;
        o.detune.value = i * 4 - 6;
        o.connect(filter);
        o.start();
      });
      filter.connect(gain).connect(this.musicGain);
      this.musicNodes = gain;
    }
    this.musicNodes.gain.setTargetAtTime(0.045, this.ctx.currentTime, 1.2);
  }

  stopMusic() {
    if (this.musicNodes && this.ctx) this.musicNodes.gain.setTargetAtTime(0, this.ctx.currentTime, 0.6);
  }

  click() { this.blip(720, 0.045, 'triangle', 0.08 * this.volume); }
  confirm() { this.blip(520, 0.07, 'sine', 0.1 * this.volume); setTimeout(() => this.blip(780, 0.09, 'sine', 0.09 * this.volume), 60); }
  error() { this.blip(190, 0.16, 'square', 0.07 * this.volume); }

  crash() {
    if (!this.ready || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // noise burst
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.8);
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1800, t);
    flt.frequency.exponentialRampToValueAtTime(140, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.45 * this.volume, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
    src.connect(flt).connect(g).connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.7);
    // low thump
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.35);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.38 * this.volume, t + 0.012);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(og).connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.5);
  }
}

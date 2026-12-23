/**
 * Bandas sonoras del menú, sintetizadas con WebAudio (sin archivos de audio).
 *
 * Cada pista es un bucle de 4 compases de 16 pasos: acordes de pad, arpegio,
 * bajo, melodía suelta y alguna percusión. `stepEvents` es puro (sin audio)
 * para poder probarlo; `MenuMusic` es el reproductor.
 */

const NOTE = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const N = null; // paso vacío

const TRACKS = {
  aerodromo: {
    id: 'aerodromo',
    label: 'Aeródromo',
    bpm: 78,
    // Am7 · Fmaj7 · Cmaj7 · G6
    chords: [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [48, 52, 55, 59],
      [55, 59, 62, 64],
    ],
    arp: [0, N, N, 2, N, N, 1, N, 3, N, N, 2, N, N, 1, N],
    arpShift: 12,
    bass: [0.8, N, N, N, N, N, N, N, 0.5, N, N, N, N, N, N, N],
    lead: [
      { step: 6, midi: 76, dur: 4 },
      { step: 14, midi: 72, dur: 3 },
    ],
    drums: [N, N, N, N, N, N, N, N, N, N, N, N, N, N, N, N],
    padVel: 0.5,
    arpVel: 0.26,
    bassVel: 0.4,
    leadVel: 0.2,
  },

  despegue: {
    id: 'despegue',
    label: 'Despegue',
    bpm: 104,
    // Dm · Bb · F · C
    chords: [
      [50, 53, 57, 60],
      [46, 50, 53, 57],
      [53, 57, 60, 65],
      [48, 52, 55, 60],
    ],
    arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 0, 1],
    arpShift: 12,
    bass: [0.9, N, 0.45, N, 0.6, N, 0.45, N, 0.9, N, 0.45, N, 0.6, N, 0.45, N],
    lead: [],
    drums: [
      'k', N, N, N, 'k', N, N, N, 'k', N, N, N, 'k', N, N, N,
    ],
    hats: [N, 'h', N, 'h', N, 'h', N, 'h', N, 'h', N, 'h', N, 'h', N, 'h'],
    padVel: 0.32,
    arpVel: 0.2,
    bassVel: 0.42,
    leadVel: 0.2,
  },

  nocturno: {
    id: 'nocturno',
    label: 'Vuelo nocturno',
    bpm: 66,
    // Em7 · Cmaj7 · Am · B7
    chords: [
      [52, 55, 59, 62],
      [48, 52, 55, 59],
      [45, 48, 52, 57],
      [47, 51, 54, 57],
    ],
    arp: [N, N, N, N, N, 0, N, N, N, N, 2, N, N, N, N, N],
    arpShift: 24,
    bass: [0.6, N, N, N, N, N, N, N, 0.35, N, N, N, N, N, N, N],
    lead: [{ step: 8, midi: 74, dur: 6 }],
    drums: [N, N, N, N, N, N, N, N, N, N, N, N, N, N, N, N],
    padVel: 0.55,
    arpVel: 0.22,
    bassVel: 0.36,
    leadVel: 0.18,
  },

  acrobacia: {
    id: 'acrobacia',
    label: 'Acrobacia',
    bpm: 124,
    // Am · F · C · G
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [48, 52, 55],
      [55, 59, 62],
    ],
    arp: [0, 2, 1, 2, 0, 2, 1, 3, 2, 1, 0, 1, 2, 3, 2, 1],
    arpShift: 12,
    bass: [0.9, N, 0.5, N, 0.7, N, 0.5, N, 0.9, N, 0.5, N, 0.7, N, 0.5, N],
    lead: [],
    drums: [
      'k', N, N, N, 'k', N, N, N, 'k', N, N, N, 'k', N, N, N,
    ],
    hats: [N, N, 'h', N, N, N, 'h', N, N, N, 'h', N, N, N, 'h', N],
    padVel: 0.26,
    arpVel: 0.18,
    bassVel: 0.4,
    leadVel: 0.2,
  },

  horizonte: {
    id: 'horizonte',
    label: 'Horizonte',
    bpm: 88,
    // C · G · Am · F
    chords: [
      [48, 52, 55, 60],
      [47, 50, 55, 59],
      [45, 48, 52, 57],
      [41, 45, 48, 53],
    ],
    arp: [0, N, 1, N, 2, N, 3, N, 2, N, 1, N, 0, N, 2, N],
    arpShift: 12,
    bass: [0.7, N, N, N, N, N, N, N, 0.4, N, N, N, N, N, N, N],
    lead: [
      { step: 4, midi: 79, dur: 3 },
      { step: 12, midi: 76, dur: 3 },
    ],
    drums: [N, N, N, N, N, N, N, N, N, N, N, N, N, N, N, N],
    padVel: 0.45,
    arpVel: 0.24,
    bassVel: 0.38,
    leadVel: 0.2,
  },
};

export const MUSIC_TRACKS = Object.values(TRACKS).map(({ id, label }) => ({ id, label }));

export function getTrack(id) {
  return TRACKS[id] || null;
}

/**
 * Eventos musicales de un paso global (16 pasos por compás).
 * Cada evento: { inst, notes, dur (en pasos), vel }.
 */
export function stepEvents(track, step) {
  const events = [];
  if (!track || !Array.isArray(track.chords) || !track.chords.length) return events;
  const s = ((step % 16) + 16) % 16;
  const bars = track.chords.length;
  const bar = ((Math.floor(step / 16) % bars) + bars) % bars;
  const chord = track.chords[bar];

  if (s === 0) events.push({ inst: 'pad', notes: [...chord], dur: 16, vel: track.padVel });

  const a = track.arp?.[s];
  if (a != null) {
    const tone = chord[a % chord.length] + 12 * Math.floor(a / chord.length) + (track.arpShift || 0);
    events.push({ inst: 'pluck', notes: [tone], dur: 2, vel: track.arpVel });
  }

  const b = track.bass?.[s];
  if (b != null) events.push({ inst: 'bass', notes: [chord[0] - 12], dur: 4, vel: track.bassVel * b });

  for (const l of track.lead || []) {
    if (l.step === s) events.push({ inst: 'bell', notes: [l.midi], dur: l.dur, vel: track.leadVel });
  }

  if (track.drums?.[s] === 'k') events.push({ inst: 'kick', notes: [], dur: 1, vel: 0.5 });
  if (track.hats?.[s] === 'h') events.push({ inst: 'hat', notes: [], dur: 1, vel: s % 4 === 2 ? 0.1 : 0.06 });

  return events;
}

/* ------------------------------------------------------------------------- */
/*  Reproductor                                                                */
/* ------------------------------------------------------------------------- */

export class MenuMusic {
  /**
   * @param {AudioContext} ctx
   * @param {AudioNode} dest salida (canal de música del AudioEngine)
   */
  constructor(ctx, dest) {
    this.ctx = ctx;
    this.track = null;
    this.playing = false;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
    this.noise = null;

    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(dest);

    // Eco suave con realimentación filtrada para dar aire.
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = 0.29;
    this.feedback = ctx.createGain();
    this.feedback.gain.value = 0.32;
    this.delayFilter = ctx.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 2200;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.22;
    this.send = ctx.createGain();
    this.send.gain.value = 1;
    this.send.connect(this.delay);
    this.delay.connect(this.delayFilter).connect(this.feedback).connect(this.delay);
    this.delay.connect(this.wet).connect(dest);
  }

  play(trackId) {
    if (trackId && TRACKS[trackId]) this.track = TRACKS[trackId];
    if (!this.track) this.track = TRACKS[MUSIC_TRACKS[0].id];
    if (!this.playing) {
      this.playing = true;
      this.step = 0;
      this.nextTime = this.ctx.currentTime + 0.08;
      this.timer = setInterval(() => this._tick(), 60);
    }
    this.bus.gain.setTargetAtTime(1, this.ctx.currentTime, 0.5);
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    this.bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
  }

  setTrack(id) {
    if (!TRACKS[id] || (this.track && this.track.id === id)) return;
    this.track = TRACKS[id];
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
  }

  get trackId() {
    return this.track?.id || null;
  }

  _tick() {
    if (!this.playing || !this.track) return;
    const now = this.ctx.currentTime;
    const stepDur = 60 / this.track.bpm / 4;
    while (this.nextTime < now + 0.35) {
      for (const ev of stepEvents(this.track, this.step)) this._playEvent(ev, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step += 1;
    }
  }

  _playEvent(ev, time, stepDur) {
    const dur = ev.dur * stepDur;
    switch (ev.inst) {
      case 'pad':
        this._pad(time, ev.notes, Math.max(1, dur), ev.vel);
        break;
      case 'pluck':
        this._voice(time, NOTE(ev.notes[0]), Math.max(0.12, dur), ev.vel, { filter: 2400, send: 0.6 });
        break;
      case 'bass':
        this._voice(time, NOTE(ev.notes[0]), Math.max(dur, 0.25), ev.vel, {
          type: 'sine',
          attack: 0.012,
          filter: 420,
          send: 0.08,
        });
        break;
      case 'bell':
        this._voice(time, NOTE(ev.notes[0]), Math.max(dur, 0.6), ev.vel, {
          type: 'sine',
          filter: 3200,
          send: 0.8,
        });
        break;
      case 'kick':
        this._kick(time);
        break;
      case 'hat':
        this._hat(time, ev.vel);
        break;
      default:
        break;
    }
  }

  _voice(time, freq, dur, vel, { type = 'triangle', attack = 0.01, filter = 1600, send = 0.4 } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, time);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(filter, time);
    const peak = Math.max(0.0002, vel);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(peak, time + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(f).connect(g).connect(this.bus);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s).connect(this.send);
    }
    o.start(time);
    o.stop(time + dur + 0.05);
  }

  _pad(time, notes, dur, vel) {
    const per = vel / Math.max(1, notes.length);
    for (const n of notes) {
      this._voice(time, NOTE(n), dur * 1.15, per * 0.5, {
        attack: Math.min(1.4, dur * 0.5),
        filter: 900,
        send: 0.4,
      });
      this._voice(time, NOTE(n) * 1.003, dur * 1.15, per * 0.35, {
        type: 'sine',
        attack: Math.min(1.6, dur * 0.5),
        filter: 1200,
        send: 0.4,
      });
    }
  }

  _kick(time) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, time);
    o.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(0.5, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    o.connect(g).connect(this.bus);
    o.start(time);
    o.stop(time + 0.2);
  }

  _noiseBuffer() {
    if (this.noise) return this.noise;
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;
    return buf;
  }

  _hat(time, vel) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer();
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, vel), time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
    src.connect(f).connect(g).connect(this.bus);
    src.start(time);
    src.stop(time + 0.06);
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { MUSIC_TRACKS, getTrack, stepEvents } from '../src/audio/music.js';

test('MUSIC_TRACKS: hay varias bandas con id único y etiqueta', () => {
  assert.ok(MUSIC_TRACKS.length >= 4);
  const ids = new Set(MUSIC_TRACKS.map((t) => t.id));
  assert.equal(ids.size, MUSIC_TRACKS.length);
  for (const t of MUSIC_TRACKS) {
    assert.equal(typeof t.id, 'string');
    assert.ok(t.id.length > 0);
    assert.ok(t.label.length > 0);
    assert.ok(getTrack(t.id), `la pista ${t.id} debe existir`);
  }
});

test('getTrack: id desconocido devuelve null', () => {
  assert.equal(getTrack('no-existe'), null);
  assert.equal(getTrack(undefined), null);
});

test('stepEvents: sin pista no hay eventos', () => {
  assert.deepEqual(stepEvents(null, 0), []);
  assert.deepEqual(stepEvents(undefined, 5), []);
});

test('stepEvents: el primer paso de cada compás lleva pad con el acorde', () => {
  for (const { id } of MUSIC_TRACKS) {
    const track = getTrack(id);
    const ev = stepEvents(track, 0);
    const pad = ev.find((e) => e.inst === 'pad');
    assert.ok(pad, `la pista ${id} debe tener pad en el paso 0`);
    assert.deepEqual(pad.notes, track.chords[0]);
    // El pad no se repite a mitad de compás.
    assert.equal(stepEvents(track, 4).some((e) => e.inst === 'pad'), false);
  }
});

test('stepEvents: el acorde del pad cambia de compás en adelante', () => {
  const track = getTrack('aerodromo');
  const bar1 = stepEvents(track, 16).find((e) => e.inst === 'pad');
  assert.deepEqual(bar1.notes, track.chords[1]);
});

test('stepEvents: eventos bien formados (instancia, notas enteras, duración y volumen)', () => {
  const valid = new Set(['pad', 'pluck', 'bass', 'bell', 'kick', 'hat']);
  for (const { id } of MUSIC_TRACKS) {
    const track = getTrack(id);
    for (let step = 0; step < 64; step++) {
      for (const ev of stepEvents(track, step)) {
        assert.ok(valid.has(ev.inst), `${id}: instancia ${ev.inst}`);
        assert.ok(Array.isArray(ev.notes));
        for (const n of ev.notes) {
          assert.ok(Number.isInteger(n), `${id}: nota ${n}`);
          assert.ok(n >= 20 && n <= 100, `${id}: nota fuera de rango ${n}`);
        }
        assert.ok(ev.dur > 0);
        assert.ok(ev.vel > 0 && ev.vel <= 1, `${id}: volumen ${ev.vel}`);
      }
    }
  }
});

test('stepEvents: el bajo toca la raíz una octava por debajo del acorde', () => {
  const track = getTrack('despegue');
  const bass = stepEvents(track, 0).find((e) => e.inst === 'bass');
  assert.ok(bass);
  assert.deepEqual(bass.notes, [track.chords[0][0] - 12]);
});

test('stepEvents: pasos negativos o muy altos se envuelven en el bucle', () => {
  const track = getTrack('horizonte');
  assert.deepEqual(stepEvents(track, -16), stepEvents(track, 48));
  assert.deepEqual(stepEvents(track, 64), stepEvents(track, 0));
  assert.deepEqual(stepEvents(track, 17), stepEvents(track, 17 + 64));
});

test('stepEvents: solo las pistas con percusión tienen golpes de batería', () => {
  const withDrums = MUSIC_TRACKS.filter(({ id }) => {
    const track = getTrack(id);
    for (let step = 0; step < 16; step++) {
      if (stepEvents(track, step).some((e) => e.inst === 'kick' || e.inst === 'hat')) return true;
    }
    return false;
  }).map((t) => t.id);
  assert.deepEqual(withDrums.sort(), ['acrobacia', 'despegue']);
});

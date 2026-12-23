import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENERAL_DEFAULTS,
  GENERAL_KEY,
  RESOLUTION_PRESETS,
  normalizeGeneral,
  loadGeneral,
  saveGeneral,
  resolutionScale,
} from '../src/settings/general.js';
import { MUSIC_TRACKS } from '../src/audio/music.js';

const fakeStorage = () => {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    data,
  };
};

test('normalizeGeneral: empty input returns the defaults', () => {
  assert.deepEqual(normalizeGeneral(undefined), { ...GENERAL_DEFAULTS });
  assert.deepEqual(normalizeGeneral(null), { ...GENERAL_DEFAULTS });
  assert.deepEqual(normalizeGeneral({}), { ...GENERAL_DEFAULTS });
});

test('normalizeGeneral: clamps numeric values into range', () => {
  const s = normalizeGeneral({ brightness: 9, music: -1, effects: 4, drawDistance: 0.01 });
  assert.equal(s.brightness, 1.6);
  assert.equal(s.music, 0);
  assert.equal(s.effects, 1);
  assert.equal(s.drawDistance, 0.3);
});

test('normalizeGeneral: rejects non-numeric and unknown resolution values', () => {
  const s = normalizeGeneral({ brightness: 'brillante', music: null, effects: NaN, resolution: 'ultra' });
  assert.equal(s.brightness, GENERAL_DEFAULTS.brightness);
  assert.equal(s.music, GENERAL_DEFAULTS.music);
  assert.equal(s.effects, GENERAL_DEFAULTS.effects);
  assert.equal(s.resolution, 'normal');
});

test('normalizeGeneral: keeps a valid resolution preset', () => {
  for (const preset of RESOLUTION_PRESETS) {
    assert.equal(normalizeGeneral({ resolution: preset.id }).resolution, preset.id);
  }
});

test('normalizeGeneral: banda válida se conserva, desconocida vuelve al valor por defecto', () => {
  for (const t of MUSIC_TRACKS) {
    assert.equal(normalizeGeneral({ band: t.id }).band, t.id);
  }
  assert.equal(normalizeGeneral({ band: 'no-existe' }).band, GENERAL_DEFAULTS.band);
  assert.equal(normalizeGeneral({ band: 42 }).band, GENERAL_DEFAULTS.band);
});

test('loadGeneral: without storage returns the defaults', () => {
  assert.deepEqual(loadGeneral(null), { ...GENERAL_DEFAULTS });
});

test('loadGeneral: reads and normalizes what was stored', () => {
  const storage = fakeStorage();
  storage.setItem(GENERAL_KEY, JSON.stringify({ brightness: 1.3, resolution: 'low' }));
  const s = loadGeneral(storage);
  assert.equal(s.brightness, 1.3);
  assert.equal(s.resolution, 'low');
  assert.equal(s.music, GENERAL_DEFAULTS.music);
});

test('loadGeneral: broken JSON falls back to the defaults', () => {
  const storage = fakeStorage();
  storage.setItem(GENERAL_KEY, '{no json');
  assert.deepEqual(loadGeneral(storage), { ...GENERAL_DEFAULTS });
});

test('saveGeneral: stores the normalized settings as JSON', () => {
  const storage = fakeStorage();
  saveGeneral(storage, { brightness: 5, resolution: 'high' });
  const saved = JSON.parse(storage.data.get(GENERAL_KEY));
  assert.equal(saved.brightness, 1.6);
  assert.equal(saved.resolution, 'high');
  assert.equal(saved.effects, GENERAL_DEFAULTS.effects);
});

test('saveGeneral: survives a storage that throws', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
  };
  assert.doesNotThrow(() => saveGeneral(storage, {}));
});

test('resolutionScale: returns the preset scale, 1 for unknown ids', () => {
  for (const preset of RESOLUTION_PRESETS) assert.equal(resolutionScale(preset.id), preset.scale);
  assert.equal(resolutionScale('nope'), 1);
});

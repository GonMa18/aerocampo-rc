import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveActionSources, ACTIONS } from '../src/input/actions.js';
import { resolvePadButtons, DEFAULT_CONTROLLER_SETTINGS, DEFAULT_KEYBOARD_SETTINGS } from '../src/input/controller.js';

const stdButtons = resolvePadButtons(DEFAULT_CONTROLLER_SETTINGS, true);
const rcButtons = resolvePadButtons(DEFAULT_CONTROLLER_SETTINGS, false);

const resolve = (id, context, extra = {}) => resolveActionSources(id, context, {
  keyboardSettings: DEFAULT_KEYBOARD_SETTINGS,
  padButtons: stdButtons,
  padStandard: true,
  ...extra,
});

test('cameraCycle a pie: C, círculo y R2', () => {
  assert.deepEqual(resolve('cameraCycle', 'walk'), { keys: ['KeyC'], buttons: [1, 7] });
});

test('cameraCycle en vuelo: tecla configurada y R2', () => {
  assert.deepEqual(resolve('cameraCycle', 'flight'), { keys: ['KeyC'], buttons: [7] });
  assert.deepEqual(
    resolve('cameraCycle', 'flight', { keyboardSettings: { ...DEFAULT_KEYBOARD_SETTINGS, cycleCamera: 'KeyV' } }),
    { keys: ['KeyV'], buttons: [7] },
  );
});

test('startFlight a pie: E, triángulo y L2', () => {
  assert.deepEqual(resolve('startFlight', 'walk'), { keys: ['KeyE'], buttons: [3, 6] });
});

test('jump a pie: Espacio y X; nada en vuelo', () => {
  assert.deepEqual(resolve('jump', 'walk'), { keys: ['Space'], buttons: [0] });
  assert.deepEqual(resolve('jump', 'flight'), { keys: [], buttons: [] });
});

test('retry en vuelo: el triángulo no actúa si es el botón de ángulo abajo', () => {
  const withAngle3 = { ...stdButtons, angleDownButton: 3 };
  const { buttons } = resolve('retry', 'flight', { padButtons: withAngle3 });
  assert.ok(!buttons.includes(3), 'no debe reaparecer con triángulo');
  assert.ok(buttons.includes(6));
  // Sin esa colisión, el triángulo sí reaparece.
  assert.ok(resolve('retry', 'flight').buttons.includes(3));
});

test('botón de modo: solo en mando estándar', () => {
  assert.deepEqual(resolve('modeButton', 'flight', { padButtons: rcButtons, padStandard: false }).buttons, []);
  assert.deepEqual(resolve('modeButton', 'flight').buttons, [5]);
});

test('ángulo con botones: solo en mando estándar; en emisora RC B6/B7 no bajan ni suben ángulo', () => {
  const rc = { padButtons: rcButtons, padStandard: false };
  assert.deepEqual(resolve('angleDown', 'flight', rc).buttons, []);
  assert.deepEqual(resolve('angleUp', 'flight', rc).buttons, []);
  assert.deepEqual(resolve('angleDown', 'flight').buttons, [13]);
  assert.deepEqual(resolve('angleUp', 'flight').buttons, [12]);
});

test('fuentes duplicadas se deduplican', () => {
  const { buttons } = resolve('startFlight', 'walk', { padButtons: { ...stdButtons, retryButton: 3 } });
  assert.deepEqual(buttons, [3]);
});

test('acción o contexto desconocidos devuelven vacío', () => {
  assert.deepEqual(resolve('noExiste', 'walk'), { keys: [], buttons: [] });
  assert.deepEqual(resolve('jump', 'noExiste'), { keys: [], buttons: [] });
  assert.ok(Object.keys(ACTIONS).length > 0);
});

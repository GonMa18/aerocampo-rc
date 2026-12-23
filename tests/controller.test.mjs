import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMapping,
  computeControls,
  makeCustomMapping,
  detectAxisMove,
  PRESET_DEFS,
  DEFAULT_CONTROLLER_SETTINGS,
  resolveFlightModeChannel,
  resolveVtolChannel,
  characterControlsFromPad,
  keyboardFlightControls,
  combineFlightControls,
  KEYBOARD_ACTIONS,
  DEFAULT_KEYBOARD_SETTINGS,
  keyboardKeyLabel,
  loadKeyboardSettings,
  saveKeyboardSettings,
} from '../src/input/controller.js';

const gp = (axes, mapping = 'standard') => ({ axes, mapping });

test('standard gamepad: centered throttle is zero by default', () => {
  const m = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([0, 0, 0, 0]));
  assert.equal(m.id, 'standard');
  assert.equal(m.throttleCenterZero, true);
  const c = computeControls(m, gp([0, 0, 0, 0]));
  assert.equal(c.throttle, 0);
  assert.equal(c.roll, 0);
  assert.equal(c.pitch, 0);
  assert.equal(c.yaw, 0);
  assert.equal(c.moveForward, 0);
});

test('standard gamepad: full throttle, right roll, nose up, yaw right', () => {
  const m = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([0, 0, 0, 0]));
  // axis 1 = -1 (stick fully up), axis 2 = +1 (right stick right), axis 3 = +1 (right stick down), axis 0 = +1
  const c = computeControls(m, gp([1, -1, 1, 1]));
  assert.equal(c.throttle, 1);
  assert.equal(c.roll, 1);
  // Cabeceo invertido por defecto: stick abajo (+1) da morro arriba.
  assert.equal(c.pitch, 1);
  assert.equal(c.yaw, 1);
  // idle stick positions -> zero throttle
  const low = computeControls(m, gp([0, 1, 0, 0]));
  assert.equal(low.throttle, 0);
});

test('RC AETR mapping: throttle axis 2, roll 0, pitch 1, yaw 3', () => {
  const m = buildMapping({ mode: 'rc', invert: {} }, gp([0, 0, 0, 0], ''));
  assert.equal(m.id, 'rc');
  const c = computeControls(m, gp([1, -1, 1, -1], ''));
  assert.equal(c.roll, 1);
  assert.equal(c.pitch, 1); // RC conserva el cabeceo invertido (solo RC)
  assert.equal(c.throttle, 1);
  assert.equal(c.yaw, -1);
  assert.equal(PRESET_DEFS.rc.throttle.axis, 2);
});

test('auto falls back to AETR for non-standard pad and standard for standard pad', () => {
  assert.equal(buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], '')).id, 'rc');
  assert.equal(buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], 'standard')).id, 'standard');
});

test('invert flags and deadzone work', () => {
  const m = buildMapping({ mode: 'standard', invert: { roll: true, pitch: true, yaw: true }, deadzone: 0.1, expo: 0 }, gp([0, 0, 0, 0]));
  const c = computeControls(m, gp([0.05, 0, 0.8, 0.8]));
  assert.equal(c.yaw, 0, 'inside deadzone');
  assert.ok(c.roll < 0, 'roll inverted');
  // El cabeceo viene invertido por defecto: la casilla lo vuelve a invertir.
  assert.ok(c.pitch < 0, 'pitch inverted over the new default');
  const full = computeControls(m, gp([-1, 0, -1, -1]));
  assert.equal(full.roll, 1);
  assert.equal(full.pitch, 1);
  assert.equal(full.yaw, 1);
});

test('makeCustomMapping detects throttle axis and centers sticks', () => {
  const baseline = [0.02, -0.03, 0.01, 0.0];
  const low = [0.02, -0.03, -1, 0.0];
  const high = [0.02, -0.03, 1, 0.0];
  const m = makeCustomMapping({
    baseline, gasLow: low, gasHigh: high,
    rollAxis: 0, rollSign: 1, pitchAxis: 1, pitchSign: -1, yawAxis: 3, yawSign: 1,
  });
  assert.equal(m.throttle.axis, 2);
  assert.equal(m.throttle.lowRaw, -1);
  assert.equal(m.throttle.highRaw, 1);
  const c = computeControls({ ...m, deadzone: 0.07, expo: 0.25 }, gp([1.0, -1.0, 1.0, 1.0]));
  assert.equal(c.throttle, 1);
  assert.ok(c.roll > 0.9);
  assert.ok(c.pitch > 0.9);
  assert.ok(c.yaw > 0.9);
  const idle = computeControls(m, gp(baseline));
  assert.ok(Math.abs(idle.roll) < 1e-6);
  assert.ok(Math.abs(idle.pitch) < 1e-6);
  assert.ok(Math.abs(idle.yaw) < 1e-6);
  assert.ok(idle.throttle > 0.45 && idle.throttle < 0.55);
});

test('detectAxisMove picks the largest moved axis and ignores noise', () => {
  assert.equal(detectAxisMove([0, 0, 0], [0.02, -0.03, 0.01]), null);
  const r = detectAxisMove([0, 0, 0], [0.02, -0.8, 0.01]);
  assert.deepEqual(r, { axis: 1, delta: -0.8 });
  const r2 = detectAxisMove([0, 0, 0], [0.9, 0.5, 0], [0]);
  assert.deepEqual(r2, { axis: 1, delta: 0.5 });
});

test('flight mode axis: default axis 6, configurable, auto button per pad', () => {
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.flightModeAxis, 6);
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.flightModeButton, null);
  const m = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], 'standard'));
  assert.equal(m.flightModeAxis, 6);
  assert.equal(m.flightModeButton, 5);
  const custom = buildMapping({ mode: 'rc', flightModeAxis: 7, flightModeButton: -1 }, gp([], ''));
  assert.equal(custom.flightModeAxis, 7);
  assert.equal(custom.flightModeButton, -1);
});

test('resolveFlightModeChannel: axis position changes, center ignored, no repeated forcing', () => {
  // First observation only records baseline (does not override saved mode).
  const init = resolveFlightModeChannel({ axis: 1 }, null);
  assert.equal(init.mode, null);
  assert.equal(init.axisState, 'acro');

  // Nothing changes => no repeated mode forcing every frame.
  const still = resolveFlightModeChannel({ axis: 1 }, { axisState: init.axisState });
  assert.equal(still.mode, null);

  // Moving the axis down switches to stabilized.
  const down = resolveFlightModeChannel({ axis: -1 }, { axisState: 'acro' });
  assert.equal(down.mode, 'stabilized');
  assert.equal(down.changedBy, 'axis');

  // Centered axis does nothing.
  const center = resolveFlightModeChannel({ axis: 0 }, { axisState: 'stabilized' });
  assert.equal(center.mode, null);
  assert.equal(center.axisState, 'center');

  // Moving back up switches to acro.
  const up = resolveFlightModeChannel({ axis: 1 }, { axisState: 'center' });
  assert.equal(up.mode, 'acro');
  assert.equal(up.changedBy, 'axis');
});

test('VTOL axis: default axis 7, configurable in mapping', () => {
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.vtolAxis, 7);
  const m = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], 'standard'));
  assert.equal(m.vtolAxis, 7);
  const custom = buildMapping({ mode: 'rc', vtolAxis: 5 }, gp([], ''));
  assert.equal(custom.vtolAxis, 5);
  const disabled = buildMapping({ mode: 'auto', vtolAxis: -1 }, gp([], ''));
  assert.equal(disabled.vtolAxis, -1);
});

test('resolveVtolChannel: position channel FW <-> MR, center ignored, no repeats', () => {
  // First observation only sets baseline.
  const init = resolveVtolChannel({ axis: 1 }, null);
  assert.equal(init.mode, null);
  assert.equal(init.axisState, 'mr');

  // Same position => no repeated switching.
  const still = resolveVtolChannel({ axis: 1 }, { axisState: init.axisState });
  assert.equal(still.mode, null);

  // Moving the axis up switches to fixed wing.
  const fw = resolveVtolChannel({ axis: -1 }, { axisState: 'mr' });
  assert.equal(fw.mode, 'fw');
  assert.equal(fw.changedBy, 'axis');

  // Center does nothing.
  const center = resolveVtolChannel({ axis: 0 }, { axisState: 'fw' });
  assert.equal(center.mode, null);
  assert.equal(center.axisState, 'center');

  // Moving down switches to multirotor.
  const mr = resolveVtolChannel({ axis: 1 }, { axisState: 'center' });
  assert.equal(mr.mode, 'mr');
  assert.equal(mr.changedBy, 'axis');

  // No signal / unmapped axis is ignored.
  const none = resolveVtolChannel({ axis: null }, { axisState: 'mr' });
  assert.equal(none.mode, null);
  assert.equal(none.axisState, null);
});

test('VTOL button: auto per pad (PS4 and RC/BETAFPV B4), configurable and disableable', () => {
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.vtolButton, null);
  const std = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], 'standard'));
  assert.equal(std.vtolButton, 4);
  const rc = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], ''));
  assert.equal(rc.vtolButton, 4);
  const custom = buildMapping({ mode: 'rc', vtolButton: 5 }, gp([], ''));
  assert.equal(custom.vtolButton, 5);
  const disabled = buildMapping({ mode: 'auto', vtolButton: -1 }, gp([], ''));
  assert.equal(disabled.vtolButton, -1);
});

test('resolveVtolChannel: button channel works as FW/MR position switch (B4)', () => {
  // First observation sets baseline only (released = fixed wing).
  const init = resolveVtolChannel({ axis: null, button: 0 }, null);
  assert.equal(init.mode, null);
  assert.equal(init.buttonState, 'fw');

  // Holding released does not repeat.
  const still = resolveVtolChannel({ axis: null, button: 0 }, { axisState: null, buttonState: 'fw' });
  assert.equal(still.mode, null);

  // Pressing the button switches to multirotor.
  const pressed = resolveVtolChannel({ axis: null, button: 1 }, { axisState: null, buttonState: 'fw' });
  assert.equal(pressed.mode, 'mr');
  assert.equal(pressed.changedBy, 'button');

  // Staying pressed does nothing.
  const held = resolveVtolChannel({ axis: null, button: 1 }, { axisState: null, buttonState: 'mr' });
  assert.equal(held.mode, null);

  // Releasing returns to fixed wing.
  const released = resolveVtolChannel({ axis: null, button: 0 }, { axisState: null, buttonState: 'mr' });
  assert.equal(released.mode, 'fw');
  assert.equal(released.changedBy, 'button');

  // Axis change still works while the button stays put.
  const axisMove = resolveVtolChannel(
    { axis: -1, button: 1 },
    { axisState: 'mr', buttonState: 'mr' },
  );
  assert.equal(axisMove.mode, 'fw');
  assert.equal(axisMove.changedBy, 'axis');

  // If button and axis change together, the button wins.
  const both = resolveVtolChannel(
    { axis: -1, button: 1 },
    { axisState: 'mr', buttonState: 'fw' },
  );
  assert.equal(both.mode, 'mr');
  assert.equal(both.changedBy, 'button');

  // No button signal is ignored.
  const none = resolveVtolChannel({ axis: null, button: null }, { axisState: 'mr', buttonState: 'mr' });
  assert.equal(none.mode, null);
  assert.equal(none.buttonState, null);
});

test('characterControlsFromPad: throttle/yaw move, pitch/roll rotate the camera', () => {
  // Deadband 0.08 con reescalado: (|v| - 0.08) / (1 - 0.08).
  const std = characterControlsFromPad({ throttle: 1, yaw: 0.5, pitch: 0.4, roll: 0.6 }, 'standard');
  assert.equal(std.forward, 1);
  assert.ok(Math.abs(std.right - 0.45652173913043476) < 1e-9);
  assert.ok(Math.abs(std.lookYaw - -0.5652173913043478) < 1e-9); // roll right -> look right
  // El cabeceo de vuelo va invertido; la cámara mantiene arriba = mirar arriba.
  assert.ok(Math.abs(std.lookPitch - -0.34782608695652173) < 1e-9);
  const idle = characterControlsFromPad({ throttle: 0.5, yaw: 0, pitch: 0, roll: 0 }, 'standard');
  assert.deepEqual(idle, { forward: 0, right: 0, lookYaw: 0, lookPitch: 0 });
  const dead = characterControlsFromPad({ throttle: 0.52, yaw: 0.04, pitch: 0, roll: 0 }, 'standard');
  assert.equal(dead.forward, 0);
  assert.equal(dead.right, 0);

  // RC/custom: gas unipolar (bajo = parado, subir = avanzar); no camina hacia atrás.
  const rc = characterControlsFromPad({ throttle: 0.6, yaw: -0.3, pitch: -0.2, roll: -1 }, 'rc');
  assert.ok(Math.abs(rc.forward - 0.5652173913043478) < 1e-9);
  assert.ok(Math.abs(rc.right - -0.2391304347826087) < 1e-9);
  assert.equal(rc.lookYaw, 1);
  assert.ok(Math.abs(rc.lookPitch - 0.13043478260869565) < 1e-9);

  // Con RC/custom el retroceso no está disponible.
  const rcBack = characterControlsFromPad({ moveForward: -0.8, throttle: 0, yaw: 0, pitch: 0, roll: 0 }, 'rc');
  assert.equal(rcBack.forward, 0);
  // Con mando estándar (PS4/Xbox) el gas centrado sí permite caminar hacia atrás.
  const stdBack = characterControlsFromPad({ moveForward: -0.8, throttle: 0.5, yaw: 0, pitch: 0, roll: 0 }, 'standard');
  assert.equal(stdBack.forward, -0.8);
});

test('throttle center zero: default on standard, off RC, configurable', () => {
  const std = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([0, 0, 0, 0]));
  assert.equal(std.throttleCenterZero, true);
  assert.equal(computeControls(std, gp([0, 0, 0, 0])).throttle, 0);
  assert.equal(computeControls(std, gp([0, -1, 0, 0])).throttle, 1);

  const rc = buildMapping({ mode: 'rc' }, gp([0, 0, 0, 0], ''));
  assert.equal(rc.throttleCenterZero, false);
  assert.equal(computeControls(rc, gp([0, 0, 0, 0], '')).throttle, 0.5);

  const stdNo = buildMapping({ mode: 'standard', throttleCenterZero: false }, gp([0, 0, 0, 0]));
  assert.equal(stdNo.throttleCenterZero, false);
  assert.equal(computeControls(stdNo, gp([0, 0, 0, 0])).throttle, 0.5);

  const rcYes = buildMapping({ mode: 'rc', throttleCenterZero: true }, gp([0, 0, 0, 0], ''));
  assert.equal(rcYes.throttleCenterZero, true);
  assert.equal(computeControls(rcYes, gp([0, 0, 0, 0], '')).throttle, 0);
});

test('button equivalents: PS4 B4 FW/MR, B5 mode, B6 retry, B7 camera, B13/B12 angle, B14/B15 FOV; configurable', () => {
  // Por defecto los botones son automáticos (null) y se resuelven según el tipo de mando.
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.vtolButton, null);
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.flightModeButton, null);
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.angleDownButton, null);
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.angleUpButton, null);
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.fovDownButton, null);
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.fovUpButton, null);
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.retryButton, null);
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.cycleCameraButton, null);

  const std = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([0, 0, 0, 0], 'standard'));
  assert.equal(std.vtolButton, 4);
  assert.equal(std.flightModeButton, 5);
  assert.equal(std.retryButton, 6);
  assert.equal(std.cycleCameraButton, 7);
  assert.equal(std.angleDownButton, 13);
  assert.equal(std.angleUpButton, 12);
  assert.equal(std.fovDownButton, 14);
  assert.equal(std.fovUpButton, 15);

  const rc = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], ''));
  assert.equal(rc.vtolButton, 4);
  assert.equal(rc.retryButton, 3);
  assert.equal(rc.cycleCameraButton, 1);
  // Emisora RC: B6/B7 son el interruptor de 3 posiciones del eje 6; no regulan ángulo/FOV.
  assert.equal(rc.angleDownButton, -1);
  assert.equal(rc.angleUpButton, -1);
  assert.equal(rc.fovDownButton, -1);
  assert.equal(rc.fovUpButton, -1);

  const custom = buildMapping({
    mode: 'standard', flightModeButton: 8, vtolButton: -1, angleDownButton: 9, angleUpButton: 10,
    fovDownButton: 11, fovUpButton: 12, retryButton: 13, cycleCameraButton: 14,
  }, gp([0, 0, 0, 0], 'standard'));
  assert.equal(custom.flightModeButton, 8);
  assert.equal(custom.vtolButton, -1);
  assert.equal(custom.angleDownButton, 9);
  assert.equal(custom.angleUpButton, 10);
  assert.equal(custom.fovDownButton, 11);
  assert.equal(custom.fovUpButton, 12);
  assert.equal(custom.retryButton, 13);
  assert.equal(custom.cycleCameraButton, 14);
});

test('pitch: RC/custom stays inverted (sign -1), standard PS4/Xbox stays +1', () => {
  const custom = makeCustomMapping({
    baseline: [0.02, -0.03, 0.01, 0.0],
    gasLow: [0.02, -0.03, -1, 0.0],
    gasHigh: [0.02, -0.03, 1, 0.0],
    rollAxis: 0, rollSign: 1, pitchAxis: 1, pitchSign: -1, yawAxis: 3, yawSign: 1,
  });
  assert.equal(custom.pitch.sign, -1);
  // Emisora RC no estándar (BETAFPV, mapping ''): conserva el cabeceo invertido.
  const rcMap = buildMapping({ mode: 'custom', custom }, gp([0, 0, 0, 0], ''));
  assert.equal(rcMap.id, 'custom');
  assert.equal(rcMap.pitch.sign, -1);
  const rcCtl = computeControls(rcMap, gp([1, -1, 1, -1], ''));
  assert.ok(rcCtl.pitch > 0.9, 'stick arriba en RC = morro arriba (invertido)');
  // Preset RC: también invertido.
  assert.equal(PRESET_DEFS.rc.pitch.sign, -1);
  // Mando estándar (PS4/Xbox): su pitch no se toca (+1, stick arriba = morro abajo).
  assert.equal(PRESET_DEFS.standard.pitch.sign, 1);
  const stdMap = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([0, 0, 0, 0], 'standard'));
  assert.equal(stdMap.pitch.sign, 1);
  const stdCtl = computeControls(stdMap, gp([1, -1, 1, -1], 'standard'));
  assert.ok(stdCtl.pitch < -0.9, 'stick arriba en mando estándar = morro abajo');
});

test('keyboardFlightControls: WASD flies, arrows pitch/roll; ground view uses IJKL for throttle/yaw', () => {
  const normal = keyboardFlightControls(new Set(['KeyW', 'KeyD', 'ArrowUp', 'ArrowLeft']));
  assert.equal(normal.throttle, 1);
  assert.equal(normal.yaw, 1);
  assert.equal(normal.pitch, -1); // teclado con cabeceo invertido: ↑ = morro abajo
  assert.equal(normal.roll, -1);

  const ground = keyboardFlightControls(
    new Set(['KeyW', 'KeyD', 'KeyI', 'KeyJ', 'ArrowDown', 'ArrowRight']),
    { groundView: true }
  );
  assert.equal(ground.throttle, 1); // KeyI, not WASD
  assert.equal(ground.yaw, -1); // KeyJ yaw left
  assert.equal(ground.pitch, 1); // ArrowDown = morro arriba
  assert.equal(ground.roll, 1); // ArrowRight

  const none = keyboardFlightControls(new Set());
  assert.deepEqual(none, { throttle: 0, roll: 0, pitch: 0, yaw: 0 });
});

test('combineFlightControls: sums and clamps pad + keyboard inputs', () => {
  const out = combineFlightControls(
    { throttle: 0.6, roll: 0.5, pitch: -0.5, yaw: 0.2 },
    { throttle: 1, roll: -0.8, pitch: 1, yaw: 1 }
  );
  assert.equal(out.throttle, 1);
  assert.ok(Math.abs(out.roll + 0.3) < 1e-9);
  assert.ok(Math.abs(out.pitch - 0.5) < 1e-9);
  assert.equal(out.yaw, 1);

  const kbOnly = combineFlightControls(null, { throttle: 1, roll: 0, pitch: 0, yaw: -1 });
  assert.deepEqual(kbOnly, { throttle: 1, roll: 0, pitch: 0, yaw: -1 });
});

test('keyboard settings: Q/E toggles by default, remapping, persistence and key labels', () => {
  // Defaults pedidos: Q cambia FW/MR y E cambia Estabilizado/Acro.
  assert.equal(DEFAULT_KEYBOARD_SETTINGS.vtolToggle, 'KeyQ');
  assert.equal(DEFAULT_KEYBOARD_SETTINGS.modeToggle, 'KeyE');
  assert.equal(KEYBOARD_ACTIONS.find((a) => a.id === 'vtolToggle').def, 'KeyQ');
  assert.equal(KEYBOARD_ACTIONS.find((a) => a.id === 'modeToggle').def, 'KeyE');

  // Remapear el teclado cambia los controles de vuelo.
  const custom = {
    ...DEFAULT_KEYBOARD_SETTINGS,
    throttleUp: 'KeyT',
    throttleDown: 'KeyG',
    pitchUp: 'KeyI',
    pitchDown: 'KeyK',
    vtolToggle: 'KeyO',
    modeToggle: 'KeyU',
  };
  const c = keyboardFlightControls(new Set(['KeyT', 'KeyI']), { settings: custom });
  assert.equal(c.throttle, 1);
  assert.equal(c.pitch, -1); // cabeceo invertido: tecla pitchUp = morro abajo

  // Persistencia en localStorage (clave aerocampo.keyboard) con merge de defaults.
  const mem = new Map();
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, v),
  };
  saveKeyboardSettings(storage, { vtolToggle: 'KeyO', modeToggle: 'KeyU', throttleUp: 'KeyT' });
  const loaded = loadKeyboardSettings(storage);
  assert.equal(loaded.vtolToggle, 'KeyO');
  assert.equal(loaded.modeToggle, 'KeyU');
  assert.equal(loaded.throttleUp, 'KeyT');
  assert.equal(loaded.throttleDown, 'KeyS');
  const stored = JSON.parse(mem.get('aerocampo.keyboard'));
  assert.equal(stored.vtolToggle, 'KeyO');

  // Etiquetas legibles para la ventana de configuración.
  assert.equal(keyboardKeyLabel('KeyQ'), 'Q');
  assert.equal(keyboardKeyLabel('KeyE'), 'E');
  assert.equal(keyboardKeyLabel('ArrowUp'), '↑');
  assert.equal(keyboardKeyLabel('Space'), 'Espacio');
});

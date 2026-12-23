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
} from '../src/input/controller.js';

const gp = (axes, mapping = 'standard') => ({ axes, mapping });

test('standard gamepad: idle gives half throttle and centred sticks', () => {
  const m = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([0, 0, 0, 0]));
  assert.equal(m.id, 'standard');
  const c = computeControls(m, gp([0, 0, 0, 0]));
  assert.equal(c.throttle, 0.5);
  assert.equal(c.roll, 0);
  assert.equal(c.pitch, 0);
  assert.equal(c.yaw, 0);
});

test('standard gamepad: full throttle, right roll, nose up, yaw right', () => {
  const m = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([0, 0, 0, 0]));
  // axis 1 = -1 (stick fully up), axis 2 = +1 (right stick right), axis 3 = +1 (right stick down = nose up), axis 0 = +1
  const c = computeControls(m, gp([1, -1, 1, 1]));
  assert.equal(c.throttle, 1);
  assert.equal(c.roll, 1);
  // Cabeceo invertido por defecto: stick abajo (+1) da morro abajo.
  assert.equal(c.pitch, -1);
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
  assert.equal(c.pitch, 1);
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
  // El cabeceo ya viene invertido por defecto: la casilla lo vuelve a invertir.
  assert.ok(c.pitch > 0, 'pitch inverted over the new default');
  const full = computeControls(m, gp([-1, 0, -1, -1]));
  assert.equal(full.roll, 1);
  assert.equal(full.pitch, -1);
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

test('flight mode axis: default axis 6, configurable, axis-only (no button)', () => {
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.flightModeAxis, 6);
  assert.equal('flightModeButton' in DEFAULT_CONTROLLER_SETTINGS, false);
  const m = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], 'standard'));
  assert.equal(m.flightModeAxis, 6);
  assert.equal('flightModeButton' in m, false);
  const custom = buildMapping({ mode: 'rc', flightModeAxis: 7 }, gp([], ''));
  assert.equal(custom.flightModeAxis, 7);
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

test('VTOL button: default B4, configurable in mapping and disableable', () => {
  assert.equal(DEFAULT_CONTROLLER_SETTINGS.vtolButton, 4);
  const m = buildMapping(DEFAULT_CONTROLLER_SETTINGS, gp([], 'standard'));
  assert.equal(m.vtolButton, 4);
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

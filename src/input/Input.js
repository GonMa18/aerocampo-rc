import {
  buildMapping, computeControls, makeCustomMapping, detectAxisMove,
  loadControllerSettings, saveControllerSettings, DEFAULT_CONTROLLER_SETTINGS,
} from './controller.js';

export const WIZARD_STEPS = [
  { title: 'Centra los sticks', text: 'Suelta todos los sticks y palancas del mando (o emisora) y pulsa Capturar.', action: 'baseline' },
  { title: 'Gas al mínimo', text: 'Baja el gas al mínimo y pulsa Capturar.', action: 'gasLow' },
  { title: 'Gas al máximo', text: 'Sube el gas al máximo y pulsa Capturar.', action: 'gasHigh' },
  { title: 'Alabeo a la derecha', text: 'Mueve el control de alabeo (giro) a la DERECHA y pulsa Capturar.', action: 'roll' },
  { title: 'Cabeceo nariz arriba', text: 'Mueve el control de cabeceo para NARIZ ARRIBA (en mando estándar: stick derecho hacia abajo) y pulsa Capturar.', action: 'pitch' },
  { title: 'Guiñada a la derecha', text: 'Mueve el control de guiñada (timón) a la DERECHA y pulsa Capturar.', action: 'yaw' },
];

export class Input {
  constructor(storage = null) {
    this.storage = storage;
    this.keys = new Set();
    this._justKeys = new Set();
    this.settings = loadControllerSettings(storage);
    this.pad = null;
    this.padIndex = null;
    this.mapping = buildMapping(this.settings, null);
    this.controls = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
    this._prevButtons = [];
    this.wizard = null;
    this.lastPadEvent = null;
    this.onPadChange = null;
    this.onWizardChange = null;

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (!e.repeat) this._justKeys.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); });
    window.addEventListener('gamepadconnected', (e) => {
      this.lastPadEvent = { type: 'connected', id: e.gamepad.id };
      this._syncPad();
      this.onPadChange?.();
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      this.lastPadEvent = { type: 'disconnected', id: e.gamepad.id };
      this._syncPad();
      this.onPadChange?.();
    });
  }

  _syncPad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    let found = null;
    let idx = null;
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].connected) { found = list[i]; idx = i; break; }
    }
    const changed = (found?.index ?? -1) !== (this.pad?.index ?? -1);
    this.pad = found;
    this.padIndex = idx;
    this.mapping = buildMapping(this.settings, found);
    if (changed) {
      this._prevButtons = [];
      this.onPadChange?.();
    }
  }

  /** Poll gamepad state; call once per animation frame before reading. */
  update() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    let found = null;
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].connected) { found = list[i]; break; }
    }
    if ((found?.index ?? -1) !== (this.pad?.index ?? -1)) {
      this.pad = found;
      this.padIndex = found ? found.index : null;
      this.mapping = buildMapping(this.settings, found);
      this._prevButtons = [];
      this.onPadChange?.();
    } else {
      this.pad = found;
    }
    this.mapping = buildMapping(this.settings, this.pad);
    this.controls = this.pad
      ? computeControls(this.mapping, this.pad)
      : { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
  }

  endFrame() {
    this._justKeys.clear();
    if (this.pad && this.pad.buttons) {
      this._prevButtons = this.pad.buttons.map((b) => b.pressed);
    }
  }

  key(code) { return this.keys.has(code); }
  wasPressed(code) { return this._justKeys.has(code); }

  /** Gamepad button edge (pressed this frame, not last). */
  padPressed(i) {
    if (!this.pad || !this.pad.buttons || !this.pad.buttons[i]) return false;
    const cur = this.pad.buttons[i].pressed;
    return cur && !this._prevButtons[i];
  }

  /** Gamepad button held (includes analog triggers > 0.4). */
  padDown(i) {
    const b = this.pad?.buttons?.[i];
    if (!b) return false;
    return b.pressed || (typeof b.value === 'number' && b.value > 0.4);
  }

  padValue(i) { return this.pad?.buttons?.[i]?.value ?? 0; }

  get connected() { return !!this.pad; }
  get padName() { return this.pad ? this.pad.id : ''; }
  get axes() { return this.pad ? Array.from(this.pad.axes) : []; }
  get buttons() { return this.pad ? this.pad.buttons.map((b) => b.pressed) : []; }

  setSettings(patch) {
    this.settings = { ...this.settings, ...patch, invert: { ...this.settings.invert, ...(patch.invert || {}) } };
    saveControllerSettings(this.storage, this.settings);
    this.mapping = buildMapping(this.settings, this.pad);
  }

  resetSettings() {
    this.settings = { ...DEFAULT_CONTROLLER_SETTINGS, invert: { ...DEFAULT_CONTROLLER_SETTINGS.invert } };
    saveControllerSettings(this.storage, this.settings);
    this.mapping = buildMapping(this.settings, this.pad);
  }

  /* ----------------------- Calibration wizard ---------------------- */

  startCalibration() {
    this.wizard = {
      step: 0,
      baseline: null,
      gasLow: null,
      gasHigh: null,
      rollAxis: null, rollSign: 1,
      pitchAxis: null, pitchSign: 1,
      yawAxis: null, yawSign: 1,
      message: '',
      done: false,
    };
    this.onWizardChange?.();
  }

  cancelCalibration() {
    this.wizard = null;
    this.onWizardChange?.();
  }

  captureCalibration(liveAxes = null) {
    const w = this.wizard;
    if (!w) return { ok: false, message: 'Sin calibración activa' };
    const axes = liveAxes || this.axes;
    if (!axes.length) { w.message = 'No se detecta ningún mando. Conéctalo y pulsa un botón.'; this.onWizardChange?.(); return { ok: false, message: w.message }; }
    const n = axes.length;
    const copy = Array.from({ length: n }, (_, i) => axes[i] ?? 0);
    const action = WIZARD_STEPS[w.step].action;
    let msg = '';
    if (action === 'baseline') {
      w.baseline = copy;
      w.step++;
      msg = 'Centro guardado.';
    } else if (action === 'gasLow') {
      w.gasLow = copy;
      w.step++;
      msg = 'Gas mínimo guardado.';
    } else if (action === 'gasHigh') {
      w.gasHigh = copy;
      const deltas = copy.map((v, i) => Math.abs(v - (w.gasLow?.[i] ?? 0)));
      if (Math.max(...deltas, 0) < 0.35) { w.message = 'No se detectó movimiento de gas. Mueve la palanca al máximo e inténtalo otra vez.'; this.onWizardChange?.(); return { ok: false, message: w.message }; }
      w.step++;
      msg = 'Gas máximo guardado.';
    } else if (action === 'roll' || action === 'pitch' || action === 'yaw') {
      // throttle axis shouldn't be chosen for sticks (unless same axis, which we allow only if needed)
      const tAxis = this._guessThrottleAxis(w);
      const used = [];
      if (tAxis !== null) used.push(tAxis);
      if (action !== 'roll' && w.rollAxis !== null) used.push(w.rollAxis);
      if (action === 'yaw') { if (w.rollAxis !== null) used.push(w.rollAxis); if (w.pitchAxis !== null) used.push(w.pitchAxis); }
      if (action === 'pitch' && w.rollAxis !== null) used.push(w.rollAxis);
      const det = detectAxisMove(w.baseline || new Array(n).fill(0), copy, used);
      if (!det) { w.message = 'No se detectó movimiento suficiente. Mueve el stick a fondo e inténtalo de nuevo.'; this.onWizardChange?.(); return { ok: false, message: w.message }; }
      if (action === 'roll') { w.rollAxis = det.axis; w.rollSign = det.delta >= 0 ? 1 : -1; }
      if (action === 'pitch') { w.pitchAxis = det.axis; w.pitchSign = det.delta >= 0 ? 1 : -1; }
      if (action === 'yaw') { w.yawAxis = det.axis; w.yawSign = det.delta >= 0 ? 1 : -1; }
      w.step++;
      msg = 'Eje guardado.';
    }
    w.message = msg;
    if (w.step >= WIZARD_STEPS.length) {
      const custom = makeCustomMapping({
        baseline: w.baseline, gasLow: w.gasLow, gasHigh: w.gasHigh,
        rollAxis: w.rollAxis, rollSign: w.rollSign,
        pitchAxis: w.pitchAxis, pitchSign: w.pitchSign,
        yawAxis: w.yawAxis, yawSign: w.yawSign,
      });
      this.setSettings({ mode: 'custom', custom });
      w.done = true;
      w.step = WIZARD_STEPS.length;
      w.message = '¡Calibración completada!';
    }
    this.onWizardChange?.();
    return { ok: true, done: w.done, step: w.step, message: w.message };
  }

  _guessThrottleAxis(w) {
    if (!w.gasLow || !w.gasHigh) return null;
    let best = -1, axis = null;
    w.gasHigh.forEach((v, i) => {
      const d = Math.abs(v - (w.gasLow[i] ?? 0));
      if (d > best) { best = d; axis = i; }
    });
    return axis;
  }

  /** Handle gamepad A press inside wizard if desired. Returns true if handled. */
  wizardPadConfirm() {
    if (!this.wizard || this.wizard.done) return false;
    if (this.padPressed(0)) {
      this.captureCalibration();
      return true;
    }
    return false;
  }
}

/**
 * Gamepad / RC transmitter mapping.
 * Pure functions, no DOM dependencies (tested with node --test).
 *
 * Axis conventions:
 *  - Xbox / PlayStation "standard" gamepad mapping (Gamepad API):
 *      axis 0 = left stick X, axis 1 = left stick Y (up = -1),
 *      axis 2 = right stick X, axis 3 = right stick Y (up = -1)
 *  - RC transmitters in AETR: axis 0 = roll, 1 = pitch, 2 = throttle, 3 = yaw
 *
 * Output controls (fed to FlightModel):
 *   throttle 0..1, roll -1..1 (right +), pitch -1..1 (nose up +), yaw -1..1 (right +)
 */

export const DEADZONE = 0.07;
export const EXPO = 0.25;

export const PRESET_DEFS = {
  standard: {
    id: 'standard',
    label: 'Mando estándar (Xbox / PlayStation)',
    hint: 'Stick izquierdo: gas (arriba) y giro; stick derecho: alabeo y cabeceo.',
    throttle: { axis: 1, lowRaw: 1, highRaw: -1 },
    yaw: { axis: 0, center: 0, sign: 1 },
    roll: { axis: 2, center: 0, sign: 1 },
    pitch: { axis: 3, center: 0, sign: 1 },
  },
  rc: {
    id: 'rc',
    label: 'Emisora RC (AETR)',
    hint: 'Canales AETR: alabeo, cabeceo, gas y guiñada.',
    throttle: { axis: 2, lowRaw: -1, highRaw: 1 },
    yaw: { axis: 3, center: 0, sign: 1 },
    roll: { axis: 0, center: 0, sign: 1 },
    pitch: { axis: 1, center: 0, sign: -1 },
  },
};

export const DEFAULT_CONTROLLER_SETTINGS = {
  mode: 'auto', // auto | standard | rc | custom
  custom: null,
  invert: { roll: false, pitch: false, yaw: false },
  deadzone: DEADZONE,
  expo: EXPO,
  // Camera adjustment axes (centered at 0, moving up/down adjusts FOV/angle)
  cameraAxis: 4, // axis for camera FOV adjustment (down/up)
  cameraAxis2: 5, // axis for camera angle adjustment (down/up)
  flightModeAxis: 6, // position channel for stabilized <-> acro mode
  vtolAxis: 7, // position channel for FW (fixed wing) <-> MR (multirotor) on VTOL aircraft
  vtolButton: null, // null = automático según el tipo de mando (PS4: B6; RC/BETAFPV: B4)
  throttleCenterZero: null, // null = auto: true en mandos estándar (PS4/Xbox), false en RC/custom
  flightModeButton: null, // null = auto (PS4: B7; RC: B5)
  angleDownButton: null, // null = auto (PS4: B13; RC/BETAFPV: ninguno, B6/B7 son el eje 6)
  angleUpButton: null, // null = auto (PS4: B12; RC/BETAFPV: ninguno)
  fovDownButton: null, // null = auto (PS4: B14; RC/custom: ninguno)
  fovUpButton: null, // null = auto (PS4: B15; RC/custom: ninguno)
  retryButton: null, // null = auto (PS4: B6; RC/custom: B3)
  cycleCameraButton: null, // null = auto (PS4: B7; RC/custom: B1)
};

// Botones por defecto según el tipo de mando (solo se usan si el usuario no ha fijado un botón).
// PS4/Xbox (standard): B4 = FW/MR, B5 = Estable/Acro, B6 = reiniciar, B7 = cambiar cámara,
// B13/B12 = ángulo −/+, B14/B15 = FOV −/+.
export const PAD_BUTTONS_STANDARD = {
  flightModeButton: 5,
  vtolButton: 4,
  angleDownButton: 13,
  angleUpButton: 12,
  fovDownButton: 14,
  fovUpButton: 15,
  retryButton: 6,
  cycleCameraButton: 7,
};
// Emisora RC/BETAFPV: B4 = FW/MR (interruptor), B3 = reiniciar, B1 = cámara.
// B6/B7 son posiciones del interruptor de 3 posiciones del eje 6 (modo), no botones de ángulo.
export const PAD_BUTTONS_OTHER = {
  flightModeButton: 5,
  vtolButton: 4,
  angleDownButton: -1,
  angleUpButton: -1,
  fovDownButton: -1,
  fovUpButton: -1,
  retryButton: 3,
  cycleCameraButton: 1,
};
export function resolvePadButtons(settings = {}, standardPad = false) {
  const defaults = standardPad ? PAD_BUTTONS_STANDARD : PAD_BUTTONS_OTHER;
  const out = {};
  for (const key of Object.keys(defaults)) {
    const raw = settings[key];
    out[key] = raw === null || raw === undefined ? defaults[key] : Number(raw);
  }
  return out;
}

function clonePreset(p) {
  return {
    id: p.id,
    throttle: { ...p.throttle },
    yaw: { ...p.yaw },
    roll: { ...p.roll },
    pitch: { ...p.pitch },
  };
}

/** Pick preset according to user mode and whether the pad reports standard mapping. */
export function buildMapping(settings = {}, gp = null) {
  const s = { ...DEFAULT_CONTROLLER_SETTINGS, ...settings };
  let base;
  if (s.mode === 'custom' && s.custom && s.custom.throttle && s.custom.roll) {
    base = {
      id: 'custom',
      throttle: { ...s.custom.throttle },
      roll: { ...s.custom.roll },
      pitch: { ...s.custom.pitch },
      yaw: { ...s.custom.yaw },
    };
  } else if (s.mode === 'standard' || s.mode === 'rc') {
    base = clonePreset(PRESET_DEFS[s.mode]);
  } else if (gp && gp.mapping === 'standard') {
    base = clonePreset(PRESET_DEFS.standard);
  } else {
    base = clonePreset(PRESET_DEFS.rc);
  }
  const inv = s.invert || {};
  base.roll.sign *= inv.roll ? -1 : 1;
  base.pitch.sign *= inv.pitch ? -1 : 1;
  base.yaw.sign *= inv.yaw ? -1 : 1;
  // (El preset RC ya lleva pitch.sign = -1: solo el cabeceo de RC va invertido;
  //  el mando estándar PS4/Xbox conserva su pitch.sign = +1 sin tocar.)
  base.deadzone = s.deadzone ?? DEADZONE;
  base.expo = s.expo ?? EXPO;
  base.mode = s.mode;
  base.cameraAxis = s.cameraAxis;
  base.cameraAxis2 = s.cameraAxis2;
  base.flightModeAxis = s.flightModeAxis;
  base.vtolAxis = s.vtolAxis;
  const standardPad = !!(gp && gp.mapping === 'standard');
  const padButtons = resolvePadButtons(s, standardPad);
  base.vtolButton = padButtons.vtolButton;
  base.throttleCenterZero = typeof s.throttleCenterZero === 'boolean'
    ? s.throttleCenterZero
    : base.id === 'standard';
  base.flightModeButton = padButtons.flightModeButton;
  base.angleDownButton = padButtons.angleDownButton;
  base.angleUpButton = padButtons.angleUpButton;
  base.fovDownButton = padButtons.fovDownButton;
  base.fovUpButton = padButtons.fovUpButton;
  base.retryButton = padButtons.retryButton;
  base.cycleCameraButton = padButtons.cycleCameraButton;
  return base;
}

/**
 * Resolve the flight-mode position axis.
 *
 * Behaves like a positional switch:
 *  - axis > 0.5 => 'acro'
 *  - axis < -0.5 => 'stabilized'
 *  - otherwise 'center' (no action)
 *
 * Only a change since `prev` triggers a mode (so the physical switch position is
 * applied on movement, without overriding keyboard X or the saved mode every frame).
 *
 * Returns { mode, axisState, changedBy } where `mode` is null when nothing changed
 * or the axis is centered.
 */
export function resolveFlightModeChannel({ axis = null } = {}, prev = null) {
  const axisState = typeof axis === 'number' && Number.isFinite(axis)
    ? (axis > 0.5 ? 'acro' : axis < -0.5 ? 'stabilized' : 'center')
    : null;
  if (!prev) return { mode: null, axisState, changedBy: null };

  let mode = null;
  let changedBy = null;
  if (axisState && axisState !== 'center' && prev.axisState && axisState !== prev.axisState) {
    mode = axisState;
    changedBy = 'axis';
  }
  return { mode, axisState, changedBy };
}

/**
 * Resolve the FW/MR (fixed-wing / multirotor) VTOL position channel.
 *
 * Axis:
 *  - axis > 0.5  => 'mr'  (multirrotor / dron)
 *  - axis < -0.5 => 'fw'  (ala fija / avión)
 *  - otherwise 'center' (no action)
 * Button (for pads like the BETAFPV where the physical switch shows up as B4):
 *  - pressed/value > 0.5 => 'mr'
 *  - released             => 'fw'
 *
 * Like resolveFlightModeChannel, it only triggers when the channel changes since
 * `prev`, so the saved mode is never overridden every frame. If button and axis
 * change on the same frame, the button wins.
 */
export function resolveVtolChannel({ axis = null, button = null } = {}, prev = null) {
  const axisState = typeof axis === 'number' && Number.isFinite(axis)
    ? (axis > 0.5 ? 'mr' : axis < -0.5 ? 'fw' : 'center')
    : null;
  const buttonState = typeof button === 'number' && Number.isFinite(button)
    ? (button > 0.5 ? 'mr' : 'fw')
    : null;
  if (!prev) return { mode: null, axisState, buttonState, changedBy: null };

  let mode = null;
  let changedBy = null;
  if (buttonState !== null && buttonState !== (prev.buttonState ?? null)) {
    mode = buttonState;
    changedBy = 'button';
  } else if (axisState && axisState !== 'center' && prev.axisState && axisState !== prev.axisState) {
    mode = axisState;
    changedBy = 'axis';
  }
  return { mode, axisState, buttonState, changedBy };
}

export function normalizeThrottle(raw, throttle) {
  const span = throttle.highRaw - throttle.lowRaw;
  if (Math.abs(span) < 1e-4) return 0;
  const v = (raw - throttle.lowRaw) / span;
  return Math.max(0, Math.min(1, v));
}

export function shapeStick(raw, stick, deadzone = DEADZONE, expo = EXPO) {
  const center = stick.center ?? 0;
  const sign = stick.sign ?? 1;
  let v = (raw - center) * sign;
  const dz = Math.max(0, deadzone);
  if (Math.abs(v) <= dz) return 0;
  v = Math.max(-1, Math.min(1, v));
  const scaled = (Math.abs(v) - dz) / (1 - dz) * Math.sign(v);
  return Math.sign(scaled) * (Math.abs(scaled) * (1 - expo) + Math.pow(Math.abs(scaled), 3) * expo);
}

/** Compute flight controls from a Gamepad (or a mock with an `axes` array). */
export function computeControls(mapping, gp) {
  const axes = (gp && gp.axes) || [];
  const at = (i) => (typeof axes[i] === 'number' && Number.isFinite(axes[i]) ? axes[i] : 0);
  const rawThrottle = at(mapping.throttle.axis);
  const t = mapping.throttle;
  const mid = (t.lowRaw + t.highRaw) / 2;
  const half = (t.highRaw - t.lowRaw) / 2;
  const dz = Math.max(0, mapping.deadzone ?? DEADZONE);
  const centeredRaw = Math.abs(half) > 1e-6 ? (rawThrottle - mid) / half : 0; // +1 hacia highRaw
  const normCentered = (v) => {
    const a = Math.abs(v);
    if (a <= dz) return 0;
    const scaled = ((a - dz) / (1 - dz)) * Math.sign(v);
    return Math.max(-1, Math.min(1, scaled));
  };
  const moveForward = normCentered(centeredRaw); // -1 abajo/atrás .. +1 arriba/adelante
  const throttle = mapping.throttleCenterZero
    ? Math.max(0, moveForward)
    : normalizeThrottle(rawThrottle, mapping.throttle);
  return {
    throttle,
    roll: shapeStick(at(mapping.roll.axis), mapping.roll, mapping.deadzone, mapping.expo),
    pitch: shapeStick(at(mapping.pitch.axis), mapping.pitch, mapping.deadzone, mapping.expo),
    yaw: shapeStick(at(mapping.yaw.axis), mapping.yaw, mapping.deadzone, mapping.expo),
    moveForward,
  };
}

/**
 * Build a custom mapping from captured raw axis values.
 * baseline: raw axis values at rest.
 * gasLow / gasHigh: raw vectors captured at throttle min / max.
 * rollDelta etc: { axis, delta } captured by pushing the named control.
 */
export function makeCustomMapping({ baseline, gasLow, gasHigh, rollAxis, rollSign, pitchAxis, pitchSign, yawAxis, yawSign }) {
  const baselineArr = Array.from(baseline || []);
  const lowArr = Array.from(gasLow || []);
  const highArr = Array.from(gasHigh || []);
  const n = Math.max(baselineArr.length, lowArr.length, highArr.length);
  let tAxis = 0;
  let best = -1;
  for (let i = 0; i < n; i++) {
    const d = Math.abs((highArr[i] ?? 0) - (lowArr[i] ?? 0));
    if (d > best) { best = d; tAxis = i; }
  }
  const centerOf = (i) => baselineArr[i] ?? 0;
  return {
    id: 'custom',
    throttle: {
      axis: tAxis,
      lowRaw: lowArr[tAxis] ?? -1,
      highRaw: highArr[tAxis] ?? 1,
    },
    roll: { axis: rollAxis, center: centerOf(rollAxis), sign: rollSign >= 0 ? 1 : -1 },
    pitch: { axis: pitchAxis, center: centerOf(pitchAxis), sign: pitchSign >= 0 ? 1 : -1 },
    yaw: { axis: yawAxis, center: centerOf(yawAxis), sign: yawSign >= 0 ? 1 : -1 },
  };
}

/** Find axis with the biggest change between two raw snapshots. Returns {axis, delta} or null. */
export function detectAxisMove(before, after, ignoreAxes = []) {
  const n = Math.max(before?.length || 0, after?.length || 0);
  let bestAxis = -1;
  let bestDelta = 0;
  for (let i = 0; i < n; i++) {
    if (ignoreAxes.includes(i)) continue;
    const d = (after?.[i] ?? 0) - (before?.[i] ?? 0);
    if (Math.abs(d) > Math.abs(bestDelta)) { bestDelta = d; bestAxis = i; }
  }
  if (bestAxis < 0 || Math.abs(bestDelta) < 0.25) return null;
  return { axis: bestAxis, delta: bestDelta };
}

export function loadControllerSettings(storage) {
  try {
    const raw = storage?.getItem('aerocampo.controller');
    if (!raw) return { ...DEFAULT_CONTROLLER_SETTINGS, invert: { ...DEFAULT_CONTROLLER_SETTINGS.invert } };
    const parsed = JSON.parse(raw);
    const loaded = {
      ...DEFAULT_CONTROLLER_SETTINGS,
      ...parsed,
      invert: { ...DEFAULT_CONTROLLER_SETTINGS.invert, ...(parsed.invert || {}) },
    };
    // Migración: configuraciones antiguas sin botones de FOV pasan a botones automáticos por tipo de mando
    // (PS4: B6/B7/B13/B12/B14/B15; BETAFPV: B4 para FW/MR, sin botones de ángulo).
    if (parsed.fovUpButton === undefined) {
      loaded.flightModeButton = null;
      loaded.vtolButton = null;
      loaded.angleDownButton = null;
      loaded.angleUpButton = null;
      loaded.fovDownButton = null;
      loaded.fovUpButton = null;
      loaded.retryButton = null;
      loaded.cycleCameraButton = null;
    }
    return loaded;
  } catch {
    return { ...DEFAULT_CONTROLLER_SETTINGS, invert: { ...DEFAULT_CONTROLLER_SETTINGS.invert } };
  }
}

export function saveControllerSettings(storage, settings) {
  try {
    storage?.setItem('aerocampo.controller', JSON.stringify(settings));
  } catch {
    /* ignore quota / privacy mode */
  }
}

const clampAxis = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
const deadband = (v, dz = 0.08) => {
  const a = Math.abs(v);
  if (a <= dz) return 0;
  return Math.sign(v) * Math.min(1, (a - dz) / (1 - dz));
};

/**
 * Traduce los controles del mando (throttle/yaw/pitch/roll) a los del personaje:
 *  - throttle + yaw mueven al personaje (adelante/atrás y lateral)
 *  - pitch + roll giran la cámara (arriba/abajo e izquierda/derecha)
 * En mandos estándar el gas descansa centrado (0.5); en emisoras RC/custom
 * descansa abajo (0), así que ahí el gas solo avanza.
 */
export function characterControlsFromPad(controls = {}, mappingId = 'rc') {
  const c = controls || {};
  const throttle = clampAxis(c.throttle ?? 0, 0, 1);
  const yaw = clampAxis(c.yaw ?? 0, -1, 1);
  const roll = clampAxis(c.roll ?? 0, -1, 1);
  const pitch = clampAxis(c.pitch ?? 0, -1, 1);
  // Mando estándar (PS4/Xbox): gas centrado (arriba adelante, centro parado, abajo atrás).
  // Emisora RC/custom: gas unipolar (bajo = parado, subir = avanzar), como antes.
  const forwardRaw = mappingId === 'standard'
    ? (Number.isFinite(c.moveForward) ? clampAxis(c.moveForward, -1, 1) : deadband((throttle - 0.5) * 2))
    : deadband(throttle);
  const lookYawRaw = deadband(roll);
  const lookPitchRaw = deadband(pitch);
  return {
    forward: forwardRaw,
    right: deadband(yaw),
    lookYaw: lookYawRaw === 0 ? 0 : -lookYawRaw, // evita -0 en el centro
    lookPitch: lookPitchRaw === 0 ? 0 : -lookPitchRaw, // el cabeceo de vuelo va invertido; la cámara mantiene arriba = mirar arriba
  };
}

/**
 * Controles de teclado para la aeronave en vuelo.
 *  - Vista normal (3.ª persona/FPV): W/S gas, A/D guiñada, ↑/↓ cabeceo (invertido:
 *    ↑ morro abajo, ↓ morro arriba), ←/→ alabeo.
 *  - Vista «desde el suelo»: WASD mueve al personaje; I/K gas, J/L guiñada y
 *    las flechas siguen controlando cabeceo/alabeo de la aeronave.
 * Devuelve incrementos compatibles con combineFlightControls (gas +1/-1/0).
 */
/** Acciones configurables del teclado para el vuelo y los modos. */
export const KEYBOARD_ACTIONS = [
  // Vuelo (3.ª persona / FPV)
  { id: 'throttleUp', label: 'Gas +', group: 'Vuelo', def: 'KeyW' },
  { id: 'throttleDown', label: 'Gas −', group: 'Vuelo', def: 'KeyS' },
  { id: 'yawLeft', label: 'Giro a la izquierda', group: 'Vuelo', def: 'KeyA' },
  { id: 'yawRight', label: 'Giro a la derecha', group: 'Vuelo', def: 'KeyD' },
  { id: 'pitchUp', label: 'Cabeceo ↑ (morro abajo)', group: 'Vuelo', def: 'ArrowUp' },
  { id: 'pitchDown', label: 'Cabeceo ↓ (morro arriba)', group: 'Vuelo', def: 'ArrowDown' },
  { id: 'rollLeft', label: 'Alabeo a la izquierda', group: 'Vuelo', def: 'ArrowLeft' },
  { id: 'rollRight', label: 'Alabeo a la derecha', group: 'Vuelo', def: 'ArrowRight' },
  // Modos de vuelo
  { id: 'modeToggle', label: 'Estabilizado / Acro', group: 'Modos', def: 'KeyE' },
  { id: 'vtolToggle', label: 'FW / MR (Vulture)', group: 'Modos', def: 'KeyQ' },
  // Cámara «desde el suelo»: WASD mueve al personaje; estas teclas pilotan la aeronave
  { id: 'groundThrottleUp', label: 'Gas + (cámara suelo)', group: 'Cámara desde el suelo', def: 'KeyI' },
  { id: 'groundThrottleDown', label: 'Gas − (cámara suelo)', group: 'Cámara desde el suelo', def: 'KeyK' },
  { id: 'groundYawLeft', label: 'Giro izquierda (cámara suelo)', group: 'Cámara desde el suelo', def: 'KeyJ' },
  { id: 'groundYawRight', label: 'Giro derecha (cámara suelo)', group: 'Cámara desde el suelo', def: 'KeyL' },
  // Cámara y otros
  { id: 'cycleCamera', label: 'Cambiar cámara (3.ª / FPV / suelo)', group: 'Cámara y otros', def: 'KeyC' },
  { id: 'groundCamera', label: 'Cámara desde el suelo (cabeza del piloto)', group: 'Cámara y otros', def: 'KeyG' },
  { id: 'retry', label: 'Reaparecer en el despegue', group: 'Cámara y otros', def: 'KeyR' },
  { id: 'pause', label: 'Pausa', group: 'Cámara y otros', def: 'KeyP' },
];

export const DEFAULT_KEYBOARD_SETTINGS = Object.fromEntries(KEYBOARD_ACTIONS.map((a) => [a.id, a.def]));

const KEY_LABELS = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Space: 'Espacio', ShiftLeft: 'Shift', ShiftRight: 'Shift',
  ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt',
  Enter: 'Intro', NumpadEnter: 'Intro', Backspace: 'Retroceso', Tab: 'Tab', Escape: 'Esc',
  CapsLock: 'Bloq Mayús', Backquote: '`', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Delete: 'Supr', Insert: 'Insert',
  Home: 'Inicio', End: 'Fin', PageUp: 'RePág', PageDown: 'AvPág', ContextMenu: 'Menú',
};

export function keyboardKeyLabel(code) {
  if (!code) return '—';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

export function loadKeyboardSettings(storage) {
  const defaults = { ...DEFAULT_KEYBOARD_SETTINGS };
  try {
    const raw = storage?.getItem('aerocampo.keyboard');
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const loaded = { ...defaults };
    if (parsed && typeof parsed === 'object') {
      for (const action of KEYBOARD_ACTIONS) {
        if (typeof parsed[action.id] === 'string' && parsed[action.id]) loaded[action.id] = parsed[action.id];
      }
    }
    return loaded;
  } catch {
    return defaults;
  }
}

export function saveKeyboardSettings(storage, settings) {
  try {
    storage?.setItem('aerocampo.keyboard', JSON.stringify({ ...DEFAULT_KEYBOARD_SETTINGS, ...(settings || {}) }));
  } catch {
    /* ignore quota / privacy mode */
  }
}

export function keyboardFlightControls(keys, { groundView = false, settings = null } = {}) {
  const down = (code) => {
    if (!keys) return false;
    if (typeof keys.has === 'function') return keys.has(code);
    if (typeof keys === 'function') return !!keys(code);
    return !!keys[code];
  };
  const s = { ...DEFAULT_KEYBOARD_SETTINGS, ...(settings || {}) };
  const throttleUp = groundView ? s.groundThrottleUp : s.throttleUp;
  const throttleDown = groundView ? s.groundThrottleDown : s.throttleDown;
  const yawLeft = groundView ? s.groundYawLeft : s.yawLeft;
  const yawRight = groundView ? s.groundYawRight : s.yawRight;
  return {
    throttle: (down(throttleUp) ? 1 : 0) - (down(throttleDown) ? 1 : 0),
    roll: (down(s.rollRight) ? 1 : 0) - (down(s.rollLeft) ? 1 : 0),
    // Cabeceo invertido en teclado: ↑ = morro abajo (-1), ↓ = morro arriba (+1).
    pitch: (down(s.pitchDown) ? 1 : 0) - (down(s.pitchUp) ? 1 : 0),
    yaw: (down(yawRight) ? 1 : 0) - (down(yawLeft) ? 1 : 0),
  };
}

/** Suma los controles del mando y del teclado y los limita a sus rangos. */
export function combineFlightControls(pad = null, keyboard = null) {
  const p = pad || {};
  const k = keyboard || {};
  return {
    throttle: clampAxis((p.throttle ?? 0) + (k.throttle ?? 0), 0, 1),
    roll: clampAxis((p.roll ?? 0) + (k.roll ?? 0), -1, 1),
    pitch: clampAxis((p.pitch ?? 0) + (k.pitch ?? 0), -1, 1),
    yaw: clampAxis((p.yaw ?? 0) + (k.yaw ?? 0), -1, 1),
  };
}

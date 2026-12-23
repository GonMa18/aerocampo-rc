/**
 * Catálogo central de acciones discretas (teclas y botones).
 *
 * Idea: el juego no conoce índices de botón ni códigos de tecla; pide acciones
 * semánticas ("cameraCycle", "jump"...). Cada acción declara sus fuentes por
 * contexto (walk = a pie, flight = volando) y por dispositivo. Los ajustes
 * existentes (aerocampo.keyboard / aerocampo.controller) se referencian por id,
 * así la configuración guardada sigue siendo la misma.
 *
 * Fuentes:
 *  - { kind: 'key', code }        tecla fija
 *  - { kind: 'kbSetting', id }    tecla configurable en la ventana Teclado
 *  - { kind: 'button', index }    botón fijo del mando (0-based)
 *  - { kind: 'padSetting', id }   botón configurable en la ventana Mando
 *
 * Opciones de botón:
 *  - standardOnly: solo en mandos estándar (PS4/Xbox), no en emisoras RC.
 *  - unlessPadRole: se ignora si ese ajuste del mando apunta al mismo botón
 *    (p. ej. el triángulo no reaparece si está asignado a "ángulo abajo").
 */

export const ACTION_CONTEXTS = { WALK: 'walk', FLIGHT: 'flight' };

const key = (code) => ({ kind: 'key', code });
const kb = (id) => ({ kind: 'kbSetting', id });
const btn = (index, opts = {}) => ({ kind: 'button', index, ...opts });
const padBtn = (id, opts = {}) => ({ kind: 'padSetting', id, ...opts });

export const ACTIONS = {
  pause: {
    label: 'Pausa',
    group: 'Sistema',
    keyboard: { flight: [kb('pause')] },
    pad: { flight: [btn(9)] },
  },
  exit: {
    label: 'Salir del vuelo',
    group: 'Sistema',
    keyboard: {},
    pad: { flight: [btn(8)] },
  },
  cameraCycle: {
    label: 'Cambiar cámara',
    group: 'Cámara',
    keyboard: { walk: [key('KeyC')], flight: [kb('cycleCamera')] },
    // A pie: círculo (1) y R2 (cycleCameraButton). En vuelo: R2.
    pad: { walk: [btn(1), padBtn('cycleCameraButton')], flight: [padBtn('cycleCameraButton')] },
  },
  groundCamera: {
    label: 'Cámara desde el suelo',
    group: 'Cámara',
    keyboard: { flight: [kb('groundCamera')] },
    pad: {},
  },
  startFlight: {
    label: 'Empezar a volar',
    group: 'Vuelo',
    keyboard: { walk: [key('KeyE')] },
    // A pie: triángulo (3) y L2 (retryButton).
    pad: { walk: [btn(3), padBtn('retryButton')] },
  },
  jump: {
    label: 'Saltar',
    group: 'Caminar',
    keyboard: { walk: [key('Space')] },
    pad: { walk: [btn(0)] },
  },
  retry: {
    label: 'Reaparecer',
    group: 'Vuelo',
    keyboard: { flight: [kb('retry')] },
    pad: { flight: [padBtn('retryButton'), btn(3, { unlessPadRole: 'angleDownButton' })] },
  },
  retryCrash: {
    label: 'Reaparecer tras choque',
    group: 'Vuelo',
    keyboard: { flight: [kb('retry')] },
    pad: { flight: [padBtn('retryButton'), btn(3)] },
  },
  modeToggle: {
    label: 'Estabilizado / Acro (teclado)',
    group: 'Modos',
    keyboard: { flight: [kb('modeToggle')] },
    pad: {},
  },
  modeButton: {
    label: 'Estabilizado / Acro (botón mando estándar)',
    group: 'Modos',
    keyboard: {},
    pad: { flight: [padBtn('flightModeButton', { standardOnly: true })] },
  },
  vtolToggle: {
    label: 'FW / MR (teclado)',
    group: 'Modos',
    keyboard: { flight: [kb('vtolToggle')] },
    pad: {},
  },
  vtolButtonToggle: {
    label: 'FW / MR (botón mando estándar)',
    group: 'Modos',
    keyboard: {},
    pad: { flight: [padBtn('vtolButton')] },
  },
  angleDown: {
    label: 'Inclinar cámara abajo',
    group: 'Cámara',
    keyboard: {},
    pad: { flight: [padBtn('angleDownButton', { standardOnly: true })] },
  },
  angleUp: {
    label: 'Inclinar cámara arriba',
    group: 'Cámara',
    keyboard: {},
    pad: { flight: [padBtn('angleUpButton', { standardOnly: true })] },
  },
  fovDown: {
    label: 'Reducir FOV',
    group: 'Cámara',
    keyboard: {},
    pad: { flight: [padBtn('fovDownButton', { standardOnly: true })] },
  },
  fovUp: {
    label: 'Aumentar FOV',
    group: 'Cámara',
    keyboard: {},
    pad: { flight: [padBtn('fovUpButton', { standardOnly: true })] },
  },
};

/**
 * Resuelve las fuentes (teclas y botones) de una acción en un contexto.
 * Función pura: no toca el DOM ni el estado del mando.
 */
export function resolveActionSources(actionId, context, {
  keyboardSettings = {},
  padButtons = null,
  padStandard = false,
} = {}) {
  const action = ACTIONS[actionId];
  if (!action) return { keys: [], buttons: [] };

  const keys = [];
  for (const src of action.keyboard?.[context] || []) {
    if (src.kind === 'key') keys.push(src.code);
    else if (src.kind === 'kbSetting') {
      const code = keyboardSettings?.[src.id];
      if (code) keys.push(code);
    }
  }

  const buttons = [];
  for (const src of action.pad?.[context] || []) {
    if (src.standardOnly && !padStandard) continue;
    if (src.kind === 'button') {
      if (src.unlessPadRole && padStandard && Number(padButtons?.[src.unlessPadRole]) === src.index) continue;
      buttons.push(src.index);
    } else if (src.kind === 'padSetting') {
      const idx = Number(padButtons?.[src.id]);
      if (Number.isFinite(idx) && idx >= 0) buttons.push(idx);
    }
  }

  return { keys: [...new Set(keys)], buttons: [...new Set(buttons)] };
}

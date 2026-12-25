import * as THREE from 'three';
import { World } from './world/world.js';
import { buildAircraftModel } from './world/models.js';
import { AIRCRAFT_BY_ID, DEFAULT_AIRCRAFT_ID } from './data/aircraft.js';
import { getSpawnPose, getDisplayPose, AircraftPhysics } from './sim/FlightModel.js';
import { Input } from './input/Input.js';
import {
  resolveFlightModeChannel, resolveVtolChannel,
  characterControlsFromPad, keyboardFlightControls, combineFlightControls,
} from './input/controller.js';
import { CameraRig, CAMERA_MODES } from './game/CameraRig.js';
import { Pilot } from './game/Pilot.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { clamp, wrapAngle } from './utils/math.js';
import { METERS_PER_UNIT } from './utils/units.js';
import { $, $$, esc, categoryLabel, shortPadName } from './ui/dom.js';
import { Toasts } from './ui/Toasts.js';
import { Hud } from './ui/Hud.js';
import { AnalogFX } from './game/AnalogFX.js';
import { CameraPanel } from './ui/CameraPanel.js';
import { Hangar } from './ui/Hangar.js';
import { ControllerPanel } from './ui/ControllerPanel.js';
import { KeyboardPanel } from './ui/KeyboardPanel.js';
import { loadGeneral, saveGeneral, resolutionScale, GENERAL_DEFAULTS } from './settings/general.js';
import { MUSIC_TRACKS } from './audio/music.js';
import { requestShutdown } from './launcher.js';

/* ========================================================================== */
/*  Almacenamiento seguro (localStorage puede no estar disponible)            */
/* ========================================================================== */

const storage = (() => {
  try {
    const s = window.localStorage;
    const k = '__aerocampo_test__';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
})();

const VOL_KEY = 'aerocampo.volume';
function loadVolumePref() {
  try {
    const raw = storage?.getItem(VOL_KEY);
    if (raw === null || raw === undefined || raw === '') return 1;
    const v = Number(raw);
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
  } catch { return 1; }
}
function saveVolumePref(v) {
  try { storage?.setItem(VOL_KEY, String(Math.max(0, Math.min(1, Number(v))))); } catch { /* ignore */ }
}

/* ========================================================================== */
/*  Referencias del DOM                                                        */
/* ========================================================================== */

const ui = {
  topbar: $('#topbar'),
  statePill: $('#state-pill'),
  stateText: $('#state-text'),
  padPill: $('#pad-pill'),
  padPillText: $('#pad-pill-text'),
  splash: $('#splash'),
  brandHome: $('#brand-home'),
  btnEnter: $('#btn-enter'),
  btnSettings: $('#btn-settings'),
  btnExit: $('#btn-exit'),
  exitTitle: $('#exit-title'),
  exitSub: $('#exit-sub'),
  btnExitConfirm: $('#btn-exit-confirm'),
  btnExitCancel: $('#btn-exit-cancel'),
  settingsTabs: $$('.settings-tab'),
  settingsPanes: $$('[data-pane]'),
  setBrightness: $('#set-brightness'),
  setBrightnessVal: $('#set-brightness-val'),
  setVolume: $('#set-volume'),
  setVolumeVal: $('#set-volume-val'),
  setMusic: $('#set-music'),
  setMusicVal: $('#set-music-val'),
  setBand: $('#set-band'),
  setEffects: $('#set-effects'),
  setEffectsVal: $('#set-effects-val'),
  setEngine: $('#set-engine'),
  setEngineVal: $('#set-engine-val'),
  setResolution: $('#set-resolution'),
  setDistance: $('#set-distance'),
  setDistanceVal: $('#set-distance-val'),
  settingsApply: $('[data-apply]'),
  settingsCancel: $('[data-cancel]'),
  settingsReset: $('[data-reset]'),
  aircraftCard: $('#aircraft-card'),
  acCat: $('#ac-cat'),
  acLevel: $('#ac-level'),
  acName: $('#ac-name'),
  acClass: $('#ac-class'),
  acTagline: $('#ac-tagline'),
  acDesc: $('#ac-desc'),
  acHighlights: $('#ac-highlights'),
  acSpecs: $('#ac-specs'),
  btnFly: $('#btn-fly'),
  btnChange: $('#btn-change'),
  walkHint: $('#walk-hint'),
  hud: $('#hud'),
  crashOverlay: $('#crash-overlay'),
  btnCrashRetry: $('#btn-crash-retry'),
  btnCrashWalk: $('#btn-crash-walk'),
  modalLayer: $('#modal-layer'),
  modalSections: $$('#modal-layer [data-modal]'),
  pauseSub: $('#pause-sub'),
  btnResume: $('#btn-resume'),
  btnPauseReset: $('#btn-pause-reset'),
  btnPauseCam: $('#btn-pause-cam'),
  btnPauseExit: $('#btn-pause-exit'),
  btnHangar: $('#btn-hangar'),
  btnCamera: $('#btn-camera'),
  btnController: $('#btn-controller'),
  btnKeyboard: $('#btn-keyboard'),
  btnHelp: $('#btn-help'),
  btnSound: $('#btn-sound'),
  btnConfig: $('#btn-config'),
  ctlVolume: $('#ctl-volume'),
  canvas: $('#scene'),
};

/* ========================================================================== */
/*  Estado de la partida                                                       */
/* ========================================================================== */

let mode = 'intro'; // intro | walk | flight
let modal = null; // null | hangar | controller | help | pause | settings | exit
let def = null;
let model = null;
let physics = null;
let anim = { type: 'plane', spinners: [], rotors: [], blur: [] };
let displayPose = null;

let flightTime = 0;
let maxSpeedKmh = 0;
let battery = 1;
let crashHandled = false;
let accumulator = 0;
let elapsed = 0;
let lastFrame = performance.now();

const PHYS_STEP = 1 / 120;
const holdState = new Map();
const dragState = { active: false, id: null, x: 0, y: 0 };
let padWasConnected = false;

/* ========================================================================== */
/*  Render, escena, mundo y sistemas                                           */
/* ========================================================================== */

const renderer = new THREE.WebGLRenderer({
  canvas: ui.canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.08, 14000);
const _camFwd = new THREE.Vector3();

let resolutionScaleValue = 1;
// En FPV analógica se renderiza a menos resolución para que la imagen y la nieve se vean pixeladas.
let analogLowRes = false;
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = Math.min(2, (window.devicePixelRatio || 1) * resolutionScaleValue);
  renderer.setPixelRatio(analogLowRes ? Math.max(0.25, pr * 0.45) : pr);
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
onResize();
window.addEventListener('resize', onResize);

const world = new World(scene, renderer);
const pilot = new Pilot(scene, world);
const rig = new CameraRig(camera, world, storage);
const input = new Input(storage);
const audio = new AudioEngine();
const toasts = new Toasts($('#toasts'));
const hud = new Hud(world);
// Efecto de señal analógica FPV: dibuja sobre un canvas la pérdida de señal real (bandas, tearing, chroma).
const analogFX = new AnalogFX($('#analog-fx-canvas'), ui.canvas, hud);

const feedback = (kind) => {
  if (kind === 'click') audio.click();
  else if (kind === 'confirm') audio.confirm();
  else if (kind === 'error') audio.error();
};
const notice = (message, type = 'info') => {
  toasts.show(message, { type, duration: 2800 });
};

const onCameraChange = () => {
  updatePauseSub();
  refreshCamPanels();
};
// Panel flotante en juego (minimizable) y pestaña Cámara dentro de Configuración.
const camPanel = new CameraPanel(rig, { root: $('#camera-panel'), collapsible: true, onChange: onCameraChange });
const camSettingsPanel = new CameraPanel(rig, { root: $('[data-pane="camera"]'), onChange: onCameraChange });
const refreshCamPanels = () => {
  camPanel.refresh();
  camSettingsPanel.refresh();
};
const syncCamPanels = () => {
  camPanel.syncValues();
  camSettingsPanel.syncValues();
};

const hangar = new Hangar({
  getActiveId: () => def?.id,
  onUse: (id) => {
    const prev = def?.id;
    selectAircraft(id);
    closeModal();
    audio.confirm();
    if (def && def.id !== prev) {
      toasts.show(`Aeronave seleccionada: ${def.name}`, {
        type: 'ok',
        icon: def.category === 'drone' ? '🚁' : '✈️',
        duration: 2600,
      });
    }
  },
});

const controllerPanel = new ControllerPanel(input, {
  onFeedback: feedback,
  onNotice: notice,
});
const keyboardPanel = new KeyboardPanel(storage, {
  onFeedback: feedback,
  onNotice: notice,
  onChange: (settings) => input.setKeyboardActions(settings),
});
input.setKeyboardActions(keyboardPanel.settings);

/* ========================================================================== */
/*  Flota: montaje y selección de aeronave                                     */
/* ========================================================================== */

function fillAircraftCard() {
  if (!def) return;
  const drone = def.category === 'drone';
  ui.acCat.textContent = categoryLabel(def);
  ui.acCat.className = `chip${drone ? ' drone' : ''}`;
  ui.acLevel.textContent = def.levelLabel;
  ui.acName.textContent = def.name;
  ui.acClass.textContent = def.classLabel;
  ui.acTagline.textContent = def.tagline;
  ui.acDesc.textContent = def.description;
  ui.acHighlights.innerHTML = def.highlights.map((h) => `<span class="tag">${esc(h)}</span>`).join('');
  ui.acSpecs.innerHTML = def.specs
    .map((s) => `<div class="spec"><span>${esc(s.label)}</span><b>${esc(s.value)}</b></div>`)
    .join('');
  ui.btnFly.innerHTML = '<span class="play-ico">▶</span> Volar <kbd>E</kbd>';
}

function disposeModel(m) {
  if (!m) return;
  scene.remove(m);
  // Los materiales se comparten en caché (models.js): solo liberamos geometrías.
  m.traverse((o) => {
    if (o.isMesh && o.geometry) o.geometry.dispose();
  });
}

function applyDisplayPose() {
  if (!model || !displayPose) return;
  model.position.copy(displayPose.position);
  model.quaternion.copy(displayPose.quaternion);
}

function syncModelToPhysics() {
  if (!model || !physics) return;
  model.position.copy(physics.pos);
  model.quaternion.copy(physics.quat);
}

function mountAircraft(nextDef) {
  disposeModel(model);
  def = nextDef;
  rig.setAircraft(def);
  model = buildAircraftModel(def);
  scene.add(model);
  anim = {
    type: def.physics.kind === 'quad' ? 'quad' : 'plane',
    spinners: model.userData.dyn?.spinners || [],
    rotors: model.userData.dyn?.rotors || [],
    blur: model.userData.blur || [],
    tiltGroups: model.userData.dyn?.tiltGroups || [],
    tiltT: 0,
  };
  physics = new AircraftPhysics(def, world.groundInfoAt, world.obstacleAt);
  physics.setMode(restoreFlightModePrefs() || def.physics.defaultMode || 'stabilized');
  if (physics.vtol) physics.setVehicleMode(restoreVtolModePrefs() || 'fw');
  // Tilt de motores delanteros en su posición inicial (FW o MR), sin animación al montar.
  anim.tiltT = physics.vtol && physics.vehicleMode === 'mr' ? 1 : 0;
  applyVtolTilt(anim);
  displayPose = getDisplayPose(def, world.groundInfoAt);
  applyDisplayPose();
  hud.setAircraft(def);
  fillAircraftCard();
}

function resetAircraft({ silent = true } = {}) {
  if (!physics) return;
  physics.reset(getSpawnPose(def, world.groundInfoAt));
  physics.setMode(restoreFlightModePrefs() || def.physics.defaultMode || 'stabilized');
  if (physics.vtol) physics.setVehicleMode(restoreVtolModePrefs() || 'fw');
  if (anim) {
    anim.tiltT = physics.vtol && physics.vehicleMode === 'mr' ? 1 : 0;
    applyVtolTilt(anim);
  }
  flightTime = 0;
  maxSpeedKmh = 0;
  battery = 1;
  accumulator = 0;
  crashHandled = false;
  holdState.clear();
  hud.hideCrash();
  if (mode === 'flight') syncModelToPhysics();
  else applyDisplayPose();
  rig.snap();
  if (!silent) updatePills();
}

function selectAircraft(id) {
  const next = AIRCRAFT_BY_ID[id];
  if (!next) return;
  if (def && next.id === def.id && model) return;
  mountAircraft(next);
  resetAircraft({ silent: true });
  if (mode === 'flight') {
    syncModelToPhysics();
    refreshCamPanels();
  }
  updatePauseSub();
  updatePills();
}

/* ========================================================================== */
/*  Animación de hélices / rotores                                             */
/* ========================================================================== */

/** Aplica el ángulo de tilt (0 = FW mirando al frente, 1 = MR mirando hacia arriba). */
function applyVtolTilt(a = anim) {
  if (!a || !a.tiltGroups || !a.tiltGroups.length) return;
  const t = clamp(a.tiltT ?? 0, 0, 1);
  const eased = t * t * (3 - 2 * t); // ease-in-out suave
  const angle = eased * (Math.PI / 2);
  for (const tg of a.tiltGroups) tg.rotation.x = angle;
}

function animateProps(dt) {
  if (!model || !physics) return;
  // Tilt suave de los motores/hélices delanteros al cambiar FW ↔ MR (~0,5 s).
  if (anim && anim.tiltGroups && anim.tiltGroups.length) {
    const target = physics.vtol && physics.vehicleMode === 'mr' ? 1 : 0;
    const cur = anim.tiltT ?? 0;
    if (cur !== target && dt > 0) {
      const rate = dt / 0.5;
      const diff = target - cur;
      anim.tiltT = Math.abs(diff) <= rate ? target : cur + Math.sign(diff) * rate;
    }
    applyVtolTilt(anim);
  }
  const flying = mode === 'flight';
  const crashed = flying && physics.crashed;
  const power = flying ? clamp(physics.enginePower, 0, 1) : 0;
  const air = flying ? clamp(physics.airspeed / 22, 0, 1) : 0;

  if (flying && !crashed) {
    if (anim.type === 'quad') {
      const speed = 9 + power * 72;
      for (let i = 0; i < anim.rotors.length; i++) {
        const r = anim.rotors[i];
        r.rotation.y += dt * (i % 2 === 0 ? 1 : -1) * speed;
      }
    } else {
      const mr = physics.vtol && physics.vehicleMode === 'mr';
      const speed = mr ? 8 + power * 120 : 5 + power * 102 + air * 26;
      for (const s of anim.spinners) {
        // En FW la hélice de sustentación del boom queda parada; en MR giran las tres.
        if (physics.vtol && !mr && s.name === 'tailLiftProp') continue;
        s.rotation.z -= dt * speed;
      }
    }
  }

  // Sin borroso de helices: no se ve bien a alta velocidad.
  for (const b of anim.blur) {
    if (b.material) b.material.opacity = 0;
    b.visible = false;
  }
}

/* ========================================================================== */
/*  Interfaz: modos, píldoras, sonido                                          */
/* ========================================================================== */

function updatePills() {
  const paused = modal === 'pause';
  const crashed = mode === 'flight' && !!physics?.crashed;
  let cls = 'walk';
  let text = 'A PIE';
  if (mode === 'flight') {
    if (crashed) {
      cls = 'crashed';
      text = 'SINIESTRADO';
    } else if (paused) {
      cls = 'paused';
      text = 'EN PAUSA';
    } else {
      cls = 'flight';
      text = 'EN VUELO';
    }
  } else if (mode === 'intro') {
    cls = 'walk';
    text = 'A PIE';
  }
  ui.statePill.className = `pill state-pill ${cls}`;
  ui.stateText.textContent = text;

  const connected = input.connected;
  ui.padPill.classList.toggle('ok', connected);
  ui.padPill.classList.toggle('bad', !connected);
  ui.padPillText.textContent = connected ? shortPadName(input.padName) : 'Sin mando';
  ui.padPill.title = connected
    ? `Mando: ${input.padName} · pulsa para configurar`
    : 'Sin mando detectado · pulsa para configurar';
}

function applyModeUI() {
  document.body.dataset.mode = mode;
  const intro = mode === 'intro';
  ui.topbar.classList.toggle('hidden', intro);
  ui.splash.classList.toggle('hidden', !intro);
  const showWalkUI = mode === 'walk' && !modal;
  ui.aircraftCard.classList.toggle('hidden', !showWalkUI);
  ui.walkHint.classList.toggle('hidden', !showWalkUI);
  const inFlight = mode === 'flight';
  ui.hud.classList.toggle('hidden', !inFlight);
  ui.hud.setAttribute('aria-hidden', inFlight ? 'false' : 'true');
  camPanel.show(mode !== 'intro' && !modal);
  ui.modalLayer.classList.toggle('hidden', !modal);
  for (const sec of ui.modalSections) {
    sec.classList.toggle('hidden', sec.dataset.modal !== modal);
  }
}

function updatePauseSub() {
  if (!ui.pauseSub) return;
  const cam = CAMERA_MODES[rig.activeFlightMode]?.label || '—';
  ui.pauseSub.textContent = `${def?.name || 'Aeronave'} · Cámara: ${cam}`;
}

/* ========================================================================== */
/*  Ajustes generales (pestaña «General» de Configuración)                     */
/* ========================================================================== */

const general = loadGeneral(storage);
let generalDraft = { ...general };
let generalSnapshot = null; // valores al abrir el panel, para Cancelar

function applyResolution(id) {
  resolutionScaleValue = resolutionScale(id);
  onResize();
}

function applyDrawDistance(scale) {
  camera.far = 14000 * scale;
  camera.updateProjectionMatrix();
  if (scene.fog) scene.fog.far = 7000 * scale;
}

function applyGeneralSettings(s) {
  renderer.toneMappingExposure = s.brightness;
  audio.setMusicVolume(s.music);
  audio.setMusicTrack(s.band);
  audio.setEffectsVolume(s.effects);
  audio.setEngineVolume(s.engine);
  applyResolution(s.resolution);
  applyDrawDistance(s.drawDistance);
}

function revertSettingsPreview() {
  if (!generalSnapshot) return;
  const vol = generalSnapshot.volume;
  generalDraft = { ...general };
  audio.setVolume(vol);
  applyVolumeToUI(vol);
  applyGeneralSettings(generalDraft);
  generalSnapshot = null;
}

const pct = (v) => `${Math.round(v * 100)}%`;

function setRangeFill(el) {
  if (!el) return;
  const min = Number(el.min);
  const max = Number(el.max);
  const p = max > min ? ((Number(el.value) - min) / (max - min)) * 100 : 0;
  el.style.setProperty('--pct', `${p}%`);
}

function syncSettingsUI() {
  const s = generalDraft;
  if (ui.setBrightness) ui.setBrightness.value = String(s.brightness);
  if (ui.setBrightnessVal) ui.setBrightnessVal.textContent = pct(s.brightness);
  if (ui.setVolume) ui.setVolume.value = String(audio.volume);
  if (ui.setVolumeVal) ui.setVolumeVal.textContent = pct(audio.volume);
  if (ui.setMusic) ui.setMusic.value = String(s.music);
  if (ui.setMusicVal) ui.setMusicVal.textContent = pct(s.music);
  if (ui.setBand) ui.setBand.value = s.band;
  if (ui.setEffects) ui.setEffects.value = String(s.effects);
  if (ui.setEffectsVal) ui.setEffectsVal.textContent = pct(s.effects);
  if (ui.setEngine) ui.setEngine.value = String(s.engine);
  if (ui.setEngineVal) ui.setEngineVal.textContent = pct(s.engine);
  if (ui.setResolution) ui.setResolution.value = s.resolution;
  if (ui.setDistance) ui.setDistance.value = String(Math.round(s.drawDistance * 100));
  if (ui.setDistanceVal) ui.setDistanceVal.textContent = pct(s.drawDistance);
  for (const el of [ui.setBrightness, ui.setVolume, ui.setMusic, ui.setEffects, ui.setEngine, ui.setDistance]) setRangeFill(el);
}

const SOUND_ON_HTML = ui.btnSound.innerHTML;
const SOUND_OFF_HTML =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5m0-5-5 5"/></svg>';

function applySoundButton() {
  if (!ui.btnSound) return;
  const muted = audio.muted;
  ui.btnSound.classList.toggle('muted', muted);
  ui.btnSound.innerHTML = muted ? SOUND_OFF_HTML : SOUND_ON_HTML;
  const label = muted ? 'Activar sonido' : 'Silenciar sonido';
  ui.btnSound.title = label;
  ui.btnSound.setAttribute('aria-label', label);
  ui.btnSound.setAttribute('aria-pressed', String(muted));
  if (ui.ctlVolume) ui.ctlVolume.classList.toggle('muted', muted || Number(ui.ctlVolume.value) === 0);
}

/* ========================================================================== */
/*  Modales                                                                    */
/* ========================================================================== */

function cancelDrag() {
  dragState.active = false;
  dragState.id = null;
  document.body.classList.remove('dragging');
}

let settingsTab = 'general';

/** Activa una pestaña del panel de configuración y muestra su contenido. */
function selectSettingsTab(tabName) {
  const tabs = ui.settingsTabs || [];
  const panes = ui.settingsPanes || [];
  const exists = tabs.some((t) => t.dataset.tab === tabName);
  const tab = exists ? tabName : 'general';
  settingsTab = tab;
  for (const t of tabs) {
    const active = t.dataset.tab === tab;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
  }
  for (const pane of panes) pane.classList.toggle('hidden', pane.dataset.pane !== tab);
  if (tab === 'controller') controllerPanel.open();
  else controllerPanel.close();
  if (tab === 'keyboard') keyboardPanel.open();
  else keyboardPanel.close();
  if (tab === 'camera') camSettingsPanel.refresh();
}

function openModal(name) {
  // Mando y teclado viven como pestañas dentro de Configuración.
  if (name === 'controller' || name === 'keyboard' || name === 'camera') {
    if (modal !== 'settings') openModal('settings');
    selectSettingsTab(name);
    return;
  }
  if (!['hangar', 'help', 'pause', 'settings', 'exit'].includes(name)) return;
  if (modal === name) return;
  if (modal === 'hangar') hangar.close();
  if (modal === 'settings') controllerPanel.close();
  if (modal === 'settings') keyboardPanel.close();
  modal = name;
  accumulator = 0;
  holdState.clear();
  cancelDrag();
  input.keys.clear();
  applyModeUI();
  if (name === 'hangar') hangar.open();
  else if (name === 'pause') updatePauseSub();
  else if (name === 'settings') {
    generalDraft = { ...general };
    generalSnapshot = { ...general, volume: audio.volume };
    syncSettingsUI();
    selectSettingsTab('general');
  }
  updatePills();
}

function closeModal() {
  if (!modal) return;
  const was = modal;
  if (was === 'settings') {
    revertSettingsPreview();
    controllerPanel.close();
    keyboardPanel.close();
  }
  if (was === 'hangar') hangar.close();
  modal = null;
  accumulator = 0;
  holdState.clear();
  cancelDrag();
  applyModeUI();
  if (was === 'pause') lastFrame = performance.now();
  updatePills();
}

/* ========================================================================== */
/*  Flujo de juego: entrar, volar, salir                                       */
/* ========================================================================== */

function enterField() {
  if (mode !== 'intro') return;
  mode = 'walk';
  rig.setMode('walk');
  rig.snap();
  audio.stopMusic();
  audio.click();
  applyModeUI();
  refreshCamPanels();
  updatePills();
  toasts.show('Bienvenido a Aerocampo RC · Camina con WASD y pulsa E para volar', {
    type: 'info',
    icon: '🏁',
    duration: 4200,
  });
}

// Volver a la pantalla de inicio desde la barra superior (logo).
function goHome() {
  if (mode === 'intro') return;
  if (modal) closeModal();
  if (mode === 'flight') {
    pilot.setFlightPose(false);
    crashHandled = false;
    accumulator = 0;
    holdState.clear();
    hud.hideCrash();
    applyDisplayPose();
  }
  mode = 'intro';
  rig.setMode('intro');
  rig.snap();
  applyModeUI();
  refreshCamPanels();
  updatePills();
  audio.startMusic();
  audio.click();
}

// Guardar/Restablecer modo de vuelo persistente
function saveFlightModePrefs() {
  try {
    const mode = physics?.mode || 'stabilized';
    localStorage.setItem('aerocampo.flightMode', mode);
  } catch { /* ignore */ }
}

function restoreFlightModePrefs() {
  try {
    const saved = localStorage.getItem('aerocampo.flightMode');
    if (saved && ['stabilized', 'acro'].includes(saved)) {
      return saved;
    }
  } catch { /* ignore */ }
  return null;
}

// Modo VTOL FW/MR persistente (solo aeronaves VTOL como la Vulture)
function saveVtolModePrefs() {
  try {
    if (!physics?.vtol) return;
    localStorage.setItem('aerocampo.vtolMode', physics.vehicleMode || 'fw');
  } catch { /* ignore */ }
}

function restoreVtolModePrefs() {
  try {
    const saved = localStorage.getItem('aerocampo.vtolMode');
    if (saved === 'fw' || saved === 'mr') return saved;
  } catch { /* ignore */ }
  return null;
}

function startFlight() {
  if (mode === 'intro') return;
  if (mode === 'flight') return;
  if (modal === 'hangar') hangar.close();
  if (modal === 'settings') {
    controllerPanel.close();
    keyboardPanel.close();
  }
  modal = null;
  mode = 'flight';
  rig.setMode('flight');
  // Restaurar modo persistente si existe, sino usar default del avión
  const savedMode = restoreFlightModePrefs();
  const defaultMode = def?.physics?.defaultMode || 'stabilized';
  physics.setMode(savedMode || defaultMode);
  resetAircraft({ silent: true });
  pilot.setFlightPose(true);
  accumulator = 0;
  holdState.clear();
  cancelDrag();
  applyModeUI();
  rig.snap();
  syncModelToPhysics();
  refreshCamPanels();
  updatePills();
  audio.confirm();
  const cam = CAMERA_MODES[rig.activeFlightMode]?.label || '';
  toasts.show(`¡A volar! ${def.name} · cámara ${cam}`, {
    type: 'ok',
    icon: def.category === 'drone' ? '🚁' : '✈️',
    duration: 2800,
  });
  // Guardar el modo después de iniciar
  saveFlightModePrefs();
}

function exitFlight() {
  if (mode !== 'flight') return;
  if (modal) closeModal();
  mode = 'walk';
  rig.setMode('walk');
  rig.snap();
  pilot.setFlightPose(false);
  crashHandled = false;
  accumulator = 0;
  holdState.clear();
  hud.hideCrash();
  applyDisplayPose();
  applyModeUI();
  refreshCamPanels();
  updatePills();
  audio.click();
  toasts.show('De vuelta a pie. La aeronave queda aparcada.', {
    type: 'info',
    icon: '🚶',
    duration: 2400,
  });
}

/* ========================================================================== */
/*  Acciones de vuelo                                                          */
/* ========================================================================== */

function retryFlight() {
  resetAircraft({ silent: true });
  updatePills();
  audio.confirm();
  toasts.show(`Aeronave reiniciada: ${def.name}`, { type: 'ok', icon: '↺', duration: 2000 });
}

function handleCrash() {
  const reason = physics.crashReason || 'impacto';
  const texts = {
    impacto: 'La aeronave se ha estrellado contra el terreno. Suaviza el descenso y nivela las alas antes de tocar.',
    agua: 'La aeronave ha caído al lago. Aterriza siempre sobre la pista o la hierba firme.',
    obstáculo: 'Colisión contra una estructura del aeródromo. Vigila el hangar, la torre y los contenedores.',
  };
  hud.showCrash({
    reason,
    text: texts[reason] || texts.impacto,
    flightTime,
    maxSpeedKmh,
    planeName: def.name,
  });
  updatePills();
  audio.crash();
}

function cycleCamera() {
  const next = rig.cycleFlightMode();
  rig.snap();
  refreshCamPanels();
  updatePauseSub();
  audio.click();
  const meta = CAMERA_MODES[next];
  toasts.show(`Cámara: ${meta.label}`, { type: 'info', icon: meta.icon, duration: 1700 });
}

function cycleWalkCamera() {
  const next = rig.cycleWalkMode();
  refreshCamPanels();
  audio.click();
  const meta = CAMERA_MODES[next];
  toasts.show(`Cámara a pie: ${meta.label}`, { type: 'info', icon: meta.icon, duration: 1700 });
}

function groundStationKey() {
  if (rig.activeFlightMode !== 'ground') {
    rig.setFlightMode('ground');
    rig.snap();
    refreshCamPanels();
    updatePauseSub();
    audio.click();
    toasts.show('Cámara desde el suelo: sigue la cabeza del piloto · WASD para moverte', {
      type: 'info',
      icon: '📹',
      duration: 2600,
    });
  } else {
    rig.setFlightMode('chase');
    rig.snap();
    refreshCamPanels();
    updatePauseSub();
    audio.click();
    const meta = CAMERA_MODES.chase;
    toasts.show(`Cámara: ${meta.label}`, { type: 'info', icon: meta.icon, duration: 1700 });
  }
}

function setVtolMode(mode) {
  if (!physics?.vtol || (mode !== 'fw' && mode !== 'mr')) return false;
  if (!physics.setVehicleMode(mode)) return false;
  saveVtolModePrefs();
  audio.click();
  if (mode === 'mr') {
    toasts.show('Modo MR · Multirrotor: despega, cierne y maniobra como un dron', {
      type: 'info',
      icon: '🚁',
      duration: 2500,
    });
  } else {
    toasts.show('Modo FW · Ala fija: vuelve a volar como avión', {
      type: 'info',
      icon: '✈️',
      duration: 2500,
    });
  }
  return true;
}

function toggleVtolMode() {
  if (!physics?.vtol) return false;
  return setVtolMode(physics.vehicleMode === 'mr' ? 'fw' : 'mr');
}

function toggleFlightMode(force = null) {
  const next = force || (physics.mode === 'acro' ? 'stabilized' : 'acro');
  if (physics.mode === next) return;
  physics.setMode(next);
  saveFlightModePrefs(); // persist the choice
  audio.click();
  if (next === 'acro') {
    toasts.show('Modo ACRO · sin nivelación automática: giros y acrobacias completas', {
      type: 'warn',
      icon: '🌀',
      duration: 2300,
    });
  } else {
    toasts.show('Modo ESTABILIZADO · nivelación automática', { type: 'ok', icon: '🛩️', duration: 2100 });
  }
}

function adjustFovBy(delta) {
  rig.adjustFov(delta);
  syncCamPanels();
}

function adjustAngleBy(delta) {
  rig.adjustAngle(delta);
  syncCamPanels();
}

function heldFire(id, edge, down, dt, fire) {
  if (edge) {
    fire();
    holdState.set(id, 0.28);
    return;
  }
  if (!down) {
    holdState.delete(id);
    return;
  }
  if (!holdState.has(id)) {
    fire();
    holdState.set(id, 0.28);
    return;
  }
  let t = holdState.get(id) - dt;
  if (t <= 0) {
    fire();
    t += 0.05;
  }
  holdState.set(id, t);
}

/* ========================================================================== */
/*  Teclado / mando: gestión de pausa y salida                                 */
/* ========================================================================== */

function handleUIKeys() {
  if (input.wasPressed('Escape')) {
    if (modal) {
      if (modal === 'settings' && settingsTab === 'controller' && input.wizard && !input.wizard.done) {
        input.cancelCalibration();
        audio.click();
        return;
      }
      closeModal();
      audio.click();
      return;
    }
    if (mode === 'intro') return;
    if (mode === 'flight') {
      if (physics?.crashed) {
        exitFlight();
      } else {
        openModal('pause');
        audio.click();
      }
    }
    return;
  }
  if (mode === 'intro') return;

  if (mode !== 'flight') return;
  if (modal === null) {
    if (input.actionPressed('pause', 'flight')) {
      if (!physics.crashed) {
        openModal('pause');
        audio.click();
      }
    }
  } else if (modal === 'pause') {
    if (input.actionPressed('pause', 'flight')) {
      closeModal();
      audio.click();
    }
  }
}

/* ========================================================================== */
/*  Actualización: paseo                                                       */
/* ========================================================================== */

function updateWalk(dt) {
  if (modal !== null) return;

  if (input.actionPressed('cameraCycle', 'walk')) cycleWalkCamera();

  const wm = rig.activeWalkMode;

  // Mando: throttle/yaw mueven al personaje; pitch/roll giran la cámara.
  const padWalk = input.connected
    ? characterControlsFromPad(input.controls, input.mapping?.id)
    : { forward: 0, right: 0, lookYaw: 0, lookPitch: 0 };

  // Flechas + mando: girar / inclinar la vista (órbita, mirada en 1.ª persona o cámara libre).
  const lookYaw = ((input.key('ArrowLeft') ? 1 : 0) - (input.key('ArrowRight') ? 1 : 0)) + padWalk.lookYaw;
  const lookPitch = ((input.key('ArrowUp') ? 1 : 0) - (input.key('ArrowDown') ? 1 : 0)) + padWalk.lookPitch;
  if (lookYaw || lookPitch) {
    rig.lookWalk(dt, lookYaw, lookPitch);
    rig.lastDragTime = elapsed;
  }

  if (wm === 'free') {
    // Cámara libre: se mueve ella sola; el personaje se queda donde está.
    pilot.update(dt, { forward: 0, right: 0, run: false, jump: false }, rig.camYaw);
    const forward = (input.key('KeyW') ? 1 : 0) - (input.key('KeyS') ? 1 : 0);
    const right = (input.key('KeyD') ? 1 : 0) - (input.key('KeyA') ? 1 : 0);
    const up = (input.key('Space') ? 1 : 0) - (input.key('KeyQ') ? 1 : 0);
    const boost = input.key('ShiftLeft') || input.key('ShiftRight');
    rig.moveFree(dt, { forward, right, up, boost });
    // Botón Y (3) / L2 del mando: inicia el vuelo a pie (en vuelo es el de reaparecer).
    if (input.actionPressed('startFlight', 'walk')) startFlight();
    return;
  }

  const forward = clamp((input.key('KeyW') ? 1 : 0) - (input.key('KeyS') ? 1 : 0) + padWalk.forward, -1, 1);
  const right = clamp((input.key('KeyD') ? 1 : 0) - (input.key('KeyA') ? 1 : 0) + padWalk.right, -1, 1);
  const run = input.key('ShiftLeft') || input.key('ShiftRight');
  const jump = input.actionPressed('jump', 'walk');

  // En modo Personaje la cámara va fijada a la cabeza y el personaje mira hacia donde miras.
  pilot.update(dt, { forward, right, run, jump }, rig.camYaw, wm === 'person' ? rig.camYaw : null);
  if (input.actionPressed('startFlight', 'walk')) startFlight(); // Y / L2 / reaparecer: inicia vuelo a pie
}

/* ========================================================================== */
/*  Actualización: vuelo (solo el mando controla la aeronave)                  */
/* ========================================================================== */

function updateFlight(dt) {
  if (modal !== null) return;
  const kbSettings = keyboardPanel.settings;

  if (physics.crashed) {
    if (input.actionPressed('retryCrash', 'flight')) retryFlight();
    else if (input.actionPressed('exit', 'flight')) exitFlight();
    return;
  }

  // Botones configurables (automáticos según tipo de mando).
  const standardPad = input.pad?.mapping === 'standard';

  // Teclas/botones de cámara / modo / reinicio / salida.
  if (input.actionPressed('cameraCycle', 'flight')) cycleCamera();
  if (input.actionPressed('groundCamera', 'flight')) groundStationKey();
  if (input.actionPressed('modeToggle', 'flight')) toggleFlightMode(); // E por defecto: Estabilizado/Acro
  if (input.actionPressed('vtolToggle', 'flight')) toggleVtolMode(); // Q por defecto: FW/MR (solo Vulture)

  // --- Ejes de gamepad (por defecto 4/5/6/7, configurables) ---
  // Tal como pediste: eje 4 = FOV cámara, eje 5 = inclinación cámara, eje 6 = cambio Estabilizado/Acro.
  // En medio = no toca. Mover arriba/abajo = ajustar.
  const axes = input.axes || [];
  const cameraAxis = Number((input.mapping && input.mapping.cameraAxis !== undefined) ? input.mapping.cameraAxis : (input.settings?.cameraAxis ?? 4));
  const cameraAxis2 = Number((input.mapping && input.mapping.cameraAxis2 !== undefined) ? input.mapping.cameraAxis2 : (input.settings?.cameraAxis2 ?? 5));
  const flightModeAxis = Number((input.mapping && input.mapping.flightModeAxis !== undefined) ? input.mapping.flightModeAxis : (input.settings?.flightModeAxis ?? 6));
  const deadzone = Math.max(0.05, Number(input.settings?.deadzone ?? 0.07));

  const readAxis = (idx) => {
    if (!Number.isFinite(idx) || idx < 0 || idx >= axes.length) return null;
    const raw = Number(axes[idx]);
    return Number.isFinite(raw) ? raw : 0;
  };
  // Soporta ejes centrados en 0 y ejes cuyo reposo es -1/+1 (algunos mandos/gatillos).
  const axisDeltaFromRest = (idx) => {
    const v = readAxis(idx);
    if (v === null) return null;
    const k = `_axisRest_${idx}`;
    if (!holdState.has(k)) {
      // Si arranca cerca de 0 => reposo centrado. Si arranca en extremo => reposo extremo.
      holdState.set(k, Math.abs(v) < 0.35 ? 0 : v);
    }
    let rest = Number(holdState.get(k));
    if (!Number.isFinite(rest)) rest = Math.abs(v) < 0.35 ? 0 : v;
    // Recalibra suave cuando está en reposo para evitar deriva.
    if (Math.abs(v - rest) <= deadzone * 0.6) {
      rest = rest + (v - rest) * 0.15;
      holdState.set(k, rest);
    }
    return v - rest;
  };

  // Eje 4: FOV cámara RC (dron/avión). Centrado = no toca.
  const dFov = axisDeltaFromRest(cameraAxis);
  if (dFov !== null && Math.abs(dFov) > deadzone) {
    const norm = Math.min(1, (Math.abs(dFov) - deadzone) / (1 - deadzone));
    adjustFovBy(-Math.sign(dFov) * norm * 20 * dt); // arriba/- = más FOV, abajo/+ = menos FOV (lento)
  }

  // Eje 5: inclinación/ángulo cámara RC. Centrado = no toca.
  const dAng = axisDeltaFromRest(cameraAxis2);
  if (dAng !== null && Math.abs(dAng) > deadzone) {
    const norm = Math.min(1, (Math.abs(dAng) - deadzone) / (1 - deadzone));
    adjustAngleBy(-Math.sign(dAng) * norm * 16 * dt); // arriba/- = sube ángulo, abajo/+ = baja (lento)
  }

  // Eje 6: canal de POSICION de modo (Acro/Estabilizado), como un interruptor de 2 posiciones.
  // Solo se aplica cuando el eje cambia, para no pisar X ni el modo guardado.
  const modeAxis = readAxis(flightModeAxis);
  const prevModeChannel = holdState.get('_modeChannel') || null;
  const modeChannel = resolveFlightModeChannel({ axis: modeAxis }, prevModeChannel);
  holdState.set('_modeChannel', { axisState: modeChannel.axisState });
  if (modeChannel.mode && physics.mode !== 'libre') {
    toggleFlightMode(modeChannel.mode);
  }
  // Botón equivalente al eje 6 en mandos estándar (PS4/Xbox): R1 por defecto.
  if (input.actionPressed('modeButton', 'flight') && physics.mode !== 'libre') {
    toggleFlightMode();
  }

  // Eje FW/MR (por defecto eje 7): canal de POSICION ala fija <-> multirrotor, solo en aeronaves VTOL.
  // Mismo comportamiento que el eje de modo: solo actúa al cambiar de posición.
  // Si el mando no reporta ese eje (p. ej. BETAFPV solo expone 7 ejes, 0-6, y su interruptor
  // llega como botón B4), se usa el botón configurado (por defecto B4) como eje virtual.
  if (physics.vtol) {
    const vtolAxis = Number((input.mapping && input.mapping.vtolAxis !== undefined)
      ? input.mapping.vtolAxis : (input.settings?.vtolAxis ?? 7));
    const vtolButton = Number((input.mapping && input.mapping.vtolButton !== undefined)
      ? input.mapping.vtolButton : (input.settings?.vtolButton ?? 4));
    const axes = input.axes || [];
    const axisConfigured = Number.isFinite(vtolAxis) && vtolAxis >= 0;
    const axisAvailable = axisConfigured && vtolAxis < axes.length;
    if (standardPad && !axisAvailable) {
      // Mandos estándar (PS4/Xbox): L1 (botón 4) es momentáneo, alterna FW/MR al pulsar.
      if (input.actionPressed('vtolButtonToggle', 'flight')) {
        toggleVtolMode();
      }
    } else {
    let vtolRaw = axisAvailable ? readAxis(vtolAxis) : null;
    let vtolBtnRaw = null;
    if (!axisAvailable && Number.isFinite(vtolButton) && vtolButton >= 0) {
      const b = input.pad?.buttons?.[vtolButton];
      if (b) {
        vtolBtnRaw = (b.pressed || Number(b.value ?? 0) > 0.5) ? 1 : 0;
        // Eje virtual: si el usuario eligió un eje que el mando no reporta,
        // el botón actúa exactamente como ese eje (pulsado = +1/MR, suelto = 0 -> FW).
        if (axisConfigured) vtolRaw = vtolBtnRaw;
      }
    }
    const prevVtolChannel = holdState.get('_vtolChannel') || null;
    const vtolChannel = resolveVtolChannel({ axis: vtolRaw, button: vtolBtnRaw }, prevVtolChannel);
    holdState.set('_vtolChannel', {
      axisState: vtolChannel.axisState,
      buttonState: vtolChannel.buttonState,
    });
    if (vtolChannel.mode) setVtolMode(vtolChannel.mode);
    }
  }

  // Cámara "desde el suelo": se sitúa en la cabeza del piloto.
  // Con WASD el personaje camina (Shift corre, Espacio salta) y la cámara le sigue.
  if (rig.activeFlightMode === 'ground') {
    pilot.setFlightPose(false);
    const forward = (input.key('KeyW') ? 1 : 0) - (input.key('KeyS') ? 1 : 0);
    const right = (input.key('KeyD') ? 1 : 0) - (input.key('KeyA') ? 1 : 0);
    const run = input.key('ShiftLeft') || input.key('ShiftRight');
    const jump = input.wasPressed('Space');
    camera.getWorldDirection(_camFwd);
    const camYaw = Math.atan2(-_camFwd.x, -_camFwd.z);
    pilot.update(dt, { forward, right, run, jump }, camYaw);
  } else {
    pilot.setFlightPose(true);
  }

  // Botones de ángulo/FOV (solo mando estándar; el catálogo central filtra emisoras RC).
  heldFire('angBtnDown', input.actionPressed('angleDown', 'flight'), input.actionDown('angleDown', 'flight'), dt, () => adjustAngleBy(-1));
  heldFire('angBtnUp', input.actionPressed('angleUp', 'flight'), input.actionDown('angleUp', 'flight'), dt, () => adjustAngleBy(1));
  heldFire('fovBtnDown', input.actionPressed('fovDown', 'flight'), input.actionDown('fovDown', 'flight'), dt, () => adjustFovBy(-1));
  heldFire('fovBtnUp', input.actionPressed('fovUp', 'flight'), input.actionDown('fovUp', 'flight'), dt, () => adjustFovBy(1));

  if (input.actionPressed('exit', 'flight')) { // Back: salir
    exitFlight();
    return;
  }
  // R / L2 (PS4) / Y: reaparecer (el triángulo se ignora si está asignado a "ángulo abajo").
  if (input.actionPressed('retry', 'flight')) {
    retryFlight();
    return;
  }

  // Teclado para pilotar la aeronave (se suma al mando/emisora si está conectado).
  // En vista normal: W/S gas, A/D giro, flechas cabeceo/alabeo.
  // En cámara «desde el suelo» (WASD camina al personaje): I/K gas, J/L giro, flechas cabeceo/alabeo.
  const padControls = input.connected
    ? input.controls
    : { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
  const flightControls = combineFlightControls(
    padControls,
    keyboardFlightControls(input.keys, {
      groundView: rig.activeFlightMode === 'ground',
      settings: kbSettings,
    })
  );

  // Estadísticas
  maxSpeedKmh = Math.max(maxSpeedKmh, physics.vel.length() * METERS_PER_UNIT * 3.6);
  flightTime += dt;
  battery = Math.max(0, battery - dt * (physics.activeKind === 'quad' ? 0.0016 : 0.001));

  // Física: mando/emisora o teclado.
  accumulator = Math.min(accumulator + dt, 0.12);
  let steps = 0;
  while (accumulator >= PHYS_STEP && steps < 12) {
    physics.step(PHYS_STEP, flightControls);
    accumulator -= PHYS_STEP;
    steps++;
    if (physics.crashed) break;
  }
  if (steps >= 12) accumulator = 0;

  if (physics.crashed) {
    accumulator = 0;
    if (!crashHandled) {
      crashHandled = true;
      handleCrash();
    }
  } else {
    maxSpeedKmh = Math.max(maxSpeedKmh, physics.vel.length() * METERS_PER_UNIT * 3.6);
  }
}

/* ========================================================================== */
/*  Eventos de puntero (arrastrar para mirar / orbitar)                        */
/* ========================================================================== */

ui.canvas.addEventListener('pointerdown', (e) => {
  if (mode === 'intro' || modal !== null) return;
  if (e.button !== undefined && e.button !== 0) return;
  dragState.active = true;
  dragState.id = e.pointerId;
  dragState.x = e.clientX;
  dragState.y = e.clientY;
  try {
    ui.canvas.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  document.body.classList.add('dragging');
});

// Rueda del ratón a pie (vista del personaje): aleja o acerca el FOV en cualquiera
// de las cámaras a pie (Seguir, Personaje y Libre).
ui.canvas.addEventListener(
  'wheel',
  (e) => {
    if (mode !== 'walk' || modal !== null) return;
    if (!e.deltaY) return;
    e.preventDefault();
    adjustFovBy(Math.sign(e.deltaY) * 2);
  },
  { passive: false }
);

ui.canvas.addEventListener('pointermove', (e) => {
  if (!dragState.active || e.pointerId !== dragState.id) return;
  if (mode === 'intro' || modal !== null) return;
  const dx = e.clientX - dragState.x;
  const dy = e.clientY - dragState.y;
  dragState.x = e.clientX;
  dragState.y = e.clientY;
  rig.drag(dx, dy, true);
});

function endDrag(e) {
  if (!dragState.active) return;
  if (e && e.pointerId !== undefined && e.pointerId !== dragState.id) return;
  dragState.active = false;
  dragState.id = null;
  document.body.classList.remove('dragging');
  try {
    if (e && e.pointerId !== undefined && ui.canvas.hasPointerCapture?.(e.pointerId)) {
      ui.canvas.releasePointerCapture(e.pointerId);
    }
  } catch {
    /* ignore */
  }
}
ui.canvas.addEventListener('pointerup', endDrag);
ui.canvas.addEventListener('pointercancel', endDrag);
ui.canvas.addEventListener('lostpointercapture', endDrag);
window.addEventListener('blur', () => endDrag());

/* ========================================================================== */
/*  Eventos de interfaz                                                        */
/* ========================================================================== */

// Evita que los botones / selects conserven el foco y se activen con Espacio o flechas.
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('button');
  if (btn) btn.blur();
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t && (t.tagName === 'SELECT' || t.type === 'range' || t.type === 'checkbox')) t.blur();
});

ui.brandHome.addEventListener('click', goHome);

ui.btnSettings.addEventListener('click', () => {
  audio.unlock();
  audio.click();
  openModal('settings');
});
ui.btnConfig?.addEventListener('click', () => {
  audio.unlock();
  audio.click();
  openModal('settings');
});

for (const item of $$('[data-settings]')) {
  item.addEventListener('click', () => {
    const what = item.dataset.settings;
    audio.click();
    if (what === 'controller' || what === 'keyboard') selectSettingsTab(what);
  });
}

/* Pestañas y controles del panel de configuración */
for (const tab of ui.settingsTabs) {
  tab.addEventListener('click', () => {
    selectSettingsTab(tab.dataset.tab);
    audio.click();
  });
}

const bindRange = (el, onInput) => {
  if (!el) return;
  el.addEventListener('input', () => {
    onInput();
    setRangeFill(el);
  });
};

bindRange(ui.setBrightness, () => {
  generalDraft.brightness = Number(ui.setBrightness.value);
  ui.setBrightnessVal.textContent = pct(generalDraft.brightness);
  renderer.toneMappingExposure = generalDraft.brightness;
});
bindRange(ui.setVolume, () => {
  const v = Number(ui.setVolume.value);
  ui.setVolumeVal.textContent = pct(v);
  audio.setVolume(v);
  applyVolumeToUI(v);
});
bindRange(ui.setMusic, () => {
  generalDraft.music = Number(ui.setMusic.value);
  ui.setMusicVal.textContent = pct(generalDraft.music);
  audio.setMusicVolume(generalDraft.music);
});
bindRange(ui.setEffects, () => {
  generalDraft.effects = Number(ui.setEffects.value);
  ui.setEffectsVal.textContent = pct(generalDraft.effects);
  audio.setEffectsVolume(generalDraft.effects);
});
bindRange(ui.setEngine, () => {
  generalDraft.engine = Number(ui.setEngine.value);
  ui.setEngineVal.textContent = pct(generalDraft.engine);
  audio.setEngineVolume(generalDraft.engine);
});
bindRange(ui.setDistance, () => {
  generalDraft.drawDistance = Number(ui.setDistance.value) / 100;
  ui.setDistanceVal.textContent = pct(generalDraft.drawDistance);
  applyDrawDistance(generalDraft.drawDistance);
});
ui.setResolution?.addEventListener('change', () => {
  generalDraft.resolution = ui.setResolution.value;
  applyResolution(generalDraft.resolution);
});

// Selector de banda sonora: rellena las opciones desde el catálogo de música.
if (ui.setBand) {
  for (const t of MUSIC_TRACKS) {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = t.label;
    ui.setBand.appendChild(opt);
  }
  ui.setBand.value = general.band;
}
ui.setBand?.addEventListener('change', () => {
  generalDraft.band = ui.setBand.value;
  audio.setMusicTrack(generalDraft.band);
  if (mode === 'intro') audio.startMusic(generalDraft.band); // suena al momento para poder comparar
});

ui.settingsApply?.addEventListener('click', () => {
  Object.assign(general, generalDraft);
  saveGeneral(storage, general);
  saveVolumePref(audio.volume);
  generalSnapshot = { ...general, volume: audio.volume };
  audio.confirm();
});
ui.settingsCancel?.addEventListener('click', () => {
  audio.click();
  closeModal();
});
// Restablecer actúa solo sobre la pestaña actual.
ui.settingsReset?.addEventListener('click', () => {
  audio.click();
  if (settingsTab === 'controller') {
    $('#btn-ctrl-reset')?.click();
    return;
  }
  if (settingsTab === 'keyboard') {
    $('#btn-kb-reset')?.click();
    return;
  }
  if (settingsTab === 'camera') {
    $('[data-pane="camera"] [data-cam="reset"]')?.click();
    return;
  }
  if (settingsTab === 'controls') {
    $('#btn-ctrl-reset')?.click();
    $('#btn-kb-reset')?.click();
    return;
  }
  generalDraft = { ...GENERAL_DEFAULTS };
  audio.setVolume(1);
  applyVolumeToUI(1);
  applyGeneralSettings(generalDraft);
  syncSettingsUI();
});

ui.btnEnter.addEventListener('click', () => {
  audio.unlock();
  enterField();
});

ui.btnExit.addEventListener('click', () => {
  audio.click();
  openModal('exit');
});

ui.btnExitCancel.addEventListener('click', () => {
  audio.click();
  closeModal();
});

let exitPending = false;
ui.btnExitConfirm.addEventListener('click', async () => {
  if (exitPending) return;
  exitPending = true;
  const confirmBtn = ui.btnExitConfirm;
  const cancelBtn = ui.btnExitCancel;
  const originalTitle = ui.exitTitle.textContent;
  const originalSub = ui.exitSub.textContent;
  confirmBtn.disabled = true;
  cancelBtn.disabled = true;
  confirmBtn.textContent = 'Cerrando…';
  audio.click();

  const result = await requestShutdown();
  if (result.ok) {
    audio.confirm();
    ui.exitTitle.textContent = 'Cerrando Aerocampo RC…';
    ui.exitSub.textContent = 'Servidor local detenido. Ya puedes cerrar esta pestaña.';
    confirmBtn.textContent = 'Juego cerrado';
    // El navegador puede permitir cerrar la pestaña si la abrió el lanzador.
    setTimeout(() => {
      try { window.close(); } catch { /* pestaña no cerrable */ }
    }, 500);
    return;
  }

  exitPending = false;
  confirmBtn.disabled = false;
  cancelBtn.disabled = false;
  confirmBtn.textContent = 'Cerrar juego';
  ui.exitTitle.textContent = originalTitle;
  ui.exitSub.textContent = originalSub;
  toasts.show('No se pudo cerrar el servidor local', {
    type: 'error',
    icon: '⚠',
    duration: 4200,
  });
});

// La música de fondo arranca con la primera interacción en el menú
// (los navegadores no dejan sonar audio sin un gesto del usuario).
let menuMusicArmed = true;
const armMenuMusic = () => {
  if (!menuMusicArmed) return;
  menuMusicArmed = false;
  if (mode !== 'intro') return;
  audio.unlock();
  audio.startMusic();
};
document.addEventListener('pointerdown', armMenuMusic);
document.addEventListener('keydown', armMenuMusic);

ui.btnFly.addEventListener('click', () => startFlight());
ui.btnChange.addEventListener('click', () => {
  if (mode === 'walk') openModal('hangar');
});

ui.btnHangar.addEventListener('click', () => {
  if (mode !== 'intro') openModal('hangar');
});
ui.btnCamera.addEventListener('click', () => {
  if (mode !== 'intro') openModal('camera');
});
ui.btnController.addEventListener('click', () => {
  if (mode !== 'intro') openModal('controller');
});
ui.btnKeyboard.addEventListener('click', () => {
  if (mode !== 'intro') openModal('keyboard');
});
ui.btnHelp.addEventListener('click', () => {
  if (mode !== 'intro') openModal('help');
});
ui.padPill.addEventListener('click', () => {
  if (mode !== 'intro') openModal('controller');
});

ui.btnSound.addEventListener('click', () => {
  audio.unlock();
  const next = !audio.muted;
  audio.setMuted(next);
  applySoundButton();
  applyVolumeToUI(audio.volume);
  if (!next) audio.click();
  toasts.show(next ? 'Sonido silenciado' : 'Sonido activado', {
    type: 'info',
    icon: next ? '??' : '??',
    duration: 1600,
  });
});

function applyVolumeToUI(v) {
  const vol = Math.max(0, Math.min(1, Number(v)));
  if (ui.ctlVolume) {
    ui.ctlVolume.value = String(vol);
    ui.ctlVolume.style.setProperty('--vol-pct', `${Math.round(vol * 100)}%`);
    ui.ctlVolume.classList.toggle('muted', !!audio.muted || vol === 0);
  }
}

ui.ctlVolume.addEventListener('input', () => {
  const v = Math.max(0, Math.min(1, Number(ui.ctlVolume.value)));
  audio.setVolume(v);
  saveVolumePref(v);
  applyVolumeToUI(v);
});

ui.modalLayer.addEventListener('click', (e) => {
  const closeBtn = e.target.closest?.('[data-close]');
  if (closeBtn) {
    closeModal();
    audio.click();
    return;
  }
  if (e.target === ui.modalLayer) {
    closeModal();
    audio.click();
  }
});

ui.btnResume.addEventListener('click', () => {
  closeModal();
  audio.click();
});

ui.btnPauseReset.addEventListener('click', () => {
  resetAircraft({ silent: true });
  closeModal();
  updatePills();
  audio.confirm();
  toasts.show(`Aeronave reiniciada: ${def.name}`, { type: 'ok', icon: '↺', duration: 2000 });
});

ui.btnPauseCam.addEventListener('click', () => cycleCamera());

ui.btnPauseExit.addEventListener('click', () => exitFlight());

ui.btnCrashRetry.addEventListener('click', () => retryFlight());

ui.btnCrashWalk.addEventListener('click', () => exitFlight());

/* ========================================================================== */
/*  Cambios de mando                                                           */
/* ========================================================================== */

input.onPadChange = () => {
  const now = input.connected;
  if (now && !padWasConnected) {
    if (mode !== 'intro') {
      toasts.show(`Mando detectado: ${shortPadName(input.padName)}`, {
        type: 'ok',
        icon: '🎮',
        duration: 2400,
      });
    }
  } else if (!now && padWasConnected) {
    if (mode !== 'intro') {
      toasts.show('Mando desconectado', { type: 'warn', icon: '🔌', duration: 2600 });
    }
  }
  padWasConnected = now;
  updatePills();
  if (modal === 'settings' && settingsTab === 'controller') controllerPanel.tick();
};

/* ========================================================================== */
/*  Bucle principal                                                            */
/* ========================================================================== */

function frame(now) {
  requestAnimationFrame(frame);

  let dt = (now - lastFrame) / 1000;
  lastFrame = now;
  if (!Number.isFinite(dt) || dt <= 0) dt = 1 / 60;
  dt = Math.min(dt, 0.05);
  elapsed += dt;

  input.update();
  handleUIKeys();

  if (mode === 'walk') updateWalk(dt);
  else if (mode === 'flight') updateFlight(dt);

  // Sincroniza el modelo con la física (vuelo) o con su pose aparcada.
  if (model) {
    if (mode === 'flight') {
      model.position.copy(physics.pos);
      model.quaternion.copy(physics.quat);
    } else if (displayPose) {
      model.position.copy(displayPose.position);
      model.quaternion.copy(displayPose.quaternion);
    }
    animateProps(dt);
  }

  // Cámara y mundo: en modo Personaje y en cámara "desde el suelo" (cabeza del piloto)
  // se oculta el muñeco para la vista en 1.ª persona.
  if (pilot) {
    const wm = rig.activeWalkMode;
    const closeFree = mode === 'walk' && wm === 'free' && camera.position.distanceToSquared(pilot.pos) < 3.2;
    const groundFirstPerson = mode === 'flight' && rig.activeFlightMode === 'ground';
    pilot.group.visible = !((mode === 'walk' && (wm === 'person' || closeFree)) || groundFirstPerson);
  }
  const focus =
    mode === 'flight' ? physics.pos : mode === 'walk' ? pilot.pos : displayPose ? displayPose.position : null;
  rig.update(dt, elapsed, {
    mode,
    aircraft: { position: model.position, quaternion: model.quaternion, def },
    pilot,
  });
  world.cameraPosition = camera.position;
  world.update(dt, elapsed, focus);

  // HUD de vuelo
  if (mode === 'flight') {
    hud.update({
      tele: physics.getTelemetry(),
      flightMode: rig.activeFlightMode,
      fpvAnalog: rig.fpvAnalogActive,
      analogStatic: rig.fpvStatic,
      analogRainbow: rig.fpvRainbow,
      stationLabel: rig.activeFlightMode === 'ground' ? 'Cabeza del piloto' : rig.station.label,
      flightTime,
      battery,
      pilot,
      time: elapsed,
    });
  }

  // Lectura en vivo del modal de mando
  if (modal === 'settings' && settingsTab === 'controller') controllerPanel.tick();

  // Audio
  audio.update({
    mode,
    kind: physics?.activeKind || (def?.physics?.kind === 'quad' ? 'quad' : 'plane'),
    throttle: mode === 'flight' ? physics.enginePower : 0,
    speed: mode === 'flight' ? physics.vel.length() : 0,
    muted: audio.muted,
    paused: modal !== null || mode === 'intro' || (mode === 'flight' && physics.crashed),
    activeAircraft: mode !== 'intro',
    crashed: mode === 'flight' && physics.crashed,
  });

  const lowResNow = rig.fpvAnalogActive;
  if (lowResNow !== analogLowRes) {
    analogLowRes = lowResNow;
    ui.canvas.style.imageRendering = lowResNow ? 'pixelated' : '';
    onResize();
  }

  renderer.render(scene, camera);
  analogFX.update(dt, {
    active: rig.fpvAnalogActive && !(mode === 'flight' && physics?.crashed),
    level: rig.fpvStatic,
    rainbow: rig.fpvRainbow,
  });
  input.endFrame();
}

/* ========================================================================== */
/*  Arranque                                                                   */
/* ========================================================================== */

mountAircraft(AIRCRAFT_BY_ID[DEFAULT_AIRCRAFT_ID]);
resetAircraft({ silent: true });
applySoundButton();
const savedVol = loadVolumePref();
audio.setVolume(savedVol);
applyVolumeToUI(savedVol);
applyGeneralSettings(general);
applyModeUI();
updatePills();

// API de depuración / pruebas automatizadas
window.__aero = {
  analogFX,
  get mode() { return mode; },
  get modal() { return modal; },
  get def() { return def; },
  get physics() { return physics; },
  get model() { return model; },
  get stats() { return { flightTime, maxSpeedKmh, battery, crashHandled }; },
  get state() {
    return {
      mode,
      modal,
      crashed: mode === 'flight' && !!physics?.crashed,
      crashReason: physics?.crashReason || null,
      flightMode: rig.activeFlightMode,
      walkMode: rig.activeWalkMode,
      fov: rig.fov,
      angle: rig.angle,
      onboard: { ...rig.getOnboardSettings() },
      aircraft: def?.id || null,
      physicsMode: physics?.mode || null,
      vehicleMode: physics?.vehicleMode || null,
      vtol: !!physics?.vtol,
      activeKind: physics?.activeKind || null,
      padConnected: input.connected,
      padName: input.padName,
      pos: physics ? { x: physics.pos.x, y: physics.pos.y, z: physics.pos.z } : null,
      pilot: { x: pilot.pos.x, y: pilot.pos.y, z: pilot.pos.z },
      controls: { ...input.controls },
      station: rig.station?.label || null,
      flightTime,
      maxSpeedKmh,
      battery,
    };
  },
  rig, input, world, pilot, audio, camera, renderer, scene, hud, camPanel, hangar, controllerPanel, toasts,
  selectAircraft, startFlight, exitFlight, cycleCamera, cycleWalkCamera, toggleFlightMode, retryFlight,
  setVtolMode, toggleVtolMode,
  resetAircraft: () => { resetAircraft({ silent: true }); updatePills(); },
  openModal, closeModal, enterField, groundStationKey, adjustFovBy, adjustAngleBy,
};

requestAnimationFrame(frame);

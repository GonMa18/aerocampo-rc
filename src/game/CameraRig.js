import * as THREE from 'three';
import { clamp, damp, dampAngle, DEG, RAD, wrapAngle } from '../utils/math.js';

export const CAMERA_MODES = {
  chase: {
    key: 'chase', label: '3.ª persona', short: 'Tercera persona', icon: '🎥',
    hint: 'Cámara persecutoria detrás del avión o dron.',
    fov: { min: 35, max: 110, def: 62, step: 1, label: 'Campo visual (FOV)' },
    angle: { min: 0, max: 70, def: 16, step: 1, label: 'Elevación' },
  },
  fpv: {
    key: 'fpv', label: 'FPV', short: 'FPV', icon: '🥽',
    hint: 'Vista desde la cámara de a bordo (primera persona).',
    fov: { min: 55, max: 150, def: 90, step: 1, label: 'FOV de la cámara' },
    angle: { min: -90, max: 90, def: 12, step: 1, label: 'Inclinación de la cámara' },
  },

  ground: {
    key: 'ground', label: 'Desde el suelo', short: 'Suelo', icon: '📹',
    hint: 'Cámara fija en el campo siguiendo a la aeronave.',
    fov: { min: 18, max: 75, def: 34, step: 1, label: 'Campo visual (FOV)' },
    angle: { min: -25, max: 25, def: 0, step: 1, label: 'Inclinación' },
  },
  walk: {
    key: 'walk', label: 'Seguir', short: 'Seguir', icon: '🎥',
    hint: 'Cámara en 3.ª persona que sigue al personaje; arrastra el ratón para orbitar.',
    fov: { min: 35, max: 95, def: 55, step: 1, label: 'Campo visual (FOV)' },
    angle: { min: -5, max: 55, def: 14, step: 1, label: 'Elevación' },
  },
  person: {
    key: 'person', label: 'Personaje', short: 'Personaje', icon: '🧍',
    hint: 'Cámara fijada al personaje (primera persona): le sigue siempre; arrastra el ratón para mirar y usa la rueda para cambiar el FOV.',
    fov: { min: 40, max: 100, def: 72, step: 1, label: 'Campo visual (FOV)' },
    angle: { min: -45, max: 45, def: 0, step: 1, label: 'Inclinación de la vista' },
  },
  free: {
    key: 'free', label: 'Libre', short: 'Libre', icon: '🛰️',
    hint: 'Cámara libre e independiente: muévela con WASD y el ratón, sin seguir al personaje.',
    fov: { min: 25, max: 100, def: 60, step: 1, label: 'Campo visual (FOV)' },
    angle: { min: -60, max: 60, def: 0, step: 1, label: 'Inclinación de la vista' },
  },
};

/** Límites de la cámara de a bordo (FPV) que lleva cada aeronave RC. */
export const ONBOARD_CAMERA = {
  fov: { min: 55, max: 150, def: 90, step: 1, label: 'FOV de la cámara' },
  tilt: { min: -90, max: 90, def: 12, step: 1, label: 'Inclinación de la cámara' },
};

/** Metadatos del panel cuando se edita la cámara FPV de a bordo. */
export const ONBOARD_META = {
  key: 'fpv', label: 'Cámara a bordo', short: 'FPV', icon: '🥽',
  hint: 'Cámara FPV de la aeronave RC: FOV e inclinación propios, guardados para cada aeronave.',
  fov: ONBOARD_CAMERA.fov,
  angle: ONBOARD_CAMERA.tilt,
};

export const FLIGHT_MODES = ['chase', 'fpv', 'ground'];

const ONBOARD_DEFAULTS_BY_KIND = {
  trainer: { fov: 82, tilt: 6 },
  sport: { fov: 86, tilt: 10 },
  glider: { fov: 80, tilt: 5 },
  warbird: { fov: 80, tilt: 5 },
  bush: { fov: 85, tilt: 8 },
  biplane: { fov: 85, tilt: 10 },
  jet: { fov: 78, tilt: 4 },
  wing: { fov: 100, tilt: 8 },
  vulture: { fov: 95, tilt: 8 },
  whoop: { fov: 95, tilt: 15 },
  cinewhoop: { fov: 90, tilt: 12 },
  freestyle: { fov: 110, tilt: 28 },
  racing: { fov: 118, tilt: 32 },
  camera: { fov: 82, tilt: 8 },
  hex: { fov: 95, tilt: 15 },
  octo: { fov: 92, tilt: 12 },
};

/** Ajustes por defecto de la cámara a bordo para una aeronave. */
export function onboardDefaults(def) {
  const d = ONBOARD_DEFAULTS_BY_KIND[def?.model?.kind];
  if (d) return { ...d };
  if (def?.category === 'drone') return { fov: 95, tilt: 15 };
  return { fov: ONBOARD_CAMERA.fov.def, tilt: ONBOARD_CAMERA.tilt.def };
}

const STORAGE_KEY = 'aerocampo.cameras';
const ONBOARD_KEY = 'aerocampo.onboardCams';

export class CameraRig {
  constructor(camera, world, storage = null) {
    this.camera = camera;
    this.world = world;
    this.storage = storage;
    this.aircraftDef = null;
    this.onboard = this._loadOnboard();
    this.settings = this._defaults();
    this.load();
    this.mode = 'intro';
    this.time = 0;
    this.camYaw = Math.PI / 2 + 0.22;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.dragging = false;
    this.lastDragTime = -10;
    this.stationIndex = 0;
    this.manualStation = false;
    this.stationLock = 0;
    this.groundStation = { x: 43, z: 6 };
    this.smoothPos = new THREE.Vector3(90, 40, 160);
    this.smoothLook = new THREE.Vector3(0, 5, 0);
    this.freePos = new THREE.Vector3(46, 2, -6);
    this.freeYaw = Math.PI / 2 + 0.22;
    this._lookTarget = new THREE.Vector3();
    this._chasePos = new THREE.Vector3();
    this._chaseLook = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._tiltQ = new THREE.Quaternion();
    this._axisX = new THREE.Vector3(1, 0, 0);
    this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._fpvPos = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._needSnap = true;
  }

  _defaults() {
    return {
      chase: { fov: CAMERA_MODES.chase.fov.def, angle: CAMERA_MODES.chase.angle.def },
      ground: { fov: CAMERA_MODES.ground.fov.def, angle: CAMERA_MODES.ground.angle.def },
      walk: { fov: CAMERA_MODES.walk.fov.def, angle: CAMERA_MODES.walk.angle.def },
      person: { fov: CAMERA_MODES.person.fov.def, angle: CAMERA_MODES.person.angle.def },
      free: { fov: CAMERA_MODES.free.fov.def, angle: CAMERA_MODES.free.angle.def },
      flightMode: 'chase',
      walkMode: 'walk',
      // Señal de la cámara FPV: false = digital (nítida), true = analógica (interferencias).
      fpvAnalog: false,
      // Nivel de nieve/estática de la señal analógica (0..1).
      fpvStatic: 0.5,
      // Nivel del efecto arcoíris / distorsión cromática de la señal analógica (0..1).
      fpvRainbow: 0.35,
    };
  }

  load() {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const d = this._defaults();
      for (const k of ['chase', 'ground', 'walk', 'person', 'free']) {
        const src = parsed[k] || {};
        const meta = CAMERA_MODES[k];
        d[k].fov = clamp(Number.isFinite(src.fov) ? src.fov : meta.fov.def, meta.fov.min, meta.fov.max);
        d[k].angle = clamp(Number.isFinite(src.angle) ? src.angle : meta.angle.def, meta.angle.min, meta.angle.max);
      }
      d.flightMode = FLIGHT_MODES.includes(parsed.flightMode) ? parsed.flightMode : 'chase';
      d.walkMode = ['walk', 'person', 'free'].includes(parsed.walkMode) ? parsed.walkMode : 'walk';
      d.fpvAnalog = parsed.fpvAnalog === true;
      d.fpvStatic = Number.isFinite(parsed.fpvStatic) ? clamp(parsed.fpvStatic, 0, 1) : 0.5;
      d.fpvRainbow = Number.isFinite(parsed.fpvRainbow) ? clamp(parsed.fpvRainbow, 0, 1) : 0.35;
      this.settings = d;
    } catch { /* keep defaults */ }
  }

  save() {
    try { this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
  }

  /* --------------------- Cámara de a bordo (FPV) -------------------- */

  _loadOnboard() {
    const map = {};
    try {
      const parsed = JSON.parse(this.storage?.getItem(ONBOARD_KEY) || 'null');
      if (parsed && typeof parsed === 'object') {
        const f = ONBOARD_CAMERA.fov, t = ONBOARD_CAMERA.tilt;
        for (const [id, v] of Object.entries(parsed)) {
          if (!v || typeof v !== 'object') continue;
          map[id] = {
            fov: clamp(Number.isFinite(v.fov) ? v.fov : f.def, f.min, f.max),
            tilt: clamp(Number.isFinite(v.tilt) ? v.tilt : t.def, t.min, t.max),
          };
        }
      }
    } catch { /* ignore */ }
    return map;
  }

  _saveOnboard() {
    try { this.storage?.setItem(ONBOARD_KEY, JSON.stringify(this.onboard)); } catch { /* ignore */ }
  }

  /** Registra la aeronave activa (su cámara a bordo se recuerda por id). */
  setAircraft(def) {
    this.aircraftDef = def || null;
    this.getOnboardSettings();
  }

  /** Ajustes actuales de la cámara de a bordo de la aeronave activa: { fov, tilt }. */
  getOnboardSettings() {
    const id = this.aircraftDef?.id || '_default';
    if (!this.onboard[id]) {
      this.onboard[id] = onboardDefaults(this.aircraftDef);
    }
    return this.onboard[id];
  }

  setMode(mode) {
    if (this.mode !== mode) {
      this._needSnap = true;
      this.orbitYaw = 0;
      this.orbitPitch = 0;
    }
    this.mode = mode;
    if (mode === 'walk') {
      this.camYaw = Math.PI / 2 + 0.22;
      if (this.settings.walkMode === 'free') this._initFreeFromCamera();
    }
    if (mode === 'flight') {
      this.orbitYaw = 0;
      this.orbitPitch = 0;
    }
  }

  snap() { this._needSnap = true; }

  get activeFlightMode() { return this.settings.flightMode; }
  get activeWalkMode() { return this.settings.walkMode || 'walk'; }
  get activeMeta() {
    if (this.mode === 'flight') {
      if (this.settings.flightMode === 'fpv') return ONBOARD_META;
      return CAMERA_MODES[this.settings.flightMode] || CAMERA_MODES.chase;
    }
    if (this.mode === 'walk') return CAMERA_MODES[this.activeWalkMode] || CAMERA_MODES.walk;
    return CAMERA_MODES.walk;
  }
  get activeKey() {
    if (this.mode === 'flight') return this.settings.flightMode;
    if (this.mode === 'walk') return this.activeWalkMode;
    return 'walk';
  }

  /** Returns the next flight camera mode. */
  cycleFlightMode() {
    const order = FLIGHT_MODES;
    const i = order.indexOf(this.settings.flightMode);
    this.settings.flightMode = order[(i + 1) % order.length];
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this._needSnap = true;
    this.save();
    return this.settings.flightMode;
  }

  setFlightMode(key) {
    if (!FLIGHT_MODES.includes(key)) return;
    if (this.settings.flightMode !== key) this._needSnap = true;
    this.settings.flightMode = key;
    this.save();
  }

  /** Returns the next on-foot camera mode (Seguir / Personaje / Libre). */
  cycleWalkMode() {
    const order = ['walk', 'person', 'free'];
    const i = order.indexOf(this.activeWalkMode);
    const next = order[(i + 1) % order.length];
    this.setWalkMode(next);
    return next;
  }

  setWalkMode(key) {
    if (!['walk', 'person', 'free'].includes(key)) return;
    if (this.settings.walkMode === key) return;
    this.settings.walkMode = key;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.lastDragTime = this.time;
    if (key === 'free') this._initFreeFromCamera();
    this._needSnap = true;
    this.save();
  }

  /** Coloca la cámara libre en la posición y orientación actuales de la cámara. */
  _initFreeFromCamera() {
    const cam = this.camera;
    if (cam.position.lengthSq() > 1e-4) this.freePos.copy(cam.position);
    cam.getWorldDirection(this._v);
    if (this._v.lengthSq() > 1e-6) {
      this.freeYaw = Math.atan2(-this._v.x, -this._v.z);
      const conf = this.settings.free || CAMERA_MODES.free;
      const pitch = Math.asin(clamp(this._v.y, -1, 1));
      this.orbitPitch = clamp(pitch - conf.angle * DEG, -1.25, 1.25);
    } else {
      this.freeYaw = this.camYaw;
    }
    this._needSnap = true;
  }

  _isOnboard() {
    return this.mode === 'flight' && this.settings.flightMode === 'fpv';
  }

  /** Señal analógica en la cámara FPV (solo aplica en modo FPV). */
  get fpvAnalog() { return this.settings.fpvAnalog === true; }
  get fpvAnalogActive() { return this.mode === 'flight' && this.settings.flightMode === 'fpv' && this.fpvAnalog; }
  setFpvAnalog(on) {
    const v = !!on;
    if (this.settings.fpvAnalog === v) return;
    this.settings.fpvAnalog = v;
    this.save();
  }
  get fpvStatic() {
    const v = Number(this.settings.fpvStatic);
    return Number.isFinite(v) ? clamp(v, 0, 1) : 0.5;
  }
  setFpvStatic(v) {
    const next = clamp(Number.isFinite(Number(v)) ? Number(v) : 0.5, 0, 1);
    if (this.settings.fpvStatic === next) return;
    this.settings.fpvStatic = next;
    this.save();
  }
  get fpvRainbow() {
    const v = Number(this.settings.fpvRainbow);
    return Number.isFinite(v) ? clamp(v, 0, 1) : 0.35;
  }
  setFpvRainbow(v) {
    const next = clamp(Number.isFinite(Number(v)) ? Number(v) : 0.35, 0, 1);
    if (this.settings.fpvRainbow === next) return;
    this.settings.fpvRainbow = next;
    this.save();
  }

  getCurrentSettings() {
    if (this._isOnboard()) {
      const ob = this.getOnboardSettings();
      return { fov: ob.fov, angle: ob.tilt };
    }
    if (this.mode === 'walk') return this.settings[this.activeWalkMode] || this.settings.walk;
    return this.settings[this.activeKey] || this.settings.chase;
  }

  _storeFov(value) {
    if (this._isOnboard()) {
      const ob = this.getOnboardSettings();
      ob.fov = value;
      this._saveOnboard();
      return;
    }
    this.getCurrentSettings().fov = value;
    this.save();
  }

  _storeAngle(value) {
    if (this._isOnboard()) {
      const ob = this.getOnboardSettings();
      ob.tilt = value;
      this._saveOnboard();
      return;
    }
    this.getCurrentSettings().angle = value;
    this.save();
  }

  adjustFov(delta) {
    const meta = this.activeMeta;
    if (!meta) return;
    const s = this.getCurrentSettings();
    const next = clamp(Number(s.fov) + Number(delta), meta.fov.min, meta.fov.max);
    this._storeFov(next);
  }

  adjustAngle(delta) {
    const meta = this.activeMeta;
    if (!meta) return;
    const s = this.getCurrentSettings();
    const next = clamp(Number(s.angle) + Number(delta), meta.angle.min, meta.angle.max);
    this._storeAngle(next);
  }

  setFov(value) {
    const meta = this.activeMeta;
    this._storeFov(clamp(Math.round(value), meta.fov.min, meta.fov.max));
  }

  setAngle(value) {
    const meta = this.activeMeta;
    this._storeAngle(clamp(Math.round(value), meta.angle.min, meta.angle.max));
  }

  resetCurrent() {
    if (this._isOnboard()) {
      const d = onboardDefaults(this.aircraftDef);
      const ob = this.getOnboardSettings();
      ob.fov = d.fov;
      ob.tilt = d.tilt;
      this._saveOnboard();
      return;
    }
    const meta = this.activeMeta;
    const s = this.getCurrentSettings();
    s.fov = meta.fov.def;
    s.angle = meta.angle.def;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    if (this.mode === 'walk' && this.activeWalkMode === 'free') {
      this.freeYaw = this.camYaw;
      this.orbitPitch = 0;
    }
    this.save();
  }

  resetAll() {
    const fm = this.settings.flightMode;
    const wm = this.settings.walkMode;
    this.settings = this._defaults();
    this.settings.flightMode = fm;
    this.settings.walkMode = wm;
    this.camYaw = Math.PI / 2 + 0.22;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.save();
  }

  /** Mouse drag: pixels moved. */
  drag(dx, dy, active) {
    if (!active) return;
    if (this.mode === 'walk') {
      const wm = this.activeWalkMode;
      if (wm === 'free') {
        this.freeYaw = wrapAngle(this.freeYaw - dx * 0.0046);
        this.orbitPitch = clamp(this.orbitPitch - dy * 0.003, -1.25, 1.25);
      } else if (wm === 'person') {
        this.camYaw = wrapAngle(this.camYaw - dx * 0.0046);
        this.orbitPitch = clamp(this.orbitPitch - dy * 0.003, -1.25, 1.25);
      } else {
        this.camYaw = wrapAngle(this.camYaw - dx * 0.0046);
        this.orbitPitch = clamp(this.orbitPitch - dy * 0.0028, -0.25, 0.65);
      }
      this.lastDragTime = this.time;
      return;
    }
    if (this.mode !== 'flight') return;
    const cur = this.settings.flightMode;
    if (cur === 'chase') {
      this.orbitYaw = wrapAngle(this.orbitYaw - dx * 0.005);
      this.orbitPitch = clamp(this.orbitPitch - dy * 0.0035, -0.5, 0.75);
      this.lastDragTime = this.time;
    } else if (cur === 'ground') {
      this.orbitYaw = clamp(this.orbitYaw - dx * 0.002, -0.25, 0.25);
      this.orbitPitch = clamp(this.orbitPitch - dy * 0.002, -0.2, 0.3);
      this.lastDragTime = this.time;
    }
  }

  /** Flechas a pie: girar (yawDir) e inclinar (pitchDir) la vista en el modo de cámara activo. */
  lookWalk(dt, yawDir, pitchDir) {
    if (this.mode !== 'walk') return;
    const wm = this.activeWalkMode;
    if (wm === 'free') {
      this.freeYaw = wrapAngle(this.freeYaw + yawDir * 1.9 * dt);
      this.orbitPitch = clamp(this.orbitPitch + pitchDir * 1.25 * dt, -1.25, 1.25);
    } else if (wm === 'person') {
      this.camYaw = wrapAngle(this.camYaw + yawDir * 1.9 * dt);
      this.orbitPitch = clamp(this.orbitPitch + pitchDir * 1.25 * dt, -1.25, 1.25);
    } else {
      this.camYaw = wrapAngle(this.camYaw + yawDir * 1.9 * dt);
      this.orbitPitch = clamp(this.orbitPitch + pitchDir * 0.9 * dt, -0.25, 0.65);
    }
  }

  /** Mueve la cámara libre con WASD / Espacio / Q / Shift. */
  moveFree(dt, { forward = 0, right = 0, up = 0, boost = false } = {}) {
    if (this.mode !== 'walk' || this.activeWalkMode !== 'free') return;
    const conf = this.settings.free || CAMERA_MODES.free;
    const pitch = clamp(conf.angle * DEG + this.orbitPitch, -1.3, 1.3);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const sy = Math.sin(this.freeYaw), cy = Math.cos(this.freeYaw);
    // Vista: (-sy·cp, sp, -cy·cp); derecha: (cy, 0, -sy)
    const dx = -sy * cp * forward + cy * right;
    const dy = sp * forward + up;
    const dz = -cy * cp * forward - sy * right;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-4) {
      const speed = boost ? 27 : 9;
      const k = (Math.min(1, len) / len) * speed * dt;
      this.freePos.x += dx * k;
      this.freePos.y += dy * k;
      this.freePos.z += dz * k;
    }
    const gi = this.world.groundInfoAt(this.freePos.x, this.freePos.z);
    if (this.freePos.y < gi.y + 0.4) this.freePos.y = gi.y + 0.4;
    this.freePos.x = clamp(this.freePos.x, -1300, 1300);
    this.freePos.z = clamp(this.freePos.z, -1300, 1300);
    this.freePos.y = Math.min(this.freePos.y, 900);
  }

  /** Manual ground station cycle; locks auto selection for 6 s. */
  cycleStation() {
    const n = this.world.stations.length;
    this.stationIndex = (this.stationIndex + 1) % n;
    this.manualStation = true;
    this.stationLock = 6;
    return this.world.stations[this.stationIndex];
  }

  get station() { return this.world.stations[this.stationIndex]; }

  _updateTravelStations(dt, aircraftPos) {
    const stations = this.world.stations;
    if (this.stationLock > 0) {
      this.stationLock = Math.max(0, this.stationLock - dt);
      if (this.stationLock === 0) this.manualStation = false;
    }
    if (this.manualStation) return;
    // choose nearest horizontally with hysteresis
    let best = 0, bestD = Infinity;
    const dists = stations.map((s, i) => {
      const d = Math.hypot(s.x - aircraftPos.x, s.z - aircraftPos.z);
      if (d < bestD) { bestD = d; best = i; }
      return d;
    });
    const curD = dists[this.stationIndex] ?? Infinity;
    if (best !== this.stationIndex && bestD * 1.28 < curD - 6) {
      this.stationIndex = best;
    }
  }

  /**
   * aircraft: { position: Vector3, quaternion: Quaternion, def }
   * pilot: pilot instance (pos, yaw)
   */
  update(dt, time, { mode, aircraft, pilot }) {
    this.time = time;
    const cam = this.camera;
    const meta = this.activeMeta;
    const conf = this.getCurrentSettings();
    let fov = conf.fov;
    let near = 0.08;
    const snap = this._needSnap;
    this._needSnap = false;

    if (mode === 'intro') {
      const a = time * 0.085 + 0.6;
      const r = 185;
      this._v.set(-20 + Math.cos(a) * r, 38 + Math.sin(time * 0.13) * 7, 20 + Math.sin(a) * r * 0.8);
      cam.position.copy(this._v);
      this._v.set(10, 6, 10);
      cam.lookAt(this._v);
      fov = 50;
    } else if (mode === 'walk') {
      const wm = this.activeWalkMode;
      if (wm === 'person') {
        // Cámara fijada al personaje (primera persona): le sigue a donde vaya.
        const p = pilot.pos;
        cam.position.set(p.x, p.y + 1.63, p.z);
        this._e.set(clamp(conf.angle * DEG + this.orbitPitch, -1.35, 1.35), this.camYaw, 0, 'YXZ');
        cam.quaternion.setFromEuler(this._e);
        fov = conf.fov;
        near = 0.04;
      } else if (wm === 'free') {
        // Cámara libre: independiente del personaje, se mueve con el ratón y WASD.
        cam.position.copy(this.freePos);
        this._e.set(clamp(conf.angle * DEG + this.orbitPitch, -1.35, 1.35), this.freeYaw, 0, 'YXZ');
        cam.quaternion.setFromEuler(this._e);
        fov = conf.fov;
        near = 0.08;
      } else {
        // Seguir: órbita en 3.ª persona alrededor del personaje.
        const p = pilot.pos;
        const elev = clamp(conf.angle * DEG + this.orbitPitch, -0.25, 1.25);
        const dist = 5.4;
        const cy = this.camYaw;
        const target = this._v.set(p.x, p.y + 1.28, p.z);
        const horizontal = Math.cos(elev) * dist;
        const desired = this._chasePos.set(
          target.x + Math.sin(cy) * horizontal,
          target.y + Math.sin(elev) * dist + 0.15,
          target.z + Math.cos(cy) * horizontal
        );
        const gi = this.world.groundInfoAt(desired.x, desired.z);
        if (desired.y < gi.y + 0.55) desired.y = gi.y + 0.55;
        if (snap) this.smoothPos.copy(desired);
        else {
          const k = 1 - Math.exp(-13 * dt);
          this.smoothPos.lerp(desired, k);
        }
        cam.position.copy(this.smoothPos);
        this._lookTarget.set(p.x - Math.sin(cy) * 0.7, p.y + 1.32, p.z - Math.cos(cy) * 0.7);
        if (snap) this.smoothLook.copy(this._lookTarget);
        else this.smoothLook.lerp(this._lookTarget, 1 - Math.exp(-16 * dt));
        cam.lookAt(this.smoothLook);
        if (this.orbitPitch !== 0 && time - this.lastDragTime > 2.5) this.orbitPitch = damp(this.orbitPitch, 0, 2.0, dt);
      }
    } else if (mode === 'flight') {
      const pos = aircraft.position;
      const quat = aircraft.quaternion;
      const fm = this.settings.flightMode;
      if (fm === 'fpv') {
        const ob = this.getOnboardSettings();
        const anchor = aircraft.def?.model?.fpvCam || [0, 0.12, -0.5];
        this._fpvPos.set(anchor[0], anchor[1], anchor[2]).applyQuaternion(quat).add(pos);
        cam.position.copy(this._fpvPos);
        this._tiltQ.setFromAxisAngle(this._axisX, ob.tilt * DEG);
        this._quat.copy(quat).multiply(this._tiltQ);
        cam.quaternion.copy(this._quat);
        fov = ob.fov;
        near = 0.035;
      } else if (fm === 'ground') {
        // Cámara "desde el suelo": anclada a la cabeza del personaje, no a una estación fija.
        const pp = pilot?.pos || this.station;
        const camPos = this._v.set(pp.x, pp.y + 1.63, pp.z);
        const dist = camPos.distanceTo(pos);
        // look at aircraft with manual look offsets
        const tx = pos.x + this.orbitYaw * dist * 0.6;
        const ty = pos.y + Math.max(3, dist) * Math.tan(conf.angle * DEG) + this.orbitPitch * dist * 0.5;
        const tz = pos.z + this.orbitYaw * dist * 0.15;
        this._lookTarget.set(tx, ty, tz);
        if (snap) this.smoothLook.copy(this._lookTarget);
        else this.smoothLook.lerp(this._lookTarget, 1 - Math.exp(-5.5 * dt));
        this.smoothPos.copy(camPos);
        cam.position.copy(camPos);
        cam.lookAt(this.smoothLook);
        fov = conf.fov;
        near = 0.2;
        // gentle recenter of temporary offsets
        if ((this.orbitYaw !== 0 || this.orbitPitch !== 0) && time - this.lastDragTime > 3) {
          this.orbitYaw = damp(this.orbitYaw, 0, 1.2, dt);
          this.orbitPitch = damp(this.orbitPitch, 0, 1.2, dt);
        }
      } else {
        // Chase (third person)
        if ((this.orbitYaw !== 0 || this.orbitPitch !== 0) && time - this.lastDragTime > 2.2) {
          this.orbitYaw = dampAngle(this.orbitYaw, 0, 3.5, dt);
          this.orbitPitch = damp(this.orbitPitch, 0, 3.5, dt);
        }
        this._e.setFromQuaternion(quat, 'YXZ');
        const yaw = this._e.y;
        const dist = aircraft.def?.model?.chaseDist || 6.5;
        // Nunca por debajo del vehículo: como mínimo a su altura (elevación 0).
        const elev = clamp(conf.angle * DEG + this.orbitPitch, 0, 1.35);
        const oy = yaw + this.orbitYaw;
        // behind vector at yaw (yaw=0 faces -Z, so behind = +Z)
        const bx = Math.sin(oy), bz = Math.cos(oy);
        const targetY = pos.y + (aircraft.def?.category === 'drone' ? 0.06 : 0.25);
        const horizontal = Math.cos(elev) * dist;
        const desired = this._chasePos.set(pos.x + bx * horizontal, targetY + Math.sin(elev) * dist, pos.z + bz * horizontal);
        // keep camera above terrain
        const gi = this.world.groundInfoAt(desired.x, desired.z);
        if (desired.y < gi.y + 0.45) desired.y = gi.y + 0.45;
        // Altura mínima: a la misma altura o ligeramente por encima del vehículo.
        const minCamY = targetY + 0.15;
        if (desired.y < minCamY) desired.y = minCamY;
        // Cámara chase rígida: la posición y el punto de mira se calculan cada frame
        // respecto al avión, sin retraso de suavizado. Así el avión queda siempre fijo
        // en el encuadre aunque acelere o ascienda a fondo (sin temblar ni salirse).
        this.smoothPos.copy(desired);
        cam.position.copy(this.smoothPos);
        // look slightly ahead of the aircraft
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        this._chaseLook.set(pos.x + fx * 0.6, targetY + 0.35, pos.z + fz * 0.6);
        this.smoothLook.copy(this._chaseLook);
        cam.lookAt(this.smoothLook);
        fov = conf.fov;
      }
    }

    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    if (Math.abs(cam.near - near) > 0.005) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
  }

  get fov() { return this.getCurrentSettings().fov; }
  get angle() { return this.getCurrentSettings().angle; }
}

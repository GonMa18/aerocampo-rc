import { $, $$, setRange, paintRange } from './dom.js';
import { CAMERA_MODES } from '../game/CameraRig.js';

/** Panel de cámara: pestañas de modo + sliders de FOV y ángulo. */
export class CameraPanel {
  constructor(rig, { onChange } = {}) {
    this.rig = rig;
    this.onChange = onChange || (() => {});
    this.panel = $('#camera-panel');
    this.body = $('#cam-body');
    this.tabsEl = $('#cam-tabs');
    this.hintEl = $('#cam-hint');
    this.fovLabelEl = $('#cam-fov-label');
    this.fovEl = $('#cam-fov');
    this.fovVal = $('#cam-fov-val');
    this.angleLabel = $('#cam-angle-label');
    this.angleEl = $('#cam-angle');
    this.angleVal = $('#cam-angle-val');
    this.keysEl = $('#cam-keys');
    this.collapseBtn = $('#cam-collapse');

    this.tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cam]');
      if (!btn) return;
      const key = btn.dataset.cam;
      if (this.rig.mode === 'flight') {
        if (this.rig.activeFlightMode === key) return;
        this.rig.setFlightMode(key);
      } else if (this.rig.mode === 'walk') {
        if (this.rig.activeWalkMode === key) return;
        this.rig.setWalkMode(key);
      } else {
        return;
      }
      this.refresh();
      this.onChange();
    });

    this.fovEl.addEventListener('input', () => {
      this.rig.setFov(Number(this.fovEl.value));
      this._paint();
      this.onChange();
    });
    this.angleEl.addEventListener('input', () => {
      this.rig.setAngle(Number(this.angleEl.value));
      this._paint();
      this.onChange();
    });
    this.fovEl.addEventListener('change', () => this.fovEl.blur());
    this.angleEl.addEventListener('change', () => this.angleEl.blur());

    $('#cam-reset').addEventListener('click', () => {
      this.rig.resetCurrent();
      this.syncValues();
      this.onChange();
    });

    this.collapseBtn.addEventListener('click', () => {
      const collapsed = this.panel.classList.toggle('collapsed');
      this.body.classList.toggle('hidden', collapsed);
      this.collapseBtn.textContent = collapsed ? '+' : '–';
      this.collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });
  }

  show(on) {
    this.panel.classList.toggle('hidden', !on);
  }

  refresh() {
    const rig = this.rig;
    const isFlight = rig.mode === 'flight';
    const modeKeys = isFlight ? ['chase', 'fpv', 'ground'] : ['walk', 'person', 'free'];
    const active = rig.activeKey;
    this.tabsEl.innerHTML = modeKeys
      .map((key) => {
        const meta = CAMERA_MODES[key];
        const sel = key === active;
        return `<button class="cam-tab${sel ? ' active' : ''}" data-cam="${key}" role="tab" aria-selected="${sel}" title="${meta.label}">
          <span class="cam-tab-ico">${meta.icon}</span><span>${meta.label}</span>
        </button>`;
      })
      .join('');

    const meta = rig.activeMeta;
    this.hintEl.textContent = meta.hint || '';
    if (this.fovLabelEl) this.fovLabelEl.textContent = meta.fov.label || 'Campo visual (FOV)';
    this.angleLabel.textContent = meta.angle.label;
    this.fovEl.min = String(meta.fov.min);
    this.fovEl.max = String(meta.fov.max);
    this.fovEl.step = String(meta.fov.step || 1);
    this.angleEl.min = String(meta.angle.min);
    this.angleEl.max = String(meta.angle.max);
    this.angleEl.step = String(meta.angle.step || 1);

    let keysText = '';
    if (isFlight) {
      keysText = 'C · cámara · G · estación';
    } else if (rig.mode === 'walk') {
      const wm = rig.activeWalkMode;
      keysText = wm === 'free'
        ? 'WASD mover · Esp/Q altura · ratón mirar'
        : wm === 'person'
          ? 'Arrastra: mirar · flechas · C cambia'
          : 'Arrastra: orbitar · flechas · C cambia';
    }
    this.keysEl.textContent = keysText;

    this.syncValues();
  }

  syncValues() {
    const s = this.rig.getCurrentSettings();
    const meta = this.rig.activeMeta;
    // Pequeño redondeo para que el pulgar nunca exceda el rango.
    const fov = Math.min(meta.fov.max, Math.max(meta.fov.min, s.fov));
    const angle = Math.min(meta.angle.max, Math.max(meta.angle.min, s.angle));
    setRange(this.fovEl, fov);
    setRange(this.angleEl, angle);
    this.fovVal.textContent = `${Math.round(fov)}°`;
    this.angleVal.textContent = `${Math.round(angle)}°`;
  }

  _paint() {
    paintRange(this.fovEl);
    paintRange(this.angleEl);
    this.fovVal.textContent = `${Math.round(Number(this.fovEl.value))}°`;
    this.angleVal.textContent = `${Math.round(Number(this.angleEl.value))}°`;
  }
}

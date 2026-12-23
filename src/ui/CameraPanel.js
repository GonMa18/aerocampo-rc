import { setRange, paintRange } from './dom.js';
import { CAMERA_MODES } from '../game/CameraRig.js';

/**
 * Panel de cámara: pestañas de modo + sliders de FOV y ángulo.
 * Se instancia dos veces sobre el mismo rig: el panel flotante en juego (minimizable)
 * y la pestaña Cámara dentro de Configuración.
 */
export class CameraPanel {
  constructor(rig, { onChange, root = document, collapsible = false } = {}) {
    this.rig = rig;
    this.onChange = onChange || (() => {});
    this.root = root;
    this.collapsible = collapsible;
    const q = (name) => root.querySelector(`[data-cam="${name}"]`);
    this.tabsEl = q('tabs');
    this.hintEl = q('hint');
    this.fovLabelEl = q('fovLabel');
    this.fovEl = q('fov');
    this.fovVal = q('fovVal');
    this.angleLabel = q('angleLabel');
    this.angleEl = q('angle');
    this.angleVal = q('angleVal');
    this.keysEl = q('keys');
    this.resetEl = q('reset');
    this.signalEl = q('signal');
    this.staticRow = q('staticRow');
    this.staticEl = q('static');
    this.staticVal = q('staticVal');
    this.rainbowRow = q('rainbowRow');
    this.rainbowEl = q('rainbow');
    this.rainbowVal = q('rainbowVal');

    this.signalEl?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-analog]');
      if (!btn) return;
      this.rig.setFpvAnalog(btn.dataset.analog === '1');
      this.onChange();
    });
    this.staticEl?.addEventListener('input', () => {
      this.rig.setFpvStatic(Number(this.staticEl.value) / 100);
      this.onChange();
    });
    this.staticEl?.addEventListener('change', () => this.staticEl.blur());
    this.rainbowEl?.addEventListener('input', () => {
      this.rig.setFpvRainbow(Number(this.rainbowEl.value) / 100);
      this.onChange();
    });
    this.rainbowEl?.addEventListener('change', () => this.rainbowEl.blur());

    this.tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cam-mode]');
      if (!btn) return;
      const key = btn.dataset.camMode;
      if (this.rig.mode === 'flight') {
        if (this.rig.activeFlightMode === key) return;
        this.rig.setFlightMode(key);
      } else if (this.rig.mode === 'walk') {
        if (this.rig.activeWalkMode === key) return;
        this.rig.setWalkMode(key);
      } else {
        return;
      }
      this.onChange();
    });

    this.fovEl.addEventListener('input', () => {
      this.rig.setFov(Number(this.fovEl.value));
      this.onChange();
    });
    this.angleEl.addEventListener('input', () => {
      this.rig.setAngle(Number(this.angleEl.value));
      this.onChange();
    });
    this.fovEl.addEventListener('change', () => this.fovEl.blur());
    this.angleEl.addEventListener('change', () => this.angleEl.blur());

    this.resetEl?.addEventListener('click', () => {
      this.rig.resetCurrent();
      this.onChange();
    });

    if (collapsible) {
      this.panel = typeof root === 'string' ? document.querySelector(root) : root;
      this.body = this.panel?.querySelector('#cam-body');
      this.collapseBtn = this.panel?.querySelector('#cam-collapse');
      this.collapseBtn?.addEventListener('click', () => {
        const collapsed = this.panel.classList.toggle('collapsed');
        this.body?.classList.toggle('hidden', collapsed);
        this.collapseBtn.textContent = collapsed ? '+' : '–';
        this.collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      });
    }
  }

  /** Muestra u oculta el panel flotante (la pestaña de Configuración la controla el modal). */
  show(on) {
    if (this.panel) this.panel.classList.toggle('hidden', !on);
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
        return `<button type="button" class="cam-tab${sel ? ' active' : ''}" data-cam-mode="${key}" role="tab" aria-selected="${sel}" title="${meta.label}">
          <span class="cam-tab-ico">${meta.icon}</span><span>${meta.label}</span>
        </button>`;
      })
      .join('');

    const meta = rig.activeMeta;
    if (this.hintEl) this.hintEl.textContent = meta.hint || '';
    if (this.fovLabelEl) this.fovLabelEl.textContent = meta.fov.label || 'Campo visual (FOV)';
    if (this.angleLabel) this.angleLabel.textContent = meta.angle.label;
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
    if (this.keysEl) this.keysEl.textContent = keysText;

    this._syncSignal();
    this.syncValues();
  }

  /** Selector Digital/Analógico: solo se muestra cuando la cámara activa es la FPV. */
  _syncSignal() {
    if (!this.signalEl) return;
    const show = this.rig.mode === 'flight' && this.rig.activeFlightMode === 'fpv';
    this.signalEl.classList.toggle('hidden', !show);
    if (!show) {
      this.staticRow?.classList.add('hidden');
      this.rainbowRow?.classList.add('hidden');
      return;
    }
    const analog = this.rig.fpvAnalog;
    for (const btn of this.signalEl.querySelectorAll('[data-analog]')) {
      const active = (btn.dataset.analog === '1') === analog;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (this.staticRow) {
      this.staticRow.classList.toggle('hidden', !analog);
      if (analog && this.staticEl) {
        const pct = Math.round(this.rig.fpvStatic * 100);
        setRange(this.staticEl, pct);
        if (this.staticVal) this.staticVal.textContent = `${pct}%`;
      }
    }
    if (this.rainbowRow) {
      this.rainbowRow.classList.toggle('hidden', !analog);
      if (analog && this.rainbowEl) {
        const pct = Math.round(this.rig.fpvRainbow * 100);
        setRange(this.rainbowEl, pct);
        if (this.rainbowVal) this.rainbowVal.textContent = `${pct}%`;
      }
    }
  }

  syncValues() {
    const s = this.rig.getCurrentSettings();
    const meta = this.rig.activeMeta;
    const fov = Math.min(meta.fov.max, Math.max(meta.fov.min, s.fov));
    const angle = Math.min(meta.angle.max, Math.max(meta.angle.min, s.angle));
    setRange(this.fovEl, fov);
    setRange(this.angleEl, angle);
    if (this.fovVal) this.fovVal.textContent = `${Math.round(fov)}°`;
    if (this.angleVal) this.angleVal.textContent = `${Math.round(angle)}°`;
  }

  _paint() {
    paintRange(this.fovEl);
    paintRange(this.angleEl);
    if (this.fovVal) this.fovVal.textContent = `${Math.round(Number(this.fovEl.value))}°`;
    if (this.angleVal) this.angleVal.textContent = `${Math.round(Number(this.angleEl.value))}°`;
  }
}

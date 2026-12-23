import { $, esc, setRange, paintRange, fmt, shortPadName } from './dom.js';
import { WIZARD_STEPS } from '../input/Input.js';
import { PRESET_DEFS } from '../input/controller.js';
import { clamp } from '../utils/math.js';

function axisRowHTML(i, mini, role = '', missing = false) {
  const name = mini ? `E${i}` : `Eje ${i}`;
  const roleHTML = !mini && role ? `<span class="ax-role">${esc(role)}</span>` : '';
  return `<div class="axis-row${missing ? ' missing' : ''}" data-axis="${i}">
    <span class="ax-name">${name}${roleHTML}</span>
    <span class="axis-track"><i class="axis-fill"></i></span>
    <span class="ax-val">${missing ? '—' : '0.00'}</span>
  </div>`;
}

/** Pinta/actualiza barras de ejes en vivo sin recrear el DOM si no cambian. */
function renderAxisBars(container, axes, { mini = false, roles = null, padTo = 0 } = {}) {
  if (!container) return;
  const total = mini ? axes.length : Math.max(axes.length, padTo || 0);
  if (!total) {
    if (container._empty !== true) {
      container._empty = true;
      container._sig = '';
      container.innerHTML = '<p class="axis-empty">Sin ejes: conecta el mando o la emisora y pulsa un botón.</p>';
    }
    return;
  }
  const rolesSig = roles ? Object.keys(roles).sort().map((k) => `${k}:${roles[k]}`).join(',') : '';
  const sig = `${total}|${axes.length}|${rolesSig}`;
  if (container._empty || container._sig !== sig) {
    container._empty = false;
    container._sig = sig;
    let html = '';
    for (let i = 0; i < total; i++) {
      html += axisRowHTML(i, mini, roles?.[i] || '', i >= axes.length);
    }
    container.innerHTML = html;
  }
  for (let i = 0; i < total; i++) {
    const row = container.children[i];
    if (!row) continue;
    if (i >= axes.length) continue;
    const v = clamp(Number.isFinite(axes[i]) ? axes[i] : 0, -1, 1);
    const fill = row.querySelector('.axis-fill');
    const val = row.querySelector('.ax-val');
    const left = v >= 0 ? 50 : 50 + v * 50;
    const width = Math.abs(v) * 50;
    fill.style.left = `${left.toFixed(1)}%`;
    fill.style.width = `${width.toFixed(1)}%`;
    fill.classList.toggle('neg', v < 0);
    val.textContent = fmt.signed2(v);
  }
}

/** Rejilla compacta con el valor analógico de todos los botones del mando. */
function renderButtonValues(container, buttons, roles = null) {
  if (!container) return;
  if (!buttons || !buttons.length) {
    if (container._empty !== true) {
      container._empty = true;
      container._sig = '';
      container.innerHTML = '<span class="btn-empty">Sin botones: conecta el mando y pulsa uno.</span>';
    }
    return;
  }
  const vals = Array.from(buttons, (b) => {
    if (!b) return 0;
    const v = typeof b.value === 'number' && Number.isFinite(b.value) ? b.value : 0;
    return b.pressed ? Math.max(v, 1) : v;
  });
  const rolesSig = roles ? Object.keys(roles).sort().map((k) => `${k}:${roles[k]}`).join(',') : '';
  const sig = `${vals.length}|${rolesSig}|${vals.map((v) => (v > 0.005 ? v.toFixed(2) : '0')).join(',')}`;
  if (container._empty || container._sig !== sig) {
    container._empty = false;
    container._sig = sig;
    container.innerHTML = vals.map((v, i) => {
      const role = roles?.[i] || '';
      const roleHTML = role ? `<span class="btn-role">${esc(role)}</span>` : '';
      return `<span class="btn-chip${v > 0.02 ? ' on' : ''}${role ? ' has-role' : ''}" data-btn="${i}"><i>B${i}</i><b>${v.toFixed(2)}</b>${roleHTML}</span>`;
    }).join('');
  }
}

/** Modal de configuración de mando/emisora + asistente de calibración. */
export class ControllerPanel {
  constructor(input, { onFeedback, onNotice } = {}) {
    this.input = input;
    this.onFeedback = onFeedback || (() => {});
    this.onNotice = onNotice || (() => {});
    this.isOpen = false;

    this.padStatus = $('#pad-status');
    this.padSelect = $('#ctrl-pad-select');
    this._padOptsKey = '';
    this.modeEl = $('#ctrl-mode');
    this.hintEl = $('#ctrl-hint');
    this.axisBars = $('#axis-bars');
    this.axisButtons = $('#pad-buttons');
    this.ctl = {
      thr: $('#ctl-thr'), roll: $('#ctl-roll'), pitch: $('#ctl-pitch'), yaw: $('#ctl-yaw'),
    };
    this.wizardEl = $('#wizard');
    this.wizProgress = $('#wiz-progress');
    this.wizDots = $('#wiz-dots');
    this.wizTitle = $('#wiz-title');
    this.wizText = $('#wiz-text');
    this.wizAxes = $('#wiz-axes');
    this.wizMsg = $('#wiz-msg');
    this.btnWizCapture = $('#btn-wiz-capture');
    this.btnWizCancel = $('#btn-wiz-cancel');
    this.inv = { roll: $('#inv-roll'), pitch: $('#inv-pitch'), yaw: $('#inv-yaw') };
    this.dz = $('#ctrl-dz');
    this.dzVal = $('#ctrl-dz-val');
    this.expo = $('#ctrl-expo');
    this.expoVal = $('#ctrl-expo-val');
    this.btnCalibrate = $('#btn-calibrate');
    this.btnReset = $('#btn-ctrl-reset');
    this.axisCam = $('#ctrl-axis-cam');
    this.axisCam2 = $('#ctrl-axis-cam2');
    this.axisMode = $('#ctrl-axis-mode');
    this.axisVtol = $('#ctrl-axis-vtol');
    this.btnVtol = $('#ctrl-btn-vtol');
    this.btnMode = $('#ctrl-btn-mode');
    this.btnAngleDown = $('#ctrl-btn-angle-down');
    this.btnAngleUp = $('#ctrl-btn-angle-up');
    this.btnFovDown = $('#ctrl-btn-fov-down');
    this.btnFovUp = $('#ctrl-btn-fov-up');
    this.btnRetry = $('#ctrl-btn-retry');
    this.btnCycleCamera = $('#ctrl-btn-cycle-camera');
    this.throttleCenter = $('#ctrl-throttle-center');
    this._axisOptsKey = '';
    this._btnOptsKey = '';

    this._last = { status: '', hint: '', dots: '' };

    // --- Eventos de ajustes ---
    this.modeEl.addEventListener('change', () => {
      const value = this.modeEl.value;
      if (value === 'custom' && !this.input.settings.custom) {
        this.modeEl.value = this.input.settings.mode === 'custom' ? 'auto' : this.input.settings.mode;
        this.onFeedback('error');
        this.onNotice('Aún no hay un esquema personalizado: usa «Calibrar mando» primero.', 'warn');
        return;
      }
      this.input.setSettings({ mode: value });
      this.onFeedback('click');
      this._refreshHint();
    });
    this.modeEl.addEventListener('blur', () => this.modeEl.blur());
    if (this.padSelect) {
      this.padSelect.addEventListener('change', () => {
        const index = Number(this.padSelect.value);
        if (Number.isFinite(index) && index >= 0) this.input.selectPad(index);
        this.onFeedback('click');
        this._refreshHint();
        this.padSelect.blur();
      });
    }

    // Selectores de ejes/botones extra (cámara FOV, inclinación, modo de vuelo y FW/MR)
    for (const [key, el] of [
      ['cameraAxis', this.axisCam],
      ['cameraAxis2', this.axisCam2],
      ['flightModeAxis', this.axisMode],
      ['vtolAxis', this.axisVtol],
      ['vtolButton', this.btnVtol],
      ['flightModeButton', this.btnMode],
      ['angleDownButton', this.btnAngleDown],
      ['angleUpButton', this.btnAngleUp],
      ['fovDownButton', this.btnFovDown],
      ['fovUpButton', this.btnFovUp],
      ['retryButton', this.btnRetry],
      ['cycleCameraButton', this.btnCycleCamera],
    ]) {
      if (!el) continue;
      el.addEventListener('change', () => {
        const value = Number(el.value);
        this.input.setSettings({ [key]: Number.isFinite(value) && value >= 0 ? value : -1 });
        this.onFeedback('click');
        this._refreshHint();
      });
      el.addEventListener('blur', () => el.blur());
    }

    for (const key of ['roll', 'pitch', 'yaw']) {
      this.inv[key].addEventListener('change', () => {
        this.input.setSettings({
          invert: {
            roll: this.inv.roll.checked,
            pitch: this.inv.pitch.checked,
            yaw: this.inv.yaw.checked,
          },
        });
        this.onFeedback('click');
      });
    }

    if (this.throttleCenter) {
      this.throttleCenter.addEventListener('change', () => {
        this.input.setSettings({ throttleCenterZero: this.throttleCenter.checked });
        this.onFeedback('click');
        this._refreshHint();
      });
    }

    this.dz.addEventListener('input', () => {
      const v = Number(this.dz.value);
      this.input.setSettings({ deadzone: v });
      this.dzVal.textContent = v.toFixed(2);
      paintRange(this.dz);
    });
    this.expo.addEventListener('input', () => {
      const v = Number(this.expo.value);
      this.input.setSettings({ expo: v });
      this.expoVal.textContent = v.toFixed(2);
      paintRange(this.expo);
    });
    this.dz.addEventListener('change', () => this.dz.blur());
    this.expo.addEventListener('change', () => this.expo.blur());

    this.btnCalibrate.addEventListener('click', () => {
      if (this.input.wizard) return;
      this.input.startCalibration();
      this.onFeedback('confirm');
      requestAnimationFrame(() => this.wizardEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    });

    this.btnWizCapture.addEventListener('click', () => {
      const w = this.input.wizard;
      if (!w) return;
      if (w.done) {
        this.input.cancelCalibration();
        this.onFeedback('click');
        return;
      }
      const res = this.input.captureCalibration();
      this.onFeedback(res?.ok ? 'confirm' : 'error');
      this.renderWizard();
      this.syncSettingsUI();
    });

    this.btnWizCancel.addEventListener('click', () => {
      this.input.cancelCalibration();
      this.onFeedback('click');
    });

    this.btnReset.addEventListener('click', () => {
      this.input.cancelCalibration();
      this.input.resetSettings();
      this.syncSettingsUI();
      this.renderWizard();
      this._refreshHint();
      this.onFeedback('click');
      this.onNotice('Ajustes del mando restablecidos.', 'info');
    });

    // El asistente notifica cambios de estado (incluido el botón A del mando).
    this.input.onWizardChange = () => {
      if (this.isOpen) this.renderWizard();
    };
  }

  open() {
    this.isOpen = true;
    this._last = { status: '', hint: '', dots: '' };
    this.syncSettingsUI();
    this.renderWizard();
    this.tick();
  }

  close() {
    this.isOpen = false;
    if (this.input.wizard) this.input.cancelCalibration();
  }

  syncSettingsUI() {
    const s = this.input.settings;
    this._syncModeSelect();
    this._syncThrottleCenter();
    for (const key of ['roll', 'pitch', 'yaw']) {
      this.inv[key].checked = !!s.invert?.[key];
    }
    setRange(this.dz, s.deadzone);
    setRange(this.expo, s.expo);
    this.dzVal.textContent = Number(s.deadzone).toFixed(2);
    this.expoVal.textContent = Number(s.expo).toFixed(2);
    this._refreshPadSelect(true);
    this._refreshAxisSelects(true);
    this._refreshButtonSelect(true);
    this._refreshHint();
  }

  /** Muestra el esquema realmente activo (p. ej. si un mando estándar ignora la calibración custom de otro). */
  _syncModeSelect() {
    const s = this.input.settings || {};
    const shown = s.mode === 'custom' && this.input.mapping?.id !== 'custom' ? 'auto' : s.mode;
    const value = ['auto', 'standard', 'rc', 'custom'].includes(shown) ? shown : 'auto';
    if (this.modeEl && this.modeEl.value !== value) this.modeEl.value = value;
  }

  /** Checkbox «Throttle 0 en el centro»: refleja el valor efectivo del mando activo. */
  _syncThrottleCenter() {
    if (!this.throttleCenter) return;
    const checked = !!this.input.mapping?.throttleCenterZero;
    if (this.throttleCenter.checked !== checked) this.throttleCenter.checked = checked;
  }

  /** Rellena el selector de mando activo con todos los gamepads conectados. */
  _refreshPadSelect(force = false) {
    if (!this.padSelect) return;
    const pads = typeof this.input.listPads === 'function' ? this.input.listPads() : [];
    const active = this.input.padIndex ?? -1;
    const key = `${pads.map((p) => `${p.index}:${p.id}`).join('|')}::${active}`;
    if (!force && this._padOptsKey === key) return;
    this._padOptsKey = key;
    let html = '';
    if (!pads.length) {
      html = '<option value="-1">Sin mandos detectados</option>';
    } else {
      for (const p of pads) {
        const label = `Mando ${p.index + 1}: ${shortPadName(p.id)} (índice ${p.index})${p.mapping === 'standard' ? ' · estándar' : ''}`;
        html += `<option value="${p.index}">${esc(label)}</option>`;
      }
    }
    this.padSelect.innerHTML = html;
    this.padSelect.value = pads.some((p) => p.index === active) ? String(active) : '-1';
    this.padSelect.disabled = !pads.length;
  }

  /** Rellena los desplegables de botones equivalentes (modo, FW/MR, ángulo cámara y FOV). */
  _refreshButtonSelect(force = false) {
    const buttonsLen = (this.input.pad?.buttons || []).length;
    const map = this.input.mapping || {};
    const defs = [
      ['flightModeButton', this.btnMode, 7],
      ['vtolButton', this.btnVtol, 6],
      ['angleDownButton', this.btnAngleDown, 13],
      ['angleUpButton', this.btnAngleUp, 12],
      ['fovDownButton', this.btnFovDown, 14],
      ['fovUpButton', this.btnFovUp, 15],
      ['retryButton', this.btnRetry, 6],
      ['cycleCameraButton', this.btnCycleCamera, 7],
    ];
    let maxIdx = Math.max(9, buttonsLen - 1);
    for (const [k, , def] of defs) {
      const n = Number(map[k] ?? def);
      if (Number.isFinite(n) && n > maxIdx) maxIdx = n;
    }
    const count = Math.max(buttonsLen, maxIdx + 1, 10);
    const key = `${buttonsLen}|${count}|${defs.map(([k, , def]) => map[k] ?? def).join(',')}`;
    if (!force && this._btnOptsKey === key) return;
    this._btnOptsKey = key;
    for (const [k, el, def] of defs) {
      if (!el) continue;
      const raw = map[k];
      const cur = raw === undefined || raw === null ? def : Number(raw);
      let html = '<option value="-1">Ninguno</option>';
      for (let i = 0; i < count; i++) {
        html += `<option value="${i}">Botón B${i}${i >= buttonsLen ? ' (sin señal)' : ''}</option>`;
      }
      el.innerHTML = html;
      el.value = Number.isFinite(cur) && cur >= 0 && cur < count ? String(cur) : '-1';
    }
  }

  /** Rellena los desplegables de ejes extra con todos los ejes posibles del mando. */
  _refreshAxisSelects(force = false) {
    const axesLen = (this.input.axes || []).length;
    const buttonsLen = (this.input.pad?.buttons || []).length;
    const s = this.input.settings || {};
    const rawFallbackBtn = Number(this.input.mapping?.vtolButton ?? s.vtolButton);
    const fallbackBtn = Number.isFinite(rawFallbackBtn) && rawFallbackBtn >= 0 ? rawFallbackBtn : -1;
    let maxIdx = Math.max(9, axesLen - 1);
    for (const k of ['cameraAxis', 'cameraAxis2', 'flightModeAxis', 'vtolAxis']) {
      const n = Number(s[k]);
      if (Number.isFinite(n) && n > maxIdx) maxIdx = n;
    }
    const count = Math.max(axesLen, maxIdx + 1, 10);
    const key = `${axesLen}|${buttonsLen}|${fallbackBtn}|${count}`;
    if (!force && this._axisOptsKey === key) return;
    this._axisOptsKey = key;
    const defs = [
      ['cameraAxis', this.axisCam, 4],
      ['cameraAxis2', this.axisCam2, 5],
      ['flightModeAxis', this.axisMode, 6],
      ['vtolAxis', this.axisVtol, 7],
    ];
    for (const [k, el, def] of defs) {
      if (!el) continue;
      const raw = s[k];
      const cur = raw === undefined || raw === null ? def : Number(raw);
      let html = '<option value="-1">Ninguno</option>';
      for (let i = 0; i < count; i++) {
        let suffix = '';
        if (i >= axesLen) {
          // El eje FW/MR por defecto (7) usa el botón configurado como eje virtual si el mando
          // no reporta ese eje (p. ej. BETAFPV: 7 ejes 0-6 + interruptor en B4).
          if (k === 'vtolAxis' && i === 7 && fallbackBtn >= 0 && fallbackBtn < Math.max(buttonsLen, 10)) {
            suffix = fallbackBtn >= buttonsLen ? ' (sin señal)' : ` (B${fallbackBtn})`;
          } else {
            suffix = ' (sin señal)';
          }
        }
        html += `<option value="${i}">Eje ${i}${suffix}</option>`;
      }
      el.innerHTML = html;
      el.value = Number.isFinite(cur) && cur >= 0 && cur < count ? String(cur) : '-1';
    }
  }

  _hintText() {
    const s = this.input.settings;
    const id = this.input.mapping?.id;
    if (id === 'custom') {
      const t = this.input.mapping.throttle;
      return `Esquema personalizado calibrado y activo (gas en el eje ${t.axis}). Si cambias de mando, vuelve a calibrar.`;
    }
    const p = PRESET_DEFS[id] || PRESET_DEFS.rc;
    const auto = s.mode === 'auto' ? 'Automático → ' : '';
    const fallback = s.mode === 'custom' && !s.custom ? 'Aún no hay calibración personalizada; se usa el esquema automático. ' : '';
    return `${fallback}${auto}${p.label}: ${p.hint}`;
  }

  _refreshHint() {
    const text = this._hintText();
    if (this._last.hint !== text) {
      this._last.hint = text;
      this.hintEl.textContent = text;
    }
  }

  renderWizard() {
    const w = this.input.wizard;
    if (!w) {
      this.wizardEl.classList.add('hidden');
      this.btnCalibrate.disabled = false;
      this.btnCalibrate.innerHTML = '<span class="btn-label">Calibrar mando</span>';
      return;
    }
    this.wizardEl.classList.remove('hidden');
    this.btnCalibrate.disabled = true;
    this.btnCalibrate.innerHTML = '<span class="btn-label">Calibrando…</span>';

    const total = WIZARD_STEPS.length;
    const done = !!w.done;
    const step = clamp(w.step ?? 0, 0, total);

    this.wizProgress.textContent = done ? 'Completado' : `Paso ${step + 1} de ${total}`;

    const dotsKey = `${step}-${done}`;
    if (this._last.dots !== dotsKey) {
      this._last.dots = dotsKey;
      let html = '';
      for (let i = 0; i < total; i++) {
        const cls = done || i < step ? 'done' : i === step ? 'cur' : '';
        html += `<i class="${cls}"></i>`;
      }
      this.wizDots.innerHTML = html;
    }

    if (done) {
      this.wizTitle.textContent = '¡Mando calibrado!';
      this.wizText.textContent = 'El esquema personalizado ya está activo: gas, alabeo, cabeceo y guiñada responden a tu mando. Pulsa «Cerrar» para volar.';
      this.btnWizCapture.innerHTML = '<span class="btn-label">Cerrar</span>';
      this.btnWizCancel.classList.add('hidden');
    } else {
      const st = WIZARD_STEPS[w.step];
      this.wizTitle.textContent = st?.title || '';
      this.wizText.textContent = st?.text || '';
      this.btnWizCapture.innerHTML = '<span class="btn-label">Capturar</span>';
      this.btnWizCancel.classList.remove('hidden');
    }

    const msg = w.message || '';
    this.wizMsg.textContent = msg;
    this.wizMsg.classList.toggle('err', /^No |^Sin |No se detect/i.test(msg));

    renderAxisBars(this.wizAxes, this.input.axes, { mini: true });
  }

  /** Refresca la lectura en vivo; llamar cada frame con el modal abierto. */
  tick() {
    if (!this.isOpen) return;
    const input = this.input;

    // Botón A del mando = capturar paso (solo si el asistente está activo).
    if (input.wizard && !input.wizard.done) input.wizardPadConfirm();

    // Estado del mando
    const connected = input.connected;
    const axes = input.axes;
    const buttons = input.buttons;
    let statusHTML;
    if (connected) {
      const mapId = input.mapping?.id;
      const mapLabel = mapId === 'custom' ? 'personalizado' : mapId === 'rc' ? 'AETR' : 'estándar';
      statusHTML = `<span class="dot"></span><div><b>${esc(shortPadName(input.padName))}</b><span>Conectado · ${axes.length} ejes · ${buttons.length} botones · índice ${input.padIndex ?? 0} · esquema ${mapLabel}</span></div>`;
    } else {
      statusHTML = '<span class="dot"></span><div><b>Sin mando detectado</b><span>Conecta tu mando o emisora por USB o Bluetooth y pulsa un botón. En Windows algunas emisoras necesitan cable de datos y modo «Joystick / HID».</span></div>';
    }
    if (this._last.status !== statusHTML) {
      this._last.status = statusHTML;
      this.padStatus.innerHTML = statusHTML;
    }
    this.padStatus.classList.toggle('ok', connected);

    // Barras y controles: todos los ejes reportados + los configurados aunque no lleguen
    this._refreshPadSelect();
    this._refreshAxisSelects();
    this._refreshButtonSelect();
    const s = input.settings || {};
    const roles = {};
    const addRole = (key, label) => {
      const idx = Number(s[key]);
      if (Number.isFinite(idx) && idx >= 0) roles[idx] = roles[idx] ? `${roles[idx]}/${label}` : label;
    };
    addRole('cameraAxis', 'FOV');
    addRole('cameraAxis2', 'ÁNG');
    addRole('flightModeAxis', 'MODO');
    addRole('vtolAxis', 'FW/MR');
    const roleIdxs = Object.keys(roles).map(Number);
    const padTo = roleIdxs.length ? Math.max(...roleIdxs) + 1 : 0;
    // Eje virtual FW/MR: si el mando no reporta el eje configurado (p. ej. Eje 7 en BETAFPV),
    // muestra en esa barra el valor del botón sustituto (pulsado = +1 MR, suelto = -1 FW).
    const axesView = Array.from(axes);
    const vtolAxisIdx = Number(s.vtolAxis ?? 7);
    const vtolBtnIdx = Number(input.mapping?.vtolButton ?? s.vtolButton ?? 4);
    if (Number.isFinite(vtolAxisIdx) && vtolAxisIdx >= axesView.length && vtolAxisIdx >= 0
        && Number.isFinite(vtolBtnIdx) && vtolBtnIdx >= 0) {
      const b = input.pad?.buttons?.[vtolBtnIdx];
      if (b) {
        while (axesView.length < vtolAxisIdx) axesView.push(0);
        axesView[vtolAxisIdx] = (b.pressed || Number(b.value ?? 0) > 0.5) ? 1 : -1;
      }
    }
    renderAxisBars(this.axisBars, axesView, { roles, padTo });
    const btnRoles = {};
    const addBtnRole = (key, label) => {
      const idx = Number(input.mapping?.[key] ?? s[key]);
      if (Number.isFinite(idx) && idx >= 0) btnRoles[idx] = btnRoles[idx] ? `${btnRoles[idx]}/${label}` : label;
    };
    addBtnRole('flightModeButton', 'MODO');
    addBtnRole('vtolButton', 'FW/MR');
    addBtnRole('angleDownButton', 'ÁNG−');
    addBtnRole('angleUpButton', 'ÁNG+');
    addBtnRole('fovDownButton', 'FOV−');
    addBtnRole('fovUpButton', 'FOV+');
    addBtnRole('retryButton', 'REINICIAR');
    addBtnRole('cycleCameraButton', 'CÁMARA');
    renderButtonValues(this.axisButtons, input.pad?.buttons || [], btnRoles);
    const c = input.controls || { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
    const thr = `${Math.round(clamp(c.throttle, 0, 1) * 100)}%`;
    if (this.ctl.thr.textContent !== thr) this.ctl.thr.textContent = thr;
    const setSigned = (el, v) => {
      const s = fmt.signed2(v);
      if (el.textContent !== s) el.textContent = s;
    };
    setSigned(this.ctl.roll, c.roll);
    setSigned(this.ctl.pitch, c.pitch);
    setSigned(this.ctl.yaw, c.yaw);

    this._syncModeSelect();
    this._syncThrottleCenter();
    this._refreshHint();
    if (input.wizard) {
      renderAxisBars(this.wizAxes, axes, { mini: true });
      // Mantiene sincronizado el texto si el paso cambió por el botón A.
      if (this._wizStamp !== `${input.wizard.step}|${input.wizard.done}|${input.wizard.message}`) {
        this._wizStamp = `${input.wizard.step}|${input.wizard.done}|${input.wizard.message}`;
        this.renderWizard();
      }
    }
  }
}

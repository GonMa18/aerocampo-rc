import { $, esc } from './dom.js';
import {
  KEYBOARD_ACTIONS,
  DEFAULT_KEYBOARD_SETTINGS,
  keyboardKeyLabel,
  loadKeyboardSettings,
  saveKeyboardSettings,
} from '../input/controller.js';

/**
 * Ventana de configuración del teclado.
 * Permite reasignar cada acción del teclado (vuelo, modos, cámara, pausa...).
 * Las teclas se capturan con el siguiente keydown y se guardan en localStorage.
 */
export class KeyboardPanel {
  constructor(storage, { onFeedback = () => {}, onNotice = () => {}, onChange = null } = {}) {
    this.storage = storage;
    this.settings = loadKeyboardSettings(storage);
    this.onFeedback = onFeedback;
    this.onNotice = onNotice;
    this.onChange = onChange;
    this.isOpen = false;
    this.capturing = null;

    this.groups = [];
    for (const action of KEYBOARD_ACTIONS) {
      let group = this.groups.find((g) => g.name === action.group);
      if (!group) {
        group = { name: action.group, actions: [] };
        this.groups.push(group);
      }
      group.actions.push(action);
    }

    this.list = $('#kb-list');
    this.msg = $('#kb-msg');
    this.btnReset = $('#btn-kb-reset');

    this._onKeyDown = (e) => this._handleCapture(e);
    window.addEventListener('keydown', this._onKeyDown, true);

    this.list?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('[data-kb-action]');
      if (!btn || !this.list.contains(btn)) return;
      this.startCapture(btn.dataset.kbAction);
    });

    this.btnReset?.addEventListener('click', () => {
      this.settings = { ...DEFAULT_KEYBOARD_SETTINGS };
      saveKeyboardSettings(this.storage, this.settings);
      this.capturing = null;
      this._setMsg('Teclado restablecido a los valores por defecto (Q FW/MR · E Estab./Acro).');
      this.render();
      this.onChange?.(this.settings);
      this.onFeedback('click');
      this.onNotice('Teclado restablecido a los valores por defecto.', 'info');
    });
  }

  open() {
    this.isOpen = true;
    this.capturing = null;
    this._setMsg('');
    this.render();
  }

  close() {
    this.isOpen = false;
    this.capturing = null;
  }

  _setMsg(text) {
    if (this.msg) this.msg.textContent = text;
  }

  _labelOf(id) {
    return KEYBOARD_ACTIONS.find((a) => a.id === id)?.label || id;
  }

  startCapture(id) {
    if (!this.isOpen || !KEYBOARD_ACTIONS.some((a) => a.id === id)) return;
    this.capturing = id;
    this._setMsg(`Pulsa una tecla para «${this._labelOf(id)}» · Esc cancela`);
    this.render();
    this.onFeedback('click');
  }

  _handleCapture(e) {
    if (!this.isOpen || !this.capturing) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.repeat) return;

    const action = this.capturing;
    if (e.code === 'Escape') {
      this.capturing = null;
      this._setMsg('Asignación cancelada.');
      this.render();
      return;
    }

    const code = e.code || e.key;
    if (!code) return;
    this.capturing = null;
    this.settings = { ...DEFAULT_KEYBOARD_SETTINGS, ...this.settings, [action]: code };
    saveKeyboardSettings(this.storage, this.settings);

    const dups = KEYBOARD_ACTIONS.filter((a) => a.id !== action && this.settings[a.id] === code);
    const dupNote = dups.length ? ` (también usada en ${dups.map((a) => a.label).join(', ')})` : '';
    this._setMsg(`«${this._labelOf(action)}» → ${keyboardKeyLabel(code)}${dupNote}.`);
    this.render();
    this.onChange?.(this.settings);
    this.onFeedback('confirm');
  }

  render() {
    if (!this.list) return;
    this.list.innerHTML = this.groups
      .map(
        (g) => `
      <div class="kb-group">
        <h4>${esc(g.name)}</h4>
        ${g.actions
          .map((a) => {
            const cap = this.capturing === a.id;
            const shown = cap ? '…' : keyboardKeyLabel(this.settings[a.id]);
            const aria = cap ? 'pulsa una tecla' : shown;
            return `<div class="kb-row"><span class="kb-label">${esc(a.label)}</span><button type="button" class="kb-key${cap ? ' capturing' : ''}" data-kb-action="${a.id}" aria-label="${esc(a.label)}: ${esc(aria)}"><span class="btn-label">${esc(shown)}</span></button></div>`;
          })
          .join('')}
      </div>`
      )
      .join('');
  }
}

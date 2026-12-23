import { esc } from './dom.js';

/** Avisos breves flotantes (toasts). */
export class Toasts {
  constructor(container) {
    this.el = container;
  }

  show(message, { type = 'info', duration = 3200, icon = '' } = {}) {
    if (!this.el) return;
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `${icon ? `<span class="toast-icon">${esc(icon)}</span>` : ''}<span>${esc(message)}</span>`;
    this.el.appendChild(t);
    // Forzar un frame para que la transición de entrada se reproduzca.
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('show')));
    const ttl = Math.max(900, duration);
    setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => t.remove(), 280);
    }, ttl);
    // Como máximo 4 avisos simultáneos.
    while (this.el.children.length > 4) this.el.firstElementChild?.remove();
  }
}

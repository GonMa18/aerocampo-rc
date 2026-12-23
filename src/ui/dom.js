/** Pequeñas utilidades de DOM compartidas por la interfaz. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Pinta el relleno degradado de un input[type=range] (variable CSS --p). */
export function paintRange(input) {
  if (!input) return;
  const min = Number(input.min ?? 0);
  const max = Number(input.max ?? 100);
  const v = Number(input.value ?? 0);
  const p = max > min ? ((v - min) / (max - min)) * 100 : 0;
  const pct = `${Math.max(0, Math.min(100, p)).toFixed(1)}%`;
  input.style.setProperty('--p', pct);
  input.style.setProperty('--pct', pct);
}

/** Fija el valor de un input range y repinta. */
export function setRange(input, value) {
  if (!input) return;
  input.value = String(value);
  paintRange(input);
}

export const fmt = {
  deg: (v) => `${Math.round(v)}°`,
  int: (v) => `${Math.round(v)}`,
  dec1: (v) => (Math.round(v * 10) / 10).toFixed(1).replace('.', ','),
  dec2: (v) => (Math.round(v * 100) / 100).toFixed(2),
  signed2: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`,
  pct: (v) => `${Math.round(v * 100)}%`,
};

export const ICON_PLANE =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 15.6v-2.1l-7.9-4.9V3.3a1.7 1.7 0 0 0-3.4 0v5.3L2.4 13.5v2.1l7.9-2.4v5.2L8 19.8v1.7l4.3-1.2 4.3 1.2v-1.7l-2.3-1.4v-5.2l7.3 2.4Z"/></svg>';

export const ICON_DRONE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="5" r="2.6"/><circle cx="19" cy="5" r="2.6"/><circle cx="5" cy="19" r="2.6"/><circle cx="19" cy="19" r="2.6"/><path d="m7 7 4 4m6-4-4 4m-6 10 4-4m6 4-4-4"/><rect x="9.6" y="9.6" width="4.8" height="4.8" rx="1.2" fill="currentColor" stroke="none"/></svg>';

export function categoryLabel(def) {
  return def.category === 'drone' ? 'Dron' : 'Avión';
}

/** Normaliza el id de un mando para mostrarlo corto y legible. */
export function shortPadName(id) {
  if (!id) return 'Sin mando';
  let s = String(id).replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) s = String(id).trim();
  return s.length > 30 ? `${s.slice(0, 28)}…` : s;
}

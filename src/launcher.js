/**
 * Cierre del servidor local desde el propio juego.
 *
 * Vite expone `VITE_AEROCAMPO_SHUTDOWN_TOKEN` al arrancar (ver vite.config.js)
 * y publica el endpoint `POST /__aerocampo/shutdown`. Al confirmar «Cerrar
 * juego» se llama a ese endpoint y el proceso de Vite termina; el lanzador
 * detecta la salida y se cierra también.
 */

const SHUTDOWN_PATH = '/__aerocampo/shutdown';

/** Devuelve el token inyectado por Vite, o cadena vacía fuera del servidor. */
export function getShutdownToken() {
  try {
    const token = import.meta.env?.VITE_AEROCAMPO_SHUTDOWN_TOKEN;
    return typeof token === 'string' ? token : '';
  } catch {
    return '';
  }
}

/** URL local de apagado; vacía si no hay token. */
export function shutdownUrl(token) {
  if (typeof token !== 'string' || token === '') return '';
  return `${SHUTDOWN_PATH}?token=${encodeURIComponent(token)}`;
}

/**
 * Pide al servidor local que se cierre.
 * @returns {Promise<{ok: boolean, reason?: string}>}
 */
export async function requestShutdown({ token = getShutdownToken(), fetchImpl = globalThis.fetch } = {}) {
  const url = shutdownUrl(token);
  if (!url || typeof fetchImpl !== 'function') return { ok: false, reason: 'unavailable' };
  try {
    const response = await fetchImpl(url, { method: 'POST' });
    if (!response?.ok) return { ok: false, reason: `http-${response?.status ?? 0}` };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

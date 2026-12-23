/**
 * Ajustes generales del simulador (pestaña «General» de Configuración).
 * Funciones puras: sin DOM ni localStorage directo (se pasa el storage).
 */
import { MUSIC_TRACKS } from '../audio/music.js';

export const GENERAL_KEY = 'aerocampo.general';

export const RESOLUTION_PRESETS = [
  { id: 'low', label: 'Baja', scale: 0.6 },
  { id: 'normal', label: 'Normal', scale: 1 },
  { id: 'high', label: 'Alta', scale: 1.5 },
];

export const GENERAL_DEFAULTS = Object.freeze({
  brightness: 1, // exposición del tone mapping
  music: 0.7, // volumen del canal de música
  band: MUSIC_TRACKS[0].id, // banda sonora del menú (id de MUSIC_TRACKS)
  effects: 1, // volumen del canal de efectos
  engine: 1, // volumen del sonido de motor, viento y hélices
  resolution: 'normal', // id de RESOLUTION_PRESETS
  drawDistance: 1, // 0.3-1: escala del plano lejano y de la niebla
});

const clamp = (v, min, max, fallback) => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

export function normalizeGeneral(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = GENERAL_DEFAULTS;
  return {
    brightness: clamp(r.brightness, 0.5, 1.6, d.brightness),
    music: clamp(r.music, 0, 1, d.music),
    band: MUSIC_TRACKS.some((t) => t.id === r.band) ? r.band : d.band,
    effects: clamp(r.effects, 0, 1, d.effects),
    engine: clamp(r.engine, 0, 1, d.engine),
    resolution: RESOLUTION_PRESETS.some((p) => p.id === r.resolution) ? r.resolution : d.resolution,
    drawDistance: clamp(r.drawDistance, 0.3, 1, d.drawDistance),
  };
}

export function loadGeneral(storage) {
  try {
    const raw = storage?.getItem(GENERAL_KEY);
    if (!raw) return { ...GENERAL_DEFAULTS };
    return normalizeGeneral(JSON.parse(raw));
  } catch {
    return { ...GENERAL_DEFAULTS };
  }
}

export function saveGeneral(storage, settings) {
  try {
    storage?.setItem(GENERAL_KEY, JSON.stringify(normalizeGeneral(settings)));
  } catch {
    /* almacenamiento no disponible o lleno: se ignora */
  }
}

export function resolutionScale(id) {
  return RESOLUTION_PRESETS.find((p) => p.id === id)?.scale ?? 1;
}

// Escala del mundo: el piloto modelado mide 1.9775 unidades y debe medir 1,75 m.
export const PILOT_HEIGHT_UNITS = 1.9775;
export const PILOT_HEIGHT_METERS = 1.75;
export const METERS_PER_UNIT = PILOT_HEIGHT_METERS / PILOT_HEIGHT_UNITS; // 0.884956...
export const unitsToMeters = (v) => v * METERS_PER_UNIT;
export const unitsToKmh = (v) => v * METERS_PER_UNIT * 3.6;

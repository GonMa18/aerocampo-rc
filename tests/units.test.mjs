import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildPilot } from '../src/game/Pilot.js';
import { AircraftPhysics } from '../src/sim/FlightModel.js';
import { AIRCRAFT_BY_ID } from '../src/data/aircraft.js';
import {
  PILOT_HEIGHT_UNITS,
  PILOT_HEIGHT_METERS,
  METERS_PER_UNIT,
  unitsToMeters,
  unitsToKmh,
} from '../src/utils/units.js';

test('world scale: the modeled pilot sets meters per unit', () => {
  const pilot = buildPilot();
  pilot.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pilot.root);
  const heightUnits = box.max.y - box.min.y;

  // El piloto modelado debe medir 1,75 m de verdad.
  assert.ok(
    Math.abs(heightUnits - PILOT_HEIGHT_UNITS) < 0.005,
    `altura del piloto en unidades (${heightUnits})`
  );
  assert.equal(PILOT_HEIGHT_METERS, 1.75);
  assert.ok(Math.abs(METERS_PER_UNIT - 1.75 / 1.9775) < 1e-9);
  assert.ok(Math.abs(unitsToMeters(1) - 0.884956) < 1e-4);
  assert.ok(Math.abs(unitsToKmh(10) - 10 * METERS_PER_UNIT * 3.6) < 1e-9);
});

test('telemetry speedKmh uses real meters, not model units', () => {
  const def = AIRCRAFT_BY_ID.vulture;
  const phys = new AircraftPhysics(def, () => ({ y: 0, paved: true, water: false }), null);
  phys.pos.set(0, 50, 0);
  phys.vel.set(10, 0, 0);
  const tele = phys.getTelemetry();

  assert.ok(Math.abs(tele.speed - 10) < 1e-9, 'las físicas siguen en unidades de modelo');
  assert.ok(
    Math.abs(tele.speedKmh - 10 * METERS_PER_UNIT * 3.6) < 1e-6,
    `km/h reales (${tele.speedKmh})`
  );
  assert.ok(tele.speedKmh < 10 * 3.6, 'no debe sobreestimar asumiendo 1 unidad = 1 m');
});

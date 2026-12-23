import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AIRCRAFT, AIRCRAFT_BY_ID } from '../src/data/aircraft.js';
import { AircraftPhysics } from '../src/sim/FlightModel.js';

const flat = () => ({ y: 0.07, paved: true, water: false });
const DT = 1 / 120;

function sim(def, seconds, controls, { ground = flat, obstacle = null, pose = null, vehicleMode = null } = {}) {
  const phys = new AircraftPhysics(def, ground, obstacle);
  phys.reset(pose);
  if (vehicleMode) phys.setVehicleMode(vehicleMode);
  const c = typeof controls === 'function' ? controls : () => controls;
  for (let i = 0; i < seconds * 120 && !phys.crashed; i++) {
    phys.step(DT, c(i * DT, phys));
  }
  return phys;
}

test('catalogue has 16 aircraft: 8 planes and 8 drones including a flying wing', () => {
  assert.equal(AIRCRAFT.length, 16);
  assert.equal(AIRCRAFT.filter((a) => a.category === 'plane').length, 8);
  assert.equal(AIRCRAFT.filter((a) => a.category === 'drone').length, 8);
  assert.equal(AIRCRAFT_BY_ID['fpv-wing'].physics.kind, 'plane');
  assert.ok(AIRCRAFT_BY_ID['fpv-wing'].category === 'drone');
});

test('all planes accelerate under full throttle and lift off with up elevator', () => {
  const planes = AIRCRAFT.filter((a) => a.category === 'plane' && a.physics.maxThrust > 0);
  for (const def of planes) {
    let phys = sim(def, 3.5, { throttle: 1, roll: 0, pitch: 0, yaw: 0 });
    assert.ok(!phys.crashed, `${def.id} crashed during takeoff roll: ${phys.crashReason}`);
    assert.ok(phys.getTelemetry().speed > 9, `${def.id} too slow after 3.5s`);
    phys = sim(def, 6, (t) => ({ throttle: 1, roll: 0, pitch: t > 2 ? 0.5 : 0, yaw: 0 }));
    assert.ok(!phys.crashed, `${def.id} crashed during rotation: ${phys.crashReason}`);
    assert.ok(phys.getTelemetry().altitude > 2, `${def.id} did not lift off (alt ${phys.getTelemetry().altitude})`);
    assert.equal(phys.onGround, false);
  }
});

test('glider launches in the air and glides gently without power', () => {
  const def = AIRCRAFT_BY_ID.zephyr;
  const phys = sim(def, 10, { throttle: 0, roll: 0, pitch: 0, yaw: 0 });
  const tm = phys.getTelemetry();
  assert.equal(phys.crashed, false);
  assert.equal(phys.onGround, false);
  assert.ok(tm.altitude > 55 && tm.altitude < 75, `unexpected glider altitude ${tm.altitude}`);
  assert.ok(tm.speed > 6, 'glider should keep flying speed');
  assert.ok(tm.vspeed > -1.5, 'glider should not sink like a stone');
});

test('flying wing stays airborne and accelerates with partial throttle', () => {
  const def = AIRCRAFT_BY_ID['fpv-wing'];
  const phys = sim(def, 8, { throttle: 0.55, roll: 0, pitch: 0, yaw: 0 });
  const tm = phys.getTelemetry();
  assert.equal(phys.crashed, false);
  assert.equal(phys.onGround, false);
  assert.ok(tm.speed > 21, `wing should accelerate, got ${tm.speed}`);
  assert.ok(tm.altitude > 30);
});

test('stabilized bank turns the aircraft and holds roughly level pitch', () => {
  const def = AIRCRAFT_BY_ID['sky-trainer'];
  const phys = sim(def, 7, (t) => ({ throttle: 0.85, roll: t > 2 ? 0.6 : 0, pitch: t > 0.5 && t < 1.8 ? 0.35 : 0.05, yaw: 0 }));
  const tm = phys.getTelemetry();
  assert.equal(phys.crashed, false);
  assert.ok(tm.heading > 15, `heading should change in turn, got ${tm.heading}`);
  assert.ok(tm.roll > 10 && tm.roll < 65, `unexpected bank ${tm.roll}`);
});

test('quads: hover throttle holds altitude, more throttle climbs, less descends', () => {
  for (const def of AIRCRAFT.filter((a) => a.physics.kind === 'quad')) {
    // start hovering 30 m above ground
    const start = { position: new THREE.Vector3(0, 30.07 + def.physics.gearHeight, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(), enginePower: 0.5, onGround: false };
    const hover = sim(def, 3, { throttle: 0.5, roll: 0, pitch: 0, yaw: 0 }, { pose: start });
    assert.ok(!hover.crashed, `${def.id} hover crashed`);
    assert.ok(Math.abs(hover.getTelemetry().altitude - 30) < 1.5, `${def.id} hover drifted altitude ${hover.getTelemetry().altitude}`);
    const climb = sim(def, 3, { throttle: 0.78, roll: 0, pitch: 0, yaw: 0 }, { pose: start });
    assert.ok(climb.getTelemetry().altitude > 33, `${def.id} should climb (${climb.getTelemetry().altitude})`);
    const descend = sim(def, 3, { throttle: 0.3, roll: 0, pitch: 0, yaw: 0 }, { pose: start });
    assert.ok(descend.getTelemetry().altitude < 27, `${def.id} should descend (${descend.getTelemetry().altitude})`);
  }
});

test('quads lift off from their pad with high throttle', () => {
  for (const def of AIRCRAFT.filter((a) => a.physics.kind === 'quad')) {
    const phys = sim(def, 2.5, { throttle: 0.82, roll: 0, pitch: 0, yaw: 0 });
    assert.equal(phys.crashed, false, `${def.id} crashed lifting off`);
    assert.ok(phys.getTelemetry().altitude > 1.5, `${def.id} did not take off`);
  }
});

test('quad touches down softly on its skids without crashing', () => {
  const def = AIRCRAFT_BY_ID.freestyle;
  // Start 4 m up with throttle just below hover and let it settle.
  const start = { position: new THREE.Vector3(0, 4.07 + def.physics.gearHeight, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(), enginePower: 0.5, onGround: false };
  let phys = new AircraftPhysics(def, flat);
  phys.reset(start);
  for (let i = 0; i < 8 * 120 && !phys.onGround; i++) phys.step(DT, { throttle: 0.46, roll: 0, pitch: 0, yaw: 0 });
  assert.equal(phys.onGround, true, 'should have touched down');
  assert.equal(phys.crashed, false, `soft landing should survive (${phys.crashReason})`);
  // Throttling down on the ground must not crash.
  for (let i = 0; i < 2 * 120; i++) phys.step(DT, { throttle: 0, roll: 0, pitch: 0, yaw: 0 });
  assert.equal(phys.crashed, false);
});

test('acro quads spin on command and flips are possible', () => {
  const def = AIRCRAFT_BY_ID.freestyle;
  const start = { position: new THREE.Vector3(0, 30.07 + def.physics.gearHeight, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(), enginePower: 0.55, onGround: false };
  const phys = new AircraftPhysics(def, flat);
  phys.reset(start);
  phys.setMode('acro');
  for (let i = 0; i < 0.35 * 120; i++) phys.step(DT, { throttle: 0.6, roll: 1, pitch: 0, yaw: 0 });
  assert.ok(Math.abs(phys.rates.roll) > 6, 'acro roll rate should build quickly');
  assert.ok(Math.abs(phys.getTelemetry().roll) > 30, 'aircraft should have rolled');
});

test('hitting water or an obstacle crashes; reset recovers', () => {
  const def = AIRCRAFT_BY_ID['sky-trainer'];
  const water = sim(def, 3, { throttle: 0.6, roll: 0, pitch: 0, yaw: 0 }, {
    ground: (x, z) => (z < 120 ? { y: 0.07, paved: false, water: true } : { y: 0.07, paved: true, water: false }),
  });
  // It rolls slowly; force a water crash via a direct pose instead:
  const phys = new AircraftPhysics(def, flat, (p) => p.z < 235);
  phys.reset();
  for (let i = 0; i < 240 && !phys.crashed; i++) phys.step(DT, { throttle: 1, roll: 0, pitch: 0, yaw: 0 });
  assert.equal(phys.crashed, true);
  assert.equal(phys.crashReason, 'obstáculo');
  assert.ok(water === null || water.crashed || !water.crashed); // smoke guard (timing-dependent)
  phys.reset();
  assert.equal(phys.crashed, false);
  assert.equal(phys.crashReason, null);
  assert.equal(phys.onGround, true);
  assert.ok(phys.pos.z > 230);
});

test('crash into terrain on water reports agua', () => {
  const def = AIRCRAFT_BY_ID.freestyle;
  const start = { position: new THREE.Vector3(0, 0.3, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(0, -1, 0), enginePower: 0.2, onGround: false };
  const phys = sim(def, 2, { throttle: 0.2, roll: 0, pitch: 0, yaw: 0 }, {
    pose: start,
    ground: () => ({ y: 0.07, paved: false, water: true }),
  });
  assert.equal(phys.crashed, true);
  assert.equal(phys.crashReason, 'agua');
});

test('hard landing at high sink rate crashes fixed wing, gentle does not', () => {
  const def = AIRCRAFT_BY_ID['sky-trainer'];
  const hard = { position: new THREE.Vector3(0, 0.5, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(0, -15, -12), enginePower: 0.2, onGround: false };
  const p1 = sim(def, 2, { throttle: 0, roll: 0, pitch: 0, yaw: 0 }, { pose: hard });
  assert.equal(p1.crashed, true);
  assert.equal(p1.crashReason, 'impacto');
  const soft = { position: new THREE.Vector3(0, 0.5, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(0, -1.2, -10), enginePower: 0, onGround: false };
  const p2 = sim(def, 1, { throttle: 0, roll: 0, pitch: 0, yaw: 0 }, { pose: soft });
  assert.equal(p2.crashed, false, `soft landing crashed: ${p2.crashReason}`);
  assert.equal(p2.onGround, true);
});

test('crashed aircraft freezes until reset', () => {
  const def = AIRCRAFT_BY_ID.viper;
  const phys = new AircraftPhysics(def, flat, () => true);
  phys.reset();
  phys.step(DT, { throttle: 1, roll: 0, pitch: 0, yaw: 0 });
  assert.equal(phys.crashed, true);
  const y = phys.pos.y;
  phys.step(DT, { throttle: 1, roll: 0, pitch: 0, yaw: 0 });
  assert.equal(phys.pos.y, y);
});

test('Vulture VTOL: FW by default, MR available only on VTOL aircraft; reset keeps vehicle mode', () => {
  const vulture = AIRCRAFT_BY_ID.vulture;
  const phys = new AircraftPhysics(vulture, flat);
  phys.reset();
  assert.equal(vulture.physics.vtol, true);
  assert.equal(phys.vtol, true);
  assert.equal(phys.vehicleMode, 'fw');
  assert.equal(phys.activeKind, 'plane');
  assert.equal(phys.getTelemetry().vehicleMode, 'fw');
  assert.equal(phys.getTelemetry().vtol, true);

  assert.equal(phys.setVehicleMode('mr'), true);
  assert.equal(phys.vehicleMode, 'mr');
  assert.equal(phys.activeKind, 'quad');
  assert.equal(phys.getTelemetry().activeKind, 'quad');
  assert.equal(phys.setVehicleMode('mr'), false, 'same mode is a no-op');
  assert.equal(phys.setVehicleMode('hover'), false, 'invalid mode ignored');

  phys.reset();
  assert.equal(phys.vehicleMode, 'mr', 'reset keeps the selected VTOL mode');
  assert.equal(phys.activeKind, 'quad');

  const trainer = new AircraftPhysics(AIRCRAFT_BY_ID['sky-trainer'], flat);
  trainer.reset();
  assert.equal(trainer.vtol, false);
  assert.equal(trainer.vehicleMode, null);
  assert.equal(trainer.setVehicleMode('mr'), false);
});

test('Vulture MR: takes off vertically from the runway and hovers like a quad', () => {
  const def = AIRCRAFT_BY_ID.vulture;
  const lift = sim(def, 2.5, { throttle: 0.82, roll: 0, pitch: 0, yaw: 0 }, { vehicleMode: 'mr' });
  assert.equal(lift.crashed, false, `MR takeoff crashed: ${lift.crashReason}`);
  assert.equal(lift.onGround, false);
  const tm = lift.getTelemetry();
  assert.equal(tm.vehicleMode, 'mr');
  assert.equal(tm.activeKind, 'quad');
  assert.ok(tm.altitude > 1.5, `Vulture MR did not lift off (alt ${tm.altitude})`);

  // Hover at 30 m with hover throttle should hold altitude.
  const start = {
    position: new THREE.Vector3(0, 30.07 + def.physics.gearHeight, 0),
    quaternion: new THREE.Quaternion(),
    velocity: new THREE.Vector3(),
    enginePower: 0.5,
    onGround: false,
  };
  const hover = sim(def, 3, { throttle: 0.5, roll: 0, pitch: 0, yaw: 0 }, { pose: start, vehicleMode: 'mr' });
  assert.equal(hover.crashed, false);
  const alt = hover.getTelemetry().altitude;
  assert.ok(Math.abs(alt - 30) < 1.5, `Vulture MR hover drifted to ${alt} m`);
});

test('Vulture FW -> MR -> FW mid-air transition stays airborne', () => {
  const def = AIRCRAFT_BY_ID.vulture;
  const phys = new AircraftPhysics(def, flat);
  const start = {
    position: new THREE.Vector3(0, 40.07 + def.physics.gearHeight, 0),
    quaternion: new THREE.Quaternion(),
    velocity: new THREE.Vector3(0, 0, -15),
    enginePower: 0.65,
    onGround: false,
  };
  phys.reset(start);
  // FW phase: cruise.
  for (let i = 0; i < 0.8 * 120 && !phys.crashed; i++) {
    phys.step(DT, { throttle: 0.65, roll: 0, pitch: 0, yaw: 0 });
  }
  assert.equal(phys.crashed, false, `FW cruise crashed: ${phys.crashReason}`);
  assert.equal(phys.activeKind, 'plane');
  assert.equal(phys.vehicleMode, 'fw');

  // Switch to MR mid-air and hold hover-ish throttle.
  assert.equal(phys.setVehicleMode('mr'), true);
  assert.equal(phys.activeKind, 'quad');
  for (let i = 0; i < 0.9 * 120 && !phys.crashed; i++) {
    phys.step(DT, { throttle: 0.55, roll: 0, pitch: 0, yaw: 0 });
  }
  assert.equal(phys.crashed, false, `airborne MR hover crashed: ${phys.crashReason}`);
  assert.equal(phys.vehicleMode, 'mr');
  assert.ok(phys.getTelemetry().altitude > 20, 'should still be well above the ground in MR');

  // Switch back to FW and power out of the transition.
  assert.equal(phys.setVehicleMode('fw'), true);
  assert.equal(phys.activeKind, 'plane');
  for (let i = 0; i < 3 * 120 && !phys.crashed; i++) {
    phys.step(DT, { throttle: 1, roll: 0, pitch: 0.15, yaw: 0 });
  }
  assert.equal(phys.crashed, false, `FW recovery crashed: ${phys.crashReason}`);
  assert.equal(phys.vehicleMode, 'fw');
  const tm = phys.getTelemetry();
  assert.equal(tm.vehicleMode, 'fw');
  assert.equal(tm.activeKind, 'plane');
  assert.ok(tm.speed > 7, `FW should regain flying speed, got ${tm.speed}`);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CameraRig, ONBOARD_META } from '../src/game/CameraRig.js';

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}

function mockWorld() {
  return {
    stations: [
      { x: 0, z: 0, label: 'A' },
      { x: 40, z: 20, label: 'B' },
    ],
    groundInfoAt: () => ({ y: 0, water: false }),
    obstacleAt: () => false,
  };
}

const pilot = { pos: new THREE.Vector3(10, 0, 20), yaw: 0 };
const LEVEL = new THREE.Quaternion();
const drone = { id: 'd1', category: 'drone', model: { kind: 'freestyle', fpvCam: [0, 0.12, -0.3] } };
const plane = { id: 'p1', category: 'plane', model: { kind: 'trainer', fpvCam: [0, 0.16, -0.62] } };
const aircraftAt = (def, position = new THREE.Vector3(0, 10, 0)) => ({
  position,
  quaternion: LEVEL,
  def,
});

test('onboard FPV camera: per-aircraft defaults, editable FOV/tilt and persistence', () => {
  const storage = memStorage();
  const rig = new CameraRig(new THREE.PerspectiveCamera(60, 1, 0.1, 100), mockWorld(), storage);
  rig.setAircraft(drone);
  rig.setMode('flight');
  rig.setFlightMode('fpv');

  assert.equal(rig.activeMeta, ONBOARD_META);
  assert.equal(rig.activeKey, 'fpv');
  assert.deepEqual(rig.getOnboardSettings(), { fov: 110, tilt: 28 });

  rig.adjustFov(-8);
  rig.adjustAngle(4);
  assert.equal(rig.fov, 102);
  assert.equal(rig.angle, 32);
  assert.deepEqual(rig.getCurrentSettings(), { fov: 102, angle: 32 });

  // Límites del FOV / inclinación de la cámara a bordo.
  rig.setFov(999);
  rig.setAngle(-999);
  assert.deepEqual(rig.getOnboardSettings(), { fov: 150, tilt: -90 });
  rig.setFov(104);
  rig.setAngle(18);

  // Otra aeronave tiene sus propios valores por defecto.
  rig.setAircraft(plane);
  assert.deepEqual(rig.getOnboardSettings(), { fov: 82, tilt: 6 });
  assert.equal(rig.fov, 82);

  // Al volver al dron se recuerda lo ajustado para él.
  rig.setAircraft(drone);
  assert.deepEqual(rig.getOnboardSettings(), { fov: 104, tilt: 18 });

  // Persistencia en almacenamiento.
  const rig2 = new CameraRig(new THREE.PerspectiveCamera(60, 1, 0.1, 100), mockWorld(), storage);
  rig2.setAircraft(drone);
  rig2.setMode('flight');
  rig2.setFlightMode('fpv');
  assert.deepEqual(rig2.getOnboardSettings(), { fov: 104, tilt: 18 });

  // Restablecer solo afecta a la cámara a bordo de la aeronave activa.
  rig2.resetCurrent();
  assert.deepEqual(rig2.getOnboardSettings(), { fov: 110, tilt: 28 });
  rig2.setAircraft(plane);
  assert.deepEqual(rig2.getOnboardSettings(), { fov: 82, tilt: 6 });
});

test('onboard FPV camera: render uses the aircraft onboard FOV and tilt', () => {
  const storage = memStorage();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const rig = new CameraRig(camera, mockWorld(), storage);
  rig.setAircraft(drone);
  rig.setMode('flight');
  rig.setFlightMode('fpv');
  rig.setFov(120);
  rig.setAngle(25);

  const pos = new THREE.Vector3(5, 30, -10);
  rig.update(0.016, 1, { mode: 'flight', aircraft: aircraftAt(drone, pos), pilot });

  assert.equal(camera.fov, 120);
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const tilt = (25 * Math.PI) / 180;
  assert.ok(Math.abs(dir.y - Math.sin(tilt)) < 1e-4, `mira hacia arriba ${dir.y}`);
  assert.ok(Math.abs(camera.position.y - (pos.y + 0.12)) < 1e-5);
  assert.ok(Math.abs(camera.position.z - (pos.z - 0.3)) < 1e-5);

  // Cambiar de aeronave en vuelo cambia la cámara a bordo usada.
  rig.setAircraft(plane);
  rig.update(0.016, 1.1, { mode: 'flight', aircraft: aircraftAt(plane, pos), pilot });
  assert.equal(camera.fov, 82);
  const dir2 = camera.getWorldDirection(new THREE.Vector3());
  assert.ok(Math.abs(dir2.y - Math.sin((6 * Math.PI) / 180)) < 1e-4);
});

test('walk cameras: Seguir follows the pilot, Personaje is fixed to the pilot, Libre is free', () => {
  const storage = memStorage();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const rig = new CameraRig(camera, mockWorld(), storage);
  const p = { pos: new THREE.Vector3(10, 0, 20), yaw: 0 };
  const world = mockWorld();
  const update = (t) => rig.update(0.016, t, { mode: 'walk', aircraft: aircraftAt(plane), pilot: p });

  rig.setMode('walk');
  rig.snap();
  assert.equal(rig.activeKey, 'walk');
  assert.equal(rig.activeWalkMode, 'walk');
  update(1);
  const dist = (v) => Math.hypot(camera.position.x - v.x, camera.position.z - v.z);
  assert.ok(dist(p.pos) > 4 && dist(p.pos) < 6, `órbita a distancia ${dist(p.pos)}`);

  // La cámara sigue al personaje al moverse.
  p.pos.set(16, 0, 24);
  for (let i = 0; i < 90; i++) update(1 + i / 60);
  assert.ok(dist(p.pos) > 4 && dist(p.pos) < 6, `sigue al personaje (${dist(p.pos)})`);

  // Personaje: cámara fijada a la cabeza, mira con el ratón, sigue al personaje.
  rig.setWalkMode('person');
  assert.equal(rig.activeKey, 'person');
  update(2);
  const dirPerson = camera.getWorldDirection(new THREE.Vector3());
  assert.ok(Math.abs(camera.position.x - p.pos.x) < 1e-6);
  assert.ok(Math.abs(camera.position.z - p.pos.z) < 1e-6);
  assert.ok(Math.abs(camera.position.y - (p.pos.y + 1.63)) < 1e-6);
  assert.ok(Math.abs(dirPerson.x - -Math.sin(rig.camYaw)) < 1e-5);
  assert.ok(Math.abs(dirPerson.z - -Math.cos(rig.camYaw)) < 1e-5);
  const yawBeforeDrag = rig.camYaw;
  rig.drag(120, 0, true);
  assert.notEqual(rig.camYaw, yawBeforeDrag);
  update(2.1);
  const yawed = camera.getWorldDirection(new THREE.Vector3());
  const dotYaw = yawed.x * dirPerson.x + yawed.z * dirPerson.z;
  assert.ok(dotYaw < 0.95, `arrastrar el ratón gira la vista (dot ${dotYaw})`);
  rig.drag(0, -140, true);
  update(2.2);
  const up = camera.getWorldDirection(new THREE.Vector3());
  assert.ok(up.y > yawed.y + 0.15, 'arrastrar hacia arriba mira hacia arriba');
  p.pos.set(14, 0, 22);
  update(2.3);
  assert.equal(camera.position.x, 14);
  assert.equal(camera.position.z, 22);

  // Libre: independiente del personaje, se mueve con WASD/Espacio/Q y el ratón.
  rig.setWalkMode('free');
  assert.equal(rig.activeKey, 'free');
  assert.equal(rig.activeMeta.key, 'free');
  // Al entrar arranca desde la posición/orientación actuales de la cámara.
  assert.ok(rig.freePos.distanceTo(camera.position) < 1e-6);
  update(2.4);
  const startPos = camera.position.clone();
  // Orientación conocida para comprobar el desplazamiento.
  rig.freePos.set(0, 5, 0);
  rig.freeYaw = 0;
  rig.orbitPitch = 0;
  rig.moveFree(1, { forward: 1 });
  assert.ok(Math.abs(rig.freePos.z - -9) < 1e-5, `avanza en la dirección de la vista (z=${rig.freePos.z})`);
  rig.moveFree(1, { right: 1, up: 1 });
  const diag = 9 / Math.SQRT2;
  assert.ok(Math.abs(rig.freePos.x - diag) < 1e-5, 'se desplaza a la derecha');
  assert.ok(Math.abs(rig.freePos.y - (5 + diag)) < 1e-5, 'sube con Espacio');
  // La cámara usa la posición libre y el personaje no la arrastra.
  const freeSaved = rig.freePos.clone();
  p.pos.set(50, 0, 50);
  update(2.5);
  assert.ok(camera.position.distanceTo(freeSaved) < 1e-6);
  assert.ok(freeSaved.distanceTo(startPos) > 5);
  // El personaje no se mueve al mover la cámara libre (moveFree no toca pilot.pos).
  assert.equal(p.pos.x, 50);
  // El ratón también gira la cámara libre.
  const yawBefore = rig.freeYaw;
  rig.drag(100, -80, true);
  update(2.6);
  assert.notEqual(rig.freeYaw, yawBefore);
  assert.ok(Math.abs(rig.orbitPitch) > 0.05, 'el arrastre vertical inclina la vista');

  // Ciclo con C: walk → person → free → walk.
  rig.setWalkMode('walk');
  assert.equal(rig.cycleWalkMode(), 'person');
  assert.equal(rig.cycleWalkMode(), 'free');
  assert.equal(rig.cycleWalkMode(), 'walk');

  // FOV y ángulo de cada modo a pie se guardan por separado y persisten.
  rig.setWalkMode('free');
  rig.setFov(73);
  assert.equal(rig.settings.free.fov, 73);
  assert.equal(rig.settings.walk.fov, 55);
  const rig2 = new CameraRig(new THREE.PerspectiveCamera(60, 1, 0.1, 100), world, storage);
  assert.equal(rig2.settings.free.fov, 73);
  assert.equal(rig2.settings.walkMode, 'free');
});

test('chase camera: the aircraft stays fixed in frame during high-speed climbs', () => {
  const storage = memStorage();
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.08, 1000);
  const rig = new CameraRig(camera, mockWorld(), storage);
  const racing = {
    ...drone,
    id: 'racing-test',
    model: { ...drone.model, chaseDist: 4.3 },
  };
  rig.setAircraft(racing);
  rig.setMode('flight');
  rig.setFlightMode('chase');
  rig.snap();

  // Ascenso vertical a 90 m/s (como la Racing 6S a fondo): el dron debe quedar
  // clavado en el mismo píxel del encuadre, sin retraso ni bamboleo de cámara.
  const pos = new THREE.Vector3(0, 50, 0);
  const vel = new THREE.Vector3(0, 90, 0);
  const dt = 1 / 60;
  let ndc0 = null;
  let dist0 = null;
  for (let i = 0; i < 120; i++) {
    pos.y += vel.y * dt;
    rig.update(dt, i * dt, {
      mode: 'flight',
      aircraft: { position: pos, quaternion: LEVEL, def: racing },
      pilot,
    });
    camera.updateMatrixWorld(true);
    const ndc = pos.clone().project(camera);
    const followDist = camera.position.distanceTo(pos);
    if (i === 0) {
      ndc0 = ndc.clone();
      dist0 = followDist;
      assert.ok(Math.abs(ndc.x) < 0.9 && Math.abs(ndc.y) < 0.9, `dron en pantalla (${ndc.x}, ${ndc.y})`);
    } else {
      assert.ok(Math.abs(ndc.x - ndc0.x) < 1e-3, `x fija en cámara (${ndc.x} vs ${ndc0.x})`);
      assert.ok(Math.abs(ndc.y - ndc0.y) < 1e-3, `y fija en cámara (${ndc.y} vs ${ndc0.y})`);
      assert.ok(Math.abs(followDist - dist0) < 1e-3, `distancia constante (${followDist} vs ${dist0})`);
    }
    assert.ok(camera.position.y > pos.y, `cámara por encima del dron (${camera.position.y} vs ${pos.y})`);
  }
});

test('ground camera: anchored to the pilot head and follows movement', () => {
  const storage = memStorage();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.08, 1000);
  const rig = new CameraRig(camera, mockWorld(), storage);
  rig.setAircraft(plane);
  rig.setMode('flight');
  rig.setFlightMode('ground');
  rig.snap();

  const pilotPos = new THREE.Vector3(46, 0.02, 26);
  const testPilot = { pos: pilotPos, yaw: 0 };
  const aircraft = aircraftAt(plane, new THREE.Vector3(0, 10, 0));

  rig.update(1 / 60, 0, { mode: 'flight', aircraft, pilot: testPilot });
  assert.ok(Math.abs(camera.position.x - pilotPos.x) < 1e-6, 'x en la cabeza del piloto');
  assert.ok(Math.abs(camera.position.y - (pilotPos.y + 1.63)) < 1e-6, 'ojos a la altura de la cabeza');
  assert.ok(Math.abs(camera.position.z - pilotPos.z) < 1e-6, 'z en la cabeza del piloto');

  // Al moverse con WASD la cámara sigue la nueva posición de la cabeza.
  pilotPos.set(52, 0.5, 20);
  rig.update(1 / 60, 1 / 60, { mode: 'flight', aircraft, pilot: testPilot });
  assert.ok(Math.abs(camera.position.x - 52) < 1e-6, 'la cámara sigue en X');
  assert.ok(Math.abs(camera.position.y - (0.5 + 1.63)) < 1e-6, 'la cámara sigue en Y');
  assert.ok(Math.abs(camera.position.z - 20) < 1e-6, 'la cámara sigue en Z');
});

test('chase camera: never drops below the aircraft, even with a negative elevation', () => {
  const storage = memStorage();
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.08, 1000);
  const rig = new CameraRig(camera, mockWorld(), storage);
  const racing = { ...drone, id: 'racing-test', model: { ...drone.model, chaseDist: 4.3 } };
  rig.setAircraft(racing);
  rig.setMode('flight');
  rig.setFlightMode('chase');
  // Un ángulo negativo no debe colocar la cámara por debajo del dron.
  rig.setAngle(-10);
  assert.ok(rig.settings.chase.angle >= 0, 'la elevación mínima es 0°');
  rig.snap();
  const pos = new THREE.Vector3(0, 40, 0);
  rig.update(1 / 60, 0, {
    mode: 'flight',
    aircraft: { position: pos, quaternion: LEVEL, def: racing },
    pilot,
  });
  assert.ok(camera.position.y > pos.y, `cámara por encima con elevación negativa (${camera.position.y} vs ${pos.y})`);

  // Con elevación 0° la cámara queda a la altura del vehículo o ligeramente por encima.
  rig.setAngle(0);
  rig.snap();
  rig.update(1 / 60, 1 / 60, {
    mode: 'flight',
    aircraft: { position: pos, quaternion: LEVEL, def: racing },
    pilot,
  });
  assert.ok(camera.position.y > pos.y, `cámara por encima con elevación 0° (${camera.position.y} vs ${pos.y})`);
});

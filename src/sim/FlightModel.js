import * as THREE from 'three';
import { clamp, wrapAngle, RAD } from '../utils/math.js';
import { METERS_PER_UNIT } from '../utils/units.js';

const G = 9.81;
const RHO = 1.225;

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _liftDir = new THREE.Vector3();
const _vhat = new THREE.Vector3();
const _errAxis = new THREE.Vector3();
const _accel = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _euler2 = new THREE.Euler(0, 0, 0, 'YXZ');

/** Default pose factory. Returns {position, quaternion, velocity, enginePower, onGround}. */
export function getSpawnPose(def, groundInfoAt) {
  const p = def.physics;
  const sp = def.spawn || { type: 'runway', x: 0, z: 240, yaw: 0 };
  const yaw = sp.yaw ?? 0;
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
  const vel = new THREE.Vector3();
  const pos = new THREE.Vector3();

  if (sp.type === 'air') {
    const gi = groundInfoAt(sp.x, sp.z);
    pos.set(sp.x, gi.y + p.gearHeight + sp.altitude, sp.z);
    _fwd.set(0, 0, -1).applyQuaternion(quat);
    vel.copy(_fwd).multiplyScalar(sp.speed ?? 16);
    return { position: pos, quaternion: quat, velocity: vel, enginePower: sp.throttle ?? 0.5, onGround: false };
  }

  const gi = groundInfoAt(sp.x, sp.z);
  pos.set(sp.x, gi.y + p.gearHeight, sp.z);
  return { position: pos, quaternion: quat, velocity: vel, enginePower: 0, onGround: true };
}

/** Pose used to show the model parked in the field while the pilot walks around. */
export function getDisplayPose(def, groundInfoAt) {
  const p = def.physics;
  const sp = def.spawn || { type: 'runway', x: 0, z: 240, yaw: 0 };
  const gi = groundInfoAt(sp.x, sp.z);
  const yaw = sp.yaw ?? 0;
  return {
    position: new THREE.Vector3(sp.x, gi.y + p.gearHeight, sp.z),
    quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ')),
  };
}

/**
 * Arcade-sim hybrid flight model. No external physics engine:
 *  - fixed wing: lift, drag, thrust, stall, weathervane stability, ground handling
 *  - multirotor: thrust along body up, tilt / rate control, drag, ground handling
 */
export class AircraftPhysics {
  constructor(def, groundInfoAt, obstacleAt = null) {
    this.def = def;
    this.params = def.physics;
    this.kind = this.params.kind || def.type;
    // VTOL híbrido: avión de ala fija (FW) con bloque `mr` para volar como multirrotor (MR)
    this.vtol = this.kind === 'plane' && !!this.params.mr;
    this.vehicleMode = this.vtol ? 'fw' : null; // fw | mr | null (aviones/drones normales)
    this.mrParams = this.vtol ? { ...this.params, ...this.params.mr } : null;
    this.groundInfoAt = groundInfoAt;
    this.obstacleAt = obstacleAt;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.rates = { roll: 0, pitch: 0, yaw: 0 };
    this.mode = this.params.defaultMode || 'stabilized';
    this.enginePower = 0;
    this.onGround = true;
    this.crashed = false;
    this.crashReason = null;
    this.alpha = 0;
    this.airspeed = 0;
    this.stallFactor = 1;
    this.airTime = 0;

    const qp = this.kind === 'quad' ? this.params : (this.vtol ? this.mrParams : null);
    if (qp) {
      this.dragQuad =
        qp.dragQuad ?? (G * Math.tan(qp.maxTilt)) / Math.max(1, qp.maxSpeed * qp.maxSpeed);
    }
  }

  /** Tipo de física activa: 'plane' o 'quad' (para VTOL depende de vehicleMode). */
  get activeKind() {
    if (this.kind === 'quad') return 'quad';
    return this.vtol && this.vehicleMode === 'mr' ? 'quad' : 'plane';
  }

  reset(pose = null) {
    const sp = pose || getSpawnPose(this.def, this.groundInfoAt);
    this.pos.copy(sp.position);
    this.quat.copy(sp.quaternion);
    this.vel.copy(sp.velocity || _fwd.set(0, 0, 0));
    this.rates.roll = 0;
    this.rates.pitch = 0;
    this.rates.yaw = 0;
    this.enginePower = sp.enginePower ?? 0;
    this.onGround = sp.onGround ?? false;
    this.crashed = false;
    this.crashReason = null;
    this.alpha = 0;
    this.airspeed = this.vel.length();
    this.stallFactor = 1;
    this.airTime = 0;
  }

  setMode(mode) {
    if (mode === 'libre') this.mode = 'libre';
    else if (mode === 'acro') this.mode = 'acro';
    else this.mode = 'stabilized';
  }

  /**
   * Cambia entre modo ala fija ('fw') y multirrotor ('mr') en aeronaves VTOL.
   * Devuelve true si se ha aplicado el cambio; false si no es VTOL, el modo es
   * inválido o ya estaba activo.
   */
  setVehicleMode(mode) {
    if (!this.vtol || (mode !== 'fw' && mode !== 'mr')) return false;
    if (this.vehicleMode === mode) return false;
    this.vehicleMode = mode;
    this.rates.roll = 0;
    this.rates.pitch = 0;
    this.rates.yaw = 0;
    this.alpha = 0;
    this.stallFactor = 1;
    return true;
  }

  _crash(reason) {
    if (this.crashed) return;
    this.crashed = true;
    this.crashReason = reason;
    this.vel.set(0, 0, 0);
    this.rates.roll = 0;
    this.rates.pitch = 0;
    this.rates.yaw = 0;
  }

  step(dt, controls) {
    if (this.crashed || dt <= 0) return;
    const c = {
      throttle: clamp(controls.throttle ?? 0, 0, 1),
      roll: clamp(controls.roll ?? 0, -1, 1),
      pitch: clamp(controls.pitch ?? 0, -1, 1),
      yaw: clamp(controls.yaw ?? 0, -1, 1),
    };
    if (this.kind === 'quad') this._stepQuad(dt, c);
    else if (this.vtol && this.vehicleMode === 'mr') this._stepQuad(dt, c, this.mrParams);
    else this._stepPlane(dt, c);
    if (!this.crashed && this.obstacleAt && this.obstacleAt(this.pos)) {
      this._crash('obstáculo');
    }
  }

  _integrateOrientation(dt) {
    // local axes: X = right, Y = up, Z = backward.
    // roll rate is positive to the right (-Z axis), yaw right is -Y, pitch up is +X.
    _axis.set(this.rates.pitch, -this.rates.yaw, -this.rates.roll);
    const len = _axis.length();
    if (len > 1e-8) {
      const ang = len * dt;
      _axis.multiplyScalar(1 / len);
      _dq.setFromAxisAngle(_axis, ang);
      this.quat.multiply(_dq).normalize();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Fixed wing                                                          */
  /* ------------------------------------------------------------------ */

  _stepPlane(dt, c) {
    const p = this.params;
    const q = this.quat;

    const spool = 1 - Math.exp(-(p.spoolRate ?? 5.5) * dt);
    this.enginePower += (c.throttle - this.enginePower) * spool;

    _fwd.set(0, 0, -1).applyQuaternion(q);
    _right.set(1, 0, 0).applyQuaternion(q);
    _up.set(0, 1, 0).applyQuaternion(q);

    const V = this.vel.length();
    const vf = this.vel.dot(_fwd);
    const vr = this.vel.dot(_right);
    const vu = this.vel.dot(_up);
    const alpha = V > 0.4 ? Math.atan2(-vu, Math.max(vf, 0.4)) : 0;
    const beta = V > 0.4 ? Math.asin(clamp(vr / V, -1, 1)) : 0;
    this.alpha = alpha;
    this.airspeed = V;

    _euler.setFromQuaternion(q, 'YXZ');
    const curPitch = _euler.x;
    const curRollR = -_euler.z;

    const auth = clamp(
      Math.pow(Math.max(V, 0) / p.refSpeed, 1.15) + 0.1 * this.enginePower,
      0.08,
      1.2
    );

    let tRoll = 0;
    let tPitch = 0;
    let tYaw = 0;

    if (this.mode === 'stabilized') {
      const desRoll = c.roll * p.maxBank;
      const desPitch = c.pitch >= 0 ? c.pitch * p.maxPitchUp : c.pitch * p.maxPitchDown;
      const rollCap = p.maxRollRate * 0.78;
      const pitchCap = p.maxPitchRate * 0.78;
      tRoll =
        clamp((desRoll - curRollR) * 4.6, -rollCap, rollCap) * (0.35 + 0.65 * auth);
      tPitch =
        clamp((desPitch - curPitch) * 4.4, -pitchCap, pitchCap) * (0.38 + 0.62 * auth);

      const coord =
        (G / Math.max(V, 9)) *
        Math.tan(clamp(curRollR, -1.15, 1.15)) *
        (p.turnCoord ?? 0.9);
      tYaw =
        c.yaw * p.maxYawRate * 0.8 * (0.25 + 0.75 * auth) + clamp(coord, -1.1, 1.1);
    } else if (this.mode === 'libre') {
      tRoll = c.roll * p.maxRollRate * auth;
      tPitch = c.pitch * p.maxPitchRate * auth;
      tYaw = c.yaw * p.maxYawRate * auth;
    } else {
      tRoll = c.roll * p.maxRollRate * auth;
      tPitch = c.pitch * p.maxPitchRate * auth;
      tYaw = c.yaw * p.maxYawRate * auth;

      // Weathervane stability: aerodynamic surfaces try to align nose with airflow.
      if (V > 2.0) {
        _vhat.copy(this.vel).multiplyScalar(1 / V);
        _errAxis.crossVectors(_fwd, _vhat);
        const pitchErr = _errAxis.dot(_right);
        const yawErr = -_errAxis.dot(_up);
        const align = (p.alignGain ?? 1.7) * (0.3 + 0.7 * auth);
        tPitch += pitchErr * align;
        tYaw += yawErr * align;
      }
    }

    const resp = this.mode === 'stabilized' ? p.stabResponse ?? p.response : p.response;
    const k = 1 - Math.exp(-resp * dt);
    this.rates.roll += (tRoll - this.rates.roll) * k;
    this.rates.pitch += (tPitch - this.rates.pitch) * k;
    this.rates.yaw += (tYaw - this.rates.yaw) * k;
    if (this.mode === 'libre') {
      // Libre: no rate centering or clamping; rates persist directly from controls
    } else {
      this.rates.roll = clamp(this.rates.roll, -p.maxRollRate * 1.25, p.maxRollRate * 1.25);
      this.rates.pitch = clamp(this.rates.pitch, -p.maxPitchRate * 1.25, p.maxPitchRate * 1.25);
      this.rates.yaw = clamp(this.rates.yaw, -p.maxYawRate * 1.3, p.maxYawRate * 1.3);
    }

    this._integrateOrientation(dt);

    // Recompute body axes after rotation for forces.
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    _right.set(1, 0, 0).applyQuaternion(this.quat);
    _up.set(0, 1, 0).applyQuaternion(this.quat);

    // Lift coefficient with gentle stall break.
    const absA = Math.abs(alpha);
    let cl = p.cl0 + p.clAlpha * alpha;
    let stallFactor = 1;
    if (absA > p.stallAngle) {
      const over = clamp((absA - p.stallAngle) / 0.38, 0, 1);
      stallFactor = 1 - 0.42 * over;
      cl *= stallFactor;
    }
    this.stallFactor = stallFactor;
    cl = clamp(cl, -1.7, 1.9);

    const qDyn = 0.5 * RHO * V * V;
    const clNow = p.cl0 + p.clAlpha * alpha;
    let clDrag = cl;
    if (absA <= p.stallAngle) clDrag = clNow;

    if (V > 0.5) {
      _liftDir.crossVectors(_right, this.vel);
      if (_liftDir.lengthSq() > 1e-8) _liftDir.normalize();
      else _liftDir.copy(_up);
    } else {
      _liftDir.copy(_up);
    }

    const lift = qDyn * p.wingArea * cl * (p.liftScale ?? 1);
    const cd = p.cd0 + p.inducedK * clDrag * clDrag + (1 - stallFactor) * 0.16;
    const drag = qDyn * p.wingArea * cd;
    const side = -qDyn * p.wingArea * 1.15 * beta;
    const thrust = this.enginePower * p.maxThrust;

    _accel.set(0, -G, 0);
    _accel.addScaledVector(_fwd, thrust / p.mass);
    _accel.addScaledVector(_liftDir, lift / p.mass);
    if (V > 0.01) _accel.addScaledVector(this.vel, -drag / (p.mass * V));
    _accel.addScaledVector(_right, side / p.mass);

    this.vel.addScaledVector(_accel, dt);
    this.pos.addScaledVector(this.vel, dt);

    if (!this.crashed) this._resolvePlaneGround(dt, c);
  }

  _resolvePlaneGround(dt, c) {
    const p = this.params;
    const gi = this.groundInfoAt(this.pos.x, this.pos.z);
    const floor = gi.y + p.gearHeight;
    if (this.pos.y > floor + 1e-5) {
      this.onGround = false;
      this.airTime += dt;
      return;
    }

    const wasAir = !this.onGround;
    if (gi.water) {
      this._crash('agua');
      return;
    }

    _euler.setFromQuaternion(this.quat, 'YXZ');
    let pitch = _euler.x;
    let rollR = -_euler.z;
    const impact = -this.vel.y;

    if (wasAir) {
      if (
        impact > (p.crashImpact ?? 9) ||
        Math.abs(rollR) > (p.crashRoll ?? 0.8) ||
        Math.abs(pitch) > 0.9
      ) {
        this._crash('impacto');
        return;
      }
    }

    this.pos.y = floor;
    if (this.vel.y < 0) this.vel.y = 0;

    // Keep the aircraft upright-ish while its wheels are on the ground.
    const maxRoll = p.groundRollMax ?? 0.22;
    pitch = clamp(pitch, -0.035, p.groundPitchMax ?? 0.3);
    rollR = clamp(rollR, -maxRoll, maxRoll);
    _euler.x = pitch;
    _euler.z = -rollR;
    this.quat.setFromEuler(_euler);

    this.rates.roll *= Math.exp(-14 * dt);
    if (pitch >= (p.groundPitchMax ?? 0.3) - 0.002) {
      this.rates.pitch = Math.min(0, this.rates.pitch);
    } else if (pitch <= -0.033) {
      this.rates.pitch = Math.max(0, this.rates.pitch);
    }

    // Tire grip: horizontal velocity follows the nose direction.
    let speedH = Math.hypot(this.vel.x, this.vel.z);
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    _fwd.y = 0;
    if (_fwd.lengthSq() > 1e-6) _fwd.normalize();
    if (speedH > 0.05) {
      const dir = this.vel.x * _fwd.x + this.vel.z * _fwd.z >= 0 ? 1 : -1;
      const grip = 1 - Math.exp(-(p.tireGrip ?? 8) * dt);
      this.vel.x += (_fwd.x * speedH * dir - this.vel.x) * grip;
      this.vel.z += (_fwd.z * speedH * dir - this.vel.z) * grip;
    }

    // Rolling friction / brakes.
    speedH = Math.hypot(this.vel.x, this.vel.z);
    let decel = gi.paved ? p.rollFrictionPaved ?? 0.35 : p.rollFrictionGrass ?? 1.15;
    if (this.enginePower < 0.06) decel += p.brakeDecel ?? 2.2;
    const newSpeed = Math.max(0, speedH - decel * dt);
    if (speedH > 1e-4) {
      const f = newSpeed / speedH;
      this.vel.x *= f;
      this.vel.z *= f;
    }
    if (newSpeed < 0.03 && this.enginePower < 0.05) {
      this.vel.x = 0;
      this.vel.z = 0;
    }

    // Nose-wheel steering (only bites when rolling).
    const steer = clamp(speedH / 2.5, 0, 1);
    this.rates.yaw = c.yaw * p.maxYawRate * 0.9 * steer;
    this.rates.yaw *= this.vel.x * _fwd.x + this.vel.z * _fwd.z >= 0 ? 1 : -1;

    this.onGround = true;
    this.airTime = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Multirotor                                                          */
  /* ------------------------------------------------------------------ */

  _stepQuad(dt, c, p = this.params) {
    const spool = 1 - Math.exp(-(p.spoolRate ?? 12) * dt);
    this.enginePower += (c.throttle - this.enginePower) * spool;

    _euler.setFromQuaternion(this.quat, 'YXZ');
    const curPitch = _euler.x;
    const curRollR = -_euler.z;

    let tRoll;
    let tPitch;
    let tYaw;

    if (this.mode === 'stabilized') {
      const desRoll = c.roll * p.maxTilt;
      const desPitch = c.pitch * p.maxTilt;
      const airFactor = 0.3 + 0.7 * clamp(this.enginePower / (p.hoverThrottle ?? 0.5), 0, 1.15);
      const gain = p.angleGain ?? 6.5;
      tRoll =
        clamp(wrapAngle(desRoll - curRollR) * gain, -p.maxRollRate, p.maxRollRate) * airFactor;
      tPitch =
        clamp(wrapAngle(desPitch - curPitch) * gain, -p.maxPitchRate, p.maxPitchRate) * airFactor;
      tYaw = c.yaw * p.maxYawRate * 0.72;
    } else if (this.mode === 'libre') {
      tRoll = c.roll * p.maxRollRate;
      tPitch = c.pitch * p.maxPitchRate;
      tYaw = c.yaw * p.maxYawRate;
    } else {
      tRoll = c.roll * p.maxRollRate;
      tPitch = c.pitch * p.maxPitchRate;
      tYaw = c.yaw * p.maxYawRate;
    }

    const resp = this.mode === 'stabilized' ? p.stabResponse ?? p.response : p.response;
    const k = 1 - Math.exp(-resp * dt);
    this.rates.roll += (tRoll - this.rates.roll) * k;
    this.rates.pitch += (tPitch - this.rates.pitch) * k;
    this.rates.yaw += (tYaw - this.rates.yaw) * k;

    this._integrateOrientation(dt);
    _up.set(0, 1, 0).applyQuaternion(this.quat);

    const hov = p.hoverThrottle ?? 0.5;
    let thrustAcc = 0;
    if (this.enginePower > 0.0005) {
      thrustAcc = Math.pow(this.enginePower / hov, p.thrustExp ?? 1.6) * G;
    }

    _accel.set(0, -G, 0);
    _accel.addScaledVector(_up, thrustAcc);

    const lin = p.linearDrag ?? 0.1;
    _accel.x -= this.vel.x * lin;
    _accel.z -= this.vel.z * lin;
    _accel.y -= this.vel.y * (p.vertDamp ?? 0.8);

    const speedH = Math.hypot(this.vel.x, this.vel.z);
    if (speedH > 0.01) {
      const dq = this.dragQuad * speedH;
      _accel.x -= this.vel.x * dq;
      _accel.z -= this.vel.z * dq;
    }

    this.vel.addScaledVector(_accel, dt);
    this.pos.addScaledVector(this.vel, dt);
    this.airTime += dt;

    if (!this.crashed) this._resolveQuadGround(dt, p);
  }

  _resolveQuadGround(dt, p = this.params) {
    const gi = this.groundInfoAt(this.pos.x, this.pos.z);
    const floor = gi.y + p.gearHeight;
    if (this.pos.y > floor + 1e-5) {
      this.onGround = false;
      return;
    }

    const wasAir = !this.onGround;
    const impact = -this.vel.y;
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    const tilt = Math.acos(clamp(_up.y, -1, 1));
    const speedH = Math.hypot(this.vel.x, this.vel.z);

    if (gi.water) {
      this._crash('agua');
      return;
    }
    if (wasAir) {
      if (
        impact > (p.crashImpact ?? 5) ||
        tilt > (p.crashTilt ?? 0.95) ||
        speedH > (p.crashSpeed ?? 12)
      ) {
        this._crash('impacto');
        return;
      }
    }

    this.pos.y = floor;
    if (this.vel.y < 0) this.vel.y = 0;

    // Skids / landing gear grip.
    const f = Math.exp(-7 * dt);
    this.vel.x *= f;
    this.vel.z *= f;

    // In acro mode there is no auto-level: settle upright when resting on skids.
    if (this.mode === 'acro' && this.onGround) {
      _euler2.setFromQuaternion(this.quat, 'YXZ');
      _euler2.x *= Math.exp(-5 * dt);
      _euler2.z *= Math.exp(-5 * dt);
      this.quat.setFromEuler(_euler2);
    }

    // Rates bleed off on contact.
    const rd = Math.exp(-9 * dt);
    this.rates.roll *= rd;
    this.rates.pitch *= rd;
    this.rates.yaw *= rd;

    this.onGround = true;
    this.airTime = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Telemetry                                                           */
  /* ------------------------------------------------------------------ */

  getTelemetry() {
    const gi = this.groundInfoAt(this.pos.x, this.pos.z);
    _euler.setFromQuaternion(this.quat, 'YXZ');
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    let heading = Math.atan2(_fwd.x, -_fwd.z) * RAD;
    heading = ((heading % 360) + 360) % 360;
    const speed = this.vel.length();
    return {
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      speed,
      speedKmh: speed * METERS_PER_UNIT * 3.6,
      vspeed: this.vel.y,
      altitude: Math.max(0, this.pos.y - gi.y - this.params.gearHeight),
      pitch: _euler.x * RAD,
      roll: -_euler.z * RAD,
      heading,
      throttle: this.enginePower,
      alpha: this.alpha * RAD,
      stallFactor: this.stallFactor,
      onGround: this.onGround,
      crashed: this.crashed,
      mode: this.mode,
      libre: this.mode === 'libre',
      vtol: this.vtol,
      vehicleMode: this.vehicleMode,
      activeKind: this.activeKind,
    };
  }
}

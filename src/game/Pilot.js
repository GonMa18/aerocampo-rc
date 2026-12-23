import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle } from '../utils/math.js';

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.75,
    metalness: opts.metalness ?? 0.05,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
}

function part(parent, geo, mat, x, y, z, rot = null) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Procedural low-poly RC pilot (about 1.82 m tall). Root origin at the feet. */
export function buildPilot() {
  const root = new THREE.Group();
  const skin = makeMat('#e8b58f', { roughness: 0.8 });
  const shirt = makeMat('#1d4ed8', { roughness: 0.8 });
  const vest = makeMat('#f97316', { roughness: 0.65 });
  const stripe = makeMat('#f8fafc', { roughness: 0.6, emissive: '#f8fafc', emissiveIntensity: 0.15 });
  const jeans = makeMat('#243b63', { roughness: 0.85 });
  const shoe = makeMat('#e5e7eb', { roughness: 0.6 });
  const sole = makeMat('#1f2937', { roughness: 0.8 });
  const capMat = makeMat('#0f172a', { roughness: 0.7 });
  const capAccent = makeMat('#22d3ee', { roughness: 0.6 });
  const dark = makeMat('#111827', { roughness: 0.5, metalness: 0.2 });
  const hair = makeMat('#2b1d12', { roughness: 0.9 });

  const body = new THREE.Group();
  root.add(body);

  // Legs
  const mkLeg = (sx) => {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.125, 0.94, 0);
    part(leg, new THREE.BoxGeometry(0.175, 0.48, 0.2), jeans, 0, -0.24, 0);
    const lower = new THREE.Group();
    lower.position.set(0, -0.47, 0);
    part(lower, new THREE.BoxGeometry(0.155, 0.43, 0.175), jeans, 0, -0.21, 0);
    part(lower, new THREE.BoxGeometry(0.18, 0.11, 0.33), shoe, 0, -0.43, -0.065);
    part(lower, new THREE.BoxGeometry(0.185, 0.035, 0.34), sole, 0, -0.49, -0.065);
    leg.add(lower);
    body.add(leg);
    return { leg, lower };
  };
  const legL = mkLeg(-1);
  const legR = mkLeg(1);

  // Torso + vest
  part(body, new THREE.BoxGeometry(0.46, 0.6, 0.26), shirt, 0, 1.24, 0);
  part(body, new THREE.BoxGeometry(0.5, 0.46, 0.3), vest, 0, 1.28, 0);
  part(body, new THREE.BoxGeometry(0.51, 0.055, 0.305), stripe, 0, 1.2, 0);
  part(body, new THREE.BoxGeometry(0.51, 0.055, 0.305), stripe, 0, 1.34, 0);
  part(body, new THREE.BoxGeometry(0.5, 0.08, 0.302), dark, 0, 1.04, 0);
  // hips
  part(body, new THREE.BoxGeometry(0.44, 0.2, 0.25), jeans, 0, 0.92, 0);
  // neck + head
  part(body, new THREE.CylinderGeometry(0.065, 0.075, 0.12, 10), skin, 0, 1.56, 0);
  const head = new THREE.Group();
  head.position.set(0, 1.73, 0);
  part(head, new THREE.SphereGeometry(0.155, 16, 12), skin, 0, 0, 0);
  // hair + face details
  part(head, new THREE.BoxGeometry(0.24, 0.07, 0.1), hair, 0, 0.09, 0.07);
  part(head, new THREE.BoxGeometry(0.2, 0.045, 0.045), makeMat('#111827'), 0, 0.02, -0.145);
  part(head, new THREE.SphereGeometry(0.032, 8, 6), skin, 0, -0.03, -0.155);
  part(head, new THREE.BoxGeometry(0.085, 0.022, 0.02), makeMat('#9f2b2b'), 0, -0.085, -0.145);
  // headset band
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.022, 8, 18, Math.PI), dark);
  band.rotation.y = Math.PI / 2;
  band.rotation.z = 0;
  band.position.set(0, 0.02, 0);
  head.add(band);
  for (const sx of [-1, 1]) {
    part(head, new THREE.CylinderGeometry(0.07, 0.07, 0.055, 14), dark, sx * 0.165, -0.005, 0, [0, 0, Math.PI / 2]);
    part(head, new THREE.CylinderGeometry(0.04, 0.04, 0.062, 12), capAccent, sx * 0.168, -0.005, 0, [0, 0, Math.PI / 2]);
  }
  // cap
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.168, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
  crown.position.set(0, 0.055, 0);
  crown.scale.set(1, 0.85, 1.06);
  crown.castShadow = true;
  head.add(crown);
  part(head, new THREE.BoxGeometry(0.24, 0.028, 0.19), capMat, 0, 0.088, -0.19, [-0.12, 0, 0]);
  part(head, new THREE.BoxGeometry(0.27, 0.05, 0.03), capAccent, 0, 0.12, 0.12, [0.25, 0, 0]);
  part(head, new THREE.BoxGeometry(0.09, 0.07, 0.02), capAccent, 0, 0.1, -0.165, [-0.5, 0, 0]);
  body.add(head);

  // Arms
  const mkArm = (sx) => {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.31, 1.46, 0);
    part(arm, new THREE.BoxGeometry(0.135, 0.34, 0.15), shirt, 0, -0.17, 0);
    const fore = new THREE.Group();
    fore.position.set(0, -0.34, 0);
    part(fore, new THREE.BoxGeometry(0.115, 0.3, 0.125), skin, 0, -0.15, 0);
    part(fore, new THREE.SphereGeometry(0.068, 10, 8), skin, 0, -0.32, 0);
    arm.add(fore);
    body.add(arm);
    return { arm, fore };
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  // Cuff accent
  part(armR.fore, new THREE.BoxGeometry(0.125, 0.045, 0.135), capAccent, 0, -0.02, 0);
  part(armL.fore, new THREE.BoxGeometry(0.125, 0.045, 0.135), capAccent, 0, -0.02, 0);

  // RC transmitter held in the right hand (flight pose moves it in front of chest)
  const radio = new THREE.Group();
  radio.position.set(0, -0.34, -0.02);
  part(radio, new THREE.BoxGeometry(0.25, 0.075, 0.16), dark, 0, 0, -0.01);
  part(radio, new THREE.BoxGeometry(0.2, 0.012, 0.1), makeMat('#22d3ee', { emissive: '#22d3ee', emissiveIntensity: 0.7, roughness: 0.3 }), 0, 0.044, -0.01);
  for (const sx of [-1, 1]) {
    part(radio, new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8), dark, sx * 0.055, 0.06, -0.03);
    part(radio, new THREE.CylinderGeometry(0.03, 0.025, 0.02, 10), makeMat('#f97316'), sx * 0.055, 0.092, -0.03);
    part(radio, new THREE.BoxGeometry(0.035, 0.04, 0.085), makeMat('#cbd5e1', { roughness: 0.4, metalness: 0.5 }), sx * 0.145, -0.01, 0);
  }
  part(radio, new THREE.CylinderGeometry(0.008, 0.012, 0.24, 8), dark, 0.09, 0.16, 0.05, [0.3, 0, -0.25]);
  part(radio, new THREE.SphereGeometry(0.02, 8, 6), makeMat('#f97316', { emissive: '#f97316', emissiveIntensity: 0.5 }), 0.12, 0.28, 0.08);
  armR.fore.add(radio);

  // Small badge on vest
  part(body, new THREE.BoxGeometry(0.15, 0.1, 0.015), makeMat('#0f172a'), -0.11, 1.38, -0.156);
  part(body, new THREE.BoxGeometry(0.11, 0.03, 0.017), capAccent, -0.11, 1.39, -0.158);

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { root, body, head, legL, legR, armL, armR, radio };
}

export class Pilot {
  constructor(scene, world) {
    this.world = world;
    this.rig = buildPilot();
    this.group = this.rig.root;
    scene.add(this.group);
    this.pos = new THREE.Vector3(46, 0.02, 26);
    this.yaw = Math.PI / 2 + 0.35; // face roughly west toward runway
    this.vy = 0;
    this.grounded = true;
    this.moveSpeed = 0;
    this.phase = 0;
    this.animTime = 0;
    this.flightPose = false;
    this._land();
  }

  reset() {
    this.pos.set(46, 0.02, 26);
    this.yaw = Math.PI / 2 + 0.35;
    this.vy = 0;
    this.grounded = true;
    this.moveSpeed = 0;
    this._land();
  }

  _land() {
    const gi = this.world.groundInfoAt(this.pos.x, this.pos.z);
    this.pos.y = gi.y;
    this.grounded = true;
    this.vy = 0;
  }

  setFlightPose(on) {
    this.flightPose = !!on;
  }

  /** Walk update; input = {forward, right, run, jump} relative to camera yaw. */
  update(dt, input, camYaw, faceYaw = null) {
    const w = this.world;
    let f = 0, r = 0;
    if (!this.flightPose) {
      f = clamp(input.forward || 0, -1, 1);
      r = clamp(input.right || 0, -1, 1);
    }
    const mag = Math.hypot(f, r);
    if (mag > 1) { f /= mag; r /= mag; }
    const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
    // camera forward (view dir) = (-sin, 0, -cos), camera right = (cos, 0, -sin)
    let dx = -sin * f + cos * r;
    let dz = -cos * f - sin * r;
    const speedTarget = (input.run ? 7.0 : 4.1) * (mag > 0 ? 1 : 0);
    const moving = mag > 0.01 && !this.flightPose;
    this.moveSpeed = damp(this.moveSpeed, speedTarget, 12, dt);
    if (moving) {
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      const targetYaw = Math.atan2(-dx, -dz);
      if (faceYaw === null || faceYaw === undefined) this.yaw = dampAngle(this.yaw, targetYaw, 12, dt);
      this.phase += dt * (input.run ? 11.5 : 8.2);
    } else {
      this.phase = damp(this.phase, Math.round(this.phase / Math.PI) * Math.PI, 6, dt);
    }
    // En primera persona el personaje mira siempre hacia donde mira la cámara.
    if (faceYaw !== null && faceYaw !== undefined) {
      this.yaw = dampAngle(this.yaw, faceYaw, 14, dt);
    }
    // jump
    if (input.jump && this.grounded && !this.flightPose) {
      this.vy = 4.7;
      this.grounded = false;
    }
    this.vy -= 15.5 * dt;
    this.pos.y += this.vy * dt;

    if (moving) {
      this.pos.x += dx * this.moveSpeed * dt;
      this.pos.z += dz * this.moveSpeed * dt;
    }
    // collide & ground
    const gi = w.resolveWalk(this.pos, 0.34);
    const floor = gi.y;
    if (this.pos.y <= floor) {
      this.pos.y = floor;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    if (this.pos.y > floor + 0.001) this.grounded = false;

    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.animTime += dt;
    this._animate(dt, moving, input.run);
  }

  _animate(dt, moving, running) {
    const r = this.rig;
    const swing = Math.sin(this.phase);
    const amp = moving ? (running ? 0.95 : 0.62) : 0;
    const idle = Math.sin(this.animTime * 1.8) * 0.02;

    if (this.flightPose) {
      // Standing with the transmitter held in both hands
      r.legL.leg.rotation.x = damp(r.legL.leg.rotation.x, 0, 10, dt);
      r.legR.leg.rotation.x = damp(r.legR.leg.rotation.x, 0, 10, dt);
      r.legL.lower.rotation.x = damp(r.legL.lower.rotation.x, 0, 10, dt);
      r.legR.lower.rotation.x = damp(r.legR.lower.rotation.x, 0, 10, dt);
      r.legL.leg.rotation.z = damp(r.legL.leg.rotation.z, 0.045, 10, dt);
      r.legR.leg.rotation.z = damp(r.legR.leg.rotation.z, -0.045, 10, dt);
      // Both arms raise the radio in front of the chest.
      // El personaje mira hacia -Z: rotaciones X positivas llevan los brazos
      // hacia delante (las negativas los mandaban a la espalda).
      r.armR.arm.rotation.x = damp(r.armR.arm.rotation.x, 0.55, 10, dt);
      r.armR.arm.rotation.z = damp(r.armR.arm.rotation.z, -0.22, 10, dt);
      r.armR.arm.rotation.y = damp(r.armR.arm.rotation.y, 0.2, 10, dt);
      r.armR.fore.rotation.x = damp(r.armR.fore.rotation.x, 1.25, 10, dt);
      r.armL.arm.rotation.x = damp(r.armL.arm.rotation.x, 0.55, 10, dt);
      r.armL.arm.rotation.z = damp(r.armL.arm.rotation.z, 0.22, 10, dt);
      r.armL.arm.rotation.y = damp(r.armL.arm.rotation.y, -0.2, 10, dt);
      r.armL.fore.rotation.x = damp(r.armL.fore.rotation.x, 1.25, 10, dt);
      // Radio stays level relative to world roughly as arms move; subtle stick wiggle
      r.radio.rotation.x = Math.sin(this.animTime * 5.1) * 0.025;
      r.radio.rotation.z = Math.sin(this.animTime * 3.7) * 0.03;
      r.body.position.y = damp(r.body.position.y, Math.sin(this.animTime * 2.2) * 0.006, 8, dt);
      r.head.rotation.y = damp(r.head.rotation.y, Math.sin(this.animTime * 0.7) * 0.08, 4, dt);
      return;
    }

    r.legL.leg.rotation.x = damp(r.legL.leg.rotation.x, swing * amp, 18, dt);
    r.legR.leg.rotation.x = damp(r.legR.leg.rotation.x, -swing * amp, 18, dt);
    r.legL.leg.rotation.z = damp(r.legL.leg.rotation.z, 0.03, 10, dt);
    r.legR.leg.rotation.z = damp(r.legR.leg.rotation.z, -0.03, 10, dt);
    // Rodillas humanas: la espinilla flexiona hacia atrás (+Z) con rotación X negativa,
    // y se dobla durante el swing delantero de cada pierna (no hacia delante).
    r.legL.lower.rotation.x = damp(r.legL.lower.rotation.x, -Math.max(0, Math.cos(this.phase)) * amp * 0.9, 18, dt);
    r.legR.lower.rotation.x = damp(r.legR.lower.rotation.x, -Math.max(0, Math.cos(this.phase + Math.PI)) * amp * 0.9, 18, dt);

    r.armL.arm.rotation.x = damp(r.armL.arm.rotation.x, -swing * amp * 0.85, 16, dt);
    r.armR.arm.rotation.x = damp(r.armR.arm.rotation.x, swing * amp * 0.6 + 0.25, 16, dt);
    r.armL.arm.rotation.z = damp(r.armL.arm.rotation.z, 0.09 + idle, 10, dt);
    r.armR.arm.rotation.z = damp(r.armR.arm.rotation.z, -0.09 - idle, 10, dt);
    r.armL.arm.rotation.y = damp(r.armL.arm.rotation.y, 0, 10, dt);
    r.armR.arm.rotation.y = damp(r.armR.arm.rotation.y, 0, 10, dt);
    // Codos hacia delante (positivo), nunca doblados hacia la espalda.
    r.armL.fore.rotation.x = damp(r.armL.fore.rotation.x, 0.25 + Math.max(0, -swing) * amp * 0.5, 16, dt);
    r.armR.fore.rotation.x = damp(r.armR.fore.rotation.x, 0.85 + Math.max(0, swing) * amp * 0.25, 16, dt);
    r.radio.rotation.x = 0.35;
    r.radio.rotation.z = 0;
    r.radio.position.set(0, -0.33, -0.03);
    r.body.position.y = damp(r.body.position.y, moving ? Math.abs(Math.sin(this.phase)) * 0.035 * (running ? 1.4 : 1) : Math.sin(this.animTime * 1.6) * 0.006, 16, dt);
    // lean forward slightly when running, bob when idle
    r.body.rotation.x = damp(r.body.rotation.x, moving ? (running ? 0.1 : 0.04) : 0, 10, dt);
    r.head.rotation.y = damp(r.head.rotation.y, moving ? 0 : Math.sin(this.animTime * 0.55) * 0.22, 4, dt);
    r.head.rotation.x = damp(r.head.rotation.x, moving ? -0.03 : Math.sin(this.animTime * 0.7) * 0.03, 6, dt);
  }
}

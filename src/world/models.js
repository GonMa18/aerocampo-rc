import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* Material + mesh helpers                                             */
/* ------------------------------------------------------------------ */

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = `${color}|${opts.roughness ?? 0.5}|${opts.metalness ?? 0.12}|${opts.side ?? 0}|${opts.emissive ?? ''}|${opts.transparent ? opts.opacity : 1}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.5,
      metalness: opts.metalness ?? 0.12,
      side: opts.side === 'double' ? THREE.DoubleSide : THREE.FrontSide,
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      transparent: !!opts.transparent,
      opacity: opts.opacity ?? 1,
    });
    matCache.set(key, m);
  }
  return m;
}

const glassMat = () => mat('#12263d', { roughness: 0.12, metalness: 0.65 });

function box(parent, w, h, d, x, y, z, color, rot = null, opts = null) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? mat(color, opts || {}) : color);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  parent.add(m);
  return m;
}

function sphere(parent, r, x, y, z, color, scale = null, seg = 14) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, Math.round(seg * 0.7))), typeof color === 'string' ? mat(color) : color);
  m.position.set(x, y, z);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  parent.add(m);
  return m;
}

/** Cylinder along the Y axis. */
function cyl(parent, rTop, rBot, h, x, y, z, color, rot = null, seg = 14, open = false) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), typeof color === 'string' ? mat(color) : color);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  parent.add(m);
  return m;
}

/** Cylinder/cone along Z between z0 and z1 with radii r0 (at z0) and r1 (at z1). */
function rodZ(parent, z0, z1, r0, r1, x, y, color, seg = 16) {
  const len = Math.abs(z1 - z0);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, seg), typeof color === 'string' ? mat(color) : color);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, (z0 + z1) / 2);
  parent.add(m);
  return m;
}

function tube(parent, a, b, r, color, seg = 8) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), typeof color === 'string' ? mat(color) : color);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  parent.add(m);
  return m;
}

/**
 * Cuerpo de revolución suave a lo largo de Z (morro en -Z).
 * `profile`: pares [z, radio] ordenados de cola a morro.
 * `scaleX` / `scaleY`: ensancha / aplasta la sección (elipse).
 */
function latheZ(parent, profile, x, y, color, scaleX = 1, scaleY = 1, seg = 28) {
  const pts = profile.map(([z, r]) => new THREE.Vector2(Math.max(0.0001, r), -z));
  const m = new THREE.Mesh(
    new THREE.LatheGeometry(pts, seg),
    mat(color, { side: 'double', roughness: 0.5 })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, 0);
  m.scale.set(scaleX, 1, scaleY);
  parent.add(m);
  return m;
}

function halfWingGeo(span, rootChord, tipChord, sweep, thickness, dihedral) {
  const rise = Math.tan(dihedral) * span;
  const t = thickness / 2;
  const t2 = t * 0.45;
  const zLE0 = -rootChord / 2;
  const zTE0 = rootChord / 2;
  const zLE1 = -tipChord / 2 + sweep;
  const zTE1 = tipChord / 2 + sweep;
  const v = [
    // root: LE top/bot, TE top/bot
    0, t, zLE0, 0, -t, zLE0, 0, t, zTE0, 0, -t, zTE0,
    // tip
    span, rise + t2, zLE1, span, rise - t2, zLE1, span, rise + t2, zTE1, span, rise - t2, zTE1,
  ];
  const idx = [
    0, 4, 6, 0, 6, 2, // top
    1, 3, 7, 1, 7, 5, // bottom
    0, 1, 5, 0, 5, 4, // leading edge
    2, 6, 7, 2, 7, 3, // trailing edge
    4, 5, 7, 4, 7, 6, // tip cap
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Symmetric (or half, via side=±1) wing. x=0..side, centred at pos. */
function addWing(parent, { span, chord, tipChord = chord, sweep = 0, thickness = 0.03, dihedral = 0, x = 0, y = 0, z = 0, color, side = 0 }) {
  const material = mat(color, { side: 'double', roughness: 0.48 });
  const half = span / 2;
  const geo = halfWingGeo(half, chord, tipChord, sweep, thickness, dihedral);
  const meshes = [];
  if (side === 0 || side === 1) {
    const right = new THREE.Mesh(geo, material);
    right.position.set(x, y, z);
    parent.add(right);
    meshes.push(right);
  }
  if (side === 0 || side === -1) {
    const left = new THREE.Mesh(geo, material);
    left.position.set(x, y, z);
    left.scale.x = -1;
    parent.add(left);
    meshes.push(left);
  }
  return meshes;
}

function addFin(parent, { height, chord, tipChord, sweep = 0, thickness = 0.028, x = 0, y = 0, z = 0, color }) {
  const material = mat(color, { side: 'double', roughness: 0.48 });
  const geo = halfWingGeo(height, chord, tipChord, sweep, thickness, 0);
  const fin = new THREE.Mesh(geo, material);
  fin.position.set(x, y, z);
  fin.rotation.z = Math.PI / 2;
  parent.add(fin);
  return fin;
}

function addProp(parent, { x = 0, y = 0, z = 0, radius = 0.2, blades = 2, color = '#222', spinnerColor = null, spinner = true, width = 0.15 }) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.userData.radius = radius;
  const bm = mat(color, { roughness: 0.4 });
  const bw = radius * width;
  for (let i = 0; i < blades; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(bw, radius * 0.92, radius * 0.055 + 0.006), bm);
    blade.position.y = radius * 0.47;
    const pivot = new THREE.Group();
    pivot.rotation.z = (i / blades) * Math.PI * 2;
    pivot.rotation.y = i % 2 ? 0.24 : -0.24;
    pivot.add(blade);
    g.add(pivot);
  }
  if (spinner) {
    const sp = cyl(g, 0, radius * 0.22, radius * 0.34, 0, 0, -radius * 0.15, spinnerColor || color, [-Math.PI / 2, 0, 0], 12);
    sp.name = 'spinner';
  }
  const blur = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 28),
    new THREE.MeshBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  );
  blur.position.z = 0.02;
  blur.renderOrder = 2;
  g.add(blur);
  g.userData.blur = blur;
  parent.add(g);
  return g;
}

/** Small multirotor propeller spinning around Y. */
function addRotor(parent, { x = 0, y = 0, z = 0, radius = 0.12, blades = 2, color = '#ddd', motorColor = '#888', hubColor = '#333' }) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.userData.radius = radius;
  const pm = mat(color, { roughness: 0.35, side: 'double' });
  for (let i = 0; i < blades; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.92, radius * 0.05 + 0.002, radius * 0.17), pm);
    blade.position.x = radius * 0.47;
    blade.rotation.x = i % 2 ? 0.2 : -0.2;
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / blades) * Math.PI * 2;
    pivot.add(blade);
    g.add(pivot);
  }
  cyl(g, radius * 0.16, radius * 0.16, radius * 0.12 + 0.008, 0, 0.004, 0, hubColor, null, 10);
  const blur = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.96, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  );
  blur.rotation.x = -Math.PI / 2;
  blur.position.y = 0.004;
  blur.renderOrder = 2;
  g.add(blur);
  g.userData.blur = blur;
  parent.add(g);
  return g;
}

function wheel(parent, x, y, z, r, width, tire = '#16181d', hub = '#cbd5e1') {
  cyl(parent, r, r, width, x, y, z, tire, [0, 0, Math.PI / 2], 16);
  cyl(parent, r * 0.42, r * 0.42, width + 0.02, x, y, z, hub, [0, 0, Math.PI / 2], 10);
}

function finish(root, spinners = [], extra = {}) {
  const out = { spinners, rotors: [], blur: [] };
  root.traverse((o) => {
    if (o.isMesh) {
      if (o.material && o.material.transparent && o.geometry.type === 'CircleGeometry') {
        out.blur.push(o);
        o.castShadow = false;
        o.receiveShadow = false;
      } else if (o.geometry.type === 'CircleGeometry' && o.material.isMeshBasicMaterial) {
        out.blur.push(o);
        o.castShadow = false;
      } else {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    }
  });
  root.userData.spinners = spinners;
  root.userData.blur = out.blur;
  Object.assign(root.userData, extra);
  return root;
}

/* ------------------------------------------------------------------ */
/* Fixed-wing aircraft                                                 */
/* ------------------------------------------------------------------ */

function buildTrainer(p) {
  const g = new THREE.Group();
  // Fuselage
  rodZ(g, -0.66, -0.45, 0.105, 0.115, 0, 0.02, p.secondary);
  rodZ(g, -0.45, 0.12, 0.115, 0.105, 0, 0.02, p.primary);
  rodZ(g, 0.12, 0.7, 0.085, 0.028, 0, 0.035, p.primary);
  // Cabin / canopy
  sphere(g, 0.105, 0, 0.095, -0.08, glassMat(), [0.95, 1.15, 1.55], 16);
  tube(g, [0, 0.06, -0.22], [0, 0.2, -0.22], 0.012, p.accent);
  // High wing + struts
  addWing(g, { span: 1.4, chord: 0.235, tipChord: 0.17, thickness: 0.036, x: 0, y: 0.285, z: -0.06, color: p.primary, dihedral: 0.03 });
  addWing(g, { span: 0.7, chord: 0.05, tipChord: 0.045, thickness: 0.038, x: 0.2, y: 0.286, z: -0.075, color: p.secondary, side: 1 });
  addWing(g, { span: 0.7, chord: 0.05, tipChord: 0.045, thickness: 0.038, x: -0.2, y: 0.286, z: -0.075, color: p.secondary, side: -1 });
  tube(g, [0.075, -0.03, 0.0], [0.5, 0.275, -0.04], 0.013, p.accent);
  tube(g, [-0.075, -0.03, 0.0], [-0.5, 0.275, -0.04], 0.013, p.accent);
  // Tail
  addWing(g, { span: 0.5, chord: 0.15, tipChord: 0.09, sweep: 0.025, thickness: 0.024, y: 0.095, z: 0.61, color: p.primary });
  addFin(g, { height: 0.23, chord: 0.17, tipChord: 0.085, sweep: 0.06, y: 0.09, z: 0.6, color: p.secondary });
  box(g, 0.012, 0.05, 0.17, 0.0, 0.33, 0.63, p.primary);
  // Gear (taildragger)
  const gh = 0.21;
  for (const s of [-1, 1]) {
    tube(g, [s * 0.07, -0.06, 0.02], [s * 0.17, -gh + 0.06, 0.06], 0.012, p.primary);
    tube(g, [s * 0.09, -0.06, 0.1], [s * 0.17, -gh + 0.06, 0.06], 0.01, p.primary);
    cyl(g, 0.058, 0.058, 0.042, s * 0.17, -gh + 0.06, 0.06, p.secondary, [0, 0, Math.PI / 2], 14);
    wheel(g, s * 0.17, -gh + 0.06, 0.06, 0.06, 0.04, p.wheel);
  }
  tube(g, [0, 0.0, 0.62], [0, -gh + 0.03, 0.68], 0.01, p.accent);
  wheel(g, 0, -gh + 0.028, 0.68, 0.028, 0.022, p.wheel);
  // Prop
  const sp = addProp(g, { x: 0, y: 0.02, z: -0.7, radius: 0.19, blades: 2, color: p.prop, spinnerColor: p.secondary });
  // Decals
  box(g, 0.02, 0.11, 0.4, 0.001, 0.02, -0.22, p.accent);
  box(g, 0.5, 0.006, 0.06, 0, 0.31, -0.04, p.accent);
  return finish(g, [sp]);
}

function buildSport(p) {
  const g = new THREE.Group();
  rodZ(g, -0.58, -0.44, 0.11, 0.125, 0, 0.0, p.secondary);
  rodZ(g, -0.44, 0.08, 0.125, 0.115, 0, 0.0, p.primary);
  rodZ(g, 0.08, 0.66, 0.095, 0.025, 0, 0.03, p.secondary);
  // Canopy
  sphere(g, 0.095, 0, 0.1, -0.16, glassMat(), [0.85, 1.0, 1.75], 16);
  sphere(g, 0.075, 0, 0.06, 0.06, p.primary, [0.9, 1.0, 2.2], 12);
  // Low wing with yellow/blue scheme
  addWing(g, { span: 1.3, chord: 0.235, tipChord: 0.135, sweep: 0.035, thickness: 0.032, y: -0.03, z: 0.02, color: p.primary, dihedral: 0.04 });
  addWing(g, { span: 0.4, chord: 0.06, tipChord: 0.045, thickness: 0.034, x: 0.45, y: -0.029, z: 0.058, color: p.secondary, side: 1 });
  addWing(g, { span: 0.4, chord: 0.06, tipChord: 0.045, thickness: 0.034, x: -0.45, y: -0.029, z: 0.058, color: p.secondary, side: -1 });
  addWing(g, { span: 0.16, chord: 0.03, tipChord: 0.02, thickness: 0.036, x: 0.16, y: -0.03, z: 0.05, color: p.detail, side: 1 });
  addWing(g, { span: 0.16, chord: 0.03, tipChord: 0.02, thickness: 0.036, x: -0.16, y: -0.03, z: 0.05, color: p.detail, side: -1 });
  // Tail
  addWing(g, { span: 0.5, chord: 0.155, tipChord: 0.085, sweep: 0.03, thickness: 0.024, y: 0.085, z: 0.58, color: p.primary });
  addFin(g, { height: 0.25, chord: 0.19, tipChord: 0.08, sweep: 0.075, y: 0.08, z: 0.56, color: p.secondary });
  box(g, 0.018, 0.07, 0.09, 0, 0.29, 0.62, p.primary);
  // Wheel spats
  const gh = 0.24;
  for (const s of [-1, 1]) {
    tube(g, [s * 0.07, -0.07, 0.02], [s * 0.17, -gh + 0.07, 0.05], 0.012, p.secondary);
    sphere(g, 0.07, s * 0.17, -gh + 0.07, 0.05, p.primary, [0.45, 0.85, 1.35], 12);
    wheel(g, s * 0.17, -gh + 0.06, 0.05, 0.06, 0.045, p.wheel);
  }
  tube(g, [0, 0.0, 0.58], [0, -gh + 0.03, 0.64], 0.01, p.secondary);
  wheel(g, 0, -gh + 0.025, 0.64, 0.025, 0.02, p.wheel);
  const sp = addProp(g, { x: 0, y: 0.0, z: -0.62, radius: 0.18, blades: 2, color: p.prop, spinnerColor: p.secondary });
  box(g, 0.02, 0.16, 0.24, 0, 0.0, 0.0, p.accent, null, { roughness: 0.3, metalness: 0.4 });
  return finish(g, [sp]);
}

function buildGlider(p) {
  const g = new THREE.Group();
  rodZ(g, -0.62, -0.42, 0.07, 0.095, 0, 0.0, p.primary);
  rodZ(g, -0.42, 0.12, 0.095, 0.085, 0, 0.01, p.primary);
  rodZ(g, 0.12, 0.74, 0.06, 0.025, 0, 0.035, p.primary);
  // Long slender wing
  addWing(g, { span: 2.4, chord: 0.2, tipChord: 0.065, sweep: 0.055, thickness: 0.028, y: 0.1, z: -0.03, color: p.primary, dihedral: 0.055 });
  for (const s of [1, -1]) {
    addWing(g, { span: 0.27, chord: 0.09, tipChord: 0.07, thickness: 0.03, x: s * 0.93, y: 0.1, z: -0.02, color: p.secondary, side: s });
    addWing(g, { span: 0.1, chord: 0.035, tipChord: 0.03, thickness: 0.031, x: s * 1.1, y: 0.1, z: 0.02, color: p.accent, side: s });
    tube(g, [s * 0.02, 0.1, 0.02], [s * 0.31, 0.1, 0.02], 0.014, p.detail);
  }
  // T-tail
  addWing(g, { span: 0.52, chord: 0.11, tipChord: 0.065, sweep: 0.02, thickness: 0.02, y: 0.255, z: 0.69, color: p.primary });
  addFin(g, { height: 0.24, chord: 0.17, tipChord: 0.07, sweep: 0.08, y: 0.04, z: 0.65, color: p.primary });
  for (const s of [-1, 1]) box(g, 0.02, 0.025, 0.09, s * 0.025, -0.005, 0.64, p.accent);
  addWing(g, { span: 0.34, chord: 0.03, tipChord: 0.022, thickness: 0.022, x: 0.17, y: 0.256, z: 0.705, color: p.accent, side: 1 });
  addWing(g, { span: 0.34, chord: 0.03, tipChord: 0.022, thickness: 0.022, x: -0.17, y: 0.256, z: 0.705, color: p.accent, side: -1 });
  // Canopy
  sphere(g, 0.08, 0, 0.085, -0.27, glassMat(), [0.78, 0.8, 2.2], 14);
  // Single wheel + tail skid
  const gh = 0.13;
  wheel(g, 0, -gh + 0.045, 0.0, 0.045, 0.032, p.wheel, p.secondary);
  tube(g, [0, -0.04, 0.0], [0, -gh + 0.04, 0.0], 0.014, p.detail);
  tube(g, [0, 0.0, 0.66], [0, -gh + 0.02, 0.72], 0.01, p.secondary);
  // Winglets
  addFin(g, { height: 0.08, chord: 0.07, tipChord: 0.04, sweep: 0.03, x: 1.2, y: 0.255, z: 0.02, color: p.accent });
  addFin(g, { height: 0.08, chord: 0.07, tipChord: 0.04, sweep: 0.03, x: -1.2, y: 0.255, z: 0.02, color: p.accent });
  return finish(g, []);
}

function buildWarbird(p) {
  const g = new THREE.Group();
  rodZ(g, -0.68, -0.52, 0.15, 0.165, 0, 0.0, p.secondary);
  rodZ(g, -0.52, 0.12, 0.16, 0.135, 0, 0.0, p.primary);
  rodZ(g, 0.12, 0.68, 0.115, 0.04, 0, 0.02, p.primary);
  // Belly radiator scoop
  box(g, 0.18, 0.09, 0.32, 0, -0.125, 0.02, p.primary);
  box(g, 0.12, 0.07, 0.03, 0, -0.12, -0.15, p.accent);
  // Canopy
  sphere(g, 0.105, 0, 0.115, -0.13, glassMat(), [0.85, 1.05, 1.9], 16);
  // Wings (low, slight sweep, red tips + invasion stripes)
  addWing(g, { span: 1.45, chord: 0.25, tipChord: 0.13, sweep: 0.045, thickness: 0.034, y: -0.03, z: 0.0, color: p.primary, dihedral: 0.045 });
  for (const s of [1, -1]) {
    addWing(g, { span: 0.33, chord: 0.075, tipChord: 0.055, thickness: 0.036, x: s * 0.56, y: -0.03, z: 0.025, color: p.secondary, side: s });
    addWing(g, { span: 0.09, chord: 0.05, tipChord: 0.04, thickness: 0.038, x: s * 0.2, y: -0.03, z: 0.045, color: p.detail, side: s });
    addWing(g, { span: 0.09, chord: 0.05, tipChord: 0.04, thickness: 0.038, x: s * 0.31, y: -0.03, z: 0.045, color: p.detail, side: s });
  }
  // Tail
  addWing(g, { span: 0.52, chord: 0.16, tipChord: 0.09, sweep: 0.04, thickness: 0.025, y: 0.1, z: 0.62, color: p.primary });
  addFin(g, { height: 0.3, chord: 0.2, tipChord: 0.11, sweep: 0.09, y: 0.075, z: 0.57, color: p.secondary });
  box(g, 0.136, 0.035, 0.15, 0, 0.24, 0.635, p.accent);
  // Gear
  const gh = 0.26;
  for (const s of [-1, 1]) {
    tube(g, [s * 0.08, -0.09, 0.0], [s * 0.25, -gh + 0.07, 0.07], 0.016, p.primary);
    tube(g, [s * 0.1, -0.09, 0.1], [s * 0.25, -gh + 0.07, 0.07], 0.012, p.primary);
    sphere(g, 0.085, s * 0.25, -gh + 0.075, 0.07, p.primary, [0.55, 0.85, 1.25], 12);
    wheel(g, s * 0.25, -gh + 0.07, 0.07, 0.07, 0.052, p.wheel);
  }
  tube(g, [0, 0.0, 0.63], [0, -gh + 0.035, 0.68], 0.012, p.primary);
  wheel(g, 0, -gh + 0.03, 0.68, 0.03, 0.024, p.wheel);
  // Big four-blade prop + red spinner
  const sp = addProp(g, { x: 0, y: 0.0, z: -0.74, radius: 0.235, blades: 4, color: p.prop, spinnerColor: p.secondary, width: 0.13 });
  return finish(g, [sp]);
}

function buildBiplane(p) {
  const g = new THREE.Group();
  rodZ(g, -0.6, -0.46, 0.165, 0.17, 0, 0.03, p.primary);
  rodZ(g, -0.46, 0.08, 0.145, 0.115, 0, 0.03, p.primary);
  rodZ(g, 0.08, 0.68, 0.09, 0.028, 0, 0.04, p.secondary);
  // Cowl ring + engine
  rodZ(g, -0.63, -0.6, 0.155, 0.155, 0, 0.03, p.accent);
  // Headrest
  sphere(g, 0.085, 0, 0.14, 0.04, p.secondary, [0.9, 1.0, 1.6], 14);
  // Wings: upper + lower
  addWing(g, { span: 0.92, chord: 0.24, tipChord: 0.19, thickness: 0.03, y: 0.095, z: -0.05, color: p.secondary, dihedral: 0 });
  addWing(g, { span: 1.12, chord: 0.25, tipChord: 0.17, thickness: 0.032, y: 0.35, z: -0.075, color: p.primary, dihedral: 0.02 });
  // Wing stripes
  addWing(g, { span: 0.17, chord: 0.055, tipChord: 0.04, thickness: 0.035, x: 0.44, y: 0.351, z: -0.062, color: p.accent, side: 1 });
  addWing(g, { span: 0.17, chord: 0.055, tipChord: 0.04, thickness: 0.035, x: -0.44, y: 0.351, z: -0.062, color: p.accent, side: -1 });
  addWing(g, { span: 0.14, chord: 0.05, tipChord: 0.04, thickness: 0.033, x: 0.35, y: 0.096, z: -0.04, color: p.accent, side: 1 });
  addWing(g, { span: 0.14, chord: 0.05, tipChord: 0.04, thickness: 0.033, x: -0.35, y: 0.096, z: -0.04, color: p.accent, side: -1 });
  // Interplane struts
  for (const s of [-1, 1]) {
    tube(g, [s * 0.38, 0.1, -0.1], [s * 0.38, 0.35, -0.13], 0.013, p.secondary);
    tube(g, [s * 0.38, 0.1, 0.0], [s * 0.38, 0.35, -0.02], 0.013, p.secondary);
    tube(g, [s * 0.07, 0.1, -0.08], [s * 0.13, 0.35, -0.1], 0.013, p.secondary);
  }
  // Tail
  addWing(g, { span: 0.44, chord: 0.16, tipChord: 0.1, sweep: 0.025, thickness: 0.024, y: 0.115, z: 0.58, color: p.secondary });
  addFin(g, { height: 0.28, chord: 0.19, tipChord: 0.1, sweep: 0.085, y: 0.1, z: 0.555, color: p.primary });
  addFin(g, { height: 0.28, chord: 0.045, tipChord: 0.03, sweep: 0.02, x: 0, y: 0.24, z: 0.635, color: p.accent });
  // Gear
  const gh = 0.29;
  for (const s of [-1, 1]) {
    tube(g, [s * 0.07, -0.05, 0.0], [s * 0.2, -gh + 0.07, 0.02], 0.014, p.primary);
    tube(g, [s * 0.07, -0.05, 0.07], [s * 0.2, -gh + 0.07, 0.02], 0.014, p.primary);
    wheel(g, s * 0.2, -gh + 0.07, 0.02, 0.07, 0.048, p.wheel);
  }
  tube(g, [0, 0.02, 0.6], [0, -gh + 0.035, 0.66], 0.012, p.secondary);
  wheel(g, 0, -gh + 0.032, 0.66, 0.032, 0.025, p.wheel);
  const sp = addProp(g, { x: 0, y: 0.03, z: -0.65, radius: 0.2, blades: 2, color: p.prop, spinnerColor: p.accent });
  return finish(g, [sp]);
}

function buildBush(p) {
  const g = new THREE.Group();
  rodZ(g, -0.6, -0.4, 0.145, 0.16, 0, 0.03, p.secondary);
  rodZ(g, -0.4, 0.18, 0.16, 0.15, 0, 0.03, p.primary);
  rodZ(g, 0.18, 0.7, 0.12, 0.04, 0, 0.06, p.primary);
  // Cargo pod
  rodZ(g, -0.22, 0.3, 0.085, 0.06, 0, -0.125, p.secondary);
  // Canopy (large greenhouse)
  sphere(g, 0.12, 0, 0.135, -0.17, glassMat(), [0.9, 1.05, 1.65], 16);
  // High wing with droop tips
  addWing(g, { span: 1.5, chord: 0.275, tipChord: 0.2, sweep: 0.0, thickness: 0.045, y: 0.32, z: -0.06, color: p.primary, dihedral: 0.015 });
  for (const s of [1, -1]) {
    addWing(g, { span: 0.3, chord: 0.055, tipChord: 0.04, thickness: 0.047, x: s * 0.57, y: 0.32, z: -0.073, color: p.accent, side: s });
    // Leading edge slats
    cyl(g, 0.022, 0.022, 0.42, s * 0.38, 0.345, -0.215, p.detail, [0, 0, Math.PI / 2], 8);
    tube(g, [s * 0.105, 0.02, 0.0], [s * 0.52, 0.31, -0.02], 0.018, p.secondary);
    // Wing-tip fence
    addFin(g, { height: 0.13, chord: 0.14, tipChord: 0.09, sweep: 0.02, x: s * 0.73, y: 0.27, z: 0.0, color: p.secondary });
  }
  // Tail
  addWing(g, { span: 0.56, chord: 0.17, tipChord: 0.12, sweep: 0.02, thickness: 0.03, y: 0.125, z: 0.6, color: p.primary });
  addFin(g, { height: 0.3, chord: 0.21, tipChord: 0.13, sweep: 0.08, y: 0.11, z: 0.57, color: p.primary });
  box(g, 0.03, 0.22, 0.05, 0, 0.17, 0.65, p.accent);
  // Tundra gear
  const gh = 0.32;
  for (const s of [-1, 1]) {
    tube(g, [s * 0.09, -0.07, 0.03], [s * 0.215, -gh + 0.11, 0.08], 0.018, p.secondary);
    tube(g, [s * 0.1, -0.07, 0.16], [s * 0.215, -gh + 0.11, 0.08], 0.016, p.secondary);
    wheel(g, s * 0.215, -gh + 0.11, 0.08, 0.11, 0.085, p.wheel, p.accent);
  }
  tube(g, [0, 0.05, 0.64], [0, -gh + 0.05, 0.71], 0.014, p.secondary);
  wheel(g, 0, -gh + 0.05, 0.71, 0.05, 0.035, p.wheel, p.accent);
  const sp = addProp(g, { x: 0, y: 0.03, z: -0.64, radius: 0.21, blades: 3, color: p.prop, spinnerColor: p.accent, width: 0.13 });
  return finish(g, [sp]);
}

function buildJet(p) {
  const g = new THREE.Group();
  rodZ(g, -0.72, -0.45, 0.075, 0.12, 0, 0.0, p.primary);
  rodZ(g, -0.45, 0.18, 0.13, 0.145, 0, 0.0, p.primary);
  rodZ(g, 0.18, 0.7, 0.13, 0.075, 0, 0.0, p.primary);
  // Intake ring
  cyl(g, 0.09, 0.085, 0.04, 0, 0.0, -0.6, p.accent, [Math.PI / 2, 0, 0], 16);
  // Exhaust glow
  cyl(g, 0.065, 0.08, 0.05, 0, 0.0, 0.7, mat('#22d3ee', { emissive: '#22d3ee', emissiveIntensity: 0.9 }), [Math.PI / 2, 0, 0], 16);
  // Canopy
  sphere(g, 0.1, 0, 0.095, -0.22, glassMat(), [0.82, 0.9, 1.95], 16);
  // Delta wing
  addWing(g, { span: 1.25, chord: 0.3, tipChord: 0.11, sweep: 0.19, thickness: 0.034, y: 0.01, z: 0.08, color: p.primary, dihedral: 0.015 });
  for (const s of [1, -1]) {
    addWing(g, { span: 0.15, chord: 0.07, tipChord: 0.05, thickness: 0.036, x: s * 0.5, y: 0.01, z: 0.24, color: p.secondary, side: s });
    addWing(g, { span: 0.08, chord: 0.03, tipChord: 0.02, thickness: 0.037, x: s * 0.36, y: 0.01, z: 0.25, color: p.accent, side: s });
    // Twin canted tail fins
    const fin = addFin(g, { height: 0.25, chord: 0.19, tipChord: 0.09, sweep: 0.075, y: 0.06, z: 0.5, color: p.primary });
    fin.position.x = s * 0.13;
    fin.rotation.z = Math.PI / 2 - s * 0.22;
    // Ventral fins
    const vf = addFin(g, { height: 0.11, chord: 0.16, tipChord: 0.07, sweep: 0.05, y: 0.0, z: 0.52, color: p.secondary });
    vf.position.x = s * 0.15;
    vf.rotation.z = -Math.PI / 2 + s * 0.35;
  }
  // Canards
  for (const s of [1, -1]) {
    addWing(g, { span: 0.34, chord: 0.09, tipChord: 0.05, sweep: 0.05, thickness: 0.018, x: s * 0.06, y: 0.03, z: -0.34, color: p.primary, side: s, dihedral: 0.06 });
  }
  // Gear
  const gh = 0.17;
  tube(g, [0, -0.08, -0.3], [0, -gh + 0.045, -0.32], 0.014, p.primary);
  wheel(g, 0, -gh + 0.045, -0.32, 0.045, 0.034, p.wheel);
  for (const s of [-1, 1]) {
    tube(g, [s * 0.09, -0.08, 0.02], [s * 0.17, -gh + 0.05, 0.06], 0.015, p.primary);
    wheel(g, s * 0.17, -gh + 0.05, 0.06, 0.05, 0.038, p.wheel, p.secondary);
  }
  // Nose pitot + stripe
  tube(g, [0, 0.0, -0.72], [0, 0.0, -0.84], 0.006, p.detail);
  box(g, 0.02, 0.06, 0.35, 0, 0.085, 0.18, p.secondary);
  return finish(g, []);
}

function buildWing(p) {
  const g = new THREE.Group();
  // Flying wing: broad swept delta with centre body
  rodZ(g, -0.32, 0.24, 0.055, 0.085, 0, 0.02, p.primary, 12);
  addWing(g, { span: 0.98, chord: 0.34, tipChord: 0.09, sweep: 0.21, thickness: 0.036, y: 0.02, z: 0.04, color: p.primary, dihedral: 0.01 });
  for (const s of [1, -1]) {
    addWing(g, { span: 0.16, chord: 0.075, tipChord: 0.045, thickness: 0.039, x: s * 0.38, y: 0.02, z: 0.29, color: p.secondary, side: s });
    addWing(g, { span: 0.12, chord: 0.025, tipChord: 0.02, thickness: 0.04, x: s * 0.24, y: 0.02, z: 0.27, color: p.accent, side: s });
    // Winglets
    addFin(g, { height: 0.13, chord: 0.11, tipChord: 0.055, sweep: 0.045, x: s * 0.49, y: 0.03, z: 0.24, color: p.secondary });
  }
  // FPV camera bump
  box(g, 0.075, 0.06, 0.07, 0, 0.075, -0.3, p.detail);
  cyl(g, 0.024, 0.024, 0.025, 0, 0.078, -0.34, glassMat(), [Math.PI / 2, 0, 0], 12);
  // Battery hatch
  box(g, 0.16, 0.035, 0.2, 0, 0.06, 0.02, p.secondary);
  // Pusher prop
  const sp = addProp(g, { x: 0, y: 0.025, z: 0.3, radius: 0.15, blades: 2, color: p.prop, spinnerColor: p.accent, width: 0.16 });
  // Skid fins below for gearHeight 0.09
  const gh = 0.09;
  for (const s of [-1, 1]) {
    addFin(g, { height: gh - 0.035, chord: 0.1, tipChord: 0.05, sweep: 0.03, x: s * 0.12, y: -0.015, z: 0.04, color: p.detail });
  }
  return finish(g, [sp]);
}

/** Rotulación lateral "STALLION by FLIGHTORY" (decal con textura de canvas). */
function addVultureDecal(parent, x, y, z, width, height, side, rxAt = null) {
  if (typeof document === 'undefined') return;
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 192;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, 1024, 192);
  ctx.fillStyle = '#151b22';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = 'bold 118px Arial, Helvetica, sans-serif';
  ctx.fillText('STALLION', 18, 98);
  ctx.font = '700 30px Arial, Helvetica, sans-serif';
  ctx.fillText('by FLIGHTORY', 668, 116);
  const tex = new THREE.CanvasTexture(cv);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(width, height, 18, 1);
  let px = x;
  if (rxAt) {
    // Conformar la pegatina a la curva del morro (la X local pasa a ser Z mundial)
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const worldZ = z - side * lx;
      const rx = rxAt(worldZ) || 0;
      pos.setZ(i, rx + 0.0012);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    px = 0;
  }
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  m.position.set(px, y, z);
  m.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  m.renderOrder = 3;
  m.userData.decal = true;
  parent.add(m);
}

/* ================================================================== */
/*  Vulture (réplica del Flightory Stallion)                           */
/*  Proporciones medidas del STL: span 1.0, longitud 0.757             */
/*  Morro z=-0.350, cola z=+0.407; boom de carbono r≈0.0068            */
/* ================================================================== */

/** Ala loftada a partir de estaciones {x, le, te, y, th} (raíz → punta). */
function wingLoftGeo(stations) {
  const sec = stations.map((st) => {
    const c = st.te - st.le;
    const th = st.th;
    const y = st.y;
    return [
      [st.le, y],
      [st.le + c * 0.16, y + th * 0.42],
      [st.le + c * 0.38, y + th * 0.50],
      [st.te - c * 0.18, y + th * 0.26],
      [st.te, y],
      [st.le + c * 0.38, y - th * 0.50],
      [st.le + c * 0.16, y - th * 0.42],
    ];
  });
  const n = sec[0].length;
  const pos = [];
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    for (const [z, y] of sec[i]) pos.push(st.x, y, z);
  }
  const idx = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = i * n, b = (i + 1) * n;
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n;
      idx.push(a + j, a + j2, b + j2, a + j, b + j2, b + j);
    }
  }
  // Tapas de raíz y punta
  const cap = (base, x, st, flip) => {
    const ci = pos.length / 3;
    pos.push(x, st.y, (st.le + st.te) / 2);
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n;
      if (!flip) idx.push(ci, base + j2, base + j);
      else idx.push(ci, base + j, base + j2);
    }
  };
  cap(0, stations[0].x, stations[0], false);
  cap((stations.length - 1) * n, stations[stations.length - 1].x, stations[stations.length - 1], true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function addLoftWing(parent, stations, color, mirror = true) {
  const geo = wingLoftGeo(stations);
  const material = mat(color, { side: 'double', roughness: 0.48, metalness: 0.10 });
  const right = new THREE.Mesh(geo, material);
  parent.add(right);
  if (mirror) {
    const left = new THREE.Mesh(geo, material);
    left.scale.x = -1;
    parent.add(left);
  }
  return right;
}

/** Interpola una estación de ala para x dado. */
function wingStationAt(stations, x) {
  if (x <= stations[0].x) return stations[0];
  const last = stations[stations.length - 1];
  if (x >= last.x) return last;
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i], b = stations[i + 1];
    if (x >= a.x && x <= b.x) {
      const t = (x - a.x) / Math.max(1e-6, b.x - a.x);
      return {
        le: a.le + (b.le - a.le) * t,
        te: a.te + (b.te - a.te) * t,
        y: a.y + (b.y - a.y) * t,
        th: a.th + (b.th - a.th) * t,
      };
    }
  }
  return last;
}

/** Altura de la superficie superior del ala en (x, z). */
function wingTopY(stations, x, z) {
  const st = wingStationAt(stations, x);
  const c = Math.max(1e-5, st.te - st.le);
  const t = Math.max(0, Math.min(1, (z - st.le) / c));
  let k;
  if (t <= 0.16) k = 0.42 * (t / 0.16);
  else if (t <= 0.38) k = 0.42 + 0.08 * ((t - 0.16) / 0.22);
  else if (t <= 0.82) k = 0.50 - 0.24 * ((t - 0.38) / 0.44);
  else k = 0.26 - 0.25 * ((t - 0.82) / 0.18);
  return st.y + st.th * k;
}

/** Cuerpo loftado con secciones elípticas {z, rx, ry, y} (cola → morro). */
function bodyLoftGeo(stations, seg = 28) {
  const pos = [];
  for (const st of stations) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(st.rx * Math.cos(a), st.y + st.ry * Math.sin(a), st.z);
    }
  }
  const idx = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = i * seg, b = (i + 1) * seg;
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      idx.push(a + j, b + j, b + j2, a + j, b + j2, a + j2);
    }
  }
  const cap = (base, st, flip) => {
    const ci = pos.length / 3;
    pos.push(0, st.y, st.z);
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      if (!flip) idx.push(ci, base + j, base + j2);
      else idx.push(ci, base + j2, base + j);
    }
  };
  cap(0, stations[0], false);
  cap((stations.length - 1) * seg, stations[stations.length - 1], true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function addBodyLoft(parent, stations, color, seg = 28) {
  const m = new THREE.Mesh(bodyLoftGeo(stations, seg), mat(color, { side: 'double', roughness: 0.5 }));
  parent.add(m);
  return m;
}

function bodyStationAt(stations, z) {
  if (z >= stations[0].z) return stations[0];
  const last = stations[stations.length - 1];
  if (z <= last.z) return last;
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i], b = stations[i + 1];
    if (z <= a.z && z >= b.z) {
      const t = (a.z - z) / Math.max(1e-6, a.z - b.z);
      return {
        rx: a.rx + (b.rx - a.rx) * t,
        ry: a.ry + (b.ry - a.ry) * t,
        y: a.y + (b.y - a.y) * t,
        z,
      };
    }
  }
  return last;
}

function bodyTopY(stations, z, x = 0) {
  const st = bodyStationAt(stations, z);
  const k = Math.min(1, Math.abs(x) / Math.max(1e-5, st.rx));
  return st.y + st.ry * Math.sqrt(Math.max(0, 1 - k * k));
}

function buildVulture(p) {
  const g = new THREE.Group();
  const props = [];

  // ------------------------------------------------------------------
  // Alas: planta medida del plano cenital (span 1.0 = 1340 mm)
  // Raíz LE -0.157 / TE +0.030; punta redondeada con winglet curvado.
  // ------------------------------------------------------------------
  const WING = [
    { x: 0.000, le: -0.157, te: 0.030, y: 0.012, th: 0.034 },
    { x: 0.060, le: -0.152, te: 0.028, y: 0.012, th: 0.029 },
    { x: 0.120, le: -0.146, te: 0.024, y: 0.012, th: 0.025 },
    { x: 0.180, le: -0.141, te: 0.018, y: 0.012, th: 0.023 },
    { x: 0.240, le: -0.136, te: 0.011, y: 0.012, th: 0.021 },
    { x: 0.300, le: -0.132, te: 0.005, y: 0.012, th: 0.019 },
    { x: 0.350, le: -0.130, te: 0.001, y: 0.012, th: 0.018 },
    { x: 0.400, le: -0.126, te: -0.003, y: 0.012, th: 0.017 },
    { x: 0.440, le: -0.122, te: -0.007, y: 0.012, th: 0.016 },
    { x: 0.460, le: -0.118, te: -0.008, y: 0.012, th: 0.015 },
    { x: 0.475, le: -0.111, te: -0.008, y: 0.014, th: 0.014 },
    { x: 0.486, le: -0.100, te: -0.007, y: 0.017, th: 0.013 },
    { x: 0.493, le: -0.088, te: -0.006, y: 0.022, th: 0.011 },
    { x: 0.497, le: -0.076, te: -0.010, y: 0.027, th: 0.009 },
    { x: 0.4995, le: -0.062, te: -0.026, y: 0.032, th: 0.006 },
    { x: 0.500, le: -0.048, te: -0.040, y: 0.036, th: 0.003 },
  ];
  addLoftWing(g, WING, p.primary);

  // Punta del winglet: pequeño casquete impreso en gris claro
  const WING_TIP = WING.filter((s) => s.x >= 0.487).map((s) => ({
    ...s, y: s.y + 0.0005, th: s.th + 0.0008,
  }));
  addLoftWing(g, WING_TIP, p.detail);

  // Líneas de panel / elevones en la parte superior del ala
  const lineMat = new THREE.LineBasicMaterial({ color: '#3c434b', transparent: true, opacity: 0.85 });
  const addTopLine = (pts) => {
    for (const s of [1, -1]) {
      const v = pts.map(([x, z]) => new THREE.Vector3(x * s, wingTopY(WING, x, z) + 0.0011, z));
      const geo = new THREE.BufferGeometry().setFromPoints(v);
      g.add(new THREE.Line(geo, lineMat));
    }
  };
  // Bisagra de elevón exterior + borde interior del elevón
  addTopLine([[0.416, -0.042], [0.474, -0.040]]);
  addTopLine([[0.416, -0.042], [0.416, wingStationAt(WING, 0.416).te]]);
  // Línea de encastre del ala exterior
  addTopLine([[0.478, wingStationAt(WING, 0.478).le + 0.003], [0.478, wingStationAt(WING, 0.478).te - 0.001]]);

  // Pestillos/registros oscuros del ala (4)
  for (const s of [1, -1]) {
    for (const tz of [-0.126, -0.024]) {
      const ty = wingTopY(WING, 0.120, tz) + 0.0012;
      box(g, 0.017, 0.0042, 0.042, s * 0.120, ty, tz, '#4b525b', [0, 0, 0]);
    }
  }

  // ------------------------------------------------------------------
  // Cuerpo central: perfil elíptico fuselado (secciones medidas)
  // ------------------------------------------------------------------
  const BODY = [
    { z: 0.096, rx: 0.0075, ry: 0.0060, y: -0.008 },
    { z: 0.090, rx: 0.0105, ry: 0.0085, y: -0.009 },
    { z: 0.082, rx: 0.0155, ry: 0.0125, y: -0.010 },
    { z: 0.075, rx: 0.0215, ry: 0.0170, y: -0.010 },
    { z: 0.066, rx: 0.0290, ry: 0.0225, y: -0.011 },
    { z: 0.056, rx: 0.0390, ry: 0.0290, y: -0.011 },
    { z: 0.048, rx: 0.0500, ry: 0.0350, y: -0.012 },
    { z: 0.036, rx: 0.0625, ry: 0.0400, y: -0.012 },
    { z: 0.024, rx: 0.0700, ry: 0.0435, y: -0.012 },
    { z: 0.000, rx: 0.0715, ry: 0.0455, y: -0.012 },
    { z: -0.050, rx: 0.0715, ry: 0.0465, y: -0.012 },
    { z: -0.110, rx: 0.0695, ry: 0.0460, y: -0.012 },
    { z: -0.150, rx: 0.0660, ry: 0.0445, y: -0.012 },
    { z: -0.180, rx: 0.0640, ry: 0.0425, y: -0.012 },
    { z: -0.190, rx: 0.0635, ry: 0.0415, y: -0.012 },
    { z: -0.204, rx: 0.0593, ry: 0.0410, y: -0.012 },
    { z: -0.226, rx: 0.0547, ry: 0.0395, y: -0.012 },
    { z: -0.248, rx: 0.0511, ry: 0.0375, y: -0.012 },
    { z: -0.262, rx: 0.0484, ry: 0.0365, y: -0.012 },
    { z: -0.284, rx: 0.0443, ry: 0.0345, y: -0.012 },
    { z: -0.299, rx: 0.0401, ry: 0.0320, y: -0.012 },
    { z: -0.313, rx: 0.0347, ry: 0.0290, y: -0.012 },
    { z: -0.321, rx: 0.0310, ry: 0.0265, y: -0.011 },
    { z: -0.328, rx: 0.0274, ry: 0.0235, y: -0.011 },
    { z: -0.335, rx: 0.0224, ry: 0.0195, y: -0.010 },
    { z: -0.343, rx: 0.0155, ry: 0.0140, y: -0.009 },
    { z: -0.350, rx: 0.0030, ry: 0.0030, y: -0.008 },
  ];
  addBodyLoft(g, BODY, p.primary, 32);

  // Tapa del morro (sección modular algo más oscura, junta en z≈-0.2916)
  const NOSE = BODY.filter((s) => s.z <= -0.2916).map((s) => ({
    ...s, rx: s.rx + 0.0008, ry: s.ry + 0.0008,
  }));
  NOSE.unshift({ z: -0.2916, rx: bodyStationAt(BODY, -0.2916).rx + 0.0008, ry: bodyStationAt(BODY, -0.2916).ry + 0.0008, y: -0.012 });
  addBodyLoft(g, NOSE, p.secondary, 32);

  // Rejilla de refrigeración del morro: 7 ranuras oscuras (z≈-0.334..-0.314)
  {
    const zc = -0.324;
    const slots = 7;
    for (let i = 0; i < slots; i++) {
      const x = -0.012 + i * 0.004;
      // pendiente local de la superficie superior a lo largo de z
      const y0 = bodyTopY(BODY, zc - 0.012, x);
      const y1 = bodyTopY(BODY, zc + 0.012, x);
      const slope = Math.atan2(y1 - y0, 0.024);
      const y = (y0 + y1) / 2 + 0.0009;
      box(g, 0.0019, 0.0014, 0.028, x, y, zc, '#141920', [-slope, 0, 0]);
    }
    // marco sutil de la rejilla
    const gy0 = bodyTopY(BODY, zc, 0), gy1 = bodyTopY(BODY, zc - 0.016, 0);
    box(g, 0.031, 0.0010, 0.032, 0, (gy0 + gy1) / 2 - 0.0004, zc - 0.002, '#79808a', [-Math.atan2(gy0 - gy1, 0.016), 0, 0]);
  }

  // Lente de cámara FPV en el morro
  const lensMat = mat('#05070a', { roughness: 0.95, metalness: 0.0 });
  rodZ(g, -0.3535, -0.346, 0.0085, 0.0095, 0, -0.008, '#1b2027', 16);
  rodZ(g, -0.355, -0.3525, 0.0058, 0.0062, 0, -0.008, lensMat, 14);

  // Toma de aire / boca inferior del morro (cámara FPV protegida)
  sphere(g, 0.026, 0, -0.040, -0.292, mat('#080b0f', { roughness: 0.95, metalness: 0.0 }), [0.72, 0.48, 1.30], 18);
  box(g, 0.034, 0.004, 0.018, 0, -0.0525, -0.299, '#3f464f', [0.38, 0, 0]);

  // Dos sensores cilíndricos sobre mástiles en el lomo del morro
  for (const s of [1, -1]) {
    const px = s * 0.022, pz = -0.284;
    const py = bodyTopY(BODY, pz, px);
    const grp = new THREE.Group();
    grp.position.set(px, py - 0.001, pz);
    grp.rotation.z = -s * 0.16;
    cyl(grp, 0.0019, 0.0022, 0.014, 0, 0.007, 0, '#2b3138', null, 8);
    cyl(grp, 0.0062, 0.0062, 0.024, 0, 0.026, 0, mat('#1d2229', { roughness: 0.45, metalness: 0.45 }), null, 14);
    sphere(grp, 0.0062, 0, 0.038, 0, mat('#1d2229', { roughness: 0.45, metalness: 0.45 }), [1, 0.55, 1], 12);
    cyl(grp, 0.0068, 0.0068, 0.003, 0, 0.038, 0, '#3a4048', null, 14);
    g.add(grp);
  }

  // Pequeño sensor lateral izquierdo y dos pestillos oscuros tras el ala central
  sphere(g, 0.0045, -0.041, -0.004, -0.276, mat('#1a1f26', { roughness: 0.5, metalness: 0.35 }), [1.5, 0.8, 0.9], 10);
  for (const s of [1, -1]) {
    const ny = bodyTopY(BODY, -0.056, s * 0.020);
    box(g, 0.013, 0.005, 0.018, s * 0.020, ny + 0.0015, -0.056, '#1a1f26');
    box(g, 0.005, 0.0025, 0.006, s * 0.020, ny + 0.0045, -0.060, '#2b3138');
  }

  // Rotulación lateral "STALLION by FLIGHTORY" (conformada al morro)
  const decalRx = (zz) => bodyStationAt(BODY, zz).rx;
  addVultureDecal(g, 0.0556, -0.011, -0.226, 0.108, 0.030, 1, decalRx);
  addVultureDecal(g, -0.0556, -0.011, -0.226, 0.108, 0.030, -1, decalRx);

  // ------------------------------------------------------------------
  // Góndolas motoras sobre el borde de ataque (x≈±0.228, hélice 7" = 0.066)
  // Cada motor+hélice va en un grupo "tilt" que pivota sobre el morro de la
  // góndola: 0° = mirando al frente (FW), +90° = mirando hacia arriba (MR).
  // ------------------------------------------------------------------
  const tiltGroups = [];
  for (const s of [1, -1]) {
    const bx = s * 0.228;
    const podY = 0.036;
    const podProfile = [
      [-0.108, 0.0020], [-0.116, 0.0060], [-0.126, 0.0105], [-0.138, 0.0150],
      [-0.150, 0.0175], [-0.162, 0.0175], [-0.174, 0.0150], [-0.183, 0.0110],
      [-0.189, 0.0065],
    ];
    latheZ(g, podProfile, bx, podY, p.primary, 1.0, 0.94, 20);
    // soporte bajo la góndola hasta el borde de ataque
    box(g, 0.015, 0.020, 0.048, bx, 0.026, -0.143, p.primary);
    // Grupo basculante: pivote en el frente de la góndola (z local 0 = z global -0.186)
    const tilt = new THREE.Group();
    tilt.name = s > 0 ? 'frontTiltR' : 'frontTiltL';
    tilt.position.set(bx, podY, -0.186);
    g.add(tilt);
    tiltGroups.push(tilt);
    // anillo claro de montaje del motor (local z -0.014..0)
    rodZ(tilt, -0.014, 0, 0.0138, 0.0128, 0, 0, '#aab0b6', 16);
    // motor oscuro (local z -0.027..-0.012)
    rodZ(tilt, -0.027, -0.012, 0.0120, 0.0125, 0, 0, '#14171c', 14);
    // hélice bipala de 7" (negra, con spinner oscuro), en z local -0.040
    const frontProp = addProp(tilt, {
      x: 0, y: 0, z: -0.040, radius: 0.066, blades: 2,
      color: '#15181c', spinnerColor: '#1d2229', width: 0.17,
    });
    frontProp.name = s > 0 ? 'frontPropR' : 'frontPropL';
    props.push(frontProp);
  }

  // ------------------------------------------------------------------
  // Boom de cola: tubo de carbono 16 mm (r≈0.0068) + conos grises
  // ------------------------------------------------------------------
  const boomY = -0.008;
  // cono de salida del fuselaje con nervios
  latheZ(g, [
    [0.116, 0.0078], [0.112, 0.0096], [0.106, 0.0118], [0.099, 0.0140],
    [0.092, 0.0162], [0.084, 0.0172],
  ], 0, -0.010, p.secondary, 1.0, 1.0, 18);
  rodZ(g, 0.100, 0.103, 0.0146, 0.0146, 0, boomY, p.secondary, 16);
  rodZ(g, 0.108, 0.111, 0.0118, 0.0118, 0, boomY, p.secondary, 16);
  // tubo de carbono (más largo, hasta el manguito de cola)
  rodZ(g, 0.102, 0.252, 0.0068, 0.0068, 0, boomY, '#272c33', 14);
  // anillos de trenzado
  for (const rz of [0.138, 0.160, 0.182, 0.204, 0.226]) {
    rodZ(g, rz, rz + 0.0035, 0.0074, 0.0074, 0, boomY, '#3a414a', 14);
  }
  // arandela clara de bloqueo
  rodZ(g, 0.1105, 0.1135, 0.0079, 0.0079, 0, boomY, '#b6bcc4', 12);

  // ------------------------------------------------------------------
  // Cola en V (medidas del plano cenital): hub, dos derivas grandes y timones
  // ------------------------------------------------------------------
  latheZ(g, [
    [0.407, 0.0020], [0.398, 0.0052], [0.382, 0.0092], [0.360, 0.0125],
    [0.336, 0.0142], [0.315, 0.0146], [0.298, 0.0128],
  ], 0, boomY, p.primary, 1.0, 1.12, 22);
  // manguito/knob del boom en la cola
  latheZ(g, [
    [0.300, 0.0072], [0.295, 0.0112], [0.288, 0.0128], [0.280, 0.0124],
    [0.271, 0.0128], [0.262, 0.0122], [0.254, 0.0126], [0.247, 0.0108],
    [0.240, 0.0074],
  ], 0, boomY, p.primary, 1.0, 1.0, 18);
  for (const rz of [0.258, 0.272, 0.285]) {
    rodZ(g, rz, rz + 0.0022, 0.0129, 0.0129, 0, boomY, p.secondary, 16);
  }
  // pestillo oscuro sobre el hub
  box(g, 0.010, 0.007, 0.020, 0, boomY + 0.017, 0.335, '#14181e');

  // Derivaciones en V medidas del STL: ~55° respecto a la vertical, 0.196 de altura
  const cant = 0.960; // ~55° respecto a la vertical
  const finH = 0.196, finC = 0.107, finTipC = 0.056, finSw = 0.049, finZ = 0.326, finT = 0.016;
  for (const s of [1, -1]) {
    const fx = s * 0.010, fy = boomY;
    const fin = addFin(g, {
      height: finH, chord: finC, tipChord: finTipC, sweep: finSw, thickness: finT,
      x: fx, y: fy, z: finZ, color: p.primary,
    });
    fin.rotation.z = Math.PI / 2 - s * cant;
    // casquete de punta
    const capH = 0.013;
    const cap = addFin(g, {
      height: capH, chord: finTipC, tipChord: finTipC * 0.80, sweep: 0.002, thickness: finT + 0.001,
      x: fx + s * Math.sin(cant) * (finH - capH),
      y: fy + Math.cos(cant) * (finH - capH),
      z: finZ + finSw * ((finH - capH) / finH),
      color: p.secondary,
    });
    cap.rotation.z = Math.PI / 2 - s * cant;
    // línea de bisagra del timón (cara interior y exterior)
    const nx = s * Math.cos(cant), ny = -Math.sin(cant);
    for (const face of [1, -1]) {
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const f = 0.10 + (0.83 * k) / 6;
        const lat = fx + s * Math.sin(cant) * finH * f;
        const yy = fy + Math.cos(cant) * finH * f;
        const ch = finC + (finTipC - finC) * f;
        const zc = finZ + finSw * f;
        const zh = zc - ch / 2 + ch * 0.74;
        const off = face * (finT / 2 + 0.0005);
        pts.push(new THREE.Vector3(lat + nx * off, yy + ny * off, zh));
      }
      const lg = new THREE.BufferGeometry().setFromPoints(pts);
      g.add(new THREE.Line(lg, lineMat));
    }
  }
  // Deriva ventral bajo el hub
  const ventral = addFin(g, {
    height: 0.045, chord: 0.058, tipChord: 0.022, sweep: 0.020, thickness: 0.012,
    x: 0, y: boomY - 0.004, z: 0.355, color: p.primary,
  });
  ventral.rotation.z = -Math.PI / 2;

  // ------------------------------------------------------------------
  // Tercer rotor VTOL: hélice de sustentación en la parte negra que une
  // el boom con la cola en V, en el centro y mirando hacia arriba.
  // ------------------------------------------------------------------
  const liftX = 0, liftZ = 0.174;
  // abrazadera gris en el centro del tramo visible del boom negro
  rodZ(g, 0.162, 0.186, 0.0136, 0.0136, liftX, boomY, p.primary, 18);
  rodZ(g, 0.1655, 0.1685, 0.0146, 0.0146, liftX, boomY, p.secondary, 18);
  rodZ(g, 0.1795, 0.1825, 0.0146, 0.0146, liftX, boomY, p.secondary, 18);
  // soporte vertical compacto sobre la abrazadera
  const liftPylon = addFin(g, {
    height: 0.042, chord: 0.040, tipChord: 0.028, sweep: 0.004, thickness: 0.018,
    x: liftX, y: -0.002, z: liftZ, color: p.secondary,
  });
  liftPylon.name = 'tailLiftPylon';
  // anillo claro de montaje y motor oscuro
  cyl(g, 0.0140, 0.0140, 0.008, liftX, 0.041, liftZ, '#aab0b6', null, 16);
  cyl(g, 0.0115, 0.0125, 0.024, liftX, 0.055, liftZ, '#14171c', null, 16);
  // hélice bipala de 7" en horizontal (eje de giro vertical)
  const liftProp = addProp(g, {
    x: liftX, y: 0.079, z: liftZ, radius: 0.066, blades: 2,
    color: '#15181c', spinnerColor: '#1d2229', width: 0.17,
  });
  liftProp.name = 'tailLiftProp';
  liftProp.rotation.x = Math.PI / 2;
  props.push(liftProp);

  // Escala real: envergadura 1,34 m tomando el personaje del juego (1,9775 u)
  // como 1,75 m → 1,34 / 1,75 * 1,9775 ≈ 1,514
  g.scale.setScalar(1.514);
  const out = finish(g, props, { tiltGroups });
  out.traverse((o) => {
    if ((o.isMesh && o.userData.decal) || o.isLine) o.castShadow = false;
  });
  return out;
}


/* ------------------------------------------------------------------ */
/* Multirotors                                                         */
/* ------------------------------------------------------------------ */

function addDuct(parent, x, y, z, radius, height, color, accent = null) {
  const m = mat(color, { roughness: 0.38, metalness: 0.25, side: 'double' });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.03, height, 28, 1, true), m);
  wall.position.set(x, y, z);
  parent.add(wall);
  const rimMat = mat(accent || color, { roughness: 0.35, metalness: 0.3 });
  for (const dy of [height / 2, -height / 2]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, height * 0.13, 6, 28), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, y + dy, z);
    parent.add(rim);
  }
}

function leds(parent, points, color) {
  const m = mat(color, { emissive: color, emissiveIntensity: 1.6, roughness: 0.3 });
  for (const pt of points) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), m);
    s.position.set(pt[0], pt[1], pt[2]);
    parent.add(s);
  }
}

function buildWhoop(p) {
  const g = new THREE.Group();
  const gh = 0.045;
  const R = 0.062; // duct radius
  const D = 0.128; // motor offset
  // Frame plates (pink)
  box(g, 0.2, 0.012, 0.17, 0, -0.004, 0, p.frame);
  box(g, 0.12, 0.02, 0.16, 0, 0.012, 0.01, p.frame);
  // Ducts with shell color
  const rotors = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * D, z = sz * D;
    addDuct(g, x, -gh + 0.026, z, R, 0.05, p.shell, p.accent);
    // small frame arm
    tube(g, [sx * 0.03, -0.004, sz * 0.03], [x, -0.004, z], 0.012, p.frame);
    // motor can
    cyl(g, 0.022, 0.024, 0.035, x, -gh + 0.03, z, p.motor, null, 10);
    const r = addRotor(g, { x, y: -gh + 0.05, z, radius: R * 0.86, blades: 3, color: p.prop, motorColor: p.motor, hubColor: p.frame });
    rotors.push(r);
  }
  // Canopy + camera
  sphere(g, 0.06, 0, 0.03, -0.03, p.shell, [0.95, 0.85, 1.25], 14);
  box(g, 0.06, 0.052, 0.05, 0, 0.052, -0.1, p.accent);
  cyl(g, 0.021, 0.021, 0.022, 0, 0.052, -0.127, glassMat(), [Math.PI / 2, 0, 0], 12);
  // Antenna + LEDs
  tube(g, [0, 0.03, 0.07], [0.04, 0.14, 0.1], 0.005, p.detail);
  leds(g, [[-D, -gh + 0.04, D + R * 0.7], [D, -gh + 0.04, -D - R * 0.65]], p.accent);
  return finish(g, [], { rotors, isDrone: true });
}

function buildCinewhoop(p) {
  const g = new THREE.Group();
  const gh = 0.085;
  const R = 0.108;
  const D = 0.175;
  // Body stack
  box(g, 0.2, 0.02, 0.24, 0, 0.0, 0, p.frame);
  box(g, 0.15, 0.05, 0.19, 0, 0.045, 0, p.shell);
  box(g, 0.15, 0.04, 0.19, 0, 0.085, 0, p.frame);
  // Ducts
  let rotors = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * D, z = sz * D * 0.92;
    addDuct(g, x, -gh + 0.036, z, R, 0.072, p.frame, p.shell);
    tube(g, [sx * 0.06, -0.005, sz * 0.06], [x, -0.005, z], 0.02, p.frame);
    cyl(g, 0.03, 0.033, 0.05, x, -gh + 0.04, z, p.motor, null, 12);
    rotors.push(addRotor(g, { x, y: -gh + 0.076, z, radius: R * 0.84, blades: 3, color: p.prop, motorColor: p.motor, hubColor: p.accent }));
  }
  // Action camera on top front
  box(g, 0.1, 0.085, 0.09, 0, 0.15, -0.09, p.shell);
  box(g, 0.065, 0.055, 0.02, 0, 0.15, -0.14, p.accent);
  cyl(g, 0.026, 0.026, 0.016, 0, 0.15, -0.153, glassMat(), [Math.PI / 2, 0, 0], 14);
  // Top battery / cushion
  box(g, 0.13, 0.045, 0.21, 0, 0.125, 0.02, p.detail);
  box(g, 0.1, 0.018, 0.17, 0, 0.155, 0.02, p.accent);
  // Antenna
  tube(g, [0.03, 0.1, 0.12], [0.08, 0.23, 0.2], 0.006, p.accent);
  leds(g, [[-D, -gh + 0.075, D * 0.92 + R], [D, -gh + 0.075, -D * 0.92 - R]], p.accent);
  return finish(g, [], { rotors, isDrone: true });
}

function buildFreestyle(p) {
  const g = new THREE.Group();
  const gh = 0.1;
  const R = 0.16; // 5" prop radius
  const D = 0.215;
  // Carbon plates
  box(g, 0.11, 0.012, 0.25, 0, 0.015, 0, p.frame);
  box(g, 0.09, 0.035, 0.13, 0, 0.03, 0.015, p.frame);
  // Arms
  const rotors = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * D, z = sz * D;
    tube(g, [sx * 0.02, 0.01, sz * 0.03], [x, 0.008, z], 0.017, p.frame, 6);
    // Motor
    cyl(g, 0.042, 0.045, 0.05, x, 0.008, z, p.motor, null, 14);
    cyl(g, 0.034, 0.034, 0.018, x, 0.04, z, p.accent, null, 14);
    rotors.push(addRotor(g, { x, y: 0.055, z, radius: R, blades: 3, color: p.prop, motorColor: p.motor, hubColor: p.accent }));
    // Soft mount foot reaches -gh
    tube(g, [sx * 0.075, -0.005, sz * 0.08], [x, -0.008, z], 0.016, p.frame, 8);
    cyl(g, 0.036, 0.042, gh - 0.02, x, -gh + (gh - 0.02) / 2, z, mat('#0b0d11', { roughness: 0.9 }), null, 12);
  }
  // Shell / canopy purple
  sphere(g, 0.075, 0, 0.09, -0.04, p.shell, [1.05, 0.65, 1.85], 16);
  box(g, 0.07, 0.05, 0.06, 0, 0.115, -0.185, p.accent);
  cyl(g, 0.027, 0.027, 0.03, 0, 0.118, -0.215, glassMat(), [Math.PI / 2, 0, 0], 14);
  cyl(g, 0.033, 0.033, 0.018, 0, 0.118, -0.234, mat(p.accent, { roughness: 0.25, metalness: 0.6 }), [Math.PI / 2, 0, 0], 14);
  // Battery strapped underneath / back
  box(g, 0.1, 0.055, 0.21, 0, 0.065, 0.04, p.detail);
  box(g, 0.104, 0.02, 0.05, 0, 0.068, 0.02, p.shell);
  // Antennas
  tube(g, [0.03, 0.05, 0.15], [0.12, 0.18, 0.3], 0.005, p.accent);
  tube(g, [-0.03, 0.05, 0.15], [-0.1, 0.15, 0.33], 0.005, p.detail);
  leds(g, [[D, 0.0, D + 0.05], [-D, 0.0, -D - 0.05]], p.accent);
  return finish(g, [], { rotors, isDrone: true });
}

function buildRacing(p) {
  const g = new THREE.Group();
  const gh = 0.1;
  const R = 0.17; // 5.1" props
  const DX = 0.205, DZ = 0.265; // stretched X
  // Slim carbon body
  box(g, 0.09, 0.014, 0.3, 0, 0.015, 0, p.frame);
  box(g, 0.08, 0.04, 0.14, 0, 0.035, 0.02, p.frame);
  // Red racing canopy
  sphere(g, 0.07, 0, 0.085, -0.05, p.shell, [0.95, 0.65, 2.1], 16);
  box(g, 0.02, 0.015, 0.32, 0, 0.095, -0.04, p.accent);
  // FPV camera tilted up + VTX antenna
  box(g, 0.068, 0.062, 0.075, 0, 0.12, -0.19, p.frame);
  cyl(g, 0.028, 0.028, 0.03, 0, 0.125, -0.226, glassMat(), [Math.PI / 2 - 0.35, 0, 0], 14);
  cyl(g, 0.034, 0.034, 0.014, 0, 0.128, -0.247, mat(p.accent, { roughness: 0.2, metalness: 0.7 }), [Math.PI / 2 - 0.35, 0, 0], 14);
  tube(g, [0.035, 0.06, 0.13], [0.11, 0.24, 0.3], 0.006, p.accent);
  tube(g, [-0.035, 0.06, 0.13], [-0.09, 0.22, 0.31], 0.006, p.detail);
  // Battery
  box(g, 0.105, 0.06, 0.24, 0, 0.06, 0.06, p.detail);
  box(g, 0.11, 0.024, 0.06, 0, 0.062, 0.04, p.shell);
  // Arms + motors
  const rotors = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * DX, z = sz * DZ;
    tube(g, [sx * 0.02, 0.01, sz * 0.035], [x, 0.008, z], 0.019, p.frame, 6);
    // orange arm tips
    tube(g, [sx * DX * 0.72, 0.009, sz * DZ * 0.72], [x, 0.008, z], 0.02, p.motor, 6);
    cyl(g, 0.043, 0.046, 0.054, x, 0.005, z, p.motor, null, 14);
    cyl(g, 0.034, 0.034, 0.02, x, 0.042, z, p.accent, null, 14);
    rotors.push(addRotor(g, { x, y: 0.058, z, radius: R, blades: 2, color: p.prop, motorColor: p.motor, hubColor: p.accent }));
    cyl(g, 0.036, 0.044, gh - 0.02, x, -gh + (gh - 0.02) / 2, z, mat('#0b0d11', { roughness: 0.9 }), null, 12);
    // LED strip on arm
    box(g, 0.05, 0.012, 0.02, sx * DX * 0.55, 0.0, sz * DZ * 0.55, mat(sx * sz > 0 ? '#f43f5e' : '#22d3ee', { emissive: sx * sz > 0 ? '#f43f5e' : '#22d3ee', emissiveIntensity: 1.5 }));
  }
  return finish(g, [], { rotors, isDrone: true });
}

function buildCamera(p) {
  const g = new THREE.Group();
  const gh = 0.16;
  const R = 0.185;
  const D = 0.245;
  // Body shell white/gray
  box(g, 0.23, 0.085, 0.34, 0, 0.02, 0, p.shell);
  sphere(g, 0.12, 0, 0.05, -0.12, p.shell, [0.95, 0.6, 1.15], 14);
  box(g, 0.24, 0.025, 0.2, 0, 0.062, 0.05, p.accent);
  // GPS puck
  cyl(g, 0.055, 0.055, 0.022, 0, 0.09, 0.05, p.detail, null, 16);
  cyl(g, 0.042, 0.042, 0.028, 0, 0.095, 0.05, p.accent, null, 16);
  // Arms + motors
  const rotors = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * D, z = sz * D * 0.95;
    tube(g, [sx * 0.1, 0.03, sz * 0.1], [x, 0.045, z], 0.028, p.frame, 10);
    cyl(g, 0.05, 0.052, 0.055, x, 0.05, z, p.motor, null, 16);
    cyl(g, 0.044, 0.044, 0.022, x, 0.088, z, p.frame, null, 16);
    rotors.push(addRotor(g, { x, y: 0.1, z, radius: R, blades: 2, color: p.prop, motorColor: p.motor, hubColor: p.frame }));
    // Tall landing legs
    tube(g, [x, 0.03, z], [x * 1.12, -gh + 0.025, z * 1.1], 0.022, p.frame, 8);
    sphere(g, 0.035, x * 1.12, -gh + 0.022, z * 1.1, p.frame, [1, 0.65, 1], 10);
    // Arm LEDs
    leds(g, [[sx * D, 0.1, sz * D * 0.95 + 0.05 * sz]], sx * sz > 0 ? '#ef4444' : '#22c55e');
  }
  // Gimbal + camera hanging below front
  tube(g, [0, -0.01, -0.12], [0, -0.065, -0.14], 0.028, p.frame, 10);
  box(g, 0.12, 0.055, 0.08, 0, -0.09, -0.14, p.frame);
  sphere(g, 0.058, 0, -0.1, -0.19, p.motor, [1, 0.95, 0.95], 12);
  cyl(g, 0.038, 0.042, 0.04, 0, -0.1, -0.235, glassMat(), [Math.PI / 2, 0, 0], 16);
  cyl(g, 0.045, 0.045, 0.014, 0, -0.1, -0.255, p.accent, [Math.PI / 2, 0, 0], 16);
  // Side gimbal arms
  tube(g, [-0.08, -0.03, -0.14], [-0.08, -0.1, -0.15], 0.016, p.frame, 8);
  tube(g, [0.08, -0.03, -0.14], [0.08, -0.1, -0.15], 0.016, p.frame, 8);
  // Battery at rear
  box(g, 0.11, 0.05, 0.14, 0, 0.01, 0.17, p.frame);
  return finish(g, [], { rotors, isDrone: true });
}

function buildHex(p) {
  const g = new THREE.Group();
  const gh = 0.2;
  const R = 0.17;
  const ARM = 0.33;
  // Center plates
  cyl(g, 0.16, 0.16, 0.025, 0, 0.05, 0, p.frame, null, 6);
  cyl(g, 0.14, 0.14, 0.022, 0, 0.0, 0, p.frame, null, 6);
  // Orange canopy/shell
  sphere(g, 0.125, 0, 0.09, -0.03, p.shell, [1.05, 0.6, 1.55], 14);
  box(g, 0.11, 0.03, 0.2, 0, 0.12, 0.03, p.accent);
  // Payload box underneath
  box(g, 0.14, 0.085, 0.19, 0, -0.04, 0.04, p.frame);
  box(g, 0.1, 0.02, 0.14, 0, -0.085, 0.04, p.accent);
  // Antennas + GPS
  tube(g, [0.04, 0.08, 0.12], [0.12, 0.2, 0.24], 0.006, p.accent);
  tube(g, [0, 0.1, 0.11], [0, 0.24, 0.15], 0.008, p.frame);
  cyl(g, 0.04, 0.04, 0.02, 0, 0.255, 0.15, p.shell, null, 14);
  const rotors = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = Math.sin(a) * ARM, z = Math.cos(a) * ARM;
    tube(g, [x * 0.25, 0.025, z * 0.25], [x, 0.03, z], 0.026, p.frame, 8);
    cyl(g, 0.05, 0.054, 0.06, x, 0.035, z, p.motor, null, 14);
    cyl(g, 0.038, 0.038, 0.03, x, 0.075, z, i % 2 ? p.shell : p.accent, null, 14);
    rotors.push(addRotor(g, { x, y: 0.095, z, radius: R, blades: 2, color: p.prop, motorColor: p.motor, hubColor: i % 2 ? p.shell : p.accent }));
    if (i % 2 === 0) {
      // 3 landing skid legs (every other arm)
      tube(g, [x, 0.0, z], [x * 1.05, -gh + 0.03, z * 1.05], 0.022, p.frame, 8);
      tube(g, [x * 0.9, -gh + 0.03, z * 0.9], [x * 0.65, -gh + 0.03, z * 0.65], 0.024, mat('#0b0d11', { roughness: 0.9 }), 8);
      sphere(g, 0.04, x * 1.05, -gh + 0.028, z * 1.05, p.frame, [1, 0.65, 1], 10);
    }
    leds(g, [[x, 0.08, z + 0.05]], i < 3 ? '#22d3ee' : '#f97316');
  }
  return finish(g, [], { rotors, isDrone: true });
}

function buildOcto(p) {
  const g = new THREE.Group();
  const gh = 0.27;
  const R = 0.175;
  const ARM = 0.415;
  // Heavy center hub with white shell
  cyl(g, 0.21, 0.21, 0.04, 0, 0.07, 0, p.frame, null, 8);
  cyl(g, 0.17, 0.19, 0.07, 0, 0.02, 0, p.frame, null, 8);
  sphere(g, 0.17, 0, 0.115, -0.02, p.shell, [1.0, 0.5, 1.35], 16);
  box(g, 0.16, 0.032, 0.28, 0, 0.165, 0.02, p.accent);
  // Twin batteries on sides
  for (const s of [-1, 1]) {
    box(g, 0.075, 0.07, 0.28, s * 0.16, -0.01, 0.05, p.frame);
    box(g, 0.08, 0.025, 0.2, s * 0.16, 0.028, 0.05, p.detail);
  }
  // Cinematic gimbal under front
  tube(g, [0, -0.015, -0.14], [0, -0.12, -0.16], 0.035, p.frame, 10);
  box(g, 0.14, 0.06, 0.1, 0, -0.145, -0.16, p.frame);
  sphere(g, 0.068, 0, -0.16, -0.22, p.motor, [1, 0.95, 0.95], 12);
  cyl(g, 0.044, 0.048, 0.045, 0, -0.16, -0.27, glassMat(), [Math.PI / 2, 0, 0], 16);
  cyl(g, 0.052, 0.052, 0.016, 0, -0.16, -0.295, p.detail, [Math.PI / 2, 0, 0], 16);
  for (const s of [-1, 1]) tube(g, [s * 0.1, -0.005, -0.16], [s * 0.1, -0.16, -0.17], 0.018, p.detail, 8);
  // Antennas / GPS
  tube(g, [0, 0.13, 0.12], [0, 0.32, 0.18], 0.01, p.frame);
  cyl(g, 0.055, 0.055, 0.022, 0, 0.335, 0.18, p.shell, null, 16);
  tube(g, [0.06, 0.12, 0.14], [0.17, 0.27, 0.3], 0.007, p.accent);
  tube(g, [-0.06, 0.12, 0.14], [-0.16, 0.25, 0.3], 0.007, p.frame);
  const rotors = [];
  const legs = 4;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.sin(a) * ARM, z = Math.cos(a) * ARM;
    // Alternating arm colours (dark carbon with cyan stripe)
    tube(g, [Math.sin(a) * 0.13, 0.05, Math.cos(a) * 0.13], [x, 0.055, z], 0.03, i % 2 ? p.frame : '#1e3a4a', 8);
    if (i % 2) tube(g, [Math.sin(a) * 0.25, 0.075, Math.cos(a) * 0.25], [x, 0.075, z], 0.012, p.accent, 6);
    cyl(g, 0.052, 0.056, 0.06, x, 0.06, z, p.motor, null, 14);
    cyl(g, 0.042, 0.042, 0.028, x, 0.098, z, i % 2 ? p.accent : p.detail, null, 14);
    rotors.push(addRotor(g, { x, y: 0.12, z, radius: R, blades: 2, color: p.prop, motorColor: p.motor, hubColor: i % 2 ? p.accent : p.detail }));
    leds(g, [[x, 0.105, z + 0.045]], i % 2 ? '#f97316' : '#22d3ee');
  }
  // 4 tall landing legs between arms (diagonals)
  for (let i = 0; i < legs; i++) {
    const a = (i / legs) * Math.PI * 2 + Math.PI / 4;
    const x = Math.sin(a) * 0.33, z = Math.cos(a) * 0.33;
    tube(g, [x * 0.55, 0.0, z * 0.55], [x, -gh + 0.035, z], 0.028, p.frame, 8);
    tube(g, [x * 1.16, -gh + 0.035, z * 1.16], [x * 0.62, -gh + 0.035, z * 0.62], 0.03, mat('#0b0d11', { roughness: 0.9 }), 8);
    sphere(g, 0.05, x, -gh + 0.034, z, p.frame, [1, 0.68, 1], 10);
  }
  return finish(g, [], { rotors, isDrone: true });
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

const BUILDERS = {
  trainer: buildTrainer,
  sport: buildSport,
  glider: buildGlider,
  warbird: buildWarbird,
  biplane: buildBiplane,
  bush: buildBush,
  jet: buildJet,
  wing: buildWing,
  vulture: buildVulture,
  whoop: buildWhoop,
  cinewhoop: buildCinewhoop,
  freestyle: buildFreestyle,
  racing: buildRacing,
  camera: buildCamera,
  hex: buildHex,
  octo: buildOcto,
};

export function buildAircraftModel(def) {
  const kind = def.model?.kind || 'trainer';
  const builder = BUILDERS[kind] || buildTrainer;
  const g = builder(def.model.palette);
  g.name = `aircraft-${def.id}`;
  g.userData.aircraftId = def.id;
  const dyn = {
    type: (def.physics.kind || def.type) === 'quad' ? 'quad' : 'plane',
    rotors: g.userData.rotors || [],
    spinners: g.userData.spinners || [],
    tiltGroups: g.userData.tiltGroups || [],
  };
  g.userData.dyn = dyn;
  return g;
}

/** Returns a centered, normalised preview copy info (scale + offset) using a bounding box. */
export function computePreviewTransform(group, targetSize = 3.2) {
  group.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(group);
  const size = b.getSize(new THREE.Vector3());
  const center = b.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  return {
    scale: targetSize / maxDim,
    center,
    minY: b.min.y,
    maxY: b.max.y,
  };
}

/** Placeholder physics-style spinner for aircraft without visible props. */
export function getModelDims(def) {
  return {
    span: def.model.span,
    chaseDist: def.model.chaseDist,
    fpvCam: def.model.fpvCam,
  };
}

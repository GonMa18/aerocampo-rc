import * as THREE from 'three';
import { clamp, lerp, smoothstep, fbm2, valueNoise2, mulberry32, DEG } from '../utils/math.js';
import {
  makeRunwayTexture, makeGrassTexture, makeAsphaltTexture, makeConcreteTexture, makePadTexture,
  makeSignTexture, makeGateSign, makeMarkerTexture, makeContainerTexture, makeGlassTexture, makeDisplayTexture,
} from './textures.js';

export const WATER_Y = 1.5;
const LAKE = { x: -1500, z: -780, rx: 300, rz: 210, waterLd: 0.975 };
const SUN_DIR = new THREE.Vector3(0.42, 0.62, 0.46).normalize();
const AIRFIELD_CENTER = new THREE.Vector3(30, 0, 20);

export function terrainHeightAt(x, z) {
  const r = Math.hypot(x + 60, z + 10);
  let h = 0;
  const hills = smoothstep(1150, 1900, r);
  if (hills > 0) {
    h += hills * (fbm2(x * 0.0016 + 11.3, z * 0.0016 + 7.7, 4) * 46 + 10);
  }
  const m = smoothstep(1850, 3100, r);
  if (m > 0) {
    const n = fbm2(x * 0.0011 + 31.7, z * 0.0011 + 12.1, 4);
    const ridge = 1 - Math.abs(n * 2 - 1);
    h += m * m * (70 + ridge * ridge * 300 + fbm2(x * 0.004, z * 0.004, 2) * 35);
  }
  const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  if (ld < 1.35) {
    const lm = 1 - smoothstep(0.9, 1.28, ld);
    h = lerp(h, -3.4, lm);
  }
  return h;
}

export function isWaterAt(x, z) {
  return Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < LAKE.waterLd;
}

function inRunway(x, z) { return x >= -15 && x <= 15 && z >= -270 && z <= 270; }
function inTaxiway(x, z) {
  if (x >= 21 && x <= 31 && z >= -238 && z <= 238) return true;
  if (z >= -6 && z <= 6 && x >= 15 && x <= 21) return true;
  for (const cz of [70, 140, 210, -70, -140, -210]) {
    if (z >= cz - 4 && z <= cz + 4 && x >= 15 && x <= 21) return true;
  }
  return false;
}
function inApron(x, z) { return x >= 38 && x <= 112 && z >= 108 && z <= 236; }
function inDronePad(x, z) { return x >= 48 && x <= 112 && z >= -152 && z <= -48; }
function inFpvPad(x, z) { return x >= -128 && x <= -112 && z >= -26 && z <= -10; }
function inParking(x, z) { return x >= 100 && x <= 118 && z >= 64 && z <= 100; }
function inGrassMaster(x, z) { return Math.abs(x) <= 550 && Math.abs(z - 10) <= 550; }

export function groundInfoAt(x, z) {
  if (inRunway(x, z)) return { y: 0.07, paved: true, water: false };
  if (inTaxiway(x, z)) return { y: 0.06, paved: true, water: false };
  if (inApron(x, z)) return { y: 0.065, paved: true, water: false };
  if (inDronePad(x, z)) return { y: 0.062, paved: true, water: false };
  if (inFpvPad(x, z)) return { y: 0.06, paved: true, water: false };
  if (inParking(x, z)) return { y: 0.055, paved: true, water: false };
  if (isWaterAt(x, z)) return { y: WATER_Y, paved: false, water: true };
  if (inGrassMaster(x, z)) return { y: 0.02, paved: false, water: false };
  return { y: terrainHeightAt(x, z), paved: false, water: false };
}

/* ------------------------------------------------------------------ */

function canvasPlane(w, h, tex, opts = {}) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    opts.basic
      ? new THREE.MeshBasicMaterial({ map: tex, transparent: !!opts.transparent, side: opts.double ? THREE.DoubleSide : THREE.FrontSide })
      : new THREE.MeshStandardMaterial({ map: tex, roughness: opts.roughness ?? 0.85, metalness: opts.metalness ?? 0.0, side: opts.double ? THREE.DoubleSide : THREE.FrontSide })
  );
  m.receiveShadow = opts.receive !== false;
  return m;
}

function flatPlane(w, d, material, x, y, z, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = opts.rotZ || 0;
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

function stdMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.75,
    metalness: opts.metalness ?? 0.05,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    side: opts.double ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function bx(parent, w, h, d, x, y, z, mat, rot = null) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cy(parent, rt, rb, h, x, y, z, mat, rot = null, seg = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addRect(list, minX, maxX, minZ, maxZ, minY, maxY) {
  list.push({ minX, maxX, minZ, maxZ, minY, maxY });
}

/* ------------------------------------------------------------------ */

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.obstacles = []; // airplane collision AABBs
    this.walkColliders = []; // player AABBs
    this.gates = [];
    this.groundInfoAt = groundInfoAt;
    this.bounds = { xMin: -1750, xMax: 1400, zMin: -1620, zMax: 1350 };
    this.stations = [
      { id: 'pilots', label: 'Puesto de pilotos', x: 43, z: 6 },
      { id: 'threshold', label: 'Umbral 36', x: 22, z: 252 },
      { id: 'fpv', label: 'Circuito FPV', x: -52, z: 32 },
      { id: 'hangar', label: 'Hangar y plataforma', x: 112, z: 128 },
      { id: 'lake', label: 'Mirador del lago', x: -260, z: -250 },
    ];
    this.time = 0;
    this._focus = new THREE.Vector3();
    this._snapTarget = new THREE.Vector3();
    // Base ortonormal de la luz para alinear la rejilla de la sombra al texel
    this._sunRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
    this._sunUp = new THREE.Vector3().crossVectors(SUN_DIR, this._sunRight).normalize();
    this._buildSkyAndLights();
    this._buildTerrain();
    this._buildAirfield();
    this._buildBuildings();
    this._buildProps();
    this._buildFpvCourse();
    this._buildVegetation();
    this._buildClouds();
    this._maximizeTextureAnisotropy();
  }

  /** Usa la anisotropía máxima de la GPU en todas las texturas del mundo
   *  (suelo, pista, césped...) para que no se vean borrosas en ángulos rasantes. */
  _maximizeTextureAnisotropy() {
    const maxAniso = Math.max(1, this.renderer?.capabilities?.getMaxAnisotropy?.() || 8);
    const seen = new Set();
    this.scene.traverse((obj) => {
      const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      for (const mat of mats) {
        const maps = [mat.map, mat.alphaMap, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap];
        for (const tex of maps) {
          if (!tex || seen.has(tex)) continue;
          seen.add(tex);
          if ((tex.anisotropy || 1) < maxAniso) {
            tex.anisotropy = maxAniso;
            tex.needsUpdate = true;
          }
        }
      }
    });
  }

  getGround = (x, z) => groundInfoAt(x, z);

  obstacleAt = (pos) => {
    for (const o of this.obstacles) {
      if (pos.x > o.minX && pos.x < o.maxX && pos.z > o.minZ && pos.z < o.maxZ && pos.y > (o.minY ?? 0) && pos.y < o.maxY) return true;
    }
    return false;
  };

  /* ---------------------------- Sky ------------------------------- */

  _buildSkyAndLights() {
    const scene = this.scene;
    scene.fog = new THREE.Fog(0xc3ddf3, 1700, 7000);
    this.hemi = new THREE.HemisphereLight(0xdcecff, 0x74805b, 1.05);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const sc = this.sun.shadow.camera;
    sc.left = -125; sc.right = 125; sc.top = 125; sc.bottom = -125; sc.near = 20; sc.far = 760;
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun);
    scene.add(this.sun.target);

    const skyGeo = new THREE.SphereGeometry(9000, 32, 18);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#2f74cf') },
        horizonColor: { value: new THREE.Color('#d7ebff') },
        sunDir: { value: SUN_DIR.clone() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.55));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          col += vec3(1.0, 0.92, 0.75) * (pow(s, 900.0) * 3.0 + pow(s, 20.0) * 0.22 + pow(s, 4.0) * 0.08);
          if (d.y < 0.0) col = mix(horizonColor * 0.86, horizonColor, clamp(1.0 + d.y * 5.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);
  }

  /* --------------------------- Terrain ---------------------------- */

  _buildTerrain() {
    const size = 8200, seg = 220;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const fieldPalette = ['#8fae4e', '#a9bd5c', '#c9b35b', '#7d9c47', '#b28f5c', '#6d9440', '#d1c06a', '#95a84a', '#819a4d'];
    const fcol = fieldPalette.map((h) => new THREE.Color(h));
    const hillCol = new THREE.Color('#5a8645');
    const hillCol2 = new THREE.Color('#44703c');
    const rockCol = new THREE.Color('#8b8578');
    const snowCol = new THREE.Color('#eef2f6');
    const bedCol = new THREE.Color('#6b6a55');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeightAt(x, z);
      pos.setY(i, h);
      const r = Math.hypot(x + 60, z + 10);
      const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
      const n = valueNoise2(x * 0.012, z * 0.012);
      if (r < 1260) {
        const cx = Math.floor((x + 3000) / 165);
        const cz = Math.floor((z + 3000) / 118);
        const hash = ((cx * 73856093) ^ (cz * 19349663)) >>> 0;
        let base;
        if (Math.abs(x - 20) < 310 && Math.abs(z - 10) < 360) {
          base = new THREE.Color('#7da64f').multiplyScalar(0.92 + n * 0.16);
        } else {
          base = fcol[hash % fcol.length].clone().multiplyScalar(0.9 + n * 0.18);
          if (hash % 3 === 0) base.lerp(new THREE.Color('#778f3f'), 0.3);
        }
        c.copy(base);
      } else if (r < 1850) {
        c.copy(hillCol).lerp(hillCol2, n);
      } else {
        c.copy(hillCol2).lerp(rockCol, smoothstep(90, 200, h));
        if (h > 205) c.lerp(snowCol, smoothstep(205, 290, h));
        c.multiplyScalar(0.9 + n * 0.2);
      }
      if (ld < 1.15) c.lerp(bedCol, smoothstep(1.15, 0.92, ld) * 0.85);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // Lake water
    const wgeo = new THREE.CircleGeometry(1, 64);
    const wmat = new THREE.MeshStandardMaterial({ color: '#2f7fa8', roughness: 0.16, metalness: 0.35, transparent: true, opacity: 0.9 });
    const water = new THREE.Mesh(wgeo, wmat);
    water.rotation.x = -Math.PI / 2;
    water.scale.set(LAKE.rx * 1.0, LAKE.rz * 1.0, 1);
    water.position.set(LAKE.x, WATER_Y, LAKE.z);
    water.receiveShadow = true;
    this.scene.add(water);
    this.water = water;
    // lighter shore ring
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.955, 1.0, 64), new THREE.MeshBasicMaterial({ color: '#a7d4e8', transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.scale.set(LAKE.rx, LAKE.rz, 1);
    ring.position.set(LAKE.x, WATER_Y + 0.03, LAKE.z);
    this.scene.add(ring);
  }

  /* -------------------------- Airfield ---------------------------- */

  _buildAirfield() {
    const s = this.scene;
    // Grass master plane
    const grassTex = makeGrassTexture();
    const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, metalness: 0 });
    const grass = flatPlane(1100, 1100, grassMat, 0, 0.02, 10);
    s.add(grass);

    // Runway
    const runwayTex = makeRunwayTexture();
    const runwayMat = new THREE.MeshStandardMaterial({ map: runwayTex, roughness: 0.88, metalness: 0.02 });
    const runway = flatPlane(30, 540, runwayMat, 0, 0.07, 0);
    s.add(runway);
    // runway shoulders slightly darker
    const shoulderMat = new THREE.MeshStandardMaterial({ color: '#8e9a7e', roughness: 1, transparent: true, opacity: 0.55 });
    s.add(flatPlane(3.2, 552, shoulderMat, -16.4, 0.035, 0));
    s.add(flatPlane(3.2, 552, shoulderMat, 16.4, 0.035, 0));
    // runway end safety strips (paved-looking overrun)
    s.add(flatPlane(30, 22, shoulderMat, 0, 0.036, 282));
    s.add(flatPlane(30, 22, shoulderMat, 0, 0.036, -282));

    // Taxiway
    const taxiTex = makeAsphaltTexture();
    const taxiMat = new THREE.MeshStandardMaterial({ map: taxiTex, roughness: 0.9 });
    s.add(flatPlane(10, 476, taxiMat, 26, 0.06, 0));
    for (const cz of [70, 140, 210, -70, -140, -210]) {
      const conn = flatPlane(10, 8, new THREE.MeshStandardMaterial({ color: '#4b4f56', roughness: 0.9 }), 20, 0.058, cz);
      s.add(conn);
    }
    s.add(flatPlane(8, 10, new THREE.MeshStandardMaterial({ color: '#4b4f56', roughness: 0.9 }), 20, 0.059, 0));

    // Apron
    const concreteTex = makeConcreteTexture();
    concreteTex.wrapS = concreteTex.wrapT = THREE.RepeatWrapping;
    concreteTex.repeat.set(2.4, 4);
    const apronMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.92 });
    s.add(flatPlane(74, 128, apronMat, 75, 0.065, 172));
    // apron edge safety line (orange/yellow)
    s.add(flatPlane(0.35, 126, new THREE.MeshBasicMaterial({ color: '#f2c230' }), 38.6, 0.068, 172));
    // Apron connectors to taxiway at z=140, 210? gap x 31..38 grass. Add short links
    for (const cz of [140, 200]) s.add(flatPlane(8, 9, new THREE.MeshStandardMaterial({ color: '#555a62', roughness: 0.9 }), 34.5, 0.062, cz));

    // Drone pad
    const padTex = makePadTexture('drone');
    s.add(flatPlane(64, 104, new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.9 }), 80, 0.062, -100));
    // landing H border curbs
    for (const sx of [-1, 1]) s.add(flatPlane(0.4, 102, new THREE.MeshBasicMaterial({ color: '#f59e0b' }), 80 + sx * 31, 0.064, -100));

    // FPV pad
    const fpvPadTex = makePadTexture('fpv');
    s.add(flatPlane(16, 16, new THREE.MeshStandardMaterial({ map: fpvPadTex, roughness: 0.9 }), -120, 0.06, -18));

    // Parking lot
    const parkTex = makeAsphaltTexture();
    parkTex.wrapS = parkTex.wrapT = THREE.RepeatWrapping;
    parkTex.repeat.set(2, 4);
    s.add(flatPlane(18, 36, new THREE.MeshStandardMaterial({ map: parkTex, roughness: 0.92 }), 109, 0.055, 82));
    // parking bay lines
    const lineMat = new THREE.MeshBasicMaterial({ color: '#e8edf2' });
    for (let i = 0; i < 7; i++) {
      s.add(flatPlane(4.4, 0.14, lineMat, 107, 0.058, 68 + i * 4.6));
      s.add(flatPlane(4.4, 0.14, lineMat, 111.6, 0.058, 68 + i * 4.6));
    }

    // Windsock + flags animated refs
    this._buildWindsock();
    this._buildRunwayLights();
  }

  _buildRunwayLights() {
    const geoS = new THREE.SphereGeometry(0.13, 8, 6);
    const add = (positions, color, y = 0.24) => {
      const mat = new THREE.MeshBasicMaterial({ color });
      const inst = new THREE.InstancedMesh(geoS, mat, positions.length);
      const d = new THREE.Object3D();
      positions.forEach(([x, z], i) => {
        d.position.set(x, y, z);
        d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    };
    const white = [];
    for (let z = -255; z <= 255; z += 30) { white.push([-16.1, z], [16.1, z]); }
    add(white, '#fff7d6');
    const green = [];
    const red = [];
    for (let i = 0; i <= 10; i++) {
      const x = -15 + i * 3;
      green.push([x, 272.5]);
      red.push([x, -272.5]);
    }
    add(green, '#34d399', 0.2);
    add(red, '#f87171', 0.2);
    const blue = [];
    for (let z = -230; z <= 230; z += 26) blue.push([32.2, z]);
    add(blue, '#60a5fa', 0.2);
    // Threshold light posts
    const postMat = new THREE.MeshStandardMaterial({ color: '#9aa3ad', roughness: 0.6 });
    for (const z of [272.5, -272.5]) {
      const p = bx(this.scene, 0.9, 0.12, 0.12, 0, 0.12, z, postMat);
      p.castShadow = false;
    }
    // Distance remaining markers every 50 m (east side)
    for (let i = 1; i <= 5; i++) {
      for (const side of [-1, 1]) {
        const z = side * (270 - i * 50);
        const label = String(i * 50);
        const tex = makeMarkerTexture(label);
        const board = canvasPlane(1.5, 1.5, tex, { roughness: 0.7 });
        board.position.set(19.4, 1.15, z);
        board.rotation.y = -Math.PI / 2;
        board.castShadow = false;
        this.scene.add(board);
        const back = canvasPlane(1.5, 1.5, tex, { roughness: 0.7 });
        back.position.set(19.42, 1.15, z);
        back.rotation.y = Math.PI / 2;
        this.scene.add(back);
        bx(this.scene, 0.1, 0.55, 0.1, 19.45, 0.3, z, postMat).castShadow = false;
      }
    }
  }

  _buildWindsock() {
    const x = 44, z = 100;
    const poleMat = stdMat('#e5e7eb', { metalness: 0.4, roughness: 0.4 });
    const base = cy(this.scene, 0.35, 0.45, 0.25, x, 0.14, z, stdMat('#334155'));
    base.receiveShadow = true;
    cy(this.scene, 0.055, 0.075, 6.4, x, 3.25, z, poleMat);
    cy(this.scene, 0.09, 0.09, 0.14, x, 6.5, z, stdMat('#f97316'));
    const pivot = new THREE.Group();
    pivot.position.set(x, 6.45, z);
    const tilt = new THREE.Group();
    pivot.add(tilt);
    const cols = ['#f97316', '#f8fafc', '#f97316', '#f8fafc'];
    const radii = [[0.16, 0.42], [0.12, 0.16], [0.085, 0.12], [0.045, 0.085]];
    let cursor = 0.15;
    cols.forEach((col, i) => {
      const len = 0.62;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(radii[i][0], radii[i][1], len, 12, 1, true), stdMat(col, { double: true, roughness: 0.8 }));
      seg.rotation.z = -Math.PI / 2;
      seg.position.x = cursor + len / 2;
      seg.castShadow = true;
      tilt.add(seg);
      cursor += len;
    });
    this.scene.add(pivot);
    this.windsock = { pivot, tilt };
    // painted circle on ground
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.9, 32), new THREE.MeshBasicMaterial({ color: '#f97316', side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.035, z);
    this.scene.add(ring);
    // Flag poles near clubhouse / apron
    this.flags = [];
    const flagData = [
      [64, 98, '#22d3ee'], [64, 104, '#f97316'], [122, 106, '#f43f5e'],
    ];
    for (const [fx, fz, color] of flagData) {
      cy(this.scene, 0.04, 0.06, 5.6, fx, 2.8, fz, poleMat);
      const g = new THREE.Group();
      g.position.set(fx, 5.2, fz);
      const clothShape = new THREE.PlaneGeometry(1.9, 1.1, 6, 1);
      const cloth = new THREE.Mesh(clothShape, stdMat(color, { double: true, roughness: 0.8 }));
      cloth.position.x = 0.95;
      cloth.castShadow = true;
      g.add(cloth);
      this.scene.add(g);
      this.flags.push({ group: g, cloth, base: cloth.geometry.attributes.position.array.slice() });
    }
  }

  /* -------------------------- Buildings --------------------------- */

  _buildBuildings() {
    this._buildHangar();
    this._buildClubhouse();
    this._buildTower();
    this._buildContainers();
    this._buildCars();
    this._buildFence();
  }

  _buildHangar() {
    const s = this.scene;
    const cx = 88, cz = 168;
    const floorMat = new THREE.MeshStandardMaterial({ color: '#8b9299', roughness: 0.9 });
    s.add(flatPlane(26, 36, floorMat, cx, 0.075, cz));
    const wallMat = stdMat('#e7ebef', { roughness: 0.8 });
    const tealMat = stdMat('#0f766e', { roughness: 0.55, metalness: 0.25 });
    const darkMat = stdMat('#334155', { roughness: 0.7 });
    // Side walls & back (interior visible from west)
    bx(s, 0.5, 6.3, 36, 101, 3.22, cz, wallMat);
    bx(s, 26, 6.3, 0.5, cx, 3.22, 150, wallMat);
    bx(s, 26, 6.3, 0.5, cx, 3.22, 186, wallMat);
    // Teal stripe inside/outside walls
    bx(s, 0.08, 0.75, 36.2, 74.72, 4.4, cz, tealMat);
    bx(s, 26.2, 0.75, 0.08, cx, 4.4, 149.72, tealMat);
    bx(s, 26.2, 0.75, 0.08, cx, 4.4, 186.28, tealMat);
    bx(s, 0.1, 0.75, 36.2, 101.28, 4.4, cz, tealMat);
    // Front portal frame
    bx(s, 0.8, 6.6, 0.9, 75.1, 3.3, 150.3, darkMat);
    bx(s, 0.8, 6.6, 0.9, 75.1, 3.3, 185.7, darkMat);
    bx(s, 0.7, 0.7, 36.2, 75.1, 6.55, cz, darkMat);
    // Roof barrel arch
    const shape = new THREE.Shape();
    shape.moveTo(-13, 0);
    shape.absarc(0, 0, 13, Math.PI, 0, true);
    shape.lineTo(-13, 0);
    const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: 36.4, bevelEnabled: false, curveSegments: 24 });
    roofGeo.translate(0, 0, -18.2);
    const roofMat = stdMat('#14606b', { roughness: 0.5, metalness: 0.35, double: true });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(cx, 6.25, cz);
    roof.scale.set(1, 0.32, 1);
    roof.castShadow = true;
    roof.receiveShadow = true;
    s.add(roof);
    // Roof ribs
    for (let i = -3; i <= 3; i++) {
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(13.05, 0.12, 6, 28, Math.PI),
        stdMat('#0d4f59', { roughness: 0.5, metalness: 0.4 })
      );
      rib.position.set(cx, 6.3, cz + i * 5.5);
      rib.scale.set(1, 0.32, 1);
      rib.castShadow = true;
      s.add(rib);
    }
    // Attic triangle fill at both ends
    const triShape = new THREE.Shape();
    triShape.moveTo(-13, 0); triShape.lineTo(13, 0); triShape.lineTo(0, 4.16); triShape.lineTo(-13, 0);
    const triGeo = new THREE.ShapeGeometry(triShape);
    for (const zz of [150.08, 185.92]) {
      const tri = new THREE.Mesh(triGeo, stdMat('#dfe5ea', { double: true, roughness: 0.85 }));
      tri.position.set(cx, 6.28, zz);
      s.add(tri);
    }
    // Sign HANGAR 01
    const signTex = makeSignTexture('HANGAR 01', { bg: '#0d2a3d', fg: '#e8fbff', accent: '#22d3ee', sub: 'AEROCAMPO RC · TALLER' });
    const sign = canvasPlane(15, 3.4, signTex, { roughness: 0.6 });
    sign.position.set(74.55, 8.6, cz);
    sign.rotation.y = -Math.PI / 2;
    s.add(sign);
    bx(s, 0.16, 3.7, 15.4, 74.68, 8.6, cz, darkMat);
    // Interior: workbench, shelves, crates, plane on bench
    const woodMat = stdMat('#a9744a', { roughness: 0.8 });
    bx(s, 1.2, 0.12, 12, 99.2, 0.95, 166, woodMat);
    bx(s, 0.3, 0.9, 0.3, 99.2, 0.5, 162, darkMat);
    bx(s, 0.3, 0.9, 0.3, 99.2, 0.5, 170, darkMat);
    // Shelf on back wall
    for (let k = 0; k < 3; k++) bx(s, 0.55, 0.1, 9, 100.2, 1.6 + k * 1.25, 179, woodMat);
    const crateCols = ['#f59e0b', '#0ea5e9', '#e11d48', '#22c55e'];
    const rng = mulberry32(12);
    for (let i = 0; i < 9; i++) {
      const w = 0.8 + rng() * 0.6, h = 0.5 + rng() * 0.5;
      bx(s, 0.7, h, w, 95.5 + rng() * 3, h / 2 + 0.08, 153.5 + rng() * 5, stdMat(crateCols[i % 4], { roughness: 0.8 }));
    }
    for (let i = 0; i < 12; i++) {
      bx(s, 0.4, 0.38, 0.55 + rng() * 0.3, 100.1, 1.84 + (i % 3) * 1.25, 175 + (i % 6) * 1.1, stdMat(crateCols[(i * 3) % 4], { roughness: 0.8 }));
    }
    // Small yellow tug / tool chest
    bx(s, 0.8, 1.0, 1.7, 98.7, 0.6, 154.5, stdMat('#facc15', { roughness: 0.5, metalness: 0.3 }));
    bx(s, 0.84, 0.08, 1.0, 98.7, 1.12, 154.5, darkMat);
    // Registration letters on roof fascia
    bx(s, 0.2, 0.3, 36.5, 74.95, 6.2, cz, stdMat('#fb923c', { roughness: 0.5 }));
    // Interior warm light (subtle)
    const pl = new THREE.PointLight(0xffd9a0, 40, 26, 2);
    pl.position.set(88, 5.4, 168);
    s.add(pl);
    // Colliders
    addRect(this.obstacles, 74.2, 101.8, 149.4, 186.6, 0, 11.2);
    // Walk colliders: walls (open west)
    addRect(this.walkColliders, 100.7, 101.35, 149.8, 186.2, 0, 7);
    addRect(this.walkColliders, 74.8, 101.3, 149.7, 150.35, 0, 7);
    addRect(this.walkColliders, 74.8, 101.3, 185.65, 186.3, 0, 7);
    // interior props
    addRect(this.walkColliders, 98.4, 100.6, 152.5, 172.5, 0, 2);
    addRect(this.walkColliders, 94.8, 100.5, 153, 159, 0, 2);
  }

  _buildClubhouse() {
    const s = this.scene;
    const cx = 86, cz = 82;
    const cream = stdMat('#efe6d4', { roughness: 0.85 });
    const wood = stdMat('#8b5a36', { roughness: 0.8 });
    const darkRoof = stdMat('#24313d', { roughness: 0.65, metalness: 0.2 });
    // Main body
    bx(s, 26, 6.1, 18, cx, 3.12, cz, cream);
    // Base plinth
    bx(s, 26.4, 0.7, 18.4, cx, 0.38, cz, stdMat('#6b7280', { roughness: 0.85 }));
    // Wood roof band + overhanging slab
    bx(s, 27.6, 0.5, 19.6, cx, 6.35, cz, darkRoof);
    bx(s, 26.4, 0.5, 18.4, cx, 6.0, cz, wood);
    // West glass facade
    const glassTex = makeGlassTexture();
    const glassMat = new THREE.MeshStandardMaterial({ map: glassTex, roughness: 0.15, metalness: 0.35 });
    const win = canvasPlane(18, 3.6, glassTex, { roughness: 0.2, metalness: 0.25 });
    win.material = glassMat;
    win.position.set(72.84, 2.85, cz);
    win.rotation.y = -Math.PI / 2;
    s.add(win);
    // East glass band
    const winE = canvasPlane(20, 2.6, glassTex, { glassMat });
    winE.material = glassMat;
    winE.position.set(99.16, 3.2, cz);
    winE.rotation.y = Math.PI / 2;
    s.add(winE);
    // Wood pergola / veranda on west
    const deckMat = stdMat('#9b6b43', { roughness: 0.85 });
    bx(s, 5.4, 0.26, 17, 70.2, 0.3, cz, deckMat);
    bx(s, 5.6, 0.2, 17.2, 70.2, 4.25, cz, wood);
    for (const sz of [-7.8, -2.6, 2.6, 7.8]) {
      bx(s, 0.2, 4.0, 0.2, 67.7, 2.25, cz + sz, wood);
      addRect(this.walkColliders, 67.55, 67.85, cz + sz - 0.15, cz + sz + 0.15, 0, 4);
    }
    // Pergola slats
    for (let i = -7; i <= 7; i++) bx(s, 5.6, 0.1, 0.16, 70.2, 4.4, cz + i * 1.15, darkRoof);
    // Window trim bars on west
    for (const gz of [74.2, 79.0, 85.0, 89.8]) bx(s, 0.25, 4.25, 0.28, 72.72, 2.9, gz, wood);
    // Roof sign
    const signTex = makeSignTexture('CLUB AEROCAMPO', { bg: '#132a3a', fg: '#fff7e8', accent: '#fb923c', sub: 'CAFÉ · PILOTOS · HANGAR' });
    const sign = canvasPlane(14.5, 3.6, signTex, { roughness: 0.6 });
    sign.position.set(72.55, 8.55, cz);
    sign.rotation.y = -Math.PI / 2;
    s.add(sign);
    bx(s, 0.22, 3.8, 14.8, 72.72, 8.55, cz, darkRoof);
    // support posts for sign
    bx(s, 0.14, 1.0, 0.14, 72.78, 6.85, cz - 5.5, darkRoof);
    bx(s, 0.14, 1.0, 0.14, 72.78, 6.85, cz + 5.5, darkRoof);
    // Side vertical sign "CAFÉ"
    const cafeTex = makeSignTexture('CAFÉ', { bg: '#7c2d12', fg: '#fff7ed', accent: '#fdba74', w: 384, h: 256 });
    const cafe = canvasPlane(2.6, 1.7, cafeTex, { roughness: 0.7 });
    cafe.position.set(72.76, 5.3, 74.6);
    cafe.rotation.y = -Math.PI / 2;
    s.add(cafe);
    // Display board near entrance
    const dispTex = makeDisplayTexture();
    const disp = canvasPlane(4.4, 2.2, dispTex, { roughness: 0.4, metalness: 0.1 });
    disp.position.set(70.3, 1.55, 90.7);
    disp.rotation.y = 0.4;
    s.add(disp);
    bx(s, 0.18, 2.4, 0.18, 70.9, 1.25, 91.3, darkRoof, null);
    // Outdoor terrace tables + umbrellas
    const rng = mulberry32(33);
    this._umbrellas = [];
    const umbCols = ['#fb923c', '#f8fafc', '#22d3ee'];
    [[62.5, 76.5, 0], [62.5, 84.5, 1], [62.5, 91.2, 2]].forEach(([tx, tz, ci], idx) => {
      cy(s, 0.62, 0.62, 0.06, tx, 0.8, tz, stdMat('#f5f1e8', { roughness: 0.6 }), null, 16);
      cy(s, 0.045, 0.08, 0.78, tx, 0.42, tz, stdMat('#4b5563', { roughness: 0.5, metalness: 0.4 }), null, 10);
      cy(s, 0.3, 0.36, 0.05, tx, 0.05, tz, stdMat('#4b5563'));
      for (const a of [0.4, 2.5, 4.6]) {
        const chX = tx + Math.cos(a + idx) * 1.1, chZ = tz + Math.sin(a + idx) * 1.1;
        bx(s, 0.45, 0.07, 0.45, chX, 0.52, chZ, stdMat('#d6b98c', { roughness: 0.8 }));
        bx(s, 0.45, 0.55, 0.07, chX, 0.8, chZ + (Math.sin(a + idx) > 0 ? 0.2 : -0.2), stdMat('#d6b98c', { roughness: 0.8 }));
        bx(s, 0.35, 0.5, 0.35, chX, 0.25, chZ, stdMat('#3f4b57', { roughness: 0.5, metalness: 0.3 }));
      }
      // umbrella
      cy(s, 0.035, 0.045, 2.6, tx, 1.9, tz, stdMat('#e5e7eb', { metalness: 0.4, roughness: 0.4 }), null, 8);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.15, 0.72, 10, 1, true), stdMat(umbCols[ci % 3], { double: true, roughness: 0.85 }));
      cone.position.set(tx + 0.25, 3.05, tz);
      cone.castShadow = true;
      s.add(cone);
      this._umbrellas.push(cone);
      addRect(this.walkColliders, tx - 0.4, tx + 0.4, tz - 0.4, tz + 0.4, 0, 1);
    });
    // Colliders
    addRect(this.obstacles, 72.4, 99.6, 72.6, 91.4, 0, 11.5);
    addRect(this.walkColliders, 72.7, 99.3, 72.7, 91.3, 0, 8);
    addRect(this.walkColliders, 67.5, 73, 65, 99, 0, 6);
  }

  _buildTower() {
    const s = this.scene;
    const x = 132, z = 218;
    const concrete = stdMat('#d9d6cd', { roughness: 0.88 });
    const slate = stdMat('#334155', { roughness: 0.6, metalness: 0.2 });
    const orange = stdMat('#f97316', { roughness: 0.6 });
    const glassMat = stdMat('#7dd3fc', { roughness: 0.12, metalness: 0.55, emissive: '#0c4a6e', emissiveIntensity: 0.25 });
    bx(s, 9, 5.2, 10, x, 2.7, z, concrete);
    bx(s, 9.2, 0.7, 10.2, x, 3.4, z, orange);
    bx(s, 9.3, 0.25, 10.3, x, 5.35, z, slate);
    // Door / windows on base (west)
    bx(s, 0.1, 2.2, 1.2, x - 4.55, 1.35, z - 2, slate);
    bx(s, 0.1, 1.0, 3.4, x - 4.56, 2.3, z + 2.2, glassMat);
    // Shaft
    cy(s, 1.9, 2.3, 9.5, x, 10.2, z, concrete, null, 8);
    for (let k = 0; k < 4; k++) cy(s, 1.98, 2.03, 0.35, x, 7 + k * 2.2, z, slate, null, 8);
    // Cab
    bx(s, 8.4, 0.45, 8.4, x, 15.25, z, slate);
    const cab = bx(s, 6.8, 3.0, 6.8, x, 17.0, z, glassMat);
    cab.castShadow = true;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(s, 0.24, 3.1, 0.24, x + sx * 3.4, 17, z + sz * 3.4, slate);
    for (const sz of [-1, 1]) bx(s, 6.9, 0.16, 0.16, x, 18.5, z + sz * 3.4, slate);
    for (const sx of [-1, 1]) bx(s, 0.16, 0.16, 6.9, x + sx * 3.4, 18.5, z, slate);
    // Roof
    cy(s, 0.8, 5.6, 1.7, x, 19.35, z, stdMat('#1d4ed8', { roughness: 0.5, metalness: 0.25 }), null, 4);
    cy(s, 0.05, 0.08, 3.4, x, 21.7, z, slate, null, 8);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
    beacon.position.set(x, 23.4, z);
    s.add(beacon);
    this._beacon = beacon;
    // sign TORRE
    const signTex = makeSignTexture('TORRE', { bg: '#0f172a', fg: '#e2e8f0', accent: '#f97316', w: 512, h: 192 });
    const sign = canvasPlane(4.4, 1.65, signTex, { roughness: 0.7 });
    sign.position.set(x - 4.6, 4.45, z);
    sign.rotation.y = -Math.PI / 2;
    s.add(sign);
    // Colliders
    addRect(this.obstacles, x - 4.8, x + 4.8, z - 5.3, z + 5.3, 0, 22);
    addRect(this.walkColliders, x - 4.6, x + 4.6, z - 5.1, z + 5.1, 0, 22);
  }

  _buildContainers() {
    const s = this.scene;
    const cols = ['#ea580c', '#0d9488', '#eab308', '#2563eb'];
    const specs = [[118.2, 1.32, 122, cols[0]], [118.2, 1.32, 127.6, cols[1]], [118.2, 1.32, 133.2, cols[2]], [118.2, 3.98, 127.6, cols[3]]];
    specs.forEach(([x, y, z, col], i) => {
      const tex = makeContainerTexture(col);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.25 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.6, 2.56), mat);
      box.position.set(x, y, z);
      box.castShadow = true;
      box.receiveShadow = true;
      s.add(box);
      // door bars front
      for (const dz of [-0.7, 0.7]) {
        bx(s, 0.08, 2.45, 0.08, x - 3.15, y, z + dz, stdMat('#94a3b8', { metalness: 0.5, roughness: 0.4 }));
      }
      if (i < 3) addRect(this.walkColliders, x - 3.15, x + 3.15, z - 1.32, z + 1.32, 0, 2.7);
    });
    addRect(this.obstacles, 115, 121.4, 120.5, 134.6, 0, 5.4);
  }

  _buildCars() {
    const s = this.scene;
    const carCols = ['#dc2626', '#e2e8f0', '#2563eb'];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const x = 109, z = 71.5 + i * 8.6;
      const bodyMat = stdMat(carCols[i], { roughness: 0.32, metalness: 0.45 });
      const dark = stdMat('#111827', { roughness: 0.6 });
      const glass = stdMat('#1e3a5f', { roughness: 0.15, metalness: 0.6 });
      bx(g, 4.0, 0.62, 1.75, 0, 0.62, 0, bodyMat);
      bx(g, 2.25, 0.55, 1.6, -0.15, 1.16, 0, glass);
      bx(g, 2.05, 0.16, 1.66, -0.15, 1.47, 0, bodyMat);
      bx(g, 0.9, 0.2, 1.78, 1.45, 0.5, 0, dark);
      for (const sx of [-1.25, 1.25]) for (const sz of [-0.88, 0.88]) {
        cy(g, 0.33, 0.33, 0.24, sx, 0.36, sz, dark, [Math.PI / 2, 0, 0], 12);
        cy(g, 0.18, 0.18, 0.26, sx, 0.36, sz, stdMat('#cbd5e1', { metalness: 0.6, roughness: 0.3 }), [Math.PI / 2, 0, 0], 10);
      }
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.36), new THREE.MeshBasicMaterial({ color: '#fff7d6' }));
      head.position.set(-2.02, 0.68, 0.55); g.add(head);
      const head2 = head.clone(); head2.position.z = -0.55; g.add(head2);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.36), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
      tail.position.set(2.02, 0.7, 0.55); g.add(tail);
      const tail2 = tail.clone(); tail2.position.z = -0.55; g.add(tail2);
      g.position.set(x, 0.06, z);
      g.rotation.y = Math.PI / 2 + (i === 1 ? 0.05 : 0);
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      s.add(g);
      addRect(this.walkColliders, x - 2.2, x + 2.2, z - 1.0, z + 1.0, 0, 1.6);
    }
    addRect(this.obstacles, 106.5, 111.5, 67.5, 92.5, 0, 1.6);
  }

  _buildFence() {
    const s = this.scene;
    const postMat = stdMat('#e5e7eb', { roughness: 0.6, metalness: 0.2 });
    const ropeMat = stdMat('#f8fafc', { roughness: 0.8 });
    const redMat = stdMat('#ef4444', { roughness: 0.7 });
    for (const [z0, z1] of [[-96, -24], [24, 96]]) {
      const n = Math.round((z1 - z0) / 4);
      for (let i = 0; i <= n; i++) {
        const z = z0 + (i / n) * (z1 - z0);
        cy(s, 0.055, 0.07, 1.15, 35, 0.6, z, postMat, null, 8);
        cy(s, 0.085, 0.085, 0.08, 35, 1.2, z, redMat, null, 8);
      }
      for (const y of [0.45, 0.82, 1.1]) {
        bx(s, 0.035, 0.035, z1 - z0, 35, y, (z0 + z1) / 2, ropeMat).castShadow = false;
      }
      addRect(this.walkColliders, 34.75, 35.25, z0 - 0.2, z1 + 0.2, 0, 1.3);
    }
  }

  /* --------------------------- Props ------------------------------ */

  _buildProps() {
    const s = this.scene;
    // Canopy tents behind the pilot tables
    const tentCols = ['#f97316', '#0ea5e9', '#facc15'];
    const tentZ = [-24, 0, 24];
    const poleMat = stdMat('#e2e8f0', { metalness: 0.4, roughness: 0.4 });
    tentZ.forEach((tz, i) => {
      const tx = 55;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cy(s, 0.045, 0.055, 2.5, tx + sx * 2.5, 1.3, tz + sz * 2.5, poleMat, null, 8);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.9, 1.35, 4), stdMat(tentCols[i], { double: true, roughness: 0.8 }));
      cone.position.set(tx, 3.2, tz);
      cone.rotation.y = Math.PI / 4;
      cone.castShadow = true;
      s.add(cone);
      // valance strip
      bx(s, 3.55, 0.25, 0.05, tx, 2.5, tz + 2.5, stdMat(tentCols[i], { roughness: 0.8 }), null);
      bx(s, 3.55, 0.25, 0.05, tx, 2.5, tz - 2.5, stdMat(tentCols[i], { roughness: 0.8 }), null);
      bx(s, 0.05, 0.25, 3.55, tx + 2.5, 2.5, tz, stdMat(tentCols[i], { roughness: 0.8 }), null);
      bx(s, 0.05, 0.25, 3.55, tx - 2.5, 2.5, tz, stdMat(tentCols[i], { roughness: 0.8 }), null);
      // table inside
      bx(s, 1.5, 0.07, 0.7, tx, 0.78, tz, stdMat('#a9744a', { roughness: 0.8 }));
      bx(s, 0.12, 0.75, 0.12, tx - 0.6, 0.4, tz, stdMat('#4b5563'));
      bx(s, 0.12, 0.75, 0.12, tx + 0.6, 0.4, tz, stdMat('#4b5563'));
      addRect(this.walkColliders, tx - 0.85, tx + 0.85, tz - 0.45, tz + 0.45, 0, 1.0);
    });

    // Pilot tables with radios
    const pilotZ = [-18, -9, 0, 9, 18];
    const wood = stdMat('#b07a4f', { roughness: 0.8 });
    const dark = stdMat('#1f2937', { roughness: 0.6 });
    pilotZ.forEach((pz, i) => {
      const px = 41;
      bx(s, 1.35, 0.07, 0.7, px, 0.8, pz, wood);
      bx(s, 0.1, 0.76, 0.1, px - 0.55, 0.4, pz - 0.25, dark);
      bx(s, 0.1, 0.76, 0.1, px + 0.55, 0.4, pz - 0.25, dark);
      bx(s, 0.1, 0.76, 0.1, px - 0.55, 0.4, pz + 0.25, dark);
      bx(s, 0.1, 0.76, 0.1, px + 0.55, 0.4, pz + 0.25, dark);
      // radio controller
      bx(s, 0.24, 0.04, 0.16, px + 0.25, 0.86, pz, stdMat('#111827', { roughness: 0.5 }));
      bx(s, 0.03, 0.2, 0.03, px + 0.31, 0.95, pz + 0.05, dark, [0.15, 0, 0.15]);
      bx(s, 0.1, 0.012, 0.06, px + 0.25, 0.885, pz, stdMat(i % 2 ? '#22d3ee' : '#fb923c', { emissive: i % 2 ? '#22d3ee' : '#fb923c', emissiveIntensity: 0.7 }));
      // bottle
      cy(s, 0.035, 0.04, 0.2, px - 0.35, 0.93, pz + 0.1, stdMat(i % 2 ? '#38bdf8' : '#f8fafc', { roughness: 0.3, transparent: true }), null, 10);
      addRect(this.walkColliders, px - 0.72, px + 0.72, pz - 0.42, pz + 0.42, 0, 0.95);
    });

    // Benches (drone pad edge, clubhouse)
    const benchMat = stdMat('#8b5a36', { roughness: 0.85 });
    const legMat = dark;
    const bench = (bx0, bz0, yaw) => {
      const g = new THREE.Group();
      bx(g, 2.2, 0.08, 0.5, 0, 0.46, 0, benchMat);
      bx(g, 2.2, 0.45, 0.08, 0, 0.78, 0.27, benchMat, [-0.15, 0, 0]);
      for (const sx of [-0.85, 0.85]) {
        bx(g, 0.09, 0.46, 0.45, sx, 0.23, 0, legMat);
      }
      g.position.set(bx0, 0.02, bz0);
      g.rotation.y = yaw;
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      s.add(g);
    };
    bench(45, -46, 0);
    bench(62, -47, 0);
    bench(46, 102, Math.PI / 2);
    bench(66, 66, 0);
    bench(104, 100, Math.PI);

    // Picnic tables near clubhouse
    const picnic = (tx, tz, yaw = 0) => {
      const g = new THREE.Group();
      bx(g, 1.9, 0.08, 0.85, 0, 0.76, 0, benchMat);
      bx(g, 1.9, 0.06, 0.32, 0, 0.46, 0.68, benchMat);
      bx(g, 1.9, 0.06, 0.32, 0, 0.46, -0.68, benchMat);
      for (const sx of [-0.75, 0.75]) {
        bx(g, 0.1, 0.76, 0.1, sx, 0.38, -1.25, legMat, [0.3, 0, 0]);
        bx(g, 0.1, 0.76, 0.1, sx, 0.38, 1.25, legMat, [-0.3, 0, 0]);
        bx(g, 0.1, 0.08, 1.8, sx, 0.44, 0, legMat);
      }
      g.position.set(tx, 0.02, tz);
      g.rotation.y = yaw;
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      s.add(g);
    };
    picnic(64, 62, 0.2);
    picnic(72, 112, 1.2);
    picnic(58, 108, -0.4);

    // Cones along apron edge
    for (let i = 0; i < 10; i++) {
      cy(s, 0.02, 0.22, 0.55, 40.5, 0.3, 112 + i * 12.5, stdMat('#fb923c', { roughness: 0.7 }), null, 10);
      bx(s, 0.5, 0.05, 0.5, 40.5, 0.05, 112 + i * 12.5, stdMat('#1f2937'));
    }
  }

  /* ------------------------- FPV course --------------------------- */

  _buildFpvCourse() {
    const s = this.scene;
    const defs = [
      { x: -70, z: 42, yaw: 0.25, w: 6.4, h: 4.2, color: '#ff8a1f' },
      { x: -112, z: 26, yaw: 0.7, w: 5.6, h: 3.8, color: '#22d3ee' },
      { x: -152, z: -14, yaw: 1.35, w: 6.8, h: 4.2, color: '#f43f5e' },
      { x: -156, z: -72, yaw: 2.4, w: 5.8, h: 3.8, color: '#facc15' },
      { x: -118, z: -112, yaw: 3.35, w: 6.4, h: 4.0, color: '#22d3ee' },
      { x: -72, z: -94, yaw: 4.5, w: 5.6, h: 3.6, color: '#ff8a1f' },
      { x: -52, z: -46, yaw: 5.55, w: 5.8, h: 3.8, color: '#a3e635' },
    ];
    this.gates = [];
    defs.forEach((d, i) => {
      const g = new THREE.Group();
      g.position.set(d.x, 0.02, d.z);
      g.rotation.y = d.yaw;
      const frameMat = stdMat(d.color, { roughness: 0.35, metalness: 0.25, emissive: d.color, emissiveIntensity: 0.55 });
      const coreMat = stdMat('#0f172a', { roughness: 0.5, metalness: 0.3 });
      const w = d.w, h = d.h;
      for (const sx of [-1, 1]) {
        // base foot + post
        bx(g, 0.9, 0.22, 1.1, sx * w / 2, 0.11, 0, coreMat);
        bx(g, 0.34, h, 0.34, sx * w / 2, h / 2 + 0.2, 0, coreMat);
        // LED strips on the inner side
        bx(g, 0.07, h - 0.35, 0.08, sx * (w / 2 - 0.22), h / 2 + 0.2, 0.17, frameMat);
        bx(g, 0.07, h - 0.35, 0.08, sx * (w / 2 - 0.22), h / 2 + 0.2, -0.17, frameMat);
        // pennant flags on top
        bx(g, 0.02, 0.5, 0.75, sx * (w / 2 + 0.35), h + 0.45, 0, stdMat(i % 2 ? '#22d3ee' : '#f97316', { roughness: 0.8 }));
      }
      // Top bar
      bx(g, w + 0.34, 0.34, 0.34, 0, h + 0.2, 0, coreMat);
      bx(g, w - 0.5, 0.08, 0.08, 0, h + 0.03, 0.17, frameMat);
      bx(g, w - 0.5, 0.08, 0.08, 0, h + 0.03, -0.17, frameMat);
      // Floor strip/marker
      bx(g, w, 0.035, 0.5, 0, 0.03, 0, stdMat(d.color, { roughness: 0.7, emissive: d.color, emissiveIntensity: 0.2 }));
      // Number sign on top
      const signTex = makeGateSign(i + 1, d.color);
      for (const dir of [-1, 1]) {
        const sign = canvasPlane(1.15, 1.15, signTex, { roughness: 0.6, basic: true, double: false, receive: false });
        sign.material.map = signTex;
        sign.position.set(0, h + 1.0, dir * 0.2);
        sign.rotation.y = dir === 1 ? 0 : Math.PI;
        g.add(sign);
      }
      bx(g, 1.3, 1.3, 0.26, 0, h + 1.0, 0, coreMat);
      g.traverse((o) => { if (o.isMesh && o.material && !o.material.isMeshBasicMaterial) { o.castShadow = true; o.receiveShadow = true; } });
      s.add(g);
      // small light under top bar
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: d.color }));
      lamp.position.set(0, h - 0.05, 0);
      g.add(lamp);
      this.gates.push({ index: i + 1, x: d.x, z: d.z, yaw: d.yaw, w, h, color: d.color });
    });
    // Cones marking flight line paths
    const coneMat = stdMat('#fb923c', { roughness: 0.7 });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const cx = -104 + Math.cos(a) * 62;
      const cz = -36 + Math.sin(a) * 78;
      if (Math.abs(cx) < 24 || (cx > 35 && cx < 120 && cz < -45)) continue;
      cy(s, 0.02, 0.2, 0.5, cx, 0.27, cz, coneMat, null, 9);
      cy(s, 0.18, 0.25, 0.04, cx, 0.04, cz, stdMat('#f8fafc'), null, 9);
    }
    // Start/finish arch banner near pad
    const bannerTex = makeSignTexture('CIRCUITO FPV', { bg: '#0b1220', fg: '#a3e635', accent: '#22d3ee', sub: 'AEROCAMPO RACE TRACK · 7 PUERTAS', w: 1024, h: 256 });
    const banner = canvasPlane(7.2, 1.8, bannerTex, { roughness: 0.7 });
    banner.position.set(-120, 3.2, -7.5);
    s.add(banner);
    for (const sx of [-3.7, 3.7]) cy(s, 0.05, 0.07, 3.1, -120 + sx, 1.55, -7.5, stdMat('#1f2937'), null, 8);
  }

  /* ------------------------- Vegetation --------------------------- */

  _blockedTree(x, z) {
    if (x > -36 && x < 150 && z > -330 && z < 330) return true; // airfield core
    if (x > -205 && x < -28 && z > -190 && z < 100) return true; // FPV / west zone
    if (Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.16) return true;
    return false;
  }

  _buildVegetation() {
    const rng = mulberry32(20261222);
    const conifers = [];
    const broadleaf = [];
    // flat zone groves
    let tries = 0;
    while (conifers.length + broadleaf.length < 430 && tries < 9000) {
      tries++;
      const a = rng() * Math.PI * 2;
      const r = 190 + Math.sqrt(rng()) * 980;
      const x = Math.cos(a) * r - 20;
      const z = Math.sin(a) * r + 10;
      if (this._blockedTree(x, z)) continue;
      const dens = fbm2(x * 0.009 + 4, z * 0.009 + 9, 2);
      if (dens < -0.02 && rng() < 0.72) continue;
      const isConifer = rng() < (z < -100 ? 0.58 : 0.36);
      const item = { x, z, y: Math.min(0.02, terrainHeightAt(x, z)), scale: 0.82 + rng() * 0.55, rot: rng() * 6.28, tone: rng() };
      if (isConifer) conifers.push(item); else broadleaf.push(item);
    }
    // hill forests (dense)
    let hillTrees = 0;
    tries = 0;
    while (hillTrees < 360 && tries < 8000) {
      tries++;
      const a = rng() * Math.PI * 2;
      const r = 1220 + Math.pow(rng(), 0.8) * 1700;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (this._blockedTree(x, z)) continue;
      const y = terrainHeightAt(x, z);
      if (y > 190) continue;
      if (fbm2(x * 0.002 + 5, z * 0.002 + 8, 2) < -0.3 && rng() < 0.6) continue;
      const isConifer = rng() < 0.72;
      const item = { x, z, y, scale: 0.9 + rng() * 0.75, rot: rng() * 6.28, tone: rng() };
      if (isConifer) conifers.push(item); else broadleaf.push(item);
      hillTrees++;
    }
    this._makeTreeInstances(conifers, broadleaf);
    // Bushes and rocks
    const bushGeo = new THREE.IcosahedronGeometry(1, 1);
    const bushMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
    const bushes = [];
    tries = 0;
    while (bushes.length < 130 && tries < 3000) {
      tries++;
      const a = rng() * Math.PI * 2;
      const r = 200 + Math.sqrt(rng()) * 950;
      const x = Math.cos(a) * r - 20, z = Math.sin(a) * r + 10;
      if (this._blockedTree(x, z)) continue;
      if (x > 30 && x < 130 && z > -160 && z < 250) continue;
      bushes.push({ x, z, y: 0.02, s: 0.5 + rng() * 0.8, tone: rng() });
    }
    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushes.length);
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    bushes.forEach((b, i) => {
      d.position.set(b.x, b.y + b.s * 0.35, b.z);
      d.scale.set(b.s * 1.3, b.s * 0.75, b.s * 1.2);
      d.rotation.set(0, rng() * 6.28, 0);
      d.updateMatrix();
      bushInst.setMatrixAt(i, d.matrix);
      col.setHSL(0.24 + b.tone * 0.08, 0.42 + b.tone * 0.15, 0.3 + b.tone * 0.1);
      bushInst.setColorAt(i, col);
    });
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    bushInst.castShadow = true;
    bushInst.receiveShadow = true;
    this.scene.add(bushInst);

    // Rocks on hills
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
    const rocks = [];
    tries = 0;
    while (rocks.length < 70 && tries < 1200) {
      tries++;
      const a = rng() * Math.PI * 2;
      const r = 1250 + Math.pow(rng(), 0.7) * 1300;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.2) continue;
      rocks.push({ x, z, y: terrainHeightAt(x, z), s: 1.2 + rng() * 3.0, tone: rng() });
    }
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    rocks.forEach((r, i) => {
      d.position.set(r.x, r.y + r.s * 0.25, r.z);
      d.scale.set(r.s, r.s * 0.6, r.s * 0.85);
      d.rotation.set(r.tone * 3, r.tone * 6, r.tone * 2);
      d.updateMatrix();
      rockInst.setMatrixAt(i, d.matrix);
      const g = 0.42 + r.tone * 0.16;
      col.setRGB(g, g * 0.97, g * 0.9);
      rockInst.setColorAt(i, col);
    });
    rockInst.instanceMatrix.needsUpdate = true;
    if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
    rockInst.receiveShadow = true;
    this.scene.add(rockInst);
  }

  _makeTreeInstances(conifers, broadleaf) {
    const s = this.scene;
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    // Conifer trunks
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
    const coneGeo = new THREE.ConeGeometry(1, 1, 7);
    coneGeo.translate(0, 0.5, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true });
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 1, 6);
    trunkGeo.translate(0, 0.5, 0);
    const cone1 = new THREE.InstancedMesh(coneGeo, leafMat, conifers.length);
    const cone2 = new THREE.InstancedMesh(coneGeo, leafMat, conifers.length);
    const cTrunk = new THREE.InstancedMesh(trunkGeo, trunkMat, conifers.length);
    conifers.forEach((t, i) => {
      const H = (6.2 + t.tone * 3.2) * t.scale;
      const R = (1.7 + t.tone * 0.8) * t.scale;
      const trunkH = H * 0.22;
      d.rotation.set(0, t.rot, 0);
      d.position.set(t.x, t.y, t.z);
      d.scale.set(R * 0.22, trunkH + 0.4, R * 0.22);
      d.updateMatrix(); cTrunk.setMatrixAt(i, d.matrix);
      // lower cone
      d.position.set(t.x, t.y + trunkH * 0.75, t.z);
      d.scale.set(R, H * 0.68, R);
      d.updateMatrix(); cone1.setMatrixAt(i, d.matrix);
      // upper cone
      d.position.set(t.x, t.y + trunkH * 0.75 + H * 0.36, t.z);
      d.scale.set(R * 0.64, H * 0.52, R * 0.64);
      d.updateMatrix(); cone2.setMatrixAt(i, d.matrix);
      col.setHSL(0.34 - t.tone * 0.05, 0.4 + t.tone * 0.12, 0.2 + t.tone * 0.09);
      cone1.setColorAt(i, col); cone2.setColorAt(i, col.clone().offsetHSL(0, 0.02, 0.04));
      cTrunk.setColorAt(i, new THREE.Color('#5b4633').multiplyScalar(0.8 + t.tone * 0.3));
    });
    for (const m of [cone1, cone2, cTrunk]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = true; m.receiveShadow = true;
      s.add(m);
    }
    // Broadleaf
    const broadGeo = new THREE.IcosahedronGeometry(1, 1);
    const bTrunk = new THREE.InstancedMesh(trunkGeo, trunkMat, broadleaf.length);
    const bCanopy = new THREE.InstancedMesh(broadGeo, leafMat, broadleaf.length);
    const bCanopy2 = new THREE.InstancedMesh(broadGeo, leafMat, broadleaf.length);
    broadleaf.forEach((t, i) => {
      const H = (4.6 + t.tone * 2.5) * t.scale;
      const R = (2.2 + t.tone * 0.9) * t.scale;
      const trunkH = H * 0.45;
      d.rotation.set(0, t.rot, 0);
      d.position.set(t.x, t.y, t.z);
      d.scale.set(R * 0.17, trunkH + R * 0.4, R * 0.17);
      d.updateMatrix(); bTrunk.setMatrixAt(i, d.matrix);
      // main canopy
      d.position.set(t.x, t.y + trunkH + R * 0.55, t.z);
      d.scale.set(R, R * 0.86, R * 0.95);
      d.rotation.set(t.tone, t.rot, t.tone * 0.5);
      d.updateMatrix(); bCanopy.setMatrixAt(i, d.matrix);
      // side lobe
      d.position.set(t.x + R * 0.45 * Math.cos(t.rot), t.y + trunkH + R * 0.35, t.z + R * 0.45 * Math.sin(t.rot));
      d.scale.set(R * 0.66, R * 0.6, R * 0.66);
      d.updateMatrix(); bCanopy2.setMatrixAt(i, d.matrix);
      col.setHSL(0.24 + t.tone * 0.08, 0.45 + t.tone * 0.14, 0.3 + t.tone * 0.1);
      bCanopy.setColorAt(i, col); bCanopy2.setColorAt(i, col.clone().offsetHSL(-0.015, 0, 0.05));
      bTrunk.setColorAt(i, new THREE.Color('#6b4f3a').multiplyScalar(0.8 + t.tone * 0.3));
    });
    for (const m of [bTrunk, bCanopy, bCanopy2]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = true; m.receiveShadow = true;
      s.add(m);
    }
    this.treeCount = conifers.length + broadleaf.length;
  }

  /* --------------------------- Clouds ----------------------------- */

  _buildClouds() {
    const rng = mulberry32(7771);
    const clusterCenters = [];
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2;
      const r = 350 + Math.sqrt(rng()) * 2400;
      clusterCenters.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 240 + rng() * 170, n: 3 + Math.floor(rng() * 3), s: 0.7 + rng() * 0.8 });
    }
    const puffs = [];
    for (const c of clusterCenters) {
      for (let k = 0; k < c.n; k++) {
        const ang = rng() * Math.PI * 2;
        const rad = 12 + rng() * 32;
        puffs.push({
          x: c.x + Math.cos(ang) * rad * 1.3,
          y: c.y + (rng() - 0.5) * 14,
          z: c.z + Math.sin(ang) * rad * 0.8,
          sx: (26 + rng() * 30) * c.s,
          sy: (10 + rng() * 10) * c.s,
          sz: (22 + rng() * 24) * c.s,
        });
      }
    }
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, flatShading: true, transparent: true, opacity: 0.94 });
    const inst = new THREE.InstancedMesh(geo, mat, puffs.length);
    const d = new THREE.Object3D();
    puffs.forEach((p, i) => {
      d.position.set(p.x, p.y, p.z);
      d.scale.set(p.sx, p.sy, p.sz);
      d.rotation.set(0, (i * 1.7) % 6.28, 0);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    this.scene.add(inst);
    this.cloudMesh = inst;
    this.cloudBase = puffs.map((p) => ({ ...p }));
  }

  /* ---------------------------- Update ---------------------------- */

  update(dt, time, focusPos) {
    this.time = time;
    if (focusPos) this._focus.copy(focusPos);
    else this._focus.copy(AIRFIELD_CENTER);
    const f = this._focus;
    // Objetivo de la sombra centrado en el foco (aeronave/piloto), redondeado a
    // múltiplos de texel del shadow map para evitar que las sombras "naden" y
    // parpadeen (shimmer) cuando la cámara/avión se mueve rápido.
    const sc = this.sun.shadow.camera;
    const mapSize = this.sun.shadow.mapSize.x || 2048;
    const texel = (sc.right - sc.left) / mapSize;
    const sx = f.x;
    const sy = Math.max(0, f.y);
    const sz = f.z;
    const projR = sx * this._sunRight.x + sy * this._sunRight.y + sz * this._sunRight.z;
    const projU = sx * this._sunUp.x + sy * this._sunUp.y + sz * this._sunUp.z;
    const snapR = Math.round(projR / texel) * texel - projR;
    const snapU = Math.round(projU / texel) * texel - projU;
    this._snapTarget.set(
      sx + this._sunRight.x * snapR + this._sunUp.x * snapU,
      sy + this._sunRight.y * snapR + this._sunUp.y * snapU,
      sz + this._sunRight.z * snapR + this._sunUp.z * snapU,
    );
    this.sun.target.position.copy(this._snapTarget);
    this.sun.position.copy(this._snapTarget).addScaledVector(SUN_DIR, 320);
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
    if (this.sky) this.sky.position.copy(this.cameraPosition || f);

    if (this.windsock) {
      this.windsock.pivot.rotation.y = 0.55 + Math.sin(time * 0.35) * 0.22;
      this.windsock.tilt.rotation.z = -0.2 + Math.sin(time * 2.3) * 0.055;
      this.windsock.tilt.rotation.y = Math.sin(time * 1.4) * 0.12;
    }
    if (this.flags) {
      for (const fl of this.flags) {
        fl.group.rotation.y = 0.4 + Math.sin(time * 0.4 + fl.group.position.x) * 0.18;
      }
    }
    if (this._beacon) {
      const on = Math.sin(time * 3.2) > 0.2;
      this._beacon.material.color.set(on ? '#ef4444' : '#5b1a1a');
    }
    if (this.water) {
      this.water.material.opacity = 0.88 + Math.sin(time * 0.7) * 0.025;
    }
    if (this.cloudMesh) {
      this.cloudMesh.position.x = Math.sin(time * 0.008) * 45;
      this.cloudMesh.position.z = Math.cos(time * 0.006) * 30;
    }
  }

  /* --------------------------- Walkable --------------------------- */

  resolveWalk(pos, radius = 0.36) {
    // world walk bounds
    pos.x = clamp(pos.x, -320, 235);
    pos.z = clamp(pos.z, -305, 315);
    // colliders: push out along smallest penetration
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.walkColliders) {
        if (pos.x + radius > c.minX && pos.x - radius < c.maxX && pos.z + radius > c.minZ && pos.z - radius < c.maxZ) {
          const dxL = pos.x + radius - c.minX;
          const dxR = c.maxX - (pos.x - radius);
          const dzT = pos.z + radius - c.minZ;
          const dzB = c.maxZ - (pos.z - radius);
          const m = Math.min(dxL, dxR, dzT, dzB);
          if (m === dxL) pos.x = c.minX - radius;
          else if (m === dxR) pos.x = c.maxX + radius;
          else if (m === dzT) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
    // water block
    if (isWaterAt(pos.x, pos.z)) {
      const dx = (pos.x - LAKE.x) / LAKE.rx, dz = (pos.z - LAKE.z) / LAKE.rz;
      const d = Math.hypot(dx, dz) || 1;
      pos.x = LAKE.x + (dx / d) * LAKE.rx * 1.02;
      pos.z = LAKE.z + (dz / d) * LAKE.rz * 1.02;
    }
    return groundInfoAt(pos.x, pos.z);
  }
}

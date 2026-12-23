import * as THREE from 'three';
import { buildAircraftModel } from '../world/models.js';

/** Offscreen-style live 3D showcase for the hangar modal (own WebGLRenderer). */
export class HangarPreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 100);
    this.camera.position.set(4.4, 2.35, 5.4);
    this.camera.lookAt(0, 0.9, 0);

    this.scene.add(new THREE.HemisphereLight(0xd9efff, 0x30251c, 1.35));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.7);
    key.position.set(4, 7, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
    key.shadow.camera.near = 0.5; key.shadow.camera.far = 20;
    key.shadow.bias = -0.0005;
    this.scene.add(key);
    const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.8);
    rimCyan.position.set(-5, 3, -4);
    this.scene.add(rimCyan);
    const rimOrange = new THREE.PointLight(0xfb923c, 18, 14, 2);
    rimOrange.position.set(3.5, 1.2, -4);
    this.scene.add(rimOrange);

    // Stage / platform
    const stage = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.7, 2.85, 0.22, 48),
      new THREE.MeshStandardMaterial({ color: '#121b29', roughness: 0.55, metalness: 0.5 })
    );
    disc.position.y = 0.02;
    disc.receiveShadow = true;
    stage.add(disc);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.42, 0.035, 8, 72),
      new THREE.MeshBasicMaterial({ color: '#22d3ee' })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.145;
    stage.add(ring);
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.85, 0.016, 6, 64),
      new THREE.MeshBasicMaterial({ color: '#fb923c' })
    );
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.142;
    stage.add(ring2);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9),
      new THREE.ShadowMaterial({ opacity: 0.35 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.135;
    shadowPlane.receiveShadow = true;
    stage.add(shadowPlane);
    this.scene.add(stage);
    this.ring = ring;

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    this.spin = new THREE.Group();
    this.pivot.add(this.spin);
    this.model = null;
    this.running = false;
    this.clock = 0;
    this._last = 0;
    this._tick = this._tick.bind(this);
  }

  resize() {
    const w = this.canvas.clientWidth || 520;
    const h = this.canvas.clientHeight || 420;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setAircraft(def) {
    if (this.model) {
      this.spin.remove(this.model);
      this.model.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    }
    const model = buildAircraftModel(def);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.01);
    // Normaliza al tamaño de la peana, conservando algo del tamaño relativo si el
    // modelo ya viene escalado, sin salirse de la peana (máx. 4.6 de ancho).
    const rootScale = model.scale?.x || 1;
    const boost = Math.min(Math.max(1, rootScale), 4.6 / 3.5);
    const scale = (3.5 / maxDim) * boost;
    const holder = new THREE.Group();
    model.position.set(-center.x, -box.min.y, -center.z);
    holder.add(model);
    holder.scale.setScalar(scale);
    holder.position.y = 0.16;
    this.spin.add(holder);
    this.model = holder;
    this.aircraftDef = def;
    this.parts = {
      spinners: model.userData?.dyn?.spinners || [],
      rotors: model.userData?.dyn?.rotors || [],
    };
    this.resize();
    this.render();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.resize();
    this._last = performance.now();
    requestAnimationFrame(this._tick);
  }

  stop() { this.running = false; }

  _tick(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this._last) / 1000);
    this._last = now;
    this.clock += dt;
    this.spin.rotation.y += dt * 0.55;
    // gentle hover bob
    this.spin.position.y = Math.sin(this.clock * 1.5) * 0.045;
    if (this.parts) {
      for (const s of this.parts.spinners) s.rotation.z -= dt * 6.5;
      this.parts.rotors.forEach((r, i) => { r.rotation.y += dt * (i % 2 ? -9 : 9); });
    }
    for (const m of this.spin.children) {
      // keep any animated blur transparent in preview
      m.traverse?.((o) => { if (o.isMesh && o.material && o.material.transparent && o.geometry?.type === 'CircleGeometry') o.material.opacity = 0; });
    }
    this.render();
    requestAnimationFrame(this._tick);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

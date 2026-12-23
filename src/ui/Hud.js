import { $, fmt } from './dom.js';
import { formatTime, compassLabel, clamp, DEG, wrapAngle } from '../utils/math.js';
import { METERS_PER_UNIT } from '../utils/units.js';

const TAU = Math.PI * 2;
const CARDINALS = new Set([0, 45, 90, 135, 180, 225, 270, 315]);

function setupCanvas(canvas, w, h, dpr) {
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function setText(el, value) {
  if (!el) return;
  const s = String(value);
  if (el._lastText !== s) {
    el._lastText = s;
    el.textContent = s;
  }
}

function setClass(el, name, on) {
  if (!el) return;
  if (el.classList.contains(name) !== !!on) el.classList.toggle(name, !!on);
}

function setWidth(el, pct) {
  if (!el) return;
  const s = `${clamp(pct, 0, 100).toFixed(1)}%`;
  if (el._lastWidth !== s) {
    el._lastWidth = s;
    el.style.width = s;
  }
}

/** HUD de vuelo: instrumentos en canvas (actitud, brújula, minimapa) + telemetría DOM. */
export class Hud {
  constructor(world) {
    this.world = world;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;

    this.hud = $('#hud');
    this.attCanvas = $('#attitude');
    this.compassCanvas = $('#compass');
    this.miniCanvas = $('#minimap');
    this.attCtx = setupCanvas(this.attCanvas, 126, 126, dpr);
    this.compassCtx = setupCanvas(this.compassCanvas, 420, 44, dpr);
    this.miniCtx = setupCanvas(this.miniCanvas, 204, 204, dpr);

    this.el = {
      hudName: $('#hud-name'),
      hudMode: $('#hud-mode'),
      groundStation: $('#ground-station'),
      groundPill: $('#ground-pill'),
      stall: $('#stall-warning'),
      fpvOverlay: $('#fpv-overlay'),
      speed: $('#tele-speed'),
      ms: $('#tele-ms'),
      alt: $('#tele-alt'),
      vario: $('#tele-vario'),
      thrVal: $('#tele-thr-val'),
      thrBar: $('#tele-thr-bar'),
      batVal: $('#tele-bat-val'),
      batBar: $('#tele-bat-bar'),
      time: $('#tele-time'),
      modeMini: $('#tele-mode-mini'),
      wind: $('#tele-wind'),
      osdSpeed: $('#osd-speed'),
      osdAlt: $('#osd-alt'),
      osdThr: $('#osd-thr'),
      osdTime: $('#osd-time'),
      osdThrBar: $('#osd-thr-bar'),
      miniPos: $('#mini-pos'),
      crashOverlay: $('#crash-overlay'),
      crashReason: $('#crash-reason'),
      crashText: $('#crash-text'),
      crashTime: $('#crash-time'),
      crashMax: $('#crash-maxspeed'),
      crashPlane: $('#crash-plane'),
    };

    this._miniStatic = this._buildMinimapBackground();
    this._last = { mode: null, fpv: null, analog: null, ground: null };
  }

  setVisible(on) {
    this.hud.classList.toggle('hidden', !on);
    this.hud.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  setAircraft(def) {
    setText(this.el.hudName, def.name.toUpperCase());
  }

  /* ------------------------------ Attitude ------------------------------ */

  _drawAttitude(tele, time) {
    const ctx = this.attCtx;
    const cx = 63, cy = 63, R = 58;
    ctx.clearRect(0, 0, 126, 126);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R - 3, 0, TAU);
    ctx.clip();

    // Fondo nocturno del instrumento
    const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, R);
    bg.addColorStop(0, '#13253c');
    bg.addColorStop(1, '#060d18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 126, 126);

    const roll = clamp(tele.roll, -180, 180) * DEG;
    const pitch = clamp(tele.pitch, -90, 90);
    const pxPerDeg = 2.15;
    const horizon = pitch * pxPerDeg;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-roll);

    const big = 240;
    // Cielo
    const sky = ctx.createLinearGradient(0, horizon - 120, 0, horizon);
    sky.addColorStop(0, '#0b6fb8');
    sky.addColorStop(1, '#6cc9f5');
    ctx.fillStyle = sky;
    ctx.fillRect(-big, horizon - big, big * 2, big);
    // Tierra
    const ground = ctx.createLinearGradient(0, horizon, 0, horizon + 120);
    ground.addColorStop(0, '#a85a1f');
    ground.addColorStop(1, '#4a2410');
    ctx.fillStyle = ground;
    ctx.fillRect(-big, horizon, big * 2, big);

    // Línea de horizonte
    ctx.strokeStyle = 'rgba(255,255,255,0.96)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-big, horizon);
    ctx.lineTo(big, horizon);
    ctx.stroke();

    // Escala de cabeceo (cada 10°)
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    for (let a = -50; a <= 50; a += 10) {
      if (a === 0) continue;
      const y = horizon - a * pxPerDeg;
      if (Math.abs(y) > 130) continue;
      const half = a % 20 === 0 ? 21 : 12;
      ctx.beginPath();
      ctx.moveTo(-half, y);
      ctx.lineTo(half, y);
      ctx.stroke();
      if (a % 20 === 0) {
        ctx.textAlign = 'right';
        ctx.fillText(String(Math.abs(a)), -half - 3, y);
        ctx.textAlign = 'left';
        ctx.fillText(String(Math.abs(a)), half + 3, y);
      }
    }
    ctx.restore();

    // Marcas fijas de banqueo
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    for (const [deg, len] of [[-60, 7], [-30, 5], [-20, 3], [20, 3], [30, 5], [60, 7]]) {
      const a = (deg - 90) * DEG;
      const r0 = R - 10 - len;
      const r1 = R - 10;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();

    // Símbolo fijo de la aeronave (naranja)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#fb923c';
    ctx.fillStyle = '#fb923c';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 3;
    ctx.beginPath();
    ctx.moveTo(-31, 0);
    ctx.lineTo(-13, 0);
    ctx.lineTo(-7, 6);
    ctx.moveTo(31, 0);
    ctx.lineTo(13, 0);
    ctx.lineTo(7, 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 2.8, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Anillo exterior
    ctx.restore();
    ctx.strokeStyle = 'rgba(148,197,255,0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 2, 0, TAU);
    ctx.stroke();

    // Índice de banqueo (triángulo superior)
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = 'rgba(2,8,18,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - R + 10);
    ctx.lineTo(cx - 5, cy - R + 1);
    ctx.lineTo(cx + 5, cy - R + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Modo de vuelo: pequeño aro de acro
    if (tele.mode === 'acro') {
      ctx.strokeStyle = `rgba(251,146,60,${0.65 + Math.sin(time * 5) * 0.25})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, R - 0.5, 0, TAU);
      ctx.stroke();
    }
  }

  /* ------------------------------ Compass ------------------------------- */

  _drawCompass(tele) {
    const ctx = this.compassCtx;
    const W = 420, H = 44;
    const heading = ((tele.heading % 360) + 360) % 360;
    const pxPerDeg = 3.55;
    const cx = W / 2;
    ctx.clearRect(0, 0, W, H);

    // Fondo translúcido
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(12, 28, 48, 0.25)');
    bg.addColorStop(1, 'rgba(5, 14, 26, 0.45)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Centro resaltado
    const glow = ctx.createLinearGradient(cx - 90, 0, cx + 90, 0);
    glow.addColorStop(0, 'rgba(34,211,238,0)');
    glow.addColorStop(0.5, 'rgba(34,211,238,0.13)');
    glow.addColorStop(1, 'rgba(34,211,238,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 90, 0, 180, H);

    // Ticks
    for (let deg = 0; deg < 360; deg += 5) {
      const d = wrapAngle((deg - heading) * DEG) / DEG;
      if (Math.abs(d) > 62) continue;
      const x = cx + d * pxPerDeg;
      const major = deg % 30 === 0;
      const mid = deg % 10 === 0;
      ctx.strokeStyle = major ? 'rgba(224,244,255,0.92)' : mid ? 'rgba(186,225,250,0.68)' : 'rgba(148,197,255,0.4)';
      ctx.lineWidth = major ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x, H - (major ? 15 : mid ? 10 : 6));
      ctx.stroke();

      if (major) {
        const label = compassLabel(deg);
        ctx.font = `${CARDINALS.has(deg) ? '800 14px' : '700 10px'} Inter, "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (CARDINALS.has(deg)) {
          ctx.fillStyle = label === 'N' ? '#fb923c' : '#f2f9ff';
          ctx.fillText(label, x, 15);
        } else {
          ctx.fillStyle = 'rgba(200,228,250,0.82)';
          ctx.fillText(label, x, 11);
        }
      }
    }

    // Degradados laterales para ocultar cortes
    const fadeL = ctx.createLinearGradient(0, 0, 70, 0);
    fadeL.addColorStop(0, 'rgba(7, 18, 32, 1)');
    fadeL.addColorStop(1, 'rgba(7, 18, 32, 0)');
    ctx.fillStyle = fadeL;
    ctx.fillRect(0, 0, 70, H);
    const fadeR = ctx.createLinearGradient(W, 0, W - 70, 0);
    fadeR.addColorStop(0, 'rgba(7, 18, 32, 1)');
    fadeR.addColorStop(1, 'rgba(7, 18, 32, 0)');
    ctx.fillStyle = fadeR;
    ctx.fillRect(W - 70, 0, 70, H);

    // Marcador central
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx - 6, 8);
    ctx.lineTo(cx + 6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, 9);
    ctx.lineTo(cx, H - 1);
    ctx.stroke();

    // Lectura numérica
    ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = String(Math.round(heading) % 360).padStart(3, '0') + '°';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(5, 13, 24, 0.86)';
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2 - 8, H - 19, tw + 16, 17, 6);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, cx, H - 10);
  }

  /* ------------------------------ Minimap ------------------------------- */

  _mapTransform() {
    const b = this.world.bounds;
    const W = 204, H = 204, pad = 8;
    const spanX = b.xMax - b.xMin;
    const spanZ = b.zMax - b.zMin;
    const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
    const offX = (W - spanX * scale) / 2;
    const offZ = (H - spanZ * scale) / 2;
    return {
      scale,
      x: (wx) => offX + (wx - b.xMin) * scale,
      y: (wz) => offZ + (wz - b.zMin) * scale,
    };
  }

  _buildMinimapBackground() {
    const dpr = this.dpr;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(204 * dpr);
    canvas.height = Math.round(204 * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = 204, H = 204;
    const m = this._mapTransform();

    // Fondo
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0c2033');
    bg.addColorStop(1, '#07131f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Rejilla
    ctx.strokeStyle = 'rgba(148, 197, 255, 0.07)';
    ctx.lineWidth = 1;
    for (let gx = 8; gx < W; gx += 24) {
      ctx.beginPath(); ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, H); ctx.stroke();
    }
    for (let gy = 8; gy < H; gy += 24) {
      ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(W, gy + 0.5); ctx.stroke();
    }

    // Campo máster
    const x0 = m.x(-550), y0 = m.y(-540), x1 = m.x(550), y1 = m.y(560);
    ctx.fillStyle = 'rgba(52, 122, 92, 0.3)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);

    // Lago
    const lakeX = m.x(-1500), lakeY = m.y(-780);
    const lakeRx = 300 * m.scale, lakeRz = 210 * m.scale;
    ctx.fillStyle = 'rgba(56, 160, 232, 0.45)';
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(lakeX, lakeY, Math.max(2.5, lakeRx), Math.max(2.5, lakeRz), 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    const rect = (wx0, wz0, wx1, wz1, fill) => {
      const a = m.x(wx0), b = m.y(wz0), c = m.x(wx1), d = m.y(wz1);
      ctx.fillStyle = fill;
      ctx.fillRect(a, b, Math.max(1.5, c - a), Math.max(1.5, d - b));
    };
    // Zonas pavimentadas
    rect(38, 108, 112, 236, 'rgba(148, 163, 184, 0.3)');      // plataforma
    rect(21, -238, 31, 238, 'rgba(148, 163, 184, 0.22)');     // rodadura
    rect(48, -152, 112, -48, 'rgba(148, 163, 184, 0.3)');     // pad drones
    rect(-128, -26, -112, -10, 'rgba(251, 146, 60, 0.32)');   // pad FPV
    rect(100, 64, 118, 100, 'rgba(148, 163, 184, 0.22)');     // aparcamiento

    // Pista 36/18
    const rx = m.x(-15), rz = m.y(-270), rw = Math.max(3, 30 * m.scale), rh = (540) * m.scale;
    ctx.fillStyle = 'rgba(226, 238, 252, 0.75)';
    ctx.fillRect(rx, rz, rw, rh);
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.75)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(rx + rw / 2, rz + 3);
    ctx.lineTo(rx + rw / 2, rz + rh - 3);
    ctx.stroke();
    ctx.setLineDash([]);

    // Textos
    ctx.font = '800 7px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(226, 238, 252, 0.64)';
    ctx.textAlign = 'left';
    ctx.fillText('PISTA', m.x(16), m.y(-40));
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(125, 211, 252, 0.78)';
    ctx.fillText('LAGO', lakeX, lakeY + 2.5);

    // Puertas FPV
    for (const g of this.world.gates || []) {
      ctx.fillStyle = g.color || '#fb923c';
      ctx.beginPath();
      ctx.arc(m.x(g.x), m.y(g.z), 1.8, 0, TAU);
      ctx.fill();
    }

    // Estaciones de cámara
    for (const s of this.world.stations || []) {
      const sx = m.x(s.x), sy = m.y(s.z);
      ctx.fillStyle = 'rgba(8, 20, 34, 0.9)';
      ctx.beginPath();
      ctx.arc(sx, sy, 3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.95)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, TAU);
      ctx.stroke();
    }

    // Norte
    ctx.fillStyle = 'rgba(226, 244, 255, 0.78)';
    ctx.font = '800 8px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 11, 13);
    ctx.strokeStyle = 'rgba(226, 244, 255, 0.6)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(11, 16);
    ctx.lineTo(11, 23);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(11, 16);
    ctx.lineTo(8, 19.5);
    ctx.lineTo(14, 19.5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(226, 244, 255, 0.78)';
    ctx.fill();

    // Marco interior
    ctx.strokeStyle = 'rgba(148, 197, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    return canvas;
  }

  _drawMinimap(tele, pilot, time) {
    const ctx = this.miniCtx;
    const W = 204, H = 204;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this._miniStatic, 0, 0, W, H);
    const m = this._mapTransform();

    // Puesto del piloto
    if (pilot?.pos) {
      const px = m.x(pilot.pos.x), py = m.y(pilot.pos.z);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.95)';
      ctx.strokeStyle = '#04131c';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Aeronave
    const ax = m.x(tele.x), ay = m.y(tele.z);
    const pulse = 1 + Math.sin(time * 4.5) * 0.12;
    ctx.save();
    ctx.translate(ax, ay);
    if (tele.crashed) {
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -4); ctx.lineTo(4, 4);
      ctx.moveTo(4, -4); ctx.lineTo(-4, 4);
      ctx.stroke();
    } else {
      // Halo
      ctx.fillStyle = 'rgba(251, 146, 60, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 9 * pulse, 0, TAU);
      ctx.fill();
      ctx.rotate(tele.heading * DEG);
      ctx.beginPath();
      ctx.moveTo(0, -7.2);
      ctx.lineTo(5.2, 5.4);
      ctx.lineTo(0, 2.8);
      ctx.lineTo(-5.2, 5.4);
      ctx.closePath();
      ctx.fillStyle = '#fb923c';
      ctx.fill();
      ctx.strokeStyle = '#fff7ed';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ------------------------------ Update -------------------------------- */

  update(state) {
    const { tele, flightMode, fpvAnalog = false, analogStatic = 0.5, analogRainbow = 0.35, stationLabel, flightTime, battery, pilot, time = 0 } = state;
    const staticLevel = Math.max(0, Math.min(1, analogStatic));
    if (this._last.static !== staticLevel) {
      this._last.static = staticLevel;
      this.hud.style.setProperty('--analog-static', String(staticLevel));
    }
    const rainbowLevel = Math.max(0, Math.min(1, analogRainbow));
    if (this._last.rainbow !== rainbowLevel) {
      this._last.rainbow = rainbowLevel;
      this.hud.style.setProperty('--analog-rainbow', String(rainbowLevel));
    }
    const crashed = !!tele.crashed;
    const isAnalog = flightMode === 'fpv' && !!fpvAnalog && !crashed;
    const isFpv = flightMode === 'fpv' && !crashed;
    const isGround = flightMode === 'ground' && !crashed;
    if (this._last.fpv !== isFpv || this._last.analog !== isAnalog) {
      this._last.fpv = isFpv;
      this._last.analog = isAnalog;
      this.hud.classList.toggle('is-fpv', isFpv);
      this.hud.classList.toggle('is-analog', isAnalog);
      if (this.el.fpvOverlay) this.el.fpvOverlay.style.display = isFpv ? '' : 'none';
    }
    if (this._last.ground !== isGround) {
      this._last.ground = isGround;
      this.hud.classList.toggle('is-ground', isGround);
      if (this.el.groundPill) this.el.groundPill.classList.toggle('hidden', !isGround);
    }
    setText(this.el.groundStation, stationLabel || '—');

    // Pérdida
    const stall = !crashed && !tele.onGround && tele.stallFactor < 0.9;
    setClass(this.el.stall, 'hidden', !stall);

    // Telemetría principal
    const kmh = Math.round(tele.speedKmh);
    const ms = Math.round(tele.speed * METERS_PER_UNIT * 10) / 10;
    const alt = Math.round(tele.altitude * METERS_PER_UNIT);
    const vs = tele.vspeed * METERS_PER_UNIT;
    const arrow = vs > 0.4 ? '↑' : vs < -0.4 ? '↓' : '→';
    const vario = `${arrow} ${fmt.dec1(Math.abs(vs))} m/s`;
    const thrPct = Math.round(clamp(tele.throttle, 0, 1) * 100);
    const batPct = Math.round(clamp(battery, 0, 1) * 100);
    const timeStr = formatTime(flightTime);
    const acro = tele.mode === 'acro';
    const vtolTag = tele.vtol && tele.vehicleMode ? (tele.vehicleMode === 'mr' ? 'MR' : 'FW') : null;
    const vtolPrefix = vtolTag ? `${vtolTag} · ` : '';

    setText(this.el.speed, kmh);
    setText(this.el.ms, `${fmt.dec1(ms)} m/s`);
    setText(this.el.alt, alt);
    setText(this.el.vario, vario);
    setText(this.el.thrVal, `${thrPct}%`);
    setWidth(this.el.thrBar, thrPct);
    setText(this.el.batVal, `${batPct}%`);
    setWidth(this.el.batBar, batPct);
    const batClass = battery > 0.4 ? 'ok' : battery > 0.18 ? 'mid' : 'low';
    if (this.el.batBar && this.el.batBar.className !== batClass) this.el.batBar.className = batClass;
    setText(this.el.time, timeStr);
    setText(this.el.modeMini, `${vtolPrefix}${acro ? 'Acro' : 'Estabilizado'}`);

    // Chip de modo
    setText(this.el.hudMode, `${vtolPrefix}${acro ? 'ACRO' : 'ESTABILIZADO'}`);
    setClass(this.el.hudMode, 'acro', acro);
    setClass(this.el.hudMode, 'mr', tele.vtol && tele.vehicleMode === 'mr');

    // OSD FPV
    setText(this.el.osdSpeed, kmh);
    setText(this.el.osdAlt, alt);
    setText(this.el.osdThr, `${thrPct}%`);
    setText(this.el.osdTime, timeStr);
    setWidth(this.el.osdThrBar, thrPct);

    // Minimapa + posición
    setText(this.el.miniPos, `X ${Math.round(tele.x)} · Z ${Math.round(tele.z)}`);

    // Instrumentos en canvas
    this._drawAttitude(tele, time);
    this._drawCompass(tele);
    this._drawMinimap(tele, pilot, time);
  }

  /* ------------------------------ Crash UI ------------------------------ */

  showCrash({ reason, text, flightTime, maxSpeedKmh, planeName }) {
    const reasonLabels = {
      impacto: 'Impacto contra el terreno',
      agua: 'Cayó al agua',
      obstáculo: 'Colisión con un obstáculo',
    };
    setText(this.el.crashReason, reasonLabels[reason] || 'Accidente');
    setText(this.el.crashText, text || '');
    setText(this.el.crashTime, formatTime(flightTime));
    setText(this.el.crashMax, `${Math.round(maxSpeedKmh)} km/h`);
    setText(this.el.crashPlane, planeName);
    this.el.crashOverlay.classList.remove('hidden');
  }

  hideCrash() {
    this.el.crashOverlay.classList.add('hidden');
  }
}

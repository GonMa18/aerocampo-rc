import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.anisotropy ?? 8;
  if (opts.wrap) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(opts.wrap[0], opts.wrap[1]);
  }
  t.needsUpdate = true;
  return t;
}

function speckle(ctx, w, h, rng, count, alpha = 0.08, light = false) {
  for (let i = 0; i < count; i++) {
    const g = light ? 220 + Math.floor(rng() * 35) : Math.floor(rng() * 50);
    ctx.fillStyle = `rgba(${g},${g},${g},${alpha * (0.4 + rng())})`;
    const s = 1 + rng() * 3;
    ctx.fillRect(rng() * w, rng() * h, s, s);
  }
}

export function makeRunwayTexture() {
  return canvasTex(768, 4096, (ctx, w, h) => {
    const rng = mulberry32(3600);
    ctx.fillStyle = '#3b3f46';
    ctx.fillRect(0, 0, w, h);
    // large tonal patches
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(${rng() > 0.5 ? 255 : 0},${rng() > 0.5 ? 255 : 0},255,0.025)`;
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, 40 + rng() * 130, 80 + rng() * 260, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    speckle(ctx, w, h, rng, 18000, 0.12, true);
    speckle(ctx, w, h, rng, 12000, 0.16, false);
    // rubber marks near thresholds
    for (const end of [0.04, 0.12, 0.88, 0.96]) {
      for (let i = 0; i < 25; i++) {
        ctx.fillStyle = `rgba(15,15,18,${0.05 + rng() * 0.08})`;
        ctx.fillRect(w * (0.2 + rng() * 0.6), h * (end + (rng() - 0.5) * 0.03), 4 + rng() * 8, 30 + rng() * 90);
      }
    }
    // px per meter: 30m wide -> 768 => 25.6 px/m ; 540m long -> 4096 => 7.585 px/m
    const mx = w / 30;
    const mz = h / 540;
    const line = (x0, z0, x1, z1, px, dash) => {
      ctx.strokeStyle = '#eef1f4';
      ctx.lineWidth = px;
      ctx.setLineDash(dash || []);
      ctx.beginPath();
      ctx.moveTo(x0, z0);
      ctx.lineTo(x1, z1);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    // edge lines: 1.0 m inside edges
    line(mx * 1.1, 0, mx * 1.1, h, 0.75);
    line(w - mx * 1.1, 0, w - mx * 1.1, h, 0.75);
    // centreline dashes 30m dash / 20m gap, 0.9m wide
    ctx.fillStyle = '#f1f4f7';
    const cw = 0.9 * mx;
    for (let z = 22; z < 518; z += 50) {
      const y0 = z * mz;
      ctx.fillRect(w / 2 - cw / 2, y0, cw, 30 * mz);
    }
    // Threshold piano keys (both ends): 8 stripes, 1.8m wide, 30m long
    const keys = (fromSouth) => {
      for (let i = 0; i < 8; i++) {
        const x = mx * (4.0 + i * 2.75);
        const y = fromSouth ? h - 38 * mz : 8 * mz;
        ctx.fillRect(x - 0.9 * mx, y, 1.8 * mx, 30 * mz);
      }
    };
    keys(true);
    keys(false);
    // Aiming point blocks: 3m wide x 18m long at 150m from each threshold
    for (const fromSouth of [true, false]) {
      for (const sx of [-1, 1]) {
        const x = w / 2 + sx * 6.5 * mx;
        const y = fromSouth ? h - 150 * mz - 9 * mz : 150 * mz - 9 * mz;
        ctx.fillRect(x - 1.75 * mx, y, 3.5 * mx, 20 * mz);
      }
    }
    // Touchdown zone markers
    for (const fromSouth of [true, false]) {
      for (const dist of [75, 120]) {
        for (const sx of [-1, 1]) {
          const x = w / 2 + sx * 8.5 * mx;
          const y = (fromSouth ? 540 - dist : dist) * mz - 6 * mz;
          ctx.fillRect(x - 0.9 * mx, y, 1.8 * mx, 12 * mz);
        }
      }
    }
    // Runway numbers: 36 at the south end (bottom), 18 at north end (top, rotated)
    const drawNumber = (txt, cy, flip) => {
      ctx.save();
      ctx.translate(w / 2, cy);
      if (flip) ctx.rotate(Math.PI);
      ctx.fillStyle = '#f3f5f8';
      ctx.font = `900 ${Math.round(11 * mx)}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    };
    drawNumber('36', h - 70 * mz, false);
    drawNumber('18', 68 * mz, true);
    // subtle edge grime
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.35)');
    grad.addColorStop(0.06, 'rgba(0,0,0,0)');
    grad.addColorStop(0.94, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }, { anisotropy: 16 });
}

export function makeGrassTexture() {
  return canvasTex(2048, 2048, (ctx, w, h) => {
    const rng = mulberry32(991);
    ctx.fillStyle = '#79a94e';
    ctx.fillRect(0, 0, w, h);
    // broad tonal patches
    const baseCols = ['#6f9f46', '#83b354', '#74a649', '#8cbb5c', '#669742', '#7fae50'];
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = baseCols[Math.floor(rng() * baseCols.length)];
      ctx.globalAlpha = 0.35 + rng() * 0.3;
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, 40 + rng() * 170, 25 + rng() * 110, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // mowing stripes (runway direction: vertical on canvas)
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.055)' : 'rgba(0,40,0,0.06)';
      ctx.fillRect((i / 36) * w, 0, w / 36, h);
    }
    // mown grass around runway: slightly lighter strip in centre
    const gr = ctx.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(255,255,200,0)');
    gr.addColorStop(0.42, 'rgba(255,255,190,0.07)');
    gr.addColorStop(0.58, 'rgba(255,255,190,0.07)');
    gr.addColorStop(1, 'rgba(255,255,200,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
    // grass blade noise
    for (let i = 0; i < 42000; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const light = rng() > 0.5;
      ctx.fillStyle = light ? `rgba(210,235,140,${0.05 + rng() * 0.1})` : `rgba(20,60,15,${0.06 + rng() * 0.12})`;
      ctx.fillRect(x, y, 1 + rng() * 2, 2 + rng() * 4);
    }
    // worn dirt patches near thresholds / taxiway
    for (let i = 0; i < 28; i++) {
      ctx.fillStyle = `rgba(140,115,72,${0.12 + rng() * 0.14})`;
      ctx.beginPath();
      ctx.ellipse(0.47 * w + (rng() - 0.5) * 0.14 * w, (0.12 + rng() * 0.76) * h, 14 + rng() * 45, 9 + rng() * 22, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // tiny flowers
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,252,220,0.55)' : 'rgba(255,225,110,0.45)';
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 1 + rng() * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { anisotropy: 8 });
}

export function makeAsphaltTexture() {
  return canvasTex(256, 2048, (ctx, w, h) => {
    const rng = mulberry32(444);
    ctx.fillStyle = '#4a4e55';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 7000, 0.1, true);
    speckle(ctx, w, h, rng, 5000, 0.12, false);
    // yellow centreline
    ctx.fillStyle = '#f2c230';
    ctx.fillRect(w / 2 - 4, 0, 8, h);
    // edge lines subtle
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(10, 0, 4, h);
    ctx.fillRect(w - 14, 0, 4, h);
  }, { anisotropy: 8 });
}

export function makeConcreteTexture() {
  return canvasTex(1024, 1024, (ctx, w, h) => {
    const rng = mulberry32(118);
    ctx.fillStyle = '#9aa0a6';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(${rng() > 0.5 ? 255 : 30},${rng() > 0.5 ? 255 : 30},${rng() > 0.5 ? 255 : 30},0.035)`;
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, 30 + rng() * 140, 20 + rng() * 90, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    speckle(ctx, w, h, rng, 9000, 0.08, true);
    speckle(ctx, w, h, rng, 6000, 0.1, false);
    // slab joints
    ctx.strokeStyle = 'rgba(40,44,50,0.45)';
    ctx.lineWidth = 3;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo((i / 4) * w, 0); ctx.lineTo((i / 4) * w, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (i / 4) * h); ctx.lineTo(w, (i / 4) * h); ctx.stroke();
    }
  }, { anisotropy: 8 });
}

export function makePadTexture(kind = 'drone') {
  return canvasTex(1024, 1024, (ctx, w, h) => {
    const rng = mulberry32(kind === 'drone' ? 77 : 78);
    ctx.fillStyle = '#a7adb3';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 8000, 0.08, true);
    speckle(ctx, w, h, rng, 5000, 0.1, false);
    ctx.strokeStyle = 'rgba(50,55,60,0.4)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    if (kind === 'drone') {
      // big landing circle + H in centre
      const cx = w / 2;
      const cy = h / 2;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 30;
      ctx.beginPath();
      ctx.arc(cx, cy, 190, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 26;
      ctx.setLineDash([46, 30]);
      ctx.beginPath();
      ctx.arc(cx, cy, 235, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 230px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('H', cx, cy + 12);
      // corner letters
      ctx.font = '800 54px Arial';
      ctx.fillStyle = '#1e293b';
      ctx.fillText('DRONÓDROMO', cx, 92);
      // 4 small pads circles
      const pts = [[140, 140], [w - 140, 140], [140, h - 140], [w - 140, h - 140]];
      ctx.strokeStyle = 'rgba(30,41,59,0.55)';
      ctx.lineWidth = 8;
      for (const [x, y] of pts) {
        ctx.beginPath(); ctx.arc(x, y, 62, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - 24, y); ctx.lineTo(x + 24, y); ctx.moveTo(x, y - 24); ctx.lineTo(x, y + 24); ctx.stroke();
      }
    } else {
      // FPV pad
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 24;
      ctx.strokeRect(60, 60, w - 120, h - 120);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 10;
      ctx.setLineDash([26, 18]);
      ctx.strokeRect(105, 105, w - 210, h - 210);
      ctx.setLineDash([]);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 200px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FPV', w / 2, h / 2 + 8);
      ctx.font = '800 46px Arial';
      ctx.fillStyle = '#1e293b';
      ctx.fillText('ZONA DE CARRERAS', w / 2, h - 66);
    }
  }, { anisotropy: 8 });
}

export function makeSignTexture(text, { bg = '#0f2742', fg = '#8ff3ff', accent = '#ff9f43', w = 1024, h = 256, sub = '' } = {}) {
  return canvasTex(w, h, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, bg);
    grad.addColorStop(1, '#07131f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(h * (sub ? 0.44 : 0.52))}px Arial, Helvetica, sans-serif`;
    ctx.fillText(text, w / 2, h * (sub ? 0.42 : 0.52));
    if (sub) {
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(h * 0.17)}px Arial, Helvetica, sans-serif`;
      ctx.fillText(sub, w / 2, h * 0.78);
    }
  }, { anisotropy: 8 });
}

export function makeGateSign(num, color) {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = color;
    ctx.font = '900 170px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(num), w / 2, h / 2 + 8);
  });
}

export function makeMarkerTexture(label) {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 62px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 4);
  });
}

export function makeContainerTexture(color) {
  return canvasTex(512, 256, (ctx, w, h) => {
    const rng = mulberry32(color.length * 31);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 26) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x, 0, 7, h);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(x + 9, 0, 5, h);
    }
    // grime + id text
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = `rgba(30,20,10,${0.04 + rng() * 0.08})`;
      ctx.fillRect(rng() * w, rng() * h, 20 + rng() * 90, 3 + rng() * 9);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '900 44px Arial';
    ctx.fillText('AERO ' + (100 + Math.floor(rng() * 800)), 36, 70);
    ctx.font = '700 22px Arial';
    ctx.fillText('RC CARGO · 22G1', 38, 104);
  });
}

export function makeGlassTexture() {
  return canvasTex(512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#8ecae6');
    grad.addColorStop(0.45, '#3d7ea6');
    grad.addColorStop(1, '#17324d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // mullions
    ctx.fillStyle = '#1f2937';
    for (let x = 0; x <= w; x += 85) ctx.fillRect(x - 4, 0, 8, h);
    ctx.fillRect(0, h / 2 - 4, w, 8);
    // sky reflection streaks
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(90, 0); ctx.lineTo(40, h); ctx.lineTo(-30, h); ctx.fill();
    ctx.beginPath(); ctx.moveTo(140, 0); ctx.lineTo(165, 0); ctx.lineTo(115, h); ctx.lineTo(90, h); ctx.fill();
  });
}

export function makeDisplayTexture() {
  return canvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#07131f';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#22d3ee';
    ctx.font = '900 54px Arial';
    ctx.fillText('AEROCAMPO RC', 34, 80);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 26px Arial';
    ctx.fillText('VUELO LIBRE · DRONÓDROMO', 34, 126);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(34, 150, 240, 12);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 22px Arial';
    ctx.fillText('PISTA 36/18 · 540 m', 34, 204);
  });
}

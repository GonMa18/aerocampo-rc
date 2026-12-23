/**
 * Efecto de señal de vídeo analógico FPV real: ruido de estática en bandas,
 * roturas y saltos horizontales de la imagen (tearing), barras de señal perdida,
 * desplazamiento de color (chroma), bandas rodantes y micro-temblor de imagen.
 *
 * Se dibuja en un canvas 2D superpuesto al canvas WebGL y copia trozos de la
 * escena real ya renderizada para simular la pérdida de señal.
 */
export class AnalogFX {
  constructor(canvas, sceneCanvas, hud) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sceneCanvas = sceneCanvas;
    this.hud = hud;
    this.w = 0;
    this.h = 0;
    this.wasActive = false;
    this.bands = [];
    this.vtears = [];
    this.smudges = [];
    this.rollY = 0;
    this.rollActive = false;
    this.rollCooldown = 1.5 + Math.random() * 3.5;
    this.rollH = 0.16;
    this.rollSpeed = 0;
    this.dropout = 0;
    this.dropoutAlpha = 0;
    this.vslip = 0;
    this.vslipOffset = 0;
    this.tearAcc = 0;
    this.bigAcc = 0;
    this.vtearAcc = 0;
    this.smudgeAcc = 0;
    this.chromaAcc = 0;
    this.lineAcc = 0;
    this.frameFlip = 0;
    this.chromaTime = 0;

    // Mosaicos de ruido: blanco/gris (nieve) y coloreado (chroma).
    this.noiseTile = this._makeNoiseTile(false);
    this.chromaTile = this._makeNoiseTile(true);
    this.noisePattern = this.ctx.createPattern(this.noiseTile, 'repeat');
    this.chromaPattern = this.ctx.createPattern(this.chromaTile, 'repeat');
  }

  _makeNoiseTile(chroma) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 32;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (chroma) {
        const pick = Math.random();
        if (pick < 0.45) { d[i] = 255; d[i + 1] = 30 + Math.random() * 120; d[i + 2] = 30 + Math.random() * 120; }
        else if (pick < 0.7) { d[i] = 30 + Math.random() * 120; d[i + 1] = 255; d[i + 2] = 40 + Math.random() * 140; }
        else if (pick < 0.95) { d[i] = 40 + Math.random() * 120; d[i + 1] = 60 + Math.random() * 140; d[i + 2] = 255; }
        else { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; }
        d[i + 3] = 120 + Math.random() * 135;
      } else {
        const v = Math.random() < 0.5 ? Math.random() * 90 : 150 + Math.random() * 105;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 150 + Math.random() * 105;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  _ensureSize() {
    const cw = this.sceneCanvas.clientWidth || window.innerWidth;
    const ch = this.sceneCanvas.clientHeight || window.innerHeight;
    if (cw !== this.w || ch !== this.h) {
      this.w = cw;
      this.h = ch;
      this.canvas.width = cw;
      this.canvas.height = ch;
      this.ctx.imageSmoothingEnabled = false;
    }
  }

  /**
   * Zonas aleatorias de cambio de color: se construye un mapa de tinte de baja resolución
   * (tono variable por zona + tinte global suave) y se mezcla con el color de la imagen
   * real conservando su luminosidad (composición 'color' sobre el canvas, no un filtro CSS).
   */
  _applyChroma(ctx, w, h, s, rb, t, src, sw, sh) {
    // Mapa de brillo a baja resolución para detectar bordes/detalle (follaje, objetos)
    const mw = Math.max(40, Math.ceil(w / 10));
    const mh = Math.max(32, Math.ceil(h / 10));
    if (!this.lumCanvas) {
      this.lumCanvas = document.createElement('canvas');
      this.lumCtx = this.lumCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (this.lumCanvas.width !== mw || this.lumCanvas.height !== mh) {
      this.lumCanvas.width = mw;
      this.lumCanvas.height = mh;
    }
    const lctx = this.lumCtx;
    lctx.imageSmoothingEnabled = true;
    lctx.drawImage(src, 0, 0, mw, mh);
    const lum = lctx.getImageData(0, 0, mw, mh).data;
    const L = (x, y) => {
      const cx = Math.max(0, Math.min(mw - 1, x));
      const cy = Math.max(0, Math.min(mh - 1, y));
      const i = (cy * mw + cx) * 4;
      return lum[i] * 0.299 + lum[i + 1] * 0.587 + lum[i + 2] * 0.114;
    };
    // Aparición por rachas que evolucionan despacio: momentos con pocos cambios y momentos con más
    const burst = 0.25 + 0.75 * this._noise(t * 0.45 + 2.7, 8.3);
    // Velo de color general suave y cambiante (a veces se nota magenta/verdoso en toda la imagen)
    const castHue = (this._noise(t * 0.12 + 4.4, 1.9) * 360 + 360) % 360;
    const castA = rb * (0.04 + 0.16 * burst) * (0.5 + 0.5 * s);
    if (castA > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = Math.min(0.5, castA);
      ctx.fillStyle = `hsl(${castHue.toFixed(0)}, 78%, 56%)`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    // Píxeles/esquirlas de color (chroma noise) sobre zonas con detalle o bordes, como en FPV
    // analógico real. La barra Arcoíris regula a la vez CUÁNTO y CON QUÉ FRECUENCIA aparecen.
    const attempts = Math.floor(rb * (90 + 700 * burst) * (0.35 + 0.65 * s));
    for (let i = 0; i < attempts; i++) {
      const gx = Math.floor(Math.random() * mw);
      const gy = Math.floor(Math.random() * mh);
      const c = L(gx, gy);
      const edge = Math.abs(L(gx + 1, gy) - c) + Math.abs(L(gx, gy + 1) - c)
        + Math.abs(L(gx - 1, gy) - c) + Math.abs(L(gx, gy - 1) - c);
      if (Math.random() > Math.min(1, edge / 70)) continue;
      const px = Math.max(0, Math.min(w - 2, ((gx + Math.random()) / mw) * w));
      const py = Math.max(0, Math.min(h - 2, ((gy + Math.random()) / mh) * h));
      const pw = 1 + Math.random() * 3.2;
      const ph = 1 + Math.random() * 2.4;
      const hue = Math.floor(Math.random() * 360);
      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();
      ctx.drawImage(src, (px / w) * sw, (py / h) * sh, Math.max(1, (pw / w) * sw), Math.max(1, (ph / h) * sh), px, py, pw, ph);
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.45 + 0.55 * rb * (0.4 + 0.6 * Math.random());
      ctx.fillStyle = `hsl(${hue}, 92%, 56%)`;
      ctx.fillRect(px, py, pw, ph);
      ctx.restore();
    }
  }

  /** Ruido de valor 2D suave (para que las zonas coloreadas formen manchas orgánicas, no cuadros sueltos). */
  _hash(ix, iy) {
    const s = Math.sin(ix * 127.1 + iy * 311.7 + 17.13) * 43758.5453;
    return s - Math.floor(s);
  }
  _noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = this._hash(ix, iy), b = this._hash(ix + 1, iy);
    const c = this._hash(ix, iy + 1), d = this._hash(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  _fillNoise(ctx, x, y, w, h, alpha, chroma = false) {
    if (alpha <= 0.01 || w <= 0 || h <= 0) return;
    const pattern = chroma ? this.chromaPattern : this.noisePattern;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.translate(Math.floor(Math.random() * 128), Math.floor(Math.random() * 32));
    ctx.fillStyle = pattern;
    ctx.fillRect(x - 128, y - 32, w + 256, h + 64);
    ctx.restore();
  }

  _spawnBand(h, level, rainbow, kind) {
    const w = this.w;
    const rand = Math.random;
    if (kind === 'thin') {
      this.bands.push({
        y: rand() * h,
        h: 1 + rand() * 7,
        ttl: 0.03 + rand() * 0.1,
        shift: (rand() * 2 - 1) * w * (0.03 + 0.13 * level),
        noise: 0.35 + rand() * 0.55,
        chroma: rand() * (0.35 + 0.65 * rainbow),
        hue: rand() * 360,
        dark: false,
        big: false,
      });
    } else if (kind === 'big') {
      const bh = 4 + rand() * rand() * (24 + 56 * level);
      this.bands.push({
        y: rand() * (h - bh),
        h: bh,
        ttl: 0.05 + rand() * (0.08 + 0.16 * level),
        shift: (rand() * 2 - 1) * w * (0.05 + 0.25 * level),
        noise: 0.5 + rand() * 0.5,
        chroma: (0.4 + rand() * 0.6) * rainbow,
        hue: rand() * 360,
        dark: rand() < 0.25,
        big: true,
      });
    } else {
      const bh = (0.25 + rand() * 0.28) * h;
      this.bands.push({
        y: rand() * Math.max(1, h - bh),
        h: bh,
        ttl: 0.06 + rand() * 0.09,
        shift: (rand() * 2 - 1) * w * 0.35,
        noise: 1,
        chroma: rainbow,
        hue: rand() * 360,
        dark: true,
        big: true,
        full: true,
      });
    }
  }

  update(dt, { active = false, level = 0.5, rainbow = 0.35 } = {}) {
    const ctx = this.ctx;
    const canvas = this.canvas;
    if (!active) {
      if (this.wasActive) {
        ctx.clearRect(0, 0, this.w, this.h);
        this.sceneCanvas.style.transform = '';
        this.sceneCanvas.style.filter = '';
        this.bands.length = 0;
        this.vtears.length = 0;
        this.smudges.length = 0;
        this.dropout = 0;
        this.vslip = 0;
        this.rollActive = false;
        this.rollCooldown = 1.5 + Math.random() * 3.5;
      }
      this.wasActive = false;
      return;
    }
    this.wasActive = true;
    this._ensureSize();
    const w = this.w;
    const h = this.h;
    const s = Math.max(0, Math.min(1, level));
    const rb = Math.max(0, Math.min(1, rainbow));
    const rand = Math.random;
    const src = this.sceneCanvas;
    const sw = src.width;
    const sh = src.height;
    if (!sw || !sh) return;

    this.frameFlip ^= 1;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);

    // 0) Micro-temblor y saltos de sincronía vertical: se dibuja la imagen real con el
    //    desplazamiento aplicado en el propio canvas (efecto de señal, no filtro CSS).
    this.chromaTime += dt;
    if (this.vslip > 0) {
      this.vslip -= dt;
    } else if (rand() < dt * (0.08 + 0.5 * s)) {
      this.vslip = 0.05 + rand() * 0.08;
      this.vslipOffset = (rand() * 2 - 1) * (8 + 34 * rand());
    }
    const jx = (rand() * 2 - 1) * (0.5 + 4.5 * s);
    const jy = this.vslip > 0 ? this.vslipOffset : 0;
    const over = 8;
    ctx.drawImage(src, 0, 0, sw, sh, -over + jx, -over + jy, w + over * 2, h + over * 2);

    // 0b) Cambio de color físico sobre los píxeles reales de la imagen: zonas orgánicas
    //     aleatorias que se recolorean (tono/saturación) manteniendo el brillo, más un
    //     ligero tinte general en toda la pantalla.
    if (rb > 0.03) this._applyChroma(ctx, w, h, s, rb, this.chromaTime, src, sw, sh);

    // 2) Generar bandas de rotura / pérdida de señal
    // Líneas finas de desgarro: muchas y repartidas por toda la imagen (no bloques aislados)
    this.tearAcc += dt * (2 + 9 * s);
    while (this.tearAcc > 1) {
      this.tearAcc -= 1;
      this._spawnBand(h, s, rb, 'thin');
    }
    // Bandas algo más anchas: pocas y suaves para no parecer recuadros que aparecen
    this.bigAcc += dt * (0.12 + 0.75 * s);
    while (this.bigAcc > 1) {
      this.bigAcc -= 1;
      this._spawnBand(h, s, rb, 'big');
    }
    // Pérdida total momentánea (pantalla de nieve) cuando la señal es mala
    if (this.dropout <= 0 && rand() < dt * (0.015 + 0.16 * s * (0.5 + rb))) {
      this.dropout = 0.05 + rand() * 0.12;
      this.dropoutAlpha = 0.5 + rand() * 0.35;
    }
    if (this.dropout > 0) this.dropout -= dt;
    // Desgarros verticales finos y dispersos
    this.vtearAcc += dt * (0.2 + 1.2 * s);
    while (this.vtearAcc > 1) {
      this.vtearAcc -= 1;
      const vw = 1 + rand() * rand() * (10 + 26 * s);
      const vh = h * (0.2 + rand() * 0.8);
      this.vtears.push({
        x: rand() * Math.max(1, w - vw),
        w: vw,
        h: vh,
        y: rand() * Math.max(1, h - vh),
        dx: (rand() * 2 - 1) * 18 * (0.4 + s),
        dy: (rand() * 2 - 1) * h * (0.04 + 0.14 * s),
        ttl: 0.04 + rand() * 0.1,
        chroma: rand() * (0.3 + 0.7 * rb),
        hue: rand() * 360,
      });
    }
    // Manchas de señal lavada / velada (zonas descoloridas o teñidas)
    this.smudgeAcc += dt * (0.15 + 0.8 * s);
    while (this.smudgeAcc > 1) {
      this.smudgeAcc -= 1;
      this.smudges.push({
        x: rand() * w,
        y: rand() * h,
        r: 40 + rand() * 160,
        ttl: 0.15 + rand() * 0.5,
        maxTtl: 0.65,
        kind: rand(),
        hue: rand() * 360,
      });
    }

    // 3) Dibujar bandas: trozo real de la imagen desplazado + ruido + tinta cromática
    for (let i = this.bands.length - 1; i >= 0; i--) {
      const b = this.bands[i];
      b.ttl -= dt;
      if (b.ttl <= 0) {
        this.bands.splice(i, 1);
        continue;
      }
      const y = b.y;
      const bh = b.h;
      const sy = (y / h) * sh;
      const shPart = Math.max(1, (bh / h) * sh);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y, w, bh);
      ctx.clip();

      // Hueco negro de señal perdida (parcial)
      if (b.dark) {
        ctx.fillStyle = 'rgba(0,0,0,0.78)';
        ctx.fillRect(0, y, w, bh);
      }

      // Copia de la imagen real desplazada horizontalmente (tearing)
      if (!b.full) {
        ctx.drawImage(src, 0, sy, sw, shPart, b.shift, y, w, bh);
        // Rellenar huecos laterales con ruido para que no se vea el fondo
        if (b.shift > 0.5) this._fillNoise(ctx, 0, y, Math.min(w, b.shift), bh, 0.75);
        else if (b.shift < -0.5) this._fillNoise(ctx, Math.max(0, w + b.shift), y, Math.min(w, -b.shift), bh, 0.75);
      }

      // Distorsión de color: segunda copia teñida/desplazada (chroma shift)
      if (rb > 0.03 && b.chroma > 0.05 && !b.full) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = Math.min(0.85, 0.3 + 0.55 * rb * b.chroma);
        ctx.filter = `hue-rotate(${b.hue.toFixed(0)}deg) saturate(${(2 + 5 * rb).toFixed(1)}) contrast(1.3)`;
        const dx2 = b.shift * (0.4 + 0.5 * rb) + (rand() * 2 - 1) * w * 0.06 * rb;
        ctx.drawImage(src, 0, sy, sw, shPart, dx2, y, w, bh);
        ctx.restore();
      }

      // Ruido de estática sobre la banda
      const nAlpha = b.full ? 0.9 : (0.2 + 0.62 * b.noise) * (0.45 + 0.55 * s);
      this._fillNoise(ctx, 0, y, w, bh, nAlpha);

      // Ruido cromático (motas de color) sobre la banda
      if (rb > 0.03 && b.chroma > 0.05) {
        this._fillNoise(ctx, 0, y, w, bh, 0.25 + 0.5 * rb * b.chroma, true);
      }
      ctx.restore();
    }

    // 3b) Roturas verticales: copia de columnas reales desplazadas en vertical/horizontal
    for (let i = this.vtears.length - 1; i >= 0; i--) {
      const v = this.vtears[i];
      v.ttl -= dt;
      if (v.ttl <= 0) {
        this.vtears.splice(i, 1);
        continue;
      }
      const sx = (v.x / w) * sw;
      const swPart = Math.max(1, (v.w / w) * sw);
      const sy = (v.y / h) * sh;
      const shPart = Math.max(1, (v.h / h) * sh);
      ctx.save();
      ctx.beginPath();
      ctx.rect(v.x, v.y, v.w, v.h);
      ctx.clip();
      ctx.drawImage(src, sx, sy, swPart, shPart, v.x + v.dx, v.y + v.dy, v.w, v.h);
      if (rb > 0.03 && v.chroma > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = Math.min(0.8, 0.25 + 0.55 * rb * v.chroma);
        ctx.filter = `hue-rotate(${v.hue.toFixed(0)}deg) saturate(${(2 + 5 * rb).toFixed(1)})`;
        ctx.drawImage(src, sx, sy, swPart, shPart, v.x + v.dx * 1.8, v.y + v.dy * 1.4, v.w, v.h);
        ctx.restore();
      }
      this._fillNoise(ctx, v.x, v.y, v.w, v.h, (0.12 + 0.35 * s) * (0.5 + rand()));
      if (rb > 0.05 && v.chroma > 0.1) this._fillNoise(ctx, v.x, v.y, v.w, v.h, 0.2 + 0.4 * rb * v.chroma, true);
      ctx.restore();
    }

    // 3c) Manchas de señal velada: zonas lavadas (blanco/cian) o teñidas de color
    for (let i = this.smudges.length - 1; i >= 0; i--) {
      const m = this.smudges[i];
      m.ttl -= dt;
      if (m.ttl <= 0) {
        this.smudges.splice(i, 1);
        continue;
      }
      const life = Math.min(1, m.ttl / 0.25);
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
      let col;
      if (m.kind < 0.55) {
        // lavado pálido/cian (imagen sobreexpuesta y sin color)
        col = `rgba(205, 235, 235, ${(0.16 * s * life).toFixed(3)})`;
        g.addColorStop(0, col);
        g.addColorStop(0.6, `rgba(190, 225, 235, ${(0.09 * s * life).toFixed(3)})`);
      } else if (m.kind < 0.8) {
        // velo cálido/naranja rojizo
        col = `rgba(255, 120, 70, ${(0.13 * s * life).toFixed(3)})`;
        g.addColorStop(0, col);
        g.addColorStop(0.6, `rgba(220, 90, 80, ${(0.07 * s * life).toFixed(3)})`);
      } else {
        // mancha de color (arcoíris) según nivel de chroma
        col = `hsla(${m.hue.toFixed(0)}, 95%, 62%, ${(0.12 * rb * life).toFixed(3)})`;
        g.addColorStop(0, col);
        g.addColorStop(0.6, `hsla(${(m.hue + 70).toFixed(0)}, 95%, 58%, ${(0.07 * rb * life).toFixed(3)})`);
      }
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, m.r * 1.25, m.r * 0.7, rand() * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3d) Fantasma/ghosting de la imagen y grano general (no uniforme: solo con señal degradada)
    if (s > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.22, 0.04 + 0.22 * s);
      const gdx = (rand() * 2 - 1) * (3 + 8 * s);
      const gdy = (rand() * 2 - 1) * (2 + 4 * s);
      ctx.drawImage(src, gdx, gdy, w, h);
      ctx.restore();
      // Grano general en toda la imagen (más señal degradada = más ruido mezclado en la escena)
      this._fillNoise(ctx, 0, 0, w, h, 0.05 + 0.26 * s);
    }

    // 3e) Confeti de ruido ("sal y pimienta") y motas cromáticas por toda la imagen
    const speckCount = Math.floor(30 + 280 * s + 180 * rb * (0.4 + 0.6 * s));
    for (let i = 0; i < speckCount; i++) {
      const px = rand() * w;
      const py = rand() * h;
      const pw = 1 + rand() * 2.4;
      const ph = 1 + rand() * 2;
      const pick = rand();
      if (pick < 0.45) {
        ctx.fillStyle = rand() < 0.6 ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.65)';
      } else if (pick < 0.75 && rb > 0.04) {
        ctx.fillStyle = `hsla(${(rand() * 360).toFixed(0)}, 95%, 62%, ${(0.45 + 0.45 * rb).toFixed(2)})`;
      } else {
        continue;
      }
      ctx.fillRect(px, py, pw, ph);
    }
    // Líneas horizontales finas de interferencia repartidas por todo el alto (aspecto general de señal)
    const scanCount = Math.floor(2 + 16 * s);
    for (let i = 0; i < scanCount; i++) {
      ctx.globalAlpha = 0.06 + 0.2 * s * (0.4 + rand() * 0.6);
      ctx.fillStyle = rand() < 0.6 ? '#dfeeff' : '#000';
      const ly = rand() * h;
      ctx.fillRect(rand() * w * 0.25, ly, w * (0.4 + rand() * 0.6), rand() < 0.3 ? 2 : 1);
    }
    ctx.globalAlpha = 1;
    // Pequeños trazos horizontales cromáticos desperdigados (chroma noise)
    if (rb > 0.03) {
      const dashCount = Math.floor(3 + 16 * rb * (0.4 + 0.6 * s));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < dashCount; i++) {
        ctx.globalAlpha = 0.3 + 0.45 * rb;
        ctx.fillStyle = `hsl(${(rand() * 360).toFixed(0)}, 95%, 60%)`;
        ctx.fillRect(rand() * w, rand() * h, 4 + rand() * 26, 1 + rand() * 2.2);
      }
      ctx.restore();
    }
    // 3f) Bandas verticales finas de desgarro/ruido ocasionales
    if (rand() < dt * (0.6 + 4 * s)) {
      const bx = rand() * w;
      const bw = 1 + rand() * 4;
      ctx.save();
      ctx.globalAlpha = 0.2 + 0.4 * s;
      ctx.fillStyle = rand() < 0.5 ? '#e8f6ff' : '#000';
      ctx.fillRect(bx, rand() * h * 0.2, bw, h * (0.3 + rand() * 0.7));
      ctx.restore();
    }

    // 4) Banda rodante de estática: aparece de vez en cuando, en momentos y con
    //    velocidad/grosor aleatorios (no un ciclo fijo ni siempre presente).
    this.rollCooldown -= dt;
    if (!this.rollActive && this.rollCooldown <= 0) {
      this.rollActive = true;
      this.rollH = 0.035 + rand() * 0.08;
      this.rollY = -(h * this.rollH) - 4;
      this.rollSpeed = h * (0.22 + rand() * 0.5) * (0.7 + 0.5 * s);
    }
    if (this.rollActive) {
      const barH = h * this.rollH;
      this.rollY += dt * this.rollSpeed;
      if (this.rollY > h + barH + 4) {
        this.rollActive = false;
        // Próximo pase tras un tiempo aleatorio (más probable con más Nieve)
        this.rollCooldown = (2.8 + rand() * 8.5) * (1.1 - 0.4 * s);
      } else {
        const ry = this.rollY;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, ry, w, barH);
        ctx.clip();
        const grad = ctx.createLinearGradient(0, ry, 0, ry + barH);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.42, `rgba(255,255,255,${(0.025 + 0.09 * s).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(255,255,255,${(0.05 + 0.14 * s).toFixed(3)})`);
        grad.addColorStop(0.58, `rgba(255,255,255,${(0.025 + 0.09 * s).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, ry, w, barH);
        this._fillNoise(ctx, 0, ry, w, barH, 0.03 + 0.14 * s);
        if (rb > 0.05) {
          ctx.globalCompositeOperation = 'screen';
          ctx.globalAlpha = 0.05 + 0.13 * rb;
          ctx.fillStyle = `hsl(${(this.frameFlip * 90 + 200) % 360}, 90%, 60%)`;
          ctx.fillRect(0, ry + barH * 0.5, w, Math.max(1, barH * 0.05));
        }
        ctx.restore();
      }
    }

    // 5) Líneas de sincronía horizontales brillantes sueltas
    this.lineAcc += dt * (5 + 22 * s);
    while (this.lineAcc > 1) {
      this.lineAcc -= 1;
      const ly = rand() * h;
      const lw = w * (0.15 + rand() * 0.85);
      const lx = rand() * (w - lw);
      ctx.globalAlpha = 0.2 + 0.5 * s;
      ctx.fillStyle = rand() < 0.5 ? '#ffffff' : '#9fd8ff';
      ctx.fillRect(lx, ly, lw, rand() < 0.2 ? 2 : 1);
    }
    ctx.globalAlpha = 1;

    // 6) Destellos de motas cromáticas y grupos de líneas RGB (chroma noise)
    this.chromaAcc += dt * (2 + 14 * rb * (0.4 + 0.6 * s));
    while (this.chromaAcc > 1) {
      this.chromaAcc -= 1;
      const cx = rand() * w;
      const cy = rand() * h;
      const cw = 3 + rand() * 26;
      const chh = 1 + rand() * 2.5;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.35 + 0.5 * rb;
      ctx.fillStyle = `hsl(${(rand() * 360).toFixed(0)}, 95%, 62%)`;
      ctx.fillRect(cx, cy, cw, chh);
      ctx.restore();
    }

    // 7) Pérdida total de señal: pantalla de nieve intensa unos fotogramas
    if (this.dropout > 0) {
      this._fillNoise(ctx, 0, 0, w, h, this.dropoutAlpha);
      if (rb > 0.05) this._fillNoise(ctx, 0, 0, w, h, 0.25 + 0.45 * rb, true);
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }
}

/** Convierte HSL (h,s,l en 0..1) a RGB 0..255. */
function hslToRgb(h, s, l) {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255)];
}

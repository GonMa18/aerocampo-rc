import { $, $$, esc, ICON_PLANE, ICON_DRONE, categoryLabel } from './dom.js';
import { AIRCRAFT, AIRCRAFT_BY_ID } from '../data/aircraft.js';
import { HangarPreview } from '../game/HangarPreview.js';
import { METERS_PER_UNIT } from '../utils/units.js';

/** Modal Hangar: lista filtrable de la flota + vista previa 3D + detalles. */
export class Hangar {
  constructor({ getActiveId, onUse }) {
    this.getActiveId = getActiveId;
    this.onUse = onUse;
    this.listEl = $('#hangar-list');
    this.filtersEl = $('#hangar-filters');
    this.useBtn = $('#btn-hangar-use');
    this.badge = $('#hangar-badge');
    this.isOpen = false;
    this.filter = 'all';
    this.previewId = null;

    this.filtersEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      this.setFilter(btn.dataset.filter);
    });

    this.listEl.addEventListener('click', (e) => {
      const card = e.target.closest('.hcard');
      if (!card) return;
      const id = card.dataset.id;
      if (!id || id === this.previewId) return;
      this.previewId = id;
      this._syncSelection();
      this._renderDetail();
      this.preview?.setAircraft(AIRCRAFT_BY_ID[id]);
    });

    this.useBtn.addEventListener('click', () => {
      if (!this.previewId || this.previewId === this.getActiveId()) return;
      this.onUse(this.previewId);
    });

    window.addEventListener('resize', () => {
      if (this.isOpen) this.preview?.resize();
    });
  }

  _ensurePreview() {
    if (!this.preview) this.preview = new HangarPreview($('#hangar-canvas'));
  }

  open() {
    this.isOpen = true;
    this.previewId = this.getActiveId();
    this.setFilter('all');
    this._renderDetail();
    this._ensurePreview();
    this.preview.setAircraft(AIRCRAFT_BY_ID[this.previewId]);
    this.preview.resize();
    requestAnimationFrame(() => {
      if (!this.isOpen) return;
      this.preview.resize();
      this.preview.start();
    });
  }

  close() {
    this.isOpen = false;
    this.preview?.stop();
  }

  setFilter(filter) {
    if (!['all', 'plane', 'drone'].includes(filter)) filter = 'all';
    this.filter = filter;
    for (const b of $$('button[data-filter]', this.filtersEl)) {
      b.classList.toggle('active', b.dataset.filter === filter);
    }
    this._renderList();
  }

  _visible() {
    return AIRCRAFT.filter((d) => this.filter === 'all' || d.category === this.filter);
  }

  _renderList() {
    const activeId = this.getActiveId();
    const cards = this._visible();
    if (!cards.length) {
      this.listEl.innerHTML = '<p class="axis-empty">No hay aeronaves en esta categoría.</p>';
      return;
    }
    this.listEl.innerHTML = cards
      .map((def) => {
        const drone = def.category === 'drone';
        const sel = def.id === this.previewId;
        return `<button class="hcard${drone ? ' drone' : ''}${sel ? ' selected' : ''}" data-id="${esc(def.id)}" role="option" aria-selected="${sel}" type="button">
          <span class="hcard-icon">${drone ? ICON_DRONE : ICON_PLANE}</span>
          <span class="hcard-main"><b>${esc(def.name)}</b><small>${esc(def.classLabel)}</small></span>
          <span class="hcard-right">
            <span class="hcard-lvl">${esc(def.levelLabel)}</span>
            ${def.id === activeId ? '<span class="hcard-inuse">En uso</span>' : ''}
          </span>
        </button>`;
      })
      .join('');
  }

  _syncSelection() {
    for (const card of $$('.hcard', this.listEl)) {
      const sel = card.dataset.id === this.previewId;
      card.classList.toggle('selected', sel);
      card.setAttribute('aria-selected', String(sel));
    }
  }

  _spawnNote(def) {
    const sp = def.spawn || {};
    if (sp.type === 'air') {
      const kmh = Math.round((sp.speed || 0) * METERS_PER_UNIT * 3.6);
      return `<b>Empieza en el aire</b> a ${Math.round((sp.altitude || 0) * METERS_PER_UNIT)} m de altitud y ${kmh} km/h. Despegue lanzado.`;
    }
    if (sp.type === 'pad') {
      return '<b>Despegue vertical</b> desde la plataforma de drones del aeródromo.';
    }
    return '<b>Despegue rodando</b> desde la pista 36 (cabecera sur), con 478 m reales (540 unidades) por delante.';
  }

  _renderDetail() {
    const def = AIRCRAFT_BY_ID[this.previewId];
    if (!def) return;
    const activeId = this.getActiveId();
    const drone = def.category === 'drone';

    const cat = $('#hangar-cat');
    cat.textContent = categoryLabel(def);
    cat.className = `chip${drone ? ' drone' : ''}`;
    const lvl = $('#hangar-level');
    lvl.textContent = def.levelLabel;
    $('#hangar-name').textContent = def.name;
    $('#hangar-class').textContent = def.classLabel;
    $('#hangar-tagline').textContent = def.tagline;
    $('#hangar-desc').textContent = def.description;

    const hi = $('#hangar-highlights');
    hi.innerHTML = def.highlights.map((h) => `<span class="tag">${esc(h)}</span>`).join('');

    const specs = $('#hangar-specs');
    specs.innerHTML = def.specs
      .map((s) => `<div class="spec"><span>${esc(s.label)}</span><b>${esc(s.value)}</b></div>`)
      .join('');

    $('#hangar-spawn-note').innerHTML = this._spawnNote(def);

    // Escenario
    this.badge.textContent = categoryLabel(def);
    this.badge.className = `stage-badge chip${drone ? ' drone' : ''}`;
    $('#hangar-stage-name').textContent = def.name;
    $('#hangar-stage-class').textContent = `${def.classLabel} · ${def.levelLabel}`;

    // Botón usar
    if (def.id === activeId) {
      this.useBtn.disabled = true;
      this.useBtn.textContent = '✓ En uso ahora mismo';
    } else {
      this.useBtn.disabled = false;
      this.useBtn.textContent = 'Usar este avión';
    }
  }
}

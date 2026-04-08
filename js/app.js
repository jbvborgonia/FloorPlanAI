// ============================================================
// APP.JS — Main application orchestrator
// ============================================================

import { FloorPlanDocument } from './geometry.js';
import { Renderer } from './renderer.js';
import { SnapSystem } from './snap.js';
import { HistoryManager } from './history.js';
import { AIParser } from './aiParser.js';
import { DXFExporter } from './dxfExporter.js';
import { TOOLS } from './tools.js';

class AuraArchApp {
  constructor() {
    this.doc = new FloorPlanDocument();
    this.renderer = null;
    this.snap = new SnapSystem();
    this.history = new HistoryManager(100);
    this.aiParser = new AIParser();
    this.exporter = new DXFExporter();

    this.state = {
      activeTool: 'select',
      tool: null,
      selectedIds: new Set(),
      selectionBox: null,
      toolPreview: null,
      snapPoint: null,
      snapType: null,
      cursorPos: null,
      showCrosshair: true,
      showGrid: true,
      isGenerating: false,
    };

    this._isPanning = false;
    this._middleDown = false;
    this._panLastX = 0;
    this._panLastY = 0;
  }

  // ── Init ────────────────────────────────────────────────────
  init() {
    const canvas = document.getElementById('cad-canvas');
    this.renderer = new Renderer(canvas);

    // Resize immediately
    this._resizeCanvas();
    window.addEventListener('resize', () => this._resizeCanvas());

    // Start with select tool
    this._setTool('wall');
    setTimeout(() => this._setTool('select'), 50);

    // Wire up canvas events
    canvas.addEventListener('mousedown',   e => this._onMouseDown(e));
    canvas.addEventListener('mousemove',   e => this._onMouseMove(e));
    canvas.addEventListener('mouseup',     e => this._onMouseUp(e));
    canvas.addEventListener('wheel',       e => this._onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('mouseleave',  () => { this.state.cursorPos = null; this.render(); });

    window.addEventListener('keydown', e => this._onKeyDown(e));
    window.addEventListener('keyup',   e => this._onKeyUp(e));

    // Wire up UI buttons
    this._wireToolbar();
    this._wireAIPanel();
    this._renderLayersList();
    this._wireExportButtons();
    this._wireFileButtons();

    // Save initial history snapshot
    this.saveHistory();

    // Initial render
    this.render();
    this._updateUndoRedoBtns();
    this._updateStatusBar();
    this._renderLayersList();

    console.log('AuraArch CAD initialized ✓');
  }

  // ── Canvas / Resize ─────────────────────────────────────────
  _resizeCanvas() {
    const container = document.getElementById('canvas-wrapper');
    if (!container) return;
    const rect = container.getBoundingClientRect();
    this.renderer.resize(rect.width, rect.height);
    this.render();
  }

  // ── Coordinate helpers ───────────────────────────────────────
  _canvasPoint(e) {
    const rect = this.renderer.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  _worldPoint(e) {
    const cp = this._canvasPoint(e);
    return this.renderer.canvasToWorld(cp.x, cp.y);
  }

  _snappedPoint(worldPoint) {
    return this.snap.findSnap(worldPoint, this.doc);
  }

  // ── Mouse events ─────────────────────────────────────────────
  _onMouseDown(e) {
    const wp = this._worldPoint(e);

    // Middle mouse button = pan
    if (e.button === 1) {
      this._middleDown = true;
      this._panLastX = e.clientX;
      this._panLastY = e.clientY;
      e.preventDefault(); return;
    }

    // Right click = cancel / pan
    if (e.button === 2) {
      if (this.state.activeTool !== 'select' && this.state.activeTool !== 'pan') {
        this.state.tool?.cancel?.();
      }
      this._isPanning = true;
      this._panLastX = e.clientX;
      this._panLastY = e.clientY;
      return;
    }

    const { point: snapped, type: snapType } = this._snappedPoint(wp);
    this.state.tool?.onMouseDown(e, wp, snapped);
    this.render();
  }

  _onMouseMove(e) {
    const wp = this._worldPoint(e);
    const { point: snapped, type: snapType } = this._snappedPoint(wp);
    this.state.snapPoint = snapped;
    this.state.snapType = snapType;
    this.state.cursorPos = wp;

    // Pan handlers
    if (this._middleDown || this._isPanning) {
      const dx = e.clientX - this._panLastX;
      const dy = e.clientY - this._panLastY;
      this.renderer.pan(dx, dy);
      this._panLastX = e.clientX;
      this._panLastY = e.clientY;
      this.render();
      this._updateStatusBar(wp);
      return;
    }

    // Update cursor style
    const cursor = this.state.tool?.getCursor?.(wp) ?? 'crosshair';
    this.renderer.canvas.style.cursor = cursor;

    this.state.tool?.onMouseMove(e, wp, snapped);
    this._updateStatusBar(wp);
    this.render();
  }

  _onMouseUp(e) {
    if (e.button === 1) { this._middleDown = false; return; }
    if (e.button === 2) { this._isPanning = false; return; }
    const wp = this._worldPoint(e);
    const { point: snapped } = this._snappedPoint(wp);
    this.state.tool?.onMouseUp(e, wp, snapped);
  }

  _onWheel(e) {
    e.preventDefault();
    const cp = this._canvasPoint(e);
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    this.renderer.zoomAt(cp.x, cp.y, factor);
    this._updateStatusBar();
    this.render();
  }

  _onKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    // Tool shortcuts
    const shortcuts = { 'v': 'select', 'w': 'wall', 'd': 'door', 'n': 'window', 'm': 'dimension', 'r': 'rectangle', 'p': 'pan' };
    if (shortcuts[e.key.toLowerCase()]) { this._setTool(shortcuts[e.key.toLowerCase()]); return; }

    // Undo/redo
    if (e.ctrlKey && e.key === 'z') { this.undo(); return; }
    if (e.ctrlKey && e.key === 'y') { this.redo(); return; }
    if (e.ctrlKey && e.key === 's') { e.preventDefault(); this._saveProject(); return; }
    if (e.ctrlKey && e.key === 'a') { e.preventDefault(); this._selectAll(); return; }

    // Escape
    if (e.key === 'Escape') {
      this.state.tool?.cancel?.();
      this.clearSelection();
      this.render();
    }

    // Delete
    if (e.key === 'Delete' || e.key === 'Backspace') {
      this.deleteSelected();
    }

    // Fit to view
    if (e.key === 'f' || e.key === 'F') {
      this.renderer.fitToDocument(this.doc);
      this.render();
    }

    this.state.tool?.onKeyDown?.(e);
  }

  _onKeyUp(e) {}

  // ── Tool Management ──────────────────────────────────────────
  _setTool(toolName) {
    this.state.tool?.cancel?.();
    this.state.activeTool = toolName;
    const ToolClass = TOOLS[toolName];
    if (ToolClass) this.state.tool = new ToolClass(this);
    else this.state.tool = null;
    this.state.toolPreview = null;

    // Update toolbar buttons
    document.querySelectorAll('.tool-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === toolName);
    });

    this._updateStatusBar();
  }

  // ── Selection ────────────────────────────────────────────────
  selectEntity(id) {
    this.state.selectedIds.add(id);
    const ent = this.doc.getEntity(id);
    if (ent) ent.selected = true;
    this.updatePropertiesPanel();
    this.render();
  }

  clearSelection() {
    this.doc.allEntities.forEach(e => e.selected = false);
    this.state.selectedIds.clear();
    this.updatePropertiesPanel();
    this.render();
  }

  _selectAll() {
    this.doc.allEntities.forEach(e => {
      const layer = this.doc.getLayer(e.layerId);
      if (layer?.visible && !layer?.locked) {
        this.state.selectedIds.add(e.id);
        e.selected = true;
      }
    });
    this.updatePropertiesPanel();
    this.render();
  }

  deleteSelected() {
    if (this.state.selectedIds.size === 0) return;
    for (const id of this.state.selectedIds) {
      this.doc.removeEntity(id);
    }
    this.clearSelection();
    this.saveHistory();
    this.render();
  }

  // ── History ──────────────────────────────────────────────────
  saveHistory() {
    this.history.push(this.history.snapshot(this.doc));
    this._updateUndoRedoBtns();
  }

  undo() {
    const snapshot = this.history.undo();
    if (snapshot) {
      this.doc = FloorPlanDocument.fromJSON(snapshot);
      this.clearSelection();
      this._renderLayersList();
      this.render();
    }
    this._updateUndoRedoBtns();
  }

  redo() {
    const snapshot = this.history.redo();
    if (snapshot) {
      this.doc = FloorPlanDocument.fromJSON(snapshot);
      this.clearSelection();
      this._renderLayersList();
      this.render();
    }
    this._updateUndoRedoBtns();
  }

  _updateUndoRedoBtns() {
    const undoBtn = document.getElementById('btn-undo');
    const redoBtn = document.getElementById('btn-redo');
    if (undoBtn) undoBtn.disabled = !this.history.canUndo();
    if (redoBtn) redoBtn.disabled = !this.history.canRedo();
  }

  // ── Render ───────────────────────────────────────────────────
  render() {
    if (!this.renderer) return;
    this.renderer.render({ ...this.state, doc: this.doc });
    // Hide/show empty state overlay
    const emptyState = document.getElementById('canvas-empty-state');
    if (emptyState) {
      const hasContent = this.doc.walls.length > 0 || this.doc.rooms.length > 0;
      emptyState.classList.toggle('hidden', hasContent);
    }
  }

  // ── Properties Panel ─────────────────────────────────────────
  updatePropertiesPanel() {
    const panel = document.getElementById('properties-content');
    if (!panel) return;

    const ids = [...this.state.selectedIds];
    if (ids.length === 0) {
      panel.innerHTML = `<div class="prop-empty">No selection<br><span>Click an object to edit its properties</span></div>`;
      return;
    }

    if (ids.length > 1) {
      panel.innerHTML = `<div class="prop-empty"><strong>${ids.length} objects selected</strong><br><span>Multi-selection active</span></div>`;
      return;
    }

    const ent = this.doc.getEntity(ids[0]);
    if (!ent) return;

    let html = `<div class="prop-title">${ent.type.toUpperCase()} <span class="prop-id">#${ent.id.slice(-6)}</span></div>`;
    html += `<div class="prop-group">`;

    if (ent.type === 'wall') {
      html += this._propRow('Start X', 'wall-sx', ent.start.x.toFixed(3), 'number', 'meters');
      html += this._propRow('Start Y', 'wall-sy', ent.start.y.toFixed(3), 'number', 'meters');
      html += this._propRow('End X',   'wall-ex', ent.end.x.toFixed(3),   'number', 'meters');
      html += this._propRow('End Y',   'wall-ey', ent.end.y.toFixed(3),   'number', 'meters');
      html += this._propRow('Thickness', 'wall-th', ent.thickness.toFixed(3), 'number', 'meters');
      html += `<div class="prop-stat"><span>Length</span><span>${ent.length.toFixed(3)} m</span></div>`;
    } else if (ent.type === 'door') {
      html += this._propRow('Position X', 'door-px', ent.position.x.toFixed(3), 'number', 'meters');
      html += this._propRow('Position Y', 'door-py', ent.position.y.toFixed(3), 'number', 'meters');
      html += this._propRow('Width',   'door-w', ent.width.toFixed(3), 'number', 'meters');
      html += this._propRow('Angle',   'door-a', (ent.angle * 180 / Math.PI).toFixed(1), 'number', 'degrees');
      html += this._propRow('Swing',   'door-sw', ent.swingAngle.toFixed(0), 'number', 'degrees');
    } else if (ent.type === 'window') {
      html += this._propRow('Position X', 'win-px', ent.position.x.toFixed(3), 'number', 'meters');
      html += this._propRow('Position Y', 'win-py', ent.position.y.toFixed(3), 'number', 'meters');
      html += this._propRow('Width',  'win-w', ent.width.toFixed(3), 'number', 'meters');
      html += this._propRow('Angle',  'win-a', (ent.angle * 180 / Math.PI).toFixed(1), 'number', 'degrees');
    } else if (ent.type === 'room') {
      html += this._propRow('Name', 'room-name', ent.name, 'text', '');
      html += `<div class="prop-stat"><span>Area</span><span>${ent.area.toFixed(2)} m²</span></div>`;
      html += `<div class="prop-stat"><span>Points</span><span>${ent.points.length}</span></div>`;
    } else if (ent.type === 'dimension') {
      html += `<div class="prop-stat"><span>Length</span><span>${ent.length.toFixed(3)} m</span></div>`;
      html += this._propRow('Offset', 'dim-offset', ent.offset.toFixed(2), 'number', 'meters');
    }

    // Layer selector
    html += `<div class="prop-row"><label>Layer</label><select id="prop-layer" onchange="window.app._setPropLayer(this.value)">`;
    for (const layer of this.doc.layers) {
      html += `<option value="${layer.id}" ${layer.id === ent.layerId ? 'selected' : ''}>${layer.name}</option>`;
    }
    html += `</select></div>`;
    html += `</div>`;

    // Apply button
    html += `<button class="prop-apply" onclick="window.app._applyProperties('${ent.id}')">Apply Changes</button>`;
    // Delete button
    html += `<button class="prop-delete" onclick="window.app.deleteSelected()">🗑 Delete</button>`;

    panel.innerHTML = html;
  }

  _propRow(label, id, value, type, unit) {
    return `<div class="prop-row"><label>${label}</label><div class="prop-input-wrap"><input id="prop-${id}" type="${type === 'number' ? 'number' : 'text'}" value="${value}" step="0.01"/><span class="prop-unit">${unit}</span></div></div>`;
  }

  _applyProperties(entId) {
    const ent = this.doc.getEntity(entId);
    if (!ent) return;

    const get = (id) => { const el = document.getElementById(`prop-${id}`); return el ? parseFloat(el.value) : null; };
    const getText = (id) => { const el = document.getElementById(`prop-${id}`); return el ? el.value : null; };

    if (ent.type === 'wall') {
      const sx = get('wall-sx'), sy = get('wall-sy'), ex = get('wall-ex'), ey = get('wall-ey'), th = get('wall-th');
      if (!isNaN(sx)) ent.start.x = sx; if (!isNaN(sy)) ent.start.y = sy;
      if (!isNaN(ex)) ent.end.x = ex; if (!isNaN(ey)) ent.end.y = ey;
      if (!isNaN(th) && th > 0) ent.thickness = th;
    } else if (ent.type === 'door') {
      const px = get('door-px'), py = get('door-py'), w = get('door-w'), a = get('door-a'), sw = get('door-sw');
      if (!isNaN(px)) ent.position.x = px; if (!isNaN(py)) ent.position.y = py;
      if (!isNaN(w) && w > 0) ent.width = w;
      if (!isNaN(a)) ent.angle = a * Math.PI / 180;
      if (!isNaN(sw)) ent.swingAngle = sw;
    } else if (ent.type === 'window') {
      const px = get('win-px'), py = get('win-py'), w = get('win-w'), a = get('win-a');
      if (!isNaN(px)) ent.position.x = px; if (!isNaN(py)) ent.position.y = py;
      if (!isNaN(w) && w > 0) ent.width = w;
      if (!isNaN(a)) ent.angle = a * Math.PI / 180;
    } else if (ent.type === 'room') {
      const name = getText('room-name');
      if (name) ent.name = name;
    } else if (ent.type === 'dimension') {
      const offset = get('dim-offset');
      if (!isNaN(offset)) ent.offset = offset;
    }
    this.saveHistory();
    this.render();
    this.updatePropertiesPanel();
  }

  _setPropLayer(layerId) {
    for (const id of this.state.selectedIds) {
      const ent = this.doc.getEntity(id);
      if (ent) ent.layerId = layerId;
    }
    this.render();
  }

  // ── Layers Panel ─────────────────────────────────────────────
  _renderLayersList() {
    const list = document.getElementById('layers-list');
    if (!list) return;

    list.innerHTML = this.doc.layers.map(layer => `
      <div class="layer-row${layer.locked ? ' locked' : ''}" data-layer="${layer.id}">
        <button class="layer-vis-btn ${layer.visible ? 'on' : 'off'}" onclick="window.app._toggleLayerVisibility('${layer.id}')" title="Toggle visibility">
          ${layer.visible ? '👁' : '🚫'}
        </button>
        <button class="layer-lock-btn ${layer.locked ? 'locked' : ''}" onclick="window.app._toggleLayerLock('${layer.id}')" title="Toggle lock">
          ${layer.locked ? '🔒' : '🔓'}
        </button>
        <div class="layer-color" style="background:${layer.color}" onclick="window.app._changeLayerColor('${layer.id}')"></div>
        <span class="layer-name">${layer.name}</span>
      </div>
    `).join('');
  }

  _toggleLayerVisibility(id) {
    const layer = this.doc.getLayer(id);
    if (layer) { layer.visible = !layer.visible; this._renderLayersList(); this.render(); }
  }

  _toggleLayerLock(id) {
    const layer = this.doc.getLayer(id);
    if (layer) { layer.locked = !layer.locked; this._renderLayersList(); }
  }

  _changeLayerColor(id) {
    const layer = this.doc.getLayer(id);
    if (!layer) return;
    const input = document.createElement('input');
    input.type = 'color'; input.value = layer.color;
    input.addEventListener('change', () => { layer.color = input.value; this._renderLayersList(); this.render(); });
    input.click();
  }

  // ── Status Bar ───────────────────────────────────────────────
  _updateStatusBar(worldPoint) {
    const scale = this.renderer.viewport.scale;
    const zoomPct = Math.round(scale / 80 * 100);
    document.getElementById('sb-zoom')?.setAttribute('textContent', `${zoomPct}%`);
    const zoomEl = document.getElementById('sb-zoom');
    if (zoomEl) zoomEl.textContent = `${zoomPct}%`;

    const toolEl = document.getElementById('sb-tool');
    if (toolEl) toolEl.textContent = (this.state.activeTool ?? 'select').toUpperCase();

    if (worldPoint) {
      const coordEl = document.getElementById('sb-coords');
      if (coordEl) coordEl.textContent = `X: ${worldPoint.x.toFixed(3)}  Y: ${worldPoint.y.toFixed(3)}`;
    }

    const snapEl = document.getElementById('sb-snap');
    if (snapEl && this.state.snapType) {
      snapEl.textContent = `SNAP: ${this.state.snapType.toUpperCase()}`;
    } else if (snapEl) {
      snapEl.textContent = '';
    }

    const selEl = document.getElementById('sb-sel');
    if (selEl) {
      const n = this.state.selectedIds.size;
      selEl.textContent = n > 0 ? `${n} selected` : '';
    }
  }

  // ── Toolbar Wiring ───────────────────────────────────────────
  _wireToolbar() {
    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => this._setTool(btn.dataset.tool));
    });

    document.getElementById('btn-undo')?.addEventListener('click', () => this.undo());
    document.getElementById('btn-redo')?.addEventListener('click', () => this.redo());
    document.getElementById('btn-fit')?.addEventListener('click',  () => { this.renderer.fitToDocument(this.doc); this.render(); });
    document.getElementById('btn-clear')?.addEventListener('click', () => {
      if (confirm('Clear the entire floor plan?')) { this.doc.clear(); this.clearSelection(); this.saveHistory(); this.render(); }
    });
    document.getElementById('btn-select-all')?.addEventListener('click', () => this._selectAll());

    // Snap toggles
    document.getElementById('snap-grid')?.addEventListener('change', e => { this.snap.snapToGrid = e.target.checked; });
    document.getElementById('snap-endpoint')?.addEventListener('change', e => { this.snap.snapToEndpoint = e.target.checked; });
    document.getElementById('snap-midpoint')?.addEventListener('change', e => { this.snap.snapToMidpoint = e.target.checked; });
    document.getElementById('snap-master')?.addEventListener('change', e => { this.snap.enabled = e.target.checked; });
  }

  // ── AI Panel ─────────────────────────────────────────────────
  _wireAIPanel() {
    const genBtn = document.getElementById('ai-generate-btn');
    const promptInput = document.getElementById('ai-prompt');

    genBtn?.addEventListener('click', () => this._generateFromPrompt());
    promptInput?.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.ctrlKey) this._generateFromPrompt();
    });
  }

  async _generateFromPrompt() {
    const promptInput = document.getElementById('ai-prompt');
    const text = promptInput?.value?.trim();
    if (!text) return;

    this.state.isGenerating = true;
    const genBtn = document.getElementById('ai-generate-btn');
    if (genBtn) { genBtn.disabled = true; genBtn.textContent = 'Generating…'; }

    // Show loader
    document.getElementById('canvas-loader')?.classList.remove('hidden');

    await new Promise(r => setTimeout(r, 800)); // UX delay

    try {
      const result = this.aiParser.parse(text);
      this.doc.walls.push(...result.walls);
      this.doc.doors.push(...result.doors);
      this.doc.windows.push(...result.windows);
      this.doc.rooms.push(...result.rooms);

      this.saveHistory();
      this.renderer.fitToDocument(this.doc);
      this.render();
      this._updateStats();
      this._renderLayersList();

      // Show success toast
      this._showToast(`✓ Generated ${result.walls.length} walls, ${result.rooms.length} rooms`, 'success');
    } catch (err) {
      console.error(err);
      this._showToast('⚠ Generation failed. Please try a different prompt.', 'error');
    } finally {
      this.state.isGenerating = false;
      if (genBtn) { genBtn.disabled = false; genBtn.textContent = '⚡ Generate'; }
      document.getElementById('canvas-loader')?.classList.add('hidden');
    }
  }

  _updateStats() {
    const el = id => document.getElementById(id);
    const walls = this.doc.walls.length;
    const doors = this.doc.doors.length;
    const windows = this.doc.windows.length;
    const rooms = this.doc.rooms.length;
    const totalArea = this.doc.rooms.reduce((s, r) => s + r.area, 0);

    if (el('stat-walls')) el('stat-walls').textContent = walls;
    if (el('stat-doors')) el('stat-doors').textContent = doors;
    if (el('stat-windows')) el('stat-windows').textContent = windows;
    if (el('stat-rooms')) el('stat-rooms').textContent = rooms;
    if (el('stat-area')) el('stat-area').textContent = `${totalArea.toFixed(1)} m²`;
  }

  // ── Export Buttons ───────────────────────────────────────────
  _wireExportButtons() {
    document.getElementById('export-dxf')?.addEventListener('click', () => {
      this.exporter.downloadDXF('AuraArch_FloorPlan.dxf', this.doc);
      this._showToast('✓ DXF exported successfully', 'success');
    });
    document.getElementById('export-svg')?.addEventListener('click', () => {
      this.exporter.downloadSVG('AuraArch_FloorPlan.svg', this.doc);
      this._showToast('✓ SVG exported', 'success');
    });
    document.getElementById('export-json')?.addEventListener('click', () => {
      this.exporter.downloadJSON('AuraArch_Project.json', this.doc);
      this._showToast('✓ Project saved as JSON', 'success');
    });
  }

  // ── File Buttons ─────────────────────────────────────────────
  _wireFileButtons() {
    document.getElementById('btn-new')?.addEventListener('click', () => {
      if (confirm('Create a new project? Unsaved changes will be lost.')) {
        this.doc = new FloorPlanDocument();
        this.clearSelection();
        this.saveHistory();
        this._renderLayersList();
        this._updateStats();
        this.render();
      }
    });

    document.getElementById('btn-open')?.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = '.json';
      input.onchange = async e => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const data = JSON.parse(text);
          this.doc = FloorPlanDocument.fromJSON(data);
          this.clearSelection();
          this.saveHistory();
          this.renderer.fitToDocument(this.doc);
          this._renderLayersList();
          this._updateStats();
          this.render();
          this._showToast('✓ Project loaded', 'success');
        } catch (err) {
          this._showToast('⚠ Could not load file', 'error');
        }
      };
      input.click();
    });
  }

  // ── Save Project ─────────────────────────────────────────────
  _saveProject() {
    this.exporter.downloadJSON('AuraArch_Project.json', this.doc);
    this._showToast('✓ Project saved', 'success');
  }

  // ── Toast notifications ──────────────────────────────────────
  _showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('visible'));
    setTimeout(() => {
      toast.classList.remove('visible');
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }
}

// ── Bootstrap ────────────────────────────────────────────────
const app = new AuraArchApp();
window.app = app;
document.addEventListener('DOMContentLoaded', () => app.init());

// ============================================================
// TOOLS.JS — All CAD tools (select, wall, door, window, etc.)
// ============================================================

import { Wall, Door, Window, DimensionLine, Room, Vec2 } from './geometry.js';

// Base tool class
class Tool {
  constructor(app) {
    this.app = app;
    this.cursor = 'crosshair';
  }
  onMouseDown(e, worldPoint, snapped) {}
  onMouseMove(e, worldPoint, snapped) {}
  onMouseUp(e, worldPoint, snapped) {}
  onKeyDown(e) {}
  cancel() {}
  getCursor(worldPoint) { return this.cursor; }
}

// --- SELECT TOOL ---
export class SelectTool extends Tool {
  constructor(app) {
    super(app);
    this.cursor = 'default';
    this._dragging = false;
    this._dragStart = null;
    this._moveStart = null;
    this._moveOriginals = [];
    this._boxSelecting = false;
    this._boxStart = null;
    this._hoveredId = null;
    this._dragMode = null; // 'move' | 'box'
    this._moveThreshold = 3; // px
    this._mouseDownPos = null;
  }

  onMouseDown(e, worldPoint, snapped) {
    this._mouseDownPos = { x: e.clientX, y: e.clientY };
    const entity = this.app.doc.getEntityAtPoint(worldPoint);

    if (entity) {
      if (!this.app.state.selectedIds.has(entity.id)) {
        if (!e.shiftKey) this.app.clearSelection();
        this.app.selectEntity(entity.id);
      }
      // Prepare for dragging the selection
      this._dragMode = 'move';
      this._dragStart = worldPoint;
      this._moveOriginals = [...this.app.state.selectedIds].map(id => {
        const ent = this.app.doc.getEntity(id);
        return ent ? { id, snapshot: JSON.parse(JSON.stringify(ent.toJSON())) } : null;
      }).filter(Boolean);
    } else {
      if (!e.shiftKey) this.app.clearSelection();
      this._dragMode = 'box';
      this._boxStart = worldPoint;
      this.app.state.selectionBox = { x1: worldPoint.x, y1: worldPoint.y, x2: worldPoint.x, y2: worldPoint.y };
    }
    this._dragging = true;
  }

  onMouseMove(e, worldPoint, snapped) {
    if (!this._dragging) {
      const entity = this.app.doc.getEntityAtPoint(worldPoint);
      this._hoveredId = entity?.id ?? null;
      return;
    }

    if (this._dragMode === 'move' && this._dragStart) {
      const moved = Math.abs(e.clientX - this._mouseDownPos.x) > this._moveThreshold ||
                    Math.abs(e.clientY - this._mouseDownPos.y) > this._moveThreshold;
      if (!moved) return;

      const dx = worldPoint.x - this._dragStart.x;
      const dy = worldPoint.y - this._dragStart.y;

      // Apply move delta to selected entities
      for (const { id, snapshot } of this._moveOriginals) {
        const ent = this.app.doc.getEntity(id);
        if (!ent) continue;
        if (ent.type === 'wall') {
          ent.start.x = snapshot.start[0] + dx;
          ent.start.y = snapshot.start[1] + dy;
          ent.end.x = snapshot.end[0] + dx;
          ent.end.y = snapshot.end[1] + dy;
        } else if (ent.type === 'door' || ent.type === 'window') {
          ent.position.x = snapshot.position[0] + dx;
          ent.position.y = snapshot.position[1] + dy;
        } else if (ent.type === 'dimension') {
          ent.start.x = snapshot.start[0] + dx;
          ent.start.y = snapshot.start[1] + dy;
          ent.end.x = snapshot.end[0] + dx;
          ent.end.y = snapshot.end[1] + dy;
        } else if (ent.type === 'room') {
          ent.points = snapshot.points.map(p => new Vec2(p[0] + dx, p[1] + dy));
        }
      }
      this.app.render();
    }

    if (this._dragMode === 'box' && this._boxStart) {
      this.app.state.selectionBox = { x1: this._boxStart.x, y1: this._boxStart.y, x2: worldPoint.x, y2: worldPoint.y };
      this.app.render();
    }
  }

  onMouseUp(e, worldPoint, snapped) {
    if (!this._dragging) return;

    if (this._dragMode === 'move') {
      const moved = Math.abs(e.clientX - this._mouseDownPos.x) > this._moveThreshold ||
                    Math.abs(e.clientY - this._mouseDownPos.y) > this._moveThreshold;
      if (moved) this.app.saveHistory();
    }

    if (this._dragMode === 'box' && this._boxStart) {
      const box = this.app.state.selectionBox;
      if (box) {
        const rect = { minX: Math.min(box.x1, box.x2), minY: Math.min(box.y1, box.y2), maxX: Math.max(box.x1, box.x2), maxY: Math.max(box.y1, box.y2) };
        const entities = this.app.doc.getEntitiesInRect(rect);
        entities.forEach(ent => this.app.selectEntity(ent.id));
      }
      this.app.state.selectionBox = null;
    }

    this._dragging = false;
    this._dragMode = null;
    this._boxStart = null;
    this.app.render();
    this.app.updatePropertiesPanel();
  }

  onKeyDown(e) {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      this.app.deleteSelected();
    }
    if (e.key === 'Escape') this.app.clearSelection();
  }

  getCursor(worldPoint) {
    const entity = this.app.doc.getEntityAtPoint(worldPoint);
    return entity ? (this._dragging ? 'grabbing' : 'grab') : 'default';
  }
}

// --- WALL TOOL ---
export class WallTool extends Tool {
  constructor(app) {
    super(app);
    this.cursor = 'crosshair';
    this._drawing = false;
    this._startPoint = null;
    this._lastWall = null;
    this._thickness = 0.15;
  }

  onMouseDown(e, worldPoint, snapped) {
    const pt = snapped ?? worldPoint;
    if (!this._drawing) {
      this._drawing = true;
      this._startPoint = pt.clone();
    } else {
      if (this._startPoint.distTo(pt) > 0.05) {
        const wall = new Wall(this._startPoint, pt.clone(), this._thickness);
        this.app.doc.addEntity(wall);
        this.app.saveHistory();
        // Chain walls
        this._startPoint = pt.clone();
      }
    }
  }

  onMouseMove(e, worldPoint, snapped) {
    if (this._drawing) {
      const pt = snapped ?? worldPoint;
      this.app.state.toolPreview = { type: 'wall', start: this._startPoint.clone(), end: pt.clone() };
      this.app.render();
    }
  }

  onMouseUp(e, worldPoint, snapped) {}

  onKeyDown(e) {
    if (e.key === 'Escape') this.cancel();
  }

  cancel() {
    this._drawing = false;
    this._startPoint = null;
    this.app.state.toolPreview = null;
    this.app.render();
  }
}

// --- DOOR TOOL ---
export class DoorTool extends Tool {
  constructor(app) {
    super(app);
    this._angle = 0;
    this._width = 0.9;
  }

  onMouseDown(e, worldPoint, snapped) {
    // Try to snap angle to nearest wall
    const pt = snapped ?? worldPoint;
    let angle = this._angle;
    for (const wall of this.app.doc.walls) {
      if (wall.distToPoint(pt) < 0.5) {
        angle = Math.atan2(wall.direction.y, wall.direction.x);
        break;
      }
    }
    const door = new Door(pt, this._width, angle);
    this.app.doc.addEntity(door);
    this.app.saveHistory();
  }

  onMouseMove(e, worldPoint, snapped) {
    this.app.render();
  }
}

// --- WINDOW TOOL ---
export class WindowTool extends Tool {
  constructor(app) {
    super(app);
    this._width = 1.2;
    this._angle = 0;
  }

  onMouseDown(e, worldPoint, snapped) {
    const pt = snapped ?? worldPoint;
    let angle = this._angle;
    for (const wall of this.app.doc.walls) {
      if (wall.distToPoint(pt) < 0.5) {
        angle = Math.atan2(wall.direction.y, wall.direction.x);
        break;
      }
    }
    const win = new Window(pt, this._width, angle);
    this.app.doc.addEntity(win);
    this.app.saveHistory();
  }
}

// --- DIMENSION TOOL ---
export class DimensionTool extends Tool {
  constructor(app) {
    super(app);
    this._drawing = false;
    this._startPoint = null;
  }

  onMouseDown(e, worldPoint, snapped) {
    const pt = snapped ?? worldPoint;
    if (!this._drawing) {
      this._drawing = true;
      this._startPoint = pt.clone();
    } else {
      if (this._startPoint.distTo(pt) > 0.05) {
        const dim = new DimensionLine(this._startPoint, pt.clone());
        this.app.doc.addEntity(dim);
        this.app.saveHistory();
        this._drawing = false;
        this._startPoint = null;
        this.app.state.toolPreview = null;
      }
    }
  }

  onMouseMove(e, worldPoint, snapped) {
    if (this._drawing) {
      const pt = snapped ?? worldPoint;
      this.app.state.toolPreview = { type: 'dimension', start: this._startPoint.clone(), end: pt.clone() };
      this.app.render();
    }
  }

  onKeyDown(e) { if (e.key === 'Escape') this.cancel(); }
  cancel() {
    this._drawing = false; this._startPoint = null; this.app.state.toolPreview = null; this.app.render();
  }
}

// --- RECTANGLE TOOL (creates 4 walls) ---
export class RectangleTool extends Tool {
  constructor(app) {
    super(app);
    this._drawing = false;
    this._startPoint = null;
  }

  onMouseDown(e, worldPoint, snapped) {
    const pt = snapped ?? worldPoint;
    if (!this._drawing) {
      this._drawing = true;
      this._startPoint = pt.clone();
    } else {
      this._finalize(pt);
    }
  }

  onMouseMove(e, worldPoint, snapped) {
    if (this._drawing) {
      const pt = snapped ?? worldPoint;
      this.app.state.toolPreview = { type: 'rect', start: this._startPoint.clone(), end: pt.clone() };
      this.app.render();
    }
  }

  onMouseUp(e, worldPoint, snapped) {}

  _finalize(endPt) {
    if (!this._startPoint || this._startPoint.distTo(endPt) < 0.1) return;
    const s = this._startPoint, e = endPt;
    const corners = [
      new Vec2(s.x, s.y), new Vec2(e.x, s.y), new Vec2(e.x, e.y), new Vec2(s.x, e.y)
    ];
    for (let i = 0; i < 4; i++) {
      const wall = new Wall(corners[i], corners[(i+1)%4], 0.15);
      this.app.doc.addEntity(wall);
    }
    this.app.saveHistory();
    this._drawing = false;
    this._startPoint = null;
    this.app.state.toolPreview = null;
  }

  onKeyDown(e) { if (e.key === 'Escape') this.cancel(); }
  cancel() {
    this._drawing = false; this._startPoint = null; this.app.state.toolPreview = null; this.app.render();
  }
}

// --- PAN TOOL ---
export class PanTool extends Tool {
  constructor(app) {
    super(app);
    this._panning = false;
    this._lastX = 0;
    this._lastY = 0;
  }

  onMouseDown(e) {
    this._panning = true;
    this._lastX = e.clientX;
    this._lastY = e.clientY;
  }

  onMouseMove(e) {
    if (!this._panning) return;
    const dx = e.clientX - this._lastX;
    const dy = e.clientY - this._lastY;
    this.app.renderer.pan(dx, dy);
    this._lastX = e.clientX;
    this._lastY = e.clientY;
    this.app.render();
  }

  onMouseUp() { this._panning = false; }
  getCursor() { return this._panning ? 'grabbing' : 'grab'; }
}

// Tool registry
export const TOOLS = {
  select: SelectTool,
  wall: WallTool,
  door: DoorTool,
  window: WindowTool,
  dimension: DimensionTool,
  rectangle: RectangleTool,
  pan: PanTool,
};

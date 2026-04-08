// ============================================================
// RENDERER.JS — Canvas 2D rendering engine for the CAD editor
// ============================================================

import { Vec2 } from './geometry.js';

const COLORS = {
  background: '#0d1117',
  grid:       'rgba(48, 54, 61, 0.8)',
  gridMajor:  'rgba(75, 85, 99, 0.9)',
  axis:       'rgba(100, 116, 139, 0.7)',
  snap:       '#00d4ff',
  selection:  '#ffd700',
  selBox:     'rgba(255, 215, 0, 0.1)',
  selBoxBorder: '#ffd700',
  handle:     '#ffd700',
  handleFill: '#1a1a2e',
  cursor:     'rgba(0, 212, 255, 0.7)',
  // entity default colors are from layer definitions
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.viewport = { x: -5, y: -5, scale: 80 }; // x,y = world coords of top-left; scale = px/meter
    this.dpr = window.devicePixelRatio || 1;
    this._dirtyWidth = 0;
    this._dirtyHeight = 0;
  }

  resize(w, h) {
    this.canvas.width = w * this.dpr;
    this.canvas.height = h * this.dpr;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    // Reset transform completely then apply DPR scale
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._dirtyWidth = w;
    this._dirtyHeight = h;
  }

  get width() { return this._dirtyWidth || this.canvas.clientWidth; }
  get height() { return this._dirtyHeight || this.canvas.clientHeight; }

  // --- Coordinate Transform ---
  worldToCanvas(wx, wy) {
    return new Vec2(
      (wx - this.viewport.x) * this.viewport.scale,
      (wy - this.viewport.y) * this.viewport.scale
    );
  }

  canvasToWorld(cx, cy) {
    return new Vec2(
      cx / this.viewport.scale + this.viewport.x,
      cy / this.viewport.scale + this.viewport.y,
    );
  }

  // --- Viewport Navigation ---
  pan(dx, dy) {
    this.viewport.x -= dx / this.viewport.scale;
    this.viewport.y -= dy / this.viewport.scale;
  }

  zoomAt(cx, cy, factor) {
    const wx = cx / this.viewport.scale + this.viewport.x;
    const wy = cy / this.viewport.scale + this.viewport.y;
    this.viewport.scale = Math.max(5, Math.min(1500, this.viewport.scale * factor));
    this.viewport.x = wx - cx / this.viewport.scale;
    this.viewport.y = wy - cy / this.viewport.scale;
  }

  fitToDocument(doc) {
    const b = doc.getBounds();
    const padFactor = 0.85;
    const docW = b.maxX - b.minX || 20;
    const docH = b.maxY - b.minY || 20;
    const sx = (this.width * padFactor) / docW;
    const sy = (this.height * padFactor) / docH;
    this.viewport.scale = Math.min(sx, sy);
    this.viewport.x = b.minX - (this.width / this.viewport.scale - docW) / 2;
    this.viewport.y = b.minY - (this.height / this.viewport.scale - docH) / 2;
  }

  // --- Main Render ---
  render(state) {
    const ctx = this.ctx;
    const W = this.width, H = this.height;

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    // Background
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, W, H);

    this._drawGrid(ctx, W, H);

    // Entities by layer order
    const doc = state.doc;
    const layerOrder = ['walls', 'doors', 'windows', 'furniture', 'text', 'dimensions'];

    for (const layerId of layerOrder) {
      const layer = doc.getLayer(layerId);
      if (!layer || !layer.visible) continue;

      if (layerId === 'walls') {
        for (const wall of doc.walls) this._drawWall(ctx, wall, layer, state);
      }
      if (layerId === 'doors') {
        for (const door of doc.doors) this._drawDoor(ctx, door, layer, state);
      }
      if (layerId === 'windows') {
        for (const win of doc.windows) this._drawWindow(ctx, win, layer, state);
      }
      if (layerId === 'text') {
        for (const room of doc.rooms) this._drawRoom(ctx, room, layer, state);
      }
      if (layerId === 'dimensions') {
        for (const dim of doc.dimensions) this._drawDimension(ctx, dim, layer, state);
      }
    }

    // Draw selection box
    if (state.selectionBox) this._drawSelectionBox(ctx, state.selectionBox);

    // Draw current tool preview
    if (state.toolPreview) this._drawToolPreview(ctx, state.toolPreview, state);

    // Draw snap indicator
    if (state.snapPoint && state.snapType) {
      this._drawSnapIndicator(ctx, state.snapPoint, state.snapType);
    }

    // Draw crosshair cursor
    if (state.cursorPos && state.showCrosshair) {
      this._drawCrosshair(ctx, state.cursorPos, W, H);
    }

    ctx.restore();
  }

  // --- Grid ---
  _drawGrid(ctx, W, H) {
    const s = this.viewport.scale;
    const minGrid = 20; // px min grid spacing

    // Determine grid sizes in world units
    let gridWorld = 0.5;
    while (gridWorld * s < minGrid) gridWorld *= 2;
    let majorGrid = gridWorld * 5;

    const worldLeft = this.viewport.x;
    const worldTop = this.viewport.y;
    const worldRight = worldLeft + W / s;
    const worldBottom = worldTop + H / s;

    // Minor grid
    ctx.beginPath();
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 0.5;
    const startX = Math.floor(worldLeft / gridWorld) * gridWorld;
    const startY = Math.floor(worldTop / gridWorld) * gridWorld;
    for (let wx = startX; wx <= worldRight; wx += gridWorld) {
      const cx = (wx - worldLeft) * s;
      ctx.moveTo(cx, 0); ctx.lineTo(cx, H);
    }
    for (let wy = startY; wy <= worldBottom; wy += gridWorld) {
      const cy = (wy - worldTop) * s;
      ctx.moveTo(0, cy); ctx.lineTo(W, cy);
    }
    ctx.stroke();

    // Major grid
    ctx.beginPath();
    ctx.strokeStyle = COLORS.gridMajor;
    ctx.lineWidth = 0.8;
    const startXM = Math.floor(worldLeft / majorGrid) * majorGrid;
    const startYM = Math.floor(worldTop / majorGrid) * majorGrid;
    for (let wx = startXM; wx <= worldRight; wx += majorGrid) {
      const cx = (wx - worldLeft) * s;
      ctx.moveTo(cx, 0); ctx.lineTo(cx, H);
    }
    for (let wy = startYM; wy <= worldBottom; wy += majorGrid) {
      const cy = (wy - worldTop) * s;
      ctx.moveTo(0, cy); ctx.lineTo(W, cy);
    }
    ctx.stroke();

    // Axes
    ctx.beginPath();
    ctx.strokeStyle = COLORS.axis;
    ctx.lineWidth = 1.5;
    // X axis (y=0)
    const axisY = -this.viewport.y * s;
    if (axisY >= 0 && axisY <= H) { ctx.moveTo(0, axisY); ctx.lineTo(W, axisY); }
    // Y axis (x=0)
    const axisX = -this.viewport.x * s;
    if (axisX >= 0 && axisX <= W) { ctx.moveTo(axisX, 0); ctx.lineTo(axisX, H); }
    ctx.stroke();

    // Grid labels (only when zoomed in enough)
    if (s > 40) {
      ctx.fillStyle = 'rgba(75, 85, 99, 0.7)';
      ctx.font = `${Math.max(8, Math.min(11, s * 0.08))}px 'Space Grotesk', sans-serif`;
      ctx.textAlign = 'center';
      for (let wx = startXM; wx <= worldRight; wx += majorGrid) {
        const cx = (wx - worldLeft) * s;
        ctx.fillText(`${wx.toFixed(0)}`, cx, Math.min(H - 3, axisY + 14));
      }
      ctx.textAlign = 'right';
      for (let wy = startYM; wy <= worldBottom; wy += majorGrid) {
        const cy = (wy - worldTop) * s;
        ctx.fillText(`${wy.toFixed(0)}`, Math.max(3, axisX - 3), cy + 4);
      }
    }
  }

  // --- Wall ---
  _drawWall(ctx, wall, layer, state) {
    const s = this.viewport.scale;
    const corners = wall.corners.map(c => this.worldToCanvas(c.x, c.y));
    const isSelected = state.selectedIds.has(wall.id);

    ctx.save();
    ctx.beginPath();
    corners.forEach((c, i) => i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y));
    ctx.closePath();

    // Fill
    ctx.fillStyle = isSelected ? 'rgba(255, 215, 0, 0.15)' : 'rgba(226, 232, 240, 0.12)';
    ctx.fill();

    // Stroke
    ctx.strokeStyle = isSelected ? COLORS.selection : layer.color;
    ctx.lineWidth = isSelected ? 2 : Math.max(1, wall.thickness * s * 0.25);
    ctx.stroke();

    // Stroke outer edge with thicker line
    if (!isSelected) {
      const p1s = this.worldToCanvas(wall.start.x, wall.start.y);
      const p1e = this.worldToCanvas(wall.end.x, wall.end.y);
      ctx.beginPath();
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = 1.5;
      ctx.moveTo(p1s.x, p1s.y); ctx.lineTo(p1e.x, p1e.y);
      ctx.stroke();
    }

    // Draw handles if selected
    if (isSelected) {
      this._drawHandle(ctx, this.worldToCanvas(wall.start.x, wall.start.y));
      this._drawHandle(ctx, this.worldToCanvas(wall.end.x, wall.end.y));
      this._drawHandle(ctx, this.worldToCanvas(wall.center.x, wall.center.y), 'move');
    }

    // Length label when zoomed in
    if (s > 60 && wall.length > 0.1) {
      const center = this.worldToCanvas(wall.center.x, wall.center.y);
      const dir = wall.direction;
      const norm = wall.normal;
      const offset = 10;
      const textX = center.x + norm.x * offset;
      const textY = center.y + norm.y * offset;

      ctx.save();
      ctx.translate(textX, textY);
      const angle = Math.atan2(dir.y, dir.x);
      ctx.rotate(angle > Math.PI/2 || angle < -Math.PI/2 ? angle + Math.PI : angle);
      ctx.font = `${Math.min(11, Math.max(8, s * 0.07))}px 'Space Grotesk', sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
      ctx.fillText(`${wall.length.toFixed(2)}m`, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  // --- Door ---
  _drawDoor(ctx, door, layer, state) {
    const s = this.viewport.scale;
    const isSelected = state.selectedIds.has(door.id);
    const pos = this.worldToCanvas(door.position.x, door.position.y);
    const r = door.width * s;

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(door.angle);

    const color = isSelected ? COLORS.selection : layer.color;

    // Door panel (line)
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 2 : 1.5;
    ctx.moveTo(0, 0);
    ctx.lineTo(r, 0);
    ctx.stroke();

    // Swing arc
    const swingRad = (door.swingAngle * Math.PI) / 180;
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 1.5 : 1;
    ctx.setLineDash([4, 3]);
    ctx.arc(0, 0, r, 0, swingRad);
    ctx.stroke();
    ctx.setLineDash([]);

    // Swing end line
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(r * Math.cos(swingRad), r * Math.sin(swingRad));
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 1.5 : 1;
    ctx.stroke();

    // Hinge point
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    if (isSelected) this._drawHandle(ctx, new Vec2(r * 0.5, 0), 'move');

    ctx.restore();
  }

  // --- Window ---
  _drawWindow(ctx, win, layer, state) {
    const s = this.viewport.scale;
    const isSelected = state.selectedIds.has(win.id);
    const pos = this.worldToCanvas(win.position.x, win.position.y);
    const hw = (win.width / 2) * s;
    const hh = Math.max(6, win.height * s * 0.5 + 3);

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(win.angle);

    const color = isSelected ? COLORS.selection : layer.color;
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 2 : 1.5;

    // Outer frame
    ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);

    // Glass panes (3 lines)
    const paneW = (hw * 2) / 3;
    for (let i = 1; i < 3; i++) {
      const px = -hw + paneW * i;
      ctx.beginPath();
      ctx.moveTo(px, -hh); ctx.lineTo(px, hh);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Center glass fill
    ctx.fillStyle = isSelected ? 'rgba(255,215,0,0.05)' : 'rgba(52, 211, 153, 0.06)';
    ctx.fillRect(-hw, -hh, hw * 2, hh * 2);

    if (isSelected) this._drawHandle(ctx, new Vec2(0, 0), 'move');

    ctx.restore();
  }

  // --- Room ---
  _drawRoom(ctx, room, layer, state) {
    const s = this.viewport.scale;
    const isSelected = state.selectedIds.has(room.id);
    const center = this.worldToCanvas(room.center.x, room.center.y);
    const color = isSelected ? COLORS.selection : layer.color;

    ctx.save();
    ctx.font = `bold ${Math.max(10, Math.min(14, s * 0.12))}px 'Space Grotesk', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Background pill (roundRect polyfill)
    const textW = ctx.measureText(room.name).width + 14;
    const textH = 20;
    const rx = center.x - textW/2, ry = center.y - textH/2, rr = 4;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(rx, ry, textW, textH, rr);
    } else {
      ctx.moveTo(rx + rr, ry);
      ctx.lineTo(rx + textW - rr, ry);
      ctx.arcTo(rx + textW, ry, rx + textW, ry + rr, rr);
      ctx.lineTo(rx + textW, ry + textH - rr);
      ctx.arcTo(rx + textW, ry + textH, rx + textW - rr, ry + textH, rr);
      ctx.lineTo(rx + rr, ry + textH);
      ctx.arcTo(rx, ry + textH, rx, ry + textH - rr, rr);
      ctx.lineTo(rx, ry + rr);
      ctx.arcTo(rx, ry, rx + rr, ry, rr);
      ctx.closePath();
    }
    ctx.fill();

    ctx.fillStyle = color;
    ctx.fillText(room.name, center.x, center.y);

    // Area text
    if (s > 50) {
      ctx.font = `${Math.max(8, Math.min(10, s * 0.08))}px 'Space Grotesk', sans-serif`;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
      ctx.fillText(`${room.area.toFixed(1)} m²`, center.x, center.y + 14);
    }

    ctx.restore();
  }

  // --- Dimension Line ---
  _drawDimension(ctx, dim, layer, state) {
    const s = this.viewport.scale;
    const isSelected = state.selectedIds.has(dim.id);
    const p1 = this.worldToCanvas(dim.start.x, dim.start.y);
    const p2 = this.worldToCanvas(dim.end.x, dim.end.y);

    const dx = dim.end.x - dim.start.x;
    const dy = dim.end.y - dim.start.y;
    const len = Math.sqrt(dx*dx + dy*dy);
    const nx = -dy / (len || 1);
    const ny = dx / (len || 1);
    const offsetPx = dim.offset * s;

    const ls = this.worldToCanvas(dim.start.x + nx * dim.offset, dim.start.y + ny * dim.offset);
    const le = this.worldToCanvas(dim.end.x + nx * dim.offset, dim.end.y + ny * dim.offset);

    const color = isSelected ? COLORS.selection : layer.color;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = isSelected ? 1.5 : 1;

    // Extension lines
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(ls.x, ls.y);
    ctx.moveTo(p2.x, p2.y); ctx.lineTo(le.x, le.y);
    ctx.stroke();

    // Dimension line
    ctx.beginPath();
    ctx.moveTo(ls.x, ls.y); ctx.lineTo(le.x, le.y);
    ctx.stroke();

    // Arrows
    const arrowSize = 8;
    const angle = Math.atan2(le.y - ls.y, le.x - ls.x);
    this._drawArrow(ctx, ls.x, ls.y, angle + Math.PI, arrowSize, color);
    this._drawArrow(ctx, le.x, le.y, angle, arrowSize, color);

    // Text
    const mid = { x: (ls.x + le.x) / 2, y: (ls.y + le.y) / 2 };
    ctx.save();
    ctx.translate(mid.x, mid.y);
    ctx.rotate(angle > Math.PI/2 || angle < -Math.PI/2 ? angle + Math.PI : angle);
    ctx.font = `${Math.max(9, Math.min(12, s * 0.09))}px 'Space Grotesk', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const bg = ctx.measureText(dim.text).width + 8;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.fillRect(-bg/2, -14, bg, 13);
    ctx.fillStyle = color;
    ctx.fillText(dim.text, 0, -2);
    ctx.restore();

    ctx.restore();
  }

  _drawArrow(ctx, x, y, angle, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, -size * 0.3);
    ctx.lineTo(-size, size * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // --- Selection Box ---
  _drawSelectionBox(ctx, box) {
    const p1 = this.worldToCanvas(box.x1, box.y1);
    const p2 = this.worldToCanvas(box.x2, box.y2);
    ctx.save();
    ctx.fillStyle = COLORS.selBox;
    ctx.strokeStyle = COLORS.selBoxBorder;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.fillRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
    ctx.strokeRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
    ctx.restore();
  }

  // --- Tool Preview ---
  _drawToolPreview(ctx, preview, state) {
    const s = this.viewport.scale;
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;

    if (preview.type === 'wall') {
      const p1 = this.worldToCanvas(preview.start.x, preview.start.y);
      const p2 = this.worldToCanvas(preview.end.x, preview.end.y);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Length tooltip
      const len = preview.start.distTo(preview.end);
      if (len > 0.01) {
        const mid = this.worldToCanvas((preview.start.x + preview.end.x)/2, (preview.start.y + preview.end.y)/2);
        ctx.setLineDash([]);
        ctx.font = '11px "Space Grotesk", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#1a1a2e';
        ctx.fillRect(mid.x - 28, mid.y - 22, 56, 16);
        ctx.fillStyle = '#00d4ff';
        ctx.fillText(`${len.toFixed(2)}m`, mid.x, mid.y - 10);
      }
    }

    if (preview.type === 'line') {
      const p1 = this.worldToCanvas(preview.start.x, preview.start.y);
      const p2 = this.worldToCanvas(preview.end.x, preview.end.y);
      ctx.strokeStyle = '#00d4ff';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    if (preview.type === 'rect') {
      const p1 = this.worldToCanvas(preview.start.x, preview.start.y);
      const p2 = this.worldToCanvas(preview.end.x, preview.end.y);
      ctx.strokeStyle = '#00d4ff';
      ctx.strokeRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
    }

    if (preview.type === 'dimension') {
      const p1 = this.worldToCanvas(preview.start.x, preview.start.y);
      const p2 = this.worldToCanvas(preview.end.x, preview.end.y);
      ctx.strokeStyle = '#a78bfa';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    ctx.restore();
  }

  // --- Snap Indicator ---
  _drawSnapIndicator(ctx, worldPoint, snapType) {
    const p = this.worldToCanvas(worldPoint.x, worldPoint.y);
    const size = 10;
    ctx.save();
    ctx.strokeStyle = COLORS.snap;
    ctx.lineWidth = 1.5;

    if (snapType === 'endpoint') {
      ctx.strokeRect(p.x - size/2, p.y - size/2, size, size);
    } else if (snapType === 'midpoint') {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - size/2);
      ctx.lineTo(p.x + size/2, p.y + size/2);
      ctx.lineTo(p.x - size/2, p.y + size/2);
      ctx.closePath();
      ctx.stroke();
    } else if (snapType === 'perpendicular') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, size/2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (snapType === 'grid') {
      ctx.beginPath();
      ctx.moveTo(p.x - size/2, p.y); ctx.lineTo(p.x + size/2, p.y);
      ctx.moveTo(p.x, p.y - size/2); ctx.lineTo(p.x, p.y + size/2);
      ctx.stroke();
    }

    ctx.restore();
  }

  // --- Crosshair ---
  _drawCrosshair(ctx, worldPoint, W, H) {
    const p = this.worldToCanvas(worldPoint.x, worldPoint.y);
    ctx.save();
    ctx.strokeStyle = COLORS.cursor;
    ctx.lineWidth = 0.8;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(0, p.y); ctx.lineTo(W, p.y);
    ctx.moveTo(p.x, 0); ctx.lineTo(p.x, H);
    ctx.stroke();
    ctx.restore();
  }

  // --- Handle ---
  _drawHandle(ctx, canvasPoint, type = 'endpoint') {
    const size = type === 'move' ? 8 : 6;
    ctx.save();
    ctx.fillStyle = COLORS.handleFill;
    ctx.strokeStyle = COLORS.handle;
    ctx.lineWidth = 1.5;
    if (type === 'move') {
      ctx.beginPath();
      ctx.arc(canvasPoint.x, canvasPoint.y, size, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else {
      ctx.fillRect(canvasPoint.x - size/2, canvasPoint.y - size/2, size, size);
      ctx.strokeRect(canvasPoint.x - size/2, canvasPoint.y - size/2, size, size);
    }
    ctx.restore();
  }
}

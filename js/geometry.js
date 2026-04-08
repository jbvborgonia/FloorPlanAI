// ============================================================
// GEOMETRY.JS — Core data model for AuraArch CAD
// ============================================================

let _idCounter = 0;
export function generateId(prefix = 'e') {
  return `${prefix}_${Date.now()}_${_idCounter++}`;
}

// --- Vector Math ---
export class Vec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  static from(obj) { return new Vec2(obj.x ?? obj[0], obj.y ?? obj[1]); }
  add(v) { return new Vec2(this.x + v.x, this.y + v.y); }
  sub(v) { return new Vec2(this.x - v.x, this.y - v.y); }
  scale(s) { return new Vec2(this.x * s, this.y * s); }
  len() { return Math.sqrt(this.x * this.x + this.y * this.y); }
  norm() { const l = this.len(); return l > 0 ? this.scale(1/l) : new Vec2(0, 0); }
  perp() { return new Vec2(-this.y, this.x); }
  dot(v) { return this.x * v.x + this.y * v.y; }
  distTo(v) { return this.sub(v).len(); }
  lerp(v, t) { return new Vec2(this.x + (v.x - this.x) * t, this.y + (v.y - this.y) * t); }
  midpoint(v) { return new Vec2((this.x + v.x) / 2, (this.y + v.y) / 2); }
  angle() { return Math.atan2(this.y, this.x); }
  clone() { return new Vec2(this.x, this.y); }
  toArray() { return [this.x, this.y]; }
  toString() { return `(${this.x.toFixed(3)}, ${this.y.toFixed(3)})`; }
}

// --- Default Layers ---
export const DEFAULT_LAYERS = [
  { id: 'walls',      name: 'Walls',      color: '#e2e8f0', lineWeight: 0.5, visible: true, locked: false },
  { id: 'doors',      name: 'Doors',      color: '#60a5fa', lineWeight: 0.25, visible: true, locked: false },
  { id: 'windows',    name: 'Windows',    color: '#34d399', lineWeight: 0.25, visible: true, locked: false },
  { id: 'furniture',  name: 'Furniture',  color: '#f59e0b', lineWeight: 0.18, visible: true, locked: false },
  { id: 'dimensions', name: 'Dimensions', color: '#a78bfa', lineWeight: 0.18, visible: true, locked: false },
  { id: 'text',       name: 'Text',       color: '#fb923c', lineWeight: 0.18, visible: true, locked: false },
  { id: 'grid',       name: 'Grid',       color: '#374151', lineWeight: 0.1,  visible: true, locked: true },
];

// --- Wall Entity ---
export class Wall {
  constructor(start, end, thickness = 0.15, layerId = 'walls') {
    this.id = generateId('wall');
    this.type = 'wall';
    this.start = Vec2.from(start);
    this.end = Vec2.from(end);
    this.thickness = thickness;
    this.layerId = layerId;
    this.selected = false;
  }

  get length() { return this.start.distTo(this.end); }
  get direction() { return this.end.sub(this.start).norm(); }
  get normal() { return this.direction.perp(); }
  get center() { return this.start.midpoint(this.end); }

  // Returns the 4 corners of the wall polygon
  get corners() {
    const halfT = this.thickness / 2;
    const n = this.normal;
    return [
      this.start.add(n.scale(halfT)),
      this.end.add(n.scale(halfT)),
      this.end.add(n.scale(-halfT)),
      this.start.add(n.scale(-halfT)),
    ];
  }

  // Point-to-segment distance for hit testing
  distToPoint(p) {
    const ab = this.end.sub(this.start);
    const ap = Vec2.from(p).sub(this.start);
    const t = Math.max(0, Math.min(1, ap.dot(ab) / ab.dot(ab)));
    const closest = this.start.add(ab.scale(t));
    return Vec2.from(p).distTo(closest);
  }

  containsPoint(p) {
    return this.distToPoint(p) <= this.thickness / 2 + 0.05;
  }

  getBounds() {
    const corners = this.corners;
    const xs = corners.map(c => c.x);
    const ys = corners.map(c => c.y);
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  }

  clone() {
    const w = new Wall(this.start.clone(), this.end.clone(), this.thickness, this.layerId);
    w.id = this.id;
    return w;
  }

  toJSON() {
    return { id: this.id, type: this.type, start: this.start.toArray(), end: this.end.toArray(), thickness: this.thickness, layerId: this.layerId };
  }

  static fromJSON(data) {
    const w = new Wall(data.start, data.end, data.thickness, data.layerId);
    w.id = data.id;
    return w;
  }
}

// --- Door Entity ---
export class Door {
  constructor(position, width = 0.9, angle = 0, swingAngle = 90, layerId = 'doors') {
    this.id = generateId('door');
    this.type = 'door';
    this.position = Vec2.from(position);
    this.width = width;
    this.angle = angle;           // Door panel angle (radians)
    this.swingAngle = swingAngle; // Swing arc angle (degrees)
    this.layerId = layerId;
    this.selected = false;
  }

  getBounds() {
    const r = this.width;
    return { minX: this.position.x - r, minY: this.position.y - r, maxX: this.position.x + r, maxY: this.position.y + r };
  }

  containsPoint(p) {
    return Vec2.from(p).distTo(this.position) < this.width * 0.8;
  }

  clone() {
    const d = new Door(this.position.clone(), this.width, this.angle, this.swingAngle, this.layerId);
    d.id = this.id;
    return d;
  }

  toJSON() {
    return { id: this.id, type: this.type, position: this.position.toArray(), width: this.width, angle: this.angle, swingAngle: this.swingAngle, layerId: this.layerId };
  }

  static fromJSON(data) {
    const d = new Door(data.position, data.width, data.angle, data.swingAngle, data.layerId);
    d.id = data.id;
    return d;
  }
}

// --- Window Entity ---
export class Window {
  constructor(position, width = 1.2, angle = 0, height = 0.1, layerId = 'windows') {
    this.id = generateId('window');
    this.type = 'window';
    this.position = Vec2.from(position);
    this.width = width;
    this.height = height; // depth in wall
    this.angle = angle;
    this.layerId = layerId;
    this.selected = false;
  }

  getBounds() {
    const hw = this.width / 2;
    const hh = this.height / 2 + 0.15;
    const cos = Math.cos(this.angle), sin = Math.sin(this.angle);
    const corners = [
      { x: this.position.x + cos*(-hw) - sin*(-hh), y: this.position.y + sin*(-hw) + cos*(-hh) },
      { x: this.position.x + cos*(hw) - sin*(-hh), y: this.position.y + sin*(hw) + cos*(-hh) },
      { x: this.position.x + cos*(hw) - sin*(hh), y: this.position.y + sin*(hw) + cos*(hh) },
      { x: this.position.x + cos*(-hw) - sin*(hh), y: this.position.y + sin*(-hw) + cos*(hh) },
    ];
    return { minX: Math.min(...corners.map(c=>c.x)), minY: Math.min(...corners.map(c=>c.y)), maxX: Math.max(...corners.map(c=>c.x)), maxY: Math.max(...corners.map(c=>c.y)) };
  }

  containsPoint(p) {
    return Vec2.from(p).distTo(this.position) < this.width * 0.6;
  }

  clone() {
    const w = new Window(this.position.clone(), this.width, this.angle, this.height, this.layerId);
    w.id = this.id;
    return w;
  }

  toJSON() {
    return { id: this.id, type: this.type, position: this.position.toArray(), width: this.width, angle: this.angle, height: this.height, layerId: this.layerId };
  }

  static fromJSON(data) {
    const w = new Window(data.position, data.width, data.angle, data.height, data.layerId);
    w.id = data.id;
    return w;
  }
}

// --- Room Entity ---
export class Room {
  constructor(points, name = 'Room', layerId = 'text') {
    this.id = generateId('room');
    this.type = 'room';
    this.name = name;
    this.points = points.map(p => Vec2.from(p));
    this.layerId = layerId;
    this.selected = false;
  }

  get center() {
    const cx = this.points.reduce((s,p)=>s+p.x,0)/this.points.length;
    const cy = this.points.reduce((s,p)=>s+p.y,0)/this.points.length;
    return new Vec2(cx, cy);
  }

  get area() {
    // Shoelace formula
    let a = 0;
    const n = this.points.length;
    for (let i = 0; i < n; i++) {
      const j = (i+1) % n;
      a += this.points[i].x * this.points[j].y;
      a -= this.points[j].x * this.points[i].y;
    }
    return Math.abs(a) / 2;
  }

  containsPoint(p) {
    const c = this.center;
    return Vec2.from(p).distTo(c) < 0.5;
  }

  getBounds() {
    const xs = this.points.map(p=>p.x), ys = this.points.map(p=>p.y);
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  }

  clone() {
    const r = new Room(this.points.map(p=>p.clone()), this.name, this.layerId);
    r.id = this.id;
    return r;
  }

  toJSON() {
    return { id: this.id, type: this.type, name: this.name, points: this.points.map(p=>p.toArray()), layerId: this.layerId };
  }

  static fromJSON(data) {
    const r = new Room(data.points, data.name, data.layerId);
    r.id = data.id;
    return r;
  }
}

// --- Dimension Line Entity ---
export class DimensionLine {
  constructor(start, end, offset = 0.5, layerId = 'dimensions') {
    this.id = generateId('dim');
    this.type = 'dimension';
    this.start = Vec2.from(start);
    this.end = Vec2.from(end);
    this.offset = offset;
    this.layerId = layerId;
    this.selected = false;
    this.customText = null;
  }

  get length() { return this.start.distTo(this.end); }
  get text() { return this.customText ?? `${this.length.toFixed(2)}m`; }

  containsPoint(p) {
    const center = this.start.midpoint(this.end);
    return Vec2.from(p).distTo(center) < 0.3;
  }

  getBounds() { 
    return { minX: Math.min(this.start.x, this.end.x) - 0.5, minY: Math.min(this.start.y, this.end.y) - 0.5, maxX: Math.max(this.start.x, this.end.x) + 0.5, maxY: Math.max(this.start.y, this.end.y) + 0.5 };
  }

  clone() {
    const d = new DimensionLine(this.start.clone(), this.end.clone(), this.offset, this.layerId);
    d.id = this.id;
    d.customText = this.customText;
    return d;
  }

  toJSON() {
    return { id: this.id, type: this.type, start: this.start.toArray(), end: this.end.toArray(), offset: this.offset, layerId: this.layerId, customText: this.customText };
  }

  static fromJSON(data) {
    const d = new DimensionLine(data.start, data.end, data.offset, data.layerId);
    d.id = data.id;
    d.customText = data.customText ?? null;
    return d;
  }
}

// --- Floor Plan Document ---
export class FloorPlanDocument {
  constructor() {
    this.walls = [];
    this.doors = [];
    this.windows = [];
    this.rooms = [];
    this.dimensions = [];
    this.layers = DEFAULT_LAYERS.map(l => ({ ...l }));
    this.metadata = { name: 'Untitled Plan', units: 'meters', scale: 1 };
  }

  get allEntities() {
    return [...this.walls, ...this.doors, ...this.windows, ...this.rooms, ...this.dimensions];
  }

  addEntity(entity) {
    switch(entity.type) {
      case 'wall': this.walls.push(entity); break;
      case 'door': this.doors.push(entity); break;
      case 'window': this.windows.push(entity); break;
      case 'room': this.rooms.push(entity); break;
      case 'dimension': this.dimensions.push(entity); break;
    }
  }

  removeEntity(id) {
    this.walls = this.walls.filter(e => e.id !== id);
    this.doors = this.doors.filter(e => e.id !== id);
    this.windows = this.windows.filter(e => e.id !== id);
    this.rooms = this.rooms.filter(e => e.id !== id);
    this.dimensions = this.dimensions.filter(e => e.id !== id);
  }

  getEntity(id) {
    return this.allEntities.find(e => e.id === id);
  }

  getLayer(id) {
    return this.layers.find(l => l.id === id);
  }

  clear() {
    this.walls = [];
    this.doors = [];
    this.windows = [];
    this.rooms = [];
    this.dimensions = [];
  }

  getBounds() {
    const all = this.allEntities;
    if (all.length === 0) return { minX: -10, minY: -10, maxX: 10, maxY: 10 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    all.forEach(e => {
      const b = e.getBounds();
      minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY);
    });
    return { minX, minY, maxX, maxY };
  }

  // Find entities within a selection rectangle
  getEntitiesInRect(rect) {
    return this.allEntities.filter(e => {
      const b = e.getBounds();
      return b.minX >= rect.minX && b.maxX <= rect.maxX && b.minY >= rect.minY && b.maxY <= rect.maxY;
    });
  }

  // Find entity at a world point
  getEntityAtPoint(p) {
    // Check in reverse order (last drawn = on top)
    const all = [...this.dimensions, ...this.rooms, ...this.windows, ...this.doors, ...this.walls];
    for (const e of all) {
      const layer = this.getLayer(e.layerId);
      if (!layer || !layer.visible || layer.locked) continue;
      if (e.containsPoint(p)) return e;
    }
    return null;
  }

  toJSON() {
    return {
      metadata: this.metadata,
      layers: this.layers,
      walls: this.walls.map(e => e.toJSON()),
      doors: this.doors.map(e => e.toJSON()),
      windows: this.windows.map(e => e.toJSON()),
      rooms: this.rooms.map(e => e.toJSON()),
      dimensions: this.dimensions.map(e => e.toJSON()),
    };
  }

  static fromJSON(data) {
    const doc = new FloorPlanDocument();
    doc.metadata = data.metadata ?? doc.metadata;
    doc.layers = data.layers ?? doc.layers;
    doc.walls = (data.walls ?? []).map(d => Wall.fromJSON(d));
    doc.doors = (data.doors ?? []).map(d => Door.fromJSON(d));
    doc.windows = (data.windows ?? []).map(d => Window.fromJSON(d));
    doc.rooms = (data.rooms ?? []).map(d => Room.fromJSON(d));
    doc.dimensions = (data.dimensions ?? []).map(d => DimensionLine.fromJSON(d));
    return doc;
  }
}

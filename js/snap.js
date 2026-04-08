// ============================================================
// SNAP.JS — Snapping system (grid, endpoint, midpoint, intersection)
// ============================================================

import { Vec2 } from './geometry.js';

export class SnapSystem {
  constructor() {
    this.gridSize = 0.5;   // meters
    this.threshold = 0.3;  // snap threshold in world units
    this.enabled = true;
    this.snapToGrid = true;
    this.snapToEndpoint = true;
    this.snapToMidpoint = true;
    this.snapToWall = true;
    this.lastSnapType = null;
    this.lastSnapPoint = null;
  }

  setGridSize(size) { this.gridSize = size; }

  snapGrid(point) {
    const g = this.gridSize;
    return new Vec2(Math.round(point.x / g) * g, Math.round(point.y / g) * g);
  }

  findSnap(worldPoint, doc, threshold) {
    if (!this.enabled) return { point: worldPoint, type: null };
    const thresh = threshold ?? this.threshold;
    const best = { point: null, type: null, dist: Infinity };

    const check = (candidate, type) => {
      const d = Vec2.from(worldPoint).distTo(candidate);
      if (d < thresh && d < best.dist) {
        best.point = candidate;
        best.type = type;
        best.dist = d;
      }
    };

    if (this.snapToEndpoint) {
      for (const wall of doc.walls) {
        check(wall.start, 'endpoint');
        check(wall.end, 'endpoint');
      }
      for (const door of doc.doors) check(door.position, 'endpoint');
      for (const win of doc.windows) check(win.position, 'endpoint');
    }

    if (this.snapToMidpoint) {
      for (const wall of doc.walls) {
        check(wall.start.midpoint(wall.end), 'midpoint');
      }
    }

    if (this.snapToWall) {
      for (const wall of doc.walls) {
        const proj = this.projectOntoWall(worldPoint, wall);
        if (proj) check(proj, 'perpendicular');
      }
    }

    if (best.point) {
      this.lastSnapType = best.type;
      this.lastSnapPoint = best.point;
      return { point: best.point, type: best.type };
    }

    // Fall back to grid
    if (this.snapToGrid) {
      const gp = this.snapGrid(Vec2.from(worldPoint));
      this.lastSnapType = 'grid';
      this.lastSnapPoint = gp;
      return { point: gp, type: 'grid' };
    }

    this.lastSnapType = null;
    this.lastSnapPoint = Vec2.from(worldPoint);
    return { point: Vec2.from(worldPoint), type: null };
  }

  projectOntoWall(point, wall) {
    const ab = wall.end.sub(wall.start);
    const lenSq = ab.dot(ab);
    if (lenSq < 0.0001) return null;
    const ap = Vec2.from(point).sub(wall.start);
    const t = Math.max(0, Math.min(1, ap.dot(ab) / lenSq));
    const proj = wall.start.add(ab.scale(t));
    const dist = Vec2.from(point).distTo(proj);
    return dist < this.threshold ? proj : null;
  }
}

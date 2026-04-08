// ============================================================
// AIPARSER.JS — AI prompt → structured floor plan geometry
// ============================================================

import { Wall, Door, Window, Room, Vec2 } from './geometry.js';

// Room configuration templates (in meters)
const ROOM_TEMPLATES = {
  'master bedroom':  { w: 4.5, h: 4.0, minArea: 16, doors: 1, windows: 2, color: '#818cf8' },
  'bedroom':         { w: 3.5, h: 3.5, minArea: 12, doors: 1, windows: 1, color: '#6366f1' },
  'living room':     { w: 6.0, h: 5.0, minArea: 25, doors: 1, windows: 3, color: '#22d3ee' },
  'dining room':     { w: 4.0, h: 3.5, minArea: 14, doors: 1, windows: 1, color: '#ec4899' },
  'kitchen':         { w: 4.0, h: 3.0, minArea: 12, doors: 1, windows: 2, color: '#f59e0b' },
  'bathroom':        { w: 2.5, h: 2.0, minArea: 5,  doors: 1, windows: 1, color: '#10b981' },
  'toilet':          { w: 1.5, h: 2.0, minArea: 3,  doors: 1, windows: 0, color: '#10b981' },
  'garage':          { w: 6.0, h: 6.0, minArea: 30, doors: 1, windows: 0, color: '#64748b' },
  'patio':           { w: 4.0, h: 3.0, minArea: 10, doors: 1, windows: 0, color: '#a855f7' },
  'balcony':         { w: 3.0, h: 1.5, minArea: 5,  doors: 1, windows: 0, color: '#a855f7' },
  'closet':          { w: 1.5, h: 2.0, minArea: 3,  doors: 1, windows: 0, color: '#94a3b8' },
  'study':           { w: 3.0, h: 3.0, minArea: 8,  doors: 1, windows: 1, color: '#fb923c' },
  'laundry':         { w: 2.5, h: 2.5, minArea: 6,  doors: 1, windows: 1, color: '#94a3b8' },
  'hallway':         { w: 6.0, h: 1.5, minArea: 8,  doors: 0, windows: 0, color: '#64748b' },
  'storeroom':       { w: 2.0, h: 2.0, minArea: 4,  doors: 1, windows: 0, color: '#64748b' },
  'utility':         { w: 2.5, h: 2.5, minArea: 6,  doors: 1, windows: 1, color: '#64748b' },
};

// Keyword → room type mapping
const KEYWORD_MAP = {
  'master': 'master bedroom', 'suite': 'master bedroom',
  'bedroom': 'bedroom', 'bed': 'bedroom', 'room': 'bedroom',
  'living': 'living room', 'lounge': 'living room', 'sala': 'living room',
  'dining': 'dining room', 'dinette': 'dining room',
  'kitchen': 'kitchen', 'cook': 'kitchen', 'pantry': 'kitchen',
  'bathroom': 'bathroom', 'bath': 'bathroom', 'lavatory': 'bathroom',
  'toilet': 'toilet', 'cr': 'toilet', 'wc': 'toilet', 'powder room': 'toilet',
  'garage': 'garage', 'carport': 'garage', 'car': 'garage',
  'patio': 'patio', 'terrace': 'patio', 'lanai': 'patio',
  'balcony': 'balcony', 'veranda': 'balcony',
  'closet': 'closet', 'wardrobe': 'closet', 'walk-in': 'closet',
  'study': 'study', 'office': 'study', 'den': 'study', 'library': 'study',
  'laundry': 'laundry', 'utility': 'utility', 'storage': 'storeroom', 'store': 'storeroom',
};

const WORD_NUMBERS = {
  'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
  'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
};

export class AIParser {
  parse(text) {
    const lower = text.toLowerCase();
    const rooms = this._extractRooms(lower);
    if (rooms.length === 0) {
      rooms.push({ type: 'living room', count: 1, label: 'Living Room' });
      rooms.push({ type: 'bedroom', count: 2, label: 'Bedroom' });
      rooms.push({ type: 'kitchen', count: 1, label: 'Kitchen' });
      rooms.push({ type: 'bathroom', count: 1, label: 'Bathroom' });
    }

    // Flatten rooms
    const flatRooms = [];
    for (const r of rooms) {
      for (let i = 0; i < r.count; i++) {
        const label = r.count > 1 ? `${r.label} ${i+1}` : r.label;
        flatRooms.push({ type: r.type, label });
      }
    }

    return this._buildLayout(flatRooms);
  }

  _extractRooms(text) {
    const found = new Map(); // type → {type, count, label}

    // Try to find patterns like "3 bedrooms", "two bathrooms", "master bedroom"
    const tokens = text.replace(/[,;.!?]/g, ' ').split(/\s+/);

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];

      // Check for "master bedroom" multi-word
      const twoWord = t + ' ' + (tokens[i+1] ?? '');
      if (KEYWORD_MAP[twoWord]) {
        const type = KEYWORD_MAP[twoWord];
        const existing = found.get(type) ?? { type, count: 0, label: this._toTitle(type) };
        existing.count = Math.max(1, existing.count);
        found.set(type, existing);
        i++; continue;
      }

      // Parse number
      const numPrev = WORD_NUMBERS[t] ?? (isNaN(parseInt(t)) ? null : parseInt(t));
      if (numPrev !== null && i + 1 < tokens.length) {
        const nextWord = tokens[i+1];
        const twoWordNext = nextWord + ' ' + (tokens[i+2] ?? '');

        // Check "3 bedroom" or "3 bedrooms"
        const singular = nextWord.replace(/s$/, '').replace(/es$/, '');
        const roomType = KEYWORD_MAP[singular] ?? KEYWORD_MAP[nextWord] ?? KEYWORD_MAP[twoWordNext];

        if (roomType) {
          const existing = found.get(roomType) ?? { type: roomType, count: 0, label: this._toTitle(roomType) };
          existing.count = Math.max(existing.count, numPrev);
          found.set(roomType, existing);
          i++; continue;
        }
      }

      // Simple keyword match
      const singular = t.replace(/s$/, '').replace(/es$/, '');
      const roomType = KEYWORD_MAP[singular] ?? KEYWORD_MAP[t];
      if (roomType && !found.has(roomType)) {
        found.set(roomType, { type: roomType, count: 1, label: this._toTitle(roomType) });
      }
    }

    // Ensure essentials if not found
    if (found.size > 0) {
      if (!found.has('kitchen')) found.set('kitchen', { type: 'kitchen', count: 1, label: 'Kitchen' });
      if (!found.has('bathroom') && !found.has('toilet')) found.set('bathroom', { type: 'bathroom', count: 1, label: 'Bathroom' });
    }

    return [...found.values()];
  }

  _toTitle(str) {
    return str.replace(/\b\w/g, l => l.toUpperCase());
  }

  _buildLayout(rooms) {
    // Sort rooms by priority: living first, master bedroom, bedrooms, kitchen, others
    const priority = { 'living room': 0, 'dining room': 1, 'kitchen': 2, 'master bedroom': 3, 'bedroom': 4, 'bathroom': 5, 'toilet': 5, 'hallway': 6 };
    rooms.sort((a, b) => (priority[a.type] ?? 10) - (priority[b.type] ?? 10));

    const entities = { walls: [], doors: [], windows: [], rooms: [] };
    const placed = [];
    const wallThickness = 0.15;

    // Pack rooms using a simple shelf algorithm
    const COLS = 3;
    const GAP = wallThickness; // shared wall gap

    let col = 0, row = 0;
    let rowMaxH = 0;
    let currentX = 0, currentY = 0;
    let colWidths = [];

    const positions = [];
    for (let i = 0; i < rooms.length; i++) {
      if (col >= COLS) { col = 0; row++; currentX = 0; currentY += rowMaxH + GAP; rowMaxH = 0; }
      const template = ROOM_TEMPLATES[rooms[i].type] ?? ROOM_TEMPLATES['bedroom'];
      const x = currentX, y = currentY;
      const w = template.w, h = template.h;
      positions.push({ x, y, w, h });
      placed.push({ ...rooms[i], template, x, y, w, h });
      currentX += w + GAP;
      rowMaxH = Math.max(rowMaxH, h);
      col++;
    }

    // Generate walls for each room
    for (const room of placed) {
      const { x, y, w, h } = room;
      const corners = [
        new Vec2(x, y), new Vec2(x+w, y), new Vec2(x+w, y+h), new Vec2(x, y+h)
      ];

      // Check if wall overlaps with existing wall (shared walls)
      const wallDefs = [
        [corners[0], corners[1]], // bottom
        [corners[1], corners[2]], // right
        [corners[2], corners[3]], // top
        [corners[3], corners[0]], // left
      ];

      for (const [s, e] of wallDefs) {
        // Dedup: don't add wall if very close to one already placed
        const isDup = entities.walls.some(w => {
          return w.start.distTo(s) < 0.05 && w.end.distTo(e) < 0.05 ||
                 w.start.distTo(e) < 0.05 && w.end.distTo(s) < 0.05;
        });
        if (!isDup) {
          entities.walls.push(new Wall(s, e, wallThickness));
        }
      }

      // Add doors & windows
      const tmpl = room.template;
      for (let d = 0; d < tmpl.doors; d++) {
        // Place door on bottom or left wall
        const doorX = x + w * 0.3 + d * 1.0;
        const doorY = y;
        entities.doors.push(new Door(new Vec2(doorX, doorY), 0.9, 0, 90));
      }
      for (let ww = 0; ww < tmpl.windows; ww++) {
        // Place windows on right or top wall
        const winX = x + w;
        const winY = y + h * 0.3 + ww * 1.5;
        entities.windows.push(new Window(new Vec2(winX, winY), 1.0, Math.PI/2));
      }

      // Room label
      entities.rooms.push(new Room(
        corners.map(c => c.toArray()),
        room.label
      ));
    }

    return entities;
  }
}

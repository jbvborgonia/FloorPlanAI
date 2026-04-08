/**
 * AuraArch Layout Engine
 * Generates room layouts from text prompts.
 * Uses a heuristic packing algorithm to create a floor plan.
 */

const ROOM_TEMPLATES = {
    'bedroom': { w: 12, h: 14, color: '#6366f1' },
    'master': { w: 16, h: 18, color: '#818cf8' },
    'living': { w: 20, h: 24, color: '#22d3ee' },
    'kitchen': { w: 12, h: 12, color: '#f59e0b' },
    'bathroom': { w: 8, h: 10, color: '#10b981' },
    'garage': { w: 20, h: 22, color: '#64748b' },
    'patio': { w: 15, h: 15, color: '#a855f7' },
    'dining': { w: 14, h: 12, color: '#ec4899' },
    'closet': { w: 6, h: 8, color: '#94a3b8' }
};

export function parsePrompt(text) {
    const tokens = text.toLowerCase().split(/\W+/);
    const rooms = [];
    
    // Simple count of keywords
    const counts = {
        'bedroom': 0,
        'living': 0,
        'kitchen': 0,
        'bathroom': 0,
        'garage': 0,
        'dining': 0,
        'patio': 0,
        'closet': 0
    };

    // Extract counts (e.g. "3 bedroom")
    tokens.forEach((token, i) => {
        if (ROOM_TEMPLATES[token]) {
            let count = 1;
            const prev = tokens[i-1];
            if (prev && !isNaN(parseInt(prev))) {
                count = parseInt(prev);
            }
            // Use maximum requested count for each room type
            counts[token] = Math.max(counts[token] || 0, count);
        }
    });

    // Special case for master bedroom
    if (text.includes('master')) {
        rooms.push({ type: 'master bedroom', ...ROOM_TEMPLATES['master'] });
        counts['bedroom'] = Math.max(0, counts['bedroom'] - 1);
    }

    // Populate the rooms array
    Object.entries(counts).forEach(([type, count]) => {
        for (let i = 0; i < count; i++) {
            rooms.push({ type: type + (count > 1 ? ` ${i+1}` : ''), ...ROOM_TEMPLATES[type] });
        }
    });

    // Default room if none found
    if (rooms.length === 0) {
        rooms.push({ type: 'main room', ...ROOM_TEMPLATES['living'] });
    }

    return generateLayout(rooms);
}

function generateLayout(rooms) {
    // Basic rectangle packing (Greedy)
    // We start with a large living room at 0,0 and attach others
    const placed = [];
    
    // Sort by size descending
    rooms.sort((a, b) => (b.w * b.h) - (a.w * a.h));

    rooms.forEach((room, index) => {
        if (index === 0) {
            placed.push({ ...room, x: 0, y: 0 });
            return;
        }

        // Try to place next to existing rooms
        let bestPos = { x: 0, y: 0, score: Infinity };

        placed.forEach(p => {
            // Try 4 sides
            const candidates = [
                { x: p.x + p.w, y: p.y }, // Right
                { x: p.x - room.w, y: p.y }, // Left
                { x: p.x, y: p.y + p.h }, // Bottom
                { x: p.x, y: p.y - room.h } // Top
            ];

            candidates.forEach(c => {
                if (!isColliding(c.x, c.y, room.w, room.h, placed)) {
                    // Score based on distance to origin (compactness)
                    const score = Math.abs(c.x) + Math.abs(c.y);
                    if (score < bestPos.score) {
                        bestPos = { ...c, score };
                    }
                }
            });
        });

        // If no non-colliding spot found (unlikely in this simple logic), offset
        if (bestPos.score === Infinity) {
            bestPos = { x: index * 25, y: 0 };
        }

        placed.push({ ...room, x: bestPos.x, y: bestPos.y });
    });

    return placed;
}

function isColliding(x, y, w, h, placed) {
    return placed.some(p => {
        return !(x + w <= p.x || x >= p.x + p.w || y + h <= p.y || y >= p.y + p.h);
    });
}

// ============================================================
// DXFEXPORTER.JS — Professional DXF R12 exporter
// ============================================================

export class DXFExporter {
  export(doc) {
    let dxf = '';
    dxf += this._header(doc);
    dxf += this._tables(doc);
    dxf += this._blocks();
    dxf += this._entities(doc);
    dxf += '  0\nEOF\n';
    return dxf;
  }

  _header(doc) {
    return [
      '  0', 'SECTION', '  2', 'HEADER',
      '  9', '$ACADVER', '  1', 'AC1009',
      '  9', '$INSUNITS', ' 70', '6', // 6 = meters
      '  9', '$LIMMIN', ' 10', '-100.0', ' 20', '-100.0',
      '  9', '$LIMMAX', ' 10', '200.0', ' 20', '200.0',
      '  9', '$EXTMIN', ' 10', '-100.0', ' 20', '-100.0',
      '  9', '$EXTMAX', ' 10', '200.0', ' 20', '200.0',
      '  0', 'ENDSEC',
    ].join('\n') + '\n';
  }

  _tables(doc) {
    let t = ['  0', 'SECTION', '  2', 'TABLES'].join('\n') + '\n';

    // LAYER table
    t += ['  0', 'TABLE', '  2', 'LAYER', ' 70', `${doc.layers.length}`].join('\n') + '\n';
    for (const layer of doc.layers) {
      const colorCode = this._colorToACI(layer.color);
      t += [
        '  0', 'LAYER',
        '  2', layer.name,
        ' 70', layer.locked ? '1' : '0',
        ' 62', layer.visible ? `${colorCode}` : `-${colorCode}`, // negative = off
        '  6', 'CONTINUOUS',
      ].join('\n') + '\n';
    }
    t += ['  0', 'ENDTAB'].join('\n') + '\n';

    // LTYPE table
    t += ['  0', 'TABLE', '  2', 'LTYPE', ' 70', '1',
          '  0', 'LTYPE', '  2', 'CONTINUOUS', ' 70', '0',
          '  3', 'Solid line', ' 72', '65', ' 73', '0', ' 40', '0.0'].join('\n') + '\n';
    t += '  0\nENDTAB\n';

    // STYLE table (text style)
    t += ['  0', 'TABLE', '  2', 'STYLE', ' 70', '1',
          '  0', 'STYLE', '  2', 'STANDARD', ' 70', '0',
          ' 40', '0.0', ' 41', '1.0', '  3', 'arial.ttf'].join('\n') + '\n';
    t += '  0\nENDTAB\n';

    t += '  0\nENDSEC\n';
    return t;
  }

  _blocks() {
    return ['  0', 'SECTION', '  2', 'BLOCKS', '  0', 'ENDSEC'].join('\n') + '\n';
  }

  _entities(doc) {
    let e = ['  0', 'SECTION', '  2', 'ENTITIES'].join('\n') + '\n';

    // Walls as LWPOLYLINE
    for (const wall of doc.walls) {
      const layer = doc.getLayer(wall.layerId);
      if (!layer?.visible) continue;
      const corners = wall.corners;
      e += this._polyline(corners.map(c => [c.x, c.y]), true, wall.layerId);
    }

    // Doors: arc + lines
    for (const door of doc.doors) {
      const layer = doc.getLayer(door.layerId);
      if (!layer?.visible) continue;
      e += this._doorEntity(door);
    }

    // Windows: rectangle
    for (const win of doc.windows) {
      const layer = doc.getLayer(win.layerId);
      if (!layer?.visible) continue;
      e += this._windowEntity(win);
    }

    // Room labels as TEXT
    for (const room of doc.rooms) {
      const layer = doc.getLayer(room.layerId);
      if (!layer?.visible) continue;
      const c = room.center;
      e += this._text(room.name, c.x, c.y, 0.3, room.layerId);
      e += this._text(`${room.area.toFixed(1)} m2`, c.x, c.y - 0.4, 0.2, room.layerId);
    }

    // Dimensions
    for (const dim of doc.dimensions) {
      const layer = doc.getLayer(dim.layerId);
      if (!layer?.visible) continue;
      e += this._dimensionEntity(dim);
    }

    e += '  0\nENDSEC\n';
    return e;
  }

  // DXF LWPOLYLINE
  _polyline(points, closed, layerName) {
    let s = ['  0', 'LWPOLYLINE', '  8', layerName, ' 90', `${points.length}`, ' 70', closed ? '1' : '0'].join('\n') + '\n';
    for (const [x, y] of points) {
      s += ` 10\n${x.toFixed(6)}\n 20\n${y.toFixed(6)}\n`;
    }
    return s;
  }

  _line(x1, y1, x2, y2, layerName) {
    return ['  0', 'LINE', '  8', layerName,
            ` 10`, `${x1.toFixed(6)}`, ` 20`, `${y1.toFixed(6)}`, ` 30`, '0.0',
            ` 11`, `${x2.toFixed(6)}`, ` 21`, `${y2.toFixed(6)}`, ` 31`, '0.0'].join('\n') + '\n';
  }

  _arc(cx, cy, r, startAngle, endAngle, layerName) {
    return ['  0', 'ARC', '  8', layerName,
            ` 10`, `${cx.toFixed(6)}`, ` 20`, `${cy.toFixed(6)}`, ` 30`, '0.0',
            ` 40`, `${r.toFixed(6)}`,
            ` 50`, `${(startAngle * 180 / Math.PI).toFixed(4)}`,
            ` 51`, `${(endAngle * 180 / Math.PI).toFixed(4)}`].join('\n') + '\n';
  }

  _text(str, x, y, height, layerName) {
    return ['  0', 'TEXT', '  8', layerName,
            ` 10`, `${x.toFixed(6)}`, ` 20`, `${y.toFixed(6)}`, ` 30`, '0.0',
            ` 40`, `${height.toFixed(4)}`,
            `  1`, str,
            ' 72', '1', ' 73', '2'].join('\n') + '\n';
  }

  _doorEntity(door) {
    const { position: pos, width, angle, swingAngle, layerId } = door;
    const swingRad = (swingAngle * Math.PI) / 180;
    const endX = pos.x + Math.cos(angle) * width;
    const endY = pos.y + Math.sin(angle) * width;
    let s = '';
    // Door panel line
    s += this._line(pos.x, pos.y, endX, endY, layerId);
    // Swing arc
    s += this._arc(pos.x, pos.y, width, angle, angle + swingRad, layerId);
    return s;
  }

  _windowEntity(win) {
    const { position: pos, width, angle, height, layerId } = win;
    const hw = width / 2;
    const hh = Math.max(0.1, height + 0.05);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const corners = [
      [pos.x + cos * (-hw) - sin * (-hh), pos.y + sin * (-hw) + cos * (-hh)],
      [pos.x + cos * (hw) - sin * (-hh), pos.y + sin * (hw) + cos * (-hh)],
      [pos.x + cos * (hw) - sin * (hh), pos.y + sin * (hw) + cos * (hh)],
      [pos.x + cos * (-hw) - sin * (hh), pos.y + sin * (-hw) + cos * (hh)],
    ];
    return this._polyline(corners, true, layerId);
  }

  _dimensionEntity(dim) {
    const { start, end, offset, text, layerId } = dim;
    const dx = end.x - start.x, dy = end.y - start.y;
    const len = Math.sqrt(dx*dx + dy*dy) || 1;
    const nx = -dy / len * offset, ny = dx / len * offset;
    let s = '';
    // Extension lines
    s += this._line(start.x, start.y, start.x + nx, start.y + ny, layerId);
    s += this._line(end.x, end.y, end.x + nx, end.y + ny, layerId);
    // Dimension line
    s += this._line(start.x + nx, start.y + ny, end.x + nx, end.y + ny, layerId);
    // Text
    const mx = (start.x + end.x) / 2 + nx;
    const my = (start.y + end.y) / 2 + ny;
    s += this._text(dim.text, mx, my, 0.2, layerId);
    return s;
  }

  // Convert hex color to AutoCAD Color Index (ACI)
  _colorToACI(hex) {
    if (!hex) return 7; // white
    const r = parseInt(hex.slice(1,3), 16);
    const g = parseInt(hex.slice(3,5), 16);
    const b = parseInt(hex.slice(5,7), 16);
    // Simple mapping to ACI
    if (r > 200 && g > 200 && b > 200) return 7;   // white
    if (r > 200 && g < 100 && b < 100) return 1;   // red
    if (r < 100 && g > 200 && b < 100) return 3;   // green
    if (r < 100 && g < 100 && b > 200) return 5;   // blue
    if (r > 200 && g > 200 && b < 100) return 2;   // yellow
    if (r < 100 && g > 200 && b > 200) return 4;   // cyan
    if (r > 200 && g < 100 && b > 200) return 6;   // magenta
    return 7;
  }

  downloadDXF(filename, doc) {
    const content = this.export(doc);
    const blob = new Blob([content], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  downloadJSON(filename, doc) {
    const content = JSON.stringify(doc.toJSON(), null, 2);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  downloadSVG(filename, doc) {
    const b = doc.getBounds();
    const pad = 2;
    const W = b.maxX - b.minX + pad * 2;
    const H = b.maxY - b.minY + pad * 2;
    const ox = b.minX - pad, oy = b.minY - pad;

    const toSVG = (wx, wy) => `${(wx - ox).toFixed(4)},${(wy - oy).toFixed(4)}`;

    let svg = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}m" height="${H}m" viewBox="0 0 ${W} ${H}">\n`;
    svg += `<rect width="${W}" height="${H}" fill="#0d1117"/>\n`;

    for (const wall of doc.walls) {
      const layer = doc.getLayer(wall.layerId);
      if (!layer?.visible) continue;
      const c = wall.corners;
      svg += `<polygon points="${c.map(p => toSVG(p.x, p.y)).join(' ')}" fill="rgba(226,232,240,0.1)" stroke="${layer.color}" stroke-width="0.04"/>\n`;
    }

    for (const room of doc.rooms) {
      const c = room.center;
      svg += `<text x="${(c.x - ox).toFixed(4)}" y="${(c.y - oy).toFixed(4)}" text-anchor="middle" fill="#e2e8f0" font-size="0.3" font-family="Arial">${room.name}</text>\n`;
    }

    svg += '</svg>';

    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}

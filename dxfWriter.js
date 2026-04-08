/**
 * AuraArch DXF Generator
 * Creates an AutoCAD-compatible DXF file format from a layout array.
 * Units: Feet (Default)
 */

export function generateDXF(rooms) {
    let dxf = "  0\nSECTION\n  2\nHEADER\n  0\nENDSEC\n";
    
    // Layers
    dxf += "  0\nSECTION\n  2\nTABLES\n  0\nTABLE\n  2\nLAYER\n";
    dxf += "  0\nLAYER\n  2\nWALLS\n 70\n0\n 62\n7\n  6\nCONTINUOUS\n";
    dxf += "  0\nLAYER\n  2\nLABELS\n 70\n0\n 62\n4\n  6\nCONTINUOUS\n";
    dxf += "  0\nENDTAB\n  0\nENDSEC\n";

    // Entities
    dxf += "  0\nSECTION\n  2\nENTITIES\n";

    rooms.forEach(room => {
        // Draw the rectangle (LWPOLYLINE)
        dxf += "  0\nLWPOLYLINE\n  8\nWALLS\n 90\n4\n 70\n1\n";
        
        // Vertices
        const pts = [
            [room.x, room.y],
            [room.x + room.w, room.y],
            [room.x + room.w, room.y + room.h],
            [room.x, room.y + room.h]
        ];

        pts.forEach(p => {
            dxf += ` 10\n${p[0]}\n 20\n${p[1]}\n`;
        });

        // Add Room Labels (TEXT)
        dxf += "  0\nTEXT\n  8\nLABELS\n";
        dxf += ` 10\n${room.x + 2}\n 20\n${room.y + 2}\n 40\n1.5\n  1\n${room.type.toUpperCase()}\n`;
    });

    dxf += "  0\nENDSEC\n  0\nEOF";
    return dxf;
}

export function downloadDXF(filename, content) {
    const blob = new Blob([content], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

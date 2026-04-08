# AuraArch AI Floor Plan CAD

A professional AI-powered floor plan generator with **AutoCAD-compatible DXF export** and interactive CAD editing tools — fully browser-based with no installation required.

## Features

### AI Generation
- **Natural Language Prompts** — Type room descriptions to instantly generate structured floor plans
- **Structured Geometry** — Every room becomes real walls (0.15m thickness), doors, windows, and labels
- **Smart Parser** — Understands "3-bedroom house", "master suite", "2 bathrooms", "garage", etc.

### Interactive CAD Editor
| Tool | Shortcut | Description |
|------|----------|-------------|
| Select | `V` | Click to select, drag to multi-select, move entities |
| Wall | `W` | Click-click to draw walls; chains automatically |
| Room | `R` | Click-drag to draw a rectangular room (4 walls) |
| Door | `D` | Click to place; auto-aligns to nearest wall |
| Window | `N` | Click to place; auto-aligns to nearest wall |
| Measure | `M` | Click-click to add dimension lines |
| Pan | `P` | Right-click drag or middle-click drag to pan |
| Fit | `F` | Fit entire plan into view |

### Other Shortcuts
- `Ctrl+Z` / `Ctrl+Y` — Undo / Redo (50-step history)
- `Ctrl+A` — Select all entities
- `Ctrl+S` — Save project as JSON
- `Delete` — Delete selected entities
- `Esc` — Cancel current tool / deselect
- Mouse wheel — Zoom in/out at cursor

### CAD Features
- **Snap System** — Grid snap (0.5m), endpoint, midpoint, and perpendicular snaps
- **Layer Management** — Toggle visibility, lock/unlock, change colors for Walls, Doors, Windows, Furniture, Dimensions, Text
- **Properties Panel** — Click any entity to edit its exact coordinates, dimensions, and layer
- **Undo/Redo** — 50-step history with full document snapshots
- **Crosshair cursor** — Precise positioning with live coordinates in status bar

### Export Options
| Format | Description |
|--------|-------------|
| `.DXF` | AutoCAD R12 format with proper layers, LWPOLYLINE walls, door arcs, text annotations |
| `.SVG` | Vector graphic for web use |
| `.JSON` | Full project save/load format |

## Running Locally

```bash
cd FloorPlanAI
python -m http.server 8000
```

Then open **http://localhost:8000** in Chrome, Firefox, or Edge.

## Example Prompts

- `3-bedroom house with master suite, open kitchen, 2 bathrooms, garage`
- `Studio apartment with kitchen, bathroom, living area, balcony`
- `4-bedroom 2-storey house, dining room, 2 bathrooms, garage, patio`
- `Office with 2 meeting rooms, reception, open workspace, utility room`

## Project Structure

```
FloorPlanAI/
├── index.html              # Main UI structure
├── style.css               # Premium dark CAD UI
└── js/
    ├── app.js              # Main orchestrator
    ├── geometry.js         # Data model (Wall, Door, Window, Room, etc.)
    ├── renderer.js         # Canvas 2D rendering engine
    ├── tools.js            # Select, Wall, Door, Window, Dimension, Pan tools
    ├── snap.js             # Grid/endpoint/midpoint snapping
    ├── history.js          # 50-step undo/redo
    ├── aiParser.js         # Natural language → geometry converter
    └── dxfExporter.js      # DXF R12 / SVG / JSON exporters
```

## DXF Compatibility

Exported DXF files use standard R12 format compatible with:
- AutoCAD 2000+
- FreeCAD
- LibreCAD
- DraftSight
- Any DXF-compatible application

**Layers in DXF export:**
- `WALLS` — Wall polylines (with 0.15m thickness)
- `DOORS` — Door panel line + swing arc
- `WINDOWS` — Window frame rectangles
- `TEXT` — Room labels and area annotations
- `DIMENSIONS` — Dimension lines with measurements in meters

## Technical Details

- **Units**: Meters (1 unit = 1 meter in DXF export)
- **Wall thickness**: 0.15m default (editable in Properties panel)
- **Standard door width**: 0.9m
- **Standard window width**: 1.0–1.2m
- **Engine**: Vanilla JS ES Modules, Canvas 2D API — zero dependencies

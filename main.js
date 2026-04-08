import { parsePrompt } from './layoutEngine.js';
import { generateDXF, downloadDXF } from './dxfWriter.js';

let currentRooms = [];
const canvas = document.getElementById('planCanvas');
const ctx = canvas.getContext('2d');
const generateBtn = document.getElementById('generateBtn');
const promptInput = document.getElementById('promptInput');
const areaStat = document.getElementById('areaStat');
const roomStat = document.getElementById('roomStat');
const exportDxfBtn = document.getElementById('exportDxfBtn');
const loader = document.querySelector('.loader-overlay');

let zoom = 5;
let offsetX = 0;
let offsetY = 0;

function setup() {
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    generateBtn.addEventListener('click', onGenerate);
    exportDxfBtn.addEventListener('click', onExport);

    document.getElementById('zoomIn').addEventListener('click', () => { zoom *= 1.2; draw(); });
    document.getElementById('zoomOut').addEventListener('click', () => { zoom /= 1.2; draw(); });
    document.getElementById('recenter').addEventListener('click', () => { recenter(); draw(); });

    // Initial draw
    draw();
}

function resizeCanvas() {
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
    draw();
}

async function onGenerate() {
    const text = promptInput.value.trim();
    if (!text) return;

    loader.classList.remove('hidden');
    
    // Simulate AI thinking
    await new Promise(r => setTimeout(r, 1500));

    try {
        currentRooms = parsePrompt(text);
        updateStats();
        exportDxfBtn.disabled = false;
        
        // Auto-center
        recenter();
        
    } catch (e) {
        console.error(e);
        alert("Error generating floor plan.");
    } finally {
        loader.classList.add('hidden');
        document.querySelector('.canvas-overlay').classList.add('hidden');
        draw();
    }
}

function updateStats() {
    roomStat.innerText = currentRooms.length;
    let totalArea = currentRooms.reduce((sum, r) => sum + (r.w * r.h), 0);
    areaStat.innerText = `${Math.round(totalArea)} sq ft`;
}

function recenter() {
    if (currentRooms.length === 0) return;
    
    const minX = Math.min(...currentRooms.map(r => r.x));
    const maxX = Math.max(...currentRooms.map(r => r.x + r.w));
    const minY = Math.min(...currentRooms.map(r => r.y));
    const maxY = Math.max(...currentRooms.map(r => r.y + r.h));

    const planWidth = maxX - minX;
    const planHeight = maxY - minY;

    // Calculate zoom to fit (with 20% padding)
    const padding = 0.8;
    const zoomX = (canvas.width * padding) / planWidth;
    const zoomY = (canvas.height * padding) / planHeight;
    zoom = Math.min(zoomX, zoomY);

    offsetX = canvas.width/2 - ((minX + maxX)/2) * zoom;
    offsetY = canvas.height/2 - ((minY + maxY)/2) * zoom;
}

function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Grid
    drawGrid();

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(zoom, zoom);

    currentRooms.forEach(room => {
        // Fill
        ctx.fillStyle = room.color;
        ctx.globalAlpha = 0.3;
        ctx.fillRect(room.x, room.y, room.w, room.h);
        
        // Border
        ctx.strokeStyle = '#ffffff';
        ctx.setLineDash([]);
        ctx.lineWidth = 0.5 / zoom;
        ctx.globalAlpha = 1;
        ctx.strokeRect(room.x, room.y, room.w, room.h);

        // Name
        ctx.fillStyle = '#ffffff';
        ctx.font = `${2}px Outfit`;
        ctx.textAlign = 'center';
        ctx.fillText(room.type.toUpperCase(), room.x + room.w/2, room.y + room.h/2);
        
        // Dimensions
        ctx.font = `${1}px Outfit`;
        ctx.fillText(`${room.w}' x ${room.h}'`, room.x + room.w/2, room.y + room.h/2 + 2);
    });

    ctx.restore();
}

function drawGrid() {
    const step = 20;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX % step; x < canvas.width; x += step) {
        ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height);
    }
    for (let y = offsetY % step; y < canvas.height; y += step) {
        ctx.moveTo(0, y); ctx.lineTo(canvas.width, y);
    }
    ctx.stroke();
}

function onExport() {
    const dxfString = generateDXF(currentRooms);
    downloadDXF('AuraArch_FloorPlan.dxf', dxfString);
}

// Interaction
let isDragging = false;
let lastX = 0, lastY = 0;

canvas.addEventListener('mousedown', e => { isDragging = true; lastX = e.clientX; lastY = e.clientY; });
window.addEventListener('mouseup', () => isDragging = false);
window.addEventListener('mousemove', e => {
    if (isDragging) {
        offsetX += (e.clientX - lastX);
        offsetY += (e.clientY - lastY);
        lastX = e.clientX;
        lastY = e.clientY;
        draw();
    }
});

canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    zoom *= factor;
    draw();
}, { passive: false });

setup();

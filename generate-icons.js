// generate-icons.js
// Run with Node.js to create placeholder icons for the extension
// Usage: node generate-icons.js

const { createCanvas } = require('canvas');
const fs = require('fs');
const path = require('path');

const sizes = [16, 48, 128];
const outDir = path.join(__dirname, 'icons');

if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);

sizes.forEach(size => {
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');

    // Background
    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, size * 0.18);
    ctx.fill();

    // X symbol (left side)
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, size * 0.1);
    ctx.lineCap = 'round';

    const pad = size * 0.15;
    const halfW = size * 0.38;

    // Letter X - two diagonal lines
    ctx.beginPath();
    ctx.moveTo(pad, pad);
    ctx.lineTo(pad + halfW * 0.8, size - pad);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pad + halfW * 0.8, pad);
    ctx.lineTo(pad, size - pad);
    ctx.stroke();

    // MD text (right side)
    if (size >= 48) {
        ctx.font = `bold ${Math.round(size * 0.28)}px sans-serif`;
        const gradient = ctx.createLinearGradient(size * 0.52, 0, size, 0);
        gradient.addColorStop(0, '#1d9bf0');
        gradient.addColorStop(1, '#7856ff');
        ctx.fillStyle = gradient;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('MD', size * 0.76, size * 0.55);
    }

    // Arrow
    if (size >= 48) {
        ctx.strokeStyle = '#555555';
        ctx.lineWidth = Math.max(1, size * 0.06);
        const ax = size * 0.45;
        const ay = size * 0.5;
        ctx.beginPath();
        ctx.moveTo(ax - size * 0.04, ay);
        ctx.lineTo(ax + size * 0.04, ay);
        ctx.stroke();
    }

    const buffer = canvas.toBuffer('image/png');
    const outPath = path.join(outDir, `icon${size}.png`);
    fs.writeFileSync(outPath, buffer);
    console.log(`Created: ${outPath}`);
});

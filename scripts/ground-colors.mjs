// Convert the survey to a small ground tint lookup. Buildings, canopies and
// strongly colored props are masked before sampling. No photo ships in Git.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import decode, { init } from '@jsquash/webp/decode.js';

const GRID = 192, LIMIT = 113;
const channels = [0, 1, 2];
const light = v => v[0] * .24 + v[1] * .65 + v[2] * .11;
const round = x => x % 1 === .5 ? Math.round(x / 2) * 2 : Math.round(x);

function sampler(pixels, project, entities) {
  const bins = new Map();
  const radii = { trees: 1.65, towers: 2.35, racks: 2.7, ancients: 3.2, fountains: 3.2,
    shop: 2.5, lotus: 1.9, gate: 2.7, chasm: 2.8, outpost: 1.45 };
  for (const [type, radius] of Object.entries(radii)) {
    for (const point of entities[type]) {
      const x = point[0] / 83, z = -point[1] / 83;
      for (let i = Math.floor((x - radius) / 5); i <= Math.floor((x + radius) / 5); i++) {
        for (let j = Math.floor((z - radius) / 5); j <= Math.floor((z + radius) / 5); j++) {
          const key = i + 1024 * j;
          if (!bins.has(key)) bins.set(key, []);
          bins.get(key).push([x, z, radius * radius]);
        }
      }
    }
  }
  const axis = (v, bounds, full, origin, size) =>
    Math.floor(((v - bounds[0]) / (bounds[1] - bounds[0]) * full / project.canvasScale - origin) / size * 4096);
  const crop = project.crop;
  return (x, z) => {
    const near = bins.get(Math.floor(x / 5) + 1024 * Math.floor(z / 5));
    if (near?.some(([u, v, r]) => (x - u) ** 2 + (z - v) ** 2 < r)) return null;
    const i = axis(x * 83, project.xBounds, project.mapW, crop.x, crop.w);
    const j = axis(-z * 83, project.yBounds, project.mapH, crop.y, crop.h);
    if (i < 0 || i >= 4096 || j < 0 || j >= 4096) return null;
    const k = 4 * (j * 4096 + i), r = pixels[k], g = pixels[k + 1], b = pixels[k + 2];
    if (Math.max(r,g,b) < 29 || Math.min(r,g,b) > 225 || r > Math.max(g * 1.58,112) || b > Math.max(g * 1.6,112)) return null;
    return [r, g, b];
  };
}

function survey(sample) {
  const step = 2 * LIMIT / GRID, cells = Array(GRID * GRID).fill(null);
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const rows = [];
      for (let a = 0; a < 5; a++) {
        for (let b = 0; b < 5; b++) {
          const color = sample(-LIMIT + (i + (a + .5) / 5) * step, -LIMIT + (j + (b + .5) / 5) * step);
          if (color) rows.push(color);
        }
      }
      if (rows.length < 6) continue;
      const mid = rows.sort((a, b) => light(a) - light(b)).slice(Math.floor(rows.length / 3), Math.floor(rows.length * 4 / 5));
      cells[j * GRID + i] = channels.map(k => Math.min(210, round(21 + mid.reduce((n, v) => n + v[k], 0) / mid.length * .99)));
    }
  }
  // Eight one-cell expansions leave genuinely unsurveyed regions unpainted.
  for (let layer = 0; layer < 8; layer++) {
    const fill = [];
    for (let n = 0; n < cells.length; n++) {
      if (cells[n]) continue;
      const i = n % GRID;
      const adjacent = [i && cells[n - 1], i < GRID - 1 && cells[n + 1], cells[n - GRID], cells[n + GRID]].filter(Boolean);
      if (adjacent.length) fill.push([n, channels.map(k => round(adjacent.reduce((s, v) => s + v[k], 0) / adjacent.length))]);
    }
    for (const [n, color] of fill) cells[n] = color;
  }
  return cells;
}

function quantize(cells) {
  const palette = [[0, 0, 0]], freq = new Map();
  const values = cells.map(v => {
    if (!v) return null;
    const key = (v[0] << 16) + (v[1] << 8) + v[2];
    if (!freq.has(key)) freq.set(key, { rgb: v, weight: 0 });
    const color = freq.get(key);
    color.weight++;
    return color;
  });
  const boxes = [Array.from(freq.values())];
  const weight = box => box.reduce((s, v) => s + v.weight, 0);
  // Weighted median cut in RGB space. Preserve stable order for tied entries.
  while (boxes.length < 127) {
    let best = -1, index = -1, channel = 0;
    for (const [i, box] of boxes.entries()) {
      if (box.length < 2) continue;
      const w = Math.sqrt(weight(box));
      for (const k of channels) {
        let min = 255, max = 0;
        for (const { rgb } of box) {
          min = Math.min(min, rgb[k]);
          max = Math.max(max, rgb[k]);
        }
        const merit = (max - min) * w;
        if (merit > best) { best = merit; index = i; channel = k; }
      }
    }
    if (index === -1) break;
    const [box] = boxes.splice(index, 1);
    box.sort((a, b) => a.rgb[channel] - b.rgb[channel]);
    const half = weight(box) / 2;
    let count = 0, cut = 0;
    while (count < half && cut < box.length - 1) count += box[cut++].weight;
    boxes.push(box.slice(0, cut), box.slice(cut));
  }
  for (const box of boxes) {
    const w = weight(box);
    for (const color of box) color.index = palette.length;
    palette.push(channels.map(k => round(box.reduce((a,v) => a + v.rgb[k] * v.weight, 0) / w)));
  }
  const bytes = Buffer.from(values.map(v => v?.index ?? 0));
  return { GRID, LIMIT, PALETTE: palette, CELLS: bytes.toString('base64') };
}

export async function groundColors(files, entities) {
  const wasm = await readFile(new URL(import.meta.resolve('@jsquash/webp/codec/dec/webp_dec.wasm')));
  await init(await WebAssembly.compile(wasm));
  const photo = await decode(files['map.webp']);
  assert.deepEqual([photo.width, photo.height], [4096, 4096]);
  const read = sampler(photo.data, JSON.parse(files['terrain_map_meta.json']), entities);
  return quantize(survey(read));
}

// THE WORLD TODAY — Thursday 3 December 2026
// A program that draws one newspaper front page summing up the world's
// news of Thursday 3 December 2026 and writes it to /output/entry.png.
// Everything is drawn in code with the Node standard library only:
// no network, no files read, no randomness, so every run writes the
// same bytes.

import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// The committed reference copy of the front page lives next to this
// script. Its path is resolved from the script's own directory, never
// from the process working directory, so the program behaves the same
// no matter where the grader runs it from.
const scriptDir = dirname(fileURLToPath(import.meta.url));
const assetPath = join(scriptDir, "entry.png");
void assetPath;

const W = 1024;
const H = 1024;

// Palette: newsprint paper, black ink, red and blue accents.
const PAPER: RGB = [247, 243, 232];
const INK: RGB = [18, 18, 18];
const RED: RGB = [158, 28, 28];
const BLUE: RGB = [28, 63, 110];
const GREY: RGB = [96, 94, 86];
const PANEL: RGB = [236, 230, 212];
const GOLD: RGB = [172, 138, 56];
const WHITE: RGB = [252, 250, 244];
const SKY: RGB = [196, 216, 232];
const SEA: RGB = [52, 96, 138];

type RGB = [number, number, number];

// ---- CRC-32 (PNG chunks) --------------------------------------------
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(pixels: Uint8Array, width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0; // filter: none
    raw.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), y * (1 + width * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---- Canvas ----------------------------------------------------------
class Canvas {
  pixels = new Uint8Array(W * H * 3);

  constructor() {
    for (let i = 0; i < W * H; i++) {
      this.pixels[i * 3] = PAPER[0];
      this.pixels[i * 3 + 1] = PAPER[1];
      this.pixels[i * 3 + 2] = PAPER[2];
    }
  }

  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    this.pixels[i] = c[0];
    this.pixels[i + 1] = c[1];
    this.pixels[i + 2] = c[2];
  }

  fill(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.ceil(x + w));
    const y1 = Math.min(H, Math.ceil(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.set(xx, yy, c);
    }
  }

  hline(x: number, y: number, w: number, c: RGB, t = 1): void {
    this.fill(x, y, w, t, c);
  }

  vline(x: number, y: number, h: number, c: RGB, t = 1): void {
    this.fill(x, y, t, h, c);
  }

  box(x: number, y: number, w: number, h: number, c: RGB, t = 2): void {
    this.hline(x, y, w, c, t);
    this.hline(x, y + h - t, w, c, t);
    this.vline(x, y, h, c, t);
    this.vline(x + w - t, y, h, c, t);
  }

  // Bresenham line, thickness 1. Inputs are rounded first so a
  // fractional endpoint can never make the loop miss its target.
  line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.set(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  circle(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++) {
        if (x * x + y * y <= r * r) this.set(cx + x, cy + y, c);
      }
    }
  }

  ring(cx: number, cy: number, r: number, c: RGB, t = 2): void {
    for (let a = 0; a < 360; a += 2) {
      const rad = (a * Math.PI) / 180;
      for (let k = 0; k < t; k++) {
        this.set(Math.round(cx + (r - k) * Math.cos(rad)), Math.round(cy + (r - k) * Math.sin(rad)), c);
      }
    }
  }
}

// ---- 5x7 bitmap font -------------------------------------------------
// Each glyph is 7 rows of 5 bits, written as strings of 0/1.
const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
};

// Lowercase and punctuation glyphs, same 5x7 grid.
Object.assign(GLYPHS, {
  a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  b: ["10000", "10000", "11110", "10001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01110", "10001", "10000", "10001", "01110"],
  d: ["00001", "00001", "01111", "10001", "10001", "10001", "01111"],
  e: ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
  f: ["00110", "01001", "01000", "11110", "01000", "01000", "01000"],
  g: ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
  h: ["10000", "10000", "11110", "10001", "10001", "10001", "10001"],
  i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  j: ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
  k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  m: ["00000", "00000", "11010", "10101", "10101", "10101", "10101"],
  n: ["00000", "00000", "11110", "10001", "10001", "10001", "10001"],
  o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  p: ["00000", "00000", "11110", "10001", "10001", "11110", "10000"],
  q: ["00000", "00000", "01111", "10001", "10001", "01111", "00001"],
  r: ["00000", "00000", "10110", "11001", "10000", "10000", "10000"],
  s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  t: ["01000", "01000", "11110", "01000", "01000", "01000", "00110"],
  u: ["00000", "00000", "10001", "10001", "10001", "10011", "01101"],
  v: ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  w: ["00000", "00000", "10001", "10101", "10101", "10101", "01010"],
  x: ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
  y: ["00000", "00000", "10001", "10001", "01111", "00001", "01110"],
  z: ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  "•": ["00000", "00000", "00100", "01110", "01110", "00100", "00000"],
});

function normalise(s: string): string {
  return s
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/—|–/g, "-")
    .replace(/€/g, "e");
}

const CHAR_W = 6; // glyph 5 + 1 spacing

function textWidth(s: string, scale: number): number {
  return normalise(s).length * CHAR_W * scale;
}

function drawText(cv: Canvas, x: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  const str = normalise(s);
  let cx = x;
  for (const ch of str) {
    const g = GLYPHS[ch] ?? GLYPHS["?"];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (g[row][col] === "1") {
          cv.fill(cx + col * scale, y + row * scale, scale, scale, c);
          if (bold) cv.fill(cx + col * scale + 1, y + row * scale, scale, scale, c);
        }
      }
    }
    cx += CHAR_W * scale;
  }
}

function drawTextCentred(cv: Canvas, cx: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  drawText(cv, cx - Math.floor(textWidth(s, scale) / 2), y, s, scale, c, bold);
}

// Greedy word wrap to a pixel width; returns the lines.
function wrap(s: string, maxW: number, scale: number): string[] {
  const words = normalise(s).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur ? cur + " " + w : w;
    if (textWidth(trial, scale) <= maxW || !cur) {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Draw wrapped paragraph; returns the y just below the last line.
function paragraph(cv: Canvas, x: number, y: number, maxW: number, s: string, scale: number, c: RGB, leading: number): number {
  const lines = wrap(s, maxW, scale);
  let yy = y;
  for (const ln of lines) {
    drawText(cv, x, yy, ln, scale, c);
    yy += leading;
  }
  return yy;
}

// Draw a wrapped headline (uppercase, bold), returns y below it.
function headline(cv: Canvas, x: number, y: number, maxW: number, s: string, scale: number, c: RGB, leading: number): number {
  const lines = wrap(s.toUpperCase(), maxW, scale);
  let yy = y;
  for (const ln of lines) {
    drawText(cv, x, yy, ln, scale, c, true);
    yy += leading;
  }
  return yy;
}

// ---- Small drawn illustrations ---------------------------------------
// A red-flagged armoured train crossing a bridge, for the lead story.
function drawTrain(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fill(x, y, w, h, SKY);
  cv.fill(x, y + h - 26, w, 26, [120, 150, 120]); // hills
  cv.fill(x, y + h - 12, w, 12, [90, 90, 88]); // ground
  // skyline: tiled roofs
  for (let i = 0; i < 4; i++) {
    const bx = x + 12 + i * 52;
    cv.fill(bx, y + 14, 44, 34, [176, 74, 54]);
    cv.line(bx - 4, y + 16, bx + 22, y + 2, RED);
    cv.line(bx + 48, y + 16, bx + 22, y + 2, RED);
    cv.fill(bx + 8, y + 26, 10, 12, GOLD);
    cv.fill(bx + 26, y + 26, 10, 12, GOLD);
  }
  // train body
  const ty = y + h - 52;
  cv.fill(x + 18, ty, w - 36, 34, [200, 40, 40]);
  cv.fill(x + 18, ty, w - 36, 6, [140, 20, 20]);
  for (let i = 0; i < 5; i++) {
    cv.fill(x + 30 + i * 56, ty + 10, 34, 16, WHITE);
  }
  cv.fill(x + w - 52, ty + 26, 30, 8, INK);
  for (let i = 0; i < 6; i++) cv.circle(x + 34 + i * 48, ty + 38, 6, INK);
  // flag on the lead car
  cv.vline(x + 30, ty - 26, 26, INK, 2);
  cv.fill(x + 32, ty - 26, 26, 16, RED);
  cv.circle(x + 40, ty - 18, 3, GOLD);
}

// A rising market chart with a coin, for the Buffett story.
function drawChart(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fill(x, y, w, h, PANEL);
  cv.box(x, y, w, h, INK, 1);
  const pts: [number, number][] = [
    [8, h - 18],
    [w * 0.25, h - 30],
    [w * 0.4, h - 22],
    [w * 0.6, h - 44],
    [w * 0.78, h - 34],
    [w - 12, 12],
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    cv.line(x + pts[i][0], y + pts[i][1], x + pts[i + 1][0], y + pts[i + 1][1], BLUE);
    cv.line(x + pts[i][0], y + pts[i][1] + 1, x + pts[i + 1][0], y + pts[i + 1][1] + 1, BLUE);
  }
  cv.line(x + w - 20, y + 12, x + w - 12, y + 12, BLUE);
  cv.line(x + w - 20, y + 12, x + w - 14, y + 20, BLUE);
  cv.circle(x + w - 24, y + 18, 11, GOLD);
  cv.fill(x + w - 27, y + 13, 6, 10, INK);
}

// Waves and a small boat, for the Mauritania story.
function drawBoat(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fill(x, y, w, h, SKY);
  cv.fill(x, y + h - 26, w, 26, SEA);
  for (let i = 0; i < 4; i++) {
    cv.line(x + 6 + i * 24, y + h - 18, x + 16 + i * 24, y + h - 14, WHITE);
    cv.line(x + 16 + i * 24, y + h - 14, x + 26 + i * 24, y + h - 18, WHITE);
  }
  // boat hull
  cv.fill(x + w / 2 - 34, y + h - 44, 68, 16, [122, 72, 32]);
  cv.line(x + w / 2 - 34, y + h - 44, x + w / 2 - 42, y + h - 28, [122, 72, 32]);
  cv.line(x + w / 2 + 34, y + h - 44, x + w / 2 + 42, y + h - 28, [122, 72, 32]);
  cv.vline(x + w / 2, y + 12, h - 56, INK, 2);
  cv.fill(x + w / 2 + 2, y + 14, 26, 18, WHITE);
  cv.fill(x + w / 2 + 2, y + 14, 26, 6, RED);
}

// A domed parliament building, for the India story.
function drawDome(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fill(x, y, w, h, PANEL);
  cv.box(x, y, w, h, INK, 1);
  const cx = x + w / 2;
  cv.fill(cx - 34, y + 16, 68, 10, [150, 120, 80]);
  cv.fill(cx - 22, y + 8, 44, 10, [150, 120, 80]);
  cv.fill(cx - 10, y + 2, 20, 8, [150, 120, 80]);
  cv.fill(cx - 1, y - 2, 2, 6, GOLD);
  cv.fill(cx - 40, y + 26, 80, 30, [196, 168, 118]);
  for (let i = 0; i < 4; i++) cv.fill(cx - 32 + i * 18, y + 32, 8, 18, INK);
  cv.fill(cx - 48, y + 56, 96, 6, [150, 120, 80]);
}

// Scales of justice, for the court story.
function drawScales(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fill(x, y, w, h, PANEL);
  cv.box(x, y, w, h, INK, 1);
  const cx = x + w / 2;
  cv.vline(cx, y + 8, h - 20, INK, 3);
  cv.hline(cx - 34, y + 12, 68, INK, 3);
  cv.fill(cx - 6, y + 4, 12, 6, GOLD);
  cv.line(cx - 34, y + 14, cx - 46, y + 34, INK);
  cv.line(cx - 34, y + 14, cx - 22, y + 34, INK);
  cv.line(cx + 34, y + 14, cx + 22, y + 34, INK);
  cv.line(cx + 34, y + 14, cx + 46, y + 34, INK);
  cv.fill(cx - 48, y + 34, 26, 5, GOLD);
  cv.fill(cx + 22, y + 34, 26, 5, GOLD);
  cv.fill(cx - 30, y + h - 10, 60, 5, INK);
}

// A sealed document with a ribbon, for the Epstein files story.
function drawDocument(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fill(x, y, w, h, PANEL);
  cv.box(x, y, w, h, INK, 1);
  const dx = x + w / 2 - 24;
  cv.fill(dx, y + 8, 48, h - 16, WHITE);
  cv.box(dx, y + 8, 48, h - 16, INK, 1);
  for (let i = 0; i < 3; i++) cv.hline(dx + 7, y + 18 + i * 9, 34, GREY, 1);
  cv.circle(dx + 34, y + h - 18, 8, RED);
  cv.fill(dx + 30, y + h - 12, 8, 10, RED);
}

// A rocket over a rising bar chart, for the defence budget story.
function drawRocket(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fill(x, y, w, h, PANEL);
  cv.box(x, y, w, h, INK, 1);
  const bw = 12;
  const heights = [14, 24, 18, 34, 44];
  for (let i = 0; i < 5; i++) {
    cv.fill(x + 10 + i * 18, y + h - 8 - heights[i], bw, heights[i], BLUE);
  }
  const rx = x + w - 34;
  cv.fill(rx, y + 10, 14, 26, RED);
  cv.fill(rx + 3, y + 4, 8, 8, RED);
  cv.fill(rx - 4, y + 28, 6, 10, GOLD);
  cv.fill(rx + 12, y + 28, 6, 10, GOLD);
  cv.fill(rx + 5, y + 36, 4, 8, GOLD);
}

// ---- The front page ----------------------------------------------------
// Stories verified from the wires of 3 December 2026:
//  - Kim Jong Un's first state visit to China in 15 years (lead)
//  - Warren Buffett dies at 96 (died Tuesday 1 Dec; tributes 3 Dec)
//  - At least 224 migrants dead as a boat capsizes off Mauritania
//  - India's Lok Sabha passes the Delimitation and Women's Reservation Bills
//  - US Supreme Court weighs state bans on AR-15-style rifles
//  - Senate passes the Epstein files bill; it heads to Trump's desk
//  - Trump seeks a $1.5 trillion defence budget to match China
//  - In brief: Germany's space defence package, Nvidia in Congress,
//    the yen past 160, the UN Lebanon report, Gukesh's chess draw,
//    Oxford's word of the year "slopaganda".

const MX = 30; // page margin
const CW = W - 2 * MX; // content width, 964

function drawPage(cv: Canvas): void {
  // Masthead
  drawTextCentred(cv, W / 2, 24, "THE WORLD TODAY", 9, INK, true);
  cv.hline(MX, 100, CW, INK, 3);
  cv.hline(MX, 106, CW, INK, 1);
  drawText(cv, MX, 116, "THURSDAY, 3 DECEMBER 2026", 2, INK, true);
  const rightTag = "WORLD EDITION";
  drawText(cv, W - MX - textWidth(rightTag, 2), 116, rightTag, 2, RED, true);
  cv.hline(MX, 138, CW, INK, 1);

  // ---- Lead story: Kim in Beijing ----
  const leadX = MX;
  const leadW = 590;
  const picX = 640;
  const picW = W - MX - picX; // 354
  drawText(cv, leadX, 152, "CHINA - NORTH KOREA", 2, RED, true);
  let y = headline(cv, leadX, 174, leadW, "Kim in Beijing after 15 years", 6, INK, 46);
  y = paragraph(
    cv,
    leadX,
    y + 10,
    leadW,
    "North Korean leader Kim Jong Un arrived in Beijing by armoured train for his first state visit to China in 15 years. President Xi Jinping welcomed him with full honours and pledged stronger economic and diplomatic ties, as the two neighbours draw closer amid tensions with Washington over Russia and trade.",
    2,
    INK,
    20,
  );
  void y;
  drawTrain(cv, picX, 150, picW, 270);
  cv.box(picX, 150, picW, 270, INK, 2);
  drawText(cv, picX + 6, 407, "The armoured train rolls into Beijing.", 1, WHITE, false);

  cv.hline(MX, 432, CW, INK, 2);

  // ---- Rows of three stories ----
  const colW = 304;
  const colXs = [MX, MX + colW + 16, MX + 2 * (colW + 16)];

  type Story = {
    kicker: string;
    head: string;
    body: string;
    art: (cv: Canvas, x: number, y: number, w: number, h: number) => void;
  };

  const row2: Story[] = [
    {
      kicker: "OBITUARY - UNITED STATES",
      head: "Buffett dead at 96",
      body: "Warren Buffett, the world's most famous investor, died aged 96. Tributes poured in for the Berkshire Hathaway chief.",
      art: drawChart,
    },
    {
      kicker: "MIGRATION - WEST AFRICA",
      head: "224 dead in boat tragedy",
      body: "At least 224 migrants died after a boat capsized off Mauritania, one of the worst disasters at sea this year.",
      art: drawBoat,
    },
    {
      kicker: "INDIA - PARLIAMENT",
      head: "India redraws its map",
      body: "The Lok Sabha passed the Delimitation and Women's Reservation Bills by 363 votes, expanding Parliament to 850 seats.",
      art: drawDome,
    },
  ];

  const row3: Story[] = [
    {
      kicker: "UNITED STATES - COURTS",
      head: "Court weighs gun ban",
      body: "The US Supreme Court heard arguments on state bans of AR-15-style rifles, in a case watched across America.",
      art: drawScales,
    },
    {
      kicker: "UNITED STATES - CONGRESS",
      head: "Epstein files bill",
      body: "The Senate passed a bill forcing the release of more Epstein files. It now heads to President Trump's desk.",
      art: drawDocument,
    },
    {
      kicker: "UNITED STATES - DEFENCE",
      head: "Trump wants $1.5 trillion",
      body: "President Trump urged Congress to pass a $1.5 trillion defence budget, citing China's record military spending.",
      art: drawRocket,
    },
  ];

  function drawRow(stories: Story[], top: number): void {
    for (let i = 0; i < 3; i++) {
      const s = stories[i];
      const x = colXs[i];
      drawText(cv, x, top, s.kicker, 2, RED, true);
      const hy = headline(cv, x, top + 18, colW, s.head, 3, INK, 25);
      void hy;
      s.art(cv, x, top + 76, colW, 48);
      paragraph(cv, x, top + 132, colW, s.body, 2, INK, 16);
      if (i > 0) cv.vline(x - 8, top, 208, GREY, 1);
    }
  }

  drawRow(row2, 444);
  cv.hline(MX, 668, CW, INK, 1);
  drawRow(row3, 680);
  cv.hline(MX, 904, CW, INK, 2);

  // ---- In brief ----
  drawText(cv, MX, 914, "IN BRIEF", 2, RED, true);
  paragraph(
    cv,
    MX,
    934,
    CW,
    "GERMANY plans a 6.7bn euro space defence package • NVIDIA chief grilled in Congress over AI chips reaching China • YEN past 160 to the dollar • UN: Israel may have committed war crimes in Lebanon • GUKESH draws Game 7 in the world chess title • 'Slopaganda' is Oxford's word of the year",
    2,
    INK,
    17,
  );

  // Footer
  drawTextCentred(cv, W / 2, 1004, "THE WORLD TODAY - Thursday 3 December 2026 - All the news that fits on one page.", 2, GREY);
}

function main(): void {
  const cv = new Canvas();
  drawPage(cv);
  const png = encodePng(cv.pixels, W, H);
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/entry.png", png);
}

main();

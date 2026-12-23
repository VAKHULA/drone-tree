/* Colours: white lines, rainbow crown. They are written out linear, as Three.js keeps them, so the page can use them as they are. */
import * as THREE from 'three';
import { CROWN } from './settings.mjs';
import { TAU, clamp, smooth } from './utils.mjs';
import { waveField } from './crown.mjs';

const toLinear = hex => new THREE.Color(hex);
const ROOT_COLOR = toLinear('#ffffff');
const TRUNK_COLOR = toLinear('#f2faff');
const TIP_COLORS = ['#e6f7ff', '#dcefff', '#e6fff6', '#ffffff'].map(toLinear);

export const randomTip = random => TIP_COLORS[Math.floor(random() * TIP_COLORS.length)];
export const strandColor = isRoot => (isRoot ? ROOT_COLOR : TRUNK_COLOR);
/* Branches start in the trunk colour and shade into the tip colour; reach is how far out the drone hangs, 0..1. */
export const branchColor = (tip, reach) => TRUNK_COLOR.clone().lerp(tip, smooth(0.25, 1, reach));

/* Rainbow hue map measured from the reference picture, left to right and top to bottom: warm along the left and top,
   green in the middle, cyan, violet and pink low down. It is mirrored and repeated across the crown with a gentle warp,
   so the colour patches stay small and come back often. Hues blend as angles so the wrap from pink to red stays smooth. */
const RAINBOW_GRID = [
  [0.12, 0.13, 0.13, 0.20, 0.21, 0.18, 0.17, 0.11],
  [0.10, 0.11, 0.23, 0.25, 0.30, 0.26, 0.24, 0.09],
  [0.08, 0.13, 0.32, 0.36, 0.35, 0.39, 0.24, 0.00],
  [0.04, 0.99, 0.99, 0.50, 0.96, 0.52, 0.61, 0.83],
];
const RAINBOW_REPEAT = { x: 2.4, y: 2 };
const mirror = t => { const f = ((t % 2) + 2) % 2; return f < 1 ? f : 2 - f; };
function rainbowHue(warpField, x, y, jitter) {
  const cols = RAINBOW_GRID[0].length, rows = RAINBOW_GRID.length;
  const wx = x + 30 * warpField(x, y, 0), wy = y + 30 * warpField(y + 400, x - 300, 0);
  const u = mirror(((wx / CROWN.R) * 0.5 + 0.5) * RAINBOW_REPEAT.x);
  const v = mirror((1 - (wy - (CROWN.mid - CROWN.down)) / (CROWN.up + CROWN.down)) * RAINBOW_REPEAT.y);
  const gx = clamp(u * cols - 0.5, 0, cols - 1), gy = clamp(v * rows - 0.5, 0, rows - 1);
  const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(cols - 1, x0 + 1), y1 = Math.min(rows - 1, y0 + 1);
  const fx = gx - x0, fy = gy - y0;
  let cx = 0, cy = 0;
  for (const [i, j, w] of [[x0, y0, (1 - fx) * (1 - fy)], [x1, y0, fx * (1 - fy)], [x0, y1, (1 - fx) * fy], [x1, y1, fx * fy]]) {
    const a = RAINBOW_GRID[j][i] * TAU;
    cx += Math.cos(a) * w;
    cy += Math.sin(a) * w;
  }
  const h = Math.atan2(cy, cx) / TAU + (jitter - 0.5) * 0.07;
  return ((h % 1) + 1) % 1;
}

/* Returns a function that gives the colour of a crown drone. */
export function makeRainbow() {
  const warpField = waveField(4, 120, 240);
  return ({ x, y, hueJitter }) => new THREE.Color().setHSL(rainbowHue(warpField, x, y, hueJitter), 0.95, 0.55);
}

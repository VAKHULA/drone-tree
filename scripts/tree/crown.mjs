/* The crown: its shape, and a ragged, patchy, clumpy cloud of points that fills it. */
import { CROWN, TRUNK } from './settings.mjs';
import { TAU, clamp, gauss, lerp, random, randomRange, shuffle, smooth, vec3 } from './utils.mjs';

export const CROWN_FLATNESS = CROWN.Rz / CROWN.R;   // the crown is flatter front to back than side to side
const crownRho = (x, z) => Math.hypot(x / CROWN.R, z / CROWN.Rz);

/* Distance from the crown centre scaled so the ellipsoid surface is 1. */
function domeQ(x, y, z) {
  const dy = y - CROWN.mid;
  return Math.hypot(crownRho(x, z), dy / (dy > 0 ? CROWN.up : CROWN.down));
}

export const inBranchZone = p => domeQ(p.x, p.y, p.z) < 0.93;

/* A smooth random field: a sum of plane waves with wavelengths between minLen and maxLen, roughly within -1.5..1.5. */
export function waveField(count, minLen, maxLen) {
  const waves = Array.from({ length: count }, () => {
    const d = vec3(gauss(), gauss(), gauss()).normalize();
    return { x: d.x, y: d.y, z: d.z, k: TAU / randomRange(minLen, maxLen), ph: randomRange(0, TAU) };
  });
  return (x, y, z) => {
    let sum = 0;
    for (const w of waves) sum += Math.sin((w.x * x + w.y * y + w.z * z) * w.k + w.ph);
    return sum / Math.sqrt(count);
  };
}

/* Returns `size` crown drones in random order, so any first part of the list is an even sample of the crown. */
export function fillCrown(size) {
  const edgeField = waveField(5, 120, 260), patchField = waveField(7, 45, 120);
  const edgeAt = (x, y, z) => 1 + 0.1 * edgeField(x, y, z);                           // ragged crown edge
  const patchAt = (x, y, z) => clamp(0.6 + 0.55 * patchField(x, y, z), 0.08, 1);     // denser and sparser patches
  const nearTrunk = (x, y, z) => y < TRUNK.topY + 24 && Math.hypot(x, z) < 54;
  const inCrown = (x, y, z) => domeQ(x, y, z) <= edgeAt(x, y, z) && !nearTrunk(x, y, z);

  function crownPoint() {
    for (;;) {
      const x = randomRange(-1.15, 1.15) * CROWN.R;
      const z = randomRange(-1.15, 1.15) * CROWN.Rz;
      const y = randomRange(CROWN.mid - CROWN.down * 1.15, CROWN.mid + CROWN.up * 1.15);
      if (inCrown(x, y, z)) return [x, y, z];
    }
  }
  /* A point near the crown's upper edge; reach above 1 places it just outside the edge. */
  function edgePoint(lo, hi) {
    for (;;) {
      const [x, y, z] = crownPoint();
      const dy = y - CROWN.mid;
      if (dy < 8 || random() > Math.sqrt(patchAt(x, y, z))) continue;
      const s = (randomRange(lo, hi) * edgeAt(x, y, z)) / domeQ(x, y, z);
      return [x * s, CROWN.mid + dy * s, z * s];
    }
  }

  const densityAt = (x, y, z) => lerp(0.4, 1, smooth(70, 190, y)) * patchAt(x, y, z);   // sparser low down, where the branches show

  const shellEnd = Math.round(size * 0.18);                 // 18 % hug the crown's upper edge
  const clumpsEnd = shellEnd + Math.round(size * 0.3);      // 30 % sit in clumps of different sizes
  const volumeEnd = size - Math.round(size * 0.015);        // the rest fill the volume, except 1.5 % strays
  const pts = [];
  while (pts.length < shellEnd) pts.push(edgePoint(0.86, 1));
  while (pts.length < clumpsEnd) {
    const [cx, cy, cz] = crownPoint();
    if (random() > densityAt(cx, cy, cz)) continue;
    const clumpSize = Math.round(3 + 20 * random() ** 2), spread = randomRange(3, 12);
    const sx = spread * randomRange(0.6, 1.4), sy = spread * randomRange(0.5, 1.1), sz = spread * randomRange(0.6, 1.4);
    for (let i = 0; i < clumpSize && pts.length < clumpsEnd; i++) {
      const x = cx + gauss() * sx, y = cy + gauss() * sy, z = cz + gauss() * sz;
      if (inCrown(x, y, z)) pts.push([x, y, z]);
    }
  }
  while (pts.length < volumeEnd) {
    const p = crownPoint();
    if (random() < densityAt(...p)) pts.push(p);
  }
  while (pts.length < size) pts.push(edgePoint(1, 1.12));   // a few strays just outside the edge

  return shuffle(pts).map(([x, y, z]) => {
    const brightness = 0.18 + 0.82 * random() ** 1.8;   // mostly dim, a few bright
    const hueJitter = random();
    random(); random();   // two draws kept from the retired palettes, so the rest of this tree stays as it is
    return {
      x, y, z, brightness, hueJitter,
      popIn: random() ** 0.9,   // when it lights within the crown's fill window, 0..1
      twinkleRate: randomRange(0.1, 0.3),
      twinklePhase: random(),
    };
  });
}

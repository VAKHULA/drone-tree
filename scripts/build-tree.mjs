/* Bakes the drone tree into tree.bin, which the page reads. Run `yarn build:tree` after changing anything here
   or in scripts/tree. The settings are in scripts/tree/settings.mjs. */
import { writeFileSync } from 'node:fs';
import { FADE_DURATION, GROW, LINE_DRONES, PAUSE_DURATION, TOTAL_DRONES, TWINKLE_DURATION } from './tree/settings.mjs';
import { mulberry32 } from './tree/utils.mjs';
import { placeAlong } from './tree/lines.mjs';
import { growSkeleton, strandTime, trunkTopTime } from './tree/skeleton.mjs';
import { fillCrown } from './tree/crown.mjs';
import { branchColor, makeRainbow, randomTip, strandColor } from './tree/colors.mjs';

/* Line drones, evenly spaced along every line. Their own generator keeps the tree's shape independent of the spacing. */
function hangLineDrones({ strands, limbs, offshoots }) {
  const lineRandom = mulberry32(4242);
  const lineRange = (a, b) => a + (b - a) * lineRandom();
  const branches = [...limbs, ...offshoots];
  const totalLength = [...strands, ...branches].reduce((sum, line) => sum + line.length, 0);
  const maxReach = Math.max(...branches.map(line => line.d0 + line.length));
  const spacing = totalLength / LINE_DRONES;
  const drones = [];

  for (const strand of strands) {
    lineRandom();   // a draw kept from when strands had a tip colour too, so the drones stay where they are
    const rootBrightness = lineRange(0.6, 0.75);
    placeAlong(strand.pts, spacing, lineRange(0, spacing), (x, y, z, s) => {
      const isRoot = s < strand.rootLen;
      drones.push({
        x, y, z,
        color: strandColor(isRoot),
        lightOn: strandTime(strand, s),
        brightness: isRoot ? rootBrightness : 0.8,
      });
    });
  }

  const brightnessOf = line => {
    if (line.twig) return lineRange(0.42, 0.5);
    return limbs.includes(line) ? lineRange(0.55, 0.7) : lineRange(0.5, 0.6);
  };
  for (const line of branches) {
    const tip = randomTip(lineRandom), brightness = brightnessOf(line);
    placeAlong(line.pts, spacing, lineRange(0, spacing), (x, y, z, s) => {
      drones.push({
        x, y, z,
        color: branchColor(tip, (line.d0 + s) / maxReach),
        lightOn: line.t0 + s / line.speed,
        brightness,
        onBranch: true,
      });
    });
  }
  return drones;
}

function nearest(drones, { x, y, z }) {
  let best = null, bestD2 = Infinity;
  for (const drone of drones) {
    const d2 = (drone.x - x) ** 2 + (drone.y - y) ** 2 + (drone.z - z) ** 2;
    if (d2 < bestD2) { bestD2 = d2; best = drone; }
  }
  return { drone: best, distance: Math.sqrt(bestD2) };
}

/* Crown drones light once the crown starts filling, each at its own moment, but never before the branch beside it. */
function hangCrownDrones(leaves, lineDrones) {
  const crownStart = trunkTopTime + GROW.crownDelay;
  const branchDrones = lineDrones.filter((drone, i) => i % 3 === 0 && drone.onBranch);   // every third is plenty
  const rainbow = makeRainbow();
  return leaves.map(leaf => {
    const { drone: branch, distance } = nearest(branchDrones, leaf);
    const lightOn = Math.max(branch.lightOn + 0.1 + distance / 160, crownStart + GROW.crownSpread * leaf.popIn);
    return { ...leaf, color: rainbow(leaf), lightOn };
  });
}

/* tree.bin is little-endian. A float32 header: drone count, line drone count, time the tree is complete, show length
   and position scale. Then one int16 block per attribute, with every value stored as a fraction (-1..1 maps to
   -32767..32767), which the GPU unpacks by itself: position (x, y, z, times the position scale), colour (r, g, b, linear),
   timing (light on, light off, times the show length) and glow (brightness, twinkles per second, twinkle phase).
   Line drones come first. */
function writeTree(drones, { lineCount, treeComplete, showLength }) {
  const positionScale = drones.reduce((max, { x, y, z }) => Math.max(max, Math.abs(x), Math.abs(y), Math.abs(z)), 0);
  const header = Float32Array.of(drones.length, lineCount, treeComplete, showLength, positionScale);
  const blocks = Int16Array.from([
    ...drones.flatMap(({ x, y, z }) => [x / positionScale, y / positionScale, z / positionScale]),
    ...drones.flatMap(({ color }) => color.toArray()),
    ...drones.flatMap(({ lightOn, lightOff }) => [lightOn / showLength, lightOff / showLength]),
    ...drones.flatMap(({ brightness, twinkleRate = 0, twinklePhase = 0 }) => [brightness, twinkleRate, twinklePhase]),
  ], value => Math.round(value * 32767));
  writeFileSync(new URL('../tree.bin', import.meta.url), Buffer.concat([header, blocks].map(a => Buffer.from(a.buffer))));
  return header.byteLength + blocks.byteLength;
}

/* The lines come first: every step draws from the same random generator, so their order shapes the tree.
   Spacing the line drones evenly lands near LINE_DRONES rather than exactly on it, so the crown grows a few drones
   to spare and gets cut to the exact total. */
const lineDrones = hangLineDrones(growSkeleton());
const leaves = fillCrown(TOTAL_DRONES - LINE_DRONES + 400).slice(0, TOTAL_DRONES - lineDrones.length);
const crownDrones = hangCrownDrones(leaves, lineDrones);
const drones = [...lineDrones, ...crownDrones];

/* The show: the tree is complete and twinkles, then every drone goes dark at a random moment of the fade,
   and after a dark pause it starts over. */
const lastLight = crownDrones.reduce((latest, drone) => Math.max(latest, drone.lightOn), 0);
const treeComplete = Math.ceil((lastLight + 0.4) * 2) / 2;
const fadeStart = treeComplete + TWINKLE_DURATION;
const showLength = fadeStart + FADE_DURATION + PAUSE_DURATION;
const fadeRandom = mulberry32(2718);
for (const drone of drones) drone.lightOff = fadeStart + fadeRandom() * FADE_DURATION;

const bytes = writeTree(drones, { lineCount: lineDrones.length, treeComplete, showLength });
console.log(`tree.bin: ${lineDrones.length} line drones, ${crownDrones.length} crown drones, tree complete at ${treeComplete} s, show ${showLength} s, ${(bytes / 1024).toFixed(0)} KB`);

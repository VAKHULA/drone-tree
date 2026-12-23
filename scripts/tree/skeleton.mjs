/* The tree skeleton: strands (root + trunk), limbs (main branches), then offshoots (tendrils, forks and twigs).
   Every limb and offshoot knows t0 (when its light starts), speed (how fast the light runs) and d0 (how far from the
   trunk it starts). */
import { GROW, LIMBS, SPEED, STRANDS, TRUNK } from './settings.mjs';
import { DEG, TAU, clamp, lerp, mulberry32, random, randomIn, randomRange, shuffle, smooth, vec3 } from './utils.mjs';
import { CROWN_FLATNESS } from './crown.mjs';
import { arcLine, azOf, dirFrom, elOf, makeLine, smoothPolyline, tangentAt } from './lines.mjs';

function trunkRadius(v) {
  const w = TRUNK.waistAt;
  if (v < w) return TRUNK.rWaist + (TRUNK.rBase - TRUNK.rWaist) * (1 - v / w) ** 2;
  return TRUNK.rWaist + (TRUNK.rTop - TRUNK.rWaist) * ((v - w) / (1 - w)) ** 2;
}
const trunkY = v => lerp(TRUNK.baseY, TRUNK.topY, v);
const twistAt = v => TRUNK.twist * v;

/* Light timing. The root tips light as a ring on the ground, the light runs in to the trunk foot and climbs the strand. */
const delayRandom = mulberry32(31337);
const startDelay = max => delayRandom() * max;
const footTime = GROW.start + GROW.roots;
const trunkTime = y => footTime + ((y - TRUNK.baseY) / (TRUNK.topY - TRUNK.baseY)) * GROW.trunk;
export const trunkTopTime = trunkTime(TRUNK.topY);
export function strandTime(strand, s) {
  if (s < strand.rootLen) return strand.delay + GROW.start + (s / strand.rootLen) * GROW.roots;
  return strand.delay + footTime + ((s - strand.rootLen) / strand.trunkLen) * GROW.trunk;
}

/* A strand runs from a root tip on the ground, sweeps round into the trunk foot and climbs the trunk. */
function makeStrand(s) {
  const thTop = ((s + randomRange(-0.25, 0.25)) / STRANDS) * TAU;
  const thBase = thTop - twistAt(1);
  const pts = [];
  const longRoot = s % 2 === 0;
  const R0 = longRoot ? randomRange(62, 108) : randomRange(38, 56);
  const turns = longRoot ? randomRange(0.3, 0.7) : randomRange(0.08, 0.2);
  const yR = longRoot ? randomRange(2, 16) : randomRange(2, 8);
  const rise = longRoot ? 0.45 : 0.2;
  const rootSteps = Math.ceil(turns * TAU * (TRUNK.rBase + R0) / 2 + (R0 - TRUNK.rBase) + TRUNK.baseY);
  for (let k = 0; k <= rootSteps; k++) {
    const u = k / rootSteps;
    const r = TRUNK.rBase + (R0 - TRUNK.rBase) * (1 - u) ** 1.3;
    const th = thBase - turns * TAU * (1 - u);
    pts.push(vec3(Math.cos(th) * r, lerp(yR, TRUNK.baseY, smooth(rise, 1, u)), Math.sin(th) * r));
  }
  const iBase = pts.length - 1;
  const trunkSteps = Math.ceil((TRUNK.topY - TRUNK.baseY) * 1.5);
  const wa = randomRange(0.6, 1.6), wf = randomRange(1.2, 2.2), wp = randomRange(0, TAU);
  for (let k = 1; k <= trunkSteps; k++) {
    const v = k / trunkSteps;
    const th = thBase + twistAt(v) + 0.04 * Math.sin(v * wf * TAU + wp);
    const r = trunkRadius(v) + wa * Math.sin(v * wf * 1.7 * TAU + 2 * wp);
    pts.push(vec3(Math.cos(th) * r, trunkY(v), Math.sin(th) * r));
  }
  smoothPolyline(pts, 5, 2);
  const line = makeLine(pts);
  const rootLen = line.cum[iBase];
  return { ...line, iBase, rootLen, trunkLen: line.length - rootLen };
}

/* Where each limb goes: el0 is its angle leaving the trunk, el1 its angle at the end (degrees), v the trunk height it leaves at
   (0 foot, 1 top), len its longest reach. Sideways and drooping limbs leave the trunk lower down. */
const LIMB_CLASSES = [
  { n: 5, el0: [70, 82], el1: [50, 65], v: [0.97, 1], len: 170 },
  { n: 7, el0: [52, 64], el1: [28, 44], v: [0.94, 1], len: 250 },
  { n: 8, el0: [36, 50], el1: [8, 24], v: [0.88, 0.98], len: 340 },
  { n: 12, el0: [20, 34], el1: [-10, 6], v: [0.8, 0.92], len: 340 },
  { n: 8, el0: [8, 20], el1: [-32, -16], v: [0.7, 0.82], len: 340 },
];

/* Neighbouring limbs share a strand and peel off it at the height their class asks for: each first follows the strand,
   then eases out into its own direction. */
function growLimbs(strands, limbClasses) {
  const limbs = [];
  const byStrand = Array.from({ length: STRANDS }, () => []);
  for (let i = 0; i < LIMBS; i++) byStrand[Math.floor(((i + 0.5) * STRANDS) / LIMBS)].push(i);
  byStrand.forEach((group, s) => {
    const strand = strands[s], n = strand.pts.length;
    const starts = group.map(i => {
      const yStart = trunkY(randomIn(limbClasses[i].v));
      let j = strand.iBase;
      while (j < n - 1 && strand.pts[j].y < yStart) j++;
      return j;
    });
    group.forEach((i, k) => {
      const cls = limbClasses[i], j = starts[k], p = strand.pts[j];
      const lead = tangentAt(strand.pts, j);
      const th = Math.atan2(p.z, p.x) + (k - (group.length - 1) / 2) * 0.28 + randomRange(-0.06, 0.06);
      const az = Math.atan2(Math.sin(th) / CROWN_FLATNESS, Math.cos(th));
      const el0 = randomIn(cls.el0) * DEG, el1 = randomIn(cls.el1) * DEG;
      const pts = arcLine(p, dirFrom(az, el0), dirFrom(az, el1), cls.len,
        randomRange(45, 85), randomRange(0.3, 0.5), lead, randomRange(22, 38));
      const t0 = strandTime(strand, strand.cum[j]) + startDelay(GROW.sprigDelay);
      limbs.push(makeLine(pts, { t0, speed: SPEED.limb, d0: 0 }));
    });
    /* The strand ends where its highest limb leaves, so that limb carries the line on without a break. */
    const top = Math.max(...starts);
    strand.pts.length = top + 1;
    strand.cum = strand.cum.slice(0, top + 1);
    strand.length = strand.cum[top];
  });
  return limbs;
}

/* A loose tendril curls off the trunk in a loop and hangs down (a prolate cycloid in the plane facing outward). */
function makeTendril(th, y0, scale) {
  const out = vec3(Math.cos(th), 0, Math.sin(th));
  const r0 = trunkRadius((y0 - TRUNK.baseY) / (TRUNK.topY - TRUNK.baseY));
  const start = vec3(out.x * r0, y0, out.z * r0);
  const pts = [];
  for (let k = 0; k <= 160; k++) {
    const t = Math.PI + (k / 160) * 2.35 * Math.PI;
    const X = (3.4 * (t - Math.PI) - 10 * Math.sin(t)) * scale;
    const Y = -10 * (1 + Math.cos(t)) * scale - 0.12 * X;
    pts.push(start.clone().addScaledVector(out, X).add(vec3(0, Y, 0)));
  }
  smoothPolyline(pts, 2, 1);
  return makeLine(pts, { t0: trunkTime(y0) + startDelay(GROW.sprigDelay), speed: SPEED.tendril, d0: 0 });
}

/* How many forks a line may grow, by its level (0 limb, 1 fork): where along the line each one sits and how likely it is. */
const FORK_PLANS = [
  [{ at: [0.3, 0.5], chance: 0.85 }, { at: [0.55, 0.8], chance: 0.6 }],
  [{ at: [0.35, 0.7], chance: 0.5 }],
];
const randomSide = () => (random() < 0.5 ? -1 : 1);

/* Forks that split off the line and curve away, with their own offshoots, then short twigs along it. */
function growOffshoots(line, level = 0) {
  const { pts, cum, length, t0, speed, d0 } = line;
  if (length < 20) return [];
  const indexAt = s => {
    let i = 0;
    while (i < pts.length - 1 && cum[i] < s) i++;
    return i;
  };
  const sprout = (sproutPts, i, props) =>
    makeLine(sproutPts, { t0: t0 + cum[i] / speed + startDelay(GROW.sprigDelay), d0: d0 + cum[i], ...props });
  const offshoots = [];

  const forks = (FORK_PLANS[level] ?? []).map(({ at, chance }) => ({ at: randomIn(at), chance }));
  let side = randomSide();
  for (const { at, chance } of forks) {
    if (random() > chance) continue;
    const i = indexAt(at * length), dir = tangentAt(pts, i);
    const target = random() < 0.35
      ? dirFrom(azOf(dir) + randomRange(-0.15, 0.15), clamp(elOf(dir) + side * randomRange(0.3, 0.55), -0.8, 1.35))
      : dirFrom(azOf(dir) + side * randomRange(0.3, 0.6), clamp(elOf(dir) + randomRange(-0.25, 0.15), -0.8, 1.35));
    side = -side;
    const forkPts = arcLine(pts[i], dir, target, level === 0 ? 200 : 120, randomRange(40, 80), randomRange(0.25, 0.4));
    if (forkPts.length < 10) continue;
    const fork = sprout(forkPts, i, { speed: SPEED.fork * 0.92 ** level });
    offshoots.push(fork, ...growOffshoots(fork, level + 1));
  }

  for (let s = randomRange(16, 30); s < length - 8; s += randomRange(18, 32)) {
    if (random() > 0.25) continue;
    const i = indexAt(s), dir = tangentAt(pts, i);
    const target = dirFrom(azOf(dir) + randomSide() * randomRange(0.5, 1), clamp(elOf(dir) + randomRange(-0.1, 0.4), -0.7, 1.35));
    const twigPts = arcLine(pts[i], dir, target, randomRange(8, 20), 6, 0.1);
    if (twigPts.length < 5) continue;
    offshoots.push(sprout(twigPts, i, { speed: SPEED.twig, twig: true }));
  }
  return offshoots;
}

/* The order of the steps matters: they all draw from the same random generator. */
export function growSkeleton() {
  const limbClasses = shuffle(LIMB_CLASSES.flatMap(c => Array(c.n).fill(c)));
  const strands = Array.from({ length: STRANDS }, (_, s) => makeStrand(s));
  for (const strand of strands) strand.delay = startDelay(GROW.lineDelay);
  const limbs = growLimbs(strands, limbClasses);
  const offshoots = [
    makeTendril(Math.PI - 0.42, 74, 1.6),
    makeTendril(0.62, 82, 0.9),
    ...limbs.flatMap(limb => growOffshoots(limb)),
  ];
  return { strands, limbs, offshoots };
}

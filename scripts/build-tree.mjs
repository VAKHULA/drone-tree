/* Bakes the drone tree into tree.bin, which index.html reads. Run `yarn build:tree` after changing anything here.
   Distances are in metres, times in seconds. */
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';

/* =========================================================================================
   Settings
   ========================================================================================= */
const TOTAL_DRONES = 15947;   // the Guinness record count
const LINE_DRONES = 2500;     // drones on the roots, trunk and branches; the crown gets the rest
const STRANDS = 20;           // lines that make up the trunk, each ending in a root
const LIMBS = 40;             // main branches, two per strand

const TRUNK = { baseY: 34, topY: 96, rBase: 32, rWaist: 27, rTop: 46, waistAt: 0.5, twist: Math.PI * 0.22 };
/* The crown is an ellipsoid around (0, mid, 0): R and Rz are its half-widths, up and down its reach above and below mid. */
const CROWN = { R: 255, Rz: 150, mid: 100, up: 200, down: 45 };

const GROW = {
  start: 1.2,          // the root tips light up
  roots: 1.6,          // the light runs in from the root tips to the trunk foot
  trunk: 1.0,          // and climbs the trunk
  crownDelay: 1.2,     // the crown starts filling this long after the light reaches the trunk top
  crownSpread: 3.0,    // and takes about this long
  lineDelay: 0.4,      // longest random wait before a strand lights
  sprigDelay: 0.25,    // longest random wait before a branch, fork or twig lights
};
const SPEED = { limb: 95, fork: 85, twig: 70, tendril: 60 };   // how fast the light runs along each kind of line, m/s
const FADE_DURATION = 3.5;                                      // every drone goes dark at a random moment within this window

/* =========================================================================================
   Utilities
   ========================================================================================= */
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/* One seeded generator builds the tree, so every build gives the same tree. Every call to it shifts all later shapes,
   which is why timing details draw from generators of their own. */
const rnd = mulberry32(17102025);
const rr = (a, b) => a + (b - a) * rnd();
const pick = ([a, b]) => rr(a, b);
function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = rnd();
  while (v === 0) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/* =========================================================================================
   Crown shape
   ========================================================================================= */
const ZS = CROWN.Rz / CROWN.R;   // the crown is flatter front to back than side to side
const crownRho = (x, z) => Math.hypot(x / CROWN.R, z / CROWN.Rz);
/* Distance from the crown centre scaled so the ellipsoid surface is 1. */
function domeQ(x, y, z) {
  const dy = y - CROWN.mid;
  return Math.hypot(crownRho(x, z), dy / (dy > 0 ? CROWN.up : CROWN.down));
}
const inBranchZone = p => domeQ(p.x, p.y, p.z) < 0.93;

/* A heading az around the trunk and an angle el above the horizon. Headings are squashed front to back like the crown,
   so branches reach its flatter sides in proportion. */
const dirFrom = (az, el) => V(Math.cos(az) * Math.cos(el), Math.sin(el), ZS * Math.sin(az) * Math.cos(el)).normalize();
const azOf = d => Math.atan2(d.z / ZS, d.x);
const elOf = d => Math.asin(clamp(d.y, -1, 1));
const anyPerp = d => V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize();

/* =========================================================================================
   Lines
   ========================================================================================= */
function arcLengths(pts) {
  const c = new Float64Array(pts.length);
  for (let k = 1; k < pts.length; k++) c[k] = c[k - 1] + pts[k].distanceTo(pts[k - 1]);
  return c;
}
function smoothPolyline(pts, radius, passes) {
  const n = pts.length;
  for (let p = 0; p < passes; p++) {
    const src = pts.map(v => v.clone());
    for (let i = 1; i < n - 1; i++) {
      const a = Math.max(0, i - radius), b = Math.min(n - 1, i + radius);
      const acc = V();
      for (let j = a; j <= b; j++) acc.add(src[j]);
      pts[i].copy(acc.multiplyScalar(1 / (b - a + 1)));
    }
  }
}
const tangentAt = (pts, i) => pts[Math.min(pts.length - 1, i + 2)].clone().sub(pts[Math.max(0, i - 2)]).normalize();
/* Calls fn(x, y, z, s) every `spacing` metres along the polyline, starting `phase` metres in. */
function placeAlong(pts, spacing, phase, fn) {
  let s = phase, acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], seg = a.distanceTo(b);
    while (s <= acc + seg) {
      const f = seg > 1e-6 ? (s - acc) / seg : 0;
      fn(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f, s);
      s += spacing;
    }
    acc += seg;
  }
}

/* A branch line leaves along dir0 and bends toward its end direction over bendLen metres, meandering as it goes;
   it stops where it would leave the crown. With lead, it first follows that direction and eases into dir0 over leadLen metres. */
function arcLine(start, dir0, target, maxLen, bendLen, sway, lead = null, leadLen = 0) {
  const n1 = anyPerp(target), n2 = V().crossVectors(target, n1).normalize();
  const l1 = rr(55, 95), l2 = rr(28, 48), p1 = rr(0, TAU), p2 = rr(0, TAU);
  const N = Math.ceil(maxLen), step = maxLen / N;
  const pts = [start.clone()];
  const p = start.clone(), d = V();
  for (let i = 1; i <= N; i++) {
    const s = i * step, ramp = smooth(6, 50, s);
    d.copy(dir0).lerp(target, smooth(0, bendLen, s)).normalize();
    if (lead) d.lerp(lead, 1 - smooth(0, leadLen, s)).normalize();
    d.addScaledVector(n1, sway * ramp * Math.sin((s / l1) * TAU + p1));
    d.addScaledVector(n2, 0.6 * sway * ramp * Math.sin((s / l2) * TAU + p2)).normalize();
    p.addScaledVector(d, step);
    if (!inBranchZone(p)) break;
    pts.push(p.clone());
  }
  return pts;
}

/* =========================================================================================
   Tree skeleton: strands (root + trunk), limbs (main branches), then tendrils, forks and twigs
   ========================================================================================= */
function trunkRadius(v) {
  const w = TRUNK.waistAt;
  if (v < w) return TRUNK.rWaist + (TRUNK.rBase - TRUNK.rWaist) * (1 - v / w) ** 2;
  return TRUNK.rWaist + (TRUNK.rTop - TRUNK.rWaist) * ((v - w) / (1 - w)) ** 2;
}
const trunkY = v => lerp(TRUNK.baseY, TRUNK.topY, v);
const twistAt = v => TRUNK.twist * v;

/* Where each limb goes: el0 is its angle leaving the trunk, el1 its angle at the end (degrees), v the trunk height it leaves at
   (0 foot, 1 top), len its longest reach. Sideways and drooping limbs leave the trunk lower down. */
const LIMB_CLASSES = [
  { n: 5, el0: [70, 82], el1: [50, 65], v: [0.97, 1], len: 170 },
  { n: 7, el0: [52, 64], el1: [28, 44], v: [0.94, 1], len: 250 },
  { n: 8, el0: [36, 50], el1: [8, 24], v: [0.88, 0.98], len: 340 },
  { n: 12, el0: [20, 34], el1: [-10, 6], v: [0.8, 0.92], len: 340 },
  { n: 8, el0: [8, 20], el1: [-32, -16], v: [0.7, 0.82], len: 340 },
];
const limbClass = shuffle(LIMB_CLASSES.flatMap(c => Array(c.n).fill(c)));

/* A strand runs from a root tip on the ground, sweeps round into the trunk foot and climbs the trunk. */
function makeStrand(s) {
  const thTop = ((s + rr(-0.25, 0.25)) / STRANDS) * TAU;
  const thBase = thTop - twistAt(1);
  const pts = [];
  const longRoot = s % 2 === 0;
  const R0 = longRoot ? rr(62, 108) : rr(38, 56);
  const turns = longRoot ? rr(0.3, 0.7) : rr(0.08, 0.2);
  const yR = longRoot ? rr(2, 16) : rr(2, 8);
  const rise = longRoot ? 0.45 : 0.2;
  const rootSteps = Math.ceil(turns * TAU * (TRUNK.rBase + R0) / 2 + (R0 - TRUNK.rBase) + TRUNK.baseY);
  for (let k = 0; k <= rootSteps; k++) {
    const u = k / rootSteps;
    const r = TRUNK.rBase + (R0 - TRUNK.rBase) * (1 - u) ** 1.3;
    const th = thBase - turns * TAU * (1 - u);
    pts.push(V(Math.cos(th) * r, lerp(yR, TRUNK.baseY, smooth(rise, 1, u)), Math.sin(th) * r));
  }
  const iBase = pts.length - 1;
  const trunkSteps = Math.ceil((TRUNK.topY - TRUNK.baseY) * 1.5);
  const wa = rr(0.6, 1.6), wf = rr(1.2, 2.2), wp = rr(0, TAU);
  for (let k = 1; k <= trunkSteps; k++) {
    const v = k / trunkSteps;
    const th = thBase + twistAt(v) + 0.04 * Math.sin(v * wf * TAU + wp);
    const r = trunkRadius(v) + wa * Math.sin(v * wf * 1.7 * TAU + 2 * wp);
    pts.push(V(Math.cos(th) * r, trunkY(v), Math.sin(th) * r));
  }
  smoothPolyline(pts, 5, 2);
  const cum = arcLengths(pts);
  const rootLen = cum[iBase], length = cum[pts.length - 1];
  return { pts, cum, iBase, rootLen, trunkLen: length - rootLen, length };
}
const strands = Array.from({ length: STRANDS }, (_, s) => makeStrand(s));

/* Light timing. The root tips light as a ring on the ground, the light runs in to the trunk foot and climbs the strand. */
const delayRnd = mulberry32(31337);
const startDelay = max => delayRnd() * max;
const tFoot = GROW.start + GROW.roots;
const trunkTime = y => tFoot + ((y - TRUNK.baseY) / (TRUNK.topY - TRUNK.baseY)) * GROW.trunk;
const tTop = trunkTime(TRUNK.topY);
for (const strand of strands) strand.delay = startDelay(GROW.lineDelay);
function strandTime(strand, s) {
  if (s < strand.rootLen) return strand.delay + GROW.start + (s / strand.rootLen) * GROW.roots;
  return strand.delay + tFoot + ((s - strand.rootLen) / strand.trunkLen) * GROW.trunk;
}

/* Neighbouring limbs share a strand and peel off it at the height their class asks for: each first follows the strand,
   then eases out into its own direction. */
const limbs = [];
{
  const byStrand = Array.from({ length: STRANDS }, () => []);
  for (let i = 0; i < LIMBS; i++) byStrand[Math.floor(((i + 0.5) * STRANDS) / LIMBS)].push(i);
  byStrand.forEach((group, s) => {
    const strand = strands[s], n = strand.pts.length;
    const starts = group.map(i => {
      const yStart = trunkY(pick(limbClass[i].v));
      let j = strand.iBase;
      while (j < n - 1 && strand.pts[j].y < yStart) j++;
      return j;
    });
    group.forEach((i, k) => {
      const cls = limbClass[i], j = starts[k], p = strand.pts[j];
      const lead = tangentAt(strand.pts, j);
      const th = Math.atan2(p.z, p.x) + (k - (group.length - 1) / 2) * 0.28 + rr(-0.06, 0.06);
      const az = Math.atan2(Math.sin(th) / ZS, Math.cos(th));
      const el0 = pick(cls.el0) * DEG, el1 = pick(cls.el1) * DEG;
      const pts = arcLine(p, dirFrom(az, el0), dirFrom(az, el1), cls.len, rr(45, 85), rr(0.3, 0.5), lead, rr(22, 38));
      const cum = arcLengths(pts);
      limbs.push({ pts, cum, length: cum[cum.length - 1], t0: strandTime(strand, strand.cum[j]) + startDelay(GROW.sprigDelay) });
    });
    /* The strand ends where its highest limb leaves, so that limb carries the line on without a break. */
    const top = Math.max(...starts);
    strand.pts.length = top + 1;
    strand.cum = strand.cum.slice(0, top + 1);
    strand.length = strand.cum[top];
  });
}

/* Offshoots: tendrils that curl off the trunk, forks that split off a line and curve away, and short twigs.
   Each keeps t0 (when its light starts), speed, d0 (distance from the trunk where it starts) and whether it is a twig. */
const offshoots = [];
function addOffshoot(pts, t0, speed, d0, twig) {
  const cum = arcLengths(pts);
  const o = { pts, cum, length: cum[cum.length - 1], t0, speed, d0, twig };
  offshoots.push(o);
  return o;
}

/* A loose tendril curls off the trunk in a loop and hangs down (a prolate cycloid in the plane facing outward). */
function makeTendril(th, y0, scale) {
  const out = V(Math.cos(th), 0, Math.sin(th));
  const r0 = trunkRadius((y0 - TRUNK.baseY) / (TRUNK.topY - TRUNK.baseY));
  const start = V(out.x * r0, y0, out.z * r0);
  const pts = [];
  for (let k = 0; k <= 160; k++) {
    const t = Math.PI + (k / 160) * 2.35 * Math.PI;
    const X = (3.4 * (t - Math.PI) - 10 * Math.sin(t)) * scale;
    const Y = -10 * (1 + Math.cos(t)) * scale - 0.12 * X;
    pts.push(start.clone().addScaledVector(out, X).add(V(0, Y, 0)));
  }
  smoothPolyline(pts, 2, 1);
  addOffshoot(pts, trunkTime(y0) + startDelay(GROW.sprigDelay), SPEED.tendril, 0, false);
}
makeTendril(Math.PI - 0.42, 74, 1.6);
makeTendril(0.62, 82, 0.9);

/* Forks (up to two on a limb, one on a fork) and twigs along the line that starts lighting at t0. */
function growOffshoots(pts, cum, t0, speed, d0, level) {
  const n = pts.length, span = cum[n - 1];
  if (span < 20) return;
  const indexAt = s => { let i = 0; while (i < n - 1 && cum[i] < s) i++; return i; };
  const timeAt = i => t0 + cum[i] / speed;
  const plan = level === 0 ? [[rr(0.3, 0.5), 0.85], [rr(0.55, 0.8), 0.6]] : level === 1 ? [[rr(0.35, 0.7), 0.5]] : [];
  let side = rnd() < 0.5 ? -1 : 1;
  for (const [at, chance] of plan) {
    if (rnd() > chance) continue;
    const i = indexAt(at * span), T = tangentAt(pts, i);
    const target = rnd() < 0.35
      ? dirFrom(azOf(T) + rr(-0.15, 0.15), clamp(elOf(T) + side * rr(0.3, 0.55), -0.8, 1.35))
      : dirFrom(azOf(T) + side * rr(0.3, 0.6), clamp(elOf(T) + rr(-0.25, 0.15), -0.8, 1.35));
    side = -side;
    const fork = arcLine(pts[i], T, target, level === 0 ? 200 : 120, rr(40, 80), rr(0.25, 0.4));
    if (fork.length < 10) continue;
    const o = addOffshoot(fork, timeAt(i) + startDelay(GROW.sprigDelay), SPEED.fork * 0.92 ** level, d0 + cum[i], false);
    growOffshoots(fork, o.cum, o.t0, o.speed, o.d0, level + 1);
  }
  for (let s = rr(16, 30); s < span - 8; s += rr(18, 32)) {
    if (rnd() > 0.25) continue;
    const i = indexAt(s), T = tangentAt(pts, i), sd = rnd() < 0.5 ? -1 : 1;
    const twig = arcLine(pts[i], T, dirFrom(azOf(T) + sd * rr(0.5, 1), clamp(elOf(T) + rr(-0.1, 0.4), -0.7, 1.35)), rr(8, 20), 6, 0.1);
    if (twig.length < 5) continue;
    addOffshoot(twig, timeAt(i) + startDelay(GROW.sprigDelay), SPEED.twig, d0 + cum[i], true);
  }
}
for (const limb of limbs) growOffshoots(limb.pts, limb.cum, limb.t0, SPEED.limb, 0, 0);

/* =========================================================================================
   Crown fill: a ragged, patchy, clumpy cloud of points
   ========================================================================================= */
/* A smooth random field: a sum of plane waves with wavelengths between minLen and maxLen, roughly within -1.5..1.5. */
function waveField(count, minLen, maxLen) {
  const waves = Array.from({ length: count }, () => {
    const d = V(gauss(), gauss(), gauss()).normalize();
    return { x: d.x, y: d.y, z: d.z, k: TAU / rr(minLen, maxLen), ph: rr(0, TAU) };
  });
  return (x, y, z) => {
    let sum = 0;
    for (const w of waves) sum += Math.sin((w.x * x + w.y * y + w.z * z) * w.k + w.ph);
    return sum / Math.sqrt(count);
  };
}
const edgeField = waveField(5, 120, 260), patchField = waveField(7, 45, 120);
const edgeAt = (x, y, z) => 1 + 0.1 * edgeField(x, y, z);                           // ragged crown edge
const patchAt = (x, y, z) => clamp(0.6 + 0.55 * patchField(x, y, z), 0.08, 1);     // denser and sparser patches
const nearTrunk = (x, y, z) => y < TRUNK.topY + 24 && Math.hypot(x, z) < 54;
const inCrown = (x, y, z) => domeQ(x, y, z) <= edgeAt(x, y, z) && !nearTrunk(x, y, z);

function crownPoint() {
  for (;;) {
    const x = rr(-1.15, 1.15) * CROWN.R;
    const z = rr(-1.15, 1.15) * CROWN.Rz;
    const y = rr(CROWN.mid - CROWN.down * 1.15, CROWN.mid + CROWN.up * 1.15);
    if (inCrown(x, y, z)) return [x, y, z];
  }
}
/* A point near the crown's upper edge; reach above 1 places it just outside the edge. */
function edgePoint(lo, hi) {
  for (;;) {
    const [x, y, z] = crownPoint();
    const dy = y - CROWN.mid;
    if (dy < 8 || rnd() > Math.sqrt(patchAt(x, y, z))) continue;
    const s = (rr(lo, hi) * edgeAt(x, y, z)) / domeQ(x, y, z);
    return [x * s, CROWN.mid + dy * s, z * s];
  }
}

/* The pool holds a few more crown points than needed, because spacing the line drones evenly lands near LINE_DRONES
   rather than exactly on it. It is shuffled, so the first crownCount entries are an even sample. */
const LEAF_POOL = TOTAL_DRONES - LINE_DRONES + 400;
const F32 = () => new Float32Array(LEAF_POOL);
const leaves = {
  x: F32(), y: F32(), z: F32(),
  brightness: F32(),
  hueJitter: F32(),
  popIn: F32(),         // when it lights within the crown's fill window, 0..1
  twinkleRate: F32(), twinklePhase: F32(),
};
{
  const pts = [];
  const nShell = Math.round(LEAF_POOL * 0.18);                 // 18 % hug the crown's upper edge
  const nClustered = nShell + Math.round(LEAF_POOL * 0.3);     // 30 % sit in clumps of different sizes
  const nVolume = LEAF_POOL - Math.round(LEAF_POOL * 0.015);   // the rest fill the volume, except 1.5 % strays
  const densityAt = (x, y, z) => lerp(0.4, 1, smooth(70, 190, y)) * patchAt(x, y, z);   // sparser low down, where the branches show
  while (pts.length < nShell) pts.push(edgePoint(0.86, 1));
  while (pts.length < nClustered) {
    const [cx, cy, cz] = crownPoint();
    if (rnd() > densityAt(cx, cy, cz)) continue;
    const k = Math.round(3 + 20 * rnd() ** 2), sig = rr(3, 12);
    const sx = sig * rr(0.6, 1.4), sy = sig * rr(0.5, 1.1), sz = sig * rr(0.6, 1.4);
    for (let i = 0; i < k && pts.length < nClustered; i++) {
      const x = cx + gauss() * sx, y = cy + gauss() * sy, z = cz + gauss() * sz;
      if (inCrown(x, y, z)) pts.push([x, y, z]);
    }
  }
  while (pts.length < nVolume) {
    const p = crownPoint();
    if (rnd() < densityAt(...p)) pts.push(p);
  }
  while (pts.length < LEAF_POOL) pts.push(edgePoint(1, 1.12));   // a few strays just outside the edge
  shuffle(pts);
  pts.forEach(([x, y, z], j) => {
    leaves.x[j] = x; leaves.y[j] = y; leaves.z[j] = z;
    leaves.brightness[j] = 0.18 + 0.82 * rnd() ** 1.8;   // mostly dim, a few bright
    leaves.hueJitter[j] = rnd();
    rnd(); rnd();   // two draws kept from the retired palettes, so the rest of this tree stays as it is
    leaves.popIn[j] = rnd() ** 0.9;
    leaves.twinkleRate[j] = rr(0.1, 0.3);
    leaves.twinklePhase[j] = rnd();
  });
}

/* =========================================================================================
   Drones: where each one hangs, and when its light comes on and goes off
   ========================================================================================= */
const PART = { ROOT: 0, TRUNK: 1, BRANCH: 2 };
const position = new Float32Array(TOTAL_DRONES * 3);
const timing = new Float32Array(TOTAL_DRONES * 3);    // light on, light off, brightness
const twinkle = new Float32Array(TOTAL_DRONES * 2);   // twinkles per second and phase, crown drones only
const part = new Uint8Array(TOTAL_DRONES);            // PART of a line drone
const tint = new Uint8Array(TOTAL_DRONES);            // which tip colour a branch drone shades into
const along = new Float32Array(TOTAL_DRONES);         // how far out along the branches, 0..1

/* Line drones, evenly spaced along every line. Their own generator keeps the tree's shape independent of the spacing. */
const lines = [...strands, ...limbs, ...offshoots];
const totalLineLength = lines.reduce((sum, line) => sum + line.length, 0);
const maxBranchDist = Math.max(...limbs.map(l => l.length), ...offshoots.map(o => o.d0 + o.length));
let lineCount = 0;
{
  const lr = mulberry32(4242);
  const lrr = (a, b) => a + (b - a) * lr();
  const spacing = totalLineLength / LINE_DRONES;
  const add = (x, y, z, lightOn, lineKind, reach, shade, brightness) => {
    const n = lineCount++;
    position.set([x, y, z], n * 3);
    timing[n * 3] = lightOn; timing[n * 3 + 2] = brightness;
    part[n] = lineKind; along[n] = reach; tint[n] = shade;
  };
  for (const strand of strands) {
    const shade = Math.floor(lr() * 4), rootBrightness = lrr(0.6, 0.75);
    placeAlong(strand.pts, spacing, lrr(0, spacing), (x, y, z, s) => {
      const root = s < strand.rootLen;
      add(x, y, z, strandTime(strand, s), root ? PART.ROOT : PART.TRUNK, 0, shade, root ? rootBrightness : 0.8);
    });
  }
  for (const limb of limbs) {
    const shade = Math.floor(lr() * 4), brightness = lrr(0.55, 0.7);
    placeAlong(limb.pts, spacing, lrr(0, spacing), (x, y, z, s) =>
      add(x, y, z, limb.t0 + s / SPEED.limb, PART.BRANCH, s / maxBranchDist, shade, brightness));
  }
  for (const o of offshoots) {
    const shade = Math.floor(lr() * 4), brightness = o.twig ? lrr(0.42, 0.5) : lrr(0.5, 0.6);
    placeAlong(o.pts, spacing, lrr(0, spacing), (x, y, z, s) =>
      add(x, y, z, o.t0 + s / o.speed, PART.BRANCH, (o.d0 + s) / maxBranchDist, shade, brightness));
  }
}
const crownCount = TOTAL_DRONES - lineCount;

/* Crown drones light once the crown starts filling, each at its own moment, but never before the branch beside it. */
const crownStart = tTop + GROW.crownDelay;
let lastLight = 0;
{
  const near = [];   // every third branch drone is plenty to find the nearest branch
  for (let i = 0; i < lineCount; i += 3) {
    if (part[i] === PART.BRANCH) near.push(position[i * 3], position[i * 3 + 1], position[i * 3 + 2], timing[i * 3]);
  }
  const B = Float32Array.from(near), nB = B.length / 4;
  for (let j = 0; j < crownCount; j++) {
    const i = lineCount + j, x = leaves.x[j], y = leaves.y[j], z = leaves.z[j];
    position.set([x, y, z], i * 3);
    let bestD2 = Infinity, best = 0;
    for (let c = 0; c < nB; c++) {
      const o = c * 4, dx = B[o] - x, dy = B[o + 1] - y, dz = B[o + 2] - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = o; }
    }
    timing[i * 3] = Math.max(B[best + 3] + 0.1 + Math.sqrt(bestD2) / 160, crownStart + GROW.crownSpread * leaves.popIn[j]);
    timing[i * 3 + 2] = leaves.brightness[j];
    twinkle[i * 2] = leaves.twinkleRate[j];
    twinkle[i * 2 + 1] = leaves.twinklePhase[j];
    lastLight = Math.max(lastLight, timing[i * 3]);
  }
}

/* Show timeline: the tree is complete at `full`; every drone goes dark at a random moment between `fadeStart`
   and `fadeStart + FADE_DURATION`; then a dark pause until `end`, when the show starts over. */
const full = Math.ceil((lastLight + 0.4) * 2) / 2;
const fadeStart = full + 14;
const end = fadeStart + FADE_DURATION + 3;
{
  const fr = mulberry32(2718);
  for (let i = 0; i < TOTAL_DRONES; i++) timing[i * 3 + 1] = fadeStart + fr() * FADE_DURATION;
}

/* =========================================================================================
   Colours: white lines, rainbow crown
   ========================================================================================= */
const LINE_COLORS = { root: '#ffffff', trunk: '#f2faff', tips: ['#e6f7ff', '#dcefff', '#e6fff6', '#ffffff'] };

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
const warpField = waveField(4, 120, 240);
const mirror = t => { const f = ((t % 2) + 2) % 2; return f < 1 ? f : 2 - f; };
function rainbowHue(x, y, jitter) {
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

/* Colours are stored linear, as Three.js keeps them, so the page can use them as they are. */
const color = new Float32Array(TOTAL_DRONES * 3);
{
  const c = new THREE.Color(), tip = new THREE.Color();
  for (let i = 0; i < lineCount; i++) {
    if (part[i] === PART.ROOT) c.set(LINE_COLORS.root);
    else if (part[i] === PART.TRUNK) c.set(LINE_COLORS.trunk);
    else c.set(LINE_COLORS.trunk).lerp(tip.set(LINE_COLORS.tips[tint[i] % LINE_COLORS.tips.length]), smooth(0.25, 1, along[i]));
    c.toArray(color, i * 3);
  }
  for (let j = 0; j < crownCount; j++) {
    c.setHSL(rainbowHue(leaves.x[j], leaves.y[j], leaves.hueJitter[j]), 0.95, 0.55).toArray(color, (lineCount + j) * 3);
  }
}

/* =========================================================================================
   Output. tree.bin is little-endian float32: a header [drone count, line drone count, time the tree is complete,
   show length], then per drone its position (3), colour (3), timing (3) and twinkle (2), each as one block.
   Line drones come first.
   ========================================================================================= */
const header = [TOTAL_DRONES, lineCount, full, end];
const blocks = [position, color, timing, twinkle];
const out = new Float32Array(header.length + blocks.reduce((sum, b) => sum + b.length, 0));
out.set(header);
let offset = header.length;
for (const block of blocks) { out.set(block, offset); offset += block.length; }
const file = new URL('../tree.bin', import.meta.url);
writeFileSync(file, out);
console.log(`tree.bin: ${lineCount} line drones, ${crownCount} crown drones, tree complete at ${full} s, show ${end} s, ${(out.byteLength / 1024).toFixed(0)} KB`);

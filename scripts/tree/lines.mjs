/* Polylines: measuring, smoothing and walking along them, and growing branch lines. */
import { TAU, UP, clamp, randomRange, smooth, vec3 } from './utils.mjs';
import { CROWN_FLATNESS, inBranchZone } from './crown.mjs';

/* A heading az around the trunk and an angle el above the horizon. Headings are squashed front to back like the crown,
   so branches reach its flatter sides in proportion. */
export const dirFrom = (az, el) => vec3(Math.cos(az) * Math.cos(el), Math.sin(el), CROWN_FLATNESS * Math.sin(az) * Math.cos(el)).normalize();
export const azOf = d => Math.atan2(d.z / CROWN_FLATNESS, d.x);
export const elOf = d => Math.asin(clamp(d.y, -1, 1));
const anyPerp = d => vec3().crossVectors(d, Math.abs(d.y) > 0.9 ? vec3(1, 0, 0) : UP).normalize();

export function arcLengths(pts) {
  const c = new Float64Array(pts.length);
  for (let k = 1; k < pts.length; k++) c[k] = c[k - 1] + pts[k].distanceTo(pts[k - 1]);
  return c;
}
/* A line that light can run along: its points and the distance from its start to each of them. */
export function makeLine(pts, props) {
  const cum = arcLengths(pts);
  return { pts, cum, length: cum[cum.length - 1], ...props };
}

export function smoothPolyline(pts, radius, passes) {
  const n = pts.length;
  for (let p = 0; p < passes; p++) {
    const src = pts.map(v => v.clone());
    for (let i = 1; i < n - 1; i++) {
      const a = Math.max(0, i - radius), b = Math.min(n - 1, i + radius);
      const acc = vec3();
      for (let j = a; j <= b; j++) acc.add(src[j]);
      pts[i].copy(acc.multiplyScalar(1 / (b - a + 1)));
    }
  }
}

export const tangentAt = (pts, i) => pts[Math.min(pts.length - 1, i + 2)].clone().sub(pts[Math.max(0, i - 2)]).normalize();

/* Calls fn(x, y, z, s) every `spacing` metres along the polyline, starting `phase` metres in. */
export function placeAlong(pts, spacing, phase, fn) {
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
export function arcLine(start, dir0, target, maxLen, bendLen, sway, lead = null, leadLen = 0) {
  const n1 = anyPerp(target), n2 = vec3().crossVectors(target, n1).normalize();
  const l1 = randomRange(55, 95), l2 = randomRange(28, 48), p1 = randomRange(0, TAU), p2 = randomRange(0, TAU);
  const N = Math.ceil(maxLen), step = maxLen / N;
  const pts = [start.clone()];
  const p = start.clone(), d = vec3();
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

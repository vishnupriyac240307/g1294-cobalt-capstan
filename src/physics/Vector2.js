/**
 * 2D vector math utilities for physics simulation and collision geometry.
 */

export const vec = (x = 0, y = 0) => ({ x, y });

export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });

export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });

export const scale = (v, s) => ({ x: v.x * s, y: v.y * s });

export const dot = (a, b) => a.x * b.x + a.y * b.y;

export const cross = (a, b) => a.x * b.y - a.y * b.x;

export const lenSq = (v) => v.x * v.x + v.y * v.y;

export const len = (v) => Math.hypot(v.x, v.y);

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const norm = (v) => {
  const l = Math.hypot(v.x, v.y);
  if (l < 1e-8) return { x: 0, y: 0 };
  return { x: v.x / l, y: v.y / l };
};

export const perp = (v) => ({ x: -v.y, y: v.x });

export const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Finds the closest point on segment AB to point P, plus normalized parameter t in [0, 1].
 */
export function closestPointOnSegment(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-8) {
    return { x: a.x, y: a.y, t: 0 };
  }
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const t = clamp((apx * abx + apy * aby) / abLenSq, 0, 1);
  return {
    x: a.x + abx * t,
    y: a.y + aby * t,
    t,
  };
}

/**
 * Checks whether segment AB properly intersects segment CD (ignoring endpoint touch within epsilon).
 */
export function segmentsIntersect(a, b, c, d, margin = 6) {
  const ccw = (p1, p2, p3) => (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  if (dist(a, c) < margin || dist(a, d) < margin || dist(b, c) < margin || dist(b, d) < margin) {
    return false;
  }
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

/**
 * Reflects velocity vector v across unit normal n with restitution e.
 */
export function reflectVelocity(v, n, e = 0.9) {
  const vn = dot(v, n);
  if (vn >= 0) return { ...v };
  return {
    x: v.x - (1 + e) * vn * n.x,
    y: v.y - (1 + e) * vn * n.y,
  };
}

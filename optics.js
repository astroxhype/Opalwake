export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function roundedDistance(x, y, w, h, radius) {
  const qx = Math.abs(x) - w / 2 + radius;
  const qy = Math.abs(y) - h / 2 + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

export function lensThickness(shortSide) {
  return shortSide * 0.63;
}

export function bevelSlope(depth) {
  const t = 1 - clamp(depth, 0, 1);
  const t3 = t * t * t;
  const u = clamp((t - .34) / .32, 0, 1);
  return t3 * u * u * (3 - 2 * u) / Math.pow(Math.max(1 - t3 * t, 0.095), 0.75);
}

export function glassStretch(amount) {
  return 1 + clamp(amount, -0.18, 0.42);
}

export function pressLensPull(magnification, pressure) {
  return 1 - 1 / (1 + (magnification - 1) * pressure);
}

export function spring(state, key, velocity, target, stiffness, damping, dt) {
  const x = state[key] - target;
  const v = state[velocity];
  const a = damping / 2;
  const d = stiffness - a * a;
  const w = Math.sqrt(Math.abs(d));
  const e = Math.exp(-a * dt);
  let c, s;
  if (w < 1e-5) {
    c = e;
    s = e * dt;
  } else if (d > 0) {
    c = e * Math.cos(w * dt);
    s = e * Math.sin(w * dt) / w;
  } else {
    const slow = Math.exp((-a + w) * dt);
    const fast = Math.exp((-a - w) * dt);
    c = (slow + fast) / 2;
    s = (slow - fast) / (2 * w);
  }
  state[key] = target + x * c + (v + a * x) * s;
  state[velocity] = v * c - (a * v + stiffness * x) * s;
}

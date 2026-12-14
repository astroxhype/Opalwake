import test from 'node:test';
import assert from 'node:assert/strict';
import { bevelSlope, glassStretch, lensThickness, pressLensPull, roundedDistance, spring } from './optics.js';
import { displacementAt } from './fallback.js';

test('rounded distances retain the designed extents and trim the corners', () => {
  assert.equal(roundedDistance(0, 0, 100, 60, 18), -30);
  assert.equal(roundedDistance(50, 0, 100, 60, 18), 0);
  assert.ok(roundedDistance(50, 30, 100, 60, 18) > 0);
});

test('bevel and map bend strongly at the rim, stay neutral at the center and respect the IOR', () => {
  const map = (x, ior) => displacementAt(x, 0, 100, 100, 50, 30, ior);
  assert.equal(bevelSlope(1), 0);
  assert.ok(bevelSlope(0) > bevelSlope(0.5));
  assert.ok(bevelSlope(0.6) < bevelSlope(0) * .04);
  assert.deepEqual(map(0, 1.5), [0, 0]);
  assert.deepEqual(map(51, 1.5), [0, 0]);
  assert.ok(map(49, 1.5)[0] < -10);
  assert.ok(Math.abs(map(49, 1.5)[0] + map(-49, 1.5)[0]) < 1e-10);
  assert.ok(Math.abs(map(49, 1)[0]) < 1e-10);
});

test('reciprocal transverse stretch preserves footprint area', () => {
  for (const amount of [-0.15, 0, 0.1, 0.31, 0.6]) {
    const ellipse = glassStretch(amount);
    assert.ok(Math.abs((100 * ellipse) * (65 / ellipse) - 6500) < 1e-10);
  }
  assert.ok(glassStretch(.6) <= 1.42);
});

test('the pressed lens enlarges source details without shifting the resting image', () => {
  assert.equal(pressLensPull(1.2, 0), 0);
  assert.equal(pressLensPull(1, 1), 0);
  assert.ok(Math.abs(12 * (1 - pressLensPull(1.2, 1)) - 10) < 1e-10);
  assert.ok(Math.abs(11 * (1 - pressLensPull(1.2, 0.5)) - 10) < 1e-10);
});

test('spring trajectory is invariant to frame subdivision across damping regimes', () => {
  for (const damping of [12, 40, 75]) {
    const once = { x: 0, v: -30 };
    const twice = { ...once };
    spring(once, 'x', 'v', 120, 400, damping, 1 / 30);
    for (let i = 0; i < 2; i++) spring(twice, 'x', 'v', 120, 400, damping, 1 / 60);
    assert.ok(Math.abs(once.x - twice.x) < 1e-10);
    assert.ok(Math.abs(once.v - twice.v) < 1e-10);
    for (let i = 0; i < 150; i++) spring(twice, 'x', 'v', 120, 400, damping, 1 / 60);
    assert.ok(Math.abs(twice.x - 120) < 1e-3);
  }
});

test('a split background folds back inside the rim across viewport scales', () => {
  for (const h of [54, 108, 217, 432]) {
    const r = h / 2;
    const horizon = .143 * h;
    const sourceY = depth => {
      const y = r - depth * h;
      return y + displacementAt(0, y, 1.84 * h, h, r, lensThickness(h), 1.48)[1];
    };
    assert.ok(sourceY(.02) < horizon, 'light band near the bottom edge');
    assert.ok(sourceY(.04) > horizon, 'dark interior above the band');
    assert.equal(sourceY(.5), 0, 'flat optical center');
  }
});

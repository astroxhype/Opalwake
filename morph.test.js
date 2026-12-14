import test from 'node:test';
import assert from 'node:assert/strict';
import { LAST, toolbarPose } from './morph.js';

function pose(frame, shapes = [{}, {}, {}]) {
  const energy = toolbarPose(frame, ...shapes);
  const boxes = shapes.map(({x,y,w,h,mergeRadius,enabled}) => ({x,y,w,h,mergeRadius,enabled}));
  return {boxes, energy};
}

test('scrubbing in reverse reproduces the same geometry and lighting, including between frames', () => {
  const shapes = [{},{},{}];
  for (let f = LAST; f >= 0; f -= .25) {
    const current = pose(f,shapes);
    assert.deepEqual(current, pose(f));
    assert.ok(current.energy >= 0 && current.energy <= 1);
    for (const {x,y,w,h} of current.boxes) {
      assert.ok(x > w/2 && x+w/2 < 768 && w > 0);
      assert.ok(y > h/2 && y+h/2 < 408 && h > 0);
    }
  }
});

test('one button swells, splits into three and settles after an overshoot', () => {
  const compact = pose(0).boxes;
  assert.equal(compact[0].enabled, false);
  assert.equal(compact[1].enabled, false);
  assert.equal(compact[2].w, 302);
  assert.ok(pose(8).boxes[2].h > compact[2].h * 1.2);
  const open = pose(LAST).boxes;
  assert.ok(open[0].enabled && open[1].enabled);
  assert.ok(pose(27).boxes[0].x < open[0].x - 20);
  assert.ok(pose(40).boxes[0].x > open[0].x);
  for (const [i, center] of [140,308,545].entries()) {
    assert.ok(Math.abs(open[i].x - center) < 1);
  }
});

test('both joins cross their pinch-off threshold between displayed frames 32 and 33', () => {
  for (const f of [30,31,32,33]) {
    const {boxes} = pose(f);
    for (let i = 1; i <= 2; i++) {
      const a = boxes[i-1], b = boxes[i];
      const gap = b.x - a.x - (b.w+a.w)/2;
      assert.equal(b.mergeRadius > 2*gap, f <= 31);
    }
  }
});

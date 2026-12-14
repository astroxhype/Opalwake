import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlex, stepFlex, bindPress } from './press.js';

function held(dx,dy,size=60) {
  const s = {...createFlex(), down:true, size, dx, dy};
  stepFlex(s,1,false);
  return s;
}

test('pull is bounded in every direction and preserves area without rotating the label', () => {
  for (const size of [32, 60, 200]) {
    for (let i=0; i<32; i++) {
      const u = Math.cos(i*Math.PI/16), v = Math.sin(i*Math.PI/16);
      const s = held(10000*u,10000*v,size);
      assert.ok(Math.hypot(s.x,s.y) <= Math.min(size*.24,18));
      assert.ok(Math.abs(s.x*v-s.y*u) < 1e-10);
      assert.ok(s.x*u + s.y*v > 0);
      assert.ok(Math.abs(s.a*s.d-s.b*s.b-1) < 1e-10);
      const along = (s.a*u+s.b*v)*u + (s.b*u+s.d*v)*v;
      assert.ok(along > 1 && along <= 1.078001);
    }
  }
  assert.equal(held(50,0).x, -held(-50,0).x);
  assert.equal(held(0,50).y, -held(0,-50).y);
  assert.ok(held(4,0).x < held(20,0).x);
});

test('release crosses rest gently then settles at both 60 and 120 Hz', () => {
  for (const hz of [60,120]) {
    const s = held(50,50);
    const peak = s.x;
    s.down = false;
    for (let i=0; i<hz/4; i++) stepFlex(s,1/hz,false);
    assert.ok(s.x < 0 && s.x > -.1*peak);
    for (let i=0; i<hz; i++) stepFlex(s,1/hz,false);
    assert.deepEqual([s.x,s.y,s.a,s.b,s.d,s.moving],[0,0,1,0,1,false]);
  }
});

test('holding still and reduced motion both keep the original contour', () => {
  const s = held(0,0);
  const moving = held(-80,50);
  stepFlex(moving,1/60,true);
  for (const p of [s,moving]) assert.deepEqual([p.x,p.y,p.a,p.b,p.d],[0,0,1,0,1]);
});

test('contact follows the pull through retreat and release, not the held flag', () => {
  const s = held(0,0);
  assert.equal(s.pullX,0);
  s.dx = 60;
  stepFlex(s,.1,false);
  assert.ok(s.pullX > .6 && s.pullY === 0);
  s.dx = 0;
  stepFlex(s,.4,false);
  assert.ok(s.down && s.pullX === 0);
  s.dx = -60;
  stepFlex(s,.1,false);
  assert.ok(s.pullX < -.6);
  s.down = false;
  stepFlex(s,1/120,false);
  assert.ok(s.pullX < 0);
  stepFlex(s,1,false);
  assert.equal(s.pullX,0);
});

test('press tracks one pointer and distinguishes pulls, cancellations and taps', t => {
  const win = globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  globalThis.matchMedia = () => Object.assign(new EventTarget(),{matches:false});
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    for (const key of ['window','document','matchMedia','cancelAnimationFrame']) delete globalThis[key];
  });
  const button = Object.assign(new EventTarget(), {
    children:[], offsetWidth:80, offsetHeight:50, setPointerCapture:id=>assert.equal(id,1)
  });
  const glass = {left:0,top:0,setPressed:(shape,pressed)=>shape.pressed=pressed};
  const shape = {x:50,y:50};
  const press = bindPress(button,{glass,shape});
  const send = (type,clientX=70,pointerId=1,detail=1) => button.dispatchEvent(
    Object.assign(new Event(type,{cancelable:true}),{pointerId,detail,clientX,clientY:40,isPrimary:true,button:0}));
  send('pointerdown');
  press.step(.05);
  assert.equal(press.state.x,0);
  send('pointermove',120);
  send('pointerup',70,2);
  press.step(.05);
  assert.ok(press.state.x > 0 && shape.pressed);
  send('pointermove',70);
  send('pointerup');
  assert.ok(!shape.pressed && !send('click'));
  assert.ok(send('click',70,1,0));
  for (const type of ['pointercancel','lostpointercapture','blur']) {
    send('pointerdown');
    send('pointermove',10);
    if (type === 'blur') win.dispatchEvent(new Event(type));
    else send(type);
    assert.ok(!shape.pressed && !press.state.down);
  }
  send('pointerdown');
  send('pointerup',73);
  assert.ok(send('click'));
  press.destroy();
  send('pointerdown');
  assert.equal(shape.pressed,false);
});

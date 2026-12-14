import test from 'node:test';
import assert from 'node:assert/strict';
import { sliderBounds, sliderGeometry, sliderMotion, sliderPose, sliderTarget, sliderTrack, stepSlider } from './slider-motion.js';

test('blue release changes from stretched glass to round glass before going opaque',()=>{
  const at=f=>sliderPose(f,'blue');
  assert.ok(at(0).width>at(10).width && at(0).height<at(10).height);
  assert.equal(at(10).clear,1);
  assert.ok(at(14).clear>0 && at(14).clear<1);
  assert.equal(at(35).clear,0);
  assert.equal(at(35).width,78);
  assert.deepEqual(at(19),at(35));
  assert.equal(sliderPose(0,'close').width,394);
});

test('color replay lifts above the tilted rail and seeks deterministically',()=>{
  const first=sliderPose(0,'spectrum');
  const end=sliderPose(59,'spectrum');
  assert.ok(first.x<430 && end.x>700);
  assert.ok(sliderTrack('spectrum',59).slope>sliderTrack('spectrum',0).slope);
  assert.equal(end.lift,1);
  assert.deepEqual(first,sliderPose(0,'spectrum'));
});

test('drag stretches then rebounds and reverses without snapping',()=>{
  for (const hz of [60,120]) {
    const s=sliderMotion({x:250});
    const hold=(x,t)=>{for(let i=0;i<hz*t;i++) stepSlider(s,x,true,1/hz,false);};
    hold(250,1);
    const still=sliderGeometry(s,'blue');
    hold(680,.1);
    const fast=sliderGeometry(s,'blue');
    assert.ok(fast.width>still.width && fast.height<still.height);
    hold(230,1/hz);
    assert.ok(s.x>400 && s.clear===1);
    hold(230,1);
    assert.equal(s.x,230);
    for(let i=0;i<hz;i++) stepSlider(s,230,false,1/hz,false);
    assert.deepEqual(s,sliderMotion({x:230}));
  }
});

test('elastic travel stays visible on both sides without moving the value outside the range',()=>{
  for (const view of ['blue','compact','close','spectrum']) {
    const track=sliderTrack(view,59);
    const [lo,hi]=sliderBounds(track);
    const left=sliderTarget(track,-10000,false), right=sliderTarget(track,10000,false);
    const half=sliderGeometry({x:0,lift:1,stretch:1,clear:1},view).width/2;
    assert.ok(left<lo && left>=half && right>hi && right<=960-half,view);
    assert.equal(sliderTarget(track,440,false),440);
    assert.equal(sliderTarget(track,-1,true),lo);
    assert.equal(sliderTarget(track,961,true),hi);
  }
});

test('reduced motion directly changes value and resets the lifted lens on release',()=>{
  const s=sliderMotion({x:480});
  stepSlider(s,240,true,1/120,true);
  assert.deepEqual(s,sliderMotion({x:240,lift:1,clear:1}));
  stepSlider(s,240,false,1/120,true);
  assert.deepEqual(s,sliderMotion({x:240}));
});

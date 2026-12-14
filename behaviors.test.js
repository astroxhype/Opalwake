import test from 'node:test';
import assert from 'node:assert/strict';
import { createScrollBar, scrollByPixels, stepBar, createContrast, stepContrast, carryVelocity, spreadLight } from './behaviors.js';

test('scroll ignores jitter, reverses in flight, and always expands at the top',()=>{
  const bar=createScrollBar();
  for (const dy of [15,-1,14,8]) scrollByPixels(bar,dy,false);
  assert.equal(bar.target,0);
  scrollByPixels(bar,3,false);
  const halfway=stepBar(bar,.08,false);
  assert.ok(halfway>0 && halfway<1);
  scrollByPixels(bar,-9,false);
  assert.equal(bar.target,0);
  assert.ok(stepBar(bar,.001,false)>halfway);
  for (let i=0;i<90;i++) stepBar(bar,1/60,false);
  assert.equal(bar.value,0);
  scrollByPixels(bar,30,false);
  assert.equal(stepBar(bar,.01,true),1);
  scrollByPixels(bar,-1,true);
  assert.equal(stepBar(bar,.01,true),0);
});

test('contrast ignores passing bands and holds its choice through intermediate grays',()=>{
  for (const hz of [30,60,120]) {
    const ink=createContrast();
    const hold=(value,time)=>{for(let i=0;i<time*hz;i++) stepContrast(ink,value,1/hz);};
    hold(.16,.16);
    hold(.4,.2);
    assert.equal(ink.mix,0);
    hold(.12,1);
    hold(.34,.5);
    assert.equal(ink.mix,1);
    hold(.65,1);
    assert.equal(ink.mix,0);
  }
});

test('reversal carries momentum and integrates the same distance across refresh rates',()=>{
  const reversal=carryVelocity(90,-90,.001);
  assert.ok(reversal.distance>0 && reversal.velocity<90);
  for (const hz of [60,120]) {
    let speed=90, distance=0;
    for(let i=0;i<hz/2;i++) {
      const step=carryVelocity(speed,-90,1/hz);
      distance+=step.distance;
      speed=step.velocity;
    }
    assert.ok(Math.abs(distance-carryVelocity(90,-90,.5).distance)<1e-9);
  }
});

test('light reaches the facing neighbour, never chains, and clears on retreat and release',()=>{
  const reflections=new Float32Array(12);
  const data={rects:[50,50,50,50, 154,50,50,50, 258,50,50,50],
    strains:[1,0,1,0,1,0,1,0,1,0,1,0],touches:[97,48,.02,1,0,0,0,0,0,0,0,0],reflections};
  spreadLight(data,0,3);
  assert.equal(reflections[4],97);
  assert.ok(reflections[7]>.2 && reflections[7]<.5);
  assert.equal(reflections[11],0);
  data.rects[0]=25;
  spreadLight(data,0,3);
  assert.equal(reflections[7],0);
  data.rects[0]=50;
  data.touches[3]=0;
  spreadLight(data,0,3);
  assert.ok(reflections.every(v=>v===0));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotion, dragPosition, stepSwitch, switchGeometry, switchPose } from './switch-motion.js';

test('recording landmarks keep the white thumb inset and the active lens above the track',()=>{
  const at=f=>switchPose(f,'phone');
  const rest=switchGeometry(at(0));
  assert.deepEqual(rest,{x:33,y:0,width:111,height:72});
  assert.equal(at(0).green,1);
  assert.equal(at(75).green,0);
  assert.deepEqual(at(143),at(0));
  const lifted=switchGeometry(at(107));
  assert.ok(Math.abs(lifted.x-14)<1);
  assert.ok(lifted.height>114 && lifted.width>188);
  assert.equal(at(107).clear,1);
  assert.ok(at(125).clear>at(125).lift);
});

test('Reference replay and close-up can be sought independently of live state',()=>{
  assert.equal(switchPose(0,'studio').x,0);
  assert.equal(switchPose(24,'studio').x,1);
  assert.equal(switchPose(47,'studio').x,0);
  const held=switchGeometry(switchPose(0,'held'),true);
  assert.equal(held.height,120);
  assert.equal(held.x,23.5);
});

test('a drag can reverse in flight and settle back without residual light or deformation',()=>{
  for (const hz of [60,120]) {
    const s=createMotion(false);
    const drag={down:true,dragging:true,x:1,y:4};
    for (let i=0;i<hz/10;i++) stepSwitch(s,drag,1/hz,false);
    assert.ok(s.x>.84 && s.lift>.9);
    assert.equal(switchGeometry(s).y,0);
    const current=s.x;
    stepSwitch(s,{...drag,x:0},1/hz,false);
    assert.ok(s.x>current*.75);
    for (let i=0;i<2*hz;i++) stepSwitch(s,{down:false,x:0},1/hz,false);
    assert.deepEqual(s,createMotion(false));
  }
});

test('held travel is direct through the track and elastic past both ends',()=>{
  assert.equal(dragPosition(0,33),.5);
  assert.equal(dragPosition(1,-66),0);
  const right=dragPosition(1,50);
  assert.ok(right>1.4 && right<1.5);
  assert.equal(dragPosition(0,-50),1-right);
  assert.ok(Math.abs(dragPosition(right,0)-right)<1e-6);
  assert.equal(dragPosition(0,-10000),-.5);
  assert.equal(dragPosition(1,10000),1.5);
});

test('recorded sweep stays lifted through multiple reversals and lags in color',()=>{
  const at=f=>switchPose(f,'drag');
  const initial=switchGeometry(at(45));
  assert.ok(Math.abs(initial.x+34)<1 && Math.abs(initial.width-176)<1);
  const fast=switchGeometry(at(89));
  assert.ok(fast.width>initial.width && fast.height<initial.height);
  assert.ok(at(84).x>.5 && at(84).green<.35);
  assert.ok(at(115).x<.5 && at(115).green>.5);
  for (const f of [102,132,164,200,249,290,329,362,400]) {
    assert.ok(Math.abs(switchGeometry(at(f)).x)>=55);
    assert.ok(at(f).clear>.99);
  }
  assert.ok(at(431).clear<.01 && at(431).green>.99);
});

test('held lens recovers from overscroll to either committed endpoint',()=>{
  for (const on of [false,true]) {
    const s=createMotion(!on);
    for (let i=0;i<120;i++) stepSwitch(s,{down:true,dragging:true,x:on?1.5:-.5},1/120,false);
    const lens=switchGeometry(s);
    assert.ok(Math.abs(lens.x)>65 && lens.height>117);
    for (let i=0;i<240;i++) stepSwitch(s,{down:false,x:+on},1/120,false);
    assert.deepEqual(s,createMotion(on));
  }
});

test('reduced motion keeps direct manipulation but removes overshoot and settling',()=>{
  const s=createMotion(true);
  stepSwitch(s,{down:true,x:.3},.01,true);
  assert.equal(s.x,.3);
  assert.equal(s.clear,1);
  stepSwitch(s,{down:false,x:0},.01,true);
  assert.deepEqual(s,createMotion(false));
});

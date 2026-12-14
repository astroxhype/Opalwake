import test from 'node:test';
import assert from 'node:assert/strict';
import { stepTabs, tabCenter, tabGeometry, tabIndex, tabPose, tabState, tabTarget } from './tabs-motion.js';
import { recordedTabs, referenceTile, recordingLength } from './tabs-recording.js';

test('custom navigation resists beyond its own first and last buttons',()=>{
  for (let count=2;count<=6;count++) {
    const left=tabCenter(0),right=tabCenter(count-1);
    assert.equal(tabTarget(right+500,true,left,right),right);
    assert.equal(tabTarget(left-500,true,left,right),left);
    assert.equal(tabTarget(right,false,left,right),right);
    assert.ok(tabTarget(right+500,false,left,right)>right);
    assert.ok(tabTarget(right+500,false,left,right)<=right+31);
  }
});

test('the held bar expands and both icons intersect the lens before the page changes',()=>{
  const rest=tabGeometry(tabPose(0)),raised=tabGeometry(tabPose(2));
  assert.ok(rest.height<rest.barHeight);
  assert.ok(raised.height>raised.barHeight);
  assert.ok(raised.barWidth>rest.barWidth);
  for (const i of [0,1]) assert.ok(Math.abs(tabCenter(i,1)-raised.x)<raised.width/2);
  assert.equal(tabPose(3).page,0);
  assert.equal(tabPose(4).page,1);
  assert.deepEqual(tabPose(4),{...tabState(1),page:1});
});

test('dragging reverses without dropping the lens, then settles on the chosen tab',()=>{
  const s=tabState(0);
  const advance=(index,held,n)=>{
    for(let i=0;i<n;i++) stepTabs(s,tabCenter(index,+held),held,1/60,false);
  };
  advance(0,true,30);
  advance(4,true,4);
  assert.ok(s.vx>0 && s.strain>0);
  assert.ok(tabGeometry(s).width>315);
  advance(0,true,6);
  assert.ok(s.vx<0 && s.lift>.99);
  advance(2,true,40);
  assert.equal(tabIndex(s.x),2);
  advance(2,false,90);
  assert.deepEqual(s,tabState(2));
});

test('endpoint resistance never targets a nonexistent page',()=>{
  for (let i=0;i<5;i++) assert.equal(tabIndex(tabTarget(tabCenter(i,1))),i);
  for (const x of [-10000,10000]) {
    const index=x<0?0:4;
    const end=tabCenter(index,1);
    assert.equal(tabIndex(tabTarget(x)),index);
    assert.equal(Math.abs(tabTarget(x)-end),31);
    assert.equal(tabTarget(x,true),end);
  }
});

test('recorded gestures change pages before settling and scrub deterministically',()=>{
  const tiles=new Set();
  for (let i=0;i<recordingLength;i++) tiles.add(referenceTile(i));
  assert.deepEqual([...tiles],Array.from({length:248},(_,i)=>i));
  for (const [at,before,after] of [[116,0,1],[265,1,0],[387,0,2]]) {
    const pose=recordedTabs(at);
    assert.equal(pose.page,after);
    assert.ok(pose.lift>.9);
    assert.equal(recordedTabs(at+23).lift,0);
    assert.equal(recordedTabs(at-1).page,before);
    assert.deepEqual(recordedTabs(at),pose);
  }
  const flat=tabGeometry(recordedTabs(368)),tall=tabGeometry(recordedTabs(386));
  assert.ok(flat.width>350 && flat.height<180);
  assert.ok(tall.width<290 && tall.height>245 && tall.x>tabCenter(2));
});

test('a live sweep widens, then narrows when braking without release',()=>{
  for (const hz of [60,120]) {
    const s=tabState(0);
    s.lift=1;
    let peak=0,rebound=0;
    for (let i=0;i<hz;i++) {
      stepTabs(s,187+440*Math.min(1,i/hz*4),true,1/hz,false);
      peak=Math.max(peak,s.strain);
      if (i>hz*.25) rebound=Math.min(rebound,s.strain);
    }
    assert.ok(peak>.5 && rebound<-.25);
    assert.equal(s.lift,1);
  }
});

test('reduced motion keeps direct positioning but removes velocity, stretch and tap bounce',()=>{
  const s=tabState(2);
  stepTabs(s,380,true,.016,false);
  stepTabs(s,300,true,.016,true);
  assert.deepEqual(s,{...tabState(),x:300,lift:1});
  stepTabs(s,tabCenter(1),false,.016,true,true);
  assert.deepEqual(s,tabState(1));
});

test('a fast tap lifts even if down and up precede the next paint',()=>{
  const s=tabState();
  stepTabs(s,tabCenter(1),false,.04,false,true);
  assert.ok(s.lift>0 && s.x>tabCenter(0));
  for(let i=0;i<90;i++) stepTabs(s,tabCenter(1),false,1/60,false);
  assert.deepEqual(s,tabState(1));
});

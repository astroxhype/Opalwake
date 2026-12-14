import test from 'node:test';
import assert from 'node:assert/strict';
import { branchPose, menuPlacement } from './menu.js';
import { lensPose } from './menu-motion.js';

const target={x:123,y:27,w:250,h:332};
const button={x:333,y:27,w:44,h:44};

test('the menu grows from the trigger with a downward arc and settles squarely',()=>{
  const start=lensPose(0,button,target,true);
  assert.equal(start.sx*target.w,44);
  assert.equal(start.sy*target.h,44);
  assert.equal(start.ink,0);
  assert.equal(start.radius,22);
  const middle=lensPose(6,button,target,true);
  assert.ok(middle.y>target.y+50 && middle.radius>60);
  const end=lensPose(30,button,target,true);
  assert.deepEqual([end.x,end.y,end.sx,end.sy,end.radius,end.ink],[123,27,1,1,32,1]);
});

test('opening follows measured bounds and magnifies ink before settling',()=>{
  for (const [t,x,y,w,h] of [[1,326.5,41.5,39,46],[6,195.5,86.5,173,210],
    [11,126.5,51,246.5,325],[15,116.5,29,257,343.5],[19,118,24,255.5,341]]) {
    const p=lensPose(t,button,target,true);
    assert.ok([p.x-x,p.y-y,p.sx*250-w,p.sy*332-h].every(v=>Math.abs(v)<1));
    if (t===11) assert.ok(p.bend>.9 && p.ink>.75);
  }
});

test('on return the symbol reforms above a still-connected bulb',()=>{
  const p=lensPose(11,button,target,false);
  assert.ok(p.mark>0 && p.ink===0 && p.by<p.y && p.bud>12);
  assert.ok(p.y-p.by-p.bud<p.bud*1.35);
  const last=lensPose(30,button,target,false);
  assert.deepEqual([last.x,last.y,last.bud,last.mark],[333,27,22,1]);
});

test('120 Hz samples preserve the 60 Hz trajectory and velocity at joins',()=>{
  for (const opening of [true,false]) {
    const at=t=>lensPose(t,button,target,opening);
    for (let t=0;t<30;t++) {
      const left=at(t),right=at(t+1),mid=at(t+.5);
      for (const field of ['x','sx','sy','ink','bud','by']) {
        assert.ok(mid[field]>=Math.min(left[field],right[field])-1e-9);
        assert.ok(mid[field]<=Math.max(left[field],right[field])+1e-9);
      }
      assert.notDeepEqual(mid,left);
      if (!t) continue;
      const h=.00001;
      for (const field of ['x','y','sx','sy','ink','bud']) {
        const delta=(at(t+h)[field]-2*left[field]+at(t-h)[field])/h;
        assert.ok(Math.abs(delta)<.005,`${field} discontinuity at ${t}`);
      }
    }
  }
});

test('a child expands in place from the selected row, including on reversal',()=>{
  const row={x:132,y:189,w:232,h:46};
  const child={x:123,y:179,w:250,h:200};
  for (const p of [0,.3,.75,1,1.02,.8,.5,.2,0]) {
    const pose=branchPose(p,row,child);
    assert.ok(Math.abs(pose.y+33*pose.sy-212)<26);
    assert.equal(pose.x+pose.sx*125,248);
    assert.ok(pose.ink>=0 && pose.ink<=1);
  }
});

test('the menu stays inside either viewport edge',()=>{
  assert.deepEqual(menuPlacement({...button,left:333,right:377,top:27},250,332,393,852,false),target);
  const corner=menuPlacement({left:0,top:500},250,200,320,540,true);
  assert.deepEqual(corner,{x:8,y:332,w:250,h:200});
});

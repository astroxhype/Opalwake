import test from 'node:test';
import assert from 'node:assert/strict';
import { environment, returnGain } from './reflections.js';

const box=(x,y,width,height)=>({left:x,top:y,width,height,right:x+width,bottom:y+height});
const receiver=box(0,0,180,52);
const light=(rect,color=[255,90,0])=>({rect,opacity:1,
  colors:Float32Array.from({length:384},(_,i)=>color[i%3])});

test('light reaches only the rim that faces each neighbor',()=>{
  const rails=[box(0,-85,180,50),box(0,85,180,50),box(-85,0,50,52),box(215,0,50,52)];
  rails.forEach((b,i)=>{
    const field=environment(receiver,[light(b)]);
    for (let j=0;j<4;j++) assert.equal(field[96*j+48]>0,i===j);
  });
});

test('a nearby warm and cool pair stays spatially distinct when swapped',()=>{
  const a=box(0,-96,90,60),b=box(90,-96,90,60);
  for (const [left,right] of [[a,b],[b,a]]) {
    const f=environment(receiver,[light(left,[255,0,0]),light(right,[0,0,255])]);
    assert.equal(f[15]>f[17],left===a);
    assert.equal(f[81]>f[83],right===a);
  }
});

test('overlap, transparency and distance reject unwanted illumination',()=>{
  const brightness=(gap,opacity=1)=>environment(receiver,[{...light(box(0,-gap-50,180,50)),opacity}])[48];
  assert.ok(brightness(8)>brightness(44) && brightness(44)>brightness(100));
  assert.equal(brightness(-20),0);
  assert.equal(brightness(44,0),0);
  assert.equal(brightness(165),0);
});

test('the return has a bright line and fades without a center seam',()=>{
  const gains=[0,1,5,13,20,25,26].map(d=>returnGain(d,52));
  assert.ok(gains[0]>gains[1]*2);
  assert.ok(gains.slice(1).every((v,i)=>v<gains[i]));
  assert.equal(gains.at(-1),0);
});

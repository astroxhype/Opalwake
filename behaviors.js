import { clamp, spring } from './optics.js';

// Ease the playback velocity, not the pose. Integrate analytically between ticks.
export function carryVelocity(from, to, dt) {
  const decay = Math.exp(-42 * dt);
  return { velocity:to + (from-to)*decay, distance:to*dt + (from-to)*(1-decay)/42 };
}

export function createScrollBar() {
  return { value:0, velocity:0, target:0, travel:0 };
}

export function scrollByPixels(bar, delta, atTop) {
  if (delta * bar.travel < 0) bar.travel = 0;
  bar.travel += delta;
  if (atTop || bar.travel <= -8) bar.target = 0;
  else if (bar.travel >= 24) bar.target = 1;
  if (atTop || bar.travel >= 24 || bar.travel <= -8) bar.travel = 0;
}

export function stepBar(bar,dt,reduced) {
  if (!reduced) spring(bar,'value','velocity',bar.target,450,32,dt);
  if (reduced || Math.abs(bar.value-bar.target)+Math.abs(bar.velocity)<.001) {
    bar.value = bar.target;
    bar.velocity = 0;
  }
  return clamp(bar.value,0,1.025);
}

export function createContrast() {
  return { light:false, pending:0, mix:0 };
}

// A short dwell avoids switching twice as narrow dark bands pass underneath.
export function stepContrast(state, luminance, dt, reduced = false) {
  const change = state.light ? luminance > .43 : luminance < .23;
  state.pending = change ? state.pending + dt : 0;
  if (state.pending >= (state.light ? .065 : .21)) {
    state.light = !state.light;
    state.pending = 0;
  }
  const target = Number(state.light);
  state.mix += (target-state.mix) * (reduced ? 1 : 1-Math.exp(-dt*15));
  if (Math.abs(target-state.mix)<.001) state.mix = target;
  return state.mix;
}

export function createLumaSampler() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 7;
  const ctx = tile.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality = 'high';
  return (source,x,y,w,h) => {
    ctx.drawImage(source,x-w/2,y-h/2,w,h,0,0,7,7);
    const pixels = ctx.getImageData(0,0,7,7).data;
    let sum = 0;
    for (let i=0;i<pixels.length;i+=4) {
      sum += .2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
    }
    return sum/(49*255);
  };
}

// Each entry carries an origin and a widening Gaussian. Only direct neighbours
// receive the original wave; never let a reflection seed another one.
export function spreadLight({rects,touches,reflections,strains},start,end) {
  reflections.fill(0,start*4,end*4);
  for (let i=start*4;i<end*4;i+=4) {
    const pressure=touches[i+3];
    if (pressure<.002) continue;
    const radius=1/touches[i+2];
    for (let j=start*4;j<end*4;j+=4) {
      if (i===j) continue;
      const dx=Math.abs(rects[i]-rects[j]), dy=Math.abs(rects[i+1]-rects[j+1]);
      const half=Math.min(rects[i+2],rects[i+3])+Math.min(rects[j+2],rects[j+3]);
      const gap=Math.hypot(Math.max(0,dx-rects[i+2]*strains[i+2]-rects[j+2]*strains[j+2]+half),
        Math.max(0,dy-rects[i+3]*strains[i]-rects[j+3]*strains[j]+half))-half;
      const strength=.49*pressure*clamp(1-gap/(half*.21),0,1);
      if (strength<=reflections[j+3]) continue;
      reflections[j]=touches[i];
      reflections[j+1]=touches[i+1];
      reflections[j+2]=1/(radius*1.28);
      reflections[j+3]=strength;
    }
  }
}

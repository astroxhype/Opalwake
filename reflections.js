import { clamp } from './optics.js';

const samples=32, row=3*samples;
const scopes=new WeakMap();

// Project only the visible, facing strip of each neighbor. The four rows
// run left-to-right on top/bottom, then top-to-bottom on left/right.
export function environment(rect,lights) {
  const field=new Float32Array(4*row);
  const unit=Math.min(rect.width,rect.height,90);
  if (unit<=0) return field;
  for (const light of lights) {
    const b=light.rect;
    const gaps=[rect.top-b.bottom,b.top-rect.bottom,rect.left-b.right,b.left-rect.right];
    for (let side=0;side<4;side++) {
      const gap=gaps[side];
      if (gap<0 || gap>3*unit) continue;
      const vertical=side>1;
      const axis=vertical?'top':'left',span=vertical?'height':'width';
      const width=b[span],height=vertical?b.width:b.height;
      const sigma=.57*unit+.37*gap;
      const strength=light.opacity*Math.exp(-.53*(gap/unit)**2)*Math.min(1,height/(.5*unit));
      const step=width/samples;
      const coverage=step/(2.5066*sigma);
      for (let j=0;j<samples;j++) {
        const at=rect[axis]+(j+.5)*rect[span]/samples;
        const pos=side*row+3*j;
        const mid=(at-b[axis])/step-.5,reach=sigma*3/step;
        const last=Math.min(samples-1,Math.ceil(mid+reach));
        for (let k=Math.max(0,Math.floor(mid-reach));k<=last;k++) {
          const delta=(k-mid)*step/sigma;
          const weight=strength*(step>sigma
            ? .5*(Math.tanh(1.65*(delta+step/(2*sigma)))-Math.tanh(1.65*(delta-step/(2*sigma))))
            : coverage*Math.exp(-.5*delta*delta));
          const start=side*row+3*k;
          for (let ch=0;ch<3;ch++) field[pos+ch]+=weight*light.colors[start+ch];
        }
      }
    }
  }
  for (let i=0;i<field.length;i+=3) {
    const neutral=(field[i]+field[i+1]+field[i+2])/3;
    for (let c=0;c<3;c++) field[i+c]=Math.max(0,neutral+1.32*(field[i+c]-neutral));
  }
  return field;
}

function reader() {
  const tile=document.createElement('canvas');
  tile.width=tile.height=samples;
  const ctx=tile.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';
  let previous,colors;
  return (el,revision)=>{
    const rect=el.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.right<0 || rect.left>innerWidth ||
        rect.bottom<0 || rect.top>innerHeight) return;
    const style=getComputedStyle(el),opacity=+style.opacity;
    if (!opacity || style.visibility!=='visible') return;
    const explicit=el.dataset.glassCast;
    const media=!explicit && el.matches('img,video,canvas');
    const key=media?`${revision}:${el.currentSrc}:${el.currentTime}:${style.objectFit}:${rect.width/rect.height}`:explicit||style.backgroundColor;
    if (key!==previous || media && el.hasAttribute('data-glass-live')) {
      ctx.clearRect(0,0,samples,samples);
      if (media) {
        const w=el.videoWidth??el.naturalWidth??el.width;
        const h=el.videoHeight??el.naturalHeight??el.height;
        if (!w || !h || el.readyState<2) return;
        const cover=Math.max(rect.width/w,rect.height/h);
        const sw=style.objectFit==='cover'?rect.width/cover:w;
        const sh=style.objectFit==='cover'?rect.height/cover:h;
        ctx.drawImage(el,(w-sw)/2,(h-sh)/2,sw,sh,0,0,samples,samples);
      } else {
        ctx.fillStyle='transparent';
        ctx.fillStyle=key;
        ctx.fillRect(0,0,samples,samples);
      }
      let pixels;
      try {
        pixels=ctx.getImageData(0,0,samples,samples).data;
      } catch {
        // An unapproved cross-origin image cannot be read. Reset this tile only.
        tile.width=samples;
        previous=key;
        colors=null;
        return;
      }
      colors=new Float32Array(4*row);
      for (let i=0;i<samples;i++) {
        for (let d=0;d<5;d++) {
          const far=samples-1-d;
          const indices=[far*samples+i,d*samples+i,i*samples+far,i*samples+d];
          for (let side=0;side<4;side++) {
            const p=4*indices[side],weight=(5-d)/15*pixels[p+3]/255;
            for (let c=0;c<3;c++) colors[side*row+i*3+c]+=weight*pixels[p+c];
          }
        }
      }
      previous=key;
    }
    if (colors) return {rect,opacity,colors};
  };
}

// A narrow specular line and a broader return have different falloffs.
export function returnGain(depth,shortSide) {
  const z=depth/shortSide;
  const t=clamp((.5-z)/.26,0,1);
  return (1.14*Math.exp(-depth/.62)+.35*Math.exp(-3.95*z))*t*t*(3-2*t);
}

function interpolate(field,length,offset) {
  const line=new Float32Array(3*length);
  for (let i=0;i<length;i++) {
    const x=clamp((i+.5)*samples/length-.5,0,samples-1);
    const k=Math.floor(x),a=offset+k*3,b=k===samples-1?a:a+3;
    for (let c=0;c<3;c++) line[i*3+c]=field[a+c]+(field[b+c]-field[a+c])*(x-k);
  }
  return line;
}

function makeLayer(element) {
  const canvas=document.createElement('canvas');
  canvas.className='opalwake-return';
  canvas.setAttribute('aria-hidden','true');
  const ctx=canvas.getContext('2d');
  element.classList.add('opalwake-receiver');
  element.prepend(canvas);
  let previous,size,signature;
  function paint(lights) {
    const box=element.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom<0 || box.top>innerHeight) return;
    const short=Math.min(box.width,box.height);
    const radius=getComputedStyle(element).borderTopLeftRadius;
    const layout=[box.x,box.y,box.width,box.height,radius,devicePixelRatio];
    for (const l of lights) layout.push(l.colors,l.opacity,l.rect.x,l.rect.y,l.rect.width,l.rect.height);
    if (signature?.length===layout.length && layout.every((n,i)=>n===signature[i])) return;
    signature=layout;
    const field=environment(box,lights);
    const r=Math.min(short*.5,(parseFloat(radius)||0)*(radius.endsWith('%')?short/100:1));
    const width=element.clientWidth,height=element.clientHeight;
    const scale=Math.min(devicePixelRatio||1,2,640/width,320/height);
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    const key=`${w}:${h}:${r}:${scale}`;
    if (size===key && previous && field.every((v,i)=>Math.abs(v-previous[i])<.65)) return;
    if (size!==key) {
      size=key;
      canvas.width=w;
      canvas.height=h;
    }
    previous=field;
    const image=ctx.createImageData(w,h),pixels=image.data;
    const north=interpolate(field,w,0),south=interpolate(field,w,row);
    const west=interpolate(field,h,2*row),east=interpolate(field,h,3*row);
    const corner=Math.min(r*scale,w/2,h/2);
    const round=Math.min(w,h)/Math.max(w,h);
    for (let y=0;y<h;y++) {
      const dy=Math.min(y+.5,h-y-.5),v=y<h/2?north:south;
      for (let x=0;x<w;x++) {
        const dx=Math.min(x+.5,w-x-.5);
        const nx=Math.max(0,corner-dx),ny=Math.max(0,corner-dy);
        const edge=nx || ny ? corner-Math.hypot(nx,ny):Math.min(dx,dy);
        if (edge<-.5) continue;
        const u=x<w/2?west:east;
        const facing=nx||ny ? ny*ny/(nx*nx+ny*ny) : clamp(.5+2*(dx-dy)/Math.max(1,edge),0,1);
        const center=Math.max(0,1-2*Math.abs(x/w-.5));
        const gain=returnGain(Math.max(0,edge)/scale,short)*(.9+.42*round*round+.19*center);
        const a=facing*gain,b=(1-facing)*gain;
        const red=v[x*3]*a+u[y*3]*b;
        const green=v[x*3+1]*a+u[y*3+1]*b;
        const blue=v[x*3+2]*a+u[y*3+2]*b;
        const peak=Math.max(red,green,blue);
        if (peak<.5) continue;
        const p=(y*w+x)*4;
        pixels[p]=255*red/peak;
        pixels[p+1]=255*green/peak;
        pixels[p+2]=255*blue/peak;
        pixels[p+3]=clamp(peak,0,255);
      }
    }
    ctx.putImageData(image,0,0);
  }
  return {element,paint,destroy(){
    canvas.remove();
    element.classList.remove('opalwake-receiver');
  }};
}

function track(host) {
  const layers=new Set(),readers=new WeakMap();
  let frame,revision=0;
  function refresh(){revision++;}
  host.addEventListener('glassrefresh',refresh,true);
  function tick() {
    for (const layer of layers) {
      if (!layer.element.isConnected || layer.element.closest('[data-glass-reflections]')!==host) remove(layer);
    }
    if (!layers.size) return;
    const lights=[];
    for (const el of host.querySelectorAll('[data-glass-cast]')) {
      if (el.closest('[data-glass-reflections]')!==host || el.hasAttribute('data-glass-source')) continue;
      if (!readers.has(el)) readers.set(el,reader());
      const light=readers.get(el)(el,revision);
      if (light) lights.push(light);
    }
    for (const layer of layers) layer.paint(lights);
    frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
  function remove(layer) {
    if (!layers.delete(layer)) return;
    layer.destroy();
    if (!layers.size) {
      cancelAnimationFrame(frame);
      host.removeEventListener('glassrefresh',refresh,true);
      scopes.delete(host);
    }
  }
  return layer=>{
    layers.add(layer);
    return ()=>remove(layer);
  };
}

export function reflect(element) {
  const scope=element.closest('[data-glass-reflections]');
  if (!scope) return;
  if (!scopes.has(scope)) scopes.set(scope,track(scope));
  return scopes.get(scope)(makeLayer(element));
}

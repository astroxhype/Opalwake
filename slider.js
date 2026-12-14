import { makeProgram } from './renderer.js';
import { clamp } from './optics.js';
import { sliderFragment } from './slider-shader.js';
import { sliderBounds, sliderGeometry, sliderMotion, sliderTarget, sliderTrack, stepSlider } from './slider-motion.js';

function paintFlat(canvas,view) {
  const ctx=canvas.getContext('2d');
  return (track,box)=>{
    const {left,right,thickness,y,slope,sceneHeight}=track;
    const {x,width,height,lift,clear}=box;
    ctx.setTransform(canvas.width/960,0,0,canvas.height/sceneHeight,0,0);
    ctx.clearRect(0,0,960,sceneHeight);
    if (view!=='compact') {
      ctx.fillStyle='#bebec2';
      ctx.fillRect(0,0,960,sceneHeight);
    }
    ctx.save();
    ctx.transform(1,slope,0,1,0,y-(right+left)*slope/2);
    ctx.lineWidth=thickness;
    ctx.lineCap='round';
    const line=(end,color)=>{
      ctx.beginPath();
      ctx.moveTo(left+thickness/2,0);
      ctx.lineTo(end,0);
      ctx.strokeStyle=color;
      ctx.stroke();
    };
    if (view==='spectrum') {
      const ramp=ctx.createLinearGradient(left,0,right,0);
      ['#299ace','#423d8d','#be197d','#cd3037','#e3d73c','#37a249'].forEach((c,i)=>ramp.addColorStop(i/5,c));
      line(right-thickness/2,ramp);
    } else {
      line(right-thickness/2,'#48506035');
      line(x,'#016bbd');
    }
    ctx.translate(x,view==='spectrum'?-34*lift:0);
    ctx.beginPath();
    ctx.roundRect(-width/2,-height/2,width,height,height/2);
    ctx.shadowColor='#17192750';
    ctx.shadowOffsetY=7;
    ctx.shadowBlur=10;
    ctx.fillStyle=`rgba(255,255,255,${1-.87*clear})`;
    ctx.fill();
    ctx.lineWidth=3*track.scale;
    ctx.strokeStyle='#ffffffbc';
    ctx.stroke();
    ctx.restore();
  };
}

function paintGL(canvas,view) {
  const gl=canvas.getContext('webgl2',{depth:false,antialias:false});
  if (!gl) throw new Error('WebGL 2 unavailable');
  const program=makeProgram(gl,sliderFragment);
  const loc=name=>gl.getUniformLocation(program,name);
  const scene=loc('scene'), rail=loc('rail'), lens=loc('lens'), style=loc('style');
  gl.useProgram(program);
  gl.uniform1i(loc('mode'),['blue','spectrum','close','compact'].indexOf(view));
  return (track,box,touch)=>{
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.uniform4f(scene,canvas.width,track.sceneHeight,track.scale,box.lift);
    gl.uniform4f(rail,track.left,track.right,track.y,track.slope);
    gl.uniform4f(lens,box.x,box.width,box.height,box.clear);
    gl.uniform3f(style,track.thickness,touch??0,+(touch!=null));
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}

export function bindSlider(input,{view='compact',timeline,pose,fallback}={}) {
  const host=input.parentElement;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const listeners=new AbortController();
  const listen=(el,type,fn)=>el.addEventListener(type,fn,{signal:listeners.signal});
  const min=Number(input.min||0), span=Number(input.max||100)-min;
  if (!(span>0)) throw new RangeError('Range maximum must be greater than minimum.');
  let track=sliderTrack(view), [start,end]=sliderBounds(track);
  const position=()=>start+(input.valueAsNumber-min)/span*(end-start);
  let state=sliderMotion({x:position()}), drag, previous, raf, last, paint, dirty=true, moving=false;
  let canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  host.prepend(canvas);

  function wake() {
    dirty=true;
    if (!raf) {
      last=performance.now();
      raf=requestAnimationFrame(tick);
    }
  }
  function useFlat() {
    const replacement=canvas.cloneNode();
    canvas.replaceWith(replacement);
    canvas=replacement;
    paint=paintFlat(canvas,view);
    fallback?.();
    wake();
  }
  try {
    paint=paintGL(canvas,view);
    listen(canvas,'webglcontextlost',useFlat);
  } catch (error) {
    console.warn('Slider: using Canvas 2D.',error);
    useFlat();
  }
  function setValue(x,emit) {
    const before=input.value;
    input.valueAsNumber=min+span*clamp((x-start)/(end-start),0,1);
    if (emit && before!==input.value) input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function localX(e) {
    const rect=canvas.getBoundingClientRect();
    return (e.clientX-rect.left)*960/rect.width;
  }
  function move(e) {
    if (drag?.id!==e.pointerId) return;
    drag.touch=localX(e);
    const raw=drag.touch-drag.offset;
    setValue(raw,true);
    drag.target=sliderTarget(track,raw,motion.matches);
    wake();
  }
  listen(host,'pointerdown',e=>{
    if (drag || !e.isPrimary || e.button!==0 || input.disabled) return;
    e.preventDefault();
    input.focus({preventScroll:true});
    timeline?.interact();
    host.setPointerCapture(e.pointerId);
    const delta=localX(e)-state.x;
    const thumb=sliderGeometry(state,view);
    drag={id:e.pointerId,before:input.value,offset:Math.abs(delta)<=thumb.width/2 ? delta : 0};
    move(e);
  });
  listen(host,'pointermove',move);
  function release(e) {
    if (!drag || (e.pointerId!=null && drag.id!==e.pointerId)) return;
    const {before}=drag;
    if (e.type==='pointerup') move(e);
    drag=null;
    if (input.value!==before) {
      const commit=e.type==='pointerup';
      if (!commit) input.value=before;
      input.dispatchEvent(new Event(commit?'change':'input',{bubbles:true}));
    }
    wake();
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) listen(host,type,release);
  listen(window,'blur',release);
  listen(document,'visibilitychange',e=>{ if(document.hidden) release(e); });
  listen(input,'input',()=>{
    timeline?.interact();
    wake();
  });
  const observer=new ResizeObserver(wake);
  observer.observe(host);
  function tick(now) {
    const dt=clamp((now-last)/1000,0,.05);
    last=now;
    const frame=timeline?.advance(now);
    let box;
    if (timeline && !timeline.live) {
      moving=false;
      drag=null;
      if (dirty || frame!==previous) {
        track=sliderTrack(view,frame);
        [start,end]=sliderBounds(track);
        box=pose(frame,view);
        state=sliderMotion(box);
        setValue(box.x,false);
      }
      previous=frame;
    } else if (dirty || moving) {
      previous=null;
      const target=drag?.target??position();
      const down=!!drag;
      stepSlider(state,target,down,dt,motion.matches);
      moving=state.x!==target || state.lift!==+down || state.clear!==+down || !!state.stretch;
      box=sliderGeometry(state,view);
    }
    if (box) {
      if (dirty) {
        const w=Math.max(1,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,2)));
        const h=Math.round(w*track.sceneHeight/960);
        if (canvas.width!==w || canvas.height!==h) {
          canvas.width=w;
          canvas.height=h;
        }
      }
      paint(track,box,drag?.touch);
    }
    dirty=false;
    raf=timeline || moving ? requestAnimationFrame(tick) : null;
  }
  wake();
  return ()=>{
    listeners.abort();
    observer.disconnect();
    cancelAnimationFrame(raf);
    canvas.remove();
  };
}

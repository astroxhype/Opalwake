import { clamp } from './optics.js';
import { makeProgram } from './renderer.js';
import { switchFragment } from './switch-shader.js';
import { createMotion, dragPosition, stepSwitch, switchGeometry } from './switch-motion.js';

function cssRenderer(button, light) {
  const track = document.createElement('span'), lens = document.createElement('span');
  button.append(track,lens);
  for (const node of [track,lens]) {
    node.style.cssText = 'position:absolute;pointer-events:none;border-radius:999px;transform:translate(-50%,-50%);left:50%;top:50%';
  }
  track.style.width='100%';
  track.style.aspectRatio='189 / 84';
  lens.style.backdropFilter='blur(2px)';
  return (box,s) => {
    const green=clamp(s.green,0,1), clear=clamp(s.clear,0,1);
    track.style.background=`color-mix(in srgb, ${light?'#53b94e':'#29cb50'} ${green*100}%, ${light?'#9d9ea3':'#505054'})`;
    lens.style.width=`${100*box.width/189}%`;
    lens.style.aspectRatio=`${box.width} / ${box.height}`;
    lens.style.left=`${50+100*box.x/189}%`;
    lens.style.top=`${50+100*box.y/84}%`;
    lens.style.background=`rgba(255,255,255,${1-.92*clear})`;
    lens.style.boxShadow=`inset 0 1px 2px rgba(255,255,255,${.85*clear}),inset 0 -2px 3px rgba(255,255,255,${.6*clear}),0 6px 15px rgba(0,0,0,${.28*clear})`;
  };
}

function renderer(button, light, zoom, fallback) {
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  canvas.style.cssText='position:absolute;pointer-events:none;left:50%;top:50%;width:169.3122%;height:auto;transform:translate(-50%,-50%)';
  button.append(canvas);
  let draw, lastState;
  function useCSS() {
    canvas.remove();
    draw=cssRenderer(button,light);
    fallback?.();
    if (lastState) draw(switchGeometry(lastState,light),lastState);
  }
  try {
    const gl=canvas.getContext('webgl2',{depth:false,antialias:false,alpha:true});
    if (!gl) throw new Error('WebGL 2 unavailable');
    const program=makeProgram(gl,switchFragment);
    const loc=name=>gl.getUniformLocation(program,name);
    const resolution=loc('resolution'), thumb=loc('thumb'), material=loc('material'), contact=loc('contact');
    const held=loc('held');
    gl.useProgram(program);
    draw=(box,s,touch)=>{
      const width=Math.max(1,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,2)));
      if (canvas.width!==width || canvas.height!==Math.round(width*170/320)) {
        canvas.width=width;
        canvas.height=Math.round(width*170/320);
        gl.viewport(0,0,width,canvas.height);
      }
      gl.uniform2f(resolution,width,canvas.height);
      gl.uniform4f(thumb,box.x,box.y,box.width,box.height);
      gl.uniform4f(material,s.clear,s.green,+light,+zoom);
      gl.uniform1f(held,light ? 0 : s.hold*s.lift);
      gl.uniform3f(contact,touch?.x??0,touch?.y??0,touch?1:0);
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
    canvas.addEventListener('webglcontextlost',useCSS,{once:true});
  } catch (err) {
    console.warn('Switch: using CSS.',err);
    useCSS();
  }
  return (s,touch)=>{
    lastState=s;
    draw(switchGeometry(s,light),s,touch);
  };
}

export function bindSwitch(button,{ source='phone', timeline, pose, onChange, fallback }={}) {
  const children=[...button.childNodes];
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const paint=renderer(button,source==='studio'||source==='held',source==='held',fallback);
  const state=createMotion(button.getAttribute('aria-checked')==='true');
  let checked=!!state.x, drag, suppress=false, last, previous, holdUntil=0, dirty=true;
  const listeners=new AbortController();
  const options={signal:listeners.signal};
  let raf;
  function wake() {
    dirty=true;
    if (!raf) {
      last=performance.now();
      raf=requestAnimationFrame(tick);
    }
  }
  const observer=new ResizeObserver(wake);
  observer.observe(button);
  function setChecked(value) {
    if (value===checked) return;
    checked=value;
    button.setAttribute('aria-checked',String(value));
    if (!timeline || timeline.live) onChange?.(value);
  }
  function move(e) {
    if (!drag || drag.id!==e.pointerId) return;
    const dx=e.clientX-drag.start;
    const {left,top,width,height}=button.getBoundingClientRect();
    const scale=189/width;
    if (Math.abs(dx)>Math.min(5,width*.035)) drag.moved=true;
    if (drag.moved) drag.target=dragPosition(drag.origin,dx*scale);
    drag.touch={x:(e.clientX-left-width/2)*scale,y:(e.clientY-top-height/2)*scale};
    wake();
  }
  button.addEventListener('pointerdown',e=>{
    if (button.disabled || drag || !e.isPrimary || e.button!==0) return;
    timeline?.interact();
    suppress=false;
    holdUntil=0;
    button.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,start:e.clientX,origin:state.x,
      target:state.x,moved:false,time:performance.now()};
    move(e);
  },options);
  button.addEventListener('pointermove',move,options);
  function release(e) {
    if (!drag || (e.pointerId!=null && drag.id!==e.pointerId)) return;
    if (e.type==='pointerup') {
      move(e);
      setChecked(drag.moved ? drag.target>=.5 : !checked);
      if (!drag.moved && !motion.matches) holdUntil=drag.time+170;
    }
    suppress=true;
    drag=null;
    wake();
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(name,release,options);
  window.addEventListener('blur',release,options);
  document.addEventListener('visibilitychange',e=>{ if (document.hidden) release(e); },options);
  button.addEventListener('click',e=>{
    if (!drag && (!suppress || !e.detail)) {
      timeline?.interact();
      setChecked(!checked);
      holdUntil=motion.matches ? 0 : performance.now()+170;
      wake();
    }
    suppress=false;
  },options);
  function moving() {
    return state.clear || state.lift || state.x!==+checked || state.green!==+checked || state.stretch || state.hold;
  }
  function tick(now) {
    const dt=clamp((now-last)/1000,0,.05);
    last=now;
    const frame=timeline?.advance(now);
    if (timeline && !timeline.live) {
      holdUntil=0;
      drag=null;
      if (previous!==frame || dirty) {
        Object.assign(state,createMotion(false),pose(frame,source));
        setChecked(state.x>=.5);
        dirty=true;
      }
      previous=frame;
    } else {
      previous=null;
      const down=!!drag || now<holdUntil;
      if (dirty || down || moving()) {
        stepSwitch(state,{down,dragging:!!drag,x:drag?.target??+checked},dt,motion.matches);
        dirty=true;
      }
    }
    if (dirty) paint(state,drag?.touch);
    dirty=false;
    raf=timeline || drag || now<holdUntil || moving() ? requestAnimationFrame(tick) : null;
  }
  wake();
  return ()=>{
    listeners.abort();
    observer.disconnect();
    cancelAnimationFrame(raf);
    button.replaceChildren(...children);
  };
}

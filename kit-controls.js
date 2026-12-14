import { bindTabBar } from './tabs.js';
import { renderTabLens } from './tabs-render.js';
import { tabCenter } from './tabs-motion.js';
import { clamp } from './optics.js';
import { toolbarPose, LAST, FPS } from './morph.js';
import { createScrollBar, scrollByPixels, stepBar } from './behaviors.js';

export function changed(el,value) {
  el.dispatchEvent(new CustomEvent('glasschange',{bubbles:true,detail:{value}}));
}

export function bindNavigation(host,{background}={}) {
  const buttons=[...host.querySelectorAll(':scope > button')];
  const n=buttons.length;
  if (n<2 || n>6 || host.querySelectorAll('button').length!==n) {
    throw new TypeError('Use 2–6 direct button children for glass tabs.');
  }
  const lens=document.createElement('span');
  lens.className='lg-selection';
  lens.setAttribute('aria-hidden','true');
  const copies=buttons.map(b=>{
    const copy=document.createElement('span');
    copy.className='lg-ink';
    copy.textContent=b.textContent;
    if (b.dataset.icon) copy.dataset.icon=b.dataset.icon;
    lens.append(copy);
    return copy;
  });
  host.append(lens);
  let paintGL;
  const canvas=document.createElement('canvas');
  let binding;
  function fallback() {
    paintGL=null;
    canvas.remove();
    host.classList.remove('lg-optical');
    lens.hidden=false;
    binding?.refresh();
  }
  if (n===5 && background) {
    const mask=document.createElement('canvas');
    mask.width=canvas.width=1179;
    mask.height=200;
    canvas.height=600;
    canvas.setAttribute('aria-hidden','true');
    const ink=mask.getContext('2d');
    ink.textAlign='center';
    ink.textBaseline='middle';
    buttons.forEach((button,i)=>{
      const x=tabCenter(i),icon=button.dataset.icon;
      if (icon) {
        ink.font='65px system-ui';
        ink.fillText(icon,x,72,130);
      }
      ink.font='600 31px system-ui';
      ink.fillText(button.textContent.trim(),x,icon?147:100,154);
    });
    try {
      paintGL=renderTabLens(canvas,mask);
      canvas.addEventListener('webglcontextlost',fallback,{once:true});
      host.classList.add('lg-optical');
      host.prepend(canvas);
      lens.hidden=true;
    } catch { fallback(); }
  }
  binding=bindTabBar(host,{uniform:true,onChange:index=>changed(host,index),paint(g,page){
    if (paintGL) {
      try {
        paintGL(g,typeof background==='function'?background(page):background);
        return;
      } catch { fallback(); }
    }
    const center=(g.x-tabCenter(0))/194+.5;
    const width=.96*g.width/253;
    lens.style.left=`${center*100/n}%`;
    lens.style.width=`${width*100/n}%`;
    lens.style.height=`${86*g.height/162}%`;
    lens.style.setProperty('--lift',clamp(g.lift,0,1));
    copies.forEach((copy,i)=>{
      copy.style.left=`${50+(i+.5-center)*100/width}%`;
      copy.style.width=`${100/width}%`;
    });
  }});
  function refresh() {
    paintGL?.invalidate();
    binding.refresh();
  }
  host.addEventListener('glassrefresh',refresh);
  return ()=>{
    host.removeEventListener('glassrefresh',refresh);
    canvas.removeEventListener('webglcontextlost',fallback);
    binding.destroy();
    binding=null;
    fallback();
    lens.remove();
  };
}

export function bindExpansion(host,surface) {
  const buttons=[...host.querySelectorAll(':scope > button')];
  if (buttons.length!==3) throw new TypeError('Use two actions and a toggle button for a glass toolbar.');
  const toggle=buttons[2];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const original=buttons.map(b=>[b.style.cssText,b.hidden,b.inert,b.getAttribute('aria-expanded')]);
  const poses=[{},{},{enabled:true}];
  const group=Symbol();
  const bindings=buttons.map((b,i)=>surface(b,{group,type:i===2?'capsule':'ellipse',polished:true}));
  let frame=0,open=false,raf,last;
  function draw() {
    const energy=toolbarPose(frame,...poses);
    const scale=host.clientWidth/768;
    buttons.forEach((b,i)=>{
      const p=poses[i];
      b.hidden=!p.enabled;
      if (i<2) b.inert=!open || frame<24;
      b.style.left=`${p.x*100/768}%`;
      b.style.top=`${50+(p.y-204)*100/178}%`;
      b.style.width=`${p.w*100/768}%`;
      b.style.height=`${p.h*100/178}%`;
    });
    for (const [i,binding] of bindings.entries()) {
      const p=poses[i];
      binding.sync({energy,mergeRadius:(p.mergeRadius??0)*scale,neck:(p.neck??-1)*scale});
    }
  }
  function tick(now) {
    const step=Math.max(0,now-last)*FPS*3/1000;
    last=now;
    frame=reduced.matches ? (open?LAST:0) : clamp(frame+(open?step:-step),0,LAST);
    draw();
    if (frame!==(open?LAST:0)) raf=requestAnimationFrame(tick);
  }
  function flip() {
    open=!open;
    toggle.setAttribute('aria-expanded',String(open));
    cancelAnimationFrame(raf);
    last=performance.now();
    raf=requestAnimationFrame(tick);
    changed(host,open);
  }
  toggle.setAttribute('aria-expanded','false');
  toggle.addEventListener('click',flip);
  const observer=new ResizeObserver(draw);
  observer.observe(host);
  draw();
  return ()=>{
    observer.disconnect();
    cancelAnimationFrame(raf);
    toggle.removeEventListener('click',flip);
    buttons.forEach((b,i)=>{
      bindings[i].destroy();
      const [style,hidden,inert,expanded]=original[i];
      b.style.cssText=style;
      b.hidden=hidden;
      b.inert=inert;
      if (expanded===null) b.removeAttribute('aria-expanded');
      else b.setAttribute('aria-expanded',expanded);
    });
  };
}

export function bindMinimize(element,scroller=window) {
  const bar=createScrollBar(),reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const offset=()=>Math.max(0,scroller===window?window.scrollY:scroller.scrollTop);
  let y=offset(),raf,last;
  function tick(now) {
    const t=stepBar(bar,Math.max(0,(now-last)/1000),reduced.matches);
    element.style.setProperty('--lg-collapse',t);
    last=now;
    raf=bar.value===bar.target && !bar.velocity?0:requestAnimationFrame(tick);
  }
  function scroll() {
    const next=offset();
    scrollByPixels(bar,next-y,next===0);
    y=next;
    if (!raf) {
      last=performance.now();
      raf=requestAnimationFrame(tick);
    }
  }
  scroller.addEventListener('scroll',scroll,{passive:true});
  return ()=>{
    scroller.removeEventListener('scroll',scroll);
    cancelAnimationFrame(raf);
    element.style.removeProperty('--lg-collapse');
  };
}

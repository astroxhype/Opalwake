import { clamp, spring } from './optics.js';
import { lensPose } from './menu-motion.js';
import { createMenuLens, menuIcons } from './menu-lens.js';

// Do not exhaust the browser's context limit on pages with many menus.
let warmContexts=0;

export function branchPose(p,from,to) {
  const q=clamp(p,0,1);
  const width=from.w+(to.w-from.w)*p;
  const height=from.h+(to.h-from.h)*p;
  return {
    x:from.x+(to.x-from.x)*p,
    y:from.y+(to.y-from.y)*p,
    sx:width/to.w,sy:height/to.h,
    radius:25+7*q,
    ink:q
  };
}

export function menuPlacement(anchor,w,h,width,height,branch) {
  const left=branch?anchor.left-9:anchor.right-w-4;
  const top=branch?anchor.top-10:anchor.top;
  return {x:clamp(left,8,width-w-8),y:clamp(top,8,height-h-8),w,h};
}

export function bindMenu(host) {
  const trigger=host.querySelector(':scope > button');
  const panes=[...host.querySelectorAll(':scope > [data-glass-menu]')];
  const panels=new Map(panes.map(el=>[el.id,el]));
  const child=b=>panels.get(b?.getAttribute('aria-controls'));
  if (!trigger || !child(trigger) || panels.size!==panes.length || panels.has('')) {
    throw new TypeError('Give every menu panel an id and link the trigger with aria-controls.');
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const abort=new AbortController();
  const listen=(el,event,fn,options)=>el.addEventListener(event,fn,{...options,signal:abort.signal});
  const original=[],stack=[],states=new Map();
  const icons=menuIcons(host),lenses=new Set();
  let frame,last,drag,hold,dwell,hot;
  const top=()=>stack.at(-1);
  const items=el=>[...el.querySelectorAll('button:not(:disabled)')];
  function remember(el,...attrs) {
    for (const name of attrs) {
      const value=el.getAttribute(name);
      original.push(()=>value===null?el.removeAttribute(name):el.setAttribute(name,value));
    }
  }
  for (const b of host.querySelectorAll('button[aria-controls]')) {
    if (!child(b)) continue;
    remember(b,'aria-expanded','aria-haspopup');
    b.setAttribute('aria-expanded','false');
    b.setAttribute('aria-haspopup','menu');
  }
  for (const el of panes) {
    remember(el,'hidden','style','inert','role','data-covered','data-branch','class');
    el.hidden=true;
    el.setAttribute('role','menu');
    for (const b of el.querySelectorAll('button')) {
      remember(b,'role');
      b.setAttribute('role','menuitem');
    }
    const ink=document.createElement('div');
    ink.className='lg-menu-ink';
    ink.append(...el.childNodes);
    const light=document.createElement('div');
    light.className='lg-menu-light';
    light.setAttribute('aria-hidden','true');
    el.append(ink,light);
    states.set(el,{el,ink,light,p:0,v:0,dx:0,dy:0,x:0,y:0,vx:0,vy:0});
  }

  function newLens() {
    const lens=createMenuLens(host,trigger,icons,abort.signal);
    if (lens) lenses.add(lens);
    return lens;
  }
  let warmed=0;
  const preload=host.hasAttribute('data-glass-menu-preload');
  function stage(lens) {
    const root=states.get(child(trigger));
    const anchor=lenses.size===1?trigger:root.ink.querySelector('button[aria-controls]');
    const s=states.get(child(anchor));
    if (!s || !s.el.hidden || !root.el.hidden) return;
    const preview={...s,anchor,branch:anchor!==trigger,lens};
    try {
      root.el.hidden=s.el.hidden=false;
      layout(preview,preview.branch?root:null);
      if (!preview.branch) {
        root.to=preview.to;
        preview.lens?.draw(preview,lensPose(0,preview.from,preview.to,true),false);
      }
    } finally {
      lens.hide();
      root.el.hidden=s.el.hidden=true;
    }
  }
  function prime() {
    if (abort.signal.aborted || warmContexts>=2 || reduced.matches || frame || drag || stack.length) return;
    const rect=trigger.getBoundingClientRect();
    if (!rect.width || rect.bottom<0 || rect.top>innerHeight) return;
    try {
      const lens=newLens();
      if (!lens) return;
      warmed++;
      warmContexts++;
      lens.warm();
      if (preload) stage(lens);
      if (panes.length>1 && lenses.size===1) schedulePrime();
    } catch {
      // Layout retries on demand and handles CSS fallback.
    }
  }
  function schedulePrime() {
    if (window.requestIdleCallback) window.requestIdleCallback(prime);
    else setTimeout(prime,60);
  }
  if (preload) {
    Promise.allSettled([document.fonts.ready,...Array.from(icons.values(),img=>img.decode())]).then(schedulePrime);
  } else schedulePrime();

  function layout(s,parent=stack.find(entry=>entry.el.contains(s.anchor))) {
    const {el,anchor,branch}=s;
    const r=anchor.getBoundingClientRect(),base=host.getBoundingClientRect();
    const w=el.offsetWidth,h=el.offsetHeight;
    const source=branch?r:{left:base.left+anchor.offsetLeft,top:base.top+anchor.offsetTop,
      right:base.left+anchor.offsetLeft+anchor.offsetWidth,width:anchor.offsetWidth,height:anchor.offsetHeight};
    const target=menuPlacement(source,w,h,document.documentElement.clientWidth,innerHeight,branch);
    if (parent) {
      // Use the resting row position even if the parent is still springing.
      target.x=parent.to.x+base.left;
      target.y=clamp(parent.to.y+base.top+anchor.offsetTop-parent.el.scrollTop-10,8,innerHeight-h-8);
    }
    s.to={...target,x:target.x-base.left,y:target.y-base.top};
    s.from=branch?{x:s.to.x+9,y:s.to.y+10,w:w-18,h:anchor.offsetHeight}:
      {x:source.left-base.left,y:source.top-base.top,w:source.width,h:source.height};
    try {
      s.lens??=[...lenses].find(l=>l.available()) || newLens();
      s.lens?.prepare(s);
    } catch (error) {
      s.lens?.hide();
      s.lens=null;
      console.warn('Opalwake: using CSS menu fallback.',error);
    }
  }
  function paint(s) {
    const {el,p,ink,branch,to}=s;
    const pose=branch?branchPose(p,s.from,to):lensPose(s.time,s.from,to,s.opening);
    if (s.reverse) {
      const weight=clamp(1-(s.time-s.start)/6,0,1)**2;
      for (const key in pose) pose[key]+=s.reverse[key]*weight;
      if (!weight) s.reverse=null;
    }
    s.pose=pose;
    const {x,y,sx,sy,radius}=pose;
    el.style.transform=`translate3d(${x+s.x}px,${y+s.y}px,0) scale(${sx},${sy})`;
    el.style.borderRadius=`${radius/sx}px / ${radius/sy}px`;
    el.style.opacity=branch?Math.min(1,p*3):Math.min(1,p*9);
    const live=branch?p>=.995:pose.bend===0;
    el.style.overflow=live?'':'hidden';
    if (s.lens) {
      ink.style.opacity=live?'1':'0';
      s.lens.draw(s,pose,live);
      return;
    }
    ink.style.opacity=pose.ink;
    ink.style.filter=pose.ink===1?'':`blur(${(1-pose.ink)*5}px)`;
    ink.style.transform=pose.ink===1?'':`scale(${1/sx**.85},${1/sy**.85})`;
    if (branch) ink.style.transformOrigin='center 10%';
  }
  function tick(now) {
    frame=0;
    const dt=clamp((now-last)/1000,0,.05);
    last=now;
    for (const s of states.values()) {
      if (s.el.hidden) continue;
      const goal=+stack.includes(s);
      let moving=false;
      if (!s.branch) {
        s.time=reduced.matches?30:Math.min(30,s.time+dt*60);
        moving=s.time<30;
        s.p=s.opening?s.time/30:1-s.time/30;
      }
      for (const [key,vel,target] of [['p','v',goal],['x','vx',s.dx],['y','vy',s.dy]]) {
        const lift=key==='p';
        if (lift && !s.branch) continue;
        spring(s,key,vel,target,lift?440:750,lift?31:42,dt);
        if (reduced.matches || Math.abs(s[key]-target)+Math.abs(s[vel])/30<(lift ? .0005 : .02)) {
          s[key]=target;s[vel]=0;
        } else moving=true;
      }
      if (!goal && s.p<=.001) {
        s.el.hidden=true;
        s.lens?.hide();
        s.lens=null;
        if (!s.branch) trigger.classList.remove('lg-returning');
        s.p=s.v=s.x=s.y=s.vx=s.vy=0;
        continue;
      }
      paint(s);
      if (moving && !frame) frame=requestAnimationFrame(tick);
    }
  }
  function wake() {
    if (!frame) {
      last=performance.now();
      frame=requestAnimationFrame(tick);
    }
  }
  function highlight(button) {
    if (button===hot) return;
    clearTimeout(dwell);
    hot=button;
    const s=top();
    if (!s) return;
    const {light}=s;
    if (!button) {light.style.opacity=0;return}
    const x=button.offsetLeft,y=button.offsetTop;
    light.style.width=`${button.offsetWidth}px`;
    light.style.height=`${button.offsetHeight}px`;
    light.style.transform=`translate(${x}px,${y}px)`;
    light.style.opacity=1;
    const back=button.hasAttribute('data-glass-back');
    if (drag && (child(button) || back)) {
      dwell=setTimeout(()=>{
        if (drag && hot===button) {
          if (back) {
            drag.entered=s.anchor;
            close();
          } else {
            drag.entered=child(button).querySelector('[data-glass-back]');
            open(button);
          }
        }
      },420);
    }
  }
  function expose() {
    for (const s of stack) {
      s.el.inert=s!==top();
      s.el.toggleAttribute('data-covered',s!==top());
    }
    wake();
  }
  function travel(s,opening) {
    if (s.branch) return;
    trigger.classList.toggle('lg-returning',!opening && !!s.lens);
    s.opening=opening;
    s.time=0;
    s.reverse=null;
    if (s.pose && s.p>0 && s.p<1) {
      let best=Infinity;
      for (let t=0;t<=18;t++) {
        const next=lensPose(t,s.from,s.to,opening);
        const gap=Math.abs(next.sy-s.pose.sy)+Math.abs(next.mark-s.pose.mark)*.1;
        if (gap>=best) continue;
        best=gap;
        s.start=s.time=t;
        s.reverse={};
        for (const key in next) s.reverse[key]=s.pose[key]-next[key];
      }
    }
  }
  function open(anchor,keyboard=false) {
    const s=states.get(child(anchor));
    if (!s || stack.includes(s)) return;
    highlight(null);
    if (top()) top().dx=top().dy=0;
    s.anchor=anchor;
    s.branch=anchor!==trigger;
    s.el.style.zIndex=String(2+stack.length);
    s.el.toggleAttribute('data-branch',s.branch);
    s.el.hidden=false;
    s.el.scrollTop=0;
    anchor.setAttribute('aria-expanded','true');
    stack.push(s);
    layout(s);
    travel(s,true);
    expose();
    if (!s.p) paint(s);
    if (keyboard) items(s.el)[0]?.focus({preventScroll:true});
  }
  function close(all=false,focus=false) {
    if (!stack.length) return;
    highlight(null);
    let s;
    do {
      s=stack.pop();
      travel(s,false);
      s.anchor.setAttribute('aria-expanded','false');
      s.dx=s.dy=0;
      s.el.inert=true;
    } while (all && stack.length);
    expose();
    if (focus) s.anchor.focus({preventScroll:true});
  }
  function activate(b,keyboard) {
    if (b.hasAttribute('data-glass-back')) close(false,keyboard);
    else if (child(b)) open(b,keyboard);
    else {
      close(true,keyboard);
      host.dispatchEvent(new CustomEvent('glasschange',{bubbles:true,detail:{value:b.value,button:b}}));
    }
  }
  function hit(e) {
    const b=document.elementFromPoint(e.clientX,e.clientY)?.closest('button:not(:disabled)');
    return b && top()?.el.contains(b)?b:null;
  }
  function pull(e) {
    const s=top();
    if (!s || reduced.matches) return;
    const box=host.getBoundingClientRect();
    for (const [key,value,start,size] of [['dx',e.clientX,box.left+s.to.x,s.to.w],['dy',e.clientY,box.top+s.to.y,s.to.h]]) {
      const v=value-start;
      s[key]=16*Math.tanh((v-clamp(v,0,size))/80)+(clamp(v/size,0,1)-.5)*4;
    }
    wake();
  }
  function cancel() {
    clearTimeout(hold);clearTimeout(dwell);
    if (drag && host.hasPointerCapture(drag.id)) host.releasePointerCapture(drag.id);
    drag=null;
    highlight(null);
    if (top()) {
      top().dx=top().dy=0;
      wake();
    }
  }
  listen(host,'pointerdown',e=>{
    if (drag || !e.isPrimary || e.button!==0) return;
    const b=e.target.closest('button');
    if (b!==trigger && !top()?.el.contains(b)) {
      return;
    }
    if (b.disabled) return;
    e.preventDefault();
    host.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,b,x:e.clientX,y:e.clientY,wasOpen:!!top()};
    if (b===trigger) hold=setTimeout(()=>open(trigger),95);
    else {hot=null;highlight(b)}
  });
  // The menu can move under a fingertip before the browser synthesizes its tap.
  listen(host,'touchstart',e=>{
    if (drag && e.cancelable) e.preventDefault();
  },{passive:false});
  listen(host,'pointermove',e=>{
    if (!drag) {
      if (e.pointerType==='mouse' && top()) highlight(hit(e));
      return;
    }
    if (drag.id!==e.pointerId) return;
    if (Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7) drag.moved=true;
    if (!drag.moved) return;
    if (!top()) open(trigger);
    pull(e);
    const b=hit(e);
    if (drag.entered && (b===drag.entered || !b)) return;
    drag.entered=null;
    highlight(b);
  });
  listen(host,'pointerup',e=>{
    if (drag?.id!==e.pointerId) return;
    const {b,moved,wasOpen,entered}=drag;
    const target=moved?hit(e):b;
    cancel();
    if (target===trigger) {
      if (wasOpen) close(true); else open(trigger);
    } else if (entered && (!moved || target===entered)) return;
    else if (target && top()?.el.contains(target)) target.click();
    else close(true);
  });
  listen(host,'pointerleave',()=>{if (!drag) highlight(null)});
  for (const event of ['pointercancel','lostpointercapture']) listen(host,event,e=>{
    if (e.pointerId===drag?.id) cancel();
  });
  listen(host,'click',e=>{
    const b=e.target.closest('button');
    if (!b || b.disabled) return;
    if (b===trigger && top()) close(true,true);
    else if (b===trigger || top()?.el.contains(b)) activate(b,e.detail===0 && e.isTrusted);
  });
  listen(document,'pointerdown',e=>{
    if (!top() || drag || !e.isPrimary) return;
    if (!host.contains(e.target)) close(true);
    else if (stack.length>1 && !top().el.contains(e.target) && !trigger.contains(e.target)) {
      close();
    }
  },{capture:true});
  listen(document,'keydown',e=>{
    if (e.key==='Escape' && top()) {
      e.preventDefault();cancel();close(false,true);return;
    }
    if (!host.contains(e.target)) return;
    if (e.target===trigger && e.key==='ArrowDown') {
      e.preventDefault();open(trigger,true);items(top().el)[0]?.focus();return;
    }
    if (!top()) return;
    const buttons=items(top().el),i=buttons.indexOf(e.target);
    if (e.key==='ArrowLeft') close(false,true);
    else if (e.key==='ArrowRight' && child(e.target)) open(e.target,true);
    else if (['ArrowDown','ArrowUp','Home','End'].includes(e.key)) {
      const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:i+(e.key==='ArrowDown'?1:-1);
      buttons[(next+buttons.length)%buttons.length]?.focus();
    } else return;
    e.preventDefault();
  });
  listen(document,'focusin',e=>{if (!host.contains(e.target)) close(true)});
  listen(window,'blur',()=>{cancel();close(true)});
  function invalidate() {for (const lens of lenses) lens.invalidate()}
  function resize() {
    invalidate();
    if (top()) {for (const s of stack) layout(s);wake()}
  }
  listen(window,'resize',resize);
  listen(window,'scroll',resize);
  const source=document.getElementById(host.dataset.glassMenuSource);
  function refresh() {
    invalidate();
    for (const s of stack) s.lens?.refresh();
    if (top()) wake();
  }
  if (source) {
    listen(source,'glassrefresh',refresh);
    listen(source,'load',refresh);
  }
  listen(host,'glassrefresh',resize);
  return ()=>{
    cancel();
    abort.abort();
    warmContexts-=warmed;
    trigger.classList.remove('lg-returning');
    for (const lens of lenses) lens.destroy();
    cancelAnimationFrame(frame);
    for (const {el,ink,light} of states.values()) {
      light.remove();
      ink.replaceWith(...ink.childNodes);
    }
    original.forEach(restore=>restore());
  };
}

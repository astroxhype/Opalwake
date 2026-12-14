import { stepTabs, tabCenter, tabGeometry, tabIndex, tabState, tabTarget } from './tabs-motion.js';

export function bindTabBar(host,{paint,onChange,timeline,pose,uniform=false}) {
  const buttons=[...host.querySelectorAll('button')];
  const count=buttons.length;
  const indexAt=(x,lift)=>uniform ? Math.max(0,Math.min(count-1,Math.round((x-tabCenter(0))/194))) : tabIndex(x,lift);
  const center=(index,lift)=>tabCenter(index,uniform?0:lift);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const events=new AbortController();
  const listen=(el,type,fn)=>el.addEventListener(type,fn,{signal:events.signal});
  let page=Math.max(0,buttons.findIndex(b=>b.hasAttribute('aria-current')));
  let state=tabState(page),drag,lastFrame,lastTime,raf,dirty=true,tapUntil=0;
  function select(index,notify=false) {
    const change=page!==index;
    page=index;
    buttons.forEach((b,i)=>{
      if (i===page) b.setAttribute('aria-current','page');
      else b.removeAttribute('aria-current');
    });
    if (change && notify) {
      if (state.lift<.65) tapUntil=performance.now()+120;
      onChange?.(index);
    }
    dirty=true;
    wake();
  }
  function wake() {
    if (!raf) {
      lastTime=performance.now();
      raf=requestAnimationFrame(tick);
    }
  }
  function tick(now) {
    const dt=Math.min(.08,Math.max(.001,(now-lastTime)/1000));
    lastTime=now;
    const frame=timeline?.advance(now);
    if (timeline && !timeline.live) {
      if (frame!==lastFrame) {
        drag=null;
        tapUntil=0;
        lastFrame=frame;
        state=pose(frame);
        select(state.page);
      }
    } else {
      lastFrame=undefined;
      const {x,lift,strain}=state;
      stepTabs(state,drag?.target??tabCenter(page),!!drag,dt,reduced.matches,now<tapUntil);
      dirty ||= x!==state.x || lift!==state.lift || strain!==state.strain;
    }
    if (dirty) paint(tabGeometry(state),page);
    dirty=false;
    raf=timeline || state.vx || state.vlift || state.vstrain || drag ? requestAnimationFrame(tick) : 0;
  }
  function point(e) {
    const r=host.getBoundingClientRect();
    const fraction=(e.clientX-r.left)/r.width;
    return uniform ? tabCenter(0)+(fraction*count-.5)*194 : fraction*1179;
  }
  function move(e) {
    if (drag?.id!==e.pointerId) return;
    const x=point(e);
    if (!drag.moved && Math.abs(x-drag.start)<9) return;
    drag.moved=true;
    drag.target=tabTarget(drag.origin+x-drag.start,reduced.matches,center(0,1),center(count-1,1));
  }
  listen(host,'pointerdown',e=>{
    if (drag || !e.isPrimary || e.button!==0 || !e.target.closest('button')) return;
    e.preventDefault();
    timeline?.interact();
    tapUntil=0;
    host.setPointerCapture(e.pointerId);
    const start=point(e),index=indexAt(start,state.lift);
    const grabbing=state.lift>.3 && Math.abs(start-state.x)<tabGeometry(state).width/2;
    const target=grabbing?state.x:center(index,1);
    drag={id:e.pointerId,start,target,origin:target};
    wake();
  });
  listen(host,'pointermove',move);
  function finish(e) {
    if (!drag || (e.pointerId!=null && e.pointerId!==drag.id)) return;
    const commit=e.type==='pointerup';
    if (commit) move(e);
    const {target,id}=drag;
    drag=null;
    if (host.hasPointerCapture(id)) host.releasePointerCapture(id);
    if (commit) select(indexAt(target,1),true);
    wake();
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) listen(host,type,finish);
  listen(window,'blur',finish);
  listen(document,'visibilitychange',e=>{ if (document.hidden) finish(e); });
  listen(window,'keydown',e=>{ if (e.key==='Escape') finish(e); });
  buttons.forEach((b,index)=>{
    listen(b,'click',e=>{
      if (e.detail || drag) return;
      timeline?.interact();
      select(index,true);
    });
    listen(b,'keydown',e=>{
      const n=buttons.length;
      const next={ArrowRight:(index+1)%n,ArrowLeft:(index+n-1)%n,Home:0,End:n-1}[e.key];
      if (next==null || drag) return;
      e.stopPropagation();
      e.preventDefault();
      timeline?.interact();
      buttons[next].focus({preventScroll:true});
      select(next,true);
    });
  });
  select(page);
  return {
    refresh(){ dirty=true; wake(); },
    destroy(){ events.abort(); cancelAnimationFrame(raf); }
  };
}

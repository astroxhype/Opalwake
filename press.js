import { clamp, spring } from './optics.js';

export function createFlex() {
  return { x:0, y:0, vx:0, vy:0, dx:0, dy:0, down:false, moving:false,
    a:1, b:0, d:1, size:0, pullX:0, pullY:0 };
}

export function stepFlex(s, dt, reduced) {
  const length = Math.hypot(s.dx, s.dy);
  const limit = Math.min(18, s.size * .24);
  const gain = s.down && limit ? .33 / Math.hypot(1, length * .33 / limit) : 0;
  const tx = gain ? gain * s.dx : 0, ty = gain ? gain * s.dy : 0;
  if (!reduced) {
    const k = s.down ? 1600 : 515, damping = s.down ? 64 : 29;
    spring(s,'x','vx',tx,k,damping,dt);
    spring(s,'y','vy',ty,k,damping,dt);
  }
  s.moving = !reduced && Math.hypot(s.x-tx, s.y-ty, s.vx/30, s.vy/30) > .005;
  if (!s.moving) {
    s.x = reduced ? 0 : tx;
    s.y = reduced ? 0 : ty;
    s.vx = s.vy = 0;
  }
  // Stretch along the displacement and compress across it, without
  // rotating the button. The determinant stays one at every angle.
  const r = Math.hypot(s.x,s.y);
  s.pullX = s.x / (limit || 1);
  s.pullY = s.y / (limit || 1);
  const stretch = 1 + .078 * clamp(r / (limit || 1), 0, 1);
  const difference = (stretch - 1/stretch) / (r*r || 1);
  s.a = 1/stretch + s.x*s.x*difference;
  s.b = s.x*s.y*difference;
  s.d = 1/stretch + s.y*s.y*difference;
}

function bindMotion(element) {
  let animation, previous;
  return {
    render({x,y,a,b,d}, swell=0) {
      if (!x && !y && Math.abs(swell)<.0001) {
        animation?.cancel();
        animation=previous=null;
        return;
      }
      const transform=`matrix(${a},${b},${b},${d},${x},${y}) scale(${1+swell})`;
      if (transform===previous) return;
      previous=transform;
      const frames=[{transform},{transform}];
      if (animation) animation.effect.setKeyframes(frames);
      else {
        // Compose with the site's positioning, keeping text, icons and rim together.
        animation=element.animate(frames,{duration:1,fill:'both',composite:'add'});
        animation.pause();
      }
    },
    measure() {
      // Layout must not feed the previous frame's motion back into WebGL.
      if (!animation) return element.getBoundingClientRect();
      animation.effect.target=null;
      try { return element.getBoundingClientRect(); }
      finally { animation.effect.target=element; }
    }
  };
}

export function bindPress(element, { glass, shape, change } = {}) {
  const state = createFlex();
  const motion = change || shape?.control ? null : bindMotion(element);
  const lift = {swell:0,velocity:0};
  const abort = new AbortController();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let pointer = null, startX, startY, originX, swung = false, frame, last;
  const listen = (target, name, handler, capture = false) =>
    target.addEventListener(name, handler, {signal:abort.signal, capture});
  const step = dt => {
    if (!state.moving) return;
    stepFlex(state, dt, reduced.matches);
    change?.(state);
    if (!glass && motion) {
      const target=state.down && !reduced.matches ? .09 : 0;
      spring(lift,'swell','velocity',target,620,33,dt);
      if (reduced.matches || Math.abs(lift.swell-target)+Math.abs(lift.velocity)/30<.0001) {
        lift.swell=target;
        lift.velocity=0;
      } else state.moving=true;
      motion.render(state,lift.swell);
    }
  };
  const tick = now => {
    frame = 0;
    step(last ? Math.min(.05,(now-last)/1000) : 1/60);
    last = now;
    if (state.moving) frame = requestAnimationFrame(tick);
  };
  function wake() {
    state.moving = true;
    if (!glass && !frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    }
  }
  function move(e) {
    if (e.pointerId !== pointer) return;
    // A sliding lens already follows the finger along its track.
    const dx = e.clientX - startX;
    const travelled = shape?.control ? shape.x - originX : 0;
    state.dx = dx - clamp(travelled, Math.min(dx,0), Math.max(dx,0));
    state.dy = e.clientY - startY;
    swung ||= Math.hypot(dx,state.dy) > 10;
    if (glass) {
      shape.tx = e.clientX - glass.left - shape.x;
      shape.ty = e.clientY - glass.top - shape.y;
    }
    wake();
  }
  function release(e) {
    if (pointer === null || (e.pointerId != null && e.pointerId !== pointer)) return;
    if (e.type === 'pointerup') move(e);
    else swung = true;
    pointer = null;
    state.down = false;
    glass?.setPressed(shape,false);
    wake();
  }
  listen(element,'pointerdown',e => {
    if (element.disabled || pointer !== null || e.button !== 0 || !e.isPrimary) return;
    pointer = e.pointerId;
    swung = false;
    startX = e.clientX;
    startY = e.clientY;
    state.down = true;
    state.dx = state.dy = 0;
    state.size = shape?.control ? Math.min(shape.w, shape.h)*.55 : Math.min(element.offsetWidth, element.offsetHeight);
    originX = shape?.control === 'selection' ? startX - glass.left : shape?.x;
    if (!shape?.control) element.setPointerCapture(pointer);
    glass?.setPressed(shape,true,startX,startY);
    wake();
  });
  const target = shape?.control ? window : element;
  listen(target,'pointermove',move);
  for (const event of ['pointerup','pointercancel','lostpointercapture']) listen(target,event,release);
  listen(window,'blur',release);
  listen(reduced,'change',wake);
  listen(document,'visibilitychange',() => { if (document.hidden) release({}); });
  listen(element,'click',e => {
    if (swung && e.detail !== 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },true);
  return { state, step, motion, destroy() {
    abort.abort();
    cancelAnimationFrame(frame);
    if (pointer !== null) glass?.setPressed(shape,false);
    Object.assign(state,createFlex());
    motion?.render(state);
    change?.(state);
  }};
}

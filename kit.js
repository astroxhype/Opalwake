import { OpalRenderer } from './renderer.js';
import { reflect } from './reflections.js';
import { bindMenu } from './menu.js';
import { bindCSSGlass } from './fallback.js';
import { bindSlider } from './slider.js';
import { bindSwitch } from './switch.js';
import { bindExpansion, bindMinimize, bindNavigation, changed } from './kit-controls.js';
import { createContrast, createLumaSampler, stepContrast } from './behaviors.js';

export { OpalRenderer, bindCSSGlass, bindSlider, bindSwitch, bindMinimize, bindNavigation, bindMenu };
export { bindPress } from './press.js';
export { bindTabBar } from './tabs.js';
export { toolbarPose, LAST as toolbarLast, FPS as toolbarFPS } from './morph.js';
export * from './behaviors.js';

const instances=new WeakMap();

function position(el) {
  if (getComputedStyle(el).position==='static') el.classList.add('lg-relative');
}

function makeScene(host) {
  const source=host.querySelector(':scope > [data-glass-source]');
  const canvas=document.createElement('canvas');
  const surfaces=new Set();
  const listeners=new AbortController();
  let glass;
  position(host);
  function fallback() {
    glass?.destroy();
    glass=null;
    canvas.remove();
    for (const item of surfaces) item.useCSS();
  }
  if (source?.matches('img,video,canvas') && !(source.complete && !source.naturalWidth) && !source.error) {
    canvas.className='lg-output';
    canvas.setAttribute('aria-hidden','true');
    source.after(canvas);
    try {
      glass=new OpalRenderer(canvas,{background:source});
      glass.onSourceError=fallback;
      const options={once:true,signal:listeners.signal};
      canvas.addEventListener('webglcontextlost',fallback,options);
      source.addEventListener('error',fallback,options);
      let elapsed=0,sample;
      glass.beforeRender=(_,dt)=>{
        elapsed+=dt;
        if (elapsed<.08) return;
        const w=source.videoWidth??source.naturalWidth??source.width;
        const h=source.videoHeight??source.naturalHeight??source.height;
        if (!w || !h || source.readyState<2 || !glass.width || !glass.height) return;
        const scale=Math.max(glass.width/w,glass.height/h);
        for (const item of surfaces) {
          if (!item.contrast) continue;
          const s=item.shape;
          if (!s.w || !s.h) continue;
          sample??=createLumaSampler();
          try {
            const y=sample(source,w/2+(s.x-glass.width/2)/scale,h/2+(s.y-glass.height/2)/scale,s.w/scale,s.h/scale);
            const light=stepContrast(item.contrast,y,elapsed,glass.motion.matches)>.5;
            s.element.classList.toggle('lg-light',light);
            s.element.classList.toggle('lg-dark',!light);
          } catch {
            fallback();
            return;
          }
        }
        elapsed=0;
      };
    } catch {
      fallback();
    }
  }
  return {surface:(el,options)=>surface(el,options,surfaces,()=>glass),get renderer(){return glass;},destroy(){
    listeners.abort();
    for (const item of surfaces) item.destroy();
    glass?.destroy();
    canvas.remove();
    host.classList.remove('lg-relative');
  }};
}

function surface(el,options={},surfaces,getGlass=()=>null) {
    const glass=getGlass();
    position(el);
    el.classList.add('lg-surface');
    const interactive=el.matches('button,a');
    if (interactive) el.classList.add('lg-press');
    const blur=Number(el.dataset.glassBlur);
    const settings={interactive,group:el.dataset.glassGroup||null,mergeRadius:0,
      blur:Number.isFinite(blur) && blur>=0?blur:.6,...options};
    let css,stopReflections;
    const item={
      contrast:el.hasAttribute('data-glass-contrast')?createContrast():null,
      useCSS(){
        el.classList.remove('lg-light','lg-dark');
        css??=bindCSSGlass(el,settings);
      },
      sync(material) {
        if (!item.shape || !getGlass()) return;
        Object.assign(item.shape,material);
        glass.syncShape(item.shape);
      },
      destroy(){
        stopReflections?.();
        surfaces?.delete(item);
        css?.destroy();
        if (item.shape) getGlass()?.removeShape(item.shape);
        el.classList.remove('lg-surface','lg-press','lg-relative','lg-light','lg-dark');
      }
    };
    if (glass && glass.shapes.length<16) item.shape=glass.bindElement(el,settings);
    else item.useCSS();
    if (!item.shape) item.contrast=null;
    stopReflections=reflect(el);
    surfaces?.add(item);
    return item;
}

function mountControl(el) {
  const kind=el.dataset.glass;
  const scene=instances.get(el.closest('[data-glass-scene]'));
  const bind=scene?.surface??surface;
  if (kind==='menu') return bindMenu(el);
  if (kind==='toolbar') return bindExpansion(el,bind);
  if (kind==='tabs') {
    const bg=document.getElementById(el.dataset.glassBackdrop||'');
    return bindNavigation(el,{background:bg});
  }
  if (kind==='switch') {
    if (!el.matches('button[role=switch][aria-checked]')) throw new TypeError('Expected a switch button with aria-checked.');
    return bindSwitch(el,{onChange:value=>changed(el,value)});
  }
  if (kind==='slider' || kind==='spectrum') {
    const input=el.querySelector(':scope > input[type=range]');
    if (!input) throw new TypeError('Wrap a range input inside the glass slider.');
    const dispose=bindSlider(input,{view:kind==='slider'?'compact':'spectrum'});
    el.classList.add('glass-range');
    return ()=>{dispose();el.classList.remove('glass-range');};
  }
  const item=bind(el);
  return ()=>item.destroy();
}

function find(root,selector) {
  const nodes=[...root.querySelectorAll(selector)];
  if (root.matches?.(selector)) nodes.unshift(root);
  return nodes;
}

export function mount(root=document) {
  for (const host of find(root,'[data-glass-scene]')) {
    if (!instances.has(host)) instances.set(host,makeScene(host));
  }
  for (const el of find(root,'[data-glass]')) {
    if (instances.has(el)) continue;
    try {
      const dispose=mountControl(el);
      el.classList.add('lg-ready');
      const stop=el.hasAttribute('data-glass-minimize')?bindMinimize(el):null;
      instances.set(el,{destroy(){
        stop?.();
        dispose();
        el.classList.remove('lg-ready');
      }});
    } catch (error) {
      console.warn('Opalwake: skipped a control.',error,el);
    }
  }
  return ()=>destroy(root);
}

export function renderer(host) {
  return instances.get(host)?.renderer??null;
}

export function destroy(root=document) {
  for (const el of find(root,'[data-glass],[data-glass-scene]').reverse()) {
    instances.get(el)?.destroy();
    instances.delete(el);
  }
}

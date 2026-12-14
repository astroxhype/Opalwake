import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

const cdp=process.env.CDP_URL || 'http://localhost:29229';
const url=process.env.STARTER_URL || 'http://localhost:4173/index.html';
for (const mode of ['desktop','phone','reduced','fallback','offline']) {
  const tab=await fetch(cdp+'/json/new?about:blank',{method:'PUT'}).then(r=>r.json());
  const ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  const requests=new Map(),errors=[];
  let id=0;
  ws.onmessage=e=>{
    const msg=JSON.parse(e.data);
    if (msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails);
    const request=requests.get(msg.id);
    if (!request) return;
    requests.delete(msg.id);
    if (msg.error) request.reject(msg.error);
    else request.resolve(msg.result);
  };
  function send(method,params={}) {
    return new Promise((resolve,reject)=>{
      requests.set(++id,{resolve,reject});
      ws.send(JSON.stringify({id,method,params}));
    });
  }
  async function run(expression) {
    const answer=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    assert(!answer.exceptionDetails,answer.exceptionDetails?.exception?.description);
    return answer.result.value;
  }
  const frames=n=>run(`new Promise(resolve=>{
    let count=${n};
    function next(){if (--count) requestAnimationFrame(next);else resolve(true)}
    requestAnimationFrame(next)
  })`);
  async function checkPull(selector,name) {
    const geometry=`(()=>{
      const button=document.querySelector('${selector}');
      const scene=button.closest('[data-glass-scene]');
      const glass=scene && Opalwake.renderer(scene);
      glass?.syncLayout();
      const shape=glass?.shapes.find(s=>s.element===button);
      const box=el=>{const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width,r.height]};
      return {label:box(button.querySelector('span:not([aria-hidden])')),button:box(button),
        rim:shape?[glass.left+shape.px+shape.press.state.x,glass.top+shape.py+shape.press.state.y]
          :box(button.querySelector('.opalwake-css-layer')).slice(0,2)};
    })()`;
    const start=await run(geometry);
    const [x,y]=start.button;
    const pointer=(type,dx,dy)=>send('Input.dispatchMouseEvent',{
      type,x:x+dx,y:y+dy,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1
    });
    await pointer('mousePressed',0,0);
    await pointer('mouseMoved',-58,28);
    await frames(10);
    const held=await run(geometry);
    if (process.env.SHOTS) {
      const {data}=await send('Page.captureScreenshot',{format:'png'});
      await writeFile(`${process.env.SHOTS}/${name}-${mode}.png`,Buffer.from(data,'base64'));
    }
    await pointer('mouseReleased',-58,28);
    if (mode==='reduced') assert.deepEqual(held,start);
    else {
      assert(held.label[0]<start.label[0]-4 && held.label[1]>start.label[1]+2,JSON.stringify({start,held}));
      assert(held.label[2]>start.label[2]*1.05);
      for (const i of [0,1]) {
        assert(Math.abs(held.label[i]-start.label[i]-(held.rim[i]-start.rim[i]))<.6,JSON.stringify(held));
      }
    }
    for(let i=0;i<20 && await run(`document.querySelector('${selector}').getAnimations().length`);i++) await frames(5);
    assert.deepEqual(await run(geometry),start);
  }
  try {
    const mobile=mode!=='desktop',flat=mode==='fallback';
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride',{width:mobile?390:1366,height:mobile?844:950,deviceScaleFactor:1,mobile});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:mode==='reduced'?'reduce':'no-preference'}]});
    if (flat) await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...options){
        return type==='webgl2'?null:original.call(this,type,...options);
      }`});
    const loaded=new Promise(resolve=>ws.addEventListener('message',e=>{
      if (JSON.parse(e.data).method==='Page.loadEventFired') resolve();
    }));
    await send('Page.navigate',{url:mode==='offline'?new URL('./dist/index.html',import.meta.url).href:url});
    await loaded;
    await run(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(1))))`);
    const result=await run(`({
      ready:document.querySelectorAll('.lg-ready').length,
      reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
      overflow:document.documentElement.scrollWidth>innerWidth,
      mode:document.querySelector('#mode')?.textContent,
      contexts:[...document.querySelectorAll('canvas:not([data-glass-source]):not([hidden])')].map(c=>c.getContext('webgl2')?.getError()??'flat'),
      tabs:!!document.querySelector('.lg-optical'),
      shapes:window.Opalwake?.renderer(document.querySelector('.stage'))?.shapes.length??0
    })`);
    console.log(mode,result);
    if (process.env.SHOTS) {
      const {data}=await send('Page.captureScreenshot',{format:'png'});
      await writeFile(`${process.env.SHOTS}/kit-${mode}.png`,Buffer.from(data,'base64'));
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(result,{ready:7,reduced:mode==='reduced',overflow:false,mode:flat?'CSS fallback':'WebGL 2',
      contexts:flat?['flat','flat']:[0,0,0,0,0],tabs:!flat,shapes:flat?0:5});
    await checkPull('#actions button:last-child','edit');
    const output=await run(`(async()=>{
      const kit=window.Opalwake;
      kit.mount();
      if(document.querySelectorAll('.lg-selection').length!==1) return 'duplicate';
      const scene=document.querySelector('.stage');
      const extra=document.createElement('button');
      extra.dataset.glass='';
      scene.append(extra);
      const release=kit.mount(extra);
      if(kit.renderer(scene) && kit.renderer(scene).shapes.length!==6) return 'insert';
      release();
      extra.remove();
      if(kit.renderer(scene) && kit.renderer(scene).shapes.length!==5) return 'detach';
      scene.querySelector('.lg-output')?.dispatchEvent(new Event('webglcontextlost'));
      if(kit.renderer(scene) || scene.querySelectorAll('.opalwake-css-layer').length!==5) return 'lost context';
      kit.destroy();
      if(document.querySelector('.lg-ready,.lg-output,.lg-selection,.opalwake-css-layer,.glass-range,[role=switch] canvas')) return 'cleanup';
      const api=location.protocol==='file:' ? kit : await import('./opalwake.mjs');
      const dispose=api.mount();
      if(document.querySelectorAll('.lg-ready').length!==7) return 'remount';
      dispose();
      const panel=document.createElement('section');
      panel.setAttribute('data-glass','');
      document.body.append(panel);
      api.mount(panel);
      if(!panel.querySelector('.opalwake-css-layer')) return 'ordinary DOM';
      api.destroy(panel);
      return panel.childElementCount;
    })()`);
    assert.equal(output,0);
    const demo=mode==='offline'?new URL('./dist/reflections.html',import.meta.url):new URL('reflections.html',url);
    await send('Page.navigate',{url:demo.href});
    for (let i=0;i<50 && !await run(`!!document.querySelector('.opalwake-return')`).catch(()=>false);i++) await frames(2);
    await frames(3);
    await checkPull('.control','customize');
    await checkPull('.next','plus');
    const colors=await run(`(async()=>{
      const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
      const canvas=document.querySelector('.opalwake-return');
      const sample=(x=.72,y=1)=>Array.from(canvas.getContext('2d').getImageData(Math.floor(canvas.width*x),y,1,1).data);
      const warm=sample(.25),center=sample(.5,Math.floor(canvas.height/2));
      show(2);await tick();const lime=sample();
      show(3);await tick();const blue=sample(.4);
      show(4);await tick();const purple=sample(.38);
      document.querySelectorAll('[data-glass-cast]').forEach(c=>c.removeAttribute('data-glass-cast'));
      await tick();const off=sample();
      const scene=document.querySelector('#scene');
      scene.remove();await tick();
      const removed=!scene.querySelector('.opalwake-return');
      Opalwake.destroy(scene);
      return {warm,center,lime,blue,purple,off,removed};
    })()`);
    const {warm,center,lime,blue,purple,off,removed}=colors;
    assert(warm[0]>warm[2] && lime[1]>lime[2] && blue[2]>blue[0] && purple[2]>purple[1],JSON.stringify(colors));
    assert(removed && !center[3] && !off[3]);
    await send('Page.navigate',{url:new URL('menu.html',demo).href});
    for(let i=0;i<60 && !await run(`!!document.querySelector('.lg-menu-ink')`).catch(()=>false);i++) await frames(2);
    await run(`window.actions=[];document.addEventListener('glasschange',e=>actions.push(e.detail.value))`);
    const point=selector=>run(`(()=>{
      const r=document.querySelector('${selector}').getBoundingClientRect();
      return [r.left+r.width/2,r.top+r.height/2]
    })()`);
    const active=()=>run(`document.querySelector('[role=menu]:not([hidden]):not([inert])')?.id || ''`);
    const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const key=key=>send('Input.dispatchKeyEvent',{type:'keyDown',key});
    const trigger='[aria-controls=more]';
    const add='[aria-controls=add]';
    const adjust='[aria-controls=adjust]';
    const album='[value=album]';
    await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:1});
    async function press(phase,selector) {
      const [x,y]=typeof selector==='string'?await point(selector):selector;
      return mobile?send('Input.dispatchTouchEvent',{
        type:['touchStart','touchMove','touchEnd','touchCancel'][phase],touchPoints:phase>=2?[]:[{x,y}]
      }):send('Input.dispatchMouseEvent',{type:['mousePressed','mouseMoved','mouseReleased'][phase],
        x,y,button:'left',buttons:phase===2?0:1,clickCount:1});
    }
    async function tap(selector) {
      const xy=typeof selector==='string'?await point(selector):selector;
      await press(0,xy);await press(2,xy);
    }
    await tap(trigger);
    await frames(2);
    assert.equal(await active(),'more');
    if(mode==='reduced')assert.equal(await run(`document.querySelector('#more').getBoundingClientRect().width`),250);
    await key('Escape');
    await frames(3);
    await run(`document.querySelector('${trigger}').focus()`);
    await key('ArrowDown');
    await key('End');await key('ArrowUp');await key('ArrowRight');
    assert.equal(await active(),'adjust');
    assert.equal(await run(`document.activeElement.hasAttribute('data-glass-back')`),true);
    await key('ArrowLeft');
    assert.equal(await active(),'more');
    await tap([6,6]);
    assert.equal(await active(),'');
    await pause(650);
    await press(0,trigger);await pause(740);
    assert.equal(await active(),'more');
    assert.equal(await run(`document.querySelectorAll('.lg-refractive').length`),flat?0:1);
    await press(1,adjust);await pause(60);await press(1,add);
    await pause(800);
    assert.equal(await active(),'add');
    assert(await run(`document.querySelector('#more').inert && document.querySelector('#more').hasAttribute('data-covered')`));
    assert(await run(`document.documentElement.scrollWidth<=innerWidth`));
    await press(1,album);await frames(3);
    assert.equal(await run(`document.querySelector('#add .lg-menu-light').style.opacity`),'1');
    await press(2,album);
    await frames(3);
    assert.equal(await active(),'');
    assert.deepEqual(await run('actions'),['album']);
    if (mode==='phone') {
      await pause(600);
      await press(0,trigger);await pause(700);await press(1,add);await pause(800);
      await press(1,album);await press(1,'#add [data-glass-back]');await pause(750);
      assert.equal(await active(),'more');
      await press(1,adjust);await pause(800);
      assert.equal(await active(),'adjust');
      await press(3,[0,0]);await frames(3);
      assert.deepEqual(await run('actions'),['album']);
    }
    assert.deepEqual(await run(`Array.from(document.querySelectorAll('.lg-menu-lens'),c=>c.getContext('webgl2').getError()).filter(Boolean)`),[]);
    assert.equal(await run(`Opalwake.destroy();!!document.querySelector('.lg-menu-lens,.lg-menu-ink')`),false);
    assert.deepEqual(errors,[]);
  } finally {
    ws.close();
    await fetch(cdp+'/json/close/'+tab.id);
  }
}

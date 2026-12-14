import { makeProgram } from './renderer.js';
import { menuFragment } from './menu-shader.js';

// Decode local vector icons once, before the first press.
export function menuIcons(host) {
  const images=new Map();
  for (const icon of host.querySelectorAll('button svg')) {
    const svg=icon.cloneNode(true),style=getComputedStyle(icon);
    for (const use of svg.querySelectorAll('use')) {
      const id=use.getAttribute('href');
      const group=id?.startsWith('#') && document.getElementById(id.slice(1));
      if (group) use.replaceWith(group.cloneNode(true));
    }
    for (const key of ['stroke','stroke-width','stroke-linecap','stroke-linejoin','fill','color']) {
      svg.setAttribute(key,style.getPropertyValue(key));
    }
    svg.setAttribute('width','96');
    svg.setAttribute('height','96');
    const image=new Image();
    image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
    images.set(icon,image);
  }
  return images;
}

function tile(w,h,scale) {
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(w*scale);
  canvas.height=Math.ceil(h*scale);
  const ctx=canvas.getContext('2d');
  ctx.scale(scale,scale);
  return ctx;
}

// The live DOM remains the hit target. Only the travelling lens samples this copy.
function artwork(root,icons,scale) {
  const ctx=tile(root.offsetWidth,root.offsetHeight,scale);
  const base=root.getBoundingClientRect();
  const x=root.offsetWidth/base.width,y=root.offsetHeight/base.height;
  const range=document.createRange();
  function draw(el) {
    const style=getComputedStyle(el),r=el.getBoundingClientRect();
    const left=(r.left-base.left)*x,top=(r.top-base.top)*y;
    const w=r.width*x,h=r.height*y;
    if (style.display==='none' || el.classList.contains('lg-menu-light')) return;
    if (icons.has(el)) {
      const image=icons.get(el);
      if (image.naturalWidth) ctx.drawImage(image,left,top,w,h);
      return;
    }
    if (el.tagName==='HR') {
      ctx.fillStyle=style.backgroundColor;
      ctx.fillRect(left,top,w,h);
      return;
    }
    if (el.matches('button[role=menuitem][aria-haspopup],button[data-glass-back]')) {
      ctx.save();
      ctx.translate(left+w-22,top+h/2);
      if (el.hasAttribute('data-glass-back')) ctx.rotate(Math.PI/2);
      ctx.strokeStyle=style.color;
      ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(-2,-5);ctx.lineTo(3,0);ctx.lineTo(-2,5);ctx.stroke();
      ctx.restore();
    }
    for (const node of el.childNodes) {
      if (node.nodeType===1) draw(node);
      else if (node.nodeType===3 && node.data.trim()) {
        range.selectNodeContents(node);
        const line=range.getBoundingClientRect();
        ctx.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        ctx.letterSpacing=style.letterSpacing;
        ctx.fillStyle=style.color;
        ctx.textBaseline='middle';
        ctx.fillText(node.data.trim(),(line.left-base.left)*x,(line.top+line.height/2-base.top)*y);
      }
    }
  }
  draw(root);
  return ctx.canvas;
}

export function createMenuLens(host,trigger,icons,signal) {
  const canvas=document.createElement('canvas');
  canvas.className='lg-menu-lens';
  canvas.setAttribute('aria-hidden','true');
  const gl=canvas.getContext('webgl2',{antialias:false,depth:false,stencil:false,alpha:true});
  if (!gl) return null;
  const program=makeProgram(gl,menuFragment);
  gl.useProgram(program);
  const u={};
  for (const key of ['size','sheet','resolution','box','anchor','motion','face','branch']) {
    u[key]=gl.getUniformLocation(program,key);
  }
  const textures=['paper','scene','symbol'].map((name,i)=>{
    const texture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(gl.getUniformLocation(program,name),i);
    return texture;
  });
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  function upload(i,source) {
    gl.activeTexture(gl.TEXTURE0+i);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  function warm() {
    // A real draw also primes drivers that defer compilation until first use.
    gl.viewport(0,0,1,1);
    const pixel=tile(1,1,1).canvas;
    for (let i=0;i<textures.length;i++) upload(i,pixel);
    gl.uniform2f(u.size,1,1);
    gl.uniform2f(u.resolution,1,1);
    gl.uniform2f(u.sheet,1,1);
    gl.uniform4f(u.box,.5,.5,.5,.5);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.flush();
  }
  let left,top,w,h,scale,panel,sourced,dirty,cache;
  function invalidate() {cache=null}
  function refresh() {
    if (!panel || panel.el.hidden) return;
    dirty=true;
    const source=host.dataset.glassMenuSource && document.getElementById(host.dataset.glassMenuSource);
    sourced=!!source;
    const ctx=tile(w,h,scale);
    if (source?.matches('canvas,img,video')) {
      const r=source.getBoundingClientRect(),base=host.getBoundingClientRect();
      if (r.width && r.height) {
        try {
          ctx.drawImage(source,r.left-base.left-left,r.top-base.top-top,r.width,r.height);
          upload(1,ctx.canvas);
          return;
        } catch {
          ctx.canvas.width=ctx.canvas.width;
        }
      }
    }
    upload(1,ctx.canvas);
  }
  function prepare(s) {
    panel=s;
    const {el,to,from}=s;
    left=Math.floor(Math.min(from.x,to.x)-28);
    top=Math.floor(Math.min(from.y,to.y)-28);
    w=Math.ceil(Math.min(Math.max(from.x+from.w,to.x+to.w)+28,document.documentElement.clientWidth-host.getBoundingClientRect().left)-left);
    h=Math.ceil(Math.max(from.y+from.h,to.y+to.h)-top+28+to.h*.12);
    scale=Math.min(2,devicePixelRatio||1);
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if (canvas.width!==width) canvas.width=width;
    if (canvas.height!==height) canvas.height=height;
    Object.assign(canvas.style,{left:left+'px',top:top+'px',width:w+'px',height:h+'px',zIndex:el.style.zIndex});
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.uniform2f(u.size,w,h);
    gl.uniform2f(u.resolution,canvas.width,canvas.height);
    gl.uniform2f(u.sheet,to.w,to.h);
    gl.uniform1f(u.branch,+s.branch);
    const key=host.hasAttribute('data-glass-menu-preload')
      ?JSON.stringify([el.id,el.textContent,trigger.textContent,from,to,left,top,width,height]):null;
    dirty=true;
    if (!key || cache!==key) {
      const transform=el.style.transform,ink=s.ink.style.transform;
      invalidate();
      try {
        el.style.transform=s.ink.style.transform='none';
        upload(0,artwork(el,icons,scale));
        upload(2,artwork(trigger,icons,scale));
      } finally {
        el.style.transform=transform;
        s.ink.style.transform=ink;
      }
      refresh();
      cache=key;
    }
    if (el.previousSibling!==canvas) el.before(canvas);
    canvas.hidden=false;
    el.classList.add('lg-refractive');
  }
  function draw(s,pose,live) {
    if (!dirty && s.p===1 && !s.x && !s.y) return;
    dirty=s.p!==1 || !!s.x || !!s.y;
    const {x,y,sx,sy,radius,skew=0,bend=0,mark=0,bud=0,bx=0,by=0}=pose;
    const rx=sx*s.to.w/2,ry=sy*s.to.h/2;
    gl.uniform4f(u.box,x+rx-left+s.x,y+ry-top+s.y,rx,ry);
    gl.uniform4f(u.anchor,bx-left,by-top,bud,s.opening?mark:0);
    gl.uniform4f(u.face,radius,s.from.w,s.from.h,sourced ? .995 : .83);
    gl.uniform4f(u.motion,skew,bend,live?0:pose.ink,mark);
    // While the button is small, shade only its swept bounds plus shadow.
    const crop=rx*ry<w*h*.07;
    if (crop) {
      const cx=x+rx+s.x,cy=y+ry+s.y;
      const pad=42+Math.abs(skew)*.2*Math.max(rx,ry)+mark*(1-mark)*1.44*ry;
      const x0=Math.min(cx-rx,bud?bx-bud:cx)-pad;
      const y0=Math.min(cy-ry,bud?by-bud:cy)-pad;
      const x1=Math.max(cx+rx,bud?bx+bud:cx)+pad;
      const y1=Math.max(cy+ry,bud?by+bud:cy)+pad;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor((x0-left)*scale),Math.floor((h+top-y1)*scale),
        Math.ceil((x1-x0)*scale)+1,Math.ceil((y1-y0)*scale)+1);
    }
    gl.drawArrays(gl.TRIANGLES,0,3);
    if (crop) gl.disable(gl.SCISSOR_TEST);
  }
  function hide() {
    canvas.hidden=true;
    panel?.el.classList.remove('lg-refractive');
    panel=null;
  }
  canvas.addEventListener('webglcontextlost',()=>{
    if (panel) {
      panel.ink.style.opacity='';
      panel.lens=null;
    }
    hide();
  },{signal});
  return {prepare,draw,refresh,invalidate,hide,warm,available:()=>!panel && !gl.isContextLost(),destroy(){
    hide();
    canvas.remove();
    textures.forEach(t=>gl.deleteTexture(t));
    gl.deleteProgram(program);
  }};
}

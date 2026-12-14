var Opalwake=(()=>{var Rt=Object.defineProperty;var Ce=Object.getOwnPropertyDescriptor;var _e=Object.getOwnPropertyNames;var Ie=Object.prototype.hasOwnProperty;var Xe=(t,e)=>{for(var n in e)Rt(t,n,{get:e[n],enumerable:!0})},qe=(t,e,n,i)=>{if(e&&typeof e=="object"||typeof e=="function")for(let o of _e(e))!Ie.call(t,o)&&o!==n&&Rt(t,o,{get:()=>e[o],enumerable:!(i=Ce(e,o))||i.enumerable});return t};var De=t=>qe(Rt({},"__esModule",{value:!0}),t);var pn={};Xe(pn,{OpalRenderer:()=>pt,bindCSSGlass:()=>Bt,bindMenu:()=>Ut,bindMinimize:()=>Kt,bindNavigation:()=>jt,bindPress:()=>dt,bindSlider:()=>Wt,bindSwitch:()=>Ot,bindTabBar:()=>Et,carryVelocity:()=>Be,createContrast:()=>_t,createLumaSampler:()=>Xt,createScrollBar:()=>zt,destroy:()=>Le,mount:()=>At,renderer:()=>dn,scrollByPixels:()=>Lt,spreadLight:()=>qt,stepBar:()=>Ct,stepContrast:()=>It,toolbarFPS:()=>mt,toolbarLast:()=>ft,toolbarPose:()=>kt});var R=(t,e,n)=>Math.min(n,Math.max(e,t));function st(t,e,n,i,o){let r=Math.abs(t)-n/2+o,a=Math.abs(e)-i/2+o;return Math.hypot(Math.max(r,0),Math.max(a,0))+Math.min(Math.max(r,a),0)-o}function te(t){return t*.63}function ee(t){let e=1-R(t,0,1),n=e*e*e,i=R((e-.34)/.32,0,1);return n*i*i*(3-2*i)/Math.pow(Math.max(1-n*e,.095),.75)}function Pt(t){return 1+R(t,-.18,.42)}function ne(t,e){return 1-1/(1+(t-1)*e)}function B(t,e,n,i,o,r,a){let l=t[e]-i,h=t[n],s=r/2,u=o-s*s,d=Math.sqrt(Math.abs(u)),m=Math.exp(-s*a),p,v;if(d<1e-5)p=m,v=m*a;else if(u>0)p=m*Math.cos(d*a),v=m*Math.sin(d*a)/d;else{let g=Math.exp((-s+d)*a),x=Math.exp((-s-d)*a);p=(g+x)/2,v=(g-x)/(2*d)}t[e]=i+l*p+(h+s*l)*v,t[n]=h*p-(s*h+o*l)*v}var ie=`#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`,oe=`#version 300 es
precision highp float;
out vec4 color;
uniform highp sampler2D scene, controls;
uniform bool hasControls;
uniform vec4 finishes[16];
uniform vec4 fusion[16];
uniform vec4 strains[16];
uniform vec4 contacts[16];
uniform vec4 reflections[16];
uniform vec2 size, pixelScale, sourceSize, drift;
uniform vec3 light;
uniform int count;
uniform vec4 rects[16], poses[16], materials[16], tints[16], bounds[16], touches[16];
uniform float lensPulls[16];

vec2 sceneUV(vec2 p) {
  float cover = max(size.x / sourceSize.x, size.y / sourceSize.y);
  return (p - size * 0.5) / (sourceSize * cover) * (1.0 - 2.0 * abs(drift)) + 0.5 + drift;
}

vec3 sampleScene(vec2 p, float lod) {
  return textureLod(scene, sceneUV(p), lod).rgb;
}

vec3 field(vec2 p, int i) {
  vec4 box = rects[i], pose = poses[i];
  mat2 rot = mat2(pose.x, pose.y, -pose.y, pose.x);
  vec4 strain = strains[i];
  if (strain.w > 0.0) rot = mat2(strain.x, strain.y, strain.y, strain.z) * rot;
  vec2 local = (p - box.xy) * rot;
  if (finishes[i].w < 0.0) {
    vec2 unit = local / box.zw;
    vec2 gradient = unit / box.zw;
    float len = length(gradient);
    if (len < 0.00001) return vec3(-min(box.z, box.w), 0, 0);
    float radius = length(unit);
    return vec3((radius - 1.0) * radius / len, normalize(rot * gradient));
  }
  vec2 q = abs(local) - box.zw + pose.z;
  // Ease the shoulder of a capsule into its long sides without a curvature break.
  float shoulder = min(pose.z, box.z - pose.z) * 0.86 * finishes[i].w;
  float tangent = 1.0;
  if (shoulder > 0.0 && abs(q.x) < shoulder) {
    tangent = 0.5 + 0.5 * q.x / shoulder;
    q.x = shoulder * tangent * tangent;
  }
  vec2 outside = max(q, 0.0);
  float len = length(outside);
  vec2 normal = len > 0.0001 ? outside / len :
    (q.x > q.y ? vec2(1, 0) : vec2(0, 1));
  normal.x *= tangent;
  vec2 world = rot * (normal * mix(vec2(-1), vec2(1), step(vec2(0), local)));
  if (strain.w > 0.0) world *= length(normal) / max(length(world), 0.0001);
  return vec3(len + min(max(q.x, q.y), 0.0) - pose.z, world);
}

vec2 bend(vec3 n, float ior, float thickness) {
  vec3 ray = refract(vec3(0, 0, -1), n, 1.0 / max(1.0, ior));
  return ray.xy * thickness / max(0.35, -ray.z);
}

struct Hit {
  vec3 field;
  vec4 material, tint, touch, finish, fusion;
  vec3 lens;
  float rimGain;
  vec4 reflection;
};
const vec3 luma = vec3(0.2126, 0.7152, 0.0722);

vec3 ink(vec3 under, vec2 p) {
  vec4 mark = textureLod(controls, p / size, 0.0);
  return under * (1.0 - mark.a) + mark.rgb;
}

vec2 lighting(vec2 p, vec4 box, float energy) {
  vec2 v = (p - box.xy) / box.w;
  vec2 pool = (p - box.xy) / (2.0 * box.zw) - vec2(-0.04, 0.34);
  v.x = (abs(v.x) - max(0.0, box.z / box.w - 1.0) * 1.08) * .74;
  v.y -= 1.2;
  float focus = smoothstep(1.3, 1.85, box.z / box.w);
  return vec2(exp(-dot(v,v) * 0.46),
    energy * focus * exp(-dot(pool * pool, vec2(3.1, 2.0))));
}

float occlusion(vec3 contour, vec4 finish, float pressure) {
  float d = contour.x;
  float height = finish.z;
  float regular = finish.x;
  float down = contour.z;
  float shade = max(4.0, height * mix(0.28, 0.22, regular));
  float offset = max(0.0, d - down * shade * 0.40);
  float shadow = exp(-1.55 * offset * offset / (shade * shade));
  float strength = mix(0.095, 0.11, regular) + 0.06 * pressure;
  if (finish.y > 0.0) strength = finish.y == 1.0 ? pressure * 0.13 : 0.15;
  return strength * shadow * (0.25 + 0.75 * smoothstep(-0.85, 0.95, down));
}

vec3 surface(Hit hit, vec2 p, vec3 base, float aa, float shadow, vec2 spill) {
  float d = hit.field.x;
  vec2 normal = hit.field.yz;
  vec4 opt = hit.material;
  float regular = hit.finish.x;
  float height = hit.finish.z;
  bool control = hit.finish.y > 0.0;
  bool tab = hit.finish.y == 1.0;
  float pressure = hit.touch.w;
  float gain = control ? pressure : 1.0;
  vec3 outside = base * (1.0 - shadow);
  bool polished = hit.fusion.w > 0.0;
  float energy = hit.fusion.z;
  vec2 uv = (p - hit.lens.xy) / vec2(max(hit.fusion.w, 1.0), height);
  if (polished) {
    float wide = smoothstep(2.5,3.3,hit.fusion.w/height);
    float opacity = mix(0.225, 0.136, smoothstep(0.3, 0.86, dot(base,luma)));
    outside = base * (1.0 - spill.x * opacity * (1.0+.72*wide));
    outside += 0.45 * spill.y;
    if (wide > 0.0 && pressure > 0.0) {
      vec2 pool = uv - vec2(0,.28);
      outside += .14 * wide * pressure * exp(-dot(pool*pool,vec2(14.,2.4)));
    }
    float lateral = pow(abs(normal.x), 4.0) * (1.0 - smoothstep(-0.5, 0.5, normal.x) * 0.7);
    aa += height * 0.064 * lateral * smoothstep(0.09, 0.43, energy);
  }
  if (d >= aa) return control ? ink(outside, p) : outside;

  float bevel = max(opt.w * 0.67, 1.0);
  float rim = 1.0 - clamp(-d / bevel, 0.0, 1.0);
  float rim3 = rim * rim * rim;
  float slope = rim3 * smoothstep(0.34, 0.66, rim) / pow(max(1.0 - rim3 * rim, 0.095), 0.75);
  vec3 n = normalize(vec3(normal * slope, 1));
  float texels = min(sourceSize.x / size.x, sourceSize.y / size.y);
  // Filter the compressed return image independently of the flat center.
  float lod = max(log2(1.0 + opt.x * texels), 2.2 * smoothstep(0.65, 0.99, rim));
  vec2 sampleAt = mix(p, hit.lens.xy, hit.lens.z);
  vec2 g = bend(n, opt.y, opt.w);
  vec3 glass;
  if (control) {
    // Keep the control artwork on the glass plane, not in the blurred scene.
    glass = ink(base, sampleAt + (tab ? vec2(0) : g * gain));
  } else {
    glass = sampleScene(sampleAt + g, lod);
    if (rim > 0.0 && opt.z > 0.001) {
      glass.r = sampleScene(sampleAt + bend(n, opt.y - opt.z, opt.w), lod).r;
      glass.b = sampleScene(sampleAt + bend(n, opt.y + opt.z, opt.w), lod).b;
    }
    if (regular > 0.0) {
      vec3 ambient = sampleScene(sampleAt + g, max(lod, 4.9));
      glass = mix(glass, ambient, 0.48 * regular);
      glass = mix(vec3(dot(glass, luma)), glass, 1.0 + 0.38 * regular);
      float lightMode = smoothstep(0.18, 0.56, dot(ambient, luma));
      vec3 neutral = mix(vec3(0.14), vec3(1), lightMode);
      glass = mix(glass, neutral, regular * (0.63 - 0.17 * rim3));
    }
  }
  glass = mix(glass, hit.tint.rgb, hit.tint.a * (control ? 1.0 - gain : 1.0));
  float direction = dot(normal, normalize(light.xy + vec2(0.0001)));
  float spec = pow(abs(direction), 12.0);
  float line = max(0.77, height * 0.010);
  float edge = 1.0 - smoothstep(line - aa, line + aa, -d);
  float inner = 3.35 * rim * (1.0 - rim) + 0.22 * (1.0 - rim);
  vec3 reflected = sampleScene(p + normal * height * 0.32, 5.0);
  float contrast = dot(reflected - glass, luma);
  float clarity = 1.0 - smoothstep(0.0, 1.0, opt.x * 0.5);
  float accent = 0.085 + spec * 0.72 + regular * 0.21 +
    (0.135 + 0.26 * clarity) * max(normal.y, 0.0) + 0.21 * pow(max(normal.y, 0.0), 6.0);
  if (polished) {
    float wide = smoothstep(2.5,3.3,hit.fusion.w/height);
    float bottom = pow(max(normal.y, 0.0), 4.0);
    float lightness = dot(glass, luma);
    float band = smoothstep(0.28, 1.0, rim);
    float fresnel = pow(abs(direction), 12.0);
    float haze = 0.035 + 0.34 * abs(uv.y) + 0.06 * smoothstep(0.0, 0.5, uv.y);
    glass = mix(glass, vec3(0.99, 1.0, 1.0), haze*(1.0-.46*wide));
    glass += 0.048 * smoothstep(0.48,0.84,lightness)*(1.0-wide);
    glass += (0.105 * bottom + 0.11 * fresnel) * band * band*(1.0-.55*wide);
    glass += (0.024 + 0.46 * fresnel + 0.02 * bottom) * edge;
    glass += 0.13 * (1.0 - smoothstep(0.1, 0.83, length(normal))) * pow(rim, 15.0);
    glass += energy * (0.30 + 0.29 * exp(-dot(uv * uv, vec2(5.0, 3.5))));
  } else {
    glass *= 1.0 - (0.044 - 0.032 * regular + 0.085 * float(control)) * inner * gain;
    glass += (0.03 * spec * rim + 0.009 * rim3) * gain;
    glass = mix(glass, vec3(1.0), gain * edge * hit.rimGain * clamp(accent + contrast * 0.17, 0.0, 0.94));
    glass *= 1.0 - gain * edge * clamp(-normal.y - 2.8 * spec, 0.0, 1.0) * (0.11 + 0.23 * clarity - regular * 0.09);
  }
  if (pressure > 0.002) {
    float r = length(p - hit.touch.xy) * hit.touch.z;
    float glow = exp(-r * r) * pressure;
    float broad = polished ? smoothstep(2.5,3.3,hit.fusion.w/height) : 0.;
    glow *= 1.0 - broad * .68;
    float lift = polished ? mix(0.46, 0.14, smoothstep(1.1, 2.0, hit.fusion.w / height)) : 0.0;
    glass = mix(glass, vec3(1), glow * (control ? 0.075 : 0.28 + lift));
    if (polished) glass += glow * vec3(.078,.086,.092);
    if (broad > 0.) {
      vec2 center = vec2((hit.touch.x-hit.lens.x)/hit.fusion.w*.36-.07,.24);
      vec2 offset = uv-center;
      float pool = exp(-dot(offset*offset,vec2(14.,1.85)));
      glass += broad * pressure * pool * smoothstep(.25,1.,1./(hit.touch.z*height)) * vec3(.27,.28,.30);
    }
  }
  if (hit.reflection.w > .002) {
    vec2 v = (p - hit.reflection.xy) * hit.reflection.z;
    glass = mix(glass,vec3(1),hit.reflection.w * exp(-dot(v,v)));
  }
  return mix(control ? ink(outside, p) : outside, glass, 1.0 - smoothstep(-aa, aa, d));
}

// At the midpoint a smooth union spans a gap of up to half its radius.
// Only opposing rims moving toward one another can grow a neck.
float contactRadius(vec3 a, vec3 b, vec3 fieldA, vec3 fieldB) {
  float diameter = min(a.z, b.z);
  if (diameter <= 0.0) return 0.0;
  vec2 facing = (fieldA.yz - fieldB.yz) * 0.5;
  float approach = dot(a.xy - b.xy, facing);
  float taper = smoothstep(0.36, 1.0, dot(facing, facing));
  float proximity = 1.0 - smoothstep(0.19, 0.36, (fieldA.x + fieldB.x) / diameter);
  return 0.36 * diameter * smoothstep(0.02, 0.62, approach) * taper * proximity;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x * pixelScale.x, size.y - gl_FragCoord.y * pixelScale.y);
  vec3 base = sampleScene(p, 0.0);
  float aa = max(pixelScale.x, pixelScale.y) * 0.74;
  Hit back, front;
  float backShadow = 0.0, frontShadow = 0.0;
  vec2 spill = vec2(0);
  back.field.x = front.field.x = 10000.0;
  for (int i = 0; i < count;) {
    vec4 area = bounds[i];
    int end = int(poses[i].w);
    if (any(lessThan(p, area.xy)) || any(greaterThan(p, area.zw))) {
      i = end;
      continue;
    }
    Hit h = Hit(field(p, i), materials[i], tints[i], touches[i], finishes[i], fusion[i], vec3(rects[i].xy, lensPulls[i]), contacts[i].w, reflections[i]);
    vec3 contact = contacts[i].xyz;
    // Keep each cast shadow intact beyond the narrow blend region.
    bool separateShadows = end > i+1 && contact.z > 0.0 && h.finish.y == 0.0 && h.fusion.w == 0.0;
    if (separateShadows) backShadow = max(backShadow, occlusion(h.field, h.finish, h.touch.w));
    if (fusion[i].w > 0.0) spill = max(spill, lighting(p, rects[i], fusion[i].z));
    for (++i; i < end; ++i) {
      vec3 next = field(p, i);
      if (separateShadows) backShadow = max(backShadow, occlusion(next, finishes[i], touches[i].w));
      if (fusion[i].w > 0.0) spill = max(spill, lighting(p, rects[i], fusion[i].z));
      float blend = fusion[i].x;
      // Narrow the join away from the axis so the neck stays round as
      // the two surfaces separate. Preserve the measured waist at y=neck.
      float neck = fusion[i].y;
      if (neck >= 0.0) {
        float dy = abs(p.y - 0.5 * (rects[i].y + rects[i-1].y));
        float taper = 1.85 * (1.0 - smoothstep(0.0, finishes[i].z * .4, neck));
        blend += clamp(taper * (neck - dy), -0.72 * blend, 0.25 * blend);
      }
      blend = max(blend, contactRadius(contact, contacts[i].xyz, h.field, next));
      float k = clamp(0.5 + (next.x - h.field.x) / (2.0 * blend), 0.0, 1.0);
      contact = mix(contacts[i].xyz, contact, k);
      h.field = mix(next, h.field, k);
      h.field.x -= blend * k * (1.0 - k);
      h.finish = mix(finishes[i], h.finish, k);
      h.fusion = mix(fusion[i], h.fusion, k);
      h.material = mix(materials[i], h.material, k);
      h.tint = mix(tints[i], h.tint, k);
      h.touch = mix(touches[i], h.touch, k);
      h.reflection = mix(reflections[i], h.reflection, k);
      h.rimGain = mix(contacts[i].w, h.rimGain, k);
      h.lens = mix(vec3(rects[i].xy, lensPulls[i]), h.lens, k);
    }
    if (h.finish.y > 0.0) {
      frontShadow = max(frontShadow, occlusion(h.field,h.finish,h.touch.w));
      if (h.field.x < aa || h.field.x < front.field.x) front = h;
    } else {
      if (!separateShadows) backShadow = max(backShadow, occlusion(h.field,h.finish,h.touch.w));
      if (h.field.x < aa || h.field.x < back.field.x) back = h;
    }
  }
  if (back.field.x < 10000.0) base = surface(back, p, base, aa, backShadow, spill);
  if (front.field.x < 10000.0) base = surface(front, p, base, aa, frontShadow, spill);
  else if (hasControls) base = ink(base, p);
  color = vec4(base, 1);
}`;function re(){return{x:0,y:0,vx:0,vy:0,dx:0,dy:0,down:!1,moving:!1,a:1,b:0,d:1,size:0,pullX:0,pullY:0}}function Fe(t,e,n){let i=Math.hypot(t.dx,t.dy),o=Math.min(18,t.size*.24),r=t.down&&o?.33/Math.hypot(1,i*.33/o):0,a=r?r*t.dx:0,l=r?r*t.dy:0;if(!n){let d=t.down?1600:515,m=t.down?64:29;B(t,"x","vx",a,d,m,e),B(t,"y","vy",l,d,m,e)}t.moving=!n&&Math.hypot(t.x-a,t.y-l,t.vx/30,t.vy/30)>.005,t.moving||(t.x=n?0:a,t.y=n?0:l,t.vx=t.vy=0);let h=Math.hypot(t.x,t.y);t.pullX=t.x/(o||1),t.pullY=t.y/(o||1);let s=1+.078*R(h/(o||1),0,1),u=(s-1/s)/(h*h||1);t.a=1/s+t.x*t.x*u,t.b=t.x*t.y*u,t.d=1/s+t.y*t.y*u}function Ue(t){let e,n;return{render({x:i,y:o,a:r,b:a,d:l},h=0){if(!i&&!o&&Math.abs(h)<1e-4){e?.cancel(),e=n=null;return}let s=`matrix(${r},${a},${a},${l},${i},${o}) scale(${1+h})`;if(s===n)return;n=s;let u=[{transform:s},{transform:s}];e?e.effect.setKeyframes(u):(e=t.animate(u,{duration:1,fill:"both",composite:"add"}),e.pause())},measure(){if(!e)return t.getBoundingClientRect();e.effect.target=null;try{return t.getBoundingClientRect()}finally{e.effect.target=t}}}}function dt(t,{glass:e,shape:n,change:i}={}){let o=re(),r=i||n?.control?null:Ue(t),a={swell:0,velocity:0},l=new AbortController,h=matchMedia("(prefers-reduced-motion: reduce)"),s=null,u,d,m,p=!1,v,g,x=(f,D,T,P=!1)=>f.addEventListener(D,T,{signal:l.signal,capture:P}),y=f=>{if(o.moving&&(Fe(o,f,h.matches),i?.(o),!e&&r)){let D=o.down&&!h.matches?.09:0;B(a,"swell","velocity",D,620,33,f),h.matches||Math.abs(a.swell-D)+Math.abs(a.velocity)/30<1e-4?(a.swell=D,a.velocity=0):o.moving=!0,r.render(o,a.swell)}},E=f=>{v=0,y(g?Math.min(.05,(f-g)/1e3):1/60),g=f,o.moving&&(v=requestAnimationFrame(E))};function k(){o.moving=!0,!e&&!v&&(g=0,v=requestAnimationFrame(E))}function C(f){if(f.pointerId!==s)return;let D=f.clientX-u,T=n?.control?n.x-m:0;o.dx=D-R(T,Math.min(D,0),Math.max(D,0)),o.dy=f.clientY-d,p||=Math.hypot(D,o.dy)>10,e&&(n.tx=f.clientX-e.left-n.x,n.ty=f.clientY-e.top-n.y),k()}function _(f){s===null||f.pointerId!=null&&f.pointerId!==s||(f.type==="pointerup"?C(f):p=!0,s=null,o.down=!1,e?.setPressed(n,!1),k())}x(t,"pointerdown",f=>{t.disabled||s!==null||f.button!==0||!f.isPrimary||(s=f.pointerId,p=!1,u=f.clientX,d=f.clientY,o.down=!0,o.dx=o.dy=0,o.size=n?.control?Math.min(n.w,n.h)*.55:Math.min(t.offsetWidth,t.offsetHeight),m=n?.control==="selection"?u-e.left:n?.x,n?.control||t.setPointerCapture(s),e?.setPressed(n,!0,u,d),k())});let F=n?.control?window:t;x(F,"pointermove",C);for(let f of["pointerup","pointercancel","lostpointercapture"])x(F,f,_);return x(window,"blur",_),x(h,"change",k),x(document,"visibilitychange",()=>{document.hidden&&_({})}),x(t,"click",f=>{p&&f.detail!==0&&(f.preventDefault(),f.stopImmediatePropagation())},!0),{state:o,step:y,motion:r,destroy(){l.abort(),cancelAnimationFrame(v),s!==null&&e?.setPressed(n,!1),Object.assign(o,re()),r?.render(o),i?.(o)}}}function Be(t,e,n){let i=Math.exp(-42*n);return{velocity:e+(t-e)*i,distance:e*n+(t-e)*(1-i)/42}}function zt(){return{value:0,velocity:0,target:0,travel:0}}function Lt(t,e,n){e*t.travel<0&&(t.travel=0),t.travel+=e,n||t.travel<=-8?t.target=0:t.travel>=24&&(t.target=1),(n||t.travel>=24||t.travel<=-8)&&(t.travel=0)}function Ct(t,e,n){return n||B(t,"value","velocity",t.target,450,32,e),(n||Math.abs(t.value-t.target)+Math.abs(t.velocity)<.001)&&(t.value=t.target,t.velocity=0),R(t.value,0,1.025)}function _t(){return{light:!1,pending:0,mix:0}}function It(t,e,n,i=!1){let o=t.light?e>.43:e<.23;t.pending=o?t.pending+n:0,t.pending>=(t.light?.065:.21)&&(t.light=!t.light,t.pending=0);let r=Number(t.light);return t.mix+=(r-t.mix)*(i?1:1-Math.exp(-n*15)),Math.abs(r-t.mix)<.001&&(t.mix=r),t.mix}function Xt(){let t=document.createElement("canvas");t.width=t.height=7;let e=t.getContext("2d",{willReadFrequently:!0});return e.imageSmoothingQuality="high",(n,i,o,r,a)=>{e.drawImage(n,i-r/2,o-a/2,r,a,0,0,7,7);let l=e.getImageData(0,0,7,7).data,h=0;for(let s=0;s<l.length;s+=4)h+=.2126*l[s]+.7152*l[s+1]+.0722*l[s+2];return h/12495}}function qt({rects:t,touches:e,reflections:n,strains:i},o,r){n.fill(0,o*4,r*4);for(let a=o*4;a<r*4;a+=4){let l=e[a+3];if(l<.002)continue;let h=1/e[a+2];for(let s=o*4;s<r*4;s+=4){if(a===s)continue;let u=Math.abs(t[a]-t[s]),d=Math.abs(t[a+1]-t[s+1]),m=Math.min(t[a+2],t[a+3])+Math.min(t[s+2],t[s+3]),p=Math.hypot(Math.max(0,u-t[a+2]*i[a+2]-t[s+2]*i[s+2]+m),Math.max(0,d-t[a+3]*i[a]-t[s+3]*i[s]+m))-m,v=.49*l*R(1-p/(m*.21),0,1);v<=n[s+3]||(n[s]=e[a],n[s+1]=e[a+1],n[s+2]=1/(h*1.28),n[s+3]=v)}}}function ae(t,e,n){let i=t.createShader(e);if(t.shaderSource(i,n),t.compileShader(i),!t.getShaderParameter(i,t.COMPILE_STATUS)){let o=t.getShaderInfoLog(i);throw t.deleteShader(i),new Error(o)}return i}function at(t,e=oe){let n=ae(t,t.VERTEX_SHADER,ie),i=ae(t,t.FRAGMENT_SHADER,e),o=t.createProgram();if(t.attachShader(o,n),t.attachShader(o,i),t.linkProgram(o),t.deleteShader(n),t.deleteShader(i),!t.getProgramParameter(o,t.LINK_STATUS))throw new Error(t.getProgramInfoLog(o));return o}var pt=class{constructor(e,{background:n,overlay:i=null,animateBackground:o=!1,pointerTarget:r=e}={}){if(!n)throw new TypeError("OpalRenderer requires an image, video or canvas background.");let a=e.getContext("webgl2",{alpha:!1,antialias:!1,depth:!1,stencil:!1});if(!a)throw new Error("OpalRenderer requires WebGL 2.");this.gl=a,this.canvas=e,this.pointerTarget=r,this.background=n,this.animateBackground=o,this.program=at(a),this.texture=a.createTexture(),this.overlay=i,this.overlayTexture=a.createTexture(),this.overlayDirty=!!i,this.shapes=[],this.groups=[],this.listeners=new AbortController,this.motion=matchMedia("(prefers-reduced-motion: reduce)"),this.angle=-118,this.lightX=this.lightY=this.aimX=this.aimY=0,this.tilt=!1,this.dirty=!0,this.contextLost=!1,this.drag=null,this.clock=this.last=this.frame=0,this.data={},this.uniform={};for(let l of["rects","poses","materials","tints","bounds","touches","finishes","fusion","strains","contacts","reflections"])this.data[l]=new Float32Array(64),this.uniform[l]=a.getUniformLocation(this.program,l+"[0]");this.previous={};for(let l in this.data)this.previous[l]=this.data[l].slice();this.lensPulls=new Float32Array(16),this.previousPulls=this.lensPulls.slice(),this.uniform.lensPulls=a.getUniformLocation(this.program,"lensPulls[0]");for(let l of["size","pixelScale","sourceSize","light","drift","count","scene","controls","hasControls"])this.uniform[l]=a.getUniformLocation(this.program,l);a.useProgram(this.program),a.bindTexture(a.TEXTURE_2D,this.texture),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR_MIPMAP_LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MAG_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.uniform1i(this.uniform.scene,0),a.activeTexture(a.TEXTURE1),a.bindTexture(a.TEXTURE_2D,this.overlayTexture),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texImage2D(a.TEXTURE_2D,0,a.RGBA,1,1,0,a.RGBA,a.UNSIGNED_BYTE,null),a.uniform1i(this.uniform.controls,1),a.uniform1i(this.uniform.hasControls,!!i),a.activeTexture(a.TEXTURE0),this.resizeObserver=new ResizeObserver(()=>this.syncLayout()),this.resizeObserver.observe(e),this.listen(window,"resize",()=>this.syncLayout()),this.listen(window,"scroll",()=>this.syncLayout(),{capture:!0,passive:!0}),this.listen(window,"pointermove",l=>this.pointerMove(l),{passive:!0}),this.listen(r,"pointerdown",l=>this.pointerDown(l));for(let l of["pointerup","pointercancel","lostpointercapture"])this.listen(r,l,h=>{this.drag?.pointer===h.pointerId&&(this.setPressed(this.drag,!1),this.drag=null)});this.listen(e,"webglcontextlost",()=>{this.contextLost=!0,this.setVisibility()}),this.listen(document,"visibilitychange",()=>this.setVisibility()),this.listen(n,"load",()=>this.invalidateBackground()),this.tick=this.tick.bind(this),this.syncLayout(),this.setVisibility()}listen(e,n,i,o){e.addEventListener(n,i,{...o,signal:this.listeners.signal})}addShape({type:e="roundRect",x:n=0,y:i=0,w:o=100,h:r=e==="circle"?o:60,radius:a=24,group:l=null,blur:h=.6,refraction:s=1.48,dispersion:u=.003,regular:d=0,rim:m=1,control:p=null,axis:v=null,mergeRadius:g=32,neck:x=-1,polished:y=!1,energy:E=0,thickness:k=null,tint:C=[1,1,1,0],draggable:_=!1,morph:F=!1,pressScale:f=1.12,pressMagnification:D=1,stiffness:T=360,damping:P=28,deform:b=!0}={}){if(this.shapes.length>=16)throw new RangeError(`Maximum ${16} glass shapes.`);let A={type:e,x:n,y:i,w:o,h:r,radius:a,group:l,blur:h,refraction:s,dispersion:u,thickness:k,mergeRadius:g,neck:x,polished:y,energy:E,regular:d,rim:m,control:p,axis:v,tint:C,draggable:_,morph:F,pressScale:f,pressMagnification:D,stiffness:T,damping:P,deform:b,px:n,py:i,vx:0,vy:0,pw:o,ph:r,pr:a,vw:0,vh:0,vr:0,stretch:0,stretchV:0,swell:0,swellV:0,pressed:!1,pulse:0,angle:0,pointer:-1,tx:0,ty:0,glow:0,spread:0,enabled:!0};this.shapes.push(A);let z=l==null?null:this.groups.find(I=>I[0].group===l);return z||this.groups.push(z=[]),z.push(A),A}bindElement(e,n={}){let i=this.addShape({...n,draggable:!1});return i.element=e,i.autoRadius=n.radius==null&&i.type==="roundRect",this.resizeObserver.observe(e),this.syncShape(i),n.interactive!==!1&&this.bindPress(e,i),i}bindPress(e,n,i){n.press?.destroy(),n.press=dt(e,{glass:this,shape:n,change:i})}removeShape(e){let n=this.shapes.indexOf(e);if(n<0)return;e.press?.destroy(),this.drag===e&&(this.drag=null),this.shapes.splice(n,1),e.element&&!this.shapes.some(o=>o.element===e.element)&&this.resizeObserver.unobserve(e.element);let i=this.groups.find(o=>o.includes(e));i.splice(i.indexOf(e),1),i.length||this.groups.splice(this.groups.indexOf(i),1)}syncShape(e){let n=e.press?.motion?.measure()??e.element.getBoundingClientRect();if(e.w=n.width,e.h=n.height,e.x=e.px=n.left-this.left+n.width/2,e.y=e.py=n.top-this.top+n.height/2,e.autoRadius){let i=getComputedStyle(e.element).borderTopLeftRadius;e.radius=(parseFloat(i)||0)*(i.endsWith("%")?Math.min(e.w,e.h)/100:1)}}syncLayout(){let e=this.canvas.getBoundingClientRect();this.left=e.left,this.top=e.top,this.width=e.width,this.height=e.height;for(let n of this.shapes)n.element&&this.syncShape(n)}setPressed(e,n,i,o){e.pressed=n,n&&(e.tx=(i??e.px+this.left)-this.left-e.px,e.ty=(o??e.py+this.top)-this.top-e.py,e.spread=0,e.pulse=.085)}pointerDown(e){if(this.drag||e.button!==0)return;let n=e.clientX-this.left,i=e.clientY-this.top;for(let o=this.shapes.length-1;o>=0;o--){let r=this.shapes[o];if(!r.draggable||!r.enabled)continue;let a=n-r.px,l=i-r.py,h=Math.cos(r.angle),s=Math.sin(r.angle),u=Pt(r.stretch),d=1+r.swell,m=r.pw*d*u,p=r.ph*d/u;if(st(a*h+l*s,l*h-a*s,m,p,this.radius(r,m,p))>0)continue;this.drag=r,this.offsetX=a,this.offsetY=l;let v=this.pointerTarget.getBoundingClientRect();this.dragLeft=Math.max(0,v.left-this.left),this.dragTop=Math.max(0,v.top-this.top),this.dragRight=Math.min(this.width,v.right-this.left),this.dragBottom=Math.min(this.height,v.bottom-this.top),r.pointer=e.pointerId,this.setPressed(r,!0,e.clientX,e.clientY),this.pointerTarget.setPointerCapture(e.pointerId);break}}pointerMove(e){let n=e.clientX-this.left,i=e.clientY-this.top;if(e.pointerType==="mouse"&&this.followPointer!==!1&&(this.tilt=!1,this.aimX=R(2*n/this.width-1,-1,1)*.48,this.aimY=R(2*i/this.height-1,-1,1)*.48),this.drag?.pointer!==e.pointerId)return;let o=Math.min(this.drag.w,this.dragRight-this.dragLeft)/2,r=Math.min(this.drag.h,this.dragBottom-this.dragTop)/2;this.drag.x=R(n-this.offsetX,this.dragLeft+o,this.dragRight-o),this.drag.y=R(i-this.offsetY,this.dragTop+r,this.dragBottom-r)}async enableOrientation(){if(this.orientationEnabled)return!0;let e=window.DeviceOrientationEvent;return!e||typeof e.requestPermission=="function"&&await e.requestPermission()!=="granted"?!1:(this.listen(window,"deviceorientation",n=>{if(n.beta==null||n.gamma==null)return;let i=(window.screen.orientation?.angle??window.orientation??0)*Math.PI/180,o=R(n.gamma/45,-1,1)*.75,r=R((n.beta-30)/45,-1,1)*.75;this.aimX=o*Math.cos(i)+r*Math.sin(i),this.aimY=r*Math.cos(i)-o*Math.sin(i),this.tilt=!0}),this.orientationEnabled=!0,!0)}radius(e,n,i){let o=Math.min(n,i)/2;return e.type==="circle"||e.type==="capsule"?o:R(e.pr,0,o)}invalidateBackground(){this.dirty=!0}invalidateOverlay(){this.overlayDirty=!!this.overlay}uploadBackground(){let e=this.gl,n=this.background;this.uploaded=this.overlayDirty,this.overlayDirty&&(e.activeTexture(e.TEXTURE1),e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,this.overlay),e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),e.activeTexture(e.TEXTURE0),this.overlayDirty=!1);let i=n.videoWidth??n.naturalWidth??n.width,o=n.videoHeight??n.naturalHeight??n.height;if(!i||!o||n.readyState!=null&&n.readyState<2)return!1;let r=n.readyState!=null&&n.currentTime!==this.videoTime;return(this.dirty||r)&&(i===this.sourceW&&o===this.sourceH?e.texSubImage2D(e.TEXTURE_2D,0,0,0,e.RGBA,e.UNSIGNED_BYTE,n):(e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,n),this.sourceW=i,this.sourceH=o),e.generateMipmap(e.TEXTURE_2D),this.uploaded=!0,this.dirty=!1,this.videoTime=n.currentTime),!0}pack(e,n){let{rects:i,poses:o,materials:r,tints:a,bounds:l,touches:h,finishes:s,fusion:u,strains:d,contacts:m}=this.data,p=0;for(let v of this.groups){let g=p,x=0,y=1/0,E=1/0,k=-1/0,C=-1/0;for(let f of v){if(!f.enabled||f.w<=0||f.h<=0)continue;if(!f.element)if(n)f.px=f.x,f.py=f.y,f.vx=f.vy=0;else{let j=f.pressed&&(f.draggable||f.control),Q=j?2400:f.stiffness,J=j?80:f.damping;B(f,"px","vx",f.x,Q,J,e),B(f,"py","vy",f.y,Q,J,e)}!n&&f.morph&&!f.element?(B(f,"pw","vw",f.w,f.stiffness,f.damping,e),B(f,"ph","vh",f.h,f.stiffness,f.damping,e),B(f,"pr","vr",f.radius,f.stiffness,f.damping,e)):(f.pw=f.w,f.ph=f.h,f.pr=f.radius);let D=f.deform?Math.hypot(f.vx,f.vy):0;if(D>8&&f.axis!=="x"){let j=Math.atan2(f.vy,f.vx)-f.angle;j-=Math.round(j/Math.PI)*Math.PI,f.angle+=j*(1-Math.exp(-22*e))}B(f,"stretch","stretchV",n?0:Math.min(f.control?.16:.24,D/3900),360,26,e);let T=f.pressed||f.pulse>0;f.pulse=Math.max(0,f.pulse-e),B(f,"swell","swellV",!n&&T?f.pressScale-1:0,620,33,e),f.glow+=((T?1:0)-f.glow)*(1-Math.exp(-(T?36:16)*e)),f.spread=n?1:Math.min(1,f.spread+e*3.5);let P=Math.cos(f.angle),b=Math.sin(f.angle),A=Pt(f.stretch),z=1+f.swell,I=Math.max(1,f.pw)*z*A,X=Math.max(1,f.ph)*z/A,S=p*4,L=f.press?.state;f.press?.motion?.render(L,n?0:f.swell);let N=f.px+(L?.x??0),H=f.py+(L?.y??0);i[S]=N,i[S+1]=H,i[S+2]=I/2,i[S+3]=X/2,d[S]=L?.d??1,d[S+1]=-(L?.b??0),d[S+2]=L?.a??1,d[S+3]=L&&(L.x||L.y)?1:0,m[S]=L?.pullX??0,m[S+1]=L?.pullY??0,m[S+2]=L?Math.min(I,X):0,m[S+3]=f.rim,o[S]=P,o[S+1]=b,o[S+2]=this.radius(f,I,X),r[S]=f.blur,r[S+1]=f.refraction,r[S+2]=f.dispersion,r[S+3]=f.thickness??te(Math.min(I,X)),s[S]=f.regular,s[S+1]=f.control==="selection"?1:f.control==="thumb"?2:0,s[S+2]=Math.min(I,X),s[S+3]=f.type==="capsule"?1:f.type==="ellipse"?-1:0,u[S]=Math.max(.001,f.mergeRadius),u[S+1]=f.neck,u[S+2]=f.energy,u[S+3]=f.polished?I:0,x=Math.max(x,Math.min(I,X)*(f.polished?1.7:.64)),a.set(f.tint,S),h[S]=N+R(f.tx-(L?.x??0),-I*.48,I*.48),h[S+1]=H+R(f.ty-(L?.y??0),-X*.48,X*.48);let U=f.previewTouch;U&&(h[S]=U.x,h[S+1]=U.y),h[S+2]=1/(.19*Math.min(I,X)+(U?.spread??f.spread)*.66*Math.max(I,X)),h[S+3]=U?.glow??f.glow,this.lensPulls[p]=ne(f.pressMagnification,f.glow);let V=(Math.abs(P)*I+Math.abs(b)*X)/2,Z=(Math.abs(b)*I+Math.abs(P)*X)/2,K=L?V*L.a+Z*Math.abs(L.b):V,Y=L?Z*L.d+V*Math.abs(L.b):Z;y=Math.min(y,N-K),k=Math.max(k,N+K),E=Math.min(E,H-Y),C=Math.max(C,H+Y),p++}if(p===g)continue;qt(this.data,g,p);let _=g*4,F=Math.max(26,x)+8*(p-g-1);o[_+3]=p,l[_]=y-F,l[_+1]=E-F,l[_+2]=k+F,l[_+3]=C+F}return p}setVisibility(){cancelAnimationFrame(this.frame),this.last=0,!document.hidden&&!this.contextLost&&(this.frame=requestAnimationFrame(this.tick))}tick(e){this.frame=requestAnimationFrame(this.tick);let n=this.last?Math.min((e-this.last)/1e3,.05):1/60;this.last=e;for(let E of this.shapes)E.press?.step(n);this.beforeRender?.(e,n);let{width:i,height:o,gl:r,canvas:a,uniform:l}=this;if(!i||!o)return;try{if(!this.uploadBackground())return}catch(E){if(!this.onSourceError)throw E;this.onSourceError(E);return}let h=Math.min(devicePixelRatio||1,2),s=Math.max(1,Math.round(i*h)),u=Math.max(1,Math.round(o*h));(a.width!==s||a.height!==u)&&(a.width=s,a.height=u,r.viewport(0,0,s,u));let d=this.motion.matches,m=this.pack(n,d),p=1-Math.exp(-n*(this.tilt?7:10));this.lightX+=((d?0:this.aimX)-this.lightX)*p,this.lightY+=((d?0:this.aimY)-this.lightY)*p;let v=this.angle*Math.PI/180,g=this.animateBackground&&!d;g&&!this.paused&&(this.clock+=n);let x=Math.cos(v)*.8+this.lightX,y=Math.sin(v)*.8+this.lightY;if(!(!this.uploaded&&(!g||this.paused)&&this.wasMoving===g&&i===this.prevWidth&&o===this.prevHeight&&s===this.prevW&&u===this.prevH&&Math.abs(x-this.prevX)<1e-4&&Math.abs(y-this.prevY)<1e-4&&m===this.prevCount&&!this.shapesChanged(m))){this.prevX=x,this.prevY=y,this.prevWidth=i,this.prevHeight=o,this.prevW=s,this.prevH=u,this.wasMoving=g,this.prevCount=m;for(let E in this.data)this.previous[E].set(this.data[E]);if(this.previousPulls.set(this.lensPulls),r.uniform2f(l.drift,g?Math.sin(this.clock*.14)*.026:0,g?Math.sin(this.clock*.11)*.018:0),r.uniform2f(l.size,i,o),r.uniform2f(l.pixelScale,i/s,o/u),r.uniform2f(l.sourceSize,this.sourceW,this.sourceH),r.uniform3f(l.light,x,y,.85),r.uniform1i(l.count,m),m){for(let E in this.data)r.uniform4fv(l[E],this.data[E],0,m*4);r.uniform1fv(l.lensPulls,this.lensPulls,0,m)}r.drawArrays(r.TRIANGLES,0,3)}}shapesChanged(e){for(let n in this.data){let i=this.data[n],o=this.previous[n];for(let r=0;r<e*4;r++)if(Math.abs(i[r]-o[r])>1e-4)return!0}for(let n=0;n<e;n++)if(Math.abs(this.lensPulls[n]-this.previousPulls[n])>1e-4)return!0;return!1}destroy(){cancelAnimationFrame(this.frame);for(let e of this.shapes)e.press?.destroy();this.listeners.abort(),this.resizeObserver.disconnect(),this.gl.deleteTexture(this.texture),this.gl.deleteTexture(this.overlayTexture),this.gl.deleteProgram(this.program)}};var G=32,lt=3*G,vt=new WeakMap;function $e(t,e){let n=new Float32Array(4*lt),i=Math.min(t.width,t.height,90);if(i<=0)return n;for(let o of e){let r=o.rect,a=[t.top-r.bottom,r.top-t.bottom,t.left-r.right,r.left-t.right];for(let l=0;l<4;l++){let h=a[l];if(h<0||h>3*i)continue;let s=l>1,u=s?"top":"left",d=s?"height":"width",m=r[d],p=s?r.width:r.height,v=.57*i+.37*h,g=o.opacity*Math.exp(-.53*(h/i)**2)*Math.min(1,p/(.5*i)),x=m/G,y=x/(2.5066*v);for(let E=0;E<G;E++){let k=t[u]+(E+.5)*t[d]/G,C=l*lt+3*E,_=(k-r[u])/x-.5,F=v*3/x,f=Math.min(G-1,Math.ceil(_+F));for(let D=Math.max(0,Math.floor(_-F));D<=f;D++){let T=(D-_)*x/v,P=g*(x>v?.5*(Math.tanh(1.65*(T+x/(2*v)))-Math.tanh(1.65*(T-x/(2*v)))):y*Math.exp(-.5*T*T)),b=l*lt+3*D;for(let A=0;A<3;A++)n[C+A]+=P*o.colors[b+A]}}}}for(let o=0;o<n.length;o+=3){let r=(n[o]+n[o+1]+n[o+2])/3;for(let a=0;a<3;a++)n[o+a]=Math.max(0,r+1.32*(n[o+a]-r))}return n}function Ne(){let t=document.createElement("canvas");t.width=t.height=G;let e=t.getContext("2d",{willReadFrequently:!0});e.imageSmoothingQuality="high";let n,i;return(o,r)=>{let a=o.getBoundingClientRect();if(!a.width||!a.height||a.right<0||a.left>innerWidth||a.bottom<0||a.top>innerHeight)return;let l=getComputedStyle(o),h=+l.opacity;if(!h||l.visibility!=="visible")return;let s=o.dataset.glassCast,u=!s&&o.matches("img,video,canvas"),d=u?`${r}:${o.currentSrc}:${o.currentTime}:${l.objectFit}:${a.width/a.height}`:s||l.backgroundColor;if(d!==n||u&&o.hasAttribute("data-glass-live")){if(e.clearRect(0,0,G,G),u){let p=o.videoWidth??o.naturalWidth??o.width,v=o.videoHeight??o.naturalHeight??o.height;if(!p||!v||o.readyState<2)return;let g=Math.max(a.width/p,a.height/v),x=l.objectFit==="cover"?a.width/g:p,y=l.objectFit==="cover"?a.height/g:v;e.drawImage(o,(p-x)/2,(v-y)/2,x,y,0,0,G,G)}else e.fillStyle="transparent",e.fillStyle=d,e.fillRect(0,0,G,G);let m;try{m=e.getImageData(0,0,G,G).data}catch{t.width=G,n=d,i=null;return}i=new Float32Array(4*lt);for(let p=0;p<G;p++)for(let v=0;v<5;v++){let g=G-1-v,x=[g*G+p,v*G+p,p*G+g,p*G+v];for(let y=0;y<4;y++){let E=4*x[y],k=(5-v)/15*m[E+3]/255;for(let C=0;C<3;C++)i[y*lt+p*3+C]+=k*m[E+C]}}n=d}if(i)return{rect:a,opacity:h,colors:i}}}function We(t,e){let n=t/e,i=R((.5-n)/.26,0,1);return(1.14*Math.exp(-t/.62)+.35*Math.exp(-3.95*n))*i*i*(3-2*i)}function xt(t,e,n){let i=new Float32Array(3*e);for(let o=0;o<e;o++){let r=R((o+.5)*G/e-.5,0,G-1),a=Math.floor(r),l=n+a*3,h=a===G-1?l:l+3;for(let s=0;s<3;s++)i[o*3+s]=t[l+s]+(t[h+s]-t[l+s])*(r-a)}return i}function He(t){let e=document.createElement("canvas");e.className="opalwake-return",e.setAttribute("aria-hidden","true");let n=e.getContext("2d");t.classList.add("opalwake-receiver"),t.prepend(e);let i,o,r;function a(l){let h=t.getBoundingClientRect();if(!h.width||!h.height||h.bottom<0||h.top>innerHeight)return;let s=Math.min(h.width,h.height),u=getComputedStyle(t).borderTopLeftRadius,d=[h.x,h.y,h.width,h.height,u,devicePixelRatio];for(let A of l)d.push(A.colors,A.opacity,A.rect.x,A.rect.y,A.rect.width,A.rect.height);if(r?.length===d.length&&d.every((A,z)=>A===r[z]))return;r=d;let m=$e(h,l),p=Math.min(s*.5,(parseFloat(u)||0)*(u.endsWith("%")?s/100:1)),v=t.clientWidth,g=t.clientHeight,x=Math.min(devicePixelRatio||1,2,640/v,320/g),y=Math.max(1,Math.round(v*x)),E=Math.max(1,Math.round(g*x)),k=`${y}:${E}:${p}:${x}`;if(o===k&&i&&m.every((A,z)=>Math.abs(A-i[z])<.65))return;o!==k&&(o=k,e.width=y,e.height=E),i=m;let C=n.createImageData(y,E),_=C.data,F=xt(m,y,0),f=xt(m,y,lt),D=xt(m,E,2*lt),T=xt(m,E,3*lt),P=Math.min(p*x,y/2,E/2),b=Math.min(y,E)/Math.max(y,E);for(let A=0;A<E;A++){let z=Math.min(A+.5,E-A-.5),I=A<E/2?F:f;for(let X=0;X<y;X++){let S=Math.min(X+.5,y-X-.5),L=Math.max(0,P-S),N=Math.max(0,P-z),H=L||N?P-Math.hypot(L,N):Math.min(S,z);if(H<-.5)continue;let U=X<y/2?D:T,V=L||N?N*N/(L*L+N*N):R(.5+2*(S-z)/Math.max(1,H),0,1),Z=Math.max(0,1-2*Math.abs(X/y-.5)),K=We(Math.max(0,H)/x,s)*(.9+.42*b*b+.19*Z),Y=V*K,j=(1-V)*K,Q=I[X*3]*Y+U[A*3]*j,J=I[X*3+1]*Y+U[A*3+1]*j,nt=I[X*3+2]*Y+U[A*3+2]*j,c=Math.max(Q,J,nt);if(c<.5)continue;let M=(A*y+X)*4;_[M]=255*Q/c,_[M+1]=255*J/c,_[M+2]=255*nt/c,_[M+3]=R(c,0,255)}}n.putImageData(C,0,0)}return{element:t,paint:a,destroy(){e.remove(),t.classList.remove("opalwake-receiver")}}}function Ge(t){let e=new Set,n=new WeakMap,i,o=0;function r(){o++}t.addEventListener("glassrefresh",r,!0);function a(){for(let s of e)(!s.element.isConnected||s.element.closest("[data-glass-reflections]")!==t)&&l(s);if(!e.size)return;let h=[];for(let s of t.querySelectorAll("[data-glass-cast]")){if(s.closest("[data-glass-reflections]")!==t||s.hasAttribute("data-glass-source"))continue;n.has(s)||n.set(s,Ne());let u=n.get(s)(s,o);u&&h.push(u)}for(let s of e)s.paint(h);i=requestAnimationFrame(a)}i=requestAnimationFrame(a);function l(h){e.delete(h)&&(h.destroy(),e.size||(cancelAnimationFrame(i),t.removeEventListener("glassrefresh",r,!0),vt.delete(t)))}return h=>(e.add(h),()=>l(h))}function se(t){let e=t.closest("[data-glass-reflections]");if(e)return vt.has(e)||vt.set(e,Ge(e)),vt.get(e)(He(t))}var le=[[0,0,0,0,0,.5,0,1,0],[1,.03,.044,-.024,.007,.5,0,0,.1],[2,.064,.056,.01,.038,.5,.01,0,.13],[3,.252,.103,.184,.19,.5,.07,0,0],[4,.4,.145,.35,.32,.5,.12,0,0],[5,.536,.172,.498,.45,.5,.19,0,0],[6,.655,.18,.626,.576,.49,.31,0,0],[7,.755,.17,.733,.69,.48,.38,0,0],[8,.836,.151,.82,.788,.47,.47,0,0],[9,.902,.128,.89,.866,.46,.58,0,0],[10,.95,.1,.946,.93,.44,.69,0,0],[11,.983,.072,.983,.976,.41,.81,0,0],[12,1.004,.053,1.008,1.002,.36,.88,0,0],[13,1.017,.039,1.019,1.019,.31,.948,0,0],[14,1.024,.023,1.027,1.033,.265,.985,0,0],[15,1.031,.006,1.034,1.04,.216,1,0,0],[17,1.028,-.005,1.03,1.038,.167,1,0,0],[19,1.024,-.009,1.027,1.031,.135,1,0,0],[22,1.012,-.008,1.012,1.016,.126,1,0,0],[26,1.002,-.003,1.002,1.004,.128,1,0,0],[30,1,0,1,1,.128,1,0,0]],Oe=[le.at(-1).map((t,e)=>e?t:0),[1,.99,.02,.99,.99,.132,.9,0,0],[2,.945,.086,.942,.934,.146,.57,0,0],[3,.874,.142,.864,.845,.168,.32,0,0],[4,.833,.157,.82,.8,.18,.21,0,0],[5,.74,.172,.723,.698,.205,.11,0,0],[6,.645,.173,.62,.589,.24,.05,0,0],[7,.548,.164,.514,.483,.285,.02,0,0],[8,.455,.155,.415,.377,.33,0,0,0],[9,.364,.145,.31,.282,.38,0,0,.12],[10,.286,.123,.233,.204,.43,0,.38,-.03],[11,.219,.106,.162,.145,.47,0,.6,-.08],[12,.16,.087,.092,.09,.49,0,.73,-.12],[13,.107,.068,.04,.045,.5,0,.82,-.15],[14,.062,.05,-.01,.026,.5,0,.88,-.16],[15,.026,.036,-.05,0,.5,0,.93,-.16],[16,.008,.021,-.07,-.01,.5,0,.96,-.14],[18,0,-.016,0,0,.5,0,1,-.12],[22,0,-.009,0,0,.5,0,1,-.07],[30,0,0,0,0,.5,0,1,0]];function ce(t){let e=t.map((n,i)=>n.map((o,r)=>{let a=t[i-1],l=t[i+1];if(!a||!l)return 0;let h=(o-a[r])/(n[0]-a[0]),s=(l[r]-o)/(l[0]-n[0]);return h*s>0?2*h*s/(h+s):0}));return n=>{let i=t.findIndex(h=>h[0]>=n),o=t[i];if(o[0]===n)return o;let r=t[i-1],a=o[0]-r[0],l=(n-r[0])/a;return r.map((h,s)=>h+(o[s]-h)*l*l*(3-2*l)+a*l*(1-l)*((1-l)*e[i-1][s]-l*e[i][s]))}}var Ye=ce(le),Ve=ce(Oe);function bt(t,e,n,i){let o=R(t,0,30),[,r,a,l,h,s,u,d,m]=(i?Ye:Ve)(o),p=e.w+(n.w-e.w)*l,v=e.h+(n.h-e.h)*h,g=Math.sin(Math.PI*R(r,0,1)),x=e.x+(n.x-e.x)*r,y=e.y+(n.y-e.y)*r+n.h*a*(n.y<e.y-n.h*.5?-1:1),E=Math.min(e.w,e.h)/2,k=Math.sign(e.x+e.w/2-n.x-n.w/2),C=i?R((16-o)/5,0,1):R(o/2,0,1);return{x,y,sx:p/n.w,sy:v/n.h,radius:Math.min(p/2,v/2,s*p,32+Math.max(0,s-.128)*p),ink:u,bud:d*E,bx:e.x+e.w/2-k*(1-d)*E*(i?.24:.84),by:e.y+e.h*(.5+m),skew:k*g*(i?.84:.55),bend:C*(1+.55*(1-C)),mark:i?R(1-o/3,0,1):R((o-9)/7,0,1)}}var he=`#version 300 es
precision highp float;
uniform sampler2D paper, scene, symbol;
uniform vec2 size, resolution, sheet;
uniform vec4 box, anchor, motion, face;
uniform float branch;
out vec4 color;

float field(vec2 p) {
  vec2 v=p-box.xy;
  float high=clamp(-v.y/box.w,0.,1.);
  float pull=motion.x*high*high;
  v.x+=motion.w*(1.-motion.w)*anchor.w*v.y*1.44;
  v.x-=pull*box.z*.19;
  v.y+=pull*v.x*.18;
  vec2 q=abs(v)-box.zw+face.x;
  vec2 c=max(q,0.);
  float corner=mix(length(c),sqrt(length(c*c)),smoothstep(40.,105.,box.z)*.46);
  float d=corner+min(max(q.x,q.y),0.)-face.x;
  vec2 gap=box.xy-anchor.xy;
  float span=length(gap);
  if (anchor.z>.01 && span>.01) {
    vec2 delta=p-anchor.xy;
    float along=clamp(dot(delta,gap)/dot(gap,gap),0.,1.);
    float a=length(delta-gap*along)-anchor.z*(1.-.28*along);
    float k=min(anchor.z*1.2,span*.32);
    float neck=max(0.,k-abs(a-d))/k;
    d=min(a,d)-neck*neck*k*.25;
  }
  return d;
}
vec4 decal(sampler2D image,vec2 uv,float level) {
  if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1))))return vec4(0);
  return textureLod(image,uv,level);
}
void main() {
  vec2 px=size/resolution;
  vec2 p=vec2(gl_FragCoord.x,resolution.y-gl_FragCoord.y)*px;
  float d=field(p);
  float aa=.78*px.x;
  vec2 normal=vec2(dFdx(d),-dFdy(d))/px;
  if(d>aa) {
    color=vec4(0,0,0,.16*exp(-d*.13));
    return;
  }
  normal/=max(length(normal),.001);
  vec2 rel=(p-box.xy)/box.zw;
  float lens=motion.y;
  float bevel=min(min(box.z,box.w)*.78,mix(16.,47.,lens*lens));
  float edge=clamp(1.+d/bevel,0.,1.);
  float slope=edge*edge*edge;
  vec3 ray=refract(vec3(0,0,-1),normalize(vec3(normal*slope,1.-.94*slope)),.69);
  vec2 bend=ray.xy/max(-ray.z,.2)*bevel;
  vec2 uv=(p+bend*.84)/size;
  float lod=log2(1.+mix(9.,3.,edge)/px.x);
  vec4 back=textureLod(scene,uv,lod);
  if(edge>0.) {
    back.rb=vec2(textureLod(scene,uv-.025*bend/size,lod).r,
                 textureLod(scene,uv+.025*bend/size,lod).b);
  }
  vec3 glass=mix(vec3(.118,.118,.129),vec3(.218,.218,.249),branch);
  glass+=back.rgb*.73-back.a*glass*.55;
  glass+=branch*(.037-.046*rel.y-.025*rel.x);
  float glint=pow(abs(dot(normal,vec2(.56,.82849))),9.);
  float rim=1.-smoothstep(.55-aa,.55+aa,-d);
  glass+=rim*(.051+.16*glint)+slope*(.012+.04*glint);
  glass+=vec3(.09,.09,.1)*exp(-dot((rel+vec2(.41,.85))*vec2(3,8),
                                     (rel+vec2(.41,.85))*vec2(3,8)))*(1.-branch);
  float alpha=min(1.,mix(face.w,.99,branch)+.02*rim);
  vec4 result=vec4(glass*alpha,alpha);
  float ink=motion.z;
  if(ink>0.) {
    vec2 point=(p-box.xy)/(1.+.108*lens)+sheet*.5-vec2(2.,2.3)*lens;
    if(branch>.5)point.y=p.y-box.y+box.w+10.*(1.-ink);
    else point=mix((rel+1.)*sheet*.5,point,smoothstep(0.,.65,lens));
    vec2 sampleAt=(point+bend*lens*.58)/sheet;
    float blur=log2(1.+((1.-ink)*4.2+.45*lens)/px.x);
    if(branch>.5){blur=0.;ink=1.;}
    vec4 label=decal(paper,sampleAt,blur)*ink;
    result=label+result*(1.-label.a);
  }
  if(motion.w>0.) {
    vec2 at=(p-anchor.xy)/face.yz+.5;
    vec4 glyph=decal(symbol,at,log2(1.+(1.-motion.w)*3./px.x))*motion.w;
    result.rgb+=vec3(anchor.w)*(.095+.12*smoothstep(-.62,.14,-rel.y));
    result=glyph+result*(1.-glyph.a);
  }
  color=result*(1.-smoothstep(-aa,aa,d));
}`;function ue(t){let e=new Map;for(let n of t.querySelectorAll("button svg")){let i=n.cloneNode(!0),o=getComputedStyle(n);for(let a of i.querySelectorAll("use")){let l=a.getAttribute("href"),h=l?.startsWith("#")&&document.getElementById(l.slice(1));h&&a.replaceWith(h.cloneNode(!0))}for(let a of["stroke","stroke-width","stroke-linecap","stroke-linejoin","fill","color"])i.setAttribute(a,o.getPropertyValue(a));i.setAttribute("width","96"),i.setAttribute("height","96");let r=new Image;r.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(i)),e.set(n,r)}return e}function Dt(t,e,n){let i=document.createElement("canvas");i.width=Math.ceil(t*n),i.height=Math.ceil(e*n);let o=i.getContext("2d");return o.scale(n,n),o}function fe(t,e,n){let i=Dt(t.offsetWidth,t.offsetHeight,n),o=t.getBoundingClientRect(),r=t.offsetWidth/o.width,a=t.offsetHeight/o.height,l=document.createRange();function h(s){let u=getComputedStyle(s),d=s.getBoundingClientRect(),m=(d.left-o.left)*r,p=(d.top-o.top)*a,v=d.width*r,g=d.height*a;if(!(u.display==="none"||s.classList.contains("lg-menu-light"))){if(e.has(s)){let x=e.get(s);x.naturalWidth&&i.drawImage(x,m,p,v,g);return}if(s.tagName==="HR"){i.fillStyle=u.backgroundColor,i.fillRect(m,p,v,g);return}s.matches("button[role=menuitem][aria-haspopup],button[data-glass-back]")&&(i.save(),i.translate(m+v-22,p+g/2),s.hasAttribute("data-glass-back")&&i.rotate(Math.PI/2),i.strokeStyle=u.color,i.lineWidth=2,i.beginPath(),i.moveTo(-2,-5),i.lineTo(3,0),i.lineTo(-2,5),i.stroke(),i.restore());for(let x of s.childNodes)if(x.nodeType===1)h(x);else if(x.nodeType===3&&x.data.trim()){l.selectNodeContents(x);let y=l.getBoundingClientRect();i.font=`${u.fontWeight} ${u.fontSize} ${u.fontFamily}`,i.letterSpacing=u.letterSpacing,i.fillStyle=u.color,i.textBaseline="middle",i.fillText(x.data.trim(),(y.left-o.left)*r,(y.top+y.height/2-o.top)*a)}}}return h(t),i.canvas}function de(t,e,n,i){let o=document.createElement("canvas");o.className="lg-menu-lens",o.setAttribute("aria-hidden","true");let r=o.getContext("webgl2",{antialias:!1,depth:!1,stencil:!1,alpha:!0});if(!r)return null;let a=at(r,he);r.useProgram(a);let l={};for(let T of["size","sheet","resolution","box","anchor","motion","face","branch"])l[T]=r.getUniformLocation(a,T);let h=["paper","scene","symbol"].map((T,P)=>{let b=r.createTexture();return r.activeTexture(r.TEXTURE0+P),r.bindTexture(r.TEXTURE_2D,b),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_S,r.CLAMP_TO_EDGE),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_T,r.CLAMP_TO_EDGE),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MIN_FILTER,r.LINEAR_MIPMAP_LINEAR),r.uniform1i(r.getUniformLocation(a,T),P),b});r.pixelStorei(r.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0);function s(T,P){r.activeTexture(r.TEXTURE0+T),r.texImage2D(r.TEXTURE_2D,0,r.RGBA,r.RGBA,r.UNSIGNED_BYTE,P),r.generateMipmap(r.TEXTURE_2D)}function u(){r.viewport(0,0,1,1);let T=Dt(1,1,1).canvas;for(let P=0;P<h.length;P++)s(P,T);r.uniform2f(l.size,1,1),r.uniform2f(l.resolution,1,1),r.uniform2f(l.sheet,1,1),r.uniform4f(l.box,.5,.5,.5,.5),r.drawArrays(r.TRIANGLES,0,3),r.flush()}let d,m,p,v,g,x,y,E,k;function C(){k=null}function _(){if(!x||x.el.hidden)return;E=!0;let T=t.dataset.glassMenuSource&&document.getElementById(t.dataset.glassMenuSource);y=!!T;let P=Dt(p,v,g);if(T?.matches("canvas,img,video")){let b=T.getBoundingClientRect(),A=t.getBoundingClientRect();if(b.width&&b.height)try{P.drawImage(T,b.left-A.left-d,b.top-A.top-m,b.width,b.height),s(1,P.canvas);return}catch{P.canvas.width=P.canvas.width}}s(1,P.canvas)}function F(T){x=T;let{el:P,to:b,from:A}=T;d=Math.floor(Math.min(A.x,b.x)-28),m=Math.floor(Math.min(A.y,b.y)-28),p=Math.ceil(Math.min(Math.max(A.x+A.w,b.x+b.w)+28,document.documentElement.clientWidth-t.getBoundingClientRect().left)-d),v=Math.ceil(Math.max(A.y+A.h,b.y+b.h)-m+28+b.h*.12),g=Math.min(2,devicePixelRatio||1);let z=Math.round(p*g),I=Math.round(v*g);o.width!==z&&(o.width=z),o.height!==I&&(o.height=I),Object.assign(o.style,{left:d+"px",top:m+"px",width:p+"px",height:v+"px",zIndex:P.style.zIndex}),r.viewport(0,0,o.width,o.height),r.uniform2f(l.size,p,v),r.uniform2f(l.resolution,o.width,o.height),r.uniform2f(l.sheet,b.w,b.h),r.uniform1f(l.branch,+T.branch);let X=t.hasAttribute("data-glass-menu-preload")?JSON.stringify([P.id,P.textContent,e.textContent,A,b,d,m,z,I]):null;if(E=!0,!X||k!==X){let S=P.style.transform,L=T.ink.style.transform;C();try{P.style.transform=T.ink.style.transform="none",s(0,fe(P,n,g)),s(2,fe(e,n,g))}finally{P.style.transform=S,T.ink.style.transform=L}_(),k=X}P.previousSibling!==o&&P.before(o),o.hidden=!1,P.classList.add("lg-refractive")}function f(T,P,b){if(!E&&T.p===1&&!T.x&&!T.y)return;E=T.p!==1||!!T.x||!!T.y;let{x:A,y:z,sx:I,sy:X,radius:S,skew:L=0,bend:N=0,mark:H=0,bud:U=0,bx:V=0,by:Z=0}=P,K=I*T.to.w/2,Y=X*T.to.h/2;r.uniform4f(l.box,A+K-d+T.x,z+Y-m+T.y,K,Y),r.uniform4f(l.anchor,V-d,Z-m,U,T.opening?H:0),r.uniform4f(l.face,S,T.from.w,T.from.h,y?.995:.83),r.uniform4f(l.motion,L,N,b?0:P.ink,H);let j=K*Y<p*v*.07;if(j){let Q=A+K+T.x,J=z+Y+T.y,nt=42+Math.abs(L)*.2*Math.max(K,Y)+H*(1-H)*1.44*Y,c=Math.min(Q-K,U?V-U:Q)-nt,M=Math.min(J-Y,U?Z-U:J)-nt,w=Math.max(Q+K,U?V+U:Q)+nt,q=Math.max(J+Y,U?Z+U:J)+nt;r.clear(r.COLOR_BUFFER_BIT),r.enable(r.SCISSOR_TEST),r.scissor(Math.floor((c-d)*g),Math.floor((v+m-q)*g),Math.ceil((w-c)*g)+1,Math.ceil((q-M)*g)+1)}r.drawArrays(r.TRIANGLES,0,3),j&&r.disable(r.SCISSOR_TEST)}function D(){o.hidden=!0,x?.el.classList.remove("lg-refractive"),x=null}return o.addEventListener("webglcontextlost",()=>{x&&(x.ink.style.opacity="",x.lens=null),D()},{signal:i}),{prepare:F,draw:f,refresh:_,invalidate:C,hide:D,warm:u,available:()=>!x&&!r.isContextLost(),destroy(){D(),o.remove(),h.forEach(T=>r.deleteTexture(T)),r.deleteProgram(a)}}}var Ft=0;function je(t,e,n){let i=R(t,0,1),o=e.w+(n.w-e.w)*t,r=e.h+(n.h-e.h)*t;return{x:e.x+(n.x-e.x)*t,y:e.y+(n.y-e.y)*t,sx:o/n.w,sy:r/n.h,radius:25+7*i,ink:i}}function Ke(t,e,n,i,o,r){let a=r?t.left-9:t.right-e-4,l=r?t.top-10:t.top;return{x:R(a,8,i-e-8),y:R(l,8,o-n-8),w:e,h:n}}function Ut(t){let e=t.querySelector(":scope > button"),n=[...t.querySelectorAll(":scope > [data-glass-menu]")],i=new Map(n.map(c=>[c.id,c])),o=c=>i.get(c?.getAttribute("aria-controls"));if(!e||!o(e)||i.size!==n.length||i.has(""))throw new TypeError("Give every menu panel an id and link the trigger with aria-controls.");let r=matchMedia("(prefers-reduced-motion: reduce)"),a=new AbortController,l=(c,M,w,q)=>c.addEventListener(M,w,{...q,signal:a.signal}),h=[],s=[],u=new Map,d=ue(t),m=new Set,p,v,g,x,y,E,k=()=>s.at(-1),C=c=>[...c.querySelectorAll("button:not(:disabled)")];function _(c,...M){for(let w of M){let q=c.getAttribute(w);h.push(()=>q===null?c.removeAttribute(w):c.setAttribute(w,q))}}for(let c of t.querySelectorAll("button[aria-controls]"))o(c)&&(_(c,"aria-expanded","aria-haspopup"),c.setAttribute("aria-expanded","false"),c.setAttribute("aria-haspopup","menu"));for(let c of n){_(c,"hidden","style","inert","role","data-covered","data-branch","class"),c.hidden=!0,c.setAttribute("role","menu");for(let q of c.querySelectorAll("button"))_(q,"role"),q.setAttribute("role","menuitem");let M=document.createElement("div");M.className="lg-menu-ink",M.append(...c.childNodes);let w=document.createElement("div");w.className="lg-menu-light",w.setAttribute("aria-hidden","true"),c.append(M,w),u.set(c,{el:c,ink:M,light:w,p:0,v:0,dx:0,dy:0,x:0,y:0,vx:0,vy:0})}function F(){let c=de(t,e,d,a.signal);return c&&m.add(c),c}let f=0,D=t.hasAttribute("data-glass-menu-preload");function T(c){let M=u.get(o(e)),w=m.size===1?e:M.ink.querySelector("button[aria-controls]"),q=u.get(o(w));if(!q||!q.el.hidden||!M.el.hidden)return;let $={...q,anchor:w,branch:w!==e,lens:c};try{M.el.hidden=q.el.hidden=!1,A($,$.branch?M:null),$.branch||(M.to=$.to,$.lens?.draw($,bt(0,$.from,$.to,!0),!1))}finally{c.hide(),M.el.hidden=q.el.hidden=!0}}function P(){if(a.signal.aborted||Ft>=2||r.matches||p||g||s.length)return;let c=e.getBoundingClientRect();if(!(!c.width||c.bottom<0||c.top>innerHeight))try{let M=F();if(!M)return;f++,Ft++,M.warm(),D&&T(M),n.length>1&&m.size===1&&b()}catch{}}function b(){window.requestIdleCallback?window.requestIdleCallback(P):setTimeout(P,60)}D?Promise.allSettled([document.fonts.ready,...Array.from(d.values(),c=>c.decode())]).then(b):b();function A(c,M=s.find(w=>w.el.contains(c.anchor))){let{el:w,anchor:q,branch:$}=c,O=q.getBoundingClientRect(),W=t.getBoundingClientRect(),tt=w.offsetWidth,it=w.offsetHeight,ot=$?O:{left:W.left+q.offsetLeft,top:W.top+q.offsetTop,right:W.left+q.offsetLeft+q.offsetWidth,width:q.offsetWidth,height:q.offsetHeight},rt=Ke(ot,tt,it,document.documentElement.clientWidth,innerHeight,$);M&&(rt.x=M.to.x+W.left,rt.y=R(M.to.y+W.top+q.offsetTop-M.el.scrollTop-10,8,innerHeight-it-8)),c.to={...rt,x:rt.x-W.left,y:rt.y-W.top},c.from=$?{x:c.to.x+9,y:c.to.y+10,w:tt-18,h:q.offsetHeight}:{x:ot.left-W.left,y:ot.top-W.top,w:ot.width,h:ot.height};try{c.lens??=[...m].find(ut=>ut.available())||F(),c.lens?.prepare(c)}catch(ut){c.lens?.hide(),c.lens=null,console.warn("Opalwake: using CSS menu fallback.",ut)}}function z(c){let{el:M,p:w,ink:q,branch:$,to:O}=c,W=$?je(w,c.from,O):bt(c.time,c.from,O,c.opening);if(c.reverse){let Jt=R(1-(c.time-c.start)/6,0,1)**2;for(let Zt in W)W[Zt]+=c.reverse[Zt]*Jt;Jt||(c.reverse=null)}c.pose=W;let{x:tt,y:it,sx:ot,sy:rt,radius:ut}=W;M.style.transform=`translate3d(${tt+c.x}px,${it+c.y}px,0) scale(${ot},${rt})`,M.style.borderRadius=`${ut/ot}px / ${ut/rt}px`,M.style.opacity=$?Math.min(1,w*3):Math.min(1,w*9);let Tt=$?w>=.995:W.bend===0;if(M.style.overflow=Tt?"":"hidden",c.lens){q.style.opacity=Tt?"1":"0",c.lens.draw(c,W,Tt);return}q.style.opacity=W.ink,q.style.filter=W.ink===1?"":`blur(${(1-W.ink)*5}px)`,q.style.transform=W.ink===1?"":`scale(${1/ot**.85},${1/rt**.85})`,$&&(q.style.transformOrigin="center 10%")}function I(c){p=0;let M=R((c-v)/1e3,0,.05);v=c;for(let w of u.values()){if(w.el.hidden)continue;let q=+s.includes(w),$=!1;w.branch||(w.time=r.matches?30:Math.min(30,w.time+M*60),$=w.time<30,w.p=w.opening?w.time/30:1-w.time/30);for(let[O,W,tt]of[["p","v",q],["x","vx",w.dx],["y","vy",w.dy]]){let it=O==="p";it&&!w.branch||(B(w,O,W,tt,it?440:750,it?31:42,M),r.matches||Math.abs(w[O]-tt)+Math.abs(w[W])/30<(it?5e-4:.02)?(w[O]=tt,w[W]=0):$=!0)}if(!q&&w.p<=.001){w.el.hidden=!0,w.lens?.hide(),w.lens=null,w.branch||e.classList.remove("lg-returning"),w.p=w.v=w.x=w.y=w.vx=w.vy=0;continue}z(w),$&&!p&&(p=requestAnimationFrame(I))}}function X(){p||(v=performance.now(),p=requestAnimationFrame(I))}function S(c){if(c===E)return;clearTimeout(y),E=c;let M=k();if(!M)return;let{light:w}=M;if(!c){w.style.opacity=0;return}let q=c.offsetLeft,$=c.offsetTop;w.style.width=`${c.offsetWidth}px`,w.style.height=`${c.offsetHeight}px`,w.style.transform=`translate(${q}px,${$}px)`,w.style.opacity=1;let O=c.hasAttribute("data-glass-back");g&&(o(c)||O)&&(y=setTimeout(()=>{g&&E===c&&(O?(g.entered=M.anchor,U()):(g.entered=o(c).querySelector("[data-glass-back]"),H(c)))},420))}function L(){for(let c of s)c.el.inert=c!==k(),c.el.toggleAttribute("data-covered",c!==k());X()}function N(c,M){if(!c.branch&&(e.classList.toggle("lg-returning",!M&&!!c.lens),c.opening=M,c.time=0,c.reverse=null,c.pose&&c.p>0&&c.p<1)){let w=1/0;for(let q=0;q<=18;q++){let $=bt(q,c.from,c.to,M),O=Math.abs($.sy-c.pose.sy)+Math.abs($.mark-c.pose.mark)*.1;if(!(O>=w)){w=O,c.start=c.time=q,c.reverse={};for(let W in $)c.reverse[W]=c.pose[W]-$[W]}}}}function H(c,M=!1){let w=u.get(o(c));!w||s.includes(w)||(S(null),k()&&(k().dx=k().dy=0),w.anchor=c,w.branch=c!==e,w.el.style.zIndex=String(2+s.length),w.el.toggleAttribute("data-branch",w.branch),w.el.hidden=!1,w.el.scrollTop=0,c.setAttribute("aria-expanded","true"),s.push(w),A(w),N(w,!0),L(),w.p||z(w),M&&C(w.el)[0]?.focus({preventScroll:!0}))}function U(c=!1,M=!1){if(!s.length)return;S(null);let w;do w=s.pop(),N(w,!1),w.anchor.setAttribute("aria-expanded","false"),w.dx=w.dy=0,w.el.inert=!0;while(c&&s.length);L(),M&&w.anchor.focus({preventScroll:!0})}function V(c,M){c.hasAttribute("data-glass-back")?U(!1,M):o(c)?H(c,M):(U(!0,M),t.dispatchEvent(new CustomEvent("glasschange",{bubbles:!0,detail:{value:c.value,button:c}})))}function Z(c){let M=document.elementFromPoint(c.clientX,c.clientY)?.closest("button:not(:disabled)");return M&&k()?.el.contains(M)?M:null}function K(c){let M=k();if(!M||r.matches)return;let w=t.getBoundingClientRect();for(let[q,$,O,W]of[["dx",c.clientX,w.left+M.to.x,M.to.w],["dy",c.clientY,w.top+M.to.y,M.to.h]]){let tt=$-O;M[q]=16*Math.tanh((tt-R(tt,0,W))/80)+(R(tt/W,0,1)-.5)*4}X()}function Y(){clearTimeout(x),clearTimeout(y),g&&t.hasPointerCapture(g.id)&&t.releasePointerCapture(g.id),g=null,S(null),k()&&(k().dx=k().dy=0,X())}l(t,"pointerdown",c=>{if(g||!c.isPrimary||c.button!==0)return;let M=c.target.closest("button");M!==e&&!k()?.el.contains(M)||M.disabled||(c.preventDefault(),t.setPointerCapture(c.pointerId),g={id:c.pointerId,b:M,x:c.clientX,y:c.clientY,wasOpen:!!k()},M===e?x=setTimeout(()=>H(e),95):(E=null,S(M)))}),l(t,"touchstart",c=>{g&&c.cancelable&&c.preventDefault()},{passive:!1}),l(t,"pointermove",c=>{if(!g){c.pointerType==="mouse"&&k()&&S(Z(c));return}if(g.id!==c.pointerId||(Math.hypot(c.clientX-g.x,c.clientY-g.y)>7&&(g.moved=!0),!g.moved))return;k()||H(e),K(c);let M=Z(c);g.entered&&(M===g.entered||!M)||(g.entered=null,S(M))}),l(t,"pointerup",c=>{if(g?.id!==c.pointerId)return;let{b:M,moved:w,wasOpen:q,entered:$}=g,O=w?Z(c):M;if(Y(),O===e)q?U(!0):H(e);else{if($&&(!w||O===$))return;O&&k()?.el.contains(O)?O.click():U(!0)}}),l(t,"pointerleave",()=>{g||S(null)});for(let c of["pointercancel","lostpointercapture"])l(t,c,M=>{M.pointerId===g?.id&&Y()});l(t,"click",c=>{let M=c.target.closest("button");!M||M.disabled||(M===e&&k()?U(!0,!0):(M===e||k()?.el.contains(M))&&V(M,c.detail===0&&c.isTrusted))}),l(document,"pointerdown",c=>{!k()||g||!c.isPrimary||(t.contains(c.target)?s.length>1&&!k().el.contains(c.target)&&!e.contains(c.target)&&U():U(!0))},{capture:!0}),l(document,"keydown",c=>{if(c.key==="Escape"&&k()){c.preventDefault(),Y(),U(!1,!0);return}if(!t.contains(c.target))return;if(c.target===e&&c.key==="ArrowDown"){c.preventDefault(),H(e,!0),C(k().el)[0]?.focus();return}if(!k())return;let M=C(k().el),w=M.indexOf(c.target);if(c.key==="ArrowLeft")U(!1,!0);else if(c.key==="ArrowRight"&&o(c.target))H(c.target,!0);else if(["ArrowDown","ArrowUp","Home","End"].includes(c.key)){let q=c.key==="Home"?0:c.key==="End"?M.length-1:w+(c.key==="ArrowDown"?1:-1);M[(q+M.length)%M.length]?.focus()}else return;c.preventDefault()}),l(document,"focusin",c=>{t.contains(c.target)||U(!0)}),l(window,"blur",()=>{Y(),U(!0)});function j(){for(let c of m)c.invalidate()}function Q(){if(j(),k()){for(let c of s)A(c);X()}}l(window,"resize",Q),l(window,"scroll",Q);let J=document.getElementById(t.dataset.glassMenuSource);function nt(){j();for(let c of s)c.lens?.refresh();k()&&X()}return J&&(l(J,"glassrefresh",nt),l(J,"load",nt)),l(t,"glassrefresh",Q),()=>{Y(),a.abort(),Ft-=f,e.classList.remove("lg-returning");for(let c of m)c.destroy();cancelAnimationFrame(p);for(let{el:c,ink:M,light:w}of u.values())w.remove(),M.replaceWith(...M.childNodes);h.forEach(c=>c())}}var yt="http://www.w3.org/2000/svg",Qe=0;function Je(t,e,n,i,o,r,a){let l=st(t,e,n,i,o);if(l>0)return[0,0];let h=Math.max(r*.67,1),s=ee(-l/h);if(!s)return[0,0];let u=st(t+.25,e,n,i,o)-st(t-.25,e,n,i,o),d=st(t,e+.25,n,i,o)-st(t,e-.25,n,i,o),m=Math.hypot(u,d);if(!m)return[0,0];let p=1/Math.hypot(s,1),v=1/Math.max(1,a),g=v*p-Math.sqrt(1-v*v*(1-p*p)),x=g*s*p*r/Math.max(.35,v-g*p);return[u/m*x,d/m*x]}function Bt(t,{radius:e,blur:n=1.1,thickness:i=22,refraction:o=1.48,interactive:r=t.matches("button")}={}){let a=document.createElement("span");a.className="opalwake-css-layer",a.setAttribute("aria-hidden","true"),t.classList.add("opalwake-css"),t.prepend(a);let l=r?dt(t):null,h=/\bChrome\//.test(navigator.userAgent)&&CSS.supports("backdrop-filter",'url("#opalwake-test")'),s=`opalwake-css-${++Qe}`,u,d,m,p,v,g;if(h){u=document.createElementNS(yt,"svg"),u.style.position="absolute",u.setAttribute("width","0"),u.setAttribute("height","0"),u.setAttribute("aria-hidden","true");let y=document.createElementNS(yt,"filter");y.id=s,y.setAttribute("x","0%"),y.setAttribute("y","0%"),y.setAttribute("width","100%"),y.setAttribute("height","100%"),y.setAttribute("color-interpolation-filters","sRGB"),d=document.createElementNS(yt,"feImage"),d.setAttribute("preserveAspectRatio","none"),d.setAttribute("result","map"),m=document.createElementNS(yt,"feDisplacementMap"),m.setAttribute("in","SourceGraphic"),m.setAttribute("in2","map"),m.setAttribute("xChannelSelector","R"),m.setAttribute("yChannelSelector","G"),y.append(d,m),u.append(y),document.body.append(u),p=document.createElement("canvas"),v=p.getContext("2d")}function x(y={}){if({radius:e=e,blur:n=n,thickness:i=i,refraction:o=o}=y,h){let k=a.offsetWidth,C=a.offsetHeight;if(k&&C){let _=Math.min(k,C)/2,F=getComputedStyle(a).borderTopLeftRadius,f=(parseFloat(F)||0)*(F.endsWith("%")?_/50:1),D=R(e??f,0,_),T=Math.max(1,i*4),P=p.width=Math.min(320,k),b=p.height=Math.min(320,C),A=v.createImageData(P,b);for(let z=0;z<b;z++)for(let I=0;I<P;I++){let[X,S]=Je((I+.5)*k/P-k/2,(z+.5)*C/b-C/2,k,C,D,i,o),L=(z*P+I)*4;A.data[L]=127.5+255*X/T,A.data[L+1]=127.5+255*S/T,A.data[L+3]=255}v.putImageData(A,0,0),d.setAttribute("href",p.toDataURL()),m.setAttribute("scale",T)}}let E=`blur(${n}px) saturate(1.065)`;a.style.webkitBackdropFilter=E,a.style.backdropFilter=h?`url("#${s}") ${E}`:E}return h&&(g=new ResizeObserver(()=>x()),g.observe(a)),x(),{update:x,destroy(){l?.destroy(),g?.disconnect(),u?.remove(),a.remove(),t.classList.remove("opalwake-css")}}}var pe=`#version 300 es
precision highp float;
out vec4 color;
uniform vec4 scene; // pixel width, scene height, optical scale, lift
uniform vec4 rail;  // endpoints, center y, slope
uniform vec4 lens;  // x, width, height, clarity
uniform vec3 style; // rail thickness, touch x, touch strength
uniform int mode;   // blue, spectrum, close-up, transparent

float pill(vec2 q, vec2 size, float ratio) {
  q.x=max(0.,abs(q.x)-.5*(size.x-ratio*size.y))/ratio;
  return length(q)-size.y*.5;
}
float surface(vec2 q, vec2 size, float ratio) {
  q.x=max(0.,abs(q.x)-.5*(size.x-ratio*size.y))/ratio;
  vec2 v=pow(abs(q),vec2(2.22));
  return pow(v.x+v.y,1./2.22)-size.y*.5;
}
float bell(float x) { return exp(-x*x); }
float fill(float d,float aa) { return 1.-smoothstep(-aa,aa,d); }
vec3 spectrum(float t) {
  vec3 c=mix(vec3(36,154,207),vec3(59,63,145),smoothstep(-.03,.19,t));
  c=mix(c,vec3(195,26,124),smoothstep(.16,.42,t));
  c=mix(c,vec3(205,48,55),smoothstep(.38,.61,t));
  c=mix(c,vec3(227,215,60),smoothstep(.61,.82,t));
  c=mix(c,vec3(55,162,73),smoothstep(.81,1.01,t));
  return c/255.;
}
vec3 background(vec2 p) {
  if(mode==2) {
    float t=smoothstep(-168.,885.,p.x-p.y*.105);
    return mix(vec3(122,122,125),vec3(230,230,233),t)/255.
      +vec3(.026,.038,.064)*bell((p.x-335.)/235.);
  }
  if(mode==1) {
    float t=.42+.49*p.x/960.-.39*p.y/216.;
    vec2 grid=vec2(p.x-rail.w*p.x*1.9-(p.x-355.)*p.y*.00038,p.y-rail.w*(p.x-480.));
    vec2 g=abs(fract((grid-vec2(51.,61.))/vec2(89.,56.)+.5)-.5)*vec2(89.,56.);
    return mix(vec3(210,211,216),vec3(129,137,148),t)/255.-.047*bell(min(g.x,g.y)/.82);
  }
  return vec3(190,190,194)/255.;
}
void main() {
  bool hue=mode==1, closeup=mode==2, compact=mode==3;
  float scale=scene.z, lift=clamp(scene.w,0.,1.1);
  float aa=max(.32,600./scene.x);
  float clear=clamp(lens.w,0.,1.);
  vec2 p=vec2(gl_FragCoord.x,scene.y*scene.x/960.-gl_FragCoord.y)*960./scene.x;
  float center=(rail.x+rail.y)*.5, lengthX=rail.y-rail.x;
  vec2 track=vec2(p.x-center,p.y-rail.z-(p.x-center)*rail.w);
  vec2 q=vec2(p.x-lens.x,track.y+(hue?34.*lift:lift*scale));
  float r=hue?1.5:1.23;
  float d=hue?pill(q,lens.yz,r):surface(q,lens.yz,r);
  float cover=fill(d,aa);
  float baseMask=fill(pill(track,vec2(lengthX,style.x),hue?1.52:1.),aa);
  float t=(p.x-rail.x)/lengthX;
  float radius=style.x*.5;
  float endX=clamp(lens.x+(closeup?-8.:0.),rail.x+radius,rail.y-radius);
  float accent=fill(length(vec2(max(0.,p.x-endX),track.y))-radius,aa);
  vec3 blue=closeup?mix(vec3(0,44,118),vec3(0,100,182),p.x/670.)/255.:vec3(1,107,189)/255.;
  if(compact) blue=vec3(0,.48,1);
  vec3 bg=background(p);
  vec3 bar=hue?spectrum(t):mix(bg*(closeup?.93:.952),blue,accent);
  float shadowDistance=pill(q-vec2(0.,(hue?58.:14.*scale)*(.55+.45*lift)),lens.yz,r);
  float shadow=hue?.115*bell(shadowDistance/20.):(.054+.015*lift)*bell(max(0.,shadowDistance)/(16.*scale));
  if(compact) shadow*=fill(abs(track.y)-93.,15.);
  vec3 result=mix(bg,bar,baseMask)*(1.-shadow);
  float alpha=1.;
  if(compact) {
    alpha=mix(shadow, .24+.76*accent,baseMask);
    result=mix(vec3(.12,.19,.26)*.24,blue,accent)*baseMask;
  }
  if(cover>0.) {
    float depth=max(0.,-d), u=q.x*2./lens.y, v=q.y*2./lens.z;
    float z=depth*2./lens.z;
    float rim=fill(depth-1.12*scale,aa+.44*scale);
    float haze=4.*clear*(1.-clear);
    vec3 glass;
    float opacity=1.;
    if(hue) {
      vec3 pigment=spectrum(t-.028*u);
      float bend=6.*smoothstep(.78,1.,abs(u));
      float band=fill(abs(track.y)-radius-bend,aa+3.*haze);
      glass=mix(background(p-q*.11),pigment,band);
      glass*=1.-.13*bell((z-.23)/.36);
      float edge=fill(depth-4.,aa+1.);
      vec3 reflection=mix(spectrum(t-.042-.035*u),vec3(.68,.69,.73),smoothstep(-.2,.1,v));
      float shine=bell((u+.7-rail.w*18.)/.33)*smoothstep(.2,.85,v);
      glass=mix(glass,reflection+.35*shine,edge);
    } else {
      // The two sides of the rail curl into the bevel; the value end
      // remains a sharp semicircle even under the transparent thumb.
      float side=abs(u), left=1.-smoothstep(-.34,.12,u);
      float curve=(4.7+left*5.)*scale*bell((side-1.)/.055);
      float blur=aa+scale*(.12+4.*haze);
      float stripe=fill(abs(track.y)-radius-curve,blur);
      float endCap=fill(length(vec2(max(0.,p.x-endX),track.y))-radius,blur);
      float blueMask=mix(endCap,stripe,left);
      blueMask*=smoothstep(rail.x-aa,rail.x+aa,p.x);
      vec3 refracted=closeup?mix(vec3(0,46,116),vec3(0,116,193),smoothstep(-1.04,.15,u))/255.:blue;
      vec3 body=background(p-q*.24);
      float dark=.07*bell((v+.49)/.27)+.061*bell((z-.21)/.21)+.018;
      body+=vec3(.047+.021*v-dark)*(closeup?1.:.43);
      body*=1.-(closeup?.087:.045)*stripe;
      glass=mix(body,refracted*(1.-.08*bell((z-.2)/.3)),blueMask);
      glass+=.035*bell(z/.085);
      if(closeup) glass+=vec3(0.,.39,.52)*left*bell(z/.052)*bell(v/.4);
      float arc=bell((v-.08)/.44)*smoothstep(.8,.99,u);
      float glint=bell((v-.99)/.13)*bell((u+.24)/.38);
      vec3 edge=mix(vec3(.54,.56,.62),vec3(1.),clamp(arc+glint+.57*max(v,0.),0.,1.));
      if(!closeup) edge+=.55*pow(abs(v),5.)-.26*max(0.,u);
      edge=mix(edge,blue*1.12,left*(1.-smoothstep(.31,.93,abs(v))));
      edge+=vec3(-.08,.04,.12)*left+vec3(.16,.05,-.11)*glint;
      glass=mix(glass,edge,rim*(closeup?.42:.82));
      if(compact) opacity=mix(.15+.27*bell(z/.2),1.,max(rim,stripe));
    }
    glass+=style.z*.065*bell((p.x-style.y)/(.33*lens.y))*bell((v+.55)/.5);
    vec3 thumb=mix(compact?vec3(1.):vec3(.885),glass,clear);
    float a=cover*mix(1.,opacity,clear);
    result=mix(result,thumb,a);
    alpha+=a*(1.-alpha);
  }
  color=vec4(result,alpha);
}`;function wt(t,e=0){if(t==="spectrum"){let n=e/60;return{left:96+16*n,right:875+25*n,y:117+14*n,slope:-.004+.067*n,thickness:65,inset:46,scale:1,sceneHeight:216,extension:7}}return t==="close"?{left:-60,right:1020,y:258,slope:0,thickness:59,inset:330,scale:3.44,sceneHeight:510,extension:12}:t==="compact"?{left:76,right:884,y:108,slope:0,thickness:23,inset:84,scale:1.85,sceneHeight:216,extension:12}:{left:94,right:860,y:263,slope:0,thickness:17.2,inset:39,scale:1,sceneHeight:510,extension:29}}function Mt(t){return[t.left+t.inset,t.right-t.inset]}function $t({x:t,lift:e=0,clear:n=0,stretch:i=0}){return{x:t,lift:e,clear:n,stretch:i,vx:0,vlift:0,vclear:0,vstretch:0}}function me(t,e,n){let[i,o]=Mt(t),r=R(e,i,o),a=t.extension;return n?r:r+a*Math.tanh((e-r)*.48/a)}function ge(t,e,n,i,o){function r(a,l,h,s){let u="v"+a;o||B(t,a,u,l,h,s,i),(o||Math.abs(t[a]-l)<1e-4&&Math.abs(t[u])<.005)&&(t[a]=l,t[u]=0)}r("x",e,n?3600:870,n?111:53),r("lift",+n,n?1030:770,n?37:46),r("clear",+n,n?1460:810,n?68:44),r("stretch",n&&!o?Math.min(1,Math.abs(t.vx)/390):0,680,35)}function Nt(t,e){let{x:n,lift:i,clear:o,stretch:r}=t,a=e==="spectrum",l=e==="close",h=wt(e).scale,s=a?100+84*i+8*r:(78+(l?36.5:43)*i+26*r)*h,u=a?66+50*i-6*r:(50+(l?24.4:33)*i-12*r)*h;return{x:n,lift:i,clear:o,width:s,height:u}}function Ze(t,e){let n=t.getContext("2d");return(i,o)=>{let{left:r,right:a,thickness:l,y:h,slope:s,sceneHeight:u}=i,{x:d,width:m,height:p,lift:v,clear:g}=o;n.setTransform(t.width/960,0,0,t.height/u,0,0),n.clearRect(0,0,960,u),e!=="compact"&&(n.fillStyle="#bebec2",n.fillRect(0,0,960,u)),n.save(),n.transform(1,s,0,1,0,h-(a+r)*s/2),n.lineWidth=l,n.lineCap="round";let x=(y,E)=>{n.beginPath(),n.moveTo(r+l/2,0),n.lineTo(y,0),n.strokeStyle=E,n.stroke()};if(e==="spectrum"){let y=n.createLinearGradient(r,0,a,0);["#299ace","#423d8d","#be197d","#cd3037","#e3d73c","#37a249"].forEach((E,k)=>y.addColorStop(k/5,E)),x(a-l/2,y)}else x(a-l/2,"#48506035"),x(d,"#016bbd");n.translate(d,e==="spectrum"?-34*v:0),n.beginPath(),n.roundRect(-m/2,-p/2,m,p,p/2),n.shadowColor="#17192750",n.shadowOffsetY=7,n.shadowBlur=10,n.fillStyle=`rgba(255,255,255,${1-.87*g})`,n.fill(),n.lineWidth=3*i.scale,n.strokeStyle="#ffffffbc",n.stroke(),n.restore()}}function tn(t,e){let n=t.getContext("webgl2",{depth:!1,antialias:!1});if(!n)throw new Error("WebGL 2 unavailable");let i=at(n,pe),o=s=>n.getUniformLocation(i,s),r=o("scene"),a=o("rail"),l=o("lens"),h=o("style");return n.useProgram(i),n.uniform1i(o("mode"),["blue","spectrum","close","compact"].indexOf(e)),(s,u,d)=>{n.viewport(0,0,t.width,t.height),n.uniform4f(r,t.width,s.sceneHeight,s.scale,u.lift),n.uniform4f(a,s.left,s.right,s.y,s.slope),n.uniform4f(l,u.x,u.width,u.height,u.clear),n.uniform3f(h,s.thickness,d??0,+(d!=null)),n.drawArrays(n.TRIANGLES,0,3)}}function Wt(t,{view:e="compact",timeline:n,pose:i,fallback:o}={}){let r=t.parentElement,a=matchMedia("(prefers-reduced-motion: reduce)"),l=new AbortController,h=(S,L,N)=>S.addEventListener(L,N,{signal:l.signal}),s=Number(t.min||0),u=Number(t.max||100)-s;if(!(u>0))throw new RangeError("Range maximum must be greater than minimum.");let d=wt(e),[m,p]=Mt(d),v=()=>m+(t.valueAsNumber-s)/u*(p-m),g=$t({x:v()}),x,y,E,k,C,_=!0,F=!1,f=document.createElement("canvas");f.setAttribute("aria-hidden","true"),r.prepend(f);function D(){_=!0,E||(k=performance.now(),E=requestAnimationFrame(X))}function T(){let S=f.cloneNode();f.replaceWith(S),f=S,C=Ze(f,e),o?.(),D()}try{C=tn(f,e),h(f,"webglcontextlost",T)}catch(S){console.warn("Slider: using Canvas 2D.",S),T()}function P(S,L){let N=t.value;t.valueAsNumber=s+u*R((S-m)/(p-m),0,1),L&&N!==t.value&&t.dispatchEvent(new Event("input",{bubbles:!0}))}function b(S){let L=f.getBoundingClientRect();return(S.clientX-L.left)*960/L.width}function A(S){if(x?.id!==S.pointerId)return;x.touch=b(S);let L=x.touch-x.offset;P(L,!0),x.target=me(d,L,a.matches),D()}h(r,"pointerdown",S=>{if(x||!S.isPrimary||S.button!==0||t.disabled)return;S.preventDefault(),t.focus({preventScroll:!0}),n?.interact(),r.setPointerCapture(S.pointerId);let L=b(S)-g.x,N=Nt(g,e);x={id:S.pointerId,before:t.value,offset:Math.abs(L)<=N.width/2?L:0},A(S)}),h(r,"pointermove",A);function z(S){if(!x||S.pointerId!=null&&x.id!==S.pointerId)return;let{before:L}=x;if(S.type==="pointerup"&&A(S),x=null,t.value!==L){let N=S.type==="pointerup";N||(t.value=L),t.dispatchEvent(new Event(N?"change":"input",{bubbles:!0}))}D()}for(let S of["pointerup","pointercancel","lostpointercapture"])h(r,S,z);h(window,"blur",z),h(document,"visibilitychange",S=>{document.hidden&&z(S)}),h(t,"input",()=>{n?.interact(),D()});let I=new ResizeObserver(D);I.observe(r);function X(S){let L=R((S-k)/1e3,0,.05);k=S;let N=n?.advance(S),H;if(n&&!n.live)F=!1,x=null,(_||N!==y)&&(d=wt(e,N),[m,p]=Mt(d),H=i(N,e),g=$t(H),P(H.x,!1)),y=N;else if(_||F){y=null;let U=x?.target??v(),V=!!x;ge(g,U,V,L,a.matches),F=g.x!==U||g.lift!==+V||g.clear!==+V||!!g.stretch,H=Nt(g,e)}if(H){if(_){let U=Math.max(1,Math.round(f.clientWidth*Math.min(devicePixelRatio,2))),V=Math.round(U*d.sceneHeight/960);(f.width!==U||f.height!==V)&&(f.width=U,f.height=V)}C(d,H,x?.touch)}_=!1,E=n||F?requestAnimationFrame(X):null}return D(),()=>{l.abort(),I.disconnect(),cancelAnimationFrame(E),f.remove()}}var xe=`#version 300 es
precision highp float;
out vec4 color;
uniform vec2 resolution;
uniform vec4 thumb; // center, full size in track coordinates
uniform vec4 material; // clarity, green, light appearance, close-up
uniform vec3 contact;
uniform float held;

float capsule(vec2 p, vec2 wh) {
  p.x = max(abs(p.x) - .5 * (wh.x - 1.23*wh.y), 0.) / 1.23;
  vec2 v = pow(abs(p),vec2(2.28));
  return pow(v.x+v.y,1./2.28) - wh.y * .5;
}

void main() {
  vec2 p = (gl_FragCoord.xy / resolution - .5) * vec2(320.,-170.);
  float aa = max(.48, 197. / resolution.x);
  float clarity = clamp(material.x,0.,1.);
  float green = clamp(material.y,0.,1.);
  float light = material.z;
  float zoom = material.w;
  vec3 neutral = mix(vec3(34,33,36), vec3(217,218,226), light) / 255.;
  vec3 on = mix(vec3(41,203,80),mix(vec3(83,185,78),vec3(101,195,123),zoom),light);
  vec3 off = mix(vec3(80,80,84),vec3(157,158,163),light);
  vec3 track = mix(off,on,green) / 255.;
  vec2 q = p - thumb.xy;
  float d = capsule(q,thumb.zw);
  float t = capsule(p,vec2(189,84));
  float mask = 1.-smoothstep(-aa,aa,t);
  float cover = 1.-smoothstep(-aa,aa,d);
  float shade = max(0.,capsule(q-vec2(0,12),thumb.zw));
  float shadow = clarity * mix(.28,.16,light) * exp(-shade*shade/390.);
  shadow *= (1.-smoothstep(150.,160.,abs(p.x)))*(1.-smoothstep(76.,85.,abs(p.y)));
  float alpha = mask + shadow * (1.-mask);
  vec3 base = track * mask * (1.-shadow*.43);
  vec3 white = mix(vec3(1),vec3(.88,.88,.89),light);
  if (cover > 0. && clarity > 0.) {
    vec2 n = normalize(vec2(sign(q.x)*max(0.,abs(q.x)-.5*(thumb.z-thumb.w)),q.y)+.0001);
    float depth = max(0.,-d);
    float haze = 1.-smoothstep(.43,1.08,clarity);
    // Ray footprint on the track plane. At the steep bevel it turns
    // back toward the center, returning a fine image of the green track.
    float rim = exp(-depth*.115);
    vec2 ray = q * mix(vec2(1.06,1.19),vec2(1.08,1.08),light)
      + thumb.xy * .97;
    ray += n * vec2(4.,6.) * rim;
    float nearSide = mix(1.-smoothstep(-3.,9.,-thumb.x),1.-smoothstep(-3.,9.,thumb.x),smoothstep(-28.,28.,q.x));
    float radius = mix(1.6,.4,light) + 23.*haze + .65*aa - .95*held;
    float dist = capsule(ray,vec2(189,84)) + 22.*haze;
    float dy = abs(q.y)-42.;
    float fold = 57.+14.*light-abs(q.x)-(.128-.048*light)*dy*dy;
    float cut = abs(q.y)-35.-light*3.+held*2.;
    float join = max(0.,1.-abs(cut-fold)/12.);
    float curled = min(cut,fold)-3.*join*join;
    dist = mix(dist,curled,nearSide*smoothstep(.86,.99,clarity)*smoothstep(17.,34.,abs(q.y)));
    float inside = 1.-smoothstep(-radius,radius,dist);
    float returnWidth = mix(2.4,2.2,light) *
      (1.-(1.-light)*smoothstep(16.,26.,abs(thumb.x))*green*abs(n.x));
    returnWidth += (1.-light)*abs(n.x)*6.*(1.-smoothstep(13.,20.,abs(thumb.x)));
    returnWidth *= 1.-held*(.33+.36*abs(n.x));
    float band = (1.-smoothstep(returnWidth-aa-.6,returnWidth+aa,depth)) * smoothstep(.91,.99,clarity);
    float outer = smoothstep(5.,52.,abs(thumb.x))*smoothstep(-36.,24.,sign(thumb.x)*q.x);
    band *= 1.-held*(.14+.82*outer);
    vec3 lens = mix(neutral,track,max(inside,band));
    float top = exp(-pow(abs((q.y+35.)/23.),2.));
    float side = exp(-pow(abs(depth-14.)/14.,2.));
    float falloff = .18*top + .14*side + .05*q.x/94. + (.03+.065*green)*(1.-light);
    falloff *= .50+.50*inside;
    lens *= 1.-falloff;
    lens += mix(.066,.019,light) * (1.-.55*side);
    lens += .053*rim;
    float arc = pow(abs(dot(n,normalize(vec2(.62,.785)))),9.);
    float edge = 1.-smoothstep(.15,1.85+aa,depth);
    lens += edge * mix(.16*abs(n.y),.045+.82*arc,light);
    lens *= 1.-edge*(1.-light)*.72*abs(n.x);
    lens *= 1.-held*.44*edge*abs(n.x);
    lens += held*.025*green*inside*(1.-top);
    lens += light*.22*arc*rim*rim;
    vec2 delta = (p-contact.xy)/39.;
    lens += .065*contact.z*exp(-dot(delta,delta));
    float scatter = (1.-smoothstep(.28,.58,clarity))*(1.-light);
    lens = mix(lens,mix(neutral,track,1.-smoothstep(-12.,56.,q.x)),scatter);
    white = mix(white,lens,clarity);
  }
  color = vec4(mix(base,white,cover),mix(alpha,1.,cover));
}`;function Ht({x:t,lift:e,stretch:n=0,hold:i=0},o){let r=i*n;return{x:(t-.5)*(66-19*e*(1-i)),y:0,width:111+(o?74:77)*e-12*i*e+n,height:72+(o?48:43)*e-.65*r}}function Gt(t){return{x:+t,green:+t,lift:0,clear:0,stretch:0,hold:0,vx:0,vgreen:0,vlift:0,vclear:0,vstretch:0,vhold:0}}function ve(t,e){let n=t-.5,i=R((Math.abs(n)-.5)*2,0,.999),r=(i?Math.sign(n)*(.5+Math.atanh(i)/1.6):n)+e/66;return Math.abs(r)<=.5?r+.5:.5+Math.sign(r)*(.5+.5*Math.tanh((Math.abs(r)-.5)*1.6))}function en(t,e,n,i){let o=+(t.x>=.5);if(i){t.green=o,t.vgreen=t.stretch=t.vstretch=0;return}let r=o?12:21;B(t,"green","vgreen",o,r*r,2*r,n);let a=R((Math.abs(t.x-.5)-.65)*4,0,1),l=Math.min(7,Math.abs(e)*1.04);B(t,"stretch","vstretch",l-a*(5-.65*l),230,16,n)}function nn(t,e,n,i){if(i){t.lift=t.clear=+e,t.vlift=t.vclear=0;return}B(t,"lift","vlift",+e,e?1030:380,e?37:32,n),B(t,"clear","vclear",+e,e?1460:250,e?68:28,n);for(let o of["lift","clear"]){let r="v"+o;Math.abs(t[o]-e)<1e-4&&Math.abs(t[r])<.005&&(t[o]=+e,t[r]=0)}}function be(t,e,n,i){let{down:o,x:r,dragging:a=!1}=e;function l(h,s,u,d){let m="v"+h;i||B(t,h,m,s,u,d,n),(i||Math.abs(t[h]-s)<1e-4&&Math.abs(t[m])<.005)&&(t[h]=s,t[m]=0)}l("hold",+a,1e3,57),nn(t,o,n,i),l("x",r,a?1800:320,a?76:29),a?en(t,t.vx,n,i):(l("green",R(r,0,1),175,30),l("stretch",i?0:Math.min(5,Math.abs(t.vx)*.8),900,50))}function on(t,e){let n=document.createElement("span"),i=document.createElement("span");t.append(n,i);for(let o of[n,i])o.style.cssText="position:absolute;pointer-events:none;border-radius:999px;transform:translate(-50%,-50%);left:50%;top:50%";return n.style.width="100%",n.style.aspectRatio="189 / 84",i.style.backdropFilter="blur(2px)",(o,r)=>{let a=R(r.green,0,1),l=R(r.clear,0,1);n.style.background=`color-mix(in srgb, ${e?"#53b94e":"#29cb50"} ${a*100}%, ${e?"#9d9ea3":"#505054"})`,i.style.width=`${100*o.width/189}%`,i.style.aspectRatio=`${o.width} / ${o.height}`,i.style.left=`${50+100*o.x/189}%`,i.style.top=`${50+100*o.y/84}%`,i.style.background=`rgba(255,255,255,${1-.92*l})`,i.style.boxShadow=`inset 0 1px 2px rgba(255,255,255,${.85*l}),inset 0 -2px 3px rgba(255,255,255,${.6*l}),0 6px 15px rgba(0,0,0,${.28*l})`}}function rn(t,e,n,i){let o=document.createElement("canvas");o.setAttribute("aria-hidden","true"),o.style.cssText="position:absolute;pointer-events:none;left:50%;top:50%;width:169.3122%;height:auto;transform:translate(-50%,-50%)",t.append(o);let r,a;function l(){o.remove(),r=on(t,e),i?.(),a&&r(Ht(a,e),a)}try{let h=o.getContext("webgl2",{depth:!1,antialias:!1,alpha:!0});if(!h)throw new Error("WebGL 2 unavailable");let s=at(h,xe),u=x=>h.getUniformLocation(s,x),d=u("resolution"),m=u("thumb"),p=u("material"),v=u("contact"),g=u("held");h.useProgram(s),r=(x,y,E)=>{let k=Math.max(1,Math.round(o.clientWidth*Math.min(devicePixelRatio,2)));(o.width!==k||o.height!==Math.round(k*170/320))&&(o.width=k,o.height=Math.round(k*170/320),h.viewport(0,0,k,o.height)),h.uniform2f(d,k,o.height),h.uniform4f(m,x.x,x.y,x.width,x.height),h.uniform4f(p,y.clear,y.green,+e,+n),h.uniform1f(g,e?0:y.hold*y.lift),h.uniform3f(v,E?.x??0,E?.y??0,E?1:0),h.drawArrays(h.TRIANGLES,0,3)},o.addEventListener("webglcontextlost",l,{once:!0})}catch(h){console.warn("Switch: using CSS.",h),l()}return(h,s)=>{a=h,r(Ht(h,e),h,s)}}function Ot(t,{source:e="phone",timeline:n,pose:i,onChange:o,fallback:r}={}){let a=[...t.childNodes],l=matchMedia("(prefers-reduced-motion: reduce)"),h=rn(t,e==="studio"||e==="held",e==="held",r),s=Gt(t.getAttribute("aria-checked")==="true"),u=!!s.x,d,m=!1,p,v,g=0,x=!0,y=new AbortController,E={signal:y.signal},k;function C(){x=!0,k||(p=performance.now(),k=requestAnimationFrame(P))}let _=new ResizeObserver(C);_.observe(t);function F(b){b!==u&&(u=b,t.setAttribute("aria-checked",String(b)),(!n||n.live)&&o?.(b))}function f(b){if(!d||d.id!==b.pointerId)return;let A=b.clientX-d.start,{left:z,top:I,width:X,height:S}=t.getBoundingClientRect(),L=189/X;Math.abs(A)>Math.min(5,X*.035)&&(d.moved=!0),d.moved&&(d.target=ve(d.origin,A*L)),d.touch={x:(b.clientX-z-X/2)*L,y:(b.clientY-I-S/2)*L},C()}t.addEventListener("pointerdown",b=>{t.disabled||d||!b.isPrimary||b.button!==0||(n?.interact(),m=!1,g=0,t.setPointerCapture(b.pointerId),d={id:b.pointerId,start:b.clientX,origin:s.x,target:s.x,moved:!1,time:performance.now()},f(b))},E),t.addEventListener("pointermove",f,E);function D(b){!d||b.pointerId!=null&&d.id!==b.pointerId||(b.type==="pointerup"&&(f(b),F(d.moved?d.target>=.5:!u),!d.moved&&!l.matches&&(g=d.time+170)),m=!0,d=null,C())}for(let b of["pointerup","pointercancel","lostpointercapture"])t.addEventListener(b,D,E);window.addEventListener("blur",D,E),document.addEventListener("visibilitychange",b=>{document.hidden&&D(b)},E),t.addEventListener("click",b=>{!d&&(!m||!b.detail)&&(n?.interact(),F(!u),g=l.matches?0:performance.now()+170,C()),m=!1},E);function T(){return s.clear||s.lift||s.x!==+u||s.green!==+u||s.stretch||s.hold}function P(b){let A=R((b-p)/1e3,0,.05);p=b;let z=n?.advance(b);if(n&&!n.live)g=0,d=null,(v!==z||x)&&(Object.assign(s,Gt(!1),i(z,e)),F(s.x>=.5),x=!0),v=z;else{v=null;let I=!!d||b<g;(x||I||T())&&(be(s,{down:I,dragging:!!d,x:d?.target??+u},A,l.matches),x=!0)}x&&h(s,d?.touch),x=!1,k=n||d||b<g||T()?requestAnimationFrame(P):null}return C(),()=>{y.abort(),_.disconnect(),cancelAnimationFrame(k),t.replaceChildren(...a)}}var an=444,et=(t,e=0)=>589.5+(t-2)*(194+7*e),ye=(t,e=1)=>R(Math.round((t-589.5)/(194+7*e))+2,0,4);function we(t,e=!1,n=et(0,1),i=et(4,1)){let o=R(t,n,i);return e?o:o+31*Math.tanh((t-o)/68)}function Me(t=0){return{x:et(t),lift:0,strain:0,speed:0,vx:0,vlift:0,vstrain:0}}function Ee(t,e,n,i,o,r=!1){function a(s,u,d,m){let p="v"+s;o||B(t,s,p,u,d,m,i),(o||Math.abs(t[s]-u)<.001&&Math.abs(t[p])<.01)&&(t[s]=u,t[p]=0)}let l=n||r&&!o;a("lift",+l,l?520:360,l?33:27),a("x",e,n?2350:320,n?90:33);let h=n&&!o?Math.abs(t.vx):0;t.speed=n?t.speed+(h-t.speed)*-Math.expm1(-i/.19):0,(o||t.speed<.01)&&(t.speed=0),a("strain",R((h-t.speed)/1100,-.8,1.25),n?235:490,n?15:36)}function Yt({x:t,lift:e,strain:n}){let i=R(n,-.8,1)*R(e*1.6,0,1);return{x:t,y:an,width:253+62*e+40*i,height:162+55*e-44*i,barWidth:1053+42*e,barHeight:186+8*e,lift:e}}function Et(t,{paint:e,onChange:n,timeline:i,pose:o,uniform:r=!1}){let a=[...t.querySelectorAll("button")],l=a.length,h=(b,A)=>r?Math.max(0,Math.min(l-1,Math.round((b-et(0))/194))):ye(b,A),s=(b,A)=>et(b,r?0:A),u=matchMedia("(prefers-reduced-motion: reduce)"),d=new AbortController,m=(b,A,z)=>b.addEventListener(A,z,{signal:d.signal}),p=Math.max(0,a.findIndex(b=>b.hasAttribute("aria-current"))),v=Me(p),g,x,y,E,k=!0,C=0;function _(b,A=!1){let z=p!==b;p=b,a.forEach((I,X)=>{X===p?I.setAttribute("aria-current","page"):I.removeAttribute("aria-current")}),z&&A&&(v.lift<.65&&(C=performance.now()+120),n?.(b)),k=!0,F()}function F(){E||(y=performance.now(),E=requestAnimationFrame(f))}function f(b){let A=Math.min(.08,Math.max(.001,(b-y)/1e3));y=b;let z=i?.advance(b);if(i&&!i.live)z!==x&&(g=null,C=0,x=z,v=o(z),_(v.page));else{x=void 0;let{x:I,lift:X,strain:S}=v;Ee(v,g?.target??et(p),!!g,A,u.matches,b<C),k||=I!==v.x||X!==v.lift||S!==v.strain}k&&e(Yt(v),p),k=!1,E=i||v.vx||v.vlift||v.vstrain||g?requestAnimationFrame(f):0}function D(b){let A=t.getBoundingClientRect(),z=(b.clientX-A.left)/A.width;return r?et(0)+(z*l-.5)*194:z*1179}function T(b){if(g?.id!==b.pointerId)return;let A=D(b);!g.moved&&Math.abs(A-g.start)<9||(g.moved=!0,g.target=we(g.origin+A-g.start,u.matches,s(0,1),s(l-1,1)))}m(t,"pointerdown",b=>{if(g||!b.isPrimary||b.button!==0||!b.target.closest("button"))return;b.preventDefault(),i?.interact(),C=0,t.setPointerCapture(b.pointerId);let A=D(b),z=h(A,v.lift),X=v.lift>.3&&Math.abs(A-v.x)<Yt(v).width/2?v.x:s(z,1);g={id:b.pointerId,start:A,target:X,origin:X},F()}),m(t,"pointermove",T);function P(b){if(!g||b.pointerId!=null&&b.pointerId!==g.id)return;let A=b.type==="pointerup";A&&T(b);let{target:z,id:I}=g;g=null,t.hasPointerCapture(I)&&t.releasePointerCapture(I),A&&_(h(z,1),!0),F()}for(let b of["pointerup","pointercancel","lostpointercapture"])m(t,b,P);return m(window,"blur",P),m(document,"visibilitychange",b=>{document.hidden&&P(b)}),m(window,"keydown",b=>{b.key==="Escape"&&P(b)}),a.forEach((b,A)=>{m(b,"click",z=>{z.detail||g||(i?.interact(),_(A,!0))}),m(b,"keydown",z=>{let I=a.length,X={ArrowRight:(A+1)%I,ArrowLeft:(A+I-1)%I,Home:0,End:I-1}[z.key];X==null||g||(z.stopPropagation(),z.preventDefault(),i?.interact(),a[X].focus({preventScroll:!0}),_(X,!0))})}),_(p),{refresh(){k=!0,F()},destroy(){d.abort(),cancelAnimationFrame(E)}}}var ke=`#version 300 es
precision highp float;
uniform sampler2D backdrop, ink;
uniform vec4 lens;
uniform vec2 bar;
uniform float lift;
uniform bool transparent;
out vec4 color;
const vec2 size=vec2(1179.,600.);

vec3 capsule(vec2 p,vec2 extent) {
  float h=extent.y*.5;
  p.x-=clamp(p.x,h-extent.x*.5,extent.x*.5-h);
  float r=length(p);
  return vec3(h-r,p/max(.01,r));
}
vec3 scene(vec2 p,float lod) {
  return textureLod(backdrop,p/size,lod).rgb;
}
float mark(vec2 p,float magnify,float blur) {
  float pitch=194.+7.*lift;
  float i=clamp(round((p.x-589.5)/pitch),-2.,2.);
  vec2 local=p-vec2(589.5+pitch*i,lens.y);
  vec2 uv=vec2(589.5+194.*i,100.)+local/(1.+.04*lift+.164*magnify);
  return textureLod(ink,uv/vec2(1179.,200.),blur).a;
}
vec3 material(vec2 p,vec3 field,float raised) {
  float t=1.-smoothstep(0.,46.,field.x);
  vec2 q=p-field.yz*(t*42.);
  vec3 sharp=scene(q,mix(2.1,1.4,raised));
  vec3 blur=scene(q,5.35);
  float warm=smoothstep(.01,.27,blur.r-blur.g);
  float cool=smoothstep(.01,.17,blur.b-blur.r);
  vec3 c=mix(blur,sharp,.25+.30*raised+.18*t);
  float neutral=min(c.r,min(c.g,c.b));
  c=(c-neutral)*(.85-.53*cool)+min(neutral,.11)+max(0.,neutral-.11)*(.29+.14*warm-.12*cool);
  c.g+=cool*(c.b-c.g)*.42;
  c+=vec3(.126,.127,.136)+raised*.052*smoothstep(.0,.11,blur.r);
  c+=warm*vec3(.15,.015,.05)+raised*vec3(.14,.06,.08)*max(0.,blur.r-blur.g);
  c+=pow(abs(field.z),5.)*(.055*t+.28*exp(-.37*abs(field.x)));
  return c;
}
void main() {
  vec2 p=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
  vec3 base=scene(p,0.);
  vec3 b=capsule(p-vec2(589.5,lens.y),bar);
  vec2 stretch=vec2(lens.z/(253.+62.*lift),lens.w/(162.+55.*lift));
  vec3 f=capsule((p-lens.xy)/stretch,lens.zw/stretch);
  float h=clamp(lift,0.,1.);
  float inside=smoothstep(-1.,1.,f.x);
  float glass=smoothstep(-1.,1.,b.x);
  if (glass+inside==0.) {
    color=transparent ? vec4(0.) : vec4(base,1.);
    return;
  }
  vec3 plate=material(p,b,h);
  float shadow=exp(-max(0.,-f.x)*.11)*h;
  float white=mark(p,0.,0.);
  vec3 result=mix(base,mix(plate*(1.-.18*shadow),vec3(1.),white),glass);
  if (inside>0.) {
    vec3 blue=vec3(.03,.57,1.)+vec3(.24,.05,0.)*smoothstep(.12,.24,plate.r)+vec3(.18,.24,0.)*max(0.,plate.r-.22);
    vec3 rest=mix(plate*vec3(.55,.54,.58),blue,white);
    if (h>0.) {
      // The near edge folds the bar back over the background, including its glyphs.
      float d=max(0.,f.x);
      float edge=1.-smoothstep(0.,36.,d);
      vec2 normal=f.yz;
      vec2 q=p+normal*(32.*exp(-.28*d)-24.*edge)*vec2(1.,min(1.,stretch.y*stretch.y));
      vec2 split=normal*(4.5*edge);
      float blur=.55+2.1*edge;
      vec3 glyph=vec3(mark(q+split,h,blur),mark(q,h,blur),mark(q-split,h,blur));
      vec2 rim=p+normal*(d*.7+mix(7.,-6.,max(0.,normal.y)));
      vec2 spread=vec2(5.,2.)*edge;
      vec3 folded=vec3(scene(rim+spread,2.75).r,scene(rim,2.75).g,scene(rim-spread,2.75).b);
      folded=mix(folded,scene(rim,3.8),.24);
      vec3 band=vec3(smoothstep(-1.,4.,b.x-6.+normal.x*7.),
                     smoothstep(-1.,4.,b.x-6.),smoothstep(-1.,4.,b.x-6.-normal.x*7.));
      vec3 surface=mix(folded,plate,band);
      vec3 raised=mix(surface,blue+vec3(.09,.12,0.),glyph*(1.-.2*edge));
      raised*=1.-.58*exp(-.42*d);
      raised+=vec3(.24,.25,.29)*exp(-abs(d-3.)*.75)*abs(normal.y);
      rest=mix(rest,raised,h);
    }
    result=mix(result,rest,inside);
  }
  float alpha=transparent ? max(glass,inside) : 1.;
  color=vec4(result*alpha,alpha);
}`;function Se(t,e,n=!0){let i=t.getContext("webgl2",{alpha:n,antialias:!1,depth:!1});if(!i)throw new Error("WebGL 2 unavailable");let o=at(i,ke);i.useProgram(o);let r=p=>i.getUniformLocation(o,p),a=r("bar"),l=r("lens"),h=r("lift");i.uniform1i(r("transparent"),+n);function s(p,v){i.activeTexture(i.TEXTURE0+p),i.bindTexture(i.TEXTURE_2D,i.createTexture()),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_S,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_T,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.LINEAR_MIPMAP_LINEAR),i.uniform1i(r(v),p)}let u=p=>i.texImage2D(i.TEXTURE_2D,0,i.RGBA,i.RGBA,i.UNSIGNED_BYTE,p);s(1,"ink"),u(e),i.generateMipmap(i.TEXTURE_2D),s(0,"backdrop");let d,m=(p,v)=>{d!==v&&(u(v),i.generateMipmap(i.TEXTURE_2D),d=v),i.uniform2f(a,p.barWidth,p.barHeight),i.uniform4f(l,p.x,p.y,p.width,p.height),i.uniform1f(h,p.lift),i.drawArrays(i.TRIANGLES,0,3)};return m.invalidate=()=>{d=null},m}var ft=47,mt=3e4/1001,sn=[[0,229,531,139,204],[1,227,534,142,204.5],[4,216,548,158,206],[7,209,557,168,207],[8,212,560,170,207],[9,225,568,170,207],[10,244,582,168,207],[11,264,600,165,207],[12,277,620,163,207],[13,298,634,158,206],[15,347,655,136,204],[17,381,669,119,203],[20,411,682,107,201],[22,418,690,106,200],[24,413,695,114,201],[27,411,697,130,202],[29,410,693,141,203],[31,408,689,147,204],[34,405,685,150,204],[38,405,683,148,204],[42,406,683,143,204],[47,407,684,140,203]],ln=[[11,286,400,93,207],[12,269,400,116,207],[13,261,406,114,205],[14,248,404,117,205],[15,215,391,128,205],[17,149,335,139,205],[19,94,286,151,204],[21,57,248,157,204],[23,41,217,158,203],[24,38,209,155,202],[25,38,201,151,202],[27,43,193,147,202]],cn=[[11,346,452,80,207],[13,305,437,107,205],[15,285,427,132,206],[17,257,422,139,206],[20,228,406,154,205],[23,216,392,176,204],[24,213,390,179,204],[25,211,388,178,203],[27,212,388,170,203]],Ae=[[11,0,0],[13,49,56],[15,64,64],[17,64,57],[19,70,52],[21,64,46],[23,56,40],[24,53,38],[27,35,32],[29,21,23],[30,13,16],[31,6,8],[32,0,0]],hn=[[0,0],[1,.08],[3,.39],[5,.61],[9,.78],[12,.94],[15,.79],[17,.61],[20,.41],[23,.22],[27,.075],[32,.013],[36,0]];function ht(t,e,n){let i=1;for(;i<t.length-1&&t[i][0]<e;)i++;let o=t[i-1],r=t[i],a=t[i-2]??o,l=t[i+1]??r,h=r[0]-o[0],s=R((e-o[0])/h,0,1),u=h*(r[n]-a[n])/(r[0]-a[0]),d=h*(l[n]-o[n])/(l[0]-o[0]);return o[n]+s*s*(3-2*s)*(r[n]-o[n])+s*(1-s)*((1-s)*u-s*d)}function Vt(t,e,n){let i=ht(e,n,1),o=ht(e,n,2);t.x=(i+o)/2,t.w=o-i,t.h=ht(e,n,3),t.y=ht(e,n,4)}function Te(t,e,n,i){let o=(t.h+e.h)/4,r=(e.x-t.x-(t.w+e.w)/2)/2,a=4*(Math.hypot(o+r,n)-o);return Math.max(0,a-14*Math.max(0,i-31.25))}function kt(t,e,n,i){if(t=R(t,0,ft),Vt(i,sn,t),e.enabled=n.enabled=t>=11,Vt(e,ln,t),Vt(n,cn,t),t>27){let o=(t-27)/mt;e.vx=8,e.vw=-110,e.vh=-82,e.vy=0,n.vx=25,n.vw=-135,n.vh=-180,n.vy=0,B(e,"x","vx",140,68,10,o),B(e,"w","vw",134,66,13,o),B(e,"h","vh",135,64,15,o),B(e,"y","vy",204,60,12,o),B(n,"x","vx",308,74,12,o),B(n,"w","vw",133,75,11,o),B(n,"h","vh",134,84,12,o),B(n,"y","vy",204,60,12,o)}return n.neck=ht(Ae,t,1),i.neck=ht(Ae,t,2),n.mergeRadius=Te(e,n,n.neck,t)+14*R(1-Math.abs(t-16)/4,0,1),i.mergeRadius=Te(n,i,i.neck,t),ht(hn,t,1)}function St(t,e){t.dispatchEvent(new CustomEvent("glasschange",{bubbles:!0,detail:{value:e}}))}function jt(t,{background:e}={}){let n=[...t.querySelectorAll(":scope > button")],i=n.length;if(i<2||i>6||t.querySelectorAll("button").length!==i)throw new TypeError("Use 2\u20136 direct button children for glass tabs.");let o=document.createElement("span");o.className="lg-selection",o.setAttribute("aria-hidden","true");let r=n.map(d=>{let m=document.createElement("span");return m.className="lg-ink",m.textContent=d.textContent,d.dataset.icon&&(m.dataset.icon=d.dataset.icon),o.append(m),m});t.append(o);let a,l=document.createElement("canvas"),h;function s(){a=null,l.remove(),t.classList.remove("lg-optical"),o.hidden=!1,h?.refresh()}if(i===5&&e){let d=document.createElement("canvas");d.width=l.width=1179,d.height=200,l.height=600,l.setAttribute("aria-hidden","true");let m=d.getContext("2d");m.textAlign="center",m.textBaseline="middle",n.forEach((p,v)=>{let g=et(v),x=p.dataset.icon;x&&(m.font="65px system-ui",m.fillText(x,g,72,130)),m.font="600 31px system-ui",m.fillText(p.textContent.trim(),g,x?147:100,154)});try{a=Se(l,d),l.addEventListener("webglcontextlost",s,{once:!0}),t.classList.add("lg-optical"),t.prepend(l),o.hidden=!0}catch{s()}}h=Et(t,{uniform:!0,onChange:d=>St(t,d),paint(d,m){if(a)try{a(d,typeof e=="function"?e(m):e);return}catch{s()}let p=(d.x-et(0))/194+.5,v=.96*d.width/253;o.style.left=`${p*100/i}%`,o.style.width=`${v*100/i}%`,o.style.height=`${86*d.height/162}%`,o.style.setProperty("--lift",R(d.lift,0,1)),r.forEach((g,x)=>{g.style.left=`${50+(x+.5-p)*100/v}%`,g.style.width=`${100/v}%`})}});function u(){a?.invalidate(),h.refresh()}return t.addEventListener("glassrefresh",u),()=>{t.removeEventListener("glassrefresh",u),l.removeEventListener("webglcontextlost",s),h.destroy(),h=null,s(),o.remove()}}function Re(t,e){let n=[...t.querySelectorAll(":scope > button")];if(n.length!==3)throw new TypeError("Use two actions and a toggle button for a glass toolbar.");let i=n[2],o=matchMedia("(prefers-reduced-motion: reduce)"),r=n.map(y=>[y.style.cssText,y.hidden,y.inert,y.getAttribute("aria-expanded")]),a=[{},{},{enabled:!0}],l=Symbol(),h=n.map((y,E)=>e(y,{group:l,type:E===2?"capsule":"ellipse",polished:!0})),s=0,u=!1,d,m;function p(){let y=kt(s,...a),E=t.clientWidth/768;n.forEach((k,C)=>{let _=a[C];k.hidden=!_.enabled,C<2&&(k.inert=!u||s<24),k.style.left=`${_.x*100/768}%`,k.style.top=`${50+(_.y-204)*100/178}%`,k.style.width=`${_.w*100/768}%`,k.style.height=`${_.h*100/178}%`});for(let[k,C]of h.entries()){let _=a[k];C.sync({energy:y,mergeRadius:(_.mergeRadius??0)*E,neck:(_.neck??-1)*E})}}function v(y){let E=Math.max(0,y-m)*mt*3/1e3;m=y,s=o.matches?u?ft:0:R(s+(u?E:-E),0,ft),p(),s!==(u?ft:0)&&(d=requestAnimationFrame(v))}function g(){u=!u,i.setAttribute("aria-expanded",String(u)),cancelAnimationFrame(d),m=performance.now(),d=requestAnimationFrame(v),St(t,u)}i.setAttribute("aria-expanded","false"),i.addEventListener("click",g);let x=new ResizeObserver(p);return x.observe(t),p(),()=>{x.disconnect(),cancelAnimationFrame(d),i.removeEventListener("click",g),n.forEach((y,E)=>{h[E].destroy();let[k,C,_,F]=r[E];y.style.cssText=k,y.hidden=C,y.inert=_,F===null?y.removeAttribute("aria-expanded"):y.setAttribute("aria-expanded",F)})}}function Kt(t,e=window){let n=zt(),i=matchMedia("(prefers-reduced-motion: reduce)"),o=()=>Math.max(0,e===window?window.scrollY:e.scrollTop),r=o(),a,l;function h(u){let d=Ct(n,Math.max(0,(u-l)/1e3),i.matches);t.style.setProperty("--lg-collapse",d),l=u,a=n.value===n.target&&!n.velocity?0:requestAnimationFrame(h)}function s(){let u=o();Lt(n,u-r,u===0),r=u,a||(l=performance.now(),a=requestAnimationFrame(h))}return e.addEventListener("scroll",s,{passive:!0}),()=>{e.removeEventListener("scroll",s),cancelAnimationFrame(a),t.style.removeProperty("--lg-collapse")}}var ct=new WeakMap;function Pe(t){getComputedStyle(t).position==="static"&&t.classList.add("lg-relative")}function fn(t){let e=t.querySelector(":scope > [data-glass-source]"),n=document.createElement("canvas"),i=new Set,o=new AbortController,r;Pe(t);function a(){r?.destroy(),r=null,n.remove();for(let l of i)l.useCSS()}if(e?.matches("img,video,canvas")&&!(e.complete&&!e.naturalWidth)&&!e.error){n.className="lg-output",n.setAttribute("aria-hidden","true"),e.after(n);try{r=new pt(n,{background:e}),r.onSourceError=a;let l={once:!0,signal:o.signal};n.addEventListener("webglcontextlost",a,l),e.addEventListener("error",a,l);let h=0,s;r.beforeRender=(u,d)=>{if(h+=d,h<.08)return;let m=e.videoWidth??e.naturalWidth??e.width,p=e.videoHeight??e.naturalHeight??e.height;if(!m||!p||e.readyState<2||!r.width||!r.height)return;let v=Math.max(r.width/m,r.height/p);for(let g of i){if(!g.contrast)continue;let x=g.shape;if(!(!x.w||!x.h)){s??=Xt();try{let y=s(e,m/2+(x.x-r.width/2)/v,p/2+(x.y-r.height/2)/v,x.w/v,x.h/v),E=It(g.contrast,y,h,r.motion.matches)>.5;x.element.classList.toggle("lg-light",E),x.element.classList.toggle("lg-dark",!E)}catch{a();return}}}h=0}}catch{a()}}return{surface:(l,h)=>ze(l,h,i,()=>r),get renderer(){return r},destroy(){o.abort();for(let l of i)l.destroy();r?.destroy(),n.remove(),t.classList.remove("lg-relative")}}}function ze(t,e={},n,i=()=>null){let o=i();Pe(t),t.classList.add("lg-surface");let r=t.matches("button,a");r&&t.classList.add("lg-press");let a=Number(t.dataset.glassBlur),l={interactive:r,group:t.dataset.glassGroup||null,mergeRadius:0,blur:Number.isFinite(a)&&a>=0?a:.6,...e},h,s,u={contrast:t.hasAttribute("data-glass-contrast")?_t():null,useCSS(){t.classList.remove("lg-light","lg-dark"),h??=Bt(t,l)},sync(d){!u.shape||!i()||(Object.assign(u.shape,d),o.syncShape(u.shape))},destroy(){s?.(),n?.delete(u),h?.destroy(),u.shape&&i()?.removeShape(u.shape),t.classList.remove("lg-surface","lg-press","lg-relative","lg-light","lg-dark")}};return o&&o.shapes.length<16?u.shape=o.bindElement(t,l):u.useCSS(),u.shape||(u.contrast=null),s=se(t),n?.add(u),u}function un(t){let e=t.dataset.glass,i=ct.get(t.closest("[data-glass-scene]"))?.surface??ze;if(e==="menu")return Ut(t);if(e==="toolbar")return Re(t,i);if(e==="tabs"){let r=document.getElementById(t.dataset.glassBackdrop||"");return jt(t,{background:r})}if(e==="switch"){if(!t.matches("button[role=switch][aria-checked]"))throw new TypeError("Expected a switch button with aria-checked.");return Ot(t,{onChange:r=>St(t,r)})}if(e==="slider"||e==="spectrum"){let r=t.querySelector(":scope > input[type=range]");if(!r)throw new TypeError("Wrap a range input inside the glass slider.");let a=Wt(r,{view:e==="slider"?"compact":"spectrum"});return t.classList.add("glass-range"),()=>{a(),t.classList.remove("glass-range")}}let o=i(t);return()=>o.destroy()}function Qt(t,e){let n=[...t.querySelectorAll(e)];return t.matches?.(e)&&n.unshift(t),n}function At(t=document){for(let e of Qt(t,"[data-glass-scene]"))ct.has(e)||ct.set(e,fn(e));for(let e of Qt(t,"[data-glass]"))if(!ct.has(e))try{let n=un(e);e.classList.add("lg-ready");let i=e.hasAttribute("data-glass-minimize")?Kt(e):null;ct.set(e,{destroy(){i?.(),n(),e.classList.remove("lg-ready")}})}catch(n){console.warn("Opalwake: skipped a control.",n,e)}return()=>Le(t)}function dn(t){return ct.get(t)?.renderer??null}function Le(t=document){for(let e of Qt(t,"[data-glass],[data-glass-scene]").reverse())ct.get(e)?.destroy(),ct.delete(e)}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",()=>At(),{once:!0}):At();return De(pn);})();

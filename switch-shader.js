export const switchFragment = `#version 300 es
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
}`;

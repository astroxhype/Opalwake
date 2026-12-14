export const sliderFragment = `#version 300 es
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
}`;

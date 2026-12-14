export const tabFragment=`#version 300 es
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
}`;

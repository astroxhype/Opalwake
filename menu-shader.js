export const menuFragment=`#version 300 es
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
}`;

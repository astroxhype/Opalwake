import { clamp, spring } from './optics.js';

// Track and lens measurements in a 960-unit-wide crop of the reference sequence.
// x, width, height, clarity. The cut starts midway through the drag.
const release = [
  [510,144,73,1],[518,148,71,1],[527,150,70,1],[533,148,71,1],
  [537,144,73,1],[541,138,76,1],[545,132,79,1],[547,128,82,1],
  [548,125,83,1],[549,123,84,1],[550,122,83,1],[551,121,83,1],
  [552,115,79,.95],[553,105,71,.74],[554,98,65,.53],[555,92,60,.33],
  [556,86,56,.16],[556.5,82,53,.06],[557,79,51,0],[557,78,50,0]
];
const hueCenters = [426,474,522,565,603,635,661,681,695,704,711];

function interpolate(points, frame) {
  const f=clamp(frame,0,points.length-1), i=Math.floor(f);
  return points[i]+((points[i+1]??points[i])-points[i])*(f-i);
}

export function sliderTrack(view,frame=0) {
  if (view==='spectrum') {
    const t=frame/60;
    return {left:96+16*t,right:875+25*t,y:117+14*t,slope:-.004+.067*t,
      thickness:65,inset:46,scale:1,sceneHeight:216,extension:7};
  }
  if (view==='close') return {left:-60,right:1020,y:258,slope:0,thickness:59,inset:330,scale:3.44,sceneHeight:510,extension:12};
  if (view==='compact') return {left:76,right:884,y:108,slope:0,thickness:23,inset:84,scale:1.85,sceneHeight:216,extension:12};
  return {left:94,right:860,y:263,slope:0,thickness:17.2,inset:39,scale:1,sceneHeight:510,extension:29};
}

export function sliderBounds(track) {
  return [track.left+track.inset,track.right-track.inset];
}

export function sliderPose(frame,view) {
  if (view==='close') return {x:470,width:394,height:256,clear:1,lift:1};
  if (view==='spectrum') return {
    x:interpolate(hueCenters,frame/6),width:184-7*Math.sin(frame*.096),
    height:116,clear:1,lift:1
  };
  const [x,width,height,clear]=release[clamp(Math.round(frame),0,release.length-1)];
  return {x,width,height,clear,lift:frame<12 ? 1 : clamp((height-50)/33,0,1),
    stretch:clamp((width-121)/26,0,1)};
}

export function sliderMotion({x,lift=0,clear=0,stretch=0}) {
  return {x,lift,clear,stretch,vx:0,vlift:0,vclear:0,vstretch:0};
}

export function sliderTarget(track,raw,reduced) {
  const [min,max]=sliderBounds(track);
  const x=clamp(raw,min,max);
  const limit=track.extension;
  return reduced ? x : x+limit*Math.tanh((raw-x)*.48/limit);
}

export function stepSlider(s,x,down,dt,reduced) {
  function move(key,goal,k,d) {
    const v='v'+key;
    if (!reduced) spring(s,key,v,goal,k,d,dt);
    if (reduced || (Math.abs(s[key]-goal)<.0001 && Math.abs(s[v])<.005)) {
      s[key]=goal;
      s[v]=0;
    }
  }
  move('x',x,down?3600:870,down?111:53);
  move('lift',+down,down?1030:770,down?37:46);
  move('clear',+down,down?1460:810,down?68:44);
  move('stretch',down&&!reduced?Math.min(1,Math.abs(s.vx)/390):0,680,35);
}

export function sliderGeometry(s,view) {
  const {x,lift,clear,stretch}=s;
  const spectrum=view==='spectrum', zoom=view==='close', scale=sliderTrack(view).scale;
  const width=spectrum ? 100+84*lift+8*stretch : (78+(zoom?36.5:43)*lift+26*stretch)*scale;
  const height=spectrum ? 66+50*lift-6*stretch : (50+(zoom?24.4:33)*lift-12*stretch)*scale;
  return {x,lift,clear,width,height};
}

import { clamp, spring } from './optics.js';

export const barY=444;
export const tabCenter=(index,lift=0)=>589.5+(index-2)*(194+7*lift);
export const tabIndex=(x,lift=1)=>clamp(Math.round((x-589.5)/(194+7*lift))+2,0,4);

export function tabTarget(x,reduced=false,left=tabCenter(0,1),right=tabCenter(4,1)) {
  const limited=clamp(x,left,right);
  return reduced ? limited : limited+31*Math.tanh((x-limited)/68);
}

export function tabState(index=0) {
  return {x:tabCenter(index),lift:0,strain:0,speed:0,vx:0,vlift:0,vstrain:0};
}

export function stepTabs(s,target,held,dt,reduced,tapping=false) {
  function move(key,goal,k,d) {
    const v='v'+key;
    if (!reduced) spring(s,key,v,goal,k,d,dt);
    if (reduced || (Math.abs(s[key]-goal)<.001 && Math.abs(s[v])<.01)) {
      s[key]=goal;
      s[v]=0;
    }
  }
  const raised=held || (tapping && !reduced);
  move('lift',+raised,raised?520:360,raised?33:27);
  move('x',target,held?2350:320,held?90:33);
  // Speed changes load the lens. Braking reverses the strain before it relaxes.
  const speed=held&&!reduced?Math.abs(s.vx):0;
  s.speed=held ? s.speed+(speed-s.speed)*(-Math.expm1(-dt/.19)) : 0;
  if (reduced || s.speed<.01) s.speed=0;
  move('strain',clamp((speed-s.speed)/1100,-.8,1.25),held?235:490,held?15:36);
}

export function tabGeometry({x,lift,strain}) {
  const distortion=clamp(strain,-.8,1)*clamp(lift*1.6,0,1);
  return {x,y:barY,width:253+62*lift+40*distortion,height:162+55*lift-44*distortion,
    barWidth:1053+42*lift,barHeight:186+8*lift,lift};
}

// Screenshot landmarks, not frame times.
const poses=[[201.5,0],[187.5,1],[321,1],[400,1],[395.5,0]];
export function tabPose(position) {
  const at=clamp(position,0,poses.length-1);
  const i=Math.min(Math.floor(at),poses.length-2);
  const u=at-i,t=u*u*(3-2*u);
  const value=k=>poses[i][k]+t*(poses[i+1][k]-poses[i][k]);
  return {...tabState(),x:value(0),lift:value(1),page:at>=4?1:0};
}

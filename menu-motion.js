import { clamp } from './optics.js';

// Time (60 Hz), travel, drop in panel heights, width, height, corner,
// ink, anchor lobe radius, anchor drop. Spatial values are ratios.
const expand=[
  [0,0,0,0,0,.5,0,1,0],
  [1,.03,.044,-.024,.007,.5,0,0,.1],
  [2,.064,.056,.01,.038,.5,.01,0,.13],
  [3,.252,.103,.184,.19,.5,.07,0,0],
  [4,.40,.145,.35,.32,.5,.12,0,0],
  [5,.536,.172,.498,.45,.5,.19,0,0],
  [6,.655,.18,.626,.576,.49,.31,0,0],
  [7,.755,.17,.733,.69,.48,.38,0,0],
  [8,.836,.151,.82,.788,.47,.47,0,0],
  [9,.902,.128,.89,.866,.46,.58,0,0],
  [10,.95,.10,.946,.93,.44,.69,0,0],
  [11,.983,.072,.983,.976,.41,.81,0,0],
  [12,1.004,.053,1.008,1.002,.36,.88,0,0],
  [13,1.017,.039,1.019,1.019,.31,.948,0,0],
  [14,1.024,.023,1.027,1.033,.265,.985,0,0],
  [15,1.031,.006,1.034,1.04,.216,1,0,0],
  [17,1.028,-.005,1.03,1.038,.167,1,0,0],
  [19,1.024,-.009,1.027,1.031,.135,1,0,0],
  [22,1.012,-.008,1.012,1.016,.126,1,0,0],
  [26,1.002,-.003,1.002,1.004,.128,1,0,0],
  [30,1,0,1,1,.128,1,0,0]
];
const retract=[
  expand.at(-1).map((v,i)=>i?v:0),
  [1,.99,.02,.99,.99,.132,.9,0,0],
  [2,.945,.086,.942,.934,.146,.57,0,0],
  [3,.874,.142,.864,.845,.168,.32,0,0],
  [4,.833,.157,.82,.8,.18,.21,0,0],
  [5,.74,.172,.723,.698,.205,.11,0,0],
  [6,.645,.173,.62,.589,.24,.05,0,0],
  [7,.548,.164,.514,.483,.285,.02,0,0],
  [8,.455,.155,.415,.377,.33,0,0,0],
  [9,.364,.145,.31,.282,.38,0,0,.12],
  [10,.286,.123,.233,.204,.43,0,.38,-.03],
  [11,.219,.106,.162,.145,.47,0,.60,-.08],
  [12,.16,.087,.092,.09,.49,0,.73,-.12],
  [13,.107,.068,.04,.045,.5,0,.82,-.15],
  [14,.062,.05,-.01,.026,.5,0,.88,-.16],
  [15,.026,.036,-.05,0,.5,0,.93,-.16],
  [16,.008,.021,-.07,-.01,.5,0,.96,-.14],
  [18,0,-.016,0,0,.5,0,1,-.12],
  [22,0,-.009,0,0,.5,0,1,-.07],
  [30,0,0,0,0,.5,0,1,0]
];

// Shared tangents preserve velocity between samples without adding overshoot.
function trajectory(keys) {
  const slopes=keys.map((key,i)=>key.map((value,j)=>{
    const before=keys[i-1],after=keys[i+1];
    if (!before || !after) return 0;
    const a=(value-before[j])/(key[0]-before[0]);
    const b=(after[j]-value)/(after[0]-key[0]);
    return a*b>0?2*a*b/(a+b):0;
  }));
  return frame=>{
    const i=keys.findIndex(key=>key[0]>=frame);
    const b=keys[i];
    if (b[0]===frame) return b;
    const a=keys[i-1],dt=b[0]-a[0],u=(frame-a[0])/dt;
    return a.map((v,j)=>v+(b[j]-v)*u*u*(3-2*u)
      +dt*u*(1-u)*((1-u)*slopes[i-1][j]-u*slopes[i][j]));
  };
}
const grow=trajectory(expand),shrink=trajectory(retract);

export function lensPose(frame,from,to,opening) {
  const t=clamp(frame,0,30);
  const [,travel,drop,width,height,corner,ink,bud,lift]=(opening?grow:shrink)(t);
  const w=from.w+(to.w-from.w)*width,h=from.h+(to.h-from.h)*height;
  const swing=Math.sin(Math.PI*clamp(travel,0,1));
  const x=from.x+(to.x-from.x)*travel;
  const y=from.y+(to.y-from.y)*travel+to.h*drop*(to.y<from.y-to.h*.5?-1:1);
  const r=Math.min(from.w,from.h)/2;
  const sign=Math.sign(from.x+from.w/2-to.x-to.w/2);
  const bend=opening?clamp((16-t)/5,0,1):clamp(t/2,0,1);
  return {x,y,sx:w/to.w,sy:h/to.h,radius:Math.min(w/2,h/2,corner*w,32+Math.max(0,corner-.128)*w),
    ink,bud:bud*r,bx:from.x+from.w/2-sign*(1-bud)*r*(opening ? .24 : .84),by:from.y+from.h*(.5+lift),
    skew:sign*swing*(opening ? .84 : .55),bend:bend*(1+.55*(1-bend)),
    mark:opening?clamp(1-t/3,0,1):clamp((t-9)/7,0,1)};
}

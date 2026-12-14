import { clamp, spring } from './optics.js';

// Relative frame, travel, lift, transparency, track mix, horizontal strain.
// The recording has a short gap at the start of the first press.
const turnOn = [
  [0,0,0,0,0,0], [1,.025,.06,.10,0,1], [2,.07,.28,.52,.01,2],
  [3,.18,.55,.76,.04,2], [4,.32,.79,.91,.08,1], [5,.46,.95,1,.15,0],
  [6,.60,1,1,.23,0], [7,.71,1.02,1,.30,-1], [8,.81,1.02,1,.38,0],
  [9,.87,1.02,1,.45,0], [11,.985,1,1,.59,0],
  [13,1.04,.97,1,.72,-1], [14,1.04,.9,1,.77,0], [15,1.06,.83,.95,.82,0],
  [17,1.05,.62,.76,.89,0], [19,1.04,.39,.55,.94,0], [21,1.03,.20,.35,.98,-1],
  [23,1.03,.06,.15,1,0], [26,1.018,.01,.09,1,-1], [32,1,0,.025,1,0], [39,1,0,0,1,0]
];
const turnOff = [
  [0,1,0,0,1,0], [1,.75,.74,.89,.92,-3], [2,.75,.74,.89,.82,-3],
  [3,.60,.88,.99,.67,-3], [4,.47,.97,1,.54,-2], [5,.35,1,1,.44,-1],
  [6,.25,1,1,.35,0], [7,.17,1,1,.28,1], [9,.06,.97,1,.15,1],
  [11,0,.88,1,.055,1], [12,-.02,.79,.92,.02,1], [14,-.03,.62,.76,0,0],
  [16,-.04,.40,.55,0,0], [18,-.03,.21,.35,0,0], [21,-.02,.04,.12,0,1],
  [26,0,0,.055,0,0], [36,0,0,0,0,0]
];
const studio = [
  [0,0,0,0,0,0], [4,0,0,0,0,0], [5,0,.07,.12,0,0], [6,0,.33,.51,0,0],
  [7,0,.67,.83,0,0], [8,.01,.9,.97,0,0], [9,.07,.99,1,.18,0],
  [10,.24,1.05,1,.43,0], [11,.48,1.07,1,.65,0], [12,.7,1.06,1,.84,0],
  [13,.9,1.05,1,.95,0], [14,1,1,1,1,0], [15,1.03,.88,.96,1,0],
  [16,1.05,.69,.8,1,0], [18,1.05,.36,.48,1,0], [20,1.03,.12,.15,1,0],
  [22,1,0,0,1,0], [27,1,0,0,1,0], [28,1,.19,.25,1,0],
  [29,1,.48,.63,1,0], [30,1,.72,.86,1,0], [31,.98,.92,.98,1,0],
  [32,.91,1,1,1,0], [33,.74,1.04,1,1,0], [34,.53,1.06,1,.93,0],
  [35,.32,1.05,1,.77,0], [36,.15,1.04,1,.59,0], [37,.04,1.02,1,.41,0],
  [39,-.02,.86,.93,.22,0], [41,-.04,.55,.62,.1,0], [43,-.03,.23,.27,.03,0],
  [46,0,0,0,0,0]
];

export function switchPose(frame, source) {
  if (source === 'drag') {
    dragFrames??=makeDragFrames();
    return dragFrames[clamp(Math.round(frame),0,dragFrames.length-1)];
  }
  if (source === 'held') return { x:1, lift:1, clear:1, green:1, stretch:0 };
  let keys = studio;
  if (source === 'phone') {
    keys = frame < 99 ? turnOff : turnOn;
    frame -= frame < 99 ? 14 : 99;
  }
  let i = 1;
  while (i < keys.length-1 && keys[i][0] < frame) i++;
  const a = keys[i-1], b = keys[i];
  const t = clamp((frame-a[0])/(b[0]-a[0]),0,1);
  const at = j => a[j]+(b[j]-a[j])*t;
  return { x:at(1), lift:at(2), clear:at(3), green:at(4), stretch:at(5) };
}

export function switchGeometry({x,lift,stretch=0,hold=0}, light) {
  const strain = hold*stretch;
  return {
    x: (x-.5)*(66-19*lift*(1-hold)), y:0,
    width:111+(light ? 74 : 77)*lift-12*hold*lift+stretch,
    height:72+(light ? 48 : 43)*lift-.65*strain
  };
}

export function createMotion(on) {
  return { x:+on, green:+on, lift:0, clear:0, stretch:0, hold:0,
    vx:0, vgreen:0, vlift:0, vclear:0, vstretch:0, vhold:0 };
}

export function dragPosition(origin, distance) {
  const offset=origin-.5;
  const excess=clamp((Math.abs(offset)-.5)*2,0,.999);
  const start=excess ? Math.sign(offset)*(.5+Math.atanh(excess)/1.6) : offset;
  const delta=start+distance/66;
  if (Math.abs(delta)<=.5) return delta+.5;
  return .5+Math.sign(delta)*(.5+.5*Math.tanh((Math.abs(delta)-.5)*1.6));
}

function heldResponse(s,speed,dt,reduced) {
  const goal=+(s.x>=.5);
  if (reduced) {
    s.green=goal;
    s.vgreen=s.stretch=s.vstretch=0;
    return;
  }
  const rate=goal ? 12 : 21;
  spring(s,'green','vgreen',goal,rate*rate,2*rate,dt);
  // A sweep flattens the lens. The cross-axis rebounds as the hand slows.
  const tension=clamp((Math.abs(s.x-.5)-.65)*4,0,1);
  const flatten=Math.min(7,Math.abs(speed)*1.04);
  spring(s,'stretch','vstretch',flatten-tension*(5-.65*flatten),230,16,dt);
}

function liftSwitch(s,down,dt,reduced) {
  if (reduced) {
    s.lift=s.clear=+down;
    s.vlift=s.vclear=0;
    return;
  }
  spring(s,'lift','vlift',+down,down ? 1030 : 380,down ? 37 : 32,dt);
  spring(s,'clear','vclear',+down,down ? 1460 : 250,down ? 68 : 28,dt);
  for (const key of ['lift','clear']) {
    const v='v'+key;
    if (Math.abs(s[key]-down)<.0001 && Math.abs(s[v])<.005) {
      s[key]=+down;
      s[v]=0;
    }
  }
}

export function stepSwitch(s, target, dt, reduced) {
  const { down, x, dragging=false } = target;
  function move(key, goal, stiffness, damping) {
    const v = 'v'+key;
    if (!reduced) spring(s,key,v,goal,stiffness,damping,dt);
    if (reduced || (Math.abs(s[key]-goal)<.0001 && Math.abs(s[v])<.005)) {
      s[key]=goal;
      s[v]=0;
    }
  }
  move('hold',+dragging,1000,57);
  liftSwitch(s,down,dt,reduced);
  move('x',x,dragging ? 1800 : 320,dragging ? 76 : 29);
  if (dragging) heldResponse(s,s.vx,dt,reduced);
  else {
    move('green',clamp(x,0,1),175,30);
    move('stretch',reduced ? 0 : Math.min(5,Math.abs(s.vx)*.8),900,50);
  }
}

// Lens centers measured in the held reference clip (60 Hz, 189 px track).
// These are not fingertip coordinates; replay drives the same strain and
// color response as a live drag, without applying the position spring twice.
const centers = [
  [0,-33],[50,-34],[53,-36],[61,-36],[63,-34],[75,-33],[76,-32],[78,-23],[83,16],[86,32],
  [87,36],[92,48],[95,52],[100,56],[103,56],[107,54],[108,51],[109,46],[110,39],[111,30],
  [114,-4],[116,-21],[118,-34],[121,-46],[126,-57],[128,-60],[132,-63],[138,-62],[140,-59],
  [141,-54],[142,-44],[144,-20],[145,4],[146,14],[147,14],[148,22],[150,34],[152,42],[153,44],
  [154,48],[157,54],[160,58],[164,61],[169,61],[174,58],[175,56],[176,52],[177,43],[180,5],
  [182,-16],[183,-32],[184,-37],[185,-37],[187,-46],[188,-48],[189,-52],[193,-59],[194,-62],
  [200,-66],[213,-64],[215,-62],[220,-62],[223,-58],[224,-40],[225,-40],[228,-2],[230,17],
  [231,30],[232,34],[233,34],[235,42],[237,47],[242,56],[248,59],[251,59],[262,56],[263,52],
  [264,44],[266,17],[267,-8],[268,-18],[269,-18],[270,-27],[271,-34],[273,-43],[275,-50],
  [280,-60],[281,-60],[284,-65],[290,-66],[294,-65],[300,-62],[301,-58],[302,-49],[303,-36],
  [304,-9],[305,-9],[307,12],[308,20],[310,32],[313,43],[314,48],[315,48],[320,56],[323,58],
  [329,59],[333,57],[334,54],[335,45],[336,32],[337,5],[338,-7],[339,-7],[341,-26],[343,-38],
  [344,-46],[345,-46],[347,-52],[351,-60],[356,-65],[362,-66],[370,-62],[372,-60],[373,-56],
  [374,-36],[375,-22],[376,-22],[378,2],[380,20],[382,32],[384,40],[389,52],[392,56],[395,58],
  [400,59],[402,58],[405,48],[410,37],[414,33],[431,33]
];

function makeDragFrames() {
  const s=createMotion(false);
  const frames=[];
  for (let i=1;i<centers.length;i++) {
    const [start,a]=centers[i-1], [end,b]=centers[i];
    for (let f=frames.length;f<=end;f++) {
      const x=.5+(a+(b-a)*(f-start)/(end-start))/66;
      const velocity=(x-s.x)*60;
      s.x=x;
      const lift=f>=16 && f<=401;
      s.hold=1;
      liftSwitch(s,lift,1/60,false);
      heldResponse(s,lift ? velocity : 0,1/60,false);
      frames.push({x,hold:1,lift:s.lift,clear:s.clear,green:s.green,stretch:s.stretch});
    }
  }
  return frames;
}
let dragFrames;

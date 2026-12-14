import { clamp, spring } from './optics.js';

export const LAST = 47;
export const FPS = 30000 / 1001;

// Landmarks in the 768 × 408 reference crop. During the impulse the right
// capsule keeps its identity, with two lobes starting inside its left edge.
// frame, left, right, height, center y
const body = [
  [0,229,531,139,204], [1,227,534,142,204.5], [4,216,548,158,206],
  [7,209,557,168,207], [8,212,560,170,207], [9,225,568,170,207],
  [10,244,582,168,207], [11,264,600,165,207], [12,277,620,163,207],
  [13,298,634,158,206], [15,347,655,136,204], [17,381,669,119,203],
  [20,411,682,107,201], [22,418,690,106,200], [24,413,695,114,201],
  [27,411,697,130,202], [29,410,693,141,203], [31,408,689,147,204],
  [34,405,685,150,204], [38,405,683,148,204], [42,406,683,143,204], [47,407,684,140,203]
];
const circle = [
  [11,286,400,93,207], [12,269,400,116,207], [13,261,406,114,205],
  [14,248,404,117,205], [15,215,391,128,205], [17,149,335,139,205],
  [19,94,286,151,204], [21,57,248,157,204], [23,41,217,158,203],
  [24,38,209,155,202], [25,38,201,151,202], [27,43,193,147,202]
];
const triangle = [
  [11,346,452,80,207], [13,305,437,107,205], [15,285,427,132,206],
  [17,257,422,139,206], [20,228,406,154,205], [23,216,392,176,204],
  [24,213,390,179,204], [25,211,388,178,203], [27,212,388,170,203]
];
// Minimum half-width of the fluid connection, perpendicular to travel.
const necks = [
  [11,0,0], [13,49,56], [15,64,64], [17,64,57], [19,70,52],
  [21,64,46], [23,56,40], [24,53,38], [27,35,32], [29,21,23],
  [30,13,16], [31,6,8], [32,0,0]
];
const illumination = [
  [0,0], [1,.08], [3,.39], [5,.61], [9,.78], [12,.94], [15,.79],
  [17,.61], [20,.41], [23,.22], [27,.075], [32,.013], [36,0]
];

function curve(keys, f, column) {
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < f) i++;
  const a = keys[i - 1], b = keys[i];
  const prev = keys[i - 2] ?? a, next = keys[i + 1] ?? b;
  const span = b[0] - a[0], t = clamp((f - a[0]) / span, 0, 1);
  const v0 = span * (b[column] - prev[column]) / (b[0] - prev[0]);
  const v1 = span * (next[column] - a[column]) / (next[0] - a[0]);
  return a[column] + t*t*(3-2*t)*(b[column]-a[column]) + t*(1-t)*((1-t)*v0-t*v1);
}

function box(s, keys, f) {
  const left = curve(keys,f,1), right = curve(keys,f,2);
  s.x = (left + right) / 2;
  s.w = right - left;
  s.h = curve(keys,f,3);
  s.y = curve(keys,f,4);
}

// At equal distances the quadratic smooth minimum lowers the field by k/4.
// Solve for k at the desired neck, then release the two surfaces.
function connection(a,b,neck,f) {
  const r = (a.h + b.h) / 4;
  const halfGap = (b.x - a.x - (a.w + b.w) / 2) / 2;
  const k = 4 * (Math.hypot(r + halfGap, neck) - r);
  return Math.max(0, k - 14 * Math.max(0, f - 31.25));
}

export function toolbarPose(f, left, middle, right) {
  f = clamp(f, 0, LAST);
  box(right, body, f);
  left.enabled = middle.enabled = f >= 11;
  box(left, circle, f);
  box(middle, triangle, f);
  // Evaluate from the impulse, not the previous display tick, so a seek or
  // reversal gives the same spring state on 60 Hz and 120 Hz displays.
  if (f > 27) {
    const t = (f - 27) / FPS;
    left.vx = 8; left.vw = -110; left.vh = -82; left.vy = 0;
    middle.vx = 25; middle.vw = -135; middle.vh = -180; middle.vy = 0;
    spring(left,'x','vx',140,68,10,t);
    spring(left,'w','vw',134,66,13,t);
    spring(left,'h','vh',135,64,15,t);
    spring(left,'y','vy',204,60,12,t);
    spring(middle,'x','vx',308,74,12,t);
    spring(middle,'w','vw',133,75,11,t);
    spring(middle,'h','vh',134,84,12,t);
    spring(middle,'y','vy',204,60,12,t);
  }
  middle.neck = curve(necks,f,1);
  right.neck = curve(necks,f,2);
  middle.mergeRadius = connection(left, middle, middle.neck, f) + 14 * clamp(1 - Math.abs(f-16)/4,0,1);
  right.mergeRadius = connection(middle, right, right.neck, f);
  return curve(illumination, f, 1);
}

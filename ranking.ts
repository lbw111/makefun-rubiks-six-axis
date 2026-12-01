// Three projections of the same edge motion give votes in a common turn frame.
const bits = 1 << 18;
const turns = [new Uint32Array(bits), new Uint32Array(bits), new Uint32Array(bits)];
const pop = new Uint8Array(bits);
let ready = false;
export function frame(maps: Uint8Array[]) {
  if (ready) return;
  for (let axis = 0; axis < 3; axis++) {
    const back = new Uint32Array(18);
    for (let i = 0; i < 18; i++) back[maps[axis][i]] = 1 << i;
    for (let x = 1; x < bits; x++) {
      const rest = x & (x - 1);
      turns[axis][x] = turns[axis][rest] | back[31 - Math.clz32(x ^ rest)];
      if (!axis) pop[x] = pop[rest] + 1;
    }
  }
  ready = true;
}
function triple(a: number, b: number, c: number, threshold: number) {
  const low = Math.min(a,b,c), high = Math.max(a,b,c), mid = a+b+c-low-high;
  return [low, mid, high, Math.max(0,low-threshold), Math.max(0,mid-threshold), Math.max(0,high-threshold)];
}
// Ridge regression on the move counts of 342,000 positions from fixed-seed random walks.
const model = [-0.11873,0.35009,0.32029,-0.22958,0.08996,0.11431,0.52578,0.03033,0.03201,-0.40223,-0.17945,-0.29684,0.57694,1.32541,0.37225,0.48549,-0.23675,-0.04823,0.02579];
const cScore = new Float64Array(16);
const eScore = new Float64Array(4096);
const hScore = new Float64Array(4096);
for (let a = 0; a < 16; a++) {
  cScore[a] = model[0] + model[1]*a + model[2]*Math.max(0,a-7) + model[3]*Math.max(0,a-9);
  for (let b = 0; b < 16; b++) for (let c = 0; c < 16; c++) {
    const i = a*256+b*16+c;
    const e = triple(a,b,c,5), h = triple(a,b,c,6);
    for (let j=0;j<6;j++) { eScore[i] += e[j]*model[4+j]; hScore[i] += h[j]*model[10+j]; }
  }
}
export function priority(cd: number, edges:number, joints:number, a:number, b:number, c:number) {
  b=turns[1][b]; c=turns[2][c];
  const score=cScore[cd]+eScore[edges]+hScore[joints]
    +model[16]*pop[a&b&c]+model[17]*pop[(a&b)|(a&c)|(b&c)]+model[18]*pop[a|b|c];
  return Math.max(0,Math.min(4095,Math.round(score*96)+256));
}

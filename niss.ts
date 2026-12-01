import { Cube } from './cube.mjs';
import { COORD, T, NEXT1, NEXT2, cornerParity, initTables } from './twophase.mjs';
import { buildJoint, jointDistance } from './tables.ts';
import { makeViews } from './views.ts';

type View = {cube: Cube, restore: (moves: number[]) => number[]};
const sliceMoves = new Uint16Array(495 * 18);

function initialize() {
  if (levels.length) return;
  initTables();
  for (let s = 0; s < 495; s++) for (let m = 0; m < 18; m++) {
    sliceMoves[s*18+m] = Math.floor(T.FRtoBR[s*432+m] / 24);
  }
  buildJoint(sliceMoves);
}

function reduce(word: number[]) {
  const stack: {axis:number, powers:number[]}[]=[];
  for(const m of word) {
    const f=Math.floor(m/3), axis=f%3, side=Math.floor(f/3);
    let last=stack.at(-1);
    if(!last || last.axis!==axis) {
      last={axis,powers:[0,0]};
      stack.push(last);
    }
    last.powers[side]=(last.powers[side]+m%3+1)%4;
    if(!last.powers[0] && !last.powers[1]) stack.pop();
  }
  return stack.flatMap(({axis,powers})=>powers.flatMap((p,i)=>p?[3*(axis+3*i)+p-1]:[]));
}
type PrefixLevel = { words: Uint32Array, keys: Uint32Array };
const levels: PrefixLevel[] = [];
function prefixes() {
  if (levels.length) return;
  levels.push({ words: Uint32Array.of(0), keys: Uint32Array.of(0) });
  // Prefixes differing only by an initial subgroup move represent the
  // same coset, but keep them here to permit both joining turns to cancel.
  for (let d = 1; d <= 5; d++) {
    const previous = levels[d-1];
    let count = 0;
    for (const word of previous.words) count += NEXT1[d === 1 ? 6 : Math.floor(word%18/3)].length;
    const words = new Uint32Array(count), keys = new Uint32Array(count);
    let at = 0;
    for (let i = 0; i < previous.words.length; i++) {
      const word = previous.words[i], key = previous.keys[i];
      const s = key % 495, orient = Math.floor(key/495), f = orient % 2048, t = orient >>> 11;
      for (const m of NEXT1[d === 1 ? 6 : Math.floor(word%18/3)]) {
        words[at] = word*18+m;
        keys[at++] = (T.twist[t*18+m]*2048 + T.flip[f*18+m])*495 + sliceMoves[s*18+m];
      }
    }
    levels.push({words, keys});
  }
}
function unpack(code:number, length:number) {
  const result=new Array<number>(length);
  for(let i=length-1;i>=0;i--) { result[i]=code%18; code=Math.floor(code/18); }
  return result;
}
export function improveNiss(cube: Cube, incumbent:number[]) {
  initialize();
  prefixes();
  let best=incumbent;
  const middle:number[]=[], right:number[]=[];
  function solveSubgroup(h:Cube, suffix:number[], view:View) {
    const cp=COORD.URFtoDLF.get(h), ep=COORD.URtoDF.get(h), fr=COORD.FRtoBR.get(h), parity=cornerParity(h);
    const available=best.length + 2 - suffix.length - right.length;
    let budget=300;
    function visit(depth:number,left:number,c:number,e:number,s:number,p:number,last:number) {
      const code=s*2+p;
      if(T.sliceURFtoDLFParity[c*48+code]>left || T.sliceURtoDFParity[e*48+code]>left) return;
      if(left===0) {
        const raw=[...right,...middle.slice(0,depth),...suffix];
        const reduced=reduce(raw);
        if(reduced.length<best.length) {
          const mapped=view.restore(reduced);
          if(!cube.clone().apply(mapped).isSolved()) throw Error('NISS restoration');
          best=mapped;
        }
        return;
      }
      if(--budget<=0) return;
      for(const m of NEXT2[last]) {
        middle[depth]=m;
        visit(depth+1,left-1,T.URFtoDLF[c*18+m],T.URtoDF[e*18+m],T.FRtoBR[s*18+m],p^+(m%3!==1),Math.floor(m/3));
        if(budget<=0) break;
      }
    }
    const tail=fr*2+parity;
    const lower=Math.max(T.sliceURFtoDLFParity[cp*48+tail],T.sliceURtoDFParity[ep*48+tail]);
    for(let n=lower;n<=available && budget>0;n++) visit(0,n,cp,ep,fr,parity,6);
  }
  for(const view of makeViews(cube)) {
    const scratch=new Cube();
    const shiftT=Uint16Array.from({length:2187},(_,t)=>COORD.twist.get(COORD.twist.set(scratch,t).cornerMultiply(view.cube)));
    const shiftF=Uint16Array.from({length:2048},(_,f)=>COORD.flip.get(COORD.flip.set(scratch,f).edgeMultiply(view.cube)));
    const shiftS=Uint16Array.from({length:495},(_,s)=>Math.floor(COORD.FRtoBR.get(COORD.FRtoBR.set(scratch,s*24).edgeMultiply(view.cube))/24));
    for(const total of [11,12]) for(let length=2;length<=5;length++) {
      const needed=total-length;
      // Give each split its own deterministic quota of qualifying leaves.
      const limit=[0,0,240,700,1400,2300][length];
      const buckets = Array.from({length: needed+1}, () => [] as number[]);
      const {words, keys} = levels[length];
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i], coord = Math.floor(key/495);
        const lower = jointDistance(shiftT[coord >>> 11], shiftF[coord % 2048], shiftS[key%495]);
        if (lower <= needed && buckets[lower].length < limit) buckets[lower].push(i);
      }
      for(const i of buckets.flat().slice(0,limit)) {
        const key = keys[i], coord = Math.floor(key/495);
        const t=shiftT[coord >>> 11], f=shiftF[coord % 2048], s=shiftS[key%495];
        const suffix=unpack(words[i],length);
        const start=new Cube().apply(suffix).cornerMultiply(view.cube).edgeMultiply(view.cube);
        let budget=180;
        function finish(depth:number, left:number, t:number, f:number, s:number, last:number) {
          if(left===0) {
            if(t===0 && f===0 && s===0) solveSubgroup(start.clone().apply(right),suffix,view);
            return;
          }
          if(--budget<=0) return;
          for(const m of NEXT1[last]) {
            const nt=T.twist[t*18+m], nf=T.flip[f*18+m], ns=sliceMoves[s*18+m];
            if(jointDistance(nt,nf,ns)>=left) continue;
            right.push(m);
            finish(depth+1,left-1,nt,nf,ns,Math.floor(m/3));
            right.pop();
            if(budget<=0) break;
          }
        }
        finish(0,needed,t,f,s,6);
      }
    }
  }
  return best;
}

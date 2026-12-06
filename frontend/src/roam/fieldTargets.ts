import { dirs, maps, pass, path, portal, type Point, type Save } from './world.ts';

export type FieldTarget = Point & { id:string; place:Save['place']; hit?:Point & {w:number;h:number}; from?:Point };
const dist = (a:Point,b:Point) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
// The marker is an access point (e.g. the clerk's side of a desk), not its art rectangle.
export function inReach(s:Save,t:FieldTarget) {
  if(s.place!==t.place || dist(s,t)>2 || (t.from && dist(s,t.from)>2)) return false;
  if(dist(s,t)<2) return true;
  return Object.values(dirs).some(d=>{
    const p={x:s.x+d.x,y:s.y+d.y};
    return dist(p,t)===1 && pass(maps[s.place],p.x,p.y) && !portal(maps[s.place],p);
  });
}
export function nearTargets<T extends FieldTarget>(s:Save, targets:T[]) {
  const f=dirs[s.face];
  const ahead=(t:T)=>(t.x-s.x)*f.x+(t.y-s.y)*f.y;
  return targets.filter(t=>inReach(s,t)).sort((a,b)=>dist(s,a)-dist(s,b)||ahead(b)-ahead(a));
}
export function approachField(s:Save,target:FieldTarget) {
  const m=maps[s.place];
  return [target,...Object.values(dirs).map(d=>({x:target.x+d.x,y:target.y+d.y}))]
    .filter(p=>pass(m,p.x,p.y) && !portal(m,p))
    .map(p=>({p,steps:path(m,s,p)})).filter(r=>r.steps.length || !dist(s,r.p))
    .sort((a,b)=>a.steps.length-b.steps.length)[0]?.steps;
}

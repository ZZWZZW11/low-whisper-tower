import { dirs, maps, pass, path, portal, type Place, type Point } from "../roam/world.ts";
import type { MapAnchor } from "../echo/marks";

export const ACTIVITY_TICK_MS = 140;
// The art guide describes N06 as a youth. Other tempos reflect character and occupation, not invented ages.
const STEP_TICKS: Record<string, number> = { N01:3, N02:2, N03:3, N04:3, N05:2, N06:2 };
export const stepDuration = (id:string) => (STEP_TICKS[id] ?? 3) * ACTIVITY_TICK_MS;
type Actor = { x:number; y:number; from?:Point; goal?:Point; phase:number; pause:number; travel?:number; wanderCount?:number };
export type ActivityState = Record<string, Actor>;
export type Visitor = { place:Place; x:number; y:number; seated:boolean };
// At most two scene-specific targets. Only their owner uses indoor targets.
const roles: Partial<Record<Place, { id:string; targets:string[] }>> = {
  inn: {id:"N05", targets:["bar", "dining"]}, herbs:{id:"N03", targets:["drawers", "desk"]},
  watch:{id:"N02", targets:["desk", "archive"]}, hall:{id:"N01", targets:["desk", "archive"]},
  mill:{id:"N06", targets:["wheel", "millstone"]},
};
export function sceneTargets(place:Place, id:string):string[] {
  return place === "town" ? ["notice", "bench"] : roles[place]?.id === id ? roles[place]!.targets : [];
}
const dist = (a:Point,b:Point) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
function targetNear(place:Place, kind:string, from:Point):Point | undefined {
  const m=maps[place]; const props=m.props.filter(p=>p.kind===kind); const candidates:Point[]=[];
  for(const prop of props) for(let y=prop.y-1;y<=prop.y+prop.h;y++) for(let x=prop.x-1;x<=prop.x+prop.w;x++) {
    const d=Math.max(prop.x-x,0,x-(prop.x+prop.w-1))+Math.max(prop.y-y,0,y-(prop.y+prop.h-1));
    if(d===1 && pass(m,x,y) && !portal(m,{x,y})) candidates.push({x,y});
  }
  return candidates.map(p=>({p,route:path(m,from,p)})).filter(v=>v.route.length || dist(v.p,from)===0).sort((a,b)=>a.route.length-b.route.length)[0]?.p;
}
// Scene middle uses the central half of the map. Candidates must be walkable and reachable.
export function isCentral(place:Place, p:Point):boolean {
  const m=maps[place]; return p.x>=m.w*.25 && p.x<m.w*.75 && p.y>=m.h*.25 && p.y<m.h*.75;
}
export function wanderGoal(place:Place, from:Point, count:number, seed:number):Point | undefined {
  const m=maps[place], middle:Point[]=[], outside:Point[]=[];
  for(let y=1;y<m.h-1;y++) for(let x=1;x<m.w-1;x++) {
    const point={x,y}, distance=dist(from,point);
    if(distance<3 || distance>(place === "town" ? 24 : 12) || !pass(m,x,y) || portal(m,point)) continue;
    (isCentral(place,point)?middle:outside).push(point);
  }
  const chosen=count%4!==3?middle:outside, other=count%4!==3?outside:middle;
  for(const pool of [chosen,other]) {
    if(!pool.length) continue;
    const offset=Math.abs(seed*31+count*17)%pool.length;
    for(let i=0;i<pool.length;i++) {const point=pool[(offset+i)%pool.length]!;if(path(m,from,point).length) return point;}
  }
  return undefined;
}
export function activityStep(anchors:MapAnchor[], old:ActivityState, tick:number, visitor?:Visitor):ActivityState {
  const next:ActivityState={}; const actors=anchors.filter(a=>!!a.figure); const occupied=new Set<string>();
  for (const a of actors) { const p=old[a.id]??a; occupied.add(`${p.x},${p.y}`); if ("from" in p && p.from) occupied.add(`${p.from.x},${p.from.y}`); }
  if(visitor) occupied.add(`${visitor.x},${visitor.y}`);
  for(const a of actors) {
    const prev=old[a.id]??{x:a.x,y:a.y,phase:0,pause:0}; const n:Actor={...prev};
    if ((n.travel ?? 0) > 0) { n.travel!--; next[a.id]=n; continue; }
    n.from=undefined;
    if(n.pause>0) {n.pause--;next[a.id]=n;continue;}
    if(!n.goal || dist(n,n.goal)===0) {
      if(n.goal) { n.goal=undefined;n.pause=8+(tick%13);n.phase = a.id === "N05" && a.place === "inn" && n.phase % 4 === 1 ? 0 : n.phase + 1;next[a.id]=n;continue; }
      const targets=sceneTargets(a.place,a.id); const kind=targets[n.phase%4];
      if(kind && !(a.id==="N05" && kind==="dining" && !(visitor?.place==="inn" && visitor.seated))) n.goal=targetNear(a.place,kind,n);
      if(!n.goal) {
        const count=n.wanderCount ?? 0;
        n.goal=wanderGoal(a.place,n,count,tick+a.id.charCodeAt(a.id.length-1));
        n.wanderCount=count+1;
      }
    }
    const m=maps[a.place];const goal=n.goal;
    const route=goal && pass(m,goal.x,goal.y) && !portal(m,goal) ? path(m,n,goal) : [];
    if(route.length) { const d=dirs[route[0]!];const x=n.x+d.x,y=n.y+d.y; if(!occupied.has(`${x},${y}`)) {n.from={x:n.x,y:n.y};n.x=x;n.y=y;n.travel=(STEP_TICKS[a.id] ?? 3)-1;occupied.add(`${x},${y}`);} else {n.goal=undefined;n.pause=1;n.phase++;} }
    else if(!goal || dist(n,goal)!==0) {n.goal=undefined;n.pause=1;n.phase++;}
    next[a.id]=n;
  }
  return next;
}

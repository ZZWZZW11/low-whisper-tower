import type { Ctx } from '../core/ctx.ts';
import type { Actor, NpcId, Slot, World } from '../core/types.ts';

/** Records only dialogue that was actually delivered. Not a belief, claim or evidence. */
export interface Exchange {
  turn: number; day: number; slot: Slot; player: string; resident: string;
  doubt?: Actor;
}
export function spokenTurn({turn,day,slot,player,resident}:Exchange) {
  return {turn,day,slot,player,resident};
}
const books = new WeakMap<World, Map<NpcId, Exchange[]>>();

export function logExchange(ctx: Ctx, id: NpcId, player: string, resident: string, doubt?: Actor) {
  let book = books.get(ctx.w);
  if (!book) { book = new Map(); books.set(ctx.w, book); }
  const entries = book.get(id) ?? [];
  entries.push({turn:(entries.at(-1)?.turn ?? 0)+1, day:ctx.w.day, slot:ctx.w.slot, player, resident, ...(doubt ? {doubt} : {})});
  // Unlimited free chat during one afternoon must not evict another day's conversations.
  const today = entries.findIndex(e => e.day === ctx.w.day);
  if (entries.length - today > 96) entries.splice(today,1);
  book.set(id,entries);
}

function grams(text: string) {
  return new Set(text.toLowerCase().match(/[\p{L}\d]+/gu)?.flatMap(word =>
    word.length === 1 ? [word] : Array.from({length:word.length-1},(_,i)=>word.slice(i,i+2))) ?? []);
}
function requestedDay(text: string, today: number) {
  if (/前天/.test(text)) return today-2;
  if (/昨天|昨日|昨晚/.test(text)) return today-1;
  const day = text.match(/第([1-7一二三四五六七])[天日]/)?.[1];
  return day ? Number(day) || '一二三四五六七'.indexOf(day)+1 : undefined;
}
export function recallDialogue(ctx:Ctx,id:NpcId,text:string) {
  const entries=books.get(ctx.w)?.get(id) ?? [];
  const recent=entries.slice(-8), older=entries.slice(0,Math.max(0,entries.length-8));
  const day=requestedDay(text,ctx.w.day), query=grams(text);
  const oldTopic=/以前|上次|前几天|还记得|先前|之前|刚才|刚刚|上上句|前一句|上句话/.test(text) || day!==undefined;
  const rank=(e:Exchange)=>{
    const words=grams(e.player+e.resident);
    let score=0; for(const key of query) if(words.has(key)) score++;
    return score + (day===e.day?12:0);
  };
  const best=(items:Exchange[])=>items.map(e=>({e,score:rank(e)})).sort((a,b)=>b.score-a.score || b.e.turn-a.e.turn);
  const olderMatches=best(older).filter(x=>x.score>0).slice(0,5).map(x=>x.e);
  // At least one anchor from each earlier game day, even with no literal match.
  const days = new Map<number,Exchange>();
  for (const {e} of best(older)) if(e.day<ctx.w.day && !days.has(e.day)) days.set(e.day,e);
  const recalled=[...new Set([...olderMatches,...days.values()])].sort((a,b)=>a.turn-b.turn);
  const reference=/上上句/.test(text) ? recent.at(-2) : oldTopic ? best(entries.filter(e=>day===undefined || e.day===day))[0]?.e : undefined;
  return {recent,recalled,reference,dayRequested:day};
}

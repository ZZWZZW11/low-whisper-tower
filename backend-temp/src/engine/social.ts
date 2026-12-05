import type { Ctx } from '../core/ctx.ts';
import { addClue, addMemory } from '../core/log.ts';
import { getTrust } from '../core/state.ts';
import { NPC_IDS } from '../core/types.ts';
import type { Actor, NpcId, SocialKind } from '../core/types.ts';
import { addSusp } from '../rules/suspicion.ts';
import { hearersOfPlayer, inTown } from './scene.ts';

export interface Choice {kind:SocialKind;target:Actor}
export const socialDirection=`social 可为 null，或选择 socialChoices 中唯一一个 {kind,target}。这是角色根据请求、动机和自己的经历自主做出的具体决定，不是分类玩家关键词。拒绝就不选。必须在本轮台词明确表达这个决定或行为；不得泄漏材料或把要求当成已完成事实。
confidence 是接受玩家替自己保密至次晨的条件并约定次晨广场见；expose 是玩家这句公开点明了指定证人的保密内容（不是猜测）；meet 是约次晨在广场见；verify 是下段去找某人核实，台词里给出可以当面问的问题；introduce 是下段去找对方替玩家引见；ledger 是同意玩家到镇公所亲查原账；testify/withhold 是有依据地赞成指控/不支持对目标的指控；confront 是决定今晚若与目标对峙将不退让；withdraw 是撤回先前决定；trade 是同意当前有对价的真实交易；recruit 是同意玩家本轮提出的具体拉拢。不要凭空提出这些安排。`;

export function current(ctx:Ctx,id:NpcId,kind:SocialKind,target?:Actor) {
  return ctx.w.npcs[id].social?.findLast(x=>x.kind===kind && x.status==='pending' && (!target || x.target===target));
}
function trust(ctx:Ctx,id:NpcId,delta:number) {
  ctx.w.trust[`${id}>PLAYER`]=Math.max(0,Math.min(100,getTrust(ctx.w,id,'PLAYER')+delta));
}
export function socialChoices(ctx:Ctx,id:NpcId,action?:{buy?:boolean;recruit?:boolean}):Choice[] {
  const {w}=ctx, n=w.npcs[id];
  const out:Choice[]=[];
  const add=(kind:SocialKind,target:Actor=id)=>out.push({kind,target});
  if(w.day<7) {add('confidence');add('meet');}
  if(id==='N01'||id==='N02') add('ledger');
  if(w.slot==='evening') add('truce','PLAYER');
  if(action?.buy && id==='N05') add('trade');
  if(action?.recruit) add('recruit');
  if(w.playerAtAssembly && current(ctx,id,'confidence')) add('expose');
  for(const target of [...NPC_IDS,'PLAYER' as const]) {
    if(target===id || (target!=='PLAYER' && !inTown(ctx,target))) continue;
    add('withhold',target);
    if(w.evidence.some(e=>e.knownBy.includes(id)&&e.pointsTo===target&&!e.destroyed&&!e.exculpates)) add('testify',target);
    if(target==='PLAYER') continue;
    add('verify',target);add('introduce',target);
    if(w.slot==='evening' && n.location===w.npcs[target].location && w.memories.some(m=>m.holder===id && m.kind==='saw' && w.events.some(e=>e.id===m.refId && e.kind==='death'))) add('confront',target);
  }
  for(const p of n.social??[]) if(p.status==='pending') add('withdraw',p.target);
  return out;
}

export function acceptChoice(ctx:Ctx,id:NpcId,choice:Choice,words:string) {
  const {w}=ctx, {kind,target}=choice;
  const records=w.npcs[id].social??=[];
  if(kind==='withdraw') {
    for(const p of records) if(p.target===target && p.status==='pending') p.status='withdrawn';
    return;
  }
  if(kind==='expose' && target!=='PLAYER') {
    const pact=current(ctx,target,'confidence');
    if(!pact || !w.playerAtAssembly || !hearersOfPlayer(ctx,id).includes(target)) return;
    pact.status='broken';trust(ctx,target,-15);addSusp(ctx,target,'PLAYER',12);
    addMemory(w,{holder:target,kind:'saw',speaker:'PLAYER',text:'玩家当众违背了替我保密的约定。',location:w.player.location!});
  }
  if(records.some(p=>p.kind===kind && p.target===target && p.day===w.day && (kind!=='confront'||p.slot===w.slot))) return;
  if(current(ctx,id,kind,target)) return;
  if(kind==='withhold'||kind==='testify') {
    const previous=current(ctx,id,kind==='withhold'?'testify':'withhold',target);
    if(previous) previous.status='withdrawn';
  }
  records.push({kind,target,words,day:w.day,slot:w.slot,status:['expose','trade','recruit'].includes(kind)?'kept':'pending'});
  addClue(w,`${ctx.cfg.npcById[id]!.name}：${words}`,'某人说');
}

export function settlementChoices(ctx:Ctx,id:NpcId,kind:'verify'|'introduce') {
  return (ctx.w.npcs[id].social??[]).filter(p=>p.status==='pending' && p.kind===kind && (p.day!==ctx.w.day||p.slot!==ctx.w.slot));
}
export function morningMeetings(ctx:Ctx) {
  const {w}=ctx;
  for(const id of NPC_IDS) for(const p of w.npcs[id].social??[]) {
    if(p.status!=='pending') continue;
    if(p.kind==='confront' && p.day!==w.day) p.status='missed';
    if((p.kind==='meet'||p.kind==='confidence') && w.day>p.day && w.slot==='morning') {
      if(!inTown(ctx,id) || w.npcs[id].psyche.F>=ctx.cfg.p.psyche.flee) {p.status='missed';continue;}
      w.npcs[id].location='L1';w.npcPlan[id]!.loc='L1';
    }
  }
}
export function meetPlayer(ctx:Ctx) {
  const {w}=ctx;
  for(const id of NPC_IDS) for(const p of w.npcs[id].social??[]) {
    if(p.status!=='pending'||(p.kind!=='meet'&&p.kind!=='confidence')||w.day<=p.day||w.slot!=='morning') continue;
    const met=w.player.location==='L1' && w.npcs[id].location==='L1' && inTown(ctx,id);
    p.status=met?'kept':'missed';
    if(met) {trust(ctx,id,5);addClue(w,`${ctx.cfg.npcById[id]!.name}如约在广场等你。`,'我看到');}
  }
}
export function ledgerAccess(ctx:Ctx) {
  return (['N01','N02'] as const).find(id=>inTown(ctx,id) && current(ctx,id,'ledger') && (id==='N01'||ctx.w.npcs[id].location==='L5'));
}

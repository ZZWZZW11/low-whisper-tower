import type { Ctx } from '../core/ctx.ts';
import type { Actor, NpcId } from '../core/types.ts';
import { addClue, addMemory } from '../core/log.ts';
import { newEvidence } from '../rules/evidence.ts';
import { deliverClaim, makeClaim } from '../rules/rumor.ts';
import { retrieve } from '../rules/memory.ts';
import { hearersOfPlayer } from './scene.ts';

// References are private inputs, never lines to render. A source may be false
// (an alibi), subjective (a belief), or merely something the player said.
export interface Source {
  key:string; kind:'account'|'secret'|'belief'|'witness'|'offer'|'evidence'|'memory';
  content:string; about?:Actor; speaker?:string; channel?:string; day?:number; slot?:string; claimId?:string;
}
export function sourcesFor(ctx:Ctx,id:NpcId,text:string):Source[] {
  const {cfg,w}=ctx, npc=cfg.npcById[id]!, cover=cfg.content.cover[id];
  const sources:Source[]=[{key:`secret:${id}`,kind:'secret',content:npc.secret.text,about:id}];
  if(cover && !w.flags[`revealed:${id}`]) sources.push({key:`account:${id}`,kind:'account',content:cover.text,about:id});
  if(cfg.initialBeliefs[id]) sources.push({key:`belief:${id}`,kind:'belief',content:cfg.initialBeliefs[id]});
  if(id==='N06' && cfg.npcById.N04!.secret.knownBy.includes(id)) sources.push({key:'witness:N06:N04',kind:'witness',about:'N04',content:'失钥那夜扶过醉酒的师傅，不能证明他一直在值夜。'});
  if(id==='N05' && cfg.content.trade.some(t=>!w.evidence.some(e=>e.clueId===t.id && e.knownBy.includes('PLAYER')))) sources.push({key:'offer:N05',kind:'offer',content:'酒馆情报有价，需要交易。'});
  for(const e of w.evidence.filter(e=>e.knownBy.includes(id) && !e.destroyed)) sources.push({key:e.id,kind:'evidence',content:e.text,channel:e.kind});
  const memories=w.memories.filter(m=>m.holder===id);
  const important=retrieve(ctx,id,{text},24);
  // Keep original heard reports across days even after many social exchanges.
  const reports=memories.filter(m=>m.kind==='heard' && m.claimId);
  for(const m of new Set([...important,...reports.slice(-32),...memories.slice(-12)])) {
    if(m.kind==='seed' && !m.text.startsWith('我知道')) continue; // other seeds already have canonical references
    sources.push({key:m.id,kind:'memory',content:m.text,channel:m.kind,speaker:m.speaker,day:m.day,slot:m.slot,claimId:m.claimId});
  }
  return sources;
}

export function billingKey(ctx:Ctx,id:NpcId,source?:Source) {
  if(source?.kind!=='memory') return source?.key;
  const m=ctx.w.memories.find(m=>m.id===source.key && m.holder===id);
  return m?.dialogueKey ?? (m?.claimId ? `heard:${m.claimId}` : source.key);
}

export function recordSpeech(ctx:Ctx,id:NpcId,text:string,say:string|undefined,source:Source|undefined,isNew:boolean) {
  const {w,cfg}=ctx, location=w.player.location!, audience=hearersOfPlayer(ctx,id);
  for(const holder of audience) addMemory(w,{holder,kind:'heard',speaker:'PLAYER',text,location});
  if(say===undefined) return; // silence is not testimony, even for bystanders
  const listeners=audience.filter(n=>n!==id);
  const parent=source?.claimId ? w.claims.find(c=>c.id===source.claimId) : undefined;
  let claimId:string|undefined;
  if(source) {
    const claim=makeClaim(ctx,{kind:'info',subject:parent?.subject ?? source.about ?? id,text:say,
      origin:parent?.origin ?? (source.channel==='heard'?source.speaker as Actor|'ANON':id),speaker:id,location,
      parentId:parent?.id,hops:parent?parent.hops+1:0,isLie:parent?.isLie ?? source.kind==='account',
      topic:parent?.topic ?? (['account','secret','witness'].includes(source.kind)?cfg.content.cover[source.about??id]?.topic:undefined),
      prop:parent?.prop ?? (source.kind==='account'?cfg.content.cover[id]?.prop:source.kind==='secret'||source.kind==='witness'? (source.about==='N04'?'drunk':'admitted'):undefined)});
    claimId=claim.id;
    deliverClaim(ctx,claim,id,listeners,1);
    addClue(w,`${cfg.npcById[id]!.name}说：${say}`,'某人说');
    if(isNew && source.kind==='secret') {
      w.flags[`revealed:${id}`]=true;
      newEvidence(ctx,{kind:'witness',text:say,pointsTo:id,origin:id,foundBy:'PLAYER',knownBy:[id],location,clueId:source.key});
    }
    if(isNew && source.kind==='witness') newEvidence(ctx,{kind:'witness',text:say,pointsTo:source.about!,origin:id,foundBy:'PLAYER',knownBy:[id],location,clueId:source.key,topic:'key_night',refutes:['patrolled']});
    if(isNew && source.kind==='evidence') {
      const e=w.evidence.find(e=>e.id===source.key)!;
      if(!e.knownBy.includes('PLAYER')) newEvidence(ctx,{kind:'hearsay',text:say,pointsTo:e.pointsTo,origin:id,foundBy:'PLAYER',location,topic:e.topic,refutes:e.refutes,exculpates:e.exculpates,clueId:`heard:${e.id}`});
    }
  } else {
    for(const holder of listeners) addMemory(w,{holder,kind:'heard',speaker:id,text:say,location});
  }
  addMemory(w,{holder:id,kind:'told',speaker:id,text:say,location,claimId,dialogueKey:billingKey(ctx,id,source)});
}

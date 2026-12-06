import type {Ctx} from '../../core/ctx.ts';
import type {LocId,NpcId} from '../../core/types.ts';
import {NPC_IDS} from '../../core/types.ts';
import {addClue,addMemory} from '../../core/log.ts';
import {getTrust} from '../../core/state.ts';
import {newEvidence} from '../../rules/evidence.ts';
import {addSusp} from '../../rules/suspicion.ts';
import {acceptChoice} from '../social.ts';
import {npcsHere} from '../scene.ts';
import {threads,type Beat,type Thread} from './catalog.ts';

function living(ctx:Ctx) {return NPC_IDS.filter(id=>ctx.w.npcs[id].alive&&!ctx.w.npcs[id].fled);}
function records(ctx:Ctx,id:string) {return ctx.w.fieldwork?.[id]??[];}
function resolveActor(ctx:Ctx,t:Thread,b:Beat):NpcId|undefined {
  if(b.actor==='first' && t.id==='15') return ctx.w.flags.proxyWitness as NpcId|undefined;
  if(b.actor==='first'||b.actor==='second') return living(ctx)[b.actor==='first'?0:1];
  return b.actor;
}
function barrier(ctx:Ctx,t:Thread,b:Beat) {
  const {w}=ctx, past=records(ctx,t.id);
  if(w.phase!=='act') return '本段还不能办理。';
  if(b.afterDay && past.length && w.day<=past.at(-1)!.day) return '次日才能再核对。';
  if(b.time==='assembly'&&!w.playerAtAssembly) return '需在集会当晚到场。';
  if(b.time==='last'&&(w.day!==7||w.slot!=='evening')) return '约在第七夜。';
  if(b.time && !['assembly','last'].includes(b.time) && w.slot!==b.time) return '不是约定时段。';
  if(b.site && b.site!=='ANY' as string && w.player.location!==b.site) return '需到现场。';
  const who=resolveActor(ctx,t,b);
  if(b.actor && (!who||!npcsHere(ctx).includes(who))) return '当事人不在这里。';
  if(+t.id>=33 && past.length && living(ctx).length!==2) return '需等最后两人在镇。';
  if(b.action==='meeting' && npcsHere(ctx).length!==2) return '双方尚未同场。';
  if(b.action==='jointKey'&&!npcsHere(ctx).includes('N02')) return '巡查员尚未带钥匙到场。';
  if(b.action==='hasSale' && !w.player.purchases.N05) return '先实际成交，再来核对。';
  if(b.action==='deliverOrder'&&!w.flags['order:paid']) return '先向店主实际支付价码。';
  if(b.action==='archive' && !w.evidence.some(e=>e.clueId==='K04'&&e.foundBy==='PLAYER'&&!e.destroyed&&!e.forged)) return '须持有原件。';
  if(b.action==='chair' && !['N01','N02'].every(n=>w.assemblyPlan?.attending.includes(n as NpcId)))return '两个当事人都要出席。';
  if(b.action==='competing' && !['N01','N02'].every(n=>npcsHere(ctx).includes(n as NpcId)))return '两位收件人尚未同场。';
  if(b.action==='proxy' && !w.assemblyPlan?.absent.some(n=>w.npcs[n].alive)) return '本场没有缺席者。';
  if(b.action==='post' && !w.evidence.some(e=>!e.destroyed&&!e.forged&&e.knownBy.includes('PLAYER')&&e.kind==='physical')) return '没有可公布的实物。';
  if((b.action==='keepLast'||b.action==='waitBell')&&!npcsHere(ctx).includes(t.id==='24'?'N03':'N06')) return '约见的人不在场。';
  if(b.action==='atMill'&&!npcsHere(ctx).includes('N06')) return '向导还没到。';
  if(b.action==='lamp' && !w.flags.lampSigned) return '还没人来药铺接班点灯。';
  return undefined;
}
export function fieldView(ctx:Ctx) {
  return threads.flatMap(t=>{
    const past=records(ctx,t.id),b=t.beats[past.length];
    const blocked=b?barrier(ctx,t,b):undefined;
    if(!past.length && (!b||blocked)) return [];
    const actor=b && resolveActor(ctx,t,b);
    if (!past.length && !ctx.w.flags[actor ? `fieldContact:${actor}` : `fieldSite:${ctx.w.player.location}`]) return [];
    return [{id:t.id,title:t.title,step:past.length,total:t.beats.length,label:b?.label,actor:b&&resolveActor(ctx,t,b),site:b?.site,blocked,history:past.map(p=>p.result)}];
  });
}
export function fieldBeat(ctx:Ctx,id:string,step:number) {
  const t=threads.find(x=>x.id===id),b=t?.beats[step];
  if(!t||!b||step!==records(ctx,id).length||barrier(ctx,t,b))return;
  return {t,b,actor:resolveActor(ctx,t,b)};
}
export function fieldKnowledge(ctx:Ctx,id:NpcId) {
  return Object.values(ctx.w.fieldwork??{}).flat().filter(p=>p.actor===id).slice(-8).map(p=>({day:p.day,slot:p.slot,result:p.result}));
}
function proof(ctx:Ctx,actor:NpcId,text:string,against:boolean) {
  newEvidence(ctx,{kind:'witness',pointsTo:'PLAYER',origin:actor,foundBy:actor,location:ctx.w.player.location!,text,knownBy:[actor,'PLAYER'],exculpates:!against});
  addSusp(ctx,actor,'PLAYER',against?10:-5);
}
export function commitField(ctx:Ctx,t:Thread,b:Beat,actor:NpcId|undefined,words:string) {
  const {w}=ctx, loc=w.player.location!;
  const result=actor?`${ctx.cfg.npcById[actor]!.name}：${words}`:b.label;
  const flags=w.flags;
  const move=(id:NpcId,location:string,slot:string)=>{flags[`duty:${id}:${slot}`]=location;};
  switch(b.action) {
    case 'escortLedger':flags['escrowKey']=true;break;
    case 'jointKey':acceptChoice(ctx,'N02',{kind:'ledger',target:'N02'},'当场陪同查阅原账。');delete flags.escrowKey;break;
    case 'ledger':acceptChoice(ctx,actor!,{kind:'ledger',target:actor!},words);break;
    case 'archive':w.player.ledgerToAssembly=true;break;
    case 'chair':w.assemblyPlan!.host='N02'; flags['chair:day']=w.day;break;
    case 'privateOrder':flags['order:waiting']=true;break;
    case 'deliverOrder':{
      const ev=w.evidence.find(e=>e.id===flags['order:evidence']);if(!ev) throw Error('missing sealed order');
      if(!ev.knownBy.includes('N03')) ev.knownBy.push('N03');
      addMemory(w,{holder:'N03',kind:'saw',speaker:'N05',location:loc,text:ev.text,refId:ev.id});break;
    }
    case 'guide':move('N06','L6','afternoon');break;
    case 'independent':flags['independent:N06']=true;break;
    case 'watch':move(actor!,'L2','evening');flags.watchRelief=actor!;break;
    case 'shift':move(actor!,'L2',actor==='N03'?'morning':actor==='N04'?'afternoon':'evening');break;
    case 'hangBadge':flags['offWatch']=true;break;
    case 'competing':proof(ctx,'N02','两位当事人当场出示了不相容的独家承诺。',true);break;
    case 'proxy':flags.proxyWitness=w.assemblyPlan!.absent.find(n=>w.npcs[n].alive)!;break;
    case 'against':proof(ctx,actor??(flags.proxyWitness as NpcId),result,true);break;
    case 'sequence':acceptChoice(ctx,'N05',{kind:'withhold',target:'PLAYER'},'限于纠正此次指控');break;
    case 'mitigate':proof(ctx,actor!,result,false);if(t.id!=='17')acceptChoice(ctx,actor!,{kind:'withhold',target:'PLAYER'},words);break;
    case 'handover':proof(ctx,'N02','保管人核过两份回执。',false);break;
    case 'custody':{const e=w.evidence.find(e=>e.knownBy.includes('PLAYER')&&!e.destroyed);if(e){e.knownBy=e.knownBy.filter(n=>n!=='PLAYER');if(!e.knownBy.includes('N02'))e.knownBy.push('N02');}break;}
    case 'post':{const e=w.evidence.find(e=>!e.destroyed&&!e.forged&&e.knownBy.includes('PLAYER')&&e.kind==='physical')!;w.announcements.push({day:w.day,slot:w.slot,text:`核实栏：${e.text}`});break;}
    case 'bond':flags['weak:N06']=true;break;
    case 'depart':move('N03','L2','morning');break;
    case 'untilClose':flags['truce:assembly']=w.day;break;
  }
  if(t.id==='24' && actor==='N03') move('N03','L2','last');
  if(t.id==='28' && actor==='N06' && b.action==='mother') move('N06','L1','afternoon');
  if(b.action==='return'||b.action==='keepLast'||b.action==='waitBell') {
    const who=actor??(t.id==='24'?'N03':'N06');w.trust[`${who}>PLAYER`]=Math.min(100,getTrust(w,who,'PLAYER')+5);
  }
  const all=w.fieldwork??={};(all[t.id]??=[]).push({day:w.day,slot:w.slot,loc,actor:actor??'PLAYER',text:words,result});
  addClue(w,result,actor?'某人说':'我看到');w.stateVersion++;
}
export function assignDuties(ctx:Ctx) {
  const {w}=ctx;
  for(const id of living(ctx)) {
    if(w.assemblyPlan?.attending.includes(id)&&w.slot==='evening') continue;
    const last=w.day===7&&w.slot==='evening'&&w.flags[`duty:${id}:last`];
    const dest=last||w.flags[`duty:${id}:${w.slot}`];
    if(typeof dest!=='string'||!Object.hasOwn(ctx.cfg.locById,dest)||(w.closedUntil[dest as LocId]??0)>=w.day)continue;
    w.npcs[id].location=dest as typeof w.player.location;if(w.npcPlan[id])w.npcPlan[id]!.loc=dest as NonNullable<typeof w.player.location>;
    if(id===w.flags.watchRelief && dest==='L2' && w.slot==='evening' && records(ctx,'10').length===2)w.flags.lampSigned=w.day;
    delete w.flags[`duty:${id}:${last?'last':w.slot}`];
  }
}

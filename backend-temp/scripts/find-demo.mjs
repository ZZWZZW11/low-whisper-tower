// Offline route scouting: every state transition goes through the ordinary dispatcher.
import { Game } from '../src/engine/game.ts';
import { dispatch } from '../src/api/dispatch.ts';
import { playerView } from '../src/api/view.ts';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const [out, first='1', count='400']=process.argv.slice(2);
mkdirSync(out,{recursive:true});
for(let seed=+first;seed<+first+(+count);seed++){
 for(const goal of ['E06','E01','E02','E03','E04','E05','E07','E08','E09']){
  if(existsSync(join(out,goal+'.json')))continue;
  const g=await Game.start({root,seed});const steps=[];
  let rng=seed+goal.charCodeAt(2)*1709;
  const rand=n=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return Math.floor(rng/4294967296*n)};
  async function act(op,fields={}){const result=await dispatch(g,op,fields);steps.push({op,fields});return result;}
  const protect=({E01:'N01',E02:'N05',E07:'N06'})[goal];
  const trouble=['E04','E05','E08'].includes(goal);
  for(let t=0;t<21&&!g.w.result;t++){
   const {day,slot}=g.w,night=slot==='evening',meeting=night&&[2,4,6].includes(day);
   const here=()=>playerView(g).here.map(p=>p.id);
   const alive=id=>g.w.npcs[id].alive&&!g.w.npcs[id].fled;
   const residents=Object.keys(g.w.npcs).filter(alive);
   const open=g.choices().filter(l=>l.open).map(l=>l.loc);
   let loc='L1';
   const candidates=residents.filter(id=>id!==protect&&open.includes(g.w.npcs[id].location));
   const victim=candidates[rand(candidates.length)];
   if(goal==='E06')loc='L1';
   else if(trouble)loc=night?(meeting?'L1':goal==='E08'?'L4':'L5'):['L1','L3','L4','L5'][rand(4)];
   else if(goal==='E07' && alive('N06') && g.w.npcs.N06.corruption<2)loc=g.w.npcs.N06.location;
   else if(goal==='E01' && day>=2 && !night && !g.w.evidence.some(e=>e.clueId==='K04') && g.w.npcs.N01.location!=='L5')loc='L5';
   else if(goal==='E02' && g.w.player.purchases.N05!==2 && alive('N05') && !meeting && day>1)loc=g.w.npcs.N05.location;
   else if(t===0)loc='L3';
   else if(meeting && (g.canFileLedger()||day<=4||goal==='E01'&&!g.w.player.ledgerToAssembly))loc='L1';
   else if(night&&victim&&g.w.player.echo>=3&&g.w.player.danger>=40)loc=g.w.npcs[victim].location;
   else loc=t<6?'L1':open[rand(open.length)];
   if(!open.includes(loc))loc='L1';
   await act('choose',{loc});
   if(g.canFileLedger())await act('file_ledger');
   if(goal!=='E06'){
    if(goal==='E01'&&loc==='L5'&&!g.w.evidence.some(e=>e.clueId==='K04'))await act('search',{obj:'O07'});
    if(goal==='E07'&&here().includes('N06')&&g.w.npcs.N06.corruption<2){
     if(!g.w.flags['weak:N06'])await act('talk',{npc:'N06',kind:'probe',text:'那晚你听到了什么？'});
     if(g.w.npcs.N06.corruption===0)await act('corrupt',{npc:'N06',method:'deed'});
     if(g.w.npcs.N06.corruption===1)await act('corrupt',{npc:'N06',method:'promise'});
    }
    if(loc==='L3'&&!g.w.evidence.some(e=>e.clueId==='K03'))await act('observe');
    if(goal==='E02'&&here().includes('N05')&&!(g.w.player.purchases.N05>=2))await act('talk',{npc:'N05',kind:'ask',gift:true,buy:true,text:'你手上有什么消息？'});
    if(trouble && g.w.player.echo>0 && g.w.player.ap>=2)await act('forge',{npc:'N04',text:'钟门交接单'});
    let target=alive('N04')?'N04':victim;
    if(target===protect || !target)target=candidates[0];
    const ev=playerView(g).evidence.find(e=>e.pointsTo===target);
    for(let j=0;j<3&&g.w.player.ap>0;j++){
     const npcs=here();if(!npcs.length)break;
     const npc=npcs[rand(npcs.length)];
     if(trouble){
      await act('talk',{npc,kind:goal==='E08'?'threat':'lie',about:npc,lie:goal!=='E08',text:'那晚的事，我会告诉集会。'});
     } else if(day>2&&rand(3)===0){await act('talk',{npc,kind:'threat',text:'说出那晚的实情。'});}
     else if(target){await act('talk',{npc,kind:'free',about:target,...(ev?{ev:ev.id}:{}),text:target==='N04'?'酒壶上的刻字是谁的？':'请集会核查他的说法。'});}
    }
    const at=here().filter(id=>id!==protect);
    if(night&&!trouble&&at.length&&g.w.player.echo>=3&&g.w.player.danger>=40)await act('sever',{npc:at.includes(victim)?victim:at[rand(at.length)]});
   }
   await act('end');if(g.w.phase==='assembly_vote')await act('vote',{choice:'赞成'});
  }
  const result=playerView(g).result;
  if(result&&!existsSync(join(out,result.ending+'.json'))){writeFileSync(join(out,result.ending+'.json'),JSON.stringify({seed,steps,result},null,2));console.log(result.ending,seed,steps.length);}
 }
 if(Array.from({length:9},(_,i)=>existsSync(join(out,`E0${i+1}.json`))).every(Boolean))break;
}

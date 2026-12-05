// Search complete, legal action sequences from D1. Selection favours paths where
// the apprentice stays, the next assembly has evidence, and there are enough town deaths.
import {Game} from '../src/engine/game.ts';
import {dispatch} from '../src/api/dispatch.ts';
import {playerView} from '../src/api/view.ts';
import {getSusp} from '../src/core/state.ts';
import {Rng} from '../src/core/rng.ts';
import {existsSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=join(process.argv[2], 'E07.json');
const sampler=new Rng(Number(process.argv[3]??57297));
const seedGenes=()=>Array.from({length:22},()=>sampler.int(1,1000000));
const archive=new Map();

async function attempt(genes){
 const seed=genes[0]%5000+1, g=await Game.start({root,seed});
 const w=g.w, steps=[];
 const act=(op,fields={})=>{steps.push({op,fields});return dispatch(g,op,fields)};
 const live=id=>w.npcs[id].alive&&!w.npcs[id].fled;
 const known=()=>w.evidence.filter(e=>e.knownBy.includes('PLAYER')&&!e.destroyed&&!e.exculpates);
 const loc=id=>w.npcs[id].location;
 const shown=new Set();
 let score=0, signature='';
 for(let t=0;t<21&&!w.result;t++){
  const rng=new Rng(genes[t+1]),stage=w.slot, evening=stage==='evening';
  const suspects=['N04','N03','N01'].filter(live);
  const target=suspects.find(n=>n==='N04' && (w.day<=2||!live('N05')))??suspects.find(n=>n==='N03')??suspects[0];
  const cuttable=evening && w.player.danger>=40 && w.player.echo>=3;
  const cut=rng.pick(['N05','N05','N02']);
  const risky=evening && w.flags.f03Knows && live('N05');
  const ally=live('N06') && w.npcs.N06.corruption<2;
  const locations=[loc('N06'),'L1','L1','L2','L4','L5'];
  if(target==='N01' && !known().some(e=>e.pointsTo==='N01')) locations.push('L5','L5');
  if(target==='N03' && !known().some(e=>e.pointsTo==='N03')) locations.push('L2','L2');
  if(target==='N04' && !known().some(e=>e.pointsTo==='N04')) locations.push('L4','L3');
  let place=t===0?'L3':rng.pick(locations);
  if(evening && [2,4,6].includes(w.day) && rng.chance(.9))place='L1';
  if(ally && t>0 && rng.chance(.35))place=loc('N06');
  if(cuttable && live(cut) && rng.chance(.87))place=loc(cut);
  if(risky && rng.chance(.98))place=loc('N06');
  if(!g.choices().some(c=>c.open&&c.loc===place))place='L1';
  await act('choose',{loc:place});
  const here=()=>playerView(g).here.map(n=>n.id);
  if(cuttable){const victim=[cut,'N05','N02'].find(n=>here().includes(n));if(victim)await act('sever',{npc:victim});}
  if(ally&&here().includes('N06')){
   if(!w.flags['weak:N06'])await act('talk',{npc:'N06',kind:'probe',text:'你担心什么？'});
   if(w.npcs.N06.corruption===0)await act('corrupt',{npc:'N06',method:'deed'});
   if(w.npcs.N06.corruption===1)await act('corrupt',{npc:'N06',method:'promise'});
  }
  if(w.player.ap&&((place==='L2'&&!known().some(e=>e.clueId==='K01'))||(place==='L3'&&!known().some(e=>e.clueId==='K03')))) await act('observe');
  const object={L2:'O04',L4:'O06',L5:'O07'}[place];
  if(object&&w.player.ap>=2&&rng.chance(.83))await act('search',{obj:object});
  if(w.player.ap && here().includes('N06') && w.npcs.N06.psyche.F>51 && rng.chance(.75))await act('talk',{npc:'N06',kind:'soothe',text:'你先歇会儿。'});
  while(w.player.ap){
   const options=[];
   for(const id of here()){
    for(const ev of known()){
     if(!suspects.includes(ev.pointsTo)||id===ev.pointsTo)continue;
     const key=[w.day,id,ev.id].join('/');if(shown.has(key))continue;
     const weight=(ev.pointsTo===target?6:0)+(id==='N06'||id==='N02'?2:0)+rng.next()*7;
     options.push({id,ev,key,weight});
    }
   }
   if(!options.length)break;
   const {id,ev,key}=options.sort((a,b)=>b.weight-a.weight)[0];shown.add(key);
   await act('talk',{npc:id,kind:'free',about:ev.pointsTo,ev:ev.id,text:ev.text});
  }
  await act('end');if(w.phase==='assembly_vote')await act('vote',{choice:['PLAYER','N06'].includes(w.assembly.pending.accused)?'反对':'赞成'});
  if(!live('N06')||!w.player.alive)break;
  const deaths=w.events.filter(e=>e.kind==='death'),town=deaths.filter(e=>e.attribution?.source!=='玩家').length;
  const victims=deaths.map(e=>e.target).sort().join('/');
  const pressure=suspects.filter(live).flatMap(v=>here().filter(n=>n!==v).map(n=>getSusp(w,n,v)));
  const value=deaths.length*48+Math.min(3,town)*42+w.npcs.N06.corruption*14+Math.max(0,...pressure)*.12 - t*.65 -Object.values(w.npcs).filter(n=>n.fled).length*90;
  if(value>score){score=value;signature=victims+'@'+Math.floor(t/3)+'@'+w.npcs.N06.corruption;}
 }
 const result=playerView(g).result;
 if(result?.ending==='E07'){writeFileSync(output,JSON.stringify({seed,steps,result},null,2));console.log('E07',seed);return;}
 const old=archive.get(signature);if(!old||score>old.score||score===old.score&&sampler.chance(.13))archive.set(signature,{score,genes});
}
for(let i=0;i<65000&&!existsSync(output);i++){
 let genes=seedGenes();
 if(archive.size&&sampler.chance(.94)){
  const options=[...archive.values()].sort((a,b)=>b.score-a.score);
  genes=[...sampler.pick(options.slice(0,sampler.chance(.75)?8:45)).genes];
  const mutations=sampler.int(1,5);for(let m=0;m<mutations;m++)genes[sampler.int(0,21)]=sampler.int(1,1000000);
 }
 await attempt(genes);
}

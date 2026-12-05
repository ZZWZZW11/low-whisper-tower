// Focused follow-up to the jug accusation: a second physical exhibit for the next assembly.
import {Game} from '../src/engine/game.ts';
import {dispatch} from '../src/api/dispatch.ts';
import {playerView} from '../src/api/view.ts';
import {existsSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)), out=process.argv[2];
for(let i=0;i<9000;i++) {
 const goals=['E01','E02','E07'].filter(e=>!existsSync(join(out,e+'.json')));if(!goals.length)break;
 for(const goal of goals){
 const seed=i%37+1+(Math.floor(i/750)*37); const g=await Game.start({root,seed});const steps=[];
 let rn=i+901;const rand=n=>{rn=(Math.imul(rn,1664525)+1013904223)>>>0;return Math.floor(rn/2**32*n)};
 const keep=({E01:'N01',E02:'N05',E07:'N06'})[goal],second=goal==='E01'?'N03':i%2===0?'N03':'N01';
 const op=async(name,fields={})=>{steps.push({op:name,fields});return dispatch(g,name,fields)};
 const alive=id=>g.w.npcs[id].alive&&!g.w.npcs[id].fled;
 const here=()=>playerView(g).here;
 for(let t=0;t<21&&!g.w.result;t++){
  const w=g.w, evening=w.slot==='evening',assembly=evening&&[2,4,6].includes(w.day);
  const owned=()=>w.evidence.filter(e=>e.knownBy.includes('PLAYER')&&!e.destroyed);
  const has=k=>owned().some(e=>e.clueId===k);
  const primary=goal==='E07'?'N01':'N04';
  const victim=[primary,second,...['N04','N03','N01'].filter(n=>n!==keep)].find(alive);
  const cuts=['N02','N05','N01','N03','N04','N06'].filter(n=>n!==keep&&n!==victim&&alive(n));
  let loc='L1';
  if(t===0&&primary==='N04')loc='L3';
  if(goal==='E07'&&alive('N06')&&w.npcs.N06.corruption<2)loc=w.npcs.N06.location;
  else if(!evening&&(!has('K04')&&(victim==='N01'||goal==='E01'&&w.day>=3))&&w.npcs.N01.location!=='L5')loc='L5';
  else if(!evening&&!has('K01')&&w.day>=2&&(victim==='N03'||t===3))loc='L2';
  else if(goal==='E02'&&alive('N05')&&!(w.player.purchases.N05>=2)&&!assembly&&[0,3,6,7].includes(t))loc='L3';
  else if(t>5&&(!assembly||!alive(victim))){
   if(evening&&w.player.echo>=3&&w.player.danger>=40&&cuts.length)loc=w.npcs[cuts[rand(cuts.length)]].location;
   else if(!evening&&w.player.danger<40&&rand(2)===0)loc=['L2','L4','L5'][rand(3)];
   else if(!evening&&rand(3)===0)loc=['L3','L4','L5'][rand(3)];
  }
  if(assembly&&goal==='E01'&&!w.player.ledgerToAssembly&&has('K04'))loc='L1';
  if(!g.choices().find(c=>c.loc===loc&&c.open))loc='L1';
  await op('choose',{loc});if(g.canFileLedger())await op('file_ledger');
  if(loc==='L3'&&!has('K03')||loc==='L2'&&!has('K01'))await op('observe');
  if(loc==='L5'&&!has('K04')||!evening&&t>=6&&w.player.danger<40&&['L2','L4','L5'].includes(loc)&&rand(4)!==0)await op('search',{obj:{L2:'O04',L4:'O06',L5:'O07'}[loc]});
  if(goal==='E02'&&here().some(n=>n.id==='N05')&&!(w.player.purchases.N05>=2)&&w.player.ap)await op('talk',{npc:'N05',kind:'ask',gift:true,buy:true,text:'你手上有什么消息？'});
  if(goal==='E07'&&here().some(n=>n.id==='N06')&&w.npcs.N06.corruption<2){
    if(!w.flags['weak:N06'])await op('talk',{npc:'N06',kind:'probe',text:'那晚怎么了？'});
    if(!w.npcs.N06.corruption&&w.player.ap)await op('corrupt',{npc:'N06',method:'deed'});
    if(w.npcs.N06.corruption===1&&w.player.ap)await op('corrupt',{npc:'N06',method:'promise'});
  }
  const present=here().map(n=>n.id), cut=cuts.filter(n=>present.includes(n));
  if(evening&&w.player.echo>=3&&w.player.danger>=40&&cut.length)await op('sever',{npc:cut[rand(cut.length)]});
  const who=here().filter(n=>n.id!==victim).map(n=>n.id);const proof=owned().find(e=>e.pointsTo===victim);
  if(who.length&&victim&&proof){const times=t<=5?1+rand(3):3;for(let j=0;j<times&&w.player.ap;j++){
    const npc=j===0&&who.includes('N02')?'N02':who[rand(who.length)];
    await op('talk',{npc,kind:'free',about:victim,ev:proof.id,text:proof.text});
  }}
  await op('end');if(w.phase==='assembly_vote')await op('vote',{choice:w.assembly.pending.accused==='PLAYER'?'反对':'赞成'});
 }
 const result=playerView(g).result;
 if(result&&!existsSync(join(out,result.ending+'.json'))){writeFileSync(join(out,result.ending+'.json'),JSON.stringify({seed,steps,result},null,2));console.log(result.ending,seed,i);}
 }
}

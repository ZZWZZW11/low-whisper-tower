// Try neighbouring legal routes. Re-run every candidate in a fresh game; no world edits.
import {Game} from '../src/engine/game.ts';
import {dispatch} from '../src/api/dispatch.ts';
import {playerView} from '../src/api/view.ts';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.argv[2];
for(let i=0;i<22000;i++){
 for(const goal of ['E02','E07']){
  if(existsSync(join(out,goal+'.json')))continue;
  const old=JSON.parse(readFileSync(join(out,(i%2?'E01':'E03')+'.json'),'utf8'));const seed=i%8<4?old.seed:1+Math.floor(i/8)%700;
  const g=await Game.start({root,seed}),steps=[];let r=Math.imul(i+9,2654435761)>>>0;const rnd=n=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return Math.floor(r/2**32*n)};
  const notes=[];for(const s of old.steps){if(s.op==='choose')notes.push([]);notes.at(-1).push(s);}
  const op=async(op,fields={})=>{steps.push({op,fields});return dispatch(g,op,fields)};
  const keep=goal==='E02'?'N05':'N06';const dead=id=>!g.w.npcs[id].alive;const locOf=id=>g.w.npcs[id].location;
  const victim=(i%2?'N03':'N01'), cuts=['N02',victim==='N01'?'N03':'N01','N05','N04'].filter(q=>q!==keep);
  for(let t=0;t<21&&!g.w.result;t++){
   const row=notes[t]??[{op:'choose',fields:{loc:'L1'}}],w=g.w,night=w.slot==='evening',asm=night&&[2,4,6].includes(w.day);
   let loc=row[0].fields.loc;const needBuys=goal==='E02'&&!(w.player.purchases.N05>=2);
   if(needBuys&&((t===0)||(dead('N04')&&!night&&rnd(3)===0)))loc=locOf('N05');
   if(goal==='E07'&&w.npcs.N06.corruption<2&&t>0&&t<5)loc=locOf('N06');
   if(goal==='E07'&&night&&dead('N04')&&!dead('N05')&&!dead('N06')&&locOf('N05')===locOf('N06'))loc=locOf('N06');
   else if(night&&t>=8&&w.player.danger>=40&&w.player.echo>=3&&(!asm||rnd(3)!==0)){
    const targets=cuts.filter(n=>!dead(n)&&locOf(n));if(targets.length)loc=locOf(targets[rnd(targets.length)]);
   }
   if(t>6&&!night&&rnd(5)===0)loc=['L1','L4','L3','L5','L2'][rnd(5)];
   if(!g.choices().some(c=>c.loc===loc&&c.open))loc='L1';
   await op('choose',{loc});const here=()=>playerView(g).here.map(n=>n.id);const evs=()=>playerView(g).evidence;
   if(needBuys&&here().includes('N05'))await op('talk',{npc:'N05',kind:'ask',gift:true,buy:true,text:'你手上有什么消息？'});
   if(goal==='E07'&&here().includes('N06')&&w.npcs.N06.corruption<2){
    if(!w.flags['weak:N06'])await op('talk',{npc:'N06',kind:'probe',text:'那晚怎么了？'});
    if(!w.npcs.N06.corruption&&w.player.ap)await op('corrupt',{npc:'N06',method:'deed'});
    if(w.npcs.N06.corruption===1&&w.player.ap)await op('corrupt',{npc:'N06',method:'promise'});
   }
   const candidates=cuts.filter(n=>here().includes(n));
   if(night&&candidates.length&&w.player.danger>=40&&w.player.echo>=3){const pick=goal==='E07'&&candidates.includes('N05')?'N05':candidates[rnd(candidates.length)];await op('sever',{npc:pick});}
   if(loc==='L3'&&!evs().some(e=>e.text.includes('酒壶'))||loc==='L2'&&!evs().some(e=>e.text.includes('药柜封签')))await op('observe');
   if(w.player.ap>=2&&['L2','L4','L5'].includes(loc)&&(row.some(s=>s.op==='search')||w.player.danger<40&&rnd(3)!==0||victim==='N01'&&loc==='L5'&&!evs().some(e=>e.pointsTo==='N01')))await op('search',{obj:{L2:'O04',L4:'O06',L5:'O07'}[loc]});
   const target=dead('N04')?victim:'N04';const ev=evs().find(e=>e.pointsTo===target&&(!e.text.includes('扶走')));
   const candidates2=here().filter(n=>n!==target);
   if(ev&&candidates2.length){const num=row.some(s=>s.op==='talk')?3:1;for(let j=0;j<num&&w.player.ap;j++){
    const npc=candidates2.includes(keep)&&t>5&&j===0?keep:candidates2.includes('N02')&&j===0?'N02':candidates2[rnd(candidates2.length)];
    await op('talk',{npc,kind:'free',about:target,ev:ev.id,text:ev.text});
   }}
   await op('end');if(w.phase==='assembly_vote')await op('vote',{choice:w.assembly.pending.accused==='PLAYER'?'反对':'赞成'});
  }
  const result=playerView(g).result;
  if(result&&!existsSync(join(out,result.ending+'.json'))){writeFileSync(join(out,result.ending+'.json'),JSON.stringify({seed,steps,result},null,2));console.log(result.ending,seed,i);}
 }
 if(['E02','E07'].every(e=>existsSync(join(out,e+'.json'))))break;
}

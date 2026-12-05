import {Game} from '../src/engine/game.ts';
import {dispatch} from '../src/api/dispatch.ts';
import {playerView} from '../src/api/view.ts';
import {existsSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const [out,offset='0',limit='5000']=process.argv.slice(2);
for(let i=+offset;i<+offset+(+limit);i++){
 for(const goal of ['E01','E02','E03','E07','E09']){
  if(existsSync(join(out,goal+'.json')))continue;
  const seed=3+Math.floor(i/4), g=await Game.start({root,seed}); const steps=[];
  const doIt=async(op,fields={})=>{steps.push({op,fields});return dispatch(g,op,fields)};
  const keep={E01:'N01',E07:'N06',E02:'N05',E03:'N02'}[goal];
  const live=id=>g.w.npcs[id].alive&&!g.w.npcs[id].fled;
  const locOf=id=>g.w.npcs[id].location;
  const has=k=>g.w.evidence.find(e=>e.clueId===k&&e.knownBy.includes('PLAYER'));
  let r=i+83;const rand=n=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return Math.floor(r/2**32*n)};
  for(let t=0;t<21&&!g.w.result;t++){
   const w=g.w, night=w.slot==='evening', asm=night&&[2,4,6].includes(w.day);
   const low=w.player.danger<40;
   let target=(['N04',...(goal==='E07'?['N05','N01','N03','N02']:goal==='E01'?['N03','N02','N05','N06']:['N01','N03','N02','N05','N06'])]).find(n=>n!==keep&&live(n));
   const order=i%4<2?['N05','N02','N03','N01','N04','N06']:['N03','N02','N05','N06','N01','N04'];
   const cut=order.filter(n=>live(n)&&n!==keep&&n!==target);
   let loc=t===0?'L3':'L1';
   if(t>=6){
    if(goal==='E07'&&live('N06')&&w.npcs.N06.corruption<2)loc=locOf('N06');
    else if(!night&&target==='N03'&&!has('K01'))loc='L2';
    else if(!night&&(goal==='E01'||target==='N01')&&!has('K04')&&locOf('N01')!=='L5')loc='L5';
    else if(goal==='E02'&&live('N05')&&!(w.player.purchases.N05>=2))loc='L3';
    else if(!night&&low)loc=['L2','L4','L5'][rand(3)];
    else if(!night)loc=i%3===0?'L1':locOf('N02')??'L1';
    else if(!low&&w.player.echo>=3&&cut.length)loc=locOf(cut[rand(Math.min(3,cut.length))]);
    if(asm&&(goal==='E01'&&!w.player.ledgerToAssembly||w.day===4&&i%2===0))loc='L1';
    if(goal==='E07'&&live('N05')&& !live('N04')&&live('N06')&&night&&locOf('N06')===locOf('N05'))loc=locOf('N06');
   }
   if(goal==='E07'&&t===1)loc=locOf('N06');
   if(goal==='E02'&&t===3)loc='L3';
   if(!g.choices().some(c=>c.loc===loc&&c.open))loc='L1';
   await doIt('choose',{loc});
   if(g.canFileLedger())await doIt('file_ledger');
   const here=()=>playerView(g).here.map(n=>n.id);
   if(t===0||loc==='L2'&&!has('K01'))await doIt('observe');
   if(goal==='E02'&&here().includes('N05')&&!(w.player.purchases.N05>=2))await doIt('talk',{npc:'N05',kind:'ask',gift:true,buy:true,text:'你手上有什么消息？'});
   if(goal==='E07'&&here().includes('N06')&&w.npcs.N06.corruption<2){
    if(!w.flags['weak:N06'])await doIt('talk',{npc:'N06',kind:'probe',text:'那晚怎么了？'});
    if(!w.npcs.N06.corruption)await doIt('corrupt',{npc:'N06',method:'deed'});
    if(w.npcs.N06.corruption===1)await doIt('corrupt',{npc:'N06',method:'promise'});
   }
   if(t>=6&&w.player.ap>=2&&['L2','L4','L5'].includes(loc)&&(low||loc==='L5'&&!has('K04')))
    await doIt('search',{obj:{L2:'O04',L4:'O06',L5:'O07'}[loc]});
   if(target==='N02'&&!playerView(g).evidence.some(e=>e.pointsTo===target)&&w.player.ap>=2&&w.player.echo>=1)await doIt('forge',{npc:target,text:'一页巡查记录'});
   if(night&&w.player.echo>=3&&!low){let victim=cut.find(n=>here().includes(n))??here().find(n=>n!==keep);if(victim)await doIt('sever',{npc:victim});}
   const eligible=here().filter(n=>n!==target);const ev=playerView(g).evidence.find(e=>e.pointsTo===target);
   if(target&&ev&&eligible.length){const rounds=(t<6&&i%4===0)?1:3;for(let k=0;k<rounds&&w.player.ap;k++){
    const npc=eligible.includes('N02')&&k===0?'N02':eligible[k%eligible.length];
    await doIt('talk',{npc,kind:'free',about:target,ev:ev.id,text:`请核实这份证物：${ev.text}`});
   }}
   await doIt('end');if(w.phase==='assembly_vote')await doIt('vote',{choice:w.assembly.pending.accused==='PLAYER'?'反对':'赞成'});
  }
  const result=playerView(g).result;
  if(result&&!existsSync(join(out,result.ending+'.json'))){writeFileSync(join(out,result.ending+'.json'),JSON.stringify({seed,steps,result},null,2));console.log(result.ending,seed);}
 }
 if(['E01','E02','E03','E07','E09'].every(e=>existsSync(join(out,e+'.json'))))break;
}

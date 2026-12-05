// Legal player inputs only. Baseline itineraries supply the surrounding town
// investigation. A separate transcript records every accepted field interaction.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {Game} from '../src/engine/game.ts';
import {dispatch} from '../src/api/dispatch.ts';
import {playerView} from '../src/api/view.ts';
import {useModel,fixtureReply} from '../tests/dialogueFixture.ts';
import {threads} from '../src/engine/threads/catalog.ts';

const [directory,out]=process.argv.slice(2);
mkdirSync(out,{recursive:true});
const origins=['E01','E02','E03','E04','E05','E06','E07','E08','E01'];
const group=t=>Math.floor((Number(t.id)-1)/4);
const reports=[];
export async function play(t,{detour=false,seedOverride,base=origins[group(t)],start=0,limit=21,delay=0}={}) {
  const expected=`E0${group(t)+1}`,route=JSON.parse(readFileSync(join(directory,base+'.json')));
  const seed=seedOverride??route.seed,g=await Game.start({root:join(import.meta.dirname,'..'),seed});
  let scripted,slot=-1,visited=0;
  const transcript=[],steps=[],model=[];
  const transport=useModel(g,q=>{
    const answer=scripted??(q.action?.field?{say:`我同意：${q.action.field}。`,source:null,agrees:true}:fixtureReply(q));
    model.push({npc:q.resident.id,question:q.playerSaid,answer});return answer;
  });
  async function go(op,fields) {
    const r=await dispatch(g,op,fields);steps.push({op,fields,ok:r?.ok!==false});return r;
  }
  const current=()=>playerView(g).fieldwork.find(f=>f.id===t.id);
  async function interact() {
    for(let i=0;i<t.beats.length;i++) {
      const f=current();if(!f?.label||f.blocked||slot<start || (f.step>0&&slot<delay))break;
      const r=await go('fieldwork',{thread:t.id,step:String(f.step),text:f.label});
      if(!r.ok||current()?.step!==f.step+1) throw Error(`Did not commit ${t.id}/${f.step}: ${r.msg}`);
      transcript.push({day:g.w.day,slot:g.w.slot,loc:g.w.player.location,action:f.label,reply:r.msg});
    }
  }
  function location(defaultLoc) {
    if(!detour||slot<start||slot>=limit)return defaultLoc;
    const p=g.w.fieldwork?.[t.id]??[], b=t.beats[p.length];
    if(!b|| b.afterDay&&p.at(-1)?.day===g.w.day || b.time==='assembly'&&!(g.w.slot==='evening'&&[2,4,6].includes(g.w.day)) || b.time==='evening'&&g.w.slot!=='evening'||b.time==='last'&&slot!==20)return defaultLoc;
    if(b.action==='hasSale'&&!g.w.player.purchases.N05)return defaultLoc;
    if(b.action==='archive'&&!g.canFileLedger()&&!g.w.evidence.some(e=>e.clueId==='K04'&&e.foundBy==='PLAYER'))return defaultLoc;
    if(+t.id>=33 && p.length)return defaultLoc;
    let loc=b.site==='ANY'?defaultLoc:b.site??g.w.npcs[b.actor==='first'?g.w.flags.proxyWitness:b.actor]?.location;
    if((b.action==='deliverOrder'&&!g.w.flags['order:paid']))loc='L3';
    return g.choices().find(c=>c.loc===loc&&c.open)?loc:defaultLoc;
  }
  async function pay(){if(g.w.flags['order:waiting']&&g.w.npcs.N05.location===g.w.player.location)await go('talk',{npc:'N05',kind:'ask',buy:true,gift:true,text:'我替白芷付，给我封好。'});}
  try {
    for(const item of route.steps){
      if(g.w.result)break;
      let {op,fields}=item;
      if(t.id==='10' && op==='file_ledger')continue;
      if(op==='choose'){slot++;fields={loc:t.id==='22'&&slot===0?'L3':location(fields.loc)};visited++;}
      if(op==='end'){
        await interact();await pay();await interact();
        if(+t.id>=33 && slot===20 && current()?.step===t.beats.length){
          const pair=playerView(g).here;
          if(pair.length===2)for(const [a,b] of [pair,[...pair].reverse()]){
            scripted={say:`今晚面对${b.name}我也不退。`,source:null,social:{kind:'confront',target:b.id}};
            await go('conversation',{npc:a.id,text:`会面时你会怎么面对${b.name}？`});scripted=undefined;
          }
        }
      }
      await go(op,fields);
      if(op==='choose'){if(t.id==='22'&&slot===0)await go('observe',{});await interact();await pay();}
      if(op==='end' && g.w.phase==='assembly_vote' && !route.steps.some(x=>x.op==='vote'))await go('vote',{choice:'弃权'});
    }
    while(!g.w.result && visited<32){
      if(g.w.phase==='assembly_vote'){await go('vote',{choice:'弃权'});continue;}
      if(g.w.phase==='choose_location'){slot++;visited++;await go('choose',{loc:location('L1')});}
      await interact();await pay();await go('end',{});
    }
    const view=playerView(g),n=(g.w.fieldwork?.[t.id]??[]).length;
    const result={id:t.id,title:t.title,seed,expected,actual:view.result?.ending,completed:n,total:t.beats.length,passed:n===t.beats.length&&view.result?.ending===expected,transcript,steps,model};
    return result;
  } finally {transport.mock.restore();}
}
for(const t of threads.filter(t=>!process.env.ONLY||process.env.ONLY.split(',').includes(t.id))){
  let best;
  const variants=[{}, {detour:true}, ...[1,2,3,4,5,6,7,8,9,10,12,14,16].flatMap(start=>[{start},{start,detour:true}]), ...[1,2,3,4,5,6,7].map(limit=>({detour:true,limit})),...['E01','E02','E03','E04','E05','E07','E08'].flatMap(base=>[{}, {start:2},{start:4},{start:6},{start:11},{detour:true},{detour:true,start:3}].map(v=>({base,...v}))),...Array.from({length:20},(_,delay)=>({delay})),...Array.from({length:800},(_,i)=>({seedOverride:i+1,detour:i%2===0}))];
  for(const v of variants){
    const r=await play(t,v);
    if(!best||r.passed||r.completed>best.completed)best={...r,variant:v};
    if(r.passed)break;
  }
  writeFileSync(join(out,t.id+'.json'),JSON.stringify(best,null,2));
  const {id,title,completed,total,expected,actual,passed}=best;
  console.log(`${id} ${completed}/${total} ${actual} -> ${expected} ${passed?'PASS':'OPEN'}`);
  reports.push({id,title,completed,total,expected,actual,passed});
}
writeFileSync(join(out,'summary.json'),JSON.stringify(reports,null,2));
if(reports.some(r=>!r.passed))process.exitCode=1;

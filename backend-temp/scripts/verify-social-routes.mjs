// Player-input replay with a deterministic dialogue transport; never inject state or endings.
// node scripts/verify-social-routes.mjs <directory containing the eight baseline routes>
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Game} from '../src/engine/game.ts';
import {dispatch} from '../src/api/dispatch.ts';
import {playerView} from '../src/api/view.ts';
import {fixtureReply,useModel} from '../tests/dialogueFixture.ts';

// Only mock transport output during the particular conversation. Never send
// the requested decision to the engine as part of the player's action.
async function run(base,expected,variant) {
  const {seed,steps}=JSON.parse(readFileSync(join(process.argv[2],base+'.json'),'utf8'));
  const g=await Game.start({root:join(import.meta.dirname,'..'),seed});
  let scripted, injected=0;
  const transport=useModel(g,q=>scripted??((variant==='refused' && q.action?.recruit || variant==='noSale' && q.action?.purchase) ? {say:'我不想再牵扯进来了。',source:null}:fixtureReply(q)));
  async function speak(npc,words,kind,target,say) {
    scripted={say,source:null,social:{kind,target}};
    try {
      const r=await dispatch(g,'conversation',{npc,text:words});
      assert.equal(r.data?.say,say,`${variant}: ${npc} ${kind}`);
      injected++;
    } finally {scripted=undefined;}
  }
  try {
    for(const {op,fields} of steps) {
      if(g.w.result) break;
      const {day,slot}=g.w;
      if(variant==='privateLedger' && op==='file_ledger') {
        await speak('N01','我们只私下查，不把账交集会，明早见？','confidence','N01','我同意私下核查，明早在广场等你。');
        continue; // player keeps the confidence rather than submitting the page
      }
      if(variant==='authorized' && day===1 && slot==='afternoon' && op==='end')
        await speak('N01','我能自己去镇公所翻原账吗？','ledger','N01','你去核原账，会上再说。');
      if(variant==='introduced' && day===2 && slot==='morning' && op==='talk' && fields.buy)
        await speak('N02','帮我向酒馆店主引见一下，价钱我自己谈。','introduce','N05','我去酒馆替你引见，买卖你自己谈。');
      if(variant==='apprentice' && day===1 && slot==='evening' && op==='end')
        await speak('N04','可以替我和阿朔说一声吗？','introduce','N06','我下段去找阿朔，替你引见。');
      if((variant==='vote'||variant==='recant') && day===6 && slot==='evening' && op==='end') {
        await speak('N05','你若不信指控，能当场反对吗？','withhold','PLAYER','这项指控我不认，会投反对。');
        if(variant==='recant') await speak('N05','若我拿不出这些物证呢？','withdraw','PLAYER','那我不再替你担保。');
      }
      if((variant==='truce'||variant==='abandoned') && day===7 && slot==='evening' && op==='end') {
        await speak('N01','今晚你能不能先别冲我来？','truce','PLAYER','今晚我不动你。');
        if(variant==='abandoned') await speak('N01','如果我不再遵守约定呢？','withdraw','PLAYER','那方才的约定就作废。');
      }
      if((variant==='mutual'||variant==='backdown') && day===7 && slot==='evening' && op==='end') {
        await speak('N01','你准备怎么面对她？','confront','N03','今晚见白芷，我不会退。');
        await speak('N03','你自己愿意与镇长对峙吗？','confront','N01','若是当面对峙，我也不退。');
        if(variant==='backdown') await speak('N03','到此为止还来得及吗？','withdraw','N01','我收回刚才的决定。');
      }
      await dispatch(g,op,fields);
    }
    const v=playerView(g);
    console.log(`${base} seed=${seed} ${variant}: ${v.result?.ending}, day=${v.time.day}, decisions=${injected}`);
    assert.equal(v.phase,'ended');assert.equal(v.result.ending,expected);
    if(variant==='authorized') assert.ok(g.w.npcs.N01.social.some(p=>p.kind==='ledger'&&p.status==='kept') && g.w.player.ledgerToAssembly);
    if(variant==='introduced'||variant==='apprentice') assert.ok(g.w.memories.some(m=>m.kind==='saw'&&m.text.includes('引见')&&m.holder===(variant==='introduced'?'N05':'N06')));
    if(variant==='mutual') {assert.equal(v.result.casualties.length,6);assert.equal(g.w.events.filter(e=>e.attribution?.actionId==='MUTUAL').length,2);}
    if(variant==='refused') assert.equal(g.w.npcs.N06.corruption,0);
  } finally {transport.mock.restore();}
}
const cases=[['E01','E01','authorized'],['E02','E02','introduced'],['E02','E06','noSale'],['E01','E03','privateLedger'],['E07','E07','apprentice'],['E07','E06','refused'],['E04','E04','recant'],['E04','E05','vote'],['E08','E06','truce'],['E08','E08','abandoned'],['E01','E09','mutual'],['E01','E01','backdown']];
for(const args of cases) {try {await run(...args);} catch(e) {console.error(args,e.message);process.exitCode=1;}}

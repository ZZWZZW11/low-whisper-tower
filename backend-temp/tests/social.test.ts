import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {Game} from '../src/engine/game.ts';
import {dispatch} from '../src/api/dispatch.ts';
import {useModel} from './dialogueFixture.ts';

test('同种子：守住阿朔的秘密则次晨赴约；当众违约则撤回。同一句闲聊不叠加信任',async()=>{
  for(const expose of [false,true]) {
    const g=await Game.start({root:join(import.meta.dirname,'..'),seed:215});
    while(g.w.day!==2 || g.w.slot!=='evening') {
      await g.chooseLocation('L1');await g.endSlot();
    }
    await g.chooseLocation('L1');
    const scripted=(kind:string,say:string)=>({source:null,say,social:{kind,target:'N06'}});
    let answer:unknown=scripted('confidence','你不当众提我，我明早去广场找你。');
    const transport=useModel(g,()=>answer);
    try {
      async function tell(text:string) {const r=await g.conversation('N06','say',text,'');assert.ok(r.ok);}
      await tell('我愿意替你保密，我们明早广场见。');
      assert.equal(g.w.npcs.N06.social?.[0]?.status,'pending');
      if(expose) {answer=scripted('expose','当着集会的人点我的名，我们的约定作废。');await tell('大家听好，这件事是阿朔私下告诉我的。');}
      else {answer={source:null,say:'好。'};await tell('回头见。');await tell('回头见。');}
      const r=await g.endSlot();if(r.awaitingVote) await dispatch(g,'vote',{choice:'弃权'});
      await g.chooseLocation('L1');
      assert.equal(g.w.npcs.N06.social?.[0]?.status,expose?'broken':'kept');
      assert.equal(g.w.clueBook.some(c=>c.text.includes('阿朔如约')), !expose);
    } finally {transport.mock.restore();}
  }
});

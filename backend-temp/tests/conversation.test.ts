import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Game } from '../src/engine/game.ts';
import { NPC_IDS } from '../src/core/types.ts';
import { conversationView } from '../src/engine/conversation.ts';
import { useModel } from './dialogueFixture.ts';

const root=join(import.meta.dirname,'..');

test('半句不结算；一次试探未果，次日仍可追问并按原规则结算',async()=>{
  const g=await Game.start({root,seed:7}); await g.chooseLocation('L1');
  const hint={key:'account:N04',question:'昨晚巡过夜吗？'};
  useModel(g,q=>{
    if(q.playerSaid==='打个招呼') return {say:'我脚上还湿着。',source:null,hint};
    if(q.playerSaid==='后来呢') return {say:'那天晚上啊....',source:hint.key};
    if(q.playerSaid==='说清楚') return {say:'换个时候再谈。',source:null,declined:true};
    return {say:'昨晚我沿街巡了一圈。',source:hint.key};
  },true,'这件事我先不谈。');
  await g.conversation('N04','say','打个招呼','');
  const token=conversationView(g.ctx,'N04').offer!; await g.conversation('N04','preview','',token);
  const before=g.w.player.ap;
  for (const text of ['后来呢','说清楚']) {
    const r=await g.talk({target:'N04',kind:'probe',text});
    assert.equal(r.data?.stance,'回避'); assert.equal(r.data?.cost,0);
  }
  assert.equal(g.w.player.ap,before); assert.equal(g.w.player.talksThisSlot.N04??0,0);
  assert.ok(!g.w.clueBook.some(c=>c.text.includes('那天晚上啊')));
  g.w.day++;const follow=conversationView(g.ctx,'N04');
  assert.equal(follow.question,hint.question); assert.notEqual(follow.offer,token);
  const r=await g.conversation('N04','confirm','',follow.offer!);
  assert.equal(r.data?.stance,'掩饰 · 谎话');assert.equal(r.data?.cost,1);
});
afterEach(()=>mock.restoreAll());

test('六人的两种发言入口都逐轮调用服务，直接返回当轮生成的原话',async()=>{
  for(const id of NPC_IDS) {
    const g=await Game.start({root,seed:7}); await g.chooseLocation(g.w.npcs[id].location!);
    const nonce=crypto.randomUUID(); let turns=0;
    const transport=useModel(g,()=>({say:`${nonce}:${++turns}`,source:null}));
    for(const text of ['你是谁？','你那晚巡过夜吗？']) {
      const r=await g.conversation(id,'say',text,'');
      assert.equal(r.data?.say,`${nonce}:${turns}`);assert.equal(r.data?.source,'model');
    }
    const r=await g.talk({target:id,kind:'probe',text:'再说一遍？'});
    assert.equal(r.data?.say,`${nonce}:3`);
    assert.equal(transport.mock.callCount(),6);
    assert.equal(g.w.player.ap,3,'只回应但未提供调查消息的试探不扣点'); transport.mock.restore();
  }
});

test('戚守说出的原话、白芷听到的来源和跨日回忆一致；拒答、听距外和玩家转告不产生亲闻',async()=>{
  for(const [seed,disclose] of [[7,true],[7,false],[1,true]] as const) {
    const g=await Game.start({root,seed}); await g.chooseLocation('L1');
    const account=`那趟我沿街走过，${crypto.randomUUID()}。`, dodge='靴子都还潮着呢。';
    const relay='他当面说自己走过一趟，我没跟着去。', player='戚守跟我说他那夜在巡。';
    let sawPlayer=false,sawSelf=false;
    const transport=useModel(g,q=>{
      if(q.resident.id==='N04') return {say:disclose?account:dodge,source:disclose?'account:N04':null};
      const heard=q.sources.find(s=>s.content===account && s.speaker==='N04' && s.channel==='heard');
      sawPlayer=q.sources.some(s=>s.content===player && s.speaker==='PLAYER');
      sawSelf=q.history.some(t=>t.player===player && t.day===1);
      return {say:heard?relay:'我只有你的说法。',source:heard?.key??null};
    });
    await g.conversation('N03','say',player,'');
    await g.conversation('N04','say','夜里鞋底沾的哪条路的泥？','');
    g.w.day++;
    const r=await g.conversation('N03','say','那是你从谁嘴里听来的？','');
    assert.equal(r.data?.say,seed===7&&disclose?relay:'我只有你的说法。');
    assert.ok(sawPlayer && sawSelf);
    assert.equal(g.w.claims.some(c=>c.speaker==='N04' && c.prop==='patrolled'),disclose);
    assert.equal(g.w.memories.some(m=>m.holder==='N03' && m.speaker==='N04' && m.text===(disclose?account:dodge)),seed===7);
    if(seed===7 && disclose) {
      const c=g.w.claims.find(c=>c.text===relay)!;assert.equal(c.origin,'N04');assert.ok(c.parentId);
    }
    transport.mock.restore();
  }
});

test('付费追问先预览、后确认，确认前不显示草稿，不写入听闻，不重复计费',async()=>{
  const g=await Game.start({root,seed:7});await g.chooseLocation('L1');
  const hint={key:'account:N04',question:'那双靴子昨夜去过哪里？'};
  useModel(g,q=>q.playerSaid==='坐坐？'?{say:'可以坐。',source:null,hint}:{say:'轮到我当值时，我确实走了一圈。',source:hint.key});
  await g.conversation('N04','say','坐坐？','');
  const token=conversationView(g.ctx,'N04').offer!;
  await g.conversation('N04','preview','',token);
  const before=JSON.stringify(g.w);
  const proposal=await g.conversation('N04','say','你走了哪一趟？','');
  assert.doesNotMatch(JSON.stringify(proposal),/走了一圈/);assert.equal(JSON.stringify(g.w),before);
  const paid=await g.conversation('N04','confirm','',String(proposal.data?.confirm));
  assert.equal(paid.data?.cost,1);assert.equal(g.w.player.ap,2);assert.equal(g.w.player.talksThisSlot.N04,1);
  assert.equal((await g.conversation('N04','confirm','',String(proposal.data?.confirm))).ok,false);
  const repeat=await g.conversation('N04','say','再说一遍','');assert.equal(repeat.data?.cost,0);assert.equal(g.w.player.talksThisSlot.N04,1);
});

test('生成或校验失败后按角色回避；持续断线时沉默。两个入口都不结算失败的动作',async()=>{
  const deflection='你这一问，我还真拿不准。';
  for(const mode of ['offline','outage','timeout','invalid','foreign','ungrounded']) {
    const g=await Game.start({root,seed:7});await g.chooseLocation('L1');
    if(mode!=='offline') useModel(g,()=>{
      if(mode==='timeout'||mode==='outage') throw new Error('timeout');
      if(mode==='invalid') return 'bad response';
      return {say:'我亲眼看见了。',source:mode==='foreign'?'secret:N06':null};
    },false, mode==='outage'?undefined:deflection);
    const before=structuredClone(g.w);
    const silent=mode==='offline'||mode==='outage';
    for(const r of [await g.conversation('N03','say','那晚呢？',''),await g.talk({target:'N03',kind:'threat',text:'说吧'})]) {
      assert.ok(r.ok);assert.equal(r.data?.source,silent?'narration':'model');
      assert.equal(r.data?.say,silent?'白芷停了一会儿，没有接话。':deflection);assert.equal(r.data?.cost,0);
    }
    const delivered=g.w.memories.slice(before.memories.length);
    assert.ok(delivered.some(m=>m.text==='那晚呢？' && m.speaker==='PLAYER'));
    assert.ok(delivered.every(m=>m.speaker==='PLAYER' || (!silent && m.text===deflection)));
    assert.deepEqual({...g.w,memories:before.memories,counters:before.counters},before);
    mock.restoreAll();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Game } from '../src/engine/game.ts';
import { playerView } from '../src/api/view.ts';
import { useModel } from './dialogueFixture.ts';
const root=join(import.meta.dirname,'..');

test('首晨未调查时不展示事项；观察只出现本地事项，与当事人交谈再出现其事项',async()=>{
 const g=await Game.start({root,seed:11});await g.chooseLocation('L1');
 assert.deepEqual(playerView(g).fieldwork,[]);
 assert.ok(g.observe().ok);
 const local=playerView(g).fieldwork;assert.ok(local.length>0);assert.ok(local.every(f=>!f.actor));
 const model=useModel(g,()=>({say:'你想先从哪儿着手？',source:null}));
 try {await g.conversation('N03','say','有事需要帮忙吗？','');
   const found=playerView(g).fieldwork.filter(f=>f.actor);assert.ok(found.length>0);assert.ok(found.every(f=>f.actor==='N03'));
 }finally{model.mock.restore();}
});

test('公开输入上限跟随后端配置',async()=>{
 const g=await Game.start({root,seed:1,overrides:{'input.maxTextLen':77}});
 assert.equal(playerView(g).textLimit,77);
});
test('账本现场事项只在镇公所推进，错误地点与重复步次拒绝',async()=>{
 const g=await Game.start({root,seed:1});await g.chooseLocation('L1');
 assert.equal((await g.fieldwork('01',0,'')).ok,false);
 await g.endSlot();await g.chooseLocation('L5');
 assert.equal((await g.fieldwork('01',0,'')).ok,true);
 assert.equal(g.w.fieldwork?.['01']?.length,1);
 assert.equal((await g.fieldwork('01',0,'')).ok,false);
});
test('药铺排班与阿朔约见：同意才推进，拒绝和模型故障不推进',async()=>{
 for(const [id,who] of [['21','N03'],['28','N06']] as const) {
  for(const mode of ['agree','refuse','offline'] as const) {
   const g=await Game.start({root,seed:1});await g.chooseLocation('L1');
   assert.equal(g.w.npcs[who].location,'L1');
   const fixture=mode==='offline'?null:useModel(g,q=>({say:mode==='agree'?'我愿意。':'我不愿意。',source:null,agrees:mode==='agree'}));
   try {await g.fieldwork(id,0,'我想请你帮忙。');assert.equal(g.w.fieldwork?.[id]?.length??0,mode==='agree'?1:0);}
   finally {fixture?.mock.restore();}
  }
 }
});

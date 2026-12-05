import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Game } from "../src/engine/game.ts";
import { Ambient } from "../src/engine/ambient.ts";
const root = join(import.meta.dirname,"..");
async function setup() {
 const g=await Game.start({root,seed:1}); await g.chooseLocation("L1");
 g.rt.mode="real";g.rt.cfg={provider:"test",baseUrl:"https://example.invalid",model:"test",apiKey:"test",apiKeyEnv:"",timeoutMs:1000,maxRetries:0,temperature:0};return g;
}
test("自语六句封顶、并发去重、切换时段重置并限制公开上下文", async()=>{
 const g=await setup();const ambient=new Ambient();const old=globalThis.fetch; let calls=0;
 try {
  globalThis.fetch=async (_u,opts)=>{calls++;const b=JSON.parse(String(opts?.body));const q=JSON.parse(b.messages[1].content);
   assert.equal(q.ctx.npc.goal,"");assert.equal(q.ctx.npc.weakness,"");assert.deepEqual(q.ctx.evidence,[]);assert.ok(q.ctx.memories.every((m:{text:string})=>g.ctx.cfg.content.background.includes(m.text)));
   return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({say:"今天的风有些凉。"})}}]}));};
  const id=g.w.npcs.N03.location===g.w.player.location?"N03":"N04";
  const [a,b]=await Promise.all([ambient.next(g,id),ambient.next(g,id)]);assert.equal([a.say,b.say].filter(Boolean).length,1);
  for(let i=0;i<5;i++) assert.ok((await ambient.next(g,id)).say);
  assert.equal((await ambient.next(g,id)).say,"");assert.equal(calls,6);
  g.w.slot="afternoon";assert.ok((await ambient.next(g,id)).say);assert.equal(calls,7);
 }finally{globalThis.fetch=old;}
});
test("无模型、离场、泄露和多句输出不展示",async()=>{
 const g=await setup();const a=new Ambient();const old=globalThis.fetch;
 try {
  assert.equal((await a.next(g,"N05")).say,"");
  const id=g.w.npcs.N03.location===g.w.player.location?"N03":"N04";
  g.rt.mode="fake";assert.equal((await a.next(g,id)).say,"");g.rt.mode="real";
  for(const text of ["第一句。第二句。",g.ctx.cfg.content.secretClaims[id]!.keys[0]!]) {
   globalThis.fetch=async()=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({say:text})}}]}));
   assert.equal((await a.next(g,id)).say,"");
  }
 } finally {globalThis.fetch=old;}
});

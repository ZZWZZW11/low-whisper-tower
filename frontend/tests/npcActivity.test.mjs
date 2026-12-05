import test from 'node:test';
import assert from 'node:assert/strict';
import { activityStep, sceneTargets } from '../src/seven/npcActivity.ts';
import { maps, pass, portal } from '../src/roam/world.ts';
const cases = [['inn','N05','bar'],['herbs','N03','drawers'],['watch','N02','desk'],['hall','N01','desk'],['mill','N06','wheel'],['town','N04','notice']];
const adjacent = (p,o)=>Math.max(o.x-p.x,0,p.x-(o.x+o.w-1))+Math.max(o.y-p.y,0,p.y-(o.y+o.h-1))===1;
test('角色只在指定场景使用不超过两个目标，沿可行走路径靠近',()=>{
 for(const [place,id,kind] of cases){
  assert.ok(sceneTargets(place,id).length<=2);
  const m=maps[place]; const pos=place==='town'?{x:44,y:21}:maps.town.doors.find(d=>d.to===place).land;
  const anchors=[{id,place,figure:'bai',...pos}];let state={};let found=false;
  for(let i=0;i<180;i++){const before=state[id]??pos;state=activityStep(anchors,state,i);const now=state[id];assert.ok(pass(m,now.x,now.y));assert.ok(!portal(m,now));assert.ok(Math.abs(before.x-now.x)+Math.abs(before.y-now.y)<=1);if(m.props.some(p=>p.kind===kind&&adjacent(now,p)))found=true;}
  assert.ok(found,`${id} 无法靠近 ${kind}`);
 }
 assert.deepEqual(sceneTargets('herbs','N05'),[]);
});
test('避让玩家与其他角色',()=>{
 const anchors=[{id:'N01',place:'town',figure:'mayor',x:44,y:21},{id:'N02',place:'town',figure:'he',x:45,y:21}];let state={};
 for(let i=0;i<50;i++){state=activityStep(anchors,state,i,{place:'town',x:43,y:21,seated:false});const a=state.N01,b=state.N02;assert.ok(a.x!==b.x||a.y!==b.y);assert.ok(a.x!==43||a.y!==21);assert.ok(b.x!==43||b.y!==21);}
});
test('第二场景目标可到达；柳三娘只在访客入座时走向酒桌并返回吧台',()=>{
 for(const [place,id] of [['inn','N05'],['herbs','N03'],['watch','N02'],['hall','N01'],['mill','N06'],['town','N04']]){
  const m=maps[place], pos=place==='town'?{x:44,y:21}:maps.town.doors.find(d=>d.to===place).land;
  const anchors=[{id,place,figure:'bai',...pos}];let state={[id]:{...pos,phase:1,pause:0}};let reached=false,returned=false;
  const kinds=sceneTargets(place,id);const visitor={place,x:pos.x,y:pos.y,seated:true};
  for(let i=0;i<200;i++){state=activityStep(anchors,state,i,visitor);const now=state[id];if(m.props.some(p=>p.kind===kinds[1]&&adjacent(now,p)))reached=true;if(reached&&m.props.some(p=>p.kind===kinds[0]&&adjacent(now,p)))returned=true;}
  assert.ok(reached,`${id} 第二个动作不可达`);if(place==='inn') assert.ok(returned,'柳三娘未返回吧台');
 }
});
import { wanderGoal, isCentral } from '../src/seven/npcActivity.ts';
import { inReach } from '../src/roam/fieldTargets.ts';
test('各场景闲逛目标可达且中心约占四分之三',()=>{
 for(const place of ['town','herbs','inn','watch','hall','mill']) {
  const m=maps[place],from=place==='town'?{x:44,y:21}:maps.town.doors.find(d=>d.to===place).land;
  let central=0; for(let n=0;n<40;n++){ const dest=wanderGoal(place,from,n,n+5); assert.ok(dest,place); assert.ok(pass(m,dest.x,dest.y)); assert.ok(!portal(m,dest)); if(isCentral(place,dest)) central++; }
  assert.ok(central>=29 && central<=31,`${place}: ${central}/40`);
 }
});
test('移动途中交互同时要求起点与终点在范围内',()=>{
 const player={place:'town',x:44,y:21,face:'up',v:1};
 assert.equal(inReach(player,{id:'N01',place:'town',x:45,y:21,from:{x:46,y:21}}),true);
 assert.equal(inReach(player,{id:'N01',place:'town',x:46,y:21,from:{x:47,y:21}}),false);
});
import { ACTIVITY_TICK_MS, stepDuration } from '../src/seven/npcActivity.ts';
test('角色速度保持每格补间与逻辑计时一致，阿朔比沈砚庭轻快',()=>{
 assert.equal(stepDuration('N06'), 2*ACTIVITY_TICK_MS);
 assert.equal(stepDuration('N01'), 3*ACTIVITY_TICK_MS);
 for(const id of ['N01','N02','N03','N04','N05','N06']) assert.ok(stepDuration(id)>=280 && stepDuration(id)<=420);
 const steps=id=>{const anchors=[{id,place:'town',figure:'bai',x:44,y:21}];let s={[id]:{x:44,y:21,goal:{x:54,y:21},phase:2,pause:0}};for(let i=0;i<12;i++)s=activityStep(anchors,s,i);return s[id].x;};
 assert.ok(steps('N06')>steps('N01'));
});
test('较慢角色移动途中保留起止格，阻止其他角色走入',()=>{
 const anchors=[{id:'N01',place:'town',figure:'mayor',x:44,y:21},{id:'N02',place:'town',figure:'he',x:43,y:21}];
 const state={N01:{x:45,y:21,from:{x:44,y:21},goal:{x:46,y:21},phase:2,pause:0,travel:2},N02:{x:43,y:21,goal:{x:46,y:21},phase:2,pause:0}};
 const next=activityStep(anchors,state,1);assert.deepEqual(next.N01.from,{x:44,y:21});assert.notDeepEqual({x:next.N02.x,y:next.N02.y},{x:44,y:21});
});

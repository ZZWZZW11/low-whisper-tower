import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapAssembly, placeAssembly } from '../src/echo/assemblyBubbles.ts';
test('集会文字每十一字换行并保留 Unicode 字符',()=>{
 for(const text of ['一二三四五六七八九十甲乙丙丁','12345678901😀a','第一行\n第二行','']) {
  const out=wrapAssembly(text);assert.equal(out.replaceAll('\n',''),text.replaceAll('\n',''));
  for(const line of out.split('\n')) assert.ok([...new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(line)].length<=11);
 }
});
test('气泡保持在屏幕内且与其他气泡和控件避让，放不下则隐藏',()=>{
 const occupied=[{x:0,y:0,width:100,height:30}];
 for(let i=0;i<8;i++) {const r=placeAssembly(500,360,250,180,120,50,occupied);assert.ok(r);assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=500&&r.y+r.height<=360);for(const b of occupied) assert.ok(r.x+r.width<=b.x||b.x+b.width<=r.x||r.y+r.height<=b.y||b.y+b.height<=r.y);occupied.push(r);}
 assert.equal(placeAssembly(100,40,0,0,101,50,[]),null);
 assert.equal(placeAssembly(100,50,50,25,90,40,[{x:0,y:0,width:100,height:50}]),null);
});

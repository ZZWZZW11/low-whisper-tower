// Browser drives every new field interaction. For speed the surrounding legacy
// investigation is replayed via dispatch. Same backend, no world-state edits.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {Game} from '../../backend-temp/src/engine/game.ts';
import {dispatch} from '../../backend-temp/src/api/dispatch.ts';
import {playerView} from '../../backend-temp/src/api/view.ts';
import {useModel,fixtureReply} from '../../backend-temp/tests/dialogueFixture.ts';

const dir=resolve('../backend-temp/runs/fieldwork-check'), only=process.env.ONLY;
const results=only?JSON.parse(readFileSync(join(dir,'browser.json'),'utf8')).filter(r=>r.id!==only):[];
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
 const page=await browser.newPage({reducedMotion:'reduce'});page.setDefaultTimeout(5000);
 let game, response, calls=0;
 await page.route('**/seven-api/**',async route=>{
   const op=new URL(route.request().url()).pathname.split('/').at(-1);
   const json=op==='agent'?{verified:true}:op==='view'?playerView(game):await (async()=>{
     assert.equal(op,'fieldwork');const r=await dispatch(game,op,route.request().postDataJSON());calls++;return {result:r,view:playerView(game)};
   })();await route.fulfill({json});
 });
 for(let i=1;i<=36;i++){
   const id=String(i).padStart(2,'0');if(only&&id!==only)continue;const log=JSON.parse(readFileSync(join(dir,id+'.json'),'utf8'));
   if(!log.passed){results.push({id,passed:false,reason:'no matching ending transcript'});continue;}
   game=await Game.start({root:resolve('../backend-temp'),seed:log.seed});
   const transport=useModel(game,q=>q.action?.field?{say:`我同意：${q.action.field}。`,source:null,agrees:true}:response??fixtureReply(q));
   calls=0;response=undefined;
   try {
     for(const {op,fields,ok} of log.steps){
       if(op==='fieldwork'){
         await page.goto('http://127.0.0.1:4214/?seven');await page.getByRole('button',{name:'手记',exact:true}).click();
         const item=page.locator(`[data-field-thread="${id}"]`);await item.locator('summary').click();
         const words=item.getByRole('textbox');if(await words.count())await words.fill(fields.text);
         const reply=page.waitForResponse(r=>r.url().endsWith('/fieldwork'));
         await item.getByRole('button').click();const data=await (await reply).json();
         assert.equal(data.result.ok,true);assert.equal(data.view.fieldwork.find(f=>f.id===id).step,Number(fields.step)+1);
       }else{
         response=op==='conversation'?log.model.findLast(m=>m.npc===fields.npc&&m.question===fields.text)?.answer:undefined;
         const r=await dispatch(game,op,fields);assert.equal(r?.ok!==false,ok);
       }
     }
     await page.goto('http://127.0.0.1:4214/?seven');await page.locator(`.ending-film[data-ending="${log.expected}"]`).waitFor();
     assert.equal(calls,log.total);results.push({id,passed:true,clicks:calls,ending:game.w.result.ending});console.log('BROWSER',id,calls,game.w.result.ending);
   }catch(e){results.push({id,passed:false,reason:e.message});console.error(id,e.message);}
   finally{transport.mock.restore();}
 }
} finally {await browser.close();writeFileSync(join(dir,'browser.json'),JSON.stringify(results,null,2));}
if(results.length!==36||results.some(r=>!r.passed))process.exitCode=1;

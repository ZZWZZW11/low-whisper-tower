// Run from frontend/. Uses a private game server, an isolated browser collection and normal UI controls.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join,resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { stageMarks } from '../src/seven/map.ts';
import { approachField, nearTargets } from '../src/roam/fieldTargets.ts';
import { dirs } from '../src/roam/world.ts';

const routeDir=resolve('test-results/nine-routes'), output=resolve('test-results/live-nine-films');
await mkdir(output,{recursive:true});
const directory=await mkdtemp(join(tmpdir(),'lwt-filming-'));
const children=[];
async function start(args,cwd,marker,env={}) {
 const child=spawn(process.execPath,args,{cwd,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});children.push(child);
 await new Promise((ok,fail)=>{const timeout=setTimeout(()=>fail(Error('startup timeout')),15000); const capture=b=>{if(String(b).includes(marker)){clearTimeout(timeout);ok();}};child.stdout.on('data',capture);child.stderr.on('data',capture);child.once('exit',n=>{clearTimeout(timeout);fail(Error('startup exit '+n))});});
}
let browser;
try {
 for(const d of ['scripts','src','data','agent'])await cp(resolve('../backend-temp',d),join(directory,d),{recursive:true,filter:p=>!p.endsWith('config.json')});
 await writeFile(join(directory,'package.json'),'{"type":"module"}');
 const cfg=JSON.parse(await readFile(resolve('../backend-temp/agent/config.json'),'utf8'));
 assert.equal(cfg.baseUrl,'https://api.openai-next.com/v1');assert.equal(cfg.model,'deepseek-v4-1-flash-261017');
 await writeFile(join(directory,'agent/config.json'),JSON.stringify({...cfg,apiKey:'',apiKeyEnv:''}));
 await start(['scripts/serve.ts','19891','1'],directory,'19891');
 await start(['node_modules/vite/bin/vite.js','preview','--port','14891','--strictPort'],process.cwd(),'14891',{LWT_SEVEN_PORT:'19891'});
 const base='http://127.0.0.1:14891';
 browser=await chromium.launch({channel:'msedge',headless:false,args:['--disable-background-timer-throttling']});
 // No recording, screenshots, tracing or request logging during credential entry.
 const gate=await browser.newContext();const entry=await gate.newPage();await entry.goto(`${base}/?seven`);
 console.log('请在演示专用 Edge 窗口测试连接，点击「开始七日局」。校准窗口不录屏。');
 await entry.locator('.walk-surface[data-ready=true]').last().waitFor({timeout:0});
 const pass=await entry.evaluate(()=>sessionStorage.getItem('whisperclock.seven.pass'));
 assert.ok(pass);const headers={authorization:'Bearer '+pass};
 const status=await fetch(`${base}/seven-api/agent`,{headers}).then(r=>r.json());
 assert.ok(status.verified && status.mode==='real' && status.provider==='https://api.openai-next.com' && status.model===cfg.model);
 const stateFile=join(output,'collection.json');
 const ctx=await browser.newContext({viewport:{width:1120,height:680},recordVideo:{dir:directory,size:{width:1120,height:680}},...(existsSync(stateFile)?{storageState:stateFile}:{})});
 await ctx.addInitScript(({base,pass})=>{if(location.origin===base)sessionStorage.setItem('whisperclock.seven.pass',pass);},{base,pass});
 await gate.close();
 for(const id of process.argv.slice(2)) {
  const path=join(routeDir,id+'.json');if(!existsSync(path))continue;
  const route=JSON.parse(await readFile(path,'utf8'));
   const newGame=await fetch(`${base}/seven-api/new`,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({seed:route.seed,rid:crypto.randomUUID()})}).then(r=>r.json());
   assert.ok(newGame.result.ok && newGame.view.time.day===1 && newGame.view.time.slot==='morning');
  const p=await ctx.newPage();p.setDefaultTimeout(7000);
  const button=name=>p.getByRole('button',{name,exact:true});
  const map=p.locator('.walk-surface[data-ready=true]').last();let v=newGame.view;
  async function closeDesk(){for(const text of ['告辞','合上'])if(await button(text).isVisible()){await button(text).click();break;}}
  const arrow={up:'ArrowUp',right:'ArrowRight',down:'ArrowDown',left:'ArrowLeft'};
  async function near(id){
   const mark=stageMarks(v).find(a=>a.id===id);assert.ok(mark,'missing prompt '+id);
   const labels={O02:'广场公告',O03:'封签药柜',O04:'药材清点册',O05:'半盏酒牌',O06:'值班簿',O07:'书房账本',O08:'水车暗格'};
   const wanted=button('E '+(id.startsWith('L')?'查看'+mark.caption:id.startsWith('N')?'与'+mark.caption+'交谈':(['O04','O06','O07'].includes(id)?'翻看':'查看')+labels[id]));
   await map.waitFor();
   for(let tries=0;tries<50;tries++){
    if(await wanted.isVisible()){await wanted.click();return;}
    const s=await map.evaluate(e=>({x:+e.dataset.x,y:+e.dataset.y,place:e.dataset.place,face:e.dataset.face}));
    if(nearTargets(s,[mark]).length){await p.keyboard.press('q');await p.waitForTimeout(60);continue;}
    const path=approachField(s,mark);assert.ok(path?.length,'inaccessible '+id);
    const f=path[0],idx=path.findIndex(q=>q!==f),n=idx<0?path.length:idx;
    const axis=dirs[f].x?'x':'y',end=s[axis]+n*dirs[f][axis];
    await map.focus();await p.keyboard.down(arrow[f]);try{await p.waitForFunction(([a,val,sign])=>(+Array.from(document.querySelectorAll('.walk-surface[data-ready=true]')).at(-1).dataset[a]-val)*sign>=0,[axis,end,dirs[f][axis]],{polling:'raf',timeout:1200+n*180});}catch(e){if(e.name!=='TimeoutError')throw e;}finally{await p.keyboard.up(arrow[f]);}await p.waitForTimeout(140);
   }throw Error('could not reach '+id);
  }
  async function receipt(op, click) {
   const [response] = await Promise.all([
    p.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/seven-api/' + op), { timeout: 100_000 }),
    click(),
   ]);
   const data = await response.json();
   assert.ok(data.view);
   v = data.view;
   return data;
  }
  const confirm=async b=>{await button(b).click();await button('确认').click();};
  async function perform({op,fields:f}){
   if(op==='choose'){await near(f.loc);const c=v.choices.find(c=>c.loc===f.loc);await receipt(op,()=>c.reason?confirm('本段留在'+c.name):button('本段留在'+c.name).click());await map.waitFor();return;}
   if(op==='end'||op==='vote'){const text=op==='end'?'敲钟':v.assembly.accused==='PLAYER'?'反对':f.choice;await receipt(op,()=>confirm(text));return;}
   if(op==='file_ledger'||op==='forge'){await button('手记').click();if(op==='file_ledger')await receipt(op,()=>confirm('向集会上交账本页'));else{await p.getByText('修钟匠的手段',{exact:true}).click();await p.getByLabel('说的是谁').selectOption(f.npc);await p.getByLabel('你的话').fill(f.text);await receipt(op,()=>confirm('伪造证物'));}await closeDesk();return;}
   if(op==='observe'||op==='search'){const obj=f.obj??({L3:'O05',L2:'O03',L1:'O02',L6:'O08'})[v.player.location];await near(obj);await receipt(op,()=>button(op==='observe'?'观察四周 · 1 行动':`翻查${stageMarks(v).find(a=>a.id===obj).caption} · 2 行动`).click());await closeDesk();return;}
   await near(f.npc);
   if(op==='talk'){await p.getByText('回应 · 发言与出示证物',{exact:true}).click();await p.getByLabel('开口方式').selectOption(f.kind);await p.getByLabel('你的话').fill(f.text);if(f.about)await p.getByLabel('说的是谁').selectOption(f.about);if(f.ev)await p.getByRole('combobox',{name:/^出示证据/}).selectOption(f.ev);if(f.gift)await p.getByLabel('付出价码').check();await receipt(op,()=>button(f.buy?'买消息 · 1 行动':'开口 · 1 行动').click());}
   else if(op==='corrupt'){await p.getByText('拉拢',{exact:true}).click();await p.getByRole('combobox',{name:/^手段/}).selectOption(f.method);await receipt(op,()=>button('试着拉拢 · 1 行动').click());}
   else if(op==='sever')await receipt(op,()=>confirm('夜间断弦'));else throw Error(op);
   await closeDesk();
  }
  try{
    await p.goto(`${base}/?endings`);await p.getByRole('heading',{name:'结局放映室'}).waitFor();if(!existsSync(stateFile))assert.match(await p.locator('.reel-tally').innerText(),/0\s*\/\s*9/);await p.waitForTimeout(1500);
   await p.goto(`${base}/?seven`);await map.waitFor();
   for(const step of route.steps){console.log(id,v.time.day,v.time.slot,step.op);await perform(step);}
   assert.equal(v.result?.ending,id);await p.locator(`.ending-film[data-ending=${id}]`).waitFor();await p.waitForTimeout(4200);
   await p.goto(`${base}/?endings=${id}`);await p.locator(`.ending-film[data-ending=${id}]`).waitFor();await p.waitForTimeout(4300);
   const video=p.video();await p.close();await video.saveAs(join(output,id+'.webm'));
   await writeFile(join(output,id+'.json'),JSON.stringify({seed:route.seed,result:v.result},null,2));await ctx.storageState({path:stateFile});console.log('RECORDED',id);
   }catch(e){
    console.error(id,v.time,v.phase,e.message);
    // A late response can still commit the action. Do not click it a second time.
    // Keep the authenticated game and recording alive so the player can finish in the UI.
    console.log('自动操作暂停。演示窗口仍在录制，可在当前局继续操作至结算。');
    const film = p.locator('.ending-film[data-ending]');
    await film.waitFor({timeout:0});
    const finalView = await fetch(`${base}/seven-api/view`,{headers}).then(r=>r.json());
    const actual = finalView.result?.ending;
    assert.ok(/^E0[1-9]$/.test(actual));
    assert.equal(await film.getAttribute('data-ending'),actual);
    await p.waitForTimeout(4300);
    await p.goto(`${base}/?endings=${actual}`);
    await film.waitFor();await p.waitForTimeout(4300);
    const video = p.video();await p.close();
    const take = `${actual}-${Date.now()}`;
    await video.saveAs(join(output,take+'.webm'));
    await writeFile(join(output,take+'.json'),JSON.stringify({seed:route.seed,result:finalView.result},null,2));
    await ctx.storageState({path:stateFile});
    console.log('RECORDED',actual);
   }
 }
 await ctx.close();
}finally{await browser?.close();await Promise.all(children.filter(c=>c.exitCode===null).map(async c=>{const closed=once(c,'close');c.kill();await closed;}));}

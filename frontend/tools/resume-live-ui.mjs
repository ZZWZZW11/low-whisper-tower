// A player-side recording assistant for an already-authenticated demo tab.
// Read only the public view returned to the game. All actions are DOM controls or walk inputs.
import { stageMarks } from '../src/seven/map.ts';
import { approachField } from '../src/roam/fieldTargets.ts';

export async function resume(route, goal) {
  if (location.origin !== 'http://127.0.0.1:14891') return;
  let view;
  const original = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const response = await original(...args);
    if (/\/seven-api\/(view|choose|end|talk|vote|sever|search|observe|file_ledger|forge|corrupt)$/.test(response.url)) {
      const data = await response.clone().json();
      view = data.view ?? data;
    }
    return response;
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(fn, timeout=15000) {
    const end=Date.now()+timeout;
    do { const found=fn(); if(found)return found; await wait(60); } while(Date.now()<end);
    throw Error('演示界面未就绪');
  }
  const visible = el => el && el.getClientRects().length && !el.disabled;
  function button(label) {return [...document.querySelectorAll('button')].find(b=>visible(b)&&b.textContent.trim()===label);}
  async function click(label) {(await until(()=>button(label))).click();}
  const key=(code,type)=>window.dispatchEvent(new KeyboardEvent(type,{key:code,code,bubbles:true,cancelable:true}));
  function map(){return [...document.querySelectorAll('.walk-surface[data-ready=true]')].filter(visible).at(-1);}
  const labels={O02:'广场公告',O03:'封签药柜',O04:'药材清点册',O05:'半盏酒牌',O06:'值班簿',O07:'书房账本'};
  async function approach(id){
    const target=stageMarks(view).find(t=>t.id===id);if(!target)return false;
    const text=id.startsWith('L')?'查看'+target.caption:id.startsWith('N')?'与'+target.caption+'交谈':(['O04','O06','O07'].includes(id)?'翻看':'查看')+labels[id];
    const nearby=()=>[...document.querySelectorAll('button')].find(b=>visible(b)&&b.textContent.replace(/\s/g,'')==='E'+text);
    for(let tries=0;tries<110;tries++){
      const b=nearby();if(b){b.click();await wait(120);return true;}
      const el=await until(map),s=el.dataset,pose={place:s.place,x:+s.x,y:+s.y,face:s.face};
      const path=approachField(pose,target);
      if(!path?.length){key('KeyQ','keydown');key('KeyQ','keyup');await wait(120);continue;}
      const direction=path[0],arrow='Arrow'+direction[0].toUpperCase()+direction.slice(1);
      el.focus();key(arrow,'keydown');key(arrow,'keyup');await wait(175);
    }
    return false;
  }
  async function close(){for(const s of ['告辞','合上'])if(button(s)){button(s).click();await wait(100);return;}}
  async function submit(text,confirmation=false){
    const before=view;await click(text);if(confirmation)await click('确认');
    await until(()=>view!==before,100000);await wait(350);
  }
  const set=(element,value)=>{
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element),'value').set.call(element,value);
    element.dispatchEvent(new Event(element.matches('textarea')?'input':'change',{bubbles:true}));
  };
  async function doStep({op,fields:f}){
    if(op==='end'){await close();await submit('敲钟',true);return;}
    if(view.phase!=='act')return;
    if(op==='file_ledger'){if(view.actions.includes(op)){await click('手记');await submit('向集会上交账本页',true);await close();}return;}
    if(op==='forge'){
      if(view.player.ap<2||!view.player.echo)return;
      await click('手记');const tools=[...document.querySelectorAll('summary')].find(s=>visible(s)&&s.textContent==='修钟匠的手段');
      if(!tools){await close();return;}tools.click();const scope=tools.parentElement;
      set(scope.querySelector('select'),f.npc);set(scope.querySelector('textarea'),f.text);await wait(150);await submit('伪造证物',true);await close();return;
    }
    if(op==='corrupt'){
      if(!view.player.ap||!view.actions.includes('corrupt')||!await approach(f.npc))return;
      const summary=[...document.querySelectorAll('summary')].find(s=>visible(s)&&s.textContent==='拉拢');
      if(!summary){await close();return;}summary.click();set(summary.parentElement.querySelector('select'),f.method);await wait(150);await submit('试着拉拢 · 1 行动');await close();return;
    }
    if(op==='observe'||op==='search'){
      const obj=f.obj??({L2:'O03',L3:'O05',L1:'O02'})[view.player.location];
      if(!view.actions.includes(op)||!(await approach(obj)))return;
      await submit(op==='observe'?'观察四周 · 1 行动':`翻查${labels[obj]} · 2 行动`);await close();return;
    }
    if(op==='talk'){
      if(f.buy){
        if(!view.player.ap||!view.here.some(n=>n.id==='N05')||!await approach('N05'))return;
        const details=[...document.querySelectorAll('summary')].find(s=>visible(s)&&s.textContent.startsWith('回应'));
        if(!details){await close();return;}
        if(!details.parentElement.open)details.click();
        const gift=details.parentElement.querySelector('input[type=checkbox]');if(!gift.checked)gift.click();
        await submit('买消息 · 1 行动');await close();return;
      }
      const ev=view.evidence.find(e=>e.text===f.text)??view.evidence.find(e=>e.pointsTo===f.about&&!e.forged);
      const npc=[f.npc,...view.here.map(n=>n.id)].find(id=>view.here.some(n=>n.id===id));
      if(!view.player.ap||(f.ev&&!ev)||!npc||!(await approach(npc)))return;
      const details=[...document.querySelectorAll('summary')].find(s=>visible(s)&&s.textContent.startsWith('回应'));
      if(!details){await close();return;}if(!details.parentElement.open)details.click();await wait(80);
      const scope=details.parentElement,selects=scope.querySelectorAll('select');
      set(selects[0],f.kind);if(f.about)set(selects[1],f.about);if(ev&&f.ev)set(selects[2],ev.id);set(scope.querySelector('textarea'),f.text);
      await wait(220);await submit('开口 · 1 行动');await wait(500);await close();return;
    }
    if(op==='sever'&&view.actions.includes('sever')){
      const survivor={E01:'N01',E02:'N05',E07:'N06'}[goal];
      const victim=[f.npc,'N02','N05'].find(id=>id!==survivor&&view.here.some(n=>n.id===id));
      if(victim&&await approach(victim)){await submit('夜间断弦',true);await close();}
    }
  }
  const slots=[];
  for(const step of route.steps){if(step.op==='choose')slots.push([]);slots.at(-1).push(step);}
  await until(()=>view&&map(),90000);
  while(!view.result){
    if(view.phase==='assembly_vote'){const survivor={E01:'N01',E02:'N05',E07:'N06'}[goal];await submit(view.assembly.accused==='PLAYER'||view.assembly.accused===survivor?'反对':'赞成',true);continue;}
    const index=(view.time.day-1)*3+['morning','afternoon','evening'].indexOf(view.time.slot);
    // A live vote may acquit the player and extend a take beyond the rehearsed ending.
    const row=slots[index]??[{op:'choose',fields:{loc:'L1'}},{op:'end',fields:{}}];
    if(view.phase==='choose_location'){
      const c=view.choices.find(choice=>choice.open&&choice.loc===row[0].fields.loc)??view.choices.find(choice=>choice.open);
      if(!await approach(c.loc))throw Error('选址按钮不可达');await submit('本段留在'+c.name,!!c.reason);
    }
    for(const step of row.slice(1)){if(step.op==='vote')continue;await doStep(step);if(step.op==='end')break;}
  }
}

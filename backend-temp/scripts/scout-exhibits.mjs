// Rehearsal: change which evidence is shown each day rather than repeating the same exhibit.
import {existsSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Game} from '../src/engine/game.ts';
import {dispatch} from '../src/api/dispatch.ts';
import {playerView} from '../src/api/view.ts';
import {Rng} from '../src/core/rng.ts';

const root = fileURLToPath(new URL('../',import.meta.url));
const output = process.argv[2];

async function rehearse(goal, variant) {
  const random = new Rng(variant);
  const seed = random.pick([8,215,3,random.int(1,3000)]);
  const game = await Game.start({root,seed});
  const steps = [];
  const w = game.w;
  const survivor = goal === 'E02' ? 'N05' : 'N06';
  const loc = id => w.npcs[id].location;
  const notes = () => w.evidence.filter(ev => ev.knownBy.includes('PLAYER') && !ev.destroyed);
  const has = clue => notes().some(ev => ev.clueId === clue);
  const canVisit = place => game.choices().some(c => c.loc === place && c.open);
  const here = () => playerView(game).here.map(p => p.id);
  const highestPriority = random.pick(['N03','N01']);
  const second = highestPriority === 'N03' ? 'N01' : 'N03';
  const buyFromDay = random.pick([1,2,3]);
  const pullFromDay = random.pick([1,2,3]);
  const protectApprentice = goal === 'E07';
  const indictmentOrder = protectApprentice ? random.pick([
    ['N03','N04','N01'], ['N04','N03','N01'], ['N01','N03','N04'],
  ]) : ['N04',highestPriority,second];
  const shown = new Set();

  async function act(op,fields = {}) {
    steps.push({op,fields});
    return dispatch(game,op,fields);
  }

  for (let t = 0; t < 21 && !w.result; t++) {
    const evening = w.slot === 'evening';
    const gathering = evening && [2,4,6].includes(w.day);
    const canCut = evening && w.player.echo >= 3 && w.player.danger >= 40;
    const target = indictmentOrder.find(n => w.npcs[n].alive && !w.npcs[n].fled);
    const cutOptions = (protectApprentice ? ['N05','N02'] : ['N02','N05','N03','N01']).filter(n => n !== survivor && n !== target && loc(n));
    const cut = canCut && cutOptions.length ? random.pick(cutOptions) : null;
    const needBuy = goal === 'E02' && !(w.player.purchases.N05 >= 2);
    const needPull = protectApprentice && w.npcs.N06.corruption < 2 && w.day >= pullFromDay;
    let place = 'L1';
    if (t === 0) place = target === 'N03' ? 'L2' : 'L3';
    else if (gathering && w.day === 2) place = 'L1';
    else if (canCut && protectApprentice && w.flags.f03Knows && loc('N05') === loc('N06')) place = loc('N06');
    else if (cut && (!gathering || random.chance(.65))) place = loc(cut);
    else if (evening && protectApprentice && w.flags.f03Knows && loc('N05') === loc('N06')) place = loc('N06');
    else if (needBuy && w.day >= buyFromDay && !gathering && !evening && random.chance(.65)) place = loc('N05');
    else if (needPull && !gathering && random.chance(.65)) place = loc('N06');
    else if (!evening && !has('K01') && target === 'N03') place = 'L2';
    else if (!evening && !has('K04') && loc('N01') !== 'L5' && (target === 'N01' || protectApprentice && random.chance(.3))) place = 'L5';
    else if (t >= 2 && !evening && !has('K07') && target === 'N03' && random.chance(.6)) place = 'L2';
    else if (!evening && !has('K03') && target === 'N04') place = 'L3';
    else if (t >= 6 && !evening && w.player.danger < 40 && random.chance(.42)) place = random.pick(['L2','L4','L5']);
    else if (t >= 6 && !gathering && random.chance(.63)) place = loc(survivor);
    if (!canVisit(place)) place = 'L1';
    await act('choose',{loc:place});
    if (cut && here().includes(cut)) await act('sever',{npc:cut});
    else if (canCut && protectApprentice && w.flags.f03Knows && here().includes('N05')) await act('sever',{npc:'N05'});
    if (place === 'L3' && !has('K03') || place === 'L2' && !has('K01')) await act('observe');
    if (needBuy && here().includes('N05') && w.player.ap) await act('talk',{npc:'N05',kind:'ask',gift:true,buy:true,text:'你手上有什么消息？'});
    if (needPull && here().includes('N06')) {
      if (!w.flags['weak:N06']) await act('talk',{npc:'N06',kind:'probe',text:'那晚你听到了什么？'});
      if (!w.npcs.N06.corruption && w.player.ap) await act('corrupt',{npc:'N06',method:'deed'});
      if (w.npcs.N06.corruption === 1 && w.player.ap) await act('corrupt',{npc:'N06',method:'promise'});
    }
    if (w.player.ap >= 2 && ['L2','L4','L5'].includes(place)) {
      const obj = {L2:'O04',L4:'O06',L5:'O07'}[place];
      if (w.player.danger < 40 || place === 'L2' && !has('K07') || place === 'L5' && !has('K04')) await act('search',{obj});
    }
    if (target) {
      for (let j=0;j<3 && w.player.ap;j++) {
        const candidates = [];
        for (const npc of here().filter(n=>n!==target)) {
          for (const ev of notes().filter(e => e.pointsTo === target && !e.exculpates)) {
            const key = `${w.day}/${npc}/${ev.id}`;
            if (!shown.has(key)) candidates.push({key,npc,ev,score:(ev.kind === 'physical' ? 2:0)+(npc===survivor||npc==='N02'?1:0)+random.next()*2});
          }
        }
        if (!candidates.length) break;
        const {key,npc,ev} = candidates.sort((a,b)=>b.score-a.score)[0]; shown.add(key);
        await act('talk',{npc,kind:'free',about:target,ev:ev.id,text:ev.text});
      }
    }
    await act('end');
    if (w.phase === 'assembly_vote') await act('vote',{choice:w.assembly.pending.accused==='PLAYER'?'反对':'赞成'});
    if (!w.npcs[survivor].alive || w.npcs[survivor].fled) break;
  }
  const result = playerView(game).result;
  if (result?.ending===goal) {
    writeFileSync(join(output,goal+'.json'), JSON.stringify({seed,steps,result},null,2));
    console.log(goal,seed,variant);
  }
}
for (let trial = 1; trial <= 50000; trial++) {
  const missing = ['E02','E07'].filter(id => !existsSync(join(output,id+'.json')));
  if (!missing.length) break;
  for (const goal of missing) await rehearse(goal,trial);
}

// Replay the jug route, try two purchases and retarget the late-game evidence.
// For rehearsals only: the model and town can make different choices in live play.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Game } from '../src/engine/game.ts';
import { dispatch } from '../src/api/dispatch.ts';
import { playerView } from '../src/api/view.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const routes = process.argv[2];
const destination = join(routes, 'E02.json');
const original = JSON.parse(readFileSync(join(routes, 'E03.json')));
const slots = [];
for (const step of original.steps) {
  if (step.op === 'choose') slots.push([]);
  slots.at(-1).push(step);
}

async function attempt(seed, variant) {
  const game = await Game.start({ root, seed });
  const steps = [];
  async function act(op, fields = {}) {
    steps.push({op, fields});
    return dispatch(game, op, fields);
  }
  let random = variant + 7;
  function pick(options) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return options[Math.floor(random / 2**32 * options.length)];
  }
  const secondBuy = pick([5, 7, 8, 9, 10, 11, 12, 13, 15, 16]);
  const w = game.w;
  for (let i = 0; i < slots.length && !w.result; i++) {
    const row = slots[i];
    const evening = w.slot === 'evening';
    const canCut = evening && w.player.echo >= 3 && w.player.danger >= 40;
    const suspects = ['N02','N03'].filter(n => w.npcs[n].alive && !w.npcs[n].fled);
    let loc = row[0].fields.loc;
    const buying = i >= secondBuy && !(w.player.purchases.N05 >= 2);
    if (buying) loc = w.npcs.N05.location;
    else if (canCut && i >= 11 && suspects.length) loc = w.npcs[pick(suspects)].location;
    if (!game.choices().some(c => c.open && c.loc === loc)) loc = 'L1';
    await act('choose', {loc});
    const here = () => playerView(game).here.map(n => n.id);
    for (const {op, fields} of row.slice(1)) {
      if (op === 'end' || op === 'vote' || op === 'sever' || op === 'file_ledger') continue;
      if (op === 'observe' || op === 'search') {
        if (loc === row[0].fields.loc && w.player.ap >= (op === 'observe' ? 1 : 2)) await act(op, fields);
      } else if (op === 'talk' && w.player.ap > (buying ? 1 : 0)) {
        const exhibit = playerView(game).evidence.find(e => e.text && fields.text.endsWith(e.text));
        if (!exhibit) continue;
        const listeners = here().filter(n => n !== fields.about);
        const npc = listeners.includes(fields.npc) ? fields.npc : pick(listeners);
        if (npc) await act('talk', {...fields, npc, ev: exhibit.id});
      }
    }
    if (here().includes('N05') && w.player.ap && !(w.player.purchases.N05 >= 2)) {
      await act('talk', {npc:'N05', kind:'ask', buy:true, gift:true, text:'你手上有什么消息？'});
    }
    if (canCut && i >= 11) {
      const target = pick(suspects.filter(n => here().includes(n)));
      if (target) await act('sever', {npc:target});
    }
    await act('end');
    if (w.phase === 'assembly_vote') await act('vote', {choice:w.assembly.pending.accused === 'PLAYER' ? '反对' : '赞成'});
    if (!w.npcs.N05.alive || w.npcs.N05.fled || i >= 6 && w.npcs.N04.alive) break;
  }
  const result = playerView(game).result;
  if (result?.ending === 'E02') writeFileSync(destination, JSON.stringify({seed,steps,result}, null, 2));
}
for (let i=0; i<14000 && !existsSync(destination); i++) {
  await attempt(i % 4 === 0 ? original.seed : (i % 350) + 1, i);
}

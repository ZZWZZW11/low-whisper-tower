// Usage: node scripts/verify-ending-routes.mjs <route-directory> [--offline]
// Replay only the recorded player inputs, never a recorded result or world.
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Game} from '../src/engine/game.ts';
import {OPS, dispatch} from '../src/api/dispatch.ts';
import {playerView} from '../src/api/view.ts';
import {useModel} from '../tests/dialogueFixture.ts';

const dir=process.argv[2];
const offline=process.argv.includes('--offline');
if (!dir) throw Error('Supply the directory containing E01.json … E09.json');
for(let i=1;i<=9;i++) {
  const expected=`E0${i}`, path=join(dir,`${expected}.json`);
  if(!existsSync(path)) {console.log(expected,'NO ROUTE');process.exitCode=1;continue;}
  const {seed,steps}=JSON.parse(readFileSync(path,'utf8'));
  const game=await Game.start({root:join(import.meta.dirname,'..'),seed});
  const model=offline?null:useModel(game);
  try {
    assert.equal(game.w.day,1);assert.equal(game.w.phase,'choose_location');
    let issued=0,rejected=0;
    for(const {op,fields} of steps) {
      assert.ok(OPS.includes(op));
      if(game.w.result) break;
      const result=await dispatch(game,op,fields);
      issued++;
      if(result?.ok===false) rejected++;
    }
    const v=playerView(game), r=v.result;
    if(r?.ending!==expected || v.phase!=='ended' || issued!==steps.length) process.exitCode=1;
    console.log(JSON.stringify({expected,seed,issued,rejected,phase:v.phase,ending:r?.ending,reason:r?.reason,day:v.time.day,slot:v.time.slot,
      alive:Object.values(game.w.npcs).filter(n=>n.alive).map(n=>n.id),ledger:game.w.player.ledgerToAssembly,
      purchases:game.w.player.purchases.N05??0,apprentice:game.w.npcs.N06.corruption}));
  } finally {model?.mock.restore();}
}

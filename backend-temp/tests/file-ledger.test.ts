import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Game } from '../src/engine/game.ts';
import { playerView } from '../src/api/view.ts';
import { dispatch } from '../src/api/dispatch.ts';
import { useModel } from './dialogueFixture.ts';

test('集会接收玩家搜得的账本页，仅可在集会广场登记一次', async () => {
  const game = await Game.start({ root: fileURLToPath(new URL('../', import.meta.url)), seed: 1 });
  await game.chooseLocation('L1');
  assert.equal(game.fileLedger().ok, false);
  await game.endSlot();
  await game.chooseLocation('L5');
  assert.equal(game.search('O07').ok, true);
  assert.equal(game.fileLedger().ok, false);
  await game.endSlot();
  while (game.w.day !== 2 || game.w.slot !== 'evening') {
    await game.chooseLocation('L1');
    await game.endSlot();
  }
  await game.chooseLocation('L1');
  assert.ok(playerView(game).actions.includes('file_ledger'));
  // Independently exercise ineligible evidence at the right place and time.
  const page = game.w.evidence.find(e => e.clueId === 'K04' && e.foundBy === 'PLAYER')!;
  for (const field of ['destroyed', 'forged'] as const) {
    const original = page[field];
    page[field] = true;
    assert.equal(game.fileLedger().ok, false);
    assert.ok(!playerView(game).actions.includes('file_ledger'));
    page[field] = original;
  }
  page.foundBy = 'N02';
  assert.equal(game.fileLedger().ok, false);
  page.foundBy = 'PLAYER';
  assert.deepEqual(await dispatch(game, 'file_ledger', {}), { ok: true, msg: '书房账本页已交集会存查。' });
  assert.ok(game.w.player.ledgerToAssembly);
  assert.ok(playerView(game).clueBook.some(entry => entry.text === '书房账本页已交集会存查。'));
  assert.equal(game.fileLedger().ok, false);
  assert.ok(!playerView(game).actions.includes('file_ledger'));
});

test('种子 215：从首晨取得账本，集会归档，沈砚庭独存，正常结算 E01', async (t) => {
  const g = await Game.start({ root: fileURLToPath(new URL('../', import.meta.url)), seed: 215 });
  const transport=useModel(g); t.after(()=>transport.mock.restore());
  // Each row is one slot. A digit identifies the resident shown the current exhibit.
  const days = [
    ['L3 observe 5', 'L1 2 6', 'L1 2 2 2'],
    ['L2 observe 3', 'L1 2', 'L1 2 6 2'],
    ['L5 O07', 'L1 2 6 2', 'L1 2 2 2'],
    ['L1 2 1 2', 'L4', 'L1 file 2 1 2'],
    ['L4 O06 2', 'L2 observe O04', 'L1'],
    ['L2 observe O04', 'L2 observe O04', 'L1 cut:N05 2 2 1'],
    ['L2 observe 2 2', 'L2 observe 2 1', 'L3 cut:N02 1 1 1'],
  ];
  for (const row of days.flat()) {
    const [loc, ...actions] = row.split(' ');
    assert.ok((await dispatch(g, 'choose', { loc }) as { ok: boolean }).ok);
    for (const action of actions) {
      if (action === 'observe') g.observe();
      else if (action === 'file') assert.ok(g.fileLedger().ok);
      else if (action.startsWith('O')) g.search(action);
      else if (action.startsWith('cut:')) await dispatch(g, 'sever', { npc: action.slice(4) });
      else {
        const id = g.w.day <= 2 ? 'V001' : g.w.day >= 6 && (g.w.day === 7 || g.w.slot === 'evening') ? 'V005' : 'V002';
        const exhibit = playerView(g).evidence.find(e => e.id === id)!;
        await dispatch(g, 'talk', { npc: 'N0' + action, kind: 'free', about: exhibit.pointsTo, ev: id, text: exhibit.text });
      }
    }
    await g.endSlot();
    if (g.w.phase === 'assembly_vote') await g.vote('赞成');
  }
  const result = playerView(g).result;
  assert.equal(result?.ending, 'E01');
  assert.equal(result?.reason, '存活 1 人，镇民所致 3/5');
  assert.ok(g.w.npcs.N01.alive);
});

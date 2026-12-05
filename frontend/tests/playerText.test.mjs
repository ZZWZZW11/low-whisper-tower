import test from 'node:test';
import assert from 'node:assert/strict';
import {limitPlayerText} from '../src/seven/input.ts';
test('玩家输入按 Unicode 字符裁切并兼容配置',()=>{
  assert.equal(limitPlayerText('汉😀字A',3),'汉😀字');
  assert.equal(limitPlayerText('短文',100),'短文');
  assert.equal([...limitPlayerText('😀'.repeat(101),100)].length,100);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { localMeaning } from '../server/word-meanings.mjs';
test('the meaning of 方 follows the selected pronunciation rather than an unrelated machine sense',()=>{
  assert.match(localMeaning('方',{reading:'かた'}).translation,/敬称/);
  assert.match(localMeaning('方',{reading:'ほう'}).translation,/方向/);
});
test('particles and inflected verbs use learning glosses; unknown words use the network fallback',()=>{
  assert.match(localMeaning('は',{reading:'わ'}).translation,/主题/);
  assert.match(localMeaning('止まった',{base:'止まる'}).translation,/停止/);
  assert.equal(localMeaning('未知の専門用語'),undefined);
});

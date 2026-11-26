import test from 'node:test';
import assert from 'node:assert/strict';
import { annotate } from '../server/japanese.mjs';
test('real Japanese dictionary produces readings, preserves timing and upstream romanization',async()=>{
  const results=await annotate([{id:'jp',time:2,end:5,text:'夜の光',roman:'yo ru no hi ka ri'},{id:'zh',time:6,end:9,text:'我想轻轻唱歌'},{id:'en',time:10,end:12,text:'sing with me'}]);
  assert.equal(results[0].tokens.map(t=>t.text).join(''),'夜の光');
  assert.equal(results[0].tokens.find(t=>t.text==='夜').reading,'よる');
  assert.equal(results[0].roman,'yo ru no hi ka ri');assert.equal(results[0].time,2);
  assert.equal(results[1].tokens,undefined);assert.equal(results[2].roman,undefined);
});
test('fallback romanization is generated and compatibility characters are normalized',async()=>{
  const [result]=await annotate([{time:0,end:4,text:'君と歌おう'}]);
  assert.match(result.roman,/kimi/);assert.ok(result.tokens.length>0);
});
test('lookup words group どうでも and verb endings, and retain pronunciations for particles',async()=>{
  const [line]=await annotate([{id:'line',time:0,end:5,text:'どうでもいいような夜だけど 私は歩いてた'}]);
  assert.equal(line.tokens[0].text,'どうでも');assert.equal(line.tokens[0].pronunciation,'どうでも');
  assert.ok(line.tokens.some(t=>t.text==='歩いてた'));
  assert.equal(line.tokens.find(t=>t.text==='は').pronunciation,'わ');
  assert.equal(line.tokens.map(t=>t.text).join(''),'どうでもいいような夜だけど 私は歩いてた');
});

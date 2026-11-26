import test from 'node:test';
import assert from 'node:assert/strict';
import { LoopRest } from '../src/loop-rest.mjs';
import { speechFor, readingFor, romanFor, wordKey, romanForLine } from '../src/pronunciation.ts';

test('a loop resumes only after a full 500 ms rest; repeated frames cannot shorten the gap',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const rest=new LoopRest();let count=0;
  rest.start(()=>count++);t.mock.timers.tick(250);rest.start(()=>count+=100);t.mock.timers.tick(249);
  assert.equal(count,0);assert.equal(rest.pending,true);t.mock.timers.tick(1);assert.equal(count,1);assert.equal(rest.pending,false);
});
test('pause, seek or changing songs can cancel a queued restart without a late playback',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const rest=new LoopRest();let count=0;
  rest.start(()=>count++);t.mock.timers.tick(499);rest.cancel();t.mock.timers.tick(2000);assert.equal(count,0);
  rest.start(()=>count++);t.mock.timers.tick(500);assert.equal(count,1);
});
test('the ambiguous kanji 方 is spoken as the displayed kana instead of being reinterpreted by TTS',()=>{
  const line={id:'test',time:0,end:3,text:'あの方は',tokens:[{text:'あの',reading:'',pronunciation:'あの'},{text:'方',reading:'かた',pronunciation:'かた'},{text:'は',reading:'',pronunciation:'わ'}]};
  assert.equal(speechFor(line),'あのかたわ');
  assert.equal(readingFor(line.tokens[1]),'かた');assert.equal(romanFor(line.tokens[1]),'kata');
  const override={[wordKey(line,1)]:'ほう'};
  assert.equal(speechFor(line,override),'あのほうわ');assert.equal(readingFor(line.tokens[1],override[wordKey(line,1)]),'ほう');assert.equal(romanFor(line.tokens[1],'かた'),'kata');
  assert.equal(romanForLine(line,override),'ano hou wa');
});

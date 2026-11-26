import test from 'node:test';
import assert from 'node:assert/strict';
import { moveLoopBoundary,timelineTime } from '../src/loop-range.mjs';
import { rubyParts,applyCharacterReading } from '../src/ruby.mjs';
import { kanjiReadings } from '../server/readings.mjs';
test('dragging either loop boundary stays on the timeline and cannot cross the other boundary',()=>{
  const range={start:3,end:8,line:0};
  assert.deepEqual(moveLoopBoundary(range,'start',-4,10),{start:0,end:8});
  assert.deepEqual(moveLoopBoundary(range,'end',20,10),{start:3,end:10});
  assert.deepEqual(moveLoopBoundary(range,'start',9,10),{start:7.8,end:8});
  assert.deepEqual(moveLoopBoundary(range,'end',1,10),{start:3,end:3.2});
  assert.equal(moveLoopBoundary(range,'end',NaN,10),range);
  assert.equal(timelineTime(350,100,500,48),24);
  assert.equal(timelineTime(-100,100,500,48),0);assert.equal(timelineTime(900,100,500,48),48);
});
test('webpage and KTV share kanji-only ruby for inflections while leaving jukujikun together',()=>{
  assert.deepEqual(rubyParts('認めて','みとめて'),[{text:'認',reading:'みと'},{text:'めて',reading:''}]);
  assert.deepEqual(rubyParts('取り戻して','とりもどして'),[{text:'取',reading:'と'},{text:'り',reading:''},{text:'戻',reading:'もど'},{text:'して',reading:''}]);
  assert.deepEqual(rubyParts('お祝い','おいわい'),[{text:'お',reading:''},{text:'祝',reading:'いわ'},{text:'い',reading:''}]);
  assert.deepEqual(rubyParts('大人','おとな'),[{text:'大人',reading:'おとな'}]);
  assert.deepEqual(rubyParts('ありがとう','ありがとう'),[{text:'ありがとう',reading:''}]);
});
test('selecting dictionary readings preserves the current inflection without guessing compound readings',()=>{
  assert.equal(applyCharacterReading('認めて','みとめて','認','みと.める'),'みとめて');
  assert.equal(applyCharacterReading('認めて','みとめて','認','したた.める'),'したためて');
  assert.equal(applyCharacterReading('方','ほう','方','かた'),'かた');
  assert.equal(applyCharacterReading('方','方','方','ホウ'),'ほう');
  assert.equal(applyCharacterReading('今日','きょう','今','コン'),null);
});
test('local KANJIDIC2 lists recorded on, kun and name readings and handles unrecorded characters',async()=>{
  const result=await kanjiReadings('認めて方認');assert.deepEqual(result.characters.map(item=>item.character),['認','方']);
  assert.ok(result.characters[0].on.includes('ニン'));assert.ok(result.characters[0].kun.includes('みと.める'));
  assert.ok(result.characters[1].kun.includes('かた'));assert.ok(result.characters[1].on.includes('ホウ'));assert.ok(Array.isArray(result.characters[1].names));
  assert.equal((await kanjiReadings('abc')).characters.length,0);
  assert.equal((await kanjiReadings('𰻞')).characters[0].found,false);
  await assert.rejects(()=>kanjiReadings('x'.repeat(101)));
});

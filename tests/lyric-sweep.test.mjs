import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareLyricSweep,sweepProgress} from '../src/lyric-sweep.mjs';
import {rubyParts} from '../src/ruby.mjs';
import {glyphs} from '../src/word-timing.mjs';

test('web sweep follows each saved character, including a rest and a held note',()=>{
  const line={text:'認めて 歌',words:[{text:'認',time:10,duration:1},{text:'め',time:11,duration:.5},{text:'て',time:12,duration:2},{text:'歌',time:15,duration:4}]};
  const tokens=[{text:'認めて'},{text:' '},{text:'歌'}],mapped=prepareLyricSweep(line,tokens);
  assert.ok(mapped);assert.deepEqual(mapped[0].map(word=>word.time),[10,11,12]);
  assert.equal(sweepProgress(mapped[0][2],11.8),0);
  assert.equal(sweepProgress(mapped[0][2],13),.5);
  assert.equal(sweepProgress(mapped[2][0],14.8),0);
  assert.equal(sweepProgress(mapped[2][0],17),.5);
  assert.equal(sweepProgress(mapped[2][0],20),1);
});

test('ruby remains above its matching kanji while the base glyphs retain their own times',()=>{
  const line={text:'認めて',words:[{text:'認',time:1,duration:2},{text:'めて',time:3,duration:1}]};
  const mapped=prepareLyricSweep(line,[{text:'認めて'}]);
  const parts=rubyParts('認めて','みとめて');
  assert.deepEqual(parts,[{text:'認',reading:'みと'},{text:'めて',reading:''}]);
  assert.deepEqual(parts.flatMap(part=>glyphs(part.text)),mapped[0].map(word=>word.text));
  assert.deepEqual(mapped[0].map(word=>[word.time,word.duration]),[[1,2],[3,.5],[3.5,.5]]);
});

test('normalization and punctuation do not shift clickable token timing',()=>{
  const line={text:'響き、 歌',words:[{text:'響',time:3,duration:1},{text:'き',time:4,duration:.5},{text:'歌',time:6,duration:1}]};
  const mapped=prepareLyricSweep(line,[{text:'響き'},{text:'、 '},{text:'歌'}]);
  assert.ok(mapped);assert.equal(mapped[0][0].text,'響');assert.equal(mapped[2][0].time,6);
  const composed=prepareLyricSweep({text:'が歌',words:[{text:'が',time:1,duration:1},{text:'歌',time:2,duration:1}]},[{text:'か\u3099'},{text:'歌'}]);
  assert.equal(composed[0].length,1);assert.equal(composed[1][0].time,2);
});

test('missing, mismatched and invalid timing use the existing sentence display',()=>{
  for(const words of [undefined,[],[{text:'別',time:0,duration:1}],[{text:'歌',time:NaN,duration:1}],[{text:'歌',time:0,duration:0}]]){
    assert.equal(prepareLyricSweep({text:'歌',words},[{text:'歌'}]),null);
  }
  assert.equal(prepareLyricSweep({text:'歌',words:[{text:'歌',time:0,duration:1}]},[{text:'夜'}]),null);
});

test('pause, backwards seeking and loop restarts derive the same progress from the clock',()=>{
  const word={text:'歌',time:10,duration:4};
  assert.deepEqual([9,11,11,13,10,11].map(time=>sweepProgress(word,time)),[0,.25,.25,.75,0,.25]);
  // Current media position + preview start + the user's lyric offset.
  assert.equal(sweepProgress(word,1+10+.5),.375);
  assert.equal(sweepProgress({time:10,duration:0},9.9),0);
  assert.equal(sweepProgress({time:10,duration:0},10),1);
  assert.equal(sweepProgress(word,Infinity),0);
});

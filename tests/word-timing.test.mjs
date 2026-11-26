import test from 'node:test';
import assert from 'node:assert/strict';
import {mapWordTimes,hasWordTiming,mergeWordLyrics} from '../src/word-timing.mjs';
import {timedCharacters,buildKtvAss,validateKtvOptions,planKtvLines} from '../server/ktv-subtitles.mjs';
import {synchronizeKtv,applyAlignmentResult} from '../server/ktv-timing.mjs';
test('word timing tolerates display spaces and punctuation without reverting to a uniform line sweep',()=>{
  const words=[{text:'夜',time:1,duration:.2},{text:'歌',time:2.5,duration:1.3}];
  const result=mapWordTimes('夜 歌！',words);assert.equal(result.length,4);
  assert.deepEqual([result[0].time,result[0].duration,result[2].time,result[2].duration],[1,.2,2.5,1.3]);
  assert.equal(mapWordTimes('別の歌',words),null);assert.equal(hasWordTiming({text:'夜 歌！',words}),true);
  assert.deepEqual(timedCharacters({time:0,end:6,text:'夜 歌！'},'夜 歌！'),[]);
});
test('NetEase YRC matching chooses the nearest repeated line and preserves corrected text and readings',()=>{
  const line={time:10,end:15,text:'夜 歌！',tokens:[{text:'夜',reading:'よる'},{text:' 歌！',reading:''}]};
  const candidate=time=>({time,end:time+2,text:'夜歌',words:[{text:'夜',time,duration:.3},{text:'歌',time:time+1,duration:1}]});
  const [result]=mergeWordLyrics([line],[candidate(10),candidate(50)]);
  assert.equal(result.text,line.text);assert.deepEqual(result.tokens,line.tokens);assert.equal(result.words[2].time,11);
  const [shifted]=mergeWordLyrics([line],[candidate(10.4)]);assert.equal(shifted.time,10);assert.equal(shifted.end,15);
});

test('sentence mode ignores existing words and skips NetEase and AI entirely',async()=>{
  const options=validateKtvOptions({syncMode:'line',neteaseId:'123',lines:[{time:1,end:5,text:'夜歌',words:[{text:'夜',time:1.5,duration:.2},{text:'歌',time:2.5,duration:.3}]}]});
  const result=await synchronizeKtv(options,{duration:6,getWordLyrics:async()=>{throw new Error('逐句模式不应请求逐字歌词');}});
  assert.equal(result.timingSource,'逐句模式');assert.deepEqual(result.fallbackLines,[]);assert.deepEqual(result.uncertainLines,[]);
  assert.equal(result.options.lines[0].time,1);assert.equal(result.options.lines[0].end,5);assert.equal(result.options.lines[0].words,undefined);
  assert.deepEqual(timedCharacters(result.options.lines[0],'夜歌').map(item=>[item.from,item.to]),[[1,3],[3,5]]);
});

test('only word and sentence modes are emitted by metadata validation',()=>{
  for(const mode of [undefined,'word','auto','ai','unexpected'])assert.equal(validateKtvOptions({syncMode:mode,lines:[{time:1,end:4,text:'歌'}]}).syncMode,'word');
  assert.equal(validateKtvOptions({syncMode:'line',lines:[{time:1,end:4,text:'歌'}]}).syncMode,'line');
});

test('word mode anchors an early or late AI first glyph to the original sentence start, keeping internal phonemes',()=>{
  for(const begin of [9.7,10.4]){
    const lines=[{time:10,end:16,text:'夜の歌'}];
    const result=applyAlignmentResult(lines,{lines:[{index:0,words:[{text:'夜',time:begin+.5,duration:.6},{text:'の',time:12.5,duration:.2},{text:'歌',time:13.5,duration:1}]}]},{shift:.5});
    const line=result.lines[0];assert.equal(line.time,10);assert.equal(line.words[0].time,10);assert.ok(Math.abs(line.words[0].duration-(begin+.6-10))<1e-8);
    assert.deepEqual(line.words.slice(1).map(word=>[word.time,word.duration]),[[12,.2],[13,1]]);assert.equal(line.end,14);
    const {ass}=buildKtvAss({...validateKtvOptions({lines}),lines:result.lines},{width:1280,height:720,duration:17});
    assert.match(ass,/Dialogue: 1,0:00:10.00,.*夜$/m);assert.doesNotMatch(ass,/Dialogue: 1,0:00:09/);
  }
});

test('both existing and newly fetched YRC keep sentence and first-glyph starts',async()=>{
  const line={time:10,end:18,text:'夜歌'},words=[{text:'夜',time:10.4,duration:.6},{text:'歌',time:12,duration:1}];
  for(const existing of [true,false]){
    const options=validateKtvOptions({neteaseId:'123',syncMode:'word',lines:[{...line,words:existing?words:undefined}]});
    const result=await synchronizeKtv(options,{duration:20,getWordLyrics:async()=>[{...line,time:10.4,words}]});
    const output=result.options.lines[0];assert.equal(output.time,10);assert.equal(output.words[0].time,10);assert.equal(output.words[1].time,12);assert.equal(output.end,13);
    assert.ok(Math.abs(output.words[0].duration-1)<1e-8);
  }
});
test('KTV pipeline fetches missing NetEase word timestamps before considering local AI',async()=>{
  let calls=0;const options=validateKtvOptions({neteaseId:'123',lines:[{time:1,end:4,text:'夜歌'}]});
  const result=await synchronizeKtv(options,{duration:10,signal:new AbortController().signal,getWordLyrics:async id=>{assert.equal(id,'123');calls++;return [{time:1,end:4,text:'夜歌',words:[{text:'夜',time:1,duration:.4},{text:'歌',time:2,duration:.8}]}];}});
  assert.equal(calls,1);assert.equal(result.timingSource,'逐字歌词');assert.ok(result.options.lines.every(hasWordTiming));assert.equal(result.options.lines[0].end,2.8);
});
test('a line without word data has no fabricated sung overlay; a pause stays a pause',()=>{
  const raw=validateKtvOptions({lines:[{time:0,end:5,text:'夜歌'}]});
  assert.doesNotMatch(buildKtvAss(raw,{width:1280,height:720,duration:6}).ass,/Dialogue: 1,/);
  raw.lines[0].words=[{text:'夜',time:0,duration:.3},{text:'歌',time:2,duration:2.5}];
  const {ass}=buildKtvAss(raw,{width:1280,height:720,duration:6});
  assert.match(ass,/Dialogue: 1,0:00:02.00,.*\\t\(0,2500,/);
});

test('briefly overlapping adjacent phrases keep each last glyph at its original speed',()=>{
  const options=validateKtvOptions({lines:[{time:0,end:3,text:'歌',words:[{text:'歌',time:0,duration:3}]},{time:2.8,end:5,text:'夜',words:[{text:'夜',time:2.8,duration:2.2}]}]});
  assert.equal(planKtvLines(options,6)[0].activeEnd,3);
  assert.match(buildKtvAss(options,{width:1280,height:720,duration:6}).ass,/Dialogue: 1,0:00:00.00,0:00:03.00,.*\\t\(0,3000,/);
});

test('failed phrase 32 keeps its original sentence window while phrase 33 keeps precise word timing',()=>{
  const lines=Array.from({length:33},(_,index)=>({time:index*4,end:index*4+4,text:'夜歌',words:[{text:'夜歌',time:index*4,duration:4}],tokens:[{text:'夜',reading:'よる'},{text:'歌',reading:'うた'}]}));
  const result=applyAlignmentResult(lines,{lines:[{index:31,fallback:true,reason:'对齐可信度不足'},{index:32,words:[{text:'夜',time:128.5,duration:.3},{text:'歌',time:130,duration:1}]}],uncertainLines:[32,33]},{shift:.5,requiredIndexes:[31,32]});
  assert.deepEqual(result.fallbackLines,[32]);assert.deepEqual(result.uncertainLines,[33]);
  const failed=result.lines[31];assert.equal(failed.time,124);assert.equal(failed.end,128);assert.equal(failed.words,undefined);assert.equal(failed.timingMode,'line');assert.deepEqual(failed.tokens,lines[31].tokens);
  assert.equal(result.lines[30],lines[30]);
  assert.deepEqual(result.lines[32].words.map(word=>[word.time,word.duration]),[[128,.3],[129.5,1]]);
});

test('missing, mismatched, or invalid word results fall back only within the requested AI phrases',()=>{
  const lines=[{time:0,end:4,text:'夜歌'},{time:4,end:8,text:'歌'}];
  for(const item of [undefined,{index:0},{index:0,words:[{text:'別',time:0,duration:1}]},{index:0,words:[{text:'夜歌',time:NaN,duration:1}]},{index:0,words:[{text:'夜歌',time:0,duration:0}]}]){
    const result=applyAlignmentResult(lines,{lines:item?[item]:[]},{requiredIndexes:[0]});
    assert.deepEqual(result.fallbackLines,[1]);assert.equal(result.lines[0].timingMode,'line');assert.equal(result.lines[1],lines[1]);
  }
});

test('explicit sentence fallback renders the old sweep with ruby and a once-applied crop/offset',()=>{
  const options=validateKtvOptions({lines:[{time:1,end:5,text:'夜歌',tokens:[{text:'夜',reading:'よる'},{text:'歌',reading:'うた'}]}],lyricBase:2,subtitleDelay:.5,showKana:true});
  const applied=applyAlignmentResult(options.lines,{lines:[{index:0,fallback:true}]});
  options.lines=JSON.parse(JSON.stringify(applied.lines));
  const timing=timedCharacters(options.lines[0],'夜歌');assert.deepEqual(timing.map(item=>[item.from,item.to]),[[1,3],[3,5]]);
  const {ass}=buildKtvAss(options,{width:1280,height:720,duration:6});
  assert.match(ass,/line-0-ruby/);assert.match(ass,/Dialogue: 1,0:00:00.00,0:00:03.50,.*\\t\(0,1500,/);assert.match(ass,/Dialogue: 1,0:00:01.50,0:00:03.50,.*\\t\(0,2000,/);
});

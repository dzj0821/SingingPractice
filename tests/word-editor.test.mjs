import test from 'node:test';
import assert from 'node:assert/strict';
import {wordsForEditor,changeWordTime,validateEditedWords,lyricRevision} from '../src/word-editor.mjs';
import {wordTimingCoverage} from '../src/word-timing.mjs';
import {storedKtvTiming} from '../server/ktv-timing.mjs';
import {validateKtvOptions,buildKtvAss} from '../server/ktv-subtitles.mjs';
const line={time:1,end:5,text:'夜歌',words:[{text:'夜',time:1.2,duration:.4},{text:'歌',time:3,duration:1}]};
test('editing imported or generated word data preserves text and moves only the selected character',()=>{
  const words=wordsForEditor(line),edited=changeWordTime(words,0,1.8,'move',{min:1,max:6});
  assert.equal(edited[0].time,1.8);assert.equal(edited[0].duration,.4);assert.deepEqual(edited[1],words[1]);assert.equal(words[0].time,1.2);
  const start=changeWordTime(words,0,1.4,'start',{min:1,max:6});assert.ok(Math.abs(start[0].time+start[0].duration-1.6)<.0001);
  const end=changeWordTime(start,0,2.1,'end',{min:1,max:6});assert.ok(Math.abs(end[0].time+end[0].duration-2.1)<.0001);
  assert.deepEqual(validateEditedWords(line,edited).map(word=>word.text),['夜','歌']);
});
test('drag and numeric edits cannot cross neighbors or produce negative durations',()=>{
  const words=wordsForEditor(line);
  assert.equal(changeWordTime(words,0,10,'move',{min:1,max:6})[0].time,3);
  assert.equal(changeWordTime(words,1,-1,'start',{min:1,max:6})[1].time,1.2);
  assert.equal(changeWordTime(words,0,-10,'end',{min:1,max:6})[0].duration,0);
  assert.throws(()=>validateEditedWords(line,[{text:'別',time:1,duration:1}]));
  assert.throws(()=>validateEditedWords(line,[{text:'夜歌',time:NaN,duration:1}]));
});
test('unsaved sentence estimates do not mutate source lyrics or enable word export',()=>{
  const raw={time:1,end:5,text:'夜歌'},draft=wordsForEditor(raw);assert.equal(draft.length,2);assert.equal(raw.words,undefined);
  assert.equal(wordTimingCoverage([raw],{duration:6}).complete,false);
  assert.equal(wordTimingCoverage([{...raw,words:validateEditedWords(raw,draft)}],{duration:6}).complete,true);
});
test('layout spaces follow edited words instead of preventing an earlier word position',()=>{
  const source={time:1,end:5,text:'夜 歌',words:line.words};const words=wordsForEditor(source),edited=changeWordTime(words,2,2.5,'move',{min:1,max:6});
  assert.equal(edited[2].time,2.5);assert.equal(edited[1].time,2.5);assert.doesNotThrow(()=>validateEditedWords(source,edited));
});
test('readiness checks every sung phrase in the actual output interval, excluding credits and future preview lyrics',()=>{
  const lines=[{time:0,end:1,text:'作曲：测试'},line,{time:8,end:10,text:'夜歌'},{time:30,end:35,text:'夜歌'}];
  assert.deepEqual(wordTimingCoverage(lines,{duration:6}),{total:1,ready:1,missing:[],complete:true});
  assert.deepEqual(wordTimingCoverage(lines,{duration:12}).missing,[2]);
  assert.equal(wordTimingCoverage(lines,{duration:12}).complete,false);
});
test('KTV export requires saved word data, preserves manual times and keeps sentence fallback for missing phrases',()=>{
  const options=validateKtvOptions({syncMode:'word',lines:[line]});
  const result=storedKtvTiming(options,{duration:6});assert.deepEqual(result.options.lines[0].words,line.words);
  const {ass}=buildKtvAss(result.options,{width:1280,height:720,duration:6});assert.match(ass,/Dialogue: 1,0:00:01.20,/);
  assert.throws(()=>storedKtvTiming(validateKtvOptions({syncMode:'word',lines:[{time:1,end:5,text:'夜歌'}]}),{duration:6}),/歌曲页面/);
  const sentence=storedKtvTiming({...options,syncMode:'line'},{duration:6});assert.equal(sentence.options.lines[0].words,undefined);assert.equal(sentence.options.lines[0].end,5);
  const mixed=storedKtvTiming({...options,lines:[line,{time:6,end:8,text:'未标注'}]},{duration:10});assert.deepEqual(mixed.fallbackLines,[2]);assert.deepEqual(mixed.options.lines[0].words,line.words);assert.equal(mixed.options.lines[1].timingMode,'line');
});
test('generation revision detects changed audio and manual timing, but allows independent reading corrections',async()=>{
  const song={id:'s',audio:new Blob(['audio']),lines:[line]};const revision=await lyricRevision(song,0);
  assert.equal(await lyricRevision({...song,readingOverrides:{key:'よる'}},0),revision);
  assert.notEqual(await lyricRevision({...song,audio:new Blob(['changed'])},0),revision);
  assert.notEqual(await lyricRevision({...song,audio:new Blob(['other'])},0),revision);
  assert.notEqual(await lyricRevision({...song,lines:[{...line,words:changeWordTime(line.words,0,1.5,'move')}]},0),revision);
  assert.notEqual(await lyricRevision(song,.2),revision);
});

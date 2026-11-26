import test from 'node:test';
import assert from 'node:assert/strict';
import {validateKtvOptions,buildKtvAss,countInPhrases} from '../server/ktv-subtitles.mjs';
const create=(extra={})=>validateKtvOptions({lines:[{text:'歌',time:3,end:5,words:[{text:'歌',time:3,duration:2}]}],countIn:true,countInInterval:.5,...extra});
test('three dots light on the fixed beat before the original phrase start',()=>{
  const options=create(),{ass}=buildKtvAss(options,{width:1280,height:720,duration:6});
  for(const [index,time] of ['1.50','2.00','2.50'].entries())assert.match(ass,new RegExp(`Dialogue: 1,0:00:0${time},0:00:03.00,Sung,line-0-count-in-${index+1},`));
  assert.match(ass,/Dialogue: 1,0:00:03.00,.*line-0-main/);assert.equal(options.lines[0].time,3);
  assert.equal(ass.split('\n').filter(line=>line.includes('count-in-')&&line.includes(',Base,')).length,3);
  assert.match(ass,/Dialogue: 0,0:00:00.00,0:00:03.00,Base,line-0-count-in-1/);
});
test('count-in switch, custom interval, subtitle offset and cropped intro are respected',()=>{
  const render=options=>buildKtvAss(options,{width:1280,height:720,duration:6}).ass;
  assert.doesNotMatch(render(create({countIn:false})),/count-in-/);
  assert.match(render(create({countInInterval:1})),/Dialogue: 1,0:00:00.00,0:00:03.00,Sung,line-0-count-in-1/);
  const cropped=render(create({lyricBase:2,subtitleDelay:.25}));
  assert.match(cropped,/Dialogue: 1,0:00:00.00,0:00:01.25,Sung,line-0-count-in-1/);
  assert.match(cropped,/Dialogue: 1,0:00:00.25,0:00:01.25,Sung,line-0-count-in-2/);
  assert.match(cropped,/Dialogue: 1,0:00:00.75,0:00:01.25,Sung,line-0-count-in-3/);
  assert.doesNotMatch(render(create({lyricBase:3.5})),/count-in-/);
  assert.throws(()=>create({countInInterval:0}));assert.throws(()=>create({countInInterval:Infinity}));
});
test('only the first sung phrase and a gap over ten seconds have dots; credits do not',()=>{
  const options=create({lines:[{text:'作词：作者',time:0,end:2},{text:'夜',time:2,end:4},{text:'歌',time:5,end:7},{text:'音',time:7,end:9}]});
  const {ass}=buildKtvAss(options,{width:1280,height:720,duration:10});
  assert.doesNotMatch(ass,/line-0-count-in-/);
  assert.match(ass,/line-1-count-in-/);
  assert.doesNotMatch(ass,/line-[23]-count-in-/);
});

test('manual first-character timing also moves the cue without moving the sentence anchor',()=>{
  const options=create({lines:[{text:'歌',time:3,end:5,words:[{text:'歌',time:3.4,duration:1.6}]}]});
  const {ass}=buildKtvAss(options,{width:1280,height:720,duration:6});
  assert.match(ass,/Dialogue: 1,0:00:01.90,0:00:03.40,Sung,line-0-count-in-1/);
  assert.equal(options.lines[0].time,3);
});

test('strictly over ten seconds is measured after the last sung word, not its sentence start',()=>{
  const line=(time,end,precise=true)=>({time,end,text:'歌',...(precise?{words:[{text:'歌',time,duration:end-time}]}:{})});
  assert.deepEqual([...countInPhrases([line(1,2),line(12,13)])],[0]);
  assert.deepEqual([...countInPhrases([line(1,2),line(12.001,13)])],[0,1]);
  assert.deepEqual([...countInPhrases([line(1,15),line(16,17)])],[0]);
  assert.deepEqual([...countInPhrases([line(1,30),line(5,6),line(20,21)])],[0]);
  assert.deepEqual([...countInPhrases([line(1,2,false),line(13,14,false)])],[0,1]);
  assert.deepEqual([...countInPhrases([line(1,30,false),line(5,6,false),line(20,21,false)])],[0]);
  assert.deepEqual([...countInPhrases([line(1,2),{time:4,end:18,text:'歌声',words:[{text:'歌',time:4,duration:0},{text:'声',time:17,duration:1}]}])],[0]);
});

test('plain LRC without real ends falls back to sentence start gaps',()=>{
  const lines=[{time:2,end:12,text:'歌'},{time:12,end:22.001,text:'夜'},{time:22.001,end:24,text:'夢'}];
  assert.deepEqual([...countInPhrases(lines)],[0,2]);
});

test('long-gap dots are white from the instant their next-lyric slot appears',()=>{
  const options=create({lines:[{time:3,end:4,text:'歌'},{time:5,end:6,text:'夜'},{time:18,end:19,text:'夢'},{time:20,end:21,text:'音'}]});
  const {ass}=buildKtvAss(options,{width:1280,height:720,duration:22});
  assert.match(ass,/Dialogue: 0,0:00:04.00,0:00:18.00,Base,line-2-count-in-1/);
  assert.match(ass,/Dialogue: 1,0:00:16.50,0:00:18.00,Sung,line-2-count-in-1/);
  assert.match(ass,/Dialogue: 1,0:00:17.00,0:00:18.00,Sung,line-2-count-in-2/);
  assert.match(ass,/Dialogue: 1,0:00:17.50,0:00:18.00,Sung,line-2-count-in-3/);
  assert.doesNotMatch(ass,/line-[13]-count-in-/);
});

test('cropping does not turn an ordinary later phrase into a new opening phrase',()=>{
  const options=create({lyricBase:4,lines:[{time:0,end:2,text:'歌'},{time:5,end:7,text:'夜'},{time:18,end:20,text:'夢'}]});
  const {ass}=buildKtvAss(options,{width:1280,height:720,duration:18});
  assert.doesNotMatch(ass,/line-1-count-in-/);
  assert.match(ass,/Dialogue: 0,0:00:00.00,0:00:14.00,Base,line-2-count-in-1/);
});

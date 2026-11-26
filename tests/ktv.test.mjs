import test from 'node:test';
import assert from 'node:assert/strict';
import { bilibiliUrl,assTime,escapeAss,validateKtvOptions,buildKtvAss,outputDimensions,planKtvLines,rubyParts,layoutKtvLine,timedCharacters } from '../server/ktv-subtitles.mjs';
import { rubyForLine } from '../src/pronunciation.ts';
const options=(extra={})=>validateKtvOptions({lines:[{time:1,end:3,text:'夜の歌',words:[{text:'夜',time:1,duration:.6},{text:'の',time:1.6,duration:.4},{text:'歌',time:2,duration:1}],roman:'yoru no uta',translation:'夜之歌',kana:'よるのうた',tokens:[{text:'夜',reading:'よる'},{text:'の',reading:''},{text:'歌',reading:'うた'}]}],...extra});
test('Bilibili input accepts video/share URLs, preserves a chosen page, and rejects arbitrary hosts and ports',()=>{
  assert.equal(bilibiliUrl('分享：https://www.bilibili.com/video/BV1xx411c7mD?p=2&share_source=copy'),'https://www.bilibili.com/video/BV1xx411c7mD?p=2');
  assert.equal(bilibiliUrl('https://b23.tv/Ab12'),'https://b23.tv/Ab12');
  for(const url of ['https://bilibili.com.evil.test/video/BV1xx411c7mD','http://127.0.0.1/video/BV1x','https://www.bilibili.com:444/video/av12','https://www.bilibili.com/bangumi/play/ep123'])assert.throws(()=>bilibiliUrl(url));
});
test('subtitle time conversion handles carry, clipping, hour format and untrusted ASS overrides',()=>{
  assert.equal(assTime(59.999),'0:01:00.00');assert.equal(assTime(3661.23),'1:01:01.23');
  assert.equal(assTime(-2),'0:00:00.00');assert.equal(escapeAss('{\\pos(0,0)}\n歌'),'｛＼pos(0,0)｝\\N歌');
});
test('export validates timings and preserves aspect ratio with even output dimensions',()=>{
  assert.throws(()=>options({lines:[{time:4,end:2,text:'bad'}]}));assert.throws(()=>options({subtitleDelay:Infinity}));
  assert.deepEqual(outputDimensions(1920,1080,720),{width:1280,height:720});
  assert.deepEqual(outputDimensions(1080,1920,720),{width:404,height:720});
});
test('export defaults to no translation and omits romanization, full kana lines and old background options',()=>{
  const {ass}=buildKtvAss(options({showKana:true}),{width:1280,height:720,duration:4});
  assert.doesNotMatch(ass,/夜之歌|yoru no uta|よるのうた|Style: (Roman|Translation|Kana|Next)/);
  assert.match(ass,/line-0-ruby/);
  const hidden=buildKtvAss(options({showKana:false}),{width:1280,height:720,duration:4}).ass;
  assert.doesNotMatch(hidden,/line-0-ruby/);
  const validated=options({shade:true,showRoman:true,showTranslation:true,showNext:true});
  for(const key of ['shade','showRoman','showNext'])assert.equal(key in validated,false);
});
test('word timing keeps initial silence and individual karaoke durations',()=>{
  const line={time:1,end:3,text:'夜歌',words:[{time:1.2,duration:.4,text:'夜'},{time:2,duration:.5,text:'歌'}]};
  assert.deepEqual(timedCharacters(line,line.text).map(part=>[part.from,part.to]),[[1.2,1.6],[2,2.5]]);
  const {ass}=buildKtvAss(options({lines:[line]}),{width:1280,height:720,duration:4});
  assert.match(ass,/Dialogue: 1,0:00:01\.20,.*\\t\(0,400,/);assert.match(ass,/Dialogue: 1,0:00:02\.00,.*\\t\(0,500,/);
});
test('video trim and lyric delay are applied once, and lyrics wholly outside the video are rejected',()=>{
  const shifted=options({lyricBase:1,subtitleDelay:.5});
  const [plan]=planKtvLines(shifted,4);assert.equal(plan.activeStart,.5);assert.equal(plan.activeEnd,2.5);
  const {ass}=buildKtvAss(shifted,{width:1280,height:720,duration:4});
  assert.match(ass,/Dialogue: 1,0:00:00\.50,0:00:02\.50/);
  assert.throws(()=>buildKtvAss(options({lyricBase:10}),{width:1280,height:720,duration:2}),/范围/);
});
test('two fixed slots alternate and preload only after the previous lyric in that slot ends',()=>{
  const plans=planKtvLines(options({lines:Array.from({length:5},(_,i)=>({time:i*2,end:i*2+2,text:`第${i}句`}))}),12);
  const visible=t=>plans.filter(p=>p.from<=t&&p.to>t).map(p=>p.index);
  assert.deepEqual(visible(0),[0,1]);assert.deepEqual(visible(2),[1,2]);assert.deepEqual(visible(4),[2,3]);assert.deepEqual(visible(6),[3,4]);
  assert.deepEqual(plans.map(p=>p.slot),[0,1,0,1,0]);
  assert.equal(plans[2].from,plans[0].to);assert.equal(plans[3].from,plans[1].to);
  for(let t=0;t<12;t+=.1)assert.ok(visible(t).length<=2);
});
test('ruby is attached to kanji groups with kana endings left unannotated',()=>{
  assert.deepEqual(rubyParts('開けて','あけて'),[{text:'開',reading:'あ'},{text:'けて',reading:''}]);
  assert.deepEqual(rubyParts('思い出して','おもいだして'),[{text:'思',reading:'おも'},{text:'い',reading:''},{text:'出',reading:'だ'},{text:'して',reading:''}]);
  assert.deepEqual(rubyParts('今日','きょう'),[{text:'今日',reading:'きょう'}]);
  assert.deepEqual(rubyParts('どうでも','どうでも'),[{text:'どうでも',reading:''}]);
});
test('layout staggers left and right rows and keeps ruby centered within the kanji span',()=>{
  const line=options().lines[0],base={width:1280,height:720,fontSize:40,showKana:true};
  const upper=layoutKtvLine(line,{...base,slot:0}),lower=layoutKtvLine(line,{...base,slot:1});
  assert.ok(Math.abs(upper.left-102.4)<.001);assert.ok(Math.abs(lower.right-1177.6)<.001);
  assert.ok(lower.glyphs[0].y>upper.glyphs[0].y);
  const kanji=upper.glyphs.find(g=>g.text==='夜'),ruby=upper.glyphs.filter(g=>g.ruby&&g.offset===0);
  assert.equal(ruby.length,2);assert.ok(ruby.every(g=>g.y<kanji.y));
  assert.ok(Math.abs((ruby[0].left+ruby.at(-1).right)/2-kanji.x)<.001);
  const long=layoutKtvLine({text:'長い歌詞'.repeat(50)},{...base,slot:1});
  assert.ok(long.left>=1280*.079);assert.ok(long.right<=1280*.921);
});
test('video ruby uses the same position-specific reading corrections as the webpage',()=>{
  const line={id:'line',time:0,end:2,text:'あの方は',tokens:[{text:'あの',reading:''},{text:'方',reading:'ほう'},{text:'は',reading:'',pronunciation:'わ'}]};
  const tokens=rubyForLine(line,{'line:1:方':'かた'});
  assert.deepEqual(tokens,[{text:'あの',reading:''},{text:'方',reading:'かた'},{text:'は',reading:''}]);
  assert.equal(options({lines:[{...line,tokens}]}).lines[0].tokens[1].reading,'かた');
});
test('cropped songs keep the original alternating slots and the partial color progress',()=>{
  const config=options({lyricBase:1,lines:[{time:0,end:4,text:'夜歌',words:[{text:'夜',time:0,duration:2},{text:'歌',time:2,duration:2}]},{time:4,end:6,text:'明日'},{time:6,end:8,text:'夢'}]});
  const plans=planKtvLines(config,5);assert.deepEqual(plans.map(p=>[p.index,p.slot,p.from,p.to]),[[0,0,0,3],[1,1,0,5],[2,0,3,5]]);
  const {ass}=buildKtvAss(config,{width:1280,height:720,duration:5});
  const first=ass.split('\n').find(line=>line.startsWith('Dialogue: 1,0:00:00.00,')&&line.endsWith('夜'));
  const clips=[...first.matchAll(/\\clip\((\d+),(\d+),(\d+),(\d+)\)/g)];
  assert.equal(clips.length,2);assert.ok(Math.abs(Number(clips[0][3])-(Number(clips[0][1])+Number(clips[1][3]))/2)<=1);
  assert.match(first,/\\t\(0,1000,/);
});

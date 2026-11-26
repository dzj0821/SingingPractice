import test from 'node:test';
import assert from 'node:assert/strict';
import {validateKtvOptions,buildKtvAss} from '../server/ktv-subtitles.mjs';
import {storedKtvTiming} from '../server/ktv-timing.mjs';

const line=(time,end,translation)=>({time,end,text:'夜の歌',translation,words:[{text:'夜の歌',time:time+.2,duration:end-time-.2}]});
const config=(extra={})=>validateKtvOptions({showTranslation:true,lines:[line(2,4,'夜晚的歌')],...extra});
const video={width:1280,height:720,duration:12};
const translations=ass=>ass.split('\n').filter(s=>s.startsWith('Dialogue:')&&s.includes(',Translation,'));

test('KTV 译文默认关闭，只有明确勾选才生成顶部译文层',()=>{
  for(const showTranslation of [undefined,false,'true']){
    const opts=config({showTranslation});assert.equal(opts.showTranslation,false);
    assert.doesNotMatch(buildKtvAss(opts,video).ass,/Translation|夜晚的歌/);
  }
  const {ass}=buildKtvAss(config(),video);
  assert.match(ass,/Style: Translation,Microsoft YaHei,34\.72,&H00FFFFFF,&H00FFFFFF,.*?,8,102,102,43,1/);
  const events=translations(ass);assert.equal(events.length,1);
  assert.match(events[0],/^Dialogue: 2,0:00:02\.00,0:00:04\.00,Translation,line-0-translation/);
  assert.doesNotMatch(events[0],/\\(?:t|k|clip|1c)\b/);
});

test('译文只显示当前句，预加载、重叠歌词、无译文句及间奏不残留上一句',()=>{
  const {ass}=buildKtvAss(config({lines:[line(2,7,'第一句'),line(4,6,'第二句'),line(6,8,''),line(10,12,'第四句')]}),video);
  assert.deepEqual(translations(ass).map(s=>s.split(',').slice(1,3)),[['0:00:02.00','0:00:04.00'],['0:00:04.00','0:00:06.00'],['0:00:10.00','0:00:12.00']]);
  assert.equal(translations(ass).filter(s=>s.includes('line-2-translation')).length,0);
});

test('顶部译文只应用一次裁剪和偏移，跨视频开头与结尾时正确截断',()=>{
  const {ass}=buildKtvAss(config({lyricBase:3,subtitleDelay:.5,lines:[line(0,4,'开头'),line(4,7,'末尾'),line(8,10,'视频之外')]}),{...video,duration:3});
  assert.deepEqual(translations(ass).map(s=>s.split(',').slice(1,3)),[['0:00:00.00','0:00:01.50'],['0:00:01.50','0:00:03.00']]);
  assert.doesNotMatch(ass,/视频之外/);
});

test('逐句及逐字处理保留译文，译文开头仍使用原句时间',()=>{
  for(const syncMode of ['line','word']){
    const result=storedKtvTiming(config({syncMode}),{duration:12});
    assert.equal(result.options.lines[0].translation,'夜晚的歌');
    const event=translations(buildKtvAss(result.options,video).ass)[0];
    assert.match(event,/^Dialogue: 2,0:00:02\.00,0:00:04\.00,/);
  }
});

test('空译文省略，过长译文截断，ASS 指令和换行作为安全文本处理',()=>{
  const opts=config({lines:[line(0,2,'  '),line(2,4,null),line(4,6,'{\\pos(0,0)}\n译文'),line(6,8,'长'.repeat(2100))]});
  assert.equal(opts.lines[3].translation.length,2000);
  const events=translations(buildKtvAss(opts,video).ass);
  assert.equal(events.length,2);
  assert.match(events[0],/｛＼pos\(0,0\)｝\\N译文$/);
  assert.doesNotMatch(events[0],/\\pos\(/);
});

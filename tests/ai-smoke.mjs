// Actual local inference; use an audio file and matching timed lyric JSON.
// Set AI_TEST_AUDIO and AI_TEST_LYRICS. Test media are never shipped in releases.
import {readFile,mkdir,copyFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {synchronizeKtv} from '../server/ktv-timing.mjs';
import {validateKtvOptions} from '../server/ktv-subtitles.mjs';
import {ensureVideoTools} from '../server/video-tools.mjs';
import {probeMedia} from '../server/ktv.mjs';
import {mapWordTimes} from '../src/word-timing.mjs';
const root=resolve('.'),folder=resolve('.cache/ai-smoke/run');await mkdir(folder,{recursive:true});
if(!process.env.AI_TEST_AUDIO||!process.env.AI_TEST_LYRICS)throw new Error('请设置 AI_TEST_AUDIO（音频路径）与 AI_TEST_LYRICS（匹配的时间轴歌词 JSON）。');
await copyFile(process.env.AI_TEST_AUDIO,resolve(folder,'audio.upload'));
const tools=await ensureVideoTools(),media=await probeMedia(resolve(folder,'audio.upload'),tools);
const reference=JSON.parse(await readFile(process.env.AI_TEST_LYRICS,'utf8'));
const offset=Number(process.env.AI_TEST_OFFSET||0);
const options=validateKtvOptions({source:'local',audioMode:'song',syncMode:'word',subtitleDelay:offset,language:process.env.AI_TEST_LANGUAGE||'ja',lines:reference.filter(line=>line.time>=offset&&line.time<media.duration).slice(0,4).map(line=>({...line,time:line.time-offset,end:line.end-offset,words:undefined}))});
const result=await synchronizeKtv(options,{root,folder,tools,duration:media.duration,signal:new AbortController().signal,onProgress:(phase,progress)=>console.log(`${phase} ${Math.round(progress*100)}%`)});
assert.match(result.timingSource,/AI|逐句回退/);assert.ok(result.options.lines.every(line=>line.timingMode==='line'||line.words?.length>1));
const raw=JSON.parse(await readFile(resolve(folder,'alignment-result.json'),'utf8'));
for(const [index,line] of result.options.lines.entries()){
  assert.equal(line.time,options.lines[index].time,'保留原句开始时间');
  if(line.timingMode==='line'){assert.equal(line.time,options.lines[index].time);assert.equal(line.end,options.lines[index].end);continue;}
  assert.equal(line.words[0].time,line.time,'首字从原句开始时间变色');
  const originalWords=mapWordTimes(line.text,raw.lines[index].words);
  for(const [position,word] of line.words.entries()){
    if(position===0)continue;
    assert.ok(Math.abs(word.time-Math.max(line.time,originalWords[position].time-offset))<.001,'仅首字固定起点，后续字保留 AI 时间且偏移只应用一次');
  }
}
const output=resolve(folder,'verified-timing.json');await writeFile(output,JSON.stringify(result.options.lines,null,2));
console.log(JSON.stringify({passed:true,source:result.timingSource,uncertainLines:result.uncertainLines,fallbackLines:result.fallbackLines,lines:result.options.lines.map(line=>({text:line.text,start:line.time,end:line.end,timingMode:line.timingMode,words:line.words?.slice(0,5)})),output},null,2));

// Generation -> manual repair -> stored-word KTV export. Synthetic media only.
import express from 'express';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createKtvRouter,runMedia,probeMedia} from '../server/ktv.mjs';
import {createWordLyricsRouter} from '../server/word-jobs.mjs';
import {ensureVideoTools} from '../server/video-tools.mjs';
import {wordsForEditor,validateEditedWords} from '../src/word-editor.mjs';
const root=resolve('.'),folder=resolve('.cache/ktv-fallback-smoke');await mkdir(folder,{recursive:true});
const tools=await ensureVideoTools(),video=resolve(folder,'source.mp4');
await runMedia(tools.ffmpeg,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=640x360:rate=24','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-af',"volume=0:enable='between(t,1.5,4.5)'",'-t','6','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',video]);
const first={time:0,end:1,text:'夜歌',words:[{text:'夜',time:.15,duration:.2},{text:'歌',time:.6,duration:.4}]};
const credits=Array.from({length:30},(_,index)=>({time:1+index*.02,end:1.02+index*.02,text:'作曲：测试'}));
const failed={time:2,end:3,text:'空白测试',tokens:[{text:'空白',reading:'くうはく'},{text:'测试',reading:''}]};
const last={time:4.5,end:6,text:'朝の歌',words:[{text:'朝',time:4.5,duration:.5},{text:'の',time:5,duration:.2},{text:'歌',time:5.5,duration:.5}]};
const lines=[first,...credits,failed,last];
const app=express();app.use('/api/word-lyrics',await createWordLyricsRouter(root));app.use('/api/ktv',await createKtvRouter(root));
const server=app.listen(0,'127.0.0.1');await new Promise(done=>server.once('listening',done));
const base=`http://127.0.0.1:${server.address().port}`;
async function poll(path,job){for(let n=0;n<240&&['preparing','aligning','rendering','downloading'].includes(job.status);n++){await delay(250);job=(await(await fetch(base+path+'/'+job.id)).json()).job;}return job;}
async function startGeneration(){
  const body=new FormData();body.append('metadata',JSON.stringify({songId:'word-smoke',revision:'a'.repeat(64),title:'逐字生成验证',language:'zh',lines}));body.append('audio',new Blob([await readFile(video)]),'audio.mp4');
  const response=await fetch(base+'/api/word-lyrics/jobs',{method:'POST',body}),data=await response.json();assert.equal(response.status,202,JSON.stringify(data));return data.job;
}
async function render(renderLines,mode){
  const body=new FormData();body.append('metadata',JSON.stringify({source:'local',title:'逐字编辑导出验证',syncMode:mode,showKana:true,lines:renderLines}));body.append('video',new Blob([await readFile(video)]),'source.mp4');
  const response=await fetch(base+'/api/ktv/jobs',{method:'POST',body}),data=await response.json();assert.equal(response.status,202,JSON.stringify(data));return poll('/api/ktv/jobs',data.job);
}
try{
  const generated=await poll('/api/word-lyrics/jobs',await startGeneration());assert.equal(generated.status,'done',JSON.stringify(generated));assert.deepEqual(generated.fallbackLines,[32]);assert.equal(generated.lines[31].words,undefined);
  const blocked=await render([failed],'word');assert.equal(blocked.status,'error');assert.match(blocked.error,/歌曲页面/);
  const mixed=await render(lines,'word');assert.equal(mixed.status,'done');assert.deepEqual(mixed.fallbackLines,[32]);
  const repaired=lines.map((line,index)=>index===31?{...line,words:validateEditedWords(line,wordsForEditor(line))}:line);
  const word=await render(repaired,'word');assert.equal(word.status,'done',JSON.stringify(word));assert.equal(word.timingSource,'已保存逐字歌词');
  const jobFolder=resolve('.cache/ktv',word.id),timing=JSON.parse(await readFile(resolve(jobFolder,'timing.json'),'utf8'));assert.deepEqual(timing.lines[0].words,first.words);assert.deepEqual(timing.lines[32].words,last.words);
  assert.equal(existsSync(resolve(jobFolder,'alignment-result.json')),false,'KTV 不再生成 AI 逐字时间');
  const ass=await readFile(resolve(jobFolder,'lyrics.ass'),'utf8');assert.match(ass,/Dialogue: 1,0:00:00.15,/);assert.match(ass,/line-31-ruby/);
  const downloaded=await fetch(base+word.downloadUrl);assert.equal(downloaded.status,200);const output=resolve(folder,'mixed-result.mp4');await writeFile(output,new Uint8Array(await downloaded.arrayBuffer()));const info=await probeMedia(output,tools);assert.ok(info.video&&info.audio&&Math.abs(info.duration-6)<.1);
  const sentence=await render(lines,'line');assert.equal(sentence.status,'done');assert.equal(sentence.timingSource,'逐句模式');
  const cancelled=await startGeneration();await fetch(base+'/api/word-lyrics/jobs/'+cancelled.id+'/cancel',{method:'POST'});
  const cancelledJob=await poll('/api/word-lyrics/jobs',cancelled);assert.equal(cancelledJob.status,'cancelled');assert.equal(cancelledJob.lines,undefined);
  for(let n=0;n<60;n++){const names=await readdir(resolve('.cache/word-lyrics',cancelled.id));if(!names.includes('audio.upload')&&!names.includes('alignment.wav'))break;await delay(100);}
  assert.ok(!(await readdir(resolve('.cache/word-lyrics',cancelled.id))).includes('audio.upload'));
  console.log(JSON.stringify({passed:true,generation:generated.id,missingWordExportBlocked:true,savedManualTimesPreserved:true,word:word.id,sentence:sentence.id,cancelled:true},null,2));
}finally{server.closeAllConnections();await new Promise(done=>server.close(done));}

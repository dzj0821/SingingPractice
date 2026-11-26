// Real multipart upload -> FFmpeg burn-in -> MP4 download. Uses synthetic media only.
import express from 'express';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdir,readFile,writeFile,rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createKtvRouter,runMedia,probeMedia } from '../server/ktv.mjs';
import { ensureVideoTools } from '../server/video-tools.mjs';
import { annotate } from '../server/japanese.mjs';
import { setTimeout as delay } from 'node:timers/promises';
const folder=resolve('.cache/ktv-smoke');await mkdir(folder,{recursive:true});
const tools=await ensureVideoTools();
await runMedia(tools.ffmpeg,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=1280x720:rate=24','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','6','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',resolve(folder,'source.mp4')]);
const app=express();app.use(express.json());app.use('/api/ktv',await createKtvRouter(folder));
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.on('listening',r));
const base=`http://127.0.0.1:${server.address().port}`;
try{
  // Abort a partially uploaded video: the next upload must not stay locked out.
  await new Promise(done=>{
    const request=http.request(base+'/api/ktv/jobs',{method:'POST',headers:{'Content-Type':'multipart/form-data; boundary=smoke','Content-Length':'10000000'}});
    request.on('error',()=>done());request.write('--smoke\r\nContent-Disposition: form-data; name="video"; filename="aborted.mp4"\r\nContent-Type: video/mp4\r\n\r\n');
    setTimeout(()=>request.destroy(),100);
  });await delay(300);
  const lines=await annotate(['メモリーと夜の歌','ハートのメロディー'].map((text,i)=>({time:2+i*2,end:4+i*2,text,words:Array.from(text,(char,j)=>({text:char,time:2+i*2+j*2/Array.from(text).length,duration:2/Array.from(text).length}))})));
  lines[0].translation='记忆与夜晚的歌';lines[1].translation='心中的旋律';
  const body=new FormData();body.append('metadata',JSON.stringify({source:'local',title:'轻唱合成验证',showKana:true,showEnglish:true,showTranslation:true,countIn:true,countInInterval:.5,lines}));
  body.append('video',new Blob([await readFile(resolve(folder,'source.mp4'))],{type:'video/mp4'}),'source.mp4');
  const response=await fetch(base+'/api/ktv/jobs',{method:'POST',body});const created=await response.json();assert.equal(response.status,202,JSON.stringify(created));
  let job=created.job;
  for(let n=0;n<180&&['preparing','aligning','rendering','downloading'].includes(job.status);n++){await delay(500);job=(await (await fetch(base+`/api/ktv/jobs/${job.id}`)).json()).job;}
  assert.equal(job.status,'done',JSON.stringify(job));
  const download=await fetch(base+job.downloadUrl);assert.equal(download.status,200);const output=resolve(folder,'result.mp4');await writeFile(output,new Uint8Array(await download.arrayBuffer()));
  const info=await probeMedia(output,tools);assert.ok(info.video&&info.audio);assert.ok(Math.abs(info.duration-6)<.15);
  for(const [index,point] of [.75,2.25,3.75,5.25].entries())await runMedia(tools.ffmpeg,['-hide_banner','-loglevel','error','-y','-ss',String(point),'-i',output,'-frames:v','1',resolve(folder,`frame-${index}.png`)]);
  await writeFile(resolve(folder,'frame.png'),await readFile(resolve(folder,'frame-0.png')));
  const ass=await readFile(resolve(folder,'.cache/ktv',job.id,'lyrics.ass'),'utf8');
  assert.match(ass,/line-0-ruby/);assert.match(ass,/line-0-count-in-/);assert.doesNotMatch(ass,/line-1-count-in-/);
  assert.match(ass,/Dialogue: 0,0:00:00.00,0:00:02.00,Base,line-0-count-in-1/);
  assert.match(ass,/Dialogue: 1,0:00:01.50,0:00:02.00,Sung,line-0-count-in-3/);
  const translations=ass.split('\n').filter(line=>line.includes(',Translation,line-'));
  assert.equal(translations.length,2);
  assert.match(translations[0],/^Dialogue: 2,0:00:02.00,0:00:04.00,Translation,.*记忆与夜晚的歌$/);
  assert.match(translations[1],/^Dialogue: 2,0:00:04.00,0:00:06.00,Translation,.*心中的旋律$/);
  assert.ok(translations.every(line=>!line.includes('\\t(')&&!line.includes('\\clip(')));
  const again=()=>{const next=new FormData();for(const [key,value] of body.entries())next.append(key,value);return next;};
  const cancelResponse=await fetch(base+'/api/ktv/jobs',{method:'POST',body:again()});assert.equal(cancelResponse.status,202);const cancelled=(await cancelResponse.json()).job;
  const cancel=await fetch(base+`/api/ktv/jobs/${cancelled.id}/cancel`,{method:'POST'});assert.equal((await cancel.json()).job.status,'cancelled');
  await delay(700);assert.equal((await fetch(base+`/api/ktv/jobs/${cancelled.id}/download`)).status,404);
  assert.equal((await (await fetch(base+`/api/ktv/jobs/${cancelled.id}`)).json()).job.status,'cancelled');
  console.log(JSON.stringify({passed:true,abortedUpload:true,cancelledJob:true,job:job.id,width:info.video.width,height:info.video.height,duration:info.duration,output,frame:resolve(folder,'frame.png')},null,2));
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}

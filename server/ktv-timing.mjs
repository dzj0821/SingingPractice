import { readFile,writeFile,mkdir,rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createReadStream,existsSync } from 'node:fs';
import { resolve } from 'node:path';
import netease from '@neteasecloudmusicapienhanced/api';
import { parseYrc } from './lyrics.mjs';
import { hasWordTiming,isSungLine,mapWordTimes,mergeWordLyrics,wordTimingCoverage } from '../src/word-timing.mjs';
import { aiConfig,ensureAiRuntime,aiEnvironment } from './ai-runtime.mjs';
import { runMedia } from './media-process.mjs';

async function fetchWordLyrics(id,signal){
  let timer,abort;
  try{return parseYrc((await Promise.race([
    netease.lyric_new({id,cookie:process.env.NETEASE_COOKIE||''}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),15000);abort=()=>reject(Object.assign(new Error('已取消视频合成。'),{name:'AbortError'}));signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();})
  ])).body?.yrc?.lyric||'');}catch(error){if(error.name==='AbortError')throw error;return [];}finally{clearTimeout(timer);if(abort)signal?.removeEventListener('abort',abort);}
}
const detectLanguage=lines=>lines.some(line=>/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(line.text))?'ja':lines.some(line=>/\p{Script=Hangul}/u.test(line.text))?'ko':lines.some(line=>/\p{Script=Han}/u.test(line.text))?'zh':'en';
export function storedKtvTiming(options,{duration}){
  if(options.syncMode==='line')return {options:{...options,lines:options.lines.map(line=>({...line,words:undefined,timingMode:'line'}))},timingSource:'逐句模式',uncertainLines:[],fallbackLines:[]};
  const coverage=wordTimingCoverage(options.lines,{...options,duration});
  if(!coverage.ready)throw new Error('请先在歌曲页面生成逐字歌词，再选择逐字模式。');
  const missing=new Set(coverage.missing);
  const lines=options.lines.map((line,index)=>{
    if(missing.has(index))return {...line,words:undefined,timingMode:'line'};
    const words=mapWordTimes(line.text,line.words);if(!words)return line;
    const sung=words.filter(word=>/[\p{L}\p{N}]/u.test(word.text)&&word.duration>0);
    return sung.length?{...line,words,end:Math.max(line.time+.01,...sung.map(word=>word.time+word.duration))}:line;
  });
  return {options:{...options,lines},timingSource:'已保存逐字歌词'+(coverage.missing.length?' + 逐句回退':''),uncertainLines:[],fallbackLines:coverage.missing.map(index=>index+1)};
}
const preciseLine=line=>{
  const mapped=mapWordTimes(line.text,line.words);if(!mapped||!mapped.some(word=>word.duration>0))return line;
  const first=mapped.findIndex(word=>/[\p{L}\p{N}\p{M}]/u.test(word.text));
  const words=mapped.map((word,index)=>{
    const time=index===first?line.time:Math.max(line.time,word.time);
    return {...word,time,duration:time===word.time?word.duration:Math.max(0,word.time+word.duration-time)};
  });
  const sung=words.filter(word=>/[\p{L}\p{N}]/u.test(word.text)&&word.duration>0);
  // Sentence starts are anchors. Keep later phoneme boundaries and the final
  // sung word's end, so a long instrumental gap is still excluded.
  return sung.length?{...line,words,end:Math.max(line.time+.01,...sung.map(word=>word.time+word.duration))}:{...line,words};
};
export function applyAlignmentResult(lines,result,{shift=0,requiredIndexes}={}){
  const aligned=new Map(result.lines.map(item=>[item.index,item]));
  const required=new Set(requiredIndexes??aligned.keys()),fallbackLines=[];
  const updated=lines.map((line,index)=>{
    if(!required.has(index))return line;
    const item=aligned.get(index);
    const words=!item?.fallback&&Array.isArray(item?.words)?mapWordTimes(line.text,item.words.map(word=>({...word,time:word?.time-shift}))):null;
    if(!words||!words.some(word=>word.duration>.015)){
      fallbackLines.push(index+1);
      return {...line,words:undefined,timingMode:'line',fallbackReason:item?.reason||'未取得与歌词匹配的有效逐字时间'};
    }
    const anchored=preciseLine({...line,words});
    if(!hasWordTiming(anchored)){
      fallbackLines.push(index+1);
      return {...line,words:undefined,timingMode:'line',fallbackReason:'逐字时间没有落在原句开始之后'};
    }
    return anchored;
  });
  return {lines:updated,fallbackLines,uncertainLines:(result.uncertainLines||[]).filter(index=>!fallbackLines.includes(index))};
}
export async function synchronizeKtv(options,{root,folder,tools,videoPath,duration,signal,onProgress=()=>{},getWordLyrics=fetchWordLyrics}){
  let lines=options.lines;
  if(options.syncMode==='line')return {options:{...options,lines:lines.map(line=>({...line,words:undefined,timingMode:'line'}))},timingSource:'逐句模式',uncertainLines:[],fallbackLines:[]};
  lines=lines.map(preciseLine);
  const shift=options.subtitleDelay-options.lyricBase;
  const visible=line=>isSungLine(line)&&line.end+shift>0&&line.time+shift<duration;
  const needed=()=>lines.filter(visible).filter(line=>!hasWordTiming(line));
  if(needed().length&&options.neteaseId){
    onProgress('获取网易云逐字歌词',.33);
    lines=mergeWordLyrics(lines,await getWordLyrics(options.neteaseId,signal)).map(preciseLine);
  }
  const missing=needed();
  if(!missing.length)return {options:{...options,lines:lines.map(preciseLine)},timingSource:'逐字歌词',uncertainLines:[],fallbackLines:[]};
  const audioPath=resolve(folder,'alignment.wav'),requestPath=resolve(folder,'alignment-request.json'),resultPath=resolve(folder,'alignment-result.json');
  onProgress('提取本地 AI 对齐音轨',.34);
  if(options.audioMode==='accompaniment'&&!existsSync(resolve(folder,'reference.upload')))throw new Error('本地 AI 需要参考人声，请先添加当前歌曲音频，再使用独立伴奏导出。');
  const source=options.audioMode==='video'?videoPath:resolve(folder,options.audioMode==='accompaniment'?'reference.upload':'audio.upload');
  await runMedia(tools.ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-y',...(options.audioMode==='video'?['-ss',String(options.videoStart)]:[]),'-protocol_whitelist','file,pipe','-format_whitelist','mov,mp4,m4a,matroska,webm,avi,mpeg,mpegts,flv,ogg,mp3,wav,aac,flac,asf','-i',source,'-t',String(duration),'-vn','-ac','1','-ar','16000','-c:a','pcm_s16le',audioPath],{signal,timeout:300000});
  const language=options.language==='auto'?detectLanguage(lines):options.language;
  const request={audio:audioPath,language,lines:lines.map((line,index)=>({index,text:line.text,start:Math.max(0,line.time+shift),end:Math.min(duration,line.end+shift),cropped:line.time+shift<0||line.end+shift>duration})).filter(item=>missing.includes(lines[item.index]))};
  const config=aiConfig(),hash=createHash('sha256');
  hash.update(JSON.stringify({version:2,model:config.model,language,lines:request.lines}));
  for await(const chunk of createReadStream(audioPath))hash.update(chunk);
  const cacheDirectory=resolve(root,'.cache/alignment'),cachePath=resolve(cacheDirectory,hash.digest('hex')+'.json');
  let result;
  try{result=JSON.parse(await readFile(cachePath,'utf8'));if(!Array.isArray(result.lines))result=undefined;}catch{/* no saved alignment */}
  if(!result){
    const runtime=await ensureAiRuntime({signal,onProgress:(phase,progress)=>onProgress(phase,.35+progress*.08)});
    await writeFile(requestPath,JSON.stringify(request),'utf8');
    let log='',reported='';
    try{await runMedia(runtime.python,[resolve(root,'scripts/align-lyrics.py'),'--model',runtime.model,'--model-dir',runtime.modelPath,'--device',runtime.device,'--compute',runtime.compute,'--input',requestPath,'--output',resultPath],{signal,env:aiEnvironment,timeout:7200000,onStdout:value=>{
      log+=value;const parts=log.split(/\r?\n/);log=parts.pop();
      for(const part of parts){try{const event=JSON.parse(part);if(event.error)reported=event.error;if(event.total)onProgress(`本地 AI 逐字对齐 ${event.completed}/${event.total}`,.43+.24*event.completed/event.total);}catch{/* library log */}}
    }});}catch(error){if(error.name==='AbortError')throw error;throw new Error(reported||'本地 AI 对齐失败，请确认音轨包含歌声，或运行 npm run setup:ai 检查本地环境。');}
    result=JSON.parse(await readFile(resultPath,'utf8'));
    await mkdir(cacheDirectory,{recursive:true});await writeFile(cachePath,JSON.stringify(result));
  }else{onProgress('读取已完成的本地 AI 对齐',.67);await writeFile(resultPath,JSON.stringify(result));}
  const applied=applyAlignmentResult(lines,result,{shift,requiredIndexes:request.lines.map(line=>line.index)});
  lines=applied.lines;
  await rm(audioPath,{force:true});await rm(requestPath,{force:true});
  const aiIndexes=new Set(request.lines.map(line=>line.index));
  const sources=[];
  if(lines.some((line,index)=>visible(line)&&!aiIndexes.has(index)&&hasWordTiming(line)))sources.push('逐字歌词');
  if(lines.some((line,index)=>visible(line)&&aiIndexes.has(index)&&hasWordTiming(line)))sources.push('本地 AI');
  if(applied.fallbackLines.length)sources.push('逐句回退');
  return {options:{...options,lines:lines.map(preciseLine)},timingSource:sources.join(' + '),uncertainLines:applied.uncertainLines,fallbackLines:applied.fallbackLines};
}

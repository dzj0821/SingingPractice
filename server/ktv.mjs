import express from 'express';
import multer from 'multer';
import { runMedia } from './media-process.mjs';
export { runMedia } from './media-process.mjs';
import { mkdir, readFile, writeFile, readdir, stat, rm, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ensureVideoTools } from './video-tools.mjs';
import { validateKtvOptions, bilibiliUrl, buildKtvAss, outputDimensions } from './ktv-subtitles.mjs';
import { storedKtvTiming } from './ktv-timing.mjs';
const activeStates=new Set(['preparing','downloading','aligning','rendering']);
const formats='mov,mp4,m4a,matroska,webm,avi,mpeg,mpegts,flv,ogg,mp3,wav,aac,flac,asf';
const inputArgs=['-protocol_whitelist','file,pipe','-format_whitelist',formats];
function aborted(){const error=new Error('已取消视频合成。');error.name='AbortError';return error;}
export async function probeMedia(path,tools,signal){
  const result=await runMedia(tools.ffprobe,['-v','error',...inputArgs,'-show_format','-show_streams','-of','json',path],{signal,timeout:30000});
  const data=JSON.parse(result.stdout);const duration=Number(data.format?.duration||data.streams?.find(s=>s.duration)?.duration);
  if(!Number.isFinite(duration)||duration<=0||duration>7200)throw new Error('视频或音频的时长无效，最多支持 2 小时。');
  const video=data.streams?.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic);const audio=data.streams?.find(s=>s.codec_type==='audio');
  return {duration,video,audio};
}
async function resolveBilibili(input,signal){
  let current=bilibiliUrl(input);
  for(let n=0;n<5;n++){
    if(new URL(current).hostname!=='b23.tv')return current;
    const response=await fetch(current,{method:'GET',redirect:'manual',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
    await response.body?.cancel();
    const location=response.headers.get('location');if(!location)throw new Error('Bilibili 分享链接暂时不可访问，请改用完整的 BV 视频地址。');
    current=bilibiliUrl(new URL(location,current).href);
  }
  throw new Error('Bilibili 分享链接重定向过多，请改用完整的 BV 视频地址。');
}
function filename(title){return `${String(title).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,80)||'轻唱'}-KTV.mp4`;}
export async function createKtvRouter(root){
  const router=express.Router(),directory=resolve(root,'.cache/ktv'),jobs=new Map();let uploading=false;
  await mkdir(directory,{recursive:true});
  const publicJob=job=>({id:job.id,title:job.title,status:job.status,progress:job.progress,phase:job.phase,error:job.error,created:job.created,filename:job.filename,duration:job.duration,width:job.width,height:job.height,timingSource:job.timingSource,uncertainLines:job.uncertainLines,fallbackLines:job.fallbackLines,downloadUrl:job.status==='done'?`/api/ktv/jobs/${job.id}/download`:undefined});
  async function save(job){const value=JSON.stringify(publicJob(job));job.saving=(job.saving||Promise.resolve()).catch(()=>{}).then(()=>writeFile(join(job.folder,'job.json'),value));return job.saving;}
  const update=(job,patch)=>{Object.assign(job,patch);if(Date.now()-(job.lastSave||0)>800||['done','error','cancelled'].includes(job.status)){job.lastSave=Date.now();void save(job).catch(()=>{});}};
  for(const name of await readdir(directory)){
    if(!/^[\da-f-]{36}$/.test(name))continue;
    try{const data=JSON.parse(await readFile(join(directory,name,'job.json'),'utf8'));const job={...data,id:name,folder:join(directory,name)};
      if(activeStates.has(job.status)){job.status='error';job.phase='处理已中断';job.error='服务已重启，请重新发起视频合成。';}
      if(job.status==='done'&&!existsSync(join(job.folder,'result.mp4')))continue;
      jobs.set(name,job);await save(job);
    }catch{/* unfinished upload */}
  }
  async function removeInputs(job){for(const name of await readdir(job.folder)){if(name==='video.upload'||name==='audio.upload'||name==='reference.upload'||name==='cookies.txt'||name==='alignment.wav'||name==='alignment-request.json'||name.startsWith('source.'))await rm(join(job.folder,name),{force:true});}}
  async function render(job,options){
    const signal=job.controller.signal;
    try{
      update(job,{status:'preparing',phase:'准备视频组件',progress:.01});
      const tools=await ensureVideoTools({bilibili:options.source==='bilibili',onProgress:(phase,n)=>update(job,{phase,progress:.01+n*.07})});if(signal.aborted)throw aborted();
      let videoPath=join(job.folder,'video.upload');
      if(options.source==='bilibili'){
        update(job,{status:'downloading',phase:'下载 Bilibili 视频',progress:.08});
        const url=await resolveBilibili(options.url,signal);const args=['--ignore-config','--no-plugin-dirs','--no-playlist','--no-warnings','--no-update','--socket-timeout','20','--retries','2','--fragment-retries','2','--concurrent-fragments','2','--max-filesize','2G','--match-filters','duration <= 7200','--restrict-filenames','--newline','--progress','--progress-template','download:download:%(progress._percent_str)s','--use-extractors','BiliBili','--format','bv*[height<=1080]+ba/b[height<=1080]/b','--merge-output-format','mp4','--ffmpeg-location',dirname(tools.ffmpeg),'-o',join(job.folder,'source.%(ext)s')];
        if(existsSync(join(job.folder,'cookies.txt')))args.push('--cookies',join(job.folder,'cookies.txt'));
        args.push('--',url);
        const progress=value=>{for(const match of value.matchAll(/download:\s*([\d.]+)%/g))update(job,{progress:Math.max(job.progress,.08+Math.min(1,Number(match[1])/100)*.23)});};
        try{await runMedia(tools.ytdlp,args,{cwd:job.folder,signal,onStdout:progress,timeout:1200000});}catch(error){if(error.name==='AbortError')throw error;throw new Error('Bilibili 视频下载失败：视频可能不可访问或需要登录。可上传本人 Cookie 文件后重试，或改用本地视频。');}
        const candidates=(await readdir(job.folder)).filter(name=>/^source\.(mp4|mkv|webm|flv|mov)$/i.test(name));
        if(!candidates.length)throw new Error('没有取得可用的视频文件，请检查视频地址或改用本地上传。');
        videoPath=join(job.folder,candidates[0]);
      }
      update(job,{status:'preparing',phase:'分析视频与音轨',progress:.32});
      const info=await probeMedia(videoPath,tools,signal);
      if(!info.video||!Number.isFinite(info.video.width)||!Number.isFinite(info.video.height))throw new Error('所选文件不含可用的视频画面。');
      if(options.videoStart>=info.duration)throw new Error('视频起点已经超过视频时长。');
      let duration=info.duration-options.videoStart;
      if(options.audioMode==='video'&&!info.audio)throw new Error('原视频没有音轨，请选择当前歌曲或独立伴奏。');
      if(options.audioMode!=='video'){const audio=await probeMedia(join(job.folder,'audio.upload'),tools,signal);if(!audio.audio)throw new Error('选择的音频文件没有可用音轨。');duration=Math.min(duration,audio.duration);}
      const synchronized=storedKtvTiming(options,{duration});
      options=synchronized.options;update(job,{timingSource:synchronized.timingSource,uncertainLines:synchronized.uncertainLines,fallbackLines:synchronized.fallbackLines});
      await writeFile(join(job.folder,'timing.json'),JSON.stringify({source:synchronized.timingSource,uncertainLines:synchronized.uncertainLines,fallbackLines:synchronized.fallbackLines,lines:options.lines}),'utf8');
      const rotation=Number(info.video.tags?.rotate??info.video.side_data_list?.find(side=>side.rotation!==undefined)?.rotation??0); const rotated=Math.abs(rotation)%180===90; const size=outputDimensions(rotated?info.video.height:info.video.width,rotated?info.video.width:info.video.height,options.resolution);
      const {ass}=buildKtvAss(options,{...size,duration});await writeFile(join(job.folder,'lyrics.ass'),ass,'utf8');
      let filters=`scale=${size.width}:${size.height},setsar=1`;
      filters+=',ass=lyrics.ass';
      const args=['-hide_banner','-nostdin','-y','-ss',String(options.videoStart),...inputArgs,'-i',videoPath];
      if(options.audioMode!=='video')args.push(...inputArgs,'-i',join(job.folder,'audio.upload'));
      args.push('-map','0:v:0','-map',options.audioMode==='video'?'0:a:0':'1:a:0','-vf',filters,'-t',duration.toFixed(3),'-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','-map_metadata','-1','-progress','pipe:1','-stats_period','0.5',join(job.folder,'result.partial.mp4'));
      update(job,{status:'rendering',phase:'合成 KTV 视频',progress:.7,duration,...size});
      let output='';
      try{await runMedia(tools.ffmpeg,args,{cwd:job.folder,signal,timeout:7200000,onStdout:value=>{output=(output+value).slice(-3000);const matches=[...output.matchAll(/out_time_us=(\d+)/g)];if(matches.length)update(job,{progress:Math.min(.99,.7+Number(matches.at(-1)[1])/1e6/duration*.29)});}});}catch(error){if(error.name==='AbortError')throw error;throw new Error('视频合成失败，请检查视频格式、音轨或尝试降低到 720p。');}
      if(signal.aborted)throw aborted();
      if((await stat(join(job.folder,'result.partial.mp4'))).size<100)throw new Error('视频合成未生成有效文件。');
      await rename(join(job.folder,'result.partial.mp4'),join(job.folder,'result.mp4'));
      update(job,{status:'done',phase:'KTV 视频已完成',progress:1});await save(job);
    }catch(error){update(job,{status:signal.aborted?'cancelled':'error',phase:signal.aborted?'已取消':'合成未完成',error:signal.aborted?'已取消视频合成。':error.message,progress:job.progress});await save(job);await rm(join(job.folder,'result.partial.mp4'),{force:true}).catch(()=>{});}
    finally{await removeInputs(job).catch(()=>{});}
  }
  const storage=multer.diskStorage({destination:(req,_file,callback)=>callback(null,req.ktvFolder),filename:(_req,file,callback)=>callback(null,file.fieldname==='cookies'?'cookies.txt':`${file.fieldname}.upload`)});
  const upload=multer({storage,limits:{fileSize:2*1024*1024*1024,files:4,fields:1,fieldSize:2*1024*1024}}).fields([{name:'video',maxCount:1},{name:'audio',maxCount:1},{name:'reference',maxCount:1},{name:'cookies',maxCount:1}]);
  router.get('/jobs',(_req,res)=>res.json({jobs:[...jobs.values()].sort((a,b)=>b.created-a.created).slice(0,20).map(publicJob)}));
  router.post('/jobs',async(req,res)=>{
    if(uploading||[...jobs.values()].some(job=>activeStates.has(job.status)))return res.status(409).json({error:'已有视频正在处理，请完成或取消当前任务后再试。'});
    const id=randomUUID();uploading=id;req.ktvFolder=join(directory,id);
    try{await mkdir(req.ktvFolder,{recursive:true});}catch{uploading=false;return res.status(500).json({error:'无法创建视频缓存目录，请检查磁盘空间与目录权限。'});}
    // A disconnected multipart request may never call Multer's completion callback.
    const disconnect=()=>{if(uploading===id)uploading=false;void rm(req.ktvFolder,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(()=>{});};
    req.once('aborted',disconnect);
    upload(req,res,async error=>{
      try{
        if(req.aborted)throw new Error('上传已取消。');
        if(error)throw new Error(error.code==='LIMIT_FILE_SIZE'?'单个文件最大支持 2 GB。':'文件上传失败，请检查文件大小和格式。');
        let metadata;try{metadata=JSON.parse(req.body.metadata||'{}');}catch{throw new Error('视频选项格式不正确。');}
        const options=validateKtvOptions(metadata);
        if(options.source==='local'&&!req.files?.video?.[0])throw new Error('请先选择本地视频。');
        if(options.audioMode!=='video'&&!req.files?.audio?.[0])throw new Error('当前歌曲或伴奏音轨不可用，请更换音源或保留视频原声。');
        if(req.files?.audio?.[0]?.size>150*1024*1024||req.files?.reference?.[0]?.size>150*1024*1024)throw new Error('歌曲音频最大支持 150 MB。');
        if(req.files?.cookies?.[0]){if(req.files.cookies[0].size>1024*1024)throw new Error('Cookie 文件最大支持 1 MB。');const text=await readFile(join(req.ktvFolder,'cookies.txt'),'utf8');if(!/^#(?:HttpOnly_|.*(?:Netscape|HTTP Cookie))/im.test(text))throw new Error('请上传 Netscape 格式的 cookies.txt 文件。');}
        const job={id,folder:req.ktvFolder,title:options.title,filename:filename(options.title),created:Date.now(),status:'preparing',phase:'准备视频合成',progress:0,controller:new AbortController()};jobs.set(id,job);await save(job);void render(job,options);res.status(202).json({job:publicJob(job)});
      }catch(error){await rm(req.ktvFolder,{recursive:true,force:true}).catch(()=>{});if(!res.headersSent)res.status(400).json({error:error.message});}
      finally{req.removeListener('aborted',disconnect);if(uploading===id)uploading=false;}
    });
  });
  router.get('/jobs/:id',(req,res)=>{const job=jobs.get(req.params.id);if(!job)return res.status(404).json({error:'找不到此合成任务。'});res.json({job:publicJob(job)});});
  router.post('/jobs/:id/cancel',(req,res)=>{const job=jobs.get(req.params.id);if(!job)return res.status(404).json({error:'找不到此合成任务。'});if(activeStates.has(job.status)){job.controller?.abort();update(job,{status:'cancelled',phase:'已取消',error:'已取消视频合成。'});}res.json({job:publicJob(job)});});
  router.get('/jobs/:id/download',(req,res)=>{const job=jobs.get(req.params.id);if(!job||job.status!=='done')return res.status(404).json({error:'视频尚未完成或不存在。'});res.download(join(job.folder,'result.mp4'),job.filename,{dotfiles:'allow'});});
  return router;
}



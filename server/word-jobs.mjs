import express from 'express';
import multer from 'multer';
import {mkdir,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {validateKtvOptions} from './ktv-subtitles.mjs';
import {ensureVideoTools} from './video-tools.mjs';
import {probeMedia} from './ktv.mjs';
import {synchronizeKtv} from './ktv-timing.mjs';
const active=job=>['preparing','aligning'].includes(job.status);
export async function createWordLyricsRouter(root){
  const router=express.Router(),directory=resolve(root,'.cache/word-lyrics'),jobs=new Map();let uploading=false;
  await mkdir(directory,{recursive:true});
  const publicJob=job=>({id:job.id,songId:job.songId,revision:job.revision,title:job.title,created:job.created,status:job.status,phase:job.phase,progress:job.progress,error:job.error,fallbackLines:job.fallbackLines,uncertainLines:job.uncertainLines,timingSource:job.timingSource});
  const save=job=>{const json=JSON.stringify(publicJob(job));job.saving=(job.saving||Promise.resolve()).catch(()=>{}).then(()=>writeFile(join(job.folder,'job.json'),json));return job.saving;};
  const update=(job,data)=>{Object.assign(job,data);if(Date.now()-(job.lastSave||0)>800||!active(job)){job.lastSave=Date.now();void save(job).catch(()=>{});}};
  const cleanup=async folder=>{for(const name of ['audio.upload','alignment.wav','alignment-request.json'])await rm(join(folder,name),{force:true}).catch(()=>{});};
  for(const name of await readdir(directory)){
    if(!/^[\da-f-]{36}$/.test(name))continue;
    try{const data=JSON.parse(await readFile(join(directory,name,'job.json'),'utf8')),job={...data,folder:join(directory,name)};
      if(active(job)){job.status='error';job.phase='生成已中断';job.error='服务已重启，请重新生成。';}
      jobs.set(name,job);await cleanup(job.folder);await save(job);
    }catch{/* incomplete upload */}
  }
  async function generate(job,options){
    const signal=job.controller.signal;
    try{
      const tools=await ensureVideoTools();if(signal.aborted)throw new Error('已取消');
      const media=await probeMedia(join(job.folder,'audio.upload'),tools,signal);if(!media.audio)throw new Error('所选歌曲没有可用音轨。');
      const result=await synchronizeKtv(options,{root,folder:job.folder,tools,duration:media.duration,signal,onProgress:(phase,progress)=>update(job,{status:'aligning',phase,progress})});
      if(signal.aborted)throw new Error('已取消');
      const lines=result.options.lines.map((line,index)=>({index,time:line.time,text:line.text,words:line.words}));
      await writeFile(join(job.folder,'result.json'),JSON.stringify({lines}));
      update(job,{status:'done',phase:'逐字歌词已生成',progress:1,timingSource:result.timingSource,fallbackLines:result.fallbackLines,uncertainLines:result.uncertainLines});await save(job);
    }catch(error){update(job,{status:signal.aborted?'cancelled':'error',phase:signal.aborted?'已取消':'生成未完成',error:signal.aborted?'已取消生成。':error.message});await save(job);}
    finally{await cleanup(job.folder);}
  }
  const storage=multer.diskStorage({destination:(req,_file,done)=>done(null,req.wordFolder),filename:(_req,_file,done)=>done(null,'audio.upload')});
  const upload=multer({storage,limits:{fileSize:150*1024*1024,files:1,fields:1,fieldSize:2*1024*1024}}).single('audio');
  router.get('/jobs',(req,res)=>res.json({jobs:[...jobs.values()].filter(job=>!req.query.songId||job.songId===req.query.songId).sort((a,b)=>b.created-a.created).slice(0,20).map(publicJob)}));
  router.post('/jobs',async(req,res)=>{
    if(uploading||[...jobs.values()].some(active))return res.status(409).json({error:'已有逐字歌词正在生成，请完成或取消后重试。'});
    const id=randomUUID();uploading=id;req.wordFolder=join(directory,id);
    try{await mkdir(req.wordFolder,{recursive:true});}catch{uploading=false;return res.status(500).json({error:'无法创建歌词生成目录。'});}
    const disconnect=()=>{if(uploading===id)uploading=false;void rm(req.wordFolder,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(()=>{});};req.once('aborted',disconnect);
    upload(req,res,async error=>{
      try{
        if(req.aborted)throw new Error('上传已取消。');if(error||!req.file)throw new Error('请上传有效歌曲音频，最大 150 MB。');
        let data;try{data=JSON.parse(req.body.metadata||'{}');}catch{throw new Error('歌词参数无效。');}
        if(typeof data.songId!=='string'||!data.songId||data.songId.length>100||! /^[\da-f]{64}$/.test(data.revision||''))throw new Error('歌曲信息无效。');
        const options=validateKtvOptions({...data,source:'local',audioMode:'song',syncMode:'word'});
        const job={id,songId:data.songId,revision:data.revision,title:options.title,created:Date.now(),status:'preparing',phase:'准备逐字歌词',progress:0,folder:req.wordFolder,controller:new AbortController()};
        jobs.set(id,job);await save(job);void generate(job,options);res.status(202).json({job:publicJob(job)});
      }catch(error){await rm(req.wordFolder,{recursive:true,force:true}).catch(()=>{});if(!res.headersSent)res.status(400).json({error:error.message});}
      finally{req.removeListener('aborted',disconnect);if(uploading===id)uploading=false;}
    });
  });
  router.get('/jobs/:id',async(req,res)=>{const job=jobs.get(req.params.id);if(!job)return res.status(404).json({error:'找不到此生成任务。'});
    try{const result=job.status==='done'?JSON.parse(await readFile(join(job.folder,'result.json'),'utf8')):{};res.json({job:{...publicJob(job),...result}});}catch{res.status(500).json({error:'无法读取生成结果。'});}
  });
  router.post('/jobs/:id/cancel',(req,res)=>{const job=jobs.get(req.params.id);if(!job)return res.status(404).json({error:'找不到此生成任务。'});if(active(job)){job.controller?.abort();update(job,{status:'cancelled',phase:'已取消',error:'已取消生成。'});}res.json({job:publicJob(job)});});
  return router;
}

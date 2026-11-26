import { useEffect, useRef, useState } from 'react';
import { Clapperboard, Upload, Link2, LoaderCircle, Download, Check, X, Film, FileKey, Music2, ChevronRight } from 'lucide-react';
import { rubyForLine } from './pronunciation';
import type { Song, Settings } from './types';
import {wordTimingCoverage} from './word-timing.mjs';
type Job={id:string;title:string;status:'preparing'|'downloading'|'aligning'|'rendering'|'done'|'error'|'cancelled';progress:number;phase:string;error?:string;created:number;filename:string;duration?:number;width?:number;height?:number;timingSource?:string;uncertainLines?:number[];fallbackLines?:number[];downloadUrl?:string};
const active=(job:Job|null)=>!!job&&['preparing','downloading','aligning','rendering'].includes(job.status);
const time=(n:number)=>`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`;
async function json(response:Response){const data=await response.json();if(!response.ok)throw new Error(data.error||'请求失败，请重试。');return data;}
export default function KtvPanel({song,duration,settings,onBusyChange}:{song:Song;duration:number;settings:Settings;onBusyChange:(busy:boolean)=>void}){
  const [source,setSource]=useState<'local'|'bilibili'>('bilibili'),[url,setUrl]=useState(''),[file,setFile]=useState<File|null>(null),[cookies,setCookies]=useState<File|null>(null);
  const [audioMode,setAudioMode]=useState('video'),[resolution,setResolution]=useState(720),[videoStart,setVideoStart]=useState(0),[delay,setDelay]=useState(0),[fontSize,setFontSize]=useState(56),[color,setColor]=useState('#25D5DA');
  const [showKana,setShowKana]=useState(settings.ruby),[showTranslation,setShowTranslation]=useState(false);
  const [showEnglish,setShowEnglish]=useState(settings.englishRuby),[countIn,setCountIn]=useState(true),[countInInterval,setCountInInterval]=useState(.5);
  const [syncMode,setSyncMode]=useState<'word'|'line'>('line');
  const [uploading,setUploading]=useState(false),[uploadProgress,setUploadProgress]=useState(0),[error,setError]=useState(''),[job,setJob]=useState<Job|null>(null),[history,setHistory]=useState<Job[]>([]),[preview,setPreview]=useState('');
  const [videoDuration,setVideoDuration]=useState(0);
  const outputDuration=audioMode==='video'?(source==='local'&&videoDuration?Math.max(0,videoDuration-videoStart):song.duration||duration):Math.min(duration,source==='local'&&videoDuration?Math.max(0,videoDuration-videoStart):Infinity);
  const wordCoverage=wordTimingCoverage(song.lines,{duration:outputDuration,lyricBase:audioMode==='video'?videoStart:song.audioStart||0,subtitleDelay:delay-settings.offset});
  useEffect(()=>{if(!wordCoverage.ready)setSyncMode('line');},[wordCoverage.complete]);
  const xhr=useRef<XMLHttpRequest|null>(null),mounted=useRef(true);
  const processing=active(job),disabled=uploading||processing;
  const hasJapanese=song.lines.some(l=>/[\u3040-\u30ff]/.test(l.text));
  useEffect(()=>{mounted.current=true;fetch('/api/ktv/jobs').then(json).then(data=>{if(!mounted.current)return;setHistory(data.jobs);let previous:string|null=null;try{previous=localStorage.getItem('qingchang-ktv-job');}catch{/* optional */}setJob(data.jobs.find((j:Job)=>active(j))||data.jobs.find((j:Job)=>j.id===previous)||null);}).catch(()=>{});return()=>{mounted.current=false;};},[]);
  useEffect(()=>{onBusyChange(uploading);return()=>onBusyChange(false);},[uploading,onBusyChange]);
  useEffect(()=>{if(!file){setPreview('');setVideoDuration(0);return;}const path=URL.createObjectURL(file);setPreview(path);return()=>URL.revokeObjectURL(path);},[file]);
  useEffect(()=>{
    if(!job||!active(job))return;let disposed=false,requesting=false;
    const poll=async()=>{if(requesting)return;requesting=true;try{const data=await fetch(`/api/ktv/jobs/${job.id}`).then(json);if(!disposed){setJob(data.job);if(!active(data.job))setHistory(previous=>[data.job,...previous.filter(j=>j.id!==data.job.id)]);}}catch(e){if(!disposed)setError(e instanceof Error?e.message:'无法查询进度。');}finally{requesting=false;}};
    const timer=setInterval(()=>void poll(),1000);return()=>{disposed=true;clearInterval(timer);};
  },[job?.id,job?.status]);
  async function start(){
    setError('');if(!song.lines.length){setError('请先为当前歌曲导入时间轴歌词。');return;}
    if(countIn&&(!Number.isFinite(countInInterval)||countInInterval<.2||countInInterval>2)){setError('三点变色间隔应在 0.2–2 秒之间。');return;}
    if(syncMode==='word'&&!wordCoverage.ready){setError('请先在歌曲页面生成或补齐逐字歌词。');return;}
    if(source==='local'&&!file){setError('请先选择本地视频。');return;}if(source==='bilibili'&&!url.trim()){setError('请输入 Bilibili 视频链接。');return;}
    const audio=audioMode==='song'?song.audio:audioMode==='accompaniment'?song.accompaniment:undefined;
    if(audioMode!=='video'&&!audio){setError('当前歌曲或独立伴奏尚未添加，请换用视频原声。');return;}
    const data=new FormData();
    data.append('metadata',JSON.stringify({title:song.title,neteaseId:song.neteaseId,source,url,audioMode,resolution,videoStart,lyricBase:audioMode==='video'?videoStart:song.audioStart||0,subtitleDelay:delay-settings.offset,fontSize,color,showEnglish,showTranslation,countIn,countInInterval,showKana:showKana&&hasJapanese,syncMode,
      lines:song.lines.map(line=>({time:line.time,end:line.end,text:line.text,translation:line.translation,words:line.words,tokens:rubyForLine(line,song.readingOverrides,song.englishOverrides)}))}));
    if(source==='local'&&file)data.append('video',file);if(audio)data.append('audio',audio,'song-audio');if(source==='bilibili'&&cookies)data.append('cookies',cookies);
    setUploading(true);setUploadProgress(0);
    try{
      const result=await new Promise<{job:Job}>((fulfill,reject)=>{
        const request=new XMLHttpRequest();xhr.current=request;request.open('POST','/api/ktv/jobs');request.responseType='json';
        request.upload.onprogress=event=>{if(mounted.current&&event.lengthComputable)setUploadProgress(event.loaded/event.total);};
        request.onload=()=>request.status>=200&&request.status<300?fulfill(request.response):reject(new Error(request.response?.error||'视频上传失败。'));
        request.onerror=()=>reject(new Error('无法连接本地服务，请确认软件仍在运行。'));request.onabort=()=>reject(new Error('上传已取消。'));request.send(data);
      });
      if(mounted.current){setJob(result.job);setHistory(previous=>[result.job,...previous]);try{localStorage.setItem('qingchang-ktv-job',result.job.id);}catch{/* optional */}}
    }catch(e){if(mounted.current)setError(e instanceof Error?e.message:'无法开始视频合成。');}
    finally{if(mounted.current)setUploading(false);xhr.current=null;}
  }
  async function cancel(){if(uploading){xhr.current?.abort();return;}if(!job)return;try{const data=await fetch(`/api/ktv/jobs/${job.id}/cancel`,{method:'POST'}).then(json);setJob(data.job);}catch(e){setError(e instanceof Error?e.message:'取消失败，请重试。');}}
  const ready=job?.status==='done';
  return <div className="ktv-panel">
    <p className="modal-intro">把「{song.title}」的时间轴歌词合成到视频中，制作自己的跟唱版本。</p>
    <fieldset disabled={disabled} className="ktv-fields">
      <div className="tabs"><button className={source==='bilibili'?'selected':''} onClick={()=>setSource('bilibili')}><Link2 size={16}/>Bilibili 视频</button><button className={source==='local'?'selected':''} onClick={()=>setSource('local')}><Upload size={16}/>本地视频</button></div>
      {source==='bilibili'?<><label className="field-label" htmlFor="bilibili-video-url">视频地址</label><div className="search-field"><Link2 size={18}/><input id="bilibili-video-url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://www.bilibili.com/video/BV…"/></div><details className="ktv-cookies"><summary>可选：需要本人登录权限的视频</summary><p className="help-text">可上传本人账号导出的 Netscape 格式 cookies.txt，仅用于访问 Bilibili，下载后清理。软件不会读取浏览器账号。</p><label className="pill"><FileKey size={15}/>{cookies?.name||'选择 cookies.txt'}<input type="file" hidden accept=".txt" onChange={e=>{const next=e.target.files?.[0];if(next&&next.size>1024*1024){setError('Cookie 文件最大支持 1 MB。');return;}setCookies(next||null);}}/></label>{cookies&&<button className="text-link" onClick={()=>setCookies(null)}>移除</button>}</details></>:<><label className="upload-zone ktv-upload"><Film size={29}/><strong>{file?.name||'选择本地视频'}</strong><span>MP4 / MOV / MKV / WebM 等 · 最大 2 GB</span><input type="file" hidden accept="video/*,.mkv,.flv,.avi" onChange={e=>{const next=e.target.files?.[0];if(next&&next.size>2*1024*1024*1024){setError('视频最大支持 2 GB。');return;}setError('');setFile(next||null);}}/></label>{preview&&<video className="ktv-source-preview" controls preload="metadata" src={preview} onLoadedMetadata={event=>setVideoDuration(event.currentTarget.duration)}/>}</>}
      <div className="ktv-options"><label>输出音轨<select value={audioMode} onChange={e=>setAudioMode(e.target.value)}><option value="video">保留视频原声</option><option value="song" disabled={!song.audio}>使用当前歌曲</option><option value="accompaniment" disabled={!song.accompaniment}>使用独立伴奏</option></select></label><label>视频清晰度<select value={resolution} onChange={e=>setResolution(Number(e.target.value))}><option value={720}>最高 720p · 较快</option><option value={1080}>最高 1080p · 高清</option></select></label></div>
      {audioMode==='song'&&song.preview&&<p className="ktv-notice">当前歌曲为试听音源，导出时长会以实际音频长度为准。添加完整音频可制作完整版本。</p>}
      <div className="ktv-options ktv-sync-options"><label>字幕同步<select value={syncMode} onChange={e=>setSyncMode(e.target.value as 'word'|'line')}><option value="word" disabled={!wordCoverage.ready}>逐字模式</option><option value="line">逐句模式</option></select></label></div>
      {!wordCoverage.ready&&<p className="ktv-notice">请先在歌曲页面生成或补齐逐字歌词，再选择逐字模式。</p>}
      {!!wordCoverage.ready&&!!wordCoverage.missing.length&&<p className="ktv-notice">第 {wordCoverage.missing.map((index:number)=>index+1).join('、')} 句没有逐字时间，将按逐句方式显示。</p>}
      <div className="ktv-toggle-row"><label><input type="checkbox" checked={showKana} onChange={e=>setShowKana(e.target.checked)} disabled={!hasJapanese}/>汉字上方显示假名</label><label><input type="checkbox" checked={showEnglish} onChange={e=>setShowEnglish(e.target.checked)}/>片假名上方显示英文</label><label><input type="checkbox" checked={showTranslation} onChange={e=>setShowTranslation(e.target.checked)}/>视频顶部显示译文</label></div>
      <div className="ktv-count-in"><label><input type="checkbox" checked={countIn} onChange={e=>setCountIn(e.target.checked)}/>开头／长间隔三点提示</label><label>变色间隔 <input aria-label="三点变色间隔" type="number" min={.2} max={2} step={.1} value={countInInterval} disabled={!countIn} onChange={e=>setCountInInterval(Number(e.target.value))}/> 秒</label></div>
      <details className="ktv-advanced"><summary>字幕样式与时间对齐</summary><div className="ktv-options"><label>视频起点（秒）<input type="number" min={0} max={7200} step={.1} value={videoStart} onChange={e=>setVideoStart(Number(e.target.value))}/></label><label>额外歌词偏移（秒）<input type="number" min={-300} max={300} step={.1} value={delay} onChange={e=>setDelay(Number(e.target.value))}/></label><label>主歌词字号<input type="number" min={20} max={72} value={fontSize} onChange={e=>setFontSize(Number(e.target.value))}/></label><label>歌词变色<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label></div><p className="help-text">正值让字幕延后，负值提前；已应用练习室的歌词微调。视频起点用于裁去片头，字幕会随音轨时间对齐。假名沿用网页中的读音修正。</p></details>
    </fieldset>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {(uploading||job)&&<section className={`ktv-job ${ready?'ready':''}`} aria-live="polite"><div className="ktv-job-heading"><span className="ktv-job-icon">{ready?<Check size={20}/>:uploading||processing?<LoaderCircle size={20} className="spin"/>:<Clapperboard size={20}/>}</span><div><strong>{uploading?`上传素材 ${Math.round(uploadProgress*100)}%`:job?.phase}</strong><small>{uploading?'请保持窗口开启，完成上传后可在后台合成。':job?.filename}</small></div>{(uploading||processing)&&<button className="icon-button" onClick={()=>void cancel()} title="取消合成"><X size={18}/></button>}</div>{(uploading||processing)&&<><div className="ktv-progress"><span style={{width:`${Math.round((uploading?uploadProgress:job?.progress||0)*100)}%`}}/></div><p className="ktv-progress-note">{uploading?'素材上传到本机服务。':`${Math.round((job?.progress||0)*100)}% · 可关闭此面板，保持启动窗口运行即可。`}</p></>}{job?.error&&!uploading&&<p className="form-error">{job.error}</p>}{ready&&job&&<>{!!job.fallbackLines?.length&&<p className="ktv-notice">第 {job.fallbackLines.join("、")} 句已回退为逐句渐变，其余句子保留逐字同步。</p>}{!!job.uncertainLines?.length&&<p className="ktv-notice">第 {job.uncertainLines.join("、")} 句对齐置信度较低，建议预览确认。</p>}<video className="ktv-result-preview" controls preload="metadata" src={job.downloadUrl}/><div className="ktv-download-row"><span>{job.width} × {job.height} · {time(job.duration||0)} · MP4{job.timingSource&&` · ${job.timingSource}`}</span><a className="pill active" href={job.downloadUrl} download><Download size={16}/>下载 KTV 视频</a></div></>}</section>}
    <div className="ktv-submit"><div><Clapperboard size={17}/><span>按原速导出 MP4，字幕直接写入画面。<small>音轨与视频以较短时长为准。{syncMode==='line'?'按句时间渐变。':'按逐字时间变色。'}</small></span></div><button className="pill active" onClick={()=>void start()} disabled={disabled||!song.lines.length}>{uploading||processing?<LoaderCircle size={16} className="spin"/>:<Clapperboard size={16}/>}合成 KTV 视频</button></div>
    <p className="help-text ktv-footnote">首次使用会自动准备视频组件，需要联网；组件就绪后可离线合成。支持最长 2 小时的素材。请使用有权下载和处理的视频。</p>
    {history.some(j=>j.status==='done'&&j.id!==job?.id)&&<div className="ktv-history"><h3><Music2 size={14}/>最近完成</h3>{history.filter(j=>j.status==='done'&&j.id!==job?.id).slice(0,5).map(j=><button key={j.id} onClick={()=>{setJob(j);setError('');}}><Film size={16}/><span>{j.filename}</span><ChevronRight size={15}/></button>)}</div>}
  </div>;
}

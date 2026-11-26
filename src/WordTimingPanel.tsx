import {useEffect,useRef,useState} from 'react';
import {Sparkles,LoaderCircle,Play,Pause,Save,RotateCcw,X} from 'lucide-react';
import type {Song,Word} from './types';
import {hasWordTiming,isSungLine,wordTimingCoverage} from './word-timing.mjs';
import {wordsForEditor,changeWordTime,validateEditedWords,lyricRevision} from './word-editor.mjs';
export type WordJob={id:string;songId:string;revision:string;status:'preparing'|'aligning'|'done'|'error'|'cancelled';phase:string;progress:number;error?:string;fallbackLines?:number[];uncertainLines?:number[];lines?:{index:number;text:string;time:number;words?:Word[]}[]};
const active=(job:WordJob|null)=>!!job&&['preparing','aligning'].includes(job.status);
const seconds=(value:number)=>Math.max(0,value).toFixed(3);
async function json(response:Response){const data=await response.json();if(!response.ok)throw new Error(data.error||'请求失败。');return data;}
function TimeField({label,value,onCommit,disabled}:{label:string;value:number;onCommit:(value:number)=>void;disabled:boolean}){
  const [text,setText]=useState(seconds(value));useEffect(()=>setText(seconds(value)),[value]);
  return <label>{label}<input type="number" step="0.01" min="0" value={text} disabled={disabled} onChange={event=>setText(event.target.value)} onBlur={()=>{const next=Number(text);if(text&&Number.isFinite(next)&&Math.abs(next-value)>1e-9)onCommit(next);else setText(seconds(value));}} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}/></label>;
}
export default function WordTimingPanel({song,duration,offset,time,playing,currentIndex,getTime,onSeek,onPlay,onPause,onSaveLine,onGenerated,onBusyChange}:{song:Song;duration:number;offset:number;time:number;playing:boolean;currentIndex:number;getTime:()=>number;onSeek:(time:number)=>void;onPlay:()=>void;onPause:()=>void;onSaveLine:(index:number,words:Word[])=>Promise<void>;onGenerated:(job:WordJob)=>Promise<void>;onBusyChange:(busy:boolean)=>void}){
  const indices=song.lines.map((line,index)=>({line,index})).filter(({line})=>isSungLine(line)).map(({index})=>index);
  const [lineIndex,setLineIndex]=useState(()=>indices.includes(currentIndex)?currentIndex:indices[0]??0),[selected,setSelected]=useState(0);
  const line=song.lines[lineIndex];
  const [draft,setDraft]=useState<Word[]>(()=>line?wordsForEditor(line):[]),[dirty,setDirty]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [job,setJob]=useState<WordJob|null>(null),[uploading,setUploading]=useState(false),[saving,setSaving]=useState(false),[language,setLanguage]=useState('auto');
  const attempted=useRef(new Set<string>()),latest=useRef(onGenerated);latest.current=onGenerated;
  const timeline=useRef<HTMLDivElement>(null),drag=useRef<{id:number;index:number;x:number;start:number}|null>(null),xhr=useRef<XMLHttpRequest|null>(null);
  const processing=active(job),disabled=uploading||processing||saving;
  const coverage=wordTimingCoverage(song.lines,{duration,lyricBase:song.audioStart||0,subtitleDelay:-offset});
  useEffect(()=>{if(line){const next=wordsForEditor(line);setDraft(next);setSelected(previous=>Math.min(previous,Math.max(0,next.length-1)));setDirty(false);}},[line]);
  useEffect(()=>setSelected(0),[lineIndex]);
  useEffect(()=>{onBusyChange(uploading||saving);return()=>onBusyChange(false);},[uploading,saving,onBusyChange]);
  useEffect(()=>{let disposed=false;fetch('/api/word-lyrics/jobs?songId='+encodeURIComponent(song.id)).then(json).then(data=>{if(!disposed)setJob(data.jobs[0]||null);}).catch(()=>{});return()=>{disposed=true;};},[song.id]);
  useEffect(()=>{
    if(!job||(!active(job)&&!(job.status==='done'&&!job.lines)))return;
    let disposed=false,requesting=false;
    const poll=async()=>{if(requesting)return;requesting=true;try{const data=await fetch('/api/word-lyrics/jobs/'+job.id).then(json);if(!disposed)setJob(data.job);}catch(error){if(!disposed)setError(error instanceof Error?error.message:'无法查询生成进度。');}finally{requesting=false;}};
    void poll();const timer=setInterval(()=>void poll(),1000);return()=>{disposed=true;clearInterval(timer);};
  },[job?.id,job?.status]);
  useEffect(()=>{
    if(job?.status!=='done'||!job.lines||attempted.current.has(job.id))return;
    attempted.current.add(job.id);
    try{if(localStorage.getItem('qingchang-word-applied-'+job.id))return;}catch{/* optional */}
    setSaving(true);latest.current(job).then(()=>{try{localStorage.setItem('qingchang-word-applied-'+job.id,'1');}catch{/* optional */}setMessage('生成结果已保存到当前歌曲。');}).catch(error=>setError(error instanceof Error?error.message:'保存生成结果失败。')).finally(()=>setSaving(false));
  },[job]);
  async function generate(){
    if(!song.audio)return;setError('');setMessage('');setUploading(true);
    try{
      const revision=await lyricRevision(song,offset),body=new FormData();
      body.append('metadata',JSON.stringify({songId:song.id,revision,title:song.title,neteaseId:song.neteaseId,language,lyricBase:song.audioStart||0,subtitleDelay:-offset,lines:song.lines}));body.append('audio',song.audio,'song-audio');
      const data=await new Promise<{job:WordJob}>((fulfill,reject)=>{const request=new XMLHttpRequest();xhr.current=request;request.open('POST','/api/word-lyrics/jobs');request.responseType='json';request.onload=()=>request.status>=200&&request.status<300?fulfill(request.response):reject(new Error(request.response?.error||'上传歌曲失败。'));request.onerror=()=>reject(new Error('无法连接本地服务。'));request.onabort=()=>reject(new Error('上传已取消。'));request.send(body);});
      setJob(data.job);
    }catch(error){setError(error instanceof Error?error.message:'无法生成逐字歌词。');}finally{setUploading(false);xhr.current=null;}
  }
  async function cancel(){if(uploading){xhr.current?.abort();return;}if(job)try{setJob((await fetch('/api/word-lyrics/jobs/'+job.id+'/cancel',{method:'POST'}).then(json)).job);}catch(error){setError(error instanceof Error?error.message:'取消失败。');}}
  if(!line)return <p className="modal-intro">请先为歌曲导入时间轴歌词。</p>;
  const start=line.time,end=Math.max(line.end,line.words?.reduce((value,word)=>Math.max(value,word.time+word.duration),line.end)||line.end),viewStart=Math.max(0,start-.5),viewEnd=Math.max(viewStart+1,end+.5),span=viewEnd-viewStart;
  const selectedWord=draft[selected],lyricTime=time+offset+(song.audioStart||0),maxTime=Math.min(86400,Math.max(end,song.duration+(song.audioStart||0),duration+offset+(song.audioStart||0)));
  const rangeMax=Math.min(maxTime,Math.max(viewEnd,selectedWord?selectedWord.time+selectedWord.duration:0));
  const previous=draft.slice(0,selected).findLast(word=>word.text.trim()),next=draft.slice(selected+1).find(word=>word.text.trim());
  const startMin=Math.max(start,previous?.time??start),pointMax=next?.time??maxTime;
  const currentStartValid=lyricTime>=startMin&&lyricTime<=pointMax,currentEndValid=!!selectedWord&&lyricTime>=selectedWord.time&&lyricTime<=pointMax;
  const percent=(value:number)=>Math.max(0,Math.min(100,(value-viewStart)/span*100));
  const edit=(value:number,kind:'start'|'end'|'move',index=selected)=>{setDraft(previous=>changeWordTime(previous,index,value,kind,{min:start,max:maxTime}));setDirty(true);setMessage('');};
  const save=async()=>{setError('');setSaving(true);try{await onSaveLine(lineIndex,validateEditedWords(line,draft));setDirty(false);setMessage('本句逐字时间已保存。');}catch(error){setError(error instanceof Error?error.message:'保存失败。');}finally{setSaving(false);}};
  return <div className="word-timing-panel">
    <div className="word-generation"><div><strong>当前音源：{coverage.ready} / {coverage.total} 句已有逐字时间</strong><small>{coverage.complete?'逐字歌词已就绪，可以编辑并用于 KTV 导出。':'缺少的句子可生成，也可以逐句手动标注。'}</small></div>{!coverage.complete&&<button className="pill active" disabled={disabled||!song.audio||!coverage.total} onClick={()=>void generate()}>{disabled?<LoaderCircle size={15} className="spin"/>:<Sparkles size={15}/>}生成逐字歌词</button>}</div>
    {!coverage.complete&&<label className="word-language">生成语言<select value={language} disabled={disabled} onChange={event=>setLanguage(event.target.value)}><option value="auto">自动判断</option><option value="ja">日语</option><option value="zh">中文</option><option value="en">英语</option><option value="ko">韩语</option></select></label>}
    {(uploading||job)&&<div className="word-job"><strong>{uploading?'上传歌曲到本机…':job?.phase}</strong>{(uploading||processing)&&<button className="icon-button" aria-label="取消生成" onClick={()=>void cancel()}><X size={16}/></button>}{processing&&<progress max={1} value={job?.progress||0}/>}<small>{job?.error||(!processing&&job?.fallbackLines?.length?`第 ${job.fallbackLines.join('、')} 句未生成逐字时间，可在下方手动补齐。`:job?.uncertainLines?.length?`第 ${job.uncertainLines.join('、')} 句建议校准逐字时间。`:'')}</small></div>}
    {!song.audio&&<p className="ktv-notice">请先添加歌曲音频，再生成逐字歌词。</p>}
    <label className="word-line-picker">选择歌词<select value={lineIndex} disabled={disabled} onChange={event=>{setLineIndex(Number(event.target.value));setError('');setMessage('');}}>{indices.map(index=><option key={index} value={index}>{index+1}. {song.lines[index].text}{hasWordTiming(song.lines[index])?'':' · 待标注'}</option>)}</select></label>
    <div className="word-edit-heading"><h3>{line.text}</h3><span>{hasWordTiming(line)?'已有逐字时间':'待手动标注'}{dirty?' · 未保存':''}</span></div>
    <div className="word-transport"><button className="pill" onClick={onPlay}>{playing?<Pause size={15}/>:<Play size={15}/>} {playing?'暂停':'播放'}</button><button className="pill" onClick={()=>onSeek(start)}>回到本句</button><span>歌词时间 {seconds(lyricTime)} 秒</span></div>
    <label className="word-seek-label">播放位置<input aria-label="逐字编辑播放位置" type="range" step="0.01" min={viewStart} max={viewEnd} value={Math.max(viewStart,Math.min(viewEnd,lyricTime))} onChange={event=>onSeek(Number(event.target.value))}/></label>
    <div className="word-axis-labels"><span>{seconds(viewStart)} s</span><span>{seconds(viewEnd)} s</span></div>
    <div className="word-time-track" ref={timeline}>
      {lyricTime>=viewStart&&lyricTime<=viewEnd&&<span className="word-playhead" style={{left:`${percent(lyricTime)}%`}}/>}
      {draft.map((word,index)=>word.text.trim()&&<button key={index} disabled={disabled} aria-label={`拖动第 ${index+1} 字 ${word.text}`} aria-pressed={selected===index} className={`word-time-block ${selected===index?'selected':''}`} style={{left:`${percent(word.time)}%`,width:`${Math.max(.5,percent(word.time+word.duration)-percent(word.time))}%`}} onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();setSelected(index);onPause();drag.current={id:event.pointerId,index,x:event.clientX,start:word.time};event.currentTarget.setPointerCapture(event.pointerId);}} onPointerMove={event=>{const moving=drag.current;if(!moving||moving.id!==event.pointerId||!timeline.current)return;edit(moving.start+(event.clientX-moving.x)/timeline.current.getBoundingClientRect().width*span,'move',moving.index);}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}} onKeyDown={event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();setSelected(index);edit(word.time+(event.key==='ArrowRight'?1:-1)*(event.shiftKey?.1:.01),'move',index);}}}>{word.text}</button>)}
    </div>
    <div className="word-chip-list">{draft.map((word,index)=>word.text.trim()&&<button key={index} disabled={disabled} aria-label={`选择第 ${index+1} 字 ${word.text}`} aria-pressed={selected===index} className={selected===index?'selected':''} onClick={()=>setSelected(index)}>{word.text}</button>)}</div>
    {selectedWord&&<fieldset disabled={disabled} className="word-point-editor"><legend>「{selectedWord.text}」的时间</legend><div><TimeField label="开始（秒）" value={selectedWord.time} disabled={disabled} onCommit={value=>edit(value,'start')}/><button className="pill" disabled={!currentStartValid} title={currentStartValid?undefined:'请先播放到此字的可调范围内'} onClick={()=>edit(getTime(),'start')}>开始设为当前播放位置</button></div><input aria-label="所选字开始时间" type="range" min={start} max={rangeMax} step="0.01" value={selectedWord.time} onChange={event=>edit(Number(event.target.value),'start')}/><div><TimeField label="结束（秒）" value={selectedWord.time+selectedWord.duration} disabled={disabled} onCommit={value=>edit(value,'end')}/><button className="pill" disabled={!currentEndValid} title={currentEndValid?undefined:'请先播放到此字的可调范围内'} onClick={()=>edit(getTime(),'end')}>结束设为当前播放位置</button></div><input aria-label="所选字结束时间" type="range" min={start} max={rangeMax} step="0.01" value={selectedWord.time+selectedWord.duration} onChange={event=>edit(Number(event.target.value),'end')}/></fieldset>}
    {error&&<p className="form-error" role="alert">{error}</p>}{message&&<p className="word-save-message" role="status">{message}</p>}
    <div className="word-editor-actions"><button className="pill" disabled={disabled} onClick={()=>{setDraft(wordsForEditor(line));setDirty(false);setError('');}}><RotateCcw size={15}/>撤销本句修改</button><button className="pill active" disabled={disabled} onClick={()=>void save()}><Save size={15}/>保存本句时间</button></div>
  </div>;
}

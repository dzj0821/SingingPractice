import { useEffect, useState, useRef } from 'react';
import { X, Volume2, LoaderCircle, RotateCcw, Check, Pencil } from 'lucide-react';
import { toHiragana } from 'wanakana';
import type { LyricToken } from './types';
import { readingFor, romanFor } from './pronunciation';
import ReadingCandidates from './ReadingCandidates';
import EnglishAnnotation from './EnglishAnnotation';
type Meaning={translation:string;source:string};
function cached(key:string):Meaning|undefined{try{return JSON.parse(localStorage.getItem('qingchang-word-cache')||'{}')[key];}catch{return undefined;}}
function cache(key:string,value:Meaning){try{const old=JSON.parse(localStorage.getItem('qingchang-word-cache')||'{}');old[key]=value;const entries=Object.entries(old).slice(-400);localStorage.setItem('qingchang-word-cache',JSON.stringify(Object.fromEntries(entries)));}catch{/* optional cache */}}
export default function WordPopup({token,override,englishOverride,onSaveEnglish,language,lineTranslation,anchor,speaking,onSpeak,onSave,onClose}:{token:LyricToken;override?:string;englishOverride?:string;onSaveEnglish:(value:string|undefined)=>Promise<void>;language:string;lineTranslation?:string;anchor:{x:number;y:number};speaking:boolean;onSpeak:()=>void;onSave:(reading:string)=>Promise<void>;onClose:()=>void}){
  const [meaning,setMeaning]=useState<Meaning|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[retry,setRetry]=useState(0);
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState(readingFor(token,override)),[saving,setSaving]=useState(false),[readingError,setReadingError]=useState('');
  const [englishEditing,setEnglishEditing]=useState(false);
  const [viewport,setViewport]=useState({width:window.innerWidth,height:window.innerHeight});
  useEffect(()=>{const resize=()=>setViewport({width:window.innerWidth,height:window.innerHeight});window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
  const popup=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    let cancelled=false;const key=`v2:${language}:${token.text}:${readingFor(token,override)}:${token.base||''}`;setMeaning(null);setError('');
    const saved=cached(key);if(saved&&retry===0){setMeaning(saved);setLoading(false);return;}
    setLoading(true);
    fetch('/api/word',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:token.text,language,reading:readingFor(token,override),base:token.base})}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'词义查询失败。');if(!cancelled){setMeaning(data);cache(key,data);}}).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:'词义查询失败。');}).finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[token.text,token.base,override,language,retry]);
  useEffect(()=>{const listener=(e:PointerEvent)=>{if(!popup.current?.contains(e.target as Node)&&!(e.target as Element).closest('.lyric-word'))onClose();};document.addEventListener('pointerdown',listener);return()=>document.removeEventListener('pointerdown',listener);},[onClose]);
  const width=Math.min(330,viewport.width-32),maxHeight=Math.min(editing||englishEditing?680:420,viewport.height-32),left=Math.max(16,Math.min(anchor.x-width/2,viewport.width-width-16)),top=Math.max(16,Math.min(anchor.y+12,viewport.height-maxHeight-16));
  async function save(value:string){const normalized=toHiragana(value.trim());if(value.trim()&&!/^[\p{Script=Hiragana}\p{Script=Katakana}ー\s・]+$/u.test(normalized)){setReadingError('请填写假名，例如「かた」。');return;}setSaving(true);setReadingError('');try{await onSave(normalized);setEditing(false);}catch{setReadingError('读音保存失败，请重试。');}finally{setSaving(false);}}
  return <div ref={popup} className="word-popup" role="dialog" aria-label={`词语：${token.text}`} style={{left,top,width,maxHeight}}>
    <div className="word-popup-top"><span>{readingFor(token,override)}</span><button className="icon-button" onClick={onClose} aria-label="关闭词语卡片"><X size={17}/></button></div>
    <div className="word-popup-title"><h2>{token.text}</h2><button className="word-speak" onClick={onSpeak}><Volume2 size={16}/>{speaking?'停止':'朗读'}</button></div>
    <div className="word-roman">{romanFor(token,override)}</div>
    <div className="word-meaning" aria-live="polite">{loading?<span className="word-loading"><LoaderCircle size={16} className="spin"/>正在查词…</span>:error?<><p>{error}</p><button className="text-link" onClick={()=>setRetry(n=>n+1)}><RotateCcw size={13}/>重试</button></>:meaning?.translation}</div>
    {lineTranslation&&<div className="word-context"><span>整句参考</span>{lineTranslation}</div>}
    {language==='ja'&&<EnglishAnnotation text={token.text} override={englishOverride} onSave={onSaveEnglish} onExpand={setEnglishEditing}/>}
    {language==='ja'&&<><button className="word-edit-toggle text-link" onClick={()=>{setDraft(readingFor(token,override));setEditing(!editing);setReadingError('');}}><Pencil size={12}/>{override?'已修正读音 · 再次修改':'读音不对？修正假名'}</button>{editing&&<div className="word-reading-editor"><label>假名读音<input value={draft} onChange={e=>setDraft(e.target.value)} aria-label="词语假名读音" placeholder="例如：かた" onKeyDown={e=>{if(e.key==='Enter')void save(draft);}}/></label><ReadingCandidates text={token.text} draft={draft} onChoose={value=>{setDraft(value);setReadingError('');}}/><div className="reading-save-actions"><button className="text-link" disabled={saving} onClick={()=>void save('')}>恢复自动读音</button><button className="pill active" onClick={()=>void save(draft)} disabled={saving}><Check size={13}/>保存读音</button></div>{readingError&&<p className="word-reading-error">{readingError}</p>}</div>}</>}
  </div>;
}

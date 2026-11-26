import {useState} from 'react';
import {Check,Pencil} from 'lucide-react';
import {englishCandidates,englishFor,isKatakanaWord,normalizeEnglish} from './english-ruby.mjs';
export default function EnglishAnnotation({text,override,onSave,onExpand}:{text:string;override?:string;onSave:(value:string|undefined)=>Promise<void>;onExpand:(value:boolean)=>void}){
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState(englishFor(text,override)),[saving,setSaving]=useState(false),[error,setError]=useState('');
  if(!isKatakanaWord(text))return null;
  const candidates=englishCandidates(text),current=englishFor(text,override);
  function expand(value:boolean){setEditing(value);onExpand(value);}
  async function save(value:string|undefined){
    const normalized=value===undefined?undefined:normalizeEnglish(value);
    if(normalized===null){setError('请填写英文，最多 80 个字符。');return;}
    setSaving(true);setError('');
    try{await onSave(normalized);expand(false);}catch{setError('英文标注保存失败，请重试。');}finally{setSaving(false);}
  }
  return <section className="english-annotation" aria-label="片假名英文标注"><button className="text-link word-edit-toggle" onClick={()=>{setDraft(current);setError('');expand(!editing);}}><Pencil size={12}/>英文标注{current?`：${current}`:override===''?'：已隐藏':'：添加'}</button>
    {editing&&<div className="word-reading-editor"><label>英文原词<input aria-label="片假名英文原词" value={draft} maxLength={80} onChange={e=>setDraft(e.target.value)} placeholder="例如：memory" onKeyDown={e=>{if(e.key==='Enter')void save(draft);}}/></label>
      {!!candidates.length&&<div className="english-candidates">{candidates.slice(0,6).map(value=><button type="button" className="reading-choice" key={value} onClick={()=>setDraft(value)}>{value}</button>)}</div>}
      <div className="reading-save-actions"><button className="text-link" disabled={saving} onClick={()=>void save(undefined)}>恢复自动</button><button className="text-link" disabled={saving} onClick={()=>void save('')}>不显示</button><button className="pill active" disabled={saving} onClick={()=>void save(draft)}><Check size={13}/>保存英文</button></div>
      {error&&<p className="word-reading-error" role="alert">{error}</p>}
    </div>}
  </section>;
}

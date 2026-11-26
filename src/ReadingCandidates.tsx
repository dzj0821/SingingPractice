import { useEffect,useState } from 'react';
import { applyCharacterReading } from './ruby.mjs';
type Character={character:string;on:string[];kun:string[];names:string[];found:boolean};
type Readings={characters:Character[];date:string};
export default function ReadingCandidates({text,draft,onChoose}:{text:string;draft:string;onChoose:(reading:string)=>void}){
  const [data,setData]=useState<Readings|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setData(null);setError('');
    fetch('/api/readings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text}),signal:controller.signal}).then(async response=>{const value=await response.json();if(!response.ok)throw new Error(value.error||'读音查询失败。');if(!controller.signal.aborted)setData(value);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return()=>controller.abort();
  },[text,retry]);
  function choices(character:Character,key:'on'|'kun'|'names',label:string){
    if(!character[key].length)return null;
    return <div className="reading-group"><span>{label}</span><div>{character[key].map(value=>{
      const replacement=applyCharacterReading(text,draft,character.character,value);
      return replacement!==null?<button key={value} type="button" className="reading-choice" onClick={()=>onChoose(replacement)} title={`填入「${replacement}」，确认后保存`} aria-label={`${character.character}的${label} ${value}`}>{value}</button>:<span key={value} className="reading-choice reading-reference" title="此词包含连读或熟字读法，请参照后手动修改整词假名">{value}</span>;
    })}</div></div>;
  }
  return <section className="reading-candidates" aria-label="汉字读音候选"><h3>词典收录读音</h3>
    {!data&&!error&&<p role="status">正在读取本地字典…</p>}
    {error&&<p role="alert">{error}<button className="text-link" onClick={()=>setRetry(n=>n+1)}>重试</button></p>}
    {data&&!data.characters.length&&<p>此词没有汉字，可直接填写整词假名。</p>}
    {data?.characters.map(character=><div className="reading-character" key={character.character}><strong>{character.character}</strong>{character.found?<>{choices(character,'on','音读')}{choices(character,'kun','训读')}{character.names.length>0&&<details><summary>人名读音（{character.names.length}）</summary>{choices(character,'names','名乘')}</details>}{![...character.on,...character.kun,...character.names].length&&<p>字典没有收录日语读音。</p>}</>:<p>字典暂未收录此字，可手动填写。</p>}</div>)}
    {data&&<><small className="reading-dictionary-source"><a href="https://www.edrdg.org/wiki/KANJIDIC_Project.html" target="_blank" rel="noreferrer">KANJIDIC2 · © EDRDG / J. Breen</a> · <a href="https://www.edrdg.org/edrdg/licence.html" target="_blank" rel="noreferrer">CC BY-SA 4.0</a><br/>字典日期 {data.date}</small></>}
  </section>;
}

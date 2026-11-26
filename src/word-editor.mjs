import {glyphs,mapWordTimes,hasWordTiming} from './word-timing.mjs';
export function wordsForEditor(line){
  const existing=mapWordTimes(line.text,line.words);if(existing)return existing;
  const chars=glyphs(line.text),count=chars.filter(char=>char.trim()).length||1;let position=0;
  return chars.map(text=>{const time=line.time+(line.end-line.time)*position/count,duration=text.trim()?(line.end-line.time)/count:0;if(text.trim())position++;return {text,time,duration};});
}
export function changeWordTime(words,index,value,kind,{min=0,max=86400}={}){
  if(!Number.isFinite(value)||!words[index])return words;
  const copy=words.map(word=>({...word})),word=copy[index];
  const lower=Math.max(min,copy.slice(0,index).findLast(word=>word.text.trim())?.time??min),upper=Math.max(lower,Math.min(max,copy.slice(index+1).find(word=>word.text.trim())?.time??max));
  const clamp=(n,a,b)=>Math.round(Math.max(a,Math.min(b,n))*1000)/1000;
  if(kind==='end')word.duration=Math.max(0,clamp(value,word.time,Math.max(word.time,upper))-word.time);
  else if(kind==='move'){word.time=clamp(value,lower,upper);word.duration=Math.max(0,Math.min(word.duration,upper-word.time));}
  else{const end=word.time+word.duration;word.time=clamp(value,lower,upper);word.duration=Math.max(0,Math.min(upper,Math.max(word.time,end))-word.time);}
  for(let position=0;position<copy.length;position++)if(!copy[position].text.trim()){
    const next=copy.slice(position+1).find(item=>item.text.trim()),previous=copy.slice(0,position).findLast(item=>item.text.trim());
    copy[position]={...copy[position],time:next?.time??(previous?previous.time+previous.duration:min),duration:0};
  }
  return copy;
}
export function validateEditedWords(line,words){
  if(!Array.isArray(words)||words.some(word=>!Number.isFinite(word.time)||!Number.isFinite(word.duration)||word.time<0||word.time>86400||word.duration<0||word.duration>3600))throw new Error('逐字时间超出有效范围。');
  const mapped=mapWordTimes(line.text,words);if(!mapped||!hasWordTiming({...line,words:mapped}))throw new Error('请为本句文字设置有效且按顺序排列的起止时间。');
  return mapped;
}
export async function lyricRevision(song,offset=0){
  const audioHash=song.audio?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await song.audio.arrayBuffer()))):null;
  const content=JSON.stringify({id:song.id,audioHash,audioStart:song.audioStart||0,offset,lines:song.lines.map(line=>({time:line.time,end:line.end,text:line.text,words:line.words}))});
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content));return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}

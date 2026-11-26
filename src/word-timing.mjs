const segmenter=new Intl.Segmenter('ja',{granularity:'grapheme'});
export const glyphs=text=>Array.from(segmenter.segment(String(text||'').normalize('NFKC')),part=>part.segment);
const key=text=>String(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu,'');
const width=char=>/^\s+$/u.test(char)?.4:/^[\x20-\x7e]$/.test(char)?.62:1;
export function isSungLine(line){return /[\p{L}\p{N}]/u.test(line.text)&&!/^\s*(?:作[词詞曲]|编曲|編曲|演唱|制作|製作|混音|录音|和声|发行|詞|词|曲|歌|唄|Lyrics|Composer|Arranger|Producer)\s*[:：]/i.test(line.text);}
/** Return faithful per-glyph timing, tolerating layout whitespace and punctuation. */
export function mapWordTimes(text,words){
  if(!Array.isArray(words)||!words.length)return null;
  const source=[];let previous=-Infinity;
  for(const word of words){
    if(!word||typeof word.text!=='string'||!Number.isFinite(word.time)||!Number.isFinite(word.duration)||word.duration<0||word.time<previous-.001)return null;
    previous=word.time;
    const chars=glyphs(word.text),length=chars.reduce((sum,char)=>sum+width(char),0);let done=0;
    for(const char of chars){const start=word.time+(length?word.duration*done/length:0);done+=width(char);if(key(char))source.push({key:key(char),time:start,duration:word.duration*width(char)/(length||1)});}
  }
  const target=glyphs(text);
  if(target.map(key).join('')!==source.map(item=>item.key).join(''))return null;
  let index=0;const result=[];
  for(const char of target){
    if(key(char)){const item=source[index++];if(!item||key(char)!==item.key)return null;result.push({text:char,time:item.time,duration:item.duration});}
    else result.push({text:char,time:source[index]?.time??(source.at(-1)?source.at(-1).time+source.at(-1).duration:0),duration:0});
  }
  return result;
}
export function hasWordTiming(line){const words=mapWordTimes(line.text,line.words);return !!words&&words.some(word=>key(word.text)&&word.duration>0);}
export function wordTimingCoverage(lines,{duration=Infinity,lyricBase=0,subtitleDelay=0}={}){
  const shift=subtitleDelay-lyricBase;
  const required=lines.map((line,index)=>({line,index})).filter(({line})=>isSungLine(line)&&line.end+shift>0&&line.time+shift<duration);
  const missing=required.filter(({line})=>!hasWordTiming(line)||line.words.some(word=>word.time<0)).map(({index})=>index);
  return {total:required.length,ready:required.length-missing.length,missing,complete:required.length>0&&!missing.length};
}
export function mergeWordLyrics(lines,candidates){
  const used=new Set();return lines.map(line=>{
    if(hasWordTiming(line))return {...line,words:mapWordTimes(line.text,line.words)};
    const found=candidates.map((candidate,index)=>({candidate,index,delta:Math.abs(candidate.time-line.time)})).filter(({candidate,index,delta})=>!used.has(index)&&delta<=3&&key(candidate.text)===key(line.text)).sort((a,b)=>a.delta-b.delta).find(({candidate})=>hasWordTiming(candidate));
    if(!found)return line;const words=mapWordTimes(line.text,found.candidate.words);if(!words)return line;used.add(found.index);
    // Fetching word data must not replace the user's sentence start time.
    return {...line,words};
  });
}

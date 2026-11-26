import {glyphs,hasWordTiming,mapWordTimes} from './word-timing.mjs';

/** Map the saved glyph times onto clickable tokens without changing word boundaries. */
export function prepareLyricSweep(line,tokens){
  if(!hasWordTiming(line))return null;
  const mapped=mapWordTimes(tokens.map(token=>token.text).join(''),line.words);
  if(!mapped)return null;
  let offset=0;
  const result=tokens.map(token=>{
    const chars=glyphs(token.text),words=mapped.slice(offset,offset+chars.length);
    offset+=chars.length;
    return words.length===chars.length&&words.every((word,index)=>word.text===chars[index])?words:null;
  });
  return offset===mapped.length&&result.every(Boolean)?result:null;
}

/** Use the media clock, so pause, seeking, loops and playback speed need no animation reset. */
export function sweepProgress(word,lyricTime){
  if(!word||!Number.isFinite(lyricTime))return 0;
  if(word.duration===0)return lyricTime>=word.time?1:0;
  return Math.max(0,Math.min(1,(lyricTime-word.time)/word.duration));
}

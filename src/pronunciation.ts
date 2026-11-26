import { toHiragana, toRomaji } from 'wanakana';
import type { LyricLine, LyricToken } from './types';
export function wordKey(line:LyricLine,index:number){return `${line.id}:${index}:${line.tokens?.[index]?.text||line.text}`;}
export function tokensFor(line:LyricLine):LyricToken[]{
  if(line.tokens?.length)return line.tokens;
  return Array.from(new Intl.Segmenter('ja',{granularity:'word'}).segment(line.text),entry=>({text:entry.segment,reading:''}));
}
export function readingFor(token:LyricToken,override?:string){return toHiragana(override||token.reading||token.pronunciation||token.text);}
export function romanFor(token:LyricToken,override?:string){return toRomaji(readingFor(token,override));}
export function rubyForLine(line:LyricLine,overrides:Record<string,string>={},englishOverrides:Record<string,string>={}){
  return tokensFor(line).map((token,index)=>({text:token.text,reading:/[\p{Script=Han}々]/u.test(token.text)&&(token.reading||overrides[wordKey(line,index)])?readingFor(token,overrides[wordKey(line,index)]):'',...(englishOverrides[wordKey(line,index)]!==undefined?{english:englishOverrides[wordKey(line,index)]}:{})}));
}
export function romanForLine(line:LyricLine,overrides:Record<string,string>={}){
  const tokens=tokensFor(line);
  return tokens.some((_,i)=>overrides[wordKey(line,i)])?tokens.map((token,i)=>romanFor(token,overrides[wordKey(line,i)])).join(' '):line.roman;
}
export function speechFor(line:LyricLine,overrides:Record<string,string>={}){
  return tokensFor(line).map((token,i)=>{
    const override=overrides[wordKey(line,i)];
    // Preserve grammatical particle pronunciations from the tokenizer.
    return readingFor(token,override);
  }).join('');
}

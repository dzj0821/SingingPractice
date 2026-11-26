import dictionary from './data/katakana-english.json' with {type:'json'};
import {rubyParts} from './ruby.mjs';
const entries=/** @type {Record<string,string[]>} */(dictionary.entries);
export const isKatakanaWord=text=>/^[ァ-ヺー・]+$/u.test(String(text||'').normalize('NFKC'))&&/[ァ-ヺ]/u.test(String(text||'').normalize('NFKC'));
export function englishCandidates(text){return isKatakanaWord(text)?entries[String(text).normalize('NFKC')]||[]:[];}
export function normalizeEnglish(value){
  const text=String(value??'').normalize('NFKC').trim().replace(/[’‘]/g,"'").replace(/\s+/g,' ');
  return text.length<=80&&(!text||(/[\p{Script=Latin}]/u.test(text)&&/^[\p{Script=Latin}\p{M}\p{N} '&+.,!?()/:-]+$/u.test(text)))?text:null;
}
export function englishFor(text,override){return typeof override==='string'?normalizeEnglish(override)||'':englishCandidates(text)[0]||'';}
/** Shared display annotations. English never changes Japanese TTS or romanization.
 * @param {string} text
 * @param {string} [reading]
 * @param {{showKana?:boolean,showEnglish?:boolean,englishOverride?:string}} [options]
 */
export function displayRubyParts(text,reading='',{showKana=true,showEnglish=true,englishOverride=undefined}={}){
  return rubyParts(text,showKana?reading:'').flatMap(part=>{
    if(part.reading||!showEnglish)return [part];
    if(isKatakanaWord(part.text))return [{text:part.text,reading:englishFor(part.text,englishOverride)}];
    // Keep mixed-script bases and okurigana exactly where the kanji ruby put them.
    return part.text.split(/([ァ-ヺー・]+)/u).filter(Boolean).map(text=>({text,reading:isKatakanaWord(text)?englishFor(text,undefined):''}));
  });
}

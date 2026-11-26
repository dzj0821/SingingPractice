import { toHiragana } from 'wanakana';
const han=/[\p{Script=Han}々〆]/u;
const normalized=text=>String(text||'').normalize('NFKC').replace(/[\r\n]/g,' ');
// Share exactly the same kanji/okurigana alignment between the webpage and ASS.
/** @returns {{text: string, reading: string}[]} */
export function rubyParts(text,reading=''){
  text=normalized(text);reading=toHiragana(normalized(reading));
  if(!han.test(text)||!reading||han.test(reading))return [{text,reading:''}];
  const runs=text.match(/[\p{Script=Han}々〆]+|[^\p{Script=Han}々〆]+/gu)||[];
  const pattern=runs.map(run=>han.test(run)?'(.+?)':toHiragana(run).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('');
  const match=reading.match(new RegExp(`^${pattern}$`,'u'));
  if(!match)return [{text,reading}];
  let index=1;return runs.map(run=>({text:run,reading:han.test(run)?match[index++]:''}));
}
// Apply a character reading only when its correspondence is unambiguous.
// E.g. 認めて + みと.める -> みとめて, keeping the inflected kana intact.
export function applyCharacterReading(text,current,character,candidate){
  const stem=toHiragana(candidate.replaceAll('-','').split('.')[0]);
  if(!stem||!/^\p{Script=Hiragana}[\p{Script=Hiragana}ー]*$/u.test(stem))return null;
  if(normalized(text)===character)return stem;
  const parts=rubyParts(text,current),matches=parts.filter(part=>part.text===character&&part.reading);
  if(matches.length!==1)return null;
  return parts.map(part=>part===matches[0]?stem:part.reading||toHiragana(part.text)).join('');
}

import { readFile } from 'node:fs/promises';
let dictionary;
async function load(){return dictionary??=readFile(new URL('./data/kanji-readings.json',import.meta.url),'utf8').then(JSON.parse).catch(error=>{dictionary=undefined;throw error;});}
export async function kanjiReadings(text){
  if(typeof text!=='string'||!text.trim()||text.length>100)throw new Error('请选择有效词语，最多 100 个字符。');
  const data=await load(),characters=[...new Set(text.normalize('NFKC').match(/\p{Script=Han}/gu)||[])];
  return {source:'KANJIDIC2 / EDRDG',sourceUrl:'https://www.edrdg.org/wiki/KANJIDIC_Project.html',licence:'CC BY-SA 4.0',date:data.dictionaryDate,characters:characters.map(character=>({character,...data.entries[character]||{on:[],kun:[],names:[]},found:!!data.entries[character]}))};
}

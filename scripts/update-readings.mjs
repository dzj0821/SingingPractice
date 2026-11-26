// Retain only Japanese readings from the official KANJIDIC2 distribution.
// The derived dictionary is CC BY-SA 4.0, copyright EDRDG / James William Breen.
import { gunzipSync } from 'node:zlib';
import { mkdir,writeFile,rename } from 'node:fs/promises';
const directory=new URL('../server/data/',import.meta.url);
const source='https://www.edrdg.org/kanjidic/kanjidic2.xml.gz';
const response=await fetch(source,{signal:AbortSignal.timeout(120000)});
if(!response.ok)throw new Error(`字典下载失败：HTTP ${response.status}`);
const compressed=Buffer.from(await response.arrayBuffer());
if(compressed.length>20*1024*1024)throw new Error('字典压缩包大小异常。');
const xml=gunzipSync(compressed,{maxOutputLength:50*1024*1024}).toString('utf8');
const entries={};
const decode=value=>value.replace(/&(?:amp|lt|gt|quot|apos);/g,entity=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[entity]);
for(const match of xml.matchAll(/<character>([\s\S]*?)<\/character>/g)){
  const block=match[1],character=block.match(/<literal>([^<]+)<\/literal>/)?.[1];if(!character)continue;
  const read=type=>[...new Set(Array.from(block.matchAll(new RegExp(`<reading\\b[^>]*r_type="${type}"[^>]*>([^<]+)<\\/reading>`,'g')),item=>decode(item[1])))];
  entries[character]={on:read('ja_on'),kun:read('ja_kun'),names:[...new Set(Array.from(block.matchAll(/<nanori>([^<]+)<\/nanori>/g),item=>decode(item[1])))]};
}
if(Object.keys(entries).length<10000||!entries['認']?.kun.includes('みと.める'))throw new Error('字典内容未通过验证，保留现有版本。');
const data={source,name:'KANJIDIC2',copyright:'James William Breen and the Electronic Dictionary Research and Development Group',licence:'CC BY-SA 4.0',updated:new Date().toISOString(),dictionaryDate:xml.match(/<date_of_creation>([^<]+)<\/date_of_creation>/)?.[1],entries};
await mkdir(directory,{recursive:true});
// Include the documentation and licence supplied by the rights holder.
for(const [name,url] of [['EDRDG-LICENCE.html','https://www.edrdg.org/edrdg/licence.html'],['KANJIDIC-DOCUMENTATION.html','https://www.edrdg.org/wiki/KANJIDIC_Project.html']]){
  const page=await fetch(url,{signal:AbortSignal.timeout(30000)});if(!page.ok)throw new Error('无法取得字典授权说明，请稍后重试。');await writeFile(new URL(name,directory),await page.text());
}
await writeFile(new URL('kanji-readings.json.partial',directory),JSON.stringify(data)+'\n');
await rename(new URL('kanji-readings.json.partial',directory),new URL('kanji-readings.json',directory));
console.log(`已更新 ${Object.keys(entries).length} 个汉字的读音，字典日期 ${data.dictionaryDate}。`);

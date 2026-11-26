// JMdict-derived data is CC BY-SA 4.0, copyright EDRDG / James William Breen.
const decode=value=>value.replace(/&(?:amp|lt|gt|quot|apos);/g,entity=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[entity]);
const katakana=text=>/^[ァ-ヺー・]+$/u.test(text)&&/[ァ-ヺ]/u.test(text);
const clean=value=>decode(value).replace(/\s*\([^)]*\)/g,'').trim().replace(/\s+/g,' ');
const english=value=>value.length<=56&&value.split(' ').length<=5&&/[a-z]/i.test(value)&&/^[a-zA-Z0-9 '&+.,/-]+$/.test(value);
export function extractEnglishDictionary(xml){
  const entries=new Map();
  for(const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)){
    const block=match[1],readings=Array.from(block.matchAll(/<r_ele>([\s\S]*?)<\/r_ele>/g),item=>({text:decode(item[1].match(/<reb>([^<]+)<\/reb>/)?.[1]||'').normalize('NFKC'),irregular:/<re_inf>/.test(item[1]),common:/<re_pri>/.test(item[1])})).filter(item=>katakana(item.text));
    if(!readings.length)continue;
    const allSources=Array.from(block.matchAll(/<lsource\b([^>]*?)(?:\/>|>([^<]*)<\/lsource>)/g));
    const hasEnglishSource=allSources.some(item=>(item[1].match(/xml:lang="([^"]+)"/)?.[1]||'eng')==='eng');
    if(allSources.length&&!hasEnglishSource)continue;
    if(/<reb>[^<]*\p{Script=Hiragana}/u.test(block)&&!hasEnglishSource)continue;
    // Katakana emphasis of native words (キミ/ボク/ホント) is not a loanword.
    if(/<keb>[^<]*[\p{Script=Han}]/u.test(block)&&!/<ke_inf>&ateji;<\/ke_inf>/.test(block)&&!hasEnglishSource)continue;
    for(const sense of block.matchAll(/<sense>([\s\S]*?)<\/sense>/g)){
      const body=sense[1];
      if(/&(?:on-mim|n-pr|serv|company|person|place|sl|arch|obs);/.test(body))continue;
      const sources=Array.from(body.matchAll(/<lsource\b([^>]*?)(?:\/>|>([^<]*)<\/lsource>)/g));
      const originals=sources.filter(item=>(item[1].match(/xml:lang="([^"]+)"/)?.[1]||'eng')==='eng'&&!/ls_type="part"/.test(item[1])).map(item=>clean(item[2]||'')).filter(english);
      if(sources.length&&!originals.length)continue; // A French/German/etc. origin is not an English original.
      const firstGloss=body.match(/<gloss(?:\s[^>]*)?>([^<]+)<\/gloss>/)?.[1];
      const candidate=originals.length?originals:firstGloss?[clean(firstGloss)].filter(english):[];
      if(!candidate.length)continue;
      const restrictions=Array.from(body.matchAll(/<stagr>([^<]+)<\/stagr>/g),item=>decode(item[1]).normalize('NFKC'));
      for(const reading of readings){
        if(restrictions.length&&!restrictions.includes(reading.text))continue;
        const values=entries.get(reading.text)||[];
        for(const value of candidate)values.push({value,score:(reading.irregular?0:10)+(reading.common?5:0)+(originals.length?2:0)});
        entries.set(reading.text,values);
      }
    }
  }
  const result={};
  for(const [key,values] of [...entries].sort(([a],[b])=>a.localeCompare(b,'ja'))){
    const seen=new Set();result[key]=values.sort((a,b)=>b.score-a.score).filter(({value})=>{const key=value.toLowerCase();if(seen.has(key))return false;seen.add(key);return true;}).slice(0,8).map(item=>item.value);
  }
  return result;
}

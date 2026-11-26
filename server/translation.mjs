const cache=new Map();
const pending=new Map();
export async function translateWord(text, language='ja', options={}) {
  const query=String(text||'').trim();
  if(!query || query.length>100)throw new Error('请选择 1–100 字的词语。');
  const source=['ja','en','zh-CN'].includes(language)?language:'ja';
  if(source==='zh-CN')return {translation:query,source:'原文为中文'};
  if(source==='ja'){const local=localMeaning(query,options);if(local)return local;}
  const key=`${source}:${query}`;
  const previous=cache.get(key);
  if(previous&&previous.expires>Date.now())return previous.value;
  if(pending.has(key))return pending.get(key);
  const request=(async()=>{
    const url=new URL('https://api.mymemory.translated.net/get');
    url.searchParams.set('q',query);url.searchParams.set('langpair',`${source}|zh-CN`);
    const response=await fetch(url,{signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw new Error('词义服务暂不可用，请重试。');
    const data=await response.json();
    const result=data.responseData?.translatedText;
    if(Number(data.responseStatus)!==200 || data.quotaFinished || !result)throw new Error('词义服务暂不可用或额度已用完，请稍后重试。');
    const value={translation:result,source:'MyMemory 在线翻译'};
    if(cache.size>=1000)cache.delete(cache.keys().next().value);
    cache.set(key,{value,expires:Date.now()+86400000});return value;
  })();
  pending.set(key,request);
  try{return await request;}finally{pending.delete(key);}
}
import { localMeaning } from './word-meanings.mjs';

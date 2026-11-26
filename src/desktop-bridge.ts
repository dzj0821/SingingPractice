import {useEffect,useRef,useState} from 'react';
import type {PracticeAudio} from './audio';
import type {Song,Settings} from './types';
type Options={engine:PracticeAudio;song:Song;settings:Settings;locked:boolean;onToggle:()=>void;onPrevious:()=>void;onNext:()=>void;onError:(s:string)=>void};
export function useDesktopBridge(options:Options){
  const latest=useRef(options);latest.current=options;
  const [owner]=useState(()=>{try{const saved=sessionStorage.getItem('qingchang-desktop-owner');if(saved)return saved;const id=crypto.randomUUID();sessionStorage.setItem('qingchang-desktop-owner',id);return id;}catch{return crypto.randomUUID();}});
  const [key,setKey]=useState(()=>{try{return sessionStorage.getItem('qingchang-desktop-key')||'';}catch{return '';}});
  const [pending,setPending]=useState(false);const [active,setActive]=useState(!!key);
  useEffect(()=>{try{if(key)sessionStorage.setItem('qingchang-desktop-key',key);else sessionStorage.removeItem('qingchang-desktop-key');}catch{/* storage disabled */}},[key]);
  async function request(path:string,body:object){const r=await fetch('/api/desktop/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,owner})});const data=await r.json();if(!r.ok){if(r.status===403){setKey('');setActive(false);}throw new Error(data.error||'桌面歌词连接失败。');}return data;}
  async function toggle(){setPending(true);try{if(active){await request('close',{});setActive(false);setKey('');}else{const data=await request('open',{});setKey(data.key);setActive(true);}}catch(e){latest.current.onError(e instanceof Error?e.message:'桌面歌词启动失败。');}finally{setPending(false);}}
  useEffect(()=>{
    if(!key)return;
    let cancelled=false,busy=false;const media=options.engine.main;
    const publish=async()=>{if(busy||cancelled)return;busy=true;try{const o=latest.current,s=o.song,t=media.currentTime+o.settings.offset+(s.audioStart||0);const index=Math.max(0,s.lines.findLastIndex(l=>l.time<=t));
      const data=await request('state',{key,state:{title:s.title,artist:s.artist,songId:s.id,time:t,duration:Math.max(0,(Number.isFinite(media.duration)?media.duration:s.duration)+o.settings.offset+(s.audioStart||0)),playing:!media.paused&&!media.ended,speed:media.playbackRate,at:Date.now(),settings:o.settings,lineStartIndex:index,lines:s.lines.slice(index,index+4),readingOverrides:s.readingOverrides||{},englishOverrides:s.englishOverrides||{},locked:o.locked}});
      if(!data.active&&!cancelled){setActive(false);setKey('');}
    }catch{/* SSE reconnects; keep the player independent of the overlay. */}finally{busy=false;}};
    const feed=new EventSource('/api/desktop/events?key='+encodeURIComponent(key));
    feed.addEventListener('command',event=>{const o=latest.current;if(o.locked)return;const c=JSON.parse((event as MessageEvent).data);if(c==='toggle')o.onToggle();else if(c==='previous')o.onPrevious();else if(c==='next')o.onNext();});
    feed.addEventListener('closed',()=>{setActive(false);setKey('');});
    const timer=setInterval(()=>void publish(),250);const event=()=>void publish();
    ['play','pause','seeked','ratechange','ended','loadedmetadata'].forEach(name=>media.addEventListener(name,event));void publish();
    return()=>{cancelled=true;clearInterval(timer);feed.close();['play','pause','seeked','ratechange','ended','loadedmetadata'].forEach(name=>media.removeEventListener(name,event));};
  },[key]);
  async function reveal(){try{await request('open',{});}catch(e){latest.current.onError(e instanceof Error?e.message:'无法解锁歌词。');}}
  return {active,pending,toggle,reveal};
}

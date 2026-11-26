import {useEffect,useMemo,useState,type CSSProperties,type PointerEvent} from 'react';
import {Lock,X} from 'lucide-react';
import type {LyricLine,Settings} from './types';
import {tokensFor,wordKey} from './pronunciation';
import {displayRubyParts} from './english-ruby.mjs';
import {glyphs} from './word-timing.mjs';
import {prepareLyricSweep,sweepProgress} from './lyric-sweep.mjs';
import {desktopSlots} from './desktop-slots.mjs';
import {desktopThemeStyle} from './desktop-themes.mjs';
declare global {interface Window {desktopLyrics?:{drag:(start:boolean)=>void;configure:(options:{layout:'single'|'dual';translation:boolean})=>void;getState:()=>Promise<{locked:boolean;shortcut:string}>;action:(s:string)=>void;onLock:(callback:(locked:boolean)=>void)=>()=>void}}}
interface Snapshot {time:number;duration:number;playing:boolean;speed:number;at:number;settings:Settings;lines:LyricLine[];lineStartIndex?:number;readingOverrides:Record<string,string>;englishOverrides:Record<string,string>}
export default function DesktopLyrics(){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[now,setNow]=useState(Date.now()),[connected,setConnected]=useState(false),[locked,setLocked]=useState(false),[shortcut,setShortcut]=useState('');
  const key=new URLSearchParams(location.search).get('key')||'';
  const [viewportWidth,setViewportWidth]=useState(window.innerWidth);
  useEffect(()=>{const resize=()=>setViewportWidth(window.innerWidth);window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
  const layout=snapshot?.settings.desktopLayout==='single'?'single':'dual';
  const translation=snapshot?.settings.desktopTranslation??true;
  useEffect(()=>{
    document.documentElement.classList.add('desktop-mode');document.title='轻唱桌面歌词';
    const feed=new EventSource('/api/desktop/events?key='+encodeURIComponent(key));
    feed.addEventListener('state',event=>{setSnapshot(JSON.parse((event as MessageEvent).data));setConnected(true);});
    feed.addEventListener('show',()=>window.desktopLyrics?.action('show'));
    feed.addEventListener('closed',()=>{setSnapshot(null);setConnected(false);});feed.onerror=()=>setConnected(false);
    void window.desktopLyrics?.getState().then(state=>{setLocked(state.locked);setShortcut(state.shortcut);});
    const timer=setInterval(()=>setNow(Date.now()),33),unlisten=window.desktopLyrics?.onLock(setLocked);
    return()=>{feed.close();clearInterval(timer);unlisten?.();window.desktopLyrics?.drag(false);document.documentElement.classList.remove('desktop-mode');};
  },[key]);
  useEffect(()=>{window.desktopLyrics?.configure({layout,translation});},[layout,translation]);
  const fresh=snapshot&&now-snapshot.at<8000;
  const time=snapshot?Math.min(snapshot.duration,snapshot.time+(snapshot.playing?Math.min(8,Math.max(0,now-snapshot.at)/1000)*snapshot.speed:0)):0;
  const rows=desktopSlots(snapshot?.lines||[],time,snapshot?.lineStartIndex||0,layout);
  const prepared=useMemo(()=>new Map((snapshot?.lines||[]).map(line=>{const tokens=tokensFor(line);return [line,{tokens,sweep:prepareLyricSweep(line,tokens)}] as const;})),[snapshot?.lines]);
  const beginDrag=(event:PointerEvent<HTMLDivElement>)=>{if(locked||event.button!==0||(event.target as HTMLElement).closest('button'))return;event.currentTarget.setPointerCapture(event.pointerId);window.desktopLyrics?.drag(true);};
  const endDrag=()=>window.desktopLyrics?.drag(false);
  return <div className={`desktop-lyrics ${layout} ${locked?'locked':''}`} style={desktopThemeStyle(snapshot?.settings.desktopTheme) as CSSProperties} onPointerDown={beginDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
    <div className="desktop-tools"><button title={`锁定并穿透鼠标 · ${shortcut?shortcut+' 解锁':'通过托盘或网页解锁'}`} onPointerDown={event=>event.stopPropagation()} onClick={()=>window.desktopLyrics?.action('lock')}><Lock size={16}/></button><button title="关闭桌面歌词" onPointerDown={event=>event.stopPropagation()} onClick={()=>window.desktopLyrics?.action('close')}><X size={17}/></button></div>
    <div className="desktop-text">{snapshot&&rows.length?rows.map(({line,slot,active})=>{
      const {tokens,sweep}=prepared.get(line)!;
      return <div className={`desktop-line slot-${slot} ${active?'current':'upcoming'}`} key={line.id}>
        <div className="desktop-original" style={{fontSize:`${Math.max(12,Math.min(27,(viewportWidth-8)/(glyphs(line.text).length*1.1||1)))}px`}}>{tokens.map((token,j)=>{
          let offset=0;const k=wordKey(line,j);
          const render=(text:string)=>glyphs(text).map((char,n)=>{const word=sweep?.[j]?.[offset++];return <span key={n} className={snapshot.settings.wordSweep&&sweep?'desktop-sweep':''} style={{'--sweep-progress':`${sweepProgress(word,time)*100}%`} as CSSProperties}>{char}</span>;});
          return <span key={j}>{displayRubyParts(token.text,snapshot.readingOverrides[k]||token.reading,{showKana:snapshot.settings.ruby,showEnglish:snapshot.settings.englishRuby,englishOverride:snapshot.englishOverrides[k]}).map((part,n)=>part.reading?<ruby key={n}>{render(part.text)}<rt>{part.reading}</rt></ruby>:<span key={n}>{render(part.text)}</span>)}</span>;
        })}</div>
        {translation&&line.translation&&<div className="desktop-translation">{line.translation}</div>}
      </div>;
    }):<div className="desktop-placeholder">{connected?'当前歌曲暂无歌词':'等待轻唱网页同步歌词'}</div>}</div>
    {snapshot&&(!connected||!fresh)&&<span className="desktop-status">等待播放器同步</span>}
  </div>;
}

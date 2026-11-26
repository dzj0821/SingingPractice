import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { Music2, Plus, Library, ChevronDown, ChevronUp, Play, Pause, Repeat2, Mic, Volume2, VolumeX, ArrowDown, ArrowUp, Link2, SlidersHorizontal, X, Headphones, Search, Upload, Check, Save, RotateCcw, History, Trash2, Download, Keyboard, LoaderCircle, AudioLines, FileText, CircleHelp, Square, Sparkles, Clapperboard, ListMusic, SkipBack, SkipForward, Monitor } from 'lucide-react';
import { PracticeAudio } from './audio';
import { fixWebmDuration } from '@fix-webm-duration/fix';
import { createDemo } from './demo';
import { all, put, remove, download, removeSongWithPlaylists } from './storage';
import type { Song, Take, LyricLine, Settings, Playlist } from './types';
import WordPopup from './WordPopup';
import KtvPanel from './KtvPanel';
import WordTimingPanel, {type WordJob} from './WordTimingPanel';
import {glyphs,hasWordTiming,wordTimingCoverage} from './word-timing.mjs';
import {prepareLyricSweep,sweepProgress} from './lyric-sweep.mjs';
import {validateEditedWords,lyricRevision} from './word-editor.mjs';
import PracticeTimeline from './PracticeTimeline';
import { displayRubyParts } from './english-ruby.mjs';
import { readingFor, tokensFor, speechFor, wordKey, romanForLine } from './pronunciation';
import { LoopRest } from './loop-rest.mjs';
import PlaylistPanel from './PlaylistPanel';
import {PLAY_MODES,normalizeQueue,advanceQueue,ALL_SONGS_ID,allSongsPlaylist} from './playlist.mjs';
import {useDesktopBridge} from './desktop-bridge';
import {desktopThemes,getDesktopTheme} from './desktop-themes.mjs';
import {registerPlaybackStopper,monitorPlayback,stopAllPlayback} from './playback-safety.mjs';
const SPEEDS=[1,.75,.5] as const;

type Modal = 'import' | 'library' | 'settings' | 'history' | 'help' | 'ktv' | 'words' | 'playlists' | null;
type Loop = { start: number; end: number; line?: number };
const defaults: Settings = { ruby: true, englishRuby: true, roman: true, translation: true, autoScroll: true, wordSweep: true, offset: 0, countdown: 1, desktopLayout:'dual',desktopTranslation:true,desktopTheme:'fresh-green' };
function initialSettings(): Settings { try { const saved={ ...defaults, ...JSON.parse(localStorage.getItem('qingchang-settings') || '{}') }; return {...saved,desktopTheme:getDesktopTheme(saved.desktopTheme).id}; } catch { return defaults; } }
function formatTime(seconds: number, decimal = false) { const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0); return `${Math.floor(safe / 60)}:${Math.floor(safe % 60).toString().padStart(2, '0')}${decimal ? '.' + Math.floor((safe % 1) * 10 + 1e-6) : ''}`; }
function lrcTime(n: number) { return formatTime(n) + '.' + Math.floor((n % 1) * 100).toString().padStart(2,'0'); }
async function api<T>(path: string, body: object): Promise<T> { const response = await fetch('/api/' + path, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || '请求失败，请重试。'); return data; }
function Pill({ children, onClick, active = false, title, disabled = false, className = '' }: { children: ReactNode; onClick?: () => void; active?: boolean; title?: string; disabled?: boolean; className?: string }) { return <button type="button" className={`pill ${active ? 'active' : ''} ${className}`} onClick={onClick} title={title} disabled={disabled}>{children}</button>; }

function TakePlayer({ take, onSave, onDelete }: { take: Take; onSave?: () => void; onDelete?: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => { const next = URL.createObjectURL(take.blob); setUrl(next); return () => URL.revokeObjectURL(next); }, [take.blob]);
  return <div className="take"><div className="take-meta"><Mic size={18}/><div><strong>{take.title}</strong><small>{formatTime(take.start)} — {formatTime(take.end)} · {take.duration.toFixed(1)} 秒</small></div></div><audio controls src={url} preload="metadata"/><div className="take-actions">{onSave && <Pill onClick={onSave}><Save size={15}/>保存到练习记录</Pill>}<Pill onClick={() => download(take.blob, `${take.title}-${new Date(take.created).toISOString().slice(0,10)}.${take.blob.type.includes('mp4')?'m4a':take.blob.type.includes('ogg')?'ogg':'webm'}`)}><Download size={15}/>下载</Pill>{onDelete && <button className="icon-button danger" onClick={onDelete} title="删除这条录音"><Trash2 size={17}/></button>}</div></div>;
}

export default function App() {
  const [engine] = useState(() => new PracticeAudio());
  const [song, setSong] = useState<Song>(() => createDemo());
  const [songs, setSongs] = useState<Song[]>([]);
  const [playlists,setPlaylists]=useState<Playlist[]>([]);
  const availablePlaylists=useMemo(()=>[allSongsPlaylist(songs),...playlists.filter(p=>p.id!==ALL_SONGS_ID)],[songs,playlists]);
  const [queue,setQueue]=useState(()=>{try{return normalizeQueue(JSON.parse(localStorage.getItem('qingchang-queue')||'null'));}catch{return normalizeQueue(null);}});
  const [playMode,setPlayMode]=useState<keyof typeof PLAY_MODES>(()=>{try{const m=localStorage.getItem('qingchang-play-mode');return m&&m in PLAY_MODES?m as keyof typeof PLAY_MODES:'sequence';}catch{return 'sequence';}});
  const autoSong=useRef<string|null>(null);const sourceVersion=useRef(0);
  const [hydrated, setHydrated] = useState(false);
  const [takes, setTakes] = useState<Take[]>([]);
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [modal, setModal] = useState<Modal>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(48);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pitch, setPitch] = useState(0);
  const [mix, setMix] = useState(0);
  const [volume, setVolume] = useState(.8);
  const [loop, setLoop] = useState<Loop | null>(null);
  const [loopRest] = useState(()=>new LoopRest(500));
  const [loopWaiting,setLoopWaiting] = useState(false);
  const playIntent=useRef(false);
  const [collapsed, setCollapsed] = useState(false);
  const [sidebar, setSidebar] = useState(true);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [importTab, setImportTab] = useState<'netease'|'local'>('netease');
  const [input, setInput] = useState('');
  const [cookie, setCookie] = useState('');
  const [results, setResults] = useState<{id:string; title:string; artist:string; album:string; duration:number}[]>([]);
  const [localAudio, setLocalAudio] = useState<File | null>(null);
  const [localTitle, setLocalTitle] = useState('');
  const [lrc, setLrc] = useState('');
  const [translation, setTranslation] = useState('');
  const [roman, setRoman] = useState('');
  const [importError, setImportError] = useState('');
  const [loopPanel, setLoopPanel] = useState(false);
  const [draftStart, setDraftStart] = useState(0);
  const [draftEnd, setDraftEnd] = useState(6);
  const [recording, setRecording] = useState(false);
  const [counting, setCounting] = useState<number | null>(null);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [pendingTake, setPendingTake] = useState<Take | null>(null);
  const [showTake, setShowTake] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [wordSpeaking,setWordSpeaking]=useState(false);
  const [selectedWord,setSelectedWord]=useState<{lineIndex:number;tokenIndex:number;anchor:{x:number;y:number}}|null>(null);
  const speechId=useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const microphone = useRef<MediaStream | null>(null);
  const micContext = useRef<AudioContext | null>(null);
  const countdownToken = useRef(0);
  const recordStarted = useRef(0);
  const recordEnd = useRef<number | null>(null);
  const rowRefs = useRef<(HTMLElement|null)[]>([]);
  const lyricsRef = useRef<HTMLDivElement>(null);
  const loopRef = useRef(loop); loopRef.current = loop;
  const loopEdit=useRef<{resume:boolean;songId:string}|null>(null);
  const recordingRef = useRef(recording); recordingRef.current = recording;
  const stateRef = useRef({ song, settings, speed, time, duration, loop, recording, counting }); stateRef.current = { song, settings, speed, time, duration, loop, recording, counting };
  const lyricOffset = settings.offset + (song.audioStart || 0);
  const currentIndex = Math.max(0, song.lines.findLastIndex(line => line.time <= time + lyricOffset));
  const displayLines=useMemo(()=>song.lines.map(item=>{const tokens=tokensFor(item);return {tokens,sweep:prepareLyricSweep(item,tokens)};}),[song.lines]);
  const hasSweep=displayLines.some(item=>item.sweep);
  const line = song.lines[currentIndex];
  const locked = recording || counting !== null;
  const selectedLine=selectedWord?song.lines[selectedWord.lineIndex]:undefined;
  const selectedToken=selectedLine&&selectedWord?tokensFor(selectedLine)[selectedWord.tokenIndex]:undefined;
  const selectedKey=selectedLine&&selectedWord?wordKey(selectedLine,selectedWord.tokenIndex):'';
  const japaneseSong=song.lines.some(l=>/[\u3040-\u30ff]/.test(l.text));

  const queueRef=useRef({queue,playMode,songs});queueRef.current={queue,playMode,songs};
  const advanceRef=useRef<(automatic?:boolean,direction?:number)=>void>(()=>{});advanceRef.current=advanceTrack;
  const desktop=useDesktopBridge({engine,song,settings,locked,onToggle:()=>void togglePlay(),onPrevious:()=>advanceTrack(false,-1),onNext:()=>advanceTrack(false,1),onError:message=>setToast(message)});
  const notify = (message: string) => setToast(message);
  useEffect(() => { if (!toast) return; const timer = setTimeout(()=>setToast(''),6500); return ()=>clearTimeout(timer); },[toast]);
  useEffect(() => { all<Song>('songs').then(saved=>{setSongs(saved);try{const current=saved.find(s=>s.id===localStorage.getItem('qingchang-current-song'));if(current)setSong(current);}catch{/* storage disabled */}setHydrated(true);}).catch(()=>{setHydrated(true);notify('无法访问本地曲库，请关闭其他轻唱页面后刷新，并确认浏览器允许本地存储。');}); all<Take>('takes').then(setTakes).catch(()=>{});all<Playlist>('playlists').then(setPlaylists).catch(()=>notify('无法读取歌单，请关闭其他轻唱页面后刷新。'));  },[]);
  useEffect(()=>{setQueue(q=>{
    if(q.playlistId!==ALL_SONGS_ID)return q;const ids=songs.map(s=>s.id);
    if(JSON.stringify(q.ids)===JSON.stringify(ids))return q;
    return {...q,ids,history:q.history.filter(id=>ids.includes(id)),remaining:q.remaining.filter(id=>ids.includes(id))};
  });},[songs,queue.playlistId]);
  useEffect(()=>{try{localStorage.setItem('qingchang-queue',JSON.stringify(queue));localStorage.setItem('qingchang-play-mode',playMode);}catch{/* storage disabled */}},[queue,playMode]);
  useEffect(()=>{if(hydrated)try{localStorage.setItem('qingchang-current-song',song.id);}catch{/* storage disabled */}},[hydrated,song.id]);
  useEffect(() => { try { localStorage.setItem('qingchang-settings',JSON.stringify(settings)); } catch { /* storage disabled */ } },[settings]);
  useEffect(() => {
    const start=autoSong.current===song.id;autoSong.current=null;const version=++sourceVersion.current;
    pausePlayback();cancelSpeech();setSelectedWord(null);engine.setSource(song.audio,song.accompaniment); setTime(0); setDuration(song.duration); setLoop(null);loopRef.current=null; setPlaying(false); setShowTake(false);
    if(start){playIntent.current=true;void engine.play().catch(e=>{if(version===sourceVersion.current){pausePlayback();notify(e.message);}});}
    return()=>{sourceVersion.current++;};
  },[song.id,song.audio,song.accompaniment]);
  useEffect(()=>{
    if(!song.lines.some(l=>/[\u3040-\u30ff]/.test(l.text)&&(!l.tokens?.length||l.tokens.some(t=>!t.pronunciation))))return;
    let cancelled=false;const original=song.lines;
    api<{lines:LyricLine[]}>('annotate',{lines:original}).then(data=>{
      const current=stateRef.current.song;if(cancelled||current.id!==song.id||current.lines!==original)return;
      const updated={...current,lines:data.lines};setSong(updated);setSongs(previous=>previous.map(s=>s.id===song.id?{...s,lines:data.lines}:s));
      if(song.id!=='demo')void put('songs',updated).catch(()=>notify('分词已更新，但本地保存失败。'));
    }).catch(()=>{if(!cancelled)notify('暂时无法补充分词读音，请确认本地服务已启动后刷新。');});
    return()=>{cancelled=true;};
  },[song.id,song.lines]);
  useEffect(()=>{setSelectedWord(null);cancelSpeech();},[song.id,song.lines]);
  useEffect(()=>{const waiting=loopRest.pending;cancelLoopRest();if(waiting&&playIntent.current&&!recordingRef.current)void engine.play().catch(e=>{pausePlayback();notify(e.message);});},[loop]);
  useEffect(() => { engine.speed=speed; engine.pitch=pitch; engine.mix=mix; engine.volume=volume; engine.configure(); },[speed,pitch,mix,volume]);
  useEffect(() => {
    const media = engine.main;
    const play=()=>setPlaying(true), pause=()=>setPlaying(false), metadata=()=>{ if (Number.isFinite(media.duration)) setDuration(media.duration); }, error=()=>{pausePlayback();notify('音频无法播放，请更换为浏览器支持的 MP3、WAV、M4A 或 OGG。');};
    media.addEventListener('play',play); media.addEventListener('pause',pause); media.addEventListener('loadedmetadata',metadata); media.addEventListener('error',error);
    let last=0;
    const ended=()=>{if(!recordingRef.current&&stateRef.current.counting===null&&!loopRef.current&&playIntent.current)advanceRef.current(true,1);};
    media.addEventListener('ended',ended);
    const tick=(now:number)=>{
      if(now-last>40) {
        last=now;
        const wasRecording=recordingRef.current;
        if(wasRecording && (media.ended || (recordEnd.current!==null && media.currentTime>=recordEnd.current))) stopRecording();
        else if(!wasRecording&&playIntent.current&&loopRef.current&&!loopRest.pending&&((!media.paused&&media.currentTime>=loopRef.current.end)||media.ended)) {
          const range=loopRef.current;engine.pause();engine.seek(Math.max(range.start,range.end-.001));setLoopWaiting(true);
          loopRest.start(()=>{setLoopWaiting(false);const next=loopRef.current;if(!next||!playIntent.current||recordingRef.current)return;engine.seek(next.start);setTime(next.start);void engine.play().catch(e=>{pausePlayback();notify(e.message);});});
        }
        engine.syncStem(); setTime(media.currentTime || 0);
        if(recordingRef.current) setRecordSeconds((performance.now()-recordStarted.current)/1000);
      }

    };
    const timer=setInterval(()=>tick(performance.now()),40);
    return ()=>{ clearInterval(timer);media.removeEventListener('ended',ended);loopRest.cancel();playIntent.current=false; media.removeEventListener('play',play); media.removeEventListener('pause',pause); media.removeEventListener('loadedmetadata',metadata); media.removeEventListener('error',error); engine.pause(); };
  },[engine]);
  useEffect(()=>{ if(settings.autoScroll && !modal) rowRefs.current[currentIndex]?.scrollIntoView({behavior:'smooth',block:'center'}); },[currentIndex,settings.autoScroll,modal,song.id]);
  useEffect(()=>{
    if(!modal)return;if(modal!=='playlists')pausePlayback();cancelSpeech();setSelectedWord(null);
    const previous=document.activeElement as HTMLElement|null;
    const dialog=document.querySelector<HTMLElement>('[role="dialog"]');
    const focusables=()=>Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled):not([type="hidden"]),textarea:not(:disabled),select,summary,a[href]')||[]).filter(el=>el.getClientRects().length>0);
    (modal==='words'?focusables()[0]:(dialog?.querySelector<HTMLElement>('input:not([type="file"]):not([type="checkbox"]),textarea')||focusables()[0]))?.focus();
    const trap=(event:KeyboardEvent)=>{if(event.key!=='Tab')return;const elements=focusables();const first=elements[0],last=elements[elements.length-1];if(!first)return;if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}};
    document.addEventListener('keydown',trap);return()=>{document.removeEventListener('keydown',trap);previous?.focus();};
  },[modal]);
  useEffect(()=>{
    const handler=(event:KeyboardEvent)=>{
      if(event.key==='Escape') { if(stateRef.current.counting!==null) stopRecording(); else if(!busy) { setModal(null);setLoopPanel(false);setSelectedWord(null);cancelSpeech(); } return; }
      if(event.target instanceof HTMLElement && (['INPUT','TEXTAREA','SELECT','BUTTON','A'].includes(event.target.tagName)||event.target.isContentEditable)) return;
      if(modal) return;
      if(event.code==='Space') {event.preventDefault();if(!stateRef.current.recording && stateRef.current.counting===null)void togglePlay();}
      if(!stateRef.current.recording && stateRef.current.counting===null) {
        if(event.key==='ArrowRight') {event.preventDefault(); seek(engine.main.currentTime+5);}
        if(event.key==='ArrowLeft') {event.preventDefault(); seek(engine.main.currentTime-5);}
        if(event.key.toLowerCase()==='l') toggleLineLoop();
      }
      if(event.key.toLowerCase()==='r') stateRef.current.recording||stateRef.current.counting!==null?stopRecording():void startRecording();
    };
    window.addEventListener('keydown',handler);return ()=>window.removeEventListener('keydown',handler);
  });
  useEffect(()=>()=>{ countdownToken.current++; microphone.current?.getTracks().forEach(t=>t.stop()); recorder.current?.state==='recording'&&recorder.current.stop(); void micContext.current?.close(); window.speechSynthesis?.cancel(); },[]);

  useEffect(()=>{
    const unregister=registerPlaybackStopper(()=>{pausePlayback();if(recordingRef.current||stateRef.current.counting!==null)stopRecording();});
    const stopMonitor=monitorPlayback({isPlaying:()=>!engine.main.paused||playIntent.current,check:async()=>{const r=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(2000)});const data=await r.json();return r.ok&&data.ok&&data.name==='轻唱';},onLost:()=>{stopAllPlayback();notify('本地服务已断开，已停止播放。请重新运行 start.cmd 后刷新页面。');}});
    return()=>{unregister();stopMonitor();engine.dispose();};
  },[engine]);

  function cancelLoopRest(){loopRest.cancel();setLoopWaiting(false);}
  function pausePlayback(){autoSong.current=null;playIntent.current=false;cancelLoopRest();engine.pause();}
  function seek(value:number) { const waiting=loopRest.pending;cancelLoopRest();const d=stateRef.current.duration;engine.seek(Math.max(0,Math.min(value,d)));setTime(engine.main.currentTime);if(waiting&&playIntent.current)void engine.play().catch(e=>{pausePlayback();notify(e.message);}); }
  function beginLoopEdit(){if(loopEdit.current)return;loopEdit.current={resume:playIntent.current||!engine.main.paused,songId:stateRef.current.song.id};pausePlayback();}
  function adjustLoop(range:Loop){loopRef.current=range;setLoop(range);setDraftStart(range.start);setDraftEnd(range.end);}
  function finishLoopEdit(){
    const edit=loopEdit.current;loopEdit.current=null;const range=loopRef.current,state=stateRef.current;
    if(!edit||!range||edit.songId!==state.song.id||recordingRef.current||state.counting!==null)return;
    if(engine.main.currentTime<range.start||engine.main.currentTime>=range.end)seek(range.start);
    if(edit.resume){playIntent.current=true;void engine.play().catch(error=>{pausePlayback();notify(error.message);});}
  }
  async function togglePlay() { if((playIntent.current&&!engine.main.ended)||!engine.main.paused||loopRest.pending) {pausePlayback();return;} try { cancelSpeech();setSelectedWord(null);if(engine.main.ended) seek(loop?.start || 0); if(loop && (engine.main.currentTime<loop.start || engine.main.currentTime>=loop.end))seek(loop.start);playIntent.current=true;await engine.play(); } catch(error) {pausePlayback();notify(error instanceof Error?error.message:'无法开始播放。');} }
  function playSongInQueue(next:Song){
    if(stateRef.current.recording||stateRef.current.counting!==null)return;
    cancelSpeech();setSelectedWord(null);setLoop(null);loopRef.current=null;
    if(next.id===stateRef.current.song.id){pausePlayback();engine.seek(0);setTime(0);playIntent.current=true;void engine.play().catch(e=>{pausePlayback();notify(e.message);});}
    else {pausePlayback();autoSong.current=next.id;setSong(next);}
  }
  function advanceTrack(automatic=false,direction=1){
    if(stateRef.current.recording||stateRef.current.counting!==null)return;
    const state=queueRef.current,current=stateRef.current.song;
    const valid=state.queue.ids.filter(id=>state.songs.some(s=>s.id===id&&s.audio)||id===current.id&&current.audio);
    const active=valid.includes(current.id)?{...state.queue,ids:valid}:normalizeQueue({ids:current.audio?[current.id]:[],name:'当前歌曲'});
    const result=advanceQueue(active,current.id,state.playMode,{automatic,direction});
    queueRef.current={...state,queue:result.queue};setQueue(result.queue);
    if(!result.id){pausePlayback();return;}
    const next=result.id===current.id?current:state.songs.find(s=>s.id===result.id);if(next)playSongInQueue(next);
  }
  function playPlaylist(p:Playlist,id?:string){
    const ids=p.songIds.filter(id=>songs.some(s=>s.id===id&&s.audio));
    const next=songs.find(s=>s.id===(id||ids[0]));
    if(!next?.audio||!ids.includes(next.id)){notify('这个歌单没有可播放的音频，请先在曲库中添加音频。');return;}
    setModal(null);const value=normalizeQueue({ids,name:p.name,playlistId:p.id});setQueue(value);queueRef.current={queue:value,playMode,songs};playSongInQueue(next);
  }
  async function savePlaylist(p:Playlist){if(p.id===ALL_SONGS_ID)throw new Error('全部歌曲歌单由曲库自动维护。');await put('playlists',p);setPlaylists(prev=>[...prev.filter(x=>x.id!==p.id),p].sort((a,b)=>a.created-b.created));setQueue(q=>q.playlistId===p.id?{...q,ids:p.songIds,name:p.name,remaining:[],history:[]}:q);}
  async function deletePlaylist(id:string){if(id===ALL_SONGS_ID)throw new Error('全部歌曲歌单无法删除。');await remove('playlists',id);setPlaylists(prev=>prev.filter(p=>p.id!==id));setQueue(q=>q.playlistId===id?normalizeQueue({ids:[stateRef.current.song.id],name:'当前歌曲'}):q);}
  async function deleteSong(id:string){
    try{const updated=await removeSongWithPlaylists(id);setSongs(prev=>prev.filter(s=>s.id!==id));setPlaylists(prev=>prev.map(p=>updated.find(x=>x.id===p.id)||p));
      setQueue(q=>({...q,ids:q.ids.filter(x=>x!==id),remaining:q.remaining.filter(x=>x!==id),history:q.history.filter(x=>x!==id)}));
    }catch{notify('删除或更新歌单失败，请重试。');}
  }
  function lineRange(index:number): Loop { const s=stateRef.current;const target=s.song.lines[index];const offset=s.settings.offset+(s.song.audioStart||0);if(!target)return {start:Math.min(s.time,s.duration),end:Math.min(s.time+5,s.duration)};return {start:Math.max(0,Math.min(target.time-offset,s.duration)),end:Math.max(0,Math.min(target.end-offset,s.duration)),line:index}; }
  function loopLine(index:number) { const range=lineRange(index); if(range.end-range.start<.1) {notify('这一句超出当前音频范围，请添加完整音频。');return;} setLoop(range);seek(range.start); }
  function toggleLineLoop() { const s=stateRef.current;const i=Math.max(0,s.song.lines.findLastIndex(l=>l.time<=engine.main.currentTime+s.settings.offset+(s.song.audioStart||0))); if(s.loop)setLoop(null);else if(s.song.lines[i])loopLine(i); }
  function selectLine(index:number) { if(locked)return; const range=lineRange(index);if(range.start>=duration||range.end-range.start<.1){notify('这一句超出当前音频范围。');return;}if(loop)loopLine(index);else seek(range.start); }
  function openWordTiming(){pausePlayback();setLoop(null);setModal('words');}
  async function saveWordLine(index:number,words:import('./types').Word[]){
    const current=stateRef.current.song,target=current.lines[index];if(!target)throw new Error('这句歌词已不存在。');
    const valid=validateEditedWords(target,words);
    await persistSong({...current,lines:current.lines.map((line,position)=>position===index?{...line,words:valid,wordTimingSource:'manual'}:line)});
  }
  async function saveGeneratedWords(job:WordJob){
    const current=stateRef.current.song;
    if(current.id!==job.songId||await lyricRevision(current,stateRef.current.settings.offset)!==job.revision)throw new Error('生成期间歌曲或歌词已修改，已保留当前版本，请重新生成缺失部分。');
    if(stateRef.current.song!==current)throw new Error('歌曲已修改，请重新打开逐字歌词。');
    const generated=new Map(job.lines?.map(line=>[line.index,line]));
    const lines=current.lines.map((line,index)=>{
      if(hasWordTiming(line))return line;const result=generated.get(index);
      if(!result?.words||result.time!==line.time||result.text.normalize('NFKC')!==line.text.normalize('NFKC')||!hasWordTiming({...line,words:result.words}))return line;
      return {...line,words:validateEditedWords(line,result.words),wordTimingSource:'generated' as const};
    });
    await persistSong({...current,lines});
  }
  async function persistSong(next:Song) { await put('songs',next);setSongs(previous=>[next,...previous.filter(s=>s.id!==next.id)]);setSong(next); }
  async function attachFile(file:File,stem=false) {
    if(file.size>150*1024*1024){notify('音频文件最大支持 150 MB。');return;}
    const next=stem?{...song,accompaniment:file}:{...song,audio:file,audioStart:0,preview:false};
    try { await persistSong(next);notify(stem?'伴奏已添加，请确保与原曲起点对齐。':'本地音频已添加。'); } catch {notify('保存失败，可能是浏览器存储空间不足。');}
  }
  async function importNetease(value=input) {
    setBusy(true);setImportError('');
    try {
      const imported=await api<Song & {audioPath:string|null;warning:string}>('import',{input:value,cookie});
      let blob:Blob|undefined;let warning=imported.warning;
      if(imported.audioPath) { try {const response=await fetch(imported.audioPath);if(!response.ok)throw new Error();blob=await response.blob();}catch{warning='歌词已导入，但音源下载失败。请添加本地音频。';} }
      const next:Song={id:imported.id,title:imported.title,artist:imported.artist,duration:imported.duration,lines:imported.lines,neteaseId:imported.neteaseId,preview:imported.preview,audioStart:imported.audioStart,audio:blob};
      await persistSong(next);setModal(null);setInput('');setResults([]);setCookie('');notify(warning||'歌曲与时间轴歌词已导入。');
    }catch(error){setImportError(error instanceof Error?error.message:'导入失败。');}finally{setBusy(false);}
  }
  async function searchSongs() {setBusy(true);setImportError('');try{const data=await api<{songs:typeof results}>('search',{keywords:input,cookie});setResults(data.songs);if(!data.songs.length)setImportError('没有找到歌曲，请换一个关键词。');}catch(e){setImportError(e instanceof Error?e.message:'搜索失败。');}finally{setBusy(false);} }
  async function importLocal() {
    if(!localAudio){setImportError('请选择一份本地音频。');return;}
    if(localAudio.size>150*1024*1024){setImportError('音频文件最大支持 150 MB。');return;}
    setBusy(true);setImportError('');
    try {const lines=lrc.trim()?(await api<{lines:LyricLine[]}>('lyrics',{lrc,translation,roman})).lines:[];
      await persistSong({id:crypto.randomUUID(),title:localTitle.trim()||localAudio.name.replace(/\.[^.]+$/,''),artist:'本地歌曲',duration:0,lines,audio:localAudio});setModal(null);setLocalAudio(null);setLocalTitle('');setLrc('');setTranslation('');setRoman('');notify('本地歌曲已添加到曲库。');
    }catch(e){setImportError(e instanceof Error?e.message:'本地导入失败。');}finally{setBusy(false);}
  }
  async function updateLyrics() {setBusy(true);setImportError('');try{const data=await api<{lines:LyricLine[]}>('lyrics',{lrc,translation,roman,duration});await persistSong({...song,lines:data.lines});setModal(null);notify('时间轴歌词已更新。');}catch(e){setImportError(e instanceof Error?e.message:'歌词更新失败。');}finally{setBusy(false);} }
  function openSettings() {setLrc(song.lines.map(l=>`[${lrcTime(l.time)}]${l.text}`).join('\n'));setTranslation(song.lines.filter(l=>l.translation).map(l=>`[${lrcTime(l.time)}]${l.translation}`).join('\n'));setRoman(song.lines.filter(l=>l.roman).map(l=>`[${lrcTime(l.time)}]${l.roman}`).join('\n'));setImportError('');setModal('settings');}
  function cancelSpeech(){speechId.current++;window.speechSynthesis?.cancel();setSpeaking(null);setWordSpeaking(false);}
  function speakText(text:string,language:string,mode:number|'word') {
    if(!window.speechSynthesis){notify('当前浏览器不支持朗读。');return;}
    pausePlayback();cancelSpeech();const id=speechId.current;const utterance=new SpeechSynthesisUtterance(text);utterance.lang=language;
    const voice=window.speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith(language.slice(0,2).toLowerCase()));if(voice)utterance.voice=voice;
    utterance.rate=speed;const done=()=>{if(id===speechId.current){setSpeaking(null);setWordSpeaking(false);}};
    utterance.onend=done;utterance.onerror=event=>{if(id!==speechId.current)return;done();if(!['canceled','interrupted'].includes(event.error))notify('朗读失败，请检查系统是否安装对应语言的语音包。');};
    if(mode==='word')setWordSpeaking(true);else setSpeaking(mode);window.speechSynthesis.speak(utterance);
  }
  async function saveEnglish(value:string|undefined){if(!selectedWord||!selectedLine)return;const overrides={...song.englishOverrides};if(value===undefined)delete overrides[selectedKey];else overrides[selectedKey]=value;await persistSong({...song,englishOverrides:overrides});}
  function speak(index:number){if(speaking===index){cancelSpeech();return;}const target=song.lines[index];speakText(japaneseSong?speechFor(target,song.readingOverrides):target.text,japaneseSong?'ja-JP':/[\u4e00-\u9fff]/.test(target.text)?'zh-CN':'en-US',index);}
  function openWord(lineIndex:number,tokenIndex:number,element:HTMLElement){if(locked)return;pausePlayback();cancelSpeech();const rect=element.getBoundingClientRect();setSelectedWord({lineIndex,tokenIndex,anchor:{x:rect.left+rect.width/2,y:rect.bottom}});}
  async function saveReading(reading:string){if(!selectedWord||!selectedLine)return;cancelSpeech();const overrides={...song.readingOverrides};if(reading)overrides[selectedKey]=reading;else delete overrides[selectedKey];await persistSong({...song,readingOverrides:overrides});}
  function stopRecording() {
    countdownToken.current++;setCounting(null);recordEnd.current=null;recordingRef.current=false;pausePlayback();
    if(recorder.current && recorder.current.state==='recording')recorder.current.stop();
    else {microphone.current?.getTracks().forEach(t=>t.stop());microphone.current=null;}
    setRecording(false);setMicLevel(0);
  }
  async function startRecording(index?:number, explicitRange?:Loop) {
    if(recordingRef.current||stateRef.current.counting!==null)return;
    if(!song.audio){notify('请先添加歌曲音频再跟唱录音。');return;}
    if(!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder){notify('当前浏览器不支持录音，请使用最新的 Chrome 或 Edge。');return;}
    const token=++countdownToken.current;
    let stream:MediaStream|undefined;
    try {
      pausePlayback();cancelSpeech();setSelectedWord(null);
      setCounting(settings.countdown);stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(token!==countdownToken.current){stream.getTracks().forEach(t=>t.stop());return;}
      microphone.current=stream;
      const range=explicitRange || (index!==undefined?lineRange(index):loop || {start:time,end:duration});
      if(range.end-range.start<.1)throw new Error('所选录音片段没有可播放的音频。');
      for(let n=settings.countdown;n>0;n--){setCounting(n);await new Promise(r=>setTimeout(r,1000));if(token!==countdownToken.current){stream.getTracks().forEach(t=>t.stop());return;}}
      await engine.init();if(token!==countdownToken.current){stream.getTracks().forEach(t=>t.stop());return;}
      const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
      const rec=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);recorder.current=rec;const chunks:Blob[]=[];
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      rec.onstop=async ()=>{
        const seconds=(performance.now()-recordStarted.current)/1000;let blob=new Blob(chunks,{type:rec.mimeType});
        stream?.getTracks().forEach(t=>t.stop());microphone.current=null;void micContext.current?.close();micContext.current=null;
        if(blob.size && seconds>.1){if(blob.type.includes('webm')){try{blob=await fixWebmDuration(blob,seconds*1000,{logger:false});}catch{/* retain the usable original */}}setPendingTake({id:crypto.randomUUID(),songId:song.id,title:song.title,created:Date.now(),duration:seconds,blob,start:range.start,end:Math.min(range.end,range.start+seconds*speed)});setShowTake(true);}setMicLevel(0);
      };
      rec.onerror=()=>{stopRecording();notify('录音中断，请检查麦克风。');};
      micContext.current=new AudioContext();const analyser=micContext.current.createAnalyser();analyser.fftSize=256;micContext.current.createMediaStreamSource(stream).connect(analyser);const samples=new Uint8Array(analyser.fftSize);
      const meter=()=>{if(rec.state!=='recording')return;analyser.getByteTimeDomainData(samples);setMicLevel(Math.min(1,Math.sqrt(samples.reduce((sum,v)=>sum+((v-128)/128)**2,0)/samples.length)*5));setTimeout(meter,100);};
      seek(range.start);recordEnd.current=range.end;rec.start(100);recordStarted.current=performance.now();recordingRef.current=true;setRecordSeconds(0);setRecording(true);setCounting(null);meter();await engine.play();
    }catch(e){stream?.getTracks().forEach(t=>t.stop());stopRecording();notify(e instanceof DOMException&&e.name==='NotAllowedError'?'麦克风未获授权，请在浏览器的站点设置中允许麦克风。':e instanceof Error?e.message:'无法启动录音。');}
  }
  async function saveTake() {if(!pendingTake)return;try{await put('takes',pendingTake);setTakes(previous=>[pendingTake,...previous.filter(t=>t.id!==pendingTake.id)]);setPendingTake(null);setShowTake(false);notify('录音已保存到本地练习记录。');}catch{notify('录音保存失败，请直接下载备份。');}}
  function setSetting<K extends keyof Settings>(key:K,value:Settings[K]) {setSettings(previous=>({...previous,[key]:value}));if(key==='offset')setLoop(null);}
  function closeModal() {if(!busy)setModal(null);}
  const saveState = async () => {try {await persistSong({...song,duration});notify('歌曲已保存到本地曲库。');}catch{notify('保存失败，请检查浏览器存储空间。');}};

  return <div className={`app ${sidebar?'':'sidebar-hidden'}`}>
    <aside className="sidebar" inert={!!modal}>
      <a className="brand" href="#" onClick={e=>e.preventDefault()}><span className="brand-mark"><AudioLines size={25}/></span><span>轻唱<small>你的日常练习室</small></span></a>
      <div className="sidebar-label">MY PRACTICE</div>
      <button className="nav-item selected"><Headphones size={19}/>歌曲练习<span className="nav-dot"/></button>
      <button className="nav-item" onClick={()=>setModal('library')} disabled={locked}><Library size={19}/>我的曲库<span className="nav-count">{songs.length}</span></button>
      <button className="nav-item" onClick={()=>setModal('playlists')} disabled={locked}><ListMusic size={19}/>我的歌单<span className="nav-count">{availablePlaylists.length}</span></button>
      <button className="nav-item" onClick={()=>setModal('history')} disabled={locked}><Mic size={19}/>练习记录<span className="nav-count">{takes.length}</span></button>
      <button className="nav-item" onClick={()=>setModal('ktv')} disabled={locked}><Clapperboard size={19}/>合成 KTV 视频</button>
      <button className={`nav-item ${desktop.active?'selected':''}`} onClick={()=>void desktop.toggle()} disabled={desktop.pending}><Monitor size={19}/>{desktop.pending?'正在打开…':desktop.active?'关闭桌面歌词':'桌面歌词'}</button>
      <div className="sidebar-section"><span>最近练习</span><button className="icon-button" onClick={()=>{setImportError('');setModal('import');}} title="导入歌曲" disabled={locked}><Plus size={17}/></button></div>
      {[song,...songs.filter(s=>s.id!==song.id)].slice(0,4).map((s,i)=><button key={s.id} className={`song-mini ${s.id===song.id?'current':''}`} onClick={()=>!locked&&setSong(s)} disabled={locked}><span className={`mini-art art-${i%3}`}><Music2 size={19}/></span><span><strong>{s.title}</strong><small>{s.artist}</small></span>{s.id===song.id&&<AudioLines className="playing-icon" size={16}/>}</button>)}
      <div className="practice-tip"><Sparkles size={19}/><strong>每天一点，唱得更好</strong><p>把喜欢的歌拆成小小的片段。<br/>听一句，唱一句，慢慢来。</p><span>ENJOY YOUR OWN VOICE</span></div>
      <button className="sidebar-bottom" onClick={()=>setModal('help')}><CircleHelp size={17}/>使用说明与快捷键</button>
    </aside>

    <main className="main" inert={!!modal}>
      <header className="topbar"><div className="breadcrumb"><button className="icon-button" onClick={()=>setSidebar(!sidebar)} title="切换侧边栏"><Library size={18}/></button><span>练习室</span><span className="slash">/</span><strong>逐句练习</strong></div><div className="top-actions"><span className="local-badge"><span/>本地练习 · 私密保存</span><button className="import-button" onClick={()=>{setImportError('');setModal('import');}} disabled={locked}><Plus size={17}/>导入歌曲</button></div></header>
      <section className="song-heading"><div className="cover"><Music2 size={29}/><span>♪</span></div><div className="song-info"><div className="eyebrow">NOW PRACTICING <span>·</span> {song.neteaseId?'网易云音乐':'LOCAL AUDIO'}</div><h1>{song.title}</h1><p>{song.artist}<span>·</span>{formatTime(duration)}{song.preview&&<em>试听音源</em>}</p></div><div className="song-heading-actions"><Pill className="word-timing-launch" onClick={openWordTiming} disabled={locked||!song.lines.length} title="生成或编辑逐字歌词"><AudioLines size={16}/><span>{wordTimingCoverage(song.lines,{duration,lyricBase:song.audioStart||0,subtitleDelay:-settings.offset}).complete?'编辑逐字歌词':'生成 / 编辑逐字歌词'}</span></Pill><Pill className="ktv-launch" onClick={()=>setModal('ktv')} disabled={locked} title="合成 KTV 视频"><Clapperboard size={16}/><span>KTV 视频</span></Pill><Pill onClick={saveState} disabled={locked} title="保存到曲库"><Library size={16}/><span>加入曲库</span></Pill><button className="icon-button" onClick={openSettings} title="歌曲与歌词设置" disabled={locked}><SlidersHorizontal size={20}/></button></div></section>
      <div className="lyric-toolbar"><div><span className="tiny-dot"/>点击词语，查看发音和词义</div><div><button className="word-sweep-toggle" aria-pressed={settings.wordSweep&&hasSweep} onClick={()=>setSetting('wordSweep',!settings.wordSweep)} disabled={locked||!hasSweep} title={hasSweep?'按逐字时间从左到右变色':'生成或导入逐字歌词后可开启'}><AudioLines size={15}/><span>逐字滚动</span></button><span>{song.lines.length?`${currentIndex+1} / ${song.lines.length} 句`:'暂无时间轴歌词'}</span><button className="icon-button" title="歌词显示设置" onClick={openSettings} disabled={locked}><SlidersHorizontal size={16}/></button></div></div>
      <div className="lyrics" ref={lyricsRef}>
        {!song.audio&&<div className="audio-warning"><Headphones size={17}/>歌词已就绪，添加本地音频开始练习<label className="text-link">添加音频<input type="file" accept="audio/*" hidden onChange={e=>{if(e.target.files?.[0])void attachFile(e.target.files[0]);e.target.value='';}}/></label></div>}
        {!song.lines.length&&<div className="empty-state"><FileText size={38}/><h3>给这首歌加上时间轴歌词</h3><p>导入 LRC 文件，便可以逐句定位和循环练习。</p><Pill onClick={openSettings} active><Plus size={16}/>导入歌词</Pill></div>}
        <div className="lyric-list">{song.lines.map((item,i)=>{
          const active=i===currentIndex;const visibleRoman=romanForLine(item,song.readingOverrides);
          const {tokens,sweep}=displayLines[i],sweeping=settings.wordSweep&&!!sweep;
          return <article key={item.id} ref={node=>{rowRefs.current[i]=node;}} className={`lyric-row ${active?'current-line':''} ${i<currentIndex?'past-line':''} ${sweeping?'word-sweep':''}`}>
            <div className="lyric-text-button">
              <button className="line-time" onClick={()=>selectLine(i)} disabled={locked} aria-label={`跳转到第 ${i+1} 句：${item.text}`}>{formatTime(Math.max(0,item.time-lyricOffset))}</button>
              <span className="lyric-original">{tokens.map((token,j)=>{
                let glyphOffset=0;
                const renderText=(text:string)=>sweeping?glyphs(text).map((char,k)=>{const word=sweep?.[j]?.[glyphOffset++];return <span key={k} className="lyric-sweep-char" style={{'--sweep-progress':`${(sweepProgress(word,time+lyricOffset)*100).toFixed(3)}%`} as CSSProperties}>{char}</span>;}):text;
                if(!/[\p{L}\p{N}]/u.test(token.text))return <span key={j}>{renderText(token.text)}</span>;
                const override=song.readingOverrides?.[wordKey(item,j)],reading=override||token.reading;
                const selected=selectedWord?.lineIndex===i&&selectedWord.tokenIndex===j;
                return <button key={j} className={`lyric-word ${selected?'word-selected':''}`} disabled={locked} aria-label={`查看词语：${token.text}`} aria-pressed={selected} onClick={e=>openWord(i,j,e.currentTarget)}>{displayRubyParts(token.text,reading,{showKana:settings.ruby,showEnglish:settings.englishRuby,englishOverride:song.englishOverrides?.[wordKey(item,j)]}).map((part,k)=>part.reading?<ruby key={k}>{renderText(part.text)}<rt>{part.reading}</rt></ruby>:<span key={k}>{renderText(part.text)}</span>)}</button>;
              })}</span>
              {settings.roman&&visibleRoman&&<button className="line-seek lyric-roman" onClick={()=>selectLine(i)} disabled={locked} aria-label={`通过罗马音定位第 ${i+1} 句`}>{visibleRoman}</button>}
              {settings.translation&&item.translation&&<button className="line-seek lyric-translation" onClick={()=>selectLine(i)} disabled={locked} aria-label={`通过译文定位第 ${i+1} 句`}>{item.translation}</button>}
            </div>
            {active&&<div className="line-actions"><button onClick={()=>loop?.line===i?setLoop(null):loopLine(i)} disabled={locked} className={loop?.line===i?'chosen':''}><Repeat2 size={16}/>{loop?.line===i?'循环中':'循环'}</button><button onClick={()=>speak(i)} disabled={locked}><Volume2 size={16}/>{speaking===i?'停止朗读':'朗读'}</button><button onClick={()=>void startRecording(i)} disabled={locked}><Mic size={16}/>录制</button><span className="line-duration">{((item.end-item.time)/speed).toFixed(1)}s</span></div>}
          </article>;
        })}</div>
        <div className="lyrics-end">{song.lines.length>0&&<>每一次开口，都是一点进步 <span>✦</span></>}</div>
      </div>

      {showTake&&pendingTake&&<div className="recording-card"><button className="card-close" onClick={()=>setShowTake(false)} aria-label="收起录音回听"><X size={17}/></button><div className="record-card-title"><Mic size={18}/><strong>录制完成</strong><span>听听这一次的自己</span></div><TakePlayer take={pendingTake} onSave={()=>void saveTake()}/><div className="record-footer"><label>倒计时 <select value={settings.countdown} onChange={e=>setSetting('countdown',Number(e.target.value))}>{[0,1,2,3,5].map(n=><option key={n} value={n}>{n} 秒</option>)}</select></label><Pill active onClick={()=>{setShowTake(false);void startRecording(undefined,{start:pendingTake.start,end:pendingTake.end});}}><RotateCcw size={15}/>重新录制</Pill></div></div>}
      {locked&&<div className="record-live"><span className="record-dot"/><strong>{counting!==null?`准备录音 · ${counting > 0 ? counting+' 秒' : '正在准备'}`:`正在录音 ${formatTime(recordSeconds,true)}`}</strong><div className="mic-meter"><span style={{width:`${Math.max(5,micLevel*100)}%`}}/></div><button onClick={stopRecording}><Square size={14}/>停止</button></div>}

      <footer className={`player ${collapsed?'collapsed':''}`}>
        <button className="main-play" onClick={()=>void togglePlay()} disabled={locked} aria-label={playing||loopWaiting?'暂停':'播放'}>{playing||loopWaiting?<Pause size={26} fill="currentColor"/>:<Play size={27} fill="currentColor"/>}</button>
        <button className="track-prev icon-button" title="上一首" disabled={locked} onClick={()=>advanceTrack(false,-1)}><SkipBack size={20}/></button><button className="track-next icon-button" title="下一首" disabled={locked} onClick={()=>advanceTrack(false,1)}><SkipForward size={20}/></button>
        <button className="collapse-player icon-button" onClick={()=>setCollapsed(!collapsed)} title={collapsed?'展开控制台':'收起控制台'}>{collapsed?<ChevronUp size={19}/>:<ChevronDown size={19}/>}</button>
        <div className="timeline-meta"><span>{formatTime(time)}</span><span className="timeline-title">{loopWaiting?'循环间隔 · 0.5 秒':loop?<><Repeat2 size={13}/>{formatTime(loop.start,true)} — {formatTime(loop.end,true)} · 间隔 0.5s</>:playing?'正在播放':'准备好，就开始吧'}</span><span>{formatTime(duration)}</span></div>
        <PracticeTimeline time={time} duration={duration} loop={loop} disabled={locked} onSeek={seek} onLoopChange={adjustLoop} onEditStart={beginLoopEdit} onEditEnd={finishLoopEdit}/>
        {!collapsed&&<div className="player-controls">
          <div className="speed-control"><span className="control-label">速度</span><div><div className="speed-presets">{SPEEDS.map(n=><button key={n} className={speed===n?'selected':''} onClick={()=>setSpeed(n)} disabled={locked}>{n}x</button>)}</div><input type="range" min={0} max={2} step={1} value={SPEEDS.findIndex(n=>n===speed)} onChange={e=>setSpeed(SPEEDS[Number(e.target.value)]||1)} disabled={locked} aria-label="播放速度" aria-valuetext={`${speed} 倍速`} list="speed-stops"/><datalist id="speed-stops"><option value="0"/><option value="1"/><option value="2"/></datalist></div></div>
          <div className="transport-actions"><Pill active={!!loop} onClick={()=>{setDraftStart(loop?.start??lineRange(currentIndex).start);setDraftEnd(loop?.end??lineRange(currentIndex).end);setLoopPanel(!loopPanel);}} disabled={locked}><Repeat2 size={16}/>片段循环</Pill><div className="record-buttons"><Pill active={recording} onClick={()=>locked?stopRecording():void startRecording()}><Mic size={17}/>{recording?'停止录制':counting!==null?'取消倒计时':'录制'}</Pill><button className="history-button" title="录音记录" onClick={()=>{if(pendingTake){setShowTake(!showTake);}else setModal('history');}} disabled={locked}><History size={17}/>{pendingTake&&<span/>}</button></div><div className="volume-control"><button className="icon-button" onClick={()=>setVolume(volume?0:.8)} title={volume?'静音':'取消静音'}>{volume?<Volume2 size={20}/>:<VolumeX size={20}/>}</button><div className="volume-popover"><input type="range" min={0} max={1} step={.01} value={volume} onChange={e=>setVolume(Number(e.target.value))} aria-label="音量" aria-valuetext={`${Math.round(volume*100)}%`}/></div></div></div>
          <Pill active={settings.autoScroll} onClick={()=>setSetting('autoScroll',!settings.autoScroll)}><Link2 size={15}/>自动滚动</Pill>
          <div className="pitch-control"><button onClick={()=>setPitch(Math.max(-12,pitch-1))} disabled={locked||pitch<=-12}>降调<ArrowDown size={14}/></button><button className="pitch-number" onClick={()=>setPitch(0)} title="重置为原调" disabled={locked}>{pitch>0?'+':pitch<0?'':'±'}{pitch}</button><button onClick={()=>setPitch(Math.min(12,pitch+1))} disabled={locked||pitch>=12}><ArrowUp size={14}/>升调</button></div>
          <div className="mix-control" title={song.accompaniment?'原曲与独立伴奏混合':'基础中置人声消音，效果随音源变化；可在设置中导入独立伴奏'}><span>人声</span><input type="range" min={0} max={1} step={.01} value={mix} onChange={e=>setMix(Number(e.target.value))} aria-label="人声伴奏混合"/><span>伴奏</span>{!song.accompaniment&&<small>基础消音</small>}</div>
          <Pill onClick={openSettings} disabled={locked}><FileText size={15}/>歌词<ChevronDown size={14}/></Pill>
        </div>}
        <div className="queue-bar"><button onClick={()=>setModal('playlists')} disabled={locked}><ListMusic size={16}/><span>{queue.ids.includes(song.id)?queue.name:'当前歌曲'}</span></button><select aria-label="歌单播放模式" value={playMode} disabled={locked} onChange={e=>{setPlayMode(e.target.value as keyof typeof PLAY_MODES);setQueue(q=>({...q,history:[],remaining:[]}));}}>{Object.entries(PLAY_MODES).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select><button className={desktop.active?'active':''} disabled={desktop.pending} onClick={()=>void desktop.toggle()}><Monitor size={16}/>{desktop.active?'关闭桌面歌词':'桌面歌词'}</button>{desktop.active&&<button onClick={()=>void desktop.reveal()}>解锁歌词</button>}<button onClick={openSettings} disabled={locked} title="桌面歌词设置"><SlidersHorizontal size={14}/>桌面设置</button></div>
        <div className="player-footnote"><span><Keyboard size={12}/>空格 播放 / 暂停<span>← → 快进 / 后退</span><span>R 录音</span></span><span>慢慢唱，唱成自己的样子。</span></div>
      </footer>
    </main>

    {selectedWord&&selectedLine&&selectedToken&&!modal&&<WordPopup key={selectedKey} token={selectedToken} override={song.readingOverrides?.[selectedKey]} language={japaneseSong?'ja':/[\u4e00-\u9fff]/.test(selectedToken.text)?'zh-CN':'en'} lineTranslation={selectedLine.translation} anchor={selectedWord.anchor} speaking={wordSpeaking} onClose={()=>{setSelectedWord(null);cancelSpeech();}} onSave={saveReading} englishOverride={song.englishOverrides?.[selectedKey]} onSaveEnglish={saveEnglish} onSpeak={()=>wordSpeaking?cancelSpeech():speakText(readingFor(selectedToken,song.readingOverrides?.[selectedKey]),japaneseSong?'ja-JP':/[\u4e00-\u9fff]/.test(selectedToken.text)?'zh-CN':'en-US','word')}/>}

    {loopPanel&&<div className="loop-popover"><div className="popover-heading"><strong><Repeat2 size={17}/>片段循环</strong><button className="icon-button" onClick={()=>setLoopPanel(false)} title="关闭"><X size={16}/></button></div><div className="range-fields"><label>A · 开始（秒）<input type="number" min={0} max={duration} step={.1} value={draftStart.toFixed(1)} onChange={e=>setDraftStart(Number(e.target.value))}/></label><label>B · 结束（秒）<input type="number" min={0} max={duration} step={.1} value={draftEnd.toFixed(1)} onChange={e=>setDraftEnd(Number(e.target.value))}/></label></div><div className="loop-shortcuts"><button onClick={()=>setDraftStart(time)}>当前时间设为 A</button><button onClick={()=>setDraftEnd(time)}>当前时间设为 B</button></div><div className="popover-actions"><Pill onClick={()=>{setLoop(null);setLoopPanel(false);}}>关闭循环</Pill><Pill active onClick={()=>{if(draftStart<0||draftEnd>duration||draftEnd-draftStart<.2){notify('请选择有效片段：结束需晚于开始，且在音频范围内。');return;}setLoop({start:draftStart,end:draftEnd});seek(draftStart);setLoopPanel(false);}}><Check size={15}/>开始循环</Pill></div></div>}
    {toast&&<div className="toast" role="status"><Check size={17}/><span>{toast}</span><button onClick={()=>setToast('')} aria-label="关闭提示"><X size={15}/></button></div>}

    {modal&&<div className="modal-backdrop" onClick={closeModal}><section className={`modal modal-${modal}`} role="dialog" aria-modal="true" aria-label={{import:'导入歌曲',library:'我的曲库',settings:'歌曲与歌词设置',history:'练习记录',help:'使用说明',ktv:'合成 KTV 视频',words:'逐字歌词',playlists:'歌单管理'}[modal]} onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="eyebrow">QINGCHANG STUDIO</span><h2>{{import:'把喜欢的歌带进来',library:'我的曲库',settings:'让练习更适合你',history:'每一次开口，都值得留住',help:'欢迎来到轻唱',ktv:'制作你的 KTV 视频',words:'逐字歌词与时间轴',playlists:'把喜欢的歌放在一起'}[modal]}</h2></div><button className="icon-button" onClick={closeModal} disabled={busy} title="关闭窗口"><X size={22}/></button></div>
      {modal==='import'&&<><div className="tabs"><button className={importTab==='netease'?'selected':''} onClick={()=>{setImportTab('netease');setImportError('');}} disabled={busy}><Music2 size={17}/>网易云导入</button><button className={importTab==='local'?'selected':''} onClick={()=>{setImportTab('local');setImportError('');}} disabled={busy}><Upload size={17}/>本地音频</button></div>{importTab==='netease'?<><p className="modal-intro">粘贴歌曲链接或 ID，连同时间轴歌词一起导入。也可以搜索歌名或歌手。</p><label className="field-label">歌曲链接 / ID / 搜索关键词</label><div className="search-field"><Search size={19}/><input value={input} onChange={e=>setInput(e.target.value)} placeholder="例如：网易云歌曲分享链接" onKeyDown={e=>{if(e.key==='Enter'&&!busy&&input.trim())void (/^\d+$|https?:/.test(input)?importNetease():searchSongs());}} disabled={busy}/></div><div className="import-actions"><Pill onClick={()=>void searchSongs()} disabled={busy||!input.trim()}><Search size={16}/>搜索歌曲</Pill><Pill active onClick={()=>void importNetease()} disabled={busy||!input.trim()}>{busy?<LoaderCircle className="spin" size={16}/>:<Plus size={16}/>}导入链接 / ID</Pill></div>{results.length>0&&<div className="search-results">{results.map(s=><button key={s.id} onClick={()=>void importNetease(s.id)} disabled={busy}><span className="mini-art"><Music2 size={18}/></span><span><strong>{s.title}</strong><small>{s.artist} · {s.album}</small></span><span>{formatTime(s.duration)}</span><Plus size={17}/></button>)}</div>}<details className="advanced"><summary>可选：使用我的网易云账号权限</summary><p>填入本人账号的 Cookie，或在项目 .env 设置 NETEASE_COOKIE。此处输入仅用于本次请求，不保存到曲库。音源以账号实际播放权限为准。</p><textarea value={cookie} onChange={e=>setCookie(e.target.value)} placeholder="MUSIC_U=…; __csrf=…" autoComplete="off" spellCheck={false}/></details><div className="import-note"><Headphones size={17}/><p>支持逐句 LRC、逐字 YRC、译文与罗马音。若只返回试听或没有音源，可继续添加本地音频。</p></div></>:<><label className="upload-zone"><Upload size={28}/><strong>{localAudio?.name||'选择本地歌曲音频'}</strong><span>MP3 / WAV / M4A / OGG · 最大 150 MB</span><input type="file" accept="audio/*" hidden onChange={e=>{setLocalAudio(e.target.files?.[0]||null);if(e.target.files?.[0])setLocalTitle(e.target.files[0].name.replace(/\.[^.]+$/,''));}} disabled={busy}/></label><label className="field-label">歌曲名称<input className="text-input" value={localTitle} onChange={e=>setLocalTitle(e.target.value)} placeholder="给这首歌起个名字"/></label><LyricsEditor lrc={lrc} setLrc={setLrc} translation={translation} setTranslation={setTranslation} roman={roman} setRoman={setRoman}/><div className="import-actions"><Pill active onClick={()=>void importLocal()} disabled={busy||!localAudio}>{busy?<LoaderCircle className="spin" size={16}/>:<Plus size={16}/>}添加到曲库</Pill></div></>}{importError&&<p className="form-error" role="alert">{importError}</p>}</>}
      {modal==='words'&&<WordTimingPanel song={song} duration={duration} offset={settings.offset} time={time} playing={playing} currentIndex={currentIndex} getTime={()=>engine.main.currentTime+settings.offset+(song.audioStart||0)} onSeek={value=>seek(value-lyricOffset)} onPlay={()=>void togglePlay()} onPause={pausePlayback} onSaveLine={saveWordLine} onGenerated={saveGeneratedWords} onBusyChange={setBusy}/>}
      {modal==='ktv'&&<KtvPanel song={song} duration={duration} settings={settings} onBusyChange={setBusy}/>}
      {modal==='playlists'&&<PlaylistPanel playlists={availablePlaylists} songs={songs} onSave={savePlaylist} onDelete={deletePlaylist} onPlay={playPlaylist} onError={notify}/>}
      {modal==='library'&&<><p className="modal-intro">歌曲和歌词保存在此浏览器，打开就能继续练习。</p><div className="library-list">{songs.length?songs.map(s=><div className="library-row" key={s.id}><span className="mini-art"><Music2 size={20}/></span><button onClick={()=>{setSong(s);setModal(null);}}><strong>{s.title}</strong><small>{s.artist} · {s.lines.length} 句{s.preview?' · 试听':''}</small></button><button className="icon-button danger" title="从曲库移除" onClick={()=>void deleteSong(s.id)}><Trash2 size={17}/></button></div>):<div className="empty-state"><Library size={36}/><h3>你的曲库，等着第一首歌</h3><p>添加一首喜欢的歌，让练习开始。</p></div>}</div><Pill active onClick={()=>{setImportError('');setModal('import');}}><Plus size={16}/>导入歌曲</Pill></>}
      {modal==='settings'&&<><div className="settings-group"><h3>歌词显示</h3><div className="toggle-options">{([['ruby','日语注音'],['englishRuby','片假名英文'],['roman','罗马音'],['translation','中文译文'],['wordSweep','逐字滚动'],['autoScroll','自动滚动']] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={settings[key]} onChange={e=>setSetting(key,e.target.checked)}/><span>{label}</span></label>)}</div><label className="offset-field">歌词时间微调 <input type="number" min={-30} max={30} step={.1} value={settings.offset} onChange={e=>setSetting('offset',Math.max(-30,Math.min(30,Number(e.target.value))))}/> 秒 <small>正值让歌词提前；改变后片段循环会重置</small></label></div><div className="settings-group" id="desktop-settings"><h3>桌面歌词</h3><label className="offset-field">配色 <select aria-label="桌面歌词配色" value={settings.desktopTheme} onChange={e=>setSetting('desktopTheme',getDesktopTheme(e.target.value).id)}>{desktopThemes.map(theme=><option key={theme.id} value={theme.id}>{theme.name}</option>)}</select><span className="desktop-theme-swatch" aria-hidden="true" style={{background:getDesktopTheme(settings.desktopTheme).active}}/></label><label className="offset-field">显示方式 <select aria-label="桌面歌词显示方式" value={settings.desktopLayout} onChange={e=>setSetting('desktopLayout',e.target.value as 'single'|'dual')}><option value="single">单行显示</option><option value="dual">双行显示 · 左上 / 右下</option></select></label><div className="toggle-options"><label><input type="checkbox" checked={settings.desktopTranslation} onChange={e=>setSetting('desktopTranslation',e.target.checked)}/><span>桌面歌词显示译文</span></label></div></div><div className="settings-group"><h3>音频与伴奏</h3><div className="file-actions"><label className="pill"><Upload size={16}/>{song.audio?'更换歌曲音频':'添加歌曲音频'}<input type="file" hidden accept="audio/*" onChange={e=>{if(e.target.files?.[0])void attachFile(e.target.files[0]);e.target.value='';}}/></label><label className="pill"><Music2 size={16}/>{song.accompaniment?'更换独立伴奏':'添加独立伴奏'}<input type="file" hidden accept="audio/*" onChange={e=>{if(e.target.files?.[0])void attachFile(e.target.files[0],true);e.target.value='';}}/></label>{song.accompaniment&&<button className="text-link" onClick={()=>void persistSong({...song,accompaniment:undefined})}>移除伴奏</button>}</div><p className="help-text">没有独立伴奏时，滑杆使用 L−R 中置人声消音，可能同时削弱部分乐器。导入与原曲同起点的独立伴奏可以获得更好的效果。</p></div><div className="settings-group"><h3>录音</h3><label className="offset-field">开始前倒计时 <select value={settings.countdown} onChange={e=>setSetting('countdown',Number(e.target.value))}>{[0,1,2,3,5].map(n=><option key={n} value={n}>{n} 秒</option>)}</select><small>录音只收麦克风；戴上耳机，回听更清楚。</small></label></div><details className="lyrics-editor-details"><summary>导入或编辑时间轴歌词</summary><LyricsEditor lrc={lrc} setLrc={setLrc} translation={translation} setTranslation={setTranslation} roman={roman} setRoman={setRoman}/><div className="import-actions"><Pill onClick={()=>download(new Blob([lrc],{type:'text/plain;charset=utf-8'}),`${song.title}.lrc`)}><Download size={16}/>导出 LRC</Pill><Pill active onClick={()=>void updateLyrics()} disabled={busy||!lrc.trim()}>{busy?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>}应用歌词</Pill></div></details>{importError&&<p className="form-error" role="alert">{importError}</p>}</>}
      {modal==='history'&&<><p className="modal-intro">录音留在本地，可以回听、下载或移除。</p>{pendingTake&&<div className="unsaved-take"><span>本次录音尚未保存</span><TakePlayer take={pendingTake} onSave={()=>void saveTake()}/></div>}{takes.length?<div className="history-list">{takes.slice().sort((a,b)=>b.created-a.created).map(t=><div key={t.id}><span className="take-date">{new Date(t.created).toLocaleString('zh-CN')}</span><TakePlayer take={t} onDelete={()=>void remove('takes',t.id).then(()=>setTakes(p=>p.filter(x=>x.id!==t.id))).catch(()=>notify('删除录音失败。'))}/></div>)}</div>:!pendingTake&&<div className="empty-state"><Mic size={38}/><h3>听见自己的进步</h3><p>点击歌词下方「录制」，完成一句跟唱。<br/>录音完成后，记得点击保存。</p></div>}</>}
      {modal==='help'&&<><p className="modal-intro">听一句，唱一句。给每次练习留一点耐心。</p><div className="help-steps"><div><span>01</span><h3>带来一首歌</h3><p>导入网易云歌曲链接或 ID，也可以添加本地音频与 LRC。日语歌词会自动补充注音，罗马音优先使用网易云提供的版本。</p></div><div><span>02</span><h3>找到你的节奏</h3><p>点击词语查看发音和中文词义；点击时间、罗马音或译文定位该句，用「循环」反复练习，每次结束后停顿 0.5 秒。速度从左到右为 1×、0.75×、0.5× 三档，升降调支持 ±12 半音。片段循环可以手动设置 A / B 点。</p></div><div><span>03</span><h3>听听自己的声音</h3><p>允许浏览器使用麦克风，倒计时后跟唱。逐句录音会在句末自动停止；完成后可回听、保存和下载。朗读使用系统语音，日语需要安装日语语音包。</p></div></div><div className="keyboard-list"><span><kbd>Space</kbd>播放 / 暂停</span><span><kbd>←</kbd><kbd>→</kbd>跳转 5 秒</span><span><kbd>L</kbd>逐句循环</span><span><kbd>R</kbd>开始 / 停止录音</span><span><kbd>Esc</kbd>关闭弹窗 / 取消倒计时</span></div><p className="help-text">曲库和录音保存在当前浏览器的 IndexedDB，清理站点数据会移除它们。重要录音请下载保存。示例音频是本地生成的原创练习旋律，不含真人歌唱。</p><p className="help-text">英文标注词典：<a href="https://www.edrdg.org/wiki/JMdict-EDICT_Dictionary_Project.html" target="_blank" rel="noreferrer">JMdict · © EDRDG / J. Breen</a> · <a href="https://www.edrdg.org/edrdg/licence.html" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></p></>}
    </section></div>}
  </div>;
}

function LyricsEditor({lrc,setLrc,translation,setTranslation,roman,setRoman}:{lrc:string;setLrc:(v:string)=>void;translation:string;setTranslation:(v:string)=>void;roman:string;setRoman:(v:string)=>void}) {
  const field=(label:string,value:string,setter:(v:string)=>void,placeholder:string)=><div className="lyrics-editor-field"><div><label className="field-label">{label}</label><label className="text-link"><Upload size={13}/>选择 LRC 文件<input type="file" accept=".lrc,.txt" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void file.text().then(text=>setter(text.replace(/^\uFEFF/,'')));e.target.value='';}}/></label></div><textarea value={value} onChange={e=>setter(e.target.value)} placeholder={placeholder} spellCheck={false}/></div>;
  return <div className="lyrics-editor">{field('时间轴歌词（可选）',lrc,setLrc,'[00:00.00]第一句歌词\n[00:06.00]第二句歌词')}<details><summary>译文与罗马音（可选）</summary>{field('时间轴译文',translation,setTranslation,'[00:00.00]第一句译文')}{field('时间轴罗马音',roman,setRoman,'[00:00.00]romaji lyrics')}</details><p className="help-text">支持多时间标签、毫秒时间和 offset。日语注音自动生成；歌词请使用 UTF-8 编码。</p></div>;
}





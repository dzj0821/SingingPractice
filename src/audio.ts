import {registerPlaybackStopper} from './playback-safety.mjs';
import { SoundTouchNode } from '@soundtouchjs/audio-worklet';
import processorUrl from '@soundtouchjs/audio-worklet/processor?url';
/** One audio clock: HTMLMediaElement is the authority for lyrics, loops, and recordings. */
export class PracticeAudio {
  readonly main = new Audio();
  readonly stem = new Audio();
  private context?: AudioContext;
  private mainNode?: SoundTouchNode;
  private stemNode?: SoundTouchNode;
  private original?: GainNode;
  private cancel?: GainNode;
  private stemGain?: GainNode;
  private master?: GainNode;
  private urls: string[] = [];
  private initializing?: Promise<void>;
  private playVersion=0;
  private unregisterSafety=registerPlaybackStopper(()=>this.pause());
  speed = 1; pitch = 0; mix = 0; volume = .8;
  constructor() { this.main.preload='auto'; this.stem.preload='auto'; }
  async init() {
    if (this.context) { await this.context.resume(); return; }
    if (this.initializing) return this.initializing;
    this.initializing = this.setup();
    try { await this.initializing; } finally { this.initializing = undefined; }
  }
  private async setup() {
    const context = new AudioContext();
    try { await SoundTouchNode.register(context, processorUrl); }
    catch(error) { await context.close(); throw error; }
    this.context = context;
    this.master=context.createGain(); this.master.connect(context.destination);
    this.mainNode=new SoundTouchNode({context});
    context.createMediaElementSource(this.main).connect(this.mainNode);
    this.original=context.createGain(); this.mainNode.connect(this.original); this.original.connect(this.master);
    // L-R center cancellation is a basic backing-track aid, not AI stem separation.
    const splitter=context.createChannelSplitter(2), inverse=context.createGain(), sum=context.createGain();
    inverse.gain.value=-1; sum.gain.value=.7;
    this.mainNode.connect(splitter); splitter.connect(sum,0); splitter.connect(inverse,1); inverse.connect(sum);
    this.cancel=context.createGain(); sum.connect(this.cancel); this.cancel.connect(this.master);
    this.stemNode=new SoundTouchNode({context}); context.createMediaElementSource(this.stem).connect(this.stemNode);
    this.stemGain=context.createGain(); this.stemNode.connect(this.stemGain); this.stemGain.connect(this.master);
    this.main.preservesPitch=false; this.stem.preservesPitch=false;
    this.configure(); await context.resume();
  }
  setSource(main?: Blob, stem?: Blob) {
    this.pause(); this.urls.forEach(url=>URL.revokeObjectURL(url)); this.urls=[];
    for(const [element,blob] of [[this.main,main],[this.stem,stem]] as const) {
      element.removeAttribute('src');
      if(blob) { const url=URL.createObjectURL(blob); this.urls.push(url); element.src=url; }
      element.load();
    }
    this.configure();
  }
  configure() {
    this.main.playbackRate=this.speed; this.stem.playbackRate=this.speed;
    for(const node of [this.mainNode,this.stemNode]) if(node) { node.playbackRate.value=this.speed; node.pitchSemitones.value=this.pitch; }
    if(this.master) this.master.gain.value=this.volume;
    if(this.original) this.original.gain.value=1-this.mix;
    if(this.cancel) this.cancel.gain.value=this.stem.hasAttribute('src')?0:this.mix;
    if(this.stemGain) this.stemGain.gain.value=this.stem.hasAttribute('src')?this.mix:0;
  }
  async play() {
    if(!this.main.hasAttribute('src')) throw new Error('请先导入歌曲音频。');
    const version=++this.playVersion;
    await this.init();if(version!==this.playVersion)return;
    if(this.main.readyState<2) await new Promise<void>((resolve,reject)=>{
      const done=()=>{cleanup();resolve();}, fail=()=>{cleanup();if(version!==this.playVersion)resolve();else reject(new Error('音频格式不受支持或已损坏。'));};
      const timer=setTimeout(fail,10000), cleanup=()=>{clearTimeout(timer);this.main.removeEventListener('canplay',done);this.main.removeEventListener('error',fail);};
      this.main.addEventListener('canplay',done);this.main.addEventListener('error',fail);
    });
    if(version!==this.playVersion)return;
    if(this.stem.hasAttribute('src')) { this.stem.currentTime=this.main.currentTime; try { await this.stem.play(); } catch { if(version!==this.playVersion)return;throw new Error('伴奏文件无法播放，请更换音频。'); } }
    if(version!==this.playVersion)return;
    try { await this.main.play(); } catch(e) { if(version!==this.playVersion)return;this.stem.pause(); throw e; }
  }
  pause() { this.playVersion++;this.main.pause(); this.stem.pause(); }
  seek(time:number) {
    this.main.currentTime=Math.max(0,Math.min(time,Number.isFinite(this.main.duration)?this.main.duration:time));
    if(this.stem.hasAttribute('src') && this.stem.readyState>0) this.stem.currentTime=this.main.currentTime;
  }
  syncStem() { if(!this.main.paused && this.stem.hasAttribute('src') && this.stem.readyState>0 && Math.abs(this.stem.currentTime-this.main.currentTime)>.1) this.stem.currentTime=this.main.currentTime; }
  dispose(){this.pause();this.unregisterSafety();this.urls.forEach(url=>URL.revokeObjectURL(url));this.urls=[];void this.context?.close();}
  resetProcessor() { /* Playback stays tied to media position; worklet output has a small DSP latency. */ }
}

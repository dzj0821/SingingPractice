import {Component,type ReactNode} from 'react';
import {stopAllPlayback} from './playback-safety.mjs';
export default class ErrorBoundary extends Component<{children:ReactNode},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(error:unknown){stopAllPlayback();console.error('轻唱界面异常，已停止播放。',error);}
  render(){return this.state.failed?<div className="app-error" role="alert"><h1>界面出现异常，已停止播放</h1><p>歌曲和录音仍保存在本地。请刷新页面后继续。</p><button className="pill active" onClick={()=>location.reload()}>重新打开练习室</button></div>:this.props.children;}
}

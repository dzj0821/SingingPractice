import { useEffect,useRef } from 'react';
import type { KeyboardEvent,PointerEvent } from 'react';
import { moveLoopBoundary,timelineTime } from './loop-range.mjs';
type Range={start:number;end:number;line?:number};
type Edge='start'|'end';
export default function PracticeTimeline({time,duration,loop,disabled,onSeek,onLoopChange,onEditStart,onEditEnd}:{time:number;duration:number;loop:Range|null;disabled:boolean;onSeek:(time:number)=>void;onLoopChange:(range:Range)=>void;onEditStart:()=>void;onEditEnd:()=>void}){
  const track=useRef<HTMLDivElement>(null),drag=useRef<{id:number;edge:Edge}|null>(null);
  const latest=useRef({loop,duration,onLoopChange,onEditEnd});latest.current={loop,duration,onLoopChange,onEditEnd};
  useEffect(()=>()=>{if(drag.current){drag.current=null;latest.current.onEditEnd();}},[]);
  const precise=(seconds:number)=>`${seconds.toFixed(2)} 秒`;
  function change(edge:Edge,value:number){const state=latest.current;if(!state.loop)return;const next=moveLoopBoundary(state.loop,edge,value,state.duration);latest.current={...state,loop:next};state.onLoopChange(next);}
  function down(event:PointerEvent<HTMLButtonElement>,edge:Edge){
    if(disabled||event.button!==0||drag.current)return;event.preventDefault();event.stopPropagation();event.currentTarget.focus();event.currentTarget.setPointerCapture(event.pointerId);drag.current={id:event.pointerId,edge};onEditStart();
  }
  function move(event:PointerEvent<HTMLButtonElement>){const active=drag.current,rect=track.current?.getBoundingClientRect();if(!active||event.pointerId!==active.id||!rect)return;event.preventDefault();change(active.edge,timelineTime(event.clientX,rect.left,rect.width,latest.current.duration));}
  function finish(event:PointerEvent<HTMLButtonElement>){if(drag.current?.id!==event.pointerId)return;drag.current=null;if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);latest.current.onEditEnd();}
  function keyboard(event:KeyboardEvent<HTMLButtonElement>,edge:Edge){
    if(disabled||!loop)return;const step=event.shiftKey?1:.1,current=loop[edge];let value:number;
    if(event.key==='ArrowLeft'||event.key==='ArrowDown')value=current-step;
    else if(event.key==='ArrowRight'||event.key==='ArrowUp')value=current+step;
    else if(event.key==='PageDown')value=current-1;
    else if(event.key==='PageUp')value=current+1;
    else if(event.key==='Home')value=edge==='start'?0:loop.start+.2;
    else if(event.key==='End')value=edge==='start'?loop.end-.2:duration;
    else return;
    event.preventDefault();event.stopPropagation();onEditStart();change(edge,value);latest.current.onEditEnd();
  }
  return <div ref={track} className={`timeline ${loop?'timeline-with-loop':''}`}>
    <div className="timeline-track"><div className="timeline-progress" style={{width:`${duration?time/duration*100:0}%`}}/>{loop&&<div className="timeline-loop" style={{left:`${loop.start/(duration||1)*100}%`,width:`${(loop.end-loop.start)/(duration||1)*100}%`}}/>}</div>
    <input type="range" min={0} max={duration||1} step={.01} value={Math.min(time,duration||1)} onChange={e=>onSeek(Number(e.target.value))} aria-label="播放进度" disabled={disabled}/>
    {loop&&(['start','end'] as const).map(edge=><button key={edge} type="button" role="slider" className={`loop-boundary loop-boundary-${edge}`} style={{left:`${loop[edge]/(duration||1)*100}%`}} aria-label={edge==='start'?'循环开始标志 A':'循环结束标志 B'} aria-orientation="horizontal" aria-valuemin={edge==='start'?0:Math.min(duration,loop.start+.2)} aria-valuemax={edge==='start'?Math.max(0,loop.end-.2):duration} aria-valuenow={loop[edge]} aria-valuetext={precise(loop[edge])} disabled={disabled} title={`${edge==='start'?'A · 开始':'B · 结束'} ${precise(loop[edge])}，拖动调整；方向键微调`} onPointerDown={e=>down(e,edge)} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={e=>keyboard(e,edge)}><span>{edge==='start'?'A':'B'}</span></button>)}
  </div>;
}

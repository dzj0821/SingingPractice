export function moveLoopBoundary(range,edge,value,duration){
  if(!Number.isFinite(value)||!Number.isFinite(duration)||duration<=0)return range;
  const gap=Math.min(.2,duration),end=Math.min(duration,Math.max(gap,range.end));
  const start=Math.min(end-gap,Math.max(0,range.start));
  const result=edge==='start'?{start:Math.max(0,Math.min(value,end-gap)),end}:{start,end:Math.min(duration,Math.max(value,start+gap))};
  return {start:Math.round(result.start*1000)/1000,end:Math.round(result.end*1000)/1000};
}
export function timelineTime(clientX,left,width,duration){
  return width>0?Math.max(0,Math.min(1,(clientX-left)/width))*duration:0;
}

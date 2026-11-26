/** Preserve the original lyric parity when the bridge sends a moving slice. */
export function desktopSlots(lines,time,firstIndex=0,layout='dual'){
  if(!lines.length)return [];
  const index=Math.max(0,lines.findLastIndex(line=>line.time<=time));
  const current={line:lines[index],active:true,slot:layout==='single'?0:(firstIndex+index)%2};
  if(layout==='single'||!lines[index+1])return [current];
  return [current,{line:lines[index+1],active:false,slot:1-current.slot}].sort((a,b)=>a.slot-b.slot);
}

const stoppers=new Set();
export function registerPlaybackStopper(stop){stoppers.add(stop);return()=>stoppers.delete(stop);}
export function stopAllPlayback(){for(const stop of [...stoppers])try{stop();}catch{/* One failed cleanup must not leave another source playing. */}}
/** A service check runs outside React rendering, so it survives a failed UI. */
export function monitorPlayback({isPlaying,check,onLost,interval=3000,schedule=setInterval,cancel=clearInterval}){
  let failures=0,busy=false,closed=false;
  const tick=async()=>{
    if(closed||busy)return;
    if(!isPlaying()){failures=0;return;}
    busy=true;
    try{if(!await check())throw new Error('unavailable');failures=0;}
    catch{if(!closed&&isPlaying()&&++failures>=2){failures=0;onLost();}}
    finally{busy=false;}
  };
  const timer=schedule(()=>void tick(),interval);
  return()=>{closed=true;cancel(timer);};
}

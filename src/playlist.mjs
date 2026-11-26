export const ALL_SONGS_ID='builtin:all';
export function allSongsPlaylist(songs){return {id:ALL_SONGS_ID,name:'全部歌曲',songIds:songs.map(song=>song.id),created:0,updated:0,builtin:true};}
export const PLAY_MODES = { sequence:'顺序播放', list:'列表循环', single:'单曲循环', shuffle:'随机播放' };
export function normalizeQueue(value) {
  return {ids:[...new Set(Array.isArray(value?.ids)?value.ids.filter(id=>typeof id==='string'):[])], name:typeof value?.name==='string'?value.name:'当前播放', playlistId:typeof value?.playlistId==='string'?value.playlistId:'', history:[], remaining:[]};
}
/** Shuffle uses a bag: every playable track is visited before the next cycle. */
export function advanceQueue(queue, current, mode, {automatic=false, direction=1, random=Math.random}={}) {
  const ids=queue.ids, index=ids.indexOf(current);
  if(!ids.length)return {queue,id:null};
  if(mode==='single'&&automatic)return {queue,id:ids.includes(current)?current:ids[0]};
  if(mode==='shuffle') {
    let history=(queue.history||[]).filter(id=>ids.includes(id));
    let remaining=(queue.remaining||[]).filter(id=>ids.includes(id)&&id!==current);
    if(direction<0&&history.length) {
      const id=history.pop();return {id,queue:{...queue,history,remaining:[current,...remaining.filter(x=>x!==current)]}};
    }
    if(!remaining.length)remaining=ids.filter(id=>id!==current);
    const chosen=remaining.length?remaining.splice(Math.min(remaining.length-1,Math.floor(random()*remaining.length)),1)[0]:ids[0];
    if(current&&ids.includes(current))history=[...history,current].slice(-200);
    return {id:chosen,queue:{...queue,history,remaining}};
  }
  if(automatic&&mode==='sequence'&&index===ids.length-1)return {queue,id:null};
  return {queue,id:ids[index<0?(direction<0?ids.length-1:0):(index+direction+ids.length)%ids.length]};
}

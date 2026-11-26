import type { Song, Take, Playlist } from './types';
const dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('qingchang-practice', 2);
  request.onupgradeneeded = () => { for(const name of ['songs','takes','playlists'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name,{keyPath:'id'}); };
  request.onsuccess = () => {request.result.onversionchange=()=>request.result.close();resolve(request.result);};
  request.onerror = () => reject(request.error);
  request.onblocked=()=>reject(new Error('请关闭其他轻唱页面后刷新，以升级歌单数据库。'));
});
export async function all<T>(store: 'songs' | 'takes' | 'playlists'): Promise<T[]> {
  const db = await dbPromise;
  return new Promise((resolve, reject) => { const req = db.transaction(store).objectStore(store).getAll(); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}
export async function put(store: 'songs' | 'takes' | 'playlists', data: Song | Take | Playlist) {
  const db = await dbPromise;
  return new Promise<void>((resolve, reject) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(data); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
}
export async function remove(store: 'songs' | 'takes' | 'playlists', id: string) {
  const db = await dbPromise;
  return new Promise<void>((resolve, reject) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
}
/** Remove a library song and its playlist references in the same transaction. */
export async function removeSongWithPlaylists(id:string):Promise<Playlist[]> {
  const db=await dbPromise;
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['songs','playlists'],'readwrite');const updated:Playlist[]=[];
    tx.objectStore('songs').delete(id);const store=tx.objectStore('playlists');const req=store.getAll();
    req.onsuccess=()=>{for(const p of req.result as Playlist[])if(p.songIds.includes(id)){const next={...p,songIds:p.songIds.filter(x=>x!==id),updated:Date.now()};store.put(next);updated.push(next);}};
    tx.oncomplete=()=>resolve(updated);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = name.replace(/[<>:"/\\|?*]/g, '_'); anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

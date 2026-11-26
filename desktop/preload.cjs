const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktopLyrics',{
  drag:start=>ipcRenderer.send('lyrics-drag',start===true),
  configure:options=>{if(options&&['single','dual'].includes(options.layout)&&typeof options.translation==='boolean')ipcRenderer.send('lyrics-configure',{layout:options.layout,translation:options.translation});},
  getState:()=>ipcRenderer.invoke('lyrics-state'),
  action:action=>{if(['lock','close','show'].includes(action))ipcRenderer.send('lyrics-action',action);},
  onLock:callback=>{const listener=(_,locked)=>callback(locked);ipcRenderer.on('lyrics-lock',listener);return()=>ipcRenderer.removeListener('lyrics-lock',listener);}
});

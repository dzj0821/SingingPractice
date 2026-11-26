const {app,BrowserWindow,ipcMain,Tray,Menu,nativeImage,globalShortcut,screen}=require('electron');
const {join}=require('node:path');const fs=require('node:fs');const {overlaySize}=require('./layout.cjs');
const url=process.argv[2];let parsed;try{parsed=new URL(url);}catch{process.exit(1);}
if(parsed.hostname!=='127.0.0.1'||parsed.protocol!=='http:'||parsed.searchParams.get('desktop')!=='1')process.exit(1);
app.setName('轻唱桌面歌词');app.setPath('userData',join(app.getPath('appData'),'QingchangDesktopLyrics'));
let win,tray,locked=false,saveTimer,dragTimer,shortcut='',fixedSize;let prefs={};
const prefsFile=join(app.getPath('userData'),'window.json');try{const saved=JSON.parse(fs.readFileSync(prefsFile,'utf8'));if(saved&&typeof saved==='object')prefs=saved;}catch{}
function persist(){if(!win||win.isDestroyed())return;try{const {x,y}=win.getBounds();fs.mkdirSync(app.getPath('userData'),{recursive:true});fs.writeFileSync(prefsFile,JSON.stringify({position:{x,y}}));}catch{}}
function save(){clearTimeout(saveTimer);saveTimer=setTimeout(persist,250);}
function stopDrag(){clearInterval(dragTimer);dragTimer=null;save();}
function place(x,y){win.setBounds({x:Math.round(x),y:Math.round(y),width:fixedSize.width,height:fixedSize.height});}
function lock(value){if(value)stopDrag();locked=value;win.setIgnoreMouseEvents(value,{forward:true});win.webContents.send('lyrics-lock',locked);menu();}
function show(){lock(false);win.show();win.focus();}
function menu(){tray?.setContextMenu(Menu.buildFromTemplate([{label:'显示并解锁歌词',click:show},{label:'鼠标穿透',type:'checkbox',checked:locked,click:()=>lock(!locked)},{type:'separator'},{label:'退出桌面歌词',click:()=>app.quit()}]));}
app.whenReady().then(async()=>{
  const area=screen.getPrimaryDisplay().workArea;fixedSize=overlaySize('dual',true,area.width);
  const p=prefs.position||prefs.bounds;const visible=p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&screen.getAllDisplays().some(d=>p.x>=d.workArea.x&&p.x<d.workArea.x+d.workArea.width-100&&p.y>=d.workArea.y&&p.y<d.workArea.y+d.workArea.height-40);
  win=new BrowserWindow({...fixedSize,x:visible?Math.round(p.x):Math.round(area.x+(area.width-fixedSize.width)/2),y:visible?Math.round(p.y):area.y+area.height-fixedSize.height-30,frame:false,thickFrame:false,transparent:true,backgroundColor:'#00000000',resizable:false,maximizable:false,minimizable:false,fullscreenable:false,alwaysOnTop:true,skipTaskbar:true,title:'轻唱桌面歌词',show:false,webPreferences:{preload:join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
  win.setAlwaysOnTop(true,'screen-saver');win.setMenu(null);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(e,target)=>{if(target!==url)e.preventDefault();});win.webContents.session.setPermissionRequestHandler((_,__,callback)=>callback(false));
  win.webContents.on('zoom-changed',()=>win.webContents.setZoomFactor(1));
  win.webContents.on('before-input-event',(event,input)=>{if((input.control||input.meta)&&['+','-','=','0'].includes(input.key))event.preventDefault();});
  win.on('move',save);win.on('closed',()=>app.quit());win.on('blur',stopDrag);
  ipcMain.on('lyrics-configure',(event,options)=>{
    if(event.sender!==win.webContents||!options||!['single','dual'].includes(options.layout)||typeof options.translation!=='boolean')return;
    const next=overlaySize(options.layout,options.translation,area.width);
    if(next.width===fixedSize.width&&next.height===fixedSize.height)return;
    stopDrag();fixedSize=next;const {x,y}=win.getBounds();place(x,y);
  });
  ipcMain.on('lyrics-drag',(event,start)=>{
    if(event.sender!==win.webContents||locked)return;stopDrag();if(start!==true)return;
    const pointer=screen.getCursorScreenPoint(),bounds=win.getBounds(),started=Date.now();
    dragTimer=setInterval(()=>{if(win.isDestroyed()||Date.now()-started>15000){stopDrag();return;}const point=screen.getCursorScreenPoint();place(bounds.x+point.x-pointer.x,bounds.y+point.y-pointer.y);},16);
  });
  ipcMain.handle('lyrics-state',event=>event.sender===win.webContents?{locked,shortcut}:null);
  ipcMain.on('lyrics-action',(event,action)=>{if(event.sender!==win.webContents)return;if(action==='lock')lock(!locked);else if(action==='show')show();else if(action==='close')app.quit();});
  const pixels=Buffer.alloc(32*32*4);for(let y=0;y<32;y++)for(let x=0;x<32;x++){const i=(y*32+x)*4;pixels[i]=180;pixels[i+1]=173;pixels[i+2]=18;pixels[i+3]=255;if((x>=14&&x<=17&&y>=5&&y<=23)||(x>=17&&x<=24&&y>=5&&y<=9)||((x-11)**2+(y-24)**2<25)){pixels[i]=255;pixels[i+1]=255;pixels[i+2]=255;}}
  tray=new Tray(nativeImage.createFromBitmap(pixels,{width:32,height:32}));tray.on('double-click',show);menu();
  for(const [key,label] of [['CommandOrControl+Alt+L','Ctrl+Alt+L'],['CommandOrControl+Alt+Shift+L','Ctrl+Alt+Shift+L']]){if(globalShortcut.register(key,show)){shortcut=label;break;}}
  tray.setToolTip(`轻唱桌面歌词 · ${shortcut?shortcut+' 解锁':'从托盘解锁'}`);
  await win.loadURL(url);win.webContents.setZoomFactor(1);win.showInactive();process.send?.('ready');
});
app.on('before-quit',()=>{clearInterval(dragTimer);clearTimeout(saveTimer);persist();});
app.on('will-quit',()=>globalShortcut.unregisterAll());app.on('window-all-closed',()=>app.quit());
process.on('message',message=>{if(message==='quit')app.quit();});process.on('disconnect',()=>app.quit());

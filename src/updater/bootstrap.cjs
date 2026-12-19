const {app,Notification}=require("electron");
const fs=require("node:fs"),path=require("node:path");
const {execFile}=require("node:child_process");
const root=path.join(path.dirname(process.execPath),"MusicModUpdates");
const state=require("./state.cjs").store(root);
const base=require("./package.json").version;
let selected=base;
try { selected=state.select(base); } catch(e) { state.log("Selection: "+e.message); }
let running=false;
function poll() {
  if(running||!state.enabled()||state.read().trial) return;
  running=true;
  const worker=path.join(process.resourcesPath,"updater","run.cjs");
  execFile(process.execPath,[worker],{
    env:{...process.env,ELECTRON_RUN_AS_NODE:"1"},windowsHide:true,timeout:1200000
  },(error,stdout,stderr)=>{
    running=false;
    if(error) { state.log("Update error: "+(stderr||error.message).slice(0,800)); return; }
    if(stdout.trim()==="READY" && Notification.isSupported()) {
      new Notification({title:"Яндекс Музыка Mod",body:"Версия "+state.read().pending+" готова. Полностью закройте и снова запустите плеер."}).show();
    }
  });
}
let started=false;
app.on("browser-window-created",(_e,window)=>{
  const wc=window.webContents;
  wc.on("did-finish-load",()=>{
    if(started || !wc.getURL().startsWith("music-application://desktop/")) return;
    started=true;
    setTimeout(()=>{
      if(wc.isDestroyed()||wc.isCrashed()) return;
      try { state.confirm(selected); } catch(e) { state.log(e.message); }
      poll();
      setInterval(poll,6*60*60*1000).unref();
    },15000).unref();
  });
});
if(selected===base) require("./index.js");
else {
  state.log("Loading "+selected);
  try {
    require(path.join(root,selected,"index.js"));
    require("./mod-main.cjs");
  } catch(e) {
    state.log("Startup failed: "+e.message);
    throw e;
  }
}

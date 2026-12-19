const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
const {execFileSync}=require("node:child_process");
const {Script}=require("node:vm");
const {pipeline}=require("node:stream/promises");
const {Transform}=require("node:stream");
const yaml=require("js-yaml");
const {store,newer,valid}=require("./state.cjs");
const patchMain=require("../patcher/patch-main.cjs");
const origin="https://music-desktop-application.s3.yandex.net/stable/";
function parse(text) {
  const m=yaml.load(text,{schema:yaml.JSON_SCHEMA});
  const v=m.version;
  if(!valid(v)) throw Error("Unexpected release version");
  const f=m.files.find(x=>x.url==="Yandex_Music_x64_"+v+".exe");
  if(!f || !Number.isSafeInteger(f.size) || f.size<1 || f.size>512*1024*1024 ||
    typeof f.sha512!=="string" || !/^[a-zA-Z0-9+/]{86}==$/.test(f.sha512)) throw Error("Invalid x64 release");
  return {version:v,size:f.size,url:origin+f.url,hash:f.sha512};
}
async function request(url,timeout) {
  const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(timeout),cache:"no-store"});
  if(!r.ok) throw Error("HTTP "+r.status);
  return r;
}
async function download(info,file) {
  const response=await request(info.url,600000);
  let size=0;
  const digest=crypto.createHash("sha512");
  await pipeline(response.body,new Transform({transform(chunk,_,cb) {
    size+=chunk.length;
    if(size>info.size) return cb(Error("Oversized download"));
    digest.update(chunk);
    cb(null,chunk);
  }}),fs.createWriteStream(file,{flags:"wx"}));
  if(size!==info.size || digest.digest("base64")!==info.hash) throw Error("Release checksum mismatch");
}
function verify(file) {
  const ps=path.join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe");
  const check="$s=Get-AuthenticodeSignature -LiteralPath $env:YM_SIGNED_FILE; if($s.Status -ne 'Valid' -or $s.SignerCertificate.GetNameInfo('SimpleName',$false) -ne 'YANDEX LLC'){exit 1};'VALID'";
  const out=execFileSync(ps,["-NoProfile","-NonInteractive","-Command",check],
    {windowsHide:true,timeout:60000,encoding:"utf8",env:{...process.env,PSModulePath:path.join(path.dirname(ps),"Modules"),YM_SIGNED_FILE:file}});
  if(out.trim()!=="VALID") throw Error("Untrusted installer");
}
// Electron exposes ASAR files as virtual directories. Copy only normal entries.
function copy(src,dst) {
  fs.mkdirSync(dst,{recursive:true});
  for(const name of fs.readdirSync(src)) {
    if(/[\\/:]/.test(name)||name==="."||name==="..") throw Error("Invalid archive entry");
    const a=path.join(src,name), b=path.join(dst,name), stat=fs.lstatSync(a);
    if(stat.isDirectory()) copy(a,b);
    else if(stat.isFile()) fs.writeFileSync(b,fs.readFileSync(a));
    else throw Error("Unsupported archive entry");
  }
}
function prepare(archive,base,out,v) {
  const read=(root,name)=>fs.readFileSync(path.join(root,name),"utf8");
  const meta=JSON.parse(read(archive,"package.json"));
  if(meta.version!==v || meta.name!=="YandexMusic" || !["index.js","./index.js"].includes(meta.main))
    throw Error("Incompatible app layout");
  let main=patchMain(read(archive,"index.js"));
  if(!main.includes("electron.app.getAppPath()") || !main.includes("electron.app.getVersion()") ||
    !main.includes('appProtocol:"music-application"')) throw Error("Unsupported client paths");
  main=main.replaceAll("electron.app.getAppPath()","__dirname")
    .replaceAll("electron.app.getVersion()",JSON.stringify(v));
  const preload=read(archive,"preload.js")+"\n"+read(base,"mod-preload.txt");
  new Script(main); new Script(preload);
  fs.mkdirSync(out,{recursive:true});
  copy(path.join(archive,"app"),path.join(out,"app"));
  copy(path.join(archive,"node_modules"),path.join(out,"node_modules"));
  fs.writeFileSync(path.join(out,"index.js"),main);
  fs.writeFileSync(path.join(out,"preload.js"),preload);
  fs.writeFileSync(path.join(out,"package.json"),JSON.stringify({...meta,name:"YandexMusicMod"}));
  const resolve=require("node:module").createRequire(path.join(out,"index.js")).resolve;
  for(const dep of Object.keys(meta.dependencies)) {
    if(!resolve(dep).startsWith(out+path.sep)) throw Error("Missing "+dep);
  }
  const app=path.join(out,"app");
  fs.rmSync(path.join(app,"media","splash_screen"),{recursive:true,force:true});
  const pages=fs.readdirSync(app,{recursive:true}).filter(x=>x.endsWith(".html"));
  if(!pages.includes("index.html")) throw Error("No main page");
  for(const page of pages) {
    const html=read(app,page);
    if(!html.includes("<head>")) throw Error("Unrecognized page "+page);
    fs.writeFileSync(path.join(app,page),html.replace("<head>",'<head><script src="/yandexMusicMod/renderer.js"></script><link rel="stylesheet" href="/yandexMusicMod/renderer.css">'));
  }
  copy(path.join(base,"app","yandexMusicMod"),path.join(app,"yandexMusicMod"));
  fs.writeFileSync(path.join(out,"ready"),v);
  return pages.length;
}
async function check(resources,root) {
  const state=store(root);
  if(!state.enabled()) return;
  fs.mkdirSync(root,{recursive:true});
  const disk=require("original-fs");
  const saved=state.read();
  for(const name of disk.readdirSync(root)) {
    const folder=path.join(root,name);
    const expired=/^build-[a-zA-Z0-9]{6}$/.test(name) && Date.now()-disk.statSync(folder).mtimeMs>3600000;
    const obsolete=valid(name) && state.ready(name) && saved.active &&
      ![saved.active,saved.previous,saved.pending,saved.trial].includes(name);
    if(expired || obsolete) {
      try { disk.rmSync(folder,{recursive:true,force:true}); } catch(e) { state.log("Cleanup: "+e.code); }
    }
  }
  const base=path.join(resources,"app.asar");
  const version=JSON.parse(fs.readFileSync(path.join(base,"package.json"),"utf8")).version;
  const info=parse(await (await request(origin+"latest.yml",30000)).text());
  const s=state.read(), v=info.version;
  const current=s.base===version && state.ready(s.active) && newer(s.active,version)?s.active:version;
  if(!newer(v,current)||s.trial||s.blocked===v||(s.pending===v&&state.ready(v))) {
    state.log("Checked "+v+" / active "+current);
    return;
  }
  const tmp=fs.mkdtempSync(path.join(root,"build-"));
  try {
    const file=path.join(tmp,"official.exe");
    state.log("Downloading "+v);
    await download(info,file);
    verify(file);
    execFileSync(path.join(resources,"updater","7za.exe"),["e",file,"resources\\app.asar","-o"+tmp,"-y"],{windowsHide:true,timeout:120000});
    const out=path.join(tmp,"next");
    const pages=prepare(path.join(tmp,"app.asar"),base,out,v);
    if(!state.enabled() || JSON.stringify(s)!==JSON.stringify(state.read())) return;
    const dest=path.join(root,v);
    if(fs.existsSync(dest)) {
      if([current,s.previous].includes(v)) throw Error("Version in use");
      fs.renameSync(dest,path.join(tmp,"orphan"));
    }
    fs.renameSync(out,dest);
    state.write({base:version,active:current,previous:s.previous,pending:v});
    state.log("Ready "+v+", pages "+pages);
    return v;
  } finally {
    // Electron may hold the archive until this worker exits.
    try { disk.rmSync(tmp,{recursive:true,force:true,maxRetries:2}); }
    catch(e) { state.log("Deferred cleanup: "+e.code); }
  }
}
module.exports={parse,download,verify,prepare,check};

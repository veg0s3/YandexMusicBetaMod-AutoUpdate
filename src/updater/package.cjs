const fs=require("node:fs"),path=require("node:path");
module.exports=function addUpdater(dir) {
  const pkg=path.join(dir,"package.json");
  const meta=JSON.parse(fs.readFileSync(pkg,"utf8"));
  const extra=path.resolve(dir,"../updater");
  fs.mkdirSync(extra,{recursive:true});
  for(const name of ["bootstrap.cjs","state.cjs"]) fs.copyFileSync(path.join(__dirname,name),path.join(dir,name));
  for(const [src,marker,dest] of [["index.js","// yandexMusicMod main.js","mod-main.cjs"],["preload.js","// yandexMusicMod preload.js","mod-preload.txt"]]){
    const source=fs.readFileSync(path.join(dir,src),"utf8");
    const start=source.indexOf(marker);
    if(start<0) throw Error("Missing "+marker);
    fs.writeFileSync(path.join(dir,dest),source.slice(start));
  }
  fs.cpSync(path.join(__dirname,"vendor"),extra,{recursive:true});
  fs.copyFileSync(path.join(__dirname,"run.cjs"),path.join(extra,"run.cjs"));
  require("esbuild").buildSync({entryPoints:[path.join(__dirname,"worker.cjs")],
    platform:"node",target:"node22",external:["original-fs"],bundle:true,outfile:path.join(extra,"worker.cjs")});
  meta.main="./bootstrap.cjs";
  meta.build.extraResources=meta.build.extraResources.filter(r=>r.to!=="updater");
  meta.build.extraResources.push({from:"../updater",to:"updater"});
  fs.writeFileSync(pkg,JSON.stringify(meta,null,2));
};
if(require.main===module) module.exports(path.resolve(process.argv[2]));

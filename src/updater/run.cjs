const path=require("node:path"),fs=require("node:fs");
const root=path.join(path.dirname(process.execPath),"MusicModUpdates");
fs.mkdirSync(root,{recursive:true});
require("./worker.cjs").check(path.dirname(__dirname),root).then(v=>{
  if(v) console.log("READY");
}).catch(e=>{ console.error(e.message);process.exitCode=1; });

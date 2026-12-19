const fs = require("node:fs");
const path = require("node:path");
const valid = v => typeof v === "string" && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v);
function newer(a,b) {
  if (!valid(a) || !valid(b)) return false;
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  return (x[0]-y[0] || x[1]-y[1] || x[2]-y[2]) > 0;
}
function store(root) {
  const file = path.join(root,"state.json");
  const read = () => {
    try { return JSON.parse(fs.readFileSync(file,"utf8")) || {}; } catch { return {}; }
  };
  function write(state) {
    fs.mkdirSync(root,{recursive:true});
    const tmp = file+"."+process.pid;
    fs.writeFileSync(tmp, JSON.stringify(state,null,2));
    fs.renameSync(tmp,file);
  }
  function log(message) {
    try {
      fs.mkdirSync(root,{recursive:true});
      const f=path.join(root,"update.log");
      if(fs.existsSync(f) && fs.statSync(f).size>256000) fs.renameSync(f,f+".old");
      fs.appendFileSync(f,new Date().toISOString()+" "+message+"\n");
    } catch {}
  }
  const enabled = () => !fs.existsSync(path.join(root,"disable-updates.txt"));
  const ready = v => valid(v) && fs.existsSync(path.join(root,v,"ready")) && fs.existsSync(path.join(root,v,"index.js"));
  function select(base) {
    let s=read();
    if (s.base!==base) s={base};
    const rollback=path.join(root,"rollback.txt");
    if (fs.existsSync(rollback) || s.trial) {
      if(s.trial && !fs.existsSync(rollback)) {
        try { process.kill(s.pid,0); return s.trial; } catch {}
      }
      const rejected=s.trial || s.pending || s.active;
      if(!s.trial && !s.pending) s.active=s.previous;
      s={base,active:s.active,blocked:rejected};
      write(s);
      fs.rmSync(rollback,{force:true});
      log("Rolled back "+rejected);
    }
    const current=newer(s.active,base)&&ready(s.active)?s.active:base;
    if(enabled() && newer(s.pending,current) && ready(s.pending)) {
      const trial=s.pending;
      write({...s,active:current,pending:undefined,trial,pid:process.pid});
      log("Trial "+trial);
      return trial;
    }
    return current;
  }
  function confirm(version) {
    const s=read();
    if(s.trial===version && s.pid===process.pid) {
      write({base:s.base,previous:s.active,active:version});
      log("Activated "+version);
    }
  }
  return {read,write,enabled,log,select,confirm,ready};
}
module.exports={store,valid,newer};

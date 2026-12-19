const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {store,newer}=require("./state.cjs");
const {parse,download}=require("./worker.cjs");
const base="5.132.0",v="5.133.0";
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"music-update-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const state=store(root);
  fs.mkdirSync(path.join(root,v));
  for(const name of ["index.js","ready"])fs.writeFileSync(path.join(root,v,name),"");
  state.write({base,active:base,pending:v});
  return {state,root};
}
test("numeric versions and malformed release paths",()=>{
  assert.ok(newer("5.100.0","5.99.0"));
  assert.ok(!newer(v,v));
  assert.ok(!newer("../6.0.0",v));
  assert.throws(()=>parse(JSON.stringify({version:v,files:[{url:"https://example.com/x"}]})));
});
test("promote on successful load, then manual rollback",t=>{
  const {root,state}=fixture(t);
  assert.equal(state.select(base),v);
  state.confirm(v);
  assert.equal(state.select(base),v);
  fs.writeFileSync(path.join(root,"rollback.txt"),"");
  assert.equal(state.select(base),base);
  assert.equal(state.read().blocked,v);
});
test("interrupted trial falls back without retrying",t=>{
  const {state}=fixture(t);
  assert.equal(state.select(base),v);
  state.write({...state.read(),pid:99999999});
  assert.equal(state.select(base),base);
  assert.equal(state.read().blocked,v);
});
test("opt out and incomplete candidate",t=>{
  const {root,state}=fixture(t);
  fs.writeFileSync(path.join(root,"disable-updates.txt"),"");
  assert.equal(state.select(base),base);
  fs.unlinkSync(path.join(root,"disable-updates.txt"));
  fs.unlinkSync(path.join(root,v,"ready"));
  assert.equal(state.select(base),base);
});
test("bad digest rejects download",async t=>{
  const {root}=fixture(t);
  t.mock.method(global,"fetch",async()=>new Response("abc"));
  await assert.rejects(download({size:3,hash:"incorrect"},path.join(root,"sample")),/checksum/);
});
test("incompatible client fails before activation",()=>{
  assert.throws(()=>require("../patcher/patch-main.cjs")(""),/Updater class/);
});

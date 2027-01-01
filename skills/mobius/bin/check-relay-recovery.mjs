// @guards - 隔离目录，实际子进程、状态锁与持久化，不接触真实宿主。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {assignment,canonical,start,transact} from './rotation.mjs';
import {build,plan} from './relay.mjs';
const run=promisify(execFile);
const A='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', B='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mobius-recovery-'));
const child=(program,args)=>run(process.execPath,['--input-type=module','-e',program,...args],
  {cwd:new URL('.',import.meta.url),timeout:12000});
const probe=`
import {claim,verifyClaim} from './relay.mjs';
const [file,raw,observation,mode]=process.argv.slice(1), worker=JSON.parse(raw), prior=JSON.parse(observation);
const sample=async()=>({actor:worker.actor,peer:id=>({id,title:id,runtime:mode==='busy'&&id===worker.actor?'running':'idle',epoch:'1'})});
try {
  const result=mode==='claim'?await claim(file,worker,prior,sample):await verifyClaim(file,worker,prior,true,sample);
  console.log(JSON.stringify(result));
} catch(e) { if(e.code==='EEXIST') console.log('false'); else throw e; }
`;
const file=path.join(dir,'state.json'), side=file+'.relay-'+B+'.json';
const read=name=>JSON.parse(fs.readFileSync(name,'utf8'));
try {
  const state=start(A,B,'recovery'), {ticket}=assignment(state);
  transact(file,()=>state);
  const alias=path.join(dir,'through');
  fs.symlinkSync(dir,alias,process.platform==='win32'?'junction':'dir');
  const linkedPath=path.join(alias,'state.json');
  assert.equal(canonical(linkedPath),canonical(file));
  if(process.platform==='win32') assert.equal(canonical(path.join(dir,'STATE.JSON')),canonical(file));
  const hard=path.join(dir,'hard.json');
  fs.linkSync(file,hard);
  assert.throws(()=>transact(hard,()=>state),/硬链接/);
  assert.throws(()=>transact(file,()=>state),/硬链接/);
  fs.unlinkSync(hard);
  const w={actor:B,pid:process.pid,token:'fixture',run:'worker'};
  const idle=id=>({id,title:id,epoch:'1',runtime:'idle'});
  const armed={ticket,id:'test'};
  const opts={self:idle(B),run:w.run+':'+armed.id,build,armed:ticket};
  let proposal;
  const now=Date.now();
  for(const t of [now-8000,now-4000,now])proposal=plan(state,B,idle(A),proposal,t,8000,opts);
  assert.equal(proposal.mode,'notify');
  const sideState={...w,fast:true,build,enabled:true,selfTitle:B,title:A,peer:A,arm:armed,observation:proposal};
  transact(side,()=>sideState);
  const args=(pathname,observation,mode,worker=w)=>[pathname,JSON.stringify(worker),JSON.stringify(observation),mode];
  const runProbe=async(...inputs)=>JSON.parse((await child(probe,args(...inputs))).stdout);
  assert.equal(await runProbe(file,proposal,'claim',{...w,run:'stale'}),false);
  assert.deepEqual(read(side),sideState);
  const results=await Promise.all([runProbe(file,proposal,'claim'),runProbe(linkedPath,proposal,'claim')]);
  assert.equal(results.filter(Boolean).length,1);
  const reserved=results.find(Boolean);
  assert.equal(read(side).attempts[ticket],'reserved');
  // The child exits just after it obtains the reservation. A restarted worker cannot re-claim.
  assert.equal(await runProbe(file,proposal,'claim'),false);
  assert.equal(await runProbe(file,reserved,'busy'),false);
  transact(side,r=>({...r,arm:null}));
  assert.equal(await runProbe(file,reserved,'final'),false);
  transact(side,r=>({...r,arm:armed}));
  assert.ok(await runProbe(file,reserved,'final'));
  assert.equal(read(side).attempts[ticket],'uncertain');
  assert.equal(await runProbe(file,reserved,'final'),false);
  assert.equal(await runProbe(file,proposal,'claim'),false);
  const other=start(A,B,'other');
  transact(file,()=>other);
  assert.equal(await runProbe(file,reserved,'final'),false);
  assert.deepEqual(read(file),other);
  // Simulate death just before/after the atomic rename in the real writer.
  const original=fs.readFileSync(file,'utf8');
  const next=start(A,B,'replacement');
  const crashWriter=`
import fs from 'node:fs';
import {transact} from './rotation.mjs';
const [file,raw,stage]=process.argv.slice(1), rename=fs.renameSync;
fs.renameSync=(from,to)=>{if(stage==='after')rename(from,to);process.exit(43);};
transact(file,()=>JSON.parse(raw));
`;
  for(const stage of ['before','after']) {
    await assert.rejects(child(crashWriter,[file,JSON.stringify(next),stage]),{code:43});
    if(stage==='before')assert.equal(fs.readFileSync(file,'utf8'),original);
    else assert.deepEqual(read(file),next);
    assert.throws(()=>transact(linkedPath,()=>other),{code:'EEXIST'});
    // We spawned this test child and have its exit status. Never remove a production lock.
    fs.unlinkSync(file+'.lock');
  }
  console.log('PASS Windows aliases/hard links, one cross-process claim, stale worker/ticket, cancellation, reserved/uncertain, crashes before/after rename');
} finally {fs.rmSync(dir,{recursive:true,force:true});}

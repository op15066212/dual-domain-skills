// @guards -   // 新闸门：拒绝固定角色、自审与无对方回执的停工
import assert from 'node:assert/strict';
import {checkStop} from './stop-check.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start, step as apply, transact, assignment } from './rotation.mjs';
import {plan,claim,notify} from './relay.mjs';
const step=(s,actor,cmd,data,now)=>apply(s,actor,cmd,{...data,ticket:assignment(s).ticket},now);

const A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const artifact = { version: 'v1', evidence: 'public Lean path' };
const verdict = { ...artifact, verdict:'revise' };
for(const size of [40,64]) {
  const first=step(start(A,B,'git'),A,'submit',{version:'a'.repeat(size),evidence:'one'});
  const exchanged=step(first,B,'review',{version:'a'.repeat(size),verdict:'pass',evidence:'checked'});
  assert.throws(()=>step(exchanged,B,'submit',{version:'A'.repeat(size),evidence:'two'}),/原产物/);
}
const fresh = start(A,B,'public proof');
// 同一对会话并行处理同名任务，也不能拿到相同的初始票。
const parallel = start(A,B,'public proof');
assert.notEqual(assignment(fresh).ticket,assignment(parallel).ticket);
assert.throws(()=>apply(parallel,A,'submit',{...artifact,ticket:assignment(fresh).ticket}),/票号/);
assert.throws(() => start(A,A,'same agent'), /不同/);
assert.throws(() => step(fresh,B,'submit',artifact), /指定求解人/);
const v1 = step(fresh,A,'submit',artifact);
assert.throws(() => step(v1,A,'review',verdict), /自审/);
assert.throws(() => step(v1,B,'review',{ ...verdict,version:'old' }), /不匹配/);
const next = step(v1,B,'review',verdict);
assert.deepEqual([next.round,next.solver,next.reviewer], [2,B,A]);
assert.throws(() => step(next,A,'submit',artifact), /指定求解人/);
assert.throws(() => start(A,A.toUpperCase(),'alias'), /不同/);
assert.throws(() => step(next,B,'submit',artifact), /换人署名/);
const second = {version:'v2',evidence:'new evidence'};
const done = step(step(next,B,'submit',second),A,'review',{ ...second,verdict:'pass' });
assert.deepEqual([done.round,done.solver,done.reviewer], [3,A,B]);
assert.throws(() => step(next,B,'request-stop',{}), /有待办/);
assert.throws(() => step(next,A,'request-stop',{peer:{id:B,runtime:'unknown'}}), /宿主状态/);
const request = step(next,A,'request-stop',{peer:{id:B,runtime:'running'},next:'B to solve round 2'});
assert.equal(request.paused,null);
assert.throws(() => step(request,A,'ack-stop',{id:request.stop.id}), /只有对方/);
assert.throws(() => step(request,B,'ack-stop',{id:'old'}), /不匹配|匹配/);
const pause = step(request,B,'ack-stop',{id:request.stop.id});
assert.equal(pause.paused,A);
const livePeer = {id:B,runtime:'running'};
const relayView = {...assignment(pause), observers:[A,B].map(id=>({id,alive:true}))};
const stopId = request.stop.id;
assert.equal(checkStop(pause,A,stopId,livePeer,relayView).permitted,true);
assert.throws(()=>checkStop(request,A,stopId,livePeer,relayView));
assert.throws(()=>checkStop(pause,A,'stale',livePeer,relayView));
assert.throws(()=>checkStop(pause,A,stopId,{...livePeer,runtime:'idle'},relayView));
assert.throws(()=>checkStop(pause,A,stopId,livePeer,{...relayView,observers:[]}));
assert.throws(()=>checkStop(pause,A,stopId,livePeer,{...relayView,ticket:'expired'}));
assert.throws(()=>checkStop(pause,B,stopId,livePeer,relayView));
assert.throws(() => step(pause,B,'request-stop',{}), /有待办|暂停/);
assert.throws(() => step(pause,B,'submit',artifact), /暂停/);
assert.equal(step(pause,A,'resume').paused,null);
assert.throws(()=>apply(done,A,'submit',{...artifact,ticket:assignment(fresh).ticket}),/票号/);
assert.throws(()=>apply(done,A,'submit',artifact),/票号/);
assert.throws(()=>assignment({...done,solver:B}),/损坏/);
assert.throws(()=>step(next,A,'request-stop',{peer:{id:B,runtime:'idle'}}),/宿主状态/);
assert.equal(step(request,B,'decline-stop',{id:request.stop.id}).stop,null);
const queued=step(pause,B,'queue',second);
assert.equal(assignment(queued).next,'resume');
assert.throws(()=>step(queued,A,'review',verdict),/暂停/);
const unpaused=step(queued,A,'resume');
assert.equal(step(unpaused,A,'review',{...second,verdict:'pass'}).round,3);
const idle={id:B,title:'test',runtime:'idle',epoch:'b'};
const {timing}=await import('./relay.mjs');
const quick=timing(true);
assert.deepEqual(timing(false),{poll:5000,grace:20000});
assert.deepEqual(quick,{poll:4000,grace:8000});
const context={self:{...idle,id:A},run:'new',build:'current',armed:assignment(next).ticket};
const tick=(prev,t,peer=idle)=>plan(next,A,peer,prev,t,quick.grace,context);
const seen=tick(null,1),partial=tick(seen,4001);
const interruption=tick(partial,8001,{...idle,runtime:'running'});
assert.equal(interruption.mode,'not-idle');
const quickBack=tick(interruption,12001);
assert.equal(quickBack.idleCredit,0);
const nextIdle=tick(quickBack,16001);
assert.equal(nextIdle.mode,'grace');
const proposal=tick(nextIdle,20001);
assert.equal(proposal.mode,'notify');
assert.equal(tick({...partial,ticket:'old'},8001).idleCredit,0);
assert.equal(plan(next,B,idle,seen,90001).mode,'not-peer');
assert.equal(plan(done,A,idle,seen,90001).mode,'not-peer');
assert.equal(tick({...proposal,attempt:'unconfirmed'},999999).mode,'already-attempted');
const checked = ['preflight:ok','send:ok','goal:skipped','verify:ok','goalstate:ok'];
const delivery = (trace, patch={}) => notify('state',next,idle,(_,args,opts)=>{
  assert.ok(args.includes('--no-goal') && args.includes('send') && !args.includes('goal'));
  assert.ok(opts.input.includes(assignment(next).ticket));
  const receipt={accepted:true,target:B,bytes:Buffer.byteLength(opts.input),
    goal:{sent:false,reason:'body-only'},trace,...patch};
  return {status:0,stdout:JSON.stringify(receipt)};
});
assert.equal(delivery(checked),'sent');
for(const trace of [checked.join(','), null, checked.slice(2), [...checked].reverse(),
  [...checked,'verify:not-seen'], [...checked,'verify:ok']]) {
  assert.equal(delivery(trace),'uncertain');
}
for(const patch of [{target:A},{bytes:1},{accepted:false},{goal:{sent:true}},{goal:null}]) {
  assert.equal(delivery(checked,patch),'uncertain');
}
assert.equal(notify('state',next,idle,()=>({status:0,stdout:'{'})),'uncertain');
assert.equal(notify('state',next,idle,()=>({status:1,stdout:''})),'uncertain');
assert.deepEqual(next,step(v1,B,'review',verdict,next.journal.at(-1).at));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mobius-rotation-'));
try {
  const file = path.join(dir,'exchange.json');
  if(process.platform==='win32'){
    const other=path.join(dir,'sharing.json'),rename=fs.renameSync;
    let attempts=0,updates=0;
    const denied=()=>{ throw Object.assign(Error('busy'),{code:'EPERM'}); };
    try{
      fs.renameSync=(a,b)=>++attempts<3?denied():rename(a,b);
      transact(other,()=>{updates++;return fresh;});
      assert.equal(updates,1);assert.equal(attempts,3);
      attempts=0;
      fs.renameSync=()=>{attempts++;denied();};
      assert.throws(()=>transact(other,()=>({bad:true})),{code:'EPERM'});
      assert.equal(attempts,5);
      assert.deepEqual(JSON.parse(fs.readFileSync(other,'utf8')),fresh);
      assert.ok(!fs.existsSync(other+'.lock'));
    }finally{fs.renameSync=rename;}
  }
  transact(file,old => { assert.equal(old,null); return fresh; });
  transact(file,old => step(old,A,'submit',artifact));
  const before=fs.readFileSync(file,'utf8');
  assert.throws(() => transact(file,old => step(old,A,'review',verdict)), /自审/);
  assert.equal(fs.readFileSync(file,'utf8'),before);
  // The concurrency fixture exercises the actual claim against a fresh host probe.
  assert.equal(await claim(file,{actor:A}, {mode:'notify',ticket:'old'}),false);
  assert.throws(()=>apply(step(done,A,'submit',artifact),B,'review',
    {...verdict,ticket:assignment(v1).ticket}),/票号/);
  transact(file,()=>JSON.parse(before));
  console.log('PASS 过期请求、原子预留与重复发送拦截');
  fs.writeFileSync(file+'.lock','held');
  assert.throws(() => transact(file,() => next), {code:'EEXIST'});
  assert.equal(fs.readFileSync(file,'utf8'),before);
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
console.log('角色双向交换、同版本异人核验、双停拒绝、真回执、原子状态：PASS');
// Only a local synthetic PiDeck server. No requests to the live workspace.
await import('./relay-loopback.mjs');

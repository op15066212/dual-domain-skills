import {existsSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {start,step,assignment} from './rotation.mjs';
const a='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const dir=mkdtempSync(path.join(tmpdir(),'mobius-loopback-'));
const file=path.join(dir,'state.json');
const state=start(a,b,'test');
const pending=step(state,a,'submit',{ticket:assignment(state).ticket,version:'one',evidence:'test'},new Date(Date.now()-60000).toISOString());
const sessions=[a,b].map(id=>({id,title:'fixture-'+id,status:'active'}));
const runtimes=[a,b].map(sessionId=>({sessionId,status:'idle',runtimeGeneration:1,createdAt:123}));
const messages=[];
let onReceipt=null;
let gets=0,lastPost=0;
let delta;
const userText='Fixture: count the blue tiles.';
const userMessages=[{id:'origin',role:'user',text:userText},{id:'ack',role:'user',text:'HS-FIXTURE-01 receipt'}];
const server=createServer(async (req,res)=>{
  let out;
  if(req.url==='/api/sessions/'+a+'/messages') {
    res.end(JSON.stringify({messages:userMessages}));return;
  }
  if(req.url==='/api/state') out={sessions,runtimes};
  else if(req.url==='/api/sessions/runtimes') out={runtimes};
  else if(req.url==='/api/sessions/'+b+'/prompt') {
    let raw='';req.setEncoding('utf8');for await(const chunk of req) raw+=chunk;
    const {message}=JSON.parse(raw);
    messages.push({requestId:JSON.parse(raw).requestId,role:'user',timestamp:Date.now(),text:message.trim()});
    gets=0;lastPost=Date.now();
    const {requestId}=JSON.parse(raw);
    delta=lastPost-Number(requestId.split('-')[0]);
    assert.ok(!existsSync(path.join(dir, "mobius-"+requestId+".txt")));
    onReceipt?.();
    out={result:{accepted:true}};
  } else if(req.url==='/api/sessions/'+b+'/messages'){gets++;out={messages,total:messages.length};}
  else {res.statusCode=404;out={error:'unknown path'};}
  res.end(JSON.stringify(out));
});
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  mkdirSync(path.join(dir,'PiDeck'));
  writeFileSync(path.join(dir,'PiDeck','settings.json'),JSON.stringify({webServicePort:server.address().port,webServiceToken:'fixture'}));
  writeFileSync(file,JSON.stringify(pending));
  const env={...process.env,APPDATA:dir,HOME:dir,USERPROFILE:dir,PIDECK_SESSION_ID:a,TMP:dir,TEMP:dir,TMPDIR:dir};
  delete env.PIDECK_TOKEN; delete env.PIDECK_PORT; delete env.PIDECK_SETTINGS_PATH;
  const child=promisify(execFile);
  const root=path.dirname(fileURLToPath(import.meta.url));
  const run=async (name,args)=>child(process.execPath,[path.join(root,name),...args],{env,timeout:35000});
  const side=file+'.relay-'+a+'.json';
  const {ticket}=assignment(pending);
  // Supply a pre-aged observation. Real worker and send hooks run against loopback only.
  const {build}=await import('./relay.mjs');
  const write=observation=>writeFileSync(side,JSON.stringify({token:'fixture',build,fast:true,peer:b,title:sessions[1].title,
    selfTitle:sessions[0].title,enabled:true,at:Date.now(),autoRescue:true,arm:null,observation}));
  write({ticket,idleSince:Date.now()-120000,idleCredit:8000});
  const worker=async()=>{
    const controller=new AbortController();
    const proc=execFile(process.execPath,[path.join(root,'relay.mjs'),'worker',file,'fixture',a],{env,timeout:30000,signal:controller.signal},()=>{});
    const at=Date.now();
    try {
      while(Date.now()-at<25000){
        const result=JSON.parse(readFileSync(side,'utf8'));
        if(result.pid===proc.pid && result.observation?.mode==='already-attempted')return result;
        await new Promise(r=>setTimeout(r,100));
      }
      throw Error('fixture worker timeout');
    } finally {controller.abort();}
  };
  const launched=Date.now();
  const first=await worker();
  assert.ok(Date.now()-launched>=8000,'worker inherited old clock');
  assert.equal(first.observation.attempt,'sent');
  write(first.observation);
  assert.equal((await worker()).observation.mode,'already-attempted');
  assert.equal(messages.length,1);
  assert.ok(messages[0].text.startsWith('HS-RELAY-'+ticket));
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),pending);
  // Empty snapshots must not manufacture an idle endpoint.
  const missing=runtimes.pop();
  const unknown=JSON.parse((await run('rotation.mjs',['status',file])).stdout);
  assert.equal(unknown.livePeer.runtime,'unknown');
  runtimes.push(missing);
  // Another ticket, real CLI arm/cancel, then kill ONLY our fixture worker as the
  // local host receives the prompt, before the hook can write a final result.
  const seed=start(a,b,'lost reply');
  const loss=step(seed,a,'submit',{ticket:assignment(seed).ticket,version:'lost',evidence:'test'});
  const lostTicket=assignment(loss).ticket;
  writeFileSync(file,JSON.stringify(loss));
  write(null);
  const victim=execFile(process.execPath,[path.join(root,'relay.mjs'),'worker',file,'fixture',a],{env,timeout:28000},()=>{});
  const exited=new Promise(resolve=>victim.once('exit',resolve));
  const sideNow=()=>JSON.parse(readFileSync(side,'utf8'));
  try {
    onReceipt=()=>victim.kill();
    const deadline=Date.now()+5000;
    while(sideNow().pid!==victim.pid && Date.now()<deadline) await new Promise(r=>setTimeout(r,50));
    assert.equal(sideNow().pid,victim.pid);
    const control=action=>run('relay.mjs',[action,file,lostTicket]);
    await control('arm');
    await control('cancel');
    assert.equal(sideNow().arm,null);
    assert.equal(sideNow().cancelled,lostTicket);
    await control('arm');
    await exited;
    assert.equal(messages.length,2);
    assert.ok(messages[1].text.startsWith('HS-RELAY-'+lostTicket));
    const saved=sideNow();
    assert.equal(saved.attempts[lostTicket],'uncertain');
    write(saved.observation);
    assert.equal((await worker()).observation.attempt,'uncertain');
    assert.equal(messages.length,2);
    console.log('PASS missing runtime, arm/cancel, crash after receipt, uncertain restart');
  } finally {
    onReceipt=null;
    if(victim.exitCode===null&&!victim.signalCode) victim.kill();
    await exited;
  }
  writeFileSync(file,JSON.stringify(pending));
  await assert.rejects(run('rotation.mjs',['submit',file,assignment(state).ticket,'one','test']),/轮次或交接已变化/);
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),pending);
  const {createHash}=await import('node:crypto');
  const source=path.join(dir,'request.txt');
  const digest=s=>createHash('sha256').update(s).digest('hex');
  const pin=(id,text)=>run('rotation.mjs',['pin',file,ticket,id,source,digest(text)]);
  writeFileSync(source,userMessages[1].text);
  await assert.rejects(pin('ack',userMessages[1].text),/用户原话/);
  await assert.rejects(pin('origin',userText),/不一致/);
  writeFileSync(source,userText);
  await pin('origin',userText);
  const pinned=JSON.parse(readFileSync(file,'utf8'));
  assert.equal(pinned.userRequest.sha256,digest(userText));
  assert.notEqual(assignment(pinned).ticket,ticket);
  assert.equal(pinned.round,pending.round);
  const parallel=path.join(dir,'second.json');
  const c='cccccccc-cccc-cccc-cccc-cccccccccccc';
  sessions.push({id:c,title:'fixture-third',status:'active'});
  const second=start(a,c,'separate task');
  writeFileSync(parallel,JSON.stringify(second));
  const race=await Promise.allSettled(['blue','green'].map(v=>run('rotation.mjs',
    ['submit',parallel,assignment(second).ticket,v,'one task only'])));
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1,
    JSON.stringify(race.map(r=>r.reason?.stderr || r.reason?.code || r.status)));
  const after=JSON.parse(readFileSync(parallel,'utf8'));
  assert.equal(after.journal.length,1);
  assert.equal(after.userRequest,undefined);
  assert.equal(assignment(after).due,c);
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),pinned);
  const stranger=start(c,b,'unrelated');
  const outside=path.join(dir,'outside.json');
  writeFileSync(outside,JSON.stringify(stranger));
  await assert.rejects(run('rotation.mjs',['status',outside]),/不属于该协作/);
  assert.deepEqual(messages.map(m=>m.text.split(" ")[0]),["HS-RELAY-"+ticket,"HS-RELAY-"+lostTicket]);
  console.log('PASS 两进程争同票仅一项成功、跨组状态不串、无关会话拒绝');
  writeFileSync(source,'误改');
  assert.throws(()=>assignment(pinned),/哈希校验/);
  console.log('PASS 用户原文绑定、回执拒绝、变更失效、轮次保留');
  console.log('PASS 单次唤醒、真实发送钩子、重启去重、过期票号拒绝；仅使用本地模拟宿主');
  // Exact R23 deadlock: a review passes, the reviewer is now the solver;
  // neither session arms anything. Start via the actual public CLI on loopback.
  const stalled=step(pending,b,'review',{ticket,version:'one',verdict:'pass',evidence:'local'},
    new Date(Date.now()-45000).toISOString());
  const active=path.join(dir,'stalled.json'), wake=assignment(stalled).ticket;
  writeFileSync(active,JSON.stringify(stalled));
  const inspect=async(...args)=>JSON.parse((await run('relay.mjs',args)).stdout).observers.find(o=>o.id===a);
  let observer;
  try {
    observer=await inspect('start',active,'--fast','--auto-rescue');
    assert.equal(observer.autoRescue,true);
    assert.equal(observer.armed,undefined);
    assert.equal(observer.observation.mode,'grace');
    const limit=Date.now()+23000;
    while(Date.now()<limit && observer.observation?.attempt!=='sent') {
      await new Promise(r=>setTimeout(r,500));
      observer=await inspect('status',active);
    }
    assert.equal(observer.observation?.attempt,'sent',JSON.stringify({
      mode:observer.observation?.mode,attempt:observer.observation?.attempt,
      gets,delta,postAge:Date.now()-lastPost,lastObservation:Date.now()-observer.at,
      live:observer.alive,error:observer.error,received:messages.filter(m=>m.text.startsWith('HS-RELAY-'+wake)).length,
      lock:existsSync(path.join(dir,'.local','state','mobius-creation-v2.json.lock'))
    }));
    assert.equal(messages.filter(m=>m.text.startsWith('HS-RELAY-'+wake)).length,1);
    assert.deepEqual(JSON.parse(readFileSync(active)),stalled);
    console.log('PASS post-review both idle, no manual arm, one verified rescue, same business ticket');
  } finally {
    if(observer?.pid) await inspect('stop',active);
  }
} finally { server.close();rmSync(dir,{recursive:true,force:true}); }

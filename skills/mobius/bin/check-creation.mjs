// @guards -   // 三态、按消息换手与双向退出，仅在临时账本和本地假宿主上测试。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import http from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
import * as m from './creation.mjs';
import {dispatch} from './creation-cli.mjs';
import {watch,health} from './delivery-watch.mjs';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'create-test-'));
const file=path.join(tmp,'book.json');
const [A,B,C]=[randomUUID(),randomUUID(),randomUUID()];
const run=new Set([A]);
const probe=id=>({runtime:run.has(id)?'running':'idle',epoch:id});
const set=(...who)=>{run.clear();who.forEach(x=>run.add(x));};
const mid=()=>randomUUID();
let posts=0;
const cli=fileURLToPath(new URL('./mobius.mjs',import.meta.url));
const server=http.createServer();
try{
  const id=m.begin(file,A,B,probe);
  const status=()=>m.report(file,id,probe);
  const exitKind=k=>['propose','agree','confirm','ack','stop'].includes(k);
  const say=(x,k='work',ticket=status().ticket)=>m.queue(file,id,x,ticket,k,'正文',probe,exitKind(k));
  assert.equal(status().state,'开');
  assert.throws(()=>m.begin(file,A,C,probe));
  assert.throws(()=>say(B));
  assert.throws(()=>say(A,'ack'));
  assert.throws(()=>m.queue(file,id,A,id,'propose','研究提议，不是退出',probe),/--exit/);
  assert.throws(()=>m.queue(file,id,A,id,'plan','退出',probe,true),/--exit/);
  assert.throws(()=>m.queue(file,id,A,id,'work','\n'.repeat(40000)+'x',probe),/64000/);
  assert.throws(()=>say(A,'trial'));
  assert.throws(()=>say(A,'work',mid()));
  assert.throws(()=>m.seal(file,id,probe));
  await assert.rejects(m.ordinary(file,B,A,async()=>posts++));
  await assert.rejects(m.ordinary(file,A,C,async()=>posts++));
  await assert.rejects(m.ordinary(file,C,B,async()=>posts++));
  assert.equal(posts,0);
  set(A,B);assert.ok(status().canSend);assert.throws(()=>say(B));
  set();assert.equal(status().state,'非法');assert.throws(()=>m.seal(file,id,probe));
  set(B);assert.equal(status().state,'非法');
  set(A);assert.equal(m.report(file,id,()=>null).state,'非法');
  assert.equal(status().domain,'双域');
  assert.equal(status().startFrom,'可说域');
  // Exercise both owners with the same task. Old envelopes stay byte-for-byte recoverable.
  for(const observe of [false,true]){
    const db=path.join(tmp,'dual-'+observe+'.json');
    const both=id=>({runtime:'running',epoch:id});
    const uid=m.begin(db,A,B,both,0,false,observe);
    const state=()=>m.report(db,uid,both);
    assert.equal(state().startFrom,observe?'显形域':'可说域');
    for(const actor of [A,B,A,B,A,B]){
      const {owner,domain,ticket}=state();
      assert.equal(owner,actor);
      assert.equal(domain,'双域');
      const body=observe?'公开仍我单写。':actor===A?'我只审查，请你改。':'我只修改，请你审。';
      const preview=m.preview(db,uid,actor,ticket,'work',body,both).ifDelivered;
      const key=m.queue(db,uid,actor,ticket,'work',body,both);
      const book=m.readBook(db), p=book.pairs[0].pending;
      assert.match(p.text.split('\n')[1],/完整主体.*可说域.*显形域.*独立.*实测.*修正.*复验/);
      const guidance=p.text.split('\n')[1];
      assert.ok(guidance.includes('两个平等、自主、完整的主体，彼此检验，共同创造。'));
      assert.match(guidance,/没有永久的创造者、修改者、审查者或发布者/);
      assert.match(guidance,/授权覆盖.*当前持票主体负责修改、验证和发布.*完整接管.*不并写.*在途回执.*先查.*不扩权/);
      assert.match(guidance,/事实判断以证据为准.*用户、同伴和自己.*授权和停令/);
      assert.equal(guidance.includes('固定一方发布'),p.n>=4);
      assert.doesNotMatch(p.text,/可说域→显形域|显形域→可说域/);
      assert.equal(p.text.split('\n')[1].includes('复查协作方法'),p.n>=4);
      assert.equal(p.text.split('\n').at(-1),body);
      if(ticket===uid){
        p.text=p.text.replace('\n'+p.text.split('\n')[1]+'\n','\n可说域→显形域 【工作交接，不退出】\n');
        p.digest=createHash('sha256').update(p.text).digest('hex');
        fs.writeFileSync(db,JSON.stringify(book));
      }
      assert.equal(state().canSend,false);
      assert.equal(state().domain,'双域');
      assert.equal(state().startFrom,undefined);
      assert.equal(m.pending(db,uid,key).text,p.text);
      const claimed=m.claim(db,uid,key,actor,both);
      m.received(db,uid,key,claimed.digest);
      assert.equal(state().ticket,key);
      assert.equal(state().methodReview,preview.methodReview);
      assert.equal(state().canSend,true);
      if(p.n>=4) assert.match(state().methodReview,/票据全对.*只审.*只改.*固定一方发布.*缺证待核/);
      else assert.equal(state().methodReview,undefined);
      assert.equal(state().startFrom,undefined);
    }
  }
  assert.equal(m.preview(file,id,A,id,'work','正文',probe).ifDelivered.domain,'双域');
  assert.equal(status().domain,'双域');
  assert.throws(()=>m.replay({...m.readBook(file).pairs[0],observeFirst:'false'}));
  {
    const a=randomUUID(),b=randomUUID(),c=randomUUID(),d=randomUUID();
    const both=id=>({runtime:'running',epoch:id});
    const path2=path.join(tmp,'mixed.json');
    const one=m.begin(path2,a,b,both),two=m.begin(path2,c,d,both);
    const first=m.queue(path2,one,a,one,'work','same',both);
    const second=m.queue(path2,two,c,two,'work','same',both);
    const mixed=m.readBook(path2);
    const [left,right]=mixed.pairs;
    // Swap complete payloads, leaving each payload paired with its own digest.
    const original=structuredClone(right.pending);
    Object.assign(right.pending,{text:left.pending.text,digest:left.pending.digest});
    fs.writeFileSync(path2,JSON.stringify(mixed));
    assert.throws(()=>m.claim(path2,two,second,c,both),/信封/);
    assert.throws(()=>m.pending(path2,two,second),/信封/);
    assert.throws(()=>m.rearm(path2,two,c,second,both),/信封/);
    assert.throws(()=>m.replay(right),/信封/);
    assert.equal(m.inspect(right,both).canSend,false);
    const still=m.readBook(path2).pairs[1].pending;
    assert.ok(!still.claim);
    const good=m.claim(path2,one,first,a,both);
    assert.equal(m.received(path2,one,first,good.digest).owner,b);
    const current=m.readBook(path2);
    current.pairs[1].pending=original;
    fs.writeFileSync(path2,JSON.stringify(current));
    const claimed=m.claim(path2,two,second,c,both);
    const switched=m.readBook(path2);
    switched.pairs[1].pending={...still,claim:claimed.claim};
    fs.writeFileSync(path2,JSON.stringify(switched));
    assert.throws(()=>m.received(path2,two,second,still.digest),/信封/);
    assert.equal(m.readBook(path2).pairs[1].log.length,0);
  }
  const first=say(A);
  assert.equal(status().domain,'双域');
  assert.match(m.pending(file,id,first).text,/【工作交接[^\n]*实测[^\n]*\n正文$/);assert.throws(()=>say(A));
  assert.deepEqual([status().owner,status().peer,status().turn,status().ticket,status().canSend],
    [B,A,2,first,false]);
  assert.deepEqual(status().next,[]);
  assert.throws(()=>m.forceRotate(file,id,A,id,probe));
  set(B);assert.throws(()=>say(B));assert.throws(()=>m.forceRotate(file,id,B,first,probe));set(A);
  set(A,B);assert.throws(()=>m.claim(file,id,first,B,probe));
  const sample=async()=>({actor:A,peer:probe});
  const fake=async(ctx,o)=>{
    assert.equal(ctx.target,B);
    assert.ok(ctx.text.includes(first));
    assert.equal(o.withGoal,false);await o.onPost();posts++;
    await assert.rejects(o.onPost());
    return {ctx:{accepted:true},trace:[{hook:'verify',code:'ok'}]};
  };
  await dispatch(file,id,first,fake,sample,()=>assert.fail('must not wait for idle'));
  assert.equal(posts,1);
  await assert.rejects(dispatch(file,id,first,fake,sample));
  set(A);assert.throws(()=>say(A));
  set(B);assert.equal(status().owner,B);assert.equal(status().peer,A);
  assert.throws(()=>say(B,'work',id));
  assert.equal(status().domain,'双域');
  const waiting=say(B);
  assert.equal(status().domain,'双域');
  assert.ok(m.pending(file,id,waiting).text.includes('同题核自己预测'));
  assert.ok(m.pending(file,id,waiting).text.includes('先核允许动作。同题再加同一证据'));
  assert.match(m.pending(file,id,waiting).text,/【工作交接[^\n]*预测[^\n]*\n正文$/);
  assert.throws(()=>m.forceRotate(file,id,C,waiting,probe));
  set(A,B);assert.throws(()=>m.forceRotate(file,id,A,waiting,probe));
  const lost=m.forceRotate(file,id,B,waiting,probe);
  assert.notEqual(waiting,lost);assert.equal(status().owner,A);
  assert.throws(()=>m.forceRotate(file,id,B,waiting,probe));
  set();assert.throws(()=>m.claim(file,id,waiting,B,probe));
  const restart=x=>({...probe(x),epoch:'restart-'+x});
  assert.throws(()=>m.claim(file,id,lost,B,restart));
  let retries=0;
  const guard={sample:async()=>({actor:B,peer:restart}),attempt:()=>retries++,delay:async()=>{},limit:2};
  await watch(file,id,lost,0,guard);
  assert.equal(health(file,id,m.pending(file,id,lost)).stage,'epoch-changed');
  await assert.rejects(watch(file,id,waiting,0,guard));
  set(A);
  await watch(file,id,lost,0,{...guard,sample:async()=>({actor:B,peer:()=>({runtime:'unknown',epoch:null})})});
  assert.equal(health(file,id,m.pending(file,id,lost)).stage,'timed-out');
  assert.equal(retries,0);
  set(B);
  set(A,B);
  await watch(file,id,lost,0,{...guard,sample:async()=>({actor:B,peer:probe})});
  assert.equal(retries,1,'preclaim recovery must not wait for idle');
  set(B);
  const fresh=m.rearm(file,id,B,lost,restart);
  assert.notEqual(fresh,lost);
  assert.throws(()=>m.pending(file,id,lost));
  assert.ok(m.pending(file,id,fresh).text.includes(fresh));
  assert.equal(status().domain,'双域');
  const again=m.rearm(file,id,B,fresh,probe);
  assert.notEqual(again,fresh);
  set();
  const p=m.claim(file,id,again,B,probe);
  assert.throws(()=>m.claim(file,id,again,B,probe));
  assert.throws(()=>m.rearm(file,id,B,again,probe));
  set(B);assert.throws(()=>m.forceRotate(file,id,B,again,probe));set();
  assert.equal(p.replacements.length,3);
  assert.equal(p.replacements[0].id,waiting);
  const forged=structuredClone(m.readBook(file).pairs[0]);
  forged.pending.replacements[0].next=mid();assert.throws(()=>m.replay(forged));
  const validEntry={role:'user',timestamp:p.claim,text:p.text,requestId:again};
  for (const messages of [[validEntry,validEntry],[{...validEntry,sessionId:A===p.to?B:A}],[{...validEntry,requestId:mid()}]]) {
    const conflict=async()=>({status:200,json:{messages,truncated:true}});
    await assert.rejects(m.reconcile(file,id,again,conflict));
    assert.equal(m.pending(file,id,again).claim,p.claim);
  }
  const inbox=(role,text,timestamp=p.claim)=>async()=>({status:200,json:{messages:[{role,text,timestamp}]}});
  await watch(file,id,again,0,{...guard,sample:async()=>({actor:B,peer:probe,api:inbox('assistant',p.text)})});
  assert.equal(retries,1);assert.equal(m.pending(file,id,again).claim,p.claim);
  for(const api of [inbox('user','错误'),inbox('assistant',p.text),inbox('user',p.text,p.claim-1)])
    await assert.rejects(m.reconcile(file,id,again,api));
  assert.equal(status().state,'非法');
  const logPath=path.join(tmp,'truncated.jsonl');
  const fallback=async route=>({status:200,json:route.endsWith('/runtimes')
    ? {runtimes:[{sessionId:p.to,sessionPath:logPath}]} : {messages:[],truncated:true}});
  const writeInbox=(text,requestId,timestamp)=>fs.writeFileSync(logPath,JSON.stringify({
    message:{role:'user',content:[{type:'text',text}],timestamp,meta:{requestId}}
  })+'\n');
  writeInbox(p.text,mid(),p.claim+1);
  await assert.rejects(m.reconcile(file,id,again,fallback));
  writeInbox(p.text+' changed',again,p.claim+1);
  await assert.rejects(m.reconcile(file,id,again,fallback));
  writeInbox(p.text,again,p.claim-500);
  await m.reconcile(file,id,again,fallback);
  assert.equal(status().owner,A);
  function move(x,k){
    set(x);const mid=say(x,k);set();
    const p=m.claim(file,id,mid,x,probe);
    assert.throws(()=>m.received(file,id,mid,'bad'));
    m.received(file,id,mid,p.digest);
    assert.equal(status().state,'非法');
    assert.throws(()=>m.seal(file,id,probe));
  }
  move(A,'propose');move(B,'decline');
  set(A);assert.throws(()=>say(A,'confirm'));
  move(A,'propose');move(B,'agree');move(A,'confirm');move(B,'ack');
  set(A);assert.throws(()=>say(A));
  assert.throws(()=>m.seen(file,id,A,status().ticket,probe),/--exit/);
  assert.throws(()=>m.seen(file,id,B,status().ticket,probe,true));
  assert.throws(()=>m.seen(file,id,A,first,probe,true));
  m.seen(file,id,A,status().ticket,probe,true);
  assert.throws(()=>m.seal(file,id,probe));set();
  assert.equal(m.seal(file,id,probe).state,'关');
  const pair=m.readBook(file).pairs[0];
  assert.equal(pair.log.length,8);
  const legacy=structuredClone(pair);
  delete legacy.protocol;delete legacy.trials;delete legacy.requirePlan;
  for(const e of legacy.log)delete e.exit;
  const previous=structuredClone(pair);delete previous.requirePlan;
  assert.equal(m.inspect({...pair,requirePlan:true},probe).state,'非法');
  assert.equal(m.inspect({...pair,requirePlan:'true'},probe).state,'非法');
  set(A,B);
  for(const closed of [pair,previous,legacy]){
    assert.equal(m.inspect(closed,probe).phase,'sealed');
    assert.equal(m.inspect({...closed,closed:mid()},probe).state,'非法');
    assert.equal(m.inspect({...closed,seen:null},probe).state,'非法');
  }
  const tampered=structuredClone(pair);delete tampered.log.at(-1).exit;
  assert.equal(m.inspect(tampered,probe).state,'非法');
  set(A);assert.throws(()=>say(A));assert.throws(()=>m.seal(file,id,probe));
  for(let i=0;i<pair.log.length;i++){
    assert.equal(pair.log[i].from,i%2?B:A);
    const bad=structuredClone(pair);bad.log[i].from=bad.log[i].to;
    assert.equal(m.inspect(bad,probe).state,'非法');
  }
  await m.ordinary(file,A,B,async()=>posts++);
  assert.equal(posts,2);
  // A real interrupted ordinary lease: crash the disposable writer, never retry its message.
  const interrupted=path.join(tmp,'crash.json');
  const writer=spawnSync(process.execPath,['--input-type=module','-e',
    'import {ordinary} from '+JSON.stringify(new URL('./creation.mjs',import.meta.url).href)+';'+
    'await ordinary(...process.argv.slice(2),async()=>process.exit(17))',cli,interrupted,A,B],{timeout:5000});
  assert.equal(writer.status,17,String(writer.stderr));
  const lease=m.readBook(interrupted).daily[0];
  await m.ordinary(interrupted,A,B,async()=>assert.throws(()=>m.begin(interrupted,A,B,probe),/日常/));
  m.begin(interrupted,A,B,probe);
  assert.deepEqual(m.readBook(interrupted).pairs[0].interruptedDaily,[lease.id]);
  assert.equal(m.readBook(interrupted).daily.length,0);
  // Same cap across revisions and independent plans. Work never spends exploration credit.
  const sandbox=path.join(tmp,'trial.json');
  const task=m.begin(sandbox,A,B,probe,1,true);
  const view=()=>m.report(sandbox,task,probe);
  function advance(kind,ticket=view().ticket){
    const actor=view().owner;
    const mid=m.queue(sandbox,task,actor,ticket,kind,'原题和试作分开',probe,exitKind(kind));
    set();const proof=m.claim(sandbox,task,mid,actor,probe).digest;
    const next=m.received(sandbox,task,mid,proof);set(next.owner);return mid;
  }
  assert.equal(view().phase,'await-plan');
  assert.throws(()=>m.forceRotate(sandbox,task,A,task,probe));
  assert.throws(()=>advance('work'));
  advance('propose');advance('decline');
  assert.equal(view().phase,'await-plan');assert.throws(()=>advance('work'));
  assert.throws(()=>advance('trial'));
  const stale=advance('plan');assert.throws(()=>advance('work'));
  assert.throws(()=>advance('agree'));assert.throws(()=>advance('propose'));
  const revision=advance('revise');assert.throws(()=>advance('accept',stale));
  const accepted=advance('accept');
  assert.deepEqual(view().agreement,{plan:revision,accepted});
  advance('trial');assert.equal(view().trials.remaining,0);
  advance('plan');advance('withdraw');assert.equal(view().agreement,null);
  assert.equal(view().phase,'await-plan');assert.throws(()=>advance('work'));
  assert.throws(()=>advance('accept',revision));
  advance('plan');advance('accept');assert.throws(()=>advance('trial'));
  advance('work');assert.equal(view().phase,'work');
  console.log('PASS 先共识后工作、版本绑定、撤回、跨计划共享试作额度、旧链回放、失活日常租约');
  // Exercise the direct command, recovery watcher and all hooks, without real sessions.
  const sessions=[A,B].map(id=>({id,status:'active',title:'test-'+id}));
  let withheld;
  const bodies=[];
  const events=[], inboxById=new Map([[A,[]],[B,[]]]);
  const sessionPath=path.join(tmp,'active.jsonl');
  fs.writeFileSync(sessionPath,JSON.stringify({type:'custom',customType:'pi-deck-goal-mode',
    data:{enabled:true,phase:'active',objective:'必须保持不变'}}));
  const {goalStateOf}=await import('./goalstate.mjs');
  assert.equal(goalStateOf(sessionPath).phase,'active');
  const runtimes=()=>[A,B].map(sessionId=>({sessionId,sessionPath,status:probe(sessionId).runtime,
    runtimeGeneration:1,createdAt:123}));
  server.on('request',async(req,res)=>{
    let data;
    const dest=req.url.split('/')[3];
    if(req.url==='/api/state')data={sessions,runtimes:runtimes()};
    else if(req.url==='/api/sessions/runtimes')data={runtimes:runtimes()};
    else if(req.url.endsWith('/messages'))data={messages:inboxById.get(dest)};
    else if(req.url.endsWith('/prompt') && req.method==='POST'){
      let raw='';for await(const chunk of req) raw+=chunk;
      const {message,requestId}=JSON.parse(raw);
      bodies.push(message);
      events.push({dest,requestId,busy:run.size});
      const entry={requestId,text:message,role:'user',timestamp:Date.now()};
      if(events.length===5)withheld=()=>inboxById.get(dest).push(entry);
      else inboxById.get(dest).push(entry);
      set(dest);
      // Lose the response after the receiver has stored the body.
      if(events.length===4){res.destroy();return;}
      data={result:{accepted:true}};
    }else res.statusCode=404;
    res.end(JSON.stringify(data||{}));
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  fs.mkdirSync(path.join(tmp,'PiDeck'));
  fs.writeFileSync(path.join(tmp,'PiDeck','settings.json'),JSON.stringify({
    webServicePort:server.address().port,webServiceToken:'fixture'}));
  const db=path.join(tmp,'.local','state','mobius-creation-v2.json');
  async function call(who,args,input=''){
    return new Promise((resolve,reject)=>{
      const env={...process.env,HOME:tmp,USERPROFILE:tmp,TEMP:tmp,TMP:tmp,TMPDIR:tmp,
        PIDECK_SESSION_ID:who,APPDATA:tmp};
      delete env.PIDECK_TOKEN; delete env.PIDECK_PORT; delete env.PIDECK_SETTINGS_PATH;
      const proc=spawn(process.execPath,[cli,...args],{env,timeout:15000});
      let out='',err='';
      proc.stdout.on('data',d=>out+=d);proc.stderr.on('data',d=>err+=d);
      proc.stdin.on('error',()=>{});proc.stdin.end(input);proc.on('error',reject);
      proc.on('close',rc=>{let v;try{v=JSON.parse(out||err);}catch{}
        resolve({rc,v,err});});
    });
  }
  async function until(test){
    const deadline=Date.now()+15000;
    while(!test()){if(Date.now()>deadline)throw Error('loopback timeout '+JSON.stringify(events));await wait(50);}
  }
  set(A);
  assert.equal((await call(A,['create',B,'--trials','-1'])).rc,1);
  for(const flags of [['--observe-first','--observe-first'],['--trials','--observe-first','1'],['--require-plan','--require-plan'],['--require-pla'],['--trials','--require-plan','1']])
    assert.equal((await call(A,['create',B,...flags])).rc,1);
  set(A,B);
  const created=await call(A,['create',B,'--observe-first','--require-plan','--trials','1']);
  assert.equal(created.rc,0,created.err);
  const cid=created.v.id;
  assert.equal(created.v.domain,'双域');
  assert.equal(created.v.startFrom,'显形域');
  assert.equal(created.v.state,'开');
  assert.equal(created.v.requirePlan,true);
  assert.deepEqual(created.v.next,['plan','propose','stop']);
  assert.equal(created.v.phase,'await-plan');
  for(const op of ['preview','turn'])assert.equal((await call(A,[op,cid,cid,'work'],'未达成共识')).rc,1);
  assert.ok(fs.existsSync(db));
  const record=()=>m.readBook(db).pairs[0];
  for(const args of [['send','--target',B,'--text','test','--no-goal'],['goal','--target',B]])
    assert.equal((await call(A,args)).rc,1);
  assert.equal(events.length,0);
  assert.equal((await call(C,['status',cid])).rc,1);
  let who=A,ticket=cid;
  const sequence=['plan','accept','work','work','trial','work','propose','agree','confirm','ack'];
  for(const kind of sequence){
    const next=who===A?B:A;
    const n=events.length;
    if(n%2===0)set(A,B);else set(who);
    const running=run.size;
    const cmd=['turn',cid,ticket,kind];
    if(exitKind(kind)){
      assert.equal((await call(who,cmd,'提议研究，不是退出')).rc,1);
      assert.equal(record().pending,undefined);cmd.push('--exit');
    }
    const before=fs.readFileSync(db);
    const dry=await call(who,['preview',...cmd.slice(1)],'交换');
    assert.equal(dry.rc,0,dry.err);assert.equal(dry.v.queued,false);
    assert.equal(dry.v.ifDelivered.owner,next);
    assert.equal(dry.v.ifDelivered.ticket,undefined);
    assert.deepEqual(fs.readFileSync(db),before);assert.equal(events.length,n);
    assert.equal(dry.v.ifDelivered.domain,'双域');
    const pass=kind==='work' && n===2;
    const params=pass?['force-rotate',cid,ticket]:cmd;
    const results=await Promise.all([call(who,params,'交换'),call(who,params,'重复')]);
    assert.equal(bodies.length,n+1,JSON.stringify({kind,turn:n+1,results}));
    const hint=bodies[n].split('\n')[1];
    assert.ok(hint,JSON.stringify(results));
    if(kind==='work'){
      assert.match(hint,/完整主体.*可说域.*显形域.*独立.*实测.*修正.*复验/);
      assert.ok(hint.includes('互反'));
      if(n===3)assert.ok(hint.includes('先核允许动作。同题再加同一证据'));
    }else if(kind==='trial')assert.match(hint,/试作.*双域/);
    else assert.doesNotMatch(hint,/完整主体|双域|互反|预测|实测/);
    if(exitKind(kind))assert.doesNotMatch(bodies[n],/实测|预测/);
    if(!pass)assert.ok(['交换','重复'].includes(bodies[n].split('\n').at(-1)));
    if(n===4){
      const delayed=results.find(r=>r.v?.delivery==='claimed');
      assert.equal(delayed?.rc,1,JSON.stringify(results));
      assert.equal(delayed.v.delivered,false);assert.equal(delayed.v.queued,false);
      assert.equal(record().log.length,n);assert.equal(events.length,n+1);
      assert.equal((await call(next,['turn',cid,delayed.v.ticket,'work'],'premature')).rc,1);
      withheld();await until(()=>record().log.length===n+1);
      assert.equal(record().log.at(-1).id,delayed.v.ticket);
      assert.equal(events.length,n+1);assert.equal(events[n].busy,2);
      ticket=delayed.v.ticket;who=next;continue;
    }
    assert.deepEqual(results.map(r=>r.rc).sort(),[0,1],JSON.stringify(results));
    const queued=results.find(r=>r.rc===0).v;
    assert.equal(queued.domain,dry.v.ifDelivered.domain);
    let message=queued.message;
    assert.deepEqual([queued.owner,queued.turn,queued.ticket,queued.canSend,queued.yieldNow],
      [next,n+2,message,false,true]);
    assert.equal(queued.queued,false);assert.equal(queued.delivered,true);
    assert.equal(record().log.length,n+1);
    assert.equal((await call(who,['force-rotate',cid,message])).rc,1);
    assert.equal(events.length,n+1);
    if(n===2||n===3)assert.equal(record().log.at(-1).id,queued.ticket);
    assert.deepEqual(events[n],{dest:next,requestId:message,busy:running});
    assert.equal(record().log[n].from,who);
    const result=await call(next,['status',cid]);
    for(const key of ['domain','phase','next','trials','requiresExitFlag'])
      assert.deepEqual(result.v[key],dry.v.ifDelivered[key],kind+': '+key);
    assert.equal(result.v.owner,next);
    assert.equal(result.v.peer,who);
    assert.equal('role' in result.v,false);
    assert.equal('reviewer' in result.v,false);
    if(kind==='plan')assert.deepEqual(result.v.next,['accept','revise','withdraw']);
    if(kind==='accept'){
      assert.equal(result.v.phase,'work');assert.ok(result.v.next.includes('work'));
      assert.deepEqual(result.v.agreement,{plan:ticket,accepted:message});
    }
    if(kind==='trial')assert.equal(result.v.trials.remaining,0);
    ticket=message;who=next;
  }
  assert.equal((await call(who,['seen',cid,ticket])).rc,1);
  assert.equal((await call(who,['seen',cid,ticket,'--exit'])).rc,0);
  assert.equal(record().closed,undefined);
  set();await until(()=>!!record().closed);
  assert.equal((await call(A,['status',cid])).v.state,'关');
  assert.equal(events.length,sequence.length);
  set(A,B);assert.equal((await call(B,['status',cid])).v.phase,'sealed');
  set(A);
  assert.equal((await call(A,['turn',cid,ticket,'work'],'拒绝旧票')).rc,1);
  assert.equal((await call(A,['goal','--target',B])).rc,1);
  assert.equal((await call(A,['send','--target',B,'--text','/goal on'])).rc,1);
  assert.equal(events.length,sequence.length);
  for(const flags of [[],['--no-goal']]){
    set(A);
    const daily=await call(A,['send','--target',B,'--text','daily',...flags]);
    assert.equal(daily.rc,0,daily.err);
    assert.deepEqual(daily.v.goal,{sent:false,reason:'body-only'});
    assert.equal(inboxById.get(B).at(-1).text,'daily');
  }
  assert.equal(events.length,sequence.length+2);
  assert.equal(record().log.length,sequence.length);
  const stopFile=path.join(tmp,'stop.json');set(A);
  const stopId=m.begin(stopFile,A,B,probe);
  const stopView=()=>m.report(stopFile,stopId,probe);
  const stopTicket=stopView().ticket;
  const stopMsg=m.queue(stopFile,stopId,A,stopTicket,'stop','立即停止本协作；旧任务作废。',probe,true);
  assert.match(m.readBook(stopFile).pairs[0].pending.text,/强制停止通知/);
  set();const stopProof=m.claim(stopFile,stopId,stopMsg,A,probe).digest;
  const stopped=m.received(stopFile,stopId,stopMsg,stopProof);set(stopped.owner);
  assert.deepEqual(stopView().next,['seen']);
  assert.throws(()=>m.queue(stopFile,stopId,B,stopMsg,'decline','拒绝',probe));
  assert.throws(()=>m.seen(stopFile,stopId,B,stopMsg,probe,false),/--exit/);
  m.seen(stopFile,stopId,B,stopMsg,probe,true);
  assert.equal(stopView().state,'关');
  assert.equal(stopView().phase,'sealed');
  set(A);
  assert.doesNotThrow(()=>m.begin(stopFile,A,B,probe),'收悉强停后应能立即开启新协作');
  set(A,B);
  assert.throws(()=>m.queue(stopFile,stopId,A,stopMsg,'work','旧任务',probe));
  console.log('PASS direct delivery before sender yield and lost HTTP response after POST: same ticket, one delivery');
  console.log('PASS CLI: 10 simultaneous pairs -> 10 verified messages, busy and idle recipients, single owner, explicit exit, 2 daily, active Goal: 0 commands');
  console.log('PASS 三态、交替、重复、并发、重启、查证、撤回与退出');
}finally{
  server.close();fs.rmSync(tmp,{recursive:true,force:true});
}
if (process.argv.includes('--gate-receipt')) console.log('DONE check-creation.mjs');

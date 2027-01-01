import {WAIT_MS} from './hooks/verify.mjs';
import {health,note,watch} from './delivery-watch.mjs';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {live} from './rotation.mjs';
import {checkIntent,preview,registry,begin,queue,claim,received,seen,seal,report,pending,reconcile,readBook,rearm,forceRotate} from './creation.mjs';

function requireMember(id,actor){
  const s=readBook().pairs.find(s=>s.id===id);
  if(!s?.members.includes(actor)) throw Error('创建编号或本人身份不匹配');
  return s;
}

async function launch(...args){
  const child=spawn(process.execPath,[process.argv[1],...args],
    {detached:true,windowsHide:true,stdio:'ignore'});
  await new Promise((ok,fail)=>{child.once('spawn',()=>ok(true));child.once('error',fail);});
  child.unref();
  return child.pid;
}

// Persist intent for crash recovery, but POST in this command. Busy is not
// an identity change. The atomic claim revalidates both epochs at POST.
export async function dispatch(file,id,mid,send,sample=live){
  const p=pending(file,id,mid);
  const {actor}=await sample();
  if(actor!==p.from || p.claim) throw Error('派送人或票号不符');
  const onPost=async()=>{
    const check=await sample();
    if(check.actor!==actor) throw Error('身份已变化');
    claim(file,id,mid,actor,check.peer);
  };
  const out=await send({text:p.text,target:p.to,strict:true,waitMs:WAIT_MS.creation,textSource:'file'},
    {withGoal:false,onPost,mid});
  if(out.ctx.accepted!==true || !out.trace.some(x=>x.hook==='verify' && x.code==='ok'))
    throw Error('缺送达回执');
  return received(file,id,mid,p.digest);
}
async function closeAfterYield(id){
  for(let i=0;i<600;i++){
    const {actor,peer}=await live();
    const s=requireMember(id,actor);
    if(!s.seen || s.seen.by!==actor) throw Error('缺本人最终知悉');
    const t=report(registry,id,peer);
    if(t.state==='关') return seal(registry,id,peer);
    if(t.state==='非法') throw Error(t.why);
    await sleep(500);
  }
  throw Error('未能确认双方空闲');
}
async function directHandoff(id,mid,actor,peer,api,send){
  const t=report(registry,id,peer);
  if(t.message!==mid) throw Error('待发票已变化，查 status，禁止重发');
  const result={id,message:mid,ticket:mid,turn:t.turn,domain:t.domain,owner:t.owner,peer:t.peer,
    queued:false,canSend:false,yieldNow:true};
  let watcher=0;
  try{watcher=await launch('_watch',id,mid,String(process.pid));}catch{/* Still send directly. */}
  note(registry,id,mid,process.pid,watcher,watcher?'direct':'unmonitored');
  let settled;
  try{settled=await dispatch(registry,id,mid,send);}
  catch{
    // A broken HTTP response does not prove that the message was lost.
    try{settled=await reconcile(registry,id,mid,api);}
    catch{
      const pair=requireMember(id,actor);
      const receipt=pair.log.find(e=>e.id===mid && e.proof==='inbox');
      if(receipt)return {...result,delivered:true,delivery:'verified'};
      const claimed=pair.pending?.id===mid && !!pair.pending.claim;
      return {...result,state:'非法',phase:'handoff',delivered:false,monitored:!!watcher,
        delivery:claimed?'claimed':'unconfirmed',recovery:'recover',
        why:claimed?'已认领，送达待核，只查原回执，禁止重发':'未确认派送，先查原票状态'};
    }
  }
  return {...result,phase:settled.phase,delivery:'verified',delivered:true};
}

export const commands=['create','status','turn','preview','seen','recover','force-rotate','_dispatch','_watch','_seal'];
export async function command(cmd,args,send){
  // Reject duplicate or misspelled switches; never silently fall back to open work.
  const observeFirst=cmd==='create' && args.slice(1).includes('--observe-first');
  if(observeFirst){
    const i=args.indexOf('--observe-first',1);
    if(args[i-1]==='--trials') throw Error('请勿拆开 --trials N');
    args=args.filter((_,k)=>k!==i);
  }
  const requirePlan=cmd==='create' && args.slice(1).includes('--require-plan');
  if(requirePlan){
    const i=args.indexOf('--require-plan',1);
    if(i!==1 && i!==args.length-1) throw Error('请勿拆开 --trials N');
    args=args.filter((_,k)=>k!==i);
  }
  const [id,ticket,kind]=args;
  const sending=cmd==='turn'||cmd==='preview';
  const exit=(sending||cmd==='seen') && args.at(-1)==='--exit';
  const withTrials=cmd==='create' && args[1]==='--trials';
  const lengths={create:withTrials?3:1,status:1,turn:3,preview:3,seen:2,recover:1,'force-rotate':2,_dispatch:2,_watch:3,_seal:1};
  if(args.length!==lengths[cmd]+Number(exit)) throw Error('参数错误，见 references/creation.md');
  if(sending||cmd==='seen') checkIntent(cmd==='seen'?'seen':kind,exit);
  if(withTrials && (!/^(0|[1-9]\d*)$/.test(kind)||!Number.isSafeInteger(Number(kind))))
    throw Error('--trials 必须为非负安全整数');
  if(cmd==='_watch'){
    const worker=Number(kind);
    if(!Number.isSafeInteger(worker)||worker<0)throw Error('派送进程编号无效');
    return watch(registry,id,ticket,worker,{sample:live,
      attempt:()=>dispatch(registry,id,ticket,send)});
  }
  if(cmd==='_dispatch') return dispatch(registry,id,ticket,send);
  if(cmd==='_seal') return closeAfterYield(id);
  // Sample once after the complete body is available. The POST still checks both epochs.
  const text=sending?fs.readFileSync(0,'utf8'):undefined;
  const {actor,peer,api}=await live();
  if(cmd==='create'){
    const uid=begin(registry,actor,id,peer,withTrials?Number(kind):0,requirePlan,observeFirst);
    return {id:uid,...report(registry,uid,peer)};
  }
  const s=requireMember(id,actor);
  if(cmd==='status'){
    const t=report(registry,id,peer);
    return {id,...t,courier:health(registry,id,s.pending),canSend:t.canSend && actor===t.owner,self:actor,
      myTurn:t.owner===actor && t.canSend, yieldNow:!!t.yieldNow && actor===t.peer};
  }
  const handoff=mid=>directHandoff(id,mid,actor,peer,api,send);
  if(cmd==='force-rotate') return handoff(forceRotate(registry,id,actor,ticket,peer));
  if(sending){
    if(cmd==='preview') return preview(registry,id,actor,ticket,kind,text,peer,exit);
    const mid=queue(registry,id,actor,ticket,kind,text,peer,exit);
    return handoff(mid);
  }
  if(cmd==='seen'){
    seen(registry,id,actor,ticket,peer,exit);
    return {id,seen:ticket,yieldNow:true,pid:await launch('_seal',id)};
  }
  if(s.pending){
    const p=s.pending;
    if(!p.claim){
      if(p.from!==actor) throw Error('只能由登记方重启未认领的派送');
      const mid=rearm(registry,id,actor,p.id,peer);
      return handoff(mid);
    }
    await reconcile(registry,id,p.id,api);
    return {id,...report(registry,id,peer)};
  }
  if(s.seen && !s.closed && actor===s.seen.by)
    return {id,yieldNow:true,pid:await launch('_seal',id)};
  return {id,...report(registry,id,peer)};
}

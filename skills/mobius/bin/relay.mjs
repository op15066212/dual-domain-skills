// Each session observes the other. No fabricated identity, no direct prompt API.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {assignment,canonical,live,locked,transact} from './rotation.mjs';
import {createMachine,transition} from 'xstate';
import {createHash} from 'node:crypto';
const script=fs.realpathSync(fileURLToPath(import.meta.url));
const bin=path.dirname(script);
const fingerprint=()=>['relay.mjs','rotation.mjs','../package-lock.json'].reduce((h,p)=>
  h.update(fs.readFileSync(path.join(bin,p))),createHash('sha256')).digest('hex');
export const build=fingerprint();
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const optional = file => fs.existsSync(file) ? read(file) : null;
const record = (file,id) => file + '.relay-' + id + '.json';
const alive = x => {
  if (!x || !x.enabled || !x.pid || Date.now()-x.at > 150000) return false;
  try { process.kill(x.pid,0); return true; } catch { return false; }
};
export const timing = fast => fast === true ? {poll:4000,grace:8000} : {poll:5000,grace:20000};
// Samples drive the clock. No delayed transition may fire without a fresh pair.
const machine=createMachine({initial:'waiting',states:{
  waiting:{on:{IDLE:'grace'}},
  grace:{on:{IDLE:[{guard:({event})=>event.elapsed>=event.grace,target:'notify'},{target:'grace'}]}},
  notify:{}
}});
const blank={idleSince:null,idleCredit:0};
const zero=(o,mode)=>({...o,...blank,mode});
// Opt-in for this observer only. A normal handoff gets its own quiet period;
// only after it expires can fresh idle samples earn credit for the current ticket.
const handoffMs=30000;
function automatic(state,now) {
  const last=state.journal.at(-1), at=Date.parse(last?.at);
  if(!Number.isFinite(at)||now-at<handoffMs) return false;
  return state.phase==='solve' ? last.action==='review' && last.round+1===state.round && last.actor===state.solver :
    last.action==='submit' && last.round===state.round && last.actor===state.solver;
}
export function plan(state,actor,peer,previous,now,grace=20000,options={}) {
  const a=assignment(state), {ticket,due}=a, {self,run,build:version,armed}=options;
  if(!state.people.includes(actor)||actor===due||peer?.id!==due) return zero(a,'not-peer');
  if(previous?.ticket===ticket && previous.attempt) return zero({...a,attempt:previous.attempt},'already-attempted');
  if(state.stop||state.paused) return zero(a,'handoff');
  if(options.cancelled===ticket) return zero(a,'cancelled');
  const manual=armed===ticket;
  if(!manual && (options.autoRescue!==true||!automatic(state,now))) return zero(a,'handoff');
  if(self?.id!==actor||!run||!version||![8000,20000].includes(grace)||!Number.isSafeInteger(now)||
     ![self,peer].every(x=>x.title&&x.epoch&&x.runtime==='idle')) return zero(a,'not-idle');
  const key=JSON.stringify([actor,self.title,self.epoch,due,peer.title,peer.epoch,run,version,grace,manual]);
  const gap=now-previous?.sampledAt, poll=timing(grace===8000).poll;
  // The poll interval is a hard maximum, not a grace extension.
  const same=previous?.ticket===ticket && previous.key===key && ['grace','notify'].includes(previous.mode) &&
    gap>=0 && gap<=poll && Number.isSafeInteger(previous.idleSince) && previous.idleSince<=previous.sampledAt;
  const idleSince=same?previous.idleSince:now,elapsed=now-idleSince;
  const from=machine.resolveState({value:same?'grace':'waiting',context:{}});
  const [to]=transition(machine,from,{type:'IDLE',elapsed,grace});
  return {...a,key,idleSince,idleCredit:Math.min(elapsed,grace),sampledAt:now,mode:to.value};
}
export function argsFor(peer) {
  return [path.join(bin,'mobius.mjs'),'send','--target',peer.id,'--expect-title',peer.title,
    '--no-goal','--text-file','-'];
}
export function notify(file, state, peer, send=spawnSync) {
  const { ticket, due, next } = assignment(state);
  if (due !== peer.id || peer.runtime !== 'idle') throw Error('待办人与空闲会话不符');
  const message = 'HS-RELAY-' + ticket + ' 莫比乌斯待办提醒。请先用 node "'+path.join(bin,'rotation.mjs')+
    '" status "'+file+'" 复查。仅当票号仍匹配且本人是 due 时处理第 '+state.round+' 轮 '+next+
    '。若为 resume，只提示有成果排队，不得代替本人恢复；先核对最新用户消息。若仅改格式或询问进度，回应后继续原待办。明确暂停、取消或任务变更时遵从最新要求。请回执实际进展或具体阻碍，禁止目标命令。';
  const r=send(process.execPath,argsFor(peer),{input:message,encoding:'utf8',timeout:75000,windowsHide:true});
  if (r.status !== 0 || r.error || r.signal) return 'uncertain';
  let receipt;
  try { receipt = JSON.parse(r.stdout); } catch { return 'uncertain'; }
  // 回执只认本次正文的完整五步记录。缺项、乱序或矛盾一律保留未决，不能据此重发。
  const expected = ['preflight:ok','send:ok','goal:skipped','verify:ok','goalstate:ok'];
  const verified = receipt?.accepted === true && receipt.target === due &&
    receipt.bytes === Buffer.byteLength(message, 'utf8') &&
    receipt.goal?.sent === false && receipt.goal.reason === 'body-only' &&
    Array.isArray(receipt.trace) && receipt.trace.length === expected.length &&
    expected.every((item, i) => receipt.trace[i] === item);
  return verified ? 'sent' : 'uncertain';
}
const attempts=r=>{
  const a=r?.observation;
  return a?.ticket && a.attempt ? {...r.attempts,[a.ticket]:a.attempt} : {...r?.attempts};
};
const stamp=()=>({at:Date.now(),pid:process.pid,build});
function owns(r,w) {
  return r?.enabled && r.token===w.token && r.run===w.run && r.build===build && r.pid===w.pid;
}
function sample(s,r,w,env,prev,now) {
  const a=assignment(s), attempt=attempts(r)[a.ticket];
  if(attempt) return zero({...a,attempt},'already-attempted');
  if(env.actor!==w.actor || !s.people.includes(w.actor) || !s.people.includes(r.peer) || r.peer===w.actor)
    throw Error('会话已改变');
  const self=env.peer(w.actor), target=env.peer(r.peer);
  if(target.title!==r.title || self.title!==r.selfTitle) throw Error('标题已改变');
  return plan(s,w.actor,target,prev,now,timing(r.fast).grace,{
    self,armed:r.arm?.ticket,autoRescue:r.autoRescue,cancelled:r.cancelled,
    run:r.run+':'+r.arm?.id,build});
}
// Both the claim and the last check re-sample under the rotation lock. The side
// transaction is synchronous and always second. A failed recheck consumes no send.
export async function verifyClaim(input,w,proposal,final=false,probe=live) {
  if(proposal?.mode!=='notify') return false;
  return locked(input,async(s,file)=>{
    const {ticket,due}=assignment(s), side=record(file,w.actor);
    if(ticket!==proposal.ticket || w.actor===due || !s.people.includes(w.actor)) return false;
    const started=Date.now(), env=await probe();
    let result=false;
    transact(side,r=>{
      const prior=r?.observation;
      // sample below rechecks the manual arm or automatic policy under the locks.
      if(!owns(r,w)||r.cancelled===ticket||r.peer!==due||prior?.ticket!==ticket||
         prior.key!==proposal.key || prior.sampledAt!==proposal.sampledAt || prior.mode!=='notify' ||
         (final ? attempts(r)[ticket]!=='reserved'||prior.claimId!==proposal.claimId||!proposal.claimId : !!attempts(r)[ticket])) return r;
      const now=Date.now();
      if(now-started>1000 || now<started || fingerprint()!==build || assignment(read(file)).ticket!==ticket) return r;
      // Only this exact claimId may recheck its own reservation. Don't feed
      // that reservation back into the ordinary duplicate-suppression branch.
      const fresh=sample(s,{...r,attempts:{},observation:null},w,env,{...prior,attempt:null},now);
      if(fresh.mode!=='notify') return r;
      if(final){
        // Consume the reservation before I/O. A crash in either send window is non-retryable.
        result={state:s,peer:env.peer(due)};
        return {...r,attempts:{...attempts(r),[ticket]:'uncertain'},observation:{...prior,attempt:'uncertain'}};
      }
      result={...prior,attempt:'reserved',claimId:randomUUID()};
      return {...r,at:now,attempts:{...attempts(r),[ticket]:'reserved'},observation:result};
    });
    return result;
  });
}
export const claim=(file,w,o,probe)=>verifyClaim(file,w,o,false,probe);
async function watch(file,token,actor) {
  const side=record(file,actor), w={actor,token,run:randomUUID(),pid:process.pid};
  // Never seed the clock from disk, even if a previous worker died in grace.
  transact(side,r=>{
    if(!r?.enabled||r.token!==token||r.pid||r.run||r.build!==build) throw Error('观察已撤销或已启动');
    return {...r,...stamp(),run:w.run,attempts:attempts(r),observation:null};
  });
  let errors=0, prev=null;
  function update(fn) {
    return transact(side,r=>{
      if(!owns(r,w)) throw Error('观察已撤销');
      return {...r,...fn(r),...stamp()};
    });
  }
  while(true) {
    const old=read(side);
    if(!owns(old,w)) return;
    try {
      if(fingerprint()!==build){update(()=>({enabled:false,observation:null,error:'版本已变更'}));return;}
      const begin=Date.now(), before=assignment(read(file)).ticket;
      const env=await live(), s=read(file), now=Date.now();
      if(now<begin||now-begin>1000) throw Error('采样超时');
      if(assignment(s).ticket!==before) prev=null;
      const observation=sample(s,old,w,env,prev,now);
      const saved=update(r=>({error:null,observation:r.arm?.id===old.arm?.id &&
        r.cancelled===old.cancelled && r.autoRescue===old.autoRescue ? observation:null}));
      prev=saved.observation;
      if(prev?.mode==='notify') {
        const reserved=await claim(file,w,prev);
        prev=null;
        if(reserved) {
          const final=await verifyClaim(file,w,reserved,true);
          const attempt=final?notify(file,final.state,final.peer):'cancelled';
          update(r=>{
            if(r.observation?.claimId!==reserved.claimId)throw Error('认领已失效');
            return {arm:null,attempts:{...attempts(r),[reserved.ticket]:attempt},
              observation:zero({...reserved,attempt},'already-attempted')};
          });
        }
      }
      errors=0;
    } catch(e) {
      prev=null;
      errors++;
      if(!owns(read(side),w))return;
      update(r=>({error:String(e.message).slice(0,160),attempts:attempts(r),
        observation:zero(r.observation,'error'),...(errors>=3?{enabled:false}:{})}));
      if(errors>=3)return;
    }
    // Leave room for host and scheduler latency, rather than counting it as a missed poll.
    await delay(errors?30000:timing(old.fast).poll-500);
  }
}
async function main([cmd,input,token,original]) {
  if(!input||!['start','stop','status','worker','arm','cancel'].includes(cmd)) throw Error('relay.mjs start|stop|status|arm|cancel STATE');
  const file=canonical(input);
  if(cmd==='worker') return watch(file,token,original);
  const s=read(file), {actor,peer}=await live();
  if(!s.people.includes(actor)) throw Error('会话不匹配');
  const other=peer(s.people.find(id=>id!==actor)), self=peer(actor), side=record(file,actor);
  if(cmd==='start') {
    if(![self,other].every(x=>x.title && x.epoch)) throw Error('无法确认会话');
    const flags=[token,original].filter(Boolean);
    if(flags.some(x=>!['--fast','--auto-rescue'].includes(x))||new Set(flags).size!==flags.length||process.argv.length>6)
      throw Error('start STATE [--fast] [--auto-rescue]');
    const run=randomUUID();
    transact(side,r=>{
      if(alive(r)||(r?.enabled&&Date.now()-r.at<150000)) throw Error('已启动或正在启动');
      return {fast:flags.includes('--fast'),autoRescue:flags.includes('--auto-rescue'),cancelled:r?.cancelled,
        token:run,enabled:true,at:Date.now(),pid:null,build,
        peer:other.id,title:other.title,selfTitle:self.title,attempts:attempts(r),arm:null,observation:null};
    });
    const child=spawn(process.execPath,[script,'worker',file,run,actor],{detached:true,windowsHide:true,stdio:'ignore'});
    child.unref();
    await delay(1400);
    if(!alive(read(side))) throw Error('观察进程启动未确认，检查 status，勿重复启动');
  }
  if(cmd==='stop')transact(side,r=>({...r,enabled:false,arm:null,attempts:attempts(r),observation:null,at:Date.now()}));
  if(cmd==='arm'||cmd==='cancel')await locked(file,current=>{
    const {ticket,due}=assignment(current);
    if(token!==ticket||due!==other.id||!current.people.includes(actor))throw Error('票号或观察方不符');
    transact(side,r=>{
      if(!alive(r)||r.build!==build||r.peer!==due) throw Error('观察器未就绪');
      if(cmd==='cancel')return {...r,arm:null,cancelled:ticket,attempts:attempts(r),observation:null};
      if(current.stop||current.paused||attempts(r)[ticket]||r.arm?.ticket===ticket)throw Error('暂停、已预留或重复救援');
      return {...r,cancelled:null,arm:{ticket,id:randomUUID()},observation:null};
    });
  });
  console.log(JSON.stringify({...assignment(read(file)),build,observers:s.people.map(id=>{
    const r=optional(record(file,id));
    return {id,fast:!!r?.fast,alive:alive(r)&&r.build===build,currentBuild:r?.build===build,build:r?.build,
      pid:r?.pid,at:r?.at,armed:r?.arm?.ticket,autoRescue:r?.autoRescue===true, cancelled:r?.cancelled,
      observation:r?.observation,error:r?.error};
  })}));
}
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1]))===script) {
  main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
}

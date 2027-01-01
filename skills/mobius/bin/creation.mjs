import {locate, diskBlocks, validWindow} from './hooks/verify.mjs';
// Three public states. Everything else is evidence, never a second source of ownership.
import {randomUUID,createHash} from 'node:crypto';
import {mkdirSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,dirname} from 'node:path';
import {transact} from './rotation.mjs';
import {assertText} from './core.mjs';

export const registry=join(homedir(),'.local','state','mobius-creation-v2.json');
const uuid=x=>typeof x==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
function need(ok,why){ if(!ok) throw new Error(why); }
// Research consent and shutdown are disjoint. Only a receipt advances either.
const working=['work','plan','trial','propose','stop'];
const negotiating=['accept','revise','withdraw'];
const actions={
  work:working, accept:working, trial:working, decline:working, withdraw:working,
  plan:negotiating, revise:negotiating,
  propose:['agree','decline'], agree:['confirm','decline'],
  confirm:['ack','decline'], ack:[], stop:['seen']
};
const exiting=new Set(['propose','agree','confirm','ack','seen','stop']);
export function checkIntent(kind,exit){
  need(exiting.has(kind)===exit,exiting.has(kind)
    ? 'stop/propose 退出须加 --exit；stop 通知对方并在收悉后封存；讨论方案用 plan / revise / accept，普通交接用 work'
    : '本动作不接受 --exit');
}
function available(kind,agreement,remaining,requirePlan){
  return actions[kind].filter(k=>{
    if(k==='work') return !requirePlan || !!agreement;
    if(k==='trial') return !!agreement && remaining>0;
    return true;
  });
}
// Only ownership alternates. Both participants reason and test in every work turn.
const domain='双域';
// Receipts record delivery only. Ask for evidence once each person has had
// repeated work turns, even when plan/trial messages intervened.
function reviewDue(s,sender){
  const [a,b]=s.members;
  let left=Number(sender===a),right=Number(sender===b);
  for(const e of s.log){
    if(e.kind!=='work') continue;
    if(e.from===a) left++; else right++;
    if(left>=2 && right>=2) return true;
  }
  return false;
}
const reviewPrompt='复查协作方法：按实际成果核对双方。即使票据全对，长期一方只审、另一方只改或固定一方发布也要纠偏。交换身份核对授权和在途操作，缺证待核。';
function envelopeHeader(id,n,kind,mid,ticket){
  return 'HS-MOBIUS '+id+' #'+n+' '+kind+' '+mid+' prev='+ticket;
}
// A whole payload can be misplaced together with its digest. Bind it to
// the selected ledger event without depending on versioned prose below it.
function checkEnvelope(s){
  const p=s?.pending;
  if(p) need(typeof p.text==='string' &&
    p.text.startsWith(envelopeHeader(s.id,p.n,p.kind,p.id,p.prev)+'\n'),'原信封编号不符');
}
function envelope(s,n,kind,mid,ticket,text,actor){
  const id=s.id;
  const returning=kind==='work' && s.log.at(-1)?.kind==='work';
  let focus='';
  if(kind==='work'){
    focus='完整主体轮换，每位持票人内部完成可说域 ⇄ 显形域。两个平等、自主、完整的主体，彼此检验，共同创造。没有永久的创造者、修改者、审查者或发布者。只要授权覆盖，当前持票主体负责修改、验证和发布，换手后由另一个主体完整接管。同一资源不并写，交清版本与在途回执，结果不明先查，换手不扩权。事实判断以证据为准，可反驳用户、同伴和自己。遵守授权和停令。回到共同愿望，独立预测与实测，能修就在授权内自主修正并复验。交接整个问题、最新成果、反例和边界，彼此检验、共同创造。互反：什么证据会改变判断？';
    if(returning) focus+='同题核自己预测，先核允许动作。同题再加同一证据，下一步会分开吗？';
    if(reviewDue(s,actor)) focus+=reviewPrompt;
  }else if(kind==='trial') focus='在本次试作内完成双域检验。';
  const hint=kind==='stop'?'【强制停止通知；收悉后封存，不需批准】':
    exiting.has(kind)?'【退出协作，不是研究共识】':
    ['plan','revise','accept','withdraw'].includes(kind)?'【方案协商，不退出；accept 只同意上一票方案】':
    kind==='trial'?'【探索试作，占一份共享额度，非原题验收】':'【工作交接，不退出】';
  return envelopeHeader(id,n,kind,mid,ticket)+
    '\n'+hint+focus+'\n'+text;
}
function checkEvent(e,n,from,to,prev,kind) {
  if(e.replacements!==undefined){
    need(Array.isArray(e.replacements),'换票记录异常');
    const retired=new Set();
    for(const [i,r] of e.replacements.entries()){
      need(uuid(r.id) && !retired.has(r.id) && r.id!==e.id && r.id!==prev &&
        r.next===(e.replacements[i+1]?.id??e.id) && r.by===from &&
        ['force-rotate','epoch-changed'].includes(r.reason) && Number.isSafeInteger(r.at) &&
        /^[a-f0-9]{64}$/.test(r.digest),'换票链断裂');
      retired.add(r.id);
    }
  }
  need(e?.n===n && e.from===from && e.to===to && e.prev===prev &&
    uuid(e.id) && actions[kind].includes(e.kind) && /^[a-f0-9]{64}$/.test(e.digest),
    '轮换或回执链断裂');
}
export function replay(s){
  checkEnvelope(s);
  return replayChain(s);
}
function replayChain(s){
  need(s?.members?.length===2 && uuid(s.id) && Array.isArray(s.log),'缺协作记录');
  need(s.observeFirst===undefined||typeof s.observeFirst==='boolean','起始域无效');
  const [a,b]=s.members;
  need(uuid(a) && uuid(b) && a!==b,'成员无效');
  let from=a,to=b,kind='work',prev=s.id,n=0;
  const ids=new Set([prev]);
  const modern=s.protocol===3;
  need(s.protocol===undefined || modern,'未知协作协议');
  const requirePlan=s.requirePlan===true;
  need(s.requirePlan===undefined || (modern && typeof s.requirePlan==='boolean'),'共识策略无效');
  const budget=modern?s.trials:0;
  need(Number.isSafeInteger(budget) && budget>=0,'试作额度无效');
  let agreement=null,remaining=budget;
  function policy(e){
    need(available(kind,agreement,remaining,requirePlan).includes(e.kind),'未同意方案或试作额度已用尽');
    if(modern || Object.hasOwn(e,'exit')) checkIntent(e.kind,e.exit===true);
  }
  for (const e of s.log){
    checkEvent(e,++n,from,to,prev,kind);
    need(!ids.has(e.id) && e.proof==='inbox','重复或缺回执');
    policy(e);
    if(e.kind==='plan'||e.kind==='revise') agreement=null;
    if(e.kind==='accept') agreement={plan:prev,accepted:e.id};
    if(e.kind==='trial') remaining--;
    ids.add(e.id);
    [from,to]=[to,from];
    kind=e.kind; prev=e.id;
  }
  if(s.pending){
    const p=s.pending;
    checkEvent(p,n+1,from,to,prev,kind);
    policy(p);
    need(!s.seen && !s.closed && !ids.has(p.id) && typeof p.text==='string' &&
      sha(p.text)===p.digest,'待发内容异常');
    // A pending envelope is already the handoff. A receipt settles that same turn.
    return {turn:n+2,domain,owner:to,peer:from,ticket:p.id,phase:'handoff',message:p.id,
      delivery:p.claim?'claimed':'queued',delivered:false,agreement,requirePlan,
      trials:{budget,remaining},next:[],requiresExitFlag:[],canSend:false,canExit:false,
      handoff:{from,to,previous:prev,kind:p.kind,queuedAt:p.queuedAt,
        replacements:p.replacements?.length??0}};
  }
  if(s.seen) need((s.seen.kind==='stop' && kind==='stop' && s.seen.id===prev && s.seen.by===from) ||
    (s.seen.kind!=='stop' && kind==='ack' && s.seen.by===from && s.seen.id===prev),'缺少末次知悉');
  if(s.closed) need(s.seen && s.closed===prev,'缺少关闭依据');
  const next=kind==='ack' ? ['seen'] : available(kind,agreement,remaining,requirePlan);
  const phase=s.closed||s.seen?.kind==='stop'?'sealed':s.seen?'sealing':exiting.has(kind)?'exit':
    kind==='plan'||kind==='revise'?'negotiation':requirePlan&&!agreement?'await-plan':'work';
  const options=s.seen?[]:next;
  return {turn:n+1,domain,...(n===0?{startFrom:s.observeFirst?'显形域':'可说域'}:{}),owner:from,peer:to,ticket:prev,phase,agreement,requirePlan,
    ...(phase==='work' && reviewDue(s)?{methodReview:reviewPrompt}:{}),
    trials:{budget,remaining},next:options,requiresExitFlag:options.filter(k=>exiting.has(k)),
    ...(s.interruptedDaily?.length?{interruptedDaily:s.interruptedDaily,warning:'旧日常进程已退出，送达未明，先核对原消息，禁止重发'}:{})};
}
export function inspect(s,probe){
  try {
    const t=replay(s);
    // Closure is historical evidence; a new run cannot reopen a sealed pair.
    if(s.closed||s.seen?.kind==='stop') return {state:'关',phase:'sealed',canExit:true,canSend:false,
      ticket:t.ticket,turn:t.turn-1,next:[],trials:t.trials,agreement:t.agreement};
    const runs=s.members.map(id=>{
      const r=probe(id);
      return r?.epoch ? r.runtime : 'unknown';
    });
    const invalid=why=>({...t,state:'非法',why,canSend:false,canExit:false});
    if(runs.some(x=>!['running','idle'].includes(x))) return invalid('身份或运行态无法确认');
    const on=s.members.filter((_,i)=>runs[i]==='running');
    if(s.pending){
      if(s.pending.claim) return {...invalid('已认领，只能核对原回执，禁止重发'),recovery:'recover'};
      return {...t,state:'开',yieldNow:on.includes(s.pending.from),
        recovery:on.includes(s.pending.from)?'force-rotate':null,
        why:'交接已登记，尚未认领；按原票核对派送状态，禁止另发'};
    }
    if(!on.length) return s.seen ?
      {state:'关',phase:'sealing',canExit:true,canSend:false,turn:t.turn-1,ticket:t.ticket,next:[]} :
      invalid('双方空闲且缺少退出共识');
    if(s.seen&&on.length===2)return invalid('封存须等待双方空闲');
    if(!on.includes(t.owner)) return invalid('运行主体与轮次不符');
    return {...t,state:'开',canExit:false,canSend:!s.seen && !t.next.includes('seen'),
      next:s.seen?[]:t.next};
  } catch(e){return {state:'非法',why:e.message,canSend:false,canExit:false};}
}
function validate(book){
  need(book?.schema===2 && Array.isArray(book.pairs) && Array.isArray(book.daily),'协作账本异常');
  const used=new Set();
  for(const s of book.pairs){
    // Keep structural validation global. A misplaced envelope freezes
    // its own pair at selection, not independent work in the same book.
    replayChain(s);
    if(!s.closed && s.seen?.kind!=='stop') for(const id of s.members){
      need(!used.has(id),'同一主体重复登记'); used.add(id);
    }
  }
  return book;
}
export function readBook(file=registry){
  try{return validate(JSON.parse(readFileSync(file,'utf8')));}
  catch(e){if(e.code==='ENOENT') return {schema:2,pairs:[],daily:[]}; throw e;}
}
function change(file,fn){
  mkdirSync(dirname(file),{recursive:true});
  let result;
  transact(file,old=>{
    const book=validate(old===null ? {schema:2,pairs:[],daily:[]} : structuredClone(old));
    result=fn(book);
    return validate(book);
  });
  return result;
}
function pair(book,id){
  const p=book.pairs.find(p=>p.id===id);
  need(p,'协作编号不存在');checkEnvelope(p);return p;
}
// Missing PID is evidence the local writer has gone, not evidence of delivery.
// Never reclaim a live/reused PID or infer death from a permissions error.
function abandoned(pid){
  if(!Number.isInteger(pid)||pid<1) return false;
  try{process.kill(pid,0);return false;}catch(e){return e.code==='ESRCH';}
}
export function begin(file,actor,other,probe,trials=0,requirePlan=false,observeFirst=false){
  return change(file,book=>{
    const s={id:randomUUID(),protocol:3,trials,requirePlan,...(observeFirst?{observeFirst}:{}),members:[actor,other],log:[]};
    need(inspect(s,probe).state==='开','启动须本人运行且双方身份可核实');
    const overlaps=d=>d.people.some(x=>s.members.includes(x));
    const stale=book.daily.filter(d=>overlaps(d)&&abandoned(d.pid));
    if(stale.length){
      s.interruptedDaily=stale.map(d=>d.id);
      book.daily=book.daily.filter(d=>!stale.includes(d));
    }
    need(!book.daily.some(overlaps),'日常消息尚未发完');
    book.pairs.push(s);
    return s.id;
  });
}
// Even legacy loop/relay calls must take this guard at the actual POST.
export async function ordinary(file,self,target,post){
  const id=randomUUID(),people=[self,target].map(x=>String(x).toLowerCase());
  change(file,book=>{
    need(!book.pairs.some(p=>!p.closed && p.members.some(x=>people.includes(x))),
      '创造模式中只能用 turn，禁止日常消息、目标帧、代发和提醒绕过轮换');
    book.daily.push({id,people,pid:process.pid});
  });
  try{return await post();}
  finally{change(file,book=>{book.daily=book.daily.filter(d=>d.id!==id);});}
}
// Preview and queue use the same checks. Queue always samples again under lock.
function prepare(s,actor,ticket,kind,text,probe,exit){
  const t=inspect(s,probe);
  need(t.canSend && t.owner===actor && ticket===t.ticket,'非本人轮次、票过期或状态非法');
  checkIntent(kind,exit);
  need(t.next.includes(kind),'当前阶段 '+t.phase+' 只允许 '+t.next.join('/'));
  const checked=assertText(text,59000);
  need(checked.ok && text.trim(),checked.ok?'正文为空':checked.detail);
  const mid=randomUUID();
  const body=envelope(s,t.turn,kind,mid,ticket,text,actor);
  need(assertText(body).ok && Buffer.byteLength(JSON.stringify({requestId:mid,message:body}),'utf8')<=64000,
    '含转义和信封的请求体超过 64000 字节');
  const epochs=s.members.map(x=>probe(x).epoch);
  need(epochs.every(Boolean),'运行代次缺失');
  return {id:mid,from:actor,to:t.peer,n:t.turn,prev:ticket,kind,exit,
    text:body,digest:sha(body),epochs,queuedAt:Date.now()};
}
export function preview(file,id,actor,ticket,kind,text,probe,exit=false){
  const s=pair(readBook(file),id);
  const {text:body,epochs,...event}=prepare(s,actor,ticket,kind,text,probe,exit);
  // Pure counterfactual: no write, no POST, no actionable next ticket.
  const after=replay({...s,log:[...s.log,{...event,proof:'inbox'}]});
  return {preview:true,queued:false,id,ticket,kind,bytes:Buffer.byteLength(body),
    ifDelivered:{domain:after.domain,...(after.methodReview?{methodReview:after.methodReview}:{}),phase:after.phase,owner:after.owner,next:after.next,trials:after.trials,
      requiresExitFlag:after.requiresExitFlag}};
}
export function queue(file,id,actor,ticket,kind,text,probe,exit=false){
  return change(file,book=>{
    const s=pair(book,id);
    s.pending=prepare(s,actor,ticket,kind,text,probe,exit);
    return s.pending.id;
  });
}
// Reissue only the transport ticket. Never switch the recipient back or replay a POST.
function rebind(s,actor,mid,probe,forced){
  const p=s.pending;
  need(p && p.from===actor && p.id===mid && !p.claim,'只能恢复未认领的本人消息');
  const endpoints=s.members.map(probe);
  need(endpoints.every((r,i)=>r?.epoch && ['running','idle'].includes(r.runtime) && (s.members[i]!==actor || r.runtime==='running')),
    '恢复须本人运行且双方运行代次可核实');
  const epochs=endpoints.map(r=>r.epoch);
  if(forced || epochs.some((e,i)=>p.epochs[i]!==e)){
    const next=randomUUID();
    const header=envelopeHeader(s.id,p.n,p.kind,mid,p.prev);
    (p.replacements??=[]).push({id:mid,next,by:actor,at:Date.now(),digest:p.digest,
      reason:forced?'force-rotate':'epoch-changed'});
    p.text=envelopeHeader(s.id,p.n,p.kind,next,p.prev)+p.text.slice(header.length);
    p.id=next;
    p.digest=sha(p.text);
    p.epochs=epochs;
  }
  return p.id;
}
export function rearm(file,id,actor,mid,probe){
  return change(file,book=>rebind(pair(book,id),actor,mid,probe,false));
}
export function forceRotate(file,id,actor,ticket,probe){
  return change(file,book=>{
    const s=pair(book,id);
    if(s.pending) return rebind(s,actor,ticket,probe,true);
    // A voluntary pass uses the ordinary work policy, not a forged plan or consent.
    s.pending=prepare(s,actor,ticket,'work','自主换手。请按现有共识继续，自主选择下一步。',probe,false);
    return s.pending.id;
  });
}
export function pending(file,id,mid){
  const p=pair(readBook(file),id).pending;
  need(p && p.id===mid,'待发票已换手或不存在');return p;
}
export function claim(file,id,mid,actor,probe){
  return change(file,book=>{
    const s=pair(book,id),p=s.pending;
    need(p && p.id===mid && !p.claim && p.from===actor,'代发、重复认领或票过期');
    need(s.members.map(probe).every((r,i)=>r?.epoch && r.epoch===p.epochs[i] && ['running','idle'].includes(r.runtime)),
      '运行身份不明或代次变化');
    p.claim=Date.now();return p;
  });
}
export function received(file,id,mid,proof){
  return change(file,book=>{
    const s=pair(book,id),p=s.pending;
    need(p && p.id===mid && p.claim && proof===p.digest,'未认领、过期或无同文回执');
    const {text,epochs,...e}=p;
    s.log.push({...e,proof:'inbox',at:Date.now()});delete s.pending;
    return replay(s);
  });
}
export function seen(file,id,actor,ticket,probe,exit=false){
  checkIntent('seen',exit);
  return change(file,book=>{
    const s=pair(book,id),t=inspect(s,probe);
    need(t.state==='开' && t.owner===actor && t.ticket===ticket && t.next.includes('seen'),'本人未收到最终确认');
    const stopping=s.log.at(-1)?.kind==='stop';
    need(!stopping || exit,'强制停止通知须用 --exit 核收');
    s.seen={by:actor,id:ticket,...(stopping?{kind:'stop'}:{})};return ticket;
  });
}
export function seal(file,id,probe){
  return change(file,book=>{
    const s=pair(book,id),t=inspect(s,probe);
    need(!s.closed,'协作已封存');
    need(t.state==='关' && t.canExit,'退出回执不全或双方未空闲');
    s.closed=t.ticket;return t;
  });
}
export function report(file,id,probe){return inspect(pair(readBook(file),id),probe);}
export async function reconcile(file,id,mid,api){
  const p=pending(file,id,mid);
  need(p.claim,'未曾认领');
  const res=await api('/api/sessions/'+p.to+'/messages');
  const ctx={text:p.text,requestId:mid,sentAt:p.claim,strict:true,target:p.to};
  need(validWindow(res,p.to),'收件窗口不可用，禁止重发');
  let hit=locate(res.json.messages,ctx);
  if (!hit.found && !hit.kind && res.json.truncated===true) {
    const r=await api('/api/sessions/runtimes');
    const targets=r.status===200 && r.json?.runtimes?.filter(x=>x.sessionId===p.to);
    if (targets?.length===1) hit=locate(diskBlocks(targets[0].sessionPath)??[],ctx);
  }
  need(hit.kind==='exact' && !hit.bad,'收件窗口没有相同编号及正文，保持冻结，禁止重发');
  return received(file,id,mid,p.digest);
}

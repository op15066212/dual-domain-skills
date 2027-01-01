// Transport diagnostics never grant authority. The ledger's atomic claim
// remains the only permit for POST, including after a courier process exits.
import fs from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {pending,reconcile} from './creation.mjs';

function alive(pid){
  if(!Number.isSafeInteger(pid)||pid<1)return false;
  try{process.kill(pid,0);return true;}catch(e){return e.code!=='ESRCH';}
}
// One bounded, non-content diagnostic per pair. Ignore old or torn records.
function pathFor(file,id){return file+'.'+id+'.delivery';}
export function note(file,id,ticket,worker,watcher,stage){
  try{
    fs.writeFileSync(pathFor(file,id),JSON.stringify({ticket,worker,watcher,stage,at:Date.now()}),{mode:0o600});
  }catch{/* Missing telemetry must never cause another send. */}
}
export function health(file,id,p){
  if(!p)return undefined;
  const ageMs=Math.max(0,Date.now()-p.queuedAt);
  let info;
  try{info=JSON.parse(fs.readFileSync(pathFor(file,id),'utf8'));}catch{}
  if(info?.ticket!==p.id)return {ageMs,stage:'unobserved',needsAttention:true};
  const workerPresent=alive(info.worker),watcherPresent=alive(info.watcher);
  return {ageMs,stage:info.stage,observedAt:info.at,workerPresent,watcherPresent,
    needsAttention:(!workerPresent&&!watcherPresent)||ageMs>600000};
}

// A sibling, not a child of the courier. No polling of the host while the
// courier is alive. Stop on replacement; never rebind epochs or rotate here.
export async function watch(file,id,mid,worker,{sample,attempt,delay=sleep,limit=600}){
  const deadline=Date.now()+600000;
  let last;
  function mark(stage){
    if(last!==stage)note(file,id,mid,worker,process.pid,stage);
    last=stage;
  }
  for(let i=0;i<limit&&Date.now()<deadline;i++){
    const p=pending(file,id,mid);
    if(alive(worker)){await delay(1000);continue;}
    try{
      const {actor,peer,api}=await sample();
      if(Date.now()>=deadline)break;
      if(actor!==p.from){mark('identity-changed');return;}
      if(p.claim){
        mark('checking-receipt');
        try{return await reconcile(file,id,mid,api);}
        catch{mark('receipt-unconfirmed');}
      }else{
        const a=peer(actor),b=peer(p.to),k=(p.n-1)%2;
        if((a.epoch&&a.epoch!==p.epochs[k])||(b.epoch&&b.epoch!==p.epochs[1-k])){
          mark('epoch-changed');return;
        }
        if(a.epoch&&b.epoch&&[a.runtime,b.runtime].every(x=>x==='idle'||x==='running')){
          mark('taking-over');
          return await attempt();
        }
        mark('waiting-for-identity');
      }
    }catch{mark('probe-or-delivery-failed');}
    await delay(Math.min(1000*(i+1),5000));
  }
  mark('timed-out');
}

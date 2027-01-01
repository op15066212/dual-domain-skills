// @guards - 双端采样，纯内存，兼容原 plan 参数以验证旧版本确实失败。
import assert from 'node:assert/strict';
import {assignment,start,step} from './rotation.mjs';
import {plan,timing} from './relay.mjs';
const A='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', B='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const first=start(A,B,'relay regression');
const review=step(first,A,'submit',{version:'v1',evidence:'local',ticket:assignment(first).ticket});
const fails=[];
for(const s of [first,review]) for(const fast of [true,false]) {
  const {due,ticket}=assignment(s), actor=s.people.find(id=>id!==due);
  const {poll:p,grace:g}=timing(fast);
  const idle=id=>({id,title:id,runtime:'idle',epoch:'host:1'});
  const self=idle(actor), peer=idle(due), opts={self,run:'r1',build:'b1',armed:ticket};
  const sample=(prev,t,other=peer,extra={})=>plan(s,actor,other,prev,t,g,{...opts,...extra});
  const seq=(extra={},end=g)=>{let r;for(let t=0;t<=end;t+=p) r=sample(r,t,peer,extra);return r};
  const before=seq({},g-p), broken=sample(before,g,{...peer,runtime:'running'});
  const back=sample(broken,g+p), early=sample(back,g+2*p);
  for(const [name,result] of Object.entries({missingSelf:seq({self:null}),busySelf:seq({self:{...self,runtime:'running'}}),
    busyPeer:early,gap:sample(sample(null,0),60000),normal:seq({armed:null})}))
    if(result.mode==='notify') fails.push(s.phase+'/'+g+'/'+name);
  if(fails.length) continue;
  assert.equal(broken.idleCredit,0);assert.equal(back.idleCredit,0);
  assert.equal(sample(before,g-1).mode,'grace');assert.equal(sample(before,g).mode,'notify');
  assert.equal(sample(before,g+1).idleCredit,0,'one millisecond beyond sample deadline');
  let r=early;for(let t=g+3*p;t<=2*g+p;t+=p)r=sample(r,t);
  assert.equal(r.mode,'notify');
  for(const runtime of ['running','unknown',undefined]) for(const side of ['self','peer']) {
    const reset=side==='self'?sample(before,g,peer,{self:{...self,runtime}}):sample(before,g,{...peer,runtime});
    assert.equal(reset.idleSince,null);assert.equal(reset.idleCredit,0);
  }
  for(const extra of [{run:'r2'},{build:'b2'},{self:{...self,epoch:'host:2'}},{armed:null}])
    assert.equal(sample(before,g,peer,extra).idleCredit,0);
  for(const prior of [{...before,ticket:'old'},{...before,mode:'error'},null])assert.equal(sample(prior,g).idleCredit,0);
  for(const attempt of ['reserved','delivered','unconfirmed','sent','uncertain'])
    assert.equal(sample({...before,attempt},g).mode,'already-attempted');
  assert.equal(plan(s,actor,peer,before,g,g).idleCredit,0);
  assert.equal(sample(before,g,null).idleCredit,0);
  assert.equal(sample(before,g-p-1).idleCredit,0);
}
assert.deepEqual(fails,[],'false positives: '+fails.join(' '));
// Reproduce R23: reviewer became solver, both idle, neither able to arm by hand.
const switched=step(review,B,'review',{ticket:assignment(review).ticket,version:'v1',verdict:'pass',evidence:'checked'});
for(const s of [switched,review]) for(const fast of [true,false]) {
  const {due,ticket}=assignment(s), actor=s.people.find(id=>id!==due), {poll,grace}=timing(fast);
  const started=Date.parse(s.journal.at(-1).at), idle=id=>({id,title:id,runtime:'idle',epoch:'same'});
  const opt={self:idle(actor),run:'w',build:'v',autoRescue:true};
  const tick=(prev,ms,extra={})=>plan(s,actor,idle(due),prev,started+ms,grace,{...opt,...extra});
  const series=(extra={})=>{let v;for(let t=30000;t<=30000+grace;t+=poll)v=tick(v,t,extra);return v;};
  assert.equal(tick(null,29999).mode,'handoff');
  assert.equal(tick(null,30000).idleCredit,0);
  assert.equal(series().mode,'notify','stalled ticket never rescues after handoff');
  assert.equal(series({autoRescue:false}).mode,'handoff');
  assert.equal(series({cancelled:ticket}).mode,'cancelled');
  assert.equal(series({cancelled:'previous-ticket'}).mode,'notify');
  const busy=tick(series(),30000+grace,{self:{...idle(actor),runtime:'running'}});
  assert.equal(busy.idleCredit,0);
  assert.equal(tick(busy,30000+grace+poll).idleCredit,0);
  assert.equal(tick({...series(),attempt:'sent'},90000).mode,'already-attempted');
  assert.equal(tick(series(),100000).idleCredit,0);
  assert.equal(plan({...s,paused:actor},actor,idle(due),null,started+80000,grace,opt).mode,'handoff');
  assert.equal(plan(first,B,idle(A),null,started+80000,grace,{...opt,self:idle(B)}).mode,'handoff');
}
console.log('PASS R23 unattended handoff, two timings, cancelled ticket, busy reset, restart and pause');
console.log('PASS dual idle, solve/review, 7999/8000, 19999/20000, resets, handoff, dedup');

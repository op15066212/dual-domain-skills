// @guards -   // 目标状态只归宿主；即使旧调用方要求恢复，也不能发第二帧。
import assert from 'node:assert/strict';
import {assertText} from './core.mjs';
import {run} from './hooks/goal.mjs';
import {run as verify} from './hooks/goalstate.mjs';

for (const message of ['/goal','/goal on','/goal on\n',' /GOAL\ton','/goal 新目标','/goal pause','/goal clear','\ufeff/goal on'])
  assert.equal(assertText(message).ok,false,message);
for (const text of ['目标说明：不要发送 /goal on','/goals','研究正文']) assert.ok(assertText(text).ok);
let calls=0;
const client={api:async()=>{calls++;throw Error('unexpected host access');}};
for (const phase of ['active','paused','complete','unknown','none']) {
  for(const objective of ['原目标','  ','']) for(const goal of [true,false,undefined]) {
    const ctx={accepted:true,goal,client,goalBefore:{hasGoal:!!objective,phase,objective}};
    assert.equal((await run(ctx)).code,'skipped');
    assert.deepEqual(ctx.goalFrame,{sent:false,reason:'body-only'});
    assert.ok((await verify(ctx)).ok);
  }
}
assert.equal((await run({client,accepted:false})).code,'no-accept');
assert.equal((await run({client,accepted:true,goalFrame:{sent:true}})).ok,false);
for(const goalFrame of [undefined,{sent:true},{sent:false,reason:'other'}])
  assert.equal((await verify({client,goalFrame})).ok,false);
assert.equal(calls,0);
console.log('PASS 45 组目标状态零访问；命令冒充正文与错误回执均拒绝');

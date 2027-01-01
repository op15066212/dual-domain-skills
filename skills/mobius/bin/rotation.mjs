import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { makeClient, readToken, resolveSelf } from './core.mjs';

const requireThat = (ok, message) => { if (!ok) throw new Error(message); };
const field = (value, name) => {
  requireThat(typeof value === 'string' && value.trim() && value.length <= 500, name + ' 必须非空且不超过 500 字符');
  return value;
};
const uuid = value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value ?? '');
export function start(a, b, task) {
  requireThat(uuid(a) && uuid(b) && a.toLowerCase() !== b.toLowerCase(), '必须是两个不同的 PiDeck 会话');
  return { schema: 1, collaborationId: randomUUID(), task: field(task, '任务'), people: [a,b], round: 1, solver: a,
    reviewer: b, phase: 'solve', artifact: null, paused: null, stop: null, journal: [] };
}

export function assignment(s) {
  requireThat(s.schema === 1 && s.people?.length === 2 && s.people.every(uuid)
    && s.people[0].toLowerCase() !== s.people[1].toLowerCase() && Number.isSafeInteger(s.round) && s.round > 0
    && s.solver === s.people[(s.round-1)%2] && s.reviewer === s.people[s.round%2]
    && ['solve','review'].includes(s.phase) && Array.isArray(s.journal)
    && (s.phase === 'review' ? !!s.artifact?.version : s.artifact === null), '角色、轮次或产物损坏');
  const due = s.phase === 'solve' ? s.solver : s.reviewer;
  requireThat((!s.paused || s.people.includes(s.paused)) && (!s.stop || (!s.paused &&
    s.stop.to === due && s.stop.from !== due && s.people.includes(s.stop.from) && uuid(s.stop.id))), '交接损坏');
  if (s.userRequest) {
    const {source,sha256} = s.userRequest;
    requireThat(path.isAbsolute(source) && createHash('sha256').update(fs.readFileSync(source)).digest('hex') === sha256,
      '用户原话文件未通过哈希校验，请从原消息恢复，不得改用交接摘要');
  }
  const ticket = createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0,24);
  const next = s.stop ? 'ack-stop/decline-stop' : s.paused === due ? 'resume' :
    s.phase === 'review' ? 'review' : s.paused ? 'queue' : 'submit';
  return {ticket, due, next};
}
export function step(previous, actor, action, data = {}, now = new Date().toISOString()) {
  requireThat(assignment(previous).ticket === data.ticket, '过期或缺少轮次票号');
  requireThat(previous.schema === 1 && previous.people.includes(actor), '不属于该协作');
  const s = structuredClone(previous);
  const peer = s.people.find(id => id !== actor);
  const due = s.phase === 'solve' ? s.solver : s.reviewer;
  let details;
  if (action === 'resume') {
    requireThat(s.paused === actor, '只能恢复自己的协作暂停标记');
    s.paused = null;
  } else {
    requireThat(s.paused !== actor, '你已暂停，必须先 resume');
    if (action === 'submit' || action === 'queue') {
      requireThat(s.phase === 'solve' && actor === s.solver, '本轮只允许指定求解人提交');
      requireThat(!s.stop, '先处理交接');
      requireThat((action === 'queue') === (s.paused === peer), '对端暂停时只能 queue，不能冒充已恢复');
      details = { version: field(data.version, '产物版本'), evidence: field(data.evidence, '入口') };
      const same = row => ['submit','queue'].includes(row.action) && row.actor !== actor &&
        row.details.version.trim().toLowerCase() === details.version.trim().toLowerCase() &&
        (row.details.evidence.trim() === details.evidence.trim() || /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/i.test(details.version.trim()));
      requireThat(!s.journal.some(same), '禁止把原产物换人署名后交给原作者核验');
      s.artifact = details;
      s.phase = 'review';
    } else if (action === 'review') {
      requireThat(s.phase === 'review' && actor === s.reviewer, '本轮只允许对方核验，作者不得自审');
      requireThat(!s.stop, '先结束待确认的交接');
      requireThat(data.version === s.artifact.version, '核验的产物版本不匹配');
      requireThat(['pass', 'revise'].includes(data.verdict), '裁决必须是 pass 或 revise');
      details = { ...s.artifact, verdict: data.verdict, check: field(data.evidence, '独立证据') };
      [s.solver, s.reviewer] = [s.reviewer, s.solver];
      s.round += 1;
      s.phase = 'solve';
      s.artifact = null;
    } else if (action === 'request-stop') {
      requireThat(!s.stop && !s.paused && actor !== due, '有待办一方不得停；已有交接或暂停时不得再停');
      requireThat(data.peer?.id === peer && data.peer.runtime === 'running',
        '没有读到对方宿主状态，拒绝交接');
      details = { id: randomUUID(), from: actor, to: peer, peer: data.peer, next: field(data.next, '交接说明') };
      s.stop = details;
    } else if (['ack-stop','cancel-stop','decline-stop'].includes(action)) {
      const h = s.stop;
      requireThat(h && h.id === data.id, '不存在匹配的待确认交接');
      requireThat(actor === (action === 'cancel-stop' ? h.from : h.to), '只有对方能回执，只有发起方能撤回');
      if (action === 'ack-stop') s.paused = h.from;
      s.stop = null;
      details = h;
    } else throw new Error('未知动作');
  }
  s.journal.push({ at: now, actor, action, round: previous.round, details });
  return s;
}

// 同目录原子替换；独占锁串行化两个会话的更新。崩溃留锁时拒绝写入而非猜测状态。
export function canonical(input) {
  const file=path.resolve(input);
  if (!fs.existsSync(file)) return path.join(fs.realpathSync.native(path.dirname(file)),path.basename(file));
  const real=fs.realpathSync.native(file), info=fs.statSync(real);
  requireThat(info.isFile() && info.nlink===1,'拒绝硬链接或非常规状态文件');
  return real;
}
function acquire(input) {
  const file=canonical(input), lock=file+'.lock';
  const fd=fs.openSync(lock,'wx');
  return {file,release(){ fs.closeSync(fd); fs.unlinkSync(lock); }};
}
// Async probes may fail. Never hold the business lock across message delivery.
export async function locked(input, inspect) {
  const {file,release}=acquire(input);
  try { return await inspect(JSON.parse(fs.readFileSync(file,'utf8')),file); }
  finally { release(); }
}
export function transact(input, update) {
  const {file,release}=acquire(input);
  const tmp=file+'.'+randomUUID()+'.tmp';
  try {
    const previous=fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : null;
    const next=update(previous);
    if (next===previous) return next;
    fs.writeFileSync(tmp, JSON.stringify(next,null,2)+'\n',{flag:'wx',flush:true});
    // Windows readers can briefly deny replacement. Keep the lock and the
    // same flushed bytes. Never repeat update(), acquire(), or a delivery.
    for(let attempt=0;;attempt++){
      try { fs.renameSync(tmp,file); break; }
      catch(error){
        if(process.platform!=='win32'||attempt>=4||!['EPERM','EBUSY'].includes(error.code)) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5*2**attempt);
      }
    }
    return next;
  } finally {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } finally { release(); }
  }
}

export async function live() {
  const { api } = makeClient(readToken());
  const identity = await resolveSelf(api);
  requireThat(identity?.via === 'PIDECK_SESSION_ID' && uuid(identity.id), '无法确认 PiDeck 当前会话');
  const [s,r] = await Promise.all([api('/api/state'), api('/api/sessions/runtimes')]);
  requireThat(s.status === 200 && r.status === 200 && Array.isArray(s.json?.sessions)
    && s.json.sessions.some(x => x.id === identity.id) && Array.isArray(r.json?.runtimes), '宿主状态不可核验');
  const peer = id => {
    const listed = s.json.sessions.filter(x => x.id === id);
    const rows = r.json.runtimes.filter(x => x.sessionId === id);
    const snapshot = Array.isArray(s.json.runtimes) ? s.json.runtimes.filter(x => x.sessionId === id) : [];
    const row = rows[0], other = snapshot[0];
    const certain = listed.length===1 && listed[0].status==='active' && rows.length===1 && snapshot.length===1 &&
      row.createdAt != null && row.runtimeGeneration != null && row.createdAt===other.createdAt &&
      row.runtimeGeneration===other.runtimeGeneration && row.status===other.status && ['idle','running'].includes(row.status);
    return { id, title:listed[0]?.title, runtime:certain ? row.status : 'unknown', activity:row?.activity?.phase,
      epoch:certain ? JSON.stringify([row.createdAt,row.runtimeGeneration]) : null, observedAt:new Date().toISOString() };
  };
  return { actor: identity.id, peer, api };
}

async function main([cmd,file,...args]) {
  const arity = { status: 0, pin: 4, init: 2, submit: 3, queue: 3, review: 4, 'request-stop': 2,
    'ack-stop': 2, 'decline-stop': 2, 'cancel-stop': 2, resume: 1 };
  requireThat(file && Object.hasOwn(arity, cmd) && args.length === arity[cmd],
    '用法见 references/rotation.md');
  const { actor, peer, api } = await live();
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  let pin;
  if (cmd === 'pin') {
    const [,messageId,source,sha256] = args;
    const window = await api('/api/sessions/'+actor+'/messages');
    const msg = window.json?.messages?.find(m => m.id===messageId && m.role==='user');
    requireThat(msg?.text?.trim() && !/^HS-/i.test(msg.text.trim()) && !msg.text.startsWith('[pi-lens'),
      '没有在本人会话找到指定的用户原话，拒绝将回执登记为用户要求');
    requireThat(path.isAbsolute(source) && fs.readFileSync(source,'utf8')===msg.text &&
      createHash('sha256').update(msg.text).digest('hex')===sha256, '原文与指定消息或哈希不一致');
    pin={messageId,source,sha256};
  }
  let s;
  if (cmd === 'status') {
    s = read();
    requireThat(s.people.includes(actor), '不属于该协作');
    const {journal, ...snapshot} = s;
    console.log(JSON.stringify({ ...snapshot, ...assignment(s), last: journal.at(-1), livePeer: peer(s.people.find(id => id !== actor)) }, null, 2));
    return;
  }
  if (cmd === 'init') {
    peer(args[0]);
    s = transact(file, old => { requireThat(!old, '协作已存在，不得重置'); return start(actor, ...args); });
  } else {
    s = transact(file, old => {
      requireThat(old?.people.includes(actor), '协作不存在或不属于你');
      const [token,a,b,c] = args;
      requireThat(assignment(old).ticket === token, '轮次或交接已变化，请重新读取 status');
      if (cmd==='pin') {
        requireThat(!old.stop && !old.paused && !old.journal.some(x=>x.action==='pin' && x.details.messageId===pin.messageId),
          '交接期间或相同消息禁止重复绑定');
        const updated = {...old,userRequest:pin,journal:[...old.journal,
          {actor,round:old.round,action:'pin',at:new Date().toISOString(),details:pin}]};
        assignment(updated);
        return updated;
      }
      const observation = peer(old.people.find(id => id !== actor));
      const data = cmd === 'submit' || cmd === 'queue' ? {version:a,evidence:b}
        : cmd === 'review' ? {version:a,verdict:b,evidence:c}
        : cmd === 'request-stop' ? {peer:observation,next:a} : {id:a,peer:observation};
      return step(old, actor, cmd, {...data, ticket:token});
    });
  }
  const {journal, ...snapshot} = s;
  console.log(JSON.stringify({ ...snapshot, ...assignment(s), last: journal.at(-1) }, null, 2));
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}

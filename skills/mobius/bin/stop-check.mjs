// Final stop guard for two live PiDeck sessions. A relay delivery never counts as ACK.
import { readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assignment, live } from './rotation.mjs';

function need(ok, reason) { if (!ok) throw new Error(reason); }
export function validateHistory(state) {
  const { due } = assignment(state);
  const [a,b] = state.people;
  need(a.toLowerCase() !== b.toLowerCase(), '同一会话别名');
  let solver = a, reviewer = b, pending = null, round = 1;
  const owners = new Map();
  for (const row of state.journal) {
    need(row.round === round && state.people.includes(row.actor), '轮次或会话不连续');
    if (['submit','queue'].includes(row.action)) {
      need(!pending && row.actor === solver, '未按轮次提交');
      pending = row.details;
      const version = pending.version.trim();
      const key = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/i.test(version) ? version.toLowerCase() : JSON.stringify([version,pending.evidence]);
      need(!owners.has(key) || owners.get(key) === solver, '同一产物不能换人署名后由原作者核验');
      owners.set(key,solver);
    } else if (row.action === 'review') {
      need(pending && row.actor === reviewer && pending.version === row.details.version &&
        pending.evidence === row.details.evidence && ['pass','revise'].includes(row.details.verdict), '核验没有绑定对应提交');
      [solver,reviewer] = [reviewer,solver];
      pending = null;
      round++;
    }
  }
  need(round === state.round && solver === state.solver && reviewer === state.reviewer &&
    (pending ? state.phase === 'review' && state.artifact?.version === pending.version && state.artifact?.evidence === pending.evidence : state.phase === 'solve'), '状态与交接记录不一致');
  return due;
}

export function checkStop(state, actor, id, peer, relay) {
  const due = validateHistory(state);
  const {ticket} = assignment(state);
  need(actor !== due && state.paused === actor && !state.stop, '本人仍有待办或未完成交接');
  const [request, ack] = state.journal.slice(-2);
  need(id && request?.action === 'request-stop' && request.actor === actor &&
    ack?.action === 'ack-stop' && ack.actor === due && ack.details.id === id &&
    request.details.id === id && request.details.from === actor && request.details.to === due &&
    request.details.next?.trim() && request.details.next === ack.details.next, '缺少本次对端本人回执');
  need(peer.id === due && peer.runtime === 'running', '承接方当前不在运行');
  need(relay.ticket === ticket && relay.due === due && state.people.every(person =>
    relay.observers.some(o => o.id === person && o.alive === true && !o.error)), '观察器未就绪或票号已变');
  return { permitted: true, ticket, id, due, next: ack.details.next };
}

async function main([file, id]) {
  need(file && id, '用法：node stop-check.mjs STATE STOP_ID');
  const relay = JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('./relay.mjs',import.meta.url)), 'status', file],{encoding:'utf8',timeout:35000}));
  const {actor,peer} = await live();
  const state = JSON.parse(readFileSync(file,'utf8'));
  console.log(JSON.stringify(checkStop(state,actor,id,peer(assignment(state).due),relay)));
}
if (process.argv[1] && pathToFileURL(realpathSync(fileURLToPath(import.meta.url))).href === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
}

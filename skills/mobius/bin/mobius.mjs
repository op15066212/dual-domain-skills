#!/usr/bin/env node
// mobius.mjs —— 唯一入口。发送没有第二条路：所有消息都过钩子链。
// 判据：node bin/mobius.mjs doctor  rc=0；send 的输出里 trace 含 preflight/send/goal/verify。
// 反例：绕过入口将丢失收件核对、单帧限制与轮换保护。
import {WAIT_MS} from "./hooks/verify.mjs";
import { setTimeout as delay } from 'node:timers/promises';
import fs from "node:fs";
import path from "node:path";
import { readToken, makeClient, resolveSelf, runHooks, assertText, readBody, HookError } from "./core.mjs";
import { registry, ordinary } from './creation.mjs';
import { commands, command } from './creation-cli.mjs';

import { fileURLToPath } from "node:url";
const BIN = path.dirname(fileURLToPath(import.meta.url));

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[k] = true;
      else { out[k] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

function connect() {
  const { token, port } = readToken();
  const client = makeClient({ token, port });
  return { client, token, port };
}

const log = (o) => process.stderr.write(JSON.stringify(o) + "\n");

async function send(ctxIn, { onPost, mid } = {}) {
  const { client } = connect();
  const self = await resolveSelf(client.api);
  if (!self.id) throw new Error("无法确认发送者");
  const run = async () => {
    const ctx = { ...ctxIn, client, goal: false, requestId, waitMs: ctxIn.waitMs };
    const trace = [];
    for (const when of ["before-send", "after-accept", "after-goal"]) {
      trace.push(...(await runHooks({ binDir: BIN, when, ctx, now: () => String(Date.now()) + Math.random() })));
    }
    return { ctx, trace };
  };
  // One immutable payload and one attempt, even if another hook tries to post.
  const api = client.api;
  const requestId = mid ?? (String(Date.now()) + '-' + Math.random().toString(36).slice(2, 6));
  const target = ctxIn.target, message = ctxIn.text;
  let attempted = false;
  client.api = async (route, options) => {
    if (options?.method === 'POST') {
      if (attempted || route !== '/api/sessions/'+target+'/prompt' ||
          options.body?.requestId !== requestId || options.body?.message !== message || !assertText(message).ok)
        throw new Error('只允许当前一条正文，不发目标帧');
      attempted = true;
      // Windows loopback can report receipt a few ms before the sender's clock.
      // Separate the observations without weakening verification or retrying.
      if (process.platform === 'win32') await delay(32);
      if (onPost) await onPost();
    }
    return api(route, options);
  };
  return onPost ? run() : ordinary(registry, self.id, target, run);
}

const cmd = process.argv[2];
const a = args(process.argv.slice(3));

try {
  if (commands.includes(cmd)) {
    try {
      const result = await command(cmd, process.argv.slice(3), send);
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.state === '非法' ? 1 : 0;
    } catch (error) {
      log({state:'非法',canExit:false,canSend:false,why:error.message});
      process.exitCode = 1;
    }
    process.exit(process.exitCode);
  }
  if (cmd === "doctor") {
    const { client, port } = connect();
    const health = await client.api("/api/health");
    const state = await client.api("/api/state");
    const self = await resolveSelf(client.api);
    const n = (k) => (state.json?.[k] || []).length;
    console.log(JSON.stringify({
      port, health: health.status,
      sessions: n("sessions"), runtimes: n("runtimes"), projects: n("projects"),
      pendingUiRequests: n("pendingUiRequests"),
      self: self.id, selfVia: self.via,
    }, null, 1));
    process.exit(health.status === 200 && state.status === 200 ? 0 : 1);
  }

  if (cmd === "state") {
    const { client } = connect();
    const [s, r] = await Promise.all([client.api("/api/state"), client.api("/api/sessions/runtimes")]);
    const run = new Map((r.json?.runtimes || []).map((x) => [x.sessionId, x]));
    const rows = (s.json?.sessions || []).map((x) => ({
      id: x.id, title: x.title, project: x.projectId,
      runtime: run.get(x.id)?.status || "—",
      streaming: run.get(x.id)?.isStreaming ?? null,
    }));
    console.log(JSON.stringify(rows, null, 1));
    process.exit(0);
  }

  if (cmd === 'goal') throw new Error('目标命令已停用；本工具只发送正文，不操作 Goal');

  if (cmd === "send") {
    if (!a.target) throw new Error("缺 --target");
    const { text, textSource: source } = readBody(a);
    const { ctx, trace } = await send({
      target: String(a.target), text, textSource: source,
      waitMs: a.wait ? Number(a.wait) : WAIT_MS.ordinary,
      expectTitle: a["expect-title"] ? String(a["expect-title"]) : null,
    });
    // 先等回执写完；即使 stdout 是异步管道，也不让强制退出截断 JSON。
    const receipt = JSON.stringify({
      target: ctx.target, bytes: Buffer.byteLength(text, "utf8"),
      goal: ctx.goalFrame ?? null, accepted: ctx.accepted,
      trace: trace.map((t) => `${t.hook}:${t.code}`),
    }, null, 1);
    await new Promise((resolve, reject) => {
      process.stdout.write(receipt + "\n", error => error ? reject(error) : resolve());
    });
    process.exit(0);
  }

  if (cmd === "loop") {
    // 位置属于轮次：whoGenerates(t) = t % 2。默认只打印计划，不真发。
    const { whoGenerates, runTurn } = await import("./turn.mjs");
    const ids = [a.a, a.b];
    if (!ids[0] || !ids[1]) throw new Error("缺 --a 与 --b");
    const texts = a.texts ? fs.readFileSync(String(a.texts), "utf8").split("\n").filter(Boolean) : [];
    if (!texts.length) throw new Error("缺 --texts 文件（一行一条任务）");
    const turns = a.turns ? Number(a.turns) : texts.length;
    const plan = [];
    for (let t = 0; t < turns; t++) plan.push({ t, who: whoGenerates(t), target: ids[t % 2], text: texts[t % texts.length] });

    if (a.dry !== undefined || !a.run) {
      console.log(JSON.stringify({ dry: true, falsifier: a.falsifier ? "有" : "无（本轮一律 inconclusive）", plan }, null, 1));
      process.exit(0);
    }

    const seamFile = String(a.seam || path.join(process.cwd(), "seam.jsonl"));
    const done = [];
    for (const step of plan) {
      const out = await runTurn({ step, compare: send, opts: {
        seamFile,
        falsifier: a.falsifier,
        cwd: a.cwd,
        timeoutMs: a["falsifier-timeout"] ? Number(a["falsifier-timeout"]) : undefined,
        waitMs: a.wait ? Number(a.wait) : WAIT_MS.ordinary,
      } });
      done.push({ t: step.t, who: step.who, verdict: out.seam.verdict.kind, worldHash: out.seam.worldHash, fixed: out.fixpoint.fixed });
      if (out.fixpoint.fixed) { done.at(-1).why = out.fixpoint.why; break; }
    }
    console.log(JSON.stringify({ dry: false, seamFile, done }, null, 1));
    process.exit(0);
  }

  console.error("用法: mobius.mjs doctor | state | create PEER [--observe-first] [--require-plan] [--trials N] | preview ID TICKET ACTION [--exit] | status ID | turn ID TICKET (plan|revise|accept|withdraw|work|trial) | turn ID TICKET (propose|agree|confirm|ack) --exit | turn ID TICKET decline | seen ID TICKET --exit | recover ID | force-rotate ID TICKET | send --target <id> (--text <文本> | --text-file <文件|->) [--no-goal] [--expect-title <子串>] | loop --a <id> --b <id> --texts <file> [--turns N] [--run]");
  process.exit(2);
} catch (e) {
  if (e instanceof HookError) { log({ blockedBy: e.hookId, detail: e.detail }); process.exit(1); }
  console.error("mobius: " + e.message);
  process.exit(1);
}

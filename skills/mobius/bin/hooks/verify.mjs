// verify —— 判「正文到了没有」。只陈述事实，不推断原因。
// 五种修过又退回的形状（由 check-verify.mjs 复验）：
//   ① 探针带换行 ② 探针带箭头这类符号 ③ 乱码污染探针 ④ total 有滞后 ⑤ 窗口截断是常态
// 核对 user 正文和唯一匹配的请求，缺请求号时核时间。ASCII 前缀只用来定位乱码，不能单独证明送达。
// 等不到就报 not-seen，detail 只列观测到的量（窗口未见 / 证据不足 / 多条匹配）。
// 返回的 code 只有三个：ok / mojibake / not-seen —— 改这个集合要同批改 SKILL.md。
import fs from "node:fs";

export const WAIT_MS = Object.freeze({ordinary:20000, creation:1000});
export const id = "verify";
export const when = "after-goal";

const FFFD = /\uFFFD/g;
const norm = (s, strict) => String(s).replace(/\r?\n/g, strict ? '\n' : ' ').trim();
const fffdIn = (s) => (String(s).match(FFFD) || []).length;

/** 探针的 ASCII 前缀：渲染会改写中文标点，但双字节字符改不动 ASCII 段。 */
function asciiMark(s) {
  const m = String(s).match(/^[\x20-\x7e]{4,}/);
  return m ? m[0].trim() : "";
}

export function locate(messages, ctx) {
  const full = norm(ctx.text,ctx.strict);
  const marker = asciiMark(ctx.text);
  let dirty = false, matches = 0;
  if (!Array.isArray(messages) || !Number.isFinite(ctx.sentAt))
    return {found:false,kind:'invalid'};
  for (const msg of messages) {
    if (!msg || (msg.sessionId !== undefined && msg.sessionId !== ctx.target))
      return {found:false,kind:'invalid'};
    if (msg.role !== 'user' || typeof msg.text !== 'string') continue;
    const at = typeof msg.timestamp === 'number' ? msg.timestamp : Date.parse(msg.timestamp);
    const requestId = msg.requestId ?? msg.meta?.requestId;
    if (ctx.requestId && (msg.requestId === ctx.requestId || msg.meta?.requestId === ctx.requestId) &&
        (requestId !== ctx.requestId || (msg.meta?.requestId != null && msg.meta.requestId !== ctx.requestId) ||
         norm(msg.text,ctx.strict) !== full)) return {found:false,kind:'invalid'};
    if (requestId && ctx.requestId) {
      if (requestId !== ctx.requestId) continue;
    } else if (!Number.isFinite(at) || at < ctx.sentAt) continue;
    const text = norm(msg.text ?? '',ctx.strict);
    if (text === full && full) {
      if (++matches > 1) return {found:false,kind:'ambiguous'};
      continue;
    }
    if (marker && text.startsWith(marker) && fffdIn(text)) dirty=true;
  }
  if (matches === 1) return {found:true,kind:'exact',bad:fffdIn(full)};
  return {found:dirty,bad:dirty?1:0};
}
export function validWindow(r, target) {
  const body = r?.json;
  return r?.status === 200 && Array.isArray(body?.messages) && !body.error && body.ok !== false &&
    (body.sessionId === undefined || body.sessionId === target);
}
export function diskBlocks(sessionPath) {
  if (!sessionPath || !fs.existsSync(sessionPath)) return null;
  try {
    const blocks=[];
    for (const line of fs.readFileSync(sessionPath,'utf8').split('\n')) {
      if (!line) continue;
      let row;
      try { row=JSON.parse(line); } catch { return null; }
      const m=row.message;
      if (m?.role !== 'user') continue;
      const body=Array.isArray(m.content) ? m.content.filter(c=>c.type==='text').map(c=>c.text).join('') : m.content;
      blocks.push({sessionId:m.sessionId??row.sessionId,requestId:m.requestId??m.meta?.requestId??row.requestId,role:m.role,timestamp:m.timestamp??row.timestamp,text:body});
    }
    return blocks;
  } catch { return null; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function run(ctx) {
  const deadline = Date.now() + (ctx.waitMs ?? WAIT_MS.ordinary);
  let obs = { total: null, truncated: null, msgs: 0 };

  while (true) {
    const r = await ctx.client.api(`/api/sessions/${ctx.target}/messages`);
    if (!validWindow(r,ctx.target)) return {ok:false,code:'not-seen',detail:'收件窗口不可用或目标不符，不能确认送达'};
    const body = r.json;
    const msgs = body.messages || [];
    obs = { total: body.total ?? null, truncated: body.truncated ?? null, msgs: msgs.length };

    const hit = locate(msgs, ctx);
    if (hit.kind === 'ambiguous' || hit.kind === 'invalid')
      return {ok:false,code:'not-seen',detail:'收件记录有冲突或重复匹配，不能确认唯一送达'};
    if (hit.found) {
      if (hit.bad > 0) return { ok: false, code: "mojibake", detail: `命中那条消息里有 ${hit.bad} 个 U+FFFD（其余消息不在判据内）` };
      return {ok:true,code:'ok',detail:'发送后的 user 正文匹配'};
    }
    if (Date.now() >= deadline) break;
    await sleep(300);
  }

  if (obs.truncated !== true) {
    return { ok: false, code: "not-seen", detail: `当前窗口（${obs.msgs} 条）里没有这段正文；total=${obs.total ?? "未给"}` };
  }
  const blocks = diskBlocks(ctx.sessionPath);
  if (blocks === null) {
    return { ok: false, code: "not-seen", detail: `窗口截断（total=${obs.total ?? "未给"}，窗口 ${obs.msgs} 条），且拿不到 jsonl，验不了` };
  }
  const hit = locate(blocks, ctx);
  if (hit.found) {
    if (hit.bad > 0) return { ok: false, code: "mojibake", detail: `jsonl 命中那条里有 ${hit.bad} 个 U+FFFD` };
    return { ok: true, code: "ok", detail: "窗口截断，改查对端 jsonl：正文在里面" };
  }
  return { ok: false, code: "not-seen", detail: `窗口截断且 jsonl 未能唯一核实正文（total=${obs.total ?? "未给"}）` };
}

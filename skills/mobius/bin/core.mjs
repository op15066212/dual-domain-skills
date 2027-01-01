// core.mjs —— 连接、身份、正文校验和钩子运行器。
// 判据：node bin/core.mjs --selftest  rc=0，且三处坏样本各自红一次。
// 反例：把钩子写进发送函数内部——没有可单独跑红的脚本，等于没有约束。
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Reject command-shaped messages, not explanations containing the command.
const goalCommand = /^\s*\/goal(?:\s|$)/iu;
// ── 正文校验：UTF-8 可往返、无替换符、有界（body 上限 64KB）
export function assertText(text, maxBytes = 60000) {
  if (typeof text !== "string" || text.length === 0) return { ok: false, detail: "正文为空" };
  if (goalCommand.test(text)) return { ok: false, detail: '不允许借正文发送目标命令' };
  if (text.includes("\uFFFD")) return { ok: false, detail: "正文含 U+FFFD：已经是乱码，发出去不可逆" };
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > maxBytes) return { ok: false, detail: `${bytes} 字节，超过 ${maxBytes}：请求体会 413 bodyTooLarge` };
  const round = Buffer.from(text, "utf8").toString("utf8");
  if (round !== text) return { ok: false, detail: "UTF-8 往返不一致" };
  return { ok: true, detail: `${bytes} 字节` };
}

// 在调用客户端前只解析一次正文来源；标准输入和文件按相同的 UTF-8 规则读取。
export function readBody(args) {
  const file = args["text-file"];
  if (file !== undefined && args.text !== undefined) throw new Error("--text 与 --text-file 只能选一个");
  let text = args.text, textSource = "argv";
  if (file !== undefined) {
    if (typeof file !== "string" || !file) throw new Error("--text-file 需要文件路径或 -");
    textSource = file === "-" ? "stdin" : "file";
    text = fs.readFileSync(file === "-" ? 0 : file, "utf8");
  }
  if (typeof text !== "string") throw new Error("缺 --text 或 --text-file（- 表示 stdin）");
  const validation = assertText(text);
  if (!validation.ok) throw new Error(validation.detail);
  return { text, textSource };
}

// ── 连接
export function readToken(env = process.env) {
  const credentials = (token, value) => {
    const port = Number(value ?? 8765);
    if (typeof token !== "string" || !token.trim() || !Number.isInteger(port) || port < 1 || port > 65535)
      throw Error("Invalid PiDeck token or port");
    return {token,port};
  };
  if (env.PIDECK_TOKEN !== undefined) return credentials(env.PIDECK_TOKEN,env.PIDECK_PORT);
  const settings = file => {
    const s = JSON.parse(fs.readFileSync(file, "utf8"));
    return credentials(s.webServiceToken,env.PIDECK_PORT ?? s.webServicePort);
  };
  if (env.PIDECK_SETTINGS_PATH) return settings(env.PIDECK_SETTINGS_PATH);
  if (env.APPDATA) for (const dir of ["PiDeck","PiDeck Dev"]) {
    try { return settings(path.join(env.APPDATA,dir,"settings.json")); } catch { /* try alternate installation */ }
  }
  throw Error("Set PIDECK_TOKEN or PIDECK_SETTINGS_PATH");
}

export function makeClient({ token, port }) {
  const base = `http://127.0.0.1:${port}`;
  async function api(pathname, { method = "GET", body, timeoutMs = 30000 } = {}) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(base + pathname, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json; charset=utf-8" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ac.signal,
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* 非 JSON */ }
      return { status: res.status, json, text };
    } finally { clearTimeout(t); }
  }
  return { base, api };
}

// ── 身份：PIDECK_SESSION_ID 是唯一判据，为空则按 sessionPath 兜底
export async function resolveSelf(api, env = process.env) {
  if (env.PIDECK_SESSION_ID) return { id: env.PIDECK_SESSION_ID, via: "PIDECK_SESSION_ID" };
  if (!env.PI_SESSION_FILE) return { id: null, via: "none", reason: "两个环境变量都为空" };
  const r = await api("/api/sessions/runtimes");
  const hit = (r.json?.runtimes || []).find((x) => x.sessionPath === env.PI_SESSION_FILE);
  return hit ? { id: hit.sessionId, via: "sessionPath" } : { id: null, via: "none", reason: "runtimes 里没有这份 sessionPath" };
}

// ── 钩子运行器：注册表里每一格都是脚本，没有内联分支
export const WHEN = ["before-send", "after-accept", "after-goal"];

export class HookError extends Error {
  constructor(id, detail) { super(`[${id}] ${detail}`); this.hookId = id; this.detail = detail; }
}

export function loadRegistry(binDir) {
  const reg = JSON.parse(fs.readFileSync(path.join(binDir, "hooks.json"), "utf8"));
  if (!Array.isArray(reg.hooks)) throw new Error("hooks.json 缺 hooks 数组");
  return reg;
}

export async function runHooks({ binDir, when, ctx }) {
  const picked = loadRegistry(binDir).hooks.filter((h) => h.enabled !== false && h.when === when);
  const trace = [];
  for (const h of picked) {
    const script = path.resolve(binDir, h.script);
    if (!fs.existsSync(script)) throw new HookError(h.id, `脚本不存在：${script}`);
    const mod = await import(pathToFileURL(script).href);
    if (typeof mod.run !== "function") throw new HookError(h.id, "没有导出 run(ctx)");
    if (mod.id !== h.id) throw new HookError(h.id, `导出 id 是 ${mod.id}`);
    if (mod.when !== when) throw new HookError(h.id, `导出 when 是 ${mod.when}，注册表是 ${when}`);
    const res = await mod.run(ctx);
    if (!res || res.ok !== true) throw new HookError(h.id, (res && res.detail) || "非 ok");
    trace.push({ hook: h.id, phase: when, code: res.code || "ok", detail: res.detail || "" });
  }
  return trace;
}

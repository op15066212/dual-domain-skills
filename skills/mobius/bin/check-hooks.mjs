// @guards -   // 注册表里 id 不匹配的钩子必须抛 HookError（未进 D 表）
// check-hooks —— 注册表里每一格都必须是一个能跑的脚本，且导出与注册表一致。
// 坏样本：临时注册表里放一个 id 不匹配的钩子，runHooks 必须抛 HookError。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WHEN, loadRegistry, runHooks } from "./core.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";

const BIN = path.dirname(fileURLToPath(import.meta.url));
let fail = 0;

const reg = loadRegistry(BIN);
const ids = new Set();
for (const h of reg.hooks) {
  if (!WHEN.includes(h.when)) { console.error(`red ${h.id} 的 when 不在 ${WHEN.join("/")}`); fail++; }
  if (ids.has(h.id)) { console.error(`red 重复 id ${h.id}`); fail++; }
  ids.add(h.id);
  const p = path.resolve(BIN, h.script);
  if (!fs.existsSync(p)) { console.error(`red ${h.id} 脚本不存在 ${p}`); fail++; continue; }
  const mod = await import(pathToFileURL(p).href);
  if (mod.id !== h.id) { console.error(`red ${h.id} 导出 id=${mod.id}`); fail++; }
  if (mod.when !== h.when) { console.error(`red ${h.id} 导出 when=${mod.when}`); fail++; }
  if (typeof mod.run !== "function") { console.error(`red ${h.id} 没有 run`); fail++; }
}
if (!ids.has("goal")) { console.error("red 注册表里没有 goal 钩子：缺正文单发回执"); fail++; }

// 顺序：只有正文受理后才能确认未附加目标帧。
const order = reg.hooks.map((h) => h.id);
if (!order.includes("send") || (ids.has("goal") && order.indexOf("send") > order.indexOf("goal"))) {
  console.error("red send 必须排在 goal 之前"); fail++;
}

// 坏样本：id 不匹配的钩子必须让 runHooks 抛错
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mobius-hooks-"));
fs.mkdirSync(path.join(dir, "hooks"));
fs.writeFileSync(path.join(dir, "hooks", "x.mjs"), "export const id='别的名字';export const when='before-send';export async function run(){return {ok:true}}");
fs.writeFileSync(path.join(dir, "hooks.json"), JSON.stringify({ version: 1, hooks: [{ id: "x", when: "before-send", script: "./hooks/x.mjs", enabled: true }] }));
let caught = null;
try { await runHooks({ binDir: dir, when: "before-send", ctx: {} }); } catch (e) { caught = e; }
if (!caught || caught.hookId !== "x") { console.error("red 坏钩子没有抛 HookError：判定形同虚设"); fail++; }
fs.rmSync(dir, { recursive: true, force: true });

console.log(fail === 0 ? `PASS 钩子表：${reg.hooks.length} 个，顺序与导出一致，坏钩子被抓` : `FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);

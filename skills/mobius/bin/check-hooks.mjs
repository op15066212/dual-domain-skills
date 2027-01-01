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
const {run:sendBody}=await import("./hooks/send.mjs");
const ctx={workDir:dir,text:"body",target:"fake",requestId:"example",client:{api:async()=>{throw Error("offline")}}};
const {readToken}=await import("./core.mjs");
const conf=path.join(dir,"settings.json");
fs.writeFileSync(conf,JSON.stringify({webServiceToken:"test",webServicePort:1234}));
if (readToken({PIDECK_SETTINGS_PATH:conf}).port!==1234 ||
    readToken({PIDECK_TOKEN:"override",PIDECK_PORT:"1235",PIDECK_SETTINGS_PATH:conf}).token!=="override")
  throw Error("credential precedence");
let rejected=false;
try { readToken({PIDECK_TOKEN:"test",PIDECK_PORT:"65536"}); } catch { rejected=true; }
if(!rejected) throw Error("bad port");
const before=fs.readdirSync(dir).sort().join();
await sendBody(ctx).then(()=>{throw Error("expected failure")},e=>{if(e.message!=="offline")throw e});
if(fs.readdirSync(dir).sort().join()!==before) throw Error("temporary payload leaked");
const counter=path.join(dir,"hooks","count.mjs");
fs.writeFileSync(counter,"export const id='count',when='before-send';let n=0;export async function run(){return {ok:true,detail:String(++n)}}");
fs.writeFileSync(path.join(dir,"hooks.json"),JSON.stringify({hooks:[{id:"count",when:"before-send",script:"hooks/count.mjs"}]}));
for(const i of [1,2]) if((await runHooks({binDir:dir,when:"before-send",ctx}))[0].detail!==String(i)) throw Error("module cache missed");
fs.rmSync(dir, { recursive: true, force: true });

console.log(fail === 0 ? `PASS 钩子表：${reg.hooks.length} 个，顺序与导出一致，坏钩子被抓` : `FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);

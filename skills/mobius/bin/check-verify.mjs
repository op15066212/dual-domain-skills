#!/usr/bin/env node
// @guards D1,D2,D3,D4,D5,D6,D7   // 探针换行/证据源/乱码/推断 total/窗口截断/整份扫/行边界 —— 七条都在头部①-⑤
/**
 * 判据：verify 钩子判「正文到了没有」时，只陈述事实，不做因果推断。
 *
 * 五次修过的形状（都在 2026-11-27，第一次用本宿主发消息撞出来的）：
 *   ① 探针带换行      -> 把「格式差异」当「内容不同」
 *   ② 探针带 → 这类符号 -> 两个证据源不同，却当同一串
 *   ③ 乱码污染探针    -> 报成「没送到」，实际是「送到了但坏」
 *   ④ total 有滞后    -> 报「没进队列」，实际到了（HS-C15 实测）
 *   ⑤ 窗口截断是常态  -> total=1440 而窗口只装 110 条，看不见不等于没有
 *
 * ④⑤ 之后 verify 不再推断原因：等不到就报 not-seen，detail 里列出观测到的量。
 * 这条判据同时钉住「不许出现推断词」——那是这五次错的共同来源。
 *
 * rc: 0 全对｜1 有错｜2 读不到钩子
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(HERE, "hooks", "verify.mjs");
if (!fs.existsSync(HOOK)) { console.error("读不到钩子：" + HOOK); process.exit(2); }
const mod = await import(pathToFileURL(HOOK).href);
if (typeof mod.run !== "function") { console.error("钩子没有导出 run"); process.exit(2); }

/**
 * 假 ctx：/messages 按序列返回窗口。
 *   windowText  字符串或数组（数组按次取，最后一个重复）
 *   extra       { total, truncated, windowStart, waitMs, baselineTotal }
 */
function fakeCtx(windowText, text, extra = {}) {
  let i = 0;
  const seq = Array.isArray(windowText) ? windowText : [windowText];
  return {
    text,
    target: "fake",
    waitMs: extra.waitMs ?? 300,
    sentAt: 10, baselineTotal: extra.baselineTotal,
    sessionPath: extra.sessionPath,
    goalFrame: { accepted: true },
    client: {
      api: async (path) => {
        if (path === "/api/sessions/runtimes") {
          return { json: { runtimes: extra.sessionPath ? [{ sessionId: "fake", sessionPath: extra.sessionPath }] : [] } };
        }
        const w = seq[Math.min(i, seq.length - 1)];
        i += 1;
        // extra.before 是在探针消息之前插入的历史消息（用于造「历史有替换符」的场景）
        const msgs = (extra.before || []).map(text=>({role:'user',timestamp:9,text})).concat([
          {role:extra.role??'user',timestamp:extra.at??11,text:w}]);
        const body = { messages: msgs };
        if (typeof extra.total === "number") body.total = extra.total + (i - 1);
        if (extra.truncated) body.truncated = true;
        if (typeof extra.windowStart === "number") body.windowStart = extra.windowStart;
        return { status:200, json: body };
      }
    }
  };
}

let bad = 0;
const ok = (n, c, d) => { console.log((c ? "PASS  " : "FAIL  ") + n + (d ? "  [" + d + "]" : "")); if (!c) bad += 1; };

const TEXT = "HS-C1-mobius\n组 1 → 组 2。通信通道换到 mobius 宿主了，以后都走它。";

// ── 绿：探针在窗口里，各种渲染差异都要放过 ──
const r1 = await mod.run(fakeCtx(TEXT.replace(/\n/g, " "), TEXT));
ok("换行渲染成空格 -> 绿", r1.ok === true, JSON.stringify(r1).slice(0, 90));

const r2 = await mod.run(fakeCtx(TEXT.replace(/\n/g, "\r\n"), TEXT));
ok("换行变成 CRLF -> 绿", r2.ok === true, JSON.stringify(r2).slice(0, 90));

const MARKED = "HS-C4-mobius\n上一条 verify 也红了，但正文确实到了。";
const r3 = await mod.run(fakeCtx("HS-C4-mobius 上一条 verify 也红了 — 但正文确实到了。", MARKED));
ok('同前缀异正文拒绝', r3.ok === false && r3.code==='not-seen');

const ONELINE = "HS-C5-mobius 收尾：通道这边绿了。";
const r4 = await mod.run(fakeCtx("HS-C5-mobius 收尾：通道这边绿了 — 渲染把冒号改成了破折号", ONELINE));
ok('相同 ASCII 标记不等于相同版本', r4.ok === false && r4.code==='not-seen');
for (const bad of [{role:'assistant'},{role:'tool'},{at:9}]) {
  const result = await mod.run(fakeCtx(ONELINE, ONELINE, bad));
  ok('拒绝旧消息及非 user 身份 '+JSON.stringify(bad), result.code==='not-seen');
}

// ── 红：探针不在窗口里（两种情形，detail 必须分开）──
const r5 = await mod.run(fakeCtx("别的一段完全无关的窗口文本", TEXT));
ok("当前窗口但探针不在 -> 红 not-seen，且说「当前窗口」",
  r5.ok === false && r5.code === "not-seen" && String(r5.detail).includes("当前窗口"),
  JSON.stringify(r5).slice(0, 140));

const r6 = await mod.run(fakeCtx("别的一段完全无关的窗口文本", TEXT, { total: 1440, truncated: true, windowStart: 1306 }));
ok("窗口截断 -> 红 not-seen，且说「验不了」而不是「没送到」",
  r6.ok === false && r6.code === "not-seen" && String(r6.detail).includes("验不了"),
  JSON.stringify(r6).slice(0, 160));

// ── ⑤ 的真实场景：total 一直不涨，但探针第二轮才出现 -> 必须绿 ──
// HS-C15 实测：报「total 未增加（1428→1428）：正文没进对端队列」，而它到了。
// total 有滞后，不能当「没送到」的证据；能当证据的只有探针本身。
const r7 = await mod.run(fakeCtx(["不相干", TEN_SOON()], TEN_SOON(), { total: 1400, baselineTotal: 1400, waitMs: 2600 }));
function TEN_SOON() { return "HS-C15-mobius 你那条「必须等于」落地了"; }
ok("total 不涨但探针后到 -> 绿（total 有滞后）", r7.ok === true, JSON.stringify(r7).slice(0, 120));

// ── 红：到了但乱码（必须与 not-seen 分开）──
const MOJI = "HS-C1-mobius \uFFFD\ufffd 组 1 → 组 2。通信通道换到 mobius 宿主了";
const r8 = await mod.run(fakeCtx(MOJI, TEXT));
ok("到了但有替换符 -> 红 mojibake（不是 not-seen）",
  r8.ok === false && r8.code === "mojibake", JSON.stringify(r8).slice(0, 120));

// ── 窗口截断时改读对端 jsonl（那才是真值）──
// 实测：这个会话 truncated=true 是常态（窗口 105 条 / total 1460）。
// 只靠窗口的话，每次发长消息都只能报「验不了」——诚实，但等于没判。
import os from "node:os";
const TMPD = fs.mkdtempSync(path.join(os.tmpdir(), "verify-"));
const diskWith = path.join(TMPD, "with.jsonl");
const diskWithout = path.join(TMPD, "without.jsonl");
fs.writeFileSync(diskWith, JSON.stringify({ message: { role:'user', timestamp:11, content: [{ type: "text", text: ONELINE }] } }) + "\n", "utf8");
fs.writeFileSync(diskWithout, JSON.stringify({ message: { role:'user', timestamp:11, content: [{ type: "text", text: "完全无关的一段" }] } }) + "\n", "utf8");

const r9 = await mod.run(fakeCtx("别的不相干窗口", ONELINE, { total: 1460, truncated: true, windowStart: 1326, sessionPath: diskWith }));
ok("窗口截断但 jsonl 里有 -> 绿（查盘上记录）",
  r9.ok === true && String(r9.detail).includes("jsonl"), JSON.stringify(r9).slice(0, 150));

const r10 = await mod.run(fakeCtx("别的不相干窗口", ONELINE, { total: 1460, truncated: true, windowStart: 1326, sessionPath: diskWithout }));
ok("窗口截断且 jsonl 里也没有 -> 红且说「未能唯一核实」",
  r10.ok === false && r10.code === "not-seen" && String(r10.detail).includes("未能唯一核实"),
  JSON.stringify(r10).slice(0, 160));

const r11 = await mod.run(fakeCtx("别的不相干窗口", ONELINE, { total: 1460, truncated: true, windowStart: 1326 }));
ok("窗口截断且拿不到 jsonl 路径 -> 红且说「验不了」",
  r11.ok === false && r11.code === "not-seen" && String(r11.detail).includes("验不了"),
  JSON.stringify(r11).slice(0, 160));

// ── 第六种假红：整份 jsonl 里有历史替换符，与这条消息无关 ──
// 实测：这个会话的 jsonl 有 1 个历史 U+FFFD，我发 C17 时 verify 报
// 「对端 jsonl 里 1 个 U+FFFD」，而 C17 本身逐字节正常。
// 判据要查被检查的那个东西本身：我的消息坏没坏，只与它周边有关。
const diskDirtyElsewhere = path.join(TMPD, "dirty-elsewhere.jsonl");
fs.writeFileSync(diskDirtyElsewhere, JSON.stringify({ old: "这条里有个历史 � 坏字符" }) + "\n" + JSON.stringify({ message: { role:'user', timestamp:11, content: [{ type: "text", text: ONELINE }] } }) + "\n", "utf8");

const r12 = await mod.run(fakeCtx("别的不相干窗口", ONELINE, { total: 1460, truncated: true, windowStart: 1326, sessionPath: diskDirtyElsewhere }));
ok("探针在、别处有替换符 -> 绿（不牵连）", r12.ok === true, JSON.stringify(r12).slice(0, 150));

// 探针周边真坏了 -> 必须红 mojibake
const diskDirtyNear = path.join(TMPD, "dirty-near.jsonl");
fs.writeFileSync(diskDirtyNear, JSON.stringify({ message: { role:'user', timestamp:11, content: [{ type: "text", text: "HS-C9-mobius �� 这条坏了" }] } }) + "\n", "utf8");
const r13 = await mod.run(fakeCtx("别的不相干窗口", "HS-C9-mobius 这条坏了", { total: 1460, truncated: true, windowStart: 1326, sessionPath: diskDirtyNear }));
ok("探针附近有替换符 -> 红 mojibake", r13.ok === false && r13.code === "mojibake", JSON.stringify(r13).slice(0, 150));

// ── 第八种假红：窗口里有历史替换符，与这条消息无关 ──
// 实测：我发 HS-C19 时 verify 报「对端有 4 个 U+FFFD」，而这条正文逐字节正常，
// 那 4 个是很早以前的坏字符。原来扫整个窗口，于是每发一条都报 mojibake。
const r14 = await mod.run(fakeCtx(ONELINE, ONELINE, { before: ["很早的一条消息，里面有个历史 � 坏字符", "另一条也有 �"] }));
ok("窗口历史有替换符、探针那条干净 -> 绿", r14.ok === true, JSON.stringify(r14).slice(0, 140));

// 探针那条自己坏了 -> 必须红 mojibake（D3 不能回退）
const r15 = await mod.run(fakeCtx("HS-C9-mobius �� 这条坏了", "HS-C9-mobius 这条坏了"));
ok("探针那条有替换符 -> 红 mojibake", r15.ok === false && r15.code === "mojibake", JSON.stringify(r15).slice(0, 140));

// 同一正文不能替代目标、请求或唯一性。
const fresh = {role:'user',text:ONELINE,timestamp:11};
async function receipt(rows, status=200, fields={}) {
  const ctx=fakeCtx(ONELINE,ONELINE,{waitMs:0});
  ctx.requestId='current';
  ctx.client.api=async()=>({status,json:{messages:rows,...fields}});
  return mod.run(ctx);
}
for (const [name, rows, status, fields] of [
  ['同号异文',[{...fresh,requestId:'current'},{...fresh,requestId:'current',text:'other'}]],
  ['请求号冲突',[{...fresh,requestId:'current',meta:{requestId:'other'}}]],
  ['重复同文',[fresh,fresh]], ['错误请求',[{...fresh,requestId:'other'}]],
  ['错误会话',[{...fresh,sessionId:'other'}]], ['错误窗口',[fresh],200,{sessionId:'other'}],
  ['HTTP 失败',[fresh],503], ['错误响应',[fresh],200,{error:'offline'}], ['缺列表',null]
]) ok(name+' 不得确认送达',(await receipt(rows,status,fields)).code==='not-seen');
ok('同文但请求号可区分',(await receipt([{...fresh,requestId:'other'},{...fresh,requestId:'current'}])).ok);
const strict=fakeCtx(TEXT.replaceAll('\n',' '),TEXT,{waitMs:0});
strict.strict=true;
ok('票据保留换行',(await mod.run(strict)).code==='not-seen');

fs.rmSync(TMPD, { recursive: true, force: true });

// ── 元判据：任何红的 detail 里都不许出现因果推断词 ──
// 这五次错的共同来源就是「拿线索下因果结论」。把不推断做成可判的。
const FORBIDDEN = ["没进对端队列", "对端在忙", "真的没进", "消息排队中", "不是没送到"];
const reds = [r5, r6, r8, r10, r11];
const hits = [];
for (const r of reds) for (const w of FORBIDDEN) if (String(r.detail).includes(w)) hits.push(w);
ok("红的 detail 里没有因果推断词", hits.length === 0, hits.length ? "命中：" + hits.join(" ") : "五个词都没出现");

console.log("");
if (bad) { console.log("verify 判定：" + bad + " 条不符"); process.exit(1); }
console.log("verify 判定：渲染差异放过；没看到与到了但乱码分开报；等不到时不断言原因");
process.exit(0);

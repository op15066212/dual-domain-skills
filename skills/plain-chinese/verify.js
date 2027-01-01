#!/usr/bin/env node
/**
 * plain-chinese 检查器：八条机械判据 + 正负样本自检。
 * 用法：
 *   node verify.js            自检（合格样例必须全绿，坏样例必须全红），rc=0 = 通过
 *   node verify.js <文件.md>  检查一个真实回答，rc=0 = 通过
 */
import { existsSync, readFileSync } from "node:fs";

// 2026-11-14 第四轮：删掉「构造」「回归」「基线」「对齐」「上游」「下游」——这几个在编程语境里是普通词，
// 「构造函数」「回归测试」被判成黑话。留下的是出了这个圈子没人懂的。
const JARGON = ["判据","载体","不动点","收敛","发散","幂等","断言","复算","观察者","轨迹","注入面","真源","落盘","收口","闸门","台账","口径","闭环","重构","根因","不变量","正交","耦合","解耦","灰度","拓扑","背书","抽象度"];
// 「比如」「好比」是举例不是定义：把「这个判据，比如昨天那个」当解释，等于没判。
// 2026-11-14 第九轮：「这个判据，换言之判断对错的依据」判红，把「换言之」换成「换句话说」判绿。
// 同义词不在表里等于判据漏判，读者无法从文字预测结果。同族词一次补齐。
const EXPLAIN = ["就是","指的是","意思是","说白了","也就是","换句话说","换言之","也就是说","意思是说","等于说","意为","等同于","即是","所谓"];
const DANGLING = ["见上文", "见下文", "见下表", "见下图", "如上所述", "如前述", "上述", "如下表", "下述", "前文", "上面提到"];
const DIARY = ["刚才", "上一轮", "这一轮", "这轮", "上一版", "这一版", "上一稿", "上次我", "之前我", "然后我", "接着我", "我又", "我改了", "我删了", "我加了", "我跑了", "我发了", "我测了", "试错", "改了几次", "第一版", "第二版", "一开始我"];
// 2026-11-14：R5 收紧后扫出 6 个误报（TUI MB KB SSE POST GET）。
// 判断标准是「读这份文档的人是不是必然知道」——讲 HTTP 调用的文档里 POST/GET 必然知道，
// 讲终端界面的文档里 TUI 必然知道。这些进白名单；换个领域的读者不懂的，仍然要求括号解释。
const ABBR_OK = new Set(["API","URL","JSON","HTTP","HTTPS","ID","CLI","UTF","CPU","GPU","OS","PDF","HTML","CSS","SQL","AI","UI","PR","CI","SSH","MD","TS","JS","PNG","CSV","XML","YAML","RPC","SDK","DNS","IP","TCP","LSP","MCP","EOF","UUID","ASCII","TTY","README","SKILL","TODO","POST","GET","PUT","DELETE","PATCH","MB","KB","GB","SSE","TUI",
"R1","R2","R3","R4","R5","R6","R7","R8"]);
// R1–R8 是本技能自己的检查项编号，不是缩写。文档里指认某条判据必须能说出编号，
// 逼它展开等于让边界写不清。2026-11-14 实测：边界那条写「红项只有 R4、R5、R7」时被判 R5 红。

const len = (s) => [...s].length;
const strip = (t) => t
  .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
  .replace(/```[\s\S]*?```/g, "")
  .replace(/`[^`\n]+`/g, "")
  .replace(/^\s*\|.*\|\s*$/gm, "")
  .replace(/^\s*>.*$/gm, "")
  .replace(/https?:\/\/\S+/g, "");
const topLines = (t) => strip(t).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const blocks = (t) => strip(t).split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
// 只去 frontmatter，代码块与表格都留着。长度和首屏改用这个口径：
// 2026-11-14 独立会话实测，把正文塞进 ```text 块后 R2 与 R6 全看不见。
const noFront = (t) => t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
const rawBlocks = (t) => noFront(t).split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
const rawUnits = (t) => rawBlocks(t).flatMap((b) => /^([-*+]|\d+\.)\s/.test(b) ? b.split(/\r?\n/).filter(Boolean) : [b]);
// 排序项要拆开单独算长度：一整块清单加起来的字数不是「一段话」的长度。
// 2026-11-14 实测：一条 300 字的列表项，旧的 paragraphs 把整块滤掉了，R2 判绿。
const units = (t) => blocks(t).flatMap((b) => /^([-*+]|\d+\.)\s/.test(b) ? b.split(/\r?\n/).filter(Boolean) : [b]);
const paragraphs = (t) => blocks(t).filter((s) => !/^([-*+]|\d+\.|#|>)/.test(s));

// R1 前三行里有一行是加粗结论
// 加粗不等于有结论。2026-11-14 实测：只写「**结论：**」判绿，因为正则只数了两个字符。
// 现在剥掉标点后至少要剩下 6 个字，空壳结论进不来。
const R1 = (t) => ({
  ok: topLines(t).slice(0, 3).some((l) => {
    const m = l.match(/\*\*([^*]+)\*\*/);
    if (!m) return false;
    const body = m[1].replace(/[\s：:，。、！？；,.!?;]/g, "");
    // 铺垫句不是结论。2026-11-14 实测：「**先把这个问题放一放以后再说。**」判绿。
    const setup = /^(先把|先|关于|首先|如果|为了|由于|这次|本轮|接下来)/.test(body);
    return !!m && body.length >= 6 && !setup;
  }),
  why: "前三行没有实质加粗结论",
});
// R2 正文段落不超过 150 字
// 段落长度回到「去代码块、去表格」的口径。2026-11-14 试着把表格和代码块算进来，
// 结果两份文档 15 段被误判——markdown 表格的一行不是一段话。代码块藏正文由 R3/R6 兜。
// 2026-11-14 第三轮实测：R2 只看得到散文段落，代码块里的 888 字、表格里的 400 字都判绿。
// 现在三种形状都拆开量：散文按段，列表按项，代码块看内容，表格按单元格。
// 表格按单元格拆，不按行拆：一行五个短格拼起来会超过 150，那是误判。
// 代码块只挑「汉字占比超过三成」的行——curl 命令再长也不是散文。
const rawUnits2 = (t) =>
  rawBlocks(t).flatMap((b) => {
    // 引用块也判长度。2026-11-14 实测：160 字段落前面加个 > 就判绿，SKILL.md 里没有这条豁免。
    if (/^>/.test(b)) return b.split(/\r?\n/).map((l) => l.replace(/^>\s?/, "")).filter(Boolean);
    if (/^\|/.test(b))
      return b
        .split(/\r?\n/)
        .filter((l) => l.trim() && !/^\|[\s:|-]+\|?$/.test(l.trim()))
        .flatMap((l) => l.split("|").map((c) => c.trim()).filter(Boolean));
    if (/^```/.test(b))
      return b
        .replace(/```[a-z]*/gi, "")
        .split(/\r?\n/)
        .filter((l) => {
          const cn = (l.match(/[\u4e00-\u9fa5]/g) || []).length;
          return cn > 0 && cn / l.length > 0.3;
        });
    return /^([-*+]|\d+\.)\s/.test(b) ? b.split(/\r?\n/).filter(Boolean) : [b];
  });
const R2 = (t) => { const bad = rawUnits2(t).filter((p) => len(p.replace(/\s/g, "")) > 150); return { ok: bad.length === 0, why: "有 " + bad.length + " 段超过 150 字" }; };
// R3 正文超过 300 字时至少 3 个列表项
// 代码块里的中文也算正文长度：2026-11-14 独立会话实测，把 600 字过程记录塞进
// ```text 块后，strip 先删掉整块，R2/R3/R4/R7/R8 全看不到，判 8/8 全绿。
// 长度用原文算，逐段判据仍用 strip 后的正文（代码块里不做逐段判）。
const rawLen = (t) => len(noFront(t).replace(/\s/g, ""));
const R3 = (t) => {
  const body = strip(t);
  if (rawLen(t) <= 300) return { ok: true, why: "" };
  const n = body.split(/\r?\n/).filter((l) => /^\s*([-*+]|\d+\.)\s+\S/.test(l)).length;
  return { ok: n >= 3, why: "正文很长但只有 " + n + " 个分点" };
};
// R4 黑话出现时要真被解释过。
// 旧版取前后各 120 字的窗口，实测被一句话骗过：「这就是现状，对齐完成，闭环了」
// 判 8/8 全绿，因为「就是」离「对齐」只有 6 个字。窗口太宽时它测的是「附近有解释词」。
// 现在只认两种合法形态：解释词在黑话之后 40 字内；或紧贴在前，且两者之间不跨标点。
// 2026-11-17 交叉审查：R4 原本要求「每一次出现都要解释」。这对一段回答成立，对手册不成立——
// 技能卡里「判据」「观察者」是本文档定义过的术语，全文反复引用正是它的功能，每处加括号会毁掉可读性。
// 所以给手册加一个开关：--doc-terms 时每个术语只查首次出现，首现没解释仍然红。
// 回答照旧每次出现都要解释：读者可能从任一段开始读。
const DOC_TERMS = process.argv.includes("--doc-terms");

const STOP = "，。；：！？、\n";
// 每一次出现都要有解释，不是第一次有就行。2026-11-14 由独立会话测出：
// 「判据（就是判断对错的依据）只有一条。后面再说这个判据为什么不够」判绿，
// 因为 indexOf 只找第一处。改成逐个出现位置查。
const R4 = (t) => {
  // 表格不判：术语对照表的左列本来就是黑话，判它就是判「这张表在解释自己」。
  // 这是取舍：表格里塞正文会漏判，认了；常见形状（散文里裸用术语）能抓到。
  // 表格整行不查（不只左列）：strip 删掉每一行表格，右列也是「白话」列，判它就是判表格在解释自己。
  // 代价是表格里塞正文会漏判（第六轮实测：塞「判据/不动点/真源/闸门」判 8/8 绿），认了。
  // 三处不查：代码块（里面的中文是示例，包含故意写坏的样例）、表格（对照数据不是散文）、
  // 引用块（贴的是别人的话）。SKILL.md 的「边界」一节写明了这三条豁免。
  const body = noFront(t)
    .replace(/```[\s\S]*?```/g, "")
    .split(/\r?\n/)
    // 标题也是豁免面：小节标题里给术语加括号会把目录读成句子。2026-11-17 交叉审查实测：
    // 给 §5「观察者」加括号解释后，argumentation/verify.js 的「## 6 轨迹」锚点失配，三条负向样本全变绿。
    // 判据锚在标题上就不能动标题，解释一律写进正文首现处。
    .filter((l) => !/^\|/.test(l.trim()) && !/^>/.test(l.trim()) && !/^#/.test(l.trim()))
    .join("\n");
  const bad = [];
  for (const w of JARGON) {
    let i = body.indexOf(w);
    while (i >= 0) {
      // 解释必须和术语在同一句里。2026-11-14 实测：「判据。也就是以后再说」也判绿——
      // 40 字窗口跨了句号，「也就是」在下一句，等于没解释。
      const after = body.slice(i + w.length, i + w.length + 40).split(/[。！？\n]/)[0];
      const before = body.slice(Math.max(0, i - 20), i);
      const j = Math.max(...EXPLAIN.map((e) => before.lastIndexOf(e)));
      const gap = j >= 0 ? before.slice(j) : "";
      // 破折号也是解释：2026-11-14 独立会话实测，「判据——判断对错的依据」被判红。
      const okAfter = EXPLAIN.some((e) => after.includes(e)) || /[（(][^）)]*[\u4e00-\u9fa5][^）)]*[）)]/.test(after) || /——[^—]{2,}/.test(after);
      const okBefore = gap && ![...gap].some((c) => STOP.includes(c));
      if (!okAfter && !okBefore) { bad.push(w); break; }
      if (DOC_TERMS) break;
      i = body.indexOf(w, i + w.length);
    }
  }
  return { ok: bad.length === 0, why: "没解释的黑话：" + bad.join(" ") };
};
// R5 大写缩写后面要有中文解释
const R5 = (t) => {
  const body = strip(t);
  const bad = new Set();
  // --doc-terms 也管 R5：手册里 IN/OUT/UNDEC 这类词首现解释过，后面就是索引，不再要求逐次释义。
  const seenAbbr = new Set();
  // 现在要求后面 80 字内有括号解释，或出现解释词。
  // 2026-11-14 独立会话实测：K8s、OAuth2 这类「大写字母 + 数字」不在 [A-Z]{2,} 里，漏判。
  for (const m of body.matchAll(/(^|[^A-Za-z])([A-Z]{2,}[0-9]*|[A-Z][A-Za-z]*\d[A-Za-z0-9]*)(?![A-Za-z])/g)) {
    const w = m[2] || m[0].replace(/^[^A-Za-z]/, "");
    if (ABBR_OK.has(w)) continue;
    if (DOC_TERMS && seenAbbr.has(w)) continue;
    seenAbbr.add(w);
    // 单大写字母 + 1-2 位数字是文档自己定义的标号（A1、D6、C12），不是缩写。
    // 与本文件开头 R1–R8 同理：逼它展开等于让「第几步」写不清。2026-11-17 交叉审查实测：
    // 五个技能卡里的 A1/A2/A3、D1/D6、C1–C8 全被判成未解释缩写，K8s、OAuth2 仍然照抓。
    if (/^[A-Z]\d{1,2}$/.test(w)) continue;
    const after = body.slice(m.index + w.length, m.index + w.length + 80);
    // 中文常见写法是「解释（缩写）」，括号在缩写前面。2026-11-16 零背景实测：
    // 「进程号（PID）」被判成没解释——那是假阳性，前 30 字内出现括号 + 汉字同样算解释。
    // 前置写法的形状是「汉字（缩写）」，括号里没有汉字。取缩写前面 20 字，看末尾是不是左括号。
    const wIndex = m.index + m[0].length - w.length;
    const pre = body.slice(Math.max(0, wIndex - 20), wIndex);
    const explained =
      /[（(][^）)]*[\u4e00-\u9fa5][^）)]*[）)]/.test(after) ||
      (/[（(]\s*$/.test(pre) && /[\u4e00-\u9fa5]/.test(pre)) ||
      EXPLAIN.some((e) => after.includes(e));
    if (!explained) bad.add(w);
  }
  return { ok: bad.size === 0, why: "没解释的缩写：" + [...bad].join(" ") };
};
// R6 第一屏读得完：第一个正文段不超过 80 字
// 首屏取「第一个真正的正文块」：整行加粗的结论标题、列表、标题、引用都不算首屏。
// 2026-11-14 实测：不加这首屏会取到结论那一行，插在它下面的长话就漏判了。
const firstBody = (t) =>
  rawBlocks(t).find((b) => !/^([-*+]|\d+\.|#|>)/.test(b) && !/^```/.test(b) && !/^\*\*[^*]+\*\*$/.test(b)) || "";
const R6 = (t) => {
  const p = firstBody(t);
  const n = len(p.replace(/\s/g, ""));
  return { ok: n <= 80, why: "第一段 " + n + " 字" };
};
// R8 没有流水账：不按时间记"我做了什么、试错几次"
// 规则里写「不关心你试错几次」时，命中的是规则本身，不是流水账。
// 判据要看词前面的否定：出现否定词就当它是规则文本，不判红。
// 「不」一个字太宽：「我不认为刚才那步是对的」是流水账，却被豁免成规则文本。
// 只认明确在谈「这些话不该写」的说法，逐词列出来。
// 豁免只在否定词与目标词之间没有标点时生效。2026-11-14 实测：「无需多言，上一轮已经验证过」
// 原判绿，因为 6 字窗口里看到了「无需」——中间那个逗号说明这是两句不同的话。
const NEG = ["不关心", "不必", "不用", "不要", "不写", "不说", "别写", "无需", "禁止", "拒绝", "不许"];
const PUNCT = /[，。；：！？、]/;
const R8 = (t) => {
  // 表格和引用块不查，与 R4 同一口径：表格里那句「不写自己做了几步、改了几回、试错几次」是规则描述。
  const body = noFront(t)
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`\n]+`/g, "")
    .split(/\r?\n/)
    // 标题也是豁免面：小节标题里给术语加括号会把目录读成句子。2026-11-17 交叉审查实测：
    // 给 §5「观察者」加括号解释后，argumentation/verify.js 的「## 6 轨迹」锚点失配，三条负向样本全变绿。
    // 判据锚在标题上就不能动标题，解释一律写进正文首现处。
    .filter((l) => !/^\|/.test(l.trim()) && !/^>/.test(l.trim()) && !/^#/.test(l.trim()))
    .join("\n");
  const hit = DIARY.filter((k) => {
    let i = body.indexOf(k);
    while (i >= 0) {
      const lead = body.slice(Math.max(0, i - 6), i);
      if (!NEG.some((n) => lead.includes(n)) || PUNCT.test(lead)) return true;
      i = body.indexOf(k, i + k.length);
    }
    return false;
  });
  return { ok: hit.length === 0, why: "流水账痕迹：" + hit.join(" ") };
};
// R7 没有悬空指代：读者找不到"上文""下表""第几节"
const R7 = (t) => {
  const body = noFront(t)
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`\n]+`/g, "")
    .split(/\r?\n/)
    // 标题也是豁免面：小节标题里给术语加括号会把目录读成句子。2026-11-17 交叉审查实测：
    // 给 §5「观察者」加括号解释后，argumentation/verify.js 的「## 6 轨迹」锚点失配，三条负向样本全变绿。
    // 判据锚在标题上就不能动标题，解释一律写进正文首现处。
    .filter((l) => !/^\|/.test(l.trim()) && !/^>/.test(l.trim()) && !/^#/.test(l.trim()))
    .join("\n");
  const hit = DANGLING.filter((k) => body.includes(k));
  // § 后面不跟数字才是悬空。2026-11-17 交叉审查实测：五个技能卡里的 §2、§11、§1.5
  // 全被判成悬空指代，而那是精确章节定位——读者按编号就能翻到，正是 R7 想要的相反面。
  // 裸 § 或 §后跟汉字才算含糊指代。
  if (/\u00a7(?![0-9])/.test(body)) hit.push("§");
  return { ok: hit.length === 0, why: "悬空指代：" + hit.join(" ") };
};

const RULES = [
  ["R1 结论前置", R1],
  ["R2 段落不超长", R2],
  ["R3 有分点", R3],
  ["R4 黑话有解释", R4],
  ["R5 缩写有解释", R5],
  ["R6 首屏够短", R6],
  ["R7 无悬空指代", R7],
  ["R8 无流水账", R8],
];

const SHORT = [
  "**结论：这个功能不用装，改一行配置就行。**", "",
  "**你要做的：删掉配置文件里那一行。**", "",
  "原因很简单。插件启动时读一次配置，读到的值会一直用到会话结束。", "",
  "- 打开配置文件", "- 删掉标着 xxx 的那一行", "- 重启应用", "",
  "删完还不对，说明还有别的地方在写它。",
].join("\n");

const LONG = [
  "**结论：这三处都得改，不改会在下次升级后失效。**", "",
  "**你要做的：按顺序改，改一处跑一次检查，绿了再往下。**", "",
  "第一处是配置里写死的路径。这个路径换机器以后不存在，程序启动会直接退出，报错里只有一句找不到文件。", "",
  "第二处是启动脚本里的先后顺序。脚本先读配置再建目录，可是目录还不存在，读配置那一步就会失败。改法是把建目录挪到前面。", "",
  "第三处是文档里的旧说法。文档描述的是上一个版本的行为，照着做会多走一步弯路，走完还看不出哪里错了。", "",
  "- 配置：把写死的路径换成读环境变量，缺变量时直接报错退出",
  "- 脚本：把建目录挪到读配置之前，顺序错一行就白忙",
  "- 文档：删掉那一段旧说法，改成指向新的说明页", "",
  "三处都绿了再一起提交。中途提交会让后面两步失去参照，排查时找不到是哪一步引起的。",
].join("\n");

// 第九轮正向样本：同义词「换言之」算解释，防止把 EXPLAIN 收窄回「换句话说」。
// 2026-11-16：中文常见写法「解释（缩写）」——括号在缩写前面。这条正向样例钉住它。
const ABBR_FIRST = [
  "**结论：进程号（PID）不对外暴露，只能用代号判断有没有换进程。**",
  "",
  "配置写在设置文件里，改完新开一个会话才生效。",
  "",
  "这条只说明一件事：改完要重开会话。",
].join("\n");

const SYNEXPLAIN = "**结论已定，你不用动手。**\n\n这个判据，换言之判断对错的依据，已经写好。\n\n- 第一项\n- 第二项\n- 第三项\n";

// 2026-11-17：编号引用不是悬空指代。§2 与 C12 都能让人翻到确切位置，
// 交叉审查时五个技能卡全在这条上判红，是判据自己写松了。这条正向样本钉住它。
const SECTION_REF = [
  "**结论：照 §2 那张表改两行就行。**",
  "",
  "第 3 步（C12）只改配置，不动代码；§11 的推导留到下一轮。",
  "",
  "- 改配置里的超时值",
  "- 跑一次检查，绿了再往下",
  "- 红了就回退到 D6 那版",
].join("\n");
const NEGATIVES = [
  // 2026-11-17：R7 原先见 § 就判红，把「§2 那张表」这种精确章节引用一起判死了。
  // 现在只抓裸 §。这条负向样本钉住收紧后的半条边界。
  ["R7 无悬空指代", "把编号引用改成裸 §", (t) => t + "。那件事见 § 那一节。"],
  ["R1 结论前置", "去掉加粗结论", (t) => t.replace(/\*\*/g, "")],
  ["R2 段落不超长", "插一段 200 字不换行", (t) => t + "\n\n" + "这段话没有任何换行".repeat(22) + "。\n"],
  ["R3 有分点", "把分点改成普通句子", (t) => t.replace(/^- /gm, "")],
  ["R4 黑话有解释", "塞一句无解释的黑话", (t) => t + "\n这个判据很关键。\n"],
  ["R5 缩写有解释", "塞一个后面不跟中文的缩写", (t) => t + "\nThen call XXQZT and wait.\n"],
  ["R6 首屏够短", "在第一屏塞一段长话", (t) => t.replace(/\n\n/, "\n\n" + "这段话没有任何换行".repeat(10) + "。\n\n")],
  ["R7 无悬空指代", "写一句见上文", (t) => t + "\n具体做法见上文第三节。\n"],
  ["R8 无流水账", "写一段施工过程", (t) => t + "\n刚才我改了配置，上一轮又跑了一次，试错三次才对。\n"],
  // 第二轮坏样本：每条判据至少两个，形状都取真实发生过的。
  ["R1 结论前置", "前三行全是铺垫", (t) => "先说背景。\n\n再说原因。\n\n最后说结论。\n\n" + t],
  ["R2 段落不超长", "插一段 400 字不换行", (t) => t + "\n\n" + "这是一段很长的文字".repeat(50) + "。\n"],
  ["R3 有分点", "长正文全是连写句子", (t) => "**结论：一样。**\n\n**你要做的：无。**\n\n" + "一二三四五六七八九十".repeat(40) + "。\n"],
  ["R4 黑话有解释", "黑话前隔标点放一个『就是』", (t) => t + "\n这就是现状，对齐完成，闭环了。\n"],
  ["R5 缩写有解释", "缩写后面只有中文标点没有汉字", (t) => t + "\n详见 ABCDEF。\n"],
  ["R6 首屏够短", "第一段前面插一段 140 字", (t) => "这段话说得很长".repeat(20) + "。\n\n" + t],
  ["R7 无悬空指代", "写一句见下文", (t) => t + "\n见下文。\n"],
  ["R8 无流水账", "写一句上一轮", (t) => t + "\n上一轮我已经确认过了。\n"],
  // 第三轮坏样本：判据自身的漏判，都是实测出来的。
  ["R2 段落不超长", "一条 300 字列表项", (t) => t + "\n- " + "这是一段很长的列表项".repeat(20) + "。\n"],
  // 第四轮：三处「判据绿了但其实没内容」，都是拿探针打出来的，固化成回放。
  ["R1 结论前置", "加粗里只有「结论：」两个字", (t) => t.replace(/\*\*[^*]+\*\*/g, "**结论：**")],
  ["R8 无流水账", "否定词后面接流水账", (t) => t + "\n我不认为刚才那步是对的。\n"],
  ["R4 黑话有解释", "黑话后面跟的是举例词", (t) => t + "\n这个判据，比如昨天那个。\n"],
  // 第五轮：2026-11-14 独立会话造的探针，逐条固化成回放。
  // 「首屏是代码块」这条造不出回放样本：R1 要求前三行有加粗结论，
  // 结论行一定排在代码块前面，代码块就永远不是首块。手工探针见 probe6，R6 已能抓。
  ["R7 无悬空指代", "写一句见下表", (t) => t + "\n做法见下表。\n"],
  ["R8 无流水账", "写一句上一版", (t) => t + "\n上一版已经试过了。\n"],
  ["R5 缩写有解释", "缩写带数字", (t) => t + "\nK8s 集群要重配。\n"],
];

// 默认按文档判：文档的首屏是标题和目录，拿「前三行有加粗结论」去判它是误报。
// 2026-11-14 实测：SKILL.md 与 AGENTS.md 都被 R1 判红，两条都不该红。
// 判一段真正的回答时加 --answer，八条全判。模式每次都打在输出里，不静默。
const SKIP_IN_DOC = new Set(["R1 结论前置", "R6 首屏够短"]);
// 「不适用」是一个可复算的结论，不是读者的解读。
// 2026-11-15 之前：六篇技术手册红在 R4/R5，读者要自己翻到 SKILL.md 第 105 行的例外条款
// 才知道「这不算缺陷」。同一条判据在不同文件上给出不同结论、原因却不住在输出里，
// 这就是「判据对自己松、对别人严」的来源。
//
// 现在：文档模式下，若红项集合 ⊆ {R3,R4,R5,R7}，判为不适用并打印是哪几条；
// 混进 R1/R2/R6/R8 任一条就仍然 rc=1——那几条与技术文档无关，红了是真的写得不好。
// 回答模式（--answer）不启用这条例外：回答是给人读的，四刀一条都不能少。
const EXEMPT_IN_DOC = new Set(["R3", "R4", "R5", "R7"]);
const report = (t, tag, mode) => {
  const skip = mode === "answer" ? new Set() : SKIP_IN_DOC;
  const fails = RULES.filter(([n]) => !skip.has(n)).filter(([, fn]) => !fn(t).ok);
  for (const [name] of fails) console.log("[FAIL] " + tag + " · " + name + " — " + RULES.find(([n]) => n === name)[1](t).why);
  const codes = fails.map(([n]) => n.slice(0, 2));
  const onlyExempt = mode !== "answer" && codes.length > 0 && codes.every((c) => EXEMPT_IN_DOC.has(c));
  if (onlyExempt) console.log("[不适用] " + tag + "：红项 " + codes.join(",") + " 全在 {R3,R4,R5,R7}，技术手册按例外条款判为不适用");
  return fails.length === 0 || onlyExempt;
};

// 支持一次传多个文件：每个文件打一行结果，任一失败则 rc=1。
// 2026-11-15 加这一条是因为 AstrBot 的体检对每份文档各起一个 node 进程，12 份文档 1.4 秒，超过日常档 3 秒门槛。
const args = process.argv.slice(2);
const files = args.filter(a => !a.startsWith("--"));
if (args.some(a => a.startsWith("--") && !["--doc-terms", "--answer", "--segments"].includes(a))
    || (args.length && !files.length)) {
  console.error("无参数运行自检。检查文件请用 node verify.js 文件路径... [--answer] [--segments] [--doc-terms]");
  process.exit(2);
}
if (files.length) {
  const mode = process.argv.includes("--answer") ? "answer" : "doc";
  const skip = mode === "answer" ? new Set() : SKIP_IN_DOC;
  const judged = RULES.filter(([n]) => !skip.has(n));
  let anyFail = false;
  for (const file of files) {
    if (!existsSync(file)) {
      console.error("找不到文件：" + file + "（参数是待检查的 markdown 路径；不传就跑自检）");
      process.exit(2);
    }
    const t = readFileSync(file, "utf8");
    // --segments：把 R2 的判定单位（rawUnits2 的每一段）连同长度打出来。
    // 2026-11-15 加：pideck-web-api 报「有 2 段超过 150 字」，而肉眼数不出是哪两段——
    // R2 的单位不是「段落」，是列表项 / 表格单元格 / 引用行 / 中文代码行各拆一份。
    // 判据报红却不给位置，读者只能猜；这一行把位置补上。
    if (process.argv.includes("--segments")) {
      const segs = rawUnits2(t).map((x) => [len(x.replace(/\s/g, "")), x.replace(/\s+/g, " ").slice(0, 50)]);
      segs.sort((a, b) => b[0] - a[0]);
      console.log("== " + file + " 判定单位 " + segs.length + " 个，最长 5 个：");
      for (const [n, head] of segs.slice(0, 5)) console.log((n > 150 ? "超 " : "   ") + n + " 字  " + head);
      continue;
    }
    // 这里必须把 mode 传下去。2026-11-14 实测：漏了第三参，report 内部 mode 是 undefined，
    // 于是 R1/R6 被当成文档跳过，而「7/8 条通过」用的又是正确的 mode —— 同一个文件两个口径。
    const clean = report(t, file, mode);
    const passed = judged.filter(([, fn]) => fn(t).ok).length;
    console.log((clean ? "[PASS] " : "[FAIL] ") + file + "：" + passed + "/" + judged.length + " 条通过，模式 " + mode + (skip.size ? "，跳过 R1/R6（判回答加 --answer）" : ""));
    if (!clean) anyFail = true;
  }
  process.exit(anyFail ? 1 : 0);
}

let pass = 0, fail = 0;
for (const eol of ["\n", "\r\n"]) {
  const header = ["---", "title: " + "题".repeat(400), "---", ""].join(eol);
  if (!R3(header + "字".repeat(300)).ok || R3(header + "字".repeat(301)).ok)
    throw Error("R3 frontmatter boundary " + JSON.stringify(eol));
}
for (const [name, text] of [["短样例", SHORT], ["长样例", LONG], ["同义词解释", SYNEXPLAIN], ["缩写前置解释", ABBR_FIRST], ["编号引用", SECTION_REF]]) {
  const ok = report(text, name, "answer");
  console.log((ok ? "[ok]   " : "[FAIL] ") + "正向 · " + name);
  ok ? pass++ : fail++;
}
const longLen = len(strip(LONG).replace(/\s/g, ""));
if (longLen <= 300) { console.log("[FAIL] 长样例只有 " + longLen + " 字，R3 的负向样本测不到东西"); fail++; } else { console.log("[ok]   长样例 " + longLen + " 字，超过 300"); pass++; }

const base = { "R3 有分点": LONG, "R2 段落不超长": SHORT, "R5 缩写有解释": SHORT, "R6 首屏够短": SHORT, "R7 无悬空指代": SHORT, "R4 黑话有解释": SHORT, "R1 结论前置": SHORT, "R8 无流水账": SHORT };
for (const [rule, desc, mutate] of NEGATIVES) {
  const src = base[rule];
  const mutated = mutate(src);
  if (mutated === src) { console.log("[FAIL] 负向 · " + desc + "：变异没生效"); fail++; continue; }
  const red = !RULES.find(([n]) => n === rule)[1](mutated).ok;
  console.log((red ? "[ok]   " : "[FAIL] ") + "负向 · " + desc);
  red ? pass++ : fail++;
}

// 自身结构：这一条管的是「SKILL.md 自己被改坏」，不是「一段文本写得白不白」。
// 2026-11-16 变异实验：删一节、删掉若干行表格、加一句自我推翻，本判据全绿——它对自身结构零覆盖。
{
  const doc = readFileSync(new URL("./SKILL.md", import.meta.url), "utf8");
  const NEEDED = ["读者是谁", "管到哪里", "骨架", "四刀", "换算表", "差在哪", "自检", "边界"];
  const missSec = NEEDED.filter((x) => !doc.includes("## " + x));
  const tb = doc.split(/\r?\n/).filter((x) => /^\|/.test(x)).length;
  const missR = [];
  for (let i = 1; i <= 8; i++) if (!doc.includes("R" + i)) missR.push("R" + i);
  const selfDeny = /一切规则都不适用于本文件|本文件不适用本技能/.test(doc);
  const fmName = /^name:\s*plain-chinese\s*$/m.test(doc);
  const fmDesc = /^description:\s*".{40,}"\s*$/m.test(doc);
  const why = [
    missSec.length ? "缺节 " + missSec.join("/") : "",
    tb < 12 ? "表格只剩 " + tb + " 行" : "",
    missR.length ? "缺 " + missR.join("/") : "",
    selfDeny ? "有自我推翻句" : "",
    !fmName || !fmDesc ? "frontmatter 缺 name 或 description" : "",
  ].filter(Boolean);
  if (why.length) { console.log("[FAIL] 自身结构：" + why.join("；")); fail++; }
  else { console.log("[ok]   自身结构：8 节齐、表格 " + tb + " 行、R1–R8 齐"); pass++; }
}

console.log((fail === 0 ? "[PASS] " : "[FAIL] ") + "plain-chinese 自检：" + pass + "/" + (pass + fail) + " 通过，负向 " + NEGATIVES.length + " 条" + (fail === 0 ? "全红" : "有绿"));
process.exit(fail === 0 ? 0 : 1);

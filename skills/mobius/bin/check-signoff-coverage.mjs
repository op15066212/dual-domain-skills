#!/usr/bin/env node
// @guards -   // gate 加的 check 与 SIGN-OFF 的 S 表脱节，漏 3 条（未进 D 表）
/**
 * 判据：gate 实际跑的 check 集合 == SIGN-OFF 的 S 表点名的集合。
 *
 * 为什么：2026-11-27 组 1 报「gate 12 条，S 表只覆盖 9 条」——两个数读者一定对不上。
 * 逐个核之后实际差 3 条（check-encoding / check-goalstate / check-stdin）。
 * 注意 S14 不是 check-stdin —— S14 是 check-import-sideeffect（isMain 守卫）。
 * 我第一版把「正文提到过」当成「有表格行」，于是 check-stdin 靠 9 处正文蒙过去，
 * 判据报绿。组 1 用临时副本实测出这一点（只差一句正文，绿变红），已改成只认表格行。
 * 差多少不重要，重要的是**没有任何东西**在 gate 加一条 check 时提醒「S 表要跟着写」。
 *
 * 这条判据自己也能红：往 gate 能发现的位置塞一个 check-*.mjs 而不写 S 行 → rc=1。
 *
 * 口径上限：只比「本仓 bin/ 下 gate 会跑的那些」。S 表里点名的 pi/agent 仓脚本
 * （check-backup-selfprune / check-prune-runs 等）不在本集合内，按 PI_AGENT_CHECKS 显式列出，
 * 不列就算错——让「不属于本仓」这件事必须写出来，不能靠沉默。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SIGN = path.join(HERE, "..", "SIGN-OFF.md");
/** S 表里会点名、但不在本仓 bin/ 的 check（pi/agent 仓），或已删但留了痕迹的。 */
const ELSEWHERE = new Set(["check-backup-selfprune.mjs", "check-prune-runs.mjs", "check-import-sideeffect.mjs"]);
/** 已删的判据在 S 表里以反例形式提到，不算「点名在跑」。 */
const HISTORICAL = new Set(["check-seam.mjs", "check-session-backups.mjs", "check-fake.mjs"]);

let fail = 0;
const bad = (m) => { console.error("red " + m); fail += 1; };

function gateSet(binDir) {
	return new Set(fs.readdirSync(binDir).filter((f) => /^check-.*\.mjs$/.test(f)));
}
function signOffSet(file) {
	if (!fs.existsSync(file)) return null;
	const text = fs.readFileSync(file, "utf8");
	// 只认表格行 `| S<数字> | ...`，不认正文提及。
	// 2026-11-27 组 1 的铁证：旧版扫全文，塞 check-zzz-probe.mjs 后正文写一句
	// 「历史上曾用过 check-zzz-probe.mjs」→ rc=0 绿；把那句删掉 → rc=1 红。
	// 同一份代码只差一句正文，绿变红 —— 那种判据挡不住它要挡的东西。
	const tableRows = text.split("\n").filter((l) => /^\| S\d+ \|/.test(l)).join("\n");
	// Read the contract independently of directory contents. Missing checks must stay visible.
	return new Set(tableRows.match(/check-[a-zA-Z0-9_.-]+\.mjs/g) ?? []);
}

const inGate = gateSet(HERE);
const inS = signOffSet(SIGN);
if (!inS) { console.error("读不到 " + SIGN); process.exit(2); }

const runningButUnnamed = [...inGate].filter((n) => !inS.has(n) || ELSEWHERE.has(n) || HISTORICAL.has(n));
for (const n of runningButUnnamed) bad(n + " 在 gate 里跑，但 SIGN-OFF 没点名（加一行 S，或删掉这条 check）");

const namedButNotRunning = [...inS].filter((n) => !inGate.has(n) && !ELSEWHERE.has(n) && !HISTORICAL.has(n));
for (const n of namedButNotRunning) bad(n + " 在 SIGN-OFF 点名，但 bin/ 里没有（写了不存在的脚本）");

// 反向样本：造一个只在 gate 侧存在的名字，必须被判出来
const probe = "check-zzz-canary.mjs";
const probeGate = new Set([...inGate, probe]);
const probeBad = [...probeGate].filter((n) => !inS.has(n) && !HISTORICAL.has(n));
if (!probeBad.includes(probe)) bad("坏样本未被识别：塞一个没写 S 行的 check 应当报红（判据恒绿）");

console.log(fail === 0
	? "PASS S 表与 gate 集合相等：gate " + inGate.size + " 条，S 表点名 " + inS.size + " 条（别处 " + ELSEWHERE.size + " 条显式列出）"
	: "FAIL " + fail);
if (!fail && process.argv.includes('--gate-receipt')) console.log('DONE check-signoff-coverage.mjs');
process.exit(fail === 0 ? 0 : 1);

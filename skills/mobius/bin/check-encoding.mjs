// @guards -   // 正文乱码 U+FFFD 必须被 assertText 拦住（未进 D 表）
// check-encoding —— 正文进网络前的三件事：非空、无替换符、有界。
import { assertText } from "./core.mjs";

const cases = [
  ["正常中文", { ok: true }],
  ["", { ok: false }],
  ["已经乱码 \uFFFD", { ok: false }],
  ["x".repeat(60001), { ok: false }],
];
let fail = 0;
for (const [text, want] of cases) {
  const r = assertText(text);
  if (r.ok !== want.ok) { console.error(`red「${text.slice(0, 12)}」期望 ok=${want.ok}，拿到 ok=${r.ok}：${r.detail}`); fail++; }
}
console.log(fail === 0 ? "PASS 正文校验：2 绿 2 红" : `FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);

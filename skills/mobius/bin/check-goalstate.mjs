// @guards -   // 目标完成态省略 objective，重启读不回（issue #366/#395，未进 D 表）
// check-goalstate —— 从会话记录读回目标状态，回溯规则必须与 pi-deck-goal-mode 逐字一致。
// 坏样本全部来自那个扩展源码注释里的真实事故（issue #366 / #395），不是编出来的形状。
//
// 一条容易写错的期望：目标「完成」时扩展写 enabled:false 而省略 objective
//（setComplete 调 persistState() 不 force），于是 #395 的截断规则把它挡在门外 ——
// 完成的目标重启后读不出原文。这是扩展自身的行为，我们照抄：读不到目标 = 不恢复，
// 正好满足「已完成的不要恢复」。判据钉的是「与它一致」，不是「哪种更合理」。
import { resolveGoalState } from "./goalstate.mjs";

let fail = 0;
const cases = [
  { why: "空记录：没有目标", entries: [], want: { hasGoal: false, phase: "none" } },
  {
    why: "只有一条带目标",
    entries: [{ enabled: true, phase: "active", objective: "辅助和验证。", roundsStarted: 0, maxGoalRounds: 32 }],
    want: { hasGoal: true, phase: "active", objective: "辅助和验证。" },
  },
  {
    why: "#366 省略 objective 的后续轮次：要回溯到前一条",
    entries: [
      { enabled: true, phase: "active", objective: "甲方目标", roundsStarted: 0, maxGoalRounds: 32 },
      { enabled: true, phase: "active", roundsStarted: 5, maxGoalRounds: 32 },
      { enabled: true, phase: "paused", roundsStarted: 7, maxGoalRounds: 32 },
    ],
    want: { hasGoal: true, phase: "paused", objective: "甲方目标", roundsStarted: 7 },
  },
  {
    why: "#395 clear 写 enabled:false 且省略 objective：必须截断，不许穿透到旧目标",
    entries: [
      { enabled: true, phase: "active", objective: "旧目标", roundsStarted: 3, maxGoalRounds: 32 },
      { enabled: false, phase: "paused", roundsStarted: 0, maxGoalRounds: 32 },
    ],
    want: { hasGoal: false, phase: "paused" },
  },
  {
    why: "#395 clear 带空字符串 objective：同样是清除",
    entries: [
      { enabled: true, phase: "active", objective: "旧目标", roundsStarted: 3, maxGoalRounds: 32 },
      { enabled: false, phase: "paused", objective: "", roundsStarted: 0, maxGoalRounds: 32 },
    ],
    want: { hasGoal: false, phase: "paused" },
  },
  {
    why: "完成：enabled:false 且省略 objective，读不出目标 —— 与扩展一致，于是不恢复",
    entries: [
      { enabled: true, phase: "active", objective: "做完了的目标", roundsStarted: 2, maxGoalRounds: 32 },
      { enabled: false, phase: "complete", roundsStarted: 2, maxGoalRounds: 32 },
    ],
    want: { hasGoal: false, phase: "complete" },
  },
];

for (const c of cases) {
  const got = resolveGoalState(c.entries);
  for (const [k, want] of Object.entries(c.want)) {
    if (got[k] !== want) {
      console.error("red " + c.why + "：" + k + " 期望 " + JSON.stringify(want) + "，拿到 " + JSON.stringify(got[k]));
      fail++;
    }
  }
}

// 反向：去掉「遇 enabled:false 截断」这条规则后，第 4 组会变成「穿透到旧目标」。
// 两个答案必须不同，否则这条判据分不出对错，等于恒绿。
const noBreak = (entries) => {
  let objective = "";
  for (let i = entries.length - 1; i >= 0; i--) {
    if (typeof entries[i].objective === "string") { objective = entries[i].objective; break; }
  }
  return objective;
};
const clearOmitting = [{ enabled: true, objective: "旧目标" }, { enabled: false }];
const realAnswer = resolveGoalState(clearOmitting).objective;
const brokenAnswer = noBreak(clearOmitting);
if (brokenAnswer !== "旧目标") {
  console.error("red 反向样本不成立：坏实现没穿透到旧目标，判据分不出对错");
  fail++;
}
if (realAnswer !== "") {
  console.error("red 真实实现也穿透了：" + JSON.stringify(realAnswer));
  fail++;
}

console.log(fail === 0 ? "PASS 目标状态：" + cases.length + " 组形状全对，反向样本能分出对错" : "FAIL " + fail);
process.exit(fail === 0 ? 0 : 1);

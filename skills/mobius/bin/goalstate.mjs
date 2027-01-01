// goalstate.mjs —— 从会话文件读回目标模式的真实状态。
// 为什么读盘而不问接口：pi 后端没有可读的目标状态（只有 DSH 有 /dsh/goal），
// 而 pi-deck-goal-mode 用 pi.appendEntry 把每一轮状态写进了会话 jsonl。
//
// 回溯规则必须与扩展的 session_start 完全一致，否则我们会读出一个它不认的状态：
//   1) 从尾部往前找第一条带 objective 的记录；
//   2) 遇到 enabled:false 立即截断（那是 clear / 完成留下的「到此为止」）；
//   3) objective 只在变化时落盘（issue #366），所以中间那些记录没有该字段。
// 判据：node bin/check-goalstate.mjs —— 三组形状样本（省略 objective / clear / 带 objective 的 clear）全对。
import fs from "node:fs";

export const GOAL_ENTRY_TYPE = "pi-deck-goal-mode";

export function readGoalEntries(sessionPath) {
  if (!sessionPath || !fs.existsSync(sessionPath)) return null;
  const out = [];
  for (const line of fs.readFileSync(sessionPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    if (j.type === "custom" && j.customType === GOAL_ENTRY_TYPE) out.push(j.data || {});
  }
  return out;
}

// 纯函数：给定记录序列，给出目标状态。不碰磁盘，好测。
export function resolveGoalState(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { hasGoal: false, phase: "none", objective: "", roundsStarted: 0, maxGoalRounds: 32, reason: "没有目标模式记录" };
  }
  const latest = entries[entries.length - 1];
  let objective = "";
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].enabled === false) break;
    if (typeof entries[i].objective === "string") { objective = entries[i].objective; break; }
  }
  const hasGoal = objective.trim().length > 0;
  return {
    hasGoal,
    phase: latest.phase || "paused",
    objective,
    roundsStarted: latest.roundsStarted ?? 0,
    maxGoalRounds: latest.maxGoalRounds || 32,
    reason: hasGoal ? "有目标" : "目标为空或已清除",
  };
}

export function goalStateOf(sessionPath) {
  const entries = readGoalEntries(sessionPath);
  if (entries === null) return { hasGoal: false, phase: "unknown", objective: "", roundsStarted: 0, maxGoalRounds: 32, reason: "会话文件不存在或读不到" };
  return resolveGoalState(entries);
}

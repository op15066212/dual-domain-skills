// turn.mjs —— 一轮是什么。发送 → 取双树定位 → 跑判据 → 落 seam → 判不动点。
// 只在这里出现「顺序」，各件的实现分别在 hooks/、core.mjs、loop.mjs。
import { readToken, makeClient } from "./core.mjs";
import { runFalsifier, worldHash, makeSeam, appendSeam, readSeams, isFixpoint } from "./loop.mjs";

/** 角色属于位置，不属于人。写成 kernels[pos] 会让 0 号永远站正面。 */
export function whoGenerates(turn) {
  return turn % 2 === 0 ? "a" : "b";
}

/** 会话侧那一腿：本轮发出去的那条消息的 id。对端回复也在窗口里，所以按 role 取最后一条 user。 */
async function lastUserMessageId(client, target) {
  const r = await client.api(`/api/sessions/${target}/messages`);
  const users = (r.json?.messages || []).filter((m) => m.role === "user");
  return users.length ? users[users.length - 1].id : null;
}

/** 世界侧两腿：HEAD 与改动清单。项目不是 git 仓就返回 null —— 不许拿假值冒充。 */
export async function worldOf(client, projectId) {
  if (!projectId) return null;
  projectId = encodeURIComponent(projectId);
  const [lg, st] = await Promise.all([
    client.api(`/api/git/log?projectId=${projectId}&limit=1`),
    client.api(`/api/git/status?projectId=${projectId}`),
  ]);
  if (st.json?.repo !== true) return null;
  const commit = (lg.json?.commits || [])[0] || null;
  if (lg.status !== 200 || st.status !== 200 || !commit?.hash) return null;
  const diffs = [];
  for (const group of ["merge","index","workingTree","untracked"]) {
    for (const entry of st.json.groups?.[group] ?? []) {
      const path = entry.path ?? entry;
      const result = await client.api("/api/git/diff?projectId=" + projectId +
        "&group=" + group + "&path=" + encodeURIComponent(path));
      const diff = result.json?.diff;
      if (result.status !== 200 || !diff || (diff.path && diff.path !== path))
        return {head:commit.hash,hash:null};
      diffs.push({...diff,group,path});
    }
  }
  return worldHash(commit, st.json, diffs);
}

export async function runTurn({ step, compare, opts }) {
  const { token, port } = readToken();
  const client = makeClient({ token, port });

  // ① 派单。正文来自 --texts 文件，textSource 必须显式声明，否则 preflight 的守卫静默失效。
  const { ctx } = await compare(
    { target: step.target, text: step.text, waitMs: opts.waitMs, textSource: "file" },
    { withGoal: false },
  );

  // ② 双树定位
  const state = await client.api("/api/state");
  const session = (state.json?.sessions || []).find((s) => s.id === step.target);
  const messageId = await lastUserMessageId(client, step.target);
  const world = await worldOf(client, session?.projectId);

  // ③ 判据：一行退出码。不给判据就是 inconclusive，不假装绿。
  const verdict = opts.falsifier ? runFalsifier(opts.falsifier, { cwd: opts.cwd || process.cwd(), timeoutMs: opts.timeoutMs }) : { kind: "inconclusive", rc: null, tail: "", why: "本轮没给 --falsifier" };

  // ④ seam：两腿缺一就不许写。世界侧不是 git 仓时，如实报错而不是写一条假记录。
  if (!world) throw new Error(`项目 ${session?.projectId || "未知"} 不是 git 仓：seam 的世界侧没有真值，拒绝落盘`);
  const seam = makeSeam({ turn: step.t, who: step.who, messageId, head: world.head, worldHash: world.hash, verdict });
  appendSeam(opts.seamFile, seam);

  return { seam, fixpoint: isFixpoint(readSeams(opts.seamFile)), accepted: ctx.accepted };
}

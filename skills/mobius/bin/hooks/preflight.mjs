// preflight —— 核对身份、目标会话、标题及正文，不读取对端目标记录。
// 反例（2026-11-24 真实事故）：抄 sessionId 没核标题，消息进了用户正在修插件的窗口。
//   id 有效，所以 target-unknown 抓不到 —— 那一格挡的是「id 不存在」，不是「id 对错人」。
// 反例（M7）：中文塞进命令行经代码页变 U+FFFD，verify 在发到之后才报 mojibake，那时已污染。
//   所以这一格必须在发之前挡，且只挡非 ASCII，不挡命令行本身。
import { resolveSelf, assertText } from "../core.mjs";

export const id = "preflight";
export const when = "before-send";

export async function run(ctx) {
  const self = await resolveSelf(ctx.client.api, ctx.env || process.env);
  ctx.self = self;
  if (!self.id) return { ok: false, code: "self-unknown", detail: self.reason };
  if (self.id === ctx.target) return { ok: false, code: "self-target", detail: "目标就是自己" };

  // 目标在不在（必须先于标题核对：不存在时谈标题没有意义）
  const state = await ctx.client.api("/api/state");
  if (state.status !== 200) return { ok: false, code: "state", detail: `/api/state 返回 ${state.status}` };
  const known = (state.json?.sessions || []).find((s) => s.id === ctx.target);
  if (!known) return { ok: false, code: "target-unknown", detail: `sessions[] 里没有 ${ctx.target}：id 认错，或项目未加载` };

  const title = String(known.title ?? "");
  let titleNote;
  if (ctx.expectTitle) {
    const want = String(ctx.expectTitle);
    if (!title.includes(want)) return { ok: false, code: "title-mismatch", detail: `目标标题是「${title}」，不含「${want}」：id 有效但对到了别的会话` };
    titleNote = `标题已核（${title}）`;
  } else {
    titleNote = `未声明标题（对端是「${title}」，未核）`;
  }

  // 正文来源：命令行来的中文一定会被代码页改坏
  if (ctx.textSource === "argv" && /[^\x00-\x7F]/.test(String(ctx.text))) {
    return { ok: false, code: "argv-non-ascii", detail: "正文含非 ASCII 却来自命令行：会经代码页变成 U+FFFD；改用 --text-file" };
  }
  const text = assertText(ctx.text);
  if (!text.ok) return { ok: false, code: "text", detail: text.detail };

  // Preserve the truncated-inbox fallback, without loading the target's goal.
  const rt = await ctx.client.api('/api/sessions/runtimes');
  ctx.sessionPath = rt.json?.runtimes?.find(x => x.sessionId === ctx.target)?.sessionPath || null;
  return { ok: true, code: "ok", detail: `self=${self.id} ${titleNote} ${text.detail}` };
}

// send —— 唯一出口。正文先落盘再读回，保证发给对端的字节与盘上一致。
// 判据：accepted === true。
// 反例：拿 200 当送达——200 只说明进了队列。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const id = "send";
export const when = "before-send";

export async function run(ctx) {
  const dir = fs.mkdtempSync(path.join(ctx.workDir || os.tmpdir(), "mobius-"));
  const file = path.join(dir, "message.txt");
  let back;
  try {
    fs.writeFileSync(file, ctx.text, {encoding:"utf8",flag:"wx",mode:0o600});
    back = fs.readFileSync(file, "utf8");
  } finally {
    fs.rmSync(dir, {recursive:true,force:true});
  }
  if (back !== ctx.text) return { ok: false, code: "roundtrip", detail: "落盘后读回的正文与原文不一致" };
  ctx.sentAt = Date.now();
  const r = await ctx.client.api(`/api/sessions/${ctx.target}/prompt`, {
    method: "POST",
    body: { requestId: ctx.requestId, message: back },
  });
  const accepted = r.json?.result?.accepted === true;
  ctx.accepted = accepted;
  ctx.sendStatus = r.status;
  if (!accepted) return { ok: false, code: "not-accepted", detail: `HTTP ${r.status} body=${r.text.slice(0, 200)}` };
  return { ok: true, code: "ok", detail: `accepted，${Buffer.byteLength(back, "utf8")} 字节来自 ${path.basename(file)}` };
}

// Keep the existing hook slot for older callers. Never call the host from here.
export const id = 'goal';
export const when = 'after-accept';
export async function run(ctx) {
  if (ctx.accepted !== true) return {ok:false, code:'no-accept', detail:'正文未受理'};
  if (ctx.goalFrame?.sent) return {ok:false, code:'unexpected-frame', detail:'检测到额外目标帧'};
  ctx.goalFrame = {sent:false, reason:'body-only'};
  return {ok:true, code:'skipped', detail:'只发正文，不控制对端目标'};
}

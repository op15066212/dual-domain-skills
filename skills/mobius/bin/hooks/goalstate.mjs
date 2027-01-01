// Postcondition of the body-only transport, not a claim about the host's goal state.
export const id = 'goalstate';
export const when = 'after-goal';
export async function run(ctx) {
  const g = ctx.goalFrame;
  return g?.sent === false && g.reason === 'body-only'
    ? {ok:true,code:'ok',detail:'未发目标帧；对端状态由宿主管理'}
    : {ok:false,code:'unexpected-frame',detail:'缺少只发正文的记录或发现额外目标帧'};
}

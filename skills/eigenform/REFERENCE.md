# eigenform · 原典、规模与自检

用途：查这套形式卡的出处与规模，并验证它不依赖本机其他资产。

## 原典

Kauffman, L.H. (2005), "EigenForm", *Kybernetes*, Vol. 34 No. 1/2, pp. 129–150. DOI: 10.1108/03684920510575780。卡内 `§n` 指该文节号。

## 规模（计数唯一落点）

Lean 4 库 `lean/`：28 定理 + 10 例（Core 6 · Numbers 5 · Run 5 · Diagonal 7 · Observer 5；例子全在 `Examples.lean`），无 Mathlib，无 `sorry`。复算：

```bash
cd lean && for f in Eigenform/*.lean; do printf "%-26s thm=%s example=%s\n" "$f" "$(grep -c '^theorem' $f)" "$(grep -c '^example' $f)"; done
```

期望（定理·例）：`Core.lean` 6·0 · `Diagonal.lean` 7·0 · `Examples.lean` 0·10 · `Numbers.lean` 5·0 · `Observer.lean` 5·0 · `Run.lean` 5·0，合计 28 + 10；`grep -c '^lemma' Eigenform/*.lean` 全为 0（grep -c 无匹配时 rc=1，这里看输出不看 rc）。

elan / Lean 版本这类会变的数字不写本文件：版本读 `lean/lean-toolchain`，构建结果只看 `lake build` 的末行。

## 独立性自检

把整个目录复制到任意位置，在新位置跑这四项，期望值写在注释里：

```bash
cd lean && lake build        # 期望：rc=0，末行「Build completed successfully」；job 数随 Eigenform/*.lean 文件数变，不判具体数字
cd .. && node eigenform.mjs  # 期望：rc=0，末行 RESULT pass=N fail=0；N 随用例数变，只要求 fail=0 且 pass>0
cd .. && node verify.js      # 期望：rc=0，末行以「[PASS] eigenform 自检:」开头；各计数由 RULES/NEGATIVES/EQUIVALENTS 长度现算，不判具体数字
node -e "const f=['SKILL.md','eigenform.mjs','lean/README.md','references/design-review-matrix.md'];const b=f.filter(p=>/~[\\/]|\\.pi[\\/]|\\/Users\\//.test(require('fs').readFileSync(p,'utf8')));if(b.length){console.log('命中',b);process.exit(1)}console.log('命中 0 处')"  # 期望：打印「命中 0 处」且 rc=0；坏样本：随便往 SKILL.md 塞一行以波浪号开头的本机路径再跑，应 rc=1。别用 grep 查波浪号：本机 grep 对含裸波浪号的模式恒不命中，会假绿
```

四项全过即证明不依赖本机其他资产：判定口径的唯一外部输入是 Kauffman 2005 与调用方给的 `F` / `D` / `Σ`；`references/design-review-matrix.md` 仅为人工参考件，不参与判定。

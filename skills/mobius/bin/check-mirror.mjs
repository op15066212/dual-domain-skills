// @guards -   // 区分 Pi 链接、独立副本与未部署；独立副本必须与源一致。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = process.env.USERPROFILE || os.homedir();
const mirror = path.join(home, ".pi", "agent", "skills", "magpie-skills", ".skills", "mobius");

// 保留原有的全树比较（不含 Magpie 元数据）。不把生成目录当作独立备份。
function files(root, dir = root, out = new Set()) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".magpie-")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(root, p, out);
    else if (e.isFile()) out.add(path.relative(root, p));
    else throw new Error("目录内有链接或特殊文件，需单独核对：" + p);
  }
  return out;
}
const hash = p => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");

function compare(src, dst) {
  if (!fs.lstatSync(dst, { throwIfNoEntry: false })) return { status: "未部署，未比对", bad: [] };
  // 先解析实际目标。断开的目录联接不是「未部署」。
  const a = fs.realpathSync.native(src), b = fs.realpathSync.native(dst);
  if (a === b) return { status: "同一目录，非独立副本", bad: [] };
  const extra = files(b), bad = [];
  for (const rel of files(a)) {
    if (!extra.delete(rel)) bad.push("副本缺 " + rel);
    else if (hash(path.join(a, rel)) !== hash(path.join(b, rel))) bad.push("不同 " + rel);
  }
  for (const rel of extra) bad.push("副本多 " + rel);
  return { status: bad.length ? "副本有差异" : "独立目录文件一致", bad };
}

// 用临时目录核实：未部署、独立一致、内容不同、漏项和多项不能混为一谈。
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mobius-mirror-"));
try {
  const a = path.join(tmp, "源 #1"), b = path.join(tmp, "副本 %");
  fs.mkdirSync(a);
  if (!compare(a, a).status.startsWith("同一") || !compare(a, b).status.startsWith("未部署"))
    throw new Error("目录身份误判");
  fs.mkdirSync(b);
  fs.writeFileSync(path.join(a, "x"), "same");
  if (compare(a, b).bad[0] !== "副本缺 x" || compare(b, a).bad[0] !== "副本多 x")
    throw new Error("文件集合差异未识别");
  fs.writeFileSync(path.join(b, "x"), "same");
  if (compare(a, b).bad.length) throw new Error("相同文件误判");
  fs.writeFileSync(path.join(b, "x"), "samf");
  if (compare(a, b).bad[0] !== "不同 x") throw new Error("改一个字节未识别");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 其他客户端只作提示，不触发全局同步。
for (const client of [".codex", ".claude"]) {
  const dir = path.join(home, client, "skills", "mobius");
  if (fs.existsSync(dir)) console.log("  note " + client + "：" + compare(SRC, dir).status);
}
const result = compare(SRC, mirror);
for (const problem of result.bad) console.error("red " + problem);
console.log((result.bad.length ? "FAIL" : "PASS") + " 路径判定与反例；Pi：" + result.status);
process.exitCode = result.bad.length ? 1 : 0;

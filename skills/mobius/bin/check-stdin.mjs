// @guards -   // 标准输入与文件都走实际命令使用的正文解析，不连接客户端。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readBody } from "./core.mjs";

const cli = fileURLToPath(new URL("./mobius.mjs", import.meta.url));
const test = fs.mkdtempSync(path.join(os.tmpdir(), "mobius-stdin-"));
try {
  const sample = "中文正文 · 测试 🪶\r\n第二行\n";
  const file = path.join(test, "样本 #100%.txt");
  fs.writeFileSync(file, sample, "utf8");
  const env = { ...process.env, HOME: test, USERPROFILE: test, APPDATA: test };
  const opts = { cwd: test, env, encoding: "utf8", timeout: 10000 };
  const probe = 'import {readBody} from ' + JSON.stringify(new URL("./core.mjs", import.meta.url).href)
    + ';process.stdout.write(JSON.stringify(readBody({"text-file":"-"})))';
  const pipe = spawnSync(process.execPath, ["--input-type=module", "-e", probe], { ...opts, input: sample });
  assert.equal(pipe.status, 0, pipe.stderr);
  assert.deepEqual(JSON.parse(pipe.stdout), { text: sample, textSource: "stdin" });
  assert.deepEqual(readBody({ "text-file": file }), { text: sample, textSource: "file" });
  assert.deepEqual(readBody({ text: "ascii" }), { text: "ascii", textSource: "argv" });
  assert.throws(() => readBody({ "text-file": true }), /需要文件路径/);
  assert.throws(() => readBody({ text: "a", "text-file": file }), /只能选一个/);
  const args = [cli, "send", "--target", "fixture", "--text-file", "-"];
  for (const [input, reason] of [["", /正文为空/], [Buffer.from([0xff]), /U\+FFFD/]]) {
    const result = spawnSync(process.execPath, args, { ...opts, input });
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
  }
  const usage = spawnSync(process.execPath, [cli], opts);
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /--text-file <文件\|->/);
} finally {
  fs.rmSync(test, { recursive: true, force: true });
}
console.log("PASS stdin：中文、换行与来源一致；空输入、乱码、缺值、冲突和帮助经核对");

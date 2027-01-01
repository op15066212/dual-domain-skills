import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function absolute(value) {
  if (typeof value !== "string" || value.includes("\0")) throw Error("路径无效");
  if (/^(?:[a-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/i.test(value))
    return path.win32.normalize(value).replaceAll("\\","/").toLowerCase().replace(/\/+$/,"") + "/";
  if (!value.startsWith("/")) throw Error("必须使用绝对路径");
  return path.posix.normalize(value).replace(/\/+$/,"") + "/";
}

function utc(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== value) throw Error("需要 UTC 毫秒时间");
  return time;
}

export function validate(input) {
  const paths = [];
  const lines = input.replace(/\r?\n$/,"").split(/\r?\n/);
  for (const [i,line] of lines.entries()) {
    try {
      const row = JSON.parse(line);
      const id = row.单号;
      if (typeof id !== "string" || !id.trim() || id !== id.trim() ||
          !["dispatch","direct"].includes(row.类型) ||
          !["dispatch","converted"].includes(row.来源) ||
          !["open","done","blocked"].includes(row.状态)) throw Error("单号、类型、来源或状态无效");
      if (row.类型 === "direct") {
        if (row.可写范围 !== undefined) throw Error("direct 不授予写权限");
        continue;
      }
      if (utc(row.截止时刻) <= utc(row.发出时间)) throw Error("截止必须晚于发出时间");
      if (!Array.isArray(row.可写范围) || !row.可写范围.length) throw Error("缺少可写范围");
      for (const item of row.可写范围) {
        const dir = absolute(item);
        for (const old of paths) if (old.id !== id && (old.dir.startsWith(dir) || dir.startsWith(old.dir)))
          throw Error("与第 "+old.line+" 行写入范围重叠");
        paths.push({id,dir,line:i+1});
      }
    } catch (e) {
      throw Error("第 "+(i+1)+" 行 "+(e instanceof SyntaxError ? "JSON 无效" : e.message));
    }
  }
  return lines.length;
}

function examples() {
  const sample = {类型:"dispatch",来源:"dispatch",单号:"a",状态:"open",
    发出时间:"2026-01-01T00:00:00.000Z",截止时刻:"2026-01-01T01:00:00.000Z",可写范围:["/app","/app/nested"]};
  const direct = {类型:"direct",来源:"converted",单号:"b",状态:"done"};
  const encode = (...rows) => rows.map(x=>JSON.stringify(x)).join("\r\n");
  assert.equal(validate(encode(sample,direct,{...sample,单号:"c",可写范围:["/apple"]})),3);
  for (const key of Object.keys(sample)) assert.throws(()=>validate(encode({...sample,[key]:undefined})));
  for (const change of [{状态:"?"},{类型:"?"},{来源:"?"},{可写范围:["../app"]},{发出时间:"2026-01-01T00:00:00Z"},{截止时刻:sample.发出时间}])
    assert.throws(()=>validate(encode({...sample,...change})));
  for (const [a,b] of [["/app","/app"],["/app/a","/app"],["/app","/a/../app/b"],["C:/APP","c:\\app\\b"]])
    assert.throws(()=>validate(encode({...sample,可写范围:[a]},{...sample,单号:"b",可写范围:[b]})));
  console.log("dispatch schema and path checks passed");
}

if (process.argv[2]) console.log(validate(readFileSync(process.argv[2],"utf8"))+" rows");
else examples();

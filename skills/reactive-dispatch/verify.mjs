import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function absolute(value) {
  if (typeof value !== "string" || value.includes("\0")) throw Error("路径无效");
  // Reserve //host/share and its mixed-separator variants for Windows UNC.
  if (/^[\\/]{2}/.test(value)) {
    value = value.replaceAll("/", "\\");
    if (!/^\\\\[^\\]+\\[^\\]+/.test(value) ||
        value.slice(2).split("\\").slice(0,2).some(x=>[".", "..", "?"].includes(x)))
      throw Error("需要明确的 UNC 主机与共享名");
  }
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
  const ids = new Map();
  const lines = input.replace(/\r?\n$/,"").split(/\r?\n/);
  for (const [i,line] of lines.entries()) {
    try {
      const row = JSON.parse(line);
      if (!row || typeof row !== "object" || Array.isArray(row)) throw Error("需要任务对象");
      const id = row.单号;
      if (typeof id !== "string" || !id.trim() || id !== id.trim() ||
          !["dispatch","direct"].includes(row.类型) ||
          !["dispatch","converted"].includes(row.来源) ||
          !["open","done","blocked"].includes(row.状态)) throw Error("单号、类型、来源或状态无效");
      if (ids.has(id)) throw Error("与第 "+ids.get(id)+" 行单号重复，快照每单只留一行");
      ids.set(id,i+1);
      if (row.类型 === "direct") {
        if (row.可写范围 !== undefined) throw Error("direct 不授予写权限");
        continue;
      }
      if (utc(row.截止时刻) <= utc(row.发出时间)) throw Error("截止必须晚于发出时间");
      if (!Array.isArray(row.可写范围)) throw Error("缺少可写范围");
      if (row.只读 !== undefined && typeof row.只读 !== "boolean") throw Error("只读应为布尔值");
      if ((row.只读 === true) !== (row.可写范围.length === 0)) throw Error("只读任务须显式声明只读并使用空可写范围");
      for (const item of row.可写范围) {
        const dir = absolute(item);
        for (const old of paths) if (old.line !== i+1 && (old.dir.startsWith(dir) || dir.startsWith(old.dir)))
          throw Error("与第 "+old.line+" 行写入范围重叠");
        paths.push({dir,line:i+1});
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
  const readOnly = {...sample,单号:"r",只读:true,可写范围:[]};
  assert.equal(validate(encode(readOnly,sample,direct)),3);
  for (const other of [sample,{...sample,状态:"done"},{...sample,可写范围:["/other"]},{...direct,单号:"a"}])
    assert.throws(()=>validate(encode(sample,other)),/第 2 行.*第 1 行单号重复/);
  for (const bad of [null,{...sample,可写范围:[]},{...sample,只读:true},{...readOnly,只读:"true"},
                     {...direct,可写范围:[]},{...sample,可写范围:["//server"]}])
    assert.throws(()=>validate(encode(bad)));
  const share = {...sample,可写范围:["//Server/Share/APP"]};
  const child = {...sample,单号:"z",可写范围:[String.raw`\\server\share\app\child`]};
  assert.throws(()=>validate(encode(share,child)),/写入范围重叠/);
  assert.equal(validate(encode(share,{...child,可写范围:["//server/share/apple"]})),2);
  console.log("dispatch schema and path checks passed");
}

if (process.argv[2]) console.log(validate(readFileSync(process.argv[2],"utf8"))+" rows");
else examples();

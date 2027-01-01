import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../skills/', import.meta.url));
const checks = {
  argumentation: 'verify.js',
  'combo-protocol': 'verify.mjs',
  eigenform: 'verify.js',
  mobius: 'bin/gate.mjs',
  'plain-chinese': 'verify.js',
  'reactive-dispatch': null,
  'second-order-cot': 'verify.js'
};
assert.deepEqual(readdirSync(root).sort(), Object.keys(checks).sort());
const home = mkdtempSync(join(tmpdir(), 'skills-test-'));
try {
  const env = {HOME:home, USERPROFILE:home, APPDATA:home, LOCALAPPDATA:home, TMP:home, TEMP:home, TMPDIR:home};
  for (const [k,v] of Object.entries(process.env)) {
    if (/^(path|systemroot|windir|comspec|pathext|lang|lc_all|systemdrive)$/i.test(k)) env[k]=v;
  }
  for (const [name, command] of Object.entries(checks)) {
    const cwd = join(root, name);
    const doc = readFileSync(join(cwd,'SKILL.md'),'utf8');
    const front = doc.split(/^---\s*$/m)[1];
    assert.ok(front && front.split(/\r?\n/).includes('name: '+name) && /^description:\s*\S/m.test(front),name);
    if (!command) {
      assert.ok(doc.includes('可写范围') && doc.includes('接管') && doc.includes('回执'));
      console.log(name, 'document checks only');
      continue;
    }
    const r=spawnSync(process.execPath,[command],{cwd,env,timeout:360000,encoding:'utf8',maxBuffer:8*1024*1024});
    if (r.error) throw r.error;
    if (r.status!==0) throw Error(name+' failed '+r.status+'\n'+r.stdout+'\n'+r.stderr);
    console.log(name,'PASS',r.stdout.trim().split('\n').at(-1));
  }
} finally {
  rmSync(home,{recursive:true,force:true});
}

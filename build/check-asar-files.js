#!/usr/bin/env node
/* 构建后校验：package.json build.files 白名单里的每个文件必须真的在
   dist/win-unpacked/resources/app.asar 里。
   背景：v4.7.6 新增 schol-sources.js 忘了加白名单，开发环境一切正常
   （有源文件），安装版里 require 直接抛 MODULE_NOT_FOUND，整个科研
   模块瘫痪 —— 用户看到的就是关键词空白、保存没反应。这道检查保证
   以后再漏文件时构建直接失败，而不是发出去一个坏安装包。 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const files = (pkg.build && pkg.build.files) || [];
const asar = path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar');

if (!fs.existsSync(asar)) {
  console.error('[check-asar] 找不到 ' + asar + '（先跑 dir 打包那一步）');
  process.exit(1);
}

let asarMod = null;
try { asarMod = require('@electron/asar'); } catch (e) { try { asarMod = require('asar'); } catch (e2) { } }
if (!asarMod || typeof asarMod.listPackage !== 'function') {
  console.error('[check-asar] 找不到 @electron/asar 模块，无法校验');
  process.exit(1);
}

let listing = [];
try {
  listing = asarMod.listPackage(asar);
} catch (e) {
  console.error('[check-asar] asar listPackage 失败：' + e.message);
  process.exit(1);
}
/* listPackage 的路径带前导反斜杠且是平台风格，统一成正斜杠再比 */
const inAsar = new Set(
  listing.map(function (s) { return String(s).replace(/\\/g, '/').replace(/^\//, ''); })
);

/* unpacked 目录：原生 .node 等文件 electron-builder 会自动放到 app.asar.unpacked，
   不在 asar 本体里 —— 在这里出现同样算「打进了包」 */
const unpackedDir = path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar.unpacked');
function inUnpacked(rel) {
  try { return fs.existsSync(path.join(unpackedDir, rel)); } catch (e) { return false; }
}

/* 白名单展开：支持 'kurocat/**'、'node_modules/xxx/**' 这类目录通配 ——
   以本地磁盘上该目录的真实文件清单为准逐个核对 */
function expandEntry(entry) {
  const norm = entry.replace(/\\/g, '/');
  const m = /^([^*]+)\*\*?$/.exec(norm);          // 'dir/**' 或 'dir/*'
  if (!m) return [norm];
  const base = m[1].replace(/\/$/, '');
  const absBase = path.join(root, base);
  const out = [];
  (function walk(dir, rel) {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const d of names) {
      const r = rel ? rel + '/' + d.name : d.name;
      if (d.isDirectory()) walk(path.join(dir, d.name), r);
      else out.push(r);
    }
  })(absBase, base);
  return out;
}

const missing = [];
for (const f of files) {
  for (const rel of expandEntry(f)) {
    if (!inAsar.has(rel) && !inUnpacked(rel)) missing.push(rel);
  }
}

if (missing.length) {
  console.error('[check-asar] ❌ 以下白名单文件不在 app.asar / app.asar.unpacked 里（build.files 漏了或者没打包进去）：');
  missing.forEach(function (f) { console.error('   - ' + f); });
  process.exit(1);
}
console.log('[check-asar] ✅ 白名单 ' + files.length + ' 条（展开后 ' +
  files.reduce((n, f) => n + expandEntry(f).length, 0) + ' 个文件）全部在 app.asar / app.asar.unpacked 里');

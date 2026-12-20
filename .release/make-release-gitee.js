/* =========================================================================
   发版到 Gitee：给国内用户用的那条更新路径。
   -------------------------------------------------------------------------
   跑法（需要提权，git credential fill 要创建管道）：
     node .release/make-release-gitee.js

   做四件事：
     1. 把安装包切成 N 卷（每卷 < 90MB，Gitee 发行版附件单文件上限 100MB）
     2. 在 Gitee 建发行版（tag 用 v<版本号>）
     3. 把各卷传成发行版附件
     4. 生成 update/latest.json（仓库里，走 Gitee raw —— 地址恒定，这就是更新源）

   凭据：同 GitHub 那套，从 GCM 取（gitee.com 的 password 字段 = 私人令牌）。
        ⚠️ Gitee 的 OpenAPI 只认私人令牌，不认账号密码。
   ========================================================================= */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const OWNER = 'gaofan666';
const REPO = 'iKunReminder';
const API = 'https://gitee.com/api/v5';

const VERSION = require('../package.json').version;
/* Version display rule (user's scheme): UI/tags use x.x (major.minor), while the
   installer + manifest must stay x.y.z -- electron-updater only accepts semver,
   and '4.0' is not valid semver. So 4.0.0 shows as v4.0 and the tag is v4.0. */
const DISPLAY = String(VERSION).replace(/\.0$/, '');
const TAG = 'v' + DISPLAY;
const DIST = path.join(__dirname, '..', 'dist');
const EXE = path.join(DIST, `iKunReminder-setup-v${VERSION}.exe`);
const MANIFEST = path.join(__dirname, '..', 'update', 'latest.json');
const PART_DIR = path.join(DIST, 'gitee-parts');
/* 增量更新包：每次更新真正变的只有 resources/app.asar（约 5MB），
   Electron 运行时这些大头从不变 —— 把它单独传成附件，客户端只下它。 */
const RES_DIR = path.join(DIST, 'win-unpacked', 'resources');
const ASAR = path.join(RES_DIR, 'app.asar');
const ASAR_NAME = `iKunReminder-v${VERSION}-asar-update.asar`;

const PART_MAX = 30 * 1024 * 1024;   // 单卷上限：上行只有 ~640KB/s，超过 ~35MB 会撞 Gitee ~60s 上传超时（2026-12-20 v4.8.10 实测）

function getToken() {
  const out = execFileSync('git', ['credential', 'fill'], {
    input: 'protocol=https\nhost=gitee.com\n\n', encoding: 'utf8'
  });
  const m = /^password=(.+)$/m.exec(out);
  if (!m) throw new Error('没能从 GCM 取到 gitee 凭据');
  const t = m[1].trim();
  if (t.length < 20) throw new Error('取到的像是账号密码（长度 ' + t.length + '），Gitee API 需要私人令牌');
  return t;
}

function sha512(file) {
  return crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64');
}

/* 把安装包切成若干卷；返回 [{ file, name, size, sha512 }] */
function splitExe() {
  const size = fs.statSync(EXE).size;
  const count = Math.max(2, Math.ceil(size / PART_MAX));
  const per = Math.ceil(size / count);
  fs.rmSync(PART_DIR, { recursive: true, force: true });
  fs.mkdirSync(PART_DIR, { recursive: true });

  const base = path.basename(EXE);
  const fd = fs.openSync(EXE, 'r');
  const parts = [];
  try {
    const buf = Buffer.allocUnsafe(4 * 1024 * 1024);
    for (let i = 0; i < count; i++) {
      const start = i * per;
      const len = Math.min(per, size - start);
      if (len <= 0) break;
      const name = base + '.part' + (i + 1);
      const out = path.join(PART_DIR, name);
      const w = fs.openSync(out, 'w');
      let done = 0;
      while (done < len) {
        const want = Math.min(buf.length, len - done);
        const got = fs.readSync(fd, buf, 0, want, start + done);
        if (!got) break;
        fs.writeSync(w, buf, 0, got);
        done += got;
      }
      fs.closeSync(w);
      parts.push({ file: out, name: name, size: fs.statSync(out).size, sha512: sha512(out) });
    }
  } finally {
    fs.closeSync(fd);
  }
  return parts;
}

/* 本机挂着代理（127.0.0.1:7890），对 gitee 的连接也会偶发抖动（fetch failed）。
   统一重试几次，别让一次抖动白跑一遍 —— v3.7.0 发版时正好撞上一次。 */
async function api(token, method, url, body, headers) {
  const h = Object.assign({ 'User-Agent': 'kunkun-release-gitee' }, headers || {});
  const opt = { method, headers: h };
  if (body instanceof FormData) {
    opt.body = body;
  } else if (body) {
    h['Content-Type'] = 'application/x-www-form-urlencoded';
    opt.body = new URLSearchParams(body).toString();
  }
  const tries = 5;
  let lastErr = null;
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, opt);
      const text = await r.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { }
      if (!r.ok && (r.status >= 500 || r.status === 429) && i < tries) {
        console.log('    … 第 ' + i + ' 次 HTTP ' + r.status + '，' + (i * 2) + ' 秒后重试');
        await new Promise(function (s) { setTimeout(s, i * 2000); });
        continue;
      }
      return { ok: r.ok, status: r.status, json: json, text: text };
    } catch (e) {
      lastErr = e;
      if (i < tries) {
        console.log('    … 第 ' + i + ' 次网络失败（' + String(e && e.message || e).slice(0, 60) + '），' + (i * 2) + ' 秒后重试');
        await new Promise(function (s) { setTimeout(s, i * 2000); });
      }
    }
  }
  throw new Error('网络请求连续 ' + tries + ' 次失败：' + String(lastErr && lastErr.message || lastErr));
}

(async function main() {
  if (!fs.existsSync(EXE)) {
    console.error('[X] 找不到安装包：' + EXE + '，先 npm run build');
    process.exit(1);
  }

  const DRY = process.argv.indexOf('--dry-run') >= 0;
  if (DRY) {
    /* 只验切卷 + 哈希 + 清单生成，不碰 Gitee API（不消耗附件额度） */
    const fullSize = fs.statSync(EXE).size;
    const fullSha = sha512(EXE);
    const parts = splitExe();
    console.log('[dry-run] 安装包 ' + (fullSize / 1024 / 1024).toFixed(2) + ' MB');
    console.log('[dry-run] 整包 sha512 = ' + fullSha.slice(0, 24) + '...');
    console.log('[dry-run] 切成 ' + parts.length + ' 卷：');
    parts.forEach(function (p) {
      console.log('          ' + p.name + '  ' + (p.size / 1024 / 1024).toFixed(2) + ' MB   '
        + (p.size < 100 * 1024 * 1024 ? '✅ 低于 100MB 上限' : '❌ 超 100MB'));
    });
    /* 拼回去验一遍，确认切开能原样还原 */
    const re = path.join(PART_DIR, 'rejoined.bin');
    const w = fs.openSync(re, 'w');
    parts.forEach(function (p) { fs.writeSync(w, fs.readFileSync(p.file)); });
    fs.closeSync(w);
    const reSha = sha512(re);
    console.log('[dry-run] 拼回后 sha512 = ' + reSha.slice(0, 24) + '...');
    console.log('[dry-run] 与整包一致: ' + (reSha === fullSha ? '✅' : '❌ 不一致！'));
    fs.rmSync(re, { force: true });
    process.exit(reSha === fullSha ? 0 : 1);
  }

  const token = getToken();
  console.log('[1/4] 凭据 OK（token 长度 ' + token.length + '，不回显）');

  /* ---------- 先腾配额：Gitee 每个仓库的发行版附件只有 1GB ----------
     我们每个版本两卷约 110MB，攒到第 10 个版本就传不上去了
     （报「文件大小已超出仓库附件配额：1 GB」，v3.6.0 发版时真撞过）。
     已和用户确认的策略：只保留最新 3 个版本，更老的发行版删掉。
     删的是发行版（含附件），git tag 与源码归档都不动。 */
  async function verKey(tag) {
    /* v4.8.7 发版踩坑：tag「v4.8」（两段式）解析不出来被当 -1 永远漏删，
       附件攒到 964.8MB 把 1GB 配额顶爆。两段式按 x.y.0 算。 */
    const m3 = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(tag || ''));
    if (m3) return (+m3[1]) * 1000000 + (+m3[2]) * 1000 + (+m3[3]);
    const m2 = /^v?(\d+)\.(\d+)$/.exec(String(tag || ''));
    return m2 ? (+m2[1]) * 1000000 + (+m2[2]) * 1000 : -1;
  }
  async function trimOldReleases(keep) {
    const r = await api(token, 'GET', `${API}/repos/${OWNER}/${REPO}/releases?access_token=${token}&per_page=100`);
    if (!r.ok || !Array.isArray(r.json)) return;
    const cur = verKey(TAG);
    /* 只算比当前版本老的，且按版本从新到旧排 */
    const older = r.json.filter(function (x) { return verKey(x.tag_name) > 0 && verKey(x.tag_name) < cur; })
      .sort(function (a, b) { return verKey(b.tag_name) - verKey(a.tag_name); });
    const doomed = older.slice(keep);
    if (!doomed.length) return;
    console.log('      配额清理：保留最新 ' + keep + ' 个旧版本，删掉 ' + doomed.length + ' 个');
    for (const x of doomed) {
      const d = await api(token, 'DELETE', `${API}/repos/${OWNER}/${REPO}/releases/${x.id}?access_token=${token}`);
      console.log('        ' + (d.ok ? '已删 ' : '删除失败(' + d.status + ') ') + x.tag_name);
      await new Promise(function (s) { setTimeout(s, 400); });
    }
  }
  /* 保留 2 个旧的 → 加上这次要发的，正好 3 个 */
  await trimOldReleases(2);

  const fullSize = fs.statSync(EXE).size;
  const fullSha = sha512(EXE);
  const parts = splitExe();
  console.log('[2/4] 已切卷：' + parts.length + ' 卷');
  parts.forEach(function (p) {
    console.log('      ' + p.name + '  ' + (p.size / 1024 / 1024).toFixed(1) + ' MB');
  });

  /* 建发行版（已存在就复用） */
  let rel = await api(token, 'GET', `${API}/repos/${OWNER}/${REPO}/releases/tags/${TAG}?access_token=${token}`);
  if (rel.ok && rel.json && rel.json.id) {
    console.log('[3/4] 发行版 ' + TAG + ' 已存在，复用（id=' + rel.json.id + '）');
  } else {
    const notes = fs.existsSync(path.join(__dirname, 'gitee-notes.md'))
      ? fs.readFileSync(path.join(__dirname, 'gitee-notes.md'), 'utf8')
      : ('iKunReminder ' + TAG + '（安装包分卷，供国内直连下载）');
    const created = await api(token, 'POST', `${API}/repos/${OWNER}/${REPO}/releases`, {
      access_token: token, tag_name: TAG, name: 'iKunReminder ' + TAG,
      body: notes, target_commitish: 'main', prerelease: 'false'
    });
    if (!created.ok) {
      console.error('[X] 建发行版失败：HTTP ' + created.status);
      console.error(created.text.slice(0, 500));
      process.exit(1);
    }
    rel = created;
    console.log('[3/4] 已建发行版 ' + TAG + '（id=' + created.json.id + '）');
  }
  const relId = rel.json.id;

  /* 传附件（同名先删，避免重复） */
  const listed = await api(token, 'GET', `${API}/repos/${OWNER}/${REPO}/releases/${relId}?access_token=${token}`);
  const existing = (listed.ok && listed.json && listed.json.assets) ? listed.json.assets : [];
  console.log('[4/4] 上传 ' + parts.length + ' 个分卷 ...');
  for (const p of parts) {
    const dup = existing.filter(function (a) { return a.name === p.name; })[0];
    if (dup && dup.id) {
      await api(token, 'DELETE', `${API}/repos/${OWNER}/${REPO}/releases/${relId}/attach_files/${dup.id}?access_token=${token}`);
      console.log('      已删除旧的同名附件 ' + p.name);
    }
    const fd = new FormData();
    fd.append('access_token', token);
    fd.append('file', new Blob([fs.readFileSync(p.file)]), p.name);
    const up = await api(token, 'POST', `${API}/repos/${OWNER}/${REPO}/releases/${relId}/attach_files`, fd);
    if (!up.ok) {
      console.error('[X] 传附件失败 ' + p.name + '：HTTP ' + up.status);
      console.error(up.text.slice(0, 500));
      process.exit(1);
    }
    console.log('      ✓ ' + p.name);
  }

  /* ---------- 增量更新包：上传 app.asar + 把信息写进清单 ----------
     客户端判定「能不能走增量」的依据是清单里的 asar.runtime（Electron 版本）
     必须和自己一致；asar 外还有 unpacked 目录（原生模块）的版本会额外
     打一个 unpacked 补丁 zip 一起传 —— 两种安装形态都能走增量。 */
  let asarInfo = null;
  const unpackedDir = path.join(RES_DIR, 'app.asar.unpacked');
  const hasUnpacked = fs.existsSync(unpackedDir);
  const { execFileSync } = require('child_process');
  if (!fs.existsSync(ASAR)) {
    console.log('      (!) 找不到 ' + ASAR + '，本版不提供增量更新');
  } else {
    const electronVer = require(path.join(__dirname, '..', 'node_modules', 'electron', 'package.json')).version;
    const asarSha = crypto.createHash('sha256').update(fs.readFileSync(ASAR)).digest('hex');
    const dup = existing.filter(function (a) { return a.name === ASAR_NAME; })[0];
    if (dup && dup.id) {
      await api(token, 'DELETE', `${API}/repos/${OWNER}/${REPO}/releases/${relId}/attach_files/${dup.id}?access_token=${token}`);
      console.log('      已删除旧的同名附件 ' + ASAR_NAME);
    }
    const fd = new FormData();
    fd.append('access_token', token);
    fd.append('file', new Blob([fs.readFileSync(ASAR)]), ASAR_NAME);
    const up = await api(token, 'POST', `${API}/repos/${OWNER}/${REPO}/releases/${relId}/attach_files`, fd);
    if (!up.ok) {
      console.error('[X] 传增量包失败 ' + ASAR_NAME + '：HTTP ' + up.status);
      console.error(up.text.slice(0, 500));
      process.exit(1);
    }
    const afterAsar = await api(token, 'GET', `${API}/repos/${OWNER}/${REPO}/releases/${relId}?access_token=${token}`);
    const assets2 = (afterAsar.ok && afterAsar.json && afterAsar.json.assets) ? afterAsar.json.assets : [];
    const a = assets2.filter(function (x) { return x.name === ASAR_NAME; })[0];
    if (!a || !a.browser_download_url) throw new Error('拿不到增量包附件地址');
    asarInfo = { url: a.browser_download_url, size: fs.statSync(ASAR).size, sha256: asarSha, runtime: electronVer };
    console.log('      ✓ ' + ASAR_NAME + '  ' + (asarInfo.size / 1024 / 1024).toFixed(2) + ' MB（增量，runtime electron ' + electronVer + '）');

    /* unpacked 补丁包：把 app.asar.unpacked 整个压成 zip 一起传，
       客户端 swap 时解压回 resources（旧目录先备份，失败可回滚） */
    if (hasUnpacked) {
      const UNP_NAME = `iKunReminder-v${VERSION}-asar-unpacked.zip`;
      const UNP_ZIP = path.join(__dirname, UNP_NAME);
      try { fs.unlinkSync(UNP_ZIP); } catch (e) { }
      execFileSync('powershell.exe', ['-NoProfile', '-Command',
        `Compress-Archive -Path '${unpackedDir}' -DestinationPath '${UNP_ZIP}' -Force`],
        { stdio: 'ignore', timeout: 120000 });
      const unpSha = crypto.createHash('sha256').update(fs.readFileSync(UNP_ZIP)).digest('hex');
      const dupU = existing.filter(function (x) { return x.name === UNP_NAME; })[0];
      if (dupU && dupU.id) {
        await api(token, 'DELETE', `${API}/repos/${OWNER}/${REPO}/releases/${relId}/attach_files/${dupU.id}?access_token=${token}`);
        console.log('      已删除旧的同名附件 ' + UNP_NAME);
      }
      const fdu = new FormData();
      fdu.append('access_token', token);
      fdu.append('file', new Blob([fs.readFileSync(UNP_ZIP)]), UNP_NAME);
      const upu = await api(token, 'POST', `${API}/repos/${OWNER}/${REPO}/releases/${relId}/attach_files`, fdu);
      if (!upu.ok) {
        console.error('[X] 传 unpacked 补丁包失败：HTTP ' + upu.status);
        process.exit(1);
      }
      const afterU = await api(token, 'GET', `${API}/repos/${OWNER}/${REPO}/releases/${relId}?access_token=${token}`);
      const assets3 = (afterU.ok && afterU.json && afterU.json.assets) ? afterU.json.assets : [];
      const au = assets3.filter(function (x) { return x.name === UNP_NAME; })[0];
      if (!au || !au.browser_download_url) throw new Error('拿不到 unpacked 补丁包附件地址');
      asarInfo.unpacked = { url: au.browser_download_url, size: fs.statSync(UNP_ZIP).size, sha256: unpSha };
      console.log('      ✓ ' + UNP_NAME + '  ' + (asarInfo.unpacked.size / 1024).toFixed(1) + ' KB（unpacked 补丁包）');
    }
  }

  /* 生成清单：这里要写【绝对 URL】，因为附件地址带 tag，拼不出稳定基址 */
  const after = await api(token, 'GET', `${API}/repos/${OWNER}/${REPO}/releases/${relId}?access_token=${token}`);
  const assets = (after.ok && after.json && after.json.assets) ? after.json.assets : [];
  const partList = parts.map(function (p, i) {
    const a = assets.filter(function (x) { return x.name === p.name; })[0];
    if (!a || !a.browser_download_url) throw new Error('拿不到附件地址：' + p.name);
    return { url: a.browser_download_url, size: p.size, sha512: p.sha512, index: i + 1 };
  });

  const notesFile = path.join(__dirname, 'gitee-notes.md');
  const manifest = {
    version: VERSION,
    releaseDate: new Date().toISOString(),
    notes: fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8') : '',
    size: fullSize,
    sha512: fullSha,
    parts: partList
  };
  if (asarInfo) manifest.asar = asarInfo;   // 增量更新信息（没有则客户端自动走全量）
  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log('');
  console.log('DONE https://gitee.com/' + OWNER + '/' + REPO + '/releases/tag/' + TAG);
  console.log('     清单已写到 update/latest.json（记得 git add + commit + push，');
  console.log('     更新源地址就是它的 raw 地址）');
})().catch(function (e) {
  console.error('[X] ' + (e && e.message ? e.message : e));
  process.exit(1);
});

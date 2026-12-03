/* =========================================================================
   论文投稿时间与状态监控（「🔬 科研动态」页的第二块）—— 第六版

   模型（按用户确认的规格）：
   · 一条记录 = 一篇论文：只有一个**标题** + 一串**状态条目**。
   · 每条条目 = { 类型, 日期, 详细信息 }；**添加时只选类型**，日期和各字段都在
     右侧「详细信息」里填 —— 点哪条就弹哪条的详情，字段随类型不同：
       准备中   拟投稿期刊/会议、级别、ddl、备注
       已投稿   作者、我的角色、期刊/会议+类型、级别、链接、备注（不重复标题、不要 DOI）
       审稿中   日期（= 从这天起在审）
       收到意见 意见类型、收到日期、返修截止、提交返修稿、备注
       接收     校稿时间、发表/见刊时间、检索时间、DOI、备注
       检索     DOI、备注
       撤稿/其他 日期、备注
   · 「已投稿」的详细信息会**继承前面「准备中」填过的期刊/级别**（可改）。
   · 列表上显示的期刊/级别/角色，取"最近一条填过这些的条目"推出来。
   · **当前状态**同样不手填：最新一条带状态的条目推出来。
   · 每条记录还有一个「完整时间线」按钮：弹窗里一眼看完全过程。
   · 数据存本机 localStorage 的 kunkun.papers.v1。
   ========================================================================= */
(function () {
  'use strict';

  var STORE_KEY = 'kunkun.papers.v1';

  var EVENTS = [
    { id: 'preparing', name: '准备中', color: '#8A9AA5', state: 'preparing' },
    { id: 'submitted', name: '已投稿', color: '#4A9BD4', state: 'submitted' },
    { id: 'editorReview', name: '编辑初审', color: '#88A9C9', state: 'editorReview' },
    { id: 'review', name: '审稿中', color: '#7FA8D9', state: 'review' },
    { id: 'awaitingDecision', name: '等待编辑决定', color: '#8FB3E0', state: 'awaitingDecision' },
    { id: 'opinion', name: '收到意见', color: '#E8B843', state: null, opinion: true },
    { id: 'reject', name: '拒稿', color: '#D9534F', state: 'rejected', final: true },
    { id: 'accept', name: '接收', color: '#3F9E6E', state: 'accepted', final: true },
    { id: 'proof', name: '校稿', color: '#6FA8B8', state: 'proof' },
    { id: 'publish', name: '见刊', color: '#4FB3A8', state: 'published' },
    { id: 'index', name: '检索', color: '#4FB3A8', state: 'indexed' },
    { id: 'withdraw', name: '撤稿', color: '#9B8EA8', state: 'withdrawn', final: true },
    { id: 'other', name: '其他进展', color: '#8A9AA5', state: null }
  ];
  /* 意见类型里**没有「接收」** —— 接收是独立的状态条目（有自己的校稿/见刊/检索/DOI），
     放在这里既重复又自相矛盾（"接收"还要填返修截止，不合理）。 */
  var KINDS = [
    { id: 'major', name: '大修', state: 'major' },
    { id: 'minor', name: '小修', state: 'minor' },
    /* ⚠️ 重投有自己的状态（resubmit），**不要**映射成 submitted：
       「收到意见：重投」只说明期刊让你（改完）重投，你还没投出去 ——
       映射成 submitted 会让卡片立刻变成「已投稿」，元信息还会写成
       「已投稿 <收到意见那天>」（用户截图：投 10月10日 / 已投稿 10月23日，自相矛盾）。
       真正再投一次时用户会加一条「已投稿」，状态自然回到已投稿。 */
    { id: 'resubOther', name: '重投', state: 'resubmit' }
  ];
  var ROLES = { first: '一作', cofirst: '共同一作', corresponding: '通讯作者', cocorresponding: '共同通讯', second: '二作', third: '三作', other: '其他作者' };
  /* 「我的角色」全项目只有一个口径（新增论文 / 已投稿详情 / 列表 / 导出都用它）：
     存的可以是 ROLES 的 key（老数据与自检就是这么存的），也可以是一段自己写的文字。
     认得出标签就归一成 key，认不出就原样当自定义 —— 写什么就显示什么。 */
  function roleKeyOf(raw) {
    var s = String(raw == null ? '' : raw).trim().slice(0, 20);
    if (!s) return '';
    if (ROLES[s]) return s;
    var hit = '';
    Object.keys(ROLES).forEach(function (k) { if (!hit && ROLES[k] === s) hit = k; });
    return hit || s;
  }
  function roleLabel(v) { return v ? (ROLES[v] || v) : ''; }
  function roleOptionsHtml() {
    return Object.keys(ROLES).map(function (k) {
      return '<option value="' + esc(ROLES[k]) + '"></option>';
    }).join('');
  }
  /* 候选列表：新增论文弹窗(ppRoleListAdd) 与已投稿详情(ppRoleList) 共用同一份 */
  function fillRoleLists() {
    ['ppRoleListAdd', 'ppRoleList'].forEach(function (id) {
      var dl = document.getElementById(id);
      if (dl) dl.innerHTML = roleOptionsHtml();
    });
  }
  /* 拒稿原因：给几个常见的候选，也可以自己写（写什么就显示什么）*/
  var REASONS = ['创新性不足', '与期刊范围不符', '工作量 / 实验不够充分', '方法或分析有缺陷',
    '结果不够显著', '英文表达问题', '编辑直接拒（未送外审）', '建议改投其他期刊'];
  var OPEN_STATES = { preparing: 1, submitted: 1, editorReview: 1, review: 1, awaitingDecision: 1, major: 1, minor: 1, resubmit: 1, resubmitted: 1 };
  /* 接收之后的那几个状态都算「已接收」这个大类：接收 / 校稿 / 见刊 / 检索 ——
     这样筛选「接收」时，已经走到校稿或已见刊的论文也能一起看到（用户要求）。 */
  var ACCEPTED_STATES = { accepted: 1, proof: 1, published: 1, indexed: 1 };

  var papers = [];
  var editingId = null;
  var filter = 'open';
  var openedId = null;
  var addType = 'preparing';
  var detailFor = null;      // { pid, eid, isNew }

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function newId(pfx) { return (pfx || 'pp') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function evOf(id) {
    for (var i = 0; i < EVENTS.length; i++) if (EVENTS[i].id === id) return EVENTS[i];
    return EVENTS[EVENTS.length - 1];
  }
  function kindOf(id) {
    for (var i = 0; i < KINDS.length; i++) if (KINDS[i].id === id) return KINDS[i];
    return null;
  }
  function D(e) { return (e && e.d) || {}; }
  function evName(e) {
    var d = evOf(e.type);
    if (d.opinion) { var k = kindOf(D(e).kind); return '收到意见' + (k ? '：' + k.name : ''); }
    if (e.type === 'other' && D(e).label) return String(D(e).label).slice(0, 30);
    return d.name;
  }
  function dayTs(v) {
    if (!v) return 0;
    var t = new Date(String(v) + 'T00:00').getTime();
    return isNaN(t) ? 0 : t;
  }
  function tsDay(ts) {
    if (!ts) return '';
    var d = new Date(ts), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function fmtDay(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function days(a, b) { return Math.round((b - a) / 86400000); }
  /* ⚠️ 这些日期都是「某一天」，不带时刻（dayTs 存的就是本地零点）。
     所以「还剩几天 / 过期没有」必须拿**今天零点**去比，不能拿 Date.now() 比：
     拿瞬时比的话，ddl 是明天会显示「就是今天」，ddl 当天一整天都会显示「已过期 1 天」并标红
     （用户视角：截稿日当天一早就变红了）。 */
  function midnight(ts) {
    var d = new Date(ts || Date.now());
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  function daysFromToday(ts) { return days(midnight(Date.now()), midnight(ts)); }
  function isOverdueDay(ts) { return !!ts && midnight(ts) < midnight(Date.now()); }
  function isSoonDay(ts) { return !!ts && !isOverdueDay(ts) && daysFromToday(ts) <= 7; }
  function fromNow(ts) {
    if (!ts) return '';
    var d = daysFromToday(ts);
    if (d === 0) return '就是今天';
    return d > 0 ? ('还有 ' + d + ' 天') : ('已过期 ' + (-d) + ' 天');
  }
  function evAt(e) { return +e.at || +e.createdAt || 0; }
  /* ⚠️ 「当前状态」「列表小字」都按**录入顺序**（createdAt）走，不按日期。
     真实录入里日期常常是倒着的（先记准备中、再补一条日期更早的已投稿），
     按日期取"最新"会把状态判回准备中 —— 用户实测就遇到了（哦哦哦那条）。 */
  function byCreated(p) {
    return (p.events || []).slice().sort(function (a, b) {
      var x = +a.createdAt || 0, y = +b.createdAt || 0;
      if (x !== y) return x - y;
      return evAt(a) - evAt(b);
    });
  }
  /* 时间线**显示**仍按日期排（看起来才顺） */
  function sortedEvents(p) {
    return (p.events || []).slice().sort(function (a, b) {
      var x = evAt(a), y = evAt(b);
      if (x !== y) return x - y;
      return (+a.createdAt || 0) - (+b.createdAt || 0);
    });
  }
  function byId(id) { return papers.filter(function (x) { return x.id === id; })[0]; }
  function evById(p, eid) { return ((p && p.events) || []).filter(function (x) { return x.id === eid; })[0]; }

  /* 当前状态：按录入顺序，最后一条带状态的条目说了算。
     ⚠️ 三个特例（用户明确要求）：
     1. 「校稿」只在**还没交稿**时才算当前状态 —— 交了稿，这一环就过去了，
        主状态退回「接收」（而不是永远停在「校稿」）；
     2. 「见刊」「检索」是独立状态，做到哪一步就显示哪一步（加了见刊就显示见刊）；
     3. 收到意见（大修/小修）**交了返修稿**之后，状态变成「已返修」、日期取交稿那天 ——
        以前会一直停在「小修 <收到意见那天>」，卡片看着像什么都没做（用户反馈）。 */
  function statusOfPaper(p) {
    var st = 'preparing', lastAt = 0;
    byCreated(p).forEach(function (e) {
      var d = evOf(e.type);
      var s = d.opinion ? ((kindOf(D(e).kind) || {}).state || null) : d.state;
      if (e.type === 'proof' && resolveDeadline(p, e).done) s = null;
      /* 返修稿交出去了：这一轮不再是「待返修」，状态和日期都跟着交稿那天走 */
      if (e.type === 'opinion' && +D(e).submitAt > 0) {
        st = 'resubmitted';
        lastAt = +D(e).submitAt;
        return;
      }
      if (s) { st = s; lastAt = evAt(e); }
    });
    return { id: st, at: lastAt };
  }
  function statusName(id) {
    if (id === 'preparing') return '准备中';
    if (id === 'resubmitted') return '已返修';
    for (var i = 0; i < EVENTS.length; i++) if (EVENTS[i].state === id) return EVENTS[i].name;
    for (var j = 0; j < KINDS.length; j++) if (KINDS[j].state === id) return KINDS[j].name;
    return id;
  }
  function statusColor(id) {
    if (id === 'major') return '#E8B843';
    if (id === 'minor') return '#6FB56B';
    if (id === 'resubmit') return '#C98A3A';
    if (id === 'resubmitted') return '#5FA88C';
    if (id === 'accepted') return '#3F9E6E';
    if (id === 'rejected') return '#D9534F';
    if (id === 'withdrawn') return '#9B8EA8';
    if (id === 'submitted') return '#4A9BD4';
    if (id === 'proof') return '#6FA8B8';
    if (id === 'published' || id === 'indexed') return '#4FB3A8';
    if (id === 'editorReview') return '#88A9C9';
    if (id === 'awaitingDecision') return '#8FB3E0';
    if (id === 'review') return '#7FA8D9';
    return '#8A9AA5';
  }
  /* 有没有「还挂着的校稿截止」：接收之后、交稿之前 */
  function hasPendingProof(p) {
    return byCreated(p).some(function (e) { return e.type === 'proof' && !resolveDeadline(p, e).done; });
  }
  /* 「进行中」= 还有事情没做完：
     - 处于未完成状态（准备中/已投稿/编辑初审/审稿中/等待决定/大修/小修）；或
     - 已经接收、但校稿还没交 → 这时它**同时**属于「进行中」和「接收」（用户要求）；
     校稿交了、或者已经见刊/检索，就不算进行中了。 */
  function isOpen(p) {
    if (OPEN_STATES[statusOfPaper(p).id]) return true;
    return hasPendingProof(p);
  }
  /* 筛选按钮的归属判断（唯一口径，列表与计数都用它）：
     「接收」是个大类，包含 接收/校稿/见刊/检索 —— 走到后面的步骤也还在这类里。 */
  function matchesFilter(p, f) {
    if (f === 'all') return true;
    if (f === 'open') return isOpen(p);
    var st = statusOfPaper(p).id;
    if (f === 'accepted') return !!ACCEPTED_STATES[st];
    return st === f;
  }

  /* 列表上那行小字：期刊/级别/角色 —— 按录入顺序取最后一次填的 */
  function paperMeta(p) {
    var out = { venue: '', level: '', role: '' };
    byCreated(p).forEach(function (e) {
      var d = D(e);
      if (d.venue) out.venue = d.venue;
      if (d.level) out.level = d.level;
      if (d.role) out.role = d.role;
    });
    return out;
  }
  /* 还在等的返修轮次：返修截止有值、交稿还空着 */
  function waitingRounds(p) {
    return sortedEvents(p).filter(function (e) { /* 「还在等」= 有截止、且 resolveDeadline 说它没结束（交稿/接收/拒稿/撤稿都算结束）*/
    return (evOf(e.type).opinion || e.type === 'proof') && +D(e).dueAt && !resolveDeadline(p, e).done; });
  }
  /* 最早那条活跃截止是谁：投稿 ddl / 返修截止 / 校稿截止（列表卡片上那行小字用它当标签）。
     候选逻辑与 activeDue 完全一致，只是顺带记住标签 —— 刻意不改 activeDue 的返回值，
     免得影响已有断言与备忘同步。 */
  function activeDueLabel(p) {
    var best = 0, label = '';
    var list = sortedEvents(p), lastSubAt = 0;
    list.forEach(function (e) { if (e.type === 'submitted') lastSubAt = Math.max(lastSubAt, +e.createdAt || 0); });
    list.forEach(function (e) {
      if (e.type !== 'preparing') return;
      var due = +D(e).due;
      if (!due) return;
      if (lastSubAt && (+e.createdAt || 0) < lastSubAt) return;
      if (!best || due < best) { best = due; label = '投稿 ddl'; }
    });
    var w = waitingRounds(p);
    if (w.length) {
      var wd = +D(w[0]).dueAt;
      if (wd && (!best || wd < best)) { best = wd; label = (w[0].type === 'proof' ? '校稿截止' : '返修'); }
    }
    return label;
  }
  function activeDue(p) {
    var cand = [], list = sortedEvents(p);
    /* 「准备中」的投稿 ddl：只要它后面还没有「已投稿」，就一直算数（和返修截止一个道理）——
       按录入顺序判断，不是按日期。 */
    var lastSubAt = 0;
    list.forEach(function (e) { if (e.type === 'submitted') lastSubAt = Math.max(lastSubAt, +e.createdAt || 0); });
    list.forEach(function (e) {
      if (e.type !== 'preparing') return;
      var due = +D(e).due;
      if (!due) return;
      if (lastSubAt && (+e.createdAt || 0) < lastSubAt) return;   // 这之后的某次已投稿 = 已经投出去了
      cand.push(due);
    });
    var w = waitingRounds(p);
    if (w.length) cand.push(+D(w[0]).dueAt);
    if (!cand.length) return 0;
    return Math.min.apply(null, cand);
  }

  /* ------------------------------------------------------------ 存储 + 迁移 */
  /* ⚠️ 读失败（JSON 坏了、迁移抛错）时**不许再写盘**：以前 catch 里只是 papers=[]，
     之后任何一次保存（新增一条、改标题、删条目）都会把这个空数组写回去，
     用户攒了几个月的投稿就一次性没了。现在读失败会把原始串备份到一个单独的键，
     并置 saveBlocked 让 save() 拒绝覆盖 —— 宁可这一次改动没存上，也不能把老数据抹掉。 */
  var saveBlocked = false;
  var saveWarned = false;
  function load() {
    papers = [];
    saveBlocked = false;
    var rawText = null;
    try {
      rawText = localStorage.getItem(STORE_KEY) || '{}';
      var raw = JSON.parse(rawText);
      if (raw && Array.isArray(raw.papers)) papers = raw.papers.filter(Boolean).map(migrate);
    } catch (e) {
      papers = [];
      saveBlocked = true;
      try {
        if (rawText && rawText !== '{}') localStorage.setItem(STORE_KEY + '.broken.' + Date.now(), rawText);
      } catch (e2) { }
      try { console.warn('[我的投稿] 读取出错：已备份原始数据并停止写盘', e); } catch (e3) { }
    }
  }
  /* 老结构一路搬过来：固定日期 → 条目；独立「返修截止/返修已提交」→ 并进前一条「收到意见」；
     记录上的期刊/等级/角色 → 落到第一个「已投稿」条目的详细信息里（列表显示要用）。 */
  function migrate(p) {
    if (!p) return p;
    if (!Array.isArray(p.events)) {
      var evs = [];
      var push = function (type, at, d) {
        if (!at) return;
        evs.push({ id: newId('ev'), type: type, at: +at, createdAt: Date.now(), d: d || {} });
      };
      var base = { venue: p.venue || '', level: p.level || '', role: p.role || '', authors: p.authors || '', venueType: p.venueType || 'journal', link: p.link || '', note: p.note || '' };
      if (+p.submittedAt) push('submitted', +p.submittedAt, base);
      if (!+p.submittedAt) push('preparing', Date.now(), { venue: p.venue || '', level: p.level || '', due: +p.submitDueAt || 0, note: p.note || '' });
      push('review', +p.reviewAt || 0, {});
      if (+p.decisionAt) {
        push('opinion', +p.decisionAt, {
          kind: (p.status === 'rejected' ? 'reject' : (p.status === 'accepted' ? 'accept' : (p.status === 'minor' ? 'minor' : 'major'))),
          dueAt: +p.reviseDueAt || 0, submitAt: +p.resubmitAt || 0
        });
      } else if (+p.reviseDueAt || +p.resubmitAt) {
        push('opinion', Date.now(), { kind: 'major', dueAt: +p.reviseDueAt || 0, submitAt: +p.resubmitAt || 0 });
      }
      if (+p.acceptedAt) push('accept', +p.acceptedAt, { doi: '' });
      if (+p.closedAt && p.status === 'withdrawn') push('withdraw', +p.closedAt, {});
      p.events = evs;
    } else {
      /* 旧类型归一 + 并条目 */
      /* ⚠️ 只转换**旧版的状态类型**（major/minor/reject/rejectResubmit → 收到意见 + kind）。
         绝不能把 accept 也算进来：v6 起「接收」是正经类型、带校稿/见刊/检索/DOI 字段，
         一转换就变成「收到意见：接收」—— 用户填在接收里的内容就"跑到收到意见里"了（实测踩过）。 */
      var kindMap = { major: 'major', minor: 'minor', rejectResubmit: 'resubOther' };
      p.events.forEach(function (e) {
        if (!e.d) e.d = {};
        if (kindMap[e.type]) {
          e.d.kind = e.d.kind || kindMap[e.type];
          if (e.dueAt && !e.d.dueAt) e.d.dueAt = +e.dueAt;
          if (e.submitAt && !e.d.submitAt) e.d.submitAt = +e.submitAt;
          e.type = 'opinion';
        }
        delete e.kind; delete e.dueAt; delete e.submitAt;
      });
      /* 「接收」里原来记着校稿/见刊/检索/DOI —— 现在各自成为独立状态（见刊与检索是两个时间）。
         一次性搬过去（幂等），搬完清旧字段。⚠️ DOI 只搬不删：有见刊就挂见刊，没有就挂检索，
         两者都没有就补一条见刊 —— 绝不能因为"已经有对应条目"就把 DOI 丢掉（踩过）。 */
      p.events.forEach(function (e) {
        if (e.type !== 'accept') return;
        var d = e.d || {};
        var pick = function (ty) { return p.events.filter(function (x) { return x.type === ty; })[0] || null; };
        if (+d.proofAt && !pick('proof')) {
          p.events.push({ id: newId('ev'), type: 'proof', at: +d.proofAt, createdAt: Date.now(),
            d: { dueAt: +d.proofAt, submitAt: +d.proofDoneAt || +d.publishAt || +d.indexAt || 0 } });
        }
        if (+d.publishAt && !pick('publish')) {
          p.events.push({ id: newId('ev'), type: 'publish', at: +d.publishAt, createdAt: Date.now(), d: { doi: '' } });
        }
        if (+d.indexAt && !pick('index')) {
          p.events.push({ id: newId('ev'), type: 'index', at: +d.indexAt, createdAt: Date.now(), d: {} });
        }
        if (d.doi) {
          var tgt = pick('publish') || pick('index');
          if (!tgt) {
            tgt = { id: newId('ev'), type: 'publish', at: +d.publishAt || +d.indexAt || Date.now(), createdAt: Date.now(), d: {} };
            p.events.push(tgt);
          }
          if (!tgt.d) tgt.d = {};
          if (!tgt.d.doi) tgt.d.doi = d.doi;
        }
        delete d.proofAt; delete d.proofDoneAt; delete d.publishAt; delete d.indexAt; delete d.doi;
      });
      /* 以前没有「DOI」这个字段，用户会把 DOI 填在「已投稿」的「链接」里（形如 10.xxxx/…）——
         那其实就是 DOI，搬到「见刊」（没有见刊条目就补一条，日期用投稿日期），并从链接里去掉。 */
      p.events.forEach(function (e) {
        if (e.type !== 'submitted') return;
        var d = e.d || {};
        var lk = String(d.link || '').trim();
        if (!/^10\.\d{4,9}\//.test(lk)) return;
        var tgt2 = p.events.filter(function (x) { return x.type === 'publish'; })[0] || null;
        if (!tgt2) {
          tgt2 = { id: newId('ev'), type: 'publish', at: +e.at || Date.now(), createdAt: Date.now(), d: {} };
          p.events.push(tgt2);
        }
        if (!tgt2.d) tgt2.d = {};
        if (!tgt2.d.doi) tgt2.d.doi = lk;
        delete d.link;
      });
      /* 老数据里可能留着「收到意见 · kind=接收」：接收是独立状态，还原成 accept 条目并去掉 kind
         （KINDS 里已经没有 accept 了，留着它会选不中、显示成空白） */
      p.events.forEach(function (e) {
        /* 老数据里把「接收 / 拒稿」记成了收到意见的类型 —— 它们现在是独立状态，还原过去 */
        if (e.type === 'opinion' && e.d && e.d.kind === 'accept') { e.type = 'accept'; delete e.d.kind; }
        if (e.type === 'opinion' && e.d && e.d.kind === 'reject') {
          e.type = 'reject';
          if (e.d.note && !e.d.reason) e.d.reason = e.d.note;
          delete e.d.kind;
        }
      });
      var out = [];
      p.events.forEach(function (e) {
        if (e.type === 'reviseDue' || e.type === 'resubmit') {
          var host = null;
          for (var i = out.length - 1; i >= 0; i--) if (out[i].type === 'opinion') { host = out[i]; break; }
          if (!host) {
            host = { id: newId('ev'), type: 'opinion', at: +e.at || Date.now(), createdAt: +e.createdAt || Date.now(), d: { kind: 'major' } };
            out.push(host);
          }
          /* ⚠️ 老条目可能根本没有 d 字段；以前这里直接写 host.d.dueAt，
             会抛异常并中断合并 —— 用户的返修截止/交稿就是这么丢的。必须先兜住。 */
          if (!host.d) host.d = { kind: 'major' };
          if (e.type === 'reviseDue') host.d.dueAt = +e.at || 0;
          else host.d.submitAt = +e.at || 0;
          return;
        }
        out.push(e);
      });
      /* 记录上残留的期刊/等级/角色 → 补进第一个已投稿条目（或准备中） */
      if (p.venue || p.level || p.role || p.authors || p.link || p.note) {
        var sub = null, prep = null;
        out.forEach(function (e) { if (!sub && e.type === 'submitted') sub = e; if (!prep && e.type === 'preparing') prep = e; });
        var t = sub || prep;
        if (t) {
          t.d = t.d || {};
          ['venue', 'level', 'role', 'authors', 'link', 'note'].forEach(function (k) {
            if (p[k] && !t.d[k]) t.d[k] = p[k];
          });
          if (p.venueType && !t.d.venueType) t.d.venueType = p.venueType;
        }
      }
      p.events = out;
    }
    if (p.submitDueAt && !p.events.some(function (e) { return e.type === 'preparing'; })) {
      p.events.unshift({ id: newId('ev'), type: 'preparing', at: Date.now(), createdAt: Date.now(), d: { due: +p.submitDueAt } });
    }
    delete p.submittedAt; delete p.reviewAt; delete p.decisionAt; delete p.reviseDueAt;
    delete p.resubmitAt; delete p.acceptedAt; delete p.closedAt; delete p.status;
    delete p.decisionText; delete p.reply; delete p.log; delete p.submitDueAt;
    delete p.authors; delete p.role; delete p.venue; delete p.venueType; delete p.level;
    delete p.link; delete p.note;
    p.createdAt = +p.createdAt || Date.now();
    p.updatedAt = +p.updatedAt || p.createdAt;
    return p;
  }
  function save() {
    if (saveBlocked) {
      if (!saveWarned) {
        saveWarned = true;
        flash('投稿数据读取出错，这次改动没有保存（原数据已备份）');
      }
      return;
    }
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ papers: papers })); } catch (e) { }
    syncMemos();
  }

  /* ------------------------------------------------ 投稿截止 → 备忘（**只做单向**）
     用户要求：先把"投稿里的截止"搬到备忘（日历上就能看到、能提醒），
     并**禁止反向修改** —— 备忘那边改了时间，不回写投稿的任何事件。
     映射单独存一份（kunkun.paperlinks.v1），不往备忘对象上挂自定义字段：
     备忘在 app.js 里是白名单重建的，挂上去重启就丢，会导致重复建备忘。 */
  var LINK_KEY = 'kunkun.paperlinks.v1';
  function loadLinks() {
    try { return JSON.parse(localStorage.getItem(LINK_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveLinks(o) {
    try { localStorage.setItem(LINK_KEY, JSON.stringify(o)); } catch (e) { }
  }
  /* 这一篇论文"还没了结"的截止有哪些 */
  function liveDeadlines(p) {
    var out = [], list = byCreated(p), lastSub = 0;
    list.forEach(function (e) { if (e.type === 'submitted') lastSub = Math.max(lastSub, +e.createdAt || 0); });
    list.forEach(function (e) {
      if (e.type !== 'preparing') return;
      var due = +D(e).due;
      if (!due) return;
      if (lastSub && (+e.createdAt || 0) < lastSub) return;    // 这之后已经投出去了
      out.push({
        evId: e.id, field: 'due', due: due,
        text: '📄 投稿 · ' + (p.title || '（没写标题）') + ' · 投稿 ddl'
      });
    });
    list.forEach(function (e) {
      var d = D(e);
      if (!evOf(e.type).opinion && e.type !== 'proof') return;
      if (!(+d.dueAt) || resolveDeadline(p, e).done) return;                  // 没截止、或已经交掉了
      var k = kindOf(d.kind);
      out.push({
        evId: e.id, field: 'dueAt', due: +d.dueAt,
        text: '📄 投稿 · ' + (p.title || '（没写标题）') + ' · ' + (e.type === 'proof' ? '校稿截止' : '返修截止') + (k ? '（' + k.name + '）' : '')
      });
    });
    return out;
  }
  /* 一条截止对应备忘该写的文本（同步和收尾都用它，标题改了也能刷新） */
  function deadlineText(p, e) {
    var k = kindOf(D(e).kind);
    if (e.type === 'preparing') return '📄 投稿 · ' + (p.title || '（没写标题）') + ' · 投稿 ddl';
    if (e.type === 'proof') return '📄 投稿 · ' + (p.title || '（没写标题）') + ' · 校稿截止';
    return '📄 投稿 · ' + (p.title || '（没写标题）') + ' · 返修截止' + (k ? '（' + k.name + '）' : '');
  }
  /* 一条截止"了结"了吗？了结的**完成时间落在真实发生的那一天**（用户要求）：
     · 投稿 ddl → 它后面那条「已投稿」的日期（投出去那天）
     · 返修截止 → 这条收到意见里的「提交返修稿」日期
     没写日期的（比如论文直接进终态）才退回用当前时间。 */
  function resolveDeadline(p, e) {
    var d = D(e);
    /* 这里只回答「这条截止了结了吗、完成时间落在哪天」，返回 {done, doneAt}；不要写显示用的 HTML（曾被批量替换误插过一句拒稿原因）。 */
    if (e.type === 'preparing') {
      var sub = null;
      byCreated(p).forEach(function (x) {
        if (!sub && x.type === 'submitted' && (+x.createdAt || 0) > (+e.createdAt || 0)) sub = x;
      });
      return sub ? { done: true, doneAt: evAt(sub) } : { done: false, doneAt: 0 };
    }
    /* 接收里的校稿时间：填了「发表/见刊」就算这一环了结，完成时间落在见刊那天。 */
    if (e.type === 'accept' && +d.proofAt) return { done: !!(+d.proofDoneAt || +d.publishAt), doneAt: +d.proofDoneAt || +d.publishAt || 0 };
    /* 兜底：校稿后面已经出现「见刊/检索」条目 → 说明这一环早就过去了（老数据可能没有交稿时间）。 */
    if (e.type === 'proof') {
      var later = byCreated(p).some(function (x) { return (x.type === 'index' || x.type === 'publish') && (+x.createdAt || 0) > (+e.createdAt || 0); });
      if (later) return { done: true, doneAt: +D(byCreated(p).filter(function (x) { return (x.type === 'index' || x.type === 'publish') && (+x.createdAt || 0) > (+e.createdAt || 0); })[0]).at || +evAt(e) };
    }
    if ((evOf(e.type).opinion || e.type === 'proof') && +d.submitAt) return { done: true, doneAt: +d.submitAt };
    /* 返修截止还有个更常见的情况：用户没填「交稿时间」，但论文后面已经「接收/拒稿/撤稿」了 ——
       那这轮返修显然早就结束了，不该继续报警（用户实测：接收了还挂着一条返修截止）。 */
    if (evOf(e.type).opinion && +d.dueAt) {
      var ended = byCreated(p).filter(function (x) {
        return (x.type === 'accept' || x.type === 'reject' || x.type === 'withdraw') && (+x.createdAt || 0) > (+e.createdAt || 0);
      })[0];
      if (ended) return { done: true, doneAt: evAt(ended) };
    }
    return { done: false, doneAt: 0 };
  }
  /* 幂等：一切以 paperlinks 里的 memoId 为准，绝不无脑新建 */
  function syncMemos() {
    var bridge = window.KUNKUN_MEMOS;
    if (!bridge) return;
    var L = loadLinks(), live = {};
    /* 先清理孤儿：论文被删、或那条状态条目被删之后，映射还留着 ——
       这种备忘完全是为那条截止而生成的，源头没了就该一起删掉，
       不然它会一直提醒你一篇已经不存在的论文。 */
    Object.keys(L).forEach(function (evId) {
      var ent = L[evId];
      var pp = byId(ent.paperId);
      var ee = pp ? evById(pp, evId) : null;
      if (!pp || !ee) {
        bridge.remove(ent.memoId);
        delete L[evId];
      }
    });
    papers.forEach(function (p) {
      liveDeadlines(p).forEach(function (it) {
        var old = L[it.evId] || {};
        var memoId = old.memoId || ('pm_' + it.evId);
        live[it.evId] = 1;
        /* 只推 dueAt：投稿这边的截止变了才动备忘的截止时间；备忘自己那边（提醒时间/分类、
           以及用户手改过的截止）不会被反向修改（用户明确要求禁止反向）。
           ⚠️ forceDue 一直给 true：桥那头是「due 和现在不一样才改」，重复调用是空操作；
           以前这里靠映射里记的 due 判断，映射一旦没跟上（比如截止被清空过、又被填回同一个日期），
           那次就永远是 false，备忘会一直停在"已完成"。 */
        bridge.upsert(memoId, deadlineText(p, evById(p, it.evId) || { type: 'preparing' }), it.due, 86400000, true);
        L[it.evId] = { memoId: memoId, paperId: p.id, evId: it.evId, field: it.field, due: it.due };
      });
    });
    /* 已经了结的（交掉了 / 投出去了 / 进了终态）：备忘标记完成 + 完成时间落在真实那天。
       ⚠️ 只有 resolveDeadline 说"真的了结"才 finish；截止被清空（用户把那个日期删了）
       不是完成 —— 那种情况这条截止已经不存在了，生成出来的备忘该直接删掉，
       否则会被标成"已完成（今天）"，在日历上凭空多出一天完成记录。 */
    Object.keys(L).forEach(function (evId) {
      if (live[evId]) return;
      var ent = L[evId];
      var p = byId(ent.paperId);
      var e = p ? evById(p, evId) : null;
      var res = (p && e) ? resolveDeadline(p, e) : { done: false, doneAt: 0 };
      if (res.done) bridge.finish(ent.memoId, (p && e) ? deadlineText(p, e) : null, res.doneAt || 0);
      else bridge.remove(ent.memoId);
    });
    saveLinks(L);
  }
  function touch(p) { if (p) p.updatedAt = Date.now(); }

  /* ------------------------------------------------------------ 统计 */
  function stats() {
    var total = papers.length, open = 0, accepted = 0, rejected = 0, waiting = 0;
    var gaps = [], decided = 0, roundSum = 0, roundCnt = 0;
    papers.forEach(function (p) {
      var st = statusOfPaper(p).id;
      if (isOpen(p)) open++;
      if (ACCEPTED_STATES[st]) accepted++;
      if (st === 'rejected') rejected++;
      if (activeDue(p)) waiting++;
      var list = sortedEvents(p), sub = 0, firstOp = 0, n = 0;
      list.forEach(function (e) {
        if (e.type === 'submitted' && !sub) sub = evAt(e);
        var d = evOf(e.type);
        if (d.opinion) {
          if (!firstOp) firstOp = evAt(e);
          var k = kindOf(D(e).kind);
          if (k && k.state !== 'submitted') n++;
        }
      });
      if (sub && firstOp && firstOp > sub) { gaps.push(days(sub, firstOp)); decided++; }
      if (n) { roundSum += n; roundCnt++; }
    });
    return {
      total: total, open: open, accepted: accepted, rejected: rejected, waiting: waiting,
      avg: gaps.length ? Math.round(gaps.reduce(function (s, x) { return s + x; }, 0) / gaps.length) : 0,
      decided: decided,
      avgRound: roundCnt ? Math.round((roundSum / roundCnt) * 10) / 10 : 0
    };
  }

  /* ------------------------------------------------------------ 渲染 */
  function renderFilter() {
    var box = $('paperFilter');
    if (!box) return;
    var counts = {};
    papers.forEach(function (p) { var st = statusOfPaper(p).id; counts[st] = (counts[st] || 0) + 1; });
    /* 「接收」按钮算的是大类：接收 + 校稿 + 见刊 + 检索 */
    var accN = papers.filter(function (p) { return matchesFilter(p, 'accepted'); }).length;
    /* ⚠️ 筛的那个状态可能已经没有论文了（删掉它下面最后一篇、或那篇换了状态）：
       这种按钮不会再生成，界面就会「一个都没高亮、列表还空着」。先退回「全部」。
       另外筛的 id 得是**确实有按钮的**那几个 —— 校稿/见刊/检索不是按钮，
       万一是上次留下的筛选项（比如 restored 的界面状态），也要退回「全部」。 */
    var FILTERABLE = { open: 1, all: 1, submitted: 1, editorReview: 1, review: 1, awaitingDecision: 1, major: 1, minor: 1, preparing: 1, accepted: 1, rejected: 1, withdrawn: 1 };
    if (!FILTERABLE[filter]) filter = 'all';
    else if (filter !== 'all' && filter !== 'open' && !(filter === 'accepted' ? accN : counts[filter])) filter = 'all';
    var items = [{ id: 'open', name: '进行中' }, { id: 'all', name: '全部' }];
    /* ⚠️ 这里**只出这几个按钮**：校稿/见刊/检索不单独成按钮（它们属于「接收」大类，
       单独出按钮会让总数重复计算；状态本身照旧——卡片徽章的颜色是区分的）。 */
    ['submitted', 'editorReview', 'review', 'awaitingDecision', 'major', 'minor', 'resubmit', 'resubmitted', 'preparing', 'accepted', 'rejected', 'withdrawn'].forEach(function (st) {
      var n = (st === 'accepted') ? accN : (counts[st] || 0);
      if (n) items.push({ id: st, name: statusName(st) + ' ' + n });
    });
    box.innerHTML = items.map(function (it) {
      return '<button class="ax-tab' + (filter === it.id ? ' on' : '') + '" data-pf="' + it.id + '">' + esc(it.name) + '</button>';
    }).join('');
  }
  function renderStats() {
    var box = $('paperStats');
    if (!box) return;
    var s = stats();
    if (!s.total) {
      box.textContent = '还没有论文。点右上角「＋ 新增论文」：填个标题、选「准备中」或「已投稿」，之后每走一步就「＋ 添加一条状态」，点条目右侧「详细信息」填细节。';
      return;
    }
    var bits = ['共 ' + s.total + ' 篇', '进行中 ' + s.open];
    if (s.accepted) bits.push('已接收 ' + s.accepted);
    if (s.rejected) bits.push('已拒稿 ' + s.rejected);
    if (s.waiting) bits.push('待处理 ' + s.waiting + ' 篇');
    if (s.avg) bits.push('平均审稿周期 ' + s.avg + ' 天（' + s.decided + ' 篇有数据）');
    if (s.avgRound) bits.push('平均 ' + s.avgRound + ' 轮意见');
    box.textContent = bits.join(' · ');
  }

  /* 一行摘要里该显示什么（按类型） */
  function evSummary(e, p) {
    var d = D(e);
    if (evOf(e.type).opinion || e.type === 'proof') {
      var due = +d.dueAt || 0, sub = +d.submitAt || 0;
      var rev = reviseDays(e);
      var revTxt = rev != null ? '（用了 ' + fmtSpan(rev) + '）' : '';
      if (due && sub) return '<span class="pp-ev-ok">截止 ' + fmtDay(due) + ' · 已于 ' + fmtDay(sub) + ' 提交' + revTxt + '</span>';
      if (due) return '<span class="' + (isOverdueDay(due) ? 'pp-ev-late' : (isSoonDay(due) ? 'pp-ev-soon' : 'pp-ev-tip')) + '">' + (e.type === 'proof' ? '校稿截止 ' : '返修截止 ') + fmtDay(due) + ' · ' + fromNow(due) + '</span>';
      if (sub) return '<span class="pp-ev-ok">已于 ' + fmtDay(sub) + ' 提交' + revTxt + '</span>';
      /* 类型在上面那个下拉里已经选了（不会为空），这里只提示还差哪个日期 */
      return '<span class="pp-ev-tip">点「详细信息」填返修截止（可空）</span>';
    }
    if (e.type === 'reject' && d.reason) return '<span class="pp-ev-tip">' + esc(d.reason) + '</span>';
    if (e.type === 'preparing') {
      var t = [];
      if (d.venue) t.push(esc(d.venue));
      if (d.level) t.push(esc(d.level));
      /* 投稿 ddl 要和返修截止一样醒目：同一套变色（临近橙、过期红），不再只是灰色提示 */
      var ddl = '';
      if (+d.due) {
        /* 投稿 ddl：只要填了就醒目（橙色加粗），不设「临近 7 天」的门槛；只有过期才变红。 */
      var settled = p ? resolveDeadline(p, e).done : false;   /* 已经投出去了就不再强提醒 */
      ddl = '<span class="' + (settled ? 'pp-ev-tip' : (isOverdueDay(+d.due) ? 'pp-ev-late' : 'pp-ev-soon')) + '">投稿 ddl ' +
          fmtDay(d.due) + (settled ? '' : ' · ' + fromNow(d.due)) + '</span>';
      }
      return (t.length ? '<span class="pp-ev-tip">' + t.join(' · ') + '</span>' : '') + (ddl ? (t.length ? ' ' : '') + ddl : '');
    }
    if (e.type === 'submitted') {
      var s2 = [];
      if (d.venue) s2.push(esc(d.venue));
      if (d.level) s2.push(esc(d.level));
      if (d.role) s2.push(esc(ROLES[d.role] || d.role));
      return s2.length ? '<span class="pp-ev-tip">' + s2.join(' · ') + '</span>' : '';
    }
    if (e.type === 'accept') {
      var a = [];
      /* 校稿这一环：填了校稿时间才显示；已完成/已见刊就不再是提醒  */
      if (+d.proofAt) {
        var pf = +d.proofAt;
        if (+d.proofDoneAt) a.push('校稿 ' + fmtDay(pf) + ' · 已完成（' + fmtDay(+d.proofDoneAt) + '）');
        else if (+d.publishAt) a.push('校稿 ' + fmtDay(pf) + ' · 已见刊');
        else a.push('校稿 ' + fmtDay(pf) + ' · ' + fromNow(pf));
      }
      if (+d.publishAt) a.push('见刊 ' + fmtDay(d.publishAt));
      if (+d.indexAt) a.push('检索 ' + fmtDay(d.indexAt));
      if (d.doi) a.push(esc(d.doi));
      if (!a.length) return '';
      var pend = (+d.proofAt && !+d.proofDoneAt && !+d.publishAt);
      return '<span class="' + (pend ? (isOverdueDay(+d.proofAt) ? 'pp-ev-late' : 'pp-ev-soon') : 'pp-ev-tip') + '">' + a.join(' · ') + '</span>';
    }
    /* 「接收」的校稿时间：还没见刊就按同一套规则提醒（填了就醒目、临近橙、过期红）。 */
    if (e.type === 'index') {
      var iz = [];
      if (d.doi) iz.push(esc(d.doi));
      if (d.images && d.images.length) {
        var hasPdf0 = d.images.some(function (x) { return isPdfName(x.n); });
        iz.push((hasPdf0 ? '📎 ' : '📷 ') + d.images.length + (hasPdf0 ? ' 个证明' : ' 张证明'));
      }
      return iz.length ? '<span class="pp-ev-tip">' + iz.join(' · ') + '</span>' : '';
    }
    return '';
  }

  /* ---------- 时长 ----------
     一律用「日期差」（midnight 天差，和 days() 同一套），不受时刻与时区影响。
     还没走到终态就算到今天；拒稿/接收/撤稿这类终态结算在那一天的日期。
     首轮审稿 = 已投稿 → 之后第一条「收到意见」，与统计条里的「平均审稿周期」同口径。 */
  function fmtSpan(n) {
    if (n <= 0) return '当天';
    if (n < 60) return n + ' 天';
    return n + ' 天（约 ' + (Math.round(n / 3) / 10) + ' 个月）';
  }
  /* 一轮返修用了多少天：收到意见那天 → 交稿那天（没有交稿就返回 null）*/
  function reviseDays(e) {
    var s = +D(e).submitAt;
    return (s > 0 && +evAt(e) > 0) ? days(midnight(+evAt(e)), midnight(s)) : null;
  }
  function paperTimeline(p) {
    var evs = sortedEvents(p).filter(function (e) { return +evAt(e) > 0; });
    if (!evs.length) return null;
    var first = evs[0], last = evs[evs.length - 1];
    /* 「结束」= 走到过终态（接收 / 拒稿 / 撤稿），**不是**看最后一条事件的类型：
       接收之后还会加校稿 / 见刊 / 检索，那些条目本身不带 final，按老逻辑就永远写「（进行中）」
       （用户截图：已经「接收」、甚至已经「检索」的论文，时长还标着进行中）。
       结算日取**终态那条**的日期，而不是最后一条 —— 检索可能比接收晚好几个月。 */
    var endAt = 0;
    evs.forEach(function (e) { if (evOf(e.type).final) endAt = +evAt(e); });
    var ended = endAt > 0;
    var total = days(midnight(+evAt(first)), midnight(ended ? endAt : Date.now()));
    var sub = null, firstOp = null;
    evs.forEach(function (e) {
      if (!sub && e.type === 'submitted') sub = e;
      if (sub && !firstOp && e.type === 'opinion' && (+evAt(e) > +evAt(sub))) firstOp = e;
    });
    var review = (sub && firstOp) ? days(midnight(+evAt(sub)), midnight(+evAt(firstOp))) : null;
    var rounds = 0, revSum = 0;
    evs.forEach(function (e) {
      if (e.type !== 'opinion') return;
      var s = +D(e).submitAt;
      if (s > 0) { rounds++; revSum += days(midnight(+evAt(e)), midnight(s)); }
    });
    return { first: first, last: last, ended: ended, total: total, review: review, rounds: rounds, revSum: revSum };
  }
  function durationHtml(p) {
    var t = paperTimeline(p);
    if (!t) return '';
    var bits = [];
    bits.push('投出 ' + fmtDay(+evAt(t.first)) + ' · ' + (t.ended ? '共 ' + fmtSpan(t.total) : '已 ' + fmtSpan(t.total) + '（进行中）'));
    if (t.review != null) bits.push('首轮审稿 ' + fmtSpan(t.review));
    if (t.rounds) bits.push('返修 ' + t.rounds + ' 轮共 ' + fmtSpan(t.revSum));
    return '<p class="pp-tl-dur">⏱ ' + bits.join(' ｜ ') + '</p>';
  }
  /* 这条状态距上一条多少天（没有上一条、或日期缺失就不显示）*/
  function gapHtml(p, e) {
    var evs = sortedEvents(p).filter(function (x) { return +evAt(x) > 0; });
    for (var i = 0; i < evs.length; i++) {
      if (evs[i].id === e.id && i > 0) {
        var g = days(midnight(+evAt(evs[i - 1])), midnight(+evAt(e)));
        return g > 0 ? '<span class="pp-ev-gap">+' + g + ' 天</span>' : '';
      }
    }
    return '';
  }
  function evRowHtml(p, e) {
    var d = evOf(e.type);
    /* 「还没了结」的截止整条给点警示：返修截止（没交稿）+ 投稿 ddl（还没投出去）*/
    var urgent = ((d.opinion || e.type === 'proof') && +D(e).dueAt && !+D(e).submitAt) ||
      (e.type === 'preparing' && +D(e).due && !resolveDeadline(p, e).done) ||
      false;
    return '<div class="pp-ev' + (urgent ? ' urgent' : '') + '" data-ev="' + esc(e.id) + '">' +
      '<span class="pp-ev-dot" style="background:' + (d.opinion ? (kindOf(D(e).kind) || { color: '#E8B843' }).color || '#E8B843' : d.color) + '"></span>' +
      '<span class="pp-ev-name">' + esc(evName(e)) + '</span>' +
      evSummary(e, p) +
      gapHtml(p, e) +
      '<span class="pp-ev-date">' + esc(tsDay(evAt(e))) + '</span>' +
      '<button class="pp-ev-more" data-role="evdetail">详细信息</button>' +
      '<button class="pp-ev-ico del" data-role="evdel" title="删这条">✕</button>' +
    '</div>';
  }

  function detailHtml(p) {
    return '' +
      '<div class="pp-detail">' +
        '<div class="pp-ev-head">状态时间线' +
          '<span class="pp-ev-tip">添加时只选类型；日期和各项内容点条目右侧「详细信息」填</span></div>' +
        '<div class="pp-evs">' +
          (sortedEvents(p).length
            ? sortedEvents(p).slice().reverse().map(function (e) { return evRowHtml(p, e); }).join('')
            : '<div class="pp-empty">还没有状态条目。下面选个类型「＋ 添加一条状态」开始记。</div>') +
        '</div>' +
        '<div class="pp-add-ev">' +
          '<select class="skin-sel" id="ppEvType">' + EVENTS.map(function (e) {
            return '<option value="' + e.id + '"' + (e.id === addType ? ' selected' : '') + '>' + esc(e.name) + '</option>';
          }).join('') + '</select>' +
          '<button class="btn sm primary" id="ppEvAdd">＋ 添加一条状态</button>' +
        '</div>' +
        '<div class="pp-acts">' +
          '<button class="btn sm" data-role="timeline">论文完整信息</button>' +
          '<button class="btn sm" data-role="del">删除这篇论文</button>' +
        '</div>' +
      '</div>';
  }

  function rowHtml(p) {
    var st = statusOfPaper(p);
    var open = openedId === p.id;
    var m = paperMeta(p);
    var due = activeDue(p);
    var overdue = isOverdueDay(due);
    var soon = isSoonDay(due);
      /* 标签跟着「是哪条截止」走：准备中的投稿 ddl / 收到意见的返修 / 接收里的校稿截止 */
      var dueLabel = (activeDueLabel(p) || '返修') + ' ';
    var bits = [];
    if (m.venue) bits.push('<span class="pp-venue">' + esc(m.venue) + '</span>');
    if (m.level) bits.push('<span class="pp-level">' + esc(m.level) + '</span>');
    if (m.role) bits.push('<span class="pp-role">' + esc(ROLES[m.role] || m.role) + '</span>');
    var sub = sortedEvents(p).filter(function (e) { return e.type === 'submitted'; })[0];
    if (sub) bits.push('<span>投 ' + fmtDay(evAt(sub)) + '</span>');
    if (st.at) bits.push('<span>' + esc(statusName(st.id)) + ' ' + fmtDay(st.at) + '</span>');
    bits.push('<span>' + (p.events || []).length + ' 条状态</span>');
    return '' +
      '<div class="paper-item' + (open ? ' open' : '') + '" data-id="' + esc(p.id) + '">' +
        '<div class="pp-head">' +
          '<span class="pp-status" style="background:' + statusColor(st.id) + '">' + esc(statusName(st.id)) + '</span>' +
          '<span class="pp-title">' + esc(p.title || '（没写标题）') + '</span>' +
          (due ? '<span class="pp-due' + (overdue ? ' late' : (soon ? ' soon' : '')) + '">' + dueLabel + fmtDay(due) + ' · ' + fromNow(due) + '</span>' : '') +
          '<span class="pp-caret">' + (open ? '▴' : '▾') + '</span>' +
        '</div>' +
        '<div class="pp-meta">' + bits.join('') + '</div>' +
        (open ? detailHtml(p) : '') +
      '</div>';
  }

  function renderList() {
    var box = $('paperList');
    if (!box) return;
    var list = papers.filter(function (p) { return matchesFilter(p, filter); });
    list.sort(function (a, b) {
      var da = activeDue(a), db = activeDue(b);
      if (!!da !== !!db) return da ? -1 : 1;
      if (da && db && da !== db) return da - db;
      var oa = isOpen(a) ? 0 : 1, ob = isOpen(b) ? 0 : 1;
      if (oa !== ob) return oa - ob;
      return statusOfPaper(b).at - statusOfPaper(a).at;
    });
    if (!list.length) {
      box.innerHTML = '<div class="empty-tip">' + (papers.length ? '这个筛选下没有记录，点上面的「全部」看看。' : '还没有论文。') + '</div>';
      return;
    }
    box.innerHTML = list.map(rowHtml).join('');
  }

  function render() { renderStats(); renderFilter(); renderList(); }

  /* ------------------------------------------------------------ 新增/改标题：只要标题 + 两选一 */
  function paintMode(mode) {
    var prep = mode === 'preparing';
    if ($('ppModePrep')) $('ppModePrep').classList.toggle('on', prep);
    if ($('ppModeSub')) $('ppModeSub').classList.toggle('on', !prep);
    /* ⚠️ 这两行必须跟着模式切：准备中填「投稿 ddl」、已投稿填「投稿日期」。
       以前只切了按钮的高亮，两行永远停在初始状态（「投稿日期」那行压根打不开），
       而 saveModal 又不读这两个框 —— 用户在新增弹窗里填的日期当场被丢掉。 */
    if ($('ppSubmitDueRow')) $('ppSubmitDueRow').hidden = !prep;
    if ($('ppSubmittedRow')) $('ppSubmittedRow').hidden = prep;
  }
  function openModal(id) {
    editingId = id || null;
    var p = id ? byId(id) : null;
    if ($('paperTitle')) $('paperTitle').textContent = p ? '改标题' : '新增论文';
    if ($('ppTitle')) $('ppTitle').value = p ? p.title : '';
    paintMode('preparing');
    var row = $('paperModeRow');
    if (row) row.hidden = !!p;
    if (p) {
      /* 改标题：日期那两行藏起来（这一次只改标题，别让人以为填了会存） */
      if ($('ppSubmitDueRow')) $('ppSubmitDueRow').hidden = true;
      if ($('ppSubmittedRow')) $('ppSubmittedRow').hidden = true;
    } else {
      /* 新增：把三个框清干净，别留着上一次的值让人以为已经填好了 */
      if ($('ppSubmitDue')) $('ppSubmitDue').value = '';
      if ($('ppSubmitted')) $('ppSubmitted').value = '';
      if ($('ppRole')) $('ppRole').value = ROLES.first;   /* 输入框里放标签「一作」 */
      fillRoleLists();
    }
    var ov = $('paperOverlay');
    if (ov) ov.hidden = false;
    if ($('ppTitle')) { try { $('ppTitle').focus(); } catch (e) { } }
  }
  function closeModal() { var ov = $('paperOverlay'); if (ov) ov.hidden = true; editingId = null; }
  function saveModal() {
    var title = $('ppTitle') ? String($('ppTitle').value || '').trim().slice(0, 300) : '';
    if (!title) { flash('标题不能空着'); return; }
    var p = editingId ? byId(editingId) : null;
    if (p) {
      p.title = title;
      touch(p);
      save(); closeModal(); render();
      return;
    }
    var isPrep = $('ppModePrep') ? $('ppModePrep').classList.contains('on') : true;
    var np = { id: newId('pp'), title: title, createdAt: Date.now(), updatedAt: Date.now(), events: [] };
    var ev = { id: newId('ev'), type: isPrep ? 'preparing' : 'submitted', at: dayTs(tsDay(Date.now())), createdAt: Date.now(), d: {} };
    /* 弹窗里填的「我的角色」和日期要真的存下来（以前这三个框没有任何代码读取）。
       ⚠️ 角色和「已投稿」详情里那处**同一套定义**：候选可挑、也能自己写，
       统一由 roleKeyOf 归一（标签→key，自定义原样存），两边存出来的东西一模一样。 */
    var role = roleKeyOf($('ppRole') ? $('ppRole').value : '');
    if (role) ev.d.role = role;
    if (isPrep) {
      var ddl = dayTs($('ppSubmitDue') ? $('ppSubmitDue').value : '');
      if (ddl) ev.d.due = ddl;                 // 准备中：这就是那个会进备忘的投稿 ddl
    } else {
      var subDay = dayTs($('ppSubmitted') ? $('ppSubmitted').value : '');
      if (subDay) ev.at = subDay;              // 已投稿：投出去那天
    }
    np.events.push(ev);
    papers.unshift(np);
    openedId = np.id;
    save(); closeModal(); render();
    /* 建完直接把这条的详细信息打开 —— 期刊/作者这些就在里面填 */
    openDetail(np.id, np.events[0].id);
  }

  var flashTimer = null;
  var undoAction = null;
  /* 提示条：带「撤销」时多一个按钮 —— 删东西手滑了能立刻找回来（用户反馈删除太容易误删） */
  function flash(msg, undo) {
    var box = $('paperFlash');
    if (!box) {
      box = document.createElement('div');
      box.id = 'paperFlash';
      box.className = 'paper-flash';
      document.body.appendChild(box);
    }
    box.innerHTML = '';
    var span = document.createElement('span');
    span.textContent = msg;
    box.appendChild(span);
    undoAction = undo || null;
    if (undo) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'paper-undo';
      btn.textContent = '撤销';
      btn.addEventListener('click', function () {
        var fn = undoAction;
        undoAction = null;
        box.classList.remove('on');
        if (fn) fn();
      });
      box.appendChild(btn);
    }
    box.classList.add('on');
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(function () {
      box.classList.remove('on');
      undoAction = null;
    }, undo ? 7000 : 2200);
  }

  /* 站内确认框：不再用原生 window.confirm。
     原生 confirm 是阻塞式模态，它返回后的一小段时间里，原生「日期 / 时间」选择器会点了没反应
     （Windows + Chromium 的合成层时序问题，偶发难复现；style.css 里对 backdrop-filter 祖先
     也有一条同类告警）。用户实测：删掉一条状态后再点「新增状态」里的日期框，点不动，过一会儿才恢复。 */
  function askConfirm(msg, onYes) {
    var old = $('ppConfirmOverlay');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var ov = document.createElement('div');
    ov.className = 'overlay modal';
    ov.id = 'ppConfirmOverlay';
    ov.innerHTML = '<div class="overlay-card item-card pp-confirm-card">' +
      '<h3 class="it-title">确认一下</h3>' +
      '<p class="col-sub" style="white-space:pre-line;margin:0 0 16px">' + esc(msg) + '</p>' +
      '<div class="pp-acts">' +
        '<button class="btn sm" id="ppCfNo">取消</button>' +
        '<button class="btn sm primary" id="ppCfYes">确定</button>' +
      '</div>' +
    '</div>';
    document.body.appendChild(ov);
    var close = function () { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    if ($('ppCfNo')) $('ppCfNo').addEventListener('click', close);
    if ($('ppCfYes')) $('ppCfYes').addEventListener('click', function () { close(); if (onYes) onYes(); });
  }

  /* ------------------------------------------------------------ 详细信息（字段随类型变） */
  function field(label, inner) {
    return '<label>' + esc(label) + '</label>' + inner;
  }
  function input(id, val, ph, max) {
    return '<input type="text" id="' + id + '" maxlength="' + (max || 200) + '" value="' + esc(val || '') +
      '" placeholder="' + esc(ph || '') + '">';
  }
  function dateIn(id, ts) {
    return '<input type="date" id="' + id + '" value="' + tsDay(ts) + '">';
  }
  /* 「已投稿」的默认值：从前面「准备中」继承期刊/级别 */
  function inheritFrom(p, eid) {
    var out = { venue: '', level: '', venueType: 'journal' };
    var list = sortedEvents(p);
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === eid) break;
      if (list[i].type === 'preparing') {
        var d = D(list[i]);
        if (d.venue) out.venue = d.venue;
        if (d.level) out.level = d.level;
      }
    }
    return out;
  }

  /* 常用期刊/会议 + 级别候选（级别里不要 Q1~Q4 —— 用户明确点名） */
  var VENUE_LIST = ['IEEE TIP', 'IEEE TGRS', 'IEEE TNNLS', 'IEEE TCSVT', 'IEEE TIM', 'IEEE TITS',
    'Pattern Recognition', 'Information Fusion', 'Remote Sensing', 'ISPRS J', '自动化学报', '电子学报',
    'CVPR', 'ICCV', 'ECCV', 'NeurIPS', 'ICML', 'AAAI', 'IJCAI', 'ACM MM', 'ICRA', 'IROS'];
  var LEVEL_LIST = ['中科院一区', '中科院二区', '中科院三区', '中科院四区',
    'CCF A', 'CCF B', 'CCF C', 'CCF N', 'EI', '中文核心', 'SCI'];
  function dataList(id, arr) {
    return '<datalist id="' + id + '">' + arr.map(function (x) { return '<option value="' + esc(x) + '"></option>'; }).join('') + '</datalist>';
  }
  function venueInput(id, val) {
    return '<input type="text" id="' + id + '" list="ppVenueList" maxlength="120" value="' + esc(val || '') +
      '" placeholder="选一个或自己写"><' + '/input>';
  }
  function levelInput(id, val) {
    return '<input type="text" id="' + id + '" list="ppLevelList" maxlength="40" value="' + esc(val || '') +
      '" placeholder="选一个或自己写"><' + '/input>';
  }
  function dateField(id, ts) { return '<label>日期</label><input type="date" id="' + id + '" value="' + tsDay(ts) + '">'; }
  /* 日期那一栏的名字随类型变 —— 「接收」就该叫接收时间，不该是光秃秃一个「日期」 */
  function dateLabel(t) {
    if (t === 'submitted') return '投稿日期';
    if (t === 'review') return '开始审稿';
    if (t === 'accept') return '接收时间';
    if (t === 'publish') return '见刊日期';
    if (t === 'index') return '检索日期';
    if (t === 'withdraw') return '撤稿日期';
    return '日期';
  }
  /* 日期这一栏的名字随类型变 —— 「接收」就该叫接收时间，不该是个光秃秃的「日期」 */
  function dateLabel(t) {
    if (t === 'submitted') return '投稿日期';
    if (t === 'review') return '开始审稿';
    if (t === 'accept') return '接收时间';
    if (t === 'publish') return '见刊日期';
    if (t === 'index') return '检索日期';
    if (t === 'withdraw') return '撤稿日期';
    return '日期';
  }

  /* ---------- 检索证明附件（图片 / PDF） ----------
     文件**不进 localStorage**：选的时候主进程复制到 userData/paper-images/，
     这里只记 { n: 文件名, name: 原文件名 }（PDF 靠扩展名认）。
     图片：读回 dataURL 显示缩略图、点开看大图；PDF：点开交给系统阅读器；
     两者都能「⤓ 另存为」；只有详情弹窗里能删（✕），时间线是只读视图。 */
  function isPdfName(n) { return /\.pdf$/i.test(String(n || '')); }
  function attachKind(it) { return (it && (it.kind === 'pdf' || isPdfName(it.n))) ? 'pdf' : 'img'; }
  function attachFieldHtml(list) {
    var n = Array.isArray(list) ? list.length : 0;
    return '<div class="pp-img-wrap">' +
      '<button type="button" class="btn sm" id="ppDImgPick" ' +
        'title="图片点开看大图；PDF 用系统阅读器打开；两种都能另存">📎 上传图片 / PDF</button>' +
      '<span class="col-sub" id="ppDImgCount">' +
        (n ? '已存 ' + n + ' 个' : '可空；截图、照片或 PDF 通知函，只存在本机') + '</span>' +
      '<div class="pp-img-list" id="ppDImgList"></div>' +
      '</div>';
  }
  function showImgViewer(src) {
    var old = $('ppImgView');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var ov = document.createElement('div');
    ov.className = 'overlay modal';
    ov.id = 'ppImgView';
    ov.innerHTML = '<div class="pp-img-view-card">' +
      '<button class="close" id="ppImgViewClose" title="关闭（点任意处也行）">✕</button>' +
      '<img alt="检索证明"></div>';
    document.body.appendChild(ov);
    var im = ov.querySelector('img');
    if (im) im.src = src;
    ov.addEventListener('click', function () { if (ov.parentNode) ov.parentNode.removeChild(ov); });
  }
  /* 把附件渲染成「小卡片」：上面缩略图（PDF 是文件块），下面文件名 + 「另存 / 删」。
     editable=false 时没有「删」—— 时间线里只看不改。 */
  function renderAttachList(box, list, editable, onDelete) {
    if (!box) return;
    var nat = window.kunkunNative || {};
    var items = Array.isArray(list) ? list : [];
    box.className = 'pp-att-list';
    box.innerHTML = '';
    if (!items.length) {
      box.innerHTML = '<span class="col-sub">还没有附件</span>';
      return;
    }
    items.forEach(function (it) {
      var kind = attachKind(it);
      var full = String(it.name || it.n || '');
      var cell = document.createElement('span');
      cell.className = 'pp-att-item' + (kind === 'pdf' ? ' pp-att-pdf' : '');
      cell.setAttribute('data-n', it.n);
      var thumb;
      if (kind === 'pdf') {
        thumb = document.createElement('button');
        thumb.type = 'button';
        thumb.className = 'pp-att-thumb pp-att-pdfthumb';
        thumb.innerHTML = '<span class="pp-att-pdfbadge">PDF</span>';
        thumb.title = full + '（用系统阅读器打开）';
      } else {
        thumb = document.createElement('img');
        thumb.className = 'pp-att-thumb';
        thumb.alt = full || '检索证明';
        thumb.title = (full || '检索证明') + '（点击看大图）';
      }
      thumb.setAttribute('data-n', it.n);
      cell.appendChild(thumb);

      var cap = document.createElement('span');
      cap.className = 'pp-att-cap';
      var nm = document.createElement('span');
      nm.className = 'pp-att-name';
      nm.textContent = full;
      nm.title = full;
      cap.appendChild(nm);
      var ops = document.createElement('span');
      ops.className = 'pp-att-ops';
      var sv = document.createElement('button');
      sv.type = 'button';
      sv.className = 'pp-att-op';
      sv.textContent = '另存';
      sv.title = '把这份证明另存到别的位置';
      sv.setAttribute('data-op', 'save');
      sv.setAttribute('data-n', it.n);
      ops.appendChild(sv);
      if (editable) {
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'pp-att-op del';
        del.textContent = '删';
        del.title = '删掉这个附件';
        del.setAttribute('data-op', 'del');
        del.setAttribute('data-n', it.n);
        ops.appendChild(del);
      }
      cap.appendChild(ops);
      cell.appendChild(cap);
      box.appendChild(cell);
      if (kind !== 'pdf' && nat.paperImgRead) {
        nat.paperImgRead(it.n).then(function (url) {
          if (url) thumb.src = url;
          else { cell.className += ' pp-att-missing'; thumb.alt = '文件找不到了'; }
        }).catch(function () { });
      }
    });
    /* 点击：缩略图→看大图/系统打开；另存→保存到…；删→删掉（仅可编辑时） */
    box.onclick = function (ev) {
      var t2 = ev.target;
      var op = t2 && t2.closest ? t2.closest('[data-op]') : null;
      if (op) {
        var n0 = op.getAttribute('data-n');
        var act = op.getAttribute('data-op');
        if (act === 'save') {
          var hit = items.filter(function (x) { return x.n === n0; })[0] || {};
          if (!nat.paperFileSaveAs) { flash('这个版本不支持另存'); return; }
          nat.paperFileSaveAs(n0, hit.name || '').then(function (dest) {
            flash(dest ? ('已另存到：' + dest) : '取消另存');
          }).catch(function () { flash('另存失败'); });
          return;
        }
        if (act === 'del' && editable) { if (onDelete) onDelete(n0); return; }
        return;
      }
      var tile = t2 && t2.closest ? t2.closest('.pp-att-thumb') : null;
      if (!tile) return;
      var n2 = tile.getAttribute('data-n');
      if (isPdfName(n2)) {
        if (nat.paperFileOpen) nat.paperFileOpen(n2).then(function (ok) { if (!ok) flash('打不开这个文件'); });
        return;
      }
      if (tile.tagName === 'IMG' && tile.src) showImgViewer(tile.src);
    };
  }
  /* 「论文完整信息」里的检索证明面板：按状态分组列出来（只读，不在这里删） */
  function renderAttachGroups(box, groups) {
    if (!box) return;
    box.innerHTML = '';
    groups.forEach(function (g) {
      var head = document.createElement('div');
      head.className = 'pp-att-group-head';
      head.textContent = g.name + (g.at ? ' · ' + tsDay(g.at) : '');
      box.appendChild(head);
      var list = document.createElement('div');
      box.appendChild(list);
      renderAttachList(list, g.items, false);
    });
  }
  /* 详情弹窗里的接线：上传 / 渲染 / 删除（只有「检索」那条有） */
  function wireAttachments(p, e) {
    var list = $('ppDImgList'), pick = $('ppDImgPick');
    if (!list && !pick) return;
    var nat = window.kunkunNative || {};
    function items() {
      if (!e.d) e.d = {};
      if (!Array.isArray(e.d.images)) e.d.images = [];
      return e.d.images;
    }
    function paint() {
      renderAttachList(list, items(), true, function (n) {
        /* 删附件也先问一句（和删状态/删论文一致），免得手滑把证明删了 */
        var hit = items().filter(function (x) { return x.n === n; })[0] || {};
        askConfirm('删掉这个检索证明？\n' + (hit.name || n) + '\n文件也会一起删掉，删了就找不回来了。', function () {
          e.d.images = items().filter(function (x) { return x.n !== n; });
          if (nat.paperImgDel) nat.paperImgDel(n);
          touch(p); save(); render(); paint();
          flash('已删掉这个附件');
        });
      });
      var cnt = $('ppDImgCount');
      if (cnt) cnt.textContent = items().length
        ? '已存 ' + items().length + ' 个'
        : '可空；截图、照片或 PDF 通知函，只存在本机';
    }
    paint();
    if (pick) pick.addEventListener('click', function () {
      if (!nat.paperImgPick) { flash('这个版本不支持附件'); return; }
      nat.paperImgPick().then(function (arr) {
        if (!arr || !arr.length) return;
        var cur = items();
        arr.forEach(function (it) { if (it && it.n) cur.push({ n: it.n, name: it.name || '' }); });
        touch(p); save(); render(); paint();
        flash('已存 ' + arr.length + ' 个检索证明');
      }).catch(function () { flash('选文件失败'); });
    });
  }

  function openDetail(pid, eid, isNew) {
    var p = byId(pid);
    var e = evById(p, eid);
    if (!p || !e) return;
    detailFor = { pid: pid, eid: eid, isNew: !!isNew };
    var t = e.type, d = D(e);
    var inh = (t === 'submitted') ? inheritFrom(p, eid) : { venue: '', level: '', venueType: 'journal' };
    var venue = d.venue || inh.venue || '';
    var level = d.level || inh.level || '';
    var vtype = d.venueType || inh.venueType || 'journal';
    var body = '';
    if (t === 'preparing') {
      body =
        field('拟投期刊/会议', venueInput('ppDVenue', venue)) +
        field('级别', levelInput('ppDLevel', level)) +
        field('投稿 ddl', dateIn('ppDDue', d.due)) +
        field('备注', input('ppDNote', d.note, '可空'));
    } else if (t === 'submitted') {
      body =
        field('作者', input('ppDAuthors', d.authors, '按顺序：张三, 李四')) +
        /* 角色：可以从候选里挑，也可以自己写（写什么就显示什么）—— 和新增论文弹窗同一套 */
        field('我的角色', '<input type="text" id="ppDRole" list="ppRoleList" maxlength="20" value="' +
          esc(roleLabel(d.role) || ROLES.first) + '">' +
          '<datalist id="ppRoleList">' + roleOptionsHtml() + '</datalist>') +
        field('期刊/会议', venueInput('ppDVenue', venue)) +
        field('类型', '<select class="skin-sel" id="ppDVenueType">' +
          '<option value="journal"' + (vtype === 'journal' ? ' selected' : '') + '>期刊</option>' +
          '<option value="conference"' + (vtype === 'conference' ? ' selected' : '') + '>会议</option></select>') +
        field('级别', levelInput('ppDLevel', level)) +
        field('链接', input('ppDLink', d.link, 'https://…', 300)) +
        field('备注', input('ppDNote', d.note, '可空'));
    } else if (t === 'opinion') {
      body =
        field('意见类型', '<select class="skin-sel" id="ppOpKind">' + KINDS.map(function (k) {
          return '<option value="' + k.id + '"' + (k.id === (d.kind || 'major') ? ' selected' : '') + '>' + esc(k.name) + '</option>';
        }).join('') + '</select>') +
        field('收到日期', '<input type="date" id="ppOpAt" value="' + tsDay(evAt(e)) + '">') +
        field('返修截止', '<input type="date" id="ppOpDue" value="' + tsDay(d.dueAt) + '">') +
        field('提交返修稿', '<input type="date" id="ppOpSubmit" value="' + tsDay(d.submitAt) + '">') +
        field('备注', input('ppDNote', d.note, '可空'));
    } else if (t === 'proof') {
      /* 校稿：和「收到意见」同一套字段（dueAt 截止 / submitAt 交稿），
         这样"截止→提醒、交稿→完成"整套逻辑可以直接复用。 */
      body =
        field('校稿截止', dateIn('ppDProofDue', d.dueAt)) +
        field('交稿时间', dateIn('ppDProofSubmit', d.submitAt)) +
        field('备注', input('ppDNote', d.note, '可空'));
    } else if (t === 'accept') {
      body = field('备注', input('ppDNote', d.note, '可空'));
    } else if (t === 'publish') {
      /* 见刊：带 DOI 的记录；检索是另一条独立状态，两个时间分开记。 */
      body =
        field('DOI', input('ppDDoi', d.doi, '10.1109/…', 200)) +
        field('备注', input('ppDNote', d.note, '可空'));
    } else if (t === 'index') {
      /* 检索：只记日期与备注（DOI 归「见刊」），外加「检索证明」图片 ——
         截图/照片复制进数据目录，这里只记文件名（不塞 base64，免得撑爆存档）。 */
      body =
        field('检索证明', attachFieldHtml(d.images)) +
        field('备注', input('ppDNote', d.note, '可空'));
    } else if (t === 'reject') {
      body = field('拒稿原因（可空）', '<input type="text" id="ppDReason" list="ppReasonList" maxlength="200" value="' +
        esc(d.reason || '') + '">' +
        '<datalist id="ppReasonList">' + REASONS.map(function (r) {
          return '<option value="' + esc(r) + '"></option>';
        }).join('') + '</datalist>') +
        field('备注', input('ppDNote', d.note, '可空'));
    } else if (t === 'other') {
      body = field('状态说明（会显示在时间线上）', input('ppDLabel', d.label, '比如：送外审 / 补材料 / 等待答复')) +
        field('备注', input('ppDNote', d.note, '可空'));
    } else {
      body = field('备注', input('ppDNote', d.note, '可空'));
    }
    var old = $('ppOpinionOverlay');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var ov = document.createElement('div');
    ov.className = 'overlay modal';
    ov.id = 'ppOpinionOverlay';
    ov.innerHTML = '<div class="overlay-card item-card pp-op-card">' +
      '<button class="close" id="ppOpClose" title="关闭">✕</button>' +
      '<h3 class="it-title">' + esc(evName(e)) + ' · 详细信息</h3>' +
      '<p class="col-sub">' + (t === 'review' ? '审稿中只记一个日期：从这天起在审。' :
        (t === 'submitted' ? '期刊/级别如果前面「准备中」填过，这里会自动带出来，可以改。作者 / 期刊 / 级别 / 链接都记在这一条里；论文标题在这个弹窗最上面也能改。' :
          '填的都在这一条状态上，列表上的小字和倒计时都跟着它走。')) + '</p>' +
      '<div class="pp-op-grid">' +
        /* 论文标题放在最上面 —— 记录级的字段，在哪个状态的详细信息里都能顺手改 */
        '<label>论文标题</label><input type="text" id="ppDTitle" maxlength="300" value="' + esc(p.title || '') + '">' +
        /* 日期永远排最上面（用户要求：接收里先「接收时间」，再校稿/见刊/检索/DOI）。
           「收到意见」自己有「收到日期」（在 body 第一行），不重复。 */
        (t === 'opinion' ? '' : '<label>' + esc(dateLabel(t)) + '</label><input type="date" id="ppDAt" value="' + tsDay(evAt(e)) + '">') +
        body +
      '</div>' +
      dataList('ppVenueList', VENUE_LIST) + dataList('ppLevelList', LEVEL_LIST) +
      '<div class="alert-btns">' +
        '<button class="btn primary big" id="ppOpOk">保存</button>' +
        '<button class="btn big" id="ppOpCancel">取消</button>' +
      '</div>' +
    '</div>';
    document.body.appendChild(ov);
    if ($('ppOpOk')) $('ppOpOk').addEventListener('click', saveDetail);
    if ($('ppOpCancel')) $('ppOpCancel').addEventListener('click', closeDetail);
    if ($('ppOpClose')) $('ppOpClose').addEventListener('click', closeDetail);
    ov.addEventListener('click', function (ev) { if (ev.target === ov) closeDetail(); });
    /* 「检索」那条才有检索证明附件：上传 / 看 / 另存 / 删 */
    if (t === 'index') wireAttachments(p, e);
  }
  function closeDetail() {
    var ov = $('ppOpinionOverlay');
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    /* 是「新增状态」刚建出来还没保存的那条：叉掉/取消要把它一起撤掉，
       否则会出现「叉掉了却多出一条状态」（用户反馈）。保存路径会先把 isNew 清掉。 */
    if (detailFor && detailFor.isNew) {
      var p0 = byId(detailFor.pid);
      if (p0 && Array.isArray(p0.events)) {
        p0.events = p0.events.filter(function (x) { return x.id !== detailFor.eid; });
        touch(p0);
        save(); render();
      }
    }
    detailFor = null;
  }
  function saveDetail() {
    var p = detailFor ? byId(detailFor.pid) : null;
    var e = p ? evById(p, detailFor.eid) : null;
    if (!p || !e) { closeDetail(); return; }
    var t = e.type;
    var val = function (id) { var el = $(id); return el ? String(el.value || '').trim() : ''; };
    var ts = function (id) { return dayTs(val(id)); };
    if (!e.d) e.d = {};
    var d = e.d;
    /* 详细信息里能改论文标题（记录级）—— 留空则不动 */
    var titleNew = val('ppDTitle');
    if (titleNew) p.title = titleNew.slice(0, 300);
    if (t === 'preparing') {
      d.venue = val('ppDVenue').slice(0, 120);
      d.level = val('ppDLevel').slice(0, 40);
      d.due = ts('ppDDue');
      d.note = val('ppDNote').slice(0, 300);
      if (ts('ppDDue')) e.at = e.at || dayTs(tsDay(Date.now()));
    } else if (t === 'submitted') {
      d.authors = val('ppDAuthors').slice(0, 200);
      /* 角色：和新增论文弹窗同一个口径（标签→key、自定义原样存、空着算一作）*/
      d.role = roleKeyOf(val('ppDRole')) || 'first';
      d.venue = val('ppDVenue').slice(0, 120);
      d.venueType = val('ppDVenueType') || 'journal';
      d.level = val('ppDLevel').slice(0, 40);
      d.link = val('ppDLink').slice(0, 300);
      d.note = val('ppDNote').slice(0, 300);
    } else if (t === 'opinion') {
      d.kind = val('ppOpKind') || 'major';
      var at = ts('ppOpAt');
      if (at) e.at = at;
      d.dueAt = ts('ppOpDue');
      d.submitAt = ts('ppOpSubmit');
      d.note = val('ppDNote').slice(0, 300);
    } else if (t === 'proof') {
      d.dueAt = ts('ppDProofDue');
      d.submitAt = ts('ppDProofSubmit');
      d.note = val('ppDNote').slice(0, 300);
    } else if (t === 'accept') {
      /* 接收只剩「接收时间」（就是这条自己的日期）与备注 ——
         校稿/见刊/检索都各自成为独立状态了（老数据由 migrate 一次性搬过去）。 */
      d.note = val('ppDNote').slice(0, 300);
    } else if (t === 'publish') {
      d.doi = val('ppDDoi').slice(0, 200);
      d.note = val('ppDNote').slice(0, 300);
    } else if (t === 'index') {
      /* 检索界面上已没有 DOI 框：只有它真的在页面上时才写，免得把老数据清掉。
         检索证明图片（d.images）是在「上传/删掉」时当场落库的，这里不动它。 */
      if (document.getElementById('ppDDoi')) d.doi = val('ppDDoi').slice(0, 200);
      d.note = val('ppDNote').slice(0, 300);
    } else if (t === 'reject') {
      d.reason = val('ppDReason').slice(0, 200);
      d.note = val('ppDNote').slice(0, 300);
    } else if (t === 'other') {
      d.label = val('ppDLabel').slice(0, 30);
      d.note = val('ppDNote').slice(0, 300);
    } else {
      d.note = val('ppDNote').slice(0, 300);
    }
    if ($('ppDAt')) { var a2 = ts('ppDAt'); if (a2) e.at = a2; }
    touch(p);
    if (detailFor) detailFor.isNew = false;   /* 保存成功：这条已经正式存在了，关窗时别撤 */
    closeDetail();
    save(); render();
    flash('已保存：' + evName(e));
  }

  /* ------------------------------------------------------------ 完整时间线弹窗 */
  function showTimeline(pid) {
    var p = byId(pid);
    if (!p) return;
    var st = statusOfPaper(p);
    /* 时间线：把「提交返修稿」从「收到意见」里拆出来单列一条 ——
       这样两条各有日期，右侧就能算出这一轮返修实际用了多少天。
       返修截止不在这里体现（它是"待办"性质，列表卡片与详细信息里有倒计时）。*/
    var tlRows = [];
    sortedEvents(p).forEach(function (e) {
      var d = evOf(e.type), dd = D(e);
      var extras = [];
      if (d.opinion) {
        if (dd.note) extras.push(dd.note);
      } else if (e.type === 'preparing') {
        if (dd.venue) extras.push(dd.venue);
        if (dd.level) extras.push(dd.level);
        if (+dd.due) extras.push('ddl ' + tsDay(dd.due));
      } else if (e.type === 'submitted') {
        if (dd.authors) extras.push('作者 ' + dd.authors);
        if (dd.role) extras.push(ROLES[dd.role] || dd.role);
        if (dd.venue) extras.push(dd.venue);
        if (dd.level) extras.push(dd.level);
        if (dd.link) extras.push(dd.link);
      } else if (e.type === 'accept') {
        if (+dd.proofAt) extras.push('校稿 ' + tsDay(dd.proofAt));
        if (+dd.proofDoneAt) extras.push('校稿完成 ' + tsDay(dd.proofDoneAt));
        if (+dd.publishAt) extras.push('见刊 ' + tsDay(dd.publishAt));
        if (+dd.indexAt) extras.push('检索 ' + tsDay(dd.indexAt));
        if (dd.doi) extras.push('DOI ' + dd.doi);
      } else if ((e.type === 'index' || e.type === 'publish') && dd.doi) extras.push('DOI ' + dd.doi);
      /* 检索证明附件：时间线里直接显示出来（下面会渲染成缩略图 / PDF 块） */
      if (dd.images && dd.images.length) {
        var hasPdf = dd.images.some(function (x) { return isPdfName(x.n); });
        extras.push((hasPdf ? '📎 ' : '📷 ') + dd.images.length + (hasPdf ? ' 个证明' : ' 张证明'));
      }
      if (dd.note && extras.indexOf(dd.note) < 0) extras.push(dd.note);
      tlRows.push({ sort: +evAt(e) || 0, name: evName(e), color: d.color, extras: extras.join(' · '),
        att: (dd.images || []).slice() });
      /* 收到意见里填了「提交返修稿」→ 单独再出一条，日期就是交稿那天 */
      if (e.type === 'opinion' && +dd.submitAt > 0) {
        tlRows.push({ sort: +dd.submitAt, name: '提交返修稿', color: '#3F9E6E', extras: '' });
      }
    });
    tlRows.sort(function (a, b) { return a.sort - b.sort; });
    var rows = tlRows.map(function (r, i) {
      var gap = '';
      if (i > 0 && r.sort > 0 && tlRows[i - 1].sort > 0) {
        var g = days(midnight(tlRows[i - 1].sort), midnight(r.sort));
        if (g > 0) gap = '<span class="pp-ev-gap">+' + g + ' 天</span>';
      }
      return '<div class="pp-tl-row">' +
        '<span class="pp-tl-date">' + esc(tsDay(r.sort)) + '</span>' +
        '<span class="pp-tl-dot" style="background:' + r.color + '"></span>' +
        '<span class="pp-tl-name">' + esc(r.name) + '</span>' +
        gap +
        '<span class="pp-tl-ext">' + esc(r.extras) + '</span>' +
      '</div>';
    }).join('');
    /* 检索证明：把附件按状态收起来 —— 默认不展开，点顶部那个按钮才看 */
    var attGroups = [];
    sortedEvents(p).forEach(function (e) {
      var arr = (D(e).images || []);
      if (arr.length) attGroups.push({ name: evName(e), at: evAt(e), items: arr.slice() });
    });
    var attCount = attGroups.reduce(function (s2, g) { return s2 + g.items.length; }, 0);
    var m = paperMeta(p);
    var head = [];
    if (m.venue) head.push(esc(m.venue) + (m.level ? '（' + esc(m.level) + '）' : ''));
    if (m.role) head.push(esc(ROLES[m.role] || m.role));
    var old = $('ppTimelineOverlay');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var ov = document.createElement('div');
    ov.className = 'overlay modal';
    ov.id = 'ppTimelineOverlay';
    ov.innerHTML = '<div class="overlay-card item-card pp-tl-card">' +
      '<button class="close" id="ppTlClose" title="关闭">✕</button>' +
      '<h3 class="it-title">论文完整信息</h3>' +
      /* 标题先**完整展示**（长标题要能看全），要改再点「✎ 修改标题」进编辑态 ——
         不要一进来就是个输入框。 */
      '<div class="pp-tl-title" id="ppTlTitleView">' +
        '<span class="pp-tl-title-text" id="ppTlTitleText">' + esc(p.title || '（没写标题）') + '</span>' +
        /* 右边两个按钮**上下排**（修改标题 / 检索证明）—— 横着排会占掉标题的横向空间 */
        '<span class="pp-tl-acts">' +
          '<button class="btn sm" id="ppTlEditTitle">✎ 修改标题</button>' +
          /* 检索证明：默认只是一个按钮；点开的小窗就浮在它正下方，不挤标题 */
          (attCount ? '<span class="pp-att-anchor">' +
            '<button class="btn sm" id="ppTlAttBtn">📎 检索证明 ' + attCount + '</button>' +
            '<div class="pp-tl-att-panel" id="ppTlAttPanel" hidden></div>' +
          '</span>' : '') +
        '</span>' +
      '</div>' +
      '<div class="pp-tl-edit" id="ppTlEditBox" hidden>' +
        '<label>标题</label>' +
        '<input type="text" id="ppTlTitle" maxlength="300" value="' + esc(p.title || '') + '">' +
        '<button class="btn sm primary" id="ppTlSaveTitle">保存</button>' +
        '<button class="btn sm" id="ppTlCancelTitle">取消</button>' +
      '</div>' +
      '<p class="col-sub">当前状态：<b style="color:' + statusColor(st.id) + '">' + esc(statusName(st.id)) + '</b>' +
        (st.at ? '（' + fmtDay(st.at) + '）' : '') + (head.length ? ' · ' + head.join(' · ') : '') + '</p>' +
      durationHtml(p) +
      '<div class="pp-tl">' + (rows || '<div class="pp-empty">还没有状态条目。</div>') + '</div>' +
    '</div>';
    document.body.appendChild(ov);
    /* 「检索证明」按钮：默认收起；点开的小窗**浮在按钮正下方**（绝对定位，不挤占标题），
       点别处就关掉。这里只读（能看、能另存）；要删回「检索」那条的详细信息里删。 */
    var attBtn = $('ppTlAttBtn'), attPanel = $('ppTlAttPanel');
    if (attBtn && attPanel) {
      attBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        attPanel.hidden = !attPanel.hidden;
        attBtn.classList.toggle('on', !attPanel.hidden);
        if (!attPanel.hidden && !attPanel.getAttribute('data-filled')) {
          attPanel.setAttribute('data-filled', '1');
          renderAttachGroups(attPanel, attGroups);
        }
      });
      /* 点「弹窗里的其它地方」就收起。挂在 ov 上而不是 document 上：
         ov 铺满整屏，任意位置点击都算"别处"，而且不依赖 document 的冒泡阶段。 */
      ov.addEventListener('click', function (ev) {
        if (attPanel.hidden) return;
        if (attPanel.contains(ev.target)) return;
        attPanel.hidden = true;
        attBtn.classList.remove('on');
      });
    }
    if ($('ppTlEditTitle')) {
      $('ppTlEditTitle').addEventListener('click', function () {
        if ($('ppTlTitleView')) $('ppTlTitleView').hidden = true;
        if ($('ppTlEditBox')) $('ppTlEditBox').hidden = false;
        if ($('ppTlTitle')) { $('ppTlTitle').value = p.title || ''; try { $('ppTlTitle').focus(); } catch (e) { } }
      });
    }
    if ($('ppTlCancelTitle')) {
      $('ppTlCancelTitle').addEventListener('click', function () {
        if ($('ppTlEditBox')) $('ppTlEditBox').hidden = true;
        if ($('ppTlTitleView')) $('ppTlTitleView').hidden = false;
      });
    }
    if ($('ppTlSaveTitle')) {
      $('ppTlSaveTitle').addEventListener('click', function () {
        var v = $('ppTlTitle') ? String($('ppTlTitle').value || '').trim().slice(0, 300) : '';
        if (!v) { flash('标题不能空着'); return; }
        p.title = v;
        touch(p);
        save(); render();
        flash('标题改好了');
        if (ov.parentNode) ov.parentNode.removeChild(ov);
        showTimeline(p.id);
      });
    }
    if ($('ppTlTitle')) {
      $('ppTlTitle').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); if ($('ppTlSaveTitle')) $('ppTlSaveTitle').click(); }
      });
    }
    if ($('ppTlClose')) $('ppTlClose').addEventListener('click', function () { if (ov.parentNode) ov.parentNode.removeChild(ov); });
    ov.addEventListener('click', function (e) { if (e.target === ov && ov.parentNode) ov.parentNode.removeChild(ov); });
  }

  /* ------------------------------------------------------------ 条目：增 / 删 */
  function addEvent(pid) {
    var p = byId(pid);
    if (!p) return;
    var type = $('ppEvType') ? $('ppEvType').value : addType;
    addType = type;
    if (!Array.isArray(p.events)) p.events = [];
    var e = { id: newId('ev'), type: type, at: dayTs(tsDay(Date.now())), createdAt: Date.now(), d: {} };
    p.events.push(e);
    touch(p);
    save(); render();
    openDetail(pid, e.id, true);        // 加完直接打开详细信息填内容
  }
  function delEvent(pid, eid) {
    var p = byId(pid);
    if (!p || !Array.isArray(p.events)) return;
    var e = p.events.filter(function (x) { return x.id === eid; })[0];
    if (!e) return;
    /* 删状态也要问一句：以前一个 ✕ 就没了，手滑就找不回来（用户反馈） */
    askConfirm('删掉「' + evName(e) + '」这条状态？\n（删了可以用下面的「撤销」找回）', function () {
    var idx = p.events.indexOf(e);
    p.events = p.events.filter(function (x) { return x.id !== eid; });
    if (detailFor && detailFor.eid === eid) closeDetail();
    touch(p);
    save(); render();
    flash('已删掉「' + evName(e) + '」', function () {
      p.events.splice(idx, 0, e);
      touch(p);
      save(); render();
      flash('已找回「' + evName(e) + '」');
    });
    });
  }

  /* ------------------------------------------------------------ 导出 Markdown */
  function exportMarkdown() {
    var lines = ['# 投稿记录', '', '> 导出时间：' + new Date().toLocaleString('sv-SE').slice(0, 16), ''];
    var groups = {};
    papers.forEach(function (p) { var st = statusOfPaper(p).id; (groups[st] = groups[st] || []).push(p); });
    /* ⚠️ 章节顺序从状态定义里推出来，**不要写死清单**：
       以前写死了一份，加了「校稿/见刊/检索」之后，处于这些状态的论文导出会整篇消失（只剩表头）。 */
    var order = [];
    EVENTS.forEach(function (e) { if (e.state && order.indexOf(e.state) < 0) order.push(e.state); });
    KINDS.forEach(function (k) { if (k.state && order.indexOf(k.state) < 0) order.push(k.state); });
    /* 兜底：还有「推导出来的」状态（比如「已返修」）不在这两份定义里 —— 也补进章节，
       否则这些论文会整篇漏导出。以后再加派生状态也不用改这里。 */
    Object.keys(groups).forEach(function (st) { if (order.indexOf(st) < 0) order.push(st); });
    order.forEach(function (st) {
      var arr = groups[st];
      if (!arr || !arr.length) return;
      lines.push('## ' + statusName(st) + '（' + arr.length + '）', '');
      arr.forEach(function (p) {
        var m = paperMeta(p);
        lines.push('### ' + (p.title || '（没写标题）'));
        var meta = [];
        if (m.venue) meta.push('期刊/会议：' + m.venue);
        if (m.level) meta.push('等级：' + m.level);
        if (m.role) meta.push('我的角色：' + (ROLES[m.role] || m.role));
        meta.forEach(function (x) { lines.push('- ' + x); });
        lines.push('', '**状态时间线**：');
        sortedEvents(p).forEach(function (e) {
          var dd = D(e), extra = [];
          if (evOf(e.type).opinion || e.type === 'proof') {
            if (+dd.dueAt) extra.push('截止 ' + tsDay(dd.dueAt));
            if (+dd.submitAt) extra.push('已交 ' + tsDay(dd.submitAt));
          }
          if (e.type === 'submitted' && dd.venue) extra.push(dd.venue);
          if (e.type === 'accept' && +dd.publishAt) extra.push('见刊 ' + tsDay(dd.publishAt));
          if (dd.doi) extra.push('DOI ' + dd.doi);
          if (dd.images && dd.images.length) extra.push('检索证明 ' + dd.images.length + ' 个附件（存在本机数据目录）');
          lines.push('- ' + tsDay(evAt(e)) + ' ' + evName(e) + (extra.length ? '（' + extra.join('，') + '）' : ''));
        });
        lines.push('');
      });
    });
    return lines.join('\n');
  }
  function showExport() {
    var old = $('paperExportOverlay');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var ov = document.createElement('div');
    ov.className = 'overlay modal';
    ov.id = 'paperExportOverlay';
    ov.innerHTML = '<div class="overlay-card item-card">' +
      '<button class="close" id="ppExpClose" title="关闭">✕</button>' +
      '<h3 class="it-title">导出 Markdown</h3>' +
      '<p class="col-sub">全选（Ctrl+A）复制走就行。</p>' +
      '<textarea class="pp-export" id="ppExpText" rows="16" readonly></textarea></div>';
    document.body.appendChild(ov);
    var ta = $('ppExpText');
    if (ta) { ta.value = exportMarkdown(); try { ta.focus(); ta.select(); } catch (e) { } }
    if ($('ppExpClose')) $('ppExpClose').addEventListener('click', function () { if (ov.parentNode) ov.parentNode.removeChild(ov); });
    ov.addEventListener('click', function (e) { if (e.target === ov && ov.parentNode) ov.parentNode.removeChild(ov); });
  }

  /* ------------------------------------------------------------ 两块切换 */
  function switchTo(which) {
    var btns = document.querySelectorAll('#arxivSwitch .psw-btn');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i].dataset.psw === which);
    var cols = document.querySelectorAll('#pageArxiv > section.arxiv-col');
    for (var j = 0; j < cols.length; j++) cols[j].hidden = (which !== 'arxiv');
    if ($('paperPane')) $('paperPane').hidden = (which !== 'papers');
    if (which === 'papers') render();
  }

  /* ------------------------------------------------------------ 事件绑定 */
  function bind() {
    if ($('arxivSwitch')) {
      $('arxivSwitch').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('.psw-btn') : null;
        if (b) switchTo(b.dataset.psw);
      });
    }
    if ($('btnPaperAdd')) $('btnPaperAdd').addEventListener('click', function () { openModal(null); });
    if ($('btnPaperExport')) {
      $('btnPaperExport').addEventListener('click', function () {
        if (!papers.length) { flash('还没有记录可导出'); return; }
        showExport();
      });
    }
    if ($('ppModePrep')) $('ppModePrep').addEventListener('click', function () { paintMode('preparing'); });
    if ($('ppModeSub')) $('ppModeSub').addEventListener('click', function () { paintMode('submitted'); });
    if ($('paperFilter')) {
      $('paperFilter').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-pf]') : null;
        if (!b) return;
        filter = b.dataset.pf;
        render();
      });
    }
    var list = $('paperList');
    if (list) {
      list.addEventListener('click', function (e) {
        var item = e.target.closest ? e.target.closest('.paper-item') : null;
        if (!item) return;
        var pid = item.dataset.id;
        var hit = e.target.closest ? e.target.closest('[data-role]') : null;
        if (hit) {
          var what = hit.dataset.role;
          var evRow = hit.closest('.pp-ev');
          var eid = evRow ? evRow.dataset.ev : '';
          if (what === 'evdel') { delEvent(pid, eid); return; }
          if (what === 'evdetail') { openDetail(pid, eid); return; }
          if (what === 'timeline') { showTimeline(pid); return; }
          if (what === 'edit') { openModal(pid); return; }
          if (what === 'del') {
            var p = byId(pid);
            if (!p) return;
            askConfirm('删除「' + (p.title || '') + '」这篇论文？\n' +
              '它下面 ' + ((p.events || []).length) + ' 条状态会一起删掉。\n（删了可以用下面的「撤销」找回）', function () {
            var idx = papers.indexOf(p);
            papers = papers.filter(function (x) { return x.id !== pid; });
            if (openedId === pid) openedId = null;
            save(); render();
            flash('已删除「' + (p.title || '') + '」', function () {
              papers.splice(idx < 0 ? 0 : idx, 0, p);
              openedId = p.id;
              save(); render();
              flash('已找回「' + (p.title || '') + '」');
            });
            });
            return;
          }
          return;
        }
        if (e.target.closest && e.target.closest('button, input, textarea, select')) return;
        openedId = (openedId === pid) ? null : pid;
        render();
      });
      list.addEventListener('click', function (e) {
        if (!e.target || e.target.id !== 'ppEvAdd') return;
        var item = e.target.closest('.paper-item');
        if (item) addEvent(item.dataset.id);
      });
      list.addEventListener('change', function (e) {
        if (e.target && e.target.id === 'ppEvType') addType = e.target.value;
      });
    }
    if ($('paperSave')) $('paperSave').addEventListener('click', saveModal);
    if ($('paperCancel')) $('paperCancel').addEventListener('click', closeModal);
    if ($('paperClose')) $('paperClose').addEventListener('click', closeModal);
    var ov = $('paperOverlay');
    if (ov) {
      ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
      ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); closeModal(); } });
    }
  }

  window.PAPERS = {
    open: function () { if ($('paperPane')) { render(); syncMemos(); } },
    _data: function () { return papers; },
    _stats: function () { return stats(); },
    _status: function (p) { return statusOfPaper(p); },
    _activeDue: function (p) { return activeDue(p); },
    _waiting: function (p) { return waitingRounds(p).length; },
    _meta: function (p) { return paperMeta(p); },
    /* 供自检用：手动触发一次同步，返回同步后备忘条数（验幂等） */
    _sync: function () { syncMemos(); return window.KUNKUN_MEMOS ? window.KUNKUN_MEMOS.list().length : -1; },
  /* 供自检用：按现有规则跑一遍数据迁移（幂等），返回论文数 */
  _migrate: function () { papers = papers.map(migrate); return papers.length; },
    _live: function (p) { return liveDeadlines(p); },
    /* 供自检用：是否算「进行中」、某个筛选按钮是否包含这篇 */
    _open: function (p) { return isOpen(p); },
    _match: function (p, f) { return matchesFilter(p, f); }
  };

  function boot() {
    if (!$('paperPane')) return;
    load();
    fillRoleLists();   /* 角色候选：和「已投稿」详情共用 ROLES 这一份定义 */
    bind();
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
